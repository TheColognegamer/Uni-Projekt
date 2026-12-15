/* Einfacher Ablauf für Kunden: Foto -> Angaben -> Ergebnis.
 *   Foto: Aufmaß (eigenes Modul), je Außenwand ein Foto, optional Breite als Maßstab.
 *   Angaben: Schritt-für-Schritt-Abfrage des Moduls Sanierung (Moritz, #sanEinfach / sanierung-einfach.js) unverändert,
 *            das Element wird in der einfachen Ansicht hier eingehängt und beim Wechsel zur Expertenansicht zurückgelegt.
 *   Ergebnis: Kosten aus dem Modul LCC (Rebecca), CO₂ aus dem Modul LCA (Iris).
 * Die Expertenansicht (Reiter) bleibt erhalten und wird über den Schalter in der Kopfzeile erreicht. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const root = $('kunde');
  if (!root) return;
  const K = window.Kosten;

  // Gleiche Zahlen in beiden Ansichten: Die Kosten (LCC) und die CO₂-Kurzübersicht (LCA) rechnen mit der Plattendicke (2-cm-Schritte).
  // Der LCA-Reiter startet mit „exakt“; hier einmalig auf „Plattendicke“ stellen (über sein eigenes Auswahlfeld, Iris' Code bleibt unverändert).
  // Wer im LCA-Reiter danach etwas anderes wählt, behält das.
  function lcaDickeAbgleichen() {
    const tab = document.getElementById('tabLca'); if (!tab) return;
    let fertig = false;
    const los = () => {
      const sel = tab.querySelector('select[data-st=dickeModus]');
      if (!sel || fertig) return fertig;
      fertig = true;
      if (sel.value !== 'platte') { sel.value = 'platte'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
      return true;
    };
    if (los()) return;
    const mo = new MutationObserver(() => { if (los()) mo.disconnect(); });
    mo.observe(tab, { childList: true, subtree: true });
  }
  lcaDickeAbgleichen();

  // ---------- Angaben: Abfrage aus dem Modul Sanierung einhängen ----------
  const SE = () => window.SanierungEinfach;
  const sw = $('sanEinfach'), swHeim = document.createComment(' Platz von #sanEinfach ');
  let swDrin = false, swModusVorher = 'einfach';
  function swEinhaengen() {
    if (!sw || !SE() || swDrin) return;
    sw.parentNode.insertBefore(swHeim, sw); $('kAngaben').appendChild(sw); swDrin = true;
    const nav = $('wNav'); if (nav) { nav.insertBefore($('kZumFoto'), nav.firstChild); nav.appendChild($('kZumErgebnis')); }
    try { swModusVorher = localStorage.getItem('sanModus') || 'einfach'; } catch { /* ohne Speicher ok */ }
    SE().ansicht('einfach'); // übernimmt die Werte aus den Feldern der Expertenansicht
  }
  function swZurueck() {
    if (!swDrin) return;
    $('kAngabenKnoepfe').append($('kZumFoto'), $('kZumErgebnis'));
    swHeim.parentNode.insertBefore(sw, swHeim); swHeim.remove(); swDrin = false;
    SE().ansicht(swModusVorher === 'experte' ? 'experte' : 'einfach');
  }

  // ---------- Modus ----------
  const lese = () => { try { return localStorage.getItem('experte') === '1'; } catch { return false; } };
  const merke = (on) => { try { localStorage.setItem('experte', on ? '1' : '0'); } catch { /* ohne Speicher ok */ } };
  function modus(experte) {
    if (experte) { swZurueck(); einZurueck(); }
    document.body.classList.toggle('experte', experte);
    $('modeBtn').textContent = experte ? 'Einfache Ansicht' : 'Expertenansicht';
    merke(experte);
  }
  modus(new URLSearchParams(location.search).has('experte') || lese());
  $('modeBtn').addEventListener('click', () => { const ex = !document.body.classList.contains('experte'); modus(ex); if (!ex && schritt === 'angaben') zuAngaben(); });

  // ---------- Zustand ----------
  const Q = { breite: null }; // Baujahr, Geschosse, Wände und Fenster fragt das Modul Sanierung ab
  // swNeu: Abfrage beim nächsten Öffnen vorne beginnen; fortsetzen: nach einem Foto aus der Abfrage zurück zu „Fläche“ dieser Wand
  let swNeu = true, fortsetzen = null, fotoFuer = null, ergebnisDa = false, planModus = false;
  let schritt = 'start', gesehenBusy = false, breitePflicht = false, ki = true;
  // Mehrere Außenwände: jedes Foto gehört zu einer Wand im Modul Sanierung (SanierungUI). extra = Index der gerade hinzugefügten Wand
  let neueWandWunsch = false, extra = null, vorherIdx = 0;
  const SU = () => window.SanierungUI, AU = () => window.AufmassUI;

  // Ohne KI-Schlüssel (oder ohne Server) läuft die App im Demo-Modus: nur das Beispielhaus lässt sich auswerten.
  fetch('/api/status').then((r) => (r.ok ? r.json() : null)).catch(() => null).then((j) => {
    ki = !!(j && j.ki);
    $('kDemoHinweis').hidden = ki; root.classList.toggle('k-demo-modus', !ki);
    $('kBeispiel').className = ki ? 'btn btn-quiet btn-lg' : 'btn btn-primary btn-lg';
    $('kSnap').className = ki ? 'btn btn-primary btn-lg' : 'btn btn-lg';
    if (!ki) $('kSnap').lastChild.textContent = 'Eigenes Foto aufnehmen';
  });

  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const eur = (x) => Math.round(x / 10) * 10 >= 1000 ? (Math.round(x / 100) * 100).toLocaleString('de-DE') + ' €' : Math.round(x).toLocaleString('de-DE') + ' €';
  const num = (x, d = 0) => x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

  // Zurück: Knopf, Fortschrittspunkte und die Zurück-Taste von Browser/Handy führen alle über den Verlauf (history).
  // Nur Start, Foto, Angaben und Ergebnis sind Einträge; Analyse und Fehler liegen über dem aktuellen Eintrag.
  const VERLAUF = ['start', 'foto', 'angaben', 'ergebnis'];
  let eintraege = ['start'], pos = 0, hatDaten = false;
  try { history.scrollRestoration = 'manual'; history.replaceState({ k: 'start', i: 0 }, ''); } catch { /* ohne Verlauf ok */ } // Scrollen übernimmt anzeigen()
  function anzeigen(s) {
    schritt = s;
    root.querySelectorAll(':scope > .k-step').forEach((el) => { el.hidden = el.dataset.step !== s; });
    const n = { start: 1, analyse: 1, fehler: 1, foto: 1, plan: 1, angaben: 2, ergebnis: 3 }[s];
    punkte.querySelectorAll('li').forEach((li) => {
      const i = +li.dataset.n, fertig = hatDaten && !['analyse', 'fehler'].includes(s) && zielFuer(i) !== s && (i < 3 || ergebnisDa);
      li.classList.toggle('is-active', i === n); li.classList.toggle('is-done', i < n);
      if (fertig) { li.setAttribute('role', 'button'); li.tabIndex = 0; li.title = 'Zurück zu diesem Schritt'; } else { li.removeAttribute('role'); li.removeAttribute('tabindex'); li.removeAttribute('title'); }
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (s === 'angaben') zuAngaben();
  }
  function zeige(s) {
    if (VERLAUF.includes(s)) {
      const frueher = eintraege.slice(0, pos).lastIndexOf(s);
      if (frueher >= 0) { history.go(frueher - pos); return; } // rückwärts: wie die Zurück-Taste, die Anzeige folgt in popstate
      if (eintraege[pos] !== s) {
        eintraege = eintraege.slice(0, pos + 1).concat(s); pos++;
        try { history.pushState({ k: s, i: pos }, ''); } catch { /* ohne Verlauf ok */ }
      }
    }
    anzeigen(s);
  }
  window.addEventListener('popstate', (e) => {
    const st = e.state;
    if (!st || typeof st.i !== 'number' || !VERLAUF.includes(st.k)) return;
    pos = st.i; eintraege[pos] = st.k;
    let s = st.k;
    if (s !== 'start' && !hatDaten) s = 'start';
    if (s !== 'start' && s !== 'foto' && !planModus && $('kWeiter').disabled) s = 'foto';
    if (s !== st.k) { eintraege[pos] = s; try { history.replaceState({ k: s, i: pos }, ''); } catch { /* ohne Verlauf ok */ } }
    if (s === 'ergebnis') { schritt = 'ergebnis'; zumErgebnis(); return; } // vorwärts: mit den aktuellen Angaben neu rechnen
    anzeigen(s);
    if (s === 'foto') { vorschau(); waendeListe(); }
  });
  const ZIEL = { 1: 'foto', 2: 'angaben', 3: 'ergebnis' };
  function zielFuer(i) { return +i === 1 && planModus ? 'plan' : ZIEL[i]; }
  const punkte = root.querySelector(':scope > .k-dots');
  function punktZurueck(e) {
    const li = e.target.closest('li[role=button]');
    if (!li || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    const z = zielFuer(li.dataset.n);
    if (schritt === 'foto' && !$('kWeiter').disabled) massstab();
    if (z === 'ergebnis') zumErgebnis(); else zeige(z);
  }
  punkte.addEventListener('click', punktZurueck);
  punkte.addEventListener('keydown', punktZurueck);

  // ---------- Schritt 1: Foto ----------
  $('kSnap').addEventListener('click', () => $('snap').click());
  $('kPick').addEventListener('click', () => $('file').click());
  const beispiel = () => { if (!fehlerBeiExtra) nurEineWand(); fehlerBeiExtra = false; zeige('analyse'); window.AufmassUI.beispielhaus().then(() => nachAnalyse()); };
  $('kBeispiel').addEventListener('click', beispiel);
  $('kFehlerBeispiel').addEventListener('click', beispiel);
  // Aufnahmephase: läuft vor dem Handler in app.js, der das Dateifeld direkt nach dem Laden leert
  document.addEventListener('change', (e) => {
    if ((e.target.id === 'snap' || e.target.id === 'file') && e.target.files.length && !document.body.classList.contains('experte')) {
      if (fotoFuer !== null) { fortsetzen = fotoFuer; fotoFuer = null; }
      if (neueWandWunsch) {
        neueWandWunsch = false; vorherIdx = zielIndex();
        const n = SU().waende().length + 1;
        extra = SU().neueWand({ name: `Außenwand ${n}` });
        SU().aufmessen(extra);                 // Zielwand setzen: das Foto wird dieser Wand zugeordnet
      }
      gesehenBusy = false; zeige('analyse');
    }
  }, true);
  new MutationObserver(() => {
    const busy = document.body.classList.contains('busy');
    if (busy) { gesehenBusy = true; return; }
    if (gesehenBusy && schritt === 'analyse') { gesehenBusy = false; nachAnalyse(); }
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  const zielIndex = () => Math.max(0, SU().waende().findIndex((w) => w.id === SU().aufmassZiel()));
  // Neue Wand ohne verwertbares Foto wieder entfernen, damit keine angenommene Fläche in die Rechnung kommt
  function extraVerwerfen() {
    if (extra === null) return;
    SU().entferneWand(extra); extra = null;
    SU().aufmessen(Math.min(vorherIdx, SU().waende().length - 1));
  }
  function nachAnalyse() {
    const st = window.AufmassUI.status();
    if (st.fehler || !st.fassade) { fehler(st.fehler); return; }
    if (extra !== null) { extra = null; Q.breite = null; $('kBreite').value = ''; }
    breitePflicht = !st.massstabOk;
    $('kBreitePflicht').hidden = !breitePflicht;
    $('kMock').hidden = !st.mock; $('kMock').textContent = st.demo ? 'Beispielhaus: Flächen sind vorgegeben' : 'Testmodus: Beispielwerte';
    pruefeFormular();
    hatDaten = true; planModus = false;
    zeige('foto');
    vorschau(); waendeListe();
  }

  // ---------- Liste der Außenwände ----------
  function waendeListe() {
    const ws = SU().waende(), r = SU().ergebnis(), fotos = AU().fotos(), z = SU().aufmassZiel();
    $('kWaendeListe').innerHTML = ws.map((w, i) => {
      const rw = r && r.waende ? r.waende.find((x) => x.id === w.id) : null;
      const m2 = rw && rw.netto_m2 > 0 ? `${num(rw.netto_m2, 1)} m² Wand, ${rw.fenster.length} Fenster` : '';
      const info = fotos[w.id] ? (w.quelle === 'aufmass' ? m2 : 'Foto ohne Flächen') : 'noch kein Foto';
      return `<li class="${w.id === z ? 'is-aktiv' : ''}"><span class="k-w-nr">${i + 1}</span><span class="k-w-text"><b>${esc(w.anzeigename)}</b><small>${esc(info)}</small></span>`
        + (ws.length > 1 && fotos[w.id] && w.id !== z ? `<button type="button" class="btn btn-quiet" data-zeige="${i}">Ansehen</button>` : '')
        + (i > 0 ? `<button type="button" class="btn btn-quiet" data-weg="${i}" aria-label="${esc(w.anzeigename)} entfernen">Entfernen</button>` : '') + '</li>';
    }).join('');
    $('kWaendeListe').querySelectorAll('[data-zeige]').forEach((b) => b.addEventListener('click', () => { SU().aufmessen(+b.dataset.zeige); nachWechsel(); }));
    $('kWaendeListe').querySelectorAll('[data-weg]').forEach((b) => b.addEventListener('click', () => { SU().entferneWand(+b.dataset.weg); SU().aufmessen(SU().waende().length - 1); nachWechsel(); }));
    const mehr = ws.length > 1;
    $('kBreiteText').textContent = mehr ? 'Breite dieser Hauswand' : 'Breite der Hauswand';
    const demo = !!AU().status().demo; $('kBreiteFeld').hidden = demo; $('kBreiteDemo').hidden = !demo;
  }
  // Andere Wand angezeigt: Vorschau, Maßstabspflicht und Breitenfeld gelten für diese Wand
  function nachWechsel() {
    const st = AU().status(); breitePflicht = !st.massstabOk;
    $('kBreitePflicht').hidden = !breitePflicht;
    Q.breite = st.art === 'width' ? parseFloat($('autoW').value) || null : null;
    $('kBreite').value = Q.breite ? String(Q.breite).replace('.', ',') : '';
    pruefeFormular(); vorschau(); waendeListe();
  }
  function weitereWand(eingabe) {
    if (breitePflicht && !(Q.breite > 0)) { pruefeFormular(); $('kBreite').focus(); return; }
    massstab();                                  // Maßstab dieser Wand übernehmen, bevor die nächste geladen wird
    neueWandWunsch = true; $(eingabe).value = ''; $(eingabe).click();
  }
  $('kWandFoto').addEventListener('click', () => weitereWand('snap'));
  $('kWandGalerie').addEventListener('click', () => weitereWand('file'));
  // Dateiauswahl abgebrochen: Wunsch verfällt beim nächsten Fokus ohne Auswahl
  window.addEventListener('focus', () => { setTimeout(() => { if (neueWandWunsch && schritt === 'foto') neueWandWunsch = false; if (schritt === 'angaben') fotoFuer = null; }, 800); });

  let fehlerBeiExtra = false;
  function fehler(grund) {
    fehlerBeiExtra = extra !== null || fortsetzen !== null; extraVerwerfen();
    $('kFehlerBeispiel').hidden = fehlerBeiExtra;
    $('kNochmal').textContent = fortsetzen !== null ? 'Zurück zu den Angaben' : extra !== null || fehlerBeiExtra ? 'Zurück zum Foto' : 'Anderes Foto';
    const g = (grund || '').toLowerCase();
    $('kFehlerText').textContent = !ki ? 'Für eigene Fotos braucht die App einen KI-Schlüssel. Sie können das Beispielhaus ansehen oder in der Expertenansicht von Hand vermessen.'
      : !grund ? 'Auf dem Foto konnten wir keine Hauswand erkennen. Bitte ein Foto machen, auf dem die ganze Wand zu sehen ist.'
      : /key|schl|authent|401|503|server|fetch|network|load failed|nicht erreichbar/.test(g) ? 'Die automatische Erkennung ist gerade nicht erreichbar. Sie können das Foto in der Expertenansicht von Hand vermessen.'
        : 'Das Foto konnte nicht ausgewertet werden. Bitte versuchen Sie ein anderes Foto.';
    zeige('fehler');
  }
  $('kNochmal').addEventListener('click', () => {
    $('snap').value = ''; $('file').value = '';
    if (fehlerBeiExtra) { fehlerBeiExtra = false; if (fortsetzen !== null) { zeige('angaben'); return; } zeige('foto'); nachWechsel(); return; }
    zeige('start');
  });
  // Neu anfangen: nur eine Außenwand behalten
  function nurEineWand() { while (SU().waende().length > 1) SU().entferneWand(SU().waende().length - 1); SU().aufmessen(0); extra = null; fortsetzen = null; swNeu = true; ergebnisDa = false; }
  $('kFehlerExperte').addEventListener('click', () => { modus(true); });

  // ---------- Foto prüfen ----------
  const kopie = $('kPreview'), kctx = kopie.getContext('2d');
  function vorschau() {
    const cv = $('cv');
    if (schritt !== 'foto' || !cv.width) return;
    const w = Math.min(cv.width, 1000), h = Math.round(cv.height * (w / cv.width));
    if (kopie.width !== w || kopie.height !== h) { kopie.width = w; kopie.height = h; }
    kctx.drawImage(cv, 0, 0, w, h);
  }
  window.KundeUI = { vorschau };

  function pruefeFormular() {
    $('kWeiter').disabled = breitePflicht && !(Q.breite > 0);
  }
  // Die Breite gilt sofort: Bild, Flächen und die Angabe je Wand rechnen mit dem neuen Maßstab (nicht erst nach „Weiter“)
  $('kBreite').addEventListener('input', () => {
    const v = parseFloat($('kBreite').value.replace(',', '.')); Q.breite = v > 0 ? v : null; pruefeFormular();
    if (Q.breite || !breitePflicht) { massstab(); vorschau(); waendeListe(); }
  });
  const feld = (id, wert) => { const el = $(id); el.value = String(wert); el.dispatchEvent(new Event('input', { bubbles: true })); };

  // Maßstab der gerade angezeigten Wand: gemessene Breite, sonst KI-Schätzung
  function massstab() {
    if (AU().status().demo) return;   // Beispielhaus: Maße sind vorgegeben, eine Breitenangabe würde sie nur verfälschen
    const modus2 = Q.breite ? 'width' : 'est';
    if (Q.breite) feld('autoW', Q.breite);
    const r = document.querySelector(`input[name=amode][value=${modus2}]`);
    r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true }));
  }
  $('kZurueck').addEventListener('click', () => zeige('start'));
  $('kVonHand').addEventListener('click', () => { modus(true); const t = document.querySelector('.tabs [data-tab=tabAufmass]'); if (t) t.click(); });
  $('kWeiter').addEventListener('click', () => { if ($('kWeiter').disabled) return; massstab(); zeige('angaben'); });

  // ---------- Bauplan hochladen: Maße der Ansichten per KI lesen, Kunde prüft, danach die Abfrage des Moduls Sanierung ----------
  let planZeilen = [];
  const PLAN_MAX = 9 * 1024 * 1024;   // Summe der Dateien; der Server lässt 16 MB Anfrage zu (Base64 braucht ein Drittel mehr)
  const lesen = (f) => new Promise((ok, nein) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => nein(r.error); r.readAsDataURL(f); });
  $('kPlanBtn').addEventListener('click', () => { if (!ki) { $('kDemoHinweis').hidden = false; return; } $('kPlan').value = ''; $('kPlan').click(); });
  $('kPlan').addEventListener('change', async () => {
    const dateien = [...$('kPlan').files]; if (!dateien.length) return;
    const typ = (f) => (/\.pdf$/i.test(f.name) ? 'application/pdf' : f.type);
    if (dateien.some((f) => !/^(application\/pdf|image\/(jpeg|png|webp|gif))$/.test(typ(f)))) { fehler('Bitte PDF-Dateien oder Bilder (JPG, PNG) der Ansichten hochladen.'); return; }
    if (dateien.length > 8 || dateien.reduce((a, f) => a + f.size, 0) > PLAN_MAX) { fehler('Die Dateien sind zu groß (höchstens 8 Dateien, zusammen 9 MB). Bitte nur die Ansichten hochladen.'); return; }
    const kopf = root.querySelector('.k-step[data-step=analyse] h2'), text = kopf.textContent;
    kopf.textContent = 'Wir lesen Ihren Bauplan'; zeige('analyse');
    try {
      const body = { dateien: await Promise.all(dateien.map(async (f) => ({ name: f.name, mediaType: typ(f), data: await lesen(f) }))) };
      const r = await fetch('/api/plan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Der Bauplan konnte nicht gelesen werden.');
      kopf.textContent = text;
      planAnzeigen(j);
    } catch (e) { kopf.textContent = text; fehler(e.message); }
  });
  const planFlaechen = (a) => {
    const flaeche = (l) => (l || []).reduce((s, f) => s + f.breite_m * f.hoehe_m * Math.max(0, Math.round(f.anzahl)), 0);
    const brutto = a.breite_m * a.hoehe_m + 0.5 * a.breite_m * (a.giebel_hoehe_m || 0);
    return { brutto, fenster: flaeche(a.fenster), tueren: flaeche(a.tueren), netto: brutto - flaeche(a.fenster) - flaeche(a.tueren) };
  };
  function planAnzeigen(j) {
    planZeilen = (j.ansichten || []).filter((a) => a.breite_m > 0 && a.hoehe_m > 0).map((a) => ({ ...a, an: true }));
    if (!planZeilen.length) { fehler('Im Plan wurden keine Fassadenansichten mit Maßen gefunden. Bitte Ansichten (mit Bemaßung) hochladen.'); return; }
    $('kPlanHinweis').textContent = (j.mock ? 'Testmodus: Beispielwerte, die Datei wurde nicht gelesen. ' : 'Von der KI aus dem Plan gelesen, bitte prüfen. ') + (j.hinweise || '');
    planListe(); zeige('plan');
  }
  function planListe() {
    $('kPlanListe').innerHTML = planZeilen.map((a, i) => {
      const f = planFlaechen(a), n = (l) => (l || []).reduce((s, x) => s + Math.round(x.anzahl), 0);
      return `<li class="k-plan-zeile-eintrag"><label class="k-plan-kopf"><input type="checkbox" data-pa="${i}"${a.an ? ' checked' : ''}> <b>${esc(a.name)}</b> <span class="k-plan-sicher k-plan-${a.sicherheit}">${a.sicherheit === 'hoch' ? 'Maße bemaßt' : a.sicherheit === 'mittel' ? 'Maße teils geschätzt' : 'bitte genau prüfen'}</span></label>
        <div class="k-plan-maße"><label>Länge <input type="text" inputmode="decimal" data-pb="${i}" value="${String(a.breite_m).replace('.', ',')}"> m</label><label>Höhe <input type="text" inputmode="decimal" data-ph="${i}" value="${String(a.hoehe_m).replace('.', ',')}"> m</label>${a.giebel_hoehe_m > 0 ? `<span>+ Giebel ${num(a.giebel_hoehe_m, 1)} m</span>` : ''}</div>
        <p class="k-klein">Fassade ${num(f.brutto, 1)} m² · ${n(a.fenster)} Fenster ${num(f.fenster, 1)} m²${n(a.tueren) ? ` · ${n(a.tueren)} Tür${n(a.tueren) > 1 ? 'en' : ''} ${num(f.tueren, 1)} m²` : ''} · <b>Wand netto ${num(f.netto, 1)} m²</b></p></li>`;
    }).join('');
    $('kPlanWeiter').disabled = !planZeilen.some((a) => a.an && planFlaechen(a).netto > 0);
  }
  const zahl = (t) => parseFloat(String(t).replace(',', '.'));
  $('kPlanListe').addEventListener('input', (e) => {
    const i = e.target.dataset.pb ?? e.target.dataset.ph; if (i === undefined) return;
    const v = zahl(e.target.value); if (!(v > 0)) return;
    if (e.target.dataset.pb !== undefined) planZeilen[i].breite_m = v; else planZeilen[i].hoehe_m = v;
    const li = e.target.closest('li'), f = planFlaechen(planZeilen[i]);   // nur die Zahlenzeile ersetzen, damit das Eingabefeld den Fokus behält
    li.querySelector('p.k-klein').innerHTML = li.querySelector('p.k-klein').innerHTML.replace(/Fassade [\d.,]+ m²/, `Fassade ${num(f.brutto, 1)} m²`).replace(/Wand netto [\d.,]+ m²/, `Wand netto ${num(f.netto, 1)} m²`);
    $('kPlanWeiter').disabled = !planZeilen.some((a) => a.an && planFlaechen(a).netto > 0);
  });
  $('kPlanListe').addEventListener('change', (e) => { if (e.target.dataset.pa !== undefined) { planZeilen[e.target.dataset.pa].an = e.target.checked; $('kPlanWeiter').disabled = !planZeilen.some((a) => a.an && planFlaechen(a).netto > 0); } });
  $('kPlanZurueck').addEventListener('click', () => zeige('start'));
  $('kPlanWeiter').addEventListener('click', () => {
    const gew = planZeilen.filter((a) => a.an && planFlaechen(a).netto > 0); if (!gew.length) return;
    nurEineWand();
    gew.forEach((a, k) => {
      const idx = k === 0 ? 0 : SU().neueWand({ name: a.name });
      SU().setzeWand(idx, { name: a.name });
      const fenster = [];   // jede Öffnung einzeln, wie beim Foto-Aufmaß
      (a.fenster || []).forEach((f) => { for (let n = 0; n < Math.min(200, Math.max(0, Math.round(f.anzahl))); n++) fenster.push({ b: f.breite_m, h: f.hoehe_m }); });
      window.dispatchEvent(new CustomEvent('flaechen', { detail: { aWand: planFlaechen(a).netto, wand: idx, fenster } }));
    });
    SU().aktiviere(0);
    hatDaten = true; planModus = true; swNeu = true; ergebnisDa = false;
    zeige('angaben');
  });

  // ---------- Angaben (Modul Sanierung) ----------
  function zuAngaben() {
    swEinhaengen();
    if (!SE()) return;
    if (fortsetzen !== null) { const i = Math.min(fortsetzen, SU().waende().length - 1); fortsetzen = null; swNeu = false; SE().zeige('flaeche', i); }
    else if (swNeu) { swNeu = false; SE().zeige('baujahr', 0); }
    else { const z = SE().zustand(); SE().zeige(z.schritt, z.wand); }
  }
  // Die Abfrage zeigt bei einem Foto-Aufmaß in den gesperrten Feldern die Vorgaben der Wand (250 m², 16 Fenster à 1,2 × 1,4), obwohl
  // gerechnet wird mit dem Aufmaß (w.aufmass). Hier die gemessenen Werte in diese Felder schreiben; die Rechnung war nie betroffen.
  function flaecheFelderAbgleichen() {
    const step = sw && sw.querySelector('.sw-step[data-step=flaeche]'); if (!step || step.hidden || !SE()) return;
    const w = SU().waende()[SE().zustand().wand]; if (!w || w.quelle !== 'aufmass' || !w.aufmass) return;
    const setze = (id, v) => { const el = $(id); if (el && el.value !== String(v)) el.value = String(v); };
    const fe = w.aufmass.fenster || [], r2 = (x) => Math.round(x * 100) / 100;
    // aWand ist die Wandfläche ohne Fenster; das Feld „Fassadenfläche mit Fenstern“ braucht die Summe
    const brutto = w.aufmass.aWand + fe.reduce((a, f) => a + f.b * f.h, 0);
    setze('wFassade', Math.round(brutto * 10) / 10); setze('wAnz', fe.length);
    if (fe.length) { setze('wB', r2(fe[0].b)); setze('wH', r2(fe[0].h)); }
  }
window.addEventListener('sanierung', () => setTimeout(flaecheFelderAbgleichen, 0));
window.addEventListener('flaechen', () => setTimeout(flaecheFelderAbgleichen, 0));
new MutationObserver(flaecheFelderAbgleichen).observe(document.getElementById('sanEinfach') || document.body, { attributes: true, attributeFilter: ['hidden'], subtree: true });
  // „Zurück zum Foto“ bei der ersten Frage, „Kosten und CO₂ anzeigen“ erst bei „Dämmung nach GModG“
  const knopfBeiSchritt = (step, knopf) => {
    const el = sw && sw.querySelector(`.sw-step[data-step=${step}]`); if (!el) return;
    const f = () => { knopf.hidden = el.hidden; }; f();
    new MutationObserver(f).observe(el, { attributes: true, attributeFilter: ['hidden'] });
  };
  knopfBeiSchritt('baujahr', $('kZumFoto')); knopfBeiSchritt('ergebnis', $('kZumErgebnis'));
  $('kZumFoto').addEventListener('click', () => zeige(planModus ? 'plan' : 'foto'));
  $('kZumErgebnis').addEventListener('click', () => zumErgebnis());
  // Knöpfe der Abfrage, die in die Expertenansicht führen, in der einfachen Ansicht umleiten
  document.addEventListener('click', (e) => {
    if (!swDrin || document.body.classList.contains('experte')) return;
    if (e.target.closest('#wAufmessen')) {        // „Mit Foto aufmessen“: Foto für diese Wand, danach zurück zu ihrer Fläche
      e.stopPropagation(); e.preventDefault();
      const i = SU().aktiverIndex(); SU().aufmessen(i); fotoFuer = i; $('file').value = ''; $('file').click();
    } else if (e.target.closest('#wDetails')) {   // „Alle Details (Experte)“: Expertenansicht, Reiter Sanierung
      modus(true); const t = document.querySelector('.tabs [data-tab=tabSanierung]'); if (t) t.click();
    }
  }, true);

  function zumErgebnis() {
    const erg = window.LccUI ? window.LccUI.ergebnis() : null;
    if (!erg || !zulaessigeLcc(erg).length) { $('kErgebnis').innerHTML = '<p class="k-hinweis">Für dieses Gebäude konnten wir keine passende Variante berechnen. Bitte die Angaben prüfen.</p>'; zeige('ergebnis'); return; }
    ergebnis(erg);
  }

  // ---------- Schritt 3: Ergebnis ----------
  // Kosten: Modul LCC (Rebecca, src/lcc.js) unverändert, Ergebnis über window.LccUI.ergebnis() mit den Einstellungen des Reiters LCC.
  const NAME = { 'wdvs-eps': 'Wärmedämmverbundsystem mit EPS', 'wdvs-mw': 'Wärmedämmverbundsystem mit Mineralwolle', 'wdvs-holzfaser': 'Wärmedämmverbundsystem mit Holzfaser',
    'vhf-eps': 'Vorgehängte Fassade mit EPS', 'vhf-mw': 'Vorgehängte Fassade mit Mineralwolle', 'vhf-holzfaser': 'Vorgehängte Fassade mit Holzfaser' };
  const BESCHREIBUNG = { wdvs: 'Dämmplatten werden auf die Wand geklebt und verputzt.', vhf: 'Dämmung mit einer belüfteten Verkleidung davor.' };
  const zulaessigeLcc = (r) => r.varianten.filter((v) => v.zulaessig && v.erfuellt).sort((a, b) => a.m2.summe - b.m2.summe);

  function lccBlock(r) {
    const T = r.zeitraum, liste = zulaessigeLcc(r), g = liste[0];
    const heute = (v) => v.invest.mid * r.flaeche;
    const auflage = g.brandschutz && g.brandschutz.auflage ? '<p class="k-auflage">Mit Brandschutzauflage (Brandriegel).</p>' : '';
    const amo = g.amortisation == null ? `Die Dämmung hat sich nach ${T} Jahren noch nicht bezahlt gemacht.` : `Hat sich nach etwa ${g.amortisation} Jahren bezahlt gemacht.`;
    const karte = `<article class="k-card" style="--c:var(--brand)">
      <div class="k-labels"><span class="k-label" style="--c:var(--brand)">Am günstigsten über ${T} Jahre</span></div>
      <h3>${esc(NAME[g.id] || g.name)}</h3>
      <p class="k-was">${BESCHREIBUNG[g.system] || ''}</p>
      <p class="k-preis">ca. ${eur(g.gesamt.summe)}</p>
      <p class="k-preis-l">Über ${T} Jahre mit Einbau, Pflege, Erneuerung, Heizenergie durch die Wand und Rückbau. Davon heute ca. ${eur(heute(g))}.</p>
      ${g.ersparnis ? `<p class="k-co2"><b>${eur(g.ersparnis.gesamt)}</b> weniger als ohne Dämmung</p>` : ''}
      <p class="k-warum">${amo}</p>
      ${auflage}
    </article>`;
    const zeilen = liste.map((v, i) => `<li${i === 0 ? ' class="is-best"' : ''}><span>${esc(NAME[v.id] || v.name)}</span><b>ca. ${eur(v.gesamt.summe)}</b><small>heute ca. ${eur(heute(v))}</small></li>`).join('');
    const ohne = r.varianten.length - liste.length;
    return `<section class="k-lcc" aria-labelledby="kLccTitel">
      <h3 id="kLccTitel">Kosten über ${T} Jahre</h3>
      <div class="k-cards">${karte}</div>
      <h4>Alle passenden Dämmungen im Vergleich</h4>
      <ul class="k-lcc-liste">${zeilen}</ul>
      ${ohne ? `<p class="k-klein">${ohne} weitere ${ohne === 1 ? 'Variante ist' : 'Varianten sind'} bei Ihrem Haus nicht zulässig (Brandschutz oder Dämmwert).</p>` : ''}
      ${r.bestand ? `<p class="k-klein">Ohne Dämmung: ca. ${eur(r.bestand.gesamt.summe)} für Instandhaltung und Heizenergie durch die Wand in ${T} Jahren.</p>` : ''}
    </section>`;
  }

  // ---------- CO₂-Kurzübersicht (Modul LCA): WDVS-Standard gegen ökologische VHF (LcaDaten.KUNDE), ganze Fassade ----------
  const imSatz = (x) => (x.system === 'vhf' ? 'die vorgehängte Fassade' : 'das Wärmedämmverbundsystem');
  let co2Jahre = 50;
  /** Merkmale und Hinweise eines Systems – gleiches Format wie im Fassaden-Konfigurator (Expertenansicht). */
  function merkmaleHtml(m) {
    if (!m) return '';
    const hinweise = m.hinweise.length ? `<ul class="k-merk-hinweise">${m.hinweise.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
    const gruppen = m.gruppen.map((g) => `<dt>${esc(g.bauteil)}: ${esc(g.name)}</dt><dd><ul>${g.punkte.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></dd>`).join('');
    return `<details class="k-co2-merkmale"><summary><b>Merkmale und Hinweise</b> <span>(${m.gruppen.length} Bauteile${m.hinweise.length ? ', ' + m.hinweise.length + ' Hinweise' : ''})</span></summary>${hinweise}<dl>${gruppen}</dl></details>`;
  }
  function co2Block() {
    const L = window.LcaUI && window.LcaUI.kurzuebersicht ? window.LcaUI.kurzuebersicht() : null;
    if (!L) return '';
    const T = co2Jahre, v = L.varianten;
    const t = (kg) => num(kg / 1000, 1);
    const [a, b] = [...v].sort((x, y) => x.r[T].summe - y.r[T].summe);
    const diff = b.r[T].summe > 0 ? Math.round((1 - a.r[T].summe / b.r[T].summe) * 100) : 0;
    const zeile = (x) => {
      const r = x.r[T], anteilF = r.summe > 0 ? Math.round((r.fenster / r.summe) * 100) : 0;
      const ring = window.LcaUI.ring([{ wert: r.opak, farbe: 'var(--c-facade)' }, { wert: r.fenster, farbe: 'var(--c-window)' }], t(r.summe) + ' t', 'CO₂-Äq.');
      return `<div class="k-co2-zeile${x === a && diff >= 5 ? ' is-best' : ''}">
        <div class="k-co2-name"><small>${esc(x.titel)}</small><b>${esc(x.kurzname)}</b><span>${esc(x.text)}</span>
          <div class="k-co2-bilder"><figure>${x.bildWand}<figcaption>Wand</figcaption></figure><figure>${x.bildFenster}<figcaption>Fenster</figcaption></figure></div></div>
        <div class="k-co2-ring">${ring}<div class="k-co2-anteile"><span><i class="k-co2-wand"></i>Wand ${t(r.opak)} t (${100 - anteilF} %)</span><span><i class="k-co2-fen"></i>Fenster ${t(r.fenster)} t (${anteilF} %)</span></div></div>
        <div class="k-co2-wert"><span>Emissionen über ${T} Jahre</span><b>${t(r.summe)} t</b><span>CO₂-Äquivalent für ${num(L.wandNetto + L.fensterFlaeche)} m² Fassade</span></div>
        ${x.auflage ? '<p class="k-co2-auflage">Mit Brandschutzauflage (Brandriegel).</p>' : ''}${x.zulaessig ? '' : '<p class="k-co2-auflage">Bei diesem Gebäude aus Brandschutzgründen nicht zulässig.</p>'}
        ${merkmaleHtml(x.merkmale)}
      </div>`;
    };
    const ausFoto = L.quelle === 'aufmass';
    const flaeche = `${num(L.wandNetto)} m² Wand und ${num(L.fensterFlaeche)} m² Fenster${L.fensterAnzahl ? ` (${L.fensterAnzahl} Stück)` : ''}`;
    return `<section class="k-co2-block" aria-labelledby="kCo2Titel">
      <div class="k-co2-kopf"><div><h3 id="kCo2Titel">CO₂-Bilanz Ihrer Fassade</h3>
        <p>${ausFoto ? (planModus ? 'Aus Ihrem Bauplan' : 'Aus Ihrem Foto') : 'Geschätzt'}: ${flaeche}. Herstellung, Austausch und Entsorgung über ${T} Jahre.</p></div>
        <div class="seg k-co2-zeit" role="radiogroup" aria-label="Zeitraum">${[30, 50].map((j) => `<label><input type="radio" name="kCo2Zeit" value="${j}"${j === T ? ' checked' : ''}><span>${j} Jahre</span></label>`).join('')}</div></div>
      ${ausFoto ? '' : '<p class="k-pflicht">Die Flächen stammen nicht aus dem Foto, sondern sind Beispielwerte. Für Ihr Haus bitte ein Foto auswerten.</p>'}
      ${diff >= 5 ? `<p class="k-co2-fazit"><b>${esc(imSatz(a).replace(/^./, (c) => c.toUpperCase()))}</b> verursacht rund <b>${diff} % weniger CO₂</b> als ${imSatz(b)}.</p>` : '<p class="k-co2-fazit">Beide Bauweisen liegen beim CO₂ etwa gleich auf.</p>'}
      <div class="k-co2-liste">${v.map(zeile).join('')}</div>
      <div class="k-co2-legende"><span><i class="k-co2-wand"></i>Wand (Dämmung und Verkleidung)</span><span><i class="k-co2-fen"></i>Neue Fenster (Kunststoff, 3-fach), bei beiden gleich</span></div>
      ${linkZeile(mLink(1), dLink(1), dLink(2))}
    </section>`;
  }
  function co2Zeigen() {
    const el = $('kCo2'); if (!el) return;
    el.innerHTML = co2Block();
    el.querySelectorAll('input[name=kCo2Zeit]').forEach((r) => r.addEventListener('change', () => { co2Jahre = +r.value; co2Zeigen(); }));
  }

  // ---------- Genauer rechnen und nachprüfen: führt in die Reiter der Expertenansicht ----------
  // Zins, Zeitraum, Preissteigerung (LCC), eigene Aufbauten und Fenster (LCA), Preisliste, Von-Hand-Messen (Aufmaß), PDF/CSV, Quellen.
  function inReiter(tab, anker) {
    modus(true);
    const t = document.querySelector(`.tabs [data-tab=${tab}]`); if (t) t.click();
    if (!anker) return;
    // Der Reiter baut seinen Inhalt teils erst nach dem Öffnen auf: kurz warten, bis der Anker da ist.
    let n = 0;
    const suche = () => {
      const d = document.querySelector(anker);
      if (d) { if (d.tagName === 'DETAILS') d.open = true; setTimeout(() => d.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80); }
      else if (++n < 20) setTimeout(suche, 50);
    };
    suche();
  }
  // Datei aus der Expertenansicht erzeugen, ohne dort zu bleiben: Der Reiter baut seine Knöpfe erst beim Öffnen auf,
  // deshalb kurz öffnen, den Knopf auslösen und zur einfachen Ansicht zurückschalten. Gelingt das nicht, bleibt man im Reiter.
  function datei(btnId, tab) {
    let b = document.getElementById(btnId);
    if (b) { b.click(); return; }
    const war = document.body.classList.contains('experte'), vorher = document.querySelector('.tabs .tab-btn.active, .tabs [aria-selected=true]');
    inReiter(tab);
    let ansicht = null;
    b = document.getElementById(btnId);
    if (!b) {
      // Die CSV-Tabelle liegt nur in der Variantenübersicht der CO₂-Bilanz.
      const v = document.querySelector('#' + tab + ' [data-ansicht="varianten"]');
      if (v) { ansicht = document.querySelector('#' + tab + ' [data-ansicht="konfigurator"]'); v.click(); }
      b = document.getElementById(btnId);
    }
    if (b) b.click();
    if (ansicht) ansicht.click();
    if (!war) { modus(false); if (vorher) vorher.click(); }
  }
  // Die Reiter LCC und LCA (Module von Rebecca und Iris) werden unverändert in das Ergebnis der einfachen Ansicht gehängt, damit
  // Zins, Zeitraum, Preisliste, eigene Aufbauten usw. dort bedient werden können. Beim Wechsel zur Expertenansicht kommen sie zurück.
  var EIN = { lcc: { tab: 'tabLcc', det: 'kEinLcc' }, lca: { tab: 'tabLca', det: 'kEinLca' } };
  var platz = {};
  function einZurueck() {
    if (!EIN) return;
    const f = document.activeElement; if (f && f.closest && f.closest('.k-ein-body') && f.blur) f.blur();   // blur löst sonst ein Neuzeichnen mitten im Verschieben aus
    Object.keys(EIN).forEach((k) => {
      const p = $(EIN[k].tab), d = $(EIN[k].det); if (d) d.open = false;
      if (p && platz[k] && platz[k].parentNode && p.parentNode !== platz[k].parentNode) { platz[k].parentNode.insertBefore(p, platz[k].nextSibling); p.hidden = true; }
    });
  }
  function einbetten(key, anker) {
    const e = EIN[key], det = $(e.det), p = $(e.tab); if (!det || !p) return;
    const body = det.querySelector('.k-ein-body');
    det.open = true;
    if (p.parentNode !== body) {
      if (!platz[key]) { platz[key] = document.createComment('k-ein-' + key); p.parentNode.insertBefore(platz[key], p); }
      const btn = document.querySelector(`.tabs [data-tab=${e.tab}]`); if (btn) btn.click();   // Reiter rendert sich beim Öffnen
      body.appendChild(p);
    }
    Object.keys(EIN).forEach((k) => { const q = $(EIN[k].tab); if (q && q.parentNode && q.parentNode.classList.contains('k-ein-body')) q.hidden = false; });
    let n = 0;
    const suche = () => {
      const d = anker ? document.querySelector(anker) : det;
      if (d) { if (d.tagName === 'DETAILS') d.open = true; setTimeout(() => d.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }
      else if (++n < 20) setTimeout(suche, 50);
    };
    suche();
  }
  document.addEventListener('toggle', (ev) => { const d = ev.target; if (d && d.classList && d.classList.contains('k-ein') && d.open) { const k = d.id === 'kEinLcc' ? 'lcc' : 'lca'; if (!d.querySelector('.k-ein-body').children.length) einbetten(k); } }, true);
  const MEHR = [
    ['Zins, Zeitraum und Preissteigerung ändern', 'Betrachtungszeitraum, Zinssatz, Preissteigerung und Nutzungsdauern einstellen.', () => einbetten('lcc', '#lccAnnahmen')],
    ['Eigene Aufbauten und Fenster wählen', 'Dämmstoff, Putz oder Bekleidung, Rahmen und Verglasung frei wählen, zwei Aufbauten vergleichen.', () => einbetten('lca')],
    ['Preisliste im Detail', 'Alle Kostenpositionen je Variante, Zahlungsplan und Dämmdicken.', () => einbetten('lcc', '#lccDetail')],
    ['Von Hand nachmessen', 'Wand, Fenster und Maßstab selbst setzen oder die erkannten Flächen korrigieren.', () => inReiter('tabAufmass')],
    ['Quellen und Annahmen', 'Datengrundlagen, Annahmen und was nicht enthalten ist, zur Nachprüfung.', () => einbetten('lcc', '#lccAnnahmen')],
  ];
  const MEHR_DATEIEN = [
    ['PDF Sanierung', () => { if (window.SanierungUI && window.SanierungUI.pdf) window.SanierungUI.pdf(); else inReiter('tabSanierung'); }],
    ['PDF CO₂-Bilanz', () => datei('lcaPdf', 'tabLca')],
    ['CSV CO₂-Tabelle', () => datei('lcaCsv', 'tabLca')],
  ];
  // Die Einstiege in die Expertenreiter stehen als schlichte Links dort, wo sie inhaltlich hingehören (Kosten, CO₂, Fußzeile).
  const mLink = (i) => `<button type="button" class="k-link" data-mehr="${i}">${esc(MEHR[i][0])}</button>`;
  const dLink = (i) => `<button type="button" class="k-link" data-datei="${i}">${esc(MEHR_DATEIEN[i][0])}</button>`;
  const linkZeile = (...l) => `<p class="k-links">${l.join('<span aria-hidden="true"> · </span>')}</p>`;

  // ---------- Ergebnis je Außenwand (Daten aus dem Modul Sanierung; Kosten und CO₂ anteilig nach Wandfläche) ----------
  function waendeBlock(r) {
    const san = SU().ergebnis(), ws = (san && san.waende) || [], B = window.Bauphysik;
    const g = r && zulaessigeLcc(r)[0]; if (!ws.length || !g || !B) return '';
    const mehr = ws.length > 1, T = r.zeitraum;
    const netto = (w) => (w.netto_m2 > 0 ? w.netto_m2 : 0), summe = ws.reduce((a, w) => a + netto(w), 0) || 1;
    const L = window.LcaUI && window.LcaUI.kurzuebersicht ? window.LcaUI.kurzuebersicht() : null;
    const dm = (m) => num(m * 100, Math.round(m * 1000) % 10 ? 1 : 0);
    const karte = (w) => {
      const anteil = netto(w) / summe, v = w.varianten.find((x) => x.system === g.system && x.daemmstoff === g.daemmstoff);
      const aufbau = w.bestand && B.WANDKONSTRUKTIONEN[w.bestand.konstruktion] ? B.WANDKONSTRUKTIONEN[w.bestand.konstruktion].name.replace(/:.*/, '') : '–';
      const co2 = mehr && L && L.varianten ? L.varianten.map((x) => `${esc(x.kurzname)} ${num((x.r[co2Jahre] || x.r[T] || { opak: 0 }).opak * anteil / 1000, 1)} t`).join(' · ') : '';
      return `<article class="k-wand"><div class="k-wand-kopf"><b>${w.nr} · ${esc(w.name)}</b><span>${w.quelle === 'aufmass' ? (planModus ? 'Bauplan' : 'Foto-Aufmaß') : 'geschätzt'}</span></div>
        <p>${esc(aufbau)} · Wandstärke ${dm(w.dicke_m)} cm · U-Wert heute ${w.bestand ? num(w.bestand.u, 2) : '–'} · Wand netto ${num(netto(w), 1)} m² · ${w.fenster.length} Fenster</p>
        <p>${v ? `<b>Dämmdicke ${num(v.d * 100, 0)} cm</b> (${esc(NAME[g.id] || g.name)})` : 'Für diese Wand gibt es die gezeigte Variante nicht.'}${mehr ? ` · Kosten über ${T} Jahre anteilig ca. ${eur(g.gesamt.summe * anteil)}` : ''}</p>
        ${co2 ? `<p class="k-wand-co2">CO₂ der Wand über ${co2Jahre} Jahre anteilig: ${co2}</p>` : ''}</article>`;
    };
    return `<section class="k-waende"><h3>Ihre Außenwände</h3>${mehr ? '<p class="k-klein">Kosten und CO₂ sind anteilig nach der Wandfläche verteilt; die Module rechnen das Gebäude insgesamt.</p>' : ''}${ws.map(karte).join('')}</section>`;
  }
  function kostenZeigen(r) {
    const k = $('kKosten'); if (!k || !r || !zulaessigeLcc(r).length) return;
    k.innerHTML = lccBlock(r); $('kWandKarten').innerHTML = waendeBlock(r);
  }
  let lccLetztes = null;
  window.addEventListener('lcc', (e) => { lccLetztes = e.detail; if (schritt === 'ergebnis') setTimeout(() => kostenZeigen(e.detail), 0); });
  document.addEventListener('change', (e) => { if (schritt === 'ergebnis' && e.target.closest && e.target.closest('#tabLca')) setTimeout(() => { co2Zeigen(); if (lccLetztes) kostenZeigen(lccLetztes); }, 120); }, true);
  let ergebnisKlicks = false;
  function ergebnis(erg) {
    const st = window.AufmassUI.status(), san = window.SanierungUI.ergebnis();
    const genau = st.art === 'width' ? 'ca. ±5 %' : 'ca. ±15 %';
    const fuss = planModus ? 'Maße aus Ihrem Bauplan (Länge, Höhe und Fenster wie im Plan angegeben). Richtwerte, netto, Preisstand 2026 für Köln. Für einen verbindlichen Preis brauchen Sie ein Angebot.' : st.demo ? 'Beispielrechnung für ein Musterhaus mit vorgegebenen Flächen, kein echtes Foto. Für Ihr Haus brauchen Sie ein eigenes Foto.' : `Richtwerte, netto, Preisstand 2026 für Köln. Die Genauigkeit der Flächen liegt bei ${genau}. Für einen verbindlichen Preis brauchen Sie ein Angebot.`;
    const geb = san.gebaeude || {};
    einZurueck();
    $('kErgebnis').innerHTML = `
      <div class="k-kopf"><h2>Ihr Ergebnis</h2>
        <p>Für ${num(san.bezugsflaeche_m2)} m² Außenwand${san.waende && san.waende.length > 1 ? ` (${san.waende.length} Wände)` : ''}, Baujahr ${geb.baujahr}, ${geb.geschosse} Geschosse. Fenster sind in den Kosten nicht enthalten.</p></div>
      ${san.waende && san.waende.length > 1 ? `<p class="k-wand-liste">${san.waende.map((x) => `${esc(x.name)}: ${num(x.netto_m2)} m²`).join(' · ')}</p>` : ''}
      <div id="kKosten">${lccBlock(erg)}</div>
      ${linkZeile(mLink(0), mLink(2), dLink(0))}
      <details class="k-ein" id="kEinLcc"><summary>Kosten einstellen und im Detail</summary><div class="k-ein-body"></div></details>
      <div id="kWandKarten">${waendeBlock(erg)}</div>
      <div id="kCo2"></div>
      <details class="k-ein" id="kEinLca"><summary>CO₂-Bilanz mit eigenen Aufbauten und Fenstern</summary><div class="k-ein-body"></div></details>
      <p class="k-fuss">${fuss} ${mLink(4)}</p>
      <div class="k-aktionen"><button type="button" class="btn" id="kAendern">Angaben ändern</button><button type="button" class="btn" id="kNeu">Neues Foto</button><button type="button" class="btn btn-quiet" id="kDetails">Alle Zahlen ansehen</button></div>`;
    if (!ergebnisKlicks) {
      ergebnisKlicks = true;
      $('kErgebnis').addEventListener('click', (e) => {
        const m = e.target.closest('[data-mehr]'), d = e.target.closest('[data-datei]');
        if (m) MEHR[+m.dataset.mehr][2](); else if (d) MEHR_DATEIEN[+d.dataset.datei][1]();
      });
    }
    $('kAendern').addEventListener('click', () => zeige('angaben'));
    $('kNeu').addEventListener('click', () => { $('snap').value = ''; $('file').value = ''; nurEineWand(); hatDaten = false; planModus = false; zeige('start'); });
    $('kDetails').addEventListener('click', () => { modus(true); const t = document.querySelector('.tabs [data-tab=tabLcc]'); if (t) t.click(); });
    co2Zeigen();
    ergebnisDa = true;
    zeige('ergebnis');
  }
})();
