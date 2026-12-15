/* Reiter „LCA · CO₂-Vergleich“
 * Zwei Ansichten: Fassaden-Konfigurator (zuerst; eine Konfiguration, auf Knopfdruck A/B; Vorlagen aus D.VORLAGEN; Ergebnis je Schicht und
 * verwendete Datensätze) und Aufbau-Varianten Übersicht (opake Fassade und Fenster mit Kontextfiltern, Vorschau des Aufbaus, alle Varianten).
 * Nicht zulässige Varianten (Brandschutz, Uw) werden in den Diagrammen ausgeblendet und benannt, in Tabellen und Auswahllisten rot markiert.
 * Globale Filter: Zeitraum (30 | 50 Jahre) und Bezug (je m² | gesamte Fläche).
 * Standardvarianten als Standard, alle Varianten auf Wunsch; ungewöhnliche Kombinationen markiert (Einstufung in lca-data.js).
 * Vollständige Ergebnistabelle (auch als CSV), Annahmen und Datensätze, PDF-Export.
 *
 * EINGANG: Ereignis 'sanierung' bzw. window.SanierungUI.ergebnis() (Modul Sanierung) – siehe docs/schnittstelle-lca.md.
 * RECHNUNG: src/lca.js mit Daten aus src/lca-data.js. */
