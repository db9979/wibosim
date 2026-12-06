// E-Ink-Infomonitor (Xteink X3 mit eigener Firmware, firmware/xteink-x3): Kopplung, Lese-Schlüssel, Bilder je Seite,
// Taktung nach Börsenzeit, Geräteliste für Spieler und Spielleitung. Der Server rendert, das Gerät zeigt nur an.
//
// Kopplung:
//   1. Gerät: start() → Geräte-ID, Geräte-Geheimnis (nur einmal im Klartext) und 6-stelliger Code (10 Minuten gültig).
//      Offene Kopplungen liegen nur im Speicher (nach einem Neustart des Servers beginnt das Gerät einfach neu).
//   2. Spieler gibt den Code im Spiel ein: pair() bindet das Gerät an ihn (höchstens MAX_DEVICES je Spieler).
//   3. Gerät fragt mit ID + Geheimnis nach: poll() gibt einmal den Lese-Schlüssel aus („wbd_…“). Gespeichert werden
//      Geheimnis und Schlüssel nur als SHA-256-Hash. Der Schlüssel öffnet ausschließlich /api/device/* – er ist weder ein
//      Sitzungstoken (auth.js) noch ein MCP-Schlüssel (apikeys.js) und kann nichts verändern.
// Speicher: Tabelle eink_devices (store.js), Nutzungszähler gebündelt höchstens alle 60 s geschrieben.
import { randomBytes, randomInt, createHash, timingSafeEqual } from 'node:crypto';
import { tokenHash } from '../auth.js';
import { cleanText, uid } from '../util.js';
import { tzParts, isTradingDate } from '../calendar.js';
import { PAGES, PAGE_IDS, pageSvg, setupSvg, withNotes, noteIdsOf, NOTE_PAGE } from './pages.js';
import { markShown, urgentWaiting } from './notes.js';
import { renderAll, encode, unpack2 } from './render.js';
import { cmpVersion } from './firmware.js';

export const KEY_PREFIX = 'wbd_';
export const KEY_RE = /^wbd_[A-Za-z0-9_-]{40}$/;
export const SECRET_RE = /^[A-Za-z0-9_-]{43}$/;
export const ID_RE = /^d_[0-9a-f]{12}$/;
export const MAX_DEVICES = 5;
export const CODE_MS = 10 * 60_000;
export const MAX_PENDING = 500;
export const REFRESH_MODES = { boerse: 'Nach Börsenzeit (empfohlen)', m15: 'Alle 15 Minuten', h1: 'Stündlich (Akku schonen)' };
export const FORMATS = ['planes', 'bw', 'gray2', 'png'];
/** Zurück zu Seite 1 nach so vielen Sekunden ohne Tastendruck (0 = nie); Kopfzeile X-Home, ab Firmware 1.1.2 */
export const HOME_MODES = { m10: { label: 'Nach 10 Minuten zurück zu Seite 1', secs: 600 }, h1: { label: 'Nach 1 Stunde zurück zu Seite 1', secs: 3600 }, nie: { label: 'Gewählte Seite bleibt stehen', secs: 0 } };
export const OTA_MIN_BATTERY = 30;   // wie WIBO_OTA_MIN_BATTERY in der Firmware
/** WLAN-Stärke (dBm) → kurzer Text für die Fußzeile */
export const wifiText = (rssi) => (!Number.isFinite(rssi) || rssi >= 0 ? null : rssi >= -60 ? 'WLAN gut' : rssi >= -72 ? 'WLAN mittel' : 'WLAN schwach');
/**
 * Ausrichtung am Gerät (die Firmware dreht/spiegelt/invertiert selbst, ab Firmware 1.1.0; Kopfzeile X-Orient).
 * Vorgabe nach Rückmeldung vom X3: ohne Korrektur erscheint das Bild gedreht, gespiegelt und mit vertauschten Farben.
 */
export const ORIENT_DEFAULT = Object.freeze({ turn: true, mirror: true, invert: true });
export const orientOf = (d) => ({ ...ORIENT_DEFAULT, ...(d?.orient ?? {}) });
/** Bits für die Firmware in Panel-Richtung: 1 = Spalten umkehren, 2 = Zeilen umkehren, 4 = Farben umkehren.
 *  Hochformat ist um 90° gedreht: 180° = beides umkehren, waagerecht spiegeln = Zeilen umkehren. */
