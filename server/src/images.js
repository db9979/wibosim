// Eigene Bilder: Spieler-Avatare und Firmenlogos (Gründer). Der Browser schneidet das Bild quadratisch zu und kodiert
// es neu (WebP, sonst PNG/JPEG) – dabei fallen EXIF- und GPS-Daten weg. Der Server traut dem trotzdem nicht: Er prüft
// die Signatur (Magic Bytes), geht den Aufbau der Datei durch (nur bekannte Blöcke, nichts hinter dem Dateiende),
// entfernt Text- und Metadatenblöcke (EXIF, GPS, XMP, Kommentare) selbst noch einmal, liest die Abmessungen aus dem Kopf und verlangt genau 256×256 (Avatar) bzw. 128×128
// (Logo) bei höchstens 100 KB. Ausgeliefert wird nur über /img/<sha256>.<endung> mit festem Typ (routes/images.js).
//
// Speicher: Tabelle `images` (store.js) mit den Bytes – damit stecken die Bilder in jeder Sicherung. Je Spieler und
// Bildart gibt es höchstens ein sichtbares (`ok`) und ein wartendes (`pending`) Bild; ersetzte Bilder werden gelöscht,
// abgelehnte verlieren sofort ihre Bytes und verschwinden nach 30 Tagen ganz.
// Moderation: Firmenlogos erst nach Freigabe sichtbar, Avatare sofort (Einstellung imgAvatarReview). Avatare lassen
// sich melden (`image_reports`).
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { cleanText } from './util.js';

export const KINDS = { avatar: { px: 256, label: 'Avatar' }, logo: { px: 128, label: 'Firmenlogo' } };
export const MAX_BYTES = 100 * 1024;
export const MIME_EXT = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' };
const DAY = 86_400_000;
const KEEP_REJECTED_MS = 30 * DAY;

// ---------------------------------------------------------------- Prüfung der Datei
const bad = (msg) => { const e = new Error(msg); e.imgReject = true; return e; };
// Zeichenfolgen, die in einem Bild nichts verloren haben (HTML/SVG/Skript – Polyglot-Dateien)
const MARKUP = /<(?:script|html|svg|!doctype|\?xml|iframe|body|object|embed|meta|style)/i;

/**
 * PNG: IHDR zuerst, Prüfsummen stimmen, IEND am Ende, nichts dahinter. Kritische Blöcke nur IHDR/PLTE/IDAT/IEND;
 * Zusatzblöcke außer Farb- und Transparenzangaben (Text, EXIF, Zeit, Herstellerblöcke wie iDOT …) werden entfernt.
 */
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_CRIT = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND']);
const PNG_KEEP = new Set(['tRNS', 'sRGB', 'gAMA', 'cHRM', 'pHYs']);
function parsePng(b) {
  let o = 8, w = 0, h = 0, first = true, end = false, idat = false;
  const keep = [PNG_SIG];
  while (o + 12 <= b.length) {
    const len = b.readUInt32BE(o);
    const type = b.toString('latin1', o + 4, o + 8);
    if (len > b.length - o - 12 || !/^[A-Za-z]{4}$/.test(type)) throw bad('PNG-Datei ist beschädigt');
    const critical = type[0] === type[0].toUpperCase();
    if (critical && !PNG_CRIT.has(type)) throw bad(`PNG enthält einen nicht erlaubten Block (${type})`);
    if (first !== (type === 'IHDR')) throw bad('PNG-Datei ist beschädigt');
    const crc = zlib.crc32(b.subarray(o + 4, o + 8 + len));
    if (crc !== b.readUInt32BE(o + 8 + len)) throw bad('PNG-Datei ist beschädigt (Prüfsumme)');
    if (type === 'IHDR') { if (len !== 13) throw bad('PNG-Datei ist beschädigt'); w = b.readUInt32BE(o + 8); h = b.readUInt32BE(o + 12); }
    if (type === 'IDAT') idat = true;
    if (critical || PNG_KEEP.has(type)) keep.push(b.subarray(o, o + 12 + len));
    first = false;
    o += 12 + len;
    if (type === 'IEND') { end = true; break; }
  }
  if (!end || !idat) throw bad('PNG-Datei ist unvollständig');
  if (o !== b.length) throw bad('Hinter dem Bild stehen weitere Daten');
  return { mime: 'image/png', w, h, data: Buffer.concat(keep) };
}

