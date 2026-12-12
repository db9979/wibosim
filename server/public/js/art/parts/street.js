// Bühne für Außenszenen: Straße mit Gehweg, Werkshof, Kai, Feldweg oder Strand im Mittel- und Vordergrund, große
// Rahmen-Requisiten am Bildrand (Laterne, Baum, Poller, Gräser), ferne Stadtsilhouette in Luftperspektive und
// gestaffelte Silhouetten im Nebel. Alles nach Tageszeit beleuchtet (Laternenkegel nachts, nasser Asphalt im Regen).
import { n, rect, circ, ell, poly, path, op, box, lin, pattern, once } from '../svg.js';
import { mix, darken, lighten, desat } from '../color.js';
import { glow, cone, softShadow, folds } from './light.js';
import { car } from './vehicles.js';

/** Art des Bodens je Hintergrund */
export const GROUND = {
  skyline: 'street', altstadt: 'street', vorstadt: 'street', bankenviertel: 'street', industrie: 'yard',
  hafen: 'quay', werft: 'quay', kanal: 'quay', promenade: 'quay', bucht: 'quay',
  felder: 'path', huegel: 'path', berge: 'path', fluss: 'path', seewald: 'path', moor: 'path', weinberge: 'path', steinbruch: 'path',
  kueste: 'sand', duenen: 'sand',
};
const wet = (c) => c.T.wx === 'rain' || c.T.wx === 'storm';

/** Fluchtpunkt-Linien und Fugen einer Fläche (Pflaster, Betonplatten) von y0 bis zum unteren Rand */
function joints(c, y0, vx, k, rows, col, a) {
  let d = '';
  const H = c.H, W = c.W;
  for (let i = -k; i <= k; i++) d += `M${n(vx + i * W * 0.035)} ${n(y0)}L${n(vx + i * W * 0.32)} ${n(H)}`;
  for (let j = 1; j <= rows; j++) d += `M0 ${n(y0 + (H - y0) * Math.pow(j / (rows + 0.6), 1.7))}H${W}`;
  return path(d, 'none', ` stroke="${col}" stroke-width="0.5"${op(a)}`);
}

/** Bewegung: kurze Wischlinien hinter einem fahrenden Auto */
const speed = (c, x, y, w, dir) => path(`M${n(x - dir * w * 0.62)} ${n(y - w * 0.22)}h${n(-dir * w * 0.5)}M${n(x - dir * w * 0.6)} ${n(y - w * 0.12)}h${n(-dir * w * 0.8)}M${n(x - dir * w * 0.64)} ${n(y - w * 0.32)}h${n(-dir * w * 0.3)}`, 'none', ` stroke="${c.P.lt}" stroke-width="${n(Math.max(0.4, w * 0.025))}" stroke-linecap="round"${op(0.45)}`);

