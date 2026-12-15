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
// Ab Firmware 1.4.0 (nur zusätzliche Kopfzeilen und Endpunkte, 1.2.x–1.3.2 laufen unverändert weiter):
//   - Unterseiten (eink/subpages.js): frame?page=P&sub=k → X-Sub, X-Subs; Sammelabruf mit subs=1 auch die Unterseiten
//   - Schnellwahl (X-Fav: Lieblingsseite), Tageszeit-Profile (X-Home-Page: Seite für „zurück nach …“, Sprung beim Wechsel des
//     Zeitfensters) und Ereignis-Sprung (eilige Meldung, Battle-Start) → X-Jump: p (Profil) bzw. e (Ereignis); d.profWin, d.evDone
//   - Firmware-Updates nur im gewählten Fenster (d.opt.upd: sofort | nachts | netzteil), nie während der Bedienung; die
//     Spielleitung kann ein Update erzwingen (d.otaForce)
//   - Teilaktualisierung „Test“: volles Bild spätestens alle pm Minuten, Testmuster auf Bitte (X-Config pt=1), Kennwerte
//     pq/pd/fd (Anzahl und Dauer der Teilbilder) in X-Diag
//   - WLANs aus dem Spiel (d.wifi, siehe wifi*): Passwort verschlüsselt mit einem Schlüssel, den nur das gekoppelte Gerät
//     ableiten kann (oder ersatzweise EINK_WIFI_SECRET), höchstens 24 h, Abholung nur über HTTPS (GET /api/device/wifi),
//     nach der Bestätigung des Geräts gelöscht. Nie in Logs, Diagnose oder Export. X-Nets: gespeicherte SSIDs des Geräts
import { randomBytes, randomInt, createHash, createHmac, timingSafeEqual, createPrivateKey, createPublicKey, generateKeyPairSync, diffieHellman, createCipheriv, createDecipheriv } from 'node:crypto';
import { tokenHash } from '../auth.js';
import { cleanText, uid } from '../util.js';
import { tzParts, isTradingDate, zonedTs } from '../calendar.js';
import { PAGES, PAGE_IDS, pageSvg, setupSvg, withNotes, noteIdsOf, OPTIONAL_PAGES, NIGHT_PAGE, NOTE_PAGE, fieldsOf, fieldHeader } from './pages.js';
import { packBits, deltaEncode, crcHex, capsOf, BaseStore } from './codec.js';
import { keyLabels, turnOf, KEY_POS, KEY_POS_ORDER, LABEL_MODES, LABEL_DEFAULT } from './keylabels.js';
import { visiblePages } from './livepages.js';
import { awardDue, awardShown, AWARD_PAGE } from './morepages.js';
import { riskAlarms } from './eventpages.js';
import { BATT_STEP_MIN, BATT_DAYS, recordBattery, noteUse, akkuView } from './akku.js';
import { markShown, noteState, urgentUnshown } from './notes.js';
import { subCount, subModel, subSvg, subsOn, SUB_PAGES, SUB_BATCH_MAX, SUB_FW } from './subpages.js';
import { VERSION_RE } from './firmware.js';
import { renderAll, encode, unpack2 } from './render.js';
import { cmpVersion } from './firmware.js';
import { normTable, keyTabHeader, nextRev, KEY_ACTS, KEYCAL_REQ_MS } from './keys.js';
import { actCapable, actState, actToken, actNonce, applyAct, choiceOf, choiceText, isNavAct, ACT_RATE, ACT_NAV_RATE, ACK_MS, ACT_RE } from './actions.js';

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
export const OPT_DEFAULT = Object.freeze({ partial: false, fullEvery: 10, slide: false, slideMin: 2, lowBatt: 15, gray: true, fullMin: 30, upd: 'nachts', labels: LABEL_DEFAULT });
export const OPT_LIMITS = { fullEvery: [2, 50], slideMin: [1, 30] };
/** ab 1.4.0: volles Bild spätestens alle so viele Minuten (Teilaktualisierung „Test“, gegen Geisterbilder) */
export const FULL_MIN_STEPS = [10, 30, 60, 120];
/** ab 1.4.0: wann ein Firmware-Update installiert werden darf */
export const UPD_MODES = Object.freeze({ sofort: 'Sofort (beim nächsten Abruf, auch nach Tastendruck)', nachts: 'Nachts (in der Nachtruhe)', netzteil: 'Nur am Netzteil' });
/** „nachts“ wartet höchstens so lange; danach kommt das Update beim nächsten planmäßigen Abruf ohne Bedienung */
export const UPD_WAIT_MAX_MS = 48 * 3600_000;
/** ohne Nachtruhe gilt für „nachts“ dieses Fenster (Stunden) */
export const UPD_NIGHT_FALLBACK = Object.freeze({ from: 1, to: 5 });
/** so lange ohne Tastendruck, bevor ein Update oder ein Sprung (Profil) kommen darf (Sekunden) */
export const IDLE_UPDATE_S = 300, IDLE_PROFILE_S = 300, IDLE_EVENT_S = 120;
/** Testmuster der Teilaktualisierung: Bitte verfällt nach */
export const PTEST_REQ_MS = 2 * 3_600_000;
/** Firmware mit Unterseiten, Schnellwahl, Profilen, Ereignis-Sprung, WLANs aus dem Spiel */
export const FW_14 = SUB_FW;
const fw14 = (d) => !!d?.fw && cmpVersion(d.fw, FW_14) >= 0;
export const LOW_BATT_STEPS = [0, 10, 15, 20, 25, 30];   // 0 = keine Akku-Warnung
export const SLIDE_STEPS = [1, 2, 5, 10, 15, 30];
/** Akku kritisch: das Gerät zeigt „Bitte laden“ und schläft bis zum Einschaltknopf (X-Config bc) */
export const BATT_CRIT = 5;
/** so viele Selbsttest-Berichte und Tastendrücke je Gerät aufheben */
export const REPORT_MAX = 5, KEYS_MAX = 60, EVENTS_MAX = 12, ACTS_MAX = 30;
/** ein ausgeliefertes Update, nach dem sich das Gerät so oft mit der alten Version meldet, gilt als fehlgeschlagen */
export const OTA_MAX_FAILS = 2;
/** ab 1.6.0: Teilaktualisierung ab Werk an, gepackte Bilder, Differenzbilder, Uhr-Felder, Takt bei schwachem Akku gestreckt */
export const FW_16 = '1.6.0';
export const fw16 = (d) => !!d?.fw && cmpVersion(d.fw, FW_16) >= 0;
/**
 * ab 1.7.0: schnelles Blättern (eigene Wellenform ohne Löschen, volles Bild nach fastEvery schnellen Seitenwechseln),
 * Wellenform umgekehrt (fastSwap, falls das Panel die Farben der schnellen Wellenform vertauscht), SPI-Takt („auto“: 20 MHz
 * mit Rückfall auf 10 MHz, „sicher“: immer 10 MHz). Abruf mit Bild (GET /api/device/bundle), X-Spi, X-Acts mit Zeichenart.
 * Die Einstellungen erscheinen nur bei Geräten ab 1.7.0 (optOf), ältere Geräte und ihre Ansicht bleiben unverändert.
 */
export const FW_17 = '1.7.0';
export const fw17 = (d) => !!d?.fw && cmpVersion(d.fw, FW_17) >= 0;
export const FAST_DEFAULT = Object.freeze({ fast: false, fastEvery: 6, fastSwap: false, spi: 'auto' });
export const FAST_STEPS = [3, 6, 10, 15];
export const SPI_MODES = Object.freeze({ auto: 'automatisch (20 MHz, Rückfall auf 10 MHz)', sicher: 'sicher (immer 10 MHz)' });
/** X-Spi „20“ bzw. „10/k“: Takt in MHz, beim langsamen Takt der Grund (c beim Bauen festgelegt, s im Spiel auf sicher,
 *  k kein BUSY nach dem Zeichenbefehl, b BUSY-Zeitüberschreitung) */
export const SPI_WHY = Object.freeze({ c: 'beim Bauen festgelegt', s: 'im Spiel auf „sicher“ gestellt', k: 'Rückfall: Display meldete sich nicht (kein BUSY)', b: 'Rückfall: Display brauchte zu lange (BUSY)' });
export function parseSpi(h) {
  const m = /^(\d{1,2})(?:\/([cskb]))?$/.exec(String(h ?? '').trim());
  if (!m) return null;
  const mhz = Number(m[1]);
  return mhz >= 1 && mhz <= 80 ? { mhz, why: m[2] ?? '' } : null;
}
/**
 * Geräte-Einstellungen samt Vorgaben. Ab Firmware 1.6.0 ist die Teilaktualisierung ab Werk an – außer der Spieler hat sie
 * selbst geschaltet (opt.partialSet, gesetzt von setOpt ab Server 1.6.0). Vorher gespeicherte Einstellungen tragen immer
 * partial (setOpt speicherte alle Felder) – ob ein „aus“ darin gewählt oder nur die Vorgabe war, lässt sich nicht trennen;
 * es gilt daher als Vorgabe.
 */
export const optOf = (d) => {
  const { partialSet, ...o } = { ...OPT_DEFAULT, ...(fw17(d) ? FAST_DEFAULT : {}), ...(d?.opt ?? {}) };
  if (!partialSet && fw16(d)) o.partial = true;
  if (!fw17(d)) for (const k of Object.keys(FAST_DEFAULT)) delete o[k];
  return o;
};
/** ab 1.6.0: Takt bei schwachem Akku strecken (nicht am Netzteil): unter 20 % doppelt, unter 10 % vierfach so lang */
export const BATT_STRETCH = Object.freeze([[10, 4], [20, 2]]);
/** gestreckt wird höchstens bis zu diesem Abstand (Sekunden); längere Takte bleiben, wie sie sind */
export const BATT_STRETCH_MAX_S = 4 * 3600;
export function batteryStretch(battery, charging = false) {
  if (charging || !Number.isFinite(battery)) return 1;
  for (const [lim, f] of BATT_STRETCH) if (battery < lim) return f;
  return 1;
}
export function batterySecs(secs, battery, charging = false) {
  const f = batteryStretch(battery, charging);
  return f === 1 ? secs : Math.max(secs, Math.min(secs * f, BATT_STRETCH_MAX_S));
}
/** Zeitzonen-Versatz in Sekunden (für die Uhr-Felder der Firmware) */
export function tzOffsetS(now, tz) {
  const p = tzParts(now, tz);
  return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss) - Math.floor(now / 1000) * 1000) / 1000);
}
/** X-Config für die Firmware ab 1.3.0: pu (Teilaktualisierung), pf (voll alle N), ss (Diashow, Minuten, 0 = aus), bc, g */
/** ab 1.3.1 dazu: kt (Tastentabelle, sobald der Server eine kennt) und kc=1 (bitte Tasten einmessen) – ältere Firmware ignoriert sie */
/** ab 1.7.0 (Geräte ab 1.7.0 oder X-Cap mit fast) dazu: ft (schnelles Blättern), fn (volles Bild nach N schnellen Wechseln),
 *  fx (schnelle Wellenform umgekehrt), sp (SPI-Takt in MHz: 10 = sicher, 20 = automatisch) */
export function configHeader(d, now = Date.now(), cap = '') {
  const o = optOf(d);
  const kt = keyTabHeader(d?.keyTab);
  const kc = keyCalPending(d, now);
  // ab 1.4.0: pm (volles Bild spätestens alle N Minuten), pt=1 (bitte Testmuster der Teilaktualisierung) – ältere Firmware ignoriert sie
  const v14 = fw14(d), pt = v14 && Number.isFinite(d?.ptReq) && now - d.ptReq < PTEST_REQ_MS;
  const f = fw17(d) || capsOf(cap).fast ? { ...FAST_DEFAULT, ...o } : null;
  const v17 = f ? `;ft=${f.fast ? 1 : 0};fn=${f.fastEvery};fx=${f.fastSwap ? 1 : 0};sp=${f.spi === 'sicher' ? 10 : 20}` : '';
  return `pu=${o.partial ? 1 : 0};pf=${o.fullEvery};ss=${o.slide ? o.slideMin : 0};bc=${BATT_CRIT};g=${o.gray ? 1 : 0}${kt ? `;${kt}` : ''}${kc ? ';kc=1' : ''}${v14 ? `;pm=${o.fullMin}` : ''}${pt ? ';pt=1' : ''}${v17}`;
}
/** wartet eine Bitte ums Einmessen der Tasten auf das Gerät? (verfällt nach KEYCAL_REQ_MS) */
export const keyCalPending = (d, now = Date.now()) => Number.isFinite(d?.keyCalReq) && now - d.keyCalReq < KEYCAL_REQ_MS;
const DIAG_KEYS = {
  mv: [0, 6000], ma: [-5000, 5000], tc: [-2730, 1500], hk: [0, 400], wm: [0, 600_000], fm: [0, 600_000], dm: [0, 600_000], am: [0, 3_600_000], i1: [-1, 4000], i2: [-1, 4000], rr: [0, 30], pn: [0, 255], pb: [0, 1], gl: [0, 9], ch: [0, 1], ob: [0, 9],
  // ab 1.3.1: Ruhewerte als Rohwert, „frei ab“ je Leiter, Tastentabelle (Stand, Anzahl, unbestätigt), Light-Sleep, USB
  r1: [-1, 4095], r2: [-1, 4095], f1: [0, 3300], f2: [0, 3300], kr: [0, 65535], kn: [0, 6], kp: [0, 1], ls: [0, 1], us: [0, 1],
  // ab 1.3.2: Zeit vom letzten Tastendruck bis zum Bild (ms), Sammelabruf genutzt, gültige Seiten im Flash, Teilaktualisierung für das Zustandsfeld
  fi: [0, 600_000], sb: [0, 1], cv: [0, 20], zf: [0, 1],   // cv ab 1.8.0 bis 20 Plätze
  // ab 1.4.0: Sekunden seit dem letzten Tastendruck, Teilbilder seit dem Start (Anzahl), Dauer des letzten Teil- und Vollbilds
  // (ms), Testmuster gezeichnet (1), Unterseiten im Flash
  ui: [0, 864_000], pq: [0, 65_535], pd: [0, 60_000], fd: [0, 60_000], pt: [0, 1], cs: [0, 100],
  // ab 1.4.4: Nummer der Wachphase seit dem Kaltstart; Grund des letzten misslungenen Updates (OTA_FAIL), HTTP-Status bzw.
  // Ladestand, Fehler von Update.getError() und Version als Zahl a·10000 + b·100 + c
  wn: [0, 65_535], of: [0, 20], oh: [-99, 999], oe: [0, 255], ov: [0, 999_999],
  // ab 1.6.0: Netz (0 DHCP, 1 gespeicherte Adresse, 2 gespeicherte Adresse ging nicht → DHCP), Kälte-Stufe (0 normal, 1 unter
  // 10 °C: keine Teilbilder, 2 unter 0 °C), Byte über die Leitung im letzten Durchgang, Art des letzten Bilds (0 roh,
  // 1 gepackt, 2 Differenz, 3 Differenz verworfen → voll), Uhr-Felder nachgezeichnet seit dem Start
  wi: [0, 2], cl: [0, 2], zb: [0, 2_000_000], ze: [0, 3], tk: [0, 65_535],
  // ab 1.7.0: SPI-Takt (MHz), schnelle Bilder seit dem Start und Dauer des letzten (ms), Treffer und Auslassungen des Vorladens
  // der nächsten Seite in den Arbeitsspeicher, WLAN-Zeit des letzten Durchgangs (ms), Abruf mit Bild genutzt, kleinster freier
  // Arbeitsspeicher (KiB), Übertragung und BUSY des letzten Bilds (ms), Fenster im letzten Teilbild
  sp: [0, 80], sq: [0, 65_535], sd: [0, 60_000], vh: [0, 65_535], vs: [0, 65_535], wo: [0, 600_000], bu: [0, 1], hm: [0, 400], tx: [0, 60_000], bz: [0, 60_000], wk: [0, 8],
  // ab 1.8.0: SD-Karte (0 nicht eingebaut, 1 eingebunden, 2 Fehler, 3 pausiert, 4 nicht gebraucht), Kopien auf der Karte, Dauer
  // des Einbindens (ms), freier Flash (KiB), Größe (Byte) und Schreibdauer (ms) der letzten gepackten Kopie, Seitenwechsel per
  // Taste seit dem Start ohne bzw. mit WLAN
  sk: [0, 4], sn: [0, 200], sm: [0, 60_000], fk: [0, 4096], cb: [0, 120_000], cw: [0, 60_000], ol: [0, 65_535], on: [0, 65_535],
};