export function orientFlags(o) {
  const fx = !!o.turn, fy = !!o.turn !== !!o.mirror;
  return (fx ? 1 : 0) | (fy ? 2 : 0) | (o.invert ? 4 : 0);
}
const PAIR_TRIES = 8, PAIR_WINDOW = 10 * 60_000;   // falsche Codes je Spieler
const CACHE_MS = 20_000, CACHE_MAX = 300;
const DAY = 86_400_000;
const FIRST_PAGES = ['markt', 'meldungen', 'firma', 'aufgaben'];   // Seiten vor der Merkliste (Auswahl ohne „known“)
const sha = (s) => createHash('sha256').update(s).digest('hex');
const eqHash = (a, b) => { const x = Buffer.from(String(a ?? ''), 'hex'), y = Buffer.from(String(b ?? ''), 'hex'); return x.length === 32 && x.length === y.length && timingSafeEqual(x, y); };

/**
 * Sekunden bis zur nächsten Aktualisierung.
 * mode 'boerse': Handelszeit (Vorbörse bis Schlussauktion) 5 Min., abends an Handelstagen bis 22 Uhr 30 Min.,
 * nachts, am Wochenende und an Feiertagen 60 Min. – ruhende Zeiten enden spätestens zur nächsten Vorbörse.
 * @param {string} mode @param {any} st Clock.state() @param {number} now @param {string} tz
 */
export function refreshSecs(mode, st, now, tz) {
  if (mode === 'm15') return 900;
  if (mode === 'h1') return 3600;
  if (['preopen', 'opening', 'continuous', 'closing', 'vola'].includes(st?.phase)) return 300;
  const p = tzParts(now, tz);
  const trading = isTradingDate(p.y, p.m, p.d);
  let s = trading && p.hh >= 12 && p.hh < 22 ? 1800 : 3600;
  if (st?.after && Number.isFinite(st.afterEndsAt)) s = Math.min(1800, s);
  // nicht über die Vorbörse hinaus schlafen
  if (Number.isFinite(st?.nextPreOpen) && st.nextPreOpen > now) s = Math.min(s, Math.max(60, Math.ceil((st.nextPreOpen - now) / 1000) + 30));
  return s;
}

const TRADING = ['preopen', 'opening', 'continuous', 'closing', 'vola'];
/**
 * Wartet eine eilige Benachrichtigung (Order, Margin, Kursalarm), holt das Gerät während der Handelszeit (auch Abend-
 * und Wochenendhandel) höchstens alle 5 Minuten – auch bei „Alle 15 Minuten“ oder „Stündlich“.
 */
export function urgentSecs(secs, st, urgent) {
  return urgent && (TRADING.includes(st?.phase) || st?.after) ? Math.min(secs, 300) : secs;
}
/** Seiten, die ohne eigene Auswahl eingeschaltet sind (die Seite „Benachrichtigungen“ schaltet man selbst zu) */
export const DEFAULT_PAGES = PAGE_IDS.filter((id) => id !== NOTE_PAGE);

export class Devices {
  /** @param {{game: any, firmware?: any, now?: () => number}} o */
  constructor({ game, firmware = null, now = () => Date.now() }) {
    this.g = game;
    this.fw = firmware;
    this.now = now;
    /** offene Kopplungen: id → {id, secretHash, code, expires, model, fw, paired: null|deviceRecord} */
    this.pending = new Map();
    this.tries = new Map();     // pid → [Zeitpunkte falscher Codes]
    this.cache = new Map();     // Bild je Spieler/Seite/Akku-Stufe
    this.stats = { pairStarts: 0, paired: 0, pairFails: 0, frames: 0, notModified: 0, errors: 0, renders: 0, renderMs: 0, setupScreens: 0, ota: 0 };
    this.reload();
  }

  get db() { return this.g.store.db; }