/** Straße hinter dem Motiv, Gehweg davor (Stadt) oder asphaltierter Werkshof mit gelben Linien (Industrie) */
function street(c, my, yard) {
  const P = c.P, W = c.W, H = c.H, gy = c.gy ?? c.hz, dy = my - gy;
  const pave = yard ? mix(mix(P.lt, P.mid, 0.55), '#9a9a92', 0.35) : mix(mix(P.lt, P.ground, 0.25), P.a2, 0.08);
  const asph = desat(mix(P.dk, P.mid, yard ? 0.42 : 0.3), 0.35);
  const vx = W * (0.5 + c.r.range(-0.18, 0.18));
  let s = rect(0, gy, W, H - gy, lin(c, [[0, mix(pave, P.haze, 0.35)], [1, darken(pave, 0.14)]]));
  s += joints(c, gy, vx, 9, 7, darken(pave, 0.22), 0.55);
  if (dy < 16) return s;
  const yA = gy + Math.max(2, dy * 0.12), yB = gy + dy * 0.5, rh = yB - yA, ym = (yA + yB) / 2;
  // Fahrbahn mit Verlauf (hinten im Dunst), Bordsteine mit Lichtkante, Mittellinie und Randlinien
  s += rect(0, yA, W, rh, lin(c, [[0, mix(asph, P.haze, 0.3)], [1, asph]]));
  s += rect(0, yA - 0.7, W, 0.7, lighten(pave, 0.25), op(0.8)) + rect(0, yB, W, Math.max(1, rh * 0.09), lighten(pave, 0.1)) + rect(0, yB, W, 0.6, lighten(pave, 0.35), op(0.8)) + rect(0, yB + Math.max(1, rh * 0.09), W, Math.max(0.8, rh * 0.06), P.shc, op(0.3));
  const lc = yard ? '#e8c34a' : mix(P.lt, '#ffffff', 0.5);
  s += path(`M0 ${n(ym)}H${W}`, 'none', ` stroke="${lc}" stroke-width="${n(Math.max(0.5, rh * 0.05))}" stroke-dasharray="${n(rh * 0.9)} ${n(rh * 0.7)}"${op(0.75)}`);
  s += path(`M0 ${n(yA + rh * 0.12)}H${W}M0 ${n(yB - rh * 0.1)}H${W}`, 'none', ` stroke="${lc}" stroke-width="${n(Math.max(0.35, rh * 0.03))}"${op(0.45)}`);
  if (!yard && c.r.chance(0.4)) {
    // Zebrastreifen: Balken zum Fluchtpunkt hin verjüngt
    const zx = W * c.r.range(0.12, 0.88), bw = rh * 0.32;
    let d = '';
    for (let i = -3; i <= 3; i++) { const xt = zx + i * bw * 1.6, xb = xt + (xt - vx) * 0.18; d += `M${n(xt)} ${n(yA + rh * 0.08)}h${n(bw)}L${n(xb + bw * 1.18)} ${n(yB - rh * 0.05)}h${n(-bw * 1.18)}z`; }
    s += path(d, '#f2f2ee', op(0.7));
  }
  if (yard && c.r.chance(0.5)) {
    // Gleise im Werkshof
    const ty = yB + (H - yB) * c.r.range(0.25, 0.55);
    s += path(`M0 ${n(ty)}H${W}M0 ${n(ty + rh * 0.35)}H${W}`, 'none', ` stroke="${lighten(asph, 0.35)}" stroke-width="${n(Math.max(0.6, rh * 0.06))}"`);
    s += path(`M0 ${n(ty + rh * 0.175)}H${W}`, 'none', ` stroke="${darken(asph, 0.25)}" stroke-width="${n(rh * 0.45)}" stroke-dasharray="${n(rh * 0.18)} ${n(rh * 0.32)}"${op(0.6)}`);
  }
  // nasser Asphalt: Himmel spiegelt sich, nachts senkrechte Lichtbahnen
  if (wet(c) || c.T.night) {
    s += rect(0, yA, W, rh, lin(c, [[0, P.skyB, wet(c) ? 0.35 : 0.08], [1, P.skyB, wet(c) ? 0.12 : 0]]));
    if (c.T.night) { let d = ''; for (let i = 0, k = c.r.int(3, 6); i < k; i++) d += box(c.r() * W, yA + rh * 0.1, rh * c.r.range(0.08, 0.2), rh * 0.85); s += path(d, P.lamp, op(wet(c) ? 0.35 : 0.18)); }
  }
  // Verkehr: ein bis zwei Autos mit Wischlinien
  const cars = c.r.int(0, 2);
  for (let i = 0; i < cars; i++) {
    const near = i === 1 || c.r.chance(0.5), dir = near ? 1 : -1, cw = rh * (near ? 1.5 : 1.25), cy = near ? yB - rh * 0.12 : ym - rh * 0.08, x = W * c.r.range(0.05, 0.95);
    s += ell(x, cy, cw * 0.55, cw * 0.06, softShadow(c)) + car(c, x, cy, cw, undefined, dir) + speed(c, x, cy, cw, dir);
    if (c.T.night) s += rect(x - dir * cw * 0.5 - 0.7, cy - cw * 0.24, 1.4, cw * 0.08, '#ff4a3a');
  }
  return s;
}

