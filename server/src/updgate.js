// Team Betrieb 2: Update-Fenster, Sicherung vor dem Update, Rückmeldungen des Update-Skripts.
//
// Das Skript auf dem Pi (scripts/auto-update.sh) holt neue Images weiterhin alle 5 Minuten, fragt aber vor dem
// Einspielen hier nach, ob es jetzt neu starten darf. Es ruft die Endpunkte /api/ops/* mit „docker exec“ im Container
// auf (Absender 127.0.0.1); von außen sind sie gesperrt (optional: Kopfzeile x-ops-token = OPS_TOKEN).
//
//   POST /api/ops/update-ok  {pending: {build, image, version, urgent: [Versionen]} | null}
//        → {ok, rollback: ''|'code'|'data', healthSec, keep, reason}
//   POST /api/ops/prepare    → {backup}   konsistente Sicherung (VACUUM INTO) unmittelbar vor dem Neustart
//   POST /api/ops/report     {event: installed|rollback|restored|failed, text, version}
//
// Eingespielt wird, wenn eine der Bedingungen gilt:
//   – „sofort einspielen“ ist an (Verhalten wie früher)
//   – die Version ist dringend (Feld urgent: true im Changelog-Eintrag) und „dringende sofort“ ist an
//   – ein Admin hat „Jetzt einspielen“ gedrückt (gilt 30 Minuten)
//   – es ist Update-Fenster (Standard 03:00–05:00, Zeitzone der Börse)
//   – „auch in ruhigen Zeiten“ ist an, die Börse ist zu (kein Abend- oder Wochenendhandel) und kein Battle läuft
//     (Turnierspiele sind Battles)
// Sind Spieler online, bekommen sie vorher einen Hinweis („Kurzes Update um 03:00“); eingespielt wird erst danach.
// Ist der Server nicht erreichbar oder zu alt (Endpunkt fehlt), spielt das Skript ein (Rückfall).
import { timingSafeEqual } from 'node:crypto';
import { VERSION } from './version.js';
import { track } from './server/lifecycle.js';

const META = 'updGate';
const MIN = 60_000;
const FORCE_MS = 30 * MIN;       // „Jetzt einspielen“ gilt so lange
const NOTICE_STALE = 30 * MIN;   // ein Hinweis, auf den kein Update folgte, verfällt
/** Namensteil der Sicherungen vor einem Update (eigene Rotation in store.backup) */
export const UPD_TAG = 'vor-update';

/** „HH:MM“ → Minuten des Tages (ungültig: null) */
export function hm(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? '').trim());
  if (!m || +m[1] > 24 || +m[2] > 59) return null;
  return Math.min(1440, +m[1] * 60 + +m[2]);
}
const fmtHm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Minuten des Tages in einer Zeitzone */
export function localMinutes(now, tz) {
  try {
    const p = new Intl.DateTimeFormat('de-DE', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now));
    const v = (t) => Number(p.find((x) => x.type === t)?.value ?? 0);
    return v('hour') * 60 + v('minute');
  } catch { const d = new Date(now); return d.getHours() * 60 + d.getMinutes(); }
}

/** Liegt cur (Minuten) im Fenster [from, to)? Über Mitternacht möglich (23:00–01:00); from = to heißt: nie */
export function inWindow(cur, from, to) {
  if (from === null || to === null || from === to) return false;
  return from < to ? cur >= from && cur < to : cur >= from || cur < to;
}
/** Minuten bis zum nächsten Fensterbeginn (0 = jetzt) */
export const minutesUntil = (cur, from) => ((from - cur) % 1440 + 1440) % 1440;

/** Versionsvergleich „1.2.3“ */
export function cmpVer(a, b) {
  const pa = String(a ?? '').split('.').map(Number), pb = String(b ?? '').split('.').map(Number);
  for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
  return 0;
}
const VER_RE = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

/** Ist die wartende Version dringend? Mindestens ein dringender Eintrag ist neuer als die laufende Version. */
export function isUrgent(pending, running = VERSION.version) {
  const list = Array.isArray(pending?.urgent) ? pending.urgent : [];
  return list.some((v) => VER_RE.test(String(v)) && cmpVer(v, running) > 0);
}

/** Eingaben des Skripts säubern (es kommt nur von localhost, trotzdem nichts ungeprüft speichern) */
export function cleanPending(p) {
  if (!p || typeof p !== 'object') return null;
  const s = (v, re, n) => { const x = String(v ?? '').slice(0, n); return re.test(x) ? x : null; };
  const build = s(p.build, /^[0-9a-f]{7,40}$/i, 40);
  const image = s(p.image, /^[A-Za-z0-9:._-]{1,100}$/, 100);
  if (!build && !image) return null;
  return {
    build: build ? build.slice(0, 7) : null, image, version: s(p.version, VER_RE, 20),
    urgent: (Array.isArray(p.urgent) ? p.urgent : []).map(String).filter((v) => VER_RE.test(v)).slice(0, 50),
  };
}

