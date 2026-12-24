// Zeichner für Szenenbilder des Infomonitors – läuft als eigener Kindprozess (sceneart.js startet ihn bei Bedarf und beendet
// ihn nach einer Weile ohne Arbeit). Warum ein eigener Prozess: resvg bricht bei manchen Szenen mit einem Rust-Panic ab (z. B.
// halbtransparente Gruppe ganz außerhalb des Bildes), und ein Panic beendet den ganzen Node-Prozess. Ein Absturz trifft so nur
// diesen Zeichner – der Spielserver bleibt stehen, das Bild fällt auf die Textfassung zurück. Nebenbei läuft das Zeichnen
// (SVG bauen, rastern, Raster) auf einem anderen Kern und blockiert den Server nie.
//
// Je Auftrag {id, plan, w, h, mode}: Szene der Stufe 3 (art/v3, wie im Spiel) bzw. die ältere Szene, wenn Stufe 3 den Plan
// nicht kann; SVG bereinigen (sanitize), mit resvg auf w × h rastern (Ausschnitt mittig wie im Spiel, preserveAspectRatio
// slice), dann dither.js. Antwort {id, ok, data (2 Bit gepackt), ms} oder {id, ok: false, error}.
// Echte Schlagzeilen kommen nie ins Bild: Der Plan trägt nur Motiv, Kulisse, Licht und Bildzeichen (Kürzel fiktiver Firmen,
// feste Losungen) – siehe art/newsmatch.js.
import { createRequire } from 'node:module';
import { ditherScene, pack } from './dither.js';
import { fontFiles } from './fontmetrics.js';
import { colorJpeg } from './colorjob.js';
import { runPhoto } from './photojob.js';

const require = createRequire(import.meta.url);

