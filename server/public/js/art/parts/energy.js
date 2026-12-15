// Energie-Kulissen: Solarpark (Modulreihen in Fluchtperspektive mit Rahmen, Zellraster, Himmelsspiegelung und Glanz,
// Wartungsweg, Wechselrichterstation, Zaun, Wiese, Schafe), Dächer mit Solaranlagen, Gittermasten mit Traversen und
// Isolatoren, durchhängende Leitungen in Perspektive, Umspannwerk (Transformatoren, Schaltfelder, Portale).
// Störung: dunkle Stadt und Funken; Ausbau: Mobilkran und Monteure. Alles nach Tageszeit beleuchtet.
import { n, rect, rrect, circ, ell, path, poly, op, box, lin, pattern, once } from '../svg.js';
import { mix, darken, lighten } from '../color.js';
import { softShadow, glow, cone, shadeV, rim } from './light.js';
import { cityscape } from './city.js';
import { truck } from './vehicles.js';
import { windows, wall } from './build.js';

const wet = (c) => c.T.wx === 'rain' || c.T.wx === 'storm';
const lit = (c) => c.T.night || c.T.k === 'dusk';
const sw = (col, w, a = 1) => ` stroke="${col}" stroke-width="${n(w)}"${a < 1 ? op(a) : ''}`;

/** Modulfläche: Verlauf von der Himmelsspiegelung oben zum tiefen Blau unten */
function pvFill(c) {
  return once(c, 'pv', () => {
    const P = c.P, deep = c.T.night ? '#0b1224' : wet(c) ? '#26324a' : '#1b2c52';
    const top = c.T.night ? mix(deep, P.skyB, 0.35) : mix(mix(P.skyB, P.skyA, 0.4), '#3d5f96', wet(c) ? 0.35 : 0.5);
    return lin(c, [[0, top], [0.35, mix(top, '#2a4374', 0.6)], [1, deep]]);
  });
}
/** Glanz der Sonne (oder des Mondes) auf den Modulen: waagerecht ausblendender Lichtfleck */
const glint = (c) => once(c, 'pg', () => lin(c, [[0, '#ffffff', 0], [0.5, c.T.night ? '#dfe7ff' : '#fff8e6', c.T.night ? 0.22 : wet(c) ? 0.18 : 0.42], [1, '#ffffff', 0]], { x2: 1, y2: 0 }));

/** Schaf: wolliger Körper mit Schattenseite, dunkler Kopf, Beine, Schatten */
export function sheep(c, x, yb, s, dir = 1) {
  const P = c.P, wool = c.T.night ? mix('#cfd3dc', P.dk, 0.5) : mix('#efede4', P.lt, 0.15), face = mix('#2b2a2c', P.dk, 0.25);
  const by = yb - s * 0.4, rx = s * 0.5, ry = s * 0.26;
  let d = '';
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * (1 + i / 8) - 0.15, px = x + Math.cos(a) * rx, py = by + Math.sin(a) * ry;
    d += i ? `A${n(s * 0.13)} ${n(s * 0.13)} 0 0 1 ${n(px)} ${n(py)}` : `M${n(px)} ${n(py)}`;
  }
  d += `Q${n(x + rx * 1.05)} ${n(by + ry * 1.1)} ${n(x)} ${n(by + ry * 1.05)}Q${n(x - rx * 1.05)} ${n(by + ry * 1.1)} ${n(x - rx * 0.99)} ${n(by - ry * 0.15)}z`;
  let o = ell(x, yb, rx * 1.1, Math.max(0.6, s * 0.06), softShadow(c));
  o += path(`M${n(x - rx * 0.55)} ${n(by + ry * 0.7)}v${n(s * 0.26)}M${n(x - rx * 0.3)} ${n(by + ry * 0.8)}v${n(s * 0.22)}M${n(x + rx * 0.35)} ${n(by + ry * 0.8)}v${n(s * 0.22)}M${n(x + rx * 0.6)} ${n(by + ry * 0.7)}v${n(s * 0.26)}`, 'none', sw(face, s * 0.07));
  o += path(d, wool) + ell(x - (c.lx ?? 1) * rx * 0.2, by + ry * 0.45, rx * 0.75, ry * 0.45, darken(wool, 0.25), op(0.45));
  o += ell(x + dir * rx * 0.98, by - ry * 0.05, s * 0.12, s * 0.09, face) + ell(x + dir * rx * 0.84, by - ry * 0.4, s * 0.07, s * 0.03, face);
  return o;
}

/** Wechselrichterstation: kleines Betonhaus mit Lüftungsgittern, Tür, Warnschild, nachts Lampe */
function inverter(c, x, yb, w) {
  const P = c.P, h = w * 0.62, col = mix(mix(P.lt, '#d8d6cf', 0.5), P.haze, 0.1);
  let s = ell(x + w / 2 - (c.lx ?? 1) * w * 0.15, yb, w * 0.7, w * 0.07, softShadow(c)) + rect(x, yb - h, w, h, col) + rect(x, yb - h, w, h, shadeV(c)) + rim(c, x, yb - h, w, h);
  s += rect(x - w * 0.04, yb - h - w * 0.06, w * 1.08, w * 0.07, darken(col, 0.3)) + rect(x + w * 0.1, yb - h * 0.75, w * 0.22, h * 0.75, mix(P.dk, '#5d6670', 0.4));
  s += rect(x + w * 0.45, yb - h * 0.8, w * 0.42, h * 0.35, once(c, 'vent', () => pattern(c, 2, 1.2, '<path d="M0 .3h2" stroke="#000" stroke-opacity=".35" stroke-width=".4"/>')));
  s += path(`M${n(x + w * 0.6)} ${n(yb - h * 0.3)}l${n(w * 0.06)} ${n(-w * 0.11)}l${n(w * 0.06)} ${n(w * 0.11)}z`, '#e8c34a');
  if (lit(c)) s += glow(c, x + w * 0.21, yb - h * 0.85, w * 0.5) + circ(x + w * 0.21, yb - h * 0.85, Math.max(0.5, w * 0.03), P.lamp);
  return s;
}

