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

// ---------------------------------------------------------------- faire Teilung (Textstatistik Spieltag 264)
/**
 * Simulierte Stunden unter Last wie am Spieltag 264: Rivalen und Nachrichten fluten das Modell, die Texte der Gebiete A/B/D
 * kommen einzeln. Das Modell schafft eine Anfrage je Takt (10 s). Ergebnis je Zweck: Anfragen, beantwortet, Ersatzanteil.
 */
async function simBudget(cfg, ticks = 1440) {
  const clock = { t: 0 };
  const h = new LlmHub(() => ({ llmQueueMax: 40, llmMaxParallel: 1, llmRetry: false, ...cfg }), () => clock.t);
  const gates = [];
  h.setBackend({ stats: {}, chat: () => new Promise((r) => gates.push(() => r({ ok: 1 }))) });
  const load = { rivalen: 0.8, wiboNews: 0.6, pressPaper: 0.06, marktWarum: 0.05, firmPress: 0.05 };
  for (const k of Object.keys(load)) h.purpose(k, { perHour: 100_000 });
  const res = {}, acc = {}, all = [];
  const tick = () => new Promise((r) => setImmediate(r));
  for (let i = 0; i < ticks; i++) {
    for (const [k, r] of Object.entries(load)) {
      acc[k] = (acc[k] ?? 0) + r;
      while (acc[k] >= 1) {
        acc[k] -= 1;
        const s = (res[k] ??= { n: 0, ok: 0 });
        s.n++;
        all.push(h.ask(k, [{ role: 'user', content: k }], { priority: 'niedrig', lang: false }).then((v) => { if (v) s.ok++; }));
      }
    }
    clock.t += 10_000;
    await tick();
    gates.shift()?.();
    await tick();
  }
  const ok = Object.fromEntries(Object.entries(res).map(([k, s]) => [k, s.ok]));   // was am Ende noch wartet, zählt nicht
  while (gates.length) { gates.shift()(); await tick(); }
  await Promise.all(all);
  const total = Object.values(ok).reduce((a, b) => a + b, 0);
  return { total, z: Object.fromEntries(Object.entries(res).map(([k, s]) => [k, { n: s.n, ok: ok[k], ersatz: 1 - ok[k] / s.n, anteil: ok[k] / total }])) };
}

test('Faire Teilung: Rivalen und Nachrichten verdrängen die anderen Texte nicht mehr – gleiche Gesamtmenge', async () => {
  const fifo = await simBudget({ llmFair: false });
  const fair = await simBudget({});
  const abd = ['pressPaper', 'marktWarum', 'firmPress'];
  for (const k of abd) {
    assert.ok(fifo.z[k].ersatz > 0.8, `ohne Teilung: ${k} fast nur Ersatz (${fifo.z[k].ersatz})`);
    assert.ok(fair.z[k].ersatz < 0.1, `mit Teilung: ${k} bekommt seine Anfragen (${fair.z[k].ersatz})`);
  }
  assert.ok(Math.abs(fair.total - fifo.total) <= 2, `gleich viele Anfragen insgesamt (${fifo.total} / ${fair.total})`);
  assert.ok(fair.z.rivalen.anteil <= 0.5 && fair.z.wiboNews.anteil <= 0.5, JSON.stringify(fair.z));
  assert.ok(fifo.z.rivalen.anteil > 0.7, 'ohne Teilung belegen die Rivalen das Modell');
});

test('Faire Teilung: Anteil an der Warteschlange, Gesamtbudget je Stunde mit Obergrenze je Zweck', async () => {
  const { h, clock } = mk({ llmQueueMax: 8, llmQueueShare: 25, llmPerHourTotal: 12, llmFairShare: 25 });
  let release; const gate = new Promise((r) => { release = r; });
  h.setBackend(backend(async () => { await gate; return { ok: 1 }; }));
  h.purpose('flut', { perHour: 1000 }); h.purpose('leise', { perHour: 1000 });
  const a = [];
  for (let i = 0; i < 6; i++) a.push(h.ask('flut', [{ role: 'user', content: `f${i}` }], { priority: 'niedrig', lang: false }));
  // 1 läuft, 2 warten (25 % von 8 Plätzen), der Rest fällt sofort auf die Vorlage zurück
  assert.equal(h.queue.filter((q) => q.purpose === 'flut').length, 2);
  assert.ok(h.status().totals.fairRejected >= 3);
  a.push(h.ask('leise', [{ role: 'user', content: 'l' }], { priority: 'niedrig', lang: false }));
  assert.equal(h.queue.filter((q) => q.purpose === 'leise').length, 1, 'andere Zwecke haben noch Platz');
  release();
  const r = await Promise.all(a);
  assert.equal(r.filter(Boolean).length, 4);
  // Gesamtbudget 12/h, je Zweck höchstens 3 (25 %)
  const b = [];
  for (let i = 0; i < 6; i++) b.push(await h.ask('flut', [{ role: 'user', content: `g${i}` }], { priority: 'niedrig', lang: false }));
  assert.equal(h.purposes.get('flut').started, 3, 'Obergrenze je Zweck');
  assert.equal(h.canAsk('flut'), false);
  assert.equal(h.canAsk('leise'), true);
  assert.equal(h.fairStatus().obergrenzeJeZweck, 3);
  clock.t += 3_600_001;
  assert.equal(h.canAsk('flut'), true, 'neue Stunde');
  void b;
});
