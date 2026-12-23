// Spieltakt und Takt-Versand (Team Netz): Delta-Takt für Marktdaten und Orderbuch, Hintergrund-Tabs, Depot und
// Rangliste nur bei Änderungen, „Mein Tag“ je Spieler. Dazu die Takt-Messwerte für /metrics.
import { settings } from '../settings.js';
import { MarketFeed, BookFeed } from '../netdelta.js';
import { MK_PROTO } from '../../public/js/mkdelta.js';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { DisplayTicks } from '../displayticks.js';

function battleFor(game, pid) {
  const bt = game.bat.active(pid);
  if (!bt) return null;
  const { aAcc, bAcc, ...pub } = game.bat.view(bt, pid);   // mit pid: eigene Wochenend-Abgabe
  return pub;
}
/** Depot-Nachricht eines Spielers (Hauptdepot, ggf. Battle-Depot und verwalteter Fonds) */
export function portfolioMsg(game, p) {
  const bt = game.bat.active(p.id);
  const accId = bt && bt.mode !== 'classic' ? (bt.a === p.id ? bt.aAcc : bt.bAcc) : null;
  const bacc = accId && game.battleAccounts.get(accId);
  return { type: 'portfolio', portfolio: game.portfolio(p), battlePortfolio: bacc ? game.portfolio(bacc) : null, battle: battleFor(game, p.id), fundPortfolio: game.clubs.fundPortfolioFor(p.id) };
}

/** Takt-Dauern als Prometheus-Histogramm (kumulativ): der Lasttest (scripts/loadtest.mjs) bildet daraus Differenzen */
const SYS_TICK_LE = [10, 25, 50, 100, 250, 500, 1000, 2500];

/**
 * Netz-Teil des Gateways. start() führt den ersten Takt sofort aus und plant die folgenden selbst ein.
 * @param {{game: any, hub: ReturnType<import('./hub.js').createHub>}} ctx
 */
