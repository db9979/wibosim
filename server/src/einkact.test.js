// Infomonitor ab Firmware 1.5.0: Aktionen per Taste (Tagestipp im Morgen-Briefing, Abstimmungen) über X-Act und
// POST /api/device/act – gültig, veraltete nonce, Frist vorbei, Doppelabgabe, fremdes Gerät, ältere Firmware ohne Hinweise.
// Dazu die Flächen in Kursbildern: Raster im Schwarzweißbild, Hellgrau bei Graustufen, aus per Anzeige-Einstellung.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { Devices } = await import('./eink/devices.js');
const { withNotes, pageSvg } = await import('./eink/pages.js');
const { setViewPrefs } = await import('./eink/livepages.js');
const { LEVELS } = await import('./eink/render.js');
const { AREA_ID, ZONE_ID } = await import('./eink/shade.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const T0 = Date.UTC(2026, 11, 9, 6, 30);   // Mi 9.12., 7:30 Ortszeit
const MIN = 60_000, H = 3_600_000;

async function pairDevice(dv, p, fw) {
  const a = dv.start({ model: 'X3', fw });
  dv.pair(p, a.code);
  const { key } = dv.poll(a.id, a.secret);
  const d = dv.verify(key).device;
  dv.report(d, { battery: '80', fw });
  return d;
}

/** Spiel mit fester Uhr, Spielerin mit Depot, offener WIBO-10-Frage und Hauptversammlung; Gerät mit Firmware fw */
async function setup(fw = '1.5.0') {
  const clk = { t: T0 };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkact-'))), now: () => clk.t, sendTo: () => {} });
  const dv = g.eink = new Devices({ game: g, now: () => clk.t });
  const p = (await g.register({ name: 'Tastenprüferin', password: 'geheim123' })).player;
  p.inbox = [];
  const d = await pairDevice(dv, p, fw);
  dv.setPrefs(p, { night: 'aus', pages: ['briefing', 'abstimmung', 'kurse'] });
  g.predict.state.questions.push({ id: 'q1', kind: 'index_open', status: 'open', day: g.day + 1, lockAt: T0 + H, answers: {},
    options: [['up', 'Höher'], ['down', 'Tiefer']], text: 'x', createdAt: T0 });
  const s = [...g.stocks.values()].find((x) => x.kind === 'stock' && !x.delisted && !x.firm);
  p.positions[s.symbol] = { qty: 100, avg: s.last };
  return { g, dv, p, d, s, clk };
}
const nonceOf = (f) => String(f.act ?? '').slice(0, 12);

test('Tagestipp per Taste: X-Act, gültige Abgabe, Bestätigung im Band, Doppelabgabe', async () => {
  const { g, dv, p, d } = await setup();
  const f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.equal(f.pageId, 'briefing');
  assert.match(f.act, /^[0-9a-f]{12}\/up\/dn\/-$/, 'Weiter = steigt, Zurück = fällt, kein dritter Platz');
  const m = withNotes(g, p, 'briefing', { now: T0, act: true });
  assert.deepEqual(m.data.tip.hints.map((h) => h.key), ['Weiter 1 s', 'Zurück 1 s']);
  assert.equal(m.data.tip.until, 'bis 08:30');

  const r = dv.act(d, p, { page: 1, act: 'up', nonce: nonceOf(f) });
  assert.equal(r.status, 200);
  assert.equal(r.body.text, 'Tipp: steigt – gespeichert');
  assert.equal(g.predict.state.questions[0].answers[p.id], 'up', 'Tipp im Tippspiel gespeichert');
  const after = withNotes(g, p, 'briefing', { now: T0, act: true, ack: { text: r.body.text, ok: true } });
  assert.equal(after.data.tip.mine, 'steigt');

  // Band zeigt die Bestätigung, neues Bild hat neue nonce und nur noch „fällt“
  const f2 = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.notEqual(nonceOf(f2), nonceOf(f));
  assert.match(f2.act, /\/-\/dn\/-$/);
  assert.match(pageSvg(withNotes(g, p, 'briefing', { now: T0, act: true, ack: dv.acks.get(p.id) }), '07:30'), /Tipp: steigt – gespeichert/);

  // zweiter Druck mit dem alten Bild: Doppelabgabe
  const r2 = dv.act(d, p, { page: 1, act: 'up', nonce: nonceOf(f) });
  assert.equal(r2.status, 409);
  assert.equal(r2.body.code, 'same');
  assert.equal(dv.stats.acts, 1);
});

test('veraltete nonce (Tipp inzwischen im Spiel abgegeben) und unbekannte Aktion lösen nichts aus', async () => {
  const { g, dv, p, d } = await setup();
  const f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  g.predict.tip(p, 'q1', 'down', 2);   // im Spiel getippt – das Bild auf dem Gerät ist veraltet
  const r = dv.act(d, p, { page: 1, act: 'up', nonce: nonceOf(f) });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'stale');
  assert.equal(g.predict.state.questions[0].answers[p.id], 'down', 'nichts überschrieben');
  assert.equal(dv.act(d, p, { page: 1, act: 'kaufen', nonce: nonceOf(f) }).status, 400, 'keine Orders vom Gerät');
  assert.equal(dv.act(d, p, { page: 1, act: 'up', nonce: 'zz' }).status, 400);
});

