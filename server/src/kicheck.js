// Gemeinsame Prüfung für Texte des Sprachmodells: Jedes Modul, das das Modell Texte formulieren lässt (Bühne, Zeitung,
// Spielerfirmen, Politik, Märkte, Bevölkerung, Spieler-Texte, Firmenporträt, Firmengeschichte, Rückkehr, Coach), prüft
// die Antwort hier – mit denselben Mustern und denselben Gründen für die Ablehnungsstatistik im KI-Leitstand.
//
// Bausteine:
// - immer (base): Links, Selbstauskunft „als KI/Sprachmodell“, Emoji
// - immer (words): ausgeschriebene Zahlen statt Ziffern („drei Komma eins“, „null vier sieben acht“, „drei Prozent“,
//   „Minus drei“, „siebenundvierzig“, „zehn Euro“) – Zahlen gehören in Ziffern wie in den Daten
// - wahlweise: echte Börsen/Indizes/Notenbanken (REAL_MARKETS), Länder/Städte/Institutionen (REAL_PLACES), echte
//   Firmen und Marken (REAL_BRANDS), echte Parteien (REAL_PARTIES), Anlageempfehlungen (ADVICE_CORE)
// - wahlweise: Zahlenprüfung gegen die Daten (factsCheck) mit Rundungstoleranz (kistyle.js: ROUND_KEY)
// Dazu kommen die Zusatzregeln des Moduls (forbid). Gründe: „verbotenes Wort: …“, „fremder Name: …“,
// „Zahl als Wort: …“, „Zahl nicht in den Daten: …“, „Zahl im Text: keine Zahlen erlaubt“.
//
// Namen aus Wiborien, die zufällig ein echtes Wort enthalten („Weitblick Telekom AG“,
// Partei „Grüne Allianz“), werden vor den Mustern der echten Welt ausgeblendet (WORLD_NAMES, dazu o.allow).
// Nur world.js als Import: Die Muster werden auch von Modulen gebraucht, die sich gegenseitig importieren.
import { COMPANIES, NPC_PARTIES } from './world.js';

const clip = (s, n = 40) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
/** Wortgrenzen auch für Umlaute und ß (\b kennt nur ASCII-Buchstaben) */
const L = '(?<![\\p{L}\\p{N}])';
const R = '(?![\\p{L}\\p{N}])';
const word = (body, flags = 'iu') => new RegExp(`${L}(?:${body})${R}`, flags);

// ---------------------------------------------------------------- immer
/** Links und Webadressen */
export const LINK_RE = /https?:|www\./i;
/** Selbstauskunft des Modells („als KI“, „ich bin ein Sprachmodell“) */
export const SELF_RE = word('als (?:eine? )?(?:KI|Sprachmodell|KI-Modell|KI-Assistent(?:in)?|künstliche Intelligenz)|ich bin (?:nur )?(?:eine? )?(?:KI|Sprachmodell|KI-Modell|KI-Assistent(?:in)?|künstliche Intelligenz)');
/** Emoji (Bildzeichen und die Variante „als Emoji“ U+FE0F); Copyright- und Markenzeichen, Pfeile und Ziffern bleiben erlaubt */
export const EMOJI_RE = /[\p{Emoji_Presentation}\uFE0F]/u;
export const BASE = [LINK_RE, SELF_RE, EMOJI_RE];

// ---------------------------------------------------------------- Zahlen als Wörter
const DIG = 'null|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun';
const ONE = 'ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun';
const TEEN = 'zehn|elf|zwölf|dreizehn|vierzehn|fünfzehn|sechzehn|siebzehn|achtzehn|neunzehn';
const TENS = 'zwanzig|dreißig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig';
const COMPOUND = `(?:${ONE})und(?:${TENS})`;                                   // siebenundvierzig
// zweihundert, siebenundvierzigtausend … – nicht die ungefähren Mengen „Zehntausende“, „Zweihunderter“
const BIG = `(?:${ONE}|${TEEN}|${TENS}|${COMPOUND})(?:hundert|tausend)(?!(?:e|en|er|ern)(?![\\p{L}]))\\p{L}*`;
/** ein Zahlwort (ohne „ein/eine/einen“: die sind fast immer Artikel) */
const NUMW = `${BIG}|${COMPOUND}|${DIG}|${TEEN}|${TENS}|hundert|tausend|(?:${ONE}|${TEEN})einhalb|anderthalb`;
/**
 * Ausgeschriebene Zahlen, die in Ziffern stehen müssten: [Muster, Beschreibung]. Bewusst nur eindeutige Fälle:
 * „zwei bis drei Sätze“, „eins zu eins“, „ein paar“, „einen“, Wochentage, „Erste“ und Firmennamen bleiben erlaubt.
 */
