// Infomonitor: Szenenbilder (eink/sceneart.js, scenejob.js, dither.js) – Raster für 4 Graustufen und Schwarzweiß, Bereinigung
// gegen den resvg-Absturz, Zeichnen im Kindprozess (Absturz trifft nur das Bild), Zwischenspeicher in Speicher und auf der
// Platte, Titelbild in „Zeitung lesen“, Bild je Börsennachricht, Seite „Bilder des Tages“ (Diashow am Netzteil, Querformat).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkszene-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { DEFAULT_PAGES, PAGE_PACE } = await import('./eink/devices.js');
const { withNotes, pageSvg, PAGE_IDS, OPTIONAL_PAGES } = await import('./eink/pages.js');
const { subModel, subSvg } = await import('./eink/subpages.js');
const { rasterize, W, H } = await import('./eink/render.js');
const D = await import('./eink/dither.js');
const { sanitize, visible, clampPath } = await import('./eink/scenejob.js');
const SA = await import('./eink/sceneart.js');
const { LEAD_ART, leadPlan } = await import('./eink/lesepages.js');
const { cropBox } = await import('./eink/photojob.js');
const { FOTO_PORTRAIT, BILD_PORTRAIT, BILD_LAND, dayScenes, ROT_MIN } = await import('./eink/bildpages.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const dirs = [];
after(() => { SA.sceneReset(); SA.setSceneArt({ enabled: false }); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const tmp = (k) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `wibosim-einkszene-${k}-`)); dirs.push(d); return d; };

async function setup() {
  const g = new Game({ store: new Store(tmp('g')), sendTo: () => {} });
  const p = (await g.register({ name: 'Bildleserin', password: 'geheim123' })).player;
  const npc = g.listed().filter((s) => s.kind === 'stock' && !s.firm && s.fund && s.strat?.kind);
  p.positions = { [npc[0].symbol]: { qty: 10, avgCost: npc[0].last } };
  const now = Date.now();
  const list = [['Streik bei der Hafenlogistik legt Containerterminal lahm', -0.6], ['Neue Solarparks gehen ans Netz', 0.4], ['Sturmwarnung: Unwetter zieht über die Küste', -0.5]];
  list.forEach(([title, sentiment], i) => g.addNews({ id: `szene-${i}`, title, source: 'Wiborien-Presse', real: false, sentiment, ts: now - i * 60_000, ...(i === 0 ? { symbol: npc[0].symbol, affected: [npc[0].symbol] } : {}) }, false));
  // echte Feed-Meldung: nie in „Bilder des Tages“
  g.addNews({ id: 'echt-1', title: 'Echte Schlagzeile aus dem Feed', source: 'Feed', real: true, sentiment: -0.9, ts: now }, false);
  g.press.publish({ kind: 'vorab' });
  return { g, p, now };
}
const ctxOf = (now, o = {}) => ({ now, index: 1, count: 3, battery: 80, gray: true, ...o });

// ---------------------------------------------------------------- Raster
test('Raster: 4 Graustufen und Schwarzweiß – Flächen rein, Verläufe gerastert, Packen umkehrbar', () => {
  const w = 64, h = 32, rgba = new Uint8Array(w * h * 4);
  // links Schwarz, Mitte Verlauf, rechts Weiß
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = x < 16 ? 0 : x >= 48 ? 255 : Math.round(((x - 16) / 31) * 255);
    rgba.set([v, v, v, 255], (y * w + x) * 4);
  }
  for (const mode of ['gray', 'bw']) {
    const lv = D.ditherScene(rgba, w, h, mode);
    assert.equal(lv.length, w * h);
    assert.ok(lv.every((v) => v >= 0 && v <= 3));
    if (mode === 'bw') assert.ok(lv.every((v) => v === 0 || v === 3), 'Schwarzweiß nur 0 und 3');
    const col = (x0, x1) => { let s = 0, n = 0; for (let y = 4; y < h - 4; y++) for (let x = x0; x < x1; x++) { s += lv[y * w + x]; n++; } return s / n / 3; };
    assert.ok(col(2, 12) < 0.05, `${mode}: Schwarz bleibt schwarz`);
    assert.ok(col(52, 62) > 0.95, `${mode}: Weiß bleibt weiß`);
    const a = col(20, 26), b = col(30, 36), c = col(40, 46);
    assert.ok(a < b && b < c, `${mode}: Verlauf wird heller (${a.toFixed(2)} < ${b.toFixed(2)} < ${c.toFixed(2)})`);
    const packed = D.pack(lv, w, h);
    assert.equal(packed.length, (w / 4) * h);
    assert.deepEqual(D.unpack(packed, w, h), lv);
  }
});

