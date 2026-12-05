// Fehlerberichte („Käfer“): Ablage im Datenordner, E-Mail an die Spielleitung, Liste und Bearbeitung im Admin-Menü.
import { DATA_DIR } from '../settings.js';
import { sendMail, mailEnabled } from '../mailer.js';
import { versionLabel } from '../version.js';
import { BugReports } from '../bugreport.js';
import { wrap } from '../server/security.js';

export function installBugs(app, ctx) {
  const { store, optAuth, admin, adminMails } = ctx;
  // Fehlerberichte („Käfer“): Ablage im Datenordner + E-Mail an den Admin
  const bugs = ctx.bugs = new BugReports({
    dir: DATA_DIR, sendMail, mailEnabled,
    admins: adminMails,
    version: () => versionLabel(),
  });

  // Ratenbegrenzung je Adresse sitzt vor dem Body-Parser (routes/base.js, index.js)
  app.post('/api/bugreport', optAuth, wrap((req) => bugs.submit(req.player ?? null, req.ip, req.body ?? {})));
  app.get('/api/admin/bugs', admin, wrap(() => ({ list: bugs.list(), mailEnabled: mailEnabled() })));
  app.get('/api/admin/bugs/:id', admin, wrap((req) => bugs.get(req.params.id)));
  app.get('/api/admin/bugs/:id/screenshot', admin, (req, res) => {
    try {
      const f = bugs.screenshotPath(req.params.id);
      if (!f) return res.status(404).json({ error: 'Kein Screenshot' });
      res.sendFile(f);
    } catch (e) { res.status(404).json({ error: e.message }); }
  });
  app.post('/api/admin/bugs/:id/done', admin, wrap((req) => bugs.setDone(req.params.id, req.body?.done !== false)));
  app.delete('/api/admin/bugs/:id', admin, wrap((req) => { store.audit(req.player.name, 'deleteBug', { id: req.params.id }); return bugs.remove(req.params.id); }));
  return bugs;
}
