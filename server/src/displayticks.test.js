// Zwischenkurse NUR für die Anzeige (displayticks.js): nie außerhalb von Geld/Brief, auf dem Kursraster,
// mean-reverting, ohne jede Wirkung auf das Spiel; Versand im Netz-Takt (tick.js) und Anzeige nur im Kurschart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { readFileSync } from 'node:fs';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-dt-'));
const { DisplayTicks, rng } = await import('./displayticks.js');
const { roundTick } = await import('./orderbook.js');
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
settings.news.enabled = false;

const book = (bid, ask) => ({ bestBid: () => bid, bestAsk: () => ask });
const onGrid = (p) => Math.abs(roundTick(p) - p) < 1e-9;

test('Zwischenstand bleibt in Geld/Brief, liegt auf dem Raster und kehrt zum echten Kurs zurück', () => {
  const d = new DisplayTicks({ rnd: rng(7) });
  for (const [bid, ask, last] of [[30, 30.05, 30.02], [141.1, 141.4, 141.25], [4.2, 4.23, 4.21], [80, 80.01, 80.01], [12, 12.5, 13], [4.201, 4.209, 4.204], [30.005, 30.03, 30.015], [9.995, 10.015, 10.005]]) {
    const s = { symbol: `S${bid}`, last, book: book(bid, ask) };
    let sum = 0, n = 0, moved = 0, prev = null;
    for (let i = 0; i < 4000; i++) {
      const p = d.next(s, 'continuous');
      assert.ok(p >= bid - 1e-12 && p <= ask + 1e-12, `${p} in [${bid}, ${ask}]`);
      assert.ok(onGrid(p), `${p} auf dem Raster`);
      if (prev !== null && p !== prev) moved++;
      prev = p; sum += p; n++;
    }
    const anchor = Math.min(ask, Math.max(bid, last));
    // mean-reverting: der Mittelwert liegt nahe am (in die Spanne gelegten) echten Kurs
    assert.ok(Math.abs(sum / n - anchor) <= (ask - bid) * 0.25 + 1e-9, `Mittel ${sum / n} nahe ${anchor}`);
    if (ask - bid > 0.02) assert.ok(moved > 200, 'bewegt sich sichtbar');
  }
});

test('Ohne fortlaufenden Handel oder ohne beidseitiges Buch: kein Zwischenstand; neuer echter Kurs: Neustart dort', () => {
  const d = new DisplayTicks({ rnd: rng(1) });
  const s = { symbol: 'A', last: 50, book: book(49.9, 50.1) };
  for (const st of ['call', 'closed', 'vola']) assert.equal(d.next(s, st), null);
  assert.equal(d.next({ ...s, book: book(null, 50.1) }, 'continuous'), null);
  assert.equal(d.next({ ...s, book: book(50.1, 50.1) }, 'continuous'), null, 'gekreuzt/leer: nichts');
  assert.equal(d.next({ ...s, last: 0 }, 'continuous'), null);
  for (let i = 0; i < 50; i++) d.next(s, 'continuous');
  s.last = 50.08;
  d.next(s, 'continuous');
  assert.equal(d.st.get('A').last, 50.08);
  d.keep(new Set());
  assert.equal(d.st.size, 0, 'nicht mehr angesehene Werte werden vergessen');
});

