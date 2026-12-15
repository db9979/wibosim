// Wirkungsbudget für echte Nachrichten: Mehr Quellen sollen mehr Überblick bringen, nicht mehr Kursausschläge.
//
// 1. Bündelung: Dieselbe Geschichte aus mehreren Quellen wird erkannt – über Titelähnlichkeit, aber auch über
//    gemeinsame Schlüsselwörter zusammen mit demselben Hauptthema in derselben Richtung („Fed senkt Leitzins“ und
//    „US-Notenbank lockert Geldpolitik“). Die erste Meldung wirkt voll, jede weitere schwächer (0,3 · 0,6^(k−1)):
//    auch 20 Wiederholungen ergeben zusammen höchstens das 1,75-Fache einer Meldung.
// 2. Budget je Kanal (Börsenstimmung, jedes Thema, jede Branche) und Richtung über ein gleitendes Fenster (6 h):
//    Bis zur „Kniestelle“ wirkt alles voll, darüber sättigt die Wirkung und nähert sich der Obergrenze. So bleibt
//    die Summe der Impulse bei 3 und bei 20 Feeds in derselben Größenordnung; eine Gegenmeldung (andere Richtung)
//    hat ihr eigenes Budget und wirkt voll.
// 3. Das Gewicht der Quelle (feeds.js) skaliert Last und Wirkung.
// 4. Grundton (seit Abschnitt 62): Die Feeds melden deutlich mehr Schlechtes als Gutes (Live-Server: rund dreimal so viele
//    negative wie positive Meldungen). Ein Markt preist den üblichen Ton ein – sonst summierten sich die vorübergehenden
//    Sprünge Tag für Tag schneller, als die Rückkehr zum inneren Wert sie abbauen kann (Kurse 20–45 % unter dem inneren
//    Wert, Stimmung am Anschlag). Je Kanal zählt deshalb die wirksame Nettolast (abklingend, Halbwertszeit TONE_HALF_LIFE_MS);
//    liegt sie über einem freien Rest (eine volle Sättigungsgrenze des Kanals), wirken Meldungen in derselben Richtung
//    schwächer (1 / (1 + Überhang / TONE_SOFT)), Gegenmeldungen voll. Eine neue Lage wirkt so zuerst voll, ein Dauerton
//    gleicht sich über die Tage aus.
//
// Nur echte Meldungen (RSS) laufen durch das Budget; Ereignisse der Spielwelt (Zahlen, Zentralbank, Szenarien)
// und simulierte Ticker-Meldungen sind dosiert und bleiben unberührt.

import { tokenize } from './newsanalysis.js';

const H = 3_600_000;
export const STORY_WINDOW_MS = 12 * H;
export const BUDGET_WINDOW_MS = 6 * H;
// Last-Einheiten: |Wert| · (0,5 + 0,5 · Stärke) · Quellengewicht · Folgemeldungsfaktor
export const BUDGET = {
  mood: { knee: 1.6, cap: 3.2 },
  topic: { knee: 1.2, cap: 2.4 },
  sector: { knee: 1.0, cap: 2.0 },
};
/** Wirkung der k-ten Folgemeldung derselben Geschichte (k = 1 für die erste Wiederholung) */
/** Grundton: Halbwertszeit der Nettolast je Kanal und Weichheit der Dämpfung (Last-Einheiten) */
export const TONE_HALF_LIFE_MS = 14 * 24 * H;
export const TONE_SOFT = 1.5;
export const echoFactor = (k) => (k <= 0 ? 1 : 0.3 * 0.6 ** (k - 1));

