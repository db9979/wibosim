// Offline-Textmaschine: Grammatik-Vorlagen, deterministische Auswahl, Wiederholungsschutz.
//
// Regel-Syntax (ausführlich in docs/OFFLINE-TEXTE.md):
//   Regel        Liste von Alternativen. Eine Alternative ist ein Text oder {t, w, if}: t Text (oder Liste von Texten =
//                weitere Alternativen), w Gewicht (Standard 1), if Bedingung (Text wie 'anstieg & !krise' oder Funktion(v)).
//   <name>       Regel einsetzen (erst im Zweck, dann im Gebiet, dann im Gemeinsamen). Im Namen darf {pfad} stehen:
//                <stimme_{gruppe.id}>. <name@pfad> rendert die Regel mit x = Wert unter pfad ({x.feld} in der Regel).
//   <name:akk>   Regel im Fall nom|gen|dat|akk: der Baustein steht im Nominativ, die führende Nominalgruppe wird gebeugt
//                („der Vergleich im Modus X“ → „den Vergleich im Modus X“). Auch <name@pfad:dat>.
//   {pfad|f:a}   Wert aus den Daten bzw. Variablen, optional mit Filtern (de.js FILTERS), z. B. {gruppe|dat}, {wert|pct}.
//                {x|dat} beugt Objekte aus nomen() und ebenso Texte, die mit einem Artikel im Nominativ beginnen.
//   [a|b|c]      Alternativen im Satz (verschachtelbar).
//   [?text]      optionaler Teil (halbe Wahrscheinlichkeit), [?30:text] mit 30 %.
//   [?flag:text] nur wenn die Bedingung gilt, [?!flag:text] nur wenn nicht. Bedingungen: flag, !flag, a & b, a | b.
//   [~a|b|c]     alle Teile in gemischter Reihenfolge, mit Leerzeichen verbunden (Satzreihenfolge-Varianten).
//   [~&a|b|c]    alle Teile gemischt als Aufzählung: „a, b und c“.
//   \[ \] \{ \} \< \> \|   Zeichen wörtlich.
//
// Determinismus: kein Math.random. Jede Auswahl kommt aus einem kleinen Zufallsgenerator, dessen Startwert ein Hash
// aus Zweck, Daten (bzw. ctx.seed), Tag und Zähler ist. Gleiche Eingaben im selben Zustand → gleicher Text.
//
// Wiederholungsschutz (Gedächtnis, persistiert über OffText.snapshot): je Auswahlstelle die zuletzt gewählten
// Alternativen (gemieden, solange es andere gibt) und je Zweck die Sätze der letzten Texte (gleiche oder sehr ähnliche
// Sätze – Trigramm-Ähnlichkeit – führen zu einem neuen Versuch). Speichergrenzen: MAX_SITES Auswahlstellen,
// SENT_KEEP Sätze je Zweck, SENT_DAYS Tage.
import { FILTERS, feinschliff, saetze, beuge } from './de.js';

/** Fall-Angabe am Regelnamen: <regel:dat>, <regel@pfad:akk> */
const KASUS_RE = /:(nom|gen|dat|akk)$/;
/** Filter, die Zahlen runden oder in Worte fassen – ihre Ausgabe gilt für die Zahlenprüfung als belegt */
const ERZAEHLT = new Set(['rund', 'anteil', 'faktor', 'ordnung']);

export const MAX_SITES = 8000;
export const SENT_KEEP = 48;   // 32 senkte die Satzvielfalt der Offline-Texte unter 90 % (coachfrage.test.js)
export const SENT_DAYS = 12;
export const SIMILAR = 0.82;
export const HIST_KEEP = 400;
/** Eröffnungen: erste OPEN_WORDS Wörter eines Textes; je Zweck merkt sich das Gedächtnis die letzten OPEN_KEEP */
export const OPEN_WORDS = 3;
export const OPEN_KEEP = 10;
/** Gewichtsfaktor für Alternativen, deren Eröffnung zuletzt schon vorkam */
export const OPEN_PENALTY = 0.05;
/** Gedächtnis je Spieler: gelesene Sätze (Prüfsummen), Eröffnungen, Zahl der Spieler (älteste fallen heraus) */
export const PLAYER_SENT = 200;
export const PLAYER_OPEN = 40;
export const MAX_PLAYERS = 600;

