// Stufe 3, Phase 2: Innenräume mit Möbeln in 3D statt der alten Raumobjekte. Bühne mit Pult und Leinwand
// (Bilanz, Pressekonferenz, Produktvorstellung, neue Führung), Ratstisch vor der Prozentanzeige (Zinsentscheid,
// Verhandlungsrunde, Plenarsaal), Handelstische mit Monitoren vor der Kurswand (Handelssaal, Kerzenchart), Labor mit
// Arbeitsbänken (Chip, Labor, Mikroskop, Kapseln, Quantenrechner) und Tresorraum. Leinwände hängen an der Rückwand
// zwischen den Fenstern (innen.js lässt dort keine Fenster): sie verdecken kein Fenster. Bühnen heben den Boden
// (c.ground), damit auch die Bodenprüfung weiß, worauf die Rednerin steht.
import { mix, lighten, darken, n, dq, P, R, C, E, Ln, O, clamp, glow, contact } from './core.js';
import { solid, shadowBox, rq, rqd, textAt, lit, logoFront, mark } from './bau3.js';
import { standing, seatedBack, figure, outfit, deskWorker } from './figur.js';
import { trend, arrowDisc, portraitAt, product, dirCol, FONT } from '../cue.js';
import { candles, chartGrid } from '../parts/stage.js';

const dirOf = (p) => p.cue?.arrow ?? (p.mood > 0.15 ? 'up' : p.mood < -0.15 ? 'down' : null);
/** kleiner Zeichenkontext für die 2D-Bildschirminhalte (Kurven, Kerzen, Porträt, Produkt) */
// Zeichenkontext der alten Bausteine (cue.js, parts/): ihre Kennungen tragen den Platzhalter „§“; hier gleich durch ein
// eigenes Präfix je Kontext ersetzt (eindeutig auch bei mehreren Kontexten in einem Bild)
const qctx = (c, p, r) => {
  c.qn = (c.qn ?? 0) + 1;
  const pre = `${c.idp}q${c.qn}`;
  return { r, pre, mood: p.mood ?? 0, cue: p.cue ?? null, P: { ...c.pal, lamp: '#ffd27a', shc: '#1a2030' }, defs: { push: (t) => c.defs.push(String(t).replaceAll('§', pre)) }, k: 0, W: c.W, H: c.H };
};

/** Leinwand bzw. Bildschirm an der Rückwand (x0…x1, y0…y1 bei Tiefe Z) mit Inhalt fill(x, y, w, h) in Bildpunkten */
function screen(c, x0, x1, y0, y1, Z, fill) {
  const a = c.p(x0, y1, Z), b = c.p(x1, y0, Z), w = b[0] - a[0], h = b[1] - a[1], fr = Math.max(2, c.sx(0.12, Z));
  let s = R(a[0] - fr, a[1] - fr, w + 2 * fr, h + 2 * fr, '#1a1d24') + R(a[0], a[1], w, h, c.lgu([[0, '#16233a'], [1, '#0b1322']], 0, a[1], 0, b[1]));
  s += fill(a[0], a[1], w, h);
  s += P(`M${n(a[0])} ${n(a[1])}h${n(w * 0.32)}l${n(-w * 0.14)} ${n(h)}h${n(-w * 0.18)}z`, '#ffffff', O(0.05));
  // Lichtschein auf Wand und Boden
  c.lights.push([a[0] + w / 2, b[1], c.p(0, 0, Z)[1], '#7fb0ff']);
  return s;
}

/** Bühne (Podest) x0…x1, z0…z1, Höhe h mit heller Vorderkante; hebt den Boden für die Bodenprüfung */
function stage(c, x0, x1, z0, z1, h, col) {
  const g0 = c.ground;
  c.ground = (X, Z) => (X >= x0 && X <= x1 && Z >= z0 && Z <= z1 ? h : g0(X, Z));
  c.foot('Bühne', (x0 + x1) / 2, 0, z0 - 0.02);
  return solid(c, x0, x1, 0, h, z0, z1, col, { top: lighten(col, 0.12), snow: false, face: (nm, F, w, fh) => (nm === 'front' ? P(F.q(0, fh - 0.04, w, fh), '#ffffff', O(0.25)) : '') });
}

/** Rednerpult (1,15 m) mit Logoplatte und zwei Mikrofonen */
function lectern(c, p, X, Y, Z, r, col = '#3a4a6a') {
  c.foot('Pult', X, Y, Z);
  c.dim('Pult', X, Y, Z, Y + 1.15);
  shadowBox(c, X - 0.35, X + 0.35, Z, Z + 0.5, 1.15, Y, 0.35);
  const a = c.p(X - 0.36, Y + 1.12, Z), b = c.p(X + 0.36, Y + 1.12, Z), e = c.p(X + 0.28, Y, Z), f = c.p(X - 0.28, Y, Z);
  let s = P(dq([a, b, e, f]), c.lgu([[0, lighten(col, 0.18)], [1, darken(col, 0.3)]], a[0], 0, b[0], 0));
  s += P(dq([c.p(X - 0.42, Y + 1.12, Z), c.p(X + 0.42, Y + 1.12, Z), c.p(X + 0.42, Y + 1.18, Z), c.p(X - 0.42, Y + 1.18, Z)]), lighten(col, 0.3));
  if (p.cue?.logo) s += logoFront(c, { logo: p.cue.logo }, X, Y + 0.78, Z - 0.01, 0.34, { ticker: false });
  else s += mark(c, X, Y + 0.78, Z - 0.01, 0.3, c.pal.a1, r);
  for (const dx of [-0.1, 0.1]) { const m0 = c.p(X + dx, Y + 1.16, Z), m1 = c.p(X + dx * 1.6, Y + 1.42, Z - 0.15); s += Ln(`M${n(m0[0])} ${n(m0[1])}Q${n(m0[0])} ${n(m1[1])} ${n(m1[0])} ${n(m1[1])}`, '#1e1e22', Math.max(0.6, c.sx(0.012, Z))) + C(m1[0], m1[1], Math.max(0.8, c.sx(0.025, Z)), '#1e1e22'); }
  return s;
}

