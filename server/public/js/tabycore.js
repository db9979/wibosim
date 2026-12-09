// Taby-Anbindung ohne Oberfläche: MCP-Client über die lokale Brücke (taby-bridge.py), Texte für Erinnerungen und
// das Börsentagebuch, Dubletten-Gedächtnis, Drosselung und Zuordnung der Animationen. Kein DOM – auch in Node testbar.
import { num, int, eur, pct } from './util.js';
import { isPctAlert, alertLabel, fmtPct } from './pctalertcore.js';

export const DEFAULT_URL = 'http://127.0.0.1:43128';
export const PROTOCOL = '2025-06-18';
export const TOOLS = ['reminders_create', 'schedule_create', 'notes_create', 'tasks_create', 'animations_list', 'animations_play', 'device_status', 'time_context', 'agenda_query'];
export const FEATURES = {
  alerts: { label: 'Kursalarme', desc: 'Ausgelöster Kursalarm, Turbo nahe Knock-out, Margin-Warnung → sofort eine Erinnerung.' },
  dates: { label: 'Börsentermine', desc: 'Zahlen, Hauptversammlungen und Fälligkeiten deiner Werte (Depot, Merkliste) → Erinnerung mit Uhrzeit.' },
  anim: { label: 'Animationen', desc: 'Ausgeführte Order, Knock-out, Aufstieg in der Rangliste → Animation auf Taby (höchstens alle 20 s).' },
  watch: { label: 'Watchlist-Ereignisse', desc: 'Vorstandswechsel, Aktivisten, neuer Ausblick, Produkttermine deiner Watchlist- und Depotwerte → Erinnerung (wenn unter Benachrichtigungen bei „Watchlist & Depot“ der Weg Taby an ist).' },
  journal: { label: 'Börsentagebuch', desc: 'Nach Handelsschluss einmal am Tag eine Notiz mit Depotwert, Tages-G/V, Positionen, Rang und Orders.' },
};
export const ANIM_KINDS = { fill: 'Ausgeführte Order', ko: 'Knock-out', rank: 'Rangaufstieg' };
export const ANIM_GAP_MS = 20_000;

