// Stufe 3, Phase 2: Himmels- und Wetterbilder als Wetterszenen in einer passenden Kulisse (bis Phase 1 im alten
// Renderer, V3_SKIP): Gewitterzelle mit Blitz über Feldern, Dürre mit rissigem Boden, Hitze mit Straßenthermometer,
// Regenbogen gegenüber der Sonne, Sturmböen in der Allee, Unwetterfront (Böenwalze), Lieferdrohne mit Schatten. Der
// Himmel kommt in mres.sky (hinter allen Bauten), Bodenmuster in mres.ground; Dinge stehen auf dem Boden der Kulisse.
// Der Regenbogen steht gegenüber der Sonne (Mittelpunkt im Gegenpunkt), Schatten fallen in die gemeinsame Richtung.
import { mix, lighten, darken, n, dq, P, R, C, E, Ln, G, O, clamp, glow, contact, castBox } from './core.js';
import { building } from './bauten.js';
import { rq, rqd, mastFlag } from './bau3.js';
import { standing } from './figur.js';
import { FONT } from '../cue.js';

const seg = (c, a, b) => { const p = c.p(...a), q = c.p(...b); return `M${n(p[0])} ${n(p[1])}L${n(q[0])} ${n(q[1])}`; };

// ================================================================================================ Himmel
/** Wolkenmasse (Quellwolke) über x0…x1: Basis bei yb (px), Oberkante bis yt, hell beschienene Kuppen, dunkle Basis */
function cloudMass(c, r, x0, x1, yb, yt, o = {}) {
  const T = c.T, dark = o.dark ?? mix(T.cloudSh ?? '#4a5060', '#1e2430', 0.5), light = o.light ?? mix(T.cloud ?? '#e8ecf0', dark, 0.35);
  // Kuppen als sich überlappende Kreise über einer Basis; ein gemeinsamer Verlauf (hell oben, dunkel unten)
  const fill = c.lgu([[0, light], [0.5, mix(light, dark, 0.55)], [1, dark]], 0, yt, 0, yb);
  const k = Math.max(6, Math.round((x1 - x0) / 60)), rad = ((x1 - x0) / k) * 0.95;
  const hb = (yb - yt) * 0.35;
  let d = `M${n(x0 + rad)} ${n(yb)}Q${n(x0 - rad)} ${n(yb)} ${n(x0)} ${n(yb - hb)}H${n(x1)}Q${n(x1 + rad)} ${n(yb)} ${n(x1 - rad)} ${n(yb)}z`;
  for (let i = 0; i <= k; i++) {
    const t = i / k, x = x0 + (x1 - x0) * t, prof = 0.45 + 0.55 * Math.sin(Math.min(1, Math.max(0, t)) * Math.PI);
    const rr = rad * r.range(0.8, 1.25) * (0.7 + prof * 0.6), cy = Math.max(yt + rr, yb - (yb - yt) * prof + rr * 0.6);
    d += `M${n(x - rr)} ${n(cy)}a${n(rr)} ${n(rr)} 0 1 0 ${n(rr * 2)} 0a${n(rr)} ${n(rr)} 0 1 0 ${n(-rr * 2)} 0`;
  }
  let s = P(d, fill);
  if (o.anvil) {
    // Amboss: flach ausgezogene Eiskappe oben in Windrichtung
    const dir = c.wind >= 0 ? 1 : -1, xm = (x0 + x1) / 2, w = (x1 - x0) * 0.75;
    s += P(`M${n(xm - w * 0.3)} ${n(yt + 18)}Q${n(xm)} ${n(yt - 24)} ${n(xm + dir * w)} ${n(yt - 6)}Q${n(xm + dir * w * 0.6)} ${n(yt + 10)} ${n(xm + w * 0.3)} ${n(yt + 30)}z`, light, O(0.85));
  }
  return c.lite ? s : G(s, `filter="${c.blur(2)}"`);
}
/** Regenvorhang unter einer Wolke: von der Basis bis zum Horizont, schräg im Wind */
function rainCurtain(c, x0, x1, yb, col, a = 0.45) {
  const sl = (c.rainSlant ?? 0.15) * (c.hz - yb);
  let s = P(`M${n(x0)} ${n(yb)}H${n(x1)}L${n(x1 + sl)} ${n(c.hz + 2)}H${n(x0 + sl)}z`, c.lgu([[0, col, a], [1, col, a * 0.35]], 0, yb, 0, c.hz));
  let d = '';
  for (let x = x0; x < x1; x += 9) d += `M${n(x)} ${n(yb + 4)}l${n(sl)} ${n(c.hz - yb - 4)}`;
  return s + Ln(d, col, 1, O(a * 0.6));
}
/** Blitz von der Wolkenbasis (x, yb) zum Boden bei Tiefe Z (endet auf dem Boden, nicht in der Luft) */
function bolt(c, r, x, yb, Z) {
  const yg = c.p(0, 0, Z)[1];
  let d = `M${n(x)} ${n(yb)}`, xx = x, br = '';
  const k = 9;
  for (let i = 1; i <= k; i++) {
    xx += r.range(-22, 22);
    const y = yb + ((yg - yb) * i) / k;
    d += `L${n(xx)} ${n(y)}`;
    if (i === 3 || i === 5) br += `M${n(xx)} ${n(y)}l${n(r.sign() * r.range(20, 40))} ${n(r.range(20, 45))}l${n(r.range(-8, 8))} ${n(r.range(10, 20))}`;
  }
  return { s: R(0, 0, c.W, c.hz, c.rgu([[0, '#c8d4ff', 0.4], [1, '#c8d4ff', 0]], x, yb, 420, 0.8)) + Ln(d + br, '#fff6d0', 7, O(0.25) + ' stroke-linejoin="bevel"') + Ln(d, '#fffbe8', 2.4, ' stroke-linejoin="bevel"') + Ln(br, '#fffbe8', 1.2), x: xx, y: yg };
}
/** Abdunkelung des ganzen Bildes (Gewitter, Unwetter) */
const dim = (c, a, col = '#141c2c') => R(0, 0, c.W, c.H, col, O(a));

