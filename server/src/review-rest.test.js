// Regressionstests der Restposten aus der Code-Prüfung: Links in Einladungsmails nur aus der eingestellten Adresse,
// begrenztes Lesen der Antworten des Sprachmodell-Servers, Pro-forma-Bilanzhistorie nach Fusion, Neustart-Festigkeit
// von Abendkurs und Schutzfrist der Hebelprodukte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rest-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { listModels, readJsonCapped, LLM_MAX_BYTES } = await import('./llmmodels.js');
const { LlmAnalyzer } = await import('./newsanalysis.js');
const { mergeBsHist } = await import('./merger.js');
const { quarterHistory } = await import('./credit.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false, rivalsEnabled: false, eveningTrading: true, turboEvening: 0.25, agmEnabled: false });
settings.news.enabled = false;

async function world(names = ['Restprueferin']) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rest-g-'));
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
  let store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  const ps = [];
  for (const name of names) ps.push((await g.register({ name, password: 'geheim123' })).player);
  for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) { clock.t += 1000; g.tick(); }
  const reopen = (gg = g) => { gg.flush(true); store.close(); store = new Store(dir); return new Game({ store, now: () => clock.t }); };
  return { g, ps, clock, reopen };
}

const serve = (handler) => new Promise((res) => { const s = http.createServer(handler).listen(0, '127.0.0.1', () => res(s)); });

test('Einladungsmail: ohne eingestellte Adresse des Spiels kein Versand (Links nie aus Host/Origin der Anfrage)', async () => {
  const { g, ps: [a] } = await world(['Werber']);
  const oldGame = { ...settings.game }, oldSmtp = { ...settings.smtp };
  Object.assign(settings.game, { invitesEnabled: true, inviteDailyLimit: 5 });
  Object.assign(settings.smtp, { host: '127.0.0.1', port: 1, baseUrl: '' });
  try {
    await assert.rejects(g.invites.sendInvite(a, { to: 'freund@example.org' }, 'http://angreifer.example'), /Adresse des Spiels.*Link oder QR-Code/);
    assert.equal(g.invites.mine(a, 'http://127.0.0.1:8086').mail.enabled, false, 'Mailformular aus');
    assert.equal(g.invites.stats().mailLinkMissing, true, 'Hinweis für die Spielleitung');
    // nichts wurde fürs Tageslimit gezählt
    assert.equal(g.invites.mine(a, '').mail.left, 5);
    // Anzeige im eigenen Client darf weiter den Origin nutzen
    assert.match(g.invites.mine(a, 'http://127.0.0.1:8086').link, /^http:\/\/127\.0\.0\.1:8086\/e\//);
    // mit Adresse: Mail-Links ausschließlich daraus
    settings.smtp.baseUrl = 'https://spiel.example.org/';
    assert.equal(g.invites.mailBase(), 'https://spiel.example.org');
    assert.equal(g.invites.stats().mailLinkMissing, false);
    settings.smtp.baseUrl = 'javascript:alert(1)';
    assert.equal(g.invites.mailBase(), null, 'nur http(s)');
  } finally {
    Object.assign(settings.game, oldGame);
    Object.assign(settings.smtp, oldSmtp);
  }
});

test('Sprachmodell-Server: übergroße Antworten werden abgebrochen (Modellliste und Chat)', async () => {
  const big = `{"data":[${'{"id":"x"},'.repeat(Math.ceil(LLM_MAX_BYTES / 10) + 10)}{"id":"y"}]}`;
  let chunked = false;
  const s = await serve((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      if (chunked) { res.write(big.slice(0, big.length / 2)); res.end(big.slice(big.length / 2)); } else res.end(big);
    });
  });
  const url = `http://127.0.0.1:${s.address().port}/v1`;
  try {
    // mit Content-Length
    await assert.rejects(listModels({ url }), /zu groß/);
    // ohne Content-Length (chunked): beim Lesen begrenzt
    chunked = true;
    await assert.rejects(listModels({ url }), /zu groß/);
    const llm = new LlmAnalyzer({ url, model: 'm', timeoutMs: 5000 });
    assert.equal(await llm.analyze('Test'), null);
    assert.match(llm.stats.lastError, /zu groß/);
  } finally { s.close(); }
  // kleine Antworten unverändert
  const ok = new Response(JSON.stringify({ a: 1 }));
  assert.deepEqual(await readJsonCapped(ok), { a: 1 });
  await assert.rejects(readJsonCapped(new Response('x'.repeat(200)), 100), /zu groß/);
});

