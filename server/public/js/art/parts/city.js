// Stadtsilhouetten Wiboriens: abwechslungsreiche Gebäude (Glastürme mit Stufen und Spiegelungen, Bürohäuser,
// Altbauten mit Mansarddach, Kirchtürme, Kuppeln, Kräne, Lagerhäuser, Hotels) in bis zu drei Tiefenebenen mit
// Luftperspektive, Licht und Schatten nach c.lx und nachts unregelmäßig erleuchteten Fenstern und Positionslichtern.
// Wahrzeichen ist der Fernsehturm von Wiborg. Stile je Stadtteil: banken (Bankenviertel), skyline (Innenstadt),
// alt (Altstadt), hafen (Hafenstadt), see (Seepromenade). Alles als wenige Pfade mit gemeinsamen Mustern.
import { n, rect, circ, ell, path, op, box, lin, pattern, once } from '../svg.js';
import { mix, darken, lighten } from '../color.js';
import { rng } from '../rng.js';
import { fxHook } from './weatherfx.js';

/** Gebäudearten je Stil und Ebene: [Art, Gewicht] */
const MIX = {
  banken: { near: [['glass', 4], ['step', 1.6], ['office', 1.6], ['band', 1.6], ['crane', 0.5]], mid: [['glass', 3], ['office', 2], ['band', 2], ['step', 1], ['old', 0.4], ['crane', 0.35]], far: [['glass', 3], ['office', 2], ['step', 1]] },
  skyline: { near: [['glass', 2], ['office', 2], ['band', 1.4], ['step', 1], ['old', 2], ['dome', 0.4], ['church', 0.45], ['crane', 0.45]], mid: [['glass', 2], ['office', 2], ['band', 1], ['old', 1.5], ['church', 0.5], ['dome', 0.3], ['crane', 0.3]], far: [['glass', 2], ['office', 2], ['old', 1], ['church', 0.4]] },
  alt: { near: [['old', 3], ['gable', 3], ['church', 0.9], ['dome', 0.5]], mid: [['old', 2], ['gable', 2], ['church', 0.9], ['dome', 0.5], ['office', 0.25]], far: [['old', 2], ['gable', 2], ['church', 0.7], ['glass', 0.3]] },
  hafen: { near: [['hall', 3], ['old', 1.4], ['silo', 0.8], ['office', 1], ['crane', 0.8]], mid: [['hall', 2], ['office', 1], ['old', 1], ['church', 0.4], ['silo', 0.6], ['crane', 0.8]], far: [['hall', 1], ['office', 1.2], ['old', 1], ['church', 0.4]] },
  see: { near: [['hotel', 3], ['office', 1.2], ['glass', 1], ['dome', 0.4]], mid: [['hotel', 2], ['glass', 1], ['office', 1], ['old', 0.8], ['church', 0.3]], far: [['office', 1.5], ['glass', 1], ['old', 1], ['church', 0.3]] },
};
/** Höhe und Breite je Art (relativ) */
const HM = { glass: 1, step: 0.95, office: 0.7, band: 0.62, old: 0.34, gable: 0.3, church: 0.78, dome: 0.42, hall: 0.2, silo: 0.34, hotel: 0.42, crane: 1.05 };
const WM = { glass: 1, step: 1.05, office: 1, band: 1.15, old: 1.3, gable: 0.6, church: 0.42, dome: 1, hall: 2.1, silo: 1, hotel: 1.7, crane: 0.9 };
/** Ebenen: Höhenbereich (× H), Breite (× H/180), Abstand, Dunst */
const LAYER = {
  far: { h: [0.05, 0.14], w: [9, 18], gap: [-1.5, 1], haze: 0.6 },
  mid: { h: [0.08, 0.25], w: [9, 19], gap: [-1, 2.5], haze: 0.36 },
  near: { h: [0.12, 0.44], w: [13, 28], gap: [1, 4], haze: 0.1 },
};

/** Bauten mit Nachtfenstermuster (Ankerpunkte für einzelne Fenster, die an- und ausgehen) */
const WINT = new Set(['glass', 'office', 'band', 'step', 'old', 'hotel']);
const lights = (c) => (c.blackout ? 0 : c.T.night ? 1 : c.T.k === 'dusk' ? 0.6 : c.T.wx === 'rain' || c.T.wx === 'storm' || c.T.k === 'overcast' ? 0.3 : c.T.k === 'dawn' ? 0.25 : 0);

