// Admin-Menü (Spielleitung): Einladungen, Übersicht, Nachrichten und Sprachmodell, Feeds, Energiedaten, gemeldete
// Nachrichten, Einstellungen, Protokoll, Admin-Aktionen, Neuaufsetzen der Börse, Testmail und Bot-Erkennung.
// Weitere Admin-Routen liegen bei ihrem Bereich: Sicherungen (backups.js), Fehlerberichte (bugs.js), Leitstand
// (opsdesk.js), KI-Schlüssel (mcp.js) sowie in syswatch.js, updgate.js, dataroutes.js und experience.js.
import { settings, updateSettings, publicSettings, httpUrl } from '../settings.js';
import { VERSION, versionLabel } from '../version.js';
import { sendMail, mailEnabled, testMail } from '../mailer.js';
import { morningMail, dailyMail } from '../reports.js';
import { BOT_SIGNALS } from '../botguard.js';
import { SECTORS } from '../world.js';
import { scenarioList } from '../scenarios.js';
import { checkFeeds } from '../news.js';
import { analyze as analyzeNews, REGIONS } from '../newsanalysis.js';
import { wiboFor } from '../wibonews.js';
import { cleanFeedRegions } from '../feeds.js';
import { listModels } from '../llmmodels.js';
import { expAdminRoutes } from '../experience.js';
import { wrap } from '../server/security.js';

/** gleiche Adresse? (Groß-/Kleinschreibung von Schema und Host, abschließender Schrägstrich egal) */
export function sameUrl(a, b) {
  try {
    const x = new URL(String(a ?? '').trim()), y = new URL(String(b ?? '').trim());
    const norm = (u) => `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}${u.search}`;
    return norm(x) === norm(y);
  } catch { return false; }
}