// ---------------------------------------------------------------- Weckgrund (X-Wake, X-Diag rr/ch/wn; Zählung ab 1.3.1)
/** esp_reset_reason_t (ESP-IDF 4.4, ESP32-C3) → Klartext */
export const RESET_REASONS = Object.freeze({
  0: 'unbekannt', 1: 'Einschalten (Strom an)', 2: 'externer Reset', 3: 'Neustart durch die Firmware (z. B. nach einem Update)',
  4: 'Absturz', 5: 'Watchdog (Interrupt)', 6: 'Watchdog (Aufgabe)', 7: 'Watchdog', 8: 'Aufwachen aus dem Tiefschlaf',
  9: 'Unterspannung (Akku zu schwach)', 10: 'SDIO-Reset',
});
/** Weckgrund-Klassen: t Zeitgeber, b Knopf (Taste, Einschaltknopf), k Kaltstart (Strom an, Unterspannung, externer Reset),
 *  r Neustart (Firmware, Absturz, Watchdog) */
export const WAKE_CLASSES = Object.freeze({ t: 'Zeitgeber', b: 'Knopf', k: 'Kaltstart', r: 'Neustart' });
const RR_COLD = new Set([0, 1, 2, 9]);
/** Klasse eines Aufwachens aus X-Wake und rr (8 = aus dem Tiefschlaf: dann zählt X-Wake) */
export function wakeClass(wake, rr) {
  if (Number.isFinite(rr) && rr !== 8) return RR_COLD.has(rr) ? 'k' : 'r';
  return wake === 'timer' ? 't' : 'b';
}
/** zwei Abrufe ohne Wachphasen-Nummer (Firmware vor 1.4.4) gehören zu verschiedenen Wachphasen, wenn so viel dazwischen liegt */
export const WAKE_GAP_MS = 60_000;
/** so lange am Akku nur per Knopf/Kaltstart (mit ausgefallenem planmäßigem Abruf), bis „wacht nicht von selbst auf“ gilt */
export const WAKE_WARN_MS = 6 * 3_600_000;
const WAKE_HOUR = 3_600_000, WAKE_KEEP_H = 7 * 24 + 1;
/** Stundenfach: [Stundenbeginn, Zeitgeber, Knopf, Kaltstart, Neustart, davon am Netzteil, Zeitgeber am Akku] */
const WB = { t: 1, b: 2, k: 3, r: 4, ac: 5, tb: 6 };

