# Schnittstelle Modul „LCA“ (GWP-total der Fassadensanierung)

```
Aufmaß ─'flaechen'→ Sanierung ─'sanierung'→ LCA (dieses Modul) ──→ Kosten & Empfehlung (ruft den LCA-Kern direkt auf)
```

Code: `src/lca-data.js` (Datensätze, Schichten, Annahmen, Einstufung der Varianten), `src/lca.js` (Rechenkern, ohne DOM, in Node testbar), `src/lca-ui.js` (Reiter „LCA“), `src/lca-pdf.js` (PDF-Bericht).
Datengrundlage: `docs/LCA_Fassadensanierung_WDVS_VHF.xlsx` (Excel-Referenzrechnung, Iris).

## 1 · Eingang

### Ereignis `sanierung` bzw. `window.SanierungUI.ergebnis()` (Modul Sanierung)
| Feld | genutzt für | wenn es fehlt |
|---|---|---|
| `bezugsflaeche_m2` | Wand netto (opake Fläche) in m² | 250 m² (Beispiel der Excel), Hinweis in der App |
| `flaechen.fenster[]` (`b`, `h` in m) | Fensterfläche, Rahmenlängen, Anzahl Beschläge | Normfenster 1,23 × 1,48 m (DIN EN 14351-1, Annahme), 40 m² |
| `flaechen.quelle` | Anzeige „aus Aufmaß“ / „Annahme“ | „Annahme“ |
| `fenster.rahmenanteil` | Glasanteil = 1 − Rahmenanteil | 0,30 |
| `fenster.optionen[]` (`rahmen`, `verglasung`, `uwNeu`, `erfuellt`) | Markierung Uw > 1,3 W/(m²K) | keine Markierung |
| `wand` (`baujahr`, `konstruktion`, `gesamtDicke_m`) | Bestandswand → Dämmdicke je Variante über `Bauphysik.daemmdicke()` für U = 0,24 W/(m²K) (GModG Anlage 7) | Startdicken der Excel (160 mm, Holzfaser 180 mm) |
| `gebaeude.gebaeudeklasse` | Brandschutz: unzulässige Varianten werden markiert | alle zulässig |

Der Reiter rechnet bei jedem `sanierung`-Ereignis neu (nur wenn er sichtbar ist).

## 2 · Rechenweg (je Schicht, je m² Bezugsfläche)

| Schritt | Formel |
|---|---|
| Menge | M = Grundmenge · (1 + Verschnitt); Grundmenge je nach Mengenart: Volumen (d), Masse (d · ρ), direkt (kg/m², m³/m²), Fläche (1 m²), Rahmenlänge, Glasanteil, Beschläge je m² Fenster |
| Austausche | n = ABRUNDEN((T − 1) / Nutzungsdauer) |
| GWP | GWP = M · [(A1–A3) + n · (A1–A3 + C3 + C4) + (C3 + C4)] = Herstellung + Ersatz (B4) + Entsorgung (C3 + C4) |
| Fassade gesamt | GWP_opak = GWP_Wand/m² · Wand netto; GWP_Fenster = GWP_Fenster/m² · Fensterfläche; Summe = beide |

- Indikator: GWP-total nach DIN EN 15804+A2, Gebäudebilanz nach DIN EN 15978.
- Systemgrenze: A1–A3 + B4 + C3 + C4, **ohne Modul D** (keine Recyclinggutschrift), ohne A4–A5 und B6. Nur die neuen Schichten der Sanierung, die Bestandswand nicht.
- Betrachtungszeiträume: 30 und 50 Jahre.
- Nicht deklarierte Module im Datensatz (C3/C4 = n. d.) zählen als 0.
- Gleiche Dämmwirkung: alle Varianten mit derselben U-Wert-Anforderung; wahlweise exakte Dicke oder Plattendicke (auf 2 cm aufgerundet).

## 3 · Ausgang

### Rechenkern `src/lca.js` (Browser: `window.Lca`, Node: `require('./src/lca.js')`)
| Funktion | Rückgabe |
|---|---|
| `bilanz(system, konfig, T, ctx)` | `{ system, konfig, T, schichten[], herstellung, ersatz, entsorgung, total }`, alles in kg CO₂-Äq. **je m²** (Wand bzw. Fenster) |
| `gesamt(fassade, fenster, flaechen, ctx)` | je Zeitraum `{ opakM2, fensterM2, opak, fenster, summe, wand, fensterBilanz }`, opak/fenster/summe in kg CO₂-Äq. **für die ganze Fläche** |
| `jeZeitraum(system, konfig, ctx)` | `{ 30: bilanz, 50: bilanz }` |
| `fassadenVarianten()` / `fensterVarianten()` | 18 bzw. 6 Varianten `{ id, system, konfig, name }` |
| `window.LcaUI.kurzuebersicht()` | Einfache Ansicht: `{ quelle, wandNetto, fensterFlaeche, fensterAnzahl, zeitraeume, varianten:[{ system, k, name, r:{30,50 → opak, fenster, summe}, dicke, zulaessig, auflage, bildWand, bildFenster (SVG) }] }` für die Gegenüberstellung `KUNDE` (WDVS EPS gegen VHF Holzfaser / Holz-UK / Holzbekleidung, wie Modul Kosten), mit Plattendicke wie Modul Kosten; Flächen aus dem Aufmaß, sonst Annahme |
| `window.LcaUI.ring(teile, mitte, unter)` | Ringdiagramm (SVG) für Anteile Wand/Fenster, auch in der einfachen Ansicht genutzt |
| `window.LcaPdf.erzeugen(e, { nur, bilder })` | PDF; `nur: 'a' | 'b'` = nur diese Konfiguration (Emissionen, Aufbau je Schicht, verwendete Datensätze), ohne `nur` Gesamtbericht; `bilder` aus `await window.LcaUI.bilderFuerPdf()` (Ring, Wandschnitt mit Legende, Fensterbild als JPEG; `MiniPDF.image`) |
| `einstufung(id)` | `{ typ: 'standard' \| 'weitere' \| 'ungewoehnlich', grund }` |
| `austausch(T, rsl)`, `menge(schicht, ctx)`, `fensterGeometrie(fenster, rahmenanteil)` | Einzelschritte (für Tests und Nachvollziehbarkeit) |

