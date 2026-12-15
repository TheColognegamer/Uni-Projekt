# Prompt-Log (Vibecoding-Dokumentation)

Zweck: systematische Dokumentation des KI-gestützten Entwicklungsprozesses gemäß Aufgabenstellung §3.3
(Tools, Modelle, repräsentative Prompts, Iterationsschritte, KI-Fehler, Prüfung/Korrektur).
Es müssen **nicht alle** Prompts erfasst werden – nur repräsentative und für die Entwicklung relevante.

**Pflege:** Nach jeder relevanten Iteration einen Eintrag am Ende ergänzen (Vorlage unten). Jedes Teammitglied trägt eigene Sitzungen ein. Die Nummern laufen fortlaufend über das ganze Team. Wer in einem eigenen Branch einträgt, nimmt die nächste freie Nummer; doppelte Nummern werden beim Zusammenführen angepasst.

## Eingesetzte Tools

| Tool | Modell / Version | Zeitraum | Nutzung |
|---|---|---|---|
| Claude Code (Web/Cloud-Sitzung) | *bitte aus der Sitzung eintragen (Modellname/Version)* | ab 09.11.2026 | Prototyp-Entwicklung |
| Claude (claude.ai, Projekt „Life Cycle Engineering“) | Claude Sonnet 5.5 | 15.11.2026 | LCA-Datengrundlage als Excel (Iris) |
| Claude Code (Desktop-App, lokal) | Claude Opus 5.5 | ab 16.11.2026 | LCA-Modul im Branch `LCA-Berechnung` (Iris) |

## Eintragsvorlage

```
### P-NN · Kurztitel · Datum · Name
- Ziel:
- Prompt (Kurzfassung/Zitat):
- KI-Ergebnis (was wurde erzeugt/verändert):
- Fachliche/technische Fehler oder Auffälligkeiten:
- Prüfung/Korrektur (wie verifiziert?):
- Mehrwert der KI vs. menschliche Kontrolle nötig:
- Betroffene Dateien/Commit:
```

## Einträge

### P-01 · Projektstart, Aufgabenverständnis · 09.11.2026 · Nicolai
- **Ziel:** Prüfen, ob die KI Aufgabenstellung (PDF) und Projektkonzept (PPTX) korrekt erfasst hat.
- **Prompt:** Aufgabenstellung und Projektkonzept als Anhang, „gib wieder ob du die Aufgabe verstehst“.
- **KI-Ergebnis:** Zusammenfassung von Aufgabe, Terminen, Bewertungsmatrix und Gruppenkonzept; dazu Hinweise auf Schwachstellen (H3 schwer überprüfbar, Foto-Erkennung als Hauptrisiko, Validierung noch offen).
- **Auffälligkeiten:** Beim ersten Einlesen lieferte der PDF-Aufruf nur eine Dateibestätigung ohne Inhalt; die KI musste die Seiten explizit rendern lassen und das PPTX per Skript extrahieren, bevor sie antworten konnte.
- **Prüfung:** Zusammenfassung vom Team gegen die Originaldokumente gelesen *(bitte bestätigen)*.
- **Mehrwert / Kontrolle:** Schnelle Strukturierung; die fachliche Bewertung der Hinweise liegt beim Team.

### P-02 · Erster Prototyp: Web-App mit Fokus Foto-Aufmaß · 09.11.2026 · Nicolai
- **Ziel:** Lauffähiger Web-Prototyp, Schwerpunkt Foto-Erkennung/Aufmaß (Hypothesen H1, H2). Zusätzlich dieses Prompt-Log.
- **Prompt:** „prompt log erstmal und ersten prototypen als web app bauen, erstmal fokus auf die fotoerkennung legen“.
- **Entscheidung der KI (ohne Rückfrage getroffen):** Statt automatischer Bilderkennung ein **assistiertes Aufmaß**: Nutzer:in kalibriert über ein Referenzrechteck bekannter Größe (Homographie/Entzerrung), markiert Fassade und Fenster als Polygone, die App berechnet Flächen in m². Begründung: In einer reinen Browser-App ohne Backend ist zuverlässige automatische Fenstererkennung nicht ohne ML-Modell möglich und im Rahmen eines ersten Prototyps nicht prüfbar. Automatische Vorschläge sind als nächster Schritt vorgesehen. **Das Team sollte entscheiden, ob dies zur Forschungsfrage passt** (Konzept sagt „Software erkennt Wand- und Fensterbereiche“).
- **KI-Ergebnis:** `src/geometry.js` (Homographie, Polygonfläche, Selbstüberschneidungs-Check), `src/app.js` (UI), `index.html`, `src/style.css`; Demo-Fassade mit bekannter Wahrheit (10 × 6 m Wand, 4 Fenster à 1,2 × 1,4 m); Zeitmessung (H1), Referenzvergleich mit Toleranz (H2), JSON-Export; Tests in `tests/`.
- **Aufgetretene Fehler:**
  1. *UX-Fehler (vom End-to-End-Test aufgedeckt):* Klick auf einen bereits vorhandenen Punkt startete immer ein Ziehen, sodass Fassadenecken auf Kalibrierecken nicht gesetzt werden konnten (Fassade = NaN). Fix: Ziehen erst bei Mausbewegung > 4 px.
  2. *Nummerierung:* Liste nummerierte über alle Flächen statt je Art („Fenster 2“ für das erste Fenster). Fix per `nr()`-Hilfsfunktion.
- **Prüfung/Korrektur:** (a) Unit-Tests der Geometrie gegen analytisch bekannte Werte inkl. perspektivischer Projektion; (b) Headless-Browser-Test, der die Bedienung simuliert und Flächen gegen die Wahrheit prüft; (c) Sichtprüfung per Screenshot.
- **Wichtige Beobachtung (für Paper):** Monte-Carlo-Test mit ±2 px Klickrauschen: Kalibrierung über ganze Wand → ~0,3 % mittlerer Flächenfehler, über eine Tür (1 × 2 m) → ~13,7 %. Kleine Referenzobjekte sind stark fehleranfällig.
- **Einschränkung der Prüfung:** Nur synthetische Daten; **noch kein reales Foto, kein unabhängiges Referenzaufmaß** – diese Validierung steht aus.
- **Dateien:** siehe Repository-Wurzel, `tests/`.

### P-03 · KI-Vorschläge per Vision-Modell (Backend + Button) · 09.11.2026 · Nicolai
- **Ziel:** Erkennung von Wand, Fenstern und Türen ohne Anklicken; Mensch korrigiert nur noch (H1/H2 prüfbar).
- **Prompt (sinngemäß):** Fragen, ob automatische Erkennung ohne Anklicken geht und wie man das mit Vision macht; danach „weg zwei“ (echter Test mit Schlüssel).
- **KI-Ergebnis:** `server.mjs` (Node, Claude-API-Aufruf mit Bild und strukturierter JSON-Ausgabe über ein Zod-Schema), Button „Automatisch erkennen (KI)“, Umrechnung der Koordinaten vom verkleinerten Bild, Export des ursprünglichen Vorschlags, Attrappe-Modus (`MOCK=1`), Test `tests/auto-mock.mjs`.
- **Auffälligkeiten:**
  1. Die KI-Sitzung konnte die API aus ihrer Umgebung nicht aufrufen (401, Schlüsselformular für Anthropic-Hosts nicht möglich). Der echte Modellaufruf wurde deshalb **nicht ausgeführt**; getestet ist nur die Strecke Frontend ↔ Server mit einer Attrappe, die feste Werte für das Beispielfoto liefert.
  2. Die Attrappe liefert exakt die vorher von der KI selbst geschätzten Klickpunkte. Sie sagt nichts über die Erkennungsqualität.
  3. Server ohne Schlüssel gibt eine verständliche Fehlermeldung (geprüft).
- **Noch offen / Prüfung durch das Team:** Mit eigenem Schlüssel echte Vorschläge erzeugen und messen: Flächenabweichung Vorschlag vs. manuelles Referenzaufmaß, Anzahl Korrekturen, Zeit. Refusal-Fallback der API wurde nicht eingebaut (bei Ablehnung erscheint eine Fehlermeldung).
- **Dateien:** `server.mjs`, `package.json`, `src/app.js`, `index.html`, `tests/auto-mock.mjs`.

### P-04 · Handy-Ablauf: Kamera → Auswertung · 09.11.2026 · Nicolai
- **Ziel:** Am Handy ein Foto aufnehmen und ohne Klicken ein Ergebnis bekommen.
- **Prompt (sinngemäß):** „Ich muss es per Handy öffnen können, mit der Handykamera das Bild machen und dann soll der mir das automatisch ausrechnen.“
- **KI-Ergebnis:** Button „Foto aufnehmen & auswerten“ (Kamera über Datei-Eingabe mit `capture`), Verkleinerung großer Handyfotos, Auto-Maßstab aus erkannter Tür (angenommene Höhe 2,01 m) oder eingegebener Fassadenbreite, Kurzzusammenfassung unter dem Bild, Anzeige der WLAN-Adresse im Server, optionaler Zugangscode und Stundenlimit.
- **Fachliche Auffälligkeiten:** Der Auto-Maßstab nutzt eine Referenzstrecke ohne Perspektivkorrektur und bei der Tür eine **Annahme**; die App warnt dazu. In der Attrappe ergibt das 57,7 m² statt der 61,6 m² mit Referenzrechteck (Differenz ~6 %), also genau der Effekt, den die Annahme erwarten lässt.
- **Prüfung:** Test im emulierten Handy-Format (390 px, Touch) mit der Attrappe, Zugangscode (401/401/200) geprüft. **Nicht getestet:** echte Handykamera, echter Modellaufruf, Hosting.
- **Dateien:** `index.html`, `src/app.js`, `server.mjs`, `tests/auto-mock.mjs`.

### P-05 · Fehler beim ersten echten Lauf: zod-Version · 16.11.2026 · Nicolai
- **Symptom (vom Nutzer gemeldet):** Beim Klick auf „Automatisch erkennen (KI)“ erschien „Cannot read properties of undefined (reading 'def')“.
- **Ursache:** Der Helfer `zodOutputFormat` des Anthropic-SDK erwartet Zod-4-Schemas. `import { z } from 'zod'` liefert bei zod 3.25 die alte Version, der Fehler trat im Server auf, noch vor dem Modellaufruf. Reproduziert mit einem Minimalbeispiel.
- **Warum die Tests es übersahen:** Die Attrappe (`MOCK=1`) umgeht den Modellpfad komplett. Das war im Log (P-03) als „nicht getestet“ vermerkt.
- **Korrektur:** Import auf `zod/v4`; das Schema wird jetzt beim Serverstart gebaut, damit solche Fehler sofort auftreten.
- **Prüfung:** Schema-Erzeugung nach der Korrektur ohne Fehler; bestehende Tests grün. Der Modellaufruf selbst ist weiterhin **nicht** von der KI getestet, der Nutzer prüft ihn mit eigenem Schlüssel.
- **Lehre für die Reflexion:** Tests mit Attrappen decken die Integrationsstelle zum externen Dienst nicht ab; echte Läufe finden solche Fehler.

### P-06 · Erster echter Fassadenlauf (Giebelhaus) · 16.11.2026 · Nicolai
- **Beobachtung (Screenshot des Nutzers):** Bei einem echten Foto (Giebelseite, unten Klinker, oben Holzverkleidung, Zaun und Bepflanzung vor der Wand) lieferte das Modell einen fünfeckigen Fassadenumriss (inkl. Giebel), fünf Fenster, ließ die Garage rechts weg und vermerkte, dass die Unterkante durch Zaun/Pfeiler/Bepflanzung verdeckt und geschätzt ist. Es erkannte keine Tür (auf dieser Seite keine vorhanden).
- **Auffälligkeit der App:** Der Auto-Maßstab wurde nur direkt bei der Erkennung angewendet. Ohne Tür blieb das Ergebnis leer, und die Eingabe einer gemessenen Fassadenbreite wirkte erst bei einem neuen, kostenpflichtigen Erkennungsaufruf.
- **Korrektur:** Der Maßstab lässt sich jetzt nachträglich ändern (Modus oder Länge), ohne neuen Aufruf. Die Fassadenbreite wird als waagerechte Ausdehnung des Umrisses bestimmt, damit sie auch bei Giebelfassaden stimmt (vorher: oberste zwei Punkte, bei Giebel falsch).
- **Prüfung:** Test mit Attrappe (Wechsel auf „Fassadenbreite“ 10 m ergibt 53,9 m² für 798 × 430 px); bestehende Tests grün. Nicht geprüft: Genauigkeit am echten Foto, da keine gemessene Referenz vorliegt.
- **Noch offen:** Prompt-Konvention (Maueröffnung statt Rahmenkante) und Vergleich mit gemessenen Referenzen.

