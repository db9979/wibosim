// reMarkable (remarkable/service.js): Kopplung über die reMarkable-Cloud, Morgenausgabe, Wochenplan und weitere Unterlagen
// (Abendbericht, Wochenbericht, Analystenmappe, Börsenprospekt, HV-Einladung, Vorstandsmappe als PDF, Handbuch als EPUB).
//
// Spieler (Sitzung):
//   GET    /api/remarkable                 Zustand, Einstellungen, Geräte – nie Token oder Fehlertexte von rmapi
//   POST   /api/remarkable/pair  {code}    Einmalcode (8 Zeichen, my.remarkable.com) → Kopplung (gedrosselt)
//   DELETE /api/remarkable                 Kopplung lösen (Token und Einstellungen gelöscht)
//   PUT    /api/remarkable/prefs {kurier|woche|abend|wochenbericht: {on, time}, mappe: {auto}, prospekt|hv: {on},
//                                     vorstand: {on, monthly}, dev, keep, limit}
//   POST   /api/remarkable/test            aktuelle Morgenausgabe sofort senden (gedrosselt)
//   POST   /api/remarkable/send {kind: mappe, symbol} | {kind: handbuch}   auf Knopfdruck (zählt zur Tagesgrenze; 429 darüber)
//   POST   /api/remarkable/preview {kind, dev?, symbol?} → {url}: einmalige Adresse (2 Minuten) für die Vorschau im Browser
//                                     (symbol: Aktie der Analystenmappe; Handbuch: EPUB zum Herunterladen)
// Ohne Sitzung, nur mit der einmaligen Adresse:
//   GET    /rm/vorschau/<schlüssel>.pdf    PDF inline (einmal abrufbar); .epub als Download
// Spielleitung:
//   GET    /api/admin/remarkable           Zahlen: Kopplungen, Versand, Fehler je Art – keine Spieler, keine Geheimnisse
import { randomBytes } from 'node:crypto';
import { settings } from '../settings.js';
import { Remarkable, KINDS } from '../remarkable/service.js';
import { wrap } from '../server/security.js';
import { track } from '../server/lifecycle.js';

const PREVIEW_TTL = 120_000;

export function installRemarkable(app, ctx) {
  const { game, store, limits: { apiLimit, authLimit }, auth, admin } = ctx;   // admin prüft die Sitzung selbst
  const rm = ctx.remarkable = new Remarkable(game, {
    store, enabled: () => settings.game.remarkable !== false, cfg: () => settings.game,
  });
  rm.autoPump = true;
  /** @type {Map<string, {pid: string, kind: string, dev: string, ref: string|null, exp: number}>} */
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
  app.post('/api/remarkable/send', authLimit, auth, wrap((req) => {
    const kind = String(req.body?.kind ?? '');
    const v = rm.send(req.player, { kind, symbol: typeof req.body?.symbol === 'string' ? req.body.symbol : '' });
    rm.pump();
    return v;
  }));
  app.post('/api/remarkable/preview', authLimit, auth, wrap((req) => {
    if (!rm.enabled()) throw new Error(rm.unavailable());
    const kind = KINDS.includes(req.body?.kind) ? req.body.kind : 'kurier';
    const dev = typeof req.body?.dev === 'string' ? req.body.dev : '';
    const sym = typeof req.body?.symbol === 'string' ? req.body.symbol.trim().toUpperCase().slice(0, 16) : '';
    const ref = kind === 'mappe' && /^[A-Z0-9.]{1,16}$/.test(sym) ? sym : null;
    const t = randomBytes(18).toString('base64url');
    for (const [k, x] of links) if (x.exp < Date.now() || x.pid === req.player.id) links.delete(k);
    links.set(t, { pid: req.player.id, kind, dev, ref, exp: Date.now() + PREVIEW_TTL });
    return { url: `/rm/vorschau/${t}.${kind === 'handbuch' ? 'epub' : 'pdf'}` };
  }));

  // Vorschau im Browser: einmaliger Schlüssel im Pfad (wie /cal/…: kein Protokoll schreibt ihn)
  app.get('/rm/vorschau/:file', async (req, res) => {
    const m = /^([A-Za-z0-9_-]{20,40})\.(pdf|epub)$/.exec(String(req.params.file ?? ''));
    const x = m && links.get(m[1]);
    if (!x || x.exp < Date.now()) return res.status(404).set('Cache-Control', 'no-store').type('text/plain; charset=utf-8').send('Vorschau abgelaufen – bitte in den Einstellungen erneut öffnen.');
    links.delete(m[1]);
    const p = game.players.get(x.pid);
    if (!p) return res.status(404).type('text/plain; charset=utf-8').send('Nicht gefunden');
    try {
      const r = await rm.preview(p, x.kind, x.dev, x.ref);
      const epub = r.ext === 'epub';
      // PDF-Anzeige des Browsers: die Seiten-CSP (object-src 'none' …) gilt für HTML, nicht für dieses Dokument
      res.removeHeader('Content-Security-Policy');
      res.removeHeader('X-Frame-Options');
      res.set({
        'Content-Type': epub ? 'application/epub+zip' : 'application/pdf', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow',
        'Content-Disposition': `${epub ? 'attachment' : 'inline'}; filename="${r.name.replace(/[^\w .-]/g, '_')}.${epub ? 'epub' : 'pdf'}"`,
      });
      res.send(r.pdf);
    } catch (e) {
      const st = e?.status === 429 ? 429 : e?.status === 404 || e?.status === 400 ? 404 : 503;
      res.status(st).set('Cache-Control', 'no-store').type('text/plain; charset=utf-8')
        .send(st === 429 ? 'Zu viele Vorschauen – bitte kurz warten.' : st === 404 ? String(e.message ?? 'Für diese Unterlage gibt es gerade keine Daten.') : 'Die Vorschau ließ sich gerade nicht erzeugen.');
      if (st === 503) console.warn('[remarkable] Vorschau:', e?.message);
    }
  });

  app.get('/api/admin/remarkable', admin, wrap(() => rm.adminView()));

  track(setInterval(() => rm.tick(), 60_000)).unref();
  track(setInterval(() => { for (const [k, x] of links) if (x.exp < Date.now()) links.delete(k); }, 300_000)).unref();
  return rm;
}
