// Web Push (Team App): echte Benachrichtigungen aufs Gerät, auch wenn WiBoSim geschlossen ist.
//
// Hier: Klasse WebPush (Abos, Versand, Grenzen) und pwaStatic (/sw.js, /manifest.json mit eigenen Kopfzeilen, eingehängt
// in routes/base.js vor staticZip). Die HTTP-Routen /api/push/* und /api/admin/push stehen in routes/push.js.
//
// Wann gepusht wird: social.notify ruft notice() auf, wenn die Benachrichtigungs-Einstellungen (notifycore.js, Weg
// „push“) es erlauben – die Ruhezeit steckt schon dort drin. Hier kommen dazu: Push eingeschaltet, mindestens ein
// Gerät, der Spieler hat gerade KEINEN sichtbaren Tab offen (dann reicht der Hinweis im Spiel) und die Grenze je Stunde.
// Private Nachrichten (messages.js → dm()): eigener Weg „Private Nachrichten“ (Kategorie dm), Ruhezeit, Grenze je Stunde,
// nie von blockierten, gesperrten, stummgeschalteten oder gemeldeten Absendern; mehrere Nachrichten derselben Unterhaltung
// kurz hintereinander werden gebündelt (ein Push, danach höchstens einer je DM_BUNDLE_MS mit der Zahl der neuen).
// reMarkable-Vorschläge (Kategorie remarkable): je Abholen mit neuen Vorschlägen eine Meldung, also höchstens ein Push je
// Stapel; fester kurzer Text (rmPushText), Ziel ist die Bestätigungsliste (#vom-remarkable).
// Margin (exchange.js → margin(), social.notify mit kind margin): Pflichtmeldung, auch in der Ruhezeit und über der
// Grenze je Stunde – dafür je Stufe (Auslastung hoch, Margin Call, Depot gesperrt) höchstens ein Push je MARGIN_GAP_MS.
// Die Schlüssel (VAPID) entstehen beim ersten Start im Datenverzeichnis (vapid.json) oder kommen aus der Umgebung.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { encrypt, vapidHeader, signingKey, newKeyPair, publicOf, b64u, unb64u } from './webpushcrypto.js';
import { routeFor, prefsOf } from './notifyprefs.js';

export const MAX_DEVICES = 5;
const TTL_SEC = 24 * 3600;
const FAIL_DROP = 10;                       // so viele Fehlschläge in Folge (ohne 404/410) → Abo entfernen
export const DM_BUNDLE_MS = 2 * 60_000;     // private Nachrichten: höchstens ein Push je Unterhaltung in diesem Abstand
export const MARGIN_GAP_MS = 30 * 60_000;   // Margin: höchstens ein Push je Stufe in diesem Abstand
/** Push-Dienste der Browser-Hersteller (Apple, Google, Mozilla, Microsoft) – andere Ziele lehnt der Server ab */
const PUSH_HOSTS = ['push.apple.com', 'fcm.googleapis.com', 'android.googleapis.com', 'push.services.mozilla.com', 'notify.windows.com'];
/** Meldungsart → Bereich im Spiel (Deep-Link) */
const KIND_VIEW = {
  order: 'depot', margin: 'depot', deriv: 'depot', regulator: 'depot',
  battle: 'battles', tournament: 'battles', clan: 'clans', fund: 'clans', politics: 'parlament',
  achievement: 'fortschritt', level: 'fortschritt', quest: 'fortschritt', unlock: 'fortschritt', analysis: 'fortschritt',
  paper: 'news', interview: 'news', social: 'community', coach: 'heute', season: 'fortschritt',
};
/** Meldungen, deren Text nicht auf den Sperrbildschirm gehört – dort steht nur die Überschrift */
const SHORT_ONLY = new Set(['admin', 'regulator']);

const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const symOk = (s) => typeof s === 'string' && /^[A-Z0-9.-]{1,16}$/.test(s);
const subId = (endpoint) => crypto.createHash('sha256').update(endpoint).digest('base64url').slice(0, 12);