### P-07 · Maßstab ohne Messen: KI schätzt aus Referenzobjekten · 16.11.2026 · Nicolai
- **Ziel / Prompt (sinngemäß):** „Ich hätte es möglichst gerne ohne Messen, dass es direkt am Bild erkannt wird.“
- **Fachliche Einordnung:** Ein einzelnes Foto enthält keinen absoluten Maßstab. Er lässt sich nur aus Objekten mit bekannter, eng streuender Größe schätzen (Türhöhe, Garagentor, Mauerwerksschichten, Stufen). Das Ergebnis ist deshalb eine **Schätzung mit Spanne**, kein Messwert.
- **KI-Ergebnis:** Das Erkennungsschema liefert zusätzlich `scale_refs` (Strecke in Pixeln, Länge als min/typ/max, Konfidenz). Die App bildet den Median der Einzelmaßstäbe, schließt unsichere Referenzen aus, warnt bei widersprüchlichen Referenzen (> 25 %), zeigt die verwendeten Referenzen und eine Spanne der Nettofläche (Maßstab geht quadratisch ein). Rückfall: angenommene Türhöhe, dann gemessene Fassadenbreite.
- **Annahmen im Prompt (zu prüfen):** Türhöhe 2,0–2,15 m, Garagentorhöhe 2,0–2,25 m, 3 NF- bzw. 4 DF-Schichten ≈ 25 cm, Stufenhöhe 0,15–0,19 m. Diese Werte stammen aus dem Modellwissen der KI und sind **nicht** gegen Normen oder Herstellerangaben geprüft; vor Verwendung im Paper mit Quellen belegen.
- **Prüfung:** Test mit Attrappe (Schätzung, Spanne, Referenzliste, Wechsel zu Breite/Tür) grün. **Nicht geprüft:** wie gut die echte KI Referenzstrecken setzt und wie nah die Schätzung an gemessenen Maßen liegt.
- **Hypothese für das Paper:** Der Fehler der Maßstabsschätzung (nicht der Flächenerkennung) dominiert die Gesamtunsicherheit; mit gemessener Referenz vergleichen.

### P-08 · Validierung gegen Bestandspläne (Testgebäude A) · 22.11.2026 · Nicolai
- **Ziel / Prompt (sinngemäß):** Fotos eines echten Hauses und vier Ansichtspläne (Nord, Süd, Ost, West) bereitgestellt; „check die Abweichung zwischen Bild und Bauplänen, damit man die Fehlertoleranz bestimmen kann“.
- **Was die KI getan hat:** Plangeometrie aus den PDF-Vektordaten ausgelesen (Fensterrechtecke, Text war in Linien gewandelt), Zahlen mit den gerenderten Plänen abgeglichen, Foto-Seiten den Ansichten zugeordnet, Referenzdatei und Auswertungsskript erstellt.
- **Was die KI nicht getan hat:** Die Fotos wurden **nicht** von der App/dem Modell ausgewertet (kein API-Zugriff in der KI-Umgebung). Eine Abweichung Foto ↔ Plan wurde daher **nicht** berechnet.
- **Fehler/Korrekturen:** (1) Die Vektor-Rechtecke ergaben zu wenige Fenster (Nord 22 statt 24 große, 7 statt 9 Streifenfenster); Zählung deshalb am gerenderten Plan geprüft. (2) In der Referenztabelle fehlte bei Süd die Haustür in der Öffnungssumme (Konsistenz mit dem Skript), korrigiert.
- **Annahmen mit Unsicherheit:** Traufhöhe +8,27 m über EG (Plan-Kote; im Plan wirkt die Wandoberkante teils bei etwa +7,9 bis +8,0 m), Geländehöhen aus Kotenangaben; Bruttoflächen deshalb ±2–3 %.
- **Auffälligkeit der Fotos:** durchgehend schräg und weitwinklig (keine frontale Aufnahme); die Referenzstrecke der App setzt frontal voraus.
- **Dateien:** `docs/testdaten/…`, `tests/compare_ground_truth.mjs`, `tests/fixtures/…`.

### P-09 · Nordseite rechts vom Fallrohr gegen Plan · 22.11.2026 · Nicolai
- **Prompt (sinngemäß):** Foto der Gartenseite nehmen, nur den Teil ab dem Fallrohr nach rechts (9 Fenster), mit den Plänen vergleichen.
- **Vorgehen der KI:** Fensterlagen aus der Plan-Geometrie, Ecken im Foto von Hand abgelesen, Perspektivkorrektur über die Lagen der vier äußeren OG-Fenster, Vergleich der Fenstermaße. Skript: `docs/testdaten/testgebaeude-a/nord_rechts_perspektive.py`.
- **Ergebnis (orientierend):** Mit Perspektivkorrektur liegt der OG-Mittelwert bei 1,88 m² (Plan 1,88 m²), einzelne Fenster −5 % bis +6 %, Ablesefehler ±3 %. Ohne Korrektur (Frontalannahme) unterscheiden sich die Pixelflächen gleicher Fenster um den Faktor 1,68 (±17 %); ein Maßstab aus einem Fenster ergibt −41 % bis +49 % bei den anderen.
- **Grenzen:** Das prüft die Geometrie, **nicht** die KI-Erkennung der App. Eckpunkte von der KI nach Augenmaß gesetzt (±2 px), Linsenverzeichnung nicht korrigiert, Plan-Raster als Maßstab (die App hätte ihn nicht), ein Foto, neun Fenster. Breite (−3 bis −7 %) und Höhe (+2 bis +8 %) weichen entgegengesetzt ab (Außenkante der Fensterfaschen bzw. Fensterbank), die Fläche gleicht das aus.

### P-10 · Schnittstelle zur Sanierung (`flaechen`) · 22.11.2026 · Nicolai
- **Prompt (sinngemäß):** Die Arbeit ist aufgeteilt: Aufmaß übergibt Flächen/Maße an das Modul mit den U-Werten, danach LCA, danach Kosten.
- **KI-Ergebnis:** Schnittstellendoku des Sanierungsmoduls gelesen (`docs/schnittstelle-sanierung.md` auf `claude/arbeitsbereich`), das Ereignis `flaechen` in `updateResults()` ergänzt (Felder wie dort), Türen als eigene Art eingeführt, Zusatzfelder (Türen, brutto, Maßstabsart, Spanne), Doku `docs/schnittstelle-aufmass.md`, Test des Ereignisses in `tests/auto-mock.mjs`.
- **Auffälligkeit:** In der älteren Kopie von `app.js` im anderen Branch wurden Türen (von der KI als „window“ gesetzt) mit in `fenster` übergeben; sie würden dort als Fenster bewertet. Abweichung ist in der Doku vermerkt und muss mit dem Sanierungsmodul abgestimmt werden.
- **Nicht geprüft:** Zusammenspiel mit dem echten Sanierungsmodul (anderer Branch, nicht ausgeführt).

### P-11 · Einheitliches Design im Apple-Stil · 22.11.2026 · Nicolai
- **Prompt (sinngemäß):** Die App soll ein einheitliches Corporate-Design im Apple-Stil bekommen, sehr hochwertig und nutzerfreundlich.
- **KI-Ergebnis:** Gemeinsames Designsystem `src/design.css` (Tokens, Bausteine, Hell/Dunkel), neue Oberfläche mit Fortschrittsanzeige, großem Ergebnis, Maßstabsauswahl als Liste, Leer- und Ladezustand, Badge zur Maßstabsqualität, mobiler Ansicht; Doku `docs/design-system.md`. Alle Element-IDs bleiben erhalten, Tests laufen weiter.
- **Auffälligkeiten (per Screenshot gefunden und behoben):** Handy-Kopfzeile mit falsch platzierter Schaltfläche, abgeschnittener Leerzustand, unsichtbare Schaltflächen auf hellem Grund, doppelte Hinweise.
- **Nicht geprüft:** echte Geräte (nur Headless-Chromium bei 390 und 1360 px, hell und dunkel), Bedienbarkeit durch Testpersonen.

---

## Einträge aus den Sanierungs- und LCA-Sitzungen
Übernommen aus den Branches `claude/arbeitsbereich` und `LCA-Berechnung`. Seit dem 15.12.2026 fortlaufend über alle Teammitglieder nummeriert (vorher hatte jeder Branch eigene Nummern, dadurch gab es P-05 bis P-19 mehrfach).

### P-12 · Dämmdicken nach GModG und Fenstertausch · 13.11.2026 · Moritz
- **Ziel:** Aus Wandstärke und Baumaterial der Bestandswand (Köln, 1950–1970) die nötige Dämmdicke für WDVS und hinterlüftete Vorhangfassade berechnen, sodass die U-Werte nach GModG/GEG eingehalten werden; dazu Fenstertausch.
- **Prompt (Kurzfassung):** Tool soll anhand einer Wandstärke und eines Baumaterials die Dicke der Dämmmaterialien berechnen, U-Werte nach GEG bzw. GModG berücksichtigen, Fenstertausch ebenfalls; je System 3 Dämmstoffe.
- **Tool/Modell:** Claude (Opus 5.5) mit GitHub-Anbindung, Arbeit im eigenen Branch `claude/arbeitsbereich`.
- **KI-Ergebnis:** `src/bauphysik.js` (Kennwerte + Rechnung), `src/sanierung-ui.js` (Panel 4/5), Anbindung an das Aufmaß über das Ereignis `flaechen`, JSON-Export `sanierung`, Test `tests/bauphysik.test.js`.
- **Recherche der KI:** Das GEG heißt seit 29.07.2026 GModG (BGBl. 2026 I Nr. 226); Höchstwerte Anlage 7 unverändert: Außenwand 0,24, Fenster Uw 1,3 W/(m²K).
- **Annahmen, die das Team prüfen muss:** λ-Werte der Bestandsbaustoffe (Bims- und Trümmerbeton sind Schätzwerte), ΔU = 0,03 für die VHF-Unterkonstruktion, Uw der neuen Fenster (Marktrichtwerte), Putzdicken 1,5 + 2 cm. Dämmstoffe zunächst Platzhalter (siehe P-13).
- **Prüfung:** Unit-Test gegen Handrechnung (Vollziegel 36,5 cm: U = 1,51; EPS 035 → 12,3 cm → 14 cm, U = 0,214); Browser-Test mit Demo-Fassade (Wand netto 53,28 m² korrekt übernommen).
- **Grenzen:** Vereinfachtes Verfahren für LPh 2, keine Feuchte-/Tauwasserprüfung, keine Laibungs- und Sockeldetails, Dübel im WDVS vernachlässigt.

