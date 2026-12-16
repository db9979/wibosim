// Stufe 3, Phase 2: Hauptmotive als echte 3D-Objekte in der Perspektive der Kulisse (statt der alten 2D-Motive).
// Verzeichnis V3M: 'kategorie:motiv' → { dims (Breite w, Höhe h, Tiefe d in m), build(c, p, pl, r, sc) → { items,
// logo, slogan, people, keep }, … }. Die Lage (pl: X, Y, Z der Vorderkante, Mitte) bestimmt index.js aus der Breite;
// alles steht auf dem Boden der Kulisse, hat wirkliche Größe (Mensch 1,75 m, Tür 2,1 m, Einkaufswagen 1 m, Auto 1,5 m)
// und wirft Schatten in die gemeinsame Richtung. Weitere Einträge: moebel.js (Innenräume), anlagen.js (Motive mit
// eigener Umgebung), wetter.js (Wetterszenen).
import { texOn, texBig } from './material.js';
import { mix, lighten, darken, n, dq, P, R, C, E, Ln, O, clamp, glow, contact, castBox, castPole, human, windows, lamp, litRooms } from './core.js';
import { car } from './bauten.js';
import { solid, shadowBox, column, steps, door, grid, curtain, awning, logoFront, mark, mastFlag, fence, barrier, cart, crate, fireBarrel, warnTri, tapeLine, rq, rqd, textAt, lit, truck } from './bau3.js';
import { standing, protest as protest0, placard, banner3, figure, outfit } from './figur.js';

/**
 * Demonstrationszug mit wippenden Schildern: die Schilder (Stiel in Holzfarbe bis Bildende des Teils) kommen in eine
 * Gruppe mit der Klasse wbo, die sich in der vollen Animationsstufe um die Hand dreht (style.css).
 */
function protest(...a) {
  let k = 0;
  return protest0(...a).map((it) => ({ ...it, f: () => {
    const s = it.f(), i = s.indexOf('stroke="#6a5038"');
    if (i < 0 || typeof s !== 'string') return s;
    const j = s.lastIndexOf('<path', i);
    k++;
    return `${s.slice(0, j)}<g class="wbo" style="animation-delay:-${((k * 0.53) % 1.5).toFixed(2)}s;animation-duration:${(1.3 + (k % 4) * 0.15).toFixed(2)}s">${s.slice(j)}</g>`;
  } }));
}
import { ROOM_M } from './moebel.js';
import { OWN_M } from './anlagen.js';
import { WX_M } from './wetter.js';
import { SZENEN_M, foreGroup } from './szenen.js';
import { WERKE_M } from './werke.js';
import { ORTE_M } from './orte.js';
import { FABRIK_M } from './fabrik.js';
import { SPORT_M } from './sport.js';
import { EHRUNG_M } from './ehrung.js';
import { KUESTE_M } from './kueste.js';
import { SAISON_M } from './saison.js';

const STONE = ['#e6dcc6', '#ddd2bc', '#e8e2d4', '#d8cdb6'];
const BANNER = ['#c0392b', '#1f6f8b', '#2e7d4f', '#3a4f8f', '#7b3f8c', '#b5651d'];
const WIBO = ['#2f5d8a', '#f2efe6', '#c98a2b'];

/** Spiegelung eines Zeichenauftrags auf nassem Boden (Ebene Y): senkrecht darunter, ohne Schatten, Lichter, Merkpunkte */
export function wetMirror(c, f, Y, yClip) {
  const keep = [c.shadowOn, c.lights, c.hooks, c.foot, c.dim];
  c.shadowOn = () => ''; c.lights = []; c.hooks = []; c.foot = () => {}; c.dim = () => {};
  c.mirror = Y;
  let s = '';
  try { s = f(); } finally { c.mirror = null; [c.shadowOn, c.lights, c.hooks, c.foot, c.dim] = keep; }
  s = s.replace(/<text[^>]*>[^<]*<\/text>|<svg [^>]*>[\s\S]*?<\/svg>/g, '');
  return `<g clip-path="${c.clip(`M0 ${n(yClip)}H${c.W}V${c.H}H0z`)}" opacity="0.2"${c.lite ? '' : ` filter="${c.blur(1.5)}"`}>${s}</g>`;
}
/** Hauptauftrag mit Spiegelung auf nassem Boden (nur Stadtboden; Wasser spiegelt die Kulisse selbst) */
export function withMirror(c, sc, f, Y, Z) {
  if (!c.T.wet || sc.noMirror || sc.water) return f;
  return () => wetMirror(c, f, Y, c.p(0, Y, Z)[1]) + f();
}

// ================================================================================================ Säulenportal
/** Säulenportal (Zentralbank, Ministerium, Parlament): Freitreppe, Säulenhalle mit Giebel, Flügel mit Fenstern */
export function portal(c, p, pl, r, o = {}) {
  const X0 = pl.X, Z0 = pl.Z, Y = pl.Y, Wd = pl.dims.w, Hb = pl.dims.h - (o.dome ? 9 : 0);
  const stone = r.pick(STONE), dark = darken(stone, 0.35);
  const nc = Wd > 34 ? 8 : 6, Wp = Wd * 0.56, Hc = Hb * 0.62;
  const zs1 = Z0 + 1.6, zc = zs1 + 0.7, zw = zc + 3.4, depth = 24;
  const x0 = X0 - Wd / 2, x1 = X0 + Wd / 2;
  const wr = r.fork('fenster');
  return () => {
    c.foot('Portal', X0, Y, Z0);
    shadowBox(c, x0, x1, zw, zw + depth, Hb, Y);
    shadowBox(c, X0 - Wp / 2 - 0.8, X0 + Wp / 2 + 0.8, zc - 0.8, zw, Hc + 2, Y, 0.2);
    let s = '';
    // Flügel und Mittelbau
    s += solid(c, x0, x1, Y, Y + Hb, zw, zw + depth, stone, { face: (nm, F, w, h, nv, Z) => {
      let f = '';
      if (nm === 'front') {
        f += grid(c, x0 + 1.5, x1 - 1.5, Y + 1.6, Y + Hb - 2.4, zw, wr, { dx: 3.4, dy: 4.4, ww: 1.5, wh: 2.6, skip: (a, b, ww) => a + ww > X0 - Wp / 2 - 0.5 && a < X0 + Wp / 2 + 0.5 });
        // Gesims und Sockel
        f += rq(c, x0, Y + Hb - 1.1, x1, Y + Hb, zw, lit(c, lighten(stone, 0.06), [0, 0, -1], zw)) + rq(c, x0, Y + Hb - 1.25, x1, Y + Hb - 1.1, zw, c.air(dark, zw), O(0.5));
        f += rq(c, x0, Y, x1, Y + 1.2, zw, lit(c, darken(stone, 0.12), [0, 0, -1], zw));
      } else if (nm !== 'top') f += windows(c, F, w, h, Z, wr, { dy: 4.4, wh: 2.6, y0: 1.6 });
      return f;
    } });
    // Kuppel auf Tambour (Parlament)
    if (o.dome) {
      const zd = zw + depth / 2, dr = Wp * 0.26, yb = Y + Hb, tc = c.p(X0, yb + 3.5, zd), base = c.p(X0 - dr, yb, zd), base2 = c.p(X0 + dr, yb + 3.5, zd);
      s += R(base[0], tc[1], base2[0] - base[0], base[1] - tc[1], lit(c, stone, [0, 0, -1], zd));
      const rx = (base2[0] - base[0]) / 2, ry = c.sx(dr * 0.9, zd);
      const dc = c.air(c.shade(o.domeCol ?? '#6a8a8a', [0, 0.6, -0.8]), zd);
      s += `<path d="M${n(base[0])} ${n(tc[1])}a${n(rx)} ${n(ry)} 0 0 1 ${n(2 * rx)} 0z" fill="${dc}"/>`;
      s += `<path d="M${n(base[0] + rx * (c.side > 0 ? 1.2 : 0.2))} ${n(tc[1] - ry * 0.2)}a${n(rx * 0.6)} ${n(ry * 0.85)} 0 0 1 ${n(rx * 0.6)} 0z" fill="#ffffff" opacity=".12"/>`;
      const lt = c.p(X0, yb + 3.5 + dr * 0.9 + 1.8, zd);
      s += R(lt[0] - c.sx(0.6, zd), lt[1], c.sx(1.2, zd), tc[1] - ry - lt[1] + 1, dc);
    }
    // Tür und Fenster hinter den Säulen
    const doorH = 3.4;
    s += rq(c, X0 - Wp / 2, Y, X0 + Wp / 2, Y + Hc, zw, c.air(darken(stone, 0.18), zw));
    s += door(c, X0, Y + 1.0, zw - 0.01, 2.4, { h: doorH, glass: false, col: '#5a3a26', name: 'Portaltür' });
    for (const sd of [-1, 1]) s += door(c, X0 + sd * Wp * 0.3, Y + 1.0, zw - 0.01, 1.6, { h: 2.8, glass: false, col: '#5a3a26' });
    s += grid(c, X0 - Wp / 2 + 1, X0 + Wp / 2 - 1, Y + 5.4, Y + Hc - 0.4, zw - 0.01, wr, { dx: Wp / 4.5, dy: 3.6, ww: 1.3, wh: 2.2 });
    // Unterbau mit Freitreppe
    s += solid(c, X0 - Wp / 2 - 1.2, X0 + Wp / 2 + 1.2, Y, Y + 1.0, zs1, zw, lighten(stone, 0.02));
    s += steps(c, X0 - Wp / 2 + 0.4, X0 + Wp / 2 - 0.4, zs1, Y, 1.0, 5, lighten(stone, 0.04));
    // Säulen auf dem Unterbau
    const cd = Math.min(1.3, (Wp / nc) * 0.42);
    for (let i = 0; i < nc; i++) { const xx = X0 - Wp / 2 + (Wp * (i + 0.5)) / nc; s += column(c, xx, zc, Y + 1.0, Y + Hc, cd, lighten(stone, 0.05)); }
    // Gebälk und Giebel
    const ze = zc - 0.8, ye = Y + Hc, gx0 = X0 - Wp / 2 - 0.8, gx1 = X0 + Wp / 2 + 0.8;
    s += solid(c, gx0, gx1, ye, ye + 2.0, ze, zw, lighten(stone, 0.03));
    s += rq(c, gx0, ye + 1.55, gx1, ye + 2.0, ze, lit(c, lighten(stone, 0.1), [0, 0, -1], ze)) + rq(c, gx0, ye, gx1, ye + 0.25, ze, c.air(dark, ze), O(0.4));
    // Inschrift: tagsüber dunkle, eingetiefte Buchstaben; nachts, in der Dämmerung und bei Gewitter strahlt ein
    // Scheinwerfer das Gebälk von unten an, die Buchstaben (Bronze) heben sich hell vom Stein ab (lesbar)
    const dim = c.T.night || c.tod === 'dusk' || c.T.wx === 'storm';
    if (dim) {
      const b0 = c.p(gx0, ye, ze), b1 = c.p(gx1, ye + 2.0, ze);
      s += R(b0[0], b1[1], b1[0] - b0[0], b0[1] - b1[1], c.lgu([[0, '#ffe2a8', 0.12], [1, '#ffe2a8', c.T.night ? 0.42 : 0.3]], 0, b1[1], 0, b0[1]));
    }
    if (o.text) s += (dim ? textAt(c, X0 + 0.04, ye + 0.58, ze, 0.85, o.text, '#1a140c', { ls: '.12em' }) : '')
      + textAt(c, X0, ye + 0.62, ze, 0.85, o.text, dim ? '#f2dca2' : c.air('#3a3328', ze, 0.7), { ls: '.12em' });
    const ap = c.p(X0, ye + 2.0 + Wp * 0.13, ze), g0 = c.p(gx0 - 0.3, ye + 2.0, ze), g1 = c.p(gx1 + 0.3, ye + 2.0, ze);
    s += P(`M${n(g0[0])} ${n(g0[1])}L${n(ap[0])} ${n(ap[1])}L${n(g1[0])} ${n(g1[1])}z`, lit(c, lighten(stone, 0.06), [0, 0, -1], ze));
    const ip = 0.14;
    s += P(`M${n(g0[0] + (ap[0] - g0[0]) * ip * 2)} ${n(g0[1] - c.sx(0.35, ze))}L${n(ap[0])} ${n(ap[1] + c.sx(0.6, ze))}L${n(g1[0] - (g1[0] - ap[0]) * ip * 2)} ${n(g1[1] - c.sx(0.35, ze))}z`, c.air(darken(stone, 0.12), ze));
    // Wappen im Giebelfeld (erfunden: Kreis mit Wellen)
    s += mark(c, X0, ye + 2.0 + Wp * 0.055, ze - 0.02, Math.min(2.2, Wp * 0.07), c.air(o.emblem ?? '#2f5d8a', ze, 0.6), null);
    // Licht: nachts angestrahlt
    if (c.T.night) s += P(dq([c.p(x0, Y, zw), c.p(x1, Y, zw), c.p(x1, Y + Hb, zw), c.p(x0, Y + Hb, zw)]), c.lgu([[0, '#ffd890', 0.28], [1, '#ffd890', 0]], 0, c.p(0, Y, zw)[1], 0, c.p(0, Y + Hb, zw)[1]));
    return s;
  };
}
function portalItems(c, p, pl, r, sc, o) {
  const items = [{ z: pl.Z, f: withMirror(c, sc, portal(c, p, pl, r, o), pl.Y, pl.Z) }];
  // Laternen auf dem Vorplatz
  for (const sd of [-1, 1]) { const X = pl.X + sd * pl.dims.w * 0.42, Z = pl.Z - 5; items.push({ z: Z, f: () => lamp(c, X, Z, -sd) }); }
  // Fahnen links und rechts vor der Treppe, Laternen an den Treppenwangen
  const fr = r.fork('fahnen');
  for (const sd of [-1, 1]) {
    const X = pl.X + sd * (pl.dims.w * 0.56 / 2 + 3.2), Z = pl.Z - 1.2;
    items.push({ z: Z, f: () => mastFlag(c, X, c.ground(X, Z), Z, 9, c.pal.a1 && fr.chance(0.3) ? c.pal.a1 : WIBO[(sd + 1) / 2 | 0]) });
  }
  return items;
}

