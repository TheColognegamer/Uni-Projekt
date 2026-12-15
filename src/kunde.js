/* Einfacher Ablauf für Kunden: Foto -> ein paar Angaben -> Empfehlung.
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

  function zeige(s) {
    schritt = s;
    root.querySelectorAll('.k-step').forEach((el) => { el.hidden = el.dataset.step !== s; });
    const n = { start: 1, analyse: 1, fehler: 1, fragen: 2, ergebnis: 3 }[s];
    root.querySelectorAll('.k-dots li').forEach((li) => { const i = +li.dataset.n; li.classList.toggle('is-active', i === n); li.classList.toggle('is-done', i < n); });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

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
    const ok = Q.baujahr >= 1800 && Q.baujahr <= 2030 && Q.geschosse >= 1 && dickeOk && (!breitePflicht || Q.breite > 0);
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
    return window.KostenUI.ergebnis();
  }

  $('kWeiter').addEventListener('click', () => {
    const erg = berechnen();
    if (!erg || !erg.empfehlung.premium) { $('kErgebnis').innerHTML = '<p class="k-hinweis">Für dieses Gebäude konnten wir keine passende Variante berechnen. Bitte die Angaben prüfen.</p>'; zeige('ergebnis'); return; }
    ergebnis(erg);
  });

  // ---------- Schritt 3: Ergebnis ----------
  const BESCHREIBUNG = {
    wdvs: 'Dämmplatten werden auf die Wand geklebt und verputzt.',
    vhf: 'Dämmung mit einer belüfteten Holzverkleidung davor.',
  };
  const NAME = { 'wdvs-eps': 'Wärmedämmverbundsystem mit EPS', 'wdvs-mw': 'Wärmedämmverbundsystem mit Mineralwolle', 'wdvs-holzfaser': 'Wärmedämmverbundsystem mit Holzfaser',
    'vhf-eps': 'Vorgehängte Fassade mit EPS', 'vhf-mw': 'Vorgehängte Fassade mit Mineralwolle', 'vhf-holzfaser': 'Vorgehängte Fassade mit Holzfaser' };
  const STAERKEN = { dauer: 'langlebig', feuchte: 'feuchtigkeitsgeschützt', brand: 'nichtbrennbar', schall: 'gut gegen Lärm', sommer: 'gut gegen Sommerhitze', rueckbau: 'gut recycelbar', gewicht: 'leicht' };
  const TITEL = { premium: 'Beste Qualität', preisLeistung: 'Bestes Preis-Leistungs-Verhältnis', umwelt: 'Am umweltfreundlichsten' };
  const FARBE = { premium: 'var(--c-premium)', preisLeistung: 'var(--brand)', umwelt: 'var(--ok)' };

  function warum(k) {
    const top = Object.entries(k.qualitaet.noten).filter(([, n]) => n >= 4.5).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => STAERKEN[id]);
    return top.length ? top.join(', ').replace(/^./, (c) => c.toUpperCase()) + '.' : 'Ausgewogene Lösung.';
  }

  // Eine Karte je Variante: gewinnt sie mehrere Kategorien, trägt sie alle Titel; die dritte Karte ist dann die nächstbeste Alternative.
  function karte(titel, k, T) {
    const hinw = k.brandschutz && k.brandschutz.auflage ? '<p class="k-auflage">Mit Brandschutzauflage (Brandriegel).</p>' : '';
    const labels = titel.map((t) => `<span class="k-label" style="--c:${t.farbe}">${t.text}</span>`).join('');
    return `<article class="k-card" style="--c:${titel[0].farbe}">
      <div class="k-labels">${labels}</div>
      <h3>${esc(NAME[k.id] || k.name)}</h3>
      <p class="k-was">${BESCHREIBUNG[k.system]}</p>
      <p class="k-preis">ca. ${eur(k.invest.gesamt)}</p>
      <p class="k-preis-l">Kosten heute. Mit Pflege und Wartung ca. ${eur(k.lcc.gesamt)}.</p>
      <p class="k-co2"><b>${num(k.gwp[T].gesamt / 1000, 1)} t</b> CO₂ über ${T} Jahre</p>
      <p class="k-warum">${warum(k)}</p>
      ${hinw}
    </article>`;
  }

  function karten(e) {
    const T = e.zeitraum, liste = [];
    const add = (art, k, text) => {
      const vorhanden = liste.find((x) => x.k.id === k.id), t = { text: text || TITEL[art], farbe: FARBE[art] };
      if (vorhanden) vorhanden.titel.push(t); else liste.push({ k, titel: [t] });
    };
    add('premium', e.premium, null); add('preisLeistung', e.preisLeistung, null); add('umwelt', e.umwelt, null);
    // Doppelsieger: nächstbeste Alternative ergänzen, ehrlich benannt
    if (liste.length < 3 && e.alternative.umwelt) add('umwelt', e.alternative.umwelt, 'Alternative mit wenig CO₂');
    if (liste.length < 3 && e.alternative.preisLeistung) add('preisLeistung', e.alternative.preisLeistung, 'Alternative zum guten Preis');
    return liste.map((x) => karte(x.titel, x.k, T)).join('');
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
    const e = erg.empfehlung, st = window.AufmassUI.status(), san = window.SanierungUI.ergebnis();
    const genau = st.art === 'width' ? 'ca. ±5 %' : 'ca. ±15 %';
    const fuss = st.demo ? 'Beispielrechnung für ein Musterhaus mit vorgegebenen Flächen, kein echtes Foto. Für Ihr Haus brauchen Sie ein eigenes Foto.' : `Richtwerte, netto, Preisstand 2026 für Köln. Die Genauigkeit der Flächen liegt bei ${genau}. Für einen verbindlichen Preis brauchen Sie ein Angebot.`;
    const wand = { mauerwerk: 'Mauerwerk', zweischalig: 'zweischaliges Mauerwerk', holz: 'Holz oder Fachwerk' }[Q.wand] || 'Mauerwerk';
    $('kErgebnis').innerHTML = `
      <div class="k-kopf"><h2>Unsere Empfehlung für Ihr Haus</h2>
        <p>Für ${num(san.bezugsflaeche_m2)} m² Außenwand${san.waende && san.waende.length > 1 ? ` (${san.waende.length} Wände)` : ''}, Baujahr ${Q.baujahr}, ${Q.geschosse} Geschosse, ${wand}, Wandstärke ${num(Q.dicke, Q.dicke % 1 ? 1 : 0)} cm. Fenster sind nicht enthalten.</p></div>
      ${san.waende && san.waende.length > 1 ? `<p class="k-wand-liste">${san.waende.map((x) => `${esc(x.name)}: ${num(x.netto_m2)} m²`).join(' · ')}</p>` : ''}
      <div class="k-cards">${karten(e)}</div>
      <div id="kCo2"></div>
      <p class="k-fuss">${fuss}</p>
      <div class="k-aktionen"><button type="button" class="btn" id="kAendern">Angaben ändern</button><button type="button" class="btn" id="kNeu">Neues Foto</button><button type="button" class="btn btn-quiet" id="kDetails">Alle Zahlen ansehen</button></div>`;
    $('kAendern').addEventListener('click', () => zeige('fragen'));
    $('kNeu').addEventListener('click', () => { $('snap').value = ''; $('file').value = ''; nurEineWand(); zeige('start'); });
    $('kDetails').addEventListener('click', () => { modus(true); const t = document.querySelector('.tabs [data-tab=tabEmpfehlung]'); if (t) t.click(); });
    co2Zeigen();
    zeige('ergebnis');
  }
})();
