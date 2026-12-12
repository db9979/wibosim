// Vergleichsbogen der Nachrichtenbilder: alter Renderer (vorher) neben Stufe 3 (nachher) für echte Meldungen aus den
// Prüfkorpora (gleicher Weg wie im Spiel: newsSpec → planFeed → Plan). Großbild 1280×720 und Listenbild 400×225,
// Pixeldichte 1; Bögen höchstens 7000 px lang. Mit --zwischen <Ordner> (public/js einer früheren Fassung, z. B. ein
// ausgecheckter älterer Stand) kommt eine mittlere Spalte dazu: alt | früherer Stand | jetzt. Zeichnet der frühere
// Stand ein Motiv nicht in Stufe 3, steht dort (wie im Spiel damals) das Bild des alten Renderers.
// Die Auswahl enthält immer Einkaufswagen, Protest, Fusion, Containerkran, Gewitter und Innenräume (sofern die Korpora
// solche Meldungen haben), dann die häufigsten Motive und möglichst alle Tageszeiten und Kulissen.
//   node scripts/artsheet.mjs <Ausgabeordner> [Anzahl=20] [--zwischen <pfad/zu/public/js>]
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
const args = process.argv.slice(2);
const zi = args.indexOf('--zwischen');
const midDir = zi >= 0 ? path.resolve(args[zi + 1]) : null;
const pos = args.filter((x, i) => !x.startsWith('--') && !(zi >= 0 && i === zi + 1));
const out = path.resolve(pos[0] ?? 'artsheet');
const want = Math.max(16, Number(pos[1] ?? 20));
let midV3 = null;
if (midDir) midV3 = (await import(path.join(midDir, 'art/v3/index.js'))).renderV3;
fs.mkdirSync(out, { recursive: true });
setFirmNames(COMPANIES.map((c) => c.name));
const BY = Object.fromEntries(COMPANIES.map((c) => [c.symbol, c]));
const items = [...HEADLINES.map(([title], i) => ({ id: `h${i}`, title })), ...GAME_ITEMS.map(([n]) => n), ...TABLE.filter((t) => t[1] !== 'still').map(([title], i) => ({ id: `w${i}`, title, real: true }))];
const plans = planFeed(items, { spec: (n) => newsSpec(n, { sector: BY[n.symbol]?.sector ?? n.sector, name: BY[n.symbol]?.name }), w: 320, h: 180 });
const titles = new Map(plans.map((p, i) => [p, items[i]?.title ?? '']));

// Auswahl: Pflichtmotive, dann die häufigsten Motive, dann jede Tageszeit (mit Wetter) und möglichst verschiedene Kulissen
const ok = plans.filter(v3Supports);
const pick = [], seenBg = new Set(), seenTod = new Set();
const room = (p) => !!MOTIFS[p.cat].find((m) => m.k === p.motif)?.room;
const ref = (p) => `${p.cat}:${p.motif}`;
const MUST = [['konsum:einkaufswagen'], ['proteste:demo', 'proteste:zug', 'proteste:streik', 'proteste:parlamentsdemo', 'proteste:megafon'], ['firmen:fusion'], ['handel:kran'], ['wetter:gewitter'], ['@raum'], ['@raum']];
for (const m of MUST) {
  const p = ok.find((q) => !pick.includes(q) && (m[0] === '@raum' ? room(q) && !pick.some((x) => x.motif === q.motif) : m.includes(ref(q))));
  if (p) { pick.push(p); seenTod.add(p.tod); seenBg.add(p.bg); }
}
const freq = new Map();
for (const p of ok) freq.set(ref(p), (freq.get(ref(p)) ?? 0) + 1);
for (const [r] of [...freq].sort((a, b) => b[1] - a[1])) {
  if (pick.length >= want - 5) break;
  const p = ok.find((q) => ref(q) === r && !pick.some((x) => ref(x) === r));
  if (p) { pick.push(p); seenTod.add(p.tod); seenBg.add(p.bg); }
}
for (const p of ok) if (pick.length < want && !seenTod.has(p.tod) && !pick.some((x) => ref(x) === ref(p))) { pick.push(p); seenTod.add(p.tod); seenBg.add(p.bg); }
for (const p of ok) if (pick.length < want && !pick.includes(p) && !seenBg.has(p.bg) && !pick.some((x) => ref(x) === ref(p))) { pick.push(p); seenBg.add(p.bg); }
for (const p of ok) if (pick.length < want && !pick.includes(p) && !pick.some((x) => ref(x) === ref(p))) pick.push(p);

