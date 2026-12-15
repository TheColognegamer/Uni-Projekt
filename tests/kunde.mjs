// Einfacher Kundenablauf im Browser: Foto -> Angaben (Abfrage Modul Sanierung) -> Ergebnis LCC/CO₂ (Attrappe), Fehlerfall ohne Erkennung, Umschalter zur Expertenansicht.
// Aufruf: node tests/kunde.mjs foto.png [bildordner]
import { createRequire } from 'module'; import { spawn } from 'node:child_process'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const photo = process.argv[2], shots = process.argv[3];
const start = async (port, env) => { const p = spawn('node', ['server.mjs'], { env: { ...process.env, PORT: String(port), ANTHROPIC_API_KEY: '', ...env }, stdio: 'pipe' }); await new Promise((r) => p.stdout.on('data', (d) => /App:/.test(d) && r())); return p; };
const srv = await start(8210, { MOCK: '1' }), srv2 = await start(8211, { MOCK: '0' });
const b = await chromium.launch(); const probs = []; let n = 0; const ok = (c, t) => { n++; if (!c) probs.push(t); };
const sichtbar = (pg, sel) => pg.locator(sel).first().isVisible();
// Angaben = Abfrage des Moduls Sanierung (Moritz) bis „Dämmung nach GModG“, dann „Kosten und CO₂ anzeigen“
const swSchritt = (pg) => pg.evaluate(() => { const e = [...document.querySelectorAll('#kunde #sanEinfach .sw-step')].find((x) => !x.hidden); return e ? e.dataset.step : null; });
async function abfrage(pg, { baujahr = '1956', dicke = '36.5' } = {}) {
  await pg.waitForSelector('#kunde > .k-step[data-step=angaben]:not([hidden]) #sanEinfach .sw-step:not([hidden])');
  for (let k = 0; k < 40; k++) {
    const st = await swSchritt(pg);
    if (st === 'ergebnis') break;
    if (st === 'baujahr') await pg.fill('#wBaujahr', baujahr);
    if (st === 'dicke') await pg.fill('#wDicke', dicke);
    await pg.click('#wWeiter'); await pg.waitForTimeout(60);
  }
  await pg.click('#kZumErgebnis'); await pg.waitForSelector('#kunde > .k-step[data-step=ergebnis]:not([hidden])');
}
async function lauf(name, viewport, mobil) {
  const ctx = await b.newContext({ viewport, deviceScaleFactor: 1.5, isMobile: mobil, hasTouch: mobil }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await pg.goto('http://localhost:8210/'); await pg.waitForTimeout(500);
  // Start: einfach, keine Expertenelemente
  ok(await sichtbar(pg, '.k-step[data-step=start]'), `${name}: Startschritt nicht sichtbar`);
  ok(!(await sichtbar(pg, '.topbar .tabs')) && !(await sichtbar(pg, '#tabAufmass')), `${name}: Expertenelemente sichtbar`);
  if (shots) await pg.screenshot({ path: `${shots}/kunde-${name}-1-start.png` });
  // Foto prüfen (Aufmaß) -> Angaben (Abfrage Modul Sanierung) -> Ergebnis
  await pg.setInputFiles('#snap', photo);
  await pg.waitForSelector('.k-step[data-step=foto]:not([hidden])', { timeout: 15000 });
  ok(await pg.$eval('#kPreview', (c) => c.width > 100), `${name}: Vorschau leer`);
  ok(!(await sichtbar(pg, '#kBreitePflicht')) && !(await pg.isDisabled('#kWeiter')), `${name}: Breite fälschlich Pflicht`);
  ok(!(await pg.$('#kBaujahr')) && !(await pg.$('#kDicke')), `${name}: eigene Abfrage von Baujahr/Wandstärke noch vorhanden (doppelt zum Modul Sanierung)`);
  if (shots) await pg.screenshot({ path: `${shots}/kunde-${name}-2-foto.png` });
  await pg.click('#kWeiter');
  await pg.waitForSelector('#kunde > .k-step[data-step=angaben]:not([hidden]) #sanEinfach .sw-step[data-step=baujahr]:not([hidden])');
  ok(await sichtbar(pg, '#kZumFoto') && !(await sichtbar(pg, '#kZumErgebnis')), `${name}: Knöpfe der Abfrage falsch (Zurück zum Foto / Kosten)`);
  // Baujahr: Logik des Moduls Sanierung (Pflicht, Hinweis außerhalb 1950–1970)
  ok(await pg.isDisabled('#wWeiter'), `${name}: Weiter ohne Baujahr möglich`);
  await pg.fill('#wBaujahr', '1985'); ok(/1950 bis 1970/.test(await pg.textContent('#wKlasse')), `${name}: Hinweis Baujahr außerhalb 1950–1970 fehlt`);
  if (shots) await pg.screenshot({ path: `${shots}/kunde-${name}-3-angaben.png` });
  // Aufmaß trifft ein, während „Fläche und Fenster“ offen ist: Felder zeigen die gemessenen Werte, nicht die alten Vorgaben
  await pg.fill('#wBaujahr', '1956');
  for (let k = 0; k < 20 && (await swSchritt(pg)) !== 'flaeche'; k++) { if ((await swSchritt(pg)) === 'dicke') await pg.fill('#wDicke', '36.5'); await pg.click('#wWeiter'); await pg.waitForTimeout(60); }
  // Neues Aufmaß (78,8 m², 7 Fenster) trifft ein, danach wieder das ursprüngliche; die Felder müssen jeweils die gemessenen Werte zeigen
  const aufm = (a) => pg.evaluate((d) => window.dispatchEvent(new CustomEvent('flaechen', { detail: { aWand: d.aWand, wand: 0, fenster: d.fenster } })), a);
  const alt = await pg.evaluate(() => { const a = window.SanierungUI.waende()[0].aufmass; return { aWand: a.aWand, fenster: a.fenster.map((f) => ({ ...f })) }; });
  await aufm({ aWand: 78.8, fenster: Array.from({ length: 7 }, () => ({ b: 1.7, h: 1.2 })) }); await pg.waitForTimeout(150);
  ok((await pg.inputValue('#wFassade')) === String(Math.round((78.8 + 7 * 1.7 * 1.2) * 10) / 10) && (await pg.inputValue('#wAnz')) === '7', `${name}: Felder zeigen nach dem Aufmaß nicht die gemessenen Werte (${await pg.inputValue('#wFassade')} / ${await pg.inputValue('#wAnz')})`);
  await aufm(alt); await pg.waitForTimeout(150);
  ok((await pg.inputValue('#wFassade')) === String(Math.round((alt.aWand + alt.fenster.reduce((a, f) => a + f.b * f.h, 0)) * 10) / 10) && (await pg.inputValue('#wAnz')) === String(alt.fenster.length), `${name}: Felder zeigen nach dem zweiten Aufmaß nicht die gemessenen Werte`);
  await abfrage(pg);
  ok(!(await pg.isVisible('#tabSanierung')), `${name}: Reiter Sanierung in der einfachen Ansicht sichtbar`);
  const cards = await pg.$$eval('.k-card', (e) => e.map((x) => ({ t: x.querySelector('h3').textContent, l: [...x.querySelectorAll('.k-label')].map((y) => y.textContent).join(' + '), p: x.querySelector('.k-preis').textContent })));
  ok(cards.length === 1 && /^ca\. [\d.]+ €$/.test(cards[0].p), `${name}: eine Karte (günstigste über die Jahre) mit Preis erwartet, bekommen ${JSON.stringify(cards)}`);
  // Kosten wie im Reiter LCC (Rebecca): günstigste zulässige Variante und Liste aller zulässigen Varianten
  const lcc = await pg.evaluate(() => { const r = window.LccUI.ergebnis(), z = r.varianten.filter((v) => v.zulaessig && v.erfuellt).sort((a, b) => a.m2.summe - b.m2.summe); return { id: z[0].id, sys: z[0].system, gesamt: z[0].gesamt.summe, n: z.length, guenstigste: r.guenstigste && r.guenstigste.id }; });
  ok(lcc.id === lcc.guenstigste, `${name}: Karte ist nicht die günstigste Variante des Moduls LCC (${lcc.id} / ${lcc.guenstigste})`);
  ok(cards[0].p === 'ca. ' + (Math.round(lcc.gesamt / 100) * 100).toLocaleString('de-DE') + ' €', `${name}: Preis der Karte ≠ LCC gesamt (${cards[0].p} / ${lcc.gesamt})`);
  ok((await pg.$$eval('.k-lcc-liste li', (l) => l.length)) === lcc.n, `${name}: Vergleichsliste nicht vollständig`);
  ok(!(await pg.$('#tabEmpfehlung')), `${name}: Reiter Empfehlung noch vorhanden`);
  const woerter = (await pg.$eval('.kunde', (e) => e.innerText)).split(/\s+/).filter(Boolean).length;
  console.log(`${name}: Ergebnis ${cards.map((c) => c.l + ': ' + c.t + ' ' + c.p).join(' | ')}; sichtbare Wörter im Ergebnis: ${woerter}`);
  ok(woerter < 480, `${name}: zu viel Text im Ergebnis (${woerter} Wörter)`);
  ok((await pg.textContent('.k-kopf p')).includes('Baujahr 1956'), `${name}: Ergebnis nennt das Baujahr aus der Abfrage nicht`);
  await pg.waitForTimeout(900); if (shots) await pg.screenshot({ path: `${shots}/kunde-${name}-4-ergebnis.png`, fullPage: true });
  // Genauer rechnen und nachprüfen: führt in die Reiter der Expertenansicht, Berichte laden ohne Wechsel
  ok((await pg.$$eval('[data-mehr]', (e) => e.length)) === 4 && (await pg.$$eval('[data-datei]', (e) => e.length)) === 3, `${name}: Links zu den Expertenreitern oder Berichten unvollständig`);
  const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 8000 }).catch(() => null), pg.click('[data-datei="2"]')]);
  ok(dl && /\.csv$/i.test(dl.suggestedFilename()), `${name}: CSV-Download aus der einfachen Ansicht fehlgeschlagen (${dl && dl.suggestedFilename()})`);
  ok(!(await sichtbar(pg, '.topbar .tabs')), `${name}: Download hat in die Expertenansicht gewechselt`);
  const ziele = [['0', 'tabLcc', 'kEinLcc', '#lccAnnahmen'], ['1', 'tabLca', 'kEinLca', null], ['2', 'tabLcc', 'kEinLcc', null], ['4', 'tabLcc', 'kEinLcc', '#lccAnnahmen']];
  for (const [i, tab, ein, det] of ziele) {
    await pg.click(`[data-mehr="${i}"]`); await pg.waitForTimeout(400);
    ok(await sichtbar(pg, `#${ein} #${tab}`) && !(await sichtbar(pg, '.topbar .tabs')), `${name}: Punkt ${i}: ${tab} nicht in der einfachen Ansicht eingebettet`);
    if (det) ok(await pg.$eval(det, (d) => d.open), `${name}: Punkt ${i}: ${det} nicht aufgeklappt`);
  }
  // Zins in der eingebetteten Kostenansicht ändern: Karte mit dem Preis folgt
  const preisVor = await pg.textContent('.k-card .k-preis');
  await pg.fill('#kEinLcc [data-p=zins]', '9'); await pg.keyboard.press('Tab'); await pg.waitForTimeout(500);
  ok((await pg.textContent('.k-card .k-preis')) !== preisVor, `${name}: Zins in der eingebetteten Kostenansicht ändert die Karte nicht (${preisVor})`);
  ok((await pg.$$eval('.k-wand', (e) => e.length)) >= 1 && /Dämmdicke \d+ cm/.test(await pg.textContent('.k-wand')), `${name}: Karte je Außenwand mit Dämmdicke fehlt`);
  await pg.click('#modeBtn'); await pg.waitForTimeout(250);
  ok(await sichtbar(pg, '.topbar .tabs') && !(await pg.$('#kEinLcc #tabLcc')), `${name}: Reiter kommen in der Expertenansicht nicht zurück`);
  await pg.click('#modeBtn'); await pg.waitForTimeout(250);
  ok(await pg.waitForSelector('.k-step[data-step=ergebnis]:not([hidden])', { timeout: 5000 }).then(() => true, () => false), `${name}: Rückschalten zeigt das Ergebnis nicht mehr`);
  // Breite angeben ändert die Rechnung und die Genauigkeitsangabe
  const preis1 = cards[0].p;
  await pg.click('.k-dots li[data-n="1"]'); const liste1 = await pg.textContent('#kWaendeListe'); await pg.fill('#kBreite', '12'); await pg.waitForTimeout(200);
  ok((await pg.textContent('#kWaendeListe')) !== liste1, `${name}: Breite wirkt nicht sofort auf die Angabe je Wand (${liste1})`);
  await pg.click('#kWeiter');
  ok((await swSchritt(pg)) === 'ergebnis', `${name}: Angaben nach dem Foto nicht erhalten`);
  await pg.click('#kZumErgebnis'); await pg.waitForSelector('.k-step[data-step=ergebnis]:not([hidden])');
  const preis2 = await pg.$eval('.k-card .k-preis', (e) => e.textContent);
  ok(preis2 !== preis1, `${name}: Breite hat keinen Einfluss (${preis1} / ${preis2})`);
  ok(/±5 %/.test(await pg.$eval('.k-fuss', (e) => e.textContent)), `${name}: Genauigkeitsangabe für gemessene Breite fehlt`);
  // Zurück: Zurück-Taste des Browsers/Handys, Fortschrittspunkte und Knopf „Zurück“; Angaben bleiben erhalten
  const sicht = (st) => pg.waitForSelector(`.k-step[data-step=${st}]:not([hidden])`, { timeout: 5000 }).then(() => true, () => false);
  await pg.goBack(); ok(await sicht('angaben') && (await swSchritt(pg)) === 'ergebnis', `${name}: Zurück-Taste führt nicht zu den Angaben`);
  await pg.goBack(); ok(await sicht('foto') && (await pg.inputValue('#kBreite')) === '12', `${name}: zweimal Zurück führt nicht zum Foto (oder Breite verloren)`);
  await pg.goForward(); await pg.goForward(); ok(await sicht('ergebnis') && (await pg.$eval('.k-card .k-preis', (e) => e.textContent)) === preis2, `${name}: Vorwärts-Taste zeigt das Ergebnis nicht wieder`);
  await pg.click('#kAendern'); ok(await sicht('angaben'), `${name}: „Angaben ändern“ führt nicht zur Abfrage`);
  await pg.click('#wErgebnis [data-geh=baujahr]'); ok((await swSchritt(pg)) === 'baujahr' && (await pg.inputValue('#wBaujahr')) === '1956', `${name}: Abfrage verliert das Baujahr`);
  await pg.click('#kZumFoto'); ok(await sicht('foto'), `${name}: „Zurück zum Foto“ führt nicht zum Foto`);
  await pg.click('#kZurueck'); ok(await sicht('start'), `${name}: Knopf Zurück führt nicht zum Start`);
  await pg.goForward(); ok(await sicht('foto') && await pg.$eval('#kPreview', (c) => c.width > 100), `${name}: nach Zurück fehlt das Foto`);
  await pg.click('#kWeiter'); await abfrage(pg); ok(await sicht('ergebnis'), `${name}: nach Zurück kein Ergebnis`);
  // Expertenansicht und zurück: Abfrage wandert in den Reiter Sanierung und wieder zurück, Werte bleiben gleich
  await pg.click('#kAendern'); await sicht('angaben');
  await pg.click('#modeBtn'); await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => !!document.querySelector('#tabSanierung #sanEinfach') && document.getElementById('sBaujahr').value === '1956'), `${name}: Abfrage nicht im Reiter Sanierung oder Baujahr dort anders`);
  await pg.click('#modeBtn'); await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => !!document.querySelector('#kAngaben #sanEinfach')) && (await swSchritt(pg)) !== null, `${name}: Abfrage nach dem Rückschalten nicht wieder eingehängt`);
  // Gleiche Zahlen in einfacher und Expertenansicht: CO₂-Kurzübersicht = Konfigurator im LCA-Reiter (Standardeinstellungen), Kosten = LCC-Reiter
  await pg.click('#modeBtn'); await pg.click('.tabs [data-tab=tabLca]'); await pg.waitForTimeout(400);
  const gl = await pg.evaluate(() => { const e = window.LcaUI.ergebnis(), k = window.LcaUI.kurzuebersicht(); const r = (x) => [Math.round(x.r[30].summe), Math.round(x.r[50].summe)];
    return { modus: e.dickeModus, a: r(e.a), b: r(e.b), ka: r(k.varianten[0]), kb: r(k.varianten[1]), na: e.a.name, nb: e.b.name, kna: k.varianten[0].name, knb: k.varianten[1].name }; });
  ok(gl.na === gl.kna && gl.nb === gl.knb, `${name}: Aufbau im LCA-Reiter ≠ Aufbau der Kurzübersicht (${gl.na} / ${gl.kna})`);
  ok(JSON.stringify(gl.a) === JSON.stringify(gl.ka) && JSON.stringify(gl.b) === JSON.stringify(gl.kb), `${name}: CO₂ im LCA-Reiter ≠ CO₂ in der einfachen Ansicht (${JSON.stringify(gl)})`);
  await pg.click('.tabs [data-tab=tabAufmass]'); await pg.click('#modeBtn'); await pg.waitForTimeout(200);
  // Umschalter Expertenansicht
  await pg.click('#modeBtn'); await pg.waitForTimeout(200);
  ok((await sichtbar(pg, '.topbar .tabs')) && (await sichtbar(pg, '#tabAufmass')) && !(await sichtbar(pg, '#kunde')), `${name}: Expertenansicht nicht sichtbar`);
  await pg.click('#modeBtn'); await pg.waitForTimeout(200);
  ok(await sichtbar(pg, '#kunde') && !(await sichtbar(pg, '.topbar .tabs')), `${name}: Rückschalten fehlgeschlagen`);
  ok(!errs.length, `${name}: Konsolenfehler ${errs.join(' | ')}`);
  await ctx.close();
}
await lauf('desktop', { width: 1280, height: 860 }, false);
await lauf('handy', { width: 390, height: 844 }, true);
// Demo-Modus: Server ohne Schlüssel (kein MOCK) -> Beispielhaus statt Fehler; eigene Fotos werden verständlich abgelehnt
{ const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('http://localhost:8211/'); await pg.waitForSelector('#kDemoHinweis:not([hidden])', { timeout: 5000 });
  ok(await pg.$eval('#kBeispiel', (e) => e.classList.contains('btn-primary')), 'Demo: Beispielhaus nicht als Hauptaktion');
  await pg.waitForTimeout(900); if (shots) await pg.screenshot({ path: `${shots}/kunde-demo-start.png` });
  await pg.click('#kBeispiel'); await pg.waitForSelector('.k-step[data-step=foto]:not([hidden])', { timeout: 8000 });
  ok(/Beispielhaus/.test(await pg.textContent('#kMock')) && await sichtbar(pg, '#kMock'), 'Demo: Kennzeichnung Beispielhaus fehlt');
  ok(!(await sichtbar(pg, '#kBreite')) && await sichtbar(pg, '#kBreiteDemo'), 'Demo: Breitenfeld beim Beispielhaus sollte durch Hinweis ersetzt sein');
  await pg.click('#kWeiter'); await abfrage(pg);
  const dk = await pg.$$eval('.k-card', (e) => e.length), dtext = await pg.$eval('.kunde', (e) => e.innerText);
  ok(dk === 1 && (await pg.$$eval('.k-lcc-liste li', (e) => e.length)) >= 2 && /Beispielrechnung/.test(dtext) && /5[01] m²/.test(dtext), `Demo-Ergebnis unvollständig (Karten ${dk}, Text: ${dtext.slice(0, 160)})`);
  await pg.waitForTimeout(900); if (shots) await pg.screenshot({ path: `${shots}/kunde-demo-ergebnis.png`, fullPage: true });
  await pg.click('#kNeu'); await pg.setInputFiles('#snap', photo); await pg.waitForSelector('.k-step[data-step=fehler]:not([hidden])', { timeout: 15000 });
  const text = await pg.textContent('#kFehlerText'); ok(/Schlüssel/.test(text) && !/ANTHROPIC|npm|503/.test(text), `Demo: Fehlertext ungeeignet für Kunden: ${text}`);
  ok(await sichtbar(pg, '#kFehlerBeispiel'), 'Demo: Beispielhaus-Knopf im Fehlerfall fehlt');
  await pg.click('#kFehlerBeispiel'); await pg.waitForSelector('.k-step[data-step=foto]:not([hidden])', { timeout: 8000 });
  ok(!errs.length, 'Demo: Konsolenfehler ' + errs.join(' | ')); await ctx.close(); }
// Ganz ohne Server (nur statische Dateien, z. B. python -m http.server): Demo läuft trotzdem
{ const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const stat = http.createServer((q, r) => { const u = q.url.split('?')[0], f = path.join(process.cwd(), u === '/' ? 'index.html' : u);
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); }).listen(8213);
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('http://localhost:8213/'); await pg.waitForSelector('#kDemoHinweis:not([hidden])', { timeout: 5000 });
  await pg.click('#kBeispiel'); await pg.waitForSelector('.k-step[data-step=foto]:not([hidden])', { timeout: 8000 });
  await pg.click('#kWeiter'); await abfrage(pg);
  ok((await pg.$$eval('.k-card', (e) => e.length)) === 1 && (await pg.$$eval('.k-lcc-liste li', (e) => e.length)) >= 2, 'Ohne Server: Demo liefert kein Kostenergebnis');
  ok(!errs.length, 'Ohne Server: Konsolenfehler ' + errs.join(' | ')); await ctx.close(); stat.close(); }
await b.close(); srv.kill(); srv2.kill();
console.log(`\n${n} Prüfungen, ${probs.length} Abweichungen`); if (probs.length) { console.log(probs.join('\n')); process.exit(1); }
console.log('Kundenablauf OK');