// ================================================================================================ Bausteine
/** kahler Baum mit verzweigten Ästen (Dürre): Stamm auf dem Boden */
function deadTree(c, X, Z, r, hm = 7) {
  const Y = c.ground(X, Z);
  c.foot('Baum', X, Y, Z);
  c.shadowOn(contact(c, X, Y, Z, 1.2, 1, 0.3) + castBox(c, X - 0.25, X + 0.25, Z - 0.25, Z + 0.25, hm * 0.8, Y));
  const col = c.air(c.T.night ? '#2a2420' : '#5a4636', Z, 0.8);
  let d = '';
  const branch = (x, y, ang, len, w, depth) => {
    const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
    const a = c.p(x, y, Z), b = c.p(x2, y2, Z);
    d += `<path d="M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}" stroke="${col}" stroke-width="${n(Math.max(0.6, c.sx(w, Z)))}" stroke-linecap="round"/>`;
    if (depth <= 0) return;
    for (const s2 of [-1, 1]) branch(x2, y2, ang + s2 * r.range(0.3, 0.7), len * r.range(0.6, 0.78), w * 0.62, depth - 1);
  };
  branch(X, Y, Math.PI / 2 + r.range(-0.08, 0.08), hm * 0.42, hm * 0.06, c.lite ? 3 : 4);
  return d;
}
/** Baum, der sich im Sturm biegt: Stamm gekrümmt in Windrichtung, Krone verweht */
export function bentTree(c, X, Z, r, hm = 9) {
  const Y = c.ground(X, Z), dir = c.wind >= 0 ? 1 : -1, lean = hm * r.range(0.16, 0.26);
  c.foot('Baum', X, Y, Z);
  c.shadowOn(contact(c, X, Y, Z, 1.6, 1.2, 0.3) + castBox(c, X - 1.5, X + 1.5, Z - 1, Z + 1, hm * 0.7, Y));
  const b = c.p(X, Y, Z), m = c.p(X + dir * lean * 0.3, Y + hm * 0.45, Z), t = c.p(X + dir * lean, Y + hm * 0.68, Z), w = Math.max(1, c.sx(0.35, Z));
  let s = `<path d="M${n(b[0] - w)} ${n(b[1])}Q${n(m[0] - w * 0.6)} ${n(m[1])} ${n(t[0])} ${n(t[1])}Q${n(m[0] + w * 0.6)} ${n(m[1])} ${n(b[0] + w)} ${n(b[1])}z" fill="${c.air('#4a3a2e', Z, 0.8)}"/>`;
  const leaf = c.air(c.T.snow ? '#7d8c78' : c.T.night ? '#2c4a3a' : '#4f8a4a', Z, 0.9);
  let cr = '';
  for (let i = 0; i < 7; i++) {
    const q = c.p(X + dir * (lean + r.range(-1.2, 2.6)), Y + hm * r.range(0.62, 0.95), Z), rr = c.sx(hm * r.range(0.14, 0.22), Z);
    cr += `M${n(q[0] - rr * 1.3)} ${n(q[1])}a${n(rr * 1.3)} ${n(rr)} 0 1 0 ${n(rr * 2.6)} 0a${n(rr * 1.3)} ${n(rr)} 0 1 0 ${n(-rr * 2.6)} 0`;
  }
  s += P(cr, c.lgu([[0, lighten(leaf, 0.12)], [1, darken(leaf, 0.2)]], 0, c.p(0, Y + hm, Z)[1], 0, c.p(0, Y + hm * 0.55, Z)[1]));
  return s;
}
/** Straßenthermometer: Mast mit Anzeigetafel (Ziffern), Fuß auf dem Boden */
function thermometer(c, X, Z, deg) {
  const Y = c.ground(X, Z);
  c.foot('Thermometer', X, Y, Z);
  c.dim('Anzeigemast', X, Y, Z, Y + 3.6);
  c.shadowOn(contact(c, X, Y, Z, 0.5, 0.5, 0.3) + castBox(c, X - 0.7, X + 0.7, Z - 0.1, Z + 0.1, 3.6, Y));
  let s = rq(c, X - 0.06, Y, X + 0.06, Y + 2.6, Z, c.air('#4a4e56', Z, 0.6));
  s += rq(c, X - 0.75, Y + 2.5, X + 0.75, Y + 3.6, Z, c.air('#2a2c30', Z, 0.6)) + rq(c, X - 0.68, Y + 2.57, X + 0.68, Y + 3.53, Z, '#14100c');
  const [x, y] = c.p(X, Y + 2.72, Z), fs = c.sx(0.78, Z);
  if (fs > 4) s += `<text x="${n(x)}" y="${n(y)}" text-anchor="middle" font-size="${n(fs)}" font-weight="800" ${FONT} fill="#ff6a2a">${deg}°</text>`;
  const g = c.p(X, Y + 3.05, Z);
  s += glow({ ...c, L: 3 }, g[0], g[1], Math.max(6, c.sx(1.2, Z)), '#ff6a2a', '#ffb070', 0.6);
  return s;
}
/** Sonnenschirm: Stange im Ständer auf dem Boden, Schirm in 2,3 m */
function parasol(c, X, Z, col) {
  const Y = c.ground(X, Z);
  c.foot('Sonnenschirm', X, Y, Z);
  const top = c.p(X, Y + 2.4, Z), base = c.p(X, Y, Z), rw = c.sx(1.4, Z), rh = c.sx(0.45, Z);
  c.shadowOn(c.shA ? E(...c.p(X + c.shadowV[0] * 2.2, Y, Z + c.shadowV[1] * 2.2), rw, Math.max(2, rw * 0.25), c.shCol) : '');
  return Ln(`M${n(base[0])} ${n(base[1])}L${n(top[0])} ${n(top[1])}`, '#5a5e66', Math.max(1, c.sx(0.05, Z))) + E(base[0], base[1], c.sx(0.25, Z), c.sx(0.06, Z), '#3a3c42')
    + P(`M${n(top[0] - rw)} ${n(top[1] + rh)}Q${n(top[0])} ${n(top[1] - rh * 1.2)} ${n(top[0] + rw)} ${n(top[1] + rh)}z`, c.air(c.shade(col, [0, 1, 0]), Z, 0.6));
}
/** Lieferdrohne in der Luft (X, Yd, Z): Rumpf, vier Arme mit Rotorkreisen, Paket am Seil; Schatten senkrecht in Lichtrichtung */
function drone(c, X, Yd, Z, col) {
  if (c.shA) { const [dx, dz] = c.shadowV, g = c.p(X + dx * Yd, c.ground(X, Z), Z + dz * Yd), w = c.sx(0.9, Z + dz * Yd); c.shadowOn(E(g[0], g[1], w, Math.max(1.5, w * 0.22), c.shCol)); }
  const [x, y] = c.p(X, Yd, Z), k = c.sx(1, Z);
  let s = '';
  for (const sd of [-1, 1]) {
    const ax = x + sd * 0.62 * k;
    s += Ln(`M${n(x)} ${n(y)}L${n(ax)} ${n(y - 0.05 * k)}`, '#2a2c30', Math.max(1, 0.06 * k));
    s += Ln(`M${n(ax)} ${n(y - 0.05 * k)}V${n(y - 0.14 * k)}`, '#2a2c30', Math.max(1, 0.04 * k));
    s += E(ax, y - 0.15 * k, 0.32 * k, 0.05 * k, '#9aa0a8', O(0.45)) + E(ax, y - 0.15 * k, 0.32 * k, 0.05 * k, 'none', ` stroke="#5a5e66" stroke-width="${n(Math.max(0.5, 0.01 * k))}" opacity=".6"`);
  }
  s += `<rect x="${n(x - 0.22 * k)}" y="${n(y - 0.1 * k)}" width="${n(0.44 * k)}" height="${n(0.16 * k)}" rx="${n(0.06 * k)}" fill="${col}"/>`;
  s += C(x + 0.12 * k, y + 0.02 * k, Math.max(0.6, 0.025 * k), '#ff4a3a');
  // Paket am Seil
  const py = y + 0.9 * k;
  s += Ln(`M${n(x)} ${n(y + 0.06 * k)}V${n(py)}`, '#3a3a40', Math.max(0.5, 0.012 * k));
  s += R(x - 0.2 * k, py, 0.4 * k, 0.3 * k, c.air('#c89a62', Z, 0.5)) + R(x - 0.02 * k, py, 0.04 * k, 0.3 * k, '#e8d8b0', O(0.8));
  return s;
}

