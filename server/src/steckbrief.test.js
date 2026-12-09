// Firmen-Steckbrief und „Heute kompakt“ (steckbrief.js, BALANCING.md Abschnitt 52): Karten je NPC-Firma, Obergrenze,
// Schalter, Termine, Porträt, Heute kompakt, Aktionen über REST, PWA-Verknüpfung.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { freePort } from '../test/freeport.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-fc-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const S = await import('./steckbrief.js');
const { navTarget } = await import('../public/js/pwacore.js');
const { FEATURES, watchReminder } = await import('../public/js/tabycore.js');
const { NOTIF_CATS: ALL_CATS, route, normPrefs } = await import('../public/js/notifycore.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-fc-'))), now: () => clock.t, sendTo: () => {} });
  return { g, clock };
}
const step = (ctx, n) => { for (let i = 0; i < n; i++) { ctx.clock.t += 1000; ctx.g.tick(); } };
const npc = (g) => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.firm && !s.delisted && s.strat && s.fund);

test('Karte: Phase, Strategie, Vorstand, Umbau, Prognose, nächste Termine – nur für NPC-Firmen', () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 120);
  const [a, b] = npc(g);
  b.strat.since = g.day - 1000; b.strat.ceo.since = g.day - 1000;
  g.npcStrat.change(b, 'umbau', 'Test', { force: true });
  a.fund.nextEarningsDay = g.day + 2;
  const c = S.factCard(g, a);
  assert.equal(c.symbol, a.symbol);
  assert.equal(c.name, a.name);
  assert.ok(c.phase.key && c.phase.label);
  assert.ok(c.strategy.key && c.strategy.label);
  assert.ok(c.ceo?.name && Number.isFinite(c.ceo.years));
  assert.ok(Array.isArray(c.dates) && c.dates.length <= S.DATES_MAX);
  const e = c.dates.find((d) => d.kind === 'earnings');
  assert.ok(e && e.day === g.day + 2 && e.dayIn === 2 && e.label === 'Quartalszahlen' && e.when);
  for (let i = 1; i < c.dates.length; i++) assert.ok(c.dates[i - 1].ts <= c.dates[i].ts, 'Termine aufsteigend');
  const cb = S.factCard(g, b);
  assert.equal(cb.strategy.key, 'umbau');
  assert.ok(cb.umbau && cb.umbau.stage === 1 && cb.umbau.of === 4 && cb.umbau.label === 'angekündigt', JSON.stringify(cb.umbau));
  if (a.fund.gd) assert.ok(Number.isFinite(c.guidance.lo) && c.guidance.hi >= c.guidance.lo);
  // keine Karte: Index, Rohstoff, unbekannt
  const other = [...g.stocks.values()].find((s) => s.kind !== 'stock');
  if (other) assert.equal(S.factCard(g, other), null);
  assert.equal(S.factCard(g, undefined), null);
  assert.ok(JSON.stringify(c).length < 2500, 'Karte bleibt klein');
});

test('Karten für viele Kürzel: Obergrenze 40, unbekannte als null, Schalter aus → keine Karten; schnell', () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 30);
  const all = [...g.stocks.keys()];
  const t0 = performance.now();
  const r = S.factCards(g, [...all, 'GIBTSNICHT', 'nvlt']);
  const ms = performance.now() - t0;
  assert.equal(r.on, true);
  assert.ok(Object.keys(r.cards).length <= S.CARDS_MAX);
  assert.ok(ms < 200, `${ms} ms`);
  const r2 = S.factCards(g, ['GIBTSNICHT', npc(g)[0].symbol.toLowerCase()]);
  assert.equal(r2.cards.GIBTSNICHT, null);
  assert.ok(r2.cards[npc(g)[0].symbol], 'Kleinschreibung wird angeglichen');
  g.cfg.factCards = false;
  const off = S.factCards(g, [npc(g)[0].symbol]);
  assert.equal(off.on, false);
  assert.equal(off.cards[npc(g)[0].symbol], null);
  // Porträt: ohne Schalter keine Karte, mit Schalter oben im Porträt
  assert.equal(g.portrait.view(npc(g)[0].symbol)?.facts ?? null, null);
  g.cfg.factCards = true;
  assert.equal(g.portrait.view(npc(g)[1].symbol)?.facts?.symbol, npc(g)[1].symbol);
});

