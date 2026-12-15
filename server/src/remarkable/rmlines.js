// Leser (und kleiner Schreiber für Tests) für Seiten im reMarkable-Format „.lines“ Version 6 (Firmware ab 3.0: reMarkable 2,
// Paper Pro, Paper Pro Move). Vorlage: rmscene (github.com/ricklupton/rmscene, MIT) und die Formatbeschreibungen von ddvk.
// Gelesen werden nur Striche (Linien): Punkte, Werkzeug, Farbe, Strichbreite – dazu die Seitengröße aus „SceneInfo“.
// Text, Hervorhebungen und Ebenen werden übersprungen.
//
// Aufbau: Kopf „reMarkable .lines file, version=6“ (43 Byte, mit Leerzeichen aufgefüllt), dann Blöcke:
//   u32 Länge · u8 0 · u8 min. Version · u8 akt. Version · u8 Blockart · Inhalt (Länge Byte)
// Inhalt aus „Tags“: varuint (Index << 4 | Art); Art 0xF = Kennung (u8 + varuint), 0xC = Unterblock (u32 Länge + Inhalt),
// 0x8 = 8 Byte (double), 0x4 = 4 Byte (u32/float), 0x1 = 1 Byte.
//   0x05 Strich: 1 Eltern-ID, 2 Element-ID, 3 links, 4 rechts, 5 gelöschte Länge, [6 Wert: u8 Art=3, 1 Werkzeug, 2 Farbe,
//        3 Dicke (double), 4 Startlänge (float), 5 Punkte, 6 Zeitstempel, [7 Verschiebe-ID], [8 RGBA]]
//        Punkte Version 2: je 14 Byte (x f32, y f32, Tempo u16, Breite u16, Richtung u8, Druck u8),
//        Version 1: je 24 Byte (sechs float, Breite = f · 4).
//   0x08 Grabstein: Element gelöscht (Radierer, Rückgängig).  0x0D SceneInfo: 5 Papiergröße (zwei u32).
// Gelöschte Striche (Grabstein, gelöschte Länge > 0, ohne Wert) zählen nicht – so wirkt der Radierer.
//
// Robust gegen kaputte oder bösartige Dateien: Jeder Block wird nur innerhalb seiner Länge gelesen; ein Fehler im Block
// überspringt nur diesen Block; unbekannte Blöcke und Tags werden übersprungen; Grenzen für Blöcke, Striche, Punkte je
// Strich und Punkte gesamt; Zeitlimit. Jede Schleife rückt mindestens ein Byte vor – keine Endlosschleifen.
export const LINES_LIMITS = Object.freeze({ MAX_BYTES: 8 * 1024 * 1024, MAX_BLOCKS: 200_000, MAX_LINES: 20_000, MAX_POINTS_LINE: 20_000, MAX_POINTS: 1_000_000, TIME_MS: 2000 });
export const HEADER_V6 = 'reMarkable .lines file, version=6          ';
const HEAD_RE = /^reMarkable \.lines file, version=(\d)/;

/** Werkzeuge (rmscene Pen) */
export const PEN = Object.freeze({
  PAINTBRUSH_1: 0, PENCIL_1: 1, BALLPOINT_1: 2, MARKER_1: 3, FINELINER_1: 4, HIGHLIGHTER_1: 5, ERASER: 6, MECHANICAL_PENCIL_1: 7,
  ERASER_AREA: 8, PAINTBRUSH_2: 12, MECHANICAL_PENCIL_2: 13, PENCIL_2: 14, BALLPOINT_2: 15, MARKER_2: 16, FINELINER_2: 17,
  HIGHLIGHTER_2: 18, CALIGRAPHY: 21, SHADER: 23,
});
export const isEraser = (t) => t === PEN.ERASER || t === PEN.ERASER_AREA;
export const isHighlighter = (t) => t === PEN.HIGHLIGHTER_1 || t === PEN.HIGHLIGHTER_2 || t === PEN.SHADER;
/** Farben (rmscene PenColor) → Hex für die Darstellung */
export const COLOR_HEX = Object.freeze({
  0: '#141414', 1: '#7d7d7d', 2: '#ffffff', 3: '#e5c51a', 4: '#2f9e44', 5: '#d6336c', 6: '#1c5fc4', 7: '#c92a2a', 8: '#9a9a9a',
  9: '#f2d24b', 10: '#5cb85c', 11: '#18a2b8', 12: '#b83280', 13: '#e5c51a',
});

