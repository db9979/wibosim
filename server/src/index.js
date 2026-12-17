// Einstieg des Servers: legt Spielstand, Spiel und Dienste an und verdrahtet HTTP-Routen, WebSocket und Spieltakt.
// Die eigentliche Arbeit steckt in den Modulen – hier steht nur, was in welcher Reihenfolge entsteht:
//   src/server/  Laufzeit: Verbindungen (hub), Spieltakt und Takt-Versand (tick), Aktionen (actions), WebSocket (ws),
//                Schutz/Ratenbegrenzung (security), Nachrichten- und Energie-Feeds (feeds), Beenden (lifecycle)
//   src/routes/  HTTP: Grundgerüst (base), Betrieb (ops), Konto (account), KI-Agenten (mcp), Einladungen (invites),
//                Admin (admin), Sicherungen (backups), Fehlerberichte (bugs), KI-Leitstand (opsdesk)
// Siehe docs/ARCHITEKTUR.md.
import './testinst.js';   // Test-Instanz (Team Betrieb 2): Live-Sicherung kopieren, bevor Einstellungen und Datenbank geladen werden
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { Game } from './game.js';
import { Store } from './store.js';
import { migrateLegacy } from './migrate.js';
import { UpdateCheck, versionLabel } from './version.js';
import { settings, DATA_DIR, TIME_MODES } from './settings.js';
import { sendMail, mailEnabled, setMailContext } from './mailer.js';
import { hookServerLog } from './bugreport.js';
import { BotGuard } from './botguard.js';
import { Prehistory } from './prehistory.js';
import { ApiKeys } from './apikeys.js';
import { Upkeep } from './upkeep.js';
import { BackupSync } from './backupsync.js';
import { mountWatch } from './syswatch.js';
import { installData } from './dataroutes.js';
import { applyTestMode } from './testinst.js';
import { UpdGate, mountUpd } from './updgate.js';
import { mountWhatsNew } from './whatsnew.js';
import { createHub } from './server/hub.js';
import { every, installShutdown, track } from './server/lifecycle.js';
import { createNews, startSimulatedNews, createEnergyFeed } from './server/feeds.js';
import { createNet } from './server/tick.js';
import { createActions } from './server/actions.js';
import { createPlayerLimit, createRateLimits, createAuth, wrap } from './server/security.js';
import { installWs } from './server/ws.js';
import { createApp, finishApp } from './routes/base.js';
import { installOps } from './routes/ops.js';
import { installAccount } from './routes/account.js';
import { installMcp } from './routes/mcp.js';
import { installInvites } from './routes/invites.js';
import { installAdmin } from './routes/admin.js';
import { installBackups } from './routes/backups.js';
import { installBugs } from './routes/bugs.js';
import { installOpsDesk } from './routes/opsdesk.js';
import { installWerkstatt } from './routes/werkstatt.js';
import { installPush } from './routes/push.js';   // Team App: Web Push (/api/push/*, /api/admin/push)
import { installImages } from './routes/images.js';   // eigene Bilder: Avatare und Firmenlogos (/img/*, /api/img/*)
import { installImageGen } from './routes/imagegen.js';   // Bildmodell: Fotos zu Meldungen (/img/gen/*, /api/admin/imagegen)
import { installPlayers } from './routes/players.js';   // Spielersuche und Vorschläge (/api/players/search)
import { installEink } from './routes/eink.js';       // E-Ink-Infomonitor: Geräte-API, Kopplung, Vorschau, Firmware (/api/device/*, /api/eink/*)
import { installDiag, httpTimer } from './routes/diag.js';
import { installRemarkable } from './routes/remarkable.js';   // reMarkable: Kopplung, Morgenausgabe und Wochenplan als PDF (/api/remarkable, /rm/vorschau/*)
import { installCalFeed } from './routes/calfeed.js';   // Kalender-Abo (iCal): /cal/<schlüssel>.ics, /api/calfeed   // Diagnose-Export (/api/admin/diagnose, /api/clienterr)
hookServerLog();

applyTestMode(settings);
const PORT = Number(process.env.PORT ?? 8086);
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);

// ------------------------------------------------------------ Zustand
const store = new Store(DATA_DIR);
migrateLegacy(store, DATA_DIR);
const hub = createHub();
const { clients, metrics, broadcast, sendTo, isOnline, kick } = hub;
/** Gemeinsamer Kontext der Module; was später entsteht (mcp, ops, watch, dat, bugs …), wird hier eingetragen */
const ctx = { store, hub, every, PUBLIC, ALLOWED_ORIGINS };