/** Stuhlreihe mit Sitzenden von hinten (Publikum): Reihe bei Tiefe Z, x0…x1, Platz 0,6 m, Anteil besetzt */
function audienceRow(c, x0, x1, Z, r, full = 0.85, aisle = 0) {
  let s = '';
  for (let x = x0; x <= x1; x += 0.62) {
    if (Math.abs(x) < aisle) continue;
    const xx = x + r.range(-0.05, 0.05);
    c.foot('Stuhl', xx, 0, Z);
    const seat = c.p(xx, 0.46, Z), back = c.p(xx, 0.92, Z), w = c.sx(0.46, Z);
    s += R(seat[0] - w / 2, back[1], w, seat[1] - back[1] + c.sx(0.06, Z), c.air('#2a2e38', Z, 0.5));
    if (r() < full) { const h = c.sx(r.range(1.62, 1.84), Z); c.dim('Mensch sitzend', xx, 0, Z, 0.46 + (h / 100) * 52 * Z / c.f); s += seatedBack(c, seat[0], seat[1], h, r, Z); }
  }
  return s;
}

/** Sitzende am Tisch mit Blick zur Kamera: Oberkörper über der Tischplatte, Hände auf dem Tisch */
function seatedFront(c, X, Z, r, Y = 0) {
  const hm = r.range(1.22, 1.34), [x, y] = c.p(X, Y, Z), h = c.sx(hm, Z);
  c.foot('Stuhl', X, Y, Z);
  c.dim('Mensch sitzend', X, Y, Z, Y + hm);
  const f = outfit(c, r, Z, { coat: r.pick(['#2f2f35', '#3b4a6b', '#4a3a3a', '#5a5a62', '#2d3d5c', '#6b4f7a']) });
  return figure(c, x, y, h, { ...f, hands: [[-9, 58], [9, 58]], lit: c.side, rim: '#fff0d0', step: 0.5 });
}

/** Tisch x0…x1, z0…z1, Höhe h; Front mit Blende (Ratstisch) oder offen mit Beinen */
function table(c, x0, x1, z0, z1, col, o = {}) {
  const h = o.h ?? 0.75;
  c.foot('Tisch', (x0 + x1) / 2, 0, z0);
  shadowBox(c, x0, x1, z0, z1, h, 0, 0.3);
  let s = '';
  if (o.panel) s += solid(c, x0 + 0.05, x1 - 0.05, 0, h - 0.04, z0 + 0.05, z1, darken(col, 0.1), { snow: false, face: (nm, F, w, fh) => (nm === 'front' && o.trim ? P(F.q(0, fh * 0.72, w, fh * 0.8), o.trim, O(0.8)) : '') });
  else for (const xx of [x0 + 0.1, x1 - 0.1]) s += rq(c, xx - 0.03, 0, xx + 0.03, h, z0 + 0.1, c.air('#3a3d44', z0, 0.5));
  s += solid(c, x0, x1, h - 0.05, h, z0, z1, col, { top: lighten(col, 0.1), snow: false });
  return s;
}

/** Monitor auf dem Tisch (Fuß auf der Tischplatte) mit kleiner Kurve */
function monitor(c, X, Yt, Z, q, w = 0.55) {
  const a = c.p(X - w / 2, Yt + 0.5, Z), b = c.p(X + w / 2, Yt + 0.14, Z), st = c.p(X, Yt, Z);
  const mw = b[0] - a[0], mh = b[1] - a[1];
  let s = R(st[0] - mw * 0.05, b[1], mw * 0.1, st[1] - b[1], '#2a2c30') + R(a[0], a[1], mw, mh, '#1a1d24') + R(a[0] + mw * 0.05, a[1] + mh * 0.07, mw * 0.9, mh * 0.82, '#0f1d33');
  if (mw > 6) {
    const pts = trend(q, a[0] + mw * 0.1, a[1] + mh * 0.2, mw * 0.8, mh * 0.55, 6);
    let d = 'M';
    for (let i = 0; i < pts.length; i += 2) d += `${i ? 'L' : ''}${n(pts[i])} ${n(pts[i + 1])}`;
    s += Ln(d, q.r() < 0.5 ? '#3fd18a' : '#ff5a52', Math.max(0.5, mw * 0.03));
  }
  return s;
}