/** Kai: Kante aus Stein mit Lichtkante, Poller, gelbe Sicherheitslinie, Kranschienen, Betonplatten */
function quay(c) {
  const P = c.P, W = c.W, H = c.H, q = c.gy ?? c.hz, col = mix(mix(P.lt, P.mid, 0.5), '#9b9a94', 0.3), eh = Math.max(2.2, (H - q) * 0.05);
  let s = rect(0, q, W, H - q, lin(c, [[0, mix(col, P.haze, 0.25)], [1, darken(col, 0.18)]])) + joints(c, q + eh, W * c.r.range(0.3, 0.7), 8, 6, darken(col, 0.25), 0.5);
  s += rect(0, q, W, eh, darken(col, 0.1)) + rect(0, q, W, 0.7, lighten(col, 0.35)) + path(Array.from({ length: Math.ceil(W / 9) }, (_, i) => `M${n(i * 9 + 3)} ${n(q + 0.7)}v${n(eh - 0.7)}`).join(''), 'none', ` stroke="${darken(col, 0.3)}" stroke-width="0.4"${op(0.6)}`);
  s += path(`M0 ${n(q + eh * 2.2)}H${W}`, 'none', ` stroke="#e8c34a" stroke-width="${n(Math.max(0.6, eh * 0.3))}"${op(0.7)}`);
  // Poller entlang der Kante
  let d = '';
  const bh = eh * 1.3;
  for (let x = c.r() * 30 + 8; x < W; x += W * c.r.range(0.14, 0.22)) d += `M${n(x - bh * 0.35)} ${n(q + eh)}v${n(-bh * 0.7)}q0 ${n(-bh * 0.3)} ${n(bh * 0.35)} ${n(-bh * 0.3)}q${n(bh * 0.35)} 0 ${n(bh * 0.35)} ${n(bh * 0.3)}v${n(bh * 0.7)}z`;
  s += path(d, mix(P.dk, '#2b2f36', 0.4));
  if (c.bg === 'hafen' || c.bg === 'werft') {
    const ty = q + (H - q) * c.r.range(0.35, 0.6);
    s += path(`M0 ${n(ty)}H${W}M0 ${n(ty + (H - q) * 0.08)}H${W}`, 'none', ` stroke="${lighten(col, 0.3)}" stroke-width="1"${op(0.8)}`);
  }
  if (wet(c)) s += rect(0, q + eh, W, H - q - eh, lin(c, [[0, P.skyB, 0.32], [1, P.skyB, 0.1]]));
  return s;
}

