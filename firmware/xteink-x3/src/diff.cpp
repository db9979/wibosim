#include "diff.h"

#include <string.h>

namespace diff {
uint32_t Result::area() const {
  uint32_t s = 0;
  for (int i = 0; i < n; i++) s += b[i].area();
  return s;
}

Band Result::box() const {
  Band o;
  for (int i = 0; i < n; i++) {
    const Band &x = b[i];
    if (i == 0) {
      o = x;
      continue;
    }
    if (x.x0 < o.x0) o.x0 = x.x0;
    if (x.x1 > o.x1) o.x1 = x.x1;
    if (x.y0 < o.y0) o.y0 = x.y0;
    if (x.y1 > o.y1) o.y1 = x.y1;
  }
  return o;
}

namespace {
void unite(Band &a, const Band &b) {
  if (b.x0 < a.x0) a.x0 = b.x0;
  if (b.x1 > a.x1) a.x1 = b.x1;
  if (b.y0 < a.y0) a.y0 = b.y0;
  if (b.y1 > a.y1) a.y1 = b.y1;
}
}  // namespace

void Differ::begin(int rowBytes, int rows, int gap, int maxBands) {
  rowBytes_ = rowBytes;
  rows_ = rows;
  gap_ = gap < 0 ? 0 : gap;
  max_ = maxBands < 1 ? 1 : maxBands > kMaxBands ? kMaxBands : maxBands;
  r_ = Result();
  open_ = false;
}

// laufendes Band in die Liste; zu viele → die beiden benachbarten mit der kleinsten Lücke vereinigen
void Differ::close() {
  if (!open_) return;
  open_ = false;
  if (r_.n < kMaxBands) r_.b[r_.n++] = cur_;
  else unite(r_.b[r_.n - 1], cur_);
  while (r_.n > max_) {
    int best = 0, gap = 1 << 30;
    for (int i = 0; i + 1 < r_.n; i++) {
      const int g = r_.b[i + 1].y0 - r_.b[i].y1;
      if (g < gap) {
        gap = g;
        best = i;
      }
    }
    unite(r_.b[best], r_.b[best + 1]);
    memmove(&r_.b[best + 1], &r_.b[best + 2], sizeof(Band) * (size_t)(r_.n - best - 2));
    r_.n--;
  }
}

void Differ::row(int y, const uint8_t *a, const uint8_t *b) {
  if (y < 0 || y >= rows_ || !memcmp(a, b, (size_t)rowBytes_)) return;
  int x0 = 0, x1 = rowBytes_ - 1;
  while (a[x0] == b[x0]) x0++;
  while (a[x1] == b[x1]) x1--;
  for (int i = x0; i <= x1; i++) r_.changed += (uint32_t)__builtin_popcount((unsigned)(a[i] ^ b[i]));
  r_.rows++;
  if (open_ && y - cur_.y1 - 1 <= gap_) {
    if (x0 < cur_.x0) cur_.x0 = (int16_t)x0;
    if (x1 > cur_.x1) cur_.x1 = (int16_t)x1;
    cur_.y1 = (int16_t)y;
    return;
  }
  close();
  cur_.x0 = (int16_t)x0;
  cur_.x1 = (int16_t)x1;
  cur_.y0 = cur_.y1 = (int16_t)y;
  open_ = true;
}

void Differ::finish(Result &out) {
  close();
  out = r_;
}

void compare(const uint8_t *a, const uint8_t *b, int rowBytes, int rows, int gap, int maxBands, Result &out) {
  Differ d;
  d.begin(rowBytes, rows, gap, maxBands);
  for (int y = 0; y < rows; y++) d.row(y, a + (size_t)y * rowBytes, b + (size_t)y * rowBytes);
  d.finish(out);
}

uint32_t changedPct(const Result &r, uint32_t total) {
  if (!total || !r.changed) return 0;
  return (uint32_t)(((uint64_t)r.changed * 100 + total - 1) / total);
}

Mode plan(const Result &r, const Policy &p) {
  if (r.empty()) return NONE;
  const bool win = (p.partial || p.fast) && p.partialN < p.partialMax && p.total &&
                   (uint64_t)r.area() * 100 <= (uint64_t)p.winMaxPct * p.total;
  if (win) return p.fast ? FAST_WINDOWS : WINDOWS;
  if (p.fieldOnly) return NONE;  // Feld nicht als Fenster möglich: lieber nichts als ein großes Bild
  const uint32_t pct = changedPct(r, p.total);
  if (p.fast && p.fastN < p.fastMax && pct <= (uint32_t)p.fastMaxPct && p.ghost + pct <= p.ghostMax) return FAST;
  return FULL;
}

const char *modeName(Mode m) {
  switch (m) {
    case NONE: return "nichts";
    case FULL: return "voll";
    case FAST: return "schnell";
    case WINDOWS: return "Fenster";
    case FAST_WINDOWS: return "schnelle Fenster";
  }
  return "?";
}
}  // namespace diff
