/* Modul Sanierung (Moritz): Gebäude mit mehreren Außenwänden.
 * Je Wand: Wandaufbau, Wandstärke, Fassadenfläche und Fenster (Annahme oder Foto-Aufmaß) -> Bestand-U, Dämmdicken nach GModG.
 * Für das ganze Gebäude: Baujahr, Geschosse/Gebäudeklasse, Unterkonstruktion, Fenstertyp, Rahmenanteil.
 * EINGANG:  Ereignis 'flaechen' vom Aufmaß-Modul { aWand, aFenster, anzahl, fenster:[{b,h}] } -> wird der Zielwand zugeordnet
 *           („Mit Foto aufmessen“ bei einer Wand bzw. Auswahl oben im Reiter Aufmaß; Standard: erste Wand).
 * AUSGANG:  Ereignis 'sanierung' und window.SanierungUI.ergebnis(): Gesamtwerte wie bisher + waende[] je Wand.
 * Rechenkern: src/gebaeude.js (mit src/bauphysik.js). Schnittstelle: docs/schnittstelle-sanierung.md */
(function () {
  'use strict';
  const B = window.Bauphysik, G = window.Gebaeude;
  const $ = (id) => document.getElementById(id);
  const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '–');
  const cm = (m) => fmt(m * 100, Math.round(m * 1000) % 10 ? 1 : 0);
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const zahl = (v) => { const x = parseFloat(String(v).replace(',', '.')); return Number.isFinite(x) ? x : NaN; };
  const fensterGleich = (n, b, h) => (b > 0 && h > 0 ? Array.from({ length: Math.max(0, Math.round(n) || 0) }, () => ({ b, h })) : []);
  const SYS_KURZ = { wdvs: 'WDVS', vhf: 'VHF' };

  let letztes = null, zaehler = 0;
  const S = { waende: [], aktiv: 0, ziel: null, wahl: { rahmen: 'pvc', verglasung: 'dreifach' } };
  function neueWand(vorlage, o = {}) {
    return { id: 'w' + (++zaehler), name: o.name || '', konstr: vorlage ? vorlage.konstr : 'lochstein', dicke: vorlage ? vorlage.dicke : 0.36,
      quelle: 'annahme', fassade: o.fassade != null ? o.fassade : 250, fenster: o.fenster || fensterGleich(16, 1.2, 1.4), aufmass: null };
  }
  S.waende.push(neueWand(null)); S.ziel = S.waende[0].id;
  const aktiv = () => S.waende[S.aktiv];
  const wandName = (w, i) => (w.name || '').trim() || `Außenwand ${i + 1}`;

  // ---------- Auswahllisten (Speicher im Hintergrund; sichtbar sind Kacheln/Schalter) ----------
  const GRUPPEN = { massiv: 'Gemauert / Beton', holz: 'Holz / Fachwerk' };
  $('sKonstr').innerHTML = Object.entries(GRUPPEN).map(([g, titel]) => `<div class="small"><b>${titel}</b></div>`
    + Object.entries(B.WANDKONSTRUKTIONEN).filter(([, v]) => v.gruppe === g).map(([k, v]) =>
      `<label><input type="radio" name="sKonstr" value="${k}"${k === 'lochstein' ? ' checked' : ''}><span>${v.name}<small>${v.laie}</small></span></label>`).join('')).join('');
  $('sUk').innerHTML = Object.entries(B.UNTERKONSTRUKTION).map(([k, v]) => `<option value="${k}"${k === 'holz' ? ' selected' : ''}>${v.name.replace('-Unterkonstruktion', '')}</option>`).join('');
  $('sGk').innerHTML += Object.entries(B.GEBAEUDEKLASSEN).map(([k, v]) => `<option value="${k}">${v.name} (${v.text})</option>`).join('');

  // ---------- Editor der aktiven Wand (Felder der Expertenansicht) ----------
  function ladeEditor() {
    const w = aktiv();
    $('sDicke').value = Math.round(w.dicke * 1000) / 10;
    const r = document.querySelector(`input[name=sKonstr][value=${w.konstr}]`); if (r) r.checked = true;
    $('aFassade').value = w.fassade;
    if ($('sWandName')) { $('sWandName').value = w.name; $('sWandName').placeholder = `Außenwand ${S.aktiv + 1}`; }
    const fl = w.fenster;
    $('aAnz').value = fl.length;
    if (fl.length) { $('aB').value = fl[0].b; $('aH').value = fl[0].h; }
    const aufm = w.quelle === 'aufmass';
    ['aFassade', 'aAnz', 'aB', 'aH'].forEach((id) => { $(id).disabled = aufm; });
  }

  function eingabe() {
    return {
      baujahr: Math.round(+$('sBaujahr').value), geschosse: Math.round(+$('sGeschosse').value), gk: $('sGk').value, uk: $('sUk').value,
      rahmenanteil: (+$('fAnteil').value) / 100, wahl: { ...S.wahl },
      waende: S.waende.map((w, i) => ({ ...w, name: wandName(w, i) })),
    };
  }

  // ---------- Wand-Reiter ----------
  function tabsHtml(r) {
    return S.waende.map((w, i) => {
      const rw = r && r.waende && r.waende[i];
      const info = rw ? `${fmt(rw.netto_m2 > 0 ? rw.netto_m2 : 0, 0)} m² · ${rw.fenster.length} Fenster` : '';
      return `<button type="button" class="wt${i === S.aktiv ? ' active' : ''}${rw && rw.fehler.length ? ' fehler' : ''}" data-wand="${i}" aria-pressed="${i === S.aktiv}">`
        + `<b>${i + 1} · ${esc(wandName(w, i))}</b><span>${info}${w.quelle === 'aufmass' ? ' · Foto' : ''}</span></button>`;
    }).join('') + '<button type="button" class="wt wt-neu" data-wand-neu>+ Außenwand</button>';
  }
  function bindeTabs(el) {
    el.onclick = (e) => {
      const b = e.target.closest('[data-wand]'); if (b) { api.aktiviere(+b.dataset.wand); return; }
      if (e.target.closest('[data-wand-neu]')) api.neueWand();
    };
  }

  // ---------- Fensterliste einer Wand ----------
  function fensterEditorHtml(i) {
    const w = S.waende[i], aufm = w.quelle === 'aufmass';
    const liste = aufm ? (w.aufmass.fenster || []) : w.fenster;
    const zeilen = liste.map((f, k) => `<tr><td>${k + 1}</td>`
      + (aufm ? `<td>${fmt(f.b)}</td><td>${fmt(f.h)}</td>`
        : `<td><input type="number" step="0.05" min="0.2" value="${f.b}" data-f="${k}" data-k="b" aria-label="Breite Fenster ${k + 1}"></td><td><input type="number" step="0.05" min="0.2" value="${f.h}" data-f="${k}" data-k="h" aria-label="Höhe Fenster ${k + 1}"></td>`)
      + `<td data-fl="${k}">${fmt(f.b * f.h)} m²</td><td>${aufm ? '' : `<button type="button" class="fl-weg" data-weg="${k}" aria-label="Fenster ${k + 1} löschen">✕</button>`}</td></tr>`).join('');
    const summe = liste.reduce((a, f) => a + f.b * f.h, 0);
    return `<table class="fl-tab"><thead><tr><th>Nr.</th><th>Breite</th><th>Höhe</th><th>Fläche</th><th></th></tr></thead><tbody>${zeilen
      || '<tr><td colspan="5" class="small">Noch keine Fenster.</td></tr>'}</tbody>`
      + `<tfoot><tr><td colspan="3"><b>${liste.length} Fenster</b></td><td><b data-flsum>${fmt(summe)} m²</b></td><td></td></tr></tfoot></table>`
      + (aufm ? '<p class="small">Fenster aus dem Foto-Aufmaß. Zum Ändern im Reiter „Aufmaß“ nachmessen oder das Aufmaß dieser Wand verwerfen.</p>'
        : '<div class="fl-aktion"><button type="button" class="btn btn-sm" data-neu>+ Fenster</button><span class="small">Maße in Metern (Außenmaß). Breite × Höhe je Fenster.</span></div>');
  }
  function bindeFensterEditor(el, i) {
    el.oninput = (e) => {
      const t = e.target; if (!t.dataset.f) return;
      const w = S.waende[i], f = w.fenster[+t.dataset.f], v = zahl(t.value);
      if (!f || !(v > 0)) return;
      f[t.dataset.k] = v;
      const c = el.querySelector(`[data-fl="${t.dataset.f}"]`); if (c) c.textContent = fmt(f.b * f.h) + ' m²';
      const s = el.querySelector('[data-flsum]'); if (s) s.textContent = fmt(w.fenster.reduce((a, x) => a + x.b * x.h, 0)) + ' m²';
      if (i === S.aktiv) ladeEditor();
      render();
    };
    el.onclick = (e) => {
      const w = S.waende[i];
      const weg = e.target.closest('[data-weg]'); if (weg) { w.fenster.splice(+weg.dataset.weg, 1); }
      else if (e.target.closest('[data-neu]')) { const l = w.fenster[w.fenster.length - 1]; w.fenster.push(l ? { ...l } : { b: 1.2, h: 1.4 }); }
      else return;
      el.innerHTML = fensterEditorHtml(i);
      if (i === S.aktiv) ladeEditor();
      render();
    };
  }
  function zeigeFensterEditor(el, i) { if (!el) return; el.innerHTML = fensterEditorHtml(i); bindeFensterEditor(el, i); }

  // ---------- Aufmaß: Zuordnung des Fotos zu einer Wand ----------
  function aufmassLeiste() {
    const tab = $('tabAufmass'); if (!tab) return;
    let el = $('aufmassZiel');
    if (!el) {
      el = document.createElement('div'); el.id = 'aufmassZiel'; el.className = 'az';
      el.innerHTML = '<label for="aufmassZielWahl">Dieses Foto gehört zu</label><select id="aufmassZielWahl"></select>'
        + '<span class="small">Die gemessenen Flächen und Fenster werden dieser Außenwand zugeordnet. Für jede Außenwand ein eigenes Foto aufmessen.</span>'
        + '<button type="button" class="btn btn-sm" id="aufmassZurueck">Zurück zur Sanierung</button>';
      const ziel = tab.querySelector('.page') || tab; ziel.insertBefore(el, ziel.firstChild);
      $('aufmassZielWahl').addEventListener('change', (e) => { S.ziel = e.target.value; });
      $('aufmassZurueck').addEventListener('click', () => { const t = document.querySelector('.tabs [data-tab=tabSanierung]'); if (t) t.click(); });
    }
    if (!S.waende.some((w) => w.id === S.ziel)) S.ziel = S.waende[0].id;
    $('aufmassZielWahl').innerHTML = S.waende.map((w, i) => `<option value="${w.id}"${w.id === S.ziel ? ' selected' : ''}>${i + 1} · ${esc(wandName(w, i))}${w.quelle === 'aufmass' ? ' (bereits aufgemessen)' : ''}</option>`).join('');
  }

  // ---------- Ausgabe in die Expertenansicht ----------
  function renderExperte(r) {
    const w = aktiv(), rw = r.waende && r.waende[S.aktiv];
    ['xWandTabs2', 'xWandTabs3'].forEach((id) => { const el = $(id); if (el) { el.innerHTML = tabsHtml(r); bindeTabs(el); } });
    if ($('xWandWeg')) $('xWandWeg').hidden = S.waende.length < 2;
    if ($('xAufmassWeg')) $('xAufmassWeg').hidden = w.quelle !== 'aufmass';
    if ($('xWandTitel')) $('xWandTitel').textContent = `Wand ${S.aktiv + 1} von ${S.waende.length}`;
    const fe = $('wandFensterListe');
    if (fe && !fe.contains(document.activeElement)) zeigeFensterEditor(fe, S.aktiv);
    if ($('xFensterWand')) $('xFensterWand').textContent = `${S.aktiv + 1} · ${wandName(w, S.aktiv)}`;

    if (r.gebaeude) {
      const g = r.gebaeude, gk = B.GEBAEUDEKLASSEN[g.gebaeudeklasse];
      $('sKlasse').textContent = 'Baualtersklasse ' + g.baualtersklasse;
      $('sGkInfo').innerHTML = g.manuell ? `Gebäudeklasse manuell gewählt: <b>${gk.name}</b>.`
        : `Fußboden oberstes Geschoss ca. ${fmt(g.hoeheOberstesGeschoss_m, 1)} m (Annahme ${fmt(B.EG_HOEHE, 1)} m + ${fmt(B.GESCHOSSHOEHE, 1)} m je Geschoss) → <b>${gk.name}</b>. Die genaue Einstufung (auch Zahl/Größe der Wohnungen) prüft der Fachplaner.`;
    }
    // aktive Wand: Flächen und Bestand
    $('flQuelle').textContent = w.quelle === 'aufmass' ? 'aus Aufmaß' : 'Annahme';
    if (rw) {
      $('flInfo').innerHTML = `Diese Wand: Fassade ${fmt(rw.brutto_m2, 1)} m² − ${rw.fenster.length} Fenster ${fmt(rw.fenster_m2, 1)} m² = <b>Wand netto ${fmt(rw.netto_m2, 1)} m²</b>`
        + (w.quelle === 'aufmass' ? ' (aus dem Foto-Aufmaß)' : ' (Annahme, bis ein Foto aufgemessen ist)')
        + `. Gebäude gesamt: ${S.waende.length} Außenwände, ${r.bezugsflaeche_m2 > 0 ? fmt(r.bezugsflaeche_m2, 1) : '–'} m² netto.`;
      $('sBestand').innerHTML = rw.bestand ? `Heutiger U-Wert dieser Wand: <b>${fmt(rw.bestand.u, 2)} W/(m²K)</b> (Baualtersklasse ${r.gebaeude.baualtersklasse}, „${esc(rw.bestand.zeile)}“). Quelle: ${esc(rw.bestand.quelle)}.`
        + rw.bestand.hinweise.map((t) => '<br>ℹ ' + esc(t)).join('') : '';
      if (rw.fehler.length) $('sBestand').innerHTML += rw.fehler.map((t) => '<br>⚠ ' + esc(t)).join('');
    } else if (r.fehler.length) { $('sBestand').textContent = '⚠ ' + r.fehler.join(' '); }

    // Dämmung gesamt
    if (r.varianten) {
      const uk = r.unterkonstruktion_vhf, mehr = S.waende.length > 1;
      let html = `<tr><td><b>Dämmstoff</b></td><td><b>Platte${mehr ? ' je Wand' : ''}</b></td><td><b>exakt¹${mehr ? ' Ø' : ''}</b></td><td><b>U neu${mehr ? ' Ø' : ''}</b></td><td><b>Menge²</b></td></tr>`;
      let sysAlt = null;
      r.varianten.forEach((x) => {
        if (x.system !== sysAlt) { html += `<tr><td colspan="5"><i>${B.SYSTEME[x.system].name}${x.system === 'vhf' ? ' · ' + B.UNTERKONSTRUKTION[uk].name : ''}</i></td></tr>`; sysAlt = x.system; }
        const bs = x.brandschutz, tip = [bs.grund, bs.auflage, ...x.warnungen].filter(Boolean).join(' · ');
        const mark = !bs.zulaessig ? ' ✗' : (bs.auflage || x.warnungen.length) ? ' ⚠' : '';
        html += `<tr class="${bs.zulaessig ? '' : 'unzul'}" title="${esc(tip)}"><td>${B.DAEMMSTOFFE[x.daemmstoff].name}${mark}</td>`
          + `<td>${x.dMin === x.dMax ? cm(x.d) : cm(x.dMin) + '–' + cm(x.dMax)} cm</td><td>${fmt(x.dTheoretisch * 100, 1)} cm</td>`
          + `<td class="${x.erfuellt ? 'ok' : 'bad'}">${fmt(x.uNeu, 3)}</td><td>${fmt(x.volumen_m3, 1)} m³</td></tr>`;
      });
      $('sVarianten').innerHTML = html;
      // je Wand
      if ($('sWandTabelle')) {
        $('sWandTabelle').innerHTML = `<thead><tr><th>Außenwand</th><th>U heute</th><th>netto</th>${r.varianten.map((x) => `<th class="${x.brandschutz.zulaessig ? '' : 'unzul'}">${SYS_KURZ[x.system]}<br>${B.DAEMMSTOFFE[x.daemmstoff].name}</th>`).join('')}</tr></thead><tbody>`
          + r.waende.map((ww) => `<tr><td><b>${ww.nr} · ${esc(ww.name)}</b><br><span class="small">${ww.bestand ? esc(B.WANDKONSTRUKTIONEN[ww.bestand.konstruktion].name.replace(/:.*/, '')) + ', ' : ''}${cm(ww.dicke_m)} cm</span></td>`
            + `<td>${ww.bestand ? fmt(ww.bestand.u, 2) : '–'}</td><td>${ww.netto_m2 > 0 ? fmt(ww.netto_m2, 1) + ' m²' : '–'}</td>`
            + (ww.varianten.length ? ww.varianten.map((v) => `<td class="${v.brandschutz.zulaessig ? '' : 'unzul'}">${cm(v.d)} cm</td>`).join('') : `<td colspan="${r.varianten.length}" class="bad">${esc(ww.fehler.join(' '))}</td>`) + '</tr>').join('')
          + '</tbody>';
      }
      const warn = [...new Set(r.varianten.flatMap((x) => [
        ...(x.brandschutz.zulaessig ? [] : [`✗ nicht zulässig: ${x.brandschutz.grund}`]),
        ...(x.brandschutz.zulaessig && x.brandschutz.auflage ? [`Auflage: ${x.brandschutz.auflage}`] : []),
        ...x.warnungen].map((t) => `${B.DAEMMSTOFFE[x.daemmstoff].name} (${B.SYSTEME[x.system].name}): ${t}`)))];
      $('sHinweise').innerHTML = `Ziel: U ≤ ${fmt(B.ANFORDERUNG.aussenwand.uMax)} W/(m²K) nach ${B.ANFORDERUNG.quelle}, für jede Außenwand einzeln.<br>`
        + `¹ Dicke für genau U = 0,24 („gleiche Dämmwirkung“)${mehr ? ', flächengewichtet über alle Wände' : ''}. Platte = auf 2 cm aufgerundete Ausführungsdicke${mehr ? ' (je Wand verschieden, wenn Aufbau oder Stärke verschieden sind)' : ''}.<br>`
        + `² Dämmstoffvolumen = Summe über alle Wände (Wand netto × Plattendicke), gesamt ${fmt(r.bezugsflaeche_m2)} m² Wand netto.<br>`
        + Object.values(B.SYSTEME).map((s) => `<b>${s.name}:</b> ${s.hinweis}`).join('<br>')
        + (warn.length ? '<br>' + warn.map((t) => (/✗/.test(t) ? '' : '⚠ ') + esc(t)).join('<br>') : '');
    } else { $('sVarianten').innerHTML = ''; if ($('sWandTabelle')) $('sWandTabelle').innerHTML = ''; $('sHinweise').textContent = ''; }

    // Fenster gesamt
    const f = r.fenster;
    if (!f) { $('fRes').innerHTML = '<tr><td>Keine Fenster angegeben.</td></tr>'; $('fInfo').textContent = ''; }
    else {
      $('fRes').innerHTML = '<tr><td><b>Rahmen</b></td><td><b>Verglasung</b></td><td><b>U<sub>w</sub></b></td><td><b>GModG</b></td></tr>'
        + f.optionen.map((o) => `<tr${o === f.gewaehlt ? ' class="gewaehlt"' : ''}><td>${B.RAHMEN[o.rahmen].name}${o === f.gewaehlt ? ' <span class="tag">gewählt</span>' : ''}</td><td>${B.VERGLASUNG[o.verglasung].name}</td>`
          + `<td>${fmt(o.uwNeu)}${o.anzahl > 1 && new Set(o.einzeln.map((e) => e.uw.toFixed(2))).size > 1 ? ' Ø' : ''}</td>`
          + `<td class="${o.erfuellt ? 'ok' : 'bad'}">${o.erfuellt ? '✓ zulässig' : '✗ über 1,3'}</td></tr>`).join('');
      const o0 = f.optionen[0];
      $('fInfo').innerHTML = `Alle Außenwände zusammen: ${f.anzahl} Fenster, ${fmt(f.flaeche)} m² (Glas ${fmt(o0.flaecheGlas)} m², Rahmen ${fmt(o0.flaecheRahmen)} m²). `
        + `Zulässig ist nur, wenn <i>jedes</i> Fenster U<sub>w</sub> ≤ ${fmt(B.ANFORDERUNG.fenster.uMax, 1)} einhält (${B.ANFORDERUNG.quelle}). U<sub>w</sub> nach DIN EN ISO 10077-1 aus Richtwerten.`;
    }
    aufmassLeiste();
  }

  // ---------- Zusammenfassung ----------
  const fensterName = (o) => `${B.RAHMEN[o.rahmen].name.replace(' (Kunststoff)', '')}, ${B.VERGLASUNG[o.verglasung].name}`;
  function textZusammenfassung(o) {
    const L = [], g = o.gebaeude;
    L.push('FASSADENSANIERUNG – ZUSAMMENFASSUNG (Leistungsphase 2, Grobabschätzung)');
    L.push(`Gebäude: Baujahr ${g.baujahr} (${g.baualtersklasse}), ${g.geschosse} Geschosse → ${B.GEBAEUDEKLASSEN[g.gebaeudeklasse].name}`);
    L.push(`${o.waende.length} Außenwände, Wand netto gesamt ${fmt(o.bezugsflaeche_m2)} m², ${o.fenster ? o.fenster.anzahl : 0} Fenster ${o.fenster ? fmt(o.fenster.flaeche) : '0'} m²`);
    if (o.fenster && o.fenster.gewaehlt) L.push(`Gewähltes Fenster (alle Wände): ${fensterName(o.fenster.gewaehlt)} – Uw = ${fmt(o.fenster.gewaehlt.uwNeu)} (${o.fenster.gewaehlt.erfuellt ? 'zulässig' : 'nicht zulässig'})`);
    o.waende.forEach((w) => {
      L.push('', `AUSSENWAND ${w.nr}: ${w.name.toUpperCase()} (${w.quelle === 'aufmass' ? 'Foto-Aufmaß' : 'Annahme'})`);
      if (w.bestand) L.push(`  ${B.WANDKONSTRUKTIONEN[w.bestand.konstruktion].name}, Wandstärke ${cm(w.dicke_m)} cm, U heute ${fmt(w.bestand.u, 2)} W/(m²K)`);
      L.push(`  Fassade ${fmt(w.brutto_m2)} m², Fenster ${fmt(w.fenster_m2)} m², Wand netto ${fmt(w.netto_m2)} m²`);
      w.varianten.filter((v) => v.brandschutz.zulaessig).forEach((v) => L.push(`  - ${B.SYSTEME[v.system].name}, ${B.DAEMMSTOFFE[v.daemmstoff].name}: Platte ${cm(v.d)} cm, U neu ${fmt(v.uNeu, 2)}, ${fmt(v.volumen_m3, 1)} m³`));
      if (w.fenster.length) {
        L.push(`  Fenster (${w.fenster.length}):`);
        w.fenster.forEach((f, k) => L.push(`    ${k + 1}. ${fmt(f.b)} × ${fmt(f.h)} m = ${fmt(f.b * f.h)} m²${w.fensterGewaehlt ? ', Uw ' + fmt(w.fensterGewaehlt.einzeln[k].uw) : ''}`));
      } else L.push('  keine Fenster');
      w.fehler.forEach((t) => L.push('  ⚠ ' + t));
    });
    if (o.varianten) {
      L.push('', 'DÄMMUNG GESAMT (zulässige Varianten)');
      o.varianten.filter((x) => x.brandschutz.zulaessig).forEach((x) => L.push(`- ${B.SYSTEME[x.system].name}, ${B.DAEMMSTOFFE[x.daemmstoff].name}: ${x.dMin === x.dMax ? cm(x.d) : cm(x.dMin) + '–' + cm(x.dMax)} cm, U Ø ${fmt(x.uNeu, 2)}, ${fmt(x.volumen_m3, 1)} m³${x.brandschutz.auflage ? ' – ' + x.brandschutz.auflage : ''}`));
    }
    L.push('', 'Quellen: GModG Anlage 7; Bekanntmachung Datenaufnahme Wohngebäudebestand 2020, Tab. 2; DIN EN ISO 6946/10077-1; MBO § 28, MVV TB Anh. 6.');
    L.push('Grobe Abschätzung, ersetzt keine Fachplanung (Statik, Brand- und Feuchteschutz).');
    return L.join('\n');
  }

  function wandKarteHtml(w, f) {
    const zul = w.varianten.filter((v) => v.brandschutz.zulaessig);
    return `<div class="zf-wand">
      <div class="zf-wand-kopf"><h3>${w.nr} · ${esc(w.name)}</h3><span class="tag">${w.quelle === 'aufmass' ? 'Foto-Aufmaß' : 'Annahme'}</span></div>
      <dl class="zf-fakten">
        <div><dt>Wandaufbau</dt><dd>${w.bestand ? esc(B.WANDKONSTRUKTIONEN[w.bestand.konstruktion].name.replace(/:.*/, '')) : '–'}</dd></div>
        <div><dt>Wandstärke</dt><dd>${cm(w.dicke_m)} cm</dd></div>
        <div><dt>U-Wert heute</dt><dd>${w.bestand ? fmt(w.bestand.u, 2) : '–'}</dd></div>
        <div><dt>Fassade</dt><dd>${fmt(w.brutto_m2, 1)} m²</dd></div>
        <div><dt>Fenster</dt><dd>${fmt(w.fenster_m2, 1)} m²</dd></div>
        <div><dt>Wand netto</dt><dd><b>${w.netto_m2 > 0 ? fmt(w.netto_m2, 1) : '–'} m²</b></dd></div>
      </dl>
      ${w.fehler.length ? `<p class="bad small">⚠ ${esc(w.fehler.join(' '))}</p>` : ''}
      <div class="zf-wand-grid">
        <div><h4>Dämmung (zulässig)</h4>${zul.length ? `<table><tr><td><b>System</b></td><td><b>Dämmstoff</b></td><td><b>Platte</b></td><td><b>U neu</b></td><td><b>Menge</b></td></tr>
          ${zul.map((v) => `<tr><td>${SYS_KURZ[v.system]}</td><td>${B.DAEMMSTOFFE[v.daemmstoff].name}${v.brandschutz.auflage ? ' ⚠' : ''}</td><td>${cm(v.d)} cm</td><td>${fmt(v.uNeu, 2)}</td><td>${fmt(v.volumen_m3, 1)} m³</td></tr>`).join('')}</table>` : '<p class="small">–</p>'}</div>
        <div><h4>Fenster (${w.fenster.length})</h4>${w.fenster.length ? `<table><tr><td><b>Nr.</b></td><td><b>Breite × Höhe</b></td><td><b>Fläche</b></td><td><b>U<sub>w</sub></b></td></tr>
          ${w.fenster.map((x, k) => { const e = w.fensterGewaehlt && w.fensterGewaehlt.einzeln[k]; return `<tr><td>${k + 1}</td><td>${fmt(x.b)} × ${fmt(x.h)} m</td><td>${fmt(x.b * x.h)} m²</td><td class="${e && e.uw > B.ANFORDERUNG.fenster.uMax ? 'bad' : ''}">${e ? fmt(e.uw) : '–'}</td></tr>`; }).join('')}
          <tr><td colspan="2"><b>Summe</b></td><td><b>${fmt(w.fenster_m2)} m²</b></td><td></td></tr></table>` : '<p class="small">Keine Fenster.</p>'}
          ${f && f.gewaehlt && w.fenster.length ? `<p class="small">U<sub>w</sub> für ${esc(fensterName(f.gewaehlt))}.</p>` : ''}</div>
      </div></div>`;
  }

  function renderZusammenfassung(o) {
    const el = $('zusammenfassung');
    if (!o.varianten || !o.gebaeude) { el.innerHTML = o.fehler && o.fehler.length ? `<div class="card"><p class="bad">⚠ ${esc(o.fehler.join(' '))}</p></div>` : ''; return; }
    const g = o.gebaeude, gk = B.GEBAEUDEKLASSEN[g.gebaeudeklasse], f = o.fenster;
    const zul = o.varianten.filter((x) => x.brandschutz.zulaessig);
    const nz = o.varianten.filter((x) => !x.brandschutz.zulaessig);
    const hinweise = [...new Set([...(o.wand ? o.wand.hinweise : []), ...o.varianten.flatMap((x) => x.warnungen)])];
    el.innerHTML = `<div class="card">
      <div class="kopf"><div><h2>Zusammenfassung Fassadensanierung</h2>
        <div class="small">Grobabschätzung für Leistungsphase 2 · ${o.waende.length} Außenwände · Kosten und CO₂ ergänzen die anderen Module</div></div>
        <div class="row inline"><button type="button" id="zfPdf" class="primary">PDF herunterladen</button>
        <button type="button" id="zfKopieren">Als Text kopieren</button></div></div>
      <p class="small" id="zfPdfInfo"></p>
      <div class="kpis">
        <div class="kpi"><span>Baujahr / Baualtersklasse</span><b>${g.baujahr}</b><span>${g.baualtersklasse}</span></div>
        <div class="kpi"><span>Gebäudeklasse</span><b>${gk.kurz}</b><span>${g.geschosse} Geschosse${g.manuell ? ' (manuell)' : ''}</span></div>
        <div class="kpi"><span>Außenwände</span><b>${o.waende.length}</b><span>Wand netto ${fmt(o.bezugsflaeche_m2, 1)} m²</span></div>
        <div class="kpi"><span>U-Wert Wand heute → Ziel</span><b>${o.wand.uMin === o.wand.uMax ? fmt(o.wand.u, 1) : fmt(o.wand.uMin, 1) + '–' + fmt(o.wand.uMax, 1)} → ≤ ${fmt(B.ANFORDERUNG.aussenwand.uMax)}</b><span>W/(m²K), GModG Anlage 7</span></div>
        <div class="kpi"><span>Fenster gesamt</span><b>${f ? f.anzahl + ' Stk.' : '–'}</b><span>${f ? fmt(f.flaeche, 1) + ' m²' : ''}</span></div>
        <div class="kpi"><span>Gewähltes Fenster</span><b>${f && f.gewaehlt ? esc(fensterName(f.gewaehlt)) : '–'}</b><span>${f && f.gewaehlt ? 'U<sub>w</sub> ' + fmt(f.gewaehlt.uwNeu) + ' · ' + (f.gewaehlt.erfuellt ? 'zulässig' : 'nicht zulässig') : ''}</span></div>
      </div>
      <h3>Dämmung gesamt · zulässige Varianten (${zul.length} von ${o.varianten.length})</h3>
      <table><tr><td><b>System</b></td><td><b>Dämmstoff</b></td><td><b>Platte</b></td><td><b>U neu Ø</b></td><td><b>Menge gesamt</b></td></tr>
        ${zul.map((x) => `<tr><td>${B.SYSTEME[x.system].name.replace(', hinterlüftet', '')}${x.system === 'vhf' ? ' (' + (x.unterkonstruktion === 'holz' ? 'Holz-UK' : 'Alu-UK') + ')' : ''}</td>
          <td>${B.DAEMMSTOFFE[x.daemmstoff].name}${x.brandschutz.auflage ? ' ⚠' : ''}</td><td>${x.dMin === x.dMax ? cm(x.d) : cm(x.dMin) + '–' + cm(x.dMax)} cm</td><td>${fmt(x.uNeu, 2)}</td><td>${fmt(x.volumen_m3, 1)} m³</td></tr>`).join('')}
      </table>
      ${nz.length ? `<p class="small">Nicht zulässig in ${gk.kurz}: ${nz.map((x) => `${B.SYSTEME[x.system].name.replace(', hinterlüftet', '')} mit ${B.DAEMMSTOFFE[x.daemmstoff].name}`).join(', ')}.</p>` : ''}
      <h3>Außenwände im Einzelnen</h3>
      <div class="zf-waende">${o.waende.map((w) => wandKarteHtml(w, f)).join('')}</div>
      ${(zul.some((x) => x.brandschutz.auflage) || hinweise.length) ? `<h3>Wichtige Hinweise</h3><ul>
        ${[...new Set(zul.filter((x) => x.brandschutz.auflage).map((x) => `${B.DAEMMSTOFFE[x.daemmstoff].name} (${B.SYSTEME[x.system].name}): ${x.brandschutz.auflage}`))].map((t) => `<li>${esc(t)}</li>`).join('')}
        ${hinweise.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      <div class="fuss">Quellen: GModG Anlage 7 · Bekanntmachung Datenaufnahme Wohngebäudebestand 2020, Tab. 2 · DIN EN ISO 6946 / 10077-1 · MBO § 28, MVV TB Anhang 6.
        Grobe Abschätzung, ersetzt keine Fachplanung (Statik, Brand- und Feuchteschutz).</div>
    </div>`;
    $('zfPdf').onclick = pdfSpeichern;
    $('zfKopieren').onclick = async () => {
      try { await navigator.clipboard.writeText(textZusammenfassung(o)); $('zfKopieren').textContent = 'Kopiert ✓'; }
      catch (e) { $('zfKopieren').textContent = 'Kopieren nicht möglich'; }
      setTimeout(() => { $('zfKopieren').textContent = 'Als Text kopieren'; }, 2000);
    };
  }

  // ---------- PDF ----------
  async function pdfSpeichern() {
    const el = $('zfPdfInfo'); let meldung = '';
    const info = { set textContent(t) { meldung = t; if (el) el.textContent = t; } };
    try {
      const bytes = window.PdfBericht.erzeugen(letztes);
      const name = `Fassadensanierung_Baujahr-${letztes.gebaeude.baujahr}_${new Date().toISOString().slice(0, 10)}.pdf`;
      // Auf claude.ai (Artefakt) laufen Downloads über die Plattform, sonst über einen normalen Download-Link
      const dl = window.claude && typeof window.claude.use === 'function' ? await window.claude.use('downloads') : null;
      if (dl) {
        try { await dl.save({ filename: name, data: new Blob([bytes], { type: 'application/pdf' }) }); info.textContent = 'PDF gespeichert.'; }
        catch (e) { info.textContent = e && e.code === 'declined' ? 'Download abgebrochen.' : 'Download hier nicht möglich (' + ((e && e.code) || 'Fehler') + ').'; }
        return meldung;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      info.textContent = 'PDF erstellt: ' + name;
    } catch (e) { info.textContent = '⚠ PDF konnte nicht erstellt werden: ' + e.message; }
    return meldung;
  }

  // ---------- Rechnen und verteilen ----------
  function render() {
    let r;
    try { r = G.berechne(eingabe()); }
    catch (e) { r = { fehler: [e.message], waende: [], flaechen: { quelle: 'annahme', fenster: [] } }; }
    try { renderExperte(r); } catch (e) { r.fehler.push(e.message); }
    try { renderZusammenfassung(r); } catch (e) { r.fehler.push(e.message); $('zusammenfassung').innerHTML = ''; }
    r.zusammenfassungText = r.varianten && r.gebaeude ? textZusammenfassung(r) : null;
    letztes = r;
    // Ausgang für Kosten- und CO2-Modul (Schnittstelle siehe docs/schnittstelle-sanierung.md)
    window.dispatchEvent(new CustomEvent('sanierung', { detail: letztes }));
  }

  // Foto-Aufmaß: Flächen der Zielwand zuordnen (ungültige Zwischenstände, z. B. neues Foto ohne Markierung, werden übergangen)
  window.addEventListener('flaechen', (e) => {
    const d = e.detail || {};
    if (!(Number.isFinite(d.aWand) && d.aWand > 0)) return;
    // Zielwand: detail.wand (Index oder id), sonst die per „Mit Foto aufmessen“ gewählte Wand, sonst Wand 1
    const w = (Number.isInteger(d.wand) && S.waende[d.wand]) || S.waende.find((x) => x.id === (typeof d.wand === 'string' ? d.wand : S.ziel)) || S.waende[0];
    w.quelle = 'aufmass'; w.aufmass = { aWand: d.aWand, fenster: (d.fenster || []).map((f) => ({ b: f.b, h: f.h })) };
    if (w === aktiv()) ladeEditor();
    const fe = $('wandFensterListe'); if (fe && w === aktiv()) zeigeFensterEditor(fe, S.aktiv);
    render();
  });
  // Gebäude-Eingaben
  ['sBaujahr', 'sGeschosse', 'sGk', 'sUk', 'fAnteil'].forEach((id) => $(id).addEventListener('input', render));
  // Eingaben der aktiven Wand
  $('sDicke').addEventListener('input', () => { const v = zahl($('sDicke').value); aktiv().dicke = v / 100; render(); });
  $('sKonstr').addEventListener('change', () => { const k = document.querySelector('input[name=sKonstr]:checked'); if (k) aktiv().konstr = k.value; render(); });
  $('aFassade').addEventListener('input', () => { aktiv().fassade = zahl($('aFassade').value); render(); });
  ['aAnz', 'aB', 'aH'].forEach((id) => $(id).addEventListener('input', () => {
    const w = aktiv(); if (w.quelle === 'aufmass') return;
    w.fenster = fensterGleich(zahl($('aAnz').value), zahl($('aB').value), zahl($('aH').value));
    const fe = $('wandFensterListe'); if (fe) zeigeFensterEditor(fe, S.aktiv);
    render();
  }));
  if ($('sWandName')) $('sWandName').addEventListener('input', () => { aktiv().name = $('sWandName').value; render(); });
  if ($('xAufmessen')) $('xAufmessen').addEventListener('click', () => api.aufmessen(S.aktiv));
  if ($('xAufmassWeg')) $('xAufmassWeg').addEventListener('click', () => api.setzeWand(S.aktiv, { quelle: 'annahme' }));
  if ($('xWandWeg')) $('xWandWeg').addEventListener('click', () => api.entferneWand(S.aktiv));

  // ---------- Programmierschnittstelle (für die einfache Ansicht und Tests) ----------
  const api = {
    ergebnis: () => letztes,
    /** Fenster wählen (Rahmen: pvc | holz | holzalu, Verglasung: zweifach | dreifach), gilt für alle Wände */
    waehleFenster(rahmen, verglasung) {
      if (B.RAHMEN[rahmen]) S.wahl.rahmen = rahmen;
      if (B.VERGLASUNG[verglasung]) S.wahl.verglasung = verglasung;
      render();
    },
    pdf: () => pdfSpeichern(),
    waende: () => S.waende.map((w, i) => ({ ...w, nr: i + 1, anzeigename: wandName(w, i), fenster: w.fenster.map((f) => ({ ...f })) })),
    aktiverIndex: () => S.aktiv,
    aktiviere(i) { if (i < 0 || i >= S.waende.length) return; S.aktiv = i; ladeEditor(); const fe = $('wandFensterListe'); if (fe) zeigeFensterEditor(fe, i); render(); },
    /** Neue Außenwand; übernimmt Wandaufbau und -stärke der aktiven Wand. Gibt den Index zurück. */
    neueWand(o = {}) {
      S.waende.push(neueWand(aktiv(), { fassade: 60, fenster: fensterGleich(4, 1.2, 1.4), ...o }));
      api.aktiviere(S.waende.length - 1); return S.aktiv;
    },
    entferneWand(i) {
      if (S.waende.length < 2 || i < 0 || i >= S.waende.length) return;
      S.waende.splice(i, 1); S.aktiv = Math.min(S.aktiv, S.waende.length - 1); api.aktiviere(S.aktiv);
    },
    /** Werte einer Wand setzen: { name, konstr, dicke (m), fassade (m²), fenster:[{b,h}], quelle } */
    setzeWand(i, p) {
      const w = S.waende[i]; if (!w) return;
      ['name', 'konstr', 'dicke', 'fassade'].forEach((k) => { if (p[k] !== undefined) w[k] = p[k]; });
      if (p.fenster) w.fenster = p.fenster.map((f) => ({ b: +f.b, h: +f.h }));
      if (p.quelle === 'annahme') { w.quelle = 'annahme'; }
      if (i === S.aktiv) { ladeEditor(); const fe = $('wandFensterListe'); if (fe) zeigeFensterEditor(fe, i); }
      render();
    },
    /** Foto-Aufmaß für diese Wand starten: Zielwand setzen und zum Reiter Aufmaß wechseln */
    aufmessen(i) {
      const w = S.waende[i]; if (!w) return; S.ziel = w.id; aufmassLeiste();
      const t = document.querySelector('.tabs [data-tab=tabAufmass]'); if (t) t.click();
    },
    aufmassZiel: () => S.ziel,
    fensterEditor: (el, i) => zeigeFensterEditor(el, i),
  };
  window.SanierungUI = api;
  ladeEditor();
  render();
})();
