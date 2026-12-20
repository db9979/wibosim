// Bildmodell, Art „Motive“ (imagegen.js, imagemotif.js, public/js/art/motifspec.js): je Szenenmotiv ein Foto für
// Pressemitteilungen, Posteingang und Gesetzesvorlagen. Ein Auftrag je Motiv, die gerade gezeigten Motive zuerst, nichts
// doppelt; Wiederverwendung nach dem Neustart; Verwerfen ohne Neubestellung, Neu erzeugen ersetzt; Schalter aus; Budget und
// Reserve; Beschreibung nur aus dem Motiv (bei Tag, ohne Namen, ohne Texte der Meldungen); nie der Schlüssel; Spiel und
// Server berechnen dieselbe Kennung, und das Spiel zeigt das Foto statt der Zeichnung.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import '../test/tmpclean.js';
import { freePort } from '../test/freeport.js';
import { Store } from './store.js';
import { ImageGen, PRIO, KEEP_NEWS_MS } from './imagegen.js';
import { realHit, DARK_RE, MOTIF_EN } from './imageprompt.js';
import { motifPrompt, motifParse, motifRef, motifTitle, ALL_MOTIFS } from './imagemotif.js';
import { FirmPress } from './firmpress.js';
import { SECTORS } from './world.js';
import { motifKey, firmPressArticle, npcPressArticle, billArticle, inboxArticle } from '../public/js/art/motifspec.js';
import { articlePlan, articleMotifPlan, setMotifSource, illHtml } from '../public/js/art/ill.js';
import { S } from '../public/js/state.js';

const require = createRequire(import.meta.url);
const { Resvg } = require('@resvg/resvg-js');

function photoPng(w = 1024, h = 576, hue = 200) {
  return new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="hsl(${hue},40%,55%)"/><rect x="${w * 0.3}" y="${h * 0.2}" width="${w * 0.4}" height="${h * 0.8}" fill="#3b4a5c"/></svg>`).render().asPng();
}

const servers = [];
async function mockModel() {
  const port = await freePort();
  const calls = [];
  let hue = 0;
  const srv = http.createServer((req, res) => {
    const parts = [];
    req.on('data', (c) => parts.push(c));
    req.on('end', () => {
      let body = null;
      try { body = JSON.parse(Buffer.concat(parts).toString() || 'null'); } catch { /* egal */ }
      calls.push({ url: req.url, body, auth: req.headers.authorization ?? null });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ b64_json: photoPng(1024, 576, (hue += 7) % 360).toString('base64') }] }));
    });
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  servers.push(srv);
  return { url: `http://127.0.0.1:${port}/v1`, gens: () => calls.filter((c) => c.url === '/v1/images/generations') };
}
after(() => { for (const s of servers) { s.closeAllConnections?.(); s.close(); } });

const KEY = 'sk-motivbild-geheim-1357';
const T0 = Date.UTC(2026, 6, 15, 12, 0, 0);   // Mittag (UTC): kein Nachtlauf
const PRESS = { id: 'pr1', day: 99, title: 'Neue Backstraße im Werk Kornhagen in Betrieb genommen', text: 'Die Brotwerk Nord AG hat heute eine neue Backstraße eröffnet und stellt zwanzig Beschäftigte ein.' };
const NPC = { id: 'fp1', sym: 'NOVA', name: 'Novatek Systeme', kind: 'recall', lvl: 'adhoc', title: 'Novatek ruft Steuergeräte für Windanlagen zurück', paras: ['Novatek Systeme ruft Steuergeräte zurück.', 'Betroffen sind Anlagen im Norden.'], day: 99 };
const BILL = { id: 'b-7', bill: { title: 'Gesetz zur Förderung der Windenergie an Land', effects: { industry: -0.01, energy: 0.04, utilities: 0.02 } } };
const INBOX = { id: 'ib-1', kind: 'politics', title: 'Rentengesetz im Parlament beschlossen', text: 'Das Parlament hat die Rentenreform angenommen.', facts: [{ k: 'Ergebnis', v: 'angenommen', tone: 'pos' }] };
const SECRET_WORDS = ['Backstraße', 'Kornhagen', 'Brotwerk', 'Novatek', 'Steuergeräte', 'Windenergie', 'Rentengesetz', 'Rentenreform'];
const STORM = new Set(['wetter:gewitter', 'wetter:windhose']);
const BAD_WORDS = /\b(night|nighttime|rain|rainy|raining|drizzle|thunder\w*|dusk|dawn|evening|sunset|twilight|foggy)\b/i;