/**
 * JPEG: Segmente bis zum Bildinhalt durchgehen. Behalten werden nur die zum Dekodieren nötigen (JFIF, Adobe,
 * Quantisierung, Huffman, Restart, Baseline/Progressive); Kommentare, EXIF/GPS, XMP, ICC und Herstellersegmente fallen
 * weg. Andere Kodierungen (verlustfrei, arithmetisch) werden abgelehnt. Ende mit FFD9, nichts dahinter.
 */
const JPEG_KEEP = new Set([0xe0, 0xee, 0xdb, 0xc4, 0xdd, 0xc0, 0xc1, 0xc2]);
const JPEG_DROP = (m) => (m >= 0xe1 && m <= 0xef) || m === 0xfe;
function parseJpeg(b) {
  let o = 2, w = 0, h = 0;
  const keep = [b.subarray(0, 2)];
  for (;;) {
    if (o + 4 > b.length || b[o] !== 0xff) throw bad('JPEG-Datei ist beschädigt');
    const m = b[o + 1];
    if (m === 0xff) { o++; continue; }
    const len = b.readUInt16BE(o + 2);
    if (len < 2 || o + 2 + len > b.length) throw bad('JPEG-Datei ist beschädigt');
    if (m === 0xda) break;   // Bildinhalt beginnt
    if (JPEG_KEEP.has(m)) keep.push(b.subarray(o, o + 2 + len));
    else if (!JPEG_DROP(m)) throw bad('JPEG mit nicht unterstützter Kodierung');
    if (m >= 0xc0 && m <= 0xc2) { if (len < 8) throw bad('JPEG-Datei ist beschädigt'); h = b.readUInt16BE(o + 5); w = b.readUInt16BE(o + 7); }
    o += 2 + len;
  }
  if (!w || !h) throw bad('JPEG ohne Bildgröße');
  if (b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) throw bad('Hinter dem Bild stehen weitere Daten');
  keep.push(b.subarray(o));
  return { mime: 'image/jpeg', w, h, data: Buffer.concat(keep) };
}

/**
 * WebP: RIFF-Länge = Dateilänge, keine Animation. Behalten: VP8X (ohne Hinweis auf Metadaten), ALPH, VP8, VP8L;
 * ICC, EXIF, XMP und unbekannte Abschnitte fallen weg.
 */
