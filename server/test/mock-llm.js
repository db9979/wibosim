// Kleines Ersatz-Sprachmodell (OpenAI-kompatibel) für Tests und Sichtprüfungen ohne echtes Modell.
// Start: node test/mock-llm.js [port]   → Endpunkt http://127.0.0.1:<port>/v1, Modell beliebig.
// MOCK_LLM_MODE=down → antwortet mit HTTP 503 (Ausfall), =slow → 30 s Verzögerung, =junk → kein JSON.
// Antwort: {"text": "..."} mit einem Satz, der Teile der Anfrage aufgreift; bei Nachrichtenbewertung ein Bewertungsobjekt.
import http from 'node:http';

export function startMockLlm(port = 0, mode = () => process.env.MOCK_LLM_MODE ?? 'ok') {
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end', async () => {
      const m = mode();
      if (req.url.endsWith('/models')) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ data: [{ id: 'mock' }] })); return; }
      if (m === 'down') { res.writeHead(503); res.end(); return; }
      if (m === 'slow') await new Promise((r) => setTimeout(r, 30_000));
      let msgs = [];
      try { msgs = JSON.parse(body).messages ?? []; } catch { /* leer */ }
      const sys = String(msgs[0]?.content ?? '');
      const user = String(msgs.at(-1)?.content ?? '').replace(/\s+/g, ' ').slice(0, 160);
      let content;
      if (m === 'junk') content = 'Leider weiß ich das nicht.';
      else if (/"sentiment"/.test(sys)) content = JSON.stringify({ relevant: true, sentiment: 0.1, sectors: [], sectorImpact: {}, topics: {}, strength: 0.3, reason: 'Testbewertung' });
      else content = JSON.stringify({ text: `Testantwort des Ersatzmodells: ${user || 'ohne Inhalt'}. Das ist ein zweiter Satz.` });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }));
    });
  });
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r(srv)));
}

if (process.argv[1]?.endsWith('mock-llm.js')) {
  const srv = await startMockLlm(Number(process.argv[2] ?? 11999));
  console.log(`Ersatzmodell auf http://127.0.0.1:${srv.address().port}/v1`);
}