/** unregelmäßig erleuchtete Fenster: Kachel aus 5 × 5 Fenstern mit verschiedenen Helligkeiten und Lichtfarben */
function nightPat(c, k, key, R) {
  return once(c, key, () => {
    const cw = 2.6 * k, ch = 3.4 * k, P = c.P, cool = mix('#dfe9ff', P.lamp, 0.25);
    let warmD = '', coolD = '', dimD = '';
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
      const v = R(), b = box(i * cw + 0.6 * k, j * ch + 0.8 * k, 1.3 * k, 1.9 * k);
      if (v < 0.2) warmD += b; else if (v < 0.28) coolD += b; else if (v < 0.42) dimD += b;
    }
    return pattern(c, 5 * cw, 5 * ch, path(warmD || 'M0 0h.1v.1H0z', P.lamp) + path(coolD, cool) + path(dimD, P.lamp, ' fill-opacity=".38"'));
  });
}
/** Tagesfenster: Raster, Bänder, Glasraster, senkrechte Streifen */
function dayPat(c, k, kind, col) {
  return once(c, `cw${kind}`, () => {
    kind = kind.toLowerCase();
    if (kind === 'g') return pattern(c, 3 * k, 4 * k, `<path d="${box(0.8 * k, 0.9 * k, 1.3 * k, 2 * k)}" fill="${col}" fill-opacity=".62"/><path d="${box(0.8 * k, 0.9 * k, 0.5 * k, 2 * k)}" fill="#fff" fill-opacity=".14"/>`);
    if (kind === 'b') return pattern(c, 4 * k, 3.2 * k, `<path d="${box(0, 0.9 * k, 4 * k, 1.4 * k)}" fill="${col}" fill-opacity=".55"/>`);
    if (kind === 's') return pattern(c, 2.4 * k, 4 * k, `<path d="${box(0.6 * k, 0, 1.1 * k, 4 * k)}" fill="${col}" fill-opacity=".45"/>`);
    return pattern(c, 2.4 * k, 3 * k, `<path d="M0 .2H${n(2.4 * k)}M.2 0V${n(3 * k)}" stroke="${col}" stroke-opacity=".4" stroke-width="${n(0.25 * k)}"/>`);
  });
}

