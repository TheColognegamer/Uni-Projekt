/* LCC-Rechenkern: Lebenszykluskosten je Variante über den Betrachtungszeitraum (Barwertmethode).
 * Fachliche Grundlage: DIN EN ISO 15686-5 (Lebenszykluskostenrechnung) und DIN EN 16627 (ökonomische Qualität, Phasen A–C).
 * Rein funktional, ohne DOM -> in Node testbar. Daten und Annahmen: src/lcc-data.js; Investition: src/kosten.js (Excel).
 *
 * Eingang: Ergebnis des Sanierungsmoduls (window.SanierungUI.ergebnis(), Ereignis 'sanierung'):
 *   varianten[] { system, daemmstoff, d, uNeu, erfuellt, brandschutz }, wand.u (Bestand), bezugsflaeche_m2
 *
 * Rechenweg je m² Wand netto, Jahr t = 0 … T (Zahlungen am Jahresende):
 *   Barwert einer Zahlung K im Jahr t:   BW = K · ((1 + p) / (1 + i))^t     p = Preissteigerung, i = Kalkulationszins
 *   A   Investition                      I (aus dem Kosten-Modul) im Jahr 0
 *   B2  Inspektion, Wartung, Reinigung   je Maßnahme alle n Jahre ab Einbau (+ Gerüst, wenn nötig)
 *   B3  Reparatur                        wie B2
 *   B4  Ersatz                           in den Jahren k · Nutzungsdauer < T: Rückbau des alten Systems + Neuinvestition
 *                                        (Anzahl wie im LCA-Modul: ABRUNDEN((T − 1) / Nutzungsdauer))
 *   B6  Heizenergie durch die Wand       U · Gt · 24 / 1000 · ep  [kWh/(m²·a)] · Energiepreis, jährlich mit Energiepreissteigerung
 *   C   Rückbau am Ende (Jahr T)         oder, wahlweise, Restwert R = −I · Restlebensdauer / Nutzungsdauer (ISO 15686-5)
 *   LCC = A + B2 + B3 + B4 + B6 + C + R
 * Periodische Maßnahmen (Intervall > 1) entfallen im Ersatzjahr und im letzten Jahr des Zeitraums, jährliche Inspektionen
 * im Ersatzjahr. Vergleichsfall „Bestand“: keine Dämmung, nur Instandhaltung des Altputzes und Heizenergie mit dem Bestands-U-Wert.
 */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const D = isNode ? require('./lcc-data.js') : root.LccDaten;
  const K = isNode ? require('./kosten.js') : root.Kosten;
  const KD = isNode ? require('./kosten-data.js') : root.KostenDaten;

  /** Barwertfaktor für eine Zahlung im Jahr t bei Preissteigerung rate und Kalkulationszins zins. */
  function faktor(t, rate, zins) {
    if (!(zins > -1) || !(rate > -1)) throw new Error('Zins und Preissteigerung müssen größer als −100 % sein');
    return Math.pow((1 + rate) / (1 + zins), t);
  }

  /** Parameter mit Standardwerten auffüllen und prüfen. */
  function parameter(p) {
    const o = Object.assign({}, D.PARAMETER, p || {});
    for (const k of ['zins', 'preissteigerung', 'energiepreissteigerung', 'energiepreis', 'gradtagzahl', 'anlagenaufwand']) {
      if (!Number.isFinite(o[k])) throw new Error('Parameter ' + k + ' fehlt oder ist keine Zahl');
    }
    if (o.energiepreis < 0 || o.gradtagzahl < 0 || o.anlagenaufwand <= 0) throw new Error('Energiepreis, Gradtagzahl und Anlagenaufwand dürfen nicht negativ sein');
    o.restwert = !!o.restwert;
    return o;
  }

  /** Jährlicher Endenergiebedarf durch 1 m² Wand in kWh: U · Gt · 24 h / 1000 · ep. */
  function energieJahr(u, p) {
    if (!(u >= 0)) throw new Error('U-Wert fehlt');
    return u * p.gradtagzahl * 0.024 * p.anlagenaufwand;
  }

  /** Einbaujahre (0, n, 2n, …) im Zeitraum T bei Nutzungsdauer n. Anzahl Ersatz = Länge − 1 = ABRUNDEN((T − 1) / n). */
  function einbaujahre(T, n) {
    if (!(T > 0)) throw new Error('Betrachtungszeitraum muss > 0 sein');
    if (!(n > 0)) throw new Error('Nutzungsdauer muss > 0 sein');
    const out = [];
    for (let s = 0; s < T; s += n) out.push(s);
    return out;
  }

  /**
   * Zahlungsplan für 1 m² einer Variante.
   * f = { invest, rueckbau, rsl, massnahmen[], u, istBestand } · Rückgabe: Liste { jahr, modul, name, nominal, barwert }.
   */
  function zahlungen(f, T, p) {
    const ev = [];
    const add = (jahr, modul, name, betrag, rate) => { if (betrag !== 0) ev.push({ jahr, modul, name, nominal: betrag * faktor(jahr, rate, 0), barwert: betrag * faktor(jahr, rate, p.zins) }); };
    const starts = f.istBestand ? [0] : einbaujahre(T, f.rsl);
    if (!f.istBestand) add(0, 'A', 'Investition', f.invest, p.preissteigerung);
    starts.forEach((s, idx) => {
      const ende = idx + 1 < starts.length ? starts[idx + 1] : Infinity; // nächster Ersatz
      if (s > 0) add(s, 'B4', 'Ersatz: Rückbau und Neuinvestition', f.rueckbau + f.invest, p.preissteigerung);
      for (const m of f.massnahmen) {
        if (!(m.intervall > 0)) continue;
        for (let t = s + m.intervall; t <= T && t < ende; t += m.intervall) {
          if (m.intervall > 1 && t >= T) continue;
          add(t, m.modul, m.name, m.kosten + (m.geruest ? D.GERUEST : 0), p.preissteigerung);
        }
      }
    });
    const kwh = energieJahr(f.u, p);
    for (let t = 1; t <= T; t++) add(t, 'B6', 'Heizenergie durch die Wand', kwh * p.energiepreis, p.energiepreissteigerung);
    if (!f.istBestand) {
      const letzter = starts[starts.length - 1];
      if (p.restwert) {
        const rest = Math.max(0, (letzter + f.rsl - T) / f.rsl);
        add(T, 'R', `Restwert (${Math.round(rest * 100)} % der Nutzungsdauer übrig)`, -f.invest * rest, p.preissteigerung);
      } else add(T, 'C', 'Rückbau und Entsorgung am Ende', f.rueckbau, p.preissteigerung);
    }
    return ev.sort((a, b) => a.jahr - b.jahr);
  }

  /** Summen je Modul und kumulierter Barwert je Jahr (0 … T). */
  function auswerten(ev, T) {
    const m2 = { A: 0, B2: 0, B3: 0, B4: 0, B6: 0, C: 0, R: 0, summe: 0, nominal: 0 };
    const kumuliert = new Array(T + 1).fill(0);
    for (const e of ev) { m2[e.modul] += e.barwert; m2.summe += e.barwert; m2.nominal += e.nominal; kumuliert[e.jahr] += e.barwert; }
    for (let t = 1; t <= T; t++) kumuliert[t] += kumuliert[t - 1];
    return { m2, kumuliert };
  }

  // Dämmstoff-Schlüssel vereinheitlichen: Der Branch claude/U-Werte liefert 'mineralwolle', Kosten-Daten und dieses Modul nutzen 'mw'.
  const DAEMMSTOFF_ALIAS = { mineralwolle: 'mw' };
  const daemmstoffKey = (dk) => DAEMMSTOFF_ALIAS[dk] || dk;

  /** Massnahmenliste mit optionalen Änderungen (opts.instandhaltung[system] = Liste). */
  const massnahmen = (sys, opts) => (opts.instandhaltung && opts.instandhaltung[sys]) || D.INSTANDHALTUNG[sys];

  /** Vergleichsfall Bestand (ohne Dämmung) je m². */
  function bestand(uBestand, T, p, opts = {}) {
    const ev = zahlungen({ istBestand: true, massnahmen: massnahmen('bestand', opts), u: uBestand }, T, p);
    const a = auswerten(ev, T);
    return { id: 'bestand', name: 'Bestand ohne Dämmung', uNeu: uBestand, energie: { kWh: energieJahr(uBestand, p), euro: energieJahr(uBestand, p) * p.energiepreis }, ereignisse: ev, ...a };
  }

  /**
   * Lebenszykluskosten aller Dämmvarianten aus dem Sanierungsergebnis.
   * opts = { zeitraum: 20|30|50, parameter: {...}, nutzungsdauer: { wdvs, vhf }, rueckbau: {...}, instandhaltung: {...} }
   */
  function berechnen(san, opts = {}) {
    if (!san || !san.varianten || !(san.bezugsflaeche_m2 > 0)) return null;
    const T = Math.round(opts.zeitraum || 50);
    if (!(T > 0 && T <= 100)) throw new Error('Betrachtungszeitraum muss zwischen 1 und 100 Jahren liegen');
    const p = parameter(opts.parameter);
    const area = san.bezugsflaeche_m2;
    const uB = san.wand && Number.isFinite(san.wand.u) ? san.wand.u : null;
    const ref = uB != null ? bestand(uB, T, p, opts) : null;
    const nd = Object.assign({}, D.NUTZUNGSDAUER, opts.nutzungsdauer || {});
    const rb = opts.rueckbau || D.RUECKBAU;
    const varianten = [];
    const uebersprungen = [];
    for (const v of san.varianten) {
      const dk = daemmstoffKey(v.daemmstoff);
      if (!KD.INVEST[v.system] || !KD.INVEST[v.system][dk]) { uebersprungen.push(`${v.system}/${v.daemmstoff}`); continue; }
      // Bei mehreren Außenwänden (Branch claude/U-Werte) sind d und uNeu flächengewichtet. B6 ist linear in U · Fläche und
      // daher exakt; die Investition ist linear in d, solange keine Wand unter die Preisuntergrenze (60 %) fällt.
      const inv = K.investition(v.system, dk, v.d);
      const f = (invest) => ({ invest, rueckbau: rb[v.system][dk], rsl: nd[v.system], massnahmen: massnahmen(v.system, opts), u: v.uNeu });
      const ev = zahlungen(f(inv.mid), T, p);
      const a = auswerten(ev, T);
      const lo = auswerten(zahlungen(f(inv.lo), T, p), T).m2.summe, hi = auswerten(zahlungen(f(inv.hi), T, p), T).m2.summe;
      let amortisation = null;
      if (ref) for (let t = 0; t <= T; t++) if (a.kumuliert[t] <= ref.kumuliert[t] + 1e-9) { amortisation = t; break; }
      const bs = v.brandschutz || null;
      varianten.push({
        id: `${v.system}-${dk}`, system: v.system, daemmstoff: dk,
        name: `${v.system === 'wdvs' ? 'WDVS' : 'Vorgehängte Fassade'} ${KD.NAMEN.daemmstoff[dk]}`,
        d: v.d, uNeu: v.uNeu, erfuellt: v.erfuellt !== false, zulaessig: !bs || bs.zulaessig, brandschutz: bs,
        nutzungsdauer: nd[v.system], ersatz: einbaujahre(T, nd[v.system]).length - 1,
        invest: inv, energie: { kWh: energieJahr(v.uNeu, p), euro: energieJahr(v.uNeu, p) * p.energiepreis },
        m2: a.m2, lo, hi, kumuliert: a.kumuliert, ereignisse: ev,
        gesamt: { summe: a.m2.summe * area, lo: lo * area, hi: hi * area },
        ersparnis: ref ? { m2: ref.m2.summe - a.m2.summe, gesamt: (ref.m2.summe - a.m2.summe) * area } : null,
        amortisation,
        folgekostenExcel: KD.FOLGEKOSTEN[v.system], // Pauschale der Excel (Blatt LCC) zum Vergleich mit B2 + B3 + B4 + C
      });
    }
    const ok = varianten.filter((x) => x.zulaessig && x.erfuellt);
    const guenstigste = ok.length ? ok.reduce((a, b) => (b.m2.summe < a.m2.summe ? b : a)) : null;
    return {
      zeitraum: T, parameter: p, flaeche: area, flaechenQuelle: san.flaechen ? san.flaechen.quelle : null,
      bestand: ref ? Object.assign(ref, { gesamt: { summe: ref.m2.summe * area } }) : null,
      varianten, uebersprungen, rangfolge: [...varianten].sort((a, b) => a.m2.summe - b.m2.summe).map((x) => x.id), guenstigste,
    };
  }

  const api = { faktor, parameter, energieJahr, einbaujahre, zahlungen, auswerten, bestand, berechnen, daemmstoffKey };
  if (isNode) module.exports = api; else root.Lcc = api;
})(typeof self !== 'undefined' ? self : this);