// ---------------------------------------------------------------- Hash und Zufall
/** FNV-1a über Codepoints, 32 Bit */
export function fnv(s) {
  let h = 2166136261;
  for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** Mulberry32: kleiner, schneller Generator (deterministisch) */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** stabile Textform von Daten (Schlüssel sortiert, gekürzt) für den Startwert */
export function stable(x, depth = 0) {
  if (x == null || typeof x !== 'object') return typeof x === 'function' ? 'fn' : JSON.stringify(x) ?? '';
  if (depth > 4) return '…';
  if (Array.isArray(x)) return `[${x.slice(0, 20).map((v) => stable(v, depth + 1)).join(',')}]`;
  return `{${Object.keys(x).sort().slice(0, 40).map((k) => `${k}:${stable(x[k], depth + 1)}`).join(',')}}`;
}

// ---------------------------------------------------------------- Parser
// Knoten: {k:'t', v} Text · {k:'r', name: Knoten[]} Regel · {k:'s', path, filters} Platzhalter ·
//         {k:'a', alts: Knoten[][], site} Alternativen · {k:'o', p, cond, neg, seq} optional · {k:'m', parts} gemischt
const cache = new Map();

function parse(src, where) {
  const s = String(src);
  let i = 0;
  const err = (m) => { throw new Error(`offtext: ${m} in „${s.slice(0, 80)}“ (${where})`); };
  function seq(stops) {
    const out = [];
    let buf = '';
    const flush = () => { if (buf) { out.push({ k: 't', v: buf }); buf = ''; } };
    while (i < s.length) {
      const c = s[i];
      if (c === '\\' && i + 1 < s.length) { buf += s[i + 1]; i += 2; continue; }
      if (stops.includes(c)) break;
      if (c === '{') {
        flush();
        const j = s.indexOf('}', i);
        if (j < 0) err('„}“ fehlt');
        const body = s.slice(i + 1, j).trim();
        const [path, ...fs] = body.split('|').map((x) => x.trim());
        out.push({ k: 's', path, filters: fs.map((f) => { const [n, ...args] = f.split(':'); return { n, args }; }) });
        i = j + 1; continue;
      }
      if (c === '<') {
        flush();
        i++;
        const name = seq(['>']);
        if (s[i] !== '>') err('„>“ fehlt');
        i++;
        out.push({ k: 'r', name });
        continue;
      }
      if (c === '[') {
        flush();
        const at = `${where}@${i}`;
        i++;
        let mode = 'a', p = 0.5, cond = null, neg = false, liste = false;
        if (s[i] === '?') {
          mode = 'o'; i++;
          const m = /^(!?)([\p{L}\d_.&|! ]+?):/u.exec(s.slice(i, i + 60));
          if (m && (/^\d+$/.test(m[2].trim()) || /^[\p{L}\d_.]+(?:\s*[&|]\s*!?[\p{L}\d_.]+)*$/u.test(m[2].trim()))) {
            const body = m[2].trim();
            if (/^\d+$/.test(body)) p = Number(body) / 100;
            // „!a & b“: das Ausrufezeichen gilt nur dem ersten Glied (wie in cond), nicht der ganzen Bedingung
            else if (m[1] === '!' && /[&|]/.test(body)) cond = `!${body}`;
            else { cond = body; neg = m[1] === '!'; }
            i += m[0].length;
          }
        } else if (s[i] === '~') { mode = 'm'; i++; if (s[i] === '&') { liste = true; i++; } }
        const alts = [seq(['|', ']'])];
        while (s[i] === '|') { i++; alts.push(seq(['|', ']'])); }
        if (s[i] !== ']') err('„]“ fehlt');
        i++;
        if (mode === 'o') out.push({ k: 'o', p, cond, neg, seq: alts.length === 1 ? alts[0] : [{ k: 'a', alts, site: `${at}a` }], site: at });
        else if (mode === 'm') out.push({ k: 'm', parts: alts, site: at, liste });
        else out.push({ k: 'a', alts, site: at });
        continue;
      }
      buf += c; i++;
    }
    flush();
    return out;
  }
  const r = seq([]);
  if (i < s.length) err(`unerwartetes „${s[i]}“`);
  return r;
}
export function compile(src, where = '') {
  const key = `${where}\u0001${src}`;
  let c = cache.get(key);
  if (!c) { c = parse(src, where); cache.set(key, c); }
  return c;
}

// ---------------------------------------------------------------- Stabile Kennungen der Varianten (Werkstatt)
/**
 * Quelltext einer Alternative in fester Form (ohne Gewichte): Text, Bedingung, verschachtelte Alternativen. Grundlage der
 * stabilen Kennung – Gewichte (auch die der Stilmarken) dürfen sich ändern, ohne dass Bewertungen verloren gehen.
 */
export function altSrc(a) {
  if (typeof a === 'string') return a;
  if (Array.isArray(a)) return `[${a.map(altSrc).join('|')}]`;
  if (a && typeof a === 'object') return `{${typeof a.if === 'string' ? a.if : typeof a.if === 'function' ? 'fn' : ''}:${altSrc(a.t ?? '')}}`;
  return '';
}
const h36 = (x) => fnv(x).toString(36);
/**
 * Stabile Kennung einer Variante: „Zweck/Regel~Prüfsumme“. Die Prüfsumme hängt am Text der Alternative und am Weg
 * dorthin (Regel, umgebende Alternativen, Stelle im Satz), nicht an ihrem Index – eingefügte oder entfernte Alternativen
 * verschieben Bewertungen und Abschaltungen also nicht. Der Weg ist selbst eine Prüfsumme (kurz, auch bei tiefer
 * Verschachtelung); oben steht der Regelname.
 */
export const variantKey = (zweck, regel, h) => `${zweck}/${regel}~${h}`;
/** Prüfsumme einer Regel-Alternative unter dem Weg pfad (Regelname bzw. Prüfsumme der umgebenden Alternative) */
export const altHash = (pfad, a) => h36(`${pfad}\u0002${altSrc(a)}`);
/** Prüfsumme einer Alternative im Satz ([a|b]): Weg der umgebenden Regel-Alternative, Stelle im Quelltext, Knoten */
export const inlineHash = (pfad, pos, nodes) => h36(`${pfad}\u0003${pos}\u0003${nodeSrc(nodes)}`);
/** Knoten in fester Form, ohne Positions-Stellen (die tragen den Index der umgebenden Alternative) */
const nodeSrc = (nodes) => JSON.stringify(nodes, (k, v) => (k === 'site' ? undefined : v));
// Zwischenspeicher: Liste bzw. Knoten (aus dem Korpus, stabil) → Weg → Prüfsummen der Alternativen
const hashCache = new WeakMap();
function hashesOf(obj, pfad, make) {
  let m = hashCache.get(obj);
  if (!m) { m = new Map(); hashCache.set(obj, m); }
  let r = m.get(pfad);
  if (!r) { r = make(); if (m.size < 64) m.set(pfad, r); }
  return r;
}
/** Stelle im Quelltext aus der Positions-Stelle eines Knotens („…@45“ bzw. „…@45a“) */
export const posOf = (site) => String(site).slice(String(site).lastIndexOf('@') + 1);

// ---------------------------------------------------------------- Bedingungen
/** Bedingung prüfen: Funktion(v) oder Text 'a & !b | c' (UND bindet stärker als ODER); Vergleiche 'x>=3' und 'art=="einigung"' erlaubt */
export function cond(c, v) {
  if (c == null || c === '') return true;
  if (typeof c === 'function') { try { return !!c(v); } catch { return false; } }
  return String(c).split('|').some((or) => or.split('&').every((term) => {
    let t = term.trim();
    let neg = false;
    while (t.startsWith('!')) { neg = !neg; t = t.slice(1).trim(); }
    const m = /^([\p{L}\d_.]+)\s*(>=|<=|==|!=|>|<)\s*(-?[\d.]+)$/u.exec(t);
    const q = /^([\p{L}\d_.]+)\s*(==|!=)\s*"([^"]*)"$/u.exec(t);
    let ok;
    if (q) ok = (String(get(v, q[1]) ?? '') === q[3]) === (q[2] === '==');
    else if (m) {
      const a = Number(get(v, m[1])), b = Number(m[3]);
      ok = m[2] === '>=' ? a >= b : m[2] === '<=' ? a <= b : m[2] === '>' ? a > b : m[2] === '<' ? a < b : m[2] === '==' ? a === b : a !== b;
    } else {
      const x = get(v, t);
      ok = Array.isArray(x) ? x.length > 0 : !!x;
    }
    return neg ? !ok : ok;
  }));
}
export function get(v, path) {
  let x = v;
  for (const p of String(path).split('.')) { if (x == null) return undefined; x = x[p]; }
  return x;
}