export class UpdGate {
  /**
   * @param {{store: any, cfg: () => any, tz: () => string, quiet: () => boolean, online: () => number, busy?: () => string|null,
   *   broadcast?: (msg: any) => void, alert?: (msg: {title: string, text: string, kind: 'alarm'|'ok'}) => void,
   *   flush?: () => void, version?: {version: string, build: string}, now?: () => number}} o
   */
  constructor({ store, cfg, tz, quiet, online, busy = () => null, broadcast = () => {}, alert = () => {}, flush = () => {}, version = VERSION, now = () => Date.now() }) {
    Object.assign(this, { store, cfg, tz, quiet, online, busy, broadcast, alert, flush, version, now });
    this.state = this.#load();
    this.store.updKeep = this.cfg().updKeep;
    // Neu gestartet mit genau der Version, die gewartet hat: eingespielt
    const p = this.state.pending;
    if (p && ((p.build && p.build === this.version.build) || (p.version && cmpVer(this.version.version, p.version) >= 0 && !p.build))) {
      this.#note('installed', `Version ${this.version.version} läuft (Neustart).`);
      this.state.pending = null; this.state.notice = null; this.state.force = null;
      this.#save();
    }
  }

  #load() {
    let st = null;
    try { st = this.store.metaGet?.(META) ?? null; } catch { /* egal */ }
    return { pending: null, poll: null, notice: null, force: null, rollback: null, log: [], ...(st ?? {}) };
  }
  #save() { try { this.store.metaPut?.(META, this.state); } catch (e) { console.warn('[update]', e.message); } }
  #note(event, text, extra = {}) {
    this.state.log = [{ ts: this.now(), event, text: String(text).slice(0, 300), ...extra }, ...(this.state.log ?? [])].slice(0, 30);
  }

  /** Zeitpunkt (ms), ab dem eingespielt werden darf, und warum – ohne den Hinweis an die Spieler */
  plan(now = this.now()) {
    const c = this.cfg(), p = this.state.pending;
    if (!p) return { at: null, why: 'nichts' };
    if (c.updImmediate) return { at: now, why: 'sofort' };
    if (c.updUrgent && isUrgent(p, this.version.version)) return { at: now, why: 'dringend' };
    if (this.state.force && now - this.state.force.at < FORCE_MS) return { at: now, why: 'admin' };
    const from = hm(c.updFrom), to = hm(c.updTo), cur = localMinutes(now, this.tz());
    if (inWindow(cur, from, to)) return { at: now, why: 'fenster' };
    if (c.updQuiet && this.quiet()) return { at: now, why: 'ruhig' };
    if (from === null || to === null || from === to) return { at: null, why: 'kein Fenster' };
    return { at: Math.floor(now / MIN) * MIN + minutesUntil(cur, from) * MIN, why: 'warten' };
  }

  /** Hinweis an die Spieler (einmal je wartender Version); at = geplanter Zeitpunkt */
  #announce(at) {
    const p = this.state.pending;
    const t = fmtHm(localMinutes(at, this.tz()));
    const text = `Kurzes Update um ${t} Uhr – das Spiel ist etwa 1 Minute nicht erreichbar und lädt danach von selbst neu. Offene Orders bleiben erhalten.`;
    this.state.notice = { at, sentAt: this.now(), key: p?.build ?? p?.image ?? '', text };
    this.#note('notice', `Hinweis an ${this.online()} Spieler: Update um ${t} Uhr.`);
    this.broadcast({ type: 'updSoon', at, text });
    this.#save();
  }
  #dropNotice() {
    if (!this.state.notice) return;
    this.state.notice = null;
    this.broadcast({ type: 'updSoon', at: null });
  }
  /** Für neue Verbindungen (hello): laufender Hinweis oder null */
  soon() {
    const n = this.state.notice;
    if (!n || this.now() - n.sentAt > NOTICE_STALE) return null;
    return { at: n.at, text: n.text };
  }

  /** Jede Minute: rechtzeitig vor dem Fenster ankündigen, veraltete Hinweise und Anforderungen aufräumen */
  minute() {
    const now = this.now(), c = this.cfg();
    this.store.updKeep = c.updKeep;
    if (this.state.force && now - this.state.force.at >= FORCE_MS) { this.state.force = null; this.#save(); }
    if (this.state.notice && now - this.state.notice.sentAt > NOTICE_STALE) { this.#dropNotice(); this.#save(); }
    const p = this.state.pending;
    if (!p || this.state.notice || !(c.updNoticeMin > 0) || this.online() < 1) return false;
    const { at, why } = this.plan(now);
    // nur das reguläre Fenster wird vorab angekündigt; „ruhig“, „sofort“ usw. kündigt die Abfrage des Skripts an
    if (why !== 'warten' || at === null || at - now > c.updNoticeMin * MIN) return false;
    this.#announce(at);
    return true;
  }

  /** Abfrage des Skripts: darf jetzt eingespielt werden? */
  poll(body = {}) {
    const now = this.now(), c = this.cfg();
    const pending = cleanPending(body?.pending);
    const had = this.state.pending;
    const same = had && pending && (had.build ?? had.image) === (pending.build ?? pending.image);
    if (!pending) { if (had) this.#dropNotice(); this.state.pending = null; }
    else if (!same) {
      this.state.pending = { ...pending, since: now };
      this.state.notice = null;
      this.#note('pending', `Neue Version ${pending.version ?? pending.build ?? '?'} geladen${isUrgent(pending, this.version.version) ? ' (dringend)' : ''}.`);
    } else Object.assign(this.state.pending, pending);
    let rollback = '';
    if (this.state.rollback) {
      rollback = this.state.rollback.data ? 'data' : 'code';
      this.#note('rollback-req', `Zurücksetzen an das Update-Skript übergeben (${rollback === 'data' ? 'Programm und Spielstand' : 'nur Programm'}, angefordert von ${this.state.rollback.by}).`);
      this.state.rollback = null;
    }
    const res = (ok, reason) => {
      this.state.poll = { at: now, ok, reason };
      this.#save();
      return { ok, rollback, healthSec: c.updHealthSec, keep: c.updKeep, reason };
    };
    if (rollback) return res(false, 'Zurücksetzen angefordert');
    const p = this.state.pending;
    if (!p) return res(false, 'keine neue Version');
    const busy = this.busy();
    if (busy) return res(false, `Server beschäftigt: ${busy}`);
    const { at, why } = this.plan(now);
    if (at === null) return res(false, 'kein Update-Fenster eingestellt');
    if (at > now) {
      // angekündigt für früher (z. B. ruhige Zeit, dann begann ein Battle): Hinweis zurücknehmen
      if (this.state.notice && this.state.notice.at < at) this.#dropNotice();
      return res(false, `wartet auf das Update-Fenster (ab ${fmtHm(localMinutes(at, this.tz()))} Uhr)`);
    }
    // Dringend, sofort oder vom Admin angestoßen: ohne Wartezeit (der Server meldet den Neustart selbst)
    if (['sofort', 'dringend', 'admin'].includes(why)) return res(true, why);
    const key = p.build ?? p.image ?? '';
    if (c.updNoticeMin > 0 && this.online() > 0) {
      const n = this.state.notice;
      if (!n || n.key !== key) { this.#announce(now + c.updNoticeMin * MIN); return res(false, `Spieler benachrichtigt, Update in ${c.updNoticeMin} Minuten`); }
      if (now < n.at) return res(false, `angekündigt für ${fmtHm(localMinutes(n.at, this.tz()))} Uhr`);
    }
    return res(true, why);
  }

  /** Sicherung unmittelbar vor dem Neustart (konsistent über VACUUM INTO, eigene Rotation) */
  prepare() {
    this.store.updKeep = this.cfg().updKeep;
    try { this.flush(); } catch (e) { console.warn('[update] Spielstand schreiben', e.message); }
    const stamp = new Date(this.now()).toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const p = this.state.pending;
    const name = this.store.backup(`${UPD_TAG}-${stamp}${p?.version ? `-auf-${p.version}` : ''}`);
    this.state.lastBackup = { name, ts: this.now() };
    this.#note('backup', `Sicherung vor dem Update: ${name}`);
    this.#save();
    return { backup: name };
  }

  /** Rückmeldung des Skripts nach dem Einspielen bzw. Zurücksetzen */
  report(body = {}) {
    const ev = String(body?.event ?? '');
    const text = String(body?.text ?? '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 300);
    if (!['installed', 'rollback', 'restored', 'failed', 'info'].includes(ev)) throw new Error('Unbekanntes Ereignis');
    this.#note(ev, text || ev);
    if (ev === 'installed') { this.state.pending = null; this.state.notice = null; this.state.force = null; }
    if (ev === 'rollback' || ev === 'restored' || ev === 'failed') {
      this.state.force = null; this.state.notice = null;
      const title = ev === 'failed' ? 'Update fehlgeschlagen' : ev === 'restored' ? 'Update zurückgesetzt, Spielstand zurückgespielt' : 'Update zurückgesetzt';
      try { this.alert({ kind: 'alarm', title, text: text || title }); } catch (e) { console.warn('[update]', e.message); }
    }
    this.#save();
    return { ok: true };
  }

  // ---------------------------------------------------------------- Admin
  requestNow(by) {
    if (!this.state.pending) throw new Error('Es wartet keine neue Version.');
    this.state.force = { at: this.now(), by: String(by ?? '?') };
    this.#note('force', `„Jetzt einspielen“ von ${by} (beim nächsten Lauf des Update-Skripts, höchstens 5 Minuten).`);
    this.#save();
    try { this.store.audit?.(by, 'updNow', { version: this.state.pending.version }); } catch { /* egal */ }
  }
  requestRollback(by, data = false) {
    this.state.rollback = { at: this.now(), by: String(by ?? '?'), data: !!data };
    this.#note('rollback-req', `Zurücksetzen angefordert von ${by}: ${data ? 'Programm und Spielstand von vor dem Update' : 'nur Programm'}.`);
    this.#save();
    try { this.store.audit?.(by, 'updRollback', { data: !!data }); } catch { /* egal */ }
  }
  cancel(by) {
    const had = !!(this.state.force || this.state.rollback);
    this.state.force = null; this.state.rollback = null;
    if (had) this.#note('cancel', `Anforderung zurückgenommen von ${by}.`);
    this.#save();
  }

  view() {
    const c = this.cfg(), now = this.now();
    const { at, why } = this.plan(now);
    const backups = (this.store.backupList?.() ?? []).filter((b) => b.name.includes(UPD_TAG));
    return {
      running: { version: this.version.version, build: this.version.build },
      pending: this.state.pending ? { ...this.state.pending, urgentNow: isUrgent(this.state.pending, this.version.version) } : null,
      plan: { at, why }, poll: this.state.poll, notice: this.soon(), force: this.state.force, rollback: this.state.rollback,
      window: { from: c.updFrom, to: c.updTo, quiet: !!c.updQuiet, immediate: !!c.updImmediate, urgent: !!c.updUrgent, noticeMin: c.updNoticeMin, healthSec: c.updHealthSec, keep: c.updKeep },
      quietNow: !!this.quiet(), online: this.online(), backups, log: (this.state.log ?? []).slice(0, 15), tz: this.tz(),
    };
  }
}

const safeEq = (a, b) => { const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
/** Endpunkte nur aus dem Container selbst (docker exec … wget http://127.0.0.1) oder mit OPS_TOKEN */
export function opsAllowed(req, token = process.env.OPS_TOKEN) {
  const ip = String(req.socket?.remoteAddress ?? '');
  const local = /^(127\.|::1$|::ffff:127\.)/.test(ip) && !req.headers?.['x-forwarded-for'];
  const given = req.headers?.['x-ops-token'] ?? String(req.headers?.authorization ?? '').replace(/^Bearer /, '');
  const tok = token && String(token).length >= 16 && safeEq(given, String(token));
  return local || !!tok;
}

/**
 * Verdrahtung im Server (ein Aufruf aus index.js).
 * @param {{app: any, admin: any, wrap: any, gate: UpdGate}} o
 */
export function mountUpd({ app, admin, wrap, gate }) {
  const ops = (req, res, next) => (opsAllowed(req) ? next() : res.status(403).json({ error: 'Nur für das Update-Skript auf dem Server' }));
  app.post('/api/ops/update-ok', ops, wrap((req) => gate.poll(req.body ?? {})));
  app.post('/api/ops/prepare', ops, wrap(() => gate.prepare()));
  app.post('/api/ops/report', ops, wrap((req) => gate.report(req.body ?? {})));
  app.get('/api/admin/upd', admin, wrap(() => gate.view()));
  app.post('/api/admin/upd/now', admin, wrap((req) => { gate.requestNow(req.player.name); return gate.view(); }));
  app.post('/api/admin/upd/rollback', admin, wrap((req) => {
    if (String(req.body?.confirm ?? '').trim() !== 'ZURÜCK') throw new Error('Bitte zur Bestätigung „ZURÜCK“ eintippen');
    gate.requestRollback(req.player.name, req.body?.data === true);
    return gate.view();
  }));
  app.post('/api/admin/upd/cancel', admin, wrap((req) => { gate.cancel(req.player.name); return gate.view(); }));
  track(setInterval(() => { try { gate.minute(); } catch (e) { console.warn('[update]', e.message); } }, MIN)).unref();
}
