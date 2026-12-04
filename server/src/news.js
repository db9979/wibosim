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

// Vorlagen für simulierte Meldungen (nur fiktive Institutionen). Sie stehen paarweise: zu jeder guten Nachricht für eine
// Branche oder ein Thema gibt es eine gleich starke schlechte. So erzeugt der Ticker Bewegung, aber keine Dauerdrift
// (früher: Energie +25–30 %, Rüstung +15 % je Saison, Banken und Auto nur negativ). Geprüft in news.test.js.
// [Titel, Stimmung (+1/−1), Branche oder null]
export const SIM_TEMPLATES = [
  // Industrie
  ['Maschinenbau: Auftragseingang überraschend stark gestiegen', 1, 'industry'],
  ['Maschinenbau: Auftragseingang bricht unerwartet ein', -1, 'industry'],
  ['Streik legt Stahlwerke im Revier lahm', -1, 'industry'],
  ['Tarifeinigung: Stahlwerke im Revier nehmen Produktion wieder auf', 1, 'industry'],
  ['Exporte brechen wegen neuer Zölle der Übersee-Union ein', -1, 'industry'],
  ['Handelsabkommen mit der Übersee-Union: Zölle fallen weg', 1, 'industry'],
  // Energie
  ['Ölpreis springt nach Förderkürzung des Petrolia-Kartells auf Jahreshoch', -1, 'energy'],
  ['Petrolia-Kartell weitet Fördermenge aus – Ölpreis fällt deutlich', 1, 'energy'],
  ['Gasspeicher leeren sich schneller als erwartet – Gaspreis steigt kräftig', -1, 'energy'],
  ['Gasspeicher randvoll – Gaspreis fällt deutlich', 1, 'energy'],
  ['Wasserstoff-Pipeline: Regierung sagt Milliardenförderung zu', 1, 'energy'],
  ['Wasserstoff-Pipeline gescheitert: Energieversorger schreiben Milliarden ab', -1, 'energy'],
  // Auto
  ['Halbleiter-Engpass verschärft sich – Autobauer drosseln Produktion', -1, 'auto'],
  ['Chip-Engpass entspannt sich – Autobauer melden Rekordabsatz', 1, 'auto'],
  // Technologie
  ['Neuer KI-Boom: Cloud-Umsätze übertreffen Erwartungen', 1, 'tech'],
  ['Softwarekonzerne verfehlen Erwartungen – Cloud-Geschäft schwächelt', -1, 'tech'],
  // Pharma
  ['Zulassungsbehörde genehmigt neues Krebsmedikament', 1, 'pharma'],
  ['Zulassungsbehörde lehnt Hoffnungsträger-Medikament ab – Studie gescheitert', -1, 'pharma'],
  // Konsum
  ['Einzelhandel meldet Rekordumsatz im Weihnachtsgeschäft', 1, 'consumer'],
  ['Einzelhandel enttäuscht: Weihnachtsgeschäft schwach wie lange nicht', -1, 'consumer'],
  ['Verbraucherstimmung erholt sich deutlich', 1, 'consumer'],
  ['Verbraucherstimmung trübt sich deutlich ein', -1, 'consumer'],
  // Banken
  ['Banken warnen vor steigenden Kreditausfällen', -1, 'banks'],
  ['Banken melden Rekordgewinne – Kreditausfälle sinken', 1, 'banks'],
  // Rüstung
  ['Verteidigungsbündnis beschließt höhere Rüstungsausgaben', 1, 'defense'],
  ['Abrüstungsabkommen: Regierungen kürzen Rüstungsausgaben', -1, 'defense'],
  // Gesamtwirtschaft
  ['Konjunktur: Wiborien-Klimaindex fällt den dritten Monat in Folge', -1, null],
  ['Konjunktur: Wiborien-Klimaindex steigt den dritten Monat in Folge', 1, null],
  ['Arbeitsmarkt robust: Arbeitslosigkeit sinkt unerwartet', 1, null],
  ['Arbeitsmarkt schwächelt: Arbeitslosigkeit steigt unerwartet', -1, null],
  // Geopolitik
  ['Konflikt an der Ostgrenze eskaliert – Anleger suchen sichere Häfen', -1, null],
  ['Friedensabkommen an der Ostgrenze unterzeichnet – Krieg beendet', 1, null],
];

/** Simulierte Meldung (i: Vorlage, sonst zufällig) */
export function simulatedNews(i = Math.floor(Math.random() * SIM_TEMPLATES.length)) {
  const [title, sentiment, sector] = SIM_TEMPLATES[i];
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