export class LinesError extends Error {
  constructor(message) { super(message); this.kind = 'lines'; }
}
class Bad extends Error {}

/** Leser für einen Bereich [pos, end) */
class R {
  constructor(buf, pos, end) { this.b = buf; this.p = pos; this.e = end; }
  need(n) { if (n < 0 || this.p + n > this.e) throw new Bad('Ende'); }
  u8() { this.need(1); return this.b[this.p++]; }
  u16() { this.need(2); const v = this.b.readUInt16LE(this.p); this.p += 2; return v; }
  u32() { this.need(4); const v = this.b.readUInt32LE(this.p); this.p += 4; return v; }
  f32() { this.need(4); const v = this.b.readFloatLE(this.p); this.p += 4; return v; }
  f64() { this.need(8); const v = this.b.readDoubleLE(this.p); this.p += 8; return v; }
  varuint() {
    let r = 0, shift = 0;
    for (let i = 0; i < 10; i++) {
      const x = this.u8();
      r += (x & 0x7f) * 2 ** shift;
      if (!(x & 0x80)) return r;
      shift += 7;
    }
    throw new Bad('varuint');
  }
  id() { const a = this.u8(); const b = this.varuint(); return `${a}:${b}`; }
  peekTag() { const p = this.p; try { const t = this.varuint(); return { idx: Math.floor(t / 16), type: t % 16 }; } catch { return null; } finally { this.p = p; } }
  tag(idx, type) { const t = this.varuint(); if (Math.floor(t / 16) !== idx || t % 16 !== type) throw new Bad('Tag'); }
  has(idx, type) { if (this.p >= this.e) return false; const t = this.peekTag(); return !!t && t.idx === idx && t.type === type; }
  /** Unterblock: Länge lesen, Bereich zurückgeben und dahinter weiterlesen */
  sub(idx) { this.tag(idx, 0xc); const n = this.u32(); this.need(n); const s = new R(this.b, this.p, this.p + n); this.p += n; return s; }
  /** beliebigen Tag samt Wert überspringen */
  skipAny() {
    const t = this.varuint() % 16;
    if (t === 0xf) this.id();
    else if (t === 0xc) { const n = this.u32(); this.need(n); this.p += n; }
    else if (t === 0x8) { this.need(8); this.p += 8; }
    else if (t === 0x4) { this.need(4); this.p += 4; }
    else if (t === 0x1) { this.need(1); this.p += 1; }
    else throw new Bad('Tagart');
  }
}

/**
 * Seite lesen.
 * @param {Buffer} buf
 * @returns {{version: number, paper: [number, number]|null, lines: Array<{id: string, tool: number, color: number, rgba: number|null,
 *   thick: number, n: number, xy: Float32Array, w: Float32Array}>, skipped: number, blocks: number}}
 */
