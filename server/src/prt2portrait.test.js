// Firmenporträt, Runde 2: echte Dividenden (Schätzung nur für alte Quartale), Erträge/Beiträge bei Banken und
// Versicherungen, Rundungstoleranz der Fazit-Prüfung („12,0 %“ bei 12,04 %), keine Dauer-Wiederholung abgelehnter
// Modellanfragen, Client: Handeln nur bei notierten Werten, Hinweise erst nach dem Porträt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-prt2-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { checkFazit, FAZIT_TOL_PCT } = await import('./portrait.js');

Object.assign(settings.game, { dayMs: 20_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, recallsEnabled: false, prtFazit: true, prtFazitLlm: true, prtFazitPerHour: 20, prtCacheSec: 300 });
settings.news.enabled = false;
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

function setup({ days = 0 } = {}) {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-prt2-'))), now: () => clock.t });
  for (let i = 0; i < 4000 && g.day < days; i++) { clock.t += 1000; g.tick(); }
  return { g, clock };
}
const fake = (fn) => ({ stats: { lastError: null }, chat: async (m, o) => fn(m, o) });
const settle = async (pred) => { for (let i = 0; i < 300 && !pred(); i++) await new Promise((r) => setImmediate(r)); };

test('Dividende: neue Welt mit echten Werten je Quartal, alte Quartale als Schätzung gekennzeichnet', () => {
  const { g } = setup({ days: 10 });
  g.portrait.clear();
  const v = g.portrait.view('HLIO');
  assert.ok(v.quarters.length >= 5, 'Vorlauf und gespielte Quartale');
  assert.ok(v.quarters.every((q) => q.divEst === false), 'alle Dividenden echt');
  assert.equal(v.kpi.divEst, false);
  const f = g.stocks.get('HLIO').fund;
  const last = f.quarters.at(-1);
  assert.equal(v.quarters.at(-1).div, Math.round(last.dps * 100) / 100, 'erklärte Dividende statt Gewinn × Quote');
  // älterer Spielstand: Quartal ohne dps → Schätzung, Jahr enthält eine Schätzung
  const k = f.quarters.length - 4;   // liegt im letzten Jahresblock
  delete f.quarters[k].dps;
  g.portrait.clear();
  const w = g.portrait.view('HLIO');
  assert.equal(w.quarters[k].divEst, true);
  assert.equal(w.kpi.divEst, true);
  assert.ok(w.years.some((y) => y.divEst));
});

test('Banken und Versicherungen: Erträge bzw. Beitragseinnahmen statt Umsatz', () => {
  const { g } = setup();
  const b = g.portrait.view('RHBK'), i = g.portrait.view('HNSA'), t = g.portrait.view('NVLT');
  assert.deepEqual([b.kpi.revKind, b.kpi.revLabel], ['ertraege', 'Erträge']);
  assert.deepEqual([i.kpi.revKind, i.kpi.revLabel], ['beitraege', 'Beitragseinnahmen']);
  assert.deepEqual([t.kpi.revKind, t.kpi.revLabel], ['umsatz', 'Umsatz']);
  assert.ok(b.peers.some((p) => p.revKind === 'beitraege'), 'Wettbewerber tragen die Art');
  assert.match(g.portrait.template(b), /Die Erträge der letzten vier Quartale|Nettomarge/);
  assert.ok(t.kpi.margin > 0.1 && i.kpi.margin < 0.1, 'Margen unterscheiden sich je Geschäftsmodell');
});

