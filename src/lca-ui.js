/* Reiter „LCA · CO₂-Vergleich“
 * Vier Ansichten: Übersicht, opake Fassade, Fenster, Gesamtfassade (Konfiguration A/B: Wand + Fenster zusammen).
 * Globale Filter: Zeitraum (30 | 50 Jahre) und Bezug (je m² | gesamte Fläche). Kontextfilter je Ansicht.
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
    ansicht: 'uebersicht',     // 'uebersicht' | 'fassade' | 'fenster' | 'gesamt'
    zeit: '50',                // globaler Zeitraum: '30' | '50'
    bezug: 'm2',               // 'm2' = je m² Bauteilfläche, 'gesamt' = ganze Fläche aus dem Aufmaß
    umfang: 'standard',        // 'standard' | 'alle'
    fSystem: 'alle', fDaemm: 'alle', wRahmen: 'alle', wGlas: 'alle',
    dickeModus: 'exakt',       // 'exakt' = gleiche Dämmwirkung (U = 0,24), 'platte' = Ausführungsdicke
    tabelleOffen: false, annahmenOffen: false,
    a: { system: 'wdvs', daemmstoff: 'mw', putz: 'mineralisch', uk: 'holz', bekleidung: 'holz', rahmen: 'holz', verglasung: 'dreifach' },
    b: { system: 'vhf', daemmstoff: 'holzfaser', putz: 'mineralisch', uk: 'holz', bekleidung: 'holz', rahmen: 'holz', verglasung: 'dreifach' },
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
    const barH = 16, labelH = kompakt ? 16 : 0, rowH = labelH + barH + 9;
    const H = top + zeilen.length * rowH + 6;
    const werte = zeilen.map((z) => z.wert).filter(Number.isFinite);
    const max = niceMax(Math.max(0, ...werte)), min = Math.min(0, ...werte) < 0 ? -niceMax(-Math.min(...werte)) : 0;
    const x0 = labelW + 8, bw = W - x0 - padR;
    const X = (v) => x0 + ((v - min) / (max - min || 1)) * bw;
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.titel || 'Diagramm')}" style="max-width:${W}px">`;
    for (let i = 0; i <= 4; i++) {
      const v = min + ((max - min) * i) / 4, x = X(v);
      s += `<line x1="${x}" y1="${top - 4}" x2="${x}" y2="${H - 4}" stroke="currentColor" stroke-opacity="${v === 0 ? 0.35 : 0.12}"/>`;
      s += `<text x="${x}" y="${top - 9}" font-size="10.5" text-anchor="middle" fill="currentColor" opacity=".6">${fmt(v, 0)}</text>`;
    }
    zeilen.forEach((z, i) => {
      const y = top + i * rowH, op = z.gedimmt ? 0.35 : 1, ty = kompakt ? y + 11 : y + barH / 2 + 4;
      s += `<text x="${kompakt ? 0 : labelW}" y="${ty}" font-size="12" text-anchor="${kompakt ? 'start' : 'end'}" fill="currentColor" opacity="${z.gedimmt ? 0.55 : 0.9}">${esc(z.label)}${z.hinweis ? `<title>${esc(z.hinweis)}</title>` : ''}</text>`;
      if (!Number.isFinite(z.wert)) return;
      const yy = y + labelH, xa = X(Math.min(0, z.wert)), xb = X(Math.max(0, z.wert));
      s += `<rect x="${xa}" y="${yy}" width="${Math.max(1.5, xb - xa)}" height="${barH}" rx="3" style="fill:${z.farbe || 'var(--brand)'}" opacity="${op}"><title>${esc(z.label)}: ${fmtKg(z.wert)} ${esc(o.einheit || '')}${z.hinweis ? ' · ' + esc(z.hinweis) : ''}</title></rect>`;
      s += `<text x="${(z.wert < 0 ? xa : xb) + (z.wert < 0 ? -4 : 4)}" y="${yy + barH - 4}" font-size="11" text-anchor="${z.wert < 0 ? 'end' : 'start'}" fill="currentColor" opacity=".85">${fmtKg(z.wert)}</text>`;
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
      s += `<text x="${X(acc) + 6}" y="${y + barH / 2 + 4}" font-size="12" fill="currentColor">${fmt(z.summe, 0)} kg</text>`;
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
  function wandSchnitt(k, pre) {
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
    marken.forEach((mk) => {
      const [px, py] = P(mk.x, mk.y, mk.d).split(',').map(Number);
      s += `<circle cx="${px}" cy="${py}" r="7" fill="var(--surface)" stroke="currentColor" stroke-width="1"/><text x="${px}" y="${py + 3.2}" font-size="9" text-anchor="middle" fill="currentColor" font-weight="600">${mk.nr}</text>`;
    });
    const W = Math.ceil(x + Dp * dx + 12);
    s += `<text x="${x0}" y="${yB + 16}" font-size="10" fill="currentColor" opacity=".6">innen</text><text x="${x}" y="${yB + 16}" font-size="10" text-anchor="end" fill="currentColor" opacity=".6">außen →</text>`;
    const svg = `<svg class="schnitt" viewBox="0 0 ${W} ${yB + 22}" role="img" aria-label="Wandaufbau ${esc(k.system.toUpperCase())}"><defs>${defs}</defs>${s}</svg>`;
    const liste = `<ol class="schichtliste">${S.map((l) => `<li><span class="nr">${l.nr}</span><i style="background:${l.farbe || 'transparent'}"></i>${esc(l.name)}</li>`).join('')}</ol>`;
    return `<div class="wandschnitt">${svg}${liste}</div>`;
  }

  // ---------- Vor- und Nachteile ----------
  function vorNach(k, r, rAndere, labelAndere) {
    const O = D.OPTIONEN, teile = [O.system[k.system], O.daemmstoff[k.daemmstoff]];
    if (k.system === 'wdvs') teile.push(O.putz[k.putz]); else teile.push(O.uk[k.uk], O.bekleidung[k.bekleidung]);
    teile.push(O.rahmen[k.rahmen], O.verglasung[k.verglasung]);
    const plus = [], minus = [];
    teile.forEach((t) => {
      const tag = t.quelle === 'entwurf' ? ' *' : '';
      t.vorteile.forEach((v) => plus.push(`${t.name}: ${v}${tag}`));
      t.nachteile.forEach((v) => minus.push(`${t.name}: ${v}${tag}`));
    });
    const tt = tSel(), a = r[tt].summe, b = rAndere[tt].summe;
    if (a > 0 && b > 0) {
      const p = ((a - b) / b) * 100;
      if (Math.abs(p) >= 1) (p < 0 ? plus : minus).unshift(`CO₂ über ${tt} a: ${fmt(Math.abs(p), 0)} % ${p < 0 ? 'weniger' : 'mehr'} als ${labelAndere} (${fmt(a, 0)} vs. ${fmt(b, 0)} kg)`);
    }
    const ers = r[T[T.length - 1]].wand.schichten.filter((s) => s.n > 0);
    if (ers.length) minus.push(`Austausch in ${T[T.length - 1]} Jahren: ${[...new Set(ers.map((s) => s.name.replace(/^.*?: /, '')))].join(', ')} (Nutzungsdauer ${[...new Set(ers.map((s) => s.rsl))].join('/')} a)`);
    const di = daemmInfo(k.system, k);
    if (di && di.brandschutz && !di.brandschutz.zulaessig) minus.unshift(`✗ Brandschutz: ${di.brandschutz.grund}`);
    else if (di && di.brandschutz && di.brandschutz.auflage) minus.push(`Brandschutz-Auflage: ${di.brandschutz.auflage}`);
    const uw = basis.uw[k.rahmen + '-' + k.verglasung];
    if (uw && !uw.erfuellt) minus.unshift(`✗ Fenster: Uw ${fmt(uw.uwNeu, 2)} > 1,3 W/(m²K) (GModG)`);
    const e = L.einstufung(fassadeId(k));
    if (e.typ === 'ungewoehnlich') minus.unshift(`◇ Ungewöhnliche Kombination: ${e.grund}`);
    return { plus, minus };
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
  function konfigFormular(id, k) {
    return `<div class="konf" data-konf="${id}">
      <fieldset><legend>Wand</legend>
        <label>System <select data-f="system">${opt({ wdvs: 'WDVS', vhf: 'VHF (hinterlüftet)' }, k.system)}</select></label>
        <label>Dämmstoff <select data-f="daemmstoff">${opt(NAME.daemmstoff, k.daemmstoff)}</select></label>
        ${k.system === 'wdvs'
          ? `<label>Oberputz <select data-f="putz">${opt(NAME.putz, k.putz)}</select></label>`
          : `<label>Unterkonstruktion <select data-f="uk">${opt(NAME.uk, k.uk)}</select></label>
             <label>Bekleidung <select data-f="bekleidung">${opt(NAME.bekleidung, k.bekleidung)}</select></label>`}
      </fieldset>
      <fieldset><legend>Fenster</legend>
        <label>Rahmen <select data-f="rahmen">${opt(NAME.rahmen, k.rahmen)}</select></label>
        <label>Verglasung <select data-f="verglasung">${opt(NAME.verglasung, k.verglasung)}</select></label>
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
  const zeileF = (v, kurzName) => ({ label: (kurzName ? kurz(v.name) : v.name) + marke(v), wert: wert(v), farbe: v.system === 'wdvs' ? 'var(--brand)' : v.system === 'vhf' ? 'var(--c-premium)' : C_FENSTER, gedimmt: !v.ok, hinweis: [v.e.grund, v.ok ? '' : 'nicht zulässig'].filter(Boolean).join(' · ') });
  function legendeMarken(liste) {
    const t = [];
    if (liste.some((v) => v.e.typ === 'ungewoehnlich')) t.push('◇ ungewöhnliche Kombination (bleibt wählbar, Grund im Tooltip)');
    if (liste.some((v) => !v.ok)) t.push(`✗ blass = nicht zulässig (${basis.gkName ? 'Brandschutz ' + esc(basis.gkName) : 'Anforderung'} bzw. Uw > 1,3)`);
    return t.length ? `<p class="small">${t.join(' · ')}</p>` : '';
  }
  const leer = '<p class="small">Keine Variante passt zu den Filtern.</p>';
  const systemLegende = '<div class="legende"><span><i style="background:var(--brand)"></i>WDVS</span><span><i style="background:var(--c-premium)"></i>VHF</span></div>';

  function ansichtUebersicht(fv, fe, gA) {
    const tt = tSel();
    const fl = filterFassade(fv), wl = filterFenster(fe);
    const std = fv.filter((v) => v.e.typ === 'standard' && v.ok).sort((a, b) => wert(a) - wert(b));
    const bestF = std[0], bestW = fe.filter((v) => v.e.typ === 'standard' && v.ok).sort((a, b) => wert(a) - wert(b))[0];
    const g = gA[tt], anteilF = g.summe > 0 ? (g.fenster / g.summe) * 100 : 0;
    return `
      <div class="filterzeile">${F_UMFANG()}</div>
      <div class="stats">
        <div class="kpi"><span>Niedrigstes GWP · Wand (Standard)</span><b>${bestF ? fmtKg(wert(bestF)) : '–'}</b><span>${bestF ? esc(kurz(bestF.name)) : ''} · ${esc(einheit('wand'))}</span></div>
        <div class="kpi"><span>Niedrigstes GWP · Fenster (Standard)</span><b>${bestW ? fmtKg(wert(bestW)) : '–'}</b><span>${bestW ? esc(kurz(bestW.name)) : ''} · ${esc(einheit('fenster'))}</span></div>
        <div class="kpi"><span>Konfiguration A · ganze Fassade</span><b>${fmt(g.summe / 1000, 1)} t CO₂-Äq.</b><span>über ${tt} Jahre · Wand + Fenster</span></div>
      </div>
      <div class="zwei">
        <div><h3>Opake Fassade · ${st.umfang === 'standard' ? 'Standardvarianten' : 'alle Varianten'}</h3>${systemLegende}
          ${fl.length ? balken(fl.map((v) => zeileF(v, true)), { W: 470, labelW: 190, einheit: einheit('wand'), titel: 'GWP opake Fassade' }) : leer}
          <p class="small">${esc(einheit('wand'))} · ${tt} Jahre</p></div>
        <div><h3>Fenster · ${st.umfang === 'standard' ? 'Standardvarianten' : 'alle Varianten'}</h3>
          ${wl.length ? balken(wl.map((v) => zeileF(v, true)), { W: 470, labelW: 120, einheit: einheit('fenster'), titel: 'GWP Fenster' }) : leer}
          <p class="small">${esc(einheit('fenster'))} · ${tt} Jahre</p></div>
      </div>
      ${legendeMarken([...fl, ...wl])}
      <div class="gesamtblock">
        ${ring([{ wert: g.opak, farbe: C_WAND }, { wert: g.fenster, farbe: C_FENSTER }], fmt(g.summe, 0), 'kg CO₂-Äq.')}
        <div><h3>Gesamtfassade · Konfiguration A</h3><p><b>${esc(konfigName(st.a))}</b></p>
          <div class="legende"><span><i style="background:${C_WAND}"></i>Opake Fassade ${fmt(g.opak, 0)} kg (${fmt(100 - anteilF, 0)} %)</span><span><i style="background:${C_FENSTER}"></i>Fenster ${fmt(g.fenster, 0)} kg (${fmt(anteilF, 0)} %)</span></div>
          <p class="hinweis">Die Fenster machen ${fmt(anteilF, 0)} % der Emissionen aus, bei ${fmt((basis.fensterFlaeche / (basis.wandNetto + basis.fensterFlaeche)) * 100, 0)} % der Fassadenfläche.</p>
          <button type="button" data-ansicht="gesamt">Konfiguration ändern und vergleichen</button></div>
        <div class="gross"><span>Gesamtwert über ${tt} Jahre</span><b>${fmt(g.summe, 0)}</b><span>kg CO₂-Äq. für ${fmt(basis.wandNetto + basis.fensterFlaeche, 1)} m² Fassade</span></div>
      </div>`;
  }

  function ansichtFassade(fv) {
    const liste = filterFassade(fv);
    return `
      <div class="filterzeile">${F_UMFANG()}${auswahl('fSystem', { alle: 'Alle', wdvs: 'WDVS', vhf: 'VHF' }, 'System')}${auswahl('fDaemm', { alle: 'Alle', ...NAME.daemmstoff }, 'Dämmstoff')}${F_DICKE()}</div>
      <h3>GWP-total · opake Fassade · ${tSel()} Jahre</h3>${systemLegende}
      ${liste.length ? balken(liste.map((v) => zeileF(v, false)), { einheit: einheit('wand'), titel: 'GWP opake Fassade' }) : leer}
      <p class="small">${esc(einheit('wand'))}. Alle Varianten haben dieselbe Dämmwirkung (U = 0,24 W/(m²K)); die Dämmdicke kommt aus dem Modul Sanierung.</p>
      ${legendeMarken(liste)}
      <details class="disclosure"><summary>Dämmdicken je Variante (aus der U-Wert-Berechnung)</summary>${dickenTabelle()}</details>`;
  }

  function ansichtFenster(fe) {
    const liste = filterFenster(fe);
    return `
      <div class="filterzeile">${F_UMFANG()}${auswahl('wRahmen', { alle: 'Alle', ...NAME.rahmen }, 'Rahmen')}${auswahl('wGlas', { alle: 'Alle', ...NAME.verglasung }, 'Verglasung')}</div>
      <h3>GWP-total · Fenster · ${tSel()} Jahre</h3>
      ${liste.length ? balken(liste.map((v) => zeileF(v, true)), { labelW: 200, einheit: einheit('fenster'), titel: 'GWP Fenster' }) : leer}
      <p class="small">${esc(einheit('fenster'))}. ${fensterHinweis(fe)}</p>
      ${legendeMarken(liste)}`;
  }

  function ansichtGesamt(gA, gB, vnA, vnB) {
    const tt = tSel(), fl = basis.wandNetto + basis.fensterFlaeche;
    const karte = (id, titel, k, r, vn, farbe) => `
      <div class="opt opt-${id}">
        <h4>${titel}</h4>
        ${konfigFormular(id, k)}
        <p class="small"><b>${esc(konfigName(k))}</b></p>
        <div class="summenblock">
          <div><span>Wand + Fenster · ${tt} Jahre</span><b>${fmt(r[tt].summe, 0)} kg</b><span>${fmt(r[tt].summe / fl, 1)} kg CO₂-Äq./m² Fassade</span></div>
          <table class="mini"><tr><td></td>${T.map((t) => `<td><b>${t} a</b></td>`).join('')}</tr>
            <tr><td><i class="pt" style="background:${C_WAND}"></i>Opake Fassade (${fmt(basis.wandNetto, 1)} m²)</td>${T.map((t) => `<td>${fmt(r[t].opak, 0)} kg</td>`).join('')}</tr>
            <tr><td><i class="pt" style="background:${C_FENSTER}"></i>Fenster (${fmt(basis.fensterFlaeche, 1)} m²)</td>${T.map((t) => `<td>${fmt(r[t].fenster, 0)} kg</td>`).join('')}</tr>
            <tr class="summe"><td><b>Summe Fassade</b></td>${T.map((t) => `<td><b>${fmt(r[t].summe, 0)} kg</b></td>`).join('')}</tr>
            <tr><td>je m² Wand / je m² Fenster</td>${T.map((t) => `<td>${fmt(r[t].opakM2, 1)} / ${fmt(r[t].fensterM2, 1)}</td>`).join('')}</tr></table>
        </div>
        <h4>Wandaufbau</h4>${wandSchnitt(k, id)}
        <div class="vn"><div><b class="ok">Vorteile</b><ul>${vn.plus.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>
          <div><b class="bad">Nachteile</b><ul>${vn.minus.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div></div>
      </div>`;
    return `
      <div class="filterzeile">${F_DICKE()}<span class="small">Wand und Fenster werden für die ganze Fassade zusammengerechnet (Flächen aus dem Aufmaß).</span></div>
      <div class="ab">${karte('a', 'Konfiguration A', st.a, gA, vnA, C_A)}${karte('b', 'Konfiguration B', st.b, gB, vnB, C_B)}</div>
      <h3>Vergleich · ganze Fassade · ${tt} Jahre</h3>
      <div class="legende"><span><i style="background:${C_WAND}"></i>Opake Fassade</span><span><i style="background:${C_FENSTER}"></i>Fenster</span></div>
      ${stapel([['A', gA, C_A], ['B', gB, C_B]].map(([n, r, f]) => ({ label: 'Konfiguration ' + n, farbe: f, summe: r[tt].summe, teile: [{ name: 'Opake Fassade', wert: r[tt].opak, farbe: C_WAND }, { name: 'Fenster', wert: r[tt].fenster, farbe: C_FENSTER }] })))}
      <p class="small">* Textvorschlag – fachlich prüfen. Vor-/Nachteile von System und Dämmstoff stammen aus den Projektfolien; Prozentangaben sind aus der Rechnung abgeleitet.</p>`;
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
    return `<p class="small">Alle 24 Varianten unabhängig von den Filtern. GWP-total in kg CO₂-Äq.; Aufteilung je m² für ${tt} Jahre: Herstellung (A1–A3), Ersatz (B4), Entsorgung (C3 + C4). Summe = Herstellung + Ersatz + Entsorgung.</p>
      <div class="scroll"><table class="mini ergebnis"><thead><tr><th>Bauteil</th><th>Variante</th><th>Einstufung</th><th>zulässig</th><th>Dämmdicke</th><th>Fläche</th>${T.map((t) => `<th>je m² ${t} a</th>`).join('')}${T.map((t) => `<th>gesamt ${t} a</th>`).join('')}<th>A1–A3</th><th>B4</th><th>C3+C4</th></tr></thead><tbody>
      ${zeilen.map((z) => `<tr class="${z.ok ? '' : 'gedimmt'}"><td>${z.bauteil}</td><td>${esc(z.name)}</td><td title="${esc(z.grund)}">${EINST[z.einstufung]}</td><td class="${z.ok ? 'ok' : 'bad'}">${z.ok ? '✓' : '✗'}</td>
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

  function fensterHinweis(fe) {
    const t = [`Rahmenlängen und Glasanteil aus ${basis.geo.quelle === 'aufmass' ? basis.geo.anzahl + ' Fenstern des Aufmaßes' : 'dem Normfenster 1,23 × 1,48 m'} (Blendrahmen ${fmt(basis.geo.blendrahmen, 2)} m/m², Flügel ${fmt(basis.geo.fluegelrahmen, 2)} m/m², Glas ${fmt(basis.geo.glas * 100, 0)} %).`];
    const nicht = fe.filter((v) => v.uw && !v.uw.erfuellt);
    if (nicht.length) t.push(`Uw > 1,3 W/(m²K), nach GModG nicht zulässig: ${nicht.map((v) => kurz(v.name)).join(', ')}.`);
    t.push('Holz-Alu: kein generischer ÖKOBAUDAT-Datensatz; angenähert als Holzrahmen + Alu-Deckschale (0,5 kg/m, Annahme).');
    return t.map(esc).join(' ');
  }

  function annahmenTabelle() {
    const blk = (titel, sys, bezug) => {
      const rows = D.SCHICHTEN[sys].map((s) => {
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

  // ---------- Darstellung ----------
  const ANSICHTEN = { uebersicht: 'Übersicht', fassade: 'Opake Fassade', fenster: 'Fenster', gesamt: 'Gesamtfassade' };
  function render() {
    const san = window.SanierungUI ? window.SanierungUI.ergebnis() : null;
    basis = basisAus(san);
    const fv = L.fassadenVarianten().map(fassadeRechnen);
    const fe = L.fensterVarianten().map(fensterRechnen);
    const gA = gesamtFuer(fassadeAusKonfig(st.a), fensterAusKonfig(st.a));
    const gB = gesamtFuer(fassadeAusKonfig(st.b), fensterAusKonfig(st.b));
    const nameA = konfigName(st.a), nameB = konfigName(st.b);
    const vnA = vorNach(st.a, gA, gB, 'B'), vnB = vorNach(st.b, gB, gA, 'A');
    const selF = fv.find((v) => v.id === fassadeId(st.a)), selW = fe.find((v) => v.id === fensterId(st.a));
    const zeilen = tabellenZeilen(fv, fe);
    letztes = { basis, fv, fe, selF, selW, g: gA, a: { k: { ...st.a }, name: nameA, r: gA, vn: vnA }, b: { k: { ...st.b }, name: nameB, r: gB, vn: vnB }, zeitraeume: T, dickeModus: st.dickeModus, tabelle: zeilen };

    const fl = basis.quelle === 'aufmass' ? 'aus Aufmaß' : 'Annahme';
    const unzul = fv.filter((v) => !v.ok);
    const inhalt = st.ansicht === 'fassade' ? ansichtFassade(fv) : st.ansicht === 'fenster' ? ansichtFenster(fe) : st.ansicht === 'gesamt' ? ansichtGesamt(gA, gB, vnA, vnB) : ansichtUebersicht(fv, fe, gA);
    root.innerHTML = `
    <div class="card">
      <div class="kopf"><div><h2>LCA · CO₂-Vergleich der Fassadensanierung</h2>
        <div class="small">GWP-total nach DIN EN 15804+A2 / DIN EN 15978 · Module A1–A3 + B4 + C3 + C4 · ${esc(D.QUELLE.text)}</div></div>
        <div class="row inline"><button type="button" id="lcaPdf" class="primary">PDF herunterladen</button></div></div>
      <p class="small" id="lcaPdfInfo"></p>
      <div class="kpis">
        <div class="kpi"><span>Wand netto (${fl})</span><b>${fmt(basis.wandNetto, 1)} m²</b><span>opake Fläche</span></div>
        <div class="kpi"><span>Fenster (${fl})</span><b>${fmt(basis.fensterFlaeche, 1)} m²</b><span>${basis.fensterListe.length || '–'} Stück · Rahmenanteil ${fmt(basis.rahmenanteil * 100, 0)} %</span></div>
        <div class="kpi"><span>Dämmwirkung</span><b>${basis.wand ? 'U = ' + fmt(B.ANFORDERUNG.aussenwand.uMax, 2) : 'Excel-Startwerte'}</b><span>${basis.wand ? 'alle Varianten gleiches U (GModG)' : 'Modul Sanierung fehlt'}</span></div>
        <div class="kpi"><span>Gebäudeklasse</span><b>${basis.gkName || '–'}</b><span>${unzul.length ? unzul.length + ' Varianten nicht zulässig' : 'alle Varianten zulässig'}</span></div>
      </div>
      <div class="global">
        <div><span class="lbl">Betrachtungszeitraum</span>${seg('zeit', { 30: '30 Jahre', 50: '50 Jahre' }, 'Betrachtungszeitraum')}</div>
        <div><span class="lbl">Ergebnis</span>${seg('bezug', { m2: 'je m²', gesamt: 'gesamte Fläche' }, 'Bezug')}</div>
      </div>
      ${basis.hinweise.map((h) => `<p class="small">ℹ ${esc(h)}</p>`).join('')}
    </div>

    <div class="card">
      <nav class="ansichten" role="tablist" aria-label="Ergebnisansicht">${Object.entries(ANSICHTEN).map(([k, t]) => `<button type="button" role="tab" data-ansicht="${k}" aria-selected="${st.ansicht === k}" class="${st.ansicht === k ? 'active' : ''}">${t}</button>`).join('')}</nav>
      <div class="ansicht">${inhalt}</div>
    </div>

    <details class="card disclosure" id="lcaTabelle"${st.tabelleOffen ? ' open' : ''}><summary><b>Vollständige Ergebnistabelle</b> <span class="small">(alle Varianten, 30 und 50 Jahre, je m² und gesamt)</span></summary>
      ${ergebnisTabelle(zeilen)}
    </details>
    <details class="card disclosure annahmen" id="lcaAnnahmen"${st.annahmenOffen ? ' open' : ''}><summary><b>Annahmen und Datensätze</b> <span class="small">(Nutzungsdauern, Mengen, ÖKOBAUDAT-Werte)</span></summary>
      ${annahmenTabelle()}
    </details>`;
    verdrahten();
  }

  // ---------- Ereignisse ----------
  function verdrahten() {
    root.querySelectorAll('[data-st]').forEach((el) => el.addEventListener('change', () => { st[el.dataset.st] = el.value; render(); }));
    root.querySelectorAll('[data-ansicht]').forEach((el) => el.addEventListener('click', () => {
      st.ansicht = el.dataset.ansicht; render();
      const nav = root.querySelector('.ansichten'); if (nav && el.closest('.gesamtblock')) nav.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }));
    root.querySelectorAll('[data-konf]').forEach((box) => {
      const k = st[box.dataset.konf];
      box.querySelectorAll('select').forEach((s) => s.addEventListener('change', () => { k[s.dataset.f] = s.value; render(); }));
    });
    $('lcaTabelle').addEventListener('toggle', (e) => { st.tabelleOffen = e.target.open; });
    $('lcaAnnahmen').addEventListener('toggle', (e) => { st.annahmenOffen = e.target.open; });
    $('lcaPdf').addEventListener('click', pdfSpeichern);
    $('lcaCsv').addEventListener('click', () => speichern(new Blob([csv(letztes.tabelle)], { type: 'text/csv;charset=utf-8' }), `LCA_Ergebnistabelle_${new Date().toISOString().slice(0, 10)}.csv`, $('lcaCsvInfo')));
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
  async function pdfSpeichern() {
    const info = $('lcaPdfInfo');
    try { await speichern(new Blob([window.LcaPdf.erzeugen(letztes)], { type: 'application/pdf' }), `LCA_Fassadenvergleich_${new Date().toISOString().slice(0, 10)}.pdf`, info); }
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

  window.LcaUI = { render, ergebnis: () => letztes };
})();
