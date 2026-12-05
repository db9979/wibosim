// HTTP/WebSocket-Gateway: REST-API, WebSocket mit Validierung, Ratenbegrenzung, Heartbeat und Backpressure,
// Spieltakt, Nachrichtenabruf, Gesundheitsprüfung und Prometheus-Metriken.
import './testinst.js';   // Test-Instanz (Team Betrieb 2): Live-Sicherung kopieren, bevor Einstellungen und Datenbank geladen werden
import path from 'node:path';
import http from 'node:http';
import { getHeapStatistics } from 'node:v8';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { Game } from './game.js';
import { Store } from './store.js';
import { migrateLegacy } from './migrate.js';
import { NewsFeed, simulatedNews, checkFeeds } from './news.js';
import { LlmAnalyzer, analyze as analyzeNews } from './newsanalysis.js';
import { listModels } from './llmmodels.js';
import { VERSION, CHANGELOG, UpdateCheck, versionLabel } from './version.js';
import { settings, updateSettings, publicSettings, httpUrl, DATA_DIR, TIME_MODES } from './settings.js';
import { sendMail, mailEnabled, testMail, setMailContext } from './mailer.js';
import { morningMail, dailyMail } from './reports.js';
import { BugReports, hookServerLog } from './bugreport.js';
import { BotGuard, BOT_SIGNALS } from './botguard.js';
hookServerLog();
import { SECTORS } from './world.js';
import { ACHIEVEMENTS } from './achievements.js';
import { BATTLE_MODES } from './battles.js';
import { VIOLATIONS } from './regulator.js';
import { ASSET_CLASSES } from './assets.js';
import { scenarioList } from './scenarios.js';
import { MINISTRIES, BILL_TEMPLATES, SECTOR_PHRASE } from './world.js';
import { SEGMENTS, INDEX_DEFS } from './indices.js';
import { clubActions } from './clubs.js';
import { Prehistory } from './prehistory.js';
import { tournamentActions } from './tournaments.js';
import { evtActions } from './specialevents.js';
import { expActions, expAdminRoutes, EXP_READ } from './experience.js';
import { unlActions } from './unlocks.js';
import { ApiKeys, MAX_KEYS, SCOPES } from './apikeys.js';
import { McpServer } from './mcp.js';
import { EnergyFeed } from './energydata.js';
import { Upkeep } from './upkeep.js';
import { BackupSync } from './backupsync.js';
import { mountWatch } from './syswatch.js';
import { tokenHash } from './auth.js';
import { OpsDesk, collectFacts } from './opsdesk.js';
import { styleView, KI_STYLE_FUNCS } from './kistyle.js';
import { myTrades } from './tradeoverlay.js';
import { installData } from './dataroutes.js';
import { MarketFeed, BookFeed } from './netdelta.js';
import { staticZip } from './staticzip.js';
import { MK_PROTO } from '../public/js/mkdelta.js';
import { applyTestMode } from './testinst.js';
import { UpdGate, mountUpd } from './updgate.js';
import { mountWhatsNew } from './whatsnew.js';

applyTestMode(settings);
const PORT = Number(process.env.PORT ?? 8086);
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const startedAt = Date.now();
const heapLimit = getHeapStatistics().heap_size_limit;   // Obergrenze des JS-Heaps (NODE_OPTIONS=--max-old-space-size, docker-compose.yml)

// ------------------------------------------------------------ Zustand
const store = new Store(DATA_DIR);
migrateLegacy(store, DATA_DIR);

/** @type {Map<import('ws').WebSocket, {playerId: string|null, symbol: string|null, spectate: string|null, bucket: number, last: number, alive: boolean, ip: string}>} */
const clients = new Map();
const metrics = { wsMessages: 0, wsRejected: 0, httpRequests: 0, tickMs: 0, ticks: 0, tickErrors: 0 };

const sendRaw = (ws, str, essential = true) => {
  if (ws.readyState !== 1) return false;
  if (!essential && ws.bufferedAmount > 1_000_000) return false;  // langsamer Client: Marktdaten auslassen
  // Buffer: einmal kodierte Takt-Nachricht für alle Clients, als Textnachricht gesendet (spart je Client das Kodieren)
  if (typeof str === 'string') ws.send(str); else ws.send(str, { binary: false });
  return true;
};
const send = (ws, msg, essential = true) => sendRaw(ws, JSON.stringify(msg), essential);
const broadcast = (msg) => { const s = JSON.stringify(msg); for (const ws of clients.keys()) sendRaw(ws, s); };
const sendTo = (pid, msg) => {
  if (!pid) return;
  let s = null;
  for (const [ws, c] of clients) if (c.playerId === pid) sendRaw(ws, (s ??= JSON.stringify(msg)));
};
const isOnline = (pid) => { for (const c of clients.values()) if (c.playerId === pid) return true; return false; };
const kick = (pid, text) => {
  for (const [ws, c] of clients) if (c.playerId === pid) { send(ws, { type: 'kicked', text }); c.playerId = null; ws.close(4001, 'kicked'); }
};

const game = new Game({ store, broadcast, sendTo, isOnline, kick });
// Datenpflege (upkeep.js): einmal täglich zu ruhiger Zeit alte Daten ausdünnen und die Datenbank verdichten
const upkeep = new Upkeep(game);
setInterval(() => {
  try { const r = upkeep.maybeRun(); if (r) console.log(`[datenpflege] ${Object.entries(r.removed).map(([k, n]) => `${k}: ${n}`).join(', ') || 'nichts zu tun'}${r.vacuum ? ` · ${r.vacuum}` : ''} · ${r.ms} ms`); } catch (e) { console.warn('[datenpflege]', e.message); }
}, 60_000).unref();
// Sicherung außer Haus (backupsync.js): neueste tägliche Sicherung in den eingestellten Zielordner (NAS/USB) kopieren
const backupSync = new BackupSync({ store, cfg: () => settings.upkeep, dataDir: DATA_DIR });
setInterval(() => { try { backupSync.maybeRun(); } catch (e) { console.warn('[sicherung-extern]', e.message); } }, 60_000).unref();
// Zugangsschlüssel für KI-Agenten (MCP): Kennzeichen „Agent“ in der Rangliste (progress.js)
const keys = new ApiKeys(store);
game.agentOf = (pid) => keys.agentActive(pid, game.season.n);
// Kopf jeder E-Mail: Laufband mit Index und größten Bewegern, Datum/Handelstag
setMailContext(() => {
  const idx = game.index();
  const st = game.tickers().filter((x) => x.kind === 'stock' && Number.isFinite(x.change)).sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, 5);
  const date = new Date().toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: settings.game.timezone });
  return { ticker: [{ symbol: 'WIBO-10', last: idx.value, change: idx.change }, ...st], dateLine: `${date} · Tag ${game.day}` };
});

let shuttingDown = false;
function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  // Spieler vorwarnen: der Client zeigt „Server startet neu“ und verbindet sich danach selbst wieder (bei neuer Version: neu laden)
  try { game.broadcast({ type: 'restart', reason: code === 0 ? 'update' : 'error' }); } catch { /* egal */ }
  try { ops.saveNow(); } catch { /* Leitstand noch nicht angelegt */ }
  try { watch.flush(); } catch { /* Wache noch nicht angelegt */ }
  try { dat.flush(); } catch { /* Statistik noch nicht angelegt */ }
  try { keys.flush(); game.flush(true); store.close(); console.log('[state] gespeichert, beende.'); } catch (e) { console.error('[state] Speichern fehlgeschlagen', e); }
  // kurz warten, damit die Nachricht noch rausgeht (Spielstand ist bereits gespeichert)
  setTimeout(() => process.exit(code), 300);
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => shutdown(0));
process.on('uncaughtException', (e) => { console.error('[fatal]', e); shutdown(1); });
process.on('unhandledRejection', (e) => console.error('[unhandled]', e));
/** Zeitgeber, dessen Fehler nur protokolliert werden: ein Fehler in einer Nebenaufgabe darf den Server nicht beenden */
const every = (ms, label, fn) => setInterval(() => { try { fn(); } catch (e) { console.error(`[${label}]`, e); } }, ms);

// ------------------------------------------------------------ Nachrichten
let feed = null;
let llm = null;
function makeLlm() {
  const n = settings.news;
  if (!n.llmEnabled || !n.llmUrl || !n.llmModel) return null;
  if (!/^https?:\/\/[^\s]+$/i.test(n.llmUrl)) { console.warn('[news] Sprachmodell-Endpunkt ist keine http(s)-Adresse – ignoriert'); return null; }
  return new LlmAnalyzer({ url: n.llmUrl, model: n.llmModel, apiKey: n.llmKey, timeoutMs: n.llmTimeoutSec * 1000, noThink: n.llmNoThink !== false, minTokens: n.llmMinTokens ?? 600 });
}
function startNews() {
  feed?.stop();
  llm = makeLlm();
  game.llm.setBackend(llm);
  wireLlm();
  if (!settings.news.enabled || !settings.news.feeds.length) return;
  feed = new NewsFeed({ feeds: settings.news.feeds, intervalMs: settings.news.intervalMin * 60_000, onNews: (n) => game.addNews(n), llm: llm ? game.llm : null });
  feed.start();
}
/** Rivalen und Bevölkerung fragen über die zentrale Sicherung (llmhub.js) an */
function wireLlm() { const h = llm ? game.llm : null; game.rivals.mind.setLlm(h); game.pop.setLlm(h); }
const newsAnalysisStatus = () => ({
  mode: llm ? 'llm' : 'regeln', model: llm ? settings.news.llmModel : null,
  llm: llm ? { ...llm.stats } : null,
  hub: game.llm.status(),
});
startNews();
// ------------------------------------------------------------ Energiedaten (Strom & Gas, energydata.js → energy.js)
// Abruf im Hauptprozess, nie im Spieltakt: Fehler und Zeitüberschreitungen landen nur im Status, der letzte gute Stand
// bleibt (auch über Neustarts). Tests ohne eigene Datenquelle (SMARD_BASE) rufen nichts ab.
const energyFeed = new EnergyFeed({ store });
game.energyFeed = energyFeed;
energyFeed.onData = (d) => { try { game.energy.onData(d); } catch (e) { console.warn('[energie]', e.message); } };
if (process.env.NODE_ENV === 'test' && !process.env.SMARD_BASE) energyFeed.loadCached();
else energyFeed.start();

