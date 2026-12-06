// E-Ink-Infomonitor (Xteink X3 mit eigener Firmware, firmware/xteink-x3): Kopplung, Lese-Schlüssel, Bilder je Seite,
// Taktung nach Börsenzeit, Geräteliste für Spieler und Spielleitung. Der Server rendert, das Gerät zeigt nur an.
//
// Kopplung:
//   1. Gerät: start() → Geräte-ID, Geräte-Geheimnis (nur einmal im Klartext) und 6-stelliger Code (10 Minuten gültig).
//      Offene Kopplungen liegen nur im Speicher (nach einem Neustart des Servers beginnt das Gerät einfach neu).
//   2. Spieler gibt den Code im Spiel ein: pair() bindet das Gerät an ihn (höchstens MAX_DEVICES je Spieler).
//   3. Gerät fragt mit ID + Geheimnis nach: poll() gibt einmal den Lese-Schlüssel aus („wbd_…“). Gespeichert werden
//      Geheimnis und Schlüssel nur als SHA-256-Hash. Der Schlüssel öffnet ausschließlich /api/device/* – er ist weder ein
//      Sitzungstoken (auth.js) noch ein MCP-Schlüssel (apikeys.js) und kann nichts verändern.
// Speicher: Tabelle eink_devices (store.js), Nutzungszähler gebündelt höchstens alle 60 s geschrieben.
//
// Ab Firmware 1.3.0 (Gerätediagnose, docs/INFOMONITOR.md):
//   - Kennwerte bei jedem Abruf (Kopfzeilen X-Diag, X-Keys): Akku (Spannung, Strom, Temperatur), Zeiten, freier Speicher,
//     Ruhespannungen und Tastendrücke mit Spannungen der Tastenleitern → d.kv, d.keys (Einmessen aus der Ferne)
//   - Selbsttest-Berichte (POST /api/device/report) → d.reports (die letzten REPORT_MAX); die WLAN-Kennung (SSID) wird
//     nie im Klartext gespeichert, nur als Hash und kurzer Hinweis
//   - Geräte-Einstellungen d.opt (Teilaktualisierung, Diashow am Netzteil, Akku-Warnung, Graustufen erlaubt) → Kopfzeile
//     X-Config; Meldung im Band → X-Note
//   - Update-Verlauf d.ota: ausgeliefertes Update, Fehlschläge, Rückfall (X-Rollback) → kein erneutes Angebot dieser Version,
//     Meldung an den Spieler; Akku-Warnung als Push (Kategorie „einkdev“)
// Ab Firmware 1.3.1 (Tasten, eink/keys.js):
//   - X-Keys meldet jede deutliche Abweichung einer Tastenleiter mit mV und Rohwert beider Leitern, USB und Light-Sleep –
//     auch ohne erkannte Taste; X-Diag dazu Ruhewerte als Rohwert, wirksame „frei ab“-Grenzen und Stand der Tastentabelle
//   - Tasten einmessen: Spieler stößt an (d.keyCalReq → X-Config kc=1), Gerät misst und meldet (POST /api/device/keycal)
//     → d.keyTab {rev, keys, free}; Zuordnung je Taste, Fern-Schwellen und Zurücksetzen im Spiel → X-Config kt=…
import { randomBytes, randomInt, createHash, timingSafeEqual } from 'node:crypto';
import { tokenHash } from '../auth.js';
import { cleanText, uid } from '../util.js';
import { tzParts, isTradingDate, zonedTs } from '../calendar.js';
import { PAGES, PAGE_IDS, pageSvg, setupSvg, withNotes, noteIdsOf, OPTIONAL_PAGES, NIGHT_PAGE } from './pages.js';
import { visiblePages } from './livepages.js';
import { awardDue, awardShown, AWARD_PAGE } from './morepages.js';
import { BATT_STEP_MIN, BATT_DAYS, recordBattery, noteUse, akkuView } from './akku.js';
import { markShown, urgentWaiting } from './notes.js';
import { VERSION_RE } from './firmware.js';
import { renderAll, encode, unpack2 } from './render.js';
import { cmpVersion } from './firmware.js';
import { normTable, keyTabHeader, nextRev, KEY_ACTS, KEYCAL_REQ_MS } from './keys.js';

export const KEY_PREFIX = 'wbd_';
export const KEY_RE = /^wbd_[A-Za-z0-9_-]{40}$/;
export const SECRET_RE = /^[A-Za-z0-9_-]{43}$/;
export const ID_RE = /^d_[0-9a-f]{12}$/;
export const MAX_DEVICES = 5;
export const CODE_MS = 10 * 60_000;
export const MAX_PENDING = 500;
export const REFRESH_MODES = { boerse: 'Nach Börsenzeit (empfohlen)', akku: 'Akku schonen', m15: 'Alle 15 Minuten', h1: 'Stündlich' };
/**
 * Nachtruhe (ganze Stunden, Ortszeit des Spiels): in dieser Zeit holt das Gerät kein Bild, der Server liefert beim letzten Abruf
 * davor das Nachtbild (Morgen-Briefing mit „Nachtruhe bis 7:00“) und lässt es bis zum Ende schlafen (höchstens bis zur Vorbörse).
 * Vorgabe 22–7; eigene Zeiten als {from, to}.
 */
export const NIGHT_PRESETS = { aus: null, '22-7': { from: 22, to: 7 }, '23-6': { from: 23, to: 6 } };
export const NIGHT_DEFAULT = '22-7';
export const NIGHT_LABELS = { aus: 'Aus', '22-7': '22 bis 7 Uhr', '23-6': '23 bis 6 Uhr', eigene: 'Eigene Zeiten' };
/** Wochenende und Feiertage im Modus „Akku schonen“: Bilder um diese Uhrzeiten */
export const AKKU_SLOTS = [8, 13, 18];
/** Höchstalter eines Bilds, das wegen unwesentlicher Änderungen nicht neu gesendet wurde (Handel / sonst) */
/** Takte, bei denen jeder Abruf ein neues Bild mit der Abrufzeit liefert (kein 304 bei ruhigem Markt) */
export const FIXED_MODES = ['m15', 'h1'];
export const MAX_AGE_TRADING = 30 * 60_000, MAX_AGE_QUIET = 2 * 3_600_000;
/** Akku-Verlauf je Gerät: höchstens ein Punkt je Stunde, 30 Tage (akku.js) */
export { BATT_STEP_MIN, BATT_DAYS };
export const FORMATS = ['planes', 'bw', 'gray2', 'png'];
/** Zurück zu Seite 1 nach so vielen Sekunden ohne Tastendruck (0 = nie); Kopfzeile X-Home, ab Firmware 1.1.2 */
export const HOME_MODES = { m10: { label: 'Nach 10 Minuten zurück zu Seite 1', secs: 600 }, h1: { label: 'Nach 1 Stunde zurück zu Seite 1', secs: 3600 }, nie: { label: 'Gewählte Seite bleibt stehen', secs: 0 } };
export const OTA_MIN_BATTERY = 30;   // wie WIBO_OTA_MIN_BATTERY in der Firmware
/** Geräte-Einstellungen (je Gerät, im Spiel unter Einstellungen › Infomonitor › Gerät): Vorgaben sind die sicheren Werte */
export const OPT_DEFAULT = Object.freeze({ partial: false, fullEvery: 10, slide: false, slideMin: 2, lowBatt: 15, gray: true });
export const OPT_LIMITS = { fullEvery: [2, 50], slideMin: [1, 30] };
export const LOW_BATT_STEPS = [0, 10, 15, 20, 25, 30];   // 0 = keine Akku-Warnung
export const SLIDE_STEPS = [1, 2, 5, 10, 15, 30];
/** Akku kritisch: das Gerät zeigt „Bitte laden“ und schläft bis zum Einschaltknopf (X-Config bc) */
export const BATT_CRIT = 5;
/** so viele Selbsttest-Berichte und Tastendrücke je Gerät aufheben */
export const REPORT_MAX = 5, KEYS_MAX = 60, EVENTS_MAX = 12, ACTS_MAX = 30;
/** ein ausgeliefertes Update, nach dem sich das Gerät so oft mit der alten Version meldet, gilt als fehlgeschlagen */
export const OTA_MAX_FAILS = 2;
export const optOf = (d) => ({ ...OPT_DEFAULT, ...(d?.opt ?? {}) });
/** X-Config für die Firmware ab 1.3.0: pu (Teilaktualisierung), pf (voll alle N), ss (Diashow, Minuten, 0 = aus), bc, g */
/** ab 1.3.1 dazu: kt (Tastentabelle, sobald der Server eine kennt) und kc=1 (bitte Tasten einmessen) – ältere Firmware ignoriert sie */
export function configHeader(d, now = Date.now()) {
  const o = optOf(d);
  const kt = keyTabHeader(d?.keyTab);
  const kc = keyCalPending(d, now);
  return `pu=${o.partial ? 1 : 0};pf=${o.fullEvery};ss=${o.slide ? o.slideMin : 0};bc=${BATT_CRIT};g=${o.gray ? 1 : 0}${kt ? `;${kt}` : ''}${kc ? ';kc=1' : ''}`;
}
/** wartet eine Bitte ums Einmessen der Tasten auf das Gerät? (verfällt nach KEYCAL_REQ_MS) */
export const keyCalPending = (d, now = Date.now()) => Number.isFinite(d?.keyCalReq) && now - d.keyCalReq < KEYCAL_REQ_MS;
const DIAG_KEYS = {
  mv: [0, 6000], ma: [-5000, 5000], tc: [-2730, 1500], hk: [0, 400], wm: [0, 600_000], fm: [0, 600_000], dm: [0, 600_000], am: [0, 3_600_000], i1: [-1, 4000], i2: [-1, 4000], rr: [0, 30], pn: [0, 255], pb: [0, 1], gl: [0, 9], ch: [0, 1], ob: [0, 9],
  // ab 1.3.1: Ruhewerte als Rohwert, „frei ab“ je Leiter, Tastentabelle (Stand, Anzahl, unbestätigt), Light-Sleep, USB
  r1: [-1, 4095], r2: [-1, 4095], f1: [0, 3300], f2: [0, 3300], kr: [0, 65535], kn: [0, 6], kp: [0, 1], ls: [0, 1], us: [0, 1],
  // ab 1.3.2: Zeit vom letzten Tastendruck bis zum Bild (ms), Sammelabruf genutzt, gültige Seiten im Flash, Teilaktualisierung für das Zustandsfeld
  fi: [0, 600_000], sb: [0, 1], cv: [0, 12], zf: [0, 1],
};
/** X-Diag „mv=4012;ma=-12;…“ → Zahlen (unbekannte Schlüssel und Unsinn fallen weg) */
export function parseDiag(h) {
  const out = {};
  for (const part of String(h ?? '').slice(0, 600).split(';')) {
    const [k, v] = part.split('=');
    const lim = DIAG_KEYS[k?.trim()];
    const n = Number(v);
    if (lim && v !== undefined && v.trim() !== '' && Number.isFinite(n)) out[k.trim()] = Math.max(lim[0], Math.min(lim[1], Math.round(n)));
  }
  return out;
}
/**
 * X-Keys → [{k, l1, l2, …}] (N Weiter, P Zurück, R Neu laden, E Einschaltknopf, - keine Taste erkannt).
 * Bis 1.3.0 „N1110/2950“ (mV beider Leitern). Ab 1.3.1 „N2942/5/3650/8/1/-1“: dazu Rohwerte r1/r2, Bits (1 USB angeschlossen,
 * 2 kurz vorher Light-Sleep, 4 eingemessene Tasten aktiv) und Nummer der eingemessenen Taste ix (-1 = keine).
 */
