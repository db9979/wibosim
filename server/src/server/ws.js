// WebSocket-Gateway: Annahme neuer Verbindungen (Herkunft, Grenzen je Adresse und insgesamt), Begrüßung, Prüfung und
// Verteilung eingehender Nachrichten (Anmeldung, Abonnement, Delta-Takt-Aushandlung, Zuschauen, alle übrigen über
// runAction), Schutz vor doppelter Zustellung, Heartbeat und das Schließen beendeter Sitzungen.
// Den Takt-Versand an die Clients macht tick.js; neue Aktionen gehören nach actions.js, nicht hierher.
import { WebSocketServer } from 'ws';
import { settings } from '../settings.js';
import { VERSION, versionLabel } from '../version.js';
import { tokenHash } from '../auth.js';
import { SECTORS } from '../world.js';
import { ACHIEVEMENTS } from '../achievements.js';
import { BATTLE_MODES } from '../battles.js';
import { ASSET_CLASSES } from '../assets.js';
import { badKeys, publicError, untrustedProxy, PROXY_WARNING } from './security.js';
import { portfolioMsg } from './tick.js';
import { looksMap } from '../look.js';
import { clientCandles } from '../candlecap.js';

const REPLAY_KEEP = 100;
const MAX_CONN_PER_PLAYER = 10;

/**
 * WebSocket-Server an den HTTP-Server hängen. Setzt ctx.dropEndedSessions (wird beim Passwortwechsel aufgerufen).
 * @param {import('node:http').Server} server
 * @param {import('express').Express} app
 */
