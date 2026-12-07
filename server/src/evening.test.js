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

// Hauptversammlungen aus: eine angenommene Sonderdividende senkt am Ex-Tag auch den Vortagesschluss (exchange.js) –
// hier geht es nur darum, dass der Abendkurs den Schlusskurs nicht ersetzt (sonst scheiterte der Test gelegentlich)
Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, turboEvening: 0.25, eveningTrading: true, agmEnabled: false });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-e-'));
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, clock, dir };
}
const step = (ctx, n = 1) => { for (let i = 0; i < n; i++) { ctx.clock.t += 1000; ctx.g.tick(); } };
const untilAfter = (ctx, want) => { for (let i = 0; i < 200 && ctx.g.afterHours() !== want; i++) step(ctx); };

test('Abendhandel: Market Maker stellt Kurse, Order wird sofort ausgeführt, Schlusskurs bleibt maßgeblich', async () => {
  const ctx = setup();
  const { g } = ctx;
  const p = (await g.register({ name: 'Abendrot', password: 'geheim123' })).player;
  // während des Handels gibt es keinen Abendkurs
  step(ctx, 20);
  assert.equal(g.afterHours(), null);
  assert.throws(() => g.placeOrder(p, { symbol: 'NVLT', side: 'buy', qty: 10, type: 'market', venue: 'evening' }), /nicht geöffnet/);
  untilAfter(ctx, 'evening');
  assert.equal(g.afterHours(), 'evening');
  assert.equal(g.phaseView().label, 'Abendhandel');
  const s = g.stocks.get('NVLT');
  const close = s.close;
  const tk = g.tickers().find((t) => t.symbol === 'NVLT');
  assert.ok(tk.eve && tk.eve.ask > tk.eve.bid, 'Geld/Brief');
  assert.equal(g.tickers().find((t) => t.symbol === 'WIBC').eve, null, 'Krypto handelt normal');
  // Limit unter dem Brief: wird nicht ausgeführt
  assert.throws(() => g.placeOrder(p, { symbol: 'NVLT', side: 'buy', qty: 10, type: 'limit', price: Math.round(tk.eve.bid * 0.97 * 100) / 100, venue: 'evening' }), /Limit/);
  // zu groß
  assert.throws(() => g.placeOrder(p, { symbol: 'NVLT', side: 'buy', qty: tk.eve.maxQty + 1, type: 'market', venue: 'evening' }), /höchstens/);
  const cash0 = p.cash;
  const r = g.placeOrder(p, { symbol: 'NVLT', side: 'buy', qty: 20, type: 'market', venue: 'evening' });
  assert.equal(r.status, 'filled');
  assert.equal(p.positions.NVLT.qty, 20);
  assert.ok(Math.abs(cash0 - p.cash - 20 * r.price * (1 + settings.game.feeRate) - settings.game.fixedFee) < 0.02);
  assert.ok(r.price >= tk.eve.ask - 0.01);
  // kein Leerverkauf über den Bestand hinaus, wenn nicht erlaubt? – Verkauf des Bestands geht
  const r2 = g.placeOrder(p, { symbol: 'NVLT', side: 'sell', qty: 20, type: 'market', venue: 'evening' });
  assert.ok(r2.price < r.price, 'Spread kostet');
  assert.equal(p.positions.NVLT?.qty ?? 0, 0);
  // normale Orders werden weiter für die Auktion gesammelt
  const o = g.placeOrder(p, { symbol: 'NVLT', side: 'buy', qty: 5, type: 'limit', price: Math.round(s.last * 100) / 100 });
  assert.notEqual(o.status, 'filled');
  // Abendkurs bewegt sich, offizieller Schluss bleibt Vortagesschluss des nächsten Tages
  step(ctx, 30);
  assert.equal(g.afterHours(), null);
  assert.equal(s.prevClose, close, 'Referenz am nächsten Tag ist der Schlusskurs, nicht der Abendkurs');
  // Fills tragen die Kennung „evening“
  g.flush(true);
  const fills = g.store.fills?.(p.id) ?? null;
  if (Array.isArray(fills)) assert.ok(fills.some((f) => f.kind === 'evening'));
});

test('Kalender: Abend- und Wochenendfenster in Echtzeit', async () => {
  const { Clock } = await import('./calendar.js');
  const cfg = { ...settings.game, timeMode: 'hybrid', timezone: 'Europe/Berlin', eveningTrading: true, weekendTrading: true };
  const c = new Clock(() => cfg);
  const at = (s) => c.state(Date.parse(s));
  assert.equal(at('2026-12-04T18:00:00+01:00').after, 'evening');      // Freitag
  assert.equal(at('2026-12-04T22:30:00+01:00').after, undefined);
  assert.equal(at('2026-12-05T12:00:00+01:00').after, 'weekend');      // Samstag
  assert.equal(at('2026-12-05T08:00:00+01:00').after, undefined);
  assert.equal(at('2026-12-07T12:00:00+01:00').after, undefined);      // Montag, Handel
  assert.equal(new Clock(() => ({ ...cfg, weekendTrading: false })).state(Date.parse('2026-12-05T12:00:00+01:00')).after, undefined);
});
