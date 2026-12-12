/* Prüft den LCC-Kern (Barwertmethode nach DIN EN ISO 15686-5, Phasen nach DIN EN 16627) an Hand nachrechenbarer Fälle.
 * Aufruf: node tests/lcc.test.js */
const assert = require('assert');
const B = require('../src/bauphysik.js');
const D = require('../src/lcc-data.js');
const L = require('../src/lcc.js');
const Lca = require('../src/lca.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// 1) Barwertfaktor und Einbaujahre (Anzahl Ersatz wie im LCA-Modul)
near(L.faktor(10, 0.02, 0.03), Math.pow(1.02 / 1.03, 10), 1e-12, 'Barwertfaktor');
near(L.faktor(0, 0.02, 0.03), 1, 1e-12, 'Barwertfaktor Jahr 0');
for (const T of [20, 30, 40, 41, 50, 80]) for (const n of [30, 40, 50]) assert.strictEqual(L.einbaujahre(T, n).length - 1, Lca.austausch(T, n), `Ersatzanzahl T=${T}, n=${n}`);

// 2) Handrechnung ohne Zins und Preissteigerung: Barwert = Summe der Zahlungen
// WDVS EPS, 160 mm (190 €/m²), U = 0,20, T = 50, Nutzungsdauer 40 a, Rückbau 32 €/m²
const null0 = { zins: 0, preissteigerung: 0, energiepreissteigerung: 0 };
const san = (u, opts = {}) => ({ bezugsflaeche_m2: 100, wand: { u: 1.4 }, flaechen: { quelle: 'annahme' }, varianten: [
  { system: 'wdvs', daemmstoff: 'eps', d: 0.16, uNeu: u, erfuellt: true, brandschutz: { zulaessig: true }, ...opts }] });
const r0 = L.berechnen(san(0.2), { zeitraum: 50, parameter: null0 });
const v = r0.varianten[0];
// B2: Inspektion Jahre 1–39 und 41–50 (nicht im Ersatzjahr 40) = 49 · 1 €; Anstrich in 15 und 30 = 2 · (22 + 10 Gerüst)
// B3: Ausbesserung in 10, 20, 30 = 3 · 5 € (40 ist Ersatzjahr, 50 ist Ende); B4: 190 + 32 in Jahr 40; C: 32 in Jahr 50
// B6: 0,20 · 3200 · 0,024 · 1,2 = 18,432 kWh/a · 0,10 € · 50 a
near(v.m2.A, 190, 1e-9, 'A');
near(v.m2.B2, 49 + 64, 1e-9, 'B2');
near(v.m2.B3, 15, 1e-9, 'B3');
near(v.m2.B4, 222, 1e-9, 'B4');
near(v.m2.B6, 18.432 * 0.1 * 50, 1e-9, 'B6');
near(v.m2.C, 32, 1e-9, 'C');
near(v.m2.summe, 190 + 113 + 15 + 222 + 92.16 + 32, 1e-9, 'LCC Summe');
near(v.gesamt.summe, v.m2.summe * 100, 1e-6, 'LCC gesamt = m² · Fläche');
assert.strictEqual(v.ersatz, 1, 'ein Ersatz in 50 Jahren');
near(v.kumuliert[50], v.m2.summe, 1e-9, 'kumuliert endet bei der Summe');
near(v.kumuliert[0], 190, 1e-9, 'kumuliert beginnt mit der Investition');

// 3) Restwert statt Rückbau: 30 von 40 Jahren der zweiten Lebensdauer übrig -> −0,75 · 190
const rR = L.berechnen(san(0.2), { zeitraum: 50, parameter: { ...null0, restwert: true } }).varianten[0];
near(rR.m2.R, -142.5, 1e-9, 'Restwert');
near(rR.m2.C, 0, 1e-12, 'kein Rückbau bei Restwert');
near(rR.m2.summe, v.m2.summe - 32 - 142.5, 1e-9, 'Summe mit Restwert');

// 4) Bestand: Inspektion 50 · 0,5; Anstrich 15/30/45 = 3 · 30; Ausbesserung 10–40 = 4 · 6; Energie mit U = 1,4
const b = r0.bestand;
near(b.m2.A, 0, 1e-12, 'Bestand ohne Investition');
near(b.m2.B2, 25 + 90, 1e-9, 'Bestand B2');
near(b.m2.B3, 24, 1e-9, 'Bestand B3');
near(b.m2.B6, 1.4 * 3200 * 0.024 * 1.2 * 0.1 * 50, 1e-9, 'Bestand B6');
assert.ok(v.amortisation > 0 && v.amortisation < 50, 'Amortisation im Zeitraum');
assert.ok(v.kumuliert[v.amortisation] <= b.kumuliert[v.amortisation] && v.kumuliert[v.amortisation - 1] > b.kumuliert[v.amortisation - 1], 'Amortisation = erstes Jahr unter dem Bestand');

// 5) Diskontierung: positiver Realzins senkt alle späteren Zahlungen, Investition bleibt
const r3 = L.berechnen(san(0.2), { zeitraum: 50 }).varianten[0];
near(r3.m2.A, 190, 1e-9, 'Investition unverzinst');
assert.ok(r3.m2.B4 < 222 && r3.m2.C < 32 && r3.m2.summe < v.m2.summe, 'Diskontierung senkt Folgekosten');
near(r3.m2.B4, 222 * Math.pow(1.02 / 1.03, 40), 1e-9, 'Ersatz mit Barwertfaktor');

// 6) Invarianten: höherer U-Wert -> höhere Energiekosten; Spanne lo < mid < hi; längerer Zeitraum -> höhere LCC
const rU = L.berechnen(san(0.3), { zeitraum: 50 }).varianten[0];
assert.ok(rU.m2.B6 > r3.m2.B6 && Math.abs(rU.m2.A - r3.m2.A) < 1e-9, 'U-Wert wirkt nur auf B6');
assert.ok(r3.lo < r3.m2.summe && r3.m2.summe < r3.hi, 'Spanne');
const lcc = (T) => L.berechnen(san(0.2), { zeitraum: T }).varianten[0].m2.summe;
assert.ok(lcc(20) < lcc(30) && lcc(30) < lcc(50), 'LCC wächst mit dem Zeitraum');
assert.throws(() => L.berechnen(san(0.2), { zeitraum: 50, parameter: { energiepreis: 'x' } }), /energiepreis/);
assert.strictEqual(L.berechnen({ varianten: [] }), null, 'ohne Fläche kein Ergebnis');

// 7) Kette mit dem echten Sanierungsmodul: alle 6 Varianten, wirtschaftlichste nur aus zulässigen
const wand = B.bestandswand(1960, 'lochstein', 0.36);
const vars = B.variantenWand(wand, { vhf: { uk: 'holz' } }).map((x) => ({ ...x, brandschutz: { zulaessig: true } }));
const rr = L.berechnen({ bezugsflaeche_m2: 200, wand, varianten: vars }, { zeitraum: 50 });
assert.strictEqual(rr.varianten.length, 6, 'sechs Varianten');
for (const x of rr.varianten) {
  assert.ok(Number.isFinite(x.m2.summe) && x.m2.summe > x.m2.A, x.id + ' LCC > Investition');
  near(['A', 'B2', 'B3', 'B4', 'B6', 'C', 'R'].reduce((s, k) => s + x.m2[k], 0), x.m2.summe, 1e-9, x.id + ' Summe der Phasen');
  assert.ok(x.ersparnis.m2 > 0, x.id + ' günstiger als der ungedämmte Bestand');
}
assert.strictEqual(rr.varianten.find((x) => x.system === 'vhf').ersatz, 0, 'VHF (50 a) ohne Ersatz in 50 Jahren');
assert.ok(rr.guenstigste && rr.rangfolge[0] && rr.varianten.every((x) => x.m2.summe >= rr.guenstigste.m2.summe - 1e-9 || !x.zulaessig), 'wirtschaftlichste');
vars[0].brandschutz = { zulaessig: false, grund: 'Test' };
const rz = L.berechnen({ bezugsflaeche_m2: 200, wand, varianten: vars }, { zeitraum: 50 });
assert.ok(rz.guenstigste.id !== `${vars[0].system}-${vars[0].daemmstoff}` || rz.varianten.length === 1, 'unzulässige Variante nie die wirtschaftlichste');
// 8) Schlüssel aus dem Branch claude/U-Werte: 'mineralwolle' rechnet wie 'mw'; unbekannte Schlüssel werden gemeldet, nicht verschluckt
const mw = (dk) => L.berechnen({ bezugsflaeche_m2: 100, wand: { u: 1.4 }, varianten: [{ system: 'wdvs', daemmstoff: dk, d: 0.18, uNeu: 0.21, erfuellt: true }] }, { zeitraum: 50 });
const a1 = mw('mw'), a2 = mw('mineralwolle');
assert.strictEqual(a2.varianten.length, 1, 'mineralwolle wird gerechnet');
assert.strictEqual(a2.varianten[0].id, 'wdvs-mw', 'einheitliche Id');
near(a2.varianten[0].m2.summe, a1.varianten[0].m2.summe, 1e-12, 'mineralwolle = mw');
assert.strictEqual(L.daemmstoffKey('eps'), 'eps');
const unb = mw('kork');
assert.strictEqual(unb.varianten.length, 0);
assert.deepStrictEqual(unb.uebersprungen, ['wdvs/kork'], 'unbekannter Dämmstoff wird gemeldet');
assert.deepStrictEqual(a1.uebersprungen, [], 'nichts übersprungen');

assert.ok(D.ZEITRAEUME.includes(30) && D.ZEITRAEUME.includes(50), 'Zeiträume wie LCA');

console.log('lcc.test.js: alle Prüfungen bestanden');