/** Kopplungscode vergleichbar machen (wie die Brücke): Großbuchstaben, nur Buchstaben und Ziffern */
export const normPair = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Brücken-Adresse prüfen: nur http(s) auf diesem Gerät (127.0.0.1, localhost, [::1]) */
export function normUrl(u) {
  try {
    const x = new URL(String(u ?? '').trim() || DEFAULT_URL);
    if (!['http:', 'https:'].includes(x.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(x.hostname)) return null;
    return `${x.protocol}//${x.host}`;
  } catch { return null; }
}

export class TabyError extends Error {
  constructor(message, { status = 0, code = 0, kind = 'taby' } = {}) { super(message); this.status = status; this.code = code; this.kind = kind; }
}

// ---------------------------------------------------------------- MCP-Client
/**
 * MCP über die Brücke: initialize → notifications/initialized → tools/call. Die Sitzung (Mcp-Session-Id) reicht die
 * Brücke durch; läuft sie ab (404), wird einmal neu verbunden.
 */
export class McpClient {
  /** @param {{url: string, pair: string, fetch?: typeof fetch, timeoutMs?: number, client?: {name: string, version: string}}} o */
  constructor(o) {
    this.url = normUrl(o.url) ?? DEFAULT_URL;
    this.pair = normPair(o.pair);
    this.fetch = o.fetch ?? ((...a) => globalThis.fetch(...a));
    this.timeoutMs = o.timeoutMs ?? 20_000;
    this.client = o.client ?? { name: 'WiBoSim', version: '1' };
    this.sid = null;
    this.server = null;
    this.toolList = null;
    this.seq = 1;
    this.initP = null;
  }

  async #http(path, { method = 'POST', body, headers = {} } = {}) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), this.timeoutMs) : null;
    let r;
    try {
      r = await this.fetch(`${this.url}${path}`, {
        method, mode: 'cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: ctl?.signal,
        headers: { 'X-Wibo-Pair': this.pair, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw new TabyError(e?.name === 'AbortError' ? 'Die Brücke antwortet nicht rechtzeitig.' : 'Brücke nicht erreichbar – läuft taby-bridge.py auf diesem Gerät? (Safari blockiert die Verbindung evtl., siehe Hinweis)', { kind: 'bridge' });
    } finally { if (timer) clearTimeout(timer); }
    let j = null;
    try { j = await r.json(); } catch { /* leer */ }
    return { status: r.status, sid: r.headers?.get?.('mcp-session-id') ?? null, j };
  }

  #check({ status, j }) {
    const err = j?.error;
    if (status >= 400 || err) {
      const msg = err?.message ? String(err.message) : `Brücke meldet HTTP ${status}`;
      throw new TabyError(msg, { status, code: err?.code ?? 0, kind: status === 401 ? 'pair' : status === 404 ? 'session' : status === 403 ? 'forbidden' : status === 429 ? 'rate' : 'taby' });
    }
    return j?.result;
  }

  async #rpc(method, params, { notify = false } = {}) {
    const body = { jsonrpc: '2.0', method, ...(notify ? {} : { id: this.seq++ }), ...(params ? { params } : {}) };
    const headers = { 'MCP-Protocol-Version': PROTOCOL, ...(this.sid ? { 'Mcp-Session-Id': this.sid } : {}) };
    const r = await this.#http('/mcp', { body, headers });
    if (r.sid) this.sid = r.sid;
    if (notify) { if (r.status >= 400) this.#check(r); return null; }
    return this.#check(r);
  }

  /** Sitzung aufbauen (einmal; parallele Aufrufe warten auf dieselbe) */
  ensure() {
    if (this.sid && this.server) return Promise.resolve(this.server);
    this.initP ??= (async () => {
      try {
        this.sid = null;
        const res = await this.#rpc('initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: this.client });
        this.server = res?.serverInfo ?? { name: 'Taby' };
        await this.#rpc('notifications/initialized', undefined, { notify: true });
        return this.server;
      } finally { this.initP = null; }
    })();
    return this.initP;
  }

  reset() { this.sid = null; this.server = null; this.toolList = null; }

  /** Werkzeug aufrufen; liefert das Ergebnis (content/structuredContent). Wirft TabyError. */
  async call(name, args = {}, retried = false) {
    await this.ensure();
    try {
      const res = await this.#rpc('tools/call', { name, arguments: args });
      if (res?.isError) throw new TabyError(resultText(res) || `Taby meldet einen Fehler bei ${name}.`, { kind: 'tool' });
      return res;
    } catch (e) {
      if (!retried && e instanceof TabyError && e.kind === 'session') { this.reset(); return this.call(name, args, true); }
      throw e;
    }
  }

  /** erlaubte Werkzeuge mit Eingabeschema (von der Brücke gefiltert) */
  async tools() {
    if (this.toolList) return this.toolList;
    await this.ensure();
    const res = await this.#rpc('tools/list', {});
    this.toolList = Object.fromEntries((res?.tools ?? []).map((t) => [t.name, t]));
    return this.toolList;
  }

  /** GET /status der Brücke (Taby verbunden?) */
  async status() {
    const r = await this.#http('/status', { method: 'GET' });
    if (r.status >= 400 || r.j?.error) this.#check(r);
    if (!r.j?.ok) throw new TabyError('Unerwartete Antwort der Brücke.', { status: r.status, kind: 'bridge' });
    return r.j;
  }
}

// ---------------------------------------------------------------- Ergebnisse & Argumente
export function resultText(res) {
  return (res?.content ?? []).filter((c) => c?.type === 'text').map((c) => c.text).join('\n').trim();
}
/** Nutzdaten eines Werkzeug-Ergebnisses: structuredContent, sonst JSON im Text, sonst der Text */
export function resultData(res) {
  let d;
  if (res?.structuredContent !== undefined) d = res.structuredContent;
  else { const t = resultText(res); try { d = JSON.parse(t); } catch { d = t || null; } }
  // Taby verpackt Antworten als {status: 'success', data: {...}}
  if (d && typeof d === 'object' && !Array.isArray(d) && typeof d.status === 'string' && d.data !== undefined) return d.data;
  return d;
}

const SYN = {
  title: ['title', 'name', 'summary', 'subject', 'text'],
  text: ['notes', 'body', 'content', 'markdown', 'text', 'description', 'details', 'message'],
  due: ['due', 'due_at', 'dueAt', 'due_date', 'dueDate', 'remind_at', 'remindAt', 'datetime', 'date_time', 'date', 'at', 'when', 'time', 'start'],
  id: ['animation_id', 'animationId', 'id', 'animation', 'name'],
};
/**
 * Unsere Werte auf das Eingabeschema des Taby-Werkzeugs abbilden (Feldnamen sind dort frei gewählt).
 * Ohne Schema gehen die Werte unter ihren eigenen Namen raus.
 * @param {any} schema inputSchema @param {Record<string, any>} vals z. B. {title, text, due}
 */
export function fitArgs(schema, vals) {
  const props = schema?.properties && typeof schema.properties === 'object' ? schema.properties : null;
  const tz = vals.tz ?? null;
  const clean = Object.fromEntries(Object.entries(vals).filter(([k, v]) => k !== 'tz' && v !== undefined && v !== null && v !== ''));
  if (!props || !Object.keys(props).length) return clean;
  const out = {};
  const used = new Set();
  const where = {};
  for (const [k, v] of Object.entries(clean)) {
    const cand = [...(SYN[k] ?? []), k].find((n) => Object.hasOwn(props, n) && !used.has(n));
    if (!cand) continue;
    used.add(cand);
    where[k] = cand;
    out[cand] = v;
  }
  // Zeitpunkt als Objekt {localDate, localTime, timeZone} (so will es Taby)
  if (where.due) {
    const sp = props[where.due];
    if (sp?.type === 'object' && sp.properties?.localDate && sp.properties?.localTime) {
      const m = String(clean.due).match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
      if (m) out[where.due] = { localDate: m[1], localTime: m[2], ...(sp.properties.timeZone ? { timeZone: tz || 'Europe/Berlin' } : {}) };
      else delete out[where.due];
    }
  }
  const lim = (n, v) => { const max = props[n]?.maxLength; return Number.isFinite(max) && v.length > max ? `${v.slice(0, max - 1)}…` : v; };
  // nur ein Textfeld vorhanden: Titel und Text zusammenführen statt etwas wegzulassen
  if (clean.title && clean.text && where.title && !where.text) out[where.title] = `${clean.title} – ${clean.text}`;
  if (clean.title && clean.text && where.text && !where.title) out[where.text] = `# ${clean.title}\n\n${clean.text}`;
  for (const n of Object.keys(out)) if (typeof out[n] === 'string') out[n] = lim(n, out[n]);
  // Pflichtfeld „Text“ ohne Gegenstück: Titel nehmen
  for (const r of schema.required ?? []) if (!(r in out) && SYN.text.includes(r) && clean.title) out[r] = lim(r, clean.title);
  // übrige Pflichtfelder mit ihrem Vorgabewert füllen (z. B. target/durationSeconds bei Animationen)
  for (const r of schema.required ?? []) if (!(r in out) && props[r]?.default !== undefined) out[r] = props[r].default;
  return out;
}

// ---------------------------------------------------------------- Animationen
const ANIM_DE = {
  trophy: 'Pokal', thumbs_up: 'Daumen hoch', wow: 'Wow', yeah: 'Yeah', confirmation: 'Bestätigt', task_completed: 'Erledigt',
  perfect_day_01: 'Perfekter Tag 1', perfect_day_02: 'Perfekter Tag 2', perfect_day_03: 'Perfekter Tag 3', perfect_day_01_simple: 'Perfekter Tag (schlicht)',
  disappointed: 'Enttäuscht', hello_disappointed: 'Enttäuscht winken', angry_01_loop: 'Wütend 1', angry_02_loop: 'Wütend 2', dizzy_loop: 'Schwindelig',
  no: 'Nein', blush: 'Erröten', love_01: 'Herzen', boxing: 'Boxen', basketball_dunk: 'Korbleger', basketball_throw: 'Korbwurf', f1_car: 'Rennwagen',
  flower_grow: 'Blume wächst', fishing_long: 'Angeln', day_planned: 'Tag geplant', review: 'Prüfen', searching_loop: 'Suchen',
};
const animName = (id) => ANIM_DE[id] ?? id.replace(/_(loop|in|\d+)$/g, '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
/** Liste aus animations_list vereinheitlichen → [{id, name, desc}] */
export function animationList(data) {
  const arr = Array.isArray(data) ? data : Array.isArray(data?.animations) ? data.animations : Array.isArray(data?.animationIds) ? data.animationIds : Array.isArray(data?.items) ? data.items : [];
  return arr.map((a) => (typeof a === 'string' ? { id: a, name: animName(a), desc: '' } : { id: String(a?.id ?? a?.name ?? ''), name: String(a?.name ?? a?.title ?? a?.id ?? ''), desc: String(a?.description ?? a?.desc ?? '') }))
    .filter((a) => a.id).slice(0, 200);
}
const KEYS = {
  fill: ['thumbs_up', 'yeah', 'wow', 'konfetti', 'confetti', 'erfolg', 'success', 'jubel', 'celebrat', 'party', 'feier', 'happy', 'freude', 'yay', 'coin', 'money', 'geld', 'check', 'ok', 'like', 'thumb', 'daumen'],
  ko: ['disappointed', 'dizzy', 'traurig', 'sad', 'fehler', 'error', 'fail', 'verlust', 'alarm', 'warn', 'schock', 'shock', 'crash', 'explos', 'oops', 'cry', 'wein', 'angry', 'boom'],
  rank: ['pokal', 'trophy', 'sieg', 'win', 'aufstieg', 'rocket', 'rakete', 'star', 'stern', 'krone', 'crown', 'feuerwerk', 'firework', 'level', 'medal', 'medaille', 'champion'],
};
/** passende Animation je Anlass vorschlagen (Schlüsselwörter in id/Name/Beschreibung), sonst die erste */
export function pickAnimations(list) {
  const out = {};
  for (const [kind, words] of Object.entries(KEYS)) {
    let best = null, score = 0;
    for (const a of list) {
      const hay = `${a.id} ${a.name} ${a.desc}`.toLowerCase();
      const s = words.reduce((n, w, i) => n + (hay.includes(w) ? words.length - i : 0), 0);
      if (s > score) { score = s; best = a; }
    }
    out[kind] = best?.id ?? list[0]?.id ?? '';
  }
  return out;
}

// ---------------------------------------------------------------- Drosselung & Dubletten
/** true, wenn seit dem letzten erlaubten Aufruf mindestens `ms` vergangen sind */
export function createThrottle(ms, now = () => Date.now()) {
  let last = -Infinity;
  return () => { const t = now(); if (t - last < ms) return false; last = t; return true; };
}

/** Gedächtnis gesendeter Kennungen (z. B. im localStorage), begrenzt auf die jüngsten `cap` Einträge */
export function createSentSet(load, save, cap = 400) {
  let ids = [];
  try { const v = load(); if (Array.isArray(v)) ids = v.filter((x) => typeof x === 'string').slice(-cap); } catch { /* leer */ }
  const set = new Set(ids);
  return {
    has: (id) => set.has(id),
    add(id) {
      if (set.has(id)) return false;
      set.add(id); ids.push(id);
      while (ids.length > cap) set.delete(ids.shift());
      try { save(ids); } catch { /* egal */ }
      return true;
    },
    size: () => set.size,
  };
}

// ---------------------------------------------------------------- Zeit
/** Zeitpunkt als ISO 8601 mit Versatz in einer Zeitzone (z. B. 2026-12-04T09:00:00+01:00); ohne gültige Zone: Gerätezeit */
export function isoInZone(ts, tz) {
  const pad = (n) => String(Math.trunc(Math.abs(n))).padStart(2, '0');
  let p = null;
  try {
    if (tz) {
      p = {};
      for (const x of new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ts))) {
        if (x.type !== 'literal') p[x.type] = Number(x.value);
      }
    }
  } catch { p = null; }
  if (!p) {
    const d = new Date(ts);
    p = { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds() };
  }
  const off = Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ts / 1000) * 1000) / 60_000);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}${off < 0 ? '-' : '+'}${pad(off / 60)}:${pad(off % 60)}`;
}
/** Zeitzone aus time_context lesen (verschiedene mögliche Feldnamen); sonst null */
export function zoneOf(data) {
  const z = data && typeof data === 'object' ? data.timezone ?? data.timeZone ?? data.time_zone ?? data.tz ?? data.zone ?? null : null;
  if (typeof z !== 'string') return null;
  try { new Intl.DateTimeFormat('en', { timeZone: z }); return z; } catch { return null; }
}
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const two = (n) => String(n).padStart(2, '0');
/** kurze Uhrzeit für Texte: „Fr 04.12. 09:15“ – in der Zeitzone von Taby, sonst Gerätezeit */
export function shortWhen(ts, tz = null) {
  const m = isoInZone(ts, tz).match(/^(\d+)-(\d+)-(\d+)T(\d+):(\d+)/);
  const wd = WD[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()];
  return `${wd} ${m[3]}.${m[2]}. ${m[4]}:${m[5]}`;
}

// ---------------------------------------------------------------- Texte: Kursalarme
const px = (x) => `${num(x)} €`;
export function alertReminder(m) {
  const up = m.dir === 'above';
  // Prozent-Alarm: Marke in Prozent nennen („±8 % seit Kauf“, „Tagesbewegung über 5 %“), nicht den errechneten Euro-Kurs
  if (isPctAlert(m) && Number.isFinite(Number(m.pct))) {
    const label = alertLabel({ mode: m.mode, pct: Number(m.pct), dir: m.pdir ?? 'both' });
    const mv = Number.isFinite(Number(m.move)) ? `${m.move >= 0 ? '+' : '−'}${fmtPct(Math.round(Math.abs(m.move) * 10) / 10)} %` : null;
    const what = m.mode === 'day' ? (mv ? `${mv} heute` : 'Tagesbewegung') : (mv ? `${mv} seit Kauf` : 'seit Kauf');
    return { id: `alert:${m.symbol}:${m.mode}:${m.pct}:${m.dir}`, title: `WiBoSim: ${m.symbol} ${what} – jetzt ${px(m.price)}`,
      text: `Kursalarm ausgelöst (${label}): ${m.symbol} steht ${what} (aktuell ${px(m.price)}).${m.note ? ` Notiz: ${String(m.note).slice(0, 120)}` : ''}` };
  }
  return { id: `alert:${m.symbol}:${m.target}:${m.dir}`, title: `WiBoSim: ${m.symbol} ${up ? '≥' : '≤'} ${px(m.target)} – jetzt ${px(m.price)}`,
    text: `Kursalarm ausgelöst: ${m.symbol} ist ${up ? 'über' : 'unter'} ${px(m.target)} ${up ? 'gestiegen' : 'gefallen'} (aktuell ${px(m.price)}).${m.note ? ` Notiz: ${String(m.note).slice(0, 120)}` : ''}` };
}
/** Firmenereignis der Watchlist (Posteingang/Hinweis kind „watch“, watchalerts.js) → Erinnerung; Dubletten über die Meldungs-Id */
export function watchReminder(item) {
  if (!item || item.kind !== 'watch') return null;
  const key = item.id ?? `${item.action?.symbol ?? ''}:${String(item.title ?? '').slice(0, 60)}`;
  return { id: `watch:${key}`, title: `WiBoSim: ${String(item.title ?? 'Watchlist-Ereignis')}`.replace(/\s+/g, ' ').slice(0, 120), text: String(item.text ?? '').slice(0, 400) };
}
/** Turbos mit weniger als `limit` Abstand zur Knock-out-Schwelle (Hauptdepot) */
export function koNear(portfolio, limit = 0.03) {
  return (portfolio?.derivs ?? []).filter((d) => (d.kind === 'long' || d.kind === 'short') && Number.isFinite(d.dist) && d.dist < limit && d.qty > 0);
}
export function koNearReminder(d, day) {
  const u = d.u === 'WIBO10' ? 'WIBO 10' : d.u;
  return { id: `konear:${d.id}:${day ?? ''}`, title: `WiBoSim: ${u} nahe Knock-out (${num((d.dist ?? 0) * 100, 1)} %)`,
    text: `${d.name ?? 'Turbo'}: Schwelle ${num(d.ko ?? d.strike)}, Abstand nur noch ${num((d.dist ?? 0) * 100, 1)} %. ${int(d.qty)} Stück im Depot – absichern oder verkaufen?` };
}
export function marginReminder(m, day, call = false) {
  if (call) return { id: `margincall:${day ?? ''}:${String(m.text ?? '').slice(0, 40)}`, title: 'WiBoSim: Margin Call', text: String(m.text ?? 'Margin Call – Positionen werden glattgestellt.').slice(0, 400) };
  const u = Math.round((m.usage ?? 0) * 100);
  return { id: `margin:${day ?? ''}:${Math.floor(u / 10)}`, title: `WiBoSim: Margin-Auslastung ${u} %`, text: `Margin-Auslastung ${u} %. Short-Positionen reduzieren, sonst droht ein Margin Call.` };
}

// ---------------------------------------------------------------- Texte: Termine
const DATE_KINDS = { earnings: 'Quartalszahlen', agm: 'Hauptversammlung', expiry: 'Fälligkeit' };
/**
 * Termine der eigenen Werte, für die eine Erinnerung fällig ist.
 * @param {{items: any[]}} cal Kalender vom Server @param {{symbols: Set<string>, now: number, horizonMs: number, max?: number}} o
 */
export function pickDates(cal, { symbols, now, horizonMs, max = 6 }) {
  return (cal?.items ?? [])
    .filter((i) => DATE_KINDS[i.kind] && Number.isFinite(i.ts) && i.ts > now && i.ts <= now + horizonMs && (i.kind === 'expiry' || (i.symbol && symbols.has(i.symbol))))
    .sort((a, b) => a.ts - b.ts)
    .slice(0, max)
    .map((i) => ({ ...i, key: `date:${i.kind}:${i.symbol ?? ''}:${String(i.title ?? '').slice(0, 60)}:${Math.round(i.ts / 60_000)}` }));
}
/**
 * Erinnerung zu einem Termin. `skew` = Serverzeit − Gerätezeit (ms), `tz` aus time_context.
 * Zahlen erinnern 15 Minuten vorher, Hauptversammlungen 30 Minuten vor Abstimmungsende, Fälligkeiten zum Tagesbeginn.
 */
export function dateReminder(item, { skew = 0, tz = null, now = Date.now(), turbo = false } = {}) {
  const real = item.ts - skew;
  const lead = item.kind === 'agm' ? 30 * 60_000 : item.kind === 'earnings' ? 15 * 60_000 : 0;
  const at = Math.max(now + 60_000, real - (turbo ? Math.min(lead, 60_000) : lead));
  const what = DATE_KINDS[item.kind] ?? 'Termin';
  const title = `WiBoSim: ${item.kind === 'agm' ? `HV ${item.symbol ?? ''} – Abstimmung endet` : item.kind === 'expiry' ? String(item.title ?? what) : `${what} ${item.symbol ?? ''}`}`.replace(/\s+/g, ' ').trim();
  const hint = turbo ? ' Turbo-Modus: ein Handelstag dauert nur Minuten – die Uhrzeit ist die reale Zeit auf deinem Gerät.' : '';
  const text = `${item.title ?? what}${item.detail ? ` – ${item.detail}` : ''}. Termin: ${shortWhen(real, tz)}${Number.isFinite(item.dayIn) && item.dayIn > 0 ? ` (in ${item.dayIn} Handelstag${item.dayIn === 1 ? '' : 'en'})` : ''}.${hint}`;
  return { id: item.key, title: title.slice(0, 120), text: text.slice(0, 600), due: isoInZone(at, tz), at };
}

// ---------------------------------------------------------------- Börsentagebuch
const ORDER_SIDE = { buy: 'Kauf', sell: 'Verkauf' };
/**
 * Markdown-Notiz für den Handelstag. Titel mit Datum des Handelstags; im Turbo-Modus (viele Handelstage je
 * Kalendertag) bleibt es bei „Tag N“.
 * @param {{player: string, day: number|string, season?: number, portfolio: any, fills?: any[], date?: number, turbo?: boolean}} o
 */
export function journalNote({ player, day, season, portfolio: p, fills = [], date = Date.now(), turbo = false }) {
  const pos = [...(p?.positions ?? [])].filter((x) => Number.isFinite(x.dayChange));
  pos.sort((a, b) => b.dayChange - a.dayChange);
  const best = pos[0], worst = pos.length > 1 ? pos[pos.length - 1] : null;
  const rank = p?.rank?.rank ? `${int(p.rank.rank)} von ${int(p.rank.of)}` : 'noch nicht gewertet';
  const sign = (x) => (x > 0 ? '+' : x < 0 ? '−' : '±');
  const money = (x) => `${sign(x)}${eur(Math.abs(x))}`.replace(/ /g, ' ');
  const posLine = (x) => `**${x.symbol}** ${pct(x.dayChange).replace(/ /g, ' ')} heute · ${int(Math.abs(x.qty))} Stück${x.short ? ' (short)' : ''} · G/V gesamt ${money(x.pnl ?? 0)}`;
  const d = new Date(date);
  const dateStr = `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`;
  const lines = [
    turbo ? `# Börsentagebuch – Handelstag ${day}${season ? ` (Saison ${season})` : ''}`
      : `# Börsentagebuch – ${WD[d.getDay()]} ${dateStr}${season ? ` (Saison ${season})` : ''}`,
    '',
    `${WD[d.getDay()]} ${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()} · Spieler: ${player}`,
    '',
    '| Kennzahl | Wert |',
    '| --- | --- |',
    `| Depotwert | ${eur(p?.equity).replace(/ /g, ' ')} |`,
    `| Tages-G/V | ${money(p?.dayPnL ?? 0)} (${pct(p?.dayPnLPct ?? 0).replace(/ /g, ' ')}) |`,
    `| Rendite seit Saisonstart | ${pct(p?.returnPct ?? 0).replace(/ /g, ' ')} |`,
    `| Rang | ${rank} |`,
    '',
    '## Positionen',
    best ? `- Beste: ${posLine(best)}` : '- Keine offenen Positionen.',
    ...(worst ? [`- Schlechteste: ${posLine(worst)}`] : []),
    '',
    `## Orders des Tages (${fills.length})`,
    ...(fills.length ? fills.slice(0, 30).map((f) => `- ${two(new Date(f.ts).getHours())}:${two(new Date(f.ts).getMinutes())} ${ORDER_SIDE[f.side] ?? f.side} ${int(f.qty)} ${f.symbol} zu ${num(f.price)} €${f.realized ? ` · realisiert ${money(f.realized)}` : ''}`) : ['- Heute keine Ausführungen.']),
    ...(fills.length > 30 ? [`- … und ${fills.length - 30} weitere`] : []),
    '',
    '_Automatisch erstellt von WiBoSim (Spielgeld, fiktive Börse)._',
  ];
  return { title: turbo ? `WiBoSim Börsentagebuch – Tag ${day}` : `WiBoSim Börsentagebuch – ${dateStr}`, text: lines.join('\n') };
}