### P-13 · Abgleich mit dem Projektkonzept · 13.11.2026 · Moritz
- **Ziel:** Rechenmodul an die Festlegungen im Projektkonzept (PDF) anpassen.
- **Prompt:** Projektkonzept als Anhang (vorher: „Dämmstoffe haben wir schon festgelegt“, LCC „guck im Anhang“).
- **KI-Ergebnis:** Dämmstoffe in beiden Systemen Mineralwolle/EPS/Holzfaser (λ 0,035/0,035/0,040 laut Konzept); VHF-Unterkonstruktion Holz oder Alu als Auswahl; Spalte „rechnerische Dicke“ für den Vergleich bei gleicher Dämmwirkung; Fenster Uw nach DIN EN ISO 10077-1 aus Rahmen (PVC/Holz/Holz-Alu), 2-/3-fach-Verglasung und Rahmenanteil, je Fenster mit Maßen aus dem Aufmaß.
- **Fachliche Hinweise der KI:** EPS und Holzfaser in hinterlüfteten Fassaden sind brennbar; ab Gebäudeklasse 4 fordert die Bauordnung nichtbrennbare Dämmstoffe – vom Team zu prüfen. 2-fach-Verglasung liegt bei kleinen Fenstern über Uw 1,3 (z. B. 0,6 × 0,8 m Holz: 1,37).
- **Nicht umgesetzt (anderer Teil):** LCC über 20/30/50 Jahre und THG (Module A1–A5, B4, C1–C4, D); das Konzept enthält dafür noch keine Zahlen. Die Mengen werden für diese Module bereitgestellt.
- **Prüfung:** Unit-Tests gegen Handrechnung (u. a. Uw PVC 3-fach 1,2 × 1,4 m = 0,88), Browser-Test mit Demo-Fassade (Fenstermaße 1,20 × 1,40 m korrekt erkannt).
- **Unsicher/Annahmen:** ΔU der Unterkonstruktionen, Ug/Uf/ψ-Richtwerte, Glasumfang vereinfacht (ein Flügel).

### P-14 · Schnittstellen zu Aufmaß und Kosten/CO₂ · 13.11.2026 · Moritz
- **Ziel:** Aufgabenteilung abbilden: Flächen kommen aus dem Aufmaß (andere Person), Kosten und CO₂ (andere Person) greifen auf Dämmdicken und Fenster zu.
- **Prompt (Kurzfassung):** „Die Fläche kommt von jemand anders, du musst daran anknüpfen … Kosten und CO₂ macht jemand anders und muss auf meine Dämmdicken und Fenster abgreifen.“
- **KI-Ergebnis:** Ausgangsereignis `sanierung`, Beschreibung beider Schnittstellen mit Feldern und Einheiten in `docs/schnittstelle-sanierung.md`.
- **Prüfung:** Browser-Test mit simuliertem Aufmaß-Ereignis (100 m² Wand, 3 Fenster 1,5 × 2 m) → 6 Varianten, Volumen EPS-WDVS 14 m³, Uw 0,85.

### P-15 · Amtliche Wandkonstruktionen, Laien-Eingabe, Flächen-Annahme · 13.11.2026 · Moritz
- **Prompt (Kurzfassung):** „Wandbaustoff mit den Materialien der Jahre hinterlegen, die es offiziell gibt. Ein Investor ist kein Fachmann. Bei den Fenstern den Bestand weglassen. Als Flächen und Fenster einfach mal was annehmen.“
- **KI-Ergebnis:** Bestandswand jetzt über Baujahr + Wandart + Wandstärke mit amtlichen Pauschal-U-Werten aus der *Bekanntmachung der Regeln zur Datenaufnahme und Datenverwendung im Wohngebäudebestand* vom 08.10.2020 (BAnz AT 04.12.2020 B1), Tab. 2; die vorher von der KI geschätzten λ-Werte (z. B. Bims, Trümmerbeton) sind entfernt. Wandarten mit kurzer Erkennungshilfe für Laien. Fensterbestand entfernt; stattdessen Tabelle aller 6 möglichen Fenster mit Uw und Zulässigkeit. Angenommene Flächen (250 m² Fassade, 16 Fenster 1,20 × 1,40 m), die automatisch durch das Aufmaß ersetzt werden.
- **Auffälligkeit:** Tabelle 2 nennt für Vollstein-Wände ab 1958 „keine Angabe“; das Tool nimmt dann ersatzweise „Sonstige massive Wandaufbauten“ und weist darauf hin.
- **Prüfung:** Unit-Tests gegen Tabellenwerte und Handrechnung; Browser-Test mit Annahme und mit simuliertem Aufmaß.
- **Vom Team zu prüfen:** Werte gegen das Original im Bundesanzeiger abgleichen (von der KI über eine Textfassung gelesen); Beispielflächen.

### P-16 · Vollständige Tabelle 2 bis „ab 2002“ · 13.11.2026 · Moritz
- **Prompt:** „Baue die komplette Tabelle bis 2002 mit ein.“
- **KI-Ergebnis:** Alle 9 Baualtersklassen (bis 1918, 1919–48, 1949–57, 1958–68, 1969–78, 1979–83, 1984–94, 1995–2001, ab 2002) und alle Außenwandzeilen (5 massiv, 4 Holz/Fachwerk) der Tab. 2. Ersatzregeln bei „keine Angabe“ (Vollstein → sonstige massiv, zweischalig mit Dämmung → ohne, Fachwerk → sonstige Holzkonstruktion). Zusatzhinweise: Ausnahme GModG Anlage 7 Nr. 1b für Wände, die nach 1983 unter Wärmeschutzvorschriften errichtet wurden; Feuchteschutz bei Holz/Fachwerk.
- **Prüfung:** Unit-Test über alle Klassengrenzen (z. B. 1918/1919, 1957/1958, 2001/2002) und Holzzeilen; Browser-Test mit vier Beispielen.
- **Vom Team zu prüfen:** Tabellenwerte gegen das Bundesanzeiger-Original (die KI hat eine Textauswertung des PDFs genutzt).

### P-17 · Brandschutz nach Gebäudeklasse und Zusammenfassung · 13.11.2026 · Moritz
- **Prompt:** „Welche Stoffe sind brandresistent und zugelassen?“ → „Ja, pflege das mit ein. Ich möchte am Ende auch eine übersichtliche Ausgabe haben, in der alles kompakt zusammengefasst ist.“
- **KI-Ergebnis:** Eingabe Geschosszahl → Gebäudeklasse (Annahme: EG-Fußboden 0,6 m + 2,8 m je Geschoss; manuell überschreibbar). Regeln: GK 1–3 alle Dämmstoffe; GK 4–5 WDVS mindestens schwerentflammbar (MBO § 28 Abs. 3), EPS nur mit Brandriegeln, Holzfaser-WDVS nur mit Zulassung als schwerentflammbar, hinterlüftet nur nichtbrennbar (MVV TB Anhang 6 Nr. 3.1); Hochhaus nur nichtbrennbar. Unzulässige Varianten werden ausgegraut. Zusammenfassung mit Kennzahlen, zulässigen Varianten und Fenstern, Hinweisen; als Text kopierbar und im Ausgang `zusammenfassungText`.
- **Prüfung:** Unit-Tests (3/4/8/9 Geschosse, zulässige Kombinationen je Klasse); Browser-Test mit 3, 4 und 10 Geschossen sowie manueller Klasse.
- **Grenzen / vom Team zu prüfen:** Gebäudeklasse vereinfacht nur über die Höhe (Zahl und Größe der Nutzungseinheiten nicht berücksichtigt); Landesbauordnung NRW; Systemzulassungen (z. B. schwerentflammbare Holzfaser-WDVS) im Einzelfall.

### P-18 · PDF-Ausgabe · 13.11.2026 · Moritz
- **Prompt:** „Ich möchte eine Ausgabe als PDF.“
- **KI-Ergebnis:** Button „PDF herunterladen“ in der Zusammenfassung. Eigener, abhängigkeitsfreier PDF-Erzeuger (`src/pdf.js`: Helvetica/WinAnsi, Text, Linien, Flächen, Zeilenumbruch) und Berichtsaufbau (`src/pdf-bericht.js`): Kennzahlen, Gebäude/Bestand, Anforderungen, alle 6 Dämmvarianten mit Brandschutz-Status, Fenster, Hinweise, Grundlagen/Annahmen, Fußzeile mit Seitenzahlen. Auf claude.ai über die Download-Funktion der Plattform, sonst normaler Browser-Download.
- **Entscheidung der KI:** keine externe Bibliothek (z. B. jsPDF), damit das Tool weiter ohne Build und offline läuft. Folge: Sonderzeichen außerhalb WinAnsi werden ersetzt (≤ → <=, λ → Lambda, CO₂ → CO2).
- **Prüfung:** Unit-Test (Zeichensatz, xref-Offsets, Inhalte), `qpdf --check`, Browser-Download-Test, Sichtprüfung mit PDFium (Chrome/Edge-Engine). Auffälligkeit: Die Vorschau mit Poppler zeigte „²“ nicht an (Ersatzschrift); in PDFium korrekt.

### P-19 · LCA-Datengrundlage als Excel · 15.11.2026 · Iris
- **Ziel:** Schichtaufbauten WDVS, VHF und Fenster mit ÖKOBAUDAT-Werten (EN 15804+A2) und Formeln für GWP-total über 30 und 50 Jahre als Grundlage für die Programmierung.
- **Prompt (Kurzfassung):** Excel-Tabelle mit den Materialien des Fassadenpakets (Folie) und offiziellen ÖKOBAUDAT-Werten; Auswertung GWP-total nach DIN EN 15978 / DIN EN 15804+A2 (A1–A3 + B4 + C3 + C4); Dicken variierbar; alle Schichten auf 1 m² Wandfläche umgerechnet; Betrachtung über 30 und 50 Jahre; Formeln in Excel hinterlegt.
- **KI-Ergebnis:** `LCA_Fassadensanierung_WDVS_VHF.xlsx` mit 24 Datensätzen (ÖKOBAUDAT 2024-II, UUID + Link), Umrechnung auf 1 m², Austauschzyklen, 18 Fassaden- und 6 Fenstervarianten, Dropdown für die Gesamtfassade, Diagramm, Plausibilisierung gegen Systemdatensätze.
- **Auffälligkeiten (von der KI selbst gemeldet):** Silikatputz und WDVS-Dübel nur als Proxy-Datensätze; Nutzungsdauern aus dem Gedächtnis „in Anlehnung an BBSR“, nicht nachgeschlagen; Mengen der Nebenschichten sind Annahmen; Silikat-Aufbau +42 % gegenüber dem Systemdatensatz.
- **Vom Team zu prüfen:** Nutzungsdauern gegen die BBSR-Tabelle, Mengenannahmen, Gültigkeit der generischen Datensätze (bis 2026).

### P-20 · LCA-Reiter in der Web-App · 16.11.2026 · Iris
- **Ziel:** Die Excel-Rechnung in die Web-App übertragen (Branch `LCA-Berechnung`), mit den Dämmdicken aus dem Modul Sanierung, damit alle Varianten denselben U-Wert nach GModG haben.
- **Prompt (Kurzfassung):** LCA als eigener Reiter; Balkendiagramm aus der Excel übernehmen; Dropdown mit kg CO₂-Äq. für 30 und 50 Jahre; zwei Fassadensysteme konfigurierbar und vergleichbar, mit Balkendiagramm und Vor-/Nachteilen; aufklappbare Annahmen-Tabelle; Skizze des Wandaufbaus; Dämmdicken aus dem Branch claude/arbeitsbereich, damit alle Konfigurationen denselben U-Wert nach GModG haben; PDF-Export.
- **KI-Ergebnis:** `src/lca-data.js` (alle Werte und Annahmen aus der Excel an einer Stelle), `src/lca.js` (Rechenkern), `src/lca-ui.js` (Reiter mit Diagramm aller 18 Varianten, Fensterdiagramm, Dropdown Gesamtfassade, Vergleich A/B mit Wandskizze und Vor-/Nachteilen, Umschalter 30/50/beide Jahre, aufklappbare Annahmen), `src/lca-pdf.js` (PDF-Bericht mit MiniPDF aus P-18), `tests/lca.test.js`. Der Branch von Moritz (`claude/arbeitsbereich`) wurde dafür in `LCA-Berechnung` übernommen; Dicken kommen aus `bauphysik.js` (exakte Dicke für U = 0,24, wahlweise Plattendicke), unzulässige Varianten (Brandschutz) werden blass dargestellt.
- **Prüfung:** Unit-Test: 22 Varianten je m² (18 Fassaden, Holz- und PVC-Fenster) stimmen mit der Excel überein (Startdicken 160/180 mm); die 2 Holz-Alu-Fenster (nicht in der Excel) werden gegen eine Handrechnung geprüft; bei der Gesamtfassade wird die opake Wand gegen die Excel geprüft (7.320 kg bei 30 a), der Fensteranteil jetzt mit Holz-Alu statt Alu; Test, dass die Dicken aus `bauphysik.js` genau U = 0,24 ergeben. Browser-Test: Reiterwechsel, Dropdowns, A/B-Konfiguration, Gebäudeklasse 1–3 vs. 4–5, Handy-Breite ohne horizontales Scrollen, PDF wird erzeugt (4 Seiten).
- **Unsicher / vom Team zu prüfen:** Vor-/Nachteile für Putz, Unterkonstruktion, Bekleidung und Fenster sind Textvorschläge der KI (in der App mit * markiert). Fensterrahmen wie im Modul Sanierung (Holz, Holz-Alu, PVC) statt Aluminium aus der Excel; Holz-Alu hat keinen generischen ÖKOBAUDAT-Datensatz und ist als Holzrahmen + Alu-Deckschale (0,5 kg/m, Nutzungsdauer 50 a) angenähert. Wandskizze ist schematisch (Klebemörtel, Luftschicht, Bekleidungsdicken als Annahme).

