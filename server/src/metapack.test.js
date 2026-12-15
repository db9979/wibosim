// Kompakte Form des Meta-Stands (metapack.js): verlustfrei, gleiche Schlüsselreihenfolge, ältere ungepackte Stände laden unverändert.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import '../test/tmpclean.js';
import { packedJson, unpackRows, packRows, PACK_MIN } from './metapack.js';

const back = (v) => JSON.stringify(unpackRows(JSON.parse(packedJson(v))));

test('Spaltenform: verlustfrei für Listen, verschachtelte Listen, fehlende und undefinierte Felder', () => {
  const tape = Array.from({ length: 25 }, (_, i) => ({ symbol: 'ABC', price: 10 + i / 7, qty: i, side: i % 2 ? 'buy' : 'sell', ts: 1e12 + i, auction: false, evening: i === 3 }));
  const mixed = [{ a: 1, b: 2 }, { a: 3 }, { b: 4, a: 5 }, { a: 6, b: undefined }, { a: 7, b: null }, { c: [{ x: 1 }, { x: 2 }, { x: 3 }, { x: 4, y: 'z' }] }];
  const v = {
    tape, mixed, empty: [], prims: [1, 'a', null, true, 2.5], short: [{ a: 1 }, { a: 2 }],
    nested: { deep: { list: Array.from({ length: 6 }, (_, i) => ({ id: `n${i}`, series: Array.from({ length: 5 }, (__, j) => ({ t: j, a: i * j })) })) } },
    arrOfArr: [[{ a: 1 }], [{ a: 2 }], [{ a: 3 }], [{ a: 4 }]], withDate: [new Date(0), new Date(1), new Date(2), new Date(3)],
    unicode: Array.from({ length: 5 }, (_, i) => ({ text: `Übernahme „${i}“ – ß`, '$k$': i })),
  };
  assert.equal(back(v), JSON.stringify(v));
  for (const x of [null, 1, 'x', [], {}, [{}], [{}, {}, {}, {}], [{ a: 1 }, null, { a: 2 }, { a: 3 }]]) assert.equal(back(x), JSON.stringify(x));
  // kleiner als die einfache Form, Spalten nur ab PACK_MIN Einträgen
  assert.ok(packedJson(tape).length < 0.6 * JSON.stringify(tape).length);
  assert.ok(Array.isArray(packRows(v.short)) && v.short.length < PACK_MIN);
  // das Original bleibt unverändert
  assert.equal(v.tape[0].symbol, 'ABC');
  assert.equal(Object.keys(v.mixed[2]).join(), 'b,a');
  assert.equal(Object.keys(unpackRows(JSON.parse(packedJson(v))).mixed[2]).join(), 'b,a', 'Reihenfolge der Schlüssel bleibt');
});

test('Spaltenform: Zeitstempel als Abstand – nur, wenn der Schlüssel überall einen Zeitstempel trägt', () => {
  const t0 = 1767596403000;
  const series = Array.from({ length: 30 }, (_, i) => ({ t: t0 + i * 10_000, a: i / 3, at: i % 3 ? t0 - i : undefined }));
  const mixed = [{ ts: t0, n: 1 }, { ts: t0 + 5, n: 2 }, { n: 3 }, { ts: 0, n: 4 }, { ts: t0 - 9, n: 5 }];   // 0 ist kein Zeitstempel
  const sigs = [{ x: t0 }, { x: t0 + 1, y: 1 }, { y: 2, x: t0 - 4 }, { x: Number.MAX_SAFE_INTEGER - 1 }, { x: 1.5e12 + 0.5 }];
  for (const v of [series, mixed, sigs, { deep: [{ s: series }, { s: series }, { s: [] }, { s: null }] }]) assert.equal(back(v), JSON.stringify(v));
  assert.deepEqual(packRows(series).$t$, ['t', 'at']);
  const p = packRows(series.map(({ t, a }) => ({ t, a })));
  assert.deepEqual(p.$t$, ['t']);
  assert.equal(p.$r$[0][0], t0);
  assert.equal(p.$r$[1][0], 10_000);
  assert.ok(!packRows(mixed).$t$, 'ts mit 0 bleibt, wie er ist');
});

test('Spaltenform: sehr verschiedene Einträge bleiben in der einfachen Form', () => {
  const list = Array.from({ length: 8 }, (_, i) => ({ [`k${i}`]: i }));
  assert.ok(Array.isArray(packRows(list)));
  assert.equal(back(list), JSON.stringify(list));
});

test('Store: Meta-Einträge kompakt gespeichert, geladen wie vorher; alter ungepackter Eintrag lädt unverändert', async () => {
  process.env.NODE_ENV = 'test';
  const { Store } = await import('./store.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mpack-'));
  const st = new Store(dir);
  const chronicle = { by: { ABC: Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, kind: 'news', title: `Meldung ${i}`, day: i, ts: 1e12 + i })) } };
  st.write({ meta: { chronicle } });
  st.metaPut('eigen', { list: Array.from({ length: 5 }, (_, i) => ({ a: i, b: `x${i}` })) });
  st.db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run('alt', JSON.stringify({ list: [{ a: 1 }, { a: 2 }, { a: 3 }, { a: 4 }] }));
  const raw = st.db.prepare("SELECT value FROM meta WHERE key = 'chronicle'").get().value;
  assert.ok(raw.includes('"$k$"') && raw.length < JSON.stringify(chronicle).length, 'gespeichert in Spaltenform');
  const { meta } = st.load();
  assert.deepEqual(meta.chronicle, chronicle);
  assert.deepEqual(meta.alt, { list: [{ a: 1 }, { a: 2 }, { a: 3 }, { a: 4 }] });
  assert.deepEqual(st.metaGet('eigen'), { list: Array.from({ length: 5 }, (_, i) => ({ a: i, b: `x${i}` })) });
  // unverändert: kein zweites Schreiben
  let n = 0;
  const run = st.q.metaSet.run.bind(st.q.metaSet);
  st.q.metaSet.run = (...a) => { n++; return run(...a); };
  st.write({ meta: { chronicle } });
  assert.equal(n, 0);
  st.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
