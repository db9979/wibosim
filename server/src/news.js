// News-Engine: echte RSS-Feeds (Katalog in feeds.js, im Admin-Menü wählbar) + simulierte Meldungen als Fallback.
// Jede Meldung wird ausgewertet (newsanalysis.js: Regelwerk, optional Sprachmodell) und
// erzeugt Impulse auf Aktien, Branchen, Rohstoffe, Dollar und Anleihen (economy.js → newsImpact).
// Dieselbe Geschichte aus vielen Quellen wirkt nur einmal voll (newsbudget.js, über game.addNews).
// Von echten Meldungen werden nur Überschrift, Link und Quelle gespeichert; der Anrisstext dient nur der Auswertung.

import { XMLParser } from 'fast-xml-parser';
import { analyze } from './newsanalysis.js';
import { RECOMMENDED_FEEDS, CUSTOM_WEIGHT, feedInfo, interleaveByHost } from './feeds.js';
import { classifyHeadline } from './npcrss.js';
import { fetchPublic } from './safefetch.js';

export { analyze };

/** Standardauswahl für neue Installationen (empfohlene Feeds aus dem Katalog) */
export const DEFAULT_FEEDS = RECOMMENDED_FEEDS;
/** Bisherige Standardauswahl (bis Version 0.24) – bleibt bei bestehenden Installationen aktiv */
export const LEGACY_FEEDS = [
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
  // ab Version 0.25: neue Branchen
  ['Immobilienpreise ziehen wieder an – Vermieter melden Rekordnachfrage', 1, 'realestate'],
  ['Immobilienpreise fallen weiter – Vermieter müssen Werte abschreiben', -1, 'realestate'],
  ['Netzagentur erlaubt Stadtwerken höhere Netzentgelte', 1, 'utilities'],
  ['Netzagentur kürzt Netzentgelte der Stadtwerke', -1, 'utilities'],
  ['Mobilfunkanbieter gewinnen Millionen neue Kunden', 1, 'telecom'],
  ['Mobilfunkanbieter verlieren Millionen Kunden', -1, 'telecom'],
  ['Spediteure melden volle Auftragsbücher – Frachtmengen auf Rekordniveau', 1, 'logistics'],
  ['Spediteure melden leere Lkw – Frachtmengen auf Tiefstand', -1, 'logistics'],
  ['Werbemarkt boomt: Fernsehsender melden Rekordbuchungen', 1, 'media'],
  ['Werbemarkt bricht ein: Fernsehsender melden Stornierungen', -1, 'media'],
  ['Chemieindustrie hebt Prognose an – Anlagen wieder voll ausgelastet', 1, 'materials'],
  ['Chemieindustrie senkt Prognose – Anlagen nur halb ausgelastet', -1, 'materials'],
  ['Krankenkassen erhöhen Vergütung für Kliniken und Pflegeheime', 1, 'health'],
  ['Krankenkassen kürzen Vergütung für Kliniken und Pflegeheime', -1, 'health'],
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

// ------------------------------------------------------------ Abruf echter Feeds
// Kennung ohne persönliche Daten; Anbieter sehen nur, dass ein Spielserver ihren öffentlichen Feed liest.
export const USER_AGENT = 'WiBoSim-Newsreader/1.0 (Browserspiel; liest nur Schlagzeilen)';
const MAX_BYTES = 2_000_000;   // Feeds sind klein; mehr wird nicht gelesen
const parser = new XMLParser({ ignoreAttributes: false, processEntities: true, htmlEntities: true });
const text = (x) => String(x?.['#text'] ?? (typeof x === 'object' ? '' : x ?? '')).trim();
const clean = (x) => text(x).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/** Fehler beim Abruf mit Art: http | timeout | nofeed | error */
// Netzwerkfehler verständlich anzeigen (Code bleibt für die Fehlersuche dabei)
const NET_ERRORS = {
  ENOTFOUND: 'Adresse nicht gefunden', EAI_AGAIN: 'Namensauflösung gescheitert', ECONNREFUSED: 'Verbindung abgelehnt',
  ECONNRESET: 'Verbindung abgebrochen', ETIMEDOUT: 'Zeitüberschreitung', EHOSTUNREACH: 'Server nicht erreichbar',
  CERT_HAS_EXPIRED: 'Zertifikat abgelaufen', UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'Zertifikat nicht prüfbar',
};

export class FeedError extends Error {
  constructor(kind, message, http = null) { super(message); this.kind = kind; this.http = http; }
}

/** Sammel- und Platzhaltertitel mancher Feeds („Schlagzeilen“, „Nachrichten“, Name des Feeds) – keine eigene Meldung */
const PLACEHOLDER = new Set(['schlagzeilen', 'die schlagzeilen', 'top-schlagzeilen', 'nachrichten', 'die nachrichten', 'alle nachrichten',
  'meldungen', 'aktuelle meldungen', 'top-meldungen', 'topmeldungen', 'aktuell', 'aktuelles', 'news', 'top-news', 'topnews', 'newsticker',
  'liveticker', 'ticker', 'überblick', 'nachrichtenüberblick', 'das wichtigste', 'kurznachrichten', 'kurzmeldungen', 'startseite', 'home']);
export function placeholderTitle(title, source = '') {
  const t = String(title ?? '').toLowerCase().replace(/[\s\u00a0]+/g, ' ').replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, '').trim();
  if (!t) return true;
  if (PLACEHOLDER.has(t)) return true;
  const src = String(source ?? '').toLowerCase().trim();
  return !!src && (t === src || src.startsWith(`${t} `) || src.endsWith(` ${t}`)) && t.split(' ').length <= 3;
}