export function installAdmin(app, ctx) {
  const { game, store, news, guard, updateCheck, backupSync, energyFeed, admin, hub: { clients, metrics, sendTo } } = ctx;
  // Admin
  app.get('/api/admin/invites', admin, wrap(() => ({ stats: game.invites.stats(), codes: game.invites.codes() })));
  app.post('/api/admin/invites', admin, wrap((req) => {
    const op = String(req.body?.op ?? '');
    if (op === 'create') game.invites.createCode(req.player, { uses: req.body?.uses, note: req.body?.note });
    else if (op === 'revoke') game.invites.revokeCode(req.player, String(req.body?.code ?? ''));
    else throw new Error('Unbekannte Aktion');
    return { stats: game.invites.stats(), codes: game.invites.codes() };
  }));
  app.get('/api/admin/overview', admin, wrap(() => ({
    players: game.adminPlayers(), online: clients.size, season: game.season, day: game.day, phase: game.phaseView(),
    macro: game.econ.publicMacro(), cases: game.cases.slice(0, 100), symbols: game.listed().map((s) => s.symbol), delisted: game.delist.view().history, splits: game.splits.adminView(),
    stockSymbols: [...game.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted).map((s) => s.symbol), scenarios: scenarioList(),
    scenario: game.season.scenario, government: game.gov.view(), corporate: { offers: game.corp.offers.map((o) => game.corp.offerView(o)), trials: game.corp.trials },
    corpActions: { spinoff: game.spinoff.adminView(), merger: game.merger.adminView() },
    mailEnabled: mailEnabled(), sectors: Object.fromEntries(Object.entries(SECTORS).map(([k, v]) => [k, v.name])),
    uptime: process.uptime(), memoryMb: Math.round(process.memoryUsage().rss / 1e6), backups: store.backups(), backupList: store.backupList(), dailyBackup: store.lastDaily ?? null,
    comments: store.recentComments(50), tickMs: metrics.tickMs, newsAnalysis: news.status(),
    version: { ...VERSION, label: versionLabel() }, update: updateCheck.state, rivals: game.rivals.view(),
    invites: game.invites.stats(), dayDates: game.dayDates(), sysWarnings: backupSync.warnings(),
    stories: game.story.adminView(),   // Firmengeschichten (story.js): Liste für „Geschichte neu schreiben“
  })));
  app.post('/api/admin/updatecheck', admin, wrap(() => updateCheck.check()));
  // Probeauswertung einer Schlagzeile (Regelwerk und – falls eingerichtet – Sprachmodell) zum Vergleich
  app.post('/api/admin/newstest', admin, wrap(async (req) => {
    const title = String(req.body?.title ?? '').trim().slice(0, 300);
    if (!title) throw new Error('Schlagzeile fehlt');
    const desc = String(req.body?.desc ?? '').slice(0, 800);
    // optional: Standardregion einer Quelle (feeds.js) – zeigt die Reihenfolge Schlagwort > Modell > Quelle > Inland
    const source = Object.hasOwn(REGIONS, String(req.body?.source ?? '')) ? String(req.body.source) : null;
    const a = news.llm ?? news.makeLlm();
    const t0 = Date.now();
    const model = a ? await a.analyze(title, desc, { source }) : null;
    const rules = analyzeNews(title, desc, { source });
    // Wiborien-Fassung nach Regeln (wibonews.js): übertragen, Lagemeldung oder unsichtbar
    const w = wiboFor(title, rules);
    return { rules, llm: model, llmMs: a ? Date.now() - t0 : null, llmError: a && !model ? a.stats.lastError : null, status: news.status(),
      wibo: { kind: w.kind, why: w.why, title: w.title ?? null, text: w.text ?? null, source: w.source ?? null } };
  }));
  // Echte Meldungen: Original und Wiborien-Fassung nebeneinander (nur Admin; Spieler sehen nur die Fassung)
  app.get('/api/admin/wibonews', admin, wrap(() => game.wibo?.adminView(150) ?? { stats: {}, items: [] }));
  // Modelle des Sprachmodell-Servers zur Auswahl im Admin-Menü; Endpunkt/Schlüssel aus dem Formular (noch ungespeichert) oder gespeichert
  app.get('/api/admin/llm/status', admin, wrap(async () => game.llm.status()));
  app.post('/api/admin/llm/reset', admin, wrap(async (req) => { game.llm.resetBreaker(); store.audit(req.player.name, 'llmReset', {}); return game.llm.status(); }));
  app.post('/api/admin/llm/models', admin, wrap(async (req) => {
    const n = settings.news;
    const url = String(req.body?.url ?? '').trim() || n.llmUrl;
    const key = String(req.body?.key ?? '');
    // gespeicherter Schlüssel nur an die gespeicherte Adresse (Sicherheitsprüfung L2) – für eine andere Adresse zählt
    // nur ein im Formular eingegebener Schlüssel, sonst geht die Anfrage ohne Schlüssel hinaus
    const typed = key && !/^•+$/.test(key) ? key : '';
    return listModels({ url, apiKey: typed || (sameUrl(url, n.llmUrl) ? n.llmKey : ''), timeoutMs: 8000 });
  }));
  // Feeds prüfen: jeden Feed einmal abrufen und mit dem Regelwerk auswerten – ohne Kursimpulse (nur Anzeige im Admin-Menü).
  // Eine Prüfung zur Zeit; Ergebnisse der letzten 2 Minuten werden wiederverwendet (news.js → checkFeeds).
  let feedCheckRunning = false;
  app.post('/api/admin/feedcheck', admin, wrap(async (req) => {
    const urls = [...new Set([].concat(req.body?.urls ?? []).map((u) => String(u).trim().slice(0, 500)))].filter(httpUrl).slice(0, 60);
    if (!urls.length) throw new Error('Keine gültigen Feed-Adressen');
    if (feedCheckRunning) throw new Error('Eine Prüfung läuft bereits – bitte kurz warten');
    feedCheckRunning = true;
    // Standardregionen eigener Feeds: noch ungespeicherte aus dem Formular (geprüft) vor den gespeicherten
    const regions = { ...settings.news.feedRegions, ...cleanFeedRegions(req.body?.regions ?? null, { isUrl: httpUrl }) };
    try { return await checkFeeds(urls, { regions }); } finally { feedCheckRunning = false; }
  }));
  // Energiedaten: Status je Quelle, Kennzahlen und Wirkung; „Jetzt abrufen“ (höchstens einmal je Minute)
  // Logo-Pool der Börsenneulinge: Übersicht (Umweisen läuft als Admin-Aktion „mark“ mit Audit-Eintrag)
  app.get('/api/admin/marks', admin, wrap(() => game.marks.view()));
  app.get('/api/admin/firms', admin, wrap(() => game.firm.adminView()));   // Spielerfirmen (firm.js): Übersicht; Beenden als Admin-Aktion „firmClose“
  app.get('/api/admin/evt', admin, wrap(() => game.evt.adminView()));   // Sonderereignisse: Plan, Wochenend-Turnier, Finalwoche
  // Produkte & Forschung der Computerfirmen und Zuordnung echter Firmenmeldungen (Schlagzeile → platziertes Ereignis)
  app.get('/api/admin/npcevents', admin, wrap(() => ({ products: game.npcProd?.adminView?.() ?? null, rss: game.npcRss?.adminView?.() ?? null })));
  expAdminRoutes(app, { admin, wrap, game, audit: (who, what, d) => store.audit(who, what, d) });   // Leserbriefe (letters.js)
  app.get('/api/admin/energy', admin, wrap(() => ({ energy: game.energy.adminView(), feed: energyFeed.statusView() })));
  let energyManualAt = 0;
  app.post('/api/admin/energy/fetch', admin, wrap(async (req) => {
    if (!settings.energy.enabled) throw new Error('Energiedaten sind abgeschaltet (Einstellungen → Energiedaten)');
    if (Date.now() - energyManualAt < 60_000 && !energyFeed.pending) throw new Error('Bitte eine Minute bis zum nächsten Abruf warten');
    energyManualAt = Date.now();
    store.audit(req.player.name, 'energyFetch', {});
    await energyFeed.poll();
    game.flush(true);
    return { energy: game.energy.adminView(), feed: energyFeed.statusView() };
  }));
  // Gemeldete Nachrichten zwischen Spielern: prüfen und entscheiden
  app.get('/api/admin/dmreports', admin, wrap((req) => ({ list: game.msgs.adminReports(req.query.done !== '1') })));
  app.post('/api/admin/dmreports/:id', admin, wrap((req) => {
    const action = String(req.body?.action ?? '');
    const r = game.msgs.adminResolve(req.params.id, action);
    store.audit(req.player.name, 'dmReport', { id: Number(req.params.id), action });
    return r;
  }));
  app.get('/api/admin/settings', admin, wrap(() => ({ ...publicSettings(), feedLive: news.feed?.statusView() ?? null })));
  app.put('/api/admin/settings', admin, wrap((req) => {
    const r = updateSettings(req.body ?? {});
    store.audit(req.player.name, 'settings', { changed: r.changed });
    if (r.changed.some((k) => k.startsWith('news.'))) news.start();
    if (r.changed.some((k) => k.startsWith('energy.'))) energyFeed.restart();
    return { ...publicSettings(), feedLive: news.feed?.statusView() ?? null, changed: r.changed };
  }));
  app.get('/api/admin/audit', admin, wrap(() => store.auditLog(300)));
  // Karriere eines Spielers (career.js): Saisons, Punkte je Baustein, Korrekturen; Korrektur über Aktion „careerAdjust“
  app.get('/api/admin/career/:id', admin, wrap((req) => game.career.adminView(game.players.get(String(req.params.id)))));
  app.post('/api/admin/action', admin, wrap((req) => {
    const detail = game.adminAction(req.player, String(req.body?.action ?? ''), req.body ?? {});
    game.flush(true);
    return { ok: true, detail };
  }));
  // Börse neu aufsetzen (mit Vorgeschichte): Status/Fortschritt (Polling), Start/Neu würfeln, Verwerfen, Übernehmen
  app.get('/api/admin/prehistory', admin, wrap(() => ctx.prehistory.view()));
  app.post('/api/admin/prehistory', admin, wrap((req) => {
    const op = String(req.body?.op ?? '');
    const confirm = String(req.body?.confirm ?? '');
    if (op === 'start') return ctx.prehistory.start(req.player, { confirm, mood: String(req.body?.mood ?? '') });
    if (op === 'discard') return ctx.prehistory.discard(req.player);
    if (op === 'apply') { const detail = ctx.prehistory.apply(req.player, { confirm, dissolveFirms: req.body?.dissolveFirms === true }); return { ...ctx.prehistory.view(), applied: detail }; }
    throw new Error('Unbekannte Aktion');
  }));

  app.post('/api/admin/testmail', admin, async (req, res) => {
    const to = String(req.body?.to || req.player.email || '').trim().slice(0, 200);
    const kind = req.body?.kind;
    if (kind === 'morning' || kind === 'daily') {
      if (!mailEnabled()) return res.json({ ok: false, error: 'E-Mail ist nicht eingerichtet.', to });
      const mail = kind === 'morning' ? morningMail(game, req.player) : dailyMail(game, req.player);
      const ok = await sendMail(to, `${kind === 'morning' ? 'Morgenbriefing' : 'Tagesbericht'} Handelstag ${game.day} (Beispiel)`, '', { mail });
      return res.json(ok ? { ok, to, from: settings.smtp.user } : { ok: false, error: 'Versand fehlgeschlagen – erst eine normale Testmail senden, die erklärt die Ursache.', to });
    }
    res.json({ ok: false, ...await testMail(to), to });
  });
  // Bot-Erkennung im Admin-Menü
  app.get('/api/admin/bots', admin, wrap(() => ({
    list: [...game.players.values()].filter((p) => !p.rival && (p.botOk || (p.bot && guard.view(p)?.score > 0))).map((p) => ({ id: p.id, name: p.name, banned: !!p.banned, online: game.isOnline?.(p.id) ?? false, ...guard.view(p) ?? { score: 0, level: 'ok', signals: [] }, ok: !!p.botOk })).sort((a, b) => b.score - a.score),
    log: guard.log.slice(0, 50), signals: Object.fromEntries(Object.entries(BOT_SIGNALS).map(([k, v]) => [k, v.label])),
    enabled: settings.game.botDetect, action: settings.game.botAction, threshold: settings.game.botThreshold,
  })));
  app.post('/api/admin/bots/:id', admin, wrap((req) => {
    const p = game.players.get(req.params.id);
    guard.admin(p, String(req.body?.action ?? ''));
    store.audit(req.player.name, String(req.body?.action), { player: p.name });
    if (req.body?.action !== 'botWatch') sendTo(p.id, { type: 'humanCheck', nonce: null });
    return { ok: true };
  }));
}