const game = ctx.game = new Game({ store, broadcast, sendTo, isOnline, kick });
// Datenpflege (upkeep.js): einmal täglich zu ruhiger Zeit alte Daten ausdünnen und die Datenbank verdichten
const upkeep = ctx.upkeep = new Upkeep(game);
track(setInterval(() => {
  try { const r = upkeep.maybeRun(); if (r) console.log(`[datenpflege] ${Object.entries(r.removed).map(([k, n]) => `${k}: ${n}`).join(', ') || 'nichts zu tun'}${r.vacuum ? ` · ${r.vacuum}` : ''} · ${r.ms} ms`); } catch (e) { console.warn('[datenpflege]', e.message); }
}, 60_000)).unref();
// Sicherung außer Haus (backupsync.js): neueste tägliche Sicherung in den eingestellten Zielordner (NAS/USB) kopieren
const backupSync = ctx.backupSync = new BackupSync({ store, cfg: () => settings.upkeep, dataDir: DATA_DIR });
track(setInterval(() => { try { backupSync.maybeRun(); } catch (e) { console.warn('[sicherung-extern]', e.message); } }, 60_000)).unref();
// Zugangsschlüssel für KI-Agenten (MCP): Kennzeichen „Agent“ in der Rangliste (progress.js)
const keys = ctx.keys = new ApiKeys(store);
game.agentOf = (pid) => keys.agentActive(pid, game.season.n);
// Kopf jeder E-Mail: kleiner Marktblock (Leitindex, stärkster Gewinner, stärkster Verlierer), Datum/Handelstag
setMailContext(() => {
  const idx = game.index();
  const st = game.tickers().filter((x) => x.kind === 'stock' && Number.isFinite(x.change)).sort((a, b) => b.change - a.change);
  const top = st[0]?.change > 0 ? [st[0]] : [];
  const flop = st.at(-1)?.change < 0 ? [st.at(-1)] : [];
  const date = new Date().toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: settings.game.timezone });
  return { ticker: [{ symbol: 'WIBO-10', last: idx.value, change: idx.change }, ...top, ...flop], dateLine: `${date} · Tag ${game.day}` };
});
installShutdown(ctx);

// ------------------------------------------------------------ Nachrichten, Energiedaten, Neuaufsetzen, Updates
const news = ctx.news = createNews(game);
news.start();
ctx.energyFeed = createEnergyFeed(game, store);
// Börse neu aufsetzen (mit Vorgeschichte): Simulation im Worker, danach Spielstand neu laden
const prehistory = ctx.prehistory = new Prehistory(game, { onReload: () => { news.wireLlm(); } });
const updateCheck = ctx.updateCheck = new UpdateCheck(process.env.WIBOSIM_REPO || 'db9979/wibosim');
if (process.env.NODE_ENV !== 'test' && process.env.UPDATE_CHECK !== 'off') updateCheck.start();
console.log(`[version] WiBoSim ${versionLabel()}`);
startSimulatedNews(game, every);

// ------------------------------------------------------------ Spieltakt (erster Takt sofort)
const net = ctx.net = createNet({ game, hub });
net.start();