// Börse neu aufsetzen (mit Vorgeschichte): Simulation im Worker, danach Spielstand neu laden
const prehistory = new Prehistory(game, { onReload: () => { wireLlm(); } });
const updateCheck = new UpdateCheck(process.env.WIBOSIM_REPO || 'db9979/wibosim');
if (process.env.NODE_ENV !== 'test' && process.env.UPDATE_CHECK !== 'off') updateCheck.start();
console.log(`[version] WiBoSim ${versionLabel()}`);
let lastSim = Date.now();
every(10_000, 'news', () => {
  const each = settings.news.simulatedEveryMin;
  if (each > 0 && Date.now() - lastSim >= each * 60_000) { lastSim = Date.now(); game.addNews(simulatedNews()); }
});

// ------------------------------------------------------------ Spieltakt
let lastTickAt = 0;
function battleFor(pid) {
  const bt = game.bat.active(pid);
  if (!bt) return null;
  const { aAcc, bAcc, ...pub } = game.bat.view(bt);
  return pub;
}
function portfolioMsg(p) {
  const bt = game.bat.active(p.id);
  const accId = bt && bt.mode !== 'classic' ? (bt.a === p.id ? bt.aAcc : bt.bAcc) : null;
  const bacc = accId && game.battleAccounts.get(accId);
  return { type: 'portfolio', portfolio: game.portfolio(p), battlePortfolio: bacc ? game.portfolio(bacc) : null, battle: battleFor(p.id), fundPortfolio: game.clubs.fundPortfolioFor(p.id) };
}

// ------------------------------------------------------------ Netz (Team Netz): Delta-Takt, Hintergrund-Tabs, nur Änderungen
const mkFeed = new MarketFeed();
const netStats = { key: 0, delta: 0, skipped: 0, bookSkipped: 0, lbSkipped: 0, pfSkipped: 0 };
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
function sendMarket(ws, c, net) {
  const useDelta = c.mkv >= MK_PROTO && settings.game.netDelta && !c.needKey && !net.keyAll && !c.hidden && mkFeed.deltaBuf;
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
  const s = JSON.stringify(portfolioMsg(p));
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

/** Takt-Dauern als Prometheus-Histogramm (kumulativ): der Lasttest (scripts/loadtest.mjs) bildet daraus Differenzen */
const SYS_TICK_LE = [10, 25, 50, 100, 250, 500, 1000, 2500];
const sysTick = { le: new Array(SYS_TICK_LE.length).fill(0), sum: 0, max: 0 };
(function loop() {
  const t0 = performance.now();
  try {
    game.tick();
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
        books.set(sym, f.next({ depth: s.book.depth(12), tape: s.tape.slice(0, 25), candle: s.candles[s.candles.length - 1] ?? null, indicative: s.indicative, status: game.ex.status(s) }));
      }
      return books.get(sym);
    };
    const changed = new Set(game.drainChanged());
    const lbStr = game.tickCount % 5 === 0 ? netLeaderboard() : null;
    const net = netTick(mkFeed.seq);
    for (const [ws, c] of clients) {
      const bg = net.skipHidden(c);                        // Tab im Hintergrund: nur selten Marktdaten
      if (!bg) sendMarket(ws, c, net);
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
    lastTickAt = Date.now();
  } catch (e) { metrics.tickErrors++; console.error('[tick]', e); }
  const dt = performance.now() - t0;
  metrics.tickMs = metrics.tickMs * 0.9 + dt * 0.1;
  metrics.ticks++;
  for (let i = 0; i < SYS_TICK_LE.length; i++) if (dt <= SYS_TICK_LE[i]) sysTick.le[i]++;
  sysTick.sum += dt;
  if (metrics.ticks > 3) sysTick.max = Math.max(sysTick.max, dt);   // ohne die ersten Takte (Anlauf)
  const open = ['opening', 'continuous', 'closing'].includes(game.market.phase);
  setTimeout(loop, open ? settings.game.tickMs : settings.game.tickClosedMs);
})();

// ------------------------------------------------------------ Bot-Erkennung
/** E-Mail-Empfänger für Meldungen an die Spielleitung */
const adminMails = () => (settings.smtp.bugTo ? settings.smtp.bugTo.split(/[,;\s]+/).filter(Boolean) : [...game.players.values()].filter((p) => p.isAdmin && p.email).map((p) => p.email));
const guard = new BotGuard({
  cfg: () => settings.game,
  dirty: (p) => game.markDirty(p),
  notifyAdmins: (subject, text) => {
    for (const a of game.players.values()) if (a.isAdmin) game.notify(a.id, { kind: 'admin', title: subject, text: 'Details im Admin-Menü unter „Bot-Erkennung“.' });
    if (mailEnabled()) for (const to of adminMails()) sendMail(to, subject, text, { mail: { kicker: 'Spielleitung · Bot-Erkennung', title: subject, blocks: [{ type: 'note', tone: 'bad', text }], cta: { label: 'Bot-Erkennung öffnen', url: `${String(settings.smtp.baseUrl).replace(/\/$/, '')}/admin.html` }, footer: 'Diese Mail geht an die Spielleitung.' } }).catch(() => {});
  },
  onFlag: (p, e) => {
    store.audit('Bot-Erkennung', 'botFlag', { player: p.name, score: e.score, action: e.action });
    if (e.action === 'pruefen') sendTo(p.id, { type: 'humanCheck', nonce: guard.status(p).check });
  },
});
every(3_600_000, 'bot-erkennung', () => guard.cleanup()).unref();

// ------------------------------------------------------------ Gemeinsame Aktionen (WebSocket & REST)
const need = (p) => { if (!p) throw new Error('Bitte anmelden'); return p; };

/** Prototype-Pollution und tiefe Verschachtelung: Schlüssel wie __proto__/constructor/prototype nirgends zulassen */
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function badKeys(v, depth = 0) {
  if (!v || typeof v !== 'object') return false;
  if (depth > 5) return true;
  for (const k of Object.keys(v)) if (BAD_KEYS.has(k) || badKeys(v[k], depth + 1)) return true;
  return false;
}

/** Ratenbegrenzung je Spieler über alle Verbindungen (WebSocket + REST): Burst 60, danach 20 je Sekunde */
const PLAYER_MAX = 60, PLAYER_RATE = 20;
const playerBuckets = new Map();
function playerAllowed(pid) {
  const now = Date.now();
  const b = playerBuckets.get(pid) ?? { tokens: PLAYER_MAX, last: now };
  b.tokens = Math.min(PLAYER_MAX, b.tokens + ((now - b.last) / 1000) * PLAYER_RATE);
  b.last = now;
  playerBuckets.set(pid, b);
  if (b.tokens < 1) return false;
  b.tokens -= 1;
  return true;
}
every(60_000, 'ratenbegrenzung', () => { const now = Date.now(); for (const [k, b] of playerBuckets) if (now - b.last > 60_000) playerBuckets.delete(k); });

/** Nur lesende Aktionen – alle anderen sind gegen doppelte Zustellung derselben reqId geschützt */
const READ_ONLY = new Set(['portfolio', 'journal', 'company', 'chart', 'curve', 'candles', 'calendar', 'briefing', 'leaderboard', 'regulator',
  'parliament', 'government', 'battles', 'liveBattles', 'quests', 'league', 'inbox', 'profile', 'friends', 'comments', 'clans', 'clan',
  'tournaments', 'me', 'ipoList', 'formerList', 'chronicle', 'agmList', 'predictList', 'plan', 'analyses', 'population', 'todo', 'derivs', 'derivQuote', 'dmList', 'dmThread', 'seasonReview', 'rivalInterviews', 'coach', 'coachResult', 'paper', 'evtView']);
READ_ONLY.add('tradeJournal');   // Trade-Auswertung (tradejournal.js)
READ_ONLY.add('popAskLast');     // letztes Ergebnis von „Frag das Volk“ (popvoice.js)
for (const a of EXP_READ) READ_ONLY.add(a);   // Saisonziele, eigene Leserbriefe (experience.js)
READ_ONLY.add('myTrades');       // eigene Trades im Kurschart (tradeoverlay.js)
READ_ONLY.add('unlView');        // Freischaltungen (unlocks.js)
READ_ONLY.add('net');            // Delta-Takt/Sichtbarkeit (Team Netz)
READ_ONLY.add('portrait');       // Firmenporträt (portrait.js)
/** Während der Wartung (Neuaufsetzen der Börse) erlaubt: nur lesen, dazu An-/Abmelden und Prüfungen der Bot-Erkennung */
const MAINT_OK = new Set(['clientEnv', 'humanCheck', 'read', 'todoHide', 'todoUnhide']);
const maintBlocked = (name) => !!game.maintenance && !READ_ONLY.has(name) && !MAINT_OK.has(name);
const REPLAY_KEEP = 100;
const MAX_CONN_PER_PLAYER = 10;

/**
 * Eine Aktion ausführen – gemeinsamer Weg für WebSocket, REST und MCP (KI-Agenten): Wartungssperre, Bot-Erkennung,
 * Ausführung, „Mein Tag“ auffrischen. via: 'ws' | 'rest' | 'mcp' (MCP: erklärte Automatisierung, siehe botguard.js).
 */