export function parseKeys(h) {
  const out = [];
  for (const part of String(h ?? '').slice(0, 800).split(',')) {
    const m = /^([NPRE-])(-?\d{1,4})\/(-?\d{1,4})(?:\/(-?\d{1,4})\/(-?\d{1,4})\/([0-7])\/(-?\d))?$/.exec(part.trim());
    if (!m || out.length >= 12) continue;
    const k = { k: m[1], l1: Number(m[2]), l2: Number(m[3]) };
    if (m[4] !== undefined) {
      const fl = Number(m[6]);
      Object.assign(k, { r1: Math.max(-1, Math.min(4095, Number(m[4]))), r2: Math.max(-1, Math.min(4095, Number(m[5]))), usb: !!(fl & 1), light: !!(fl & 2), tab: !!(fl & 4), ix: Math.max(-1, Math.min(5, Number(m[7]))) });
    }
    out.push(k);
  }
  return out;
}
/**
 * X-Acts (ab Firmware 1.3.2): was aus jedem Tastendruck wurde. Je Eintrag „A/H/Q/ms/l1/l2“:
 *   A Aktion: N Weiter, P Zurück, R alles neu laden, W Einschaltknopf weckt aus dem Tiefschlaf, O anderes (Selbsttest, Meldung)
 *   H Übernahme: S kurz, L lang (waitPress), Q während Laden/Zeichnen gedrückt (Warteschlange), W Wecken;
 *     verworfen: D Warteschlange voll, B Entprellen gescheitert (ms = Anzahl)
 *   Q Bildquelle: F Flash (frische Kopie), A ältere Kopie aus dem Flash sofort, danach Netz, N Netz, U schon angezeigt bzw.
 *     unverändert, Z übersprungen (weitergeblättert, nur die Endseite gezeichnet), X kein Bild (Fehler), - nichts zu zeichnen
 *   ms vom Druck (bei Q: von der Übernahme) bis zum fertigen Bild; l1/l2 Spannungen des Drucks (-1 = unbekannt)
 */
export const ACT_TEXT = Object.freeze({
  a: { N: 'Weiter', P: 'Zurück', R: 'Neu laden', W: 'Wecken', O: 'Anderes' },
  how: { S: 'kurz', L: 'lang', Q: 'gemerkt (während Laden/Zeichnen)', W: 'weckt', D: 'verworfen: Warteschlange voll', B: 'verworfen: Entprellen' },
  src: { F: 'aus dem Flash', A: 'alte Kopie aus dem Flash, dann Netz', N: 'aus dem Netz', U: 'unverändert', Z: 'übersprungen', X: 'kein Bild (Fehler)', '-': 'ohne Bild' },
});
export function parseActs(h) {
  const out = [];
  for (const part of String(h ?? '').slice(0, 800).split(',')) {
    const m = /^([NPRWO])\/([SLQWDB])\/([FANUZX-])\/(\d{1,6})\/(-?\d{1,4})\/(-?\d{1,4})$/.exec(part.trim());
    if (!m || out.length >= 16) continue;
    out.push({ a: m[1], how: m[2], src: m[3], ms: Number(m[4]), l1: Number(m[5]), l2: Number(m[6]) });
  }
  return out;
}
/** kurzer Text „Weiter, kurz – aus dem Flash in 3,1 s“ (Spalte „Wirkung“) */
export function actText(x) {
  if (x.how === 'D' || x.how === 'B') return `${ACT_TEXT.how[x.how]} (${x.ms}×)`;
  const sec = x.ms > 0 ? ` in ${(x.ms / 1000).toFixed(1).replace('.', ',')} s` : '';
  return `${ACT_TEXT.a[x.a] ?? x.a}, ${ACT_TEXT.how[x.how] ?? x.how} – ${ACT_TEXT.src[x.src] ?? x.src}${x.src === 'Z' || x.src === '-' ? '' : sec}`;
}
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : null; };
/** WLAN-Kennung nie im Klartext: Hash (je Gerät gesalzen) und Hinweis „Z… (7 Zeichen)“ für den Spieler */
const ssidHash = (id, ssid) => sha(`${id}|${ssid}`).slice(0, 8);
const ssidHint = (ssid) => (ssid ? `${[...ssid][0]}… (${[...ssid].length} Zeichen)` : '');

/** so lange nach dem angekündigten nächsten Abruf gilt ein Gerät noch als „an“ (WLAN-Versuche, Uhrabweichung) */
const POWER_GRACE_MS = 15 * 60_000;
/** Spielraum für „wach“ über die Wachzeit der Firmware hinaus (Zeichnen, Nachladen) */
const AWAKE_SLACK_MS = 15_000;
/** WLAN-Stärke (dBm) → kurzer Text für die Fußzeile */
export const wifiText = (rssi) => (!Number.isFinite(rssi) || rssi >= 0 ? null : rssi >= -60 ? 'WLAN gut' : rssi >= -72 ? 'WLAN mittel' : 'WLAN schwach');
/**
 * Ausrichtung am Gerät (die Firmware dreht/spiegelt/invertiert selbst, ab Firmware 1.1.0; Kopfzeile X-Orient).
 * Vorgabe nach Rückmeldung vom X3: ohne Korrektur erscheint das Bild gedreht, gespiegelt und mit vertauschten Farben.
 */
export const ORIENT_DEFAULT = Object.freeze({ turn: true, mirror: true, invert: true });
export const orientOf = (d) => ({ ...ORIENT_DEFAULT, ...(d?.orient ?? {}) });
/** Bits für die Firmware in Panel-Richtung: 1 = Spalten umkehren, 2 = Zeilen umkehren, 4 = Farben umkehren.
 *  Hochformat ist um 90° gedreht: 180° = beides umkehren, waagerecht spiegeln = Zeilen umkehren. */
export function orientFlags(o) {
  const fx = !!o.turn, fy = !!o.turn !== !!o.mirror;
  return (fx ? 1 : 0) | (fy ? 2 : 0) | (o.invert ? 4 : 0);
}
const PAIR_TRIES = 8, PAIR_WINDOW = 10 * 60_000;   // falsche Codes je Spieler
const CACHE_MS = 20_000, CACHE_MAX = 300;
const DAY = 86_400_000;
const FIRST_PAGES = ['markt', 'meldungen', 'firma', 'aufgaben'];   // Seiten vor der Merkliste (Auswahl ohne „known“)
const HOUR = 3_600_000;
const sha = (s) => createHash('sha256').update(s).digest('hex');
const eqHash = (a, b) => { const x = Buffer.from(String(a ?? ''), 'hex'), y = Buffer.from(String(b ?? ''), 'hex'); return x.length === 32 && x.length === y.length && timingSafeEqual(x, y); };