/** RSS 2.0, RSS 1.0 (RDF) oder Atom zerlegen → { source, items: [{ key, title, desc, link }] } (Anrisstext gekürzt) */
export function parseFeed(xmlText, url = '') {
  let xml;
  try { xml = parser.parse(xmlText); } catch { throw new FeedError('nofeed', 'kein gültiges XML'); }
  const channel = xml?.rss?.channel ?? xml?.['rdf:RDF']?.channel ?? xml?.feed;
  const raw = xml?.rss?.channel?.item ?? xml?.['rdf:RDF']?.item ?? xml?.feed?.entry;
  if (!channel && raw === undefined) throw new FeedError('nofeed', 'kein RSS- oder Atom-Feed');
  let source = clean(channel?.title);
  if (!source) { try { source = new URL(url).hostname; } catch { source = ''; } }
  const items = [];
  for (const it of [].concat(raw ?? [])) {
    const title = clean(it?.title);
    if (!title || placeholderTitle(title, source)) continue;   // Sammeltitel wie „Schlagzeilen“ ohne eigene Meldung
    // Atom: <link href="…"/> (auch mehrere), RSS: <link>…</link>
    const links = [].concat(it.link ?? []);
    const link = links.map((l) => (typeof l === 'string' ? l : l?.['@_href'] ?? text(l))).find((l) => /^https?:\/\//i.test(l ?? '')) ?? null;
    const key = text(it.guid) || text(it.id) || link || title;
    const desc = clean(it.description ?? it.summary ?? it['content:encoded'] ?? '').slice(0, 600);
    const pub = Date.parse(text(it.pubDate) || text(it.published) || text(it.updated) || text(it['dc:date']) || '');
    items.push({ key, title: title.slice(0, 300), desc, link, pub: Number.isFinite(pub) ? pub : null });
  }
  return { source: source.slice(0, 80), items };
}

/** Einen Feed abrufen (Zeitlimit, Größenlimit, eigene Kennung) */
export async function fetchFeed(url, { timeoutMs = 10_000 } = {}) {
  let res;
  try {
    res = await fetchPublic(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'user-agent': USER_AGENT, accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5' } });
  } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new FeedError('timeout', `keine Antwort nach ${Math.round(timeoutMs / 1000)} s`);
    const code = String(e?.cause?.code ?? '');
    const text = NET_ERRORS[code] ? `${NET_ERRORS[code]} (${code})` : String(e?.cause?.message ?? e?.message ?? e);
    throw new FeedError('error', text.slice(0, 120));
  }
  if (!res.ok) throw new FeedError('http', `HTTP ${res.status}`, res.status);
  let body = '';
  try {
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      body += dec.decode(value, { stream: true });
      if (n > MAX_BYTES) { await reader.cancel(); break; }
    }
  } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new FeedError('timeout', `Abruf nach ${Math.round(timeoutMs / 1000)} s abgebrochen`);
    throw new FeedError('error', String(e?.message ?? e).slice(0, 120));
  }
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(body.slice(0, 5000))) throw new FeedError('nofeed', /<html/i.test(body.slice(0, 2000)) ? 'Webseite statt Feed' : 'kein RSS- oder Atom-Feed');
  return parseFeed(body, url);
}