// ------------------------------------------------------------------------------------------- Inhalte der Leinwand
function fillChart(c, p, q, kind) {
  const dir = dirOf(p), col = dirCol(q, dir);
  return (x, y, w, h) => {
    let s = '';
    if (kind === 'bilanz') {
      // Logo links, Kennzahl, Balken rechts mit Trendlinie
      const gx = x + w * 0.42, gy = y + h * 0.14, gw = w * 0.5, gh = h * 0.68;
      s += chartGrid(q, gx, gy, gw, gh);
      for (let i = 0; i < 5; i++) {
        const t = dir === 'down' ? 1 - i / 4 : dir === 'up' ? i / 4 : 0.5 + q.r.range(-0.2, 0.2), bh = gh * (0.25 + 0.7 * t) * q.r.range(0.9, 1);
        s += R(gx + (gw * i) / 5 + gw * 0.03, gy + gh - bh, gw / 5 - gw * 0.06, bh, i === 4 ? col : mix(col, '#7f8ea6', 0.55));
      }
      const pts = trend(q, gx + gw * 0.05, gy + gh * 0.05, gw * 0.9, gh * 0.5, 6, dir);
      let d = 'M';
      for (let i = 0; i < pts.length; i += 2) d += `${i ? 'L' : ''}${n(pts[i])} ${n(pts[i + 1])}`;
      s += Ln(d, lighten(col, 0.35), Math.max(1, h * 0.012));
      if (p.cue?.logo) s += `<svg x="${n(x + w * 0.08)}" y="${n(y + h * 0.14)}" width="${n(h * 0.24)}" height="${n(h * 0.24)}" viewBox="0 0 40 40">${p.cue.logo}</svg>` + (p.cue.ticker ? `<text x="${n(x + w * 0.08 + h * 0.3)}" y="${n(y + h * 0.31)}" font-size="${n(h * 0.11)}" font-weight="800" ${FONT} fill="#e8eef8">${p.cue.ticker}</text>` : '');
      else s += C(x + w * 0.14, y + h * 0.26, h * 0.1, c.pal.a1) + C(x + w * 0.14, y + h * 0.26, h * 0.05, '#e8eef8');
      s += R(x + w * 0.07, y + h * 0.5, w * 0.27, h * 0.15, mix(col, '#13203a', 0.55)) + R(x + w * 0.09, y + h * 0.54, w * 0.13, h * 0.07, lighten(col, 0.5), O(0.9));
      if (dir) s += arrowDisc(x + w * 0.28, y + h * 0.575, h * 0.055, dir, col);
      s += Ln(`M${n(x + w * 0.07)} ${n(y + h * 0.75)}h${n(w * 0.24)}M${n(x + w * 0.07)} ${n(y + h * 0.83)}h${n(w * 0.18)}`, '#b9cbe6', Math.max(0.7, h * 0.025), O(0.55));
    } else if (kind === 'zins') {
      s += chartGrid(q, x + w * 0.08, y + h * 0.15, w * 0.84, h * 0.7, 3);
      s += `<text x="${n(x + w * 0.36)}" y="${n(y + h * 0.74)}" text-anchor="middle" font-size="${n(h * 0.62)}" font-weight="800" ${FONT} fill="#ffffff">%</text>`;
      if (dir) s += arrowDisc(x + w * 0.74, y + h * 0.5, h * 0.24, dir, col);
    } else if (kind === 'kerzen') {
      const bias = p.mood > 0.15 ? -0.05 : p.mood < -0.15 ? 0.05 : 0;
      s += chartGrid(q, x + w * 0.06, y + h * 0.1, w * 0.84, h * 0.8) + candles(q, x + w * 0.07, y + h * 0.12, w * 0.8, h * 0.76, q.r.int(16, 24), bias);
    } else if (kind === 'portrait') {
      const sz = h * 0.82;
      let t = portraitAt(q, x + w * 0.36, y + h / 2, sz);
      t = t.replaceAll('§', q.pre);
      s += t;
      if (p.cue?.logo) s += `<svg x="${n(x + w * 0.66)}" y="${n(y + h * 0.2)}" width="${n(h * 0.3)}" height="${n(h * 0.3)}" viewBox="0 0 40 40">${p.cue.logo}</svg>`;
      s += Ln(`M${n(x + w * 0.63)} ${n(y + h * 0.66)}h${n(w * 0.26)}M${n(x + w * 0.63)} ${n(y + h * 0.76)}h${n(w * 0.18)}`, '#b9cbe6', Math.max(0.7, h * 0.03), O(0.6));
    } else if (kind === 'produkt') {
      s += product(q, p.cue?.product ?? q.r.pick(['geraet', 'auto', 'maschine', 'karte', 'paket']), x + w * 0.5, y + h * 0.82, h * 0.6).replaceAll('§', q.pre);
    } else if (kind === 'logo') {
      if (p.cue?.logo) s += `<svg x="${n(x + w / 2 - h * 0.25)}" y="${n(y + h * 0.18)}" width="${n(h * 0.5)}" height="${n(h * 0.5)}" viewBox="0 0 40 40">${p.cue.logo}</svg>`;
      else s += C(x + w / 2, y + h * 0.42, h * 0.2, c.pal.a1) + `<path d="M${n(x + w / 2 - h * 0.11)} ${n(y + h * 0.43)}q${n(h * 0.055)} ${n(-h * 0.08)} ${n(h * 0.11)} 0t${n(h * 0.11)} 0" stroke="#fff" stroke-width="${n(h * 0.035)}" fill="none"/>`;
      s += Ln(`M${n(x + w * 0.3)} ${n(y + h * 0.8)}h${n(w * 0.4)}`, '#b9cbe6', Math.max(0.7, h * 0.03), O(0.6));
    } else if (kind === 'chip') {
      // Chip mit Leiterbahnen
      const cx = x + w / 2, cy = y + h / 2, cs = h * 0.36;
      let d = '';
      for (let i = -3; i <= 3; i++) { d += `M${n(cx + i * cs * 0.13)} ${n(cy - cs * 0.5)}v${n(-h * 0.12)}M${n(cx + i * cs * 0.13)} ${n(cy + cs * 0.5)}v${n(h * 0.12)}M${n(cx - cs * 0.5)} ${n(cy + i * cs * 0.13)}h${n(-w * 0.1)}M${n(cx + cs * 0.5)} ${n(cy + i * cs * 0.13)}h${n(w * 0.1)}`; }
      s += Ln(d, '#d9b64a', Math.max(0.6, h * 0.012)) + R(cx - cs / 2, cy - cs / 2, cs, cs, '#2a3348') + R(cx - cs * 0.32, cy - cs * 0.32, cs * 0.64, cs * 0.64, '#3d4a66') + R(cx - cs * 0.32, cy - cs * 0.32, cs * 0.64, cs * 0.08, '#7fd4ff', O(0.4));
    } else if (kind === 'molekuel') {
      const pts = [];
      for (let i = 0; i < 7; i++) pts.push([x + w * (0.2 + 0.6 * q.r()), y + h * (0.2 + 0.6 * q.r())]);
      let d = '';
      for (let i = 1; i < pts.length; i++) d += `M${n(pts[i - 1][0])} ${n(pts[i - 1][1])}L${n(pts[i][0])} ${n(pts[i][1])}`;
      s += Ln(d, '#9fc7e8', Math.max(0.8, h * 0.015)) + pts.map(([px, py], i) => C(px, py, h * (i % 3 ? 0.035 : 0.05), i % 3 ? '#7fd4ff' : '#ff8a5a')).join('');
    }
    return s.replaceAll('§', q.pre);
  };
}