/** Spielwelt mit Pressemitteilungen, einer Vorlage und einer Meldung im Posteingang; andere Arten aus */
function world(cfgOver = {}, model, { dir = null } = {}) {
  const store = new Store(dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gen10-')));
  const sent = [];
  let now = T0;
  const stocks = new Map([
    ['NOVA', { symbol: 'NOVA', name: 'Novatek Systeme', sector: 'tech', kind: 'stock' }],
    ['BWN', { symbol: 'BWN', name: 'Brotwerk Nord', sector: 'consumer', kind: 'stock' }],
  ]);
  const g = { store, news: [], stocks, metaDirty: false, press: { issues: [] }, day: 100,
    firm: { list: [{ id: 'f1', name: 'Brotwerk Nord', symbol: 'BWN', sector: 'consumer', status: 'listed', press: [{ ...PRESS, ts: T0 - 3_600_000 }] }], stockOf: () => null },
    pol: { pipeline: [BILL] },
    players: new Map([['p1', { id: 'p1', inbox: [{ ...INBOX, ts: T0 - 60_000 }] }]]) };
  g.firmPress = new FirmPress(g, { items: [{ ...NPC, ts: T0 - 7_200_000 }] });
  const cfg = { bildOn: true, bildFirmSzenen: false, bildNachtVon: 0, bildNachtBis: 0, bildUrl: model?.url ?? '', bildModel: 'bildmodell-test', bildKey: KEY, bildSize: '1024x576', bildPerHour: 600, bildTimeoutSec: 20,
    bildNews: false, bildZeitung: false, bildFirmen: false, bildOrte: false, bildPersonen: false, bildSzenen: false, ...cfgOver };
  const gen = new ImageGen({ game: g, cfg: () => cfg, broadcast: (m) => sent.push(m), now: () => now, tz: () => 'UTC' });
  g.imagegen = gen;
  return { g, gen, cfg, sent, store, setNow: (t) => { now = t; } };
}
const jobsOf = (gen) => [gen.running, ...gen.queue].filter(Boolean).filter((j) => j.kind === 'motive');
/** nachholen, bis nichts mehr offen ist (Warteschlange fasst höchstens 40) */
async function fill(gen, rounds = 10) {
  for (let i = 0; i < rounds; i++) {
    const r = gen.backfill();
    await gen.drain();
    if (!r.queued) break;
  }
}
/** Kennungen der aktuell gezeigten Stellen, wie der Server sie berechnet */
const currentKeys = (gen) => gen.mot.wanted().filter((w) => w.cur).map((w) => w.key);

test('Motive: Kennung, Beschreibung nur aus dem Motiv, immer bei Tag, ohne Namen', () => {
  assert.ok(ALL_MOTIFS.length > 100, 'alle Motive des Spiels');
  assert.equal(new Set(ALL_MOTIFS).size, ALL_MOTIFS.length);
  assert.equal(PRIO.motive, 5);
  assert.ok(PRIO.motive > PRIO.zeitung && PRIO.motive < PRIO.nachholen);
  for (const k of ALL_MOTIFS) {
    assert.equal(motifParse(motifRef(k)), k);
    const r = motifPrompt(motifRef(k));
    assert.ok(r, k);
    assert.equal(r.tod, 'day');
    assert.equal(realHit(r.prompt), null, k);
    assert.match(r.prompt, /daylight/i, k);
    assert.ok(!DARK_RE.test(r.prompt), `${k}: Nachtwörter`);
    // Licht und Tageszeit nie Nacht oder Regen; nur das Motiv selbst darf Wetter zeigen (Schneesturm, Unwetterfront;
    // Gewitter und Windhose gibt es nur im Gewitter)
    const rest = r.prompt.replace(MOTIF_EN[k], '');
    if (!STORM.has(k)) assert.ok(!BAD_WORDS.test(rest), `${k}: ${rest.match(BAD_WORDS)?.[0]}`);
    assert.ok(!r.prompt.includes(k) && !r.prompt.includes('motiv|'), 'Kennung nie in der Beschreibung');
    const v = motifPrompt(motifRef(k), { variant: 1 });
    assert.match(v.prompt, /Alternative composition number 2/);
    assert.ok(motifTitle(motifRef(k)));
  }
  assert.equal(motifParse('motiv|gibtsnicht:quatsch'), null);
  assert.equal(motifParse('szene|alltag|markt|sommer|1'), null);
  assert.equal(motifPrompt('motiv|x:y'), null);
});

test('Motive: Spiel und Server berechnen dieselbe Kennung, das Spiel zeigt das Foto statt der Zeichnung', () => {
  const { g, gen } = world({}, null);
  S.tickers = [...g.stocks.values()];
  S.info = { ...(S.info ?? {}), sectors: SECTORS };
  const sn = (k) => S.info.sectors[k]?.name ?? k;
  const pairs = [
    [firmPressArticle(PRESS, 'BWN', 'Brotwerk Nord'), 'Pressemitteilung Spielerfirma'],
    [npcPressArticle(g.firmPress.pub(g.firmPress.items[0], false)), 'Mitteilung Computerfirma'],
    [billArticle(BILL.id, BILL.bill, sn), 'Gesetzesvorlage'],
    [inboxArticle(INBOX), 'Posteingang'],
  ];
  for (const [x, what] of pairs) {
    const client = motifKey(articlePlan(x.a, { seed: x.seed, category: x.category, mood: x.mood }));
    assert.ok(client && ALL_MOTIFS.includes(client), what);
    assert.equal(gen.mot.keyOf(x), client, what);
  }
  // die Kennungen sind die gerade gezeigten Motive des Servers
  const cur = currentKeys(gen);
  for (const [x] of pairs) assert.ok(cur.includes(gen.mot.keyOf(x)));
  // ohne Foto: Zeichnung mit Motivkennung; mit Foto: Foto (data-gimg, /img/gen/…) – für alle drei Stellen
  const file = `${'ab'.repeat(32)}.jpg`;
  setMotifSource(() => null);
  for (const [x] of pairs) {
    const h = illHtml(articleMotifPlan(x));
    assert.ok(!h.includes('data-gimg'), 'ohne Foto gezeichnet');
    assert.match(h, /data-motif="[a-z]+:[a-z0-9_]+"/);
  }
  setMotifSource((k) => (k === gen.mot.keyOf(pairs[0][0]) || k === gen.mot.keyOf(pairs[2][0]) || k === gen.mot.keyOf(pairs[3][0]) ? file : null));
  for (const i of [0, 2, 3]) {
    const h = illHtml(articleMotifPlan(pairs[i][0]));
    assert.ok(h.includes(`/img/gen/${file}`) && h.includes(`data-gimg="${file}"`), pairs[i][1]);
    assert.match(h, /aria-label="Foto: /);
  }
  setMotifSource((k) => (k === 'x:y' ? 'kein-dateiname' : null));
  assert.ok(!illHtml(articleMotifPlan(pairs[0][0])).includes('data-gimg'), 'ungültiger Dateiname: Zeichnung');
  setMotifSource(null);
});

test('Motive: je Motiv ein Auftrag, gezeigte zuerst, nichts doppelt, Wiederverwendung nach Neustart', async () => {
  const model = await mockModel();
  const w = world({}, model);
  const cur = currentKeys(w.gen);
  assert.ok(cur.length >= 2, 'mehrere Motive gerade zu sehen');
  w.gen.backfill();
  const first = jobsOf(w.gen).sort((a, b) => a.prio - b.prio || a.seq - b.seq);
  assert.deepEqual(first.slice(0, cur.length).map((j) => motifParse(j.ref)), cur, 'gezeigte Motive zuerst');
  assert.ok(first.slice(0, cur.length).every((j) => j.prio === PRIO.motive));
  assert.ok(first.slice(cur.length).every((j) => j.prio === PRIO.nachholen));
  await w.gen.drain();
  await fill(w.gen, 12);
  const gens = model.gens();
  assert.equal(gens.length, ALL_MOTIFS.length, 'je Motiv genau eine Anfrage');
  const prompts = gens.map((c) => c.body.prompt);
  // Reihenfolge: die gezeigten Motive als erste Fotos
  const made = w.sent.filter((m) => m.type === 'motifImg' && m.file).map((m) => m.key);
  assert.equal(new Set(made).size, ALL_MOTIFS.length);
  assert.deepEqual(made.slice(0, cur.length), cur);
  const view = w.gen.mot.view();
  assert.equal(view.on, true);
  assert.equal(Object.keys(view.map).length, ALL_MOTIFS.length);
  for (const f of Object.values(view.map)) assert.match(f, /^[0-9a-f]{64}\.jpg$/);
  // kein Text der Meldungen, nie der Schlüssel
  for (const p of prompts) {
    for (const wd of SECRET_WORDS) assert.ok(!p.includes(wd), `Text der Meldung in der Beschreibung: ${wd}`);
    assert.ok(!p.includes(KEY));
  }
  assert.ok(gens.every((c) => c.auth === `Bearer ${KEY}`));
  const outs = JSON.stringify([w.sent, w.gen.status(), w.gen.diag(), w.gen.adminView(200, 'motive'), view]);
  assert.ok(!outs.includes(KEY), 'Schlüssel in keiner Ausgabe');
  const st = w.gen.status().motive;
  assert.equal(st.total, ALL_MOTIFS.length);
  assert.equal(st.withPhoto, ALL_MOTIFS.length);
  assert.equal(st.current, cur.length);
  assert.equal(w.gen.diag().arten.motive, true);
  const gal = w.gen.adminView(5, 'motive').gallery;
  assert.ok(gal.length && gal.every((x) => x.kind === 'motive' && x.kindLabel === 'Motiv' && x.title && x.inList));
  // nichts mehr offen: kein neuer Auftrag
  const r = w.gen.backfill();
  assert.equal(r.queued, 0);
  assert.equal(r.motive.withPhoto, ALL_MOTIFS.length);
  // Neustart: neues ImageGen auf demselben Speicher nutzt die Fotos ohne Anfrage
  const g2 = new ImageGen({ game: w.g, cfg: () => w.cfg, broadcast: () => {}, now: () => T0, tz: () => 'UTC' });
  assert.deepEqual(g2.mot.view().map, view.map);
  assert.equal(g2.backfill().queued, 0);
  await g2.drain();
  assert.equal(model.gens().length, ALL_MOTIFS.length);
  // Pflege: Motivfotos bleiben nach 30 Tagen
  w.setNow(T0 + KEEP_NEWS_MS + 86_400_000);
  w.gen.cleanup();
  assert.equal(Object.keys(new ImageGen({ game: w.g, cfg: () => w.cfg, now: () => T0 }).mot.view().map).length, ALL_MOTIFS.length);
});

test('Motive: Verwerfen ohne Neubestellung, Neu erzeugen ersetzt', async () => {
  const model = await mockModel();
  const w = world({}, model);
  const key = currentKeys(w.gen)[0], ref = motifRef(key);
  // nur die gezeigten Motive (Nachholen aus)
  w.cfg.bildNachholen = false;
  w.gen.backfill();
  await w.gen.drain();
  const row = w.store.db.prepare("SELECT id, sha256 FROM genimages WHERE kind = 'motive' AND ref = ? AND status = 'ok'").get(ref);
  assert.ok(row);
  const n0 = model.gens().length;
  assert.equal(n0, currentKeys(w.gen).length, 'ohne Nachholen nur die gezeigten');
  await w.gen.adminAct({ name: 'Admin' }, row.id, 'reject', 'gefällt nicht');
  assert.equal(w.gen.mot.view().map[key], undefined);
  assert.deepEqual(w.sent.at(-1), { type: 'motifImg', key, file: null });
  w.gen.backfill();
  await w.gen.drain();
  assert.equal(model.gens().length, n0, 'verworfenes Motiv wird nicht neu bestellt');
  // Neu erzeugen: neues Foto, ein vorhandenes desselben Motivs gilt als ersetzt
  const key2 = currentKeys(w.gen)[1], ref2 = motifRef(key2);
  const old = w.store.db.prepare("SELECT id, sha256 FROM genimages WHERE kind = 'motive' AND ref = ? AND status = 'ok'").get(ref2);
  const r = await w.gen.adminAct({ name: 'Admin' }, old.id, 'regen');
  assert.equal(r.queued, true);
  await w.gen.drain();
  const rows = w.store.db.prepare("SELECT id, status, reason, variant, sha256 FROM genimages WHERE kind = 'motive' AND ref = ? ORDER BY id").all(ref2);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].status, 'verworfen');
  assert.equal(rows[0].reason, 'ersetzt');
  assert.equal(rows[1].status, 'ok');
  assert.equal(Number(rows[1].variant), 1);
  assert.equal(w.gen.mot.view().map[key2], `${rows[1].sha256}.jpg`);
  assert.deepEqual(w.sent.at(-1), { type: 'motifImg', key: key2, file: `${rows[1].sha256}.jpg` });
  // ersetzt gilt nicht als von der Spielleitung verworfen: nichts Neues offen für dieses Motiv
  w.gen.backfill();
  await w.gen.drain();
  assert.equal(model.gens().length, n0 + 1);
  await assert.rejects(() => w.gen.adminAct({ name: 'Admin' }, w.store.db.prepare("INSERT INTO genimages (key, kind, ref, prompt, status, created, variant) VALUES ('motive|motiv|x:y|0', 'motive', 'motiv|x:y', 'x', 'ok', 0, 0)").run().lastInsertRowid, 'regen'), /Motiv unbekannt/);
});

