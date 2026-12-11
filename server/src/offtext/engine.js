// Offline-Textmaschine: Grammatik-Vorlagen, deterministische Auswahl, Wiederholungsschutz.
//
// Regel-Syntax (ausführlich in docs/OFFLINE-TEXTE.md):
//   Regel        Liste von Alternativen. Eine Alternative ist ein Text oder {t, w, if}: t Text (oder Liste von Texten =
//                weitere Alternativen), w Gewicht (Standard 1), if Bedingung (Text wie 'anstieg & !krise' oder Funktion(v)).
//   <name>       Regel einsetzen (erst im Zweck, dann im Gebiet, dann im Gemeinsamen). Im Namen darf {pfad} stehen:
//                <stimme_{gruppe.id}>. <name@pfad> rendert die Regel mit x = Wert unter pfad ({x.feld} in der Regel).
//   {pfad|f:a}   Wert aus den Daten bzw. Variablen, optional mit Filtern (de.js FILTERS), z. B. {gruppe|dat}, {wert|pct}.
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
import { FILTERS, feinschliff, saetze } from './de.js';

export const MAX_SITES = 8000;
export const SENT_KEEP = 48;
export const SENT_DAYS = 12;
export const SIMILAR = 0.82;
export const HIST_KEEP = 400;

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
    this.hist = new Map(Object.entries(sv?.hist ?? {}).map(([k, v]) => [k, String(v).split(',').filter(Boolean).map((x) => parseInt(x, 36))]));
    this.histSet = new Map();
    this.tri = new Map();                                       // Satz → Trigramme (nur im Speicher)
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
    return { sites: Object.fromEntries(this.sites), sents: Object.fromEntries(this.sents), hist: Object.fromEntries([...this.hist].map(([k, v]) => [k, v.map((x) => x.toString(36)).join(',')])) };
  }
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
  constructor({ rules, v, rand, memo = null, where = '', avoid = 0.6, tune = null }) {
    this.rules = rules; this.v = v; this.rand = rand; this.memo = memo; this.where = where; this.avoid = avoid;
    // Werkstatt-Haken (werkstatt.js): tune(stelle, i) → Gewichtsfaktor einer Alternative (0 = abgeschaltet, sonst > 0)
    this.tune = tune;
    this.picks = [];
    this.depth = 0;
    this.missing = [];
  }
  /** Regel nach Namen rendern ('' wenn unbekannt → offener Platzhalter, die Prüfung schlägt an) */
  rule(name) {
    const alts = this.rules(name);
    if (!alts) { this.missing.push(name); return `<${name}>`; }
    if (++this.depth > 40) throw new Error(`offtext: Regel zu tief verschachtelt (${name})`);
    try { return this.choose(alts, `${this.where}/${name}`); } finally { this.depth--; }
  }
  /** Alternative aus einer Regel wählen (Bedingungen, Gewichte, Gedächtnis) und rendern */
  choose(alts, siteKey) {
    const list = Array.isArray(alts) ? alts : [alts];
    const ok = [];
    list.forEach((a, i) => {
      if (a && typeof a === 'object' && !Array.isArray(a)) { if (cond(a.if, this.v)) ok.push({ i, w: a.w ?? 1, t: a.t }); }
      else ok.push({ i, w: 1, t: a });
    });
    if (!ok.length) return '';
    const idx = this.#weighted(ok, siteKey);
    const pick = ok[idx];
    this.#note(siteKey, pick.i, list.length);
    if (Array.isArray(pick.t)) return this.choose(pick.t, `${siteKey}.${pick.i}`);
    return this.seq(compile(pick.t, `${siteKey}.${pick.i}`));
  }
  #weighted(ok, site) {
    if (ok.length === 1) return 0;
    const recent = this.memo?.recent(site) ?? [];
    const pending = this.picks.filter((p) => p.site === site).map((p) => p.i);
    const used = new Set([...recent, ...pending]);
    // Werkstatt: Faktor je Alternative (Bewertungen, abgeschaltet = 0); sind alle abgeschaltet, gilt keiner
    const fac = this.tune ? ok.map((x) => { const f = Number(this.tune(site, x.i)); return Number.isFinite(f) && f >= 0 ? f : 1; }) : null;
    const live = !fac || fac.some((f) => f > 0);
    const f = (j) => (fac && live ? fac[j] : 1);
    let pool = ok.map((x, j) => ({ j, w: used.has(x.i) ? 0 : Math.max(0, x.w) * f(j) }));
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
  #note(site, i, n) {
    if (n < 2) return;
    this.picks.push({ site, i, keep: Math.max(1, Math.min(12, Math.floor((n - 1) * this.avoid) || 1)) });
  }
  seq(nodes) {
    let out = '';
    for (const nd of nodes) out += this.node(nd);
    return out;
  }
  node(nd) {
    switch (nd.k) {
      case 't': return nd.v;
      case 'r': {
        const full = this.seq(nd.name).trim();
        const at = full.indexOf('@');
        if (at < 0) return this.rule(full);
        // <regel@pfad>: Regel mit x = Wert unter pfad (z. B. ein Listeneintrag) rendern
        const prev = this.v.x;
        this.v.x = get(this.v, full.slice(at + 1));
        try { return this.rule(full.slice(0, at)); } finally { this.v.x = prev; }
      }
      case 's': return this.slot(nd);
      case 'a': {
        const site = nd.site;
        const ok = nd.alts.map((a, i) => ({ i, w: 1, t: a }));
        const j = this.#weighted(ok, site);
        this.#note(site, j, ok.length);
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
        const parts = nd.parts.map((p) => this.seq(p).trim()).filter(Boolean);
        for (let i = parts.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [parts[i], parts[j]] = [parts[j], parts[i]]; }
        if (!nd.liste || parts.length < 2) return parts.join(' ');
        return `${parts.slice(0, -1).join(', ')} und ${parts.at(-1)}`;
      }
      default: return '';
    }
  }
  slot(nd) {
    let x = get(this.v, nd.path);
    if (x === undefined) { this.missing.push(nd.path); return `{${nd.path}}`; }
    for (const f of nd.filters) {
      const fn = FILTERS[f.n];
      if (!fn) { this.missing.push(`${nd.path}|${f.n}`); return `{${nd.path}|${f.n}}`; }
      x = fn(x, ...f.args);
    }
    if (x == null) return '';
    if (typeof x === 'object') { if (x.nom) return x.nom; this.missing.push(nd.path); return `{${nd.path}}`; }
    return typeof x === 'number' ? FILTERS.zahl(x) : String(x);
  }
}

/** Satzliste und Ähnlichkeit eines Textes gegen die Sätze im Gedächtnis: {exact, maxSim, sents} */
export function repeatScore(text, memo, purpose) {
  const sents = saetze(text);
  const recent = memo ? memo.sentences(purpose) : [];
  if (!memo) return { exact: 0, maxSim: 0, older: 0, sents };
  const set = new Set(recent.map((x) => x.s));
  let exact = 0, maxSim = 0, older = 0;
  for (const s of sents) {
    const n = norm(s);
    if (n.length < 12) continue;   // ganz kurze Sätze („An die Arbeit.“) zählen nicht
    if (set.has(n.slice(0, 220))) { exact++; continue; }
    if (memo.seen(purpose, n)) older++;
    const t = memo.trigrams(n);
    for (const r of recent) { const j = jaccard(t, memo.trigrams(r.s)); if (j > maxSim) maxSim = j; }
  }
  return { exact, maxSim, older, sents };
}

export { feinschliff, saetze };