// ------------------------------------------------------------------------------------------- Raumbauten
/** Wandfläche der Leinwand vorab festlegen (innen.js lässt dort keine Fenster) */
const wallPre = (w, y0, y1, dx = 0) => (c, p, pl) => { pl.wall = { x0: pl.X + dx - w / 2, x1: pl.X + dx + w / 2, y0, y1 }; };

/** Vortrag: Bühne mit Pult und Rednerin/Redner, Leinwand an der Rückwand, Publikum in Reihen vorn */
function talk(kind, o = {}) {
  return (c, p, pl, r) => {
    const R3 = c.room3, Zw = R3.Zw, X0 = pl.X, items = [];
    const q = qctx(c, p, r.fork('inhalt'));
    const wl = pl.wall;
    items.push({ z: Zw - 0.01, f: () => screen(c, wl.x0, wl.x1, wl.y0, wl.y1, Zw - 0.03, fillChart(c, p, q, kind)) });
    const sh = 0.4, sz0 = Zw - 3.2, sx0 = -R3.half + 0.5, sx1 = R3.half - 0.5;
    const stC = r.pick(['#5a4a3a', '#3a3e48', '#6a5038', '#2e3440']);
    items.push({ z: sz0 - 0.02, f: () => stage(c, sx0, sx1, sz0, Zw, sh, stC) });
    const side = r.sign(), lx = X0 + side * (wl.x1 - wl.x0) * 0.5 + side * 0.6, lz = sz0 + 1.0;
    if (o.speaker !== false) {
      items.push({ z: lz + 0.4, f: () => standing(c, lx, lz + 0.4, r.fork('redner'), { Y: sh, hands: [[-8, 60], [8, 60]], dir: -side, step: 0.5, shadow: false }) });
      items.push({ z: lz, f: () => lectern(c, p, lx, sh, lz, r.fork('pult'), r.pick(['#3a4a6a', '#5a3a3a', '#2e3a30', '#4a4a52'])) });
    }
    if (o.table) {
      // Podium mit Tisch und zwei weiteren Personen (Pressekonferenz)
      const tz = sz0 + 1.2, tx0 = X0 - (o.speaker === false ? 0 : side * 2.6) - 1.4, tx1 = tx0 + 2.8;
      for (const dx of [0.7, 2.1]) items.push({ z: tz + 0.5, f: () => seatedFront(c, tx0 + dx, tz + 0.5, r.fork(`p${dx}`), sh) });
      items.push({ z: tz, f: () => stagedTable(c, tx0, tx1, tz, sh, r) });
    }
    // Publikum: Stuhlreihen vor der Bühne (vorne nah an der Kamera)
    const ar = r.fork('publikum');
    const zN = Math.max(2.2, (c.f * c.camY) / (c.H - c.hz + 40));
    // bis zu drei Reihen mit Mittelgang, damit Bühne, Pult und Leinwand frei bleiben; die vorderste darf unten
    // angeschnitten sein (Blick über die Köpfe, die Augenhöhe liegt über den Sitzenden)
    for (let z = sz0 - 1.3, i = 0; z > Math.max(1.8, zN * 0.72) && i < 3; z -= 1.0, i++) {
      const half = Math.min(R3.half - 0.8, ((c.W * 0.55) * z) / c.f);
      items.push({ z, f: ((z, half) => () => audienceRow(c, -half, half, z, ar.fork(`r${n(z)}`), 0.75, 1.1 + i * 0.25))(z, half) });
    }
    if (o.cameras) {
      // Kameras auf Stativen am Bildrand (Füße auf dem Boden)
      for (const sd of [-1, 1]) { const Z = Math.max(sz0 - 1.6, 3.2), X = sd * Math.min(R3.half - 1.4, (c.W * 0.43 * Z) / c.f); items.push({ z: Z, f: () => tripod(c, X, Z) }); }
    }
    return { items, logo: true };
  };
}
/** Tisch auf der Bühne (Fläche auf Bühnenhöhe) */
function stagedTable(c, x0, x1, z0, Y, r) {
  shadowBox(c, x0, x1, z0, z0 + 0.8, 0.75, Y, 0.3);
  c.foot('Tisch', (x0 + x1) / 2, Y, z0);
  return solid(c, x0, x1, Y, Y + 0.72, z0, z0 + 0.8, '#2e3440', { snow: false, face: (nm, F, w, h) => (nm === 'front' ? P(F.q(0, h * 0.7, w, h * 0.78), c.pal.a1, O(0.8)) : '') }) + solid(c, x0 - 0.05, x1 + 0.05, Y + 0.72, Y + 0.77, z0 - 0.05, z0 + 0.85, '#d8d4cc', { snow: false });
}
/** Videokamera auf Stativ */
function tripod(c, X, Z) {
  c.foot('Stativ', X, 0, Z);
  const top = c.p(X, 1.5, Z), l = c.sx(0.35, Z), g = c.p(X, 0, Z);
  let s = Ln(`M${n(top[0])} ${n(top[1])}L${n(g[0] - l)} ${n(g[1])}M${n(top[0])} ${n(top[1])}L${n(g[0] + l)} ${n(g[1])}M${n(top[0])} ${n(top[1])}L${n(g[0])} ${n(g[1] - c.sx(0.05, Z))}`, '#2a2c30', Math.max(0.8, c.sx(0.03, Z)));
  const a = c.p(X - 0.25, 1.75, Z), b = c.p(X + 0.25, 1.5, Z);
  s += R(a[0], a[1], b[0] - a[0], b[1] - a[1], '#1e2026') + C(b[0], (a[1] + b[1]) / 2, c.sx(0.08, Z), '#3a4050');
  return s;
}

