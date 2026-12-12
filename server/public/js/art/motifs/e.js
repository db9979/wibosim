// Zusätzliche Hauptmotive für häufige Nachrichtenthemen, die die ersten 128 Motive nicht abdecken: Geschäftszahlen,
// Übernahme, Personalwechsel, Insolvenz, Produktvorstellung, Rückruf (Firmen), Börsengang und Zinsentscheid (Börse),
// Ölpumpen (Energie), digitale Münze (Technik), Plenarsaal, Gericht, Jobbörse (Politik), Tankstelle (Verkehr).
// Sie nutzen die Bildzeichen aus cue.js (Logo und Kürzel, Richtung, Porträt, Produkt), zeichnen aber auch ohne sie.
import { n, rect, rrect, circ, ell, poly, path, line, pline, op, lin, rad, box } from '../svg.js';
import { mix, darken, lighten } from '../color.js';
import { tower, hall, chimney, tank, columns, flag, emblem, windows, wall } from '../parts/build.js';
import { tree, fence, lamp, hedge } from '../parts/props.js';
import { crowd, person, figures } from '../parts/people.js';
import { car } from '../parts/vehicles.js';
import { shadow } from './a.js';
import { screenBack, sheen, glow, folds, cone } from '../parts/light.js';
import { jackSil, flare, canopy, confettiRain } from '../parts/scenery.js';
import { audience, lectern, spot, chartGrid } from '../parts/stage.js';
import { brand, trend, dirOf, dirCol, arrowDisc, portraitAt, product, warnSign, tape, label } from '../cue.js';

/** Logo der Firma oder eine erfundene geometrische Marke */
function markOr(c, x, y, r) {
  if (c.cue?.logo && !c.logoDone) return brand(c, x, y, r * 3.8);
  const P = c.P, col = c.r.pick([P.a1, P.a3, P.a2]);
  return circ(x, y, r, col) + circ(x, y, r * 0.5, P.lt);
}
/** Leinwand (dunkle Fläche mit Rahmen) */
const screen = screenBack;
/** Balkendiagramm in Richtung dir */
function bars(c, x, y, w, h, dir) {
  const k = 5, col = dirCol(c, dir);
  let s = '';
  for (let i = 0; i < k; i++) {
    const t = dir === 'down' ? 1 - i / (k - 1) : dir === 'up' ? i / (k - 1) : 0.5 + c.r.range(-0.2, 0.2);
    const bh = h * (0.25 + 0.7 * t) * c.r.range(0.9, 1);
    const bx = x + (w * i) / k + w * 0.03, bw = w / k - w * 0.06, bc = i === k - 1 ? col : mix(col, '#7f8ea6', 0.55);
    s += rect(bx, y + h - bh, bw, bh, lin(c, [[0, lighten(bc, 0.2)], [1, darken(bc, 0.25)]])) + rect(bx, y + h - bh, bw, Math.max(0.8, h * 0.02), lighten(bc, 0.5));
    if (i === k - 1) s += glow(c, bx + bw / 2, y + h - bh, bw * 1.2, 0.5);
  }
  return s;
}
/** Sitzreihe im Halbrund: Punkte in Farben (erfundene Fraktionen) */
function hemicycle(c, cx, cy, r0, r1, rows) {
  const cols = [c.P.a1, c.P.a3, mix(c.P.a2, '#e0a83a', 0.4), mix(c.P.dk, c.P.a1, 0.3), lighten(c.P.a3, 0.3), '#8a8f99'];
  const shares = cols.map(() => c.r.range(0.4, 1.4)), tot = shares.reduce((a, b) => a + b, 0);
  let s = '';
  for (let j = 0; j < rows; j++) {
    const rr = r0 + ((r1 - r0) * j) / Math.max(1, rows - 1), k = Math.round(9 + j * 3);
    for (let i = 0; i < k; i++) {
      const t = (i + 0.5) / k;
      let acc = 0, ci = 0;
      for (; ci < shares.length - 1; ci++) { acc += shares[ci] / tot; if (t <= acc) break; }
      const a = Math.PI * (1 - t);
      s += circ(cx + Math.cos(a) * rr, cy - Math.sin(a) * rr * 0.55, Math.max(1.2, (r1 - r0) / rows * 0.32), cols[ci]);
    }
  }
  return s;
}
/** Pumpenbock („Pferdekopf“) mit Wippe, Fuß bei (x, yb), Höhe h */
function pumpjack(c, x, yb, h, a = 0) {
  const P = c.P, col = mix(P.dk, P.a1, 0.25), hd = c.r.pick(['#d9a13a', P.a2, '#c0392b']);
  const px = x, py = yb - h * 0.62, L = h * 0.75, t = a * 0.25;
  const hx = px + Math.cos(t) * L * 0.55, hy = py + Math.sin(t) * L * 0.55, bx = px - Math.cos(t) * L * 0.45, by = py - Math.sin(t) * L * 0.45;
  let s = poly([x - h * 0.22, yb, x - h * 0.03, py, x + h * 0.03, py, x + h * 0.22, yb], 'none') + path(`M${n(x - h * 0.22)} ${n(yb)}L${n(px)} ${n(py)}L${n(x + h * 0.22)} ${n(yb)}`, 'none', ` stroke="${col}" stroke-width="${n(h * 0.045)}"`);
  s += line(bx, by, hx, hy, col, h * 0.06) + path(`M${n(hx)} ${n(hy - h * 0.1)}q${n(h * 0.18)} ${n(h * 0.05)} ${n(h * 0.12)} ${n(h * 0.24)}l${n(-h * 0.1)} ${n(-h * 0.02)}z`, hd);
  s += line(hx + h * 0.1, hy + h * 0.13, hx + h * 0.1, yb, mix(P.dk, P.mid, 0.3), Math.max(0.6, h * 0.012));
  s += rect(bx - h * 0.09, by, h * 0.18, h * 0.16, darken(col, 0.2)) + line(bx, by + h * 0.16, x - h * 0.3, yb - h * 0.12, col, h * 0.03) + rect(x - h * 0.42, yb - h * 0.16, h * 0.22, h * 0.16, mix(P.mid, P.dk, 0.4));
  return s + rect(x - h * 0.5, yb - h * 0.03, h * 1.0, h * 0.03, darken(col, 0.3));
}

