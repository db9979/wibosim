// Zahlungsschwierigkeiten und Insolvenzen von Computerfirmen (docs/BALANCING.md 68)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-distress-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { NpcDistress, MIN_N } = await import('./npcdistress.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false, ipoEveryDays: 0 });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-ds-'))) {
  const clock = { t: Date.UTC(2027, 0, 4, 8) };
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, clock, dir };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const open = (ctx) => { for (let i = 0; i < 400 && ctx.g.market.phase !== 'continuous'; i++) step(ctx); assert.equal(ctx.g.market.phase, 'continuous'); };
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
/** Computerfirma mit Anleihe und Hebelprodukt */
const pickFirm = (g) => [...g.stocks.values()].find((s) => s.kind === 'stock' && !s.firm && s.fund?.bs && !s.fund.bs.bank && g.credit.bonds(s.symbol).length && [...g.derivs.products.values()].some((p) => p.u === s.symbol && p.status === 'active'));

test('Nie ohne Vorwarnung: erst Meldung und Frist, dann Insolvenz mit richtigen Folgen für Aktie, Anleihe, Schein, ETF und Index', async () => {
  const ctx = setup(), { g } = ctx;
  const a = await player(g, 'Halterin'), b = await player(g, 'Shorty');
  open(ctx);
  const s = pickFirm(g), bond = g.credit.bonds(s.symbol)[0];
  const put = [...g.derivs.products.values()].find((p) => p.u === s.symbol && p.kind === 'put' && p.status === 'active');
  g.placeOrder(a, { symbol: s.symbol, side: 'buy', type: 'market', qty: 50 });
  g.placeOrder(a, { symbol: bond.symbol, side: 'buy', type: 'market', qty: 10 });
  g.placeOrder(b, { symbol: s.symbol, side: 'sell', type: 'market', qty: 40 });
  if (put) g.placeDeriv(b, { id: put.id, side: 'buy', qty: 100, ack: true });
  g.econ.revalue(() => { s.fund.cr.n = 15; });
  const fair0 = s.fair, v0 = g.econ.valueOf(s, g.econ.ctx()), bf0 = bond.fair;
  const x = g.distress.warn(s);
  assert.ok(x && x.due === g.day + settings.game.npcDistressDays, 'Frist gesetzt');
  assert.ok(!s.delisted, 'noch notiert');
  assert.ok(a.inbox.some((n) => /Zahlungsschwierigkeiten/.test(n.title)) && b.inbox.some((n) => /Zahlungsschwierigkeiten/.test(n.title)), 'Halter und Leerverkäufer gewarnt');
  assert.ok(g.news.some((n) => String(n.id).startsWith('distress-') && n.symbol === s.symbol));
  // Abschlag = Ausfallchance: Kurs mal Überlebenschance, also weder Geschenk noch Falle
  assert.ok(Math.abs(g.econ.valueOf(s, g.econ.ctx()) / v0 - 0.5) < 0.02, `Wert halbiert: ${g.econ.valueOf(s, g.econ.ctx()) / v0}`);
  assert.ok(Math.abs(s.fair / fair0 - 0.5) < 0.05);
  assert.ok(bond.fair < bf0, 'Anleihe fällt mit');
  const R = g.credit.recoveryOf(s) * 100;
  assert.ok(bond.fair > R + 5 && bond.fair < (R + bf0) / 2 + 8, 'Anleihe: Mitte aus Restwert und Kurs nach einer Einigung');
  assert.equal(g.distress.warn(s), null, 'nicht doppelt');
  assert.equal(g.credit.review(s, 'Quartalszahlen')?.n ?? s.fund.cr.n, s.fund.cr.n, 'Ratingüberprüfung ruht');
  // Tag der Entscheidung
  const all0 = g.indices.value('WIBOALL'), ew = g.stocks.get('EWALL'), nav0 = g.etfs.nav(ew), u = ew.asset.basket[s.symbol], px = s.last;
  g.day = x.due; 
  assert.equal(g.distress.decide(s, true), 'insolvenz');
  assert.equal(s.delisted.reason, 'insolvency');
  assert.equal(s.delisted.price, 0);
  assert.equal(a.positions[s.symbol], undefined);
  assert.equal(b.positions[s.symbol], undefined);
  assert.ok(b.realized > 0, 'Leerverkäufer gewinnt');
  assert.equal(a.positions[bond.symbol], undefined, 'Anleihe zum Restwert abgerechnet');
  if (put) assert.equal(put.status, 'expired');
  if (u) assert.ok(Math.abs(g.etfs.nav(ew) - (nav0 - u * px)) < 1e-6 * nav0, 'ETF verliert genau den Anteil');
  assert.ok(g.indices.value('WIBOALL') <= all0 && g.indices.value('WIBOALL') > all0 * 0.9, 'Index verliert den Anteil, springt sonst nicht');
  assert.equal(g.distress.open.length, 0);
});