export function parseLines(buf, { limits = {}, now = () => performance.now() } = {}) {
  const L = { ...LINES_LIMITS, ...limits };
  if (!Buffer.isBuffer(buf)) throw new LinesError('Keine Seite');
  if (buf.length > L.MAX_BYTES) throw new LinesError('Seite zu groß');
  const head = buf.toString('latin1', 0, Math.min(buf.length, 43));
  const m = HEAD_RE.exec(head);
  if (!m) throw new LinesError('Keine reMarkable-Seite');
  if (m[1] !== '6') throw new LinesError(`Format Version ${m[1]} wird nicht gelesen (nur Version 6, Firmware ab 3.0)`);
  const t0 = now();
  const items = new Map();       // Element-ID → Strich oder null (gelöscht)
  let paper = null, pos = 43, blocks = 0, skipped = 0, points = 0;
  while (pos + 8 <= buf.length) {
    if (++blocks > L.MAX_BLOCKS) throw new LinesError('Zu viele Blöcke');
    if ((blocks & 255) === 0 && now() - t0 > L.TIME_MS) throw new LinesError('Zeitlimit beim Lesen');
    const len = buf.readUInt32LE(pos);
    const cur = buf[pos + 6], type = buf[pos + 7];
    const s = pos + 8, e = s + len;
    if (e > buf.length) { skipped++; break; }   // abgeschnittener letzter Block
    pos = e;
    try {
      if (type === 0x05 || type === 0x08) {
        const r = new R(buf, s, e);
        r.tag(1, 0xf); r.id();                 // Eltern (Ebene)
        r.tag(2, 0xf); const id = r.id();
        r.tag(3, 0xf); r.id();
        r.tag(4, 0xf); r.id();
        r.tag(5, 0x4); const del = r.u32();
        if (type === 0x08 || del > 0 || !r.has(6, 0xc)) { items.set(id, null); continue; }
        if (items.get(id) === null) continue;   // schon gelöscht
        const v = r.sub(6);
        if (v.u8() !== 3) throw new Bad('Art');
        v.tag(1, 0x4); const tool = v.u32();
        v.tag(2, 0x4); const color = v.u32();
        v.tag(3, 0x8); const thick = v.f64();
        v.tag(4, 0x4); v.f32();
        const pts = v.sub(5);
        const size = cur >= 2 ? 14 : 24;
        const total = pts.e - pts.p;
        if (total % size !== 0) throw new Bad('Punkte');
        let n = total / size;
        if (n > L.MAX_POINTS_LINE) throw new LinesError('Zu viele Punkte in einem Strich');
        if (points + n > L.MAX_POINTS) throw new LinesError('Zu viele Punkte auf der Seite');
        const xy = new Float32Array(n * 2), w = new Float32Array(n);
        let k = 0;
        for (let i = 0; i < n; i++) {
          const x = pts.f32(), y = pts.f32();
          let wd;
          if (size === 14) { pts.u16(); wd = pts.u16(); pts.u8(); pts.u8(); } else { pts.f32(); pts.f32(); wd = Math.round(pts.f32() * 4); pts.f32(); }
          if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e5 || Math.abs(y) > 1e6) continue;
          xy[2 * k] = x; xy[2 * k + 1] = y; w[k] = wd; k++;
        }
        n = k;
        points += n;
        let rgba = null;
        // Zeitstempel, Verschiebe-ID und RGBA sind optional; Unbekanntes am Ende wird ignoriert
        while (v.p < v.e) {
          const t = v.peekTag();
          if (!t) break;
          if (t.idx === 8 && t.type === 0x4) { v.varuint(); rgba = v.u32(); } else v.skipAny();
        }
        if (items.size >= L.MAX_LINES && !items.has(id)) throw new LinesError('Zu viele Striche auf der Seite');
        items.set(id, { id, tool, color, rgba, thick: Number.isFinite(thick) ? thick : 1, n, xy: n * 2 === xy.length ? xy : xy.slice(0, n * 2), w: n === w.length ? w : w.slice(0, n) });
      } else if (type === 0x0d) {
        const r = new R(buf, s, e);
        while (r.p < r.e) {
          const t = r.peekTag();
          if (!t) break;
          if (t.idx === 5 && t.type === 0xc) {
            const sb = r.sub(5);
            if (sb.e - sb.p >= 8) { const a = sb.u32(), b = sb.u32(); if (a > 0 && b > 0 && a < 20000 && b < 20000) paper = [a, b]; }
          } else r.skipAny();
        }
      }
      // alle anderen Blöcke (Autoren, Migration, Ebenen, Text, Hervorhebungen …): übersprungen
    } catch (err) {
      if (err instanceof LinesError) throw err;
      skipped++;
    }
  }
  const lines = [...items.values()].filter(Boolean);
  return { version: 6, paper, lines, skipped, blocks };
}

// ================================================================ Schreiben (Testdateien, Ersatz-Cloud)
class W {
  constructor() { this.parts = []; }
  raw(b) { this.parts.push(b); return this; }
  u8(v) { return this.raw(Buffer.from([v & 0xff])); }
  u16(v) { const b = Buffer.alloc(2); b.writeUInt16LE(v); return this.raw(b); }
  u32(v) { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return this.raw(b); }
  f32(v) { const b = Buffer.alloc(4); b.writeFloatLE(v); return this.raw(b); }
  f64(v) { const b = Buffer.alloc(8); b.writeDoubleLE(v); return this.raw(b); }
  varuint(v) { const a = []; do { let x = v & 0x7f; v = Math.floor(v / 128); if (v) x |= 0x80; a.push(x); } while (v); return this.raw(Buffer.from(a)); }
  tag(idx, type) { return this.varuint(idx * 16 + type); }
  id(idx, [a, b]) { return this.tag(idx, 0xf).u8(a).varuint(b); }
  int(idx, v) { return this.tag(idx, 0x4).u32(v); }
  sub(idx, fn) { const w = new W(); fn(w); const b = w.buf(); return this.tag(idx, 0xc).u32(b.length).raw(b); }
  buf() { return Buffer.concat(this.parts); }
}
const block = (type, minV, curV, fn) => { const w = new W(); fn(w); const b = w.buf(); const h = Buffer.alloc(8); h.writeUInt32LE(b.length, 0); h[5] = minV; h[6] = curV; h[7] = type; return Buffer.concat([h, b]); };