function runAction(p, name, m, { via = 'ws' } = {}) {
  const fn = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : null;
  if (!fn) throw new Error(via === 'ws' ? 'Unbekannter Befehl' : 'Unbekannte Aktion');
  if (maintBlocked(name)) throw new Error(game.maintenance.text);
  if (p) guard.action(p, name, m, { rest: via === 'rest', agent: via === 'mcp' });
  if (p) game.unl.check(p, name, m, { via });   // Stufen: gesperrte Funktion → Fehlermeldung mit Weg zur Freischaltung
  const r = fn(p, m) ?? {};
  if (p && !READ_ONLY.has(name)) game.todo.touch(p.id);
  return r;
}
/** @type {Record<string, (p: any, m: any) => any>} */
const ACTIONS = {
  // Handel
  clientEnv: (p, m) => { game.multi?.noteDevice(need(p), m.dev); return guard.clientEnv(need(p), { wd: m.wd === true }); },
  humanCheck: (p, m) => guard.humanCheck(need(p), { nonce: String(m.nonce ?? ''), ms: Number(m.ms), trusted: m.trusted === true }),
  order: (p, m) => ({ order: game.placeOrder(need(p), { ...m, type: m.orderType ?? m.type }) }),
  cancel: (p, m) => { game.cancelOrder(need(p), m.orderId); return {}; },
  cancelAll: (p, m) => { const acc = game.resolveAccount(need(p), m.account); game.ex.cancelAll(acc.id); return {}; },
  portfolio: (p) => portfolioMsg(need(p)),
  journal: (p) => ({ journal: game.journal(need(p)) }),
  seasonReview: (p, m) => game.seasonReview(need(p), m.season),
  rivalInterviews: (p, m) => ({ interviews: game.stage.interviewList(m.name ? String(m.name).slice(0, 40) : null, 12) }),   // Interviews der Rivalen (stage.js)
  // Börsencoach und Hilfe-Chat (coach.js): sofort Vorlage, Modelltext folgt ggf. als Nachricht „coachAnswer“
  coach: (p) => ({ coach: game.coach.view(need(p)) }),
  coachAsk: (p, m) => { const r = game.coach.ask(need(p), { q: m.q, tip: m.tip }); game.onb.event(p, 'coach'); return r; },
  coachHelp: (p, m) => { const r = game.coach.help(need(p), { q: m.q }); game.onb.event(p, 'coach'); return r; },
  // Geführter Einstieg (onboarding.js) und Auswertung der eigenen Trades (tradejournal.js)
  onbSkip: (p) => ({ onb: game.onb.skip(need(p)) }),
  tradeJournal: (p) => ({ tradeJournal: game.tradeJournal.view(need(p)) }),
  coachResult: (p, m) => ({ answer: game.coach.result(need(p), m.id) }),
  // Markt & Information
  company: (p, m) => { const c = game.company(String(m.symbol), p?.id ?? null); if (p) game.prog.event(p, 'company'); return { company: { ...c, causes: game.causes.view(String(m.symbol)) } }; },
  chart: (p, m) => ({ chart: game.chartRange(String(m.symbol ?? ''), String(m.range ?? '1M')) }),
  curve: () => ({ curve: game.assets.curve() }),
  tender: (p, m) => ({ offer: game.corp.tender(need(p), String(m.symbol), m.qty) }),
  squeezeOut: (p, m) => ({ squeeze: game.holdings.squeezeOut(need(p), String(m.symbol), { ack: m.ack === true }) }),   // Squeeze-out als Hauptaktionär (holdings.js)
  candles: (p, m) => { const s = game.stocks.get(String(m.symbol)); if (!s) throw new Error('Unbekannt'); return { candles: s.candles }; },
  calendar: (p) => ({ calendar: game.calendar(p ?? null) }),
  indexDetail: (p, m) => ({ index: game.indices.detail(String(m.id ?? 'WIBO10')) }),
  formerList: () => ({ former: game.formerCompanies() }),
  // Börsenzeitung (press.js): neueste Ausgabe samt Archivliste bzw. eine Ausgabe aus dem Archiv
  paper: (p, m) => { const r = { paper: m?.id ? game.press.issue(String(m.id)) : game.press.view() }; if (p && r.paper?.issue) { game.onb.event(p, 'paper'); if (r.paper.issue.id === game.press.issues[0]?.id && p.paperSeen !== r.paper.issue.id) { p.paperSeen = r.paper.issue.id; game.markDirty?.(p); } } return r; },
  chronicle: (p, m) => ({ chronicle: game.chronicle.view(String(m.symbol ?? ''), Math.min(200, Math.max(1, Number(m.limit) || 60))) }),
  dayDates: () => ({ days: game.dayDates() }),
  // Hebelprodukte (Optionsscheine, Turbos) – Handel nur mit dem Emittenten
  derivs: (p, m) => ({ derivs: game.derivs.list(String(m.symbol ?? ''), p ?? null) }),
  derivQuote: (p, m) => ({ deriv: game.derivs.detail(m.id, p ?? null) }),
  derivOrder: (p, m) => ({ order: game.placeDeriv(need(p), { id: m.id, side: m.side, qty: m.qty, account: m.account, limit: m.limit, ack: m.ack === true, clientId: m.clientId }) }),
  briefing: (p) => ({ briefing: game.briefing(p) }),
  leaderboard: () => ({ leaderboard: game.prog.leaderboard() }),
  ipoList: (p) => ({ ipo: game.ipo.view(p) }),
  agmList: (p) => ({ agm: game.agm.view(p) }),
  predictList: (p) => ({ predict: game.predict.view(p) }),
  plan: (p) => ({ plan: game.after.plan(need(p)) }),
  watch: (p, m) => game.after.toggleWatch(need(p), String(m.symbol ?? '')),
  alertAdd: (p, m) => game.after.addAlert(need(p), { symbol: m.symbol, price: m.price, note: m.note, mode: m.mode, pct: m.pct, dir: m.dir }),
  alertEdit: (p, m) => game.after.editAlert(need(p), { id: m.id, price: m.price, note: m.note, pct: m.pct, dir: m.dir }),
  myTrades: (p, m) => ({ trades: myTrades(game, need(p), m.symbol) }),   // eigene Käufe/Verkäufe eines Werts für den Kurschart (tradeoverlay.js)
  alertDel: (p, m) => game.after.delAlert(need(p), m.id),
  population: () => ({ population: game.pop.view() }),
  analyses: (p, m) => ({ analyses: game.analyses.view(m.symbol ? String(m.symbol) : null, p) }),
  portrait: (p, m) => ({ portrait: game.portrait.view(String(m.symbol ?? '')) }),   // Firmenporträt (portrait.js), nur lesen
  analysisPost: (p, m) => ({ analysis: game.analyses.post(need(p), { symbol: String(m.symbol ?? ''), dir: m.dir, target: m.target, text: m.text }) }),
  analysisLike: (p, m) => ({ analysis: game.analyses.like(need(p), m.id) }),
  predictTip: (p, m) => ({ question: game.predict.tip(need(p), m.id, String(m.choice ?? '')) }),
  agmVote: (p, m) => ({ agm: game.agm.vote(need(p), m.id, m.choices) }),
  ipoSubscribe: (p, m) => { const pl = need(p); return { ipo: game.ipo.subscribe(pl, m.id, m.qty) }; },
  regulator: () => ({ cases: game.cases.slice(0, 50).map(({ owner, ...c }) => c), violations: VIOLATIONS }),
  // Politik
  parliament: (p) => ({ parliament: game.pol.view(p?.id) }),
  vote: (p, m) => ({ parliament: game.pol.vote(need(p), m.billId, !!m.yes) }),
  propose: (p, m) => ({ parliament: game.pol.propose(need(p), { template: m.template, sector: m.sector }) }),
  popAsk: (p, m) => game.pop.askPeople(need(p), { template: String(m.template ?? ''), sector: String(m.sector ?? '') }),   // Frag das Volk (popvoice.js): kostet Spielgeld
  popAskLast: (p) => ({ popAsk: game.pop.voice.lastAsk(need(p)) }),
  cosign: (p, m) => ({ parliament: game.pol.cosign(need(p), String(m.id)) }),
  withdrawBill: (p, m) => ({ parliament: game.pol.withdraw(need(p), String(m.id)) }),
  // Regierung, Parteien, Wahlen, Lobby
  government: (p) => ({ government: game.gov.view(p) }),
  partyFound: (p, m) => ({ government: game.gov.found(need(p), { name: m.name, short: m.short, pos: m.pos }) }),
  partyJoin: (p, m) => ({ government: game.gov.join(need(p), String(m.partyId)) }),
  partyLeave: (p) => ({ government: game.gov.leave(need(p)) }),
  electionVote: (p, m) => ({ government: game.gov.vote(need(p), String(m.partyId)) }),
  noConfidenceVote: (p, m) => ({ government: game.gov.voteNoConfidence(need(p), !!m.yes) }),
  lobby: (p, m) => game.gov.lobbyDonate(need(p), { partyId: String(m.partyId), amount: m.amount, sector: m.sector, direction: m.direction }),
  // Battles
  battles: (p) => ({ battles: game.bat.mine(need(p).id) }),
  challenge: (p, m) => ({ invite: game.bat.challenge(need(p), m.opponent, m.durationMin, m.mode) }),
  respond: (p, m) => { game.bat.respond(need(p), m.inviteId, !!m.accept); return { battles: game.bat.mine(p.id) }; },
  rematch: (p, m) => { game.bat.rematch(need(p), m.battleId); return { battles: game.bat.mine(p.id) }; },
  queue: (p, m) => { game.bat.queueJoin(need(p), m.mode, m.durationMin, !!m.bot); return { battles: game.bat.mine(p.id) }; },
  queueLeave: (p) => { game.bat.queueLeave(need(p)); return { battles: game.bat.mine(p.id) }; },
  liveBattles: () => ({ live: game.bat.live() }),
  // Fortschritt
  quests: (p) => ({ quests: game.prog.quests(need(p)) }),
  league: (p) => ({ league: game.prog.league(need(p)) }),
  // Soziales
  inbox: (p) => ({ inbox: game.social.inbox(need(p)) }),
  read: (p, m) => ({ inbox: game.social.markRead(need(p), m.ids ?? 'all') }),
  dmList: (p) => ({ dms: game.msgs.summary(need(p)) }),
  dmThread: (p, m) => ({ thread: game.msgs.thread(need(p), m.with) }),
  dmSend: (p, m) => ({ ...game.msgs.send(need(p), { to: m.to, text: m.text }), dms: game.msgs.summary(need(p)) }),
  dmAct: (p, m) => ({ dms: game.msgs.act(need(p), m.with, m.op) }),
  dmBlock: (p, m) => ({ dms: game.msgs.block(need(p), m.with) }),
  dmUnblock: (p, m) => ({ dms: game.msgs.unblock(need(p), m.with) }),
  dmPolicy: (p, m) => ({ dms: game.msgs.setPolicy(need(p), m.policy) }),
  dmReport: (p, m) => game.msgs.report(need(p), m.id, m.reason),
  inboxAct: (p, m) => { const r = game.social.inboxAct(need(p), m.ids, m.op); return { inbox: { items: r.items, unread: r.unread }, n: r.n }; },
  profile: (p, m) => ({ profile: game.social.publicProfile(m.name, p) }),
  friends: (p) => ({ friends: game.social.friends(need(p)) }),
  follow: (p, m) => ({ friends: game.social.follow(need(p), m.name) }),
  unfollow: (p, m) => ({ friends: game.social.unfollow(need(p), m.name) }),
  comments: (p, m) => ({ comments: game.social.comments(m.target, p) }),
  comment: (p, m) => ({ comment: game.social.postComment(need(p), m.target, m.text) }),
  me: (p) => ({ profile: game.profile(need(p)) }),
  claimAdmin: (p, m) => ({ profile: game.claimAdmin(need(p), m.code) }),
  // Mein Tag
  todo: (p) => ({ todo: game.todo.view(need(p)) }),
  todoHide: (p, m) => ({ todo: game.todo.hide(need(p), m.id) }),
  todoUnhide: (p) => ({ todo: game.todo.unhide(need(p)) }),
  todoClaim: (p, m) => { const { claimed, ...todo } = game.todo.claim(need(p), m.id); return { todo, claimed }; },
  // Clans & Fonds, Turniere
  ...clubActions(game, need),
  ...tournamentActions(game, need),
  ...evtActions(game),   // Sonderereignisse (specialevents.js)
  ...expActions(game, need),   // Rückkehr-Zusammenfassung, Leserbriefe, Saisonziele (experience.js)
  ...unlActions(game, need),   // Freischaltungen (unlocks.js)
};

