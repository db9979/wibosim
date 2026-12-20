// Team App: reine Hilfsfunktionen für „WiBoSim als App“ (ohne DOM, auch am Server testbar) – Geräteerkennung,
// welcher Hinweis passt, und Deep-Links aus Push-Benachrichtigungen.

/** iOS-Version aus dem User-Agent ({major, minor} oder null); iPadOS meldet sich als Mac → maxTouchPoints */
export function iosInfo(ua, { platform = '', maxTouchPoints = 0 } = {}) {
  const s = String(ua ?? '');
  const ios = /iPhone|iPad|iPod/.test(s) || (/Macintosh/.test(s) && maxTouchPoints > 1) || (platform === 'MacIntel' && maxTouchPoints > 1);
  if (!ios) return null;
  const m = /OS (\d+)[_.](\d+)/.exec(s) || /Version\/(\d+)\.(\d+)/.exec(s);
  return { major: m ? Number(m[1]) : 0, minor: m ? Number(m[2]) : 0, ipad: /iPad/.test(s) || /Macintosh/.test(s) };
}

/** Kann dieses iOS Web Push (ab 16.4, nur als Home-Bildschirm-App)? */
export const iosPushOk = (v) => !!v && (v.major > 16 || (v.major === 16 && v.minor >= 4));

/** In iOS ist nur Safari (bzw. ab iOS 16.4 auch andere Browser) zum Hinzufügen geeignet – Hinweistext je Fall */
export function iosBrowser(ua) {
  const s = String(ua ?? '');
  return /CriOS/.test(s) ? 'Chrome' : /FxiOS/.test(s) ? 'Firefox' : /EdgiOS/.test(s) ? 'Edge' : 'Safari';
}

/**
 * Zustand des Geräts für den Abschnitt „Auf diesem Gerät“.
 * @param {{ios: {major:number, minor:number}|null, standalone: boolean, sw: boolean, push: boolean, notif: boolean,
 *   perm: 'granted'|'denied'|'default'|null, subscribed: boolean, server: boolean}} e
 * @returns {'server-off'|'ios-install'|'ios-old'|'unsupported'|'denied'|'on'|'off'}
 */
export function deviceState(e) {
  if (!e.server) return 'server-off';
  if (e.ios && !iosPushOk(e.ios)) return 'ios-old';
  if (e.ios && !e.standalone) return 'ios-install';
  if (!e.sw || !e.push || !e.notif) return 'unsupported';
  if (e.perm === 'denied') return 'denied';
  return e.subscribed && e.perm === 'granted' ? 'on' : 'off';
}

const VIEWS = new Set(['heute', 'kompakt', 'markt', 'handeln', 'depot', 'termine', 'parlament', 'battles', 'clans', 'gruender', 'fortschritt', 'community', 'post', 'news', 'hilfe']);

/** Deep-Link (z. B. /#depot, /#firma/NVLT, /#post/nachrichten/Anna) → Ziel im Spiel: {view} | {symbol} | {dm} | null */
export function navTarget(url, origin) {
  let u;
  try { u = new URL(url, origin); } catch { return null; }
  if (origin && u.origin !== new URL(origin).origin) return null;
  let h;
  try { h = decodeURIComponent(u.hash.slice(1)); } catch { return null; }
  const m = /^firma\/([A-Z0-9.-]{1,16})$/.exec(h);
  if (m) return { symbol: m[1] };
  const fa = /^gruender\/([a-z]{2,16}(?:\/[a-z]{2,16})?)$/.exec(h);   // Meine Firma: Bereich und Unterbereich (auch alte Schlüssel)
  if (fa) return { view: 'gruender', area: fa[1] };
  const d = /^post\/nachrichten\/([^\0-\x1f/<>"'`]{1,40})$/u.exec(h);
  if (d) return { dm: d[1] };
  if (h === 'vom-remarkable') return { rm: true };   // Vorschläge vom reMarkable bestätigen (rmhint.js)
  return VIEWS.has(h) ? { view: h } : null;
}

/** Base64url → Uint8Array (applicationServerKey) */
export function keyBytes(b64u) {
  const s = String(b64u ?? '').replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