export const firmenX = [
  { k: 'bilanz', room: true, label: 'Bilanzvorlage mit Balkendiagramm auf der Leinwand', center: true, people: 0, f(c, o) {
    const P = c.P, w = o.s * 2.4, h = o.s * 1.05, x = o.x - w / 2 + o.s * 0.25, y = o.y - o.s * 1.45, dir = dirOf(c), col = dirCol(c, dir);
    const gx = x + w * 0.4, gy = y + h * 0.12, gw = w * 0.52, gh = h * 0.7;
    let s = screen(c, x, y, w, h) + chartGrid(c, gx, gy, gw, gh) + bars(c, gx + 1, gy, gw - 1, gh, dir);
    s += pline(trend(c, gx + gw * 0.05, gy + gh * 0.05, gw * 0.9, gh * 0.55, 6, dir), lighten(col, 0.35), 1.1, op(0.9));
    // linke Spalte: Logo, Kennzahl als großer Block mit Pfeil, Textzeilen
    s += markOr(c, x + w * 0.18, y + h * 0.26, h * 0.11);
    s += rect(x + w * 0.06, y + h * 0.46, w * 0.26, h * 0.16, mix(col, '#13203a', 0.55), ' rx="1"') + rect(x + w * 0.08, y + h * 0.5, w * 0.13, h * 0.08, lighten(col, 0.5), op(0.9));
    if (dir) s += arrowDisc(x + w * 0.27, y + h * 0.54, h * 0.06, dir, col);
    s += path(`M${n(x + w * 0.06)} ${n(y + h * 0.72)}h${n(w * 0.24)}M${n(x + w * 0.06)} ${n(y + h * 0.8)}h${n(w * 0.18)}M${n(x + w * 0.06)} ${n(y + h * 0.88)}h${n(w * 0.21)}`, 'none', ` stroke="#b9cbe6" stroke-width="${n(Math.max(0.7, h * 0.03))}" stroke-linecap="round"${op(0.55)}`);
    s += sheen(c, x, y, w, h);
    // Bühne mit Pult, Vortragende im Bühnenlicht
    const px = x - o.s * 0.45;
    s += rect(0, o.y - o.s * 0.12, c.W, o.s * 0.12, mix(P.a3, P.dk, 0.55)) + rect(0, o.y - o.s * 0.12, c.W, 0.8, lighten(P.a3, 0.3), op(0.6));
    s += spot(c, px, 0, o.y - o.s * 0.12, o.s * 0.42) + person(c, px, o.y - o.s * 0.12, o.s * 0.72, { pose: 'stand' }) + lectern(c, px + o.s * 0.08, o.y - o.s * 0.12, o.s * 0.9);
    return s + audience(c, c.H + 2, c.H * 0.2, c.r.int(6, 9));
  } },
  { k: 'fusion', label: 'Zwei Firmenzentralen mit Verbindungsbrücke', f(c, o) {
    const P = c.P, w = o.s * 0.62, h1 = o.s * c.r.range(1.3, 1.6), h2 = o.s * c.r.range(1.1, 1.45), gap = o.s * 0.7;
    const x1 = o.x - gap / 2 - w, x2 = o.x + gap / 2;
    let s = shadow(c, o.x, o.y, o.s * 2.8) + tower(c, x1, o.y, w, h1, { win: 'glass', roof: 'slant', col: wall(c, 3) }) + tower(c, x2, o.y, w, h2, { win: 'band', roof: 'flat', col: wall(c, 5) });
    const by = o.y - Math.min(h1, h2) * 0.62;
    s += rect(x1 + w, by, gap, o.s * 0.14, mix(P.lt, P.a3, 0.3)) + windows(c, x1 + w + 2, by + 2, gap - 4, o.s * 0.1, { style: 'glass' });
    s += markOr(c, x1 + w / 2, o.y - h1 * 0.84, o.s * 0.09);
    s += circ(x2 + w / 2, o.y - h2 * 0.82, o.s * 0.09, c.r.pick([P.a1, P.a3])) + circ(x2 + w / 2, o.y - h2 * 0.82, o.s * 0.045, P.lt);
    // zwei Ringe greifen ineinander
    const ry = o.y - Math.max(h1, h2) - o.s * 0.22, rr = o.s * 0.13;
    s += circ(o.x - rr * 0.55, ry, rr, 'none', ` stroke="${P.a1}" stroke-width="${n(rr * 0.35)}"`) + circ(o.x + rr * 0.55, ry, rr, 'none', ` stroke="${P.a3}" stroke-width="${n(rr * 0.35)}"`);
    return s;
  } },
  { k: 'chefwechsel', room: true, label: 'Porträt der neuen Führung auf der Leinwand bei der Pressekonferenz', center: true, people: 0, f(c, o) {
    const P = c.P, sz = o.s * 0.95, y = o.y - o.s * 1.42;
    let s = screen(c, o.x - o.s * 1.7, y - o.s * 0.12, o.s * 3.4, sz + o.s * 0.24) + portraitAt(c, o.x - o.s * 0.15, y + sz / 2, sz);
    s += markOr(c, o.x + o.s * 0.95, y + sz * 0.38, o.s * 0.12) + path(`M${n(o.x + o.s * 0.6)} ${n(y + sz * 0.7)}h${n(o.s * 0.7)}M${n(o.x + o.s * 0.6)} ${n(y + sz * 0.82)}h${n(o.s * 0.5)}`, 'none', ` stroke="#b9cbe6" stroke-width="${n(Math.max(0.8, o.s * 0.03))}" stroke-linecap="round"${op(0.6)}`);
    s += sheen(c, o.x - o.s * 1.7, y - o.s * 0.12, o.s * 3.4, sz + o.s * 0.24, false) + spot(c, o.x, 0, o.y, o.s * 0.5);
    s += poly([o.x - o.s * 0.3, o.y - o.s * 0.42, o.x + o.s * 0.3, o.y - o.s * 0.42, o.x + o.s * 0.24, o.y, o.x - o.s * 0.24, o.y], mix(P.a2, P.dk, 0.45));
    for (const dx of [-0.08, 0.02, 0.1]) s += line(o.x + o.s * dx, o.y - o.s * 0.42, o.x + o.s * dx * 0.6, o.y - o.s * 0.56, P.dk, 0.8) + circ(o.x + o.s * dx * 0.6, o.y - o.s * 0.57, 1.4, P.dk);
    s += crowd(c, o.x - o.s * 1.6, o.x + o.s * 1.6, o.y + o.s * 0.3, o.s * 0.42, c.r.int(6, 9), { pose: () => c.r.pick(['camera', 'camera', 'phone']), rows: 1 });
    // Blitzlichter der Fotografen
    for (let i = 0, f = c.r.int(1, 3); i < f; i++) { const fx = o.x + c.r.range(-1.4, 1.4) * o.s, fy = o.y + o.s * 0.3 - o.s * 0.38; s += glow(c, fx, fy, o.s * 0.22) + circ(fx, fy, 1.2, '#ffffff'); }
    return s;
  } },
  { k: 'insolvenz', label: 'Geschlossenes Werkstor mit Vorhängeschloss', tods: ['overcast', 'rain', 'fog', 'dusk', 'night', 'storm', 'snow'], people: 0, f(c, o) {
    const P = c.P, col = mix(wall(c, c.r.int(0, 7)), '#7d838c', 0.4);
    let s = shadow(c, o.x, o.y, o.s * 3.2) + hall(c, o.x - o.s * 1.6, o.y - o.s * 0.25, o.s * 3.2, o.s * 0.6, { k: 'shed', col }) + chimney(c, o.x + o.s * 1.1, o.y - o.s * 0.85, o.s * 0.1, o.s * 0.5, false);
    s += tower(c, o.x - o.s * 0.5, o.y - o.s * 0.25, o.s * 1.0, o.s * 0.75, { win: 'grid', col, wo: { lit: 0 } }) + markOr(c, o.x, o.y - o.s * 0.88, o.s * 0.08);
    // Tor mit Gitter, Kette und Schloss
    const gx = o.x - o.s * 0.55, gw = o.s * 1.1, gh = o.s * 0.42, gy = o.y - gh;
    let d = '';
    for (let x = gx; x <= gx + gw + 0.1; x += gw / 10) d += `M${n(x)} ${n(gy)}V${n(o.y)}`;
    s += rect(gx - 3, gy - 4, 3, gh + 4, P.dk) + rect(gx + gw, gy - 4, 3, gh + 4, P.dk) + path(d + `M${n(gx)} ${n(gy + 2)}H${n(gx + gw)}M${n(gx)} ${n(o.y - 3)}H${n(gx + gw)}`, 'none', ` stroke="${mix(P.dk, '#6b7280', 0.4)}" stroke-width="1.1"`);
    s += path(`M${n(o.x - gw * 0.18)} ${n(gy + gh * 0.3)}L${n(o.x + gw * 0.18)} ${n(gy + gh * 0.62)}M${n(o.x + gw * 0.18)} ${n(gy + gh * 0.3)}L${n(o.x - gw * 0.18)} ${n(gy + gh * 0.62)}`, 'none', ` stroke="#9aa1aa" stroke-width="${n(o.s * 0.025)}" stroke-dasharray="${n(o.s * 0.03)} ${n(o.s * 0.015)}"`);
    s += path(`M${n(o.x - o.s * 0.05)} ${n(gy + gh * 0.46)}v${n(-o.s * 0.05)}a${n(o.s * 0.05)} ${n(o.s * 0.05)} 0 0 1 ${n(o.s * 0.1)} 0v${n(o.s * 0.05)}`, 'none', ` stroke="#c9ccd2" stroke-width="${n(o.s * 0.02)}"`) + rrect(o.x - o.s * 0.08, gy + gh * 0.46, o.s * 0.16, o.s * 0.13, 1, '#d9a13a');
    s += rect(o.x - o.s * 0.42, gy + gh * 0.72, o.s * 0.84, o.s * 0.1, '#f2efe6') + label(o.x, gy + gh * 0.72 + o.s * 0.078, o.s * 0.075, 'GESCHLOSSEN', '#b0362d', { ls: '.05em' });
    s += fence(c, o.x - o.s * 1.8, gx - 3, o.y, o.s * 0.25) + fence(c, gx + gw + 3, o.x + o.s * 1.8, o.y, o.s * 0.25);
    for (let i = 0; i < 4; i++) s += poly([o.x - o.s * 1.5 + i * o.s, o.y, o.x - o.s * 1.45 + i * o.s, o.y - o.s * 0.08, o.x - o.s * 1.4 + i * o.s, o.y], P.leaf, op(0.8));
    return s;
  } },
  { k: 'produkt', room: true, label: 'Produktvorstellung auf der Bühne', center: true, people: 0, base: 0.72, f(c, o) {
    const P = c.P, kind = c.cue?.product ?? c.r.pick(['auto', 'geraet', 'paket', 'maschine']);
    let s = rect(0, 0, c.W, o.y, mix('#0b111d', P.dk, 0.35), op(0.75));
    for (const sx of [-1, 1]) s += poly([o.x + sx * o.s * 1.4, 0, o.x + sx * o.s * 1.2, 0, o.x + sx * o.s * 0.15, o.y - o.s * 0.1, o.x + sx * o.s * 0.75, o.y - o.s * 0.1], '#fff6d8', op(0.16));
    s += ell(o.x, o.y - o.s * 0.06, o.s * 1.1, o.s * 0.14, '#fff6d8', op(0.25)) + rect(o.x - o.s * 1.8, o.y - o.s * 0.08, o.s * 3.6, o.s * 0.12, mix(P.dk, P.a3, 0.3));
    s += rect(o.x - o.s * 0.45, o.y - o.s * 0.3, o.s * 0.9, o.s * 0.22, mix(P.lt, P.dk, 0.55));
    s += product(c, kind, o.x, o.y - o.s * 0.3, o.s * (kind === 'auto' ? 0.7 : 0.75));
    s += markOr(c, o.x + o.s * 1.25, o.y - o.s * 1.15, o.s * 0.13) + label(o.x - o.s * 1.25, o.y - o.s * 1.1, o.s * 0.2, 'NEU', lighten(P.a2, 0.3), { ls: '.08em' });
    return s + audience(c, c.H + 2, c.H * 0.2, c.r.int(7, 10));
  } },
  { k: 'rueckruf', label: 'Rückruf: Produkte hinter Absperrband mit Warndreieck', people: 1, f(c, o) {
    const P = c.P, kind = c.cue?.product ?? c.r.pick(['auto', 'paket', 'geraet', 'arznei']), k = kind === 'auto' ? 3 : 5;
    let s = shadow(c, o.x, o.y, o.s * 3.2) + hall(c, o.x - o.s * 1.7, o.y - o.s * 0.5, o.s * 3.4, o.s * 0.55, { k: 'box', col: mix(P.lt, '#9aa1aa', 0.3) });
    s += markOr(c, o.x - o.s * 1.2, o.y - o.s * 0.8, o.s * 0.09);
    for (let i = 0; i < k; i++) s += product(c, kind, o.x - o.s * 1.3 + (i * o.s * 2.6) / (k - 1), o.y - o.s * 0.06, o.s * (kind === 'auto' ? 0.42 : 0.38), mix(P.a1, P.a3, i / k));
    s += tape(o.x - o.s * 1.8, o.x + o.s * 1.8, o.y - o.s * 0.42, o.s * 0.05) + warnSign(o.x + o.s * 0.9, o.y + o.s * 0.08, o.s * 0.38);
    s += rect(o.x - o.s * 0.62, o.y - o.s * 1.02, o.s * 1.24, o.s * 0.16, '#d2483f') + label(o.x, o.y - o.s * 0.9, o.s * 0.11, 'RÜCKRUF', '#ffffff', { ls: '.06em' });
    return s;
  } },
];