export const NUMBER_WORDS = [
  word(`(?:${NUMW})\\s+Komma\\s+(?:${NUMW})`),                                   // drei Komma eins
  word(`(?:${DIG})(?:\\s+(?:${DIG})){2,}`),                                       // null vier sieben acht
  word(`(?:${NUMW})\\s+Prozent\\p{L}*`),                                          // drei Prozent, zwei Prozentpunkte
  new RegExp(`(?:minus|plus)\\s+(?:${NUMW})${R}`, 'iu'),                        // Minus drei, auch angeklebt („mitminus drei“)
  word(`(?:${NUMW})\\s+(?:Punkt\\p{L}*|Zähler\\p{L}*)`),                              // vier Punkte, dreizehn Punkten
  word(`(?:${NUMW})\\s+(?:Euro|Cent|Tausend|Million(?:en)?|Milliarden?|Mio|Mrd)`), // zehn Euro, drei Millionen
  word(`${BIG}|${COMPOUND}`),                                                     // zweihundert, siebenundvierzig
];
/**
 * Verunglückte Sprache (o.lang): Bindestrich-Ketten aus Kleinwörtern („den-auch-andere-Wert“), angeklebte Vorzeichen
 * („mitminus“), englische Wortreste („remainierend“), groß geschriebene Adjektive mitten im Satz („zwei Punkte Positiver“).
 */
export const LANG_RE = [
  /(?<![\p{L}])[a-zäöüß]{2,}-[a-zäöüß]{2,}-[a-zäöüß]{2,}/u,
  /(?<![\p{L}])(?:mit|von|um|auf|bei|zu)(?:minus|plus)(?![\p{L}])/iu,
  /remain|however|whereas|overall(?![\p{L}])|(?<![\p{L}])(?:the|and|with|while)(?![\p{L}])/iu,
  /(?<=[\p{Ll}\d] )(?:Positiver|Negativer|Positives|Negatives)(?![\p{L}])/u,
];
export function langIssue(t) {
  const s = String(t ?? '');
  for (const re of LANG_RE) { const m = s.match(re); if (m) return m[0]; }
  return null;
}
/** Erste ausgeschriebene Zahl im Text (oder null) */
export function numberWord(t) {
  const s = String(t ?? '');
  for (const re of NUMBER_WORDS) { const m = s.match(re); if (m) return m[0]; }
  return null;
}

