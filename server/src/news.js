// News-Engine: echte RSS-Feeds (konfigurierbar) + simulierte Meldungen als Fallback.
// Jede Meldung wird per Schlagwortanalyse einem Sektor und einer Stimmung zugeordnet
// und erzeugt einen Impuls auf den fairen Wert der betroffenen Aktien.

import { XMLParser } from 'fast-xml-parser';

export const DEFAULT_FEEDS = [
  'https://www.tagesschau.de/wirtschaft/index~rss2.xml',
  'https://www.tagesschau.de/inland/index~rss2.xml',
  'https://rss.dw.com/rdf/rss-de-wirtschaft',
];

const SECTOR_KEYWORDS = {
  tech:     ['chip', 'halbleiter', 'software', 'ki ', 'künstliche intelligenz', 'digital', 'tech', 'cloud', 'cyber', 'ai '],
  energy:   ['energie', 'strom', 'gas', 'öl', 'opec', 'wasserstoff', 'solar', 'wind', 'kohle', 'atom', 'oil', 'energy'],
  auto:     ['auto', 'e-auto', 'elektroauto', 'vw', 'fahrzeug', 'zulieferer', 'verbrenner', 'car '],
  banks:    ['bank', 'zins', 'ezb', 'fed', 'kredit', 'anleihe', 'leitzins', 'finanz'],
  pharma:   ['pharma', 'medikament', 'arznei', 'impf', 'gesundheit', 'klinik', 'biotech'],
  consumer: ['einzelhandel', 'konsum', 'verbraucher', 'kauflaune', 'handel', 'preise', 'lebensmittel'],
  industry: ['industrie', 'stahl', 'maschinenbau', 'export', 'zoll', 'zölle', 'auftragseingang', 'produktion', 'chemie'],
  defense:  ['rüstung', 'bundeswehr', 'verteidigung', 'nato', 'militär', 'waffen', 'krieg', 'defence'],
};

const POSITIVE = ['wachstum', 'steigt', 'steigen', 'plus', 'rekord', 'erholung', 'aufschwung', 'gewinn', 'boom',
  'einigung', 'senkt zins', 'zinssenkung', 'entlastung', 'förder', 'investition', 'optimis', 'übertrifft', 'rise', 'growth', 'record'];
const NEGATIVE = ['krise', 'sinkt', 'sinken', 'minus', 'rezession', 'einbruch', 'verlust', 'insolvenz', 'pleite', 'streik',
  'warnt', 'abbau', 'stellenabbau', 'zölle', 'sanktion', 'inflation steigt', 'zinserhöhung', 'krieg', 'angst', 'schwach', 'fall', 'crisis'];

export function analyze(text) {
  const t = ` ${text.toLowerCase()} `;
  let score = 0;
  for (const w of POSITIVE) if (t.includes(w)) score += 1;
  for (const w of NEGATIVE) if (t.includes(w)) score -= 1;
  const sectors = [];
  for (const [sector, words] of Object.entries(SECTOR_KEYWORDS)) {
    if (words.some((w) => t.includes(w))) sectors.push(sector);
  }
  return { sentiment: Math.max(-1, Math.min(1, score / 2)), sectors };
}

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
  const [title, sentiment, sector] = TEMPLATES[Math.floor(Math.random() * TEMPLATES.length)];
  return {
    id: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: title.replace('{s}', 'Maschinenbau'),
    source: 'WiBo-Ticker (simuliert)',
    url: null,
    real: false,
    sentiment: sentiment * (0.4 + Math.random() * 0.6),
    sectors: sector ? [sector] : [],
    ts: Date.now(),
  };
}

export class NewsFeed {
  constructor({ feeds = DEFAULT_FEEDS, onNews, intervalMs = 5 * 60_000 }) {
    this.feeds = feeds;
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
          const desc = String(it.description ?? it.summary ?? '').replace(/<[^>]+>/g, '');
          const { sentiment, sectors } = analyze(`${title} ${desc}`);
          // Beim ersten Abruf nur anzeigen, keinen Kursimpuls auslösen (alte Nachrichten)
          this.onNews({
            id: String(key), title, source: String(source), url: typeof it.link === 'string' ? it.link : null,
            real: true, sentiment: this.firstRun ? 0 : sentiment, sectors, ts: Date.now(),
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
