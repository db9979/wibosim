// Gebäude-Baukasten: Fenster (fünf Muster), Hochhaus, Haus, Halle, Schornstein, Säulenfassade, Kuppel, Tanks, Silos,
// Fahnen in erfundenen Farben, Schilder. Alle Teile nehmen Maße, Farben und Muster als Parameter.
import { n, rect, rrect, circ, ell, poly, path, line, g, op, box, lin } from '../svg.js';
import { mix, darken, lighten } from '../color.js';
import { shadeV, shadeH, glassSheen, rim, glow, warm, material, folds } from './light.js';
import { fxHook, swayG } from './weatherfx.js';

/** Fensterfläche; style: grid | band | strip | glass | arch | none */
export function windows(c, x, y, w, h, o = {}) {
  const style = o.style ?? 'grid';
  if (style === 'none' || w < 4 || h < 4) return '';
  const win = o.col ?? c.P.win, dark = o.dark ?? c.P.winOff, night = c.T.night, dusk = c.T.k === 'dusk';
  const litP = night ? (o.lit ?? 0.55) : dusk ? 0.22 : 0;
  const fw = o.fw ?? Math.max(2.2, Math.min(5, w / 6)), fh = o.fh ?? fw * 1.3;
  const cols = o.cols ?? Math.max(1, Math.floor(w / (fw * 1.9))), rows = o.rows ?? Math.max(1, Math.floor(h / (fh * 1.7)));
  if (style === 'glass') {
    const f = lin(c, [[0, lighten(win, 0.3)], [0.5, win], [1, darken(win, 0.25)]], { x2: 1, y2: 1 });
    let d = '', lit = '';
    for (let i = 1; i < cols; i++) d += `M${n(x + (w * i) / cols)} ${n(y)}v${n(h)}`;
    for (let j = 1; j < rows; j++) d += `M${n(x)} ${n(y + (h * j) / rows)}h${n(w)}`;
    if (litP) for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (c.r() < litP * 0.7) lit += box(x + (w * i) / cols, y + (h * j) / rows, w / cols, h / rows);
    return rect(x, y, w, h, f) + (lit ? path(lit, c.P.lamp, op(0.75)) : '') + rect(x, y, w, h, glassSheen(c)) + path(d, 'none', ` stroke="${o.frame ?? darken(win, 0.35)}" stroke-width="0.4"`);
  }
  let on = '', off = '', ref = '', sill = '';
  const gx = (w - cols * fw) / (cols + 1), gy = (h - rows * fh) / (rows + 1);
  const add = (s, wx, wy, ww, hh) => {
    const v = c.r();
    if (wx > c.W || wx + ww < 0) return; // außerhalb des Bildes: nichts schreiben (Zufallszug bleibt für Determinismus)
    if (v < litP) { on += s; if (night) fxHook(c, { t: 'win', x: wx, y: wy, w: ww, h: hh }); } else { off += s; if (!night && v > 0.7 && fw >= 3) ref += box(wx, wy, ww * 0.45, hh); }
    if (fw >= 6 && !night) sill += box(wx - 0.3, wy + hh, ww + 0.6, 0.5);
  };
  if (style === 'band') for (let j = 0; j < rows; j++) add(box(x + gx, y + gy + j * (fh + gy), w - 2 * gx, fh), x + gx, y + gy + j * (fh + gy), w - 2 * gx, fh);
  else if (style === 'strip') for (let i = 0; i < cols; i++) add(box(x + gx + i * (fw + gx), y + gy, fw, h - 2 * gy), x + gx + i * (fw + gx), y + gy, fw, h - 2 * gy);
  else {
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const wx = x + gx + i * (fw + gx), wy = y + gy + j * (fh + gy);
      add(style === 'arch' ? `M${n(wx)} ${n(wy + fh)}v${n(-fh * 0.6)}a${n(fw / 2)} ${n(fw / 2)} 0 0 1 ${n(fw)} 0v${n(fh * 0.6)}z` : box(wx, wy, fw, fh), wx, wy, fw, fh);
    }
  }
  const offC = night ? dark : win;
  return (off ? path(off, offC) : '') + (ref ? path(ref, lighten(offC, 0.28), op(0.7)) : '') + (on ? path(on, c.P.lamp, night && fw >= 3 ? ` stroke="${c.P.lamp}" stroke-width="${n(fw * 0.6)}" stroke-opacity=".18"` : '') : '')
    + (sill ? path(sill, lighten(c.P.lt, 0.2), op(night ? 0.2 : 0.55)) : '');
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
  const ws = o.win ?? c.r.pick(['grid', 'band', 'strip', 'glass']);
  // Material: Backstein, Beton oder Putz (Glasfassaden haben ihr eigenes Fensterbild)
  const mat = o.mat ?? (ws === 'glass' || w < 8 ? 'plain' : c.r.pick(['plain', 'brick', 'concrete', 'brick', 'plain']));
  let col = o.col ?? wall(c, c.r.int(0, 7));
  if (mat === 'brick' && !o.col) col = mix(col, '#a5583f', 0.55);
  const side = o.side ?? w * 0.18, y = yb - h;
  let s = c.lx < 0 ? poly([x + w, y, x + w + side, y + side * 0.4, x + w + side, yb, x + w, yb], darken(col, 0.28))
    : poly([x - side, y + side * 0.4, x, y, x, yb, x - side, yb], darken(col, 0.28));
  s += rect(x, y, w, h, col) + (mat !== 'plain' ? rect(x, y, w, h, material(c, mat), op(0.9)) : '');
  const big = h > 30 && w > 14 && ws !== 'glass' && o.base !== false, bh = big ? Math.min(h * 0.16, Math.max(5, w * 0.16)) : 0;
  s += windows(c, x + w * 0.08, y + h * 0.06, w * 0.84, h * 0.86 - bh, { style: ws, ...(o.wo ?? {}) });
  // Fassade: Licht von oben, Schatten unten, Kantenlicht, Gesims und (bei großen Bauten) Sockelgeschoss mit Eingang
  s += rect(x, y, w, h, shadeV(c)) + rim(c, x, y, w, h) + warm(c, x, y, w, h);
  if (w > 10 && h > 14) {
    s += rect(x - 0.6, y, w + 1.2, Math.max(1, h * 0.018), lighten(col, 0.2)) + rect(x - 0.6, y + Math.max(1, h * 0.018), w + 1.2, 0.6, darken(col, 0.35), op(0.6));
    if (big) {
      // Erdgeschoss: Schaufensterband mit Spiegelung, Eingang mit Vordach (nachts warm erleuchtet)
      const by = yb - bh, P = c.P, lit = c.T.night || c.T.k === 'dusk';
      s += rect(x, by - 1, w, 1, lighten(col, 0.25), op(0.8)) + rect(x, by, w, bh, darken(col, 0.25));
      s += rect(x + w * 0.05, by + bh * 0.15, w * 0.9, bh * 0.85, lit ? P.lamp : lin(c, [[0, mix(P.skyB, P.win, 0.4)], [1, mix(P.win, P.dk, 0.55)]]), lit ? op(c.T.night ? 0.85 : 0.5) : '');
      const mk = Math.max(2, Math.round(w / 10));
      s += path(Array.from({ length: mk }, (_, i) => `M${n(x + w * 0.05 + (w * 0.9 * (i + 1)) / (mk + 1))} ${n(by + bh * 0.15)}v${n(bh * 0.85)}`).join(''), 'none', ` stroke="${darken(col, 0.45)}" stroke-width="0.6"`);
      s += rect(x + w * 0.4, by + bh * 0.3, w * 0.2, bh * 0.7, lit ? lighten(P.lamp, 0.2) : mix(P.dk, '#000000', 0.2)) + rect(x + w * 0.36, by + bh * 0.18, w * 0.28, Math.max(0.8, bh * 0.1), darken(col, 0.5)) + rect(x + w * 0.36, by + bh * 0.28, w * 0.28, Math.max(0.6, bh * 0.08), '#000000', op(0.2));
      if (c.T.night) s += ell(x + w / 2, yb, w * 0.4, bh * 0.18, P.lamp, op(0.25));
    }
  }
  const roof = o.roof ?? 'flat', rc = darken(col, 0.15);
  if (roof === 'step') s += rect(x + w * 0.15, y - h * 0.08, w * 0.7, h * 0.08, col) + rect(x + w * 0.3, y - h * 0.14, w * 0.4, h * 0.06, rc);
  else if (roof === 'spire') s += poly([x + w * 0.3, y, x + w * 0.5, y - h * 0.25, x + w * 0.7, y], rc);
  else if (roof === 'antenna') s += rect(x + w * 0.45, y - h * 0.22, Math.max(0.8, w * 0.06), h * 0.22, c.P.dk) + circ(x + w * 0.48, y - h * 0.22, 1.2, c.P.a1);
  else if (roof === 'crown') s += path(`M${n(x)} ${n(y)}l${n(w * 0.15)} ${n(-h * 0.06)}l${n(w * 0.2)} ${n(h * 0.03)}l${n(w * 0.3)} ${n(-h * 0.05)}l${n(w * 0.35)} ${n(h * 0.08)}z`, rc);
  else if (roof === 'slant') s += poly([x, y, x + w, y - h * 0.12, x + w, y], rc);
  else if (roof === 'dome') s += path(`M${n(x + w * 0.1)} ${n(y)}a${n(w * 0.4)} ${n(w * 0.32)} 0 0 1 ${n(w * 0.8)} 0z`, mix(c.P.a3, col, 0.3));
  else {
    s += rect(x - 0.5, y - 1.2, w + 1, 1.2, rc);
    // Dachaufbauten: Technikkasten, Antenne, Wassertank
    if (w > 12) { const k = c.r.int(0, 2), bx = x + w * c.r.range(0.1, 0.5); if (k >= 1) s += rect(bx, y - w * 0.12, w * 0.22, w * 0.12, darken(col, 0.25)) + rect(bx, y - w * 0.12, w * 0.22, 0.6, lighten(col, 0.2)); if (k === 2) s += rect(x + w * 0.78, y - w * 0.35, 0.6, w * 0.35, c.P.dk) + (c.T.night ? circ(x + w * 0.78 + 0.3, y - w * 0.35, 0.9, '#ff5a4a') : ''); }
  }
  return s;
}