// ---------------------------------------------------------------- Grund eines misslungenen Updates (X-Diag of, ab 1.4.4)
export const OTA_FAIL = Object.freeze({ 1: 'http', 2: 'antwort', 3: 'begin', 4: 'abbruch', 5: 'schreiben', 6: 'pruefsumme', 7: 'end', 8: 'akku', 9: 'verbindung' });
/** Klartext zum Grund (of) mit HTTP-Status bzw. Ladestand (oh) und Fehler von Update.getError() (oe) */
export function otaFailText(of, oh, oe) {
  const e = Number.isFinite(oe) && oe ? ` (Fehler ${oe})` : '';
  switch (of) {
    case 1: return Number.isFinite(oh) && oh < 0 ? `Verbindung zum Server abgebrochen (HTTP-Fehler ${oh})` : `Server antwortet mit HTTP ${oh ?? '?'}`;
    case 2: return 'Antwort des Servers ohne passende Version oder Prüfsumme';
    case 3: return `Installation ließ sich nicht beginnen – zu wenig Platz im Flash${e}`;
    case 4: return 'Übertragung abgebrochen (Verbindung unterbrochen oder zu langsam)';
    case 5: return `Schreiben in den Flash fehlgeschlagen${e}`;
    case 6: return 'Prüfsumme stimmt nicht – Abbild beschädigt angekommen';
    case 7: return `Abschluss der Installation fehlgeschlagen${e}`;
    case 8: return `zu wenig Akku (${Number.isFinite(oh) ? `${oh} %` : 'unbekannt'}, nötig ${OTA_MIN_BATTERY} %)`;
    case 9: return 'keine Verbindung zum Server';
    default: return `unbekannter Grund ${of}`;
  }
}
/** Version aus X-Diag ov (a·10000 + b·100 + c) → „a.b.c“ */
export const unpackVersion = (n) => (Number.isFinite(n) && n > 0 ? `${Math.floor(n / 10000)}.${Math.floor(n / 100) % 100}.${n % 100}` : null);
/** X-Diag „mv=4012;ma=-12;…“ → Zahlen (unbekannte Schlüssel und Unsinn fallen weg) */
export function parseDiag(h) {
  const out = {};
  for (const part of String(h ?? '').slice(0, 1000).split(';')) {   // ab 1.8.0 mehr Kennwerte (bis 1.7.0 reichten 600 Zeichen)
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
 *   A Aktion: N Weiter, P Zurück, R alles neu laden, W Einschaltknopf weckt aus dem Tiefschlaf, O anderes (Selbsttest, Meldung), F Schnellwahl (ab 1.4.0)
 *   H Übernahme: S kurz, L lang (waitPress), Q während Laden/Zeichnen gedrückt (Warteschlange), W Wecken;
 *     verworfen: D Warteschlange voll, B Entprellen gescheitert (ms = Anzahl)
 *   Q Bildquelle: F Flash (frische Kopie), A ältere Kopie aus dem Flash sofort, danach Netz, N Netz, U schon angezeigt bzw.
 *     unverändert, Z übersprungen (weitergeblättert, nur die Endseite gezeichnet), X kein Bild (Fehler), - nichts zu zeichnen
 *   ms vom Druck (bei Q: von der Übernahme) bis zum fertigen Bild; l1/l2 Spannungen des Drucks (-1 = unbekannt)
 * Ab 1.7.0 optional ein 7. Feld „K“ Zeichenart: v voll, s schnell (eigene Wellenform), t Teilbild (Fenster), - keine; dazu
 *   Q = V (aus dem Vorab-Puffer im Arbeitsspeicher, während des vorigen Bilds geladen).
 */
export const ACT_TEXT = Object.freeze({
  a: { N: 'Weiter', P: 'Zurück', R: 'Neu laden', W: 'Wecken', O: 'Anderes', F: 'Schnellwahl', T: 'Aktion per Taste' },
  how: { S: 'kurz', L: 'lang', Q: 'gemerkt (während Laden/Zeichnen)', W: 'weckt', D: 'verworfen: Warteschlange voll', B: 'verworfen: Entprellen' },
  src: { F: 'aus dem Flash', A: 'alte Kopie aus dem Flash, dann Netz', N: 'aus dem Netz', U: 'unverändert', Z: 'übersprungen', X: 'kein Bild (Fehler)', '-': 'ohne Bild', V: 'aus dem Vorab-Puffer' },
  kind: { v: 'voll', s: 'schnell', t: 'Teilbild' },
});
export function parseActs(h) {
  const out = [];
  for (const part of String(h ?? '').slice(0, 800).split(',')) {
    const m = /^([NPRWOFT])\/([SLQWDB])\/([FANUZXV-])\/(\d{1,6})\/(-?\d{1,4})\/(-?\d{1,4})(?:\/([vst-]))?$/.exec(part.trim());
    if (!m || out.length >= 16) continue;
    out.push({ a: m[1], how: m[2], src: m[3], ms: Number(m[4]), l1: Number(m[5]), l2: Number(m[6]), ...(m[7] && m[7] !== '-' ? { kind: m[7] } : {}) });
  }
  return out;
}
/** kurzer Text „Weiter, kurz – aus dem Flash in 3,1 s“ (Spalte „Wirkung“) */
export function actText(x) {
  if (x.how === 'D' || x.how === 'B') return `${ACT_TEXT.how[x.how]} (${x.ms}×)`;
  const sec = x.ms > 0 ? ` in ${(x.ms / 1000).toFixed(1).replace('.', ',')} s` : '';
  const kind = x.kind && ACT_TEXT.kind[x.kind] ? ` (${ACT_TEXT.kind[x.kind]})` : '';
  return `${ACT_TEXT.a[x.a] ?? x.a}, ${ACT_TEXT.how[x.how] ?? x.how} – ${ACT_TEXT.src[x.src] ?? x.src}${x.src === 'Z' || x.src === '-' ? '' : sec}${kind}`;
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
  meldungen: 'mittel', benachrichtigungen: 'mittel', firma: 'mittel', aufgaben: 'mittel', boersennews: 'mittel', chef: 'mittel', briefing: 'ruhig', abend: 'ruhig', bedienung: 'ruhig', gesten: 'ruhig',
  termine: 'mittel', rangliste: 'mittel', depotdetail: 'live', woche: 'ruhig', abstimmung: 'mittel', [AWARD_PAGE]: 'mittel',
  zeitung: 'ruhig', steckbrief: 'mittel', politik: 'ruhig', konjunktur: 'mittel',
  berichtssaison: 'mittel', orders: 'live', kampagne: 'mittel',
  karte: 'ruhig', saison: 'mittel', freunde: 'mittel', begriff: 'ruhig', bilder: 'mittel',
  einladung: 'live', tipps: 'mittel', freigabe: 'live', countdown: 'live',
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
/** Sammelabruf: höchstens so viele Seiten (Seiten-Zwischenspeicher der Firmware, WIBO_CACHE_MAX_PAGES). Nur diese Plätze
 *  haben Flash-Kopien und Unterseiten (Firmware: rtcSubs je Platz 1…12); weitere Seiten holt das Gerät beim Blättern übers WLAN */
export const BATCH_MAX = 12;
/** höchstens so viele Seiten gleichzeitig eingeschaltet (Seitenpunkte der Fußzeile bleiben lesbar; docs/INFOMONITOR.md) */
export const MAX_ON_PAGES = 20;
/**
 * ab Firmware 1.8.0 (X-Cap p20 bzw. X-Firmware ≥ 1.8.0): Die Firmware speichert Seiten gepackt im Flash und, falls eine SD-Karte
 * steckt, zusätzlich dort – damit haben alle gleichzeitig möglichen Seiten (MAX_ON_PAGES) samt Unterseiten Platz. Sammelabruf,
 * X-Have und Unterseiten gelten dann für die Plätze 1…CACHE_SLOTS_P20, und je Abruf kommen bis zu SUB_BATCH_P20 Unterseiten mit.
 */
export const FW_18 = '1.8.0';
export const fw18 = (d) => !!d?.fw && cmpVersion(d.fw, FW_18) >= 0;
export const CACHE_SLOTS_P20 = MAX_ON_PAGES;
export const SUB_BATCH_P20 = 16;
/** Plätze mit Zwischenspeicher im Gerät (Sammelabruf, Unterseiten): 12 bis Firmware 1.7.x, ab 1.8.0 bzw. X-Cap p20 alle 20 */
export function cacheSlots(d, cap = '') { return capsOf(cap).p20 || fw18(d) ? CACHE_SLOTS_P20 : BATCH_MAX; }
/** höchstens so viele Unterseiten je Sammelabruf bzw. Abruf mit Bild */
export function subBatchMax(d, cap = '') { return capsOf(cap).p20 || fw18(d) ? SUB_BATCH_P20 : SUB_BATCH_MAX; }
/**
 * ab 1.8.0 (X-Cap ttl): Gültigkeit einer Kopie im Gerät in Sekunden (X-Ttl bzw. 11. Feld je Teil). So lange zeichnet die
 * Firmware die Seite beim Blättern ohne WLAN; danach zeigt sie die Kopie sofort und fragt bedingt nach (304 = bestätigt).
 *   - Seiten, deren Inhalt sich nur einmal am Tag ändert (Bedienung, Gesten, Begriff des Tages; STATIC_PAGES): bis kurz
 *     nach Mitternacht (Zeitzone des Spiels), höchstens TTL_STATIC_MAX_S
 *   - alle anderen: zweimal ihr eigener Takt (pageSecs, also live/mittel/ruhig, Netzteil, Nachtruhe), mindestens
 *     TTL_MIN_S, höchstens TTL_MAX_S – wie die bisherige Regel der Firmware (2 × Takt, mindestens 10 Minuten), aber je Seite
 * Die Uhrzeit „Stand“ im Bild bleibt die der letzten inhaltlichen Änderung; eine Kopie gibt sich also nie als neuer aus, als
 * sie ist. Das Meldungsband einer lange gültigen Seite kann beim Blättern ohne WLAN fehlen – die angezeigte Seite holt das Gerät
 * bei jedem planmäßigen Aufwachen ohnehin neu.
 */
export const STATIC_PAGES = Object.freeze(['bedienung', 'gesten', 'begriff']);
export const TTL_MIN_S = 600, TTL_MAX_S = 6 * 3600, TTL_STATIC_MAX_S = 24 * 3600;
export function copyTtl(id, refresh, { now = 0, tz = 'Europe/Berlin' } = {}) {
  const r = Number.isFinite(refresh) && refresh > 0 ? refresh : 300;
  if (STATIC_PAGES.includes(id)) {
    const t = tzParts(now, tz);
    const toMidnight = 86_400 - (t.hh * 3600 + t.mm * 60 + (t.ss ?? 0)) + 60;
    return Math.max(TTL_MIN_S, Math.min(TTL_STATIC_MAX_S, toMidnight));
  }
  return Math.max(TTL_MIN_S, Math.min(TTL_MAX_S, 2 * r));
}
/** X-Have „2="abc-bw-cw",3="def-bw-cw"“ → Map Seite → ETag (Unsinn fällt weg). Ab 1.8.0 Plätze bis MAX_ON_PAGES; was über die
 *  Plätze des Geräts hinausgeht, liest frames() ohnehin nicht */
export function parseHave(h) {
  const out = new Map();
  for (const part of String(h ?? '').slice(0, 6000).split(',')) {
    // ab 1.4.0 auch Unterseiten „P.k“ (Schlüssel dann als Text „P.k“)
    const m = /^\s*(\d{1,2})(?:\.(\d))?\s*=\s*("?[A-Za-z0-9_-]{1,80}"?)\s*$/.exec(part);
    if (!m || Number(m[1]) < 1 || Number(m[1]) > MAX_ON_PAGES) continue;
    if (m[2] !== undefined) { if (Number(m[2]) >= 1) out.set(`${m[1]}.${m[2]}`, m[3]); } else out.set(Number(m[1]), m[3]);
  }
  return out;
}
/**
 * Seiten, die ohne eigene Auswahl eingeschaltet sind. Benachrichtigungen, Morgen-Briefing und Abendbilanz schaltet man selbst
 * zu – sie kommen auch zu bestehenden Auswahlen nicht von selbst dazu (prefs ergänzt nur Seiten aus DEFAULT_PAGES).
 */
export const DEFAULT_PAGES = PAGE_IDS.filter((id) => !OPTIONAL_PAGES.includes(id));
/**
 * Entfernte bzw. zusammengelegte Seiten → Nachfolgeseite. Gespeicherte Auswahlen, Lieblingsseite, Tageszeit-Profile und die
 * Vorschau bilden alte IDs darauf ab, damit kein Gerät eine unbekannte oder leere Seite bekommt (die Nachfolgerin rückt an
 * die Stelle der alten Seite; war sie schon gewählt, bleibt sie an ihrem Platz).
 *   heute → termine: „Heute: Termine & Watchlist“ zeigte dieselben Termine; die Ereignisse zu eigenen Werten stehen
 *                            jetzt unter den Terminen.
 */
export const PAGE_MOVED = Object.freeze({ heute: 'termine' });
/** gespeicherte Seiten-ID → gültige ID (oder unverändert, wenn unbekannt) */
export const movedPage = (id) => (typeof id === 'string' && Object.hasOwn(PAGE_MOVED, id) ? PAGE_MOVED[id] : id);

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
  // Tastenschilder (ab 1.6.0) allein sind keine wesentliche Änderung: die Tastenhilfe nach dem Aufwecken verschwindet mit dem
  // nächsten Bild, das ohnehin kommt – sie erzwingt kein eigenes (Schilder für Aktionen hängen am Zustand in data)
  const kf = (f) => { const { keys: _k, sleep: _s, ...r } = f ?? {}; return a.foot?.keys || b.foot?.keys ? { ...r, wifi: null } : { ...f, wifi: null }; };
  if (JSON.stringify(kf(a.foot)) !== JSON.stringify(kf(b.foot))) return true;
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

// ---------------------------------------------------------------- ab 1.4.0: Tageszeit-Profile, Schnellwahl
export const PROF_WINDOWS = Object.freeze({ morning: 'Morgens bis zur Eröffnung', trading: 'Während des Handels', evening: 'Abends', weekend: 'Wochenende und Feiertage' });
export const PROF_DEFAULT = Object.freeze({ on: false, morning: 'briefing', trading: 'markt', evening: 'abend', weekend: 'auto', from: 6, to: 22 });
/** Profil eines Spielers (fehlende Angaben = Vorgaben); Seiten als ID, 'auto' nur am Wochenende */
export function profOf(e) {
  const x = e?.prof && typeof e.prof === 'object' ? e.prof : {};
  const o = { ...PROF_DEFAULT };
  if (typeof x.on === 'boolean') o.on = x.on;
  for (const k of Object.keys(PROF_WINDOWS)) { const v = movedPage(x[k]); if (typeof v === 'string' && (PAGE_IDS.includes(v) || (k === 'weekend' && v === 'auto'))) o[k] = v; }
  if (Number.isInteger(x.from) && x.from >= 0 && x.from <= 12) o.from = x.from;
  if (Number.isInteger(x.to) && x.to >= 14 && x.to <= 24) o.to = x.to;
  return o;
}
/**
 * Zeitfenster der Tageszeit-Profile: weekend (kein Handelstag), trading (Handelsphase), morning (Handelstag vor der Eröffnung),
 * evening (Handelstag nach Börsenschluss); außerhalb from…to (nachts) null = kein Profil.
 */
export function profWindow(st, now, tz, prof = PROF_DEFAULT) {
  const p = tzParts(now, tz);
  if (p.hh < prof.from || p.hh >= prof.to) return null;
  if (!isTradingDate(p.y, p.m, p.d)) return 'weekend';
  if (TRADING.includes(st?.phase)) return 'trading';
  const pre = Number.isFinite(st?.nextPreOpen) ? tzParts(st.nextPreOpen, tz) : null;
  return pre && pre.y === p.y && pre.m === p.m && pre.d === p.d && st.nextPreOpen > now ? 'morning' : 'evening';
}
/** Seite eines Profilfensters unter den sichtbaren Seiten (null = nicht sichtbar). Wochenende „auto“: Wochenrückblick, sonst Abendhandel */
export function profPage(prof, win, pages) {
  if (!win) return null;
  let id = prof[win];
  if (win === 'trading' && !pages.includes(id)) id = ['markt', 'kurse'].find((x) => pages.includes(x)) ?? id;
  if (id === 'auto') id = pages.find((x) => /^wochen/.test(x)) ?? 'abendhandel';
  return pages.includes(id) ? id : null;
}
/** Lieblingsseite für die Schnellwahl: gewählte Seite, sonst Großanzeige (falls eingeschaltet), sonst Seite 1 */
export function favPage(fav, pages) {
  if (fav && fav !== 'auto' && pages.includes(fav)) return fav;
  return pages.includes('gross') ? 'gross' : pages[0];
}

// ---------------------------------------------------------------- ab 1.4.0: WLANs aus dem Spiel
// Schlüssel: Das Gerät hat seinen Lese-Schlüssel (entsteht beim Koppeln). Daraus leiten Gerät und Server mit HMAC-SHA-256 ab:
//   store = X25519-Privatschlüssel (nur der Server, nur während einer Anfrage des Geräts); öffentlicher Teil d.wpub
//   wire  = AES-256-GCM-Schlüssel für die Übertragung (Gerät und Server)
// Ein Passwort aus dem Spiel wird sofort für d.wpub verschlüsselt (ECIES: kurzlebiger X25519-Schlüssel, AES-256-GCM). Den
// Privatschlüssel gibt es nur, solange das Gerät mit seinem Schlüssel anfragt – der Server allein (Sicherung, Diagnose)
// kann es nicht lesen. Ohne d.wpub (Gerät hat sich seit 1.4.0 noch nicht gemeldet) ersatzweise mit EINK_WIFI_SECRET
// (Umgebung); fehlt beides, ist die Funktion aus (wifiState).
export const WIFI_TTL_MS = 24 * 3_600_000;
export const WIFI_OPS_MAX = 8;
export const WIFI_SSID_MAX = 32, WIFI_PASS_MAX = 63;
const X25519_PKCS8 = Buffer.from('302e020100300506032b656e04220420', 'hex');
const X25519_SPKI = Buffer.from('302a300506032b656e032100', 'hex');
const hmac = (key, label) => createHmac('sha256', Buffer.from(String(key), 'utf8')).update(label).digest();
const b64 = (b) => Buffer.from(b).toString('base64url');
const unb64 = (s) => Buffer.from(String(s ?? ''), 'base64url');
const x25519Priv = (raw) => createPrivateKey({ key: Buffer.concat([X25519_PKCS8, raw]), format: 'der', type: 'pkcs8' });
const x25519Pub = (raw) => createPublicKey({ key: Buffer.concat([X25519_SPKI, raw]), format: 'der', type: 'spki' });
const rawPub = (k) => (k.type === 'public' ? k : createPublicKey(k)).export({ format: 'der', type: 'spki' }).subarray(-32);
/** öffentlicher Speicher-Schlüssel eines Geräts aus seinem Lese-Schlüssel (base64url, 32 Byte) */
export const wifiPubOf = (key) => b64(rawPub(x25519Priv(hmac(key, 'wibo-wifi-store-v1'))));
/** Übertragungsschlüssel (wie die Firmware: HMAC-SHA-256(Lese-Schlüssel, „wibo-wifi-wire-v1“)) */
export const wifiWireKey = (key) => hmac(key, 'wibo-wifi-wire-v1');
const envSecret = () => { const s = String(process.env.EINK_WIFI_SECRET ?? ''); return s.length >= 16 ? s : ''; };
function gcm(key, plain, aad = '') {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  if (aad) c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(Buffer.from(plain, 'utf8')), c.final()]);
  return { iv: b64(iv), ct: b64(ct), tag: b64(c.getAuthTag()) };
}
function ungcm(key, e, aad = '') {
  const d = createDecipheriv('aes-256-gcm', key, unb64(e.iv));
  if (aad) d.setAAD(Buffer.from(aad));
  d.setAuthTag(unb64(e.tag));
  return Buffer.concat([d.update(unb64(e.ct)), d.final()]).toString('utf8');
}
/** Passwort für die Ablage verschlüsseln (Gerät bekannt: für d.wpub; sonst mit dem Server-Geheimnis); aad bindet an Gerät und Auftrag */
function sealPass(d, pass, aad) {
  if (d.wpub) {
    const eph = generateKeyPairSync('x25519');
    const epk = rawPub(eph.publicKey);
    const shared = diffieHellman({ privateKey: eph.privateKey, publicKey: x25519Pub(unb64(d.wpub)) });
    const k = createHash('sha256').update(Buffer.concat([shared, epk, Buffer.from('wibo-wifi-seal-v1')])).digest();
    return { v: 'd', epk: b64(epk), ...gcm(k, pass, aad) };
  }
  const sec = envSecret();
  if (!sec) throw new Error('WLANs aus dem Spiel sind auf diesem Server nicht eingerichtet');
  return { v: 's', ...gcm(hmac(sec, `wibo-wifi-env-v1|${d.id}`), pass, aad) };
}
/** Passwort entschlüsseln – nur mit dem Lese-Schlüssel des Geräts (Abholung) bzw. dem Server-Geheimnis */
function openPass(d, enc, key, aad) {
  if (enc?.v === 'd') {
    const priv = x25519Priv(hmac(key, 'wibo-wifi-store-v1'));
    const epk = unb64(enc.epk);
    const shared = diffieHellman({ privateKey: priv, publicKey: x25519Pub(epk) });
    const k = createHash('sha256').update(Buffer.concat([shared, epk, Buffer.from('wibo-wifi-seal-v1')])).digest();
    return ungcm(k, enc, aad);
  }
  if (enc?.v === 's' && envSecret()) return ungcm(hmac(envSecret(), `wibo-wifi-env-v1|${d.id}`), enc, aad);
  throw new Error('nicht entschlüsselbar');
}
/** X-Nets (Gerät): gespeicherte SSIDs in Reihenfolge, je Eintrag prozent-kodiert, durch Komma getrennt */
export function parseNets(h) {
  const out = [];
  for (const part of String(h ?? '').slice(0, 600).split(',')) {
    if (!part || out.length >= 5) continue;
    let s;
    try { s = decodeURIComponent(part); } catch { continue; }
    s = s.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, WIFI_SSID_MAX);
    if (s) out.push(s);
  }
  return out;
}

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
    /** ab 1.6.0: zuletzt gesendete Ebene je Gerät und Seite (Differenzbilder, codec.js) */
    this.bases = new BaseStore();
    this.stats = { noteFrames: 0, pairStarts: 0, paired: 0, pairFails: 0, frames: 0, notModified: 0, softNotModified: 0, nightFrames: 0, prefetches: 0, prerenders: 0, errors: 0, renders: 0, renderMs: 0, setupScreens: 0, ota: 0, reports: 0, notesDone: 0, keyCals: 0,
      // ab 1.3.2: Sammelabrufe und ihre Seiten (davon unverändert), wiederverwendete kodierte Bilder, Abrufe mit Netzteil-Takt
      batches: 0, batchParts: 0, batchUnchanged: 0, encodeHits: 0, chargeFrames: 0, rleFrames: 0, deltaFrames: 0, rawBytes: 0, wireBytes: 0, stretched: 0,
      // ab 1.4.0: Unterseiten, Sprünge (Ereignis, Tageszeit-Profil), zurückgehaltene Updates, WLAN-Aufträge
      subFrames: 0, eventJumps: 0, profileJumps: 0, otaHeld: 0, wifiOps: 0, wifiFetched: 0, wifiOk: 0, wifiFailed: 0, wifiExpired: 0,
      // ab 1.5.0: Aktionen per Taste (gespeichert, abgelehnt)
      acts: 0, actsRejected: 0,
      // ab 1.7.0: Abrufe mit Bild (angezeigte und übrige Seiten in einer Antwort)
      bundles: 0 };
    /** Renderzeit je Seite seit dem Start: id → {n, ms, max} (Admin-Kennzahlen) */
    this.pageRender = new Map();
    /** Spieler, deren Seiten gerade im Hintergrund vorausgerendert werden */
    this.pre = new Set();
    /** zuletzt gemeldeter Weckgrund je Gerät (X-Wake, nur im Speicher) – für „wach“/„schläft“ im Spiel */
    this.wakeOf = new Map();
    /** ab 1.5.0: ausgegebene Aktions-nonces je Gerät (`gerät|nonce` → {id, ref, until, at}), Aktionen je Gerät (Rate-Limit),
     * Bestätigung im Band je Spieler ({page, text, ok, at, until}) – alles nur im Speicher */
    this.actIssued = new Map();
    this.actHits = new Map();
    this.acks = new Map();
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
    // neuer Lese-Schlüssel: Speicher-Schlüssel für WLAN-Passwörter neu (alte Aufträge sind damit nicht mehr lesbar)
    d.wpub = wifiPubOf(key);
    this.#wifiDrop(d, 'neu gekoppelt');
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
    // ab 1.4.0: öffentlicher Speicher-Schlüssel für WLAN-Passwörter (aus dem Lese-Schlüssel, einmalig; der Schlüssel selbst
    // wird nie gespeichert)
    if (!d.wpub) { try { d.wpub = wifiPubOf(key); this.dirty.add(d.id); } catch { /* ohne: Ersatz über EINK_WIFI_SECRET */ } }
    return { device: d, player: p };
  }

  /**
   * Meldung des Geräts (Akku in %, WLAN-Stärke in dBm, Firmwareversion) – bei jedem Abruf. Ab Firmware 1.3.0 dazu Kennwerte
   * (X-Diag), Tastendrücke mit Spannungen (X-Keys) und ein Rückfall nach misslungenem Update (X-Rollback).
   */
  report(d, { battery, rssi, fw, diag, keys, rollback, acts, wake, nets, spi } = {}) {
    const b = Number(battery), r = Number(rssi);
    if (battery !== undefined && battery !== '' && Number.isFinite(b)) {
      d.battery = Math.max(0, Math.min(100, Math.round(b)));
    }
    if (rssi !== undefined && rssi !== '' && Number.isFinite(r)) d.rssi = Math.max(-120, Math.min(0, Math.round(r)));
    if (fw) d.fw = cleanText(fw, 16).replace(/[^0-9A-Za-z.+-]/g, '') || d.fw;
    const prevSeen = d.lastSeen;
    d.lastSeen = this.now();
    let kv = null;
    if (diag) {
      kv = parseDiag(diag);
      if (Object.keys(kv).length) {
        // ab 1.4.0: Testmuster der Teilaktualisierung gezeichnet → Bitte erledigt, Ergebnis merken
        if (kv.pt === 1 && Number.isFinite(d.ptReq)) { d.ptReq = null; d.ptRes = { at: d.lastSeen, pd: kv.pd ?? null, fd: kv.fd ?? null }; this.#event(d, 'testmuster', { pd: kv.pd ?? null, fd: kv.fd ?? null }); }
        d.kv = { ...kv, at: d.lastSeen };
      }
    }
    // Akku-Verlauf für Prognose und Kurve im Spiel (akku.js): höchstens ein Punkt je Stunde, 30 Tage, Ladekennung aus X-Diag
    if (battery !== undefined && battery !== '' && Number.isFinite(b)) recordBattery(d, d.battery, this.now(), this.charging(d));
    // ab 1.4.0: gespeicherte WLANs des Geräts (nur die SSIDs, nur für den Besitzer sichtbar, nie in Diagnose/Export)
    if (nets !== undefined && nets !== null) d.nets = parseNets(nets);
    // ab 1.7.0: SPI-Takt des Displays (X-Spi) – Rückfall auf 10 MHz einmal als Ereignis
    const sp = spi ? parseSpi(spi) : null;
    if (sp) {
      if ((sp.why === 'k' || sp.why === 'b') && d.spi?.why !== sp.why) this.#event(d, 'spi', { mhz: sp.mhz, why: sp.why });
      d.spi = { ...sp, at: d.lastSeen };
    }
    this.#wifiExpire(d);
    const fresh = keys ? this.#keys(d, parseKeys(keys)) : [];
    if (acts) this.#acts(d, parseActs(acts), fresh);
    if (wake === 'timer' || wake === 'button') this.wakeOf.set(d.id, wake);   // nur im Speicher: Zustand „wach“ im Spiel
    // Weckgrund je Wachphase zählen (nur Abrufe mit Kennwerten: das ist die angezeigte Seite, nicht der Sammelabruf)
    if (kv && Object.keys(kv).length && (wake === 'timer' || wake === 'button')) this.#wakeNote(d, kv, wake, prevSeen);
    if (kv?.of) this.#otaFail(d, kv);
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

  /**
   * Weckgrund einer Wachphase merken (d.wk): Stundenfächer über 7 Tage, letzter Weckgrund, letzter Zeitgeber am Akku und die
   * laufende Strecke am Akku ohne Zeitgeber (nt: seit, Anzahl, ausgefallene planmäßige Abrufe). Mehrere Abrufe einer Wachphase
   * zählen einmal (ab 1.4.4 an der Wachphasen-Nummer wn, sonst an WAKE_GAP_MS Abstand).
   */
  #wakeNote(d, kv, wake, prevSeen) {
    const t = this.now();
    const w = d.wk && typeof d.wk === 'object' ? d.wk : (d.wk = { h: [], last: null, nt: null, warnAt: null, timerBat: null });
    if (!Array.isArray(w.h)) w.h = [];
    const cls = wakeClass(wake, kv.rr);
    const ch = kv.ch === 1 || kv.us === 1 ? 1 : 0;
    const last = w.last;
    const gap = !Number.isFinite(prevSeen) || t - prevSeen > WAKE_GAP_MS;
    const isNew = !last || cls !== last.w || (Number.isFinite(kv.wn) && Number.isFinite(last.wn) ? kv.wn !== last.wn || (kv.wn <= 1 && gap) : gap);
    if (!isNew) { last.ch = ch; return; }
    // planmäßiger Abruf ausgefallen: das Gerät kommt nicht von selbst, sondern erst nach dem angekündigten Termin per Knopf o. Ä.
    const missed = cls !== 't' && Number.isFinite(d.nextAt) && t > d.nextAt + POWER_GRACE_MS;
    const hr = Math.floor(t / WAKE_HOUR) * WAKE_HOUR;
    let b = w.h.at(-1);
    if (!b || b[0] !== hr) { b = [hr, 0, 0, 0, 0, 0, 0]; w.h.push(b); }
    b[WB[cls]]++;
    if (ch) b[WB.ac]++;
    else if (cls === 't') b[WB.tb]++;
    while (w.h.length && (w.h.length > WAKE_KEEP_H || w.h[0][0] < t - WAKE_KEEP_H * WAKE_HOUR)) w.h.shift();
    w.last = { t, w: cls, rr: Number.isFinite(kv.rr) ? kv.rr : null, ch, wn: Number.isFinite(kv.wn) ? kv.wn : null, missed };
    if (!ch && cls === 't') { w.timerBat = t; w.nt = null; }
    else if (!ch) {
      w.nt ??= { from: t, n: 0, miss: 0 };
      w.nt.n++; w.nt.to = t;
      if (missed) w.nt.miss++;
    }
    // Warnung einmal je Strecke als Benachrichtigung, höchstens einmal am Tag
    if (this.wakeWarn(d) && !w.nt.warned && (!Number.isFinite(w.warnAt) || t - w.warnAt >= DAY)) {
      w.nt.warned = true;
      w.warnAt = t;
      this.#event(d, 'weckt-nicht', { n: w.nt.n, miss: w.nt.miss });
      this.#notify(d, 'einkfw', `Infomonitor „${d.name}“ wacht nicht von selbst auf`,
        `Am Akku meldet sich das Gerät seit Stunden nur nach einem Druck auf den Knopf (${w.nt.miss}× fiel ein planmäßiger Abruf aus) – das Bild veraltet dazwischen. Am Netzteil läuft es normal. Details unter Einstellungen › Infomonitor › Übersicht.`);
    }
  }
  /** wacht das Gerät am Akku nicht von selbst auf? Mindestens WAKE_WARN_MS nur per Knopf/Kaltstart, mindestens zwei solche
   *  Wachphasen und mindestens ein ausgefallener planmäßiger Abruf, kein Zeitgeber am Akku seitdem */
  wakeWarn(d) {
    const nt = d.wk?.nt;
    return !!nt && nt.n >= 2 && nt.miss >= 1 && nt.to - nt.from >= WAKE_WARN_MS;
  }
  /** Weckgrund-Statistik für Spieler und Spielleitung (null = noch nichts gemeldet) */
  wakeView(d) {
    const w = d.wk;
    if (!w?.last) return null;
    const t = this.now();
    const sum = (ms) => {
      const o = { t: 0, b: 0, k: 0, r: 0, ac: 0, tb: 0 };
      for (const b of w.h ?? []) if (b[0] + WAKE_HOUR > t - ms) for (const [k, i] of Object.entries(WB)) o[k] += b[i] ?? 0;
      return o;
    };
    const warn = this.wakeWarn(d);
    const hm = (ms) => { const p = tzParts(ms, this.g.cfg.timezone); return `${String(p.hh).padStart(2, '0')}:${String(p.mm).padStart(2, '0')}`; };
    let updHint = null;
    const target = this.fw?.info()?.version ?? null;
    if (warn && target && d.fw && cmpVersion(target, d.fw) > 0 && !(d.ota?.blocked && d.ota.v === target) && !this.charging(d)) {
      if (cmpVersion(d.fw, '1.4.3') < 0) updHint = `Update ${target} wartet – Gerät ans Netzteil anschließen (Firmware ${d.fw} installiert nur nach planmäßigem Aufwachen)`;
      else if (optOf(d).upd !== 'sofort') updHint = `Update ${target} wartet – Einstellung „Sofort“ wählen oder ans Netzteil`;
    }
    return {
      h24: sum(DAY), d7: sum(7 * DAY),
      last: { t: w.last.t, w: w.last.w, text: WAKE_CLASSES[w.last.w] ?? w.last.w, rr: w.last.rr, rrText: Number.isFinite(w.last.rr) ? RESET_REASONS[w.last.rr] ?? `Code ${w.last.rr}` : null, ch: !!w.last.ch, missed: !!w.last.missed },
      timerBat: w.timerBat ?? null, charging: this.charging(d),
      warn: warn ? { since: w.nt.from, n: w.nt.n, miss: w.nt.miss, text: `Wacht am Akku nicht von selbst auf – seit ${hm(w.nt.from)} Uhr (${Math.round((w.nt.to - w.nt.from) / 3_600_000)} h) meldete es sich ${w.nt.n}× nur per Knopf oder Kaltstart, ${w.nt.miss}× fiel ein planmäßiger Abruf aus. Dazwischen bleibt das Bild stehen; am Netzteil läuft es normal.` } : null,
      updHint,
    };
  }
  /** Grund eines misslungenen Updates (X-Diag of/oh/oe/ov, ab 1.4.4) → d.otaErr und Ereignis (je Wachphase einmal) */
  #otaFail(d, kv) {
    const key = `${kv.of}|${kv.ov ?? ''}|${kv.wn ?? ''}`;
    if (d.otaErr?.key === key) return;
    const v = unpackVersion(kv.ov), why = otaFailText(kv.of, kv.oh, kv.oe);
    d.otaErr = { key, at: this.now(), v, of: kv.of, oh: kv.oh ?? null, oe: kv.oe ?? null, why };
    this.#event(d, kv.of === 8 ? 'update-verschoben' : 'update-fehler', { v, why });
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
  #target(d, { wake = null, now = this.now() } = {}) {
    const v = this.fw?.info()?.version ?? null;
    if (v && d.ota?.blocked && d.ota.v === v) return null;
    if (!v || wake === null || !d.fw || cmpVersion(v, d.fw) <= 0) return v;
    // ab 1.4.0: nur im Update-Fenster und nie während der Bedienung (planmäßiger Abruf, 5 Minuten ohne Tastendruck)
    if (!this.updAllowed(d, { wake, now })) { this.stats.otaHeld++; return null; }
    return v;
  }
  /** Update-Fenster eines Geräts jetzt offen? {open, text} – „sofort“, „nachts“ (Nachtruhe, ohne sie 1–5 Uhr), „nur am Netzteil“ */
  updWindow(d, now = this.now()) {
    const o = optOf(d);
    const v = this.fw?.info()?.version ?? null;
    if (v && d.otaForce === v) return { open: true, text: 'von der Spielleitung freigegeben' };
    if (o.upd === 'sofort') return { open: true, text: 'sofort' };
    if (o.upd === 'netzteil') return { open: this.charging(d), text: 'am Netzteil' };
    const p = this.g.players.get(d.player);
    const night = p ? this.prefs(p).night : null;
    const tz = this.g.cfg.timezone;
    return { open: nightWindow(night || UPD_NIGHT_FALLBACK, now, tz).on, text: night ? 'nachts (Nachtruhe)' : `nachts (${UPD_NIGHT_FALLBACK.from}–${UPD_NIGHT_FALLBACK.to} Uhr)` };
  }
  /** darf das Gerät bei diesem Abruf ein Update bekommen? Nur planmäßig (Wecker; ältere Firmware ohne X-Wake zählt so) und ab
   *  1.4.0 nur nach IDLE_UPDATE_S ohne Tastendruck (X-Diag ui) – dazu das Update-Fenster */
  updAllowed(d, { wake = '', now = this.now() } = {}) {
    // „Sofort“ heißt sofort: beim nächsten Abruf, auch direkt nach einem Tastendruck (der Spieler hat es so gewählt)
    if (optOf(d).upd === 'sofort') return true;
    if (wake === 'button') return false;
    if (fw14(d)) {
      const ui = Number.isFinite(d.kv?.ui) && now - (d.kv.at ?? 0) < 120_000 ? d.kv.ui : -1;
      if (ui < IDLE_UPDATE_S) return false;
    }
    if (this.updWindow(d, now).open) return true;
    // Rückfall für „nachts“: Wacht das Gerät nachts nie auf (keine Nachtruhe, „Akku schonen“), käme sonst nie ein Update –
    // nach UPD_WAIT_MAX_MS Wartezeit gilt das Fenster als offen (weiterhin nur planmäßig und ohne Bedienung)
    const v = this.fw?.info()?.version ?? null;
    if (optOf(d).upd === 'netzteil') return false;   // ausdrücklich nur am Netzteil: kein Rückfall
    if (!v || !d.fw || cmpVersion(d.fw, v) >= 0) { if (d.updWait) { delete d.updWait; this.dirty.add(d.id); } return false; }
    if (d.updWait?.v !== v) { d.updWait = { v, since: now }; this.dirty.add(d.id); return false; }
    return now - d.updWait.since >= UPD_WAIT_MAX_MS;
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
    } else if (o.pos !== undefined) {
      // ab 1.6.0: Lage je Taste von Hand (ältere Einmessungen); ändert nur die Schilder, nicht die Tastentabelle am Gerät
      if (!cur?.keys?.length) throw new Error('Noch keine eingemessenen Tasten');
      if (!Array.isArray(o.pos) || o.pos.length !== cur.keys.length) throw new Error(`Lage für ${cur.keys.length} Tasten erwartet`);
      const pos = o.pos.map((x) => (x === null || x === '' ? null : String(x)));
      if (pos.some((x) => x !== null && !KEY_POS_ORDER.includes(x))) throw new Error('Unbekannte Lage');
      if (new Set(pos.filter(Boolean)).size !== pos.filter(Boolean).length) throw new Error('Zwei Tasten mit derselben Lage');
      d.keyTab = { ...cur, keys: cur.keys.map((k, i) => { const { pos: _p, ...rest } = k; return pos[i] ? { ...rest, pos: pos[i] } : rest; }) };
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
      tab: t ? { rev: t.rev, at: t.at, src: t.src ?? null, keys: (t.keys ?? []).map((k) => ({ l: k.l, mv: k.mv, raw: k.raw ?? -1, act: k.act, pos: k.pos ?? null })), free: t.free ?? [0, 0] } : null,
      // Stand am Gerät (X-Diag): gleich = übernommen
      deviceRev: Number.isFinite(d.kv?.kr) ? d.kv.kr : null, devicePending: d.kv?.kp === 1,
      acts: KEY_ACTS,
      // ab 1.6.0: Lagen am Gehäuse (Reihenfolge der Einmessung) für die Auswahl „Lage“ und die Tastenschilder
      positions: KEY_POS_ORDER.map((id) => ({ id, label: KEY_POS[id].label })),
    };
  }

  /** Geräte-Einstellungen ändern (fehlende Angaben bleiben) – wirken beim nächsten Abruf (X-Config) */
  setOpt(p, id, o) {
    const d = this.#own(p, id);
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('Einstellungen fehlen');
    const cur = optOf(d);
    for (const k of ['partial', 'slide', 'gray']) if (o[k] !== undefined) cur[k] = !!o[k];
    // ab 1.6.0: selbst geschaltet bleibt geschaltet; sonst gilt weiter die Vorgabe (optOf)
    if (o.partial !== undefined || d.opt?.partialSet) cur.partialSet = true;
    else cur.partial = d.opt?.partial ?? OPT_DEFAULT.partial;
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
    if (o.fullMin !== undefined) {
      const n = Number(o.fullMin);
      if (!FULL_MIN_STEPS.includes(n)) throw new Error('Unbekannter Abstand für das volle Bild');
      cur.fullMin = n;
    }
    if (o.upd !== undefined) {
      if (!Object.hasOwn(UPD_MODES, o.upd)) throw new Error('Unbekanntes Update-Fenster');
      cur.upd = o.upd;
    }
    if (o.labels !== undefined) {
      if (!Object.hasOwn(LABEL_MODES, o.labels)) throw new Error('Unbekannte Einstellung für die Tastenschilder');
      cur.labels = o.labels;
    }
    // ab 1.7.0: schnelles Blättern und SPI-Takt (auch vor dem Update speicherbar; wirkt, sobald das Gerät 1.7.0 hat)
    for (const k of ['fast', 'fastSwap']) if (o[k] !== undefined) cur[k] = !!o[k];
    if (o.fastEvery !== undefined) {
      const n = Number(o.fastEvery);
      if (!FAST_STEPS.includes(n)) throw new Error('Unbekannter Abstand für das volle Bild beim schnellen Blättern');
      cur.fastEvery = n;
    }
    if (o.spi !== undefined) {
      if (!Object.hasOwn(SPI_MODES, o.spi)) throw new Error('Unbekannter SPI-Takt');
      cur.spi = o.spi;
    }
    d.opt = cur;
    this.#save(d);
    return this.view(d);
  }
  /** Testmuster der Teilaktualisierung anstoßen (ab 1.4.0): beim nächsten Abruf X-Config pt=1, das Gerät zeichnet ein volles
   *  Bild und danach Teilbilder und meldet die Zeiten (X-Diag pd/fd, pt=1) */
  partialTest(p, id) {
    const d = this.#own(p, id);
    if (!fw14(d)) throw new Error(`Das Testmuster braucht Firmware ${FW_14} oder neuer`);
    d.ptReq = this.now();
    this.#save(d);
    return this.view(d);
  }
  /** Spielleitung: Update auf die Version des Servers erzwingen (ohne Update-Fenster; nie während der Bedienung) */
  forceOta(id, on = true) {
    const d = this.byId.get(String(id ?? ''));
    if (!d || d.revoked) throw new Error('Gerät nicht gefunden');
    const v = this.fw?.info()?.version ?? null;
    if (on && !v) throw new Error('Keine Firmware auf dem Server');
    d.otaForce = on ? v : null;
    if (on && d.ota?.blocked && d.ota.v === v) d.ota = null;
    this.#event(d, on ? 'update-erzwungen' : 'update-normal', on ? { v } : {});
    this.#save(d);
    return this.view(d);
  }
  // ---------------------------------------------------------------- WLANs aus dem Spiel (ab 1.4.0)
  /** Steht die Funktion für dieses Gerät bereit? {ok, why} – why erklärt, warum nicht */
  wifiState(d) {
    if (!fw14(d)) return { ok: false, why: `Braucht Firmware ${FW_14} oder neuer auf dem Gerät. Bis dahin: am Gerät „Zurück“ halten, Einschaltknopf kurz drücken, „Zurück“ noch 3 s halten.` };
    if (!d.wpub && !envSecret()) return { ok: false, why: 'Das Gerät hat noch keinen Schlüssel für WLAN-Passwörter (meldet es sich einmal mit Firmware 1.4.0, entsteht er), und auf diesem Server ist kein Ersatz-Geheimnis (EINK_WIFI_SECRET) eingerichtet.' };
    return { ok: true, why: null, how: d.wpub ? 'geraet' : 'server' };
  }
  #wifiOps(d) {
    if (!d.wifi || !Array.isArray(d.wifi.ops)) d.wifi = { ops: [] };
    return d.wifi.ops;
  }
  /** abgelaufene Passwörter löschen (höchstens WIFI_TTL_MS auf dem Server), erledigte Aufträge nach 7 Tagen vergessen */
  #wifiExpire(d) {
    const ops = d.wifi?.ops;
    if (!Array.isArray(ops) || !ops.length) return;
    const t = this.now();
    let ch = false;
    for (const o of ops) {
      if (o.state === 'wartet' && t > o.exp) { delete o.enc; o.state = 'abgelaufen'; o.why = 'Gerät hat den Auftrag nicht binnen 24 Stunden abgeholt'; this.stats.wifiExpired++; ch = true; }
      else if (o.enc && (o.state !== 'wartet' || t > o.exp)) { delete o.enc; ch = true; }
    }
    const keep = ops.filter((o) => o.state === 'wartet' || o.state === 'abgeholt' || t - o.at < 7 * DAY);
    if (keep.length !== ops.length) { d.wifi.ops = keep; ch = true; }
    if (ch) this.dirty.add(d.id);
  }
  /** alle offenen Passwörter verwerfen (neu gekoppelt: mit dem alten Schlüssel verschlüsselt) */
  #wifiDrop(d, why) {
    for (const o of d.wifi?.ops ?? []) if (o.enc || o.state === 'wartet') { delete o.enc; o.state = 'verworfen'; o.why = why; }
  }
  /** offene Aufträge für das Gerät (Kopfzeile X-Wifi) */
  wifiPending(d) {
    this.#wifiExpire(d);
    return (d.wifi?.ops ?? []).filter((o) => o.state === 'wartet').length;
  }
  /** Ansicht für den Besitzer (nie für Spielleitung, Diagnose oder Export): Zustand, SSIDs am Gerät, Aufträge ohne Passwort */
  wifiView(d) {
    this.#wifiExpire(d);
    const st = this.wifiState(d);
    return {
      ok: st.ok, why: st.why, how: st.how ?? null, nets: Array.isArray(d.nets) ? d.nets : null, max: 5, ttlHours: WIFI_TTL_MS / 3_600_000,
      ops: (d.wifi?.ops ?? []).map((o) => ({ id: o.id, op: o.op, ssid: o.ssid, prio: o.prio ?? 0, at: o.at, exp: o.exp, state: o.state, why: o.why ?? null })).reverse(),
    };
  }
  /**
   * WLAN-Auftrag aus dem Spiel: {op: 'add', ssid, pass, prio} | {op: 'del', ssid} | {op: 'prio', ssid, prio} | {op: 'cancel', id}.
   * Das Passwort wird sofort verschlüsselt (sealPass) und nie zurückgegeben, geloggt oder exportiert.
   */
  setWifi(p, id, o) {
    const d = this.#own(p, id);
    const st = this.wifiState(d);
    if (!st.ok) throw new Error(st.why);
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('WLAN-Angaben fehlen');
    const ops = this.#wifiOps(d);
    this.#wifiExpire(d);
    const t = this.now();
    if (o.op === 'cancel') {
      const x = ops.find((y) => y.id === o.id && y.state === 'wartet');
      if (!x) throw new Error('Auftrag nicht gefunden oder schon beim Gerät');
      delete x.enc; x.state = 'zurückgenommen'; x.why = null;
      this.#save(d);
      return this.wifiView(d);
    }
    if (!['add', 'del', 'prio'].includes(o.op)) throw new Error('Unbekannte WLAN-Aktion');
    const ssid = typeof o.ssid === 'string' ? o.ssid : '';
    // eslint-disable-next-line no-control-regex
    if (!ssid || [...ssid].length > WIFI_SSID_MAX || Buffer.byteLength(ssid) > WIFI_SSID_MAX || /[\u0000-\u001f\u007f]/.test(ssid)) throw new Error(`WLAN-Name: 1–${WIFI_SSID_MAX} Byte, ohne Steuerzeichen`);
    let prio = 0;
    if (o.prio !== undefined && o.prio !== null && o.prio !== '') {
      prio = Number(o.prio);
      if (!Number.isInteger(prio) || prio < 1 || prio > 5) throw new Error('Priorität 1 (zuerst) bis 5');
    }
    if (o.op === 'prio' && !prio) throw new Error('Priorität 1 (zuerst) bis 5');
    let pass = '';
    if (o.op === 'add') {
      pass = typeof o.pass === 'string' ? o.pass : '';
      // eslint-disable-next-line no-control-regex
      if (pass && (pass.length < 8 || pass.length > WIFI_PASS_MAX || /[^ -~]/.test(pass))) throw new Error(`Passwort: 8–${WIFI_PASS_MAX} Zeichen (ohne Umlaute), leer für ein offenes WLAN`);
      const known = (d.nets ?? []).includes(ssid);
      if (!known && (d.nets ?? []).length >= 5 && !ops.some((y) => y.state === 'wartet' && y.op === 'del')) throw new Error('Am Gerät sind schon 5 WLANs gespeichert – bitte erst eins entfernen');
    }
    // ein noch wartender Auftrag für dasselbe WLAN wird ersetzt
    for (const y of ops) if (y.state === 'wartet' && y.ssid === ssid) { delete y.enc; y.state = 'ersetzt'; y.why = null; }
    if (ops.filter((y) => y.state === 'wartet').length >= WIFI_OPS_MAX) throw new Error('Zu viele offene WLAN-Aufträge – bitte warten, bis das Gerät sie abgeholt hat');
    const x = { id: randomBytes(6).toString('hex'), op: o.op, ssid, prio, at: t, exp: t + WIFI_TTL_MS, state: 'wartet' };
    if (o.op === 'add') x.enc = sealPass(d, pass, `${d.id}|${x.id}|${ssid}`);
    ops.push(x);
    if (ops.length > 20) ops.splice(0, ops.length - 20);
    this.stats.wifiOps++;
    this.#save(d);
    return this.wifiView(d);
  }
  /**
   * Abholung durch das Gerät (GET /api/device/wifi, nur über HTTPS): Passwörter mit dem Schlüssel des Geräts entschlüsselt
   * und für die Übertragung mit seinem Übertragungsschlüssel neu verschlüsselt (AES-256-GCM, Zusatzdaten = Auftrags-ID).
   * key = Lese-Schlüssel der Anfrage (nie gespeichert).
   */
  wifiFetch(d, key) {
    this.#wifiExpire(d);
    const wk = wifiWireKey(key);
    const out = [];
    for (const o of d.wifi?.ops ?? []) {
      if (o.state !== 'wartet') continue;
      const x = { id: o.id, op: o.op, ssid: o.ssid, prio: o.prio ?? 0 };
      if (o.op === 'add') {
        let pass;
        try { pass = openPass(d, o.enc, key, `${d.id}|${o.id}|${o.ssid}`); } catch { delete o.enc; o.state = 'fehler'; o.why = 'Passwort nicht lesbar (Gerät neu gekoppelt?) – bitte neu eingeben'; this.dirty.add(d.id); continue; }
        Object.assign(x, gcm(wk, pass, o.id));
      }
      out.push(x);
    }
    if (out.length) this.stats.wifiFetched += out.length;
    return { ops: out };
  }
  /**
   * Bestätigung des Geräts (POST /api/device/wifi/ack): {got: [id…]} = empfangen (Passwort auf dem Server sofort gelöscht),
   * {res: [{id, ok, why}]} = beim nächsten Aufwachen geprüft (ok: verbunden und übernommen; sonst behält das Gerät die alten
   * WLANs und nennt den Grund).
   */
  wifiAck(d, body = {}) {
    const ops = d.wifi?.ops ?? [];
    const b = body && typeof body === 'object' ? body : {};
    let n = 0;
    for (const id of Array.isArray(b.got) ? b.got.slice(0, 20) : []) {
      const o = ops.find((y) => y.id === String(id));
      if (!o) continue;
      delete o.enc;
      if (o.state === 'wartet') { o.state = o.op === 'add' ? 'abgeholt' : 'übernommen'; n++; }
    }
    for (const r of Array.isArray(b.res) ? b.res.slice(0, 20) : []) {
      const o = ops.find((y) => y.id === String(r?.id ?? ''));
      // Entfernen/Priorität: Empfang und Ergebnis kommen in derselben Rückmeldung (got setzt schon „übernommen“)
      if (!o || !(['abgeholt', 'wartet'].includes(o.state) || (o.op !== 'add' && o.state === 'übernommen'))) continue;
      delete o.enc;
      o.state = r.ok ? 'übernommen' : 'fehler';
      o.why = r.ok ? null : cleanText(String(r.why ?? 'Verbindung fehlgeschlagen'), 80);
      n++;
      if (r.ok) { if (o.op === 'add') this.stats.wifiOk++; }
      else if (o.op === 'add') {
        this.stats.wifiFailed++;
        this.#event(d, 'wlan-fehler', {});
        this.#notify(d, 'einkfw', `Infomonitor „${d.name}“: neues WLAN nicht übernommen`,
          `Das Gerät konnte sich mit dem WLAN aus dem Spiel nicht verbinden (${o.why}) und behält seine bisherigen WLANs. Details unter Einstellungen › Infomonitor › Gerät.`);
      }
    }
    if (n) this.#save(d);
    return { ok: true, n };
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
    let pages = Array.isArray(e.pages) ? e.pages.map(movedPage).filter((x) => PAGE_IDS.includes(x)) : DEFAULT_PAGES;
    // Seiten, die nach dem Speichern der Auswahl neu dazukamen (e.known = damals bekannte Seiten), eingeschaltet hinten an
    if (Array.isArray(e.pages)) { const known = Array.isArray(e.known) ? e.known : FIRST_PAGES; pages = [...pages, ...DEFAULT_PAGES.filter((x) => !known.includes(x))]; }
    // Bedienung kam auf zwei Seiten: wer „bedienung“ vor der Teilung gewählt hatte, bekommt „gesten“ direkt dahinter
    if (Array.isArray(e.pages) && pages.includes('bedienung') && !pages.includes('gesten') && !(Array.isArray(e.known) && e.known.includes('gesten'))) pages.splice(pages.indexOf('bedienung') + 1, 0, 'gesten');
    const night = nightOf(e);
    return {
      pages: pages.length ? [...new Set(pages)] : ['markt'], mode: Object.hasOwn(REFRESH_MODES, e.mode) ? e.mode : 'boerse', home: Object.hasOwn(HOME_MODES, e.home) ? e.home : 'm10',
      night, nightKey: nightKey(night),
      // ab 1.4.0: Unterseiten je Seite, Lieblingsseite (Schnellwahl), Tageszeit-Profile, Ereignis-Sprung
      subs: subsOn(p), fav: PAGE_IDS.includes(movedPage(e.fav)) ? movedPage(e.fav) : 'auto', prof: profOf(e), ev: e.ev !== false,
      // eilige Meldungen einmal als eigene Seite (Seite „Benachrichtigungen“ statt der nächsten Seite, auch wenn ausgeschaltet)
      noteAuto: e.noteAuto !== false,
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
  setPrefs(p, { pages, mode, home, night, subs, fav, prof, ev, noteAuto } = {}) {
    const cur = this.prefs(p);
    if (subs !== undefined) {
      if (!subs || typeof subs !== 'object' || Array.isArray(subs)) throw new Error('Unterseiten: je Seite an oder aus');
      const next = { ...(p.eink?.subs ?? {}) };
      for (const [k, v] of Object.entries(subs)) { if (!Object.hasOwn(SUB_PAGES, k) || typeof v !== 'boolean') throw new Error('Unterseiten: unbekannte Seite'); next[k] = v; }
      p.eink = { ...(p.eink ?? {}), subs: next };
    }
    if (fav !== undefined) {
      fav = movedPage(fav);
      if (fav !== 'auto' && !PAGE_IDS.includes(fav)) throw new Error('Unbekannte Lieblingsseite');
      p.eink = { ...(p.eink ?? {}), fav };
    }
    if (prof !== undefined) {
      if (!prof || typeof prof !== 'object' || Array.isArray(prof)) throw new Error('Tageszeit-Profile fehlen');
      const next = { ...profOf(p.eink) };
      if (prof.on !== undefined) { if (typeof prof.on !== 'boolean') throw new Error('Tageszeit-Profile: an oder aus'); next.on = prof.on; }
      for (const k of Object.keys(PROF_WINDOWS)) {
        if (prof[k] === undefined) continue;
        prof[k] = movedPage(prof[k]);
        if (!PAGE_IDS.includes(prof[k]) && !(k === 'weekend' && prof[k] === 'auto')) throw new Error('Tageszeit-Profile: unbekannte Seite');
        next[k] = prof[k];
      }
      if (prof.from !== undefined) { const n = Number(prof.from); if (!Number.isInteger(n) || n < 0 || n > 12) throw new Error('Tageszeit-Profile: Beginn 0–12 Uhr'); next.from = n; }
      if (prof.to !== undefined) { const n = Number(prof.to); if (!Number.isInteger(n) || n < 14 || n > 24) throw new Error('Tageszeit-Profile: Ende 14–24 Uhr'); next.to = n; }
      p.eink = { ...(p.eink ?? {}), prof: next };
    }
    if (ev !== undefined) {
      if (typeof ev !== 'boolean') throw new Error('Ereignis-Sprung: an oder aus');
      p.eink = { ...(p.eink ?? {}), ev };
    }
    if (noteAuto !== undefined) {
      if (typeof noteAuto !== 'boolean') throw new Error('Eilige Meldungen als eigene Seite: an oder aus');
      p.eink = { ...(p.eink ?? {}), noteAuto };
    }
    const list = Array.isArray(pages) ? [...new Set(pages.map((x) => movedPage(String(x))))].filter((x) => PAGE_IDS.includes(x)) : cur.pages;
    if (!list.length) throw new Error('Mindestens eine Seite muss eingeschaltet bleiben');
    // Grenze gilt fürs Einschalten: ältere, längere Auswahlen lassen sich weiter ordnen und verkleinern
    if (list.length > MAX_ON_PAGES && list.length > cur.pages.length) throw new Error(`Höchstens ${MAX_ON_PAGES} Seiten gleichzeitig – erst eine andere Seite ausschalten`);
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
  #image(p, id, { index, count, battery, wifi = null, update = null, rest = null, pre = false, stamp = null, sleep = false, sub = 0, overview = null, act = false, gray = false, keys = null, slide = false }) {
    // ab 1.5.0: Tastenhinweise (act), Hellgrau statt Raster (gray), Bestätigung einer Aktion im Band (ack)
    const ack = this.#ackFor(p.id, id);
    const key = `${p.id}|${id}${sub ? `.${sub}` : ''}|${index}/${count}|${stamp ?? ''}|${Number.isFinite(battery) ? Math.round(battery / 5) : '-'}|${wifi ?? ''}|${update ?? ''}|${rest ?? ''}|${sleep ? 's' : ''}${act ? 'a' : ''}${gray ? 'g' : ''}|${ack?.text ?? ''}${keys ? `|k${JSON.stringify(keys)}` : ''}${['merkliste', 'briefing', NIGHT_PAGE].includes(id) ? `|${(p.watch ?? []).join(',')}` : ''}${slide && id === 'bilder' ? '|d' : ''}`;
    const t = this.now();
    let c = this.cache.get(key);
    if (c && t - c.at < CACHE_MS) return c;
    const ctx = { index, count, battery, wifi, update, rest, sleep, now: t, memo: this.#memo(p), act, gray, ack, keys, slide };
    // ab 1.4.0: Unterseite k einer Seite (eink/subpages.js) aus dem Modell ihrer Übersicht
    const m = sub ? subModel(this.g, p, overview, sub, ctx) : withNotes(this.g, p, id, ctx);
    if (!m) throw new Error('Unterseite gibt es nicht');
    const hash = sha(JSON.stringify(m) + (stamp ?? '')).slice(0, 20);
    if (c && c.hash === hash) { c.at = t; return c; }
    const tz = this.g.cfg.timezone;
    const tp = tzParts(t, tz);
    // feste Takte: Uhrzeit des Abrufs (jedes Mal ein neues Bild); sonst Uhrzeit der letzten inhaltlichen Änderung
    const stand = stamp ?? `${String(tp.hh).padStart(2, '0')}:${String(tp.mm).padStart(2, '0')}`;
    // ab Server für Firmware 1.8.0: erst rastern, wenn jemand das Bild braucht (levels/gray2). Hat das Gerät die Seite schon
    // (ETag = Hash des Modells), kostet sie so nur den Modellaufbau – etwa nach einem Neustart des Servers oder wenn der
    // Bildspeicher (CACHE_MAX) die Seite verdrängt hat. Die Uhrzeit „Stand“ steht schon jetzt fest (Zeit der Änderung).
    let r = null;
    const draw = () => {
      if (r) return r;
      const t0 = Date.now();
      r = renderAll(sub ? subSvg(m, stand, pageSvg) : pageSvg(m, stand), { png: false });   // PNG nur für die Vorschau (encode), nicht für Geräte
      const ms = Date.now() - t0;
      this.stats.renders++;
      this.stats.renderMs += ms;
      if (pre) this.stats.prerenders++;
      const rk = sub ? `${id}.sub` : id;
      const pr = this.pageRender.get(rk) ?? { n: 0, ms: 0, max: 0 };
      pr.n++; pr.ms += ms; pr.max = Math.max(pr.max, ms);
      this.pageRender.set(rk, pr);
      return r;
    };
    c = { hash, stand, get levels() { return draw().levels; }, get gray2() { return draw().gray2; }, at: t, notes: noteIdsOf(m), model: m };
    if (pre) draw();   // Vorausrendern: genau dafür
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
  /** ab 1.6.0: gepackt (PackBits) und Prüfsumme der ungepackten Ebene, je Bild zwischengespeichert */
  #packed(img, fmt, rot, raw) {
    const k = `${fmt}|${rot}|z`;
    let z = img.enc.get(k);
    if (!z) { z = { z: packBits(raw), crc: crcHex(raw) }; img.enc.set(k, z); }
    return z;
  }

  /** ab 1.6.0: Tastenschilder für dieses Bild oder null (nur mit bekannter Lage der Tasten) */
  #keyLabels(d, p, id, { rot, wake, prefetch, off, act, now }) {
    if (off || !fw16(d) || !d.keyTab?.keys?.some((k) => k.pos)) return null;
    const mode = optOf(d).labels;
    if (mode === 'aus') return null;
    const st = act ? actState(this.g, p, id, this.g.clock?.now?.() ?? now) : null;
    const help = mode === 'wach' && wake === 'button' && !prefetch;
    return keyLabels(d.keyTab, { slots: st?.slots ?? null, help, turn: turnOf(rot, orientOf(d), ORIENT_DEFAULT) });
  }

  /** ab 1.6.0: Takt bei schwachem Akku strecken (batterySecs); ältere Firmware wie bisher */
  #stretch(d, secs, charging, prefetch) {
    if (!fw16(d)) return secs;
    const out = batterySecs(secs, d.battery, charging);
    if (out !== secs && !prefetch) this.stats.stretched++;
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
  frame(d, p, { page = 1, fmt = 'planes', rot = 'cw', etag = '', wake = '', prefetch = false, sub = 0, cap = '', prerender = true } = {}) {
    if (!FORMATS.includes(fmt)) throw new Error('Unbekanntes Format');
    const now = this.now(), tz = this.g.cfg.timezone;
    const pr = this.prefs(p);
    // bedingte Seiten (Battle live nur im Battle, Abend- & Wochenendhandel nur außerhalb der Börsenzeit, livepages.js)
    const pages = visiblePages(this.g, p, pr.pages);
    const n = pages.length;
    let i = ((Math.max(1, Math.floor(Number(page) || 1)) - 1) % n);
    let k = Math.max(0, Math.min(9, Math.floor(Number(sub) || 0)));
    const nw = nightWindow(pr.night, now, tz);
    const nightImg = nw.on && (wake === 'timer' || (!wake && i === 0));
    const st = this.g.clock.state(now);
    // ab 1.4.0: Ereignis-Sprung und Tageszeit-Profil – nur planmäßig (Wecker), nur ohne Bedienung, nie in der Nachtruhe
    const v14 = fw14(d);
    let jump = '', jumpSym = null;
    if (v14 && !prefetch && !nightImg && wake === 'timer') {
      const ui = Number.isFinite(d.kv?.ui) && now - (d.kv.at ?? 0) < 120_000 ? d.kv.ui : -1;
      const ev = pr.ev && ui >= IDLE_EVENT_S ? this.#eventJump(d, p, pages, now) : null;
      const win = pr.prof.on ? profWindow(st, now, tz, pr.prof) : null;
      // Wechsel des Zeitfensters: einmal springen, sofern niemand das Gerät bedient (Bedienung geht vor). „Seite halten“
      // (Seite bleibt stehen): nur nach mindestens 30 Minuten ohne Tastendruck
      const first = d.profWin === undefined;
      const changed = pr.prof.on && !first && win !== d.profWin;
      if (pr.prof.on && (first || d.profWin !== win)) { d.profWin = win; this.dirty.add(d.id); }
      if (ev) { i = pages.indexOf(ev.id); k = 0; jump = 'e'; jumpSym = ev.sym ?? null; }
      else if (changed && win && ui >= (HOME_MODES[pr.home].secs ? IDLE_PROFILE_S : 1800)) {
        const id = profPage(pr.prof, win, pages);
        if (id) { i = pages.indexOf(id); k = 0; jump = 'p'; }
      }
    }
    // Urkunde (Stufenaufstieg, Saisonende; morepages.js): einmal beim nächsten angezeigten Abruf statt der Seite
    const award = !nightImg && !prefetch ? awardDue(this.g, p, now) : null;
    // Eilige Meldung (Margin, Kursalarm, Order …), die das Gerät noch nie gezeigt hat: Seite „Benachrichtigungen“ einmal beim
    // nächsten angezeigten Abruf statt der Seite – auch wenn der Spieler sie nicht eingeschaltet hat (Einstellung noteAuto).
    // Seitenzahl und Seitenliste bleiben, wie sie sind (X-Page/X-Pages, Zwischenspeicher im Gerät); kein schnellerer Takt,
    // nicht in der Nachtruhe, nicht beim Vorausholen, nicht zugleich mit Urkunde oder Ereignis-Sprung. Ist die Seite
    // eingeschaltet, erscheint sie wie gewohnt in der Reihe (und der Ereignis-Sprung führt dorthin).
    const noteIds = !nw.on && !prefetch && !award && !jump && pr.noteAuto && !pr.pages.includes(NOTE_PAGE) ? urgentUnshown(p, now) : [];
    const noteDue = noteIds.length > 0;
    const alt = !!award || noteDue;
    const id = nightImg ? NIGHT_PAGE : award ? AWARD_PAGE : noteDue ? NOTE_PAGE : pages[i];
    // feste Takte („Alle 15 Minuten“, „Stündlich“): jeder Abruf zeichnet neu, mit der Uhrzeit des Abrufs – sonst sähe das
    // Bild bei ruhigem Markt (Wochenende) wie eingefroren aus. „Nach Börsenzeit“ und „Akku schonen“ sparen weiter (304).
    const fixed = FIXED_MODES.includes(pr.mode) && !nightImg;
    const tpn = tzParts(now, tz);
    const look = { battery: d.battery, wifi: wifiText(d.rssi), update: this.updateState(d).foot,
      stamp: fixed ? `${String(tpn.hh).padStart(2, '0')}:${String(tpn.mm).padStart(2, '0')}` : null,
      // Zustandsfeld „Schläft · Einschaltknopf“ (pages.js SLEEP_FIELD) nur für Firmware, die es kennt (ab 1.3.2)
      sleep: !!d.fw && cmpVersion(d.fw, '1.3.2') >= 0,
      // ab 1.5.0: Tastenhinweise nur für Geräte mit Aktionen (Firmware ab 1.5.0 oder X-Cap: act); Flächen in Hellgrau nur für
      // Geräte, die Graustufen zeigen (Format planes/gray2), sonst Raster (eink/shade.js)
      act: actCapable(d, cap) && !nightImg, gray: fmt === 'planes' || fmt === 'gray2',
      // Diashow am Netzteil (Einstellung an und Gerät lädt): „Bilder des Tages“ wechselt das Bild (bildpages.js)
      slide: !!optOf(d).slide && this.charging(d) };
    // ab 1.6.0: Tastenschilder am Rand neben den Knöpfen (keylabels.js) – auf Seiten mit Aktionen und, nach einem Druck aufs
    // Gerät, die normale Belegung („auch nach dem Aufwecken“; das nächste planmäßige Bild kommt wieder ohne)
    const keys = this.#keyLabels(d, p, id, { rot, wake, prefetch, off: nightImg || alt, act: look.act, now });
    let img = this.#image(p, id, { index: i + 1, count: nightImg ? 0 : n, ...look, rest: nightImg ? nw.label : null, keys });
    // ab 1.4.0: Unterseiten (Einträge der Seite einzeln); der Ereignis-Sprung zu einem Kursalarm öffnet den Eintrag des Werts
    // Unterseiten nur auf den Plätzen mit Flash-Zwischenspeicher (1…BATCH_MAX, ab 1.8.0 1…20); dahinter kennt die Firmware keine
    const subs = v14 && !nightImg && !alt && i < cacheSlots(d, cap) ? subCount(p, img.model) : 0;
    if (jumpSym && subs) { const j = (img.model?.data?.items ?? []).slice(0, subs).findIndex((x) => x?.sym === jumpSym); if (j >= 0) k = j + 1; }
    if (k > subs) k = 0;
    if (k > 0) img = this.#image(p, id, { index: i + 1, count: n, ...look, sub: k, overview: img.model });
    const tag = `"${img.hash}-${fmt}-${rot}"`;
    if (!prefetch) markShown(this.g, p, img.notes, now);   // angezeigte Benachrichtigungen: Zeit bis „gezeigt“ läuft
    // eingeschobene Seite: auch eilige Meldungen außerhalb der ersten acht gelten als gezeigt (sonst käme die Seite wieder)
    if (noteDue) { markShown(this.g, p, noteIds, now); this.stats.noteFrames++; }
    if (award) awardShown(this.g, p);
    // Takt je Seite und am Netzteil (pageSecs, ab 1.3.2); in der Nachtruhe bleibt es bei ihrem Ende
    const charging = !nw.on && this.charging(d);
    const refresh = nw.on ? refreshSecs(pr.mode, st, now, tz, pr.night)
      : urgentSecs(this.#stretch(d, pageSecs(refreshSecs(pr.mode, st, now, tz, pr.night), { id: noteDue ? pages[i] : id, mode: pr.mode, st, now, charging }), charging, prefetch), st, false);   // ohne Meldungsband kein schnellerer Takt für eilige Meldungen
    if (charging && !prefetch) this.stats.chargeFrames++;
    if (!prefetch) noteUse(d, { id: nightImg ? 'nacht' : id, wake, refresh, now });   // Verbrauchsanteile je Seite (akku.js)
    d.fetches++;
    if (prefetch) this.stats.prefetches++;
    else { d.lastPage = i + 1; d.nextAt = now + refresh * 1000; d.restTo = nw.on ? d.nextAt : null; }
    if (jump) this.stats[jump === 'e' ? 'eventJumps' : 'profileJumps']++;
    this.dirty.add(d.id);
    // Firmware mit Seiten-Zwischenspeicher holt gleich die übrigen Seiten: im Hintergrund vorausrendern
    // (nicht beim Abruf mit Bild: dort folgen die übrigen Seiten sofort in derselben Antwort)
    if (prerender && !prefetch && !nightImg && n > 1 && d.fw && cmpVersion(d.fw, '1.2.0') >= 0) this.#prerender(p, pages, i, look, fmt, rot);
    // Hat das Gerät schon dieses Bild – oder eins, das sich davon nur unwesentlich unterscheidet?
    const have = String(etag ?? '').split(',').map((s) => s.trim().replace(/^W\//, '')).filter(Boolean);
    const sk = `${d.id}|${i}|${id}|${k}|${fmt}|${rot}`;
    const prev = this.sent.get(sk);
    let out = tag, same = have.includes(tag);
    // neue Tastenschilder (ab 1.6.0) kommen immer an; wegfallende warten auf das nächste wesentliche Bild (material)
    const kj = keys ? JSON.stringify(keys) : '';
    if (!fixed && !same && prev && prev.tag !== tag && have.includes(prev.tag) && (!kj || prev.kj === kj)) {
      const live = TRADING.includes(st?.phase) || !!st?.after;
      if (now - prev.at < (live ? MAX_AGE_TRADING : MAX_AGE_QUIET) && !material(prev.model, img.model)) { same = true; out = prev.tag; this.stats.softNotModified++; }
    }
    if (!same || (out === tag && prev?.tag !== tag)) {
      this.sent.delete(sk);
      this.sent.set(sk, { tag, model: img.model, at: now, kj });
      while (this.sent.size > 2000) this.sent.delete(this.sent.keys().next().value);
    }
    if (same) { d.notModified++; this.stats.notModified++; } else this.stats.frames++;
    if (nightImg && !same) this.stats.nightFrames++;
    if (k > 0) this.stats.subFrames++;
    // ab 1.4.0: Lieblingsseite (Schnellwahl) und Seite für „zurück nach …“ (Tageszeit-Profil, sonst 1)
    const homeId = pr.prof.on ? profPage(pr.prof, profWindow(st, now, tz, pr.prof), pages) : null;
    // ab Firmware 1.4.3: „Sofort“ installiert auch nach einem Tastendruck (X-Update-Now) – sonst kommt ein Update auf Akku
    // nie an, wenn das Gerät nur per Knopf aufwacht
    const target = this.#target(d, { wake, now });
    // ab 1.5.0: Aktionen dieser Seite (X-Act „nonce/n/p/e“) – nur für fähige Geräte, nie auf Nachtbild, Urkunde, Unterseiten
    const act = look.act && !alt && k === 0 ? this.#issueAct(d, p, id) : '';
    // ab 1.6.0 (X-Cap rle/delta/clk, nur Format bw): gepackt oder als Differenz zur Kopie im Gerät; Uhr-Felder (X-Field)
    let body = same ? null : this.#encode(img, fmt, rot);
    const cp = capsOf(cap), z16 = {};
    if (body && fmt === 'bw' && cp.rle) {
      const raw = body, pk = this.#packed(img, fmt, rot, raw);
      body = pk.z; z16.enc = 'rle'; z16.crc = pk.crc;
      if (cp.delta) {
        const bk = `${d.id}|${id}|${k}|${rot}`;
        for (const h of have) {
          if (h === tag) continue;
          const old = this.bases.get(bk, h, now);
          if (!old || old.length !== raw.length) continue;
          const de = deltaEncode(old, raw);
          if (de.length < body.length) { body = de; z16.enc = 'delta'; z16.base = h; }
          break;
        }
        this.bases.put(bk, tag, raw, now);
      }
      this.stats[z16.enc === 'delta' ? 'deltaFrames' : 'rleFrames']++;
      this.stats.rawBytes += raw.length; this.stats.wireBytes += body.length;
    }
    if (cp.clk) { z16.field = nightImg ? '' : fieldHeader(fieldsOf(img.model, now, tzOffsetS(now, tz))); z16.now = Math.floor(now / 1000); }
    // ab 1.8.0 (X-Cap ttl): wie lange die Kopie im Gerät ohne Nachfrage gilt (Nachtbild und eingeschobene Seiten: nicht speichern)
    if (cp.ttl) z16.ttl = nightImg || alt ? 0 : copyTtl(id, refresh, { now, tz });
    return {
      body, etag: out, ...z16, refresh, page: i + 1, pages: n, pageId: nightImg ? 'nacht' : id, pageSet: pageSetKey(pages),
      firmware: target, updNow: !!target && optOf(d).upd === 'sofort', orient: orientFlags(orientOf(d)), home: HOME_MODES[pr.home].secs, rest: nw.on ? refresh : null,
      config: configHeader(d, this.now(), cap), note: img.model?.band?.id ?? '', alt,
      ...(v14 ? { sub: k, subs, fav: pages.indexOf(favPage(pr.fav, pages)) + 1, homePage: homeId ? pages.indexOf(homeId) + 1 : 1, jump, wifi: this.wifiPending(d) } : {}),
      ...(look.act ? { act } : {}),
    };
  }

  // ---------------------------------------------------------------- Aktionen per Taste (ab Firmware 1.5.0, eink/actions.js)
  /** Bestätigung im Band, solange frisch und nur auf der Seite, auf der gedrückt wurde */
  #ackFor(pid, id) {
    const a = this.acks.get(pid);
    if (!a) return null;
    if (this.now() >= a.until) { this.acks.delete(pid); return null; }
    return a.page === id ? a : null;
  }
  #ack(p, id, text, ok) {
    this.acks.set(p.id, { page: id, text: String(text).slice(0, 120), ok, at: this.now(), until: this.now() + ACK_MS });
    this.invalidate(p.id);
  }
  /** Aktionen einer Seite ermitteln und die nonce merken (für „Frist abgelaufen“ statt „veraltet“); '' = keine */
  #issueAct(d, p, id) {
    const st = actState(this.g, p, id, this.g.clock.now());
    const tok = actToken(d, id, st);
    if (!tok) return '';
    const nonce = tok.slice(0, 12);
    const k = `${d.id}|${nonce}`;
    this.actIssued.delete(k);
    this.actIssued.set(k, { id, ref: st.ref, until: st.until ?? null, at: this.now() });
    while (this.actIssued.size > 1000) this.actIssued.delete(this.actIssued.keys().next().value);
    return tok;
  }
  /**
   * Aktion vom Gerät (POST /api/device/act {page, act, nonce}). page = Seitennummer (1…n wie beim Blättern) oder Seiten-ID.
   * Prüft Rate-Limit, nonce (Gerät, Seite, gezeigter Zustand), Frist und Doppelabgabe; schreibt die Bestätigung ins Band.
   * @returns {{status: number, body: {ok: boolean, code?: string, text: string}}}
   */
  act(d, p, { page, act, nonce } = {}) {
    const now = this.now(), gnow = this.g.clock.now();
    const no = (status, code, text, id = null) => {
      this.stats.actsRejected++;
      if (id) this.#ack(p, id, text, false);
      return { status, body: { ok: false, code, text } };
    };
    const a = String(act ?? ''), n = String(nonce ?? '');
    // Blättern in einer Seite (Auswahl im Tippspiel, Freigabe vorbereiten) zählt getrennt und großzügiger
    const nav = isNavAct(a), rate = nav ? ACT_NAV_RATE : ACT_RATE, hk = nav ? `${d.id}|nav` : d.id;
    const hits = (this.actHits.get(hk) ?? []).filter((t) => now - t < rate.ms);
    if (hits.length >= rate.n) { this.actHits.set(hk, hits); return no(429, 'rate', 'Zu viele Aktionen – bitte kurz warten'); }
    hits.push(now);
    this.actHits.set(hk, hits);
    if (!ACT_RE.test(a) || !choiceOf(a) || !/^[0-9a-f]{12}$/.test(n)) return no(400, 'invalid', 'Unbekannte Aktion');
    const pages = visiblePages(this.g, p, this.prefs(p).pages);
    const id = typeof page === 'string' && !/^\d+$/.test(page) ? page : pages[(Math.max(1, Math.floor(Number(page) || 1)) - 1) % pages.length];
    if (!pages.includes(id)) return no(409, 'stale', 'Anzeige war veraltet – nichts gespeichert');
    const st = actState(this.g, p, id, gnow);
    const rec = this.actIssued.get(`${d.id}|${n}`) ?? null;
    if (!st?.key || actNonce(d, id, st.key) !== n) {
      if (rec && Number.isFinite(rec.until) && rec.until <= gnow) return no(410, 'expired', 'Frist abgelaufen – nicht gespeichert', id);
      // Doppelabgabe: dieselbe Wahl zum selben Punkt ist schon gespeichert (zweiter Druck mit dem alten Bild)
      const same = rec && st && st.ref === rec.ref && st.mine === choiceOf(a);
      const voted = rec && !same && this.#votedSame(p, id, rec.ref, choiceOf(a), gnow);
      if (same || voted) return no(409, 'same', `Schon abgegeben: ${choiceText(a)}`, id);
      return no(409, 'stale', 'Anzeige war veraltet – nichts gespeichert', id);
    }
    const slot = Object.values(st.slots).find((x) => x.id === a);
    if (!slot) {
      if (st.mine === choiceOf(a)) return no(409, 'same', `Schon abgegeben: ${choiceText(a)}`, id);
      return no(400, 'invalid', 'Diese Aktion gibt es hier nicht', id);
    }
    let text;
    try { text = applyAct(this.g, p, st, a, { device: d.id }); } catch (e) {
      const msg = String(e?.message ?? 'Abgelehnt');
      if (e?.einkRefuse) return no(422, 'refused', msg.slice(0, 110), id);
      if (/geschlossen|beendet|Frist/.test(msg)) return no(410, 'expired', 'Frist abgelaufen – nicht gespeichert', id);
      return no(422, 'refused', msg.slice(0, 110), id);
    }
    this.stats.acts++;
    this.#ack(p, id, text, true);
    return { status: 200, body: { ok: true, text } };
  }
  /** Ist die Stimme zu einem Punkt (ref aus einem älteren Bild) schon so abgegeben? (Abstimmung: der Punkt ist dann erledigt) */
  #votedSame(p, id, ref, choice, gnow) {
    if (id === 'briefing' || !ref) return false;
    const [kind, mref, key] = String(ref).split(':');
    if (kind === 'hv') {
      const m = this.g.agm?.open?.find((x) => x.id === mref);
      return !!m && m.endsAt > gnow && m.votes?.[p.id]?.choices?.[key] === choice;
    }
    return false;
  }

  /** Ereignis-Sprung (ab 1.4.0): Ziel für die nächste eilige Meldung, einen Battle-Start bzw. einen Risiko-Alarm (Knock-out nah, Margin hoch), je Ereignis nur einmal; null = keiner */
  #eventJump(d, p, pages, now) {
    const done = Array.isArray(d.evDone) ? d.evDone : (d.evDone = []);
    const mark = (key) => { done.push(key); if (done.length > 40) done.splice(0, done.length - 40); this.dirty.add(d.id); };
    const pick = (...ids) => ids.find((x) => pages.includes(x)) ?? null;
    let b = null;
    try { b = this.g.bat?.active?.(p.id) ?? null; } catch { b = null; }
    if (b?.id && !done.includes(`b:${b.id}`)) {
      mark(`b:${b.id}`);
      const id = pick('battle', NOTE_PAGE);
      if (id) return { id };
    }
    // Orders & Risiko (eventpages.js): Turbo nahe an der Knock-out-Schwelle, hohe Margin-Auslastung – je Alarm und Tag
    // einmal; alle gerade anstehenden Alarme gelten mit einem Sprung als erledigt
    if (pages.includes('orders')) {
      let fresh = [];
      try { fresh = riskAlarms(this.g, p).map((a) => `r:${a.key}`).filter((k) => !done.includes(k)); } catch { fresh = []; }
      if (fresh.length) { for (const k of fresh) mark(k); return { id: 'orders' }; }
    }
    const x = noteState(p, now).open.find((y) => y.urgent && !done.includes(`n:${y.id}`));
    if (!x) return null;
    mark(`n:${x.id}`);
    let id = null;
    if (x.cat === 'alert') id = pick('kurse', 'gross');
    id ??= pick(NOTE_PAGE);
    return id ? { id, sym: typeof x.sym === 'string' ? x.sym : null } : null;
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
  async frames(d, p, { fmt = 'bw', rot = 'cw', have = new Map(), skip = 0, subs = false, cap = '' } = {}) {
    const pages = visiblePages(this.g, p, this.prefs(p).pages);
    const n = Math.min(pages.length, cacheSlots(d, cap));   // ab 1.8.0 bis zu 20 Plätze
    const parts = [];
    this.stats.batches++;
    // ab 1.4.0 (subs = true, nur wenn die Firmware es anfordert): je Seite die Zahl der Unterseiten und die Unterseiten
    // selbst (höchstens SUB_BATCH_MAX insgesamt; zuerst die der angezeigten Seite skip). have: „P.k“ → ETag der Kopie
    const subOf = new Map();
    for (let k = 1; k <= n; k++) {
      if (k === skip && !subs) continue;
      if (parts.length) await new Promise((r) => setImmediate(r));
      const f = this.frame(d, p, { page: k, fmt, rot, etag: k === skip ? '' : have.get(k) ?? '', wake: 'button', prefetch: true, cap });
      if (subs && f.subs) subOf.set(k, f.subs);
      if (k === skip) continue;
      parts.push({ page: f.page, sub: 0, subs: f.subs ?? 0, status: f.body ? 200 : 304, etag: f.etag, pageId: f.pageId, body: f.body, act: f.act ?? '', enc: f.enc ?? '', crc: f.crc ?? '', field: f.field ?? '', ttl: f.ttl });
      if (!f.body) this.stats.batchUnchanged++;
    }
    if (subs) {
      let left = subBatchMax(d, cap);
      const order = [...subOf.keys()].sort((a, b) => (a === skip ? -1 : b === skip ? 1 : a - b));
      for (const k of order) {
        for (let j = 1; j <= subOf.get(k) && left > 0; j++, left--) {
          await new Promise((r) => setImmediate(r));
          const f = this.frame(d, p, { page: k, sub: j, fmt, rot, etag: have.get(`${k}.${j}`) ?? '', wake: 'button', prefetch: true, cap });
          if (f.sub !== j) continue;
          parts.push({ page: f.page, sub: j, subs: f.subs, status: f.body ? 200 : 304, etag: f.etag, pageId: f.pageId, body: f.body, act: '', enc: f.enc ?? '', crc: f.crc ?? '', field: f.field ?? '', ttl: f.ttl });
          if (!f.body) this.stats.batchUnchanged++;
        }
      }
    }
    this.stats.batchParts += parts.length;
    return { parts, pages: pages.length, pageSet: pageSetKey(pages) };
  }

  /**
   * Abruf mit Bild (ab Firmware 1.7.0, GET /api/device/bundle): angezeigte Seite (wie frame, mit allen Kopfzeilen) und die
   * übrigen Seiten (wie frames) in EINER Antwort – das Gerät spart einen Abruf und schaltet das WLAN früher ab. Die angezeigte
   * Seite steht als erster Teil in der Liste (Status 200 oder 304). Nachtbild und Nachtruhe: nur die angezeigte Seite.
   * @returns {Promise<{frame: object, parts: object[], pages: number, pageSet: string}>}
   */
  async bundle(d, p, { page = 1, sub = 0, fmt = 'bw', rot = 'cw', etag = '', wake = '', have = new Map(), subs = false, cap = '' } = {}) {
    const f = this.frame(d, p, { page, sub, fmt, rot, etag, wake, cap, prerender: false });
    const main = { page: f.page, sub: f.sub ?? 0, subs: f.subs ?? 0, status: f.body ? 200 : 304, etag: f.etag, pageId: f.pageId, body: f.body, act: f.act ?? '', enc: f.enc ?? '', crc: f.crc ?? '', field: f.field ?? '', ttl: f.ttl };
    this.stats.bundles++;
    if (f.pageId === 'nacht' || f.rest) return { frame: f, parts: [main], pages: f.pages, pageSet: f.pageSet };
    const r = await this.frames(d, p, { fmt, rot, have, skip: f.page, subs, cap });
    // Unterseiten der angezeigten Seite: die gerade gezeigte steckt schon im ersten Teil. Steht statt der Seite einmal etwas
    // anderes da (Urkunde, eingeschobene Benachrichtigungen; f.alt), gehören deren Unterseiten nicht dazu
    const rest = r.parts.filter((x) => !(x.page === main.page && (f.alt || x.sub === main.sub)));
    return { frame: f, parts: [main, ...rest], pages: r.pages, pageSet: r.pageSet };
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
    // ab 1.4.0: Update-Fenster (nachts, am Netzteil); die Fußzeile nennt es, solange es zu ist
    const w = this.updWindow(d);
    if (!w.open) return { state: 'geplant', target, foot: `Update ${target} ${w.text === 'am Netzteil' ? 'am Netzteil' : 'nachts'}`, window: w.text };
    return { state: 'verfügbar', target, foot: `Update ${target} wird installiert`, window: w.text };
  }

  /** PNG-Vorschau einer Seite für den Spieler (ohne Gerät) */
  preview(p, id) {
    id = movedPage(id);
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

  /** ab 1.6.0: Kälte am Gerät (X-Diag tc = Akku-Temperatur in Zehntel °C, cl = Kälte-Stufe der Firmware) */
  coldView(d) {
    const kv = d?.kv;
    if (!kv || !Number.isFinite(kv.tc)) return null;
    const c = Math.round(kv.tc) / 10;
    const lvl = Number.isFinite(kv.cl) ? kv.cl : c < 0 ? 2 : c < 10 ? 1 : 0;
    return { c, level: lvl, text: lvl >= 2 ? 'Frost: nur volle Bilder, Anzeige träge' : lvl === 1 ? 'Kalt: nur volle Bilder (keine Teilbilder)' : '' };
  }

  view(d) {
    const fc = Number.isFinite(d.battery) ? batteryForecast(d.bh, this.now()) : null;
    return {
      id: d.id, name: d.name, model: d.model, created: d.created, lastSeen: d.lastSeen, battery: d.battery, rssi: d.rssi, fw: d.fw, blocked: !!d.blocked, ready: !!d.keyHash, fetches: d.fetches,
      orient: orientOf(d), update: this.updateState(d), power: this.powerState(d), forecast: fc ? { days: fc.days === Infinity ? 999 : fc.days, text: fc.text } : null,
      opt: optOf(d), diag: this.diagView(d), keys: this.keysView(d),
      akku: akkuView(d, this.now(), (id) => (id === 'nacht' ? 'Nachtbild' : PAGES.find((x) => x.id === id)?.title ?? id)),
      // ab 1.4.0: neue Funktionen der Firmware, Update-Fenster, Testmuster der Teilaktualisierung (ohne WLAN-Daten: wifiView)
      fw14: fw14(d), updWindow: this.updWindow(d).text, otaForced: !!d.otaForce && d.otaForce === (this.fw?.info()?.version ?? null),
      // ab 1.4.4 (Weckgrund ab 1.3.1): Weckgrund-Statistik, Warnung „wacht nicht von selbst auf“, Grund des letzten misslungenen Updates
      // (otaErr nur, solange das Gerät die Version noch nicht hat)
      wake: this.wakeView(d), otaErr: d.otaErr && !(d.otaErr.v && d.fw && cmpVersion(d.fw, d.otaErr.v) >= 0) ? { at: d.otaErr.at, v: d.otaErr.v, of: d.otaErr.of, why: d.otaErr.why } : null,
      ptest: { requested: Number.isFinite(d.ptReq) && this.now() - d.ptReq < PTEST_REQ_MS ? d.ptReq : null, last: d.ptRes ?? null },
      // ab 1.6.0: Takt bei schwachem Akku gestreckt (Faktor, 1 = nein), Kälte (Temperatur des Akkus in °C, Stufe)
      fw16: fw16(d), stretch: fw16(d) ? batteryStretch(d.battery, this.charging(d)) : 1, cold: this.coldView(d),
      // ab 1.7.0: schnelles Blättern und SPI-Takt (Takt in MHz, Grund eines Rückfalls)
      fw17: fw17(d), spi: d.spi ? { mhz: d.spi.mhz, why: d.spi.why, text: SPI_WHY[d.spi.why] ?? '', at: d.spi.at } : null,
      // ab 1.8.0: Plätze mit Zwischenspeicher im Gerät (12 bzw. 20)
      fw18: fw18(d), cacheSlots: cacheSlots(d),
    };
  }
  /** Ansicht für den Besitzer: dazu die WLAN-Verwaltung (SSIDs am Gerät, Aufträge – nie Passwörter) */
  ownView(d) { return { ...this.view(d), wifi: this.wifiView(d) }; }

  state(p) {
    return {
      devices: this.mine(p.id).map((d) => this.ownView(d)), prefs: this.prefs(p), pages: PAGES, modes: REFRESH_MODES, homes: Object.fromEntries(Object.entries(HOME_MODES).map(([k, v]) => [k, v.label])), max: MAX_DEVICES,
      nights: NIGHT_LABELS,
      firmware: this.fw?.info() ?? null,
      // ab 1.4.0: Auswahl für Unterseiten, Tageszeit-Profile, Update-Fenster, Vollbild-Abstand
      subPages: Object.fromEntries(Object.entries(SUB_PAGES).map(([k, v]) => [k, v.label])), profWindows: PROF_WINDOWS, profWindow: profWindow(this.g.clock.state(this.now()), this.now(), this.g.cfg.timezone, this.prefs(p).prof),
      updModes: UPD_MODES, fullMinSteps: FULL_MIN_STEPS, fw14: FW_14,
      // höchstens so viele Seiten an; Zwischenspeicher und Unterseiten auf den ersten cachePages (ab 1.8.0 bei allen Geräten
      // des Spielers 20, sonst 12)
      maxOn: MAX_ON_PAGES, cachePages: this.mine(p.id).length ? Math.min(...this.mine(p.id).map((d) => cacheSlots(d))) : BATCH_MAX,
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
      // ab 1.4.0 (nur Zählungen): Tageszeit-Profile, Ereignis-Sprung aus, eigene Lieblingsseite, Unterseiten je Seite
      if (m.prof.on) modes.profile = (modes.profile ?? 0) + 1;
      if (!m.ev) modes.ereignisSprungAus = (modes.ereignisSprungAus ?? 0) + 1;
      if (m.fav !== 'auto') modes.lieblingsseite = (modes.lieblingsseite ?? 0) + 1;
      for (const [k, on] of Object.entries(m.subs)) if (on) modes[`unterseiten:${k}`] = (modes[`unterseiten:${k}`] ?? 0) + 1;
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
        // ab 1.6.0: Tastenschilder je Einstellung, Geräte mit bekannter Lage der Tasten, Grundlagen für Differenzbilder im Speicher
        tastenschilder: Object.fromEntries(Object.keys(LABEL_MODES).map((k) => [k, live.filter((d) => optOf(d).labels === k).length])),
        tastenLage: live.filter((d) => d.keyTab?.keys?.some((k) => k.pos)).length,
        differenzGrundlagen: { anzahl: this.bases.size, kByte: Math.round(this.bases.bytes / 1024) },
        // ab 1.4.0: Update-Fenster je Gerät, erzwungene Updates, Geräte mit WLAN-Verwaltung aus dem Spiel (nur Zählungen)
        updateFenster: Object.fromEntries(Object.keys(UPD_MODES).map((k) => [k, live.filter((d) => optOf(d).upd === k).length])),
        updateErzwungen: live.filter((d) => d.otaForce).length, wlanAusDemSpielBereit: live.filter((d) => this.wifiState(d).ok).length,
        wlanServerGeheimnis: !!envSecret(),
      },
      updates: { fehlgeschlagen: live.filter((d) => d.ota?.blocked && !d.ota.rb).length, rueckfall: live.filter((d) => d.ota?.rb).length, offen: live.filter((d) => d.ota?.open).length,
        // ab 1.4.4: letzter gemeldeter Grund je Gerät, gezählt nach Grund
        gruende: live.reduce((o, d) => { const k = OTA_FAIL[d.otaErr?.of]; if (k) o[k] = (o[k] ?? 0) + 1; return o; }, {}) },
      // Weckgrund: Geräte mit Warnung „wacht am Akku nicht von selbst auf“, Wachphasen der letzten 24 h je Grund (Summe)
      wecken: (() => {
        const o = { wachtNichtVonSelbst: 0, zeitgeber24h: 0, knopf24h: 0, kaltstart24h: 0, neustart24h: 0 };
        for (const d of live) {
          if (this.wakeWarn(d)) o.wachtNichtVonSelbst++;
          const v = this.wakeView(d);
          if (v) { o.zeitgeber24h += v.h24.t; o.knopf24h += v.h24.b; o.kaltstart24h += v.h24.k; o.neustart24h += v.h24.r; }
        }
        return o;
      })(),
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
          zentren: (d.keyTab.keys ?? []).map((k) => ({ leiter: k.l, mv: k.mv, roh: k.raw ?? -1, wirkung: k.act, lage: k.pos ?? null })), ruhe: d.keyTab.idle ?? null,
          amGeraet: d.kv?.kr ?? null,
        } : null,
        einmessenAngefordert: keyCalPending(d, t),
        // ab 1.3.2: was aus jedem Tastendruck wurde (Aktion, Übernahme, Bildquelle, ms bis zum Bild)
        wirkung: (d.acts ?? []).slice(-30).map((x) => ({ vorStunden: Math.round((t - x.t) / 360_000) / 10, a: x.a, how: x.how, src: x.src, ms: x.ms, l1: x.l1, l2: x.l2, text: actText(x) })),
        berichte: (d.reports ?? []).map((r) => ({ ...r, at: undefined, vorStunden: Math.round((t - r.at) / 360_000) / 10, wifi: { ...r.wifi, ssidHint: undefined } })),
        ereignisse: (d.events ?? []).map((e) => ({ ...e, t: undefined, vorStunden: Math.round((t - e.t) / 360_000) / 10 })),
        update: d.ota ? { v: d.ota.v, fails: d.ota.fails ?? 0, blocked: !!d.ota.blocked, rueckfall: !!d.ota.rb, offen: !!d.ota.open } : null,
        // ab 1.4.4: Grund des letzten misslungenen Updates; Weckgrund-Zählung (24 h, 7 Tage), letzter Weckgrund mit Reset-Grund
        updateFehler: d.otaErr ? { v: d.otaErr.v, grund: OTA_FAIL[d.otaErr.of] ?? d.otaErr.of, http: d.otaErr.oh, fehler: d.otaErr.oe, text: d.otaErr.why, vorStunden: Math.round((t - d.otaErr.at) / 360_000) / 10 } : null,
        wecken: (() => { const v = this.wakeView(d); return v ? { h24: v.h24, d7: v.d7, zuletzt: { grund: v.last.w, rr: v.last.rr, netzteil: v.last.ch, ausgefallen: v.last.missed, vorStunden: Math.round((t - v.last.t) / 360_000) / 10 }, wachtNichtVonSelbst: !!v.warn, zeitgeberAmAkkuVorStunden: v.timerBat ? Math.round((t - v.timerBat) / 360_000) / 10 : null } : null; })(),
      })),
      tastenJeTaste: Object.fromEntries(Object.entries(keyStats).map(([k, x]) => [k, { n: x.n, leiter1: span(x.l1), leiter2: span(x.l2) }])),
    };
  }

  /** Testhilfe: Grauwerte eines Puffers (gray2) */
  static levels(buf) { return unpack2(buf); }
}