/** Rat: Holzvertäfelung, Leinwand, langer Tisch mit Sitzenden, Fahne */
function council(kind, o = {}) {
  return (c, p, pl, r) => {
    const R3 = c.room3, Zw = R3.Zw, X0 = pl.X, items = [];
    const q = qctx(c, p, r.fork('inhalt'));
    const wl = pl.wall, wood = r.pick(['#8a5a3a', '#7a4e32', '#6a4a36']);
    items.push({ z: Zw - 0.005, f: () => {
      // Vertäfelung bis 2,2 m über die ganze Rückwand, Leisten
      let s = rq(c, -R3.half, 0, R3.half, 2.2, Zw - 0.01, c.lgu([[0, lighten(wood, 0.08)], [1, darken(wood, 0.25)]], 0, c.p(0, 2.2, Zw)[1], 0, c.p(0, 0, Zw)[1]));
      let d = '';
      for (let x = -R3.half; x < R3.half; x += 1.2) d += rqd(c, x, 0.1, x + 0.03, 2.2, Zw - 0.015);
      s += P(d, darken(wood, 0.35), O(0.6)) + rq(c, -R3.half, 2.18, R3.half, 2.26, Zw - 0.015, lighten(wood, 0.3));
      return s;
    } });
    if (kind) items.push({ z: Zw - 0.01, f: () => screen(c, wl.x0, wl.x1, wl.y0, wl.y1, Zw - 0.03, fillChart(c, p, q, kind)) });
    // Fahne und Wappen neben der Leinwand
    items.push({ z: Zw - 0.4, f: () => {
      const X = wl.x1 + 0.9;
      c.foot('Fahnenständer', X, 0, Zw - 0.4);
      const g = c.p(X, 0, Zw - 0.4), t = c.p(X, 2.6, Zw - 0.4), fw = c.sx(0.7, Zw), fh = c.sx(1.2, Zw);
      return Ln(`M${n(g[0])} ${n(g[1])}V${n(t[1])}`, '#c8b070', Math.max(1, c.sx(0.04, Zw))) + P(`M${n(t[0])} ${n(t[1] + 2)}h${n(fw)}v${n(fh)}q${n(-fw * 0.5)} ${n(fh * 0.12)} ${n(-fw)} 0z`, '#2f5d8a') + P(`M${n(t[0])} ${n(t[1] + 2 + fh * 0.38)}h${n(fw)}v${n(fh * 0.24)}h${n(-fw)}z`, '#f2efe6') + mark(c, wl.x0 - 1.0, 1.7, Zw - 0.02, 0.6, '#c9a227', null);
    } });
    if (o.round) {
      // runder Tisch: Ellipse, Sitzende rundherum (hinten zur Kamera, vorn von hinten)
      const tz = pl.Z + 0.8, rr = 1.8;
      const seats = 8, sr = r.fork('runde');
      for (let i = 0; i < seats; i++) {
        const a = (i / seats) * Math.PI * 2, X = X0 + Math.cos(a) * (rr + 0.45), Z = tz + Math.sin(a) * (rr + 0.45) * 0.9;
        const back = Math.sin(a) < -0.2;
        items.push({ z: Z, f: () => (back ? (c.foot('Stuhl', X, 0, Z), seatedBack(c, ...c.p(X, 0.46, Z), c.sx(sr.range(1.62, 1.84), Z), sr.fork(`s${i}`), Z)) : seatedFront(c, X, Z, sr.fork(`s${i}`))) });
      }
      items.push({ z: tz - 0.01, f: () => {
        c.foot('Tisch', X0, 0, tz);
        const [x, y] = c.p(X0, 0.75, tz), rx = c.sx(rr, tz), ry = Math.max(3, (c.p(X0, 0.75, tz - rr)[1] - c.p(X0, 0.75, tz + rr)[1]) / 2);
        const g = c.p(X0, 0, tz);
        return E(g[0], g[1], rx * 0.3, ry * 0.3, '#000', O(0.25)) + R(x - c.sx(0.12, tz), y, c.sx(0.24, tz), g[1] - y, '#3a3028') + E(x, y + c.sx(0.05, tz), rx, ry, darken(wood, 0.2)) + E(x, y, rx, ry, lighten(wood, 0.12));
      } });
      // Stuhlreihe der vorderen Seite wird von hinten gesehen: schon oben
      return { items };
    }
    // langer Ratstisch, Sitzende dahinter mit Blick zur Kamera, Namensschilder
    const tz = pl.Z + 0.4, k = o.seats ?? r.int(5, 7), tw = k * 0.95;
    const sr = r.fork('rat');
    for (let i = 0; i < k; i++) { const X = X0 - tw / 2 + (i + 0.5) * (tw / k); items.push({ z: tz + 0.75, f: () => seatedFront(c, X, tz + 0.75, sr.fork(`m${i}`)) }); }
    items.push({ z: tz, f: () => {
      let s = table(c, X0 - tw / 2 - 0.3, X0 + tw / 2 + 0.3, tz, tz + 0.9, darken(wood, 0.05), { panel: true, trim: '#c9a227' });
      for (let i = 0; i < k; i++) { const X = X0 - tw / 2 + (i + 0.5) * (tw / k); s += rq(c, X - 0.16, 0.75, X + 0.16, 0.86, tz + 0.15, '#f4f2ec'); }
      return s;
    } });
    if (o.audience) {
      const ar = r.fork('publikum');
      const zN = Math.max(2.2, (c.f * c.camY) / (c.H - c.hz + 40));
      for (let z = tz - 1.5, i = 0; z > Math.max(1.8, zN * 0.72) && i < 2; z -= 1.0, i++) { const half = Math.min(R3.half - 0.8, ((c.W * 0.5) * z) / c.f); items.push({ z, f: ((z, half) => () => audienceRow(c, -half, half, z, ar.fork(`r${i}`), 0.7, 1.4))(z, half) }); }
    }
    return { items };
  };
}