/** Tag (y, m, d) + k Tage */
function addDays(y, m, d, k) {
  const t = new Date(Date.UTC(y, m - 1, d) + k * DAY);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

/** Nachtruhe aus den Einstellungen: {from, to} oder null (aus) */
export function nightOf(e) {
  const n = e?.night;
  if (n === false || n === 'aus') return null;
  if (n && typeof n === 'object' && Number.isInteger(n.from) && Number.isInteger(n.to)) return { from: n.from, to: n.to };
  return NIGHT_PRESETS[NIGHT_DEFAULT];
}
/** Schlüssel für die Auswahl im Spiel: aus | 22-7 | 23-6 | eigene */
export function nightKey(night) {
  if (!night) return 'aus';
  const k = Object.keys(NIGHT_PRESETS).find((x) => NIGHT_PRESETS[x] && NIGHT_PRESETS[x].from === night.from && NIGHT_PRESETS[x].to === night.to);
  return k ?? 'eigene';
}

/**
 * Liegt now in der Nachtruhe? {on, end (Zeitpunkt des Endes), label („Nachtruhe bis 7:00“)}.
 * Über Mitternacht (22–7) wie am selben Tag (1–5); from === to gilt als aus.
 */
export function nightWindow(night, now, tz) {
  if (!night || night.from === night.to) return { on: false, end: null, label: null };
  const p = tzParts(now, tz);
  const h = p.hh;
  const wraps = night.from > night.to;
  const on = wraps ? h >= night.from || h < night.to : h >= night.from && h < night.to;
  if (!on) return { on: false, end: null, label: null };
  const day = wraps && h >= night.from ? addDays(p.y, p.m, p.d, 1) : { y: p.y, m: p.m, d: p.d };
  const end = zonedTs(day.y, day.m, day.d, night.to, 0, tz);
  return { on: true, end, label: `Nachtruhe bis ${night.to}:00` };
}

const TRADING = ['preopen', 'opening', 'continuous', 'closing', 'vola'];

/**
 * „Akku schonen“: nächster Abruf als Zeitpunkt. Handelszeit alle 15 Minuten, an Handelstagen 12–22 Uhr stündlich, nachts
 * nichts bis zur Vorbörse; an Wochenenden und Feiertagen um 8, 13 und 18 Uhr.
 * live: die Börsenphase aus st gilt für t (sonst ruhend, z. B. vom Ende der Nachtruhe an gerechnet).
 */
function akkuWake(st, t, tz, live) {
  if (live && TRADING.includes(st?.phase)) return t + 900_000;
  const c = [];
  if (Number.isFinite(st?.nextPreOpen) && st.nextPreOpen > t) c.push(st.nextPreOpen + 30_000);
  const p = tzParts(t, tz);
  if (isTradingDate(p.y, p.m, p.d) && p.hh >= 12 && p.hh < 22) c.push(t + HOUR);
  for (let k = 0; k < 5; k++) {
    const day = addDays(p.y, p.m, p.d, k);
    if (isTradingDate(day.y, day.m, day.d)) continue;
    const slot = AKKU_SLOTS.map((h) => zonedTs(day.y, day.m, day.d, h, 0, tz)).find((x) => x > t + 60_000);
    if (slot) { c.push(slot); break; }
  }
  return c.length ? Math.min(...c) : t + 6 * HOUR;
}

/**
 * Sekunden bis zur nächsten Aktualisierung.
 * mode 'boerse': Handelszeit (Vorbörse bis Schlussauktion) 5 Min., abends an Handelstagen bis 22 Uhr 30 Min.,
 * nachts, am Wochenende und an Feiertagen 60 Min. – ruhende Zeiten enden spätestens zur nächsten Vorbörse.
 * mode 'akku': siehe akkuWake. night ({from, to} oder null): in der Nachtruhe bis zu ihrem Ende (bei „Akku schonen“ bis zum
 * nächsten Termin danach), höchstens bis zur Vorbörse.
 * @param {string} mode @param {any} st Clock.state() @param {number} now @param {string} tz @param {{from: number, to: number}|null} [night]
 */
export function refreshSecs(mode, st, now, tz, night = null) {
  const pre = Number.isFinite(st?.nextPreOpen) && st.nextPreOpen > now ? st.nextPreOpen + 30_000 : Infinity;
  const nw = nightWindow(night, now, tz);
  if (nw.on) {
    const wake = mode === 'akku' ? Math.max(nw.end, akkuWake(st, nw.end, tz, false)) : nw.end;
    return Math.max(60, Math.ceil((Math.min(wake, pre) - now) / 1000));
  }
  if (mode === 'm15') return 900;
  if (mode === 'h1') return 3600;
  if (mode === 'akku') return Math.max(60, Math.ceil((akkuWake(st, now, tz, true) - now) / 1000));
  if (TRADING.includes(st?.phase)) return 300;
  const p = tzParts(now, tz);
  const trading = isTradingDate(p.y, p.m, p.d);
  let s = trading && p.hh >= 12 && p.hh < 22 ? 1800 : 3600;
  if (st?.after && Number.isFinite(st.afterEndsAt)) s = Math.min(1800, s);
  // nicht über die Vorbörse hinaus schlafen
  if (pre !== Infinity) s = Math.min(s, Math.max(60, Math.ceil((pre - now) / 1000)));
  return s;
}

/**
 * Wartet eine eilige Benachrichtigung (Order, Margin, Kursalarm), holt das Gerät während der Handelszeit (auch Abend-
 * und Wochenendhandel) höchstens alle 5 Minuten – auch bei „Alle 15 Minuten“ oder „Stündlich“.
 */
export function urgentSecs(secs, st, urgent) {
  return urgent && (TRADING.includes(st?.phase) || st?.after) ? Math.min(secs, 300) : secs;
}

/**
 * Takt je Seite (ab 1.3.2). Gilt nur während Handel und Abend-/Wochenendhandel und nicht bei festen Takten („Alle 15 Minuten“,
 * „Stündlich“) und in der Nachtruhe (die rechnet refreshSecs):
 *   - live (Kurse, Depot, Battle): wie der Modus
 *   - mittel (Meldungen, Firma, Aufgaben): mindestens 15 Minuten
 *   - ruhig (Morgen-Briefing, Abendbilanz): mindestens 30 Minuten
 * Der Modus bleibt so die Obergrenze für den Stromverbrauch (nur verlängern). Ausnahme am Netzteil (X-Diag ch/us): dann
 * live alle 90 s, mittel alle 5, ruhig alle 15 Minuten – Strom kostet dort nichts, und ein unverändertes Bild ist nur ein 304.
 * Eilige Meldungen (urgentSecs) wirken danach wie bisher. Nie über die nächste Vorbörse hinaus.
 */
export const PAGE_PACE = Object.freeze({
  markt: 'live', merkliste: 'live', kurse: 'live', gross: 'live', battle: 'live', abendhandel: 'live',
  meldungen: 'mittel', benachrichtigungen: 'mittel', firma: 'mittel', aufgaben: 'mittel', boersennews: 'mittel', chef: 'mittel', briefing: 'ruhig', abend: 'ruhig', bedienung: 'ruhig',
  termine: 'ruhig', rangliste: 'mittel', depotdetail: 'live', woche: 'ruhig', [AWARD_PAGE]: 'mittel',
});
export const PACE_MIN_SECS = Object.freeze({ live: 0, mittel: 900, ruhig: 1800 });
export const CHARGE_SECS = Object.freeze({ live: 90, mittel: 300, ruhig: 900 });
/** Kennwerte (X-Diag) so lange als aktuell werten, um „lädt“ zu glauben */
const CHARGE_FRESH_MS = 15 * 60_000;
export function pageSecs(secs, { id = '', mode = 'boerse', st = null, now = 0, charging = false } = {}) {
  if (FIXED_MODES.includes(mode) || !(TRADING.includes(st?.phase) || st?.after)) return secs;
  const pace = PAGE_PACE[id] ?? 'live';
  let s = charging ? Math.min(secs, CHARGE_SECS[pace]) : Math.max(secs, PACE_MIN_SECS[pace]);
  if (Number.isFinite(st?.nextPreOpen) && st.nextPreOpen > now) s = Math.min(s, Math.max(60, Math.ceil((st.nextPreOpen + 30_000 - now) / 1000)));
  return Math.max(60, s);
}
/** Sammelabruf: höchstens so viele Seiten (Seiten-Zwischenspeicher der Firmware, WIBO_CACHE_MAX_PAGES) */
export const BATCH_MAX = 12;
/** X-Have „2="abc-bw-cw",3="def-bw-cw"“ → Map Seite → ETag (Unsinn fällt weg) */
export function parseHave(h) {
  const out = new Map();
  for (const part of String(h ?? '').slice(0, 2000).split(',')) {
    const m = /^\s*(\d{1,2})\s*=\s*("?[A-Za-z0-9_-]{1,80}"?)\s*$/.exec(part);
    if (m && Number(m[1]) >= 1 && Number(m[1]) <= BATCH_MAX) out.set(Number(m[1]), m[2]);
  }
  return out;
}
/**
 * Seiten, die ohne eigene Auswahl eingeschaltet sind. Benachrichtigungen, Morgen-Briefing und Abendbilanz schaltet man selbst
 * zu – sie kommen auch zu bestehenden Auswahlen nicht von selbst dazu (prefs ergänzt nur Seiten aus DEFAULT_PAGES).
 */
export const DEFAULT_PAGES = PAGE_IDS.filter((id) => !OPTIONAL_PAGES.includes(id));

// ---------------------------------------------------------------- Nur bei echter Änderung neu zeichnen
/** Texte, die sich laufend ändern, aber kein neues Bild rechtfertigen (Uhrzeit, Countdown) */
const SOFT_KEYS = new Set(['clock', 'countdown']);
/** Prozentwerte: Abweichungen unter 0,1 Prozentpunkten sind unwesentlich */
const PCT_KEYS = new Set(['ch', 'change', 'dayPct', 'priceCh', 'navPct', 'ret', 'mine', 'theirs', 'idxCh']);
/** Euro-Beträge, die am Depotwert hängen: unwesentlich, solange sie sich um weniger als 0,1 % des Depotwerts ändern */
const EUR_KEYS = new Set(['dayEur', 'eur']);
const LINE_KEYS = new Set(['line']);
const rel = (a, b) => Math.abs(a - b) <= 0.001 * Math.max(Math.abs(a), Math.abs(b));
function closeNum(a, b, key, parent, root) {
  if (a === b) return true;
  if (PCT_KEYS.has(key)) return Math.abs(a - b) < 0.1;
  if (EUR_KEYS.has(key)) { const eq = parent?.equity ?? root?.equity; if (Number.isFinite(eq) && eq !== 0) return Math.abs(a - b) <= 0.001 * Math.abs(eq); }
  return rel(a, b);
}
/** Kurve: gleich, solange höchstens 3 Punkte dazukommen und Ende, Tief und Hoch sich um weniger als 0,1 % bewegen */
function lineDiffers(x, y) {
  if (!x.length || !y.length) return x.length !== y.length;
  if (Math.abs(x.length - y.length) > 3) return true;
  return !rel(x.at(-1), y.at(-1)) || !rel(Math.min(...x), Math.min(...y)) || !rel(Math.max(...x), Math.max(...y));
}
function differs(x, y, key, parent, root) {
  if (SOFT_KEYS.has(key)) return false;
  if (typeof x === 'number' && typeof y === 'number') return !closeNum(x, y, key, parent, root);
  if (Array.isArray(x) && Array.isArray(y)) {
    if (LINE_KEYS.has(key) && x.every(Number.isFinite) && y.every(Number.isFinite)) return lineDiffers(x, y);
    if (x.length !== y.length) return true;
    return x.some((v, i) => differs(v, y[i], '', null, root));
  }
  if (x && y && typeof x === 'object' && typeof y === 'object') {
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (differs(x[k], y[k], k, x, root)) return true;
    return false;
  }
  return x !== y;
}
/**
 * Hat sich eine Seite sichtbar geändert? Benachrichtigungsband, Seite (Art, Nummer, Anzahl), Akkustufe, Update-Hinweis und
 * Nachtruhe zählen immer; Kurse, Depotwert und Prozente erst ab 0,1 %; Uhrzeit, Countdown und WLAN-Stärke nie.
 */
export function material(a, b) {
  if (!a || !b) return true;
  if (a.id !== b.id || a.head !== b.head) return true;
  if (JSON.stringify(a.band ?? null) !== JSON.stringify(b.band ?? null)) return true;
  if (JSON.stringify({ ...a.foot, wifi: null }) !== JSON.stringify({ ...b.foot, wifi: null })) return true;
  return differs(a.data, b.data, '', null, a.data);
}

// ---------------------------------------------------------------- Akku-Prognose
const fmtSpan = (days) => {
  if (days < 1.5) return 'etwa 1 Tag';
  if (days < 13) return `etwa ${Math.round(days)} Tage`;
  if (days < 56) return `etwa ${Math.round(days / 7)} Wochen`;
  return `etwa ${Math.max(2, Math.round(days / 30))} Monate`;
};
/**
 * Wie lange reicht der Akku noch? Lineare Schätzung (Ausgleichsgerade) über die letzte Entladephase des Verlaufs
 * ([Minute, Prozent], höchstens ein Punkt je Stunde). Ein Anstieg um mehr als 1 Prozentpunkt gilt als Laden und beginnt eine
 * neue Phase. Eine Prognose gibt es erst ab 2 Tagen Entladen mit mindestens 2 % Verbrauch.
 * @returns {{days: number|null, text: string, perDay?: number, charging?: boolean}}
 */
export function batteryForecast(hist, now = Date.now()) {
  const h = Array.isArray(hist) ? hist.filter((x) => Array.isArray(x) && Number.isFinite(x[0]) && Number.isFinite(x[1])) : [];
  const wait = { days: null, text: 'Prognose nach ein paar Tagen' };
  if (!h.length) return wait;
  const last = h.at(-1);
  if (h.length >= 2 && last[1] > h.at(-2)[1] + 1 && Math.floor(now / 60_000) - last[0] < 3 * 60) return { days: null, text: 'wird geladen', charging: true };
  let i = h.length - 1;
  while (i > 0 && h[i - 1][1] >= h[i][1] - 1) i--;
  const seg = h.slice(i);
  const span = seg.at(-1)[0] - seg[0][0];
  const drop = seg[0][1] - seg.at(-1)[1];
  if (span < 2 * 1440) return wait;
  if (drop < 2) return span >= 7 * 1440 ? { days: Infinity, text: 'reicht noch viele Monate' } : wait;
  const n = seg.length, mx = seg.reduce((a, x) => a + x[0], 0) / n, my = seg.reduce((a, x) => a + x[1], 0) / n;
  let sxy = 0, sxx = 0;
  for (const [x, y] of seg) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; }
  const perDay = sxx > 0 ? (-sxy / sxx) * 1440 : 0;
  if (!(perDay > 0.05)) return { days: Infinity, text: 'reicht noch viele Monate' };
  const days = last[1] / perDay;
  return { days: Math.round(days * 10) / 10, perDay: Math.round(perDay * 100) / 100, text: `reicht noch ${fmtSpan(days)}` };
}

/** Kennung der eingeschalteten Seiten samt Reihenfolge (X-Page-Set): ändert sie sich, verwirft die Firmware ihren Seiten-Zwischenspeicher */
export function pageSetKey(pages) { return sha(pages.join(',')).slice(0, 8); }

export class Devices {
  /** @param {{game: any, firmware?: any, now?: () => number}} o */
  constructor({ game, firmware = null, now = () => Date.now() }) {
    this.g = game;
    this.fw = firmware;
    this.now = now;
    /** offene Kopplungen: id → {id, secretHash, code, expires, model, fw, paired: null|deviceRecord} */
    this.pending = new Map();
    this.tries = new Map();     // pid → [Zeitpunkte falscher Codes]
    this.cache = new Map();     // Bild je Spieler/Seite/Akku-Stufe
    /** zuletzt an ein Gerät gesendetes Bild je Seite/Format: {tag, model, at} – für „nur bei echter Änderung neu zeichnen“ (nur im Speicher) */
    this.sent = new Map();
    this.stats = { pairStarts: 0, paired: 0, pairFails: 0, frames: 0, notModified: 0, softNotModified: 0, nightFrames: 0, prefetches: 0, prerenders: 0, errors: 0, renders: 0, renderMs: 0, setupScreens: 0, ota: 0, reports: 0, notesDone: 0, keyCals: 0,
      // ab 1.3.2: Sammelabrufe und ihre Seiten (davon unverändert), wiederverwendete kodierte Bilder, Abrufe mit Netzteil-Takt
      batches: 0, batchParts: 0, batchUnchanged: 0, encodeHits: 0, chargeFrames: 0 };
    /** Renderzeit je Seite seit dem Start: id → {n, ms, max} (Admin-Kennzahlen) */
    this.pageRender = new Map();
    /** Spieler, deren Seiten gerade im Hintergrund vorausgerendert werden */
    this.pre = new Set();
    /** zuletzt gemeldeter Weckgrund je Gerät (X-Wake, nur im Speicher) – für „wach“/„schläft“ im Spiel */
    this.wakeOf = new Map();
    this.reload();
  }

  get db() { return this.g.store.db; }

