/* Prüft den LCA-Rechenkern gegen die Excel LCA_Fassadensanierung_WDVS_VHF.xlsx (Startwerte der Dicken).
 * Aufruf: node tests/lca.test.js
 * Werden Annahmen in src/lca-data.js bewusst geändert (z. B. Nutzungsdauern), hier die Sollwerte anpassen
 * (Nutzungsdauern: Tabelle BBSR in Abschnitt 5b). */
const assert = require('assert');
const D = require('../src/lca-data.js');
const L = require('../src/lca.js');
const B = require('../src/bauphysik.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// Die App rechnet mit Nutzungsdauern nach BBSR 2026 (src/lca-data.js). Der Abgleich mit der Excel (Abschnitte 3–5)
// läuft mit den Nutzungsdauern der Excel, damit der Rechenweg weiter gegen die Excel geprüft wird.
const EXCEL_RSL = {};
['W-KLEB', 'W-D-MW', 'W-D-EPS', 'W-D-HF', 'W-DUEB', 'W-ARM', 'W-GEW', 'W-P-MIN', 'W-P-SIL', 'V-B-HOLZ', 'F-R-HOLZ-B', 'F-R-HOLZ-F', 'F-R-PVC-B', 'F-R-PVC-F'].forEach((c) => { EXCEL_RSL[c] = 40; });
EXCEL_RSL['F-BES'] = 30;
const EX = { rsl: EXCEL_RSL };

// 1) Austauschzyklen: n = ABRUNDEN((T − 1) / RSL)
assert.strictEqual(L.austausch(30, 40), 0);
assert.strictEqual(L.austausch(50, 40), 1);
assert.strictEqual(L.austausch(50, 50), 0);
assert.strictEqual(L.austausch(30, 30), 0);
assert.strictEqual(L.austausch(50, 30), 1);
assert.throws(() => L.austausch(30, 0), /Nutzungsdauer/);

// 2) Fenstergeometrie Normfenster 1,23 × 1,48 m (Blatt Parameter)
const fg = L.fensterGeometrie();
near(fg.blendrahmen, 2.9773676115, 1e-9, 'Blendrahmen m/m²');
near(fg.fluegelrahmen, 2.7576356845, 1e-9, 'Flügelrahmen m/m²');
near(fg.glas, 0.7, 1e-12, 'Glasanteil');
near(fg.beschlag, 0.5493298176, 1e-9, 'Beschläge Stk/m²');

// 3) Einzelne Schichten (Blatt LCA_Schichten)
const sch = (sys, code) => D.SCHICHTEN[sys].find((s) => s.code === code);
const mw = L.schichtGwp(sch('wdvs', 'W-D-MW'), 50, EX);
near(mw.menge, 0.1648, 1e-12, 'Menge MW WDVS');
near(mw.herstellung, 19.90784, 1e-9, 'A1–A3 MW WDVS');
near(mw.total, 40.53780064, 1e-8, 'GWP 50 a MW WDVS');
near(L.schichtGwp(sch('wdvs', 'W-ARM'), 30, EX).menge, 6.72, 1e-9, 'Armierung kg/m² = d · ρ · (1+f)');
near(L.schichtGwp(sch('vhf', 'V-B-ALU'), 30, EX).total, 61.07157, 1e-8, 'Alublech 30 a');
near(L.schichtGwp(sch('fenster', 'F-R-PVC-B'), 50, EX).total, 66.568580532, 1e-8, 'PVC-Blendrahmen 50 a');

// 4) Alle Varianten je m² (Blatt Variantenvergleich, Spalten G/H)
const SOLL_FASSADE = {
  'WDVS Mineralwolle / mineralischer Putz': [29.27813454, 58.55626908],
  'WDVS Mineralwolle / Silikatputz': [30.38472324, 60.76944648],
  'WDVS EPS / mineralischer Putz': [25.05910622, 50.11821244],
  'WDVS EPS / Silikatputz': [26.16569492, 52.33138984],
  'WDVS Holzfaser / mineralischer Putz': [24.50311222, 49.00622444],
  'WDVS Holzfaser / Silikatputz': [25.60970092, 51.21940184],
  'VHF Mineralwolle / Holz-UK / Holzbekleidung': [19.3348394, 24.7104074],
  'VHF Mineralwolle / Holz-UK / Metallbekleidung': [75.0308414, 75.0308414],
  'VHF Mineralwolle / Alu-UK / Holzbekleidung': [41.1438644, 46.5194324],
  'VHF Mineralwolle / Alu-UK / Metallbekleidung': [96.8398664, 96.8398664],
  'VHF EPS / Holz-UK / Holzbekleidung': [23.988709, 29.364277],
  'VHF EPS / Holz-UK / Metallbekleidung': [79.684711, 79.684711],
  'VHF EPS / Alu-UK / Holzbekleidung': [45.797734, 51.173302],
  'VHF EPS / Alu-UK / Metallbekleidung': [101.493736, 101.493736],
  'VHF Holzfaser / Holz-UK / Holzbekleidung': [23.432715, 28.808283],
  'VHF Holzfaser / Holz-UK / Metallbekleidung': [79.128717, 79.128717],
  'VHF Holzfaser / Alu-UK / Holzbekleidung': [45.24174, 50.617308],
  'VHF Holzfaser / Alu-UK / Metallbekleidung': [100.937742, 100.937742],
};
const fv = L.fassadenVarianten();
assert.strictEqual(fv.length, 18, '18 Fassadenvarianten');
fv.forEach((v) => {
  const soll = SOLL_FASSADE[v.name];
  assert.ok(soll, 'Variante fehlt in Excel: ' + v.name);
  const r = L.jeZeitraum(v.system, v.konfig, EX);
  near(r[30].total, soll[0], 1e-6, v.name + ' 30 a');
  near(r[50].total, soll[1], 1e-6, v.name + ' 50 a');
});

const SOLL_FENSTER = {
  'Fenster Holz / 2-fach-Verglasung': [56.37596361, 112.75192722],
  'Fenster Holz / 3-fach-Verglasung': [72.60288061, 145.20576122],
  'Fenster PVC / 2-fach-Verglasung': [104.1537809, 208.30756181],
  'Fenster PVC / 3-fach-Verglasung': [120.3806979, 240.76139581],
};
// Holz-Alu (wie Modul Sanierung) steht nicht in der Excel: Handrechnung aus Holzfenster + Alu-Deckschale.
// Holzrahmen: Nutzungsdauer 50 statt 40 a -> bei 50 a kein Austausch; Deckschale 0,5 kg/m Rahmen, Aluprofil.
const DS = require('../src/lca-data.js').DATENSAETZE;
const holzRahmen = fg.blendrahmen * (DS.HBR.a1a3 + DS.HBR.c3) + fg.fluegelrahmen * (DS.HFR.a1a3 + DS.HFR.c3);
const schale = (fg.blendrahmen + fg.fluegelrahmen) * 0.5 * DS.ALUP.a1a3;
for (const [vg, holz] of [['2-fach', SOLL_FENSTER['Fenster Holz / 2-fach-Verglasung']], ['3-fach', SOLL_FENSTER['Fenster Holz / 3-fach-Verglasung']]]) {
  SOLL_FENSTER[`Fenster Holz-Alu / ${vg}-Verglasung`] = [holz[0] + schale, holz[1] - holzRahmen + schale];
}
const fe = L.fensterVarianten();
assert.strictEqual(fe.length, 6, '6 Fenstervarianten');
fe.forEach((v) => {
  const soll = SOLL_FENSTER[v.name];
  assert.ok(soll, 'Fenstervariante fehlt: ' + v.name);
  const r = L.jeZeitraum('fenster', v.konfig, EX);
  near(r[30].total, soll[0], 1e-6, v.name + ' 30 a');
  near(r[50].total, soll[1], 1e-6, v.name + ' 50 a');
});

// 5) Gesamtfassade (Dropdown-Beispiel der Excel): 250 m² Wand + 40 m² Fenster.
// Opake Wand weiter gegen die Excel; Fenster jetzt Holz-Alu statt Alu (Excel-Wert Alu: 5416,35 kg bei 30 a).
const g = L.gesamt({ system: 'wdvs', konfig: { daemmstoff: 'mw', putz: 'mineralisch' } }, { konfig: { rahmen: 'holzalu', verglasung: 'zweifach' } }, { wandNetto: 250, fenster: 40 }, EX);
near(g[30].opak, 7319.533635, 1e-5, 'Opak 30 a');
near(g[30].fenster, 40 * SOLL_FENSTER['Fenster Holz-Alu / 2-fach-Verglasung'][0], 1e-6, 'Fenster 30 a');
near(g[50].summe, g[50].opak + 40 * SOLL_FENSTER['Fenster Holz-Alu / 2-fach-Verglasung'][1], 1e-6, 'Summe 50 a');

// 5b) Nutzungsdauern nach BBSR 2026 (so rechnet die App): Werte und Wirkung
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
  near(r[30].total, L.jeZeitraum(sys, k, EX)[30].total, 1e-9, msg + ': 30 a unverändert');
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

console.log('lca.test.js: alle Prüfungen bestanden (' + (fv.length + fe.length) + ' Varianten: ' + (fv.length + fe.length - 2) + ' gegen Excel, 2 Holz-Alu gegen Handrechnung; Nutzungsdauern BBSR 2026)');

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
