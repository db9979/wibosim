// „Absichern“ im Depot: Stop für bestehende Positionen mit einem Klick (Rechnung stopcalc.js, Dialog protect.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { protectPlan, protectOrder, findStop, stopDistance, PROTECT_PCTS } from '../public/js/stopcalc.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

test('Plan: Long → Stop-Verkauf unter dem Kurs, Short → Stop-Kauf darüber, ganze Stückzahl', () => {
  assert.deepEqual(PROTECT_PCTS, [5, 10, 15]);
  const long = protectPlan({ qty: 100, avgCost: 50, last: 60, pct: 10 });
  assert.equal(long.side, 'sell'); assert.equal(long.qty, 100); assert.equal(long.type, 'stop');
  assert.equal(long.trigger, 54);
  assert.ok(near(long.pnl, 400), 'Gewinn ab Einstand gesichert');
  assert.ok(near(long.pnlPct, 8));
  const short = protectPlan({ qty: -20, avgCost: 50, last: 48, pct: 5 });
  assert.equal(short.side, 'buy'); assert.equal(short.qty, 20); assert.ok(short.short);
  assert.equal(short.trigger, 50.4);
  assert.ok(near(short.pnl, -8), 'Verlust ab Einstand');
  assert.ok(near(short.pnlPct, -0.8));
  // Rundung: Auslöser liegt immer echt unter bzw. über dem Kurs
  assert.ok(protectPlan({ qty: 1, avgCost: 1, last: 0.03, pct: 5 }).trigger < 0.03);
  assert.equal(protectPlan({ qty: 0, avgCost: 1, last: 1, pct: 5 }), null);
  // Gebühren mindern das Ergebnis
  const f = protectPlan({ qty: 100, avgCost: 50, last: 60, pct: 10, fees: { taker: 0.001, fixed: 1 } });
  assert.ok(near(f.fee, 100 * 54 * 0.001 + 1));
  assert.ok(near(f.pnl, 400 - f.fee));
});

test('Order und Trailing: vorhandene Schnittstelle (orderType, trigger bzw. trailPct, account)', () => {
  const pl = protectPlan({ qty: 10, avgCost: 20, last: 22, pct: 15, trailing: true });
  assert.equal(pl.type, 'trailing'); assert.equal(pl.trailPct, 15);
  assert.deepEqual(protectOrder(pl, 'ABC', 'battle'), { symbol: 'ABC', side: 'sell', orderType: 'trailing', qty: 10, account: 'battle', trailPct: 15 });
  const st = protectPlan({ qty: 10, avgCost: 20, last: 22, pct: 5 });
  assert.deepEqual(protectOrder(st, 'ABC'), { symbol: 'ABC', side: 'sell', orderType: 'stop', qty: 10, account: 'main', trigger: 20.9 });
});

test('Bestehenden Stop erkennen (nur Gegenrichtung und Stop-Arten, engster zuerst, OCO)', () => {
  const cond = [
    { id: 'c1', symbol: 'ABC', side: 'sell', type: 'takeprofit', trigger: 30 },
    { id: 'c2', symbol: 'ABC', side: 'sell', type: 'stop', trigger: 18 },
    { id: 'c3', symbol: 'ABC', side: 'sell', type: 'trailing', trigger: 19.5, oco: null },
    { id: 'c4', symbol: 'XYZ', side: 'sell', type: 'stop', trigger: 5 },
    { id: 'c5', symbol: 'ABC', side: 'buy', type: 'stop', trigger: 25, oco: 'ococ5' },
  ];
  const l = findStop(cond, 'ABC', 10);
  assert.equal(l.order.id, 'c3'); assert.equal(l.count, 2); assert.equal(l.oco, false);
  const s = findStop(cond, 'ABC', -10);
  assert.equal(s.order.id, 'c5'); assert.equal(s.oco, true);
  assert.equal(findStop(cond, 'QQQ', 10), null);
  assert.equal(findStop(cond, 'ABC', 0), null);
  assert.ok(near(stopDistance(18, 20), 10));
});

test('Spiel: der geplante Stop wird von der Börse angenommen (Long und Short), Ändern ersetzt ihn', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pr-'));
  const g = new Game({ store: new Store(dir), now: () => Date.now() });
  const p = (await g.register({ name: 'Absicherer', password: 'geheim123' })).player;
  const s = g.stocks.get('NRDW');
  p.positions.NRDW = { qty: 40, avgCost: s.last * 0.9 };
  const plan = protectPlan({ qty: 40, avgCost: s.last * 0.9, last: s.last, pct: 10 });
  const r = g.ex.place(p, { ...protectOrder(plan, 'NRDW'), type: plan.type });
  assert.equal(r.type, 'stop'); assert.equal(r.qty, 40); assert.ok(near(r.trigger, plan.trigger));
  const view = g.portfolio(p);
  const st = findStop(view.cond, 'NRDW', 40);
  assert.ok(st, 'Depot zeigt den Stop');
  // „Stop ändern“: neuen setzen, dann alten streichen
  const plan2 = protectPlan({ qty: 40, avgCost: s.last * 0.9, last: s.last, pct: 5, trailing: true });
  g.ex.place(p, { ...protectOrder(plan2, 'NRDW'), type: plan2.type });
  g.ex.cancel(p, st.order.id);
  const after = g.portfolio(p).cond.filter((c) => c.symbol === 'NRDW');
  assert.equal(after.length, 1); assert.equal(after[0].type, 'trailing');
  // Short: Stop-Kauf über dem Kurs
  const t = g.stocks.get('VOLT') ?? [...g.stocks.values()].find((x) => x.kind === 'stock' && x.symbol !== 'NRDW');
  p.positions[t.symbol] = { qty: -15, avgCost: t.last };
  const sp = protectPlan({ qty: -15, avgCost: t.last, last: t.last, pct: 15 });
  const rs = g.ex.place(p, { ...protectOrder(sp, t.symbol), type: sp.type });
  assert.equal(rs.side, 'buy'); assert.equal(rs.dir, 'above'); assert.ok(rs.reduceOnly);
});

test('Depot: Knopf „Absichern“/„Stop ändern“ je Position (Tabelle und Karten), Klartext im Dialog', () => {
  const dep = readFileSync(new URL('../public/js/depot.js', import.meta.url), 'utf8');
  assert.equal((dep.match(/\$\{protectBtnHtml\(x, p, depotAcc\)\}/g) ?? []).length, 2);
  assert.match(dep, /initProtect\(\)/);
  const pr = readFileSync(new URL('../public/js/protect.js', import.meta.url), 'utf8');
  assert.match(pr, /st \? 'Stop ändern' : 'Absichern'/);
  assert.match(pr, /\['Auslösekurs'/);
  assert.match(pr, /ab Einstand/);
  // erst neuen Stop setzen, dann den alten streichen
  assert.ok(pr.indexOf("request('order', protectOrder(") < pr.indexOf("request('cancel', { orderId: oldId })"));
});