/** Deep-Link zu einer Meldung: Wert → Firmenporträt, sonst der passende Bereich, im Zweifel der Posteingang */
export function pushUrl(item) {
  const a = item?.action ?? {};
  if (a.rmBack === true) return '/#vom-remarkable';   // reMarkable: Bestätigungsliste öffnen (pwacore.js navTarget)
  if (['alert', 'corporate', 'agm', 'ipo'].includes(item?.kind) && symOk(a.symbol)) return `/#firma/${a.symbol}`;
  if (typeof a.tab === 'string' && /^[a-z]{2,20}$/.test(a.tab)) return `/#${a.tab}`;
  if (a.view === 'gruender' && typeof a.area === 'string' && /^[a-z]{3,12}(\/[a-z]{3,12})?$/.test(a.area)) return `/#gruender/${a.area}`;   // Meine Firma: Bereich
  const v = KIND_VIEW[item?.kind];
  return v ? `/#${v}` : '/#post';
}

/** reMarkable (remarkable/hinweis.js): Text des Pushs zu einem Stapel neuer Vorschläge */
export const rmPushText = (n) => `${n} ${n === 1 ? 'Vorschlag' : 'Vorschläge'} vom reMarkable ${n === 1 ? 'wartet' : 'warten'} auf deine Bestätigung.`;

/** Inhalt eines Pushs: kurze Überschrift, kurzer Text, Ziel – keine E-Mail-Adressen, Token oder Privatnachrichten */
export function pushPayload(item, { unread = null } = {}) {
  const kind = String(item?.kind ?? 'info').replace(/[^a-z]/g, '').slice(0, 20) || 'info';
  const rmN = kind === 'remarkable' ? Number(item?.action?.n) : NaN;   // reMarkable: kurzer fester Text je Stapel
  return {
    t: clip(item?.title, 80) || 'WiBoSim',
    b: SHORT_ONLY.has(kind) ? 'Details im Posteingang.' : Number.isInteger(rmN) && rmN > 0 ? rmPushText(rmN) : clip(item?.text, 160),
    u: pushUrl(item),
    tag: `wibo-${kind}`,
    n: Number.isInteger(unread) ? unread : null,
    ts: Number(item?.ts) || Date.now(),
  };
}

/** Deep-Link in eine Unterhaltung (Posteingang → Nachrichten) */
export const dmUrl = (name) => `/#post/nachrichten/${encodeURIComponent(String(name ?? '').slice(0, 40))}`;

/** Inhalt eines Pushs zu privaten Nachrichten: Absender, auf Wunsch der Textanfang; n = Zahl der gebündelten */
export function dmPayload(from, text, { n = 1, preview = true, unread = null, ts = Date.now(), tagKey = 'x' } = {}) {
  const name = clip(from, 40) || 'Ein Spieler';
  return {
    t: n > 1 ? `${n} neue Nachrichten von ${name}` : `Neue Nachricht von ${name}`,
    b: preview ? clip(text, 160) : 'Zum Lesen tippen.',
    u: dmUrl(from),
    tag: `wibo-dm-${tagKey}`,
    n: Number.isInteger(unread) ? unread : null,
    ts,
  };
}

/** Margin-Stufe einer Meldung (für die Entprellung) */
export function marginLevel(item) {
  const t = String(item?.title ?? '');
  if (/Margin Call/i.test(t)) return 'call';
  if (/entsperrt/i.test(t)) return 'unlocked';
  if (/gesperrt/i.test(t)) return 'locked';
  if (/Auslastung/i.test(t)) return 'warn';
  return 'other';
}