// ---------------------------------------------------------------- Bereinigen (usvg-Normalform)
const NUM = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
const attr = (tag, name) => { const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`)); return m ? m[1] : null; };
const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
function matrixOf(tag) {
  const t = attr(tag, 'transform');
  if (!t) return null;
  const m = t.match(/^matrix\(([^)]*)\)$/);
  if (!m) return null;
  const v = (m[1].match(NUM) ?? []).map(Number);
  return v.length === 6 ? v : null;
}
const isLayer = (tag) => {
  const op = attr(tag, 'opacity');
  return (op !== null && Number(op) < 1) || /\s(clip-path|mask|filter)="/.test(tag);
};

/**
 * Gruppe mit Deckkraft um genau einen Pfad, der nur gefüllt oder nur umrandet ist: die Deckkraft wandert in den Pfad
 * (fill-opacity bzw. stroke-opacity), gleiches Bild ohne eigene Ebene. Eine Ebene in einer Ebene, deren Rahmen weit
 * über das Bild hinausreicht, bringt resvg zum Absturz (siehe sanitize).
 */
export function flatOpacity(norm) {
  return norm.replace(/<g opacity="([\d.]+)">\s*<path ([^>]*?)\/>\s*<\/g>/g, (all, op, at) => {
    const fillNone = / fill="none"/.test(` ${at}`), strokeNone = !/ stroke="/.test(` ${at}`) || / stroke="none"/.test(` ${at}`);
    if (fillNone === strokeNone) return all;
    const k = fillNone ? 'stroke-opacity' : 'fill-opacity', m = at.match(new RegExp(` ${k}="([\\d.]+)"`));
    const v = Math.round(Number(op) * (m ? Number(m[1]) : 1) * 1e5) / 1e5;
    return `<path ${m ? at.replace(m[0], ` ${k}="${v}"`) : `${at} ${k}="${v}"`}/>`;
  });
}

/**
 * Pfad d (usvg-Normalform: M, L, C, Z mit absoluten Zahlen) auf das Rechteck B = [x0, y0, x1, y1] klemmen (jeder Punkt
 * auf den nächsten Punkt von B). Für Punkte im Inneren von B ändert das die Umlaufzahl nicht, solange jede Strecke, die
 * B verlässt, achsparallel ist oder ganz in einer äußeren Halbebene liegt (dort liegt auch die geklemmte Strecke auf
 * dem Rand): Füllung und Kontur im Inneren bleiben gleich. Sonst (schräge Kante über den Rand): null, Pfad bleibt.
 */
export function clampPath(d, B) {
  const tok = d.match(/[MLCZ]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi);
  if (!tok) return null;
  const inB = (x, y) => x >= B[0] && x <= B[2] && y >= B[1] && y <= B[3];
  const side = (pts) => [pts.every(([x]) => x <= B[0]), pts.every(([x]) => x >= B[2]), pts.every(([, y]) => y <= B[1]), pts.every(([, y]) => y >= B[3])].some(Boolean);
  const cl = ([x, y]) => [Math.min(B[2], Math.max(B[0], x)), Math.min(B[3], Math.max(B[1], y))];
  const out = [];
  let cur = null, start = null, moved = false, i = 0;
  const num = () => Number(tok[i++]);
  while (i < tok.length) {
    const c = tok[i++].toUpperCase();
    if (c === 'M') { cur = start = [num(), num()]; out.push(['M', [cur]]); }
    else if (c === 'L') {
      const p = [num(), num()];
      if (!cur) return null;
      if (!(inB(...cur) && inB(...p)) && !(cur[0] === p[0] || cur[1] === p[1]) && !side([cur, p])) return null;
      out.push(['L', [p]]); cur = p;
    } else if (c === 'C') {
      const q = [[num(), num()], [num(), num()], [num(), num()]];
      if (!cur) return null;
      const all = [cur, ...q];
      if (!all.every((p) => inB(...p)) && !side(all)) return null;
      out.push(['C', q]); cur = q[2];
    } else if (c === 'Z') {
      if (cur && start && !(inB(...cur) && inB(...start)) && !(cur[0] === start[0] || cur[1] === start[1]) && !side([cur, start])) return null;
      out.push(['Z', []]); cur = start;
    } else return null;
    if (out.at(-1)[1].some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) return null;
  }
  const f = (v) => String(Math.round(v * 1000) / 1000);
  const res = out.map(([c, ps]) => c + ps.map((p) => { const q = cl(p); if (q[0] !== p[0] || q[1] !== p[1]) moved = true; return ` ${f(q[0])} ${f(q[1])}`; }).join('')).join(' ');
  return moved ? res : null;
}

/**
 * Drei Stellen, an denen resvg 2.6 mit einem Panic abbricht, umgehen – das sichtbare Bild bleibt gleich:
 *  - Eine Ebene (Gruppe mit Deckkraft, Ausschnitt, Filter) in einer Ebene, deren Rahmen weit über das Bild hinausreicht:
 *    resvg begrenzt den Rahmen der inneren Ebene mit dem Höchstrahmen der Leinwand, rechnet ihn aber in den
 *    Koordinaten der äußeren Ebene (verschoben) – das Rechteck wird leer, unwrap bricht ab. Abhilfe: einfache
 *    Deckkraft-Gruppen ohne Ebene (flatOpacity), und Pfade, die weit über das sichtbare Bild hinausreichen (Hochhaus 600 Einheiten über dem oberen Rand bei einem
 *    flachen Ausschnitt 1280 × 380), lassen eine Ebene in einer Gruppe mit Ausschnitt (clip-path) aus ihrem Rahmen
 *    fallen (geom.rs: fit_to_rect auf ein leeres Rechteck). Solche Pfade werden auf den sichtbaren Bereich plus Rand
 *    geklemmt (clampPath), wenn das am Inneren nichts ändert (keine Füllung mit Verlauf relativ zur Form).
 *  - Gruppen, die eine eigene Ebene brauchen (Deckkraft, Ausschnitt, Maske, Filter), aber ganz außerhalb des sichtbaren
 *  - Gruppen, die eine eigene Ebene brauchen (Deckkraft, Ausschnitt, Maske, Filter), aber ganz außerhalb des sichtbaren
 *    Bildes liegen, fallen weg (unsichtbar).
 *  - Filterbereiche (relativ zur Form, z. B. −30 % … +160 %) werden auf den sichtbaren Bereich plus Rand begrenzt
 *    (filterUnits userSpaceOnUse): Ein riesiger Filterbereich weit über das Bild hinaus lässt resvg sonst abstürzen.
 * norm = SVG in der Normalform von usvg (Resvg#toString: nur g/path/image, absolute Pfade, Transformation als matrix),
 * vis = sichtbarer Bereich in Nutzerkoordinaten [x0, y0, x1, y1], px = Nutzereinheiten je Ausgabepixel.
 */
export function sanitize(norm, vis, px = 1) {
  const re = /<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g;
  const stack = [];
  const drops = [];
  let defs = 0, m;
  const grow = (f, b) => { if (!b) return; if (!f.bb) f.bb = b.slice(); else { f.bb[0] = Math.min(f.bb[0], b[0]); f.bb[1] = Math.min(f.bb[1], b[1]); f.bb[2] = Math.max(f.bb[2], b[2]); f.bb[3] = Math.max(f.bb[3], b[3]); } };
  const cur = () => stack.at(-1)?.mx ?? [1, 0, 0, 1, 0, 0];
  const boxOf = (pts, mx, pad) => {
    if (pts.length < 2) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i + 1 < pts.length; i += 2) {
      const X = mx[0] * pts[i] + mx[2] * pts[i + 1] + mx[4], Y = mx[1] * pts[i] + mx[3] * pts[i + 1] + mx[5];
      if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
    }
    const s = Math.sqrt(Math.abs(mx[0] * mx[3] - mx[1] * mx[2])) || 1;
    return [x0 - pad * s, y0 - pad * s, x1 + pad * s, y1 + pad * s];
  };
  const filters = new Map();   // Kennung → {at, end, tag, x, y, w, h, user, reg: Bereich der Nutzer, ok: nur ohne Transformation}
  // Klemmrechteck: sichtbarer Bereich plus halbe kürzere Seite; Farbverläufe und Muster, die sich auf die Form beziehen
  // (objectBoundingBox), schließen das Klemmen aus
  const mg = Math.min(vis[2] - vis[0], vis[3] - vis[1]) * 0.5, CB = [vis[0] - mg, vis[1] - mg, vis[2] + mg, vis[3] + mg];
  const userPaint = new Set();
  const clamps = [];
  const out = (b, extra = 0) => !b || b[2] + extra < vis[0] + px || b[0] - extra > vis[2] - px || b[3] + extra < vis[1] + px || b[1] - extra > vis[3] - px;
  while ((m = re.exec(norm))) {
    const [all, close, name, rest, self] = m;
    if (name === 'filter' && !close) {
      const id = attr(all, 'id');
      if (id) filters.set(id, { at: m.index, end: re.lastIndex, tag: all, x: Number(attr(all, 'x') ?? -0.1), y: Number(attr(all, 'y') ?? -0.1), w: Number(attr(all, 'width') ?? 1.2), h: Number(attr(all, 'height') ?? 1.2), user: attr(all, 'filterUnits') === 'userSpaceOnUse', reg: null, ok: true });
    }
    if ((name === 'linearGradient' || name === 'radialGradient') && !close && attr(all, 'gradientUnits') === 'userSpaceOnUse') userPaint.add(attr(all, 'id'));
    if (name === 'defs' || name === 'clipPath' || name === 'mask' || name === 'pattern' || name === 'filter' || name === 'linearGradient' || name === 'radialGradient') {
      if (!close && !self) defs++;
      else if (close) defs--;
      continue;
    }
    if (defs > 0) continue;
    if (name === 'g' || name === 'svg') {
      if (close) {
        const f = stack.pop();
        if (!f) continue;
        // Filter (Weichzeichnen, Leuchten) reichen über die Form hinaus: großzügiger Rand
        const fl = f.filter ? filters.get(f.filter) : null;
        let reg = null;
        if (fl && f.bb) {
          // Filterbereich in Bildkoordinaten (nur ohne Transformation der Gruppe genau; sonst bleibt der Filter unverändert)
          const b = f.bb, bw = b[2] - b[0], bh = b[3] - b[1];
          reg = fl.user ? [fl.x, fl.y, fl.x + fl.w, fl.y + fl.h] : [b[0] + fl.x * bw, b[1] + fl.y * bh, b[0] + (fl.x + fl.w) * bw, b[1] + (fl.y + fl.h) * bh];
          if (!f.ident) fl.ok = false;
        }
        if (f.layer && out(reg ?? f.bb, 0)) drops.push([f.at, re.lastIndex]);
        else {
          if (fl && reg) fl.reg = fl.reg ? [Math.min(fl.reg[0], reg[0]), Math.min(fl.reg[1], reg[1]), Math.max(fl.reg[2], reg[2]), Math.max(fl.reg[3], reg[3])] : reg;
          if (stack.length) grow(stack.at(-1), f.bb);
        }
        continue;
      }
      const mx0 = matrixOf(all);
      const mx = mx0 ? mul(cur(), mx0) : cur();
      const f = { at: m.index, mx, ident: mx.every((v, i) => Math.abs(v - [1, 0, 0, 1, 0, 0][i]) < 1e-6), bb: null, layer: name === 'g' && isLayer(all), filter: attr(all, 'filter')?.match(/^url\(#([^)]+)\)$/)?.[1] ?? null };
      if (self) { if (f.layer) drops.push([m.index, re.lastIndex]); continue; }
      stack.push(f);
      continue;
    }
    if (close || !stack.length) continue;
    const top = stack.at(-1);
    if (name === 'path') {
      const d = attr(all, 'd') ?? '';
      const pts = (d.match(NUM) ?? []).map(Number);
      const sw = attr(all, 'stroke') && attr(all, 'stroke') !== 'none' ? Number(attr(all, 'stroke-width') ?? 1) / 2 + 1 : 0;
      grow(top, boxOf(pts, cur(), sw));
      const mx = cur(), paint = [attr(all, 'fill'), attr(all, 'stroke')].filter((v) => v && v.startsWith('url('));
      if (Math.abs(mx[1]) < 1e-9 && Math.abs(mx[2]) < 1e-9 && mx[0] > 0 && mx[3] > 0 && paint.every((v) => userPaint.has(v.slice(5, -1)))) {
        // Klemmrechteck in den Koordinaten des Pfads (nur Verschieben und Strecken)
        const B = [(CB[0] - mx[4]) / mx[0], (CB[1] - mx[5]) / mx[3], (CB[2] - mx[4]) / mx[0], (CB[3] - mx[5]) / mx[3]];
        const b = boxOf(pts, [1, 0, 0, 1, 0, 0], 0);
        if (b && (b[0] < B[0] || b[1] < B[1] || b[2] > B[2] || b[3] > B[3])) {
          const nd = clampPath(d, B);
          if (nd) { const at = all.indexOf(' d="') + 4; clamps.push([m.index + at, m.index + at + d.length, nd]); }
        }
      }
    } else if (name === 'image' || name === 'rect') {
      const x = Number(attr(all, 'x') ?? 0), y = Number(attr(all, 'y') ?? 0), w = Number(attr(all, 'width') ?? 0), h = Number(attr(all, 'height') ?? 0);
      grow(top, boxOf([x, y, x + w, y, x, y + h, x + w, y + h], cur(), 0));
    }
    void rest; void self;
  }
  // Filterbereiche begrenzen: sichtbarer Bereich plus Rand (8 Ausgabepixel), geschnitten mit dem bisherigen Bereich
  const edits = [];
  const pad = 8 * px;
  for (const fl of filters.values()) {
    if (!fl.reg || !fl.ok) continue;
    const r = [Math.max(fl.reg[0], vis[0] - pad), Math.max(fl.reg[1], vis[1] - pad), Math.min(fl.reg[2], vis[2] + pad), Math.min(fl.reg[3], vis[3] + pad)];
    if (r[2] - r[0] < px || r[3] - r[1] < px) continue;
    const keep = fl.tag.replace(/\s(x|y|width|height|filterUnits)="[^"]*"/g, '').replace(/\/?>$/, '');
    edits.push([fl.at, fl.end, `${keep} x="${r[0].toFixed(2)}" y="${r[1].toFixed(2)}" width="${(r[2] - r[0]).toFixed(2)}" height="${(r[3] - r[1]).toFixed(2)}" filterUnits="userSpaceOnUse"${fl.tag.endsWith('/>') ? '/>' : '>'}`]);
  }
  for (const [a, b] of drops) edits.push([a, b, '']);
  for (const e of clamps) edits.push(e);
  if (!edits.length) return flatOpacity(norm);
  edits.sort((a, b) => a[0] - b[0]);
  let s = '', pos = 0;
  for (const [a, b, t] of edits) { if (a < pos) continue; s += norm.slice(pos, a) + t; pos = b; }
  return flatOpacity(s + norm.slice(pos));
}

/** viewBox und sichtbarer Bereich für ein Ausgabeformat w × h (Ausschnitt mittig wie preserveAspectRatio slice) */
export function visible(svg, w, h) {
  const vb = (svg.match(/viewBox="([^"]*)"/)?.[1].match(NUM) ?? ['0', '0', String(w), String(h)]).map(Number);
  const [vx, vy, vw, vh] = vb;
  const s = Math.max(w / vw, h / vh);
  const cw = w / s, ch = h / s;
  return { vis: [vx + (vw - cw) / 2, vy + (vh - ch) / 2, vx + (vw + cw) / 2, vy + (vh + ch) / 2], px: 1 / s };
}

/** Wurzel auf Ausgabegröße setzen (viewBox und preserveAspectRatio bleiben: resvg schneidet selbst mittig zu) */
const sized = (svg, w, h) => svg.replace(/<svg\b([^>]*)>/, (all, a) => `<svg${a.replace(/\s(width|height)="[^"]*"/g, '')} width="${w}" height="${h}">`);

// ---------------------------------------------------------------- Zeichnen
let art = null, Resvg = null;
async function load() {
  if (art) return art;
  const [v3, scene] = await Promise.all([import('../../public/js/art/v3/index.js'), import('../../public/js/art/scene.js')]);
  ({ Resvg } = require('@resvg/resvg-js'));
  art = { renderV3: v3.renderV3, v3Supports: v3.v3Supports, renderScene: scene.renderScene };
  return art;
}
const FONT = () => ({ fontFiles: fontFiles(), loadSystemFonts: false, defaultFontFamily: 'Inter', sansSerifFamily: 'Inter' });

/** SVG der Szene zu einem Plan (Stufe 3, sonst die ältere Szene); detail 'big' für große Farbbilder (Papier-Ausgaben) */
export async function sceneSvg(plan, detail = 'list') {
  const a = await load();
  const v3 = a.v3Supports(plan) ? a.renderV3(plan, { detail, idp: 'e', label: false }) : null;
  return v3 ?? a.renderScene(plan, { idp: 'e', label: false });
}

/**
 * Auftrag ausführen: Plan → Stufen (2 Bit gepackt) für den Infomonitor, bzw. mit mode 'jpeg' ein farbiges JPEG für
 * Papier-Ausgaben (reMarkable: Szene in voller Detailstufe, Druck-Entwicklung in colorjob.js).
 */
export async function runJob({ plan, w, h, mode }) {
  const t0 = performance.now();
  const svg = await sceneSvg(plan, mode === 'jpeg' ? 'big' : 'list');
  const t1 = performance.now();
  const opts = { fitTo: { mode: 'original' }, background: '#ffffff', shapeRendering: 2, textRendering: 2, font: FONT() };
  const norm = new Resvg(sized(svg, w, h), opts).toString();
  const { vis, px } = visible(svg, w, h);
  const clean = sanitize(norm, vis, px);
  const t2 = performance.now();
  const img = new Resvg(sized(clean, w, h), opts).render();
  if (img.width !== w || img.height !== h) throw new Error(`Szenenbild hat die falsche Größe (${img.width}×${img.height})`);
  const t3 = performance.now();
  if (mode === 'jpeg') {
    const data = colorJpeg(img.pixels, w, h);
    const t4 = performance.now();
    return { data, ms: { svg: t1 - t0, prep: t2 - t1, raster: t3 - t2, dither: t4 - t3, all: t4 - t0 } };
  }
  const lv = ditherScene(img.pixels, w, h, mode);
  const t4 = performance.now();
  return { data: pack(lv, w, h), ms: { svg: t1 - t0, prep: t2 - t1, raster: t3 - t2, dither: t4 - t3, all: t4 - t0 } };
}

// ---------------------------------------------------------------- Kindprozess
if (process.send && process.env.WIBO_SCENE_CHILD === '1') {
  const IDLE_MS = Number(process.env.WIBO_SCENE_IDLE_MS) || 90_000;
  let idle = null;
  const arm = () => { clearTimeout(idle); idle = setTimeout(() => process.exit(0), IDLE_MS); };
  process.on('disconnect', () => process.exit(0));
  process.on('message', async (job) => {
    arm();
    try {
      const r = job.photo ? { data: runPhoto({ ...job.photo, w: job.w, h: job.h, mode: job.mode }), ms: null } : await runJob(job);
      process.send({ id: job.id, ok: true, data: r.data, ms: r.ms, rss: process.memoryUsage().rss });
    } catch (e) {
      process.send({ id: job.id, ok: false, error: String(e?.message ?? e).slice(0, 200) });
    }
    // resvg hält je Bild einige MB außerhalb des JS-Heaps, von denen V8 nichts weiß: nach jedem Auftrag aufräumen (Start mit
    // --expose-gc). Die Freigabe selbst läuft im nächsten Durchlauf der Ereignisschleife.
    globalThis.gc?.();
  });
  arm();
  process.send({ ready: true });
}
