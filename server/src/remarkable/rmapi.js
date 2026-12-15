// Anbindung an die reMarkable-Cloud über das Programm rmapi (github.com/ddvk/rmapi, im Docker-Image fest versioniert).
//
// Kopplung (ohne Eingabe am Terminal): rmapi fragt den Einmalcode nur interaktiv ab (api/auth.go readCode) und bricht mit
// -ni („not interactive“) ohne Geräte-Token ab. Den Tausch Einmalcode → Geräte-Token macht darum der Server selbst
// (exchangeCode): POST {authHost}/token/json/2/device/new mit {code, deviceDesc, deviceID} – genau die Anfrage von rmapi
// (api/auth.go newDeviceToken, config/url.go NewTokenDevice). Die Antwort ist das Geräte-Token als Text. Es wird in der
// Form abgelegt, die rmapi erwartet (config/config.go LoadTokens: YAML mit devicetoken/usertoken). Das kurzlebige
// Nutzer-Token holt rmapi beim ersten Aufruf selbst und schreibt es in dieselbe Datei zurück.
//
// Aufruf (runRmapi): je Aufruf ein eigener privater Ordner (0700) unter os.tmpdir() mit der entschlüsselten Konfiguration
// (0600); rmapi findet sie über RMAPI_CONFIG (config/config.go ConfigPath). HOME zeigt ebenfalls dorthin, damit rmapi nie
// in das Heimatverzeichnis des Servers schreibt. Nach dem Aufruf wird die (evtl. erneuerte) Konfiguration gelesen und der
// Ordner gelöscht – auch bei Fehler oder Zeitüberschreitung. Zeitlimit je Aufruf, danach SIGKILL.
//
// Fehlerarten (RmError.kind): 'abgelaufen' (Geräte-Token ungültig: rmapi setzt es dann selbst auf leer und meldet „missing
// token“), 'netz' (Cloud nicht erreichbar), 'zeit' (Zeitlimit), 'fehlt' (Programm nicht da), 'code' (Einmalcode ungültig),
// 'fehler' (alles andere). Meldungen werden bereinigt (scrub): keine Tokens, keine Pfade.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';

export const DEVICE_DESC = 'desktop-linux';
export const DEFAULT_AUTH_HOST = 'https://webapp-prod.cloud.remarkable.engineering';
/** Seite für den Einmalcode (rmapi config/url.go ConnectDevice) */
export const CONNECT_URL = 'https://my.remarkable.com/device/browser/connect';
export const CODE_RE = /^[a-z0-9]{8}$/;
export const CALL_TIMEOUT_MS = 90_000;
const INSTALLED = '/usr/local/bin/rmapi';

export class RmError extends Error {
  /** @param {'abgelaufen'|'netz'|'zeit'|'fehlt'|'code'|'fehler'} kind */
  constructor(kind, message) { super(message); this.kind = kind; }
}

/** Pfad zum Programm: RMAPI_BIN, sonst die Fassung im Image, sonst null */
export function rmapiBin(env = process.env) {
  if (env.RMAPI_BIN) return String(env.RMAPI_BIN);
  try { fs.accessSync(INSTALLED, fs.constants.X_OK); return INSTALLED; } catch { return null; }
}

