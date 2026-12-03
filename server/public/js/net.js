// Verbindung zum Server: REST-Aufrufe und WebSocket mit Anfrage/Antwort (reqId),
// automatischer Wiederverbindung (exponentielles Backoff mit Zufall) und Nachrichtenverteilung.

const TOKEN_KEY = 'wibo.token';

// Protokolle für Fehlerberichte (Käfer-Knopf): letzte Aktionen und Fehlermeldungen, ohne Inhalte wie Texte/Passwörter
export const trail = [];
export const errorLog = [];
const SAFE_KEYS = ['symbol', 'side', 'qty', 'type', 'price', 'venue', 'id', 'tif', 'account', 'stop', 'limit', 'choice', 'kind', 'target', 'view', 'tab', 'mode'];
const brief = (d) => Object.entries(d ?? {}).filter(([k, v]) => SAFE_KEYS.includes(k) && v !== undefined && v !== null && typeof v !== 'object').map(([k, v]) => `${k}=${String(v).slice(0, 40)}`).join(' ');
export function logTrail(what, ok = true, err = '') {
  trail.push({ ts: Date.now(), what: String(what).slice(0, 200), ok, err: String(err ?? '').slice(0, 200) });
  if (trail.length > 60) trail.shift();
}
export function logError(msg, src = '') {
  errorLog.push({ ts: Date.now(), msg: String(msg).slice(0, 1000), src: String(src).slice(0, 200) });
  if (errorLog.length > 60) errorLog.shift();
}
export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = (t) => { try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch { /* egal */ } };

/** REST-Aufruf; wirft Error mit der deutschen Fehlermeldung des Servers */
export async function api(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'content-type': 'application/json' };
  const t = getToken();
  if (auth && t) headers.authorization = `Bearer ${t}`;
  let r;
  const label = `${method} ${path.replace(/\?.*$/, '')}`;
  try {
    r = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    logTrail(label, false, 'Server nicht erreichbar');
    throw new Error('Server nicht erreichbar – bitte Verbindung prüfen');
  }
  let j = null;
  try { j = await r.json(); } catch { /* kein JSON */ }
  if (!r.ok) { logTrail(label, false, j?.error || `Fehler ${r.status}`); throw new Error(j?.error || `Fehler ${r.status}`); }
  if (method !== 'GET') logTrail(label);
  return j;
}

const handlers = new Map();
/** Server-Nachricht abonnieren (type → fn) */
export function on(type, fn) {
  if (!handlers.has(type)) handlers.set(type, new Set());
  handlers.get(type).add(fn);
}
function emit(type, msg) { for (const fn of handlers.get(type) ?? []) { try { fn(msg); } catch (e) { console.error(`[${type}]`, e); } } }

let ws = null;
let reqSeq = 1;
const pending = new Map();
let retry = 0;
let retryTimer = null;
let stopped = false;
export const conn = { state: 'connecting', retryAt: 0 };

export function connect() {
  stopped = false;
  clearTimeout(retryTimer);
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  conn.state = 'connecting';
  emit('_conn', conn);
  const sock = new WebSocket(`${proto}//${location.host}/ws`);
  ws = sock;
  sock.addEventListener('open', () => {
    retry = 0;
    conn.state = 'open';
    emit('_conn', conn);
    emit('_open', {});
  });
  sock.addEventListener('message', (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (!m || typeof m.type !== 'string') return;
    if (m.type === 'reply') {
      const p = pending.get(m.reqId);
      if (!p) return;
      pending.delete(m.reqId);
      clearTimeout(p.timer);
      if (m.ok) p.resolve(m);
      else {
        if (m.humanCheck) emit('humanCheck', { nonce: m.humanCheck });
        p.reject(new Error(m.error || 'Fehler'));
      }
      return;
    }
    emit(m.type, m);
  });
  sock.addEventListener('close', () => {
    if (ws !== sock) return;
    for (const [id, p] of pending) { clearTimeout(p.timer); p.reject(new Error('Verbindung unterbrochen')); pending.delete(id); }
    logTrail('Verbindung unterbrochen', false);
    if (stopped) return;
    const delay = Math.min(30_000, 1000 * 2 ** retry) * (0.6 + Math.random() * 0.8);
    retry = Math.min(retry + 1, 6);
    conn.state = 'closed';
    conn.retryAt = Date.now() + delay;
    emit('_conn', conn);
    retryTimer = setTimeout(connect, delay);
  });
  sock.addEventListener('error', () => { /* close folgt */ });
}

/** Sofort neu verbinden (z. B. Klick auf „Jetzt verbinden“) */
export function reconnectNow() { retry = 0; try { ws?.close(); } catch { /* egal */ } connect(); }

// Netz wieder da oder Tab wieder sichtbar: nicht bis zum nächsten (evtl. 30 s entfernten) Versuch warten
const wake = () => { if (!stopped && conn.state === 'closed') reconnectNow(); };
addEventListener('online', wake);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });

/**
 * Anfrage über den WebSocket; liefert die Antwortdaten oder wirft Error(Fehlertext).
 * @param {string} type @param {object} [data]
 */
// Echte Eingaben (Maus, Tastatur, Touch) zählen – der Server erkennt daran Skripte, die ohne Bedienung handeln
let humanInputs = 0;
for (const t of ['pointerdown', 'keydown', 'touchstart']) addEventListener(t, (e) => { if (e.isTrusted) humanInputs++; }, { capture: true, passive: true });
const WATCHED = new Set(['order', 'cancel', 'cancelAll', 'tender', 'ipoSubscribe', 'agmVote', 'predictTip', 'vote', 'electionVote',
  'challenge', 'respond', 'rematch', 'queue', 'alertAdd', 'analysisPost', 'analysisLike', 'comment', 'follow', 'lobby']);

export function request(type, data = {}) {
  return new Promise((resolve, reject) => {
    if (!ws || ws.readyState !== 1) { reject(new Error('Keine Verbindung zum Server')); return; }
    const reqId = reqSeq++;
    const timer = setTimeout(() => { pending.delete(reqId); logTrail(type, false, 'Zeitüberschreitung'); reject(new Error('Zeitüberschreitung – bitte erneut versuchen')); }, 15_000);
    const label = `${type}${brief(data) ? ` ${brief(data)}` : ''}`;
    const quiet = /^(company|calendar|briefing|.*List|plan|analyses|comments|book|candles|history|subscribe|ping|profile|leaderboard)$/.test(type);
    pending.set(reqId, {
      resolve: (v) => { if (!quiet) logTrail(label); resolve(v); },
      reject: (e) => { logTrail(label, false, e.message); reject(e); },
      timer,
    });
    const hi = WATCHED.has(type) ? { hi: humanInputs } : {};
    if (WATCHED.has(type)) humanInputs = 0;
    ws.send(JSON.stringify({ ...data, ...hi, type, reqId }));
  });
}

export const isOpen = () => !!ws && ws.readyState === 1;