test('Motive: Schalter aus, ohne Spiel, Stundenbudget mit Reserve, Fehlerpause', async () => {
  const model = await mockModel();
  // Schalter aus: keine Aufträge, leere Karte
  const off = world({ bildMotive: false }, model);
  assert.equal(off.gen.backfill().queued, 0);
  await off.gen.drain();
  assert.equal(model.gens().length, 0);
  assert.deepEqual(off.gen.mot.view(), { on: false, map: {} });
  assert.equal(off.gen.status().motive.total, 0);
  // ohne Handelstag (Spiel nicht geladen): nichts
  const noday = world({}, model);
  delete noday.g.day;
  assert.equal(noday.gen.backfill().queued, 0);
  // Stundenbudget 8, Reserve ein Viertel (2): höchstens 8 Aufträge, Vorrat nur aus dem Rest (6)
  const b = world({ bildPerHour: 8 }, model);
  const cur = currentKeys(b.gen).length;
  b.gen.running = { kind: 'halt', ref: 'x' };   // nichts ausführen, nur zählen
  const r = b.gen.backfill();
  const js = jobsOf(b.gen);
  // frei: 8 − 1 (läuft) = 7 aus dem ganzen Budget, davon Rest ohne Reserve 7 − 2 = 5 (gezeigte zählen mit)
  assert.ok(r.queued <= 7 && js.length === r.queued, `${r.queued} Aufträge`);
  assert.equal(js.filter((j) => j.prio === PRIO.motive).length, Math.min(cur, 7));
  assert.equal(js.filter((j) => j.prio === PRIO.nachholen).length, Math.max(0, 5 - cur), 'Vorrat nur aus dem Rest');
  b.gen.stop();
  // Fehler: nach einem Fehlschlag erst nach der Pause neu
  const bad = world({ bildUrl: 'http://127.0.0.1:9/v1', bildNachholen: false, bildTimeoutSec: 2 }, null);
  bad.gen.backfill();
  await bad.gen.drain();
  const fails = bad.store.db.prepare("SELECT COUNT(*) AS n FROM genimages WHERE kind = 'motive' AND status = 'fehler'").get().n;
  assert.ok(Number(fails) >= 1);
  const failed = new Set(bad.store.db.prepare("SELECT ref FROM genimages WHERE kind = 'motive' AND status = 'fehler'").all().map((x) => x.ref));
  bad.gen.breaker.until = 0;
  bad.gen.running = { kind: 'halt', ref: 'x' };   // nichts ausführen, nur zählen
  bad.gen.backfill();
  assert.ok(!jobsOf(bad.gen).some((j) => failed.has(j.ref)), 'Pause nach Fehler');
  bad.setNow(T0 + 7 * 3_600_000);
  bad.gen.starts = [];
  bad.gen.backfill();
  assert.ok(jobsOf(bad.gen).some((j) => failed.has(j.ref)), 'nach der Pause wieder');
  bad.gen.stop();
});

