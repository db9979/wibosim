// Kein doppelter Auftrag: Wiederholung einer Order mit derselben clientId wird erkannt (Server-Dedup).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-dedup-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-dd-'))), now: () => clock.t });
  return { g, clock };
}
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const restingBuy = (g, extra = {}) => {
  const px = Math.round(g.stocks.get('NVLT').last * 0.9 * 100) / 100;   // ruht unter dem Markt
  return { symbol: 'NVLT', side: 'buy', type: 'limit', qty: 3, price: px, ...extra };
};

test('Gleiche clientId: dieselbe Antwort, keine zweite Order', async () => {
  const { g } = setup();
  const a = await player(g, 'Dedup');
  const o = restingBuy(g, { clientId: 'abc-12345678' });
  const first = g.placeOrder(a, o);
  const again = g.placeOrder(a, { ...o });
  assert.equal(again.id, first.id, 'bestehende Order zurück');
  assert.equal(again.duplicate, true);
  assert.equal(first.duplicate, undefined);
  assert.equal(g.portfolio(a).orders.length, 1, 'nur einmal platziert');
  // andere clientId bzw. ohne clientId → neue Order
  g.placeOrder(a, restingBuy(g, { clientId: 'abc-87654321' }));
  g.placeOrder(a, restingBuy(g));
  assert.equal(g.portfolio(a).orders.length, 3);
});

test('clientId gilt je Spieler, läuft nach 10 Minuten ab; abgelehnte Orders werden nicht gemerkt', async () => {
  const { g, clock } = setup();
  const a = await player(g, 'Erster');
  const b = await player(g, 'Zweiter');
  const o = restingBuy(g, { clientId: 'same-id-0001' });
  const oa = g.placeOrder(a, o);
  const ob = g.placeOrder(b, o);
  assert.notEqual(oa.id, ob.id, 'anderer Spieler, eigene Order');
  assert.equal(ob.duplicate, undefined);
  clock.t += 11 * 60_000;
  const late = g.placeOrder(a, o);
  assert.notEqual(late.id, oa.id, 'nach Ablauf wieder neu');
  // Fehler: wird nicht gespeichert, ein korrigierter Versuch mit derselben clientId wird ausgeführt
  const bad = { ...restingBuy(g), qty: 0, clientId: 'retry-after-error' };
  assert.throws(() => g.placeOrder(a, bad), /Stückzahl/);
  const ok = g.placeOrder(a, { ...bad, qty: 2 });
  assert.equal(ok.qty, 2);
  // ungültige clientId (zu kurz) wird ignoriert → keine Dedup
  const n0 = g.portfolio(a).orders.length;
  g.placeOrder(a, restingBuy(g, { clientId: 'x' }));
  g.placeOrder(a, restingBuy(g, { clientId: 'x' }));
  assert.equal(g.portfolio(a).orders.length, n0 + 2);
});

test('Höchstens 50 clientIds je Spieler – die ältesten fallen heraus', async () => {
  const { g } = setup();
  const a = await player(g, 'Viele');
  for (let i = 0; i < 52; i++) g.placeOrder(a, restingBuy(g, { clientId: `cid-${String(i).padStart(6, '0')}`, qty: 1 }));
  assert.equal(g.orderClientIds.get(a.id).size, 50);
  assert.ok(!g.orderClientIds.get(a.id).has('cid-000000'));
});
