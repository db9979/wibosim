// Geräte-API des Spiels (server/src/routes/eink.js). Der Lese-Schlüssel geht nur als Bearer an /api/device/*.
#pragma once
#include <Arduino.h>

#include "config.h"
#include "settings.h"

namespace api {
struct Pairing {
  String id, secret, code;
  int expiresIn = 600;
  int poll = 5;
};

enum Result : uint8_t { OK, NOT_MODIFIED, REVOKED, BLOCKED, NET_ERROR, SERVER_ERROR };

struct Frame {
  Result result = NET_ERROR;
  int http = 0;
  int refresh = 300;  // Sekunden bis zum nächsten Bild
  int page = 1, pages = 1;
  String etag, firmwareTarget;
  bool updateNow = false;  // ab 1.4.3: Einstellung „Sofort“ – auch nach einem Tastendruck installieren
  bool orientChanged = false;  // Server hat eine andere Ausrichtung geschickt (schon übernommen)
  int homeSecs = -1;  // Sekunden ohne Tastendruck bis zurück zu Seite 1 (0 = nie, -1 = nicht gesendet)
  int restSecs = -1;  // Nachtruhe: Sekunden bis zu ihrem Ende (X-Rest, ab Server mit Nachtruhe; -1 = nicht gesendet)
  uint8_t *plane = nullptr;  // Schwarzweiß: vollständig geladenes Bild (noch nicht gezeichnet) – show() bzw. release()
  String pageId;             // X-Page-Id ("nacht" = Nachtbild, wird nicht zwischengespeichert)
  String pageSet;            // X-Page-Set (Kennung der Seitenauswahl; ältere Server: leer)
  bool stored = false;       // Bild liegt im Flash-Zwischenspeicher (statt in plane)
  bool drawn = false;        // Graustufen: schon direkt ins Display gezeichnet
  String config;             // X-Config (ab 1.3.0: Teilaktualisierung, Diashow, Akku kritisch, Graustufen erlaubt)
  String note;               // X-Note (ab 1.3.0: Kennung der Meldung im Band; leer = keine)
  uint32_t ms = 0;           // Dauer des Abrufs
  // ab 1.4.0 (ältere Server senden es nicht: -1 bzw. leer)
  int sub = 0;               // X-Sub: geschickte Unterseite (0 = die Seite selbst)
  int subs = -1;             // X-Subs: Zahl der Unterseiten dieser Seite
  int fav = -1;              // X-Fav: Lieblingsseite (Schnellwahl)
  int homePage = -1;         // X-Home-Page: Seite für „zurück nach …“ (Tageszeit-Profil)
  String jump;               // X-Jump: "p" Profil, "e" Ereignis – der Server hat eine andere Seite geschickt
  int wifi = -1;             // X-Wifi: offene WLAN-Aufträge aus dem Spiel
  String act;                // ab 1.5.0: X-Act „nonce/n/p/e“ – Aktionen dieser Seite je Taste (leer = keine)
  // ab 1.6.0
  uint8_t enc = 0;           // Art der Übertragung: 0 roh, 1 gepackt (rle), 2 Differenz (delta), 3 Differenz verworfen → voll
  uint32_t wire = 0;         // Byte über die Leitung (Bild)
  String field;              // X-Field: Uhr-Felder „k:x:y:w:h:s:f:t+…“ („-“ bzw. leer = keine)
  uint32_t now = 0;          // X-Now: Uhrzeit des Servers (Sekunden seit 1970; 0 = nicht gesendet)
  // ab 1.7.0
  bool headDone = false;     // Kopfzeilen schon ausgewertet (Abruf mit Bild: vor den Bildern, main.cpp headApply)
  // ab 1.8.0
  int ttl = -1;              // X-Ttl: so viele Sekunden gilt die Kopie ohne Nachfrage (-1 = nicht gesendet, 0 = nicht zwischenspeichern)
};

// ab 1.6.0: Uhr-Feld einer Seite (X-Field „k:x:y:w:h:s:f:t“, mehrere mit „+“): k 1 = Wochentag und Uhrzeit (t = Versatz der
// Zeitzone in s), 2 = Countdown (t = Ziel in s seit 1970); Lage im Hochformat; s Schriftgröße, f Bits (1 weiß auf Schwarz,
// 2 rechtsbündig, ab 1.9.0 4 mittig); ns = kein Zustandsfeld auf diesem Bild (Tastenschild unten links);
// ab 1.9.0: k 3 = großer Countdown „H:MM“ (Kennung „cg“, Seite Countdown; Schrift bis Größe 16)
struct Field {
  uint8_t k = 0, ns = 0, s = 2, f = 0;
  int16_t x = 0, y = 0, w = 0, h = 0;
  int32_t t = 0;
};
// X-Field lesen (ein Uhr-Feld je Seite reicht: Meldungen bzw. Briefing); leer/„-“ = keins
Field parseField(const char *s);

// ab 1.6.0: Fähigkeiten dieser Firmware (Kopfzeile X-Cap): Aktionen, gepackte Bilder, Differenzbilder, Uhr-Felder;
// ab 1.7.0: schnelle Wellenform (fast, X-Config ft/fn/fx), Abruf mit Bild und Sammelteil (bundle), SPI-Takt (spi, X-Config sp);
// ab 1.8.0: Gültigkeit je Seite (ttl: X-Ttl, 11. Feld im Sammelteil mit ttl=1), Zwischenspeicher für 20 Plätze (p20)
// ab 1.9.0: großer Countdown (cg, Uhr-Feld „cg“)
#define WIBO_CAPS "act,rle,delta,clk,fast,bundle,spi,ttl,p20,cg"

// Graustufen nur, wenn am Gerät eine Wellenform gewählt und vom Server erlaubt ist; sonst „bw“
bool grayMode();
// gewählte Graustufen-Wellenform (0 = schwarzweiß)
void setGray(uint8_t lut);
uint8_t grayLut();
// zusätzliche Kopfzeilen für jeden Seitenabruf (ab 1.3.0): X-Diag (Kennwerte), X-Keys (Tastendrücke mit Spannungen),
// X-Rollback (Version, von der das Gerät zurückgefallen ist). Leer = nicht senden.
void setExtra(const String &diag, const String &keys, const String &rollback);
// ab 1.3.2: X-Acts – was aus jedem Tastendruck wurde (main.cpp actsHeader); leer = nicht senden
void setActs(const String &acts);
// ab 1.4.0: X-Nets – gespeicherte SSIDs (prozent-kodiert, durch Komma getrennt); leer = nicht senden
void setNets(const String &nets);
// ab 1.7.0: X-Spi – SPI-Takt des Displays in MHz, nach einem Rückfall mit Grund („20“, „10/k“ kein BUSY, „10/b“ BUSY-Zeit,
// „10/s“ im Spiel auf sicher gestellt)
void setSpi(const String &spi);
// Selbsttest-Bericht (JSON) an den Server: POST /api/device/report; true = angenommen
bool report(const Settings &s, const String &json);
// Ergebnis „Tasten einmessen“ (ab 1.3.1, JSON) an den Server: POST /api/device/keycal; liefert den Stand (rev) der
// Tastentabelle beim Server, 0 = nur angenommen (z. B. Abbruch), -1 = nicht angenommen (Netz/Server)
int keyCal(const Settings &s, const String &json);
// Meldung im Band als gelesen markieren: POST /api/device/note/done {id}; true = erledigt
bool noteDone(const Settings &s, const String &id);
// ab 1.5.0: Aktion per Taste (Tagestipp, Abstimmung): POST /api/device/act {page, act, nonce}; liefert den HTTP-Status
// (200 gespeichert, 409 veraltet/schon abgegeben, 410 Frist vorbei, 429 zu viele; <= 0 Netzfehler). Die Bestätigung
// steht danach im Band der Seite (neu laden).
int act(const Settings &s, int page, const String &id, const String &nonce);
bool pairStart(const Settings &s, Pairing &p);
// Einrichtungsbild mit Code und QR-Code vom Server auf das Display
bool pairScreen(const Settings &s, const Pairing &p);
// "waiting" | "paired" | "expired" | "unknown" | "revoked" | "" (Netzfehler); bei "paired" sind key und name gesetzt
String pairPoll(const Settings &s, const Pairing &p, String &key, String &name);
// Seite holen. Schwarzweiß: Bild nur vollständig in den Speicher laden (f.plane) – gezeichnet wird mit show(), nachdem das
// WLAN aus ist. Graustufen: direkt ins Display. Bei 304 bleibt das Display unberührt.
// wake: "timer" (von selbst aufgewacht) oder "button" (Taste, Einschaltknopf, Start) – Kopfzeile X-Wake.
// toCache: Schwarzweiß-Bild direkt in den Flash-Zwischenspeicher (cache.h) statt in den RAM (außer dem Nachtbild);
// prefetch: Seite nur für den Zwischenspeicher (X-Prefetch: 1, gilt beim Server nicht als angezeigt).
// Alle Abrufe nutzen eine Verbindung (Keep-Alive, eine TLS-Sitzung), bis disconnect() oder das WLAN ausgeht.
// ab 1.4.0: sub = Unterseite (0 = die Seite selbst; im Flash unter cache::key(page, sub))
Frame frame(const Settings &s, int page, int sub, const String &etag, int battery, int rssi, const char *wake, bool toCache = false, bool prefetch = false);
// Sammelabruf (ab 1.3.2, GET /api/device/frames): alle Seiten außer skip in einer Antwort, je Seite bedingt (have[p-1] =
// ETag der Kopie von Seite p, leer = keine). Neue Bilder gehen direkt in den Flash-Zwischenspeicher, unveränderte kosten nur
// eine Kopfzeile. Über dieselbe Keep-Alive-Verbindung wie frame(). http 404 = Server kennt den Sammelabruf nicht (älter).
struct Batch {
  int http = 0;                                  // HTTP-Status (<= 0 Netzfehler)
  int stored = 0, same = 0, failed = 0;          // neu gespeichert, unverändert (304), nicht gespeichert
  uint8_t state[WIBO_CACHE_MAX_PAGES] = {0};     // je Seite: 0 nicht dabei, 1 unverändert, 2 neu gespeichert, 3 Fehler
  // ab 1.4.0 (nur mit wantSubs): Zahl der Unterseiten je Seite (255 = unbekannt) und Zustand je Unterseite wie state
  uint8_t subs[WIBO_CACHE_MAX_PAGES];
  uint8_t subState[WIBO_CACHE_MAX_PAGES][WIBO_SUB_MAX] = {{0}};
  Batch() {
    memset(subs, 255, sizeof(subs));
    memset(ttl, 0xFF, sizeof(ttl));  // -1
  }
  bool broken = false;                           // Antwort mittendrin abgebrochen (Verbindung geschlossen)
  String pageSet;                                // X-Page-Set der Antwort
  uint32_t ms = 0;
  // ab 1.5.0: Aktionen je Seite (7. Feld, „nonce/n/p/e“; leer = keine); acts = der Server hat das Feld geschickt
  char act[WIBO_CACHE_MAX_PAGES][28] = {{0}};
  bool acts = false;
  // ab 1.6.0 (z=1): Uhr-Felder je Seite (wie X-Field; leer = keine), Byte über die Leitung, Differenzen verworfen
  Field field[WIBO_CACHE_MAX_PAGES];
  uint32_t wire = 0;
  int deltaBad = 0;
  // ab 1.8.0 (ttl=1): Gültigkeit je Seite [p-1][0] bzw. Unterseite [p-1][k] in Minuten (-1 = nicht gesendet; klein gehalten,
  // die Antwort liegt auf dem Stapel)
  int16_t ttl[WIBO_CACHE_MAX_PAGES][WIBO_SUB_MAX + 1];
};
// ab 1.4.0: wantSubs = auch die Unterseiten (subs=1; haveSub[p-1][k-1] = ETag der Kopie von Unterseite k der Seite p)
Batch frames(const Settings &s, int skip, const String *have, int n, bool wantSubs = false, const String (*haveSub)[WIBO_SUB_MAX] = nullptr);
// ab 1.7.0: angezeigte Seite und alle übrigen in EINER Anfrage (GET /api/device/bundle): Kopfzeilen und Ergebnis wie frame()
// (mit Zwischenspeicher: das Bild liegt danach im Flash, f.stored), die übrigen Seiten wie frames() in b. onHead (optional)
// läuft nach den Kopfzeilen, bevor Bilder gespeichert werden. b.http 404 = Server kennt den Abruf nicht (dann frame + frames).
Frame bundle(const Settings &s, int page, int sub, const String &etag, int battery, int rssi, const char *wake, const String *have, int n, bool wantSubs,
             const String (*haveSub)[WIBO_SUB_MAX], Batch &b, void (*onHead)(Frame &) = nullptr);
// ab 1.4.0: WLAN-Aufträge aus dem Spiel (GET /api/device/wifi, nur über HTTPS). Passwörter kommen mit AES-256-GCM
// verschlüsselt (Schlüssel = HMAC-SHA-256(Lese-Schlüssel, "wibo-wifi-wire-v1"), Zusatzdaten = Auftrags-ID) und werden hier
// entschlüsselt. Liefert die Zahl der Aufträge, -1 = Netz/Server, -2 = kein HTTPS
struct WifiOp {
  String id, op, ssid, pass;  // op: "add" | "del" | "prio"
  int prio = 0;
  bool ok = true;              // Passwort ließ sich entschlüsseln
};
int wifiFetch(const Settings &s, WifiOp *ops, int max);
// Bestätigung an den Server (POST /api/device/wifi/ack, JSON {got: [...], res: [...]}); true = angenommen
bool wifiAck(const Settings &s, const String &json);
// offene Verbindung schließen (vor dem Abschalten des WLANs und vor einem Update)
void disconnect();
// geladenes Bild zeichnen und freigeben (ohne Bild: nichts)
void show(Frame &f);
// geladenes Bild verwerfen (z. B. vor einem Update)
void release(Frame &f);
// ab 1.4.4: Grund eines misslungenen Updates (geht beim nächsten Abruf als X-Diag of/oh/oe/ov an den Server,
// Bedeutung der Codes: server/src/eink/devices.js OTA_FAIL)
enum OtaFail : uint8_t { OTA_OK = 0, OTA_HTTP = 1, OTA_ANSWER = 2, OTA_BEGIN = 3, OTA_STREAM = 4, OTA_WRITE = 5, OTA_SHA = 6, OTA_END = 7, OTA_BATTERY = 8, OTA_CONNECT = 9 };
struct OtaError {
  uint8_t code = OTA_OK;  // OtaFail
  int16_t http = 0;       // HTTP-Status bzw. Fehler von HTTPClient (< 0); bei OTA_BATTERY der Ladestand in %
  int16_t err = 0;        // Update.getError()
};
// OTA: Abbild laden, SHA-256 prüfen, installieren; true = Neustart nötig. err (optional): Grund bei false
bool ota(const Settings &s, const String &expectVersion, OtaError *err = nullptr);
// Versionsvergleich "1.2.3": -1, 0, 1
int cmpVersion(const String &a, const String &b);
}  // namespace api