// ------------------------------------------------------------ Geschichten erkennen
// Gleichbedeutende Bezeichnungen vereinheitlichen („wort*“ = Wortanfang, sonst genau dieses Wort; mit Leerzeichen = Wortfolge
// im Text). Ein Kürzel kann mehrere Merkmale setzen: Die Fed steht auch für die USA, die EZB für den Euroraum.
const SYN = [
  ['usnotenbank*', 'fed usa'], ['federal reserve', 'fed usa'], ['fed', 'fed usa'], ['ezb*', 'ezb euroraum'], ['europäische zentralbank', 'ezb euroraum'],
  ['eurozone', 'euroraum'], ['euroraum*', 'euroraum'], ['opec*', 'opec'], ['ölkartell*', 'opec'], ['vereinigte staaten', 'usa'], ['usa', 'usa'],
  ['us', 'usa'], ['amerikanische*', 'usa'], ['washington', 'usa'], ['chinesische*', 'china'], ['chinas', 'china'], ['peking', 'china'], ['china', 'china'],
  ['japanische*', 'japan'], ['japans', 'japan'], ['tokio', 'japan'], ['bank of japan', 'japan'], ['brüssel', 'eu'], ['eu', 'eu'],
  ['bundesregierung', 'regierung'], ['arbeitslos*', 'arbeitslos jobs'], ['jobs', 'jobs'], ['stellen', 'jobs'], ['arbeitsplätze', 'jobs'], ['jobbericht', 'jobs'],
  ['leitzins*', 'zins'], ['zins', 'zins'], ['zinsen', 'zins'], ['zinssenkung*', 'zins'], ['zinserhöhung*', 'zins'], ['geldpolitik', 'zins'],
  ['ölpreis*', 'öl'], ['rohöl*', 'öl'], ['förderung', 'förder'], ['fördermenge*', 'förder'], ['förderkürzung*', 'förder'], ['förderausweitung*', 'förder'],
  ['inflation*', 'inflation'], ['teuerung*', 'inflation'], ['verbraucherpreis*', 'inflation'],
  ['zoll*', 'zoll'], ['*zölle', 'zoll'], ['*zöllen', 'zoll'], ['handelsstreit*', 'zoll'], ['handelskonflikt*', 'zoll'], ['handelsabkommen*', 'zoll'],
  ['halbleiter*', 'chip'], ['chip*', 'chip'], ['*chips', 'chip'], ['exportkontroll*', 'export'], ['exportbeschränk*', 'export'], ['exportverbot*', 'export'],
  ['weizen*', 'getreide'], ['getreide*', 'getreide'], ['ernte', 'ernte'], ['*ernte', 'ernte'], ['missernte*', 'ernte'],
  ['lieferkette*', 'liefer'], ['lieferengp*', 'liefer'], ['frachtrate*', 'fracht'], ['containerfracht*', 'fracht'],
  ['waffenruhe', 'waffenruhe'], ['waffenstillstand*', 'waffenruhe'], ['friedensabkommen', 'waffenruhe'],
  // Themenwörter derselben Sache (Arbeitsmarkt, Stimmung der Unternehmen, Lieferketten, Agrarpreise, Konjunktur)
  ['arbeitsmarkt*', 'jobs'], ['*arbeitsmarkt', 'jobs usa'], ['arbeitslosenquote', 'jobs arbeitslos'], ['beschäftigung*', 'jobs'],
  ['ifo*', 'klima'], ['geschäftsklima*', 'klima'], ['stimmung', 'klima'], ['einkaufsmanager*', 'klima'],
  ['wachstum*', 'konj'], ['konjunktur*', 'konj'], ['industrieproduktion', 'konj'], ['bip', 'konj'], ['wirtschaftsleistung', 'konj'],
  ['containerstau*', 'liefer'], ['seeweg*', 'liefer'], ['häfen', 'liefer'], ['hafen*', 'liefer'], ['reederei*', 'liefer'], ['suezkanal', 'liefer'],
  ['nahrungsmittel*', 'getreide'], ['lebensmittel*', 'getreide'], ['nahen osten', 'nahost'], ['nahost*', 'nahost'],
];
// Länder und Institutionen: Nennen zwei Meldungen verschiedene (Fed gegen EZB), sind es verschiedene Geschichten
const ACTORS = new Set(['fed', 'ezb', 'usa', 'euroraum', 'opec', 'china', 'japan', 'eu']);
const synOf = (t) => {
  for (const [from, to] of SYN) {
    if (from.includes(' ')) continue;
    const pre = from.startsWith('*'), post = from.endsWith('*'), w = from.replace(/^\*|\*$/g, '');
    if (pre ? t.endsWith(w) : post ? t.startsWith(w) : t === w) return to.split(' ');
  }
  return null;
};
// Wörter ohne Erkennungswert für eine Geschichte (Richtung, Füllwörter, Zeit)
const GENERIC = new Set(['der', 'die', 'das', 'und', 'oder', 'für', 'mit', 'von', 'vom', 'auf', 'zum', 'zur', 'den', 'dem', 'des', 'ein', 'eine', 'einen',
  'ist', 'sind', 'sich', 'nach', 'bei', 'beim', 'als', 'über', 'aus', 'wie', 'vor', 'wegen', 'trotz', 'laut', 'mehr', 'weniger', 'neue', 'neuen', 'neuer',
  'steigt', 'steigen', 'sinkt', 'sinken', 'fällt', 'fallen', 'legt', 'zu', 'deutlich', 'kräftig', 'stark', 'leicht', 'erstmals', 'wieder', 'weiter', 'erneut',
  'senkt', 'senken', 'erhöht', 'erhöhen', 'hebt', 'heben', 'an', 'ab', 'ein', 'lockert', 'strafft', 'drosselt', 'kürzt', 'weitet', 'zieht', 'ziehen',
  'prozent', 'prozentpunkte', 'punkte', 'heute', 'morgen', 'gestern', 'jahr', 'jahren', 'jahres', 'woche', 'monat', 'monaten', 'seit', 'noch', 'nicht',
  'kein', 'keine', 'auch', 'schon', 'bis', 'so', 'wird', 'werden', 'hat', 'haben', 'soll', 'will', 'kann', 'erwartet', 'erwartungen', 'überraschend',
  'unerwartet', 'live', 'ticker', 'liveblog', 'news', 'nachrichten', 'börsen', 'börse', 'anleger', 'märkte', 'markt', 'neu', 'wirtschaft',
  'deutschen', 'deutsche', 'unternehmen', 'positiv', 'negativ', 'gute', 'guter', 'starker', 'schwacher', 'zwei', 'drei', 'einige', 'dritten', 'folge', 'monat']);