(function () {
  'use strict';
  const D = window.LcaDaten, L = window.Lca, B = window.Bauphysik;
  const root = document.getElementById('tabLca');
  if (!root || !D || !L) return;

  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');
  const fmtKg = (v) => fmt(v, Math.abs(v) >= 1000 ? 0 : 1);
  const T = D.ZEITRAEUME;                       // [30, 50]
  const NAME = L.NAME;
  const FARBE = { 30: 'var(--brand)', 50: 'var(--c-premium)' };
  const C_WAND = 'var(--c-facade)', C_FENSTER = 'var(--c-window)';
  const C_A = '#2f7d6d', C_B = '#d08c2b';       // wie bisher: Option A / B

  // ---------- Zustand ----------
  const st = {
    ansicht: 'konfigurator',   // 'konfigurator' (zuerst) | 'varianten' (Aufbau-Varianten Übersicht)
    zeit: '50',                // globaler Zeitraum: '30' | '50'
    bezug: 'm2',               // 'm2' = je m² Bauteilfläche, 'gesamt' = ganze Fläche aus dem Aufmaß
    umfang: 'standard',        // 'standard' | 'alle'
    fSystem: 'alle', fDaemm: 'alle', wRahmen: 'alle', wGlas: 'alle',
    dickeModus: 'exakt',       // 'exakt' = gleiche Dämmwirkung (U = 0,24), 'platte' = Ausführungsdicke
    tabelleOffen: false, annahmenOffen: false, merkmaleOffen: { a: false, b: false },
    vergleich: false,          // false = nur eine Konfiguration (erste Ansicht), true = A und B nebeneinander
    pdfUmfang: 'a',            // 'a' | 'b' = nur diese Konfiguration, 'alle' = Gesamtbericht
    // Voreinstellung: zwei Vorlagen (lca-data.js → VORLAGEN): WDVS EPS und VHF in Holzbauweise wie im Modul Kosten
    a: { ...D.VORLAGEN.wdvs.konfig },
    b: { ...D.VORLAGEN.vhf.konfig },
  };
  let basis = null;   // aufbereitete Eingangsdaten
  let letztes = null; // letztes Ergebnis (für PDF und CSV)
  const tSel = () => +st.zeit;

  // ---------- Eingangsdaten aus dem Modul Sanierung ----------
  function basisAus(san) {
    const b = { hinweise: [], quelle: 'annahme', wandNetto: 250, fensterListe: [], rahmenanteil: D.FENSTER_STANDARD.rahmenanteil, wand: null, gk: null, gkName: null, dicken: {}, uw: {} };
    if (san && san.bezugsflaeche_m2 > 0) {
      b.wandNetto = san.bezugsflaeche_m2;
      b.quelle = san.flaechen ? san.flaechen.quelle : 'annahme';
      b.fensterListe = (san.flaechen && san.flaechen.fenster) || [];
      if (san.fenster && san.fenster.rahmenanteil >= 0) b.rahmenanteil = san.fenster.rahmenanteil;
      if (san.fenster) san.fenster.optionen.forEach((o) => { b.uw[o.rahmen + '-' + o.verglasung] = o; });
    } else {
      b.hinweise.push('Keine Flächen aus dem Modul Sanierung – Beispielwerte der Excel (250 m² Wand, Normfenster).');
    }
    b.fensterFlaeche = b.fensterListe.reduce((a, f) => a + f.b * f.h, 0);
    if (!b.fensterListe.length && !san) b.fensterFlaeche = 40;
    b.geo = L.fensterGeometrie(b.fensterListe, b.rahmenanteil);
    try {
      if (!B || !san || !san.wand) throw new Error('Modul Sanierung nicht verfügbar');
      b.wand = B.bestandswand(san.wand.baujahr, san.wand.konstruktion, san.wand.gesamtDicke_m);
      b.gk = san.gebaeude ? san.gebaeude.gebaeudeklasse : null;
      b.gkName = b.gk ? B.GEBAEUDEKLASSEN[b.gk].kurz : null;
      for (const dk of ['mw', 'eps', 'holzfaser']) {
        b.dicken['wdvs|' + dk] = B.daemmdicke(b.wand, 'wdvs', dk, { gk: b.gk });
        for (const uk of ['holz', 'alu']) b.dicken['vhf|' + dk + '|' + uk] = B.daemmdicke(b.wand, 'vhf', dk, { gk: b.gk, uk });
      }
    } catch (e) {
      b.wand = null;
      b.hinweise.push('Dämmdicken: ' + e.message + ' – es gelten die Startwerte der Excel (160 mm, Holzfaser 180 mm).');
    }
    return b;
  }

  function daemmInfo(system, k) {
    if (!basis || !basis.wand) return null;
    return basis.dicken[system === 'wdvs' ? 'wdvs|' + k.daemmstoff : 'vhf|' + k.daemmstoff + '|' + k.uk] || null;
  }
  function daemmDicke(system, k) {
    const di = daemmInfo(system, k);
    if (di) return st.dickeModus === 'platte' ? di.d : di.dTheoretisch;
    return D.SCHICHTEN[system].find((s) => s.wahl === k.daemmstoff).d;
  }
  function ctxFuer(system, k) {
    const di = system === 'fenster' ? null : daemmInfo(system, k);
    return { fenster: basis.geo, dicke: () => (di ? (st.dickeModus === 'platte' ? di.d : di.dTheoretisch) : undefined) };
  }
  const zulaessig = (system, k) => { const di = daemmInfo(system, k); return !di || !di.brandschutz || di.brandschutz.zulaessig; };

  function fassadeRechnen(v) {
    return { ...v, r: L.jeZeitraum(v.system, v.konfig, ctxFuer(v.system, v.konfig)), ok: zulaessig(v.system, v.konfig), di: daemmInfo(v.system, v.konfig), e: L.einstufung(v.id), flaeche: basis.wandNetto, dicke: daemmDicke(v.system, v.konfig) };
  }
  function fensterRechnen(v) {
    const uw = basis.uw[v.konfig.rahmen + '-' + v.konfig.verglasung] || null;
    return { ...v, r: L.jeZeitraum('fenster', v.konfig, ctxFuer('fenster', v.konfig)), uw, ok: !uw || uw.erfuellt, e: L.einstufung(v.id), flaeche: basis.fensterFlaeche };
  }
  /** Wert einer Variante im gewählten Zeitraum und Bezug. */
  const wert = (v, tt = tSel()) => v.r[tt].total * (st.bezug === 'gesamt' ? v.flaeche : 1);
  const einheit = (bauteil) => (st.bezug === 'gesamt'
    ? `kg CO₂-Äq. für ${fmt(bauteil === 'fenster' ? basis.fensterFlaeche : basis.wandNetto, 1)} m² ${bauteil === 'fenster' ? 'Fenster' : 'Wand netto'}`
    : `kg CO₂-Äq./m² ${bauteil === 'fenster' ? 'Fensterfläche' : 'opake Wandfläche'}`);
  const kurz = (n) => n.replace('Fenster ', '').replace('-Verglasung', '').replace('mineralischer Putz', 'min. Putz').replace('Holzbekleidung', 'Holz-Bekl.').replace('Metallbekleidung', 'Alu-Bekl.');
  const marke = (v) => (v.e.typ === 'ungewoehnlich' ? ' ◇' : '') + (v.ok ? '' : ' ✗');

  // ---------- Diagramme (SVG, ohne Bibliothek) ----------
  function niceMax(v) {
    if (!(v > 0)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }
  /** Balkendiagramm: zeilen = [{ label, wert, farbe, gedimmt, hinweis }] */
  function balken(zeilen, o = {}) {
    const kompakt = root.clientWidth > 0 && root.clientWidth < 640;
    const W = kompakt ? 420 : (o.W || 760), labelW = kompakt ? 0 : (o.labelW || 300), padR = 60, top = 24;
    const barH = 18, labelH = kompakt ? 18 : 0, rowH = labelH + barH + 10;
    const H = top + zeilen.length * rowH + 6;
    const werte = zeilen.map((z) => z.wert).filter(Number.isFinite);
    const max = niceMax(Math.max(0, ...werte)), min = Math.min(0, ...werte) < 0 ? -niceMax(-Math.min(...werte)) : 0;
    const x0 = labelW + 8, bw = W - x0 - padR;
    const X = (v) => x0 + ((v - min) / (max - min || 1)) * bw;
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.titel || 'Diagramm')}" style="max-width:${W}px">`;
    for (let i = 0; i <= 4; i++) {
      const v = min + ((max - min) * i) / 4, x = X(v);
      s += `<line x1="${x}" y1="${top - 4}" x2="${x}" y2="${H - 4}" stroke="currentColor" stroke-opacity="${v === 0 ? 0.35 : 0.12}"/>`;
      s += `<text x="${x}" y="${top - 9}" font-size="12" text-anchor="middle" fill="currentColor" opacity=".6">${fmt(v, 0)}</text>`;
    }
    zeilen.forEach((z, i) => {
      const y = top + i * rowH, op = z.gedimmt ? 0.35 : 1, ty = kompakt ? y + 11 : y + barH / 2 + 4;
      if (z.id) s += `<g class="bz${i === 0 ? ' aktiv' : ''}" data-vid="${esc(z.id)}" tabindex="0" role="button" aria-label="Aufbau zeigen: ${esc(z.label)}"><rect class="treffer" x="0" y="${y - 3}" width="${W}" height="${rowH}" rx="4"/>`;
      s += `<text x="${kompakt ? 0 : labelW}" y="${ty}" font-size="13.5" text-anchor="${kompakt ? 'start' : 'end'}" fill="currentColor" opacity="${z.gedimmt ? 0.55 : 0.9}">${esc(z.label)}${z.hinweis ? `<title>${esc(z.hinweis)}</title>` : ''}</text>`;
      if (!Number.isFinite(z.wert)) { if (z.id) s += '</g>'; return; }
      const yy = y + labelH, xa = X(Math.min(0, z.wert)), xb = X(Math.max(0, z.wert));
      s += `<rect x="${xa}" y="${yy}" width="${Math.max(1.5, xb - xa)}" height="${barH}" rx="3" style="fill:${z.farbe || 'var(--brand)'}" opacity="${op}"><title>${esc(z.label)}: ${fmtKg(z.wert)} ${esc(o.einheit || '')}${z.hinweis ? ' · ' + esc(z.hinweis) : ''}</title></rect>`;
      s += `<text x="${(z.wert < 0 ? xa : xb) + (z.wert < 0 ? -4 : 4)}" y="${yy + barH - 4}" font-size="12.5" text-anchor="${z.wert < 0 ? 'end' : 'start'}" fill="currentColor" opacity=".85">${fmtKg(z.wert)}</text>`;
      if (z.id) s += '</g>';
    });
    return s + '</svg>';
  }

  /** Ring für die Anteile Wand/Fenster. teile = [{ wert, farbe }] (nur positive Werte). */
  function ring(teile, mitte, unter) {
    const sum = teile.reduce((a, t) => a + Math.max(0, t.wert), 0);
    const r = 46, u = 2 * Math.PI * r;
    let off = 0, s = `<svg class="ring" viewBox="0 0 120 120" role="img" aria-label="Anteile Wand und Fenster"><circle cx="60" cy="60" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".08" stroke-width="14"/>`;
    teile.forEach((t) => {
      const l = sum > 0 ? (Math.max(0, t.wert) / sum) * u : 0;
      s += `<circle cx="60" cy="60" r="${r}" fill="none" style="stroke:${t.farbe}" stroke-width="14" stroke-dasharray="${l} ${u - l}" stroke-dashoffset="${-off}" transform="rotate(-90 60 60)"/>`;
      off += l;
    });
    return s + `<text x="60" y="58" text-anchor="middle" font-size="15" font-weight="650" fill="currentColor">${esc(mitte)}</text><text x="60" y="74" text-anchor="middle" font-size="9" fill="currentColor" opacity=".65">${esc(unter)}</text></svg>`;
  }

  /** Gestapelte Balken (Wand + Fenster) für den Vergleich der Konfigurationen. */
  function stapel(zeilen) {
    const W = 760, labelW = 120, top = 8, barH = 22, rowH = 34, padR = 90;
    const H = top + zeilen.length * rowH;
    const max = niceMax(Math.max(1, ...zeilen.map((z) => z.teile.reduce((a, t) => a + Math.max(0, t.wert), 0))));
    const X = (v) => labelW + 8 + (v / max) * (W - labelW - 8 - padR);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Vergleich der Konfigurationen" style="max-width:${W}px">`;
    zeilen.forEach((z, i) => {
      const y = top + i * rowH; let acc = 0;
      s += `<text x="${labelW}" y="${y + barH / 2 + 4}" font-size="12.5" text-anchor="end" fill="currentColor" font-weight="600">${esc(z.label)}</text>`;
      z.teile.forEach((t) => {
        const v = Math.max(0, t.wert);
        s += `<rect x="${X(acc)}" y="${y}" width="${Math.max(0, X(acc + v) - X(acc))}" height="${barH}" style="fill:${t.farbe}"><title>${esc(t.name)}: ${fmtKg(t.wert)} kg CO₂-Äq.</title></rect>`;
        acc += v;
      });
      s += `<rect x="${X(0)}" y="${y}" width="${X(acc) - X(0)}" height="${barH}" rx="4" fill="none" style="stroke:${z.farbe}" stroke-width="2"/>`;
      s += `<text x="${X(acc) + 6}" y="${y + barH / 2 + 4}" font-size="12" fill="currentColor">${fmt(z.summe, 0)} kg CO₂-Äq.</text>`;
    });
    return s + '</svg>';
  }

  // ---------- Wandschnitt (Axonometrie, gestuft wie ein Bauteilmodell) ----------
  const MAT = {
    bestand: { f: '#c9744f', name: 'Bestandswand (Mauerwerk)' }, kleber: { f: '#b9b6ae' }, armierung: { f: '#d9d6cf' },
    mw: { f: '#e7c552' }, eps: { f: '#f4f4f1' }, holzfaser: { f: '#b98a57' },
    mineralisch: { f: '#efe9dd' }, silikat: { f: '#e9e4e6' }, bahn: { f: '#2f3237' },
    holz: { f: '#b47c46' }, alu: { f: '#b9c0c9' }, luft: { f: null },
  };
  function farbton(hex, f) {
    const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255];
    return '#' + c.map((x) => Math.round(f >= 0 ? x + (255 - x) * f : x * (1 + f)).toString(16).padStart(2, '0')).join('');
  }
  function schichtenFuer(k) {
    const dD = daemmDicke(k.system, k);
    const wandD = basis.wand ? basis.wand.gesamtDicke : 0.30;
    const S = [{ key: 'bestand', name: `Bestandswand ${fmt(wandD * 100, 0)} cm (bleibt)`, d: wandD }];
    if (k.system === 'wdvs') {
      S.push({ key: 'kleber', name: 'Klebemörtel ≈ 5 mm', d: 0.005 });
      S.push({ key: k.daemmstoff, name: `Dämmung ${NAME.daemmstoff[k.daemmstoff]} ${fmt(dD * 100, 1)} cm`, d: dD });
      S.push({ key: 'armierung', name: 'Armierungsmörtel mit Gewebe 4 mm', d: 0.004 });
      S.push({ key: k.putz, name: k.putz === 'silikat' ? 'Oberputz Silikat 2 mm' : 'Oberputz mineralisch 3 mm', d: k.putz === 'silikat' ? 0.002 : 0.003 });
    } else {
      S.push({ key: k.daemmstoff, name: `Dämmung ${NAME.daemmstoff[k.daemmstoff]} ${fmt(dD * 100, 1)} cm, dazwischen ${k.uk === 'holz' ? 'Grundlattung Holz' : 'Alu-Wandhalter'}`, d: dD, uk: k.uk });
      S.push({ key: 'bahn', name: 'Fassadenbahn (winddicht, diffusionsoffen)', d: 0.001 });
      S.push({ key: 'luft', name: `Hinterlüftung ≈ 4 cm, ${k.uk === 'holz' ? 'Traglattung Holz' : 'Alu-Tragprofile'}`, d: 0.04, uk: k.uk });
      S.push({ key: k.bekleidung === 'holz' ? 'holz' : 'alu', name: k.bekleidung === 'holz' ? 'Bekleidung Lärche 24 mm' : 'Bekleidung Aluminiumblech 2 mm', d: k.bekleidung === 'holz' ? 0.024 : 0.002, aussen: k.bekleidung });
    }
    return S;
  }
  function wandSchnitt(k, pre, kompakt = false) {
    const S = schichtenFuer(k);
    const sum = S.reduce((a, l) => a + l.d, 0), sc = 150 / Math.max(sum, 0.45);
    const dx = 0.6, dy = -0.42, Dp = 150, yB = 330, x0 = 10;
    const P = (x, y, d) => `${(x + d * dx).toFixed(1)},${(y + d * dy).toFixed(1)}`;
    const poly = (pts, fill, extra = '') => `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="#4a4a4a" stroke-width=".5" stroke-linejoin="round" ${extra}/>`;
    let defs = `<pattern id="${pre}-bestand" width="16" height="9" patternUnits="userSpaceOnUse"><rect width="16" height="9" fill="${MAT.bestand.f}"/><path d="M0 .5H16M0 4.5H16M5 .5V4.5M13 4.5V8.5" stroke="#8d4a2f" stroke-width=".7"/></pattern>
      <pattern id="${pre}-mw" width="14" height="8" patternUnits="userSpaceOnUse"><rect width="14" height="8" fill="${MAT.mw.f}"/><path d="M0 4q3.5-4 7 0t7 0" stroke="#b8962a" stroke-width=".7" fill="none"/></pattern>
      <pattern id="${pre}-eps" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill="${MAT.eps.f}"/><circle cx="2" cy="2" r=".8" fill="#c9c9c4"/><circle cx="5.5" cy="5" r=".7" fill="#d4d4cf"/></pattern>
      <pattern id="${pre}-holzfaser" width="10" height="4" patternUnits="userSpaceOnUse"><rect width="10" height="4" fill="${MAT.holzfaser.f}"/><path d="M0 2H10" stroke="#8a6238" stroke-width=".6"/></pattern>`;
    let s = '', x = x0;
    const marken = [];
    S.forEach((l, i) => {
      const w = Math.max(5, l.d * sc), yT = 100 + i * 17, m = MAT[l.key] || { f: '#cccccc' };
      if (l.key === 'luft') {
        // Traglattung bzw. Alu-Profile in der Luftschicht (von hinten nach vorn zeichnen)
        const bd = l.uk === 'holz' ? 9 : 4, fb = l.uk === 'holz' ? MAT.holz.f : MAT.alu.f;
        for (const d of [Dp - 14, Dp * 0.5, 8]) {
          s += poly([P(x, yT, d + bd), P(x + w, yT, d + bd), P(x + w, yB, d + bd), P(x, yB, d + bd)], farbton(fb, -0.2));
          s += poly([P(x, yT, d), P(x + w, yT, d), P(x + w, yB, d), P(x, yB, d)], fb);
          s += poly([P(x, yT, d), P(x + w, yT, d), P(x + w, yT, d + bd), P(x, yT, d + bd)], farbton(fb, 0.35));
        }
      } else {
        const front = ['bestand', 'mw', 'eps', 'holzfaser'].includes(l.key) ? `url(#${pre}-${l.key})` : m.f;
        s += poly([P(x, yT, 0), P(x + w, yT, 0), P(x + w, yB, 0), P(x, yB, 0)], front);
        s += poly([P(x, yT, 0), P(x + w, yT, 0), P(x + w, yT, Dp), P(x, yT, Dp)], farbton(m.f, 0.3));
        s += poly([P(x + w, yT, 0), P(x + w, yT, Dp), P(x + w, yB, Dp), P(x + w, yB, 0)], farbton(m.f, -0.12));
        if (l.uk) { // Grundlattung / Wandhalter im Querschnitt der Dämmebene
          for (const yy of [yT + 40, yT + 120]) {
            s += l.uk === 'holz'
              ? `<rect x="${x}" y="${yy}" width="${w}" height="12" fill="${MAT.holz.f}" stroke="#4a4a4a" stroke-width=".5"/>`
              : `<rect x="${x}" y="${yy + 4}" width="${w}" height="3" fill="${MAT.alu.f}" stroke="#4a4a4a" stroke-width=".4"/>`;
          }
        }
        if (i === S.length - 1) { // Außenseite: Textur der Bekleidung bzw. des Putzes
          const xr = x + w;
          if (l.aussen === 'holz') for (let yy = yT + 9; yy < yB; yy += 10) s += `<polyline points="${P(xr, yy, 0)} ${P(xr, yy, Dp)}" stroke="#7d532b" stroke-width=".7" fill="none"/>`;
          else if (l.aussen === 'alu') for (let d = 22; d < Dp; d += 26) s += `<polyline points="${P(xr, yT, d)} ${P(xr, yB, d)}" stroke="#7e8792" stroke-width="1" fill="none"/>`;
        }
      }
      marken.push({ nr: i + 1, x: x + w / 2, y: yT, d: Math.min(Dp - 12, 18 + i * 24) });
      l.nr = i + 1; l.farbe = l.key === 'luft' ? null : m.f;
      x += w;
    });
    if (!kompakt) marken.forEach((mk) => {
      const [px, py] = P(mk.x, mk.y, mk.d).split(',').map(Number);
      s += `<circle cx="${px}" cy="${py}" r="7" fill="var(--surface)" stroke="currentColor" stroke-width="1"/><text x="${px}" y="${py + 3.2}" font-size="9" text-anchor="middle" fill="currentColor" font-weight="600">${mk.nr}</text>`;
    });
    const W = Math.ceil(x + Dp * dx + 12);
    s += `<text x="${x0}" y="${yB + 16}" font-size="10" fill="currentColor" opacity=".6">innen</text><text x="${x}" y="${yB + 16}" font-size="10" text-anchor="end" fill="currentColor" opacity=".6">außen →</text>`;
    const svg = `<svg class="schnitt" viewBox="0 0 ${W} ${yB + 22}" role="img" aria-label="Wandaufbau ${esc(k.system.toUpperCase())}"><defs>${defs}</defs>${s}</svg>`;
    if (kompakt) return svg;
    const liste = `<ol class="schichtliste">${S.map((l) => `<li><span class="nr">${l.nr}</span><i style="background:${l.farbe || 'transparent'}"></i>${esc(l.name)}</li>`).join('')}</ol>`;
    return `<div class="wandschnitt">${svg}${liste}</div>`;
  }

  // ---------- Merkmale und Hinweise ----------
  /** Merkmale je Bauteil (neutral, aus OPTIONEN) und rechnerische Hinweise zur Konfiguration. */
  function merkmale(k, r, rAndere, labelAndere) {
    const O = D.OPTIONEN, teile = [['System', O.system[k.system]], ['Dämmstoff', O.daemmstoff[k.daemmstoff]]];
    if (k.system === 'wdvs') teile.push(['Oberputz', O.putz[k.putz]]); else teile.push(['Unterkonstruktion', O.uk[k.uk]], ['Bekleidung', O.bekleidung[k.bekleidung]]);
    teile.push(['Fensterrahmen', O.rahmen[k.rahmen]], ['Verglasung', O.verglasung[k.verglasung]]);
    const gruppen = teile.map(([bauteil, t]) => ({ bauteil, name: t.name, entwurf: t.quelle === 'entwurf', punkte: [...t.vorteile, ...t.nachteile] }));
    const hinweise = [];
    const e = L.einstufung(fassadeId(k));
    if (e.typ === 'ungewoehnlich') hinweise.push(`◇ Ungewöhnliche Kombination: ${e.grund}`);
    const di = daemmInfo(k.system, k);
    if (di && di.brandschutz && !di.brandschutz.zulaessig) hinweise.push(`✗ Brandschutz: ${di.brandschutz.grund}`);
    else if (di && di.brandschutz && di.brandschutz.auflage) hinweise.push(`Brandschutz-Auflage: ${di.brandschutz.auflage}`);
    const uw = basis.uw[k.rahmen + '-' + k.verglasung];
    if (uw && !uw.erfuellt) hinweise.push(`✗ Fenster: Uw ${fmt(uw.uwNeu, 2)} > 1,3 W/(m²K) (GModG)`);
    const tt = tSel(), a = r[tt].summe, b = rAndere ? rAndere[tt].summe : 0;
    if (a > 0 && b > 0) {
      const p = ((a - b) / b) * 100;
      hinweise.push(Math.abs(p) < 1 ? `CO₂ über ${tt} a: etwa gleich wie ${labelAndere}` : `CO₂ über ${tt} a: ${fmt(Math.abs(p), 0)} % ${p < 0 ? 'weniger' : 'mehr'} als ${labelAndere} (${fmt(a, 0)} vs. ${fmt(b, 0)} kg CO₂-Äq.)`);
    }
    const ers = r[T[T.length - 1]].wand.schichten.filter((s) => s.n > 0);
    if (ers.length) hinweise.push(`Austausch innerhalb von ${T[T.length - 1]} Jahren: ${[...new Set(ers.map((s) => s.name.replace(/^.*?: /, '')))].join(', ')} (Nutzungsdauer ${[...new Set(ers.map((s) => s.rsl))].join('/')} a)`);
    return { gruppen, hinweise };
  }

  // ---------- Konfiguration (Wand + Fenster) ----------
  const fassadeAusKonfig = (k) => (k.system === 'wdvs' ? { system: 'wdvs', konfig: { daemmstoff: k.daemmstoff, putz: k.putz } } : { system: 'vhf', konfig: { daemmstoff: k.daemmstoff, uk: k.uk, bekleidung: k.bekleidung } });
  const fensterAusKonfig = (k) => ({ konfig: { rahmen: k.rahmen, verglasung: k.verglasung } });
  const fassadeId = (k) => (k.system === 'wdvs' ? `wdvs-${k.daemmstoff}-${k.putz}` : `vhf-${k.daemmstoff}-${k.uk}-${k.bekleidung}`);
  const fensterId = (k) => `fenster-${k.rahmen}-${k.verglasung}`;
  function gesamtFuer(fas, fen) {
    const ctxW = ctxFuer(fas.system, fas.konfig), ctxF = ctxFuer('fenster', fen.konfig), r = {};
    T.forEach((tt) => {
      const w = L.bilanz(fas.system, fas.konfig, tt, ctxW), f = L.bilanz('fenster', fen.konfig, tt, ctxF);
      const opak = w.total * basis.wandNetto, fe = f.total * basis.fensterFlaeche;
      r[tt] = { opakM2: w.total, fensterM2: f.total, opak, fenster: fe, summe: opak + fe, wand: w, fensterBilanz: f };
    });
    return r;
  }
  function konfigName(k) {
    const f = fassadeAusKonfig(k);
    return `${L.fassadenName(f.system, f.konfig)} + ${L.fensterName(fensterAusKonfig(k).konfig).replace('-Verglasung', '')}`;
  }
  const opt = (obj, sel) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(v)}</option>`).join('');
  /** Fensterkombination zulässig (Uw ≤ 1,3 nach Modul Sanierung)? */
  const fensterZul = (rahmen, verglasung) => { const uw = basis.uw[rahmen + '-' + verglasung]; return !uw || uw.erfuellt; };
  /** Ist die Konfiguration k zulässig? Liefert { ok, gruende[] } (Brandschutz der Wand, Uw der Fenster). */
  function zulaessigkeit(k) {
    const gruende = [], di = daemmInfo(k.system, k);
    if (di && di.brandschutz && !di.brandschutz.zulaessig) gruende.push('Brandschutz: ' + di.brandschutz.grund);
    if (!fensterZul(k.rahmen, k.verglasung)) gruende.push('Fenster: Uw > 1,3 W/(m²K)');
    return { ok: !gruende.length, gruende };
  }
  /** Wert w für Feld f zulässig (bei sonst gleicher Konfiguration k)? */
  function wertZul(k, f, w) {
    const kk = { ...k, [f]: w };
    return f === 'rahmen' || f === 'verglasung' ? fensterZul(kk.rahmen, kk.verglasung) : zulaessig(kk.system, kk);
  }
  /** Auswahlliste; nicht zulässige Werte werden mit „✗ nicht zulässig“ markiert, die Liste rot, wenn der gewählte Wert unzulässig ist. */
  function auswahlZ(k, f, obj) {
    // nur markieren, wenn dieses Feld die Ursache ist (ein anderer Wert wäre zulässig); sonst liegt es an einem anderen Feld
    const ok = Object.fromEntries(Object.keys(obj).map((w) => [w, wertZul(k, f, w)]));
    const ursache = Object.values(ok).some(Boolean);
    const o = Object.entries(obj).map(([w, t]) => `<option value="${w}"${w === k[f] ? ' selected' : ''}>${esc(t)}${ursache && !ok[w] ? ' ✗ nicht zulässig' : ''}</option>`).join('');
    return `<select data-f="${f}"${ursache && !ok[k[f]] ? ' class="bad"' : ''}>${o}</select>`;
  }
  function konfigFormular(id, k) {
    return `<div class="konf" data-konf="${id}">
      <fieldset><legend>Wand</legend>
        <label>System <select data-f="system">${opt({ wdvs: 'WDVS', vhf: 'VHF (hinterlüftet)' }, k.system)}</select></label>
        <label>Dämmstoff ${auswahlZ(k, 'daemmstoff', NAME.daemmstoff)}</label>
        ${k.system === 'wdvs'
          ? `<label>Oberputz ${auswahlZ(k, 'putz', NAME.putz)}</label>`
          : `<label>Unterkonstruktion ${auswahlZ(k, 'uk', NAME.uk)}</label>
             <label>Bekleidung ${auswahlZ(k, 'bekleidung', NAME.bekleidung)}</label>`}
      </fieldset>
      <fieldset><legend>Fenster</legend>
        <label>Rahmen ${auswahlZ(k, 'rahmen', NAME.rahmen)}</label>
        <label>Verglasung ${auswahlZ(k, 'verglasung', NAME.verglasung)}</label>
      </fieldset>
    </div>`;
  }

  // ---------- Steuerelemente ----------
  const seg = (key, werte, aria) => `<span class="seg" role="radiogroup" aria-label="${esc(aria)}">${Object.entries(werte).map(([w, t]) => `<label><input type="radio" name="lca-${key}" data-st="${key}" value="${w}"${st[key] === w ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</span>`;
  const auswahl = (key, werte, titel) => `<label class="filter">${esc(titel)} <select data-st="${key}">${opt(werte, st[key])}</select></label>`;
  const F_UMFANG = () => auswahl('umfang', { standard: 'Standardvarianten', alle: 'Alle Varianten' }, 'Varianten');
  const F_DICKE = () => auswahl('dickeModus', { exakt: 'exakt für U = 0,24', platte: 'Plattendicke (2-cm-Schritte)' }, 'Dämmdicke');

  // ---------- Ansichten ----------
  function filterFassade(fv) {
    return fv.filter((v) => (st.umfang === 'alle' || v.e.typ === 'standard')
      && (st.fSystem === 'alle' || v.system === st.fSystem) && (st.fDaemm === 'alle' || v.konfig.daemmstoff === st.fDaemm));
  }
  function filterFenster(fe) {
    return fe.filter((v) => (st.umfang === 'alle' || v.e.typ === 'standard')
      && (st.wRahmen === 'alle' || v.konfig.rahmen === st.wRahmen) && (st.wGlas === 'alle' || v.konfig.verglasung === st.wGlas));
  }
  const zeileF = (v, kurzName) => ({ id: v.id, label: (kurzName ? kurz(v.name) : v.name) + marke(v), wert: wert(v), farbe: v.system === 'wdvs' ? 'var(--brand)' : v.system === 'vhf' ? 'var(--c-premium)' : C_FENSTER, gedimmt: !v.ok, hinweis: [v.e.grund, v.ok ? '' : 'nicht zulässig'].filter(Boolean).join(' · ') });
  function legendeMarken(liste) {
    const t = [];
    if (liste.some((v) => v.e.typ === 'ungewoehnlich')) t.push('◇ ungewöhnliche Kombination (bleibt wählbar, Grund im Tooltip)');
    return t.length ? `<p class="small">${t.join(' · ')}</p>` : '';
  }
  const leer = '<p class="small">Keine Variante passt zu den Filtern.</p>';
  const systemLegende = '<div class="legende"><span><i style="background:var(--brand)"></i>WDVS</span><span><i style="background:var(--c-premium)"></i>VHF</span></div>';

  // ---------- Aufbau-Bilder (Wandschnitt kompakt, Fensterrahmen) ----------
  const RAHMEN_FARBE = { holz: '#b47c46', holzalu: '#b47c46', pvc: '#efefeb' };
  /** Axonometrischer Schnitt durch den unteren Fensterrahmen, gleicher Stil wie der Wandschnitt. */
  function fensterSchnitt(rahmen, verglasung) {
    const dx = 0.6, dy = -0.42, Dp = 110, yB = 300, yG = 70;
    const P = (x, y, d) => `${(x + d * dx).toFixed(1)},${(y + d * dy).toFixed(1)}`;
    const poly = (pts, fill, extra = '') => `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="#4a4a4a" stroke-width=".5" stroke-linejoin="round" ${extra}/>`;
    const quader = (x, w, yT, yU, f, extra = '') => poly([P(x, yT, 0), P(x + w, yT, 0), P(x + w, yU, 0), P(x, yU, 0)], f, extra)
      + poly([P(x, yT, 0), P(x + w, yT, 0), P(x + w, yT, Dp), P(x, yT, Dp)], farbton(f, 0.3), extra)
      + poly([P(x + w, yT, 0), P(x + w, yT, Dp), P(x + w, yU, Dp), P(x + w, yU, 0)], farbton(f, -0.12), extra);
    const f = RAHMEN_FARBE[rahmen];
    const innen = (x, w, yT, yU) => (rahmen === 'pvc'
      ? [0, 1, 2].map((i) => `<rect x="${(x + 5 + i * (w - 10) / 3).toFixed(1)}" y="${yT + 6}" width="${((w - 10) / 3 - 3).toFixed(1)}" height="${yU - yT - 12}" fill="none" stroke="#9a9a94" stroke-width=".7"/>`).join('')
      : [0.3, 0.55, 0.8].map((p) => `<path d="M${x + 3} ${(yT + (yU - yT) * p).toFixed(1)}q${w / 2} -4 ${w - 6} 0" stroke="#7d532b" stroke-width=".6" fill="none"/>`).join(''));
    let s = quader(10, 66, 240, yB, f) + innen(10, 66, 240, yB);
    s += quader(16, 54, 182, 240, farbton(f, rahmen === 'pvc' ? -0.03 : 0.08)) + innen(16, 54, 182, 240);
    (verglasung === 'dreifach' ? [26, 41, 56] : [31, 51]).forEach((x) => { s += quader(x, 3, yG, 182, '#cfe5f1', 'fill-opacity=".85"'); });
    if (rahmen === 'holzalu') s += quader(76, 4, 182, yB, MAT.alu.f);
    const W = Math.ceil(84 + Dp * dx + 6), y0 = yG + Dp * dy - 6;
    s += `<text x="10" y="${yB + 15}" font-size="10" fill="currentColor" opacity=".6">innen</text><text x="80" y="${yB + 15}" font-size="10" text-anchor="end" fill="currentColor" opacity=".6">außen</text>`;
    return `<svg class="schnitt fenster" viewBox="0 ${y0} ${W} ${yB + 20 - y0}" role="img" aria-label="Fensterrahmen ${esc(NAME.rahmen[rahmen])}, ${esc(NAME.verglasung[verglasung])}-Verglasung">${s}</svg>`;
  }

  // ---------- Ansicht „Aufbau-Varianten Übersicht“ ----------
  /** Bild und Kurzinfo zu einer Variante, unter dem Diagramm (Maus darüber, Klick oder Tastatur). */
  function vorschauHtml(v) {
    if (!v) return '';
    const wertText = `${fmtKg(wert(v))} ${esc(einheit(v.system === 'fenster' ? 'fenster' : 'wand'))}`;
    if (v.system === 'fenster') {
      return `<p class="vs-name">${esc(kurz(v.name))}${marke(v)}</p>${fensterSchnitt(v.konfig.rahmen, v.konfig.verglasung)}
        <p class="vs-wert">${wertText}</p>`;
    }
    const k = { system: v.system, ...v.konfig };
    return `<p class="vs-name">${esc(v.name)}${marke(v)}</p>${wandSchnitt(k, 'vs-' + v.id)}
      <p class="vs-wert">${wertText}</p>`;
  }
  let vorschauListe = {};   // id -> Variante (für die Vorschau beim Überfahren)
  function diagrammBlock(id, titel, liste, chartOpt, filter, hinweis = '') {
    liste.forEach((v) => { vorschauListe[v.id] = v; });
    return `<section class="dblock">
      <div class="dkopf"><h3>${titel}</h3><span class="small">${esc(chartOpt.einheit)} · ${tSel()} Jahre</span></div>
      <div class="filterzeile klein">${filter}</div>${hinweis}
      <div class="mitvorschau">
        <div class="dchart">${id === 'wand' ? systemLegende : ''}${liste.length ? balken(liste.map((v) => zeileF(v, id === 'wand')), chartOpt) : leer}
          <p class="small">Maus über einen Balken: Aufbau darunter.</p></div>
        <aside class="vorschau" data-vorschau="${id}" aria-live="polite">${vorschauHtml(liste[0])}</aside>
      </div>
    </section>`;
  }
  function ansichtVarianten(fv, fe) {
    vorschauListe = {};
    const flAlle = filterFassade(fv), wlAlle = filterFenster(fe);
    const fl = flAlle.filter((v) => v.ok), wl = wlAlle.filter((v) => v.ok);
    // Aufklappbar: Kopfzeile mit Anzahl und Grund, Namen erst beim Aufklappen
    const ausgeblendet = (liste, grund, key) => (liste.length ? `<details class="hinweis bad ausgeblendet" data-key="${key}"${st.ausgeblendetOffen && st.ausgeblendetOffen[key] ? ' open' : ''}><summary>✗ <b>${liste.length} nicht zulässige Variante${liste.length > 1 ? 'n' : ''} ausgeblendet</b> (${grund})</summary><p>${liste.map((v) => esc(kurz(v.name))).join(' · ')} – sie werden im Vergleich nicht berücksichtigt; ihre Werte stehen nur zur Information in der Ergebnistabelle.</p></details>` : '');
    const ausW = ausgeblendet(flAlle.filter((v) => !v.ok), 'Brandschutz' + (basis.gkName ? ', ' + esc(basis.gkName) : ''), 'wand');
    const ausF = ausgeblendet(wlAlle.filter((v) => !v.ok), 'Uw > 1,3 W/(m²K) nach GModG', 'fenster');
    const umfang = st.umfang === 'standard' ? 'Standardvarianten' : 'alle Varianten';
    return `
      <div class="filterzeile">${F_UMFANG()}${F_DICKE()}<span class="filter">Ergebnis ${seg('bezug', { m2: 'je m²', gesamt: 'gesamte Fläche' }, 'Bezug')}</span></div>
      ${diagrammBlock('wand', `Emissionen der opaken Fassade · ${umfang}`, fl, { W: 760, labelW: 270, einheit: einheit('wand'), titel: 'Emissionen opake Fassade' },
        auswahl('fSystem', { alle: 'Alle', wdvs: 'WDVS', vhf: 'VHF' }, 'System') + auswahl('fDaemm', { alle: 'Alle', ...NAME.daemmstoff }, 'Dämmstoff'), ausW)}
      ${diagrammBlock('fenster', `Emissionen der Fenster · ${umfang}`, wl, { W: 760, labelW: 270, einheit: einheit('fenster'), titel: 'Emissionen Fenster' },
        auswahl('wRahmen', { alle: 'Alle', ...NAME.rahmen }, 'Rahmen') + auswahl('wGlas', { alle: 'Alle', ...NAME.verglasung }, 'Verglasung'), ausF)}
      ${legendeMarken([...fl, ...wl])}
      <details class="disclosure"><summary>Dämmdicken je Variante (aus der U-Wert-Berechnung)</summary>${dickenTabelle()}</details>`;
  }

  // ---------- Ansicht „Fassaden-Konfigurator“ ----------
  /** true, wenn die Konfiguration der Vorlage des Systems sys (D.VORLAGEN) entspricht. */
  function istVorlage(k, sys) {
    if (k.system !== sys) return false;
    const u = D.VORLAGEN[sys].konfig;
    const felder = ['daemmstoff', 'rahmen', 'verglasung', ...(sys === 'wdvs' ? ['putz'] : ['uk', 'bekleidung'])];
    return felder.every((f) => k[f] === u[f]);
  }
  /** Zwei Vorlagen zur Wahl (neutral benannt); Text und Belege nur auf Wunsch (aufklappen). Ein Element, damit das Raster im Vergleich bleibt. */
  function vorlageZeile(id, k) {
    const aktiv = ['wdvs', 'vhf'].find((sys) => istVorlage(k, sys));
    const knoepfe = ['wdvs', 'vhf'].map((sys) => `<button type="button" class="${aktiv === sys ? 'active' : ''}" data-vorlage="${id}" data-sys="${sys}" aria-pressed="${aktiv === sys}">${esc(D.VORLAGEN[sys].kurz)}</button>`).join('');
    let info;
    if (aktiv) {
      const u = D.VORLAGEN[aktiv];
      info = `<details class="vorlage"><summary><span class="tag">Vorlage</span> ${esc(u.name)}</summary>
        <p class="small">${esc(u.text)} Die Vorlage ist ein Ausgangspunkt, keine Empfehlung; jede Auswahl lässt sich ändern.</p><ul class="small">${u.belege.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></details>`;
    } else info = '<p class="vorlage small"><span class="tag neutral">Eigene Konfiguration</span> Zum Zurücksetzen eine Vorlage wählen.</p>';
    return `<div class="vorlagebox"><div class="vorlagewahl" role="group" aria-label="Vorlage wählen"><span class="small">Vorlage</span>${knoepfe}</div>${info}</div>`;
  }
  function merkmaleBlock(id, m) {
    const hinweise = m.hinweise.length ? `<ul class="hinweise">${m.hinweise.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
    const gruppen = m.gruppen.map((g) => `<dt>${esc(g.bauteil)}: ${esc(g.name)}</dt><dd><ul>${g.punkte.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></dd>`).join('');
    return `<details class="merkmale" data-merk="${id}"${st.merkmaleOffen[id] ? ' open' : ''}>
      <summary><b>Merkmale und Hinweise</b> <span class="small">(${m.gruppen.length} Bauteile${m.hinweise.length ? ', ' + m.hinweise.length + ' Hinweise' : ''})</span></summary>
      ${hinweise}<dl>${gruppen}</dl>
    </details>`;
  }
  /** Ring (Wand/Fenster) und grünes Emissionsfeld – gleiche Darstellung wie in der einfachen Ansicht. */
  function emissionsZeile(r, tt, fl) {
    const g = r[tt], anteilF = g.summe > 0 ? (g.fenster / g.summe) * 100 : 0;
    return `<div class="emzeile">
      ${ring([{ wert: g.opak, farbe: C_WAND }, { wert: g.fenster, farbe: C_FENSTER }], fmt(g.summe, 0), 'kg CO₂-Äq.')}
      <div class="emanteile"><span><i style="background:${C_WAND}"></i>Opake Fassade ${fmt(g.opak, 0)} kg CO₂-Äq. (${fmt(100 - anteilF, 0)} %)</span>
        <span><i style="background:${C_FENSTER}"></i>Fenster ${fmt(g.fenster, 0)} kg CO₂-Äq. (${fmt(anteilF, 0)} %)</span></div>
      <div class="emission"><span>Emissionen über ${tt} Jahre</span><b>${fmt(g.summe, 0)}</b><span>kg CO₂-Äq. für die ganze Fassade (${fmt(fl, 1)} m²)</span><span class="jem2">= ${fmt(g.summe / fl, 1)} kg CO₂-Äq. je m² Fassade</span></div>
    </div>`;
  }

  function unzulText(k) {
    const z = zulaessigkeit(k);
    return z.ok ? '' : `<span class="unzul">✗ Nicht zulässig – ${esc(z.gruende.join('; '))}${basis.gkName ? ' (' + esc(basis.gkName) + ')' : ''}. Die Werte dienen nur zur Information.</span>`;
  }
  /** 3–4 Sätze zum Vergleich A/B, aus den Zahlen abgeleitet (keine Kosten- oder Förderaussagen: die LCA rechnet nur Emissionen). */
  function vergleichAussagen(gA, gB) {
    const tt = tSel(), tk = T[0], a = gA[tt], b = gB[tt];
    const kg = (v) => fmt(v, 0) + ' kg CO₂-Äq.';
    const pz = (x, y) => (y > 0 ? Math.round((1 - x / y) * 100) : 0);
    const satz = [];
    // 1 Ergebnis
    const [n1, r1, n2, r2] = a.summe <= b.summe ? ['A', a, 'B', b] : ['B', b, 'A', a];
    const p = pz(r1.summe, r2.summe);
    satz.push(p < 3
      ? `Über ${tt} Jahre liegen beide Konfigurationen etwa gleich auf (A: ${kg(a.summe)}, B: ${kg(b.summe)}).`
      : `Über ${tt} Jahre verursacht Konfiguration ${n1} rund <b>${p} % weniger Emissionen</b> als Konfiguration ${n2} (${kg(r1.summe)} statt ${kg(r2.summe)}, also ${kg(r2.summe - r1.summe)} weniger).`);
    // 2 Herkunft des Unterschieds: Wand oder Fenster
    const dW = b.opak - a.opak, dF = b.fenster - a.fenster;
    if (Math.abs(dF) < 1) satz.push(`Die Fenster sind in beiden Konfigurationen gleich; der Unterschied entsteht allein in der opaken Wand (A: ${kg(a.opak)}, B: ${kg(b.opak)}).`);
    else satz.push(`Vom Unterschied entfallen ${kg(Math.abs(dW))} auf die Wand und ${kg(Math.abs(dF))} auf die Fenster.`);
    // 3 größter Einzelposten je Konfiguration (Wandschichten und Fensterbauteile, ganze Fläche)
    const groesster = (r) => [...r.wand.schichten.map((q) => ({ name: q.name, v: q.total * basis.wandNetto })), ...r.fensterBilanz.schichten.map((q) => ({ name: 'Fenster ' + q.name, v: q.total * basis.fensterFlaeche }))].sort((x, y) => y.v - x.v)[0];
    const gA1 = groesster(a), gB1 = groesster(b);
    satz.push(`Größter Einzelposten ist in A ${esc(gA1.name.replace(': ', ' '))} (${kg(gA1.v)}), in B ${esc(gB1.name.replace(': ', ' '))} (${kg(gB1.v)}).`);
    // 4 Zeitraum bzw. Zulässigkeit
    const zA = zulaessigkeit(st.a), zB = zulaessigkeit(st.b);
    const unz = [!zA.ok && 'A', !zB.ok && 'B'].filter(Boolean);
    if (unz.length) satz.push(`<span class="unzul">Achtung: Konfiguration ${unz.join(' und ')} ist bei diesem Gebäude${basis.gkName ? ' (' + esc(basis.gkName) + ')' : ''} nicht zulässig; der Vergleich dient nur zur Information.</span>`);
    else if (tt !== tk) {
      const pk = pz(Math.min(gA[tk].summe, gB[tk].summe), Math.max(gA[tk].summe, gB[tk].summe));
      const nk = gA[tk].summe <= gB[tk].summe ? 'A' : 'B';
      satz.push(nk === n1
        ? `Über ${tk} Jahre beträgt der Vorteil von ${nk} ${pk} %; Austausch und Entsorgung (B4, C3+C4) verschieben das Ergebnis mit der Zeit.`
        : `Über ${tk} Jahre liegt dagegen ${nk} um ${pk} % vorn – die Reihenfolge hängt hier vom Betrachtungszeitraum ab.`);
    }
    return `<div class="aussagen">${satz.map((t) => `<p>${t}</p>`).join('')}</div>`;
  }
  function ansichtKonfigurator(gA, gB, mA, mB) {
    const tt = tSel(), fl = basis.wandNetto + basis.fensterFlaeche;
    // feste Reihenfolge der Kinder (9 Zeilen), damit beide Karten im Vergleich auf gleicher Höhe liegen (CSS subgrid)
    const karte = (id, titel, k, r, m) => `
      <div class="opt opt-${id}">
        <h4>${titel}</h4>
        ${vorlageZeile(id, k)}
        ${konfigFormular(id, k)}
        <p class="small konfname"><b>${esc(konfigName(k))}</b>${unzulText(k)}</p>
        ${emissionsZeile(r, tt, fl)}
        <table class="mini"><tr><td><span class="small">Emissionen in kg CO₂-Äq.</span></td>${T.map((t) => `<td><b>${t} Jahre</b></td>`).join('')}</tr>
          <tr><td><i class="pt" style="background:${C_WAND}"></i>Opake Fassade (${fmt(basis.wandNetto, 1)} m²)</td>${T.map((t) => `<td>${fmt(r[t].opak, 0)}</td>`).join('')}</tr>
          <tr><td><i class="pt" style="background:${C_FENSTER}"></i>Fenster (${fmt(basis.fensterFlaeche, 1)} m²)</td>${T.map((t) => `<td>${fmt(r[t].fenster, 0)}</td>`).join('')}</tr>
          <tr class="summe"><td><b>Summe Fassade</b></td>${T.map((t) => `<td><b>${fmt(r[t].summe, 0)}</b></td>`).join('')}</tr>
          <tr><td>je m² Wand / je m² Fenster</td>${T.map((t) => `<td>${fmt(r[t].opakM2, 1)} / ${fmt(r[t].fensterM2, 1)}</td>`).join('')}</tr></table>
        <div class="bilder"><div><h4>Wandaufbau</h4>${wandSchnitt(k, id)}</div>
          <div><h4>Fenster</h4><div class="fensterbild">${fensterSchnitt(k.rahmen, k.verglasung)}<p class="small">Rahmen ${esc(NAME.rahmen[k.rahmen])}, ${esc(NAME.verglasung[k.verglasung])}-Verglasung</p></div></div></div>
        ${merkmaleBlock(id, m)}
      </div>`;
    const knopf = `<button type="button" id="lcaVergleich" class="${st.vergleich ? '' : 'primary'}" aria-pressed="${st.vergleich}">${st.vergleich ? 'Vergleich beenden' : 'Variantenvergleich'}</button>`;
    return `
      <div class="filterzeile">${F_DICKE()}<span class="rechts">${knopf}</span></div>
      <div class="ab${st.vergleich ? '' : ' einzeln'}">${karte('a', st.vergleich ? 'Konfiguration A' : 'Ihre Konfiguration', st.a, gA, mA)}${st.vergleich ? karte('b', 'Konfiguration B', st.b, gB, mB) : ''}</div>
      ${st.vergleich ? `<h3>Vergleich der Emissionen · ganze Fassade · ${tt} Jahre</h3>
      ${vergleichAussagen(gA, gB)}
      <div class="legende"><span><i style="background:${C_WAND}"></i>Opake Fassade</span><span><i style="background:${C_FENSTER}"></i>Fenster</span></div>
      ${stapel([['A', gA, C_A], ['B', gB, C_B]].map(([n, r, f]) => ({ label: 'Konfiguration ' + n, farbe: f, summe: r[tt].summe, teile: [{ name: 'Opake Fassade', wert: r[tt].opak, farbe: C_WAND }, { name: 'Fenster', wert: r[tt].fenster, farbe: C_FENSTER }] })))}` : ''}`;
  }

  // ---------- Vollständige Ergebnistabelle ----------
  function tabellenZeilen(fv, fe) {
    return [...fv, ...fe].map((v) => ({
      bauteil: v.system === 'fenster' ? 'Fenster' : v.system.toUpperCase(), name: v.name, einstufung: v.e.typ, grund: v.e.grund, ok: v.ok,
      dicke: v.system === 'fenster' ? null : v.dicke, flaeche: v.flaeche,
      m2: Object.fromEntries(T.map((t) => [t, v.r[t].total])), ges: Object.fromEntries(T.map((t) => [t, v.r[t].total * v.flaeche])),
      teil: Object.fromEntries(T.map((t) => [t, { h: v.r[t].herstellung, e: v.r[t].ersatz, c: v.r[t].entsorgung }])),
    }));
  }
  const EINST = { standard: 'Standard', weitere: 'weitere', ungewoehnlich: '◇ ungewöhnlich' };
  function ergebnisTabelle(zeilen) {
    const tt = tSel();
    return `<p class="small">Alle 24 Varianten unabhängig von den Filtern; nicht zulässige Varianten rot markiert (nur zur Information). GWP-total in kg CO₂-Äq.; Aufteilung je m² für ${tt} Jahre: Herstellung (A1–A3), Ersatz (B4), Entsorgung (C3 + C4). Summe = Herstellung + Ersatz + Entsorgung.</p>
      <div class="scroll"><table class="mini ergebnis"><thead><tr><th>Bauteil</th><th>Variante</th><th>Einstufung</th><th>zulässig</th><th>Dämmdicke</th><th>Fläche</th>${T.map((t) => `<th>je m² ${t} a</th>`).join('')}${T.map((t) => `<th>gesamt ${t} a</th>`).join('')}<th>A1–A3</th><th>B4</th><th>C3+C4</th></tr></thead><tbody>
      ${zeilen.map((z) => `<tr class="${z.ok ? '' : 'unzulaessig'}"><td>${z.bauteil}</td><td>${esc(z.name)}</td><td title="${esc(z.grund)}">${EINST[z.einstufung]}</td><td class="${z.ok ? 'ok' : 'bad'}">${z.ok ? '✓' : '✗ nicht zulässig'}</td>
        <td>${z.dicke ? fmt(z.dicke * 100, 1) + ' cm' : '–'}</td><td>${fmt(z.flaeche, 1)} m²</td>${T.map((t) => `<td>${fmt(z.m2[t], 1)}</td>`).join('')}${T.map((t) => `<td>${fmt(z.ges[t], 0)}</td>`).join('')}
        <td>${fmt(z.teil[tt].h, 1)}</td><td>${fmt(z.teil[tt].e, 1)}</td><td>${fmt(z.teil[tt].c, 1)}</td></tr>`).join('')}
      </tbody></table></div>
      <p><button type="button" id="lcaCsv">Tabelle als CSV herunterladen</button> <span class="small" id="lcaCsvInfo"></span></p>`;
  }
  function csv(zeilen) {
    const n = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '');
    const kopf = ['Bauteil', 'Variante', 'Einstufung', 'Grund', 'zulaessig', 'Daemmdicke [cm]', 'Flaeche [m2]',
      ...T.map((t) => `GWP ${t} a [kg/m2]`), ...T.map((t) => `GWP ${t} a gesamt [kg]`),
      ...T.flatMap((t) => [`A1-A3 ${t} a [kg/m2]`, `B4 ${t} a [kg/m2]`, `C3+C4 ${t} a [kg/m2]`])];
    const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const rows = zeilen.map((z) => [z.bauteil, q(z.name), z.einstufung, q(z.grund), z.ok ? 'ja' : 'nein', z.dicke ? n(z.dicke * 100, 1) : '', n(z.flaeche),
      ...T.map((t) => n(z.m2[t])), ...T.map((t) => n(z.ges[t], 0)), ...T.flatMap((t) => [n(z.teil[t].h), n(z.teil[t].e), n(z.teil[t].c)])].join(';'));
    const meta = [`# LCA Fassadensanierung · GWP-total nach DIN EN 15804+A2 / DIN EN 15978 · A1-A3 + B4 + C3 + C4 (ohne D)`, `# ${D.QUELLE.text}; Nutzungsdauern: ${D.RSL_QUELLE.text}`, `# Daemmdicke: ${st.dickeModus === 'platte' ? 'Plattendicke' : 'exakt fuer U = 0,24'}; Flaechen: ${basis.quelle}`];
    return '﻿' + [...meta, kopf.join(';'), ...rows].join('\r\n');
  }

  function dickenTabelle() {
    if (!basis.wand) return '<p class="small">Keine U-Wert-Berechnung verfügbar – Startwerte der Excel.</p>';
    const z = [];
    for (const dk of ['mw', 'eps', 'holzfaser']) {
      z.push(['WDVS', NAME.daemmstoff[dk], basis.dicken['wdvs|' + dk]]);
      for (const uk of ['holz', 'alu']) z.push([`VHF ${NAME.uk[uk]}`, NAME.daemmstoff[dk], basis.dicken['vhf|' + dk + '|' + uk]]);
    }
    return `<div class="scroll"><table class="mini"><tr><td><b>System</b></td><td><b>Dämmstoff</b></td><td><b>λ</b></td><td><b>exakt</b></td><td><b>Platte</b></td><td><b>U neu</b></td><td><b>zulässig</b></td></tr>
      ${z.map(([s, d, r]) => `<tr><td>${s}</td><td>${d}</td><td>${fmt(r.lambda, 3)}</td><td>${fmt(r.dTheoretisch * 100, 1)} cm</td><td>${fmt(r.d * 100, 0)} cm</td><td>${fmt(r.uNeu, 3)}</td><td class="${r.brandschutz.zulaessig ? 'ok' : 'bad'}">${r.brandschutz.zulaessig ? '✓' : '✗'}</td></tr>`).join('')}</table></div>
      <p class="small">Bestandswand U = ${fmt(basis.wand.u, 2)} W/(m²K) (${esc(basis.wand.klasse)}). Ziel U ≤ 0,24 W/(m²K) nach GModG Anlage 7; Rechnung und Kennwerte: Modul Sanierung (src/bauphysik.js).</p>`;
  }

  /** codes: optional Set der Schicht-Codes (nur diese Schichten zeigen, z. B. für eine Konfiguration). */
  function annahmenTabelle(codes = null) {
    const blk = (titel, sys, bezug) => {
      const liste = D.SCHICHTEN[sys].filter((s) => !codes || codes.has(s.code));
      if (!liste.length) return '';
      const rows = liste.map((s) => {
        const ds = D.DATENSAETZE[s.ds];
        const mg = L.menge(s, { fenster: basis.geo });
        return `<tr><td>${esc(s.name)}</td><td><a href="${ds.link}" target="_blank" rel="noopener">${esc(ds.name)}</a>${ds.proxy ? ' <span class="tag">Proxy</span>' : ''}</td>
          <td>${ds.einheit}</td><td>${s.daemmung ? '<i>aus U-Wert</i>' : fmt(mg.m, 3)}</td><td>${s.d && !s.daemmung && s.art !== 'direkt' ? fmt(s.d * 1000, 0) + ' mm' : s.daemmung ? '<i>variabel</i>' : ''}</td>
          <td>${fmt((s.verschnitt || 0) * 100, 0)} %</td><td><b>${s.rsl} a</b>${s.bbsr ? `<br><span class="small" title="${esc(s.bbsr)}">${/^\d/.test(s.bbsr) ? 'BBSR ' + esc(s.bbsr.split(' ')[0]) : 'BBSR: nicht gelistet'}</span>` : ''}</td><td>${fmt(ds.a1a3, 3)}</td><td>${ds.c3 == null ? '<i>n. d.</i>' : fmt(ds.c3, 3)}</td><td>${ds.c4 == null ? '<i>n. d.</i>' : fmt(ds.c4, 3)}</td>
          <td class="small">${esc(s.hinweis)}</td></tr>`;
      }).join('');
      return `<h4>${titel} <span class="small">(je m² ${bezug})</span></h4><div class="scroll"><table class="mini annahme"><tr><td><b>Schicht</b></td><td><b>Datensatz ÖKOBAUDAT</b></td><td><b>Einheit</b></td><td><b>Menge/m²</b></td><td><b>Dicke</b></td><td><b>Verschnitt</b></td><td><b>Nutzungs&shy;dauer</b></td><td><b>A1–A3</b></td><td><b>C3</b></td><td><b>C4</b></td><td><b>Annahme / Hinweis</b></td></tr>${rows}</table></div>`;
    };
    return `<p class="small">Formel je Schicht: GWP = M · [(A1–A3) + n · (A1–A3 + C3 + C4) + (C3 + C4)] mit n = ABRUNDEN((T − 1) / Nutzungsdauer). GWP in kg CO₂-Äq. je Bezugseinheit; n. d. = Modul im Datensatz nicht deklariert (zählt als 0). Modul D ist nicht enthalten. Schnittstelle und Rechenweg: <code>docs/schnittstelle-lca.md</code>.</p>
      ${blk('WDVS', 'wdvs', 'Wand')}${blk('VHF', 'vhf', 'Wand')}${blk('Fenster', 'fenster', 'Fenster')}
      <p class="small"><b>Nutzungsdauern:</b> nach <a href="${D.RSL_QUELLE.link}" target="_blank" rel="noopener">${esc(D.RSL_QUELLE.text)}</a> (Code je Schicht, Maus darüber zeigt den Tabelleneintrag); „≥ 50“ als 50 a gerechnet, also kein Austausch in 50 Jahren. Holzbekleidung ≥ 50 a setzt die Ausführung nach Fachregel FR01 voraus. Ändern in <code>src/lca-data.js</code> (Feld <code>rsl</code>), danach <code>node tests/lca.test.js</code>.</p>
      <p class="small"><b>Einstufung der Varianten</b> (Standard / weitere / ungewöhnlich): fachlicher Vorschlag, im Team zu prüfen (<code>EINSTUFUNG</code> in <code>src/lca-data.js</code>). Sie ändert keine Zahl, nur die Standardauswahl.</p>
      <p class="small">Quelle: ${esc(D.QUELLE.text)}, abgerufen am ${esc(D.QUELLE.abgerufen)}. Generische Datensätze (Sphera) sind bis 2026 gültig – für das Paper ggf. auf den aktuellen Datenbestand aktualisieren.</p>`;
  }

  // ---------- Ergebnis je Schicht für eine Konfiguration ----------
  function schichtTabelle(schichten, flaeche, bezug) {
    const sum = schichten.reduce((a, q) => a + q.total, 0);
    return `<div class="scroll"><table class="mini ergebnis schichten"><thead><tr><th>Schicht</th><th>Dicke</th><th>Nutzungsdauer</th><th>Austausch</th><th>A1–A3</th><th>B4</th><th>C3+C4</th><th>je m² ${bezug}</th><th>gesamt</th></tr></thead><tbody>
      ${schichten.map((q) => `<tr><td>${esc(q.name)}</td><td>${q.d ? fmt(q.d * 1000, 0) + ' mm' : ''}</td><td>${q.rsl} a</td><td>${q.n ? q.n + '×' : '–'}</td><td>${fmt(q.herstellung, 2)}</td><td>${fmt(q.ersatz, 2)}</td><td>${fmt(q.entsorgung, 2)}</td><td>${fmt(q.total, 2)}</td><td>${fmt(q.total * flaeche, 0)}</td></tr>`).join('')}
      <tr class="summe"><td><b>Summe</b></td><td></td><td></td><td></td><td></td><td></td><td></td><td><b>${fmt(sum, 2)}</b></td><td><b>${fmt(sum * flaeche, 0)}</b></td></tr></tbody></table></div>`;
  }
  /** liste = [[titel, k, r]] – eine oder zwei Konfigurationen. */
  function konfigTabellen(liste) {
    const tt = tSel();
    return `<p class="small">Emissionen in kg CO₂-Äq. für ${tt} Jahre: Herstellung (A1–A3), Ersatz (B4), Entsorgung (C3 + C4); „gesamt“ = je m² × Fläche aus dem Aufmaß. Dämmdicke aus der U-Wert-Berechnung (Modul Sanierung).</p>`
      + liste.map(([titel, k, r]) => `<h4>${titel}: ${esc(konfigName(k))}</h4>
        <p class="small"><b>Wand</b> (${fmt(basis.wandNetto, 1)} m²)</p>${schichtTabelle(r[tt].wand.schichten, basis.wandNetto, 'Wand')}
        <p class="small"><b>Fenster</b> (${fmt(basis.fensterFlaeche, 1)} m²)</p>${schichtTabelle(r[tt].fensterBilanz.schichten, basis.fensterFlaeche, 'Fenster')}
        <p class="small"><b>Summe Fassade: ${fmt(r[tt].summe, 0)} kg CO₂-Äq.</b></p>`).join('');
  }
  const codesVon = (rs) => new Set(rs.flatMap((r) => T.flatMap((t) => [...r[t].wand.schichten, ...r[t].fensterBilanz.schichten].map((q) => q.code))));
  function tabellenKarten(zeilen, gA, gB) {
    const karte = (id, offen, titel, zusatz, inhalt) => `<details class="card disclosure${id === 'lcaAnnahmen' ? ' annahmen' : ''}" id="${id}"${offen ? ' open' : ''}><summary><b>${titel}</b> <span class="small">(${zusatz})</span></summary>${inhalt}</details>`;
    if (st.ansicht === 'varianten') {
      return karte('lcaTabelle', st.tabelleOffen, 'Vollständige Ergebnistabelle', 'alle Varianten, 30 und 50 Jahre, je m² und gesamt', ergebnisTabelle(zeilen))
        + karte('lcaAnnahmen', st.annahmenOffen, 'Annahmen und Datensätze', 'Nutzungsdauern, Mengen, ÖKOBAUDAT-Werte', annahmenTabelle());
    }
    const liste = st.vergleich ? [['Konfiguration A', st.a, gA], ['Konfiguration B', st.b, gB]] : [['Ihre Konfiguration', st.a, gA]];
    const wer = st.vergleich ? 'Konfiguration A und B' : 'diese Konfiguration';
    return karte('lcaTabelle', st.tabelleOffen, 'Ergebnistabelle', `${wer}, Ergebnis je Schicht`, konfigTabellen(liste))
      + karte('lcaAnnahmen', st.annahmenOffen, 'Annahmen und Datensätze', st.vergleich ? 'nur die Schichten der Konfigurationen A und B' : 'nur die Schichten dieser Konfiguration', annahmenTabelle(codesVon(liste.map((x) => x[2]))));
  }

  // ---------- Darstellung ----------
  const ANSICHTEN = { konfigurator: 'Fassaden-Konfigurator', varianten: 'Aufbau-Varianten Übersicht' };
  function render() {
    const san = window.SanierungUI ? window.SanierungUI.ergebnis() : null;
    basis = basisAus(san);
    const fv = L.fassadenVarianten().map(fassadeRechnen);
    const fe = L.fensterVarianten().map(fensterRechnen);
    const gA = gesamtFuer(fassadeAusKonfig(st.a), fensterAusKonfig(st.a));
    const gB = gesamtFuer(fassadeAusKonfig(st.b), fensterAusKonfig(st.b));
    const nameA = konfigName(st.a), nameB = konfigName(st.b);
    const vnA = merkmale(st.a, gA, st.vergleich ? gB : null, 'B'), vnB = merkmale(st.b, gB, gA, 'A');
    const selF = fv.find((v) => v.id === fassadeId(st.a)), selW = fe.find((v) => v.id === fensterId(st.a));
    const zeilen = tabellenZeilen(fv, fe);
    letztes = { basis, fv, fe, selF, selW, g: gA, a: { k: { ...st.a }, name: nameA, r: gA, vn: vnA, fensterText: fensterText(st.a) }, b: { k: { ...st.b }, name: nameB, r: gB, vn: vnB, fensterText: fensterText(st.b) }, zeitraeume: T, zeit: tSel(), dickeModus: st.dickeModus, tabelle: zeilen };

    const ausAufmass = basis.quelle === 'aufmass';
    const fl = ausAufmass ? 'aus Aufmaß' : 'Annahme';
    const unzul = fv.filter((v) => !v.ok);
    const inhalt = st.ansicht === 'konfigurator' ? ansichtKonfigurator(gA, gB, vnA, vnB) : ansichtVarianten(fv, fe);
    root.innerHTML = `
    <div class="card">
      <div class="kopf"><div><h2>LCA · CO₂-Vergleich der Fassadensanierung</h2>
        <div class="small">GWP-total nach DIN EN 15804+A2 / DIN EN 15978 · Module A1–A3 + B4 + C3 + C4 · ${esc(D.QUELLE.text)}</div></div>
</div>
      <div class="kpis">
        <div class="kpi"><span>Wand netto (${fl})</span><b>${fmt(basis.wandNetto, 1)} m²</b><span>opake Fläche</span></div>
        <div class="kpi"><span>Fenster (${fl})</span><b>${fmt(basis.fensterFlaeche, 1)} m²</b><span>${basis.fensterListe.length || '–'} Stück · Rahmenanteil ${fmt(basis.rahmenanteil * 100, 0)} %</span></div>
        <div class="kpi"><span>Dämmdicken (aus Sanierung)</span><b>${basis.wand ? 'U = ' + fmt(B.ANFORDERUNG.aussenwand.uMax, 2) : 'Excel-Startwerte'}</b><span>${basis.wand ? 'alle Varianten gleiches U (GModG)' : 'Modul Sanierung fehlt'}</span></div>
        <div class="kpi"><span>Gebäudeklasse</span><b>${basis.gkName || '–'}</b><span>${unzul.length ? unzul.length + ' Varianten nicht zulässig' : 'alle Varianten zulässig'}</span></div>
      </div>
      <div class="global">
        <div><span class="lbl">Betrachtungszeitraum</span>${seg('zeit', { 30: '30 Jahre', 50: '50 Jahre' }, 'Betrachtungszeitraum')}</div>
      </div>
      ${ausAufmass ? '' : `<p class="hinweis warn">⚠ <b>Noch kein Aufmaß:</b> Wand- und Fensterflächen sind Beispielwerte aus dem Modul Sanierung (Abschnitt 5). Sobald im Reiter <b>Aufmaß</b> eine Fassade vermessen ist (oder die Demo-Fassade geladen), werden die Flächen automatisch übernommen. Die Dämmdicken kommen bereits aus dem Modul Sanierung.</p>`}
      ${basis.hinweise.map((h) => `<p class="small">ℹ ${esc(h)}</p>`).join('')}
    </div>

    <div class="card">
      <nav class="ansichten" role="tablist" aria-label="Ergebnisansicht">${Object.entries(ANSICHTEN).map(([k, t]) => `<button type="button" role="tab" data-ansicht="${k}" aria-selected="${st.ansicht === k}" class="${st.ansicht === k ? 'active' : ''}">${t}</button>`).join('')}</nav>
      <div class="ansicht">${inhalt}</div>
    </div>

    ${tabellenKarten(zeilen, gA, gB)}
    <div class="card pdfzeile"><b>PDF-Bericht</b> <label class="filter"><select id="lcaPdfUmfang" aria-label="Umfang des PDF-Berichts">${opt({ a: st.vergleich ? 'Nur Konfiguration A' : 'Nur diese Konfiguration', ...(st.vergleich ? { b: 'Nur Konfiguration B' } : {}), alle: 'Gesamtbericht (alle Varianten, Vergleich)' }, st.pdfUmfang)}</select></label>
      <button type="button" id="lcaPdf" class="primary">PDF herunterladen</button> <span class="small" id="lcaPdfInfo"></span></div>`;
    verdrahten();
  }

  // ---------- Ereignisse ----------
  function verdrahten() {
    root.querySelectorAll('[data-st]').forEach((el) => el.addEventListener('change', () => { st[el.dataset.st] = el.value; render(); }));
    root.querySelectorAll('[data-ansicht]').forEach((el) => el.addEventListener('click', () => {
      st.ansicht = el.dataset.ansicht; render();
    }));
    root.querySelectorAll('[data-konf]').forEach((box) => {
      const id = box.dataset.konf;
      box.querySelectorAll('select').forEach((s) => s.addEventListener('change', () => {
        // Systemwechsel: übliche Ausführung des neuen Systems laden; sonst nur das eine Feld ändern
        if (s.dataset.f === 'system') st[id] = { ...D.VORLAGEN[s.value].konfig };
        else st[id][s.dataset.f] = s.value;
        render();
      }));
    });
    root.querySelectorAll('[data-vorlage]').forEach((el) => el.addEventListener('click', () => { st[el.dataset.vorlage] = { ...D.VORLAGEN[el.dataset.sys].konfig }; render(); }));
    root.querySelectorAll('[data-merk]').forEach((el) => el.addEventListener('toggle', () => { st.merkmaleOffen[el.dataset.merk] = el.open; }));
    if ($('lcaTabelle')) $('lcaTabelle').addEventListener('toggle', (e) => { st.tabelleOffen = e.target.open; });
    if ($('lcaAnnahmen')) $('lcaAnnahmen').addEventListener('toggle', (e) => { st.annahmenOffen = e.target.open; });
    $('lcaPdf').addEventListener('click', pdfSpeichern);
    $('lcaPdfUmfang').addEventListener('change', (e) => { st.pdfUmfang = e.target.value; });
    if ($('lcaVergleich')) $('lcaVergleich').addEventListener('click', () => {
      st.vergleich = !st.vergleich;
      if (!st.vergleich && st.pdfUmfang === 'b') st.pdfUmfang = 'a';
      render();
    });
    // Aufgeklappter Hinweis „nicht zulässig“ bleibt beim Neuzeichnen offen
    root.querySelectorAll('details.ausgeblendet').forEach((d) => d.addEventListener('toggle', () => { st.ausgeblendetOffen = { ...(st.ausgeblendetOffen || {}), [d.dataset.key]: d.open }; }));
    // Vorschau: Maus über einen Balken, Klick oder Tastatur zeigt den Aufbau unter dem Diagramm
    root.querySelectorAll('.dblock').forEach((blk) => {
      const box = blk.querySelector('.vorschau');
      if (!box) return;
      const zeige = (g) => {
        if (g.classList.contains('aktiv')) return;
        blk.querySelectorAll('.bz.aktiv').forEach((x) => x.classList.remove('aktiv'));
        g.classList.add('aktiv');
        box.innerHTML = vorschauHtml(vorschauListe[g.dataset.vid]);
      };
      blk.querySelectorAll('.bz').forEach((g) => {
        g.addEventListener('mouseenter', () => zeige(g));
        g.addEventListener('click', () => zeige(g));
        g.addEventListener('focus', () => zeige(g));
        g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); zeige(g); } });
      });
    });
    if ($('lcaCsv')) $('lcaCsv').addEventListener('click', () => speichern(new Blob([csv(letztes.tabelle)], { type: 'text/csv;charset=utf-8' }), `LCA_Ergebnistabelle_${new Date().toISOString().slice(0, 10)}.csv`, $('lcaCsvInfo')));
  }

  async function speichern(blob, name, info) {
    const dl = window.claude && typeof window.claude.use === 'function' ? await window.claude.use('downloads') : null;
    if (dl) {
      try { await dl.save({ filename: name, data: blob }); info.textContent = 'Gespeichert: ' + name; }
      catch (e) { info.textContent = e && e.code === 'declined' ? 'Download abgebrochen.' : 'Download hier nicht möglich.'; }
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    info.textContent = 'Erstellt: ' + name;
  }
  const fensterText = (k) => `Rahmen ${NAME.rahmen[k.rahmen]}, ${NAME.verglasung[k.verglasung]}-Verglasung`;

  // ---------- Bilder für das PDF: SVG aus der Oberfläche → JPEG ----------
  const STIL = ['fill', 'stroke', 'stroke-width', 'stroke-opacity', 'fill-opacity', 'opacity', 'font-size', 'font-weight', 'font-family', 'stop-color', 'stop-opacity'];
  /** Rastert ein SVG (Farben aus CSS-Variablen werden eingesetzt) als JPEG mit weißem Hintergrund. */
  function svgZuJpeg(svg, breite = 760) {
    const vb = svg.viewBox.baseVal, pw = Math.round(breite), ph = Math.round((breite * vb.height) / vb.width);
    const klon = svg.cloneNode(true), orig = [svg, ...svg.querySelectorAll('*')], kl = [klon, ...klon.querySelectorAll('*')];
    orig.forEach((el, i) => { const cs = getComputedStyle(el); kl[i].setAttribute('style', STIL.map((n) => `${n}:${cs.getPropertyValue(n)}`).join(';')); });
    klon.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); klon.setAttribute('width', pw); klon.setAttribute('height', ph);
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(klon));
    return new Promise((ok, fehler) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = pw; c.height = ph;
        const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, pw, ph); g.drawImage(img, 0, 0, pw, ph);
        ok({ jpeg: atob(c.toDataURL('image/jpeg', 0.92).split(',')[1]), pw, ph });
      };
      img.onerror = () => fehler(new Error('Bild konnte nicht erzeugt werden'));
      img.src = url;
    });
  }
  const hex = (farbe) => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(farbe || ''); if (!m || m[4] === '0') return null; return '#' + [m[1], m[2], m[3]].map((v) => (+v).toString(16).padStart(2, '0')).join(''); };
  /** Ring, Wandschnitt (mit Legende) und Fensterbild je Konfiguration – unsichtbar gezeichnet, helle Farben wie auf Papier. */
  async function bilderFuerPdf() {
    const box = document.createElement('div');
    box.setAttribute('aria-hidden', 'true');
    box.style.cssText = 'position:absolute;left:-10000px;top:0;width:700px;color:#1d1d1f;--fg:#1d1d1f;--surface:#ffffff;--c-facade:#0a84ff;--c-window:#30d158';
    root.appendChild(box);
    try {
      const out = {};
      for (const [id, k, r] of [['a', st.a, letztes.a.r], ['b', st.b, letztes.b.r]]) {
        const g = r[tSel()];
        box.innerHTML = `<div class="ring-pdf">${ring([{ wert: g.opak, farbe: C_WAND }, { wert: g.fenster, farbe: C_FENSTER }], fmt(g.summe, 0), 'kg CO₂-Äq.')}</div>
          ${wandSchnitt(k, 'pdf-' + id)}<div>${fensterSchnitt(k.rahmen, k.verglasung)}</div>`;
        const wandLegende = [...box.querySelectorAll('ol.schichtliste li')].map((li) => ({ nr: li.querySelector('.nr').textContent, name: li.lastChild.textContent.trim(), farbe: hex(getComputedStyle(li.querySelector('i')).backgroundColor) }));
        out[id] = { ring: await svgZuJpeg(box.querySelector('svg.ring'), 360), wand: await svgZuJpeg(box.querySelector('svg.schnitt:not(.fenster)'), 700), fenster: await svgZuJpeg(box.querySelector('svg.schnitt.fenster'), 300), wandLegende };
      }
      return out;
    } finally { box.remove(); }
  }

  async function pdfSpeichern() {
    const info = $('lcaPdfInfo');
    const nur = st.pdfUmfang === 'alle' ? null : (st.pdfUmfang === 'b' && st.vergleich ? 'b' : 'a');
    const name = nur ? `LCA_Konfiguration_${nur.toUpperCase()}_${new Date().toISOString().slice(0, 10)}.pdf` : `LCA_Fassadenvergleich_${new Date().toISOString().slice(0, 10)}.pdf`;
    try {
      info.textContent = 'PDF wird erstellt …';
      let bilder = {};
      try { bilder = await bilderFuerPdf(); } catch (err) { console.warn('PDF ohne Bilder:', err); }
      await speichern(new Blob([window.LcaPdf.erzeugen(letztes, { nur, bilder })], { type: 'application/pdf' }), name, info);
    }
    catch (e) { info.textContent = '⚠ PDF konnte nicht erstellt werden: ' + e.message; }
  }

  // Reiter umschalten
  document.querySelectorAll('.tabs [data-tab]').forEach((btn) => btn.addEventListener('click', () => {
    document.querySelectorAll('.tabs [data-tab]').forEach((b) => { const on = b === btn; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
    document.querySelectorAll('.tab').forEach((t) => { t.hidden = t.id !== btn.dataset.tab; });
    if (btn.dataset.tab === 'tabLca') render();
  }));

  window.addEventListener('sanierung', () => { if (!root.hidden) render(); });
  let breite = 0;
  window.addEventListener('resize', () => { const w = root.clientWidth; if (!root.hidden && (w < 640) !== (breite < 640)) render(); breite = w; });

  /** Kurzübersicht für die einfache Ansicht: WDVS-Standard gegen ökologische VHF (D.KUNDE), ganze Fassade.
   *  Flächen: Aufmaß (KI/Foto) hat Vorrang, sonst Annahme des Moduls Sanierung – quelle sagt, welche.
   *  Dämmdicke: Plattendicke wie im Modul Kosten, damit die Zahlen zu den Empfehlungskarten passen. */
  function kurzuebersicht() {
    const san = window.SanierungUI ? window.SanierungUI.ergebnis() : null;
    basis = basisAus(san);
    const modusVorher = st.dickeModus;
    st.dickeModus = 'platte';
    try {
      const varianten = ['wdvs', 'vhf'].map((sys) => {
        const v = D.KUNDE[sys], k = v.konfig, di = daemmInfo(sys, k);
        return { system: sys, k, titel: v.titel, kurzname: v.name, text: v.text, name: konfigName(k),
          r: gesamtFuer(fassadeAusKonfig(k), fensterAusKonfig(k)), dicke: daemmDicke(sys, k),
          zulaessig: zulaessig(sys, k), auflage: di && di.brandschutz ? di.brandschutz.auflage || '' : '',
          bildWand: wandSchnitt(k, 'k-' + sys, true), bildFenster: fensterSchnitt(k.rahmen, k.verglasung) };
      });
      varianten.forEach((v) => { v.merkmale = merkmale(v.k, v.r, null); });
      return { quelle: basis.quelle, wandNetto: basis.wandNetto, fensterFlaeche: basis.fensterFlaeche, fensterAnzahl: basis.fensterListe.length, zeitraeume: T, varianten };
    } finally { st.dickeModus = modusVorher; }
  }

  window.LcaUI = { render, ergebnis: () => letztes, kurzuebersicht, ring, bilderFuerPdf };
})();
