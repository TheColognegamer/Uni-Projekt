# Schnittstelle Modul „Sanierung“ (U-Werte, Dämmdicken, Fenster)

Verantwortlich: Moritz · Code: `src/bauphysik.js` (Rechnung je Wand), `src/gebaeude.js` (mehrere Außenwände, Summen), `src/sanierung-ui.js` (Oberfläche)

> **Neu (12.12.2026): mehrere Außenwände.** Das Tool betrachtet jetzt alle Außenwände eines Gebäudes einzeln (eigener Wandaufbau, eigene Wandstärke, eigene Flächen und Fenster). Alle bisherigen Felder bleiben erhalten und enthalten jetzt die **Summen bzw. flächengewichteten Werte über alle Wände** – bestehende Module rechnen also weiter. Neu sind `r.waende[]` (je Wand) und `r.varianten[i].proWand[]`. **Aufmaß, Kosten/LCC, LCA und der Kundenablauf sollten auf die Werte je Wand umgestellt werden** (Abschnitt 4).

```
Aufmaß-Modul  ──'flaechen'──▶  Sanierung (dieses Modul)  ──'sanierung'──▶  Kosten- / CO₂-Modul
```

## 1 · Eingang: was ich vom Aufmaß-Modul brauche

Ereignis `flaechen` auf `window`, wird bei jeder Änderung des Aufmaßes gesendet (aktuell aus `src/app.js`, `updateResults()`):

```js
window.dispatchEvent(new CustomEvent('flaechen', { detail: {
  aWand:    53.28,          // m², Wandfläche NETTO (Fassade minus Öffnungen); NaN, solange nichts gemessen ist
  aFenster: 6.72,           // m², Summe aller Öffnungen
  anzahl:   4,              // Anzahl Öffnungen
  fenster:  [{ b: 1.2, h: 1.4 }, ...]   // Außenmaße je Fenster in m (für Uw nach DIN EN ISO 10077-1)
}}));
```

Wenn sich das Aufmaß-Modul ändert, muss nur dieses Ereignis mit diesen Feldern erhalten bleiben.
**Ein Ereignis = eine Wand (ein Foto).** Es wird der **Zielwand** zugeordnet: Standard ist Wand 1; „Mit Foto aufmessen“ an einer Wand (oder `SanierungUI.aufmessen(i)`) setzt die Zielwand und wechselt zum Reiter Aufmaß, wo ein Banner die Zielwand zeigt und umschalten lässt. Optional darf das Aufmaß-Modul die Wand direkt angeben: `detail.wand = <Index>` bzw. später eine Liste aller Wände senden (Abschnitt 4).
**Solange für eine Wand kein Aufmaß kommt** (oder `aWand` nicht > 0 ist), wird sie mit **angenommenen Flächen** gerechnet (Fassadenfläche und Fensterliste je Wand in der Oberfläche). `flaechen.quelle` ist `'aufmass'` (alle Wände gemessen), `'annahme'` (keine) oder `'teilweise'`.

## 2 · Ausgang: was das Kosten- / CO₂-Modul von mir bekommt

Ereignis `sanierung` auf `window` (bei jeder Änderung) **oder** jederzeit abrufbar mit `window.SanierungUI.ergebnis()`:

```js
window.addEventListener('sanierung', (e) => {
  const r = e.detail;
  r.waende                      // NEU: je Außenwand, siehe Abschnitt 4
  r.flaechen                    // { quelle: 'aufmass' | 'annahme' | 'teilweise', anzahlWaende, fassadeBrutto_m2, wandNetto_m2, fenster:[{b,h}] (alle Wände) }
  r.bezugsflaeche_m2            // Wand netto in m², Summe aller Wände
  r.wand                        // { baujahr, baualtersklasse, konstruktion + gesamtDicke_m (der größten Wand), u (flächengewichtet), uMin, uMax, einheitlich, quelle, hinweise }
  r.gebaeude                    // { geschosse, hoeheOberstesGeschoss_m, gebaeudeklasse: 'gk13'|'gk45'|'hochhaus', manuell }
  r.unterkonstruktion_vhf       // 'holz' | 'alu'
  r.varianten                   // 6 Einträge: 2 Systeme × 3 Dämmstoffe, siehe unten
  r.fenster                     // mögliche Fenster, siehe unten (null, wenn keine Fenster)
  r.zusammenfassungText         // kompakte Zusammenfassung als Text (z. B. für Bericht/Export)
  r.fehler                      // Liste von Fehlermeldungen (leer = alles gültig)
});
```

