// Vergleichsbögen für die Prototyp-Detailstufen der Nachrichtenbilder (server/public/js/art/proto/).
// Erzeugt Stufe 0 (heutige Engine) und Stufen 1–4 für drei Szenen, misst Größe (roh/gzip), Renderzeit im Browser
// und Bodenkontakt, und schreibt PNG-Bögen. Aufruf: node scripts/artproto.mjs <Ausgabeordner>
// Playwright wird aus der vorhandenen Installation geladen (nicht in package.json).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { scene as liveScene } from '../public/js/art/scene.js';
import { sceneA } from '../public/js/art/proto/sceneA.js';
import { sceneB } from '../public/js/art/proto/sceneB.js';
import { sceneC } from '../public/js/art/proto/sceneC.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '..', 'package.json'));
const { chromium } = require('playwright');
const out = path.resolve(process.argv[2] ?? 'artproto-out');
const svgDir = path.join(out, 'svg');
fs.mkdirSync(svgDir, { recursive: true });

const SCENES = [
  { k: 'A', title: 'Szene A: Hafen Nordhafen, Abenddämmerung, Regen', proto: sceneA, live: { seed: 'p1', category: 'handel', motif: 'kran', bg: 'hafen', tod: 'dusk' } },
  { k: 'B', title: 'Szene B: Innenstadt Wiborg am Tag', proto: sceneB, live: { seed: 'p2', category: 'verkehr', motif: 'tram', bg: 'bankenviertel', tod: 'day' } },
  { k: 'C', title: 'Szene C: Chemiewerk Kesselbach, Rotenmoor-Ebene', proto: sceneC, live: { seed: 'p1', category: 'energie', motif: 'kraftwerk', bg: 'industrie', tod: 'day' } },
];
const STUFEN = ['Stufe 0 (heute)', 'Stufe 1 „Klar & flach“', 'Stufe 2 „Detailliert“', 'Stufe 3 „Illustration“', 'Stufe 4 „Maximal“'];

// SVGs erzeugen
const files = {};
const feet = [];
for (const s of SCENES) {
  for (let L = 0; L <= 4; L++) {
    let svg, small = null;
    if (L === 0) {
      svg = liveScene({ ...s.live, mood: 0, w: 1280, h: 720 });
      small = liveScene({ ...s.live, mood: 0, w: 400, h: 225 });
    } else {
      const info = {};
      svg = s.proto(L, undefined, info);
      feet.push({ scene: s.k, L, ...info.feet });
    }
    const f = path.join(svgDir, `${s.k}${L}.svg`);
    fs.writeFileSync(f, svg);
    files[`${s.k}${L}`] = { f, raw: Buffer.byteLength(svg), gz: zlib.gzipSync(svg, { level: 9 }).length };
    if (small) {
      const fs2 = path.join(svgDir, `${s.k}0_klein.svg`);
      fs.writeFileSync(fs2, small);
      files[`${s.k}0k`] = { f: fs2, raw: Buffer.byteLength(small), gz: zlib.gzipSync(small, { level: 9 }).length };
    }
  }
}

