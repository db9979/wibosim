// Kalender-Abo (iCal, calfeed.js): Feed /cal/<schlüssel>.ics ohne Sitzung, Verwaltung im Profil (/api/calfeed).
// Der Schlüssel steht nur im Pfad: kein Protokoll schreibt ihn (httpTimer zählt nur /api/ und /mcp, und nur das Routenmuster).
import { settings } from '../settings.js';
import { CalFeed } from '../calfeed.js';
import { wrap } from '../server/security.js';
import { track } from '../server/lifecycle.js';

/** Adresse des Spiels aus der Anfrage (hinter dem Proxy: TRUST_PROXY), sonst die eingestellte Adresse */
export function baseOf(req) {
  const host = String(req.get('host') ?? '');
  if (/^[A-Za-z0-9.-]{1,253}(:\d{1,5})?$/.test(host)) return `${req.protocol}://${host}`;
  return String(settings.smtp.baseUrl ?? '').replace(/\/$/, '');
}

export function installCalFeed(app, ctx) {
  const { game, store, rateLimit, limits: { apiLimit, authLimit }, auth } = ctx;
  const cal = ctx.calFeed = new CalFeed(game, { enabled: () => settings.game.calFeed !== false, tz: () => settings.game.timezone });
  const ipLimit = rateLimit(120, 600_000, 'Zu viele Anfragen');
  const notFound = (res) => res.status(404).set('Cache-Control', 'no-store').type('text/plain; charset=utf-8').send('Nicht gefunden');

  // GET (und automatisch HEAD) – ohne Sitzung, nur mit Schlüssel
  app.get('/cal/:file', ipLimit, (req, res) => {
    const m = /^(.+)\.ics$/.exec(String(req.params.file ?? ''));
    if (!m || !settings.game.calFeed) return notFound(res);
    if (!cal.allow(m[1])) { cal.stats.gebremst++; return res.status(429).set({ 'Retry-After': '600', 'Cache-Control': 'no-store' }).type('text/plain; charset=utf-8').send('Zu viele Abrufe'); }
    const p = cal.find(m[1]);
    if (!p) { cal.stats.nichtGefunden++; return notFound(res); }
    const r = cal.feed(p, req.query, baseOf(req));
    res.set({
      'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': `private, max-age=${900}`, 'Last-Modified': new Date(r.stamp).toUTCString(),
      'Content-Disposition': 'inline; filename="wibosim-termine.ics"', 'X-Robots-Tag': 'noindex, nofollow',
    });
    res.send(r.body);   // Express setzt ETag und antwortet bei passendem If-None-Match mit 304
  });

  // Verwaltung im Profil
  app.get('/api/calfeed', apiLimit, auth, wrap((req) => cal.view(req.player)));
  app.post('/api/calfeed', authLimit, auth, wrap((req) => {
    const renew = !!req.player.calFeed;
    cal.create(req.player);
    store.audit(req.player.name, renew ? 'calFeedRenew' : 'calFeedCreate', {});
    return cal.view(req.player);
  }));
  app.delete('/api/calfeed', apiLimit, auth, wrap((req) => {
    if (cal.revoke(req.player)) store.audit(req.player.name, 'calFeedRevoke', {});
    return cal.view(req.player);
  }));
  track(setInterval(() => cal.cleanup(), 60_000)).unref();
  return cal;
}
