// Testserver für Energiedaten: liefert die gespeicherten echten Beispielantworten (SMARD, Bundesnetzagentur) unter
// denselben Pfaden wie die echten Schnittstellen – Tests gehen nie ins Netz.
// Verwendung: const fx = await energyFixtureServer(); … fx.url … fx.close()
// Mit fx.fail = { smard: 500, gas: 'html', storage: 'slow' } lassen sich Fehler einzelner Quellen erzeugen.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
export const SMARD_FIXTURE = JSON.parse(fs.readFileSync(path.join(DIR, 'smard.json'), 'utf8'));
export const GAS_CSV = fs.readFileSync(path.join(DIR, 'gasverbrauch.csv'), 'utf8');
export const STORAGE_CSV = fs.readFileSync(path.join(DIR, 'speicher.csv'), 'utf8');
/** Zeitpunkt, zu dem die Beispielantworten abgerufen wurden (2026-12-04, 16 Uhr Berliner Zeit) */
export const FIXTURE_NOW = SMARD_FIXTURE.now;

export async function energyFixtureServer() {
  const fx = { fail: {}, hits: [], agents: new Set() };
  const send = (res, code, type, body) => { res.writeHead(code, { 'content-type': type }); res.end(body); };
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    fx.hits.push(u.pathname + u.search);
    fx.agents.add(req.headers['user-agent']);
    const failWith = (kind) => {
      const f = fx.fail[kind];
      if (!f) return false;
      if (f === 'slow') { setTimeout(() => send(res, 200, 'text/plain', ''), 3000); return true; }
      if (f === 'html') { send(res, 200, 'text/html', '<!doctype html><html><body>Wartung</body></html>'); return true; }
      if (f === 'garbage') { send(res, 200, 'application/json', '{"timestamps":[1,2,3],"series":[["x",null]]}'); return true; }
      send(res, Number(f) || 500, 'text/plain', 'Fehler');
      return true;
    };
    let m;
    if ((m = /^\/smard\/(\d+)\/DE\/index_(hour|day)\.json$/.exec(u.pathname))) {
      if (failWith('smard')) return;
      return send(res, 200, 'application/json', JSON.stringify({ timestamps: m[2] === 'hour' ? SMARD_FIXTURE.index_hour : SMARD_FIXTURE.index_day }));
    }
    if ((m = /^\/smard\/(\d+)\/DE\/\d+_DE_(hour|day)_(\d+)\.json$/.exec(u.pathname))) {
      if (failWith('smard')) return;
      const s = SMARD_FIXTURE[m[2]]?.[m[1]]?.[m[3]];
      if (!s) return send(res, 404, 'text/plain', 'nicht da');
      return send(res, 200, 'application/json', JSON.stringify({ meta_data: { version: 1, created: FIXTURE_NOW }, series: s }));
    }
    if (u.pathname === '/bnetza/SiteGlobals/Functions/SVG/_functions/csv_export.html') {
      const id = u.searchParams.get('id');
      if (id === '870330') { if (failWith('gas')) return; return send(res, 200, 'text/csv;charset=utf-8', GAS_CSV); }
      if (id === '870304') { if (failWith('storage')) return; return send(res, 200, 'text/csv;charset=utf-8', STORAGE_CSV); }
    }
    send(res, 404, 'text/plain', 'nicht da');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  fx.url = base;
  fx.bases = { smard: `${base}/smard`, bnetza: `${base}/bnetza`, agsi: `${base}/agsi` };
  fx.close = () => new Promise((r) => srv.close(r));
  return fx;
}