test('Bereinigung: halbtransparente Gruppe außerhalb des Bildes fällt weg, riesiger Filterbereich wird begrenzt', () => {
  const norm = '<svg width="476" height="268" viewBox="0 0 1280 720" xmlns="http://www.w3.org/2000/svg"><defs><filter id="f1" x="-0.3" y="-0.3" width="1.6" height="1.6"><feGaussianBlur stdDeviation="2"/></filter></defs>'
    + '<g opacity="0.5"><path fill="#000" d="M 3000 2000 L 3010 2000 L 3010 2010 Z"/></g>'
    + '<g opacity="0.5"><path fill="#000" d="M 10 10 L 100 10 L 100 100 Z"/></g>'
    + '<g filter="url(#f1)"><path fill="#000" d="M -1000 300 L 2300 300 L 2300 1700 Z"/></g></svg>';
  const { vis, px } = visible(norm, 476, 268);
  [0, 0, 1280, 720].forEach((v, i) => assert.ok(Math.abs(vis[i] - v) < 2, `sichtbar ${vis}`));
  const out = sanitize(norm, vis, px);
  assert.ok(!out.includes('M 3000 2000'), 'Gruppe außerhalb entfernt');
  assert.ok(out.includes('M 10 10'), 'sichtbare Gruppe bleibt');
  const f = out.match(/<filter [^>]*>/)[0];
  assert.match(f, /filterUnits="userSpaceOnUse"/);
  const x = Number(f.match(/ x="([^"]+)"/)[1]), wd = Number(f.match(/ width="([^"]+)"/)[1]);
  assert.ok(x > -40 && x + wd < 1320, `Filterbereich begrenzt: ${x} … ${x + wd}`);
  // Ausschnitt bei anderem Seitenverhältnis: mittig wie preserveAspectRatio slice
  const v2 = visible(norm, 476, 436).vis;
  assert.ok(v2[0] > 200 && v2[2] < 1080 && v2[1] === 0 && v2[3] === 720, 'Hochformat schneidet links und rechts ab');
});