// ================================================================================================ Bürobau / Firmensitz
/**
 * Bürohaus x0…x1, Tiefe z0…z1, Höhe h; kind 'glas' (Vorhangfassade), 'band' (Fensterbänder), 'stein' (Lochfassade).
 * o: { lobby (Höhe der verglasten Eingangshalle), doorX, canopy, logo (Lage des Logos: 'top'|'lobby'|null), cue, col }
 */
export function office(c, b, r, o = {}) {
  const { x0, x1, z0, z1, h } = b, Y = b.Y ?? 0, w = x1 - x0, kind = b.kind;
  const col = o.col ?? (kind === 'glas' ? '#6f8aa6' : kind === 'band' ? r.pick(['#d8d4cc', '#c8ccd0', '#e2dccf', '#b8c0c8']) : r.pick(STONE));
  c.foot('Bürohaus', (x0 + x1) / 2, Y, z0);
  shadowBox(c, x0, x1, z0, z1, h, Y);
  const wr = r.fork('f');
  const lobby = o.lobby ?? 0;
  let s = solid(c, x0, x1, Y, Y + h, z0, z1, col, { face: (nm, F, fw, fh, nv, Z) => {
    if (nm === 'top') return '';
    let f = '';
    // Material (material.js): Fensterbänder aus Sichtbeton, Lochfassade aus Naturstein; Seiten nur mit Putzflecken
    if (kind !== 'glas' && texBig(c, F, fw, fh)) f += texOn(c, nm === 'front' ? (kind === 'band' ? 'sichtbeton' : 'stein') : 'putz', F.q(0, 0, fw, fh), Z, kind === 'band' ? 1 : 0.8, ...(nm === 'front' && kind === 'band' ? F.pt(0, 0) : [0, 0]));
    if (kind === 'glas') f += curtain(c, F, fw, fh, Z, { r: wr });
    else if (kind === 'band') {
      // Fensterbänder je Geschoss
      // Fensterbänder je Geschoss, in Räume zu zwei bis vier Achsen (1,5 m) geteilt: jeder Raum für sich hell oder dunkel
      const fl = 3.6, k = Math.floor((fh - lobby - 0.8) / fl);
      let d = '';
      const on = [], lr = c.T.night ? wr.fork('licht') : null;
      for (let j = 0; j < k; j++) {
        const y0 = lobby + 0.9 + j * fl;
        for (let x = 0.4; x < fw - 0.45;) {
          const w = Math.min(fw - 0.4 - x, 1.5 * (2 + Math.floor(wr() * 3)));
          if (wr() < c.T.win) on.push([x, y0, w, 1.7]); else d += F.q(x, y0, x + w, y0 + 1.7);
          x += w;
        }
      }
      f += P(d, c.air(c.T.night ? '#1a2240' : mix(c.T.sky[2], '#2a3550', 0.42), Z, 0.85)) + litRooms(c, on, F.q, Z, c.sx(1.5, Z), lr, 0.4, { office: true });
      if (c.sx(1.5, Z) > 2.5) { let m = ''; for (let x = 1.5; x < fw; x += 1.5) { const a = F.pt(x, lobby + 0.9), e = F.pt(x, fh - 1); m += `M${n(a[0])} ${n(a[1])}L${n(e[0])} ${n(e[1])}`; } f += Ln(m, c.air(darken(col, 0.3), Z), Math.max(0.4, c.sx(0.06, Z)), O(0.5)); }
    } else f += nm === 'front' ? grid(c, x0 + 1, x1 - 1, Y + lobby + 1, Y + h - 1.5, z0, wr, { dx: 3, dy: 3.4, ww: 1.4, wh: 1.9, office: true }) : windows(c, F, fw, fh, Z, wr, { y0: lobby + 1 });
    // Attika
    f += P(F.q(0, fh - 0.7, fw, fh), c.air(c.shade(o.attika ?? darken(col, 0.15), nv), Z));
    return f;
  } });
  if (lobby && o.doorX != null) {
    // verglaste Eingangshalle über die ganze Breite, Tür in der Mitte, Vordach
    const zl = z0 - 0.02;
    s += rq(c, x0 + 0.3, Y, x1 - 0.3, Y + lobby - 0.4, zl, c.air(c.T.night || c.T.lamps ? '#e8c890' : mix('#36465a', c.T.sky[2], 0.3), zl, 0.7));
    let m = '';
    for (let x = x0 + 0.3; x <= x1 - 0.3; x += 1.8) m += rqd(c, x - 0.04, Y, x + 0.04, Y + lobby - 0.4, zl);
    s += P(m + rqd(c, x0 + 0.3, Y + lobby - 0.55, x1 - 0.3, Y + lobby - 0.4, zl), c.air('#2a3038', zl, 0.7));
    s += door(c, o.doorX, Y, zl - 0.01, 2.2, { lit: true });
    if (o.canopy) {
      const cw = o.canopy;
      s += solid(c, o.doorX - cw / 2, o.doorX + cw / 2, Y + 3.0, Y + 3.3, z0 - 3.2, z0, '#d8dadc');
      for (const sd of [-1, 1]) { const xx = o.doorX + sd * (cw / 2 - 0.3); c.foot('Vordachstütze', xx, Y, z0 - 3); s += rq(c, xx - 0.07, Y, xx + 0.07, Y + 3.0, z0 - 3, c.air('#5a606a', z0, 0.7)); }
      shadowBox(c, o.doorX - cw / 2, o.doorX + cw / 2, z0 - 3.2, z0, 0.3, Y + 3.0);
    }
  }
  return s;
}

/** Logo auf der Attika bzw. über dem Eingang (Bildzeichen) oder ein erfundenes Hauszeichen */
export function brandOn(c, p, X, Ym, Z, size, r, plate) {
  if (p.cue?.logo) return logoFront(c, p.cue, X, Ym, Z, size, { plate });
  return mark(c, X, Ym, Z, size, c.air(r.pick([c.pal.a1, c.pal.a3, '#2f5d8a', '#b8413c']), Z, 0.6), r);
}

export function hqItems(c, p, pl, r, sc, style) {
  const X0 = pl.X, Z0 = pl.Z, Y = pl.Y, Wd = pl.dims.w, Hd = pl.dims.h;
  const items = [];
  const plate = 'rgba(250,250,248,.9)';
  if (style === 'turm' || style === 'bankturm') {
    const tw = Wd * 0.48, tx0 = X0 - tw / 2 - Wd * 0.08;
    const b = { x0: tx0, x1: tx0 + tw, z0: Z0 + 6, z1: Z0 + 6 + tw * 0.9, h: Hd, kind: style === 'turm' ? 'glas' : 'stein', Y };
    const lowB = { x0: X0 - Wd / 2, x1: X0 + Wd / 2, z0: Z0, z1: Z0 + 14, h: style === 'bankturm' ? 11 : 9, kind: style === 'bankturm' ? 'stein' : 'band', Y };
    items.push({ z: b.z0, f: withMirror(c, sc, () => {
      let s = office(c, b, r.fork('t'));
      // Krone mit Logo oben am Turm
      s += brandOn(c, p, (b.x0 + b.x1) / 2, Y + Hd - 4.5, b.z0 - 0.02, Math.min(6, tw * 0.3), r.fork('l1'), plate);
      return s;
    }, Y, b.z0) });
    items.push({ z: Z0, f: withMirror(c, sc, () => {
      let s = office(c, lowB, r.fork('n'), { lobby: style === 'bankturm' ? 0 : 4.6, doorX: X0, canopy: 7 });
      if (style === 'bankturm') {
        // Säulenreihe vor dem Sockelbau
        for (let i = 0; i < 8; i++) s += column(c, lowB.x0 + 2 + (i * (Wd - 4)) / 7, Z0 - 2, Y, Y + 8, 0.9, '#e8e2d4');
        s += solid(c, lowB.x0 + 1, lowB.x1 - 1, Y + 8, Y + 9.2, Z0 - 2.6, Z0, '#e2dccf');
        s += door(c, X0, Y, Z0 - 0.01, 2.2, { h: 2.6, glass: true });
      }
      s += brandOn(c, p, X0, Y + lowB.h - 2.2, Z0 - (style === 'bankturm' ? 2.62 : 0.03), 2.6, r.fork('l2'), plate);
      return s;
    }, Y, Z0) });
  } else if (style === 'campus') {
    const n3 = 3, gw = Wd / n3;
    for (let i = 0; i < n3; i++) {
      const b = { x0: X0 - Wd / 2 + i * gw + 1.5, x1: X0 - Wd / 2 + (i + 1) * gw - 1.5, z0: Z0 + (i === 1 ? 0 : 5), z1: Z0 + 20, h: r.range(9, 15), kind: r.pick(['glas', 'band']), Y };
      items.push({ z: b.z0, f: () => office(c, b, r.fork(`c${i}`), { lobby: i === 1 ? 4.2 : 0, doorX: i === 1 ? (b.x0 + b.x1) / 2 : null, canopy: 5 }) + (i === 1 ? brandOn(c, p, (b.x0 + b.x1) / 2, Y + b.h - 2, b.z0 - 0.03, 2.6, r.fork('l'), plate) : '') });
    }
  } else {
    // Zentrale als breites Bürohaus mit farbiger Attika
    const b = { x0: X0 - Wd / 2, x1: X0 + Wd / 2, z0: Z0, z1: Z0 + 18, h: Hd, kind: style === 'medien' ? 'glas' : 'band', Y };
    const band = r.pick([c.pal.a1, c.pal.a3, '#2f5d8a', '#b8413c', '#2e7d4f']);
    items.push({ z: Z0, f: withMirror(c, sc, () => {
      let s = office(c, b, r.fork('b'), { lobby: 4.6, doorX: X0 + r.range(-0.2, 0.2) * Wd, canopy: 6, attika: band });
      s += rq(c, b.x0, Y + Hd - 2.6, b.x1, Y + Hd - 0.7, Z0 - 0.01, c.air(c.shade(band, [0, 0, -1]), Z0));
      s += brandOn(c, p, X0 + Wd * 0.32, Y + Hd - 1.65, Z0 - 0.03, 1.7, r.fork('l'), plate);
      return s;
    }, Y, Z0) });
  }
  // Fahnenmasten mit Firmenfarben, Pflanzkübel
  const fr = r.fork('fahnen');
  const sd = pl.x < c.W / 2 ? 1 : -1;
  for (let i = 0; i < 3; i++) { const X = X0 + sd * (Wd / 2 - 2 - i * 2.2), Z = Z0 - 4.5; items.push({ z: Z, f: () => mastFlag(c, X, c.ground(X, Z), Z, 8, fr.pick([c.pal.a1, c.pal.a3, '#f2efe6'])) }); }
  return { items, logo: !!p.cue?.logo };
}

