// Laufweiten der mitgelieferten Schriften (eink/fonts, Inter unter OFL) für Umbruch und Kürzen von Texten auf dem
// E-Ink-Bild. Liest nur die Tabellen, die dafür nötig sind (cmap Format 4/12, hhea, hmtx, head) – keine Kerning-
// Auswertung, das Ergebnis ist darum minimal zu breit gerechnet (sicher für das Kürzen).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { effSize, effWeight } from './textstyle.js';

export const FONT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fonts');
/** Schriftschnitte: Familie + Gewicht → Datei */
export const FONTS = [
  { family: 'Inter', weight: 400, file: 'Inter-Regular.otf' },
  { family: 'Inter', weight: 600, file: 'Inter-SemiBold.otf' },
  { family: 'Inter', weight: 700, file: 'Inter-Bold.otf' },
  { family: 'Inter Display', weight: 700, file: 'InterDisplay-Bold.otf' },
];
export const fontFiles = () => FONTS.map((f) => path.join(FONT_DIR, f.file));

function parse(buf) {
  const tables = {};
  const n = buf.readUInt16BE(4);
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16;
    tables[buf.toString('latin1', o, o + 4)] = { off: buf.readUInt32BE(o + 8), len: buf.readUInt32BE(o + 12) };
  }
  const upm = buf.readUInt16BE(tables.head.off + 18);
  const nHm = buf.readUInt16BE(tables.hhea.off + 34);
  const hm = tables.hmtx.off;
  const adv = (gid) => buf.readUInt16BE(hm + 4 * Math.min(gid, nHm - 1));
  // cmap: Unicode-Untertabelle (3,10 bevorzugt, sonst 3,1 bzw. 0,x)
  const cm = tables.cmap.off;
  const subs = [];
  for (let i = 0; i < buf.readUInt16BE(cm + 2); i++) {
    const o = cm + 4 + i * 8;
    subs.push({ pid: buf.readUInt16BE(o), eid: buf.readUInt16BE(o + 2), off: cm + buf.readUInt32BE(o + 4) });
  }
  const pick = subs.find((s) => s.pid === 3 && s.eid === 10) ?? subs.find((s) => s.pid === 3 && s.eid === 1) ?? subs.find((s) => s.pid === 0);
  const map = new Map();
  const f = buf.readUInt16BE(pick.off);
  if (f === 4) {
    const segX2 = buf.readUInt16BE(pick.off + 6);
    const ends = pick.off + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
    for (let s = 0; s < segX2 / 2; s++) {
      const end = buf.readUInt16BE(ends + 2 * s), start = buf.readUInt16BE(starts + 2 * s);
      const delta = buf.readInt16BE(deltas + 2 * s), ro = buf.readUInt16BE(ranges + 2 * s);
      for (let c = start; c <= end && c !== 0xffff; c++) {
        let g;
        if (ro === 0) g = (c + delta) & 0xffff;
        else {
          const at = ranges + 2 * s + ro + 2 * (c - start);
          g = buf.readUInt16BE(at);
          if (g) g = (g + delta) & 0xffff;
        }
        if (g) map.set(c, g);
      }
    }
  } else if (f === 12) {
    const groups = buf.readUInt32BE(pick.off + 12);
    for (let i = 0; i < groups; i++) {
      const o = pick.off + 16 + i * 12;
      const a = buf.readUInt32BE(o), b = buf.readUInt32BE(o + 4), g0 = buf.readUInt32BE(o + 8);
      for (let c = a; c <= b; c++) map.set(c, g0 + c - a);
    }
  }
  return { upm, adv, map };
}

const cache = new Map();
function face(family, weight) {
  const def = FONTS.find((x) => x.family === family && x.weight === weight) ?? FONTS.find((x) => x.family === family) ?? FONTS[0];
  let m = cache.get(def.file);
  if (!m) { m = parse(fs.readFileSync(path.join(FONT_DIR, def.file))); m.widths = new Map(); cache.set(def.file, m); }
  return m;
}

