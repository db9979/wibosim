// Freunde einladen und teilbare Adressen: /e/CODE, /firma/SYM, Prüfung einer Einladung, eigene Einladungen,
// Einladung per E-Mail und die Abmeldeseite für Empfänger.
import express from 'express';
import { wrap } from '../server/security.js';

export function installInvites(app, ctx) {
  const { game, store, rateLimit, limits: { apiLimit }, auth, playerAllowed, ALLOWED_ORIGINS } = ctx;

  // Freunde einladen (Link /e/CODE, Prüfung für die Willkommenskarte, eigene Einladungen, Einladung per E-Mail, Abmeldung)
  // nur für die Anzeige im eigenen Client (Mails nutzen ausschließlich die eingestellte Adresse des Spiels, siehe invites.mailBase)
  const originOf = (req) => {
    const own = `${req.protocol}://${req.get('host')}`;
    const o = req.get('origin');
    if (!o) return own;
    try { return ALLOWED_ORIGINS.includes(o) || new URL(o).host === req.get('host') ? o : own; } catch { return own; }
  };
  const inviteCheckLimit = rateLimit(30, 60_000, 'Zu viele Prüfungen – bitte kurz warten');
  const inviteMailLimit = rateLimit(20, 3_600_000, 'Zu viele Einladungen von diesem Anschluss – bitte später erneut versuchen');
  // Teilbare Adresse eines Firmenporträts: /firma/NVLT → /#firma/NVLT (portrait.js im Client)
  app.get('/firma/:sym', (req, res) => res.redirect(302, `/#firma/${encodeURIComponent(String(req.params.sym).toUpperCase().replace(/[^A-Z0-9.-]/g, '').slice(0, 16))}`));
  app.get('/e/:code', (req, res) => res.redirect(302, `/?einladung=${encodeURIComponent(String(req.params.code).slice(0, 40))}`));
  app.get('/api/invite/:code', inviteCheckLimit, wrap((req) => game.invites.publicCheck(req.params.code)));
  app.get('/api/invites', apiLimit, auth, wrap((req) => game.invites.mine(req.player, originOf(req))));
  app.post('/api/invites/mail', inviteMailLimit, auth, wrap(async (req) => {
    if (!playerAllowed(req.player.id)) throw new Error('Zu viele Anfragen – bitte langsamer');
    const r = await game.invites.sendInvite(req.player, { to: req.body?.to, message: req.body?.message }, originOf(req));
    game.flush(true);
    return r;
  }));
  const optoutPage = (title, body, form = '') => `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} – WiBoSim</title><link rel="stylesheet" href="/style.css"></head>
  <body class="plain-page"><main class="card" style="max-width:520px;margin:12vh auto;padding:24px"><h1 style="margin-top:0">${title}</h1><p>${body}</p>${form}<p class="muted small">WiBoSim ist ein Börsenspiel mit Spielgeld – alle Unternehmen und Institutionen sind erfunden.</p></main></body></html>`;
  const optoutToken = (req) => String(req.query.t ?? req.body?.t ?? '').slice(0, 200);
  app.get('/einladung/abmelden', inviteCheckLimit, (req, res) => {
    const t = optoutToken(req);
    if (!game.invites.verifyOptout(t)) return res.status(400).type('html').send(optoutPage('Link ungültig', 'Dieser Abmeldelink ist unvollständig oder ungültig. Bitte den Link aus der Mail vollständig kopieren.'));
    res.type('html').send(optoutPage('Keine Einladungen mehr?', 'Mit einem Klick bekommt diese Adresse nie wieder eine Einladung zu WiBoSim – egal von wem.',
      `<form method="post" action="/einladung/abmelden?t=${encodeURIComponent(t)}"><button type="submit" class="btn">Keine Einladungen mehr an diese Adresse</button></form>`));
  });
  app.post('/einladung/abmelden', inviteCheckLimit, express.urlencoded({ extended: false, limit: '2kb' }), (req, res) => {
    if (!game.invites.optout(optoutToken(req))) return res.status(400).type('html').send(optoutPage('Link ungültig', 'Dieser Abmeldelink ist ungültig.'));
    store.audit('Einladungen', 'inviteOptout', {});
    res.type('html').send(optoutPage('Abgemeldet', 'Erledigt: An diese Adresse werden keine Einladungen mehr verschickt. Die Adresse selbst wird dabei nicht gespeichert, nur ein nicht umkehrbarer Prüfwert.'));
  });

}