/** Handelssaal: Kurswand (mehrere Bildschirme) an der Rückwand, Reihen von Handelstischen mit Monitoren */
function trading(kind) {
  return (c, p, pl, r) => {
    const R3 = c.room3, Zw = R3.Zw, items = [];
    const q = qctx(c, p, r.fork('inhalt'));
    const wl = pl.wall;
    if (kind === 'kerzen') items.push({ z: Zw - 0.01, f: () => screen(c, wl.x0, wl.x1, wl.y0, wl.y1, Zw - 0.03, fillChart(c, p, q, 'kerzen')) });
    else {
      const k = 3, gw = (wl.x1 - wl.x0) / k;
      for (let i = 0; i < k; i++) items.push({ z: Zw - 0.01, f: () => screen(c, wl.x0 + i * gw + 0.08, wl.x0 + (i + 1) * gw - 0.08, wl.y0, wl.y1, Zw - 0.03, (x, y, w, h) => {
        const pts = trend(q, x + w * 0.06, y + h * 0.2, w * 0.88, h * 0.6, 10);
        let d = 'M';
        for (let j = 0; j < pts.length; j += 2) d += `${j ? 'L' : ''}${n(pts[j])} ${n(pts[j + 1])}`;
        return chartGrid(q, x + w * 0.05, y + h * 0.12, w * 0.9, h * 0.76, 3) + Ln(d, q.r.pick(['#3fd18a', '#ff5a52', '#7fd4ff', '#f2c14e']), Math.max(1, h * 0.02));
      }) });
    }
    // Tischreihen: von hinten nach vorn, Händler von hinten, je Platz zwei Monitore
    const dr = r.fork('tische');
    const zN = Math.max(2.4, (c.f * c.camY) / (c.H - c.hz + 30));
    for (let z = pl.Z + 0.6, i = 0; z > zN && i < 4; z -= 1.9, i++) {
      const half = Math.min(R3.half - 0.6, ((c.W * 0.56) * z) / c.f);
      items.push({ z, f: ((z, half, rr) => () => {
        let s = table(c, -half, half, z, z + 0.8, '#d8d4cc', { panel: true });
        for (let x = -half + 0.5; x < half - 0.3; x += 1.2) s += monitor(c, x - 0.28, 0.75, z + 0.45, q) + monitor(c, x + 0.3, 0.75, z + 0.45, q);
        return s;
      })(z, half, dr.fork(`t${i}`)) });
      items.push({ z: z - 0.55, f: ((z, half, rr) => () => {
        let s = '';
        // Plätze: meist besetzt (tippen, telefonieren, zurückgelehnt, Kopf zur Seite); je Reihe höchstens eine Person, die
        // aufgestanden ist und auf die Kurswand zeigt
        let up = false;
        for (let x = -half + 0.5; x < half - 0.3; x += 1.2) {
          const v = rr();
          if (v < 0.1 && !up && Math.abs(x) < half - 1) { up = true; const sd = x > 0 ? -1 : 1; s += standing(c, x + 0.3 * sd, z - 0.7, rr.fork(`st${n(x)}`), { back: true, dir: sd, step: 0.5, hands: sd > 0 ? [[-10, 52], [16, 128]] : [[-16, 128], [10, 52]] }); }
          else if (v < 0.8) s += deskWorker(c, x, z - 0.55, rr.fork(`p${n(x)}`));
        }
        return s;
      })(z, half, dr.fork(`h${i}`)) });
    }
    return { items };
  };
}

