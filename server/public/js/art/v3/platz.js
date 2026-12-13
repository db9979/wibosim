// Stufe 3: Leben auf Plätzen und Vorplätzen (Stadt, Bankenviertel, Firmensitze). Ein leerer grauer Platz wirkt kahl;
// hier bekommt er Struktur und Tiefe, ohne die Sichtachse zum Hauptmotiv zu verstellen: Platten in leicht wechselnden
// Tönen, Bänder aus dunklem Granit, eine Rinne, Schattenflecken von Bäumen außerhalb des Bildes (Licht und Schatten
// im Vordergrund), am Bildrand vorn eine Litfaßsäule mit erfundenen Plakaten, ein Fahrradständer oder ein Kiosk,
// Tauben auf dem Pflaster und Laub. Alles steht auf dem Boden (Bodenprüfung) und hängt nur vom Plan ab.
import { mix, lighten, darken, n, dq, P, R, C, E, Ln, G, O, contact } from './core.js';
import { textAt } from './bau3.js';

/** Bodenpunkt als Bildpunkt */
const fq = (c, x0, x1, z0, z1, Y = 0) => dq([c.p(x0, Y, z0), c.p(x1, Y, z0), c.p(x1, Y, z1), c.p(x0, Y, z1)]);

/**
 * Bodengestaltung des Platzes (Text für die Bodenebene) zwischen der Kamera und zEnd; paveC: Pflasterfarbe
 */
export function plazaGround(c, r, zEnd, paveC, Y = 0) {
  const T = c.T;
  if (T.snow) return '';
  let lt = '', dk = '';
  // Platten in wechselnden Tönen (2,5-m-Raster wie die Fugen)
  for (let z = 2.5; z < Math.min(zEnd, c.lite ? 22 : 36); z += 2.5) for (let x = -2.5 * Math.ceil((c.W * 0.55 * z) / c.f / 2.5); x < (c.W * 0.55 * z) / c.f; x += 2.5) {
    const v = r();
    if (v < 0.07) lt += fq(c, x, x + 2.5, z, z + 2.5, Y); else if (v > 0.93) dk += fq(c, x, x + 2.5, z, z + 2.5, Y);
  }
  let s = P(lt, lighten(paveC, 0.07), O(0.55)) + P(dk, darken(paveC, 0.07), O(0.55));
  // Granitbänder quer über den Platz und eine Rinne längs
  let band = '';
  for (let z = 7.5; z < zEnd - 2; z += r.pick([10, 12.5, 15])) band += fq(c, -60, 60, z, z + 0.6, Y);
  s += P(band, darken(paveC, 0.24), O(0.7));
  const xr = r.pick([-1, 1]) * r.range(4, 7);
  s += P(fq(c, xr - 0.15, xr + 0.15, 1.5, zEnd, Y), darken(paveC, 0.3), O(0.6));
  // Laub bzw. Papierschnipsel
  let lv = '';
  for (let i = 0; i < 16; i++) {
    const Z = r.range(3, Math.min(30, zEnd)), X = r.range(-1, 1) * (c.W / 2 * Z / c.f), [x, y] = c.p(X, Y, Z), w = Math.max(0.8, c.sx(0.1, Z));
    lv += `M${n(x - w)} ${n(y)}l${n(w)} ${n(-w * 0.4)}l${n(w)} ${n(w * 0.4)}l${n(-w)} ${n(w * 0.3)}z`;
  }
  s += P(lv, T.tod === 'day' || T.tod === 'dawn' ? '#a8823a' : '#7a6a4a', O(0.5));
  return s;
}

/** Schattenflecken von Bäumen außerhalb des Bildes über dem Vordergrund (nur bei Sonne) */
export function dappled(c, r) {
  const T = c.T;
  if (T.diffuse || T.night) return '';
  let d = '';
  for (const sd of r.chance(0.5) ? [-1, 1] : [r.sign()]) {
    const cx = sd < 0 ? c.W * r.range(0, 0.15) : c.W * r.range(0.85, 1), cy = c.H * r.range(0.9, 1.02);
    for (let i = 0; i < 22; i++) {
      const x = cx + r.range(-1, 1) * c.W * 0.2, y = cy + r.range(-1, 0.4) * c.H * 0.1, rx = r.range(18, 60);
      d += `M${n(x - rx)} ${n(y)}a${n(rx)} ${n(rx * 0.22)} 0 1 0 ${n(2 * rx)} 0a${n(rx)} ${n(rx * 0.22)} 0 1 0 ${n(-2 * rx)} 0z`;
    }
  }
  return G(P(d, c.shCol), `opacity="${n(0.1 + (c.shA ?? 0.3) * 0.25)}"` + (c.lite ? '' : ` filter="${c.blur(6)}"`));
}