// ---------------------------------------------------------------- echte Welt (je Modul wählbar)
/** echte Börsen, Indizes, Notenbanken und Aufsichten (WiBaFin, Börse Wiborien usw. treffen nicht) */
export const REAL_MARKETS = word('DAX|MDAX|TecDAX|SDAX|Dow Jones|Nasdaq|S&P(?: 500)?|Euro ?Stoxx|Wall Street|Xetra|Bundesbank|EZB|Europäische[nr]? Zentralbank|Fed|Federal Reserve|BaFin|Nikkei|FTSE');
/** echte Länder, Regionen, Städte und Institutionen (die Sitze der Firmen in Wiborien sind nicht dabei) */
export const REAL_PLACES = word('deutschland|bundesrepublik|österreich|schweiz|frankreich|italien|spanien|polen|niederlande|holland|belgien|dänemark|schweden|norwegen|finnland|tschechien|ungarn|england|großbritannien|vereinigte[ns]? königreich|irland|russland|ukraine|türkei|china|japan|korea|indien|usa|u\\.s\\.a?\\.?|amerika|vereinigte[ns]? staaten|kanada|mexiko|brasilien|australien|afrika|asien|europa|europäische[nr]? union|eu|nato|uno|vereinte[n]? nationen|bayern|sachsen|hessen|thüringen|niedersachsen|westfalen|brandenburg|schleswig|mecklenburg|pfalz|ruhrgebiet|silicon valley|kalifornien|dax|mdax|tecdax|dow jones|nasdaq|s&p|euro ?stoxx|wall street|xetra|bundesbank|ezb|fed|bafin|bundestag|bundesregierung|bundeswehr|paris|london|new york|tokio|peking|shanghai|moskau|wien|zürich|amsterdam|mailand|madrid|brüssel|washington|prag|warschau|kopenhagen|stockholm');
/** bekannte echte Firmen und Marken */
export const REAL_BRANDS = word("siemens|basf|bayer|sap|volkswagen|vw|bmw|mercedes|daimler|porsche|audi|opel|allianz|deutsche bank|commerzbank|telekom|lufthansa|adidas|henkel|beiersdorf|nivea|bosch|thyssen\\p{L}*|krupp|rwe|e\\.on|eon|vonovia|zalando|infineon|merck|fresenius|rheinmetall|airbus|boeing|apple|google|alphabet|microsoft|amazon|facebook|tesla|nvidia|intel|samsung|sony|toyota|nestl[eé]|unilever|exxon|pfizer|moderna|biontech|novartis|roche|ibm|oracle|netflix|spotify|dhl|deutsche post|aldi|lidl|rewe|edeka|ikea|coca-cola|pepsi|mcdonald'?s|mastercard|paypal|goldman|jpmorgan|blackrock|huawei|alibaba|tencent|philips|nokia|ericsson|vodafone|hapag|maersk|bertelsmann|prosieben|axel springer|lego|haribo|miele|dr\\. oetker|tchibo|aral|uniper|enbw|vattenfall|raiffeisen");
/** echte Parteien, Verbände und Verfassungsorgane (Großschreibung zählt: „die Linke Hand“ trifft nicht) */
export const REAL_PARTIES = word('CDU|CSU|SPD|FDP|AfD|BSW|DGB|IG Metall|Bundestag|Bundesrat|Bundesregierung|Bundeskanzler\\p{L}*|Kanzleramt', 'u');
/** Anlageempfehlungen und Kursziele – der Kern, den jedes Modul verbietet (Module ergänzen eigene, strengere Muster) */
export const ADVICE_CORE = word('kaufen Sie|verkaufen Sie|jetzt (?:kaufen|einsteigen)|wir empfehlen|empfehlen wir|(?:Anlage|Kauf|Verkaufs|Halte)empfehlung\\p{L}*|Kursziel\\p{L}*');
/** direkte Kaufaufforderung an die Leser – auch dort verboten, wo Kursziele und Einstufungen zum Inhalt gehören (Analysten, Coach) */
export const ADVICE_DIRECT = word('kaufen Sie|verkaufen Sie|jetzt (?:kaufen|verkaufen|einsteigen|zugreifen)|wir empfehlen|empfehlen wir');
export const REAL = [REAL_MARKETS, REAL_PLACES, REAL_BRANDS];
/** Hinweis „keine Anlageempfehlung“ (auch „stellt keine Kaufempfehlung dar“): verneint, also keine Empfehlung – fügen Modelle gern an */
export const DISCLAIMER_RE = /(?<![\p{L}])(?:keine|keinerlei)\s+(?:(?:Anlage|Kauf|Verkaufs|Halte)?empfehlung|Anlageberatung)(?:en)?(?![\p{L}])/giu;
/** Text ohne verneinte Empfehlungs-Hinweise (für die Muster der Anlageempfehlungen) */
export const maskDisclaimer = (s) => String(s ?? '').replace(DISCLAIMER_RE, ' Hinweis ');
const escRe = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Namen der Firmen und Parteien von Wiborien – für die Muster der echten Welt erlaubt */
const LEGAL = /\s+(?:AG|SE|GmbH|KGaA|AG & Co\.? KGaA|Holding|Group|Gruppe)$/;
export const WORLD_NAMES = [...new Set([...COMPANIES.flatMap((c) => [c.name, String(c.name ?? '').replace(LEGAL, '')]), ...NPC_PARTIES.map((p) => p.name)])]
  .filter((x) => x && x.length >= 3);
const WORLD_RE = new RegExp(WORLD_NAMES.sort((a, b) => b.length - a.length).map(escRe).join('|'), 'gi');
/** Text ohne die erlaubten Namen (für die Muster der echten Welt) */
export function maskNames(s, allow = []) {
  let t = String(s ?? '').replace(WORLD_RE, ' Name ');
  for (const n of allow) if (n && String(n).length >= 3) t = t.replace(new RegExp(escRe(n), 'gi'), ' Name ');
  return t;
}

