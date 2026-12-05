// Eigene Bilder (images.js): Hochladen, Entfernen, Melden, Auslieferung und Moderation.
//
//   GET    /img/<sha256>.<webp|png|jpg>   Bild (fester Typ, nosniff, eigene CSP, lange zwischenspeicherbar)
//   GET    /api/img/me                    eigener Stand (Avatar, Firmenlogo, Sperre, nächster Wechsel)
//   POST   /api/img/:kind                 Bild hochladen (Rohdaten, höchstens 100 KB; kind = avatar | logo)
//   DELETE /api/img/:kind                 eigenes Bild entfernen
//   POST   /api/img/report                Avatar melden {name, reason}
//   GET    /api/admin/images?list=        Warteschlange, gemeldete, sichtbare, abgelehnte Bilder
//   POST   /api/admin/images/:id          {op: approve|reject|remove|dismiss, reason}
//   POST   /api/admin/images-ban          {name, ban}
import express from 'express';
import { Images, MAX_BYTES } from '../images.js';
import { settings } from '../settings.js';
import { wrap } from '../server/security.js';

export function installImages(app, ctx) {
  const { game, auth, admin, rateLimit, hub, every } = ctx;
  const images = ctx.images = game.images = new Images({ game, cfg: () => settings.game, broadcast: hub.broadcast });
  // Rohdaten nur hier einlesen (der JSON-Parser in base.js lässt sie liegen); Grenze knapp über 100 KB, die genaue
  // Prüfung macht inspectImage
  const raw = express.raw({ type: () => true, limit: MAX_BYTES });
  const readRaw = (req, res, next) => raw(req, res, (err) => (err ? res.status(err.type === 'entity.too.large' ? 413 : 400).json({ error: err.type === 'entity.too.large' ? 'Bild zu groß (höchstens 100 KB)' : 'Ungültige Anfrage' }) : next()));
  const upLimit = rateLimit(12, 3_600_000, 'Zu viele Bilder von diesem Anschluss – bitte später erneut versuchen');
  const kindOf = (req) => { const k = String(req.params.kind ?? ''); if (k !== 'avatar' && k !== 'logo') throw new Error('Unbekannte Bildart'); return k; };

  app.get('/img/:file', (req, res) => {
    let f = null;
    try { f = images.file(req.params.file); } catch (e) { console.warn('[bilder]', e.message); }
    if (!f) return res.status(404).set('Cache-Control', 'no-store').type('text/plain').send('Nicht gefunden');
    res.set({
      'Content-Type': f.mime, 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `inline; filename="bild.${req.params.file.split('.').pop()}"`,
      'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'same-origin',
      // Inhalt hängt am Hash: sichtbare Bilder unbegrenzt zwischenspeichern, wartende (Vorschau) gar nicht
      'Cache-Control': f.ok ? 'public, max-age=31536000, immutable' : 'private, no-store',
    });
    res.end(f.data);
  });
  app.get('/api/img/me', auth, wrap((req) => images.mine(req.player)));
  app.post('/api/img/report', ctx.limits.apiLimit, auth, wrap((req) => images.report(req.player, String(req.body?.name ?? ''), String(req.body?.reason ?? ''))));
  app.post('/api/img/:kind', upLimit, auth, readRaw, wrap((req) => images.upload(req.player, kindOf(req), Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0))));
  app.delete('/api/img/:kind', ctx.limits.apiLimit, auth, wrap((req) => images.remove(req.player, kindOf(req))));

  app.get('/api/admin/images', admin, wrap((req) => images.adminList(String(req.query.list ?? 'pending'))));
  app.post('/api/admin/images/:id', admin, wrap((req) => images.adminAct(req.player, req.params.id, String(req.body?.op ?? ''), String(req.body?.reason ?? ''))));
  app.post('/api/admin/images-ban', admin, wrap((req) => images.adminBan(req.player, String(req.body?.name ?? ''), req.body?.ban !== false)));

  every(3_600_000, 'bilder-pflege', () => { try { images.cleanup(); } catch (e) { console.warn('[bilder]', e.message); } }).unref?.();
  return images;
}