test('Fazit-Prüfung mit Rundungstoleranz: „12,0 %“ bei Marge 0,1204 angenommen, erfundene Zahl abgelehnt', () => {
  assert.ok(FAZIT_TOL_PCT > 0 && FAZIT_TOL_PCT <= 3);
  const { g } = setup();
  const pkg = structuredClone(g.portrait.build('NVLT'));
  pkg.kpi.margin = 0.1204;
  const facts = g.portrait.facts(pkg);
  assert.equal(facts.nettomarge, '12,0 %', 'Fakten in Seitenform (Prozent, deutsch gerundet)');
  assert.ok(!/0\.1204|0,1204/.test(JSON.stringify(facts)), 'keine Brüche in den Fakten');
  const data = JSON.stringify(facts);
  assert.ok(checkFazit('Die Nettomarge liegt bei 12,0 % und damit solide.', data));
  assert.ok(checkFazit('Die Nettomarge liegt bei rund 12 %.', data), 'gerundet');
  assert.equal(checkFazit('Die Nettomarge liegt bei 917,3 % und damit hoch.', data), null, 'erfundene Zahl');
  const why = [];
  checkFazit('Die Nettomarge liegt bei 13,4 %.', data, (r) => { why.push(r); return null; });
  assert.match(why[0] ?? '', /Zahl nicht in den Daten/, 'außerhalb der Toleranz');
  // KGV 12 in den Daten, das Modell schreibt „12,0“
  assert.ok(checkFazit('Die Branche wird mit einem KGV von 12,0 bewertet.', JSON.stringify({ branchenKgv: '12' })));
});

test('Abgelehntes Modell-Fazit wird nicht bei jedem Aufruf neu bestellt; „ausstehend“ endet', async () => {
  const { g } = setup({ days: 2 });
  let calls = 0;
  g.llm.setBackend(fake(() => { calls++; return { text: 'Die Aktie ist ein klarer Kauf, das Kursziel liegt viel höher – jetzt einsteigen.' }; }));
  const v = g.portrait.view('MEDX');
  assert.equal(v.fazit.pending, true, 'zuerst ausstehend');
  await settle(() => g.portrait.pending.size === 0);
  for (let i = 0; i < 5; i++) {
    const w = g.portrait.view('MEDX');
    assert.equal(w.fazit.by, 'vorlage');
    assert.equal(w.fazit.pending, false, 'nicht mehr ausstehend');
  }
  await settle(() => g.portrait.pending.size === 0);
  assert.equal(calls, 2, 'nur eine Bestellung (Anfrage und ein zweiter Versuch mit dem Ablehnungsgrund)');
  // nach der Sperrzeit wieder
  for (const k of g.portrait.failed.keys()) g.portrait.failed.set(k, Date.now() - 31 * 60_000);
  g.llm.setBackend(fake(() => { calls++; return { text: 'Die Firma ist im Branchenvergleich eher hoch bewertet. Umsatz und Gewinn sind stabil, die Bilanz wirkt solide.' }; }));
  assert.equal(g.portrait.view('MEDX').fazit.pending, true);
  await settle(() => g.portrait.fazits.size > 0);
  assert.equal(g.portrait.view('MEDX').fazit.by, 'ki');
});

test('Client: Handeln nur bei notierten Werten, Hinweise/Einführung/Startseite erst nach dem Porträt, ≈ nur bei Schätzung', () => {
  const js = read('public/js/portrait.js'), app = read('public/app.js') + read('public/js/appmessages.js'), css = read('public/style.css');
  assert.match(js, /tb\.hidden = !d\.head\?\.listed/);
  assert.match(css, /\.prt-bar \[hidden\] \{ display: none !important; \}/);
  assert.match(js, /export function afterPortrait\(fn\)/);
  assert.match(js, /later = \[\];[\s\S]*setTimeout\(\(\) => \{ for \(const fn of run\)/, 'Warteschlange läuft beim Schließen');
  assert.match(app, /afterPortrait\(\(\) => \{ if \(!tourRunning/, 'Einführung');
  assert.match(app, /afterPortrait\(\(\) => \{ if \(store\.get\('motd'\)/, 'Willkommenshinweis');
  assert.match(app, /else if \(!getToken\(\)\) \{ store\.set\('visited', true\); showSplash\(\); \}/, 'Startseite ohne Konto sofort (kein Zuschauen)');
  assert.match(js, /x\.divEst \? '<span class="prt-est"/);
  assert.match(js, /\$\{anyEst \? '\* Mit „≈“ markierte/);
  assert.ok(!/Dividende rechnerisch/.test(js), 'alte Fußnote entfernt');
});