// Richtungs- und Bewertungswörter sind kein Gegenstand einer Geschichte (Wortanfänge, 6 Buchstaben)
const GENERIC_STEMS = new Set(['versch', 'gelock', 'locker', 'drosse', 'klette', 'steige', 'spring', 'bricht', 'breche', 'einbru', 'erholt', 'wächst',
  'schrum', 'überra', 'übertr', 'enttäu', 'verbes', 'verteu', 'verbil', 'deutli', 'kräfti', 'massiv', 'erheb', 'erhöhu', 'senkun', 'anstie', 'rückga']);

/** Erkennungswörter einer Schlagzeile (Wortanfänge, Zahlen bleiben – „5000 Stellen“ ist ein gutes Merkmal) */
export function storyTokens(title) {
  const text = String(title ?? '').toLowerCase();
  const out = new Set();
  for (const [from, to] of SYN) if (from.includes(' ') && text.includes(from)) for (const x of to.split(' ')) out.add(x);
  for (const t of tokenize(title, { split: true })) {
    if (GENERIC.has(t)) continue;
    if (/^\d+$/.test(t)) { if (t.length >= 2) out.add(t); continue; }
    const syn = synOf(t);
    if (syn) { for (const x of syn) out.add(x); continue; }
    if (t.length < 3 && t !== 'ki') continue;
    if (GENERIC_STEMS.has(t.slice(0, 6))) continue;
    out.add(t.slice(0, 6));
  }
  return [...out];
}

/** Hauptthema mit Richtung ({ k, v }), sonst null */
export function mainTopic(topics) {
  let best = null;
  for (const [k, v] of Object.entries(topics ?? {})) if (Math.abs(v) >= 0.2 && (!best || Math.abs(v) > Math.abs(best.v))) best = { k, v };
  return best;
}

// Gegensatzwörter (Wortanfänge): „mehr“ gegen „weniger Stellen“, „verbessert“ gegen „verschlechtert sich“ – auch wenn das
// Regelwerk kein Thema erkennt, sind das zwei verschiedene Geschichten
const POLAR = [['mehr', 1], ['weniger', -1], ['stark', 1], ['schwach', -1], ['langsam', -1], ['stärker', 1], ['schwächer', -1], ['besser', 1], ['schlechter', -1], ['verbesser', 1], ['verschlechter', -1],
  ['steig', 1], ['sink', -1], ['wächst', 1], ['wachsen', 1], ['schrumpf', -1], ['übertrifft', 1], ['übertroffen', 1], ['enttäusch', -1], ['hellt', 1], ['trübt', -1],
  ['zuversicht', 1], ['pessimis', -1], ['optimis', 1], ['erholt', 1], ['bricht', -1], ['brechen', -1], ['einbruch', -1], ['schwächelt', -1], ['zieht', 1],
  ['legt', 1], ['legen', 1], ['fällt', -1], ['fallen', -1], ['höher', 1], ['niedriger', -1], ['teurer', 1], ['billiger', -1], ['lockert', -1], ['gelockert', -1], ['verschärf', 1]];