/** Maschendrahtzaun mit Pfosten und Spanndraht zwischen x1 und x2 auf Höhe yb */
export function meshFence(c, x1, x2, yb, h, col) {
  col = col ?? mix(c.P.dk, '#6f7680', 0.4);
  const mesh = once(c, 'msh', () => pattern(c, 2.4, 2.4, `<path d="M0 0l2.4 2.4M2.4 0L0 2.4" stroke="${col}" stroke-width=".25" stroke-opacity=".7"/>`));
  let d = '';
  for (let x = x1; x <= x2 + 0.1; x += h * 1.4) d += `M${n(x)} ${n(yb)}v${n(-h * 1.08)}`;
  return rect(x1, yb - h, x2 - x1, h, mesh) + path(`${d}M${n(x1)} ${n(yb - h)}H${n(x2)}M${n(x1)} ${n(yb - h * 0.08)}H${n(x2)}`, 'none', sw(col, Math.max(0.5, h * 0.06)));
}

/**
 * Solarpark: Reihen in Fluchtperspektive bis zum Bildrand, Wartungsweg zur Mitte, Wechselrichter, Zaun, Wiese, Schafe.
 * Der Boden wird hier selbst gezeichnet (Motiv mit ground: false).
 */
export function solarPark(c, o) {
  const P = c.P, W = c.W, H = c.H, hz = c.hz, top = hz + (H - hz) * 0.06, vx = W * c.r.range(0.3, 0.7), kH = H / 180;
  const grass = mix(P.ground, P.leaf, 0.45), night = c.T.night;
  let s = rect(0, hz, W, H - hz, lin(c, [[0, mix(grass, P.haze, 0.35)], [1, darken(grass, 0.12)]]));
  // gemähte Streifen in der Wiese
  let st = '';
  for (let i = -6; i <= 6; i += 2) st += `M${n(vx + i * W * 0.03)} ${n(hz)}L${n(vx + i * W * 0.3)} ${n(H)}L${n(vx + (i + 1) * W * 0.3)} ${n(H)}L${n(vx + (i + 1) * W * 0.03)} ${n(hz)}z`;
  s += path(st, lighten(grass, 0.08), op(0.35));
  // hinterer Zaun an der Feldgrenze
  s += meshFence(c, 0, W, top, 3 * kH);
  // Wartungsweg: Schotter zum Fluchtpunkt, Fahrspuren
  const pw = W * c.r.range(0.07, 0.1), ex = (y, k) => vx + k * pw * (y - hz) / (H - hz);
  const gravel = mix(mix(P.lt, '#c2b59b', 0.5), P.haze, 0.15);
  s += path(`M${n(ex(top, -1))} ${n(top)}H${n(ex(top, 1))}L${n(ex(H, 1))} ${n(H)}H${n(ex(H, -1))}z`, lin(c, [[0, mix(gravel, P.haze, 0.3)], [1, darken(gravel, 0.08)]]));
  s += path(`M${n(ex(top, -0.5))} ${n(top)}L${n(ex(H, -0.5))} ${n(H)}M${n(ex(top, 0.5))} ${n(top)}L${n(ex(H, 0.5))} ${n(H)}`, 'none', sw(darken(gravel, 0.2), pw * 0.08, 0.5));
  if (wet(c)) s += ell(ex(H, 0.3), H - (H - hz) * 0.15, pw * 0.3, (H - hz) * 0.03, P.skyB, op(0.6));
  // Reihen von hinten nach vorn; die Modulfläche ist zur Kamera gekippt
  const N = c.r.int(7, 9), K = 0.9;
  let seams = '', fine = '', frames = '', posts = '', shade = '', glints = '';
  const gx = c.T.sun || night ? c.sunX : -1e9;
  let panels = '';
  const rowY = (i) => top + (H - top + (H - hz) * 0.1) * Math.pow((i + 1) / N, 1.7);
  for (let i = 0; i < N; i++) {
    const yb = rowY(i), d = yb - hz, ph = (yb - (i ? rowY(i - 1) : top)) * 0.62, yt = yb - ph;
    if (yt > H) break;
    const segs = [[-W * 0.2, ex(yt, -1.25), ex(yb, -1.25)], [ex(yt, 1.25), W * 1.2, W * 1.2]];
    for (const [xa, xb] of segs) {
      const xa2 = xa === -W * 0.2 ? xa : ex(yb, 1.25), xb2 = xb === W * 1.2 ? xb : ex(yb, -1.25);
      panels += `M${n(xa)} ${n(yt)}H${n(xb)}L${n(xb2)} ${n(yb)}H${n(xa2)}z`;
      shade += `M${n(xa)} ${n(yb)}H${n(xb2)}v${n(ph * 0.3)}H${n(xa)}z`;
      frames += `M${n(xa)} ${n(yt)}H${n(xb)}`;
    }
    // Modulfugen zum Fluchtpunkt (Abstand wächst nach vorn), waagerechte Teilung in zwei Modulreihen
    const du = K * (W / 320) * 7, sp = du * d / (H - hz);
    if (sp > 2.2) {
      for (let u = -40; u <= 40; u++) {
        const xt = vx + u * du * (yt - hz) / (H - hz) * 1.0, xbb = vx + u * du * d / (H - hz);
        if (Math.abs(u * du * d / (H - hz)) < pw * 1.25 * d / (H - hz) || xbb < -10 || xbb > W + 10) continue;
        seams += `M${n(xt)} ${n(yt)}L${n(xbb)} ${n(yb)}`;
        if (sp > 9) for (const f of [0.34, 0.67]) fine += `M${n(xt + du * (yt - hz) / (H - hz) * f)} ${n(yt)}L${n(xbb + sp * f)} ${n(yb)}`;
        if (sp > 5 && u % 2 === 0) posts += `M${n(xbb)} ${n(yb)}v${n(ph * 0.4)}`;
      }
      seams += `M-10 ${n(yt + ph * 0.5)}H${n(W + 10)}`;
      if (sp > 9) for (const f of [0.25, 0.75]) fine += `M-10 ${n(yt + ph * f)}H${n(W + 10)}`;
    }
  }
  s += path(shade, P.shc, op(night ? 0.3 : 0.35)) + path(posts, 'none', sw(mix(P.dk, '#7a808a', 0.3), Math.max(0.5, 0.9 * kH)));
  const pid = `§${(c.k++).toString(36)}`;
  c.defs.push(`<clipPath id="${pid}"><path d="${panels}"/></clipPath>`);
  s += path(panels, pvFill(c));
  // Rahmen, Zellraster und Glanz nur auf den Modulen (Ausschnitt)
  const fc = night ? mix(P.dk, '#9aa3b0', 0.3) : mix('#d9dde3', P.lt, 0.3);
  s += `<g clip-path="url(#${pid})">${path(seams, 'none', sw(fc, Math.max(0.35, 0.5 * kH), 0.75))}${fine ? path(fine, 'none', sw('#9fb6dd', 0.3 * kH, 0.35)) : ''}${gx > -1e8 && c.T.wx !== 'fog' ? rect(gx - W * 0.22, top, W * 0.44, H - top, glint(c)) : ''}</g>`;
  s += path(frames, 'none', sw(lighten(fc, 0.3), Math.max(0.4, 0.7 * kH), 0.85));
  // Wechselrichterstation am Weg, Schafe zwischen den Reihen und vorn auf der Wiese
  const iy = top + (H - top) * 0.32, iw = (iy - hz) * 0.55;
  s += inverter(c, ex(iy, c.r.chance(0.5) ? 1.3 : -1.3) - (c.r.chance(0.5) ? 0 : iw), iy, iw);
  if (!wet(c) || c.r.chance(0.4)) {
    const k = c.r.int(2, 5);
    for (let i = 0; i < k; i++) {
      const t = c.r.range(0.35, 1), y = top + (H - top) * t, sz = (y - hz) * 0.32, x = c.r.chance(0.5) ? ex(y, c.r.range(-0.8, 0.8)) : c.r.range(0.05, 0.95) * W;
      s += sheep(c, x, y, sz, c.r.sign());
    }
  }
  // Zaun vorn an einer Seite, angeschnitten
  if (c.r.chance(0.6)) { const side = c.r.chance(0.5); s += meshFence(c, side ? -2 : W * c.r.range(0.6, 0.75), side ? W * c.r.range(0.25, 0.4) : W + 2, H + 1, H * 0.13); }
  return s;
}

