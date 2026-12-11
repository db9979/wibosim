#include "settings.h"

#include <Preferences.h>
#include <nvs_flash.h>

namespace {
String k(char prefix, int i) { return String(prefix) + i; }
}  // namespace

void Settings::load() {
  Preferences p;
  // beim allerersten Start gibt es den Bereich noch nicht: schreibend öffnen legt ihn an (sonst „nvs_open failed: NOT_FOUND“)
  if (!p.begin("wibo", true)) p.begin("wibo", false);
  netCount = 0;
  bool migrate = false;
  if (p.isKey("n")) {
    const int n = p.getUChar("n", 0);
    for (int i = 0; i < n && i < WIBO_MAX_WIFI; i++) {
      const String s = p.getString(k('s', i).c_str(), "");
      if (!s.length()) continue;
      nets[netCount].ssid = s;
      nets[netCount].pass = p.getString(k('p', i).c_str(), "");
      netCount++;
    }
  } else if (p.isKey("ssid")) {
    // Firmware bis 1.0.x: ein einzelnes WLAN unter "ssid"/"pass" → wird erster Eintrag der Liste
    const String s = p.getString("ssid", "");
    if (s.length()) {
      nets[0].ssid = s;
      nets[0].pass = p.getString("pass", "");
      netCount = 1;
    }
    migrate = true;
  }
  server = p.getString("server", WIBO_SERVER_URL);
  key = p.getString("key", "");
  name = p.getString("name", "");
  portalMin = p.getUChar("pmin", WIBO_PORTAL_AUTO_MIN);
  orient = p.getUChar("orient", WIBO_EPD_ORIENT) & 7;
  homeSecs = p.getULong("home", WIBO_HOME_AFTER_MS / 1000);
  partial = p.getBool("pu", true);  // ab 1.6.0 ab Werk an (der Server schickt die Einstellung mit jedem Bild)
  fullEvery = p.getUChar("pf", WIBO_PARTIAL_FULL_EVERY);
  slideMin = p.getUChar("ss", 0);
  battCrit = p.getUChar("bc", WIBO_BATT_CRIT);
  grayAllowed = p.getBool("ga", true);
  grayLut = p.getUChar("gl", 0);
  fav = max<uint8_t>(1, p.getUChar("fav", 1));
  homePage = max<uint8_t>(1, p.getUChar("hp", 1));
  fullMin = p.getUChar("pm", WIBO_PARTIAL_FULL_MIN);
  fast = p.getBool("ft", WIBO_FAST);
  fastEvery = p.getUChar("fn", WIBO_FAST_EVERY);
  fastSwap = p.getBool("fx", false);
  spiSafe = p.getBool("sps", false);
  spiFall = p.getBool("spf", false);
  spiWhy = p.getUChar("spw", 0);
  cand.ssid = p.getString("cs", "");
  cand.pass = p.getString("cp", "");
  candId = p.getString("ci", "");
  candPrio = p.getUChar("cr", 0);
  candResId = p.getString("ri", "");
  candResOk = p.getBool("ro", false);
  candResWhy = p.getString("rw", "");
  p.end();
  while (server.endsWith("/")) server.remove(server.length() - 1);
  if (migrate) {
    Serial.printf("[einstellungen] gespeichertes WLAN aus Version 1.0 übernommen (%d Netz)\n", netCount);
    save();
  }
}

void Settings::save() {
  Preferences p;
  p.begin("wibo", false);
  p.putUChar("n", (uint8_t)netCount);
  for (int i = 0; i < WIBO_MAX_WIFI; i++) {
    const String s = k('s', i), pw = k('p', i);
    if (i < netCount) {
      p.putString(s.c_str(), nets[i].ssid);
      p.putString(pw.c_str(), nets[i].pass);
    } else {
      if (p.isKey(s.c_str())) p.remove(s.c_str());
      if (p.isKey(pw.c_str())) p.remove(pw.c_str());
    }
  }
  if (p.isKey("ssid")) p.remove("ssid");  // altes Format (bis 1.0.x)
  if (p.isKey("pass")) p.remove("pass");
  p.putString("server", server);
  p.putString("key", key);
  p.putString("name", name);
  p.putUChar("pmin", portalMin);
  p.putUChar("orient", orient);
  p.putULong("home", homeSecs);
  p.putBool("pu", partial);
  p.putUChar("pf", fullEvery);
  p.putUChar("ss", slideMin);
  p.putUChar("bc", battCrit);
  p.putBool("ga", grayAllowed);
  p.putUChar("gl", grayLut);
  p.putUChar("fav", fav);
  p.putUChar("hp", homePage);
  p.putUChar("pm", fullMin);
  p.putBool("ft", fast);
  p.putUChar("fn", fastEvery);
  p.putBool("fx", fastSwap);
  p.putBool("sps", spiSafe);
  p.putBool("spf", spiFall);
  p.putUChar("spw", spiWhy);
  p.end();
}

void Settings::setSpiFall(bool on, uint8_t why) {
  if (spiFall == on && spiWhy == why) return;
  spiFall = on;
  spiWhy = why;
  Preferences p;
  p.begin("wibo", false);
  p.putBool("spf", on);
  p.putUChar("spw", why);
  p.end();
}

bool Settings::applyPages(int f, int hp) {
  const uint8_t nf = f > 0 ? (uint8_t)min(f, 255) : fav, nh = hp > 0 ? (uint8_t)min(hp, 255) : homePage;
  if (nf == fav && nh == homePage) return false;
  fav = nf;
  homePage = nh;
  Preferences p;
  p.begin("wibo", false);
  p.putUChar("fav", fav);
  p.putUChar("hp", homePage);
  p.end();
  return true;
}