// Selbsttest der Bodenkontakt-Prüfung: ein absichtlich schwebendes Objekt muss gemeldet werden
{
  const { scene } = await import('../public/js/art/proto/kit.js');
  const c = scene({ L: 1, seed: 't', hz: 400, f: 700, camY: 1.75, sun: [0, 1, 0], haze: '#fff', hazeZ: 100 });
  c.ground = () => 0;
  c.foot('steht', 0, 0, 20);
  c.foot('schwebt 0,3 m', 0, 0.3, 20);
  const t = c.checkFeet();
  if (t.bad.length !== 1 || t.bad[0].name !== 'schwebt 0,3 m') throw new Error('Selbsttest Bodenkontakt fehlgeschlagen');
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
await page.setContent('<html><body style="margin:0"></body></html>');

// Renderzeit: SVG als Bild dekodieren und in ein Canvas zeichnen (erzwingt das Rastern), Median aus 5 Läufen
async function timeIt(svg, w, h) {
  return page.evaluate(async ({ svg, w, h }) => {
    const ts = [];
    for (let i = 0; i < 6; i++) {
      const blob = new Blob([svg + `<!--${i}-->`], { type: 'image/svg+xml' });
      const url = URL.createObjectURL(blob);
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d');
      const t0 = performance.now();
      const img = new Image(w, h);
      img.src = url;
      await img.decode();
      ctx.drawImage(img, 0, 0, w, h);
      ctx.getImageData(0, 0, 1, 1);
      ts.push(performance.now() - t0);
      URL.revokeObjectURL(url);
    }
    ts.shift(); // erster Lauf wärmt auf
    ts.sort((a, b) => a - b);
    return ts[Math.floor(ts.length / 2)];
  }, { svg, w, h });
}
for (const [k, v] of Object.entries(files)) {
  const svg = fs.readFileSync(v.f, 'utf8');
  v.ms = await timeIt(svg, 1280, 720);
  v.msSmall = await timeIt(svg, 400, 225);
}

const kb = (b) => `${(b / 1024).toFixed(0)} KB`;
const url = (f) => 'file://' + f;
const css = 'body{margin:0;background:#1d2027;color:#eef0f3;font:15px/1.3 system-ui,sans-serif}h1{font-size:22px;margin:0;padding:14px 18px}'
  + '.hd{font-weight:600;font-size:16px;text-align:center;padding:8px 4px}.rl{writing-mode:vertical-rl;transform:rotate(180deg);font-weight:600;text-align:center;padding:6px}'
  + '.cap{font-size:13px;color:#b9c0cc;text-align:center;padding:4px 0 10px}img{display:block;object-fit:cover}';
async function shoot(html, w, h, name) {
  const f = path.join(out, `_${name}.html`);
  fs.writeFileSync(f, `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${html}</body></html>`);
  await page.setViewportSize({ width: w, height: h });
  await page.goto(url(f));
  await page.waitForTimeout(800);
  const png = path.join(out, `${name}.png`);
  await page.screenshot({ path: png, fullPage: true });
  fs.unlinkSync(f);
  return png;
}

// 1. Übersicht: Zeilen Szenen, Spalten Stufen, Kacheln 640×360
{
  const TW = 640, TH = 360, LW = 46;
  let h = `<h1>Nachrichtenbilder – Detailstufen im Vergleich (Kachel 640×360, Maße bei 1280×720)</h1><div style="display:grid;grid-template-columns:${LW}px repeat(5,${TW}px);gap:0 8px;padding:0 10px">`;
  h += '<div></div>' + STUFEN.map((t) => `<div class="hd">${t}</div>`).join('');
  for (const s of SCENES) {
    h += `<div class="rl" style="grid-row:span 2">${s.title}</div>`;
    for (let L = 0; L <= 4; L++) h += `<img src="${url(files[`${s.k}${L}`].f)}" width="${TW}" height="${TH}">`;
    for (let L = 0; L <= 4; L++) { const v = files[`${s.k}${L}`]; h += `<div class="cap">${kb(v.raw)} roh · ${kb(v.gz)} gzip · ${v.ms.toFixed(0)} ms bis gezeichnet</div>`; }
  }
  h += '</div>';
  await shoot(h, LW + 5 * TW + 4 * 8 + 20, 900, 'uebersicht');
}
// 2. Großansichten Szene B je Stufe (1280×720 mit Kopfzeile)
for (let L = 0; L <= 4; L++) {
  const v = files[`B${L}`];
  const h = `<div class="hd" style="text-align:left;padding:10px 14px">Szene B (Innenstadt Wiborg) – ${STUFEN[L]} – ${kb(v.raw)} roh, ${kb(v.gz)} gzip, ${v.ms.toFixed(0)} ms</div><img src="${url(v.f)}" width="1280" height="720">`;
  await shoot(h, 1280, 760, `gross_B_stufe${L}`);
}
// 3. Listenbild-Probe 400×225: alle Stufen nebeneinander (Stufe 0 in echter Listengröße gezeichnet)
{
  const TW = 400, TH = 225, LW = 46;
  let h = `<h1>Listenbild-Probe 400×225 (Stufe 0 in Listengröße gezeichnet, Stufen 1–4 verkleinert)</h1><div style="display:grid;grid-template-columns:${LW}px repeat(5,${TW}px);gap:0 8px;padding:0 10px">`;
  h += '<div></div>' + STUFEN.map((t) => `<div class="hd">${t}</div>`).join('');
  for (const s of SCENES) {
    h += `<div class="rl" style="grid-row:span 2;font-size:13px">${s.title.split(':')[0]}</div>`;
    for (let L = 0; L <= 4; L++) h += `<img src="${url(files[L ? `${s.k}${L}` : `${s.k}0k`].f)}" width="${TW}" height="${TH}">`;
    for (let L = 0; L <= 4; L++) { const v = files[L ? `${s.k}${L}` : `${s.k}0k`]; h += `<div class="cap">${v.msSmall.toFixed(0)} ms bei 400×225</div>`; }
  }
  h += '</div>';
  await shoot(h, LW + 5 * TW + 4 * 8 + 20, 600, 'listenbild_probe');
}
await browser.close();

// Kennzahlen
const rows = [];
for (const s of SCENES) for (let L = 0; L <= 4; L++) { const v = files[`${s.k}${L}`]; rows.push({ szene: s.k, stufe: L, roh_kb: +(v.raw / 1024).toFixed(1), gzip_kb: +(v.gz / 1024).toFixed(1), ms_1280: +v.ms.toFixed(1), ms_400: +v.msSmall.toFixed(1) }); }
fs.writeFileSync(path.join(out, 'messwerte.json'), JSON.stringify({ rows, feet }, null, 1));
console.table(rows);
for (const f of feet) console.log(`Bodenkontakt ${f.scene}${f.L}: ${f.n} Objekte, ${f.bad.length} Verstöße${f.bad.length ? ' ' + JSON.stringify(f.bad.slice(0, 5)) : ''}`);