// ---------------------------------------------------------------- Gedächtnis
/** Gedächtnis der Textmaschine: Auswahlstellen und Sätze je Zweck. Rein im Speicher; OffText speichert snapshot(). */
export class Memory {
  constructor(sv = null) {
    this.sites = new Map(Object.entries(sv?.sites ?? {}));      // Stelle → [zuletzt gewählte Alternativen, neueste zuletzt]
    this.sents = new Map(Object.entries(sv?.sents ?? {}));      // Zweck → [{s, d}]
    // Zweck → Hashes der Sätze der letzten Texte (länger als sents, nur für gleiche Sätze), gespeichert als Text
    this.hist = new Map(Object.entries(sv?.hist ?? {}).map(([k, v]) => [k, unpack(v)]));
    this.histSet = new Map();
    this.tri = new Map();                                       // Satz → Trigramme (nur im Speicher)
    // Zweck → Prüfsummen der Eröffnungen (erste 3 Wörter) der letzten OPEN_KEEP Texte
    this.opens = new Map(Object.entries(sv?.opens ?? {}).map(([k, v]) => [k, unpack(v)]));
  }
  openings(purpose) { return this.opens.get(purpose) ?? []; }
  addOpening(purpose, h) {
    if (!h) return;
    const a = this.opens.get(purpose) ?? [];
    a.push(h);
    while (a.length > OPEN_KEEP) a.shift();
    this.opens.set(purpose, a);
    if (this.opens.size > 400) this.opens.delete(this.opens.keys().next().value);
  }
  recent(site) { return this.sites.get(site) ?? null; }
  pick(site, idx, keep) {
    const a = this.sites.get(site) ?? [];
    a.push(idx);
    while (a.length > keep) a.shift();
    this.sites.delete(site);
    this.sites.set(site, a);
    if (this.sites.size > MAX_SITES) this.sites.delete(this.sites.keys().next().value);
  }
  sentences(purpose) { return this.sents.get(purpose) ?? []; }
  addSentences(purpose, list, day) {
    const a = (this.sents.get(purpose) ?? []).filter((x) => !(Number.isFinite(day) && Number.isFinite(x.d) && day - x.d > SENT_DAYS) && !(Number.isFinite(day) && x.d > day));
    for (const s of list) a.push({ s: norm(s).slice(0, 220), d: Number.isFinite(day) ? day : null });
    while (a.length > SENT_KEEP) a.shift();
    this.sents.set(purpose, a);
    if (this.sents.size > 400) this.sents.delete(this.sents.keys().next().value);
    const h = this.hist.get(purpose) ?? [];
    for (const s of list) { const n = norm(s); if (n.length >= 12) h.push(fnv(n)); }
    while (h.length > HIST_KEEP) h.shift();
    this.hist.set(purpose, h);
    this.histSet.delete(purpose);
    if (this.hist.size > 400) this.hist.delete(this.hist.keys().next().value);
  }
  /** Wurde dieser (normalisierte) Satz in den letzten HIST_KEEP Sätzen des Zwecks schon verwendet? */
  seen(purpose, n) {
    let set = this.histSet.get(purpose);
    if (!set) { set = new Set(this.hist.get(purpose) ?? []); this.histSet.set(purpose, set); }
    return set.has(fnv(n));
  }
  trigrams(s) {
    let t = this.tri.get(s);
    if (!t) { t = trigrams(s); this.tri.set(s, t); if (this.tri.size > 20000) this.tri.clear(); }
    return t;
  }
  snapshot() {
    return { sites: Object.fromEntries(this.sites), sents: Object.fromEntries(this.sents), hist: Object.fromEntries([...this.hist].map(([k, v]) => [k, pack(v)])),
      opens: Object.fromEntries([...this.opens].map(([k, v]) => [k, pack(v)])) };
  }
}
/** Prüfsummen kompakt als Text (Basis 36, durch Komma getrennt) */
export const pack = (a) => a.map((x) => x.toString(36)).join(',');
export const unpack = (v) => String(v ?? '').split(',').filter(Boolean).map((x) => parseInt(x, 36)).filter(Number.isFinite);

