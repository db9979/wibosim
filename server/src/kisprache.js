// Sprachprüfung für deutsche KI-Texte (gemeinsam für alle Zwecke, eingehängt in llmhub.js).
// Erkennt drei typische Ausrutscher kleiner Sprachmodelle und liefert dann einen Ablehnungsgrund (sonst null):
//   1. Zeichen aus fremden Schriften (Chinesisch, Japanisch, Koreanisch, Kyrillisch, Arabisch …) mitten im Text
//   2. englische Satzbausteine („our long-Position“, „selling pressure“, „we kick“) – gezählt werden nur Wörter, die
//      es im Deutschen nicht gibt; erst ab zwei Treffern wird abgelehnt (ein einzelnes Lehnwort ist erlaubt)
//   3. zusammengeklebte Wörter wie „demdepot“ (Artikel + häufiges Börsenwort ohne Leerzeichen) oder „EnergieOur“
//   4. einzelne eindeutig englische Wörter („Peanut“, „we kick“), englische Bruchstücke in Wörtern („einstances“) und
//      eine kleine Liste bekannter Fehlbildungen („Einzigeintrag“)
//   5. Dezimalpunkt statt Komma im Fließtext („0.3 Haushaltskosten“) – Versionsnummern, Uhrzeiten und Daten nicht
// Abgelehnte Antworten laufen wie jede andere Ablehnung in den Rückfall (Vorlage bzw. Neuversuch).

import { textSlip } from './textcheck.js';

/** Erlaubt: lateinische Schrift, Satzzeichen/Ziffern/Symbole (Common), Akzente (Inherited); einzelne griechische
 *  Buchstaben (z. B. β) bleiben erlaubt, griechische Wörter nicht. */
const FOREIGN_RE = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}\p{Script=Greek}]|\p{Script=Greek}{2,}/u;

/** Englische Wörter ohne deutsche Entsprechung gleicher Schreibung (bewusst ohne will, die, also, was, man, not,
 *  just, long, short, market, rally, bullish, chance, position, investment, high, up, down – im Börsendeutsch üblich). */
export const ENGLISH_WORDS = new Set(`the and our with we you your they their them this that these those is are were been
being has have had would could should of for from into onto about which what where when while because however although
though since than then there here its it's i'm we're don't can't won't doesn't isn't selling buying pressure growth
earnings revenue outlook investors stocks shares price prices strong weak kick gonna wanna going profits loss losses risk
risks today tomorrow yesterday week good very really only more less many some any every each other another such peanut`.split(/\s+/).filter(Boolean));

/** Englische Wörter, die schon einzeln reichen (gibt es im Deutschen weder als Wort noch als Lehnwort). „Peanuts“ (Mehrzahl)
 *  ist umgangssprachliches Deutsch und bleibt erlaubt, „Kick“ als Nomen auch – nur das klein geschriebene Verb zählt. */
const STRONG_ANY = new Set(['the', 'our', 'with', 'peanut', 'gonna', 'wanna', "we're", "don't", "can't", "won't"]);
const STRONG_LOWER = new Set(['kick']);

/** Lehnwörter aus Bindestrich-Wörtern: ihre Teile zählen nicht als Englisch („Stop-Loss“, „Sell-Off“) */
const LOAN_COMPOUNDS = new Set(['stop-loss', 'sell-off', 'take-profit', 'buy-and-hold', 'short-squeeze', 'stop-loss-order', 'stop-loss-orders', 'trailing-stop', 'all-in', 'high-flyer', 'follow-up']);

/** englische Bruchstücke, die in keinem deutschen Wort vorkommen („einstances“, „shouldn“) */
const FRAGMENT_RE = /\p{L}*(?:stance|could|would|should|ough)\p{L}*/iu;

/** bekannte Fehlbildungen kleiner Modelle (ganze Wörter, klein geschrieben) – bewusst eine kurze Liste statt einer Regel */
const BAD_WORDS = new Set(['einzigeintrag', 'einzigeintrags', 'einzigeintrages']);

// Mehrdeutige Kurzwörter: nur zählen, wenn sie ganz klein oder als Satzanfang groß geschrieben sind – nie in Versalien
// (Abkürzungen wie „IT“, „OF“). „risk“, „news“, „profit“ usw. zählen wie alle anderen erst ab zwei Treffern.

