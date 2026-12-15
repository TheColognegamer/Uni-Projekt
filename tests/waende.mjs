// Mehrere Außenwände im Browser (Attrappe): je Wand ein Foto im Kundenablauf, Aufmaß je Wand getrennt,
// Kosten (Modul LCC) über alle Wände, Wechsel der Zielwand in der Expertenansicht lädt das Foto dieser Wand.
// Aufruf: node tests/waende.mjs foto.png [bildordner]
import { createRequire } from 'module'; import { spawn } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');
const photo = process.argv[2], shots = process.argv[3];
if (!photo) { console.error('Aufruf: node tests/waende.mjs foto.png [bildordner]'); process.exit(2); }
const srv = spawn('node', ['server.mjs'], { env: { ...process.env, PORT: '8230', MOCK: '1', ANTHROPIC_API_KEY: '' }, stdio: 'pipe' });
await new Promise((r) => srv.stdout.on('data', (d) => /App:/.test(d) && r()));
const b = await chromium.launch(); const probs = []; let n = 0; const ok = (c, t) => { n++; if (!c) probs.push(t); };
// Angaben = Abfrage des Moduls Sanierung (Moritz); je Wand Wandstärke, Aufbau, Fläche
const swSchritt = (pg) => pg.evaluate(() => { const e = [...document.querySelectorAll('#kunde #sanEinfach .sw-step')].find((x) => !x.hidden); return e ? e.dataset.step : null; });
async function abfrage(pg, { bis = 'ergebnis', dicke = '36' } = {}) {
  await pg.waitForSelector('#kunde > .k-step[data-step=angaben]:not([hidden]) #sanEinfach .sw-step:not([hidden])');
  for (let k = 0; k < 60; k++) {
    const st = await swSchritt(pg);
    if (st === bis) break;
    if (st === 'baujahr') await pg.fill('#wBaujahr', '1960');
    if (st === 'dicke') await pg.fill('#wDicke', dicke);
    await pg.click('#wWeiter'); await pg.waitForTimeout(60);
  }
  if (bis === 'ergebnis') { await pg.click('#kZumErgebnis'); await pg.waitForSelector('#kunde > .k-step[data-step=ergebnis]:not([hidden])'); }
}

