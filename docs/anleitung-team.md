# Anleitung fürs Team: App ausprobieren

Stand: 22.11.2026. Zum Anschauen und Testen, ohne etwas zu verändern.

## Worum es geht
Eine Web-App: Kunde macht ein Foto seiner Hausfassade, beantwortet ein paar Fragen und sieht für die Dämmung die **Lebenszykluskosten** (Modul LCC) und die **CO₂-Bilanz** (Modul LCA).

## Was in diesem Branch passiert ist
Alle Bausteine sind jetzt **in einem Branch** zusammengeführt: `claude/relaxed-heisenberg-93x7ty`.

| Baustein | Herkunft |
|---|---|
| **Aufmaß** (Foto, KI-Erkennung, m²) | dieser Branch |
| **Sanierung** (U-Werte, Dämmdicken, Fenster, Brandschutz, mehrere Außenwände) | Branch `claude/U-Werte` (Moritz, vorher `claude/arbeitsbereich`) |
| **LCA** (CO₂-Vergleich, Konfigurator) | Branch `LCA-Berechnung` (Iris) |
| **LCC** (Lebenszykluskosten, Reiter „LCC“) | Branch `LCC-Berechnung` |
| Preisdaten (aus der Kosten-Excel), genutzt vom LCC | dieser Branch (`src/kosten*.js`); der frühere Reiter „Empfehlung“ ist entfernt (15.12.2026) |

Letzter Abgleich: 15.12.2026, alle drei Branches mit ihrem neuesten Stand übernommen.

- Die Module Sanierung und LCA wurden **kopiert** (zusammengeführt), in den anderen Branches wurde **nichts verändert**.
- Wer in seinem Branch weiterarbeitet: Änderungen kommen **nicht automatisch** hierher. Dann in diesem Branch `git merge origin/<branchname>` ausführen (oder Bescheid sagen).
- Die Daten laufen so: Aufmaß → Sanierung → LCA und LCC. Details: `docs/schnittstelle-*.md`.

## Zwei Ansichten
- **Mehrere Außenwände:** Für jede Hausseite ein eigenes Foto. In der einfachen Ansicht unter dem Foto „+ Weitere Außenwand fotografieren“, in der Expertenansicht oben im Reiter Aufmaß die Wand wählen. In der Abfrage hat jede Wand „Mit Foto aufmessen“. Kosten und CO₂ rechnen über alle Wände.
- **Einfache Ansicht (Standard):** 1. Foto (optional Hauswandbreite), 2. Angaben: die Schritt-für-Schritt-Abfrage aus Moritz' Modul Sanierung (Baujahr, Geschosse, Außenwände, Wandstärke, Wandaufbau, Fläche, Fenster), 3. Ergebnis (Kosten über die Jahre und CO₂). Jede Angabe wird nur einmal abgefragt; Expertenansicht und einfache Ansicht zeigen dieselben Werte. Unter Kosten und CO₂-Bilanz lassen sich die Reiter LCC und LCA direkt im Ergebnis aufklappen (Zins, Zeitraum, Preisliste, eigene Aufbauten); darunter stehen Karten je Außenwand. Die Links dazu (Zins/Zeitraum/Preissteigerung, eigene Aufbauten für die CO₂-Bilanz, Preisliste im Detail, Von-Hand-Aufmaß, Quellen und Annahmen) und löst PDF-Berichte sowie die CSV-Tabelle direkt aus.
- **Expertenansicht:** oben rechts auf „Expertenansicht“ klicken (oder `?experte=1` an die Adresse hängen). Dann gibt es vier Reiter: Aufmaß, Sanierung, LCA, LCC mit allen Zahlen und Annahmen. Hier kann man alles nachprüfen.

## So starten (Mac, Windows, Linux)

**Einmal vorbereiten**
1. **Git** installieren (git-scm.com) und **Node.js** (nodejs.org, die LTS-Version, mindestens Version 20).
2. Ein Terminal öffnen (Mac: „Terminal“, Windows: „PowerShell“).

**Code holen und starten**
```bash
git clone https://github.com/TheColognegamer/Uni-Projekt.git
cd Uni-Projekt
git checkout claude/relaxed-heisenberg-93x7ty
npm install
npm start
```
Dann im Browser `http://localhost:8000` öffnen.

