// Bewegtbild im Browser: baut aus renderV3(p, { film: {} }) die Animationsebene (film.js, filmHtml) mit ihren Bildern.
// Grundbild (ohne Akteure) wie jedes Großbild über foto.js entwickelt; die Posen der Akteure bekommen denselben Look
// (Licht- und Farbstimmung der Szene, Tonwerte und Vignette an ihrem Platz im Bild, Tiefenunschärfe nach ihrer Tiefe),
// die Vorderplatten sind das entwickelte Grundbild, ausgeschnitten auf das, was vor einer Tiefenstaffel steht.
// Alles wird einmal je Meldung gerechnet (in kleinen Schritten zwischen den Bildern) und für höchstens zwei Filme
// gemerkt; bewegt wird danach nur noch mit transform und opacity (CSS-Animationen, Grafikkarte).
import { renderV3 } from './index.js';
import { fotoOk, fotoCanvas, fotoParams, toneGradient, grainTile, GT, FOTO } from './foto.js';
import { filmHtml } from './film.js';

const hasDom = typeof document !== 'undefined';
const keep = new Map();   // Schlüssel → Promise des fertigen Films (höchstens 2)
/** Messwerte (Smoketest, Auswertung) */
export const filmStats = { n: 0, ms: [], fail: 0 };

const el = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
const tick = () => new Promise((r) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 120 }) : setTimeout(r, 0)));
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
async function loadSvg(svg) {
  const u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const img = new Image();
  img.decoding = 'async';
  img.src = u;
  try { await img.decode(); } finally { URL.revokeObjectURL(u); }
  return img;
}

/** Kornkachel als Bild mit Deckkraft (hell und dunkel um Grau), damit sie ohne Mischmodus darübergelegt werden kann */
let grainUrl = null;
async function grain() {
  if (grainUrl) return grainUrl;
  const t = grainTile(0x5eed), cv = el(GT, GT), x = cv.getContext('2d'), id = x.createImageData(GT, GT);
  for (let j = 0; j < t.length; j += 4) {
    const v = t[j] - 128, a = Math.min(255, Math.abs(v) * 2.2);
    id.data[j] = id.data[j + 1] = id.data[j + 2] = v > 0 ? 255 : 0; id.data[j + 3] = a;
  }
  x.putImageData(id, 0, 0);
  const b = await new Promise((r) => cv.toBlob(r, 'image/png'));
  grainUrl = b ? URL.createObjectURL(b) : null;
  return grainUrl;
}

/**
 * Film zu einem Plan bauen (oder aus dem Speicher). w: Breite des Rasters (höchstens 1280). Liefert
 * { d (Merkdaten), html, src: Map(data-c → Canvas) } oder null.
 */
export function filmBuild(key, p, w) {
  const k = `${key}|${w}`;
  if (keep.has(k)) { const v = keep.get(k); keep.delete(k); keep.set(k, v); return v; }
  const job = build(p, w).catch(() => { filmStats.fail++; return null; });
  keep.set(k, job);
  while (keep.size > 2) keep.delete(keep.keys().next().value);
  return job;
}

