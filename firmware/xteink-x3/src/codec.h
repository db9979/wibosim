// Entpacken und Differenzbilder (ab Firmware 1.6.0; Gegenstück: server/src/eink/codec.js). Reines C++ ohne Arduino –
// so lässt es sich auf dem Rechner prüfen (test/host_codec.sh mit Beispieldaten vom Server).
//  - rle: PackBits auf den Bytes der Schwarzweiß-Ebene. Kopfbyte n: 0…127 → n+1 Byte wörtlich, 129…255 → nächstes Byte
//    257−n mal, 128 → nichts.
//  - delta: Kopf y0 (u16 LE), n (u16 LE), danach PackBits von (alt XOR neu) über n Zeilen ab Zeile y0.
//  - Prüfsumme: CRC-32 wie zlib über die entpackte neue Ebene (Kopfzeile X-Img-Crc, 8 Hex-Ziffern).
// Entpackt wird im Datenstrom (feed() mit beliebig großen Stücken) direkt in den Zielpuffer – kein zweiter 52-KB-Puffer.
#pragma once
#include <stddef.h>
#include <stdint.h>

namespace codec {
// PackBits im Datenstrom: schreibt (oder verknüpft mit XOR) in dst[0…len)
struct Unpack {
  uint8_t *dst = nullptr;
  size_t len = 0, pos = 0;
  bool xorMode = false, err = false;
  uint8_t state = 0;  // 0 Kopfbyte erwartet, 1 wörtliche Byte, 2 Byte der Wiederholung
  uint16_t left = 0;
  void begin(uint8_t *d, size_t n, bool x) { dst = d; len = n; pos = 0; xorMode = x; err = false; state = 0; left = 0; }
  void feed(const uint8_t *p, size_t n);
  // vollständig und ohne Fehler entpackt?
  bool done() const { return !err && pos == len && state == 0; }
};
// CRC-32 (zlib, Polynom 0xEDB88320), fortsetzbar: crc32(crc32(0, a), b) = crc32(0, a+b)
uint32_t crc32(uint32_t c, const uint8_t *p, size_t n);
// „1a2b3c4d“ → Zahl; false = keine 8 Hex-Ziffern
bool parseHex32(const char *s, uint32_t &out);
// Kopf eines Differenzbilds lesen und prüfen (rows Zeilen zu rowBytes); false = ungültig
bool deltaHead(const uint8_t h[4], size_t rows, uint16_t &y0, uint16_t &n);
// ganze Puffer (für den Test auf dem Rechner): entpacken bzw. Differenz anwenden; false = Fehler
bool unpackAll(const uint8_t *src, size_t n, uint8_t *dst, size_t len);
// ab 1.8.0: PackBits packen (für den Zwischenspeicher im Flash bzw. auf der SD-Karte). dst braucht packBound(n) Byte. Stücke
// lassen sich einzeln packen und aneinanderhängen – das Ergebnis entpackt wie das Ganze (kein Lauf geht über ein Stück hinaus).
constexpr size_t packBound(size_t n) { return n + (n + 127) / 128; }
size_t pack(const uint8_t *src, size_t n, uint8_t *dst);
bool applyDelta(uint8_t *plane, size_t rows, size_t rowBytes, const uint8_t *d, size_t n);
}  // namespace codec