// ------------------------------------------------------------ Bot-Erkennung
/** E-Mail-Empfänger für Meldungen an die Spielleitung */
const adminMails = ctx.adminMails = () => (settings.smtp.bugTo ? settings.smtp.bugTo.split(/[,;\s]+/).filter(Boolean) : [...game.players.values()].filter((p) => p.isAdmin && p.email).map((p) => p.email));
const guard = ctx.guard = new BotGuard({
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

// ------------------------------------------------------------ Gemeinsame Aktionen (WebSocket, REST, MCP)
ctx.playerAllowed = createPlayerLimit(every);
const actions = ctx.actions = createActions({ game, guard });

// ------------------------------------------------------------ HTTP
const rateLimit = ctx.rateLimit = createRateLimits(every);
const app = createApp({
  metrics, PUBLIC,
  bugLimit: rateLimit(6, 3_600_000, 'Zu viele Fehlerberichte von diesem Anschluss – bitte später erneut versuchen'),
  authed: (req) => !!game.byToken(req.get('authorization')?.replace(/^Bearer /, '') ?? ''),
});
ctx.limits = {
  authLimit: rateLimit(20, 60_000, 'Zu viele Versuche, bitte warten'),
  registerLimit: rateLimit(5, 3_600_000, 'Zu viele Registrierungen von diesem Anschluss – bitte später erneut versuchen'),
  apiLimit: rateLimit(240, 60_000),
};
const { auth, admin } = Object.assign(ctx, createAuth(game));
app.use(httpTimer(() => ctx.game));   // Antwortzeiten je Endpunkt für den Diagnose-Export
installOps(app, ctx);        // /api/health, /metrics
installAccount(app, ctx);    // Registrieren, Anmelden, Profil, Spielinfo, /api/action/:name
installMcp(app, ctx);        // Zugangsschlüssel und /mcp
installInvites(app, ctx);    // Einladungen, /e/CODE, /firma/SYM, Abmeldeseite
installCalFeed(app, ctx);    // Kalender-Abo (iCal): Feed ohne Sitzung, Schlüssel im Profil
installRemarkable(app, ctx); // reMarkable: Kopplung über die reMarkable-Cloud, PDF-Ausgaben, Vorschau
installAdmin(app, ctx);      // Admin-Menü
installBackups(app, ctx);    // Sicherungen, Datenpflege, Sicherung außer Haus
// Team Wache (syswatch.js): Wiederherstellungsprobe, Ausfall-Meldungen, Mehrfachkonten, /healthz
const watch = ctx.watch = mountWatch({
  app, admin, wrap, game, store, backupSync, settings, dataDir: DATA_DIR, sendTo, sendMail, mailEnabled, adminMails,
  tick: () => ({ lastTickAt: net.lastTickAt, tickMs: metrics.tickMs, tickErrors: metrics.tickErrors }), staleAfterMs: () => Math.max(30_000, settings.game.tickClosedMs * 3),
});
// Team Betrieb 2 (updgate.js, whatsnew.js): Update-Fenster für scripts/auto-update.sh, „Was ist neu“ gebündelt
const upd = ctx.upd = new UpdGate({
  store, cfg: () => settings.upkeep, tz: () => settings.game.timezone, broadcast, flush: () => game.flush(true),
  quiet: () => game.market.phase === 'closed' && !game.market.after && !game.bat.list.some((b) => b.status === 'running'),
  online: () => new Set([...clients.values()].map((c) => c.playerId).filter(Boolean)).size,
  busy: () => (['running', 'ready', 'applying'].includes(prehistory.state) ? 'Börse wird neu aufgesetzt' : null),
  alert: (m) => { watch.alerts.notify({ kind: 'alarm', key: 'update', title: m.title, text: m.text }).catch((e) => console.warn('[update]', e.message)); },
});
mountUpd({ app, admin, wrap, gate: upd });
mountWhatsNew({ app, auth, wrap, game });
const bugs = installBugs(app, ctx);   // Fehlerberichte
installOpsDesk(app, ctx);             // KI-Leitstand
installWerkstatt(app, ctx);           // Text-Werkstatt der Offline-Texte, Bewertungen durch Spieler
// Team Daten (dataroutes.js): Nutzungsstatistik, Umfrage am Saisonende, Datenexport, Konto löschen, Datenschutzhinweis
const { ACTIONS, READ_ONLY, MAINT_OK } = actions;
ctx.dat = installData({ app, game, store, auth, admin, wrap, ACTIONS, READ_ONLY, MAINT_OK, every, bugDir: bugs.dir,
  onlineIds: () => [...clients.values()].map((c) => c.playerId), limits: { auth: ctx.limits.authLimit, api: ctx.limits.apiLimit } });
installPush(app, ctx);       // Team App: Web Push (Abos, Test-Push, Admin-Karte)
installImages(app, ctx);     // eigene Bilder: Hochladen, Auslieferung, Moderation
installImageGen(app, ctx);   // Bildmodell: Fotos zu Meldungen, Admin-Bereich „Bildmodell“
installPlayers(app, ctx);    // Spielersuche und Vorschläge für Namensfelder (nach den Bildern: „Avatar vorhanden“)
installEink(app, ctx);       // E-Ink-Infomonitor (Xteink X3): Geräte, Kopplung, Bilder, Firmware
installDiag(app, ctx);       // Diagnose-Export für die Spielleitung, Browser-Fehler
finishApp(app, ctx);         // /admin, 404 für /api, Fehlerbehandlung

// ------------------------------------------------------------ WebSocket
const server = http.createServer(app);
installWs(server, app, ctx);

server.listen(PORT, () => console.log(`WiBoSim läuft auf http://0.0.0.0:${PORT}  (Admin: /admin, Zeitmodus: ${TIME_MODES[settings.game.timeMode]})`));