export const boerseX = [
  { k: 'glocke', label: 'Börsenglocke und Konfetti zum Börsengang', tods: ['day', 'dawn', 'dusk', 'night', 'overcast', 'snow'], people: 0, frame: false, f(c, o) {
    const P = c.P, col = mix(P.lt, P.far, 0.15);
    // Börsengebäude mit Attika, zwei Bahnen mit dem Logo zwischen den Säulen, Fotografen davor
    let s = shadow(c, o.x, o.y, o.s * 3.2) + tower(c, o.x - o.s * 1.5, o.y - o.s * 0.82, o.s * 3.0, o.s * 0.42, { col: darken(col, 0.05), win: 'arch', roof: 'flat', mat: 'stone', base: false, side: o.s * 0.12 });
    s += columns(c, o.x - o.s * 1.4, o.y, o.s * 2.8, o.s * 0.85, { cols: 6, col });
    for (const bx of [-0.62, 0.62]) {
      const x = o.x + o.s * bx, d = `M${n(x - o.s * 0.2)} ${n(o.y - o.s * 0.86)}h${n(o.s * 0.4)}v${n(o.s * 0.56)}l${n(-o.s * 0.2)} ${n(-o.s * 0.06)}l${n(-o.s * 0.2)} ${n(o.s * 0.06)}z`, bc = mix(P.a1, P.dk, 0.15);
      s += path(d, bc) + path(d, folds(c)) + (bx < 0 ? markOr(c, x, o.y - o.s * 0.66, o.s * 0.1) : circ(x, o.y - o.s * 0.66, o.s * 0.08, lighten(bc, 0.5)));
    }
    s += flag(c, o.x - o.s * 1.2, o.y - o.s * 1.24, o.s * 0.42, { wibo: true }) + flag(c, o.x + o.s * 1.2, o.y - o.s * 1.24, o.s * 0.42, { wibo: true });
    // Glocke am Galgen auf der Treppe
    const bx = o.x + o.s * (c.r.chance(0.5) ? -1 : 1) * 0.05, by = o.y - o.s * 0.5, br = o.s * 0.16, gold = mix(P.a2, '#e3b341', 0.6);
    s += path(`M${n(bx - br * 1.6)} ${n(o.y - o.s * 0.06)}V${n(by - br * 1.9)}H${n(bx + br * 1.6)}V${n(o.y - o.s * 0.06)}`, 'none', ` stroke="${mix(P.dk, '#5a3f2a', 0.4)}" stroke-width="${n(Math.max(1, o.s * 0.03))}"`);
    s += line(bx, by - br * 1.9, bx, by - br * 1.2, P.dk, 0.8) + path(`M${n(bx - br)} ${n(by + br * 0.5)}q0 ${n(-br * 1.6)} ${n(br)} ${n(-br * 1.6)}q${n(br)} 0 ${n(br)} ${n(br * 1.6)}l${n(br * 0.18)} ${n(br * 0.25)}h${n(-br * 2.36)}z`, lin(c, [[0, lighten(gold, 0.35)], [1, darken(gold, 0.25)]], { x2: 1, y2: 0 })) + circ(bx, by + br * 0.85, br * 0.18, darken(gold, 0.3)) + glow(c, bx, by, br * 3, 0.5);
    for (let i = 1; i <= 2; i++) s += path(`M${n(bx + br * (1.3 + i * 0.35))} ${n(by - br * 0.4)}a${n(br * i * 0.4)} ${n(br * i * 0.5)} 0 0 1 0 ${n(br * i)}`, 'none', ` stroke="${gold}" stroke-width="1"${op(0.8 - i * 0.2)}`);
    s += figures(c, o.x - o.s * 1.7, o.x + o.s * 1.7, o.y + o.s * 0.16, o.s * 0.36, 10, 0.2, { pose: () => (c.r.chance(0.4) ? 'arm' : 'stand') });
    s += crowd(c, o.x - o.s * 1.5, o.x + o.s * 1.5, o.y + o.s * 0.3, o.s * 0.42, c.r.int(3, 5), { rows: 1, pose: () => c.r.pick(['camera', 'camera', 'arm', 'phone']) });
    return s + confettiRain(c, 46, 0, c.H * 0.8);
  } },
  { k: 'zinsentscheid', room: true, label: 'Zinsentscheid: Ratssitzung vor großer Prozentanzeige', center: true, people: 0, base: 0.8, f(c, o) {
    const P = c.P, w = o.s * 1.7, h = o.s * 0.95, x = o.x - w / 2, y = o.y - o.s * 1.75, dir = dirOf(c), col = dirCol(c, dir);
    // Holzvertäfelung hinter dem Rat
    const wood = mix('#8a5a3a', P.a2, 0.2), pw = o.s * 3.2, py = o.y - o.s * 0.85;
    let s = rect(o.x - pw / 2, py, pw, o.s * 0.6, lin(c, [[0, lighten(wood, 0.1)], [1, darken(wood, 0.3)]]));
    let d = '';
    for (let i = 1; i < 14; i++) d += `M${n(o.x - pw / 2 + (pw * i) / 14)} ${n(py)}v${n(o.s * 0.6)}`;
    s += path(d, 'none', ` stroke="${darken(wood, 0.35)}" stroke-width="0.6"${op(0.7)}`) + rect(o.x - pw / 2, py, pw, 1, lighten(wood, 0.35));
    s += screen(c, x, y, w, h) + chartGrid(c, x + w * 0.08, y + h * 0.15, w * 0.84, h * 0.7, 3) + label(x + w * 0.36, y + h * 0.72, h * 0.62, '%', '#ffffff');
    s += (dir ? arrowDisc(x + w * 0.76, y + h * 0.5, h * 0.26, dir, col) + glow(c, x + w * 0.76, y + h * 0.5, h * 0.5, 0.6) : '') + sheen(c, x, y, w, h);
    s += emblem(c, o.x - o.s * 1.45, o.y - o.s * 1.35, o.s * 0.2, mix(P.a3, P.dk, 0.15), 1) + flag(c, o.x + o.s * 1.4, o.y - o.s * 0.3, o.s * 1.0, { wibo: true });
    const k = c.r.int(5, 7);
    for (let i = 0; i < k; i++) s += person(c, o.x - o.s * 1.1 + (i * o.s * 2.2) / (k - 1), o.y - o.s * 0.18, o.s * 0.55, { pose: 'stand' });
    // Tisch mit Kante, Front, Mikrofonen, Namensschildern und Wassergläsern
    const tc = mix(P.a3, P.lt, 0.15);
    s += rect(o.x - o.s * 1.4, o.y - o.s * 0.3, o.s * 2.8, o.s * 0.08, lin(c, [[0, lighten(tc, 0.25)], [1, tc]])) + rect(o.x - o.s * 1.35, o.y - o.s * 0.22, o.s * 2.7, o.s * 0.22, lin(c, [[0, mix(P.a3, P.dk, 0.35)], [1, mix(P.a3, P.dk, 0.6)]]));
    s += rect(o.x - o.s * 1.35, o.y - o.s * 0.22, o.s * 2.7, 0.8, '#000000', op(0.25)) + rect(o.x - o.s * 0.25, o.y - o.s * 0.17, o.s * 0.5, o.s * 0.1, mix(P.a2, '#e0a83a', 0.4), op(0.85));
    let mic = '', gl = '';
    for (let i = 0; i < k; i++) {
      const sx = o.x - o.s * 1.1 + (i * o.s * 2.2) / (k - 1);
      s += rect(sx - 3, o.y - o.s * 0.34, 6, 3, P.lt) + rect(sx - 2.4, o.y - o.s * 0.335, 4.8, 0.7, P.dk, op(0.5));
      mic += `M${n(sx + 4)} ${n(o.y - o.s * 0.3)}q${n(-1)} ${n(-o.s * 0.1)} ${n(-3.5)} ${n(-o.s * 0.13)}`;
      gl += box(sx - 7, o.y - o.s * 0.3 - 3.2, 1.8, 3.2);
    }
    return s + path(mic, 'none', ` stroke="${P.dk}" stroke-width="0.6"`) + path(gl, '#dfefff', op(0.6));
  } },
];