/** Dächer mit Solaranlage: Reihenhäuser vorn, Module mit Rahmen und Zellen auf den Dachflächen, Batteriespeicher */
export function solarRoofs(c, o, house) {
  const P = c.P, k = c.r.int(2, 3), hw = o.s * c.r.range(1.05, 1.25), gap = o.s * 0.12, x0 = o.x - (k * hw + (k - 1) * gap) / 2;
  let s = '';
  const cell = once(c, 'pvc', () => pattern(c, 2.2, 3, '<path d="M0 .1h2.2M.1 0v3" stroke="#a9c1e8" stroke-width=".25" stroke-opacity=".45"/>'));
  for (let i = 0; i < k; i++) {
    const x = x0 + i * (hw + gap), wh = o.s * c.r.range(0.42, 0.5), rh = o.s * c.r.range(0.38, 0.48), yE = o.y - wh, ov = hw * 0.06;
    const roofC = c.r.pick([mix('#8a3b2e', P.a1, 0.2), mix('#4d5866', P.dk, 0.2), mix('#9b4a33', P.a2, 0.2)]);
    const L = (yy) => x - ov + (hw * 0.17 + ov) * (yE - yy) / rh, Rr = (yy) => x + hw + ov - (hw * 0.17 + ov) * (yE - yy) / rh;
    const wc = wall(c, c.r.int(0, 7));
    s += rect(x, yE, hw, wh, wc) + rect(x, yE, hw, wh, shadeV(c)) + rim(c, x, yE, hw, wh, 0.35) + windows(c, x + hw * 0.08, yE + wh * 0.12, hw * 0.84, wh * 0.5, { style: 'grid', cols: 4, rows: 1, fw: hw * 0.12, fh: wh * 0.3 }) + rect(x + hw * 0.44, o.y - wh * 0.38, hw * 0.12, wh * 0.38, darken(roofC, 0.25));
    // Walmdach: Dachfläche zur Kamera, Schatten zur Traufe, Schornstein
    const rf = [x - ov, yE, x + hw + ov, yE, Rr(yE - rh), yE - rh, L(yE - rh), yE - rh];
    s += rect(x + hw * 0.72, yE - rh * 1.18, hw * 0.07, rh * 0.5, darken(roofC, 0.3)) + poly(rf, roofC) + poly(rf, once(c, 'rfs', () => lin(c, [[0, '#ffffff', 0.12], [1, '#000000', 0.22]])));
    s += path(`M${n(rf[6])} ${n(yE - rh)}H${n(rf[4])}`, 'none', sw(darken(roofC, 0.35), 0.8)) + rect(x - ov, yE - 0.4, hw + 2 * ov, Math.max(0.8, rh * 0.05), darken(roofC, 0.4));
    // Module im Raster auf der Dachfläche (oben kürzere Reihen)
    const rows = rh > o.s * 0.43 ? 3 : 2, ya = yE - rh * 0.86, yb2 = yE - rh * 0.1;
    let pd = '', fr = '';
    for (let r = 0; r < rows; r++) {
      const y1 = ya + ((yb2 - ya) * r) / rows + 0.35, y2 = ya + ((yb2 - ya) * (r + 1)) / rows - 0.35, m = hw * 0.07;
      const a1 = L(y1) + m, a2 = Rr(y1) - m, b1 = L(y2) + m, b2 = Rr(y2) - m, cols = Math.max(2, Math.round((a2 - a1) / (o.s * 0.15)));
      for (let q = 0; q < cols; q++) {
        const f1 = q / cols, f2 = (q + 1) / cols, g = 0.3;
        pd += `M${n(a1 + (a2 - a1) * f1 + g)} ${n(y1)}H${n(a1 + (a2 - a1) * f2 - g)}L${n(b1 + (b2 - b1) * f2 - g)} ${n(y2)}H${n(b1 + (b2 - b1) * f1 + g)}z`;
        fr += `M${n(a1 + (a2 - a1) * f1 + g)} ${n(y1)}H${n(a1 + (a2 - a1) * f2 - g)}`;
      }
    }
    s += path(pd, pvFill(c)) + path(pd, cell) + path(pd, 'none', sw(mix('#d9dde3', P.lt, 0.2), 0.35, 0.8)) + path(fr, 'none', sw('#ffffff', 0.5, c.T.night ? 0.15 : 0.5));
    if (c.T.sun && !c.T.wx && c.T.k !== 'overcast') s += path(pd, glint(c), op(0.8));
  }
  // Batteriespeicher und Wallbox am Haus
  const bx = x0 + k * hw + (k - 1) * gap + o.s * 0.08;
  s += rrect(bx, o.y - o.s * 0.3, o.s * 0.16, o.s * 0.3, 1, mix(P.lt, '#e9ecef', 0.5)) + rect(bx + o.s * 0.04, o.y - o.s * 0.24, o.s * 0.08, o.s * 0.03, lit(c) ? '#7fe0a0' : '#2e7d4f');
  return s;
}