export function createNet({ game, hub }) {
  const { clients, metrics, sendRaw, sendTo } = hub;
  let stopped = false, timer = null;
  /** Takt anhalten (Beenden: danach wird nichts mehr geschrieben) */
  function stop() { stopped = true; clearTimeout(timer); for (const t of dispTimers) clearTimeout(t); }
  const net = { lastTickAt: 0, start, stop, netHello, sysTickLines, portfolioMsg: (p) => portfolioMsg(game, p) };

  // ------------------------------------------------------------ Netz (Team Netz): Delta-Takt, Hintergrund-Tabs, nur Änderungen
  const mkFeed = new MarketFeed();
  const netStats = { key: 0, delta: 0, skipped: 0, bookSkipped: 0, lbSkipped: 0, pfSkipped: 0, px: 0, pxSteps: 0 };
  /** Einstellungen eines Takts: Schlüsselbild für alle (alle netKeyEvery Takte), Hintergrund-Takt */
  function netTick(seq) {
    const g = settings.game;
    const keyAll = g.netKeyEvery > 0 && seq % g.netKeyEvery === 0;
    const bgSend = !(g.netBgEvery > 0) || seq % g.netBgEvery === 0;
    return {
      keyAll,
      skipHidden: (c) => { if (!c.hidden || bgSend) return false; c.needKey = true; netStats.skipped++; return true; },
    };
  }
  /** Marktdaten an einen Client: Delta, wenn ausgehandelt und lückenlos; sonst Schlüsselbild (= volle Liste) */
  function sendMarket(ws, c, tk) {
    const useDelta = c.mkv >= MK_PROTO && settings.game.netDelta && !c.needKey && !tk.keyAll && !c.hidden && mkFeed.deltaBuf;
    if (useDelta) {
      if (sendRaw(ws, mkFeed.deltaBuf, false)) netStats.delta++;
      else c.needKey = true;                                 // ausgelassen → Lücke → nächstes Mal Schlüsselbild
      return;
    }
    if (sendRaw(ws, mkFeed.key, false)) { c.needKey = false; netStats.key++; }
  }
  /**
   * Orderbuch: je Wert ein Delta-Kodierer (BookFeed). Der Server weiß je Client, welchen Stand (Wert, seq) er hat:
   * unverändert → nichts, genau ein Schritt weiter → Delta (wenn ausgehandelt), sonst Schlüsselbild (= volle Nachricht).
   */
  const bookFeeds = new Map();
  function sendBook(ws, c, f) {
    const sym = f.symbol;
    if (c.bkSym === sym && c.bkSeq === f.seq) { netStats.bookSkipped++; return; }
    const useDelta = c.mkv >= MK_PROTO && settings.game.netDelta && c.bkSym === sym && c.bkSeq === f.seq - 1 && f.deltaBuf;
    const ok = sendRaw(ws, useDelta ? f.deltaBuf : f.key, false);
    if (ok) { c.bkSym = sym; c.bkSeq = f.seq; } else c.bkSeq = null;   // ausgelassen → nächstes Mal Schlüsselbild
  }
  /** Depot nur, wenn es sich seit der letzten Sendung an diesen Client geändert hat */
  function sendPortfolio(ws, c, p) {
    const s = JSON.stringify(portfolioMsg(game, p));
    if (s === c.pfSent) { netStats.pfSkipped++; return; }
    if (sendRaw(ws, s, false)) c.pfSent = s;
  }
  /** Rangliste kodieren; unverändert → dieselbe Zeichenkette wie zuvor (der Vergleich je Client ist dann ein ===) */
  let lbLast = null, lbLastStr = '';
  function netLeaderboard() {
    const s = JSON.stringify({ type: 'leaderboard', leaderboard: game.prog.leaderboard() });
    if (lbLastStr !== s) { lbLastStr = s; lbLast = Buffer.from(s); } else netStats.lbSkipped++;
    return lbLast;
  }
  /** „net“-Nachricht des Clients: Fähigkeiten (Delta-Takt), Sichtbarkeit, Schlüsselbild anfordern */
  function netHello(ws, c, m) {
    if (Number.isInteger(m.v)) c.mkv = Math.min(m.v, MK_PROTO);
    if (m.bookKey === true || m.v !== undefined) c.bkSeq = null;           // Orderbuch: nächstes Mal Schlüsselbild
    const wasHidden = !!c.hidden;
    if (typeof m.hidden === 'boolean') c.hidden = m.hidden;
    // gleich ein Schlüsselbild schicken: beim Aushandeln, auf Anforderung (Lücke) und beim Zurückkehren in den Vordergrund
    if (c.mkv >= MK_PROTO && (m.key === true || m.v !== undefined || (wasHidden && !c.hidden))) {
      c.needKey = true;
      if (mkFeed.json && sendRaw(ws, mkFeed.key)) { c.needKey = false; netStats.key++; }
      if (wasHidden && !c.hidden && lbLast && c.lbSent !== lbLast && sendRaw(ws, lbLast)) c.lbSent = lbLast;
    }
    return { v: c.mkv ?? 1, delta: !!settings.game.netDelta };
  }

  // ------------------------------------------------------------ Zwischenkurse NUR für die Anzeige (displayticks.js)
  // Zwischen zwei Spieltakten etwa alle displayTickMs ein Anzeige-Zwischenstand – nur für den Wert, den ein Client
  // gerade offen hat (c.symbol, Tab im Vordergrund), nur wenn er sich geändert hat, kompakt: {"type":"px","s":…,"p":…}.
  const disp = new DisplayTicks();
  const dispTimers = [];
  function displayStep() {
    try { displaySend(); } catch (e) { console.error('[px]', e); }
  }
  function displaySend() {
    netStats.pxSteps++;
    const out = new Map();     // Wert → {p, buf} bzw. null; je Wert einmal berechnet und kodiert
    for (const [ws, c] of clients) {
      const sym = c.symbol;
      if (!sym || c.hidden) continue;
      let e = out.get(sym);
      if (e === undefined) {
        const s = game.stocks.get(sym);
        const p = s ? disp.next(s, game.ex.status(s)) : null;
        e = p === null ? null : { p, buf: Buffer.from(`{"type":"px","s":${JSON.stringify(sym)},"p":${p}}`) };
        out.set(sym, e);
      }
      if (!e || (c.pxSym === sym && c.pxSent === e.p)) continue;
      if (sendRaw(ws, e.buf, false)) { c.pxSym = sym; c.pxSent = e.p; netStats.px++; }
    }
    disp.keep(new Set(out.keys()));
  }
  /** nach einem echten Takt: Zwischenstände bis kurz vor den nächsten Takt einplanen */
  function scheduleDisplay(tickMs) {
    for (const t of dispTimers) clearTimeout(t);
    dispTimers.length = 0;
    const g = settings.game, step = g.displayTickMs;
    if (!g.displayTicks || !(step > 0) || !(tickMs > 0)) return;
    for (let k = 1; k * step < tickMs - step / 2; k++) dispTimers.push(setTimeout(displayStep, k * step));
  }
  // Verzögerung der Ereignisschleife (für /metrics und den Lasttest): Fenster von 10 s, dazu Höchstwert seit dem Start
  const eld = monitorEventLoopDelay({ resolution: 10 });
  eld.enable();
  const eldWin = { p50: 0, p99: 0, max: 0, maxAll: 0 };
  setInterval(() => {
    const ms = (x) => x / 1e6;
    Object.assign(eldWin, { p50: ms(eld.percentile(50)), p99: ms(eld.percentile(99)), max: ms(eld.max) });
    eldWin.maxAll = Math.max(eldWin.maxAll, eldWin.max);
    eld.reset();
  }, 10_000).unref();

  // ------------------------------------------------------------ Spieltakt
  const sysTick = { le: new Array(SYS_TICK_LE.length).fill(0), sum: 0, max: 0 };
  function loop() {
    if (stopped) return;
    const t0 = performance.now();
    try {
      try { game.tick(); } finally { metrics.tickErrors += game.faults.take(); }   // auch abgesicherte Nebenmodule (faults.js)
      // Marktdaten für alle Clients (die Liste der Einzelumsätze schickt der Client nicht mehr mit: kein Abnehmer, bei 60 Aktien ~20 KB je Takt)
      // Delta-Takt (netdelta.js): einmal kodiert; ausgehandelte Clients bekommen nur Änderungen, alte die volle Liste
      mkFeed.next(game.marketView());
      game.ex.pendingTrades.length = 0;
      const books = new Map();
      const bookFeed = (sym) => {
        if (!books.has(sym)) {
          const s = game.stocks.get(sym);
          let f = bookFeeds.get(sym);
          if (!f) { f = new BookFeed(sym); f.symbol = sym; bookFeeds.set(sym, f); }
          books.set(sym, f.next({ depth: s.book.depth(12), tape: s.tape.slice(0, 25), candle: s.candles[s.candles.length - 1] ?? null, fc: game.fine?.last(sym) ?? null, indicative: s.indicative, status: game.ex.status(s) }));
        }
        return books.get(sym);
      };
      const changed = new Set(game.drainChanged());
      const lbStr = game.tickCount % 5 === 0 ? netLeaderboard() : null;
      const tk = netTick(mkFeed.seq);
      for (const [ws, c] of clients) {
        c.pxSent = null;                                     // echter Kurs kommt mit diesem Takt: Zwischenstand neu
        const bg = tk.skipHidden(c);                         // Tab im Hintergrund: nur selten Marktdaten
        if (!bg) sendMarket(ws, c, tk);
        if (c.symbol && !c.hidden) sendBook(ws, c, bookFeed(c.symbol));
        const p = c.playerId && game.players.get(c.playerId);
        if (p && (changed.has(p.id) || (game.tickCount % 3 === 0 && !c.hidden))) sendPortfolio(ws, c, p);
        if (lbStr && !c.hidden && c.lbSent !== lbStr) { if (sendRaw(ws, lbStr, false)) c.lbSent = lbStr; }
      }
      // „Mein Tag“: nur für angemeldete Spieler mit geändertem Stand (Hash je Spieler). Geprüft werden berührte Spieler
      // (Aktion, Benachrichtigung, Depot) in jedem Takt und alle übrigen etwa alle fünf Takte (Fristen, neue Abstimmungen).
      const online = new Set();
      for (const c of clients.values()) if (c.playerId) online.add(c.playerId);
      if (online.size) for (const [pid, todo] of game.todo.diff(online, game.tickCount % 5 === 0, changed)) sendTo(pid, { type: 'todo', todo });
      net.lastTickAt = Date.now();
    } catch (e) { metrics.tickErrors++; console.error('[tick]', e); }
    const dt = performance.now() - t0;
    metrics.tickMs = metrics.tickMs * 0.9 + dt * 0.1;
    metrics.ticks++;
    for (let i = 0; i < SYS_TICK_LE.length; i++) if (dt <= SYS_TICK_LE[i]) sysTick.le[i]++;
    sysTick.sum += dt;
    if (metrics.ticks > 3) sysTick.max = Math.max(sysTick.max, dt);   // ohne die ersten Takte (Anlauf)
    if (metrics.ticks > 3) game.diag?.onTick(dt);   // Mittel und Spitze je Tag und Saison (diaglog.js)
    const open = ['opening', 'continuous', 'closing'].includes(game.market.phase);
    const wait = open ? settings.game.tickMs : game.clock.closedTickMs();
    scheduleDisplay(wait);    // auch nachts: Krypto handelt rund um die Uhr (displayStep prüft den Handelsstatus je Wert)
    if (!stopped) timer = setTimeout(loop, wait);
  }
  function start() { loop(); }

  /** Histogramm der Takt-Dauer, längster Takt seit dem Start (ohne die ersten Takte) und Soll-Takt */
  function sysTickLines() {
    return ['# TYPE wibosim_tick_duration_ms histogram',
      ...SYS_TICK_LE.map((le, i) => `wibosim_tick_duration_ms_bucket{le="${le}"} ${sysTick.le[i]}`),
      `wibosim_tick_duration_ms_bucket{le="+Inf"} ${metrics.ticks}`, `wibosim_tick_duration_ms_sum ${sysTick.sum.toFixed(1)}`, `wibosim_tick_duration_ms_count ${metrics.ticks}`,
      '# TYPE wibosim_tick_ms_max gauge', `wibosim_tick_ms_max ${sysTick.max.toFixed(2)}`,
      '# TYPE wibosim_tick_target_ms gauge', `wibosim_tick_target_ms ${settings.game.tickMs}`,
      // Delta-Takt (Team Netz): gesendete Schlüsselbilder/Deltas, ausgelassene Takte (Hintergrund), Größen des letzten Takts
      '# TYPE wibosim_net_sent_total counter', ...['key', 'delta', 'skipped', 'bookSkipped', 'lbSkipped', 'pfSkipped'].map((k) => `wibosim_net_sent_total{kind="${k}"} ${netStats[k]}`),
      '# TYPE wibosim_net_frame_bytes gauge', `wibosim_net_frame_bytes{kind="key"} ${mkFeed.stats.keyBytes}`, `wibosim_net_frame_bytes{kind="delta"} ${mkFeed.stats.deltaBytes}`,
      // Zwischenkurse für die Anzeige: gesendete Nachrichten und Rechenschritte; feine Kerzen im Speicher
      '# TYPE wibosim_display_ticks_total counter', `wibosim_display_ticks_total{kind="sent"} ${netStats.px}`, `wibosim_display_ticks_total{kind="steps"} ${netStats.pxSteps}`,
      '# TYPE wibosim_fine_candles_bytes gauge', `wibosim_fine_candles_bytes ${game.fine?.bytes() ?? 0}`,
      // Ereignisschleife: Verzögerung im letzten 10-s-Fenster (p50, p99, max) und Höchstwert seit dem Start
      '# TYPE wibosim_eventloop_delay_ms gauge', ...['p50', 'p99', 'max', 'maxAll'].map((k) => `wibosim_eventloop_delay_ms{q="${k}"} ${eldWin[k].toFixed(2)}`)];
  }
  return net;
}