/** Wohnhaus mit Satteldach, Tür, Fenstern, ggf. Schornstein */
export function house(c, x, yb, w, h, o = {}) {
  const col = o.col ?? wall(c, c.r.int(0, 7)), roofC = o.roof ?? c.r.pick([c.P.a1, darken(c.P.a1, 0.2), c.P.a3, darken(c.P.mid, 0.3), mix(c.P.a2, c.P.dk, 0.3)]);
  const rh = o.rh ?? h * c.r.range(0.35, 0.6), y = yb - h;
  let s = rect(x, y, w, h, col);
  if (o.flat) s += rect(x - 1, y - 2, w + 2, 2, roofC);
  else s += poly([x - w * 0.06, y, x + w / 2, y - rh, x + w * 1.06, y], roofC) + poly(c.lx < 0 ? [x + w / 2, y - rh, x + w * 1.06, y, x + w / 2, y] : [x - w * 0.06, y, x + w / 2, y - rh, x + w / 2, y], darken(roofC, 0.18)) + rect(x - w * 0.06, y, w * 1.12, Math.max(0.8, h * 0.04), darken(roofC, 0.35), op(0.7));
  if (!o.flat && c.r.chance(0.5)) s += rect(x + w * 0.7, y - rh * 0.8, w * 0.1, rh * 0.5, darken(col, 0.3));
  s += rect(x, y, w, h, shadeV(c)) + rim(c, x, y, w, h, 0.35) + warm(c, x, y, w, h);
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
  if (w > 16) s += rect(x, y, w, h, material(c, 'ribs'));
  s += windows(c, x + w * 0.05, y + h * 0.15, w * 0.9, h * 0.3, { style: 'band', rows: 1 }) + rect(x, y, w, h, shadeV(c)) + rim(c, x, y, w, h, 0.3) + warm(c, x, y, w, h);
  // Rolltore mit Lamellen und Rahmen, nachts ein erleuchtetes Tor
  const doors = Math.max(1, Math.round(w / 30)), lit = c.T.night ? c.r.int(0, doors - 1) : -1;
  for (let i = 0; i < doors; i++) {
    const dx = x + w * (i + 0.5) / doors - w * 0.06;
    s += rect(dx - 0.6, yb - h * 0.47, w * 0.12 + 1.2, h * 0.47, darken(col, 0.45)) + rect(dx, yb - h * 0.45, w * 0.12, h * 0.45, i === lit ? c.P.lamp : darken(col, 0.25)) + (w > 16 && i !== lit ? rect(dx, yb - h * 0.45, w * 0.12, h * 0.45, material(c, 'shutter')) : '');
  }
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
/** Rauch- oder Dampffahne: wächst nach oben, treibt mit dem Wind ab, Lichtseite heller, verblasst */
export function puff(c, x, y, r, col) {
  col = col ?? c.P.smoke;
  fxHook(c, { t: 'smoke', x, y, r, col });
  const lt = mix(col, c.P.hl, 0.35), L = -(c.lx ?? 1);
  let d = '', h = '', a = '';
  for (let i = 0; i < 6; i++) {
    const t = i / 5, rr = r * (0.55 + t * 1.1), cx = x + c.wind * r * (i * 1.1 + t * t * 3), cy = y - r * i * 0.85;
    const seg = `M${n(cx - rr)} ${n(cy)}a${n(rr)} ${n(rr * 0.85)} 0 1 0 ${n(2 * rr)} 0a${n(rr)} ${n(rr * 0.85)} 0 1 0 ${n(-2 * rr)} 0z`;
    if (i < 3) d += seg; else a += seg;
    if (i < 4) h += `M${n(cx + L * rr * 0.15 - rr * 0.55)} ${n(cy - rr * 0.2)}a${n(rr * 0.55)} ${n(rr * 0.45)} 0 1 0 ${n(rr * 1.1)} 0a${n(rr * 0.55)} ${n(rr * 0.45)} 0 1 0 ${n(-rr * 1.1)} 0z`;
  }
  return path(a, col, op(0.35)) + path(d, col, op(0.7)) + path(h, lt, op(c.T.night ? 0.15 : 0.45));
}

/** Säulenfassade mit Giebel und Treppe (Bank, Parlament, Museum): runde Säulen mit Kapitell, Fries mit Zahnschnitt,
 * dunkle Halle mit Türen, Stufen mit Lichtkanten */
export function columns(c, x, yb, w, h, o = {}) {
  const col = o.col ?? mix(c.P.lt, c.P.far, 0.25), num = o.cols ?? Math.max(4, Math.round(w / 14)), y = yb - h, sh = darken(col, 0.18), lt = lighten(col, 0.3);
  // Stufen
  let s = '';
  for (let i = 0; i < 3; i++) { const sy = yb - h * 0.045 * (i + 1), sx = x - w * (0.05 - i * 0.012); s += rect(sx, sy, w + 2 * (x - sx), h * 0.045, i % 2 ? col : sh) + rect(sx, sy, w + 2 * (x - sx), 0.6, lt, op(0.8)); }
  const top = y + h * 0.2, ch = yb - h * 0.135 - top;
  // Halle hinter den Säulen mit Türen und Licht
  s += rect(x, y + h * 0.18, w, h * 0.68, lin(c, [[0, darken(col, 0.55)], [1, darken(col, 0.35)]]));
  const doors = Math.max(1, Math.round(num / 3));
  for (let i = 0; i < doors; i++) { const dx = x + (w * (i + 0.5)) / doors - w * 0.04; s += rect(dx, yb - h * 0.135 - ch * 0.5, w * 0.08, ch * 0.5, c.T.night ? c.P.lamp : darken(col, 0.7), c.T.night ? op(0.85) : '') + rect(dx, yb - h * 0.135 - ch * 0.5, w * 0.08, 0.8, lt, op(0.5)); }
  const cw = (w / num) * 0.45;
  let shafts = '', caps = '', flutes = '';
  for (let i = 0; i < num; i++) {
    const cx = x + (w / num) * (i + 0.5) - cw / 2;
    shafts += box(cx, top, cw, ch);
    caps += box(cx - cw * 0.18, top - h * 0.03, cw * 1.36, h * 0.03) + box(cx - cw * 0.1, yb - h * 0.135 - h * 0.025, cw * 1.2, h * 0.025);
    if (cw > 4) flutes += `M${n(cx + cw * 0.33)} ${n(top + 1)}v${n(ch - 2)}M${n(cx + cw * 0.66)} ${n(top + 1)}v${n(ch - 2)}`;
  }
  s += path(shafts, col) + path(shafts, shadeH(c)) + (flutes ? path(flutes, 'none', ` stroke="${sh}" stroke-width="0.4"${op(0.7)}`) : '') + path(caps, lt);
  // Gebälk mit Zahnschnitt
  s += rect(x - w * 0.03, y + h * 0.1, w * 1.06, h * 0.08, col) + rect(x - w * 0.03, y + h * 0.1, w * 1.06, 0.7, lt) + rect(x - w * 0.03, y + h * 0.17, w * 1.06, 0.8, darken(col, 0.3), op(0.6));
  if (w > 50) s += path(`M${n(x - w * 0.02)} ${n(y + h * 0.1425)}H${n(x + w * 1.02)}`, 'none', ` stroke="${sh}" stroke-width="${n(h * 0.025)}" stroke-dasharray="1.4 1.6"${op(0.8)}`);
  if (o.pediment !== false) s += poly([x - w * 0.04, y + h * 0.1, x + w / 2, y - h * 0.12, x + w * 1.04, y + h * 0.1], col) + poly([x + w * 0.12, y + h * 0.07, x + w / 2, y - h * 0.06, x + w * 0.88, y + h * 0.07], sh) + path(`M${n(x - w * 0.04)} ${n(y + h * 0.1)}L${n(x + w / 2)} ${n(y - h * 0.12)}L${n(x + w * 1.04)} ${n(y + h * 0.1)}`, 'none', ` stroke="${lt}" stroke-width="0.7"`);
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
  // Tuch mit zwei Wellen (weht im Wind), dazu Faltenwurf als Licht und Schatten
  const d = (y0, hh, x0 = 0, ww = fw) => `M${n(fx + dir * x0)} ${n(y + y0)}q${n(dir * ww * 0.25)} ${n(-wv)} ${n(dir * ww * 0.5)} 0t${n(dir * ww * 0.5)} 0v${n(hh)}q${n(-dir * ww * 0.25)} ${n(wv)} ${n(-dir * ww * 0.5)} 0t${n(-dir * ww * 0.5)} 0z`;
  const fo = fw > 6 ? path(d(0, fh), folds(c)) : '';
  const pole = rect(x - 0.6, y, 1.2, h, P.dk) + circ(x, y, 1.1, P.a2);
  let s = pole;
  if (o.wibo) {
    const [b, m, gd] = WIBO_FLAG;
    return s + swayG(c, dir > 0 ? 'wf' : 'wf wfr', path(d(0, fh), b) + path(d(fh * 0.28, fh * 0.44), m) + path(`M${n(fx + dir * fw * 0.15)} ${n(y + fh * 0.5)}q${n(dir * fw * 0.17)} ${n(-fh * 0.16)} ${n(dir * fw * 0.35)} 0t${n(dir * fw * 0.35)} 0`, 'none', ` stroke="${gd}" stroke-width="${n(Math.max(0.8, fh * 0.09))}" stroke-linecap="round"`) + fo);
  }
  const cols = o.cols ?? c.r.shuffle([P.a1, P.a2, P.a3, P.lt, P.dk]).slice(0, 3);
  const k = o.k ?? c.r.int(0, 4);
  if (k === 0) s += path(d(0, fh / 3), cols[0]) + path(d(fh / 3, fh / 3), cols[1]) + path(d((2 * fh) / 3, fh / 3), cols[2]);
  else if (k === 1) s += path(d(0, fh, 0, fw / 3), cols[0]) + path(d(0, fh, fw / 3, fw / 3), cols[1]) + path(d(0, fh, (2 * fw) / 3, fw / 3), cols[2]);
  else if (k === 2) s += path(d(0, fh), cols[0]) + poly([fx, y + fh * 0.75, fx, y + fh, fx + dir * fw * 0.25, y + fh, fx + dir * fw, y + fh * 0.25, fx + dir * fw, y, fx + dir * fw * 0.75, y], cols[1]);
  else if (k === 3) s += path(d(0, fh), cols[0]);
  else s += path(d(0, fh / 2), cols[0]) + path(d(fh / 2, fh / 2), cols[1]) + poly([fx, y, fx + dir * fw * 0.4, y + fh / 2, fx, y + fh], cols[2]);
  // eigenes Zeichen
  const ex = fx + dir * fw * (k === 4 ? 0.16 : 0.5), ey = y + fh * 0.5, er = fh * 0.2, mk = k === 3 ? 1 : c.r.int(0, 2), ec = k === 3 ? cols[1] : P.lt === cols[1] ? P.a2 : P.lt;
  if (mk === 0) s += path(`M${n(ex - er)} ${n(ey)}q${n(er * 0.5)} ${n(-er * 0.6)} ${n(er)} 0t${n(er)} 0`, 'none', ` stroke="${ec}" stroke-width="${n(Math.max(0.6, er * 0.35))}" stroke-linecap="round"`);
  else if (mk === 1) s += circ(ex, ey, er, ec) + circ(ex + er * 0.3, ey - er * 0.2, er * 0.35, k === 3 ? cols[0] : cols[1]);
  else { const a = []; for (let i = 0; i < 10; i++) { const rr = i % 2 ? er * 0.45 : er, t = (i / 10) * Math.PI * 2 - Math.PI / 2; a.push(ex + rr * Math.cos(t), ey + rr * Math.sin(t)); } s += poly(a, ec); }
  return s.slice(0, pole.length) + swayG(c, dir > 0 ? 'wf' : 'wf wfr', s.slice(pole.length) + fo);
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