### `varianten[i]`, eine Variante der Wanddämmung

| Feld | Einheit | Bedeutung |
|---|---|---|
| `system` | – | `'wdvs'` oder `'vhf'` |
| `daemmstoff` | – | `'mineralwolle'`, `'eps'`, `'holzfaser'` |
| `unterkonstruktion` | – | nur VHF: `'holz'` / `'alu'`, sonst `null` |
| `lambda` | W/(m·K) | verwendeter Bemessungswert |
| `d` | m | **Ausführungsdicke** (auf 2 cm aufgerundet) → für Kosten; bei mehreren Wänden flächengewichtetes Mittel, Spanne in `dMin`/`dMax` |
| `dTheoretisch` | m | Dicke für genau U = 0,24 → für den CO₂-Vergleich bei **gleicher Dämmwirkung** (flächengewichtet) |
| `volumen_m3` | m³ | Σ je Wand (Wand netto × `d` der Wand) |
| `volumen_gleicheWirkung_m3` | m³ | Σ je Wand (Wand netto × `dTheoretisch` der Wand) |
| `flaeche_m2` | m² | Wand netto aller gültigen Wände |
| `proWand[]` | – | NEU: `{ id, name, flaeche_m2, d, dTheoretisch, uNeu, volumen_m3 }` je Wand → Kosten/CO₂ je Wand |
| `uNeu` | W/(m²K) | U-Wert nach Sanierung (Ausführungsdicke), flächengewichtet |
| `uMax`, `erfuellt` | – | Höchstwert GModG Anlage 7 (0,24) und ob eingehalten |
| `deltaU` | W/(m²K) | Wärmebrückenzuschlag (WDVS 0, VHF Holz 0,02 / Alu 0,04) |
| `brandschutz` | – | `{ zulaessig, grund, auflage }` je nach Gebäudeklasse → **Kosten/CO₂ nur für `zulaessig === true` ausweisen**; `auflage` z. B. Brandriegel bei EPS (Kostenposition!) |
| `warnungen` | – | weitere Hinweise (z. B. Kerndämmung bei zweischaligen Wänden) |

### `fenster`, die möglichen Fenster

`fenster = { anzahl, flaeche, rahmenanteil, optionen: [...], wahl, gewaehlt }` über **alle Fenster aller Wände**, darin 6 Optionen (3 Rahmen × 2 Verglasungen):

| Feld je Option | Einheit | Bedeutung |
|---|---|---|
| `rahmen` | – | `'pvc'`, `'holz'`, `'holzalu'` |
| `verglasung` | – | `'zweifach'`, `'dreifach'` |
| `anzahl`, `flaeche` | –, m² | Anzahl und Summe der Fensterflächen |
| `flaecheGlas`, `flaecheRahmen` | m² | getrennte Mengen für Glas und Rahmen (z. B. für ÖKOBAUDAT-Datensätze) |
| `uwNeu` | W/(m²K) | Uw neu, flächengewichtet |
| `erfuellt` | – | jedes Fenster Uw ≤ 1,3 (GModG Anlage 7) → nur diese Optionen anbieten |
| `einzeln[]` | m, m², W/(m²K) | je Fenster: `b`, `h`, `aw`, `ag`, `af`, `lg`, `uw` |

## 3 · Direkt rechnen ohne Oberfläche

`src/bauphysik.js` funktioniert im Browser (`window.Bauphysik`) und in Node (`require`):

```js
const B = require('./src/bauphysik.js');
const wand = B.bestandswand(1960, 'lochstein', 0.36);           // Baujahr, Wandart, Wandstärke in m
const alle = B.variantenWand(wand, { vhf: { uk: 'holz' } });     // 6 Dämmvarianten
const fen  = B.fensterOptionen([{ b: 1.2, h: 1.4 }], 0.30);       // 6 Fensteroptionen
```

