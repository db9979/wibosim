// Verbindung zum Server: REST-Aufrufe und WebSocket mit Anfrage/Antwort (reqId),
// automatischer Wiederverbindung (exponentielles Backoff mit Zufall) und Nachrichtenverteilung.

import { track, setWsState, OFFLINE_TEXT } from './feedback.js';

const TOKEN_KEY = 'wibo.token';

// Protokolle für Fehlerberichte (Käfer-Knopf): letzte Aktionen und Fehlermeldungen, ohne Inhalte wie Texte/Passwörter
export const trail = [];
export const errorLog = [];
const SAFE_KEYS = ['symbol', 'side', 'qty', 'type', 'orderType', 'price', 'venue', 'id', 'tif', 'account', 'stop', 'limit', 'choice', 'kind', 'target', 'view', 'tab', 'mode'];
const brief = (d) => Object.entries(d ?? {}).filter(([k, v]) => SAFE_KEYS.includes(k) && v !== undefined && v !== null && typeof v !== 'object').map(([k, v]) => `${k}=${String(v).slice(0, 40)}`).join(' ');
/** @param {string} what @param {boolean} [ok] @param {string} [err] @param {{act?: string, data?: object}} [meta] act: Befehl (für „Meine letzten Aktionen“) */
export function logTrail(what, ok = true, err = '', meta = {}) {
  const info = meta.data ? Object.fromEntries(Object.entries(meta.data).filter(([k, v]) => SAFE_KEYS.includes(k) && v !== undefined && v !== null && typeof v !== 'object').map(([k, v]) => [k, String(v).slice(0, 40)])) : undefined;
  trail.push({ ts: Date.now(), what: String(what).slice(0, 200), ok, err: String(err ?? '').slice(0, 200), act: meta.act, info });
  if (trail.length > 60) trail.shift();
}
export function logError(msg, src = '') {
  errorLog.push({ ts: Date.now(), msg: String(msg).slice(0, 1000), src: String(src).slice(0, 200) });
  if (errorLog.length > 60) errorLog.shift();
}
export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = (t) => { try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch { /* egal */ } };

/**
 * REST-Aufruf; wirft Error mit der deutschen Fehlermeldung des Servers.
 * Verändernde Aufrufe (≠ GET) binden sich an den gerade geklickten Button (Spinner, ✓/✗) – außer mit feedback: false.
 */