### P-21 · Nutzungsdauern nach BBSR-Tabelle · 16.11.2026 · Iris
- **Ziel:** Die Nutzungsdauern aus der Excel (von der KI „in Anlehnung an BBSR“ aus dem Gedächtnis gesetzt) gegen die amtliche Tabelle prüfen und ersetzen.
- **Prompt (Kurzfassung):** Nutzungsdauern in der BBSR-Tabelle nachschlagen und die Quelle verlinken; anschließend Festlegung der Lärchen-Bekleidung auf ≥ 50 a.
- **KI-Ergebnis:** Abgleich mit „BNB Nutzungsdauern von Bauteilen“, Stand 13.03.2026 (nachhaltigesbauen.de), Code je Schicht in `src/lca-data.js` (Feld `bbsr`), Anzeige in Annahmen-Tabelle und PDF. Geändert: WDVS 40 → ≥ 50 (335.614), Putz auf Dämmung 40 → 45 (335.314), Holzbekleidung 40 → ≥ 50 (335.712, Fachregel FR01), Fensterrahmen Holz/PVC 40 → ≥ 50 (334.211–213), Beschlag 30 → ≥ 50 (334.311); Verglasung 30 bestätigt.
- **Auffälligkeiten:** Die Excel-Werte waren deutlich zu kurz; der 50-Jahres-Vergleich verschiebt sich stark (WDVS MW ca. 59 → 35 kg CO₂-Äq./m², PVC-Fenster 208 → 132). Winddichtung der VHF ist in der Tabelle nicht gelistet (Annahme ≥ 50). EPS/Holzfaser hinter hinterlüfteter Vorsatzschale nur über Kerndämmung (335.611) abgedeckt. Lärche ≥ 50 a gilt nur bei Ausführung nach FR01 (sonst 30 a) – Entscheidung Iris.
- **Prüfung:** Test gleicht den Rechenweg weiter mit den Excel-Nutzungsdauern gegen die Excel ab und prüft die BBSR-Werte und ihre Wirkung per Handrechnung (30 a unverändert, 50 a = 30 a + einmal ersetzte Schichten).
- **Nachtrag 07.12.2026 (Merge mit `claude/relaxed-heisenberg-93x7ty`):** Die Befunde in P-23 (2) und P-24 von Nicolai („WDVS nach 30 a vollständig erneuert“) beruhten auf den alten Excel-Nutzungsdauern und gelten mit diesen Werten nicht mehr. `npm test` und `tests/szenarien.test.js` (596 Prüfungen) laufen nach dem Merge ohne Abweichung.
### P-22 · Sanierung und LCA in diesen Branch übernommen · 22.11.2026 · Nicolai
- **Prompt (sinngemäß):** Die Ergebnisse der U-Wert-Berechnung und der LCA sollen auch im eigenen Branch liegen, alles in einer App, aber in den anderen Branches nichts ändern.
- **Vorgehen der KI:** Branches nur gelesen (`git fetch`), `LCA-Berechnung` (enthält `arbeitsbereich`) per Merge ohne Commit in diesen Branch geholt, Konflikte einzeln gelöst: `app.js` (eigenes Ereignis `flaechen` behalten, Export der Sanierung übernommen), `index.html` und `style.css` (neue Oberfläche mit drei Reitern, Module im Designsystem), Prompt-Log (beide Teile behalten, Herkunft gekennzeichnet), README.
- **Fehler der KI bei der Arbeit:** Ein Befehl (`git checkout --theirs`) hat versehentlich die eigene `style.css` durch die fremde ersetzt; aus dem letzten Commit wiederhergestellt, danach alles neu angewendet.
- **Prüfung:** Unit-Tests beider Seiten (Bauphysik, PDF, LCA gegen Excel), Browser-Tests, neuer Gesamttest `tests/integration.mjs` (Foto → Aufmaß 43,49 m² → Sanierung übernimmt die Wand und zählt die Tür nicht als Fenster → LCA zeigt Diagramme, keine Konsolenfehler).
- **Nicht geprüft:** fachliche Richtigkeit der U-Wert- und LCA-Rechnung (liegt bei den jeweiligen Autoren; deren Tests laufen). Die anderen Branches wurden nicht verändert.

### P-23 · Fünf Testgebäude durch die ganze Kette · 22.11.2026 · Nicolai
- **Prompt (sinngemäß):** Mit fünf erfundenen Maßen Testdurchläufe machen und prüfen, ob U-Werte und LCA stimmen und Sinn ergeben.
- **Vorgehen der KI:** Fünf Szenarien (Gründerzeit 1905, Zeilenbau 1956 mit den Maßen des Testgebäudes, EFH 1974, MFH 1991 zweischalig, Neubau 2006). `tests/szenarien.test.js`: je Gebäude U-Wert, Dämmdicke je System gegen eine **unabhängig hingeschriebene Handrechnung**, Aufrunden, Brandschutz, Fenster-Uw, LCA je m² und gesamt, Invarianten (Summen, Linearität in der Fläche, 50 a ≥ 30 a, Alu schlechter als Holz). `tests/szenarien-ui.mjs`: dieselben Fälle über Oberfläche und Ereignis, Abgleich mit dem Kern.
- **Ergebnis:** 596 Prüfungen im Kern und 161 Abgleiche in der Oberfläche ohne Abweichung. Ein Aufruffehler im eigenen Skript (Gebäudeklasse als Objekt statt Schlüssel) wurde sofort bemerkt und behoben.
- **Befunde, die Menschen prüfen sollten:** (1) Der Brandschutz betrachtet nur Dämmstoff und System, nicht die Bekleidung; Holz-UK/Holzbekleidung gilt in GK 4–5 als zulässig. (2) Das WDVS wird im 50-Jahre-Vergleich vollständig erneuert (Nutzungsdauer 30 a), dadurch genau doppeltes GWP gegenüber 30 Jahren; VHF mit Alu bleibt gleich. Ergebnis hängt stark an dieser Annahme. (3) Das reale Testgebäude hat OKFF des Dachgeschosses bei +8,27 m und wäre damit GK 4–5, nicht GK 1–3 wie im Szenario S2. (4) Kleine Fenster (1,0 × 0,8 m) erfüllen Uw ≤ 1,3 nur mit 3-fach-Verglasung, das Modul zeigt das korrekt.
- **Grenze:** „Sinnvoll“ heißt hier Plausibilität (Handrechnung, Größenordnungen). Ob die Eingangsdaten (Tabellenwerte, ÖKOBAUDAT-Zuordnung) fachlich stimmen, wurde nicht geprüft.

### P-24 · Kosten und Empfehlung · 22.11.2026 · Nicolai
- **Prompt (sinngemäß):** Die Kosten (Excel) müssen rein; am Ende soll der Kunde die teuerste und beste Lösung, die Preis-Leistungs-Variante und die umweltfreundlichste angezeigt bekommen.
- **KI-Ergebnis:** Excel ausgewertet (LCC, WDVS, VHF; „Tabelle1“ ist ein leeres Raster), Kostenkern `src/kosten.js` mit Daten und Fundstellen in `src/kosten-data.js`, Reiter „Empfehlung“ mit drei Karten, Diagramm Kosten gegen CO₂, Vergleichstabelle, Annahmen mit änderbaren Gewichten. Test gegen Blatt LCC (1.000 m², alle sechs Varianten exakt).
- **Entscheidungen der KI (Annahmen, vom Team zu bestätigen):** „Beste“ = höchste Qualitätsnote aus sieben gewichteten Kriterien (Noten aus dem Projektkonzept geschätzt); Premium ist nicht zwingend die teuerste Variante. „Preis-Leistung“ = Qualität je Euro LCC. Folgekosten aus Blatt LCC ohne bekannten Zeitraum. Fenster ohne Preise ausgenommen. VHF nur mit Holz-UK und Holzbekleidung bewertet.
- **Auffälligkeit:** In allen fünf Testgebäuden ist die Premium-Variante zugleich die umweltfreundlichste (vorgehängte Fassade mit Mineralwolle). Ursache sind die Annahmen (WDVS-Erneuerung nach 30 Jahren). Die Oberfläche zeigt deshalb bei Doppelsiegern die nächstbeste Alternative.
- **Fehler der KI bei der Arbeit:** Eigene Testerwartung zur 60-%-Untergrenze war falsch (greift erst unter 1 cm), korrigiert. Zwei Darstellungsfehler (Seite auf dem Handy zu breit, überlappende Diagrammbeschriftung) per Screenshot gefunden und behoben.

### P-25 · Einfacher Kundenablauf statt vieler Reiter · 22.11.2026 · Nicolai
- **Prompt (sinngemäß):** Es ist viel zu viel Information für den Kunden; er will ein Bild hochladen und auf Basis seiner Angaben wissen, was das Beste ist.
- **Entscheidung der KI:** Die vier Reiter bleiben als **Expertenansicht** (für Team und Paper), für Kunden gibt es einen geführten Ablauf in drei Schritten: Foto → ein paar Angaben → Empfehlung. Die Module werden darunter über ihre vorhandenen Eingabefelder und Ereignisse gesteuert, nichts davon wurde dupliziert (`src/kunde.js`, `src/kunde.css`).
- **Angaben des Kunden:** Baujahr, Stockwerke, Wandart in drei einfachen Worten (Mauerwerk, zweischalig, Holz/Fachwerk), optional die gemessene Hauswandbreite. Die Übersetzung in Wandkonstruktion und Wandstärke ist eine Annahme der KI (vor 1950 Vollstein, sonst Lochstein 36,5 cm; zweischalig ab 1984 mit Dämmung; Holz/Fachwerk 24 cm).
- **Ergebnis:** drei Karten mit Preis heute, Kosten mit Wartung, CO₂ und einem Satz Begründung; Genauigkeit ±15 % (KI-Schätzung) bzw. ±5 % (Breite angegeben). Sichtbarer Text im Ergebnis: etwa 160 Wörter (vorher mehrere hundert Zahlen und Tabellen).
- **Fehler der KI bei der Arbeit (per Test gefunden und behoben):** (1) Das Dateifeld wird in `app.js` sofort geleert, der neue Schritt sah keine Datei und blieb am Start hängen; Listener in die Aufnahmephase verlegt. (2) Bei Doppelsiegern zeigte die App zwei identische Karten und die Alternative war als „weniger CO₂“ bezeichnet, obwohl sie mehr CO₂ hatte; jetzt eine Karte mit zwei Titeln und die Alternative ehrlich als „Alternative mit wenig CO₂“. (3) Der einfache Testserver in `e2e.mjs` konnte keine Abfragezeichenfolge; Testfehler korrigiert.
- **Nicht geprüft:** echte Kunden, echte Handys, die echte KI-Erkennung. Die Texte (Beschreibungen der Systeme, Fragen) sind ungeprüfte Vorschläge.

