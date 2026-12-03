// News-Engine: echte RSS-Feeds (konfigurierbar) + simulierte Meldungen als Fallback.
// Jede Meldung wird ausgewertet (newsanalysis.js: Regelwerk, optional Sprachmodell) und
// erzeugt Impulse auf Aktien, Branchen, Rohstoffe, Dollar und Anleihen (economy.js → newsImpact).

import { XMLParser } from 'fast-xml-parser';
import { analyze } from './newsanalysis.js';

export { analyze };

export const DEFAULT_FEEDS = [
  'https://www.tagesschau.de/wirtschaft/index~rss2.xml',
  'https://www.tagesschau.de/inland/index~rss2.xml',
  'https://rss.dw.com/rdf/rss-de-wirtschaft',
];

const TEMPLATES = [
  ['{s}: Auftragseingang überraschend stark gestiegen', 1, 'industry'],
  ['Konjunktur: Ifo-Index fällt den dritten Monat in Folge', -1, null],
  ['Ölpreis springt nach OPEC-Förderkürzung auf Jahreshoch', -1, 'energy'],
  ['Halbleiter-Engpass verschärft sich – Autobauer drosseln Produktion', -1, 'auto'],
  ['Neuer KI-Boom: Cloud-Umsätze übertreffen Erwartungen', 1, 'tech'],
  ['Zulassungsbehörde genehmigt neues Krebsmedikament', 1, 'pharma'],
  ['Einzelhandel meldet Rekordumsatz im Weihnachtsgeschäft', 1, 'consumer'],
  ['Banken warnen vor steigenden Kreditausfällen', -1, 'banks'],
  ['NATO-Gipfel beschließt höhere Verteidigungsausgaben', 1, 'defense'],
  ['Streik legt Stahlwerke im Ruhrgebiet lahm', -1, 'industry'],
  ['Wasserstoff-Pipeline: Regierung sagt Milliardenförderung zu', 1, 'energy'],
  ['Verbraucherstimmung erholt sich deutlich', 1, 'consumer'],
  ['Cyberangriff trifft Softwarekonzerne – Aktien unter Druck', -1, 'tech'],
  ['Exporte brechen wegen neuer US-Zölle ein', -1, 'industry'],
  ['Arbeitsmarkt robust: Arbeitslosigkeit sinkt unerwartet', 1, null],
];

export function simulatedNews() {
  const [tpl, sentiment, sector] = TEMPLATES[Math.floor(Math.random() * TEMPLATES.length)];
  const title = tpl.replace('{s}', 'Maschinenbau');
  const a = analyze(title);
  return {
    analysis: { by: 'regeln', topics: a.topics, sectorImpact: a.sectorImpact, strength: Math.max(0.5, a.strength), reasons: a.reasons },
    id: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    source: 'WiBo-Ticker (simuliert)',
    url: null,
    real: false,
    sentiment: sentiment * (0.4 + Math.random() * 0.6),
    sectors: sector ? [sector] : [],
    ts: Date.now(),
  };
}

export class NewsFeed {
  /** llm: optionaler LlmAnalyzer – bei Fehlern gilt das Regelwerk */
  constructor({ feeds = DEFAULT_FEEDS, onNews, intervalMs = 5 * 60_000, llm = null }) {
    this.feeds = feeds;
    this.llm = llm;
    this.onNews = onNews;
    this.intervalMs = intervalMs;
    this.seen = new Set();
    this.parser = new XMLParser({ ignoreAttributes: false });
    this.firstRun = true;
  }

  start() {
    this.poll();
    this.timer = setInterval(() => this.poll(), this.intervalMs);
  }

  stop() { clearInterval(this.timer); }

  /** Auswertung: Sprachmodell (falls eingerichtet und erreichbar), sonst Regelwerk */
  async evaluate(title, desc, useLlm = true) {
    const rules = analyze(title, desc);
    if (!this.llm || !useLlm) return rules;
    const r = await this.llm.analyze(title, desc);
    if (!r) return rules;
    // Das Modell darf Branchen nur nennen, die es kennt; ohne Angabe die des Regelwerks behalten
    if (!r.sectors.length && r.relevant) r.sectors = rules.sectors;
    return r;
  }

  async poll() {
    let fresh = 0;
    for (const url of this.feeds) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { 'user-agent': 'WiBoSim/0.1 (game)' } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const xml = this.parser.parse(await res.text());
        const items = xml?.rss?.channel?.item ?? xml?.['rdf:RDF']?.item ?? xml?.feed?.entry ?? [];
        const source = xml?.rss?.channel?.title ?? xml?.['rdf:RDF']?.channel?.title ?? new URL(url).hostname;
        for (const it of [].concat(items).slice(0, 15)) {
          const title = String(it.title?.['#text'] ?? it.title ?? '').trim();
          const key = it.guid?.['#text'] ?? it.guid ?? it.link ?? title;
          if (!title || this.seen.has(key)) continue;
          this.seen.add(key);
          const desc = String(it.description?.['#text'] ?? it.description ?? it.summary?.['#text'] ?? it.summary ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          // Beim ersten Abruf nur anzeigen, keinen Kursimpuls auslösen (alte Nachrichten) – dann auch kein Sprachmodell bemühen
          const a = await this.evaluate(title, desc, !this.firstRun);
          this.onNews({
            id: String(key), title, source: String(source), url: typeof it.link === 'string' ? it.link : null,
            real: true, sentiment: this.firstRun ? 0 : a.sentiment, sectors: a.sectors, ts: Date.now(),
            analysis: { by: a.by, topics: a.topics, sectorImpact: a.sectorImpact, strength: a.strength, reasons: a.reasons, relevant: a.relevant },
          });
          fresh++;
        }
      } catch (e) {
        console.warn(`[news] Feed nicht erreichbar: ${url} (${e.message})`);
      }
    }
    this.firstRun = false;
    if (this.seen.size > 5000) this.seen = new Set([...this.seen].slice(-2000));
    return fresh;
  }
}