export const energieX = [
  { k: 'oelpumpe', label: 'Ölpumpen auf dem Förderfeld', bgs: ['felder', 'duenen', 'moor', 'steinbruch'], frame: false, f(c, o) {
    const P = c.P, far = mix(mix(P.dk, P.mid, 0.4), P.haze, 0.45);
    // ferne Pumpen als Silhouetten, Fackel, Tanks mit Treppe, Rohrleitung am Boden, drei Pumpen vorn
    let s = '';
    for (let i = 0; i < 5; i++) s += jackSil(c, c.W * (0.08 + i * 0.21) + c.r.range(-8, 8), o.y - o.s * c.r.range(0.32, 0.45), o.s * c.r.range(0.28, 0.4), far, c.r.range(-1, 1));
    s += flare(c, o.x - o.s * 1.75 * (c.r.chance(0.5) ? 1 : -1), o.y - o.s * 0.2, o.s * 1.1);
    s += shadow(c, o.x, o.y, o.s * 3) + tank(c, o.x + o.s * 0.75, o.y - o.s * 0.05, o.s * 0.6, o.s * 0.42, mix(P.lt, '#c9ccd2', 0.4)) + tank(c, o.x + o.s * 1.4, o.y - o.s * 0.08, o.s * 0.42, o.s * 0.32, mix(P.lt, '#b9bcc2', 0.4));
    s += rect(o.x - o.s * 1.9, o.y - o.s * 0.1, o.s * 3.8, o.s * 0.04, mix(P.dk, P.mid, 0.3)) + rect(o.x - o.s * 1.9, o.y - o.s * 0.1, o.s * 3.8, 0.6, lighten(P.mid, 0.3), op(0.7));
    for (let i = 0; i < 3; i++) s += pumpjack(c, o.x - o.s * 1.3 + i * o.s * 0.8, o.y + i * o.s * 0.06 - o.s * 0.05, o.s * (0.65 + i * 0.12), c.r.range(-1, 1));
    if (c.cue?.arrow) s += arrowDisc(o.x + o.s * 1.25, o.y - o.s * 0.85, o.s * 0.13, c.cue.arrow, dirCol(c, c.cue.arrow));
    return s;
  } },
];

