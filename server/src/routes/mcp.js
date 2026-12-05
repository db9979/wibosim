// KI-Agenten (MCP): Zugangsschlüssel im Profil, Übersicht und Widerruf für die Spielleitung, Endpunkt /mcp.
import { settings } from '../settings.js';
import { VERSION } from '../version.js';
import { track } from '../server/lifecycle.js';
import { MAX_KEYS, SCOPES } from '../apikeys.js';
import { McpServer } from '../mcp.js';
import { badKeys, wrap } from '../server/security.js';

export function installMcp(app, ctx) {
  const { game, store, keys, rateLimit, limits: { authLimit, apiLimit }, auth, admin, playerAllowed, actions: { runAction } } = ctx;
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
  const mcp = ctx.mcp = new McpServer({
    game, keys, cfg: () => settings.game, version: VERSION.version, badKeys,
    run: (p, name, m) => runAction(p, name, m, { via: 'mcp' }),
    allowed: (pid) => playerAllowed(pid),
    audit: (actor, action, detail) => store.audit(actor, action, detail),
  });
  const mcpIpLimit = rateLimit(600, 60_000, 'Zu viele Anfragen von diesem Anschluss');
  app.all('/mcp', mcpIpLimit, (req, res) => mcp.handle(req, res));
  track(setInterval(() => { try { keys.flush(); } catch (e) { console.error('[mcp] Schlüssel speichern', e.message); } mcp.cleanup(); }, 30_000)).unref();
  return mcp;
}