/** Litfaßsäule mit erfundenen Plakaten (Fuß X, Z) */
export function adColumn(c, X, Z, r) {
  const Y = c.ground(X, Z);
  c.foot('Litfaßsäule', X, Y, Z);
  c.dim('Litfaßsäule', X, Y, Z, Y + 3.2);
  const a = c.p(X - 0.6, Y + 2.8, Z), b = c.p(X + 0.6, Y, Z), w = b[0] - a[0], h = b[1] - a[1];
  const L = c.side > 0;
  let s = c.shadowOn(contact(c, X, Y, Z, 1.6, 1.2, 0.4));
  s += R(a[0], a[1], w, h, c.lgu([[0, L ? '#5a5e66' : '#c8ccd2'], [0.5, '#e8e8e4'], [1, L ? '#c8ccd2' : '#5a5e66']], a[0], 0, b[0], 0));
  // Plakate: farbige Felder mit Kreisen und Streifen, darunter Zeilen
  const cols = [c.pal.a1, '#2f5d8a', '#f2c14e', '#1f7a5a', '#c0262d', '#6b4f7a'];
  for (let i = 0; i < 3; i++) {
    const x0 = a[0] + w * (0.06 + i * 0.31), pw = w * 0.28, y0 = a[1] + h * 0.1, ph = h * 0.62;
    const col = cols[(i + r.int(0, 5)) % cols.length];
    s += R(x0, y0, pw, ph, col) + C(x0 + pw / 2, y0 + ph * 0.35, pw * 0.28, lighten(col, 0.35), O(0.8)) + R(x0 + pw * 0.12, y0 + ph * 0.72, pw * 0.76, ph * 0.06, '#ffffff', O(0.85)) + R(x0 + pw * 0.12, y0 + ph * 0.82, pw * 0.5, ph * 0.04, '#ffffff', O(0.6));
  }
  // Schattenseite des Zylinders darüber
  s += R(a[0], a[1], w, h, c.lgu([[0, '#000', L ? 0.35 : 0], [0.45, '#000', 0], [1, '#000', L ? 0 : 0.35]], a[0], 0, b[0], 0));
  const t = c.p(X - 0.7, Y + 3.2, Z), t2 = c.p(X + 0.7, Y + 2.8, Z);
  s += `<path d="M${n(t[0])} ${n(t2[1])}Q${n((t[0] + t2[0]) / 2)} ${n(t[1] - (t2[1] - t[1]) * 0.6)} ${n(t2[0])} ${n(t2[1])}z" fill="#3a5a4a"/>` + R(t[0], t2[1], t2[0] - t[0], Math.max(1, h * 0.03), '#2a4a3a');
  s += R(a[0] - w * 0.04, b[1] - h * 0.06, w * 1.08, h * 0.06, '#3a5a4a');
  return s;
}
/** Fahrradständer mit Rädern (Fuß X, Z), Räder seitlich gesehen nebeneinander */
export function bikes(c, X, Z, r) {
  const Y = c.ground(X, Z);
  let s = '';
  const k = 3;
  for (let i = 0; i < k; i++) {
    const x = X + (i - (k - 1) / 2) * 1.9;
    c.foot('Fahrrad', x, Y, Z);
    if (r() < 0.2) continue;
    const g = c.p(x, Y, Z), rr = c.sx(0.34, Z), lw = Math.max(0.6, c.sx(0.03, Z)), col = r.pick(['#c0262d', '#2f5d8a', '#2a2d34', '#e8b04a', '#1f7a5a']);
    const a = [g[0] - rr * 1.55, g[1] - rr], b = [g[0] + rr * 1.55, g[1] - rr];
    s += c.shadowOn(contact(c, x, Y, Z, 1.8, 0.4, 0.3));
    s += C(a[0], a[1], rr, 'none', ` stroke="#1a1c20" stroke-width="${n(lw * 1.5)}"`) + C(b[0], b[1], rr, 'none', ` stroke="#1a1c20" stroke-width="${n(lw * 1.5)}"`);
    // Rahmen: Dreieck, Sattel, Lenker
    const sx = g[0] - rr * 0.4, sy = g[1] - rr * 2.1, hx = g[0] + rr * 1.1, hy = g[1] - rr * 2.2;
    s += Ln(`M${n(a[0])} ${n(a[1])}L${n(g[0])} ${n(g[1] - rr)}L${n(sx)} ${n(sy)}L${n(a[0])} ${n(a[1])}M${n(g[0])} ${n(g[1] - rr)}L${n(hx - rr * 0.1)} ${n(hy + rr * 0.3)}L${n(sx)} ${n(sy)}M${n(b[0])} ${n(b[1])}L${n(hx)} ${n(hy)}`, col, lw);
    s += Ln(`M${n(sx - rr * 0.25)} ${n(sy - lw)}h${n(rr * 0.5)}M${n(hx - rr * 0.2)} ${n(hy)}h${n(rr * 0.4)}`, '#1a1c20', lw * 1.4);
  }
  // Bügel
  const a = c.p(X - 2.9, Y + 0.7, Z), b = c.p(X + 2.9, Y, Z);
  s = Ln(`M${n(a[0])} ${n(b[1])}V${n(a[1])}H${n(b[0])}V${n(b[1])}`, '#7a828c', Math.max(0.8, c.sx(0.04, Z))) + s;
  return s;
}
/** Zeitungskiosk mit Markise und Auslage (Fuß X, Z) */
export function kiosk(c, X, Z, r) {
  const Y = c.ground(X, Z);
  c.foot('Kiosk', X, Y, Z);
  const a = c.p(X - 1.3, Y + 2.5, Z), b = c.p(X + 1.3, Y, Z), w = b[0] - a[0], h = b[1] - a[1];
  const col = r.pick(['#2f5a4a', '#7a2f2f', '#2f4a6a']);
  let s = c.shadowOn(contact(c, X, Y, Z, 3, 1.8, 0.4));
  s += R(a[0], a[1] + h * 0.12, w, h * 0.88, col) + R(a[0] + w * 0.08, a[1] + h * 0.3, w * 0.84, h * 0.32, '#f2e8c8');
  // Zeitungen in der Auslage (farbige Kanten), Zeitschriften
  for (let i = 0; i < 9; i++) s += R(a[0] + w * (0.1 + i * 0.09), a[1] + h * (0.36 + (i % 2) * 0.12), w * 0.07, h * 0.1, r.pick(['#ffffff', '#c0262d', '#f2c14e', '#2f5d8a', '#e8e4dc']));
  // Markise gestreift
  let st = '';
  for (let i = 0; i < 8; i += 2) st += `M${n(a[0] - w * 0.04 + (w * 1.08 * i) / 8)} ${n(a[1])}h${n((w * 1.08) / 8)}v${n(h * 0.14)}h${n((-w * 1.08) / 8)}z`;
  s += R(a[0] - w * 0.04, a[1], w * 1.08, h * 0.14, '#f4f2ec') + P(st, '#c0262d');
  s += textAt(c, X, Y + 1.85, Z - 0.01, 0.22, 'ZEITUNGEN', '#ffffff', { weight: 800 });
  return s;
}
/** Tauben auf dem Pflaster */
export function pigeons(c, r, zMin, zMax, frei) {
  let s = '';
  const X0 = r.range(-6, 6), Z0 = r.range(zMin, zMax);
  for (let i = 0; i < r.int(4, 8); i++) {
    const X = X0 + r.range(-1.6, 1.6), Z = Z0 + r.range(-1.2, 1.2);
    if (!frei(X, Z)) continue;
    const [x, y] = c.p(X, c.ground(X, Z), Z), w = c.sx(0.16, Z);
    if (w < 1.2) continue;
    const d = r.sign();
    s += E(x, y, w * 0.5, w * 0.12, '#000', O(0.2)) + E(x, y - w * 0.32, w * 0.5, w * 0.28, '#7a7e88') + C(x + d * w * 0.42, y - w * 0.58, w * 0.18, '#5a6070') + P(`M${n(x - d * w * 0.4)} ${n(y - w * 0.35)}l${n(-d * w * 0.3)} ${n(-w * 0.08)}l${n(d * w * 0.1)} ${n(w * 0.2)}z`, '#5a5e68');
  }
  return s;
}

