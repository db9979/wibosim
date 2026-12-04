// Fehlerberichte („Käfer“): Spieler melden Fehler mit Beschreibung, Screenshot und Protokollen.
// Der Bericht wird im Datenordner abgelegt (Admin-Menü „Fehlerberichte“) und per E-Mail an den Admin geschickt
// (Adresse aus SMTP-Einstellung „Fehlerberichte an“, sonst an alle Admins mit hinterlegter Adresse).
import fs from 'node:fs';
import path from 'node:path';
import { uid } from './util.js';
import { settings } from './settings.js';

const KINDS = { bug: 'Fehler', ui: 'Darstellung', balance: 'Balancing/Spielregel', idea: 'Idee' };
const MAX_REPORTS = 200;
const MAX_SHOT = 3_000_000;          // Base64-Länge des Screenshots (~2,2 MB)
const PER_HOUR = 3;

// ---------------------------------------------------------------- Server-Protokoll (Ringpuffer)
const serverLog = [];
let hooked = false;
/** console.warn/console.error mitschneiden (letzte 200 Zeilen, E-Mail-Adressen geschwärzt) */
export function hookServerLog() {
  if (hooked) return;
  hooked = true;
  for (const level of ['warn', 'error']) {
    const orig = console[level].bind(console);
    console[level] = (...args) => {
      try {
        const line = args.map((a) => (a instanceof Error ? `${a.message}\n${a.stack ?? ''}` : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
        serverLog.push({ ts: Date.now(), level, text: redact(line).slice(0, 2000) });
        if (serverLog.length > 200) serverLog.shift();
      } catch { /* egal */ }
      orig(...args);
    };
  }
}
export const recentServerLog = (sinceMs = 30 * 60_000) => serverLog.filter((l) => l.ts >= Date.now() - sinceMs).slice(-60);

/** Geheimnisse und Adressen aus Texten entfernen */
export function redact(s) {
  return String(s ?? '')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[E-Mail]')
    .replace(/(bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[Token]')
    .replace(/("?(?:password|passwort|pw|token|pass|secret|apikey|api_key|authorization)"?\s*[:=]\s*)("[^"]*"|[^\s,}]+)/gi, '$1[entfernt]');
}

const clip = (v, n) => redact(String(v ?? '')).slice(0, n);

export class BugReports {
  constructor({ dir, sendMail, mailEnabled, admins, version }) {
    this.dir = path.join(dir, 'bugreports');
    fs.mkdirSync(this.dir, { recursive: true });
    this.sendMail = sendMail;
    this.mailEnabled = mailEnabled;
    this.admins = admins;           // () => [E-Mail-Adressen]
    this.version = version;         // () => Versionstext
    this.hits = new Map();          // Schlüssel → Zeitstempel (Ratenbegrenzung)
  }

  #limit(key) {
    const now = Date.now();
    const h = (this.hits.get(key) ?? []).filter((t) => now - t < 3_600_000);
    if (h.length >= PER_HOUR) throw new Error('Du hast in der letzten Stunde schon mehrere Berichte geschickt – danke! Bitte später erneut versuchen.');
    h.push(now);
    this.hits.set(key, h);
    // alte Einträge abräumen, damit die Tabelle (ein Eintrag je Adresse) nicht unbegrenzt wächst
    if (this.hits.size > 500) for (const [k, v] of this.hits) if (!v.some((t) => now - t < 3_600_000)) this.hits.delete(k);
  }

  /** Bericht annehmen, ablegen und per E-Mail verschicken */
  async submit(player, ip, body = {}) {
    const text = clip(body.text, 4000).trim();
    if (text.length < 10) throw new Error('Bitte beschreibe kurz, was passiert ist (mindestens 10 Zeichen).');
    this.#limit(player?.id ?? `ip:${ip}`);
    const kind = Object.hasOwn(KINDS, body.kind) ? body.kind : 'bug';
    let shot = null;
    if (typeof body.screenshot === 'string' && body.screenshot.startsWith('data:image/')) {
      const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.screenshot);
      if (m && m[2].length <= MAX_SHOT) shot = { ext: m[1] === 'jpeg' ? 'jpg' : m[1], data: Buffer.from(m[2], 'base64') };
    }
    const arr = (a, n, map) => (Array.isArray(a) ? a.slice(-n).map(map) : []);
    const r = {
      id: `${new Date().toISOString().slice(0, 10)}-${uid(4)}`, ts: Date.now(), kind,
      text, expected: clip(body.expected, 2000).trim(),
      player: player ? { id: player.id, name: player.name } : null,
      version: this.version(),
      context: Object.fromEntries(Object.entries(body.context && typeof body.context === 'object' ? body.context : {}).slice(0, 30).map(([k, v]) => [clip(k, 40), clip(typeof v === 'object' ? JSON.stringify(v) : v, 300)])),
      errors: arr(body.errors, 40, (e) => ({ ts: Number(e?.ts) || null, msg: clip(e?.msg, 1500), src: clip(e?.src, 300) })),
      actions: arr(body.actions, 40, (e) => ({ ts: Number(e?.ts) || null, what: clip(e?.what, 300), ok: e?.ok !== false, err: clip(e?.err, 300) })),
      server: recentServerLog(),
      screenshot: shot ? `screenshot.${shot.ext}` : null,
      mailed: false,
    };
    const base = path.join(this.dir, r.id);
    fs.mkdirSync(base, { recursive: true });
    if (shot) fs.writeFileSync(path.join(base, r.screenshot), shot.data);
    fs.writeFileSync(path.join(base, 'report.json'), JSON.stringify(r, null, 2));
    this.#prune();
    r.mailed = await this.#mail(r, shot);
    fs.writeFileSync(path.join(base, 'report.json'), JSON.stringify(r, null, 2));
    return { id: r.id, mailed: r.mailed };
  }

  #text(r) {
    const t = (ts) => (ts ? new Date(ts).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }) : '–');
    const lines = [
      `Neuer Fehlerbericht ${r.id} (${KINDS[r.kind]})`,
      `Von: ${r.player ? `${r.player.name} (${r.player.id})` : 'nicht angemeldet'} · ${t(r.ts)} · ${r.version}`,
      '', 'WAS IST PASSIERT?', r.text,
      ...(r.expected ? ['', 'WAS WURDE ERWARTET?', r.expected] : []),
      '', 'SPIELSTAND / TECHNIK', ...Object.entries(r.context).map(([k, v]) => `  ${k}: ${v}`),
      '', `FEHLERMELDUNGEN IM BROWSER (${r.errors.length})`, ...(r.errors.length ? r.errors.map((e) => `  [${t(e.ts)}] ${e.msg}${e.src ? `  (${e.src})` : ''}`) : ['  keine']),
      '', `LETZTE AKTIONEN (${r.actions.length})`, ...(r.actions.length ? r.actions.map((a) => `  [${t(a.ts)}] ${a.ok ? '✓' : '✗'} ${a.what}${a.err ? ` → ${a.err}` : ''}`) : ['  keine']),
      '', `SERVER-PROTOKOLL, LETZTE 30 MIN. (${r.server.length})`, ...(r.server.length ? r.server.map((l) => `  [${t(l.ts)}] ${l.level}: ${l.text}`) : ['  keine Warnungen/Fehler']),
      '', r.screenshot ? 'Screenshot im Anhang.' : 'Kein Screenshot.',
      `Abgelegt auf dem Server unter data/bugreports/${r.id}/ und im Admin-Menü unter „Fehlerberichte“.`,
    ];
    return lines.join('\n');
  }

  async #mail(r, shot) {
    if (!this.mailEnabled()) return false;
    const to = this.admins();
    if (!to.length) return false;
    const attachments = [{ filename: `fehlerbericht-${r.id}.json`, content: JSON.stringify(r, null, 2), contentType: 'application/json' }];
    if (shot) attachments.push({ filename: `screenshot-${r.id}.${shot.ext}`, content: shot.data });
    const subject = `Fehlerbericht ${KINDS[r.kind]}: ${r.text.split('\n')[0].slice(0, 70)}`;
    const t = (ts) => (ts ? new Date(ts).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }) : '–');
    const mail = {
      kicker: `Fehlerbericht · ${KINDS[r.kind]}`, title: r.text.split('\n')[0].slice(0, 120), preheader: `Von ${r.player?.name ?? 'nicht angemeldet'} · ${r.version}`,
      blocks: [
        { type: 'kpis', items: [{ label: 'Bericht', value: r.id }, { label: 'Von', value: r.player?.name ?? 'Gast' }, { label: 'Version', value: String(r.version) }] },
        { type: 'pre', title: 'Was ist passiert?', text: r.text },
        r.expected ? { type: 'pre', title: 'Was wurde erwartet?', text: r.expected } : null,
        { type: 'table', title: 'Spielstand und Technik', align: ['l', 'l'], rows: Object.entries(r.context).map(([k, v]) => [k, String(v)]) },
        { type: 'list', title: `Fehlermeldungen im Browser (${r.errors.length})`, empty: 'keine', items: r.errors.map((e) => ({ icon: '✗', dot: '#ff5d5d', text: e.msg, meta: t(e.ts) })) },
        { type: 'list', title: `Letzte Aktionen (${r.actions.length})`, empty: 'keine', items: r.actions.map((a) => ({ icon: a.ok ? '✓' : '✗', dot: a.ok ? '#19c37d' : '#ff5d5d', text: `${a.what}${a.err ? ` → ${a.err}` : ''}`, meta: t(a.ts) })) },
        { type: 'list', title: `Server-Protokoll, letzte 30 Min. (${r.server.length})`, empty: 'keine Warnungen/Fehler', items: r.server.map((l) => ({ text: `${l.level}: ${l.text}`, meta: t(l.ts) })) },
        { type: 'note', text: `${r.screenshot ? 'Screenshot und vollständiger Bericht (JSON) im Anhang.' : 'Vollständiger Bericht (JSON) im Anhang, kein Screenshot.'} Abgelegt unter data/bugreports/${r.id}/ und im Admin-Menü unter „Fehlerberichte“.` },
      ],
      cta: { label: 'Fehlerberichte öffnen', url: `${String(settings.smtp.baseUrl).replace(/\/$/, '')}/admin.html` },
      footer: 'Diese Mail geht an die Spielleitung (Einstellung „Fehlerberichte an“).',
    };
    return this.sendMail(to.join(', '), subject, this.#text(r), { attachments, mail });
  }

  #prune() {
    const dirs = fs.readdirSync(this.dir).sort();
    for (const d of dirs.slice(0, Math.max(0, dirs.length - MAX_REPORTS))) fs.rmSync(path.join(this.dir, d), { recursive: true, force: true });
  }

  // ---------------------------------------------------------------- Admin
  list() {
    return fs.readdirSync(this.dir).sort().reverse().slice(0, 100).map((d) => {
      try {
        const r = JSON.parse(fs.readFileSync(path.join(this.dir, d, 'report.json'), 'utf8'));
        return { id: r.id, ts: r.ts, kind: r.kind, kindLabel: KINDS[r.kind], text: r.text, player: r.player?.name ?? null, errors: r.errors.length, screenshot: !!r.screenshot, mailed: r.mailed, done: !!r.done };
      } catch { return null; }
    }).filter(Boolean);
  }
  #dirOf(id) {
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}-[A-Za-z0-9_-]{2,16}$/.test(String(id))) throw new Error('Unbekannter Bericht');
    const d = path.join(this.dir, String(id));
    if (!fs.existsSync(path.join(d, 'report.json'))) throw new Error('Unbekannter Bericht');
    return d;
  }
  get(id) {
    const r = JSON.parse(fs.readFileSync(path.join(this.#dirOf(id), 'report.json'), 'utf8'));
    return { ...r, kindLabel: KINDS[r.kind] };
  }
  screenshotPath(id) {
    const r = this.get(id);
    return r.screenshot ? path.join(this.#dirOf(id), r.screenshot) : null;
  }
  setDone(id, done) {
    const d = this.#dirOf(id);
    const r = JSON.parse(fs.readFileSync(path.join(d, 'report.json'), 'utf8'));
    r.done = !!done;
    fs.writeFileSync(path.join(d, 'report.json'), JSON.stringify(r, null, 2));
    return { ok: true };
  }
  remove(id) { fs.rmSync(this.#dirOf(id), { recursive: true, force: true }); return { ok: true }; }
}