// ================================================================================================ Szenen
export function stormScene(c, p, pl, r) {
  const T = c.T, W = c.W, sr = r.fork('zelle');
  const side = pl.x < W / 2 ? 1 : -1, x0 = side > 0 ? W * 0.3 : -W * 0.1, x1 = side > 0 ? W * 1.1 : W * 0.7;
  const yb = c.hz - sr.range(70, 110), yt = 20;
  let sky = T.wx === 'storm' ? '' : dim(c, 0.12);
  sky += cloudMass(c, sr, x0, x1, yb, yt, { anvil: true, dark: '#232a38', light: T.night ? '#4a5266' : mix(T.cloud ?? '#e8ecf0', '#8a94a8', 0.3) });
  sky += rainCurtain(c, (x0 + x1) / 2, x1 - 60, yb, T.night ? '#3a4458' : '#5a6478');
  const b = bolt(c, sr, side > 0 ? W * sr.range(0.45, 0.62) : W * sr.range(0.38, 0.55), yb, sr.range(600, 1400));
  sky += b.s;
  // Hof mit Scheune und Baum, Sturmlicht von der Seite
  const items = [], br = r.fork('hof');
  items.push({ z: pl.Z, f: () => building(c, { x0: pl.X - 5, x1: pl.X + 5, z0: pl.Z, z1: pl.Z + 8, Y: c.ground(pl.X, pl.Z), h: 4.2, kind: 'haus', gable: 3.2, col: br.pick(['#9a4a3a', '#a85a42', '#8a5a40']) }, br) });
  const tx = pl.X + side * -8, tz = pl.Z + 2;
  items.push({ z: tz, f: () => bentTree(c, tx, tz, br.fork('baum'), 11) });
  return { items, sky, front: T.wx === 'storm' ? '' : dim(c, 0.1), people: 0 };
}
function droughtScene(c, p, pl, r) {
  const T = c.T, cr = r.fork('risse');
  const dry = T.snow ? '#e6ebf0' : '#c8a870';
  const fz = (z) => ((c.W / 2 + 80) * z) / c.f;
  const zEnd = Math.max(30, pl.Z + 12);
  let ground = P(dq([c.p(-fz(1.5), 0, 1.5), c.p(fz(1.5), 0, 1.5), c.p(fz(zEnd), 0, zEnd), c.p(-fz(zEnd), 0, zEnd)]), c.lgu([[0, c.air(c.shade(dry, [0, 1, 0]), zEnd)], [1, darken(c.shade(dry, [0, 1, 0]), 0.08)]], 0, c.p(0, 0, zEnd)[1], 0, c.H));
  // Trockenrisse: Netz aus verschobenen Gitterpunkten auf dem Boden (Zellen wachsen mit der Tiefe)
  const rows = [];
  for (let z = 1.6; z < zEnd; z *= 1.14) rows.push(z);
  const cols = c.lite ? 16 : 26;
  const pt = rows.map((z) => Array.from({ length: cols + 1 }, (_, i) => [(-1 + (2 * i) / cols) * fz(z) + cr.range(-0.3, 0.3) * fz(z) / cols, z * cr.range(0.97, 1.03)]));
  let d = '';
  for (let j = 0; j < rows.length; j++) for (let i = 0; i <= cols; i++) {
    const [x, z] = pt[j][i];
    if (i < cols && cr() < 0.85) d += seg(c, [x, 0, z], [pt[j][i + 1][0], 0, pt[j][i + 1][1]]);
    if (j + 1 < rows.length && cr() < 0.85) d += seg(c, [x, 0, z], [pt[j + 1][i][0], 0, pt[j + 1][i][1]]);
  }
  ground += Ln(d, darken(dry, 0.42), 1.1, O(T.snow ? 0.2 : 0.55));
  // verdorrte Pflanzenreihen seitlich
  let st = '';
  const sd = pl.x < c.W / 2 ? 1 : -1;
  for (let k = 0; k < 6; k++) { const X = pl.X + sd * (pl.hw + 3 + k * 1.6); for (let z = 3; z < zEnd; z *= 1.16) { const a = c.p(X, 0, z), b = c.p(X + cr.range(-0.2, 0.2), cr.range(0.4, 0.8), z); st += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; } }
  ground += Ln(st, c.air('#a88a4a', 10), 1.2, O(0.8));
  const items = [{ z: pl.Z, f: () => deadTree(c, pl.X, pl.Z, r.fork('baum'), 7.5) }];
  const front = T.night ? '' : R(0, 0, c.W, c.H, c.lgu([[0, '#ffb060', 0.1], [0.5, '#ffc070', 0.04], [1, '#c08040', 0.1]], 0, 0, 0, c.H));
  const sky = T.night || T.diffuse ? '' : R(0, 0, c.W, c.hz + 6, c.lgu([[0, '#fff0d0', 0], [1, '#f0d8a8', 0.45]], 0, 0, 0, c.hz));
  return { items, ground, sky, front, people: 0 };
}
function heatScene(c, p, pl, r) {
  const T = c.T, deg = r.int(36, 41), items = [];
  items.push({ z: pl.Z, f: () => thermometer(c, pl.X, pl.Z, deg) });
  const sd = pl.x < c.W / 2 ? 1 : -1, px = pl.X + sd * 3.2, pz = pl.Z + 1.2;
  items.push({ z: pz, f: () => parasol(c, px, pz, r.pick(['#d8483a', '#f0b030', '#2f8a9a', '#f2efe6'])) });
  const hr = r.fork('menschen');
  for (let i = 0; i < 2; i++) { const Z = pz + 0.2 + i * 0.3, X = px + (i - 0.5) * 0.9; items.push({ z: Z, f: () => standing(c, X, Z, hr.fork(`m${i}`), { hands: i ? [[-6, 62], [9, 90]] : [[-10, 50], [10, 50]], coat: hr.pick(['#f2efe6', '#e8d8a8', '#9ac8d8', '#f0a8a0']) }) }); }
  // Flimmern über dem Boden und gleißendes Licht
  let sh = '';
  const fr = r.fork('flimmern');
  for (let i = 0; i < (c.lite ? 10 : 22); i++) { const y = c.hz + fr.range(2, 40), x = fr.range(0, c.W), w = fr.range(40, 140); sh += `M${n(x)} ${n(y)}q${n(w / 4)} -3 ${n(w / 2)} 0t${n(w / 2)} 0`; }
  const front = Ln(sh, '#fff4dc', 1.4, O(0.35)) + (T.night ? '' : R(0, 0, c.W, c.H, c.lgu([[0, '#fff0c0', 0.22], [0.45, '#ffe0a0', 0.06], [1, '#ffb070', 0.08]], 0, 0, 0, c.H)));
  return { items, front, people: 2 };
}
export function rainbowScene(c, p, pl, r) {
  const T = c.T, W = c.W, sp = c.sunScreen;
  // Gegenpunkt der Sonne: liegt unter dem Horizont, der Bogen steht auf der der Sonne abgewandten Seite
  const sunOn = sp[1] < c.hz && sp[0] > 0 && sp[0] < W;
  const cx = clamp(sunOn ? W - sp[0] : W * (c.side > 0 ? 0.32 : 0.68), W * 0.2, W * 0.8);
  const cy = c.hz + clamp(sunOn ? c.hz - sp[1] : 120, 60, 260);
  const Rr = cy - c.hz * r.range(0.18, 0.3);
  const cols = ['#ff4a3a', '#ff9a2a', '#ffe23a', '#4ac85a', '#3a8aff', '#7a4aff'];
  const bw = Rr * 0.012;
  let arcs = '';
  cols.forEach((col, i) => { const rr = Rr - i * bw; arcs += `<path d="M${n(cx - rr)} ${n(cy)}A${n(rr)} ${n(rr)} 0 0 1 ${n(cx + rr)} ${n(cy)}" stroke="${col}" stroke-width="${n(bw * 1.15)}" fill="none"/>`; });
  // Nebenbogen außen, schwächer und mit umgekehrter Farbfolge
  cols.slice().reverse().forEach((col, i) => { const rr = Rr * 1.32 - i * bw * 0.9; arcs += `<path d="M${n(cx - rr)} ${n(cy)}A${n(rr)} ${n(rr)} 0 0 1 ${n(cx + rr)} ${n(cy)}" stroke="${col}" stroke-width="${n(bw)}" fill="none" opacity=".35"/>`; });
  const inner = C(cx, cy, Rr - bw * 6, '#ffffff', O(0.07));
  const cl = c.clip(`M0 0H${W}V${n(c.hz + 2)}H0z`);
  let sky = G(inner + G(arcs, c.lite ? 'opacity=".42"' : `opacity=".42" filter="${c.blur(1.2)}"`), `clip-path="${cl}"`);
  // abziehender Schauer auf der Bogenseite
  const xr = cx + (cx < W / 2 ? -1 : 1) * Rr * 0.4;
  sky = rainCurtain(c, xr - 160, xr + 160, c.hz - 140, T.night ? '#3a4458' : '#6a7488', 0.25) + sky;
  // Menschen von hinten, schauen zum Bogen
  const items = [], hr = r.fork('menschen');
  for (let i = 0; i < 3; i++) { const Z = pl.Z + hr.range(0, 1.2), X = pl.X + (i - 1) * hr.range(0.8, 1.1); items.push({ z: Z, f: () => standing(c, X, Z, hr.fork(`m${i}`), { back: true, hands: i === 1 ? [[-11, 49], [8, 104]] : undefined }) }); }
  return { items, sky, people: 1 };
}
function gustScene(c, p, pl, r) {
  const items = [], dir = c.wind >= 0 ? 1 : -1, tr = r.fork('allee');
  for (let z = pl.Z; z < pl.Z + pl.d; z += 7) for (const sd of [-1, 1]) {
    const X = pl.X + sd * 4.5, Z = z + tr.range(-0.5, 0.5), rr = tr.fork(`b${sd}${n(z)}`);
    items.push({ z: Z, f: () => bentTree(c, X, Z, rr, tr.range(8, 10.5)) });
  }
  // Mensch mit umgeschlagenem Schirm, gegen den Wind gelehnt
  const hz = Math.max(pl.Z - 3, 5), hx = pl.X - dir * 1.5;
  items.push({ z: hz, f: () => {
    let s = standing(c, hx, hz, r.fork('mensch'), { hands: [[-dir * 4, 70], [dir * 10, 96]], dir: -dir });
    const h = c.p(hx + dir * 0.3, 1.75, hz), w = c.sx(0.55, hz);
    s += Ln(`M${n(h[0])} ${n(h[1])}l${n(dir * w * 0.3)} ${n(-w * 0.8)}`, '#2a2c30', Math.max(0.6, c.sx(0.025, hz)));
    s += P(`M${n(h[0] + dir * w * 0.3 - w)} ${n(h[1] - w * 1.5)}Q${n(h[0] + dir * w * 0.3)} ${n(h[1] - w * 0.6)} ${n(h[0] + dir * w * 0.3 + w)} ${n(h[1] - w * 1.5)}L${n(h[0] + dir * w * 0.3)} ${n(h[1] - w * 0.8)}z`, '#2f3a5a');
    return s;
  } });
  // abgebrochener Ast auf dem Weg
  const az = pl.Z + 2;
  items.push({ z: az, f: () => { c.foot('Ast', pl.X, 0, az); return Ln(seg(c, [pl.X - 1.4, 0.08, az], [pl.X + 1.2, 0.12, az + 0.5]) + seg(c, [pl.X, 0.1, az + 0.2], [pl.X + 0.5, 0.5, az + 0.4]), c.air('#4a3a2e', az, 0.7), Math.max(1, c.sx(0.12, az))); } });
  // Windfahnen, fliegendes Laub
  const lr = r.fork('laub');
  let lv = '', ws = '';
  for (let i = 0; i < (c.lite ? 24 : 50); i++) { const x = lr.range(0, c.W), y = lr.range(c.hz - 200, c.H - 40), sz = lr.range(2, 5); lv += `M${n(x)} ${n(y)}l${n(sz)} ${n(-sz * 0.4)}l${n(-sz * 0.3)} ${n(sz * 0.8)}z`; }
  for (let i = 0; i < 12; i++) { const x = lr.range(-100, c.W), y = lr.range(c.hz - 150, c.H - 60), w = lr.range(120, 300); ws += `M${n(x)} ${n(y)}q${n(dir * w / 2)} ${n(-8)} ${n(dir * w)} ${n(4)}`; }
  const front = P(lv, c.T.snow ? '#e8ecf0' : '#7a8a3a', O(0.85)) + Ln(ws, '#ffffff', 1.2, O(0.2));
  return { items, front, people: 1 };
}

