// Test auf dem Rechner (nicht auf dem Gerät): Entpacken und Differenzbilder der Firmware (src/codec.cpp) gegen Beispieldaten
// des Servers (server/scripts/einkgroessen.mjs --out <ordner>). Aufruf über test/host_codec.sh.
// Je Unterordner: base.bin (alte Ebene), full.bin (neue Ebene), rle.bin, delta.bin, crc.txt (CRC-32 von full.bin).
#include <dirent.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include <string>
#include <vector>

#include "../src/codec.h"

static const size_t kRow = 99, kRows = 528, kPlane = kRow * kRows;

static bool readFile(const std::string &p, std::vector<uint8_t> &out) {
  FILE *f = fopen(p.c_str(), "rb");
  if (!f) return false;
  out.clear();
  uint8_t buf[4096];
  size_t k;
  while ((k = fread(buf, 1, sizeof(buf), f)) > 0) out.insert(out.end(), buf, buf + k);
  fclose(f);
  return true;
}

static int fails = 0;
static void check(bool ok, const std::string &what) {
  printf("%s %s\n", ok ? "ok  " : "FEHLER", what.c_str());
  if (!ok) fails++;
}

int main(int argc, char **argv) {
  if (argc < 2) {
    fprintf(stderr, "Aufruf: host_codec <ordner mit Beispieldaten>\n");
    return 2;
  }
  // feste Prüfwerte: CRC-32 von „123456789“ = cbf43926 (wie zlib), Rundweg kleiner Fälle
  check(codec::crc32(0, (const uint8_t *)"123456789", 9) == 0xCBF43926u, "CRC-32 Prüfwert");
  check(codec::crc32(codec::crc32(0, (const uint8_t *)"1234", 4), (const uint8_t *)"56789", 5) == 0xCBF43926u, "CRC-32 fortgesetzt");
  {
    const uint8_t z[] = {0xFE, 0xAA, 0x01, 0x10, 0x20, 0x80};  // 3× AA, dann 10 20, dann nichts
    uint8_t out[5] = {0};
    check(codec::unpackAll(z, sizeof(z), out, 5) && out[0] == 0xAA && out[2] == 0xAA && out[3] == 0x10 && out[4] == 0x20, "PackBits klein");
    check(!codec::unpackAll(z, sizeof(z), out, 4), "PackBits zu lang erkannt");
    // stückweise füttern (wie aus dem Netz)
    codec::Unpack u;
    u.begin(out, 5, false);
    for (size_t i = 0; i < sizeof(z); i++) u.feed(z + i, 1);
    check(u.done(), "PackBits Byte für Byte");
  }
  // ab 1.8.0: packen (Zwischenspeicher) – Rundweg für Grenzfälle und Zufall, stückweise gepackt wie im Gerät (8 Zeilen)
  {
    std::vector<std::vector<uint8_t>> cases = {{}, {7}, {1, 1}, {1, 2}, {5, 5, 5}, std::vector<uint8_t>(300, 0xAA), std::vector<uint8_t>(129, 3)};
    std::vector<uint8_t> mix;
    unsigned seed = 7;
    for (int i = 0; i < 5000; i++) {
      seed = seed * 1103515245u + 12345u;
      const uint8_t b = (uint8_t)(seed >> 16);
      const int rep = (seed >> 8) % 7 == 0 ? (int)((seed >> 4) % 200) : 1;
      for (int k = 0; k < rep; k++) mix.push_back(b);
    }
    cases.push_back(mix);
    bool ok = true;
    for (const auto &c : cases) {
      std::vector<uint8_t> z(codec::packBound(c.size()) + 1);
      const size_t n = codec::pack(c.data(), c.size(), z.data());
      std::vector<uint8_t> back(c.size(), 0x55);
      ok = ok && n <= codec::packBound(c.size()) && (c.empty() ? n == 0 : codec::unpackAll(z.data(), n, back.data(), back.size())) && back == c;
    }
    check(ok, "packen und entpacken: Rundweg");
  }
  uint32_t v = 0;
  check(codec::parseHex32("cbf43926", v) && v == 0xCBF43926u && !codec::parseHex32("xyz", v) && !codec::parseHex32("123", v), "Hex lesen");

  DIR *d = opendir(argv[1]);
  if (!d) {
    fprintf(stderr, "Ordner %s fehlt – erst node scripts/einkgroessen.mjs --out %s\n", argv[1], argv[1]);
    return 2;
  }
  int cases = 0;
  while (dirent *e = readdir(d)) {
    if (e->d_name[0] == '.') continue;
    const std::string dir = std::string(argv[1]) + "/" + e->d_name + "/";
    std::vector<uint8_t> base, full, rle, delta, crcTxt;
    if (!readFile(dir + "full.bin", full) || !readFile(dir + "base.bin", base) || !readFile(dir + "rle.bin", rle) || !readFile(dir + "delta.bin", delta) ||
        !readFile(dir + "crc.txt", crcTxt))
      continue;
    cases++;
    if (crcTxt.size() > 8) crcTxt.resize(8);  // Zeilenende weg
    crcTxt.push_back(0);
    uint32_t want = 0;
    check(full.size() == kPlane && base.size() == kPlane && codec::parseHex32((const char *)crcTxt.data(), want), std::string(e->d_name) + ": Daten vollständig");
    check(codec::crc32(0, full.data(), full.size()) == want, std::string(e->d_name) + ": CRC wie der Server");
    std::vector<uint8_t> out(kPlane, 0);
    codec::Unpack u;
    u.begin(out.data(), kPlane, false);
    for (size_t i = 0; i < rle.size(); i += 1000) u.feed(rle.data() + i, rle.size() - i < 1000 ? rle.size() - i : 1000);
    check(u.done() && out == full, std::string(e->d_name) + ": rle entpackt (" + std::to_string(rle.size()) + " Byte)");
    out = base;
    check(codec::applyDelta(out.data(), kRows, kRow, delta.data(), delta.size()) && out == full &&
              codec::crc32(0, out.data(), out.size()) == want,
          std::string(e->d_name) + ": delta angewandt (" + std::to_string(delta.size()) + " Byte)");
    // ab 1.8.0: wie im Gerät in Stücken zu 8 Zeilen packen, ganz entpacken; Größe etwa wie beim Server
    {
      std::vector<uint8_t> z;
      std::vector<uint8_t> blk(codec::packBound(kRow * 8));
      for (size_t y = 0; y < kRows; y += 8) {
        const size_t rows = kRows - y < 8 ? kRows - y : 8;
        const size_t n = codec::pack(full.data() + y * kRow, rows * kRow, blk.data());
        z.insert(z.end(), blk.begin(), blk.begin() + n);
      }
      std::vector<uint8_t> back(kPlane, 0);
      check(codec::unpackAll(z.data(), z.size(), back.data(), kPlane) && back == full && z.size() <= rle.size() + rle.size() / 10 + 64,
            std::string(e->d_name) + ": gepackt im Gerät (" + std::to_string(z.size()) + " Byte, Server " + std::to_string(rle.size()) + ")");
    }
    // falsche Basis: Anwenden klappt, aber die Prüfsumme passt nicht → Gerät holt das volle Bild
    std::vector<uint8_t> wrong(kPlane, 0xFF);
    codec::applyDelta(wrong.data(), kRows, kRow, delta.data(), delta.size());
    check(codec::crc32(0, wrong.data(), wrong.size()) != want || delta.size() == 4, std::string(e->d_name) + ": falsche Basis erkannt");
  }
  closedir(d);
  check(cases > 0, "Beispieldaten gefunden (" + std::to_string(cases) + " Fälle)");
  printf(fails ? "%d Fehler\n" : "alles in Ordnung\n", fails);
  return fails ? 1 : 0;
}
