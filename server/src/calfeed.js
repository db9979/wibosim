// Kalender-Abo (iCal): die Termine des Spiels (views.calendar) als nur lesbarer iCalendar-Feed (RFC 5545) für
// Kalender-Apps (iPhone/Mac „Kalenderabonnement“, Google „Per URL“, Outlook, Thunderbird). Kein CalDAV.
//
// Adresse: /cal/<schlüssel>.ics?nur=depot,watchlist&arten=zahlen,hv&alarm=30
//   Der Schlüssel („wbc_“ + 43 Zeichen, 256 Bit) wird nicht gespeichert: er ist ein HMAC-SHA256 über Spieler-ID und eine
//   zufällige Kennung (p.calFeed.n) mit dem Server-Geheimnis der Einladungen (DATA_DIR/invite.key bzw. INVITE_SECRET,
//   liegt nicht in der Datenbank). So kann das Spiel die Adresse jederzeit wieder anzeigen, ein Datenbank-Auszug oder der
//   Diagnose-Export verrät sie aber nicht. „Neuen Schlüssel erzeugen“ wechselt die Kennung, die alte Adresse ist sofort
//   ungültig; „Abo beenden“ löscht sie.
// Inhalt: nur öffentliche Marktinformationen (Titel und Details des Ereigniskalenders). Eigene Optionsscheine erscheinen nur
//   mit Produktname – ohne Stückzahl, ohne Beträge. Kein Kontostand, keine Bestände.
// Filter: nur=depot,watchlist (Termine mit Kürzel nur zu eigenen Werten), arten=<Gruppen> (GROUPS), alarm=<Minuten>
//   (Erinnerung vor wichtigen Terminen; Routinetermine nur mit routine=1).
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { tokenHash } from './auth.js';
import { tzParts } from './calendar.js';

export const KEY_PREFIX = 'wbc_';
export const KEY_RE = /^wbc_[A-Za-z0-9_-]{43}$/;
/** Zeitfenster des Feeds: zwei Tage zurück, 30 Tage voraus, höchstens 300 Termine */
export const PAST_MS = 2 * 86_400_000;
export const AHEAD_MS = 30 * 86_400_000;
export const MAX_ITEMS = 300;
/** Antwort zwischenspeichern (je Spieler und Filter) und Kalender-Apps um seltene Abrufe bitten */
export const CACHE_MS = 60_000;
export const MAX_AGE_S = 900;
/** Abrufe je Schlüssel: höchstens so viele in zehn Minuten */
export const TOKEN_MAX = 30;
export const TOKEN_WINDOW_MS = 600_000;
export const ALARMS = [0, 5, 10, 15, 30, 60, 120, 1440];

/** Termin-Arten des Ereigniskalenders → Bezeichnung (wie im Spiel, public/js/info.js) */
export const KIND_LABEL = {
  earnings: 'Quartalszahlen', exdiv: 'Ex-Dividende', macro: 'Konjunktur', cb: 'Zentralbank', bill: 'Parlament', law: 'Gesetz',
  auction: 'Auktion', season: 'Saison', corporate: 'Unternehmen', election: 'Wahl', agm: 'Hauptversammlung', ipo: 'Börsengang',
  rating: 'Rating', split: 'Aktiensplit', expiry: 'Fälligkeit Optionsschein', politics: 'Politik', battle: 'Battle',
};
/** Auswahl im Spiel (Parameter arten): Gruppe → Arten. „sonstige“ fängt neue Arten auf. */
export const GROUPS = {
  zahlen: { label: 'Quartalszahlen', kinds: ['earnings'] },
  dividende: { label: 'Dividenden und Kupons', kinds: ['exdiv'] },
  hv: { label: 'Hauptversammlungen', kinds: ['agm'] },
  unternehmen: { label: 'Unternehmen: Kapitalmaßnahmen, Übernahmen, Produkte, Splits, Ratings', kinds: ['corporate', 'split', 'rating', 'ipo'] },
  faellig: { label: 'Fälligkeit eigener Optionsscheine', kinds: ['expiry'] },
  battle: { label: 'Wertung eigener Battles', kinds: ['battle'] },
  konjunktur: { label: 'Konjunkturdaten und Gasspeicher', kinds: ['macro'] },
  zins: { label: 'Zinsentscheid der Zentralbank', kinds: ['cb'] },
  politik: { label: 'Politik: Abstimmungen, Gesetze, Wahl', kinds: ['bill', 'law', 'election', 'politics'] },
  saison: { label: 'Saisonende', kinds: ['season'] },
  auktion: { label: 'Eröffnungs- und Schlussauktion (nur heute, täglich)', kinds: ['auction'] },
  sonstige: { label: 'Sonstige Termine', kinds: [] },
};
/** ohne Parameter arten: alles außer den täglichen Auktionen */
export const DEFAULT_GROUPS = Object.keys(GROUPS).filter((k) => k !== 'auktion');
/** Routinetermine: Erinnerung nur mit routine=1 */
export const ROUTINE_KINDS = new Set(['auction', 'macro', 'exdiv']);
const KIND_GROUP = new Map(Object.entries(GROUPS).flatMap(([g, x]) => x.kinds.map((k) => [k, g])));
/** Termindauer je Art in Minuten (Standard 30) */
const DURATION_MIN = { auction: 15, macro: 15, exdiv: 15, cb: 30, season: 60, election: 60 };