/**
 * Windhose in der Ferne: dunkle Wolkenwand (Mesozyklone) mit herabhängendem, leicht geschwungenem Trichter, der am
 * Horizont den Boden berührt; dort wirbelt eine Staub- und Trümmerwolke. Der Himmel um die Wolke ist abgedunkelt.
 */
export function funnel(c, r, dir, xb0) {
  const T = c.T, W = c.W, hz = c.hz;
  const xb = xb0 ?? W * (r.chance(0.5) ? r.range(0.18, 0.3) : r.range(0.7, 0.82)), yb = Math.max(hz * 0.3, hz - Math.min(hz * 0.66, W * 0.26));
  const dark = T.night ? '#1a1e28' : '#3a4050', mid = T.night ? '#2a303c' : mix(T.cloudSh ?? '#6a7080', '#4a5262', 0.5);
  // Abdunkelung des Himmels und dunkle Wolkenwand über die ganze Breite
  let s = R(0, 0, W, hz, c.lgu([[0, '#1e2430', 0.6], [0.6, '#2a3040', 0.4], [1, '#4a5248', 0.3]], 0, 0, 0, hz));
  // Wolkenbasis mit zerfranster Unterkante, über dem Trichter eine abgesenkte Wolkenwand
  let wb = `M0 0H${n(W)}V${n(yb - 10)}`;
  for (let x = W; x > 0; x -= W / 16) wb += `Q${n(x - W / 32)} ${n(yb + r.range(-4, 14))} ${n(x - W / 16)} ${n(yb - r.range(4, 12))}`;
  s += P(wb + 'z', c.lgu([[0, mid], [0.75, mix(mid, dark, 0.6)], [1, dark]], 0, 0, 0, yb + 10));
  const xw = xb - dir * W * 0.045;
  const wc = mix(mid, dark, 0.85);
  s += E(xw, yb - 2, W * 0.12, W * 0.03, wc) + E(xw + dir * W * 0.012, yb + W * 0.016, W * 0.07, W * 0.026, wc) + E(xw + dir * W * 0.02, yb + W * 0.03, W * 0.04, W * 0.018, dark);
  // Trichter: oben breit (Wolkenkragen), unten schmal, S-förmig im Wind geneigt
  const top = W * r.range(0.07, 0.1), bot = W * r.range(0.008, 0.014), xt = xb - dir * W * r.range(0.03, 0.06), yg = hz + 2;
  const k = 14, L = [], Rr = [];
  for (let i = 0; i <= k; i++) {
    const t = i / k, y = yb + (yg - yb) * t, w = bot + (top - bot) * (1 - t) ** 2.2;
    const x = xt + (xb - xt) * t + dir * Math.sin(t * Math.PI) * W * 0.025;
    L.push([x - w / 2, y]); Rr.push([x + w / 2, y]);
  }
  const d = `M${L.map((q) => `${n(q[0])} ${n(q[1])}`).join('L')}L${Rr.reverse().map((q) => `${n(q[0])} ${n(q[1])}`).join('L')}z`;
  const fc = T.night ? '#2c323e' : T.wx ? '#2e343e' : mix('#4a505e', T.haze ?? '#9aa4b0', 0.2);
  s += P(d, c.lgu([[0, dark], [0.6, fc], [1, lighten(fc, 0.12)]], 0, yb, 0, yg));
  // Wirbelstreifen im Trichter (feine helle Bögen)
  let st = '';
  for (let i = 1; i < k; i += 2) { const a = L[i], b = Rr[k - i]; st += `M${n(a[0])} ${n(a[1])}Q${n((a[0] + b[0]) / 2)} ${n(a[1] + (b[0] - a[0]) * 0.12)} ${n(b[0])} ${n(b[1] - 2)}`; }
  s += Ln(st, lighten(fc, 0.25), 1, O(0.35));
  // Staub- und Trümmerwolke am Fuß
  const dc = T.snow ? '#c8ccd2' : '#8a7a62';
  let dd = '';
  for (let i = 0; i < 9; i++) { const rr = W * r.range(0.008, 0.02), x = xb + r.range(-W * 0.035, W * 0.035), y = yg - rr * r.range(0.3, 1.4); dd += `M${n(x - rr)} ${n(y)}a${n(rr)} ${n(rr)} 0 1 0 ${n(rr * 2)} 0a${n(rr)} ${n(rr)} 0 1 0 ${n(-rr * 2)} 0`; }
  s += P(dd, c.air(dc, 300, 0.5), O(0.8));
  let deb = '';
  for (let i = 0; i < 14; i++) { const x = xb + r.range(-W * 0.06, W * 0.06), y = yg - r.range(4, W * 0.07), z = r.range(1, 2.6); deb += `M${n(x)} ${n(y)}h${n(z)}v${n(z * 0.6)}h${n(-z)}z`; }
  s += P(deb, '#2a2620', O(0.7));
  if (c.hooks && c.hooks.length < 150) c.hooks.push({ t: 'smoke', x: xb, y: yg - W * 0.02, r: W * 0.02, col: dc });
  return c.lite ? s : G(s, `filter="${c.blur(0.6)}"`);
}
function frontScene(c, p, pl, r) {
  const T = c.T, W = c.W, fr = r.fork('front');
  // Böenwalze: dunkles, waagerecht gestaffeltes Wolkenband tief über dem Horizont, darunter heller Streifen und Regen
  const y0 = c.hz - fr.range(150, 210), y1 = c.hz - fr.range(60, 90);
  let sky = dim(c, T.night ? 0.05 : 0.15);
  const dark = T.night ? '#1a2030' : '#2e3646', mid = T.night ? '#2a3244' : '#56607a';
  sky += P(`M-20 ${n(y0 - 160)}H${W + 20}V${n(y0 + 20)}Q${n(W * 0.7)} ${n(y0 + 50)} ${n(W * 0.5)} ${n(y0 + 30)}T-20 ${n(y0 + 40)}z`, c.lgu([[0, darken(dark, 0.15)], [1, dark]], 0, y0 - 160, 0, y0 + 40));
  for (let i = 0; i < 4; i++) {
    const y = y0 + 20 + i * ((y1 - y0) / 4), col = mix(dark, mid, i / 4);
    let d = `M-20 ${n(y)}`;
    for (let x = -20; x <= W + 40; x += 80) d += `Q${n(x + 40)} ${n(y + fr.range(10, 24))} ${n(x + 80)} ${n(y + fr.range(-4, 6))}`;
    d += `L${W + 40} ${n(y - 30)}H-20z`;
    sky += P(d, col);
  }
  sky += R(0, y1, W, c.hz - y1 + 4, c.lgu([[0, mix(mid, '#c8c0a8', 0.35)], [1, mix(mid, '#e0d8c0', 0.5)]], 0, y1, 0, c.hz), O(0.6));
  sky += rainCurtain(c, W * fr.range(0.05, 0.4), W * fr.range(0.6, 0.95), y1 + 6, T.night ? '#2a3244' : '#4a546a', 0.4);
  if (!c.lite) sky = G(sky, `filter="${c.blur(1.2)}"`);
  const items = [], cols = ['#2f5d8a', '#b8413c', '#c98a2b'];
  for (let i = 0; i < 3; i++) { const X = pl.X + (i - 1) * 2.2, Z = pl.Z; items.push({ z: Z, f: () => mastFlag(c, X, c.ground(X, Z), Z, 8, cols[i]) }); }
  return { items, sky, front: T.night ? '' : dim(c, 0.08), people: 3 };
}
function droneScene(c, p, pl, r) {
  const items = [], X = pl.X, Z = pl.Z;
  const col = r.pick(['#e8e4dc', '#2f5d8a', '#c98a2b']);
  // Landeplatz-Markierung auf dem Boden, Empfängerin winkt
  const ground = (() => { const pts = []; for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; pts.push(c.p(X + Math.cos(a) * 1.4, c.ground(X, Z + 1.4), Z + 1.4 + Math.sin(a) * 1.4)); } return P(dq(pts), 'none', ` stroke="#f2efe6" stroke-width="${n(Math.max(1, c.sx(0.12, Z)))}" opacity=".8"`) + Ln(seg(c, [X - 0.6, c.ground(X, Z), Z + 1.4], [X + 0.6, c.ground(X, Z), Z + 1.4]) + seg(c, [X, c.ground(X, Z), Z + 0.8], [X, c.ground(X, Z), Z + 2]), '#f2efe6', Math.max(1, c.sx(0.12, Z)), O(0.8)); })();
  const hx = X + r.sign() * 2.2, hz = Z + 1.2;
  items.push({ z: hz, f: () => standing(c, hx, hz, r.fork('empf'), { back: true, hands: [[-11, 49], [9, 104]] }) });
  // Drohne nah vor der Kamera knapp über Augenhöhe (vor dem Himmel), ihr Schatten fällt in Lichtrichtung auf den Platz
  const Zd = clamp(Z * 0.45, 5, 9), Yh = c.camY + r.range(0.6, 1.6), Xd = X + (hx - X) * 0.3;
  items.push({ z: Zd, f: () => drone(c, Xd, Yh, Zd, col) });
  return { items, ground, people: 2 };
}