test('Frist vorbei: Tippschluss überschritten → 410', async () => {
  const { g, dv, p, d, clk } = await setup();
  const f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  clk.t = T0 + H + MIN;
  const r = dv.act(d, p, { page: 1, act: 'up', nonce: nonceOf(f) });
  assert.equal(r.status, 410);
  assert.equal(r.body.code, 'expired');
  assert.equal(g.predict.state.questions[0].answers[p.id], undefined);
});

test('fremdes Gerät: nonce eines anderen Geräts gilt nicht', async () => {
  const { g, dv, p, d } = await setup();
  const q = (await g.register({ name: 'Nachbarin', password: 'geheim123' })).player;
  q.inbox = [];
  const d2 = await pairDevice(dv, q, '1.5.0');
  const f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  const r = dv.act(d2, q, { page: 1, act: 'up', nonce: nonceOf(f) });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'stale');
  assert.equal(g.predict.state.questions[0].answers[q.id], undefined);
  assert.equal(g.predict.state.questions[0].answers[p.id], undefined);
});

test('ältere Firmware bekommt keine Aktionen und keine Hinweise; X-Cap: act schaltet sie frei', async () => {
  const { g, dv, p, d } = await setup('1.4.4');
  const f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.equal(f.act, undefined, 'kein X-Act');
  assert.equal(withNotes(g, p, 'briefing', { now: T0, act: false }).data.tip.hints, null, 'keine Tastenhinweise im Bild');
  const fc = dv.frame(d, p, { page: 1, fmt: 'bw', cap: 'act' });
  assert.match(fc.act, /^[0-9a-f]{12}\//);
});

test('Abstimmung per Taste: Hauptversammlung dafür/dagegen/Enthaltung, nächster Punkt danach', async () => {
  const { g, dv, p, d, s } = await setup();
  g.agm.announce(s);
  const f = dv.frame(d, p, { page: 2, fmt: 'bw' });
  assert.equal(f.pageId, 'abstimmung');
  assert.match(f.act, /^[0-9a-f]{12}\/yes\/no\/abs$/);
  const m = withNotes(g, p, 'abstimmung', { now: T0, act: true });
  assert.ok(m.data.cur, 'aktueller Punkt');
  assert.deepEqual(m.data.hints.map((h) => h.key), ['Weiter 1 s', 'Zurück 1 s', 'Zurück 3 s']);
  const r = dv.act(d, p, { page: 'abstimmung', act: 'abs', nonce: nonceOf(f) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.text, /Enthaltung – gespeichert$/);
  const mtg = g.agm.open.find((x) => x.symbol === s.symbol);
  assert.ok(Object.values(mtg.votes[p.id].choices).includes('abstain'));
  const f2 = dv.frame(d, p, { page: 2, fmt: 'bw' });
  assert.notEqual(nonceOf(f2), nonceOf(f), 'nächster Punkt, neue nonce');
  const again = dv.act(d, p, { page: 2, act: 'abs', nonce: nonceOf(f) });
  assert.equal(again.body.code, 'same');
});

// ---------------------------------------------------------------- Flächen in Kursbildern
const series = (from, to, v0) => {
  const cs = [];
  let v = v0;
  for (let t = from, i = 0; t <= to; t += MIN, i++) { v *= 1 + Math.sin(i / 9) * 0.001; const c = Math.round(v * 100) / 100; cs.push({ t, o: c, h: c, l: c, c, v: 1 }); }
  return cs;
};
const at = (x) => Date.parse(x);
async function chartSetup() {
  const OPEN = at('2026-12-09T09:00:00+01:00'), EVE = at('2026-12-09T21:03:00+01:00');
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkact-'))), now: () => EVE, sendTo: () => {} });
  g.eink = new Devices({ game: g, now: () => EVE });
  const p = (await g.register({ name: 'Rasterfreundin', password: 'geheim123' })).player;
  p.inbox = [];
  const st = g.listed().find((s) => s.kind === 'stock');
  p.positions = { [st.symbol]: { qty: 50, avgCost: st.last } };
  p.watch = [st.symbol];
  for (const s of g.stocks.values()) {
    s.prevClose = Math.round(s.last * 100) / 100;
    s.candles = series(OPEN, at('2026-12-09T17:30:00+01:00'), s.last);
    s.last = s.candles.at(-1).c;
    s.close = s.last;
  }
  g.market.phase = 'closed';
  g.market.openedAt = OPEN;
  g.market.lastCloseAt = at('2026-12-09T17:30:40+01:00');
  g.cfg.eveningTrading = true;
  const openAt = at('2026-12-10T09:00:00+01:00'), endsAt = at('2026-12-09T22:00:00+01:00');
  g.phaseInfo = { ...g.clock.state(EVE), after: 'evening', afterEndsAt: endsAt };
  g.phaseView = () => ({ phase: 'closed', openAt, closeAt: openAt + 8.5 * H, after: 'evening', afterEndsAt: endsAt, nextPreOpen: openAt - H });
  return { g, p, EVE };
}

test('Kursbilder: Raster im Schwarzweißbild, Hellgrau bei Graustufen, aus per Einstellung', async () => {
  const { g, p, EVE } = await chartSetup();
  const svg = (id, ctx = {}) => pageSvg(withNotes(g, p, id, { now: EVE, ...ctx }), '21:03');
  const bw = svg('kurse');
  assert.ok(bw.includes(`id="${AREA_ID}"`) && bw.includes(`url(#${AREA_ID})`), 'Fläche unter der Linie gerastert');
  assert.ok(bw.includes(`url(#${ZONE_ID})`), 'Abendhandels-Zone hinterlegt');
  assert.ok(svg('merkliste').includes(`url(#${AREA_ID})`), 'Merkliste: Raster unter der Kurzkurve');
  const gray = svg('kurse', { gray: true });
  assert.ok(!gray.includes(AREA_ID) && !gray.includes(ZONE_ID), 'bei Graustufen kein Raster');
  assert.ok(gray.includes(`fill="${LEVELS[2]}"`), 'sondern echtes Hellgrau');
  assert.equal(svg('kurse').replace(/\s+/g, ''), bw.replace(/\s+/g, ''), 'gleiches Modell, gleiches Bild');

  setViewPrefs(g, p, { fill: false });
  for (const id of ['kurse', 'merkliste']) {
    const off = svg(id);
    assert.ok(!off.includes(AREA_ID) && !off.includes(ZONE_ID), `${id}: Flächen aus`);
  }
  assert.ok(!svg('kurse', { gray: true }).includes(`fill="${LEVELS[2]}"/>`), 'auch kein Hellgrau');
});

test('Raster ändert ETag nicht: gleiches Bild zweimal = 304', async () => {
  const { g, p } = await chartSetup();
  const dv = g.eink;
  const d = await pairDevice(dv, p, '1.5.0');
  dv.setPrefs(p, { night: 'aus', pages: ['kurse'] });
  const a = dv.frame(d, p, { page: 1, fmt: 'bw' });
  const b = dv.frame(d, p, { page: 1, fmt: 'bw', etag: a.etag });
  assert.equal(b.etag, a.etag);
  assert.equal(b.body, null, 'nicht neu gezeichnet');
});