/** Meldung für das Spiel (game.addNews) aus einem Feed-Eintrag und seiner Auswertung; quiet = nur anzeigen, kein Kursimpuls */
export function newsItem(it, a, info, quiet = false) {
  return {
    id: String(it.key), title: it.title, source: String(info?.name || it.source || ''), url: typeof it.link === 'string' ? it.link : null,
    real: true, weight: info?.weight ?? CUSTOM_WEIGHT, sentiment: quiet ? 0 : a.sentiment, sectors: a.sectors, ts: Date.now(), ...(quiet ? { quiet: true } : {}),
    analysis: { by: a.by, topics: quiet ? {} : a.topics, sectorImpact: a.sectorImpact, strength: a.strength, reasons: a.reasons, relevant: a.relevant,
      region: a.region, regionBy: a.regionBy, home: a.home, ...(a.lead ? { lead: true } : {}) },
  };
}

// ------------------------------------------------------------ Feeds prüfen (Admin)
const checkCache = new Map();   // url → { ts, result } – wer zweimal kurz hintereinander prüft, ruft nicht erneut ab
const CHECK_CACHE_MS = 2 * 60_000;

/**
 * Feeds probeweise abrufen und mit dem Regelwerk auswerten – ohne Kursimpulse. Je Anbieter (Rechner) nacheinander,
 * höchstens `parallel` Anbieter gleichzeitig. regions = Standardregionen eigener Feeds ({ Adresse: Region }).
 * → [{ url, name, weight, region, status, http, error, ms, count, recognized, share, source, samples, regionBy }]
 */
export async function checkFeeds(urls, { timeoutMs = 8_000, parallel = 4, now = Date.now, regions = null } = {}) {
  const list = [...new Set(urls)];
  const byHost = new Map();
  for (const u of list) {
    let h = u;
    try { h = new URL(u).hostname; } catch { /* bleibt */ }
    if (!byHost.has(h)) byHost.set(h, []);
    byHost.get(h).push(u);
  }
  const out = new Map();
  let cached = 0;
  const one = async (url) => {
    const info = feedInfo(url, regions);
    const c = checkCache.get(url);
    if (c && now() - c.ts < CHECK_CACHE_MS && c.result.region === info.region) { cached++; return c.result; }
    const t0 = Date.now();
    const r = { url, name: info.name, weight: info.weight, region: info.region ?? null, status: 'ok', http: null, error: null, ms: 0, count: 0, recognized: 0, share: 0, source: '', samples: [] };
    try {
      const f = await fetchFeed(url, { timeoutMs });
      const rated = f.items.slice(0, 40).map((it) => ({ title: it.title, a: analyze(it.title, it.desc, { source: info.region }) }));
      r.source = f.source;
      r.count = f.items.length;
      r.recognized = rated.filter((x) => x.a.relevant).length;
      r.share = rated.length ? r.recognized / rated.length : 0;
      // fünf Beispiele: zuerst die mit erkannter Wirkung, dann die übrigen
      r.samples = [...rated.filter((x) => x.a.relevant), ...rated.filter((x) => !x.a.relevant)].slice(0, 5)
        .map(({ title, a }) => ({ title, relevant: a.relevant, sentiment: a.sentiment, topics: a.topics, sectors: a.sectors, region: a.region, regionBy: a.regionBy, firm: classifyHeadline(title) }));
      // Firmenmeldungen (npcrss.js): welche Schlagzeilen würden als Ereignis bei einer fiktiven Firma nachgespielt?
      // (sichere Treffer zuerst; unsichere entscheidet im Spiel das Sprachmodell mit)
      r.firmEvents = rated.map(({ title, a }) => ({ title, c: classifyHeadline(title, '', { unsure: true }), sector: a.sectors?.[0] ?? null })).filter((x) => x.c)
        .sort((x, y) => y.c.score - x.c.score).slice(0, 8).map((x) => ({ title: x.title, kind: x.c.kind, label: x.c.label, sign: x.c.sign, sector: x.sector, score: x.c.score, band: x.c.band }));
      // Herkunft der Region über alle geprüften Meldungen (wort/quelle/standard – die Prüfung nutzt kein Sprachmodell)
      r.regionBy = {};
      for (const { a } of rated) r.regionBy[a.regionBy] = (r.regionBy[a.regionBy] ?? 0) + 1;
      if (!f.items.length) { r.status = 'nofeed'; r.error = 'Feed ohne Meldungen'; }
    } catch (e) {
      r.status = e instanceof FeedError ? e.kind : 'error';
      r.http = e.http ?? null;
      r.error = String(e.message ?? e).slice(0, 160);
    }
    r.ms = Date.now() - t0;
    checkCache.set(url, { ts: now(), result: r });
    return r;
  };
  const hosts = [...byHost.values()];
  let next = 0;
  const worker = async () => {
    while (next < hosts.length) {
      const group = hosts[next++];
      for (const u of group) out.set(u, await one(u));
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, hosts.length) }, worker));
  return { results: list.map((u) => out.get(u)), cached };
}

