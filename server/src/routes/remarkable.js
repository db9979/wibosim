// reMarkable (remarkable/service.js): Kopplung über die reMarkable-Cloud, Morgenausgabe und Wochenplan als PDF.
//
// Spieler (Sitzung):
//   GET    /api/remarkable                 Zustand, Einstellungen, Geräte – nie Token oder Fehlertexte von rmapi
//   POST   /api/remarkable/pair  {code}    Einmalcode (8 Zeichen, my.remarkable.com) → Kopplung (gedrosselt)
//   DELETE /api/remarkable                 Kopplung lösen (Token und Einstellungen gelöscht)
//   PUT    /api/remarkable/prefs {kurier: {on, time}, woche: {on, time}, dev, keep}
//   POST   /api/remarkable/test            aktuelle Morgenausgabe sofort senden (gedrosselt)
//   POST   /api/remarkable/preview {kind: kurier|woche, dev?} → {url}: einmalige Adresse (2 Minuten) für das PDF im Browser
// Ohne Sitzung, nur mit der einmaligen Adresse:
//   GET    /rm/vorschau/<schlüssel>.pdf    PDF inline (einmal abrufbar)
// Spielleitung:
//   GET    /api/admin/remarkable           Zahlen: Kopplungen, Versand, Fehler je Art – keine Spieler, keine Geheimnisse
import { randomBytes } from 'node:crypto';
import { settings } from '../settings.js';
import { Remarkable } from '../remarkable/service.js';
import { wrap } from '../server/security.js';
import { track } from '../server/lifecycle.js';

const PREVIEW_TTL = 120_000;

export function installRemarkable(app, ctx) {
  const { game, store, limits: { apiLimit, authLimit }, auth, admin } = ctx;   // admin prüft die Sitzung selbst
  const rm = ctx.remarkable = new Remarkable(game, {
    store, enabled: () => settings.game.remarkable !== false, cfg: () => settings.game,
  });
  rm.autoPump = true;
  /** @type {Map<string, {pid: string, kind: string, dev: string, exp: number}>} */
  const links = new Map();

  app.get('/api/remarkable', apiLimit, auth, wrap((req) => rm.view(req.player)));
  app.post('/api/remarkable/pair', authLimit, auth, wrap(async (req) => {
    const v = await rm.pair(req.player, req.body?.code);
    store.audit(req.player.name, 'remarkablePair', {});
    return v;
  }));
  app.delete('/api/remarkable', apiLimit, auth, wrap((req) => {
    if (rm.unpair(req.player)) store.audit(req.player.name, 'remarkableUnpair', {});
    return rm.view(req.player);
  }));
  app.put('/api/remarkable/prefs', apiLimit, auth, wrap((req) => rm.setPrefs(req.player, req.body)));
  app.post('/api/remarkable/test', authLimit, auth, wrap((req) => { const v = rm.test(req.player); rm.pump(); return v; }));
  app.post('/api/remarkable/preview', authLimit, auth, wrap((req) => {
    if (!rm.enabled()) throw new Error(rm.unavailable());
    const kind = req.body?.kind === 'woche' ? 'woche' : 'kurier';
    const dev = typeof req.body?.dev === 'string' ? req.body.dev : '';
    const t = randomBytes(18).toString('base64url');
    for (const [k, x] of links) if (x.exp < Date.now() || x.pid === req.player.id) links.delete(k);
    links.set(t, { pid: req.player.id, kind, dev, exp: Date.now() + PREVIEW_TTL });
    return { url: `/rm/vorschau/${t}.pdf` };
  }));

  // Vorschau im Browser: einmaliger Schlüssel im Pfad (wie /cal/…: kein Protokoll schreibt ihn)
  app.get('/rm/vorschau/:file', async (req, res) => {
    const m = /^([A-Za-z0-9_-]{20,40})\.pdf$/.exec(String(req.params.file ?? ''));
    const x = m && links.get(m[1]);
    if (!x || x.exp < Date.now()) return res.status(404).set('Cache-Control', 'no-store').type('text/plain; charset=utf-8').send('Vorschau abgelaufen – bitte in den Einstellungen erneut öffnen.');
    links.delete(m[1]);
    const p = game.players.get(x.pid);
    if (!p) return res.status(404).type('text/plain; charset=utf-8').send('Nicht gefunden');
    try {
      const r = await rm.preview(p, x.kind, x.dev);
      // PDF-Anzeige des Browsers: die Seiten-CSP (object-src 'none' …) gilt für HTML, nicht für dieses Dokument
      res.removeHeader('Content-Security-Policy');
      res.removeHeader('X-Frame-Options');
      res.set({
        'Content-Type': 'application/pdf', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow',
        'Content-Disposition': `inline; filename="${r.name.replace(/[^\w .-]/g, '_')}.pdf"`,
      });
      res.send(r.pdf);
    } catch (e) {
      res.status(e?.status === 429 ? 429 : 503).set('Cache-Control', 'no-store').type('text/plain; charset=utf-8')
        .send(e?.status === 429 ? 'Zu viele Vorschauen – bitte kurz warten.' : 'Die Vorschau ließ sich gerade nicht erzeugen.');
      if (e?.status !== 429) console.warn('[remarkable] Vorschau:', e?.message);
    }
  });

  app.get('/api/admin/remarkable', admin, wrap(() => rm.adminView()));

  track(setInterval(() => rm.tick(), 60_000)).unref();
  track(setInterval(() => { for (const [k, x] of links) if (x.exp < Date.now()) links.delete(k); }, 300_000)).unref();
  return rm;
}
