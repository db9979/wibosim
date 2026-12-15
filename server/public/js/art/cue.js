// Bildzeichen, die Bild und Meldung verbinden: Logo und Kürzel der Firma (auf der Fassade oder auf einem Schild),
// Kursabzeichen mit Pfeil und Kurve, Transparent mit Losung, Porträt auf einer Leinwand, Produkte je Branche.
// Alle Zeichen sind erfunden: Kürzel fiktiver Firmen, feste Losungen, keine echten Marken, Personen oder Flaggen.
import { n, rect, rrect, circ, ell, poly, path, line, pline, op, lin } from './svg.js';
import { mix, darken, lighten } from './color.js';
import { portrait } from './people.js';
import { folds } from './parts/light.js';

export const FONT = 'font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif"';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const UP = '#2f9e6a', DOWN = '#d2483f', FLAT = '#5b6b82';
/** Farbe des Pfeils: schlechte Nachricht rot, gute grün, sonst nach Richtung */
export const dirCol = (c, dir) => (c.mood < -0.15 ? DOWN : c.mood > 0.15 ? UP : dir === 'up' ? UP : dir === 'down' ? DOWN : FLAT);
/** Richtung für Kurven und Balken: Bildzeichen, sonst Stimmung */
export const dirOf = (c) => c.cue?.arrow ?? (c.mood > 0.15 ? 'up' : c.mood < -0.15 ? 'down' : null);

/** Text (zentriert) */
export function label(x, y, size, text, fill, o = {}) {
  return `<text x="${n(x)}" y="${n(y)}" text-anchor="${o.anchor ?? 'middle'}" font-size="${n(size)}" font-weight="${o.weight ?? 800}" ${FONT} fill="${fill}"${o.ls ? ` letter-spacing="${o.ls}"` : ''}>${esc(text)}</text>`;
}

/** Firmenlogo (40er-Kachel) als eingebettetes SVG, Mitte (x, y), Kantenlänge size */
export function logoAt(c, x, y, size) {
  if (!c.cue?.logo) return '';
  return `<svg x="${n(x - size / 2)}" y="${n(y - size / 2)}" width="${n(size)}" height="${n(size)}" viewBox="0 0 40 40">${c.cue.logo}</svg>`;
}
/** Logo mit Kürzel darunter (auf Fassaden und Leinwänden); setzt c.logoDone */
export function brand(c, x, y, size, o = {}) {
  if (!c.cue?.logo) return '';
  c.logoDone = true;
  let s = logoAt(c, x, y, size);
  if (c.cue.ticker && o.ticker !== false) {
    const fs = Math.max(4, size * 0.42), tw = fs * 0.68 * c.cue.ticker.length + fs * 0.6;
    s += rrect(x - tw / 2, y + size * 0.56, tw, fs * 1.25, fs * 0.25, o.bg ?? mix(c.P.dk, '#000000', 0.25), op(0.82)) + label(x, y + size * 0.56 + fs * 0.98, fs, c.cue.ticker, '#ffffff', { ls: '.04em' });
  }
  return s;
}
/** Firmenschild auf zwei Pfosten mit Logo und Kürzel (wenn das Motiv selbst keine Fassade dafür hat) */
export function firmSign(c, x, yb, h) {
  const P = c.P, w = h * 1.25, top = yb - h, ph = h * 0.48;
  let s = rect(x - w * 0.36, top + ph, h * 0.06, h - ph, P.dk) + rect(x + w * 0.3, top + ph, h * 0.06, h - ph, P.dk);
  s += rrect(x - w / 2, top, w, ph, h * 0.06, mix(P.lt, '#ffffff', 0.55)) + rrect(x - w / 2, top, w, ph, h * 0.06, 'none', ` stroke="${darken(P.dk, 0.1)}" stroke-width="${n(Math.max(0.6, h * 0.02))}"`);
  s += logoAt(c, x - w * 0.28, top + ph / 2, ph * 0.78);
  if (c.cue.ticker) s += label(x + w * 0.14, top + ph * 0.66, Math.min(ph * 0.5, (w * 0.62) / (c.cue.ticker.length * 0.66)), c.cue.ticker, darken(P.dk, 0.2), { ls: '.03em' });
  c.logoDone = true;
  return s;
}