test('Rettung: Abschlag entfällt, Wert wie bei der Note nach der Einigung', async () => {
  const { g } = setup();
  const s = pickFirm(g);
  g.econ.revalue(() => { s.fund.cr.n = 15; });
  const v0 = g.econ.valueOf(s, g.econ.ctx());
  g.distress.warn(s);
  assert.equal(g.distress.decide(s, false), 'rettung');
  assert.equal(s.fund.ds, undefined);
  assert.equal(s.fund.dsLog, undefined);
  assert.ok(!s.delisted);
  assert.ok(Math.abs(g.econ.valueOf(s, g.econ.ctx()) / v0 - 1) < 0.02);
});

test('Takt: nur schwache Noten, höchstens zwei zugleich, Spielerfirmen nie; nach Neustart läuft die Frist weiter', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-ds-'));
  const { g } = setup(dir);
  settings.game.npcDistressEveryDays = 250;
  try {
    for (const s of g.stocks.values()) if (s.fund?.cr) s.fund.cr.n = 6;
    g.distress.nextDay = g.day;
    g.distress.newDay();
    assert.equal(g.distress.open.length, 0, 'gute Noten: keine Not');
    const s = pickFirm(g);
    s.fund.cr.n = MIN_N;
    g.distress.newDay();
    assert.deepEqual(g.distress.open.map((x) => x.sym), [s.symbol]);
    assert.ok(g.distress.nextDay >= g.day + 125, 'nächste Firma frühestens nach einem halben Abstand');
    s.firm = 'f1'; assert.equal(g.distress.eligible(s), false); delete s.firm;
    const due = g.distress.open[0].due, last = s.last, fair = s.fair;
    g.flush(true); g.store.close();
    const g2 = new Game({ store: new Store(dir) });
    assert.equal(g2.distress.of(s.symbol)?.due, due);
    const s2 = g2.stocks.get(s.symbol);
    assert.equal(s2.last, last);
    assert.ok(Math.abs(s2.fair / fair - 1) < 1e-6, 'kein Sprung beim Laden');
  } finally { settings.game.npcDistressEveryDays = 0; }
});

test('Ausgeschaltet oder alter Spielstand ohne Eintrag: kein Einfluss, keine Fehler', () => {
  const { g } = setup();
  settings.game.npcDistress = false;
  try {
    g.distress = new NpcDistress(g, undefined);
    const v = [...g.stocks.values()].map((s) => s.fair);
    g.distress.newDay();
    assert.deepEqual([...g.stocks.values()].map((s) => s.fair), v);
    assert.equal(g.distress.open.length, 0);
  } finally { settings.game.npcDistress = true; }
});

test('Ausgang im Mittel wie angekündigt, ohne die Zufallsfolge des Spiels zu verändern', () => {
  const { g } = setup();
  let n = 0;
  const real = Math.random; let calls = 0;
  Math.random = () => { calls++; return real(); };
  try {
    for (let i = 0; i < 2000; i++) { const E2 = new NpcDistress({ day: i, cfg: g.cfg, stocks: new Map() }, { salt: `s${i}`, stats: {}, open: [{ sym: 'X', day: 0, due: i }] }); E2.g.credit = { default() { n++; }, setNote() {} }; E2.g.causes = null; E2.clear = () => {}; E2.g.econ = { bumpVol() {} }; E2.g.addNews = () => {}; E2.g.log = () => {}; E2.g.clock = { now: () => 0 }; E2.g.credit.bonds = () => []; E2.g.allAccounts = () => []; E2.decide({ symbol: 'X', name: 'X', sector: 'tech' }); }
    assert.ok(n > 920 && n < 1080, `${n} von 2000`);
  } finally { Math.random = real; }
  assert.ok(calls === 0, 'kein Zugriff auf den gemeinsamen Zufall');
});
