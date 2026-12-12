// Gebäude-Baukasten: Fenster (fünf Muster), Hochhaus, Haus, Halle, Schornstein, Säulenfassade, Kuppel, Tanks, Silos,
// Fahnen in erfundenen Farben, Schilder. Alle Teile nehmen Maße, Farben und Muster als Parameter.
import { n, rect, rrect, circ, ell, poly, path, line, g, op, box, lin } from '../svg.js';
import { mix, darken, lighten } from '../color.js';

/** Fensterfläche; style: grid | band | strip | glass | arch | none */
export function windows(c, x, y, w, h, o = {}) {
  const style = o.style ?? 'grid';
  if (style === 'none' || w < 4 || h < 4) return '';
  const win = o.col ?? c.P.win, dark = o.dark ?? c.P.winOff, litP = c.T.night ? (o.lit ?? 0.55) : 0;
  const fw = o.fw ?? Math.max(2.2, Math.min(5, w / 6)), fh = o.fh ?? fw * 1.3;
  const cols = o.cols ?? Math.max(1, Math.floor(w / (fw * 1.9))), rows = o.rows ?? Math.max(1, Math.floor(h / (fh * 1.7)));
  if (style === 'glass') {
    const f = lin(c, [[0, lighten(win, 0.25)], [1, darken(win, 0.2)]], { x2: 1, y2: 1 });
    let d = '';
    for (let i = 1; i < cols; i++) d += `M${n(x + (w * i) / cols)} ${n(y)}v${n(h)}`;
    for (let j = 1; j < rows; j++) d += `M${n(x)} ${n(y + (h * j) / rows)}h${n(w)}`;
    return rect(x, y, w, h, f) + path(d, 'none', ` stroke="${o.frame ?? darken(win, 0.35)}" stroke-width="0.5"`) + (c.T.night ? rect(x, y + h * 0.3, w, h * 0.4, c.P.glow, op(0.25)) : '');
  }
  let on = '', off = '';
  const gx = (w - cols * fw) / (cols + 1), gy = (h - rows * fh) / (rows + 1);
  const add = (s) => { if (c.r() < litP) on += s; else off += s; };
  if (style === 'band') for (let j = 0; j < rows; j++) add(box(x + gx, y + gy + j * (fh + gy), w - 2 * gx, fh));
  else if (style === 'strip') for (let i = 0; i < cols; i++) add(box(x + gx + i * (fw + gx), y + gy, fw, h - 2 * gy));
  else {
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const wx = x + gx + i * (fw + gx), wy = y + gy + j * (fh + gy);
      add(style === 'arch' ? `M${n(wx)} ${n(wy + fh)}v${n(-fh * 0.6)}a${n(fw / 2)} ${n(fw / 2)} 0 0 1 ${n(fw)} 0v${n(fh * 0.6)}z` : box(wx, wy, fw, fh));
    }
  }
  return (off ? path(off, c.T.night ? dark : win) : '') + (on ? path(on, c.P.lamp) : '');
}

/** Fassadenfarbe aus der Palette (deterministisch nach i) */
export function wall(c, i) {
  const P = c.P, list = [P.lt, mix(P.lt, P.a2, 0.35), mix(P.mid, P.lt, 0.45), mix(P.a3, P.lt, 0.55), mix(P.lt, P.far, 0.5), mix(P.a1, P.lt, 0.6), mix(P.dk, P.lt, 0.7), mix(P.mid, P.dk, 0.15)];
  return list[((i % list.length) + list.length) % list.length];
}

/**
 * Hochhaus mit Seitenwand (Licht von c.lx), Dachform und Fenstermuster.
 * o: { col, roof: flat|step|spire|antenna|crown|slant|dome, win: Fenstermuster, side: Tiefe }
 */