/**
 * Gittermast (Donaumast): verjüngte Eckstiele mit Ausfachung, zwei Traversen mit Fachwerk, Isolatorketten, Erdseilspitze.
 * lvl 2: ausgearbeitet, 1: vereinfacht, 0: Silhouette. Gibt { s, pts } zurück (Aufhängepunkte der Leiterseile).
 */
export function lattice(c, x, yb, h, col, lvl = 2) {
  const bw = h * 0.13, ww = h * 0.035, yw = yb - h * 0.58, yt = yb - h, tw = h * 0.016, y9 = yb - h * 0.9;
  const half = (y) => (y > yw ? bw + ((ww - bw) * (yb - y)) / (yb - yw) : ww + ((tw - ww) * (yw - y)) / (yw - y9));
  let d = `M${n(x - bw)} ${n(yb)}L${n(x - ww)} ${n(yw)}L${n(x - tw)} ${n(y9)}L${n(x)} ${n(yt)}L${n(x + tw)} ${n(y9)}L${n(x + ww)} ${n(yw)}L${n(x + bw)} ${n(yb)}`;
  const seg = lvl === 2 ? 7 : lvl === 1 ? 4 : 0;
  if (seg) {
    let za = '', zb = '';
    for (let i = 0; i <= seg; i++) {
      const y = yb - ((yb - y9) * i) / seg, hw2 = half(y), sgn = i % 2 ? 1 : -1;
      za += `${i ? 'L' : 'M'}${n(x + sgn * hw2)} ${n(y)}`;
      if (lvl === 2) zb += `${i ? 'L' : 'M'}${n(x - sgn * hw2)} ${n(y)}`;
    }
    d += za + zb;
  }
  const T = [[yb - h * 0.62, h * 0.34], [yb - h * 0.8, h * 0.24]], il = h * 0.075, pts = [];
  let ins = '', disc = '';
  for (const [ty, sp] of T) {
    d += `M${n(x - sp)} ${n(ty)}H${n(x + sp)}M${n(x - sp)} ${n(ty)}L${n(x - half(ty))} ${n(ty + h * 0.05)}M${n(x + sp)} ${n(ty)}L${n(x + half(ty))} ${n(ty + h * 0.05)}`;
    if (lvl === 2) { let z = ''; for (let i = 0; i <= 6; i++) { const f = i / 6, xx = half(ty) + (sp - half(ty)) * f; z += `${i ? 'L' : 'M'}${n(x - xx)} ${n(ty + (i % 2 ? 0 : h * 0.05 * (1 - f)))}`; } d += z; z = ''; for (let i = 0; i <= 6; i++) { const f = i / 6, xx = half(ty) + (sp - half(ty)) * f; z += `${i ? 'L' : 'M'}${n(x + xx)} ${n(ty + (i % 2 ? 0 : h * 0.05 * (1 - f)))}`; } d += z; }
    for (const sx of [-1, 1]) {
      const ax = x + sx * sp * 0.92;
      ins += `M${n(ax)} ${n(ty)}v${n(il)}`;
      if (lvl >= 1) for (let j = 1; j < 5; j++) disc += `M${n(ax - il * 0.16)} ${n(ty + (il * j) / 5)}h${n(il * 0.32)}`;
      pts.push([ax, ty + il]);
    }
  }
  pts.push([x, yt]);
  const lw = Math.max(0.35, h * (lvl === 2 ? 0.006 : 0.008));
  let s = path(d, 'none', sw(col, lw) + ' stroke-linejoin="round"');
  if (lvl === 2) s += path(`M${n(x + (c.lx ?? 1) * bw)} ${n(yb)}L${n(x + (c.lx ?? 1) * ww)} ${n(yw)}L${n(x + (c.lx ?? 1) * tw)} ${n(y9)}`, 'none', sw(c.P.hl, lw * 0.8, c.T.night ? 0.15 : 0.5));
  const ic = mix('#8fa7a0', c.P.haze, lvl === 2 ? 0.1 : 0.4);
  s += path(ins, 'none', sw(ic, Math.max(0.35, h * 0.008))) + (disc ? path(disc, 'none', sw(ic, Math.max(0.3, h * 0.006))) : '');
  return { s, pts };
}