/** Labor: weiße Arbeitsbänke mit Geräten, Bildschirm an der Wand (Chip, Molekül), Kittel */
function lab(kind, o = {}) {
  return (c, p, pl, r) => {
    const R3 = c.room3, Zw = R3.Zw, X0 = pl.X, items = [];
    const q = qctx(c, p, r.fork('inhalt'));
    const wl = pl.wall;
    items.push({ z: Zw - 0.01, f: () => screen(c, wl.x0, wl.x1, wl.y0, wl.y1, Zw - 0.03, fillChart(c, p, q, kind)) });
    // Wandschränke unter der Leinwand: Arbeitsplatte an der Rückwand
    items.push({ z: Zw - 0.7, f: () => solid(c, -R3.half + 0.3, R3.half - 0.3, 0, 0.9, Zw - 0.7, Zw - 0.02, '#e8ecf0', { top: '#c8d0d8', snow: false, face: (nm, F, w, h) => (nm === 'front' ? (() => { let d = ''; for (let x = 0.6; x < w; x += 0.6) d += F.q(x - 0.01, 0.05, x + 0.01, 0.82); return P(d, '#9aa4ae', O(0.6)); })() : '') }) });
    // Mittelbank mit Geräten
    const bz = pl.Z, bw = 3.6, gr = r.fork('geraete');
    items.push({ z: bz, f: () => {
      let s = '';
      shadowBox(c, X0 - bw / 2, X0 + bw / 2, bz, bz + 1.2, 0.92, 0, 0.3);
      c.foot('Laborbank', X0, 0, bz);
      s += solid(c, X0 - bw / 2, X0 + bw / 2, 0, 0.88, bz, bz + 1.2, '#e8ecf0', { snow: false, face: (nm, F, w, h) => (nm === 'front' ? P(F.q(0.1, 0.1, w / 2 - 0.05, 0.8), '#d8dee4') + P(F.q(w / 2 + 0.05, 0.1, w - 0.1, 0.8), '#d8dee4') : '') });
      s += solid(c, X0 - bw / 2 - 0.03, X0 + bw / 2 + 0.03, 0.88, 0.93, bz - 0.03, bz + 1.23, '#3a4048', { top: '#4a525c', snow: false });
      // Geräte auf der Platte: Kolben, Mikroskop, Monitor, Probenständer
      const top = 0.93, zz = bz + 0.5;
      s += monitor(c, X0 + bw * 0.3, top, zz + 0.2, q, 0.6);
      if (o.feature !== 'quanten') s += microscope(c, X0 - bw * 0.22, top, zz) + flask(c, X0 + 0.05, top, zz - 0.1, gr.pick(['#3fd18a', '#7fd4ff', '#ff8a5a', '#d9b64a'])) + flask(c, X0 + 0.32, top, zz - 0.15, gr.pick(['#7fd4ff', '#c58aff']), 0.7);
      return s;
    } });
    if (o.feature === 'quanten') {
      // Kryostat: Gestell auf dem Boden, Goldstufen hängen am Gestell
      const fz = pl.Z + 1.6, fx = X0 - 2.2;
      items.push({ z: fz, f: () => {
        for (const dx of [-0.8, 0.8]) c.foot('Gestell', fx + dx, 0, fz);
        let s = '';
        for (const dx of [-0.8, 0.8]) s += rq(c, fx + dx - 0.05, 0, fx + dx + 0.05, 2.7, fz, '#5a606a');
        s += rq(c, fx - 0.85, 2.6, fx + 0.85, 2.75, fz, '#5a606a');
        const g = '#d9a93a';
        for (let i = 0; i < 4; i++) { const y = 2.6 - 0.15 - i * 0.42, w = 0.6 - i * 0.1; s += rq(c, fx - w / 2, y - 0.08, fx + w / 2, y, fz - 0.05, lit(c, g, [0, 0, -1], fz)) + rq(c, fx - 0.03, y - 0.42, fx + 0.03, y - 0.08, fz - 0.05, darken(g, 0.2)); }
        return s;
      } });
    }
    // Forschende im Kittel
    const fr = r.fork('kittel');
    for (let i = 0; i < 2; i++) { const X = X0 + (i ? 1 : -1) * r.range(2.4, 3.2), Z = pl.Z - r.range(0.3, 1.2); items.push({ z: Z, f: () => standing(c, X, Z, fr.fork(`k${i}`), { coat: '#f2f4f6', back: fr.chance(0.4), hands: fr.chance(0.5) ? [[-7, 62], [7, 62]] : undefined }) }); }
    return { items };
  };
}
function microscope(c, X, Y, Z) {
  const b = c.p(X, Y, Z), t = c.p(X + 0.05, Y + 0.45, Z), w = c.sx(0.22, Z);
  return R(b[0] - w / 2, b[1] - c.sx(0.04, Z), w, c.sx(0.04, Z), '#2a2e36') + Ln(`M${n(b[0] - w * 0.2)} ${n(b[1])}Q${n(b[0] - w * 0.4)} ${n((b[1] + t[1]) / 2)} ${n(t[0])} ${n(t[1])}`, '#e8ecf0', Math.max(1, c.sx(0.06, Z))) + Ln(`M${n(t[0])} ${n(t[1])}l${n(c.sx(0.08, Z))} ${n(c.sx(0.18, Z))}`, '#2a2e36', Math.max(1, c.sx(0.05, Z)));
}
function flask(c, X, Y, Z, col, k = 1) {
  const b = c.p(X, Y, Z), h = c.sx(0.28 * k, Z), w = c.sx(0.18 * k, Z);
  return P(`M${n(b[0] - w * 0.15)} ${n(b[1] - h)}h${n(w * 0.3)}v${n(h * 0.35)}l${n(w * 0.35)} ${n(h * 0.65)}h${n(-w)}l${n(w * 0.35)} ${n(-h * 0.65)}z`, '#dfeaf2', O(0.6)) + P(`M${n(b[0] - w * 0.38)} ${n(b[1] - h * 0.3)}h${n(w * 0.76)}l${n(w * 0.12)} ${n(h * 0.3)}h${n(-w)}z`, col, O(0.85));
}

/** Tresorraum: runde Tresortür in der Rückwand, Schließfächer an den Wänden, Goldbarren auf einem Wagen */
function vault(c, p, pl, r) {
  const R3 = c.room3, Zw = R3.Zw, X0 = pl.X, items = [];
  const wl = pl.wall, steel = '#8d98a5';
  items.push({ z: Zw - 0.01, f: () => {
    // Schließfächer links und rechts der Tür
    let s = '';
    for (const [a, b] of [[-R3.half + 0.2, wl.x0 - 0.4], [wl.x1 + 0.4, R3.half - 0.2]]) {
      if (b - a < 0.6) continue;
      s += rq(c, a, 0.1, b, 2.6, Zw - 0.02, lit(c, '#a8b0b8', [0, 0, -1], Zw));
      let d = '';
      for (let x = a + 0.05; x < b - 0.3; x += 0.42) for (let y = 0.2; y < 2.5; y += 0.32) d += rqd(c, x, y, x + 0.38, y + 0.28, Zw - 0.03);
      s += P(d, lit(c, '#c8d0d8', [0, 0, -1], Zw)) + Ln(d, '#6a7480', 0.4, O(0.5));
    }
    // Tür: dicke Stahlscheibe mit Riegeln und Handrad
    const cx = (wl.x0 + wl.x1) / 2, cy = (wl.y0 + wl.y1) / 2, rad = (wl.y1 - wl.y0) / 2;
    const [x, y] = c.p(cx, cy, Zw - 0.05), rr = c.sx(rad, Zw);
    s += C(x, y, rr * 1.12, darken(steel, 0.4)) + C(x, y, rr, c.rgu([[0, lighten(steel, 0.25)], [0.7, steel], [1, darken(steel, 0.3)]], x - c.side * rr * 0.3, y - rr * 0.3, rr * 1.4));
    let bolts = '';
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; bolts += `M${n(x + Math.cos(a) * rr * 0.82)} ${n(y + Math.sin(a) * rr * 0.82)}a${n(rr * 0.05)} ${n(rr * 0.05)} 0 1 0 0.1 0z`; }
    s += Ln(bolts, darken(steel, 0.45), Math.max(1, rr * 0.08), ' stroke-linecap="round"') + C(x, y, rr * 0.36, 'none', ` stroke="${darken(steel, 0.45)}" stroke-width="${n(Math.max(1, rr * 0.05))}"`);
    let spokes = '';
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI + 0.3; spokes += `M${n(x - Math.cos(a) * rr * 0.36)} ${n(y - Math.sin(a) * rr * 0.36)}L${n(x + Math.cos(a) * rr * 0.36)} ${n(y + Math.sin(a) * rr * 0.36)}`; }
    s += Ln(spokes, darken(steel, 0.45), Math.max(1, rr * 0.05)) + C(x, y, rr * 0.08, darken(steel, 0.5));
    return s;
  } });
  // Goldbarren auf einem Rollwagen
  const gz = pl.Z, gx = X0 + r.sign() * 1.6;
  items.push({ z: gz, f: () => {
    c.foot('Rollwagen', gx, 0, gz);
    shadowBox(c, gx - 0.6, gx + 0.6, gz, gz + 0.7, 0.8, 0, 0.3);
    let s = solid(c, gx - 0.6, gx + 0.6, 0.7, 0.75, gz, gz + 0.7, '#5a606a', { snow: false });
    for (const dx of [-0.55, 0.55]) s += rq(c, gx + dx - 0.02, 0.06, gx + dx + 0.02, 0.7, gz, '#3a3e46');
    const gold = '#d9a93a';
    for (let j = 0; j < 3; j++) for (let i = 0; i < 4 - j; i++) { const x0 = gx - 0.5 + j * 0.13 + i * 0.26; s += solid(c, x0, x0 + 0.22, 0.75 + j * 0.08, 0.83 + j * 0.08, gz + 0.1, gz + 0.35, gold, { top: lighten(gold, 0.25), snow: false }); }
    return s;
  } });
  return { items };
}