/**
 * Baumallee auf beiden Seiten des Platzes von vorn bis vor das Motiv (Fluchtlinien, Tiefe); tree(X, Z, r) zeichnet
 * einen Baum, frei(X, Z) prüft die Sichtachse. Liefert Zeichenaufträge [z, f].
 */
export function alley(c, r, zNear, zFar, frei, tree) {
  const out = [];
  const sx = r.range(0.62, 0.8);   // seitlicher Abstand als Anteil der halben Bildbreite bei zNear
  const X0 = (sx * (c.W / 2) * zNear) / c.f * 1.6;
  for (let Z = zNear * 1.15, i = 0; Z < zFar && i < (c.lite ? 2 : 3); Z += r.range(8, 11), i++) {
    for (const sd of [-1, 1]) {
      const X = sd * Math.max(X0, 9);
      if (!frei(X, Z)) continue;
      out.push([Z, ((X, Z, rr, lod) => () => tree(X, Z, rr, lod))(X, Z, r.fork(`a${i}${sd}`), 2)]);
    }
  }
  return out;
}

/** Laub, das von oben in eine Bildecke ragt (Baum außerhalb des Bildes, unscharf): Rahmen und Tiefe */
export function overhang(c, r) {
  const T = c.T;
  if (T.snow) return '';
  const sd = r.sign(), x0 = sd < 0 ? 0 : c.W;
  const leaf = T.night ? '#0e1a14' : mix('#2f5a3a', T.skyCol ?? '#9cc4e8', 0.12);
  let dk = '', lt = '', br = '';
  for (let i = 0; i < 18; i++) {
    const x = x0 - sd * r.range(0, 0.22) ** 1.4 * c.W * 1.4, y = r.range(-0.05, 0.16) ** 1.2 * c.H * 1.6, rx = r.range(20, 46);
    const q = `M${n(x - rx)} ${n(y)}a${n(rx)} ${n(rx * 0.7)} ${n(r.range(-30, 30))} 1 0 ${n(2 * rx)} 0a${n(rx)} ${n(rx * 0.7)} 0 1 0 ${n(-2 * rx)} 0z`;
    if (i % 3) dk += q; else lt += q;
  }
  br += `M${n(x0)} ${n(c.H * 0.02)}Q${n(x0 - sd * c.W * 0.12)} ${n(c.H * 0.08)} ${n(x0 - sd * c.W * 0.24)} ${n(c.H * 0.05)}`;
  const s = Ln(br, darken(leaf, 0.3), 9) + P(dk, leaf) + P(lt, lighten(leaf, T.night ? 0.05 : 0.14));
  return G(s, c.lite ? 'opacity="0.95"' : `filter="${c.blur(3)}"`);
}