/**
 * Gedächtnis je Spieler für Texte, die ein Spieler selbst liest (Wochenbrief, Urkunden, Tagebuch, Postfach …): Prüfsummen
 * der zuletzt gelesenen Sätze (Ringpuffer PLAYER_SENT) und Eröffnungen (PLAYER_OPEN), zweckübergreifend und über Saisons
 * hinweg. Höchstens MAX_PLAYERS Spieler; wer am längsten nichts gelesen hat, fällt zuerst heraus. forget() beim Löschen.
 */
export class PlayerMemory {
  constructor(sv = null) {
    this.p = new Map();
    for (const [id, x] of Object.entries(sv ?? {})) this.p.set(id, { s: unpack(x?.s).slice(-PLAYER_SENT), o: unpack(x?.o).slice(-PLAYER_OPEN) });
    this.sets = new Map();
    while (this.p.size > MAX_PLAYERS) this.p.delete(this.p.keys().next().value);
  }
  has(id) { return this.p.has(String(id)); }
  /** Hat der Spieler diesen (normalisierten) Satz schon gelesen? */
  seen(id, n) {
    const k = String(id);
    const x = this.p.get(k);
    if (!x) return false;
    let set = this.sets.get(k);
    if (!set) { set = new Set(x.s); this.sets.set(k, set); }
    return set.has(fnv(n));
  }
  openings(id) { return this.p.get(String(id))?.o ?? []; }
  /** gelesene Sätze und Eröffnung eines angenommenen Textes merken */
  add(id, sents, open) {
    const k = String(id);
    const x = this.p.get(k) ?? { s: [], o: [] };
    for (const s of sents) { const n = norm(s); if (n.length >= 12) x.s.push(fnv(n)); }
    if (open) x.o.push(open);
    if (x.s.length > PLAYER_SENT) x.s.splice(0, x.s.length - PLAYER_SENT);
    if (x.o.length > PLAYER_OPEN) x.o.splice(0, x.o.length - PLAYER_OPEN);
    this.p.delete(k);
    this.p.set(k, x);
    this.sets.delete(k);
    while (this.p.size > MAX_PLAYERS) { const old = this.p.keys().next().value; this.p.delete(old); this.sets.delete(old); }
  }
  forget(id) { const k = String(id); this.sets.delete(k); return this.p.delete(k); }
  get size() { return this.p.size; }
  snapshot() { return Object.fromEntries([...this.p].map(([k, x]) => [k, { s: pack(x.s), o: pack(x.o) }])); }
}