  /** aus der Datenbank laden (Start, nach Wiederherstellen einer Sicherung) */
  reload() {
    this.dirty = new Set();
    this.pairedSet = null;
    /** @type {Map<string, any>} */
    this.byId = new Map();
    this.byKey = new Map();
    let rows = [];
    try { rows = this.db.prepare('SELECT data FROM eink_devices').all(); } catch { rows = []; }
    for (const r of rows) {
      try { const d = JSON.parse(r.data); this.byId.set(d.id, d); if (d.keyHash) this.byKey.set(d.keyHash, d); } catch { /* kaputter Eintrag */ }
    }
    this.purge();
  }

  #save(d) {
    this.pairedSet = null;
    this.db.prepare('INSERT INTO eink_devices (id, player, data) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET player = excluded.player, data = excluded.data').run(d.id, d.player ?? null, JSON.stringify(d));
    this.dirty.delete(d.id);
  }
  /** Nutzungsangaben gebündelt schreiben */
  flush() {
    for (const id of [...this.dirty]) { const d = this.byId.get(id); if (d) this.#save(d); else this.dirty.delete(id); }
  }
  /** widerrufene Geräte nach 30 Tagen entfernen, abgelaufene Kopplungen vergessen */
  purge() {
    const t = this.now();
    for (const [id, x] of this.pending) if (x.expires < t && !x.paired) this.pending.delete(id);
    for (const d of [...this.byId.values()]) {
      if (d.revoked && t - d.revoked > 30 * DAY) {
        this.byId.delete(d.id); this.byKey.delete(d.keyHash);
        try { this.db.prepare('DELETE FROM eink_devices WHERE id = ?').run(d.id); } catch { /* egal */ }
      }
    }
  }

  // ================================================================ Kopplung
  /** Gerät beginnt die Kopplung */
  start({ model = '', fw = '' } = {}) {
    this.purge();
    if (this.pending.size >= MAX_PENDING) throw new Error('Zu viele offene Kopplungen – bitte in einigen Minuten erneut versuchen');
    const used = new Set([...this.pending.values()].filter((x) => !x.paired).map((x) => x.code));
    let code;
    do code = String(randomInt(0, 1_000_000)).padStart(6, '0'); while (used.has(code));
    const id = `d_${uid(6)}`;
    const secret = randomBytes(32).toString('base64url');
    this.pending.set(id, { id, secretHash: sha(secret), code, expires: this.now() + CODE_MS, model: cleanText(model, 24), fw: cleanText(fw, 16), paired: null });
    this.stats.pairStarts++;
    return { id, secret, code, expiresIn: CODE_MS / 1000, poll: 5 };
  }

  #pendingFor(id, secret) {
    const x = this.pending.get(String(id ?? ''));
    if (!x || !SECRET_RE.test(String(secret ?? '')) || !eqHash(x.secretHash, sha(String(secret)))) return null;
    return x;
  }

  /** Spieler gibt den Code ein */
  pair(p, code) {
    if (!p) throw new Error('Bitte anmelden');
    if (p.rival) throw new Error('Nicht möglich für computergesteuerte Rivalen');
    const t = this.now();
    const tries = (this.tries.get(p.id) ?? []).filter((x) => t - x < PAIR_WINDOW);
    this.tries.set(p.id, tries);
    if (tries.length >= PAIR_TRIES) throw new Error('Zu viele falsche Codes – bitte in einigen Minuten erneut versuchen');
    const c = String(code ?? '').replace(/\D/g, '');
    const x = c.length === 6 ? [...this.pending.values()].find((y) => y.code === c && !y.paired && y.expires >= t) : null;
    if (!x) { tries.push(t); this.stats.pairFails++; throw new Error('Code unbekannt oder abgelaufen – bitte den Code auf dem Display prüfen'); }
    if (this.mine(p.id).length >= MAX_DEVICES) throw new Error(`Höchstens ${MAX_DEVICES} Geräte je Spieler – bitte erst eins abmelden`);
    const n = this.mine(p.id).length + 1;
    const d = {
      id: x.id, player: p.id, name: n > 1 ? `Infomonitor ${n}` : 'Infomonitor', model: x.model || 'Xteink X3', secretHash: x.secretHash,
      keyHash: null, keyAt: null, created: t, lastSeen: null, battery: null, rssi: null, fw: x.fw || null, blocked: false, revoked: null,
      fetches: 0, notModified: 0, errors: 0,
    };
    x.paired = d;
    x.expires = t + CODE_MS;   // Zeit, in der das Gerät seinen Schlüssel abholen kann
    this.byId.set(d.id, d);
    this.#save(d);
    this.stats.paired++;
    console.log(`[infomonitor] Gerät ${d.id} mit ${p.name} gekoppelt`);
    return this.view(d);
  }

  /** Gerät fragt nach, ob gekoppelt wurde; gibt den Lese-Schlüssel genau einmal (bzw. neu) aus */
  poll(id, secret) {
    const x = this.#pendingFor(id, secret);
    if (!x) {
      const d = this.byId.get(String(id ?? ''));
      if (d && SECRET_RE.test(String(secret ?? '')) && eqHash(d.secretHash, sha(String(secret)))) return { status: d.revoked ? 'revoked' : 'paired-done' };
      return { status: 'unknown' };
    }
    if (!x.paired) {
      if (x.expires < this.now()) { this.pending.delete(x.id); return { status: 'expired' }; }
      return { status: 'waiting', expiresIn: Math.max(0, Math.round((x.expires - this.now()) / 1000)) };
    }
    const d = x.paired;
    if (d.revoked) { this.pending.delete(x.id); return { status: 'revoked' }; }
    if (d.keyHash) this.byKey.delete(d.keyHash);
    const key = KEY_PREFIX + randomBytes(30).toString('base64url');
    d.keyHash = tokenHash(key);
    d.keyAt = this.now();
    this.byKey.set(d.keyHash, d);
    this.#save(d);
    if (x.expires < this.now()) this.pending.delete(x.id);
    const pl = this.g.players.get(d.player);
    return { status: 'paired', key, name: d.name, player: pl?.name ?? '' };
  }

  /** Einrichtungsbildschirm für ein Gerät mit offener Kopplung */
  setupFrame(id, secret, { fmt = 'bw', rot = 'cw', url = '' } = {}) {
    const x = this.#pendingFor(id, secret);
    if (!x || x.paired || x.expires < this.now()) return null;
    const r = renderAll(setupSvg({ code: x.code, url: url ? `${url}/?infomonitor=${x.code}` : '', fw: x.fw }));
    this.stats.setupScreens++;
    return encode(r.levels, r.gray2, fmt, rot);
  }

  // ================================================================ Gerät im Betrieb
  /** Lese-Schlüssel prüfen; liefert {device} oder {error, status, code} */
  verify(key) {
    if (typeof key !== 'string' || !KEY_RE.test(key)) return { status: 401, code: 'unknown', error: 'Kein gültiger Geräteschlüssel' };
    const d = this.byKey.get(tokenHash(key));
    if (!d) return { status: 401, code: 'unknown', error: 'Kein gültiger Geräteschlüssel' };
    if (d.revoked) return { status: 401, code: 'revoked', error: 'Gerät wurde abgemeldet – bitte neu koppeln' };
    const p = this.g.players.get(d.player);
    if (!p) return { status: 401, code: 'revoked', error: 'Konto nicht mehr vorhanden' };
    if (d.blocked) return { status: 403, code: 'blocked', error: 'Gerät von der Spielleitung gesperrt' };
    if (p.banned) return { status: 403, code: 'blocked', error: 'Konto gesperrt' };
    return { device: d, player: p };
  }

  /** Meldung des Geräts (Akku in %, WLAN-Stärke in dBm, Firmwareversion) */
  report(d, { battery, rssi, fw } = {}) {
    const b = Number(battery), r = Number(rssi);
    if (battery !== undefined && battery !== '' && Number.isFinite(b)) d.battery = Math.max(0, Math.min(100, Math.round(b)));
    if (rssi !== undefined && rssi !== '' && Number.isFinite(r)) d.rssi = Math.max(-120, Math.min(0, Math.round(r)));
    if (fw) d.fw = cleanText(fw, 16).replace(/[^0-9A-Za-z.+-]/g, '') || d.fw;
    d.lastSeen = this.now();
    this.dirty.add(d.id);
  }

  /** Spieler mit gekoppeltem (nicht abgemeldetem) Gerät – für die Benachrichtigungen (eink/notes.js) */
  paired(pid) { return this.#paired().has(pid); }
  pairedPlayers() { return [...this.#paired()]; }
  #paired() {
    this.pairedSet ??= new Set([...this.byId.values()].filter((d) => !d.revoked).map((d) => d.player));
    return this.pairedSet;
  }
  /** Bilder eines Spielers verwerfen (neue Benachrichtigung) */
  invalidate(pid) {
    const pre = `${pid}|`;
    for (const k of [...this.cache.keys()]) if (k.startsWith(pre)) this.cache.delete(k);
  }

  prefs(p) {
    const e = p.eink ?? {};
    let pages = Array.isArray(e.pages) ? e.pages.filter((x) => PAGE_IDS.includes(x)) : DEFAULT_PAGES;
    // Seiten, die nach dem Speichern der Auswahl neu dazukamen (e.known = damals bekannte Seiten), eingeschaltet hinten an
    if (Array.isArray(e.pages)) { const known = Array.isArray(e.known) ? e.known : FIRST_PAGES; pages = [...pages, ...DEFAULT_PAGES.filter((x) => !known.includes(x))]; }
    return { pages: pages.length ? [...new Set(pages)] : ['markt'], mode: Object.hasOwn(REFRESH_MODES, e.mode) ? e.mode : 'boerse', home: Object.hasOwn(HOME_MODES, e.home) ? e.home : 'm10' };
  }
  setPrefs(p, { pages, mode, home } = {}) {
    const cur = this.prefs(p);
    const list = Array.isArray(pages) ? [...new Set(pages.map(String))].filter((x) => PAGE_IDS.includes(x)) : cur.pages;
    if (!list.length) throw new Error('Mindestens eine Seite muss eingeschaltet bleiben');
    if (mode !== undefined && !Object.hasOwn(REFRESH_MODES, mode)) throw new Error('Unbekannte Aktualisierung');
    if (home !== undefined && !Object.hasOwn(HOME_MODES, home)) throw new Error('Unbekannte Einstellung für Seite 1');
    p.eink = { ...(p.eink ?? {}), pages: list, known: PAGE_IDS, mode: mode ?? cur.mode, home: home ?? cur.home };
    this.g.markDirty(p);
    this.cache.clear();
    return this.prefs(p);
  }

  /** Ligaplatz vom Vortag: je Spieler und Handelstag gemerkt (für „▲ 2 seit gestern“) */
  #memo(p) {
    return (pos) => {
      const e = (p.eink ??= {});
      const lg = e.lg ?? {};
      if (lg.day !== this.g.day) { e.lg = { day: this.g.day, prev: lg.pos ?? null, pos }; this.g.markDirty(p); }
      else if (lg.pos !== pos) { lg.pos = pos; this.g.markDirty(p); }
      return e.lg.prev ?? null;
    };
  }

  /** Bild einer Seite (zwischengespeichert); liefert {hash, stand, levels, gray2} */
  #image(p, id, { index, count, battery, wifi = null, update = null }) {
    const key = `${p.id}|${id}|${index}/${count}|${Number.isFinite(battery) ? Math.round(battery / 5) : '-'}|${wifi ?? ''}|${update ?? ''}${id === 'merkliste' ? `|${(p.watch ?? []).join(',')}` : ''}`;
    const t = this.now();
    let c = this.cache.get(key);
    if (c && t - c.at < CACHE_MS) return c;
    const m = withNotes(this.g, p, id, { index, count, battery, wifi, update, now: t, memo: this.#memo(p) });
    const hash = sha(JSON.stringify(m)).slice(0, 20);
    if (c && c.hash === hash) { c.at = t; return c; }
    const tz = this.g.cfg.timezone;
    const tp = tzParts(t, tz);
    const stand = `${String(tp.hh).padStart(2, '0')}:${String(tp.mm).padStart(2, '0')}`;
    const t0 = Date.now();
    const r = renderAll(pageSvg(m, stand));
    this.stats.renders++;
    this.stats.renderMs += Date.now() - t0;
    c = { hash, stand, levels: r.levels, gray2: r.gray2, at: t, notes: noteIdsOf(m) };
    this.cache.delete(key);
    this.cache.set(key, c);
    while (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value);
    return c;
  }

  /**
   * Bild für das Gerät. page = 1…n über die eingeschalteten Seiten (läuft im Kreis).
   * @returns {{body: Buffer|null, etag: string, refresh: number, page: number, pages: number, pageId: string, firmware: string|null, orient: number}}
   */
  frame(d, p, { page = 1, fmt = 'planes', rot = 'cw', etag = '' } = {}) {
    if (!FORMATS.includes(fmt)) throw new Error('Unbekanntes Format');
    const pr = this.prefs(p);
    const n = pr.pages.length;
    const i = ((Math.max(1, Math.floor(Number(page) || 1)) - 1) % n);
    const id = pr.pages[i];
    const img = this.#image(p, id, { index: i + 1, count: n, battery: d.battery, wifi: wifiText(d.rssi), update: this.updateState(d).foot });
    const tag = `"${img.hash}-${fmt}-${rot}"`;
    const st = this.g.clock.state(this.now());
    markShown(this.g, p, img.notes, this.now());   // angezeigte Benachrichtigungen: Zeit bis „gezeigt“ läuft
    const refresh = urgentSecs(refreshSecs(pr.mode, st, this.now(), this.g.cfg.timezone), st, urgentWaiting(p, this.now()));
    d.fetches++;
    d.lastPage = i + 1;
    this.dirty.add(d.id);
    const same = String(etag ?? '').split(',').map((s) => s.trim().replace(/^W\//, '')).includes(tag);
    if (same) { d.notModified++; this.stats.notModified++; } else this.stats.frames++;
    return { body: same ? null : encode(img.levels, img.gray2, fmt, rot), etag: tag, refresh, page: i + 1, pages: n, pageId: id, firmware: this.fw?.info()?.version ?? null, orient: orientFlags(orientOf(d)), home: HOME_MODES[pr.home].secs };
  }

  /**
   * Firmware-Stand eines Geräts: {state: 'aktuell'|'verfügbar'|'wartet'|'unbekannt', target, foot (kurzer Text für die Fußzeile oder null)}.
   * Das Gerät installiert eine höhere Version selbst beim nächsten Abruf, sofern der Akku mindestens OTA_MIN_BATTERY % hat.
   */
  updateState(d) {
    const target = this.fw?.info()?.version ?? null;
    if (!target || !d.fw) return { state: 'unbekannt', target, foot: null };
    if (cmpVersion(target, d.fw) <= 0) return { state: 'aktuell', target, foot: null };
    if (Number.isFinite(d.battery) && d.battery < OTA_MIN_BATTERY) return { state: 'wartet', target, foot: `Update ${target} ab ${OTA_MIN_BATTERY} % Akku` };
    return { state: 'verfügbar', target, foot: `Update ${target} wird installiert` };
  }

  /** PNG-Vorschau einer Seite für den Spieler (ohne Gerät) */
  preview(p, id) {
    if (!PAGE_IDS.includes(id)) throw new Error('Unbekannte Seite');
    const pr = this.prefs(p);
    const on = pr.pages.indexOf(id);
    const dev = this.mine(p.id).find((d) => Number.isFinite(d.battery));
    const img = this.#image(p, id, { index: on >= 0 ? on + 1 : PAGE_IDS.indexOf(id) + 1, count: on >= 0 ? pr.pages.length : PAGE_IDS.length, battery: dev?.battery ?? null });
    return { png: encode(img.levels, img.gray2, 'png'), etag: `"${img.hash}-png"` };
  }

  /** Einrichtungsbildschirm als PNG (Vorschau im Spiel, Beispielcode) */
  setupPreview(url = '') {
    const r = renderAll(setupSvg({ code: '482917', url: url ? `${url}/?infomonitor=482917` : '', fw: this.fw?.info()?.version ?? '' }));
    return encode(r.levels, r.gray2, 'png');
  }

  // ================================================================ Spieler & Spielleitung
  mine(pid) { return [...this.byId.values()].filter((d) => d.player === pid && !d.revoked).sort((a, b) => a.created - b.created); }

  view(d) {
    return { id: d.id, name: d.name, model: d.model, created: d.created, lastSeen: d.lastSeen, battery: d.battery, rssi: d.rssi, fw: d.fw, blocked: !!d.blocked, ready: !!d.keyHash, fetches: d.fetches, orient: orientOf(d), update: this.updateState(d) };
  }

  state(p) {
    return {
      devices: this.mine(p.id).map((d) => this.view(d)), prefs: this.prefs(p), pages: PAGES, modes: REFRESH_MODES, homes: Object.fromEntries(Object.entries(HOME_MODES).map(([k, v]) => [k, v.label])), max: MAX_DEVICES,
      firmware: this.fw?.info() ?? null,
    };
  }

  #own(p, id) {
    const d = this.byId.get(String(id ?? ''));
    if (!d || d.revoked || d.player !== p.id) throw new Error('Gerät nicht gefunden');
    return d;
  }
  rename(p, id, name) {
    const d = this.#own(p, id);
    const n = cleanText(name, 30);
    if (n.length < 2) throw new Error('Bitte einen Namen mit 2–30 Zeichen angeben');
    d.name = n;
    this.#save(d);
    return this.view(d);
  }
  /** Ausrichtung ändern: {turn, mirror, invert} (fehlende Angaben bleiben) – wirkt beim nächsten Abruf des Geräts */
  setOrient(p, id, o) {
    const d = this.#own(p, id);
    if (!o || typeof o !== 'object') throw new Error('Ausrichtung fehlt');
    const cur = orientOf(d);
    for (const k of Object.keys(ORIENT_DEFAULT)) if (o[k] !== undefined) cur[k] = !!o[k];
    d.orient = cur;
    this.#save(d);
    return this.view(d);
  }
  /** Abmelden durch den Spieler (pid) oder die Spielleitung (pid = null) */
  revoke(pid, id) {
    const d = this.byId.get(String(id ?? ''));
    if (!d || d.revoked || (pid !== null && d.player !== pid)) throw new Error('Gerät nicht gefunden');
    d.revoked = this.now();
    this.#save(d);
    console.log(`[infomonitor] Gerät ${d.id} abgemeldet${pid === null ? ' (Spielleitung)' : ''}`);
    return this.view(d);
  }
  setBlocked(id, blocked) {
    const d = this.byId.get(String(id ?? ''));
    if (!d || d.revoked) throw new Error('Gerät nicht gefunden');
    d.blocked = !!blocked;
    this.#save(d);
    return this.view(d);
  }

  adminList() {
    const t = this.now();
    return {
      devices: [...this.byId.values()].filter((d) => !d.revoked).sort((a, b) => (b.lastSeen ?? 0) - (a.lastSeen ?? 0))
        .map((d) => ({ ...this.view(d), player: this.g.players.get(d.player)?.name ?? '–', notModified: d.notModified, errors: d.errors })),
      pending: [...this.pending.values()].filter((x) => !x.paired && x.expires >= t).length,
      diag: this.diag(),
      firmware: this.fw?.info() ?? null,
    };
  }

  /** anonyme Kennzahlen (Diagnose, Admin): keine Namen, IDs oder Schlüssel */
  diag() {
    const t = this.now();
    const live = [...this.byId.values()].filter((d) => !d.revoked);
    const fw = {};
    for (const d of live) if (d.fw) fw[d.fw] = (fw[d.fw] ?? 0) + 1;
    return {
      devices: live.length, players: new Set(live.map((d) => d.player)).size, active24h: live.filter((d) => d.lastSeen && t - d.lastSeen < DAY).length,
      blocked: live.filter((d) => d.blocked).length, revoked: this.byId.size - live.length, firmware: fw,
      ...this.stats, renderMsAvg: this.stats.renders ? Math.round(this.stats.renderMs / this.stats.renders) : null, cache: this.cache.size,
    };
  }

  /** Testhilfe: Grauwerte eines Puffers (gray2) */
  static levels(buf) { return unpack2(buf); }
}
