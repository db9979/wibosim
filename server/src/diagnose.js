// Diagnose-Export einer laufenden Saison (Admin → Protokoll & Sicherungen → Betrieb → „Diagnose-Export“): eine
// anonymisierte JSON-Datei (gzip) für die Prüfung von Balancing und Fehlern. Aufbau als REGISTER: jedes Modul bzw. jeder
// Bereich liefert seinen Abschnitt über registerDiagnose(name, fn, {covers}) – der Export sammelt alle (diagsections.js).
// covers nennt die gespeicherten Zustandsbereiche, die der Abschnitt abdeckt; was bewusst nicht exportiert wird, steht
// mit Begründung in excludeDiagnose(bereich, grund). src/diagnose.test.js vergleicht beides mit den tatsächlichen
// Zustandsbereichen (Meta-Schnappschuss, Tabellen, Meta-Einträge, Spielerfelder, Module, Einstellungen) und schlägt bei
// einem neuen, nicht eingeordneten Bereich fehl. Neue Datenfelder: Abschnitt ergänzen oder ausdrücklich ausnehmen.
//
// Anonymisierung zweistufig: die Abschnitte geben Spieler nur über anon.pid() (S01, S02 … stabil innerhalb einer Datei)
// aus; danach ersetzt scrub() in ALLEN Texten und Schlüsseln Klarnamen, IDs, E-Mail-Adressen, IP-Adressen und
// Token-artige Zeichenketten. Rivalen und Bots behalten ihre Spielnamen.
import zlib from 'node:zlib';

/** @type {Map<string, {fn: Function, covers: string[], label: string}>} */
const SECTIONS = new Map();
/** @type {Record<string, string>} Bereich → Begründung, warum er nicht im Export steht */
export const DIAG_EXCLUDED = {};

/**
 * Abschnitt anmelden. fn(c) bekommt {g, ctx, anon, settings, now} und gibt ein JSON-fähiges Objekt zurück.
 * @param {string} name
 * @param {(c: any) => any} fn
 * @param {{label?: string, covers?: string[]}} [o]
 */
export function registerDiagnose(name, fn, { label = name, covers = [] } = {}) {
  SECTIONS.set(name, { fn, covers, label });
}
/** Bereich ausdrücklich NICHT exportieren (Begründung Pflicht, z. B. „personenbezogen: …“) */
export function excludeDiagnose(area, reason) {
  if (!reason || String(reason).trim().length < 8) throw new Error(`Begründung fehlt für ${area}`);
  DIAG_EXCLUDED[area] = String(reason);
}
/** @type {((out: any, c: any) => void) | null} Nachlauf über den fertigen Export (Kurzbefund oben, gewählter Zeitraum) */
let SUMMARY = null;
export function setDiagSummary(fn) { SUMMARY = fn; }
export const diagSections = () => [...SECTIONS.entries()].map(([name, s]) => ({ name, label: s.label, covers: s.covers }));
/** alle abgedeckten Bereiche → Abschnitt */
export function coveredAreas() {
  const m = new Map();
  for (const [name, s] of SECTIONS) for (const a of s.covers) m.set(a, name);
  return m;
}

/** Bereiche, die weder ein Abschnitt abdeckt noch ausdrücklich ausgenommen sind (Abdeckungs-Test) */
export function uncoveredAreas(areas) {
  const cov = coveredAreas();
  return [...new Set(areas)].filter((a) => !cov.has(a) && !Object.hasOwn(DIAG_EXCLUDED, a)).sort();
}

// ---------------------------------------------------------------- Anonymisierung
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
// IPv6 nur vollständig (≥ 6 Gruppen) oder mit „::“ – Uhrzeiten wie 12:30:45 bleiben stehen
const IPV6_RE = /::ffff:[0-9.]+|\b(?:[0-9a-f]{1,4}:){5,7}[0-9a-f]{1,4}\b|\b[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*::(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*)?\b|(?<![\w:])::1\b/gi;
const TOKEN_RE = /\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[a-zA-Z])[A-Za-z0-9_-]{32,}\b/g;
const BEARER_RE = /(bearer\s+)\S{8,}/gi;