/** häufige Börsenwörter, die in der Antwort nie klein an einen Artikel geklebt vorkommen dürfen („demdepot“) */
const GLUE_HEAD = '(?:dem|den|der|des|das|die|im|am|ins|zum|zur|vom|beim|ein|eine|einem|einen|einer|mein|meinem|meinen|unser|unserem|unseren)';
const GLUE_NOUN = '(?:depot|depots|markt|marktes|kurs|kurses|kurse|aktie|aktien|wert|werte|werten|handel|index|bargeld|portfolio|gewinn|gewinne|verlust|verluste|sektor|branche|branchen|anleger|anlegern|parlament|gesetz|gesetzes|haushalt|leitindex|wibo)';
const GLUE_RE = new RegExp(`(?<![\\p{L}])${GLUE_HEAD}${GLUE_NOUN}(?![\\p{L}])`, 'u');

/** kleines Wort direkt an ein englisches Wort mit großem Anfang geklebt („EnergieOur“, „ParlamentThe“) */
const CAMEL_EN_RE = /\p{Ll}{2}(The|Our|And|With|We|This|That|For|From|Your|They|Is|Are)(?!\p{Ll})/u;

/** Wörter eines Textes, an Binnengroßschreibung zusätzlich getrennt („EnergieOur“ → Energie, Our) */
function words(t) {
  return String(t).split(/[^\p{L}'’-]+/u).flatMap((w) => (LOAN_COMPOUNDS.has(w.toLowerCase()) ? [] : w.split(/-/)))
    .flatMap((w) => w.split(/(?<=\p{Ll})(?=\p{Lu})/u)).filter(Boolean);
}

/** eindeutig englisches Einzelwort („Peanut“, „we kick“) oder null */
export function strongEnglish(t) {
  for (const raw of words(t)) {
    const w = raw.replace(/’/g, "'");
    if (w.length > 1 && w === w.toUpperCase()) continue;
    const lo = w.toLowerCase();
    if (STRONG_LOWER.has(w)) return w;
    if (STRONG_ANY.has(lo) && (w === lo || w[0] + w.slice(1).toLowerCase() === w)) return w;
  }
  return null;
}

/**
 * Dezimalpunkt statt Komma im deutschen Fließtext („0.3 Haushaltskosten“, „bei 1.25 %“). Nicht gemeint: Tausenderpunkte
 * („8.157“), Versionsnummern („0.105.0“, „Version 1.2“), Uhrzeiten („9.30 Uhr“) und Daten („05.03.“).
 */
export function decimalPoint(t) {
  for (const m of decimalPoints(t)) return m[0];
  return null;
}

/**
 * Produktname mit Versionsnummer („Quellgrund 4.0“, „Tannenzweig 3.1“): Markenname (großgeschrieben) direkt davor, danach
 * keine Einheit – das ist ein Name, kein Dezimalpunkt. „Inflation 2.5 %“ oder „Defizit 2.1 Prozent“ bleiben Fehler.
 */
const versionsName = (before, after) => /(?:^|[\s„"(])\p{Lu}[\p{L}-]{2,}\s$/u.test(before)
  && !/^\s*(?:%|‰|Prozent|Prozentpunkt|Punkt|Pkt|€|Euro|Mio|Mrd|Millionen|Milliarden|Tsd|Grad|Stunden|Tage|Wochen|Jahre|Monate|Minuten|Sekunden|x\b|×|-?fach)/u.test(after);

/** alle Dezimalpunkte im Text (Treffer wie decimalPoint, ohne Tausenderpunkte, Versionen, Uhrzeiten, Daten, Produktnamen) */
function* decimalPoints(t) {
  const s = String(t);
  const re = /(?<![\p{L}\d.,:\/\-])(\d{1,3})\.(\d{1,2})(?!\d|\.\d|\s*(?:Uhr|h\b))/gu;
  for (const m of s.matchAll(re)) {
    const before = s.slice(Math.max(0, m.index - 12), m.index);
    if (/(?:Version|Stand|Kapitel|Abschnitt|Nr\.|Nummer|Paragraf|§|iOS|Android|macOS|Windows|Chrome|Firefox|Safari|Node)\s*$/i.test(before)) continue;
    const a = Number(m[1]), b = Number(m[2]);
    // Datum „05.03.“, „30.11.–6.12.“, „5.3.2027“: Punkt dahinter – nur am Satzende („bei 1.5.“, „1.5. Danach …“) zählt es
    const after = s.slice(m.index + m[0].length);
    if (a >= 1 && a <= 31 && b >= 1 && b <= 12 && /^\.(?!\s+\p{Lu}|\s*$)/u.test(after)) continue;
    if (versionsName(s.slice(Math.max(0, m.index - 40), m.index), after)) continue;
    yield m;
  }
}

/**
 * Dezimalpunkte in Dezimalkommas umschreiben („Schulden 62.0 % des BIP“ wird „62,0 %“) – für Texte aus älteren Spielständen
 * oder fremden Quellen, die wörtlich in Offline-Texte oder Prompts gehen. Alles, was decimalPoint nicht anstreicht, bleibt.
 */
export function dezimalKomma(t) {
  const s = String(t ?? '');
  let out = '', at = 0;
  for (const m of decimalPoints(s)) { out += `${s.slice(at, m.index)}${m[1]},${m[2]}`; at = m.index + m[0].length; }
  return out + s.slice(at);
}

/** englische Treffer zählen: klein geschrieben oder nur der erste Buchstabe groß; Versalien (Abkürzungen) zählen nicht */
export function englishHits(t) {
  const hits = [];
  for (const raw of words(t)) {
    const w = raw.replace(/’/g, "'");
    if (w.length > 1 && w === w.toUpperCase()) continue;
    if (!(w === w.toLowerCase() || w[0] + w.slice(1).toLowerCase() === w)) continue;
    if (ENGLISH_WORDS.has(w.toLowerCase())) hits.push(w);
  }
  return hits;
}

/**
 * Prüft einen deutschen KI-Text. Liefert null (in Ordnung) oder einen Ablehnungsgrund „Kategorie: Detail“.
 * @param {string} text
 * @param {object} o minEnglish: ab so vielen englischen Wörtern ablehnen (Standard 2)
 */
export function languageIssue(text, { minEnglish = 2 } = {}) {
  const t = String(text ?? '');
  if (!t.trim()) return null;
  const f = t.match(FOREIGN_RE);
  if (f) return `fremde Schrift: „${f[0]}“`;
  const c = t.match(CAMEL_EN_RE);
  if (c) return `zusammengeklebtes Wort: „${c[0].slice(-12)}“`;
  const g = t.match(GLUE_RE);
  if (g) return `zusammengeklebtes Wort: „${g[0]}“`;
  const en = englishHits(t);
  if (en.length >= minEnglish) return `englische Wörter: „${[...new Set(en)].slice(0, 4).join(', ')}“`;
  const st = strongEnglish(t);
  if (st) return `englisches Wort: „${st}“`;
  const fr = t.match(FRAGMENT_RE);
  if (fr) return `englisches Bruchstück: „${fr[0].slice(0, 30)}“`;
  const bw = words(t).find((w) => BAD_WORDS.has(w.toLowerCase()));
  if (bw) return `Fehlbildung: „${bw}“`;
  const dp = decimalPoint(t);
  if (dp) return `Dezimalpunkt statt Komma: „${dp}“`;
  return null;
}

/**
 * Gesamtprüfung eines gespeicherten oder neuen KI-Texts: Sprachprüfung (oben) und typische Sprachfehler (textcheck.js).
 * Liefert einen Grund oder null. Für die Bereinigung alter Texte (kirepair.js).
 */
export function kiTextIssue(text) {
  const t = String(text ?? '');
  if (!t.trim()) return null;
  const l = languageIssue(t);
  if (l) return l;
  const s = textSlip(t);
  return s ? `Sprachfehler (${s.why}): „${s.hit}“` : null;
}

/** Alle längeren Fließtexte in einer JSON-Antwort prüfen (Zahlen, Schlüssel und kurze Kennungen wie „buy“ nicht) */
export function languageIssueDeep(obj, o = {}, depth = 0) {
  if (obj == null || depth > 5) return null;
  if (typeof obj === 'string') return obj.length >= 20 && /\s/.test(obj) ? languageIssue(obj, o) : null;
  if (Array.isArray(obj)) { for (const x of obj) { const r = languageIssueDeep(x, o, depth + 1); if (r) return r; } return null; }
  if (typeof obj === 'object') { for (const v of Object.values(obj)) { const r = languageIssueDeep(v, o, depth + 1); if (r) return r; } }
  return null;
}
