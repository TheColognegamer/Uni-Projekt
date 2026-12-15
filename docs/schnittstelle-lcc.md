# Modul „LCC“ (Lebenszykluskosten)

```
Aufmaß ─'flaechen'→ Sanierung ─'sanierung'→ LCA (Treibhausgase)
                                   ├──────→ LCC (dieses Modul) ─'lcc'→
                                   └──────→ Kosten & Empfehlung
```

Code: `src/lcc-data.js` (Annahmen mit Fundstelle), `src/lcc.js` (Rechenkern, in Node testbar), `src/lcc-ui.js` (Reiter „LCC“).
Fachliche Grundlage: **DIN EN ISO 15686-5** (Lebenszykluskostenrechnung, Barwertmethode, Restwert) und **DIN EN 16627** (ökonomische Qualität von Gebäuden, Lebenszyklusphasen A, B, C, D).

## Eingang
`window.SanierungUI.ergebnis()` bzw. Ereignis `sanierung`: je Variante `system`, `daemmstoff`, `d` (Ausführungsdicke), `uNeu`, `erfuellt`, `brandschutz.zulaessig`; dazu `wand.u` (U-Wert Bestand), `bezugsflaeche_m2` (Wand netto) und `flaechen.quelle`.
Die **Investition** kommt aus dem Kosten-Modul (`Kosten.investition()`, Excel-Blatt LCC mit Dickenzuschlag und Preisspanne), damit beide Reiter mit denselben Preisen rechnen.

## Rechenweg je m² Wand netto
Barwert einer Zahlung K im Jahr t: **BW = K · ((1 + p) / (1 + i))^t** (p = Preissteigerung, i = Kalkulationszins; für Energie die Energiepreissteigerung).

| Phase (DIN EN 16627) | Inhalt | Zeitpunkt |
|---|---|---|
| A (A0–A5) | Investition aus dem Kosten-Modul | Jahr 0 |
| B2 | Inspektion, Wartung, Reinigung, Anstrich (+ Gerüst) | je Maßnahme alle n Jahre ab Einbau |
| B3 | Reparatur | wie B2 |
| B4 | Ersatz: Rückbau des alten Systems + Neuinvestition | Jahre k · Nutzungsdauer < T, Anzahl = ABRUNDEN((T − 1) / Nutzungsdauer) wie im LCA |
| B6 | Heizenergie durch die Wand: U · Gt · 24 / 1000 · ep kWh/(m²·a) · Energiepreis | jährlich |
| C (C1–C4) | Rückbau und Entsorgung am Ende | Jahr T (Standard, wie LCA) |
| Restwert | −Investition · Restlebensdauer / Nutzungsdauer (ISO 15686-5) | Jahr T, wahlweise statt C |

LCC = A + B2 + B3 + B4 + B6 + C (bzw. Restwert). Periodische Maßnahmen entfallen im Ersatzjahr und im letzten Jahr.
**Vergleichsfall Bestand:** ohne Dämmung, nur Instandhaltung des Altputzes und Heizenergie mit dem Bestands-U-Wert. Daraus: **Ersparnis** und **dynamische Amortisation** (erstes Jahr, in dem der kumulierte Barwert unter dem des Bestands liegt).
**Spanne:** Rechnung mit unterer und oberer Preisspanne der Excel für Investition und Ersatz.

Betrachtungszeitraum 20, 30 oder 50 Jahre (Raster „Tabelle1“ der Excel, 30/50 wie LCA). Zins, Preissteigerungen, Energiepreis, Gradtagzahl, Anlagenaufwandszahl, Nutzungsdauern und Restwert sind in der Oberfläche änderbar.

### Verträglichkeit mit dem Branch `claude/U-Werte` (mehrere Außenwände)
- **Dämmstoff-Schlüssel:** `'mw'` und `'mineralwolle'` werden beide angenommen und intern auf `'mw'` vereinheitlicht (`Lcc.daemmstoffKey`). Die Schnittstellenbeschreibung dort nennt `'mineralwolle'`, der Code (`src/bauphysik.js`, Stand 727e2b6) liefert weiterhin `'mw'`; beides funktioniert.
- **Mehrere Wände:** `bezugsflaeche_m2` (Summe), `wand.u` und `varianten[i].uNeu`, `.d` (flächengewichtet) reichen aus. B6 ist linear in U · Fläche und daher exakt gleich der Rechnung je Wand (`proWand[]`); die Investition ist exakt, solange keine Wand unter die Preisuntergrenze des Kosten-Moduls (60 %) fällt. Geprüft mit `Gebaeude.berechne()` aus `claude/U-Werte` (zwei Wände).
- **Unbekannte Schlüssel** gehen nicht stillschweigend verloren: Sie stehen in `uebersprungen` und der Reiter zeigt einen Hinweis.

## Ausgang
`window.LccUI.ergebnis()` bzw. Ereignis `lcc`:
```js
{ zeitraum, parameter, flaeche, flaechenQuelle,
  bestand: { m2 { A, B2, B3, B4, B6, C, R, summe, nominal }, kumuliert[0..T], ereignisse[], energie { kWh, euro }, gesamt { summe } },
  varianten: [{ id, system, daemmstoff, name, d, uNeu, zulaessig, erfuellt, nutzungsdauer, ersatz,
                m2 { ... wie oben }, lo, hi, gesamt { summe, lo, hi }, kumuliert[], ereignisse[ { jahr, modul, name, nominal, barwert } ],
                ersparnis { m2, gesamt }, amortisation, energie, folgekostenExcel }],
  uebersprungen: ['system/daemmstoff', …],   // Varianten ohne Preis, nicht gerechnet
  rangfolge: [ids, günstigste zuerst], guenstigste }
```
Ohne Oberfläche: `require('./src/lcc.js').berechnen(sanierungsErgebnis, { zeitraum: 50, parameter: { zins: 0.03 } })`.

## Annahmen, die das Team prüfen sollte
1. **Zins 3 %, Preissteigerung 2 %, Energiepreissteigerung 3 %** (nominal): in Anlehnung an die Barwertmethode des BNB-Steckbriefs 2.1.1; dort festgelegte Werte übernehmen.
2. **Instandhaltung, Reparatur, Rückbau, Gerüst** (€/m², Intervalle): Erfahrungswerte, keine Projektquelle. Alles in `src/lcc-data.js`.
3. **Energie:** Gradtagzahl Köln 3.200 Kd/a, Anlagenaufwandszahl 1,2, Erdgas 10 ct/kWh netto. B6 rechnet nur den Wärmeverlust durch die Wand.
4. **Nutzungsdauer** WDVS 40 a, vorgehängte Fassade 50 a wie im LCA-Modul (BBSR-Tabelle prüfen).
5. **Abgleich Excel:** Die Pauschale „Folgekosten (Barwert)“ im Blatt LCC (WDVS 105,84 €/m², VHF 78,60 €/m²) nennt weder Zeitraum noch Bestandteile. Das Modul weist seine Folgekosten (B2 + B3 + B4 + C) daneben aus; das Kosten-Modul rechnet weiter mit der Excel-Pauschale.

## Nicht enthalten
Fenster (keine Preise), Modul D, Fördermittel, Finanzierung, Steuern, Wärmebrücken und Lüftungsverluste.

## Tests
`node tests/lcc.test.js`: Handrechnung ohne Zins (alle Phasen einzeln), Restwert, Bestand, Barwertfaktor, Ersatzanzahl gleich LCA, Invarianten, Kette mit dem echten Sanierungsmodul.
