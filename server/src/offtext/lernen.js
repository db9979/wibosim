// Offline-Texte: Bausteine aus Modelltexten lernen (Text-Werkstatt). Ein geprüfter Modelltext wird in Sätze zerlegt;
// in jedem Satz werden die Daten des Zwecks (Namen, Firmen, Zahlen, Prozente, Daten) durch Platzhalter ersetzt.
// Übrig bleiben nur Sätze, in denen KEIN konkreter Name und KEINE Zahl ohne Datenbezug steht (sonst blieben
// erfundene Fakten im Bestand) und die keine verbotenen Wendungen enthalten (check.js, Beratungsverbot, echte Namen).
// Ergebnis sind Vorschläge – live geht nichts ohne Freigabe in der Werkstatt.
import { Session, compile, rng, norm } from './engine.js';
import { feinschliff, saetze, FILTERS } from './de.js';
import { textIssue } from './check.js';
import { FORBID as FORBID_C } from './corpus/c-spieler/forbid.js';
import { WORLD_NAMES } from '../kicheck.js';
import { VORNAMEN_W, VORNAMEN_M, NACHNAMEN, STAEDTE, DOERFER, VIERTEL } from './corpus/gemeinsam/namen.js';

const MAX_VALS = 400;
const CASES = ['nom', 'dat', 'akk', 'gen'];   // bei gleicher Form gewinnt der häufigere Fall
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Literaltext für die Regel-Syntax sichern */
const lit = (s) => String(s).replace(/[\\[\]{}<>|]/g, (c) => `\\${c}`);

/** bekannte Namen aus dem gemeinsamen Bestand (einzelne Wörter) */
const NAMEN = new Set([...VORNAMEN_W, ...VORNAMEN_M, ...NACHNAMEN, ...STAEDTE, ...DOERFER, ...VIERTEL].flatMap((n) => String(n).split(/\s+/)).filter((w) => w.length >= 3 && /^\p{Lu}/u.test(w)));
const WORLD_RE = new RegExp(`(?<![\\p{L}\\d])(?:${[...WORLD_NAMES].sort((a, b) => b.length - a.length).map(esc).join('|')})(?![\\p{L}\\d])`, 'iu');

/**
 * Werte der Variablen eines Zwecks als Liste {path, str, filter} bzw. {path, num} (Tiefe 3, Listen bis 6 Einträge).
 * Nomen-Objekte (de.js nomen) liefern ihre vier Fälle und den Kern.
 */
export function valueIndex(v) {
  const out = [];
  const walk = (x, path, depth) => {
    if (out.length >= MAX_VALS || x == null || typeof x === 'function' || typeof x === 'boolean') return;
    if (typeof x === 'number') { if (Number.isFinite(x)) out.push({ path, num: x }); return; }
    if (typeof x === 'string') { out.push({ path, str: x }); return; }
    if (typeof x !== 'object' || depth > 3) return;
    if (typeof x.nom === 'string' && typeof x.kern === 'string') {
      CASES.forEach((c) => out.push({ path, str: x[c], filter: c === 'nom' ? null : c }));
      out.push({ path, str: x.kern, filter: 'kern' });
      return;
    }
    if (Array.isArray(x)) { x.slice(0, 6).forEach((y, i) => walk(y, path ? `${path}.${i}` : String(i), depth + 1)); return; }
    for (const k of Object.keys(x).slice(0, 60)) if (/^[\p{L}\d_]+$/u.test(k)) walk(x[k], path ? `${path}.${k}` : k, depth + 1);
  };
  walk(v, '', 0);
  return out;
}

/** Schreibweisen einer Zahl mit dem Filter, der sie erzeugt: [{s, ph}] */
function numberForms(path, x) {
  const forms = [
    ['', FILTERS.zahl(x)], ['zahl:2', FILTERS.zahl(x, 2)], ['ganz', FILTERS.ganz(x)], ['pct', FILTERS.pct(x)], ['pct:2', FILTERS.pct(x, 2)],
    ['eur', FILTERS.eur(x)], ['signed', FILTERS.signed(x)], ['abs', FILTERS.zahl(FILTERS.abs(x))], ['abs|pct', FILTERS.pct(FILTERS.abs(x))],
    ['pkte', FILTERS.pkte(x)],
  ];
  const seen = new Set();
  const out = [];
  for (const [f, s] of forms) {
    if (!/\d/.test(s) || seen.has(s)) continue;
    seen.add(s);
    out.push({ s, ph: `{${path}${f ? `|${f}` : ''}}` });
  }
  return out;
}

/** In den Literal-Abschnitten eines Satzes ersetzen: segs [{l: Text} | {p: Platzhalter}] */
function replaceIn(segs, needle, ph, { digits = false } = {}) {
  if (!needle || needle.length < 2) return segs;
  // Zahlen: keine Ziffer, kein Vorzeichen davor (sonst kehrte „4 Punkte“ in „−4 Punkte“ das Vorzeichen um); endet die
  // Schreibweise auf einen Buchstaben („4 Punkte“), darf keiner folgen („4 Punkten“)
  const tail = /\p{L}$/u.test(needle) ? '(?![\\p{L}\\d])' : '(?!\\d|,\\d)';
  const re = new RegExp(digits ? `(?<![\\d,.−+-])${esc(needle)}${tail}` : `(?<![\\p{L}\\d])${esc(needle)}(?![\\p{L}\\d])`, 'gu');
  const out = [];
  for (const sg of segs) {
    if (sg.p != null) { out.push(sg); continue; }
    let last = 0;
    for (const m of sg.l.matchAll(re)) {
      if (m.index > last) out.push({ l: sg.l.slice(last, m.index) });
      out.push({ p: ph });
      last = m.index + m[0].length;
    }
    if (last < sg.l.length) out.push({ l: sg.l.slice(last) });
  }
  return out;
}

