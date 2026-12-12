// Vergleichsbogen der Nachrichtenbilder: alter Renderer (vorher) neben Stufe 3 (nachher) für echte Meldungen aus den
// Prüfkorpora (gleicher Weg wie im Spiel: newsSpec → planFeed → Plan). Großbild 1280×720 und Listenbild 400×225,
// Pixeldichte 1; Bögen höchstens 7000 px lang.
//   node scripts/artsheet.mjs <Ausgabeordner> [Anzahl=16]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { planFeed, newsSpec } from '../public/js/art/newsart.js';
import { setFirmNames } from '../public/js/art/newsmatch.js';
import { renderScene, sceneLabel } from '../public/js/art/scene.js';
import { MOTIFS } from '../public/js/art/motifs/index.js';
import { renderV3, v3Supports } from '../public/js/art/v3/index.js';
import { COMPANIES } from '../src/world.js';
import { HEADLINES, GAME_ITEMS } from '../test/newsmatch-corpus.js';
import { TABLE } from '../test/wibonews-corpus.js';

// Playwright ist keine feste Abhängigkeit (wie bei scripts/smoke.mjs)
let pw;
try { pw = createRequire(import.meta.url)('playwright'); } catch {
  try { pw = await import('playwright'); } catch { console.error('Playwright fehlt (npm i --no-save playwright && npx playwright install chromium).'); process.exit(2); }
}
const { chromium } = pw;
const out = path.resolve(process.argv[2] ?? 'artsheet');
const want = Math.max(12, Number(process.argv[3] ?? 16));
fs.mkdirSync(out, { recursive: true });
setFirmNames(COMPANIES.map((c) => c.name));
const BY = Object.fromEntries(COMPANIES.map((c) => [c.symbol, c]));
const items = [...HEADLINES.map(([title], i) => ({ id: `h${i}`, title })), ...GAME_ITEMS.map(([n]) => n), ...TABLE.filter((t) => t[1] !== 'still').map(([title], i) => ({ id: `w${i}`, title, real: true }))];
const plans = planFeed(items, { spec: (n) => newsSpec(n, { sector: BY[n.symbol]?.sector ?? n.sector, name: BY[n.symbol]?.name }), w: 320, h: 180 });
const titles = new Map(plans.map((p, i) => [p, items[i]?.title ?? '']));

// Auswahl: erst jede Tageszeit (mit Wetter) einmal, dann möglichst verschiedene Kulissen, einige Innenräume
const ok = plans.filter(v3Supports);
const pick = [], seenBg = new Set(), seenTod = new Set();
const room = (p) => !!MOTIFS[p.cat].find((m) => m.k === p.motif)?.room;
for (const p of ok) if (!seenTod.has(p.tod) && !room(p)) { pick.push(p); seenTod.add(p.tod); seenBg.add(p.bg); }
for (const p of ok) if (pick.length < want - 3 && !pick.includes(p) && !seenBg.has(p.bg) && !room(p)) { pick.push(p); seenBg.add(p.bg); }
for (const p of ok) if (pick.length < want && !pick.includes(p) && room(p) && !pick.some((q) => q.motif === p.motif)) pick.push(p);
for (const p of ok) if (pick.length < want && !pick.includes(p)) pick.push(p);

const uri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const cap = (p, i) => `${i + 1}. ${esc(titles.get(p)).slice(0, 110)} <span>(${p.cat}:${p.motif} · ${room(p) ? 'Innenraum, Aussicht ' : ''}${p.bg} · ${p.tod} · ${p.framing})</span>`;
const rows = pick.map((p, i) => ({
  p, i,
  oldBig: renderScene({ ...p, w: 1280, h: 720 }, { idp: `a${i}`, label: false }),
  newBig: renderV3(p, { detail: 'big', idp: `b${i}`, label: false }),
  oldList: renderScene(p, { idp: `c${i}`, label: false }),
  newList: renderV3(p, { detail: 'list', idp: `d${i}`, label: false }),
}));

const css = 'body{margin:0;background:#1c1f24;color:#e8e8e8;font:15px system-ui,sans-serif}h1{font-size:18px;margin:10px 12px}.r{margin:0 8px 10px}.c{padding:4px 4px 6px}.c span{color:#9aa}.g{display:grid;gap:6px}.g img{display:block}.k{color:#9aa;font-size:13px;padding:0 4px}';
async function sheet(file, html, width) {
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width, height: 400 }, deviceScaleFactor: 1 });
  await pg.setContent(`<!doctype html><meta charset="utf-8"><style>${css}</style>${html}`);
  await pg.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 60_000 });
  await pg.screenshot({ path: file, fullPage: true });
  const h = await pg.evaluate(() => document.documentElement.scrollHeight);
  await b.close();
  return h;
}
const files = [];
// Großbilder: je Bogen 4 Paare (vorher | nachher)
for (let s = 0; s * 4 < rows.length; s++) {
  const part = rows.slice(s * 4, s * 4 + 4);
  let html = `<h1>Großbild 1280×720 – links vorher (alter Renderer), rechts nachher (Stufe 3) – Bogen ${s + 1}</h1>`;
  for (const r of part) html += `<div class="r"><div class="c">${cap(r.p, r.i)}</div><div class="g" style="grid-template-columns:1280px 1280px"><img width="1280" height="720" src="${uri(r.oldBig)}"><img width="1280" height="720" src="${uri(r.newBig)}"></div></div>`;
  const f = path.join(out, `vergleich-gross-${s + 1}.png`);
  const h = await sheet(f, html, 2 * 1280 + 6 + 16);
  files.push([f, 2 * 1280 + 22, h]);
}
// Listenbilder: zwei Paare je Zeile
{
  let html = '<h1>Listenbild 400×225 – je Paar links vorher, rechts nachher</h1><div class="g r" style="grid-template-columns:repeat(2,806px);gap:10px 14px">';
  for (const r of rows) html += `<div><div class="k">${r.i + 1}. ${r.p.cat}:${r.p.motif} · ${r.p.bg} · ${r.p.tod}</div><div class="g" style="grid-template-columns:400px 400px"><img width="400" height="225" src="${uri(r.oldList)}"><img width="400" height="225" src="${uri(r.newList)}"></div></div>`;
  html += '</div>';
  const f = path.join(out, 'vergleich-liste.png');
  const h = await sheet(f, html, 2 * 806 + 14 + 16 + 16);
  files.push([f, 1660, h]);
}
for (const [f, w, h] of files) console.log(`${f} ${w}×${h} px, ${(fs.statSync(f).size / 1048576).toFixed(1)} MB`);
console.log(`${rows.length} Meldungen: ${rows.map((r) => `${r.p.tod}/${r.p.bg}`).join(', ')}`);
for (const r of rows) console.log(`${r.i + 1}. ${sceneLabel(r.p)}`);