export const technikX = [
  { k: 'kryptomuenze', label: 'Digitale Münze mit Leiterbahnen', center: true, people: 0, tods: ['night', 'dusk', 'fog', 'overcast', 'day', 'dawn'], f(c, o) {
    const P = c.P, r = o.s * 0.62, cx = o.x, cy = o.y - o.s * 0.95, gold = mix(P.a2, '#e3b341', 0.65), glow = mix('#7fd4ff', P.a3, 0.3);
    let s = circ(cx, cy, r * 1.9, rad(c, [[0, glow, 0.35], [1, glow, 0]]));
    let d = '';
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.3, x1 = cx + Math.cos(a) * r * 1.05, y1 = cy + Math.sin(a) * r * 1.05, x2 = cx + Math.cos(a) * r * 1.6, y2 = cy + Math.sin(a) * r * 1.6;
      d += `M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}h${n(Math.cos(a) > 0 ? r * 0.5 : -r * 0.5)}`;
      s += circ(x2 + (Math.cos(a) > 0 ? r * 0.5 : -r * 0.5), y2, 1.8, glow);
    }
    s += path(d, 'none', ` stroke="${glow}" stroke-width="1.1"${op(0.8)}`);
    s += circ(cx + 2, cy + 3, r, darken(gold, 0.45), op(0.5)) + circ(cx, cy, r, lin(c, [[0, lighten(gold, 0.35)], [1, darken(gold, 0.25)]], { x2: 1, y2: 1 })) + circ(cx, cy, r * 0.82, 'none', ` stroke="${lighten(gold, 0.45)}" stroke-width="${n(r * 0.06)}"`);
    // Wellenzeichen der erfundenen WiboCoin
    s += path(`M${n(cx - r * 0.45)} ${n(cy - r * 0.25)}l${n(r * 0.18)} ${n(r * 0.55)}l${n(r * 0.27)} ${n(-r * 0.45)}l${n(r * 0.27)} ${n(r * 0.45)}l${n(r * 0.18)} ${n(-r * 0.55)}`, 'none', ` stroke="${darken(gold, 0.4)}" stroke-width="${n(r * 0.13)}" stroke-linejoin="round" stroke-linecap="round"`);
    for (let i = 0; i < 4; i++) { const x = o.x - o.s * 1.3 + i * o.s * 0.85 + (i > 1 ? o.s * 0.3 : 0); s += ell(x, o.y - o.s * 0.05, o.s * 0.16, o.s * 0.05, darken(gold, 0.15)) + ell(x, o.y - o.s * 0.09, o.s * 0.16, o.s * 0.05, gold); }
    if (dirOf(c)) s += pline(trend(c, o.x - o.s * 1.6, o.y - o.s * 1.8, o.s * 3.2, o.s * 0.5, 9), dirCol(c, dirOf(c)), 1.6, op(0.85));
    return s;
  } },
];