const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH']);
function parseWebp(b) {
  if (b.readUInt32LE(4) + 8 !== b.length) throw bad('Hinter dem Bild stehen weitere Daten');
  let o = 12, w = 0, h = 0, frame = false;
  const keep = [];
  while (o < b.length) {
    if (o + 8 > b.length) throw bad('WebP-Datei ist beschädigt');
    const type = b.toString('latin1', o, o + 4);
    const len = b.readUInt32LE(o + 4);
    const d = o + 8;
    const next = d + len + (len & 1);
    if (len > b.length - d || next > b.length) throw bad('WebP-Datei ist beschädigt');
    if (type === 'ANIM' || type === 'ANMF') throw bad('Animierte Bilder sind nicht erlaubt');
    if (type === 'VP8X') {
      if (len < 10) throw bad('WebP-Datei ist beschädigt');
      if (b[d] & 0x02) throw bad('Animierte Bilder sind nicht erlaubt');
      w = 1 + b.readUIntLE(d + 4, 3); h = 1 + b.readUIntLE(d + 7, 3);
      const x = Buffer.from(b.subarray(o, next));
      x[8] &= ~0x2c;   // Kennzeichen für ICC (0x20), EXIF (0x08) und XMP (0x04) löschen – die Abschnitte fallen weg
      keep.push(x);
    } else if (type === 'VP8 ') {
      if (len < 10 || b[d + 3] !== 0x9d || b[d + 4] !== 0x01 || b[d + 5] !== 0x2a) throw bad('WebP-Datei ist beschädigt');
      const fw = b.readUInt16LE(d + 6) & 0x3fff, fh = b.readUInt16LE(d + 8) & 0x3fff;
      if (w && (w !== fw || h !== fh)) throw bad('WebP-Größenangaben widersprechen sich');
      w = fw; h = fh; frame = true;
    } else if (type === 'VP8L') {
      if (len < 5 || b[d] !== 0x2f) throw bad('WebP-Datei ist beschädigt');
      const bits = b.readUInt32LE(d + 1);
      const fw = (bits & 0x3fff) + 1, fh = ((bits >>> 14) & 0x3fff) + 1;
      if (w && (w !== fw || h !== fh)) throw bad('WebP-Größenangaben widersprechen sich');
      w = fw; h = fh; frame = true;
    }
    if (type !== 'VP8X' && WEBP_KEEP.has(type)) keep.push(b.subarray(o, next));
    o = next;
  }
  if (o !== b.length || !frame) throw bad('WebP-Datei ist unvollständig');
  const body = Buffer.concat([Buffer.from('WEBP', 'latin1'), ...keep]);
  const head = Buffer.alloc(8); head.write('RIFF', 0, 'latin1'); head.writeUInt32LE(body.length, 4);
  return { mime: 'image/webp', w, h, data: Buffer.concat([head, body]) };
}

/**
 * Bilddatei prüfen und von Metadaten befreien. Wirft einen Fehler mit deutscher Meldung, sonst
 * {mime, ext, w, h, data} – data ist die bereinigte Datei, die gespeichert wird.
 * @param {Buffer} buf
 * @param {{px?: number, maxBytes?: number}} [o] verlangte Kantenlänge (quadratisch); maxBytes: Obergrenze (Bildmodell: größer)
 */
export function inspectImage(buf, { px, maxBytes = MAX_BYTES } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) throw bad('Keine Bilddatei');
  if (buf.length > maxBytes) throw bad(`Bild zu groß (höchstens ${maxBytes >= 1024 * 1024 ? `${Math.round(maxBytes / 1024 / 1024)} MB` : `${Math.round(maxBytes / 1024)} KB`})`);
  let r;
  if (buf.subarray(0, 8).equals(PNG_SIG)) r = parsePng(buf);
  else if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) r = parseJpeg(buf);
  else if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') r = parseWebp(buf);
  else throw bad('Nur PNG, JPEG oder WebP (kein SVG, GIF oder HTML)');
  if (MARKUP.test(r.data.toString('latin1'))) throw bad('Bild enthält unzulässige Daten – bitte ein anderes Bild wählen');
  if (!(r.w > 0 && r.h > 0)) throw bad('Bild ohne gültige Größe');
  if (px && (r.w !== px || r.h !== px)) throw bad(`Bild muss genau ${px}×${px} Pixel groß sein`);
  return { ...r, ext: MIME_EXT[r.mime] };
}

export const fileOf = (row) => `${row.sha256}.${MIME_EXT[row.mime]}`;
export const FILE_RE = /^([0-9a-f]{64})\.(webp|png|jpg)$/;

