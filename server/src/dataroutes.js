// Team Daten: alles, was Nutzungsstatistik, Umfrage und Datenschutz am Gateway (index.js) brauchen – an EINER Stelle
// eingehängt: Routen, Aktionen, Zeitgeber und der Zähl-Haken um die Aktionen.
//
//   POST /api/usage                 gebündelte Meldung des Clients (Ansichten, Reiter, Gerätetyp)
//   GET  /api/me/export             eigene Daten als JSON-Datei
//   POST /api/me/delete             eigenes Konto löschen {password, confirm}
//   GET  /datenschutz               Datenschutzhinweis (aus den Einstellungen erzeugt)
//   GET  /api/admin/data/usage      Auswertung der Nutzungsstatistik
//   GET  /api/admin/data/survey     Auswertung der Umfrage (?season=, ?flagged=1)
//   GET  /api/admin/data/survey.csv CSV-Export
//   POST /api/admin/data/survey/:id {hidden} bzw. DELETE – Freitext ausblenden/Antwort löschen
//   POST /api/admin/data/delete     Löschanfrage ausführen {name, confirm}
//   GET  /api/admin/data/export     Datenexport eines Spielers (?name=, Auskunftsanfrage)
//   Aktionen: surveyView {season}, surveyAnswer {season, fun, funText, annoy, annoyText, rating}
import { UsageStats } from './usage.js';
import { Survey } from './survey.js';
import { deleteAccount, checkSelfDelete, scrubAfterDelete, exportData, policyHtml, purgeBugs, DELETED_NAME } from './privacy.js';
import { settings } from './settings.js';
import { VERSION } from './version.js';

const fileName = (s) => String(s).replace(/[^A-Za-z0-9_.-]+/g, '_').slice(0, 40) || 'spieler';

/**
 * @param {{app: import('express').Express, game: any, store: any, auth: any, admin: any, wrap: any, ACTIONS: Record<string, Function>,
 *   READ_ONLY: Set<string>, MAINT_OK: Set<string>, onlineIds: () => string[], limits: {auth: any, api: any}, bugDir?: string, every: Function}} o
 */