export function installWs(server, app, ctx) {
  const { game, store, guard, upd, net, every, playerAllowed, ALLOWED_ORIGINS, actions: { READ_ONLY, runAction },
    hub: { clients, metrics, send, sendRaw, sendTo, kick } } = ctx;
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
  /**
   * Grenzen (Sicherheitsprüfung M2): jede Verbindung bekommt Marktdaten in jedem Takt, darum
   * - insgesamt höchstens WS_MAX_TOTAL (Standard 400, passend für den Raspberry Pi),
   * - je Adresse höchstens WS_MAX_PER_IP (Standard 50). Die Adresse ist der Absender der TCP-Verbindung, solange
   *   TRUST_PROXY ihn nicht als Proxy ausweist – ein selbst gesetztes X-Forwarded-For umgeht die Grenze nicht,
   * - nicht angemeldete Verbindungen zusätzlich: insgesamt WS_MAX_ANON (Standard 100), je Adresse WS_MAX_ANON_PER_IP
   *   (Standard 20), und nach WS_ANON_IDLE_MS (Standard 10 Minuten) ohne Anmeldung wird geschlossen (Code 4003;
   *   der Client verbindet sich bei der nächsten Eingabe neu).
   */
  const envNum = (k, d) => Math.max(1, Number(process.env[k]) || d);
  const WS_MAX_PER_IP = envNum('WS_MAX_PER_IP', 50);
  const WS_MAX_TOTAL = envNum('WS_MAX_TOTAL', 400);
  const WS_MAX_ANON = envNum('WS_MAX_ANON', 100);
  const WS_MAX_ANON_PER_IP = Math.min(WS_MAX_PER_IP, envNum('WS_MAX_ANON_PER_IP', 20));
  const WS_ANON_IDLE_MS = envNum('WS_ANON_IDLE_MS', 10 * 60_000);
  let proxyWarnAt = 0;
  function wsAdmit(req, ip) {
    if (clients.size >= WS_MAX_TOTAL) return 'Server ausgelastet';
    if (Date.now() - proxyWarnAt > 3_600_000 && untrustedProxy(app.get('trust proxy fn'), req.socket.remoteAddress, req.headers['x-forwarded-for'])) {
      proxyWarnAt = Date.now();
      console.warn(`[ws] ${PROXY_WARNING.replace('%s', req.socket.remoteAddress)}`);
    }
    let n = 0, anon = 0, anonIp = 0;
    for (const c of clients.values()) {
      if (c.ip === ip && ++n >= WS_MAX_PER_IP) return 'Zu viele Verbindungen von diesem Anschluss';
      if (!c.playerId) { anon++; if (c.ip === ip) anonIp++; }
    }
    // jede neue Verbindung ist zunächst nicht angemeldet
    if (anon >= WS_MAX_ANON) return 'Server ausgelastet – bitte gleich noch einmal versuchen';
    if (anonIp >= WS_MAX_ANON_PER_IP) return 'Zu viele Verbindungen ohne Anmeldung von diesem Anschluss';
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
    clients.set(ws, { origin: req.headers.origin ?? '', ua: String(req.headers['user-agent'] ?? '').slice(0, 200), playerId: null, symbol: 'NVLT', spectate: null, bucket: BUCKET_MAX, last: Date.now(), alive: true, ip, replies: new Map(), anonSince: Date.now() });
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
      dayDates: game.dayDates(), updSoon: upd.soon(), imgs: game.images?.publicMap() ?? null,
      frames: game.career?.frames() ?? null,   // Avatar-Rahmen aus der Karriere (career.js)
      looks: looksMap(game),                   // Spielerfiguren (look.js): Name → Code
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
            c.anonSince = null;
            c.tok = tokenHash(String(m.token));   // Sitzung merken: endet sie (Abmelden, Passwortwechsel), wird die Verbindung getrennt
            game.noteIp(pl, c.ip);
            guard.connect(pl, { origin: c.origin, ua: c.ua });
            const todo = game.todo.view(pl);
            game.todo.sent(pl.id, todo);
            return reply(true, {
              todo,
              humanCheck: guard.status(pl).check,
              profile: game.profile(pl), ...portfolioMsg(game, pl), type: 'reply', parliament: game.pol.view(pl.id), government: game.gov.view(pl),
              battles: game.bat.mine(pl.id), quests: game.prog.quests(pl), inbox: game.social.inbox(pl), dms: game.msgs.summary(pl),
            });
          }
          case 'logout': { const was = c.playerId; c.playerId = null; c.tok = null; c.anonSince = Date.now(); if (was && ![...clients.values()].some((o) => o.playerId === was)) { try { game.exp.away.leave(was); } catch { /* egal */ } } return reply(true, {}); }
          case 'subscribe': {
            if (!game.stocks.has(m.symbol)) throw new Error('Unbekanntes Wertpapier');
            c.symbol = m.symbol;
            const s = game.stocks.get(m.symbol);
            return reply(true, { symbol: m.symbol, candles: clientCandles(game, s), depth: s.book.depth(12), tape: s.tape.slice(0, 25) });
          }
          case 'net': return reply(true, net.netHello(ws, c, m));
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

  // lange nicht angemeldete Verbindungen beenden
  every(Math.min(30_000, Math.max(250, WS_ANON_IDLE_MS / 4)), 'ws-anonym', () => {
    const now = Date.now();
    for (const [ws, c] of clients) if (!c.playerId && c.anonSince && now - c.anonSince > WS_ANON_IDLE_MS) { c.anonSince = null; ws.close(4003, 'idle'); }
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
    for (const [ws, c] of clients) if (c.playerId && c.tok && !game.sessions.has(c.tok)) { c.playerId = null; c.tok = null; c.anonSince = Date.now(); ws.close(4002, 'session'); }
  }

  // gesperrte Spieler regelmäßig trennen, Verbindungen beendeter Sitzungen schließen, Sitzungen aufräumen
  every(60_000, 'sitzungen', () => {
    for (const c of clients.values()) { const p = c.playerId && game.players.get(c.playerId); if (p?.banned) kick(p.id, 'Dein Konto ist gesperrt.'); }
    dropEndedSessions();
    game.sessions.prune();
    try { store.expireSessions(); } catch { /* egal */ }
  });
  ctx.dropEndedSessions = dropEndedSessions;
  return wss;
}
