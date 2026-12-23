// Schutz des Gateways: Eingabeprüfung (Prototype-Pollution), Ratenbegrenzung je Spieler und je IP, Anmeldung per
// Token für REST, Fehlermeldungen ohne Interna und der gemeinsame Antwort-Wrapper der REST-Routen.

/** Prototype-Pollution und tiefe Verschachtelung: Schlüssel wie __proto__/constructor/prototype nirgends zulassen */
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export function badKeys(v, depth = 0) {
  if (!v || typeof v !== 'object') return false;
  if (depth > 5) return true;
  for (const k of Object.keys(v)) if (BAD_KEYS.has(k) || badKeys(v[k], depth + 1)) return true;
  return false;
}

/**
 * Werte, die wie eingebaute Eigenschaften jedes Objekts heißen (constructor, toString …). Als Auswahlschlüssel fänden sie
 * in jeder Tabelle „TABELLE[wert]“ eine Funktion statt nichts, die Prüfung „gibt es nicht“ griffe nicht, und die
 * Rechnung ergäbe NaN. Kein Auswahlwert und kein sinnvoller Freitext heißt so, deshalb gilt die Sperre für alle Felder.
 */
const BAD_VALUES = new Set(Object.getOwnPropertyNames(Object.prototype));
export function badValues(v, depth = 0) {
  if (typeof v === 'string') return v.length < 40 && BAD_VALUES.has(v.trim());
  if (!v || typeof v !== 'object') return false;
  if (depth > 5) return true;
  for (const k of Object.keys(v)) if (badValues(v[k], depth + 1)) return true;
  return false;
}

/** private bzw. lokale Adressen (IPv4, IPv4-in-IPv6, IPv6 ULA/Link-local, Loopback) */
export const PRIVATE_IP_RE = /^(::1$|127\.|::ffff:127\.|10\.|::ffff:10\.|192\.168\.|::ffff:192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::ffff:172\.(1[6-9]|2\d|3[01])\.|f[cd]|fe80)/i;

/**
 * Kommt die Anfrage offenbar über einen Proxy, dem nicht vertraut wird? (X-Forwarded-For gesetzt, Absender ist eine
 * private Adresse, TRUST_PROXY deckt sie nicht ab.) Dann sehen alle Spieler gleich aus: Ratenbegrenzung, Login-Bremse
 * und Verbindungsgrenzen je Adresse treffen alle gemeinsam.
 * @param {(addr: string, i: number) => boolean} trustFn app.get('trust proxy fn')
 */
export function untrustedProxy(trustFn, remote, xff) {
  return !!xff && PRIVATE_IP_RE.test(String(remote ?? '')) && !trustFn?.(String(remote ?? ''), 0);
}

const TRUST_NAMES = new Set(['loopback', 'linklocal', 'uniquelocal']);
const IPV4_RE = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const IPV6_RE = /^[0-9a-f:.]{2,45}$/i;
/** Ein Eintrag von TRUST_PROXY: Name (loopback …), IPv4/IPv6, optional mit /Präfix bzw. /Maske */
function trustEntryOk(e) {
  if (TRUST_NAMES.has(e)) return true;
  const [ip, bits, ...rest] = e.split('/');
  if (rest.length) return false;
  const v4 = IPV4_RE.test(ip), v6 = !v4 && ip.includes(':') && IPV6_RE.test(ip);
  if (!v4 && !v6) return false;
  if (bits === undefined) return true;
  if (/^\d{1,3}$/.test(bits)) return Number(bits) <= (v4 ? 32 : 128);
  return v4 && IPV4_RE.test(bits);
}

/**
 * TRUST_PROXY (bzw. WIBOSIM_TRUST_PROXY über docker-compose.yml) in den Wert für Express' „trust proxy“ übersetzen.
 * Ohne Wert, „false“, „off“, „0“: niemandem vertrauen (sicherer Standard: req.ip = Absender der Verbindung).
 * „true“: jedem direkten Absender (Warnung). Reine Zahl N: den N nächsten Stationen vertrauen (Hop-Zahl, Warnung:
 * nur sicher, wenn der Port nicht direkt erreichbar ist). Sonst Liste aus Adressen, Netzen und loopback/linklocal/
 * uniquelocal, durch Komma getrennt. Ungültige Einträge werden mit Warnung weggelassen statt den Start abzubrechen.
 * @returns {{value: boolean|number|string[], warn: string[]}}
 */
export function parseTrustProxy(raw) {
  const t = String(raw ?? '').trim();
  const warn = [];
  if (!t || /^(false|off|no|nein|0)$/i.test(t)) return { value: false, warn };
  if (/^true$/i.test(t)) {
    warn.push('TRUST_PROXY=true vertraut jedem Absender – Ratenbegrenzung und Login-Bremse lassen sich per X-Forwarded-For umgehen, sobald der Port direkt erreichbar ist. Besser die Adresse bzw. das Netz des Proxys eintragen (docs/BETRIEB.md, „Hinter einem Proxy“).');
    return { value: true, warn };
  }
  if (/^\d+$/.test(t)) {
    const n = Math.min(10, Number(t));
    warn.push(`TRUST_PROXY=${t}: Hop-Zahl – den ${n} nächsten Stationen wird ohne Prüfung ihrer Adresse vertraut. Nur sicher, wenn der Port nicht direkt erreichbar ist (WIBOSIM_BIND=127.0.0.1); besser die Adresse bzw. das Netz des Proxys eintragen (docs/BETRIEB.md, „Hinter einem Proxy“).`);
    return { value: n, warn };
  }
  const list = [], bad = [];
  for (const e of t.split(',').map((x) => x.trim()).filter(Boolean)) (trustEntryOk(e) ? list : bad).push(e);
  if (bad.length) warn.push(`TRUST_PROXY: ${bad.length === 1 ? 'Eintrag' : 'Einträge'} ${bad.map((b) => `„${b.slice(0, 60)}“`).join(', ')} ungültig und ignoriert (erlaubt: Adressen, Netze wie 10.86.86.0/28, loopback, linklocal, uniquelocal, eine Hop-Zahl).`);
  return { value: list.length ? list : false, warn };
}

