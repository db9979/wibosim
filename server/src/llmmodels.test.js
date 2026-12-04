import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { listModels, parseModels } from './llmmodels.js';

function serve(handler) {
  return new Promise((res) => { const s = http.createServer(handler).listen(0, '127.0.0.1', () => res(s)); });
}

test('Modelle: OpenAI-Format mit Schlüssel', async () => {
  let auth;
  const s = await serve((req, res) => {
    auth = req.headers.authorization;
    if (req.url === '/v1/models') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ data: [{ id: 'b-modell' }, { id: 'a-modell' }, { id: 'a-modell' }] })); }
    else { res.statusCode = 404; res.end(); }
  });
  const r = await listModels({ url: `http://127.0.0.1:${s.address().port}/v1/`, apiKey: 'geheim' });
  s.close();
  assert.equal(r.via, 'openai');
  assert.deepEqual(r.models, ['a-modell', 'b-modell']);
  assert.equal(auth, 'Bearer geheim');
});

test('Modelle: Ollama-Rückfall über /api/tags', async () => {
  const s = await serve((req, res) => {
    if (req.url === '/api/tags') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ models: [{ name: 'qwen2.5:7b' }, { name: 'llama3.2:3b' }] })); }
    else { res.statusCode = 404; res.end(); }
  });
  const r = await listModels({ url: `http://127.0.0.1:${s.address().port}/v1` });
  s.close();
  assert.equal(r.via, 'ollama');
  assert.deepEqual(r.models, ['llama3.2:3b', 'qwen2.5:7b']);
});

test('Modelle: verständliche Fehler', async () => {
  await assert.rejects(listModels({ url: 'ftp://x' }), /gültiger Endpunkt/);
  const s = await serve((req, res) => { res.statusCode = 401; res.end(); });
  await assert.rejects(listModels({ url: `http://127.0.0.1:${s.address().port}/v1` }), /Keine Modelle gefunden.*HTTP 401/);
  s.close();
  assert.deepEqual(parseModels({ data: [{}] }, { models: [{ model: 'x' }] }), ['x']);
});
