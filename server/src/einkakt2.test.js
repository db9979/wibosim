// Infomonitor: weitere Aktionen per Taste (eink/actpages.js) – Battle-Einladungen annehmen/ablehnen, Tippspiel und
// Montags-Tipp (Auswahl wechseln, abgeben, überspringen), im Spiel vorbereitete Order mit doppeltem Druck freigeben
// (Sicherheitsband, Frist, Audit-Log, gleiche Prüfungen wie im Spiel) und die Countdown-Seite mit dem Uhr-Feld „cg“
// (Firmware 1.9.0; ältere Firmware übergeht es).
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
const { withNotes, pageSvg, fieldsOf, fieldHeader, PAGE_IDS, OPTIONAL_PAGES } = await import('./eink/pages.js');
const { setPrep, prepView, cdEvents, cgText, cgSize, pixelText, CG_BOX, ARM_MS, PREP_TTL, MON_STEP_PCT } = await import('./eink/actpages.js');
const { capsOf } = await import('./eink/codec.js');
const { pageEmpty } = await import('./eink/livepages.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;
const MIN = 60_000, H = 3_600_000;
const nonceOf = (f) => String(f.act ?? '').slice(0, 12);

async function pairDevice(dv, p, fw) {
  const a = dv.start({ model: 'X3', fw });
  dv.pair(p, a.code);
  const { key } = dv.poll(a.id, a.secret);
  const d = dv.verify(key).device;
  dv.report(d, { battery: '80', fw });
  return d;
}
/** Spiel im fortlaufenden Handel, Spielerin mit Gerät (Firmware fw) und einer Seite pages */
async function setup(pages, fw = '1.5.0') {
  const clk = { t: Date.now() };
  const audit = [];
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkakt2-')));
  const g = new Game({ store, now: () => clk.t, sendTo: () => {} });
  const orig = store.audit.bind(store);
  store.audit = (actor, action, detail) => { audit.push({ actor, action, detail }); orig(actor, action, detail); };
  for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) { clk.t += 1000; g.tick(); }
  const dv = g.eink = new Devices({ game: g, now: () => clk.t });
  const reg = async (name) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.inbox = []; return p; };
  const p = await reg('Tastenprüferin');
  const d = await pairDevice(dv, p, fw);
  dv.setPrefs(p, { night: 'aus', pages });
  return { g, dv, p, d, clk, reg, audit };
}

test('Neue Seiten: zuschaltbar, nicht ab Werk an, leer übersprungen', async () => {
  for (const id of ['einladung', 'tipps', 'freigabe', 'countdown']) {
    assert.ok(PAGE_IDS.includes(id), id);
    assert.ok(OPTIONAL_PAGES.includes(id), `${id} zuschaltbar`);
  }
  const { g, p, clk } = await setup(['einladung', 'markt']);
  assert.equal(pageEmpty(g, p, 'einladung', clk.t), true);
  assert.equal(pageEmpty(g, p, 'freigabe', clk.t), true);
  assert.equal(pageEmpty(g, p, 'countdown', clk.t), false, 'Countdown ist nie leer');
});

