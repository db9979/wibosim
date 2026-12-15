// reMarkable-Dienst: Kopplung, Einstellungen, Zeitplan und Versand von Morgenausgabe („Wiborischer Kurier“), Wochenplan und
// den weiteren Unterlagen (Abendbericht, Wochenbericht, Analystenmappe, Börsenprospekt, HV-Einladung, Vorstandsmappe als PDF,
// Handbuch als EPUB) über die reMarkable-Cloud (rmapi.js). Inoffizielle Schnittstelle: Jeder Fehler bleibt hier – das Spiel
// läuft weiter.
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
// der Börse; Vorgabe 30 Minuten vor der Eröffnung), Wochenplan montags, Abendbericht an Handelstagen (Vorgabe 30 Minuten
// nach Handelsschluss, aus), Wochenbericht samstags. Ein verpasster Termin (Server aus) wird bis zu CATCHUP_MS später
// nachgeholt, sonst ausgelassen. Nach Handelsschluss merkt sich der Dienst die Kursursachen des Tages (whySnapshot) für die
// Ausgabe am nächsten Morgen.
// Ereignisse (ebenfalls im Takt, je Ereignis einmal, rec.seen): Börsenprospekt bei neuem Börsengang (eingeschaltet oder
// Aktie auf der Merkliste), HV-Einladung an Aktionäre, Analystenmappe für Depotwerte am Vortag der Quartalszahlen (aus),
// Vorstandsmappe nach dem Bericht der eigenen Firma (aus). Analystenmappe und Handbuch zusätzlich auf Knopfdruck (send).
//
// Drosselung: höchstens N Sendungen je Spieler und Tag (Spielleitung remarkableDailyMax, Vorgabe 6; der Spieler kann
// weniger wählen). Es zählt jeder eingereihte Auftrag außer dem Testversand – auch die Mappe auf Knopfdruck.
// PDF-Satz im Worker-Thread (pdfjob.js): Der Hauptthread baut nur das Modell (wenige Millisekunden).
import { seal, open, secretReady, keyId } from '../secretbox.js';
import { tzParts, isTradingDate } from '../calendar.js';
import { exchangeCode, runRmapi, withRmapiDir, cleanStale, rmapiBin, configText, parseConfig, RmError, kindText, CONNECT_URL, CALL_TIMEOUT_MS } from './rmapi.js';
import { kurierModel, wochenplanModel, whySnapshot, isoWeek } from './kurier.js';
import { DEVICES, DEVICE_IDS, kurierImages, pdfReady } from './pdf.js';
import { abendModel, wochenberichtModel, mappeModel, prospektModel, hvModel, vorstandModel } from './docs.js';
import { renderPdf } from './pdfjob.js';
import { handbuchEpub } from './epub.js';
import { VERSION } from '../version.js';
import { sceneJpeg } from '../eink/sceneart.js';
import fs from 'node:fs';

export const FOLDER = 'WiBoSim';
export const KINDS = ['kurier', 'woche', 'abend', 'wochenbericht', 'mappe', 'prospekt', 'hv', 'vorstand', 'handbuch'];
export const KIND_NAME = {
  kurier: 'Morgenausgabe', woche: 'Wochenplan', abend: 'Abendbericht', wochenbericht: 'Wochenbericht', mappe: 'Analystenmappe',
  prospekt: 'Börsenprospekt', hv: 'HV-Einladung', vorstand: 'Vorstandsmappe', handbuch: 'Handbuch',
};
/** Arten mit festem Termin (Uhrzeit) bzw. mit Bezug (Aktie, Börsengang, Versammlung) */
export const TIMED = ['kurier', 'woche', 'abend', 'wochenbericht'];
const WITH_REF = new Set(['mappe', 'prospekt', 'hv', 'vorstand']);
/** auf Knopfdruck erlaubt (zählen zur Tagesgrenze) */
export const ON_DEMAND = ['mappe', 'handbuch'];
export const DAILY_DEFAULT = 6;
const SEEN_MAX = 60;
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
  const close = hhmm(cfg.closeTime) ?? 17 * 60 + 30;
  return {
    kurier: { on: true, time: fmtMin(Math.max(0, open - 30)) },
    woche: { on: true, time: '07:00' },
    abend: { on: false, time: fmtMin(Math.min(23 * 60 + 59, close + 30)) },
    wochenbericht: { on: true, time: '09:00' },
    mappe: { auto: false },
    prospekt: { on: false },
    hv: { on: true },
    vorstand: { on: false, monthly: false },
    dev: 'move', keep: KEEP_DEFAULT, limit: null,
  };
}