// ================================================================================================ Fusion
function fusionItems(c, p, pl, r, sc) {
  const X0 = pl.X, Z0 = pl.Z, Y = pl.Y, Wd = pl.dims.w;
  const tw = Wd * 0.36, gap = Wd - 2 * tw;
  const hA = pl.dims.h, hB = pl.dims.h * r.range(0.78, 0.9);
  const A = { x0: X0 - Wd / 2, x1: X0 - Wd / 2 + tw, z0: Z0, z1: Z0 + tw, h: hA, kind: 'glas', Y };
  const B = { x0: X0 + Wd / 2 - tw, x1: X0 + Wd / 2, z0: Z0, z1: Z0 + tw, h: hB, kind: r.pick(['band', 'stein']), Y };
  const yb = Y + Math.min(hA, hB) * 0.58, zb0 = Z0 + tw * 0.3, zb1 = zb0 + 4.5;
  const plate = 'rgba(250,250,248,.9)';
  const f = () => {
    let s = office(c, A, r.fork('a'), { lobby: 4.4, doorX: (A.x0 + A.x1) / 2, canopy: 5 }) + office(c, B, r.fork('b'), { lobby: 4.4, doorX: (B.x0 + B.x1) / 2, canopy: 5 });
    // gläserne Verbindungsbrücke zwischen den Türmen (getragen von beiden Fassaden)
    s += solid(c, A.x1, B.x0, yb, yb + 4.2, zb0, zb1, '#7f97ad', { face: (nm, F, w, h, nv, Z) => (nm === 'front' ? curtain(c, F, w, h, Z, { dx: 2, dy: 2.1, r: r.fork('br') }) + P(F.q(0, 0, w, 0.5), c.air('#3a4048', Z)) + P(F.q(0, h - 0.4, w, h), c.air('#3a4048', Z)) : '') });
    shadowBox(c, A.x1, B.x0, zb0, zb1, 0.1, yb);
    // Logos beider Firmen oben an den Türmen
    s += brandOn(c, p, (A.x0 + A.x1) / 2, Y + hA - 4, Z0 - 0.03, Math.min(5, tw * 0.32), r.fork('la'), plate);
    s += mark(c, (B.x0 + B.x1) / 2, Y + hB - 4, Z0 - 0.03, Math.min(4.5, tw * 0.3), c.air(r.pick([c.pal.a3, '#b8413c', '#2e7d4f']), Z0, 0.6), r.fork('lb'));
    return s;
  };
  const items = [{ z: Z0, f: withMirror(c, sc, f, Y, Z0) }];
  // Platz zwischen den Häusern: zwei Fahnen der Firmen
  const fr = r.fork('fahnen');
  for (const sd of [-1, 1]) { const X = X0 + sd * gap * 0.3, Z = Z0 - 3.5; items.push({ z: Z, f: () => mastFlag(c, X, c.ground(X, Z), Z, 8, sd < 0 ? fr.pick([c.pal.a1, '#2f5d8a']) : fr.pick([c.pal.a3, '#b8413c'])) }); }
  return { items, logo: !!p.cue?.logo };
}