// ------------------------------------------------------------ Laufender Abruf
/** erster Abruf eines Feeds: höchstens so viele Meldungen je Feed zeigen, und nur solche, die jünger sind als PRIME_MAX_AGE_MS */
export const PRIME_MAX_PER_FEED = 3;
export const PRIME_MAX_AGE_MS = 3 * 3_600_000;
export class NewsFeed {
  /**
   * Feeds werden gestaffelt abgerufen: Das Abrufintervall wird auf alle Feeds verteilt (je Anbieter nicht direkt
   * hintereinander), jeder Feed kommt einmal je Intervall an die Reihe – mehr Feeds erhöhen nicht die Last je Anbieter.
   * Der erste Abruf eines Feeds zeigt seine Meldungen nur an (ältere Meldungen, kein Kursimpuls).
   * llm: optionaler LlmAnalyzer – bei Fehlern gilt das Regelwerk
   */
  constructor({ feeds = DEFAULT_FEEDS, onNews, intervalMs = 5 * 60_000, llm = null, onStat = null, feedRegions = null }) {
    this.onStat = onStat;        // Statistik je Abruf für den Diagnose-Export (diaglog.js feedStat)
    this.feedRegions = feedRegions;   // () => { Adresse: Region } – Standardregionen eigener Feeds (settings.news.feedRegions)
    this.feeds = interleaveByHost([...new Set(feeds)]);
    this.llm = llm;
    this.onNews = onNews;
    this.intervalMs = intervalMs;
    this.seen = new Set();
    this.primed = new Set();     // Feeds, die schon einmal abgerufen wurden
    this.status = {};            // url → { ok, at, error, items, fresh }
    this.pos = 0;
    this.firstRun = true;        // ältere Schnittstelle (Tests): poll() ruft alle Feeds auf einmal ab
  }

  /** Abstand zwischen zwei Feed-Abrufen */
  get stepMs() { return Math.max(5_000, Math.floor(this.intervalMs / Math.max(1, this.feeds.length))); }

  start() {
    if (!this.feeds.length) return;
    // Start: alle Feeds zügig einmal abrufen (nur Anzeige), danach gestaffelt im Takt
    this.pollAll().catch(() => {});
    this.timer = setInterval(() => { this.pollNext().catch(() => {}); }, this.stepMs);
  }

  stop() { clearInterval(this.timer); }

