/* Prüft den LCA-Rechenkern gegen die Excel LCA_Fassadensanierung_WDVS_VHF.xlsx (Startwerte der Dicken).
 * Aufruf: node tests/lca.test.js
 * Excel und App rechnen mit denselben Daten (Stand 11.12.2026): graues EPS 15 kg/m³, Nutzungsdauern BBSR 2026,
 * Holz-Alu-Fenster. Wird eine Annahme in src/lca-data.js geändert, zuerst die Excel anpassen, dann hier die Sollwerte. */
const assert = require('assert');
const D = require('../src/lca-data.js');
const L = require('../src/lca.js');
const B = require('../src/bauphysik.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// 1) Austauschzyklen: n = ABRUNDEN((T − 1) / RSL)
assert.strictEqual(L.austausch(30, 40), 0);
assert.strictEqual(L.austausch(50, 40), 1);
assert.strictEqual(L.austausch(50, 50), 0);
assert.strictEqual(L.austausch(30, 30), 0);
assert.strictEqual(L.austausch(50, 30), 1);
assert.throws(() => L.austausch(30, 0), /Nutzungsdauer/);
// QNG/BNB-Regel (aufrunden) = Spalte „Austauschzyklen bei 50 a“ der BBSR-Tabelle 2026
for (const rsl of [15, 18, 20, 25, 30, 35, 40, 45, 50, 60]) {
  assert.strictEqual(L.austausch(50, rsl), Math.ceil(50 / rsl) - 1, 'Aufrunden nach QNG, RSL ' + rsl);
}
assert.strictEqual(L.austausch(50, 45), 1, 'Putz auf WD (335.314.25, 45 a): 1 Austausch in 50 a laut BBSR');

// 2) Fenstergeometrie Normfenster 1,23 × 1,48 m (Blatt Parameter)
const fg = L.fensterGeometrie();
near(fg.blendrahmen, 2.9773676115, 1e-9, 'Blendrahmen m/m²');
near(fg.fluegelrahmen, 2.7576356845, 1e-9, 'Flügelrahmen m/m²');
near(fg.glas, 0.7, 1e-12, 'Glasanteil');
near(fg.beschlag, 0.5493298176, 1e-9, 'Beschläge Stk/m²');

// 3) Einzelne Schichten (Blatt LCA_Schichten)
const sch = (sys, code) => D.SCHICHTEN[sys].find((s) => s.code === code);
const mw = L.schichtGwp(sch('wdvs', 'W-D-MW'), 50);
near(mw.menge, 0.1648, 1e-12, 'Menge MW WDVS');
near(mw.herstellung, 19.90784, 1e-9, 'A1–A3 MW WDVS');
near(mw.total, 20.26890032, 1e-8, 'GWP 50 a MW WDVS (Nutzungsdauer 50 a, kein Austausch)');
near(L.schichtGwp(sch('wdvs', 'W-ARM'), 30).menge, 6.72, 1e-9, 'Armierung kg/m² = d · ρ · (1+f)');
near(L.schichtGwp(sch('vhf', 'V-B-ALU'), 30).total, 61.07157, 1e-8, 'Alublech 30 a');
near(L.schichtGwp(sch('fenster', 'F-R-PVC-B'), 50).total, 33.284290266, 1e-8, 'PVC-Blendrahmen 50 a');

// 4) Alle Varianten je m² (Blatt Variantenvergleich, Spalten G/H)
const SOLL_FASSADE = {
  'WDVS Mineralwolle / mineralischer Putz': [29.27813454, 34.62338926],
  'WDVS Mineralwolle / Silikatputz': [30.38472324, 36.83656666],
  'WDVS EPS / mineralischer Putz': [26.97408222, 32.31933694],
  'WDVS EPS / Silikatputz': [28.08067092, 34.53251434],
  'WDVS Holzfaser / mineralischer Putz': [24.50311222, 29.84836694],
  'WDVS Holzfaser / Silikatputz': [25.60970092, 32.06154434],
  'VHF Mineralwolle / Holz-UK / Holzbekleidung': [19.3348394, 19.3348394],
  'VHF Mineralwolle / Holz-UK / Metallbekleidung': [75.0308414, 75.0308414],
  'VHF Mineralwolle / Alu-UK / Holzbekleidung': [41.1438644, 41.1438644],
  'VHF Mineralwolle / Alu-UK / Metallbekleidung': [96.8398664, 96.8398664],
  'VHF EPS / Holz-UK / Holzbekleidung': [25.903685, 25.903685],
  'VHF EPS / Holz-UK / Metallbekleidung': [81.599687, 81.599687],
  'VHF EPS / Alu-UK / Holzbekleidung': [47.71271, 47.71271],
  'VHF EPS / Alu-UK / Metallbekleidung': [103.408712, 103.408712],
  'VHF Holzfaser / Holz-UK / Holzbekleidung': [23.432715, 23.432715],
  'VHF Holzfaser / Holz-UK / Metallbekleidung': [79.128717, 79.128717],
  'VHF Holzfaser / Alu-UK / Holzbekleidung': [45.24174, 45.24174],
  'VHF Holzfaser / Alu-UK / Metallbekleidung': [100.937742, 100.937742],
};
const fv = L.fassadenVarianten();
assert.strictEqual(fv.length, 18, '18 Fassadenvarianten');
fv.forEach((v) => {
  const soll = SOLL_FASSADE[v.name];
  assert.ok(soll, 'Variante fehlt in Excel: ' + v.name);
  const r = L.jeZeitraum(v.system, v.konfig);
  near(r[30].total, soll[0], 1e-6, v.name + ' 30 a');
  near(r[50].total, soll[1], 1e-6, v.name + ' 50 a');
});

const SOLL_FENSTER = {
  'Fenster Holz / 2-fach-Verglasung': [56.37596361, 84.48630461],
  'Fenster Holz / 3-fach-Verglasung': [72.60288061, 116.94013861],
  'Fenster Holz-Alu / 2-fach-Verglasung': [87.62312907, 115.73347007],
  'Fenster Holz-Alu / 3-fach-Verglasung': [103.85004607, 148.18730407],
  'Fenster PVC / 2-fach-Verglasung': [104.1537809, 132.2641219],
  'Fenster PVC / 3-fach-Verglasung': [120.3806979, 164.7179559],
};
const fe = L.fensterVarianten();
assert.strictEqual(fe.length, 6, '6 Fenstervarianten');
fe.forEach((v) => {
  const soll = SOLL_FENSTER[v.name];
  assert.ok(soll, 'Fenstervariante fehlt in Excel: ' + v.name);
  const r = L.jeZeitraum('fenster', v.konfig);
  near(r[30].total, soll[0], 1e-6, v.name + ' 30 a');
  near(r[50].total, soll[1], 1e-6, v.name + ' 50 a');
});

// 5) Gesamtfassade (Dropdown-Beispiel der Excel): 250 m² Wand WDVS MW/mineralisch + 40 m² Fenster Holz-Alu 2-fach
const g = L.gesamt({ system: 'wdvs', konfig: { daemmstoff: 'mw', putz: 'mineralisch' } }, { konfig: { rahmen: 'holzalu', verglasung: 'zweifach' } }, { wandNetto: 250, fenster: 40 });
near(g[30].opak, 7319.533635, 1e-5, 'Opak 30 a');
near(g[30].fenster, 3504.925162742, 1e-5, 'Fenster 30 a');
near(g[50].opak, 8655.847315, 1e-5, 'Opak 50 a');
near(g[50].fenster, 4629.338802742, 1e-5, 'Fenster 50 a');
near(g[50].summe, 13285.186117742, 1e-5, 'Summe 50 a');

// 5b) Nutzungsdauern nach BBSR 2026 (geprüft gegen 26.03.13_BBSR_Nutzungdsdauern.xlsx, Blatt KG 300)
const BBSR = { 'W-KLEB': 50, 'W-D-MW': 50, 'W-D-EPS': 50, 'W-D-HF': 50, 'W-DUEB': 50, 'W-ARM': 45, 'W-GEW': 45, 'W-P-MIN': 45, 'W-P-SIL': 45,
  'V-D-MW': 50, 'V-D-EPS': 50, 'V-D-HF': 50, 'V-UK-HOLZ': 50, 'V-UK-ALU': 50, 'V-WIND': 50, 'V-BEF': 50, 'V-B-HOLZ': 50, 'V-B-ALU': 50,
  'F-R-HOLZ-B': 50, 'F-R-HOLZ-F': 50, 'F-R-HA-B': 50, 'F-R-HA-F': 50, 'F-R-HA-D': 50, 'F-R-PVC-B': 50, 'F-R-PVC-F': 50, 'F-G-2': 30, 'F-G-3': 30, 'F-BES': 50 };
Object.entries(D.SCHICHTEN).forEach(([sys, liste]) => liste.forEach((s) => {
  assert.strictEqual(s.rsl, BBSR[s.code], `Nutzungsdauer ${s.code} (${sys})`);
  assert.ok(s.bbsr, 'BBSR-Code fehlt bei ' + s.code);
}));
// Handrechnung 50 a: 30-a-Wert (kein Austausch) + einmal Herstellung und Entsorgung der Schichten mit Nutzungsdauer < 50 a
const einmal = (sys, code) => { const s = L.schichtGwp(sch(sys, code), 30); return s.herstellung + s.entsorgung; };
const pruef50 = (sys, k, ersetzt, msg) => {
  const r = L.jeZeitraum(sys, k);
  near(r[50].total, r[30].total + ersetzt.reduce((a, c) => a + einmal(sys, c), 0), 1e-9, msg + ': 50 a');
};
pruef50('wdvs', { daemmstoff: 'mw', putz: 'mineralisch' }, ['W-ARM', 'W-GEW', 'W-P-MIN'], 'WDVS MW: nur Putzsystem (45 a) ersetzt');
pruef50('wdvs', { daemmstoff: 'eps', putz: 'silikat' }, ['W-ARM', 'W-GEW', 'W-P-SIL'], 'WDVS EPS Silikat');
pruef50('vhf', { daemmstoff: 'holzfaser', uk: 'holz', bekleidung: 'holz' }, [], 'VHF Holzbekleidung FR01: kein Austausch');
pruef50('fenster', { rahmen: 'pvc', verglasung: 'zweifach' }, ['F-G-2'], 'Fenster PVC: nur Glas (30 a) ersetzt');
pruef50('fenster', { rahmen: 'holzalu', verglasung: 'dreifach' }, ['F-G-3'], 'Fenster Holz-Alu: nur Glas ersetzt');

// 6) Dicken aus der U-Wert-Berechnung (Modul Sanierung) gehen ein: doppelte Dicke -> doppelte Dämm-Menge
const ctx = { dicke: (s) => (s.code === 'W-D-EPS' ? 0.32 : undefined) };
const eps2 = L.schichtGwp(sch('wdvs', 'W-D-EPS'), 30, ctx);
near(eps2.menge, 0.32 * 1.03, 1e-12, 'EPS-Menge aus übergebener Dicke');
//    gleiche Wärmedämmwirkung: Dicken aus bauphysik.js für alle Dämmstoffe -> alle U = 0,24
const wand = B.bestandswand(1960, 'lochstein', 0.36);
['mw', 'eps', 'holzfaser'].forEach((dk) => {
  const r = B.daemmdicke(wand, 'wdvs', dk, {});
  const u = 1 / (B.RSI + wand.R + r.dTheoretisch / r.lambda + B.RSE);
  near(u, 0.24, 1e-9, 'U = 0,24 bei ' + dk);
});

// 7) Fenstergeometrie aus dem Aufmaß
const fa = L.fensterGeometrie([{ b: 1.2, h: 1.4 }, { b: 1.2, h: 1.4 }], 0.3);
near(fa.flaeche, 3.36, 1e-12, 'Fensterfläche');
near(fa.blendrahmen, (2 * 2 * 2.6) / 3.36, 1e-12, 'Blendrahmen aus Aufmaß');
near(fa.beschlag, 2 / 3.36, 1e-12, 'Beschläge aus Aufmaß');
assert.throws(() => L.aufbau('wdvs', { daemmstoff: 'kork', putz: 'mineralisch' }), /kork/);

console.log('lca.test.js: alle Prüfungen bestanden (' + (fv.length + fe.length) + ' Varianten gegen Excel; Nutzungsdauern BBSR 2026)');

// Einstufung: jede Variante ist eingestuft, je System gibt es Standardvarianten
{
  const assert = require('assert');
  const Lc = require('../src/lca.js');
  const alle = [...Lc.fassadenVarianten(), ...Lc.fensterVarianten()];
  alle.forEach((v) => assert.ok(['standard', 'weitere', 'ungewoehnlich'].includes(require('../src/lca-data.js').EINSTUFUNG[v.id] && Lc.einstufung(v.id).typ), 'nicht eingestuft: ' + v.id));
  for (const sys of ['wdvs', 'vhf', 'fenster']) assert.ok(alle.some((v) => v.system === sys && Lc.einstufung(v.id).typ === 'standard'), 'keine Standardvariante für ' + sys);
  alle.filter((v) => Lc.einstufung(v.id).typ === 'ungewoehnlich').forEach((v) => assert.ok(Lc.einstufung(v.id).grund, 'ungewöhnlich ohne Grund: ' + v.id));
  console.log('lca.test.js: Einstufung aller 24 Varianten geprüft');
}

// Voreinstellung im Aufbau-Konfigurator: üblichste Ausführung je System ist eine Standardvariante mit Belegen
{
  const assert = require('assert');
  const Lc = require('../src/lca.js'), Dd = require('../src/lca-data.js');
  for (const sys of ['wdvs', 'vhf']) {
    const u = Dd.UEBLICH[sys], k = u.konfig;
    assert.strictEqual(k.system, sys, 'UEBLICH.' + sys + ': falsches System');
    const idF = sys === 'wdvs' ? `wdvs-${k.daemmstoff}-${k.putz}` : `vhf-${k.daemmstoff}-${k.uk}-${k.bekleidung}`;
    for (const id of [idF, `fenster-${k.rahmen}-${k.verglasung}`]) assert.strictEqual(Lc.einstufung(id).typ, 'standard', 'übliche Ausführung ist keine Standardvariante: ' + id);
    assert.ok(u.text && u.belege.length, 'UEBLICH.' + sys + ' ohne Text/Belege');
  }
  console.log('lca.test.js: übliche WDVS- und VHF-Ausführung geprüft');
}

// Einfache Ansicht: Gegenüberstellung WDVS-Standard gegen ökologische VHF (Holz-UK, Holzbekleidung wie Modul Kosten)
{
  const assert = require('assert');
  const Lc = require('../src/lca.js'), Dd = require('../src/lca-data.js');
  const w = Dd.KUNDE.wdvs.konfig, v = Dd.KUNDE.vhf.konfig;
  assert.strictEqual(w.system, 'wdvs'); assert.strictEqual(v.system, 'vhf');
  assert.strictEqual(v.uk, 'holz', 'VHF der Kundenansicht muss Holz-UK haben (wie Modul Kosten)');
  assert.strictEqual(v.bekleidung, 'holz', 'VHF der Kundenansicht muss Holzbekleidung haben (wie Modul Kosten)');
  for (const id of [`wdvs-${w.daemmstoff}-${w.putz}`, `vhf-${v.daemmstoff}-${v.uk}-${v.bekleidung}`, `fenster-${w.rahmen}-${w.verglasung}`]) assert.strictEqual(Lc.einstufung(id).typ, 'standard', id);
  console.log('lca.test.js: Gegenüberstellung der einfachen Ansicht geprüft');
}

// Fassaden-Konfigurator: zwei Vorlagen = dieselben Systeme wie in der einfachen Ansicht
{
  const assert = require('assert');
  const Dd = require('../src/lca-data.js');
  assert.deepStrictEqual(Dd.VORLAGEN.wdvs.konfig, Dd.UEBLICH.wdvs.konfig, 'Vorlage WDVS = übliche Ausführung');
  assert.deepStrictEqual(Dd.VORLAGEN.vhf.konfig, Dd.KUNDE.vhf.konfig, 'Vorlage VHF = Holzbauweise wie Modul Kosten');
  for (const sys of ['wdvs', 'vhf']) assert.ok(Dd.VORLAGEN[sys].name && Dd.VORLAGEN[sys].text && Dd.VORLAGEN[sys].belege.length, 'Vorlage ' + sys + ' unvollständig');
  console.log('lca.test.js: Vorlagen des Fassaden-Konfigurators geprüft');
}