/** Absatz für den Datenschutzhinweis (privacy.js) */
export function pushPolicyLi(g) {
  if (g?.pushEnabled === false) return '';
  return '<li><b>Push-Benachrichtigungen</b> – nur, wenn du sie auf einem Gerät einschaltest: Gespeichert werden je Gerät die vom Browser vergebene Zustelladresse '
    + 'und deren Schlüssel, eine grobe Gerätebezeichnung (z. B. „iPhone · Safari“) und wann zuletzt zugestellt wurde. Zugestellt wird über den Push-Dienst des '
    + 'Geräte- bzw. Browserherstellers (z. B. Apple, Google, Mozilla, Microsoft); der Inhalt (kurze Überschrift und Text der Spielmeldung, bei privaten '
    + 'Nachrichten nur der Absender, auf Wunsch auch der Textanfang, keine E-Mail-Adresse) ist Ende-zu-Ende verschlüsselt, der Dienst sieht nur '
    + 'Zeitpunkt und Größe. Abschalten jederzeit unter Einstellungen → '
    + 'Benachrichtigungen; ungültige Abos entfernt der Server selbst, beim Löschen des Kontos verschwinden alle. Die Abos stehen im Datenexport.</li>';
}

/** Ist dieses Ziel ein erlaubter Push-Dienst? extra: zusätzliche host:port (nur Tests/Prüf-Dienst, dann auch http) */
export function endpointOk(endpoint, extra = []) {
  let u;
  try { u = new URL(endpoint); } catch { return false; }
  if (String(endpoint).length > 1024 || u.username || u.password) return false;
  if (extra.includes(u.host)) return u.protocol === 'https:' || u.protocol === 'http:';
  if (u.protocol !== 'https:' || (u.port && u.port !== '443')) return false;
  const h = u.hostname.toLowerCase();
  return PUSH_HOSTS.some((s) => h === s || h.endsWith(`.${s}`));
}

/** Push-Dienst eines Endpunkts (Eintrag der Allowlist bzw. Prüf-Host) – null, wenn nicht erlaubt */
export function serviceOf(endpoint, extra = []) {
  if (!endpointOk(endpoint, extra)) return null;
  const u = new URL(endpoint);
  if (extra.includes(u.host)) return u.host;
  const h = u.hostname.toLowerCase();
  return PUSH_HOSTS.find((s) => h === s || h.endsWith(`.${s}`)) ?? null;
}

/** neues Erneuerungs-Geheimnis für ein Abo (geht einmal an das Gerät, am Server nur als Hash) */
export const newRenewSecret = () => crypto.randomBytes(24).toString('base64url');
/** Erneuerungs-Geheimnis: nur als Hash am Abo gespeichert */
const secretHash = (s) => crypto.createHash('sha256').update(`wibo-push-renew|${s}`).digest('base64url');

/** Gerätebezeichnung aus dem User-Agent (nur grob, für die Liste „Deine Geräte“) */
export function deviceLabel(ua) {
  const s = String(ua ?? '');
  const os = /iPhone/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? 'Android' : /Macintosh/.test(s) ? 'Mac' : /Windows/.test(s) ? 'Windows' : /Linux/.test(s) ? 'Linux' : 'Gerät';
  const br = /Edg\//.test(s) ? 'Edge' : /Firefox\//.test(s) ? 'Firefox' : /(Chrome|CriOS)\//.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : '';
  return br ? `${os} · ${br}` : os;
}

/**
 * VAPID-Schlüssel: Umgebung (VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY, base64url) hat Vorrang, sonst DATA_DIR/vapid.json,
 * sonst neu erzeugen und dort speichern (nur für den Server-Benutzer lesbar). Nie im Repository.
 */
