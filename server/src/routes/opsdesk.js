// KI-Leitstand im Admin-Menü (opsdesk.js): KI-Status, Verbindungstest, Probelauf je Zweck, Tageszusammenfassung
// und Ankündigungsentwürfe.
import { settings } from '../settings.js';
import { OpsDesk, collectFacts } from '../opsdesk.js';
import { styleView, KI_STYLE_FUNCS } from '../kistyle.js';
import { wrap } from '../server/security.js';

export function installOpsDesk(app, ctx) {
  const { game, store, news, guard, bugs, every, admin, hub: { metrics } } = ctx;
  // ------------------------------------------------------------ Leitstand (opsdesk.js): KI-Status, Verbindungstest,
  // Tageszusammenfassung und Ankündigungsentwürfe. Vorlage sofort, Modelltext kommt asynchron nach (Client fragt nach).
  const ops = ctx.ops = new OpsDesk({
    hub: game.llm, cfg: () => settings.game,
    facts: () => collectFacts({ game, bugs, guard, metrics, memoryMb: process.memoryUsage().rss / 1e6 }),
    store,   // Zusammenfassung und Entwürfe überstehen einen Neustart
    game,    // Gedächtnis der Offline-Textmaschine (Wortlaut ohne Modell)
  });
  every(60_000, 'leitstand', () => ops.auto(game.market.phase)).unref();
  const opsView = () => ({ ...ops.view(), status: game.llm.status(), model: news.llm ? settings.news.llmModel : null, style: styleView(settings.game) });
  // Probelauf: Beispielanfrage eines Zwecks direkt ans Modell (am Budget vorbei, ein Probelauf gleichzeitig, Audit llmProbe)
  app.post('/api/admin/llm/probe', admin, wrap(async (req) => {
    const purpose = String(req.body?.purpose ?? '').slice(0, 40);
    if (!game.llm.purposes.has(purpose)) throw new Error('Unbekannter Zweck');
    const r = await game.llm.probe(purpose, { backend: news.llm ?? news.makeLlm(), timeoutMs: Math.min(90_000, settings.news.llmTimeoutSec * 1000 + 2000) });
    if (!r.busy) store.audit(req.player.name, 'llmProbe', { purpose, ok: !!r.ok, ms: r.ms ?? null });
    return { ...r, styled: Object.hasOwn(KI_STYLE_FUNCS, purpose), status: game.llm.status() };
  }));
  app.get('/api/admin/ops', admin, wrap(() => opsView()));
  app.post('/api/admin/ops/summary', admin, wrap(() => { ops.summarize({ priority: 'hoch' }); return opsView(); }));
  app.post('/api/admin/ops/draft', admin, wrap((req) => { const d = ops.draft({ kind: String(req.body?.kind ?? 'frei'), note: String(req.body?.note ?? '').slice(0, 400) }); return { ...opsView(), draft: d }; }));
  app.delete('/api/admin/ops/draft/:id', admin, wrap((req) => { ops.removeDraft(req.params.id); return opsView(); }));
  // Marktanalyse (marketwhy.js): Zerlegung, Ampel, Konten, Empfehlungen, Zeitleiste; Prüffälle der Spielleitung (intern, ohne Strafe)
  app.get('/api/admin/marketwhy', admin, wrap(() => game.mwhy.view('admin')));
  app.post('/api/admin/marketwhy/case', admin, wrap((req) => {
    const b = req.body ?? {};
    const c = game.mwhy.addCase({ symbol: String(b.symbol ?? '').slice(0, 12), account: b.account ? String(b.account).slice(0, 60) : null, reason: String(b.reason ?? ''), note: String(b.note ?? '').slice(0, 300) }, req.player.name);
    store.audit(req.player.name, 'mwCase', { symbol: c.symbol, player: c.accountName, reason: c.reason });
    return { case: c, view: game.mwhy.view('admin') };
  }));
  app.post('/api/admin/marketwhy/case/:id/done', admin, wrap((req) => {
    const c = game.mwhy.closeCase(req.params.id, req.player.name);
    store.audit(req.player.name, 'mwCaseDone', { symbol: c.symbol, player: c.accountName });
    return { case: c, view: game.mwhy.view('admin') };
  }));
  app.post('/api/admin/llm/test', admin, wrap(async (req) => {
    const r = await ops.test(news.llm ?? news.makeLlm(), { timeoutMs: Math.min(60_000, settings.news.llmTimeoutSec * 1000 + 2000) });
    store.audit(req.player.name, 'llmTest', { ok: r.ok, ms: r.ms ?? null });
    return { ...r, model: settings.news.llmModel || null, saved: !!news.llm };
  }));
  // Team Daten (dataroutes.js): Nutzungsstatistik, Umfrage am Saisonende, Datenexport, Konto löschen, Datenschutzhinweis
  return ops;
}
