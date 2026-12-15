// ZIP lesen für heruntergeladene reMarkable-Dokumente (.rmdoc von `rmapi get`) – mit zlib, ohne Abhängigkeit.
//
// Die Datei kommt aus der Cloud und ist nicht vertrauenswürdig. Darum:
// - Größe des Archivs höchstens MAX_ZIP (20 MB), höchstens MAX_ENTRIES Einträge;
// - je Eintrag höchstens MAX_ENTRY entpackt, alle Einträge zusammen höchstens MAX_TOTAL (Schutz vor Zip-Bomben): zlib
//   bricht beim Entpacken selbst ab (maxOutputLength), die Größenangabe im Verzeichnis wird nicht geglaubt;
// - Verhältnis entpackt/gepackt je Eintrag höchstens MAX_RATIO (über 1 MB entpackt);
// - Namen: nur relative Pfade aus einfachen Zeichen, kein „..“, kein „/“ am Anfang, kein „\“, keine Laufwerksbuchstaben;
//   es wird nie etwas auf die Platte geschrieben – Einträge landen nur als Buffer im Speicher;
// - nur „gespeichert“ (0) und „Deflate“ (8); verschlüsselte Einträge und ZIP64 werden abgelehnt;
// - Prüfsumme (CRC-32) je Eintrag;
// - Zeitlimit für das ganze Archiv (deadline).
// Gelesen wird über das zentrale Verzeichnis am Ende (wie jedes Entpackprogramm), die lokalen Köpfe werden gegengeprüft.
import zlib from 'node:zlib';

export const ZIP_LIMITS = Object.freeze({
  MAX_ZIP: 20 * 1024 * 1024, MAX_ENTRIES: 2000, MAX_ENTRY: 25 * 1024 * 1024, MAX_TOTAL: 60 * 1024 * 1024, MAX_RATIO: 200, TIME_MS: 5000,
});

export class ZipError extends Error {
  constructor(message) { super(message); this.kind = 'zip'; }
}

let TABLE = null;
function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  TABLE ??= Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  let c = 0xffffffff;
  for (const b of buf) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Ist der Eintragsname harmlos? (relativ, keine Rücksprünge, nur übliche Zeichen) */
export function safeName(name) {
  const n = String(name ?? '');
  if (!n || n.length > 240) return false;
  if (/[\\\0-\x1f]/.test(n) || n.startsWith('/') || /^[A-Za-z]:/.test(n)) return false;
  return n.split('/').every((part, i, a) => (part === '' ? i === a.length - 1 : part !== '.' && part !== '..'));
}

/**
 * Archiv lesen. filter(name) entscheidet, welche Einträge entpackt werden (die anderen werden nur geprüft und gezählt).
 * @param {Buffer} buf
 * @param {{filter?: (name: string) => boolean, limits?: Partial<typeof ZIP_LIMITS>, now?: () => number}} [o]
 * @returns {Map<string, Buffer>} Name → Inhalt (nur Dateien, keine Ordner)
 */
export function readZip(buf, { filter = () => true, limits = {}, now = () => performance.now() } = {}) {
  const L = { ...ZIP_LIMITS, ...limits };
  if (!Buffer.isBuffer(buf)) throw new ZipError('Kein Archiv');
  if (buf.length > L.MAX_ZIP) throw new ZipError('Archiv zu groß');
  if (buf.length < 22) throw new ZipError('Kein ZIP-Archiv');
  const t0 = now();
  // Ende des zentralen Verzeichnisses: höchstens 64 KB Kommentar am Ende
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ZipError('Kein ZIP-Archiv');
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOff = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdOff === 0xffffffff || cdSize === 0xffffffff) throw new ZipError('ZIP64 wird nicht unterstützt');
  if (count > L.MAX_ENTRIES) throw new ZipError('Zu viele Dateien im Archiv');
  if (cdOff + cdSize > eocd || cdOff > buf.length) throw new ZipError('Verzeichnis beschädigt');
  const out = new Map();
  let total = 0, p = cdOff;
  for (let k = 0; k < count; k++) {
    if (now() - t0 > L.TIME_MS) throw new ZipError('Zeitlimit beim Entpacken');
    if (p + 46 > eocd || buf.readUInt32LE(p) !== 0x02014b50) throw new ZipError('Verzeichnis beschädigt');
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const lho = buf.readUInt32LE(p + 42);
    if (p + 46 + nlen > eocd) throw new ZipError('Verzeichnis beschädigt');
    const name = buf.toString(flags & 0x0800 ? 'utf8' : 'latin1', p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;
    if (!safeName(name)) throw new ZipError('Unzulässiger Dateiname im Archiv');
    if (flags & 0x0001) throw new ZipError('Verschlüsselte Einträge werden nicht gelesen');
    if (name.endsWith('/')) continue;
    if (out.has(name)) throw new ZipError('Doppelter Dateiname im Archiv');
    if (method !== 0 && method !== 8) throw new ZipError('Unbekannte Kompression');
    // lokaler Kopf
    if (lho + 30 > buf.length || buf.readUInt32LE(lho) !== 0x04034b50) throw new ZipError('Eintrag beschädigt');
    const lnlen = buf.readUInt16LE(lho + 26), lxlen = buf.readUInt16LE(lho + 28);
    const start = lho + 30 + lnlen + lxlen;
    if (start + csize > buf.length) throw new ZipError('Eintrag beschädigt');
    const want = filter(name);
    // Größenangaben gelten nur als Obergrenze-Vorprüfung; entscheidend ist, was zlib tatsächlich liefert
    if (usize > L.MAX_ENTRY) throw new ZipError('Datei im Archiv zu groß');
    if (!want) continue;
    const raw = buf.subarray(start, start + csize);
    let data;
    if (method === 0) {
      if (csize !== usize) throw new ZipError('Eintrag beschädigt');
      data = Buffer.from(raw);
    } else {
      const room = Math.min(L.MAX_ENTRY, L.MAX_TOTAL - total);
      try {
        data = zlib.inflateRawSync(raw, { maxOutputLength: Math.max(1, room) });
      } catch (e) {
        throw new ZipError(e?.code === 'ERR_BUFFER_TOO_LARGE' || /larger than|maxOutputLength/i.test(String(e?.message)) ? 'Archiv entpackt zu groß' : 'Eintrag beschädigt');
      }
      if (data.length > 1024 * 1024 && data.length / Math.max(1, csize) > L.MAX_RATIO) throw new ZipError('Archiv entpackt zu groß');
    }
    if (data.length !== usize) throw new ZipError('Eintrag beschädigt');
    if (crc32(data) !== crc) throw new ZipError('Prüfsumme falsch');
    total += data.length;
    if (total > L.MAX_TOTAL) throw new ZipError('Archiv entpackt zu groß');
    out.set(name, data);
  }
  return out;
}