// ---------------------------------------------------------------- Zahlen gegen die Daten
const NUM_RE = /\d[\d.]*(?:,\d+)?/g;
const norm = (x) => x.replace(/[.,]/g, '').replace(/^0+(?=\d)/, '');
/** Zahlen eines Textes in vergleichbarer Form (nur Ziffern; „1.234,5“ → „12345“) */
export function numbersIn(s) {
  return (String(s ?? '').match(NUM_RE) ?? []).map(norm).filter(Boolean);
}
/** Zahl in deutscher Schreibweise als Wert: „10.123“ → 10123, „1.234,5“ → 1234.5, „12,34“ → 12.34 */
export function parseDe(s) {
  let t = String(s ?? '').replace(/\.+$/, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}
/** Rundungsschritt einer geschriebenen Zahl: Nachkommastellen → 0,1 / 0,01 …, sonst Nullen am Ende → 10, 100 … */
function stepOf(s) {
  const t = String(s).replace(/\.+$/, '');
  const dec = t.includes(',') ? t.split(',')[1].length : (/^\d+\.\d{1,2}$/.test(t) ? t.split('.')[1].length : 0);
  if (dec) return 10 ** -dec;
  const z = (t.replace(/\D/g, '').match(/0+$/)?.[0].length) ?? 0;
  return 10 ** z;
}
/** signifikante Stellen einer geschriebenen Zahl („12“ → 2, „0,5“ → 1, „10.000“ → 1, „12,30“ → 4) */
function sigOf(s) {
  const t = String(s).replace(/\.+$/, '');
  const dec = t.includes(',') || /^\d+\.\d{1,2}$/.test(t);
  let d = t.replace(/\D/g, '').replace(/^0+/, '');
  if (!dec) d = d.replace(/0+$/, '');
  return d.length;
}
/** Werte der Zahlen in den Fakten; „12.345“ (JSON-Zahl mit drei Nachkommastellen oder Tausenderpunkt) zählt in beiden Lesarten */
function factValues(facts) {
  const out = [];
  for (const raw of String(facts ?? '').match(NUM_RE) ?? []) {
    const v = parseDe(raw);
    if (v != null) out.push(v);
    const t = raw.replace(/\.+$/, '');
    if (/^\d{1,3}\.\d{3}$/.test(t)) out.push(Number(t));
  }
  return out;
}
/** Abweichung, bis zu der eine korrekt gerundete Zahl mit Nachkommastelle und mindestens zwei signifikanten Stellen als gedeckt gilt (in %) */
export const ROUND_SIG_PCT = 5;
/**
 * Jede Zahl des Textes muss in den Fakten vorkommen. Liefert {ok, bad} mit der ersten nicht belegten Zahl.
 * Gleicher Wert in anderer Schreibweise ist immer gedeckt („15 €“ bei 15,00 €, „1234,5“ bei 1.234,50, „1,05“ bei 1.05).
 * tolPct > 0: gerundete Zahlen sind erlaubt, wenn sie eine Zahl der Fakten korrekt runden und höchstens tolPct %
 * abweichen („rund 10.000“ bei 10.123, „12,3 %“ bei 12,34 %); mit Nachkommastelle und mindestens zwei signifikanten
 * Stellen bis ROUND_SIG_PCT % („1,1“ bei 1,05) – eine falsch gerundete Zahl („1,2“ bei 1,05) bleibt verworfen, ganze
 * Zahlen („12“ bei 12,34) gelten nur innerhalb von tolPct.
 * minDigits: kürzere Zahlen sind frei (Zeitung: 2 – einstellige Zählwörter; Spielerfirmen, Politik, Märkte: 1).
 */
export function factsCheck(text, facts, tolPct = 0, { minDigits = 2 } = {}) {
  const allowed = new Set(numbersIn(facts));
  const tol = Math.max(0, Number(tolPct) || 0) / 100;
  let vals = null;
  for (const raw of String(text ?? '').match(NUM_RE) ?? []) {
    const n = norm(raw);
    if (!n || n.length < minDigits || allowed.has(n)) continue;
    vals ??= factValues(facts);
    const v = parseDe(raw);
    if (v != null && vals.some((f) => Math.abs(v - f) <= 1e-9 * Math.max(1, Math.abs(f)))) continue;
    if (tol > 0 && v != null) {
      const step = stepOf(raw);
      const lim = step < 1 && sigOf(raw) >= 2 ? Math.max(tol, ROUND_SIG_PCT / 100) : tol;
      if (vals.some((f) => Math.abs(v - f) <= step / 2 + 1e-9 && Math.abs(v - f) <= lim * Math.abs(f) + 1e-9)) continue;
    }
    return { ok: false, bad: raw.replace(/\.+$/, '') };
  }
  return { ok: true, bad: null };
}
/** Kommt der Wert x (Zahl) im Text vor – in irgendeiner Schreibweise („15 €“, „15,00 €“, „15.0“)? */
export function hasValue(text, x) {
  const want = Number(x);
  if (!Number.isFinite(want)) return false;
  return (String(text ?? '').match(NUM_RE) ?? []).some((raw) => { const v = parseDe(raw); return v != null && Math.abs(v - Math.abs(want)) <= 1e-9 * Math.max(1, Math.abs(want)); });
}
/** Steht der Firmenname im Text – voll oder ohne Rechtsform (mindestens 4 Zeichen, „Novalith Systems“ für „Novalith Systems AG“)? */
export function nameIn(text, name) {
  const low = String(text ?? '').toLowerCase();
  const full = String(name ?? '').trim().toLowerCase();
  if (!full) return true;
  if (low.includes(full)) return true;
  const short = full.replace(/\s+(?:ag|se|gmbh|kgaa|ag & co\.? kgaa|holding|gruppe|group)$/, '');
  return short !== full && short.length >= 4 && low.includes(short);
}
/** Wie factsCheck, nur ja/nein */
export function factsOnly(text, facts, tolPct = 0) { return factsCheck(text, facts, tolPct).ok; }

// ---------------------------------------------------------------- Prüfung
/**
 * Warum ist ein Modelltext unbrauchbar? Liefert den Grund (für why() und die Ablehnungsstatistik) oder null.
 * o: {forbid: weitere Muster oder Namen (Text: Groß/klein egal), real: true (= REAL) oder Liste von Mustern der echten
 *     Welt (Namen aus Wiborien und o.allow sind dafür ausgeblendet),
 *     advice: ADVICE_CORE prüfen, base: Links/KI/Emoji (Standard an), words: Zahlwörter (Standard an),
 *     facts: Daten für die Zahlenprüfung (null = keine), tolPct, minDigits (Standard 1), noDigits: gar keine Ziffern}
 */
export function kiIssue(t, o = {}) {
  const s = String(t ?? '');
  const hit = (pats, text) => {
    for (const f of pats) {
      if (!f) continue;
      if (f instanceof RegExp) { f.lastIndex = 0; const m = text.match(f); if (m) return `verbotenes Wort: „${clip(m[0])}“`; }
      else if (text.toLowerCase().includes(String(f).toLowerCase())) return `fremder Name: „${clip(f)}“`;
    }
    return null;
  };
  const real = o.real === true ? REAL : (o.real || []);
  const bad = hit([...(o.base === false ? [] : BASE), ...(o.forbid ?? [])], s)
    ?? (o.advice ? hit([ADVICE_CORE], maskDisclaimer(s)) : null)
    ?? (real.length ? hit(real, maskNames(s, o.allow)) : null);
  if (bad) return bad;
  if (o.words !== false) { const w = numberWord(s); if (w) return `Zahl als Wort: „${clip(w)}“`; }
  if (o.lang) { const w = langIssue(s); if (w) return `verunglückte Sprache: „${clip(w)}“`; }
  if (o.noDigits && /\d/.test(s)) return 'Zahl im Text: keine Zahlen erlaubt';
  if (o.facts != null) {
    const c = factsCheck(s, o.facts, o.tolPct ?? 0, { minDigits: o.minDigits ?? 1 });
    if (!c.ok) return `Zahl nicht in den Daten: „${c.bad}“`;
  }
  return null;
}

/**
 * Prüfung für llmhub (o.validate): (t, why) → t oder why(Grund). next(t, why) läuft danach (Zusatzprüfung des Moduls).
 * o wie kiIssue; o.facts darf eine Funktion sein (wird erst bei der Prüfung gelesen).
 */
export function kiValidate(o = {}, next = null) {
  return (t, why = () => null) => {
    const bad = kiIssue(t, typeof o.facts === 'function' ? { ...o, facts: o.facts() } : o);
    if (bad) return why(bad);
    return next ? next(t, why) : t;
  };
}

/** Hinweis für Systemprompts mit Zahlen */
export const DIGITS_HINT = 'Schreib Zahlen in Ziffern wie in den Daten (z. B. −3,1 % oder 47.877 €), nie als Wörter.';