// ------------------------------------------------------------ HTTP
const app = express();
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? true : process.env.TRUST_PROXY);
app.disable('x-powered-by');
app.use((req, res, next) => {
  metrics.httpRequests++;
  res.set({
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' ws: wss: http://127.0.0.1:* http://localhost:*; frame-ancestors 'none'; base-uri 'self'",
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
  });
  next();
});
const jsonSmall = express.json({ limit: '64kb' });
const jsonBug = express.json({ limit: '4mb' });   // Fehlerberichte mit Screenshot
app.use((req, res, next) => (req.path === '/api/bugreport' && req.method === 'POST' ? jsonBug : jsonSmall)(req, res, next));
app.use('/api', (req, res, next) => (badKeys(req.body) ? res.status(400).json({ error: 'Ungültige Anfrage' }) : next()));
// Kein langes Zwischenspeichern: nach einem Update sollen alle Clients sofort die neuen Dateien bekommen (ETag spart die Übertragung)
app.use(staticZip(PUBLIC));   // Brotli/gzip, einmal gepackt und zwischengespeichert (Team Netz, staticzip.js)
app.use(express.static(PUBLIC, { maxAge: 0, setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));

// Ratenbegrenzung je IP (Fenster) – Maps werden regelmäßig aufgeräumt
const limiters = [];
function rateLimit(max, windowMs, msg = 'Zu viele Anfragen, bitte warten') {
  const hits = new Map();
  limiters.push({ hits, windowMs });
  return (req, res, next) => {
    const now = Date.now();
    const h = (hits.get(req.ip) ?? []).filter((t) => now - t < windowMs);
    hits.set(req.ip, h);
    if (h.length >= max) return res.status(429).json({ error: msg });   // abgewiesene Anfragen nicht mitzählen: Liste bleibt ≤ max
    h.push(now);
    next();
  };
}
every(60_000, 'ratenbegrenzung', () => {
  const now = Date.now();
  for (const { hits, windowMs } of limiters) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
});
const authLimit = rateLimit(20, 60_000, 'Zu viele Versuche, bitte warten');
const registerLimit = rateLimit(5, 3_600_000, 'Zu viele Registrierungen von diesem Anschluss – bitte später erneut versuchen');
const apiLimit = rateLimit(240, 60_000);

const tokenOf = (req) => req.get('authorization')?.replace(/^Bearer /, '') ?? '';
const optAuth = (req, res, next) => { const p = game.byToken(tokenOf(req)); if (p) { req.player = p; p.lastSeen = Date.now(); } next(); };
const auth = (req, res, next) => optAuth(req, res, () => (req.player ? next() : res.status(401).json({ error: 'Nicht angemeldet' })));
const admin = (req, res, next) => auth(req, res, () => (req.player.isAdmin ? next() : res.status(403).json({ error: 'Nur für Admins' })));
/**
 * Fehlermeldung für Spieler: Spielregeln (einfacher Error) im Wortlaut; Programmfehler (TypeError u. a.), Datenbank- und
 * Systemfehler nie im Wortlaut (keine Interna, Pfade oder SQL) – die landen im Server-Protokoll.
 */
function publicError(e) {
  const internal = !(e instanceof Error) || [TypeError, RangeError, ReferenceError, SyntaxError, EvalError, URIError].some((C) => e instanceof C)
    || /^ERR_/.test(String(e.code ?? '')) || e.syscall !== undefined;
  if (!internal) return e.message;
  console.error('[fehler]', e);
  return 'Interner Fehler – bitte später erneut versuchen';
}
const wrap = (fn) => async (req, res) => {
  try { res.json((await fn(req)) ?? { ok: true }); } catch (e) { res.status(400).json({ error: publicError(e) }); }
};

app.get('/api/health', (req, res) => {
  const stale = Date.now() - lastTickAt > Math.max(30_000, settings.game.tickClosedMs * 3);
  res.status(stale ? 503 : 200).json({
    ok: !stale, lastTickAt, players: game.players.size, online: clients.size, day: game.day, season: game.season.n,
    phase: game.market.phase, timeMode: settings.game.timeMode, uptimeSec: Math.round(process.uptime()),
    // Neuaufsetzen läuft (Simulation, Vorschau oder Übernahme): das automatische Update wartet, damit nichts abbricht
    busy: ['running', 'ready', 'applying'].includes(prehistory?.state) ? 'neuaufsetzen' : null,
  });
});

/** Histogramm der Takt-Dauer, längster Takt seit dem Start (ohne die ersten Takte) und Soll-Takt */
function sysTickLines() {
  return ['# TYPE wibosim_tick_duration_ms histogram',
    ...SYS_TICK_LE.map((le, i) => `wibosim_tick_duration_ms_bucket{le="${le}"} ${sysTick.le[i]}`),
    `wibosim_tick_duration_ms_bucket{le="+Inf"} ${metrics.ticks}`, `wibosim_tick_duration_ms_sum ${sysTick.sum.toFixed(1)}`, `wibosim_tick_duration_ms_count ${metrics.ticks}`,
    '# TYPE wibosim_tick_ms_max gauge', `wibosim_tick_ms_max ${sysTick.max.toFixed(2)}`,
    '# TYPE wibosim_tick_target_ms gauge', `wibosim_tick_target_ms ${settings.game.tickMs}`,
    // Delta-Takt (Team Netz): gesendete Schlüsselbilder/Deltas, ausgelassene Takte (Hintergrund), Größen des letzten Takts
    '# TYPE wibosim_net_sent_total counter', ...['key', 'delta', 'skipped', 'bookSkipped', 'lbSkipped', 'pfSkipped'].map((k) => `wibosim_net_sent_total{kind="${k}"} ${netStats[k]}`),
    '# TYPE wibosim_net_frame_bytes gauge', `wibosim_net_frame_bytes{kind="key"} ${mkFeed.stats.keyBytes}`, `wibosim_net_frame_bytes{kind="delta"} ${mkFeed.stats.deltaBytes}`];
}
app.get('/metrics', (req, res) => {
  const mem = process.memoryUsage();
  const lines = [
    '# TYPE wibosim_players gauge', `wibosim_players ${game.players.size - game.rivals.all().length}`,
    '# TYPE wibosim_rivals gauge', `wibosim_rivals ${game.rivals.active().length}`,
    '# TYPE wibosim_online gauge', `wibosim_online ${clients.size}`,
    '# TYPE wibosim_tick_ms gauge', `wibosim_tick_ms ${metrics.tickMs.toFixed(2)}`,
    '# TYPE wibosim_ticks_total counter', `wibosim_ticks_total ${metrics.ticks}`,
    ...sysTickLines(),
    '# TYPE wibosim_tick_errors_total counter', `wibosim_tick_errors_total ${metrics.tickErrors}`,
    '# TYPE wibosim_ws_messages_total counter', `wibosim_ws_messages_total ${metrics.wsMessages}`,
    '# TYPE wibosim_ws_rejected_total counter', `wibosim_ws_rejected_total ${metrics.wsRejected}`,
    '# TYPE wibosim_http_requests_total counter', `wibosim_http_requests_total ${metrics.httpRequests}`,
    '# TYPE wibosim_rss_bytes gauge', `wibosim_rss_bytes ${mem.rss}`,
    '# TYPE wibosim_heap_used_bytes gauge', `wibosim_heap_used_bytes ${mem.heapUsed}`,
    '# TYPE wibosim_heap_limit_bytes gauge', `wibosim_heap_limit_bytes ${heapLimit}`,
    '# TYPE wibosim_day gauge', `wibosim_day ${game.day}`,
    '# TYPE wibosim_index gauge', `wibosim_index ${game.index().value.toFixed(2)}`,
  ];
  res.type('text/plain; version=0.0.4').send(`${lines.join('\n')}\n`);
});

app.post('/api/register', authLimit, registerLimit, wrap(async (req) => {
  const { player, token, invite } = await game.register(req.body ?? {}, req.ip);
  return { token, profile: game.profile(player), invite: invite ?? null };
}));
app.post('/api/login', authLimit, wrap(async (req) => {
  const { player, token } = await game.login(req.body?.name, req.body?.password, req.ip);
  return { token, profile: game.profile(player) };
}));
app.post('/api/logout', wrap((req) => { game.logout(tokenOf(req)); }));
app.put('/api/me', auth, wrap(async (req) => {
  const r = await game.updateProfile(req.player, req.body ?? {});
  if (r.token) {
    // Passwort geändert: Verbindungen dieser Sitzung (alle Tabs dieses Browsers) gehen mit dem neuen Token weiter,
    // alle übrigen Verbindungen des Spielers (andere Geräte) werden sofort getrennt
    const was = tokenHash(tokenOf(req)), now = tokenHash(r.token);
    for (const c of clients.values()) if (c.playerId === req.player.id && c.tok === was) c.tok = now;
    dropEndedSessions();
  }
  return r;
}));
app.get('/api/version', (req, res) => res.json({ ...VERSION, label: versionLabel() }));
app.get('/api/changelog', (req, res) => res.json({ version: VERSION, changelog: CHANGELOG }));
app.get('/api/info', wrap(() => ({
  version: { ...VERSION, label: versionLabel() }, rivals: game.rivals.names(),
  sectors: SECTORS, achievements: ACHIEVEMENTS, battleModes: BATTLE_MODES, timeModes: TIME_MODES, violations: VIOLATIONS,
  motd: settings.game.motd, startCash: settings.game.startCash, mailEnabled: mailEnabled(),
  invites: { enabled: settings.game.invitesEnabled, inviteOnly: settings.game.inviteOnly, registrationOpen: settings.game.registrationOpen, setupOpen: !!game.setupCode },
  fees: { taker: settings.game.feeRate, maker: settings.game.makerFeeRate, fixed: settings.game.fixedFee },
  assetClasses: ASSET_CLASSES, scenarios: scenarioList(), ministries: MINISTRIES,
  segments: SEGMENTS, indexDefs: INDEX_DEFS.map(({ id, name, desc }) => ({ id, name, desc })),
  billTemplates: Object.fromEntries(Object.entries(BILL_TEMPLATES).map(([k, v]) => [k, { label: v.label, title: v.title, axis: v.axis, eff: v.eff, cost: v.cost, legal: v.legal }])), sectorPhrase: SECTOR_PHRASE,
})));
app.get('/api/market', wrap(() => game.marketView()));
app.get('/api/energy', wrap(() => game.energy.publicView()));
app.get('/api/index/:id', wrap((req) => game.indices.detail(String(req.params.id))));
app.get('/api/news', wrap(() => game.news));
app.get('/api/events', wrap(() => game.events.slice(0, 100)));
app.get('/api/players/online', wrap(() => [...new Set([...clients.values()].map((c) => c.playerId).filter(Boolean))].map((id) => game.players.get(id)?.name).filter(Boolean)));

// generischer Aufruf aller Aktionen per REST (z. B. für Skripte/Tests): POST /api/action/:name
app.post('/api/action/:name', apiLimit, optAuth, wrap((req) => {
  if (!Object.hasOwn(ACTIONS, req.params.name)) throw new Error('Unbekannte Aktion');
  if (maintBlocked(req.params.name)) throw new Error(game.maintenance.text);
  if (req.player && !playerAllowed(req.player.id)) throw new Error('Zu viele Anfragen – bitte langsamer');
  return runAction(req.player ?? null, req.params.name, req.body ?? {}, { via: 'rest' });
}));

// ------------------------------------------------------------ KI-Agenten (MCP): Schlüssel im Profil, Endpunkt /mcp
const keyView = (p) => ({
  enabled: !!settings.game.mcpEnabled, trade: !!settings.game.mcpTrade, max: MAX_KEYS, scopes: SCOPES,
  limits: { callsPerMin: settings.game.mcpRateLimit, ordersPerMin: settings.game.mcpOrderLimit },
  keys: keys.active(p.id).map((k) => keys.view(k)),
});
app.get('/api/keys', apiLimit, auth, wrap((req) => keyView(req.player)));
app.post('/api/keys', authLimit, auth, wrap((req) => {
  if (!settings.game.mcpEnabled) throw new Error('Die MCP-Schnittstelle ist auf diesem Server abgeschaltet');
  const scope = String(req.body?.scope ?? '');
  if (scope === 'trade' && !settings.game.mcpTrade) throw new Error('Handeln über MCP ist abgeschaltet – derzeit nur Schlüssel „Nur lesen“ möglich');
  const { key, view } = keys.create(req.player, { name: req.body?.name, scope });
  store.audit(req.player.name, 'mcpKeyCreate', { id: view.id, name: view.name, scope: view.scope });
  return { key, created: view, ...keyView(req.player) };
}));
app.delete('/api/keys/:id', apiLimit, auth, wrap((req) => {
  const v = keys.revoke(req.player.id, req.params.id);
  mcp.endKey(v.id);
  store.audit(req.player.name, 'mcpKeyRevoke', { id: v.id, name: v.name, scope: v.scope });
  return keyView(req.player);
}));
app.get('/api/admin/keys', admin, wrap(() => ({
  enabled: !!settings.game.mcpEnabled, trade: !!settings.game.mcpTrade, rateLimit: settings.game.mcpRateLimit, orderLimit: settings.game.mcpOrderLimit,
  origins: settings.game.mcpOrigins ?? [],
  list: keys.adminList(game.players).map((k) => ({ ...k, sessions: mcp.sessionCount(k.id), agent: game.agentOf(k.playerId) || game.players.get(k.playerId)?.mcpSeason === game.season.n })),
})));
app.post('/api/admin/keys/:id/revoke', admin, wrap((req) => {
  const v = keys.revoke(null, req.params.id);
  const owner = keys.byId.get(v.id)?.player;
  mcp.endKey(v.id);
  store.audit(req.player.name, 'mcpKeyRevoke', { id: v.id, name: v.name, scope: v.scope, player: game.players.get(owner)?.name ?? owner, byAdmin: true });
  if (owner) game.notify(owner, { kind: 'admin', title: 'Zugangsschlüssel widerrufen', text: `Die Spielleitung hat deinen MCP-Schlüssel „${v.name}“ widerrufen.` });
  return { ok: true };
}));
const mcp = new McpServer({
  game, keys, cfg: () => settings.game, version: VERSION.version, badKeys,
  run: (p, name, m) => runAction(p, name, m, { via: 'mcp' }),
  allowed: (pid) => playerAllowed(pid),
  audit: (actor, action, detail) => store.audit(actor, action, detail),
});
const mcpIpLimit = rateLimit(600, 60_000, 'Zu viele Anfragen von diesem Anschluss');
app.all('/mcp', mcpIpLimit, (req, res) => mcp.handle(req, res));
setInterval(() => { try { keys.flush(); } catch (e) { console.error('[mcp] Schlüssel speichern', e.message); } mcp.cleanup(); }, 30_000).unref();

// Freunde einladen (Link /e/CODE, Prüfung für die Willkommenskarte, eigene Einladungen, Einladung per E-Mail, Abmeldung)
// nur für die Anzeige im eigenen Client (Mails nutzen ausschließlich die eingestellte Adresse des Spiels, siehe invites.mailBase)
const originOf = (req) => {
  const own = `${req.protocol}://${req.get('host')}`;
  const o = req.get('origin');
  if (!o) return own;
  try { return ALLOWED_ORIGINS.includes(o) || new URL(o).host === req.get('host') ? o : own; } catch { return own; }
};
const inviteCheckLimit = rateLimit(30, 60_000, 'Zu viele Prüfungen – bitte kurz warten');
const inviteMailLimit = rateLimit(20, 3_600_000, 'Zu viele Einladungen von diesem Anschluss – bitte später erneut versuchen');
// Teilbare Adresse eines Firmenporträts: /firma/NVLT → /#firma/NVLT (portrait.js im Client)
app.get('/firma/:sym', (req, res) => res.redirect(302, `/#firma/${encodeURIComponent(String(req.params.sym).toUpperCase().replace(/[^A-Z0-9.-]/g, '').slice(0, 16))}`));
app.get('/e/:code', (req, res) => res.redirect(302, `/?einladung=${encodeURIComponent(String(req.params.code).slice(0, 40))}`));
app.get('/api/invite/:code', inviteCheckLimit, wrap((req) => game.invites.publicCheck(req.params.code)));
app.get('/api/invites', apiLimit, auth, wrap((req) => game.invites.mine(req.player, originOf(req))));
app.post('/api/invites/mail', inviteMailLimit, auth, wrap(async (req) => {
  if (!playerAllowed(req.player.id)) throw new Error('Zu viele Anfragen – bitte langsamer');
  const r = await game.invites.sendInvite(req.player, { to: req.body?.to, message: req.body?.message }, originOf(req));
  game.flush(true);
  return r;
}));
const optoutPage = (title, body, form = '') => `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} – WiBoSim</title><link rel="stylesheet" href="/style.css"></head>
<body class="plain-page"><main class="card" style="max-width:520px;margin:12vh auto;padding:24px"><h1 style="margin-top:0">${title}</h1><p>${body}</p>${form}<p class="muted small">WiBoSim ist ein Börsenspiel mit Spielgeld – alle Unternehmen und Institutionen sind erfunden.</p></main></body></html>`;
const optoutToken = (req) => String(req.query.t ?? req.body?.t ?? '').slice(0, 200);
app.get('/einladung/abmelden', inviteCheckLimit, (req, res) => {
  const t = optoutToken(req);
  if (!game.invites.verifyOptout(t)) return res.status(400).type('html').send(optoutPage('Link ungültig', 'Dieser Abmeldelink ist unvollständig oder ungültig. Bitte den Link aus der Mail vollständig kopieren.'));
  res.type('html').send(optoutPage('Keine Einladungen mehr?', 'Mit einem Klick bekommt diese Adresse nie wieder eine Einladung zu WiBoSim – egal von wem.',
    `<form method="post" action="/einladung/abmelden?t=${encodeURIComponent(t)}"><button type="submit" class="btn">Keine Einladungen mehr an diese Adresse</button></form>`));
});
app.post('/einladung/abmelden', inviteCheckLimit, express.urlencoded({ extended: false, limit: '2kb' }), (req, res) => {
  if (!game.invites.optout(optoutToken(req))) return res.status(400).type('html').send(optoutPage('Link ungültig', 'Dieser Abmeldelink ist ungültig.'));
  store.audit('Einladungen', 'inviteOptout', {});
  res.type('html').send(optoutPage('Abgemeldet', 'Erledigt: An diese Adresse werden keine Einladungen mehr verschickt. Die Adresse selbst wird dabei nicht gespeichert, nur ein nicht umkehrbarer Prüfwert.'));
});

// Admin
app.get('/api/admin/invites', admin, wrap(() => ({ stats: game.invites.stats(), codes: game.invites.codes() })));
app.post('/api/admin/invites', admin, wrap((req) => {
  const op = String(req.body?.op ?? '');
  if (op === 'create') game.invites.createCode(req.player, { uses: req.body?.uses, note: req.body?.note });
  else if (op === 'revoke') game.invites.revokeCode(req.player, String(req.body?.code ?? ''));
  else throw new Error('Unbekannte Aktion');
  return { stats: game.invites.stats(), codes: game.invites.codes() };
}));
app.get('/api/admin/overview', admin, wrap(() => ({
  players: game.adminPlayers(), online: clients.size, season: game.season, day: game.day, phase: game.phaseView(),
  macro: game.econ.publicMacro(), cases: game.cases.slice(0, 100), symbols: game.listed().map((s) => s.symbol), delisted: game.delist.view().history, splits: game.splits.adminView(),
  stockSymbols: [...game.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted).map((s) => s.symbol), scenarios: scenarioList(),
  scenario: game.season.scenario, government: game.gov.view(), corporate: { offers: game.corp.offers.map((o) => game.corp.offerView(o)), trials: game.corp.trials },
  corpActions: { spinoff: game.spinoff.adminView(), merger: game.merger.adminView() },
  mailEnabled: mailEnabled(), sectors: Object.fromEntries(Object.entries(SECTORS).map(([k, v]) => [k, v.name])),
  uptime: process.uptime(), memoryMb: Math.round(process.memoryUsage().rss / 1e6), backups: store.backups(), backupList: store.backupList(),
  comments: store.recentComments(50), tickMs: metrics.tickMs, newsAnalysis: newsAnalysisStatus(),
  version: { ...VERSION, label: versionLabel() }, update: updateCheck.state, rivals: game.rivals.view(),
  invites: game.invites.stats(), dayDates: game.dayDates(), sysWarnings: backupSync.warnings(),
  stories: game.story.adminView(),   // Firmengeschichten (story.js): Liste für „Geschichte neu schreiben“
})));
app.post('/api/admin/updatecheck', admin, wrap(() => updateCheck.check()));
// Probeauswertung einer Schlagzeile (Regelwerk und – falls eingerichtet – Sprachmodell) zum Vergleich
app.post('/api/admin/newstest', admin, wrap(async (req) => {
  const title = String(req.body?.title ?? '').trim().slice(0, 300);
  if (!title) throw new Error('Schlagzeile fehlt');
  const desc = String(req.body?.desc ?? '').slice(0, 800);
  const a = llm ?? makeLlm();
  const t0 = Date.now();
  const model = a ? await a.analyze(title, desc) : null;
  return { rules: analyzeNews(title, desc), llm: model, llmMs: a ? Date.now() - t0 : null, llmError: a && !model ? a.stats.lastError : null, status: newsAnalysisStatus() };
}));
// Modelle des Sprachmodell-Servers zur Auswahl im Admin-Menü; Endpunkt/Schlüssel aus dem Formular (noch ungespeichert) oder gespeichert
app.get('/api/admin/llm/status', admin, wrap(async () => game.llm.status()));
app.post('/api/admin/llm/reset', admin, wrap(async (req) => { game.llm.resetBreaker(); store.audit(req.player.name, 'llmReset', {}); return game.llm.status(); }));
app.post('/api/admin/llm/models', admin, wrap(async (req) => {
  const n = settings.news;
  const url = String(req.body?.url ?? '').trim() || n.llmUrl;
  const key = String(req.body?.key ?? '');
  return listModels({ url, apiKey: key && !/^•+$/.test(key) ? key : n.llmKey, timeoutMs: 8000 });
}));
// Feeds prüfen: jeden Feed einmal abrufen und mit dem Regelwerk auswerten – ohne Kursimpulse (nur Anzeige im Admin-Menü).
// Eine Prüfung zur Zeit; Ergebnisse der letzten 2 Minuten werden wiederverwendet (news.js → checkFeeds).
let feedCheckRunning = false;
app.post('/api/admin/feedcheck', admin, wrap(async (req) => {
  const urls = [...new Set([].concat(req.body?.urls ?? []).map((u) => String(u).trim().slice(0, 500)))].filter(httpUrl).slice(0, 60);
  if (!urls.length) throw new Error('Keine gültigen Feed-Adressen');
  if (feedCheckRunning) throw new Error('Eine Prüfung läuft bereits – bitte kurz warten');
  feedCheckRunning = true;
  try { return await checkFeeds(urls); } finally { feedCheckRunning = false; }
}));
// Energiedaten: Status je Quelle, Kennzahlen und Wirkung; „Jetzt abrufen“ (höchstens einmal je Minute)
// Logo-Pool der Börsenneulinge: Übersicht (Umweisen läuft als Admin-Aktion „mark“ mit Audit-Eintrag)
app.get('/api/admin/marks', admin, wrap(() => game.marks.view()));
app.get('/api/admin/evt', admin, wrap(() => game.evt.adminView()));   // Sonderereignisse: Plan, Wochenend-Turnier, Finalwoche
expAdminRoutes(app, { admin, wrap, game, audit: (who, what, d) => store.audit(who, what, d) });   // Leserbriefe (letters.js)
app.get('/api/admin/energy', admin, wrap(() => ({ energy: game.energy.adminView(), feed: energyFeed.statusView() })));
let energyManualAt = 0;
app.post('/api/admin/energy/fetch', admin, wrap(async (req) => {
  if (!settings.energy.enabled) throw new Error('Energiedaten sind abgeschaltet (Einstellungen → Energiedaten)');
  if (Date.now() - energyManualAt < 60_000 && !energyFeed.pending) throw new Error('Bitte eine Minute bis zum nächsten Abruf warten');
  energyManualAt = Date.now();
  store.audit(req.player.name, 'energyFetch', {});
  await energyFeed.poll();
  game.flush(true);
  return { energy: game.energy.adminView(), feed: energyFeed.statusView() };
}));
// Gemeldete Nachrichten zwischen Spielern: prüfen und entscheiden
app.get('/api/admin/dmreports', admin, wrap((req) => ({ list: game.msgs.adminReports(req.query.done !== '1') })));
app.post('/api/admin/dmreports/:id', admin, wrap((req) => {
  const action = String(req.body?.action ?? '');
  const r = game.msgs.adminResolve(req.params.id, action);
  store.audit(req.player.name, 'dmReport', { id: Number(req.params.id), action });
  return r;
}));
app.get('/api/admin/settings', admin, wrap(() => ({ ...publicSettings(), feedLive: feed?.statusView() ?? null })));
app.put('/api/admin/settings', admin, wrap((req) => {
  const r = updateSettings(req.body ?? {});
  store.audit(req.player.name, 'settings', { changed: r.changed });
  if (r.changed.some((k) => k.startsWith('news.'))) startNews();
  if (r.changed.some((k) => k.startsWith('energy.'))) energyFeed.restart();
  return { ...publicSettings(), feedLive: feed?.statusView() ?? null, changed: r.changed };
}));
app.get('/api/admin/audit', admin, wrap(() => store.auditLog(300)));
app.post('/api/admin/action', admin, wrap((req) => {
  const detail = game.adminAction(req.player, String(req.body?.action ?? ''), req.body ?? {});
  game.flush(true);
  return { ok: true, detail };
}));
// Börse neu aufsetzen (mit Vorgeschichte): Status/Fortschritt (Polling), Start/Neu würfeln, Verwerfen, Übernehmen
app.get('/api/admin/prehistory', admin, wrap(() => prehistory.view()));
app.post('/api/admin/prehistory', admin, wrap((req) => {
  const op = String(req.body?.op ?? '');
  const confirm = String(req.body?.confirm ?? '');
  if (op === 'start') return prehistory.start(req.player, { confirm, mood: String(req.body?.mood ?? '') });
  if (op === 'discard') return prehistory.discard(req.player);
  if (op === 'apply') { const detail = prehistory.apply(req.player, { confirm }); return { ...prehistory.view(), applied: detail }; }
  throw new Error('Unbekannte Aktion');
}));
// Sicherungen: herunterladen und wiederherstellen
app.get('/api/admin/backups', admin, wrap(() => store.backupList()));
// Datenpflege: Größe, größte Tabellen, letzter Lauf; „Wartung jetzt“ (mit Audit-Eintrag)
app.get('/api/admin/upkeep', admin, wrap(() => upkeep.view()));
app.post('/api/admin/upkeep/run', admin, wrap((req) => {
  const r = upkeep.run({ by: req.player.name, force: true });
  return { run: r, view: upkeep.view() };
}));
// Sicherung außer Haus: Status, jetzt kopieren, Kopien gegen ihre Prüfsummen prüfen
app.get('/api/admin/backupsync', admin, wrap(() => backupSync.view()));
app.post('/api/admin/backupsync/run', admin, wrap(async (req) => ({ run: await backupSync.run({ by: req.player.name }), view: backupSync.view() })));
app.post('/api/admin/backupsync/verify', admin, wrap(async () => ({ verify: await backupSync.verify(), view: backupSync.view() })));
// Team Wache (syswatch.js): Wiederherstellungsprobe, Ausfall-Meldungen, Mehrfachkonten, /healthz
const watch = mountWatch({
  app, admin, wrap, game, store, backupSync, settings, dataDir: DATA_DIR, sendTo, sendMail, mailEnabled, adminMails,
  tick: () => ({ lastTickAt, tickMs: metrics.tickMs, tickErrors: metrics.tickErrors }), staleAfterMs: () => Math.max(30_000, settings.game.tickClosedMs * 3),
});
// Team Betrieb 2 (updgate.js, whatsnew.js): Update-Fenster für scripts/auto-update.sh, „Was ist neu“ gebündelt
const upd = new UpdGate({
  store, cfg: () => settings.upkeep, tz: () => settings.game.timezone, broadcast, flush: () => game.flush(true),
  quiet: () => game.market.phase === 'closed' && !game.market.after && !game.bat.list.some((b) => b.status === 'running'),
  online: () => new Set([...clients.values()].map((c) => c.playerId).filter(Boolean)).size,
  busy: () => (['running', 'ready', 'applying'].includes(prehistory.state) ? 'Börse wird neu aufgesetzt' : null),
  alert: (m) => { watch.alerts.notify({ kind: 'alarm', key: 'update', title: m.title, text: m.text }).catch((e) => console.warn('[update]', e.message)); },
});
mountUpd({ app, admin, wrap, gate: upd });
mountWhatsNew({ app, auth, wrap, game });
app.get('/api/admin/backups/:name', admin, (req, res) => {
  let file;
  try { file = store.backupPath(req.params.name); } catch (e) { return res.status(404).json({ error: e.message }); }
  store.audit(req.player.name, 'backupDownload', { file: req.params.name });
  res.download(file, req.params.name);
});
app.post('/api/admin/backups/restore', admin, wrap((req) => {
  const name = String(req.body?.name ?? '');
  if (String(req.body?.confirm ?? '').trim() !== 'WIEDERHERSTELLEN') throw new Error('Bitte zur Bestätigung „WIEDERHERSTELLEN“ eintippen');
  if (['running', 'ready', 'applying'].includes(prehistory.state)) prehistory.discard(req.player, 'Sicherung wird wiederhergestellt');
  store.backupPath(name);   // prüft den Namen, bevor etwas geändert wird
  game.flush(true);
  const before = store.backup(`vor-wiederherstellen-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}`);
  store.restore(name);
  game.reload();
  upkeep.reload();
  backupSync.reload();
  keys.reload(); mcp.sessions.clear();
  wireLlm();
  store.audit(req.player.name, 'backupRestore', { file: name, before });
  game.broadcast({ type: 'reload', reason: 'restore', text: 'Die Spielleitung hat eine Sicherung wiederhergestellt.' });
  return { ok: true, before, restored: name };
}));
app.post('/api/admin/testmail', admin, async (req, res) => {
  const to = String(req.body?.to || req.player.email || '').trim().slice(0, 200);
  const kind = req.body?.kind;
  if (kind === 'morning' || kind === 'daily') {
    if (!mailEnabled()) return res.json({ ok: false, error: 'E-Mail ist nicht eingerichtet.', to });
    const mail = kind === 'morning' ? morningMail(game, req.player) : dailyMail(game, req.player);
    const ok = await sendMail(to, `${kind === 'morning' ? 'Morgenbriefing' : 'Tagesbericht'} Handelstag ${game.day} (Beispiel)`, '', { mail });
    return res.json(ok ? { ok, to, from: settings.smtp.user } : { ok: false, error: 'Versand fehlgeschlagen – erst eine normale Testmail senden, die erklärt die Ursache.', to });
  }
  res.json({ ok: false, ...await testMail(to), to });
});
// Fehlerberichte („Käfer“): Ablage im Datenordner + E-Mail an den Admin
const bugs = new BugReports({
  dir: DATA_DIR, sendMail, mailEnabled,
  admins: adminMails,
  version: () => versionLabel(),
});
// Bot-Erkennung im Admin-Menü
app.get('/api/admin/bots', admin, wrap(() => ({
  list: [...game.players.values()].filter((p) => !p.rival && (p.botOk || (p.bot && guard.view(p)?.score > 0))).map((p) => ({ id: p.id, name: p.name, banned: !!p.banned, online: game.isOnline?.(p.id) ?? false, ...guard.view(p) ?? { score: 0, level: 'ok', signals: [] }, ok: !!p.botOk })).sort((a, b) => b.score - a.score),
  log: guard.log.slice(0, 50), signals: Object.fromEntries(Object.entries(BOT_SIGNALS).map(([k, v]) => [k, v.label])),
  enabled: settings.game.botDetect, action: settings.game.botAction, threshold: settings.game.botThreshold,
})));
app.post('/api/admin/bots/:id', admin, wrap((req) => {
  const p = game.players.get(req.params.id);
  guard.admin(p, String(req.body?.action ?? ''));
  store.audit(req.player.name, String(req.body?.action), { player: p.name });
  if (req.body?.action !== 'botWatch') sendTo(p.id, { type: 'humanCheck', nonce: null });
  return { ok: true };
}));

const bugLimit = rateLimit(6, 3_600_000, 'Zu viele Fehlerberichte von diesem Anschluss – bitte später erneut versuchen');
app.post('/api/bugreport', bugLimit, optAuth, wrap((req) => bugs.submit(req.player ?? null, req.ip, req.body ?? {})));
app.get('/api/admin/bugs', admin, wrap(() => ({ list: bugs.list(), mailEnabled: mailEnabled() })));
app.get('/api/admin/bugs/:id', admin, wrap((req) => bugs.get(req.params.id)));
app.get('/api/admin/bugs/:id/screenshot', admin, (req, res) => {
  try {
    const f = bugs.screenshotPath(req.params.id);
    if (!f) return res.status(404).json({ error: 'Kein Screenshot' });
    res.sendFile(f);
  } catch (e) { res.status(404).json({ error: e.message }); }
});
app.post('/api/admin/bugs/:id/done', admin, wrap((req) => bugs.setDone(req.params.id, req.body?.done !== false)));
app.delete('/api/admin/bugs/:id', admin, wrap((req) => { store.audit(req.player.name, 'deleteBug', { id: req.params.id }); return bugs.remove(req.params.id); }));

// ------------------------------------------------------------ Leitstand (opsdesk.js): KI-Status, Verbindungstest,
// Tageszusammenfassung und Ankündigungsentwürfe. Vorlage sofort, Modelltext kommt asynchron nach (Client fragt nach).
const ops = new OpsDesk({
  hub: game.llm, cfg: () => settings.game,
  facts: () => collectFacts({ game, bugs, guard, metrics, memoryMb: process.memoryUsage().rss / 1e6 }),
  store,   // Zusammenfassung und Entwürfe überstehen einen Neustart
});
every(60_000, 'leitstand', () => ops.auto(game.market.phase)).unref();
const opsView = () => ({ ...ops.view(), status: game.llm.status(), model: llm ? settings.news.llmModel : null, style: styleView(settings.game) });
// Probelauf: Beispielanfrage eines Zwecks direkt ans Modell (am Budget vorbei, ein Probelauf gleichzeitig, Audit llmProbe)
app.post('/api/admin/llm/probe', admin, wrap(async (req) => {
  const purpose = String(req.body?.purpose ?? '').slice(0, 40);
  if (!game.llm.purposes.has(purpose)) throw new Error('Unbekannter Zweck');
  const r = await game.llm.probe(purpose, { backend: llm ?? makeLlm(), timeoutMs: Math.min(90_000, settings.news.llmTimeoutSec * 1000 + 2000) });
  if (!r.busy) store.audit(req.player.name, 'llmProbe', { purpose, ok: !!r.ok, ms: r.ms ?? null });
  return { ...r, styled: Object.hasOwn(KI_STYLE_FUNCS, purpose), status: game.llm.status() };
}));
app.get('/api/admin/ops', admin, wrap(() => opsView()));
app.post('/api/admin/ops/summary', admin, wrap(() => { ops.summarize({ priority: 'hoch' }); return opsView(); }));
app.post('/api/admin/ops/draft', admin, wrap((req) => { const d = ops.draft({ kind: String(req.body?.kind ?? 'frei'), note: String(req.body?.note ?? '').slice(0, 400) }); return { ...opsView(), draft: d }; }));
app.delete('/api/admin/ops/draft/:id', admin, wrap((req) => { ops.removeDraft(req.params.id); return opsView(); }));
app.post('/api/admin/llm/test', admin, wrap(async (req) => {
  const r = await ops.test(llm ?? makeLlm(), { timeoutMs: Math.min(60_000, settings.news.llmTimeoutSec * 1000 + 2000) });
  store.audit(req.player.name, 'llmTest', { ok: r.ok, ms: r.ms ?? null });
  return { ...r, model: settings.news.llmModel || null, saved: !!llm };
}));
// Team Daten (dataroutes.js): Nutzungsstatistik, Umfrage am Saisonende, Datenexport, Konto löschen, Datenschutzhinweis
const dat = installData({ app, game, store, auth, admin, wrap, ACTIONS, READ_ONLY, MAINT_OK, every, bugDir: bugs.dir,
  onlineIds: () => [...clients.values()].map((c) => c.playerId), limits: { auth: authLimit, api: apiLimit } });
app.get('/admin', (req, res) => res.sendFile('admin.html', { root: PUBLIC }));   // root: sonst 404, wenn ein Elternordner mit Punkt beginnt
app.use('/api', (req, res) => res.status(404).json({ error: 'Nicht gefunden' }));
// Fehler beim Einlesen des Bodys an /mcp (kaputtes JSON, zu groß): JSON-RPC-Fehler ohne Stacktrace
app.use((err, req, res, next) => {
  if (req.path !== '/mcp') return next(err);
  const big = err?.type === 'entity.too.large';
  res.status(big ? 413 : 400).set('Cache-Control', 'no-store').json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: big ? 'Anfrage zu groß (höchstens 64 KB)' : 'Ungültiges JSON' } });
});
// alle übrigen Fehler (kaputtes JSON, zu großer Body, Programmfehler): kurze JSON-Antwort, nie Stacktrace oder Pfade
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const st = Number(err?.status ?? err?.statusCode);
  const status = st >= 400 && st < 600 ? st : 500;
  if (status >= 500) console.error('[http]', err);
  const error = err?.type === 'entity.too.large' ? 'Anfrage zu groß' : err?.type === 'entity.parse.failed' ? 'Ungültiges JSON'
    : status < 500 ? 'Ungültige Anfrage' : 'Interner Fehler – bitte später erneut versuchen';
  res.status(status).json({ error });
});