### P-26 · Demo-Modus ohne API-Schlüssel · 22.11.2026 · Nicolai
- **Prompt (sinngemäß):** Einen Demo-Modus einbauen für alle, die keinen API-Schlüssel haben.
- **Entscheidung der KI:** Der bisherige Testmodus (`--mock`) liefert feste Werte für **ein bestimmtes Foto**; für andere Bilder wäre das falsch. Der Demo-Modus nutzt deshalb ein **eingebautes Beispielhaus aus Code** (Bild und exakte Umrisse stammen aus demselben Generator, 10 × 6 m Wand, Referenzrechteck als Maßstab), das keine Bildrechte berührt und ohne Server funktioniert. Die App erkennt den Modus selbst (`GET /api/status`, Fehler/404 gelten als „kein KI“).
- **Verhalten:** Ohne Schlüssel steht „Demo-Modus“, das Beispielhaus ist die Hauptaktion; eigene Fotos führen zu einer verständlichen Meldung mit Knopf zum Beispielhaus; im Ergebnis steht „Beispielrechnung … kein echtes Foto“. Mit Schlüssel bleibt alles wie bisher, das Beispielhaus ist dort ein kleiner Link.
- **Fehler der KI bei der Arbeit (per Screenshot gefunden):** Der Demo-Hinweis erbte die große Schrift der Einleitung und wurde zur Riesenpille; Reihenfolge der Knöpfe im Demo-Modus angepasst.
- **Prüfung:** `tests/kunde.mjs` jetzt mit drei Umgebungen (Attrappe, Server ohne Schlüssel, reiner Datei-Server ohne API): Demo-Ablauf bis zu den Karten, Beschriftung als Beispielrechnung, Fehlermeldung ohne Technikbegriffe, keine Konsolenfehler.
- **Nicht geprüft:** echte Geräte; ob das Beispielhaus für Kunden als Demo überzeugt.

### P-27 · Validierung U-Werte per Handrechnung · 02.12.2026 · Moritz
- **Prompt:** „Validiere meinen Teil mit den U-Werten per Handrechnung … mit Quellenangaben, die Rechnung gerne in Excel.“ (Online-U-Wert-Rechner auf Wunsch weggelassen.)
- **KI-Ergebnis:** `docs/validierung/Validierung_U-Werte.xlsx` mit Excel-Formeln: 7 Wandfälle (WDVS/VHF, alle Dämmstoffe, Holz-/Alu-UK, Baujahre 1910–1990), 4 Fensterfälle, Plausibilität des Pauschal-U-Werts über einen Schichtaufbau nach DIN 4108-4, Nachrechnung veröffentlichter Rechenbeispiele (ROCKWOOL Außenwand, sanier.de Fenster).
- **Ergebnis:** 16 von 16 Prüfungen stimmen. Rechenkern exakt (Abweichung 0). Pauschalwert 1,5 vs. Schichtaufbau 1,51. Vereinfachter Glasumfang im Tool: +0,003 W/(m²K) beim sanier.de-Fenster.

### P-28 · Einfache Ansicht und Expertenansicht für die Sanierung · 08.12.2026 · Moritz
- **Prompt (Kurzfassung):** „Wir wollen eine einfache Ansicht und eine Expertenansicht. Zuerst das Baujahr, dann weiter zur Geschosszahl (Gebäudedaten). Danach Fassade: Wandstärke in cm, dann die Möglichkeiten des Wandaufbaus übersichtlich. Danach Fensterdaten. Danach die Dämmung nach GModG: System, Dämmstoffe, Platten und Fenster. Layout wie im Branch relaxed-heisenberg.“
- **KI-Ergebnis:** Stand von `relaxed-heisenberg` in `claude/U-Werte` übernommen (Merge, nur Konflikt im Prompt-Log). Im Reiter „Sanierung“ Umschalter Einfach/Experte; einfache Ansicht als Schrittfolge mit Fortschrittsanzeige im Stil des Kundenablaufs (k-dots, Karten, große Eingaben, Kacheln mit Querschnitt-Symbolen). Ergebnisseite mit Kennzahlen, beiden Systemen, Plattendicken als Balken, Brandschutzstatus, gewähltem Fenster und PDF. Fensterwahl als neue Ausgabe `fenster.wahl`/`fenster.gewaehlt`.
- **Prüfung:** Playwright-Test `tests/sanierung-einfach.mjs` (36 Prüfungen, Desktop und Handy, Abgleich mit Rechenkern und Expertenansicht); Kundenablauf und Unit-Tests weiter grün.
- **Offen für die Gruppe:** Der app-weite Kundenablauf (Foto → Angaben → Empfehlung) fragt Baujahr, Stockwerke und Wandart einfacher ab. Ob er künftig diese Schrittfolge nutzen soll, entscheidet das Team.

### P-29 · Feinschliff einfache Ansicht · 08.12.2026 · Moritz
- **Prompt (Kurzfassung):** „Nur ein Feld für das Baujahr, unten als Hinweis die mögliche Zeitspanne; nach der Eingabe den Text mit Baualtersklasse. Bei Fassade nur ein Feld für die cm, Auswahl weglassen; in der Abbildung ist die Wandstärke die gesamte Wand. ‚U heute‘ einfach ‚U-Wert‘ nennen.“
- **KI-Ergebnis:** Baujahr- und Wandstärkefeld starten leer, „Weiter“ erst bei gültigem Wert; Hinweis „Möglich sind Baujahre von 1800 bis <aktuelles Jahr>“ bzw. „10 bis 100 cm“, ungültige Werte werden benannt. Schnellwahl entfernt. Neue Skizze: Schnitt durch die Wand an der Fensterlaibung, Maßpfeil über die ganze Wanddicke (innen bis außen, mit Putz). Kacheln zeigen „U-Wert“.
- **Prüfung:** `tests/sanierung-einfach.mjs` erweitert, 48 Prüfungen auf Desktop und Handy bestanden.

### P-30 · Ergebnis mit Wandstärke und gewähltem Fenster, Putz vernachlässigt · 08.12.2026 · Moritz
- **Prompt (Kurzfassung):** „Bei Baujahr ‚Ungefähr reicht‘ weg. Füge noch die Wandstärke hinzu und welches Fenster gewählt werden soll.“ – „Und vernachlässige den Putz!“
- **KI-Ergebnis:** „Ungefähr reicht“ entfernt. Ergebnis „Dämmung nach GModG“ mit Kennzahlen Wandstärke und gewähltes Fenster (Rahmen, Verglasung, Uw, zulässig); gewähltes Fenster auch in der Zusammenfassung der Expertenansicht, im Text zum Kopieren und im PDF (eigene Zeile, Tabellenzeile markiert). Wandstärke überall „ohne Putz“ (Fragetext, Skizze ohne Putzschichten, Expertenfeld, PDF). Rechnung unverändert: Der Bestand-U-Wert ist ein Pauschalwert, der Putz geht dort nicht gesondert ein.
- **Prüfung:** `tests/sanierung-einfach.mjs` 56 Prüfungen bestanden (u. a. Kennzahlen, PDF-Inhalt, kein „mit Putz“).

### P-31 · Name des Tools · 08.12.2026 · Moritz
- **Prompt:** „Das ganze Tool soll heißen: Fassadensanierungstool für Wohngebäude 1950–1970er Jahre.“
- **KI-Ergebnis:** Name „Fassadensanierungstool für Wohngebäude der 1950er- bis 1970er-Jahre“ im Browsertitel, in der Kopfzeile (Titel + Untertitel), in der PDF-Fußzeile und in der README.

### P-32 · Expertenansicht als Schrittfolge · 08.12.2026 · Moritz
- **Prompt:** „Die Expertenansicht soll auch so wie die einfache Ansicht aufgebaut werden bei den Auswahlmöglichkeiten. Einfach immer einzelne Schritte zu jedem Abschnitt, durch die man sich durchklicken muss.“
- **KI-Ergebnis:** Expertenansicht mit Fortschrittsleiste und fünf Schritten (Gebäudedaten, Fassade, Fensterdaten, Dämmung nach GModG, Zusammenfassung). Auswahl wie in der einfachen Ansicht: Wandaufbau-Kacheln mit Querschnitt und U-Wert, Geschoss-Zähler, Fenster-Kacheln, Schalter für Gebäudeklasse und Unterkonstruktion; zusätzlich alle Detailfelder und Tabellen. Alle Feld-IDs blieben gleich, Rechnung und Schnittstellen unverändert. „Alle Details“ aus der einfachen Ansicht springt in Schritt 4.
- **Tests:** `tests/sanierung-einfach.mjs` um die Expertenschritte erweitert (84 Prüfungen). `tests/szenarien-ui.mjs` (Gruppe) an die Schrittfolge angepasst; lokal mit Dateiserver geprüft: 160 von 161 Abgleichen gleich, einzige Meldung ist der fehlende `/api/status` des Dateiservers (mit `server.mjs` nicht vorhanden).

### P-33 · Wandstärke als Pflichtangabe im einfachen Kundenablauf · 08.12.2026 · Moritz
- **Prompt:** „In der einfachen Ansicht soll noch die Wandstärke angegeben werden müssen.“
- **KI-Ergebnis:** Im app-weiten Kundenablauf (Foto → Angaben → Empfehlung, `src/kunde.js`) neues Pflichtfeld „Wandstärke (ohne Putz)“, 10–100 cm; „Empfehlung anzeigen“ erst mit gültiger Angabe, Fehlermeldung bei unmöglichem Wert. Die Rechnung nutzt jetzt die eingegebene Wandstärke statt des festen Werts je Wandart (36,5 / 36 / 24 cm); im Ergebnistext genannt. „Ungefähr reicht“ beim Baujahr durch den möglichen Zeitraum ersetzt.
- **Tests:** `tests/kunde.mjs` (Gruppe) füllt die Wandstärke jetzt aus und prüft Sperre und Fehlermeldung; lokal per Browser geprüft (Desktop und Handy, Beispielhaus ohne Server).
- **Hinweis:** Kundenablauf stammt von Nicolai; Änderung mit ihm abstimmen.

### P-34 · Mehrere Außenwände · 12.12.2026 · Moritz
- **Prompt:** „Du musst meine Branch erweitern. Von dem Gebäude müssen alle Außenwände rein, das heißt es gibt mehrere Fotos und Fenster. Erweitere meinen U-Wert-Rechner auf mehrere Außenwände. Jede ist individuell einstellbar und die Werte werden auch anhand der Aufmaße der Wände und Fenster weiter übergeben an die anderen. Am Ende soll eine übersichtliche Zusammenfassung der einzelnen Außenwände und deren Fenster erfolgen. Liste jedes Fenster auch mit seiner Größe auf.“ – „Die anderen müssen das auch noch anpassen. Das Tool muss einfach mehrere Außenwände betrachten.“
- **KI-Ergebnis:** Neues Rechenmodul `src/gebaeude.js` (je Wand Bestand, 6 Dämmvarianten, Fenster-Uw; Summen und flächengewichtete Mittel). Oberfläche: Wandreiter in der Expertenansicht, Fensterliste je Wand (jedes Fenster Breite × Höhe, editierbar), einfache Ansicht mit Schritt „Außenwände“ und je Wand Wandstärke → Wandaufbau → Fläche/Fenster, Ergebnis mit Karte je Wand und Fensterliste. Foto-Aufmaß wird einer Zielwand zugeordnet. PDF mit Wandtabelle, Plattendicke je Wand und Fensterliste je Wand. Schnittstelle abwärtskompatibel, neu `waende[]` und `varianten[].proWand[]`.
- **Tests:** `tests/gebaeude.test.js` (neu), `tests/pdf.test.js` (Mehrwand-Bericht), `tests/sanierung-einfach.mjs` (130 Prüfungen, zwei Wände, Desktop und Handy); Gruppentest `szenarien-ui` lokal mit Dateiserver unverändert grün.
- **Hinweis:** Aufmaß, Kosten/LCC, LCA und Kundenablauf sollten auf Werte je Wand umgestellt werden (`docs/schnittstelle-sanierung.md`, Abschnitt 4).