void Settings::setCandidate(const String &id, const String &ssid, const String &pass, uint8_t prio) {
  cand.ssid = ssid;
  cand.pass = pass;
  candId = id;
  candPrio = prio;
  Preferences p;
  p.begin("wibo", false);
  p.putString("cs", ssid);
  p.putString("cp", pass);
  p.putString("ci", id);
  p.putUChar("cr", prio);
  p.end();
}

void Settings::candidateDone(bool ok, const String &why) {
  candResId = candId;
  candResOk = ok;
  candResWhy = why;
  cand = WifiNet();
  candId = "";
  candPrio = 0;
  Preferences p;
  p.begin("wibo", false);
  p.remove("cs");
  p.remove("cp");
  p.remove("ci");
  p.remove("cr");
  p.putString("ri", candResId);
  p.putBool("ro", ok);
  p.putString("rw", why);
  p.end();
}

void Settings::clearCandidateResult() {
  candResId = "";
  candResWhy = "";
  candResOk = false;
  Preferences p;
  p.begin("wibo", false);
  if (p.isKey("ri")) p.remove("ri");
  if (p.isKey("ro")) p.remove("ro");
  if (p.isKey("rw")) p.remove("rw");
  p.end();
}

void Settings::moveWifi(int index, int prio) {
  if (index < 0 || index >= netCount || prio < 1) return;
  const int to = min(prio, netCount) - 1;
  if (to == index) return;
  const WifiNet n = nets[index];
  if (to < index) for (int i = index; i > to; i--) nets[i] = nets[i - 1];
  else for (int i = index; i < to; i++) nets[i] = nets[i + 1];
  nets[to] = n;
}

bool Settings::applyConfig(const String &c) {
  if (!c.length()) return false;
  bool pu = partial, ga = grayAllowed, ft = fast, fx = fastSwap, sps = spiSafe;
  int pf = fullEvery, ss = slideMin, bc = battCrit, pm = fullMin, fn = fastEvery;
  int start = 0;
  while (start < (int)c.length()) {
    int end = c.indexOf(';', start);
    if (end < 0) end = c.length();
    const String part = c.substring(start, end);
    const int eq = part.indexOf('=');
    if (eq > 0) {
      const String k = part.substring(0, eq);
      const int v = part.substring(eq + 1).toInt();
      if (k == "pu") pu = v != 0;
      else if (k == "pf") pf = constrain(v, 1, 100);
      else if (k == "ss") ss = constrain(v, 0, 60);
      else if (k == "bc") bc = constrain(v, 0, 20);
      else if (k == "g") ga = v != 0;
      else if (k == "pm") pm = constrain(v, 1, 240);  // ab 1.4.0
      else if (k == "ft") ft = v != 0;                 // ab 1.7.0
      else if (k == "fn") fn = constrain(v, 1, 50);
      else if (k == "fx") fx = v != 0;
      else if (k == "sp") sps = v > 0 && v <= 10;
    }
    start = end + 1;
  }
  if (pu == partial && pf == fullEvery && ss == slideMin && bc == battCrit && ga == grayAllowed && pm == fullMin && ft == fast && fn == fastEvery &&
      fx == fastSwap && sps == spiSafe)
    return false;
  Serial.printf("[einstellungen] vom Server: Teilaktualisierung %s (voll alle %d), Diashow %d min, Akku kritisch %d %%, Graustufen %s\n",
                pu ? "an" : "aus", pf, ss, bc, ga ? "erlaubt" : "aus");
  partial = pu;
  fullEvery = (uint8_t)pf;
  slideMin = (uint8_t)ss;
  battCrit = (uint8_t)bc;
  grayAllowed = ga;
  fullMin = (uint8_t)pm;
  fast = ft;
  fastEvery = (uint8_t)fn;
  fastSwap = fx;
  // ab 1.7.0: „sicher“ und danach wieder „automatisch“ im Spiel = Rückfall vergessen, 20 MHz erneut versuchen
  if (spiSafe && !sps) spiFall = false, spiWhy = 0;
  spiSafe = sps;
  Serial.printf("[einstellungen] schnelles Blättern %s (voll nach %d), SPI %s\n", ft ? "an" : "aus", fn, sps ? "sicher (10 MHz)" : "automatisch");
  save();
  return true;
}

void Settings::clearKey() {
  key = "";
  name = "";
  save();
}

void Settings::wipe() {
  nvs_flash_erase();  // löscht alle WLANs, Adresse, Schlüssel und Einstellungen
  nvs_flash_init();
}

int Settings::find(const String &ssid) const {
  for (int i = 0; i < netCount; i++)
    if (nets[i].ssid == ssid) return i;
  return -1;
}

bool Settings::addWifi(const String &ssid, const String &pass) {
  const int i = find(ssid);
  if (i >= 0) {
    nets[i].pass = pass;
    return true;
  }
  if (netCount >= WIBO_MAX_WIFI) return false;
  nets[netCount].ssid = ssid;
  nets[netCount].pass = pass;
  netCount++;
  return true;
}

void Settings::removeWifi(int index) {
  if (index < 0 || index >= netCount) return;
  for (int i = index; i < netCount - 1; i++) nets[i] = nets[i + 1];
  netCount--;
  nets[netCount] = WifiNet();
}
