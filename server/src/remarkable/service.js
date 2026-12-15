// reMarkable-Dienst: Kopplung, Einstellungen, Zeitplan und Versand von Morgenausgabe („Wiborischer Kurier“) und Wochenplan
// als PDF über die reMarkable-Cloud (rmapi.js). Inoffizielle Schnittstelle: Jeder Fehler bleibt hier – das Spiel läuft weiter.
//
// Speicher: eigene Tabelle remarkable (je Spieler eine Zeile, JSON). Das Geräte-Token steht NUR verschlüsselt darin (box,
// secretbox.js, Zweck 'remarkable', Besitzer = Spieler-ID). Klartext gibt es nur im Arbeitsspeicher während eines Aufrufs
// und kurz als Datei im privaten Arbeitsordner von rmapi (0700, danach gelöscht). view(), adminView() und diag() geben nie
// box, Token oder Fehlertexte von rmapi heraus – nur Zustände und Zähler.
//
// Warteschlange: global höchstens ein rmapi-Auftrag zugleich; je Spieler und Art höchstens ein Auftrag; nach einem Fehler
// neuer Versuch nach 2, 10, 30 Minuten (BACKOFF_MS), danach aufgegeben. „Kopplung abgelaufen“ beendet alle Aufträge des
// Spielers sofort, setzt den Zustand und schreibt einmal in den Posteingang.
//
// Zeitplan (tick, jede Minute): Morgenausgabe an Handelstagen zur gewählten Uhrzeit (Spielzeit = Echtzeit in der Zeitzone
// der Börse; Vorgabe 30 Minuten vor der Eröffnung), Wochenplan montags. Ein verpasster Termin (Server aus) wird bis zu
// CATCHUP_MS später nachgeholt, sonst ausgelassen. Nach Handelsschluss merkt sich der Dienst die Kursursachen des Tages
// (whySnapshot) für die Ausgabe am nächsten Morgen.
import { seal, open, secretReady, keyId } from '../secretbox.js';
import { tzParts, isTradingDate } from '../calendar.js';
import { exchangeCode, runRmapi, withRmapiDir, cleanStale, rmapiBin, configText, parseConfig, RmError, kindText, CONNECT_URL, CALL_TIMEOUT_MS } from './rmapi.js';
import { kurierModel, wochenplanModel, whySnapshot, isoWeek } from './kurier.js';
import { DEVICES, DEVICE_IDS, kurierImages, kurierPdf, wochenplanPdf, pdfReady } from './pdf.js';
import { sceneJpeg } from '../eink/sceneart.js';
import fs from 'node:fs';

export const FOLDER = 'WiBoSim';
export const KINDS = ['kurier', 'woche'];
export const KIND_NAME = { kurier: 'Morgenausgabe', woche: 'Wochenplan' };
export const BACKOFF_MS = [2 * 60_000, 10 * 60_000, 30 * 60_000];
export const CATCHUP_MS = 3 * 3_600_000;
export const KEEP_DEFAULT = 7;
export const KEEP_MAX = 30;
const PAIR_MAX = 5, PAIR_WINDOW = 3_600_000;           // Kopplungsversuche je Spieler und Stunde
const TEST_MAX = 3, TEST_WINDOW = 3_600_000;           // Testversand je Spieler und Stunde
const TEST_GAP = 60_000;                               // … und mindestens so viel Abstand
const PREVIEW_MAX = 10, PREVIEW_WINDOW = 600_000;      // Vorschau-PDFs je Spieler in zehn Minuten
const PREVIEW_CACHE_MS = 5 * 60_000;
const DAY = 86_400_000;

const SCHEMA = `CREATE TABLE IF NOT EXISTS remarkable (
  player TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated INTEGER NOT NULL
)`;

