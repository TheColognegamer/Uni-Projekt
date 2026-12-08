// Einfache Ansicht „Sanierung“ im Browser: Gebäudedaten → Fassade → Fensterdaten → Dämmung nach GModG,
// Abgleich mit der Expertenansicht und dem Rechenkern. Aufruf: node tests/sanierung-einfach.mjs [bildordner]
import { createRequire } from 'module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const B = require('../src/bauphysik.js');
const shots = process.argv[2];
// kleiner Dateiserver (ohne KI-Server und ohne npm install)
const TYP = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };
const srv = http.createServer((q, a) => {
  const f = path.join(process.cwd(), decodeURIComponent(q.url.split(/[?#]/)[0]) === '/' ? 'index.html' : decodeURIComponent(q.url.split(/[?#]/)[0]));
  fs.readFile(f, (e, d) => { if (e) { a.writeHead(404); a.end(); } else { a.writeHead(200, { 'Content-Type': TYP[path.extname(f)] || 'application/octet-stream' }); a.end(d); } });
}).listen(8212);
const b = await chromium.launch(); const probs = []; let n = 0; const ok = (c, t) => { n++; if (!c) probs.push(t); };

async function lauf(name, viewport) {
  const pg = await (await b.newContext({ viewport, deviceScaleFactor: 1.5 })).newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('http://localhost:8212/#sanierung'); await pg.waitForTimeout(600);
  const schritt = () => pg.evaluate(() => window.SanierungEinfach.zustand().schritt);
  const shot = (s) => shots && pg.screenshot({ path: `${shots}/sanierung-${name}-${s}.png`, fullPage: true });
  ok(await pg.isVisible('#sanEinfach') && !(await pg.isVisible('#sanExperte')), `${name}: einfache Ansicht nicht aktiv`);
  ok(await schritt() === 'baujahr', `${name}: Start nicht beim Baujahr`);
  // 1 Gebäudedaten: leeres Feld, Hinweis auf den Zeitraum, Weiter erst mit gültigem Jahr
  ok(await pg.inputValue('#wBaujahr') === '' && await pg.isDisabled('#wWeiter'), `${name}: Baujahr nicht leer oder Weiter aktiv`);
  ok(/Möglich sind Baujahre von 1800 bis \d{4}/.test(await pg.innerText('#wKlasse')), `${name}: Hinweis Zeitraum fehlt`);
  ok(await pg.locator('#sanEinfach .sw-chips').count() === 0, `${name}: Schnellwahl noch vorhanden`);
  await shot('1-baujahr');
  await pg.fill('#wBaujahr', '1700'); ok(await pg.isDisabled('#wWeiter') && /nicht möglich/.test(await pg.innerText('#wKlasse')), `${name}: 1700 nicht abgewiesen`);
  await pg.fill('#wBaujahr', '1955'); ok(/1949–1957/.test(await pg.innerText('#wKlasse')), `${name}: Baualtersklasse fehlt`);
  await pg.click('#wWeiter'); ok(await schritt() === 'geschosse', `${name}: Geschosse nicht erreicht`);
  for (let i = 0; i < 2; i++) await pg.click('[data-sg="-1"]'); // 4 -> 2 Geschosse
  ok(/1–3/.test(await pg.innerText('#wGk')), `${name}: Gebäudeklasse 1–3 bei 2 Geschossen erwartet`);
  await shot('2-geschosse'); await pg.click('#wWeiter'); await shot('3a-dicke');
  // 2 Fassade
  ok(await pg.inputValue('#wDicke') === '' && await pg.isDisabled('#wWeiter') && /10 bis 100 cm/.test(await pg.innerText('#wDickeInfo')), `${name}: Wandstärke nicht leer oder Hinweis fehlt`);
  await pg.fill('#wDicke', '5');
  ok(await schritt() === 'dicke' && await pg.isDisabled('#wWeiter') && /nicht möglich/.test(await pg.innerText('#wDickeInfo')), `${name}: ungültige Wandstärke nicht abgefangen`);
  await pg.fill('#wDicke', '38'); await pg.click('#wWeiter');
  ok(await schritt() === 'aufbau', `${name}: Wandaufbau nicht erreicht`);
  ok(await pg.locator('.sw-wand').count() === Object.keys(B.WANDKONSTRUKTIONEN).length, `${name}: nicht alle Wandarten`);
  ok(/U-Wert 1,50/.test(await pg.innerText('label.sw-wand:has(input[value=vollstein])')) && !/U heute/.test(await pg.innerText('#wAufbau')), `${name}: Beschriftung „U-Wert“ fehlt`);
  await pg.click('label.sw-wand:has(input[value=vollstein])'); await shot('3-aufbau'); await pg.click('#wWeiter');
  // 3 Fensterdaten
  await pg.click('label.sw-kachel:has(input[value=holz])'); await pg.click('label.sw-kachel:has(input[value=zweifach])');
  ok(/1,26/.test(await pg.innerText('#wFensterWert')), `${name}: Uw Holz 2-fach 1,26 erwartet`);
  await shot('4-fenster'); await pg.click('#wWeiter');
  // 4 Ergebnis gegen Rechenkern
  ok(await schritt() === 'ergebnis', `${name}: Ergebnis nicht erreicht`);
  const r = await pg.evaluate(() => window.SanierungUI.ergebnis());
  const w = B.bestandswand(1955, 'vollstein', 0.38), e = B.daemmdicke(w, 'wdvs', 'eps', { gk: 'gk13' });
  const eps = r.varianten.find((x) => x.system === 'wdvs' && x.daemmstoff === 'eps');
  ok(r.wand.u === 1.5 && Math.abs(eps.d - e.d) < 1e-9 && Math.abs(eps.uNeu - e.uNeu) < 1e-9, `${name}: Ergebnis passt nicht zum Rechenkern`);
  ok(r.varianten.every((x) => x.brandschutz.zulaessig), `${name}: bei GK 1–3 alle Varianten zulässig erwartet`);
  ok(r.fenster.wahl.rahmen === 'holz' && r.fenster.wahl.verglasung === 'zweifach', `${name}: Fensterwahl nicht übernommen`);
  const txt = await pg.innerText('#wErgebnis');
  ok(/14 cm/.test(txt) && /Ihre Wahl: Holz, 2-fach/.test(txt), `${name}: Plattendicke oder Fensterwahl fehlt im Ergebnis`);
  const kpis = await pg.innerText('#wErgebnis .sw-kpis');
  ok(/Wandstärke\s*38 cm/.test(kpis) && /Gewähltes Fenster\s*Holz, 2-fach/.test(kpis), `${name}: Kennzahlen Wandstärke/Fenster fehlen (${kpis.replace(/\s+/g, ' ')})`);
  ok(!/mit Putz|inkl. Putz/.test(await pg.innerText('.sw-step[data-step=dicke]', { timeout: 1000 }).catch(() => '')), `${name}: Putz noch erwähnt`);
  ok(!/Ungefähr reicht/.test(await pg.innerText('.sw-step[data-step=baujahr]')), `${name}: „Ungefähr reicht“ noch da`);
  const pdf = Buffer.from(await pg.evaluate(() => Array.from(window.PdfBericht.erzeugen(window.SanierungUI.ergebnis())))).toString('latin1');
  ok(pdf.includes('\\(gew\xe4hlt\\)') && pdf.includes('Gew\xe4hltes Fenster: Holz'), `${name}: gewähltes Fenster fehlt im PDF`);
  await pg.click('[data-uk=alu]'); ok((await pg.evaluate(() => window.SanierungUI.ergebnis().unterkonstruktion_vhf)) === 'alu', `${name}: Unterkonstruktion nicht umgeschaltet`);
  await shot('5-ergebnis');
  // Expertenansicht: gleiche Werte, ein Schritt pro Abschnitt
  await pg.click('#wDetails');
  const xs = () => pg.evaluate(() => window.SanierungEinfach.zustand().xSchritt);
  ok(await pg.isVisible('#sanExperte') && await xs() === 4 && await pg.isVisible('#sVarianten'), `${name}: „Alle Details“ öffnet nicht Schritt 4 der Expertenansicht`);
  ok(await pg.inputValue('#sBaujahr') === '1955' && await pg.inputValue('#sDicke') === '38', `${name}: Expertenansicht nicht synchron`);
  ok(await pg.locator('#fRes tr.gewaehlt').count() === 1, `${name}: gewähltes Fenster in der Expertenansicht nicht markiert`);
  ok(await pg.isVisible('#xUk button.active[data-uk=alu]'), `${name}: Unterkonstruktion im Schalter nicht aktiv`);
  await pg.click('#xDots li[data-n="1"]'); ok(await xs() === 1 && await pg.isVisible('#sBaujahr') && !(await pg.isVisible('#sDicke')), `${name}: Schritt 1 zeigt nicht nur Gebäudedaten`);
  await shot('6-experte-1');
  await pg.click('[data-xg="1"]'); ok(await pg.inputValue('#sGeschosse') === '3', `${name}: Geschoss-Zähler ändert nichts`);
  await pg.click('#xGk [data-gk=gk45]'); ok((await pg.evaluate(() => window.SanierungUI.ergebnis().gebaeude.gebaeudeklasse)) === 'gk45', `${name}: Gebäudeklasse manuell nicht übernommen`);
  await pg.click('#xGk [data-gk=auto]');
  await pg.click('#xWeiter'); ok(await xs() === 2 && await pg.locator('#xAufbau .sw-wand').count() === Object.keys(B.WANDKONSTRUKTIONEN).length, `${name}: Wandaufbau-Kacheln fehlen in Schritt 2`);
  ok(await pg.isChecked('#xAufbau input[value=vollstein]'), `${name}: gewählte Wandart nicht markiert`);
  await pg.click('#xAufbau label.sw-wand:has(input[value=lochstein])');
  ok((await pg.evaluate(() => window.SanierungUI.ergebnis().wand.konstruktion)) === 'lochstein', `${name}: Wandaufbau aus Kachel nicht übernommen`);
  await shot('7-experte-2');
  await pg.click('#xWeiter'); ok(await xs() === 3 && await pg.isVisible('#fRes'), `${name}: Fensterdaten nicht in Schritt 3`);
  await pg.click('#fRes tr:nth-child(2)');
  const wahl = await pg.evaluate(() => window.SanierungUI.ergebnis().fenster.wahl);
  ok(wahl.rahmen === 'pvc' && wahl.verglasung === 'zweifach' && await pg.isChecked('#xRahmen input[value=pvc]'), `${name}: Tabellenzeile wählt Fenster nicht (${JSON.stringify(wahl)})`);
  await pg.click('#xRahmen label.sw-kachel:has(input[value=holzalu])'); await pg.click('#xGlas label.sw-kachel:has(input[value=dreifach])');
  ok(await pg.locator('#fRes tr.gewaehlt').innerText().then((t) => /Holz-Alu/.test(t) && /3-fach/.test(t)), `${name}: Kachelwahl nicht in der Tabelle`);
  await shot('8-experte-3');
  await pg.click('#xWeiter'); await pg.click('#xWeiter');
  ok(await xs() === 5 && await pg.isVisible('#zusammenfassung .card') && !(await pg.isVisible('#xWeiter')), `${name}: Zusammenfassung nicht als letzter Schritt`);
  ok(/Holz-Alu, 3-fach/.test(await pg.innerText('#zusammenfassung')), `${name}: gewähltes Fenster fehlt in der Zusammenfassung`);
  await shot('9-experte-5');
  // zurück zur einfachen Ansicht: Werte aus der Expertenansicht übernommen
  await pg.click('#sanModus [data-modus=einfach]');
  ok((await pg.evaluate(() => window.SanierungEinfach.zustand().konstr)) === 'lochstein', `${name}: einfache Ansicht übernimmt Wandaufbau nicht`);
  ok(errs.length === 0, `${name}: Fehler ${errs.join(' | ')}`);
  console.log(`${name}: Vollstein 1955, 38 cm → EPS-WDVS ${Math.round(eps.d * 100)} cm, U ${eps.uNeu.toFixed(3)}; Fenster Holz 2-fach Uw ${r.fenster.gewaehlt.uwNeu.toFixed(2)}`);
}
try { await lauf('desktop', { width: 1300, height: 900 }); await lauf('mobil', { width: 390, height: 844 }); }
finally { await b.close(); srv.close(); }
if (probs.length) { console.error('FEHLER:\n- ' + probs.join('\n- ')); process.exit(1); }
console.log(`sanierung-einfach.mjs: alle ${n} Prüfungen bestanden.`);