// ---------------------------------------------------------------- Verwaltung
export class Images {
  /**
   * @param {{game: any, cfg: () => any, broadcast?: (m: any) => void, now?: () => number}} o
   */
  constructor({ game, cfg, broadcast = () => {}, now = () => Date.now() }) {
    this.g = game;
    this.cfg = cfg;
    this.broadcast = broadcast;
    this.now = now;
    this.cache = null;
  }
  get db() { return this.g.store.db; }
  #all(sql, ...a) { return this.db.prepare(sql).all(...a); }
  #get(sql, ...a) { return this.db.prepare(sql).get(...a); }
  #run(sql, ...a) { return this.db.prepare(sql).run(...a); }
  get #c() {
    const c = this.cfg() ?? {};
    return {
      on: c.imgEnabled !== false, avatarReview: !!c.imgAvatarReview, changeH: Number(c.imgChangeHours ?? 24),
      dailyMax: Number(c.imgDailyMax ?? 6), queueMax: Number(c.imgQueueMax ?? 200),
    };
  }

  /** Sichtbare Bilder haben sich geändert: Zwischenspeicher verwerfen und allen Clients die neue Zuordnung schicken */
  touch() {
    this.cache = null;
    try { this.broadcast({ type: 'imgs', imgs: this.publicMap() }); } catch (e) { console.warn('[bilder]', e.message); }
  }

  /** Öffentliche Zuordnung: {av: {Spielername: Datei}, logo: {Symbol: Datei}} */
  publicMap() {
    if (this.cacheDb !== this.db) { this.cache = null; this.cacheDb = this.db; }   // nach dem Wiederherstellen einer Sicherung neu lesen
    this.cache ??= this.#all("SELECT kind, owner, target, sha256, mime FROM images WHERE status = 'ok' AND bytes IS NOT NULL ORDER BY id");
    const av = {}, logo = {};
    for (const r of this.cache) {
      if (r.kind === 'avatar') { const p = this.g.players.get(r.owner); if (p && !p.rival) av[p.name] = fileOf(r); }
      else if (r.kind === 'logo') { const pf = this.#firm(r.target); if (pf) logo[pf.symbol] = fileOf(r); }
    }
    return { av, logo };
  }
  #firm(id) { return (this.g.firm?.list ?? []).find((x) => x.id === id && x.status !== 'closed') ?? null; }

  /** Bild für die Auslieferung: nur sichtbare oder wartende (Vorschau für Besitzer und Spielleitung) */
  file(name) {
    const m = FILE_RE.exec(String(name ?? ''));
    if (!m) return null;
    const mime = Object.keys(MIME_EXT).find((k) => MIME_EXT[k] === m[2]);
    const r = this.#get("SELECT bytes, mime, status FROM images WHERE sha256 = ? AND mime = ? AND status IN ('ok','pending') AND bytes IS NOT NULL ORDER BY status = 'ok' DESC LIMIT 1", m[1], mime);
    return r ? { mime: r.mime, data: Buffer.from(r.bytes), ok: r.status === 'ok' } : null;
  }

  /** Wer darf hochladen? (Fehler mit Begründung) */
  #check(p, kind) {
    // p.bot ist der Zustand der Bot-Erkennung (botguard.js), kein Kennzeichen für Bots – nur Rivalen sind ausgeschlossen
    if (!p || p.rival) throw new Error('Nur angemeldete Spieler können Bilder hochladen');
    if (!KINDS[kind]) throw new Error('Unbekannte Bildart');
    const c = this.#c;
    if (!c.on) throw new Error('Eigene Bilder sind derzeit abgeschaltet');
    if (p.imgBan) throw new Error('Du darfst derzeit keine Bilder hochladen (Sperre durch die Spielleitung)');
  }
  /** Firma, deren Logo der Spieler setzen darf (nur Gründer, Firma nicht beendet) */
  #ownFirm(p) {
    let pf = null;
    try { pf = this.g.firm?.founderFirm(p); } catch { pf = null; }
    if (!pf || pf.status === 'closed' || pf.ended) throw new Error('Ein Firmenlogo kann nur der Gründer einer Firma hochladen');
    return pf;
  }
  #nextAt(p, kind) {
    const h = this.#c.changeH;
    const at = p.imgAt?.[kind];
    return h > 0 && at ? at + h * 3_600_000 : 0;
  }

  /**
   * Bild hochladen. Liefert den eigenen Stand (wie mine()).
   * @param {any} p Spieler
   * @param {'avatar'|'logo'} kind
   * @param {Buffer} buf
   */
  upload(p, kind, buf) {
    this.#check(p, kind);
    const c = this.#c;
    const now = this.now();
    const pf = kind === 'logo' ? this.#ownFirm(p) : null;
    const next = this.#nextAt(p, kind);
    if (next > now) throw new Error(`Bildwechsel erst wieder ab ${new Date(next).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} möglich`);
    const log = (p.imgLog ?? []).filter((t) => now - t < DAY);
    if (log.length >= c.dailyMax) throw new Error('Tageskontingent für Bilder erreicht – bitte morgen erneut versuchen');
    // Die Spielleitung müsste eigene Bilder nur selbst freigeben – sie sind sofort sichtbar.
    const review = !p.isAdmin && (kind === 'logo' || c.avatarReview);
    if (review && (this.#get("SELECT COUNT(*) AS n FROM images WHERE status = 'pending'")?.n ?? 0) >= c.queueMax) throw new Error('Gerade warten zu viele Bilder auf Freigabe – bitte später erneut versuchen');
    const info = inspectImage(buf, { px: KINDS[kind].px });
    const data = info.data;   // bereinigt (ohne Metadaten)
    const sha = crypto.createHash('sha256').update(data).digest('hex');
    const target = pf?.id ?? null;
    const status = review ? 'pending' : 'ok';
    this.db.exec('BEGIN');
    try {
      // ein wartendes Bild ersetzt das vorige wartende; ein sofort sichtbares ersetzt alles bisherige
      if (status === 'pending') this.#delWhere(kind, p.id, target, "status = 'pending'");
      else this.#delWhere(kind, p.id, target, "status IN ('pending','ok')");
      this.#run('INSERT INTO images (kind, owner, target, sha256, mime, size, bytes, status, created) VALUES (?,?,?,?,?,?,?,?,?)',
        kind, p.id, target, sha, info.mime, data.length, data, status, now);
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
    p.imgAt = { ...(p.imgAt ?? {}), [kind]: now };
    p.imgLog = [...log, now];
    this.g.markDirty(p);
    this.g.store.audit(p.name, 'imgUpload', { kind, status, size: data.length, firm: pf?.symbol ?? null });
    if (status === 'pending') this.#tellAdmins('Bild wartet auf Freigabe', `${p.name} hat ${kind === 'logo' ? `ein Firmenlogo für ${pf.name}` : 'einen Avatar'} hochgeladen. Prüfen unter Admin → Moderation & Aufsicht → Bilder.`);
    else this.touch();
    return this.mine(p);
  }
  /** Bilder einer Art löschen (Logos: alle der Firma, gleich wer sie hochgeladen hat) */
  #delWhere(kind, owner, target, cond) {
    if (kind === 'logo') return this.#run(`DELETE FROM images WHERE kind = 'logo' AND target = ? AND ${cond}`, target).changes;
    return this.#run(`DELETE FROM images WHERE kind = 'avatar' AND owner = ? AND ${cond}`, owner).changes;
  }

  /** Eigenes Bild entfernen → zurück zum erzeugten Bild */
  remove(p, kind) {
    if (!p || p.rival) throw new Error('Nicht erlaubt');
    if (!KINDS[kind]) throw new Error('Unbekannte Bildart');
    const pf = kind === 'logo' ? this.#ownFirm(p) : null;
    const n = this.#delWhere(kind, p.id, pf?.id ?? null, "status IN ('pending','ok')");
    if (!n) throw new Error('Kein eigenes Bild vorhanden');
    this.g.store.audit(p.name, 'imgRemove', { kind, firm: pf?.symbol ?? null });
    this.touch();
    return this.mine(p);
  }

  /** Eigener Stand: aktuelles und wartendes Bild je Art, letzte Ablehnung, nächster möglicher Wechsel */
  mine(p) {
    const c = this.#c;
    const out = { enabled: c.on, banned: !!p.imgBan, avatarReview: c.avatarReview, changeHours: c.changeH, maxKb: MAX_BYTES / 1024 };
    let pf = null;
    try { pf = this.g.firm?.founderFirm(p); } catch { pf = null; }
    if (pf?.status === 'closed') pf = null;
    for (const kind of Object.keys(KINDS)) {
      const rows = kind === 'logo'
        ? (pf ? this.#all("SELECT id, sha256, mime, status, reason, created, reviewed FROM images WHERE kind = 'logo' AND target = ? ORDER BY id DESC", pf.id) : [])
        : this.#all("SELECT id, sha256, mime, status, reason, created, reviewed FROM images WHERE kind = 'avatar' AND owner = ? ORDER BY id DESC", p.id);
      const pick = (st) => { const r = rows.find((x) => x.status === st); return r ? { file: r.bytes === null ? null : fileOf(r), created: r.created, reason: r.reason ?? null, reviewed: r.reviewed ?? null } : null; };
      const rej = rows.find((x) => x.status === 'rejected');
      const ok = pick('ok'), pend = pick('pending');
      out[kind] = {
        ok, pending: pend,
        rejected: rej && (!ok || rej.id > rows.find((x) => x.status === 'ok').id) && (!pend || rej.id > rows.find((x) => x.status === 'pending').id) ? { reason: rej.reason ?? '', at: rej.reviewed } : null,
        nextAt: Math.max(0, this.#nextAt(p, kind)) || null,
        ...(kind === 'logo' ? { firm: pf ? { id: pf.id, symbol: pf.symbol, name: pf.name } : null } : {}),
      };
    }
    return out;
  }

  /** Avatar eines anderen Spielers melden */
  report(p, name, reason = '') {
    if (!p || p.rival) throw new Error('Bitte anmelden');
    const who = this.g.byName(name);
    if (!who || who.id === p.id) throw new Error('Dieses Bild kannst du nicht melden');
    const r = this.#get("SELECT id FROM images WHERE kind = 'avatar' AND owner = ? AND status = 'ok' ORDER BY id DESC LIMIT 1", who.id);
    if (!r) throw new Error(`${who.name} hat kein eigenes Bild`);
    if (this.#get('SELECT 1 AS x FROM image_reports WHERE image = ? AND reporter = ?', r.id, p.id)) throw new Error('Dieses Bild hast du schon gemeldet');
    const recent = this.#get('SELECT COUNT(*) AS n FROM image_reports WHERE reporter = ? AND ts > ?', p.id, this.now() - DAY)?.n ?? 0;
    if (recent >= 10) throw new Error('Zu viele Meldungen heute – bitte morgen erneut versuchen');
    this.#run('INSERT INTO image_reports (ts, image, reporter, reason) VALUES (?,?,?,?)', this.now(), r.id, p.id, cleanText(reason, 300));
    this.#tellAdmins('Bild gemeldet', `${p.name} hat den Avatar von ${who.name} gemeldet. Prüfen unter Admin → Moderation & Aufsicht → Bilder.`);
    return { ok: true };
  }

  #tellAdmins(title, text) {
    for (const a of this.g.players.values()) if (a.isAdmin && !a.rival) this.g.notify(a.id, { kind: 'admin', title, text });
  }

  // ---------------------------------------------------------------- Spielleitung
  /** Liste für die Spielleitung. which: pending (Warteschlange), reported (gemeldet), ok (sichtbar), rejected */
  adminList(which = 'pending') {
    const nameOf = (id) => this.g.players.get(id)?.name ?? '(gelöschtes Konto)';
    const reports = new Map();
    for (const x of this.#all('SELECT image, ts, reporter, reason FROM image_reports WHERE done = 0 ORDER BY id')) {
      if (!reports.has(x.image)) reports.set(x.image, []);
      reports.get(x.image).push({ ts: x.ts, by: nameOf(x.reporter), reason: x.reason });
    }
    let rows;
    if (which === 'reported') rows = reports.size ? this.#all(`SELECT * FROM images WHERE id IN (${[...reports.keys()].map(() => '?').join(',')}) ORDER BY id DESC`, ...reports.keys()) : [];
    else if (['pending', 'ok', 'rejected'].includes(which)) rows = this.#all(`SELECT * FROM images WHERE status = ? ORDER BY id ${which === 'pending' ? 'ASC' : 'DESC'} LIMIT 200`, which);
    else throw new Error('Unbekannte Liste');
    const counts = Object.fromEntries(['pending', 'ok', 'rejected'].map((s) => [s, this.#get('SELECT COUNT(*) AS n FROM images WHERE status = ?', s)?.n ?? 0]));
    counts.reported = reports.size;
    const banned = [...this.g.players.values()].filter((q) => q.imgBan && !q.rival).map((q) => q.name).sort();
    return {
      counts, banned,
      list: rows.map((r) => {
        const pf = r.kind === 'logo' ? (this.g.firm?.list ?? []).find((x) => x.id === r.target) : null;
        const owner = this.g.players.get(r.owner);
        return {
          id: r.id, kind: r.kind, owner: nameOf(r.owner), ownerBanned: !!owner?.imgBan, status: r.status, reason: r.reason ?? null,
          file: r.bytes === null ? null : fileOf(r), mime: r.mime, size: r.size, created: r.created, reviewed: r.reviewed ?? null, reviewedBy: r.reviewedBy ?? null,
          firm: pf ? { symbol: pf.symbol, name: pf.name, status: pf.status } : null, reports: reports.get(r.id) ?? [],
        };
      }),
    };
  }

  /**
   * Entscheidung der Spielleitung. op: approve (freigeben), reject (ablehnen, Grund), remove (sichtbares Bild entfernen,
   * Grund), dismiss (Meldungen als unbedenklich schließen)
   */
  adminAct(actor, id, op, reason = '') {
    const r = this.#get('SELECT * FROM images WHERE id = ?', Number(id));
    if (!r) throw new Error('Bild nicht gefunden');
    const why = cleanText(reason, 200);
    const now = this.now();
    const what = r.kind === 'logo' ? 'Dein Firmenlogo' : 'Dein Profilbild';
    if (op === 'approve') {
      if (r.status !== 'pending') throw new Error('Nur wartende Bilder lassen sich freigeben');
      this.db.exec('BEGIN');
      try {
        if (r.kind === 'logo') this.#run("DELETE FROM images WHERE kind = 'logo' AND target = ? AND status = 'ok'", r.target);
        else this.#run("DELETE FROM images WHERE kind = 'avatar' AND owner = ? AND status = 'ok'", r.owner);
        this.#run("UPDATE images SET status = 'ok', reviewed = ?, reviewedBy = ?, reason = NULL WHERE id = ?", now, actor.name, r.id);
        this.db.exec('COMMIT');
      } catch (e) { this.db.exec('ROLLBACK'); throw e; }
      this.g.notify(r.owner, { kind: 'admin', title: `${what} wurde freigegeben`, text: r.kind === 'logo' ? 'Das neue Logo ist jetzt überall im Spiel zu sehen.' : 'Dein Bild ist jetzt für alle sichtbar.' });
    } else if (op === 'reject' || op === 'remove') {
      if (op === 'reject' && r.status !== 'pending') throw new Error('Nur wartende Bilder lassen sich ablehnen');
      if (op === 'remove' && r.status !== 'ok') throw new Error('Nur sichtbare Bilder lassen sich entfernen');
      if (!why) throw new Error('Bitte einen Grund angeben');
      this.#run("UPDATE images SET status = 'rejected', bytes = NULL, reviewed = ?, reviewedBy = ?, reason = ? WHERE id = ?", now, actor.name, why, r.id);
      this.#run('UPDATE image_reports SET done = 1 WHERE image = ?', r.id);
      // Nach einer Ablehnung darf sofort ein anderes Bild hochgeladen werden
      const o = this.g.players.get(r.owner);
      if (o?.imgAt?.[r.kind]) { o.imgAt = { ...o.imgAt, [r.kind]: 0 }; this.g.markDirty(o); }
      this.g.notify(r.owner, { kind: 'admin', title: `${what} wurde ${op === 'reject' ? 'nicht freigegeben' : 'entfernt'}`, text: `Grund: ${why}. Bis du ein neues Bild hochlädst, zeigt das Spiel wieder das erzeugte Bild.` });
    } else if (op === 'dismiss') {
      this.#run('UPDATE image_reports SET done = 1 WHERE image = ?', r.id);
    } else throw new Error('Unbekannte Entscheidung');
    this.g.store.audit(actor.name, { approve: 'imgApprove', reject: 'imgReject', remove: 'imgRemoveAdmin', dismiss: 'imgDismiss' }[op], { id: r.id, kind: r.kind, player: this.g.players.get(r.owner)?.name ?? null, ...(why ? { reason: why } : {}) });
    if (op !== 'dismiss') this.touch();
    return { ok: true };
  }

  /** Upload-Sperre je Spieler setzen oder aufheben (bestehende Bilder bleiben, bis sie einzeln entfernt werden) */
  adminBan(actor, name, ban = true) {
    const p = this.g.byName(name);
    if (!p || p.rival) throw new Error('Spieler nicht gefunden');
    if (ban) p.imgBan = true; else delete p.imgBan;
    this.g.markDirty(p);
    this.g.store.audit(actor.name, ban ? 'imgBan' : 'imgUnban', { player: p.name });
    this.g.notify(p.id, { kind: 'admin', title: ban ? 'Bilder-Upload gesperrt' : 'Bilder-Upload wieder möglich', text: ban ? 'Die Spielleitung hat das Hochladen eigener Bilder für dein Konto gesperrt.' : 'Du kannst wieder eigene Bilder hochladen.' });
    return { ok: true };
  }

  // ---------------------------------------------------------------- Pflege, Datenschutz
  /** Abgelehnte nach 30 Tagen, Bilder gelöschter Konten und Logos beendeter Firmen entfernen */
  cleanup() {
    const now = this.now();
    let n = Number(this.#run("DELETE FROM images WHERE status = 'rejected' AND COALESCE(reviewed, created) < ?", now - KEEP_REJECTED_MS).changes);
    const live = new Set(this.g.players.keys());
    for (const r of this.#all('SELECT DISTINCT owner FROM images')) if (!live.has(r.owner)) n += Number(this.#run('DELETE FROM images WHERE owner = ?', r.owner).changes);
    for (const r of this.#all("SELECT DISTINCT target FROM images WHERE kind = 'logo'")) if (!this.#firm(r.target)) n += Number(this.#run("DELETE FROM images WHERE kind = 'logo' AND target IS ?", r.target).changes);
    n += Number(this.#run('DELETE FROM image_reports WHERE image NOT IN (SELECT id FROM images)').changes);
    if (n) this.touch();
    return n;
  }

  /** Datenexport: eigene Bilder (mit Inhalt als data:-URL) */
  exportFor(pid) {
    return this.#all('SELECT kind, target, mime, size, bytes, status, reason, created, reviewed FROM images WHERE owner = ? ORDER BY id', pid).map((r) => ({
      art: KINDS[r.kind]?.label ?? r.kind, status: { ok: 'sichtbar', pending: 'wartet auf Freigabe', rejected: 'abgelehnt' }[r.status] ?? r.status,
      grund: r.reason ?? null, hochgeladen: new Date(r.created).toISOString(), geprueft: r.reviewed ? new Date(r.reviewed).toISOString() : null,
      typ: r.mime, groesse: r.size, firma: r.target ?? null, daten: r.bytes ? `data:${r.mime};base64,${Buffer.from(r.bytes).toString('base64')}` : null,
    }));
  }
}