// ================================================================================================ Verzeichnis
const TF = { wide: 0.5, close: 0.54, low: 0.38, high: 0.6 };
export const WX_M = {
  'wetter:gewitter': { dims: { w: 10, h: 7, d: 8 }, frac: 0.45, fit: false, tf: { wide: 0.3, close: 0.34, low: 0.2, high: 0.4 }, build: stormScene },
  'wetter:duerre': { dims: { w: 8, h: 7.5, d: 4 }, frac: 0.9, fit: false, tf: TF, pre: (c, p, pl) => { pl.dry = true; }, build: droughtScene },
  'wetter:hitze': { dims: { w: 5, h: 3.6, d: 2 }, frac: 0.75, fit: false, tf: TF, build: heatScene },
  'wetter:regenbogen': { dims: { w: 4, h: 1.8, d: 2 }, frac: 0.5, fit: false, tf: { wide: 0.45, close: 0.5, low: 0.32, high: 0.55 }, build: rainbowScene },
  'wetter:windhose': { dims: { w: 12, h: 10, d: 32 }, frac: 1.0, fit: false, center: true, tf: { wide: 0.42, close: 0.46, low: 0.3, high: 0.52 }, build: gustScene },
  'krise:unwetterfront': { fam: 'wasser', dims: { w: 7, h: 8, d: 2 }, frac: 0.5, fit: false, tf: { wide: 0.4, close: 0.45, low: 0.3, high: 0.5 }, build: frontScene },
  'technik:drohne': { dims: { w: 6, h: 9, d: 3 }, frac: 0.7, fit: false, tf: TF, build: droneScene },
};
