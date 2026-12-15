// Gelände der Karte von Wiborien als Rasterbild (einmal je Sitzung im Browser gerechnet, dann Blob-URL): Höhen aus
// Rauschen je Region (Bergland mit Graten und Schnee, Hügel, flaches Moor und Marsch), Schummerung mit Licht aus
// Nordwest, Bodenbedeckung (Wald, Felder als Flickenteppich, Moor mit Tümpeln, Weinhänge, Städte mit Straßenraster,
// Industrie, Strand), flaches Wasser an der Küste und Nachbarländer gedämpft. Die Vektorkarte (map.js) legt Regionen,
// Küste, Fluss, See, Städte und Ebenen darüber. Ohne Canvas (Server, Tests) bleibt reliefUrl() null und die Karte
// unverändert. Gerechnet wird in Scheiben von wenigen Millisekunden (Leerlaufzeit), damit nichts ruckelt.
import { VIEW, REGION_D, OUTLINE_D, SEA_D, LAKE_D, RIVER_D, ISLANDS_D, CITIES } from './geopaths.js';
import { REGION_IDS, DOERFER } from './geodata.js';

const S = 1.25;                      // Pixel je Karteneinheit (1250 × 950)
const W = Math.round(VIEW[0] * S), H = Math.round(VIEW[1] * S);
const LOW = 4;                       // Verkleinerung der Hilfsmasken (Regionen, Küstenabstand)
let url = null, state = 'idle';
const subs = new Set();
const stats = { ms: 0, work: 0, slices: 0, bytes: 0 };
if (typeof window !== 'undefined') window.__wiboRelief = stats;

/** fertige Blob-URL des Geländes oder null (noch nicht gerechnet, kein Canvas) */
export const reliefUrl = () => url;
/** Bescheid, sobald das Gelände fertig ist (einmal) */
export function onRelief(cb) { if (url) cb(url); else subs.add(cb); }
const hasCanvas = () => typeof document !== 'undefined' && typeof Path2D === 'function' && !!document.createElement('canvas').getContext;
/** Gelände bestellen (nur im Browser, einmal) */
export function orderRelief() {
  if (state !== 'idle' || !hasCanvas()) return;
  try { if (localStorage.getItem('wiboRelief') === '0') return; } catch { /* ohne Speicher */ }
  state = 'busy';
  const t0 = performance.now();
  const it = build();
  const idle = globalThis.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 400 }) : (f) => setTimeout(f, 16);
  const step = () => {
    let r;
    try {
      const ts = performance.now(), te = ts + 10;
      do { r = it.next(); } while (!r.done && performance.now() < te);
      stats.work += performance.now() - ts;
    } catch (e) { state = 'fail'; console.warn('Gelände der Karte:', e); return; }
    stats.slices++;
    if (!r.done) { idle(step); return; }
    r.value.toBlob((b) => {
      if (!b) { state = 'fail'; return; }
      url = URL.createObjectURL(b);
      state = 'done';
      stats.ms = Math.round(performance.now() - t0);
      stats.work = Math.round(stats.work);
      stats.bytes = b.size;
      for (const f of subs) { try { f(url); } catch { /* weiter */ } }
      subs.clear();
    }, 'image/webp', 0.86);
  };
  idle(step);
}