/** Eröffnung eines Textes: Prüfsumme der ersten OPEN_WORDS Wörter (normalisiert) oder 0, wenn der Text kürzer ist */
export function openHash(text, complete = true) {
  const t = String(text ?? '');
  // nur der Anfang zählt: mehr als OPEN_WORDS Wörter im Ausschnitt heißt, die ersten sind vollständig
  let w = norm(t.length > 160 ? t.slice(0, 160) : t).split(' ').filter(Boolean);
  if (t.length > 160 && w.length <= OPEN_WORDS) w = norm(t).split(' ').filter(Boolean);
  if (w.length < OPEN_WORDS || (!complete && w.length === OPEN_WORDS)) return 0;
  return fnv(w.slice(0, OPEN_WORDS).join(' '));
}
/** Satz in Vergleichsform: klein, Zahlen als #, nur Buchstaben und Leerzeichen */
export function norm(s) { return String(s ?? '').toLowerCase().replace(/\d+(?:[.,]\d+)*/g, '#').replace(/[^\p{L}#]+/gu, ' ').trim(); }
export function trigrams(s) {
  const t = ` ${norm(s)} `;
  const out = new Set();
  for (let i = 0; i + 3 <= t.length; i++) out.add(t.slice(i, i + 3));
  return out;
}
export function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let n = 0;
  const [x, y] = a.size < b.size ? [a, b] : [b, a];
  for (const v of x) if (y.has(v)) n++;
  return n / (a.size + b.size - n);
}

// ---------------------------------------------------------------- Rendern
/**
 * Ein Durchlauf: rendert eine Regel mit Variablen v. rules(name) liefert die Alternativen einer Regel (oder undefined).
 * memo: Memory oder null. Gewählte Alternativen landen in picks (erst nach Annahme des Textes ins Gedächtnis).
 */
export class Session {
  constructor({ rules, v, rand, memo = null, where = '', avoid = 0.6, tune = null, opens = null }) {
    this.rules = rules; this.v = v; this.rand = rand; this.memo = memo; this.where = where; this.avoid = avoid;
    // Werkstatt-Haken (werkstatt.js): tune(stelle, i) → Gewichtsfaktor einer Alternative (0 = abgeschaltet, sonst > 0)
    this.tune = tune;
    this.picks = [];
    this.cur = null;   // umgebende Regel-Alternative {regel, pfad} (stabile Kennungen der Alternativen im Satz)
    this.depth = 0;
    this.missing = [];
    this.derived = [];
    // Eröffnungs-Schutz: opens = Prüfsummen zuletzt verwendeter Eröffnungen; lead = bisher ausgegebener Textanfang
    this.opens = opens?.size ? opens : null;
    this.track = false;
    this.lead = '';
    this.leadDone = false;   // Eröffnung steht fest (nur noch anhängen)
  }
  /** Steht die Ausgabe noch in der Eröffnung (weniger als OPEN_WORDS vollständige Wörter)? */
  inOpening() {
    if (!this.track || !this.opens || this.leadDone) return false;
    if (openHash(this.lead, false)) { this.leadDone = true; return false; }
    return true;
  }
  /** Eröffnung, die eine Alternative ergäbe, soweit sie ohne Auswahl feststeht (Text und Platzhalter am Anfang), sonst 0 */
  peekOpen(nodes) {
    let t = this.lead;
    for (const nd of nodes) {
      if (nd.k === 't') t += nd.v;
      else if (nd.k === 's') { const x = this.slotValue(nd); if (x == null) return 0; t += x; }
      else return 0;
      const h = openHash(t, false);
      if (h) return h;
    }
    // Ende der Alternative: das letzte Wort gilt als vollständig („[Kurz vor der|Wenige Tage vor] Wahl“)
    return openHash(t, true);
  }
  /** Regel nach Namen rendern ('' wenn unbekannt → offener Platzhalter, die Prüfung schlägt an) */
  rule(name) {
    const alts = this.rules(name);
    if (!alts) { this.missing.push(name); return `<${name}>`; }
    if (++this.depth > 40) throw new Error(`offtext: Regel zu tief verschachtelt (${name})`);
    try { return this.choose(alts, `${this.where}/${name}`, { regel: name, pfad: name }); } finally { this.depth--; }
  }
  /** Alternative aus einer Regel wählen (Bedingungen, Gewichte, Gedächtnis) und rendern */
  choose(alts, siteKey, ort = null) {
    const list = Array.isArray(alts) ? alts : [alts];
    const ok = [];
    // ort: {regel, pfad} – Weg zur Liste; je Alternative eine stabile Kennung (variantKey) aus ihrem Text
    const hs = ort ? hashesOf(list, ort.pfad, () => list.map((a) => altHash(ort.pfad, a))) : null;
    const key = (i) => (hs ? { pfad: hs[i], id: variantKey(this.where, ort.regel, hs[i]) } : {});
    list.forEach((a, i) => {
      if (a && typeof a === 'object' && !Array.isArray(a)) { if (cond(a.if, this.v)) ok.push({ i, w: a.w ?? 1, t: a.t, ...key(i) }); }
      else ok.push({ i, w: 1, t: a, ...key(i) });
    });
    if (!ok.length) return '';
    const idx = this.#weighted(ok, siteKey, (x) => (typeof x.t === 'string' ? compile(x.t, `${siteKey}.${x.i}`) : null));
    const pick = ok[idx];
    this.#note(siteKey, pick.i, list.length, pick.id);
    const next = ort ? { regel: ort.regel, pfad: pick.pfad } : null;
    if (Array.isArray(pick.t)) return this.choose(pick.t, `${siteKey}.${pick.i}`, next);
    const prev = this.cur;
    this.cur = next;
    try { return this.seq(compile(pick.t, `${siteKey}.${pick.i}`)); } finally { this.cur = prev; }
  }
  #weighted(ok, site, nodesOf = null) {
    if (ok.length === 1) return 0;
    const recent = this.memo?.recent(site) ?? [];
    const pending = this.picks.filter((p) => p.site === site).map((p) => p.i);
    const used = new Set([...recent, ...pending]);
    // Werkstatt: Faktor je Alternative (Bewertungen, abgeschaltet = 0); sind alle abgeschaltet, gilt keiner
    const fac = this.tune ? ok.map((x) => { const f = Number(this.tune(site, x.i, x.id)); return Number.isFinite(f) && f >= 0 ? f : 1; }) : null;
    const live = !fac || fac.some((f) => f > 0);
    const f = (j) => (fac && live ? fac[j] : 1);
    let pool = ok.map((x, j) => ({ j, w: used.has(x.i) ? 0 : Math.max(0, x.w) * f(j) }));
    // Eröffnungs-Schutz: Alternativen, deren Textanfang zuletzt schon so begann, nur noch selten wählen
    if (nodesOf && this.inOpening()) {
      for (const x of pool) {
        if (!x.w) continue;
        const nodes = nodesOf(ok[x.j]);
        const h = nodes ? this.peekOpen(nodes) : 0;
        if (h && this.opens.has(h)) x.w *= OPEN_PENALTY;
      }
    }
    if (!pool.some((x) => x.w > 0)) {
      // alles kürzlich gewählt: die am längsten nicht gewählte Alternative
      const order = [...recent, ...pending];
      let best = 0, bestAt = Infinity;
      ok.forEach((x, j) => { if (f(j) <= 0) return; const at = order.lastIndexOf(x.i); if (at < bestAt) { bestAt = at; best = j; } });
      return best;
    }
    const sum = pool.reduce((a, x) => a + x.w, 0);
    let r = this.rand() * sum;
    for (const x of pool) { r -= x.w; if (r < 0) return x.j; }
    return pool.filter((x) => x.w > 0).at(-1).j;
  }
  #note(site, i, n, id = null) {
    if (n < 2) return;
    this.picks.push({ site, i, keep: Math.max(1, Math.min(12, Math.floor((n - 1) * this.avoid) || 1)), ...(id ? { id } : {}) });
  }
  seq(nodes) {
    let out = '';
    for (const nd of nodes) out += this.node(nd);
    return out;
  }
  node(nd) {
    switch (nd.k) {
      case 't': if (this.track) this.lead += nd.v; return nd.v;
      case 'r': {
        const tr = this.track;
        this.track = false;
        let full;
        try { full = this.seq(nd.name).trim(); } finally { this.track = tr; }
        // <regel:akk>: Baustein steht im Nominativ, gebraucht wird ein anderer Fall (de.js beuge)
        const fm = KASUS_RE.exec(full);
        if (fm) full = full.slice(0, fm.index);
        const at = full.indexOf('@');
        let out;
        if (at < 0) out = this.rule(full);
        else {
          // <regel@pfad>: Regel mit x = Wert unter pfad (z. B. ein Listeneintrag) rendern
          const prev = this.v.x;
          this.v.x = get(this.v, full.slice(at + 1));
          try { out = this.rule(full.slice(0, at)); } finally { this.v.x = prev; }
        }
        return fm ? beuge(out, fm[1]) : out;
      }
      case 's': return this.slot(nd);
      case 'a': {
        const site = nd.site;
        const c = this.cur;
        const hs = c ? hashesOf(nd, c.pfad, () => nd.alts.map((a) => inlineHash(c.pfad, posOf(site), a))) : null;
        const ok = nd.alts.map((a, i) => ({ i, w: 1, t: a, ...(hs ? { id: variantKey(this.where, c.regel, hs[i]) } : {}) }));
        const j = this.#weighted(ok, site, (x) => x.t);
        this.#note(site, j, ok.length, ok[j].id);
        return this.seq(nd.alts[j]);
      }
      case 'o': {
        if (nd.cond != null) { const c = cond(nd.cond, this.v); return (nd.neg ? !c : c) ? this.seq(nd.seq) : ''; }
        // optionaler Teil: im Gedächtnis zählt „mit/ohne“ wie eine Auswahl aus zwei Alternativen
        const site = nd.site;
        const recent = this.memo?.recent(site) ?? [];
        let take = this.rand() < nd.p;
        if (recent.length >= 2 && recent.at(-1) === recent.at(-2) && recent.at(-1) === (take ? 1 : 0) && nd.p > 0.15 && nd.p < 0.85) take = !take;
        this.picks.push({ site, i: take ? 1 : 0, keep: 2, o: 1 });   // o: optionaler Teil (keine Variante für die Werkstatt)
        return take ? this.seq(nd.seq) : '';
      }
      case 'm': {
        const before = this.lead;
        const parts = nd.parts.map((p) => this.seq(p).trim()).filter(Boolean);
        for (let i = parts.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [parts[i], parts[j]] = [parts[j], parts[i]]; }
        const out = !nd.liste || parts.length < 2 ? parts.join(' ') : `${parts.slice(0, -1).join(', ')} und ${parts.at(-1)}`;
        if (this.track) { this.lead = before + out; this.leadDone = false; }
        return out;
      }
      default: return '';
    }
  }
  /** Wert eines Platzhalters ohne Nebenwirkung (für den Blick auf die Eröffnung); null, wenn er nicht feststeht */
  slotValue(nd) {
    let x = get(this.v, nd.path);
    if (x === undefined) return null;
    for (const f of nd.filters) { const fn = FILTERS[f.n]; if (!fn) return null; x = fn(x, ...f.args); }
    if (x == null) return '';
    if (typeof x === 'object') return x.nom ?? null;
    return typeof x === 'number' ? FILTERS.zahl(x) : String(x);
  }
  slot(nd) {
    const out = this.slotRaw(nd);
    if (this.track) this.lead += out;
    return out;
  }
  slotRaw(nd) {
    let x = get(this.v, nd.path);
    if (x === undefined) { this.missing.push(nd.path); return `{${nd.path}}`; }
    let erzaehlt = false;
    for (const f of nd.filters) {
      const fn = FILTERS[f.n];
      if (!fn) { this.missing.push(`${nd.path}|${f.n}`); return `{${nd.path}|${f.n}}`; }
      x = fn(x, ...f.args);
      if (ERZAEHLT.has(f.n)) erzaehlt = true;
    }
    // gerundete bzw. erzählte Zahlen stammen aus den Daten: für die Zahlenprüfung vormerken
    if (erzaehlt && x != null) this.derived.push(String(x));
    if (x == null) return '';
    if (typeof x === 'object') { if (x.nom) return x.nom; this.missing.push(nd.path); return `{${nd.path}}`; }
    return typeof x === 'number' ? FILTERS.zahl(x) : String(x);
  }
}

/**
 * Satzliste und Ähnlichkeit eines Textes gegen die Sätze im Gedächtnis: {exact, maxSim, older, spieler, sents}.
 * player: {mem: PlayerMemory, id} – zählt Sätze, die dieser Spieler schon gelesen hat (spieler).
 */
export function repeatScore(text, memo, purpose, player = null) {
  const sents = saetze(text);
  const recent = memo ? memo.sentences(purpose) : [];
  if (!memo) return { exact: 0, maxSim: 0, older: 0, spieler: 0, sents };
  const set = new Set(recent.map((x) => x.s));
  let exact = 0, maxSim = 0, older = 0, spieler = 0;
  for (const s of sents) {
    const n = norm(s);
    if (n.length < 12) continue;   // ganz kurze Sätze („An die Arbeit.“) zählen nicht
    if (player && player.mem.seen(player.id, n)) spieler++;
    if (set.has(n.slice(0, 220))) { exact++; continue; }
    if (memo.seen(purpose, n)) older++;
    const t = memo.trigrams(n);
    for (const r of recent) { const j = jaccard(t, memo.trigrams(r.s)); if (j > maxSim) maxSim = j; }
  }
  return { exact, maxSim, older, spieler, sents };
}

export { feinschliff, saetze };
