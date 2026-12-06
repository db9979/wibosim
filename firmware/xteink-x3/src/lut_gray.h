// Wellenform für vier Graustufen (Register 0x20–0x24, je 42 Byte).
// Die passende Wellenform des X3-Panels ist nicht öffentlich dokumentiert. Solange kGrayLutReady false ist,
// zeigt die Firmware auch im Build „x3-gray“ schwarzweiß an (Wellenform aus dem Display-Speicher) und fordert
// vom Server das Format „bw“ an. Wer eine selbst eingemessene Wellenform hat, trägt sie hier ein und setzt
// kGrayLutReady auf true (Vorgehen und Risiken: docs/INFOMONITOR.md, Abschnitt „Graustufen“).
#pragma once
#include <stdint.h>

static const bool kGrayLutReady = false;
static const uint8_t kGrayLut[5][42] = {};
