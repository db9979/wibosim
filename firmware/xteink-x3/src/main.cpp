// WiBoSim-Infomonitor – Firmware für das Xteink X3 (ESP32-C3, E-Ink 792 × 528).
// Ablauf je planmäßigem Aufwachen: WLAN (zuletzt genutztes zuerst, sonst das stärkste bekannte) → (Kopplung) → angezeigte
// Seite und alle übrigen Seiten über eine Verbindung holen (unverändert = 304) und im Flash zwischenspeichern (cache.h) →
// WLAN aus, CPU auf 80 MHz → angezeigte Seite zeichnen, falls sie sich geändert hat → kurz auf Tasten warten (nach dem
// Wecker 3 s, nach Tastendruck 30 s, dazwischen Light-Sleep) → Tiefschlaf bis zur nächsten Aktualisierung (Takt bestimmt
// der Server über X-Refresh, in der Nachtruhe bis zu ihrem Ende, X-Rest).
// Tastendruck: Nachbarseite sofort aus dem Flash zeichnen, ohne WLAN; nur ohne frische Kopie (älter als 2 × Takt) über das
// WLAN holen. Lang drücken: alle Seiten frisch holen. Zeiten je Schritt seriell als „[zeit] …“. Protokoll: docs/INFOMONITOR.md.
// Ab 1.3.0: Selbsttest („Zurück“ 5 s halten), Meldung als gelesen („Weiter“ 3 s halten), Graustufen einmessen (im
// Selbsttest „Weiter“ lang), Teilaktualisierung (Versuch, im Spiel schaltbar), Diashow am Netzteil, „Bitte laden“ bei
// kritischem Akku, Rückfall auf die vorige Firmware nach misslungenem Update (rollback.h), Kennwerte bei jedem Abruf.
// Ab 1.3.1: Seitentasten auch auf Akku (kein Light-Sleep im Wachfenster), Rohdaten jeder Tastenabweichung (X-Keys), Tasten
// einmessen auf Bitte aus dem Spiel (X-Config kc=1, keyCalib), Tastentabelle aus dem Spiel (X-Config kt=…, hw.h).
// Ab 1.3.2: schneller und verlässlicher blättern – eine Seite mit irgendeiner Kopie im Flash wird sofort gezeichnet (auch eine
// ältere, bis WIBO_CACHE_STALE_MAX_S), erst danach bedingt nachgeladen; das WLAN verbindet sich dabei schon im Hintergrund
// (Schnellstart mit Kanal + Zugangspunkt aus dem RTC-Speicher, Funk ohne Stromsparpausen, kürzere Suche). Bis zu 3 Drücke
// während Laden/Zeichnen werden gemerkt (mehrmals „Weiter“ = mehrere Seiten weiter, gezeichnet nur die Endseite). Planmäßig
// holt ein Sammelabruf (GET /api/device/frames) alle übrigen Seiten in einer Antwort, unveränderte nur als Kopfzeile.
// Zwischenspeicher mit Prüfsumme und Seitenauswahl je Datei (cache.h). Ohne Server: Seite aus dem Flash mit dezentem
// Hinweis „Offline - Stand vor …“. Zustandsfeld unten links: der Server zeichnet „Schläft · Einschaltknopf“; mit
// Teilaktualisierung zeigt das Gerät dort „Tasten bereit“, solange es wach ist, und „lädt Seite N ...“, wenn eine Seite nicht
// im Flash liegt. Jeder Tastendruck meldet seine Wirkung (X-Acts: Übernahme, Bildquelle, ms bis zum Bild).
// Ab 1.4.0: Unterseiten – auf Seiten mit Einträgen (Kurse, Börsennachrichten, Merkliste, Benachrichtigungen; im Spiel je Seite
// schaltbar) blättert ein kurzer Druck Eintrag für Eintrag, ein langer wechselt die Seite (X-Sub/X-Subs, im Flash wie Seiten,
// auch ohne WLAN). Schnellwahl: Einschaltknopf zweimal kurz binnen WIBO_DOUBLE_MS → Lieblingsseite (X-Fav), auch aus dem
// Tiefschlaf. Tageszeit-Profile und Ereignis-Sprung: der Server schickt planmäßig eine andere Seite (X-Jump), „zurück nach …“
// geht zur Seite des Profils (X-Home-Page); Bedienung geht vor. Firmware-Updates nur planmäßig und erst WIBO_IDLE_UPDATE_S
// nach dem letzten Tastendruck (Fenster wählt der Server). Teilaktualisierung „Test“: volles Bild spätestens alle pm Minuten,
// Testmuster auf Bitte aus dem Spiel (pt=1), Anzahl und Dauer der Teilbilder in X-Diag. WLANs aus dem Spiel (X-Wifi →
// GET /api/device/wifi, nur HTTPS, Passwort AES-GCM): neues WLAN wird beim nächsten Aufwachen geprüft, scheitert es, bleibt
// alles beim Alten (Rückmeldung an den Server); X-Nets meldet die gespeicherten SSIDs.
// Ab 1.7.0: SPI mit 20 MHz (Rückfall auf 10 MHz bei Störung, X-Spi), schnelles Blättern mit eigener Wellenform (nur geänderte
// Pixel, volles Bild nach fn Wechseln oder vielen geänderten Pixeln), mehrere Fenster je Teilbild (diff.h), nächste Seite
// während des Zeichnens vorladen, Arbeit während BUSY (angezeigtes Bild merken, Nachbarseiten holen), planmäßig angezeigte und
// übrige Seiten in einer Anfrage (GET /api/device/bundle), WLAN-Zeit je Durchgang (X-Diag wo) und Zeichenart je Tastendruck.
// Ab 1.8.0: Kopien gepackt im Flash (≈ ein Drittel Platz und Schreibzeit), SD-Karte als Überlauf, wenn der Flash voll ist
// (cache.h), 20 Plätze statt 12 (alle Seiten offline blätterbar, samt Unterseiten), Gültigkeit je Seite vom Server (X-Ttl bzw.
// 11. Feld; statische Seiten länger, live-Seiten kürzer – Tastendruck ohne WLAN, solange die Kopie gilt), vorige Seite
// zusätzlich zur nächsten im RAM vorgeladen. Kennwerte sk/sn/sm/fk/cb/cw und Seitenwechsel ohne/mit WLAN (ol/on).
#include <Arduino.h>
#include <WiFi.h>
#include <esp_ota_ops.h>
#include <time.h>

#include "api.h"
#include "cache.h"
#include "config.h"
#include "diff.h"
#include "epd.h"
#include "hw.h"
#include "lut_gray.h"
#include "portal.h"
#include "rollback.h"
#include "screens.h"
#include "settings.h"

// ab 1.8.0: etwas mehr Stapel für die Hauptschleife (20 Plätze im Sammelabruf, TLS, SD-Karte); Vorgabe von Arduino 8 KB
SET_LOOP_TASK_STACK_SIZE(12 * 1024);

