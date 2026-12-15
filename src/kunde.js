/* Einfacher Ablauf für Kunden: Foto -> ein paar Angaben -> Ergebnis (Kosten aus dem Modul LCC, CO₂ aus dem Modul LCA).
 * Steuert die vorhandenen Module (Aufmaß, Sanierung, Kosten) über deren Eingabefelder und Ereignisse.
 * Die Expertenansicht (Reiter) bleibt erhalten und wird über den Schalter in der Kopfzeile erreicht. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const root = $('kunde');
  if (!root) return;
  const K = window.Kosten;

  // ---------- Modus ----------
  const lese = () => { try { return localStorage.getItem('experte') === '1'; } catch { return false; } };
  const merke = (on) => { try { localStorage.setItem('experte', on ? '1' : '0'); } catch { /* ohne Speicher ok */ } };
  function modus(experte) {
    document.body.classList.toggle('experte', experte);
    $('modeBtn').textContent = experte ? 'Einfache Ansicht' : 'Expertenansicht';
    merke(experte);
  }
  modus(new URLSearchParams(location.search).has('experte') || lese());
  $('modeBtn').addEventListener('click', () => modus(!document.body.classList.contains('experte')));

  // ---------- Zustand ----------
  // Baujahr wie im Modul Sanierung (Moritz, sanierung-einfach.js): 1800 bis zum aktuellen Jahr, Hinweis außerhalb 1950–1970
  const JMIN = 1800, JMAX = new Date().getFullYear();
  $('kBaujahr').max = JMAX; $('kBaujahrHinweis').textContent = `Möglich sind Baujahre von ${JMIN} bis ${JMAX}.`;
  const Q = { baujahr: 1960, geschosse: 3, wand: 'mauerwerk', breite: null, dicke: null };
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
  // Nur Start, Angaben und Ergebnis sind Einträge; Analyse und Fehler liegen über dem aktuellen Eintrag.
  const VERLAUF = ['start', 'fragen', 'ergebnis'];
  let eintraege = ['start'], pos = 0, hatDaten = false;
  try { history.scrollRestoration = 'manual'; history.replaceState({ k: 'start', i: 0 }, ''); } catch { /* ohne Verlauf ok */ } // Scrollen übernimmt anzeigen()
  function anzeigen(s) {
    schritt = s;
    root.querySelectorAll('.k-step').forEach((el) => { el.hidden = el.dataset.step !== s; });
    const n = { start: 1, analyse: 1, fehler: 1, fragen: 2, ergebnis: 3 }[s];
    root.querySelectorAll('.k-dots li').forEach((li) => {
      const i = +li.dataset.n, fertig = i < n && (i === 1 || hatDaten);
      li.classList.toggle('is-active', i === n); li.classList.toggle('is-done', i < n);
      if (fertig) { li.setAttribute('role', 'button'); li.tabIndex = 0; li.title = 'Zurück zu diesem Schritt'; } else { li.removeAttribute('role'); li.removeAttribute('tabindex'); li.removeAttribute('title'); }
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
    if (s === 'ergebnis' && $('kWeiter').disabled) s = 'fragen';
    if (s !== st.k) { eintraege[pos] = s; try { history.replaceState({ k: s, i: pos }, ''); } catch { /* ohne Verlauf ok */ } }
    if (s === 'ergebnis') { schritt = 'ergebnis'; $('kWeiter').click(); return; } // vorwärts: mit den aktuellen Angaben neu rechnen
    anzeigen(s);
    if (s === 'fragen') { vorschau(); waendeListe(); }
  });
  const ZIEL = { 1: 'start', 2: 'fragen' };
  function punktZurueck(e) {
    const li = e.target.closest('.k-dots li[role=button]');
    if (!li || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault(); zeige(ZIEL[li.dataset.n]);
  }
  root.querySelector('.k-dots').addEventListener('click', punktZurueck);
  root.querySelector('.k-dots').addEventListener('keydown', punktZurueck);

  // ---------- Schritt 1: Foto ----------
  $('kSnap').addEventListener('click', () => $('snap').click());
  $('kPick').addEventListener('click', () => $('file').click());
  const beispiel = () => { if (!fehlerBeiExtra) nurEineWand(); fehlerBeiExtra = false; zeige('analyse'); window.AufmassUI.beispielhaus().then(() => nachAnalyse()); };
  $('kBeispiel').addEventListener('click', beispiel);
  $('kFehlerBeispiel').addEventListener('click', beispiel);
  // Aufnahmephase: läuft vor dem Handler in app.js, der das Dateifeld direkt nach dem Laden leert
  document.addEventListener('change', (e) => {
    if ((e.target.id === 'snap' || e.target.id === 'file') && e.target.files.length && !document.body.classList.contains('experte')) {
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
    hatDaten = true;
    zeige('fragen');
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
    $('kAlleWaende').hidden = !mehr;
    $('kBreiteText').textContent = mehr ? 'Breite dieser Hauswand' : 'Breite der Hauswand';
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
    neueWandWunsch = true; $(eingabe).click();
  }
  $('kWandFoto').addEventListener('click', () => weitereWand('snap'));
  $('kWandGalerie').addEventListener('click', () => weitereWand('file'));
  // Dateiauswahl abgebrochen: Wunsch verfällt beim nächsten Fokus ohne Auswahl
  window.addEventListener('focus', () => { setTimeout(() => { if (neueWandWunsch && schritt === 'fragen') neueWandWunsch = false; }, 800); });

  let fehlerBeiExtra = false;
  function fehler(grund) {
    fehlerBeiExtra = extra !== null; extraVerwerfen();
    $('kFehlerBeispiel').hidden = fehlerBeiExtra;
    $('kNochmal').textContent = fehlerBeiExtra ? 'Zurück zu den Angaben' : 'Anderes Foto';
    const g = (grund || '').toLowerCase();
    $('kFehlerText').textContent = !ki ? 'Für eigene Fotos braucht die App einen KI-Schlüssel. Sie können das Beispielhaus ansehen oder in der Expertenansicht von Hand vermessen.'
      : !grund ? 'Auf dem Foto konnten wir keine Hauswand erkennen. Bitte ein Foto machen, auf dem die ganze Wand zu sehen ist.'
      : /key|schl|authent|401|503|server|fetch|network|load failed|nicht erreichbar/.test(g) ? 'Die automatische Erkennung ist gerade nicht erreichbar. Sie können das Foto in der Expertenansicht von Hand vermessen.'
        : 'Das Foto konnte nicht ausgewertet werden. Bitte versuchen Sie ein anderes Foto.';
    zeige('fehler');
  }
  $('kNochmal').addEventListener('click', () => {
    $('snap').value = ''; $('file').value = '';
    if (fehlerBeiExtra) { fehlerBeiExtra = false; zeige('fragen'); nachWechsel(); return; }
    zeige('start');
  });
  // Neu anfangen: nur eine Außenwand behalten
  function nurEineWand() { while (SU().waende().length > 1) SU().entferneWand(SU().waende().length - 1); SU().aufmessen(0); extra = null; }
  $('kFehlerExperte').addEventListener('click', () => { modus(true); });

  // ---------- Schritt 2: Angaben ----------
  const kopie = $('kPreview'), kctx = kopie.getContext('2d');
  function vorschau() {
    const cv = $('cv');
    if (schritt !== 'fragen' || !cv.width) return;
    const w = Math.min(cv.width, 1000), h = Math.round(cv.height * (w / cv.width));
    if (kopie.width !== w || kopie.height !== h) { kopie.width = w; kopie.height = h; }
    kctx.drawImage(cv, 0, 0, w, h);
  }
  window.KundeUI = { vorschau };

  function pruefeFormular() {
    const dickeOk = Q.dicke >= 10 && Q.dicke <= 100; // Pflichtangabe: Wandstärke ohne Putz
    $('kDickeFehler').hidden = dickeOk || $('kDicke').value.trim() === '';
    const jahrOk = Q.baujahr >= JMIN && Q.baujahr <= JMAX;
    $('kBaujahrAusserhalb').hidden = !jahrOk || (Q.baujahr >= 1950 && Q.baujahr <= 1970);
    const ok = jahrOk && Q.geschosse >= 1 && dickeOk && (!breitePflicht || Q.breite > 0);
    $('kWeiter').disabled = !ok;
  }
  $('kBaujahr').addEventListener('input', () => { Q.baujahr = parseInt($('kBaujahr').value, 10) || 0; pruefeFormular(); });
  $('kDicke').addEventListener('input', () => { const v = parseFloat(String($('kDicke').value).replace(',', '.')); Q.dicke = Number.isFinite(v) ? v : null; pruefeFormular(); });
  $('kBreite').addEventListener('input', () => { const v = parseFloat($('kBreite').value.replace(',', '.')); Q.breite = v > 0 ? v : null; pruefeFormular(); });
  root.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => {
    Q.geschosse = Math.max(1, Math.min(12, Q.geschosse + (+b.dataset.g))); $('kGeschosse').textContent = Q.geschosse; pruefeFormular();
  }));
  root.querySelectorAll('input[name=kWand]').forEach((r) => r.addEventListener('change', () => { Q.wand = r.value; }));

  // Wandart in einfachen Worten -> Eingaben des Sanierungsmoduls
  function wandEingabe() {
    const alt = Q.baujahr < 1950;
    switch (Q.wand) {
      case 'zweischalig': return { key: Q.baujahr >= 1984 ? 'zweischaligDaemm' : 'zweischalig', cm: 36 };
      case 'holz': return { key: alt ? 'fachwerkZiegel' : 'holzGedaemmt', cm: 24 };
      default: return { key: alt ? 'vollstein' : 'lochstein', cm: 36.5 };
    }
  }
  const feld = (id, wert) => { const el = $(id); el.value = String(wert); el.dispatchEvent(new Event('input', { bubbles: true })); };

  // Maßstab der gerade angezeigten Wand: gemessene Breite, sonst KI-Schätzung
  function massstab() {
    const modus2 = Q.breite ? 'width' : 'est';
    if (Q.breite) feld('autoW', Q.breite);
    const r = document.querySelector(`input[name=amode][value=${modus2}]`);
    r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function berechnen() {
    massstab();
    // Gebäude; Wandaufbau und Wandstärke gelten im einfachen Ablauf für alle Außenwände
    const w = wandEingabe();
    feld('sBaujahr', Q.baujahr); feld('sGeschosse', Q.geschosse);
    SU().waende().forEach((_, i) => SU().setzeWand(i, { konstr: w.key, dicke: (Q.dicke || w.cm) / 100 }));
    return window.LccUI ? window.LccUI.ergebnis() : null;
  }

  $('kZurueck').addEventListener('click', () => zeige('start'));
  $('kWeiter').addEventListener('click', () => {
    const erg = berechnen();
    if (!erg || !zulaessigeLcc(erg).length) { $('kErgebnis').innerHTML = '<p class="k-hinweis">Für dieses Gebäude konnten wir keine passende Variante berechnen. Bitte die Angaben prüfen.</p>'; zeige('ergebnis'); return; }
    ergebnis(erg);
  });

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
        <p>${ausFoto ? 'Aus Ihrem Foto' : 'Geschätzt'}: ${flaeche}. Herstellung, Austausch und Entsorgung über ${T} Jahre.</p></div>
        <div class="seg k-co2-zeit" role="radiogroup" aria-label="Zeitraum">${[30, 50].map((j) => `<label><input type="radio" name="kCo2Zeit" value="${j}"${j === T ? ' checked' : ''}><span>${j} Jahre</span></label>`).join('')}</div></div>
      ${ausFoto ? '' : '<p class="k-pflicht">Die Flächen stammen nicht aus dem Foto, sondern sind Beispielwerte. Für Ihr Haus bitte ein Foto auswerten.</p>'}
      ${diff >= 5 ? `<p class="k-co2-fazit"><b>${esc(imSatz(a).replace(/^./, (c) => c.toUpperCase()))}</b> verursacht rund <b>${diff} % weniger CO₂</b> als ${imSatz(b)}.</p>` : '<p class="k-co2-fazit">Beide Bauweisen liegen beim CO₂ etwa gleich auf.</p>'}
      <div class="k-co2-liste">${v.map(zeile).join('')}</div>
      <div class="k-co2-legende"><span><i class="k-co2-wand"></i>Wand (Dämmung und Verkleidung)</span><span><i class="k-co2-fen"></i>Neue Fenster (Kunststoff, 3-fach), bei beiden gleich</span></div>
    </section>`;
  }
  function co2Zeigen() {
    const el = $('kCo2'); if (!el) return;
    el.innerHTML = co2Block();
    el.querySelectorAll('input[name=kCo2Zeit]').forEach((r) => r.addEventListener('change', () => { co2Jahre = +r.value; co2Zeigen(); }));
  }

  function ergebnis(erg) {
    const st = window.AufmassUI.status(), san = window.SanierungUI.ergebnis();
    const genau = st.art === 'width' ? 'ca. ±5 %' : 'ca. ±15 %';
    const fuss = st.demo ? 'Beispielrechnung für ein Musterhaus mit vorgegebenen Flächen, kein echtes Foto. Für Ihr Haus brauchen Sie ein eigenes Foto.' : `Richtwerte, netto, Preisstand 2026 für Köln. Die Genauigkeit der Flächen liegt bei ${genau}. Für einen verbindlichen Preis brauchen Sie ein Angebot.`;
    const wand = { mauerwerk: 'Mauerwerk', zweischalig: 'zweischaliges Mauerwerk', holz: 'Holz oder Fachwerk' }[Q.wand] || 'Mauerwerk';
    $('kErgebnis').innerHTML = `
      <div class="k-kopf"><h2>Ihr Ergebnis</h2>
        <p>Für ${num(san.bezugsflaeche_m2)} m² Außenwand${san.waende && san.waende.length > 1 ? ` (${san.waende.length} Wände)` : ''}, Baujahr ${Q.baujahr}, ${Q.geschosse} Geschosse, ${wand}, Wandstärke ${num(Q.dicke, Q.dicke % 1 ? 1 : 0)} cm. Fenster sind in den Kosten nicht enthalten.</p></div>
      ${san.waende && san.waende.length > 1 ? `<p class="k-wand-liste">${san.waende.map((x) => `${esc(x.name)}: ${num(x.netto_m2)} m²`).join(' · ')}</p>` : ''}
      ${lccBlock(erg)}
      <div id="kCo2"></div>
      <p class="k-fuss">${fuss}</p>
      <div class="k-aktionen"><button type="button" class="btn" id="kAendern">Angaben ändern</button><button type="button" class="btn" id="kNeu">Neues Foto</button><button type="button" class="btn btn-quiet" id="kDetails">Alle Zahlen ansehen</button></div>`;
    $('kAendern').addEventListener('click', () => zeige('fragen'));
    $('kNeu').addEventListener('click', () => { $('snap').value = ''; $('file').value = ''; nurEineWand(); hatDaten = false; zeige('start'); });
    $('kDetails').addEventListener('click', () => { modus(true); const t = document.querySelector('.tabs [data-tab=tabLcc]'); if (t) t.click(); });
    co2Zeigen();
    zeige('ergebnis');
  }
})();