/** Monteur mit Helm und Warnweste (klein, für Masten und Baustellen) */
function worker(c, x, yb, h) {
  return path(`M${n(x - h * 0.12)} ${n(yb)}l${n(h * 0.03)} ${n(-h * 0.42)}h${n(h * 0.18)}l${n(h * 0.03)} ${n(h * 0.42)}z`, mix('#2c3442', c.P.dk, 0.3))
    + rect(x - h * 0.15, yb - h * 0.78, h * 0.3, h * 0.38, '#f08a24') + rect(x - h * 0.15, yb - h * 0.6, h * 0.3, h * 0.05, '#fff6c8', op(0.8))
    + circ(x, yb - h * 0.87, h * 0.1, '#e8b48f') + path(`M${n(x - h * 0.13)} ${n(yb - h * 0.88)}a${n(h * 0.13)} ${n(h * 0.12)} 0 0 1 ${n(h * 0.26)} 0z`, '#f2c94c');
}
/** Funkenschlag an einem Isolator */
function sparks(c, x, y, r) {
  let d = '';
  for (let i = 0; i < 6; i++) { const a = c.r() * Math.PI * 2, l = r * c.r.range(0.5, 1); d += `M${n(x)} ${n(y)}l${n(Math.cos(a) * l * 0.5)} ${n(Math.sin(a) * l * 0.5)}l${n(Math.cos(a + 0.6) * l * 0.25)} ${n(Math.sin(a + 0.6) * l * 0.25)}l${n(Math.cos(a) * l * 0.4)} ${n(Math.sin(a) * l * 0.4)}`; }
  return circ(x, y, r * 2.2, once(c, 'spk', () => lin(c, [[0, '#fff3b0', 0.5], [1, '#ffd27a', 0.1]])), op(0.5)) + glow(c, x, y, r * 2.5) + path(d, 'none', sw('#fff7d0', Math.max(0.5, r * 0.08)) + ' stroke-linecap="round"') + circ(x, y, r * 0.25, '#ffffff');
}

/**
 * Hochspannungstrasse: Masten in Fluchtperspektive, Leiterseile als durchhängende Kurven, Schneise durch die Landschaft.
 * Bei Störung (c.blackout) dunkle Stadt am Horizont, gerissenes Seil und Funken; bei Ausbau Mobilkran und Monteure.
 */
