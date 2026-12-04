// Kleiner QR-Code-Encoder ohne Fremdbibliothek: Byte-Modus (UTF-8), Fehlerkorrektur M, Versionen 1–6
// (bis 106 Byte – reicht für Einladungslinks). Ausgabe als Matrix, SVG oder auf ein Canvas.
// Läuft im Browser und in Node (Tests vergleichen mit Referenzmatrizen).

// Fehlerkorrektur M: [EC-Codewörter je Block, Anzahl Blöcke, Datencodewörter je Block]
const BLOCKS_M = { 1: [10, 1, 16], 2: [16, 1, 28], 3: [26, 1, 44], 4: [18, 2, 32], 5: [24, 2, 43], 6: [16, 4, 27] };
export const MAX_VERSION = 6;
const ECL_M = 0;   // Formatbits für M: 00

// ---------------------------------------------------------------- Reed-Solomon über GF(256), Polynom 0x11D
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

/** Generatorpolynom (x − α⁰)(x − α¹)…; Koeffizienten ohne führende 1, höchster Grad zuerst */
function generator(n) {
  let g = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array(g.length + 1).fill(0);
    for (let j = 0; j < g.length; j++) { next[j] ^= g[j]; next[j + 1] ^= mul(g[j], EXP[i]); }
    g = next;
  }
  return g.slice(1);
}

/** Fehlerkorrektur-Codewörter (Rest der Polynomdivision) */
export function rsEncode(data, n) {
  const gen = generator(n);
  const rem = new Array(n).fill(0);
  for (const b of data) {
    const f = b ^ rem.shift();
    rem.push(0);
    for (let i = 0; i < n; i++) rem[i] ^= mul(gen[i], f);
  }
  return rem;
}

// ---------------------------------------------------------------- Daten → Codewörter
const utf8 = (s) => (typeof s === 'string' ? [...new TextEncoder().encode(s)] : [...s]);

/** Kleinste passende Version (1–6) für n Byte */
export function versionFor(n) {
  for (let v = 1; v <= MAX_VERSION; v++) {
    const [, nb, dc] = BLOCKS_M[v];
    if (4 + 8 + n * 8 <= nb * dc * 8) return v;
  }
  return 0;
}

/** Datencodewörter im Byte-Modus inkl. Terminator und Füllbytes */
export function dataCodewords(bytes, version) {
  const [, nb, dc] = BLOCKS_M[version];
  const cap = nb * dc * 8;
  const bits = [];
  const put = (v, len) => { for (let i = len - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  put(0b0100, 4);
  put(bytes.length, 8);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, cap - bits.length));
  while (bits.length % 8) bits.push(0);
  const out = [];
  for (let i = 0; i < bits.length; i += 8) out.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0xec; out.length < nb * dc; pad ^= 0xec ^ 0x11) out.push(pad);
  return out;
}

/** Blöcke bilden, Fehlerkorrektur anhängen, verschachteln */
export function finalCodewords(data, version) {
  const [ec, nb, dc] = BLOCKS_M[version];
  const blocks = [];
  for (let i = 0; i < nb; i++) { const d = data.slice(i * dc, (i + 1) * dc); blocks.push({ d, e: rsEncode(d, ec) }); }
  const out = [];
  for (let i = 0; i < dc; i++) for (const b of blocks) out.push(b.d[i]);
  for (let i = 0; i < ec; i++) for (const b of blocks) out.push(b.e[i]);
  return out;
}

// ---------------------------------------------------------------- Matrix
const MASKS = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** 15 Formatbits (Fehlerkorrektur M + Maske) mit BCH-Code und XOR-Maske */
export function formatBits(mask) {
  const d = (ECL_M << 3) | mask;
  let rem = d;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((d << 10) | rem) ^ 0x5412;
}

function base(version) {
  const size = version * 4 + 17;
  const m = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (r, c, v) => { m[r][c] = v; fn[r][c] = true; };
  // Suchmuster mit Trennlinie
  for (const [r0, c0] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
      const r = r0 + dr, c = c0 + dc;
      if (r < 0 || c < 0 || r >= size || c >= size) continue;
      const ring = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
      set(r, c, ring !== 2 && ring !== 4);
    }
  }
  // Taktlinien
  for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  // Ausrichtungsmuster (ab Version 2 genau eines unten rechts)
  if (version >= 2) {
    const p = size - 7;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(p + dr, p + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
  }
  // Formatbereiche reservieren, dunkles Modul
  for (let i = 0; i < 9; i++) { fn[8][i] = true; fn[i][8] = true; }
  for (let i = 0; i < 8; i++) { fn[8][size - 1 - i] = true; fn[size - 1 - i][8] = true; }
  set(size - 8, 8, true);
  return { size, m, fn };
}