function polarity(title) {
  let p = 0;
  for (const t of tokenize(title)) for (const [w, v] of POLAR) if (t.startsWith(w)) { p += v; break; }
  return Math.sign(p);
}

/** Steckbrief einer Meldung für den Vergleich: Erkennungswörter, Themen mit Richtung, Hauptthema, Stimmung, Gegensatzwörter */
export function storyKey(n) {
  const sig = {};
  for (const [k, v] of Object.entries(n.analysis?.topics ?? {})) if (Math.abs(v) >= 0.2) sig[k] = Math.sign(v);
  return { tokens: storyTokens(n.title), sig, main: mainTopic(n.analysis?.topics)?.k ?? null, mood: Math.sign(n.sentiment ?? 0), pol: polarity(n.title) };
}

/** Dieselbe Geschichte? (a, b aus storyKey) */
export function sameStory(a, b) {
  if (!a.tokens.length || !b.tokens.length) return false;
  const B = new Set(b.tokens);
  const shared = a.tokens.filter((x) => B.has(x));
  const j = shared.length / (a.tokens.length + b.tokens.length - shared.length);
  // Gegenrichtung auf einem gemeinsamen Thema (Zinssenkung gegen Zinserhöhung) oder in der Stimmung: eigene Geschichte
  for (const [k, v] of Object.entries(a.sig)) if (b.sig[k] && b.sig[k] !== v) return false;
  if (a.mood && b.mood && a.mood !== b.mood) return false;
  if (a.pol && b.pol && a.pol !== b.pol && !(a.main && a.main === b.main)) return false;
  // Hauptthema der einen kommt bei der anderen in gleicher Richtung vor?
  const agree = !!(a.main && b.main && (b.sig[a.main] === a.sig[a.main] || a.sig[b.main] === b.sig[b.main]));
  // Nur eine erkennt ein Thema, oder die Themen haben nichts gemeinsam: Wortlaut muss fast gleich sein
  if ((a.main || b.main) && !agree) return j >= 0.6;
  // Verschiedene Länder oder Institutionen (Fed gegen EZB, USA gegen China) – außer im Handelsstreit, der beide nennt
  const actA = a.tokens.filter((x) => ACTORS.has(x)), actB = b.tokens.filter((x) => ACTORS.has(x));
  if (actA.length && actB.length && !actA.some((x) => actB.includes(x)) && !(a.sig.tariffs && b.sig.tariffs)) return false;
  if (j >= 0.4) return true;                        // (fast) gleicher Wortlaut
  if (agree && shared.length >= 1) return true;     // gleiches Thema in gleicher Richtung, gemeinsamer Akteur oder Gegenstand
  if (shared.length >= 3 && j >= 0.25) return true; // gleiche Akteure und Gegenstände
  return false;
}

// ------------------------------------------------------------ Budget
/** Sättigende Kurve: bis knee linear, darüber gegen cap */
export function saturate(x, { knee, cap }) {
  if (x <= knee) return x;
  const room = cap - knee;
  return knee + room * (1 - Math.exp(-(x - knee) / room));
}

/**
 * Dämpfung durch den Grundton: `along` = Nettolast in Richtung der neuen Meldung (positiv: derselbe Ton wie bisher),
 * bis `free` (eine Sättigungsgrenze des Kanals) voll, darüber 1 / (1 + Überhang / TONE_SOFT); Gegenmeldungen voll
 */
export function toneFactor(along, free) {
  const over = along - free;
  return over > 0 ? 1 / (1 + over / TONE_SOFT) : 1;
}