export function powerLine(c, o) {
  const P = c.P, W = c.W, H = c.H, hz = c.hz, left = o.x < W / 2;
  const xN = left ? W * c.r.range(0.14, 0.3) : W * c.r.range(0.7, 0.86), vx = left ? W * c.r.range(0.62, 0.9) : W * c.r.range(0.1, 0.38);
  const yb0 = hz + (H - hz) * c.r.range(0.72, 0.85), h0 = yb0 * c.r.range(0.8, 0.9), col = mix(P.dk, '#4a5260', 0.35);
  const at = (z) => [vx + (xN - vx) / z, hz + (yb0 - hz) / z, h0 / z];
  let s = '';
  if (c.blackout) s += cityscape(c, 'skyline', { layers: ['far', 'mid'], hs: 0.75, tv: 'far', yb: hz + 0.5 });
  // Schneise: gemähter Streifen unter der Leitung bis zum Horizont
  const zH = (yb0 - hz) / (H - hz), [xH] = at(zH), wH = h0 * 0.42 / zH;
  s += path(`M${n(vx - 0.5)} ${n(hz)}h1L${n(xH + wH)} ${n(H)}H${n(xH - wH)}z`, mix(P.ground, P.lt, 0.25), op(0.35));
  s += path(`M${n(vx)} ${n(hz)}L${n(xH - wH * 0.2)} ${n(H)}M${n(vx)} ${n(hz)}L${n(xH + wH * 0.2)} ${n(H)}`, 'none', sw(mix(P.ground, '#8a7455', 0.5), Math.max(0.5, wH * 0.05), 0.4));
  const Z = [0.55, 1, 2.1, 3.3, 4.6, 6, 7.5, 9.2];
  const masts = Z.map((z, i) => { const [x, yb, h] = at(z); return { ...lattice(c, x, yb, h, mix(i ? col : darken(col, 0.2), P.haze, Math.max(0, Math.min(0.75, (z - 1) * 0.12))), i < 2 ? 2 : i < 4 ? 1 : 0), h, x, yb }; });
  // Leiterseile: von hinten nach vorn, Durchhang wächst mit dem Abstand
  let wires = '', earth = '';
  for (let i = masts.length - 1; i > 0; i--) {
    const A = masts[i], B = masts[i - 1];
    for (let j = 0; j < A.pts.length; j++) {
      if (c.blackout && i === 1 && j === 0) continue;
      const [ax, ay] = A.pts[j], [bx, by] = B.pts[j], sag = Math.abs(bx - ax) * 0.06 + (A.h + B.h) * 0.07;
      const dd = `M${n(ax)} ${n(ay)}Q${n((ax + bx) / 2)} ${n((ay + by) / 2 + sag)} ${n(bx)} ${n(by)}`;
      if (j === A.pts.length - 1) earth += dd; else wires += dd;
    }
  }
  for (let i = masts.length - 1; i > 1; i--) s += masts[i].s;
  const ww = Math.max(0.4, (H / 180) * 0.55);
  s += path(wires, 'none', sw(mix(P.dk, '#2a2f38', 0.3), ww, 0.9)) + path(earth, 'none', sw(mix(P.dk, '#2a2f38', 0.3), ww * 0.7, 0.7));
  if (!c.T.night) s += path(wires, 'none', sw(P.hl, ww * 0.4, 0.25));
  s += masts[1].s + masts[0].s;
  const M1 = masts[1];
  if (c.blackout) {
    // gerissenes Seil hängt bis zum Boden, Funken am Isolator
    const [px, py] = M1.pts[0];
    s += path(`M${n(px)} ${n(py)}q${n((left ? -1 : 1) * M1.h * 0.1)} ${n(M1.h * 0.3)} ${n((left ? -1 : 1) * M1.h * 0.05)} ${n(M1.yb - py)}`, 'none', sw(mix(P.dk, '#2a2f38', 0.3), ww)) + sparks(c, px, py, M1.h * 0.06);
  } else if (c.mood > 0.3) {
    // Ausbau: Mobilkran hebt ein Traversenteil, Monteure am Mast
    const dir = left ? 1 : -1, tx = M1.x + dir * M1.h * 0.55, ty = M1.yb + (H - M1.yb) * 0.15, bl = M1.h * 1.05;
    s += truck(c, tx, ty, M1.h * 0.42, '#e0a83a', -dir, false) + rect(tx - M1.h * 0.12, ty - M1.h * 0.17, M1.h * 0.24, M1.h * 0.05, mix('#e0a83a', P.dk, 0.2));
    const ex = tx - dir * bl * 0.42, ey = ty - bl * 0.9;
    s += path(`M${n(tx)} ${n(ty - M1.h * 0.16)}L${n(ex)} ${n(ey)}`, 'none', sw('#e0a83a', Math.max(1, M1.h * 0.025))) + path(`M${n(ex)} ${n(ey)}V${n(ey + M1.h * 0.25)}`, 'none', sw(P.dk, 0.5));
    s += path(`M${n(ex - M1.h * 0.12)} ${n(ey + M1.h * 0.25)}h${n(M1.h * 0.24)}l${n(-M1.h * 0.04)} ${n(M1.h * 0.04)}h${n(-M1.h * 0.16)}z`, 'none', sw(col, Math.max(0.4, M1.h * 0.008)));
    for (const [f, dx] of [[0.62, -0.06], [0.8, 0.07]]) s += worker(c, M1.x + dx * M1.h, M1.yb - M1.h * f, M1.h * 0.06);
    s += worker(c, tx + dir * M1.h * 0.3, ty + 1, M1.h * 0.11);
  }
  if ((lit(c) || c.T.wx) && !c.blackout) s += circ(M1.x, M1.yb - M1.h, Math.max(0.5, M1.h * 0.008), '#ff4a3a');
  return s;
}