**Ohne API-Schlüssel: Demo-Modus.** Das ist der Normalfall für alle, die nur reinschauen wollen. Die App erkennt selbst, dass kein Schlüssel da ist, und zeigt „Demo-Modus“. Mit **„Beispielhaus ansehen“** läuft der ganze Ablauf durch: Angaben machen, Ergebnis ansehen, Expertenansicht öffnen. Das Beispielhaus ist ein eingebautes Musterbild mit fest vorgegebenen Flächen, keine echte Erkennung. Auch **„Bauplan hochladen“** (Startseite) zeigt ohne Schlüssel nur feste Beispielwerte; mit Schlüssel liest `/api/plan` die Maße der Ansichten aus PDF oder Bild. Eigene Fotos lassen sich ohne Schlüssel nicht automatisch auswerten, die App erklärt das verständlich. Man kann sie in der Expertenansicht von Hand vermessen.

Der Demo-Modus braucht nicht einmal den Server: `python3 -m http.server 8000` im Projektordner reicht auch zum Anschauen.

**Mit echter KI-Erkennung (optional, nur wenn ihr eigene Fotos auswerten wollt)**
1. Einen API-Schlüssel auf console.anthropic.com erstellen (kostet wenige Cent pro Foto).
2. Im Projektordner eine Datei `.env` anlegen mit dieser einen Zeile (Schlüssel einsetzen, keine Anführungszeichen, keine Leerzeichen). Windows: ohne `.txt`-Endung speichern, im Editor „Alle Dateien“ wählen:
   ```
   ANTHROPIC_API_KEY=sk-ant-...
   ```
3. `npm start` (neu starten). Im Terminal steht dann `API-Key: gesetzt`, und eigene Fotos werden automatisch ausgewertet.

Der Schlüssel gehört nur in die `.env` auf dem eigenen Rechner. Nie weitergeben, nie ins Repo committen (die Datei ist schon ausgeschlossen).

**Am Handy:** Handy und Rechner im selben WLAN. Im Terminal steht beim Start eine Zeile „Am Handy (gleiches WLAN): http://192.168…“. Diese Adresse im Handy-Browser öffnen.

**Aktualisieren:** `git pull`, dann Server neu starten (Strg + C, dann wieder starten) und die Seite hart neu laden.

## Was ihr anschauen und prüfen könnt
1. Einfache Ansicht mit Handy oder Rechner durchspielen: Ist es verständlich? Fehlt eine Frage, ist etwas zu viel?
2. Expertenansicht, Reiter **Sanierung**: Stimmen U-Werte und Dämmdicken für ein Beispielhaus, das ihr kennt?
3. Reiter **LCA**: Passen die CO₂-Werte zu eurer Excel?
4. Reiter **LCC**: Passen Zins, Preissteigerung und Nutzungsdauern?

## Bekannte Lücken (bitte ergänzen oder entscheiden)
- **Fensterpreise** fehlen in der Kosten-Excel, Kosten und LCC gelten nur für die Wand.
- **Zeitraum der Folgekosten** steht in der Excel nicht.
- **Holz oder Aluminium bei Unterkonstruktion und Bekleidung:** nur ein Preis (Faserzement) vorhanden.
- **Brandschutz** prüft nur den Dämmstoff, nicht die Bekleidung (Holz in Gebäudeklasse 4–5 wäre kritisch).
- **Nutzungsdauern** nach BBSR-Tabelle (Stand 13.03.2026, seit 07.12.2026 hier): WDVS ≥ 50 Jahre, nur Putz (45 a) und Verglasung (30 a) werden im 50-Jahre-Vergleich ersetzt. Holzbekleidung ≥ 50 a gilt nur nach Fachregel FR01 (sonst 30 a). Das Ergebnis hängt weiter an diesen Annahmen.

## Tests (optional)
```bash
npm test
```
Das prüft Geometrie, Bauphysik, PDF, LCA und Kosten. Die Browser-Tests (`node tests/kunde.mjs <foto.png>` usw.) brauchen zusätzlich Playwright und sind für die Entwicklung gedacht.

## Bei Problemen
| Meldung | Lösung |
|---|---|
| `npm: command not found` | Node.js installieren, Terminal neu öffnen |
| `address already in use` | Alten Server mit Strg + C beenden oder Mac/Linux `PORT=8001 npm run start:mock`, Windows PowerShell `$env:PORT=8001; npm run start:mock` |
| Altes Design sichtbar | Seite hart neu laden (Cmd/Strg + Umschalt + R), Server neu gestartet? |
| `git pull` meldet Konflikte | Nichts überschreiben, Bescheid sagen |