export function installData({ app, game, store, auth, admin, wrap, ACTIONS, READ_ONLY, MAINT_OK, onlineIds, limits, bugDir = null, every }) {
  const cfg = () => settings.game;
  const usage = new UsageStats({ db: () => store.db, cfg, markDirty: (p) => game.markDirty(p) });
  const survey = new Survey({ db: () => store.db, cfg, metaGet: (k) => store.metaGet(k), metaPut: (k, v) => store.metaPut(k, v) });
  game.datUsage = usage;
  game.datSurvey = survey;
  const ctx = () => ({ current: game.season.n, hasReview: (pid, s) => { try { return !!store.seasonReview(pid, s); } catch { return false; } } });

  // ------------------------------------------------ Aktionen zählen (nach erfolgreicher Ausführung)
  for (const name of Object.keys(ACTIONS)) {
    const fn = ACTIONS[name];
    ACTIONS[name] = (p, m) => {
      const r = fn(p, m);
      try { usage.action(p, name, m, game); } catch (e) { console.warn('[statistik]', e.message); }
      return r;
    };
  }
  const knownActions = Object.keys(ACTIONS);
  ACTIONS.surveyView = (p, m) => ({ survey: survey.view(p, m?.season, ctx()) });
  ACTIONS.surveyAnswer = (p, m) => {
    if (!p) throw new Error('Bitte anmelden');
    return { survey: { ...survey.answer(p, m?.season, m ?? {}, ctx()), done: true } };
  };
  READ_ONLY.add('surveyView');

  // ------------------------------------------------ Admin-Löschung über die Spielerliste: ebenfalls gründlich aufräumen
  const adminAction = game.adminAction.bind(game);
  game.adminAction = (actor, action, opts = {}) => {
    if (action !== 'delete' || actor?.id === 'datenschutz') return adminAction(actor, action, opts);
    const p = opts.id ? game.players.get(opts.id) : null;
    const before = p && !p.rival ? { pid: p.id, name: p.name } : null;
    const r = adminAction(actor, action, opts);
    if (before && !game.players.has(before.pid)) {
      try { scrubAfterDelete(game, { ...before, placeholder: cfg().datDeletedName || DELETED_NAME, bugDir }); } catch (e) { console.warn('[datenschutz]', e.message); }
    }
    return r;
  };

  // ------------------------------------------------ Client-Meldungen
  app.post('/api/usage', limits.api, auth, wrap((req) => usage.report(req.player, req.body ?? {})));
  MAINT_OK.add('usage');

  // ------------------------------------------------ Eigene Daten
  const sendJson = (res, name, data) => {
    res.set({ 'Content-Disposition': `attachment; filename="wibosim-daten-${fileName(name)}.json"`, 'Cache-Control': 'no-store' });
    res.type('application/json').send(JSON.stringify(data, null, 2));
  };
  app.get('/api/me/export', limits.auth, auth, (req, res) => {
    try { sendJson(res, req.player.name, exportData(game, req.player, { bugDir })); } catch (e) { console.error('[datenexport]', e); res.status(500).json({ error: 'Export fehlgeschlagen' }); }
  });
  app.post('/api/me/delete', limits.auth, auth, wrap(async (req) => {
    const p = req.player;
    await checkSelfDelete(game, p, { password: req.body?.password, confirm: req.body?.confirm });
    if (!game.players.has(p.id)) throw new Error('Konto nicht gefunden');
    const r = deleteAccount(game, p, { by: null, bugDir });
    console.log(`[datenschutz] Konto auf eigenen Wunsch gelöscht (${Object.entries(r.removed).map(([k, n]) => `${k}: ${n}`).join(', ')})`);
    return { ok: true };
  }));

  // ------------------------------------------------ Datenschutzhinweis
  app.get('/datenschutz', (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.type('html').send(policyHtml({ game: settings.game, news: settings.news, smtp: settings.smtp, upkeep: settings.upkeep, backupKeep: store.keep, version: VERSION.version }));
  });

  // ------------------------------------------------ Admin
  app.get('/api/admin/data/usage', admin, wrap(() => usage.view({ actions: knownActions })));
  app.get('/api/admin/data/survey', admin, wrap((req) => survey.admin(req.query.season, { showFlagged: req.query.flagged === '1' })));
  app.get('/api/admin/data/survey.csv', admin, (req, res) => {
    try {
      const s = Math.trunc(Number(req.query.season));
      if (!Number.isFinite(s)) return res.status(400).json({ error: 'Saison fehlt' });
      store.audit(req.player.name, 'surveyExport', { season: s });
      res.set({ 'Content-Disposition': `attachment; filename="wibosim-umfrage-saison-${s}.csv"`, 'Cache-Control': 'no-store' });
      res.type('text/csv; charset=utf-8').send(survey.csv(s, { withFlagged: req.query.flagged === '1' }));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/admin/data/survey/:id', admin, wrap((req) => { survey.setHidden(req.params.id, req.body?.hidden !== false); return { ok: true }; }));
  app.delete('/api/admin/data/survey/:id', admin, wrap((req) => { survey.remove(req.params.id); store.audit(req.player.name, 'surveyDelete', { id: Number(req.params.id) }); return { ok: true }; }));
  const findPlayer = (name) => {
    const n = String(name ?? '').trim().toLowerCase();
    const p = [...game.players.values()].find((q) => q.name.toLowerCase() === n);
    if (!p) throw new Error('Spieler nicht gefunden');
    return p;
  };
  app.post('/api/admin/data/delete', admin, wrap((req) => {
    const p = findPlayer(req.body?.name);
    if (String(req.body?.confirm ?? '').trim() !== p.name) throw new Error('Zur Bestätigung den Spielernamen genau eingeben');
    if (p.id === req.player.id) throw new Error('Das eigene Konto löschst du über Profil & Einstellungen');
    deleteAccount(game, p, { by: req.player.name, bugDir });
    return { ok: true };
  }));
  app.get('/api/admin/data/export', admin, (req, res) => {
    try {
      const p = findPlayer(req.query.name);
      store.audit(req.player.name, 'dataExport', { player: p.name });
      sendJson(res, p.name, exportData(game, p, { bugDir }));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.get('/api/admin/data/info', admin, wrap(() => ({
    stats: settings.game.datStats !== false, survey: settings.game.datSurvey !== false, selfDelete: settings.game.datSelfDelete !== false,
    operator: !!String(settings.game.datOperator ?? '').trim(), contact: !!String(settings.game.datContact ?? '').trim(),
  })));

  // ------------------------------------------------ Zeitgeber: Sitzungen (jede Minute), Schreiben und Aufbewahrung
  let lastFlush = Date.now();
  every(60_000, 'statistik', () => {
    usage.sweep(onlineIds());
    if (Date.now() - lastFlush > 6 * 3_600_000) { lastFlush = Date.now(); usage.flush(); }
  }).unref?.();
  every(3_600_000, 'datenschutz-fristen', () => {
    survey.purge(game.season.n);
    const n = purgeBugs(bugDir, Number(settings.game.datBugDays) || 0);
    if (n) console.log(`[datenschutz] ${n} alte Fehlerberichte gelöscht`);
  }).unref?.();

  return { usage, survey, flush: () => usage.flush() };
}