export function tower(c, x, yb, w, h, o = {}) {
  const col = o.col ?? wall(c, c.r.int(0, 7)), side = o.side ?? w * 0.18, y = yb - h;
  let s = c.lx < 0 ? poly([x + w, y, x + w + side, y + side * 0.4, x + w + side, yb, x + w, yb], darken(col, 0.28))
    : poly([x - side, y + side * 0.4, x, y, x, yb, x - side, yb], darken(col, 0.28));
  s += rect(x, y, w, h, col);
  s += windows(c, x + w * 0.08, y + h * 0.06, w * 0.84, h * 0.86, { style: o.win ?? c.r.pick(['grid', 'band', 'strip', 'glass']), ...(o.wo ?? {}) });
  const roof = o.roof ?? 'flat', rc = darken(col, 0.15);
  if (roof === 'step') s += rect(x + w * 0.15, y - h * 0.08, w * 0.7, h * 0.08, col) + rect(x + w * 0.3, y - h * 0.14, w * 0.4, h * 0.06, rc);
  else if (roof === 'spire') s += poly([x + w * 0.3, y, x + w * 0.5, y - h * 0.25, x + w * 0.7, y], rc);
  else if (roof === 'antenna') s += rect(x + w * 0.45, y - h * 0.22, Math.max(0.8, w * 0.06), h * 0.22, c.P.dk) + circ(x + w * 0.48, y - h * 0.22, 1.2, c.P.a1);
  else if (roof === 'crown') s += path(`M${n(x)} ${n(y)}l${n(w * 0.15)} ${n(-h * 0.06)}l${n(w * 0.2)} ${n(h * 0.03)}l${n(w * 0.3)} ${n(-h * 0.05)}l${n(w * 0.35)} ${n(h * 0.08)}z`, rc);
  else if (roof === 'slant') s += poly([x, y, x + w, y - h * 0.12, x + w, y], rc);
  else if (roof === 'dome') s += path(`M${n(x + w * 0.1)} ${n(y)}a${n(w * 0.4)} ${n(w * 0.32)} 0 0 1 ${n(w * 0.8)} 0z`, mix(c.P.a3, col, 0.3));
  else s += rect(x - 0.5, y - 1.2, w + 1, 1.2, rc);
  return s;
}

/** Wohnhaus mit Satteldach, Tür, Fenstern, ggf. Schornstein */
export function house(c, x, yb, w, h, o = {}) {
  const col = o.col ?? wall(c, c.r.int(0, 7)), roofC = o.roof ?? c.r.pick([c.P.a1, darken(c.P.a1, 0.2), c.P.a3, darken(c.P.mid, 0.3), mix(c.P.a2, c.P.dk, 0.3)]);
  const rh = o.rh ?? h * c.r.range(0.35, 0.6), y = yb - h;
  let s = rect(x, y, w, h, col);
  if (o.flat) s += rect(x - 1, y - 2, w + 2, 2, roofC);
  else s += poly([x - w * 0.06, y, x + w / 2, y - rh, x + w * 1.06, y], roofC);
  if (!o.flat && c.r.chance(0.5)) s += rect(x + w * 0.7, y - rh * 0.8, w * 0.1, rh * 0.5, darken(col, 0.3));
  s += windows(c, x + w * 0.08, y + h * 0.1, w * 0.84, h * 0.5, { style: c.r.pick(['grid', 'arch']), cols: Math.max(1, Math.round(w / 9)), rows: Math.max(1, Math.round(h / 14)) });
  s += rect(x + w * 0.42, yb - h * 0.32, w * 0.16, h * 0.32, darken(roofC, 0.25));
  return s;
}

/** Werkhalle: shed (Sägezahn) | barrel (Tonnendach) | box */
export function hall(c, x, yb, w, h, o = {}) {
  const col = o.col ?? wall(c, c.r.int(0, 7)), k = o.k ?? c.r.pick(['shed', 'barrel', 'box']), y = yb - h, rc = darken(col, 0.22);
  let s = rect(x, y, w, h, col);
  if (k === 'shed') {
    const teeth = Math.max(2, Math.round(w / 14)), tw = w / teeth;
    const a = [x, y];
    for (let i = 0; i < teeth; i++) a.push(x + i * tw, y - h * 0.22, x + (i + 1) * tw, y);
    s += poly([...a, x + w, y], rc);
    s += path(Array.from({ length: teeth }, (_, i) => box(x + i * tw + 0.5, y - h * 0.2, 1.5, h * 0.18)).join(''), c.P.win, op(0.8));
  } else if (k === 'barrel') s += path(`M${n(x)} ${n(y)}q${n(w / 2)} ${n(-h * 0.45)} ${n(w)} 0z`, rc);
  else s += rect(x, y - 2, w, 2, rc);
  s += windows(c, x + w * 0.05, y + h * 0.15, w * 0.9, h * 0.3, { style: 'band', rows: 1 });
  const doors = Math.max(1, Math.round(w / 30));
  for (let i = 0; i < doors; i++) s += rect(x + w * (i + 0.5) / doors - w * 0.06, yb - h * 0.45, w * 0.12, h * 0.45, darken(col, 0.4));
  return s;
}

