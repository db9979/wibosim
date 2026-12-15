// Termine: gekappte Liste behält wichtige ferne Termine (Wahl, Saisonende) – docs/BALANCING.md Abschnitt 62
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { capCalendar, CAL_PINNED } = await import('./game/views.js');

const mk = (n, kind = 'earnings', t0 = 0) => Array.from({ length: n }, (_, i) => ({ ts: t0 + i, kind }));

test('capCalendar: kurze Liste unverändert, ohne wichtige ferne Termine einfach gekappt', () => {
  const a = mk(10);
  assert.equal(capCalendar(a, 60), a);
  const b = mk(100);
  assert.deepEqual(capCalendar(b, 60), b.slice(0, 60));
});

test('capCalendar: ferne Wahl und Saisonende bleiben drin, Länge und Reihenfolge stimmen', () => {
  const items = [...mk(100), { ts: 5000, kind: 'season' }, { ts: 9000, kind: 'election' }, { ts: 9500, kind: 'law' }];
  const out = capCalendar(items, 60);
  assert.equal(out.length, 60);
  assert.ok(out.some((i) => i.kind === 'election'), 'Wahl enthalten');
  assert.ok(out.some((i) => i.kind === 'season'), 'Saisonende enthalten');
  assert.ok(!out.some((i) => i.kind === 'law'), 'übrige ferne Termine fallen weiter heraus');
  for (let i = 1; i < out.length; i++) assert.ok(out[i].ts >= out[i - 1].ts, 'zeitlich sortiert');
  // verdrängt werden die spätesten übrigen Termine, die frühen bleiben
  assert.deepEqual(out.slice(0, 58), items.slice(0, 58));
  assert.ok(CAL_PINNED.has('election') && CAL_PINNED.has('season'));
});

test('capCalendar: schon enthaltene wichtige Termine werden nicht verdoppelt, Grenze 0 und 1', () => {
  const items = [{ ts: 1, kind: 'season' }, ...mk(80, 'macro', 2), { ts: 999, kind: 'election' }];
  const out = capCalendar(items, 5);
  assert.equal(out.length, 5);
  assert.equal(out.filter((i) => i.kind === 'season').length, 1);
  assert.equal(out.at(-1).kind, 'election');
  assert.deepEqual(capCalendar(items, 0), []);
  assert.deepEqual(capCalendar(items, 1), [items[0]]);
});