  /**
   * Auswertung: Sprachmodell (falls eingerichtet und erreichbar), sonst Regelwerk. source = Standardregion der Quelle
   * (feeds.js) – Rückfall für die Region, wenn weder Schlagworte noch das Modell eine liefern (newsanalysis.js resolveRegion)
   */
  async evaluate(title, desc, useLlm = true, source = null) {
    const rules = analyze(title, desc, { source });
    if (!this.llm || !useLlm) return rules;
    const r = await this.llm.analyze(title, desc, { source });
    if (!r) return rules;
    // Das Modell darf Branchen nur nennen, die es kennt; ohne Angabe die des Regelwerks behalten
    if (!r.sectors.length && r.relevant) r.sectors = rules.sectors;
    return r;
  }

  /** Nächsten Feed in der Reihe abrufen */
  async pollNext() {
    if (!this.feeds.length) return 0;
    const url = this.feeds[this.pos % this.feeds.length];
    this.pos = (this.pos + 1) % this.feeds.length;
    return this.pollOne(url);
  }

  /** Alle Feeds nacheinander abrufen (Start, Tests) */
  async pollAll() {
    let fresh = 0;
    for (const url of this.feeds) fresh += await this.pollOne(url);
    this.firstRun = false;
    return fresh;
  }

  /** ältere Schnittstelle */
  poll() { return this.pollAll(); }

  async pollOne(url) {
    const info = feedInfo(url, this.feedRegions?.() ?? null);
    const quiet = !this.primed.has(url);
    let fresh = 0, dup = 0, delaySum = 0, delayN = 0, stale = 0;
    try {
      const f = await fetchFeed(url);
      for (const it of f.items.slice(0, 15)) {
        if (this.seen.has(it.key) || this.seen.has(it.link)) { dup++; continue; }
        // erster Abruf (Start, Neustart): nur die jüngsten Meldungen zeigen – ältere gelten als gesehen, sonst flutet jeder
        // Neustart die Liste (und das Bildmodell) mit Dutzenden alter Meldungen
        if (quiet && (fresh >= PRIME_MAX_PER_FEED || (it.pub && it.pub < Date.now() - PRIME_MAX_AGE_MS))) {
          this.seen.add(it.key);
          if (it.link) this.seen.add(it.link);
          stale++;
          continue;
        }
        if (!quiet && it.pub && it.pub <= Date.now()) { delaySum += Date.now() - it.pub; delayN++; }
        this.seen.add(it.key);
        if (it.link) this.seen.add(it.link);   // dieselbe Meldung in mehreren Rubriken desselben Anbieters
        // Beim ersten Abruf nur anzeigen, keinen Kursimpuls auslösen (alte Nachrichten) – dann auch kein Sprachmodell bemühen
        const a = await this.evaluate(it.title, it.desc, !quiet, info.region);
        this.onNews(newsItem({ ...it, source: f.source }, a, { ...info, name: info.custom ? (f.source || info.name) : info.name }, quiet));
        fresh++;
      }
      this.status[url] = { ok: true, at: Date.now(), error: null, items: f.items.length, fresh };
      // erst ein erfolgreicher Abruf zählt als „schon gesehen“: Scheiterte der erste Abruf (z. B. Netz nach einem Neustart
      // noch nicht bereit), wirkten sonst beim nächsten Abruf bis zu 15 alte Meldungen auf einmal mit voller Kraft auf die
      // Kurse – bei WiboCoin bis an den Hype-Deckel (+12,7 % in einer Minutenkerze, docs/BALANCING.md Abschnitt 30)
      this.primed.add(url);
      try { this.onStat?.(url, { ok: true, items: f.items.length, fresh, dup, stale, overflow: Math.max(0, f.items.length - 15), delaySum, delayN, quiet }); } catch { /* nur Statistik */ }
    } catch (e) {
      this.status[url] = { ok: false, at: Date.now(), error: String(e.message ?? e).slice(0, 160), items: 0, fresh: 0 };
      try { this.onStat?.(url, { ok: false, kind: e instanceof FeedError ? e.kind : 'error', error: this.status[url].error }); } catch { /* nur Statistik */ }
      console.warn(`[news] Feed nicht erreichbar: ${url} (${e.message})`);
    }
    if (this.seen.size > 8000) this.seen = new Set([...this.seen].slice(-4000));
    return fresh;
  }

  /** Für das Admin-Menü: Zustand je Feed im laufenden Betrieb */
  statusView() { return { stepMs: this.stepMs, feeds: this.status }; }
}