export class Anon {
  /**
   * @param {any} g Spiel
   * @param {{clubs?: any[]}} [o]
   */
  constructor(g) {
    this.g = g;
    this.map = new Map();      // Spieler-ID → S01 …
    this.club = new Map();     // Clan-ID → K01 …
    /** @type {[string, string][]} Text → Ersatz (Namen, E-Mails, IDs) */
    this.subst = [];
    const humans = [...(g.players?.values() ?? [])].filter((p) => !p.rival).sort((a, b) => (a.joined ?? 0) - (b.joined ?? 0) || String(a.id).localeCompare(String(b.id)));
    humans.forEach((p, i) => {
      const alias = `S${String(i + 1).padStart(humans.length > 99 ? 3 : 2, '0')}`;
      this.map.set(p.id, alias);
      if (p.name && String(p.name).length >= 2) this.subst.push([String(p.name), alias]);
      if (p.email) this.subst.push([String(p.email), '[E-Mail]']);
      this.subst.push([String(p.id), alias]);
      if (p.inviteCode) this.subst.push([String(p.inviteCode), '[Code]']);
    });
    let k = 0;
    for (const c of g.clubs?.clubs?.values?.() ?? []) {
      const alias = `K${String(++k).padStart(2, '0')}`;
      this.club.set(c.id, alias);
      for (const t of [c.name, c.tag]) if (t && String(t).length >= 2) this.subst.push([String(t), alias]);
    }
    // Spielerfirmen: Name kann den Klarnamen enthalten → Kürzel der Firma
    for (const pf of g.firm?.list ?? []) {
      const founder = g.players?.get(pf.founder ?? pf.owner);
      if (founder?.rival) continue;
      if (pf.name && pf.symbol && String(pf.name).length >= 3) this.subst.push([String(pf.name), `Firma ${pf.symbol}`]);
    }
    this.subst.sort((a, b) => b[0].length - a[0].length);
    this.re = this.subst.length ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${this.subst.map(([s]) => esc(s)).join('|')})(?![\\p{L}\\p{N}_])`, 'gu') : null;
    this.lookup = new Map(this.subst);
  }

  /** Spieler-ID (oder Spieler) → Kürzel; Rivalen behalten ihren Namen, Bots ihre Kennung */
  pid(x) {
    const id = typeof x === 'object' && x ? x.id : x;
    if (id === null || id === undefined) return null;
    if (String(id).startsWith('bot:')) return String(id);
    const p = this.g.players?.get(id);
    if (p?.rival) return `Rivale ${p.name}`;
    return this.map.get(id) ?? 'S??';
  }
  clubId(id) { return this.club.get(id) ?? 'K??'; }

  /** Text bereinigen */
  text(s) {
    let t = String(s);
    if (this.re) t = t.replace(this.re, (m) => this.lookup.get(m) ?? '[Name]');
    return t.replace(EMAIL_RE, '[E-Mail]').replace(BEARER_RE, '$1[Token]').replace(IPV6_RE, '[IP]').replace(IPV4_RE, (m) => (m.split('.').every((x) => Number(x) <= 255) ? '[IP]' : m)).replace(TOKEN_RE, '[Token]');
  }
}

/** Objekt tief kopieren und dabei alle Texte und Schlüssel bereinigen (Endstufe vor dem Export) */
export function scrub(v, anon, depth = 0) {
  if (depth > 40) return null;
  if (typeof v === 'string') return anon.text(v);
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v === null || typeof v !== 'object') return v ?? null;
  if (Array.isArray(v)) return v.map((x) => scrub(x, anon, depth + 1));
  if (v instanceof Map) return scrub(Object.fromEntries(v), anon, depth);
  if (v instanceof Set) return scrub([...v], anon, depth);
  const out = {};
  for (const [k, x] of Object.entries(v)) { if (x === undefined || typeof x === 'function') continue; out[anon.text(k)] = scrub(x, anon, depth + 1); }
  return out;
}

// ---------------------------------------------------------------- Export bauen
/**
 * Alle Abschnitte einsammeln (jeder einzeln abgesichert: ein Fehler landet im Abschnitt `fehler`, der Rest bleibt).
 * c: {g, ctx, settings, now?, zeitraum?} – zeitraum '7' | '30' | 'saison' (Standard) für die Abschnitte mit Verlauf.
 * @returns {{data: any, anon: Anon}}
 */
export function buildDiagnose(c) {
  const g = c.g;
  const anon = new Anon(g);
  const ctx = { ...c, anon, now: c.now ?? Date.now() };
  // zeitraum und kurzbefund stehen oben (Nachlauf SUMMARY, diagsections.js); c.zeitraum: '7' | '30' | 'saison'
  const out = { format: 'wibosim-diagnose', formatVersion: 1, erstellt: new Date(ctx.now).toISOString(), zeitraum: null, kurzbefund: null, abschnitte: {} };
  const errors = [];
  for (const [name, s] of SECTIONS) {
    const t0 = performance.now();
    try { out[name] = s.fn(ctx) ?? null; } catch (e) { out[name] = null; errors.push({ abschnitt: name, fehler: String(e?.message ?? e).slice(0, 200) }); }
    out.abschnitte[name] = { label: s.label, ms: Math.round(performance.now() - t0) };
  }
  if (SUMMARY) { try { SUMMARY(out, ctx); } catch (e) { errors.push({ abschnitt: 'kurzbefund', fehler: String(e?.message ?? e).slice(0, 200) }); } }
  out.fehler = errors;
  out.ausgenommen = { ...DIAG_EXCLUDED };
  return { data: scrub(out, anon), anon };
}

/** JSON → gzip */
export const gzipExport = (data) => zlib.gzipSync(Buffer.from(JSON.stringify(data)), { level: 9 });
/** gzip → JSON (Werkzeug, Tests) */
export const readExport = (buf) => JSON.parse((buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf) : buf).toString('utf8'));

/** Dateiname wibosim-diagnose-<version>-<datum>.json.gz */
export const exportName = (version, now = Date.now()) => `wibosim-diagnose-${String(version).replace(/[^0-9A-Za-z.+-]/g, '')}-${new Date(now).toISOString().slice(0, 10)}.json.gz`;

// ---------------------------------------------------------------- Hilfen für Abschnitte
/** Zahlen runden (für kompakte Ausgabe) */
export const rd = (x, n = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** n) / 10 ** n : null);
/** Quantile einer Zahlenliste */
export function dist(arr) {
  const a = arr.filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return { n: 0 };
  const q = (p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
  const mean = a.reduce((s, x) => s + x, 0) / a.length;
  return { n: a.length, min: rd(a[0], 4), p10: rd(q(0.1), 4), p25: rd(q(0.25), 4), p50: rd(q(0.5), 4), p75: rd(q(0.75), 4), p90: rd(q(0.9), 4), max: rd(a[a.length - 1], 4), mean: rd(mean, 4) };
}
/** Liste auf höchstens n Punkte ausdünnen (erster und letzter bleiben) */
export function thin(list, n = 150) {
  if (list.length <= n) return list;
  const step = (list.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => list[Math.round(i * step)]);
}