/** Kurve (Punkte) nach Richtung: steigend, fallend oder seitwärts */
export function trend(c, x, y, w, h, k = 8, dir = dirOf(c)) {
  const d = dir === 'up' ? -1 : dir === 'down' ? 1 : 0, a = [];
  let v = d < 0 ? 0.85 : d > 0 ? 0.15 : 0.5;
  for (let i = 0; i <= k; i++) {
    a.push(x + (w * i) / k, y + h * Math.max(0, Math.min(1, v)));
    v += d * (0.7 / k) + c.r.range(-0.1, 0.1);
  }
  return a;
}
/** Pfeil (Dreieck mit Schaft) in einem Kreis */
export function arrowDisc(x, y, r, dir, col) {
  const u = dir === 'down' ? -1 : 1;
  const a = dir ? poly([x, y - u * r * 0.62, x + r * 0.5, y - u * r * 0.02, x + r * 0.18, y - u * r * 0.02, x + r * 0.18, y + u * r * 0.56, x - r * 0.18, y + u * r * 0.56, x - r * 0.18, y - u * r * 0.02, x - r * 0.5, y - u * r * 0.02], '#ffffff')
    : rect(x - r * 0.55, y - r * 0.12, r * 1.1, r * 0.24, '#ffffff');
  return circ(x, y, r, col) + a;
}
/** Kursabzeichen in der oberen Ecke (gegenüber der Sonne): Pfeil, Kürzel bzw. „%“, kleine Kurve */
export function badge(c) {
  const q = c.cue, dir = q.arrow, col = dirCol(c, dir);
  const W = c.W, H = c.H, bh = Math.max(20, H * 0.17), tag = q.tag ?? '', bw = bh * (tag ? 2.9 : 2.2);
  const x = c.sunX > W / 2 ? W * 0.035 : W * 0.965 - bw, y = H * 0.05;
  let s = rrect(x + 1, y + 1.5, bw, bh, bh * 0.22, '#000000', op(0.18)) + rrect(x, y, bw, bh, bh * 0.22, '#ffffff', op(0.93));
  s += arrowDisc(x + bh * 0.5, y + bh * 0.5, bh * 0.34, dir, col);
  const tx = x + bh * 0.95;
  if (tag) {
    const fs = Math.min(bh * 0.42, ((bw - bh * 1.05) / Math.max(2, tag.length)) * 1.5);
    s += label(tx, y + bh * 0.46, fs, tag, '#1d2433', { anchor: 'start' });
    s += pline(trend(c, tx, y + bh * 0.58, bw - bh * 1.1, bh * 0.28, 7, dir), col, Math.max(1, bh * 0.07), ' stroke-linejoin="round" stroke-linecap="round"');
  } else s += pline(trend(c, tx, y + bh * 0.22, bw - bh * 1.1, bh * 0.56, 7, dir), col, Math.max(1.2, bh * 0.08), ' stroke-linejoin="round" stroke-linecap="round"');
  return s;
}
/** Transparent mit Losung auf zwei Stangen (über der Menge) */
export function banner(c, x1, x2, y, text) {
  const P = c.P, w = x2 - x1, h = Math.max(10, c.H * 0.085);
  const col = c.r.pick(['#c0392b', '#1f6f8b', '#2e7d4f', '#3a4f8f', '#7b3f8c', '#b5651d']);
  let s = rect(x1 - 1, y - h * 0.2, 2, h * 2.4, darken(P.dk, 0.1)) + rect(x2 - 1, y - h * 0.2, 2, h * 2.4, darken(P.dk, 0.1));
  // Tuch hängt leicht durch, Saum oben und unten, Faltenwurf
  const d = `M${n(x1)} ${n(y)}q${n(w / 2)} ${n(h * 0.12)} ${n(w)} 0v${n(h)}q${n(-w / 4)} ${n(h * 0.1)} ${n(-w / 2)} ${n(h * 0.06)}t${n(-w / 2)} ${n(-h * 0.06)}z`;
  s += path(d, col) + path(`M${n(x1)} ${n(y + h * 0.06)}q${n(w / 2)} ${n(h * 0.12)} ${n(w)} 0M${n(x1)} ${n(y + h * 0.94)}q${n(w / 2)} ${n(h * 0.12)} ${n(w)} 0`, 'none', ` stroke="${darken(col, 0.3)}" stroke-width="${n(h * 0.05)}"${op(0.6)}`);
  const t = String(text ?? '').toUpperCase(), fs = Math.min(h * 0.6, (w * 1.55) / Math.max(6, t.length));
  return s + label(x1 + w / 2, y + h * 0.5 + fs * 0.38, fs, t, '#ffffff', { ls: '.03em' }) + path(d, folds(c));
}