/** Breite eines Texts in Pixeln – so, wie T() ihn zeichnet (Mindestgröße und halbfette kleine Schrift, textstyle.js) */
export function textWidth(str, size0, { family = 'Inter', weight: w0 = 400, spacing = 0 } = {}) {
  const size = effSize(size0), weight = family === 'Inter' ? effWeight(size0, w0) : w0;
  const f = face(family, weight);
  let w = 0, n = 0;
  for (const ch of String(str)) {
    const c = ch.codePointAt(0);
    let a = f.widths.get(c);
    if (a === undefined) { a = f.adv(f.map.get(c) ?? 0); f.widths.set(c, a); }
    w += a; n++;
  }
  return (w / f.upm) * size + spacing * Math.max(0, n - 1);
}

/** Text auf eine Breite kürzen (mit „…“) */
export function fit(str, size, max, opt = {}) {
  const s = String(str ?? '');
  if (textWidth(s, size, opt) <= max) return s;
  const chars = [...s];
  let lo = 0, hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (textWidth(`${chars.slice(0, mid).join('').trimEnd()}…`, size, opt) <= max) lo = mid; else hi = mid - 1;
  }
  return `${chars.slice(0, lo).join('').trimEnd()}…`;
}

/** Text in Zeilen umbrechen (höchstens `lines`, letzte Zeile ggf. gekürzt) */
export function wrap(str, size, max, lines = 2, opt = {}) {
  const words = [];
  // „1,9 %“ und „12 Mio. €“ bleiben zusammen
  for (const w of String(str ?? '').split(/\s+/).filter(Boolean)) {
    if (/^(%|€|Mio\.|Mrd\.|Tsd\.)/.test(w) && /(\d|Mio\.|Mrd\.|Tsd\.)$/.test(words.at(-1) ?? '')) words.push(`${words.pop()} ${w}`); else words.push(w);
  }
  const out = [];
  let cur = '';
  for (let i = 0; i < words.length; i++) {
    const t = cur ? `${cur} ${words[i]}` : words[i];
    if (textWidth(t, size, opt) <= max || !cur) { cur = t; continue; }
    out.push(cur);
    cur = words[i];
    if (out.length === lines - 1) { cur = words.slice(i).join(' '); break; }
  }
  if (cur) out.push(cur);
  return out.slice(0, lines).map((l, i) => (i === lines - 1 || textWidth(l, size, opt) > max ? fit(l, size, max, opt) : l));
}

// Zeichen, die die mitgelieferten (verkleinerten) Schriften nicht kennen, würden auf dem Bild als Lücke erscheinen
// (z. B. „Aydın“ → „Ayd n“). foldGlyphs ersetzt sie durch die nächste lesbare Form: erst feste Ersatzzeichen, dann
// das Grundzeichen ohne Akzent (NFD), sonst „?“. Zeichen, die ein Schnitt kennt, bleiben unverändert.
const FOLD = { 'ı': 'i', 'İ': 'I', 'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'ħ': 'h', 'Ħ': 'H', 'ø': 'o', 'Ø': 'O', 'œ': 'oe', 'Œ': 'OE', 'æ': 'ae', 'Æ': 'AE', 'þ': 'th', 'Þ': 'Th', 'ð': 'd', 'Ð': 'D', 'ŋ': 'ng' };
const known = (c) => FONTS.some((x) => face(x.family, x.weight).map.has(c));
const foldCache = new Map();
function foldChar(ch) {
  let r = foldCache.get(ch);
  if (r !== undefined) return r;
  const c = ch.codePointAt(0);
  if (c < 0x80 || known(c) || /\s/u.test(ch)) r = ch;
  else {
    const base = FOLD[ch] ?? ch.normalize('NFD').replace(/\p{M}+/gu, '');
    r = base && [...base].every((b) => known(b.codePointAt(0))) ? base : '?';
  }
  foldCache.set(ch, r);
  return r;
}
/** Text (auch ganzes SVG) auf Zeichen der mitgelieferten Schriften abbilden */
export function foldGlyphs(str) {
  const s = String(str ?? '');
  // schneller Weg: nur ASCII
  if (!/[^\x00-\x7f]/.test(s)) return s;
  return s.replace(/[^\x00-\x7f]/gu, foldChar);
}
