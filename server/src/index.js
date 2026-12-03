import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { Game, CONFIG } from './game.js';
import { NewsFeed, simulatedNews } from './news.js';
import { settings, updateSettings, publicSettings, DATA_DIR } from './settings.js';
import { sendMail, mailEnabled } from './mailer.js';
import { SECTORS } from './world.js';
import { dbEnabled } from './db.js';

const PORT = Number(process.env.PORT ?? 8086);
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

// ------------------------------------------------------------ Spielstand laden
fs.mkdirSync(DATA_DIR, { recursive: true });
let state = null;
try { state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); console.log(`[state] geladen (${Object.keys(state.players ?? {}).length} Spieler)`); }
catch { console.log('[state] neuer Spielstand'); }

const clients = new Map(); // ws -> { playerId, symbol }
const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
const broadcast = (msg) => { const s = JSON.stringify(msg); for (const ws of clients.keys()) if (ws.readyState === 1) ws.send(s); };
const sendTo = (pid, msg) => { for (const [ws, c] of clients) if (c.playerId === pid) send(ws, msg); };

const game = new Game({ broadcast, sendTo, state });

function save() {
  const tmp = `${STATE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(game.snapshot()));
  fs.renameSync(tmp, STATE_FILE);
}
setInterval(save, 30_000);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { save(); console.log('[state] gespeichert, beende.'); process.exit(0); });

// ------------------------------------------------------------ News
let feed = null;
function startNews() {
  feed?.stop();
  if (!settings.news.enabled || !settings.news.feeds.length) return;
  feed = new NewsFeed({ feeds: settings.news.feeds, intervalMs: settings.news.intervalMin * 60_000, onNews: (n) => game.addNews(n) });
  feed.start();
}
startNews();
let lastSim = Date.now();
setInterval(() => {
  const every = settings.news.simulatedEveryMin;
  if (every > 0 && Date.now() - lastSim >= every * 60_000) { lastSim = Date.now(); game.addNews(simulatedNews()); }
}, 10_000);

// ------------------------------------------------------------ Spieltakt
let tickNo = 0;
(function loop() {
  try {
    game.tick();
    tickNo++;
    const market = game.marketView();
    const trades = game.pendingTrades.splice(0);
    const lb = tickNo % 5 === 0 ? game.leaderboard() : null;
    for (const [ws, c] of clients) {
      send(ws, { type: 'market', market, trades });
      if (c.symbol) {
        const s = game.stocks.get(c.symbol);
        send(ws, { type: 'book', symbol: c.symbol, depth: s.book.depth(12), tape: s.tape.slice(0, 25), candle: s.candles[s.candles.length - 1] });
      }
      const p = c.playerId && game.players.get(c.playerId);
      if (p) {
        const bt = game.activeBattle(p.id);
        const accId = bt && bt.mode !== 'classic' ? (bt.a === p.id ? bt.aAcc : bt.bAcc) : null;
        const bacc = accId && game.battleAccounts.get(accId);
        send(ws, { type: 'portfolio', portfolio: game.portfolio(p), battlePortfolio: bacc ? game.portfolio(bacc) : null });
        if (bt) send(ws, { type: 'battle', battle: game.battleView(bt) });
      }
      if (lb) send(ws, { type: 'leaderboard', leaderboard: lb });
    }
  } catch (e) { console.error('[tick]', e); }
  setTimeout(loop, CONFIG.tickMs);
})();

// ------------------------------------------------------------ HTTP / REST
const app = express();
app.use(express.json({ limit: '64kb' }));
app.use(express.static(PUBLIC));

const auth = (req, res, next) => {
  const p = game.byToken(req.get('authorization')?.replace(/^Bearer /, ''));
  if (!p) return res.status(401).json({ error: 'Nicht angemeldet' });
  req.player = p; p.lastSeen = Date.now(); next();
};
const admin = (req, res, next) => auth(req, res, () => (req.player.isAdmin ? next() : res.status(403).json({ error: 'Nur für Admins' })));
const wrap = (fn) => (req, res) => { try { res.json(fn(req) ?? { ok: true }); } catch (e) { res.status(400).json({ error: e.message }); } };

// einfaches Rate-Limit für Login/Registrierung
const hits = new Map();
const limit = (req, res, next) => {
  const k = req.ip; const now = Date.now();
  const h = (hits.get(k) ?? []).filter((t) => now - t < 60_000); h.push(now); hits.set(k, h);
  return h.length > 20 ? res.status(429).json({ error: 'Zu viele Versuche, bitte warten' }) : next();
};

app.get('/api/health', (req, res) => res.json({ ok: true, players: game.players.size, online: clients.size, day: game.day, season: game.season.n }));
app.post('/api/register', limit, wrap((req) => { const p = game.register(req.body); return { token: p.token, profile: game.profile(p) }; }));
app.post('/api/login', limit, wrap((req) => { const p = game.login(req.body.name, req.body.password); return { token: p.token, profile: game.profile(p) }; }));
app.get('/api/me', auth, wrap((req) => game.profile(req.player)));
app.put('/api/me', auth, wrap((req) => { const prof = game.updateProfile(req.player, req.body); return { profile: prof, token: req.player.token }; }));
app.get('/api/market', wrap(() => game.marketView()));
app.get('/api/company/:symbol', wrap((req) => game.company(req.params.symbol)));
app.get('/api/journal', auth, wrap((req) => game.journal(req.player)));
app.get('/api/regulator', wrap(() => game.cases.slice(0, 50).map(({ owner, ...c }) => c)));
app.get('/api/candles/:symbol', wrap((req) => { const s = game.stocks.get(req.params.symbol); if (!s) throw new Error('Unbekannt'); return s.candles; }));
app.get('/api/leaderboard', wrap(() => game.leaderboard()));
app.get('/api/news', wrap(() => game.news));
app.get('/api/events', wrap(() => game.events.slice(0, 100)));
app.get('/api/battles', auth, wrap((req) => game.myBattles(req.player.id)));
app.get('/api/players/online', wrap(() => [...new Set([...clients.values()].map((c) => c.playerId).filter(Boolean))].map((id) => game.players.get(id)?.name).filter(Boolean)));

// Admin
app.get('/api/admin/overview', admin, wrap(() => ({
  players: game.adminPlayers(), online: clients.size, season: game.season, day: game.day, macro: game.macro,
  cases: game.cases.slice(0, 100), symbols: [...game.stocks.keys()], dbEnabled,
  mailEnabled: mailEnabled(), sectors: Object.fromEntries(Object.entries(SECTORS).map(([k, v]) => [k, v.name])),
  uptime: process.uptime(), memoryMb: Math.round(process.memoryUsage().rss / 1e6),
})));
app.get('/api/admin/settings', admin, wrap(() => publicSettings()));
app.put('/api/admin/settings', admin, wrap((req) => { updateSettings(req.body); startNews(); return publicSettings(); }));
app.post('/api/admin/action', admin, wrap((req) => { game.adminAction(req.body.action, req.body); save(); }));
app.post('/api/admin/testmail', admin, async (req, res) => {
  const ok = await sendMail(req.body.to || req.player.email, 'Testmail', 'Die SMTP-Einstellungen funktionieren.');
  res.status(ok ? 200 : 400).json(ok ? { ok } : { error: 'Versand fehlgeschlagen – SMTP-Einstellungen und Server-Log prüfen' });
});

app.get('/admin', (req, res) => res.sendFile(path.join(PUBLIC, 'admin.html')));

// ------------------------------------------------------------ WebSocket
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  clients.set(ws, { playerId: null, symbol: 'NVLT' });
  send(ws, { type: 'hello', market: game.marketView(), news: game.news.slice(0, 30), events: game.events.slice(0, 30),
    parliament: game.parliamentView(), leaderboard: game.leaderboard(), motd: CONFIG.motd, sectors: SECTORS });

  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    const c = clients.get(ws);
    const p = c.playerId && game.players.get(c.playerId);
    const reply = (ok, data) => send(ws, { type: 'reply', reqId: m.reqId, ok, ...data });
    try {
      switch (m.type) {
        case 'auth': {
          const pl = game.byToken(m.token);
          if (!pl) return reply(false, { error: 'Sitzung abgelaufen' });
          c.playerId = pl.id; pl.lastSeen = Date.now();
          reply(true, { profile: game.profile(pl), portfolio: game.portfolio(pl), parliament: game.parliamentView(pl.id), battles: game.myBattles(pl.id) });
          break;
        }
        case 'subscribe':
          if (!game.stocks.has(m.symbol)) throw new Error('Unbekannt');
          c.symbol = m.symbol;
          reply(true, { symbol: m.symbol, candles: game.stocks.get(m.symbol).candles });
          break;
        case 'order': if (!p) throw new Error('Bitte anmelden'); reply(true, { order: game.placeOrder(p, { ...m, type: m.orderType }) }); break;
        case 'cancel': if (!p) throw new Error('Bitte anmelden'); game.cancelOrder(p, m.orderId); reply(true); break;
        case 'vote': if (!p) throw new Error('Bitte anmelden'); game.vote(p, m.billId, m.yes); reply(true, { parliament: game.parliamentView(p.id) }); break;
        case 'challenge': if (!p) throw new Error('Bitte anmelden'); reply(true, { invite: game.challenge(p, m.opponent, m.durationMin, m.mode) }); break;
        case 'company': reply(true, { company: game.company(m.symbol) }); break;
        case 'journal': if (!p) throw new Error('Bitte anmelden'); reply(true, { journal: game.journal(p) }); break;
        case 'respond': if (!p) throw new Error('Bitte anmelden'); game.respondInvite(p, m.inviteId, m.accept); reply(true, { battles: game.myBattles(p.id) }); break;
        case 'battles': if (!p) throw new Error('Bitte anmelden'); reply(true, { battles: game.myBattles(p.id) }); break;
        default: throw new Error('Unbekannter Befehl');
      }
    } catch (e) { reply(false, { error: e.message }); }
  });
  ws.on('close', () => clients.delete(ws));
});

server.listen(PORT, () => console.log(`WiBoSim läuft auf http://0.0.0.0:${PORT}  (Admin: /admin)`));