/** Porträt (Kopf und Schultern) als eingebettetes SVG in einem Rahmen; Kennungen eindeutig je Bild (§) */
export function portraitAt(c, x, y, size) {
  const q = c.cue?.portrait ?? { seed: c.r.seed, role: 'ceo' };
  const mood = c.mood > 0.15 ? 'smile' : c.mood < -0.35 ? 'worried' : c.mood < -0.15 ? 'serious' : 'neutral';
  let s = portrait({ seed: q.seed, role: q.role, mood, size: Math.round(size) });
  for (const id of new Set([...s.matchAll(/id="([^"]+)"/g)].map((m) => m[1]))) s = s.replaceAll(`"${id}"`, `"§${id}"`).replaceAll(`#${id})`, `#§${id})`);
  s = s.replace(/^<svg[^>]*?(viewBox="[^"]*")[^>]*>/, `<svg x="${n(x - size / 2)}" y="${n(y - size / 2)}" width="${n(size)}" height="${n(size)}" $1 preserveAspectRatio="xMidYMid slice">`);
  return rect(x - size / 2 - 2, y - size / 2 - 2, size + 4, size + 4, '#0b111d') + s;
}

/** Produkt je Art (Fuß bei yb, Höhe ungefähr s): auto, geraet, arznei, paket, maschine, fass, karte */
export function product(c, kind, x, yb, s, col) {
  const P = c.P, cc = col ?? c.r.pick([P.a1, P.a3, mix(P.a2, P.dk, 0.2)]);
  if (kind === 'auto') {
    const w = s * 1.9, h = s * 0.5;
    return path(`M${n(x - w / 2)} ${n(yb - h * 0.25)}v${n(-h * 0.35)}q0 ${n(-h * 0.15)} ${n(w * 0.12)} ${n(-h * 0.2)}l${n(w * 0.16)} ${n(-h * 0.35)}h${n(w * 0.38)}l${n(w * 0.2)} ${n(h * 0.35)}q${n(w * 0.14)} ${n(h * 0.04)} ${n(w * 0.14)} ${n(h * 0.2)}v${n(h * 0.35)}z`, cc)
      + path(`M${n(x - w * 0.22)} ${n(yb - h * 0.82)}l${n(w * 0.1)} ${n(-h * 0.24)}h${n(w * 0.15)}v${n(h * 0.24)}zM${n(x + w * 0.07)} ${n(yb - h * 0.82)}v${n(-h * 0.24)}h${n(w * 0.12)}l${n(w * 0.12)} ${n(h * 0.24)}z`, mix('#cfe6f5', P.lt, 0.3))
      + circ(x - w * 0.28, yb - h * 0.22, h * 0.22, '#1d2433') + circ(x + w * 0.28, yb - h * 0.22, h * 0.22, '#1d2433') + circ(x - w * 0.28, yb - h * 0.22, h * 0.09, '#b9c2cc') + circ(x + w * 0.28, yb - h * 0.22, h * 0.09, '#b9c2cc')
      + rect(x + w * 0.42, yb - h * 0.55, w * 0.06, h * 0.1, '#ffe38a');
  }
  if (kind === 'geraet') {
    const w = s * 0.5, h = s * 0.95;
    return rrect(x - w / 2, yb - h, w, h, w * 0.14, '#1d2433') + rrect(x - w * 0.42, yb - h * 0.94, w * 0.84, h * 0.86, w * 0.06, lin(c, [[0, lighten(cc, 0.3)], [1, darken(cc, 0.2)]], { x2: 1, y2: 1 }))
      + rrect(x - w * 0.25, yb - h * 0.8, w * 0.5, h * 0.08, h * 0.03, '#ffffff', op(0.8)) + rrect(x - w * 0.25, yb - h * 0.66, w * 0.32, h * 0.06, h * 0.03, '#ffffff', op(0.55)) + circ(x, yb - h * 0.035, w * 0.04, '#5b6478');
  }
  if (kind === 'arznei') {
    const w = s * 0.9, h = s * 0.55;
    let t = rect(x - w / 2, yb - h, w, h, '#f5f7fa') + rect(x - w / 2, yb - h, w, h * 0.28, cc) + rect(x - w * 0.08, yb - h * 0.62, w * 0.16, h * 0.4, cc) + rect(x - w * 0.2, yb - h * 0.5, w * 0.4, h * 0.16, cc);
    t += rrect(x + w * 0.55, yb - h * 0.32, w * 0.5, h * 0.32, h * 0.16, mix(cc, '#ffffff', 0.4)) + rect(x + w * 0.8, yb - h * 0.32, w * 0.25, h * 0.32, lighten(cc, 0.6), op(0.9));
    return t;
  }
  if (kind === 'maschine') {
    const w = s * 1.2, h = s * 0.7;
    let t = rect(x - w / 2, yb - h, w, h, mix(cc, P.dk, 0.3)) + rect(x - w * 0.42, yb - h * 0.85, w * 0.35, h * 0.35, '#0b111d') + pline(trend(c, x - w * 0.4, yb - h * 0.8, w * 0.3, h * 0.25, 5), '#7fd4ff', 1);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; t += circ(x + w * 0.22 + Math.cos(a) * h * 0.3, yb - h * 0.5 + Math.sin(a) * h * 0.3, h * 0.07, lighten(cc, 0.3)); }
    return t + circ(x + w * 0.22, yb - h * 0.5, h * 0.26, lighten(cc, 0.3)) + circ(x + w * 0.22, yb - h * 0.5, h * 0.1, mix(cc, P.dk, 0.3));
  }
  if (kind === 'fass') {
    const w = s * 0.5, h = s * 0.75;
    return rrect(x - w / 2, yb - h, w, h, w * 0.08, cc) + rect(x - w / 2, yb - h * 0.75, w, h * 0.05, darken(cc, 0.3)) + rect(x - w / 2, yb - h * 0.3, w, h * 0.05, darken(cc, 0.3)) + ell(x, yb - h, w / 2, w * 0.1, lighten(cc, 0.25));
  }
  if (kind === 'karte') {
    const w = s * 1.1, h = s * 0.68;
    return rrect(x - w / 2, yb - h, w, h, h * 0.1, lin(c, [[0, lighten(cc, 0.25)], [1, darken(cc, 0.25)]], { x2: 1, y2: 1 })) + rrect(x - w * 0.36, yb - h * 0.62, w * 0.18, h * 0.22, h * 0.04, '#e3c46b')
      + rect(x - w * 0.36, yb - h * 0.26, w * 0.6, h * 0.07, '#ffffff', op(0.7));
  }
  // paket
  const w = s * 0.85, h = s * 0.62;
  return rect(x - w / 2, yb - h, w, h, mix('#c8a06a', cc, 0.15)) + poly([x - w / 2, yb - h, x - w * 0.36, yb - h * 1.18, x + w * 0.64, yb - h * 1.18, x + w / 2, yb - h], lighten(mix('#c8a06a', cc, 0.15), 0.18))
    + poly([x + w / 2, yb - h, x + w * 0.64, yb - h * 1.18, x + w * 0.64, yb - h * 0.18, x + w / 2, yb], darken(mix('#c8a06a', cc, 0.15), 0.15)) + rect(x - w * 0.06, yb - h, w * 0.12, h, cc, op(0.75)) + rect(x - w * 0.36, yb - h * 0.42, w * 0.26, h * 0.22, '#ffffff', op(0.85));
}
/** Warndreieck mit Ausrufezeichen */
export function warnSign(x, yb, h) {
  const w = h * 0.95;
  return rect(x - h * 0.03, yb - h * 0.55, h * 0.06, h * 0.55, '#4a4f58') + poly([x, yb - h * 1.5, x + w / 2, yb - h * 0.62, x - w / 2, yb - h * 0.62], '#d2483f')
    + poly([x, yb - h * 1.36, x + w * 0.38, yb - h * 0.7, x - w * 0.38, yb - h * 0.7], '#ffffff') + rect(x - h * 0.04, yb - h * 1.2, h * 0.08, h * 0.3, '#1d2433') + circ(x, yb - h * 0.8, h * 0.05, '#1d2433');
}
/** Absperrband (rot-weiß) zwischen x1 und x2 */
export function tape(x1, x2, y, h) {
  let s = rect(x1, y, x2 - x1, h, '#ffffff');
  for (let x = x1; x < x2; x += h * 2.4) s += poly([x, y + h, x + h * 1.2, y, x + h * 2.2, y, x + h, y + h], '#d2483f');
  return s;
}