test('Heute kompakt: nächste 3 Termine aus Depot und Watchlist, Marke, Ereignisse der Watchlist', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 30);
  const p = (await g.register({ name: 'Kompakt', password: 'geheim123' })).player;
  const [a, b, c, d] = npc(g);
  p.positions = { [a.symbol]: { qty: 5, avgCost: a.last } };
  p.watch = [b.symbol, c.symbol, d.symbol];
  a.fund.nextEarningsDay = g.day + 3;
  b.fund.nextEarningsDay = g.day + 1;
  c.fund.nextEarningsDay = g.day + 2;
  d.fund.nextEarningsDay = g.day + 9;
  // nur die Quartalszahlen als Termine (Produkte, Investorentag, Dividende aus dem Spiel ausblenden)
  for (const s of [a, b, c, d]) { if (s.fund.inv) s.fund.inv.next = null; s.fund.exDivDay = null; }
  if (Array.isArray(g.npcProd?.state?.pending)) g.npcProd.state.pending = g.npcProd.state.pending.filter((x) => ![a, b, c, d].some((s) => s.symbol === x.symbol));
  g.watchAlerts.per.set(p.id, { n: 1, keys: [], list: [{ sym: c.symbol, kind: 'ceo', title: 'Neuer Vorstand' }] });
  const w = S.todayWidget(g, p);
  assert.equal(w.held, 1);
  assert.equal(w.watch, 3);
  assert.equal(w.dates.length, 3);
  assert.ok(w.dates.every((x, i) => !i || w.dates[i - 1].ts <= x.ts), 'nach Zeit');
  assert.equal(w.dates[0].symbol, b.symbol);
  assert.equal(w.dates[0].mark, 'Watchlist');
  const da = w.dates.find((x) => x.symbol === a.symbol);
  if (da) assert.equal(da.mark, 'Depot');
  const ev = w.events.find((x) => x.symbol === c.symbol);
  assert.ok(ev && ev.tag === 'Vorstand' && ev.mark === 'Watchlist' && ev.name === c.name);
  // ohne Werte: leer, kein Fehler
  const q = (await g.register({ name: 'Leer', password: 'geheim123' })).player;
  const w0 = S.todayWidget(g, q);
  assert.deepEqual([w0.held, w0.watch, w0.dates.length, w0.events.length], [0, 0, 0, 0]);
});

test('PWA: erste Verknüpfung „Heute kompakt“ führt in die Ansicht #kompakt', () => {
  const man = JSON.parse(fs.readFileSync(new URL('../public/manifest.json', import.meta.url), 'utf8'));
  const sc = man.shortcuts[0];
  assert.equal(sc.name, 'Heute kompakt');
  assert.ok(sc.url.endsWith('#kompakt'));
  const t = navTarget(sc.url, 'https://wibosim.example.org');
  assert.ok(t, 'kompakt ist ein Ziel');
  assert.match(JSON.stringify(t), /kompakt/);
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="v-kompakt"/);
  assert.match(html, /steckbrief\.css/);
});

test('Taby: Watchlist-Ereignisse als Erinnerung, Weg „Taby“ in der Kategorie (Vorgabe aus)', () => {
  assert.ok(FEATURES.watch?.label);
  const r = watchReminder({ id: 'n42', kind: 'watch', title: 'Neuer Vorstand bei Novalith', text: 'Wechsel an der Spitze (NVLT auf deiner Watchlist)' });
  assert.equal(r.id, 'watch:n42');
  assert.match(r.title, /^WiBoSim: Neuer Vorstand/);
  assert.match(r.text, /NVLT/);
  assert.equal(watchReminder({ id: 'x', kind: 'alert', title: 'a' }), null, 'nur Watchlist-Ereignisse');
  const cat = ALL_CATS.find((c) => c.k === 'watch');
  assert.ok(cat.ch.includes('taby'));
  assert.equal(cat.def.taby, false);
  const on = normPrefs({ c: { watch: { taby: true } } });
  assert.equal(on.c.watch.taby, true);
  assert.equal(route(on, 'watch', { now: Date.UTC(2026, 11, 9, 11) }).taby, true);
  assert.equal(route(normPrefs({}), 'watch', { now: Date.UTC(2026, 11, 9, 11) }).taby, false);
});

// ---------------------------------------------------------------- am echten Server
let proc;
after(() => proc?.kill());
test('Aktionen über REST: factCards und todayWidget (nur lesen; Heute kompakt nur angemeldet)', { timeout: 30_000 }, async () => {
  const PORT = await freePort();
  const BASE = `http://127.0.0.1:${PORT}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-fcr-'));
  const src = path.dirname(fileURLToPath(import.meta.url));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', UPDATE_CHECK: 'off' }, stdio: 'ignore',
  });
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    try { up = (await fetch(`${BASE}/api/health`)).ok; } catch { /* startet noch */ }
    if (!up) await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(up, 'Server startet');
  const call = async (url, body, token) => {
    const r = await fetch(BASE + url, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body ?? {}) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const reg = await call('/api/register', { name: 'Steckbrief', password: 'geheim123' });
  assert.equal(reg.status, 200);
  const tok = reg.body.token;
  const st = await call('/api/action/state', {}, tok);
  const syms = (st.body?.stocks ?? st.body?.market?.stocks ?? []).map((x) => x.symbol ?? x).filter(Boolean);
  const pick = syms.length ? syms.slice(0, 5) : ['NVLT'];
  const fc = await call('/api/action/factCards', { symbols: pick }, tok);
  assert.equal(fc.status, 200, JSON.stringify(fc.body));
  assert.equal(fc.body.facts.on, true);
  assert.ok(Object.values(fc.body.facts.cards).some((c) => c && c.phase && c.strategy), 'mindestens eine Karte');
  const big = await call('/api/action/factCards', { symbols: Array.from({ length: 200 }, (_, i) => `X${i}`) }, tok);
  assert.equal(Object.keys(big.body.facts.cards).length, 40, 'Obergrenze');
  const tw = await call('/api/action/todayWidget', {}, tok);
  assert.equal(tw.status, 200);
  assert.ok(Array.isArray(tw.body.widget.dates) && Array.isArray(tw.body.widget.events));
  const guest = await call('/api/action/todayWidget', {});
  assert.notEqual(guest.status, 200, 'Heute kompakt nur angemeldet');
});