export const politikX = [
  { k: 'plenarsaal', room: true, label: 'Plenarsaal mit Sitzreihen im Halbrund', center: true, people: 0, base: 0.9, f(c, o) {
    const P = c.P;
    let s = rect(o.x - o.s * 0.9, o.y - o.s * 1.55, o.s * 1.8, o.s * 0.5, mix(P.a3, P.dk, 0.3)) + emblem(c, o.x, o.y - o.s * 1.3, o.s * 0.2, mix(P.a3, P.lt, 0.2), 0);
    s += flag(c, o.x - o.s * 1.2, o.y - o.s * 0.75, o.s * 0.75, { wibo: true }) + flag(c, o.x + o.s * 1.2, o.y - o.s * 0.75, o.s * 0.75, { wibo: true });
    s += ell(o.x, o.y - o.s * 0.15, o.s * 1.85, o.s * 0.62, mix(P.a1, P.dk, 0.55), op(0.6));
    s += hemicycle(c, o.x, o.y + o.s * 0.15, o.s * 0.75, o.s * 1.75, 5);
    s += rect(o.x - o.s * 0.3, o.y - o.s * 0.65, o.s * 0.6, o.s * 0.26, mix(P.a2, P.dk, 0.4)) + person(c, o.x, o.y - o.s * 0.62, o.s * 0.42, { pose: 'stand' });
    return s;
  } },
  { k: 'gericht', label: 'Gerichtsgebäude mit Waage im Giebel', f(c, o) {
    const P = c.P, col = mix(P.lt, P.far, 0.25);
    let s = shadow(c, o.x, o.y, o.s * 3) + rect(o.x - o.s * 1.4, o.y - o.s * 0.08, o.s * 2.8, o.s * 0.08, darken(col, 0.15)) + rect(o.x - o.s * 1.3, o.y - o.s * 0.16, o.s * 2.6, o.s * 0.08, darken(col, 0.08));
    s += columns(c, o.x - o.s * 1.2, o.y - o.s * 0.16, o.s * 2.4, o.s * 0.85, { cols: 6, col });
    // Waage im Giebel
    const wy = o.y - o.s * 0.99, ww = o.s * 0.26, gold = mix(P.a2, '#e3b341', 0.5);
    s += line(o.x, wy - o.s * 0.08, o.x, wy + o.s * 0.04, gold, 1.1) + line(o.x - ww / 2, wy - o.s * 0.05, o.x + ww / 2, wy - o.s * 0.05, gold, 1.1);
    for (const sx of [-1, 1]) s += path(`M${n(o.x + sx * ww / 2 - o.s * 0.05)} ${n(wy)}a${n(o.s * 0.05)} ${n(o.s * 0.03)} 0 0 0 ${n(o.s * 0.1)} 0z`, gold) + line(o.x + sx * ww / 2, wy - o.s * 0.05, o.x + sx * ww / 2, wy, gold, 0.5);
    s += crowd(c, o.x - o.s * 1.2, o.x + o.s * 1.2, o.y + o.s * 0.22, o.s * 0.32, c.r.int(3, 6), { rows: 1, pose: () => c.r.pick(['case', 'case', 'walk', 'camera']) });
    return s;
  } },
  { k: 'jobboerse', label: 'Jobbörse mit Aushängen und Wartenden', people: 0, f(c, o) {
    const P = c.P;
    // Amtsgebäude aus Glas und Beton mit Vordach, Tafel mit Aushängen, Schlange vor dem Eingang
    let s = shadow(c, o.x, o.y, o.s * 3) + tower(c, o.x - o.s * 1.5, o.y, o.s * 2.3, o.s * 0.95, { win: c.r.pick(['band', 'glass']), roof: 'flat', mat: 'concrete', col: mix(wall(c, c.r.int(0, 7)), '#b9bcc0', 0.4), base: false });
    const ex = o.x - o.s * 0.7;
    s += rect(ex - o.s * 0.32, o.y - o.s * 0.42, o.s * 0.64, o.s * 0.42, c.T.night || c.T.k === 'dusk' ? P.lamp : mix(P.win, P.dk, 0.3)) + rect(ex - o.s * 0.42, o.y - o.s * 0.5, o.s * 0.84, o.s * 0.07, mix(P.a3, P.dk, 0.3)) + rect(ex - o.s * 0.42, o.y - o.s * 0.43, o.s * 0.84, o.s * 0.03, '#000000', op(0.2));
    s += rrect(ex - o.s * 0.25, o.y - o.s * 0.66, o.s * 0.5, o.s * 0.12, 2, P.a1) + path(box(ex - o.s * 0.18, o.y - o.s * 0.61, o.s * 0.36, o.s * 0.02), '#ffffff', op(0.8));
    if (c.T.night) s += ell(ex, o.y + 1, o.s * 0.5, o.s * 0.06, P.lamp, op(0.3));
    // Tafel mit Aushängen
    const bx = o.x + o.s * 1.15, bw = o.s * 0.85, bh = o.s * 0.6;
    s += rect(bx - bw / 2 - 2, o.y - bh - o.s * 0.3, bw + 4, bh + 4, mix('#7a5a3a', P.dk, 0.2)) + rect(bx - bw / 2, o.y - bh - o.s * 0.28, bw, bh, mix('#c8a06a', P.lt, 0.3));
    for (let i = 0; i < 9; i++) { const x = bx - bw * 0.42 + (i % 3) * bw * 0.3, y = o.y - bh - o.s * 0.24 + Math.floor(i / 3) * bh * 0.31; s += rect(x, y, bw * 0.24, bh * 0.25, c.r.pick(['#ffffff', '#fff3c4', '#e7f1fb']), ` transform="rotate(${n(c.r.range(-6, 6))} ${n(x)} ${n(y)})"`) + rect(x + bw * 0.04, y + bh * 0.06, bw * 0.15, 1, '#5b6478', op(0.6)); }
    s += rect(bx - bw * 0.35, o.y - o.s * 0.3, 2, o.s * 0.3, P.dk) + rect(bx + bw * 0.33, o.y - o.s * 0.3, 2, o.s * 0.3, P.dk);
    const dir = dirOf(c);
    if (dir) s += arrowDisc(bx + bw * 0.5, o.y - bh - o.s * 0.32, o.s * 0.1, dir, dirCol(c, dir));
    return s + crowd(c, ex + o.s * 0.15, o.x + o.s * 0.7, o.y + o.s * 0.16, o.s * 0.42, c.r.int(5, 7), { rows: 1, pose: () => c.r.pick(['stand', 'case', 'phone']) });
  } },
];

