/* Gebäude mit mehreren Außenwänden: Bestand, Dämmdicken nach GModG und Fenster je Wand, dazu Gesamtwerte.
 * Rein funktional, ohne DOM -> in Node testbar. Browser: window.Gebaeude, Node: require('./gebaeude.js').
 *
 * Eingang:
 *   { baujahr, geschosse, gk: 'auto'|'gk13'|'gk45'|'hochhaus', uk: 'holz'|'alu', rahmenanteil (0–1),
 *     wahl: { rahmen, verglasung },
 *     waende: [{ id, name, konstr, dicke (m, ohne Putz), quelle: 'annahme'|'aufmass',
 *                fassade (m² brutto, nur bei Annahme), fenster: [{ b, h }] (nur bei Annahme),
 *                aufmass: { aWand (m² netto), fenster: [{ b, h }] } (nur bei Aufmaß) }] }
 * Ausgang: siehe docs/schnittstelle-sanierung.md (Gesamtwerte wie bisher + waende[]). */
(function (root) {
  'use strict';
  const B = typeof module !== 'undefined' && module.exports ? require('./bauphysik.js') : root.Bauphysik;

  const summe = (arr, f) => arr.reduce((a, x) => a + f(x), 0);
  const unik = (arr) => [...new Set(arr)];

  /** Flächen einer Wand: bei Aufmaß netto vom Foto, sonst Fassade brutto minus Fenster. */
  function wandFlaechen(w) {
    const aufm = w.quelle === 'aufmass' && w.aufmass && w.aufmass.aWand > 0;
    const fenster = ((aufm ? w.aufmass.fenster : w.fenster) || []).filter((f) => f && f.b > 0 && f.h > 0).map((f) => ({ b: +f.b, h: +f.h }));
    const aF = summe(fenster, (f) => f.b * f.h);
    if (aufm) return { quelle: 'aufmass', fenster, fenster_m2: aF, netto_m2: w.aufmass.aWand, brutto_m2: w.aufmass.aWand + aF };
    const brutto = +w.fassade;
    return { quelle: 'annahme', fenster, fenster_m2: aF, brutto_m2: brutto, netto_m2: brutto - aF };
  }

  function berechne(e) {
    const fehler = [];
    const gkAuto = B.gebaeudeklasse(e.geschosse);
    const gkKey = e.gk && e.gk !== 'auto' ? e.gk : gkAuto.key;
    const uk = e.uk || 'holz', anteil = e.rahmenanteil >= 0 ? e.rahmenanteil : 0.3;
    const wahl = { rahmen: (e.wahl && e.wahl.rahmen) || 'pvc', verglasung: (e.wahl && e.wahl.verglasung) || 'dreifach' };
    const klasse = B.baualtersklasse(e.baujahr);
    const gebaeude = { baujahr: e.baujahr, baualtersklasse: klasse.text, geschosse: gkAuto.geschosse, hoeheOberstesGeschoss_m: gkAuto.hoehe, gebaeudeklasse: gkKey, manuell: !!(e.gk && e.gk !== 'auto') };
    if (!e.waende || !e.waende.length) throw new Error('Mindestens eine Außenwand angeben.');

    // ---------- je Wand ----------
    const waende = e.waende.map((w, i) => {
      const fl = wandFlaechen(w);
      const r = {
        id: w.id || `w${i + 1}`, nr: i + 1, name: (w.name || '').trim() || `Außenwand ${i + 1}`, quelle: fl.quelle,
        konstruktion: w.konstr, dicke_m: w.dicke, brutto_m2: fl.brutto_m2, fenster_m2: fl.fenster_m2, netto_m2: fl.netto_m2,
        fenster: fl.fenster, bestand: null, varianten: [], fensterGewaehlt: null, fehler: [],
      };
      if (!(fl.netto_m2 > 0)) r.fehler.push(fl.quelle === 'annahme' ? 'Fensterfläche ist größer als die Fassade – Flächen prüfen.' : 'Keine Wandfläche aus dem Aufmaß.');
      try {
        const wand = B.bestandswand(e.baujahr, w.konstr, w.dicke);
        r.bestand = { konstruktion: wand.konstruktion, gewaehlt: w.konstr, u: wand.u, R: wand.R, zeile: wand.zeile, quelle: wand.quelle, hinweise: wand.hinweise };
        r.varianten = B.variantenWand(wand, { gk: gkKey, vhf: { uk } }).map((x) => ({
          ...x, flaeche_m2: fl.netto_m2, volumen_m3: fl.netto_m2 > 0 ? fl.netto_m2 * x.d : 0, volumen_gleicheWirkung_m3: fl.netto_m2 > 0 ? fl.netto_m2 * x.dTheoretisch : 0,
        }));
      } catch (err) { r.fehler.push(err.message); }
      if (fl.fenster.length) {
        try { r.fensterGewaehlt = B.fensterTausch(fl.fenster, wahl.rahmen, wahl.verglasung, anteil); } catch (err) { r.fehler.push(err.message); }
      }
      r.fehler.forEach((t) => fehler.push(`${r.name}: ${t}`));
      return r;
    });

    // ---------- Gesamtwerte (nur gültige Wände) ----------
    const ok = waende.filter((w) => !w.fehler.length && w.netto_m2 > 0 && w.varianten.length);
    const A = summe(ok, (w) => w.netto_m2);
    const out = { fehler, gebaeude, waende, unterkonstruktion_vhf: uk };
    const alleFenster = waende.flatMap((w) => w.fenster);
    const qs = unik(waende.map((w) => w.quelle));
    out.flaechen = {
      quelle: qs.length === 1 ? qs[0] : 'teilweise', anzahlWaende: waende.length,
      fassadeBrutto_m2: summe(waende, (w) => w.brutto_m2 || 0), wandNetto_m2: summe(waende, (w) => (w.netto_m2 > 0 ? w.netto_m2 : 0)), fenster: alleFenster,
    };
    if (!ok.length) return out;
    out.bezugsflaeche_m2 = A;

    // Bestand gesamt: flächengewichteter U-Wert; Wandart/-stärke der größten Wand (Kompatibilität mit älteren Lesern)
    const groesste = ok.reduce((a, w) => (w.netto_m2 > a.netto_m2 ? w : a), ok[0]);
    out.wand = {
      baujahr: e.baujahr, baualtersklasse: klasse.text, konstruktion: groesste.bestand.konstruktion, gesamtDicke_m: groesste.dicke_m,
      u: summe(ok, (w) => w.bestand.u * w.netto_m2) / A, uMin: Math.min(...ok.map((w) => w.bestand.u)), uMax: Math.max(...ok.map((w) => w.bestand.u)),
      quelle: groesste.bestand.quelle, hinweise: unik(ok.flatMap((w) => w.bestand.hinweise)), einheitlich: unik(ok.map((w) => w.bestand.konstruktion + '|' + w.dicke_m)).length === 1,
    };

    // Varianten: je System × Dämmstoff über alle Wände; d und U flächengewichtet, Mengen summiert
    out.varianten = ok[0].varianten.map((v0, k) => {
      const je = ok.map((w) => ({ w, v: w.varianten[k] }));
      const fl = (f) => summe(je, ({ w, v }) => f(v) * w.netto_m2) / A;
      return {
        system: v0.system, daemmstoff: v0.daemmstoff, unterkonstruktion: v0.unterkonstruktion, lambda: v0.lambda, deltaU: v0.deltaU, uMax: v0.uMax,
        d: fl((v) => v.d), dTheoretisch: fl((v) => v.dTheoretisch), uNeu: fl((v) => v.uNeu),
        dMin: Math.min(...je.map(({ v }) => v.d)), dMax: Math.max(...je.map(({ v }) => v.d)),
        erfuellt: je.every(({ v }) => v.erfuellt), brandschutz: v0.brandschutz, warnungen: unik(je.flatMap(({ v }) => v.warnungen)),
        flaeche_m2: A, volumen_m3: summe(je, ({ v }) => v.volumen_m3), volumen_gleicheWirkung_m3: summe(je, ({ v }) => v.volumen_gleicheWirkung_m3),
        proWand: je.map(({ w, v }) => ({ id: w.id, name: w.name, flaeche_m2: w.netto_m2, d: v.d, dTheoretisch: v.dTheoretisch, uNeu: v.uNeu, volumen_m3: v.volumen_m3 })),
      };
    });

    // Fenster: Optionen über alle Fenster aller Wände; gewählter Typ gilt für das ganze Gebäude
    if (alleFenster.length) {
      const opts = B.fensterOptionen(alleFenster, anteil);
      const gew = opts.find((o) => o.rahmen === wahl.rahmen && o.verglasung === wahl.verglasung) || null;
      out.fenster = { anzahl: alleFenster.length, flaeche: opts[0].flaeche, rahmenanteil: anteil, optionen: opts, wahl, gewaehlt: gew };
    } else out.fenster = null;
    return out;
  }

  const api = { berechne, wandFlaechen };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Gebaeude = api;
})(typeof self !== 'undefined' ? self : this);
