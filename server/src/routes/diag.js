// Diagnose-Export (diagnose.js, diagsections.js): Download für die Spielleitung, Kurzfassung für den Chat, schlanke
// Meldung von Browser-Fehlern und Antwortzeiten je Endpunkt (Middleware vor allen Routen).
//   GET  /api/admin/diagnose               anonymisierter Export als .json.gz (Admin, rate-begrenzt, Audit „diagnose“)
//        ?zeitraum=7|30|saison              Zeitraum der Abschnitte mit Verlauf (Standard: ganze Saison)
//   GET  /api/admin/diagnose?format=kurz   Prüfbericht als Text (≤ 15 KB) zum Kopieren
//   POST /api/clienterr                    {msg, where} – window.onerror/unhandledrejection, gedrosselt, ohne Personenbezug
//   GET  /api/admin/markthealth            Marktgesundheit (markthealth.js): Kennzahlen mit Ampel, 30-Tage-Verlauf, heute (Admin)
import { settings } from '../settings.js';
import { VERSION } from '../version.js';
import { buildDiagnose, gzipExport, exportName } from '../diagnose.js';
import { shortText } from '../diagreport.js';
import '../diagsections.js';
import { wrap } from '../server/security.js';

/** Antwortzeiten je Route (Muster statt Adresse, also ohne IDs) – vor den Routen einhängen */
export function httpTimer(getGame) {
  return (req, res, next) => {
    if (!req.path.startsWith('/api/') && req.path !== '/mcp') return next();
    const t0 = performance.now();
    res.on('finish', () => {
      try {
        const route = req.route?.path ? `${req.method} ${req.baseUrl ?? ''}${req.route.path}` : `${req.method} (ohne Route)`;
        getGame()?.diag?.onHttp(route, performance.now() - t0, res.statusCode);
      } catch { /* nur Statistik */ }
    });
    next();
  };
}

export function installDiag(app, ctx) {
  const { game, store, admin, optAuth, rateLimit } = ctx;
  const diagLimit = rateLimit(4, 10 * 60_000, 'Diagnose-Export höchstens viermal in zehn Minuten – bitte kurz warten');
  const errLimit = rateLimit(30, 3_600_000, 'Zu viele Fehlermeldungen');
  app.get('/api/admin/diagnose', diagLimit, admin, (req, res) => {
    const t0 = Date.now();
    try {
      const zeitraum = ['7', '30', 'saison'].includes(String(req.query.zeitraum)) ? String(req.query.zeitraum) : 'saison';
      const { data } = buildDiagnose({ g: game, ctx, settings, zeitraum });
      const kurz = req.query.format === 'kurz';
      if (kurz) {
        const txt = shortText(data);
        store.audit(req.player.name, 'diagnose', { format: 'kurz', zeitraum, bytes: Buffer.byteLength(txt), ms: Date.now() - t0 });
        return res.type('text/plain; charset=utf-8').set('cache-control', 'no-store').send(txt);
      }
      const buf = gzipExport(data);
      store.audit(req.player.name, 'diagnose', { format: 'gzip', zeitraum, bytes: buf.length, ms: Date.now() - t0 });
      res.set({ 'content-type': 'application/gzip', 'content-disposition': `attachment; filename="${exportName(VERSION.version)}"`, 'cache-control': 'no-store' });
      res.send(buf);
    } catch (e) {
      console.warn('[diagnose]', e.message);
      res.status(500).json({ error: 'Diagnose-Export fehlgeschlagen – Details im Server-Protokoll' });
    }
  });
  // Marktgesundheit (markthealth.js): Tageskennzahlen der Kursregeln mit Ampel, ohne Diagnose-Export
  app.get('/api/admin/markthealth', admin, wrap(() => {
    if (!game.health) throw new Error('Marktgesundheit nicht verfügbar');
    return game.health.view({ now: game.clock?.now?.() ?? Date.now() });
  }));
  // Browser-Fehler: nur Text und Fundstelle (ohne Abfrageteil), keine Spieler-Kennung; Zählung im Diagnose-Export
  app.post('/api/clienterr', errLimit, optAuth, wrap((req) => {
    const msg = String(req.body?.msg ?? '').slice(0, 200);
    if (!msg) throw new Error('Meldung fehlt');
    const where = String(req.body?.where ?? '').split('?')[0].slice(0, 120);
    game.diag?.clientError(msg, where);
    return { ok: true };
  }));
}