export const verkehrX = [
  { k: 'tankstelle', label: 'Tankstelle mit Preistafel', f(c, o) {
    const P = c.P, acc = c.r.pick([P.a1, P.a3, '#c0392b', '#2e7d4f']), lt = c.T.night || c.T.k === 'dusk';
    // Shop dahinter, Dach mit beleuchteter Unterseite, Zapfsäulen mit Schlauch, Auto am Zapfhahn, Preismast
    let s = shadow(c, o.x, o.y, o.s * 3.2) + tower(c, o.x - o.s * 0.9, o.y - o.s * 0.02, o.s * 1.5, o.s * 0.5, { win: 'band', roof: 'flat', col: mix(P.lt, '#ffffff', 0.25), base: false, side: 2, wo: { lit: 0.9 } });
    if (lt) s += ell(o.x - o.s * 0.3, o.y + o.s * 0.05, o.s * 1.5, o.s * 0.18, P.lamp, op(c.T.night ? 0.4 : 0.2));
    for (const dx of [-1.25, 0.55]) s += rect(o.x + o.s * dx, o.y - o.s * 0.78, o.s * 0.07, o.s * 0.78, mix(P.lt, P.dk, 0.25)) + rect(o.x + o.s * dx, o.y - o.s * 0.78, o.s * 0.02, o.s * 0.78, P.hl, op(0.3));
    for (const dx of [-0.75, 0.05]) {
      const px = o.x + o.s * dx;
      s += rect(px - o.s * 0.03, o.y - o.s * 0.04, o.s * 0.22, o.s * 0.04, mix(P.lt, P.dk, 0.35)) + rrect(px, o.y - o.s * 0.4, o.s * 0.16, o.s * 0.38, 1.5, mix(P.lt, P.dk, 0.12)) + rect(px + o.s * 0.03, o.y - o.s * 0.35, o.s * 0.1, o.s * 0.08, lt ? '#7fd4ff' : '#0b111d') + rect(px + o.s * 0.02, o.y - o.s * 0.08, o.s * 0.12, o.s * 0.06, acc) + rect(px, o.y - o.s * 0.4, o.s * 0.16, o.s * 0.04, acc);
      s += path(`M${n(px + o.s * 0.16)} ${n(o.y - o.s * 0.25)}q${n(o.s * 0.12)} ${n(o.s * 0.05)} ${n(o.s * 0.08)} ${n(o.s * 0.2)}`, 'none', ` stroke="${P.dk}" stroke-width="${n(Math.max(0.5, o.s * 0.012))}"`);
    }
    s += car(c, o.x - o.s * 0.35, o.y + o.s * 0.02, o.s * 0.6, undefined, 1) + canopy(c, o.x - o.s * 1.45, o.y - o.s * 0.98, o.s * 2.3, o.s * 0.18, acc);
    if (c.T.night) for (const dx of [-0.8, 0.1]) s += cone(c, o.x + o.s * dx, o.y - o.s * 0.76, o.y + o.s * 0.04, o.s * 0.3);
    // Preistafel mit Pfeil
    const pw = o.s * 0.62, px = Math.min(c.W - pw * 0.62, o.x + o.s * 1.35), ph = o.s * 0.82, py = o.y - o.s * 1.25, dir = dirOf(c);
    s += rect(px - 1.5, py + ph, 3, o.y - py - ph, P.dk) + rrect(px - pw / 2, py, pw, ph, 2, mix(P.dk, '#0b111d', 0.4)) + rect(px - pw / 2, py, pw, ph * 0.18, acc) + rect(px - pw / 2, py, pw, 0.7, lighten(acc, 0.4));
    for (let i = 0; i < 3; i++) s += label(px - pw * 0.08, py + ph * (0.42 + i * 0.22), ph * 0.15, `${c.r.int(1, 2)},${c.r.int(10, 99)}`, i === 0 ? '#ffd27a' : '#ffffff', { weight: 700 });
    if (dir) s += arrowDisc(px + pw * 0.33, py + ph * 0.5, pw * 0.13, dir, dirCol(c, dir));
    if (lt) s += glow(c, px, py + ph * 0.5, pw * 1.2, 0.6);
    return s;
  } },
];
