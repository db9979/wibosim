// Team App: Web Push und WiBoSim als App – HTTP-Routen (Logik in webpush.js).
//   GET  /api/push/key           öffentlicher VAPID-Schlüssel (applicationServerKey) und ob Push eingeschaltet ist
//   GET  /api/push/mine          eigene Geräte (Abos)
//   POST /api/push/subscribe     {subscription, label} → {id, renew (Erneuerungs-Geheimnis, nur hier einmal), …}
//   POST /api/push/unsubscribe   {endpoint} oder {id}
//   POST /api/push/test          Test-Push an die eigenen Geräte (oder {id}: an eines)
//   POST /api/push/renew         {oldEndpoint, subscription, secret} – der Service Worker meldet ein erneuertes Abo.
//                                Ohne Anmeldung, aber nur mit dem Geheimnis des alten Abos und beim selben Push-Dienst;
//                                eigene, enge Ratenbegrenzung.
//   GET  /api/admin/push         Zahlen für die Karte im Admin-Bereich; POST /api/admin/push/test Test-Push an den Admin
// Sichtbarkeit je Spieler kommt aus den WebSocket-Verbindungen (c.hidden meldet der Client für den Delta-Takt):
// Hat der Spieler irgendwo einen sichtbaren Tab offen, gibt es keinen Push, der Hinweis erscheint im Spiel.
import { settings, DATA_DIR } from '../settings.js';
import { wrap as defaultWrap } from '../server/security.js';
import { WebPush, MAX_DEVICES, deviceLabel, newRenewSecret } from '../webpush.js';

/**
 * Routen anlegen (auch für Tests mit eigener App).
 * @param {{app: any, auth: any, admin: any, wrap: any, game: any, settings: any, dataDir: string, limit: any,
 *   renewLimit?: any, visible: (pid: string) => boolean, fetch?: typeof fetch}} o
 */
export function mountPush({ app, auth, admin, wrap, game, settings: cfg, dataDir, limit, renewLimit = limit, visible, fetch: fx }) {
  const push = new WebPush({ game, cfg: () => cfg.game, dataDir, visible, fetch: fx, baseUrl: () => cfg.smtp?.baseUrl ?? '' });
  game.webPush = push;
  const originOf = (req) => { const o = req.get('origin'); return o && /^https:\/\//.test(o) ? o.replace(/\/+$/, '') : ''; };
  const mine = (p) => ({ enabled: push.enabled(), devices: push.devices(p), max: MAX_DEVICES });

  app.get('/api/push/key', (req, res) => { res.set('Cache-Control', 'no-cache'); res.json({ key: push.publicKey, enabled: push.enabled() }); });
  app.get('/api/push/mine', limit, auth, wrap((req) => mine(req.player)));
  app.post('/api/push/subscribe', limit, auth, wrap((req) => {
    const renew = newRenewSecret();
    const id = push.subscribe(req.player, req.body?.subscription, { label: req.body?.label || deviceLabel(req.get('user-agent')), origin: originOf(req), renew });
    return { id, renew, ...mine(req.player) };
  }));
  app.post('/api/push/unsubscribe', limit, auth, wrap((req) => {
    const b = req.body ?? {};
    push.unsubscribe(req.player, { endpoint: typeof b.endpoint === 'string' ? b.endpoint : undefined, id: typeof b.id === 'string' ? b.id : undefined });
    return mine(req.player);
  }));
  app.post('/api/push/test', limit, auth, wrap(async (req) => ({ ...(await push.test(req.player, { id: typeof req.body?.id === 'string' ? req.body.id : null })), ...mine(req.player) })));
  app.post('/api/push/renew', renewLimit, wrap((req) => push.renew(String(req.body?.oldEndpoint ?? ''), req.body?.subscription, req.body?.secret)));
  app.get('/api/admin/push', admin, wrap(() => push.view()));
  app.post('/api/admin/push/test', admin, wrap(async (req) => ({ ...(await push.test(req.player)), view: push.view() })));
  return push;
}

/** Einbau in index.js (vor finishApp) */
export function installPush(app, ctx) {
  const { clients } = ctx.hub;
  return (ctx.push = mountPush({
    app, auth: ctx.auth, admin: ctx.admin, wrap: defaultWrap, game: ctx.game, settings, dataDir: DATA_DIR, limit: ctx.limits.apiLimit,
    renewLimit: ctx.rateLimit(10, 600_000, 'Zu viele Versuche, bitte später erneut'),
    visible: (pid) => { for (const c of clients.values()) if (c.playerId === pid && !c.hidden) return true; return false; },
  }));
}
