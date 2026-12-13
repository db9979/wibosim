// Szenenbilder für den Infomonitor: Farbbild (RGBA aus resvg) → Grauwerte → Tonkurve → Kantenschärfung → 4 Graustufen
// bzw. Schwarzweiß mit Fehlerverteilung. Reine Rechenfunktionen ohne resvg und ohne Spielzustand (Tests, scenejob.js).
//
// Ablauf (luma → tone → dither4 bzw. dither1), abgestimmt an Vorschaubildern aller Kulissen und Tageszeiten:
//   1. Helligkeit je Pixel (Rec. 601, wie das Auge Farben gewichtet), Transparenz auf Weiß; dazu zwei Gegenfarben.
//   2. Tonkurve: Schwarz- und Weißpunkt aus dem Histogramm (1 % / 99 %, höchstens bis 96 bzw. ab 150 gestreckt), dann
//      Belichtung: Gamma so, dass der Median bei 56 % liegt (Schwarzweiß 64 %) – Dämmerung und Nacht werden heller, Nebel
//      kräftiger; E-Ink wirkt dunkler als ein Bildschirm. Danach eine S-Kurve für Kontrast in den Mitten.
//   3. Klarheit (großräumiger Kontrast über etwa 3 % der Bildbreite), Farbkanten (gleich helle, aber verschiedenfarbige
//      Flächen bekommen eine helle und eine dunkle Kante) und Unscharf maskieren (Radius etwa 1 Pixel): Umrisse von Figuren,
//      Fenstern und Schildern bleiben erkennbar, bevor das Raster sie auflösen könnte.
//   4. Flächen einrasten (nur 4 Stufen): ruhige Flächen rücken ein Stück zur nächsten Graustufe – weniger Rasterrauschen.
//   5. Fehlerverteilung: 4 Stufen mit Floyd–Steinberg (Schlangenlinie, Fehler gedämpft und begrenzt), Schwarzweiß mit Atkinson
//      (verteilt nur 6/8 des Fehlers: ruhige Flächen, kräftige Kontraste – gut für kleine 1-Bit-Bilder). An starken Kanten
//      wird weniger Fehler weitergegeben, damit Linien scharf bleiben und kein Rauschen an ihnen entlangläuft.
// Ergebnis: Uint8Array mit Stufen 0 = Schwarz … 3 = Weiß (Schwarzweiß nur 0 und 3) – dieselbe Zählung wie render.js.

/** Voreinstellung der Tonkurve und Schärfung (Schwarzweiß: eigene Werte in ditherScene) */
export const TONE = Object.freeze({ lo: 0.01, hi: 0.99, loMax: 96, hiMin: 150, mid: 0.56, gMin: 0.45, gMax: 1.6, s: 0.25, sharp: 0.8, clarity: 0.35, chroma: 0.6, snap: 0.45 });

/** RGBA (Uint8Array, w*h*4) → Helligkeit 0…255 und zwei Gegenfarben (Rot–Grün, Gelb–Blau) als Float32Array, Transparenz auf Weiß */
export function luma(rgba, w, h) {
  const n = w * h, y = new Float32Array(n), rg = new Float32Array(n), yb = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const a = rgba[j + 3] / 255, wa = 255 * (1 - a);
    const r = rgba[j] * a + wa, g = rgba[j + 1] * a + wa, b = rgba[j + 2] * a + wa;
    y[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    rg[i] = r - g;
    yb[i] = (r + g) / 2 - b;
  }
  return { y, rg, yb };
}

/** Schwarz- und Weißpunkt aus dem Histogramm */
function levels(y, t) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < y.length; i++) hist[Math.max(0, Math.min(255, y[i] | 0))]++;
  const n = y.length;
  let acc = 0, lo = 0, hi = 255;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * t.lo) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * (1 - t.hi)) { hi = v; break; } }
  lo = Math.min(lo, t.loMax);
  hi = Math.max(hi, t.hiMin);
  return [lo, Math.max(lo + 32, hi)];
}

/** 3×3-Weichzeichner (Binomial 1-2-1), Ränder wiederholt */
function blur3(src, w, h) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    const r = y * w;
    for (let x = 0; x < w; x++) {
      const a = src[r + (x > 0 ? x - 1 : 0)], b = src[r + x], c = src[r + (x < w - 1 ? x + 1 : x)];
      tmp[r + x] = (a + 2 * b + c) * 0.25;
    }
  }
  for (let y = 0; y < h; y++) {
    const u = (y > 0 ? y - 1 : 0) * w, m = y * w, d = (y < h - 1 ? y + 1 : y) * w;
    for (let x = 0; x < w; x++) out[m + x] = (tmp[u + x] + 2 * tmp[m + x] + tmp[d + x]) * 0.25;
  }
  return out;
}

