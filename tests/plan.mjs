// Bauplan hochladen (Attrappe): Datei -> Maße der Ansichten -> prüfen -> Abfrage Sanierung -> Ergebnis. Aufruf: node tests/plan.mjs ordner_mit_plan.pdf
import { createRequire } from 'module'; import { spawn } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');
const pdf = process.argv[2]; let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FEHLER', m); } };
const srv = spawn('node', ['server.mjs'], { env: { ...process.env, PORT: '8216', MOCK: '1', ANTHROPIC_API_KEY: '' }, stdio: 'pipe' });
await new Promise((r) => srv.stdout.on('data', (d) => /App:/.test(d) && r()));
const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1280, height: 900 } });
const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
await pg.goto('http://localhost:8216/'); await pg.waitForTimeout(600);
await pg.setInputFiles('#kPlan', pdf);
await pg.waitForSelector('.k-step[data-step=plan]:not([hidden])', { timeout: 10000 });
ok((await pg.$$eval('#kPlanListe li', (e) => e.length)) === 4, 'vier Ansichten erwartet');
const t0 = await pg.textContent('#kPlanListe li');
ok(/Nord/.test(t0) && /Wand netto/.test(t0), 'Zeile Nord unvollständig: ' + t0);
// Länge korrigieren: Fläche folgt, Fokus bleibt
const netto = async () => (await pg.textContent('#kPlanListe li p.k-klein')).match(/Wand netto ([\d.,]+) m²/)[1];
const n1 = await netto(); await pg.fill('[data-pb="0"]', '20'); const n2 = await netto();
ok(n1 !== n2, `Länge ändert die Fläche nicht (${n1} / ${n2})`);
await pg.uncheck('[data-pa="3"]');   // West abwählen
await pg.click('#kPlanWeiter');
await pg.waitForSelector('#sanEinfach .sw-step:not([hidden])', { timeout: 8000 });
const waende = await pg.evaluate(() => window.SanierungUI.waende().map((w) => ({ n: w.anzeigename, q: w.quelle, f: w.aufmass && w.aufmass.fenster.length, a: w.aufmass && Math.round(w.aufmass.aWand) })));
ok(waende.length === 3 && waende.every((w) => w.q === 'aufmass'), 'drei Wände aus dem Plan erwartet: ' + JSON.stringify(waende));
ok(waende[0].n === 'Nord' && waende[0].f === 33, 'Wand Nord mit 33 Fenstern erwartet: ' + JSON.stringify(waende[0]));
// Abfrage durchgehen
for (let k = 0; k < 40; k++) {
  const st = await pg.evaluate(() => [...document.querySelectorAll('#sanEinfach .sw-step')].find((e) => !e.hidden)?.dataset.step);
  if (st === 'ergebnis') break;
  if (st === 'baujahr') await pg.fill('#wBaujahr', '1958');
  if (st === 'dicke') await pg.fill('#wDicke', '36.5');
  await pg.click('#wWeiter'); await pg.waitForTimeout(60);
}
await pg.click('#kZumErgebnis'); await pg.waitForSelector('.k-step[data-step=ergebnis]:not([hidden])', { timeout: 10000 });
const text = await pg.textContent('#kErgebnis');
ok(/Bauplan/.test(text) && !/Foto-Aufmaß/.test(text), 'Ergebnis nennt den Bauplan nicht als Quelle');
ok((await pg.$$eval('.k-wand', (e) => e.length)) === 3, 'drei Wandkarten erwartet');
ok(await pg.$eval('.k-card .k-preis', (e) => /ca\. [\d.]+ €/.test(e.textContent)), 'Preis fehlt');
// zurück zum Plan
await pg.click('.k-dots li[data-n="1"]'); await pg.waitForTimeout(300);
ok(await pg.isVisible('.k-step[data-step=plan]'), 'Fortschrittspunkt Foto führt nicht zurück zum Bauplan');
ok(errs.length === 0, 'Konsolenfehler: ' + errs.join(' | '));
console.log(fails ? `${fails} Abweichungen` : 'Bauplan OK');
await b.close(); srv.kill(); process.exit(fails ? 1 : 0);