function placeFormat(m, size, mask) {
  const bits = formatBits(mask);
  const b = (i) => ((bits >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) m[i][8] = b(i);
  m[7][8] = b(6); m[8][8] = b(7); m[8][7] = b(8);
  for (let i = 9; i < 15; i++) m[8][14 - i] = b(i);
  for (let i = 0; i < 8; i++) m[8][size - 1 - i] = b(i);
  for (let i = 8; i < 15; i++) m[size - 15 + i][8] = b(i);
  m[size - 8][8] = true;
}

function placeData(m, fn, size, cw) {
  let i = 0;
  const total = cw.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const up = ((right + 1) & 2) === 0;
    for (let v = 0; v < size; v++) {
      const r = up ? size - 1 - v : v;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (fn[r][c]) continue;
        m[r][c] = i < total ? ((cw[i >>> 3] >>> (7 - (i & 7))) & 1) === 1 : false;
        i++;
      }
    }
  }
}

/** Strafpunkte nach ISO/IEC 18004 (Läufe, 2×2-Blöcke, Suchmuster-ähnliche Folgen, Hell/Dunkel-Balance) */
export function penalty(m) {
  const n = m.length;
  let p = 0;
  const line = (get) => {
    let run = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && get(i) === get(i - 1)) run++;
      else { if (run >= 5) p += 3 + run - 5; run = 1; }
    }
    // 1:1:3:1:1 mit 4 hellen Modulen davor oder danach
    for (let i = 0; i + 7 <= n; i++) {
      if (!(get(i) && !get(i + 1) && get(i + 2) && get(i + 3) && get(i + 4) && !get(i + 5) && get(i + 6))) continue;
      const lightBefore = [1, 2, 3, 4].every((k) => i - k < 0 || !get(i - k));
      const lightAfter = [7, 8, 9, 10].every((k) => i + k >= n || !get(i + k));
      if (lightBefore || lightAfter) p += 40;
    }
  };
  for (let r = 0; r < n; r++) line((i) => m[r][i]);
  for (let c = 0; c < n; c++) line((i) => m[i][c]);
  let dark = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (m[r][c]) dark++;
    if (r < n - 1 && c < n - 1 && m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) p += 3;
  }
  p += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
  return p;
}

/**
 * QR-Code als Matrix (true = dunkel).
 * @param {string|Uint8Array} text @param {{version?: number, mask?: number}} [opt] version/mask erzwingen (Tests)
 * @returns {{version: number, mask: number, size: number, modules: boolean[][]}}
 */
export function qrMatrix(text, opt = {}) {
  const bytes = utf8(text);
  const version = opt.version || versionFor(bytes.length);
  if (!version || version > MAX_VERSION || versionFor(bytes.length) > version) throw new Error('Text zu lang für einen kleinen QR-Code');
  const cw = finalCodewords(dataCodewords(bytes, version), version);
  const { size, m, fn } = base(version);
  placeData(m, fn, size, cw);
  const build = (mask) => {
    const out = m.map((row, r) => row.map((v, c) => (fn[r][c] ? v : v !== MASKS[mask](r, c))));
    placeFormat(out, size, mask);
    return out;
  };
  let mask = Number.isInteger(opt.mask) && opt.mask >= 0 && opt.mask < 8 ? opt.mask : -1;
  let modules;
  if (mask >= 0) modules = build(mask);
  else {
    let best = Infinity;
    for (let k = 0; k < 8; k++) { const cand = build(k); const s = penalty(cand); if (s < best) { best = s; mask = k; modules = cand; } }
  }
  return { version, mask, size, modules };
}

/** SVG (ein Pfad, Ruhezone 4 Module) – für den DOM oder zum Herunterladen */
export function qrSvg(text, { margin = 4, dark = '#000', light = '#fff', label = 'QR-Code' } = {}) {
  const { size, modules } = qrMatrix(text);
  const dim = size + margin * 2;
  let d = '';
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (modules[r][c]) d += `M${c + margin} ${r + margin}h1v1h-1z`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges" role="img" aria-label="${esc(label)}"><rect width="${dim}" height="${dim}" fill="${esc(light)}"/><path d="${d}" fill="${esc(dark)}"/></svg>`;
}

/** Auf ein Canvas zeichnen (ganzzahlige Modulgröße, scharf auf Retina) */
export function drawQr(canvas, text, { px = 240, margin = 4, dark = '#000', light = '#fff' } = {}) {
  const { size, modules } = qrMatrix(text);
  const dim = size + margin * 2;
  const ratio = (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1) || 1;
  const scale = Math.max(1, Math.floor((px * ratio) / dim));
  canvas.width = canvas.height = dim * scale;
  canvas.style.width = canvas.style.height = `${(dim * scale) / ratio}px`;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = dark;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (modules[r][c]) ctx.fillRect((c + margin) * scale, (r + margin) * scale, scale, scale);
}