  /** aus der Datenbank laden (Start, nach Wiederherstellen einer Sicherung) */
  reload() {
    this.dirty = new Set();
    this.pairedSet = null;
    /** @type {Map<string, any>} */
    this.byId = new Map();
    this.byKey = new Map();
    let rows = [];
    try { rows = this.db.prepare('SELECT data FROM eink_devices').all(); } catch { rows = []; }
    for (const r of rows) {
      try { const d = JSON.parse(r.data); this.byId.set(d.id, d); if (d.keyHash) this.byKey.set(d.keyHash, d); } catch { /* kaputter Eintrag */ }
    }
    this.purge();
  }

  #save(d) {
    this.pairedSet = null;
    this.db.prepare('INSERT INTO eink_devices (id, player, data) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET player = excluded.player, data = excluded.data').run(d.id, d.player ?? null, JSON.stringify(d));
    this.dirty.delete(d.id);
  }
  /** Nutzungsangaben gebündelt schreiben */
  flush() {
    for (const id of [...this.dirty]) { const d = this.byId.get(id); if (d) this.#save(d); else this.dirty.delete(id); }
  }
  /** widerrufene Geräte nach 30 Tagen entfernen, abgelaufene Kopplungen vergessen */
  purge() {
    const t = this.now();
    for (const [id, x] of this.pending) if (x.expires < t && !x.paired) this.pending.delete(id);
    for (const d of [...this.byId.values()]) {
      if (d.revoked && t - d.revoked > 30 * DAY) {
        this.byId.delete(d.id); this.byKey.delete(d.keyHash);
        try { this.db.prepare('DELETE FROM eink_devices WHERE id = ?').run(d.id); } catch { /* egal */ }
      }
    }
  }

  // ================================================================ Kopplung
  /** Gerät beginnt die Kopplung */
  start({ model = '', fw = '' } = {}) {
    this.purge();
    if (this.pending.size >= MAX_PENDING) throw new Error('Zu viele offene Kopplungen – bitte in einigen Minuten erneut versuchen');
    const used = new Set([...this.pending.values()].filter((x) => !x.paired).map((x) => x.code));
    let code;
    do code = String(randomInt(0, 1_000_000)).padStart(6, '0'); while (used.has(code));
    const id = `d_${uid(6)}`;
    const secret = randomBytes(32).toString('base64url');
    this.pending.set(id, { id, secretHash: sha(secret), code, expires: this.now() + CODE_MS, model: cleanText(model, 24), fw: cleanText(fw, 16), paired: null });
    this.stats.pairStarts++;
    return { id, secret, code, expiresIn: CODE_MS / 1000, poll: 5 };
  }

  #pendingFor(id, secret) {
    const x = this.pending.get(String(id ?? ''));
    if (!x || !SECRET_RE.test(String(secret ?? '')) || !eqHash(x.secretHash, sha(String(secret)))) return null;
    return x;
  }

  /** Spieler gibt den Code ein */
  pair(p, code) {
    if (!p) throw new Error('Bitte anmelden');
    if (p.rival) throw new Error('Nicht möglich für computergesteuerte Rivalen');
    const t = this.now();
    const tries = (this.tries.get(p.id) ?? []).filter((x) => t - x < PAIR_WINDOW);
    this.tries.set(p.id, tries);
    if (tries.length >= PAIR_TRIES) throw new Error('Zu viele falsche Codes – bitte in einigen Minuten erneut versuchen');
    const c = String(code ?? '').replace(/\D/g, '');
    const x = c.length === 6 ? [...this.pending.values()].find((y) => y.code === c && !y.paired && y.expires >= t) : null;
    if (!x) { tries.push(t); this.stats.pairFails++; throw new Error('Code unbekannt oder abgelaufen – bitte den Code auf dem Display prüfen'); }
    if (this.mine(p.id).length >= MAX_DEVICES) throw new Error(`Höchstens ${MAX_DEVICES} Geräte je Spieler – bitte erst eins abmelden`);
    const n = this.mine(p.id).length + 1;
    const d = {
      id: x.id, player: p.id, name: n > 1 ? `Infomonitor ${n}` : 'Infomonitor', model: x.model || 'Xteink X3', secretHash: x.secretHash,
      keyHash: null, keyAt: null, created: t, lastSeen: null, battery: null, rssi: null, fw: x.fw || null, blocked: false, revoked: null,
      fetches: 0, notModified: 0, errors: 0,
    };
    x.paired = d;
    x.expires = t + CODE_MS;   // Zeit, in der das Gerät seinen Schlüssel abholen kann
    this.byId.set(d.id, d);
    this.#save(d);
    this.stats.paired++;
    console.log(`[infomonitor] Gerät ${d.id} mit ${p.name} gekoppelt`);
    return this.view(d);
  }

  /** Gerät fragt nach, ob gekoppelt wurde; gibt den Lese-Schlüssel genau einmal (bzw. neu) aus */
  poll(id, secret) {
    const x = this.#pendingFor(id, secret);
    if (!x) {
      const d = this.byId.get(String(id ?? ''));
      if (d && SECRET_RE.test(String(secret ?? '')) && eqHash(d.secretHash, sha(String(secret)))) return { status: d.revoked ? 'revoked' : 'paired-done' };
      return { status: 'unknown' };
    }
    if (!x.paired) {
      if (x.expires < this.now()) { this.pending.delete(x.id); return { status: 'expired' }; }
      return { status: 'waiting', expiresIn: Math.max(0, Math.round((x.expires - this.now()) / 1000)) };
    }
    const d = x.paired;
    if (d.revoked) { this.pending.delete(x.id); return { status: 'revoked' }; }
    if (d.keyHash) this.byKey.delete(d.keyHash);
    const key = KEY_PREFIX + randomBytes(30).toString('base64url');
    d.keyHash = tokenHash(key);
    d.keyAt = this.now();
    this.byKey.set(d.keyHash, d);
    this.#save(d);
    if (x.expires < this.now()) this.pending.delete(x.id);
    const pl = this.g.players.get(d.player);
    return { status: 'paired', key, name: d.name, player: pl?.name ?? '' };
  }

  /** Einrichtungsbildschirm für ein Gerät mit offener Kopplung */
  setupFrame(id, secret, { fmt = 'bw', rot = 'cw', url = '' } = {}) {
    const x = this.#pendingFor(id, secret);
    if (!x || x.paired || x.expires < this.now()) return null;
    const r = renderAll(setupSvg({ code: x.code, url: url ? `${url}/?infomonitor=${x.code}` : '', fw: x.fw }));
    this.stats.setupScreens++;
    return encode(r.levels, r.gray2, fmt, rot);
  }

  // ================================================================ Gerät im Betrieb
  /** Lese-Schlüssel prüfen; liefert {device} oder {error, status, code} */
  verify(key) {
    if (typeof key !== 'string' || !KEY_RE.test(key)) return { status: 401, code: 'unknown', error: 'Kein gültiger Geräteschlüssel' };
    const d = this.byKey.get(tokenHash(key));
    if (!d) return { status: 401, code: 'unknown', error: 'Kein gültiger Geräteschlüssel' };
    if (d.revoked) return { status: 401, code: 'revoked', error: 'Gerät wurde abgemeldet – bitte neu koppeln' };
    const p = this.g.players.get(d.player);
    if (!p) return { status: 401, code: 'revoked', error: 'Konto nicht mehr vorhanden' };
    if (d.blocked) return { status: 403, code: 'blocked', error: 'Gerät von der Spielleitung gesperrt' };
    if (p.banned) return { status: 403, code: 'blocked', error: 'Konto gesperrt' };
    return { device: d, player: p };
  }

  /**
   * Meldung des Geräts (Akku in %, WLAN-Stärke in dBm, Firmwareversion) – bei jedem Abruf. Ab Firmware 1.3.0 dazu Kennwerte
   * (X-Diag), Tastendrücke mit Spannungen (X-Keys) und ein Rückfall nach misslungenem Update (X-Rollback).
   */
  report(d, { battery, rssi, fw, diag, keys, rollback, acts, wake } = {}) {
    const b = Number(battery), r = Number(rssi);
    if (battery !== undefined && battery !== '' && Number.isFinite(b)) {
      d.battery = Math.max(0, Math.min(100, Math.round(b)));
    }
    if (rssi !== undefined && rssi !== '' && Number.isFinite(r)) d.rssi = Math.max(-120, Math.min(0, Math.round(r)));
    if (fw) d.fw = cleanText(fw, 16).replace(/[^0-9A-Za-z.+-]/g, '') || d.fw;
    d.lastSeen = this.now();
    if (diag) { const kv = parseDiag(diag); if (Object.keys(kv).length) d.kv = { ...kv, at: d.lastSeen }; }
    // Akku-Verlauf für Prognose und Kurve im Spiel (akku.js): höchstens ein Punkt je Stunde, 30 Tage, Ladekennung aus X-Diag
    if (battery !== undefined && battery !== '' && Number.isFinite(b)) recordBattery(d, d.battery, this.now(), this.charging(d));
    const fresh = keys ? this.#keys(d, parseKeys(keys)) : [];
    if (acts) this.#acts(d, parseActs(acts), fresh);
    if (wake === 'timer' || wake === 'button') this.wakeOf.set(d.id, wake);   // nur im Speicher: Zustand „wach“ im Spiel
    if (rollback) this.#rolledBack(d, String(rollback));
    if (fw) this.#otaCheck(d);
    if (Number.isFinite(b) && battery !== undefined && battery !== '') this.#lowBattery(d);
    this.dirty.add(d.id);
  }

  // ---------------------------------------------------------------- Gerätediagnose (ab Firmware 1.3.0)
  #keys(d, list) {
    if (!list.length) return [];
    const t = this.now();
    const k = Array.isArray(d.keys) ? d.keys : (d.keys = []);
    const added = list.map((x) => ({ ...x, t }));
    k.push(...added);
    if (k.length > KEYS_MAX) k.splice(0, k.length - KEYS_MAX);
    return added;
  }
  /** Ergebnis der Tastendrücke (X-Acts, ab 1.3.2) → d.acts; dazu die Spalte „Wirkung“ an den Rohdaten derselben Meldung (gleiche Spannungen) */
  #acts(d, list, fresh = []) {
    if (!list.length) return;
    const t = this.now();
    const a = Array.isArray(d.acts) ? d.acts : (d.acts = []);
    for (const x of list) {
      a.push({ ...x, t });
      if (x.l1 < 0 || x.how === 'D' || x.how === 'B') continue;
      const k = [...fresh].reverse().find((y) => y.w === undefined && y.l1 === x.l1 && y.l2 === x.l2);
      if (k) k.w = actText(x);
    }
    if (a.length > ACTS_MAX) a.splice(0, a.length - ACTS_MAX);
  }
  #event(d, kind, extra = {}) {
    const e = Array.isArray(d.events) ? d.events : (d.events = []);
    e.push({ t: this.now(), kind, ...extra });
    if (e.length > EVENTS_MAX) e.splice(0, e.length - EVENTS_MAX);
  }
  /** Benachrichtigung an den Spieler (Kategorie „einkdev“: In der App, Posteingang, Push) */
  #notify(d, kind, title, text) {
    try { this.g.social?.notify?.(d.player, { kind, title, text }); } catch (e) { console.warn('[infomonitor]', e.message); }
  }

  /** Akku-Warnung: einmal je Entladung, wenn der Ladestand die eingestellte Schwelle erreicht (wieder scharf ab +5 %) */
  #lowBattery(d) {
    const lim = optOf(d).lowBatt, b = d.battery;
    if (!Number.isFinite(b)) return;
    if (d.lowSent && (!lim || b >= lim + 5)) d.lowSent = null;
    if (!lim || d.lowSent || b > lim || d.kv?.ch === 1) return;
    d.lowSent = this.now();
    this.#event(d, 'akku', { pct: b });
    this.#notify(d, 'einkbatt', `Infomonitor „${d.name}“: Akku ${b} %`,
      `Bitte bald per USB-C laden. Bei ${BATT_CRIT} % zeigt das Gerät „Bitte laden“ und schaltet sich ab, bis du den Einschaltknopf drückst.`);
  }

  /** Update ausgeliefert (GET /api/device/firmware): beim nächsten Abruf muss die neue Version kommen */
  otaServed(d, version) {
    if (!VERSION_RE.test(String(version ?? ''))) return;
    const o = d.ota?.v === version ? d.ota : { v: version, fails: 0 };
    d.ota = { ...o, at: this.now(), from: d.fw ?? null, open: true };
    this.dirty.add(d.id);
  }
  /** meldet sich das Gerät nach einem ausgelieferten Update mit der neuen oder noch der alten Version? */
  #otaCheck(d) {
    const o = d.ota;
    if (!o?.v || !d.fw) return;
    if (cmpVersion(d.fw, o.v) >= 0) {
      if (o.open || o.fails) this.#event(d, 'update', { v: o.v });
      d.ota = null;
      return;
    }
    if (!o.open) return;
    o.open = false;
    o.fails = (o.fails ?? 0) + 1;
    if (o.fails >= OTA_MAX_FAILS && !o.blocked) {
      o.blocked = true;
      this.#event(d, 'update-fehlgeschlagen', { v: o.v, fw: d.fw });
      this.#notify(d, 'einkfw', `Infomonitor: Update ${o.v} fehlgeschlagen`,
        `„${d.name}“ bleibt bei Firmware ${d.fw}. Das Gerät versucht dieses Update nicht noch einmal; unter Einstellungen › Infomonitor › Diagnose kannst du es erneut anstoßen.`);
    }
  }
  /** Firmware ab 1.3.0 ist nach Fehlstarts der neuen Version selbst zurückgefallen (X-Rollback: Version) */
  #rolledBack(d, v) {
    if (!VERSION_RE.test(v)) return;
    if (d.ota?.v === v && d.ota.blocked && d.ota.rb) return;   // schon gemeldet
    d.ota = { v, fails: OTA_MAX_FAILS, blocked: true, rb: true, at: this.now(), from: d.fw ?? null, open: false };
    this.#event(d, 'rueckfall', { v, fw: d.fw });
    this.#notify(d, 'einkfw', `Infomonitor: zurück auf Firmware ${d.fw ?? 'vorher'}`,
      `Die neue Firmware ${v} lief auf „${d.name}“ nicht stabil (mehrere Starts ohne Abruf). Das Gerät ist von selbst auf die vorige Firmware zurückgefallen und versucht ${v} nicht noch einmal.`);
  }
  /** Firmware, die dieses Gerät bekommen soll (null = keine; ein fehlgeschlagenes Update wird nicht erneut angeboten) */
  #target(d) {
    const v = this.fw?.info()?.version ?? null;
    if (v && d.ota?.blocked && d.ota.v === v) return null;
    return v;
  }

  /**
   * Selbsttest-Bericht des Geräts (POST /api/device/report): feste Felder, Zahlen begrenzt, SSID nur als Hash und Hinweis.
   * @returns {object} der gespeicherte Bericht
   */
  saveReport(d, body = {}) {
    const b = body && typeof body === 'object' ? body : {};
    const o = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
    const adc = o(b.adc), bat = o(b.bat), wifi = o(b.wifi), mem = o(b.mem), t = o(b.t), ota = o(b.ota), cfg = o(b.cfg), part = o(b.partial);
    const ssid = typeof wifi.ssid === 'string' ? wifi.ssid.slice(0, 32) : '';
    const kOf = (k) => (['N', 'P', 'R', 'E', '-'].includes(k) ? k : '-');
    // ab 1.3.1 je Druck auch Rohwerte, Bits (1 USB, 2 nach Light-Sleep, 4 eingemessen) und Nummer der eingemessenen Taste
    const keys = (Array.isArray(b.keys) ? b.keys : []).slice(0, 12).map((k) => {
      const x = { k: kOf(k?.k), l1: num(k?.l1, -1, 4000), l2: num(k?.l2, -1, 4000) };
      if (k?.r1 === undefined) return x;
      const fl = num(k?.fl, 0, 7) ?? 0;
      return { ...x, r1: num(k.r1, -1, 4095), r2: num(k?.r2, -1, 4095), usb: !!(fl & 1), light: !!(fl & 2), tab: !!(fl & 4), ix: num(k?.ix, -1, 5) ?? -1 };
    });
    const r = {
      at: this.now(), reason: ['selftest', 'selftest-ende'].includes(b.reason) ? b.reason : 'selftest',
      fw: VERSION_RE.test(String(b.fw ?? '')) ? b.fw : null, wake: cleanText(String(b.wake ?? ''), 20), reset: num(b.reset, 0, 30),
      adc: {
        l1: num(adc.l1, -1, 4000), l2: num(adc.l2, -1, 4000), key: kOf(adc.key), i1: num(adc.i1, -1, 4000), i2: num(adc.i2, -1, 4000),
        idle: num(adc.idle, 0, 4000), b1: (Array.isArray(adc.b1) ? adc.b1 : []).slice(0, 3).map((x) => num(x, 0, 4000)), b2: num(adc.b2, 0, 4000),
        // ab 1.3.1: Rohwerte jetzt und in Ruhe, „frei ab“ Leiter 2 (idle = Leiter 1), Tastentabelle, Light-Sleep, USB
        ...(adc.r1 !== undefined ? {
          r1: num(adc.r1, -1, 4095), r2: num(adc.r2, -1, 4095), ir1: num(adc.ir1, -1, 4095), ir2: num(adc.ir2, -1, 4095), f2: num(adc.f2, 0, 4000),
          kn: num(adc.kn, 0, 6), kr: num(adc.kr, 0, 65535), ls: !!adc.ls, us: !!adc.us,
        } : {}),
      },
      keys,
      bat: { ok: !!bat.ok, soc: num(bat.soc, -1, 100), mv: num(bat.mv, -1, 6000), ma: num(bat.ma, -5000, 5000), avg: num(bat.avg, -5000, 5000), tc: num(bat.tc, -2730, 1500), chg: !!bat.chg },
      wifi: { rssi: num(wifi.rssi, -120, 0), ch: num(wifi.ch, 0, 14), ssidHash: ssid ? ssidHash(d.id, ssid) : null, ssidHint: ssidHint(ssid) },
      mem: { heap: num(mem.heap, 0, 1e6), heapMin: num(mem.heapMin, 0, 1e6), heapMax: num(mem.heapMax, 0, 1e6), app: num(mem.app, 0, 1e7), appFree: num(mem.appFree, 0, 1e7), fsUsed: num(mem.fsUsed, 0, 1e7), fsTotal: num(mem.fsTotal, 0, 1e7) },
      t: { wifi: num(t.wifi, 0, 600_000), fetch: num(t.fetch, 0, 600_000), draw: num(t.draw, 0, 600_000), awake: num(t.awake, 0, 3_600_000) },
      ota: { part: cleanText(String(ota.part ?? ''), 16), pend: !!ota.pend, boots: num(ota.boots, 0, 9), rb: VERSION_RE.test(String(ota.rb ?? '')) ? ota.rb : null },
      cfg: { pu: !!cfg.pu, pf: num(cfg.pf, 0, 100), ss: num(cfg.ss, 0, 60), bc: num(cfg.bc, 0, 30), g: !!cfg.g, gl: num(cfg.gl, 0, 9), gn: num(cfg.gn, 0, 9) },
      partial: { n: num(part.n, 0, 255), bad: !!part.bad },
    };
    const list = Array.isArray(d.reports) ? d.reports : (d.reports = []);
    list.push(r);
    if (list.length > REPORT_MAX) list.splice(0, list.length - REPORT_MAX);
    this.#keys(d, keys.filter((k) => k.k !== '-' || k.r1 !== undefined));   // Abweichungen ohne erkannte Taste (ab 1.3.1) zählen mit
    if (r.ota.rb) this.#rolledBack(d, r.ota.rb);
    this.stats.reports++;
    this.#save(d);
    return r;
  }

  // ---------------------------------------------------------------- Tasten einmessen (ab Firmware 1.3.1, eink/keys.js)
  /**
   * Ergebnis des Einmess-Assistenten am Gerät (POST /api/device/keycal): {status: ok|abbruch|zeit, keys: [{l, mv, raw}],
   * free: [f1, f2], idle: {m1, m2, r1, r2}}. Jede Antwort löscht die Bitte ums Einmessen; „ok“ mit Tasten wird die neue
   * Tastentabelle (neuer Stand, Vorgabe-Zuordnung).
   * @returns {{ok: boolean, rev: number, error?: string}} rev = Stand der gespeicherten Tabelle (0 = nichts gespeichert)
   */
  saveKeyCal(d, body = {}) {
    const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
    const status = ['ok', 'abbruch', 'zeit'].includes(b.status) ? b.status : 'abbruch';
    const idle = b.idle && typeof b.idle === 'object' ? b.idle : {};
    const im = [num(idle.m1, -1, 4000), num(idle.m2, -1, 4000)];
    d.keyCalReq = null;
    if (status !== 'ok' || !Array.isArray(b.keys) || !b.keys.length) {
      this.#event(d, 'tasten-abbruch', { status });
      this.#save(d);
      return { ok: true, rev: 0 };
    }
    let t;
    try {
      // „frei ab“ vom Gerät übernehmen, wenn es zu den Zentren passt – sonst wie die Firmware berechnen
      try { t = normTable(b.keys, { free: Array.isArray(b.free) ? b.free : null, idle: im }); } catch { t = normTable(b.keys, { idle: im }); }
    } catch (e) {
      this.#save(d);
      return { ok: false, rev: 0, error: e.message };
    }
    d.keyTab = { rev: nextRev(d.keyTab), at: this.now(), src: 'geraet', keys: t.keys, free: t.free, idle: { m1: im[0], m2: im[1], r1: num(idle.r1, -1, 4095), r2: num(idle.r2, -1, 4095) } };
    this.#event(d, 'tasten', { n: t.keys.length });
    this.stats.keyCals++;
    this.#save(d);
    return { ok: true, rev: d.keyTab.rev };
  }

  /**
   * Tasten im Spiel (PATCH /api/eink/devices/:id {keys}):
   *   {cal: true|false}       Einmessen am Gerät anstoßen bzw. die Bitte zurücknehmen (wirkt beim nächsten Abruf)
   *   {act: ['N','P',…]}      Zuordnung je eingemessener Taste (Reihenfolge der Tabelle): N Weiter, P Zurück, R Neu laden, X nichts
   *   {table: [{l, mv}], free: [f1, f2]}  Fern-Schwellen: Zentren je Taste und „frei ab“ je Leiter (0 = automatisch) von Hand
   *   {reset: true}           Einmessung zurücksetzen (Gerät nutzt wieder die Standardgrenzen)
   */
  setKeys(p, id, o) {
    const d = this.#own(p, id);
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('Angaben fehlen');
    const cur = d.keyTab ?? null;
    const idle = [d.kv?.i1 ?? cur?.idle?.m1 ?? -1, d.kv?.i2 ?? cur?.idle?.m2 ?? -1];
    if (o.cal !== undefined) {
      d.keyCalReq = o.cal ? this.now() : null;
      if (o.cal) this.#event(d, 'tasten-angefordert');
    } else if (o.reset === true) {
      if (!cur?.keys?.length && !(cur?.free ?? []).some(Boolean)) throw new Error('Es gibt keine Einmessung zum Zurücksetzen');
      d.keyTab = { rev: nextRev(cur), at: this.now(), src: 'zurueck', keys: [], free: [0, 0] };
      this.#event(d, 'tasten-zurueck');
    } else if (o.act !== undefined) {
      if (!cur?.keys?.length) throw new Error('Noch keine eingemessenen Tasten');
      if (!Array.isArray(o.act) || o.act.length !== cur.keys.length) throw new Error(`Zuordnung für ${cur.keys.length} Tasten erwartet`);
      const act = o.act.map(String);
      if (act.some((a) => !KEY_ACTS[a])) throw new Error('Unbekannte Wirkung');
      if (!act.some((a) => a === 'N') || !act.some((a) => a === 'P')) throw new Error('Mindestens eine Taste muss „Weiter“ und eine „Zurück“ sein');
      if (act.every((a, i) => a === cur.keys[i].act)) return this.view(d);
      d.keyTab = { ...cur, rev: nextRev(cur), at: this.now(), keys: cur.keys.map((k, i) => ({ ...k, act: act[i] })) };
    } else if (o.table !== undefined) {
      const t = normTable(o.table, { free: Array.isArray(o.free) ? o.free : null, idle });
      if (t.keys.length && (!t.keys.some((k) => k.act === 'N') || !t.keys.some((k) => k.act === 'P'))) throw new Error('Mindestens eine Taste muss „Weiter“ und eine „Zurück“ sein');
      d.keyTab = { rev: nextRev(cur), at: this.now(), src: 'fern', keys: t.keys, free: t.free };
      this.#event(d, 'tasten-fern', { n: t.keys.length });
    } else throw new Error('Unbekannte Angabe');
    this.#save(d);
    return this.view(d);
  }

  /** Tastenzustand für den Spieler (Einstellungen › Infomonitor › Gerät) */
  keysView(d) {
    const t = d.keyTab;
    return {
      calRequested: keyCalPending(d, this.now()) ? d.keyCalReq : null,
      tab: t ? { rev: t.rev, at: t.at, src: t.src ?? null, keys: (t.keys ?? []).map((k) => ({ l: k.l, mv: k.mv, raw: k.raw ?? -1, act: k.act })), free: t.free ?? [0, 0] } : null,
      // Stand am Gerät (X-Diag): gleich = übernommen
      deviceRev: Number.isFinite(d.kv?.kr) ? d.kv.kr : null, devicePending: d.kv?.kp === 1,
      acts: KEY_ACTS,
    };
  }

  /** Geräte-Einstellungen ändern (fehlende Angaben bleiben) – wirken beim nächsten Abruf (X-Config) */
  setOpt(p, id, o) {
    const d = this.#own(p, id);
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('Einstellungen fehlen');
    const cur = optOf(d);
    for (const k of ['partial', 'slide', 'gray']) if (o[k] !== undefined) cur[k] = !!o[k];
    if (o.fullEvery !== undefined) {
      const n = Number(o.fullEvery);
      if (!Number.isInteger(n) || n < OPT_LIMITS.fullEvery[0] || n > OPT_LIMITS.fullEvery[1]) throw new Error(`Volles Bild alle ${OPT_LIMITS.fullEvery[0]}–${OPT_LIMITS.fullEvery[1]} Bilder`);
      cur.fullEvery = n;
    }
    if (o.slideMin !== undefined) {
      const n = Number(o.slideMin);
      if (!SLIDE_STEPS.includes(n)) throw new Error('Unbekannter Abstand für die Diashow');
      cur.slideMin = n;
    }
    if (o.lowBatt !== undefined) {
      const n = Number(o.lowBatt);
      if (!LOW_BATT_STEPS.includes(n)) throw new Error('Unbekannte Schwelle für die Akku-Warnung');
      cur.lowBatt = n;
    }
    d.opt = cur;
    this.#save(d);
    return this.view(d);
  }
  /** fehlgeschlagenes Update erneut anbieten (Spieler) */
  retryOta(p, id) {
    const d = this.#own(p, id);
    if (d.ota) { d.ota = null; this.#event(d, 'update-erneut'); }
    this.#save(d);
    return this.view(d);
  }
  /** Diagnose eines Geräts für den Spieler (eigene Geräte): Berichte, Kennwerte, Tastendrücke, Ereignisse – ohne SSID */
  diagView(d) {
    return {
      kv: d.kv ?? null, keys: (d.keys ?? []).slice(-20), acts: (d.acts ?? []).slice(-12).reverse().map((x) => ({ t: x.t, text: actText(x), ms: x.ms, src: x.src, how: x.how })), reports: (d.reports ?? []).slice(-3).reverse(), events: (d.events ?? []).slice().reverse(),
      ota: d.ota ? { v: d.ota.v, fails: d.ota.fails ?? 0, blocked: !!d.ota.blocked, rollback: !!d.ota.rb, at: d.ota.at ?? null } : null,
    };
  }

  /** Spieler mit gekoppeltem (nicht abgemeldetem) Gerät – für die Benachrichtigungen (eink/notes.js) */
  paired(pid) { return this.#paired().has(pid); }
  pairedPlayers() { return [...this.#paired()]; }
  #paired() {
    this.pairedSet ??= new Set([...this.byId.values()].filter((d) => !d.revoked).map((d) => d.player));
    return this.pairedSet;
  }
  /** Bilder eines Spielers verwerfen (neue Benachrichtigung) */
  invalidate(pid) {
    const pre = `${pid}|`;
    for (const k of [...this.cache.keys()]) if (k.startsWith(pre)) this.cache.delete(k);
  }

  prefs(p) {
    const e = p.eink ?? {};
    let pages = Array.isArray(e.pages) ? e.pages.filter((x) => PAGE_IDS.includes(x)) : DEFAULT_PAGES;
    // Seiten, die nach dem Speichern der Auswahl neu dazukamen (e.known = damals bekannte Seiten), eingeschaltet hinten an
    if (Array.isArray(e.pages)) { const known = Array.isArray(e.known) ? e.known : FIRST_PAGES; pages = [...pages, ...DEFAULT_PAGES.filter((x) => !known.includes(x))]; }
    const night = nightOf(e);
    return {
      pages: pages.length ? [...new Set(pages)] : ['markt'], mode: Object.hasOwn(REFRESH_MODES, e.mode) ? e.mode : 'boerse', home: Object.hasOwn(HOME_MODES, e.home) ? e.home : 'm10',
      night, nightKey: nightKey(night),
    };
  }
  /** Nachtruhe aus der Eingabe: 'aus' | '22-7' | '23-6' | {from, to} (ganze Stunden 0–23, verschieden) → {from, to} oder false */
  static parseNight(night) {
    if (night === 'aus' || night === false || night === null) return false;
    if (typeof night === 'string' && NIGHT_PRESETS[night]) return { ...NIGHT_PRESETS[night] };
    if (night && typeof night === 'object' && !Array.isArray(night)) {
      const from = Number(night.from), to = Number(night.to);
      if (Number.isInteger(from) && Number.isInteger(to) && from >= 0 && from <= 23 && to >= 0 && to <= 23 && from !== to) return { from, to };
      throw new Error('Nachtruhe: Beginn und Ende als volle Stunde 0–23 angeben, nicht gleich');
    }
    throw new Error('Unbekannte Nachtruhe');
  }
  setPrefs(p, { pages, mode, home, night } = {}) {
    const cur = this.prefs(p);
    const list = Array.isArray(pages) ? [...new Set(pages.map(String))].filter((x) => PAGE_IDS.includes(x)) : cur.pages;
    if (!list.length) throw new Error('Mindestens eine Seite muss eingeschaltet bleiben');
    if (mode !== undefined && !Object.hasOwn(REFRESH_MODES, mode)) throw new Error('Unbekannte Aktualisierung');
    if (home !== undefined && !Object.hasOwn(HOME_MODES, home)) throw new Error('Unbekannte Einstellung für Seite 1');
    const nt = night !== undefined ? Devices.parseNight(night) : undefined;
    p.eink = { ...(p.eink ?? {}), pages: list, known: PAGE_IDS, mode: mode ?? cur.mode, home: home ?? cur.home };
    if (nt !== undefined) p.eink.night = nt;
    this.g.markDirty(p);
    this.cache.clear();
    return this.prefs(p);
  }

  /** Ligaplatz vom Vortag: je Spieler und Handelstag gemerkt (für „▲ 2 seit gestern“) */
  #memo(p) {
    return (pos) => {
      const e = (p.eink ??= {});
      const lg = e.lg ?? {};
      if (lg.day !== this.g.day) { e.lg = { day: this.g.day, prev: lg.pos ?? null, pos }; this.g.markDirty(p); }
      else if (lg.pos !== pos) { lg.pos = pos; this.g.markDirty(p); }
      return e.lg.prev ?? null;
    };
  }

  /** Bild einer Seite (zwischengespeichert); liefert {hash, stand, levels, gray2} */
  #image(p, id, { index, count, battery, wifi = null, update = null, rest = null, pre = false, stamp = null, sleep = false }) {
    const key = `${p.id}|${id}|${index}/${count}|${stamp ?? ''}|${Number.isFinite(battery) ? Math.round(battery / 5) : '-'}|${wifi ?? ''}|${update ?? ''}|${rest ?? ''}|${sleep ? 's' : ''}${['merkliste', 'briefing', NIGHT_PAGE].includes(id) ? `|${(p.watch ?? []).join(',')}` : ''}`;
    const t = this.now();
    let c = this.cache.get(key);
    if (c && t - c.at < CACHE_MS) return c;
    const m = withNotes(this.g, p, id, { index, count, battery, wifi, update, rest, sleep, now: t, memo: this.#memo(p) });
    const hash = sha(JSON.stringify(m) + (stamp ?? '')).slice(0, 20);
    if (c && c.hash === hash) { c.at = t; return c; }
    const tz = this.g.cfg.timezone;
    const tp = tzParts(t, tz);
    // feste Takte: Uhrzeit des Abrufs (jedes Mal ein neues Bild); sonst Uhrzeit der letzten inhaltlichen Änderung
    const stand = stamp ?? `${String(tp.hh).padStart(2, '0')}:${String(tp.mm).padStart(2, '0')}`;
    const t0 = Date.now();
    const r = renderAll(pageSvg(m, stand), { png: false });   // PNG nur für die Vorschau (encode), nicht für Geräte
    const ms = Date.now() - t0;
    this.stats.renders++;
    this.stats.renderMs += ms;
    if (pre) this.stats.prerenders++;
    const pr = this.pageRender.get(id) ?? { n: 0, ms: 0, max: 0 };
    pr.n++; pr.ms += ms; pr.max = Math.max(pr.max, ms);
    this.pageRender.set(id, pr);
    c = { hash, stand, levels: r.levels, gray2: r.gray2, at: t, notes: noteIdsOf(m), model: m };
    this.cache.delete(key);
    this.cache.set(key, c);
    while (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value);
    return c;
  }

  /** Bild im Format des Geräts – je Bild zwischengespeichert (Vorausrendern, mehrere Abrufe derselben Seite; ab 1.3.2) */
  #encode(img, fmt, rot) {
    const k = `${fmt}|${rot}`;
    img.enc ??= new Map();
    const b = img.enc.get(k);
    if (b) { this.stats.encodeHits++; return b; }
    const out = encode(img.levels, img.gray2, fmt, rot);
    img.enc.set(k, out);
    return out;
  }

  /** Lädt das Gerät gerade? (X-Diag ch = Strom in den Akku, us = USB am Rechner; nur frische Kennwerte, ab Firmware 1.3.0) */
  charging(d) {
    const kv = d?.kv;
    return !!kv && this.now() - (kv.at ?? 0) < CHARGE_FRESH_MS && (kv.ch === 1 || kv.us === 1);
  }

  /**
   * Bild für das Gerät. page = 1…n über die eingeschalteten Seiten (läuft im Kreis).
   * wake: 'timer' (Gerät kam von selbst), 'button' (Tastendruck, Einschaltknopf, Start) oder '' (Firmware vor 1.2.0).
   * In der Nachtruhe bekommt ein von selbst kommendes Gerät das Nachtbild (Morgen-Briefing mit „Nachtruhe bis …“) – ältere
   * Firmware ohne X-Wake nur auf Seite 1 –, per Taste geweckt die gewählte Seite; geschlafen wird in beiden Fällen bis zum
   * Ende der Ruhe (rest = Sekunden, Kopfzeile X-Rest).
   * Unwesentliche Änderungen (material) liefern 304 mit dem ETag des angezeigten Bilds, höchstens MAX_AGE_* lang.
   * prefetch: Firmware ab 1.2.0 holt beim planmäßigen Aufwachen auch die übrigen Seiten in ihren Flash-Zwischenspeicher
   * (Kopfzeile X-Prefetch: 1) – die gelten nicht als angezeigt (Benachrichtigungen, zuletzt gezeigte Seite). Nach dem Abruf
   * der angezeigten Seite rendert der Server die übrigen Seiten im Hintergrund voraus (#prerender).
   * Ab Firmware 1.3.0 kommen dazu: config (X-Config, Geräte-Einstellungen) und note (X-Note, Kennung der Meldung im Band).
   * @returns {{body: Buffer|null, etag: string, refresh: number, page: number, pages: number, pageId: string, pageSet: string, firmware: string|null, orient: number, home: number, rest: number|null, config: string, note: string}}
   */
  frame(d, p, { page = 1, fmt = 'planes', rot = 'cw', etag = '', wake = '', prefetch = false } = {}) {
    if (!FORMATS.includes(fmt)) throw new Error('Unbekanntes Format');
    const now = this.now(), tz = this.g.cfg.timezone;
    const pr = this.prefs(p);
    // bedingte Seiten (Battle live nur im Battle, Abend- & Wochenendhandel nur außerhalb der Börsenzeit, livepages.js)
    const pages = visiblePages(this.g, p, pr.pages);
    const n = pages.length;
    const i = ((Math.max(1, Math.floor(Number(page) || 1)) - 1) % n);
    const nw = nightWindow(pr.night, now, tz);
    const nightImg = nw.on && (wake === 'timer' || (!wake && i === 0));
    // Urkunde (Stufenaufstieg, Saisonende; morepages.js): einmal beim nächsten angezeigten Abruf statt der Seite
    const award = !nightImg && !prefetch ? awardDue(this.g, p, now) : null;
    const id = nightImg ? NIGHT_PAGE : award ? AWARD_PAGE : pages[i];
    // feste Takte („Alle 15 Minuten“, „Stündlich“): jeder Abruf zeichnet neu, mit der Uhrzeit des Abrufs – sonst sähe das
    // Bild bei ruhigem Markt (Wochenende) wie eingefroren aus. „Nach Börsenzeit“ und „Akku schonen“ sparen weiter (304).
    const fixed = FIXED_MODES.includes(pr.mode) && !nightImg;
    const tpn = tzParts(now, tz);
    const look = { battery: d.battery, wifi: wifiText(d.rssi), update: this.updateState(d).foot,
      stamp: fixed ? `${String(tpn.hh).padStart(2, '0')}:${String(tpn.mm).padStart(2, '0')}` : null,
      // Zustandsfeld „Schläft · Einschaltknopf“ (pages.js SLEEP_FIELD) nur für Firmware, die es kennt (ab 1.3.2)
      sleep: !!d.fw && cmpVersion(d.fw, '1.3.2') >= 0 };
    const img = this.#image(p, id, { index: i + 1, count: nightImg ? 0 : n, ...look, rest: nightImg ? nw.label : null });
    const tag = `"${img.hash}-${fmt}-${rot}"`;
    const st = this.g.clock.state(now);
    if (!prefetch) markShown(this.g, p, img.notes, now);   // angezeigte Benachrichtigungen: Zeit bis „gezeigt“ läuft
    if (award) awardShown(this.g, p);
    // Takt je Seite und am Netzteil (pageSecs, ab 1.3.2); in der Nachtruhe bleibt es bei ihrem Ende
    const charging = !nw.on && this.charging(d);
    const refresh = nw.on ? refreshSecs(pr.mode, st, now, tz, pr.night)
      : urgentSecs(pageSecs(refreshSecs(pr.mode, st, now, tz, pr.night), { id, mode: pr.mode, st, now, charging }), st, urgentWaiting(p, now));
    if (charging && !prefetch) this.stats.chargeFrames++;
    if (!prefetch) noteUse(d, { id: nightImg ? 'nacht' : id, wake, refresh, now });   // Verbrauchsanteile je Seite (akku.js)
    d.fetches++;
    if (prefetch) this.stats.prefetches++;
    else { d.lastPage = i + 1; d.nextAt = now + refresh * 1000; d.restTo = nw.on ? d.nextAt : null; }
    this.dirty.add(d.id);
    // Firmware mit Seiten-Zwischenspeicher holt gleich die übrigen Seiten: im Hintergrund vorausrendern
    if (!prefetch && !nightImg && n > 1 && d.fw && cmpVersion(d.fw, '1.2.0') >= 0) this.#prerender(p, pages, i, look, fmt, rot);
    // Hat das Gerät schon dieses Bild – oder eins, das sich davon nur unwesentlich unterscheidet?
    const have = String(etag ?? '').split(',').map((s) => s.trim().replace(/^W\//, '')).filter(Boolean);
    const sk = `${d.id}|${i}|${id}|${fmt}|${rot}`;
    const prev = this.sent.get(sk);
    let out = tag, same = have.includes(tag);
    if (!fixed && !same && prev && prev.tag !== tag && have.includes(prev.tag)) {
      const live = TRADING.includes(st?.phase) || !!st?.after;
      if (now - prev.at < (live ? MAX_AGE_TRADING : MAX_AGE_QUIET) && !material(prev.model, img.model)) { same = true; out = prev.tag; this.stats.softNotModified++; }
    }
    if (!same || (out === tag && prev?.tag !== tag)) {
      this.sent.delete(sk);
      this.sent.set(sk, { tag, model: img.model, at: now });
      while (this.sent.size > 2000) this.sent.delete(this.sent.keys().next().value);
    }
    if (same) { d.notModified++; this.stats.notModified++; } else this.stats.frames++;
    if (nightImg && !same) this.stats.nightFrames++;
    return {
      body: same ? null : this.#encode(img, fmt, rot), etag: out, refresh, page: i + 1, pages: n, pageId: nightImg ? 'nacht' : id, pageSet: pageSetKey(pages),
      firmware: this.#target(d), orient: orientFlags(orientOf(d)), home: HOME_MODES[pr.home].secs, rest: nw.on ? refresh : null,
      config: configHeader(d, this.now()), note: img.model?.band?.id ?? '',
    };
  }

  /**
   * Übrige Seiten eines Spielers nacheinander im Hintergrund rendern (je Seite ein Schritt, dazwischen kommen andere Anfragen
   * dran). Fragt das Gerät danach die Seite ab, liegt das Bild schon im Zwischenspeicher (CACHE_MS); in der Reihenfolge,
   * in der die Firmware sie holt.
   */
  #prerender(p, pages, skip, look, fmt = null, rot = 'cw') {
    if (this.pre.has(p.id)) return;
    const todo = pages.map((id, j) => ({ id, j })).filter((x) => x.j !== skip);
    this.pre.add(p.id);
    const step = () => {
      const x = todo.shift();
      if (!x || !this.g.players.get(p.id)) { this.pre.delete(p.id); return; }
      try {
        const img = this.#image(p, x.id, { index: x.j + 1, count: pages.length, ...look, pre: true });
        if (fmt && fmt !== 'png') this.#encode(img, fmt, rot);   // gleich im Format des Geräts (ab 1.3.2)
      } catch (e) { this.stats.errors++; console.warn('[infomonitor] Vorausrendern fehlgeschlagen:', e.message); }
      setImmediate(step);
    };
    setImmediate(step);
  }

  /**
   * Sammelabruf (ab Firmware 1.3.2, GET /api/device/frames): die übrigen Seiten in einer Antwort, je Seite bedingt – have =
   * Seite → ETag der Kopie im Gerät. Unveränderte (auch nur unwesentlich geänderte) Seiten kosten nur eine Kopfzeile, das Gerät
   * schreibt sie nicht neu. Gilt wie X-Prefetch nicht als angezeigt; nie das Nachtbild. Zwischen zwei Seiten kommen andere
   * Anfragen dran (setImmediate), das Rendern blockiert den Server also nicht am Stück.
   * @returns {Promise<{parts: {page: number, status: number, etag: string, pageId: string, body: Buffer|null}[], pages: number, pageSet: string}>}
   */
  async frames(d, p, { fmt = 'bw', rot = 'cw', have = new Map(), skip = 0 } = {}) {
    const pages = visiblePages(this.g, p, this.prefs(p).pages);
    const n = Math.min(pages.length, BATCH_MAX);
    const parts = [];
    this.stats.batches++;
    for (let k = 1; k <= n; k++) {
      if (k === skip) continue;
      if (parts.length) await new Promise((r) => setImmediate(r));
      const f = this.frame(d, p, { page: k, fmt, rot, etag: have.get(k) ?? '', wake: 'button', prefetch: true });
      parts.push({ page: f.page, status: f.body ? 200 : 304, etag: f.etag, pageId: f.pageId, body: f.body });
      if (!f.body) this.stats.batchUnchanged++;
    }
    this.stats.batchParts += parts.length;
    return { parts, pages: pages.length, pageSet: pageSetKey(pages) };
  }

  /**
   * Ist das Gerät an? Ein E-Ink-Bild bleibt auch ohne Strom stehen – deshalb zählt, ob sich das Gerät planmäßig meldet:
   * {state: 'an'|'nachtruhe'|'still'|null, text}. Spielraum POWER_GRACE_MS nach dem angekündigten nächsten Abruf.
   */
  powerState(d) {
    if (!d.lastSeen) return { state: null, text: null };
    const t = this.now(), tz = this.g.cfg.timezone;
    const hm = (ms) => { const p = tzParts(ms, tz); return `${String(p.hh).padStart(2, '0')}:${String(p.mm).padStart(2, '0')}`; };
    const hms = (ms) => `${hm(ms)}:${String(tzParts(ms, tz).ss).padStart(2, '0')}`;
    const next = Number.isFinite(d.nextAt) ? d.nextAt : d.lastSeen + 3600_000;
    // ab 1.3.2: wach oder schläft? Abgeleitet aus dem letzten Abruf und dem Weckgrund (Taste: 30 s Wachzeit, Wecker: 3 s)
    const awakeMs = (this.wakeOf.get(d.id) === 'button' ? 30_000 : 3_000) + AWAKE_SLACK_MS;
    if (t - d.lastSeen <= awakeMs && t <= next + POWER_GRACE_MS) return { state: 'wach', text: `wach (seit ${hms(d.lastSeen)}) · Tasten bereit`, awake: true };
    if (t <= next + POWER_GRACE_MS) {
      if (Number.isFinite(d.restTo) && d.restTo > t) return { state: 'nachtruhe', text: `an · schläft, Nachtruhe bis ${hm(d.restTo)}` };
      return { state: 'an', text: `an · schläft – nächster Abruf um ${hm(Math.max(t, next))}` };
    }
    return { state: 'still', text: 'meldet sich nicht – ausgeschaltet, ohne WLAN oder Akku leer' };
  }

  /**
   * Firmware-Stand eines Geräts: {state: 'aktuell'|'verfügbar'|'wartet'|'unbekannt', target, foot (kurzer Text für die Fußzeile oder null)}.
   * Das Gerät installiert eine höhere Version selbst beim nächsten Abruf, sofern der Akku mindestens OTA_MIN_BATTERY % hat.
   */
  updateState(d) {
    const target = this.fw?.info()?.version ?? null;
    if (target && d.ota?.blocked && d.ota.v === target && d.fw && cmpVersion(target, d.fw) > 0) return { state: d.ota.rb ? 'zurückgefallen' : 'fehlgeschlagen', target, foot: null };
    if (!target || !d.fw) return { state: 'unbekannt', target, foot: null };
    if (cmpVersion(target, d.fw) <= 0) return { state: 'aktuell', target, foot: null };
    if (Number.isFinite(d.battery) && d.battery < OTA_MIN_BATTERY) return { state: 'wartet', target, foot: `Update ${target} ab ${OTA_MIN_BATTERY} % Akku` };
    return { state: 'verfügbar', target, foot: `Update ${target} wird installiert` };
  }

  /** PNG-Vorschau einer Seite für den Spieler (ohne Gerät) */
  preview(p, id) {
    const pr = this.prefs(p);
    if (id === NIGHT_PAGE) {   // Nachtbild (so steht es in der Nachtruhe auf dem Gerät)
      const night = pr.night ?? NIGHT_PRESETS[NIGHT_DEFAULT];
      const img = this.#image(p, NIGHT_PAGE, { index: 1, count: 0, battery: this.mine(p.id).find((d) => Number.isFinite(d.battery))?.battery ?? null, rest: `Nachtruhe bis ${night.to}:00` });
      return { png: encode(img.levels, img.gray2, 'png'), etag: `"${img.hash}-png"` };
    }
    if (!PAGE_IDS.includes(id) && id !== AWARD_PAGE) throw new Error('Unbekannte Seite');
    const on = pr.pages.indexOf(id);
    const dev = this.mine(p.id).find((d) => Number.isFinite(d.battery));
    const img = this.#image(p, id, { index: on >= 0 ? on + 1 : PAGE_IDS.indexOf(id) + 1, count: on >= 0 ? pr.pages.length : PAGE_IDS.length, battery: dev?.battery ?? null });
    return { png: encode(img.levels, img.gray2, 'png'), etag: `"${img.hash}-png"` };
  }

  /** Einrichtungsbildschirm als PNG (Vorschau im Spiel, Beispielcode) */
  setupPreview(url = '') {
    const r = renderAll(setupSvg({ code: '482917', url: url ? `${url}/?infomonitor=482917` : '', fw: this.fw?.info()?.version ?? '' }));
    return encode(r.levels, r.gray2, 'png');
  }

  // ================================================================ Spieler & Spielleitung
  mine(pid) { return [...this.byId.values()].filter((d) => d.player === pid && !d.revoked).sort((a, b) => a.created - b.created); }

  view(d) {
    const fc = Number.isFinite(d.battery) ? batteryForecast(d.bh, this.now()) : null;
    return {
      id: d.id, name: d.name, model: d.model, created: d.created, lastSeen: d.lastSeen, battery: d.battery, rssi: d.rssi, fw: d.fw, blocked: !!d.blocked, ready: !!d.keyHash, fetches: d.fetches,
      orient: orientOf(d), update: this.updateState(d), power: this.powerState(d), forecast: fc ? { days: fc.days === Infinity ? 999 : fc.days, text: fc.text } : null,
      opt: optOf(d), diag: this.diagView(d), keys: this.keysView(d),
      akku: akkuView(d, this.now(), (id) => (id === 'nacht' ? 'Nachtbild' : PAGES.find((x) => x.id === id)?.title ?? id)),
    };
  }

  state(p) {
    return {
      devices: this.mine(p.id).map((d) => this.view(d)), prefs: this.prefs(p), pages: PAGES, modes: REFRESH_MODES, homes: Object.fromEntries(Object.entries(HOME_MODES).map(([k, v]) => [k, v.label])), max: MAX_DEVICES,
      nights: NIGHT_LABELS,
      firmware: this.fw?.info() ?? null,
    };
  }

  #own(p, id) {
    const d = this.byId.get(String(id ?? ''));
    if (!d || d.revoked || d.player !== p.id) throw new Error('Gerät nicht gefunden');
    return d;
  }
  rename(p, id, name) {
    const d = this.#own(p, id);
    const n = cleanText(name, 30);
    if (n.length < 2) throw new Error('Bitte einen Namen mit 2–30 Zeichen angeben');
    d.name = n;
    this.#save(d);
    return this.view(d);
  }
  /** Ausrichtung ändern: {turn, mirror, invert} (fehlende Angaben bleiben) – wirkt beim nächsten Abruf des Geräts */
  setOrient(p, id, o) {
    const d = this.#own(p, id);
    if (!o || typeof o !== 'object') throw new Error('Ausrichtung fehlt');
    const cur = orientOf(d);
    for (const k of Object.keys(ORIENT_DEFAULT)) if (o[k] !== undefined) cur[k] = !!o[k];
    d.orient = cur;
    this.#save(d);
    return this.view(d);
  }
  /** Abmelden durch den Spieler (pid) oder die Spielleitung (pid = null) */
  revoke(pid, id) {
    const d = this.byId.get(String(id ?? ''));
    if (!d || d.revoked || (pid !== null && d.player !== pid)) throw new Error('Gerät nicht gefunden');
    d.revoked = this.now();
    this.#save(d);
    console.log(`[infomonitor] Gerät ${d.id} abgemeldet${pid === null ? ' (Spielleitung)' : ''}`);
    return this.view(d);
  }
  setBlocked(id, blocked) {
    const d = this.byId.get(String(id ?? ''));
    if (!d || d.revoked) throw new Error('Gerät nicht gefunden');
    d.blocked = !!blocked;
    this.#save(d);
    return this.view(d);
  }

  adminList() {
    const t = this.now();
    return {
      devices: [...this.byId.values()].filter((d) => !d.revoked).sort((a, b) => (b.lastSeen ?? 0) - (a.lastSeen ?? 0))
        .map((d) => ({ ...this.view(d), player: this.g.players.get(d.player)?.name ?? '–', notModified: d.notModified, errors: d.errors })),
      pending: [...this.pending.values()].filter((x) => !x.paired && x.expires >= t).length,
      diag: this.diag(),
      firmware: this.fw?.info() ?? null,
    };
  }

  /** anonyme Kennzahlen (Diagnose, Admin): keine Namen, IDs oder Schlüssel */
  diag() {
    const t = this.now();
    const live = [...this.byId.values()].filter((d) => !d.revoked);
    const fw = {};
    for (const d of live) if (d.fw) fw[d.fw] = (fw[d.fw] ?? 0) + 1;
    // Akku: nur die Verteilung der Prognosen (Tage) und des Verbrauchs je Tag, keine einzelnen Geräte
    const fc = live.map((d) => batteryForecast(d.bh, t)).filter((x) => Number.isFinite(x.days));
    const med = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
    const modes = {};
    for (const pid of new Set(live.map((d) => d.player))) {
      const p = this.g.players.get(pid);
      if (!p) continue;
      const m = this.prefs(p);
      modes[m.mode] = (modes[m.mode] ?? 0) + 1;
      modes[`nacht:${m.nightKey}`] = (modes[`nacht:${m.nightKey}`] ?? 0) + 1;
    }
    return {
      devices: live.length, players: new Set(live.map((d) => d.player)).size, active24h: live.filter((d) => d.lastSeen && t - d.lastSeen < DAY).length,
      blocked: live.filter((d) => d.blocked).length, revoked: this.byId.size - live.length, firmware: fw, einstellungen: modes,
      akku: { mitPrognose: fc.length, medianTage: med(fc.map((x) => x.days)), medianProzentJeTag: med(fc.map((x) => x.perDay)) },
      ...this.stats, renderMsAvg: this.stats.renders ? Math.round(this.stats.renderMs / this.stats.renders) : null, cache: this.cache.size,
      renderPages: Object.fromEntries([...this.pageRender].map(([id, r]) => [id, { n: r.n, avgMs: Math.round(r.ms / r.n), maxMs: r.max }])),
      geraeteEinstellungen: {
        teilaktualisierung: live.filter((d) => optOf(d).partial).length, diashow: live.filter((d) => optOf(d).slide).length,
        graustufenAus: live.filter((d) => !optOf(d).gray).length, akkuWarnungAus: live.filter((d) => !optOf(d).lowBatt).length,
      },
      updates: { fehlgeschlagen: live.filter((d) => d.ota?.blocked && !d.ota.rb).length, rueckfall: live.filter((d) => d.ota?.rb).length, offen: live.filter((d) => d.ota?.open).length },
    };
  }

  /**
   * Gerätemeldungen für den Diagnose-Export (Abschnitt infomonitorGeraete): je Gerät nur laufende Nummer, Firmware, Kennwerte,
   * Tastendrücke mit Spannungen, Selbsttest-Berichte und Ereignisse – keine Geräte-ID, kein Spieler, kein Name, die WLAN-Kennung
   * nur als (je Gerät gesalzener) Hash. Zum Einmessen der geschätzten Tastenspannungen und für Rückfall/Teilaktualisierung.
   */
  diagDevices() {
    const t = this.now();
    const live = [...this.byId.values()].filter((d) => !d.revoked && d.lastSeen).sort((a, b) => (a.created ?? 0) - (b.created ?? 0));
    // Tastendrücke aller Geräte je Taste: Spannungen beider Leitern (für die Grenzen WIBO_BTN1_BANDS / WIBO_BTN2_SPLIT_MV)
    const keyStats = {};
    for (const d of live) for (const k of d.keys ?? []) {
      const x = (keyStats[k.k] ??= { n: 0, l1: [], l2: [] });
      x.n++; x.l1.push(k.l1); x.l2.push(k.l2);
    }
    const span = (a) => { const v = a.filter(Number.isFinite).sort((x, y) => x - y); return v.length ? { min: v[0], median: v[Math.floor(v.length / 2)], max: v.at(-1) } : null; };
    return {
      geraete: live.map((d, i) => ({
        nr: i + 1, fw: d.fw ?? null, model: d.model ?? null, zuletztVorStunden: Math.round((t - d.lastSeen) / 360_000) / 10, akku: d.battery ?? null,
        opt: optOf(d), kennwerte: d.kv ? { ...d.kv, at: undefined, vorStunden: Math.round((t - d.kv.at) / 360_000) / 10 } : null,
        // ab 1.3.1 mit Rohwerten, USB, Light-Sleep und Nummer der eingemessenen Taste
        tasten: (d.keys ?? []).slice(-30).map((k) => ({ k: k.k, l1: k.l1, l2: k.l2, ...(k.r1 !== undefined ? { r1: k.r1, r2: k.r2, usb: !!k.usb, light: !!k.light, tab: !!k.tab, ix: k.ix } : {}), ...(k.w ? { wirkung: k.w } : {}) })),
        ruhewerte: d.kv ? { l1: d.kv.i1 ?? null, l2: d.kv.i2 ?? null, roh1: d.kv.r1 ?? null, roh2: d.kv.r2 ?? null, freiAb1: d.kv.f1 ?? null, freiAb2: d.kv.f2 ?? null, lightSleep: d.kv.ls ?? null } : null,
        tastenTabelle: d.keyTab ? {
          stand: d.keyTab.rev, quelle: d.keyTab.src ?? null, vorStunden: Math.round((t - (d.keyTab.at ?? t)) / 360_000) / 10, freiAb: d.keyTab.free ?? [0, 0],
          zentren: (d.keyTab.keys ?? []).map((k) => ({ leiter: k.l, mv: k.mv, roh: k.raw ?? -1, wirkung: k.act })), ruhe: d.keyTab.idle ?? null,
          amGeraet: d.kv?.kr ?? null,
        } : null,
        einmessenAngefordert: keyCalPending(d, t),
        // ab 1.3.2: was aus jedem Tastendruck wurde (Aktion, Übernahme, Bildquelle, ms bis zum Bild)
        wirkung: (d.acts ?? []).slice(-30).map((x) => ({ vorStunden: Math.round((t - x.t) / 360_000) / 10, a: x.a, how: x.how, src: x.src, ms: x.ms, l1: x.l1, l2: x.l2, text: actText(x) })),
        berichte: (d.reports ?? []).map((r) => ({ ...r, at: undefined, vorStunden: Math.round((t - r.at) / 360_000) / 10, wifi: { ...r.wifi, ssidHint: undefined } })),
        ereignisse: (d.events ?? []).map((e) => ({ ...e, t: undefined, vorStunden: Math.round((t - e.t) / 360_000) / 10 })),
        update: d.ota ? { v: d.ota.v, fails: d.ota.fails ?? 0, blocked: !!d.ota.blocked, rueckfall: !!d.ota.rb, offen: !!d.ota.open } : null,
      })),
      tastenJeTaste: Object.fromEntries(Object.entries(keyStats).map(([k, x]) => [k, { n: x.n, leiter1: span(x.l1), leiter2: span(x.l2) }])),
    };
  }

  /** Testhilfe: Grauwerte eines Puffers (gray2) */
  static levels(buf) { return unpack2(buf); }
}