/** Warum bleibt im Literaltext ein konkreter Fakt stehen? Grund oder null */
export function leftoverFact(segs) {
  const txt = segs.map((s) => (s.p != null ? ' X ' : s.l)).join('');
  if (/\d/.test(txt)) return 'Zahl ohne Datenbezug';
  if (/[„“"»«]/.test(txt)) return 'Zitat oder Titel ohne Datenbezug';
  if (WORLD_RE.test(txt)) return 'Name aus dem Spiel ohne Datenbezug';
  if (/(?<![\p{L}])(?:\p{Lu}{2,}|GmbH|KGaA)(?![\p{L}])/u.test(txt)) return 'Kürzel oder Rechtsform ohne Datenbezug';
  const raw = txt.split(/\s+/).filter(Boolean);
  const words = raw.map((x) => x.replace(/^[(–-]+|[.,;:!?)’'–-]+$/gu, ''));
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (NAMEN.has(w)) return `Name ohne Datenbezug: „${w}“`;
    if (/^(?:Herr|Frau|Dr|Prof)$/.test(w) && /^\p{Lu}/u.test(words[i + 1] ?? '')) return 'Person ohne Datenbezug';
    // zwei großgeschriebene Wörter hintereinander mitten im Satz (ohne Satzzeichen dazwischen): wohl ein Eigenname
    const start = i === 0 || /[.!?:]$/.test(raw[i - 1]);
    if (!start && w !== 'X' && !/[,;:.!?)–]$/.test(raw[i]) && /^\p{Lu}\p{Ll}/u.test(w) && /^\p{Lu}\p{Ll}/u.test(words[i + 1] ?? '')
      && !/^Wibor/.test(w) && !/^Wibor/.test(words[i + 1])) return `möglicher Eigenname: „${w} ${words[i + 1]}“`;
  }
  return null;
}

/**
 * Einen Satz in einen Baustein verwandeln. vals aus valueIndex(v). Liefert {t} oder {grund}.
 * forbid: zusätzliche verbotene Muster des Zwecks.
 */
export function templateSentence(sentence, v, vals = valueIndex(v), { forbid = [] } = {}) {
  let s = String(sentence ?? '').replace(/\s+/g, ' ').trim().replace(/(^|[\s(])-(?=\d)/g, '$1−');
  if (s.length < 20 || s.length > 320) return { grund: 'Länge' };
  if (s.split(' ').length < 4) return { grund: 'zu kurz' };
  const bad = textIssue(s, { forbid: [...FORBID_C, ...forbid] });
  if (bad) return { grund: `Prüfung: ${bad}` };
  let segs = [{ l: s }];
  // Texte (Namen, Firmen, formatierte Zahlen wie „2,3 %“): längste zuerst
  // klein geschriebene Werte nur, wenn sie Nomen-Fälle sind oder aus mehreren Wörtern bestehen (sonst träfe „staat“ jedes Wort)
  const strs = vals.filter((x) => x.str != null && x.str.length >= 3 && x.str.length <= 120 && (/^\p{Lu}/u.test(x.str) || /\d/.test(x.str) || x.filter || /\s/.test(x.str.trim())))
    .sort((a, b) => b.str.length - a.str.length || a.path.length - b.path.length);
  for (const x of strs) segs = replaceIn(segs, x.str, `{${x.path}${x.filter ? `|${x.filter}` : ''}}`, { digits: /^\d/.test(x.str) });
  // Zahlen in allen Schreibweisen (Prozent, Euro, Vorzeichen …)
  const nums = vals.filter((x) => x.num != null).flatMap((x) => numberForms(x.path, x.num)).sort((a, b) => b.s.length - a.s.length);
  for (const f of nums) segs = replaceIn(segs, f.s, f.ph, { digits: true });
  const left = leftoverFact(segs);
  if (left) return { grund: left };
  const t = segs.map((x) => (x.p != null ? x.p : lit(x.l))).join('');
  // Gegenprobe: der Baustein muss mit denselben Daten genau den Satz ergeben
  let back = '';
  try { back = feinschliff(new Session({ rules: () => undefined, v, rand: rng(1), where: 'lernen' }).seq(compile(t, 'lernen'))); } catch (e) { return { grund: `Syntax: ${e.message}` }; }
  if (back.replace(/\s+/g, ' ') !== feinschliff(s).replace(/\s+/g, ' ')) return { grund: 'Platzhalter ergeben den Satz nicht wieder' };
  return { t, ph: segs.filter((x) => x.p != null).length };
}

/**
 * Einen geprüften Modelltext zerlegen: {saetze: [{t, b, ph}], ganz: t|null, verworfen: [{b, grund}]}.
 * ganz: der ganze Text als Baustein, wenn jeder Satz übertragbar war (mindestens zwei Sätze).
 */
export function extract(text, v, { forbid = [] } = {}) {
  const vals = valueIndex(v);
  const out = { saetze: [], ganz: null, verworfen: [] };
  const list = saetze(String(text ?? '').slice(0, 4000)).slice(0, 24);
  for (const b of list) {
    const r = templateSentence(b, v, vals, { forbid });
    if (r.t) out.saetze.push({ t: r.t, b: b.slice(0, 320), ph: r.ph });
    else out.verworfen.push({ b: b.slice(0, 160), grund: r.grund });
  }
  if (out.saetze.length >= 2 && !out.verworfen.length) out.ganz = out.saetze.map((x) => x.t).join(' ');
  return out;
}

/** Vergleichsschlüssel eines Bausteins (Dubletten) */
export const bausteinKey = (t) => norm(String(t).replace(/\{[^}]*\}/g, ' X '));