// ------------------------------------------------------------ WebSocket
const server = http.createServer(app);
/**
 * Adresse des Gegenübers wie req.ip bei Express: X-Forwarded-For nur über vertrauenswürdige Proxys (TRUST_PROXY) und von
 * rechts gelesen – der linke Teil der Kette kommt vom Client und ist frei fälschbar.
 */
function wsIp(req) {
  const trust = app.get('trust proxy fn');
  const addrs = [req.socket.remoteAddress ?? '', ...String(req.headers['x-forwarded-for'] ?? '').split(',').map((x) => x.trim()).filter(Boolean).reverse()];
  let i = 0;
  while (i < addrs.length - 1 && trust(addrs[i], i)) i++;
  return addrs[i];
}
/** Verbindungen je Adresse und insgesamt begrenzen (jede Verbindung bekommt Marktdaten in jedem Takt) */
const WS_MAX_PER_IP = Math.max(1, Number(process.env.WS_MAX_PER_IP) || 50);
const WS_MAX_TOTAL = Math.max(1, Number(process.env.WS_MAX_TOTAL) || 2000);
const LOCAL_RE = /^(::1|127\.|::ffff:127\.|10\.|::ffff:10\.|192\.168\.|::ffff:192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::ffff:172\.(1[6-9]|2\d|3[01])\.|f[cd]|fe80)/i;
let proxyWarned = false;
function wsAdmit(req, ip) {
  if (clients.size >= WS_MAX_TOTAL) return 'Server ausgelastet';
  // hinter einem Proxy ohne TRUST_PROXY sähen alle Spieler gleich aus: dann nur die Gesamtgrenze (Hinweis im Protokoll)
  if (req.headers['x-forwarded-for'] && !app.get('trust proxy') && LOCAL_RE.test(ip)) {
    if (!proxyWarned) { proxyWarned = true; console.warn('[ws] Anfragen über einen Proxy, aber TRUST_PROXY ist nicht gesetzt – Grenzen je Anschluss wirken nicht'); }
    return null;
  }
  let n = 0;
  for (const c of clients.values()) if (c.ip === ip && ++n >= WS_MAX_PER_IP) return 'Zu viele Verbindungen von diesem Anschluss';
  return null;
}
const wss = new WebSocketServer({
  server, path: '/ws', maxPayload: 16 * 1024,
  // Kompression (Team Netz, Einstellung netDeflate, wirkt nach Neustart): kostet je Client CPU, weil jede Verbindung
  // ihren eigenen Kompressor hat – auf dem Pi nur, wenn die Leitung knapp ist (Messwerte in docs/BETRIEB.md)
  perMessageDeflate: settings.game.netDeflate > 0 ? { threshold: settings.game.netDeflate, zlibDeflateOptions: { level: 1, memLevel: 8 }, serverMaxWindowBits: 13, concurrencyLimit: 4 } : false,
  verifyClient: ({ origin, req }, cb) => {
    let ok = !origin;                                           // ohne Origin: Nicht-Browser-Clients
    if (origin) {
      try { ok = ALLOWED_ORIGINS.includes(origin) || new URL(origin).host === req.headers.host; } catch { ok = false; }
    }
    if (!ok) return cb(false, 403, 'Herkunft nicht erlaubt');
    const why = wsAdmit(req, wsIp(req));
    if (why) { metrics.wsRejected++; return cb(false, 429, why); }
    cb(true);
  },
});

