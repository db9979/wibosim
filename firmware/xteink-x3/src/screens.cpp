#include "screens.h"

#include <Adafruit_GFX.h>

#include "config.h"
#include "epd.h"
#include "lut_gray.h"

namespace screens {
namespace {
// Hochformat-Breite in Zeichen bei Schriftgröße 3 (6 × 8 Pixel je Zeichen, ×3) und 24 px Rand
constexpr int kMargin = 24;

int rotation() {
  if (strcmp(WIBO_ROT, "ccw") == 0) return 3;
  if (strcmp(WIBO_ROT, "none") == 0) return 0;
  return 1;
}

// UTF-8 → Zeichensatz der eingebauten Schrift (Codepage 437) für deutsche Umlaute, Rest als „?“
String cp437(const char *s) {
  String out;
  for (const uint8_t *p = (const uint8_t *)s; *p; p++) {
    if (*p < 0x80) { out += (char)*p; continue; }
    uint16_t cp = 0;
    if ((*p & 0xE0) == 0xC0 && p[1]) { cp = ((p[0] & 0x1F) << 6) | (p[1] & 0x3F); p++; }
    else if ((*p & 0xF0) == 0xE0 && p[1] && p[2]) { cp = ((p[0] & 0x0F) << 12) | ((p[1] & 0x3F) << 6) | (p[2] & 0x3F); p += 2; }
    switch (cp) {
      case 0xE4: out += (char)0x84; break;  // ä
      case 0xF6: out += (char)0x94; break;  // ö
      case 0xFC: out += (char)0x81; break;  // ü
      case 0xC4: out += (char)0x8E; break;  // Ä
      case 0xD6: out += (char)0x99; break;  // Ö
      case 0xDC: out += (char)0x9A; break;  // Ü
      case 0xDF: out += (char)0xE1; break;  // ß
      case 0x2013: case 0x2014: out += '-'; break;
      case 0x201E: case 0x201C: case 0x201D: out += '"'; break;
      case 0x2026: out += "..."; break;
      default: out += '?';
    }
  }
  return out;
}

// Text mit Zeilenumbruch an Wortgrenzen; liefert die nächste y-Position
int para(GFXcanvas1 &c, const String &text, int y, int size) {
  const int maxChars = (c.width() - 2 * kMargin) / (6 * size);
  c.setTextSize(size);
  int start = 0;
  const int len = text.length();
  while (start < len) {
    int end = start + maxChars;
    if (end >= len) end = len;
    else {
      int sp = text.lastIndexOf(' ', end);
      if (sp > start) end = sp;
    }
    c.setCursor(kMargin, y);
    c.print(text.substring(start, end));
    y += 8 * size + 6;
    start = end;
    while (start < len && text[start] == ' ') start++;
  }
  return y;
}
}  // namespace

void message(const char *title, const char *const *lines, size_t n, const char *footer) {
  GFXcanvas1 *c = new (std::nothrow) GFXcanvas1(EPD_W, EPD_H);
  if (!c || !c->getBuffer()) {
    delete c;
    Serial.println("[screens] kein Speicher für den Bildschirm");
    return;
  }
  c->setRotation(rotation());
  c->cp437(true);
  c->fillScreen(1);
  c->setTextColor(0);
  c->fillRect(0, 0, c->width(), 56, 0);
  c->setTextColor(1);
  c->setTextSize(2);
  c->setCursor(kMargin, 20);
  c->print(cp437("WiBoSim Infomonitor"));
  c->setTextColor(0);
  int y = 110;
  y = para(*c, cp437(title), y, 4) + 18;
  for (size_t i = 0; i < n; i++) y = para(*c, cp437(lines[i]), y, 2) + 16;
  if (footer) {
    c->drawFastHLine(kMargin, c->height() - 64, c->width() - 2 * kMargin, 0);
    para(*c, cp437(footer), c->height() - 48, 2);
  }
  epd::showBw(c->getBuffer());
  delete c;
}

void portal(const char *apName, const char *ip) {
  String a = String("1. Mit dem Handy das WLAN \"") + apName + "\" verbinden.";
  String b = String("2. Die Einrichtungsseite öffnet sich von selbst (sonst http://") + ip + " im Browser).";
  const char *lines[] = {a.c_str(), b.c_str(),
                         "3. WLAN (2,4 GHz) wählen, Passwort eingeben, speichern. Bis zu 5 WLANs möglich, z. B. Zuhause und Büro.",
                         "Danach zeigt das Display einen Code zum Koppeln mit deinem Spielkonto."};
  message("WLAN einrichten", lines, 4, "Werkseinstellungen: beim Start \"Weiter\" 10 s halten.");
}

void wifiPortal(const char *title, const char *reason, const char *apName, const char *apPass, const char *ip, int minutes) {
  String a = String("Mit dem Handy das WLAN \"") + apName + "\" verbinden. Passwort: " + apPass;
  String b = String("Die Einrichtungsseite öffnet sich von selbst (sonst http://") + ip +
             "). Dort WLANs hinzufügen oder löschen. Gespeicherte WLANs und Kopplung bleiben erhalten.";
  String c = String("Noch ") + minutes + (minutes == 1 ? " Minute" : " Minuten") + " offen" +
             (reason ? ", danach sucht das Gerät regelmäßig weiter." : ".");
  const char *withReason[] = {reason ? reason : "", a.c_str(), b.c_str(), c.c_str()};
  const char *const *lines = reason ? withReason : withReason + 1;
  message(title, lines, reason ? 4 : 3, reason ? "Taste drücken: sofort erneut suchen." : "Taste drücken: beenden.");
}

void wifiLost(const char *title, const char *reason, int reopenMin) {
  String b = reopenMin > 0 ? String("Neues WLAN einrichten: Einschaltknopf drücken - das Einrichtungs-WLAN \"") + WIBO_AP_NAME +
                                 "\" öffnet sich wieder für " + reopenMin + " Minuten."
                           : String("Neues WLAN einrichten: \"Zurück\" halten, Einschaltknopf kurz drücken, \"Zurück\" noch 3 s halten.");
  const char *lines[] = {reason, "Das Gerät sucht in wachsenden Abständen weiter (höchstens stündlich).", b.c_str()};
  message(title, lines, 3, "WLANs verwalten: beim Start \"Zurück\" 3 s halten.");
}

void serverError(const char *detail) {
  const char *lines[] = {"Das Spiel antwortet gerade nicht.", detail, "Das Gerät versucht es später automatisch erneut."};
  message("Server nicht erreichbar", lines, 3, "Taste drücken: sofort erneut versuchen.");
}

void revoked() {
  const char *lines[] = {"Dieses Gerät wurde im Spiel abgemeldet.", "Gleich erscheint ein neuer Code zum Koppeln."};
  message("Gerät abgemeldet", lines, 2);
}

void blocked() {
  const char *lines[] = {"Die Spielleitung hat dieses Gerät gesperrt.", "Bei Fragen: im Spiel an die Spielleitung wenden."};
  message("Gerät gesperrt", lines, 2);
}

void lowBattery(int percent) {
  String a = String("Akku: ") + percent + " %. Bitte per USB-C laden.";
  const char *lines[] = {a.c_str(), "Das Gerät ist aus, damit der Akku keinen Schaden nimmt, und holt keine Bilder mehr.",
                         "Nach dem Anstecken den Einschaltknopf kurz drücken."};
  message("Bitte laden", lines, 3, "Ein E-Ink-Bild bleibt auch ohne Strom stehen.");
}

void selfTest(const char *const *lines, size_t n, const char *footer) {
  GFXcanvas1 *c = new (std::nothrow) GFXcanvas1(EPD_W, EPD_H);
  if (!c || !c->getBuffer()) {
    delete c;
    Serial.println("[screens] kein Speicher für den Bildschirm");
    return;
  }
  c->setRotation(rotation());
  c->cp437(true);
  c->fillScreen(1);
  c->fillRect(0, 0, c->width(), 56, 0);
  c->setTextColor(1);
  c->setTextSize(2);
  c->setCursor(kMargin, 20);
  c->print(cp437("Selbsttest"));
  c->setTextColor(0);
  int y = 72;
  for (size_t i = 0; i < n && y < c->height() - 80; i++) y = para(*c, cp437(lines[i]), y, 2) + 4;
  if (footer) {
    c->drawFastHLine(kMargin, c->height() - 74, c->width() - 2 * kMargin, 0);
    para(*c, cp437(footer), c->height() - 64, 2);
  }
  epd::showBw(c->getBuffer());
  delete c;
}

namespace {
// Testbild für eine Ebene: bit = 1 → Ebene „hoch“, 0 → Ebene „niedrig“ (Stufe 0 Schwarz, 1 Dunkelgrau, 2 Hellgrau, 3 Weiß)
void grayScene(GFXcanvas1 &c, bool hi, uint8_t lut, const char *name, int idx, int count) {
  auto bit = [&](int level) -> uint16_t { return hi ? (level >> 1) & 1 : level & 1; };
  c.fillScreen(bit(3));
  c.setTextColor(bit(0));
  c.setTextSize(3);
  c.setCursor(kMargin, 24);
  c.print(cp437("Graustufen einmessen"));
  c.setTextSize(2);
  String head = lut ? String("Kandidat ") + idx + " von " + count : String("Schwarzweiß (Originalwellenform)");
  c.setCursor(kMargin, 70);
  c.print(cp437(head.c_str()));
  para(c, cp437(name), 96, 2);
  const char *labels[] = {"Schwarz", "Dunkelgrau", "Hellgrau", "Weiß"};
  const int top = 160, h = 110;
  for (int k = 0; k < 4; k++) {
    const int y = top + k * h;
    c.fillRect(0, y, c.width(), h, bit(k));
    const uint16_t ink = bit(k < 2 ? 3 : 0);
    c.setTextColor(ink);
    c.setTextSize(3);
    c.setCursor(kMargin, y + 14);
    c.print(cp437(labels[k]));
    c.setTextSize(2);
    c.setCursor(kMargin, y + 56);
    c.print(cp437("WIBO-10 1.234,56  +0,8 %"));
    c.setTextSize(1);
    c.setCursor(kMargin, y + 84);
    c.print(cp437("Kleiner Text: Depot 12.345 EUR, Merkliste, Termine"));
  }
  // feiner Keil: alle vier Stufen nebeneinander in schmalen Streifen
  const int wy = top + 4 * h + 8, ww = (c.width() - 2 * kMargin) / 16;
  for (int k = 0; k < 16; k++) c.fillRect(kMargin + k * ww, wy, ww, 40, bit(k % 4));
  c.setTextColor(bit(0));
  c.setTextSize(2);
  c.setCursor(kMargin, wy + 52);
  c.print(cp437("Weiter/Zurück: blättern"));
  c.setCursor(kMargin, wy + 74);
  c.print(cp437("Weiter lang: diese nehmen"));
  c.setCursor(kMargin, wy + 96);
  c.print(cp437("Einschaltknopf: abbrechen"));
}
}  // namespace

void grayTest(uint8_t lut, const char *name, int idx, int count) {
  GFXcanvas1 *c = new (std::nothrow) GFXcanvas1(EPD_W, EPD_H);
  if (!c || !c->getBuffer()) {
    delete c;
    Serial.println("[screens] kein Speicher für das Testbild");
    return;
  }
  c->setRotation(rotation());
  c->cp437(true);
  if (!lut) {
    // schwarzweiß: Ebene „hoch“ wie im Betrieb (Schwarz/Dunkelgrau → schwarz, Hellgrau/Weiß → weiß)
    grayScene(*c, true, 0, name, idx, count);
    epd::showBw(c->getBuffer());
  } else if (epd::grayBegin(lut)) {
    grayScene(*c, true, lut, name, idx, count);
    epd::grayPlane(0x10, c->getBuffer());
    grayScene(*c, false, lut, name, idx, count);
    epd::grayPlane(0x13, c->getBuffer());
    epd::grayEnd();
  }
  delete c;
}

void updating(const char *version) {
  String a = String("Neue Firmware ") + version + " wird installiert.";
  const char *lines[] = {a.c_str(), "Bitte nicht ausschalten. Das dauert etwa eine Minute."};
  message("Update", lines, 2);
}

void poweredOff() {
  const char *lines[] = {"Das Gerät ist aus und holt keine neuen Bilder.", "Zum Einschalten den Einschaltknopf kurz drücken."};
  message("Ausgeschaltet", lines, 2, "Ein E-Ink-Bild bleibt auch ohne Strom stehen.");
}

void factoryReset() {
  const char *lines[] = {"Alle WLANs und die Kopplung wurden gelöscht.", "Das Gerät startet jetzt neu und öffnet das Einrichtungs-WLAN."};
  message("Zurückgesetzt", lines, 2);
}
}  // namespace screens