### P-35 · LCA-Ergebnisansicht, Schnittstelle und Wandschnitt · 08.12.2026 · Iris
- **Prompt (Kurzfassung):** Vier Ergebnisansichten (Übersicht, opake Fassade, Fenster, Gesamtfassade); globaler Zeitraumfilter 30 | 50 Jahre; kontextabhängige Filter; standardmäßig nur Standardvarianten, auf Wunsch alle, ungewöhnliche Kombinationen markiert; vollständige Ergebnistabelle; Ergebnisse auch für die gesamte Fassade, in der Konfiguration Wand und Fenster zusammengerechnet; schmalere, realistischere Wandaufbau-Bilder. Dazu Entwurfsbilder (Mockup) und ein Foto eines Wandmodells als Vorlage.
- **KI-Ergebnis:** `src/lca-ui.js` neu aufgebaut: globale Steuerung Zeitraum (30 | 50 a) und Bezug (je m² | gesamte Fläche); Ansichten Übersicht (Kennzahlen, Diagramme Wand/Fenster, Ring Wand/Fenster für Konfiguration A), opake Fassade (Filter Varianten, System, Dämmstoff, Dämmdicke), Fenster (Filter Varianten, Rahmen, Verglasung), Gesamtfassade (Konfiguration A/B mit Wand + Fenster, Summen 30/50 a, je m² Fassade, gestapelter Vergleich). Wandschnitt als gestufte Axonometrie mit nummerierter Schichtliste (statt breitem Horizontalschnitt). Vollständige Ergebnistabelle aller 24 Varianten mit Aufteilung A1–A3 / B4 / C3+C4, als CSV herunterladbar. `EINSTUFUNG` in `src/lca-data.js` und `Lca.einstufung()`; Schnittstelle `docs/schnittstelle-lca.md`.
- **Entscheidungen der KI (vom Team zu prüfen):** Einstufung Standard / weitere / ungewöhnlich ist ein fachlicher Vorschlag: ungewöhnlich = EPS in VHF, Holzfaser mit Alu-UK; „weitere“ = Silikatputz (Proxy-Datensatz), gemischte UK/Bekleidung, 2-fach-Verglasung. Die Einstufung ändert keine Zahl.
- **Fehler der KI bei der Arbeit (im Browser gefunden und behoben):** (1) Die Tabellenzeile „Summe Fassade“ erbte über den gleichen Klassennamen das Layout des Summenblocks; Klasse umbenannt. (2) Mauerwerk-Muster der Bestandswand wurde nicht angezeigt (Muster-ID passte nicht zum Schlüssel). (3) Diagrammschrift in der Zweispalten-Übersicht zu klein; Diagrammbreite angepasst.
- **Prüfung:** `npm test`, `tests/szenarien.test.js` (596 Prüfungen), neuer Test der Einstufung in `tests/lca.test.js`. Im Browser mit dem Demo-Haus: alle vier Ansichten, Filter, Markierung ◇, Summen Wand + Fenster gegen Tabelle nachgerechnet (WDVS MW 50 a: 29,7 kg/m² × 223,1 m² = 6.618 kg; + Fenster 3.181 kg = 9.799 kg), PDF wird erzeugt, Handy-Breite ohne seitliches Scrollen, keine Konsolenfehler. Die Playwright-Browsertests (`tests/*.mjs`) konnten lokal nicht laufen (Playwright nicht installiert).

### P-36 · Aufbau-Konfigurator, Merkmale, Flächen aus dem Aufmaß · 08.12.2026 · Iris
- **Prompt (Kurzfassung):** Gesamtfassade durch einen Aufbau-Konfigurator ersetzen; Vor- und Nachteile einklappbar und neutral als Merkmale formulieren; Frage, warum bei Wand und Fenster „Annahme“ steht, da die Flächen aus dem Aufmaß und die Dicken aus der Sanierung kommen sollen; Reiter opake Fassade und Fenster entfallen, da in der Übersicht enthalten; im Konfigurator zuerst die üblichste WDVS- und VHF-Ausführung mit Hinweis und Internetrecherche.
- **KI-Ergebnis:** Zwei Ansichten statt vier: Übersicht (Filter für Wand und Fenster direkt über den Diagrammen, Dämmdicken-Tabelle aufklappbar) und Aufbau-Konfigurator. „Vorteile/Nachteile“ ersetzt durch einklappbares „Merkmale und Hinweise“ (Merkmale je Bauteil neutral gelistet; Hinweise: Brandschutz, Uw, ungewöhnliche Kombination, CO₂-Vergleich, Austausch). Voreinstellung aus `UEBLICH` in `src/lca-data.js`: A = WDVS EPS + mineralischer Putz, B = VHF Mineralwolle + Alu-UK + Metallbekleidung, Fenster jeweils PVC 3-fach; Hinweis „üblichste Ausführung“ mit Belegen, bei Änderung Link zum Zurücksetzen; Systemwechsel lädt die übliche Ausführung des neuen Systems. Hinweis „Noch kein Aufmaß“, solange die Flächen Annahmen sind. PDF: „Merkmale“ und „Hinweise“ statt Vor-/Nachteile.
- **Recherche (Größenordnungen, unterschiedliche Jahre):** EPS rund 66–80 % der WDVS (Wiss. Dienste Bundestag WD 8-006-22; BBSR-Auswertung nach Fachverband WDVS); Kunststofffenster rund 54 % (VFF-Prognose 2022); Mineralwolle Regeldämmstoff der VHF (FVHF); Alu-UK mehrheitlich (Herstellerangabe Isover, Baunetz Wissen). Für VHF-Bekleidungen keine Marktzahl gefunden; üblich sind Faserzement/Keramik, im Modell nicht enthalten → Aluminiumblech als nichtbrennbare Bekleidung (vom Team zu prüfen).
- **Ursache „Annahme“:** kein Rechenfehler. Das LCA-Modul übernimmt die Flächen, sobald das Aufmaß das Ereignis `flaechen` sendet; vorher nimmt das Modul Sanierung seine Beispielwerte (250 m² Fassade, 16 Fenster 1,20 × 1,40 m → 223,1 m² Wand netto). In der Expertenansicht lädt der Knopf „Demo“ nur das Bild; Flächen entstehen erst nach dem Vermessen (oder über „Beispielhaus ansehen“ in der einfachen Ansicht).
- **Fehler der KI (Korrektur zu P-35):** Die dort genannten 223,1 m² „Demo-Haus“ waren in Wahrheit die Annahme des Moduls Sanierung, nicht das Aufmaß. Die Rechnung selbst stimmt; nur die Herkunft der Flächen war falsch beschrieben.
- **Prüfung:** `npm test`; neuer Test in `tests/lca.test.js` (übliche Ausführung ist Standardvariante mit Belegen). Im Browser: ohne Aufmaß Warnhinweis und „Annahme“; nach simuliertem Aufmaß (620 m² Wand, 54 Fenster 1,35 × 1,40 m wie Testgebäude A) „aus Aufmaß“ und kein Hinweis; Ändern/Zurücksetzen/Systemwechsel; Merkmale ein-/ausklappbar; PDF wird erzeugt; Handybreite ohne seitliches Scrollen.

### P-37 · CO₂-Kurzübersicht in der einfachen Ansicht · 09.12.2026 · Iris
- **Prompt (Kurzfassung):** Nach Abstimmung im Team kurze Emissionsübersicht in der einfachen Ansicht: je eine WDVS- und eine VHF-Variante mit CO₂-Ergebnis, Flächen aus dem Aufmaß (KI-Aufmaß vorrangig); die bisherigen Funktionen bleiben in der Expertenansicht.
- **KI-Ergebnis:** Neuer Block „CO₂-Bilanz Ihrer Fassade“ im Ergebnis der einfachen Ansicht (`src/kunde.js`, `src/kunde.css`), gerechnet über `window.LcaUI.kurzuebersicht()` mit der üblichen WDVS- und VHF-Ausführung (`UEBLICH`): Tonnen CO₂ für Wand + Fenster der ganzen Fassade, Balken Wand/Fenster, Fazit in einem Satz, Umschalter 30/50 Jahre, Brandschutzauflage. Flächen: Aufmaß hat Vorrang; sonst ausdrücklicher Hinweis „Beispielwerte“.
- **Offener Widerspruch (vom Team zu entscheiden):** Die Empfehlungskarten (Modul Kosten) rechnen VHF mit Holz-UK und Holzbekleidung und nur die Wand; die Kurzübersicht nutzt die übliche VHF mit Alu-UK und Alu-Bekleidung und Wand + Fenster. Beim Beispielhaus zeigen die Karten VHF Mineralwolle 0,9 t, die Kurzübersicht VHF 6,1 t (50 a).
- **Prüfung:** `npm test`; im Browser mit dem Beispielhaus (Quelle „aufmass“, 51,3 m² Wand, 4 Fenster), Umschalter 30/50 a, Handybreite ohne seitliches Scrollen, keine Konsolenfehler.

### P-38 · Kundenansicht WDVS gegen ökologische VHF, Konfigurator zuerst · 09.12.2026 · Iris
- **Prompt (Kurzfassung):** Haus-Symbol und Zeitleiste nicht umsetzen, Balken beibehalten; in der Kundenansicht VHF in Holzbauweise wie im Kostenmodul (Holz-UK, Holzfaser, Holzbekleidung) statt Aluminium, also klassisches WDVS gegen nachhaltige VHF; Kernaussage, dass Bekleidung und Unterkonstruktion das CO₂ stärker bestimmen als das System, in den Konfigurator; Konfigurator vor der Übersicht; Frage, ob der Putzaustausch beim WDVS berücksichtigt ist.
- **KI-Ergebnis:** `KUNDE` in `src/lca-data.js` (WDVS EPS + mineralischer Putz „Wirtschaftlicher Standard“; VHF Holzfaser + Holz-UK + Holzbekleidung „Ökologische Alternative“; Fenster PVC 3-fach). `kurzuebersicht()` rechnet mit Plattendicke wie das Modul Kosten; Beispielhaus: Wand VHF 1,1 t in Karte und Kurzübersicht gleich. Konfigurator ist erster Reiter, mit der Kernaussage; Beispiel vorsichtig formuliert, weil die Holz-VHF nach 30 Jahren nur knapp unter dem WDVS liegt (23,4 gegen 25,1 kg/m² bei Startdicken).
- **Prüfung der Aussagen zu WDVS/VHF:** Putz-Erneuerung (B4) nach 45 a mit Herstellung neu + Entsorgung alt ist enthalten; Anstriche (B2), Abbruchaufwand und Gerüst nicht. Rückbaubarkeit, Feuchteschutz und Recycling (Modul D) sind nicht Teil des GWP-Werts. Eignung für QNG/DGNB lässt sich aus der Rechnung nicht ableiten.
- **Fehler der KI:** Beim Prüfen im Browser die Seite neu geladen, während die Nutzerin darin klickte; ihr Stand ging verloren.
- **Prüfung:** `npm test` mit neuem Test der Gegenüberstellung; Browser: Beispielhaus, Werte gleich wie Karten, Expertenansicht mit Konfigurator zuerst, keine Konsolenfehler.

### P-39 · Weniger Text, Vorlagen, Standardaufbauten als Bilder · 09.12.2026 · Iris
- **Prompt (Kurzfassung):** Ampel weglassen. Sätze entfernen (Erläuterung unter dem Kunden-CO₂-Block, Kernaussage und Flächenhinweis im Konfigurator, Fensterrahmen-Kennwerte und Holz-Alu-Hinweis, „Die Fenster machen … %“). Konfiguration A/B als Vorlage „übliches System“ darstellen, Belege nur auf Wunsch. „Übersicht“ umbenennen, zuerst die Diagramme; Kennzahl-Kacheln (niedrigstes GWP) weglassen, stattdessen kompakte Bilder der Standardaufbauten (3 WDVS, 3 VHF) und der Fenster (Holz, Holz-Alu, PVC). Emissionen grün markieren, Einheit „kg CO₂-Äq.“ ausschreiben.
- **KI-Ergebnis:** Reiter „Aufbau-Konfigurator“ und „Variantenvergleich“. Vorlage als einklappbare Zeile („Vorlage · Übliches WDVS-System“; Text, Hinweis „Ausgangspunkt, keine Empfehlung“ und Belege aufklappbar), nach Änderung „Eigene Konfiguration“ mit Link zum Laden der Vorlage. Emissionen grün mit Bezeichnung „Emissionen“, Tabellen mit Einheit im Kopf. Neuer Fensterschnitt (`fensterSchnitt`) im Stil des Wandschnitts; Wandschnitt mit kompakter Variante für die Galerie. Dämmdicken in Bildern und Beschriftung aus dem Modul Sanierung (U ≤ 0,24).
- **Fehler der KI:** Beim Testen erneut die Seite der Nutzerin neu geladen; danach in einem eigenen Browser-Tab geprüft.
- **Prüfung:** `npm test`; Browser (eigener Tab) mit Beispielhaus: Reiter, Vorlage, grüne Emissionen, 6 Wand- und 3 Fensterbilder, entfernte Sätze nicht mehr vorhanden, Handybreite ohne seitliches Scrollen, keine Konsolenfehler.