const uri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const cap = (p, i) => `${i + 1}. ${esc(titles.get(p)).slice(0, 110)} <span>(${p.cat}:${p.motif} · ${room(p) ? 'Innenraum, Aussicht ' : ''}${p.bg} · ${p.tod} · ${p.framing})</span>`;
const rows = pick.map((p, i) => ({
  p, i,
  oldBig: renderScene({ ...p, w: 1280, h: 720 }, { idp: `a${i}`, label: false }),
  midBig: midV3 ? midV3(p, { detail: 'big', idp: `e${i}`, label: false }) ?? renderScene({ ...p, w: 1280, h: 720 }, { idp: `f${i}`, label: false }) : null,
  newBig: renderV3(p, { detail: 'big', idp: `b${i}`, label: false }),
  oldList: renderScene(p, { idp: `c${i}`, label: false }),
  midList: midV3 ? midV3(p, { detail: 'list', idp: `g${i}`, label: false }) ?? renderScene(p, { idp: `h${i}`, label: false }) : null,
  newList: renderV3(p, { detail: 'list', idp: `d${i}`, label: false }),
}));
const cols = midV3 ? 3 : 2;
const head = midV3 ? 'links alt (alter Renderer), Mitte früherer Stand, rechts jetzt (Stufe 3)' : 'links vorher (alter Renderer), rechts nachher (Stufe 3)';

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
// Großbilder: je Bogen 4 Meldungen
for (let s = 0; s * 4 < rows.length; s++) {
  const part = rows.slice(s * 4, s * 4 + 4);
  let html = `<h1>Großbild 1280×720 – ${head} – Bogen ${s + 1}</h1>`;
  for (const r of part) html += `<div class="r"><div class="c">${cap(r.p, r.i)}</div><div class="g" style="grid-template-columns:repeat(${cols},1280px)">${[r.oldBig, r.midBig, r.newBig].filter(Boolean).map((v) => `<img width="1280" height="720" src="${uri(v)}">`).join('')}</div></div>`;
  const f = path.join(out, `vergleich-gross-${s + 1}.png`);
  const h = await sheet(f, html, cols * 1280 + (cols - 1) * 6 + 16);
  files.push([f, cols * 1280 + (cols - 1) * 6 + 16, h]);
}
// Listenbilder: zwei Meldungen je Zeile
{
  const cw = cols * 400 + (cols - 1) * 6;
  let html = `<h1>Listenbild 400×225 – ${head}</h1><div class="g r" style="grid-template-columns:repeat(2,${cw}px);gap:10px 14px">`;
  for (const r of rows) html += `<div><div class="k">${r.i + 1}. ${r.p.cat}:${r.p.motif} · ${r.p.bg} · ${r.p.tod}</div><div class="g" style="grid-template-columns:repeat(${cols},400px)">${[r.oldList, r.midList, r.newList].filter(Boolean).map((v) => `<img width="400" height="225" src="${uri(v)}">`).join('')}</div></div>`;
  html += '</div>';
  const f = path.join(out, 'vergleich-liste.png');
  const h = await sheet(f, html, 2 * cw + 14 + 32);
  files.push([f, 2 * cw + 46, h]);
}
for (const [f, w, h] of files) console.log(`${f} ${w}×${h} px, ${(fs.statSync(f).size / 1048576).toFixed(1)} MB`);
console.log(`${rows.length} Meldungen: ${rows.map((r) => `${r.p.tod}/${r.p.bg}`).join(', ')}`);
for (const r of rows) console.log(`${r.i + 1}. ${sceneLabel(r.p)}`);
