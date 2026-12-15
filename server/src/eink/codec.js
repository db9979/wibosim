// Packen und Differenzbilder für den Infomonitor (ab Firmware 1.6.0; Gegenstück: firmware/xteink-x3/src/codec.cpp).
//
// Nur für das Format bw (eine 1-Bit-Ebene, 99 Byte je Zeile × 528 Zeilen = 52 272 Byte, Bit 1 = weiß) und nur für Geräte,
// die es in X-Cap ankündigen (Kennungen „rle“ und „delta“). Ältere Firmware bekommt das Bild unverändert.
//
//  - rle: PackBits auf den Bytes der Ebene. Kopfbyte n: 0…127 → n+1 Byte folgen wörtlich, 129…255 → das nächste Byte
//    257−n mal, 128 → nichts (wird übersprungen). Entpacken im Datenstrom ohne zweiten Puffer.
//  - delta: Unterschied zu einer Kopie, die das Gerät schon hat (ETag in If-None-Match bzw. X-Have): Kopf y0 (u16 LE),
//    n (u16 LE) = erste geänderte Zeile und Zahl der Zeilen, danach PackBits von (alt XOR neu) über genau diese Zeilen.
//    n = 0: Ebene unverändert (nur der ETag ist neu).
//  - Prüfsumme: CRC-32 (wie zlib) über die ENTPACKTE neue Ebene, Kopf X-Img-Crc (8 Hex-Ziffern). Das Gerät prüft nach dem
//    Entpacken bzw. Anwenden; bei Abweichung holt es das volle Bild (ohne If-None-Match).
// ETag und Bild-Hash beziehen sich immer auf das ungepackte Bild.
import { crc32 } from 'node:zlib';

export const ROW_BYTES = 99, ROWS = 528, PLANE = ROW_BYTES * ROWS;

/** PackBits packen */
export function packBits(src) {
  const out = Buffer.allocUnsafe(src.length + Math.ceil(src.length / 128) + 8);
  let o = 0, i = 0;
  const n = src.length;
  while (i < n) {
    let r = 1;
    while (i + r < n && r < 128 && src[i + r] === src[i]) r++;
    if (r >= 3 || (r === 2 && i + r >= n)) { out[o++] = 257 - r; out[o++] = src[i]; i += r; continue; }
    // wörtlich bis zur nächsten Wiederholung von mindestens 3 Byte (höchstens 128 Byte am Stück)
    const s = i;
    while (i < n && i - s < 128) {
      if (i + 2 < n && src[i] === src[i + 1] && src[i] === src[i + 2]) break;
      i++;
    }
    out[o++] = i - s - 1;
    src.copy(out, o, s, i);
    o += i - s;
  }
  return Buffer.from(out.subarray(0, o));
}

/** PackBits entpacken; len = erwartete Länge (Fehler bei Über- oder Unterlauf) */
export function unpackBits(src, len) {
  const out = Buffer.alloc(len);
  let o = 0, i = 0;
  while (i < src.length) {
    const h = src[i++];
    if (h < 128) {
      const c = h + 1;
      if (o + c > len || i + c > src.length) throw new Error('PackBits: zu lang');
      src.copy(out, o, i, i + c); o += c; i += c;
    } else if (h > 128) {
      const c = 257 - h;
      if (o + c > len || i >= src.length) throw new Error('PackBits: zu lang');
      out.fill(src[i++], o, o + c); o += c;
    }
  }
  if (o !== len) throw new Error('PackBits: zu kurz');
  return out;
}

/** CRC-32 als 8 Hex-Ziffern */
export const crcHex = (buf) => (crc32(buf) >>> 0).toString(16).padStart(8, '0');