// ================================================================ iCalendar-Bausteine (RFC 5545)
/** TEXT-Wert maskieren: Backslash, Semikolon, Komma, Zeilenumbruch; Steuerzeichen entfernen */
export function icsEscape(s) {
  return String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
    .replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/** Zeile auf höchstens 75 Oktette falten (Fortsetzung beginnt mit einem Leerzeichen); UTF-8-Zeichen bleiben ganz */
export function foldLine(line) {
  if (Buffer.byteLength(line) <= 75) return line;
  const out = [];
  let cur = '', bytes = 0, max = 75;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (bytes + b > max) { out.push(cur); cur = ' '; bytes = 1; max = 75; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join('\r\n');
}

/** UTC-Zeit im Format 20261209T143000Z */
export function icsDate(ts) {
  return new Date(ts).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** FNV-1a (32 Bit) als kurze, stabile Kennung */
function fnv(s) {
  let h = 0x811c9dc5;
  for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

/** Stabile UID: Art, Kürzel, Datum (Zeitzone des Spiels) und Titel ohne Ziffern – Aktualisierungen ersetzen den Termin */
export function uidFor(item, tz) {
  const d = tzParts(item.ts, tz);
  const date = `${d.y}${String(d.m).padStart(2, '0')}${String(d.d).padStart(2, '0')}`;
  const sym = String(item.symbol ?? 'alle').replace(/[^A-Za-z0-9.-]/g, '').toLowerCase() || 'alle';
  const kind = String(item.kind ?? 'termin').replace(/[^a-z]/gi, '').toLowerCase() || 'termin';
  return `${kind}-${sym}-${date}-${fnv(String(item.title ?? '').replace(/[\d.,]+/g, '#'))}@wibosim`;
}

/**
 * VCALENDAR als Text (CRLF, gefaltet).
 * @param {any[]} items Termine {ts, kind, symbol?, title, detail?, url?}
 * @param {{stamp: number, tz: string, alarm?: number, routine?: boolean}} o
 */
export function buildIcs(items, { stamp, tz, alarm = 0, routine = false }) {
  const L = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//WiBoSim//Termine//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `NAME:${icsEscape('WiBoSim Termine')}`, `X-WR-CALNAME:${icsEscape('WiBoSim Termine')}`,
    `X-WR-CALDESC:${icsEscape('Termine der Börse Wiborien aus WiBoSim (Quartalszahlen, Hauptversammlungen, Zinsentscheid, Politik, Saison)')}`,
    `X-WR-TIMEZONE:${icsEscape(tz)}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H',
  ];
  const seen = new Map();
  for (const i of items) {
    let uid = uidFor(i, tz);
    const n = (seen.get(uid) ?? 0) + 1;
    seen.set(uid, n);
    if (n > 1) uid = uid.replace('@', `-${n}@`);
    const start = Math.floor(i.ts / 60_000) * 60_000;
    const end = start + (DURATION_MIN[i.kind] ?? 30) * 60_000;
    const label = KIND_LABEL[i.kind] ?? 'Termin';
    const desc = [i.detail, `Art: ${label}`, i.url ? `Im Spiel öffnen: ${i.url}` : ''].filter(Boolean).join('\n');
    L.push('BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${icsDate(stamp)}`, `DTSTART:${icsDate(start)}`, `DTEND:${icsDate(end)}`,
      `SUMMARY:${icsEscape(`WiBoSim: ${i.title}`)}`, `DESCRIPTION:${icsEscape(desc)}`, `CATEGORIES:${icsEscape('WiBoSim')},${icsEscape(label)}`,
      'TRANSP:TRANSPARENT', 'STATUS:CONFIRMED', 'CLASS:PUBLIC');
    if (i.url) L.push(`URL:${i.url.replace(/[\r\n]/g, '')}`);
    if (alarm > 0 && (routine || !ROUTINE_KINDS.has(i.kind))) {
      L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(`WiBoSim: ${i.title}`)}`, `TRIGGER:-PT${alarm}M`, 'END:VALARM');
    }
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return `${L.map(foldLine).join('\r\n')}\r\n`;
}

// ================================================================ Filter
/** Parameter der Adresse → Filter; Unbekanntes wird ignoriert */
export function parseFilters(q = {}) {
  const list = (v) => String(Array.isArray(v) ? v.join(',') : v ?? '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  const nur = new Set(list(q.nur).filter((x) => x === 'depot' || x === 'watchlist'));
  const a = list(q.arten).filter((x) => Object.hasOwn(GROUPS, x));
  const arten = new Set(q.arten !== undefined ? a : DEFAULT_GROUPS);
  let alarm = Math.round(Number(q.alarm ?? 0));
  if (!Number.isFinite(alarm) || alarm < 0) alarm = 0;
  alarm = Math.min(alarm, 2880);
  return { nur, arten, alarm, routine: q.routine === '1' || q.routine === 'ja' };
}

/** Filter → Abfrage-Teil der Adresse (gleiche Reihenfolge wie GROUPS, damit gleiche Auswahl gleiche Adresse ergibt) */
export function filterQuery({ nur = [], arten = DEFAULT_GROUPS, alarm = 0, routine = false } = {}) {
  const parts = [];
  const n = ['depot', 'watchlist'].filter((x) => [...nur].includes(x));
  if (n.length) parts.push(`nur=${n.join(',')}`);
  const a = Object.keys(GROUPS).filter((x) => [...arten].includes(x));
  if (a.join(',') !== DEFAULT_GROUPS.join(',')) parts.push(`arten=${a.join(',')}`);
  if (alarm > 0) parts.push(`alarm=${alarm}`);
  if (alarm > 0 && routine) parts.push('routine=1');
  return parts.join('&');
}

/** Kürzel im Depot (Haupt- und Battle-Depots, Basiswerte eigener Optionsscheine) bzw. auf der Watchlist */
export function symbolsOf(g, p, nur) {
  const s = new Set();
  if (nur.has('depot')) {
    for (const acc of [p, ...[...(g.battleAccounts?.values?.() ?? [])].filter((a) => a.owner === p.id)]) {
      for (const [sym, x] of Object.entries(acc.positions ?? {})) if (x?.qty) s.add(sym);
      for (const [id, pos] of Object.entries(acc.derivs ?? {})) { const d = g.derivs?.products?.get(id); if (d && pos?.qty > 0 && d.u) s.add(d.u); }
    }
  }
  if (nur.has('watchlist')) for (const sym of p.watch ?? []) s.add(sym);
  return s;
}

/** Wertung der laufenden eigenen Battles als Termine (Ende nach der Battle-Uhr, Gegner mit Spielnamen wie in der Rangliste) */
export function battleItems(g, p) {
  const out = [];
  for (const b of g.bat?.list ?? []) {
    if (!b || b.status !== 'running' || (b.a !== p.id && b.b !== p.id)) continue;
    let end = b.endsAt;
    try { end = g.bat.projEnd(b); } catch { /* Battle-Uhr nicht bereit: geplantes Ende */ }
    if (!Number.isFinite(end)) continue;
    const other = String((b.a === p.id ? b.bName : b.aName) ?? '').replace(/[\u0000-\u001f]/g, '').slice(0, 30);
    out.push({ ts: end, kind: 'battle', title: `Battle-Wertung gegen ${other}`, detail: `${String(b.modeName ?? '').slice(0, 40)}${b.tournament?.name ? ` · ${String(b.tournament.name).slice(0, 60)}` : ''}` });
  }
  return out;
}

/** Termine für den Feed: Fenster, Filter, ohne private Angaben; url = Seite im Spiel */
export function feedItems(g, p, f, base) {
  const cal = g.calendar(p, { pastMs: PAST_MS, aheadMs: AHEAD_MS, limit: 2000 });
  const now = g.clock?.now?.() ?? Date.now();
  const bat = battleItems(g, p).filter((i) => i.ts >= now - PAST_MS && i.ts <= now + AHEAD_MS);
  if (bat.length) cal.items = [...cal.items, ...bat].sort((a, b) => a.ts - b.ts);
  const mine = f.nur.size ? symbolsOf(g, p, f.nur) : null;
  const out = [];
  for (const i of cal.items) {
    if (!Number.isFinite(i.ts)) continue;
    if (!f.arten.has(KIND_GROUP.get(i.kind) ?? 'sonstige')) continue;
    if (mine && i.symbol && i.kind !== 'expiry' && !mine.has(i.symbol)) continue;
    const stock = i.symbol && g.stocks?.get?.(i.symbol)?.kind === 'stock';
    out.push({
      ts: i.ts, kind: i.kind, symbol: i.symbol, title: String(i.title ?? ''),
      // eigene Optionsscheine: nur Produktname, keine Stückzahl
      detail: i.kind === 'expiry' ? 'Barausgleich zum Schlusskurs' : String(i.detail ?? ''),
      url: base ? (stock ? `${base}/firma/${encodeURIComponent(i.symbol)}` : i.kind === 'battle' ? `${base}/#battles` : `${base}/#termine`) : '',
    });
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}

// ================================================================ Schlüssel und Abruf
export class CalFeed {
  /**
   * @param {any} g Spiel
   * @param {{secret?: Buffer|string, now?: () => number, tz?: () => string, enabled?: () => boolean}} [o]
   */
  constructor(g, { secret, now = () => Date.now(), tz = () => g.cfg?.timezone ?? 'Europe/Berlin', enabled = () => g.cfg?.calFeed !== false } = {}) {
    this.g = g;
    this.secret = secret ?? g.invites?.secret ?? randomBytes(32);
    this.now = now;
    this.tz = tz;
    this.enabled = enabled;
    /** @type {Map<string, string>} Hash des Schlüssels → Spieler-ID (nur im Speicher) */
    this.byHash = new Map();
    this.builtAt = 0;
    this.hits = new Map();     // Hash → Zeitstempel der Abrufe (Ratenbegrenzung je Schlüssel)
    this.cache = new Map();    // Spieler|Filter → {at, body, stamp}
    this.stats = { abrufe: 0, nichtGefunden: 0, gebremst: 0, zwischengespeichert: 0 };
    this.rebuild();
  }

  /** Schlüssel eines Spielers (null ohne Abo) */
  tokenOf(p) {
    if (!p?.calFeed?.n) return null;
    return KEY_PREFIX + createHmac('sha256', this.secret).update(`calfeed:${p.id}:${p.calFeed.n}`).digest('base64url');
  }

  rebuild() {
    this.byHash = new Map();
    for (const p of this.g.players.values()) { const t = this.tokenOf(p); if (t) this.byHash.set(tokenHash(t), p.id); }
    this.builtAt = this.now();
  }

  /** neuen Schlüssel erzeugen (ersetzt einen vorhandenen) */
  create(p) {
    if (!p) throw new Error('Bitte anmelden');
    if (p.rival) throw new Error('Nicht möglich für computergesteuerte Rivalen');
    if (!this.enabled()) throw new Error('Das Kalender-Abo ist auf diesem Server abgeschaltet');
    const old = this.tokenOf(p);
    if (old) this.byHash.delete(tokenHash(old));
    p.calFeed = { n: randomBytes(12).toString('base64url'), created: this.now(), used: null };
    this.byHash.set(tokenHash(this.tokenOf(p)), p.id);
    this.dropCache(p.id);
    this.g.markDirty?.(p);
    return this.tokenOf(p);
  }

  /** Abo beenden: Adresse sofort ungültig */
  revoke(p) {
    const old = this.tokenOf(p);
    if (old) this.byHash.delete(tokenHash(old));
    const had = !!p?.calFeed;
    if (p) delete p.calFeed;
    this.dropCache(p?.id);
    if (had) this.g.markDirty?.(p);
    return had;
  }

  dropCache(pid) { for (const k of this.cache.keys()) if (k.startsWith(`${pid}|`)) this.cache.delete(k); }

  /** Spieler zum Schlüssel – nur gültige Form, bestehendes Konto, nicht gesperrt, Schlüssel aktuell */
  find(token) {
    if (typeof token !== 'string' || !KEY_RE.test(token)) return null;
    const h = tokenHash(token);
    let pid = this.byHash.get(h);
    if (!pid && this.now() - this.builtAt > 60_000) { this.rebuild(); pid = this.byHash.get(h); }   // nach Wiederherstellung einer Sicherung
    const p = pid ? this.g.players.get(pid) : null;
    if (!p || p.banned || p.rival) return null;
    const cur = this.tokenOf(p);
    if (!cur || cur.length !== token.length || !timingSafeEqual(Buffer.from(cur), Buffer.from(token))) return null;
    return p;
  }

  /** Ratenbegrenzung je Schlüssel (auch für ungültige: begrenzt Raten) */
  allow(token) {
    const k = tokenHash(String(token)).slice(0, 24);
    const t = this.now();
    const h = (this.hits.get(k) ?? []).filter((x) => t - x < TOKEN_WINDOW_MS);
    if (h.length >= TOKEN_MAX) { this.hits.set(k, h); return false; }
    h.push(t);
    this.hits.set(k, h);
    return true;
  }

  cleanup() {
    const t = this.now();
    for (const [k, v] of this.hits) if (!v.some((x) => t - x < TOKEN_WINDOW_MS)) this.hits.delete(k);
    for (const [k, v] of this.cache) if (t - v.at > CACHE_MS) this.cache.delete(k);
  }

  /** Feed eines Spielers; stamp = Viertelstunde (DTSTAMP, Last-Modified) */
  feed(p, query = {}, base = '') {
    const f = parseFilters(query);
    const key = `${p.id}|${base}|${filterQuery(f)}`;
    const t = this.now();
    this.stats.abrufe++;
    const hit = this.cache.get(key);
    if (hit && t - hit.at < CACHE_MS) { this.stats.zwischengespeichert++; return hit; }
    const stamp = Math.floor(t / 900_000) * 900_000;
    const items = feedItems(this.g, p, f, base);
    const r = { at: t, stamp, body: buildIcs(items, { stamp, tz: this.tz(), alarm: f.alarm, routine: f.routine }), n: items.length };
    this.cache.set(key, r);
    if (!p.calFeed.used || t - p.calFeed.used > 3_600_000) { p.calFeed.used = t; this.g.markDirty?.(p); }   // höchstens stündlich schreiben
    return r;
  }

  /** Ansicht für den Spieler (mit Schlüssel – nur für ihn selbst) */
  view(p) {
    return {
      enabled: !!this.enabled(), active: !!p?.calFeed, token: this.tokenOf(p), created: p?.calFeed?.created ?? null, used: p?.calFeed?.used ?? null,
      groups: Object.fromEntries(Object.entries(GROUPS).map(([k, v]) => [k, v.label])), defaults: DEFAULT_GROUPS, alarms: ALARMS,
    };
  }

  /** Kennzahlen für Diagnose und Admin – nie Schlüssel oder Spieler */
  diag() {
    const t = this.now();
    const subs = [...this.g.players.values()].filter((p) => p.calFeed && !p.banned);
    return {
      eingeschaltet: !!this.enabled(), aktiveSchluessel: subs.length,
      genutzt24h: subs.filter((p) => p.calFeed.used && t - p.calFeed.used < 86_400_000).length,
      genutzt7Tage: subs.filter((p) => p.calFeed.used && t - p.calFeed.used < 7 * 86_400_000).length,
      seitStart: { ...this.stats },
    };
  }
}