/** Ausgaben bereinigen: keine Tokens (lange Zeichenfolgen, JWT), keine Pfade, kurz */
export function scrub(s, max = 240) {
  return String(s ?? '')
    .replace(/[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '…')
    .replace(/[A-Za-z0-9+/_=-]{28,}/g, '…')
    .replace(/(?:\/[\w.@-]+){2,}/g, (m) => (/^\/(?:WiBoSim|[\w-]+)$/.test(m) ? m : '<Pfad>'))
    .replace(/^(?:ERROR|WARNING|INFO|TRACE): \d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d [\w.]+:\d+: /gm, '')
    .replace(/\s+/g, ' ').trim().slice(0, max);
}

// ---------------------------------------------------------------- Konfiguration im Format von rmapi
const q = (s) => `"${String(s ?? '').replace(/[\\"]/g, '\\$&')}"`;
/** YAML-Text wie config.SaveTokens */
export function configText({ devicetoken = '', usertoken = '' } = {}) { return `devicetoken: ${q(devicetoken)}\nusertoken: ${q(usertoken)}\n`; }
/** YAML-Text → Tokens (nur diese beiden Schlüssel) */
export function parseConfig(text) {
  const get = (k) => {
    const m = new RegExp(`^${k}:[ \\t]*(.*)$`, 'm').exec(String(text ?? ''));
    if (!m) return '';
    let v = m[1].trim();
    if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) v = v.slice(1, -1).replace(/\\(["\\])/g, '$1');
    else if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) v = v.slice(1, -1).replace(/''/g, "'");
    return v;
  };
  return { devicetoken: get('devicetoken'), usertoken: get('usertoken') };
}

/** Hosts wie rmapi: RMAPI_HOST ersetzt alle (z. B. eigene Cloud wie rmfakecloud), RMAPI_AUTH nur die Anmeldung */
export function authHost(env = process.env) {
  return String(env.RMAPI_HOST || env.RMAPI_AUTH || DEFAULT_AUTH_HOST).replace(/\/+$/, '');
}

/**
 * Einmalcode (my.remarkable.com) gegen ein Geräte-Token tauschen – wie rmapi newDeviceToken.
 * @returns {Promise<string>} Geräte-Token
 */
export async function exchangeCode(code, { fetch: fx = globalThis.fetch, env = process.env, timeoutMs = 20_000 } = {}) {
  const c = String(code ?? '').trim().toLowerCase();
  if (!CODE_RE.test(c)) throw new RmError('code', 'Der Einmalcode hat 8 Zeichen (Buchstaben und Ziffern).');
  let r;
  try {
    r = await fx(`${authHost(env)}/token/json/2/device/new`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
      headers: { 'content-type': 'application/json', authorization: 'Bearer', 'user-agent': 'rmapi' },
      body: JSON.stringify({ code: c, deviceDesc: DEVICE_DESC, deviceID: randomUUID() }),
    });
  } catch (e) {
    throw new RmError(e?.name === 'TimeoutError' ? 'zeit' : 'netz', 'Die reMarkable-Cloud ist gerade nicht erreichbar.');
  }
  const body = String(await r.text().catch(() => '')).trim();
  if (r.status === 400 || r.status === 401 || r.status === 403 || r.status === 404) throw new RmError('code', 'Der Einmalcode ist ungültig oder abgelaufen. Bitte einen neuen holen.');
  if (!r.ok) throw new RmError('netz', `Die reMarkable-Cloud antwortet mit Fehler ${r.status}.`);
  if (!/^[A-Za-z0-9._-]{20,8192}$/.test(body)) throw new RmError('fehler', 'Unerwartete Antwort der reMarkable-Cloud.');
  return body;
}

// ---------------------------------------------------------------- Aufruf
/** Fehlertext von rmapi → Fehlerart */
export function classify(text, { killed = false, code = null } = {}) {
  const t = String(text ?? '');
  if (code === 'ENOENT' || code === 'EACCES') return 'fehlt';
  if (killed) return 'zeit';
  if (/missing token|invalid devicetoken|401 unauthorized|please register device|can't renew token \(HTTP 40[13]\)/i.test(t)) return 'abgelaufen';
  if (/dial tcp|no such host|connection refused|i\/o timeout|TLS handshake|network is unreachable|connection reset|status 5\d\d|EOF$/im.test(t)) return 'netz';
  return 'fehler';
}

const KIND_TEXT = {
  abgelaufen: 'Die Kopplung ist abgelaufen oder wurde in der reMarkable-Cloud entfernt.',
  netz: 'Die reMarkable-Cloud ist gerade nicht erreichbar.',
  zeit: 'Die reMarkable-Cloud hat nicht rechtzeitig geantwortet.',
  fehlt: 'Das Programm für die reMarkable-Cloud fehlt auf dem Server.',
  fehler: 'Die reMarkable-Cloud hat den Auftrag abgelehnt.',
};
export const kindText = (k) => KIND_TEXT[k] ?? KIND_TEXT.fehler;

/** privaten Arbeitsordner anlegen (0700) */
export function privateDir(base = os.tmpdir()) {
  const dir = fs.mkdtempSync(path.join(base, 'wibo-rm-'));
  fs.chmodSync(dir, 0o700);
  return dir;
}

/**
 * rmapi mit einer Konfiguration aufrufen.
 * @param {{bin: string, config: string, args: string[], files?: Record<string, Buffer>, timeoutMs?: number, env?: any, tmpBase?: string}} o
 *   files: Dateien, die im Arbeitsordner liegen sollen (Name → Inhalt); in args als „@name“ ansprechen.
 * @returns {Promise<{out: string, config: string|null}>} out = Standardausgabe, config = Konfiguration nach dem Aufruf
 */
export function runRmapi({ bin, config, args, files = {}, timeoutMs = CALL_TIMEOUT_MS, env = process.env, tmpBase, dir: shared = null }) {
  return new Promise((resolve, reject) => {
    if (!bin) { reject(new RmError('fehlt', kindText('fehlt'))); return; }
    let dir = shared;
    if (!dir) { try { dir = privateDir(tmpBase); } catch { reject(new RmError('fehler', 'Kein privater Arbeitsordner möglich.')); return; } }
    // eigener Ordner: nach dem Aufruf ganz weg; gemeinsamer Ordner (withRmapiDir): nur die Dateien dieses Aufrufs
    const done = (fn) => {
      try {
        if (!shared) fs.rmSync(dir, { recursive: true, force: true });
        else for (const n of Object.keys(files)) fs.rmSync(path.join(dir, n), { force: true });
      } catch { /* bleibt liegen: nächster Start räumt auf */ }
      fn();
    };
    const conf = path.join(dir, 'rmapi.conf');
    try {
      fs.writeFileSync(conf, config, { mode: 0o600 });
      for (const [name, buf] of Object.entries(files)) {
        if (!/^[\w .äöüÄÖÜß-]{1,120}$/.test(name)) throw new Error('Dateiname');
        fs.writeFileSync(path.join(dir, name), buf, { mode: 0o600 });
      }
    } catch { done(() => reject(new RmError('fehler', 'Arbeitsordner nicht beschreibbar.'))); return; }
    const argv = ['-ni', ...args.map((a) => (typeof a === 'string' && a.startsWith('@') ? path.join(dir, a.slice(1)) : String(a)))];
    // nur das Nötigste weitergeben: kein Geheimnis des Servers (WIBOSIM_SECRET_KEY usw.) landet bei rmapi
    const childEnv = { PATH: env.PATH ?? '/usr/local/bin:/usr/bin:/bin', HOME: dir, XDG_CONFIG_HOME: dir, RMAPI_CONFIG: conf, TZ: 'UTC', LANG: 'C' };
    for (const k of ['RMAPI_HOST', 'RMAPI_AUTH', 'RMAPI_DOC', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'SSL_CERT_FILE', 'RMAPI_FAKE_LOG', 'RMAPI_FAKE_MODE']) if (env[k]) childEnv[k] = env[k];
    execFile(bin, argv, { cwd: dir, env: childEnv, timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      let after = null;
      try { after = fs.readFileSync(conf, 'utf8'); } catch { after = null; }
      if (err) {
        const all = `${stderr}\n${stdout}`;
        let kind = classify(all, { killed: !!err.killed || err.signal === 'SIGKILL', code: err.code });
        if (kind === 'fehler' && after !== null && !parseConfig(after).devicetoken) kind = 'abgelaufen';
        const e = new RmError(kind, kindText(kind));
        e.detail = scrub(String(stderr || stdout).split('\n').filter((l) => l.trim()).slice(-2).join(' · '));
        e.config = after;
        done(() => reject(e));
        return;
      }
      done(() => resolve({ out: String(stdout ?? ''), config: after }));
    });
  });
}

/**
 * Mehrere Aufrufe für einen Auftrag in EINEM privaten Ordner (0700): rmapi legt dort seinen Zwischenspeicher des
 * Dokumentbaums an (XDG_CACHE_HOME/rmapi/tree.cache) und muss ihn dann nur einmal je Auftrag aus der Cloud holen.
 * Danach wird der Ordner samt Konfiguration und Zwischenspeicher gelöscht – auch bei Fehlern.
 * @template T @param {(dir: string) => Promise<T>} fn @param {string} [tmpBase] @returns {Promise<T>}
 */
export async function withRmapiDir(fn, tmpBase) {
  let dir;
  try { dir = privateDir(tmpBase); } catch { throw new RmError('fehler', 'Kein privater Arbeitsordner möglich.'); }
  try { return await fn(dir); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* nächster Start räumt auf */ } }
}

/** beim Start: liegengebliebene Arbeitsordner (Absturz während eines Aufrufs) löschen – nur eigene (wibo-rm-*) */
export function cleanStale(base = os.tmpdir(), maxAgeMs = 3_600_000) {
  let n = 0;
  try {
    for (const d of fs.readdirSync(base)) {
      if (!/^wibo-rm-[A-Za-z0-9]{6}$/.test(d)) continue;
      const p = path.join(base, d);
      try {
        const st = fs.statSync(p);
        if (st.isDirectory() && st.uid === process.getuid?.() && Date.now() - st.mtimeMs > maxAgeMs) { fs.rmSync(p, { recursive: true, force: true }); n++; }
      } catch { /* weg */ }
    }
  } catch { /* nicht lesbar */ }
  return n;
}