/** Differenz alt → neu (gleich lang): Kopf y0, n und PackBits von alt XOR neu über die geänderten Zeilen */
export function deltaEncode(oldPlane, newPlane, rowBytes = ROW_BYTES) {
  if (oldPlane.length !== newPlane.length) throw new Error('Differenz: Größe passt nicht');
  const rows = Math.floor(newPlane.length / rowBytes);
  let y0 = -1, y1 = -1;
  for (let y = 0; y < rows; y++) {
    const a = y * rowBytes;
    if (oldPlane.compare(newPlane, a, a + rowBytes, a, a + rowBytes) !== 0) { if (y0 < 0) y0 = y; y1 = y; }
  }
  const head = Buffer.alloc(4);
  if (y0 < 0) return head;
  const n = y1 - y0 + 1;
  head.writeUInt16LE(y0, 0); head.writeUInt16LE(n, 2);
  const x = Buffer.allocUnsafe(n * rowBytes), b = y0 * rowBytes;
  for (let j = 0; j < x.length; j++) x[j] = oldPlane[b + j] ^ newPlane[b + j];
  return Buffer.concat([head, packBits(x)]);
}

/** Differenz anwenden (wie das Gerät; für Tests und Beispieldaten): liefert die neue Ebene */
export function deltaApply(oldPlane, delta, rowBytes = ROW_BYTES) {
  const out = Buffer.from(oldPlane);
  if (delta.length < 4) throw new Error('Differenz: Kopf fehlt');
  const y0 = delta.readUInt16LE(0), n = delta.readUInt16LE(2);
  if (!n) return out;
  if ((y0 + n) * rowBytes > out.length) throw new Error('Differenz: Zeilen außerhalb');
  const x = unpackBits(delta.subarray(4), n * rowBytes);
  for (let j = 0; j < x.length; j++) out[y0 * rowBytes + j] ^= x[j];
  return out;
}

/** Fähigkeiten aus X-Cap („act,rle,delta,clk“); delta nur zusammen mit rle */
export function capsOf(cap) {
  const s = new Set(String(cap ?? '').toLowerCase().split(/[\s,;]+/).filter(Boolean));
  // ab 1.7.0: fast (schnelles Blättern), bundle (Abruf mit Bild), spi (X-Spi) – nur Kennungen, ändern das Bild nicht;
  // nur vorhanden, wenn angekündigt; ab 1.9.0: cg (großer Countdown, Uhr-Feld „cg“ – der Server schickt es immer mit,
  // ältere Firmware übergeht die Kennung)
  const o = { rle: s.has('rle'), delta: s.has('delta') && s.has('rle'), clk: s.has('clk') };
  for (const k of ['fast', 'bundle', 'spi', 'cg']) if (s.has(k)) o[k] = true;
  // ab 1.8.0: ttl (Gültigkeit je Seite im Abruf, X-Ttl und 11. Feld), p20 (Zwischenspeicher für 20 Plätze samt Unterseiten)
  for (const k of ['ttl', 'p20']) if (s.has(k)) o[k] = true;
  return o;
}

/**
 * Zuletzt gesendete Ebene je Gerät und Seite – Grundlage für Differenzbilder. Gepackt gespeichert (PackBits), begrenzt auf
 * maxBytes insgesamt (am längsten nicht benutzte zuerst raus) und ttlMs je Eintrag. Je Schlüssel nur das zuletzt gesendete Bild.
 */
export class BaseStore {
  constructor({ maxBytes = 8 * 1024 * 1024, ttlMs = 12 * 3600_000 } = {}) {
    this.maxBytes = maxBytes; this.ttlMs = ttlMs;
    this.map = new Map(); this.bytes = 0;
  }
  put(key, etag, plane, now) {
    this.drop(key);
    const z = packBits(plane);
    if (z.length > this.maxBytes) return;
    this.map.set(key, { etag, z, len: plane.length, at: now });
    this.bytes += z.length;
    while (this.bytes > this.maxBytes) this.drop(this.map.keys().next().value);
  }
  /** Ebene zum ETag, sofern noch da und frisch; sonst null */
  get(key, etag, now) {
    const e = this.map.get(key);
    if (!e) return null;
    if (now - e.at > this.ttlMs) { this.drop(key); return null; }
    if (e.etag !== etag) return null;
    this.map.delete(key); this.map.set(key, e);   // zuletzt benutzt nach hinten
    return unpackBits(e.z, e.len);
  }
  drop(key) {
    const e = this.map.get(key);
    if (!e) return;
    this.bytes -= e.z.length;
    this.map.delete(key);
  }
  get size() { return this.map.size; }
}
