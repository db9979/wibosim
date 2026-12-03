// Verbindung zum Server: REST-Aufrufe und WebSocket mit Anfrage/Antwort (reqId),
// automatischer Wiederverbindung (exponentielles Backoff mit Zufall) und Nachrichtenverteilung.

const TOKEN_KEY = 'wibo.token';
export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = (t) => { try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch { /* egal */ } };

/** REST-Aufruf; wirft Error mit der deutschen Fehlermeldung des Servers */
export async function api(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'content-type': 'application/json' };
  const t = getToken();
  if (auth && t) headers.authorization = `Bearer ${t}`;
  let r;
  try {
    r = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Error('Server nicht erreichbar – bitte Verbindung prüfen');
  }
  let j = null;
  try { j = await r.json(); } catch { /* kein JSON */ }
  if (!r.ok) throw new Error(j?.error || `Fehler ${r.status}`);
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
      if (m.ok) p.resolve(m); else p.reject(new Error(m.error || 'Fehler'));
      return;
    }
    emit(m.type, m);
  });
  sock.addEventListener('close', () => {
    if (ws !== sock) return;
    for (const [id, p] of pending) { clearTimeout(p.timer); p.reject(new Error('Verbindung unterbrochen')); pending.delete(id); }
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
export function request(type, data = {}) {
  return new Promise((resolve, reject) => {
    if (!ws || ws.readyState !== 1) { reject(new Error('Keine Verbindung zum Server')); return; }
    const reqId = reqSeq++;
    const timer = setTimeout(() => { pending.delete(reqId); reject(new Error('Zeitüberschreitung – bitte erneut versuchen')); }, 15_000);
    pending.set(reqId, { resolve, reject, timer });
    ws.send(JSON.stringify({ ...data, type, reqId }));
  });
}

export const isOpen = () => !!ws && ws.readyState === 1;
