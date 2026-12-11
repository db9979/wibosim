// Offline-Textmaschine: Qualitätsprüfung jedes erzeugten Textes – dieselben Prüfungen wie für Modelltexte
// (kicheck.js kiIssue mit Sprachprüfung, kisprache.js, textcheck.js) und dazu die Fehler, die nur Vorlagen machen:
// offene Platzhalter, doppelte Wörter, leere Sätze, Längengrenzen des Zwecks.
import { kiIssue, REAL, REAL_PARTIES } from '../kicheck.js';
import { languageIssueDeep } from '../kisprache.js';
import { textSlip } from '../textcheck.js';

/** offene Platzhalter und Syntaxreste */
export const OPEN_RE = /[{}<>[\]]|\$\{|undefined|null(?![\p{L}])|NaN|\[object/u;
/** doppelte Wörter („die die“, „und und“) – Zahlen und Gedankenstriche ausgenommen */
const DOUBLE_RE = /(?<![\p{L}])(\p{L}{2,})\s+\1(?![\p{L}])/iu;
/** Grammatik-Faustregeln (Vorlagenfehler): falscher Artikel nach häufigen Präpositionen, Akkusativ als Subjekt.
 * Bewusst eng gefasst – jeder Treffer ist fast sicher ein Fehler. [Muster, Beschreibung] */
const PRAEP = (...w) => `(?:${w.map((x) => `[${x[0]}${x[0].toUpperCase()}]${x.slice(1)}`).join('|')})`;
const DAT = PRAEP('mit', 'bei', 'seit', 'aus', 'nach', 'von', 'zu', 'zum', 'gegenüber', 'samt', 'nebst');
const AKK = PRAEP('für', 'durch', 'ohne', 'gegen', 'wider');
export const GRAMMAR_RE = [
  // Dativ-Präpositionen: nie „mit die/das/des“, „bei das“ … (groß geschriebene Artikel gehören zu Namen: „von Die Ostwinde“)
  [new RegExp(`(?<![\\p{L}])${DAT}\\s+(?:die|das|des)\\s+\\p{L}`, 'u'), 'Dativ nach Präposition'],
  [new RegExp(`(?<![\\p{L}])${PRAEP('mit', 'bei', 'seit', 'aus', 'von', 'nach')}\\s+(?:einen|eines)\\s+\\p{L}`, 'u'), 'Dativ nach Präposition'],
  // Akkusativ-Präpositionen: nie „für dem/der“, „ohne dem“ … („um der Sache willen“ ausgenommen)
  [new RegExp(`(?<![\\p{L}])${AKK}\\s+(?:dem|der|des|einem|einer|eines)\\s+\\p{L}`, 'u'), 'Akkusativ nach Präposition'],
  // „den Vergleich … endet“: Akkusativ-Einzahl am Satzanfang (oder nach Doppelpunkt) vor einem Verb, das ein Subjekt braucht
  [/(?:^|[.:!?]\s+)[Dd]en\s+\p{Lu}\p{L}*(?<![ns])(?![\p{L}])(?:\s+[^\s.:;!?]+){0,5}\s+(?:endet|ist|steht|bleibt|beginnt|läuft|geht|war|wird)(?![\p{L}])/u, 'Akkusativ als Subjekt'],
];
/** doppelte Artikel („die die“, „das das“) sind nur als Relativsatz nach Komma richtig */
const DOUBLE_ART_RE = /(?<![\p{L}])(der|die|das|den|dem)\s+\1(?![\p{L}])/iu;

/** Grammatik-Treffer eines Textes (Beschreibung mit Fundstelle) oder null */
export function grammarIssue(t) {
  const s = String(t ?? '');
  for (const [re, why] of GRAMMAR_RE) { const m = s.match(re); if (m) return `${why}: „${m[0].trim()}“`; }
  const d = s.match(DOUBLE_ART_RE);
  if (d && !/,\s*$/.test(s.slice(0, d.index))) return `doppeltes Wort: „${d[0]}“`;
  return null;
}

/** Stilmarke als wörtlicher Text („@ironisch“): Stilmarken wirken nur am Anfang einer Alternative (kontext.js stilAlts),
 * innerhalb einer Auswahl im Satz (`[@ironisch …|…]`) blieben sie als Text stehen */
export const STIL_MARKE_RE = /@(?:skeptisch|begeistert|trocken|ironisch|kurz|lang)(?![\p{L}])/u;
/** wörtliche Stilmarke im Text („@ironisch“) oder null */
export function stilMarke(t) {
  const m = String(t ?? '').match(STIL_MARKE_RE);
  return m ? m[0] : null;
}

/** gleiche Satzzeichen doppelt, leere Klammern, Satzzeichen am Anfang */
const PUNCT_RE = /(?:[,;:]\s*[,;:.!?])|\(\s*\)|„\s*“|^[\s,.;:!?]/u;

/**
 * Warum ist ein erzeugter Text unbrauchbar? Grund oder null.
 * o: {min, max (Zeichen), real (Muster der echten Welt, Standard REAL + Parteien), forbid, facts, noDigits, allow}
 */
export function textIssue(t, o = {}) {
  const s = String(t ?? '');
  if (!s.trim()) return 'leer';
  const m = s.match(OPEN_RE);
  if (m) return `offener Platzhalter: „${m[0]}“`;
  if (o.min && s.length < o.min) return `zu kurz: ${s.length} Zeichen, mindestens ${o.min}`;
  if (o.max && s.length > o.max) return `zu lang: ${s.length} Zeichen, höchstens ${o.max}`;
  const sm = stilMarke(s);
  if (sm) return `Stilmarke im Text: „${sm}“`;
  const d = s.match(DOUBLE_RE);
  if (d && !/^(?:sehr|ganz|nein|ja|so|immer|mehr)$/i.test(d[1]) && !(/^(?:der|die|das|den|dem)$/i.test(d[1]) && /,\s*$/.test(s.slice(0, d.index)))) return `doppeltes Wort: „${d[0]}“`;
  const gi = grammarIssue(s);
  if (gi) return `Grammatik (${gi})`;
  const p = s.match(PUNCT_RE);
  if (p) return `Zeichensetzung: „${p[0]}“`;
  const bad = kiIssue(s, { lang: true, real: o.real ?? [...REAL, REAL_PARTIES], forbid: o.forbid ?? [], facts: o.facts ?? null, noDigits: !!o.noDigits, allow: o.allow, minDigits: o.minDigits ?? 2 });
  if (bad) return bad;
  const lang = languageIssueDeep(s);
  if (lang) return lang;
  const slip = textSlip(s);
  if (slip) return `Sprachfehler (${slip.why}): „${slip.hit}“`;
  return null;
}