/** Brunnen: rundes Becken mit Wasser und Fontänen (Fuß X, Z) */
export function fountain(c, X, Z, r) {
  const Y = c.ground(X, Z);
  c.foot('Brunnen', X, Y, Z);
  const R0 = 3.2, [x, y] = c.p(X, Y, Z), rx = c.sx(R0, Z), ry = Math.max(3, (c.p(X, Y, Z - R0)[1] - c.p(X, Y, Z + R0)[1]) / 2);
  const h = c.sx(0.5, Z), T = c.T;
  const water = T.night ? '#2a3a6a' : mix(T.sky[2] ?? '#9cc2e4', '#3a7aa8', 0.4);
  let s = c.shadowOn(contact(c, X, Y, Z, R0 * 2.3, R0 * 2, 0.3));
  s += E(x, y, rx, ry, '#8a867e') + R(x - rx, y - h, rx * 2, h, '#a8a49c') + E(x, y - h, rx, ry, '#c8c4bc') + E(x, y - h, rx * 0.92, ry * 0.88, water);
  // Spiegelglanz und Fontänen
  s += E(x - rx * 0.2, y - h - ry * 0.2, rx * 0.4, ry * 0.18, '#ffffff', O(0.25));
  let jets = '';
  for (let i = -2; i <= 2; i++) { const bx = x + i * rx * 0.22, th = c.sx(r.range(1.2, 2.2) * (i === 0 ? 1.4 : 1), Z); jets += `M${n(bx)} ${n(y - h)}Q${n(bx + i * rx * 0.05)} ${n(y - h - th * 1.2)} ${n(bx + i * rx * 0.12)} ${n(y - h - ry * 0.1)}`; }
  s += Ln(jets, '#eef6ff', Math.max(1, c.sx(0.08, Z)), O(0.75)) + Ln(jets, '#ffffff', Math.max(0.5, c.sx(0.03, Z)), O(0.9));
  c.hooks.push({ t: 'jet', x, y: y - h, w: rx * 1.1, h: c.sx(2.4, Z) });
  return s;
}