/** Porzellan-Isolator (Durchführung, Stützer): Kern mit Schirmen */
function bushing(c, x, yb, h, w, col) {
  let d = '';
  for (let i = 1; i < 7; i++) d += `M${n(x - w)} ${n(yb - (h * i) / 7)}h${n(2 * w)}`;
  return rect(x - w * 0.45, yb - h, w * 0.9, h, col) + path(d, 'none', sw(darken(col, 0.15), Math.max(0.4, h * 0.05))) + rect(x - w * 0.3, yb - h - w * 0.5, w * 0.6, w * 0.5, mix('#9aa1aa', c.P.dk, 0.2));
}
/** Gitterportal eines Schaltfelds: zwei Stützen, Riegel mit Fachwerk */
function gantry(c, x1, x2, yb, h, col) {
  const w = h * 0.05;
  let d = `M${n(x1 - w)} ${n(yb)}V${n(yb - h)}M${n(x1 + w)} ${n(yb)}V${n(yb - h)}M${n(x2 - w)} ${n(yb)}V${n(yb - h)}M${n(x2 + w)} ${n(yb)}V${n(yb - h)}M${n(x1 - w)} ${n(yb - h)}H${n(x2 + w)}M${n(x1)} ${n(yb - h + w * 2)}H${n(x2)}`;
  for (const xx of [x1, x2]) { d += `M${n(xx - w)} ${n(yb)}`; for (let i = 1; i <= 6; i++) d += `L${n(xx + (i % 2 ? w : -w))} ${n(yb - (h * i) / 6)}`; }
  d += `M${n(x1)} ${n(yb - h)}`;
  for (let i = 1; i <= 8; i++) d += `L${n(x1 + ((x2 - x1) * i) / 8)} ${n(yb - h + (i % 2 ? w * 2 : 0))}`;
  return path(d, 'none', sw(col, Math.max(0.4, h * 0.012)));
}

/** Umspannwerk: Schotterfläche, Schaltfelder mit Portalen und Sammelschienen, Transformatoren mit Kühlrippen und
 * Durchführungen, Brandschutzwand, Betriebsgebäude, ankommende Leitung, Zaun mit Warnschild */
