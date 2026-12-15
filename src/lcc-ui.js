/* Reiter „LCC“: Lebenszykluskosten je Dämmvariante über den Betrachtungszeitraum (DIN EN ISO 15686-5, DIN EN 16627).
 * Eingang: Ereignis 'sanierung' bzw. window.SanierungUI.ergebnis(). Rechenkern: src/lcc.js, Daten: src/lcc-data.js.
 * Ausgang: window.LccUI.ergebnis() und Ereignis 'lcc' (bei jeder Neuberechnung). */
(function () {
  'use strict';
  const L = window.Lcc, D = window.LccDaten;
  const root = document.getElementById('tabLcc');
  if (!root || !L || !D) return;

  const st = { zeitraum: 50, parameter: {}, nutzungsdauer: {}, detail: null };
  let letztes = null;

  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (x, d = 0) => x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const eur = (x) => num(Math.round(x)) + ' €';
  const MOD = Object.fromEntries(D.MODULE.map((m) => [m.id, m]));
  const FARBE = { A: 'var(--brand)', B2: 'var(--c-window)', B3: 'var(--c-door)', B4: 'var(--c-premium)', B6: 'var(--c-calib)', C: 'var(--fg-3)', R: 'var(--ok)' };
  const kurzname = (n) => n.replace('Vorgehängte Fassade', 'VHF');

  function sanierung() { return letztes || (window.SanierungUI && window.SanierungUI.ergebnis()); }

  function rechnen() {
    const san = sanierung();
    if (!san) return null;
    const r = L.berechnen(san, { zeitraum: st.zeitraum, parameter: st.parameter, nutzungsdauer: st.nutzungsdauer });
    if (r) window.dispatchEvent(new CustomEvent('lcc', { detail: r }));
    return r;
  }

  // ---------- Diagramm 1: Barwert je Lebenszyklusphase (gestapelte Balken, € je m²) ----------
  function balken(r) {
    const zeilen = [...(r.bestand ? [r.bestand] : []), ...[...r.varianten].sort((a, b) => a.m2.summe - b.m2.summe)];
    const W = 820, l = 190, rr = 70, zh = 30, t = 10, H = t + zeilen.length * zh + 30;
    const pos = (x) => Object.keys(FARBE).filter((k) => k !== 'R').reduce((a, k) => a + Math.max(0, x.m2[k]), 0);
    const neg = (x) => Math.min(0, x.m2.R);
    const xmax = Math.max(...zeilen.map(pos)) * 1.05, xmin = Math.min(0, ...zeilen.map(neg)) * 1.05;
    const X = (v) => l + ((v - xmin) / (xmax - xmin || 1)) * (W - l - rr);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Barwert je Lebenszyklusphase">`;
    const schritt = Math.pow(10, Math.floor(Math.log10(xmax || 1))) / (xmax / Math.pow(10, Math.floor(Math.log10(xmax || 1))) < 3 ? 2 : 1);
    for (let v = Math.ceil(xmin / schritt) * schritt; v <= xmax; v += schritt) {
      s += `<line x1="${X(v)}" y1="${t}" x2="${X(v)}" y2="${H - 24}" stroke="currentColor" stroke-opacity="${v === 0 ? .35 : .1}"/><text x="${X(v)}" y="${H - 8}" font-size="11" text-anchor="middle" fill="currentColor" opacity=".65">${num(v)}</text>`;
    }
    zeilen.forEach((z, i) => {
      const y = t + i * zh + 5, h = zh - 10, ist = r.guenstigste && z.id === r.guenstigste.id, unz = z.id !== 'bestand' && !(z.zulaessig && z.erfuellt);
      s += `<text x="${l - 10}" y="${y + h / 2 + 4}" font-size="12" text-anchor="end" fill="currentColor"${ist ? ' font-weight="600"' : ''} opacity="${unz ? .55 : 1}">${esc(kurzname(z.name))}${unz ? ' *' : ''}</text>`;
      let x = 0;
      for (const k of ['A', 'B2', 'B3', 'B4', 'B6', 'C']) {
        const v = Math.max(0, z.m2[k]); if (!v) continue;
        s += `<rect x="${X(x)}" y="${y}" width="${Math.max(0, X(x + v) - X(x))}" height="${h}" fill="${FARBE[k]}" opacity="${unz ? .45 : .9}"><title>${esc(MOD[k].name)}: ${num(v)} €/m²</title></rect>`;
        x += v;
      }
      if (z.m2.R < 0) s += `<rect x="${X(z.m2.R)}" y="${y}" width="${X(0) - X(z.m2.R)}" height="${h}" fill="${FARBE.R}" opacity=".9"><title>Restwert: ${num(z.m2.R)} €/m²</title></rect>`;
      s += `<text x="${X(x) + 6}" y="${y + h / 2 + 4}" font-size="12" fill="currentColor" font-weight="600">${num(z.m2.summe)}</text>`;
    });
    s += '</svg>';
    const benutzt = Object.keys(FARBE).filter((k) => zeilen.some((z) => Math.abs(z.m2[k]) > 0.005));
    return s + `<p class="scatter-legend">${benutzt.map((k) => `<span><i style="background:${FARBE[k]};border-radius:2px"></i>${esc(MOD[k].name)}</span>`).join('')}</p>`;
  }

  // ---------- Diagramm 2: kumulierter Barwert über die Jahre ----------
  function verlauf(r) {
    const T = r.zeitraum, W = 820, H = 340, l = 58, rr = 150, t = 14, b = 40;
    const linien = [...r.varianten.filter((v) => v.zulaessig && v.erfuellt), ...(r.bestand ? [r.bestand] : [])];
    const ymax = Math.max(...linien.map((x) => Math.max(...x.kumuliert))) * 1.05;
    const X = (j) => l + (j / T) * (W - l - rr), Y = (v) => H - b - (v / (ymax || 1)) * (H - t - b);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Kumulierter Barwert über den Betrachtungszeitraum">`;
    const ys = Math.pow(10, Math.floor(Math.log10(ymax || 1))) / 2;
    for (let v = 0; v <= ymax; v += ys * (ymax / ys > 10 ? 2 : 1)) s += `<line x1="${l}" y1="${Y(v)}" x2="${W - rr}" y2="${Y(v)}" stroke="currentColor" stroke-opacity=".1"/><text x="${l - 8}" y="${Y(v) + 4}" font-size="11" text-anchor="end" fill="currentColor" opacity=".65">${num(v)}</text>`;
    for (let j = 0; j <= T; j += T > 30 ? 10 : 5) s += `<text x="${X(j)}" y="${H - b + 18}" font-size="11" text-anchor="middle" fill="currentColor" opacity=".65">${j}</text>`;
    s += `<text x="${(l + W - rr) / 2}" y="${H - 4}" font-size="12" text-anchor="middle" fill="currentColor" opacity=".8">Jahre nach der Sanierung</text>`;
    s += `<text transform="translate(14 ${(t + H - b) / 2}) rotate(-90)" font-size="12" text-anchor="middle" fill="currentColor" opacity=".8">Barwert kumuliert (€ je m² Wand)</text>`;
    const boxen = [];
    linien.sort((a, c) => c.kumuliert[T] - a.kumuliert[T]).forEach((z) => {
      const ist = r.guenstigste && z.id === r.guenstigste.id, best = z.id === 'bestand';
      const farbe = best ? 'var(--bad)' : ist ? 'var(--brand)' : 'var(--fg-3)';
      const d = z.kumuliert.map((v, j) => `${j ? 'L' : 'M'}${X(j).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ');
      s += `<path d="${d}" fill="none" stroke="${farbe}" stroke-width="${ist || best ? 2.5 : 1.5}"${best ? ' stroke-dasharray="6 4"' : ''} opacity="${ist || best ? 1 : .75}"/>`;
      let ty = Y(z.kumuliert[T]) + 4;
      while (boxen.some((q) => Math.abs(q - ty) < 13)) ty += 13;
      boxen.push(ty);
      s += `<text x="${W - rr + 8}" y="${ty}" font-size="11.5" fill="currentColor"${ist || best ? ' font-weight="600"' : ''}>${esc(kurzname(z.name))}</text>`;
    });
    return s + '</svg><p class="scatter-legend"><span><i style="background:var(--brand)"></i>wirtschaftlichste zulässige Variante</span><span><i style="background:var(--fg-3)"></i>weitere zulässige</span><span><i style="background:var(--bad)"></i>Bestand ohne Dämmung (gestrichelt)</span></p>';
  }

  // ---------- Tabelle ----------
  function tabelle(r) {
    const rang = [...r.varianten].sort((a, b) => a.m2.summe - b.m2.summe);
    const ende = r.parameter.restwert ? 'Restwert' : 'Rückbau';
    const zeile = (z, best) => {
      const unz = !best && !(z.zulaessig && z.erfuellt);
      const amo = best ? '–' : z.amortisation == null ? `nicht in ${r.zeitraum} a` : `${z.amortisation} Jahre`;
      return `<tr class="${unz ? 'unzul' : ''}"><td><b>${esc(z.name)}</b>${best ? '' : `<br><small>${num(z.d * 100)} cm, Nutzungsdauer ${z.nutzungsdauer} a, ${z.ersatz}× Ersatz</small>`}</td>`
        + `<td>${num(z.uNeu, 2)}</td><td>${num(z.m2.A)}</td><td>${num(z.m2.B2 + z.m2.B3)}</td><td>${num(z.m2.B4)}</td><td>${num(z.m2.B6)}</td><td>${num(z.m2.C + z.m2.R)}</td>`
        + `<td class="akt">${num(z.m2.summe)}${best ? '' : `<br><small>${num(z.lo)}–${num(z.hi)}</small>`}</td><td>${eur(z.gesamt.summe)}</td>`
        + `<td>${best ? '–' : z.ersparnis ? eur(z.ersparnis.gesamt) : '–'}</td><td>${amo}</td>`
        + `<td>${best ? '<span class="mini-badge">Vergleich</span>' : unz ? '<span class="mini-badge bad">nicht zulässig</span>' : r.guenstigste && z.id === r.guenstigste.id ? '<span class="mini-badge preisLeistung">wirtschaftlichste</span>' : ''}</td></tr>`;
    };
    return `<div class="scroll"><table class="vergleich lcc-tab"><thead><tr><th>Variante</th><th>U W/(m²K)</th><th>Investition A</th><th>Instandh. B2+B3</th><th>Ersatz B4</th><th>Energie B6</th><th>${ende} ${r.parameter.restwert ? 'R' : 'C'}</th><th>LCC €/m²</th><th>LCC gesamt</th><th>Ersparnis ggü. Bestand</th><th>Amortisation</th><th></th></tr></thead><tbody>`
      + (r.bestand ? zeile(r.bestand, true) : '') + rang.map((z) => zeile(z, false)).join('') + '</tbody></table></div>'
      + '<p class="small">Alle Werte Barwerte in € je m² Wand netto (außer „gesamt“ und „Ersparnis“). Die Spanne unter dem LCC kommt aus der Preisspanne der Excel für Investition und Ersatz. Amortisation: erstes Jahr, in dem der kumulierte Barwert unter dem des Bestands liegt.</p>';
  }

  // ---------- Zahlungsplan einer Variante ----------
  function plan(r) {
    const alle = [...r.varianten, ...(r.bestand ? [r.bestand] : [])];
    const z = alle.find((x) => x.id === st.detail) || r.guenstigste || alle[0];
    if (!z) return '';
    // Jährliche Posten (Inspektion, Energie) zu einer Zeile mit Jahresbereichen zusammenfassen, alle anderen einzeln zeigen.
    const sammel = [];
    for (const e of z.ereignisse) {
      const jaehrlich = e.modul === 'B6' || /Inspektion/.test(e.name);
      const g = jaehrlich && sammel.find((x) => x.jaehrlich && x.modul === e.modul && x.name === e.name);
      if (g) { g.jahre.push(e.jahr); g.nominal += e.nominal; g.barwert += e.barwert; }
      else sammel.push({ modul: e.modul, name: e.name, jaehrlich, jahre: [e.jahr], nominal: e.nominal, barwert: e.barwert });
    }
    sammel.sort((a, b) => a.jahre[0] - b.jahre[0] || a.modul.localeCompare(b.modul));
    const jahre = (g) => {
      const teile = [];
      for (const j of g.jahre) { const t = teile[teile.length - 1]; if (t && t[1] === j - 1) t[1] = j; else teile.push([j, j]); }
      return teile.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ');
    };
    return `<div class="form-row" style="margin-top:0"><label for="lccDetail">Variante</label><select id="lccDetail">${alle.map((x) => `<option value="${x.id}"${x.id === z.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div class="scroll"><table class="vergleich"><thead><tr><th>Jahr</th><th>Phase</th><th>Maßnahme</th><th>nominal €/m²</th><th>Barwert €/m²</th></tr></thead><tbody>`
      + sammel.map((g) => `<tr><td>${jahre(g)}</td><td>${esc(g.modul)}</td><td style="text-align:left">${esc(g.name)}</td><td>${num(g.nominal, 2)}</td><td>${num(g.barwert, 2)}</td></tr>`).join('')
      + `<tr><td></td><td></td><td style="text-align:left"><b>Summe</b></td><td><b>${num(z.m2.nominal, 2)}</b></td><td><b>${num(z.m2.summe, 2)}</b></td></tr></tbody></table></div>`
      + `<p class="small">Heizenergie durch die Wand: ${num(z.energie.kWh, 1)} kWh je m² und Jahr, heute ${num(z.energie.euro, 2)} € je m² und Jahr.</p>`;
  }

  // ---------- Parameter und Annahmen ----------
  function annahmen(r) {
    const p = r.parameter;
    const feld = (key, label, wert, einheit, step, hilfe) => `<label><span>${label}<small>${hilfe}</small></span><span class="field"><input type="number" step="${step}" data-p="${key}" value="${wert}"><span class="unit">${einheit}</span></span></label>`;
    const nd = Object.assign({}, D.NUTZUNGSDAUER, st.nutzungsdauer);
    const iht = (sys, titel) => `<li><b>${titel}:</b> ${D.INSTANDHALTUNG[sys].map((m) => `${esc(m.name)} (${m.modul}) ${m.intervall === 1 ? 'jährlich' : `alle ${m.intervall} Jahre`} ${num(m.kosten, 2)} €/m²${m.geruest ? ` + Gerüst ${num(D.GERUEST)} €/m²` : ''}`).join('; ')}</li>`;
    const exc = r.varianten.find((v) => v.system === 'wdvs'), exv = r.varianten.find((v) => v.system === 'vhf');
    const folge = (v) => v ? `${num(v.m2.B2 + v.m2.B3 + v.m2.B4 + v.m2.C + v.m2.R)} €/m² (Excel-Pauschale ${num(v.folgekostenExcel, 2)} €/m²)` : '–';
    return `<details class="disclosure" id="lccAnnahmen"${st.offen ? ' open' : ''}><summary><span><span class="card-title">Parameter, Annahmen und Quellen</span><span class="card-sub" style="display:block">Zins, Preissteigerung, Energie und Nutzungsdauer lassen sich ändern.</span></span></summary>
      <div class="ann">
        <h4>Wirtschaftliche Randbedingungen</h4>
        <div class="gewichte">
          ${feld('zins', 'Kalkulationszins', num(p.zins * 100, 1).replace(',', '.'), '% / a', 0.1, 'Diskontierung aller Zahlungen auf heute')}
          ${feld('preissteigerung', 'Allgemeine Preissteigerung', num(p.preissteigerung * 100, 1).replace(',', '.'), '% / a', 0.1, 'Instandhaltung, Ersatz, Rückbau')}
          ${feld('energiepreissteigerung', 'Energiepreissteigerung', num(p.energiepreissteigerung * 100, 1).replace(',', '.'), '% / a', 0.1, 'inkl. steigendem CO₂-Preis')}
          ${feld('energiepreis', 'Energiepreis', num(p.energiepreis * 100, 1).replace(',', '.'), 'ct/kWh', 0.5, 'Endenergie netto, Erdgas')}
          ${feld('gradtagzahl', 'Gradtagzahl G20/15', p.gradtagzahl, 'Kd/a', 50, 'Köln, langjähriges Mittel (Annahme)')}
          ${feld('anlagenaufwand', 'Anlagenaufwandszahl', p.anlagenaufwand, '–', 0.05, 'Endenergie je kWh Nutzwärme')}
          ${feld('nd-wdvs', 'Nutzungsdauer WDVS', nd.wdvs, 'a', 5, 'wie LCA-Modul, BBSR prüfen')}
          ${feld('nd-vhf', 'Nutzungsdauer vorgehängte Fassade', nd.vhf, 'a', 5, 'wie LCA-Modul, BBSR prüfen')}
          <label><span>Restwert statt Rückbau am Ende<small>ISO 15686-5: das Gebäude wird weiter genutzt. Aus: Rückbau im Jahr ${r.zeitraum} wie im LCA (Modul C).</small></span><input type="checkbox" data-p="restwert"${p.restwert ? ' checked' : ''}></label>
        </div>
        <button type="button" class="btn btn-sm" id="lccReset">Standardwerte</button>
        <h4>Instandhaltung und Reparatur (Annahmen, je m² Wand, Preisstand 2026, netto)</h4>
        <ul>${iht('wdvs', 'WDVS')}${iht('vhf', 'Vorgehängte Fassade (Faserzement)')}${iht('bestand', 'Bestand ohne Dämmung')}</ul>
        <h4>Rückbau und Entsorgung C1–C4 (Annahme, €/m²)</h4>
        <ul><li>WDVS: EPS ${D.RUECKBAU.wdvs.eps}, Mineralwolle ${D.RUECKBAU.wdvs.mw}, Holzfaser ${D.RUECKBAU.wdvs.holzfaser}. Vorgehängte Fassade: EPS ${D.RUECKBAU.vhf.eps}, Mineralwolle ${D.RUECKBAU.vhf.mw}, Holzfaser ${D.RUECKBAU.vhf.holzfaser}.</li></ul>
        <h4>Abgleich mit der Excel</h4>
        <ul><li>Folgekosten ohne Energie (B2 + B3 + B4 + C/R) im Modul: WDVS ${folge(exc)}, vorgehängte Fassade ${folge(exv)}. Die Excel nennt weder Zeitraum noch Bestandteile ihrer Pauschale; das Modul rechnet den Ersatz am Ende der Nutzungsdauer ausdrücklich mit.</li></ul>
        <h4>Nicht enthalten</h4>
        <ul>${D.NICHT_ENTHALTEN.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        <h4>Grundlagen und Quellen</h4>
        <ul>${D.QUELLEN.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      </div></details>`;
  }

  function render() {
    if (root.hidden && !render.erzwingen) return;
    const kopf = `<div class="page-head"><h2>Lebenszykluskosten</h2><p>Was jede Dämmvariante über ${st.zeitraum} Jahre kostet: Investition, Instandhaltung, Ersatz, Heizenergie und Rückbau als Barwert nach DIN EN ISO 15686-5 und DIN EN 16627.</p></div>`;
    let r;
    try { r = rechnen(); } catch (err) { root.innerHTML = `<div class="page">${kopf}<section class="card"><p class="bad">${esc(err.message)}</p></section></div>`; return; }
    if (!r) { root.innerHTML = `<div class="page">${kopf}<section class="card"><p>Noch keine Berechnung. Bitte zuerst im Reiter „Aufmaß“ die Flächen bestimmen und im Reiter „Sanierung“ das Gebäude beschreiben.</p></section></div>`; return; }
    const quelle = r.flaechenQuelle === 'aufmass' ? 'aus dem Aufmaß' : 'angenommen';
    const steuer = `<div class="rec-steuer"><div class="seg" role="group" aria-label="Betrachtungszeitraum">${D.ZEITRAEUME.map((T) => `<button type="button" data-zr="${T}" class="${st.zeitraum === T ? 'active' : ''}">${T} Jahre</button>`).join('')}</div>
      <span class="small">Betrachtungszeitraum · Wand netto ${num(r.flaeche, 1)} m² (${quelle}) · Zins ${num(r.parameter.zins * 100, 1)} %, Preissteigerung ${num(r.parameter.preissteigerung * 100, 1)} %, Energie ${num(r.parameter.energiepreissteigerung * 100, 1)} % pro Jahr · ohne Fenster</span></div>`;
    const g = r.guenstigste, b = r.bestand;
    const kpis = `<section class="card"><div class="stats lcc-kpis">
        <div class="stat"><div class="v">${g ? eur(g.gesamt.summe) : '–'}</div><div class="l">Wirtschaftlichste: ${g ? esc(g.name) : 'keine zulässige Variante'}</div></div>
        <div class="stat"><div class="v">${b ? eur(b.gesamt.summe) : '–'}</div><div class="l">Bestand ohne Dämmung (Instandhaltung und Heizenergie)</div></div>
        <div class="stat"><div class="v">${g && g.ersparnis ? eur(g.ersparnis.gesamt) : '–'}</div><div class="l">Ersparnis gegenüber dem Bestand in ${r.zeitraum} Jahren</div></div>
        <div class="stat"><div class="v">${g ? (g.amortisation == null ? '–' : g.amortisation + ' Jahre') : '–'}</div><div class="l">Amortisation (dynamisch)${g && g.amortisation == null ? `: nicht innerhalb von ${r.zeitraum} Jahren` : ''}</div></div>
      </div></section>`;
    const warn = r.uebersprungen && r.uebersprungen.length ? `<section class="card"><p class="bad">Ohne Preis und daher nicht gerechnet: ${r.uebersprungen.map(esc).join(', ')}. Bitte Schlüssel im Modul Sanierung bzw. in src/kosten-data.js prüfen.</p></section>` : '';
    root.innerHTML = `<div class="page">${kopf}${steuer}${warn}${kpis}
      <section class="card"><h2 class="card-title">Barwert je Lebenszyklusphase</h2><p class="card-sub">€ je m² Wand netto. Kürzester Balken = geringste Lebenszykluskosten.${r.varianten.some((v) => !(v.zulaessig && v.erfuellt)) ? ' * nicht zulässig (Brandschutz oder GModG).' : ''}</p>${balken(r)}</section>
      <section class="card"><h2 class="card-title">Kostenverlauf über die Jahre</h2><p class="card-sub">Kumulierter Barwert je m². Wo eine Linie die gestrichelte Bestandslinie unterschreitet, hat sich die Dämmung bezahlt gemacht. Sprünge: Instandhaltung und Ersatz.</p>${verlauf(r)}</section>
      <section class="card"><h2 class="card-title">Zahlen im Detail</h2>${tabelle(r)}</section>
      <section class="card"><h2 class="card-title">Zahlungsplan</h2><p class="card-sub">Alle Zahlungen einer Variante mit Jahr, Lebenszyklusphase und Barwert.</p>${plan(r)}</section>
      <section class="card">${annahmen(r)}</section></div>`;
  }

  root.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-zr]'); if (b) { st.zeitraum = +b.dataset.zr; render(); return; }
    if (ev.target.id === 'lccReset') { st.parameter = {}; st.nutzungsdauer = {}; st.offen = true; render(); }
  });
  root.addEventListener('toggle', (ev) => { if (ev.target.id === 'lccAnnahmen') st.offen = ev.target.open; }, true);
  root.addEventListener('change', (ev) => {
    const el = ev.target;
    if (el.id === 'lccDetail') { st.detail = el.value; render(); return; }
    const k = el.dataset && el.dataset.p; if (!k) return;
    st.offen = true;
    if (k === 'restwert') { st.parameter.restwert = el.checked; render(); return; }
    const v = parseFloat(String(el.value).replace(',', '.'));
    if (k.startsWith('nd-')) { if (v > 0) st.nutzungsdauer[k.slice(3)] = v; else delete st.nutzungsdauer[k.slice(3)]; render(); return; }
    const prozent = ['zins', 'preissteigerung', 'energiepreissteigerung', 'energiepreis'].includes(k);
    if (Number.isFinite(v) && (k !== 'anlagenaufwand' || v > 0) && (prozent && k !== 'energiepreis' ? v > -100 : v >= 0)) st.parameter[k] = prozent ? v / 100 : v; else delete st.parameter[k];
    render();
  });
  window.addEventListener('sanierung', (e) => { letztes = e.detail; render(); });
  document.querySelectorAll('.tabs [data-tab=tabLcc]').forEach((b) => b.addEventListener('click', () => { render.erzwingen = true; setTimeout(() => { render.erzwingen = false; render(); }, 0); }));
  window.LccUI = { ergebnis: () => { try { return rechnen(); } catch (e) { return null; } } };
})();
