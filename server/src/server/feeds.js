// Datenquellen des Hauptprozesses: Nachrichten-Feeds samt Sprachmodell-Anbindung, simulierte Meldungen und
// Energiedaten (Strom & Gas). Abrufe laufen nie im Spieltakt; Fehler landen nur im Status bzw. im Protokoll.
import { settings } from '../settings.js';
import { NewsFeed, simulatedNews } from '../news.js';
import { LlmAnalyzer } from '../newsanalysis.js';
import { EnergyFeed } from '../energydata.js';

/**
 * Nachrichten und Sprachmodell. Das zurückgegebene Objekt hält den aktuellen Feed (feed) und das Modell (llm);
 * beide wechseln, wenn die Einstellungen geändert werden (start() erneut aufrufen).
 */
export function createNews(game) {
  const news = {
    feed: null,
    llm: null,
    makeLlm() {
      const n = settings.news;
      if (!n.llmEnabled || !n.llmUrl || !n.llmModel) return null;
      if (!/^https?:\/\/[^\s]+$/i.test(n.llmUrl)) { console.warn('[news] Sprachmodell-Endpunkt ist keine http(s)-Adresse – ignoriert'); return null; }
      return new LlmAnalyzer({ url: n.llmUrl, model: n.llmModel, apiKey: n.llmKey, timeoutMs: n.llmTimeoutSec * 1000, noThink: n.llmNoThink !== false, minTokens: n.llmMinTokens ?? 600 });
    },
    start() {
      news.feed?.stop();
      news.llm = news.makeLlm();
      game.llm.setBackend(news.llm);
      news.wireLlm();
      if (!settings.news.enabled || !settings.news.feeds.length) return;
      news.feed = new NewsFeed({ feeds: settings.news.feeds, intervalMs: settings.news.intervalMin * 60_000, onNews: (n) => (game.wibo ? game.wibo.submit(n) : game.queueNews(n)), llm: news.llm ? game.llm : null, onStat: (url, r) => game.diag?.feedStat(url, r), feedRegions: () => settings.news.feedRegions });
      news.feed.start();
    },
    /** Rivalen und Bevölkerung fragen über die zentrale Sicherung (llmhub.js) an */
    wireLlm() { const h = news.llm ? game.llm : null; game.rivals.mind.setLlm(h); game.pop.setLlm(h); },
    status: () => ({
      mode: news.llm ? 'llm' : 'regeln', model: news.llm ? settings.news.llmModel : null,
      llm: news.llm ? { ...news.llm.stats } : null,
      hub: game.llm.status(),
    }),
  };
  return news;
}

/** Simulierte Meldungen im eingestellten Abstand (news.simulatedEveryMin) */
export function startSimulatedNews(game, every) {
  let lastSim = Date.now();
  every(10_000, 'news', () => {
    const each = settings.news.simulatedEveryMin;
    if (each > 0 && Date.now() - lastSim >= each * 60_000) { lastSim = Date.now(); game.queueNews(simulatedNews()); }
  });
}

/**
 * Energiedaten (Strom & Gas, energydata.js → energy.js). Abruf im Hauptprozess, nie im Spieltakt: Fehler und
 * Zeitüberschreitungen landen nur im Status, der letzte gute Stand bleibt (auch über Neustarts). Tests ohne eigene
 * Datenquelle (SMARD_BASE) rufen nichts ab.
 */
export function createEnergyFeed(game, store) {
  const energyFeed = new EnergyFeed({ store });
  game.energyFeed = energyFeed;
  energyFeed.onData = (d) => { try { game.energy.onData(d); } catch (e) { console.warn('[energie]', e.message); } };
  if (process.env.NODE_ENV === 'test' && !process.env.SMARD_BASE) energyFeed.loadCached();
  else energyFeed.start();
  return energyFeed;
}