export function substation(c, o, building) {
  const P = c.P, W = c.W, H = c.H, s0 = o.s, night = c.T.night, kH = H / 180;
  const col = mix(P.dk, '#5d6570', 0.35), steel = mix('#aab1ba', P.haze, 0.2), porc = mix('#8b6a52', P.a2, 0.2);
  const yBack = c.hz + (o.y - c.hz) * 0.18;
  let s = path(`M0 ${n(yBack)}H${n(W)}V${n(H)}H0z`, lin(c, [[0, mix(mix('#b4ae9f', P.mid, 0.3), P.haze, 0.3)], [1, mix('#9a9486', P.mid, 0.3)]]));
  s += path(`M0 ${n(yBack)}H${n(W)}V${n(H)}H0z`, once(c, 'grv', () => pattern(c, 5, 4, '<path d="M1 1h.6v.5H1zM3.4 2.6h.5v.5h-.5zM2.2 .4h.4v.4h-.4z" fill="#000" fill-opacity=".18"/><path d="M4 .8h.5v.4H4zM.6 3h.5v.4H.6z" fill="#fff" fill-opacity=".2"/>')));
  if (wet(c)) s += path(`M0 ${n(yBack)}H${n(W)}V${n(H)}H0z`, lin(c, [[0, P.skyB, 0.3], [1, P.skyB, 0.08]]));
  // Betriebsgebäude und ankommende Leitung hinten
  const bx = o.x < W / 2 ? W * c.r.range(0.68, 0.8) : W * c.r.range(0.08, 0.2);
  s += building(c, bx, yBack + s0 * 0.05, s0 * 0.9, s0 * 0.32);
  const pm = lattice(c, o.x < W / 2 ? W * 0.12 : W * 0.88, yBack + 1, s0 * 1.25, mix(col, P.haze, 0.3), 1);
  s += pm.s;
  // Schaltfelder: Portale, Sammelschienen, Stützer und Leistungsschalter
  const gy = c.hz + (o.y - c.hz) * 0.5, gh = s0 * 0.85, nb = c.r.int(3, 4), gw = s0 * 0.85, gx0 = o.x - (nb * gw) / 2;
  let bus = '', wire = '';
  for (let i = 0; i < nb; i++) {
    const x1 = gx0 + i * gw, x2 = x1 + gw;
    s += gantry(c, x1, x2, gy, gh, col);
    for (const f of [0.3, 0.5, 0.7]) { const xx = x1 + gw * f; s += bushing(c, xx, gy, s0 * 0.3, s0 * 0.035, porc); wire += `M${n(xx)} ${n(gy - s0 * 0.33)}L${n(xx)} ${n(gy - gh * 0.6)}M${n(xx)} ${n(gy - gh * 0.62)}Q${n(xx + gw * 0.05)} ${n(gy - gh * 0.8)} ${n(xx)} ${n(gy - gh)}`; }
  }
  bus += `M${n(gx0)} ${n(gy - gh * 0.6)}H${n(gx0 + nb * gw)}M${n(gx0)} ${n(gy - gh * 0.66)}H${n(gx0 + nb * gw)}`;
  for (const [px, py] of pm.pts.slice(0, 4)) wire += `M${n(px)} ${n(py)}Q${n((px + gx0) / 2)} ${n((py + gy - gh) / 2 + s0 * 0.12)} ${n(px < o.x ? gx0 : gx0 + nb * gw)} ${n(gy - gh)}`;
  s += path(bus, 'none', sw(steel, Math.max(0.8, s0 * 0.02))) + path(wire, 'none', sw(mix(P.dk, '#3a404a', 0.3), Math.max(0.35, 0.45 * kH), 0.85));
  // Transformatoren vorn: Kessel, Kühlrippen beidseitig, Ausdehnungsgefäß, drei Durchführungen, Brandschutzwand
  const ty = o.y, tw = s0 * 0.62, th = s0 * 0.4, tk = mix(mix('#7d8b7a', P.mid, 0.25), P.haze, 0.05);
  const fins = once(c, 'fin', () => pattern(c, 1.6, 4, '<path d="M.3 0v4" stroke="#000" stroke-opacity=".3" stroke-width=".5"/><path d="M1 0v4" stroke="#fff" stroke-opacity=".18" stroke-width=".3"/>'));
  for (const dx of [-0.75, 0.75]) {
    const x = o.x + dx * s0 - tw / 2;
    s += ell(x + tw / 2 - c.lx * tw * 0.2, ty, tw * 0.8, s0 * 0.05, softShadow(c)) + rect(x - tw * 0.18, ty - th * 0.85, tw * 0.16, th * 0.8, tk) + rect(x - tw * 0.18, ty - th * 0.85, tw * 0.16, th * 0.8, fins) + rect(x + tw * 1.02, ty - th * 0.85, tw * 0.16, th * 0.8, tk) + rect(x + tw * 1.02, ty - th * 0.85, tw * 0.16, th * 0.8, fins);
    s += rect(x, ty - th, tw, th, tk) + rect(x, ty - th, tw, th, shadeV(c)) + rim(c, x, ty - th, tw, th) + rect(x - tw * 0.05, ty - th * 0.08, tw * 1.1, th * 0.08, darken(tk, 0.3));
    s += rrect(x + tw * 0.05, ty - th * 1.32, tw * 0.5, th * 0.2, th * 0.1, lin(c, [[0, lighten(tk, 0.2)], [1, darken(tk, 0.2)]])) + rect(x + tw * 0.6, ty - th * 1.12, tw * 0.06, th * 0.12, darken(tk, 0.3));
    for (let i = 0; i < 3; i++) { const bxx = x + tw * (0.25 + i * 0.25); s += bushing(c, bxx, ty - th, s0 * 0.32, s0 * 0.03, porc); wire += ''; s += path(`M${n(bxx)} ${n(ty - th - s0 * 0.34)}Q${n(bxx)} ${n(gy - gh * 0.3)} ${n(gx0 + gw * (0.3 + i * 0.2) + (dx > 0 ? gw * (nb - 1) : 0))} ${n(gy - gh * 0.6)}`, 'none', sw(mix(P.dk, '#3a404a', 0.3), Math.max(0.35, 0.45 * kH), 0.8)); }
    s += rect(x + tw * 0.38, ty - th * 0.6, tw * 0.24, th * 0.22, '#f2efe6') + path(`M${n(x + tw * 0.5)} ${n(ty - th * 0.58)}l${n(-tw * 0.04)} ${n(th * 0.1)}h${n(tw * 0.05)}l${n(-tw * 0.03)} ${n(th * 0.08)}`, 'none', sw('#d2483f', Math.max(0.4, s0 * 0.01)));
  }
  const fw = s0 * 0.06, fh = s0 * 0.55, fcol = mix(mix(P.lt, '#c3c6ca', 0.5), P.haze, 0.1);
  s += rect(o.x - fw / 2, ty - fh, fw, fh, fcol) + rect(o.x - fw / 2, ty - fh, fw, fh, shadeV(c)) + rim(c, o.x - fw / 2, ty - fh, fw, fh);
  // Störung: Funken an einer Durchführung; nachts Flutlicht (sonst nichts beleuchtet)
  if (c.blackout) s += sparks(c, o.x + (c.r.chance(0.5) ? -0.75 : 0.75) * s0 - tw * 0.25 + tw * 0.25 * c.r.int(1, 3), ty - th - s0 * 0.34, s0 * 0.1);
  else if (night || c.T.k === 'dusk') for (const fx of [gx0 - s0 * 0.1, gx0 + nb * gw + s0 * 0.1]) s += rect(fx - 0.5, gy - gh * 1.15, 1, gh * 1.15, col) + cone(c, fx, gy - gh * 1.15, H - 2, s0 * 0.5) + circ(fx, gy - gh * 1.15, 1.2, P.lamp);
  // Zaun vorn mit Stacheldraht und Warnschild
  const fy = H - (H - o.y) * 0.25, fhh = s0 * 0.28;
  s += meshFence(c, -2, W + 2, fy, fhh) + path(`M-2 ${n(fy - fhh * 1.12)}H${n(W + 2)}`, 'none', sw(col, 0.4) + ` stroke-dasharray="1 1.4"`);
  const wx = o.x + s0 * c.r.range(-1.4, 1.4), ws = s0 * 0.16;
  s += path(`M${n(wx)} ${n(fy - fhh * 0.85)}l${n(ws * 0.55)} ${n(ws)}h${n(-ws * 1.1)}z`, '#f2c94c') + path(`M${n(wx + ws * 0.05)} ${n(fy - fhh * 0.85 + ws * 0.3)}l${n(-ws * 0.12)} ${n(ws * 0.32)}h${n(ws * 0.14)}l${n(-ws * 0.1)} ${n(ws * 0.3)}`, 'none', sw('#1d2433', Math.max(0.4, ws * 0.08)));
  return s;
}
