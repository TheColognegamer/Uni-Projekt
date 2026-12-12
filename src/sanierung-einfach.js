/* Einfache Ansicht „Sanierung“: Schritt für Schritt
 *   1 Gebäudedaten (Baujahr → Geschosse)
 *   2 Fassade: Außenwände anlegen, dann je Wand Wandstärke → Wandaufbau → Fläche und Fenster
 *   3 Fensterdaten (Fenstertyp für alle Wände)  4 Dämmung nach GModG (gesamt und je Wand)
 * Rechnet nicht selbst: schreibt in die Eingabefelder der Expertenansicht (sanierung-ui.js) und liest deren Ergebnis.
 * Beide Ansichten zeigen dadurch immer dieselben Werte. */
(function () {
  'use strict';
  const B = window.Bauphysik, S = window.SanierungUI;
  const $ = (id) => document.getElementById(id);
  const root = $('sanEinfach');
  if (!root || !B || !S) return;

  const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');
  const cm = (m) => fmt(m * 100, 0);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- Ansicht Einfach / Experte ----------
  const lese = () => { try { return localStorage.getItem('sanModus') || 'einfach'; } catch { return 'einfach'; } };
  function ansicht(m) {
    root.hidden = m !== 'einfach'; $('sanExperte').hidden = m === 'einfach';
    document.querySelectorAll('#sanModus button').forEach((b) => { const on = b.dataset.modus === m; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
    try { localStorage.setItem('sanModus', m); } catch { /* ohne Speicher ok */ }
    if (m === 'einfach') { vonExperte(); zeige(cur.s, cur.i); } else xZeige(xSchritt);
  }
  document.querySelectorAll('#sanModus button').forEach((b) => b.addEventListener('click', () => ansicht(b.dataset.modus)));

  // Direktaufruf …#sanierung: Expertenansicht der App, Reiter „Sanierung“, einfache Ansicht ab Baujahr
  function direkt() {
    if (location.hash !== '#sanierung') return;
    const mb = $('modeBtn');
    if (mb && !document.body.classList.contains('experte')) mb.click();
    const t = document.querySelector('.tabs [data-tab=tabSanierung]'); if (t) t.click();
    cur = { s: 'baujahr', i: 0 }; ansicht('einfach');
  }

  // ---------- Zustand ----------
  // Gebäude: gespiegelt aus den Feldern der Expertenansicht. Wände: aus SanierungUI (eine Liste für beide Ansichten).
  const Z = { baujahr: 1960, geschosse: 4, konstr: 'lochstein', rahmen: 'pvc', glas: 'dreifach' };
  const JMIN = 1800, JMAX = new Date().getFullYear(), DMIN = 10, DMAX = 100;
  const gesetzt = { baujahr: false, dicke: new Set() }; // leere Felder, bis der Nutzer selbst etwas einträgt (Wandstärke je Wand)
  $('wBaujahr').min = JMIN; $('wBaujahr').max = JMAX;
  const PHASE = { baujahr: 1, geschosse: 1, waende: 2, dicke: 2, aufbau: 2, flaeche: 2, fenster: 3, ergebnis: 4 };
  let cur = { s: 'baujahr', i: 0 };
  const W = () => S.waende();
  function liste() {
    const l = [{ s: 'baujahr' }, { s: 'geschosse' }, { s: 'waende' }];
    W().forEach((w, i) => { l.push({ s: 'dicke', i }, { s: 'aufbau', i }, { s: 'flaeche', i }); });
    return l.concat([{ s: 'fenster' }, { s: 'ergebnis' }]);
  }
  const pos = () => liste().findIndex((x) => x.s === cur.s && (x.i === undefined || x.i === cur.i));

  const feld = (id, wert) => { const el = $(id); if (!el || el.value === String(wert)) return; el.value = String(wert); el.dispatchEvent(new Event('input', { bubbles: true })); };
  const dickeText = (m) => fmt(m * 100, Math.round(m * 1000) % 10 ? 1 : 0);
  const fensterGleich = (n, b, h) => (b > 0 && h > 0 ? Array.from({ length: Math.max(0, Math.round(n) || 0) }, () => ({ b, h })) : []);
  function vonExperte() {
    Z.baujahr = Math.round(+$('sBaujahr').value) || Z.baujahr;
    Z.geschosse = Math.round(+$('sGeschosse').value) || Z.geschosse;
    const f = (S.ergebnis() || {}).fenster; if (f && f.wahl) { Z.rahmen = f.wahl.rahmen; Z.glas = f.wahl.verglasung; }
    $('wBaujahr').value = gesetzt.baujahr ? Z.baujahr : '';
    $('wGeschosse').textContent = Z.geschosse;
    if (cur.i >= W().length) cur = { s: 'waende', i: 0 };
  }
  function setzeKonstr(key) {
    Z.konstr = key;
    const r = document.querySelector(`input[name=sKonstr][value=${key}]`);
    if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
  }
  const sGkAuto = () => { const g = $('sGk'); if (g && g.value !== 'auto') { g.value = 'auto'; g.dispatchEvent(new Event('input', { bubbles: true })); } };

  // ---------- Navigation ----------
  function zeige(s, i) {
    if (typeof s === 'object') ({ s, i } = s);
    cur = { s, i: i === undefined ? (PHASE[s] === 2 && s !== 'waende' ? Math.min(cur.i, W().length - 1) : cur.i) : i };
    if (['dicke', 'aufbau', 'flaeche'].includes(s) && S.aktiverIndex() !== cur.i) S.aktiviere(cur.i);
    root.querySelectorAll('.sw-step').forEach((el) => { el.hidden = el.dataset.step !== s; });
    const n = PHASE[s];
    root.querySelectorAll('.sw-dots li').forEach((li) => { const k = +li.dataset.n; li.classList.toggle('is-active', k === n); li.classList.toggle('is-done', k < n); });
    $('wZurueck').style.visibility = pos() === 0 ? 'hidden' : 'visible';
    $('wWeiter').hidden = s === 'ergebnis'; $('wWeiter').disabled = false;
    $('wWeiter').textContent = s === 'fenster' ? 'Dämmung berechnen' : s === 'flaeche' && cur.i < W().length - 1 ? 'Nächste Außenwand' : 'Weiter';
    ({ baujahr: zBaujahr, geschosse: zGeschosse, waende: zWaende, dicke: zDicke, aufbau: zAufbau, flaeche: zFlaeche, fenster: zFenster, ergebnis: zErgebnis })[s]();
    const fokus = { baujahr: 'wBaujahr', dicke: 'wDicke' }[s];
    if (fokus && !root.hidden) setTimeout(() => { const el = $(fokus); if (el && document.activeElement !== el) el.focus({ preventScroll: true }); }, 60);
    const top = root.getBoundingClientRect().top + window.scrollY - 80;
    if (!root.hidden && window.scrollY > top) window.scrollTo({ top, behavior: 'smooth' });
  }
  const jahr = () => { const v = $('wBaujahr').value.trim(); return v === '' ? NaN : Math.round(+v); };
  const dicke = () => { const v = String($('wDicke').value).trim().replace(',', '.'); return v === '' ? NaN : +v; };
  function wandOk(i) { const r = S.ergebnis(); const rw = r && r.waende && r.waende[i]; return !!rw && rw.netto_m2 > 0 && !rw.fehler.length; }
  function gueltig(s) {
    if (s === 'baujahr') { const j = jahr(); return j >= JMIN && j <= JMAX; }
    if (s === 'dicke') { const d = dicke(); return d >= DMIN && d <= DMAX; }
    if (s === 'flaeche') return wandOk(cur.i);
    return true;
  }
  function weiter() { if (!gueltig(cur.s)) return; const l = liste(), k = pos(); if (k < l.length - 1) zeige(l[k + 1]); }
  function zurueck() { const l = liste(), k = pos(); if (k > 0) zeige(l[k - 1]); }
  $('wWeiter').addEventListener('click', weiter);
  $('wZurueck').addEventListener('click', zurueck);
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input[type=number]') && !e.target.closest('.fl-liste')) { e.preventDefault(); weiter(); } });
  root.querySelectorAll('.sw-dots li').forEach((li) => li.addEventListener('click', () => {
    if (!li.classList.contains('is-done')) return;
    zeige(liste().find((x) => PHASE[x.s] === +li.dataset.n));
  }));
  // Kopfzeile je Wand
  const wandKopf = (frage) => { const w = W()[cur.i]; return `Fassade · ${esc(w.anzeigename)} (Wand ${cur.i + 1} von ${W().length}) · Frage ${frage} von 3`; };

  // ---------- 1a Baujahr ----------
  const TYPISCH = (j) => j < 1919 ? ['vollstein', 'fachwerkZiegel', 'fachwerkLehm'] : j < 1949 ? ['vollstein', 'zweischalig'] : j < 1958 ? ['vollstein', 'lochstein', 'sonstige']
    : j < 1979 ? ['lochstein', 'zweischalig', 'sonstige'] : ['lochstein', 'zweischaligDaemm', 'holzGedaemmt'];
  const KLASSENTEXT = { 'bis 1918': 'Gründerzeit: meist Vollziegel oder Fachwerk.', '1919–1948': 'Zwischenkriegszeit: meist Vollziegel, teils zweischalig.',
    '1949–1957': 'Wiederaufbau: Vollziegel, Trümmersplitt- und erste Hohlblocksteine.', '1958–1968': 'Typischer Nachkriegsbau: Hochlochziegel und Bims-Hohlblocksteine.',
    '1969–1978': 'Vor der ersten Wärmeschutzverordnung: Hochlochziegel, Bims, zweischalig.', '1979–1983': 'Erste Wärmeschutzverordnung: etwas besser gedämmte Wände.',
    '1984–1994': 'Zweite Wärmeschutzverordnung.', '1995–2001': 'Dritte Wärmeschutzverordnung.', 'ab 2002': 'Energieeinsparverordnung: Wände bereits gut gedämmt.' };
  function zBaujahrEingabe() {
    const j = jahr();
    if (j >= JMIN && j <= JMAX) { Z.baujahr = j; gesetzt.baujahr = true; feld('sBaujahr', j); }
    zBaujahr();
  }
  $('wBaujahr').addEventListener('input', zBaujahrEingabe);
  function zBaujahr() {
    const j = jahr(), ok = j >= JMIN && j <= JMAX;
    $('wWeiter').disabled = !ok;
    if (!ok) {
      $('wKlasse').innerHTML = (Number.isFinite(j) ? '<b>Dieses Baujahr ist nicht möglich.</b> ' : '')
        + `Hinweis: Möglich sind Baujahre von <b>${JMIN}</b> bis <b>${JMAX}</b>.`;
      return;
    }
    const k = B.baualtersklasse(j);
    $('wKlasse').innerHTML = `Baualtersklasse <b>${k.text}</b>. ${KLASSENTEXT[k.text] || ''}`
      + (j < 1950 || j > 1970 ? ' <br>Das Tool ist auf Bestand von 1950 bis 1970 ausgelegt, rechnet aber auch andere Baujahre.' : '');
  }

  // ---------- 1b Geschosse ----------
  root.querySelectorAll('[data-sg]').forEach((b) => b.addEventListener('click', () => {
    Z.geschosse = Math.min(40, Math.max(1, Z.geschosse + +b.dataset.sg));
    $('wGeschosse').textContent = Z.geschosse; sGkAuto(); feld('sGeschosse', Z.geschosse); zGeschosse();
  }));
  function hausSvg(n) {
    const sichtbar = Math.min(n, 10), gh = 14, w = 110, x0 = 25, h = sichtbar * gh, top = 18, y0 = top + 24, boden = y0 + h;
    let s = `<svg viewBox="0 0 160 ${boden + 22}"><path class="d" d="M${x0 - 6} ${y0}L${x0 + w / 2} ${top}L${x0 + w + 6} ${y0}"/>`;
    for (let i = 0; i < sichtbar; i++) {
      const y = y0 + i * gh;
      s += `<rect class="g" x="${x0}" y="${y + 1}" width="${w}" height="${gh - 2}" rx="2"/>`;
      for (let k = 0; k < 4; k++) s += `<rect x="${x0 + 10 + k * 25}" y="${y + 4}" width="12" height="6" rx="1" fill="var(--surface)"/>`;
    }
    if (n > 10) s += `<text x="${x0 + w / 2}" y="${y0 - 2}" text-anchor="middle" style="fill:var(--fg-3)">… ${n} Geschosse</text>`;
    const y7 = boden - Math.min(h, ((7 - B.EG_HOEHE) / B.GESCHOSSHOEHE + 1) * gh);
    if (n > 1) s += `<path class="h7" d="M8 ${y7}H152"/><text x="150" y="${y7 - 3}" text-anchor="end">7 m</text>`;
    return s + `<path class="boden" d="M6 ${boden}H154"/></svg>`;
  }
  const GK_TEXT = { gk13: 'Alle drei Dämmstoffe sind brandschutztechnisch möglich.',
    gk45: 'Ab hier gelten strengere Brandschutzregeln: Bei der Vorhangfassade nur nichtbrennbare Dämmung, beim WDVS mit EPS sind Brandriegel nötig.',
    hochhaus: 'Hochhaus: Es sind nur nichtbrennbare Dämmstoffe zulässig.' };
  function zGeschosse() {
    $('wGeschosse').textContent = Z.geschosse;
    $('wHaus').innerHTML = hausSvg(Z.geschosse);
    const g = B.gebaeudeklasse(Z.geschosse);
    $('wGk').innerHTML = `Oberstes Geschoss ca. <b>${fmt(g.hoehe, 1)} m</b> über Gelände → <b>${g.name}</b>. ${GK_TEXT[g.key]}`;
  }

  // ---------- 2 Außenwände anlegen ----------
  function zWaende() {
    const l = W();
    $('wWandListe').innerHTML = l.map((w, i) => `<div class="sw-wzeile"><span class="sw-wnr">${i + 1}</span>`
      + `<span class="field"><input type="text" data-wname="${i}" value="${esc(w.name)}" placeholder="Außenwand ${i + 1}" list="wandNamen" maxlength="40" aria-label="Name Außenwand ${i + 1}"></span>`
      + `<span class="small">${w.quelle === 'aufmass' ? 'Foto-Aufmaß' : ''}</span>`
      + (l.length > 1 ? `<button type="button" class="btn btn-quiet btn-sm" data-wweg="${i}">Entfernen</button>` : '') + '</div>').join('');
    $('wWandInfo').innerHTML = `<b>${l.length} ${l.length === 1 ? 'Außenwand' : 'Außenwände'}</b>. Namen sind frei wählbar (Vorschläge: Straßenseite, Hofseite, Giebel). Neue Wände übernehmen zunächst Wandaufbau und -stärke der vorherigen Wand.`;
  }
  $('wWandListe').addEventListener('input', (e) => { const t = e.target; if (t.dataset.wname !== undefined) S.setzeWand(+t.dataset.wname, { name: t.value }); });
  $('wWandListe').addEventListener('click', (e) => { const b = e.target.closest('[data-wweg]'); if (!b) return; const i = +b.dataset.wweg; const id = W()[i].id; S.entferneWand(i); gesetzt.dicke.delete(id); zWaende(); });
  $('wWandNeu').addEventListener('click', () => { S.aktiviere(W().length - 1); S.neueWand(); zWaende(); const inp = $('wWandListe').querySelector(`[data-wname="${W().length - 1}"]`); if (inp) inp.focus(); });

  // ---------- 2a Wandstärke (je Wand) ----------
  function zDickeEingabe() {
    const d = dicke();
    if (d >= DMIN && d <= DMAX) { gesetzt.dicke.add(W()[cur.i].id); S.setzeWand(cur.i, { dicke: d / 100 }); }
    zDicke(true);
  }
  $('wDicke').addEventListener('input', zDickeEingabe);
  function zDicke(ausEingabe) {
    const w = W()[cur.i];
    $('wDickeEyebrow').innerHTML = wandKopf(1);
    if (!ausEingabe) $('wDicke').value = gesetzt.dicke.has(w.id) ? Math.round(w.dicke * 1000) / 10 : '';
    const v = W()[0];
    $('wDickeWie').innerHTML = cur.i > 0 && gesetzt.dicke.has(v.id) ? `<button type="button" data-dwie="1">Wie ${esc(v.anzeigename)}: ${dickeText(v.dicke)} cm</button>` : '';
    const d = dicke(), ok = d >= DMIN && d <= DMAX;
    $('wWeiter').disabled = !ok;
    $('wDickeInfo').innerHTML = (Number.isFinite(d) && !ok ? '<b>Diese Wandstärke ist nicht möglich.</b> ' : '')
      + `Hinweis: Möglich sind Wandstärken von <b>${DMIN}</b> bis <b>${DMAX} cm</b>. Typisch für 1950 bis 1970 sind 24 bis 38 cm.`;
  }
  $('wDickeWie').addEventListener('click', () => { $('wDicke').value = Math.round(W()[0].dicke * 1000) / 10; zDickeEingabe(); });

  // ---------- 2b Wandaufbau ----------
  const ICON = {
    lochstein: '<rect class="ws-stein" x="4" y="6" width="22" height="20" rx="1"/><rect class="ws-stein" x="30" y="6" width="22" height="20" rx="1"/><rect class="ws-stein" x="4" y="30" width="22" height="20" rx="1"/><rect class="ws-stein" x="30" y="30" width="22" height="20" rx="1"/>'
      + [9, 15, 21, 35, 41, 47].map((x) => [11, 17, 35, 41].map((y) => `<rect class="ws-loch" x="${x - 2}" y="${y - 2}" width="4" height="4" rx="1"/>`).join('')).join(''),
    vollstein: [0, 1, 2, 3].map((r) => [0, 1, 2].map((c) => `<rect class="ws-stein" x="${(r % 2 ? -8 : 4) + c * 24}" y="${6 + r * 11}" width="22" height="9" rx="1"/>`).join('')).join('') + '<rect x="0" y="0" width="4" height="56" fill="var(--surface)"/><rect x="52" y="0" width="4" height="56" fill="var(--surface)"/>',
    zweischalig: '<rect class="ws-stein" x="6" y="6" width="22" height="44" rx="1"/><rect class="ws-klinker" x="36" y="6" width="13" height="44" rx="1"/><path class="ws-linie" d="M36 17h13M36 28h13M36 39h13"/>',
    zweischaligDaemm: '<rect class="ws-stein" x="6" y="6" width="22" height="44" rx="1"/><rect class="ws-daemm" x="28" y="6" width="8" height="44"/><path class="ws-linie" d="M28 10l8 5-8 5 8 5-8 5 8 5-8 5 8 5"/><rect class="ws-klinker" x="37" y="6" width="13" height="44" rx="1"/><path class="ws-linie" d="M37 17h13M37 28h13M37 39h13"/>',
    sonstige: '<rect class="ws-beton" x="6" y="6" width="44" height="44" rx="2"/><text x="28" y="36" text-anchor="middle" class="ws-frage">?</text>',
    holzGedaemmt: '<rect class="ws-daemm" x="6" y="6" width="44" height="44"/><path class="ws-linie" d="M10 10l8 6-8 6 8 6-8 6 8 6-8 6M34 10l8 6-8 6 8 6-8 6 8 6-8 6"/><rect class="ws-holz" x="22" y="6" width="8" height="44"/><rect class="ws-holz" x="4" y="6" width="3" height="44"/><rect class="ws-holz" x="49" y="6" width="3" height="44"/>',
    fachwerkLehm: '<rect class="ws-lehm" x="6" y="6" width="44" height="44"/><path class="ws-holz" d="M6 6h44v5H6zM6 45h44v5H6zM6 6h5v44H6zM45 6h5v44h-5zM25.5 6h5v44h-5z"/><path class="ws-holz" d="M11 43 25.5 15v7L13 45z"/>',
    fachwerkZiegel: '<rect class="ws-klinker" x="6" y="6" width="44" height="44"/><path class="ws-linie" d="M11 18h14M11 29h14M11 40h14M31 18h14M31 29h14M31 40h14"/><path class="ws-holz" d="M6 6h44v5H6zM6 45h44v5H6zM6 6h5v44H6zM45 6h5v44h-5zM25.5 6h5v44h-5z"/>',
    holzSonstige: [0, 1, 2, 3, 4].map((i) => `<rect class="ws-holz" x="6" y="${6 + i * 9}" width="44" height="8" rx="1"/>`).join(''),
  };
  const GRUPPEN = { massiv: 'Gemauert / Beton', holz: 'Holz / Fachwerk' };
  function wandKacheln(baujahr, dickeM, konstr, name) {
    const typ = TYPISCH(baujahr);
    return Object.entries(GRUPPEN).map(([g, titel]) => `<div class="sw-gruppe"><p>${titel}</p><div class="sw-gitter">`
      + Object.entries(B.WANDKONSTRUKTIONEN).filter(([, v]) => v.gruppe === g).map(([k, v]) => {
        let u = null, ersatz = false;
        try { const w = B.bestandswand(baujahr, k, dickeM); u = w.u; ersatz = w.konstruktion !== k; } catch { /* Eingabe ungültig */ }
        const kurz = v.name.replace(/:.*/, ''), zusatz = v.name.includes(':') ? v.name.replace(/^[^:]*:\s*/, '') : '';
        return `<label class="sw-wand"><input type="radio" name="${name}" value="${k}"${k === konstr ? ' checked' : ''}>`
          + `<svg viewBox="0 0 56 56" aria-hidden="true">${ICON[k] || ''}</svg>`
          + `<span><b>${esc(kurz)}</b>${zusatz ? `<small>${esc(zusatz)}</small>` : ''}<small>${esc(v.laie)}</small>`
          + `<span class="meta"><span class="sw-pill">U-Wert ${u == null ? '–' : fmt(u, 2)}</span>`
          + (typ.includes(k) ? `<span class="sw-pill typ">typisch für ${baujahr}</span>` : '')
          + (ersatz ? '<span class="sw-pill ersatz" title="Für diese Baualtersklasse enthält die amtliche Tabelle keinen Wert; es wird ein Ersatzwert verwendet.">Ersatzwert</span>' : '')
          + '</span></span></label>';
      }).join('') + '</div></div>').join('')
      + '<p class="sw-fuss">U-Werte: amtliche Pauschalwerte nach Bekanntmachung zur Datenaufnahme im Wohngebäudebestand (2020), Tabelle 2.</p>';
  }

  function zAufbau() {
    const w = W()[cur.i];
    $('wAufbauEyebrow').innerHTML = wandKopf(2);
    const v = W()[0];
    $('wAufbauWie').innerHTML = cur.i > 0 ? `<button type="button" data-awie="1"${v.konstr === w.konstr ? ' class="on"' : ''}>Wie ${esc(v.anzeigename)}: ${esc(B.WANDKONSTRUKTIONEN[v.konstr].name.replace(/:.*/, ''))}</button>` : '';
    $('wAufbau').innerHTML = wandKacheln(Z.baujahr, w.dicke, w.konstr, 'wKonstr');
  }
  $('wAufbau').addEventListener('change', (e) => { if (e.target.name === 'wKonstr') S.setzeWand(cur.i, { konstr: e.target.value }); });
  $('wAufbauWie').addEventListener('click', () => { S.setzeWand(cur.i, { konstr: W()[0].konstr }); zAufbau(); });

  // ---------- 2c Fläche und Fenster (je Wand) ----------
  function zFlaeche(nurInfo) {
    const w = W()[cur.i], aufm = w.quelle === 'aufmass';
    $('wFlaecheEyebrow').innerHTML = wandKopf(3);
    $('wFlaecheTitel').textContent = `Fläche und Fenster: ${w.anzeigename}`;
    if (!nurInfo) {
      $('wFassade').value = w.fassade; $('wFassade').disabled = aufm;
      ['wAnz', 'wB', 'wH'].forEach((id) => { $(id).disabled = aufm; });
      $('wAnz').value = w.fenster.length; if (w.fenster.length) { $('wB').value = w.fenster[0].b; $('wH').value = w.fenster[0].h; } else { $('wB').value = 1.2; $('wH').value = 1.4; }
      S.fensterEditor($('wFensterListe'), cur.i);
    }
    $('wAufmassWeg').hidden = !aufm;
    $('wQuelle').textContent = aufm ? 'Flächen und Fenster stammen aus dem Foto-Aufmaß.' : 'Noch kein Foto: Werte sind geschätzt.';
    const r = S.ergebnis(), rw = r && r.waende && r.waende[cur.i];
    const ok = wandOk(cur.i);
    $('wWeiter').disabled = !ok;
    $('wFlaecheInfo').innerHTML = !rw ? '' : rw.fehler.length ? '<b>Bitte prüfen:</b> ' + esc(rw.fehler.join(' '))
      : `Fassade ${fmt(rw.brutto_m2, 1)} m² − ${rw.fenster.length} Fenster ${fmt(rw.fenster_m2, 1)} m² = <b>Wand netto ${fmt(rw.netto_m2, 1)} m²</b>, die gedämmt wird.`;
  }
  $('wFassade').addEventListener('input', () => { const v = parseFloat(String($('wFassade').value).replace(',', '.')); if (v > 0) S.setzeWand(cur.i, { fassade: v }); zFlaeche(true); });
  ['wAnz', 'wB', 'wH'].forEach((id) => $(id).addEventListener('input', () => {
    const n = parseFloat($('wAnz').value), b = parseFloat(String($('wB').value).replace(',', '.')), h = parseFloat(String($('wH').value).replace(',', '.'));
    if (!(n >= 0) || !(b > 0) || !(h > 0)) return;
    S.setzeWand(cur.i, { fenster: fensterGleich(n, b, h) }); S.fensterEditor($('wFensterListe'), cur.i); zFlaeche(true);
  }));
  $('wAufmessen').addEventListener('click', () => S.aufmessen(cur.i));
  $('wAufmassWeg').addEventListener('click', () => { S.setzeWand(cur.i, { quelle: 'annahme' }); zFlaeche(); });

  // ---------- 3 Fensterdaten ----------
  const RAHMEN_ICON = {
    pvc: '<rect x="4" y="3" width="26" height="28" rx="2" fill="#f4f4f2" stroke="var(--fg-3)" stroke-width="2.5"/><rect x="9" y="8" width="16" height="18" fill="color-mix(in srgb, var(--c-facade) 20%, transparent)"/>',
    holz: '<rect x="4" y="3" width="26" height="28" rx="2" fill="#a8743f" stroke="#7a5128" stroke-width="2"/><rect x="9" y="8" width="16" height="18" fill="color-mix(in srgb, var(--c-facade) 22%, var(--surface))"/>',
    holzalu: '<rect x="3" y="2" width="28" height="30" rx="2" fill="#9aa0a6"/><rect x="6" y="5" width="22" height="24" rx="1" fill="#a8743f"/><rect x="10" y="9" width="14" height="16" fill="color-mix(in srgb, var(--c-facade) 22%, var(--surface))"/>',
  };
  const RAHMEN_TXT = { pvc: 'Günstig, pflegeleicht', holz: 'Natürlich, braucht Anstrich', holzalu: 'Holz innen, Alu-Wetterschutz außen' };
  const GLAS_ICON = { zweifach: '<path d="M12 4v26M20 4v26" stroke="var(--c-facade)" stroke-width="2.5"/>', dreifach: '<path d="M9 4v26M17 4v26M25 4v26" stroke="var(--c-facade)" stroke-width="2.5"/>' };
  const GLAS_TXT = { zweifach: 'Zwei Scheiben, Ug ≈ 1,1', dreifach: 'Drei Scheiben, Ug ≈ 0,6 – heute Standard' };
  const rahmenKacheln = (name) => Object.entries(B.RAHMEN).map(([k, v]) => `<label class="sw-kachel"><input type="radio" name="${name}" value="${k}"><svg viewBox="0 0 34 34" aria-hidden="true">${RAHMEN_ICON[k]}</svg><b>${esc(v.name.replace(' (Kunststoff)', ''))}${k === 'pvc' ? ' (Kunststoff)' : ''}</b><small>${RAHMEN_TXT[k]}</small></label>`).join('');
  const glasKacheln = (name) => Object.entries(B.VERGLASUNG).map(([k, v]) => `<label class="sw-kachel"><input type="radio" name="${name}" value="${k}"><svg viewBox="0 0 34 34" aria-hidden="true">${GLAS_ICON[k]}</svg><b>${v.name}-Verglasung</b><small>${GLAS_TXT[k]}</small><small class="uw" data-glas="${k}"></small></label>`).join('');
  $('wRahmen').innerHTML = rahmenKacheln('wRahmen'); $('wGlas').innerHTML = glasKacheln('wGlas');
  root.addEventListener('change', (e) => {
    if (e.target.name === 'wRahmen') { Z.rahmen = e.target.value; S.waehleFenster(Z.rahmen, Z.glas); }
    if (e.target.name === 'wGlas') { Z.glas = e.target.value; S.waehleFenster(Z.rahmen, Z.glas); }
  });
  function zFenster() {
    const r = S.ergebnis() || {};
    const f = r.fenster;
    $('wFlaechen').innerHTML = `<span><b>${f ? f.anzahl : 0} Fenster</b> an ${W().length} ${W().length === 1 ? 'Außenwand' : 'Außenwänden'}, zusammen <b>${fmt(f ? f.flaeche : 0, 1)} m²</b></span>`
      + `<span class="tag">${r.flaechen && r.flaechen.quelle === 'aufmass' ? 'aus dem Aufmaß' : r.flaechen && r.flaechen.quelle === 'teilweise' ? 'teils Aufmaß, teils geschätzt' : 'geschätzt'}</span>`;
    root.querySelectorAll('input[name=wRahmen]').forEach((i) => { i.checked = i.value === Z.rahmen; });
    root.querySelectorAll('input[name=wGlas]').forEach((i) => { i.checked = i.value === Z.glas; });
    root.querySelectorAll('#wGlas .uw').forEach((el) => {
      const o = f && f.optionen.find((x) => x.rahmen === Z.rahmen && x.verglasung === el.dataset.glas);
      el.innerHTML = o ? `Mit diesem Rahmen: U<sub>w</sub> ${fmt(o.uwNeu)} ${o.erfuellt ? '✓' : '✗'}` : '';
    });
    const g = f && f.gewaehlt;
    $('wFensterWert').innerHTML = !g ? '<span class="txt">Keine Fenster angegeben.</span>'
      : `<span class="zahl">U<sub>w</sub> ${fmt(g.uwNeu)}<small>W/(m²K)</small></span>`
        + `<span class="badge ${g.erfuellt ? 'ok' : 'bad'}">${g.erfuellt ? 'zulässig nach GModG' : 'nicht zulässig (über 1,3)'}</span>`
        + `<span class="txt">${g.erfuellt ? 'Jedes Fenster aller Wände hält den Höchstwert ein.' : 'Mindestens ein Fenster liegt über 1,3. Kleine Fenster mit 2-fach-Verglasung schaffen den Wert oft nicht – 3-fach wählen.'}</span>`;
  }

  // ---------- 4 Dämmung nach GModG ----------
  const platte = (x) => (x.dMin === x.dMax ? cm(x.d) : cm(x.dMin) + '–' + cm(x.dMax));
  function badge(x) {
    const bs = x.brandschutz;
    if (!bs.zulaessig) return '<span class="badge bad">nicht zulässig</span>';
    return bs.auflage ? '<span class="badge warn">zulässig mit Auflage</span>' : '<span class="badge ok">zulässig</span>';
  }
  function systemKarte(r, sys) {
    const v = r.varianten.filter((x) => x.system === sys), uk = r.unterkonstruktion_vhf;
    const kopf = sys === 'wdvs'
      ? '<div><h4>Wärmedämmverbundsystem (WDVS)</h4><p class="unter">Dämmplatten direkt auf die Wand, darauf Putz.</p></div>'
      : `<div><h4>Vorhangfassade, hinterlüftet</h4><p class="unter">Dämmung, Luftschicht, Bekleidung auf Unterkonstruktion.</p></div>
         <div class="seg" role="group" aria-label="Unterkonstruktion">${Object.entries(B.UNTERKONSTRUKTION).map(([k, u]) => `<button type="button" data-uk="${k}" class="${k === uk ? 'active' : ''}">${u.name.replace('-Unterkonstruktion', '')}</button>`).join('')}</div>`;
    return `<div class="sw-system"><div class="sw-system-kopf">${kopf}</div><ul class="sw-daemm">`
      + v.map((x) => {
        const bs = x.brandschutz, ok = bs.zulaessig;
        const grund = !ok ? `<p class="grund">${esc(bs.grund)}</p>` : bs.auflage ? `<p class="grund auflage">Auflage: ${esc(bs.auflage)}</p>` : '';
        return `<li class="${ok ? '' : 'nein'}"><div class="z1"><span class="name">${B.DAEMMSTOFFE[x.daemmstoff].name}</span>`
          + `<span class="platte">${platte(x)} cm<small> Platte</small></span></div>`
          + `<div class="sw-balken" aria-hidden="true"><i style="width:${Math.min(100, x.dMax / 0.30 * 100).toFixed(0)}%"></i></div>`
          + `<div class="z2">${badge(x)}<span>U neu ${x.proWand.length > 1 ? 'Ø ' : ''}${fmt(x.uNeu, 3)}</span><span>${fmt(x.volumen_m3, 1)} m³ gesamt</span></div>${grund}</li>`;
      }).join('') + '</ul></div>';
  }
  function wandKarte(w, f) {
    const zul = w.varianten.filter((v) => v.brandschutz.zulaessig);
    return `<div class="sw-wkarte"><div class="sw-wkarte-kopf"><h4>${w.nr} · ${esc(w.name)}</h4><span class="tag">${w.quelle === 'aufmass' ? 'Foto-Aufmaß' : 'geschätzt'}</span></div>
      <p class="sw-wfakten">${w.bestand ? esc(B.WANDKONSTRUKTIONEN[w.bestand.konstruktion].name.replace(/:.*/, '')) : '–'} · Wandstärke <b>${dickeText(w.dicke_m)} cm</b> · U-Wert ${w.bestand ? fmt(w.bestand.u, 2) : '–'} · Fassade ${fmt(w.brutto_m2, 1)} m² · Wand netto <b>${w.netto_m2 > 0 ? fmt(w.netto_m2, 1) : '–'} m²</b></p>
      ${w.fehler.length ? `<p class="sw-fehler">${esc(w.fehler.join(' '))}</p>` : ''}
      <div class="sw-wplatten">${zul.map((v) => `<span class="sw-pill">${v.system === 'wdvs' ? 'WDVS' : 'VHF'} ${B.DAEMMSTOFFE[v.daemmstoff].name}: <b>${cm(v.d)} cm</b></span>`).join('')}</div>
      ${w.fenster.length ? `<table class="sw-wfenster"><thead><tr><th>Fenster</th><th>Breite × Höhe</th><th>Fläche</th><th>U<sub>w</sub></th></tr></thead><tbody>
        ${w.fenster.map((x, k) => { const e = w.fensterGewaehlt && w.fensterGewaehlt.einzeln[k]; return `<tr><td>${k + 1}</td><td>${fmt(x.b)} × ${fmt(x.h)} m</td><td>${fmt(x.b * x.h)} m²</td><td class="${e && e.uw > B.ANFORDERUNG.fenster.uMax ? 'bad' : ''}">${e ? fmt(e.uw) : '–'}</td></tr>`; }).join('')}
        </tbody><tfoot><tr><td colspan="2">${w.fenster.length} Fenster</td><td>${fmt(w.fenster_m2)} m²</td><td></td></tr></tfoot></table>` : '<p class="small">Keine Fenster an dieser Wand.</p>'}
    </div>`;
  }
  function zErgebnis() {
    const r = S.ergebnis();
    const el = $('wErgebnis');
    if (!r || !r.varianten || !r.wand) { el.innerHTML = `<p class="sw-fehler">Noch kein Ergebnis: ${esc((r && r.fehler && r.fehler.join(' ')) || 'Eingaben prüfen.')}</p>`; return; }
    const zul = r.varianten.filter((x) => x.brandschutz.zulaessig);
    const dMin = Math.min(...zul.map((x) => x.dMin)), dMax = Math.max(...zul.map((x) => x.dMax));
    const gk = B.GEBAEUDEKLASSEN[r.gebaeude.gebaeudeklasse];
    const f = r.fenster, g = f && f.gewaehlt;
    const hinweise = [...new Set([...(r.wand.hinweise || []), ...r.varianten.flatMap((x) => x.warnungen)])];
    const uText = r.wand.uMin === r.wand.uMax ? fmt(r.wand.u, 1) : `${fmt(r.wand.uMin, 1)}–${fmt(r.wand.uMax, 1)}`;
    el.innerHTML = `<div class="sw-kopf"><p class="eyebrow">Dämmung nach GModG</p><h3>Das braucht Ihre Fassade</h3>
        <p class="sw-lead">Baujahr ${r.gebaeude.baujahr}, ${r.gebaeude.geschosse} Geschosse, ${r.waende.length} ${r.waende.length === 1 ? 'Außenwand' : 'Außenwände'} mit zusammen ${fmt(r.bezugsflaeche_m2, 1)} m² Wand netto.
        Ziel nach GModG Anlage 7: jede Außenwand U ≤ 0,24, jedes Fenster U<sub>w</sub> ≤ 1,3 W/(m²K).</p></div>
      ${r.fehler.length ? `<p class="sw-fehler">${esc(r.fehler.join(' '))}</p>` : ''}
      <div class="sw-kpis">
        <div class="sw-kpi"><span>Außenwände</span><b>${r.waende.length}</b><span>${fmt(r.bezugsflaeche_m2, 1)} m² Wand netto</span></div>
        <div class="sw-kpi"><span>U-Wert Wand</span><b>${uText}<span class="pfeil">→</span><span class="gut">≤ 0,24</span></b><span>heute → nach Sanierung</span></div>
        <div class="sw-kpi"><span>Dämmplatten (zulässig)</span><b>${zul.length ? (dMin === dMax ? cm(dMin) : cm(dMin) + '–' + cm(dMax)) + ' cm' : '–'}</b><span>${zul.length} von ${r.varianten.length} Varianten</span></div>
        <div class="sw-kpi"><span>Gebäudeklasse</span><b>${gk.kurz}</b><span>${r.gebaeude.geschosse} Geschosse</span></div>
        <div class="sw-kpi sw-kpi-breit"><span>Gewähltes Fenster (alle Wände)</span><b>${g ? esc(B.RAHMEN[g.rahmen].name.replace(' (Kunststoff)', '')) + ', ' + B.VERGLASUNG[g.verglasung].name : '–'}</b><span>${g ? f.anzahl + ' Fenster, ' + fmt(f.flaeche, 1) + ' m² · U<sub>w</sub> ' + fmt(g.uwNeu) + ' · ' + (g.erfuellt ? 'zulässig' : 'nicht zulässig') : 'keine Fenster angegeben'}</span></div>
      </div>
      <p class="sw-abschnitt">Dämmsysteme und Dämmstoffe für das ganze Gebäude (${zul.length} von ${r.varianten.length} zulässig)</p>
      <div class="sw-systeme">${systemKarte(r, 'wdvs')}${systemKarte(r, 'vhf')}</div>
      <p class="sw-abschnitt">Ihre Außenwände im Einzelnen</p>
      <div class="sw-waende-erg">${r.waende.map((w) => wandKarte(w, f)).join('')}</div>
      <p class="sw-abschnitt">Fenstertyp</p>
      ${f ? `<div class="sw-fenster-erg">
        <div class="sw-fenster-wahl"><h4>Ihre Wahl: ${esc(B.RAHMEN[g.rahmen].name)}, ${B.VERGLASUNG[g.verglasung].name}-Verglasung</h4>
          <div class="zahl">U<sub>w</sub> ${fmt(g.uwNeu)}<small>W/(m²K)</small></div>
          <span class="badge ${g.erfuellt ? 'ok' : 'bad'}">${g.erfuellt ? 'zulässig nach GModG' : 'nicht zulässig'}</span>
          <p>${f.anzahl} Fenster an allen Wänden, ${fmt(f.flaeche, 1)} m² (Glas ${fmt(g.flaecheGlas, 1)} m², Rahmen ${fmt(g.flaecheRahmen, 1)} m²).</p>
          <button type="button" class="btn btn-quiet btn-sm" data-geh="fenster">Fenster ändern</button></div>
        <div class="sw-fenster-alle"><table><tbody>${[...f.optionen].sort((a, b) => a.uwNeu - b.uwNeu).map((o) => `<tr class="${o === g ? 'akt' : ''}"><td>${esc(B.RAHMEN[o.rahmen].name.replace(' (Kunststoff)', ''))}, ${B.VERGLASUNG[o.verglasung].name}</td><td>${fmt(o.uwNeu)}</td><td class="${o.erfuellt ? 'ok' : 'bad'}">${o.erfuellt ? '✓' : '✗'}</td></tr>`).join('')}</tbody></table></div>
      </div>` : '<p class="small">Keine Fenster angegeben.</p>'}
      ${hinweise.length ? `<ul class="sw-hinweise">${hinweise.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      <div class="sw-aktionen">
        <button type="button" class="btn btn-primary" id="wPdf">PDF herunterladen</button>
        <button type="button" class="btn" data-geh="baujahr">Angaben ändern</button>
        <button type="button" class="btn btn-quiet" id="wDetails">Alle Details (Experte)</button>
        <span class="small" id="wPdfInfo"></span>
      </div>
      <p class="sw-fuss">Flächen: ${r.flaechen.quelle === 'aufmass' ? 'alle aus dem Foto-Aufmaß' : r.flaechen.quelle === 'teilweise' ? 'teils aus dem Foto-Aufmaß, teils geschätzt' : 'geschätzt, bis Fotos aufgemessen sind'}.
        Plattendicken je Wand auf 2 cm aufgerundet. Grobe Abschätzung für Leistungsphase 2, ersetzt keine Fachplanung (Brand-, Feuchte- und Wärmeschutz).</p>`;
  }
  $('wErgebnis').addEventListener('click', async (e) => {
    const uk = e.target.closest('[data-uk]');
    if (uk) { feld('sUk', uk.dataset.uk); return; }
    const geh = e.target.closest('[data-geh]');
    if (geh) { zeige(geh.dataset.geh, 0); return; }
    if (e.target.closest('#wDetails')) { xSchritt = 4; ansicht('experte'); return; }
    if (e.target.closest('#wPdf')) { $('wPdfInfo').textContent = 'PDF wird erstellt …'; $('wPdfInfo').textContent = await S.pdf(); }
  });

  // Neu zeichnen, wenn das Rechenmodul neue Werte liefert (auch aus dem Aufmaß)
  window.addEventListener('sanierung', () => {
    if (root.hidden) return;
    if (cur.s === 'ergebnis') zErgebnis();
    else if (cur.s === 'fenster') zFenster();
    else if (cur.s === 'aufbau') zAufbau();
    else if (cur.s === 'flaeche') { const fe = $('wFensterListe'); zFlaeche(fe.contains(document.activeElement) || document.activeElement === $('wFassade') || ['wAnz', 'wB', 'wH'].includes(document.activeElement && document.activeElement.id)); }
  });

  // ---------- Expertenansicht: ein Schritt pro Abschnitt ----------
  const X = $('sanExperte');
  let xSchritt = 1;
  const X_N = 5;
  function xZeige(n) {
    xSchritt = Math.min(X_N, Math.max(1, n));
    X.querySelectorAll('.x-step').forEach((el) => { el.hidden = +el.dataset.x !== xSchritt; });
    X.querySelectorAll('#xDots li').forEach((li) => { const i = +li.dataset.n; li.classList.toggle('is-active', i === xSchritt); li.classList.toggle('is-done', i < xSchritt); });
    $('xZurueck').style.visibility = xSchritt === 1 ? 'hidden' : 'visible';
    $('xWeiter').hidden = xSchritt === X_N;
    $('xWeiter').textContent = xSchritt === X_N - 1 ? 'Zusammenfassung' : 'Weiter';
    xRender();
    const top = X.getBoundingClientRect().top + window.scrollY - 80;
    if (!X.hidden && window.scrollY > top) window.scrollTo({ top, behavior: 'smooth' });
  }
  $('xWeiter').addEventListener('click', () => xZeige(xSchritt + 1));
  $('xZurueck').addEventListener('click', () => xZeige(xSchritt - 1));
  X.querySelectorAll('#xDots li').forEach((li) => li.addEventListener('click', () => { if (li.classList.contains('is-done')) xZeige(+li.dataset.n); }));

  // Geschosse: Zähler um das Eingabefeld
  X.querySelectorAll('[data-xg]').forEach((b) => b.addEventListener('click', () => {
    const v = Math.min(40, Math.max(1, (Math.round(+$('sGeschosse').value) || 1) + +b.dataset.xg));
    $('sGeschosse').value = v; $('sGeschosse').dispatchEvent(new Event('input', { bubbles: true }));
  }));
  // Gebäudeklasse und Unterkonstruktion als Schalter (die Auswahllisten bleiben als Speicher im Hintergrund)
  $('xGk').innerHTML = `<button type="button" data-gk="auto">automatisch</button>`
    + Object.entries(B.GEBAEUDEKLASSEN).map(([k, v]) => `<button type="button" data-gk="${k}">${v.kurz}</button>`).join('');
  $('xGk').addEventListener('click', (e) => { const b = e.target.closest('[data-gk]'); if (b) feld('sGk', b.dataset.gk); });
  $('xUk').innerHTML = Object.entries(B.UNTERKONSTRUKTION).map(([k, v]) => `<button type="button" data-uk="${k}">${v.name.replace('-Unterkonstruktion', '')} <span class="small">ΔU ${fmt(v.deltaU, 2)}</span></button>`).join('');
  $('xUk').addEventListener('click', (e) => { const b = e.target.closest('[data-uk]'); if (b) feld('sUk', b.dataset.uk); });
  // Wandaufbau als Kacheln
  $('xAufbau').addEventListener('change', (e) => { if (e.target.name === 'xKonstr') setzeKonstr(e.target.value); });
  // Fenster: Kacheln und Tabellenzeilen wählen das Fenster
  $('xRahmen').innerHTML = rahmenKacheln('xRahmen'); $('xGlas').innerHTML = glasKacheln('xGlas');
  X.addEventListener('change', (e) => {
    if (e.target.name === 'xRahmen') { Z.rahmen = e.target.value; S.waehleFenster(Z.rahmen, Z.glas); }
    if (e.target.name === 'xGlas') { Z.glas = e.target.value; S.waehleFenster(Z.rahmen, Z.glas); }
  });
  $('fRes').addEventListener('click', (e) => {
    const tr = e.target.closest('tr'); if (!tr || tr.rowIndex === 0) return;
    const f = (S.ergebnis() || {}).fenster; if (!f) return;
    const o = f.optionen[tr.rowIndex - 1]; if (!o) return;
    Z.rahmen = o.rahmen; Z.glas = o.verglasung; S.waehleFenster(o.rahmen, o.verglasung);
  });

  function xRender() {
    if (X.hidden) return;
    const r = S.ergebnis() || {};
    const gkWert = $('sGk').value;
    $('xGk').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.gk === gkWert));
    $('xUk').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.uk === $('sUk').value));
    if (xSchritt === 2) {
      const k = document.querySelector('input[name=sKonstr]:checked');
      const j = Math.round(+$('sBaujahr').value), d = +$('sDicke').value / 100;
      $('xAufbau').innerHTML = wandKacheln(j, d, k ? k.value : Z.konstr, 'xKonstr');
    }
    if (xSchritt === 3) {
      const f = r.fenster, w = f && f.wahl;
      if (w) { Z.rahmen = w.rahmen; Z.glas = w.verglasung; }
      X.querySelectorAll('input[name=xRahmen]').forEach((i) => { i.checked = i.value === Z.rahmen; });
      X.querySelectorAll('input[name=xGlas]').forEach((i) => { i.checked = i.value === Z.glas; });
      X.querySelectorAll('#xGlas .uw').forEach((el) => {
        const o = f && f.optionen.find((x) => x.rahmen === Z.rahmen && x.verglasung === el.dataset.glas);
        el.innerHTML = o ? `Mit diesem Rahmen: U<sub>w</sub> ${fmt(o.uwNeu)} ${o.erfuellt ? '✓' : '✗'}` : '';
      });
    }
  }
  window.addEventListener('sanierung', xRender);

  ansicht(lese());
  // erst nach allen Skripten: Moduswechsel und Reiter hängen an kunde.js und lca-ui.js
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', direkt); else setTimeout(direkt, 0);
  window.addEventListener('hashchange', direkt);
  window.SanierungEinfach = { zeige, ansicht, experteSchritt: (n) => { ansicht('experte'); xZeige(n); }, zustand: () => ({ ...Z, schritt: cur.s, wand: cur.i, xSchritt, konstr: (W()[cur.i] || W()[0]).konstr }) };
})();
