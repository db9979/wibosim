// Foto-Nachbearbeitung der Stufe-3-Bilder (Pressefoto-Look): Das fertige SVG wird einmal in ein Canvas gezeichnet und
// dort wie ein Foto entwickelt – Tiefenunschärfe hinter der Schärfeebene, Glanz um helle Lichter bei Nacht und in der
// Dämmerung, leichte Randunschärfe des Objektivs, filmische Tonwerte (weiche Lichter, angehobenes Schwarz, etwas
// Kontrast in den Mitten, minimal weniger Sättigung), Vignette und feines Filmkorn.
// Alles sind Zeichenoperationen des Canvas (Verkleinern, Vergrößern, Überblendmodi): auf dem Handy rechnet das die
// Grafikkarte, und kein großes Bild muss in den Hauptspeicher zurückgelesen werden. Nur der Lichterauszug für den Glanz
// liest ein Achtel-Bild (160 × 90) aus.
// Tiefe: renderV3(p, { foto: {} }) liefert neben dem Bild den Umriss alles Nahen (bis kurz hinter das Hauptmotiv) als
// schnelles zweites SVG (weiße Flächen ohne Verläufe und Filter). Das Nahe bleibt scharf; der Rest wird je nach Tiefe
// der Bildzeile weichgezeichnet (Zerstreuungskreis wie beim Objektiv, siehe rowWeights).
// Stellschrauben: FOTO (siehe docs/GRAFIK.md, Abschnitt „Foto-Nachbearbeitung“).
import { hash } from '../rng.js';

/** Stellschrauben der Nachbearbeitung */
export const FOTO = {
  bigMax: 1280,      // Großbild höchstens so breit (Pixel); breitere Bestellungen werden darauf begrenzt
  listMax: 640,      // Listenbild höchstens so breit
  dofK: 46,          // Unschärfe des fernen Hintergrunds in Pixeln bei 1280 Breite = dofK / Schärfeebene (m)
  dofMax: 6,         // höchstens so viele Pixel (bei 1280)
  dofMin: 0.9,       // darunter keine Tiefenunschärfe (weite Totale mit fernem Hauptmotiv)
  dofNear: 0.45,     // Boden vor der Schärfeebene weniger weich als der Hintergrund
  contrast: 0.3,     // Kontrast in den Mitten (Deckkraft „weiches Licht“ des Bildes über sich selbst)
  lift: 0.022,       // angehobenes Schwarz (Film hat kein reines Schwarz)
  white: 248,        // Weißpunkt (weiche Lichter statt ausgefressenem Weiß)
  desat: 0,       // Sättigung etwas zurück (keine Übersättigung)
  vig: 0.22,         // Vignette in den Ecken (Abdunklung), nachts etwas mehr
  grain: 0.045,      // Filmkorn (Deckkraft der Kornkachel, Überlagern); nachts mehr (höhere Empfindlichkeit)
  edge: 0.6,         // Randunschärfe in den Ecken (Deckkraft der weichen Ebene)
  bloomNight: 0.8,   // Glanz um helle Lichter nachts
  bloomDusk: 0.4,    // in der Dämmerung, bei Regen und Gewitter
  bloomThr: 0.62,    // ab dieser Helligkeit (0…1) leuchtet ein Pixel
  budgetMs: 650,     // dauert ein Bild länger, gilt es als zu langsam; zweimal hintereinander → Nachbearbeitung aus
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/**
 * Gewicht der Weichzeichnung je Bildzeile (0…1, n Zeilen über die Bildhöhe) aus der Tiefe des Bodens in der Zeile:
 * Zerstreuungskreis ~ |1 − Zf / Z| hinter der Schärfeebene Zf, davor gedämpft (dofNear); über dem Horizont ganz.
 */
export function rowWeights(info, n) {
  const i = info ?? {}, Zf = Math.max(2, i.Zf ?? 30), hz = i.hz ?? 432, f = i.f ?? 1000, dy = Math.max(0.5, (i.camY ?? 1.6) - (i.standY ?? 0));
  const out = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const ys = ((k + 0.5) * 720) / n;   // Zeile im Maß des SVG (1280 × 720)
    let coc;
    if (ys <= hz + 1) coc = 1;
    else {
      const Z = (f * dy) / (ys - hz);
      coc = Z >= Zf ? 1 - Zf / Z : FOTO.dofNear * Math.min(1, Zf / Z - 1);
    }
    out[k] = smooth(0.08, 0.7, coc);
  }
  return out;
}

