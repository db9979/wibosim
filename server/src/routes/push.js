// Team App: Web Push und WiBoSim als App – HTTP-Routen /api/push/* und /api/admin/push (Logik in webpush.js).
// Sichtbarkeit je Spieler kommt aus den WebSocket-Verbindungen (c.hidden meldet der Client für den Delta-Takt):
// Hat der Spieler irgendwo einen sichtbaren Tab offen, gibt es keinen Push, der Hinweis erscheint im Spiel.
import { settings, DATA_DIR } from '../settings.js';
import { wrap } from '../server/security.js';
import { mountPush } from '../webpush.js';

export function installPush(app, ctx) {
  const { clients } = ctx.hub;
  return (ctx.push = mountPush({
    app, auth: ctx.auth, admin: ctx.admin, wrap, game: ctx.game, settings, dataDir: DATA_DIR, limit: ctx.limits.apiLimit,
    visible: (pid) => { for (const c of clients.values()) if (c.playerId === pid && !c.hidden) return true; return false; },
  }));
}