### P-40 · Fassaden-Konfigurator mit Einzelansicht, Vorschau im Variantenvergleich, Einzel-PDF · 09.12.2026 · Iris
- **Prompt (Kurzfassung):** Reiter umbenennen in „Fassaden-Konfigurator“ und „Aufbau-Varianten Übersicht“; Vorlage als „Beispiel WDVS-System (Wärmedämmverbundsystem)“ bzw. „Beispiel VHF-System“. Zuerst nur eine Konfiguration zeigen, Knopf „Variantenvergleich“ für die zweite; Ringdiagramm je Konfiguration; grüne Felder und Bilder im Vergleich auf gleicher Höhe. In der Übersicht beim Überfahren/Anklicken eines Balkens das Aufbau-Bild rechts zeigen (Wand und Fenster), erstes Bild voreingestellt, Diagrammtitel deutlicher. Gesamtfassade-Block und Satz „Textvorschlag – fachlich prüfen …“ entfernen; Ergebnistabelle und Annahmen in die Übersicht. Einfache Ansicht: Bilder von Wand und Fenster, Ring und grünes Emissionsfeld. PDF wahlweise nur für eine Konfiguration.
- **KI-Ergebnis:** Umsetzung wie gewünscht; Vergleich über CSS-Subgrid zeilengleich; Vorschau auch per Tastatur bedienbar. Einzel-PDF mit Emissionstabelle, Ergebnis je Schicht (A1–A3, B4, C3+C4) für Wand und Fenster und nur den verwendeten Datensätzen. Im Einzelmodus kein Hinweis „x % weniger als B“ mehr.
- **Prüfung:** `npm test`; Browser im eigenen Tab (Beispielhaus): Reiter, Einzel- und Vergleichsansicht (grüne Felder und Bilder bei gleicher Höhe gemessen), Vorschau, einfache Ansicht, Handybreite, Einzel-PDF (2 Seiten), keine Konsolenfehler.

### P-41 · Zwei Vorlagen, Tabellen im Konfigurator, unzulässige Varianten, Bilder im PDF · 10.12.2026 · Iris
- **Prompt (Kurzfassung):** Bilder und Diagramme (Ring, Emissionsfeld, Wandaufbau, Fenster) auch ins PDF; PDF-Knopf ans Ende. Schalter „je m²“ nur in der Übersicht (im Konfigurator wirkungslos). Ergebnistabelle sowie Annahmen und Datensätze auch im Fassaden-Konfigurator, für eine oder zwei Konfigurationen. Nicht zulässige Optionen erkennbar machen (rot oder ausblenden mit Hinweis). Zwei Vorlagen: WDVS (EPS) und VHF in Holzbauweise (Holzfaser, Holz-UK, Holzbekleidung). Merkmale beider Systeme auch in der einfachen Ansicht. Frage: Was bedeutet „kg CO₂-Äq. für 58,0 m² Fassade · 104,2 je m²“?
- **KI-Ergebnis:** `VORLAGEN` in lca-data.js, Vorlagenwahl je Karte. Konfigurator mit Ergebnis je Schicht und gefilterten Datensätzen. Diagramme blenden unzulässige Varianten aus und nennen sie rot; Auswahllisten markieren nur das Feld, das die Ursache ist; Ergebnistabelle rot. PDF-Bilder: SVG der Oberfläche → JPEG (Canvas), Einbettung über `MiniPDF.image` (DCTDecode); PDF-Zeichen „−“ jetzt als „-“.
- **Hinweis:** Im Beispielhaus der Expertenansicht (GK 4–5) ist die VHF-Vorlage in Holzbauweise brandschutztechnisch nicht zulässig (brennbare Dämmung); sie wird rot markiert, bleibt aber Vorlage.
- **Prüfung:** `npm test` (neu: Vorlagen, JPEG-Einbettung); Browser im eigenen Tab: Vorlagen, rote Markierung, ausgeblendete Varianten, Tabellen je Ansicht, PDF mit Bildern (3 Seiten), einfache Ansicht mit Merkmalen, keine Konsolenfehler.

### P-42 · Emissionsfeld, Aussagen zum Vergleich, Text der VHF-Vorlage · 10.12.2026 · Iris
- **Prompt (Kurzfassung):** Formulierung des PDF auch in der App, „je m² Fassade“ in eigener Zeile. Unter „Vergleich der Emissionen“ 3–4 Sätze zum Vergleich (Beispiel der Nutzerin: Budget → A; Werterhalt, Nachhaltigkeit, Fördermittel KfW/QNG, Raumklima → B). In der VHF-Vorlage statt Marktanteil erwähnen, dass es die nachhaltigste Lösung ist.
- **KI-Ergebnis:** Grünes Feld: „kg CO₂-Äq. für die ganze Fassade (58,0 m²)“ und darunter „= 42,9 kg CO₂-Äq. je m² Fassade“. Vergleichssätze werden aus den Zahlen erzeugt: Ergebnis mit Prozent und Differenz, Anteil Wand/Fenster am Unterschied, größter Einzelposten je Konfiguration, dann Zulässigkeit oder Vergleich mit dem anderen Zeitraum. Kosten-, Förder- (KfW/QNG) und Raumklima-Aussagen bewusst nicht übernommen, da die LCA sie nicht rechnet. VHF-Vorlage: „Nachhaltigste Ausführung der VHF: alle Wandschichten aus nachwachsenden Rohstoffen …“ mit dem Zusatz, dass rechnerisch (nur GWP) VHF Mineralwolle/Holz-UK knapp darunter liegt.
- **Prüfung:** `npm test`; Browser im eigenen Tab (Beispielhaus, Vergleich), keine Konsolenfehler.

### P-43 · Branches übernommen, Aufmaß/Kosten/Kundenablauf auf mehrere Außenwände · 15.12.2026 · Nicolai
- **Prompt (Kurzfassung):** „Die Branches sind jetzt alle geupdatet, kannst du bitte in meinen Branch die anderen übertragen, aber inhaltlich nicht ändern, nur in meinen Branch überführen und an mein Design anpassen.“ – danach: „Mehrere Außenwände ist richtig, also auch bei dir anpassen, und den LCC-Reiter bitte so übernehmen, wie Rebecca das gemacht hat.“
- **KI-Ergebnis:** `claude/U-Werte`, `LCA-Berechnung` und `LCC-Berechnung` mit ihrem neuesten Stand gemergt; Konflikte nur additiv (Prompt-Log beider übernommen, README, Testkette, CSS). LCC-Reiter unverändert. Eigene Module auf mehrere Außenwände: Aufmaß mit eigenem Foto, Markierungen und Maßstab je Wand (Wechsel über die Zielwand des Moduls Sanierung, Ereignis `flaechen` mit `wand`); Kosten/Empfehlung rechnen Investition und GWP je Wand mit deren Dämmdicke; Kundenablauf mit Liste der Außenwände und „+ Weitere Außenwand fotografieren“, Wandart und Wandstärke gelten dort für alle Wände.
- **Fehler der KI:** Beim ersten Durchlauf hätte ein Wechsel der Zielwand das Foto der vorigen Wand stehen lassen und deren Flächen der neuen Wand zugeordnet; deshalb Aufmaß je Wand. Eine Testdatei wurde vom E2E-Test als Bildschirmfoto überschrieben (Testaufruf, nicht App).
- **Prüfung:** `npm test` (neu: zwei Wände in `kosten.test.js`, Handrechnung), neuer Browsertest `tests/waende.mjs` (44 Prüfungen, Desktop und Handy), alle übrigen Browsertests grün.
- **Offen für die Gruppe:** LCC-Reiter (Barwert nach ISO 15686-5) und Empfehlungskarten (Excel-Folgekosten, Qualitätsnote) rechnen Folgekosten unterschiedlich und können eine andere „wirtschaftlichste“ Variante nennen. Fenster sind in Kosten und LCC weiterhin nicht enthalten.

### P-44 · Empfehlungen entfernt, Kosten wie im Modul LCC · 15.12.2026 · Nicolai
- **Prompt:** „Die Empfehlungen können doch raus, oder nicht?“ – „Ja, genau, wie gesagt alles so machen von der Logik, wie es bei den anderen in den Branches ist.“
- **KI-Ergebnis:** Reiter „Empfehlung“ (`src/kosten-ui.js`) und die drei Empfehlungskarten (beste Qualität, Preis-Leistung, umweltfreundlichste) entfernt. Kundenergebnis jetzt aus den Modulen der anderen, deren Code unverändert: Kosten über die Jahre aus `LccUI.ergebnis()` (Rebecca; Karte „Am günstigsten über 50 Jahre“ und Vergleichsliste aller zulässigen Varianten, Ersparnis gegenüber ohne Dämmung, Amortisation) und die CO₂-Bilanz aus dem Modul LCA (Iris). `src/kosten.js`, `tests/kosten.test.js` und `docs/schnittstelle-kosten.md` auf den Stand des Branches `LCC-Berechnung` zurückgesetzt; `src/kosten.js` und `src/kosten-data.js` bleiben, weil das LCC daraus die Investition holt.
- **Vorher verworfen:** Ein erster Versuch, die Empfehlungskarten auf die LCC-Werte umzustellen, wurde auf Wunsch nicht übernommen („genau so wie im Branch bei Rebecca“).
- **Prüfung:** `npm test`; Browsertests angepasst (`kunde.mjs`: Karte = günstigste Variante des Moduls LCC, Preis = LCC gesamt, Liste vollständig, kein Reiter Empfehlung; `waende.mjs`: LCC über beide Wände; `szenarien-ui.mjs` und `integration.mjs`: Reiter LCC statt Empfehlung).


### P-45 · Zurück im Kundenablauf, Baujahr wie im Modul Sanierung · 15.12.2026 · Nicolai
- **Ziel:** In der einfachen Ansicht zurückgehen können; Baujahr-Eingabe passend zum Toolnamen (1950er- bis 1970er-Jahre).
- **Prompt (Kurzfassung):** „und man kann in der einfachen ansicht nicht zurück klicken“ · „das macht dann aber keinen sinn oder nd Baujahre von 1800 bis 2030 sind eingebbar“
- **KI-Ergebnis:** Knopf „Zurück“ im Schritt Angaben, erledigte Fortschrittspunkte anklickbar, Zurück-/Vorwärts-Taste von Browser und Handy wechselt zwischen Foto, Angaben und Ergebnis (Angaben bleiben erhalten). Baujahr wie bei Moritz (`sanierung-einfach.js`): 1800 bis aktuelles Jahr, Hinweis „Das Tool ist auf Bestand von 1950 bis 1970 ausgelegt, rechnet aber auch andere Baujahre.“
- **Fehler der KI:** Erster Entwurf drückte am Handy den Knopf „Ergebnis anzeigen“ aus dem Bild (große Knöpfe sind dort auf volle Breite gestellt), und die Scroll-Wiederherstellung des Browsers kollidierte mit dem Hochscrollen. Beides durch den erweiterten Test `tests/kunde.mjs` gefunden und behoben.
- **Prüfung:** `tests/kunde.mjs` (66 Prüfungen inkl. Zurück/Vorwärts und Baujahr), `waende.mjs`, `integration.mjs`, `szenarien-ui.mjs`, `sanierung-einfach.mjs`, `e2e.mjs`, `npm test`.
- **Betroffene Dateien:** `index.html`, `src/kunde.js`, `src/kunde.css`, `tests/kunde.mjs`.

