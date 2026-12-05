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
