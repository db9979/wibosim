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
// Rückkanal (Schritt 3): Formulare zum Ankreuzen, Vorschläge, Tagebuch – gehandelt wird nur nach Bestätigung
//   POST   /api/remarkable/formular {kind: ordermappe|zeichnung|tippbogen|stimmzettel|tagebuch}   senden (Tagesgrenze)
//   POST   /api/remarkable/abholen         ausgefüllte Formulare jetzt abholen (gedrosselt; sonst zyklisch ab 15 min)
//   GET    /api/remarkable/vorschlaege     Formulare und Vorschläge mit aktuellem Kurs, Kosten, Warnungen
//   POST   /api/remarkable/vorschlaege/:id/ok {values?}   EINEN Vorschlag bestätigen (erst jetzt Order/Zeichnung/Tipp/Stimme)
//   POST   /api/remarkable/vorschlaege/:id/nein           verwerfen
//   POST   /api/remarkable/vorschlaege/alle                alle klaren Vorschläge bestätigen (unklare bleiben)
//   GET    /api/remarkable/tagebuch?q=JJJJ-MM            Tagebuchseiten (SVG), Suche nach Datum
//   GET    /api/remarkable/tagebuch?woche=JJJJ-MM-TT     Seiten der Woche um diesen Tag (Montag bis Sonntag) und Wochen mit Seiten
//   GET    /api/remarkable/hinweis                       offene Vorschläge: Zahl, Stapel, Arten (remarkable/hinweis.js; Rückfall ohne WebSocket)
//   POST   /api/remarkable/test/vorschlaege              nur NODE_ENV=test und Spielleitung: Vorschläge ohne Cloud (Smoketest)
// Ohne Sitzung, nur mit der einmaligen Adresse:
//   GET    /rm/vorschau/<schlüssel>.pdf    PDF inline (einmal abrufbar); .epub (Handbuch als EPUB) als Download
// Spielleitung:
//   GET    /api/admin/remarkable           Zahlen: Kopplungen, Versand, Fehler je Art – keine Spieler, keine Geheimnisse
import { randomBytes } from 'node:crypto';
import { settings } from '../settings.js';
import { Remarkable, KINDS } from '../remarkable/service.js';
import { wrap } from '../server/security.js';
import { track } from '../server/lifecycle.js';
import { installHint } from '../remarkable/hinweis.js';   // Hinweis im Spiel: Zähler im Kopf, Einblendung, „Mein Tag“, Rückfall-Abfrage

const PREVIEW_TTL = 120_000;

export function installRemarkable(app, ctx) {
  const { game, store, limits: { apiLimit, authLimit }, auth, admin } = ctx;   // admin prüft die Sitzung selbst
  const rm = ctx.remarkable = new Remarkable(game, {
    store, enabled: () => settings.game.remarkable !== false, cfg: () => settings.game,
  });
  rm.autoPump = true;
  game.rmPaired = (pid) => settings.game.remarkable !== false && !!rm.recs.get(pid)?.box;   // Profil (game/views.js)
  installHint(app, { game, auth, admin, apiLimit }, rm);   // vor den Routen: Zähler nach jeder Entscheidung sofort neu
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
  app.post('/api/remarkable/formular', authLimit, auth, wrap((req) => { const v = rm.sendForm(req.player, String(req.body?.kind ?? '')); rm.pump(); return v; }));
  app.post('/api/remarkable/abholen', authLimit, auth, wrap((req) => { const v = rm.fetchNow(req.player); rm.pump(); return v; }));
  app.get('/api/remarkable/vorschlaege', apiLimit, auth, wrap((req) => rm.backView(req.player)));
  app.post('/api/remarkable/vorschlaege/alle', authLimit, auth, wrap((req) => {
    const r = rm.confirmAll(req.player);
    if (r.results.some((x) => x.ok)) store.audit(req.player.name, 'remarkableConfirm', { n: r.results.filter((x) => x.ok).length });
    return r;
  }));
  app.post('/api/remarkable/vorschlaege/:id/ok', authLimit, auth, wrap((req) => {
    const r = rm.confirm(req.player, String(req.params.id ?? '').slice(0, 60), req.body?.values ?? {});
    store.audit(req.player.name, 'remarkableConfirm', { n: 1 });
    return { ...r, view: rm.backView(req.player) };
  }));
  app.post('/api/remarkable/vorschlaege/:id/nein', apiLimit, auth, wrap((req) => rm.reject(req.player, String(req.params.id ?? '').slice(0, 60))));
  app.get('/api/remarkable/tagebuch', apiLimit, auth, wrap((req) => rm.diary(req.player, { q: String(req.query?.q ?? '').slice(0, 10), limit: Number(req.query?.n ?? 24), week: String(req.query?.woche ?? '').slice(0, 10) })));
  app.post('/api/remarkable/preview', authLimit, auth, wrap((req) => {
    if (!rm.enabled()) throw new Error(rm.unavailable());
    const kind = KINDS.includes(req.body?.kind) ? req.body.kind : 'kurier';
    const dev = typeof req.body?.dev === 'string' ? req.body.dev : '';
    const sym = typeof req.body?.symbol === 'string' ? req.body.symbol.trim().toUpperCase().slice(0, 16) : '';
    const ref = kind === 'mappe' && /^[A-Z0-9.]{1,16}$/.test(sym) ? sym : null;
    const t = randomBytes(18).toString('base64url');
    for (const [k, x] of links) if (x.exp < Date.now() || x.pid === req.player.id) links.delete(k);
    // Handbuch: PDF oder EPUB (Anfrage, sonst Einstellung des Spielers)
    const format = kind === 'handbuch' ? rm.handbuchFormat(req.player, req.body?.format) : 'pdf';
    links.set(t, { pid: req.player.id, kind, dev, ref, format, exp: Date.now() + PREVIEW_TTL });
    return { url: `/rm/vorschau/${t}.${format}` };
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
      const r = await rm.preview(p, x.kind, x.dev, x.ref, { format: x.format });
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
