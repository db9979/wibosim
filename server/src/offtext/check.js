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
  const d = s.match(DOUBLE_RE);
  if (d && !/^(?:sehr|ganz|nein|ja|so|immer|mehr)$/i.test(d[1])) return `doppeltes Wort: „${d[0]}“`;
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