namespace {
constexpr uint32_t kMagic = 0x57423038;  // „WB08“ (ab 1.8.0: 20 Plätze, Gültigkeit je Seite; „WB07“ ab 1.7.0: schnelles Blättern, Vorladen; „WB06“ ab 1.6.0: Uhr-Felder, gespeicherte Adresse; „WB05“ ab 1.5.0, „WB04“ ab 1.4.0, „WB03“ ab 1.3.2, „WB02“ ab 1.2.0)

// bleibt im Tiefschlaf erhalten (RTC-Speicher)
RTC_DATA_ATTR uint32_t rtcMagic = 0;
RTC_DATA_ATTR int rtcPage = 1;
RTC_DATA_ATTR int rtcPages = 1;
RTC_DATA_ATTR time_t rtcLastInput = 0;
RTC_DATA_ATTR uint8_t rtcFails = 0;
RTC_DATA_ATTR bool rtcErrorShown = false;
RTC_DATA_ATTR bool rtcBlockedShown = false;
// was das Display zeigt: Seite (0 = etwas anderes, z. B. ein Hinweis) und ETag des Bilds
RTC_DATA_ATTR int rtcShown = 0;
RTC_DATA_ATTR char rtcShownTag[48];
// Seiten-Zwischenspeicher: wann jede Seite zuletzt geholt bzw. vom Server bestätigt wurde (time(), 0 = unbekannt),
// Kennung der Seitenauswahl (X-Page-Set), Takt außerhalb der Nachtruhe, nächstes planmäßiges Aufwachen
RTC_DATA_ATTR uint32_t rtcCacheAt[WIBO_CACHE_MAX_PAGES];
RTC_DATA_ATTR char rtcPageSet[12];
RTC_DATA_ATTR uint32_t rtcTakt = 300;
RTC_DATA_ATTR uint32_t rtcNextAt = 0;
RTC_DATA_ATTR bool rtcRest = false;
RTC_DATA_ATTR char rtcOtaFailed[16];
// Schnellstart: zuletzt erfolgreiches WLAN mit Zugangspunkt und Kanal (spart die Suche und damit Strom)
RTC_DATA_ATTR char rtcSsid[33];
RTC_DATA_ATTR uint8_t rtcBssid[6];
RTC_DATA_ATTR uint8_t rtcChannel = 0;
// Aufwachen ohne WLAN am Stück (0 = letztes Mal verbunden); das Einrichtungs-WLAN öffnet nur beim ersten oder nach Tastendruck
RTC_DATA_ATTR uint8_t rtcNoWifi = 0;
// ab 1.3.0: Teilaktualisierung (nächstes Bild voll? Teilbilder seit dem letzten vollen; Teilbild einmal misslungen),
// Diashow am Netzteil, „Bitte laden“ gezeigt, Meldung im Band (X-Note), letzte Zeitmessungen (Selbsttest, X-Diag)
RTC_DATA_ATTR bool rtcNeedFull = true;
RTC_DATA_ATTR uint8_t rtcPartialN = 0;
RTC_DATA_ATTR bool rtcPartialBad = false;
RTC_DATA_ATTR bool rtcSlide = false;
RTC_DATA_ATTR bool rtcCritShown = false;
RTC_DATA_ATTR char rtcNote[16];
// ab 1.5.0: Aktionen je Seite aus X-Act bzw. dem Sammelabruf („nonce/n/p/e“, leer = keine) – passend zum Bild im Flash
RTC_DATA_ATTR char rtcAct[WIBO_CACHE_MAX_PAGES][28];
struct Times {
  uint32_t wifi, fetch, draw, awake;
  uint32_t first;  // ab 1.3.2: ms vom letzten Tastendruck bis zum Bild
};
RTC_DATA_ATTR Times rtcT;
// ab 1.3.2: Sammelabruf beim Server nicht vorhanden (404) → so viele Durchgänge einzeln holen, dann erneut versuchen
RTC_DATA_ATTR uint8_t rtcNoBatch = 0;
RTC_DATA_ATTR bool rtcBatchUsed = false;
// ab 1.3.2: Wirkung der letzten Tastendrücke (X-Acts), übersteht den Tiefschlaf bis zum nächsten erfolgreichen Abruf
struct Act {
  char a, how, src;  // Aktion, Übernahme, Bildquelle (Bedeutung: server/src/eink/devices.js parseActs)
  char kind;         // ab 1.7.0: Zeichenart v voll, s schnell, t Teilbild/Fenster, - keine
  uint8_t sent;      // im letzten Abruf mitgeschickt
  uint32_t ms;       // vom Druck bis zum Bild (bei D/B: Anzahl)
  int16_t l1, l2;    // Spannungen des Drucks (-1 = unbekannt)
};
constexpr int kActs = 8;
RTC_DATA_ATTR Act rtcActs[kActs];
RTC_DATA_ATTR uint8_t rtcActN = 0;
// ab 1.4.0: angezeigte Unterseite der Seite rtcPage, Zahl der Unterseiten je Seite (X-Subs), wann jede Unterseite zuletzt
// geholt/bestätigt wurde; letzter Sprung des Servers (X-Jump; zählt für „zurück nach …“ wie ein Tastendruck); letztes volles
// Bild (time) und Teilbilder (Anzahl seit dem Start, Dauer des letzten Teil- und Vollbilds); Testmuster gezeichnet
RTC_DATA_ATTR int rtcSub = 0;
RTC_DATA_ATTR uint8_t rtcSubs[WIBO_CACHE_MAX_PAGES];
RTC_DATA_ATTR uint32_t rtcSubAt[WIBO_CACHE_MAX_PAGES][WIBO_SUB_MAX];
RTC_DATA_ATTR time_t rtcJumpAt = 0;
RTC_DATA_ATTR uint32_t rtcLastFull = 0;
RTC_DATA_ATTR uint16_t rtcPq = 0, rtcPd = 0, rtcFd = 0;
RTC_DATA_ATTR bool rtcPtDone = false;
// ab 1.4.4: Grund des letzten misslungenen Updates und seine Version (X-Diag of/oh/oe/ov, bis der Server ihn hat), Version,
// für die „zu wenig Akku“ schon gemeldet ist, und Zahl der Wachphasen seit dem Kaltstart (X-Diag wn: der Server zählt damit
// jedes Aufwachen genau einmal, auch wenn in einer Wachphase mehrere Seiten geholt werden)
RTC_DATA_ATTR api::OtaError rtcOtaErr;
RTC_DATA_ATTR uint32_t rtcOtaErrVer = 0;
RTC_DATA_ATTR uint32_t rtcOtaLowVer = 0;
RTC_DATA_ATTR uint16_t rtcWakeN = 0;
// ab 1.6.0: Uhr-Feld je Seite (X-Field), Uhrzeit des Servers als Versatz zu time() (X-Now; rtcEpochOk = bekannt), zuletzt
// gezeichneter Text des Felds, Wecker nur für die Uhr (am Netzteil), gespeicherte Adresse aus dem DHCP des zuletzt genutzten
// Netzes (rtcSsid/rtcBssid) samt Zeitpunkt, Netz-Art (X-Diag wi), Kälte-Stufe (cl), Art und Größe der letzten Übertragung
// (ze, zb), nachgezeichnete Uhr-Felder (tk)
RTC_DATA_ATTR api::Field rtcFld[WIBO_CACHE_MAX_PAGES];
RTC_DATA_ATTR int32_t rtcEpochOff = 0;
RTC_DATA_ATTR bool rtcEpochOk = false;
RTC_DATA_ATTR char rtcClockTxt[16];
RTC_DATA_ATTR bool rtcTickWake = false;
struct Lease {
  uint32_t ip, gw, mask, dns1, dns2;
  uint32_t at;  // nowSecs() beim Speichern (0 = keine)
};
RTC_DATA_ATTR Lease rtcLease;
RTC_DATA_ATTR uint8_t rtcNetMode = 0;
RTC_DATA_ATTR uint8_t rtcCold = 0;
RTC_DATA_ATTR uint8_t rtcEnc = 0;
RTC_DATA_ATTR uint32_t rtcWire = 0;
RTC_DATA_ATTR uint16_t rtcTicks = 0;
// ab 1.6.0: Lage je eingemessener Taste (Reihenfolge der Tastentabelle; „rl“, „rr“, „b1“…„b4“, leer = unbekannt) bis der
// Server die Einmessung hat
RTC_DATA_ATTR char rtcCalPos[hw::kMaxCal][3];
// ab 1.7.0: schnelle Seitenwechsel seit dem letzten vollen Bild und Summe ihrer geänderten Prozent (Geisterbilder), schnelle
// Bilder seit dem Start und Dauer des letzten (X-Diag sq/sd), Treffer und Auslassungen des Vorladens (vh/vs), WLAN-Zeit des
// letzten Durchgangs (wo), Abruf mit Bild genutzt (bu) bzw. vom Server nicht gekannt (so viele Durchgänge ohne), Übertragung
// und BUSY des letzten Bilds (tx/bz), Fenster im letzten Teilbild (wk)
RTC_DATA_ATTR uint8_t rtcFastN = 0;
RTC_DATA_ATTR uint16_t rtcGhost = 0;
RTC_DATA_ATTR uint16_t rtcSq = 0, rtcSd = 0, rtcVh = 0, rtcVs = 0;
RTC_DATA_ATTR uint32_t rtcWo = 0;
RTC_DATA_ATTR bool rtcBu = false;
RTC_DATA_ATTR uint8_t rtcNoBundle = 0;
RTC_DATA_ATTR uint16_t rtcTx = 0, rtcBz = 0;
RTC_DATA_ATTR uint8_t rtcWk = 0;
// ab 1.8.0: Gültigkeit je Kopie vom Server (Sekunden + 1; 0 = unbekannt → wie bisher 2 × Takt), [Seite-1][Unterseite]
RTC_DATA_ATTR uint32_t rtcTtl[WIBO_CACHE_MAX_PAGES][WIBO_SUB_MAX + 1];
RTC_DATA_ATTR uint16_t rtcOl = 0, rtcOn = 0;  // Seitenwechsel per Taste ohne bzw. mit WLAN (seit dem Start)

Settings cfg;
int batteryPct = -1;

bool useCache = false;  // Seiten-Zwischenspeicher im Flash aktiv (Schwarzweiß und Dateisystem bereit)
bool awakeUser = false;  // ab 1.3.2: jemand bedient das Gerät (Einschaltknopf, Taste) – Zustandsfeld „Tasten bereit“
bool fieldShown = false; // „Tasten bereit“ steht gerade im Zustandsfeld (vor dem Tiefschlaf zurücksetzen)

// ---------------------------------------------------------------- Wirkung der Tastendrücke (ab 1.3.2, X-Acts)
int curAct = -1;        // Eintrag des laufenden Drucks (-1 = keiner)
uint32_t actT0 = 0;     // Zeitpunkt des Drucks (millis)

void actAdd(char a, char how, char src, uint32_t ms, int l1, int l2) {
  if (rtcActN >= kActs) {  // ältesten verwerfen
    memmove(&rtcActs[0], &rtcActs[1], sizeof(Act) * (kActs - 1));
    rtcActN = kActs - 1;
    if (curAct >= 0) curAct--;
  }
  rtcActs[rtcActN++] = Act{a, how, src, '-', 0, ms, (int16_t)l1, (int16_t)l2};
}
// neuer Druck: Aktion (N/P/R/W/O), Übernahme (S/L/Q/W)
char lastKind = '-';     // ab 1.7.0: Zeichenart des letzten Bilds (drawPlane)
bool lastFromNext = false;  // ab 1.7.0: letztes Bild kam aus dem Vorab-Puffer
void actBegin(char a, char how, uint32_t t0) {
  lastKind = '-';
  lastFromNext = false;
  const hw::KeySample k = hw::lastSample();
  const bool known = how != 'W';
  actAdd(a, how, '-', 0, known ? k.l1 : -1, known ? k.l2 : -1);
  curAct = rtcActN - 1;
  actT0 = t0;
}
// Bild des laufenden Drucks ist fertig (oder es gibt keins): Quelle F/A/N/U/X/Z/-
void actDone(char src) {
  if (curAct < 0 || curAct >= rtcActN) return;
  Act &x = rtcActs[curAct];
  x.src = src == 'F' && lastFromNext ? 'V' : src;  // ab 1.7.0: V = aus dem Vorab-Puffer (ohne Lesen aus dem Flash)
  x.kind = src == 'Z' || src == '-' || src == 'U' || src == 'X' ? '-' : lastKind;
  x.ms = src == 'Z' || src == '-' ? 0 : millis() - actT0;
  if (x.ms) rtcT.first = x.ms;
  Serial.printf("[tasten] Wirkung: %c/%c/%c/%c nach %lu ms\n", x.a, x.how, x.src, x.kind, (unsigned long)x.ms);
  curAct = -1;
}
// X-Acts: nur abgeschlossene Einträge (der laufende kommt beim nächsten Abruf), dazu verworfene Drücke
String actsHeader() {
  uint8_t full = 0, bounce = 0;
  hw::takeRejects(full, bounce);
  if (full) actAdd('N', 'D', '-', full, -1, -1);
  if (bounce) actAdd('N', 'B', '-', bounce, -1, -1);
  String out;
  for (int i = 0; i < rtcActN; i++) {
    Act &x = rtcActs[i];
    if (i == curAct) continue;
    if (out.length()) out += ',';
    out += String(x.a) + "/" + x.how + "/" + x.src + "/" + x.ms + "/" + x.l1 + "/" + x.l2 + "/" + x.kind;  // 7. Feld ab 1.7.0
    x.sent = 1;
  }
  return out;
}
// nach einem erfolgreichen Abruf: gesendete Einträge entfernen
void actsSent() {
  int j = 0;
  for (int i = 0; i < rtcActN; i++) {
    if (rtcActs[i].sent && i != curAct) continue;
    if (i == curAct) curAct = j;
    rtcActs[j++] = rtcActs[i];
  }
  rtcActN = (uint8_t)j;
}

uint32_t nowSecs() { return (uint32_t)time(nullptr); }

// ---------------------------------------------------------------- Uhr-Felder ohne WLAN (ab 1.6.0)
// Uhrzeit nach dem Server (X-Now); die Systemzeit läuft im Tiefschlaf weiter
uint32_t epochNow() { return (uint32_t)((int64_t)time(nullptr) + rtcEpochOff); }
// Uhr-Feld der Seite (nur Seiten selbst, keine Unterseiten); nullptr = keins
const api::Field *fieldOf(int key) {
  const int p = cache::pageOf(key);
  if (cache::subOf(key) != 0 || p < 1 || p > WIBO_CACHE_MAX_PAGES) return nullptr;
  return &rtcFld[p - 1];
}
// kein Zustandsfeld auf dieser Seite (Tastenschild unten links)?
bool noStatusField(int key) {
  const api::Field *f = fieldOf(key);
  return f && f->ns;
}
bool partialOk();
// zählt die Firmware auf dieser Seite eine Uhr weiter? (Uhrzeit bekannt, Teilaktualisierung an, nicht zu kalt)
bool clockOn(int key) {
  const api::Field *f = fieldOf(key);
  return f && f->k && rtcEpochOk && partialOk();
}
// Text des Uhr-Felds jetzt; false = nichts zu zeichnen (Countdown ab einer Stunde, großer Countdown ab 100 Stunden: Text des
// Servers bleibt)
bool clockText(const api::Field &f, char *out, size_t n) {
  static const char *kDays[] = {"So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"};
  const int64_t now = epochNow();
  if (f.k == 1) {
    const int64_t loc = now + f.t;
    const int d = (int)((loc / 86400 + 4) % 7), m = (int)((loc / 60) % 1440);
    snprintf(out, n, "%s %02d:%02d", kDays[d], m / 60, m % 60);
    return true;
  }
  const int64_t rem = (int64_t)f.t - now;
  if (f.k == 3) {  // ab 1.9.0: großer Countdown „H:MM“ (Minuten aufgerundet wie beim Server, eink/actpages.js cgText)
    const int64_t mins = rem <= 0 ? 0 : (rem + 59) / 60;
    if (mins > 99 * 60 + 59) return false;
    snprintf(out, n, "%d:%02d", (int)(mins / 60), (int)(mins % 60));
    return true;
  }
  if (rem <= 0) {  // vorbei: Feld leeren (der Server zeichnet es dann auch nicht mehr)
    out[0] = 0;
    return true;
  }
  const int64_t mins = (rem + 59) / 60;
  if (mins >= 60) return false;
  snprintf(out, n, "in %d Min.", (int)mins);
  return true;
}
// Uhr-Feld in ein Bild der Seite key einzeichnen (vor dem Zeichnen); merkt sich den Text
void stampClock(uint8_t *plane, int key) {
  if (!plane || !clockOn(key)) return;
  const api::Field &f = *fieldOf(key);
  char t[16];
  if (!clockText(f, t, sizeof(t))) return;
  screens::stampText(plane, f.x, f.y, f.w, f.h, f.s, f.f & 1, f.f & 2, t, f.f & 4);
  strlcpy(rtcClockTxt, t, sizeof(rtcClockTxt));
}
// ms bis zum nächsten Minutenwechsel (nach der Uhr des Servers)
uint32_t msToMinute() { return (uint32_t)(60 - epochNow() % 60) * 1000; }

// ab 1.6.0: Kälte nach der Temperatur des Akku-Messchips (BQ27220, liegt neben dem Display): unter WIBO_COLD_C10 (Zehntel °C)
// nur volle Bilder, unter WIBO_FROST_C10 Stufe 2 (Hinweis im Spiel). Den Temperaturfühler des Displays kann die Firmware nicht
// lesen (Lesen über die Datenleitung ist am X3 nicht verdrahtet). 1 °C Abstand beim Zurückschalten, damit es nicht pendelt.
void updateCold() {
  const hw::Fuel f = hw::fuel();
  if (!f.ok || f.temp10 <= -2000) return;  // ohne Messwert bleibt es beim letzten Stand
  const int t = f.temp10, hy = rtcCold ? 10 : 0;
  const uint8_t was = rtcCold;
  rtcCold = t < WIBO_FROST_C10 + hy ? 2 : t < WIBO_COLD_C10 + hy ? 1 : 0;
  if (rtcCold != was) {
    Serial.printf("[epd] Temperatur %d,%d °C – %s\n", t / 10, abs(t % 10), rtcCold ? "nur volle Bilder" : "Teilbilder wieder erlaubt");
    if (rtcCold) rtcNeedFull = true;
  }
}

// ab 1.7.0: schnelles Blättern eingeschaltet (eingebaut und im Spiel an)
bool fastOn() { return WIBO_FAST && cfg.fast; }

// Teilaktualisierung möglich? (im Spiel eingeschaltet, Zwischenspeicher, nicht gestört). Ab 1.7.0 auch mit schnellem Blättern
// allein – beide brauchen das angezeigte Bild zum Vergleich
bool partialOk() {
#if WIBO_PARTIAL
  return (cfg.partial || fastOn()) && useCache && !rtcPartialBad && rtcCold == 0;  // ab 1.6.0: bei Kälte nur volle Bilder
#else
  return false;
#endif
}

// ---------------------------------------------------------------- SPI-Takt (ab 1.7.0)
// X-Spi: Takt in MHz, bei 10 MHz mit Grund (c beim Bauen festgelegt, s im Spiel auf sicher, k kein BUSY, b BUSY-Zeit)
String spiText() {
  String t = String(epd::spiHz() / 1000000);
  if (epd::spiHz() < WIBO_SPI_HZ) t += !WIBO_SPI_AUTO ? "/c" : cfg.spiSafe ? "/s" : cfg.spiFall ? (cfg.spiWhy == 2 ? "/k" : "/b") : "";
  return t;
}
void applySpi() {
  const bool safe = !WIBO_SPI_AUTO || cfg.spiSafe || cfg.spiFall;
  epd::setSafeHz(WIBO_SPI_SAFE_HZ);
  epd::setSpiHz(safe ? WIBO_SPI_SAFE_HZ : WIBO_SPI_HZ);
  epd::setFastSwap(cfg.fastSwap);
  api::setSpi(spiText());
}
// Rückfall des Displaytreibers merken (NVS) – bleibt, bis im Spiel einmal „sicher“ und wieder „automatisch“ gewählt wird
void noteSpi() {
  const uint8_t why = epd::takeFallback();
  if (!why) return;
  cfg.setSpiFall(true, why);
  api::setSpi(spiText());
  Serial.printf("[epd] SPI-Rückfall gespeichert (%s) – ab jetzt %lu MHz\n", why == 2 ? "kein BUSY" : "BUSY-Zeitüberschreitung", (unsigned long)(epd::spiHz() / 1000000));
}

// ---------------------------------------------------------------- RAM-Puffer und Arbeit während BUSY (ab 1.7.0)
// angezeigtes Bild im RAM (spart das Lesen von /shown.bin vor jedem Vergleich und ist das „alte“ Bild der schnellen
// Wellenform) und die vorgeladene nächste Seite. Beides nur ohne WLAN und nur, wenn genug am Stück frei bleibt.
uint8_t *shownRam = nullptr;
uint8_t shownOrient = 0xFF;
// Vorab-Puffer im RAM (ab 1.7.0 nächste Seite, ab 1.8.0 auch die vorige): Bild, Schlüssel, ETag der Kopie
struct RamPage {
  uint8_t *buf = nullptr;
  int key = 0;
  char tag[48] = {0};
  void drop() {
    free(buf);
    buf = nullptr;
    key = 0;
  }
};
RamPage ramPg[2];  // [0] nächste, [1] vorige
int drawKey = 0;  // Seite, die gerade gezeichnet wird (Ausgang für das Vorladen)
// Aufträge für die BUSY-Phase des nächsten Bilds
const uint8_t *hookPlane = nullptr;  // gerade gesendetes Bild: als angezeigt merken
bool hookStore = false;              // dazu /shown.bin schreiben (übersteht den Tiefschlaf)
bool hookArmed = false;
bool hookNext = false;               // nächste Seite vorladen
struct NetJob {
  bool on = false;
  int cur = 0, pages = 0;
  bool subs = false;
} netJob;                            // Nachbarseiten über das Netz holen (nach einem Tastendruck mit Bild aus dem Netz)

bool heapFor(size_t n) { return ESP.getMaxAllocHeap() >= n + WIBO_PREFETCH_RESERVE; }
void dropNext() {
  for (RamPage &r : ramPg) r.drop();
}
// RAM-Puffer freigeben (vor dem WLAN: TLS braucht den Platz)
void releaseRam() {
  dropNext();
  free(shownRam);
  shownRam = nullptr;
  shownOrient = 0xFF;
}
void stepShort(int &page, int &sub, int dir, int n);
void prefetch(int cur, int pages, bool all, const char *wake, bool subs);

// nächste (wie „Weiter“ kurz) und ab 1.8.0 vorige Seite (wie „Zurück“ kurz) aus dem Zwischenspeicher in den RAM
void prefetchNext() {
  if (!WIBO_PREFETCH || !useCache || drawKey == 0 || WiFi.getMode() != WIFI_OFF) return;
  int want[2] = {0, 0};
  for (int i = 0; i < (WIBO_PREFETCH_PREV ? 2 : 1); i++) {
    int p = cache::pageOf(drawKey), sb = cache::subOf(drawKey);
    stepShort(p, sb, i == 0 ? 1 : -1, max(1, rtcPages));
    want[i] = cache::key(p, sb);
  }
  // Puffer, die nicht mehr passen, zuerst frei machen (Platz für die neuen); passende behalten
  for (int i = 0; i < 2; i++)
    if (ramPg[i].buf && (ramPg[i].key != want[i] || want[i] == drawKey)) ramPg[i].drop();
  for (int i = 0; i < 2; i++) {
    const int k = want[i];
    if (!k || k == drawKey || ramPg[i].buf || (i == 1 && k == want[0])) continue;
    if (!heapFor(EPD_PLANE)) {
      if (rtcVs < 65535) rtcVs++;
      Serial.printf("[speicher] Vorladen ausgelassen: %u Byte am Stück frei\n", (unsigned)ESP.getMaxAllocHeap());
      return;
    }
    cache::Meta m;
    uint8_t *b = cache::load(k, &m);
    if (!b) continue;
    if (m.orient != epd::orient()) {
      free(b);
      continue;
    }
    ramPg[i].buf = b;
    ramPg[i].key = k;
    strlcpy(ramPg[i].tag, m.etag, sizeof(ramPg[i].tag));
    Serial.printf("[speicher] Seite %d.%d vorgeladen (%s)\n", cache::pageOf(k), cache::subOf(k), i == 0 ? "nächste" : "vorige");
  }
}

void runNetJob(bool inHook) {
  if (!netJob.on) return;
  if (WiFi.status() != WL_CONNECTED) {
    netJob.on = false;
    return;
  }
  // Puffer für ein gepacktes Bild (52 KB) muss neben TLS und dem gerade gezeichneten Bild Platz haben
  if (ESP.getMaxAllocHeap() < EPD_PLANE + 20 * 1024) releaseRam();
  if (inHook && ESP.getMaxAllocHeap() < EPD_PLANE + 20 * 1024) return;  // nach dem Zeichnen (Bild dann frei)
  netJob.on = false;
  const uint32_t t0 = millis();
  prefetch(netJob.cur, netJob.pages, false, "button", netJob.subs);
  Serial.printf("[zeit] Nachbarseiten %s: %lu ms\n", inHook ? "während des Zeichnens" : "nach dem Zeichnen", (unsigned long)(millis() - t0));
}

// Arbeit während BUSY (epd::setBusyHook): die Ebenen sind gesendet, das Display zeichnet noch
void busyWork() {
  if (!hookArmed) return;
  hookArmed = false;
  hw::cpuBoost(true);
  if (hookPlane) {
    if (!shownRam && heapFor(EPD_PLANE) && (WiFi.getMode() == WIFI_OFF || ESP.getFreeHeap() >= 3 * EPD_PLANE + 64 * 1024))
      shownRam = (uint8_t *)malloc(EPD_PLANE);
    if (shownRam) {
      memcpy(shownRam, hookPlane, EPD_PLANE);
      shownOrient = epd::orient();
    }
    if (hookStore) cache::storeShown(hookPlane, epd::orient());
    hookPlane = nullptr;
  }
  if (hookNext) {
    hookNext = false;
    prefetchNext();
  }
  runNetJob(true);
}
void armHook(const uint8_t *plane, bool store, bool next) {
  hookPlane = plane;
  hookStore = store;
  hookNext = next;
  hookArmed = true;
  epd::setBusyHook(busyWork);
}
// nach dem Zeichnen: lief der Hook nicht (kein BUSY), die Arbeit jetzt erledigen
void hookDone() {
  epd::setBusyHook(nullptr);
  busyWork();
}

// Das Display zeigt etwas anderes (Hinweis, Fehler, Anleitung): nächste Seite sicher neu zeichnen
void forgetShown() {
  rtcShown = 0;
  rtcShownTag[0] = 0;
  rtcNeedFull = true;  // das Display zeigt nicht mehr das gemerkte Bild: nächstes Bild voll zeichnen
  fieldShown = false;
  rtcClockTxt[0] = 0;
  shownOrient = 0xFF;  // ab 1.7.0: die Kopie im RAM gilt nicht mehr
}

// Bild zeichnen: voll – oder (Versuch, im Spiel eingeschaltet) nur den geänderten Bereich gegenüber dem angezeigten Bild.
// fieldOnly (ab 1.3.2, Zustandsfeld/Ladehinweis): nur per Teilaktualisierung, sonst gar nicht (nie ein zusätzliches Vollbild).
// Ab 1.7.0: Bänder statt eines Rechtecks (mehrere Fenster), schnelle Wellenform für Seitenwechsel (diff::plan), Vergleich mit
// dem angezeigten Bild im RAM, Arbeit während BUSY. false = nicht gezeichnet
bool drawPlane(const uint8_t *plane, bool fieldOnly = false) {
  const uint32_t t0 = millis();
  hw::cpuBoost(true);
  bool done = false;
  diff::Mode mode = diff::FULL;
  lastKind = '-';
  const bool keep = useCache && !rtcPartialBad && (cfg.partial || fastOn());  // angezeigtes Bild merken (für den nächsten Vergleich)
  const bool next = awakeUser && !fieldOnly;                                   // nächste Seite vorladen
  uint32_t pct = 0;
#if WIBO_PARTIAL
  // ab 1.4.0: volles Bild auch spätestens alle cfg.fullMin Minuten (gegen Geisterbilder)
  const bool fullDue = !rtcLastFull || (cfg.fullMin > 0 && nowSecs() - rtcLastFull >= (uint32_t)cfg.fullMin * 60);
  diff::Result r;
  bool have = false;
  const uint8_t *old = nullptr;
  if (partialOk() && !fullDue && !rtcNeedFull) {
    // angezeigtes Bild: aus dem RAM, sonst aus dem Flash in den RAM (bleibt dort), sonst Zeile für Zeile aus dem Flash
    if (!(shownRam && shownOrient == epd::orient()) && heapFor(EPD_PLANE) && (WiFi.getMode() == WIFI_OFF || ESP.getFreeHeap() >= 3 * EPD_PLANE + 64 * 1024)) {
      free(shownRam);
      shownRam = cache::loadShown(epd::orient());
      shownOrient = shownRam ? epd::orient() : 0xFF;
    }
    if (shownRam && shownOrient == epd::orient()) {
      old = shownRam;
      diff::compare(old, plane, EPD_ROW, EPD_H, WIBO_WIN_GAP_ROWS, WIBO_WIN_MAX, r);
      have = true;
    } else have = cache::diffShown(plane, epd::orient(), r, WIBO_WIN_GAP_ROWS, WIBO_WIN_MAX);
  }
  if (have && r.empty()) {
    Serial.println("[epd] Bild unverändert – nichts zu zeichnen");
    rtcNeedFull = false;
    rtcT.draw = millis() - t0;
    hw::cpuBoost(false);
    return true;
  }
  if (have) {
    diff::Policy pol;
    pol.total = (uint32_t)EPD_W * EPD_H;
    pol.partial = cfg.partial;
    // schnelle Wellenform nur, wenn jemand blättert (Tastendruck), und nur mit dem ganzen alten Bild im RAM
    pol.fast = fastOn() && awakeUser && old != nullptr;
    pol.fieldOnly = fieldOnly;
    pol.partialN = rtcPartialN;
    pol.partialMax = cfg.fullEvery;
    pol.fastN = rtcFastN;
    pol.fastMax = cfg.fastEvery;
    pol.winMaxPct = WIBO_PARTIAL_MAX_PCT;
    pol.fastMaxPct = WIBO_FAST_MAX_PCT;
    pol.ghost = rtcGhost;
    pol.ghostMax = WIBO_FAST_GHOST_PCT;
    mode = diff::plan(r, pol);
    pct = diff::changedPct(r, pol.total);
  }
  if (fieldOnly && mode != diff::WINDOWS && mode != diff::FAST_WINDOWS) {
    hw::cpuBoost(false);
    return false;  // Feld nicht als Teilbild möglich: lieber nichts als ein Vollbild
  }
  if (mode != diff::FULL) {
    epd::Rect wins[diff::kMaxBands];
    for (int i = 0; i < r.n; i++) {
      wins[i].x0 = r.b[i].x0;
      wins[i].y0 = r.b[i].y0;
      wins[i].x1 = r.b[i].x1;
      wins[i].y1 = r.b[i].y1;
    }
    armHook(plane, keep, next);
    const bool fast = mode == diff::FAST || mode == diff::FAST_WINDOWS;
    const bool ok = mode == diff::FAST ? epd::showFast(old, plane, nullptr, 0) : fast ? epd::showFast(old, plane, wins, r.n) : epd::showBwWindows(plane, wins, r.n);
    hookDone();
    const uint32_t ms = millis() - t0 - epd::lastHookMs();
    if (ok) {
      done = true;
      if (fast) rtcGhost = (uint16_t)min<uint32_t>(65535, rtcGhost + pct);
      if (mode == diff::FAST) {
        rtcFastN++;
        if (rtcSq < 65535) rtcSq++;
        rtcSd = (uint16_t)min<uint32_t>(ms, 60000);
        lastKind = 's';
      } else {
        rtcPartialN++;
        if (rtcPq < 65535) rtcPq++;
        rtcPd = (uint16_t)min<uint32_t>(ms, 60000);
        rtcWk = (uint8_t)r.n;
        lastKind = 't';
      }
      Serial.printf("[epd] %s: %d Fenster, %lu %% der Pixel geändert, %lu ms\n", diff::modeName(mode), mode == diff::FAST ? 0 : r.n, (unsigned long)pct,
                    (unsigned long)ms);
    } else if (const uint8_t fb = epd::takeFallback()) {
      // Störung mit 20 MHz: der Treiber ist schon auf 10 MHz – merken und voll zeichnen, Teilbilder bleiben erlaubt
      cfg.setSpiFall(true, fb);
      api::setSpi(spiText());
      Serial.println("[epd] Teilbild bei 20 MHz gestört – voll mit 10 MHz");
    } else {
      Serial.println("[epd] Teilaktualisierung misslungen – bis zum nächsten Neustart nur volle Bilder");
      rtcPartialBad = true;
    }
  }
#else
  if (fieldOnly) return false;
#endif
  if (!done && fieldOnly) {
    hw::cpuBoost(false);
    return false;  // Feld nicht als Teilbild möglich: lieber nichts als ein Vollbild
  }
  if (!done) {
    armHook(plane, keep && !rtcPartialBad, next);
    epd::showBw(plane);
    hookDone();
    noteSpi();
    rtcPartialN = 0;
    rtcFastN = 0;
    rtcGhost = 0;
    rtcLastFull = nowSecs();
    if (!rtcLastFull) rtcLastFull = 1;
    rtcFd = (uint16_t)min<uint32_t>(millis() - t0 - epd::lastHookMs(), 60000);
    lastKind = 'v';
  }
  rtcNeedFull = false;
  rtcTx = (uint16_t)min<uint32_t>(epd::lastTxMs(), 60000);
  rtcBz = (uint16_t)min<uint32_t>(epd::lastBusyMs(), 60000);
  rtcT.draw = millis() - t0 - epd::lastHookMs();
  Serial.printf("[zeit] Bild %s: Übertragung %lu ms (SPI %lu MHz), BUSY %lu ms, nebenher %lu ms\n", lastKind == 'v' ? "voll" : lastKind == 's' ? "schnell" : "Teilbild",
                (unsigned long)epd::lastTxMs(), (unsigned long)(epd::spiHz() / 1000000), (unsigned long)epd::lastBusyMs(), (unsigned long)epd::lastHookMs());
  hw::cpuBoost(false);
  return true;
}

// ab 1.5.0: Aktion zum langen Druck auf eine Seitentaste (nicht Einschaltknopf, nicht „Neu laden“, nur auf der Seite selbst):
// „Weiter“ = n, „Zurück“ = p, „Zurück“ 2,5 s = e (fehlt e, dann p). Format „nonce/n/p/e“, „-“ = keine. false = keine Aktion
bool actFor(int page, int sub, hw::Press pr, hw::Button b, String &id, String &nonce) {
  if ((pr != hw::LONG && pr != hw::LONG2) || b == hw::RELOAD || hw::lastWasPower() || sub != 0 || rtcRest) return false;
  if (page < 1 || page > WIBO_CACHE_MAX_PAGES || !rtcAct[page - 1][0]) return false;
  String parts[4];
  const String tok = rtcAct[page - 1];
  int from = 0;
  for (int i = 0; i < 4; i++) {
    const int to = tok.indexOf('/', from);
    parts[i] = to < 0 ? tok.substring(from) : tok.substring(from, to);
    if (to < 0) break;
    from = to + 1;
  }
  if (parts[0].length() != 12) return false;
  String pick = b == hw::NEXT ? parts[1] : pr == hw::LONG2 && parts[3].length() && parts[3] != "-" ? parts[3] : parts[2];
  if (!pick.length() || pick == "-") return false;
  id = pick;
  nonce = parts[0];
  return true;
}

void dropCache(int keep = 0) {
  for (int p = 1; p <= WIBO_CACHE_MAX_PAGES; p++) {
    if (p != keep) rtcCacheAt[p - 1] = 0;
    for (int k = 1; k <= WIBO_SUB_MAX; k++)
      if (cache::key(p, k) != keep) rtcSubAt[p - 1][k - 1] = 0;
  }
  if (!useCache) return;
  cache::wipe(keep);  // ab 1.3.2: die gerade geholte Seite bleibt liegen, ohne sie neu zu schreiben
}

// ab 1.4.0: Seiten und Unterseiten über einen Schlüssel (cache::key: Seite | Unterseite << 8; Unterseite 0 = die Seite)
bool keyOk(int k) {
  return cache::pageOf(k) >= 1 && cache::pageOf(k) <= WIBO_CACHE_MAX_PAGES && cache::subOf(k) >= 0 && cache::subOf(k) <= WIBO_SUB_MAX;
}
// wann die Kopie zuletzt geholt bzw. bestätigt wurde (RTC)
uint32_t &cacheAt(int k) {
  static uint32_t none = 0;
  if (!keyOk(k)) return none = 0;
  const int p = cache::pageOf(k), sub = cache::subOf(k);
  return sub ? rtcSubAt[p - 1][sub - 1] : rtcCacheAt[p - 1];
}
// Zahl der Unterseiten einer Seite (0 = keine oder ältere Server)
int subsOf(int page) { return page >= 1 && page <= WIBO_CACHE_MAX_PAGES ? min<int>(rtcSubs[page - 1], WIBO_SUB_MAX) : 0; }

// ab 1.8.0: Gültigkeit einer Kopie vom Server (Sekunden + 1, 0 = unbekannt)
uint32_t &ttlOf(int k) {
  static uint32_t none = 0;
  if (!keyOk(k)) return none = 0;
  return rtcTtl[cache::pageOf(k) - 1][cache::subOf(k)];
}
// Kopie geholt oder bestätigt (304): Zeit und Gültigkeit merken (ttl -1 = Server ohne Angabe)
void confirmed(int k, int ttl) {
  if (!keyOk(k)) return;
  cacheAt(k) = nowSecs();
  ttlOf(k) = ttl >= 0 ? (uint32_t)ttl + 1 : 0;
}

// gilt die Kopie einer Seite im Flash noch als frisch? Ab 1.8.0 so lange, wie der Server sagt (X-Ttl, je Seite: statische
// Seiten bis Mitternacht, live-Seiten 2 × ihr Takt); ohne Angabe wie bisher höchstens 2 × Takt alt, mindestens
// WIBO_CACHE_MIN_AGE_S
bool fresh(int page) {
  if (!useCache || !keyOk(page)) return false;
  const uint32_t at = cacheAt(page), now = nowSecs(), t = ttlOf(page);
  const uint32_t limit = t ? t - 1 : max<uint32_t>(WIBO_CACHE_MIN_AGE_S, 2 * rtcTakt);
  if (!at || now < at || now - at > limit) return false;
  cache::Meta m;
  return cache::meta(page, m) && m.orient == epd::orient();
}

// ab 1.3.2: gibt es irgendeine gültige Kopie der Seite (auch eine ältere)? Mit WIBO_CACHE_STALE_MAX_S > 0 nur bis zu diesem
// Alter (unbekanntes Alter, z. B. nach einem Neustart, zählt dann nicht)
bool showable(int page) {
  if (!useCache || !keyOk(page)) return false;
  if (WIBO_CACHE_STALE_MAX_S > 0) {
    const uint32_t at = cacheAt(page), now = nowSecs();
    if (!at || now < at || now - at > (uint32_t)WIBO_CACHE_STALE_MAX_S) return false;
  }
  cache::Meta m;
  return cache::meta(page, m) && m.orient == epd::orient();
}

// ETag für den Abruf einer Seite: mit Zwischenspeicher der der Kopie im Flash, sonst der des angezeigten Bilds
String tagFor(int page) {
  if (useCache) {
    cache::Meta m;
    return cache::meta(page, m) && m.orient == epd::orient() ? String(m.etag) : String();
  }
  return rtcShown == page ? String(rtcShownTag) : String();
}

void markShown(int page, const String &tag) {
  rtcShown = page;
  strlcpy(rtcShownTag, tag.c_str(), sizeof(rtcShownTag));
}

// Seite aus dem Flash zeichnen. Ab 1.3.2 mit „Tasten bereit“ im Zustandsfeld, wenn jemand das Gerät bedient und die
// Teilaktualisierung an ist (sonst bleibt das „Schläft · Einschaltknopf“ des Servers stehen)
bool drawCached(int page) {
  const uint32_t t0 = millis();
  cache::Meta m;
  uint8_t *plane = nullptr;
  // ab 1.7.0: schon vorgeladen (während des letzten Zeichnens)? Dann nur den Kopf prüfen (gleicher Stand im Flash)
  lastFromNext = false;
  for (RamPage &r : ramPg) {
    if (plane || !r.buf || r.key != page) continue;
    if (cache::meta(page, m) && !strcmp(m.etag, r.tag) && m.orient == epd::orient()) {
      plane = r.buf;
      r.buf = nullptr;
      r.key = 0;
      lastFromNext = true;
      if (rtcVh < 65535) rtcVh++;
    } else r.drop();  // Kopie hat sich inzwischen geändert
  }
  if (!plane) {
    hw::cpuBoost(true);  // ab 1.7.0: Lesen und Prüfsumme mit vollem Takt
    plane = cache::load(page, &m);
  }
  if (!plane) return false;
  const uint32_t t1 = millis();
  drawKey = page;
  const bool field = awakeUser && partialOk() && !noStatusField(page);
  if (field) screens::stampField(plane, "Tasten bereit");
  stampClock(plane, page);  // ab 1.6.0
  drawPlane(plane);
  fieldShown = field;
  free(plane);
  Serial.printf("[zeit] Seite %d.%d aus dem %s: lesen %lu ms, zeichnen %lu ms\n", cache::pageOf(page), cache::subOf(page), lastFromNext ? "Vorab-Puffer" : "Flash",
                (unsigned long)(t1 - t0), (unsigned long)(millis() - t1));
  markShown(page, String(m.etag));
  return true;
}
uint32_t sinceInput() { return (uint32_t)(time(nullptr) - rtcLastInput); }
// ab 1.4.0: seit dem letzten Tastendruck oder Sprung des Servers (für „zurück nach …“)
uint32_t sinceHold() { return (uint32_t)(time(nullptr) - max(rtcLastInput, rtcJumpAt)); }
// Seite für „zurück nach …“ (Tageszeit-Profil vom Server, sonst 1)
int homePage() { return cfg.homePage >= 1 && cfg.homePage <= max(1, rtcPages) ? cfg.homePage : 1; }

uint32_t kickT0 = 0;  // ab 1.3.2: Schnellstart im Hintergrund angestoßen (millis, 0 = nein)
int kickNet = -1;
uint32_t radioAt = 0;  // ab 1.7.0: WLAN seit (millis, 0 = aus) – X-Diag wo

// ab 1.7.0: WLAN geht an – Zeit messen; tls = gleich folgt eine Verbindung zum Server: RAM-Puffer frei machen (die vorgeladene
// Seite immer, das angezeigte Bild nur, wenn neben WLAN, TLS und einem Bild nicht reichlich Platz bleibt). Der Schnellstart im
// Hintergrund (wifiKick) lässt die Puffer stehen – die Seite aus dem Flash wird ja gerade daraus gezeichnet.
void radioOn(bool tls = true) {
  if (tls) {
    dropNext();
    if (ESP.getFreeHeap() < 3 * EPD_PLANE + 64 * 1024) releaseRam();
  }
  if (!radioAt) radioAt = max<uint32_t>(1, millis());
  hw::setLowPower(false);
}

// WLAN ganz aus (Funk spart am meisten), CPU herunter
void radioOff() {
  kickT0 = 0;
  netJob.on = false;
  api::disconnect();
  if (WiFi.getMode() != WIFI_OFF) {
    WiFi.disconnect(true);
    WiFi.mode(WIFI_OFF);
    Serial.println("[wlan] aus");
  }
  if (radioAt) {
    rtcWo = millis() - radioAt;
    radioAt = 0;
    Serial.printf("[zeit] WLAN an insgesamt %lu ms\n", (unsigned long)rtcWo);
  }
  hw::setLowPower(true);
}

// ab 1.3.2: Zustandsfeld vor dem Tiefschlaf zurück auf „Schläft · Einschaltknopf“ (sauberes Bild der Seite aus dem Flash,
// nur das Feld per Teilaktualisierung). Geht das nicht, bleibt „Tasten bereit“ stehen – kein zusätzliches Vollbild.
void fieldSleep() {
  if (!fieldShown || rtcShown < 1) return;
  fieldShown = false;
  uint8_t *plane = cache::load(rtcShown);
  if (!plane) return;
  hw::setLowPower(true);
  stampClock(plane, rtcShown);
  if (drawPlane(plane, true)) Serial.println("[epd] Zustandsfeld: schläft");
  free(plane);
}

// ab 1.3.2: angezeigte Seite unverändert, aber jemand bedient das Gerät → nur das Zustandsfeld auf „Tasten bereit“
void fieldAwake() {
  if (fieldShown || !awakeUser || rtcShown < 1 || !partialOk() || noStatusField(rtcShown)) return;
  uint8_t *plane = cache::load(rtcShown);
  if (!plane) return;
  screens::stampField(plane, "Tasten bereit");
  stampClock(plane, rtcShown);
  if (drawPlane(plane, true)) {
    fieldShown = true;
    Serial.println("[epd] Zustandsfeld: Tasten bereit");
  }
  free(plane);
}

// ab 1.3.2: Seite liegt nicht im Flash – sofortige Rückmeldung „lädt Seite N ...“ im Zustandsfeld des angezeigten Bilds,
// nur per Teilaktualisierung (sonst nichts)
void loadingHint(int page) {
  if (rtcShown < 1 || !partialOk() || noStatusField(rtcShown)) return;
  // ab 1.7.0: Kopie des angezeigten Bilds aus dem RAM, sonst aus dem Flash
  uint8_t *plane = nullptr;
  if (shownRam && shownOrient == epd::orient() && (plane = (uint8_t *)malloc(EPD_PLANE))) memcpy(plane, shownRam, EPD_PLANE);
  else plane = cache::loadShown(epd::orient());
  if (!plane) return;
  const int sub = cache::subOf(page);
  screens::stampField(plane, (sub ? String("lädt Eintrag ") + sub + " ..." : String("lädt Seite ") + cache::pageOf(page) + " ...").c_str());
  if (drawPlane(plane, true)) {
    fieldShown = false;  // das Feld zeigt den Hinweis; das neue Bild bringt das Zustandsfeld mit
    Serial.printf("[epd] Hinweis: lädt Seite %d.%d\n", cache::pageOf(page), sub);
  }
  free(plane);
}

// ab 1.6.0: Uhr-Feld der angezeigten Seite nachzeichnen, wenn sich sein Text geändert hat (Teilbild aus dem Flash, ohne WLAN)
void tickClock() {
  if (rtcShown < 1 || !clockOn(rtcShown)) return;
  char t[16];
  if (!clockText(*fieldOf(rtcShown), t, sizeof(t)) || !strcmp(t, rtcClockTxt)) return;
  if (drawCached(rtcShown)) {
    if (rtcTicks < 65535) rtcTicks++;
    Serial.printf("[uhr] %s\n", t);
  }
}
// Wachzeit mit Uhr: bis zu ms auf eine Taste warten, dabei zu jedem Minutenwechsel das Uhr-Feld nachzeichnen
hw::Press waitClock(uint32_t ms, hw::Button &b) {
  const uint32_t t0 = millis();
  for (;;) {
    const uint32_t used = millis() - t0, left = used >= ms ? 0 : ms - used;
    const uint32_t step = clockOn(rtcShown) ? min<uint32_t>(left, msToMinute() + 300) : left;
    const hw::Press pr = hw::waitPress(step, b);
    if (pr != hw::NO_PRESS || millis() - t0 >= ms) return pr;
    tickClock();
  }
}
// am Netzteil mit Uhr-Feld: höchstens bis zum nächsten Minutenwechsel schlafen (Wecker nur für die Uhr)
uint32_t clockSleep(uint32_t s) {
  rtcTickWake = false;
  if (rtcRest || rtcShown < 1 || !clockOn(rtcShown) || !hw::charging()) return s;
  const uint32_t m = msToMinute() / 1000 + 1;
  if (m >= s) return s;
  rtcTickWake = true;
  return m;
}

[[noreturn]] void sleepFor(uint32_t seconds) {
  fieldSleep();
  radioOff();
  noteSpi();  // ab 1.7.0: Rückfall bei einem lokalen Bildschirm (Hinweis, Fehler) merken
  rtcT.awake = millis();
  cache::sleep();  // ab 1.8.0: SD-Karte abmelden (falls eingebunden)
  hw::deepSleep(seconds);
}

// nach Fehlern seltener versuchen: 1, 2, 4 … höchstens 60 Minuten
[[noreturn]] void sleepBackoff() {
  uint32_t s = 60u << min<uint8_t>(rtcFails, 6);
  sleepFor(min<uint32_t>(s, 3600));
}

// „Stand vor 12 Min.“
String ageText(uint32_t s) {
  if (s < 120) return "1 Min.";
  if (s < 5400) return String(s / 60) + " Min.";
  if (s < 172800) return String((s + 1800) / 3600) + " Std.";
  return String(s / 86400) + " Tagen";
}

// ab 1.3.2: Seite aus dem Flash mit dezentem Hinweis unten („Offline - Stand vor …“) statt eines Fehlerbilds; false = keine Kopie
bool drawStamped(int page, const char *why) {
  if (!useCache || !keyOk(page)) return false;
  cache::Meta m;
  uint8_t *plane = cache::load(page, &m);
  if (!plane || m.orient != epd::orient()) {
    free(plane);
    return false;
  }
  String t = why;
  const uint32_t at = cacheAt(page), now = (uint32_t)time(nullptr);
  if (at && now >= at) t += String(" - Stand vor ") + ageText(now - at);
  // ab 1.8.0: Alter aus der Kopie selbst (Uhrzeit des Servers beim Speichern), etwa nach einem Neustart
  else if (m.at && rtcEpochOk && epochNow() >= m.at) t += String(" - Stand vor ") + ageText(epochNow() - m.at);
  screens::stampNote(plane, t.c_str());
  drawKey = page;
  drawPlane(plane);
  free(plane);
  fieldShown = false;
  rtcShown = page;
  rtcShownTag[0] = 0;  // mit Hinweis: der nächste erfolgreiche Abruf zeichnet die Seite sauber neu
  Serial.printf("[seite] Seite %d aus dem Flash mit Hinweis \"%s\"\n", page, t.c_str());
  return true;
}

// Fehlschlag zählen; ab dem zweiten am Stück (oder sofort, wenn jemand wartet) Hinweis zeigen. Ab 1.3.2 bevorzugt die Seite
// aus dem Flash mit „Offline“-Hinweis, nur ohne Kopie das Fehlerbild.
void failed(void (*show)(), int page = 0, bool now = false) {
  if (rtcFails < 250) rtcFails++;
  if ((rtcFails >= 2 || now) && !rtcErrorShown) {
    if (!drawStamped(page, "Offline")) {
      show();
      forgetShown();  // nach dem Fehlerbild die nächste Seite sicher neu zeichnen
    }
    rtcErrorShown = true;
  }
}

const char *wifiStatus(wl_status_t st) {
  switch (st) {
    case WL_CONNECTED: return "verbunden";
    case WL_NO_SSID_AVAIL: return "Netz nicht gefunden";
    case WL_CONNECT_FAILED: return "abgelehnt (Passwort?)";
    case WL_CONNECTION_LOST: return "Verbindung verloren";
    case WL_DISCONNECTED: return "keine Antwort";
    default: return "unbekannt";
  }
}

// auf die Verbindung warten (begin() lief schon, seit t0). Ab 1.3.2 werden Tastendrücke dabei gemerkt (vorher gingen sie
// während des Verbindens verloren).
bool waitJoin(const WifiNet &n, uint32_t t0, uint32_t timeoutMs) {
  wl_status_t st = WiFi.status();
  while (millis() - t0 < timeoutMs) {
    st = WiFi.status();
    if (st == WL_CONNECTED) break;
    // eindeutige Absage erst nach einer Weile werten (direkt nach begin() kann noch der alte Zustand stehen)
    if (millis() - t0 > 1500 && (st == WL_CONNECT_FAILED || st == WL_NO_SSID_AVAIL)) break;
    hw::poll();
    delay(10);  // ab 1.7.0: alle 10 ms nachsehen (vorher 50 ms) – die Verbindung wird früher bemerkt
  }
  if (st == WL_CONNECTED) {
    Serial.printf("[wlan] verbunden mit \"%s\" nach %lu ms, Signal %d dBm, Kanal %d, IP %s\n", n.ssid.c_str(),
                  (unsigned long)(millis() - t0), WiFi.RSSI(), WiFi.channel(), WiFi.localIP().toString().c_str());
    // ab 1.6.0: Adresse aus dem DHCP für das nächste Aufwachen merken (gilt für dieses Netz und diesen Zugangspunkt)
    const bool same = !strcmp(rtcSsid, n.ssid.c_str()) && !memcmp(rtcBssid, WiFi.BSSID(), sizeof(rtcBssid));
    strlcpy(rtcSsid, n.ssid.c_str(), sizeof(rtcSsid));
    memcpy(rtcBssid, WiFi.BSSID(), sizeof(rtcBssid));
    rtcChannel = (uint8_t)WiFi.channel();
    if (rtcNetMode != 1 || !same) {
      rtcLease = Lease{(uint32_t)WiFi.localIP(), (uint32_t)WiFi.gatewayIP(), (uint32_t)WiFi.subnetMask(), (uint32_t)WiFi.dnsIP(0),
                       (uint32_t)WiFi.dnsIP(1), max<uint32_t>(1, nowSecs())};
      if (!rtcLease.ip || !rtcLease.gw || !rtcLease.mask) rtcLease.at = 0;
    }
    return true;
  }
  Serial.printf("[wlan] \"%s\": %s nach %lu ms\n", n.ssid.c_str(), wifiStatus(st), (unsigned long)(millis() - t0));
  return false;
}

// WLAN-Grundeinstellung. Ab 1.3.2 ohne Stromsparpausen des Funks (WIBO_WIFI_NO_PS): sonst schläft der Funk zwischen den
// Beacons, und jede Antwort des Servers wartet bis zum nächsten Aufwachen – das Laden dauert länger, als es Strom spart.
void wifiPrep() {
  WiFi.persistent(false);  // Zugangsdaten nicht zusätzlich in den WLAN-Speicher des Chips schreiben (Flash schonen)
  WiFi.mode(WIFI_STA);
  WiFi.setHostname("wibosim-monitor");
#if WIBO_WIFI_NO_PS
  WiFi.setSleep(false);
#endif
}

// ab 1.6.0: gespeicherte Adresse (DHCP spart beim Schnellstart oft eine Sekunde) – nur für das zuletzt genutzte Netz, nicht
// älter als WIBO_LEASE_S; useLease = false: wieder DHCP
void netConfig(bool useLease) {
  const uint32_t now = nowSecs();
  const bool ok = useLease && WIBO_LEASE_S > 0 && rtcLease.at && now >= rtcLease.at && now - rtcLease.at < (uint32_t)WIBO_LEASE_S;
  if (ok) {
    WiFi.config(IPAddress(rtcLease.ip), IPAddress(rtcLease.gw), IPAddress(rtcLease.mask), IPAddress(rtcLease.dns1), IPAddress(rtcLease.dns2));
    rtcNetMode = 1;
    Serial.printf("[wlan] gespeicherte Adresse %s (ohne DHCP)\n", IPAddress(rtcLease.ip).toString().c_str());
  } else {
    WiFi.config(IPAddress((uint32_t)0), IPAddress((uint32_t)0), IPAddress((uint32_t)0));
    if (rtcNetMode == 1) rtcNetMode = 0;
  }
}
// gespeicherte Adresse verwerfen (ging nicht): beim nächsten Verbinden wieder DHCP
void dropLease() {
  rtcLease.at = 0;
  rtcNetMode = 2;
}

// eine Verbindung versuchen; channel/bssid optional (beschleunigt, wenn bekannt)
bool tryJoin(const WifiNet &n, int32_t channel, const uint8_t *bssid, uint32_t timeoutMs) {
  WiFi.disconnect();
  WiFi.begin(n.ssid.c_str(), n.pass.length() ? n.pass.c_str() : nullptr, channel, bssid);
  return waitJoin(n, millis(), timeoutMs);
}

// ab 1.3.2: Schnellstart (zuletzt genutztes Netz mit Kanal und Zugangspunkt) im Hintergrund anstoßen – das WLAN verbindet sich,
// während das Display eine Seite aus dem Flash zeichnet; connectWifi() wartet danach nur noch den Rest
void wifiKick() {
  if (kickT0 || WiFi.status() == WL_CONNECTED || !rtcChannel || !cfg.hasWifi()) return;
  const int last = cfg.find(String(rtcSsid));
  if (last < 0) return;
  radioOn(false);
  wifiPrep();
  netConfig(rtcNetMode != 2);
  const WifiNet &n = cfg.nets[last];
  WiFi.begin(n.ssid.c_str(), n.pass.length() ? n.pass.c_str() : nullptr, rtcChannel, rtcBssid);
  kickT0 = millis();
  if (!kickT0) kickT0 = 1;
  kickNet = last;
  Serial.printf("[wlan] Schnellstart mit \"%s\" (Kanal %d) im Hintergrund …\n", rtcSsid, rtcChannel);
}

enum class Net : uint8_t { OK, NONE_VISIBLE, FAILED };
String failedSsid;  // bei FAILED: stärkstes sichtbares bekanntes Netz

Net connectWifi() {
  Serial.printf("[wlan] %d WLAN%s gespeichert\n", cfg.netCount, cfg.netCount == 1 ? "" : "s");

  // 1. Schnellstart: zuletzt erfolgreiches Netz direkt (ohne Suche); ab 1.3.2 ggf. schon im Hintergrund angestoßen (wifiKick)
  if (kickT0 && kickNet >= 0 && kickNet < cfg.netCount) {
    const uint32_t t0 = kickT0;
    kickT0 = 0;
    if (waitJoin(cfg.nets[kickNet], t0, WIBO_WIFI_FAST_MS)) return Net::OK;
    rtcChannel = 0;  // beim nächsten Mal nicht wieder blind probieren
    if (rtcNetMode == 1) dropLease();
  } else {
    kickT0 = 0;
    wifiPrep();
    const int last = rtcChannel ? cfg.find(String(rtcSsid)) : -1;
    if (last >= 0) {
      Serial.printf("[wlan] Schnellstart mit \"%s\" (Kanal %d) …\n", rtcSsid, rtcChannel);
      netConfig(rtcNetMode != 2);
      if (tryJoin(cfg.nets[last], rtcChannel, rtcBssid, WIBO_WIFI_FAST_MS)) return Net::OK;
      rtcChannel = 0;  // beim nächsten Mal nicht wieder blind probieren
      if (rtcNetMode == 1) dropLease();
    }
  }
  netConfig(false);  // ab 1.6.0: Suche und andere Netze immer mit DHCP

  // 2. Suchen und unter den bekannten sichtbaren Netzen das stärkste nehmen. Ab 1.3.2 erst kurz je Kanal
  // (WIBO_WIFI_SCAN_MS), nur ohne bekanntes Netz noch einmal mit der üblichen Dauer (300 ms)
  struct Cand {
    int net, rssi;
    int32_t channel;
    uint8_t bssid[6];
  } cand[WIBO_MAX_WIFI];
  int nc = 0;
  for (int pass = 0; pass < 2 && !nc; pass++) {
    if (pass && WIBO_WIFI_SCAN_MS >= 300) break;
    const uint32_t scanMs = pass ? 300 : WIBO_WIFI_SCAN_MS;
    Serial.printf("[wlan] suche WLANs (%lu ms je Kanal) …\n", (unsigned long)scanMs);
    WiFi.disconnect();
    const uint32_t t0 = millis();
    const int found = WiFi.scanNetworks(false, false, false, scanMs);
    Serial.printf("[wlan] %d WLAN%s in Reichweite (Suche %lu ms)\n", found < 0 ? 0 : found, found == 1 ? "" : "s",
                  (unsigned long)(millis() - t0));
    for (int i = 0; i < found; i++) {
      const int k = cfg.find(WiFi.SSID(i));
      if (k < 0) continue;
      int j = 0;
      while (j < nc && cand[j].net != k) j++;
      if (j == nc) nc++;
      else if (WiFi.RSSI(i) <= cand[j].rssi) continue;  // gleiches Netz, mehrere Zugangspunkte: den stärksten nehmen
      cand[j].net = k;
      cand[j].rssi = WiFi.RSSI(i);
      cand[j].channel = WiFi.channel(i);
      memcpy(cand[j].bssid, WiFi.BSSID(i), 6);
    }
    WiFi.scanDelete();
    hw::poll();
  }
  // ab 1.4.0: unter den Netzen mit brauchbarem Signal zählt die Reihenfolge der Liste (Priorität aus dem Spiel), sonst die Stärke
  auto better = [](const Cand &a, const Cand &b) {
    const bool ua = a.rssi >= WIBO_WIFI_PRIO_RSSI, ub = b.rssi >= WIBO_WIFI_PRIO_RSSI;
    if (ua && ub) return a.net < b.net;
    if (ua != ub) return ua;
    return a.rssi > b.rssi;
  };
  for (int i = 1; i < nc; i++)
    for (int j = i; j > 0 && better(cand[j], cand[j - 1]); j--) std::swap(cand[j], cand[j - 1]);
  if (!nc) {
    Serial.println("[wlan] keines der gespeicherten WLANs ist in Reichweite");
    return Net::NONE_VISIBLE;
  }
  for (int i = 0; i < nc; i++)
    Serial.printf("[wlan] bekannt und sichtbar: \"%s\" %d dBm, Kanal %ld\n", cfg.nets[cand[i].net].ssid.c_str(), cand[i].rssi,
                  (long)cand[i].channel);
  for (int i = 0; i < nc && i < WIBO_WIFI_TRIES; i++) {
    Serial.printf("[wlan] verbinde mit \"%s\" …\n", cfg.nets[cand[i].net].ssid.c_str());
    if (tryJoin(cfg.nets[cand[i].net], cand[i].channel, cand[i].bssid, WIBO_WIFI_CONNECT_MS)) return Net::OK;
  }
  failedSsid = cfg.nets[cand[0].net].ssid;
  return Net::FAILED;
}

// Kein WLAN: beim ersten Fehlschlag am Stück oder nach Druck auf den Einschaltknopf das Einrichtungs-WLAN öffnen,
// sonst nur schlafen (wachsender Abstand). So läuft der Akku an einem fremden Ort nicht leer.
// Kehrt nur zurück, wenn nach der Einrichtung doch eine Verbindung zustande kam.
void noWifi(Net why) {
  actDone('X');  // ab 1.3.2: der laufende Tastendruck bekommt kein Bild aus dem Netz
  rollback::noNetwork();  // ohne WLAN zählt der Start nicht als Fehlstart einer neuen Firmware
  static String reason;
  const bool none = why == Net::NONE_VISIBLE;
  const char *title = none ? "Kein bekanntes WLAN" : "Keine WLAN-Verbindung";
  reason = none ? String("Keines der gespeicherten WLANs ist hier erreichbar.")
                : String("Das WLAN \"") + failedSsid + "\" ist da, aber die Verbindung klappt nicht. Passwort prüfen.";
  const bool first = rtcNoWifi == 0;
  if (rtcNoWifi < 250) rtcNoWifi++;
  WiFi.disconnect(true);
  if (cfg.portalMin > 0 && (first || hw::wokeByButton())) {
    Serial.printf("[wlan] %s – öffne das Einrichtungs-WLAN für %d Minuten (%s)\n", title, cfg.portalMin,
                  first ? "erster Fehlschlag am Stück" : "Einschaltknopf");
    const portal::Result r = portal::run(cfg, portal::Mode::NO_WIFI, (uint32_t)cfg.portalMin * 60000UL, title, reason.c_str());
    forgetShown();  // das Display zeigt die Anleitung: nächste Seite sicher neu zeichnen
    if (r != portal::Result::TIMEOUT) {
      Serial.println("[wlan] Einrichtung beendet, suche erneut …");
      if (connectWifi() == Net::OK) return;
    }
    screens::wifiLost(title, reason.c_str(), cfg.portalMin);  // Einrichtungs-WLAN ist zu: Hinweis anpassen
    rtcErrorShown = true;
  } else {
    Serial.printf("[wlan] %s (%u. Mal am Stück), nächster Versuch später\n", title, rtcNoWifi);
    if (!rtcErrorShown) {
      screens::wifiLost(title, reason.c_str(), cfg.portalMin);
      rtcErrorShown = true;
      forgetShown();
    }
  }
  if (rtcFails < 250) rtcFails++;
  sleepBackoff();
}

// Einrichtungs-WLAN von Hand: beim Start „Zurück“ halten (Gerät wacht nur über den Einschaltknopf auf)
void checkManualPortal() {
  if (!cfg.hasWifi() || esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_TIMER) return;  // ohne WLAN öffnet es ohnehin
  if (!hw::backDown()) return;
  Serial.println("[portal] \"Zurück\" gehalten …");
  if (hw::backHoldTime(WIBO_PORTAL_HOLD_MS) < WIBO_PORTAL_HOLD_MS) return;
  Serial.println("[portal] von Hand geöffnet");
  portal::run(cfg, portal::Mode::MANUAL, WIBO_PORTAL_TIMEOUT_MS);
  forgetShown();  // das Display zeigt noch die Anleitung: nächste Seite sicher neu zeichnen
}

// Werkseinstellungen: beim Start „Weiter“ lange halten
void checkFactoryReset() {
  if (esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_TIMER) return;
  if (!hw::nextDown()) return;
  Serial.println("[reset] Taste gehalten …");
  if (hw::holdTime(WIBO_RESET_HOLD_MS) < WIBO_RESET_HOLD_MS) return;
  Settings::wipe();
  if (cache::begin()) cache::wipe();  // Seiten-Zwischenspeicher gehört zum alten Konto
  rtcMagic = 0;
  screens::factoryReset();
  delay(500);
  ESP.restart();
}

// Ausschalten: Einschaltknopf 3 s halten – auch aus dem Tiefschlaf heraus (der Druck weckt, das Halten schaltet aus)
[[noreturn]] void powerOff() {
  Serial.println("[tasten] Einschaltknopf gehalten → ausschalten");
  screens::poweredOff();
  forgetShown();  // nach dem Einschalten die Seite sicher neu zeichnen
  while (hw::powerDown()) delay(10);
  delay(50);      // losgelassen und entprellt, sonst weckt der Knopf sofort wieder
  sleepFor(0);    // nur der Einschaltknopf weckt
}

void checkPowerOff() {
  if (esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_TIMER || !hw::powerDown() || hw::backDown()) return;
  const uint32_t ms = hw::powerHoldTime(WIBO_OFF_MS);
  Serial.printf("[tasten] Einschaltknopf beim Start %lu ms gehalten\n", (unsigned long)ms);
  if (ms >= WIBO_OFF_MS) powerOff();
}

// Kopplung: Code anzeigen (Bild vom Server) und warten, bis er im Spiel eingegeben wurde
void pair() {
  for (int attempt = 0; attempt < 3; attempt++) {
    api::Pairing p;
    if (!api::pairStart(cfg, p)) {
      failed([] { screens::serverError("Kopplung konnte nicht beginnen."); });
      sleepBackoff();
    }
    if (!api::pairScreen(cfg, p)) {
      String a = String("Code: ") + p.code.substring(0, 3) + " " + p.code.substring(3);
      const char *lines[] = {a.c_str(), "Im Spiel unter Einstellungen > Infomonitor eingeben. Der Code gilt 10 Minuten."};
      screens::message("Gerät koppeln", lines, 2);
    }
    const uint32_t deadline = millis() + (uint32_t)p.expiresIn * 1000;
    bool restart = false;
    while (!restart && (int32_t)(deadline - millis()) > 0) {
      hw::Button b;
      const hw::Press pr = hw::waitPress((uint32_t)p.poll * 1000, b);
      if (pr == hw::LONG || pr == hw::LONG2 || pr == hw::NOTE || pr == hw::SELFTEST) break;  // lang drücken: neuer Code
      String key, name;
      const String st = api::pairPoll(cfg, p, key, name);
      if (st == "paired") {
        cfg.key = key;
        cfg.name = name;
        cfg.save();
        rtcFails = 0;
        rtcErrorShown = false;
        rtcBlockedShown = false;
        rtcPage = 1;
        rtcLastInput = time(nullptr);
        forgetShown();
        dropCache();
        Serial.println("[koppeln] gekoppelt");
        return;
      }
      if (st == "expired" || st == "unknown" || st == "revoked") restart = true;
    }
  }
  const char *lines[] = {"Es wurde kein Code eingegeben.", "Einschaltknopf drücken, um es erneut zu versuchen."};
  screens::message("Kopplung abgebrochen", lines, 2);
  sleepFor(0);
}

// ab 1.4.4: Version „a.b.c“ als Zahl a·10000 + b·100 + c (X-Diag ov)
uint32_t packVersion(const String &v) {
  int a = 0, b = 0, c = 0;
  sscanf(v.c_str(), "%d.%d.%d", &a, &b, &c);
  return (uint32_t)(constrain(a, 0, 99) * 10000 + constrain(b, 0, 99) * 100 + constrain(c, 0, 99));
}
// ab 1.4.4: Grund merken – geht mit dem nächsten Abruf an den Server
void noteOtaError(const api::OtaError &e, const String &target) {
  rtcOtaErr = e;
  rtcOtaErrVer = packVersion(target);
}

bool wantsUpdate(const String &target) {
  if (!target.length() || api::cmpVersion(target, WIBO_FW_VERSION) <= 0) return false;
  if (target == rtcOtaFailed) return false;
  if (batteryPct >= 0 && batteryPct < WIBO_OTA_MIN_BATTERY) {
    // ab 1.4.4: einmal je Version melden, dass das Update auf mehr Akku wartet
    if (rtcOtaLowVer != packVersion(target)) {
      rtcOtaLowVer = packVersion(target);
      api::OtaError e;
      e.code = api::OTA_BATTERY;
      e.http = (int16_t)batteryPct;
      noteOtaError(e, target);
    }
    return false;
  }
  return true;
}

// Update braucht das WLAN: deshalb vor dem Abschalten (das geladene Bild wird verworfen, nach dem Neustart neu geholt)
// ab 1.4.0: nie während der Bedienung – nur planmäßig (user = false) und WIBO_IDLE_UPDATE_S nach dem letzten Tastendruck
// (das Fenster – sofort, nachts, am Netzteil – bestimmt der Server, indem er X-Firmware-Target nur dann schickt)
void maybeUpdate(api::Frame &f, bool user) {
  const String &target = f.firmwareTarget;
  if (!wantsUpdate(target)) return;
  // ab 1.4.3: mit „Sofort“ (X-Update-Now) auch nach einem Tastendruck – am Akku wacht das Gerät sonst nie planmäßig auf
  if (!f.updateNow && (user || sinceInput() < WIBO_IDLE_UPDATE_S)) {
    Serial.printf("[ota] Update %s wartet (Gerät wird bedient)\n", target.c_str());
    return;
  }
  api::release(f);
  api::disconnect();  // die Seitenverbindung freigeben (Speicher für die TLS-Sitzung des Updates)
  screens::updating(target.c_str());
  forgetShown();
  api::OtaError err;
  if (api::ota(cfg, target, &err)) {
    Serial.println("[ota] installiert, Neustart");
    delay(300);
    ESP.restart();
  }
  noteOtaError(err, target);  // ab 1.4.4: Grund beim nächsten Abruf an den Server
  strlcpy(rtcOtaFailed, target.c_str(), sizeof(rtcOtaFailed));
  // ab 1.4.2: die Meldung „wird installiert“ nicht stehen lassen – das Bild ist verworfen, sonst bliebe sie bis zum nächsten Abruf
  Serial.printf("[ota] Update auf %s fehlgeschlagen\n", target.c_str());
  screens::updateFailed(target.c_str());
}

// ab 1.4.0: WLAN aus dem Spiel einmal prüfen (beim nächsten Aufwachen nach dem Empfang). Klappt die Verbindung, kommt es an
// seiner Stelle in die Liste; sonst bleibt alles beim Alten. Das Ergebnis geht beim nächsten Abruf an den Server (wifiSync).
bool tryCandidate() {
  if (!cfg.cand.ssid.length()) return false;
  kickT0 = 0;
  wifiPrep();
  Serial.println("[wlan] neues WLAN aus dem Spiel wird geprüft ...");
  bool ok = tryJoin(cfg.cand, 0, nullptr, WIBO_WIFI_CONNECT_MS);
  String why = ok ? String() : String(wifiStatus(WiFi.status()));
  if (ok) {
    const bool known = cfg.find(cfg.cand.ssid) >= 0;
    if (!cfg.addWifi(cfg.cand.ssid, cfg.cand.pass)) why = "verbunden, aber schon 5 WLANs gespeichert";
    else {
      if (cfg.candPrio > 0) cfg.moveWifi(cfg.find(cfg.cand.ssid), cfg.candPrio);
      cfg.save();
      Serial.printf("[wlan] neues WLAN übernommen (%s)\n", known ? "Passwort ersetzt" : "hinzugefügt");
    }
  } else WiFi.disconnect();
  cfg.candidateDone(ok && !why.length(), why);
  return ok;
}

// WLAN verbinden, falls aus (beim Start und nach Tastendruck); ohne Verbindung schläft das Gerät (noWifi)
void ensureWifi() {
  radioOn();  // ab 1.7.0: auch bei schon verbundenem WLAN (Schnellstart): Puffer vor der TLS-Verbindung frei machen
  if (WiFi.status() == WL_CONNECTED) return;
  const uint32_t t0 = millis();
  const Net n = tryCandidate() ? Net::OK : connectWifi();
  if (n != Net::OK) noWifi(n);
  rtcNoWifi = 0;
  rtcT.wifi = millis() - t0;
  Serial.printf("[zeit] WLAN %lu ms\n", (unsigned long)rtcT.wifi);
}

// übrige Seiten in den Flash-Zwischenspeicher holen (über dieselbe Verbindung). Reihenfolge: nächste, vorige, dann der Rest.
// all = alle (planmäßig, unveränderte kosten nur ein 304), sonst nur die nicht frischen – und Abbruch, sobald jemand blättert.
// ab 1.3.2: alle übrigen Seiten in einem Sammelabruf; false = Server kennt ihn nicht (dann einzeln)
// ab 1.4.0 (subs: Server kennt Unterseiten) samt den Unterseiten aller Seiten, zuerst die der angezeigten
void applyBatch(const api::Batch &b, int n);
bool prefetchBatch(int cur, int n, bool subs) {
  if (!WIBO_BATCH) return false;
  if (rtcNoBatch) {
    rtcNoBatch--;
    return false;
  }
  String have[WIBO_CACHE_MAX_PAGES];
  static String haveSub[WIBO_CACHE_MAX_PAGES][WIBO_SUB_MAX];
  for (int p = 1; p <= n; p++) {
    if (p != cur) have[p - 1] = tagFor(p);
    for (int k = 1; k <= WIBO_SUB_MAX; k++) haveSub[p - 1][k - 1] = subs && k <= subsOf(p) ? tagFor(cache::key(p, k)) : String();
  }
  const api::Batch b = api::frames(cfg, cur, have, n, subs, haveSub);
  if (b.http == 404) {
    Serial.println("[speicher] Server ohne Sammelabruf – Seiten einzeln holen");
    rtcNoBatch = 48;  // etwa einen Tag lang nicht erneut fragen
    rtcBatchUsed = false;
    return false;
  }
  applyBatch(b, n);
  // bei einem abgebrochenen Sammelabruf die übrigen Seiten nicht noch einzeln holen (das WLAN kostet Strom); nächster Durchgang
  return true;
}

// Ergebnis eines Sammelabrufs übernehmen (ab 1.7.0 auch aus dem Abruf mit Bild): bestätigte Kopien, Aktionen, Uhr-Felder, Unterseiten
void applyBatch(const api::Batch &b, int n) {
  rtcBatchUsed = b.http == 200;
  rtcWire += b.wire;  // ab 1.6.0
  if (b.deltaBad) rtcEnc = 3;
  const uint32_t now = nowSecs();
  for (int p = 1; p <= n; p++) {
    if (b.state[p - 1] == 1 || b.state[p - 1] == 2) {
      rtcCacheAt[p - 1] = now;
      rtcTtl[p - 1][0] = b.ttl[p - 1][0] >= 0 ? (uint32_t)b.ttl[p - 1][0] * 60 + 1 : 0;  // ab 1.8.0 (kommt in Minuten)
      if (b.acts) strlcpy(rtcAct[p - 1], b.act[p - 1], sizeof(rtcAct[0]));  // ab 1.5.0
      if (b.http == 200) rtcFld[p - 1] = b.field[p - 1];  // ab 1.6.0 (ältere Server: leer)
    }
    if (b.subs[p - 1] != 255 && b.subs[p - 1] != rtcSubs[p - 1]) {
      rtcSubs[p - 1] = b.subs[p - 1];
      cache::trimSubs(p, rtcSubs[p - 1]);
    }
    for (int k = 1; k <= WIBO_SUB_MAX; k++)
      if (b.subState[p - 1][k - 1] == 1 || b.subState[p - 1][k - 1] == 2) {
        rtcSubAt[p - 1][k - 1] = now;
        rtcTtl[p - 1][k] = b.ttl[p - 1][k] >= 0 ? (uint32_t)b.ttl[p - 1][k] * 60 + 1 : 0;
      }
  }
  if (b.pageSet.length() && b.pageSet != rtcPageSet) Serial.println("[speicher] Seitenauswahl hat sich während des Abrufs geändert");
}

void prefetch(int cur, int pages, bool all, const char *wake, bool subs) {
  if (!useCache || (pages < 2 && !subsOf(cur))) return;
  const int n = min(pages, WIBO_CACHE_MAX_PAGES);
  if (all && prefetchBatch(cur, n, subs)) return;
  // ab 1.7.0: nach einem Tastendruck mehrere nicht frische Seiten in EINER Anfrage (unveränderte kosten nur eine Zeile)
  if (!all) {
    int stale = 0;
    for (int p = 1; p <= n; p++) stale += p != cur && !fresh(p) ? 1 : 0;
    for (int k = 1; k <= subsOf(cur); k++) stale += fresh(cache::key(cur, k)) ? 0 : 1;
    if (stale >= 2 && hw::peekLatched() == hw::NONE && prefetchBatch(cur, n, subs)) return;
  }
  const uint32_t t0 = millis();
  int done = 0;
  // ab 1.4.0: zuerst die Unterseiten der angezeigten Seite (Blättern durch die Einträge), sofern Platz im Flash
  for (int k = 1; !all && k <= subsOf(cur) && cache::room(cache::key(cur, k)); k++) {
    const int key = cache::key(cur, k);
    if (fresh(key)) continue;
    if (hw::peekLatched() != hw::NONE) break;
    api::Frame g = api::frame(cfg, cur, k, tagFor(key), batteryPct, WiFi.RSSI(), wake, true, true);
    api::release(g);
    if (g.result != api::OK && g.result != api::NOT_MODIFIED) break;
    if (g.page == cur && g.sub == k && (g.stored || g.result == api::NOT_MODIFIED)) confirmed(key, g.ttl);
    done++;
  }
  for (int k = 1; k < n; k++) {
    // k = 1 → nächste, 2 → vorige, 3 → übernächste …
    const int off = (k % 2) ? (k + 1) / 2 : n - k / 2;
    const int p = (cur - 1 + off) % n + 1;
    if (p == cur || (!all && fresh(p))) continue;
    if (!all && hw::peekLatched() != hw::NONE) break;  // jemand blättert schon: nicht aufhalten
    api::Frame g = api::frame(cfg, p, 0, tagFor(p), batteryPct, WiFi.RSSI(), wake, true, true);
    api::release(g);
    if (g.result != api::OK && g.result != api::NOT_MODIFIED) break;
    if (g.pageId != "nacht" && g.page <= WIBO_CACHE_MAX_PAGES && (g.stored || g.result == api::NOT_MODIFIED)) confirmed(cache::key(g.page, 0), g.ttl);
    done++;
  }
  if (done) Serial.printf("[zeit] %d weitere Seite%s für den Zwischenspeicher: %lu ms\n", done, done == 1 ? "" : "n", (unsigned long)(millis() - t0));
}

// ---------------------------------------------------------------- Kennwerte, Selbsttest, Graustufen einmessen (ab 1.3.0)
const char *wakeText() {
  switch (esp_sleep_get_wakeup_cause()) {
    case ESP_SLEEP_WAKEUP_TIMER: return "Wecker";
    case ESP_SLEEP_WAKEUP_GPIO: return "Einschaltknopf";
    default: break;
  }
  switch (esp_reset_reason()) {
    case ESP_RST_POWERON: return "Einschalten";
    case ESP_RST_SW: return "Neustart";
    case ESP_RST_PANIC: return "Absturz";
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT: return "Watchdog";
    case ESP_RST_BROWNOUT: return "Unterspannung";
    default: return "anderer";
  }
}
char keyChar(uint8_t key, uint8_t power) {
  return power ? 'E' : key == hw::NEXT ? 'N' : key == hw::PREV ? 'P' : key == hw::RELOAD ? 'R' : '-';
}
const char *keyName(uint8_t key, bool power) {
  return power ? "Einschaltknopf" : key == hw::NEXT ? "Weiter" : key == hw::PREV ? "Zurück" : key == hw::RELOAD ? "Neu laden" : "keine";
}

// X-Diag: kompakte Kennwerte für den Server (Einmessen aus der Ferne, Diagnose). Ab 1.3.1 bei jedem Abruf, dazu Ruhewerte
// als Rohwert (r1/r2), wirksame „frei ab“-Grenzen (f1/f2), Stand der Tastentabelle (kr, kn Tasten, kp unbestätigt),
// Light-Sleep beim Warten (ls) und USB (us)
// gültige Seiten im Flash (je Wachphase einmal gezählt: liest nur die Köpfe)
int validCopies() {
  static int n = -1;
  if (n < 0) n = useCache ? cache::count(rtcPages) : 0;
  return n;
}

// ab 1.4.0: gültige Unterseiten im Flash (je Wachphase einmal gezählt); ab 1.8.0 nur so viele je Seite, wie sie hat (statt
// immer WIBO_SUB_MAX Dateien je Platz abzufragen – das lag vor dem ersten Abruf jedes Aufwachens)
int validSubs() {
  static int n = -1;
  if (n >= 0) return n;
  n = 0;
  cache::Meta m;
  for (int p = 1; useCache && p <= min(rtcPages, WIBO_CACHE_MAX_PAGES); p++)
    for (int k = 1; k <= subsOf(p); k++) n += cache::meta(cache::key(p, k), m) ? 1 : 0;
  return n;
}

String diagHeader() {
  const hw::Fuel f = hw::fuel();
  int i1, i2, r1, r2, f1, f2;
  hw::idleMv(i1, i2);
  hw::idleRaw(r1, r2);
  hw::freeMv(f1, f2);
  const hw::KeyTable &kt = hw::keyTable();
  String d = String("mv=") + f.mv + ";ma=" + f.ma + ";tc=" + (f.ok ? f.temp10 : -2730) + ";hk=" + (ESP.getFreeHeap() / 1024) +
             ";wm=" + rtcT.wifi + ";fm=" + rtcT.fetch + ";dm=" + rtcT.draw + ";am=" + rtcT.awake + ";i1=" + i1 + ";i2=" + i2 +
             ";r1=" + r1 + ";r2=" + r2 + ";f1=" + f1 + ";f2=" + f2 + ";kr=" + kt.rev + ";kn=" + kt.n + ";kp=" + kt.pending +
             ";ls=" + (WIBO_LIGHT_SLEEP ? 1 : 0) + ";us=" + (hw::usbPlugged() ? 1 : 0) +
             ";rr=" + (int)esp_reset_reason() + ";pn=" + rtcPartialN + ";pb=" + (rtcPartialBad ? 1 : 0) + ";gl=" + api::grayLut() +
             ";ch=" + ((f.ok && f.ma > WIBO_CHARGE_MA) || hw::usbPlugged() ? 1 : 0) +
             // ab 1.3.2: ms vom letzten Tastendruck bis zum Bild, Sammelabruf genutzt, gültige Seiten im Flash, Zustandsfeld per Teilbild
             ";fi=" + rtcT.first + ";sb=" + (rtcBatchUsed ? 1 : 0) + ";cv=" + validCopies() +";zf=" + (partialOk() ? 1 : 0) +
             // ab 1.4.0: Sekunden seit dem letzten Tastendruck, Teilbilder (Anzahl, ms des letzten), ms des letzten Vollbilds,
             // Unterseiten im Flash, Testmuster gezeichnet
             ";ui=" + min<uint32_t>(sinceInput(), 864000) + ";pq=" + rtcPq + ";pd=" + rtcPd + ";fd=" + rtcFd + ";cs=" + validSubs() +
             (rtcPtDone ? ";pt=1" : "") +
             // ab 1.4.4: Nummer der Wachphase (seit dem Kaltstart) und Grund des letzten misslungenen Updates
             ";wn=" + rtcWakeN +
             // ab 1.6.0: Netz (0 DHCP, 1 gespeicherte Adresse, 2 Rückfall auf DHCP), Kälte-Stufe, Byte und Art der letzten
             // Übertragung, nachgezeichnete Uhr-Felder
             ";wi=" + rtcNetMode + ";cl=" + rtcCold + ";zb=" + rtcWire + ";ze=" + rtcEnc + ";tk=" + rtcTicks +
             // ab 1.7.0: SPI-Takt (MHz), schnelle Bilder (Anzahl, ms des letzten), Vorladen (Treffer, ausgelassen), WLAN-Zeit des
             // letzten Durchgangs, Abruf mit Bild genutzt, kleinster freier Speicher (KB), Übertragung und BUSY des letzten Bilds,
             // Fenster im letzten Teilbild
             ";sp=" + (epd::spiHz() / 1000000) + ";sq=" + rtcSq + ";sd=" + rtcSd + ";vh=" + rtcVh + ";vs=" + rtcVs + ";wo=" + rtcWo +
             ";bu=" + (rtcBu ? 1 : 0) + ";hm=" + (ESP.getMinFreeHeap() / 1024) + ";tx=" + rtcTx + ";bz=" + rtcBz + ";wk=" + rtcWk +
             // ab 1.8.0: SD-Karte (Zustand, Kopien, ms zum Einbinden), freier Flash (KB), letzte gepackte Kopie (Byte, ms),
             // Seitenwechsel ohne bzw. mit WLAN
             ";sk=" + cache::sdState() + ";sn=" + cache::sdCount() + ";sm=" + cache::sdMountMs() + ";fk=" + (cache::freeBytes() / 1024) +
             ";cb=" + cache::lastBytes() + ";cw=" + cache::lastWriteMs() + ";ol=" + rtcOl + ";on=" + rtcOn;
  if (rtcOtaErr.code) d += String(";of=") + rtcOtaErr.code + ";oh=" + rtcOtaErr.http + ";oe=" + rtcOtaErr.err + ";ov=" + rtcOtaErrVer;
  if (rollback::pending()) d += String(";ob=") + rollback::boots();
  return d;
}
// X-Keys: Tastendrücke seit dem letzten Senden. Ab 1.3.1 jede deutliche Abweichung einer Leiter, auch ohne erkannte Taste:
// „N2942/5/3650/8/1/-1“ = Taste, mV L1/L2, Rohwert L1/L2, Bits (1 USB, 2 nach Light-Sleep, 4 eingemessen), Nummer der
// eingemessenen Taste (-1 = keine). Bis 1.3.0 nur „N1110/2950“.
String keysHeader() {
  hw::KeySample k[hw::kMaxSamples];
  const int n = hw::samples(k, hw::kMaxSamples);
  String out;
  for (int i = 0; i < n; i++) {
    if (i) out += ',';
    out += keyChar(k[i].key, k[i].power);
    out += String(k[i].l1) + "/" + k[i].l2 + "/" + k[i].r1 + "/" + k[i].r2 + "/" + k[i].flags + "/" + k[i].idx;
  }
  return out;
}

// Tastentabelle für Anzeige und Bericht: „L1 1110 Weiter, …“
String keyTableText() {
  const hw::KeyTable &t = hw::keyTable();
  if (!t.n) return "Standardgrenzen";
  String s;
  for (int i = 0; i < t.n; i++) {
    if (i) s += ", ";
    s += String("L") + t.k[i].ladder + " " + t.k[i].mv + " " + keyName(t.k[i].act, false);
  }
  return s;
}

String jsonEsc(const String &s) {
  String o = "\"";
  for (char c : s) {
    if (c == '"' || c == '\\') {
      o += '\\';
      o += c;
    } else if ((uint8_t)c < 0x20) o += ' ';
    else o += c;
  }
  return o + "\"";
}

int lastRssi = 0;

// Bericht des Selbsttests (POST /api/device/report). Die SSID geht an den Server, der sie nur gekürzt/gehasht speichert.
String reportJson(const char *reason) {
  const hw::Fuel f = hw::fuel();
  const hw::Adc a = hw::readAdc();
  int i1, i2;
  hw::idleMv(i1, i2);
  hw::KeySample k[hw::kMaxSamples];
  const int n = hw::samples(k, hw::kMaxSamples);
  String keys;
  for (int i = 0; i < n; i++) {
    if (i) keys += ',';
    keys += String("{\"k\":\"") + keyChar(k[i].key, k[i].power) + "\",\"l1\":" + k[i].l1 + ",\"l2\":" + k[i].l2 + ",\"r1\":" + k[i].r1 +
            ",\"r2\":" + k[i].r2 + ",\"fl\":" + k[i].flags + ",\"ix\":" + k[i].idx + "}";
  }
  const int bands[] = {WIBO_BTN1_BANDS};
  int r1, r2, f1, f2;
  hw::idleRaw(r1, r2);
  hw::freeMv(f1, f2);
  String j = String("{\"reason\":") + jsonEsc(reason) + ",\"fw\":\"" WIBO_FW_VERSION "\",\"wake\":" + jsonEsc(wakeText()) +
             ",\"reset\":" + (int)esp_reset_reason();
  j += String(",\"adc\":{\"l1\":") + a.l1 + ",\"l2\":" + a.l2 + ",\"r1\":" + a.r1 + ",\"r2\":" + a.r2 + ",\"key\":\"" + keyChar(a.key, a.power) +
       "\",\"i1\":" + i1 + ",\"i2\":" + i2 + ",\"ir1\":" + r1 + ",\"ir2\":" + r2 + ",\"idle\":" + f1 + ",\"f2\":" + f2 + ",\"b1\":[" + bands[0] +
       "," + bands[1] + "," + bands[2] + "],\"b2\":" + WIBO_BTN2_SPLIT_MV + ",\"kn\":" + hw::keyTable().n + ",\"kr\":" + hw::keyTable().rev +
       ",\"ls\":" + (WIBO_LIGHT_SLEEP ? 1 : 0) + ",\"us\":" + (hw::usbPlugged() ? 1 : 0) + "}";
  j += String(",\"keys\":[") + keys + "]";
  j += String(",\"bat\":{\"ok\":") + (f.ok ? 1 : 0) + ",\"soc\":" + f.soc + ",\"mv\":" + f.mv + ",\"ma\":" + f.ma + ",\"avg\":" + f.avgMa +
       ",\"tc\":" + (f.ok ? f.temp10 : -2730) + ",\"chg\":" + (hw::charging() ? 1 : 0) + "}";
  j += String(",\"wifi\":{\"rssi\":") + lastRssi + ",\"ssid\":" + jsonEsc(String(rtcSsid)) + ",\"ch\":" + rtcChannel + "}";
  j += String(",\"mem\":{\"heap\":") + ESP.getFreeHeap() + ",\"heapMin\":" + ESP.getMinFreeHeap() + ",\"heapMax\":" + ESP.getMaxAllocHeap() +
       ",\"app\":" + ESP.getSketchSize() + ",\"appFree\":" + ESP.getFreeSketchSpace() + ",\"fsUsed\":" + (uint32_t)cache::usedBytes() +
       ",\"fsTotal\":" + (uint32_t)cache::totalBytes() + "}";
  j += String(",\"t\":{\"wifi\":") + rtcT.wifi + ",\"fetch\":" + rtcT.fetch + ",\"draw\":" + rtcT.draw + ",\"awake\":" + rtcT.awake + "}";
  j += String(",\"ota\":{\"part\":") + jsonEsc(rollback::partition()) + ",\"pend\":" + (rollback::pending() ? 1 : 0) + ",\"boots\":" + rollback::boots() +
       ",\"rb\":" + jsonEsc(rollback::reported()) + "}";
  j += String(",\"cfg\":{\"pu\":") + (cfg.partial ? 1 : 0) + ",\"pf\":" + cfg.fullEvery + ",\"ss\":" + cfg.slideMin + ",\"bc\":" + cfg.battCrit +
       ",\"g\":" + (cfg.grayAllowed ? 1 : 0) + ",\"gl\":" + cfg.grayLut + ",\"gn\":" + kGrayLutCount + "}";
  j += String(",\"partial\":{\"n\":") + rtcPartialN + ",\"bad\":" + (rtcPartialBad ? 1 : 0) + "}";
  // ab 1.7.0: SPI-Takt und schnelles Blättern
  j += String(",\"spi\":") + jsonEsc(spiText()) + ",\"fast\":{\"on\":" + (fastOn() ? 1 : 0) + ",\"n\":" + rtcFastN + ",\"every\":" + cfg.fastEvery +
       ",\"ms\":" + rtcSd + ",\"frames\":" + WIBO_FAST_FRAMES + ",\"swap\":" + (cfg.fastSwap ? 1 : 0) + "}}";
  return j;
}

// WLAN nur für den Bericht verbinden (ohne die Einrichtungs-Logik von noWifi); danach wieder aus
bool sendReport(const char *reason) {
  if (WiFi.status() != WL_CONNECTED) {
    radioOn();
    if (connectWifi() != Net::OK) {
      Serial.println("[selbsttest] kein WLAN – Bericht nicht gesendet");
      radioOff();
      return false;
    }
  }
  lastRssi = WiFi.RSSI();
  const bool ok = api::report(cfg, reportJson(reason));
  if (ok) hw::clearSamples();
  radioOff();
  return ok;
}

// ---------------------------------------------------------------- Tasten einmessen (ab 1.3.1)
// Im Spiel angestoßen (X-Config kc=1). Das Gerät nimmt jede neue, stabile Abweichung einer Leiter als nächste Taste, bis
// 6 verschiedene gemessen sind, der Einschaltknopf gedrückt wird oder 2 Minuten um sind. Ergebnis: Zentren je Leiter →
// Grenzen in der Mitte zwischen benachbarten Zentren, „frei ab“ in der Mitte zwischen oberstem Zentrum und Ruhewert;
// Zuordnung je Leiter in Reihenfolge der Zentren abwechselnd Weiter/Zurück (im Spiel änderbar). Gespeichert im NVS, an den
// Server gemeldet (POST /api/device/keycal).

// Bericht an den Server (WLAN nur dafür); ok = Tabelle mitschicken. true = angenommen
bool uploadKeyCal(const char *status, bool withTable) {
  if (WiFi.status() != WL_CONNECTED) {
    radioOn();
    if (connectWifi() != Net::OK) {
      Serial.println("[tasten] kein WLAN – Einmessung beim nächsten Abruf melden");
      radioOff();
      return false;
    }
  }
  const hw::KeyTable &t = hw::keyTable();
  int i1, i2, r1, r2;
  hw::idleMv(i1, i2);
  hw::idleRaw(r1, r2);
  String j = String("{\"status\":\"") + status + "\",\"fw\":\"" WIBO_FW_VERSION "\",\"idle\":{\"m1\":" + i1 + ",\"m2\":" + i2 + ",\"r1\":" + r1 +
             ",\"r2\":" + r2 + "}";
  if (withTable) {
    j += String(",\"free\":[") + t.free[0] + "," + t.free[1] + "],\"keys\":[";
    for (int i = 0; i < t.n; i++) {
      if (i) j += ',';
      j += String("{\"l\":") + t.k[i].ladder + ",\"mv\":" + t.k[i].mv + ",\"raw\":" + t.k[i].raw;
      if (i < hw::kMaxCal && rtcCalPos[i][0]) j += String(",\"pos\":\"") + rtcCalPos[i] + "\"";  // ab 1.6.0: Lage am Gehäuse
      j += "}";
    }
    j += "]";
  }
  j += "}";
  const int rev = api::keyCal(cfg, j);
  if (rev < 0) return false;
  if (withTable) {
    // rev 0 = Server hat die Tabelle nicht übernommen (ungültig): am Gerät behalten, aber nicht erneut senden
    hw::KeyTable c = t;
    if (rev > 0) c.rev = (uint16_t)rev;
    c.pending = 0;
    hw::setKeyTable(c);
  }
  return true;
}

bool keyCalDone = false;  // je Wachphase höchstens einmal (falls der Server die Bitte noch nicht gelöscht hat)

void keyCalib() {
  keyCalDone = true;
  Serial.println("[tasten] Einmessen gestartet");
  radioOff();
  struct M {
    int l, mv, raw, pos;
  } got[hw::kMaxCal];
  // ab 1.6.0: der Reihe nach je Lage am Gehäuse fragen (Kennungen wie server/src/eink/keylabels.js KEY_POS_ORDER)
  static const char *kPosId[] = {"rl", "rr", "b1", "b2", "b3", "b4"};
  static const char *kPosText[] = {"die Taste links am Rand", "die Taste rechts am Rand", "unten die Taste ganz links",
                                   "unten die zweite Taste von links", "unten die dritte Taste von links", "unten die Taste ganz rechts"};
  int n = 0;
  const uint32_t t0 = millis();
  const char *status = "zeit";
  String hint = "Gerät hochkant halten wie im Alltag (Einschaltknopf oben rechts). Die Lage braucht das Spiel für die Tastenschilder am Bildrand.";
  for (;;) {
    String head = String("Drücke jetzt Taste ") + (n + 1) + " von " + hw::kMaxCal + ": " + kPosText[min(n, hw::kMaxCal - 1)] +
                  ", etwa eine halbe Sekunde, dann loslassen.";
    String done = "Gemessen: ";
    for (int i = 0; i < n; i++) done += String(i ? ", " : "") + "L" + got[i].l + " " + got[i].mv + " mV";
    if (!n) done += "noch keine";
    const char *lines[] = {head.c_str(), done.c_str(), hint.c_str(),
                           "Nach jedem Druck warten, bis sich die Anzeige erneuert hat. Einschaltknopf: fertig (ohne gemessene Taste: abbrechen). Nach 2 Minuten endet es von selbst."};
    screens::message("Tasten einmessen", lines, 4);
    forgetShown();
    if (n >= hw::kMaxCal) { status = "ok"; break; }
    const uint32_t used = millis() - t0;
    if (used >= WIBO_KEYCAL_MS) { status = n ? "ok" : "zeit"; break; }
    int mv = 0, raw = 0;
    const int r = hw::measureKey(WIBO_KEYCAL_MS - used, mv, raw);
    if (r == 0) { status = n ? "ok" : "zeit"; break; }
    if (r < 0) { status = n ? "ok" : "abbruch"; break; }
    bool dup = false;
    for (int i = 0; i < n; i++) dup |= got[i].l == r && abs(got[i].mv - mv) < 150;
    if (dup) {
      hint = String("Diese Taste (L") + r + ", " + mv + " mV) ist schon gemessen - bitte eine andere.";
      continue;
    }
    got[n] = M{r, mv, raw, n};
    n++;
    hint = String("Taste ") + n + ": Leiter " + r + ", " + mv + " mV (roh " + raw + ").";
    Serial.printf("[tasten] Einmessen: Taste %d = Leiter %d, %d mV (roh %d)\n", n, r, mv, raw);
  }
  Serial.printf("[tasten] Einmessen beendet (%s, %d Tasten)\n", status, n);
  if (!n) {
    uploadKeyCal(status, false);  // nur die Bitte beim Server löschen; die bisherige Einstellung bleibt
    const char *lines[] = {"Keine Taste gemessen - es bleibt bei der bisherigen Einstellung.", "Neu starten: im Spiel erneut \"Tasten einmessen\" wählen."};
    screens::message("Einmessen abgebrochen", lines, 2);
    forgetShown();
    delay(2000);
    return;
  }
  // Tabelle bauen: je Leiter nach Zentrum sortiert, abwechselnd Weiter/Zurück
  hw::KeyTable t;
  memset(rtcCalPos, 0, sizeof(rtcCalPos));
  t.rev = hw::keyTable().rev;
  t.pending = 1;
  int i1, i2;
  hw::idleMv(i1, i2);
  for (int l = 1; l <= 2; l++) {
    int top = -1, k = 0;
    for (;;) {  // aufsteigend einsammeln
      int best = -1;
      for (int i = 0; i < n; i++) {
        if (got[i].l != l) continue;
        bool taken = false;
        for (int j = 0; j < t.n; j++) taken |= t.k[j].ladder == l && t.k[j].mv == got[i].mv;
        if (!taken && (best < 0 || got[i].mv < got[best].mv)) best = i;
      }
      if (best < 0) break;
      strlcpy(rtcCalPos[t.n], got[best].pos < 6 ? kPosId[got[best].pos] : "", sizeof(rtcCalPos[0]));
      t.k[t.n++] = hw::CalKey{(uint8_t)l, (uint8_t)(k % 2 ? hw::PREV : hw::NEXT), (int16_t)got[best].mv, (int16_t)got[best].raw};
      top = got[best].mv;
      k++;
    }
    const int idle = l == 1 ? i1 : i2;
    t.free[l - 1] = top < 0 ? 0 : (int16_t)(idle > top + 100 ? (top + idle) / 2 : min(3300, top + 250));
  }
  hw::setKeyTable(t);
  const bool sent = uploadKeyCal("ok", true);
  String a = String(n) + " Taste" + (n == 1 ? "" : "n") + " gemessen: " + keyTableText() + ".";
  const char *lines[] = {a.c_str(),
                         n < hw::kMaxCal ? "Nicht gemessene Tasten werden der nächstgelegenen gemessenen zugeordnet." : "Alle Seitentasten gemessen.",
                         sent ? "Die Zuordnung (Weiter / Zurück / Neu laden / nichts) lässt sich im Spiel ändern: Einstellungen > Infomonitor > Gerät."
                              : "Der Server hat das Ergebnis noch nicht - das Gerät meldet es beim nächsten Abruf."};
  screens::message("Tasten eingemessen", lines, 3);
  forgetShown();
  delay(3000);
}

// Graustufen einmessen: Kandidaten durchblättern, „Weiter“ lang = übernehmen (Neustart), Einschaltknopf = abbrechen
void grayCalib() {
  int cur = cfg.grayLut <= kGrayLutCount ? cfg.grayLut : 0;
  Serial.printf("[graustufen] einmessen: %u Kandidaten, gewählt %d\n", kGrayLutCount, cur);
  for (;;) {
    screens::grayTest((uint8_t)cur, cur ? kGrayLuts[cur - 1].name : "Rückweg: so sieht es ohne Graustufen aus", cur, kGrayLutCount);
    forgetShown();
    hw::Button b;
    const hw::Press pr = hw::waitPress(WIBO_SELFTEST_TIMEOUT_MS, b);
    if (pr == hw::OFF) powerOff();
    if (pr == hw::NO_PRESS || hw::lastWasPower()) {
      Serial.println("[graustufen] abgebrochen – Einstellung bleibt");
      return;
    }
    if (pr == hw::SHORT) {
      cur = b == hw::NEXT ? (cur + 1) % (kGrayLutCount + 1) : (cur + kGrayLutCount) % (kGrayLutCount + 1);
      continue;
    }
    if (b == hw::NEXT) {  // lang (oder länger) gehalten: übernehmen
      cfg.grayLut = (uint8_t)cur;
      cfg.save();
      Serial.printf("[graustufen] gewählt: %d (%s) – Neustart\n", cur, cur ? kGrayLuts[cur - 1].name : "schwarzweiß");
      String a = cur ? String("Kandidat ") + cur + ": " + kGrayLuts[cur - 1].name : String("Schwarzweiß (Originalwellenform)");
      const char *lines[] = {a.c_str(),
                             cfg.grayAllowed ? "Gilt ab sofort für alle Seiten (in Graustufen ohne Flash-Zwischenspeicher: Blättern lädt über das WLAN)."
                                             : "Graustufen sind im Spiel ausgeschaltet - das Gerät bleibt schwarzweiß.",
                             "Zurück auf Schwarzweiß: Selbsttest, \"Weiter\" lang, bis \"Schwarzweiß\" blättern, \"Weiter\" lang."};
      screens::message(cur ? "Graustufen gewählt" : "Schwarzweiß gewählt", lines, 3);
      delay(500);
      ESP.restart();
    }
  }
}

// Selbsttest: zeigt Tasten (Rohspannungen), Akku, WLAN, Speicher, Firmware, Weckgrund, Zeiten; schickt Berichte an den Server
void selfTest() {
  Serial.println("[selbsttest] Start");
  radioOff();
  String lastKey = "noch keine - Seitentaste drücken";
  String status = "sende Bericht ...";
  auto show = [&]() {
    const hw::Fuel f = hw::fuel();
    const hw::Adc a = hw::readAdc();
    const int bands[] = {WIBO_BTN1_BANDS};
    int f1, f2;
    hw::freeMv(f1, f2);
    String l1 = String("Firmware ") + WIBO_FW_VERSION + ", Partition " + rollback::partition() + ", Weckgrund: " + wakeText();
    String l2 = String("Tasten jetzt: L1 ") + a.l1 + " mV (roh " + a.r1 + "), L2 " + a.l2 + " mV (roh " + a.r2 + ") -> " + keyName(a.key, a.power);
    String l3 = String("Letzte Taste: ") + lastKey;
    String l4 = String("Grenzen: frei ab ") + f1 + "/" + f2 + " mV; " +
                (hw::keyTable().n ? String("eingemessen: ") + keyTableText()
                                  : String("L1 ") + bands[0] + "/" + bands[1] + "/" + bands[2] + "; L2 " + WIBO_BTN2_SPLIT_MV + " mV");
    String l5 = f.ok ? String("Akku ") + f.soc + " %, " + f.mv + " mV, " + f.ma + " mA, " + (f.temp10 / 10) + "," + abs(f.temp10 % 10) + " Grad C, " +
                           (hw::charging() ? "lädt" : "lädt nicht")
                     : String("Akku: Ladestandsmesser antwortet nicht (I2C ") + WIBO_PIN_SDA + "/" + WIBO_PIN_SCL + ")";
    String l6 = String("WLAN \"") + rtcSsid + "\" " + lastRssi + " dBm, Kanal " + rtcChannel;
    String l7 = String("Speicher: ") + (ESP.getFreeHeap() / 1024) + " KB frei (min. " + (ESP.getMinFreeHeap() / 1024) + "), App " +
                (ESP.getSketchSize() / 1024) + " KB, frei " + (ESP.getFreeSketchSpace() / 1024) + " KB, Flash " + (uint32_t)(cache::usedBytes() / 1024) +
                "/" + (uint32_t)(cache::totalBytes() / 1024) + " KB";
    String l8 = String("Zeiten: WLAN ") + rtcT.wifi + ", Abruf " + rtcT.fetch + ", Zeichnen " + rtcT.draw + ", wach " + rtcT.awake + " ms";
    String l9 = String("Teilbild ") + (cfg.partial ? "an" : "aus") + " (voll alle " + cfg.fullEvery + ")" + (rtcPartialBad ? " gestört" : "") +
                ", schnell " + (fastOn() ? String("an (voll nach ") + cfg.fastEvery + ")" : String("aus")) + ", SPI " + spiText() + " MHz" +
                ", Diashow " + (cfg.slideMin ? String(cfg.slideMin) + " min" : String("aus")) + ", kritisch " + cfg.battCrit + " %";
    const String rb = rollback::reported();
    String l10 = String("Graustufen: ") + (cfg.grayLut ? String("Kandidat ") + cfg.grayLut : String("schwarzweiß")) +
                 (cfg.grayLut && !cfg.grayAllowed ? " (im Spiel aus)" : "") + "; Update: " +
                 (rollback::pending() ? String("unbestätigt, Start ") + rollback::boots() : rb.length() ? String("zurück von ") + rb : String("bestätigt"));
    String l11 = String("Bericht: ") + status;
    const char *lines[] = {l1.c_str(), l2.c_str(), l3.c_str(), l4.c_str(), l5.c_str(), l6.c_str(), l7.c_str(), l8.c_str(), l9.c_str(), l10.c_str(), l11.c_str()};
    screens::selfTest(lines, sizeof(lines) / sizeof(lines[0]),
                      "Taste: Spannung zeigen. Weiter lang: Graustufen. Zurück lang: Bericht senden. Einschaltknopf: Ende.");
  };
  show();
  status = sendReport("selftest") ? "gesendet" : "nicht gesendet (kein WLAN/Server)";
  show();
  bool newKeys = false;
  for (;;) {
    hw::Button b;
    const hw::Press pr = hw::waitPress(WIBO_SELFTEST_TIMEOUT_MS, b);
    if (pr == hw::OFF) powerOff();
    if (pr == hw::NO_PRESS || (pr == hw::SHORT && hw::lastWasPower())) break;
    if (pr == hw::SHORT) {
      const hw::KeySample k = hw::lastSample();
      lastKey = String(keyName(k.key, k.power)) + " (L1 " + k.l1 + " mV/roh " + k.r1 + ", L2 " + k.l2 + " mV/roh " + k.r2 + ")";
      newKeys = true;
    } else if (b == hw::NEXT && !hw::lastWasPower()) {
      grayCalib();
    } else if (b == hw::PREV) {
      status = sendReport("selftest") ? "erneut gesendet" : "nicht gesendet (kein WLAN/Server)";
      newKeys = false;
    }
    show();
  }
  // gemessene Tastendrücke mitschicken (zum Einmessen der Tastenleitern aus der Ferne)
  if (newKeys) sendReport("selftest-ende");
  Serial.println("[selbsttest] Ende");
  forgetShown();
}

// ---------------------------------------------------------------- ab 1.4.0
// X-Nets: gespeicherte SSIDs in ihrer Reihenfolge, je prozent-kodiert (nie Passwörter)
String netsHeader() {
  String out;
  for (int i = 0; i < cfg.netCount; i++) {
    if (i) out += ',';
    for (const char ch : cfg.nets[i].ssid) {
      const uint8_t c = (uint8_t)ch;
      if (isAlphaNumeric(c) || c == '-' || c == '_' || c == '.' || c == '~') out += (char)c;
      else {
        char hex[4];
        snprintf(hex, sizeof(hex), "%%%02X", c);
        out += hex;
      }
    }
  }
  return out;
}

// WLAN-Aufträge aus dem Spiel abholen (X-Wifi > 0) und Ergebnisse melden. Neues WLAN: nur merken, geprüft wird beim nächsten
// Aufwachen (tryCandidate). Entfernen und Reihenfolge wirken sofort – das gerade genutzte und das letzte WLAN bleiben.
void wifiSync(int pending) {
  if (WiFi.status() != WL_CONNECTED || pending < 0) return;
  String got, res;
  auto addRes = [&](const String &id, bool ok, const char *why) {
    if (res.length()) res += ',';
    res += String("{\"id\":") + jsonEsc(id) + ",\"ok\":" + (ok ? "true" : "false") + ",\"why\":" + jsonEsc(why ? why : "") + "}";
  };
  if (cfg.candResId.length()) addRes(cfg.candResId, cfg.candResOk, cfg.candResWhy.c_str());
  // selten: die Seitenverbindung freigeben, damit für die eigene TLS-Verbindung genug Speicher frei ist (Prefetch verbindet neu)
  if (pending > 0 || res.length()) api::disconnect();
  if (pending > 0) {
    static api::WifiOp ops[6];
    const int n = api::wifiFetch(cfg, ops, 6);
    bool changed = false, haveCand = cfg.cand.ssid.length() > 0;
    for (int i = 0; i < n; i++) {
      api::WifiOp &o = ops[i];
      if (o.op == "add") {
        if (haveCand) continue;  // ein neues WLAN nach dem anderen; der Server behält den Auftrag
        if (!o.ok) addRes(o.id, false, "Passwort nicht lesbar");
        else {
          cfg.setCandidate(o.id, o.ssid, o.pass, (uint8_t)constrain(o.prio, 0, WIBO_MAX_WIFI));
          haveCand = true;
          Serial.println("[wlan] neues WLAN aus dem Spiel empfangen - Prüfung beim nächsten Aufwachen");
        }
      } else if (o.op == "del") {
        const int k = cfg.find(o.ssid);
        if (k < 0) addRes(o.id, true, "");
        else if (cfg.netCount <= 1) addRes(o.id, false, "letztes WLAN bleibt gespeichert");
        else if (WiFi.SSID() == o.ssid) addRes(o.id, false, "wird gerade benutzt");
        else {
          cfg.removeWifi(k);
          changed = true;
          addRes(o.id, true, "");
        }
      } else if (o.op == "prio") {
        const int k = cfg.find(o.ssid);
        if (k < 0) addRes(o.id, false, "nicht gespeichert");
        else {
          cfg.moveWifi(k, o.prio);
          changed = true;
          addRes(o.id, true, "");
        }
      } else addRes(o.id, false, "unbekannt");
      if (got.length()) got += ',';
      got += jsonEsc(o.id);
      o.pass = "";  // nicht länger als nötig im Speicher
    }
    if (changed) cfg.save();
  }
  if ((got.length() || res.length()) && api::wifiAck(cfg, String("{\"got\":[") + got + "],\"res\":[" + res + "]}") && cfg.candResId.length())
    cfg.clearCandidateResult();
  api::setNets(netsHeader());
}

// Schnellwahl: zweiter Druck auf den Einschaltknopf binnen ms (nach dem Loslassen des ersten). Wird der zweite gehalten,
// schaltet das Gerät wie gewohnt aus.
bool secondPower(uint32_t ms) {
  if (WIBO_PIN_POWER < 0) return false;
  const uint32_t t0 = millis();
  while (hw::powerDown() && millis() - t0 < 1500) delay(5);
  const uint32_t t1 = millis();
  while (millis() - t1 < ms) {
    if (hw::powerDown()) {
      delay(30);
      if (!hw::powerDown()) continue;
      const uint32_t d = millis();
      while (hw::powerDown() && millis() - d < WIBO_OFF_MS) delay(10);
      if (millis() - d >= WIBO_OFF_MS) powerOff();
      delay(50);
      return true;
    }
    delay(10);
  }
  return false;
}

// kurzer Druck: auf Seiten mit Unterseiten Eintrag für Eintrag (Übersicht → 1 … n), darüber hinaus zur Nachbarseite
void stepShort(int &page, int &sub, int dir, int n) {
  const int s = subsOf(page);
  if (dir > 0) {
    if (s > 0 && sub < s) sub++;
    else {
      page = page % n + 1;
      sub = 0;
    }
  } else if (s > 0 && sub > 0) sub--;
  else {
    page = (page - 2 + n) % n + 1;
    sub = 0;
  }
}

// geänderter Bereich zweier Ebenen (wie cache::diffShown)
epd::Rect diffPlanes(const uint8_t *a, const uint8_t *b) {
  epd::Rect r;
  int minX = EPD_ROW, maxX = -1, minY = EPD_H, maxY = -1;
  for (int y = 0; y < EPD_H; y++) {
    const uint8_t *x = a + (size_t)y * EPD_ROW, *z = b + (size_t)y * EPD_ROW;
    if (!memcmp(x, z, EPD_ROW)) continue;
    int x0 = 0, x1 = EPD_ROW - 1;
    while (x[x0] == z[x0]) x0++;
    while (x[x1] == z[x1]) x1--;
    minX = min(minX, x0);
    maxX = max(maxX, x1);
    minY = min(minY, y);
    maxY = max(maxY, y);
  }
  if (maxY >= 0) {
    r.x0 = minX;
    r.x1 = maxX;
    r.y0 = minY;
    r.y1 = maxY;
  }
  return r;
}

// Testmuster der Teilaktualisierung (im Spiel angestoßen, X-Config pt=1): ein volles Bild, danach WIBO_PTEST_STEPS Teilbilder
// mit je einem geänderten Feld. Zeiten gehen mit X-Diag (fd, pd, pq, pt=1) an den Server. Läuft auch, wenn die
// Teilaktualisierung im Alltag aus ist – genau dafür ist es da. Nicht am Gerät erprobt.
void partialTestRun() {
  uint8_t *a = (uint8_t *)malloc(EPD_PLANE), *b = (uint8_t *)malloc(EPD_PLANE);
  if (!a || !b) {
    free(a);
    free(b);
    Serial.println("[epd] Testmuster: kein Speicher frei");
    return;
  }
  hw::setLowPower(true);
  memset(a, 0xFF, EPD_PLANE);
  screens::testPattern(a, 0, WIBO_PTEST_STEPS);
  uint32_t t0 = millis();
  epd::showBw(a);
  rtcFd = (uint16_t)min<uint32_t>(millis() - t0, 60000);
  rtcLastFull = max<uint32_t>(1, nowSecs());
  Serial.printf("[epd] Testmuster: volles Bild %u ms\n", rtcFd);
  bool ok = true;
  for (int step = 1; step <= WIBO_PTEST_STEPS && ok; step++) {
    memcpy(b, a, EPD_PLANE);
    screens::testPattern(b, step, WIBO_PTEST_STEPS);
    const epd::Rect r = diffPlanes(a, b);
    t0 = millis();
    ok = r.empty() || epd::showBwWindow(b, r);
    if (!ok) break;
    rtcPd = (uint16_t)min<uint32_t>(millis() - t0, 60000);
    if (rtcPq < 65535) rtcPq++;
    Serial.printf("[epd] Testmuster: Teilbild %d (%d Byte x %d Zeilen) %u ms\n", step, r.x1 - r.x0 + 1, r.y1 - r.y0 + 1, rtcPd);
    memcpy(a, b, EPD_PLANE);
    delay(400);
  }
  if (!ok) {
    Serial.println("[epd] Testmuster: Teilbild misslungen - voll gezeichnet");
    epd::showBw(b);
  }
  delay(2000);
  free(a);
  free(b);
  rtcPtDone = true;
  forgetShown();
}

// Kopfzeilen einer Seitenantwort auswerten, die den Zwischenspeicher betreffen: „zurück nach …“, Ausrichtung, Seitenauswahl.
// Ab 1.7.0 eigene Funktion: beim Abruf mit Bild läuft sie nach den Kopfzeilen und vor dem Speichern der übrigen Seiten (sonst
// verwürfe eine geänderte Seitenauswahl die gerade geholten Kopien)
void headApply(api::Frame &f) {
  f.headDone = true;
  if (f.homeSecs >= 0 && (uint32_t)f.homeSecs != cfg.homeSecs) {
    Serial.printf("[seite] zurück zu Seite 1 nach %d s (0 = nie)\n", f.homeSecs);
    cfg.homeSecs = (uint32_t)f.homeSecs;
    if (!f.orientChanged) cfg.save();
  }
  if (f.orientChanged) {
    cfg.orient = epd::orient();
    cfg.save();
    forgetShown();  // alle Seiten in der neuen Ausrichtung neu holen
    dropCache(f.stored ? cache::key(f.page, f.sub) : 0);
  }
  // andere Seitenauswahl oder Reihenfolge: Zwischenspeicher verwerfen (ältere Server ohne X-Page-Set: Seitenzahl)
  // nach einem Neustart ist der RTC-Speicher leer: dann zählt die im Flash gemerkte Kennung
  if (!rtcPageSet[0] && useCache) strlcpy(rtcPageSet, cache::setKey().c_str(), sizeof(rtcPageSet));
  const bool setChanged = f.pageSet.length() ? f.pageSet != rtcPageSet : f.pages != rtcPages;
  if (setChanged && useCache) {
    Serial.println("[speicher] Seitenauswahl geändert");
    dropCache(f.stored ? cache::key(f.page, f.sub) : 0);
    memset(rtcSubs, 0, sizeof(rtcSubs));
    memset(rtcAct, 0, sizeof(rtcAct));
  }
  strlcpy(rtcPageSet, f.pageSet.c_str(), sizeof(rtcPageSet));
  if (useCache) cache::setKey(f.pageSet);
}

// steht „pt=1“ (Testmuster) in X-Config?
bool configFlag(const String &c, const char *flag) {
  const String f = String(flag);
  int i = c.indexOf(f);
  while (i >= 0) {
    const int e = i + f.length();
    if ((i == 0 || c[i - 1] == ';') && (e == (int)c.length() || c[e] == ';')) return true;
    i = c.indexOf(f, i + 1);
  }
  return false;
}
}  // namespace