/** Feldweg in die Tiefe: Fahrspuren, Grasnarbe in der Mitte, Weidezaun am Rand */
function track(c, mx, my) {
  const P = c.P, W = c.W, H = c.H, gy = c.gy ?? c.hz, dy = my - gy;
  if (H - gy < 20) return '';
  const top = gy + dy * c.r.range(0.08, 0.3), xt = mx < W / 2 ? W * c.r.range(0.62, 0.85) : W * c.r.range(0.15, 0.38), xb = W * c.r.range(0.35, 0.65), wt = W * 0.012, wb = W * c.r.range(0.18, 0.28);
  const dirt = mix(mix(P.ground, '#b39667', 0.55), P.haze, 0.1), ym = (top + H) / 2, xm = (xt + xb) / 2 + c.r.range(-0.1, 0.1) * W;
  const edge = (sgn) => `${n(xt + sgn * wt)} ${n(top)}Q${n(xm + sgn * (wt + wb) * 0.3)} ${n(ym)} ${n(xb + sgn * wb)} ${n(H + 1)}`;
  let s = path(`M${edge(-1)}L${n(xb + wb)} ${n(H + 1)}Q${n(xm + (wt + wb) * 0.3)} ${n(ym)} ${n(xt + wt)} ${n(top)}z`, lin(c, [[0, mix(dirt, P.haze, 0.35)], [1, darken(dirt, 0.1)]]));
  // Grasnarbe in der Mitte und dunklere Fahrspuren
  s += path(`M${n(xt)} ${n(top)}Q${n(xm)} ${n(ym)} ${n(xb - wb * 0.12)} ${n(H + 1)}h${n(wb * 0.24)}Q${n(xm)} ${n(ym)} ${n(xt)} ${n(top)}z`, mix(P.ground, P.leaf, 0.3), op(0.8));
  s += path(`M${edge(-0.62)}M${edge(0.62)}`, 'none', ` stroke="${darken(dirt, 0.22)}" stroke-width="${n(Math.max(0.8, wb * 0.06))}"${op(0.35)}`);
  if (wet(c)) s += ell(xb + wb * 0.3, H - (H - top) * 0.12, wb * 0.3, (H - top) * 0.03, P.skyB, op(0.55));
  if (c.r.chance(0.55)) {
    // Zaunpfähle neben dem Weg, nach hinten kleiner
    let d = '', wire = '';
    const side = c.r.sign();
    for (let i = 0; i < 7; i++) {
      const t = Math.pow(i / 6, 1.6), y = top + (H + 4 - top) * t, x = xt + (xb - xt) * t + side * (wt + (wb - wt) * t) * 1.5, h = 3 + t * H * 0.16;
      d += box(x - h * 0.04, y - h, Math.max(0.6, h * 0.08), h);
      wire += `${i ? 'L' : 'M'}${n(x)} ${n(y - h * 0.75)}`;
    }
    s += path(wire, 'none', ` stroke="${darken(P.dk, 0.1)}" stroke-width="0.5"${op(0.6)}`) + path(d, mix('#6b4f35', P.dk, 0.35));
  }
  return s;
}

/** Strand: Spülsaum, Treibholz, Bohlenweg durch die Dünen */
function sand(c, mx) {
  const P = c.P, W = c.W, H = c.H, gy = c.gy ?? c.hz;
  let s = '';
  if (c.bg === 'duenen' && c.r.chance(0.7)) {
    const xt = mx < W / 2 ? W * 0.72 : W * 0.28, xb = W * 0.5, top = gy + (H - gy) * 0.3, wood = mix('#9a7a55', P.lt, 0.2);
    let d = '';
    for (let i = 0; i < 9; i++) { const t = i / 9, t2 = (i + 0.7) / 9, y1 = top + (H - top) * t * t, y2 = top + (H - top) * t2 * t2, w1 = 3 + t * W * 0.12, w2 = 3 + t2 * W * 0.12, x1 = xt + (xb - xt) * t * t, x2 = xt + (xb - xt) * t2 * t2; d += `M${n(x1 - w1)} ${n(y1)}h${n(2 * w1)}L${n(x2 + w2)} ${n(y2)}h${n(-2 * w2)}z`; }
    s += path(d, wood) + path(d, 'none', ` stroke="${darken(wood, 0.35)}" stroke-width="0.4"`);
  }
  const y = gy + (H - gy) * c.r.range(0.4, 0.8), x = W * c.r.range(0.1, 0.9);
  s += path(`M${n(x)} ${n(y)}l${n(W * 0.08)} ${n(-1.5)}l${n(W * 0.02)} 1.2l${n(-W * 0.09)} 1.6z`, mix('#8a7055', P.dk, 0.3));
  return s;
}

/** Boden der Außenszene nach Hintergrund; m: Motiv (ground: false, wenn es selbst Wasser oder Gleise zeichnet) */
export function stage(c, m, mx, my) {
  if (m.ground === false) return '';
  const k = GROUND[c.bg];
  if (k === 'street' || k === 'yard') return street(c, my, k === 'yard');
  if (k === 'quay') return quay(c);
  if (k === 'path') return track(c, mx, my);
  if (k === 'sand') return sand(c, mx);
  return '';
}

