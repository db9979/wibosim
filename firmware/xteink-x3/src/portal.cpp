#include "portal.h"

#include <DNSServer.h>
#include <WebServer.h>
#include <WiFi.h>

#include "config.h"
#include "hw.h"
#include "screens.h"

namespace portal {
namespace {
WebServer server(80);
DNSServer dns;
Settings *cfg = nullptr;
String networks;  // <option>-Liste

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

void scan() {
  int n = WiFi.scanNetworks();
  networks = "";
  for (int i = 0; i < n && i < 20; i++) {
    String s = WiFi.SSID(i);
    if (!s.length() || networks.indexOf(">" + esc(s) + "<") >= 0) continue;
    networks += "<option value=\"" + esc(s) + "\">" + esc(s) + "</option>";
  }
}

const char kHead[] PROGMEM =
    "<!doctype html><html lang=\"de\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
    "<title>WiBoSim Infomonitor</title><style>body{font-family:system-ui,sans-serif;max-width:28rem;margin:1.5rem auto;padding:0 1rem;"
    "color:#111}label{display:block;margin:1rem 0 .3rem;font-weight:600}input,select{width:100%;box-sizing:border-box;font-size:1.05rem;"
    "padding:.6rem;border:1px solid #888;border-radius:.4rem}button{margin-top:1.4rem;width:100%;font-size:1.1rem;padding:.8rem;border:0;"
    "border-radius:.4rem;background:#1d4ed8;color:#fff}p{line-height:1.45}.k{color:#555;font-size:.9rem}</style></head><body>";

void handleRoot() {
  String h = FPSTR(kHead);
  h += "<h1>Infomonitor einrichten</h1><p>Das Gerät verbindet sich mit deinem Heim-WLAN (nur 2,4 GHz) und holt die Bilder vom Spiel."
       " Es speichert nur WLAN-Name, Passwort und die Adresse des Spiels.</p><form method=\"post\" action=\"/save\">"
       "<label for=\"n\">WLAN</label><select id=\"n\" onchange=\"document.getElementById('s').value=this.value\"><option value=\"\">Bitte wählen …</option>";
  h += networks;
  h += "</select><label for=\"s\">WLAN-Name</label><input id=\"s\" name=\"ssid\" required maxlength=\"32\" autocomplete=\"off\" value=\"";
  h += esc(cfg->ssid);
  h += "\"><label for=\"p\">Passwort</label><input id=\"p\" name=\"pass\" type=\"password\" maxlength=\"63\" autocomplete=\"off\">"
       "<label for=\"u\">Adresse des Spiels</label><input id=\"u\" name=\"server\" type=\"url\" required maxlength=\"120\" placeholder=\"https://…\" value=\"";
  h += esc(cfg->server);
  h += "\"><p class=\"k\">So wie du WiBoSim im Browser öffnest, z. B. https://boerse.example.org</p><button type=\"submit\">Speichern und verbinden</button></form>"
       "<p class=\"k\">Firmware " WIBO_FW_VERSION "</p></body></html>";
  server.send(200, "text/html; charset=utf-8", h);
}

void handleSave() {
  String ssid = server.arg("ssid"), pass = server.arg("pass"), url = server.arg("server");
  ssid.trim();
  url.trim();
  while (url.endsWith("/")) url.remove(url.length() - 1);
  if (!ssid.length() || ssid.length() > 32 || pass.length() > 63 || !(url.startsWith("http://") || url.startsWith("https://")) || url.length() > 120) {
    server.send(400, "text/html; charset=utf-8", String(FPSTR(kHead)) + "<h1>Bitte prüfen</h1><p>WLAN-Name und eine Adresse mit http:// oder https:// sind nötig.</p><p><a href=\"/\">Zurück</a></p></body></html>");
    return;
  }
  const bool serverChanged = url != cfg->server;
  cfg->ssid = ssid;
  cfg->pass = pass;
  cfg->server = url;
  if (serverChanged) cfg->key = "";  // anderer Server: neu koppeln
  cfg->save();
  server.send(200, "text/html; charset=utf-8", String(FPSTR(kHead)) + "<h1>Gespeichert</h1><p>Das Gerät startet neu und verbindet sich. Gleich zeigt das Display einen Code zum Koppeln – den gibst du im Spiel unter Einstellungen › Infomonitor ein.</p></body></html>");
  delay(1500);
  ESP.restart();
}

void redirect() {
  server.sendHeader("Location", String("http://") + WiFi.softAPIP().toString() + "/", true);
  server.send(302, "text/plain", "");
}
}  // namespace

void run(Settings &s) {
  cfg = &s;
  WiFi.mode(WIFI_AP_STA);
  scan();
  WiFi.softAP(WIBO_AP_NAME);
  delay(200);
  const IPAddress ip = WiFi.softAPIP();
  dns.start(53, "*", ip);
  server.on("/", HTTP_GET, handleRoot);
  server.on("/save", HTTP_POST, handleSave);
  server.onNotFound(redirect);  // Captive Portal: jede Adresse führt zur Einrichtung
  server.begin();
  Serial.printf("[portal] %s auf %s\n", WIBO_AP_NAME, ip.toString().c_str());
  screens::portal(WIBO_AP_NAME, ip.toString().c_str());
  const uint32_t t0 = millis();
  while (millis() - t0 < WIBO_PORTAL_TIMEOUT_MS) {
    dns.processNextRequest();
    server.handleClient();
    delay(5);
  }
  Serial.println("[portal] Zeit abgelaufen");
  WiFi.mode(WIFI_OFF);
  hw::deepSleep(0);  // nur der Einschaltknopf weckt
}
}  // namespace portal
