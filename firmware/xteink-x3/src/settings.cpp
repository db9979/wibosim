#include "settings.h"

#include <Preferences.h>
#include <nvs_flash.h>

#include "config.h"

void Settings::load() {
  Preferences p;
  p.begin("wibo", true);
  ssid = p.getString("ssid", "");
  pass = p.getString("pass", "");
  server = p.getString("server", WIBO_SERVER_URL);
  key = p.getString("key", "");
  name = p.getString("name", "");
  p.end();
  while (server.endsWith("/")) server.remove(server.length() - 1);
}

void Settings::save() {
  Preferences p;
  p.begin("wibo", false);
  p.putString("ssid", ssid);
  p.putString("pass", pass);
  p.putString("server", server);
  p.putString("key", key);
  p.putString("name", name);
  p.end();
}

void Settings::clearKey() {
  key = "";
  name = "";
  save();
}

void Settings::wipe() {
  nvs_flash_erase();
  nvs_flash_init();
}