/** Parameter eines Bildes aus den Merkdaten von renderV3 (info = o.foto) für die Breite w × h und die Detailstufe */
export function fotoParams(info, w, h, detail = 'big') {
  const i = info ?? {};
  const s = w / 1280, night = !!i.night, dusk = i.tod === 'dusk' || i.tod === 'dawn';
  let dof = clamp(FOTO.dofK / Math.max(2, i.Zf ?? 30), 0, FOTO.dofMax);
  if (i.room) dof *= 0.8;
  if (i.wx === 'fog') dof *= 0.6;   // im Nebel ist der Hintergrund ohnehin weich
  const dofPx = detail === 'big' && i.near && dof >= FOTO.dofMin ? dof * s : 0;
  const bloom = night ? FOTO.bloomNight : dusk || i.wx === 'rain' || i.wx === 'storm' ? FOTO.bloomDusk : 0;
  return {
    w, h, s, dofPx, rowW: dofPx ? rowWeights(i, 24) : null, bloom, seed: hash(`${i.key ?? ''}|korn`),
    vig: FOTO.vig * (night ? 1.3 : 1), grain: FOTO.grain * (night ? 1.25 : 1) * (detail === 'big' ? 1 : 0.6),
    edge: detail === 'big' ? FOTO.edge : 0,
  };
}

/** Lichterauszug für den Glanz: nur was heller als thr ist, weich ausgeblendet und leicht warm (in place, RGBA) */
export function brightPass(px, thr = FOTO.bloomThr) {
  for (let j = 0; j < px.length; j += 4) {
    const L = (0.2126 * px[j] + 0.7152 * px[j + 1] + 0.0722 * px[j + 2]) / 255;
    const k = smooth(thr, Math.min(1, thr + 0.22), L);
    px[j] = px[j] * k; px[j + 1] = px[j + 1] * k * 0.94; px[j + 2] = px[j + 2] * k * 0.82; px[j + 3] = 255;
  }
  return px;
}

/** Kantenlänge der Kornkachel */
export const GT = 192;
/**
 * Kornkachel (GT × GT, RGBA, grau um 128) aus dem Startwert: feines Korn je Pixel plus Klumpen je 2 × 2, einfarbig.
 * Deterministisch: gleicher Startwert (aus dem Meldungsschlüssel) → gleiche Kachel.
 */
export function grainTile(seed) {
  const t = new Uint8ClampedArray(GT * GT * 4);
  const hh = (a) => { a = Math.imul(a ^ (a >>> 16), 0x7feb352d); a = Math.imul(a ^ (a >>> 15), 0x846ca68b); return ((a ^ (a >>> 16)) >>> 0) / 4294967296 - 0.5; };
  const s = seed >>> 0;
  for (let y = 0, j = 0; y < GT; y++) {
    for (let x = 0; x < GT; x++, j += 4) {
      // Klumpen kacheln nahtlos (x >> 1 bei gerader Kantenlänge)
      const v = 128 + 150 * (hh(s ^ Math.imul(y * GT + x + 1, 0x9e3779b1)) * 0.6 + hh((s + 0x5bd1e995) ^ Math.imul((y >> 1) * GT + (x >> 1) + 1, 0x85ebca6b)) * 0.9);
      t[j] = t[j + 1] = t[j + 2] = v; t[j + 3] = 255;
    }
  }
  return t;
}

// ---------------------------------------------------------------- Browser: Ebenen im Canvas zusammensetzen
const hasCanvas = () => typeof OffscreenCanvas === 'function' || (typeof document !== 'undefined' && typeof document.createElement === 'function');
let off = false, slow = 0;
/** Messwerte und Zustand (für Smoketest und Auswertung) */
export const fotoStats = { n: 0, ms: [], fail: 0, off: '' };
/** Nachbearbeitung möglich und nicht abgeschaltet? (ohne Canvas, nach Fehlern oder wenn sie zu langsam war: nein) */
export function fotoOk() {
  if (off || !hasCanvas() || typeof ImageData !== 'function') return false;
  try { if (globalThis.localStorage?.getItem('wiboFoto') === '0') return false; } catch { /* privat: egal */ }
  return true;
}
/** abschalten (Grund steht in fotoStats.off); das Spiel zeigt dann die einfach gerasterten SVG-Bilder */
export function fotoOff(why) { off = true; fotoStats.off = why; }
/** Dauer eines Bildes melden: zweimal hintereinander über dem Budget (oder einmal weit darüber) → für diese Sitzung aus */
export function fotoTime(ms) {
  fotoStats.n++; fotoStats.ms.push(Math.round(ms));
  if (fotoStats.ms.length > 60) fotoStats.ms.shift();
  slow = ms > FOTO.budgetMs ? slow + 1 : 0;
  if (slow >= 2 || ms > FOTO.budgetMs * 3) fotoOff('langsam');
}

