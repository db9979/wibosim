#include "portal.h"

#include <DNSServer.h>
#include <WebServer.h>
#include <WiFi.h>
#include <esp_random.h>

#include "config.h"
#include "hw.h"
#include "screens.h"

namespace portal {
namespace {
constexpr uint32_t kIdleAfterChangeMs = 120000;  // nach einer Änderung: so lange ohne Eingabe, dann Neustart

WebServer server(80);
DNSServer dns;
Settings *cfg = nullptr;
Mode mode = Mode::SETUP;
bool changed = false;
bool done = false;
uint32_t deadline = 0;

struct Seen {
  String ssid;
  int rssi;
};
Seen seen[20];
int seenCount = 0;

String esc(const String &s) {
  String o;
  for (char c : s) {
    switch (c) {
      case '&': o += "&amp;"; break;
      case '<': o += "&lt;"; break;
      case '>': o += "&gt;"; break;
      case '"': o += "&quot;"; break;
      case '\'': o += "&#39;"; break;
      default: o += c;
    }
  }
  return o;
}

// sichtbare Netze (je Name das stärkste), für die Auswahlliste
void scan() {
  Serial.println("[portal] suche WLANs in der Nähe …");
  const int n = WiFi.scanNetworks();
  seenCount = 0;
  for (int i = 0; i < n; i++) {
    const String s = WiFi.SSID(i);
    if (!s.length()) continue;
    int j = 0;
    while (j < seenCount && seen[j].ssid != s) j++;
    if (j < seenCount) {
      if (WiFi.RSSI(i) > seen[j].rssi) seen[j].rssi = WiFi.RSSI(i);
      continue;
    }
    if (seenCount >= (int)(sizeof(seen) / sizeof(seen[0]))) continue;
    seen[seenCount++] = {s, WiFi.RSSI(i)};
  }
  WiFi.scanDelete();
  // stärkste zuerst
  for (int i = 1; i < seenCount; i++)
    for (int j = i; j > 0 && seen[j].rssi > seen[j - 1].rssi; j--) std::swap(seen[j], seen[j - 1]);
  Serial.printf("[portal] %d WLANs gefunden\n", seenCount);
}

const char *strength(int rssi) { return rssi >= -60 ? "gut" : rssi >= -72 ? "mittel" : "schwach"; }

const char kHead[] PROGMEM =
    "<!doctype html><html lang=\"de\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
    "<title>WiBoSim Infomonitor</title><style>body{font-family:system-ui,sans-serif;max-width:28rem;margin:1.5rem auto;padding:0 1rem;"
    "color:#111}label{display:block;margin:1rem 0 .3rem;font-weight:600}input,select{width:100%;box-sizing:border-box;font-size:1.05rem;"
    "padding:.6rem;border:1px solid #888;border-radius:.4rem}button{margin-top:1.4rem;width:100%;font-size:1.1rem;padding:.8rem;border:0;"
    "border-radius:.4rem;background:#1d4ed8;color:#fff}p{line-height:1.45}.k{color:#555;font-size:.9rem}h2{margin-top:2rem;font-size:1.15rem}"
    "ul{list-style:none;padding:0}li{display:flex;align-items:center;gap:.6rem;padding:.4rem 0;border-bottom:1px solid #ddd}"
    "li span{flex:1;word-break:break-all}li form{margin:0}li button{margin:0;width:auto;font-size:.95rem;padding:.4rem .8rem;background:#b91c1c}"
    ".ok{background:#dcfce7;padding:.6rem;border-radius:.4rem}.done{background:#15803d}</style></head><body>";

void page(int code, const String &body) {
  server.sendHeader("Cache-Control", "no-store");
  server.send(code, "text/html; charset=utf-8", String(FPSTR(kHead)) + body + "</body></html>");
}

void problem(const String &text) {
  page(400, String("<h1>Bitte prüfen</h1><p>") + text + "</p><p><a href=\"/\">Zurück</a></p>");
}

void seeOther(const char *to) {
  server.sendHeader("Location", to, true);
  server.send(303, "text/plain", "");
}

void handleRoot() {
  String h = mode == Mode::SETUP ? "<h1>Infomonitor einrichten</h1>" : "<h1>WLANs verwalten</h1>";
  const String m = server.arg("m");
  if (m == "ok") h += "<p class=\"ok\">Gespeichert. Du kannst weitere WLANs hinzufügen oder unten auf „Fertig“ tippen.</p>";
  if (m == "del") h += "<p class=\"ok\">Gelöscht.</p>";
  h += "<p>Das Gerät verbindet sich automatisch mit dem stärksten erreichbaren der gespeicherten WLANs (nur 2,4 GHz) – "
       "praktisch, wenn es zwischen Zuhause und Büro wechselt. Es speichert nur WLAN-Namen, Passwörter und die Adresse des Spiels;"
       " Passwörter werden nie angezeigt.</p>";
  if (cfg->paired()) h += "<p class=\"k\">Das Gerät ist mit dem Spiel gekoppelt. Das bleibt so, solange die Adresse des Spiels gleich bleibt.</p>";

  h += "<h2>Gespeicherte WLANs (" + String(cfg->netCount) + " von " + String(WIBO_MAX_WIFI) + ")</h2>";
  if (!cfg->netCount) h += "<p class=\"k\">Noch keines.</p>";
  else {
    h += "<ul>";
    for (int i = 0; i < cfg->netCount; i++) {
      const String s = esc(cfg->nets[i].ssid);
      h += "<li><span>" + s + "</span><form method=\"post\" action=\"/del\"><input type=\"hidden\" name=\"ssid\" value=\"" + s +
           "\"><button type=\"submit\">Löschen</button></form></li>";
    }
    h += "</ul>";
  }

  h += "<h2>WLAN hinzufügen</h2><form method=\"post\" action=\"/save\"><label for=\"n\">WLAN in der Nähe</label>"
       "<select id=\"n\" onchange=\"document.getElementById('s').value=this.value\"><option value=\"\">Bitte wählen …</option>";
  for (int i = 0; i < seenCount; i++) {
    const String s = esc(seen[i].ssid);
    h += "<option value=\"" + s + "\">" + s + " (" + strength(seen[i].rssi) + (cfg->find(seen[i].ssid) >= 0 ? ", gespeichert" : "") + ")</option>";
  }
  h += "</select><label for=\"s\">WLAN-Name</label><input id=\"s\" name=\"ssid\" maxlength=\"32\" autocomplete=\"off\""
       " placeholder=\"auswählen oder eintippen\"";
  if (!cfg->netCount) h += " required";
  h += "><label for=\"p\">Passwort</label><input id=\"p\" name=\"pass\" type=\"password\" maxlength=\"63\" autocomplete=\"off\">"
       "<p class=\"k\">Leer lassen bei offenem WLAN. Bei einem schon gespeicherten WLAN ersetzt ein neues Passwort das alte; leer behält es.</p>"
       "<label for=\"u\">Adresse des Spiels</label><input id=\"u\" name=\"server\" type=\"url\" required maxlength=\"120\" placeholder=\"https://…\" value=\"";
  h += esc(cfg->server);
  h += "\"><p class=\"k\">So wie du WiBoSim im Browser öffnest, z. B. https://boerse.example.org. Eine andere Adresse erfordert neues Koppeln.</p>"
       "<label for=\"m\">Einrichtungs-WLAN an neuem Standort (Minuten)</label><input id=\"m\" name=\"pmin\" type=\"number\" min=\"0\" max=\"30\" value=\"";
  h += String(cfg->portalMin);
  h += "\"><p class=\"k\">Ist keines der gespeicherten WLANs erreichbar, öffnet das Gerät so lange dieses Einrichtungs-WLAN (0 = nie).</p>"
       "<button type=\"submit\">Speichern</button></form>";
  if (cfg->hasWifi() && cfg->server.length())
    h += "<form method=\"post\" action=\"/done\"><button class=\"done\" type=\"submit\">Fertig – jetzt verbinden</button></form>";
  h += "<p class=\"k\">Firmware " WIBO_FW_VERSION "</p>";
  page(200, h);
}

void touched() {
  changed = true;
  deadline = millis() + kIdleAfterChangeMs;
}

void handleSave() {
  String ssid = server.arg("ssid"), pass = server.arg("pass"), url = server.arg("server"), pmin = server.arg("pmin");
  ssid.trim();
  url.trim();
  while (url.endsWith("/")) url.remove(url.length() - 1);
  if (!ssid.length() && !cfg->netCount) return problem("Bitte ein WLAN wählen oder seinen Namen eintippen.");
  if (ssid.length() > 32 || pass.length() > 63) return problem("WLAN-Name (höchstens 32 Zeichen) oder Passwort (höchstens 63) ist zu lang.");
  if (pass.length() && pass.length() < 8) return problem("Ein WLAN-Passwort hat mindestens 8 Zeichen (bei offenem WLAN leer lassen).");
  if (!(url.startsWith("http://") || url.startsWith("https://")) || url.length() > 120)
    return problem("Die Adresse des Spiels muss mit http:// oder https:// beginnen.");
  const int known = ssid.length() ? cfg->find(ssid) : -1;
  if (ssid.length() && known < 0 && cfg->netCount >= WIBO_MAX_WIFI)
    return problem(String("Es sind schon ") + WIBO_MAX_WIFI + " WLANs gespeichert. Bitte zuerst eines löschen.");

  if (ssid.length()) {
    if (known < 0) {
      cfg->addWifi(ssid, pass);
      Serial.printf("[portal] WLAN \"%s\" hinzugefügt (%d von %d)\n", ssid.c_str(), cfg->netCount, WIBO_MAX_WIFI);
    } else if (pass.length()) {
      cfg->addWifi(ssid, pass);
      Serial.printf("[portal] neues Passwort für WLAN \"%s\" gespeichert\n", ssid.c_str());
    }
  }
  if (url != cfg->server) {
    cfg->server = url;
    if (cfg->key.length()) Serial.println("[portal] Adresse des Spiels geändert – das Gerät muss neu gekoppelt werden");
    cfg->key = "";  // anderer Server: neu koppeln
    cfg->name = "";
  }
  if (pmin.length()) {
    const long v = pmin.toInt();
    cfg->portalMin = (uint8_t)(v < 0 ? 0 : v > 30 ? 30 : v);
  }
  cfg->save();
  touched();
  seeOther("/?m=ok");
}

void handleDelete() {
  const int i = cfg->find(server.arg("ssid"));
  if (i >= 0) {
    Serial.printf("[portal] WLAN \"%s\" gelöscht\n", cfg->nets[i].ssid.c_str());
    cfg->removeWifi(i);
    cfg->save();
    touched();
  }
  seeOther("/?m=del");
}

void handleDone() {
  page(200, "<h1>Fertig</h1><p>Das Einrichtungs-WLAN schließt sich, das Gerät verbindet sich mit dem stärksten erreichbaren gespeicherten WLAN."
            " Ist es noch nicht gekoppelt, zeigt das Display gleich einen Code – den gibst du im Spiel unter Einstellungen › Infomonitor ein.</p>");
  done = true;
}

void redirect() {
  server.sendHeader("Location", String("http://") + WiFi.softAPIP().toString() + "/", true);
  server.send(302, "text/plain", "");
}

String apPassword() {
  char b[9];
  snprintf(b, sizeof(b), "%08lu", (unsigned long)(esp_random() % 100000000UL));
  return String(b);
}

void close() {
  delay(300);  // letzte Antwortseite noch ausliefern
  server.handleClient();
  server.stop();
  dns.stop();
  WiFi.softAPdisconnect(true);
  WiFi.scanDelete();
  WiFi.mode(WIFI_OFF);
}
}  // namespace

Result run(Settings &s, Mode m, uint32_t timeoutMs, const char *title, const char *reason) {
  cfg = &s;
  mode = m;
  changed = done = false;
  WiFi.persistent(false);
  WiFi.disconnect();
  WiFi.mode(WIFI_AP_STA);
  scan();
  // Ist schon ein WLAN gespeichert, bekommt das Einrichtungs-WLAN ein Passwort, das nur auf dem Display steht –
  // sonst könnte jeder in der Nähe Netze löschen oder die Adresse des Spiels ändern.
  const bool locked = s.hasWifi();
  const String apPass = locked ? apPassword() : String();
  WiFi.softAP(WIBO_AP_NAME, locked ? apPass.c_str() : nullptr);
  delay(200);
  const IPAddress ip = WiFi.softAPIP();
  dns.start(53, "*", ip);
  server.on("/", HTTP_GET, handleRoot);
  server.on("/save", HTTP_POST, handleSave);
  server.on("/del", HTTP_POST, handleDelete);
  server.on("/done", HTTP_POST, handleDone);
  server.onNotFound(redirect);  // Captive Portal: jede Adresse führt zur Einrichtung
  server.begin();
  const int minutes = (int)((timeoutMs + 59999) / 60000);
  Serial.printf("[portal] Einrichtungs-WLAN \"%s\" offen%s, http://%s, %d Minuten\n", WIBO_AP_NAME,
                locked ? " (Passwort steht auf dem Display)" : " (ohne Passwort)", ip.toString().c_str(), minutes);
  if (m == Mode::SETUP) screens::portal(WIBO_AP_NAME, ip.toString().c_str());
  else if (m == Mode::NO_WIFI) screens::wifiPortal(title, reason, WIBO_AP_NAME, apPass.c_str(), ip.toString().c_str(), minutes);
  else screens::wifiPortal("WLANs verwalten", nullptr, WIBO_AP_NAME, apPass.c_str(), ip.toString().c_str(), minutes);

  deadline = millis() + timeoutMs;
  bool released = hw::pressed() == hw::NONE;
  Result r = Result::TIMEOUT;
  while ((int32_t)(deadline - millis()) > 0) {
    dns.processNextRequest();
    server.handleClient();
    if (done) break;
    if (m != Mode::SETUP) {
      // Taste am Gerät: beenden (erst nach dem Loslassen der Taste, mit der das Portal geöffnet wurde)
      const bool down = hw::pressed() != hw::NONE;
      if (!released) released = !down;
      else if (down) {
        delay(30);  // entprellen
        if (hw::pressed() != hw::NONE) {
          r = Result::BUTTON;
          break;
        }
      }
    }
    delay(5);
  }
  if (changed || done) r = Result::CHANGED;
  Serial.printf("[portal] Einrichtungs-WLAN aus (%s)\n", r == Result::CHANGED ? "Einstellungen geändert"
                                                         : r == Result::BUTTON ? "Taste gedrückt" : "Zeit abgelaufen");
  close();
  return r;
}
}  // namespace portal
