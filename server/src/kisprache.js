// Sprachprüfung für deutsche KI-Texte (gemeinsam für alle Zwecke, eingehängt in llmhub.js).
// Erkennt drei typische Ausrutscher kleiner Sprachmodelle und liefert dann einen Ablehnungsgrund (sonst null):
//   1. Zeichen aus fremden Schriften (Chinesisch, Japanisch, Koreanisch, Kyrillisch, Arabisch …) mitten im Text
//   2. englische Satzbausteine („our long-Position“, „selling pressure“, „we kick“) – gezählt werden nur Wörter, die
//      es im Deutschen nicht gibt; erst ab zwei Treffern wird abgelehnt (ein einzelnes Lehnwort ist erlaubt)
//   3. zusammengeklebte Wörter wie „demdepot“ (Artikel + häufiges Börsenwort ohne Leerzeichen) oder „EnergieOur“
// Abgelehnte Antworten laufen wie jede andere Ablehnung in den Rückfall (Vorlage bzw. Neuversuch).

/** Erlaubt: lateinische Schrift, Satzzeichen/Ziffern/Symbole (Common), Akzente (Inherited); einzelne griechische
 *  Buchstaben (z. B. β) bleiben erlaubt, griechische Wörter nicht. */
const FOREIGN_RE = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}\p{Script=Greek}]|\p{Script=Greek}{2,}/u;

/** Englische Wörter ohne deutsche Entsprechung gleicher Schreibung (bewusst ohne will, die, also, was, man, not,
 *  just, long, short, market, rally, bullish, chance, position, investment, high, up, down – im Börsendeutsch üblich). */
export const ENGLISH_WORDS = new Set(`the and our with we you your they their them this that these those is are were been
being has have had would could should of for from into onto about which what where when while because however although
though since than then there here its it's i'm we're don't can't won't doesn't isn't selling buying pressure growth
earnings revenue outlook investors stocks shares price prices strong weak kick gonna wanna going profits loss losses risk
risks today tomorrow yesterday week good very really only more less many some any every each other another such`.split(/\s+/).filter(Boolean));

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
  return String(t).split(/[^\p{L}'’-]+/u).flatMap((w) => w.split(/-/)).flatMap((w) => w.split(/(?<=\p{Ll})(?=\p{Lu})/u)).filter(Boolean);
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
  return null;
}

/** Alle längeren Fließtexte in einer JSON-Antwort prüfen (Zahlen, Schlüssel und kurze Kennungen wie „buy“ nicht) */
export function languageIssueDeep(obj, o = {}, depth = 0) {
  if (obj == null || depth > 5) return null;
  if (typeof obj === 'string') return obj.length >= 20 && /\s/.test(obj) ? languageIssue(obj, o) : null;
  if (Array.isArray(obj)) { for (const x of obj) { const r = languageIssueDeep(x, o, depth + 1); if (r) return r; } return null; }
  if (typeof obj === 'object') { for (const v of Object.values(obj)) { const r = languageIssueDeep(v, o, depth + 1); if (r) return r; } }
  return null;
}