// ---------------------------------------------------------------- Rauschen (fest, ohne Zufall)
const PERM = new Uint8Array(512);
{
  let s = 22448;
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { s = (s * 1103515245 + 12345) >>> 0; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
}
const fade = (t) => t * t * (3 - 2 * t);
/** Wertrauschen 0…1 */
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const a = PERM[(xi & 255) + PERM[yi & 255]], b = PERM[((xi + 1) & 255) + PERM[yi & 255]];
  const c = PERM[(xi & 255) + PERM[(yi + 1) & 255]], d = PERM[((xi + 1) & 255) + PERM[(yi + 1) & 255]];
  const u = fade(xf), v = fade(yf);
  return ((a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v) / 255;
}
export function fbm(x, y, oct) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * vnoise(x * f + i * 17.3, y * f - i * 9.1); n += a; a *= 0.5; f *= 2.03; } return s / n; }
/** Grate (Bergland): 1 − |2n − 1|, gewichtet */
export function ridged(x, y, oct) { let s = 0, a = 0.5, f = 1, n = 0, w = 1; for (let i = 0; i < oct; i++) { let v = 1 - Math.abs(2 * vnoise(x * f + i * 31.7, y * f + i * 7.3) - 1); v *= v * w; w = Math.min(1, v * 1.6); s += a * v; n += a; a *= 0.5; f *= 2.1; } return s / n; }
const hash2 = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ---------------------------------------------------------------- Regionen: Gelände und Bodenbedeckung
// base/amp: Höhe; ridge: Anteil Grate; forest: Waldanteil; field: Felder; moor: Moor; wine: Weinhänge; ind: Industrie
export const TER = {
  wiborg: { base: 0.16, amp: 0.2, ridge: 0, forest: 0.24, field: 0.5, moor: 0, wine: 0, ind: 0.15 },
  nordhafen: { base: 0.04, amp: 0.08, ridge: 0, forest: 0.1, field: 0.55, moor: 0.15, wine: 0, ind: 0.1 },
  talheim: { base: 0.2, amp: 0.3, ridge: 0.1, forest: 0.32, field: 0.6, moor: 0, wine: 0.35, ind: 0 },
  kesselbach: { base: 0.18, amp: 0.24, ridge: 0.1, forest: 0.3, field: 0.35, moor: 0, wine: 0, ind: 0.55 },
  oberwald: { base: 0.42, amp: 0.62, ridge: 0.75, forest: 0.62, field: 0.12, moor: 0, wine: 0, ind: 0 },
  rotenmoor: { base: 0.05, amp: 0.08, ridge: 0, forest: 0.12, field: 0.45, moor: 0.65, wine: 0, ind: 0 },
};
const FIELD = [[234, 224, 170], [204, 220, 160], [222, 208, 166], [238, 228, 150], [192, 214, 150], [228, 216, 186], [212, 226, 178]];
const lerp = (a, b, t) => a + (b - a) * t;
const mixC = (c, d, t) => [lerp(c[0], d[0], t), lerp(c[1], d[1], t), lerp(c[2], d[2], t)];
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Höhenfarben wie im Atlas: Tiefland hellgrün, Hügel gelblich, Bergland hellbraun, Fels grau, Gipfel weiß */
const HYP = [[0, [214, 228, 186]], [0.2, [206, 222, 172]], [0.38, [220, 220, 170]], [0.55, [222, 206, 160]], [0.7, [204, 184, 150]], [0.82, [186, 176, 164]], [0.9, [226, 226, 222]], [1, [250, 250, 248]]];
function hypso(h) {
  for (let i = 1; i < HYP.length; i++) if (h <= HYP[i][0]) return mixC(HYP[i - 1][1], HYP[i][1], (h - HYP[i - 1][0]) / (HYP[i][0] - HYP[i - 1][0]));
  return HYP.at(-1)[1];
}

/** Hilfscanvas mit Maske(n) als Alphakanal */
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function mask(paths, w, h, k, blur = 0) {
  const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
  if (blur) x.filter = `blur(${blur}px)`;
  x.setTransform(k, 0, 0, k, 0, 0);
  x.fillStyle = '#fff';
  for (const d of paths) x.fill(new Path2D(d));
  const a = x.getImageData(0, 0, w, h).data, out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = a[i * 4 + 3] / 255;
  return out;
}
/** Maske in voller Größe als Bytes (spart Speicher) */
function maskU8(paths, w, h, k) {
  const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
  x.setTransform(k, 0, 0, k, 0, 0);
  x.fillStyle = '#fff';
  for (const d of paths) x.fill(new Path2D(d));
  const a = x.getImageData(0, 0, w, h).data, out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = a[i * 4 + 3];
  return out;
}
function strokeMask(d, lw, w, h, k, blur = 0) {
  const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
  if (blur) x.filter = `blur(${blur}px)`;
  x.setTransform(k, 0, 0, k, 0, 0);
  x.strokeStyle = '#fff'; x.lineWidth = lw; x.lineCap = 'round'; x.lineJoin = 'round';
  x.stroke(new Path2D(d));
  const a = x.getImageData(0, 0, w, h).data, out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = a[i * 4 + 3] / 255;
  return out;
}
/** bilinear aus einem kleinen Feld lesen (Koordinaten im großen Bild) */
function sampler(f, w, h, k) {
  return (x, y) => {
    const fx = Math.min(w - 1.001, Math.max(0, x / k - 0.5)), fy = Math.min(h - 1.001, Math.max(0, y / k - 0.5));
    const xi = fx | 0, yi = fy | 0, u = fx - xi, v = fy - yi, i = yi * w + xi;
    return (f[i] * (1 - u) + f[i + 1] * u) * (1 - v) + (f[i + w] * (1 - u) + f[i + w + 1] * u) * v;
  };
}