test('Übersicht je Bildart: Abdeckung, neue Fotos, Ablehnungen und Fehler mit häufigstem Grund, nie der Schlüssel', async () => {
  const m = await mockModel();
  const { gen } = world({}, m);
  gen.backfill({ force: true });
  await gen.drain();
  const ins = gen.db.prepare("INSERT INTO genimages (key, kind, ref, sha256, bytes, prompt, status, checkedBy, reason, created, ms, variant, tod) VALUES (?, 'motive', ?, '', NULL, 'p', ?, ?, ?, ?, 0, 0, 'day')");
  for (let i = 0; i < 6; i++) ins.run(`a${i}`, `motiv|x:y${i}`, 'verworfen', 'auto', 'Schrift im Bild', T0 - 3_600_000);
  ins.run('b0', 'motiv|x:z', 'fehler', null, `HTTP 500 mit ${KEY}`, T0 - 3_600_000);
  ins.run('c0', 'motiv|x:alt', 'fehler', null, 'uralt', T0 - 30 * 86_400_000);
  ins.run('d0', 'motiv|x:w', 'verworfen', 'admin', 'von Hand', T0);
  ins.run('d1', 'motiv|x:v', 'verworfen', 'admin', 'ersetzt', T0);
  const ov = gen.adminView().overview;
  assert.deepEqual(ov.map((r) => r.kind), ['news', 'zeitung', 'firmen', 'firmszenen', 'orte', 'personen', 'szenen', 'motive']);
  const mo = ov.find((r) => r.kind === 'motive');
  assert.equal(mo.label, 'Motive');
  assert.ok(mo.on);
  assert.ok(mo.total > 0 && mo.withPhoto > 0 && mo.missing === mo.total - mo.withPhoto);
  assert.equal(mo.photos, m.gens().length);
  assert.equal(mo.made24, mo.photos, 'alle in den letzten 24 Stunden');
  assert.equal(mo.rejected7, 6);
  assert.deepEqual(mo.topReject, { text: 'Schrift im Bild', n: 6 });
  assert.equal(mo.failed7, 1, 'ältere Fehler zählen nicht');
  assert.equal(mo.discarded, 1, 'ersetzte zählen nicht als verworfen');
  assert.ok(['vollständig', 'wird aufgefüllt'].includes(mo.note), `wenige Ablehnungen neben vielen Fotos: ${mo.note}`);
  // dieselben Ablehnungen, aber kaum neue Fotos in der Woche: Häufung
  gen.db.prepare("UPDATE genimages SET created = ? WHERE kind = 'motive' AND status = 'ok'").run(T0 - 10 * 86_400_000);
  const mo2 = gen.adminView().overview.find((r) => r.kind === 'motive');
  assert.equal(mo2.made24, 0);
  assert.equal(mo2.note, 'Prüfmodell lehnt viel ab');
  const off = ov.find((r) => r.kind === 'firmen');
  assert.equal(off.on, false);
  assert.equal(off.note, 'ausgeschaltet');
  assert.ok(!JSON.stringify(gen.adminView().overview).includes(KEY), 'nie der Schlüssel in der Übersicht');
  assert.match(mo.topError.text, /^HTTP 500/);
});