test('Battle-Einladung per Taste: annehmen startet das Battle, ablehnen, beschäftigt = nur ablehnen', async () => {
  const { g, dv, p, d, reg } = await setup(['einladung', 'markt']);
  const a = await reg('Merle Sandvik'), b = await reg('Ole Brandtner');
  g.bat.challenge(a, p.name, g.bat.durations()[1], 'arena');
  g.bat.challenge(b, p.name, 5, 'montip');
  const f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.equal(f.pageId, 'einladung');
  assert.match(f.act, /^[0-9a-f]{12}\/acc\/dec\/-$/, 'Weiter = annehmen, Zurück = ablehnen');
  const m = withNotes(g, p, 'einladung', { now: g.clock.now(), act: true });
  assert.equal(m.data.cur.from, 'Merle Sandvik');
  assert.equal(m.data.cur.mode, 'Arena');
  assert.match(m.data.cur.dur, /Min\. Battle-Zeit \(Uhr ruht ohne Handel\)/);
  assert.equal(m.data.more[0].from, 'Ole Brandtner');
  assert.match(pageSvg(m, '10:00'), /fordert dich heraus/);
  assert.match(pageSvg(withNotes(g, p, 'einladung', { now: g.clock.now(), act: false }), '10:00'), /ab Firmware 1\.5\.0 per Taste/, 'ältere Firmware: Hinweis aufs Spiel');

  const r = dv.act(d, p, { page: 1, act: 'acc', nonce: nonceOf(f) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.text, 'Battle gegen Merle Sandvik angenommen – viel Erfolg');
  assert.equal(g.bat.active(p.id)?.a, a.id, 'Battle läuft');
  // jetzt beschäftigt: die zweite Einladung (Montags-Tipp, Wertung am nächsten Handelstag) lässt sich nur ablehnen
  const f2 = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.match(f2.act, /\/-\/dec\/-$/);
  const m2 = withNotes(g, p, 'einladung', { now: g.clock.now(), act: true });
  assert.equal(m2.data.cur.dur, 'Wertung am nächsten Handelstag');
  assert.match(m2.data.busy, /Battle/);
  // alter Bildstand: veraltet, nichts passiert
  assert.equal(dv.act(d, p, { page: 1, act: 'acc', nonce: nonceOf(f) }).status, 409);
  const r2 = dv.act(d, p, { page: 1, act: 'dec', nonce: nonceOf(f2) });
  assert.equal(r2.status, 200);
  assert.equal(r2.body.text, 'Einladung von Ole Brandtner abgelehnt');
  assert.equal(g.bat.mine(p.id).invites.filter((i) => i.to === p.id).length, 0);
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw' }).act ?? '', '', 'keine Einladung: keine Aktion');
});

test('Tippspiel per Taste: Auswahl wechseln, abgeben, überspringen; Montags-Tipp grob ±1 %', async () => {
  const { g, dv, p, d, reg, clk } = await setup(['tipps', 'markt']);
  g.predict.state.questions.length = 0;
  g.predict.state.questions.push({ id: 'qz', kind: 'cb', status: 'open', day: g.day + 1, lockAt: clk.t + 2 * H, answers: {}, options: [['down', 'Senken'], ['hold', 'Halten'], ['up', 'Erhöhen']], text: 'Zinsentscheid?', createdAt: clk.t });
  g.predict.state.questions.push({ id: 'qi', kind: 'index_open', status: 'open', day: g.day + 1, lockAt: clk.t + 3 * H, answers: {}, options: [['up', 'Höher'], ['down', 'Tiefer']], text: 'WIBO-10?', ref: 1000, createdAt: clk.t });
  let f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.match(f.act, /\/nx\/ok\/sk$/);
  let m = withNotes(g, p, 'tipps', { now: clk.t, act: true });
  assert.deepEqual(m.data.cur.opts.map((o) => o.sel), [true, false, false]);
  assert.deepEqual(m.data.hints.map((h) => h.label), ['Wahl: Halten', 'Senken abgeben', 'nächste Frage']);
  // zweimal weiter: Erhöhen gewählt
  for (let i = 0; i < 2; i++) {
    const r = dv.act(d, p, { page: 1, act: 'nx', nonce: nonceOf(f) });
    assert.equal(r.status, 200);
    f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  }
  m = withNotes(g, p, 'tipps', { now: clk.t, act: true });
  assert.deepEqual(m.data.cur.opts.map((o) => o.sel), [false, false, true]);
  const ok = dv.act(d, p, { page: 1, act: 'ok', nonce: nonceOf(f) });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.text, 'Tipp: Erhöhen – gespeichert');
  assert.equal(g.predict.state.questions[0].answers[p.id], 'up');
  // nächste Frage (WIBO-10), nur noch eine offen: kein „überspringen“
  f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.match(f.act, /\/nx\/ok\/-$/);

  // Montags-Tipp: Battle annehmen, Werte erscheinen; überspringen und abgeben
  const b = await reg('Ole Brandtner');
  g.bat.challenge(b, p.name, 5, 'montip');
  g.bat.respond(p, g.bat.mine(p.id).invites[0].id, true);
  const bt = g.bat.active(p.id);
  const slot = g.bat.wk.slots[bt.wkSlot];
  m = withNotes(g, p, 'tipps', { now: clk.t, act: true });
  const mon = m.data.list.filter((x) => x.head === 'Montags-Tipp');
  assert.ok(mon.length >= 1, 'Werte des Montags-Tipps in der Liste');
  // so lange überspringen, bis ein Wert des Montags-Tipps dran ist
  for (let i = 0; i < 8 && !withNotes(g, p, 'tipps', { now: clk.t, act: true }).data.cur.mon; i++) {
    f = dv.frame(d, p, { page: 1, fmt: 'bw' });
    assert.equal(dv.act(d, p, { page: 1, act: 'sk', nonce: nonceOf(f) }).status, 200);
  }
  m = withNotes(g, p, 'tipps', { now: clk.t, act: true });
  assert.ok(m.data.cur.mon);
  const sym = slot.tip.find((s) => m.data.cur.title.includes(`(${s})`));
  f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.equal(dv.act(d, p, { page: 1, act: 'nx', nonce: nonceOf(f) }).status, 200);   // tiefer → gleich
  f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.equal(dv.act(d, p, { page: 1, act: 'nx', nonce: nonceOf(f) }).status, 200);   // gleich → höher
  f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  const r = dv.act(d, p, { page: 1, act: 'ok', nonce: nonceOf(f) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.text, new RegExp(`^Tipp ${sym}: höher`));
  assert.equal(slot.entries[p.id].tip[sym], Math.round(slot.ref[sym] * (1 + MON_STEP_PCT / 100) * 100) / 100);
  // ein zweiter Wert ergänzt die Abgabe, statt sie zu ersetzen
  const other = slot.tip.find((s) => s !== sym);
  for (let i = 0; i < 8; i++) {
    m = withNotes(g, p, 'tipps', { now: clk.t, act: true });
    if (m.data.cur?.title.includes(`(${other})`)) break;
    f = dv.frame(d, p, { page: 1, fmt: 'bw' });
    dv.act(d, p, { page: 1, act: 'sk', nonce: nonceOf(f) });
  }
  f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.equal(dv.act(d, p, { page: 1, act: 'ok', nonce: nonceOf(f) }).status, 200);
  assert.ok(slot.entries[p.id].tip[sym] > 0 && slot.entries[p.id].tip[other] > 0, 'beide Werte getippt');
});

test('Order freigeben: vorbereiten im Spiel, doppelter Druck, gleiche Prüfungen, Audit-Log, Meldung', async () => {
  const { g, dv, p, d, clk, audit } = await setup(['freigabe', 'markt']);
  const notes = [];
  const notify = g.notify.bind(g);
  g.notify = (pid, n) => { notes.push({ pid, ...n }); return notify(pid, n); };
  const s = [...g.stocks.values()].find((x) => x.kind === 'stock' && !x.delisted && !x.firm && x.last > 5);
  // ohne Vorbereitung: nichts zu tun
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw' }).act ?? '', '');
  assert.throws(() => setPrep(g, p, { symbol: s.symbol, side: 'buy', qty: 5, type: 'stop' }), /nur Limit- oder Market/);
  assert.throws(() => setPrep(g, p, { symbol: s.symbol, side: 'buy', qty: 5, type: 'limit', price: s.last, account: 'battle' }), /Hauptdepot/);
  assert.throws(() => setPrep(g, p, { symbol: s.symbol, side: 'buy', qty: 5, type: 'limit', price: s.last * 1.5 }), /20 %/);
  assert.throws(() => setPrep(g, p, { symbol: s.symbol, side: 'buy', qty: 5, type: 'market', tif: 'ioc' }), /Handelsschluss/);
  const limit = Math.round(s.last * 100) / 100;
  const v = setPrep(g, p, { symbol: s.symbol, side: 'buy', qty: 3, type: 'limit', price: limit, tif: 'day' });
  assert.equal(v.prep.qty, 3);
  assert.equal(v.prep.until - g.clock.now(), 60 * MIN, 'Vorgabe: eine Stunde');
  assert.ok(audit.some((x) => x.action === 'einkPrep'));

  let f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.match(f.act, /\/fr\/vw\/-$/, 'erst freigeben (oder verwerfen) – senden gibt es noch nicht');
  // „ok“ ohne ersten Druck: gibt es hier nicht
  assert.equal(dv.act(d, p, { page: 1, act: 'ok', nonce: nonceOf(f) }).status, 400);
  const r1 = dv.act(d, p, { page: 1, act: 'fr', nonce: nonceOf(f) });
  assert.equal(r1.status, 200);
  assert.match(r1.body.text, /noch einmal/);
  f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.match(f.act, /\/ok\/ab\/-$/);
  assert.match(pageSvg(withNotes(g, p, 'freigabe', { now: clk.t, act: true }), '10:00'), /Wirklich senden\?/);
  const before = Object.keys(p.orders ?? {}).length + (g.ex.reserved?.(p)?.count ?? 0);
  const r2 = dv.act(d, p, { page: 1, act: 'ok', nonce: nonceOf(f) });
  assert.equal(r2.status, 200, JSON.stringify(r2.body));
  assert.equal(r2.body.text, `Order gesendet: Kauf 3 × ${s.symbol} Limit ${limit.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
  assert.equal(p.eink.prep, null, 'Vorbereitung verbraucht');
  const sent = audit.find((x) => x.action === 'einkOrder');
  assert.ok(sent && sent.detail.device === d.id && sent.detail.sym === s.symbol, 'Audit-Log mit Gerät');
  assert.ok(notes.some((n) => n.pid === p.id && n.kind === 'orders' && /Infomonitor freigegeben/.test(n.title)), 'Benachrichtigung');
  const after = Object.keys(p.orders ?? {}).length + (g.ex.reserved?.(p)?.count ?? 0);
  assert.ok(after >= before, 'Order liegt im Buch oder ist ausgeführt');
  // zweiter Druck mit dem alten Bild: keine zweite Order
  assert.equal(dv.act(d, p, { page: 1, act: 'ok', nonce: nonceOf(f) }).status, 409);
  assert.equal(audit.filter((x) => x.action === 'einkOrder').length, 1);
});

test('Order freigeben: Sicherheitsband, Bestätigung verfällt, Frist, Verwerfen, Freigabe-Dauer', async () => {
  const { g, dv, p, d, clk, audit } = await setup(['freigabe', 'markt']);
  const s = [...g.stocks.values()].find((x) => x.kind === 'stock' && !x.delisted && !x.firm && x.last > 5);
  setPrep(g, p, { symbol: s.symbol, side: 'sell', qty: 2, type: 'market' });
  let f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.equal(dv.act(d, p, { page: 1, act: 'fr', nonce: nonceOf(f) }).status, 200);
  f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  // Limit zu weit vom Kurs: Hinweis im Bild (eigene Vorbereitung mit Limit)
  const lim = setPrep(g, p, { symbol: s.symbol, side: 'buy', qty: 1, type: 'limit', price: Math.round(s.last * 0.9 * 100) / 100 });
  assert.match(withNotes(g, p, 'freigabe', { now: clk.t, act: true }).data.issue, /Limit liegt 10,0 % unter dem Kurs/);
  assert.equal(lim.prep.type, 'limit');
  setPrep(g, p, { symbol: s.symbol, side: 'sell', qty: 2, type: 'market' });
  f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.equal(dv.act(d, p, { page: 1, act: 'fr', nonce: nonceOf(f) }).status, 200);
  f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  // Kurs springt um 8 %: Senden wird mit Grund abgelehnt, nichts gesendet
  const last = s.last;
  s.last = last * 1.08;
  const r = dv.act(d, p, { page: 1, act: 'ok', nonce: nonceOf(f) });
  assert.equal(r.status, 422);
  assert.match(r.body.text, /seit der Vorbereitung um \+8,0 % bewegt.*nicht gesendet/);
  assert.ok(audit.some((x) => x.action === 'einkOrderRefused'), 'Ablehnung im Audit-Log');
  const m = withNotes(g, p, 'freigabe', { now: clk.t, act: true });
  assert.match(m.data.issue, /seit der Vorbereitung um \+8,0 %/);
  assert.match(pageSvg(m, '10:00'), /Freigabe wird abgelehnt/);
  f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.equal(dv.act(d, p, { page: 1, act: 'fr', nonce: nonceOf(f) }).status, 422, 'auch „freigeben“ mit Grund abgelehnt');
  s.last = last;
  // bestätigter Zustand verfällt nach 2 Minuten
  f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.equal(dv.act(d, p, { page: 1, act: 'fr', nonce: nonceOf(f) }).status, 200);
  f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.match(f.act, /\/ok\/ab\/-$/);
  clk.t += ARM_MS + 1000;
  const r2 = dv.act(d, p, { page: 1, act: 'ok', nonce: nonceOf(f) });
  assert.equal(r2.status, 410, 'Bestätigung abgelaufen');
  assert.match(dv.frame(d, p, { page: 1, fmt: 'bw' }).act, /\/fr\/vw\/-$/);
  assert.equal(audit.filter((x) => x.action === 'einkOrder').length, 0, 'keine Order');
  // verwerfen
  f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  const r4 = dv.act(d, p, { page: 1, act: 'vw', nonce: nonceOf(f) });
  assert.equal(r4.status, 200);
  assert.equal(prepView(g, p).prep, null);
  // Freigabe-Dauer und Ablauf
  assert.throws(() => setPrep(g, p, { ttl: 7 }), /Freigabe-Dauer/);
  assert.equal(setPrep(g, p, { ttl: 15 }).prepTtl, 15);
  assert.deepEqual(PREP_TTL, [15, 60, 240, 1440]);
  setPrep(g, p, { symbol: s.symbol, side: 'buy', qty: 1, type: 'market' });
  clk.t += 16 * MIN;
  assert.equal(prepView(g, p).prep, null, 'nach 15 Minuten verfallen');
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw' }).act ?? '', '');
});

test('Blättern hat eine eigene Grenze, Aktionen bleiben bei 8 in 10 Minuten', async () => {
  const { g, dv, p, d, clk } = await setup(['tipps', 'markt']);
  g.predict.state.questions.length = 0;
  g.predict.state.questions.push({ id: 'qs', kind: 'sector', status: 'open', day: g.day + 1, lockAt: clk.t + 2 * H, answers: {}, options: Array.from({ length: 12 }, (_, i) => [`s${i}`, `Branche ${i}`]), text: 'Beste Branche?', createdAt: clk.t });
  for (let i = 0; i < 12; i++) {
    const f = dv.frame(d, p, { page: 1, fmt: 'bw' });
    assert.equal(dv.act(d, p, { page: 1, act: 'nx', nonce: nonceOf(f) }).status, 200, `Auswahl ${i}`);
  }
  const m = withNotes(g, p, 'tipps', { now: clk.t, act: true });
  assert.equal(m.data.cur.opts.findIndex((o) => o.sel), 0, 'zwölfmal weiter: wieder am Anfang');
  assert.match(pageSvg(m, '10:00'), /12 Antworten/, 'lange Listen: Ausschnitt um die Auswahl');
  // „abgeben“ zählt zur Grenze der Aktionen, nicht zu der fürs Blättern
  const f = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.equal(dv.act(d, p, { page: 1, act: 'ok', nonce: nonceOf(f) }).status, 200);
});

test('Countdown: große Ziffern in der Schrift der Firmware, Feld „cg“ für 1.9.0, ältere Firmware übergeht es', async () => {
  const { g, dv, p, d, clk } = await setup(['countdown', 'markt'], '1.8.0');
  assert.equal(cgText(clk.t + 61_000, clk.t), '0:02');
  assert.equal(cgText(clk.t + 3 * H + 5 * MIN, clk.t), '3:05');
  assert.equal(cgText(clk.t - 1, clk.t), '0:00');
  assert.equal(cgText(clk.t + 101 * H, clk.t), null, 'ab 100 Stunden kein Feld');
  assert.equal(cgSize('12:34'), 14);
  assert.equal(cgSize('12:34', 200, 124, 14), 6, 'kleiner, bis es passt (wie die Firmware)');
  assert.match(pixelText('0:00'), /^<rect /);
  const m = withNotes(g, p, 'countdown', { now: clk.t });
  assert.ok(m.data.big, JSON.stringify(m.data));
  assert.equal(m.data.big.label, 'Schlussauktion');
  const fl = fieldsOf(m, clk.t, 3600);
  assert.equal(fl.length, 1);
  assert.deepEqual({ ...fl[0], t: 0 }, { k: 'cg', x: CG_BOX.x, y: CG_BOX.y, w: CG_BOX.w, h: CG_BOX.h, s: CG_BOX.s, f: 4, t: 0 });
  assert.equal(fl[0].t, Math.floor(m.data.big.at / 1000));
  const f = dv.frame(d, p, { page: 1, fmt: 'bw', cap: 'act,rle,delta,clk,fast,bundle,spi' });
  assert.match(f.field, /^cg:26:150:476:124:14:4:\d+$/, 'Feld geht mit (1.8.0 übergeht „cg“, nimmt nur wh/cd)');
  assert.equal(fieldHeader([]), '');
  assert.equal(capsOf('act,rle,delta,clk,fast,bundle,spi,cg').cg, true);
  assert.equal(capsOf('act,rle,delta,clk').cg, undefined);
  // Countdown-Text ist „weich“ (neues Bild nur mit der groben Stufe)
  assert.ok(Number.isInteger(m.data.big.step));
  // nächste Parlamentswahl erscheint erst in der Woche davor (nur gelesen)
  g.gov.nextElection();
  const el = g.gov.election, saved = { ...el };
  {
    Object.assign(el, { done: false, at: clk.t + 2 * 86_400_000 });
    assert.ok(cdEvents(g, p, clk.t).some((x) => x.label === 'Parlamentswahl'));
    Object.assign(el, { at: clk.t + 9 * 86_400_000 });
    assert.ok(!cdEvents(g, p, clk.t).some((x) => x.label === 'Parlamentswahl'));
    Object.assign(el, saved);
  }
});