/** Rechnen in Scheiben: liefert am Ende das fertige Canvas */
function* build() {
  const lw = Math.ceil(W / LOW), lh = Math.ceil(H / LOW), lk = S / LOW, N = W * H, LN = lw * lh;
  const land = maskU8([OUTLINE_D, ...ISLANDS_D], W, H, S);
  yield;
  const sea = maskU8([SEA_D], W, H, S);
  yield;
  // kleine Felder: Küstennähe, Flussnähe, See, Städte (weiche Flecken) und die Eigenschaften der Regionen
  const nearLand = mask([OUTLINE_D, ...ISLANDS_D], lw, lh, lk, 7), nearLand2 = mask([OUTLINE_D, ...ISLANDS_D], lw, lh, lk, 2.5);
  const nearSea = mask([SEA_D], lw, lh, lk, 3), valley = strokeMask(RIVER_D, 10, lw, lh, lk, 6), lake = mask([LAKE_D], lw, lh, lk, 5);
  yield;
  const urb = townMask(lw, lh, lk);
  yield;
  // Regionseigenschaften gewichtet (weiche Übergänge an den Grenzen); ohne Region: Nachbarland
  const A = ['base', 'amp', 'ridge', 'forest', 'field', 'moor', 'wine', 'ind'], F = A.map(() => new Float32Array(LN)), ws = new Float32Array(LN);
  for (const k of REGION_IDS) {
    const m = mask([REGION_D[k]], lw, lh, lk, 9), t = TER[k];
    for (let j = 0; j < LN; j++) { const w = m[j]; if (w < 0.002) continue; ws[j] += w; for (let a = 0; a < A.length; a++) F[a][j] += w * t[A[a]]; }
    yield;
  }
  for (let j = 0; j < LN; j++) {
    const w = ws[j], mx = ((j % lw) + 0.5) * LOW / S, my = (((j / lw) | 0) + 0.5) * LOW / S;
    const nb = 0.12 + 0.24 * smooth(620, 900, mx + (my - 380) * 0.4) * smooth(380, 640, my);
    const nbv = [nb, 0.16 + nb * 0.6, nb > 0.25 ? 0.5 : 0, 0.32, 0.4, 0, 0, 0];
    for (let a = 0; a < A.length; a++) F[a][j] = w > 0.01 ? F[a][j] / w * Math.min(1, w * 1.2) + nbv[a] * Math.max(0, 1 - w * 1.2) : nbv[a];
  }
  const sm = (f) => sampler(f, lw, lh, LOW);
  const [sBase, sAmp, sRid, sFo, sFi, sMo, sWi, sInd] = F.map(sm);
  const sNear = sm(nearLand), sNear2 = sm(nearLand2), sNearSea = sm(nearSea), sVal = sm(valley), sLake = sm(lake), sUrb = sm(urb);
  yield;

  // Höhenfeld (für die Schummerung) in halber Auflösung, beim Zeichnen bilinear gelesen
  const hw = (W >> 1) + 1, hh = (H >> 1) + 1, hgt = new Float32Array(hw * hh);
  for (let y = 0; y < hh; y++) {
    for (let x = 0, i = y * hw; x < hw; x++, i++) {
      const X = x * 2, Y = y * 2, mx = X / S, my = Y / S, rid = sRid(X, Y);
      const n1 = fbm(mx / 70, my / 70, 4);
      const n = rid > 0.02 ? (1 - rid) * (n1 - 0.35) + rid * (ridged(mx / 55, my / 55, 4) - 0.25) * 1.3 : n1 - 0.35;
      const h = sBase(X, Y) + sAmp(X, Y) * n - sVal(X, Y) * 0.12 - sLake(X, Y) * 0.1;
      hgt[i] = h < 0 ? 0 : h > 1 ? 1 : h;
    }
    if ((y & 15) === 15) yield;
  }
  const hAt = (x, y) => { const fx = x * 0.5, fy = y * 0.5, xi = fx | 0, yi = fy | 0, u = fx - xi, v = fy - yi, i = yi * hw + xi; return (hgt[i] * (1 - u) + hgt[i + 1] * u) * (1 - v) + (hgt[i + hw] * (1 - u) + hgt[i + hw + 1] * u) * v; };

  const out = canvas(W, H), ox = out.getContext('2d');
  const img = ox.createImageData(W, H), px = img.data;
  const L = [-0.6, -0.65, 0.46];   // Licht aus Nordwest, flach (Schummerung)
  const ln = Math.hypot(...L); L[0] /= ln; L[1] /= ln; L[2] /= ln;
  const zk = 30 * S;               // Überhöhung der Schummerung
  let fa = 0, fca = 1, fsa = 0, fkey = -1;
  let r = 0, g = 0, b = 0;
  /** Farbe Richtung (R, G, B) mischen, Anteil t */
  const to = (R, G, B, t) => { r += (R - r) * t; g += (G - g) * t; b += (B - b) * t; };
  for (let y = 0; y < H; y++) {
    for (let x = 0, i = y * W; x < W; x++, i++) {
      const mx = x / S, my = y / S, p = i * 4;
      const inl = land[i] > 127, isSea = sea[i] > 127 && !inl;
      if (isSea) {
        // Meer: Tiefe nach Küstenabstand, flache Säume türkis, leichte Dünung
        const near = sNear(x, y), near2 = sNear2(x, y);
        r = 126; g = 178; b = 214;
        to(150, 198, 226, smooth(0.02, 0.35, near));
        to(186, 224, 232, smooth(0.25, 0.75, near2));
        const sw = vnoise(mx / 12, my / 3.6);
        if (sw > 0.7) to(222, 240, 246, smooth(0.7, 0.9, sw) * 0.22 * (0.4 + near));
      } else {
        const h = hAt(x, y);
        const hx = hAt(x + 1, y) - hAt(x > 0 ? x - 1 : 0, y), hy = hAt(x, y + 1) - hAt(x, y > 0 ? y - 1 : 0);
        const nx = -hx * zk / 2, ny = -hy * zk / 2, nl = Math.sqrt(nx * nx + ny * ny + 1);
        const sh = (nx * L[0] + ny * L[1] + L[2]) / nl - L[2];   // < 0 Schatten, > 0 Licht
        const slope = 1 - 1 / nl;
        // Höhenfarbe
        let j = 1;
        while (j < HYP.length - 1 && h > HYP[j][0]) j++;
        const c0 = HYP[j - 1][1], c1 = HYP[j][1], ht = clamp01((h - HYP[j - 1][0]) / (HYP[j][0] - HYP[j - 1][0]));
        r = c0[0] + (c1[0] - c0[0]) * ht; g = c0[1] + (c1[1] - c0[1]) * ht; b = c0[2] + (c1[2] - c0[2]) * ht;
        const fo = sFo(x, y), fi = sFi(x, y), mo = sMo(x, y), ur = sUrb(x, y);
        const nL = fbm(mx / 30 + 11, my / 30 - 5, 3);   // Landnutzung: hoch = Wald, mittel = Felder
        // Moor: Olivbraun mit Tümpeln
        let mm = 0;
        if (mo > 0.05) {
          mm = smooth(0.38, 0.55, vnoise(mx / 18, my / 18)) * mo;
          to(204, 194, 146, mm * 0.85);
          if (mm > 0.3 && vnoise(mx / 2.6 + 50, my / 2.6) > 0.8) to(150, 184, 190, 0.7);
        }
        // Felder: Flurblöcke mit eigener Richtung, jedes Feld eigene Farbe, Raine
        if (fi > 0.05 && h < 0.62 && slope < 0.45) {
          const fm = smooth(0.3, 0.42, 1 - nL) * smooth(0.05, 0.4, fi) * (1 - smooth(0.5, 0.62, h)) * (1 - mm);
          if (fm > 0.01) {
            const bx = (mx / 70) | 0, by = (my / 70) | 0, bk = bx * 131 + by;
            if (bk !== fkey) { fkey = bk; fa = hash2(bx, by) * 1.4 - 0.2; fca = Math.cos(fa); fsa = Math.sin(fa); }
            const u = (mx * fca - my * fsa) / 8.5, v = (mx * fsa + my * fca) / 5.5;
            const cu = Math.floor(u), cv = Math.floor(v), fc = FIELD[(hash2(cu, cv + 977) * FIELD.length) | 0];
            const eu = u - cu, ev = v - cv, edge = eu < 0.05 || eu > 0.95 || ev < 0.07 || ev > 0.93;
            to(fc[0], fc[1], fc[2], fm * 0.75);
            if (edge) to(176, 190, 140, fm * 0.4);
          }
        }
        // Weinhänge: Reihen an Hängen
        const wi = sWi(x, y);
        if (wi > 0.05 && slope > 0.06 && h > 0.18 && h < 0.6) {
          const vm = smooth(0.45, 0.6, vnoise(mx / 26 - 7, my / 26)) * wi;
          if (vm > 0.02) { if (((mx * 0.6 + my * 0.8) * 1.3) % 1 < 0.5) to(178, 196, 128, vm * 0.6); else to(214, 204, 150, vm * 0.6); }
        }
        // Wald: weiche Flächen mit Kronenstruktur, oberhalb der Baumgrenze keiner
        const ft = 0.6 - fo * 0.26;
        const fm = smooth(ft, ft + 0.08, nL) * (1 - smooth(0.72, 0.82, h)) * (1 - mm * 0.7);
        if (fm > 0.01) {
          const cr = vnoise(mx * 1.5, my * 1.5) * 0.5, hi = h > 0.45;
          to((hi ? 126 : 150) + ((184 - (hi ? 126 : 150)) * cr), (hi ? 160 : 186) + ((208 - (hi ? 160 : 186)) * cr), (hi ? 120 : 128) + ((152 - (hi ? 120 : 128)) * cr), fm * 0.85);
        }
        // Städte: Häuserblöcke im Raster mit hellen Straßen; Industrie grauer
        const ind = sInd(x, y);
        if (ur > 0.04) {
          const bx = mx / 2.4, by = my / 2.4, cell = hash2(Math.floor(bx), Math.floor(by));
          const t = smooth(0.04, 0.4, ur) * 0.9;
          if ((bx % 1) < 0.24 || (by % 1) < 0.24) to(242, 238, 230, t);
          else if (ind > 0.3 && cell > 0.55) to(196, 192, 186, t);
          else if (cell > 0.78) to(214, 176, 156, t);
          else to(226, 218, 206, t);
        } else if (ind > 0.25) {
          const im = smooth(0.7, 0.74, vnoise(mx / 14 + 40, my / 14)) * ind;
          if (im > 0.02) { if (hash2((mx / 3.2) | 0, (my / 2.2) | 0) > 0.5) to(200, 198, 192, im * 0.8); else to(176, 174, 170, im * 0.8); }
        }
        // Strand
        const ns = sNearSea(x, y);
        if (ns > 0.12) { const beach = smooth(0.12, 0.45, ns) * (1 - smooth(0.25, 0.45, h)); if (beach > 0) to(240, 230, 192, beach * 0.85); }
        // Schummerung: Licht warm, Schatten kühl
        const k = sh * 2.1;
        r = r * (1 + k * 0.62) + (k > 0 ? 10 * k : 6 * k);
        g = g * (1 + k * 0.6) + (k > 0 ? 8 * k : 3 * k);
        b = b * (1 + k * 0.5) + (k > 0 ? 2 * k : -2 * k);
        // Nachbarländer blass und grau
        if (!inl) { const m = (r + g + b) / 3; r = lerp(lerp(r, m, 0.6), 236, 0.45); g = lerp(lerp(g, m, 0.6), 232, 0.45); b = lerp(lerp(b, m, 0.6), 220, 0.45); }
      }
      const gr = (((x * 7 + y * 13) ^ (x * y)) & 7) - 3.5;   // feines Korn gegen Banding
      px[p] = r + gr; px[p + 1] = g + gr; px[p + 2] = b + gr; px[p + 3] = 255;
    }
    if ((y & 7) === 7) yield;
  }
  ox.putImageData(img, 0, 0);
  return out;
}

/** Städte und Dörfer als weiche Flecken (kleines Feld); Radius nach Größe, Rand ausgefranst */
function townMask(w, h, k) {
  const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
  x.setTransform(k, 0, 0, k, 0, 0);
  const blob = (cx, cy, rad) => {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.55, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.fill();
  };
  for (const t of CITIES) {
    const rad = t.size === 3 ? 30 : t.size === 2 ? 19 : 10;
    blob(t.x, t.y, rad);
    // Vororte entlang der Ausfallstraßen
    for (let j = 0; j < t.size * 2; j++) { const a = hash2(t.x + j, t.y) * 6.28, d = rad * (0.6 + hash2(t.y, j) * 0.5); blob(t.x + Math.cos(a) * d, t.y + Math.sin(a) * d, rad * 0.45); }
  }
  for (const d of DOERFER) blob(d.x, d.y, 5);
  const a = x.getImageData(0, 0, w, h).data, out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = a[i * 4 + 3] / 255;
  return out;
}
