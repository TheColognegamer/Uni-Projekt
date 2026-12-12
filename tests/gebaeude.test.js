const assert = require('assert');
const B = require('../src/bauphysik.js');
const G = require('../src/gebaeude.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const fenster = (n, b, h) => Array.from({ length: n }, () => ({ b, h }));

const basis = { baujahr: 1960, geschosse: 4, gk: 'auto', uk: 'holz', rahmenanteil: 0.3, wahl: { rahmen: 'pvc', verglasung: 'dreifach' } };

// 1) Eine Wand = bisheriges Verhalten (Gesamtwerte gleich Einzelwerte)
const eine = G.berechne({ ...basis, waende: [{ id: 'a', konstr: 'lochstein', dicke: 0.36, quelle: 'annahme', fassade: 250, fenster: fenster(16, 1.2, 1.4) }] });
const wand1 = B.bestandswand(1960, 'lochstein', 0.36), v1 = B.variantenWand(wand1, { gk: 'gk45', vhf: { uk: 'holz' } });
near(eine.bezugsflaeche_m2, 250 - 16 * 1.68, 1e-9, 'Wand netto eine Wand');
eine.varianten.forEach((v, i) => { near(v.d, v1[i].d, 1e-12, 'd'); near(v.uNeu, v1[i].uNeu, 1e-12, 'U'); near(v.volumen_m3, eine.bezugsflaeche_m2 * v1[i].d, 1e-9, 'Volumen'); });
assert.strictEqual(eine.flaechen.quelle, 'annahme'); assert.strictEqual(eine.fenster.anzahl, 16);

// 2) Drei Wände, unterschiedlich: Nord Vollstein 38 cm (Aufmaß), Ost Lochstein 30 cm, Süd Lochstein 36 cm
const r = G.berechne({ ...basis, baujahr: 1955, waende: [
  { id: 'n', name: 'Nord', konstr: 'vollstein', dicke: 0.38, quelle: 'aufmass', aufmass: { aWand: 80, fenster: fenster(4, 1.2, 1.4) } },
  { id: 'o', name: 'Ost', konstr: 'lochstein', dicke: 0.30, quelle: 'annahme', fassade: 60, fenster: [{ b: 1.0, h: 1.2 }, { b: 0.6, h: 0.8 }] },
  { id: 's', name: 'Süd', konstr: 'lochstein', dicke: 0.36, quelle: 'annahme', fassade: 100, fenster: fenster(6, 1.5, 1.5) },
] });
assert.deepStrictEqual(r.fehler, []);
assert.strictEqual(r.waende.length, 3); assert.strictEqual(r.flaechen.quelle, 'teilweise');
const nN = 80, nO = 60 - 1.2 - 0.48, nS = 100 - 6 * 2.25;
near(r.waende[0].netto_m2, nN, 1e-9, 'Nord netto aus Aufmaß'); near(r.waende[0].brutto_m2, 80 + 4 * 1.68, 1e-9, 'Nord brutto');
near(r.waende[1].netto_m2, nO, 1e-9, 'Ost netto'); near(r.waende[2].netto_m2, nS, 1e-9, 'Süd netto');
near(r.bezugsflaeche_m2, nN + nO + nS, 1e-9, 'Summe Wand netto');
// je Wand eigener Bestands-U-Wert (Tab. 2): Vollstein 1949–57 über 30 cm 1,5; Hochloch/Bims 1,4
assert.strictEqual(r.waende[0].bestand.u, 1.5); assert.strictEqual(r.waende[1].bestand.u, 1.4);
near(r.wand.u, (1.5 * nN + 1.4 * (nO + nS)) / (nN + nO + nS), 1e-12, 'U Bestand flächengewichtet');
// Variante WDVS EPS: Dicke je Wand aus dem Rechenkern, gesamt flächengewichtet, Volumen = Summe
const k = r.varianten.findIndex((v) => v.system === 'wdvs' && v.daemmstoff === 'eps');
const dN = B.daemmdicke(B.bestandswand(1955, 'vollstein', 0.38), 'wdvs', 'eps', { gk: 'gk45' }).d;
const dO = B.daemmdicke(B.bestandswand(1955, 'lochstein', 0.30), 'wdvs', 'eps', { gk: 'gk45' }).d;
const dS = B.daemmdicke(B.bestandswand(1955, 'lochstein', 0.36), 'wdvs', 'eps', { gk: 'gk45' }).d;
near(r.waende[0].varianten[k].d, dN, 1e-12, 'Nord EPS'); near(r.waende[1].varianten[k].d, dO, 1e-12, 'Ost EPS');
near(r.varianten[k].volumen_m3, nN * dN + nO * dO + nS * dS, 1e-9, 'Volumen Summe');
near(r.varianten[k].d, (nN * dN + nO * dO + nS * dS) / (nN + nO + nS), 1e-12, 'd flächengewichtet');
assert.strictEqual(r.varianten[k].dMin, Math.min(dN, dO, dS)); assert.strictEqual(r.varianten[k].proWand.length, 3);
// Fenster: alle 12 Fenster aller Wände, jedes mit Größe; gewählter Typ je Wand
assert.strictEqual(r.fenster.anzahl, 12); assert.strictEqual(r.flaechen.fenster.length, 12);
near(r.fenster.flaeche, 4 * 1.68 + 1.2 + 0.48 + 6 * 2.25, 1e-9, 'Fensterfläche gesamt');
assert.strictEqual(r.waende[1].fensterGewaehlt.einzeln[1].b, 0.6);
near(r.waende[1].fensterGewaehlt.einzeln[1].uw, B.uwFenster(0.6, 0.8, 0.3, 'pvc', 'dreifach').uw, 1e-12, 'Uw kleines Fenster');
assert.ok(r.fenster.gewaehlt && r.fenster.gewaehlt.rahmen === 'pvc');

// 3) Fehlerhafte Wand wird gemeldet und nicht mitgerechnet
const f = G.berechne({ ...basis, waende: [
  { id: 'a', konstr: 'lochstein', dicke: 0.36, quelle: 'annahme', fassade: 100, fenster: [] },
  { id: 'b', name: 'Giebel', konstr: 'lochstein', dicke: 0.36, quelle: 'annahme', fassade: 2, fenster: fenster(2, 1.2, 1.4) },
] });
assert.ok(f.fehler.length === 1 && /Giebel/.test(f.fehler[0]), 'Fehler mit Wandname');
near(f.bezugsflaeche_m2, 100, 1e-9, 'fehlerhafte Wand nicht in der Summe');
assert.throws(() => G.berechne({ ...basis, waende: [] }), /Außenwand/);

console.log('Drei Wände: Wand netto ' + r.bezugsflaeche_m2.toFixed(2) + ' m², EPS-WDVS ' + (r.varianten[k].dMin * 100) + '–' + (r.varianten[k].dMax * 100) + ' cm, ' + r.varianten[k].volumen_m3.toFixed(2) + ' m³');
console.log('Alle Gebäude-Tests bestanden.');