/** Schornstein mit Ringen und Rauchfahne */
export function chimney(c, x, yb, w, h, smoke = true) {
  const col = mix(c.P.lt, c.P.mid, 0.4);
  let s = poly([x, yb, x + w * 0.15, yb - h, x + w * 0.85, yb - h, x + w, yb], col);
  s += rect(x + w * 0.1, yb - h * 0.85, w * 0.8, h * 0.06, c.P.a1) + rect(x + w * 0.13, yb - h * 0.7, w * 0.74, h * 0.05, c.P.a1);
  if (smoke) s += puff(c, x + w / 2, yb - h, w * 1.2);
  return s;
}
/** Rauch- oder Dampfwolke, nach Wind verschoben */
export function puff(c, x, y, r, col) {
  let s = '';
  for (let i = 0; i < 4; i++) s += circ(x + c.wind * i * r * 0.9, y - i * r * 0.7, r * (0.7 + i * 0.35), col ?? c.P.smoke, op(0.75 - i * 0.15));
  return s;
}

/** Säulenfassade mit Giebel und Treppe (Bank, Parlament, Museum) */
export function columns(c, x, yb, w, h, o = {}) {
  const col = o.col ?? mix(c.P.lt, c.P.far, 0.25), num = o.cols ?? Math.max(4, Math.round(w / 14)), y = yb - h, sh = darken(col, 0.18);
  let s = rect(x - w * 0.04, yb - h * 0.08, w * 1.08, h * 0.08, sh) + rect(x - w * 0.02, yb - h * 0.14, w * 1.04, h * 0.06, col);
  s += rect(x, y + h * 0.18, w, h * 0.68, darken(col, 0.35));
  const cw = (w / num) * 0.45;
  for (let i = 0; i < num; i++) {
    const cx = x + (w / num) * (i + 0.5) - cw / 2;
    s += rect(cx, y + h * 0.2, cw, h * 0.66, col) + rect(cx + cw * 0.65, y + h * 0.2, cw * 0.35, h * 0.66, sh) + rect(cx - cw * 0.15, y + h * 0.17, cw * 1.3, h * 0.04, col);
  }
  s += rect(x - w * 0.03, y + h * 0.1, w * 1.06, h * 0.08, col);
  if (o.pediment !== false) s += poly([x - w * 0.04, y + h * 0.1, x + w / 2, y - h * 0.12, x + w * 1.04, y + h * 0.1], col) + poly([x + w * 0.12, y + h * 0.07, x + w / 2, y - h * 0.06, x + w * 0.88, y + h * 0.07], sh);
  return s;
}

/** Kuppel mit Laterne */
export function dome(c, cx, y, r, col) {
  const f = lin(c, [[0, lighten(col, 0.25)], [1, darken(col, 0.2)]], { x2: 1, y2: 0 });
  return rect(cx - r * 0.85, y - r * 0.25, r * 1.7, r * 0.25, mix(c.P.lt, c.P.far, 0.3)) + path(`M${n(cx - r)} ${n(y - r * 0.25)}a${n(r)} ${n(r * 0.95)} 0 0 1 ${n(2 * r)} 0z`, f)
    + rect(cx - r * 0.12, y - r * 1.45, r * 0.24, r * 0.3, col) + circ(cx, y - r * 1.5, r * 0.08, c.P.a2);
}