Schlüssel und Kennwerte: `B.WANDKONSTRUKTIONEN`, `B.BAUALTERSKLASSEN`, `B.DAEMMSTOFFE`, `B.SYSTEME`, `B.UNTERKONSTRUKTION`, `B.RAHMEN`, `B.VERGLASUNG`.

Zusätzlich: `fenster.wahl = { rahmen, verglasung }` und `fenster.gewaehlt` (gewählte Option aus `optionen`; Standard PVC, 3-fach). Für Kosten und CO₂ der Fenster bitte `gewaehlt` verwenden.

## 4 · Mehrere Außenwände: `r.waende[]`

Jede Wand wird eigenständig gerechnet (gleicher Rechenkern wie oben). Der Fenstertyp (`fenster.wahl`) gilt für alle Wände.

```js
r.waende[k] = {
  id: 'w1', nr: 1, name: 'Straßenseite',
  quelle: 'aufmass' | 'annahme',
  konstruktion: 'lochstein', dicke_m: 0.36,           // Eingabe (ohne Putz)
  brutto_m2: 220, fenster_m2: 26.25, netto_m2: 193.75,  // Fassade, Fenster, Wand netto
  fenster: [{ b: 1.25, h: 1.5 }, ...],                  // jedes Fenster dieser Wand
  bestand: { konstruktion, gewaehlt, u, R, zeile, quelle, hinweise },   // U-Wert Bestand dieser Wand
  varianten: [ ...6 Varianten wie oben, je Wand, mit flaeche_m2, volumen_m3, volumen_gleicheWirkung_m3 ],
  fensterGewaehlt: { ...Option wie oben, einzeln: [{ b, h, aw, ag, af, uw }, ...] },  // gewählter Fenstertyp, Uw je Fenster
  fehler: []                                           // nicht leer → Wand fehlt in allen Summen
}
```

**Was die anderen Module anpassen sollten**

| Modul | bisher | neu (empfohlen) |
|---|---|---|
| Aufmaß | ein Foto, Ereignis `flaechen` | je Wand ein Foto; Ereignis wie bisher (geht an die Zielwand) oder mit `detail.wand = Index`. Eine Fotoliste je Wand im Aufmaß wäre der nächste Schritt. |
| Kosten / LCC | `bezugsflaeche_m2`, `varianten[i].d` | Summen funktionieren weiter. Genauer: Menge je Wand aus `varianten[i].proWand[]` (Dicke kann je Wand abweichen), Fenster je Wand aus `waende[k].fensterGewaehlt`. Gerüst/Brandriegel ggf. je Wand. |
| LCA | `volumen_m3`, `volumen_gleicheWirkung_m3` | sind bereits Summen über alle Wände; je Wand aus `proWand[]` bzw. `waende[k].varianten`. |
| Kundenablauf (`src/kunde.js`) | eine Wand, `sDicke` | schreibt weiter in die aktive Wand; für mehrere Wände `SanierungUI.setzeWand(i, {...})` / `neueWand()` nutzen. |

**API für andere Module** (`window.SanierungUI`): `waende()`, `neueWand({ name, konstr, dicke, fassade, fenster })`, `setzeWand(i, { name, konstr, dicke (m), fassade (m², brutto), fenster:[{b,h}], quelle:'annahme' })`, `entferneWand(i)`, `aktiviere(i)`, `aufmessen(i)`, `aufmassZiel()`, `waehleFenster(rahmen, verglasung)`, `ergebnis()`, `pdf()`.

Ohne Oberfläche: `Gebaeude.berechne({ baujahr, geschosse, gk: 'auto', uk: 'holz', rahmenanteil: 0.3, wahl: { rahmen, verglasung }, waende: [{ id, name, konstr, dicke, quelle: 'annahme', fassade, fenster }, { ..., quelle: 'aufmass', aufmass: { aWand, fenster } }] })` (Browser `window.Gebaeude`, Node `require('./src/gebaeude.js')`).