const BUCKET_MAX = 40, BUCKET_RATE = 15; // Nachrichten: Burst 40, danach 15/s

wss.on('connection', (ws, req) => {
  const ip = wsIp(req) || '';
  clients.set(ws, { origin: req.headers.origin ?? '', ua: String(req.headers['user-agent'] ?? '').slice(0, 200), playerId: null, symbol: 'NVLT', spectate: null, bucket: BUCKET_MAX, last: Date.now(), alive: true, ip, replies: new Map() });
  ws.on('pong', () => { const c = clients.get(ws); if (c) c.alive = true; });
  ws.on('close', () => {
    // Zuschauer abmelden, sofern kein anderer offener Tab desselben Spielers dasselbe Battle schaut
    const c = clients.get(ws);
    clients.delete(ws);
    // letzte Verbindung des Spielers zu: Ausgangswerte für „Während du weg warst“ merken (away.js)
    if (c?.playerId && ![...clients.values()].some((o) => o.playerId === c.playerId)) { try { game.exp.away.leave(c.playerId); } catch (e) { console.warn('[weg]', e.message); } }
    if (!c?.spectate) return;
    const pid = c.playerId ?? `anon:${c.ip}`;
    for (const o of clients.values()) if ((o.playerId ?? `anon:${o.ip}`) === pid && o.spectate === c.spectate) return;
    try { game.bat.spectate(pid, null); } catch (e) { console.warn('[spectate/close]', e.message); }
  });
  ws.on('error', () => clients.delete(ws));
  try {
  send(ws, {
    type: 'hello', market: game.marketView(), news: game.news.slice(0, 30), events: game.events.slice(0, 30),
    parliament: game.pol.view(), leaderboard: game.prog.leaderboard(), motd: settings.game.motd, sectors: SECTORS,
    battleModes: BATTLE_MODES, achievements: ACHIEVEMENTS, government: game.gov.view(), assetClasses: ASSET_CLASSES,
    version: { ...VERSION, label: versionLabel() }, rivals: game.rivals.names(), maintenance: game.maintenance,
    dayDates: game.dayDates(), updSoon: upd.soon(),
  });
  } catch (e) { console.error('[ws] Begrüßung', e); }

  ws.on('message', (raw, isBinary) => {
    const c = clients.get(ws);
    if (!c) return;
    metrics.wsMessages++;
    const now = Date.now();
    c.bucket = Math.min(BUCKET_MAX, c.bucket + ((now - c.last) / 1000) * BUCKET_RATE);
    c.last = now;
    if (c.bucket < 1) { metrics.wsRejected++; return send(ws, { type: 'error', error: 'Zu viele Nachrichten – bitte langsamer' }); }
    c.bucket -= 1;
    if (isBinary) return;
    let m;
    try { m = JSON.parse(raw.toString()); } catch { metrics.wsRejected++; return; }
    if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.type !== 'string' || m.type.length > 30) { metrics.wsRejected++; return; }
    const reqId = (typeof m.reqId === 'number' && Number.isFinite(m.reqId)) || (typeof m.reqId === 'string' && m.reqId.length <= 64) ? m.reqId : null;
    const reply = (ok, data) => send(ws, { type: 'reply', reqId, ok, ...data });
    if (badKeys(m)) { metrics.wsRejected++; return reply(false, { error: 'Ungültige Anfrage' }); }
    let p = c.playerId ? game.players.get(c.playerId) : null;
    if (p?.banned) { kick(p.id, 'Dein Konto ist gesperrt.'); return; }
    if (p) {
      p.lastSeen = now;
      if (!playerAllowed(p.id)) { metrics.wsRejected++; return send(ws, { type: 'error', error: 'Zu viele Nachrichten – bitte langsamer' }); }
    }
    // Doppelte Zustellung derselben Anfrage (gleiche reqId, z. B. Wiederholung nach Hänger): Antwort wiederholen, nicht erneut ausführen
    const replayKey = reqId !== null && !READ_ONLY.has(m.type) ? `${m.type}|${reqId}` : null;
    if (replayKey && c.replies.has(replayKey)) { metrics.wsRejected++; return sendRaw(ws, c.replies.get(replayKey)); }
    const remember = (ok, data) => {
      const str = JSON.stringify({ type: 'reply', reqId, ok, ...data });
      if (replayKey) { c.replies.set(replayKey, str); if (c.replies.size > REPLAY_KEEP) c.replies.delete(c.replies.keys().next().value); }
      sendRaw(ws, str);
    };
    try {
      switch (m.type) {
        case 'auth': {
          const pl = game.byToken(m.token);
          if (!pl) return reply(false, { error: 'Sitzung abgelaufen – bitte neu anmelden' });
          let open = 0;
          for (const [w, x] of clients) if (w !== ws && x.playerId === pl.id) open++;
          if (open >= MAX_CONN_PER_PLAYER) return reply(false, { error: `Zu viele gleichzeitige Verbindungen (höchstens ${MAX_CONN_PER_PLAYER}) – bitte andere Tabs schließen` });
          c.playerId = pl.id;
          c.tok = tokenHash(String(m.token));   // Sitzung merken: endet sie (Abmelden, Passwortwechsel), wird die Verbindung getrennt
          game.noteIp(pl, c.ip);
          guard.connect(pl, { origin: c.origin, ua: c.ua });
          const todo = game.todo.view(pl);
          game.todo.sent(pl.id, todo);
          return reply(true, {
            todo,
            humanCheck: guard.status(pl).check,
            profile: game.profile(pl), ...portfolioMsg(pl), type: 'reply', parliament: game.pol.view(pl.id), government: game.gov.view(pl),
            battles: game.bat.mine(pl.id), quests: game.prog.quests(pl), inbox: game.social.inbox(pl), dms: game.msgs.summary(pl),
          });
        }
        case 'logout': { const was = c.playerId; c.playerId = null; c.tok = null; if (was && ![...clients.values()].some((o) => o.playerId === was)) { try { game.exp.away.leave(was); } catch { /* egal */ } } return reply(true, {}); }
        case 'subscribe': {
          if (!game.stocks.has(m.symbol)) throw new Error('Unbekanntes Wertpapier');
          c.symbol = m.symbol;
          const s = game.stocks.get(m.symbol);
          return reply(true, { symbol: m.symbol, candles: s.candles, depth: s.book.depth(12), tape: s.tape.slice(0, 25) });
        }
        case 'net': return reply(true, netHello(ws, c, m));
        case 'spectate': {
          const battle = game.bat.spectate(p?.id ?? `anon:${ip}`, m.battleId ?? null);
          c.spectate = m.battleId ?? null;
          return reply(true, { battle });
        }
        default: {
          const r = runAction(p, m.type, m, { via: 'ws' });
          const { type: _t, ...rest } = r;
          return remember(true, rest);
        }
      }
    } catch (e) {
      if (e.humanCheck) { if (p) sendTo(p.id, { type: 'humanCheck', nonce: e.humanCheck }); return reply(false, { error: e.message, humanCheck: e.humanCheck }); }
      if (e.needAck) return reply(false, { error: e.message, needAck: e.needAck });
      (replayKey ? remember : reply)(false, { error: publicError(e) });
    }
  });
});