async function lauf(name, viewport, mobil) {
  const ctx = await b.newContext({ viewport, isMobile: mobil, hasTouch: mobil }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => m.type() === 'error' && !/api\/status/.test(m.text()) && errs.push(m.text()));
  await pg.goto('http://localhost:8230/'); await pg.waitForTimeout(400);
  const fragen = () => pg.waitForSelector('.k-step[data-step=foto]:not([hidden])', { timeout: 15000 });
  const san = () => pg.evaluate(() => { const r = window.SanierungUI.ergebnis(); return { n: r.waende.length, q: r.waende.map((w) => w.quelle), netto: r.waende.map((w) => w.netto_m2), summe: r.bezugsflaeche_m2, quelle: r.flaechen.quelle }; });

  // Wand 1
  await pg.setInputFiles('#snap', photo); await fragen();
  ok((await pg.$$eval('#kWaendeListe li', (l) => l.length)) === 1, `${name}: Liste zeigt nicht genau eine Wand`);
  const s1 = await san(); ok(s1.n === 1 && s1.q[0] === 'aufmass', `${name}: Wand 1 nicht aus dem Aufmaß (${JSON.stringify(s1)})`);

  // Wand 2 über „aus der Galerie“, mit eigener Breite (anderer Maßstab -> andere Fläche)
  const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('#kWandGalerie')]);
  await fc.setFiles(photo); await fragen(); await pg.waitForTimeout(300);
  ok((await pg.$$eval('#kWaendeListe li', (l) => l.length)) === 2, `${name}: zweite Wand fehlt in der Liste`);
  ok((await pg.textContent('#kBreiteText')).includes('dieser'), `${name}: Breitenfeld nicht auf die Wand bezogen`);
  ok((await pg.inputValue('#kBreite')) === '', `${name}: Breite der ersten Wand in die zweite übernommen`);
  await pg.fill('#kBreite', '20');
  await pg.click('#kWeiter'); await abfrage(pg);
  const s2 = await san();
  ok(s2.n === 2 && s2.q.every((q) => q === 'aufmass') && s2.quelle === 'aufmass', `${name}: zwei Wände nicht aus dem Aufmaß (${JSON.stringify(s2)})`);
  ok(Math.abs(s2.netto[0] - s1.netto[0]) < 0.01, `${name}: Wand 1 durch das zweite Foto verändert (${s1.netto[0]} -> ${s2.netto[0]})`);
  ok(Math.abs(s2.netto[1] - s2.netto[0]) > 1, `${name}: Wand 2 hat nicht ihren eigenen Maßstab (${s2.netto})`);
  ok(Math.abs(s2.summe - (s2.netto[0] + s2.netto[1])) < 0.01, `${name}: Summe der Wände stimmt nicht`);
  const kopf = await pg.textContent('.k-kopf p');
  ok(kopf.includes('(2 Wände)'), `${name}: Ergebnis nennt die Wände nicht (${kopf})`);
  // Kosten über beide Wände: Modul LCC (Rebecca) rechnet mit der Summe der Wandflächen
  const inv = await pg.evaluate(() => { const r = window.LccUI.ergebnis(); return [r.flaeche, r.guenstigste.gesamt.summe]; });
  ok(Math.abs(inv[0] - s2.summe) < 0.01, `${name}: LCC nicht über beide Wände (${inv[0]} / ${s2.summe})`);
  // Wandstärke je Wand aus der Abfrage des Moduls Sanierung
  const dicken = await pg.evaluate(() => window.SanierungUI.waende().map((w) => w.dicke));
  ok(dicken.length === 2 && dicken.every((d) => Math.abs(d - 0.36) < 1e-9), `${name}: Wandstärke nicht je Wand übernommen (${dicken})`);
  if (shots) await pg.screenshot({ path: `${shots}/waende-${name}-ergebnis.png`, fullPage: true });

  // Foto-Schritt: Wand 1 ansehen lädt deren Foto und Maßstab (Breite leer, KI-Schätzung)
  await pg.click('.k-dots li[data-n="1"]'); await fragen(); await pg.waitForTimeout(200);
  if (shots) await pg.screenshot({ path: `${shots}/waende-${name}-fragen.png`, fullPage: true });
  await pg.click('#kWaendeListe [data-zeige="0"]'); await pg.waitForTimeout(300);
  ok((await pg.inputValue('#kBreite')) === '', `${name}: Breite von Wand 2 bei Wand 1 angezeigt`);
  ok((await pg.$eval('#kWaendeListe li.is-aktiv .k-w-nr', (e) => e.textContent)) === '1', `${name}: Wand 1 nicht markiert`);

  // Expertenansicht: Zielwand wechseln lädt das Aufmaß dieser Wand
  await pg.click('#modeBtn'); await pg.click('.tabs [data-tab=tabAufmass]'); await pg.waitForTimeout(200);
  const netto = () => pg.evaluate(() => window.AufmassUI.status().wandNetto);
  const a1 = await netto();
  await pg.selectOption('#aufmassZielWahl', { index: 1 }); await pg.waitForTimeout(300);
  const a2 = await netto();
  ok(Math.abs(a1 - s2.netto[0]) < 0.01 && Math.abs(a2 - s2.netto[1]) < 0.01, `${name}: Zielwand-Wechsel lädt nicht das Aufmaß der Wand (${a1}, ${a2} / ${s2.netto})`);
  const s3 = await san(); ok(Math.abs(s3.netto[0] - s2.netto[0]) < 0.01 && Math.abs(s3.netto[1] - s2.netto[1]) < 0.01, `${name}: Wechsel hat Flächen verändert`);
  // Neue Wand ohne Foto: leeres Aufmaß, Wand 1 bleibt unverändert
  await pg.evaluate(() => { const i = window.SanierungUI.neueWand({ name: 'Hof' }); window.SanierungUI.aufmessen(i); });
  await pg.waitForTimeout(200);
  ok(!(await pg.evaluate(() => window.AufmassUI.status().hatBild)), `${name}: neue Wand zeigt das Foto einer anderen Wand`);
  const s4 = await san(); ok(s4.n === 3 && s4.q[2] === 'annahme' && Math.abs(s4.netto[0] - s2.netto[0]) < 0.01, `${name}: neue Wand falsch übernommen (${JSON.stringify(s4)})`);
  if (shots) await pg.screenshot({ path: `${shots}/waende-${name}-experte.png`, fullPage: true });
  // Zurück zur einfachen Ansicht: neue Wand „Hof“ (ohne Foto) in der Abfrage mit „Mit Foto aufmessen“ fotografieren
  await pg.click('#modeBtn'); await fragen(); await pg.click('#kWeiter');
  await pg.evaluate(() => window.SanierungEinfach.zeige('flaeche', 2));
  ok((await swSchritt(pg)) === 'flaeche' && /geschätzt/.test(await pg.textContent('#wQuelle')), `${name}: Wand ohne Foto nicht als geschätzt in der Abfrage`);
  const [fc3] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('#wAufmessen')]);
  ok(!(await pg.isVisible('#tabAufmass')), `${name}: „Mit Foto aufmessen“ öffnet den Reiter Aufmaß in der einfachen Ansicht`);
  await fc3.setFiles(photo); await fragen();
  ok((await pg.$eval('#kWaendeListe li.is-aktiv .k-w-nr', (e) => e.textContent)) === '3', `${name}: Foto nicht der Wand „Hof“ zugeordnet`);
  await pg.click('#kWeiter'); await pg.waitForTimeout(200);
  const s5 = await san();
  ok((await swSchritt(pg)) === 'flaeche' && s5.q[2] === 'aufmass' && /Foto-Aufmaß/.test(await pg.textContent('#wQuelle')) && Math.abs(s5.netto[0] - s2.netto[0]) < 0.01,
    `${name}: nach dem Foto nicht zurück bei „Fläche“ der Wand oder Flächen falsch (${JSON.stringify(s5)})`);
  await abfrage(pg);
  ok((await pg.textContent('.k-kopf p')).includes('(3 Wände)'), `${name}: Ergebnis nicht über drei Wände`);
  // „Neues Foto“ beginnt wieder mit einer Wand
  await pg.click('#kNeu'); ok((await pg.evaluate(() => window.SanierungUI.waende().length)) === 1, `${name}: „Neues Foto“ setzt die Wände nicht zurück`);
  const ov = await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); ok(!ov, `${name}: seitliches Scrollen`);
  ok(!errs.length, `${name}: Konsolenfehler ${errs.join(' | ')}`);
  console.log(`${name}: Wände ${s2.netto.map((x) => x.toFixed(1)).join(' + ')} = ${s2.summe.toFixed(1)} m², LCC günstigste ${Math.round(inv[1])} €`);
  await ctx.close();
}
await lauf('desktop', { width: 1280, height: 900 }, false);
await lauf('handy', { width: 390, height: 844 }, true);
await b.close(); srv.kill();
console.log(`\n${n} Prüfungen, ${probs.length} Abweichungen`); probs.forEach((p) => console.log(p));
process.exit(probs.length ? 1 : 0);
