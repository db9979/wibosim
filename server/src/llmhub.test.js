import test from 'node:test';
import assert from 'node:assert/strict';
import { LlmHub, cleanText } from './llmhub.js';

const mk = (cfg = {}) => { const clock = { t: 1_000_000 }; const h = new LlmHub(() => ({ llmBreakerFails: 2, llmBreakerSec: 60, llmQueueMax: 3, ...cfg }), () => clock.t); return { h, clock }; };
const backend = (fn) => ({ stats: { lastError: null }, chat: async (m, o) => fn(m, o) });

test('ohne Modell: sofort null, nie werfen', async () => {
  const { h } = mk();
  assert.equal(await h.ask('x', []), null);
  assert.equal(h.available, false);
  assert.equal(h.status().purposes[0].fallback, 1);
});

test('Antwort wird geprüft und zwischengespeichert', async () => {
  const { h } = mk();
  let n = 0;
  h.setBackend(backend(() => { n++; return { text: 'Hallo <b>Welt</b>, das ist ein Satz. https://x.y' }; }));
  const t = await h.askText('coach', 'sys', 'u', { cacheKey: 'a', minLen: 5 });
  assert.equal(t, 'Hallo Welt, das ist ein Satz.');
  assert.equal(await h.askText('coach', 'sys', 'u', { cacheKey: 'a', minLen: 5 }), t);
  assert.equal(n, 1);
  assert.equal(await h.askText('coach', 'sys', 'u', { minLen: 5, forbid: ['welt'] }), null);
});

test('Sicherung: nach Fehlschlägen gesperrt, Probeanfrage nach Ablauf, Sperrzeit verdoppelt', async () => {
  const { h, clock } = mk();
  let up = false;
  h.setBackend(backend(() => { if (!up) throw new Error('weg'); return { ok: 1 }; }));
  assert.equal(await h.ask('a', []), null);
  assert.equal(await h.ask('a', []), null);
  assert.equal(h.available, false);
  assert.equal(await h.ask('a', []), null);            // gesperrt, gar nicht erst gefragt
  assert.equal(h.status().totals.rejected, 1);
  clock.t += 61_000;
  assert.equal(await h.ask('a', []), null);            // Probe scheitert → 120 s
  assert.equal(h.available, false);
  clock.t += 61_000; assert.equal(h.available, false);
  clock.t += 60_000; up = true;
  assert.deepEqual(await h.ask('a', []), { ok: 1 });
  assert.equal(h.available, true);
  h.resetBreaker();
});

test('Budget je Zweck und Stunde', async () => {
  const { h, clock } = mk();
  h.setBackend(backend(() => ({ ok: 1 })));
  h.purpose('z', { perHour: 2 });
  assert.ok(await h.ask('z', [])); assert.ok(await h.ask('z', []));
  assert.equal(await h.ask('z', []), null);
  assert.equal(h.canAsk('z'), false);
  clock.t += 3_600_001;
  assert.ok(await h.ask('z', []));
});

test('Vorrang: volle Schlange verdrängt niedrige Anfragen', async () => {
  const { h } = mk({ llmQueueMax: 2 });
  let release; const gate = new Promise((r) => { release = r; });
  const order = [];
  h.setBackend(backend(async (m) => { await gate; order.push(m[0].content); return { v: m[0].content }; }));
  const a = h.ask('p', [{ content: 'erste' }], { priority: 'niedrig' });   // läuft sofort
  const b = h.ask('p', [{ content: 'n1' }], { priority: 'niedrig' });
  const c = h.ask('p', [{ content: 'n2' }], { priority: 'niedrig' });
  const d = h.ask('p', [{ content: 'hoch' }], { priority: 'hoch' });       // verdrängt n2
  release();
  assert.deepEqual(await Promise.all([a, b, c, d]).then((r) => r.map((x) => x?.v ?? null)), ['erste', 'n1', null, 'hoch']);
  assert.deepEqual(order, ['erste', 'hoch', 'n1']);
});

test('unbrauchbare Antwort löst die Sicherung nicht aus', async () => {
  const { h } = mk();
  h.setBackend(backend(() => ({ text: '' })));
  for (let i = 0; i < 4; i++) assert.equal(await h.askText('t', 's', 'u'), null);
  assert.equal(h.available, true);
});

test('cleanText kürzt am Satzende', () => {
  assert.equal(cleanText('Eins zwei. Drei vier fünf sechs sieben.', 16), 'Eins zwei.');
  assert.equal(cleanText('<think>x</think>Ok'), 'Ok');
});