/** Kastenweichzeichner mit Radius r (waagerecht, dann senkrecht; gleitende Summe) – für die großräumige Klarheit */
function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length), k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let s = 0;
    for (let x = -r; x <= r; x++) s += src[o + Math.max(0, Math.min(w - 1, x))];
    for (let x = 0; x < w; x++) {
      tmp[o + x] = s * k;
      s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[Math.max(0, Math.min(h - 1, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s * k;
      s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/**
 * Tonkurve und Schärfung: Helligkeit und Gegenfarben (luma) → aufbereitete Helligkeit 0…255 und Kantenstärke 0…1 je Pixel.
 *  - Klarheit: großräumiger Kontrast (Abstand zum Mittel über etwa 6 % der Bildbreite) – Nebel, Dämmerung, Gegenlicht.
 *  - Farbkanten: Wo zwei Farben gleich hell sind (gelber Mähdrescher auf grünem Feld), zeichnet der Farbunterschied eine
 *    helle und eine dunkle Kante – sonst verschmölzen sie im Grau.
 *  - Unscharf maskieren (Radius etwa 1 Pixel) für Umrisse.
 *  - Flächen einrasten: In ruhigen Flächen rückt der Wert ein Stück zur nächsten Graustufe – weniger Rasterrauschen,
 *    Verläufe (Himmel) bleiben gerastert.
 * o: Abweichungen von TONE
 */
export function tone(c, w, h, o = {}) {
  const t = { ...TONE, ...o };
  const { y } = c;
  const [lo, hi] = levels(y, t);
  const k = 255 / (hi - lo);
  // Belichtung: Gamma so, dass der Median des gestreckten Bildes bei mid liegt (Dämmerung heller, Nebel kräftiger)
  const hist = new Uint32Array(256);
  for (let i = 0; i < y.length; i++) hist[Math.max(0, Math.min(255, Math.round((y[i] - lo) * k)))]++;
  let acc = 0, med = 128;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= y.length / 2) { med = v; break; } }
  const mn = Math.max(0.02, Math.min(0.98, med / 255));
  const gamma = t.gamma ?? Math.max(t.gMin, Math.min(t.gMax, Math.log(t.mid) / Math.log(mn)));
  const lut = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    let v = i / 1023;
    v = v ** gamma;
    v = v + t.s * v * (1 - v) * (2 * v - 1) * 2;   // S-Kurve: Mitten auseinander, Enden fest
    lut[i] = Math.max(0, Math.min(255, v * 255));
  }
  const n = y.length, base = new Float32Array(n);
  for (let i = 0; i < n; i++) base[i] = lut[Math.max(0, Math.min(1023, Math.round((y[i] - lo) * k * (1023 / 255))))];
  // Klarheit
  if (t.clarity) {
    const big = boxBlur(base, w, h, Math.max(3, Math.round(w * 0.03)));
    for (let i = 0; i < n; i++) base[i] = Math.max(0, Math.min(255, base[i] + t.clarity * (base[i] - big[i])));
  }
  const b1 = blur3(base, w, h), b2 = blur3(b1, w, h);
  let crg = null, cyb = null;
  if (t.chroma) {
    const r1 = blur3(blur3(c.rg, w, h), w, h), y1 = blur3(blur3(c.yb, w, h), w, h);
    crg = r1; cyb = y1;
  }
  const out = new Float32Array(n), edge = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const d = base[i] - b2[i];
    let v = base[i] + t.sharp * d;
    let e = Math.abs(d);
    if (crg) {
      // Farbkante: warm (Gelb, Rot) heller, kalt (Blau, Grün) dunkler – nur das Detail, nicht die Fläche
      const dc = 0.35 * (c.rg[i] - crg[i]) + 0.5 * (c.yb[i] - cyb[i]);
      v += t.chroma * dc;
      e = Math.max(e, Math.abs(dc) * 0.7);
    }
    // Kantenstärke: 0 in Flächen, 1 ab 40 Helligkeitsstufen Sprung
    edge[i] = Math.min(1, e / 40);
    if (t.snap) {
      const L = Math.round(v / 85) * 85;
      v += (L - v) * t.snap * (1 - edge[i]) * (1 - Math.min(1, Math.abs(b1[i] - b2[i]) / 6));
    }
    out[i] = Math.max(0, Math.min(255, v));
  }
  return { y: out, edge };
}

/**
 * 4 Graustufen (0…3) mit Floyd–Steinberg in Schlangenlinie. Fehler gedämpft (damp) und begrenzt (eine halbe Stufe mehr als
 * nötig), an Kanten weniger weitergegeben (keepEdge) – Flächen rauschen weniger, Umrisse bleiben scharf.
 */