### P-46 · Einfache Ansicht fragt über die Abfrage des Moduls Sanierung · 15.12.2026 · Nicolai
- **Ziel:** Jede Angabe nur einmal abfragen. Baujahr, Geschosse, Wandaufbau und Wandstärke standen im eigenen Kundenformular und zusätzlich in Moritz' Schritt-für-Schritt-Abfrage.
- **Prompt (Kurzfassung):** „man gibt das jahr doch bei sanierung ein wieso sollte man es dann bei mir eingeben?“ → „Moritz Abfrage einbauen“
- **KI-Ergebnis:** Eigenes Formular entfernt. Einfache Ansicht: Foto (Aufmaß, optional Breite) → Abfrage `#sanEinfach` aus `sanierung-einfach.js` unverändert (das Element wird in der einfachen Ansicht in den Kundenablauf gehängt und beim Wechsel zur Expertenansicht in den Reiter Sanierung zurückgelegt) → Ergebnis (LCC, CO₂). Zusätzlich in der Navigationsleiste der Abfrage: „Zurück zum Foto“ (erste Frage) und „Kosten und CO₂ anzeigen“ (nach „Dämmung nach GModG“). „Mit Foto aufmessen“ öffnet in der einfachen Ansicht die Fotoauswahl für diese Wand, „Alle Details (Experte)“ wechselt in die Expertenansicht.
- **Fehler der KI:** Zuerst sollte die einfache Ansicht die Werte aus der Expertenansicht nur zurückkopieren; vom Nutzer verworfen (Doppelung bleibt). Beim Foto aus der Abfrage feuerte keine Änderung, wenn dieselbe Datei erneut gewählt wurde; Dateifeld wird jetzt vorher geleert.
- **Auswirkung:** Standardwerte kommen jetzt aus dem Modul Sanierung (z. B. 4 statt 3 Geschosse), dadurch kann sich die günstigste Variante ändern (Brandschutz nach Gebäudeklasse).
- **Prüfung:** `tests/kunde.mjs` (74 Prüfungen), `tests/waende.mjs` (52, inkl. Foto aus der Abfrage für eine Wand ohne Foto), `sanierung-einfach.mjs` (Moritz, unverändert grün), `integration.mjs`, `szenarien-ui.mjs`, `e2e.mjs`, `npm test`.
- **Betroffene Dateien:** `index.html`, `src/kunde.js`, `src/kunde.css`, `tests/kunde.mjs`, `tests/waende.mjs`, README, `docs/anleitung-team.md`, `docs/schnittstelle-aufmass.md`. Nicht geändert: `src/sanierung-einfach.js`, `src/sanierung-ui.js`.

### P-47 · Expertenfunktionen als Links an passender Stelle im Kundenergebnis · 15.12.2026 · Nicolai
- **Ziel:** Alles, was die Expertenansichten der Module über die einfache Ansicht hinaus können, soll auch von der einfachen Ansicht aus erreichbar sein.
- **Prompt (Kurzfassung):** „ja dann hau die sachen noch rein“ (Zins/Zeitraum/Preissteigerung, eigene Aufbauten und Fenster für die CO₂-Bilanz, Preisliste im Detail, Von-Hand-Messen, PDF und CSV, Quellen und Annahmen)
- **KI-Ergebnis:** Erst ein Kartenblock „Genauer rechnen und nachprüfen“; vom Nutzer als hässlich verworfen („das soll an die richtigen Stellen“). Jetzt schlichte Links direkt in den Abschnitten: unter den Kosten „Zins, Zeitraum und Preissteigerung ändern“, „Preisliste im Detail“ und „PDF Sanierung“; in der CO₂-Bilanz „Eigene Aufbauten und Fenster wählen“, „PDF CO₂-Bilanz“ und „CSV CO₂-Tabelle“; „Quellen und Annahmen“ in der Fußzeile; „Von Hand nachmessen“ im Foto-Schritt. Die Links springen in den passenden Reiter der Expertenansicht. Zusätzlich zeigt die einfache Ansicht in den gesperrten Feldern „Fläche und Fenster“ nach einem Aufmaß die gemessenen Werte (78,8 m², 7 Fenster) statt der Vorgaben 250 m² und 16 Fenster; die Abfrage von Moritz zeigt dort `w.fassade`, gerechnet wird aber mit `w.aufmass` (Moritz' Code unverändert, Test stellt den Fehler nach). Im Foto-Schritt ein Link „Von Hand nachmessen“. Module der anderen unverändert.
- **Fehler der KI:** Der CSV-Knopf existiert nur in der Variantenübersicht der CO₂-Bilanz und der Reiter baut sich erst beim Öffnen auf; der erste Entwurf blieb deshalb in der Expertenansicht hängen. Jetzt wird die Variantenübersicht kurz geöffnet, der Knopf ausgelöst und zurückgeschaltet; Anker in aufklappbaren Bereichen werden abgewartet.
- **Prüfung:** `tests/kunde.mjs` (108 Prüfungen), übrige Tests und `npm test`.
- **Betroffene Dateien:** `index.html`, `src/kunde.js`, `src/kunde.css`, `tests/kunde.mjs`, README, `docs/anleitung-team.md`.

### P-48 · Einstellungen und Ergebnis je Wand direkt in der einfachen Ansicht · 15.12.2026 · Nicolai
- **Ziel:** Zins, Zeitraum, Preissteigerung, Preisliste, eigene Aufbauten und Fenster müssen in der einfachen Ansicht bedient werden können, nicht nur über einen Sprung in die Expertenansicht; außerdem ein Ergebnis je Außenwand.
- **Prompt (Kurzfassung):** „das bitte noch in die einfach ansicht auch“ (Einstellungen und Ergebnisse je Wand)
- **KI-Ergebnis:** Die Reiter LCC (Rebecca) und LCA (Iris) werden unverändert in aufklappbare Bereiche des Ergebnisses gehängt („Kosten einstellen und im Detail“, „CO₂-Bilanz mit eigenen Aufbauten und Fenstern“) und beim Wechsel zur Expertenansicht zurückgesetzt. Die Links unter Kosten und CO₂-Bilanz öffnen diese Bereiche (Annahmen, Preisliste, Quellen), die Kostenkarte folgt Änderungen von Zins usw. Neu: Karten „Ihre Außenwände“ (Aufbau, Wandstärke, U-Wert, Wandfläche, Fenster, Dämmdicke der gezeigten Variante aus Moritz' Modul; bei mehreren Wänden Kosten und CO₂ anteilig nach Wandfläche, weil die Module LCC und LCA nur das ganze Gebäude rechnen). Von Hand nachmessen bleibt ein Sprung in den Reiter Aufmaß.
- **Fehler der KI:** Das Verschieben eines Reiters, während ein Eingabefeld darin den Fokus hat, löste ein Neuzeichnen mitten im Verschieben aus; jetzt wird vorher der Fokus entfernt. Eine Initialisierungsreihenfolge (Variablen vor dem ersten Aufruf) erst im Test bemerkt.
- **Prüfung:** `tests/kunde.mjs` (108 Prüfungen: Bereiche öffnen ohne Wechsel in die Expertenansicht, Zins ändert die Kostenkarte, Karte je Wand, Reiter kommen zurück), `waende.mjs`, `npm test`.
- **Betroffene Dateien:** `src/kunde.js`, `src/kunde.css`, `tests/kunde.mjs`, README, `docs/anleitung-team.md`. Nicht geändert: Module der anderen.

- **Nachtrag P-48:** Felder „Fläche und Fenster“ zeigen nach dem Aufmaß die Fassadenfläche **mit** Fenstern (Wand netto + Fenster, z. B. 58,0 m²) und gerundete Fenstermaße. Beim Beispielhaus wird das Breitenfeld durch einen Hinweis ersetzt, weil dort die Maße vorgegeben sind und eine Breitenangabe nichts bewirkte.

### P-49 · Flächen im Aufmaß-Bild nummeriert · 15.12.2026 · Nicolai
- **Ziel:** Beim Löschen erkannter Fenster erkennen, welcher Eintrag der Liste welches Fenster im Bild ist.
- **Prompt (Kurzfassung):** „wie kann ich fenster bei der erkennung rausnehmen“ · „ich erkenne aber in der ansicht nicht welches fenster 1 2 3 etc ist“
- **KI-Ergebnis:** Die Beschriftung im Bild nennt jetzt die Nummer der Liste („Fenster 3 · 3,01 m²“). Löschen weiterhin über ✕ in der Liste (Reiter Aufmaß, Expertenansicht). Zusätzlich neuer Test mit Foto Escher Straße (Ansicht Nord, rechts der Regenrinne) gegen die Ansichtspläne: Wand netto Soll ca. 65,3 m², mit Breite 9,21 m ca. 60,4 m² (−7,5 %).
- **Betroffene Dateien:** `src/app.js`.

### P-50 · Breite gilt sofort, Genauigkeitstabelle um Escher Straße ergänzt · 15.12.2026 · Nicolai
- **Prompt (Kurzfassung):** „und wie viel ist die breite?“ · „das ist mit 9,2“ · „genauigkeit eintragen in die excel“
- **KI-Ergebnis:** Die Hauswandbreite wirkt jetzt sofort beim Tippen (Bild, Flächen und die Angabe je Wand), nicht erst nach „Weiter“; im Screenshot mit 9,2 m stand noch die Schätzung ohne Breite (134,2 m²). `docs/validierung/Genauigkeit_Wandflaeche.xlsx` Zeile 2: Escher Straße 154, Ansicht Nord rechts der Regenrinne. Genauer Wert 65,3 m² (aus dem Plan, ca. ±3 %), KI ohne Breite 134,2 m² (+105,5 %), mit Breite 9,2 m (Simulation mit von Hand markierten Flächen) 60,4 m² (−7,5 %). Der Lauf mit der echten Erkennung und Breite steht noch aus.
- **Fehler der KI:** Breite aus dem Plan abgelesen, Lage der Regenrinne dabei geschätzt.
- **Prüfung:** `tests/kunde.mjs` (111 Prüfungen), `waende.mjs`.
- **Betroffene Dateien:** `src/kunde.js`, `tests/kunde.mjs`, `docs/validierung/Genauigkeit_Wandflaeche.xlsx`.

### P-51 · Bauplan hochladen statt Foto · 15.12.2026 · Nicolai
- **Ziel:** Genauere Maße: Der Kunde lädt seinen Bauplan (PDF oder Bild der Ansichten) hoch, das Tool liest die Maße daraus.
- **Prompt (Kurzfassung):** „kann man das mit einem Verfahren genauer machen und könnte man noch einen Button machen, wo der Kunde einfach Baupläne hochlädt und das Tool sich daraus die Maße holt?“
- **KI-Ergebnis:** Startseite: Link „Oder: Bauplan hochladen“. Neuer Server-Endpunkt `POST /api/plan` (Zugangscode, Stundenlimit wie `/api/detect`) liest je Ansicht Länge, Höhe bis Traufe, Giebelhöhe, Fenster und Türen (strukturierte Ausgabe, wie im Plan bemaßt). Neuer Schritt „Maße aus Ihrem Bauplan“: Ansichten abwählen, Länge und Höhe korrigieren, Wandfläche netto wird live berechnet. Jede gewählte Ansicht wird eine Außenwand (Event `flaechen`, Quelle Aufmaß), danach normal Angaben → Ergebnis. Ohne Schlüssel liefert der Demo-Modus fest hinterlegte Beispielwerte (Escher Straße), gekennzeichnet als Attrappe.
- **Grenze:** Das Lesen echter Pläne konnte ohne API-Schlüssel nicht getestet werden, nur der Demo-Pfad und die Oberfläche. Pläne ohne Maßzahlen liefern geschätzte Maße („Maße teils geschätzt“).
- **Prüfung:** `tests/plan.mjs`, `tests/kunde.mjs` (111), `npm test`, Integration.
- **Betroffene Dateien:** `server.mjs`, `index.html`, `src/kunde.js`, `src/kunde.css`, `tests/plan.mjs`. Nicht geändert: Module der anderen.