export function loadVapid(dataDir, env = process.env) {
  if (env.VAPID_PRIVATE_KEY) {
    const priv = unb64u(env.VAPID_PRIVATE_KEY);
    const pub = publicOf(priv);
    if (env.VAPID_PUBLIC_KEY && b64u(unb64u(env.VAPID_PUBLIC_KEY)) !== b64u(pub)) throw new Error('VAPID_PUBLIC_KEY passt nicht zu VAPID_PRIVATE_KEY');
    return { publicKey: pub, privateKey: priv, source: 'Umgebung' };
  }
  const file = path.join(dataDir, 'vapid.json');
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    const priv = unb64u(j.privateKey);
    const pub = publicOf(priv);
    if (j.publicKey && j.publicKey !== b64u(pub)) throw new Error('vapid.json: Schlüssel passen nicht zusammen');
    return { publicKey: pub, privateKey: priv, source: 'Datenverzeichnis', created: j.created ?? null };
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const k = newKeyPair();
  fs.mkdirSync(dataDir, { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ publicKey: b64u(k.publicKey), privateKey: b64u(k.privateKey), created: new Date().toISOString(),
    hinweis: 'VAPID-Schlüssel für Web Push. Mit sichern; geht er verloren, müssen alle Spieler Push neu einschalten.' }, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
  return { ...k, source: 'Datenverzeichnis (neu erzeugt)', created: new Date().toISOString() };
}

export class WebPush {
  /**
   * @param {{game: any, cfg: () => any, dataDir: string, visible?: (pid: string) => boolean, fetch?: typeof fetch,
   *   now?: () => number, env?: Record<string, string|undefined>, baseUrl?: () => string, dmBundleMs?: number,
   *   timer?: (fn: () => void, ms: number) => any}} o  timer: Zeitgeber der Bündelung (Tests übergeben einen eigenen)
   */
  constructor({ game, cfg, dataDir, visible = () => false, fetch: fx = globalThis.fetch, now = () => Date.now(), env = process.env, baseUrl = () => '', dmBundleMs = DM_BUNDLE_MS, timer = setTimeout }) {
    this.g = game;
    this.cfg = cfg;
    this.visible = visible;
    this.fetch = fx;
    this.now = now;
    this.env = env;
    this.baseUrl = baseUrl;
    this.vapid = loadVapid(dataDir, env);
    this.key = signingKey(this.vapid.publicKey, this.vapid.privateKey);
    this.publicKey = b64u(this.vapid.publicKey);
    this.extraHosts = String(env.PUSH_EXTRA_HOSTS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    this.hits = new Map();       // pid → Zeitpunkte der Pushes der letzten Stunde
    this.tests = new Map();      // pid → Zeitpunkte der Test-Pushes (höchstens 5 je 10 Minuten)
    this.dmBundleMs = dmBundleMs;
    this.timer = timer;
    this.dmConv = new Map();     // Empfänger|Absender → {last, n, text, timer} (Bündelung privater Nachrichten)
    this.marginAt = new Map();   // pid|Stufe → Zeitpunkt des letzten Margin-Pushs
    this.origin = '';            // zuletzt gesehene https-Herkunft (Ersatz für den VAPID-Kontakt)
    this.stats = { sent: 0, failed: 0, removed: 0, skippedVisible: 0, skippedRate: 0, bundled: 0, skippedMargin: 0, lastOkAt: null, lastError: null, since: now() };
  }

  /** eingeschaltet? Test-Instanz (WIBOSIM_TEST=1, Kopie der Live-Daten samt Abos): nie pushen */
  enabled() { return this.cfg().pushEnabled !== false && this.env.WIBOSIM_TEST !== '1'; }

  /** Kontakt für die Push-Dienste (VAPID „sub“): Einstellung → Umgebung → öffentliche Adresse des Servers */
  subject() {
    const c = String(this.cfg().pushSubject ?? '').trim() || String(this.env.VAPID_SUBJECT ?? '').trim();
    if (/^(mailto:|https:\/\/)\S+$/.test(c)) return c;
    const base = String(this.baseUrl() ?? '').trim().replace(/\/+$/, '');
    if (/^https:\/\/\S+$/.test(base)) return base;
    return this.origin || 'https://localhost';
  }

  subsOf(p) { return Array.isArray(p?.pushSubs) ? p.pushSubs : []; }

  /** Geräteliste für den Spieler (ohne Schlüssel) */
  devices(p) {
    return this.subsOf(p).map((s) => ({ id: s.id, label: s.label, created: s.created, lastOk: s.lastOk ?? null, fails: s.fails ?? 0 }));
  }

  /**
   * Abo speichern (gleiches Gerät: ersetzen; Gerät eines anderen Kontos: dort entfernen). Liefert die Kennung.
   * renew: Erneuerungs-Geheimnis für dieses Abo (newRenewSecret(); am Abo nur der Hash, das Gerät bewahrt es auf).
   */
  subscribe(p, sub, { label = '', origin = '', renew = null } = {}) {
    if (!this.enabled()) throw new Error('Push ist auf diesem Server abgeschaltet');
    const endpoint = String(sub?.endpoint ?? '');
    if (!endpointOk(endpoint, this.extraHosts)) throw new Error('Unbekannter Push-Dienst – Abo abgelehnt');
    const p256dh = unb64u(sub?.keys?.p256dh), auth = unb64u(sub?.keys?.auth);
    if (p256dh.length !== 65 || p256dh[0] !== 4 || auth.length !== 16) throw new Error('Ungültige Schlüssel im Abo');
    try { const e = crypto.createECDH('prime256v1'); e.generateKeys(); e.computeSecret(p256dh); } catch { throw new Error('Ungültige Schlüssel im Abo'); }   // Punkt auf der Kurve?
    if (/^https:\/\/[^/\s]+$/.test(origin)) this.origin = origin;
    for (const q of this.g.players.values()) {
      if (q === p || !q.pushSubs?.length) continue;
      const n = q.pushSubs.length;
      q.pushSubs = q.pushSubs.filter((s) => s.endpoint !== endpoint);
      if (q.pushSubs.length !== n) this.g.markDirty(q);
    }
    const id = subId(endpoint);
    const list = this.subsOf(p).filter((s) => s.endpoint !== endpoint);
    list.unshift({ id, endpoint, p256dh: b64u(p256dh), auth: b64u(auth), label: clip(label, 40) || 'Gerät', created: this.now(), lastOk: null, fails: 0,
      ...(typeof renew === 'string' && renew.length >= 20 ? { rh: secretHash(renew) } : {}) });
    p.pushSubs = list.slice(0, MAX_DEVICES);
    this.g.markDirty(p);
    return id;
  }

  /** Abo entfernen (per Endpunkt oder Kennung) */
  unsubscribe(p, { endpoint, id } = {}) {
    const before = this.subsOf(p).length;
    p.pushSubs = this.subsOf(p).filter((s) => !(endpoint && s.endpoint === endpoint) && !(id && s.id === id));
    if (p.pushSubs.length !== before) this.g.markDirty(p);
    return before - p.pushSubs.length;
  }

  /**
   * Der Browser hat das Abo erneuert (pushsubscriptionchange, ohne Anmeldung): altes Abo finden, neues an seine Stelle.
   * Nur mit dem Erneuerungs-Geheimnis des alten Abos und nur beim selben Push-Dienst – sonst könnte jeder, der eine
   * Zustelladresse kennt, das Abo auf einen eigenen Endpunkt umhängen. Liefert {id, renew} (neues Geheimnis).
   */
  renew(oldEndpoint, sub, secret) {
    const NO = 'Erneuerung abgelehnt';
    if (!this.enabled() || typeof secret !== 'string' || secret.length < 20 || secret.length > 200) throw new Error(NO);
    const oldSvc = serviceOf(oldEndpoint, this.extraHosts), newSvc = serviceOf(String(sub?.endpoint ?? ''), this.extraHosts);
    if (!oldSvc || !newSvc || oldSvc !== newSvc) throw new Error(NO);
    const given = Buffer.from(secretHash(secret));
    for (const p of this.g.players.values()) {
      const old = this.subsOf(p).find((s) => s.endpoint === oldEndpoint);
      if (!old) continue;
      const want = Buffer.from(String(old.rh ?? ''));
      if (want.length !== given.length || !crypto.timingSafeEqual(want, given)) throw new Error(NO);
      const keep = p.pushSubs;
      this.unsubscribe(p, { endpoint: oldEndpoint });
      const renew = newRenewSecret();
      try { return { id: this.subscribe(p, sub, { label: old.label, renew }), renew }; } catch (e) { p.pushSubs = keep; throw e; }
    }
    throw new Error(NO);
  }

  /** Grenze je Stunde: true = darf senden (und zählt mit) */
  #take(map, pid, max, windowMs) {
    const t = this.now();
    const h = (map.get(pid) ?? []).filter((x) => t - x < windowMs);
    if (h.length >= max) { map.set(pid, h); return false; }
    h.push(t);
    map.set(pid, h);
    return true;
  }

  /**
   * Eine Meldung, die laut Benachrichtigungs-Einstellungen per Push kommen darf (Aufruf aus social.notify).
   * @returns {false|Promise<{sent:number, failed:number}>} false = nicht gesendet (Grund in stats)
   */
  notice(p, item, ch = null) {
    if (!p || p.rival || p.banned || !this.enabled() || !this.subsOf(p).length) return false;
    if (this.visible(p.id)) { this.stats.skippedVisible++; return false; }
    const unread = this.#unread(p, ch?.inbox ? 1 : 0);   // Meldung kommt gleich in den Posteingang
    if (item?.kind === 'margin') return this.#margin(p, marginLevel(item), pushPayload(item, { unread }));
    if (!this.#rateOk(p)) return false;
    return this.send(p, pushPayload(item, { unread }));
  }

  /** Grenze je Stunde (Einstellung pushPerHour) */
  #rateOk(p) {
    const max = Number(this.cfg().pushPerHour ?? 12);
    if (!(max > 0) || !this.#take(this.hits, p.id, max, 3_600_000)) { this.stats.skippedRate++; return false; }
    return true;
  }

  /** ungelesene Meldungen und Unterhaltungen (Zahl am App-Symbol) */
  #unread(p, extra = 0) {
    try { return (this.g.social?.unread(p) ?? 0) + (this.g.msgs?.unread(p) ?? 0) + extra; } catch { return null; }
  }

  /** Margin: Pflichtmeldung (Ruhezeit und Grenze je Stunde gelten nicht), aber je Stufe höchstens alle MARGIN_GAP_MS */
  #margin(p, level, payload) {
    const k = `${p.id}|${level}`, t = this.now();
    if (t - (this.marginAt.get(k) ?? -Infinity) < MARGIN_GAP_MS) { this.stats.skippedMargin++; return false; }
    this.marginAt.set(k, t);
    if (this.marginAt.size > 5000) for (const [x, at] of this.marginAt) if (t - at >= MARGIN_GAP_MS) this.marginAt.delete(x);
    return this.send(p, { ...payload, u: '/#depot', tag: `wibo-margin-${level}` }, { urgency: 'high' });
  }

  /**
   * Margin-Auslastung hoch (exchange.js; im Spiel nur ein Live-Hinweis, keine Posteingangsmeldung): Push ins Depot.
   * @param {object} p Inhaber des Depots @param {number} usage Auslastung (0.8 = 80 %) @param {{battle?: boolean}} [o]
   */
  margin(p, usage, { battle = false } = {}) {
    if (!p || p.rival || p.banned || !this.enabled() || !this.subsOf(p).length) return false;
    if (this.visible(p.id)) { this.stats.skippedVisible++; return false; }
    const pct = Math.round(Math.min(Math.max(Number(usage) || 0, 0), 9.99) * 100);
    return this.#margin(p, 'warn', {
      t: `Margin-Auslastung ${pct} %${battle ? ' (Battle-Depot)' : ''}`,
      b: 'Ab 100 % werden Short-Positionen zwangsweise eingedeckt. Im Depot Short-Positionen verkleinern oder Geld nachschießen.',
      u: '/#depot', tag: 'wibo-margin-warn', n: this.#unread(p), ts: this.now(),
    });
  }

  /** Darf `from` den Spieler `to` gerade per Push erreichen? (blockiert, gesperrt, stumm, gemeldet, Weg aus, Ruhezeit) */
  #dmAllowed(to, from) {
    if (!to || !from || to.rival || to.banned || from.banned) return false;
    if (to.blocks?.includes(from.id) || from.blocks?.includes(to.id)) return false;
    if (from.mutedUntil && from.mutedUntil > Date.now()) return false;
    try { if (this.g.store?.dmReports?.(true, 500)?.some((r) => r.reporter === to.id && r.sender === from.id)) return false; } catch { /* egal */ }
    try { return !!routeFor(this.g, to, { cat: 'dm' }).push; } catch { return false; }
  }

  /**
   * Neue private Nachricht (Aufruf aus messages.send). Erste Nachricht: sofort ein Push. Weitere derselben Unterhaltung
   * innerhalb von dmBundleMs werden gesammelt und danach als EIN Push („3 neue Nachrichten von …“) zugestellt.
   * @returns {false|'bundled'|Promise<{sent:number, failed:number}>} false = nicht gesendet
   */
  dm(to, from, msg) {
    if (!to || to.rival || !this.enabled() || !this.subsOf(to).length) return false;
    if (!this.#dmAllowed(to, from)) return false;
    const k = `${to.id}|${from.id}`, t = this.now();
    const st = this.dmConv.get(k) ?? { last: -Infinity, n: 0, text: '', timer: null };
    this.dmConv.set(k, st);
    st.text = String(msg?.text ?? '');
    if (t - st.last < this.dmBundleMs) {
      st.n++;
      this.stats.bundled++;
      if (!st.timer) {
        st.timer = this.timer(() => { st.timer = null; const r = this.#dmFlush(k, to.id, from.id); if (r?.catch) r.catch(() => {}); }, Math.max(0, st.last + this.dmBundleMs - t));
        st.timer.unref?.();
      }
      return 'bundled';
    }
    st.n = 1;
    return this.#dmFlush(k, to.id, from.id);
  }

  #dmFlush(k, toId, fromId) {
    const st = this.dmConv.get(k);
    if (!st?.n) return false;
    const n = st.n;
    st.n = 0;
    const to = this.g.players.get(toId), from = this.g.players.get(fromId);
    if (!to || !this.subsOf(to).length || !this.#dmAllowed(to, from)) return false;   // inzwischen blockiert, Weg aus …
    if (this.visible(to.id)) { this.stats.skippedVisible++; return false; }            // inzwischen offen: dort sichtbar
    if (!this.#rateOk(to)) return false;
    st.last = this.now();
    if (this.dmConv.size > 5000) for (const [x, v] of this.dmConv) if (!v.timer && st.last - v.last >= this.dmBundleMs) this.dmConv.delete(x);
    const preview = prefsOf(to).scope?.dm !== 'sender';
    const tagKey = crypto.createHash('sha256').update(k).digest('base64url').slice(0, 10);
    return this.send(to, dmPayload(from.name, st.text, { n, preview, unread: this.#unread(to), ts: st.last, tagKey }));
  }

  /** Test-Push (eigene Geräte, auch bei offenem Tab; höchstens 5 je 10 Minuten) */
  test(p, { id = null } = {}) {
    if (!this.enabled()) throw new Error('Push ist auf diesem Server abgeschaltet');
    if (!this.subsOf(p).length) throw new Error('Auf keinem Gerät ist Push eingeschaltet');
    if (!this.#take(this.tests, p.id, 5, 600_000)) throw new Error('Bitte einen Moment warten, bevor du noch einen Test schickst');
    return this.send(p, { t: 'WiBoSim: Test', b: 'So sehen Push-Benachrichtigungen auf diesem Gerät aus.', u: '/#post', tag: 'wibo-test', n: null, ts: this.now() }, { id });
  }

  /** An alle (bzw. ein) Gerät(e) eines Spielers senden. 404/410 → Abo entfernen. */
  async send(p, payload, { id = null, urgency = 'normal' } = {}) {
    const body = Buffer.from(JSON.stringify(payload));
    const subs = this.subsOf(p).filter((s) => !id || s.id === id);
    let sent = 0, failed = 0;
    await Promise.all(subs.map(async (s) => {
      const r = await this.post(s, body, urgency);
      if (r.ok) { sent++; s.lastOk = this.now(); s.fails = 0; this.stats.sent++; this.stats.lastOkAt = this.now(); return; }
      failed++;
      this.stats.failed++;
      this.stats.lastError = { at: this.now(), status: r.status, host: (() => { try { return new URL(s.endpoint).hostname; } catch { return '?'; } })(), text: r.error ?? null };
      s.fails = (s.fails ?? 0) + 1;
      if (r.status === 404 || r.status === 410 || s.fails >= FAIL_DROP) { this.unsubscribe(p, { endpoint: s.endpoint }); this.stats.removed++; }
    }));
    this.g.markDirty(p);
    return { sent, failed };
  }

  /** Ein verschlüsselter Push an einen Push-Dienst */
  async post(s, body, urgency = 'normal') {
    try {
      const res = await this.fetch(s.endpoint, {
        method: 'POST',
        headers: {
          TTL: String(TTL_SEC), Urgency: urgency === 'high' ? 'high' : 'normal', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
          Authorization: vapidHeader({ endpoint: s.endpoint, subject: this.subject(), publicKey: this.vapid.publicKey, key: this.key, now: this.now() }),
        },
        body: encrypt(body, s),
        redirect: 'error',                 // keinen Weiterleitungen folgen (Ziel steht auf der Allowlist, nicht dessen Weiterleitung)
        signal: AbortSignal.timeout(10_000),
      });
      return { ok: res.status >= 200 && res.status < 300, status: res.status };
    } catch (e) {
      return { ok: false, status: 0, error: clip(e?.message, 120) };
    }
  }

  /** Zahlen für den Admin-Bereich */
  view() {
    let subs = 0, players = 0;
    for (const p of this.g.players.values()) { const n = this.subsOf(p).length; subs += n; if (n) players++; }
    return {
      enabled: this.enabled(), subs, players, perHour: Number(this.cfg().pushPerHour ?? 12), subject: this.subject(),
      keySource: this.vapid.source, publicKey: this.publicKey, ...this.stats,
    };
  }
}

// ------------------------------------------------------------ Auslieferung von Service Worker und Manifest
/**
 * Middleware VOR staticZip/express.static: /sw.js mit Service-Worker-Allowed und no-cache (nie veraltet), /manifest.json
 * als application/manifest+json. Klein, ungepackt, mit ETag.
 */
export function pwaStatic(root) {
  const FILES = { '/sw.js': ['sw.js', 'text/javascript; charset=utf-8', { 'Service-Worker-Allowed': '/' }], '/manifest.json': ['manifest.json', 'application/manifest+json; charset=utf-8', {}] };
  const cache = new Map();
  return (req, res, next) => {
    const f = FILES[req.path];
    if (!f || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
    let st;
    const file = path.join(root, f[0]);
    try { st = fs.statSync(file); } catch { return next(); }
    const key = `${st.size}-${Math.floor(st.mtimeMs)}`;
    let e = cache.get(req.path);
    if (!e || e.key !== key) { e = { key, body: fs.readFileSync(file), etag: `"${crypto.createHash('sha1').update(key + f[0]).digest('hex').slice(0, 16)}"` }; cache.set(req.path, e); }
    res.set({ 'Content-Type': f[1], 'Cache-Control': 'no-cache', ETag: e.etag, ...f[2] });
    if (req.headers['if-none-match'] === e.etag) return res.status(304).end();
    res.set('Content-Length', String(e.body.length));
    return req.method === 'HEAD' ? res.end() : res.end(e.body);
  };
}