export function dither4(src, edge, w, h, { damp = 0.88, keepEdge = 0.6 } = {}) {
  const STEP = 255 / 3, LIM = STEP * 0.75;
  const buf = Float32Array.from(src);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const ltr = (y & 1) === 0;
    for (let n = 0; n < w; n++) {
      const x = ltr ? n : w - 1 - n, i = y * w + x;
      const v = buf[i];
      const q = Math.max(0, Math.min(3, Math.round(v / STEP)));
      out[i] = q;
      let e = v - q * STEP;
      e = Math.max(-LIM, Math.min(LIM, e)) * damp * (1 - keepEdge * edge[i]);
      if (!e) continue;
      const dx = ltr ? 1 : -1, xn = x + dx, xp = x - dx;
      if (xn >= 0 && xn < w) buf[i + dx] += e * 0.4375;
      if (y + 1 < h) {
        const r = i + w;
        if (xp >= 0 && xp < w) buf[r - dx] += e * 0.1875;
        buf[r] += e * 0.3125;
        if (xn >= 0 && xn < w) buf[r + dx] += e * 0.0625;
      }
    }
  }
  return out;
}

/** Schwarzweiß (Stufen 0 und 3) mit Atkinson: je 1/8 des Fehlers an sechs Nachbarn, an Kanten weniger */
export function dither1(src, edge, w, h, { keepEdge = 0.5, mid = 128 } = {}) {
  const buf = Float32Array.from(src);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const v = buf[i];
      const on = v >= mid;
      out[i] = on ? 3 : 0;
      const e = ((v - (on ? 255 : 0)) / 8) * (1 - keepEdge * edge[i]);
      if (!e) continue;
      if (x + 1 < w) buf[i + 1] += e;
      if (x + 2 < w) buf[i + 2] += e;
      if (y + 1 < h) {
        const r = i + w;
        if (x > 0) buf[r - 1] += e;
        buf[r] += e;
        if (x + 1 < w) buf[r + 1] += e;
      }
      if (y + 2 < h) buf[i + 2 * w] += e;
    }
  }
  return out;
}

/** Modus 'gray' (4 Stufen) oder 'bw' (Schwarzweiß): RGBA → Stufen 0…3. o: { tone: {…}, dither: {…} } für Versuche */
export function ditherScene(rgba, w, h, mode = 'gray', o = {}) {
  const c = luma(rgba, w, h);
  if (mode === 'bw') {
    // Schwarzweiß: heller und kontrastreicher, ohne Einrasten (zwei Stufen), Figuren bleiben schwarz auf hellem Grund
    const t = tone(c, w, h, { mid: 0.64, s: 0.4, sharp: 1.2, snap: 0, ...o.tone });
    return o.fs ? dither4bw(t.y, t.edge, w, h, o.dither) : dither1(t.y, t.edge, w, h, o.dither);
  }
  const t = tone(c, w, h, o.tone);
  return dither4(t.y, t.edge, w, h, o.dither);
}

/** Schwarzweiß mit Floyd–Steinberg (Vergleich zu Atkinson; ditherScene(…, 'bw', { fs: true })) */
export function dither4bw(src, edge, w, h, { damp = 0.9, keepEdge = 0.5 } = {}) {
  const buf = Float32Array.from(src), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const ltr = (y & 1) === 0;
    for (let n = 0; n < w; n++) {
      const x = ltr ? n : w - 1 - n, i = y * w + x;
      const v = buf[i], on = v >= 128;
      out[i] = on ? 3 : 0;
      const e = (v - (on ? 255 : 0)) * damp * (1 - keepEdge * edge[i]);
      const dx = ltr ? 1 : -1, xn = x + dx, xp = x - dx;
      if (xn >= 0 && xn < w) buf[i + dx] += e * 0.4375;
      if (y + 1 < h) {
        const r = i + w;
        if (xp >= 0 && xp < w) buf[r - dx] += e * 0.1875;
        buf[r] += e * 0.3125;
        if (xn >= 0 && xn < w) buf[r + dx] += e * 0.0625;
      }
    }
  }
  return out;
}

/** Stufen 0…3 (je Pixel ein Byte) → 2 Bit gepackt, MSB zuerst, Zeilen auf ganze Bytes aufgefüllt */
export function pack(levels, w, h) {
  const row = Math.ceil(w / 4), out = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) out[y * row + (x >> 2)] |= levels[y * w + x] << (6 - 2 * (x & 3));
  }
  return out;
}
/** Umkehrung von pack */
export function unpack(buf, w, h) {
  const row = Math.ceil(w / 4), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = (buf[y * row + (x >> 2)] >> (6 - 2 * (x & 3))) & 3;
  return out;
}