export class NewsBudget {
  constructor({ windowMs = BUDGET_WINDOW_MS, storyWindowMs = STORY_WINDOW_MS, limits = BUDGET, toneHalfLifeMs = TONE_HALF_LIFE_MS } = {}) {
    this.windowMs = windowMs;
    this.toneHalfLifeMs = toneHalfLifeMs;
    this.tone = {};       // key → { net: abklingende wirksame Nettolast, ts }
    this.storyWindowMs = storyWindowMs;
    this.limits = limits;
    this.log = [];        // { ts, key ('mood' | 'topic:oil' | 'sector:energy'), sign, load }
    this.stories = [];    // { key, ts, last, n, sources: Set }
  }

  #prune(now) {
    if (this.log.length && this.log[0].ts < now - this.windowMs) this.log = this.log.filter((e) => e.ts >= now - this.windowMs);
    if (this.stories.length && this.stories[0].ts < now - this.storyWindowMs) this.stories = this.stories.filter((s) => s.ts >= now - this.storyWindowMs);
  }

  /**
   * Geschichte zuordnen: liefert { echo } – 0 für eine neue Geschichte, sonst die wievielte Wiederholung.
   * Die Geschichte bleibt ab der ersten Meldung 12 h im Gedächtnis.
   */
  story(n, now) {
    this.#prune(now);
    const key = storyKey(n);
    for (let i = this.stories.length - 1; i >= 0; i--) {
      const s = this.stories[i];
      if (!sameStory(key, s.key)) continue;
      s.n++; s.last = now; s.sources.add(n.source);
      return { echo: s.n - 1, sources: s.sources.size, first: s.id };
    }
    this.stories.push({ id: n.id, key, ts: now, last: now, n: 1, sources: new Set([n.source]) });
    if (this.stories.length > 2000) this.stories.shift();
    return { echo: 0, sources: 1, first: n.id };
  }

  /** bisherige Last eines Kanals in einer Richtung */
  used(key, sign, now) {
    let u = 0;
    for (const e of this.log) if (e.key === key && e.sign === sign && e.ts >= now - this.windowMs) u += e.load;
    return u;
  }

  /**
   * Dämpfung für eine Meldung bestimmen und ihre Last buchen.
   * loads: { mood: x, 'topic:oil': y, 'sector:energy': z } (vorzeichenbehaftet, schon mit Gewicht und Folgefaktor)
   * → { key: Faktor 0…1 }
   */
  take(loads, now) {
    this.#prune(now);
    const f = {};
    for (const [key, raw] of Object.entries(loads)) {
      const r = Math.abs(raw);
      if (!r) { f[key] = 1; continue; }
      const sign = Math.sign(raw);
      const lim = key === 'mood' ? this.limits.mood : key.startsWith('topic:') ? this.limits.topic : this.limits.sector;
      const u = this.used(key, sign, now);
      const tn = this.#tone(key, now);
      f[key] = Math.max(0, Math.min(1, (saturate(u + r, lim) - saturate(u, lim)) / r)) * toneFactor(tn.net * sign, lim.cap);
      if (this.toneHalfLifeMs > 0) tn.net += sign * r * f[key];
      this.log.push({ ts: now, key, sign, load: r });
    }
    if (this.log.length > 20_000) this.log = this.log.slice(-10_000);
    return f;
  }

  /** Grundton eines Kanals auf `now` abklingen lassen */
  #tone(key, now) {
    const t = (this.tone[key] ??= { net: 0, ts: now });
    if (this.toneHalfLifeMs > 0 && now > t.ts) t.net *= Math.exp((-Math.LN2 * (now - t.ts)) / this.toneHalfLifeMs);
    else if (!(this.toneHalfLifeMs > 0)) t.net = 0;
    t.ts = Math.max(t.ts, now);
    return t;
  }

  /** Überblick (Admin): Auslastung je Kanal in % der Kniestelle, Grundton je Kanal (wirksame Nettolast) */
  view(now) {
    this.#prune(now);
    const sum = {};
    for (const e of this.log) { const k = `${e.key}${e.sign > 0 ? '+' : '-'}`; sum[k] = (sum[k] ?? 0) + e.load; }
    const tone = {};
    for (const k of Object.keys(this.tone)) { const v = this.#tone(k, now).net; if (Math.abs(v) >= 0.05) tone[k] = Math.round(v * 100) / 100; }
    return { stories: this.stories.length, channels: sum, tone };
  }
}