// Heartbeat: tote Verbindungen schließen
every(30_000, 'heartbeat', () => {
  for (const [ws, c] of clients) {
    if (!c.alive) { ws.terminate(); clients.delete(ws); continue; }
    c.alive = false;
    try { ws.ping(); } catch { /* egal */ }
  }
});

/**
 * Verbindungen schließen, deren Sitzung es nicht mehr gibt (abgemeldet, abgelaufen, Passwort anderswo geändert).
 * Ohne „kicked“: der Client verbindet sich neu und meldet sich mit dem Token an, das er gerade hat – im selben Browser
 * nach einem Passwortwechsel also mit dem neuen, auf einem anderen Gerät landet er bei der Anmeldung.
 */
function dropEndedSessions() {
  for (const [ws, c] of clients) if (c.playerId && c.tok && !game.sessions.has(c.tok)) { c.playerId = null; c.tok = null; ws.close(4002, 'session'); }
}

// gesperrte Spieler regelmäßig trennen, Verbindungen beendeter Sitzungen schließen, Sitzungen aufräumen
every(60_000, 'sitzungen', () => {
  for (const c of clients.values()) { const p = c.playerId && game.players.get(c.playerId); if (p?.banned) kick(p.id, 'Dein Konto ist gesperrt.'); }
  dropEndedSessions();
  game.sessions.prune();
  try { store.expireSessions(); } catch { /* egal */ }
});

server.listen(PORT, () => console.log(`WiBoSim läuft auf http://0.0.0.0:${PORT}  (Admin: /admin, Zeitmodus: ${TIME_MODES[settings.game.timeMode]})`));