export async function api(path, { method = 'GET', body, auth = true, feedback = true } = {}) {
  const headers = { 'content-type': 'application/json' };
  const t = getToken();
  if (auth && t) headers.authorization = `Bearer ${t}`;
  let r;
  const label = `${method} ${path.replace(/\?.*$/, '')}`;
  const meta = { act: label, data: body };
  const fb = method !== 'GET' && feedback ? track() : null;
  try {
    r = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    fb?.done(false);
    logTrail(label, false, 'Server nicht erreichbar', meta);
    throw new Error('Server nicht erreichbar – bitte Verbindung prüfen');
  }
  let j = null;
  try { j = await r.json(); } catch { /* kein JSON */ }
  if (!r.ok) { fb?.done(false); logTrail(label, false, j?.error || `Fehler ${r.status}`, meta); throw new Error(j?.error || `Fehler ${r.status}`); }
  fb?.done(true);
  if (method !== 'GET') logTrail(label, true, '', meta);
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
  setWsState(false);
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
    setWsState(true);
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
        p.reject(Object.assign(new Error(m.error || 'Fehler'), m.needAck ? { needAck: m.needAck } : {}));
      }
      return;
    }
    emit(m.type, m);
  });
  sock.addEventListener('close', (ev) => {
    if (ws !== sock) return;
    const wasOpen = conn.state === 'open';
    setWsState(false);
    for (const [id, p] of pending) { clearTimeout(p.timer); p.reject(new Error('Verbindung unterbrochen – bitte prüfen, ob der Befehl angekommen ist')); pending.delete(id); }
    if (wasOpen) logTrail('Verbindung unterbrochen', false, '', { act: '_conn' });
    if (stopped) return;
    // lange ohne Anmeldung (Server schließt mit 4003): erst bei der nächsten Eingabe bzw. Rückkehr in den Tab neu verbinden
    if (ev?.code === 4003) { retry = 0; conn.state = 'idle'; conn.retryAt = 0; emit('_conn', conn); return; }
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
const wake = () => { if (!stopped && (conn.state === 'closed' || conn.state === 'idle')) reconnectNow(); };
addEventListener('online', wake);
for (const t of ['pointerdown', 'keydown', 'touchstart']) addEventListener(t, () => { if (!stopped && conn.state === 'idle') reconnectNow(); }, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });

/**
 * Anfrage über den WebSocket; liefert die Antwortdaten oder wirft Error(Fehlertext).
 * @param {string} type @param {object} [data]
 */
// Echte Eingaben (Maus, Tastatur, Touch) zählen – der Server erkennt daran Skripte, die ohne Bedienung handeln
let humanInputs = 0;
for (const t of ['pointerdown', 'keydown', 'touchstart']) addEventListener(t, (e) => { if (e.isTrusted) humanInputs++; }, { capture: true, passive: true });
const WATCHED = new Set(['order', 'cancel', 'cancelAll', 'tender', 'ipoSubscribe', 'agmVote', 'agmProxy', 'agmCounter', 'agmPact', 'predictTip', 'vote', 'electionVote',
  'challenge', 'respond', 'rematch', 'queue', 'alertAdd', 'analysisPost', 'analysisLike', 'comment', 'follow', 'lobby', 'derivOrder', 'dmSend']);

// Reine Abfragen (wie READ_ONLY am Server) und Verbindungsverwaltung: binden sich nicht an Buttons
const READS = new Set(['portfolio', 'journal', 'company', 'curve', 'candles', 'calendar', 'briefing', 'leaderboard', 'regulator',
  'parliament', 'government', 'battles', 'liveBattles', 'quests', 'league', 'inbox', 'profile', 'friends', 'comments', 'clans', 'clan',
  'tournaments', 'me', 'ipoList', 'agmList', 'predictList', 'plan', 'analyses', 'population', 'todo', 'derivs', 'derivQuote', 'dmList', 'dmThread', 'seasonReview', 'career', 'careerBoard', 'paper', 'mktDoc', 'mktDocs', 'evtView', 'auth', 'logout', 'subscribe', 'humanCheck', 'clientEnv', 'ping', 'dayDates', 'net', 'ipShare', 'marketWhy', 'drawings', 'mstats']);
const ORDERISH = new Set(['order', 'cancel', 'cancelAll', 'derivOrder']);

/**
 * @param {string} type @param {object} [data] @param {{feedback?: boolean}} [opt] feedback: false → keine Button-Rückmeldung
 */
export function request(type, data = {}, opt = {}) {
  return new Promise((resolve, reject) => {
    const fb = !READS.has(type) && opt.feedback !== false ? track({ ws: true, order: ORDERISH.has(type), important: ORDERISH.has(type) }) : null;
    const label = `${type}${brief(data) ? ` ${brief(data)}` : ''}`;
    const meta = { act: type, data };
    if (!ws || ws.readyState !== 1) {
      fb?.done(false);
      if (fb) logTrail(label, false, OFFLINE_TEXT, meta);
      reject(new Error(OFFLINE_TEXT));
      return;
    }
    const reqId = reqSeq++;
    const timer = setTimeout(() => { pending.delete(reqId); fb?.done(false); logTrail(label, false, 'Zeitüberschreitung', meta); reject(new Error('Zeitüberschreitung – bitte erneut versuchen')); }, 15_000);
    const quiet = /^(company|calendar|briefing|.*List|plan|analyses|comments|book|candles|history|subscribe|ping|profile|leaderboard|derivs|derivQuote)$/.test(type);
    pending.set(reqId, {
      resolve: (v) => { fb?.done(true); if (!quiet) logTrail(label, true, '', meta); resolve(v); },
      reject: (e) => { fb?.done(false); logTrail(label, false, e.message, meta); reject(e); },
      timer,
    });
    const hi = WATCHED.has(type) ? { hi: humanInputs } : {};
    if (WATCHED.has(type)) humanInputs = 0;
    ws.send(JSON.stringify({ ...data, ...hi, type, reqId }));
  });
}

export const isOpen = () => !!ws && ws.readyState === 1;