async function build(p, w) {
  if (!hasDom || !fotoOk()) return null;
  const t0 = performance.now();
  const step = tick;
  const fo = {}, fm = {};
  // Niederschlag nicht ins Grundbild: Regen und Schnee fallen in der Wetterebene, die in die Kamera wandert
  // (fx/wxanim.js); gezeichnete Striche stünden sonst still darunter
  const svg = renderV3(p, { detail: 'big', idp: 'v', label: false, fx: {}, foto: fo, film: fm, wx: false });
  if (!fm.T) return null;
  w = Math.min(FOTO.bigMax, Math.max(320, Math.round(w)));
  const h = Math.round((w * 9) / 16), s = w / fm.W;
  await step();
  // ------------------------------------------------ Grundbild (ohne Akteure), entwickelt wie jedes Großbild
  const img = await loadSvg(svg), sil = fo.near ? await loadSvg(fo.near).catch(() => null) : null;
  await step();
  const dev = fotoCanvas(img, sil, w, h, fo, 'big');
  const base = el(w, h);
  base.getContext('2d').drawImage(dev, 0, 0);
  const src = new Map([['b', base]]);
  await step();
  // ------------------------------------------------ Look der Akteure: Stimmung und Tonwerte des ganzen Bildes
  const look = el(w, h), lx = look.getContext('2d');
  const grades = [];
  for (const g of fm.grade) {
    const gi = await loadSvg(g.svg).catch(() => null);
    if (!gi) continue;
    const gc = el(w, h);
    gc.getContext('2d').drawImage(gi, 0, 0, w, h);
    grades.push([g.mode, gc]);
    await step();
  }
  const veils = [];
  for (const v of fm.veils ?? []) {
    const vi = await loadSvg(v).catch(() => null), vc = el(w, h);
    if (vi) vc.getContext('2d').drawImage(vi, 0, 0, w, h);
    veils.push(vc);
  }
  const prm = fotoParams(fo, w, h, 'big');
  lx.fillStyle = toneGradient(lx, w, h, prm.vig); lx.fillRect(0, 0, w, h);
  await step();
  // ------------------------------------------------ Posen: je Akteur ein Streifen, an seinem Platz im Bild entwickelt
  if (fm.atlas) {
    const atlas = await loadSvg(fm.atlas.svg);
    const AW = fm.atlas.w * s, AH = fm.atlas.h * s;
    for (let i = 0; i < fm.movers.length; i++) {
      const m = fm.movers[i], [ax, ay, cw, ch] = m.cell;
      const pw = Math.max(1, Math.round(cw * s)), ph = Math.max(1, Math.round(ch * s));
      const strip = el(pw * m.n, ph), x = strip.getContext('2d');
      x.drawImage(atlas, -ax * s, -ay * s, AW, AH);
      const shape = el(pw * m.n, ph);
      shape.getContext('2d').drawImage(strip, 0, 0);
      // Lage der Posen im Bild (in Pixeln des Rasters): dort wirken Stimmung und Vignette
      const ox = (m.box[0] - 2) * s, oy = (m.box[1] - 2) * s;
      for (let j = 0; j < m.n; j++) {
        x.save();
        x.beginPath(); x.rect(j * pw, 0, pw, ph); x.clip();
        for (const [mode, gc] of grades) { x.globalCompositeOperation = mode; x.drawImage(gc, ox, oy, pw, ph, j * pw, 0, pw, ph); }
        if (FOTO.contrast > 0) { x.globalCompositeOperation = 'soft-light'; x.globalAlpha = FOTO.contrast; x.drawImage(strip, j * pw, 0, pw, ph, j * pw, 0, pw, ph); x.globalAlpha = 1; }
        x.globalCompositeOperation = 'source-over';
        if (m.veil >= 0 && veils[m.veil]) x.drawImage(veils[m.veil], ox, oy, pw, ph, j * pw, 0, pw, ph);
        x.drawImage(look, ox, oy, pw, ph, j * pw, 0, pw, ph);
        x.restore();
      }
      x.globalCompositeOperation = 'destination-in';
      x.drawImage(shape, 0, 0);
      // abgeschnittene lange Schatten laufen zum Rand der Zelle weich aus
      if (m.fade?.some((v) => v > 0)) {
        x.globalCompositeOperation = 'destination-out';
        const [fl, fr, fb] = m.fade.map((v) => v * s);
        for (let j = 0; j < m.n; j++) {
          const x0 = j * pw;
          const edge = (ax0, ay0, ax1, ay1, rx, ry, rw, rh) => { const g = x.createLinearGradient(ax0, ay0, ax1, ay1); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(rx, ry, rw, rh); };
          if (fl) edge(x0, 0, x0 + fl, 0, x0, 0, fl, ph);
          if (fr) edge(x0 + pw, 0, x0 + pw - fr, 0, x0 + pw - fr, 0, fr, ph);
          if (fb) edge(0, ph, 0, ph - fb, x0, ph - fb, pw, fb);
        }
      }
      x.globalCompositeOperation = 'source-over';
      // Tiefenunschärfe wie im Grundbild: was hinter dem nahen Bereich steht, wird je nach Tiefe weich
      const coc = fo.cut != null && m.z > fo.cut ? smooth(0.08, 0.7, 1 - (fo.Zf ?? 30) / m.z) : 0;
      const bl = prm.dofPx * coc;
      if (bl >= 0.6) {
        const q = 1 / (1 + bl * 0.9), sm = el(strip.width * q, strip.height * q), sx = sm.getContext('2d');
        sx.imageSmoothingQuality = 'medium';
        sx.drawImage(strip, 0, 0, sm.width, sm.height);
        x.globalCompositeOperation = 'copy'; x.imageSmoothingQuality = 'medium';
        x.drawImage(sm, 0, 0, strip.width, strip.height);
        x.globalCompositeOperation = 'source-over';
      }
      src.set(`s${i}`, strip);
      await step();
    }
  }
  // ------------------------------------------------ Vorderplatten: entwickeltes Grundbild, wo Näheres davorsteht
  for (let bi = 0; bi < fm.bands.length; bi++) {
    const b = fm.bands[bi];
    if (!b.svg) continue;
    const pi = await loadSvg(b.svg).catch(() => null);
    if (!pi) continue;
    const [x0, y0, x1, y1] = b.rect.map((v) => v * s);
    const pc = el(x1 - x0, y1 - y0), px = pc.getContext('2d');
    px.drawImage(base, -x0, -y0);
    px.globalCompositeOperation = 'destination-in';
    px.drawImage(pi, -x0, -y0, w, h);
    src.set(`p${bi}`, pc);
    await step();
  }
  const html = filmHtml(fm, { grain: await grain(), gs: GT / Math.min(2, globalThis.devicePixelRatio || 1) });
  filmStats.n++; filmStats.ms.push(Math.round(performance.now() - t0));
  if (filmStats.ms.length > 20) filmStats.ms.shift();
  return { d: fm, html, src, w, h };
}

/** fertigen Film in ein Bild einsetzen (Platzhalter-Canvas mit den Bildern füllen); liefert die Ebene */
export function filmMount(host, f) {
  host.insertAdjacentHTML('afterbegin', f.html);
  const layer = host.firstElementChild;
  for (const cv of layer.querySelectorAll('canvas[data-c]')) {
    const s = f.src.get(cv.dataset.c);
    if (!s) { cv.remove(); continue; }
    // die fertige Fläche selbst einsetzen (kein zweiter Bildspeicher); hängt sie schon woanders, eine Kopie
    if (!s.isConnected) {
      s.className = cv.className; s.style.cssText = cv.style.cssText; s.dataset.c = cv.dataset.c;
      cv.replaceWith(s);
      continue;
    }
    cv.width = s.width; cv.height = s.height;
    cv.getContext('2d').drawImage(s, 0, 0);
  }
  return layer;
}