/** stehender Zylindertank mit Treppe */
export function tank(c, x, yb, w, h, col) {
  col = col ?? mix(c.P.lt, c.P.far, 0.3);
  const f = lin(c, [[0, darken(col, 0.15)], [0.35, lighten(col, 0.2)], [1, darken(col, 0.3)]], { x2: 1, y2: 0 });
  return rect(x, yb - h, w, h, f) + ell(x + w / 2, yb - h, w / 2, w * 0.1, lighten(col, 0.1)) + line(x + w * 0.1, yb, x + w * 0.7, yb - h, darken(col, 0.45), 0.8) + rect(x, yb - h * 0.55, w, h * 0.05, c.P.a1, op(0.8));
}
/** Kugeltank auf Stelzen */
export function sphere(c, cx, yb, r, col) {
  col = col ?? mix(c.P.lt, c.P.a3, 0.25);
  const f = rad(c, col);
  let s = '';
  for (const dx of [-0.7, -0.25, 0.25, 0.7]) s += rect(cx + dx * r - 1, yb - r * 1.4, 2, r * 1.4, darken(col, 0.4));
  return s + circ(cx, yb - r * 1.55, r, f) + rect(cx - r, yb - r * 1.6, r * 2, r * 0.08, c.P.a1, op(0.6));
}
const rad = (c, col) => lin(c, [[0, lighten(col, 0.3)], [1, darken(col, 0.25)]], { x2: 1, y2: 1 });

/** Getreidesilo (rund mit Kuppel) */
export function silo(c, x, yb, w, h, col) {
  col = col ?? mix(c.P.lt, c.P.a2, 0.25);
  return tank(c, x, yb, w, h, col) + path(`M${n(x)} ${n(yb - h)}a${n(w / 2)} ${n(w * 0.4)} 0 0 1 ${n(w)} 0z`, darken(col, 0.1));
}

/** Landesfarben Wiboriens (erfunden): Meeresblau, Sand, Gold mit Welle */
export const WIBO_FLAG = ['#1f6f8b', '#f3ead3', '#e0a83a'];

/**
 * erfundene Fahne: Streifen, Kreuz, Dreieck oder Scheibe in Palettenfarben, weht nach c.wind. Jede Fahne trägt ein
 * eigenes Zeichen (Welle, Stern oder Scheibe), damit keine zufällig einer echten Landesflagge gleicht.
 * o.wibo = Landesfahne Wiboriens (Blau-Sand-Blau mit goldener Welle).
 */