/** Fernsehturm von Wiborg: verjüngter Schaft, Turmkorb mit Fensterring, Plattform, Antenne mit Warnfarben */
export function tvTower(c, x, yb, h, col, detail = true) {
  const P = c.P, py = yb - h * 0.66, r = h * 0.07, lit = lights(c);
  let s = path(`M${n(x - h * 0.03)} ${n(yb)}L${n(x - h * 0.011)} ${n(py)}h${n(h * 0.022)}L${n(x + h * 0.03)} ${n(yb)}z`, detail ? once(c, 'tvs', () => { const a = [[0, lighten(col, 0.25)], [0.5, col], [1, darken(col, 0.3)]]; return c.lx < 0 ? lin(c, a, { x2: 1, y2: 0 }) : lin(c, a, { x1: 1, x2: 0, y2: 0 }); }) : col);
  // Korb: unten Kegel, oben Kugelkappe, dazwischen das Fensterband
  s += path(`M${n(x - h * 0.012)} ${n(py + r * 0.9)}L${n(x - r)} ${n(py)}a${n(r)} ${n(r * 0.8)} 0 0 1 ${n(2 * r)} 0L${n(x + h * 0.012)} ${n(py + r * 0.9)}z`, col);
  s += rect(x - h * 0.008, py - r * 2.4, h * 0.016, r * 1.8, col) + ell(x, py - r * 2.2, r * 0.55, r * 0.16, col);
  s += path(`M${n(x - h * 0.006)} ${n(py - r * 2.3)}L${n(x - h * 0.0015)} ${n(yb - h)}h${n(h * 0.003)}L${n(x + h * 0.006)} ${n(py - r * 2.3)}z`, darken(col, 0.1));
  if (!detail) return s + (lit || c.T.wx ? circ(x, yb - h, Math.max(0.5, h * 0.006), '#ff4a3a') : '');
  s += rect(x - r, py - r * 0.18, 2 * r, r * 0.36, lit ? P.lamp : mix(P.dk, P.skyA, 0.35), lit ? op(0.5 + lit * 0.4) : '');
  s += path(`M${n(x - r * 0.98)} ${n(py - r * 0.2)}h${n(2 * r * 0.98)}`, 'none', ` stroke="${lighten(col, 0.4)}" stroke-width="${n(Math.max(0.3, r * 0.08))}"`);
  // Kantenlicht am Korb auf der Sonnenseite, Warnstreifen an der Antenne
  s += path(`M${n(x + c.lx * r * 0.95)} ${n(py - r * 0.1)}a${n(r)} ${n(r * 0.8)} 0 0 ${c.lx < 0 ? 1 : 0} ${n(-c.lx * r * 0.5)} ${n(-r * 0.62)}`, 'none', ` stroke="${P.hl}" stroke-width="${n(Math.max(0.3, r * 0.12))}"${op(c.T.night ? 0.25 : 0.6)}`);
  const ay = py - r * 2.3, al = ay - (yb - h);
  s += path(`${box(x - h * 0.004, ay - al * 0.35, h * 0.008, al * 0.08)}${box(x - h * 0.003, ay - al * 0.7, h * 0.006, al * 0.08)}`, '#d2483f', op(0.85));
  if (lit || c.T.wx) s += circ(x, yb - h, Math.max(0.6, h * 0.008), '#ff4a3a') + circ(x, yb - h, h * 0.03, '#ff4a3a', op(0.18)) + circ(x - r, py, Math.max(0.4, h * 0.005), '#ff4a3a') + circ(x + r, py, Math.max(0.4, h * 0.005), '#ff4a3a');
  if (lit) s += ell(x, py, r * 1.8, r * 0.7, P.lamp, op(0.12 * lit));
  return s;
}

/** Turmdrehkran: Gittermast, Ausleger, Gegenausleger mit Ballast, Abspannung, Haken; nachts rote Lichter */
export function crane(c, x, yb, h, dir, col, detail = true, R = c.r) {
  const jl = h * 0.75, top = yb - h, w = Math.max(0.8, h * 0.035), sw = Math.max(0.35, h * 0.006);
  let d = `M${n(x - w)} ${n(yb)}V${n(top)}M${n(x + w)} ${n(yb)}V${n(top)}`;
  if (detail) { d += `M${n(x - w)} ${n(yb)}`; for (let y = yb - w * 2.4, i = 1; y > top; y -= w * 2.4, i++) d += `L${n(x + (i % 2 ? w : -w))} ${n(y)}`; }
  const jy = top + h * 0.03;
  d += `M${n(x - dir * jl * 0.32)} ${n(jy)}H${n(x + dir * jl)}M${n(x - dir * jl * 0.32)} ${n(jy + h * 0.025)}H${n(x + dir * jl * 0.92)}`;
  d += `M${n(x)} ${n(top - h * 0.1)}L${n(x + dir * jl * 0.7)} ${n(jy)}M${n(x)} ${n(top - h * 0.1)}L${n(x - dir * jl * 0.3)} ${n(jy)}M${n(x)} ${n(top - h * 0.1)}V${n(jy)}`;
  const hx = x + dir * jl * (0.45 + R() * 0.4), hy = jy + h * R.range(0.15, 0.45);
  d += `M${n(hx)} ${n(jy + h * 0.025)}V${n(hy)}`;
  let s = path(d, 'none', ` stroke="${col}" stroke-width="${n(sw)}"`) + rect(x - dir * jl * 0.3 - (dir > 0 ? 0 : h * 0.08), jy, h * 0.08, h * 0.05, darken(col, 0.3)) + rect(x - w * 1.3, top - h * 0.01, w * 2.6, h * 0.05, col);
  if (detail) s += rect(hx - h * 0.02, hy, h * 0.04, h * 0.02, darken(col, 0.4));
  if (lights(c) || c.T.wx) s += circ(x + dir * jl, jy, Math.max(0.5, h * 0.012), '#ff4a3a') + circ(x, top - h * 0.1, Math.max(0.5, h * 0.012), '#ff4a3a');
  return s;
}