/**
 * Seite im Format v6 schreiben (wie das Gerät: Autoren, SceneInfo mit Papiergröße, Ebene, Striche). Für Tests und die
 * Ersatz-Cloud. lines: [{tool, color, thick, points: [[x, y, breite?, druck?], …], deleted?}], extra: zusätzliche Blöcke.
 * @param {{paper?: [number, number]|null, lines: any[], pointVersion?: 1|2, extra?: Buffer[], tombstones?: number[]}} o
 */
export function writeLines({ paper = [1404, 1872], lines = [], pointVersion = 2, extra = [], tombstones = [] }) {
  const out = [Buffer.from(HEADER_V6, 'latin1')];
  // Autoren (0x09) – wird vom Leser übersprungen
  out.push(block(0x09, 1, 1, (w) => w.varuint(1).sub(0, (s) => { s.varuint(16).raw(Buffer.alloc(16, 7)).u16(1); })));
  // SceneInfo (0x0D): aktuelle Ebene, Hintergrund sichtbar, Dokument sichtbar, Papiergröße
  out.push(block(0x0d, 0, 1, (w) => {
    w.sub(1, (s) => s.id(1, [0, 1]).id(2, [0, 11]));
    w.sub(2, (s) => s.id(1, [0, 1]).tag(2, 0x1).u8(1));
    w.sub(3, (s) => s.id(1, [0, 1]).tag(2, 0x1).u8(1));
    if (paper) w.sub(5, (s) => s.u32(paper[0]).u32(paper[1]));
  }));
  // Ebene (Baumknoten 0x02 und Gruppe 0x04) – übersprungen
  out.push(block(0x02, 1, 1, (w) => w.id(1, [0, 11]).sub(2, (s) => s.id(1, [0, 0]).tag(2, 0xc).u32(5).varuint(7).raw(Buffer.from('Ebene 1').subarray(0, 4)).u8(1))));
  out.push(block(0x04, 1, 1, (w) => w.id(1, [0, 1]).id(2, [0, 13]).id(3, [0, 0]).id(4, [0, 0]).int(5, 0).sub(6, (s) => s.u8(2).id(2, [0, 11]))));
  lines.forEach((ln, i) => {
    const cur = pointVersion === 2 ? 2 : 1;
    out.push(block(0x05, cur, cur, (w) => {
      w.id(1, [0, 11]).id(2, [1, 100 + i]).id(3, [0, i ? 99 + i : 0]).id(4, [0, 0]).int(5, ln.deleted ? 1 : 0);
      if (ln.deleted) return;
      w.sub(6, (s) => {
        s.u8(3).int(1, ln.tool ?? PEN.FINELINER_2).int(2, ln.color ?? 0).tag(3, 0x8).f64(ln.thick ?? 2).tag(4, 0x4).f32(0);
        s.sub(5, (pw) => {
          for (const [x, y, wd = 16, pr = 90] of ln.points) {
            pw.f32(x).f32(y);
            if (cur === 2) pw.u16(10).u16(wd).u8(0).u8(pr);
            else pw.f32(2.5).f32(0).f32(wd / 4).f32(pr / 255);
          }
        });
        s.id(6, [0, 1]);
        if (ln.rgba !== undefined) s.int(8, ln.rgba);
      });
    }));
  });
  for (const i of tombstones) out.push(block(0x08, 1, 1, (w) => w.id(1, [0, 11]).id(2, [1, 100 + i]).id(3, [0, 0]).id(4, [0, 0]).int(5, 0)));
  out.push(...extra);
  return Buffer.concat(out);
}

/** unbekannter Block (zum Testen des Überspringens) */
export const unknownBlock = (type = 0x31, len = 12) => block(type, 1, 1, (w) => w.raw(Buffer.alloc(len, 0xab)));