test('Fusion: Bilanzhistorie des Käufers pro forma – kein Sprung bei Gewinn und Buchwert je Aktie', () => {
  const snap = (day, eq, debt, nd, ebitda, bvps, eps, icr) => ({ day, label: `Q${day}`, bank: false, eq, debt, nd, cash: debt - nd, ebitda, lev: nd / ebitda, icr, de: debt / eq, eqRatio: eq / (eq + debt), roe: 0.1, bvps, eps, revenue: 1000, rating: 'A', notch: 5 });
  const bSh = 1000, tSh = 500, newSh = 1000 + 250;
  const fb = { bsHist: [snap(10, 10_000, 5000, 4000, 2000, 10, 1, 10), snap(20, 11_000, 5000, 4000, 2000, 11, 1.2, 10)] };
  const ft = { bsHist: [snap(18, 4000, 3000, 2500, 800, 8, 0.6, 4)] };
  mergeBsHist(fb, bSh, ft, tSh, newSh);
  const [old, last] = fb.bsHist;
  assert.equal(old.pf, true);
  assert.equal(old.eq, 10_000, 'ohne Gegenstück: Werte bleiben, nur markiert');
  assert.equal(last.eq, 15_000);
  assert.equal(last.nd, 6500);
  assert.equal(last.revenue, 2000);
  assert.ok(Math.abs(last.eps - (1.2 * bSh + 0.6 * tSh) / newSh) < 1e-4);
  assert.ok(Math.abs(last.bvps - (11 * bSh + 8 * tSh) / newSh) < 0.01);
  assert.ok(Math.abs(last.lev - 6500 / 2800) < 0.01);
  assert.ok(Math.abs(last.icr - 2800 / (200 + 200)) < 0.01, 'Zinsdeckung aus beiden Zinsaufwänden');
  assert.equal(last.rating, 'A', 'damalige Note des Käufers');
  assert.ok(quarterHistory({ fund: { ...fb, quarters: [] } }).every((h) => h.pf));
});

test('Fusion im Spiel: Stichtag „Fusion“ und Buchwert je Aktie springt nicht', async () => {
  const { g } = await world(['Fusionsbeobachter']);
  const T = 'GRNH', B = 'HLIO';
  const bu = g.stocks.get(B);
  for (const sym of [T, B]) g.credit.recordQuarter(g.stocks.get(sym), { day: g.day, label: 'Q-Test', eps: 1, revenue: 100, surprise: 0 });
  const bSh = bu.shares, tSh = g.stocks.get(T).shares;
  const d = g.merger.announce({ target: T, buyer: B, ratio: 0.25 });
  g.merger.decide(d, true);
  const h = bu.fund.bsHist;
  const fusion = h.find((x) => x.merger === T);
  assert.ok(fusion, 'Stichtag der Fusion');
  assert.match(fusion.label, /Fusion/);
  const before = h.filter((x) => x !== fusion && x.pf).at(-1) ?? h.filter((x) => x !== fusion).at(-1);
  if (before && Number.isFinite(before.bvps) && before.day !== fusion.day) {
    assert.ok(Math.abs(fusion.bvps / before.bvps - 1) < 0.25, `Buchwert je Aktie ohne Sprung (${before.bvps} → ${fusion.bvps})`);
  }
  assert.ok(Math.abs(fusion.eps - (bSh + tSh) / bu.shares) < 1e-3, 'Gewinn des Quartals am selben Tag bleibt erhalten (pro forma)');
});

test('Abendhandel: Druck auf den Abendkurs übersteht einen Neustart', async () => {
  const { g, clock, reopen } = await world(['Nachteule']);
  for (let i = 0; i < 400 && g.afterHours() !== 'evening'; i++) { clock.t += 1000; g.tick(); }
  assert.equal(g.afterHours(), 'evening');
  const s = g.stocks.get('NVLT');
  s.eveImp = 0.05;
  const mid = g.ex.eveningQuote(s).mid;
  const g2 = reopen();
  const s2 = g2.stocks.get('NVLT');
  assert.ok(Math.abs(s2.eveImp - 0.05) < 1e-6, 'eveImp gespeichert');
  assert.equal(g2.afterHours(), 'evening');
  assert.equal(g2.ex.eveningQuote(s2).mid, mid, 'Abendkurs nach Neustart gleich');
});

test('Hebelprodukte: Schutzfrist gegen eigenen Kursschub übersteht einen Neustart', async () => {
  const { g, ps: [m], reopen } = await world(['Schieberin']);
  const u = 'GRNH';
  const px = g.stocks.get(u).last;
  g.derivs.touch(m.id, u, px);
  assert.equal(g.derivs.touchRef(m.id, u), px);
  const g2 = reopen();
  assert.equal(g2.derivs.touchRef(m.id, u), px, 'Referenzkurs nach Neustart');
  // abgelaufene Fristen werden nicht gespeichert
  assert.equal(g2.derivs.touchRef('niemand', u), null);
});

test('Börsentagebuch: Titel mit Datum, im Turbo-Modus „Tag N“', async () => {
  const { journalNote } = await import('../public/js/tabycore.js');
  const p = { equity: 1e5, positions: [] };
  const date = new Date(2026, 11, 4, 18).getTime();
  const n = journalNote({ player: 'X', day: 254, season: 2, portfolio: p, date });
  assert.equal(n.title, 'WiBoSim Börsentagebuch – 04.12.2026');
  assert.match(n.text, /^# Börsentagebuch – Fr 04\.12\.2026 \(Saison 2\)/);
  assert.equal(journalNote({ player: 'X', day: 254, portfolio: p, date, turbo: true }).title, 'WiBoSim Börsentagebuch – Tag 254');
});
