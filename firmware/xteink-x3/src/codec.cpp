// Entpacken und Differenzbilder (ab 1.6.0), siehe codec.h
#include "codec.h"

namespace codec {
void Unpack::feed(const uint8_t *p, size_t n) {
  for (size_t i = 0; i < n && !err; i++) {
    const uint8_t b = p[i];
    if (state == 0) {
      if (b < 128) { state = 1; left = (uint16_t)(b + 1); }
      else if (b > 128) { state = 2; left = (uint16_t)(257 - b); }
      if (state && pos + left > len) err = true;
      continue;
    }
    if (state == 1) {
      dst[pos] = xorMode ? (uint8_t)(dst[pos] ^ b) : b;
      pos++;
      if (--left == 0) state = 0;
      continue;
    }
    for (; left; left--, pos++) dst[pos] = xorMode ? (uint8_t)(dst[pos] ^ b) : b;
    state = 0;
  }
}

uint32_t crc32(uint32_t c, const uint8_t *p, size_t n) {
  // halbe Bytes über eine Tabelle mit 16 Einträgen (klein, schnell genug für 52 KB)
  static const uint32_t t[16] = {0x00000000, 0x1DB71064, 0x3B6E20C8, 0x26D930AC, 0x76DC4190, 0x6B6B51F4, 0x4DB26158, 0x5005713C,
                                 0xEDB88320, 0xF00F9344, 0xD6D6A3E8, 0xCB61B38C, 0x9B64C2B0, 0x86D3D2D4, 0xA00AE278, 0xBDBDF21C};
  c = ~c;
  for (size_t i = 0; i < n; i++) {
    c ^= p[i];
    c = (c >> 4) ^ t[c & 15];
    c = (c >> 4) ^ t[c & 15];
  }
  return ~c;
}

bool parseHex32(const char *s, uint32_t &out) {
  uint32_t v = 0;
  int k = 0;
  for (; s && s[k] && k < 9; k++) {
    const char c = s[k];
    const int d = c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1;
    if (d < 0) return false;
    v = (v << 4) | (uint32_t)d;
  }
  if (k != 8) return false;
  out = v;
  return true;
}

bool deltaHead(const uint8_t h[4], size_t rows, uint16_t &y0, uint16_t &n) {
  y0 = (uint16_t)(h[0] | (h[1] << 8));
  n = (uint16_t)(h[2] | (h[3] << 8));
  return (size_t)y0 + n <= rows;
}

bool unpackAll(const uint8_t *src, size_t n, uint8_t *dst, size_t len) {
  Unpack u;
  u.begin(dst, len, false);
  u.feed(src, n);
  return u.done();
}

size_t pack(const uint8_t *src, size_t n, uint8_t *dst) {
  size_t i = 0, o = 0;
  while (i < n) {
    // Wiederholung ab i (2…128 gleiche Byte): Kopfbyte 257 − r, dann das Byte
    size_t r = 1;
    while (i + r < n && r < 128 && src[i + r] == src[i]) r++;
    if (r >= 2) {
      dst[o++] = (uint8_t)(257 - r);
      dst[o++] = src[i];
      i += r;
      continue;
    }
    // wörtlich bis zum Beginn von drei gleichen Byte (lohnt als Wiederholung) oder 128 Byte
    const size_t s = i;
    size_t len = 0;
    while (i < n && len < 128) {
      if (i + 2 < n && src[i] == src[i + 1] && src[i] == src[i + 2]) break;
      i++;
      len++;
    }
    dst[o++] = (uint8_t)(len - 1);
    for (size_t k = 0; k < len; k++) dst[o++] = src[s + k];
  }
  return o;
}

bool applyDelta(uint8_t *plane, size_t rows, size_t rowBytes, const uint8_t *d, size_t n) {
  uint16_t y0, cnt;
  if (n < 4 || !deltaHead(d, rows, y0, cnt)) return false;
  if (!cnt) return n == 4;
  Unpack u;
  u.begin(plane + (size_t)y0 * rowBytes, (size_t)cnt * rowBytes, true);
  u.feed(d + 4, n - 4);
  return u.done();
}
}  // namespace codec
