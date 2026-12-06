#include "rollback.h"

#include <Preferences.h>
#include <esp_ota_ops.h>

#include "config.h"

// Arduino-ESP32 bestätigt eine neue App sonst gleich beim Start (initArduino). Wir bestätigen in begin() selbst – so fällt
// der Bootloader zurück, wenn die neue Firmware schon vor setup() abstürzt.
extern "C" bool verifyRollbackLater() { return true; }

namespace rollback {
namespace {
constexpr const char *kNs = "wibo_ota";
bool isPending = false;
int bootCount = 0;
String rolledFrom;

void put(bool pend, int boots, const String &prev, const String &ver) {
  Preferences p;
  p.begin(kNs, false);
  p.putBool("pend", pend);
  p.putUChar("boots", (uint8_t)boots);
  if (prev.length()) p.putString("prev", prev);
  if (ver.length()) p.putString("ver", ver);
  p.end();
}
}  // namespace

void begin() {
  // ESP-IDF-Zustand der laufenden App: neu und unbestätigt → selbst bestätigen (der eigene Zähler übernimmt)
  const esp_partition_t *run = esp_ota_get_running_partition();
  esp_ota_img_states_t st;
  if (run && esp_ota_get_state_partition(run, &st) == ESP_OK && st == ESP_OTA_IMG_PENDING_VERIFY) {
    esp_ota_mark_app_valid_cancel_rollback();
    Serial.println("[ota] neue Firmware gestartet – Bootloader-Rückfall abgelöst, eigener Zähler übernimmt");
  }
  Preferences p;
  if (!p.begin(kNs, true)) return;  // noch nie ein Update mit 1.3.0+: nichts zu tun
  const bool pend = p.getBool("pend", false);
  const int boots = p.getUChar("boots", 0);
  const String ver = p.getString("ver", "");
  const String prev = p.getString("prev", "");
  rolledFrom = p.getString("rb", "");
  p.end();
  if (!pend) return;
  if (ver != WIBO_FW_VERSION) {
    // Wir sind nicht die neue Firmware (der Bootloader ist schon zurückgefallen oder jemand hat neu geflasht)
    Serial.printf("[ota] Update auf %s wurde nicht bestätigt – laufe weiter mit %s\n", ver.c_str(), WIBO_FW_VERSION);
    Preferences w;
    w.begin(kNs, false);
    w.putBool("pend", false);
    w.putString("rb", ver);
    w.end();
    rolledFrom = ver;
    return;
  }
  isPending = true;
  bootCount = boots + 1;
  if (bootCount <= WIBO_ROLLBACK_BOOTS) {
    put(true, bootCount, "", "");
    Serial.printf("[ota] Firmware %s noch unbestätigt: Start %d von %d ohne erfolgreichen Abruf\n", WIBO_FW_VERSION, bootCount, WIBO_ROLLBACK_BOOTS);
    return;
  }
  // zu viele Fehlstarts: zurück auf die vorige Partition
  Serial.printf("[ota] %d Starts ohne erfolgreichen Abruf – zurück auf die vorige Firmware (%s)\n", WIBO_ROLLBACK_BOOTS, prev.c_str());
  Preferences w;
  w.begin(kNs, false);
  w.putBool("pend", false);
  w.putUChar("boots", 0);
  w.putString("rb", WIBO_FW_VERSION);
  w.end();
  Serial.flush();
  // erst die vorige Partition direkt als Startpartition setzen (geht mit jedem Bootloader), sonst über den ESP-IDF-Rückfall
  const esp_partition_t *to = prev.length() ? esp_partition_find_first(ESP_PARTITION_TYPE_APP, ESP_PARTITION_SUBTYPE_ANY, prev.c_str()) : nullptr;
  if (!to) to = esp_ota_get_next_update_partition(nullptr);  // die andere App-Partition
  if (to && to != run && esp_ota_set_boot_partition(to) == ESP_OK) {
    delay(100);
    esp_restart();
  }
  if (esp_ota_check_rollback_is_possible()) esp_ota_mark_app_invalid_rollback_and_reboot();  // kehrt nur bei Fehler zurück
  Serial.println("[ota] Rückfall nicht möglich – bleibe bei dieser Firmware");
  isPending = false;
}

void armed(const String &version) {
  const esp_partition_t *run = esp_ota_get_running_partition();
  Preferences p;
  p.begin(kNs, false);
  p.putBool("pend", true);
  p.putUChar("boots", 0);
  p.putString("prev", run ? String(run->label) : String());
  p.putString("ver", version);
  p.end();
}

void confirm() {
  if (!isPending) return;
  isPending = false;
  bootCount = 0;
  put(false, 0, "", "");
  Serial.printf("[ota] Firmware %s bestätigt (erster erfolgreicher Abruf)\n", WIBO_FW_VERSION);
}

void noNetwork() {
  if (!isPending || bootCount <= 0) return;
  bootCount--;
  put(true, bootCount, "", "");
}

String reported() { return rolledFrom; }

void clearReport() {
  if (!rolledFrom.length()) return;
  rolledFrom = "";
  Preferences p;
  if (!p.begin(kNs, false)) return;
  p.remove("rb");
  p.end();
}

String partition() {
  const esp_partition_t *run = esp_ota_get_running_partition();
  return run ? String(run->label) : String("?");
}
bool pending() { return isPending; }
int boots() { return bootCount; }
}  // namespace rollback