// resvg-Absturz (geom.rs, unwrap auf leerem Rechteck) bei flachen und hohen Ausschnitten: eine Ebene (Deckkraft) in einer
// Gruppe mit Ausschnitt, deren Inhalt weit über das Bild hinausragt (Hochhaus über dem oberen Rand). Der Panic beendet den
// Prozess, darum läuft resvg hier im Kindprozess.
const resvgChild = (code) => spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', cwd: path.resolve('.'), timeout: 120_000 });
test('Bereinigung: Ebene in weit überstehender Gruppe (Ausschnitt 1280 × 380) – Pfade geklemmt, einfache Deckkraft ohne Ebene, kein Absturz', () => {
  const svg = '<svg viewBox="0 0 1280 720" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" width="1280" height="380"><defs><clipPath id="c"><path d="M 106 527 L 280 527 L 280 153 L 106 153 Z"/></clipPath></defs>'
    + '<g clip-path="url(#c)"><g opacity="0.75"><path fill="none" stroke="#fd0" stroke-width="1.4" d="M 150 479 L 160 479"/></g><path fill="#123" stroke="none" d="M -146 505 L -146 -652 L 12 -652 L 12 505 Z"/></g></svg>';
  const { vis, px } = visible(svg, 1280, 380);
  const out = sanitize(svg, vis, px);
  assert.ok(!/<g opacity/.test(out), 'Deckkraft sitzt im Pfad');
  assert.match(out, /stroke-opacity="0.75"/);
  const top = Math.min(...out.match(/d="M -146[^"]*"/)[0].match(/-?\d+(\.\d+)?/g).map(Number));
  assert.ok(top > -400, `Hochhaus oben geklemmt: ${top}`);
  const run = (s) => resvgChild(`import { createRequire } from 'node:module'; const { Resvg } = createRequire(process.cwd() + '/x.js')('@resvg/resvg-js'); new Resvg(${JSON.stringify(s)}).render(); console.log('OK');`);
  assert.notEqual(run(svg).stdout.trim(), 'OK', 'Selbsttest: ohne Bereinigung stürzt resvg ab');
  assert.equal(run(out).stdout.trim(), 'OK');
  // Klemmen ändert das Innere nicht: schräge Kante über den Rand bleibt unverändert
  assert.equal(clampPath('M 0 0 L 100 -900 L 200 0 Z', [-100, -100, 400, 400]), null);
  assert.equal(clampPath('M 0 0 L 0 -900 L 200 -900 L 200 0 Z', [-100, -100, 400, 400]), 'M 0 0 L 0 -100 L 200 -100 L 200 0 Z');
});

test('Zeichnen: auslösende Szenen (Zinsentscheid 1280 × 380, Gericht 1280 × 1700) laufen durch runJob', { timeout: 240_000 }, () => {
  const plans = [
    [{ seed: 'n0', category: 'boerse', mood: 0, motifs: ['boerse:zinsentscheid', 'boerse:bankfassade'], bgs: ['bankenviertel', 'skyline', 'fluss'], cue: { arrow: 'down', tag: '%' }, topic: 'zinsen', fam: 'zentralbank', variant: 2 }, 1280, 380],
    [{ seed: 'n40', category: 'politik', mood: 0, motifs: ['politik:gericht', 'krise:waage'], bgs: ['altstadt', 'skyline', 'fluss'], cue: {}, topic: 'justiz', fam: 'gericht', variant: 0 }, 1280, 1700],
  ];
  const r = resvgChild(`const { planScene } = await import('./public/js/art/index.js'); const { runJob } = await import('./src/eink/scenejob.js');
    for (const [sp, w, h] of ${JSON.stringify(plans)}) { const plan = planScene({ ...sp, w: 320, h: 180 }); const j = await runJob({ plan, w, h, mode: 'gray' }); if (!j.data?.length) throw new Error('leer'); console.log(plan.key, plan.motif); }
    console.log('OK');`);
  assert.equal(r.stdout.trim().split('\n').at(-1), 'OK', r.stderr.slice(0, 400));
  assert.match(r.stdout, /zinsentscheid/);
  assert.match(r.stdout, /gericht/);
});

test('Ab Werk in Tests aus: kein Bild, kein Zeichner, Seiten unverändert', async () => {
  const { g, p, now } = await setup();
  assert.equal(SA.sceneArtOn(), false);
  assert.equal(SA.sceneRef(leadPlan(g, g.press.issues[0]), 100, 60, 'gray'), null);
  const m = withNotes(g, p, 'zeitung', ctxOf(now));
  assert.equal(m.data.art, undefined);
  const bn = withNotes(g, p, 'boersennews', ctxOf(now));
  assert.ok(bn.data.items.every((x) => x.scene === undefined), 'ohne Bilder keine Plan-Kennung im Modell');
  assert.equal(SA.sceneUsage().spawns, 0);
});

// ---------------------------------------------------------------- Zeichnen im Kindprozess
test('Zeichnen: erst Text, dann Bild; Pixel genau auf der Seite; Platte als zweiter Speicher', { timeout: 120_000 }, async () => {
  const dir = tmp('cache');
  SA.sceneReset();
  SA.setSceneArt({ enabled: true, dir, idleMs: 5000 });
  try {
    const { g, p, now } = await setup();
    const ctx = ctxOf(now);
    // 1. Abruf: Bild fehlt → Textfassung (Anlauftext), Bild bestellt
    let m = withNotes(g, p, 'zeitung', ctx);
    assert.equal(m.data.art, undefined);
    const txt = pageSvg(m, '10:00');
    assert.ok(!txt.includes('<image'));
    assert.ok(SA.sceneUsage().queue + (SA.sceneUsage().busy ? 1 : 0) >= 1, 'Bild bestellt');
    assert.ok(await SA.sceneIdle(60_000), 'Zeichner fertig');
    // 2. Abruf: Bild da → im Modell (neuer Hash) und auf der Seite
    m = withNotes(g, p, 'zeitung', ctx);
    assert.ok(m.data.art, 'Titelbild im Modell');
    assert.equal(m.data.art.w, LEAD_ART.w);
    assert.equal(m.data.art.h, LEAD_ART.h);
    assert.equal(m.data.art.mode, 'gray');
    const svg = pageSvg(m, '10:00');
    assert.match(svg, /<image [^>]*image-rendering="optimizeSpeed"/);
    assert.match(svg, /IN DIESER AUSGABE/);
    // Pixel für Pixel: das gerasterte Seitenbild enthält genau die Stufen des Szenenbilds
    const lv = SA.sceneLevels(m.data.art);
    const [, ix, iy] = svg.match(/<image x="(\d+)" y="(\d+)"/).map(Number);
    const page = rasterize(svg);
    let diff = 0;
    for (let y = 0; y < m.data.art.h; y++) for (let x = 0; x < m.data.art.w; x++) if (page[(iy + y) * W + ix + x] !== lv[y * m.data.art.w + x]) diff++;
    assert.equal(diff, 0, 'Szenenbild pixelgenau auf der Seite');
    // mehrere Graustufen genutzt, nicht nur Schwarz/Weiß
    const used = new Set(lv);
    assert.ok(used.size >= 3, `Stufen: ${[...used]}`);
    // Schwarzweiß-Gerät: eigenes Bild nur aus 0 und 3
    withNotes(g, p, 'zeitung', ctxOf(now, { gray: false }));
    await SA.sceneIdle(60_000);
    const bw = withNotes(g, p, 'zeitung', ctxOf(now, { gray: false }));
    assert.equal(bw.data.art?.mode, 'bw');
    assert.ok(SA.sceneLevels(bw.data.art).every((v) => v === 0 || v === 3));
    // Platte: nach dem Leeren des Speichers sofort wieder da (ohne Zeichnen)
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.bin'));
    assert.ok(files.length >= 2, `${files.length} Bilder auf der Platte`);
    const jobs = SA.sceneUsage().jobs;
    SA.sceneReset({ keepDisk: true });
    SA.setSceneArt({ enabled: true, dir });
    const again = withNotes(g, p, 'zeitung', ctx);
    assert.ok(again.data.art, 'aus dem Plattenspeicher');
    assert.equal(SA.sceneUsage().diskHits, 1);
    assert.equal(SA.sceneUsage().jobs, 0, 'nichts neu gezeichnet');
    assert.ok(jobs >= 2);
  } finally { SA.sceneReset(); SA.setSceneArt({ enabled: false, dir: null }); }
});

test('Absturz des Zeichners trifft nur das eine Bild; der nächste Auftrag startet neu', { timeout: 120_000 }, async () => {
  SA.sceneReset();
  SA.setSceneArt({ enabled: true, dir: tmp('crash'), idleMs: 5000 });
  try {
    const { g } = await setup();
    const issue = g.press.issues[0];
    const plan = leadPlan(g, issue);
    assert.equal(SA.sceneRef(plan, 300, 160, 'gray'), null);
    // warten, bis der Zeichner arbeitet, dann hart beenden (wie ein Panic in resvg)
    const t0 = Date.now();
    while (!SA.sceneUsage().busy && Date.now() - t0 < 10_000) await new Promise((r) => setTimeout(r, 5));
    process.kill(SA.sceneUsage().pid, 'SIGKILL');
    await SA.sceneIdle(30_000);
    const u = SA.sceneUsage();
    assert.equal(u.crashes, 1);
    assert.equal(u.failed, 1);
    assert.equal(SA.sceneRef(plan, 300, 160, 'gray'), null, 'gesperrt, nicht sofort wieder bestellt');
    assert.equal(SA.sceneUsage().queue, 0);
    // anderes Bild: neuer Zeichner, klappt
    assert.equal(SA.sceneRef(plan, 200, 112, 'bw'), null);
    await SA.sceneIdle(60_000);
    assert.ok(SA.sceneRef(plan, 200, 112, 'bw'), 'nach dem Absturz geht es weiter');
    assert.equal(SA.sceneUsage().spawns, 2);
  } finally { SA.sceneReset(); SA.setSceneArt({ enabled: false, dir: null }); }
});

// ---------------------------------------------------------------- Seiten
test('Bilder des Tages: zuschaltbar, Auswahl ohne echte Meldungen, Diashow am Netzteil, Querformat, Textfassung', { timeout: 180_000 }, async () => {
  assert.ok(PAGE_IDS.includes('bilder'));
  assert.ok(OPTIONAL_PAGES.includes('bilder'));
  assert.ok(!DEFAULT_PAGES.includes('bilder'));
  assert.equal(PAGE_PACE.bilder, 'mittel');
  SA.sceneReset();
  SA.setSceneArt({ enabled: true, dir: tmp('bilder'), idleMs: 5000 });
  try {
    const { g, p, now } = await setup();
    const list = dayScenes(g, now);
    assert.ok(list.length >= 3, `${list.length} Bilder`);
    assert.match(list[0].kicker, /Aufmacher/, 'Titelbild der Zeitung zuerst');
    assert.ok(list.every((x) => !/Echte Schlagzeile/.test(x.title)), 'keine echten Feed-Meldungen');
    assert.equal(new Set(list.map((x) => { const pl = SA.planOf(x.ref); return `${pl.cat}:${pl.motif}`; })).size, list.length, 'je Motiv einmal');
    // Leer-Prüfung (ohne Seitennummer) bestellt nichts
    withNotes(g, p, 'bilder', { now });
    assert.equal(SA.sceneUsage().misses, 0);
    // erster Abruf: Textfassung mit weiteren Bildern, alle Bilder bestellt
    let m = withNotes(g, p, 'bilder', ctxOf(now));
    assert.equal(m.data.art, undefined);
    assert.ok(m.data.more.length >= 2);
    let svg = pageSvg(m, '10:00');
    assert.match(svg, /WEITERE BILDER DES TAGES/);
    assert.ok(await SA.sceneIdle(120_000));
    m = withNotes(g, p, 'bilder', ctxOf(now));
    assert.ok(m.data.art, 'Bild da');
    assert.equal(m.data.art.w, BILD_PORTRAIT.w);
    assert.equal(m.data.art.h, BILD_PORTRAIT.h);
    assert.equal(m.data.i, 1, 'am Akku: das beste Bild');
    svg = pageSvg(m, '10:00');
    assert.match(svg, /<image /);
    // am Akku bleibt das Bild über die Zeit gleich (kein neues Bild, spart Strom)
    assert.deepEqual(withNotes(g, p, 'bilder', ctxOf(now + 3 * ROT_MIN * 60_000)).data.i, 1);
    // Diashow am Netzteil: alle ROT_MIN Minuten das nächste
    const t0 = (Math.floor(now / (ROT_MIN * 60_000)) + 1) * ROT_MIN * 60_000; // nach den Testmeldungen, sonst fehlen sie noch
    const idx = [0, 1, 2].map((k) => withNotes(g, p, 'bilder', ctxOf(t0 + k * ROT_MIN * 60_000 + 1000, { slide: true })).data.i);
    assert.equal(new Set(idx).size, 3, `wechselt: ${idx}`);
    // Querformat
    p.eink = { ...(p.eink ?? {}), view: { land: 'links' } };
    withNotes(g, p, 'bilder', ctxOf(now));
    await SA.sceneIdle(120_000);
    const lm = withNotes(g, p, 'bilder', ctxOf(now));
    assert.equal(lm.land, 'links');
    assert.equal(lm.data.art?.w, BILD_LAND.w);
    assert.equal(lm.data.art?.h, BILD_LAND.h);
    const lsvg = pageSvg(lm, '10:00');
    assert.match(lsvg, /rotate\(-90\)/);
    assert.equal(rasterize(lsvg).length, W * H);
  } finally { SA.sceneReset(); SA.setSceneArt({ enabled: false, dir: null }); }
});

test('Börsennachrichten: Szenenbild auf der Unterseite unter dem Text, wenn Platz ist', { timeout: 120_000 }, async () => {
  SA.sceneReset();
  SA.setSceneArt({ enabled: true, dir: tmp('news'), idleMs: 5000 });
  try {
    const { g, p, now } = await setup();
    const ctx = ctxOf(now);
    const m = withNotes(g, p, 'boersennews', ctx);
    assert.ok(m.data.items.length >= 1);
    assert.ok(m.data.items.every((x) => typeof x.scene === 'string'), 'Plan-Kennung je Meldung');
    let s = subModel(g, p, m, 1, ctx);
    assert.equal(s.data.art, undefined, 'erst Text');
    assert.equal(s.data.scene, undefined, 'Kennung nicht im Unterseitenmodell');
    await SA.sceneIdle(60_000);
    s = subModel(g, p, withNotes(g, p, 'boersennews', ctx), 1, ctx);
    assert.ok(s.data.art, 'Bild da');
    assert.ok([268, 224, 180].includes(s.data.art.h));
    const svg = subSvg(s, '10:00', pageSvg);
    assert.match(svg, /<image /);
    // nichts ragt in die Fußzeile (Bild endet über y 727)
    const iy = Number(svg.match(/<image x="\d+" y="(\d+)"/)[1]);
    assert.ok(iy + s.data.art.h <= 724, `Unterkante ${iy + s.data.art.h}`);
  } finally { SA.sceneReset(); SA.setSceneArt({ enabled: false, dir: null }); }
});

test('Fotos vom Bildmodell: statt der Zeichnung, unbeschnitten auf „Bilder des Tages“, im Chefbüro; verworfen → Zeichnung', { timeout: 180_000 }, async () => {
  const { g, p, now } = await setup();
  SA.sceneReset();
  SA.setSceneArt({ enabled: true, dir: tmp('foto') });
  // Schein-Foto 800 × 450: links dunkel, rechts hell
  const px = new Uint8Array(800 * 450 * 4);
  for (let i = 0; i < 800 * 450; i++) px.set(i % 800 < 400 ? [20, 30, 40, 255] : [230, 225, 220, 255], i * 4);
  const jpg = Buffer.from(createRequire(import.meta.url)('jpeg-js').encode({ data: px, width: 800, height: 450 }, 80).data);
  const name = `${'ab'.repeat(32)}.jpg`, files = new Map([[name, jpg]]), asked = [];
  g.imagegen = { file: (n, o) => { asked.push([n, o?.small]); return files.get(n) ?? null; }, hqImgFor: () => ({ day: name }) };
  g.press.issues = [];
  g.news.find((n) => n.id === 'szene-0').gimg = name;
  let m = withNotes(g, p, 'bilder', ctxOf(now));
  assert.equal(m.data.art, undefined, 'erst bestellt');
  assert.deepEqual(asked[0], [name, true], 'kleine Fassung genügt');
  assert.ok(await SA.sceneIdle(120_000));
  m = withNotes(g, p, 'bilder', ctxOf(now));
  assert.deepEqual([m.data.art.w, m.data.art.h], [FOTO_PORTRAIT.w, FOTO_PORTRAIT.h]);
  assert.ok(Math.abs(FOTO_PORTRAIT.w / FOTO_PORTRAIT.h - 16 / 9) < 0.02, '16 : 9, nichts abgeschnitten');
  const lv = SA.sceneLevels(m.data.art), mean = (x0, x1) => { let s = 0, n = 0; for (let y = 0; y < m.data.art.h; y++) for (let x = x0; x < x1; x++) { s += lv[y * m.data.art.w + x]; n++; } return s / n; };
  assert.ok(mean(0, 200) < 0.6 && mean(280, 476) > 2.4, 'dunkel und hell wie im Foto');
  assert.match(pageSvg(m, '10:00'), /WEITERE BILDER DES TAGES/);
  // Unterseite der Börsennachricht nimmt dasselbe Foto
  const over = withNotes(g, p, 'boersennews', ctxOf(now)), k = over.data.items.findIndex((x) => /Hafenlogistik/.test(x.title)) + 1;
  asked.length = 0;
  subModel(g, p, over, k, ctxOf(now));
  assert.equal(asked[0]?.[0], name);
  // Chefbüro
  p.trades = 30; p.xp = 9000; p.cash = 600_000; p.unl = { legacy: true, all: true, at: now };
  g.firm.found(p, { name: 'Tannweg Pumpen', legal: 'AG', sector: 'industry', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Pumpen für Gebäude in Wiborien.', capital: 50_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } });
  withNotes(g, p, 'chef', ctxOf(now));
  assert.ok(await SA.sceneIdle(120_000));
  assert.ok(withNotes(g, p, 'chef', ctxOf(now)).data.firm.art, 'Foto des Firmensitzes');
  // Foto verworfen (Datei weg, Zuordnung weg): die Zeichnung tritt an seine Stelle
  g.imagegen.hqImgFor = () => ({}); delete g.news.find((n) => n.id === 'szene-0').gimg;
  withNotes(g, p, 'chef', ctxOf(now)); withNotes(g, p, 'bilder', ctxOf(now));
  assert.ok(await SA.sceneIdle(120_000));
  assert.ok(withNotes(g, p, 'chef', ctxOf(now)).data.firm.art, 'Zeichnung des Firmensitzes');
  assert.equal(withNotes(g, p, 'bilder', ctxOf(now)).data.art.h, BILD_PORTRAIT.h);
  SA.setSceneArt({ enabled: false });
});

test('Fotos: Ausschnitt ohne Verzerren, mittig quer, Höhe nach Wunsch', () => {
  assert.ok(cropBox(1600, 900, 476, 268)[2] >= 1598 && cropBox(1600, 900, 476, 268)[3] >= 898, '16 : 9 bleibt ganz');
  const [x, y, w, h] = cropBox(800, 450, 476, 130, 0);
  assert.deepEqual([x, y, w], [0, 0, 800]);
  assert.ok(Math.abs(w / h - 476 / 130) < 0.02);
  assert.equal(cropBox(800, 450, 476, 130, 1)[1], 450 - h);
  assert.equal(cropBox(800, 450, 100, 200)[0], Math.round((800 - 225) / 2));
});
