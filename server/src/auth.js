// Anmeldung: Passwort-Hashing (scrypt, asynchron – blockiert den Spieltakt nicht),
// Sitzungen mit gehashten Tokens und Ablauf, Bremse bzw. Sperre nach Fehlversuchen.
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
    this.failures = new Map(); // name bzw. name|adresse -> { n, until, since, ips? }
    this.known = new Map();    // name -> Adressen mit erfolgreicher Anmeldung (neueste zuerst)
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

  // Bremse nach Fehlversuchen (Sicherheitsprüfung H2). Mit Adresse: Fehlversuche zählen je Name + Adresse und
  // verlängern nur dort die Wartezeit (ab dem 3. Fehlversuch 1 s, danach doppelt so lang, höchstens 15 Minuten) –
  // wer von einer anderen Adresse mit dem richtigen Passwort kommt, wird davon nicht aufgehalten. Eine harte Sperre
  // des Namens für alle gibt es nur bei verteiltem Raten: mindestens 100 Fehlversuche von mindestens 10 Adressen
  // binnen einer Stunde. Auch dann kommt eine Adresse weiter herein, von der aus sich der Spieler schon erfolgreich
  // angemeldet hat und die selbst keine Fehlversuche hat. Ohne Adresse (interne Aufrufe, Tests): 10 Fehlversuche
  // sperren den Namen 15 Minuten.
  static NAME_FAILS = 100;
  static NAME_IPS = 10;
  static #backoff(n) { return n < 3 ? 0 : Math.min(15 * 60_000, 1000 * 2 ** (n - 3)); }
  #entry(k, now) {
    const f = this.failures.get(k) ?? { n: 0, until: 0, since: now };
    if (now - (f.since ?? now) > 60 * 60_000) { f.n = 0; f.since = now; f.ips?.clear(); }   // Zählung verfällt nach einer Stunde
    this.failures.set(k, f);
    return f;
  }
  #left(k, now) { const f = this.failures.get(k); return f && f.until > now ? f.until - now : 0; }

  /** Restzeit der Sperre bzw. Bremse in ms für diesen Namen von dieser Adresse (0 = frei) */
  lockedFor(name, ip = null) {
    const k = String(name).toLowerCase();
    const now = Date.now();
    if (!ip) return this.#left(k, now);
    const own = this.#left(`${k}|${ip}`, now);
    if (own) return own;
    const all = this.#left(k, now);
    if (!all) return 0;
    // harte Sperre des Namens: bekannte Adresse ohne eigene Fehlversuche darf trotzdem
    const known = this.known.get(k)?.includes(ip) && !(this.failures.get(`${k}|${ip}`)?.n > 0);
    return known ? 0 : all;
  }

  locked(name, ip = null) { return this.lockedFor(name, ip) > 0; }

  failed(name, ip = null) {
    const k = String(name).toLowerCase();
    const now = Date.now();
    if (!ip) {
      const f = this.#entry(k, now);
      if (++f.n >= 10) { f.until = now + 15 * 60_000; f.n = 0; }
      return;
    }
    const f = this.#entry(`${k}|${ip}`, now);
    f.n++;
    const wait = Sessions.#backoff(f.n);
    if (wait) f.until = now + wait;
    const g = this.#entry(k, now);
    g.ips ??= new Set();
    g.n++;
    if (g.ips.size < 64) g.ips.add(ip);
    if (g.n >= Sessions.NAME_FAILS && g.ips.size >= Sessions.NAME_IPS) { g.until = now + 15 * 60_000; g.n = 0; g.ips.clear(); g.since = now; }
  }

  succeeded(name, ip = null) {
    const k = String(name).toLowerCase();
    if (!ip) { this.failures.delete(k); return; }
    this.failures.delete(`${k}|${ip}`);
    // Adressen merken, von denen die Anmeldung geklappt hat (je Name höchstens 5, insgesamt höchstens 5000 Namen)
    const list = (this.known.get(k) ?? []).filter((x) => x !== ip);
    list.unshift(ip);
    this.known.delete(k);
    this.known.set(k, list.slice(0, 5));
    if (this.known.size > 5000) this.known.delete(this.known.keys().next().value);
  }

  drain() {
    const out = { sessions: this.pendingSet, deletedSessions: this.pendingDel, deletedSessionsOf: this.pendingDelPlayers };
    this.pendingSet = []; this.pendingDel = []; this.pendingDelPlayers = [];
    // aufräumen, ohne laufende Sperren aufzuheben (sonst ließe sich eine Sperre durch viele Fehlversuche mit anderen Namen löschen)
    if (this.failures.size > 1000) for (const [k, f] of this.failures) if (!(f.until > Date.now())) this.failures.delete(k);
    return out;
  }
}