/** große Straßenlaterne am Bildrand (oben angeschnitten), nachts mit Lichthof und Lichtkegel */
function bigLamp(c, x, side) {
  const P = c.P, H = c.H, col = mix(P.dk, '#1d2128', 0.45), w = Math.max(1.6, c.W * 0.009), top = H * c.r.range(0.04, 0.2), arm = side * -H * 0.12;
  let s = rect(x - w / 2, top, w, H - top + 2, col) + rect(x - w * 0.9, H - H * 0.07, w * 1.8, H * 0.07, col) + rect(x - w / 2 + (c.lx < 0 ? 0 : w * 0.6), top, w * 0.4, H - top, P.hl, op(c.T.night ? 0.1 : 0.3));
  s += path(`M${n(x)} ${n(top + H * 0.03)}q${n(arm * 0.2)} ${n(-H * 0.05)} ${n(arm)} ${n(-H * 0.02)}`, 'none', ` stroke="${col}" stroke-width="${n(w * 0.7)}"`);
  const lx = x + arm, ly = top + H * 0.01;
  s += path(`M${n(lx - w * 2)} ${n(ly)}h${n(w * 4)}l${n(-w)} ${n(w * 1.6)}h${n(-w * 2)}z`, col) + rect(lx - w * 1.2, ly + w * 1.6, w * 2.4, w * 0.5, c.T.night || c.T.k === 'dusk' ? P.lamp : mix(P.lt, '#ffffff', 0.3));
  if (c.r.chance(0.45)) {
    // Stadtbanner mit Falten
    const by = top + H * 0.12, bw = H * 0.09, bh = H * 0.24, bc = c.r.pick([P.a1, P.a3, mix(P.a2, P.dk, 0.2)]);
    const bd = `M${n(x)} ${n(by)}h${n(-side * bw)}v${n(bh)}l${n(side * bw * 0.5)} ${n(-bh * 0.08)}l${n(side * bw * 0.5)} ${n(bh * 0.08)}z`;
    s += rect(Math.min(x, x - side * bw * 1.1), by - 1, bw * 1.1, 0.9, col) + path(bd, bc) + path(bd, folds(c));
  }
  if (c.T.night || c.T.wx === 'fog' || c.T.k === 'dusk') s += glow(c, lx, ly + w * 2, H * 0.22) + (c.T.night ? cone(c, lx, ly + w * 2, H, H * 0.2) : '');
  return s;
}

/** großer Baum am Rand: Stamm von unten, Krone oben angeschnitten, Baumscheibe */
function bigTree(c, x, side) {
  const P = c.P, H = c.H, leaf = c.leaf ?? P.leaf, dkL = darken(leaf, 0.38), trunk = mix(P.dk, '#3b2b20', 0.4), r = H * c.r.range(0.2, 0.28);
  const autumn = c.r.chance(0.2), lc = autumn ? mix(P.a2, '#c87a2a', 0.5) : leaf, cx = x + side * -r * 0.1, cy = H * c.r.range(0.05, 0.18);
  let s = path(`M${n(x - r * 0.1)} ${n(H + 1)}l${n(r * 0.03)} ${n(-(H - cy) * 0.75)}l${n(-r * 0.25)} ${n(-r * 0.3)}l${n(r * 0.06)} -1l${n(r * 0.24)} ${n(r * 0.2)}l${n(r * 0.18)} ${n(-r * 0.32)}l${n(r * 0.06)} 1l${n(-r * 0.14)} ${n(r * 0.42)}l${n(r * 0.02)} ${n((H - cy) * 0.75)}z`, trunk);
  s += rect(x - r * 0.1 + (c.lx < 0 ? 0 : r * 0.12), cy + r * 0.6, r * 0.06, H - cy - r * 0.6, P.hl, op(c.T.night ? 0.06 : 0.22));
  let d = '', l = '', hi = '';
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2, rr = r * c.r.range(0.35, 0.55), bx = cx + Math.cos(a) * r * 0.75, by = cy + Math.sin(a) * r * 0.5;
    d += `M${n(bx - rr)} ${n(by)}a${n(rr)} ${n(rr)} 0 1 0 ${n(2 * rr)} 0a${n(rr)} ${n(rr)} 0 1 0 ${n(-2 * rr)} 0z`;
    if (Math.cos(a) * -(c.lx ?? 1) > -0.2 && Math.sin(a) < 0.5) { const lr = rr * 0.75, lx = bx - (c.lx ?? 1) * rr * 0.15, ly = by - rr * 0.18; l += `M${n(lx - lr)} ${n(ly)}a${n(lr)} ${n(lr)} 0 1 0 ${n(2 * lr)} 0a${n(lr)} ${n(lr)} 0 1 0 ${n(-2 * lr)} 0z`; hi += `M${n(lx - lr * 0.5)} ${n(ly - lr * 0.5)}a${n(lr * 0.6)} ${n(lr * 0.6)} 0 0 1 ${n(lr * 0.8)} ${n(-lr * 0.1)}`; }
  }
  s += path(`${d}M${n(cx - r)} ${n(cy)}a${n(r)} ${n(r * 0.7)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r * 0.7)} 0 1 0 ${n(-2 * r)} 0z`, darken(lc, 0.3)) + path(l, lc) + path(hi, 'none', ` stroke="${lighten(lc, 0.3)}" stroke-width="${n(r * 0.05)}" stroke-linecap="round"${op(c.T.night ? 0.2 : 0.6)}`);
  s += ell(x, H - 1, r * 0.5, r * 0.08, dkL, op(0.5));
  return s;
}