void setup() {
  Serial.begin(115200);
  delay(50);
  Serial.printf("\n[start] WiBoSim-Infomonitor %s\n", WIBO_FW_VERSION);
  rollback::begin();  // neue Firmware nach einem Update: Starts zählen, notfalls zurück auf die vorige
  hw::begin();
  epd::begin();
  if (rtcMagic != kMagic) {
    rtcMagic = kMagic;
    rtcPage = 1;
    rtcPages = 1;
    rtcLastInput = time(nullptr);
    rtcFails = 0;
    rtcErrorShown = rtcBlockedShown = false;
    forgetShown();
    memset(rtcOtaFailed, 0, sizeof(rtcOtaFailed));
    memset(rtcSsid, 0, sizeof(rtcSsid));
    rtcChannel = 0;
    rtcNoWifi = 0;
    memset(rtcCacheAt, 0, sizeof(rtcCacheAt));  // Kopien im Flash bleiben, gelten aber erst nach einer Bestätigung als frisch
    memset(rtcPageSet, 0, sizeof(rtcPageSet));
    rtcTakt = 300;
    rtcNextAt = 0;
    rtcRest = false;
    rtcNeedFull = true;
    rtcPartialN = 0;
    rtcPartialBad = false;
    rtcSlide = false;
    rtcCritShown = false;
    memset(rtcNote, 0, sizeof(rtcNote));
    memset(rtcAct, 0, sizeof(rtcAct));
    memset(&rtcT, 0, sizeof(rtcT));
    rtcNoBatch = 0;
    rtcBatchUsed = false;
    rtcActN = 0;
    rtcSub = 0;
    memset(rtcSubs, 0, sizeof(rtcSubs));
    memset(rtcSubAt, 0, sizeof(rtcSubAt));
    rtcJumpAt = 0;
    rtcLastFull = 0;
    rtcPq = rtcPd = rtcFd = 0;
    rtcPtDone = false;
    memset(&rtcOtaErr, 0, sizeof(rtcOtaErr));
    rtcOtaErrVer = rtcOtaLowVer = 0;
    rtcWakeN = 0;
    memset(rtcFld, 0, sizeof(rtcFld));
    rtcEpochOff = 0;
    rtcEpochOk = false;
    memset(rtcClockTxt, 0, sizeof(rtcClockTxt));
    rtcTickWake = false;
    memset(&rtcLease, 0, sizeof(rtcLease));
    rtcNetMode = 0;
    rtcCold = 0;
    rtcEnc = 0;
    rtcWire = 0;
    rtcTicks = 0;
    memset(rtcCalPos, 0, sizeof(rtcCalPos));
    rtcFastN = 0;
    rtcGhost = 0;
    rtcSq = rtcSd = rtcVh = rtcVs = 0;
    rtcWo = 0;
    rtcBu = false;
    rtcNoBundle = 0;
    rtcTx = rtcBz = 0;
    rtcWk = 0;
    memset(rtcTtl, 0, sizeof(rtcTtl));
    rtcOl = rtcOn = 0;
  }
  if (rtcNetMode == 2) rtcNetMode = 0;  // ab 1.6.0: nach dem Rückfall auf DHCP gilt wieder die neu gespeicherte Adresse
  rtcWakeN++;  // ab 1.4.4: jede Wachphase einmal (X-Diag wn)
  checkFactoryReset();
  cfg.load();
  applySpi();  // ab 1.7.0: 20 MHz, außer im Spiel auf sicher gestellt oder nach einem Rückfall
  epd::setOrient(cfg.orient);
  api::setGray(cfg.grayAllowed ? cfg.grayLut : 0);
  checkPowerOff();
  checkManualPortal();
  if (!cfg.hasWifi() || !cfg.server.length()) {
    Serial.println("[start] noch nicht eingerichtet");
    portal::run(cfg, cfg.hasWifi() ? portal::Mode::MANUAL : portal::Mode::SETUP, WIBO_PORTAL_TIMEOUT_MS);
    forgetShown();
    if (!cfg.hasWifi() || !cfg.server.length()) sleepFor(0);  // nur der Einschaltknopf weckt
  }

  // Akku kritisch (Vorgabe 5 %, vom Server einstellbar, nie unter 3 %): dauerhaftes Bild „Bitte laden“, Tiefschlaf bis zum
  // Einschaltknopf – außer das Gerät lädt gerade
  batteryPct = hw::battery();
  if (batteryPct >= 0 && batteryPct <= max<int>(3, cfg.battCrit) && !hw::charging()) {
    Serial.printf("[strom] Akku kritisch (%d %%) – bitte laden\n", batteryPct);
    if (!rtcCritShown) { screens::lowBattery(batteryPct); rtcCritShown = true; forgetShown(); }
    sleepFor(0);
  }
  rtcCritShown = false;
  updateCold();  // ab 1.6.0: unter 10 °C nur volle Bilder

  // vom Wecker (timer) oder vom Menschen (Einschaltknopf, Einstecken, Neustart): bestimmt, wie lange auf Tasten gewartet wird,
  // und in der Nachtruhe, ob der Server das Nachtbild oder die gewählte Seite schickt
  bool user = esp_sleep_get_wakeup_cause() != ESP_SLEEP_WAKEUP_TIMER;
  useCache = WIBO_PAGE_CACHE && !api::grayMode() && cache::begin();
  cache::setEpoch(rtcEpochOff, rtcEpochOk);  // ab 1.8.0

  // ab 1.6.0: Wecker nur für die Uhr (am Netzteil, Uhr-Feld auf dem angezeigten Bild, nächster Abruf noch nicht fällig):
  // Feld ohne WLAN nachzeichnen und weiterschlafen
  if (!user && rtcTickWake && cfg.paired() && rtcNextAt && nowSecs() + 30 < rtcNextAt) {
    awakeUser = false;
    tickClock();
    const uint32_t now = nowSecs();
    sleepFor(clockSleep(rtcNextAt > now + 20 ? rtcNextAt - now : 20));
  }
  rtcTickWake = false;

  // Diashow am Netzteil: Wecker vor dem nächsten Abruf und das Gerät lädt noch → nächste Seite aus dem Flash
  const bool slide = rtcSlide && !user && rtcNextAt && nowSecs() + 30 < rtcNextAt && cfg.slideMin > 0 && hw::charging();
  rtcSlide = false;
  // Seite wählen: Knopf weckt = weiterblättern (ab 1.4.0 auf Seiten mit Unterseiten zum nächsten Eintrag; zweimal kurz =
  // Schnellwahl); nach 10 Minuten ohne Tastendruck zurück auf Seite 1 bzw. die Seite des Tageszeit-Profils
  int page = rtcPage, sub = rtcSub;
  char wakeAct = 'W';
  if (slide) {
    page = page % max(1, rtcPages) + 1;
    sub = 0;
    Serial.printf("[diashow] lädt – Seite %d\n", page);
  } else if (cfg.homeSecs > 0 && sinceHold() >= cfg.homeSecs) {
    page = homePage();
    sub = 0;
  } else if (hw::wokeByButton()) {
    if (secondPower(WIBO_DOUBLE_MS)) {
      page = min<int>(max<int>(1, cfg.fav), max(1, rtcPages));
      sub = 0;
      wakeAct = 'F';
      Serial.printf("[tasten] Einschaltknopf zweimal → Schnellwahl, Seite %d\n", page);
    } else stepShort(page, sub, 1, max(1, rtcPages));
    rtcLastInput = time(nullptr);
  }
  // ab 1.3.2: Wecken per Einschaltknopf als Tastendruck mit Wirkung melden (Zeit ab dem Start)
  awakeUser = user;
  if (hw::wokeByButton()) actBegin(wakeAct, 'W', 0);
  // Kennwerte, Tastendrücke und einen Rückfall mit jedem Abruf melden (bis zum ersten erfolgreichen Abruf)
  api::setExtra(diagHeader(), keysHeader(), rollback::reported());
  api::setNets(netsHeader());  // ab 1.4.0: gespeicherte SSIDs (nur die Namen)

  if (!cfg.paired()) {
    ensureWifi();
    pair();
  }

  bool force = false;  // lang gedrückt: angezeigte Seite neu zeichnen und alle Seiten frisch holen
  bool calNow = false;  // Server bittet um das Einmessen der Tasten (X-Config kc=1, ab 1.3.1)
  bool ptestNow = false;  // ab 1.4.0: Server bittet um das Testmuster der Teilaktualisierung (X-Config pt=1)
  for (;;) {
    const uint32_t tStep = millis();
    const int want = cache::key(page, sub);  // ab 1.4.0: Seite bzw. Unterseite
    // planmäßiger Abruf fällig? (Ein Wecker nur für den Sprung zu Seite 1 kommt vorher und braucht kein WLAN.)
    const bool due = !user && (!rtcNextAt || nowSecs() + 30 >= rtcNextAt);
    const bool pass = due || force;  // Durchgang: alle Seiten holen
    if (!pass && fresh(want)) {
      // Kopie im Flash ist frisch: sofort zeichnen, ohne WLAN
      radioOff();
      if (rtcShown == want && tagFor(want) == rtcShownTag) {
        Serial.printf("[seite] Seite %d.%d wird schon angezeigt\n", page, sub);
        fieldAwake();
        tickClock();
        actDone('U');
      } else if (!drawCached(want)) {
        cacheAt(want) = 0;  // Kopie unlesbar: über das WLAN holen
        continue;
      } else actDone('F');
      rtcPage = page;
      rtcSub = sub;
      if (awakeUser && rtcOl < 65535) rtcOl++;  // ab 1.8.0
      Serial.printf("[zeit] Seitenwechsel ohne WLAN: %lu ms\n", (unsigned long)(millis() - tStep));
    } else {
      // ab 1.3.2: jemand wartet – irgendeine Kopie aus dem Flash sofort zeichnen (auch eine ältere), das WLAN verbindet sich
      // derweil im Hintergrund; danach bedingt nachladen (unverändert = 304, kein zweites Bild). Ohne Kopie: Hinweis
      // „lädt Seite N ...“ (nur per Teilaktualisierung).
      bool staleShown = false;
      if (!pass && useCache) {
        if (rtcShown == want && tagFor(want) == rtcShownTag) fieldAwake();
        else if (showable(want)) {
          wifiKick();
          if (drawCached(want)) {
            staleShown = true;
            rtcPage = page;
            rtcSub = sub;
            actDone('A');
            Serial.printf("[zeit] ältere Kopie von Seite %d.%d sofort gezeigt: %lu ms, lade nach …\n", page, sub, (unsigned long)(millis() - tStep));
          }
        } else {
          wifiKick();
          loadingHint(want);
        }
      }
      if (staleShown && hw::peekLatched() != hw::NONE) {
        // schon der nächste Druck gemerkt: nicht erst nachladen, gleich weiterblättern
        Serial.println("[tasten] nächster Druck wartet – Nachladen übersprungen");
      } else {
        if (!pass && rtcOn < 65535) rtcOn++;  // ab 1.8.0: Seitenwechsel per Taste mit WLAN
        ensureWifi();
        // ETag: der Kopie im Flash – in der Nachtruhe der des angezeigten Nachtbilds (das nicht zwischengespeichert wird)
        const String tag = force ? String() : rtcRest && !user && rtcShown == want ? String(rtcShownTag) : tagFor(want);
        // ab 1.3.1: Kennwerte (Ruhewerte der Tasten) und Tastendrücke bei jedem Abruf, nicht nur beim ersten nach dem Aufwachen
        api::setExtra(diagHeader(), keysHeader(), rollback::reported());
        api::setActs(actsHeader());  // ab 1.3.2: Wirkung der Tastendrücke
        const bool ptSent = rtcPtDone;
        const bool ofSent = rtcOtaErr.code != 0;  // ab 1.4.4: Grund eines misslungenen Updates geht mit diesem Abruf mit
        // ab 1.7.0: planmäßig angezeigte und alle übrigen Seiten in EINER Anfrage (ältere Server: 404 → frame, dann Sammelabruf)
        api::Frame f;
        static api::Batch bb;  // ab 1.8.0 statisch: mit 20 Plätzen zu groß für den Stapel neben TLS
        bool bundled = false, tried = false;
        if (pass && WIBO_BUNDLE && useCache && !rtcRest && rtcNoBundle == 0) {
          tried = true;
          const int n = min(max(1, rtcPages), WIBO_CACHE_MAX_PAGES);
          static String have[WIBO_CACHE_MAX_PAGES];
          static String haveSub[WIBO_CACHE_MAX_PAGES][WIBO_SUB_MAX];
          for (int p = 1; p <= WIBO_CACHE_MAX_PAGES; p++) {
            have[p - 1] = p != page && p <= n ? tagFor(p) : String();
            for (int k = 1; k <= WIBO_SUB_MAX; k++) haveSub[p - 1][k - 1] = p <= n && k <= subsOf(p) ? tagFor(cache::key(p, k)) : String();
          }
          f = api::bundle(cfg, page, sub, tag, batteryPct, WiFi.RSSI(), user ? "button" : "timer", have, n, true, haveSub, bb, headApply);
          if (bb.http == 404) {
            Serial.println("[speicher] Server ohne Abruf mit Bild – angezeigte Seite und Sammelabruf getrennt");
            rtcNoBundle = 48;  // etwa einen Tag lang nicht erneut fragen
            tried = false;
          } else bundled = f.http == 200;
        } else if (rtcNoBundle && pass) rtcNoBundle--;
        if (!tried) f = api::frame(cfg, page, sub, tag, batteryPct, WiFi.RSSI(), user ? "button" : "timer", useCache);
        rtcBu = bundled;
        switch (f.result) {
          case api::OK:
          case api::NOT_MODIFIED:
            break;
          case api::REVOKED:
            cfg.clearKey();
            forgetShown();
            dropCache();
            screens::revoked();
            pair();
            continue;
          case api::BLOCKED:
            if (!rtcBlockedShown) { screens::blocked(); rtcBlockedShown = true; forgetShown(); }
            sleepFor(3600);
          case api::SERVER_ERROR:
          case api::NET_ERROR:
            // ab 1.6.0: mit gespeicherter Adresse keine Verbindung zum Server → Adresse verwerfen, einmal mit DHCP versuchen
            if (f.result == api::NET_ERROR && rtcNetMode == 1) {
              Serial.println("[wlan] gespeicherte Adresse geht nicht – neu mit DHCP");
              dropLease();
              radioOff();
              continue;
            }
            actDone('X');
            // ab 1.3.2: Seite aus dem Flash mit „Offline“-Hinweis (wartet jemand: sofort), sonst wie bisher das Fehlerbild
            failed([] { screens::serverError("Bitte später erneut versuchen."); }, want, user && !staleShown);
            sleepBackoff();
        }
        if (!f.headDone) headApply(f);
        if (f.orientChanged && f.result == api::NOT_MODIFIED) {
          force = true;  // diese Seite gleich neu holen und zeichnen
          continue;
        }
        // ab 1.4.0: Unterseiten dieser Seite (ältere Server: keine), Sprung des Servers (Profil, Ereignis)
        if (f.subs >= 0 && f.page <= WIBO_CACHE_MAX_PAGES && f.subs != rtcSubs[f.page - 1]) {
          rtcSubs[f.page - 1] = (uint8_t)min(f.subs, WIBO_SUB_MAX);
          if (useCache) cache::trimSubs(f.page, rtcSubs[f.page - 1]);
        }
        if (f.jump.length()) {
          rtcJumpAt = time(nullptr);
          Serial.printf("[seite] Server springt zu Seite %d.%d (%s)\n", f.page, f.sub, f.jump == "e" ? "Ereignis" : "Tageszeit-Profil");
        }
        cfg.applyPages(f.fav, f.homePage);
        // ab 1.6.0: Uhrzeit des Servers, Uhr-Feld der Seite, Art und Größe der Übertragung
        if (f.now > 1000000000UL) {
          rtcEpochOff = (int32_t)((int64_t)f.now - (int64_t)time(nullptr));
          rtcEpochOk = true;
          cache::setEpoch(rtcEpochOff, true);  // ab 1.8.0: Uhrzeit in neuen Kopien
        }
        if (f.page >= 1 && f.page <= WIBO_CACHE_MAX_PAGES && f.sub == 0) rtcFld[f.page - 1] = api::parseField(f.field.c_str());
        if (f.result == api::OK) {
          rtcEnc = f.enc;
          rtcWire = f.wire;
        }
        page = rtcPage = f.page;
        sub = rtcSub = f.subs >= 0 ? f.sub : 0;
        const int got = cache::key(f.page, sub);
        rtcPages = f.pages;
        rtcFails = 0;
        rtcErrorShown = rtcBlockedShown = false;
        // erster erfolgreicher Abruf: neue Firmware bestätigt, Rückfall und Kennwerte gemeldet
        rollback::confirm();
        rollback::clearReport();
        hw::clearSamples();
        api::setExtra("", "", "");
        actsSent();
        api::setActs("");
        if (ptSent) rtcPtDone = false;  // Ergebnis des Testmusters ist beim Server
        if (ofSent) rtcOtaErr.code = 0;  // Grund des misslungenen Updates ist beim Server
        const bool wasPartial = cfg.partial;
        if (cfg.applyConfig(f.config)) applySpi();  // Teilaktualisierung, Diashow, Akku kritisch (Graustufen ab dem nächsten Start); ab 1.7.0 SPI, schnelles Blättern
        hw::applyKeyConfig(f.config);  // ab 1.3.1: eingemessene Tasten bzw. Zuordnung aus dem Spiel (kt)
        if (hw::keyTable().pending) uploadKeyCal("ok", true);  // Einmessung, die der Server noch nicht hat
        calNow = !keyCalDone && hw::calRequested(f.config);
        ptestNow = !rtcPtDone && configFlag(f.config, "pt=1") && !api::grayMode();
        if (cfg.partial && !wasPartial) rtcNeedFull = true;  // gemerktes Bild ist veraltet: erst einmal voll zeichnen
        if (f.pageId != "nacht") strlcpy(rtcNote, f.note.c_str(), sizeof(rtcNote));
        // ab 1.5.0: Aktionen der Seite (Nachtbild und Unterseiten: keine)
        if (f.page >= 1 && f.page <= WIBO_CACHE_MAX_PAGES && sub == 0)
          strlcpy(rtcAct[f.page - 1], f.pageId == "nacht" ? "" : f.act.c_str(), sizeof(rtcAct[0]));
        if (rtcRest && f.restSecs <= 0) rtcNeedFull = true;  // nach der Nachtruhe einmal voll zeichnen
        rtcRest = f.restSecs > 0;
        rtcT.fetch = f.ms;
        if (!rtcRest) rtcTakt = (uint32_t)f.refresh;
        rtcNextAt = nowSecs() + (uint32_t)f.refresh;
        if (useCache && f.pageId != "nacht" && f.page <= WIBO_CACHE_MAX_PAGES && (f.stored || f.result == api::NOT_MODIFIED))
          confirmed(got, f.ttl);
        if (bundled) applyBatch(bb, min(f.pages, WIBO_CACHE_MAX_PAGES));  // ab 1.7.0: übrige Seiten kamen mit
        wifiSync(f.wifi);  // ab 1.4.0: WLAN-Aufträge aus dem Spiel und Ergebnisse (WLAN ist noch an)
        maybeUpdate(f, user);
        // angezeigte Seite neu zeichnen? (geändert, andere Seite oder lang gedrückt)
        const bool redraw = force || f.plane || f.drawn || rtcShown != got || f.etag != rtcShownTag;
        auto draw = [&]() {
          const uint32_t t0 = millis();
          if (f.drawn) markShown(got, f.etag);  // Graustufen: schon im Display
          else if (f.plane) {
            // ohne Zwischenspeicher geholt: nachtragen (Unterseiten nur mit genug Platz)
            if (useCache && f.pageId != "nacht" && f.page <= WIBO_CACHE_MAX_PAGES && cache::room(got)) {
              cache::Meta m;
              strlcpy(m.etag, f.etag.c_str(), sizeof(m.etag));
              strlcpy(m.id, f.pageId.c_str(), sizeof(m.id));
              strlcpy(m.set, f.pageSet.c_str(), sizeof(m.set));
              m.orient = epd::orient();
              m.subs = sub == 0 ? (uint8_t)subsOf(f.page) : 0;
              if (cache::storePlane(got, m, f.plane)) confirmed(got, f.ttl);
            }
            stampClock(f.plane, got);  // ab 1.6.0
            drawKey = got;
            drawPlane(f.plane);
            api::release(f);
            markShown(got, f.etag);
            Serial.printf("[zeit] Zeichnen %lu ms\n", (unsigned long)(millis() - t0));
          } else if (redraw && !drawCached(got)) {
            Serial.println("[bild] keine lesbare Kopie – Seite neu holen");
            cacheAt(got) = 0;
            return false;
          }
          return true;
        };
        bool ok = true;
        const bool subsOk = f.subs >= 0;  // Server kennt Unterseiten
        if (pass) {
          // planmäßig: erst alle übrigen Seiten (WLAN ist ohnehin an; ab 1.7.0 meist schon mit dem Bild gekommen), dann WLAN aus
          // und zeichnen – spart Strom
          if (!bundled && !rtcRest && f.pageId != "nacht") prefetch(f.page, f.pages, true, user ? "button" : "timer", subsOk);
          radioOff();
          if (redraw) ok = draw();
          if (ok) {
            if (!redraw) fieldAwake();
            tickClock();  // ab 1.6.0: Bild unverändert, aber die Uhr ist weitergelaufen
            actDone(redraw ? 'N' : 'U');
          }
        } else {
          // jemand wartet auf das Bild: erst zeichnen, dann die Nachbarseiten nachladen, falls nicht frisch. Ab 1.7.0 laufen sie
          // schon während das Display zeichnet (BUSY, WIBO_BUSY_NET) – das WLAN geht so um die Zeichendauer früher aus
          netJob.on = f.pageId != "nacht";
          netJob.cur = f.page;
          netJob.pages = f.pages;
          netJob.subs = subsOk;
          const bool overlap = WIBO_BUSY_NET && (batteryPct < 0 || batteryPct >= WIBO_BUSY_NET_MIN_BATT);
          if (!overlap) netJob.on = false;
          if (redraw) ok = draw();
          if (ok) {
            if (!redraw) fieldAwake();
            tickClock();
            actDone(staleShown ? 'A' : redraw ? 'N' : 'U');
          }
          if (ok && f.pageId != "nacht" && (netJob.on || !overlap)) {
            netJob.on = true;  // noch nicht gelaufen (kein Bild, kein BUSY oder zu wenig Speicher): jetzt
            runNetJob(false);
          }
          netJob.on = false;
          radioOff();
        }
        api::release(f);
        cache::trim(f.pages);
        force = false;
        if (!ok) {
          force = true;
          continue;
        }
        Serial.printf("[zeit] Durchgang bis Bild %lu ms\n", (unsigned long)(millis() - tStep));
      }
    }

    // kurz wach bleiben für Tasten: kurz = blättern, lang = alles neu laden
    // ein Druck während Laden/Zeichnen geht nicht verloren
    radioOff();
    // im Spiel „Tasten einmessen“ gewählt: Assistent (WLAN ist aus; das Ergebnis geht danach an den Server)
    if (calNow) {
      calNow = false;
      keyCalib();
      user = true;
      rtcLastInput = time(nullptr);
      continue;  // danach die Seite wieder zeichnen
    }
    // ab 1.4.0: im Spiel „Testmuster“ gewählt – danach die Seite wieder aus dem Flash zeichnen
    if (ptestNow) {
      ptestNow = false;
      partialTestRun();
      continue;
    }
    hw::Button b = hw::takeLatched();
    const bool queued = b != hw::NONE;  // während Laden/Zeichnen gedrückt (ab 1.3.2 bis zu 3 gemerkt)
    // Einschaltknopf während Laden/Zeichnen gedrückt und noch gehalten: zum Ausschalten weiter messen
    if (hw::powerDown() && hw::powerHoldTime(WIBO_OFF_MS) >= WIBO_OFF_MS) powerOff();
    const hw::Press pr = queued ? hw::SHORT : waitClock(user ? WIBO_AWAKE_MS : WIBO_AWAKE_AUTO_MS, b);
    if (pr == hw::NO_PRESS) {
      const uint32_t now = nowSecs();
      uint32_t s = rtcNextAt > now + 20 ? rtcNextAt - now : 20;
      // Diashow am Netzteil (im Spiel eingeschaltet): beim Laden alle slideMin Minuten weiterblättern; auf Akku und in der
      // Nachtruhe nie
      rtcSlide = cfg.slideMin > 0 && !rtcRest && rtcPages > 1 && hw::charging();
      if (rtcRest) Serial.printf("[nacht] Nachtruhe – nächstes Bild in %lu s\n", (unsigned long)s);
      else if (rtcSlide) {
        s = min<uint32_t>(s, (uint32_t)cfg.slideMin * 60);
        Serial.printf("[diashow] lädt – nächste Seite in %lu s\n", (unsigned long)s);
      } else if (page != homePage() || sub != 0) {  // in der Nachtruhe nicht vorher zurückspringen (kein Neuzeichnen in der Nacht)
        const uint32_t since = sinceHold();
        const uint32_t home = cfg.homeSecs;
        if (home > 0) s = min<uint32_t>(s, since >= home ? 60 : home - since + 5);
      }
      if (!rtcSlide) s = clockSleep(s);  // ab 1.6.0: am Netzteil weckt die Uhr jede Minute (ohne WLAN)
      Serial.printf("[zeit] wach insgesamt %lu ms\n", (unsigned long)millis());
      sleepFor(s);
    }
    if (pr == hw::OFF) powerOff();
    rtcLastInput = time(nullptr);
    user = true;  // ab jetzt bedient jemand das Gerät: wieder 30 s wach
    awakeUser = true;
    const int n = max(1, rtcPages);
    // ab 1.4.0: Einschaltknopf kurz und gleich noch einmal → Schnellwahl (Lieblingsseite)
    const bool fav = pr == hw::SHORT && !queued && b == hw::NEXT && hw::lastWasPower() && secondPower(WIBO_DOUBLE_MS);
    // ab 1.3.2: Wirkung melden – Aktion und Übernahme jetzt, Bildquelle und Zeit, sobald das Bild steht
    actDone('-');  // ein noch offener Druck (ohne Bild) ist damit erledigt
    // ab 1.5.0: langer Druck auf eine Seitentaste löst auf Seiten mit Aktionen (X-Act) die Aktion aus statt neu zu laden
    String actId, actNonce;
    const bool doAct = !fav && actFor(page, sub, pr, b, actId, actNonce);
    actBegin(fav ? 'F' : doAct ? 'T' : pr == hw::SELFTEST || pr == hw::NOTE ? 'O' : pr == hw::LONG || pr == hw::LONG2 || b == hw::RELOAD ? 'R' : b == hw::NEXT ? 'N' : 'P',
             queued ? 'Q' : pr == hw::SHORT ? 'S' : 'L', millis());
    if (pr == hw::SELFTEST || pr == hw::NOTE) actDone('-');
    if (pr == hw::SELFTEST) {
      Serial.println("[tasten] \"Zurück\" gehalten → Selbsttest");
      selfTest();
      continue;  // danach die Seite wieder zeichnen
    }
    if (pr == hw::NOTE) {
      Serial.println("[tasten] \"Weiter\" gehalten → Meldung im Band als gelesen markieren");
      ensureWifi();
      if (api::noteDone(cfg, String(rtcNote))) {
        rtcNote[0] = 0;
        force = true;  // alle Seiten neu holen: das Band steht auf jeder Seite
      }
      continue;
    }
    if (doAct) {
      Serial.printf("[tasten] %s lang → Aktion %s auf Seite %d\n", b == hw::NEXT ? "Weiter" : "Zurück", actId.c_str(), page);
      ensureWifi();
      api::act(cfg, page, actId, actNonce);
      rtcAct[page - 1][0] = 0;  // gilt nur einmal; das neue Bild bringt die nächsten Aktionen mit
      cacheAt(cache::key(page, 0)) = 0;  // diese Seite gleich neu holen: Bestätigung im Band, neuer Stand
      continue;
    }
    if (fav) {
      page = min<int>(max<int>(1, cfg.fav), n);
      sub = 0;
      Serial.printf("[tasten] Einschaltknopf zweimal → Schnellwahl, Seite %d\n", page);
      continue;
    }
    // ab 1.4.0: langer Druck auf eine Seitentaste wechselt auf Seiten mit Unterseiten die Seite (kurz blättert dort durch die
    // Einträge); sonst – und mit dem Einschaltknopf – wie bisher alles neu laden
    const bool isLong = pr == hw::LONG || pr == hw::LONG2;  // LONG2 („Zurück“ 2,5 s) ohne Aktion wie bisher lang
    const bool pageJump = isLong && b != hw::RELOAD && !hw::lastWasPower() && subsOf(page) > 0;
    if (pageJump) {
      const int dir = b == hw::NEXT ? 1 : -1;
      page = ((page - 1 + dir) % n + n) % n + 1;
      sub = 0;
      Serial.printf("[tasten] %s lang → Seite %d\n", b == hw::NEXT ? "Weiter" : "Zurück", page);
    } else if (isLong || b == hw::RELOAD) {
      Serial.println(isLong ? "[tasten] lang gedrückt → alle Seiten neu laden" : "[tasten] Taste „Neu laden“ → alle Seiten neu laden");
      force = true;
    } else {
      stepShort(page, sub, b == hw::NEXT ? 1 : -1, n);
      // ab 1.3.2: weitere gemerkte Drücke gleich mitnehmen – mehrmals „Weiter“ blättert entsprechend weiter, gezeichnet wird
      // nur die Endseite
      while (hw::peekLatched() == hw::NEXT || hw::peekLatched() == hw::PREV) {
        actDone('Z');
        const hw::Button q = hw::takeLatched();
        actBegin(q == hw::NEXT ? 'N' : 'P', 'Q', millis());
        stepShort(page, sub, q == hw::NEXT ? 1 : -1, n);
      }
      Serial.printf("[tasten] %s → Seite %d.%d\n", b == hw::NEXT ? "Weiter" : "Zurück", page, sub);
    }
  }
}

void loop() {}