const canvas = (w, h) => (typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }));
const ctx2 = (cv) => cv.getContext('2d');
// Zwischenflächen werden wiederverwendet (je Verwendungsstelle und Größe eine): neue Canvas anzulegen kostet mehr als
// das Zeichnen selbst. Nur das Ergebnis (fotoCanvas) ist jedes Mal neu.
const pool = new Map();
function tmp(tag, w, h, read = false) {
  const k = `${tag}|${w}x${h}`;
  let cv = pool.get(k);
  if (!cv) { cv = canvas(w, h); if (read) cv.getContext('2d', { willReadFrequently: true }); pool.set(k, cv); if (pool.size > 64) pool.delete(pool.keys().next().value); }
  const x = ctx2(cv);
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  x.clearRect(0, 0, w, h);
  return cv;
}

/** halbieren (Mittelwert über die Glättung des Canvas) */
function half(src, sw, sh, tag) {
  const nw = Math.max(2, Math.round(sw / 2)), nh = Math.max(2, Math.round(sh / 2)), cv = tmp(tag, nw, nh), x = ctx2(cv);
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'low';
  x.drawImage(src, 0, 0, nw, nh);
  return cv;
}
/**
 * weichzeichnen: stufenweise halbieren bis etwa zum Radius (px), dann stufenweise wieder auf w × h vergrößern.
 * Halbtransparentes wird dabei richtig gewichtet (das Canvas rechnet vormultipliziert).
 */
function blurred(src, w, h, px, tag) {
  const lv = [src];
  for (let k = 2; k <= px * 1.6 && lv[lv.length - 1].width > 8; k *= 2) { const p = lv[lv.length - 1]; lv.push(half(p, p.width, p.height, `${tag}${k}`)); }
  if (lv.length === 1) return src;
  let cur = lv[lv.length - 1];
  for (let i = lv.length - 2; i >= 1; i--) {
    const t = lv[i], x = ctx2(t);
    x.globalCompositeOperation = 'copy'; x.imageSmoothingEnabled = true;
    x.drawImage(cur, 0, 0, t.width, t.height);
    cur = t;
  }
  const o = tmp(`${tag}o`, w, h), ox = ctx2(o);
  ox.imageSmoothingEnabled = true; ox.imageSmoothingQuality = 'medium';
  ox.drawImage(cur, 0, 0, w, h);
  return o;
}
/** Löcher (durchsichtige Stellen) mit den Farben der Umgebung füllen: Pyramide abwärts, dann je Stufe dahinterlegen */
function fillHoles(src, levels = 5) {
  const lv = [src];
  for (let i = 0; i < levels && lv[lv.length - 1].width > 8; i++) { const p = lv[lv.length - 1]; lv.push(half(p, p.width, p.height, `loch${i}`)); }
  for (let i = lv.length - 2; i >= 0; i--) {
    const x = ctx2(lv[i]);
    x.globalCompositeOperation = 'destination-over'; x.imageSmoothingEnabled = true;
    x.drawImage(lv[i + 1], 0, 0, lv[i].width, lv[i].height);
  }
  return src;
}

let grainKey = null, grainCv = null;
function grainCanvas(seed) {
  if (grainKey === seed && grainCv) return grainCv;
  const cv = canvas(GT, GT);
  ctx2(cv).putImageData(new ImageData(grainTile(seed), GT, GT), 0, 0);
  grainKey = seed; grainCv = cv;
  return cv;
}

/**
 * Nachbearbeitung im Canvas: img = gerastertes Bild (Image, ImageBitmap oder Canvas), silImg = Umriss des Nahen
 * (SVG o.foto.near als Bild, oder null: keine Tiefenunschärfe), info = Merkdaten aus renderV3 (o.foto).
 * Liefert ein Canvas in w × h. tm(name): optionaler Zeitmesser je Schritt.
 * Wenige Durchgänge in voller Größe: Bild, weiche Ebene (Tiefe und Rand zusammen), Glanz, Kontrast, Sättigung,
 * Tonwerte mit Vignette, Korn. Alles Weitere rechnet in halber oder kleinerer Größe.
 */