/** gespeicherte Einstellungen mit den Vorgaben ergänzen (ältere Einträge kennen nur Kurier und Wochenplan) */
export function mergePrefs(stored, cfg = {}) {
  const d = defaultPrefs(cfg);
  const s = stored && typeof stored === 'object' ? stored : {};
  const out = { ...d, ...s };
  for (const k of Object.keys(d)) if (d[k] && typeof d[k] === 'object') out[k] = { ...d[k], ...(s[k] && typeof s[k] === 'object' ? s[k] : {}) };
  return out;
}

/** Einstellungen aus der Anfrage prüfen (unbekanntes bleibt wie es war) */
export function cleanPrefs(body, cur) {
  const out = structuredClone(cur);
  const b = body && typeof body === 'object' ? body : {};
  for (const k of KINDS) {
    const x = b[k];
    if (!x || typeof x !== 'object' || !out[k]) continue;
    for (const f of ['on', 'auto', 'monthly']) if (f in out[k] && typeof x[f] === 'boolean') out[k][f] = x[f];
    if (x.time !== undefined && 'time' in out[k]) {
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
  if (b.limit !== undefined) {
    if (b.limit === null || b.limit === '') out.limit = null;
    else {
      const n = Number(b.limit);
      if (!Number.isInteger(n) || n < 1 || n > 50) throw Object.assign(new Error('Tagesgrenze: 1 bis 50 Sendungen'), { status: 400 });
      out.limit = n;
    }
  }
  return out;
}

/** Dateiname auf dem Gerät (ohne .pdf) – zugleich Erkennung der eigenen Ausgaben beim Aufräumen */
export const docName = {
  kurier: (key) => `Wiborischer Kurier ${key}`,
  woche: (key) => `Wochenplan ${key}`,
  abend: (key) => `Abendbericht ${key}`,
  wochenbericht: (key) => `Wochenbericht ${key}`,
  mappe: (key) => `Analystenmappe ${key}`,          // key: "SYM JJJJ-MM-TT"
  prospekt: (key) => `Börsenprospekt ${key}`,
  hv: (key) => `HV-Einladung ${key}`,
  vorstand: (key) => `Vorstandsmappe ${key}`,
  handbuch: () => 'WiBoSim Handbuch',
};
const D = '\\d{4}-\\d{2}-\\d{2}', SYM = '[A-Z0-9.]{1,16}';
export const OWN_RE = {
  kurier: new RegExp(`^Wiborischer Kurier ${D}$`), woche: /^Wochenplan \d{4}-KW\d{2}$/,
  abend: new RegExp(`^Abendbericht ${D}$`), wochenbericht: /^Wochenbericht \d{4}-KW\d{2}$/,
  mappe: new RegExp(`^Analystenmappe ${SYM} ${D}$`), prospekt: new RegExp(`^Börsenprospekt ${SYM} ${D}$`),
  hv: new RegExp(`^HV-Einladung ${SYM} ${D}$`), vorstand: new RegExp(`^Vorstandsmappe ${SYM} ${D}$`),
  handbuch: /^WiBoSim Handbuch$/,
};
/** Datumsstempel am Ende des Namens (zum Sortieren beim Aufräumen; Aktienkürzel zählen nicht) */
const stampOf = (name) => /(\d{4}-(?:\d{2}-\d{2}|KW\d{2}))$/.exec(name)?.[1] ?? '';
const byStamp = (a, b) => (stampOf(a) < stampOf(b) ? -1 : stampOf(a) > stampOf(b) ? 1 : a < b ? -1 : a > b ? 1 : 0);
export { byStamp };

export class Remarkable {
  /**
   * @param {any} g Spiel
   * @param {{store: any, env?: any, enabled?: () => boolean, cfg?: () => any, fetch?: any, tmpBase?: string,
   *          timeoutMs?: number, render?: (p: any, kind: string, dev: string) => Promise<{pdf: Buffer, name: string}>}} o
   */
  constructor(g, { store, env = process.env, enabled = () => true, cfg = () => g.cfg ?? {}, fetch, tmpBase, timeoutMs = CALL_TIMEOUT_MS, render, playerGapMs = 30_000, inlinePdf = false } = {}) {
    this.g = g;
    this.env = env;
    this.enabled = enabled;
    this.cfg = cfg;
    this.fetch = fetch;
    this.tmpBase = tmpBase;
    this.timeoutMs = timeoutMs;
    this.renderFn = render ?? null;
    this.playerGapMs = playerGapMs;   // Drosselung: Abstand zwischen zwei Aufträgen desselben Spielers
    this.inlinePdf = inlinePdf;       // true: Satz im Hauptthread (Tests); sonst Worker-Thread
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
    this.stats = { kopplungen: 0, entkoppelt: 0, versendet: 0, fehler: 0, abgelaufen: 0, wiederholt: 0, aufgegeben: 0, vorschau: 0, aufrufe: 0, aufraeumen: 0, gedrosselt: 0, fehlerArten: {}, jeArt: {}, satzMs: 0, satzMaxMs: 0 };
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

  /** Einstellungen eines Eintrags (mit Vorgaben ergänzt) */
  prefsOf(rec) { return mergePrefs(rec?.prefs, this.cfg()); }
  /** Tagesgrenze für einen Spieler: Wahl des Spielers, höchstens der Wert der Spielleitung */
  dailyMax(rec) {
    const adm = Number(this.cfg().remarkableDailyMax);
    const max = Number.isInteger(adm) && adm >= 1 ? adm : DAILY_DEFAULT;
    const own = rec?.prefs?.limit;
    return Number.isInteger(own) && own >= 1 ? Math.min(own, max) : max;
  }
  /** heute (Zeitzone der Börse) bereits eingereihte Sendungen */
  dailyUsed(rec, ts = this.now()) {
    const day = ymd(tzParts(ts, this.cfg().timezone ?? 'Europe/Berlin'));
    return rec?.daily?.day === day ? rec.daily.n : 0;
  }

  // ---------------------------------------------------------------- Ansicht
  /** Sicht für den Spieler: nie Token, nie Fehlertexte von rmapi */
  view(p) {
    const r = this.recs.get(p.id);
    const cfg = this.cfg();
    const prefs = this.prefsOf(r);
    const pending = this.queue.filter((j) => j.pid === p.id).map((j) => ({ kind: j.kind, name: KIND_NAME[j.kind], test: !!j.test, tries: j.tries, at: j.notBefore }));
    if (this.busy?.pid === p.id) pending.unshift({ kind: this.busy.kind, name: KIND_NAME[this.busy.kind], test: !!this.busy.test, tries: this.busy.tries, at: 0, running: true });
    return {
      available: !this.unavailable(), reason: this.unavailable(),
      paired: !!r?.box, pairedAt: r?.pairedAt ?? null,
      state: r?.box ? (r.state ?? 'ok') : 'frei',
      stateText: r?.box ? stateText(r) : '',
      prefs, folder: FOLDER, keepMax: KEEP_MAX,
      devices: DEVICE_IDS.map((id) => ({ id, label: DEVICES[id].label })),
      last: r?.last ?? {}, sent: r?.sent ?? null, lastError: r?.err ? { kind: r.err.kind, at: r.err.at, text: kindText(r.err.kind) } : null,
      pending, connectUrl: CONNECT_URL, openTime: cfg.openTime ?? '09:00', closeTime: cfg.closeTime ?? '17:30', tz: cfg.timezone ?? 'Europe/Berlin',
      kinds: KINDS.map((k) => ({ id: k, label: KIND_NAME[k] })),
      daily: { used: this.dailyUsed(r), max: this.dailyMax(r), adminMax: this.dailyMax(null) },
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
    r.prefs = cleanPrefs(body, this.prefsOf(r));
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

  /**
   * Unterlage für einen Spieler bauen: Modell im Hauptthread, Satz im Worker (pdfjob.js); Handbuch als EPUB.
   * @returns {Promise<{pdf: Buffer, name: string, ext: 'pdf'|'epub', pages: number}>}
   */
  async render(p, kind, dev, key = this.editionKey(kind), ref = null) {
    if (this.renderFn) return { ext: kind === 'handbuch' ? 'epub' : 'pdf', ...(await this.renderFn(p, kind, dev, key, ref)) };
    const now = this.now();
    if (kind === 'handbuch') {
      const r = handbuchEpub({ version: VERSION.version, now });
      return { pdf: r.epub, name: docName.handbuch(key), ext: 'epub', pages: r.chapters };
    }
    if (!(await pdfReady())) throw new RmError('fehler', 'PDF-Erzeugung auf dem Server nicht verfügbar.');
    const g = this.g;
    let m;
    const imgs = {};
    switch (kind) {
      case 'kurier':
        m = kurierModel(g, p, { now, snap: this.snap });
        for (const x of kurierImages(m, dev)) {
          try { imgs[x.key] = await sceneJpeg(x.plan, x.w, x.h); } catch { imgs[x.key] = null; }
        }
        break;
      case 'woche': m = wochenplanModel(g, p, { now }); break;
      case 'abend': m = abendModel(g, p, { now }); break;
      case 'wochenbericht': m = wochenberichtModel(g, p, { now }); break;
      case 'mappe': m = mappeModel(g, ref, p, { now }); break;
      case 'prospekt': m = prospektModel(g, ref, p, { now }); break;
      case 'hv': m = hvModel(g, ref, p, { now }); break;
      case 'vorstand': m = vorstandModel(g, p, { now }); break;
      default: throw Object.assign(new Error('Unbekannte Unterlage'), { status: 400 });
    }
    const t = performance.now();
    const r = await renderPdf(kind, m, { dev, imgs, inline: this.inlinePdf });
    const ms = Math.round(performance.now() - t);
    this.stats.satzMs += ms; this.stats.satzMaxMs = Math.max(this.stats.satzMaxMs, ms);
    return { pdf: r.pdf, name: docName[kind](key), ext: 'pdf', pages: r.pages };
  }

  /** Bezug für die Vorschau, wenn keiner angegeben ist (eigene Werte zuerst) */
  #previewRef(p, kind, ref) {
    const g = this.g;
    if (kind === 'mappe') {
      const sym = String(ref ?? '').trim().toUpperCase();
      if (sym) return sym;
      const held = Object.entries(p.positions ?? {}).find(([sy, x]) => x?.qty > 0 && g.stocks?.get(sy)?.kind === 'stock')?.[0];
      return held ?? (p.watch ?? []).find((sy) => g.stocks?.get(sy)?.kind === 'stock') ?? [...(g.stocks?.values?.() ?? [])].find((x) => x.kind === 'stock' && !x.delisted)?.symbol ?? '';
    }
    if (kind === 'prospekt') return ref ?? g.ipo?.pending?.[0]?.id ?? null;
    if (kind === 'hv') {
      if (ref) return ref;
      const open = g.agm?.open ?? [];
      return (open.find((m) => p.positions?.[m.symbol]?.qty > 0) ?? open[0])?.id ?? null;
    }
    return ref;
  }

  /** Schlüssel (Teil des Dateinamens) einer Unterlage mit Bezug: "SYM JJJJ-MM-TT" */
  refKey(symbol, ts = this.now()) { return `${String(symbol ?? '').toUpperCase().replace(/[^A-Z0-9.]/g, '').slice(0, 16) || 'X'} ${this.editionKey('kurier', ts)}`; }

  /** Vorschau (gedrosselt, kurz zwischengespeichert). Handbuch: EPUB zum Herunterladen. */
  async preview(p, kind = 'kurier', dev, ref = null) {
    if (!KINDS.includes(kind)) throw Object.assign(new Error('Unbekannte Ausgabe'), { status: 400 });
    const d = DEVICE_IDS.includes(dev) ? dev : (this.recs.get(p.id)?.prefs?.dev ?? 'move');
    const rf = this.#previewRef(p, kind, ref);
    if (WITH_REF.has(kind) && kind !== 'vorstand' && !rf) {
      throw Object.assign(new Error(kind === 'prospekt' ? 'Gerade läuft kein Börsengang.' : kind === 'hv' ? 'Gerade ist keine Hauptversammlung offen.' : 'Keine Aktie gewählt.'), { status: 404 });
    }
    const key = `${p.id}:${kind}:${d}:${rf ?? ''}`;
    const hit = this.previews.get(key);
    if (hit && Date.now() - hit.at < PREVIEW_CACHE_MS) return hit;
    if (!this.#limit('preview', p.id, PREVIEW_MAX, PREVIEW_WINDOW)) throw Object.assign(new Error('Zu viele Vorschauen – bitte kurz warten.'), { status: 429 });
    const sym = kind === 'mappe' ? rf : kind === 'prospekt' ? this.g.ipo?.pending?.find((x) => x.id === rf)?.symbol : kind === 'hv' ? this.g.agm?.open?.find((x) => x.id === rf)?.symbol : kind === 'vorstand' ? this.g.firm?.firmOf?.(p.id)?.symbol : null;
    const r = await this.render(p, kind, d, WITH_REF.has(kind) ? this.refKey(sym) : this.editionKey(kind), rf);
    const out = { at: Date.now(), pdf: r.pdf, name: r.name, ext: r.ext ?? 'pdf' };
    for (const [k, x] of this.previews) if (Date.now() - x.at >= PREVIEW_CACHE_MS) this.previews.delete(k);
    this.previews.set(key, out);
    this.stats.vorschau++;
    return out;
  }

  // ---------------------------------------------------------------- Warteschlange
  /**
   * Auftrag einreihen (je Spieler, Art und Bezug höchstens einer). Zählt zur Tagesgrenze (außer Testversand).
   * @returns {true|false|'limit'} false = schon unterwegs bzw. nicht gekoppelt, 'limit' = Tagesgrenze erreicht
   */
  enqueue(pid, kind, { test = false, key = this.editionKey(kind), ref = null } = {}) {
    const rec = this.recs.get(pid);
    if (!rec?.box) return false;
    const same = (j) => j.pid === pid && j.kind === kind && (j.ref ?? null) === (ref ?? null);
    if (this.queue.some(same) || (this.busy && same(this.busy))) return false;
    if (!test) {
      const day = ymd(tzParts(this.now(), this.cfg().timezone ?? 'Europe/Berlin'));
      if (rec.daily?.day !== day) rec.daily = { day, n: 0 };
      if (rec.daily.n >= this.dailyMax(rec)) { this.stats.gedrosselt++; return 'limit'; }
      rec.daily.n++;
      this.#save(pid);
    }
    this.queue.push({ pid, kind, key, ref, test, tries: 0, notBefore: 0, at: Date.now() });
    return true;
  }

  /** Versand auf Knopfdruck: Analystenmappe einer Aktie oder Handbuch (zählt zur Tagesgrenze) */
  send(p, { kind, symbol } = {}) {
    const why = this.unavailable();
    if (why) throw Object.assign(new Error(why), { status: 503 });
    const r = this.recs.get(p.id);
    if (!r?.box) throw Object.assign(new Error('Erst unter Einstellungen das reMarkable koppeln.'), { status: 409 });
    if (r.state === 'abgelaufen') throw Object.assign(new Error('Die Kopplung ist abgelaufen – bitte neu koppeln.'), { status: 409 });
    if (!ON_DEMAND.includes(kind)) throw Object.assign(new Error('Diese Unterlage gibt es nicht auf Knopfdruck.'), { status: 400 });
    let key, ref = null;
    if (kind === 'mappe') {
      const sym = String(symbol ?? '').trim().toUpperCase().slice(0, 16);
      const s = this.g.stocks?.get(sym);
      if (!s || s.kind !== 'stock' || s.delisted) throw Object.assign(new Error('Analystenmappen gibt es nur für notierte Aktien.'), { status: 400 });
      ref = sym;
      key = this.refKey(sym);
    } else key = VERSION.version;
    const ok = this.enqueue(p.id, kind, { key, ref });
    if (ok === 'limit') throw Object.assign(new Error(`Heute sind schon ${this.dailyMax(r)} Sendungen unterwegs gewesen – morgen geht es weiter.`), { status: 429 });
    if (!ok) throw Object.assign(new Error('Diese Unterlage ist schon unterwegs.'), { status: 409 });
    return this.view(p);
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
      const r = await this.render(p, job.kind, rec.prefs?.dev ?? 'move', job.key, job.ref ?? null);
      await withRmapiDir(async (dir) => {
        conf.dir = dir;
        const file = `${r.name}.${r.ext === 'epub' ? 'epub' : 'pdf'}`;
        await this.#call(conf, ['mkdir', `/${FOLDER}`]);
        await this.#call(conf, ['put', '--force', `@${file}`, `/${FOLDER}`], { [file]: r.pdf });
        // alte eigene Ausgaben dieser Art aufräumen (nur Dokumente mit unserem Namensmuster, nie fremde)
        try {
          const out = await this.#call(conf, ['-json', 'ls', `/${FOLDER}`]);
          const list = JSON.parse(out.slice(out.indexOf('[')));
          // je Art nach Datumsstempel (bei Mappen über alle Aktien hinweg), das Handbuch gibt es nur einmal (put --force)
          const own = (Array.isArray(list) ? list : []).filter((x) => x && x.type !== 'CollectionType' && OWN_RE[job.kind].test(String(x.name ?? '')))
            .map((x) => String(x.name)).sort(byStamp);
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
      this.stats.jeArt[job.kind] = (this.stats.jeArt[job.kind] ?? 0) + 1;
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
    // Daten fehlen (Börsengang vorbei, Versammlung geschlossen, Firma aufgelöst): kein neuer Versuch
    if (kind !== 'fehlt' && !e?.status && job.tries < BACKOFF_MS.length) {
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
      const wd = wdOf(t);
      for (const [pid, rec] of this.recs) {
        if (!this.g.players.has(pid)) { this.recs.delete(pid); this.#save(pid); continue; }   // Konto gelöscht
        if (!rec.box || rec.state === 'abgelaufen') continue;
        const prefs = this.prefsOf(rec);
        for (const kind of TIMED) {
          const pr = prefs[kind];
          if (!pr?.on) continue;
          if ((kind === 'kurier' || kind === 'abend') && !trading) continue;
          if (kind === 'woche' && wd !== 1) continue;
          if (kind === 'wochenbericht' && wd !== 6) continue;
          const at = hhmm(pr.time);
          if (at === null || min < at || (min - at) * 60_000 > CATCHUP_MS) continue;
          const key = this.editionKey(kind, now);
          if (rec.last?.[kind] === key) continue;
          // Tagesgrenze erreicht: Termin gilt als erledigt (sonst jede Minute ein neuer Versuch)
          if (this.enqueue(pid, kind, { key }) === 'limit') { rec.last = { ...(rec.last ?? {}), [kind]: key }; this.#save(pid); }
        }
        try { this.#events(pid, rec, prefs, now); } catch (e) { console.warn('[remarkable] Ereignisse:', e?.message); }
      }
    } catch (e) {
      console.warn('[remarkable] Zeitplan:', e?.message);
    }
    try { this.pump(); } catch (e) { console.warn('[remarkable] Warteschlange:', e?.message); }
  }

  /** Ereignis-Unterlagen eines Spielers einreihen (je Ereignis einmal; rec.seen merkt sich die letzten SEEN_MAX je Art) */
  #events(pid, rec, prefs, now) {
    const g = this.g, p = g.players.get(pid);
    if (!p) return;
    let dirty = false;
    const seen = (rec.seen ??= {});
    const fresh = (kind, id) => {
      const a = (seen[kind] ??= []);
      if (a.includes(id)) return false;
      a.push(id);
      if (a.length > SEEN_MAX) a.splice(0, a.length - SEEN_MAX);
      dirty = true;
      return true;
    };
    const watch = new Set(p.watch ?? []);
    // Börsenprospekt: neuer Börsengang in der Zeichnungsfrist – eingeschaltet oder Aktie auf der Merkliste
    for (const x of g.ipo?.pending ?? []) {
      if (!x?.id || (x.status && x.status !== 'signup') || x.closeDay < g.day) continue;
      if (!prefs.prospekt.on && !watch.has(x.symbol)) continue;
      if (fresh('prospekt', x.id)) this.enqueue(pid, 'prospekt', { key: this.refKey(x.symbol, now), ref: x.id });
    }
    // HV-Einladung: offene Versammlung, Spieler hält Aktien
    if (prefs.hv.on) {
      for (const m of g.agm?.open ?? []) {
        if (!m?.id || (m.endsAt && m.endsAt <= this.now()) || !(p.positions?.[m.symbol]?.qty > 0)) continue;
        if (fresh('hv', m.id)) this.enqueue(pid, 'hv', { key: this.refKey(m.symbol, now), ref: m.id });
      }
    }
    // Analystenmappe: Depotwerte am Vortag der Quartalszahlen
    if (prefs.mappe.auto) {
      for (const [sym, pos] of Object.entries(p.positions ?? {})) {
        const s = g.stocks?.get(sym);
        const day = s?.fund?.nextEarningsDay;
        if (!(pos?.qty > 0) || s?.kind !== 'stock' || s.delisted || !Number.isFinite(day) || day - g.day !== 1) continue;
        if (fresh('mappe', `${sym}:${day}`)) this.enqueue(pid, 'mappe', { key: this.refKey(sym, now), ref: sym });
      }
    }
    // Vorstandsmappe: neuer Quartalsbericht (wahlweise auch Monatszwischenstand) der eigenen Firma
    if (prefs.vorstand.on) {
      const pf = g.firm?.firmOf?.(pid);
      const last = pf && pf.status !== 'closed' ? (pf.monthly ?? []).at(-1) : null;
      if (last && (last.kind === 'q' || prefs.vorstand.monthly) && Number.isFinite(last.day) && last.day >= g.day - 3) {
        if (fresh('vorstand', `${pf.symbol}:${last.report}:${last.kind}:${last.day}`)) this.enqueue(pid, 'vorstand', { key: this.refKey(pf.symbol, now), ref: pf.symbol });
      }
    }
    if (dirty) this.#save(pid);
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
      eingeschaltet: Object.fromEntries(['abend', 'wochenbericht', 'prospekt', 'hv', 'vorstand'].map((k) => [k, by((r) => r.box && this.prefsOf(r)[k].on)]).concat([['mappeAuto', by((r) => r.box && this.prefsOf(r).mappe.auto)]])),
      tagesgrenze: this.dailyMax(null),
      geraete: Object.fromEntries(DEVICE_IDS.map((d) => [d, by((r) => r.box && (r.prefs?.dev ?? 'move') === d)])),
      warteschlange: this.queue.length, laeuft: !!this.busy,
      seitStart: { ...this.stats, fehlerArten: { ...this.stats.fehlerArten }, jeArt: { ...this.stats.jeArt } },
    };
  }
  diag() { return this.adminView(); }
}

function stateText(r) {
  if (r.state === 'abgelaufen') return 'Kopplung abgelaufen – bitte neu koppeln.';
  if (r.state === 'fehler') return `Letzte Übertragung fehlgeschlagen: ${kindText(r.err?.kind)}`;
  return 'Gekoppelt';
}