// ================================================================================================ Werk und Werkstor
/** Sheddachhalle: Vorderseite mit Sägezahn-Oberkante, steile Glasflächen; Länge x0…x1, Tiefe z0…z1 */
function shedHall(c, x0, x1, z0, z1, h, Y, col, r, o = {}) {
  c.foot('Halle', (x0 + x1) / 2, Y, z0);
  shadowBox(c, x0, x1, z0, z1, h + 2, Y);
  let s = solid(c, x0, x1, Y, Y + h, z0, z1, col, { face: (nm, F, w, fh, nv, Z) => {
    if (nm === 'top') return '';
    let f = '';
    if (nm === 'front') {
      // Fensterband und Rolltore
      f += P(F.q(0.5, fh - 2.4, w - 0.5, fh - 1.2), c.air(c.T.night || c.T.lamps ? (o.dark ? '#2a3046' : '#ffd690') : mix(c.T.sky[2], '#3a4658', 0.4), Z, 0.7));
      const k = Math.max(2, Math.round(w / 14));
      for (let i = 0; i < k; i++) {
        const a = (w * (i + 0.5)) / k - 2.2;
        f += P(F.q(a, 0, a + 4.4, 4.6), c.air('#8a9098', Z));
        let d = '';
        for (let y = 0.3; y < 4.6; y += 0.35) { const p0 = F.pt(a, y), p1 = F.pt(a + 4.4, y); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; }
        if (c.sx(0.35, Z) > 1.4) f += Ln(d, c.air('#5a6068', Z), 0.5, O(0.6));
      }
      // Wellblech
      if (c.sx(0.6, Z) > 1.6) { let d = ''; for (let x = 0.3; x < w; x += 0.6) { const p0 = F.pt(x, 4.8), p1 = F.pt(x, fh - 2.6); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; } f += Ln(d, c.air(darken(col, 0.15), Z), 0.5, O(0.5)); }
    }
    return f;
  } });
  // Sägezähne auf der Dachkante (Vorderseite): je 8 m ein Zahn, Glas auf der steilen Seite
  const tz = 8, th = 3.2;
  let d = '', g = '';
  for (let x = x0; x < x1 - 0.1; x += tz) {
    const xe = Math.min(x1, x + tz);
    const a = c.p(x, Y + h, z0), b = c.p(xe - 1.2, Y + h + th, z0), e = c.p(xe, Y + h + th, z0), f2 = c.p(xe, Y + h, z0);
    d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}L${n(e[0])} ${n(e[1])}L${n(f2[0])} ${n(f2[1])}z`;
    g += `M${n(b[0])} ${n(b[1])}L${n(e[0])} ${n(e[1])}L${n(f2[0])} ${n(f2[1] - c.sx(0.2, z0))}L${n(b[0] + (e[0] - b[0]) * 0.1)} ${n(f2[1] - c.sx(0.2, z0))}z`;
  }
  s += P(d, lit(c, darken(col, 0.06), [0, 0.3, -1], z0)) + P(g, c.air(mix(c.T.sky[2], '#3a4658', 0.3), z0), O(0.85));
  return s;
}

/** Schornstein mit Rauch im Wind */
function stack(c, X, Z, h, Y, smoke, r) {
  c.foot('Schornstein', X, Y, Z);
  c.shadowOn(castPole(c, X, Z, h, 2.4, Y));
  const a = c.p(X - 1.3, Y, Z), b = c.p(X + 1.3, Y + h, Z), tw = (b[0] - a[0]) * 0.65;
  let s = P(dq([a, [a[0] + (b[0] - a[0] - tw) / 2, b[1]], [a[0] + (b[0] - a[0] + tw) / 2, b[1]], [b[0], a[1]]]), lit(c, '#d8d0c4', [0, 0, -1], Z));
  for (const t of [0.05, 0.14]) { const y0 = c.p(X, Y + h * (1 - t), Z)[1], y1 = c.p(X, Y + h * (1 - t - 0.04), Z)[1]; s += R(a[0] + (b[0] - a[0] - tw) / 2, y0, tw, y1 - y0, c.air('#c0392b', Z, 0.8)); }
  if (smoke) {
    const sr = r.fork('rauch'), wx = c.wind * 1.4;
    let d = '';
    for (let i = 0; i < 8; i++) { const t = i / 7, q = c.p(X + wx * 18 * t * (1 + t), Y + h + 4 + 20 * t, Z), rr = c.sx(1.6 + t * 6, Z); d += `M${n(q[0] - rr)} ${n(q[1])}a${n(rr)} ${n(rr * 0.9)} 0 1 0 ${n(2 * rr)} 0a${n(rr)} ${n(rr * 0.9)} 0 1 0 ${n(-2 * rr)} 0z`; }
    s += P(d, c.air(c.T.night ? '#6a7090' : '#f0eeea', Z, 0.6), O(0.7));
    const top = c.p(X, Y + h, Z);
    c.hooks.push({ t: 'smoke', x: top[0], y: top[1] - c.sx(3, Z), r: c.sx(3, Z), col: c.T.night ? '#6a7090' : '#f0eeea' });
  }
  return s;
}

/**
 * Werksgelände: Zaun mit Tor und Pförtnerhaus vorn (bei pl.Z), dahinter Sheddachhalle, Verwaltungsbau mit Logo,
 * Schornstein. mode: 'offen' (Lkw fährt aus), 'zu' (Insolvenz: Kette und Schloss, kein Rauch, dunkle Fenster),
 * 'streik' (Streikposten mit Transparent, Feuertonne), 'rueckruf' (Paletten hinter Absperrband, Warndreieck)
 */
export function factoryItems(c, p, pl, r, sc, mode) {
  const X0 = pl.X, Z0 = pl.Z, Y = pl.Y, Wd = pl.dims.w;
  const items = [];
  const side = pl.x < c.W / 2 ? 1 : -1;
  const dark = mode === 'zu';
  const zNear = Math.max(7.5, (c.f * (c.camY - Y)) / (c.H - c.hz - 40));
  // geschlossenes Werk: Zaun mit verriegeltem Tor nah an der Kamera (das Schloss ist die Nachricht), das Werk dahinter
  const zf = dark ? Math.min(Z0, zNear + 3) : Z0;
  const gx = dark ? X0 * (zf / Z0) * 0.5 : X0 + side * Wd * 0.12, gw = 7;
  const hallZ = Z0 + 14, hallCol = r.pick(['#c8c4bc', '#a8b0b8', '#d0c8b8', '#b8bcc0']);
  const admin = { x0: X0 - side * Wd / 2 - (side > 0 ? 0 : -0), x1: 0, z0: Z0 + 8, z1: Z0 + 22, h: 14, kind: 'band', Y };
  if (side > 0) { admin.x0 = X0 - Wd / 2; admin.x1 = admin.x0 + 16; } else { admin.x1 = X0 + Wd / 2; admin.x0 = admin.x1 - 16; }
  const hx0 = side > 0 ? admin.x1 + 2 : X0 - Wd / 2 - 6, hx1 = side > 0 ? X0 + Wd / 2 + 6 : admin.x0 - 2;
  items.push({ z: hallZ + 18, f: () => stack(c, (hx0 + hx1) / 2 + side * 8, hallZ + 18, 34, Y, !dark && mode !== 'streik' && r.fork('s')() < 0.8, r) });
  items.push({ z: hallZ, f: () => shedHall(c, hx0, hx1, hallZ, hallZ + 30, 9, Y, hallCol, r.fork('h'), { dark }) });
  items.push({ z: admin.z0, f: () => {
    const keep = c.T.win;
    if (dark) c.T = { ...c.T, win: 0 };
    let s = office(c, admin, r.fork('v'), { lobby: 3.6, doorX: (admin.x0 + admin.x1) / 2 });
    if (dark) c.T = { ...c.T, win: keep };
    s += brandOn(c, p, (admin.x0 + admin.x1) / 2, Y + admin.h - 2.4, admin.z0 - 0.03, 2.6, r.fork('l'), 'rgba(250,250,248,.9)');
    return s;
  } });
  // Zaun mit Tor
  const fx0 = Math.min(X0 - Wd / 2 - 8, gx - 40), fx1 = Math.max(X0 + Wd / 2 + 8, gx + 40);
  items.push({ z: zf, f: () => {
    let s = fence(c, fx0, gx - gw / 2 - 0.3, zf, c.ground(fx0, zf), 2.0) + fence(c, gx + gw / 2 + 0.3, fx1, zf, c.ground(fx1, zf), 2.0);
    // Torpfosten
    for (const sd of [-1, 1]) { const xx = gx + sd * (gw / 2 + 0.15); c.foot('Torpfosten', xx, Y, zf); s += solid(c, xx - 0.2, xx + 0.2, Y, Y + 2.4, zf, zf + 0.4, '#5a606a'); }
    if (mode !== 'offen') {
      // geschlossenes Schiebetor (Stabgitter) zwischen den Pfosten
      s += fence(c, gx - gw / 2, gx + gw / 2, zf + 0.15, Y, 1.9, '#4a5058');
      if (mode === 'zu') {
        // Kette mit Vorhängeschloss in der Tormitte, Schild „Geschlossen“
        const a = c.p(gx - 0.5, Y + 1.15, zf + 0.1), b = c.p(gx + 0.5, Y + 1.15, zf + 0.1), m = c.p(gx, Y + 0.95, zf + 0.1);
        s += Ln(`M${n(a[0])} ${n(a[1])}Q${n(m[0])} ${n(m[1] + c.sx(0.2, zf))} ${n(b[0])} ${n(b[1])}`, '#9aa0a8', Math.max(1, c.sx(0.06, zf)), ' stroke-dasharray="2 1.4"');
        const lk = c.p(gx, Y + 0.95, zf + 0.05), lw = c.sx(0.3, zf);
        s += R(lk[0] - lw / 2, lk[1], lw, lw * 0.9, '#c9a227') + `<path d="M${n(lk[0] - lw * 0.3)} ${n(lk[1])}a${n(lw * 0.3)} ${n(lw * 0.35)} 0 0 1 ${n(lw * 0.6)} 0" stroke="#9aa0a8" stroke-width="${n(Math.max(0.6, lw * 0.14))}" fill="none"/>`;
        const sx = gx - side * 2.35;   // Schild auf der Torhälfte gegenüber dem Pförtnerhaus
        s += rq(c, sx - 1.55, Y + 1.15, sx + 1.55, Y + 1.9, zf + 0.05, '#f4f2ec') + textAt(c, sx, Y + 1.36, zf + 0.04, 0.34, 'GESCHLOSSEN', '#c0392b', { ls: '0' });
      }
    }
    // Pförtnerhaus mit Schranke
    const px = gx + side * (gw / 2 + 3.2);
    shadowBox(c, px - 1.6, px + 1.6, zf + 0.6, zf + 3.6, 3, Y);
    c.foot('Pförtnerhaus', px, Y, zf + 0.6);
    s += solid(c, px - 1.6, px + 1.6, Y, Y + 2.9, zf + 0.6, zf + 3.6, '#e8e4dc', { face: (nm, F, w, h, nv, Z) => (nm === 'front' ? P(F.q(0.4, 1.1, w - 0.4, 2.3), c.air(c.T.night || c.T.lamps ? (dark ? '#2a3046' : '#ffd690') : mix('#2a3550', c.T.sky[2], 0.3), Z, 0.6)) : '') });
    s += solid(c, px - 1.9, px + 1.9, Y + 2.9, Y + 3.2, zf + 0.3, zf + 3.9, '#5a606a');
    if (mode === 'offen') s += barrier(c, gx - side * gw / 2 + side * 0.2, Y, zf - 0.3, gw - 0.6, true);
    return s;
  } });
  if (mode === 'offen') {
    const tz = zf - 4.5, dir = -side;
    items.push({ z: tz, f: () => truck(c, gx - side * 3, tz, dir, r.pick(['#2f5d8a', '#b8413c', '#3a3a40', c.pal.a1]), r.fork('lkw')) });
    // Parkplatz mit Autos innen
    const cr = r.fork('autos');
    for (let i = 0; i < 3; i++) { const X = admin.x0 + 3 + i * 5, Z = admin.z0 - 3.5; items.push({ z: Z, f: () => car(c, X, Z, 1, cr.pick(['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40', '#9aa2ac']), cr) }); }
  }
  // Vordergrund vor dem Tor nah an der Kamera (sonst zu klein): Streikposten, Paletten, Lkw
  const gxN = (gx - c.camX) * (Math.min(zf - 3, zNear + 3) / zf);
  if (mode === 'streik') {
    for (const it of protest(c, gxN, Math.min(zf - 4, zNear + 2), 8, 2.2, r.fork('posten'), { banner: r.pick(BANNER), slogan: p.cue?.slogan ?? 'Wir sind es wert', signs: 0.35, vest: true })) items.push(it);
    const bz = Math.min(zf - 3, zNear + 1.2), bx = gxN + side * 5.2;
    items.push({ z: bz, f: () => fireBarrel(c, bx, bz) });
  }
  if (mode === 'rueckruf') {
    const tz = Math.min(zf - 4, zNear + 2.5);
    const kr = r.fork('kisten');
    for (let i = 0; i < 5; i++) { const X = gxN - 6 + i * 2.6 + kr.range(-0.3, 0.3), Z = tz + 1.2 + kr.range(0, 1.5); items.push({ z: Z, f: () => crate(c, X, Z, 1.2, 0.9 + kr.range(0, 0.5), 1.0, c.air(kr.pick(['#c8a06a', '#b8905a', '#d0b080']), Z, 0.7)) }); }
    items.push({ z: tz, f: () => tapeLine(c, gxN - 8, gxN + 6, tz) });
    items.push({ z: tz - 0.8, f: () => warnTri(c, gxN + 7.2, tz - 0.8) });
  }
  return { items, logo: true, slogan: mode === 'streik', people: mode === 'zu' ? 0 : 1, keep: (X, Z) => Z < zf - 1 || Math.abs(X - X0) > Wd / 2 + 10 };
}

// ================================================================================================ Kurstafel
function tickerItems(c, p, pl, r, sc) {
  const X0 = pl.X, Z0 = pl.Z, Y = pl.Y, bw = pl.dims.w, y0 = Y + 3.6, y1 = Y + pl.dims.h - 0.3;
  const dir = p.cue?.arrow ?? (p.mood > 0.15 ? 'up' : p.mood < -0.15 ? 'down' : null);
  const up = '#2fbf71', dn = '#e5534b';
  const f = () => {
    let s = '';
    // zwei Stahlstützen auf Fundamenten, Rahmen, Rückwand
    for (const sd of [-1, 1]) { const xx = X0 + sd * bw * 0.32; c.foot('Stütze', xx, Y, Z0 + 0.6); s += solid(c, xx - 0.3, xx + 0.3, Y, y0 + 0.4, Z0 + 0.4, Z0 + 1.0, '#5a606a') + solid(c, xx - 0.6, xx + 0.6, Y, Y + 0.35, Z0 + 0.1, Z0 + 1.3, '#9a9890'); }
    shadowBox(c, X0 - bw / 2, X0 + bw / 2, Z0, Z0 + 0.8, y1, Y, 0.25);
    s += solid(c, X0 - bw / 2 - 0.3, X0 + bw / 2 + 0.3, y0 - 1.5, y1 + 0.3, Z0, Z0 + 0.8, '#2a2e36');
    // Bildschirm: Balken der Kurse, Gitter, Kürzel des Index (erfunden), Pfeil
    const sx0 = X0 - bw / 2, sx1 = X0 + bw / 2, zs = Z0 - 0.02;
    s += rq(c, sx0, y0, sx1, y1, zs, '#0c1424');
    let gl = '';
    for (let j = 1; j < 4; j++) { const yy = y0 + ((y1 - y0) * j) / 4; gl += rqd(c, sx0 + 0.3, yy - 0.02, sx1 - 0.3, yy + 0.02, zs); }
    s += P(gl, '#24324a');
    const k = 14, bwid = (bw - 2) / k;
    let gu = '', gd = '', v = 0.5;
    const br = r.fork('balken');
    for (let i = 0; i < k; i++) {
      v = clamp(v + (dir === 'up' ? 0.04 : dir === 'down' ? -0.04 : 0) + br.range(-0.12, 0.12), 0.12, 0.92);
      const xx = sx0 + 1 + i * bwid, hh = (y1 - y0 - 1.6) * v;
      const q = rqd(c, xx + 0.08, y0 + 0.5, xx + bwid - 0.08, y0 + 0.5 + hh, zs);
      if (br() < (dir === 'up' ? 0.72 : dir === 'down' ? 0.28 : 0.5)) gu += q; else gd += q;
    }
    s += P(gu, up, O(0.9)) + P(gd, dn, O(0.9));
    s += textAt(c, sx0 + 0.6, y1 - 0.75, zs, 0.62, 'WIBO-10', '#e8eef8', { anchor: 'start' });
    // Laufschrift darunter: farbige Felder mit Pfeilen
    const ly0 = y0 - 1.3, ly1 = y0 - 0.25;
    s += rq(c, sx0, ly0, sx1, ly1, zs, '#05080f');
    const lr = r.fork('lauf');
    let segU = '', segD = '';
    for (let x = sx0 + 0.3; x < sx1 - 1; x += lr.range(1.6, 2.4)) {
      const u = lr() < 0.55;
      const q = rqd(c, x, ly0 + 0.3, x + 0.9, ly1 - 0.3, zs) + (u ? dq([c.p(x + 1.05, ly0 + 0.3, zs), c.p(x + 1.35, ly0 + 0.3, zs), c.p(x + 1.2, ly1 - 0.3, zs)]) : dq([c.p(x + 1.05, ly1 - 0.3, zs), c.p(x + 1.35, ly1 - 0.3, zs), c.p(x + 1.2, ly0 + 0.3, zs)]));
      if (u) segU += q; else segD += q;
    }
    s += P(segU, up) + P(segD, dn);
    // Glanz und Lichtschein
    s += P(dq([c.p(sx0, y1, zs), c.p(sx0 + bw * 0.35, y1, zs), c.p(sx0 + bw * 0.15, y0, zs), c.p(sx0, y0, zs)]), '#ffffff', O(0.05));
    const g = c.p(X0, Y, Z0 - 2);
    if (c.T.night || c.T.lamps || c.T.diffuse) s += E(g[0], g[1], c.sx(bw * 0.5, Z0), c.sx(1.5, Z0), c.rg([[0, '#6ab0ff', 0.25], [1, '#6ab0ff', 0]]));
    c.lights.push([c.p(X0, (y0 + y1) / 2, Z0)[0], c.p(X0, y0, Z0)[1], c.p(X0, Y, Z0)[1], '#8ac0ff']);
    c.dim('Kurstafel', X0, Y, Z0, y1);
    return s;
  };
  return { items: [{ z: Z0, f: withMirror(c, sc, f, Y, Z0) }], people: 2 };
}

// ================================================================================================ Supermarkt
function marketItems(c, p, pl, r, sc) {
  const X0 = pl.X, Z0 = pl.Z, Y = pl.Y, Wd = pl.dims.w, Hd = pl.dims.h;
  const x0 = X0 - Wd / 2, x1 = X0 + Wd / 2;
  const items = [];
  const accent = r.pick(['#d2483f', '#2e7d4f', '#e3a32b', '#2f5d8a', c.pal.a1]);
  const ex = X0 + r.range(-0.15, 0.15) * Wd;
  items.push({ z: Z0, f: withMirror(c, sc, () => {
    c.foot('Supermarkt', X0, Y, Z0);
    shadowBox(c, x0, x1, Z0, Z0 + 30, Hd, Y);
    let s = solid(c, x0, x1, Y, Y + Hd, Z0, Z0 + 30, '#e6e2da', { face: (nm, F, w, h, nv, Z) => {
      if (nm !== 'front') return '';
      let f = P(F.q(0, h - 1.6, w, h), c.air(c.shade(accent, nv), Z));
      // Glasfront mit Regalen dahinter
      const g0 = ex - x0 - 9, g1 = ex - x0 + 9;
      f += P(F.q(g0, 0.1, g1, 3.3), c.air(c.T.night || c.T.lamps ? '#f4e0b0' : '#c8d4dc', Z, 0.6));
      let sh = '';
      const shr = r.fork('regal');
      for (let x = g0 + 0.4; x < g1 - 0.6; x += 1.3) for (let y = 0.4; y < 2.0; y += 0.55) sh += F.q(x, y, x + 1.0, y + 0.35);
      f += P(sh, c.air(shr.pick(['#c86a4a', '#e3a32b', '#6aa84f', '#3a7ab8']), Z, 0.7), O(0.55));
      let m = '';
      for (let x = g0; x <= g1; x += 2.25) m += F.q(x - 0.04, 0.1, x + 0.04, 3.3);
      f += P(m + F.q(g0, 3.2, g1, 3.35), c.air('#5a606a', Z, 0.7));
      // Werbefelder (Farbblöcke, keine Marke) und Schriftzug „Markt“
      const blk = ['#d2483f', '#e3a32b', '#6aa84f', '#3a7ab8'];
      blk.forEach((bc, i) => { f += P(F.q(g1 + 1.2 + i * 1.6, 1.0, g1 + 2.5 + i * 1.6, 2.6), c.air(bc, Z, 0.6)); });
      return f;
    } });
    s += textAt(c, ex, Y + Hd - 1.15, Z0 - 0.02, 1.05, 'MARKT', '#ffffff', { ls: '.15em' });
    s += door(c, ex, Y, Z0 - 0.03, 2.4, { lit: true });
    // Vordach über dem Eingang auf zwei Stützen
    s += solid(c, ex - 5, ex + 5, Y + 3.5, Y + 3.8, Z0 - 3, Z0, '#d0d2d4');
    shadowBox(c, ex - 5, ex + 5, Z0 - 3, Z0, 0.3, Y + 3.5);
    for (const sd of [-1, 1]) { const xx = ex + sd * 4.6; c.foot('Vordachstütze', xx, Y, Z0 - 2.8); s += rq(c, xx - 0.08, Y, xx + 0.08, Y + 3.5, Z0 - 2.8, c.air('#5a606a', Z0, 0.7)); }
    return s;
  }, Y, Z0) });
  // Wagenunterstand mit ineinandergeschobenen Wagen
  const ux = ex + (pl.x < c.W / 2 ? 1 : -1) * 9.5, uz = Z0 - 4;
  items.push({ z: uz, f: () => {
    let s = '';
    for (const xx of [ux - 3, ux + 3]) { c.foot('Unterstand', xx, Y, uz); s += rq(c, xx - 0.06, Y, xx + 0.06, Y + 2.3, uz, c.air('#5a606a', uz, 0.7)); }
    for (let i = 0; i < 6; i++) s += cart(c, ux - 2.2 + i * 0.32, uz + 0.4, 1, {});
    s += solid(c, ux - 3.3, ux + 3.3, Y + 2.3, Y + 2.45, uz - 0.2, uz + 1.6, accent);
    shadowBox(c, ux - 3.3, ux + 3.3, uz - 0.2, uz + 1.6, 0.15, Y + 2.3);
    return s;
  } });
  // Parkplatz: Markierungen, Autos
  const pr = r.fork('park');
  const ground = (() => {
    let d = '';
    for (let x = x0 - 6; x < x1 + 6; x += 2.6) d += dq([c.p(x, Y, Z0 - 13), c.p(x + 0.12, Y, Z0 - 13), c.p(x + 0.12, Y, Z0 - 8), c.p(x, Y, Z0 - 8)]);
    return P(d, c.air('#f0ede4', Z0), O(c.T.snow ? 0.2 : 0.7));
  })();
  for (let i = 0; i < 3; i++) { const X = x0 + 2 + pr.range(0, Wd - 4), Z = Z0 - 10.5; if (Math.abs(X - ex) > 4) items.push({ z: Z, f: () => car(c, X, Z, pr.sign(), pr.pick(['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40', '#9aa2ac', c.pal.a1]), pr) }); }
  // vorn: Kundin bzw. Kunde schiebt einen Wagen, daneben ein abgestellter Wagen (echte Größe: 1 m)
  const zn = Math.max(sc.zNear ?? 0, 7.5, (c.f * (c.camY - Y)) / (c.H - c.hz - 30)) + 0.5;
  const sd = pl.x < c.W / 2 ? -1 : 1, Xn = X0 * (zn / Z0) + sd * r.range(1.5, 3.5);
  const goods = r.pick(['#e3a32b', '#6aa84f', '#c86a4a', '#3a7ab8']);
  const hr = r.fork('kunde');
  items.push({ z: zn, f: () => {
    const dir = -sd;
    let s = cart(c, Xn + dir * 0.75, zn, dir, { goods });
    // Hände am Griff (Griff 1,0 m hoch, 0,52 m hinter der Korbmitte)
    const hm = hr.range(1.62, 1.8), u = (m) => (m / hm) * 100, gx = dir * (0.75 - 0.52);
    const hx = (gx / hm) * 100;
    s += standing(c, Xn, zn + 0.05, hr, { hm, hands: [[hx - 2, u(1.0)], [hx + 2, u(1.0)]], dir, step: 0.3, back: false });
    return s;
  } });
  items.push({ z: zn + 2.2, f: () => cart(c, Xn - sd * 3.2, zn + 2.2, sd, {}) });
  return { items, ground, people: 2, keep: (X, Z) => Z > zn + 3 || Math.abs(X - Xn) > 2.5 };
}

// ================================================================================================ Schaufenster
function shopItems(c, p, pl, r, sc) {
  const X0 = pl.X, Z0 = pl.Z, Y = pl.Y, Wd = pl.dims.w, Hd = pl.dims.h;
  const x0 = X0 - Wd / 2, x1 = X0 + Wd / 2;
  const col = r.pick(['#e9d8b4', '#dcb08a', '#e6d09a', '#d9c6b0', '#efe3c9', '#c9b8a8']);
  const acc = r.pick(['#8c2f2f', '#2f5d4a', '#2f4a6a', '#6a3a5a', c.pal.a1]);
  const items = [];
  const wins = [[x0 + 1.2, X0 - 1.0], [X0 + 1.0, x1 - 1.2]];
  const dir = p.cue?.arrow ?? (p.mood > 0.15 ? 'up' : p.mood < -0.15 ? 'down' : null);
  items.push({ z: Z0, f: withMirror(c, sc, () => {
    c.foot('Geschäftshaus', X0, Y, Z0);
    shadowBox(c, x0, x1, Z0, Z0 + 14, Hd, Y);
    const wr = r.fork('f');
    let s = solid(c, x0, x1, Y, Y + Hd, Z0, Z0 + 14, col, { face: (nm, F, w, h, nv, Z) => (nm === 'front' ? grid(c, x0 + 0.8, x1 - 0.8, Y + 5.2, Y + Hd - 1, Z0, wr, { dx: 2.8, dy: 3.3, ww: 1.3, wh: 1.9 }) + P(F.q(0, h - 0.8, w, h), c.air(darken(col, 0.15), Z)) : '') });
    // Ladenzone: dunkler Rahmen, Schild, zwei Schaufenster, Tür
    s += rq(c, x0 + 0.5, Y, x1 - 0.5, Y + 4.4, Z0 - 0.02, c.air(c.shade(acc, [0, 0, -1]), Z0));
    s += rq(c, x0 + 1.2, Y + 3.5, x1 - 1.2, Y + 4.2, Z0 - 0.03, c.air('#f4efe2', Z0, 0.7));
    s += textAt(c, X0, Y + 3.66, Z0 - 0.04, 0.5, r.pick(['MODE', 'WAREN', 'HAUSHALT', 'TECHNIK', 'SCHUHE']), c.air(acc, Z0, 0.5), { ls: '.25em' });
    const lit2 = c.T.night || c.T.lamps;
    const gr = r.fork('ware');
    for (const [a, b] of wins) {
      s += rq(c, a, Y + 0.5, b, Y + 3.1, Z0 - 0.03, c.air(lit2 ? '#f6e2b4' : '#dde4e8', Z0, 0.6));
      // Regalböden mit Ware, Preisschilder (Prozent bei Rabatt, sonst schlichte Schilder)
      for (const yy of [0.9, 1.75, 2.5]) {
        s += rq(c, a + 0.1, Y + yy - 0.06, b - 0.1, Y + yy, Z0 - 0.04, c.air('#7a6a5a', Z0, 0.6));
        for (let x = a + 0.25; x < b - 0.5; x += gr.range(0.45, 0.8)) {
          const ww = gr.range(0.25, 0.42), hh = gr.range(0.22, 0.5);
          s += rq(c, x, Y + yy, x + ww, Y + yy + hh, Z0 - 0.045, c.air(gr.pick(['#c86a4a', '#e3a32b', '#6aa84f', '#3a7ab8', '#f2efe6', '#7a4a8a', acc]), Z0, 0.6));
        }
      }
      // Preisschild groß im Fenster
      const tx = a + (b - a) * gr.range(0.55, 0.75), ty = Y + 2.2;
      const tag = c.p(tx, ty, Z0 - 0.05), ts = c.sx(0.62, Z0);
      s += `<path d="M${n(tag[0] - ts / 2)} ${n(tag[1] - ts * 0.35)}h${n(ts)}v${n(ts * 0.7)}h${n(-ts)}z" fill="${dir === 'down' || p.mood < -0.15 ? '#d2483f' : '#e3a32b'}"/>` + textAt(c, tx, ty - 0.1, Z0 - 0.06, 0.32, dir === 'up' ? '+%' : '%', '#ffffff');
      // Spiegelung im Glas
      s += P(dq([c.p(a, Y + 3.1, Z0 - 0.05), c.p(a + (b - a) * 0.3, Y + 3.1, Z0 - 0.05), c.p(a + (b - a) * 0.1, Y + 0.5, Z0 - 0.05), c.p(a, Y + 0.5, Z0 - 0.05)]), '#ffffff', O(0.12));
      s += Ln(rqd(c, a, Y + 0.5, b, Y + 3.1, Z0 - 0.05), c.air('#2a2c30', Z0, 0.6), Math.max(0.6, c.sx(0.06, Z0)));
    }
    s += door(c, X0, Y, Z0 - 0.04, 1.1, { lit: true });
    for (const [a, b] of wins) s += awning(c, a - 0.2, b + 0.2, Z0 - 0.05, Y + 3.45, 1.5, 0.6, acc);
    if (lit2) { const q = c.p(X0, Y, Z0 - 0.5); s += E(q[0], q[1], c.sx(Wd * 0.45, Z0), c.sx(1.2, Z0), c.rg([[0, '#ffd690', 0.3], [1, '#ffd690', 0]])); c.lights.push([q[0], c.p(X0, Y + 2, Z0)[1], q[1], '#ffd690']); }
    return s;
  }, Y, Z0) });
  // Kundschaft vor dem Fenster (von hinten)
  const kr = r.fork('kunden');
  const nk = kr.int(1, 3);
  for (let i = 0; i < nk; i++) {
    const [a, b] = wins[i % 2], X = kr.range(a + 0.4, b - 0.4), Z = Z0 - kr.range(1.1, 2.2);
    items.push({ z: Z, f: () => standing(c, X, Z, kr.fork(`k${i}`), { back: true, hands: kr.chance(0.4) ? [[-10, 52], [8, 72]] : undefined, bag: true }) });
  }
  return { items, people: 1 };
}

// ================================================================================================ Pakete vor der Haustür
/** Reihenhauszeile mit Hauseingang, Paketstapel auf der Stufe, Lieferwagen mit offener Seitentür, Bote mit Sackkarre */
function parcelItems(c, p, pl, r, sc) {
  const X0 = pl.X, Z0 = pl.Z, Y = pl.Y, Wd = pl.dims.w, Hd = pl.dims.h;
  const items = [];
  const hw = Wd / 3;
  const cols = r.shuffle(['#b5654a', '#d9c6a4', '#8f5a44', '#e3d6bd', '#a96e52']);
  for (let i = 0; i < 3; i++) {
    const a = X0 - Wd / 2 + i * hw, b = a + hw, col = cols[i % cols.length], h = Hd - (i === 1 ? 0 : r.range(0, 1.2)), mid = (a + b) / 2;
    items.push({ z: Z0 + 0.01 * i, f: withMirror(c, sc, () => {
      if (i === 1) c.foot('Reihenhaus', mid, Y, Z0);
      shadowBox(c, a, b, Z0, Z0 + 10, h, Y);
      const wr = r.fork(`h${i}`);
      let s = solid(c, a, b, Y, Y + h, Z0, Z0 + 10, col, { face: (nm, F, w, hh, nv, Z) => (nm === 'front' ? grid(c, a + 0.6, b - 0.6, Y + 3.4, Y + h - 0.8, Z0, wr, { dx: 2.3, dy: 3.0, ww: 1.2, wh: 1.6 }) + P(F.q(0, hh - 0.5, w, hh), c.air(darken(col, 0.18), Z)) + P(F.q(0, 0, w, 0.6), c.air(darken(col, 0.25), Z)) : '') });
      // Ziegelfugen (nur nah genug)
      if (c.sx(0.25, Z0) > 1.6) {
        let d = '';
        for (let y = Y + 0.6; y < Y + h - 0.5; y += 0.42) { const q0 = c.p(a, y, Z0 - 0.005), q1 = c.p(b, y, Z0 - 0.005); d += `M${n(q0[0])} ${n(q0[1])}H${n(q1[0])}`; }
        s += Ln(d, darken(col, 0.12), 0.5, O(0.35));
      }
      // Erdgeschoss: Tür (Mitte des Hauses) und ein breites Fenster
      const dx = i === 1 ? X0 : mid + (i === 0 ? 1.2 : -1.2), wx = i === 1 ? X0 + 2.2 : mid + (i === 0 ? -1.3 : 1.3);
      s += rq(c, wx - 0.9, Y + 0.9, wx + 0.9, Y + 2.5, Z0 - 0.02, c.air(c.T.night || c.T.lamps ? '#f3d49a' : mix('#2a3550', c.T.sky[2], 0.4), Z0, 0.7));
      s += Ln(rqd(c, wx - 0.9, Y + 0.9, wx + 0.9, Y + 2.5, Z0 - 0.025), c.air('#f2efe6', Z0, 0.6), Math.max(0.6, c.sx(0.07, Z0)));
      s += rq(c, wx - 1.0, Y + 0.78, wx + 1.0, Y + 0.9, Z0 - 0.04, c.air('#e8e2d6', Z0, 0.7));
      // Blumenkasten
      s += rq(c, wx - 0.85, Y + 0.9, wx + 0.85, Y + 1.15, Z0 - 0.12, c.air('#6a4a32', Z0, 0.7));
      const fl = r.fork(`fl${i}`);
      for (let k = 0; k < 7; k++) { const q = c.p(wx - 0.75 + k * 0.25, Y + 1.25, Z0 - 0.12); s += C(q[0], q[1], Math.max(0.8, c.sx(0.13, Z0)), c.air(fl.pick(['#4f8a3c', '#d2483f', '#e3a32b', '#f2efe6', '#5f9a4a']), Z0, 0.6)); }
      s += door(c, dx, Y + 0.45, Z0 - 0.03, 1.0, { glass: false, col: wr.pick(['#2f5d4a', '#2f4a6a', '#7a2f2f', '#3a3d44', '#c9a24a']), h: 2.1 });
      s += steps(c, dx - 0.8, dx + 0.8, Z0, Y, 0.45, 3, '#b9b2a6');
      // Hausnummer, Klingel, Briefkasten, Wandleuchte
      s += rq(c, dx + 0.62, Y + 2.1, dx + 0.92, Y + 2.4, Z0 - 0.04, c.air('#2a3550', Z0, 0.6)) + textAt(c, dx + 0.77, Y + 2.17, Z0 - 0.05, 0.2, String(11 + i * 2), '#ffffff');
      s += rq(c, dx + 0.62, Y + 1.3, dx + 0.82, Y + 1.6, Z0 - 0.04, c.air('#c9c4b8', Z0, 0.6));
      s += rq(c, dx - 1.05, Y + 1.1, dx - 0.65, Y + 1.5, Z0 - 0.1, c.air(wr.pick(['#3a3d44', '#b8413c', '#2f4a6a']), Z0, 0.6));
      const lq = c.p(dx, Y + 2.85, Z0 - 0.06);
      s += C(lq[0], lq[1], Math.max(1, c.sx(0.12, Z0)), c.T.lamps ? '#ffe2a6' : c.air('#e8e2d6', Z0, 0.6));
      if (c.T.lamps) { s += glow({ ...c, L: 3 }, lq[0], lq[1], c.sx(1.4, Z0), '#ffd690', '#fff2c0', 0.7); c.lights.push([lq[0], lq[1], c.p(dx, Y, Z0)[1], '#ffd690']); }
      // Vordach über der Tür
      s += awning(c, dx - 0.8, dx + 0.8, Z0 - 0.04, Y + 2.95, 0.7, 0.15, '#3a3d44', false);
      return s;
    }, Y, Z0) });
  }
  // Gehweg und Bordstein
  const zc = Z0 - 4.2;
  items.push({ z: Z0 - 0.02, f: () => {
    let s = '';
    const a = c.p(X0 - Wd, Y + 0.002, Z0), b = c.p(X0 + Wd, Y + 0.002, Z0), d0 = c.p(X0 + Wd, Y + 0.002, zc), e = c.p(X0 - Wd, Y + 0.002, zc);
    s += P(dq([a, b, d0, e]), c.air('#bdb6aa', Z0, 0.8), O(0.75));
    let d = '';
    for (let x = X0 - Wd; x <= X0 + Wd; x += 1.5) { const q0 = c.p(x, Y, Z0), q1 = c.p(x, Y, zc); d += `M${n(q0[0])} ${n(q0[1])}L${n(q1[0])} ${n(q1[1])}`; }
    for (let z = zc + 1.5; z < Z0; z += 1.5) { const q0 = c.p(X0 - Wd, Y, z), q1 = c.p(X0 + Wd, Y, z); d += `M${n(q0[0])} ${n(q0[1])}H${n(q1[0])}`; }
    s += Ln(d, c.air('#8e887e', Z0, 0.8), 0.5, O(0.4));
    s += rq(c, X0 - Wd, Y, X0 + Wd, Y + 0.14, zc, c.air('#d8d2c6', zc, 0.7));
    return s;
  } });
  const vr = r.fork('van'), vX = X0 + (vr.chance(0.5) ? 1 : -1) * Wd * 0.3, vZ = zc - 1.9, dir = vX > X0 ? -1 : 1;
  // Wohnstraße davor: Asphalt mit Mittellinie, Gully, gegenüber ein parkendes Auto
  const zs = Math.max(1.6, zc - 9);
  items.push({ z: zc - 0.01, f: () => {
    const fz = (z) => ((c.W / 2 + 60) * z) / c.f;
    let s = P(dq([c.p(-fz(zc) + X0, Y, zc), c.p(fz(zc) + X0, Y, zc), c.p(fz(zs) + X0, Y, zs), c.p(-fz(zs) + X0, Y, zs)]), c.air(c.T.snow ? '#d8dde2' : '#5a5e66', zc, 0.7), O(0.85));
    let d = '';
    const zm = (zc + zs) / 2;
    for (let x = X0 - fz(zm); x < X0 + fz(zm); x += 3) { const q0 = c.p(x, Y, zm), q1 = c.p(x + 1.5, Y, zm); d += `M${n(q0[0])} ${n(q0[1])}H${n(q1[0])}`; }
    s += Ln(d, c.air('#f2efe6', zm, 0.6), Math.max(0.6, c.sx(0.12, zm)), O(0.8));
    const g = c.p(X0 - 3, Y, zc - 0.4), gw = c.sx(0.5, zc);
    s += R(g[0] - gw / 2, g[1] - gw * 0.12, gw, gw * 0.24, '#2a2c30', O(0.8));
    if (c.T.wx === 'rain' || c.T.wx === 'storm') s += P(dq([c.p(X0 - fz(zc), Y, zc - 0.3), c.p(X0 + fz(zc), Y, zc - 0.3), c.p(X0 + fz(zc), Y, zc - 2.5), c.p(X0 - fz(zc), Y, zc - 2.5)]), '#c8d4e4', O(0.12));
    return s;
  } });
  const cr2 = r.fork('auto'), cX = X0 + (vX > X0 ? -1 : 1) * Wd * cr2.range(0.22, 0.32), cZ = zc - 3.4;
  items.push({ z: cZ, f: () => car(c, cX, cZ, vX > X0 ? 1 : -1, cr2.pick(['#2f4a6a', '#8c2f2f', '#c9c4b8', '#3a3d44', '#5f7a4a']), cr2) });
  // Paketstapel auf und vor der Stufe
  const pr = r.fork('pakete');
  const card = ['#c49a62', '#b48a56', '#d6ae74', '#a87c4a'];
  const pk = [[-0.55, 0.62, 0.5, 0.55], [0.05, 0.5, 0.42, 0.45], [0.55, 0.42, 0.35, 0.4], [-0.3, 0.35, 0.3, 0.3]];
  pk.forEach(([ox, w, h, dd], k) => {
    const X = X0 + ox, Z = Z0 - 1.25 - (k === 3 ? 0.55 : 0);
    items.push({ z: Z - 0.01 * k, f: () => {
      let s = crate(c, X, Z, w, h, dd, card[k % 4]);
      const q = c.p(X - w * 0.3, Y + h * 0.6, Z - 0.01);
      const lw = c.sx(w * 0.28, Z);
      if (lw > 2) s += R(q[0], q[1], lw, lw * 0.6, '#f4f1ea', O(0.95));
      return s;
    } });
  });
  // Oben auf dem großen Paket ein kleines
  items.push({ z: Z0 - 1.26, f: () => solid(c, X0 - 0.73, X0 - 0.37, Y + 0.5, Y + 0.76, Z0 - 1.2, Z0 - 0.9, '#d6ae74', { top: '#e4c08a', snow: false }) });
  // Lieferwagen am Bordstein (Seitenansicht), Schriftzug erfunden
  const vcol = vr.pick(['#e8e6e0', '#d9b23a', '#2f6e5e', '#b8413c']);
  items.push({ z: vZ, f: () => {
    const Yv = c.ground(vX, vZ);
    c.foot('Lieferwagen', vX, Yv, vZ);
    c.dim('Lieferwagen', vX, Yv, vZ, Yv + 2.7);
    const L = 5.8, x0 = vX - L / 2, x1 = vX + L / 2;
    shadowBox(c, x0, x1, vZ, vZ + 2.0, 2.7, Yv, 0.45);
    const cab0 = dir > 0 ? x1 - 1.5 : x0, cab1 = cab0 + 1.5;
    let s = solid(c, x0, x1, Yv + 0.35, Yv + 2.7, vZ, vZ + 2.0, vcol, { top: lighten(vcol, 0.1), snow: false });
    s += rq(c, dir > 0 ? cab0 + 0.25 : cab0 + 0.15, Yv + 1.55, dir > 0 ? cab1 - 0.15 : cab1 - 0.25, Yv + 2.4, vZ - 0.01, c.air(mix('#2a3550', c.T.sky[2], 0.3), vZ, 0.7));
    // offene Schiebetür mit Paketen im Laderaum
    const sd0 = dir > 0 ? cab0 - 1.5 : cab1 + 0.1, sd1 = sd0 + 1.4;
    s += rq(c, sd0, Yv + 0.45, sd1, Yv + 2.4, vZ - 0.01, c.air('#2a2622', vZ, 0.7));
    for (let k = 0; k < 5; k++) s += rq(c, sd0 + 0.1 + (k % 3) * 0.42, Yv + 0.5 + Math.floor(k / 3) * 0.4, sd0 + 0.48 + (k % 3) * 0.42, Yv + 0.86 + Math.floor(k / 3) * 0.4, vZ - 0.012, c.air(card[k % 4], vZ, 0.7));
    const ta = dir > 0 ? x0 + 0.3 : cab1 + 1.7, tb = dir > 0 ? sd0 - 0.2 : x1 - 0.3;
    if (tb - ta > 1) {
      s += rq(c, ta, Yv + 1.2, tb, Yv + 1.65, vZ - 0.012, c.air(vcol === '#e8e6e0' ? '#c0392b' : '#f4f1ea', vZ, 0.7));
      s += textAt(c, (ta + tb) / 2, Yv + 1.28, vZ - 0.014, 0.3, 'PAKETFIX', vcol === '#e8e6e0' ? '#ffffff' : '#2a2c30', { ls: '.12em' });
    }
    s += rq(c, x0 + 0.2, Yv + 0.25, x1 - 0.2, Yv + 0.45, vZ - 0.01, c.air('#2a2c30', vZ, 0.7));
    const wr2 = Math.max(1, c.sx(0.36, vZ));
    for (const wx of [x0 + 1.0, x1 - 1.0]) { const q = c.p(wx, Yv + 0.36, vZ - 0.02); s += C(q[0], q[1], wr2, '#1a1a1e') + C(q[0], q[1], wr2 * 0.45, c.air('#9aa0a8', vZ, 0.6)); }
    const hq = c.p(dir > 0 ? x1 : x0, Yv + 0.9, vZ - 0.02);
    s += C(hq[0], hq[1], Math.max(1, c.sx(0.12, vZ)), '#ff9a3a');
    if (c.T.lamps) { s += glow({ ...c, L: 3 }, hq[0], hq[1], c.sx(1.2, vZ), '#fff2c0', '#ffffff', 0.8); }
    if (c.mirror == null && c.hooks.length < 150) c.hooks.push({ t: 'led', x: hq[0], y: hq[1], r: Math.max(2, c.sx(0.3, vZ)), col: '#ff9a3a' });
    return s;
  } });
  // Bote mit Sackkarre zwischen Wagen und Tür
  const bX = (vX + X0) / 2 + (dir > 0 ? 0.6 : -0.6), bZ = zc + 0.6;
  items.push({ z: bZ, f: () => {
    const Yb = c.ground(bX + 0.6 * dir, bZ);
    let s = '';
    const kx = bX - 0.6 * dir;
    s += crate(c, kx, bZ - 0.2, 0.5, 0.4, 0.4, '#c49a62') + solid(c, kx - 0.21, kx + 0.21, Yb + 0.4, Yb + 0.74, bZ - 0.2, bZ + 0.16, '#b48a56', { top: '#c49a62', snow: false });
    const a = c.p(kx - 0.3 * dir, Yb + 1.25, bZ - 0.25), b = c.p(kx - 0.3 * dir, Yb, bZ - 0.25);
    s += Ln(`M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`, '#3a3d44', Math.max(0.8, c.sx(0.05, bZ)));
    s += C(b[0], b[1], Math.max(1, c.sx(0.13, bZ)), '#1a1a1e');
    s += standing(c, bX + 0.2 * dir, bZ, r.fork('bote'), { hands: [[-20, 40], [10, 40]] });
    return s;
  } });
  // Laterne und Kübelpflanze
  items.push({ z: zc + 0.4, f: () => lamp(c, X0 - dir * Wd * 0.42, zc + 0.4, dir) });
  items.push({ z: Z0 - 0.9, f: () => planterPot(c, X0 + 1.4, Z0 - 0.9, r.fork('pot')) });
  return { items, people: 2 };
}

/** Kübel mit Buchskugel neben der Haustür */
function planterPot(c, X, Z, r) {
  const Y = c.ground(X, Z);
  c.foot('Kübel', X, Y, Z);
  let s = solid(c, X - 0.25, X + 0.25, Y, Y + 0.45, Z, Z + 0.5, '#6a6e76', { snow: false });
  const q = c.p(X, Y + 0.75, Z + 0.25);
  const rr = c.sx(0.36, Z);
  s += C(q[0], q[1], rr, c.air(c.shade('#4f8a3c', [0, 0, -1]), Z, 0.7)) + C(q[0] - rr * 0.25, q[1] - rr * 0.25, rr * 0.55, c.air('#6aa84f', Z, 0.6), O(0.8));
  return s;
}

// ================================================================================================ Proteste
function speakerItems(c, p, pl, r, sc) {
  const X0 = pl.X, Z0 = pl.Z, Y = pl.Y;
  const items = [];
  const slogan = p.cue?.slogan ?? null;
  // Rednerin auf einer Kiste mit Megafon, dahinter Transparent mit zwei Trägern
  items.push({ z: Z0, f: () => {
    const Yg = c.ground(X0, Z0);
    c.foot('Kiste', X0, Yg, Z0);
    shadowBox(c, X0 - 0.5, X0 + 0.5, Z0 - 0.35, Z0 + 0.35, 0.6, Yg);
    let s = solid(c, X0 - 0.5, X0 + 0.5, Yg, Yg + 0.6, Z0 - 0.35, Z0 + 0.35, '#8a6a48', { top: '#a8865e', snow: false });
    const rr = r.fork('rednerin'), hm = rr.range(1.66, 1.8), u = (m) => (m / hm) * 100, dir = pl.x < c.W / 2 ? 1 : -1;
    const [x, y] = c.p(X0, Yg + 0.6, Z0), h = c.sx(hm, Z0);
    c.dim('Mensch', X0, Yg + 0.6, Z0, Yg + 0.6 + hm);
    const f = outfit(c, rr, Z0, { coat: rr.pick(['#c0392b', '#2f5d8a', '#3a7a5a', '#d08a2a']) });
    // Megafon an den Mund: Hand vor dem Kinn, Trichter nach vorn
    const mx = dir * 10, my = u(1.48);
    s += figure(c, x, y, h, { ...f, dir, hands: [[mx - dir * 1, my], [-dir * 9, u(1.5) + 6]], lit: c.side, rim: c.T.sunCol ?? '#f4f6fa', step: 0.5 });
    const ms = h / 100, mxp = x + mx * ms, myp = y - (my + 2) * ms, L = c.sx(0.36, Z0), r0 = c.sx(0.05, Z0), r1 = c.sx(0.15, Z0);
    s += P(`M${n(mxp)} ${n(myp - r0)}L${n(mxp + dir * L)} ${n(myp - r1)}V${n(myp + r1)}L${n(mxp)} ${n(myp + r0)}z`, '#f2efe6') + E(mxp + dir * L, myp, r1 * 0.3, r1, '#c0392b');
    c.dim('Megafon', X0, Yg + 2.0, Z0, Yg + 2.0 + 0.3);
    return s;
  } });
  if (slogan) {
    // Transparentgruppe seitlich versetzt hinter der Rednerin, damit der Spruch frei lesbar bleibt
    const bz = Z0 + 3.2, bd = pl.x < c.W / 2 ? 1 : -1;
    for (const it of protest(c, X0 + bd * 3.6, bz, 6, 1.2, r.fork('hinten'), { banner: r.pick(BANNER), slogan, signs: 0.2 })) items.push(it);
  }
  // Zuhörende seitlich vor der Kiste (von hinten bzw. halb seitlich), einige mit Schildern; Sicht auf die Rednerin bleibt frei
  const lr = r.fork('zuhoerer');
  for (let i = 0; i < 6; i++) {
    const sd = i % 2 ? 1 : -1, Z = Z0 - lr.range(0.6, 2.6), X = X0 + sd * lr.range(1.6, 4.5);
    const sign = lr.chance(0.25);
    items.push({ z: Z, f: () => {
      const rr = lr.fork(`z${i}`);
      return standing(c, X, Z, rr, { back: rr.chance(0.6), dir: -sd, hands: rr.chance(0.25) ? [[-11, 50], [9, 118]] : undefined });
    } });
  }
  if (!slogan) for (const it of protest(c, X0, Z0 + 4.5, 9, 1.4, r.fork('hinten2'), { signs: 0.6 })) items.push(it);
  const bx = X0 + (pl.x < c.W / 2 ? 1 : -1) * 3.6;
  return { items, slogan: !!slogan, people: 1, keep: (X, Z) => (Math.abs(X - X0) > 3 || Z > Z0 + 4) && (!slogan || Math.abs(X - bx) > 5 || Z > Z0 + 9 || Z < Z0 - 3) };
}

function crowdItems(c, p, pl, r, sc, o = {}) {
  const X0 = pl.X, Z0 = pl.Z, Wd = pl.dims.w;
  const items = protest(c, X0, Z0, Wd, pl.dims.d, r.fork('menge'), { banner: o.banner === false ? null : r.pick(BANNER), slogan: p.cue?.slogan ?? null, signs: o.signs ?? 0.3, dir: o.dir ?? 0 });
  return { items, slogan: !!p.cue?.slogan, people: 1, keep: (X, Z) => Math.abs(X - X0) > Wd / 2 + 1 || Z < Z0 - 1 || Z > Z0 + pl.dims.d + 1 };
}

// ================================================================================================ Jobbörse
function jobItems(c, p, pl, r, sc) {
  const X0 = pl.X, Z0 = pl.Z, Y = pl.Y, Wd = pl.dims.w, Hd = pl.dims.h;
  const x0 = X0 - Wd / 2, x1 = X0 + Wd / 2, dx = X0 + Wd * 0.12;
  const items = [{ z: Z0, f: withMirror(c, sc, () => {
    let s = office(c, { x0, x1, z0: Z0, z1: Z0 + 16, h: Hd, kind: 'stein', Y }, r.fork('amt'), { lobby: 0 });
    s += solid(c, dx - 2.2, dx + 2.2, Y + 2.8, Y + 3.05, Z0 - 1.6, Z0, '#5a606a');
    s += door(c, dx, Y, Z0 - 0.02, 1.8, { lit: true });
    s += rq(c, dx - 2.2, Y + 3.15, dx + 2.2, Y + 3.85, Z0 - 0.02, '#2f5d8a') + textAt(c, dx, Y + 3.32, Z0 - 0.03, 0.46, 'JOBBÖRSE', '#ffffff', { ls: '.12em' });
    return s;
  }, Y, Z0) }];
  // Schlange der Wartenden: von der Tür schräg zur Kamera hin (die Hinteren stehen näher, damit man sie erkennt)
  const qr = r.fork('schlange');
  const k = qr.int(6, 9), sd = dx > 0 ? -1 : 1;
  const qx = (i) => dx + sd * (0.9 + i * 0.55), qz = (i) => Z0 - 1.0 - i * 1.25;
  for (let i = 0; i < k; i++) {
    const X = qx(i) + qr.range(-0.15, 0.15), Z = qz(i) + qr.range(-0.2, 0.2);
    items.push({ z: Z, f: () => standing(c, X, Z, qr.fork(`w${i}`), { dir: -sd, back: qr.chance(0.35), step: 0.5, hands: qr.chance(0.3) ? [[-6, 66], [6, 66]] : undefined }) });
  }
  // Aushangtafel mit Zetteln auf zwei Pfosten auf der anderen Seite der Tür (frei stehend, Füße im Boden)
  const bz = Z0 - 2.6, bx0 = dx - sd * 3.2 - (sd > 0 ? 2.6 : 0), bx1 = bx0 + 2.6, by0 = Y + 1.0, by1 = Y + 2.3;
  items.push({ z: bz, f: () => {
    let s = '';
    for (const xx of [bx0 + 0.25, bx1 - 0.25]) { c.foot('Tafelpfosten', xx, Y, bz); s += solid(c, xx - 0.05, xx + 0.05, Y, by1, bz + 0.02, bz + 0.12, '#5a4a3a'); }
    shadowBox(c, bx0, bx1, bz, bz + 0.1, by1 - by0, by0, 0.2);
    s += solid(c, bx0 - 0.08, bx1 + 0.08, by0 - 0.08, by1 + 0.08, bz - 0.06, bz, c.air('#6a4a32', bz, 0.6)) + rq(c, bx0, by0, bx1, by1, bz - 0.07, c.air('#c8a878', bz, 0.6));
    const zr = r.fork('zettel');
    let d = '';
    for (let i = 0; i < 12; i++) { const x = zr.range(bx0 + 0.08, bx1 - 0.36), y = zr.range(by0 + 0.08, by1 - 0.4); d += rqd(c, x, y, x + 0.26, y + 0.34, bz - 0.08); }
    return s + P(d, '#f8f6ee');
  } });
  return { items, people: 1, keep: (X, Z) => Math.abs(X - dx) > 8 || Z > Z0 };
}

// ================================================================================================ Verzeichnis
/** Breite, Höhe, Tiefe (m) und Bau je Motiv; frac: Anteil der Bildbreite; tf: Lage des Fußes je Ausschnitt */
const LOWCAM = { wide: 0.16, close: 0.2, low: 0.08, high: 0.4 };
export const V3M = {
  'boerse:bankfassade': { dims: { w: 38, h: 19, d: 30 }, frac: 1.1, tf: LOWCAM, center: true, build: (c, p, pl, r, sc) => ({ items: portalItems(c, p, pl, r, sc, { text: 'ZENTRALBANK', emblem: '#2f5d8a' }), people: 4 }) },
  'politik:ministerium': { dims: { w: 36, h: 18, d: 30 }, frac: 1.1, tf: LOWCAM, center: true, build: (c, p, pl, r, sc) => ({ items: portalItems(c, p, pl, r, sc, { text: 'MINISTERIUM', emblem: '#8c2f2f' }), people: 4 }) },
  'politik:parlament': { dims: { w: 44, h: 29, d: 30 }, frac: 1.1, tf: LOWCAM, center: true, build: (c, p, pl, r, sc) => ({ items: portalItems(c, p, pl, r, sc, { text: 'PARLAMENT', dome: true, emblem: '#2f5d8a' }), people: 4 }) },
  'proteste:parlamentsdemo': { dims: { w: 11, h: 2.5, d: 3.5 }, frac: 1.3, tf: { wide: 0.5, close: 0.55, low: 0.35, high: 0.6 }, center: true, fit: false,
    build(c, p, pl, r, sc) {
      // Parlament hinten (eigene Lage), Menge davor zur Kamera
      const Zp = pl.Z + 34, Xp = pl.X, pp = { ...pl, X: Xp, Z: Zp, dims: { w: 44, h: 29, d: 30 } };
      const res = crowdItems(c, p, pl, r, sc, { signs: 0.3 });
      res.items.push({ z: Zp, f: withMirror(c, sc, portal(c, p, pp, r.fork('parl'), { text: 'PARLAMENT', dome: true }), pl.Y, Zp) });
      return res;
    }, pre(c, p, pl) { pl.d = 36; } },
  'firmen:glasturm': { dims: { w: 34, h: 64, d: 30 }, fit: false, tf: LOWCAM, build: (c, p, pl, r, sc) => hqItems(c, p, pl, r, sc, 'turm') },
  'firmen:bankturm': { dims: { w: 36, h: 58, d: 30 }, fit: false, tf: LOWCAM, build: (c, p, pl, r, sc) => hqItems(c, p, pl, r, sc, 'bankturm') },
  'firmen:handelshaus': { dims: { w: 44, h: 19, d: 18 }, tf: LOWCAM, build: (c, p, pl, r, sc) => hqItems(c, p, pl, r, sc, 'buero') },
  'firmen:medienhaus': { dims: { w: 36, h: 22, d: 18 }, tf: LOWCAM, build: (c, p, pl, r, sc) => hqItems(c, p, pl, r, sc, 'medien') },
  'firmen:energiesitz': { dims: { w: 40, h: 20, d: 18 }, tf: LOWCAM, build: (c, p, pl, r, sc) => hqItems(c, p, pl, r, sc, 'buero') },
  'firmen:logistiksitz': { dims: { w: 42, h: 16, d: 18 }, tf: LOWCAM, build: (c, p, pl, r, sc) => hqItems(c, p, pl, r, sc, 'buero') },
  'firmen:campus': { dims: { w: 54, h: 15, d: 24 }, tf: LOWCAM, build: (c, p, pl, r, sc) => hqItems(c, p, pl, r, sc, 'campus') },
  'firmen:fusion': { dims: { w: 44, h: 36, d: 18 }, tf: LOWCAM, center: true, build: fusionItems },
  'firmen:werk': { dims: { w: 56, h: 16, d: 44 }, fit: false, frac: 1.75, tf: { wide: 0.3, close: 0.34, low: 0.2, high: 0.45 }, build: (c, p, pl, r, sc) => factoryItems(c, p, pl, r, sc, 'offen') },
  'firmen:insolvenz': { dims: { w: 56, h: 16, d: 44 }, fit: false, frac: 1.75, tf: { wide: 0.3, close: 0.34, low: 0.2, high: 0.45 }, build: (c, p, pl, r, sc) => factoryItems(c, p, pl, r, sc, 'zu') },
  'firmen:rueckruf': { dims: { w: 56, h: 16, d: 44 }, fit: false, frac: 1.75, tf: { wide: 0.32, close: 0.36, low: 0.22, high: 0.45 }, build: (c, p, pl, r, sc) => factoryItems(c, p, pl, r, sc, 'rueckruf') },
  'proteste:streik': { dims: { w: 56, h: 16, d: 44 }, fit: false, frac: 1.6, tf: { wide: 0.32, close: 0.36, low: 0.22, high: 0.45 }, build: (c, p, pl, r, sc) => factoryItems(c, p, pl, r, sc, 'streik') },
  'boerse:laufschrift': { dims: { w: 14, h: 10.5, d: 2 }, center: true, tf: { wide: 0.35, close: 0.4, low: 0.2, high: 0.55 }, build: tickerItems },
  'konsum:einkaufswagen': { dims: { w: 46, h: 6.6, d: 30 }, frac: 1.15, fit: false, tf: { wide: 0.1, close: 0.12, low: 0.06, high: 0.17 }, center: true, zMin: 30, build: marketItems },
  'konsum:pakete': { dims: { w: 22, h: 9, d: 10 }, frac: 1.55, fit: false, center: true, tf: { wide: 0.32, close: 0.36, low: 0.22, high: 0.46 }, pre: (c, p, pl) => { pl.noPlaza = true; }, build: parcelItems },
  'konsum:schaufenster': { dims: { w: 15, h: 16, d: 14 }, frac: 1.15, fit: false, center: true, tf: { wide: 0.3, close: 0.35, low: 0.18, high: 0.5 }, build: shopItems },
  'proteste:megafon': { dims: { w: 6.5, h: 2.6, d: 4 }, center: true, fit: false, tf: { wide: 0.42, close: 0.46, low: 0.28, high: 0.55 }, pre: (c, p, pl) => { pl.noFlags = true; }, build: speakerItems },
  'proteste:demo': { dims: { w: 10, h: 2.6, d: 3.5 }, frac: 1.35, fit: false, tf: { wide: 0.5, close: 0.55, low: 0.35, high: 0.6 }, cam: { wide: 2.2, close: 2.0, low: 1.3 }, build: (c, p, pl, r, sc) => {
    // Demonstrationszug im Mittelgrund, vorn am Bildrand eine große Gruppe Schaulustiger (eine filmt mit dem Telefon)
    const res = crowdItems(c, p, pl, r, sc, { banner: !!p.cue?.slogan, signs: 0.45 });
    if (Array.isArray(res.items)) foreGroup(c, res.items, r.fork('vorn'), { mood: 'schauen', k: 2 });
    return res;
  } },
  'proteste:zug': { dims: { w: 9, h: 2.6, d: 5 }, frac: 1.3, fit: false, tf: { wide: 0.52, close: 0.56, low: 0.36, high: 0.62 }, build: (c, p, pl, r, sc) => crowdItems(c, p, pl, r, sc, { signs: 0.3, dir: r.sign() }) },
  'politik:jobboerse': { dims: { w: 22, h: 9.5, d: 16 }, frac: 1.75, fit: false, tf: LOWCAM, pre: (c, p, pl) => { pl.hw += 5; pl.noPlaza = true; }, build: jobItems },
  ...ROOM_M,
  ...OWN_M,
  ...WX_M,
  ...SZENEN_M,
  ...WERKE_M,
  ...ORTE_M,
  ...FABRIK_M,
  ...SPORT_M,
  ...KUESTE_M,
  ...SAISON_M,
  // zuletzt: neue Motive hinten anhängen, damit die Reihenfolge (Testpläne nach Index) der älteren gleich bleibt
  ...EHRUNG_M,
};