- `system`: `'wdvs'`, `'vhf'` oder `'fenster'`.
- `konfig`: WDVS `{ daemmstoff, putz }`, VHF `{ daemmstoff, uk, bekleidung }`, Fenster `{ rahmen, verglasung }`; Schlüssel: `daemmstoff` mw/eps/holzfaser, `putz` mineralisch/silikat, `uk` und `bekleidung` holz/alu, `rahmen` holz/holzalu/pvc, `verglasung` zweifach/dreifach.
- `ctx` (optional): `dicke(schicht)` → Dämmdicke in m aus der U-Wert-Berechnung, `fenster` → Ergebnis von `fensterGeometrie()`, `rsl` → `{ Schichtcode: Jahre }` zum Überschreiben der Nutzungsdauer (Sensitivität).

### Wer das nutzt
- **Kosten & Empfehlung** (`src/kosten.js`): `Lca.bilanz(...)` für 30 und 50 Jahre mit der Ausführungsdicke; nutzt `total`, `herstellung`, `ersatz`, `entsorgung`.
- **Reiter LCA** (`window.LcaUI.ergebnis()`): letztes Ergebnis inkl. Eingangsdaten (`basis`), allen Varianten (`fv`, `fe`), Konfiguration A/B; Grundlage für den PDF-Bericht.
- **Ergebnistabelle als CSV** (Knopf im Reiter): alle 24 Varianten, beide Zeiträume, je m² und gesamt, aufgeteilt nach Herstellung / Ersatz / Entsorgung.

## 4 · Datenquellen und Annahmen
- **ÖKOBAUDAT 2024-II** (Datenbestand OBD_2024_II), 24 Datensätze mit UUID, Version und Link in `src/lca-data.js` (`DATENSAETZE`), abgerufen 15.11.2026.
- **Nutzungsdauern:** BBSR „BNB Nutzungsdauern von Bauteilen“, Stand 13.03.2026; Code je Schicht im Feld `bbsr`. „≥ 50“ wird als 50 a gerechnet. Holzbekleidung ≥ 50 a nur nach Fachregel FR01 (sonst 30 a).
- **Proxys:** Silikatputz → Dispersionsputz; WDVS-Dübel → Nylon PA 6.6; Holz-Alu-Fenster → Holzrahmen + Alu-Deckschale 0,5 kg/m.
- **Mengen der Nebenschichten** (Kleber, Dübel, Armierung, Unterkonstruktion, Schrauben, Bekleidungsdicke): Annahmen mit Begründung im Feld `hinweis`.
- **Üblichste Ausführung** (`UEBLICH`; Vorlagen im Fassaden-Konfigurator seit 10.12.2026: `VORLAGEN` = WDVS wie `UEBLICH.wdvs`, VHF in Holzbauweise wie `KUNDE.vhf`): WDVS = EPS + mineralischer Putz; VHF = Mineralwolle + Alu-UK + Metallbekleidung; Fenster jeweils PVC 3-fach. Belege (Marktanteile, Verbandsangaben) stehen im Datensatz und in der Oberfläche; Faserzement-/Keramikbekleidung ist im Modell nicht enthalten.
- **Einstufung der Varianten** (`EINSTUFUNG`: Standard / weitere / ungewöhnlich): fachlicher Vorschlag, im Team zu prüfen. Die Einstufung ändert keine Zahl, nur die Standardauswahl in der Oberfläche.

Annahmen in `src/lca-data.js` ändern und die Excel nachziehen; beide rechnen seit 11.12.2026 mit denselben Daten (graues EPS, BBSR 2026, Holz-Alu-Fenster).

## 5 · Tests
```bash
node tests/lca.test.js        # 24 Varianten gegen die Excel, BBSR-Nutzungsdauern per Handrechnung
node tests/szenarien.test.js  # fünf Gebäude durch die ganze Kette (U-Wert → Dämmdicke → LCA), Invarianten
```
