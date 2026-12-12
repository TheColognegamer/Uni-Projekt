/* PDF-Bericht „Fassadensanierung“ aus dem Ergebnis des Sanierungsmoduls (window.SanierungUI.ergebnis()).
 * Nutzt MiniPDF (src/pdf.js) und Bauphysik (src/bauphysik.js). Im Browser: window.PdfBericht.erzeugen(r). */
(function (root) {
  'use strict';
  const MiniPDF = typeof module !== 'undefined' && module.exports ? require('./pdf.js').MiniPDF : root.MiniPDF;
  const BP = typeof module !== 'undefined' && module.exports ? require('./bauphysik.js') : root.Bauphysik;

  const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '–');
  const AKZENT = '#0b6bcb', GRAU = '#5b6475', LINIE = '#d9dde5', HELL = '#f1f4f8', ROT = '#b42318', GRUEN = '#1a7f45';

  function erzeugen(r, B = BP, opts = {}) {
    if (!r || !r.varianten || !r.wand) throw new Error('Noch kein vollständiges Ergebnis – bitte Eingaben prüfen.');
    const doc = new MiniPDF();
    const L = 50, R = doc.W - 50, BREITE = R - L, UNTEN = doc.H - 60;
    let y = 0;
    const neueSeite = () => { doc.addPage(); y = 56; };
    const platz = (h) => { if (y + h > UNTEN) neueSeite(); };

    const absatz = (text, o = {}) => {
      const size = o.size || 9.5, lh = size * 1.35;
      doc.wrap(text, o.breite || BREITE, size, o.bold).forEach((z) => { platz(lh); doc.text(o.x || L, y + size, z, { size, bold: o.bold, color: o.color }); y += lh; });
    };
    const titel = (text) => {
      platz(40); y += 14;
      doc.text(L, y + 11, text, { size: 12, bold: true, color: AKZENT });
      y += 16; doc.line(L, y, R, y, { color: LINIE, w: 0.8 }); y += 8;
    };
    const liste = (punkte, size = 9) => punkte.forEach((p) => {
      const zeilen = doc.wrap(p, BREITE - 12, size);
      platz(zeilen.length * size * 1.35 + 2);
      doc.text(L + 2, y + size, '•', { size, color: GRAU });
      zeilen.forEach((z) => { doc.text(L + 12, y + size, z, { size }); y += size * 1.35; });
      y += 2;
    });
    /** Tabelle mit Zeilenumbruch in Zellen und Seitenumbruch (Kopf wird wiederholt) */
    const tabelle = (spalten, zeilen, o = {}) => {
      const size = o.size || 9, lh = size * 1.3, pad = 4;
      const summe = spalten.reduce((a, s) => a + s.w, 0), k = BREITE / summe;
      const ws = spalten.map((s) => s.w * k);
      const zelle = (txt, i, bold) => doc.wrap(txt == null ? '' : String(txt), ws[i] - 2 * pad, size, bold);
      const kopf = () => {
        const h = Math.max(...spalten.map((s, i) => zelle(s.t, i, true).length)) * lh + 2 * pad;
        doc.rect(L, y, BREITE, h, { fill: HELL });
        let x = L;
        spalten.forEach((s, i) => {
          zelle(s.t, i, true).forEach((z, j) => doc.text(s.align === 'right' ? x + ws[i] - pad : x + pad, y + pad + size + j * lh, z, { size, bold: true, align: s.align }));
          x += ws[i];
        });
        y += h;
      };
      platz(40); kopf();
      zeilen.forEach((row) => {
        const zell = row.zellen.map((t, i) => zelle(t, i, row.bold));
        const h = Math.max(...zell.map((z) => z.length)) * lh + 2 * pad;
        if (y + h > UNTEN) { neueSeite(); kopf(); }
        if (row.fill) doc.rect(L, y, BREITE, h, { fill: row.fill });
        let x = L;
        zell.forEach((zs, i) => {
          const s = spalten[i], farbe = (row.farben && row.farben[i]) || row.color;
          zs.forEach((z, j) => doc.text(s.align === 'right' ? x + ws[i] - pad : x + pad, y + pad + size + j * lh, z, { size, bold: row.bold, color: farbe, align: s.align }));
          x += ws[i];
        });
        y += h; doc.line(L, y, R, y, { color: LINIE, w: 0.5 });
      });
      y += 4;
    };

    // ---------- Kopf ----------
    neueSeite();
    doc.rect(L, y - 6, BREITE, 4, { fill: AKZENT });
    y += 12;
    doc.text(L, y + 16, 'Fassadensanierung – Ergebnisbericht', { size: 18, bold: true });
    y += 26;
    const datum = opts.datum || new Date().toLocaleDateString('de-DE');
    doc.text(L, y + 9, `Grobabschätzung für Leistungsphase 2 · erstellt am ${datum}`, { size: 9.5, color: GRAU });
    y += 22;

    // Kennzahlen
    const w = r.wand, g = r.gebaeude || {}, gk = B.GEBAEUDEKLASSEN[g.gebaeudeklasse] || { kurz: '–' };
    const waende = r.waende && r.waende.length ? r.waende : null;
    const dickeCm = (m) => fmt(m * 100, Math.round(m * 1000) % 10 ? 1 : 0);
    const quelleText = (q) => (q === 'aufmass' ? 'aus Aufmaß' : q === 'teilweise' ? 'teils Aufmaß' : 'Annahme');
    const uText = Number.isFinite(w.uMin) && w.uMin !== w.uMax ? `${fmt(w.uMin, 1)}–${fmt(w.uMax, 1)}` : fmt(w.u, 1);
    const kpis = [
      ['Baujahr', String(w.baujahr), w.baualtersklasse],
      ['Außenwände', waende ? String(waende.length) : '1', waende ? 'einzeln berechnet' : ''],
      ['U-Wert Wand heute', `${uText} W/(m²K)`, `Ziel ≤ ${fmt(B.ANFORDERUNG.aussenwand.uMax)}`],
      ['Gebäudeklasse', gk.kurz, `${g.geschosse || '–'} Geschosse`],
      ['Wand netto', `${fmt(r.bezugsflaeche_m2, 0)} m²`, quelleText(r.flaechen && r.flaechen.quelle)],
      ['Fenster', r.fenster ? `${r.fenster.anzahl} Stk.` : '–', r.fenster ? `${fmt(r.fenster.flaeche, 1)} m²` : ''],
    ];
    const kb = (BREITE - 5 * 6) / 6;
    kpis.forEach((k, i) => {
      const x = L + i * (kb + 6);
      doc.rect(x, y, kb, 48, { fill: HELL });
      doc.text(x + 6, y + 13, k[0], { size: 7.2, color: GRAU });
      doc.text(x + 6, y + 30, k[1], { size: 11, bold: true });
      doc.text(x + 6, y + 42, k[2], { size: 7.2, color: GRAU });
    });
    y += 58;
    let nr = 0; const T = (t) => titel(`${++nr}  ${t}`);

    // ---------- Gebäude ----------
    T('Gebäude');
    tabelle([{ t: 'Merkmal', w: 1.3 }, { t: 'Wert', w: 3 }], [
      ['Baujahr / Baualtersklasse', `${w.baujahr} / ${w.baualtersklasse}`],
      ['Geschosse / Gebäudeklasse', `${g.geschosse || '–'} Geschosse, ${g.manuell ? 'manuell gewählt' : 'Fußboden oberstes Geschoss ca. ' + fmt(g.hoeheOberstesGeschoss_m, 1) + ' m'} → ${gk.name || '–'}`],
      ['Flächen gesamt', `${waende ? waende.length + ' Außenwände, ' : ''}Fassade ${fmt(r.flaechen && r.flaechen.fassadeBrutto_m2 != null ? r.flaechen.fassadeBrutto_m2 : r.bezugsflaeche_m2 + (r.fenster ? r.fenster.flaeche : 0))} m², davon ${r.fenster ? r.fenster.anzahl + ' Fenster mit ' + fmt(r.fenster.flaeche) + ' m²' : 'keine Fenster'} → Wand netto ${fmt(r.bezugsflaeche_m2)} m² (${r.flaechen && r.flaechen.quelle === 'aufmass' ? 'aus dem Foto-Aufmaß' : r.flaechen && r.flaechen.quelle === 'teilweise' ? 'teils Foto-Aufmaß, teils Annahme' : 'Annahme'})`],
    ].map((z) => ({ zellen: z })), { size: 9 });

    // ---------- Außenwände ----------
    T('Außenwände im Bestand');
    const wl = waende || [{ nr: 1, name: 'Außenwand', quelle: r.flaechen && r.flaechen.quelle, dicke_m: w.gesamtDicke_m, bestand: { konstruktion: w.konstruktion, u: w.u }, brutto_m2: r.bezugsflaeche_m2 + (r.fenster ? r.fenster.flaeche : 0), fenster: (r.flaechen && r.flaechen.fenster) || [], fenster_m2: r.fenster ? r.fenster.flaeche : 0, netto_m2: r.bezugsflaeche_m2, fehler: [] }];
    const konName = (k) => { const x = B.WANDKONSTRUKTIONEN[k]; return x ? x.name.replace(/:.*/, '') : k || '–'; };
    tabelle([
      { t: 'Nr.', w: 0.35 }, { t: 'Wand', w: 1.15 }, { t: 'Wandaufbau', w: 1.6 }, { t: 'Stärke', w: 0.6, align: 'right' }, { t: 'U heute', w: 0.6, align: 'right' },
      { t: 'Fassade', w: 0.75, align: 'right' }, { t: 'Fenster', w: 0.85, align: 'right' }, { t: 'Wand netto', w: 0.8, align: 'right' }, { t: 'Flächen', w: 0.75 },
    ], [...wl.map((x) => ({
      zellen: [x.nr, x.name, x.bestand ? konName(x.bestand.konstruktion) : '–', `${dickeCm(x.dicke_m)} cm`, x.bestand ? fmt(x.bestand.u, 2) : '–',
        `${fmt(x.brutto_m2, 1)} m²`, `${x.fenster.length} / ${fmt(x.fenster_m2, 1)} m²`, x.fehler.length ? 'Fehler' : `${fmt(x.netto_m2, 1)} m²`, quelleText(x.quelle)],
      farben: x.fehler.length ? { 7: ROT } : undefined,
    })), ...(wl.length > 1 ? [{ zellen: ['', 'Summe', '', '', `Ø ${fmt(w.u, 2)}`, `${fmt(wl.filter((x) => !x.fehler.length).reduce((a, x) => a + x.brutto_m2, 0), 1)} m²`,
      `${r.fenster ? r.fenster.anzahl : 0} / ${fmt(r.fenster ? r.fenster.flaeche : 0, 1)} m²`, `${fmt(r.bezugsflaeche_m2, 1)} m²`, ''], bold: true, fill: HELL }] : [])], { size: 8.3 });
    absatz(`U heute = Pauschalwert nach ${w.quelle}${wl.length > 1 ? '; Ø flächengewichtet über die Wand-netto-Flächen' : ''}. Wandstärke ohne Putz.`, { size: 8, color: GRAU });
    const wFehler = wl.filter((x) => x.fehler.length);
    if (wFehler.length) liste(wFehler.map((x) => `${x.name}: ${x.fehler.join(' ')} – nicht in den Summen enthalten.`), 8.5);

    // ---------- Anforderungen ----------
    T('Anforderungen nach Sanierung');
    absatz(`Nach ${B.ANFORDERUNG.quelle} gelten bei Erneuerung der Bauteile: jede Außenwand U ≤ ${fmt(B.ANFORDERUNG.aussenwand.uMax)} W/(m²K), jedes Fenster Uw ≤ ${fmt(B.ANFORDERUNG.fenster.uMax, 1)} W/(m²K). Brandschutz: Zulässigkeit der Dämmstoffe nach Gebäudeklasse (MBO § 28, MVV TB Anhang 6).`);

    // ---------- Dämmung gesamt ----------
    T(waende && waende.length > 1 ? 'Dämmvarianten für das ganze Gebäude' : 'Dämmvarianten');
    const uk = r.unterkonstruktion_vhf ? B.UNTERKONSTRUKTION[r.unterkonstruktion_vhf].name : '';
    const mehr = !!waende && waende.length > 1;
    const plattenText = (x) => (Number.isFinite(x.dMin) && x.dMin !== x.dMax ? `${fmt(x.dMin * 100, 0)}–${fmt(x.dMax * 100, 0)} cm` : `${fmt(x.d * 100, 0)} cm`);
    tabelle([
      { t: 'System', w: 1.5 }, { t: 'Dämmstoff', w: 1.15 }, { t: 'λ W/(mK)', w: 0.75, align: 'right' }, { t: mehr ? 'Dicke exakt Ø' : 'Dicke exakt', w: 0.9, align: 'right' },
      { t: 'Platte', w: 0.85, align: 'right' }, { t: mehr ? 'U neu Ø' : 'U neu', w: 0.7, align: 'right' }, { t: 'Menge', w: 0.8, align: 'right' }, { t: 'Brandschutz', w: 1.45 },
    ], r.varianten.map((x) => {
      const ok = x.brandschutz.zulaessig;
      return {
        zellen: [x.system === 'vhf' ? `Vorhangfassade (${uk.replace('-Unterkonstruktion', '-UK')})` : 'WDVS', B.DAEMMSTOFFE[x.daemmstoff].name,
          fmt(x.lambda, 3), `${fmt(x.dTheoretisch * 100, 1)} cm`, plattenText(x), fmt(x.uNeu, 3), `${fmt(x.volumen_m3, 1)} m³`,
          ok ? (x.brandschutz.auflage ? 'zulässig mit Auflage' : 'zulässig') : 'nicht zulässig'],
        color: ok ? undefined : GRAU, farben: { 7: ok ? GRUEN : ROT },
      };
    }), { size: 8.5 });
    absatz(`Dicke exakt = Dämmdicke für genau U = 0,24 (Vergleich bei gleicher Dämmwirkung). Platte = auf 2 cm aufgerundete Ausführungsdicke${mehr ? ', je Außenwand berechnet (Spanne über alle Wände)' : ''}. Menge = Wand netto × Plattendicke${mehr ? ', summiert über alle Wände' : ''}.`, { size: 8, color: GRAU });
    const auflagen = [...new Set(r.varianten.filter((x) => x.brandschutz.zulaessig && x.brandschutz.auflage).map((x) => `${B.DAEMMSTOFFE[x.daemmstoff].name} (${B.SYSTEME[x.system].name}): ${x.brandschutz.auflage}`))];
    const gruende = [...new Set(r.varianten.filter((x) => !x.brandschutz.zulaessig).map((x) => `${B.SYSTEME[x.system].name} mit ${B.DAEMMSTOFFE[x.daemmstoff].name}: ${x.brandschutz.grund}`))];
    if (auflagen.length || gruende.length) { y += 4; liste([...auflagen.map((t) => 'Auflage – ' + t), ...gruende.map((t) => 'Nicht zulässig – ' + t)], 8.5); }

    // ---------- Dämmung je Wand ----------
    if (mehr) {
      T('Plattendicke und Menge je Außenwand');
      const kurz = { mineralwolle: 'MW', eps: 'EPS', holzfaser: 'HF' };
      const vs = r.varianten;
      tabelle([{ t: 'Wand', w: 1.3 }, { t: 'netto', w: 0.7, align: 'right' }, ...vs.map((x) => ({ t: `${x.system === 'vhf' ? 'VHF' : 'WDVS'} ${kurz[x.daemmstoff] || x.daemmstoff}${x.brandschutz.zulaessig ? '' : ' *'}`, w: 0.75, align: 'right' }))],
        [...waende.filter((x) => !x.fehler.length).map((x) => ({
          zellen: [`${x.nr} ${x.name}`, `${fmt(x.netto_m2, 1)} m²`, ...vs.map((v) => { const p = v.proWand.find((q) => q.id === x.id); return p ? `${fmt(p.d * 100, 0)} / ${fmt(p.volumen_m3, 1)}` : '–'; })],
          farben: Object.fromEntries(vs.map((v, k) => [k + 2, v.brandschutz.zulaessig ? undefined : GRAU])),
        })), { zellen: ['Summe', `${fmt(r.bezugsflaeche_m2, 1)} m²`, ...vs.map((v) => `${plattenText(v).replace(' cm', '')} / ${fmt(v.volumen_m3, 1)}`)], bold: true, fill: HELL }], { size: 7.4 });
      absatz('Je Zelle: Plattendicke in cm / Dämmstoffmenge in m³. MW = Mineralwolle, HF = Holzfaser, VHF = hinterlüftete Vorhangfassade. * = in dieser Gebäudeklasse nicht zulässig (nur zum Vergleich).', { size: 8, color: GRAU });
    }

    // ---------- Fenster ----------
    T('Fenster');
    if (r.fenster) {
      const o0 = r.fenster.optionen[0], wahl = r.fenster.wahl;
      const istWahl = (f) => !!wahl && f.rahmen === wahl.rahmen && f.verglasung === wahl.verglasung;
      const gw = r.fenster.optionen.find(istWahl);
      if (gw) absatz(`Gewähltes Fenster${mehr ? ' (für alle Außenwände)' : ''}: ${B.RAHMEN[gw.rahmen].name}, ${B.VERGLASUNG[gw.verglasung].name}-Verglasung – Uw = ${fmt(gw.uwNeu)} W/(m²K), ${gw.erfuellt ? 'zulässig nach GModG' : 'nicht zulässig nach GModG'}.`, { bold: true });
      tabelle([{ t: 'Rahmen', w: 1.6 }, { t: 'Verglasung', w: 1 }, { t: 'Uw W/(m²K)', w: 1, align: 'right' }, { t: 'GModG (Uw ≤ 1,3)', w: 1.4 }],
        [...r.fenster.optionen].sort((a, b) => a.uwNeu - b.uwNeu).map((f) => ({
          zellen: [B.RAHMEN[f.rahmen].name + (istWahl(f) ? '  (gewählt)' : ''), B.VERGLASUNG[f.verglasung].name, fmt(f.uwNeu), f.erfuellt ? 'zulässig' : 'nicht zulässig'],
          color: f.erfuellt ? undefined : GRAU, farben: { 3: f.erfuellt ? GRUEN : ROT }, bold: istWahl(f), fill: istWahl(f) ? HELL : undefined,
        })), { size: 9 });
      absatz(`${r.fenster.anzahl} Fenster mit zusammen ${fmt(r.fenster.flaeche)} m² (Glas ${fmt(o0.flaecheGlas)} m², Rahmen ${fmt(o0.flaecheRahmen)} m², Rahmenanteil ${fmt(r.fenster.rahmenanteil * 100, 0)} %). Uw (flächengewichtet) nach DIN EN ISO 10077-1; zulässig nur, wenn jedes einzelne Fenster den Höchstwert einhält.`, { size: 8, color: GRAU });

      // Fensterliste: jedes Fenster mit Größe
      if (waende) {
        y += 4; absatz('Fensterliste je Außenwand (gewählter Fenstertyp)', { bold: true, size: 10 });
        waende.filter((x) => !x.fehler.length).forEach((x) => {
          platz(60); y += 2;
          absatz(`${x.nr} · ${x.name}: ${x.fenster.length ? x.fenster.length + ' Fenster, ' + fmt(x.fenster_m2) + ' m²' : 'keine Fenster'}`, { bold: true, size: 9 });
          if (!x.fenster.length) return;
          const ein = (x.fensterGewaehlt && x.fensterGewaehlt.einzeln) || [];
          tabelle([{ t: 'Nr.', w: 0.5 }, { t: 'Breite', w: 0.9, align: 'right' }, { t: 'Höhe', w: 0.9, align: 'right' }, { t: 'Fläche', w: 1, align: 'right' }, { t: 'Uw W/(m²K)', w: 1, align: 'right' }, { t: 'GModG', w: 1.1 }],
            [...x.fenster.map((f, k) => {
              const e = ein[k], ok = e ? e.uw <= B.ANFORDERUNG.fenster.uMax + 1e-9 : true;
              return { zellen: [k + 1, `${fmt(f.b)} m`, `${fmt(f.h)} m`, `${fmt(f.b * f.h)} m²`, e ? fmt(e.uw) : '–', e ? (ok ? 'zulässig' : 'nicht zulässig') : ''], farben: { 5: ok ? GRUEN : ROT } };
            }), { zellen: ['', '', 'Summe', `${fmt(x.fenster_m2)} m²`, '', ''], bold: true, fill: HELL }], { size: 8.3 });
        });
      }
    } else absatz('Keine Fenster angegeben.');

    // ---------- 5 Hinweise ----------
    const hinweise = [...new Set([...(w.hinweise || []), ...r.varianten.flatMap((x) => x.warnungen)])];
    if (hinweise.length) { T('Hinweise'); liste(hinweise); }

    // ---------- Grundlagen ----------
    T('Grundlagen und Annahmen');
    liste([
      'U-Wert Bestand: Bekanntmachung der Regeln zur Datenaufnahme und Datenverwendung im Wohngebäudebestand vom 08.10.2020 (BAnz AT 04.12.2020 B1), Tabelle 2.',
      'Höchstwerte nach Sanierung: Gebäudemodernisierungsgesetz (GModG, vormals GEG) Anlage 7.',
      'Dämmdicke nach DIN EN ISO 6946: WDVS mit Rse = 0,04; hinterlüftete Fassade mit Rse = Rsi = 0,13 m²K/W und Wärmebrückenzuschlag ΔU (Holz-UK 0,02, Alu-UK 0,04 W/(m²K), Annahme).',
      'Wärmeleitfähigkeit laut Projektkonzept: Mineralwolle und EPS 0,035, Holzfaser 0,040 W/(mK); maßgeblich ist das Produktdatenblatt.',
      `Fenster nach DIN EN ISO 10077-1 mit Richtwerten: Ug 2-fach ${fmt(B.VERGLASUNG.zweifach.ug, 1)} / 3-fach ${fmt(B.VERGLASUNG.dreifach.ug, 1)}, Uf ${fmt(B.RAHMEN.pvc.uf, 1)}–${fmt(B.RAHMEN.holz.uf, 1)}, ψ ${fmt(B.VERGLASUNG.dreifach.psi)} W/(mK) (warme Kante).`,
      'Mehrere Außenwände: jede Wand wird mit eigenem Wandaufbau, eigener Wandstärke und eigenen Flächen berechnet; Gesamtwerte sind Summen bzw. flächengewichtete Mittel.',
      `Gebäudeklasse vereinfacht aus der Höhe (${fmt(B.EG_HOEHE, 1)} m + ${fmt(B.GESCHOSSHOEHE, 1)} m je Geschoss); Zahl und Größe der Nutzungseinheiten nicht berücksichtigt.`,
    ], 8.5);
    y += 6;
    absatz('Dieser Bericht ist eine grobe Abschätzung für Leistungsphase 2 und ersetzt keine Fachplanung (Wärme-, Feuchte- und Brandschutz, Statik). Kosten und CO₂-Bilanz werden im Kosten-/LCA-Modul ergänzt.', { size: 8, color: GRAU });

    // Fußzeilen
    doc.pages.forEach((p, i) => {
      doc.cur = p;
      doc.line(L, doc.H - 40, R, doc.H - 40, { color: LINIE });
      doc.text(L, doc.H - 28, 'Fassadensanierungstool für Wohngebäude der 1950er- bis 1970er-Jahre · Gruppe 2 · TH Köln', { size: 7.5, color: GRAU });
      doc.text(R, doc.H - 28, `Seite ${i + 1} von ${doc.pages.length}`, { size: 7.5, color: GRAU, align: 'right' });
    });
    return doc.output({ title: 'Fassadensanierung – Ergebnisbericht' });
  }

  const api = { erzeugen };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PdfBericht = api;
})(typeof self !== 'undefined' ? self : this);
