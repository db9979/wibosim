import test from 'node:test';
import assert from 'node:assert/strict';
import { LlmAnalyzer, extractJson } from './newsanalysis.js';
import { LlmHub } from './llmhub.js';
import { startMockLlm } from '../test/mock-llm.js';

test('extractJson: Codeblock, Text drumherum, Komma am Ende, Denkblock', () => {
  assert.deepEqual(extractJson('Hier:\n```json\n{"a": 1,}\n```'), { a: 1 });
  assert.deepEqual(extractJson('<think>{"x":0}</think>Antwort {"text": "ok {mit} Klammern"} Ende'), { text: 'ok {mit} Klammern' });
  assert.equal(extractJson('<think>noch am Denken {"a":1'), null);
  assert.equal(extractJson('kein json'), null);
});

test('Sprachmodell gegen typische Antwortformen: Denkmodus wird abgeschaltet, Antworten werden gefunden', async () => {
  let mode = 'ok';
  const srv = await startMockLlm(0, () => mode);
  const url = `http://127.0.0.1:${srv.address().port}/v1`;
  try {
    const a = new LlmAnalyzer({ url, model: 'm', timeoutMs: 5000 });
    for (mode of ['ok', 'think', 'fenced', 'reasoning']) {
      const out = await a.chat([{ role: 'system', content: 's' }, { role: 'user', content: 'Hallo' }], { maxTokens: 60 });
      assert.ok(out && typeof out.text === 'string' && out.text.length > 3, `Modus ${mode}: ${JSON.stringify(out)} ${a.stats.lastError}`);
    }
    mode = 'junk';
    const t = await a.chat([{ role: 'user', content: 'x' }]);
    assert.equal(t.plain, true);   // Klartext wird als Text übernommen
    // ohne Abschalten des Denkmodus: abgeschnitten → unbrauchbar, aber KEIN Ausfall
    const b = new LlmAnalyzer({ url, model: 'm', timeoutMs: 5000, noThink: false });
    const h = new LlmHub(() => ({ llmBreakerFails: 2 }));
    h.setBackend(b);
    mode = 'think';
    for (let i = 0; i < 4; i++) assert.equal(await h.ask('p', [{ role: 'user', content: 'x' }]), null);
    assert.equal(h.available, true, 'unbrauchbare Antworten lösen die Sicherung nicht aus');
    assert.equal(h.status().totals.unusable, 4);
    assert.match(h.status().lastUnusable, /kein JSON/);
    mode = 'down';
    for (let i = 0; i < 2; i++) await h.ask('p', [{ role: 'user', content: 'x' }]);
    assert.equal(h.available, false, 'echter Ausfall löst die Sicherung aus');
  } finally { srv.close(); }
});