export function flag(c, x, yb, h, o = {}) {
  const fw = o.fw ?? h * 0.45, fh = fw * 0.62, y = yb - h, P = c.P;
  const dir = c.wind >= 0 ? 1 : -1, wv = fh * 0.12, fx = x + 0.6;
  const d = (y0, hh, x0 = 0, ww = fw) => `M${n(fx + dir * x0)} ${n(y + y0)}q${n(dir * ww * 0.5)} ${n(-wv)} ${n(dir * ww)} 0v${n(hh)}q${n(-dir * ww * 0.5)} ${n(-wv)} ${n(-dir * ww)} 0z`;
  let s = rect(x - 0.6, y, 1.2, h, P.dk) + circ(x, y, 1.1, P.a2);
  if (o.wibo) {
    const [b, m, gd] = WIBO_FLAG;
    return s + path(d(0, fh), b) + path(d(fh * 0.28, fh * 0.44), m) + path(`M${n(fx + dir * fw * 0.15)} ${n(y + fh * 0.5)}q${n(dir * fw * 0.17)} ${n(-fh * 0.16)} ${n(dir * fw * 0.35)} 0t${n(dir * fw * 0.35)} 0`, 'none', ` stroke="${gd}" stroke-width="${n(Math.max(0.8, fh * 0.09))}" stroke-linecap="round"`);
  }
  const cols = o.cols ?? c.r.shuffle([P.a1, P.a2, P.a3, P.lt, P.dk]).slice(0, 3);
  const k = o.k ?? c.r.int(0, 4);
  if (k === 0) s += path(d(0, fh / 3), cols[0]) + path(d(fh / 3, fh / 3), cols[1]) + path(d((2 * fh) / 3, fh / 3), cols[2]);
  else if (k === 1) s += path(d(0, fh, 0, fw / 3), cols[0]) + path(d(0, fh, fw / 3, fw / 3), cols[1]) + path(d(0, fh, (2 * fw) / 3, fw / 3), cols[2]);
  else if (k === 2) s += path(d(0, fh), cols[0]) + path(d(fh * 0.4, fh * 0.2), cols[1]) + path(d(0, fh, fw * 0.3, fw * 0.14), cols[1]);
  else if (k === 3) s += path(d(0, fh), cols[0]);
  else s += path(d(0, fh / 2), cols[0]) + path(d(fh / 2, fh / 2), cols[1]) + poly([fx, y, fx + dir * fw * 0.4, y + fh / 2, fx, y + fh], cols[2]);
  // eigenes Zeichen
  const ex = fx + dir * fw * (k === 4 ? 0.16 : 0.5), ey = y + fh * 0.5, er = fh * 0.2, mk = k === 3 ? 1 : c.r.int(0, 2), ec = k === 3 ? cols[1] : P.lt === cols[1] ? P.a2 : P.lt;
  if (mk === 0) s += path(`M${n(ex - er)} ${n(ey)}q${n(er * 0.5)} ${n(-er * 0.6)} ${n(er)} 0t${n(er)} 0`, 'none', ` stroke="${ec}" stroke-width="${n(Math.max(0.6, er * 0.35))}" stroke-linecap="round"`);
  else if (mk === 1) s += circ(ex, ey, er, ec) + circ(ex + er * 0.3, ey - er * 0.2, er * 0.35, k === 3 ? cols[0] : cols[1]);
  else { const a = []; for (let i = 0; i < 10; i++) { const rr = i % 2 ? er * 0.45 : er, t = (i / 10) * Math.PI * 2 - Math.PI / 2; a.push(ex + rr * Math.cos(t), ey + rr * Math.sin(t)); } s += poly(a, ec); }
  return s;
}

/** Schild auf Pfosten mit Platzhalterzeilen statt Schrift */
export function sign(c, x, yb, w, h, col, posts = 2) {
  const y = yb - h;
  let s = '';
  for (let i = 0; i < posts; i++) s += rect(x + (posts === 1 ? w / 2 - 0.8 : w * (0.15 + 0.7 * i) - 0.8), y + h * 0.4, 1.6, h * 0.6, c.P.dk);
  s += rrect(x, y, w, h * 0.45, 1.5, col);
  s += path(`${box(x + w * 0.12, y + h * 0.1, w * 0.6, h * 0.07)}${box(x + w * 0.12, y + h * 0.24, w * 0.76, h * 0.06)}`, lighten(col, 0.6), op(0.85));
  return s;
}

/** Emblem einer erfundenen Institution: Kreis mit Stern, Welle oder Eichel-Form */
export function emblem(c, cx, cy, r, col, k = 0) {
  let s = circ(cx, cy, r, col) + circ(cx, cy, r * 0.78, 'none', ` stroke="${lighten(col, 0.6)}" stroke-width="${n(r * 0.08)}"`);
  const lc = lighten(col, 0.75);
  if (k % 3 === 0) {
    const a = [];
    for (let i = 0; i < 10; i++) { const rr = i % 2 ? r * 0.22 : r * 0.5, t = (i / 10) * Math.PI * 2 - Math.PI / 2; a.push(cx + rr * Math.cos(t), cy + rr * Math.sin(t)); }
    s += poly(a, lc);
  } else if (k % 3 === 1) s += path(`M${n(cx - r * 0.5)} ${n(cy + r * 0.1)}q${n(r * 0.25)} ${n(-r * 0.35)} ${n(r * 0.5)} 0t${n(r * 0.5)} 0`, 'none', ` stroke="${lc}" stroke-width="${n(r * 0.14)}" stroke-linecap="round"`) + circ(cx, cy - r * 0.3, r * 0.14, lc);
  else s += poly([cx, cy - r * 0.5, cx + r * 0.42, cy + r * 0.3, cx - r * 0.42, cy + r * 0.3], lc);
  return s;
}
