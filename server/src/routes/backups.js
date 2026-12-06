// Sicherungen und Datenpflege im Admin-Menü: Liste, Herunterladen, Wiederherstellen, Datenpflege (upkeep.js) und
// Sicherung außer Haus (backupsync.js).
import { wrap } from '../server/security.js';

export function installBackups(app, ctx) {
  const { game, store, upkeep, backupSync, keys, news, admin } = ctx;
  // Sicherungen: Liste, herunterladen und wiederherstellen
  app.get('/api/admin/backups', admin, wrap(() => store.backupList()));
  // Datenpflege: Größe, größte Tabellen, letzter Lauf; „Wartung jetzt“ (mit Audit-Eintrag)
  app.get('/api/admin/upkeep', admin, wrap(() => upkeep.view()));
  app.post('/api/admin/upkeep/run', admin, wrap((req) => {
    const r = upkeep.run({ by: req.player.name, force: true });
    return { run: r, view: upkeep.view() };
  }));
  // Sicherung außer Haus: Status, jetzt kopieren, Kopien gegen ihre Prüfsummen prüfen
  app.get('/api/admin/backupsync', admin, wrap(() => backupSync.view()));
  app.post('/api/admin/backupsync/run', admin, wrap(async (req) => ({ run: await backupSync.run({ by: req.player.name }), view: backupSync.view() })));
  app.post('/api/admin/backupsync/verify', admin, wrap(async () => ({ verify: await backupSync.verify(), view: backupSync.view() })));
  app.get('/api/admin/backups/:name', admin, (req, res) => {
    let file;
    try { file = store.backupPath(req.params.name); } catch (e) { return res.status(404).json({ error: e.message }); }
    store.audit(req.player.name, 'backupDownload', { file: req.params.name });
    res.download(file, req.params.name);
  });
  app.post('/api/admin/backups/restore', admin, wrap((req) => {
    const name = String(req.body?.name ?? '');
    if (String(req.body?.confirm ?? '').trim() !== 'WIEDERHERSTELLEN') throw new Error('Bitte zur Bestätigung „WIEDERHERSTELLEN“ eintippen');
    if (['running', 'ready', 'applying'].includes(ctx.prehistory.state)) ctx.prehistory.discard(req.player, 'Sicherung wird wiederhergestellt');
    store.backupPath(name);   // prüft den Namen, bevor etwas geändert wird
    game.flush(true);
    const before = store.backup(`vor-wiederherstellen-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}`);
    store.restore(name);
    game.reload();
    upkeep.reload();
    backupSync.reload();
    keys.reload(); ctx.mcp.sessions.clear();
    ctx.devices?.reload();   // Infomonitore (routes/eink.js)
    news.wireLlm();
    store.audit(req.player.name, 'backupRestore', { file: name, before });
    game.broadcast({ type: 'reload', reason: 'restore', text: 'Die Spielleitung hat eine Sicherung wiederhergestellt.' });
    return { ok: true, before, restored: name };
  }));
}