const hhmm = (s) => { const m = /^(\d{2}):(\d{2})$/.exec(String(s ?? '')); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
const fmtMin = (n) => `${String(Math.floor(n / 60) % 24).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const wdOf = (p) => new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
const ymd = (p) => `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;

/** Vorgaben je Spieler (Uhrzeiten in der Zeitzone der Börse) */
export function defaultPrefs(cfg = {}) {
  const open = hhmm(cfg.openTime) ?? 9 * 60;
  return {
    kurier: { on: true, time: fmtMin(Math.max(0, open - 30)) },
    woche: { on: true, time: '07:00' },
    dev: 'move', keep: KEEP_DEFAULT,
  };
}

/** Einstellungen aus der Anfrage prüfen (unbekanntes bleibt wie es war) */
export function cleanPrefs(body, cur) {
  const out = structuredClone(cur);
  const b = body && typeof body === 'object' ? body : {};
  for (const k of KINDS) {
    const x = b[k];
    if (!x || typeof x !== 'object') continue;
    if (typeof x.on === 'boolean') out[k].on = x.on;
    if (x.time !== undefined) {
      if (hhmm(x.time) === null) throw Object.assign(new Error('Uhrzeit bitte als HH:MM'), { status: 400 });
      out[k].time = String(x.time);
    }
  }
  if (b.dev !== undefined) {
    if (!DEVICE_IDS.includes(b.dev)) throw Object.assign(new Error('Unbekanntes Gerät'), { status: 400 });
    out.dev = b.dev;
  }
  if (b.keep !== undefined) {
    const n = Number(b.keep);
    if (!Number.isInteger(n) || n < 1 || n > KEEP_MAX) throw Object.assign(new Error(`Aufbewahren: 1 bis ${KEEP_MAX} Ausgaben`), { status: 400 });
    out.keep = n;
  }
  return out;
}

/** Dateiname auf dem Gerät (ohne .pdf) – zugleich Erkennung der eigenen Ausgaben beim Aufräumen */
export const docName = {
  kurier: (key) => `Wiborischer Kurier ${key}`,
  woche: (key) => `Wochenplan ${key}`,
};
const OWN_RE = { kurier: /^Wiborischer Kurier \d{4}-\d{2}-\d{2}$/, woche: /^Wochenplan \d{4}-KW\d{2}$/ };

export class Remarkable {
  /**
   * @param {any} g Spiel
   * @param {{store: any, env?: any, enabled?: () => boolean, cfg?: () => any, fetch?: any, tmpBase?: string,
   *          timeoutMs?: number, render?: (p: any, kind: string, dev: string) => Promise<{pdf: Buffer, name: string}>}} o
   */
  constructor(g, { store, env = process.env, enabled = () => true, cfg = () => g.cfg ?? {}, fetch, tmpBase, timeoutMs = CALL_TIMEOUT_MS, render, playerGapMs = 30_000 } = {}) {
    this.g = g;
    this.env = env;
    this.enabled = enabled;
    this.cfg = cfg;
    this.fetch = fetch;
    this.tmpBase = tmpBase;
    this.timeoutMs = timeoutMs;
    this.renderFn = render ?? null;
    this.playerGapMs = playerGapMs;   // Drosselung: Abstand zwischen zwei Aufträgen desselben Spielers
    this.db = store.db;
    this.db.exec(SCHEMA);
    this.q = {
      all: this.db.prepare('SELECT player, data FROM remarkable'),
      put: this.db.prepare('INSERT INTO remarkable (player, data, updated) VALUES (?, ?, ?) ON CONFLICT(player) DO UPDATE SET data = excluded.data, updated = excluded.updated'),
      del: this.db.prepare('DELETE FROM remarkable WHERE player = ?'),
    };
    /** @type {Map<string, any>} */
    this.recs = new Map();
    for (const r of this.q.all.all()) { try { this.recs.set(r.player, JSON.parse(r.data)); } catch { /* beschädigt: Spieler koppelt neu */ } }
    /** @type {any[]} */
    this.queue = [];
    this.busy = null;              // laufender Auftrag {pid, kind}
    this.running = null;           // sein Versprechen
    this.hits = new Map();         // Drosselung: `${art}:${pid}` → [ts]
    this.lastJob = new Map();      // pid → Ende des letzten Auftrags
    this.previews = new Map();     // `${pid}:${kind}:${dev}` → {at, pdf, name}
    this.snap = null;              // Kursursachen vom letzten Handelsschluss
    this.stats = { kopplungen: 0, entkoppelt: 0, versendet: 0, fehler: 0, abgelaufen: 0, wiederholt: 0, aufgegeben: 0, vorschau: 0, aufrufe: 0, aufraeumen: 0, fehlerArten: {} };
    this.binOk = null;             // Programm vorhanden? (zwischengespeichert)
    cleanStale(tmpBase);           // Arbeitsordner eines abgestürzten Laufs
    this.autoPump = false;         // routes/remarkable.js schaltet es ein
  }

  now() { return this.g.clock?.now?.() ?? Date.now(); }
  #save(pid) {
    const r = this.recs.get(pid);
    if (r) this.q.put.run(pid, JSON.stringify(r), Date.now());
    else this.q.del.run(pid);
  }
  #limit(kind, pid, max, windowMs) {
    const key = `${kind}:${pid}`, t = Date.now();
    const list = (this.hits.get(key) ?? []).filter((x) => t - x < windowMs);
    if (list.length >= max) { this.hits.set(key, list); return false; }
    list.push(t);
    this.hits.set(key, list);
    return true;
  }
  binReady() {
    if (this.binOk === null || Date.now() - (this.binOk.at ?? 0) > 600_000) {
      let ok = false;
      try { fs.accessSync(rmapiBin(this.env), fs.constants.X_OK); ok = true; } catch { ok = false; }
      this.binOk = { ok, at: Date.now() };
    }
    return this.binOk.ok;
  }
  /** Warum der Dienst nicht nutzbar ist ('' = nutzbar) – ohne Einzelheiten des Servers */
  unavailable() {
    if (!this.enabled()) return 'Die Spielleitung hat die reMarkable-Anbindung ausgeschaltet.';
    if (!secretReady(this.env)) return 'Auf dem Server ist noch kein Schlüssel für Zugangsdaten eingerichtet (Spielleitung: WIBOSIM_SECRET_KEY).';
    if (!this.binReady()) return 'Das Programm für die reMarkable-Cloud fehlt auf dem Server.';
    return '';
  }

  // ---------------------------------------------------------------- Ansicht
  /** Sicht für den Spieler: nie Token, nie Fehlertexte von rmapi */
  view(p) {
    const r = this.recs.get(p.id);
    const cfg = this.cfg();
    const prefs = r?.prefs ?? defaultPrefs(cfg);
    const pending = this.queue.filter((j) => j.pid === p.id).map((j) => ({ kind: j.kind, test: !!j.test, tries: j.tries, at: j.notBefore }));
    if (this.busy?.pid === p.id) pending.unshift({ kind: this.busy.kind, test: !!this.busy.test, tries: this.busy.tries, at: 0, running: true });
    return {
      available: !this.unavailable(), reason: this.unavailable(),
      paired: !!r?.box, pairedAt: r?.pairedAt ?? null,
      state: r?.box ? (r.state ?? 'ok') : 'frei',
      stateText: r?.box ? stateText(r) : '',
      prefs, folder: FOLDER, keepMax: KEEP_MAX,
      devices: DEVICE_IDS.map((id) => ({ id, label: DEVICES[id].label })),
      last: r?.last ?? {}, sent: r?.sent ?? null, lastError: r?.err ? { kind: r.err.kind, at: r.err.at, text: kindText(r.err.kind) } : null,
      pending, connectUrl: CONNECT_URL, openTime: cfg.openTime ?? '09:00', tz: cfg.timezone ?? 'Europe/Berlin',
    };
  }

  // ---------------------------------------------------------------- Kopplung
  /** Einmalcode gegen Geräte-Token tauschen und verschlüsselt ablegen */
  async pair(p, code) {
    const why = this.unavailable();
    if (why) throw Object.assign(new Error(why), { status: 503 });
    if (!this.#limit('pair', p.id, PAIR_MAX, PAIR_WINDOW)) throw Object.assign(new Error('Zu viele Kopplungsversuche – bitte in einer Stunde erneut.'), { status: 429 });
    let token;
    try {
      token = await exchangeCode(code, { fetch: this.fetch, env: this.env });
    } catch (e) {
      const kind = e instanceof RmError ? e.kind : 'fehler';
      this.#count(kind);
      throw Object.assign(new Error(e instanceof RmError ? e.message : kindText('fehler')), { status: kind === 'code' ? 400 : 502 });
    }
    const old = this.recs.get(p.id);
    const rec = {
      box: seal('remarkable', p.id, configText({ devicetoken: token }), this.env), key: keyId(this.env),
      pairedAt: this.now(), state: 'ok', prefs: old?.prefs ?? defaultPrefs(this.cfg()), last: old?.last ?? {}, sent: null, err: null, n: 0,
    };
    token = null;
    this.recs.set(p.id, rec);
    this.#save(p.id);
    this.stats.kopplungen++;
    return this.view(p);
  }

  /** Kopplung lösen: Token, Einstellungen und Aufträge löschen (private Arbeitsordner gibt es nur während eines Aufrufs) */
  unpair(p) {
    const had = this.recs.has(p.id);
    this.recs.delete(p.id);
    this.queue = this.queue.filter((j) => j.pid !== p.id);
    for (const k of [...this.previews.keys()]) if (k.startsWith(`${p.id}:`)) this.previews.delete(k);
    this.#save(p.id);
    if (had) this.stats.entkoppelt++;
    return had;
  }

  setPrefs(p, body) {
    const r = this.recs.get(p.id);
    if (!r) throw Object.assign(new Error('Erst koppeln'), { status: 409 });
    r.prefs = cleanPrefs(body, r.prefs ?? defaultPrefs(this.cfg()));
    this.#save(p.id);
    return this.view(p);
  }

  // ---------------------------------------------------------------- Ausgaben erzeugen
  /** Schlüssel der Ausgabe (Tag bzw. Kalenderwoche) für einen Zeitpunkt */
  editionKey(kind, ts = this.now()) {
    const t = tzParts(ts, this.cfg().timezone ?? 'Europe/Berlin');
    if (kind === 'woche') {
      // Montag dieser Woche bestimmt Jahr und Woche
      const mon = tzParts(ts - ((wdOf(t) + 6) % 7) * DAY, this.cfg().timezone ?? 'Europe/Berlin');
      const w = isoWeek(mon);
      const y = mon.m === 1 && w > 50 ? mon.y - 1 : mon.m === 12 && w === 1 ? mon.y + 1 : mon.y;
      return `${y}-KW${String(w).padStart(2, '0')}`;
    }
    return ymd(t);
  }

  /** PDF für einen Spieler bauen */
  async render(p, kind, dev, key = this.editionKey(kind)) {
    if (this.renderFn) return this.renderFn(p, kind, dev, key);
    if (!(await pdfReady())) throw new RmError('fehler', 'PDF-Erzeugung auf dem Server nicht verfügbar.');
    if (kind === 'woche') {
      const m = wochenplanModel(this.g, p, { now: this.now() });
      const r = await wochenplanPdf(m, { dev });
      return { pdf: r.pdf, name: docName.woche(key), pages: r.pages };
    }
    const m = kurierModel(this.g, p, { now: this.now(), snap: this.snap });
    const imgs = {};
    for (const x of kurierImages(m, dev)) {
      try { imgs[x.key] = await sceneJpeg(x.plan, x.w, x.h); } catch { imgs[x.key] = null; }
    }
    const r = await kurierPdf(m, { dev, imgs });
    return { pdf: r.pdf, name: docName.kurier(key), pages: r.pages };
  }

  /** Vorschau (gedrosselt, kurz zwischengespeichert) */
  async preview(p, kind = 'kurier', dev) {
    if (!KINDS.includes(kind)) throw Object.assign(new Error('Unbekannte Ausgabe'), { status: 400 });
    const d = DEVICE_IDS.includes(dev) ? dev : (this.recs.get(p.id)?.prefs?.dev ?? 'move');
    const key = `${p.id}:${kind}:${d}`;
    const hit = this.previews.get(key);
    if (hit && Date.now() - hit.at < PREVIEW_CACHE_MS) return hit;
    if (!this.#limit('preview', p.id, PREVIEW_MAX, PREVIEW_WINDOW)) throw Object.assign(new Error('Zu viele Vorschauen – bitte kurz warten.'), { status: 429 });
    const r = await this.render(p, kind, d);
    const out = { at: Date.now(), pdf: r.pdf, name: r.name };
    this.previews.set(key, out);
    this.stats.vorschau++;
    return out;
  }

  // ---------------------------------------------------------------- Warteschlange
  /** Auftrag einreihen (je Spieler und Art höchstens einer) */
  enqueue(pid, kind, { test = false, key = this.editionKey(kind) } = {}) {
    if (!this.recs.get(pid)?.box) return false;
    if (this.queue.some((j) => j.pid === pid && j.kind === kind) || (this.busy?.pid === pid && this.busy.kind === kind)) return false;
    this.queue.push({ pid, kind, key, test, tries: 0, notBefore: 0, at: Date.now() });
    return true;
  }

  /** Testversand: aktuelle Morgenausgabe sofort (gedrosselt) */
  test(p) {
    const r = this.recs.get(p.id);
    if (!r?.box) throw Object.assign(new Error('Erst koppeln'), { status: 409 });
    if (r.state === 'abgelaufen') throw Object.assign(new Error('Die Kopplung ist abgelaufen – bitte neu koppeln.'), { status: 409 });
    const last = this.lastTest?.get(p.id) ?? 0;
    if (Date.now() - last < TEST_GAP) throw Object.assign(new Error('Bitte eine Minute warten.'), { status: 429 });
    if (!this.#limit('test', p.id, TEST_MAX, TEST_WINDOW)) throw Object.assign(new Error('Höchstens drei Testsendungen je Stunde.'), { status: 429 });
    (this.lastTest ??= new Map()).set(p.id, Date.now());
    this.enqueue(p.id, 'kurier', { test: true });
    return this.view(p);
  }

  /** nächsten fälligen Auftrag ausführen (höchstens einer zugleich). Gibt das Versprechen des Auftrags zurück. */
  pump() {
    if (this.busy) return null;
    const t = Date.now();
    const i = this.queue.findIndex((j) => j.notBefore <= t && t - (this.lastJob.get(j.pid) ?? 0) >= this.playerGapMs);
    if (i < 0) return null;
    const job = this.queue.splice(i, 1)[0];
    this.busy = job;
    const run = this.running = this.#run(job).catch((e) => this.#failed(job, e)).finally(() => {
      this.busy = null;
      this.lastJob.set(job.pid, Date.now());
      // im Betrieb gleich den nächsten Auftrag (sonst erst mit dem nächsten Takt); Tests rufen drain()
      if (this.autoPump && this.queue.length) setTimeout(() => { try { this.pump(); } catch { /* nächster Takt */ } }, 1000).unref?.();
    });
    return run;
  }

  /** alle fälligen Aufträge nacheinander abarbeiten (Tests, Betrieb über tick) */
  async drain() {
    for (let k = 0; k < 100; k++) {
      if (this.busy) { await this.running; continue; }
      const r = this.pump();
      if (!r) return;
      await r;
    }
  }

  async #call(conf, args, files) {
    this.stats.aufrufe++;
    try {
      const r = await runRmapi({ bin: rmapiBin(this.env), config: conf.text, args, files, env: this.env, timeoutMs: this.timeoutMs, dir: conf.dir });
      if (r.config !== null && r.config !== conf.text && parseConfig(r.config).devicetoken) conf.text = r.config;   // Nutzer-Token erneuert
      return r.out;
    } catch (e) {
      if (e?.config && e.config !== conf.text && parseConfig(e.config).devicetoken) conf.text = e.config;
      throw e;
    }
  }

  async #run(job) {
    const p = this.g.players.get(job.pid);
    const rec = this.recs.get(job.pid);
    if (!p || p.banned || !rec?.box) return;
    const text = open('remarkable', job.pid, rec.box, this.env);
    if (!text || !parseConfig(text).devicetoken) {
      // Schlüssel gewechselt oder Eintrag beschädigt: wie abgelaufen behandeln
      throw new RmError('abgelaufen', kindText('abgelaufen'));
    }
    const conf = { text, dir: '' };
    const before = text;
    try {
      const r = await this.render(p, job.kind, rec.prefs?.dev ?? 'move', job.key);
      await withRmapiDir(async (dir) => {
        conf.dir = dir;
        const file = `${r.name}.pdf`;
        await this.#call(conf, ['mkdir', `/${FOLDER}`]);
        await this.#call(conf, ['put', '--force', `@${file}`, `/${FOLDER}`], { [file]: r.pdf });
        // alte eigene Ausgaben dieser Art aufräumen (nur Dokumente mit unserem Namensmuster, nie fremde)
        try {
          const out = await this.#call(conf, ['-json', 'ls', `/${FOLDER}`]);
          const list = JSON.parse(out.slice(out.indexOf('[')));
          const own = (Array.isArray(list) ? list : []).filter((x) => x && x.type !== 'CollectionType' && OWN_RE[job.kind].test(String(x.name ?? '')))
            .map((x) => String(x.name)).sort();
          const keep = rec.prefs?.keep ?? KEEP_DEFAULT;
          for (const name of own.slice(0, Math.max(0, own.length - keep))) {
            await this.#call(conf, ['rm', `/${FOLDER}/${name}`]);
            this.stats.aufraeumen++;
          }
        } catch (e) {
          if (e instanceof RmError && e.kind === 'abgelaufen') throw e;
          // Aufräumen ist Nebensache: Ausgabe ist angekommen
        }
      }, this.tmpBase);
      const cur = this.recs.get(job.pid);
      if (!cur) return;   // inzwischen entkoppelt
      if (conf.text !== before) cur.box = seal('remarkable', job.pid, conf.text, this.env);
      cur.state = 'ok';
      cur.err = null;
      if (!job.test) cur.last = { ...(cur.last ?? {}), [job.kind]: job.key };
      cur.sent = { kind: job.kind, at: this.now(), name: r.name, test: !!job.test };
      cur.n = (cur.n ?? 0) + 1;
      this.#save(job.pid);
      this.stats.versendet++;
    } catch (e) {
      const cur = this.recs.get(job.pid);
      if (cur && conf.text !== before && parseConfig(conf.text).devicetoken) { cur.box = seal('remarkable', job.pid, conf.text, this.env); this.#save(job.pid); }
      throw e;
    } finally {
      conf.text = '';
    }
  }

  #count(kind) { this.stats.fehlerArten[kind] = (this.stats.fehlerArten[kind] ?? 0) + 1; }

  #failed(job, e) {
    const kind = e instanceof RmError ? e.kind : 'fehler';
    this.stats.fehler++;
    this.#count(kind);
    const rec = this.recs.get(job.pid);
    if (!rec) return;
    rec.err = { kind, at: this.now() };
    if (kind === 'abgelaufen') {
      this.stats.abgelaufen++;
      const first = rec.state !== 'abgelaufen';
      rec.state = 'abgelaufen';
      this.queue = this.queue.filter((j) => j.pid !== job.pid);
      this.#save(job.pid);
      if (first) {
        try {
          this.g.notify(job.pid, {
            kind: 'info', title: 'reMarkable: Kopplung abgelaufen',
            text: `Die ${KIND_NAME[job.kind]} konnte nicht auf dein reMarkable übertragen werden, weil die Kopplung nicht mehr gilt. Bitte unter Einstellungen → „reMarkable koppeln“ einen neuen Einmalcode eingeben.`,
          });
        } catch { /* Posteingang nicht erreichbar: Zustand steht trotzdem in den Einstellungen */ }
      }
      console.warn(`[remarkable] Kopplung abgelaufen (${KIND_NAME[job.kind]})`);
      return;
    }
    if (kind !== 'fehlt' && job.tries < BACKOFF_MS.length) {
      job.notBefore = Date.now() + BACKOFF_MS[job.tries];
      job.tries++;
      this.queue.push(job);
      this.stats.wiederholt++;
    } else {
      this.stats.aufgegeben++;
      // Termin gilt als erledigt, sonst versucht der Zeitplan es sofort erneut
      if (!job.test) rec.last = { ...(rec.last ?? {}), [job.kind]: job.key };
      rec.state = 'fehler';
    }
    this.#save(job.pid);
    console.warn(`[remarkable] ${KIND_NAME[job.kind]} nicht übertragen (${kind})${job.notBefore > Date.now() ? ', neuer Versuch später' : ''}`);
  }

  // ---------------------------------------------------------------- Zeitplan
  /** jede Minute: fällige Ausgaben einreihen, Kursursachen merken, Warteschlange anstoßen. Wirft nie. */
  tick(now = this.now()) {
    try {
      if (!this.recs.size || this.unavailable()) return;   // aus, kein Schlüssel oder kein Programm: nichts versuchen
      this.#snapshot();
      const tz = this.cfg().timezone ?? 'Europe/Berlin';
      const t = tzParts(now, tz);
      const min = t.hh * 60 + t.mm;
      const trading = isTradingDate(t.y, t.m, t.d);
      const monday = wdOf(t) === 1;
      for (const [pid, rec] of this.recs) {
        if (!this.g.players.has(pid)) { this.recs.delete(pid); this.#save(pid); continue; }   // Konto gelöscht
        if (!rec.box || rec.state === 'abgelaufen') continue;
        for (const kind of KINDS) {
          const pr = rec.prefs?.[kind];
          if (!pr?.on) continue;
          if (kind === 'kurier' && !trading) continue;
          if (kind === 'woche' && !monday) continue;
          const at = hhmm(pr.time);
          if (at === null || min < at || (min - at) * 60_000 > CATCHUP_MS) continue;
          const key = this.editionKey(kind, now);
          if (rec.last?.[kind] === key) continue;
          this.enqueue(pid, kind, { key });
        }
      }
    } catch (e) {
      console.warn('[remarkable] Zeitplan:', e?.message);
    }
    try { this.pump(); } catch (e) { console.warn('[remarkable] Warteschlange:', e?.message); }
  }

  /** nach Handelsschluss die Kursursachen des Tages für die Morgenausgabe merken (einmal je Handelstag) */
  #snapshot() {
    const mk = this.g.market;
    if (!mk || mk.phase !== 'closed' || !((mk.lastCloseAt ?? 0) > (mk.openedAt ?? Infinity))) return;
    if (this.snap?.day === this.g.day) return;
    const syms = new Set();
    for (const pid of this.recs.keys()) {
      const p = this.g.players.get(pid);
      if (!p) continue;
      for (const [s, x] of Object.entries(p.positions ?? {})) if (x?.qty) syms.add(s);
      for (const s of p.watch ?? []) syms.add(s);
    }
    try { this.snap = whySnapshot(this.g, [...syms].slice(0, 200)); } catch { this.snap = null; }
    if (this.snap) this.snap.day = this.g.day;
  }

  // ---------------------------------------------------------------- Spielleitung und Diagnose
  /** Übersicht für die Spielleitung: Zahlen, keine Spieler, keine Geheimnisse */
  adminView() {
    const recs = [...this.recs.values()];
    const by = (f) => recs.filter(f).length;
    return {
      enabled: this.enabled(), secretReady: secretReady(this.env), program: this.binReady(), keyMatches: by((r) => r.key === keyId(this.env)),
      kopplungen: by((r) => r.box), aktiv: by((r) => r.box && (r.state ?? 'ok') === 'ok'), abgelaufen: by((r) => r.state === 'abgelaufen'), mitFehler: by((r) => r.state === 'fehler'),
      morgenausgabe: by((r) => r.box && r.prefs?.kurier?.on), wochenplan: by((r) => r.box && r.prefs?.woche?.on),
      geraete: Object.fromEntries(DEVICE_IDS.map((d) => [d, by((r) => r.box && (r.prefs?.dev ?? 'move') === d)])),
      warteschlange: this.queue.length, laeuft: !!this.busy,
      seitStart: { ...this.stats, fehlerArten: { ...this.stats.fehlerArten } },
    };
  }
  diag() { return this.adminView(); }
}

function stateText(r) {
  if (r.state === 'abgelaufen') return 'Kopplung abgelaufen – bitte neu koppeln.';
  if (r.state === 'fehler') return `Letzte Übertragung fehlgeschlagen: ${kindText(r.err?.kind)}`;
  return 'Gekoppelt';
}
