// Positionsgrößen-Rechner im Orderticket (possize.js rechnet, possizeui.js zeigt, trade.js liefert die Werte).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { positionSize, capText } from '../public/js/possize.js';

const NOFEE = { taker: 0, fixed: 0 };

test('Risiko in % vom Depot bzw. in €: Stückzahl = Budget / Verlust je Stück', () => {
  // 1 % von 100.000 € = 1.000 €, Stop 5 % unter 100 € → 5 € je Stück → 200 Stück
  const r = positionSize({ price: 100, stopPct: 5, riskPct: 1, equity: 100_000, fees: NOFEE });
  assert.equal(r.qty, 200); assert.equal(r.budget, 1000); assert.equal(r.notional, 20_000);
  assert.ok(Math.abs(r.stopPrice - 95) < 1e-9);
  assert.equal(positionSize({ price: 100, stopPct: 5, riskEur: 250, fees: NOFEE }).qty, 50);
});

test('Gebühren grob eingerechnet: weniger Stück, Verlust beim Stop bleibt im Budget', () => {
  const fees = { taker: 0.0005, fixed: 0.9 };
  const r = positionSize({ price: 100, stopPct: 5, riskEur: 1000, fees });
  assert.ok(r.qty < 200 && r.qty > 190, `etwas weniger als ohne Gebühren (${r.qty})`);
  assert.ok(r.risk <= 1000 + 1e-9, 'Budget eingehalten');
  assert.ok(r.risk > 980);
  assert.equal(positionSize({ price: 100, stopPct: 5, riskEur: 1, fees }).ok, false, 'Budget kleiner als die Gebühren');
});

test('Kaufkraft, Short-Kapazität, Leerverkaufsverbot und Höchstmenge begrenzen', () => {
  const k = positionSize({ price: 100, stopPct: 2, riskEur: 1000, available: 5_000, fees: NOFEE });
  assert.equal(k.raw, 500); assert.equal(k.qty, 50); assert.equal(k.capped, 'kaufkraft');
  assert.match(capText(k.capped), /Kaufkraft/);
  const s = positionSize({ price: 50, stopPct: 10, riskEur: 1000, side: 'sell', shortCapacity: 2_000, pos: 0, fees: NOFEE });
  assert.equal(s.qty, 40); assert.equal(s.capped, 'short');
  assert.ok(Math.abs(s.stopPrice - 55) < 1e-9, 'Short-Stop liegt über dem Kurs');
  const n = positionSize({ price: 50, stopPct: 10, riskEur: 1000, side: 'sell', noShort: true, pos: 12, fees: NOFEE });
  assert.equal(n.qty, 12); assert.equal(n.capped, 'noShort');
  const m = positionSize({ price: 10, stopPct: 10, riskEur: 1000, maxQty: 300, fees: NOFEE });
  assert.equal(m.qty, 300); assert.equal(m.capped, 'maxQty');
  const z = positionSize({ price: 100, stopPct: 5, riskEur: 1000, available: 50, fees: NOFEE });
  assert.equal(z.ok, false); assert.match(z.why, /Kaufkraft/);
});

test('Fehlende Eingaben ergeben keinen Vorschlag', () => {
  assert.equal(positionSize({ price: 0, stopPct: 5, riskEur: 100 }).why, 'Kein Kurs');
  assert.equal(positionSize({ price: 10, stopPct: 0, riskEur: 100 }).why, 'Stop-Abstand fehlt');
  assert.equal(positionSize({ price: 10, stopPct: 5 }).why, 'Risiko fehlt');
  assert.equal(positionSize({ price: 10, stopPct: 5, riskPct: 1 }).why, 'Risiko fehlt', 'ohne Depotwert');
});

test('Orderticket: aufklappbarer Rechner (auch Einsteiger-Modus), Stop-Abstand aus Auslöser/Schnellwahl, Übernehmen', () => {
  const tr = readFileSync(new URL('../public/js/trade.js', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../public/js/possizeui.js', import.meta.url), 'utf8');
  // außerhalb von „Erweitert“ (das im Einsteiger-Modus ausgeblendet ist)
  assert.ok(tr.indexOf('${psHtml()}') < tr.indexOf('<details id="adv"'));
  assert.match(ui, /<details id="psCalc"/);
  assert.match(tr, /val\('oTrigger'\) > 0 && last\) auto = \{ pct: Math\.abs\(val\('oTrigger'\) \/ last - 1\) \* 100, src: 'dem Auslöser' \}/);
  assert.match(tr, /if \(type === 'trailing'\) auto = \{ pct: val\('oTrail'\)/);
  assert.match(tr, /data-ps="apply"/);
  assert.match(tr, /psRefresh\(type, t, p, pos\)/);
  assert.match(ui, /if \(!box\?\.open\) return;/, 'rechnet nur aufgeklappt');
  assert.match(ui, /store\.set\('trdPsRisk'/);
});