const I = (v) => Math.round(v);
/**
 * Stadtsilhouette: style banken|skyline|alt|hafen|see, o: { yb, layers: ['far','mid','near'], hs (Höhenfaktor),
 * wk (Breitenfaktor), tv (Fernsehturm: Ebene 'near'|'mid'|'far'|false), x0, x1 }
 * Ferne und mittlere Ebene sind je ein einziger Umriss (Dächer, Spitzen und Kuppeln im selben Pfad), Fenster liegen
 * als Muster auf demselben Umriss (<use>). Vorn bekommt jedes Gebäude Seitenwand, Kantenlicht, Material und Dachdetails.
 */
export function cityscape(c, style, o = {}) {
  const P = c.P, H = c.H, kH = H / 180, yb = o.yb ?? c.hz + 0.5, hs = o.hs ?? 1, x0 = o.x0 ?? 0, x1 = o.x1 ?? c.W;
  // eigener Zufallszweig: die Stadt darf in der sparsamen Fassung (c.lite) einfacher werden, ohne den Rest zu ändern
  const R = rng(`${c.r.seed}/stadt${(c.cityN = (c.cityN ?? 0) + 1)}`);
  const lit = lights(c), night = c.T.night;
  let layers = o.layers ?? ['far', 'mid', 'near'];
  if (c.lite > 1 && !layers.includes('near')) return '';
  if (c.lite) layers = c.lite > 1 || !layers.includes('near') ? ['far'] : layers.filter((l) => l !== 'near');
  // Zentrum der Innenstadt: dort stehen die höchsten Türme (Höhenstaffelung zur Seite hin)
  const cx = x0 + (x1 - x0) * R.range(0.3, 0.7), spread = (x1 - x0) * R.range(0.25, 0.45);
  const env = (x) => 0.55 + 0.45 * Math.exp(-(((x - cx) / spread) ** 2));
  const hazeC = night ? mix(P.skyB, P.dk, 0.35) : mix(P.horizon, P.skyB, 0.4);
  const tvAt = o.tv === undefined ? (style === 'banken' || style === 'skyline' || style === 'see' ? (R.chance(0.5) ? 'mid' : 'far') : false) : o.tv;
  let out = '';
  for (const L of layers) {
    const cfg = LAYER[L], near = L === 'near', far = L === 'far', wk = kH * (o.wk ?? 1);
    const hz = night ? cfg.haze * 0.6 : cfg.haze * (c.T.wx === 'fog' ? 1.4 : c.T.wx ? 1.15 : 1);
    const base = night ? mix(P.dk, '#141a2e', 0.35) : mix(P.far, P.mid, near ? 0.7 : 0.4);
    const sil = mix(base, hazeC, Math.min(0.9, hz));
    // Umriss (ferne und mittlere Ebene) oder Flächen je Material und Fensterart (vorn)
    const G = {}, add = (g, d) => { G[g] = (G[g] ?? '') + d; };
    let ol = `M${I(x0 - 20)} ${I(yb)}`, sh = '', rim = '', det = '', lt = '', refl = '', off = '', on = '', cr = '', red = '', tv = '';
    const pick = MIX[style][L];
    let x = x0 - R() * 12 * wk, tallest = [0, 0, 0], tvDone = false;
    const tvX = tvAt === L ? x0 + (x1 - x0) * R.range(0.15, 0.85) : Infinity;
    while (x < x1) {
      const t = R.weighted(pick), w = R.range(cfg.w[0], cfg.w[1]) * wk * WM[t];
      let h = H * hs * R.range(cfg.h[0], cfg.h[1]) * HM[t] * (t === 'crane' || t === 'church' ? 1 : env(x + w / 2));
      if (!far && (t === 'glass' || t === 'step') && R.chance(0.15)) h *= 1.3;
      const y = yb - h, sR = c.lx < 0, rf = R.int(0, 4), xm = x + w / 2;
      if (t === 'crane') {
        cr += crane(c, xm, yb, h, R.sign(), near ? mix('#e0a83a', hazeC, hz) : mix(sil, hazeC, 0.1), near, R);
        x += w * 0.6;
        continue;
      }
      if (!near) {
        // Umriss: hoch, Dachform, hinüber, runter (überlappende Bauten verschmelzen durch die Füllregel)
        let r = '';
        if (t === 'church') r = `H${n(xm - w * 0.12)}L${n(xm)} ${I(y - h * 0.42)}L${n(xm + w * 0.12)} ${I(y)}`;
        else if (t === 'dome') r = `H${n(xm - w * 0.3)}a${n(w * 0.3)} ${n(w * 0.32)} 0 0 1 ${n(w * 0.6)} 0`;
        else if (t === 'gable') r = `L${n(xm)} ${I(y - w * 0.55)}`;
        else if (t === 'old') r = `l${n(w * 0.1)} ${n(-w * 0.22)}H${n(x + w * 0.9)}`;
        else if (t === 'step' || ((t === 'glass') && rf === 0)) r = `h${n(w * 0.15)}v${n(-h * 0.07)}h${n(w * 0.15)}v${n(-h * 0.06)}h${n(w * 0.4)}v${n(h * 0.06)}h${n(w * 0.15)}v${n(h * 0.07)}`;
        else if (t === 'glass' && rf === 1) r = `L${I(x + w)} ${n(y - w * 0.4)}`;
        else if ((t === 'glass' || t === 'office') && rf === 2) r = `H${n(xm - 0.4)}v${n(-h * 0.16)}h0.8v${n(h * 0.16)}`;
        else if (t === 'hall') r = `L${n(xm)} ${n(y - h * 0.4)}`;
        ol += `H${I(x)}V${I(y)}${r}H${I(x + w)}V${I(yb)}`;
        if (!far) sh += `M${I(sR ? x + w * 0.68 : x)} ${I(y)}h${I(w * 0.32)}V${I(yb)}h${-I(w * 0.32)}z`;
        if (t !== 'gable' && t !== 'hall' && h > tallest[0]) tallest = [h, xm, y];
      } else {
        const sd = w * 0.16, front = `M${n(x)} ${n(yb)}V${n(y)}H${n(x + w)}V${n(yb)}z`;
        const side = sR ? `M${n(x + w)} ${n(y)}l${n(sd)} ${n(sd * 0.35)}V${n(yb)}h${n(-sd)}z` : `M${n(x)} ${n(y)}l${n(-sd)} ${n(sd * 0.35)}V${n(yb)}h${n(sd)}z`;
        sh += side;
        rim += `M${n(sR ? x + 0.4 * kH : x + w - 0.4 * kH)} ${n(y)}V${n(yb)}`;
        if (t === 'glass') {
          add('glass', front + side);
          if (rf === 0) add('glass', box(x + w * 0.12, y - h * 0.06, w * 0.76, h * 0.06) + box(x + w * 0.28, y - h * 0.11, w * 0.44, h * 0.05));
          else if (rf === 1) add('glass', `M${n(x)} ${n(y)}L${n(x + w)} ${n(y - w * 0.45)}V${n(y)}z`);
          else if (rf === 2) { det += box(xm - w * 0.02, y - h * 0.18, Math.max(0.6, w * 0.04), h * 0.18); tallest = h > tallest[0] ? [h, xm, y - h * 0.18] : tallest; }
          else if (rf === 3) det += `M${n(x + w * 0.1)} ${n(y)}v${n(-h * 0.05)}h${n(w * 0.8)}v${n(h * 0.05)}h${n(-w * 0.08)}v${n(-h * 0.035)}h${n(-w * 0.64)}v${n(h * 0.035)}z`;
          else det += box(x + w * 0.2, y - w * 0.12, w * 0.3, w * 0.12);
          // Spiegelung: schräge helle Bänder über die Glasfront
          for (let i = 0, k = R.int(1, 2); i < k; i++) { const p = R.range(0.2, 0.72), q = Math.min(p - 0.05, (w / h) * 0.6); refl += `M${n(x)} ${n(y + h * p)}L${n(x + w)} ${n(y + h * (p - q))}v${n(h * 0.07)}L${n(x)} ${n(y + h * (p + 0.07))}z`; }
        } else if (t === 'step') {
          // Stufenturm: zwei Absätze, senkrechte Fensterstreifen, Spitze
          add('step', front + side + box(x + w * 0.12, y - h * 0.12, w * 0.76, h * 0.12) + box(x + w * 0.26, y - h * 0.22, w * 0.48, h * 0.1));
          det += `M${n(xm - w * 0.08)} ${n(y - h * 0.22)}l${n(w * 0.08)} ${n(-h * 0.14)}l${n(w * 0.08)} ${n(h * 0.14)}z`;
          tallest = h * 1.36 > tallest[0] ? [h * 1.36, xm, y - h * 0.36] : tallest;
        } else if (t === 'office' || t === 'band') {
          add(t, front + side);
          if (rf < 3) det += box(x + w * (0.1 + rf * 0.15), y - w * 0.14, w * 0.3, w * 0.14);
          lt += box(x - 0.4, y, w + 0.8, Math.max(0.6, kH * 0.8));
        } else if (t === 'old' || t === 'gable') {
          // Altbau: Mansarddach mit Gauben oder Giebelhaus, Gesims, hohe Fenster
          add(t === 'old' && style === 'hafen' ? 'hall' : 'old', front + side);
          if (t === 'old') {
            const rh = Math.min(h * 0.35, w * 0.28);
            add('roof', `M${n(x - 0.5)} ${n(y)}L${n(x + w * 0.1)} ${n(y - rh)}H${n(x + w * 0.9)}L${n(x + w + 0.5)} ${n(y)}z`);
            for (let i = 1; i < 4; i++) det += box(x + (w * i) / 4 - w * 0.04, y - rh * 0.75, w * 0.08, rh * 0.45);
            lt += box(x - 0.6, y, w + 1.2, Math.max(0.6, kH * 0.9));
          } else add('roofR', `M${n(x - 0.5)} ${n(y)}L${n(xm)} ${n(y - w * 0.6)}L${n(x + w + 0.5)} ${n(y)}z`);
        } else if (t === 'church') {
          // Kirchturm: Schaft, Schallluken, Uhr, spitzer Helm
          add('plain', front + side);
          add('copper', `M${n(x - w * 0.08)} ${n(y)}L${n(xm)} ${n(y - h * 0.42)}L${n(x + w * 1.08)} ${n(y)}z`);
          det += box(x + w * 0.3, y + h * 0.08, w * 0.4, h * 0.1);
          lt += `M${n(xm + w * 0.17)} ${n(y + h * 0.26)}a${n(w * 0.17)} ${n(w * 0.17)} 0 1 0 0 .1z`;
        } else if (t === 'dome') {
          // Kuppelbau: Unterbau mit Fenstern, Tambour, Kuppel mit Laterne und Glanz
          const r = w * 0.32, dy = y - r * 0.5;
          add('old', front + side);
          add('plain', box(xm - r * 0.95, dy, r * 1.9, r * 0.5));
          add('copper', `M${n(xm - r)} ${n(dy)}a${n(r)} ${n(r * 1.05)} 0 0 1 ${n(2 * r)} 0z` + box(xm - r * 0.12, dy - r * 1.35, r * 0.24, r * 0.32));
          lt += `M${n(xm + c.lx * r * 0.8)} ${n(dy - r * 0.1)}a${n(r * 0.85)} ${n(r * 0.9)} 0 0 ${c.lx < 0 ? 1 : 0} ${n(-c.lx * r * 0.5)} ${n(-r * 0.75)}l${n(c.lx * r * 0.12)} ${n(r * 0.08)}a${n(r * 0.75)} ${n(r * 0.8)} 0 0 ${c.lx < 0 ? 0 : 1} ${n(c.lx * r * 0.42)} ${n(r * 0.68)}z`;
        } else if (t === 'hall') {
          // Lagerhaus: Sägezahndach oder Giebel, Klinker
          add('hall', front + side);
          if (rf < 2) { const k = Math.max(2, Math.round(w / (8 * kH))), tw = w / k; let d = ''; for (let i = 0; i < k; i++) d += `M${n(x + i * tw)} ${n(y)}l${n(tw)} ${n(-h * 0.35)}v${n(h * 0.35)}z`; add('roof', d); }
          else add('roof', `M${n(x)} ${n(y)}L${n(xm)} ${n(y - h * 0.4)}L${n(x + w)} ${n(y)}z`);
        } else if (t === 'silo') {
          // Silogruppe: drei Zylinder mit Kuppeln
          const sw2 = w / 3;
          let d = side;
          for (let i = 0; i < 3; i++) d += `M${n(x + i * sw2 + 0.3)} ${n(yb)}V${n(y)}a${n(sw2 / 2 - 0.3)} ${n(sw2 * 0.25)} 0 0 1 ${n(sw2 - 0.6)} 0V${n(yb)}z`;
          add('plain', d);
          det += box(x + w * 0.4, y - h * 0.25, w * 0.2, h * 0.25);
        } else if (t === 'hotel') {
          // Hotel an der Promenade: breite Front mit Balkonbändern, Dachaufbau
          add('hotel', front + side);
          det += box(x + w * 0.3, y - h * 0.08, w * 0.4, h * 0.08);
          for (let yy = y + h * 0.1; yy < yb - h * 0.12; yy += 3.2 * kH) lt += box(x + w * 0.06, yy + 2.4 * kH, w * 0.88, 0.5 * kH);
        }
        if (t === 'glass' && h > tallest[0]) tallest = [h, xm, y];
        // nachts: dunkle und durchgehend erleuchtete Etagen brechen die Wiederholung der Fenstermuster
        if (lit > 0.5 && !far && h > 12 * kH && WINT.has(t)) fxHook(c, { t: 'bld', x: x + 1, y, w: w - 2, h, k: near ? kH : kH * 0.7 });
        if (lit && h > 12 * kH && t !== 'church') { if (R.chance(0.55)) off += box(x + 1, y + h * R.range(0.05, 0.6), w - 2, h * R.range(0.08, 0.3)); if (R.chance(0.35)) on += box(x + 1, y + h * R.range(0.1, 0.8), w - 2, 1.5 * kH); }
        x += sd;
      }
      if (!tvDone && x + w > tvX) {
        tvDone = true;
        const th = H * hs * (near ? 0.62 : L === 'mid' ? 0.5 : 0.36) * R.range(0.9, 1.1);
        tv = tvTower(c, tvX, yb, th, near ? mix(mix(P.lt, '#d6dadf', 0.5), hazeC, hz) : mix(mix(P.lt, sil, 0.55), hazeC, hz * 0.4), !far);
      }
      x += w + R.range(cfg.gap[0], cfg.gap[1]) * kH;
    }
    // Positionslichter auf dem höchsten Bau (nachts, in der Dämmerung, bei Regen)
    if ((lit || c.T.wx) && tallest[0] && !far) fxHook(c, { t: 'warn', x: tallest[1], y: tallest[2], r: Math.max(0.5, 0.8 * kH) });
    if ((lit || c.T.wx) && tallest[0] && !far) red = circ(tallest[1], tallest[2], Math.max(0.5, 0.8 * kH), '#ff4a3a') + circ(tallest[1], tallest[2], 2.6 * kH, '#ff4a3a', op(0.2));
    let s = tv && !near ? tv : '';
    if (!near) {
      // Umriss einmal ablegen; Fläche, Fenster und Lichter greifen per <use> darauf zu
      const id = `§${(c.k++).toString(36)}`;
      c.defs.push(`<path id="${id}" d="${ol}V${I(yb + 2)}H${I(x0 - 20)}z"/>`);
      const use = (f, a = '') => `<use href="#${id}" fill="${f}"${a}/>`;
      s += use(sil);
      if (!far && !night) s += use(dayPat(c, kH * 0.8, 'G', darken(sil, 0.25)), op(0.8));
      if (lit) s += far ? use(once(c, 'cf', () => pattern(c, 5, 4, `<path d="M1 1h1v1H1z" fill="${P.lamp}" fill-opacity=".5"/>`)), op(0.5 * lit + 0.15)) : use(nightPat(c, kH * 0.7, 'cnm', R), op(0.5 + lit * 0.4));
      if (sh) s += path(sh, P.shc, op(night ? 0.25 : 0.22));
    } else {
      const hz2 = (col) => mix(col, hazeC, hz);
      const glassC = hz2(night ? mix(P.dk, '#1d2b45', 0.5) : mix(mix(P.a3, '#5f86a6', 0.55), P.skyB, 0.25));
      const F = {
        glass: once(c, 'cgl', () => lin(c, [[0, night ? mix(glassC, P.skyB, 0.25) : mix(P.skyA, '#ffffff', 0.3)], [0.45, glassC], [1, darken(glassC, night ? 0.2 : 0.28)]])),
        office: hz2(night ? mix(P.dk, '#2a3040', 0.4) : mix(mix(P.mid, '#c3c6ca', 0.5), P.lt, 0.2)),
        band: hz2(night ? mix(P.dk, '#2c3442', 0.4) : mix(mix(P.lt, '#d2d6db', 0.4), P.a3, 0.1)),
        step: hz2(night ? mix(P.dk, '#3a3a44', 0.4) : mix(P.lt, '#d9cdb4', 0.5)),
        old: hz2(night ? mix(P.dk, '#3a3a44', 0.4) : mix(P.lt, '#e3d9c6', 0.45)),
        plain: hz2(night ? mix(P.dk, '#3a3a44', 0.35) : mix(P.lt, '#cfc6b4', 0.5)),
        hotel: hz2(night ? mix(P.dk, '#3a3e48', 0.4) : mix(P.lt, '#f1ece2', 0.55)),
        hall: hz2(night ? mix(P.dk, '#4a2e2a', 0.4) : mix('#a65a45', P.mid, 0.25)),
        roof: hz2(night ? darken(P.dk, 0.2) : mix('#4d5866', P.dk, 0.3)),
        roofR: hz2(night ? mix(P.dk, '#4a2a26', 0.4) : mix('#b4553f', P.a1, 0.2)),
        copper: hz2(night ? mix(P.dk, '#2d4a44', 0.4) : mix('#6fa58f', P.lt, 0.15)),
      };
      // Fensterart je Fläche: Glasraster, Raster, Bänder, Streifen
      const WIN = { glass: 'm', office: 'g', band: 'b', step: 's', old: 'g', hotel: 'b', hall: 'b' };
      const winC = mix(P.dk, P.skyA, 0.3);
      for (const g of ['glass', 'office', 'band', 'step', 'old', 'plain', 'hotel', 'hall', 'roof', 'roofR', 'copper']) {
        if (!G[g]) continue;
        if (!WIN[g]) { s += path(G[g], F[g]); continue; }
        const id = `§${(c.k++).toString(36)}`;
        c.defs.push(`<path id="${id}" d="${G[g]}"/>`);
        s += `<use href="#${id}" fill="${F[g]}"/>`;
        if (!night || c.blackout) s += `<use href="#${id}" fill="${dayPat(c, kH, WIN[g], g === 'glass' ? mix(P.dk, glassC, 0.4) : winC)}"/>`;
        if (lit) s += `<use href="#${id}" fill="${nightPat(c, kH, 'cnn', R)}"${op(0.45 + lit * 0.55)}/>`;
      }
      if (refl && !night) s += path(refl, '#ffffff', op(c.T.wx ? 0.08 : 0.16));
      if (off) s += path(off, '#070a14', op(0.55));
      if (on && lit > 0.5) s += path(on, P.lamp, op(0.4 * lit));
      s += path(sh, P.shc, op(night ? 0.3 : 0.32)) + path(rim, 'none', ` stroke="${P.hl}" stroke-width="${n(0.8 * kH)}"${op(night ? 0.1 : 0.4)}`) + (det ? path(det, hz2(night ? darken(P.dk, 0.3) : mix(P.dk, '#3a414c', 0.4))) : '') + (lt ? path(lt, P.hl, op(night ? 0.12 : 0.45)) : '');
      // Dunst in Bodennähe über der Häuserreihe
      s += rect(x0, yb - H * 0.08 * hs, x1 - x0, H * 0.08 * hs, lin(c, [[0, hazeC, 0], [1, hazeC, night ? 0.25 : 0.35]])) + tv;
    }
    out += s + cr + red;
  }
  return out;
}