export function fotoCanvas(img, silImg, w, h, info, detail = 'big', tm = null) {
  const prm = fotoParams(info, w, h, detail);
  const cv = canvas(w, h), x = ctx2(cv);
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0, w, h);
  if (info.moves?.length) motion(x, cv, w, info);
  tm?.('bild', x);
  const hb = half(cv, w, h, 'halb'), mw = hb.width, mh = hb.height;   // halbe Größe: Quelle für Tiefe, Rand und Glanz
  // 1. weiche Ebene in halber Größe: Tiefenunschärfe (Hintergrund ohne das Nahe, Löcher mit der Umgebung gefüllt,
  //    unter der Tiefenmaske) und darüber die Randunschärfe des Objektivs (zu den Ecken hin)
  let layer = null;
  if (prm.dofPx && silImg) {
    // Umriss einmal rastern, dann um ein Pixel erweitert (kein weicher Saum über den Kanten des Nahen)
    const s0 = tmp('umriss', mw, mh);
    ctx2(s0).drawImage(silImg, 0, 0, mw, mh);
    tm?.('umriss', ctx2(s0));
    const sd = tmp('umriss+', mw, mh), sx = ctx2(sd);
    for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) sx.drawImage(s0, dx, dy);
    const bg = tmp('hinten', mw, mh), bx = ctx2(bg);
    bx.drawImage(hb, 0, 0);
    bx.globalCompositeOperation = 'destination-out';
    bx.drawImage(sd, 0, 0);
    fillHoles(bg);
    layer = blurred(bg, mw, mh, prm.dofPx / 2, 'tief');
    // Maske: Gewicht je Zeile (senkrechter Verlauf), im Umriss des Nahen ausgespart
    const m = tmp('maske', mw, mh), mx = ctx2(m), gr = mx.createLinearGradient(0, 0, 0, mh);
    prm.rowW.forEach((v, k) => gr.addColorStop((k + 0.5) / prm.rowW.length, `rgba(0,0,0,${v.toFixed(3)})`));
    mx.fillStyle = gr; mx.fillRect(0, 0, mw, mh);
    mx.globalCompositeOperation = 'destination-out';
    mx.drawImage(sd, 0, 0);
    const lx = ctx2(layer);
    lx.globalCompositeOperation = 'destination-in';
    lx.drawImage(m, 0, 0);
    lx.globalCompositeOperation = 'source-over';
    tm?.('tiefe', x);
  }
  if (prm.edge > 0) {
    const e = tmp('rand', mw, mh), ex = ctx2(e);
    ex.drawImage(hb, 0, 0);
    ex.globalCompositeOperation = 'destination-in';
    const gr = ex.createRadialGradient(mw / 2, mh / 2, Math.min(mw, mh) * 0.42, mw / 2, mh / 2, Math.hypot(mw, mh) * 0.55);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${prm.edge})`);
    ex.fillStyle = gr; ex.fillRect(0, 0, mw, mh);
    if (layer) ctx2(layer).drawImage(e, 0, 0); else layer = e;
  }
  if (layer) { x.drawImage(layer, 0, 0, w, h); tm?.('weich', x); }
  // 2. Glanz um helle Lichter (Lampen, Fenster, Scheinwerfer): Lichterauszug klein, weich in zwei Weiten, aufgehellt
  if (prm.bloom > 0) {
    const bw = Math.max(16, Math.round(w / 8)), bh = Math.max(9, Math.round(h / 8));
    const s = tmp('licht', bw, bh, true), sx = s.getContext('2d', { willReadFrequently: true });
    sx.drawImage(hb, 0, 0, bw, bh);
    const id = sx.getImageData(0, 0, bw, bh);
    brightPass(id.data);
    sx.putImageData(id, 0, 0);
    const g1 = blurred(s, bw, bh, 2, 'glanz1'), g2 = blurred(s, bw, bh, 6, 'glanz2'), gx = ctx2(g1);
    gx.globalCompositeOperation = 'lighter'; gx.globalAlpha = 0.8;
    gx.drawImage(g2, 0, 0);
    x.save();
    x.globalCompositeOperation = 'screen'; x.globalAlpha = Math.min(1, prm.bloom * 0.75);
    x.drawImage(g1, 0, 0, w, h);
    x.restore();
    tm?.('glanz', x);
  }
  // 3. Tonwerte: Kontrast in den Mitten (weiches Licht des Bildes über sich selbst), etwas weniger Sättigung, dann in
  //    einem Verlauf angehobenes Schwarz, weichere Lichter (Weißpunkt), minimal warme Mitte und Vignette
  x.save();
  if (FOTO.contrast > 0) { x.globalCompositeOperation = 'soft-light'; x.globalAlpha = FOTO.contrast; x.drawImage(cv, 0, 0); }
  if (FOTO.desat > 0) { x.globalCompositeOperation = 'saturation'; x.globalAlpha = FOTO.desat; x.fillStyle = '#808080'; x.fillRect(0, 0, w, h); }
  x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  x.fillStyle = toneGradient(x, w, h, prm.vig); x.fillRect(0, 0, w, h);
  tm?.('tonwerte', x);
  // 4. Filmkorn: Kachel aus dem Meldungsschlüssel, überlagert (wirkt in den Mitten am stärksten), versetzt angelegt
  const pat = x.createPattern(grainCanvas(prm.seed), 'repeat');
  x.globalCompositeOperation = 'overlay'; x.globalAlpha = prm.grain;
  x.translate(-(prm.seed % GT), -((prm.seed >>> 8) % GT));
  x.fillStyle = pat; x.fillRect(0, 0, w + GT, h + GT);
  x.restore();
  tm?.('korn', x);
  return cv;
}

/**
 * Bewegungsunschärfe wie bei 1/60 s: an den Stellen, die gehende Figuren melden (Fuß des Schwungbeins, schwingende
 * Hand; [x, y, Radius, dx, dy] im Bildmaß W), wird der Ausschnitt mehrfach entlang der Bewegung versetzt und mit
 * weichem Rand zurückgelegt. Nur im Foto (Canvas) – im SVG liegt kein Filter auf Figuren.
 */
function motion(x, cv, w, info) {
  const k = w / (info.W ?? 1280);
  // die größten 24 Stellen; Hilfsleinwand in Stufen von 16 px (wird wiederverwendet statt je Stelle neu angelegt)
  const list = info.moves.filter((m) => m[2] * k >= 2 && Math.hypot(m[3], m[4]) * k >= 0.5).sort((a, b) => b[2] - a[2]).slice(0, 24);
  for (const [mx, my, r0, dx0, dy0] of list) {
    const r = Math.ceil(r0 * k), dx = dx0 * k, dy = dy0 * k;
    const s = (((2 * r + 2) >> 4) + 1) << 4, sx = Math.round(mx * k) - (s >> 1), sy = Math.round(my * k) - (s >> 1);
    const t = tmp('bewegung', s, s), tx = ctx2(t);
    tx.drawImage(cv, sx, sy, s, s, 0, 0, s, s);
    tx.globalAlpha = 0.28;
    for (const f of [-0.5, -0.25, 0.25, 0.5]) tx.drawImage(cv, sx, sy, s, s, f * dx, f * dy, s, s);
    tx.globalAlpha = 1; tx.globalCompositeOperation = 'destination-in';
    const g = tx.createRadialGradient(s / 2, s / 2, r * 0.35, s / 2, s / 2, r);
    g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
    tx.fillStyle = g; tx.fillRect(0, 0, s, s);
    x.drawImage(t, sx, sy);
  }
}

/**
 * Tonwerte und Vignette als ein Verlauf, der normal darübergelegt wird: Grau c mit Deckkraft a ergibt
 * y = x · (1 − a) + a · c. In der Mitte heben a und c Schwarz auf FOTO.lift und senken Weiß auf FOTO.white; zum Rand
 * hin dunkelt mehr Deckkraft ab (Vignette), das angehobene Schwarz bleibt. Liefert [[Lage, Grau, Deckkraft], …].
 */
export function toneStops(vig) {
  const lift = FOTO.lift * 255, a0 = (255 + lift - FOTO.white) / 255;
  return [[0, 0], [0.55, vig * 0.35], [1, vig]].map(([t, v]) => {
    const a = 1 - (1 - a0) * (1 - v);
    return [t, Math.round(lift / a), a];
  });
}
export function toneGradient(x, w, h, vig) {
  const g = x.createRadialGradient(w / 2, h * 0.52, Math.min(w, h) * 0.3, w / 2, h * 0.52, Math.hypot(w, h) * 0.56);
  for (const [t, c, a] of toneStops(vig)) g.addColorStop(t, `rgba(${c},${c},${c},${a.toFixed(3)})`);
  return g;
}

/** Bildgröße für die Nachbearbeitung (Großbild bis 1280, Listenbild bis 640 Pixel breit, 16 : 9) */
export function fotoSize(w, detail) {
  const fw = Math.min(w, detail === 'big' ? FOTO.bigMax : FOTO.listMax);
  return { w: fw, h: Math.round((fw * 9) / 16) };
}

/** Canvas → Blob (WebP, sonst JPEG) */
export async function toBlob(cv, type, q = 0.86) {
  if (typeof cv.convertToBlob === 'function') return cv.convertToBlob({ type, quality: q });
  return new Promise((res) => cv.toBlob(res, type, q));
}