/** Vordergrund-Rahmen: großes Requisit am Bildrand, gegenüber dem Hauptmotiv (Tiefe durch Überschneidung) */
export function frame(c, m, mx, ms) {
  if (m.frame === false || c.H - c.hz < 24) return '';
  const k = GROUND[c.bg], W = c.W, H = c.H;
  if (!k || !c.r.chance(k === 'street' ? 0.75 : 0.55)) return '';
  const side = mx < W * 0.42 ? 1 : mx > W * 0.58 ? -1 : c.r.sign();
  const x = side > 0 ? W * c.r.range(0.9, 0.97) : W * c.r.range(0.03, 0.1);
  if (Math.abs(x - mx) < ms * 0.75) return '';
  const P = c.P;
  if (k === 'street' || k === 'yard') return c.r.chance(0.55) ? bigLamp(c, x, side) : bigTree(c, x, side);
  if (k === 'quay') {
    if (c.r.chance(0.5)) return bigLamp(c, x, side);
    // Poller mit Tau im Vordergrund
    const h = H * 0.14, y = H + 2, col = mix(P.dk, '#2b2f36', 0.3);
    return path(`M${n(x - h * 0.35)} ${n(y)}v${n(-h * 0.7)}q0 ${n(-h * 0.3)} ${n(h * 0.35)} ${n(-h * 0.3)}q${n(h * 0.35)} 0 ${n(h * 0.35)} ${n(h * 0.3)}v${n(h * 0.7)}z`, col) + rect(x - h * 0.45, y - h * 0.68, h * 0.9, h * 0.1, darken(col, 0.2)) + rect(x + (c.lx < 0 ? -h * 0.3 : h * 0.18), y - h * 0.9, h * 0.1, h * 0.85, P.hl, op(0.25))
      + path(`M${n(x - side * h * 0.3)} ${n(y - h * 0.6)}q${n(-side * W * 0.1)} ${n(h * 0.5)} ${n(-side * W * 0.25)} ${n(h * 0.4)}`, 'none', ` stroke="${mix('#b89a6a', P.dk, 0.3)}" stroke-width="${n(h * 0.09)}"`);
  }
  if (k === 'path' && c.r.chance(0.45)) return bigTree(c, x, side);
  // Gräser und Halme am Rand, dunkel gegen das Licht
  const col = darken(k === 'sand' ? mix(P.ground, '#a39a5a', 0.5) : P.leaf, 0.3);
  let d = '';
  for (let i = 0; i < 16; i++) {
    const bx = x + c.r.range(-W * 0.08, W * 0.08), hh = H * c.r.range(0.12, 0.3), lean = (c.wind * 0.5 + c.r.range(-0.4, 0.4)) * hh * 0.5;
    d += `M${n(bx - 1.2)} ${n(H + 1)}q${n(lean * 0.3)} ${n(-hh * 0.6)} ${n(lean)} ${n(-hh)}q${n(-lean * 0.5)} ${n(hh * 0.5)} ${n(1.2 - lean * 0.2)} ${n(hh)}z`;
  }
  return path(d, col);
}

