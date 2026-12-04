// Anmeldung: Passwort-Hashing (scrypt, asynchron – blockiert den Spieltakt nicht),
// Sitzungen mit gehashten Tokens und Ablauf, Sperre nach Fehlversuchen.
import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto';

const scryptAsync = (pw, salt) => new Promise((res, rej) => scrypt(pw, salt, 32, (e, k) => (e ? rej(e) : res(k))));
const SESSION_DAYS = 30;
const DAY = 86_400_000;

export async function hashPw(pw) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${(await scryptAsync(String(pw), salt)).toString('hex')}`;
}

export async function checkPw(pw, stored) {
  const [salt, h] = String(stored ?? '').split(':');
  if (!salt || !h) return false;
  const a = Buffer.from(h, 'hex');
  const b = await scryptAsync(String(pw ?? ''), salt);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const tokenHash = (t) => createHash('sha256').update(String(t)).digest('hex');

export class Sessions {
  constructor(rows = []) {
    this.map = new Map(rows.map((r) => [r.hash, { player: r.player, created: r.created, expires: r.expires }]));
    this.pendingSet = [];
    this.pendingDel = [];
    this.pendingDelPlayers = [];
    this.failures = new Map(); // name -> { n, until }
  }

  create(playerId) {
    const token = randomBytes(32).toString('hex');
    const hash = tokenHash(token);
    const s = { player: playerId, created: Date.now(), expires: Date.now() + SESSION_DAYS * DAY };
    this.map.set(hash, s);
    this.pendingSet.push({ hash, ...s });
    return token;
  }

  /** @returns {string|null} Spieler-ID; verlängert die Sitzung gleitend */
  resolve(token) {
    if (!token || typeof token !== 'string' || token.length > 200) return null;
    const hash = tokenHash(token);
    const s = this.map.get(hash);
    if (!s) return null;
    if (s.expires < Date.now()) { this.map.delete(hash); this.pendingDel.push(hash); return null; }
    if (s.expires - Date.now() < (SESSION_DAYS - 1) * DAY) {
      s.expires = Date.now() + SESSION_DAYS * DAY;
      this.pendingSet.push({ hash, ...s });
    }
    return s.player;
  }

  /** Gibt es die Sitzung zu diesem Token-Hash noch (nicht abgelaufen)? */
  has(hash) { const s = this.map.get(hash); return !!s && s.expires >= Date.now(); }

  /** abgelaufene Sitzungen aus dem Speicher werfen (in der Datenbank räumt store.expireSessions auf) */
  prune(now = Date.now()) { for (const [h, s] of this.map) if (s.expires < now) this.map.delete(h); }

  revoke(token) {
    const hash = tokenHash(token);
    if (this.map.delete(hash)) this.pendingDel.push(hash);
  }

  revokeAll(playerId) {
    for (const [h, s] of this.map) if (s.player === playerId) this.map.delete(h);
    this.pendingDelPlayers.push(playerId);
  }

  /** Übernahme alter Klartext-Tokens (Migration aus state.json) */
  adopt(playerId, token) {
    const hash = tokenHash(token);
    const s = { player: playerId, created: Date.now(), expires: Date.now() + SESSION_DAYS * DAY };
    this.map.set(hash, s);
    this.pendingSet.push({ hash, ...s });
  }

  // Sperre nach Fehlversuchen. Mit Adresse: 10 Fehlversuche sperren nur diesen Namen von dieser Adresse aus – sonst
  // könnte jeder ein fremdes Konto (etwa das des Admins) mit zehn falschen Passwörtern aussperren. Gegen verteiltes
  // Raten zählt zusätzlich der Name über alle Adressen (Sperre erst nach 100 Fehlversuchen). Ohne Adresse: nur der Name.
  #isLocked(k) { const f = this.failures.get(k); return !!f && f.until > Date.now(); }
  #bump(k, max) {
    const now = Date.now();
    const f = this.failures.get(k) ?? { n: 0, until: 0, since: now };
    if (now - (f.since ?? now) > 60 * 60_000) { f.n = 0; f.since = now; }   // Zählung verfällt nach einer Stunde
    f.n++;
    if (f.n >= max) { f.until = Date.now() + 15 * 60_000; f.n = 0; }
    this.failures.set(k, f);
  }

  locked(name, ip = null) {
    const k = String(name).toLowerCase();
    return this.#isLocked(k) || (!!ip && this.#isLocked(`${k}|${ip}`));
  }

  failed(name, ip = null) {
    const k = String(name).toLowerCase();
    if (ip) { this.#bump(`${k}|${ip}`, 10); this.#bump(k, 100); } else this.#bump(k, 10);
  }

  succeeded(name, ip = null) {
    const k = String(name).toLowerCase();
    if (ip) this.failures.delete(`${k}|${ip}`); else this.failures.delete(k);
  }

  drain() {
    const out = { sessions: this.pendingSet, deletedSessions: this.pendingDel, deletedSessionsOf: this.pendingDelPlayers };
    this.pendingSet = []; this.pendingDel = []; this.pendingDelPlayers = [];
    // aufräumen, ohne laufende Sperren aufzuheben (sonst ließe sich eine Sperre durch viele Fehlversuche mit anderen Namen löschen)
    if (this.failures.size > 1000) for (const [k, f] of this.failures) if (!(f.until > Date.now())) this.failures.delete(k);
    return out;
  }
}