test('Keine Wirkung auf das Spiel: gleicher Zufall → gleiche Kurse, Kerzen und Konten mit und ohne Zwischenkurse', { timeout: 120_000 }, async () => {
  const run = async (withDisplay) => {
    const R = rng(4242);
    const orig = Math.random, origNow = Date.now;
    Math.random = R;
    // auch die Wanduhr festhalten: einige Spielteile stempeln mit Date.now – ein langsamerer Lauf darf nichts ändern
    const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
    Date.now = () => clock.t;
    try {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-dtg-'));
      const store = new Store(dir);
      const g = new Game({ store, now: () => clock.t });
      const { player: p } = await g.register({ name: 'Anzeige', password: 'geheim123' });
      // während der (asynchronen) Anmeldung ziehen Hintergrundaufgaben unterschiedlich oft Zufall – danach neu setzen
      Math.random = rng(4243);
      const d = new DisplayTicks({ rnd: rng(99) });
      const syms = [...g.stocks.keys()];
      let shown = 0;
      for (let i = 0; i < 260; i++) {
        clock.t += 1000;
        g.tick();
        if (i % 20 === 5) { try { g.placeOrder?.(p, { symbol: syms[i % syms.length], side: 'buy', type: 'market', qty: 3 }); } catch { /* egal */ } }
        if (withDisplay) for (let k = 0; k < 3; k++) for (const sym of syms) { const s = g.stocks.get(sym); if (d.next(s, g.ex.status(s)) !== null) shown++; }
      }
      const out = { shown, stocks: {}, cash: g.players.get(p.id).cash, pos: JSON.stringify(g.players.get(p.id).positions) };
      // Umsätze ohne Zeitstempel
      const sum = (cs) => [cs.reduce((a, c) => a + c.v, 0), Math.max(...cs.map((c) => c.h)), Math.min(...cs.map((c) => c.l)), cs.at(-1)?.c];
      for (const [sym, s] of g.stocks) {
        out.stocks[sym] = { last: s.last, high: s.high, low: s.low, vol: s.volume, tape: JSON.stringify(s.tape.map(({ price, qty, side }) => [price, qty, side])),
          candles: JSON.stringify(sum(s.candles)), fine: JSON.stringify(sum(g.fine.list(sym))) };
      }
      store.close();
      return out;
    } finally { Math.random = orig; Date.now = origNow; }
  };
  const a = await run(false), b = await run(true);
  assert.ok(b.shown > 1000, `Zwischenkurse wurden berechnet (${b.shown})`);
  assert.deepEqual(b.stocks, a.stocks);
  assert.equal(b.cash, a.cash);
  assert.equal(b.pos, a.pos);
});

test('Modul liest nur: keine Zuweisung an Spielstand, eigener Zufall', () => {
  const src = readFileSync(new URL('./displayticks.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /Math\.random/);
  assert.doesNotMatch(src, /\bs\.[a-zA-Z]+\s*=[^=]/, 'schreibt nichts an das Wertpapier');
  assert.doesNotMatch(src, /\bg\.|game\./, 'kennt das Spiel nicht');
});

test('Versand: nur offener Wert, nur Vordergrund, nur bei Änderung, kompakt; Einstellung mit Takt; Chart zeigt sie allein', () => {
  const t = readFileSync(new URL('./server/tick.js', import.meta.url), 'utf8');
  assert.match(t, /if \(!sym \|\| c\.hidden\) continue;/);
  assert.match(t, /if \(!e \|\| \(c\.pxSym === sym && c\.pxSent === e\.p\)\) continue;/);
  assert.match(t, /\{"type":"px","s":\$\{JSON\.stringify\(sym\)\},"p":\$\{p\}\}/);
  assert.match(t, /if \(!g\.displayTicks \|\| !\(step > 0\) \|\| !\(tickMs > 0\)\) return;/);
  assert.match(t, /wibosim_eventloop_delay_ms/);
  assert.equal(settings.game.displayTickMs, 500);
  assert.equal(typeof settings.game.displayTicks, 'boolean');
  const adm = readFileSync(new URL('../public/js/adminsettings.js', import.meta.url), 'utf8');
  assert.match(adm, /'Zwischenkurse für die Anzeige'/);
  const tr = readFileSync(new URL('../public/js/trade.js', import.meta.url), 'utf8');
  assert.match(tr, /on\('px', \(m\) => \{ if \(chart && m\.s === S\.symbol && stockShown\(\)\) chart\.live\(m\.p\); \}\);/);
  assert.equal((tr.match(/'px'/g) ?? []).length, 1, 'nur der Chart nutzt Zwischenkurse');
  for (const f of ['state.js', 'appmessages.js', 'pctalertcore.js', 'mkt.js', 'depot.js']) {
    assert.doesNotMatch(readFileSync(new URL(`../public/js/${f}`, import.meta.url), 'utf8'), /'px'/, `${f} kennt keine Zwischenkurse`);
  }
  const c = readFileSync(new URL('../public/js/candlechart.js', import.meta.url), 'utf8');
  assert.match(c, /this\.disp = null;/, 'echter Takt ersetzt den Zwischenstand');
});