/** ferne Stadtsilhouette in Luftperspektive (hinter dem Hintergrund), nachts mit verstreuten Lichtern */
export function cityFar(c) {
  const P = c.P, W = c.W, yb = c.hz + 0.5, col = mix(mix(P.far, P.horizon, 0.5), P.skyB, 0.45);
  let d = '', x = -c.r() * 8;
  const hmax = c.H * c.r.range(0.07, 0.14);
  while (x < W) {
    const w = c.r.range(5, 14), h = hmax * c.r.range(0.25, 1) * (0.7 + 0.3 * Math.sin(x / W * 5 + c.r() * 0.5));
    d += box(x, yb - h, w, h);
    if (c.r.chance(0.12)) d += box(x + w * 0.45, yb - h - h * 0.3, 0.8, h * 0.3);
    x += w + c.r.range(-1, 2);
  }
  let s;
  if (c.T.night) {
    // Umriss nur einmal ablegen, Fläche und Fensterraster greifen per <use> darauf zu
    const id = `§${(c.k++).toString(36)}`;
    c.defs.push(`<path id="${id}" d="${d}"/>`);
    s = `<use href="#${id}" fill="${col}"/><use href="#${id}" fill="${once(c, 'cf', () => pattern(c, 5, 4, `<path d="M1 1h1v1H1z" fill="${P.lamp}" fill-opacity=".5"/>`))}" opacity=".7"/>`;
  } else s = path(d, col);
  return s + rect(0, yb - hmax, W, hmax, lin(c, [[0, P.horizon, 0], [1, P.horizon, 0.35]]));
}

/** Nebel in Staffeln: Schleier, Silhouettenreihe (Bäume oder Häuser), Schleier, nähere Reihe – Tiefe trotz Nebel */
export function fogDepth(c, my) {
  if (c.T.wx !== 'fog') return '';
  const P = c.P, W = c.W, urban = GROUND[c.bg] === 'street' || GROUND[c.bg] === 'yard' || GROUND[c.bg] === 'quay';
  let s = rect(0, 0, W, c.hz + 2, lin(c, [[0, P.fog, 0.2], [1, P.fog, 0.55]]));
  const rows = [[c.hz + (my - c.hz) * 0.08, 0.55, 0.11], [c.hz + (my - c.hz) * 0.3, 0.3, 0.16]];
  for (const [yb, fa, hh] of rows) {
    const col = mix(P.fog, mix(P.dk, P.mid, 0.4), 1 - fa);
    let d = '', x = -c.r() * 12;
    while (x < W) {
      const h = c.H * hh * c.r.range(0.4, 1);
      if (urban && c.r.chance(0.6)) { const w = c.r.range(8, 22); d += box(x, yb - h, w, h); if (c.r.chance(0.3)) d += `M${n(x)} ${n(yb - h)}l${n(w / 2)} ${n(-w * 0.4)}l${n(w / 2)} ${n(w * 0.4)}z`; x += w + c.r.range(1, 10); }
      else { const r = h * 0.35; d += `M${n(x - r * 0.12)} ${n(yb)}v${n(-h * 0.45)}h${n(r * 0.24)}v${n(h * 0.45)}zM${n(x - r)} ${n(yb - h + r)}a${n(r)} ${n(r)} 0 1 1 ${n(2 * r)} 0a${n(r)} ${n(r * 1.1)} 0 1 1 ${n(-2 * r)} 0z`; x += r * c.r.range(1.2, 3.5); }
    }
    s += path(d, col) + rect(0, c.hz - c.H * 0.2, W, yb - c.hz + c.H * 0.2 + 2, lin(c, [[0, P.fog, 0], [1, P.fog, fa * 0.5]]));
  }
  return s;
}