/**
 * Adresse des Gegenübers wie req.ip bei Express (für WebSocket-Verbindungen, die nicht durch Express laufen):
 * X-Forwarded-For wird von rechts gelesen, solange die jeweilige Station vertrauenswürdig ist – der linke Teil der
 * Kette kommt vom Client und ist frei fälschbar.
 * @param {(addr: string, i: number) => boolean} trustFn app.get('trust proxy fn')
 */
export function clientIp(trustFn, remote, xff) {
  const addrs = [String(remote ?? ''), ...String(xff ?? '').split(',').map((x) => x.trim()).filter(Boolean).reverse()];
  let i = 0;
  while (i < addrs.length - 1 && trustFn(addrs[i], i)) i++;
  return addrs[i];
}

export const PROXY_WARNING = 'WARNUNG: Anfragen kommen über einen Proxy (X-Forwarded-For von %s), aber TRUST_PROXY deckt diese Adresse nicht ab – '
  + 'alle Spieler teilen sich dann eine Adresse (Login-Bremse, Ratenbegrenzung und Verbindungsgrenzen treffen alle gemeinsam). '
  + 'TRUST_PROXY auf die Adresse bzw. das Netz des Proxys setzen (siehe docs/BETRIEB.md, „Hinter einem Proxy“).';

/** Ratenbegrenzung je Spieler über alle Verbindungen (WebSocket + REST): Burst 60, danach 20 je Sekunde */
const PLAYER_MAX = 60, PLAYER_RATE = 20;
export function createPlayerLimit(every) {
  const playerBuckets = new Map();
  function playerAllowed(pid) {
    const now = Date.now();
    const b = playerBuckets.get(pid) ?? { tokens: PLAYER_MAX, last: now };
    b.tokens = Math.min(PLAYER_MAX, b.tokens + ((now - b.last) / 1000) * PLAYER_RATE);
    b.last = now;
    playerBuckets.set(pid, b);
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }
  every(60_000, 'ratenbegrenzung', () => { const now = Date.now(); for (const [k, b] of playerBuckets) if (now - b.last > 60_000) playerBuckets.delete(k); });
  return playerAllowed;
}

/** Ratenbegrenzung je IP (Fenster) – Maps werden regelmäßig aufgeräumt. Liefert die Fabrik rateLimit(max, windowMs, msg). */
export function createRateLimits(every) {
  const limiters = [];
  function rateLimit(max, windowMs, msg = 'Zu viele Anfragen, bitte warten') {
    const hits = new Map();
    limiters.push({ hits, windowMs });
    return (req, res, next) => {
      const now = Date.now();
      const h = (hits.get(req.ip) ?? []).filter((t) => now - t < windowMs);
      hits.set(req.ip, h);
      if (h.length >= max) return res.status(429).json({ error: msg });   // abgewiesene Anfragen nicht mitzählen: Liste bleibt ≤ max
      h.push(now);
      next();
    };
  }
  every(60_000, 'ratenbegrenzung', () => {
    const now = Date.now();
    for (const { hits, windowMs } of limiters) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  });
  return rateLimit;
}

/** Anmeldung für REST: Token aus „Authorization: Bearer …“; optAuth setzt req.player, auth/admin verlangen ihn */
export function createAuth(game) {
  const tokenOf = (req) => req.get('authorization')?.replace(/^Bearer /, '') ?? '';
  const optAuth = (req, res, next) => { const p = game.byToken(tokenOf(req)); if (p) { req.player = p; p.lastSeen = Date.now(); } next(); };
  const auth = (req, res, next) => optAuth(req, res, () => (req.player ? next() : res.status(401).json({ error: 'Nicht angemeldet' })));
  const admin = (req, res, next) => auth(req, res, () => (req.player.isAdmin ? next() : res.status(403).json({ error: 'Nur für Admins' })));
  return { tokenOf, optAuth, auth, admin };
}

/**
 * Fehlermeldung für Spieler: Spielregeln (einfacher Error) im Wortlaut; Programmfehler (TypeError u. a.), Datenbank- und
 * Systemfehler nie im Wortlaut (keine Interna, Pfade oder SQL) – die landen im Server-Protokoll.
 */
export function publicError(e) {
  const internal = !(e instanceof Error) || [TypeError, RangeError, ReferenceError, SyntaxError, EvalError, URIError].some((C) => e instanceof C)
    || /^ERR_/.test(String(e.code ?? '')) || e.syscall !== undefined;
  if (!internal) return e.message;
  console.error('[fehler]', e);
  return 'Interner Fehler – bitte später erneut versuchen';
}
/** REST-Antwort: Rückgabewert als JSON (ohne Wert: {ok: true}), Fehler als 400 mit publicError */
export const wrap = (fn) => async (req, res) => {
  try { res.json((await fn(req)) ?? { ok: true }); } catch (e) { res.status(400).json({ error: publicError(e) }); }
};