/** Plenarsaal: Rednerpult vorn, Sitzreihen im Bogen, Wappen an der Rückwand */
function plenary(c, p, pl, r) {
  const R3 = c.room3, Zw = R3.Zw, X0 = pl.X, items = [];
  items.push({ z: Zw - 0.01, f: () => mark(c, X0, 2.9, Zw - 0.03, 1.5, '#2f5d8a', null) });
  items.push({ z: Zw - 1.0, f: () => lectern(c, p, X0, 0, Zw - 1.0, r.fork('pult')) });
  items.push({ z: Zw - 0.6, f: () => standing(c, X0, Zw - 0.6, r.fork('redner'), { hands: [[-8, 60], [8, 60]], step: 0.5, shadow: false }) });
  const sr = r.fork('reihen');
  for (let i = 0; i < 4; i++) {
    const z = Zw - 2.4 - i * 1.0;
    if (z < 2.2) break;
    const half = Math.min(R3.half - 0.8, 1.6 + i * 1.1);
    items.push({ z, f: ((z, half, rr) => () => {
      let s = '';
      // Pultreihe (Bogen) und Abgeordnete von hinten
      for (let x = -half; x <= half; x += 0.66) { const zz = z + (x / half) ** 2 * 0.6 * (i + 1) * 0.3; c.foot('Stuhl', X0 + x, 0, zz); if (rr() < 0.85) s += seatedBack(c, ...c.p(X0 + x, 0.46, zz), c.sx(rr.range(1.62, 1.84), zz), rr, zz); }
      s += table(c, X0 - half - 0.3, X0 + half + 0.3, z - 0.75, z - 0.4, '#7a5a3e', { panel: true });
      return s;
    })(z, half, sr.fork(`r${i}`)) });
  }
  return { items };
}

const ROOM = (w, h, wall, build, extra = {}) => ({ dims: { w, h, d: 4 }, room: true, center: true, fit: false, frac: 1.68, zMin: 3.5, eye: { wide: 1.75, close: 1.65, low: 1.4, high: 2.7 }, pre: wall, build: (c, p, pl, r) => ({ ...build(c, p, pl, r), people: 0 }), ...extra });
/** Verzeichnis der Innenraum-Motive (Breite der Szene, Leinwandlage relativ zur Mitte) */
export const ROOM_M = {
  'firmen:bilanz': ROOM(8, 4, wallPre(5.6, 1.5, 4.3, 0.6), talk('bilanz')),
  'politik:presse': ROOM(8, 4, wallPre(4.6, 1.7, 4.3, 0), talk('logo', { table: true, cameras: true, speaker: false })),
  'firmen:chefwechsel': ROOM(8, 4, wallPre(5.2, 1.5, 4.3, 0.4), talk('portrait', { cameras: true })),
  'politik:rednerpult': ROOM(7, 4, wallPre(4.2, 1.8, 4.3, 0), talk('logo')),
  'firmen:produkt': ROOM(8, 4, wallPre(5.2, 1.5, 4.3, 0.4), talk('produkt')),
  'boerse:zinsentscheid': ROOM(8, 4, wallPre(4.6, 2.2, 4.3, 0), council('zins', { audience: true })),
  'politik:runde': ROOM(7, 4, wallPre(3.8, 2.2, 4.3, 0), council('logo', { round: true })),
  'politik:plenarsaal': ROOM(9, 4, wallPre(3.0, 2.2, 3.6, 0), plenary),
  'boerse:parkett': ROOM(9, 4, wallPre(7.2, 2.0, 3.9, 0), trading('kurven')),
  'boerse:kerzen': ROOM(9, 4, wallPre(6.0, 1.8, 4.0, 0), trading('kerzen')),
  'technik:chip': ROOM(7, 4, wallPre(4.2, 1.4, 3.9, 0), lab('chip')),
  'technik:labor': ROOM(7, 4, wallPre(4.2, 1.4, 3.9, 0), lab('molekuel')),
  'gesundheit:labor': ROOM(7, 4, wallPre(4.2, 1.4, 3.9, 0), lab('molekuel')),
  'gesundheit:mikroskop': ROOM(7, 4, wallPre(4.2, 1.4, 3.9, 0), lab('molekuel')),
  'gesundheit:kapseln': ROOM(7, 4, wallPre(4.2, 1.4, 3.9, 0), lab('molekuel')),
  'technik:quanten': ROOM(7, 4, wallPre(3.0, 1.4, 3.4, 1.2), lab('chip', { feature: 'quanten' })),
  'boerse:tresor': ROOM(7, 4, wallPre(2.8, 0.3, 3.1, 0), vault),
};
