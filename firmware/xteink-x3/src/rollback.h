// Rückfall bei misslungenem Update (ab 1.3.0).
//
// Nach einem OTA-Update merkt sich die Firmware im NVS (Bereich „wibo_ota“) die vorige App-Partition und die neue Version.
// Jeder Start der neuen Firmware zählt; ein erfolgreicher Seitenabruf bestätigt sie (confirm). Startet sie
// WIBO_ROLLBACK_BOOTS-mal mit WLAN, aber ohne erfolgreichen Abruf (oder stürzt ab), wird die vorige Partition wieder
// Startpartition (ESP-IDF esp_ota_mark_app_invalid_rollback_and_reboot, sonst esp_ota_set_boot_partition) und das Gerät
// startet neu. Starts ganz ohne WLAN zählen nicht (noNetwork) – das ist kein Fehler der Firmware.
//
// Zusätzlich übernimmt die Firmware die Bestätigung des ESP-IDF-Rollbacks selbst (verifyRollbackLater): Der Bootloader
// der Arduino-ESP32-2.0-Pakete ist mit CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE gebaut; stürzt die neue Firmware schon vor
// begin() ab, fällt bereits der Bootloader zurück.
//
// Die Version, von der zurückgefallen wurde, schickt die (vorige) Firmware ab 1.3.0 als Kopfzeile X-Rollback mit, bis ein
// Abruf gelungen ist. Fällt das Gerät auf eine ältere Firmware (bis 1.2.3) zurück, erkennt der Server den Rückfall selbst
// (Update ausgeliefert, Gerät meldet sich mit der alten Version).
#pragma once
#include <Arduino.h>

namespace rollback {
// früh in setup(): zählt Starts einer noch unbestätigten Firmware, fällt notfalls zurück (kehrt dann nicht zurück)
void begin();
// nach erfolgreichem Update (vor dem Neustart): vorige Partition und neue Version merken
void armed(const String &version);
// erfolgreicher Abruf: neue Firmware bestätigt
void confirm();
// dieser Start hatte gar kein WLAN: zählt nicht als Fehlstart
void noNetwork();
// Version, von der zurückgefallen wurde ("" = keine), bis clearReport()
String reported();
void clearReport();
// für den Selbsttest: laufende Partition, wartet auf Bestätigung, Fehlstarts bisher
String partition();
bool pending();
int boots();
}  // namespace rollback
