// Stufe 3, Phase 3: Außenszenen als Nachahmung echter Fotos. Jede Szene hat Vorder-, Mittel- und Hintergrund, Menschen
// in passender Kleidung und Haltung, Fahrzeuge in echten Maßen und Dinge des Alltags (Schilder mit fiktiven Namen,
// Zäune, Leuchten, Bäume). Alles steht auf dem Boden der Kulisse (Fußpunkt gemeldet), Schatten fallen in die gemeinsame
// Richtung (c.shadowV). Teile, die sich in der Animationsebene bewegen (Rotoren, Haspeln, Kranausleger, Schilder),
// tragen Klassen (wrt, wcr, wbo); fahrende Fahrzeuge (wdv) und gehende Passanten (wwk) bewegen sich samt ihrem Schatten
// im stehenden Bild, so bleibt die Verdeckung richtig. Die Klassen wirken nur, wenn die volle Animationsebene da ist
// (style.css: .wfx[data-l="2"] ~ svg). Kein Bild nennt echte Firmen, Marken oder Orte.
import { groundTex, roadWear, stains } from './material.js';
import { mix, lighten, darken, n, dq, P, R, C, E, Ln, G, O, glow, contact, castBox, castPole, lamp, streetTree, bumpy, human, windows, winterTree, litRooms } from './core.js';
import { car, building } from './bauten.js';
import { solid, shadowBox, rq, rqd, textAt, fence, mark, door, awning, column, steps, mastFlag, barrier, logoFront } from './bau3.js';
import { standing, seatedBack } from './figur.js';
import { UA, FA, SH, SY } from './koerper.js';
import { quayCrane, freighter, boxStack, endStack, BOX, lattice, sagLine, transformer, OWN_M } from './anlagen.js';
import { chimney } from './land.js';
import { funnel, bentTree, stormScene, rainbowScene } from './wetter.js';
import { bikes } from './platz.js';
import { hqItems } from './motive.js';
import { driveBy, spot, clearOf, strollers } from './film.js';

const VEST = ['#f2c230', '#f07a28', '#d8e840'];
/** Strecke zwischen zwei Weltpunkten */
export const seg = (c, a, b) => { const p = c.p(...a), q = c.p(...b); return `M${n(p[0])} ${n(p[1])}L${n(q[0])} ${n(q[1])}`; };
/** waagerechte Fläche in Höhe Y aus Grundrisspunkten [x, z] */
export const flat = (c, pts, Y, fill, ex = '') => P(dq(pts.map(([x, z]) => c.p(x, Y, Math.max(0.6, z)))), fill, ex);
/** Schatten einer waagerechten Fläche in Höhe h über dem Boden Y */
function shadowFlat(c, pts, h, Y = 0) {
  if (!c.shA) return;
  const [dx, dz] = c.shadowV;
  c.shadowOn(P(dq(pts.map(([x, z]) => c.p(x + dx * h, Y, Math.max(1.2, z + dz * h)))), c.shCol));
}
/** Arbeiterin/Arbeiter mit Warnweste und Helm */
export const worker = (c, X, Z, r, o = {}) => standing(c, X, Z, r, { vest: r.pick(VEST), cap: r.pick(['#f4f1e8', '#f2c230', '#e8e4dc']), ...o });
/** Tiefe, ab der ein Bodenpunkt im Bild liegt (Unterkante minus Rand) */
export const zNear = (c, Y = 0, m = 8) => Math.max(2.2, (c.f * (c.camY - Y)) / (c.H - m - c.hz));
/** Bildbreite in m bei Tiefe Z (halbe Breite, mit Zugabe) */
export const halfW = (c, Z, k = 1.1) => ((c.W / 2) * Z * k) / c.f;
/** Rad von der Seite (Achse quer zur Blickrichtung) als Ellipse auf der Fläche z = Z */
function wheelSide(c, X, Y, Z, rad, o = {}) {
  const [x, y] = c.p(X, Y + rad, Z), rr = c.sx(rad, Z);
  let s = C(x, y, rr, o.tire ?? '#1d1e22');
  if (rr > 2) s += C(x, y, rr * (o.hub ?? 0.55), c.air(o.rim ?? '#c8c0a8', Z, 0.6));
  if (rr > 5) s += C(x, y, rr * 0.18, '#3a3a3e');
  return s;
}
/** Merkpunkt für die Animationsebene (nicht im Spiegelbild) */
const hook = (c, o) => { if (c.mirror == null && c.hooks.length < 150) c.hooks.push(o); };
/** Gruppe, die sich in der Animationsebene dreht (Drehpunkt in Bildkoordinaten) */
/**
 * Bewegte Gruppe: zeichnet fn() und hüllt Bild und die dabei entstandenen Schatten in dieselbe animierte Gruppe
 * (gleiche Dauer und Verzögerung, also im Gleichschritt). Schatten wandern dafür aus der weichgezeichneten
 * Schattenebene in die Gruppe (ohne Filter, damit die Bewegung nur transform braucht). vars: Inline-Stil.
 */
function moving(c, cls, vars, fn) {
  if (c.mirror != null || !Array.isArray(c.shadows)) return fn();
  const k = c.shadows.length, s = fn(), sh = c.shadows.splice(k);
  const shG = sh.length ? G(sh.join(''), `opacity="${n(c.shA ? 0.35 + c.shA : 0.6)}"`) : '';
  return `<g class="${cls}" style="${vars}">${shG}${s}</g>`;
}
/** Fahrzeug fährt einmal quer durchs Bild (von außerhalb nach außerhalb), Mittelpunkt X, halbe Länge hl in m, v in m/s */
function driving(c, X, Y, Z, hl, dir, v, i, fn) {
  // Bewegtbild (film.js): fährt als eigener Akteur, abgestimmt auf die Schleife
  if (c.film) return driveBy(c, X, Y, Z, dir, v, hl, hl > 3 ? 3.4 : 1.5, fn, `dv${i}|${n(Z)}`);
  const xs = c.p(X, Y, Z)[0], h = c.sx(hl, Z) * 1.1, a = -(xs + h), b = c.W - xs + h;
  const dur = (b - a) / Math.max(1, c.sx(v, Z)) / 0.7;
  return moving(c, `wdv${dir < 0 ? ' rev' : ''}`, `--a:${n(a)}px;--b:${n(b)}px;animation-duration:${n(dur)}s;animation-delay:-${n((i * 0.37 % 1) * dur)}s`, fn);
}
/** Passant geht ein paar Schritte hin und her (Weg d in m), Tiefe Z */
function strolling(c, Z, d, i, fn) {
  if (c.film) return fn();   // im Film geht die Figur selbst (figur.js → film.js)
  const dd = c.sx(d, Z) / 2, dur = (2 * dd) / Math.max(0.5, c.sx(1.3, Z));
  return moving(c, `wwk${i % 2 ? ' rev' : ''}`, `--d:${n(dd)}px;animation-duration:${n(dur)}s;animation-delay:-${n((i * 0.61 % 1) * dur)}s`, fn);
}
const spin = (cls, x, y, s, dur) => `<g class="${cls}" style="transform-origin:${n(x)}px ${n(y)}px${dur ? `;animation-duration:${dur}s` : ''}">${s}</g>`;

// ================================================================================================ Ernte
/** Muster für stehendes Getreide (Halme und Ähren), Kachelgröße k px */
function wheatPat(c, k, col) {
  const lite = c.lite;
  return `url(#${c.def(`weizen${k}${col}${lite}`, (id) => {
    const dk = darken(col, 0.28), lt = lighten(col, 0.22);
    let d = '', e = '';
    const m = lite ? 4 : 7;
    for (let i = 0; i < m; i++) {
      const x = ((i * 37) % 100) / 100 * k, y = ((i * 61) % 100) / 100 * k * 0.6 + k * 0.2;
      d += `M${n(x)} ${n(y + k * 0.35)}l${n(k * 0.04)} ${n(-k * 0.35)}`;
      e += `M${n(x + k * 0.04)} ${n(y - k * 0.02)}l${n(k * 0.02)} ${n(-k * 0.12)}`;
    }
    return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${n(k)}" height="${n(k * 0.7)}"><rect width="${n(k)}" height="${n(k * 0.7)}" fill="${col}"/><path d="${d}" stroke="${dk}" stroke-width="${n(Math.max(0.5, k * 0.025))}" opacity=".55"/><path d="${e}" stroke="${lt}" stroke-width="${n(Math.max(0.8, k * 0.06))}" stroke-linecap="round" opacity=".8"/></pattern>`;
  })})`;
}
/** Feld mit stehendem Getreide als Fläche (Grundriss) mit Mustern je Tiefenband (nah grob, fern fein) */
function wheatArea(c, x0, x1, z0, z1, col) {
  let s = '';
  const bands = [[z0, Math.min(z1, z0 * 1.6)], [z0 * 1.6, Math.min(z1, z0 * 3)], [z0 * 3, Math.min(z1, z0 * 7)], [z0 * 7, z1]];
  for (const [a, b] of bands) {
    if (b <= a) continue;
    const k = c.sx(0.55, (a + b) / 2);
    const fill = k > 5 ? wheatPat(c, Math.round(k), c.air(col, (a + b) / 2)) : c.air(col, (a + b) / 2);
    s += flat(c, [[x0, a], [x1, a], [x1, b], [x0, b]], 0, fill);
  }
  return s;
}
/** Stoppelfeld: hell, mit Fahrgassen zum Fluchtpunkt und Strohschwaden */
function stubble(c, x0, x1, z0, z1, col, r, swaths = true) {
  let s = flat(c, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], 0, c.lgu([[0, c.air(lighten(col, 0.18), z1)], [1, c.air(lighten(col, 0.08), z0)]], 0, c.p(0, 0, z1)[1], 0, c.p(0, 0, z0)[1]));
  let d = '';
  for (let x = x0 + 1.5; x < x1; x += 1.5) d += seg(c, [x, 0, z0], [x, 0, z1]);
  s += Ln(d, c.air(darken(col, 0.12), (z0 + z1) / 2), 0.6, O(0.35));
  if (swaths) {
    let w = '';
    for (let x = x0 + 4.5; x < x1 - 1; x += 9) {
      const pts = [];
      for (let z = z0; z < z1; z *= 1.12) pts.push(c.p(x + Math.sin(z * 0.3 + x) * 0.25, 0.02, z));
      w += 'M' + pts.map((q) => `${n(q[0])} ${n(q[1])}`).join('L');
    }
    s += Ln(w, c.air(mix(col, '#e8d8a0', 0.5), (z0 + z1) / 2), Math.max(1.2, c.sx(0.9, z0 * 2)), O(0.75) + ' stroke-linecap="round"');
  }
  return s;
}
/** Staubwolke an der Erde (Ballen, nach hinten dünner); Merkpunkt für ziehenden Staub */
function dust(c, X, Z, w, h, r, col = '#d8c08a') {
  let d = '';
  const sr = r.fork('staub');
  for (let i = 0; i < 9; i++) {
    const t = i / 8, q = c.p(X + sr.range(-w / 2, w / 2), sr.range(0.3, h) * (1 - t * 0.3), Z + t * 6);
    d += bumpy(q[0], q[1], c.sx(sr.range(0.8, 1.8) * (1 + t), Z + t * 6), 6, sr, 0.18);
  }
  const top = c.p(X, h * 0.8, Z + 2);
  hook(c, { t: 'smoke', x: top[0], y: top[1], r: c.sx(1.6, Z), col: lighten(col, 0.2) });
  return P(d, c.air(col, Z, 0.5), O(0.6));
}
/** Mähdrescher, fährt auf die Kamera zu (Schneidwerk vorn bei z0, quer), Abtankrohr zur Seite sd ausgeklappt */
function combine(c, X, z0, r, o = {}) {
  const col = o.col ?? '#3f7a3a', dk = darken(col, 0.3), hw = o.hw ?? 4.6, sd = o.sd ?? 1;
  const items = [];
  // Rumpf mit Korntank, Hinterräder, Motorhaube
  items.push({ z: z0 + 3, f: () => {
    c.foot('Mähdrescher', X, 0, z0 + 4);
    shadowBox(c, X - 2, X + 2, z0 + 2, z0 + 11, 4.2, 0, 0.45);
    let s = '';
    // Hinterräder (Lenkachse, klein)
    for (const x of [X - 1.55, X + 1.55]) s += solid(c, x - 0.3, x + 0.3, 0, 1.1, z0 + 9, z0 + 10.2, '#1d1e22', { snow: false });
    s += solid(c, X - 1.75, X + 1.75, 0.9, 3.7, z0 + 3.2, z0 + 10.4, col, { top: lighten(col, 0.08), snow: false, face: (nm, F, w, h, nv, Z) => {
      if (nm === 'front') return '';
      // Seitenbleche: Lüftungsgitter, Klappen, Warnstreifen
      let g = P(F.q(w * 0.55, h * 0.45, w * 0.85, h * 0.85), darken(col, 0.25), O(0.7));
      g += P(F.q(0.2, 0.1, w - 0.2, 0.35), c.air('#e8e2d0', Z, 0.6), O(0.8));
      if (c.sx(1, Z) > 10) { let d = ''; for (let a = w * 0.58; a < w * 0.84; a += 0.18) { const p0 = F.pt(a, h * 0.5), p1 = F.pt(a, h * 0.8); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; } g += Ln(d, darken(col, 0.45), 0.6, O(0.6)); }
      return g;
    } });
    // Korntank oben mit Getreide
    s += solid(c, X - 1.85, X + 1.85, 3.7, 4.5, z0 + 4.6, z0 + 8.6, col, { top: '#d8b24a', snow: false });
    // Auspuff
    s += solid(c, X + 1.1, X + 1.3, 3.7, 5.2, z0 + 9, z0 + 9.2, '#3a3a3e', { snow: false });
    // Abtankrohr: vom Tank schräg zur Seite, Korn fällt in den Anhänger
    const a = [X + sd * 1.6, 4.3, z0 + 5.2], b = [X + sd * (o.reach ?? 6.6), 4.6, z0 + 5.6];
    s += Ln(seg(c, a, b), c.air(dk, z0 + 5), Math.max(1, c.sx(0.38, z0 + 5)), ' stroke-linecap="round"');
    if (o.unload) {
      const q = c.p(...b), q2 = c.p(b[0], 3.0, b[2]);
      s += P(`M${n(q[0] - c.sx(0.15, b[2]))} ${n(q[1])}L${n(q2[0] - c.sx(0.45, b[2]))} ${n(q2[1])}L${n(q2[0] + c.sx(0.45, b[2]))} ${n(q2[1])}L${n(q[0] + c.sx(0.15, b[2]))} ${n(q[1])}z`, c.air('#e0bc58', b[2]), O(0.85));
    }
    return s;
  } });
  // Antriebsräder vorn (groß), Kabine, Einzugskanal, Schneidwerk mit Haspel
  items.push({ z: z0 + 1.8, f: () => {
    let s = '';
    for (const x of [X - 2.05, X + 2.05]) s += solid(c, x - 0.35, x + 0.35, 0, 1.85, z0 + 2.9, z0 + 4.6, '#1d1e22', { snow: false, face: (nm, F, w, h) => (nm === 'front' ? Ln(`M${n(F.pt(0.05, h * 0.3)[0])} ${n(F.pt(0.05, h * 0.3)[1])}H${n(F.pt(w - 0.05, h * 0.3)[0])}M${n(F.pt(0.05, h * 0.65)[0])} ${n(F.pt(0.05, h * 0.65)[1])}H${n(F.pt(w - 0.05, h * 0.65)[0])}`, '#34363c', 0.8) : '') });
    // Einzugskanal
    s += solid(c, X - 0.75, X + 0.75, 0.5, 1.9, z0 + 1.6, z0 + 3.4, dk, { snow: false });
    // Kabine: Glas rundum, weißes Dach, Rundumleuchte
    s += solid(c, X - 1.25, X + 1.25, 2.1, 3.9, z0 + 2.4, z0 + 4.4, '#2a3238', { top: '#e8e6e0', snow: false, face: (nm, F, w, h, nv, Z) => {
      const glass = c.air(mix(c.T.sky[2] ?? '#bcd', '#2a3550', 0.55), Z, 0.8);
      let g = P(F.q(0.1, 0.25, w - 0.1, h - 0.25), glass) + P(F.q(0.1, h * 0.55, w * 0.45, h - 0.25), '#ffffff', O(0.12));
      if (nm === 'front' && c.sx(1, Z) > 8) { const q = F.pt(w * 0.5, h * 0.42); g += C(q[0], q[1] - c.sx(0.28, Z), c.sx(0.17, Z), '#c89a74') + R(q[0] - c.sx(0.25, Z), q[1] - c.sx(0.1, Z), c.sx(0.5, Z), c.sx(0.45, Z), '#3b4a6b'); }
      return g;
    } });
    s += solid(c, X - 1.4, X + 1.4, 3.9, 4.05, z0 + 2.3, z0 + 4.5, '#ecebe6', { snow: false });
    const bq = c.p(X + 1, 4.25, z0 + 3.4);
    s += C(bq[0], bq[1], Math.max(1, c.sx(0.13, z0 + 3)), '#ff9a1e');
    if (c.mirror == null) hook(c, { t: 'beacon', x: bq[0], y: bq[1], r: Math.max(2, c.sx(0.35, z0 + 3)) });
    // Schneidwerk: Wanne, Messerbalken, Halmteiler an den Enden
    s += solid(c, X - hw, X + hw, 0.15, 0.95, z0, z0 + 1.7, col, { top: darken('#b8a060', 0.1), snow: false, face: (nm, F, w, h, nv, Z) => (nm === 'front' ? P(F.q(0, 0, w, 0.18), '#2a2c30') + P(F.q(0, h - 0.12, w, h), lighten(col, 0.2)) : '') });
    for (const x of [X - hw, X + hw]) { const t = c.p(x, 0.9, z0 - 0.6), a = c.p(x - 0.25, 0.5, z0), b = c.p(x + 0.25, 0.5, z0); s += P(`M${n(t[0])} ${n(t[1])}L${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}z`, c.air('#d0c8b0', z0)); }
    // Haspel: Zylinder mit Latten, an Armen über dem Schneidwerk (dreht sich in der Animationsebene nicht: zu klein)
    const y0 = 1.05, y1 = 2.2, zh = z0 + 0.6;
    s += Ln(seg(c, [X - hw + 0.3, 1.6, zh + 1.6], [X - hw + 0.3, 1.6, zh]) + seg(c, [X + hw - 0.3, 1.6, zh + 1.6], [X + hw - 0.3, 1.6, zh]), c.air(dk, zh), Math.max(1, c.sx(0.12, zh)));
    let bats = '';
    for (let i = 0; i < 5; i++) { const yy = y0 + ((y1 - y0) * (i + 0.5)) / 5; bats += seg(c, [X - hw + 0.4, yy, zh], [X + hw - 0.4, yy, zh]); }
    s += Ln(bats, c.air('#e8a83a', zh), Math.max(0.8, c.sx(0.07, zh)), O(0.95));
    let tines = '';
    for (let x = X - hw + 0.6; x < X + hw - 0.4; x += 0.45) tines += seg(c, [x, y0, zh], [x, y1, zh]);
    if (c.sx(0.45, zh) > 3) s += Ln(tines, c.air('#5a5e66', zh), 0.5, O(0.6));
    for (const x of [X - hw + 0.3, X + hw - 0.3]) { const q = c.p(x, 1.6, zh); s += C(q[0], q[1], Math.max(1.2, c.sx(0.6, zh)), 'none', ` stroke="${c.air('#e8a83a', zh)}" stroke-width="${n(Math.max(0.8, c.sx(0.08, zh)))}"`); }
    return s;
  } });
  return items;
}
/** Schlepper mit Kippanhänger (fährt neben dem Mähdrescher auf die Kamera zu) */
function tractorTrailer(c, X, z0, r, col = '#2f6e9a') {
  const items = [];
  // Anhänger (hinten) mit Getreide
  items.push({ z: z0 + 4.4, f: () => {
    c.foot('Anhänger', X, 0, z0 + 6);
    shadowBox(c, X - 1.3, X + 1.3, z0 + 4.4, z0 + 11.5, 3, 0, 0.4);
    let s = '';
    for (const z of [z0 + 6.6, z0 + 9.4]) for (const x of [X - 1.2, X + 1.2]) s += solid(c, x - 0.28, x + 0.28, 0, 1.2, z - 0.6, z + 0.6, '#1d1e22', { snow: false });
    s += solid(c, X - 1.25, X + 1.25, 1.05, 3.0, z0 + 4.6, z0 + 11.4, '#b8402e', { top: '#d9b24c', snow: false, face: (nm, F, w, h) => (nm !== 'top' ? P(F.q(0, h - 0.12, w, h), lighten('#b8402e', 0.25)) + P(F.q(0, 0.25, w, 0.35), darken('#b8402e', 0.3), O(0.6)) : '') });
    // Kornberg über der Bordwand
    const a = c.p(X - 1.2, 3.0, z0 + 4.7), b = c.p(X + 1.2, 3.0, z0 + 4.7), t = c.p(X, 3.55, z0 + 7);
    s += P(`M${n(a[0])} ${n(a[1])}Q${n(t[0])} ${n(t[1] - c.sx(0.4, z0 + 5))} ${n(b[0])} ${n(b[1])}z`, c.air('#dcb850', z0 + 5));
    s += Ln(seg(c, [X, 1.2, z0 + 4.6], [X, 1.0, z0 + 3.2]), '#2a2c30', Math.max(1, c.sx(0.12, z0 + 4)));
    return s;
  } });
  // Schlepper: große Hinterräder, Kabine, Motorhaube, kleine Vorderräder
  items.push({ z: z0, f: () => {
    c.foot('Schlepper', X, 0, z0 + 1.5);
    shadowBox(c, X - 1.2, X + 1.2, z0, z0 + 3.6, 2.9, 0, 0.4);
    let s = '';
    for (const x of [X - 1.05, X + 1.05]) s += solid(c, x - 0.3, x + 0.3, 0, 1.75, z0 + 2.2, z0 + 3.6, '#1d1e22', { snow: false });
    s += solid(c, X - 0.55, X + 0.55, 0.7, 1.75, z0, z0 + 2.3, col, { snow: false, face: (nm, F, w, h) => (nm === 'front' ? P(F.q(0.12, 0.15, w - 0.12, h * 0.6), '#2a2c30') + C(F.pt(0.2, h * 0.75)[0], F.pt(0.2, h * 0.75)[1], c.sx(0.08, z0), '#fff6d0') + C(F.pt(w - 0.2, h * 0.75)[0], F.pt(w - 0.2, h * 0.75)[1], c.sx(0.08, z0), '#fff6d0') : '') });
    for (const x of [X - 0.8, X + 0.8]) s += solid(c, x - 0.18, x + 0.18, 0, 0.95, z0 + 0.4, z0 + 1.3, '#1d1e22', { snow: false });
    s += solid(c, X - 0.85, X + 0.85, 1.7, 2.9, z0 + 2.1, z0 + 3.5, '#2a3238', { top: col, snow: false, face: (nm, F, w, h, nv, Z) => P(F.q(0.08, 0.1, w - 0.08, h - 0.15), c.air(mix(c.T.sky[2] ?? '#bcd', '#2a3550', 0.5), Z, 0.8)) });
    s += solid(c, X - 0.95, X + 0.95, 2.9, 3.02, z0 + 2.0, z0 + 3.6, col, { snow: false });
    return s;
  } });
  return items;
}
/** Hof in der Ferne: Scheune mit Satteldach, Silos, Baumgruppe */
function farmstead(c, X, Z, r) {
  return () => {
    c.foot('Hof', X, 0, Z);
    let s = '';
    const roof = (x0, x1, z0, z1, y, h, col) => {
      const a = c.p(x0, y, z0), b = c.p(x1, y, z0), t0 = c.p(x0, y + h, (z0 + z1) / 2), t1 = c.p(x1, y + h, (z0 + z1) / 2);
      return P(`M${n(a[0])} ${n(a[1])}L${n(t0[0])} ${n(t0[1])}L${n(t1[0])} ${n(t1[1])}L${n(b[0])} ${n(b[1])}z`, c.air(c.shade(col, [0, 0.6, -0.8]), Z));
    };
    s += solid(c, X - 14, X + 6, 0, 6, Z, Z + 14, '#a8452f', { snow: false });
    s += roof(X - 14.5, X + 6.5, Z - 0.5, Z + 14.5, 6, 5, '#5a5048');
    s += solid(c, X + 9, X + 24, 0, 4.5, Z + 4, Z + 14, '#d8d2c4', { snow: false });
    s += roof(X + 8.6, X + 24.4, Z + 3.6, Z + 14.4, 4.5, 2.5, '#6a6e72');
    for (const [dx, h] of [[-20, 18], [-24.5, 15]]) {
      const a = c.p(X + dx - 2, 0, Z + 2), b = c.p(X + dx + 2, h, Z + 2);
      s += R(a[0], b[1], b[0] - a[0], a[1] - b[1], c.lgu([[0, c.air('#c8ccd0', Z)], [0.6, c.air('#9aa0a6', Z)], [1, c.air('#7a8086', Z)]], a[0], 0, b[0], 0));
      s += E((a[0] + b[0]) / 2, b[1], (b[0] - a[0]) / 2, Math.max(1, c.sx(0.6, Z)), c.air('#b8bec4', Z));
    }
    return s;
  };
}
function harvestItems(c, p, pl, r, sc) {
  const items = [], X = pl.X, Z0 = pl.Z;
  const T = c.T, snowy = T.snow;
  const crop = snowy ? '#e8ecf0' : c.tod === 'dusk' || c.tod === 'dawn' ? '#d6a548' : '#d2ae4e';
  const sd = X > 0 ? -1 : 1;   // Seite des Anhängers (zur Bildmitte)
  // Boden: vorn stehendes Getreide über die ganze Breite, hinter dem Mähdrescher Stoppeln (auf der Anhängerseite)
  const zn = zNear(c, 0, 0), zf = Z0 + 260, hw = halfW(c, zf, 1.3);
  let ground = wheatArea(c, -hw, hw, zn * 0.9, zf, crop);
  const cutX = X + sd * 4.6;
  const sx0 = sd > 0 ? X - 4.6 : -hw, sx1 = sd > 0 ? hw : X + 4.6;
  ground += stubble(c, sx0, sx1, Z0 + 1.6, zf * 0.7, crop, r.fork('stoppel'), !snowy);
  // Kante des stehenden Getreides (Höhe 0,9 m) entlang der Schnittlinie in die Tiefe, vorn quer vor dem Schneidwerk
  const edgeX = sd > 0 ? X - 4.6 : X + 4.6;
  items.push({ z: zf * 0.7, f: () => {
    let s = '';
    const fz = zf * 0.7, k = c.sx(0.55, Z0 * 1.5);
    const fill = k > 5 ? wheatPat(c, Math.round(k), c.air(darken(crop, 0.08), Z0 * 2)) : c.air(darken(crop, 0.1), Z0 * 2);
    s += P(dq([c.p(edgeX, 0, Z0 + 1.7), c.p(edgeX, 0.9, Z0 + 1.7), c.p(edgeX, 0.9, fz), c.p(edgeX, 0, fz)]), fill);
    return s;
  } });
  // stehendes Getreide unmittelbar vor dem Schneidwerk (Halmfront) und vorn am Bildrand eine höhere Ährenkante
  items.push({ z: zn * 1.02, f: () => {
    const z = zn * 1.05, y = 0.95, a = c.p(-hw, 0, z), b = c.p(hw, y, z);
    const k = Math.round(c.sx(0.42, z));
    let s = R(-5, b[1], c.W + 10, a[1] - b[1] + 6, k > 5 ? wheatPat(c, k, crop) : crop);
    // Ähren über der Kante
    if (!c.lite || k > 8) {
      let d = '';
      const er = r.fork('aehren');
      for (let x = -4; x < c.W + 4; x += Math.max(3, k * 0.22)) { const h = er.range(0.5, 1.4) * k * 0.35, lx = x + er.range(-2, 2); d += `M${n(lx)} ${n(b[1] + 2)}l${n(er.range(-1, 2))} ${n(-h)}`; }
      s += Ln(d, darken(crop, 0.2), Math.max(1, k * 0.05), O(0.7) + ' stroke-linecap="round"');
    }
    return s;
  } });
  // Mähdrescher, Schlepper mit Anhänger daneben (abtanken), Staub dahinter
  const cr = r.fork('maehdrescher');
  const col = cr.pick(['#3f7a3a', '#b8402e', '#d8b02a', '#3a6a8a']);
  for (const it of combine(c, X, Z0, cr, { col, sd, reach: 6.4, unload: true })) items.push(it);
  for (const it of tractorTrailer(c, X + sd * 6.4, Z0 + 0.8, cr.fork('schlepper'), cr.pick(['#2f6e9a', '#3f7a3a', '#b8402e']))) items.push(it);
  items.push({ z: Z0 + 10, f: () => dust(c, X - sd * 1, Z0 + 10.5, 7, 3.5, cr, snowy ? '#e8eef4' : '#d6c28e') });
  // zweiter Mähdrescher weiter hinten, fährt quer (kleiner), mit Staubfahne
  const Z2 = Z0 + 55 + r.range(0, 25), X2 = -sd * r.range(18, 32);
  for (const it of combine(c, X2, Z2, cr.fork('zwei'), { col, sd: -sd, reach: 5.8 })) items.push(it);
  items.push({ z: Z2 + 10, f: () => dust(c, X2, Z2 + 10, 8, 4, cr.fork('st2'), snowy ? '#e8eef4' : '#d8c696') });
  // Feldrand: Lkw mit Kippmulde wartet auf dem Feldweg, Hof mit Silos dahinter, Baumreihe
  const Zr = Z0 + 120 + r.range(0, 40);
  items.push({ z: Zr + 12, f: farmstead(c, sd * r.range(20, 60), Zr + 12, r.fork('hof')) });
  for (let i = 0; i < 9; i++) { const Z = Zr + r.range(-4, 6), Xt = ((r.range(0.02, 0.98) * c.W - c.cx) * Z) / c.f; items.push({ z: Z, f: ((Xt, Z, rr) => () => realTree(c, Xt, Z, rr, rr.range(8, 13)))(Xt, Z, r.fork(`b${i}`)) }); }
  // Landwirtin am Feldrand mit Blick aufs Feld
  const Zp = Math.max(zn * 1.25, Z0 * 0.55), Xp = X - sd * r.range(5, 8);
  items.push({ z: Zp, f: () => standing(c, Xp, Zp, r.fork('bauer'), { back: true, coat: '#4f6d4f', hands: [[-9, 52], [9, 52]] }) });
  return { items, ground, people: 0, keep: () => false };
}

// ================================================================================================ Containerterminal
/** Container auf Lkw-Chassis (Sattelzug), fährt längs x */
export function boxTruck(c, X, Z, dir, r, o = {}) {
  const Y = c.ground(X, Z), L = 16.5, x0 = X - L / 2, x1 = X + L / 2, wd = 2.5;
  c.foot('Lkw', X, Y, Z);
  c.dim('Lkw', X, Y, Z, Y + 3.95);
  shadowBox(c, x0, x1, Z, Z + wd, 3.9, Y, 0.45);
  const cab = o.cab ?? r.pick(['#c0392b', '#2f5d8a', '#e8e4dc', '#3f7a52', '#d8a02a']), box = o.box ?? r.pick(BOX);
  const cx0 = dir > 0 ? x1 - 2.4 : x0, cx1 = cx0 + 2.4, bx0 = dir > 0 ? x0 + 0.4 : x0 + 3.0, bx1 = bx0 + 12.2;
  let s = rq(c, x0 + 0.3, Y + 0.55, x1 - 0.3, Y + 1.15, Z, c.air('#26282c', Z, 0.7));
  if (o.empty !== true) s += boxStack(c, bx0, bx1, Y + 1.25, Z, Z + wd - 0.05, 1, { pick: () => box });
  s += solid(c, cx0, cx1, Y + 0.8, Y + 3.5, Z, Z + wd, cab, { snow: false, face: (nm, F, w, h, nv, ZZ) => {
    if (nm === 'top') return '';
    const gl = c.air(mix('#2a3550', c.T.sky[2] ?? '#bcd', 0.3), ZZ, 0.7);
    if (nm === 'front') return P(F.q(dir > 0 ? 0.9 : 0.2, 1.55, dir > 0 ? 2.2 : 1.5, 2.45), gl) + P(F.q(0, 0, w, 0.25), '#2a2c30');
    return P(F.q(0.15, 1.5, w - 0.15, 2.45), gl);
  } });
  const wr = Math.max(1, c.sx(0.5, Z));
  for (const wx of dir > 0 ? [x0 + 1.4, x0 + 2.6, x0 + 3.8, x1 - 4.2, x1 - 1.1] : [x1 - 1.4, x1 - 2.6, x1 - 3.8, x0 + 4.2, x0 + 1.1]) { const q = c.p(wx, Y + 0.5, Z); s += C(q[0], q[1], wr, '#1a1a1e') + C(q[0], q[1], wr * 0.45, c.air('#9aa0a8', Z, 0.6)); }
  if (c.T.lamps) { const q = c.p(dir > 0 ? x1 : x0, Y + 1.0, Z); s += glow({ ...c, L: 3 }, q[0], q[1], Math.max(5, c.sx(1.6, Z)), '#fff2c0', '#ffffff', 0.9); }
  return s;
}
/** Portalhubwagen (Straddle Carrier): vier Beine auf Rädern, Kabine oben, Container zwischen den Beinen */
function straddle(c, X, Z, r, box) {
  const Y = c.ground(X, Z), H = 14, hw = 2.2, d = 9;
  for (const x of [X - hw, X + hw]) c.foot('Portalhubwagen', x, Y, Z);
  shadowBox(c, X - hw, X + hw, Z, Z + d, H, Y, 0.3);
  const col = '#e8b52a', dk = darken(col, 0.3);
  let s = '';
  // hinteres Beinpaar, Container, vorderes Beinpaar, Längsträger oben, Kabine
  for (const x of [X - hw, X + hw]) s += solid(c, x - 0.3, x + 0.3, Y, Y + H - 1.2, Z + d - 0.6, Z + d, dk, { snow: false });
  if (box) s += boxStack(c, X - 1.22, X + 1.22, Y + 3.2, Z + 0.4, Z + d - 0.4, 1, { pick: () => box });
  for (const x of [X - hw, X + hw]) {
    s += solid(c, x - 0.45, x + 0.45, Y + H - 1.6, Y + H - 0.2, Z, Z + d, col, { snow: false });
    s += solid(c, x - 0.3, x + 0.3, Y, Y + H - 1.2, Z, Z + 0.6, col, { snow: false });
    for (const z of [Z + 0.3, Z + d - 0.3]) s += wheelSide(c, x, Y, z - 0.2, 0.55);
  }
  s += solid(c, X - hw - 0.4, X + hw + 0.4, Y + H - 0.4, Y + H + 0.2, Z + 0.2, Z + 1.4, col, { snow: false });
  s += solid(c, X + hw - 1.6, X + hw + 0.2, Y + H - 2.8, Y + H - 0.4, Z - 0.6, Z + 1, '#e8e4dc', { snow: false, face: (nm, F, w, h) => (nm === 'front' ? P(F.q(0.15, 0.7, w - 0.15, h - 0.2), c.air('#2a3550', Z, 0.8)) : '') });
  return s;
}
/** Lichtmast mit Strahlerkranz */
export function floodMast(c, X, Z, h = 30) {
  const Y = c.ground(X, Z);
  c.foot('Lichtmast', X, Y, Z);
  c.shadowOn(castPole(c, X, Z, h, 0.5, Y));
  const a = c.p(X, Y, Z), b = c.p(X, Y + h, Z), w = Math.max(0.8, c.sx(0.5, Z));
  let s = P(dq([[a[0] - w, a[1]], [b[0] - w * 0.4, b[1]], [b[0] + w * 0.4, b[1]], [a[0] + w, a[1]]]), c.air('#8a9098', Z, 0.9));
  s += rq(c, X - 1.6, Y + h - 0.2, X + 1.6, Y + h + 0.6, Z, c.air('#5a5e66', Z, 0.9));
  if (c.T.night || c.T.lamps) { s += glow({ ...c, L: 3 }, b[0], b[1], Math.max(8, c.sx(4, Z)), '#fff4d8', '#ffffff', 0.9); c.lights.push([b[0], b[1], a[1], '#fff4d8']); }
  return s;
}
/** Leitkegel mit Reflexstreifen */
export function cone(c, X, Z) {
  const Y = c.ground(X, Z);
  c.foot('Leitkegel', X, Y, Z);
  const a = c.p(X - 0.18, Y, Z), b = c.p(X + 0.18, Y, Z), t = c.p(X, Y + 0.75, Z), m0 = c.p(X - 0.11, Y + 0.32, Z), m1 = c.p(X + 0.11, Y + 0.32, Z), k0 = c.p(X - 0.08, Y + 0.48, Z), k1 = c.p(X + 0.08, Y + 0.48, Z);
  return P(`M${n(a[0])} ${n(a[1])}L${n(t[0])} ${n(t[1])}L${n(b[0])} ${n(b[1])}z`, c.air('#f06a1e', Z, 0.6)) + P(`M${n(m0[0])} ${n(m0[1])}L${n(k0[0])} ${n(k0[1])}L${n(k1[0])} ${n(k1[1])}L${n(m1[0])} ${n(m1[1])}z`, '#f4f4ec', O(0.9)) + rq(c, X - 0.24, Y, X + 0.24, Y + 0.05, Z, '#2a2c30');
}
function terminalItems(c, p, pl, r, sc) {
  const st = c.wst, Y = pl.Y, X = pl.X, Z0 = pl.Z, G = 20, items = [];
  const zq = st?.zq ?? Z0 + 26;
  const sz0 = zq + 3, sz1 = sz0 + 32;
  // Großes Containerschiff längs am Kai, drei Containerbrücken darüber
  let sx0 = X - r.range(80, 95), sx1 = X + r.range(80, 95);
  for (const q of st?.piers ?? []) if (q.z1 > sz0 && q.z0 < sz1 + 2) {
    if (q.x0 > X) sx1 = Math.min(sx1, q.x0 - 12);
    if (q.x1 < X) sx0 = Math.max(sx0, q.x1 + 12);
  }
  const ship = freighter(c, sx0, sx1, sz0, sz1, r.fork('schiff'), r.sign());
  items.push({ z: sz0, f: ship });
  const kr = r.fork('kraene'), kc = kr.pick(['#3d7f9a', '#c98a2b', '#b8443a']);
  for (const i of [0, kr.sign()]) {
    const k = quayCrane(c, X + i * 36 + kr.range(-3, 3), Y, Z0, G, sz1 - 4, kr.fork(`k${i}`), { col: kc, zt: i === 0 ? undefined : sz0 + kr.range(6, 20) });
    items.push({ z: Z0 + G, f: k.back }, { z: Z0 + 0.05, f: k.boom }, { z: Z0, f: k.front });
  }
  // Schienen unter den Kränen
  const span = ((c.W / 2 + 80) * (Z0 + G)) / c.f + Math.abs(X);
  let rails = '';
  for (const z of [Z0, Z0 + G]) for (const dz of [-0.35, 0.35]) rails += dq([c.p(-span, Y, z + dz - 0.06), c.p(span, Y, z + dz - 0.06), c.p(span, Y, z + dz + 0.06), c.p(-span, Y, z + dz + 0.06)]);
  let ground = P(rails, c.air('#3a3c40', Z0), O(0.8));
  // Fahrspur vor dem Kai: gelbe Markierungen, Lkw unter den Kränen
  const zl = Z0 - 4;
  const hw0 = halfW(c, zl, 1.3);
  ground += P(dq([c.p(-hw0, Y + 0.01, zl - 0.12), c.p(hw0, Y + 0.01, zl - 0.12), c.p(hw0, Y + 0.01, zl + 0.12), c.p(-hw0, Y + 0.01, zl + 0.12)]), c.air('#e8c040', zl), O(0.8));
  const tr = r.fork('lkw');
  for (let i = 0; i < 3; i++) { const tz = Z0 + 4 + i * 4.5, tx = X + (i - 1) * 34 + tr.range(-4, 4); items.push({ z: tz, f: ((tx, tz, rr) => () => boxTruck(c, tx, tz, rr.sign(), rr))(tx, tz, tr.fork(`q${i}`)) }); }
  // Containerlager vor dem Kai: Reihen bunter Stapel mit Gassen, Portalhubwagen zwischen den Reihen
  const yr = r.fork('lager'), zN = zNear(c, Y, 20);
  const rowsZ = [];
  for (let z = Z0 - 14; z > zN + 6 && rowsZ.length < 2; z -= 12) rowsZ.push(z);
  rowsZ.forEach((z, j) => {
    const hwz = halfW(c, z, 1.15);
    for (let x = -hwz; x < hwz; x += 12.8) {
      if (Math.abs(x + 6 - X) < 7 && j === rowsZ.length - 1) continue;   // Gasse zur Bildmitte
      if (yr.chance(0.12)) continue;
      const k = yr.int(1, 4), rr = yr.fork(`r${j}${n(x)}`);
      items.push({ z, f: () => { c.foot('Container', x + 6, Y, z); shadowBox(c, x, x + 12.2, z, z + 5, k * 2.6, Y, 0.3); return boxStack(c, x, x + 12.2, Y, z, z + 5, k, rr); } });
    }
  });
  const sr = r.fork('portal');
  for (let i = 0; i < 2; i++) { const z = (rowsZ[i] ?? Z0 - 14) + 5.6, x = X + sr.range(-30, 30); items.push({ z, f: ((x, z, b) => () => straddle(c, x, z, sr, b))(x, z, sr.pick(BOX)) }); }
  // Lichtmasten
  for (const [dx, dz] of [[-48, -8], [44, -18]]) items.push({ z: Z0 + dz, f: () => floodMast(c, X + dx, Z0 + dz, 32) });
  // Vordergrund: Fahrweg mit Sattelzug, Arbeiter in Warnwesten am Stapel, Stirnseiten-Container am Rand
  const zf = Math.max(zN + 1.5, (rowsZ[rowsZ.length - 1] ?? Z0 - 14) - 7);
  const ft = r.fork('vorn');
  const tX = X + ft.range(-10, 10), tD = ft.sign();
  items.push({ z: zf, f: () => driving(c, tX, Y, zf, 8.5, tD, 5, 1, () => boxTruck(c, tX, zf, tD, ft)) });
  const ezs = zN + 1;
  for (let i = 0; i < 2; i++) {
    const xe = ((0.93 * c.W - c.cx) * ezs) / c.f - 2.44 - i * 2.6, k = i === 0 ? ft.int(2, 3) : 1, rr = ft.fork(`v${i}`);
    items.push({ z: ezs + i * 0.5, f: () => { c.foot('Container', xe + 1.22, Y, ezs + i * 0.5); shadowBox(c, xe, xe + 2.44, ezs + i * 0.5, ezs + i * 0.5 + 12.2, k * 2.6, Y, 0.3); return endStack(c, xe, Y, ezs + i * 0.5, k, rr); } });
  }
  // Bodenmarkierungen: Stellplatznummern, Fahrstreifen, Leitkegel
  const mz = zf - 2.5;
  let mk = '';
  for (let x = -halfW(c, mz); x < halfW(c, mz); x += 7) mk += dq([c.p(x, Y + 0.01, mz), c.p(x + 3.5, Y + 0.01, mz), c.p(x + 3.5, Y + 0.01, mz + 0.18), c.p(x, Y + 0.01, mz + 0.18)]);
  ground += P(mk, c.air('#f2f0e8', mz), O(0.75));
  for (let i = 0; i < 4; i++) ground += textAt(c, X - 21 + i * 14, Y + 0.01, zf + 4.2, 1.4, `${'ABCD'[i]}${String(12 + i * 3)}`, c.air('#f2f0e8', zf + 4), { weight: 700 }).replace('<text ', '<text opacity=".7" ');
  const kr2 = r.fork('kegel');
  for (let i = 0; i < 3; i++) { const Zk = zf - kr2.range(0.5, 2.5), Xk = ((kr2.range(0.25, 0.75) * c.W - c.cx) * Zk) / c.f; items.push({ z: Zk, f: () => cone(c, Xk, Zk) }); }
  const wr = r.fork('arbeiter');
  for (let i = 0; i < 4; i++) {
    const Z = zf - wr.range(1.5, 4), Xw = ((wr.range(0.12, 0.7) * c.W - c.cx) * Z) / c.f;
    items.push({ z: Z, f: () => worker(c, Xw, Z, wr.fork(`w${i}`), i === 0 ? { hands: [[-10, 50], [14, 92]] } : {}) });
  }
  return { items, ground, people: 0, keep: () => false };
}


/** Passanten zwischen den Tiefen za und zb (gehen quer, einige mit Taschen), meldet einen Gehweg-Merkpunkt */
export function passers(c, items, za, zb, r, k) {
  if (zb <= za + 0.5) return;
  for (let i = 0; i < k; i++) {
    const Z = r.range(za, zb), X = ((r.range(0.04, 0.96) * c.W - c.cx) * Z) / c.f;
    spot(c, X, Z, 2.8, 0.45);   // Bewegtbild: Hindernis für Gehende (geht die Person selbst, braucht sie ihren Weg)
    items.push({ z: Z, f: ((X, Z, rr, i) => () => strolling(c, Z, 1.6 + (i % 3) * 0.7, i, () => human(c, X, Z, rr, { back: false })))(X, Z, r.fork(`p${i}`), i) });
  }
}

// ================================================================================================ Baustelle
const CONC = '#b9b4aa';
/** Gittermast-Strecke: zwei Gurte mit Ausfachung zwischen den Weltpunkten a und b (Höhe h quer nach oben) */
function truss(c, a, b, h, k, col, lw) {
  let d = seg(c, a, b) + seg(c, [a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]]);
  for (let i = 0; i < k; i++) {
    const t0 = i / k, t1 = (i + 1) / k, p0 = a.map((v, j) => v + (b[j] - v) * t0), p1 = a.map((v, j) => v + (b[j] - v) * t1);
    d += seg(c, p0, [p1[0], p1[1] + h, p1[2]]) + seg(c, [p1[0], p1[1] + h, p1[2]], p1);
  }
  return Ln(d, col, lw);
}
/** Turmdrehkran: Gittermast, Ausleger mit Laufkatze und Last, Gegenausleger mit Ballast; der Ausleger schwenkt */
export function towerCrane(c, X, Z, Hm, jib, dir, r, o = {}) {
  c.foot('Turmdrehkran', X, 0, Z);
  const col = o.col ?? '#e8b52a', dk = c.air(darken(col, 0.25), Z, 0.9), lc = c.air(col, Z, 0.9), lw = Math.max(0.6, c.sx(0.14, Z));
  c.shadowOn(castPole(c, X, Z, Hm * 0.7, 1.6, 0));
  let s = solid(c, X - 2.2, X + 2.2, 0, 1.2, Z - 2.2, Z + 2.2, '#8a8680', { snow: false });
  // Mast: vier Eckstiele, Diagonalen je 3 m
  let d = '';
  for (const dx of [-0.8, 0.8]) d += seg(c, [X + dx, 1.2, Z - 0.8], [X + dx, Hm, Z - 0.8]);
  for (let y = 1.2; y < Hm - 2.9; y += 3) d += seg(c, [X - 0.8, y, Z - 0.8], [X + 0.8, y + 3, Z - 0.8]) + seg(c, [X - 0.8, y + 3, Z - 0.8], [X + 0.8, y + 3, Z - 0.8]);
  s += Ln(d, lc, lw);
  // Drehbühne mit Führerhaus, Turmspitze mit Abspannung
  const top = Hm + 1.2;
  s += solid(c, X - 1.3, X + 1.3, Hm, top, Z - 1.3, Z + 1.3, col, { snow: false });
  s += solid(c, X + dir * 1.3 - (dir > 0 ? 0 : 1.6), X + dir * 1.3 + (dir > 0 ? 1.6 : 0), Hm - 2.2, Hm + 0.1, Z - 1.6, Z, '#e8e4dc', { snow: false, face: (nm, F, w, h) => (nm === 'front' ? P(F.q(0.15, 0.6, w - 0.15, h - 0.2), c.air('#2a3550', Z, 0.8)) : '') });
  const tip = [X, top + 7, Z];
  // schwenkende Teile: Ausleger, Gegenausleger, Ballast, Laufkatze, Seil, Last
  let g = truss(c, [X, top, Z], [X + dir * jib, top, Z], 1.6, Math.round(jib / 3), lc, lw);
  g += truss(c, [X, top, Z], [X - dir * jib * 0.3, top, Z], 0.9, 4, lc, lw);
  g += Ln(seg(c, tip, [X + dir * jib * 0.7, top + 1.6, Z]) + seg(c, tip, [X - dir * jib * 0.3, top + 0.9, Z]) + seg(c, [X - 0.6, top, Z], tip) + seg(c, [X + 0.6, top, Z], tip), dk, Math.max(0.5, lw * 0.7));
  const bx = X - dir * jib * 0.27;
  g += solid(c, Math.min(bx, bx - dir * 3), Math.max(bx, bx - dir * 3), top - 2.6, top, Z - 0.8, Z + 0.8, '#8a8680', { snow: false });
  // Werbetafel am Gegenausleger
  if (o.brand) g += textAt(c, X - dir * jib * 0.15, top + 0.35, Z - 0.9, 0.9, o.brand, c.air('#2a2c30', Z, 0.8), { weight: 800 });
  const tx = X + dir * (o.trolley ?? jib * 0.6), ly = o.loadY ?? top - 18;
  g += solid(c, tx - 0.7, tx + 0.7, top - 0.5, top, Z - 0.6, Z + 0.6, '#3a3c42', { snow: false });
  g += Ln(seg(c, [tx - 0.15, top - 0.5, Z], [tx - 0.15, ly + 1.4, Z]) + seg(c, [tx + 0.15, top - 0.5, Z], [tx + 0.15, ly + 1.4, Z]), '#25262a', Math.max(0.4, c.sx(0.04, Z)));
  g += solid(c, tx - 0.25, tx + 0.25, ly + 1, ly + 1.4, Z - 0.25, Z + 0.25, '#f2c230', { snow: false });
  // Last: Bündel Bewehrungsstahl an zwei Strängen
  g += Ln(seg(c, [tx, ly + 1, Z], [tx - 2.5, ly + 0.2, Z]) + seg(c, [tx, ly + 1, Z], [tx + 2.5, ly + 0.2, Z]), '#25262a', Math.max(0.4, c.sx(0.03, Z)));
  g += solid(c, tx - 3, tx + 3, ly - 0.3, ly + 0.2, Z - 0.4, Z + 0.4, '#7a4a32', { snow: false });
  const pv = c.p(X, top, Z);
  s += c.mirror == null ? spin('wcr', pv[0], pv[1], g, (16 + r.range(0, 6)).toFixed(1)) : g;
  if (c.T.night || c.T.lamps || c.T.wx) { const q = c.p(...tip); s += C(q[0], q[1], Math.max(1.2, c.sx(0.25, Z)), '#ff4a3a'); hook(c, { t: 'warn', x: q[0], y: q[1], r: Math.max(1, c.sx(0.3, Z)) }); }
  return s;
}
/** Rohbau: Geschossdecken auf Stützen, unten Fertigteilfassade, Mitte Gerüst mit Netz, oben Schalung und Bewehrung */
export function shell(c, x0, x1, z0, z1, fl, r, o = {}) {
  const fh = 3.1, Ht = fl * fh;
  let s = '';
  // dunkles Inneres (Kern) hinter der ersten Stützenreihe
  s += solid(c, x0 + 0.3, x1 - 0.3, 0, Ht - fh + 0.3, z0 + 5.5, z1 - 0.3, '#4a4846', { top: '#6a6660', snow: false });
  // Deckenuntersichten der ersten Achse (über Augenhöhe), Decken mit Stirn, Stützen
  for (let i = 1; i < fl; i++) {
    const y = i * fh;
    if (y - 0.3 > c.camY) s += flat(c, [[x0, z0], [x1, z0], [x1, z0 + 5.5], [x0, z0 + 5.5]], y - 0.3, c.air(darken(CONC, 0.35), z0));
  }
  for (let i = 0; i < fl; i++) {
    const y = i * fh;
    if (i < fl - 1 || o.topCols) for (let x = x0 + 0.2; x <= x1 - 0.2; x += (x1 - x0 - 0.4) / Math.round((x1 - x0) / 5.5)) {
      const ht = i === fl - 1 ? 1.2 : fh - 0.3;
      s += solid(c, x - 0.2, x + 0.2, y + 0.3, y + 0.3 + ht, z0 + 4.8, z0 + 5.2, darken(CONC, 0.15), { snow: false });
      s += solid(c, x - 0.2, x + 0.2, y + 0.3, y + 0.3 + ht, z0, z0 + 0.4, CONC, { snow: false });
    }
    s += solid(c, x0, x1, y, y + 0.3, z0, z1, CONC, { top: lighten(CONC, 0.06), snow: true });
  }
  // Fertigteilfassade unten (Fensteröffnungen), Gerüst mit Netz in der Mitte
  const facade = o.facade ?? 2;
  for (let i = 0; i < facade; i++) {
    const y = i * fh + 0.3;
    s += solid(c, x0, x1, y, y + fh - 0.3, z0 - 0.05, z0 + 0.2, o.wall ?? '#d8cdb8', { snow: false, face: (nm, F, w, h, nv, Z) => {
      if (nm !== 'front') return '';
      let d = '';
      for (let a = 1.2; a < w - 1.4; a += 2.75) d += F.q(a, 0.9, a + 1.4, 2.4);
      return P(d, c.air(i === 0 && o.glass ? mix(c.T.sky[2] ?? '#bcd', '#2a3550', 0.5) : '#2c2a28', Z, 0.8));
    } });
  }
  const sc0 = facade, sc1 = Math.min(fl - 1, facade + (o.scaffold ?? 2));
  if (sc1 > sc0) {
    const zs = z0 - 1.1, ya = sc0 * fh, yb = sc1 * fh + 1.1;
    let d = '';
    for (let x = x0 - 0.6; x <= x1 + 0.6; x += 2.5) d += seg(c, [x, 0, zs], [x, yb, zs]);
    for (let y = ya; y <= yb; y += 2) d += seg(c, [x0 - 0.6, y, zs], [x1 + 0.6, y, zs]);
    // Gerüst steht auf dem Boden (Stiele bis unten), Netz vor den oberen Lagen
    s += Ln(d, c.air('#8a9098', zs, 0.8), Math.max(0.5, c.sx(0.05, zs)));
    s += P(dq([c.p(x0 - 0.6, ya, zs - 0.05), c.p(x1 + 0.6, ya, zs - 0.05), c.p(x1 + 0.6, yb, zs - 0.05), c.p(x0 - 0.6, yb, zs - 0.05)]), c.air(o.net ?? '#3f7a52', zs, 0.8), O(0.5));
    if (o.banner) s += textAt(c, (x0 + x1) / 2, (ya + yb) / 2 - 0.4, zs - 0.08, Math.min(1.0, (yb - ya) * 0.2), o.banner, c.air('#f4f2ea', zs, 0.6));
  }
  // oben: Schalungstafeln und Bewehrung
  const yt = fl * fh - fh + 0.3;
  let rb = '';
  for (let x = x0 + 0.5; x < x1 - 0.3; x += 0.6) rb += seg(c, [x, yt, z0 + 0.6], [x, yt + 0.25, z0 + 0.6]);
  s += Ln(rb, c.air('#7a4a32', z0, 0.8), Math.max(0.4, c.sx(0.03, z0)));
  const fr = r.fork('schalung');
  for (let i = 0; i < 3; i++) { const x = fr.range(x0 + 2, x1 - 4); s += solid(c, x, x + 2.4, yt, yt + 2.7, z0 + 2 + i * 3, z0 + 2.2 + i * 3, '#e8c040', { snow: false }); }
  return s;
}
/** Bauzaun: Gitterfelder auf Betonfüßen, ein Feld mit Plane und Aufdruck */
export function siteFence(c, x0, x1, Z, gap, r, o = {}) {
  let s = '', posts = '', mesh = '';
  const h = 2.0;
  for (let x = x0; x < x1 - 0.1; x += 3.5) {
    if (gap && x + 3.5 > gap[0] && x < gap[1]) continue;
    c.foot('Bauzaun', x, 0, Z);
    s += solid(c, x - 0.3, x + 0.3, 0, 0.15, Z - 0.12, Z + 0.12, '#9a968e', { snow: false });
    posts += seg(c, [x, 0.1, Z], [x, h, Z]) + seg(c, [x + 3.45, 0.1, Z], [x + 3.45, h, Z]) + seg(c, [x, h, Z], [x + 3.45, h, Z]) + seg(c, [x, 0.15, Z], [x + 3.45, 0.15, Z]);
    if (c.sx(0.25, Z) > 2.2) for (let a = 0.25; a < 3.4; a += 0.25) mesh += seg(c, [x + a, 0.15, Z], [x + a, h, Z]);
  }
  s += P(dq([c.p(x0, 0.15, Z), c.p(x1, 0.15, Z), c.p(x1, h, Z), c.p(x0, h, Z)]), '#c8ccd0', O(0.08));
  s += Ln(mesh, c.air('#8a9098', Z, 0.7), 0.5, O(0.6)) + Ln(posts, c.air('#7a8088', Z, 0.7), Math.max(0.7, c.sx(0.04, Z)));
  // Planen mit Aufdruck
  for (const [bx, txt, sub, col] of o.banners ?? []) {
    s += P(dq([c.p(bx, 0.35, Z - 0.03), c.p(bx + 6.9, 0.35, Z - 0.03), c.p(bx + 6.9, 1.9, Z - 0.03), c.p(bx, 1.9, Z - 0.03)]), c.air(col, Z, 0.6));
    s += textAt(c, bx + 3.45, 1.25, Z - 0.05, 0.42, txt, '#ffffff', { weight: 800 }) + textAt(c, bx + 3.45, 0.7, Z - 0.05, 0.28, sub, 'rgba(255,255,255,.85)', { weight: 600 });
  }
  return s;
}
/** Bürocontainer der Baustelle (zwei übereinander), Außentreppe */
function siteOffice(c, X, Z, r) {
  c.foot('Baucontainer', X, 0, Z);
  shadowBox(c, X - 3, X + 3, Z, Z + 2.5, 5.4, 0, 0.35);
  let s = '';
  for (let k = 0; k < 2; k++) s += solid(c, X - 3, X + 3, k * 2.7, k * 2.7 + 2.6, Z, Z + 2.5, k ? '#e8e6e0' : '#2f5d8a', { snow: true, face: (nm, F, w, h, nv, ZZ) => (nm === 'front' ? P(F.q(0.8, 1.0, 2.0, 2.0) + F.q(3.4, 1.0, 4.6, 2.0), c.air(c.T.night || c.T.lamps ? '#ffd690' : mix(c.T.sky[2] ?? '#bcd', '#2a3550', 0.5), ZZ, 0.8)) + P(F.q(0, h - 0.18, w, h), darken(k ? '#e8e6e0' : '#2f5d8a', 0.2)) : '') });
  s += Ln(seg(c, [X + 3.2, 0, Z - 0.4], [X + 1.6, 2.7, Z - 0.4]) + seg(c, [X + 3.6, 1, Z - 0.4], [X + 1.9, 3.7, Z - 0.4]), c.air('#5a5e66', Z), Math.max(0.6, c.sx(0.06, Z)));
  return s;
}
/** Fahrmischer: Fahrerhaus, schräg liegende Trommel mit Spiralstreifen */
function mixer(c, X, Z, dir, r) {
  const L = 9, x0 = X - L / 2, x1 = X + L / 2;
  c.foot('Lkw', X, 0, Z);
  c.dim('Lkw', X, 0, Z, 3.9);
  shadowBox(c, x0, x1, Z, Z + 2.5, 3.9, 0, 0.45);
  const cab = dir > 0 ? [x1 - 2.3, x1] : [x0, x0 + 2.3];
  let s = rq(c, x0 + 0.3, 0.55, x1 - 0.3, 1.15, Z, c.air('#26282c', Z, 0.7));
  s += solid(c, cab[0], cab[1], 0.8, 3.3, Z, Z + 2.5, '#d8dad6', { snow: false, face: (nm, F, w, h, nv, ZZ) => (nm === 'front' ? P(F.q(dir > 0 ? 0.8 : 0.2, 1.5, dir > 0 ? 2.1 : 1.5, 2.35), c.air('#2a3550', ZZ, 0.7)) : '') });
  const d0 = dir > 0 ? x0 + 0.4 : x1 - 0.4, d1 = dir > 0 ? x1 - 2.7 : x0 + 2.7;
  const a = c.p(d0, 2.0, Z + 1.25), b = c.p(d1, 3.7, Z + 1.25), rr = c.sx(1.2, Z);
  const ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI, len = Math.hypot(b[0] - a[0], b[1] - a[1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  s += `<g transform="translate(${n(mx)} ${n(my)}) rotate(${n(ang)})">${E(0, 0, len / 2, rr, c.lgu([[0, c.air('#f2f0ea', Z)], [0.6, c.air('#c8c4bc', Z)], [1, c.air('#8a867e', Z)]], 0, -rr, 0, rr))}${Ln(`M${n(-len * 0.3)} ${n(-rr)}l${n(len * 0.15)} ${n(rr * 2)}M${n(-len * 0.05)} ${n(-rr)}l${n(len * 0.15)} ${n(rr * 2)}M${n(len * 0.2)} ${n(-rr * 0.9)}l${n(len * 0.12)} ${n(rr * 1.8)}`, c.air('#e05a2a', Z), Math.max(1, rr * 0.18))}</g>`;
  for (const wx of dir > 0 ? [x0 + 1.2, x0 + 2.5, x1 - 1.3] : [x1 - 1.2, x1 - 2.5, x0 + 1.3]) s += wheelSide(c, wx, 0, Z, 0.5);
  return s;
}
/** Bagger: Kettenlaufwerk, Oberwagen mit Kabine, Ausleger, Stiel und Löffel */
function excavator(c, X, Z, dir, r) {
  c.foot('Bagger', X, 0, Z);
  shadowBox(c, X - 2.5, X + 2.5, Z, Z + 3, 3, 0, 0.45);
  let s = solid(c, X - 2.4, X + 2.4, 0, 0.9, Z, Z + 0.7, '#2a2c30', { snow: false }) + solid(c, X - 2.4, X + 2.4, 0, 0.9, Z + 2.3, Z + 3, '#2a2c30', { snow: false });
  s += solid(c, X - 1.8, X + 1.4, 0.9, 2.1, Z + 0.3, Z + 2.7, '#e0a82a', { snow: false });
  s += solid(c, X + (dir > 0 ? 0 : -1.4), X + (dir > 0 ? 1.4 : 0), 2.1, 3.2, Z + 0.4, Z + 1.6, '#e0a82a', { snow: false, face: (nm, F, w, h, nv, ZZ) => (nm === 'front' ? P(F.q(0.15, 0.2, w - 0.15, h - 0.15), c.air('#2a3550', ZZ, 0.8)) : '') });
  const j = [X + dir * 0.8, 1.8, Z + 1.5], k = [X + dir * 4.2, 4.6, Z + 1.5], l = [X + dir * 6.4, 1.4, Z + 1.5];
  s += Ln(seg(c, j, k), c.air('#e0a82a', Z), Math.max(1.5, c.sx(0.55, Z)), ' stroke-linecap="round"') + Ln(seg(c, k, l), c.air('#d09a22', Z), Math.max(1.2, c.sx(0.4, Z)), ' stroke-linecap="round"');
  const q = c.p(...l), w = c.sx(0.8, Z);
  s += P(`M${n(q[0])} ${n(q[1])}l${n(dir * w)} ${n(w * 0.2)}l${n(-dir * w * 0.3)} ${n(w * 0.9)}l${n(-dir * w * 0.9)} ${n(-w * 0.3)}z`, c.air('#3a3c42', Z));
  return s;
}
/** Paletten mit Steinen, Bewehrungsstapel, Mulde mit Schutt */
function material(c, X, Z, r, kind) {
  c.foot('Baumaterial', X, 0, Z);
  if (kind === 'steine') { shadowBox(c, X - 0.6, X + 0.6, Z, Z + 1, 1.1, 0, 0.3); return solid(c, X - 0.6, X + 0.6, 0, 0.15, Z, Z + 1, '#a88a5a', { snow: false }) + solid(c, X - 0.55, X + 0.55, 0.15, 1.1, Z + 0.05, Z + 0.95, '#b8503a', { snow: true, face: (nm, F, w, h) => (nm === 'front' && c.sx(0.25, Z) > 2 ? Ln(`M${n(F.pt(0, h / 3)[0])} ${n(F.pt(0, h / 3)[1])}H${n(F.pt(w, h / 3)[0])}M${n(F.pt(0, 2 * h / 3)[0])} ${n(F.pt(0, 2 * h / 3)[1])}H${n(F.pt(w, 2 * h / 3)[0])}`, '#8a3a2a', 0.6) : '') }) + P(dq([c.p(X - 0.56, 0.2, Z + 0.04), c.p(X + 0.56, 0.2, Z + 0.04), c.p(X + 0.56, 1.12, Z + 0.04), c.p(X - 0.56, 1.12, Z + 0.04)]), '#ffffff', O(0.12)); }
  if (kind === 'mulde') { shadowBox(c, X - 2, X + 2, Z, Z + 1.8, 1.4, 0, 0.35); const a = c.p(X - 2, 1.4, Z), b = c.p(X + 2, 1.4, Z), t = c.p(X, 2.0, Z + 0.9); return solid(c, X - 2, X + 2, 0, 1.4, Z, Z + 1.8, '#c0502a', { top: '#7a6a5a', snow: false }) + P(`M${n(a[0])} ${n(a[1])}Q${n(t[0])} ${n(t[1] - c.sx(0.6, Z))} ${n(b[0])} ${n(b[1])}z`, c.air('#8a7a6a', Z)); }
  shadowBox(c, X - 3, X + 3, Z, Z + 0.8, 0.5, 0, 0.3);
  let d = '';
  for (let i = 0; i < 6; i++) d += seg(c, [X - 3, 0.1 + (i % 3) * 0.12, Z + i * 0.12], [X + 3, 0.1 + (i % 3) * 0.12, Z + i * 0.12]);
  return solid(c, X - 2.6, X - 2.3, 0, 0.12, Z, Z + 0.8, '#8a6a4a', { snow: false }) + solid(c, X + 2.3, X + 2.6, 0, 0.12, Z, Z + 0.8, '#8a6a4a', { snow: false }) + Ln(d, c.air('#6a3a2a', Z), Math.max(0.6, c.sx(0.05, Z)));
}
function siteItems(c, p, pl, r, sc, stage = 'rohbau') {
  const items = [], X = pl.X, Z0 = pl.Z;
  const bw = pl.dims.w * 0.6, x0 = X - bw / 2, x1 = X + bw / 2, z1 = Z0 + pl.d;
  const fl = stage === 'bagger' ? 2 : stage === 'geruest' ? 7 : 6;
  const cr = r.fork('kran'), dir = cr.sign(), Xc = dir > 0 ? x0 - 5 : x1 + 5, Zc = Z0 + 5, Hm = fl * 3.1 + 22;
  items.push({ z: Zc, f: () => towerCrane(c, Xc, Zc, Hm, bw * 1.05, dir, cr, { brand: 'BAUKRAFT', trolley: bw * cr.range(0.35, 0.8), loadY: fl * 3.1 + cr.range(2, 7) }) });
  items.push({ z: Z0, f: () => {
    c.foot('Rohbau', X, 0, Z0 - 0.5);
    shadowBox(c, x0, x1, Z0, z1, fl * 3.1, 0, 0.45);
    if (stage === 'bagger') {
      // Baugrube: Erdkante vorn, zwei Geschosse Keller und Erdgeschoss, Bagger davor
      return shell(c, x0, x1, Z0, z1, fl, r.fork('bau'), { facade: 0, scaffold: 0, topCols: true });
    }
    return shell(c, x0, x1, Z0, z1, fl, r.fork('bau'), stage === 'geruest' ? { facade: 3, scaffold: 4, banner: 'QUARTIERBAU WOHNEN', glass: true, net: r.pick(['#3f7a52', '#2f5d8a', '#e8e4dc']), topCols: false } : { facade: 2, scaffold: 2, topCols: true });
  } });
  // Bauzaun mit Einfahrt, Planen mit Projektname, Fahrmischer in der Einfahrt
  const Zf = Z0 - 7, hwf = halfW(c, Zf, 1.05), gx = X + dir * r.range(2, 6), gap = [gx - 4.5, gx + 4.5];
  const ban = [[x0 + 0.2, 'NEUBAU LINDENHÖHE', '48 Wohnungen · Quartierbau Wohnen', '#2f5d8a'], [x1 - 7.2, 'HIER ENTSTEHEN', 'Wohnen am Park · Bezug Frühjahr', '#3f7a52']].filter(([bx]) => bx + 7 < gap[0] || bx > gap[1]);
  items.push({ z: Zf, f: () => siteFence(c, -hwf, hwf, Zf, gap, r.fork('zaun'), { banners: ban }) });
  const mr = r.fork('mischer');
  items.push({ z: Zf + 2.5, f: () => mixer(c, gx + dir * 1.5, Zf + 2.5, -dir, mr) });
  // innerhalb: Container, Material, Bagger (Baugrube) oder Mulde, Arbeiter
  const ir = r.fork('innen');
  items.push({ z: Z0 - 3.5, f: () => siteOffice(c, dir > 0 ? x1 + 4.5 : x0 - 4.5, Z0 - 3.5, ir) });
  items.push({ z: Z0 - 2, f: () => material(c, X + ir.range(-bw * 0.3, bw * 0.3), Z0 - 2, ir, 'steine') });
  items.push({ z: Z0 - 4.6, f: () => material(c, X - dir * ir.range(2, 6), Z0 - 4.6, ir, 'stahl') });
  if (stage === 'bagger') items.push({ z: Z0 - 4, f: () => excavator(c, X - dir * bw * 0.25, Z0 - 4, dir, ir) });
  else items.push({ z: Z0 - 3, f: () => material(c, X - dir * (bw * 0.5 - 2), Z0 - 3, ir, 'mulde') });
  // Bewegtbild: Grundrisse als Hindernisse für Gehende (Lage des Materials wird erst beim Zeichnen ausgewürfelt:
  // ganzer Bereich); Bauzaun als Linie über die ganze Breite
  spot(c, gx + dir * 1.5, Zf + 3.75, 5, 1.5);
  spot(c, dir > 0 ? x1 + 4.5 : x0 - 4.5, Z0 - 2.25, 3.8, 1.4);
  spot(c, X, Z0 - 1.5, bw * 0.3 + 0.7, 0.6);
  spot(c, X - dir * 4, Z0 - 4.2, 5.2, 0.5);
  if (stage === 'bagger') spot(c, X - dir * bw * 0.25 + dir * 2, Z0 - 2.5, 4.8, 1.6);
  else spot(c, X - dir * (bw * 0.5 - 2), Z0 - 2.1, 2.2, 1);
  spot(c, 0, Zf + 0.06, 1e4, 0.2);
  const wr = r.fork('arbeiter');
  for (let i = 0; i < 4; i++) { const Z = Z0 - wr.range(1, 5), Xw = X + wr.range(-bw * 0.45, bw * 0.45); spot(c, Xw, Z); items.push({ z: Z, f: () => worker(c, Xw, Z, wr.fork(`w${i}`), i === 1 ? { hands: [[-14, 70], [12, 50]] } : {}) }); }
  // Arbeiter oben auf der Decke (stehen auf der obersten Decke: eigener Boden im Grundriss)
  const yt = (fl - 1) * 3.1 + 0.3;
  if (stage !== 'bagger') for (let i = 0; i < 3; i++) { const Zt = Z0 + 1 + wr.range(0, 3), Xt = x0 + bw * (0.2 + i * 0.3) + wr.range(-1, 1); items.push({ z: Zt, f: () => worker(c, Xt, Zt, wr.fork(`o${i}`), { Y: yt }) }); }
  // Gehweg vor dem Zaun: parkende Autos am Rand, Laternen, Passanten, Merkpunkt für Vorbeigehende
  const Zw = Zf - 2.5, pr = r.fork('parken');
  for (let i = 0; i < 3; i++) {
    const Zp = Zf - 1.3, Xp = (i % 2 ? 1 : -1) * (bw * 0.55 + 3 + Math.floor(i / 2) * 5.2) + pr.range(-0.5, 0.5);
    if (Math.abs(Xp - gx) < 6) continue;
    spot(c, Xp, Zp + 0.9, 2.5, 1.1);
    items.push({ z: Zp, f: () => car(c, Xp, Zp, pr.sign(), pr.pick(['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40', '#9aa2ac']), pr) });
  }
  for (const sd of [-1, 1]) { const Zl = Zw, Xl = sd * bw * 0.75; spot(c, Xl, Zl, 0.3); items.push({ z: Zl, f: () => lamp(c, Xl, Zl, -sd) }); }
  for (const sd of [-1, 1]) { const Zt = Zw + 0.4, Xt = sd * (bw * 0.75 + 6); spot(c, Xt, Zt, 0.7); items.push({ z: Zt, f: () => realTree(c, Xt, Zt, r.fork(`baum${sd}`), 9) }); }
  passers(c, items, zNear(c, 0, 4) * 1.1, Zw, r.fork('passanten'), 5);
  // Bewegtbild: Gehweg vor dem Bauzaun (von hoch oben gesehen) als Bahn für Passanten, hinter dem Zaun eine Bahn
  // zwischen Material und Container für Arbeiter mit Helm und Warnjacke; frei von allen Grundrissen
  const walk = (Xq, Zq) => Zq < Zf - 0.7 && clearOf(c, Xq, Zq);
  const hwf2 = halfW(c, Zw, 1.0), lr = r.fork('bahnen');
  const lanes = [
    { z0: Math.max(zNear(c, 0, 12) + 0.3, Zw - 3), z1: Zw - 0.7, x0: -hwf2, x1: hwf2, k: 1, ok: walk },
    { z0: Zf + 0.9, z1: Z0 - 1.1, x0: Math.max(-hwf, x0 - 8), x1: Math.min(hwf, x1 + 8), k: 1, ok: (Xq, Zq) => Zq > Zf + 0.6 && Zq < Z0 - 0.6,
      o: { coat: lr.pick(['#f07a28', '#e8d22a']), cap: lr.pick(['#f4f1e8', '#f2c230', '#e8e4dc']), kind: 'jacke' } },
  ];
  for (const it of strollers(c, lanes)) items.push(it);
  return { items, people: 3, keep: (Xp, Zp) => Zp < Zf - 1, walk };
}


// ================================================================================================ Energie
/** Windenergieanlage mit Rotor zur Kamera (dreht sich in der Animationsebene um die Nabe) */
function windTurbine(c, X, Z, r, o = {}) {
  const Y = c.ground(X, Z), hh = o.hh ?? 105, R0 = o.R0 ?? 58;
  c.foot('Windrad', X, Y, Z);
  const col = c.air(c.shade('#f2f3f4', [0, 0, -1]), Z, 0.9), dk = c.air(c.shade('#c8ccd0', [0, 0, -1]), Z, 0.9);
  c.shadowOn(castPole(c, X, Z, hh * 0.6, 4.2, Y));
  const b = c.p(X, Y, Z), t = c.p(X, Y + hh, Z), w0 = c.sx(4.4, Z), w1 = c.sx(2.4, Z);
  let s = '';
  // Fundament, Turm (konisch, Lichtkante), Tür und Trafostation am Fuß
  if (c.sx(1, Z) > 1.5) s += solid(c, X - 3, X + 3, Y, Y + 0.4, Z - 3, Z + 3, '#a8a49c', { snow: true });
  s += P(`M${n(b[0] - w0 / 2)} ${n(b[1])}L${n(t[0] - w1 / 2)} ${n(t[1])}L${n(t[0] + w1 / 2)} ${n(t[1])}L${n(b[0] + w0 / 2)} ${n(b[1])}z`, c.lgu([[0, c.side > 0 ? dk : col], [0.55, col], [1, c.side > 0 ? col : dk]], b[0] - w0 / 2, 0, b[0] + w0 / 2, 0));
  if (c.sx(1, Z) > 2.5) {
    s += P(dq([c.p(X - 0.5, Y + 0.4, Z - 2.2), c.p(X + 0.5, Y + 0.4, Z - 2.2), c.p(X + 0.5, Y + 2.6, Z - 2.2), c.p(X - 0.5, Y + 2.6, Z - 2.2)]), c.air('#7a8088', Z));
    s += P(dq([c.p(X - 2.2, Y, Z - 2.2), c.p(X + 2.2, Y, Z - 2.2), c.p(X + 2.2, Y + 3.2, Z - 2.2), c.p(X - 2.2, Y + 3.2, Z - 2.2)]).replace(/z$/, 'z'), 'none');
    s += solid(c, X + 5, X + 8, Y, Y + 2.6, Z - 4, Z - 1.5, '#d8d4c8', { snow: true });
  }
  // Gondel (zeigt zur Kamera: von vorn als abgerundeter Kasten), Nabe
  const gw = c.sx(4.2, Z), gh = c.sx(4, Z);
  s += R(t[0] - gw / 2, t[1] - gh * 0.55, gw, gh, col, ` rx="${n(gh * 0.35)}"`) + R(t[0] - gw / 2, t[1] + gh * 0.15, gw, gh * 0.3, dk, ` rx="${n(gh * 0.15)}" opacity=".6"`);
  // Rotor: drei Blätter, schmal und spitz zulaufend; Rotorebene parallel zum Bild
  const rr = c.sx(R0, Z), a0 = r.range(0, 2.1);
  let bl = '';
  for (let i = 0; i < 3; i++) {
    const a = a0 + (i * Math.PI * 2) / 3, ca = Math.cos(a), sa = Math.sin(a), nx = -sa, ny = ca;
    const root = c.sx(1.4, Z), mid = c.sx(2.0, Z), tip = c.sx(0.35, Z);
    const P0 = [t[0] + ca * rr * 0.06, t[1] - sa * rr * 0.06], P1 = [t[0] + ca * rr * 0.28, t[1] - sa * rr * 0.28], P2 = [t[0] + ca * rr, t[1] - sa * rr];
    bl += `M${n(P0[0] + nx * root)} ${n(P0[1] - ny * root)}L${n(P1[0] + nx * mid)} ${n(P1[1] - ny * mid)}L${n(P2[0] + nx * tip)} ${n(P2[1] - ny * tip)}L${n(P2[0] - nx * tip * 0.4)} ${n(P2[1] + ny * tip * 0.4)}L${n(P1[0] - nx * mid * 0.25)} ${n(P1[1] + ny * mid * 0.25)}L${n(P0[0] - nx * root * 0.6)} ${n(P0[1] + ny * root * 0.6)}z`;
    if (o.marks && rr > 60) bl += `M${n(t[0] + ca * rr * 0.86 + nx * tip * 1.6)} ${n(t[1] - sa * rr * 0.86 - ny * tip * 1.6)}L${n(P2[0] + nx * tip)} ${n(P2[1] - ny * tip)}L${n(P2[0] - nx * tip * 0.4)} ${n(P2[1] + ny * tip * 0.4)}L${n(t[0] + ca * rr * 0.86 - nx * tip * 0.6)} ${n(t[1] - sa * rr * 0.86 + ny * tip * 0.6)}z`;
  }
  let rot = P(bl, col) + C(t[0], t[1], c.sx(1.9, Z), lighten(col, 0.05)) + C(t[0], t[1], c.sx(1.9, Z), 'none', ` stroke="${dk}" stroke-width="${n(Math.max(0.4, c.sx(0.25, Z)))}"`);
  s += c.mirror == null && !o.still ? spin('wrt', t[0], t[1], rot, (o.dur ?? r.range(5.5, 8)).toFixed(1)) : rot;
  if (c.T.night || c.T.lamps) { s += C(t[0], t[1] - gh * 0.55, Math.max(1.2, c.sx(0.6, Z)), '#ff4a3a'); hook(c, { t: 'warn', x: t[0], y: t[1] - gh * 0.55, r: Math.max(1, c.sx(0.6, Z)) }); }
  return s;
}
/** Kleintransporter (Servicewagen) längs x */
export function van(c, X, Z, dir, col, r, label = '') {
  const Y = c.ground(X, Z), L = 5.4, x0 = X - L / 2, x1 = X + L / 2, wd = 2.0;
  c.foot('Auto', X, Y, Z);
  c.dim('Auto', X, Y, Z, Y + 1.6);
  shadowBox(c, x0, x1, Z, Z + wd, 2.3, Y, 0.45);
  let s = solid(c, x0, x1, Y + 0.35, Y + 2.3, Z, Z + wd, col, { snow: true, face: (nm, F, w, h, nv, ZZ) => {
    if (nm !== 'front') return '';
    const gl = c.air(mix('#2a3550', c.T.sky[2] ?? '#bcd', 0.35), ZZ, 0.7);
    return P(dir > 0 ? F.q(w - 1.5, 1.1, w - 0.2, 1.8) : F.q(0.2, 1.1, 1.5, 1.8), gl) + P(F.q(0, 0, w, 0.18), '#2a2c30') + P(F.q(0.3, 0.55, w - 0.3, 0.68), c.air('#f2c230', ZZ, 0.7));
  } });
  if (label) s += textAt(c, X - dir * 0.6, Y + 1.15, Z - 0.02, 0.32, label, c.air('#2a2c30', Z, 0.7), { weight: 800 });
  for (const wx of [x0 + 1, x1 - 1]) s += wheelSide(c, wx, Y, Z, 0.36);
  return s;
}
/** Schafe (grasen zwischen den Modulreihen) */
function sheep(c, X, Z, r) {
  const Y = c.ground(X, Z);
  c.foot('Schaf', X, Y, Z);
  const [x, y] = c.p(X, Y, Z), s0 = c.sx(1, Z), d = r.sign();
  if (s0 < 2) return '';
  c.shadowOn(contact(c, X, Y, Z, 1.1, 0.5, 0.3));
  return Ln(`M${n(x - 0.35 * s0)} ${n(y)}v${n(-0.4 * s0)}M${n(x + 0.35 * s0)} ${n(y)}v${n(-0.4 * s0)}`, '#3a3634', Math.max(0.6, 0.08 * s0)) + E(x, y - 0.55 * s0, 0.55 * s0, 0.3 * s0, c.air('#ece6da', Z)) + E(x + d * 0.6 * s0, y - 0.62 * s0, 0.17 * s0, 0.13 * s0, '#3a3634');
}
function windparkItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z;
  // Anlagen in zwei schrägen Reihen in die Tiefe, die vorderste groß
  const wr = r.fork('anlagen');
  const pos = [[X, Z0]];
  const sd = wr.sign();
  for (let i = 1; i < 7; i++) pos.push([X + sd * (i * wr.range(55, 75)) - sd * (i > 3 ? 360 : 0), Z0 + i * wr.range(110, 160)]);
  pos.forEach(([Xt, Zt], i) => items.push({ z: Zt, f: () => windTurbine(c, Xt, Zt, wr.fork(`t${i}`), { marks: true, dur: wr.range(5.5, 8.5) }) }));
  // Zufahrt (Schotterweg) zur vorderen Anlage, Kranstellfläche, Servicewagen und Techniker
  const za = zNear(c, 0, 0);
  const ground = flat(c, [[X - 2.6, Z0 - 6], [X + 2.6, Z0 - 6], [X * 0.2 + 2.2, za], [X * 0.2 - 2.2, za]], 0.01, c.air(c.T.snow ? '#e4e8ec' : '#b4aa94', Z0 * 0.5))
    + flat(c, [[X - 14, Z0 - 8], [X + 14, Z0 - 8], [X + 14, Z0 + 10], [X - 14, Z0 + 10]], 0.01, c.air(c.T.snow ? '#e8ecf0' : '#a8a08c', Z0));
  // Servicewagen nah an der Kamera auf dem Weg, Technikerin und Techniker mit Blick zur Anlage
  const vr = r.fork('service'), Zv = Math.max(za * 2.2, 14), Xv = X * 0.2 + (Zv - za) / (Z0 - 6 - za) * (X * 0.8) + 3.6;
  items.push({ z: Zv, f: () => van(c, Xv, Zv, vr.sign(), '#f2f2ee', vr, 'SERVICE') });
  for (let i = 0; i < 2; i++) { const Zw = Zv - vr.range(1.2, 3), Xw = Xv - vr.range(2, 5); items.push({ z: Zw, f: () => worker(c, Xw, Zw, vr.fork(`w${i}`), { back: i === 0, hands: i ? [[-10, 50], [14, 96]] : undefined }) }); }
  // Feldrand: Hecke und Bäume seitlich, Ackerfrucht vorn
  for (let i = 0; i < 6; i++) { const Zt = vr.range(30, 160), Xt = ((vr.pick([vr.range(0.02, 0.2), vr.range(0.8, 0.98)]) * c.W - c.cx) * Zt) / c.f; items.push({ z: Zt, f: ((Xt, Zt, rr) => () => realTree(c, Xt, Zt, rr, rr.range(7, 11)))(Xt, Zt, vr.fork(`b${i}`)) }); }
  return { items, ground, people: 0, keep: () => false };
}
function solarItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T;
  const za = zNear(c, 0, 0), sd = X > 0 ? -1 : 1;
  const xa = -halfW(c, Z0 + 140, 1.2), xb = halfW(c, Z0 + 140, 1.2);
  const glass = (Z) => c.air(mix('#1a2a48', T.sky[1] ?? '#9bc', T.night ? 0.1 : 0.32), Z);
  // Modulreihen: Unterkante 0,8 m, Oberkante 2,6 m, 4 m tief, Abstand 8 m; ein Mittelweg bleibt frei
  const wx0 = X - 2.2, wx1 = X + 2.2;
  let k = 0;
  for (let Z = Math.max(za + 1, Z0 - 18); Z < Z0 + 150 && k < 18; Z += 8 + k * 0.6, k++) {
    const rows = [[xa, wx0], [wx1, xb]];
    items.push({ z: Z, f: ((Z) => () => {
      let s = '';
      const big = c.sx(1, Z) > (c.lite ? 22 : 13);
      for (const [x0, x1] of rows) {
        c.foot('Solargestell', x0 + 2, 0, Z + 3.4);
        const q = dq([c.p(x0, 0.8, Z), c.p(x1, 0.8, Z), c.p(x1, 2.6, Z + 3.4), c.p(x0, 2.6, Z + 3.4)]);
        if (c.sx(1, Z) > 3) { let d = ''; for (let x = x0 + 1; x < x1; x += 4) d += seg(c, [x, 0, Z + 3.2], [x, 2.5, Z + 3.2]) + seg(c, [x, 0, Z + 0.3], [x, 0.85, Z + 0.3]); s += Ln(d, c.air('#6a6e76', Z), Math.max(0.5, c.sx(0.08, Z))); }
        s += P(q, c.lgu([[0, lighten(glass(Z), T.night ? 0 : 0.18)], [1, glass(Z)]], 0, c.p(0, 2.6, Z + 3.4)[1], 0, c.p(0, 0.8, Z)[1]));
        if (big) {
          let d = '';
          for (let x = x0; x < x1; x += 1.05) d += seg(c, [x, 0.8, Z], [x, 2.6, Z + 3.4]);
          d += seg(c, [x0, 1.7, Z + 1.7], [x1, 1.7, Z + 1.7]);
          s += Ln(d, c.air('#c8d0dc', Z), Math.max(0.4, c.sx(0.025, Z)), O(0.55));
        }
        if (T.snow) s += P(q, '#f2f5f8', O(0.65));
        c.shadowOn(castBox(c, x0, x1, Z, Z + 3.4, 1.6, 0));
      }
      return s;
    })(Z) });
  }
  // Wechselrichterstation, Zaun vorn, Wartungswagen auf dem Mittelweg, Techniker, Schafe
  const zr = r.fork('dinge');
  // Wechselrichterstation am Ende des Mittelwegs
  items.push({ z: Z0 + 150, f: () => { c.foot('Station', X, 0, Z0 + 150); return solid(c, X - 3, X + 3, 0, 2.8, Z0 + 150, Z0 + 152.5, '#d8d4c8', { snow: true }); } });
  const ground = flat(c, [[wx0 + 0.4, za], [wx1 - 0.4, za], [wx1 - 0.4, Z0 + 150], [wx0 + 0.4, Z0 + 150]], 0.01, c.air(T.snow ? '#e4e8ec' : '#b4aa94', Z0));
  items.push({ z: Z0 + 14, f: () => van(c, X + 0.2, Z0 + 14, zr.sign(), '#e8e6e0', zr, 'SOLARFELD') });
  for (let i = 0; i < 3; i++) { const Zw = Z0 + zr.range(7, 12), Xw = X + (i - 1) * 1.6 + zr.range(-0.4, 0.4); items.push({ z: Zw, f: () => worker(c, Xw, Zw, zr.fork(`w${i}`), i === 1 ? { hands: [[-12, 55], [10, 60]], back: true } : {}) }); }
  if (!T.snow) for (let i = 0; i < 7; i++) { const Zs2 = Z0 + zr.range(6, 45), Xs = X + zr.sign() * zr.range(4, 16); items.push({ z: Zs2, f: ((Xs, Zs2, rr) => () => sheep(c, Xs, Zs2, rr))(Xs, Zs2, zr.fork(`s${i}`)) }); }
  const Zf = Math.max(za + 0.6, Z0 - 20);
  items.push({ z: Zf, f: () => fence(c, -halfW(c, Zf), halfW(c, Zf), Zf, 0, 2.0, '#6a7078') });
  return { items, ground, people: 0, keep: () => false };
}

// ================================================================================================ Verzeichnis
/** Baustelle: kein Platzschmuck; die oberste Decke des Rohbaus ist im Grundriss begehbarer Boden */
function siteGround(c, p, pl) {
  pl.noPlaza = true; pl.noFlags = true; pl.noTrees = true;
  const g0 = c.ground, bw = pl.dims.w * 0.6, x0 = pl.X - bw / 2, x1 = pl.X + bw / 2;
  const fl = p.motif === 'bagger' ? 2 : p.motif === 'geruest' ? 7 : 6, yt = (fl - 1) * 3.1 + 0.3;
  c.ground = (X, Z) => (X > x0 + 0.3 && X < x1 - 0.3 && Z > pl.Z + 0.5 && Z < pl.Z + pl.d - 0.5 ? yt : g0(X, Z));
}
const LOWF = { wide: 0.3, close: 0.34, low: 0.2, high: 0.45 };

// ================================================================================================ Krankenhaus
/** Rettungswagen: Kofferaufbau mit Warnstreifen, Fahrerhaus, Blaulicht (blinkt in der Animationsebene) */
function ambulance(c, X, Z, dir, r, o = {}) {
  const Y = c.ground(X, Z), L = 6.6, x0 = X - L / 2, x1 = X + L / 2, wd = 2.2;
  c.foot('Auto', X, Y, Z);
  c.dim('Auto', X, Y, Z, Y + 1.6);
  if (o.shadow !== false) shadowBox(c, x0, x1, Z, Z + wd, 2.8, Y, 0.45);
  const cab0 = dir > 0 ? x1 - 1.9 : x0, cab1 = cab0 + 1.9, bx0 = dir > 0 ? x0 : x0 + 1.9, bx1 = bx0 + 4.7;
  const red = c.air('#d8342a', Z, 0.7), yel = c.air('#f2c230', Z, 0.7);
  let s = solid(c, bx0, bx1, Y + 0.45, Y + 2.85, Z, Z + wd, '#f2f2ee', { snow: true, face: (nm, F, w) => {
    if (nm !== 'front') return '';
    let t = P(F.q(0, 0.5, w, 0.75), red) + P(F.q(0, 0.75, w, 0.92), yel) + P(F.q(0, 0, w, 0.12), '#3a3c40');
    const wx = dir > 0 ? 0.5 : w - 1.6;
    t += P(F.q(wx, 1.5, wx + 1.1, 2.1), c.air(mix('#2a3550', c.T.sky[2] ?? '#bcd', 0.35), Z, 0.7));
    return t;
  } });
  s += solid(c, cab0, cab1, Y + 0.45, Y + 2.25, Z, Z + wd, '#f2f2ee', { snow: true, face: (nm, F, w) => {
    if (nm !== 'front') return '';
    const gl = c.air(mix('#2a3550', c.T.sky[2] ?? '#bcd', 0.35), Z, 0.7);
    return P(dir > 0 ? F.q(0.25, 1.05, w - 0.15, 1.65) : F.q(0.15, 1.05, w - 0.25, 1.65), gl) + P(F.q(0, 0.5, w, 0.75), red) + P(F.q(0, 0.75, w, 0.92), yel);
  } });
  s += textAt(c, (bx0 + bx1) / 2, Y + 1.72, Z - 0.02, 0.36, 'RETTUNGSDIENST', red, { weight: 800 });
  for (const wx of [x0 + 1.1, x1 - 1.1]) s += wheelSide(c, wx, Y, Z, 0.38);
  // Blaulichter auf Fahrerhaus und Koffer
  for (const [bx, by] of [[cab0 + 0.95, Y + 2.25], [dir > 0 ? bx0 + 0.3 : bx1 - 0.3, Y + 2.85]]) {
    const q = c.p(bx, by + 0.1, Z + 0.3), rr = Math.max(1, c.sx(0.2, Z));
    s += R(q[0] - rr * 1.6, q[1] - rr, rr * 3.2, rr * 1.6, c.air(o.on ? '#5a8cff' : '#3a5fae', Z, 0.6));
    if (o.on && c.mirror == null) { s += glow({ ...c, L: 3 }, q[0], q[1], rr * 5, '#6a9aff', '#eaf0ff', 0.7); hook(c, { t: 'led', x: q[0], y: q[1], r: rr * 3, col: '#4a7dff' }); }
  }
  return s;
}

/** Sanitäter (rote Jacke mit Reflexstreifen) oder Pflegekraft (hell) */
const medic = (c, X, Z, r, kind, o = {}) => standing(c, X, Z, r, kind === 'pflege' ? { coat: r.pick(['#f2f4f6', '#cfe2ee', '#9cc7c4']), pants: '#e8ecef', ...o } : { coat: '#d23a2a', pants: '#2a2e3a', vest: '#f2c230', ...o });

function hospitalItems(c, p, pl, r, sc, kind = 'klinik') {
  const items = [], X = pl.X, Z0 = pl.Z, small = kind === 'pflege';
  const bw = small ? 30 : 46, d = 14, fl = small ? 4 : 8, fh = 3.4, H = fl * fh + 1, x0 = X - bw / 2, x1 = X + bw / 2;
  const wall = small ? '#ece2d0' : '#eef0ee', band = small ? '#b8865a' : '#2f6f9a', dir = r.sign();
  // Hauptbau: Fensterbänder, verglaster Treppenhausturm, Schriftzug auf dem Dach
  items.push({ z: Z0, f: () => {
    c.foot('Klinik', X, 0, Z0 - 0.5);
    shadowBox(c, x0, x1, Z0, Z0 + d, H, 0, 0.45);
    let s = solid(c, x0, x1, 0, H, Z0, Z0 + d, wall, { face: (nm, F, w, h, nv, ZZ) => {
      if (nm === 'top') return '';
      let t = '';
      for (let j = 1; j < fl; j++) t += F.q(0, j * fh + 0.95, w, j * fh + 1.25);
      t = P(t, c.air(band, ZZ, 0.8), O(0.85));
      t += windows(c, F, w, h - 1, ZZ, r.fork(nm), { dx: 3.6, ww: 2.6, wh: 1.45, y0: fh + 1.45, dy: fh, glass: mix('#3a5a7a', c.T.sky[2] ?? '#9ab', 0.4) });
      return t + P(F.q(0, h - 0.5, w, h), c.air(darken(wall, 0.12), ZZ, 0.8));
    } });
    const tx = dir > 0 ? x1 - 9 : x0 + 5;
    s += solid(c, tx, tx + 4, 0, H + 2.4, Z0 - 0.6, Z0 + 0.4, mix(band, '#9ab4c8', 0.5), { face: (nm, F, w, h, nv, ZZ) => (nm === 'front' ? P(F.q(0.3, 1, w - 0.3, h - 0.6), c.air(mix('#2a4a6a', c.T.sky[2] ?? '#9ab', 0.45), ZZ, 0.7)) : '') });
    const name = small ? 'HAUS AM LINDENHAIN' : 'KREISKLINIKUM', ts = small ? 1.2 : 1.6, tw = name.length * ts * 0.36 + 1.2;
    s += rq(c, X - tw, H + 0.3, X + tw, H + 2.5, Z0 + 1, c.air('#f6f6f2', Z0, 0.7));
    s += textAt(c, X, H + 0.8, Z0 + 0.98, ts, name, c.air(band, Z0, 0.7), { weight: 800, ls: 1 });
    // Haupteingang mit Vordach
    const ex = X - dir * 6;
    s += door(c, ex - 1.3, 0, Z0 - 0.02, 2.4, { h: 2.6, frame: '#5a6068' }) + door(c, ex + 1.3, 0, Z0 - 0.02, 2.4, { h: 2.6, frame: '#5a6068' });
    s += solid(c, ex - 4.5, ex + 4.5, 3.1, 3.5, Z0 - 4, Z0, '#d8dcdc', { snow: true });
    for (const px of [ex - 4.2, ex + 4.2]) s += solid(c, px - 0.12, px + 0.12, 0, 3.1, Z0 - 3.9, Z0 - 3.65, '#9aa0a8', { snow: false });
    s += textAt(c, ex, 3.18, Z0 - 4.02, 0.32, 'Haupteingang', c.air('#2a3a4a', Z0, 0.7), { weight: 700 });
    return s;
  } });
  // Notaufnahme: Flachbau vorn seitlich mit Vordach, rotem Schriftband, Rettungswagen davor
  const wx0 = dir > 0 ? X + 2 : X - bw / 2 - 2, wx1 = wx0 + bw / 2, Zw = Z0 - 11;
  if (!small) {
    items.push({ z: Zw, f: () => {
      shadowBox(c, wx0, wx1, Zw, Z0 - 0.2, 4.6, 0, 0.4);
      let s = solid(c, wx0, wx1, 0, 4.6, Zw, Z0 - 0.2, wall, { face: (nm, F, w, h, nv, ZZ) => (nm === 'front' ? windows(c, F, w, h, ZZ, r.fork('nf'), { dx: 3.2, ww: 2.2, wh: 1.4, y0: 1.2, dy: 3 }) : '') });
      const cx0 = wx0 + 1.5, cx1 = wx0 + 12.5, Zc = Zw - 6;
      for (const px of [cx0 + 0.3, cx1 - 0.3]) s += solid(c, px - 0.15, px + 0.15, 0, 3.8, Zc + 0.2, Zc + 0.5, '#9aa0a8', { snow: false });
      s += solid(c, cx0, cx1, 3.8, 4.4, Zc, Zw, '#e8eaea', { snow: true, face: (nm, F, w) => (nm === 'front' ? P(F.q(0, 0, w, 0.6), c.air('#c42a24', Zc, 0.7)) : '') });
      s += textAt(c, (cx0 + cx1) / 2, 3.93, Zc - 0.02, 0.42, 'NOTAUFNAHME', c.air('#ffffff', Zc, 0.7), { weight: 800, ls: 1 });
      s += door(c, (cx0 + cx1) / 2, 0, Zw - 0.02, 3, { h: 2.6, frame: '#5a6068', lit: true });
      return s;
    } });
  }
  // Rettungswagen: einer unter dem Vordach (Heck zum Eingang), einer fährt gerade vor oder steht mit Blaulicht
  const ar = r.fork('rtw'), aX = wx0 + 7, on = kind === 'rtw' || ar.chance(0.5);
  if (!small) {
    items.push({ z: Zw - 4.2, f: () => ambulance(c, aX, Zw - 4.2, dir, ar, { on: false }) });
    const Zb = Zw - 10, bX = X + ar.range(-6, 6), bd = -dir;
    items.push({ z: Zb, f: () => (on ? ambulance(c, bX, Zb, bd, ar, { on: true }) : driving(c, bX, 0, Zb, 3.3, bd, 6, 2, () => ambulance(c, bX, Zb, bd, ar, { on: false }))) });
    items.push({ z: Zw - 3, f: () => medic(c, aX - dir * 4, Zw - 3, ar.fork('m1'), 'rtw', { hands: [[-10, 52], [12, 50]] }) });
    items.push({ z: Zw - 3.6, f: () => medic(c, aX - dir * 5.2, Zw - 3.6, ar.fork('m2'), 'rtw') });
  }
  // Vorplatz: Pflegekräfte, Besucher, Bänke mit Bäumen, Parkreihe vorn, Laternen, Hinweisschild
  const vr = r.fork('vorplatz');
  for (let i = 0; i < 2; i++) { const Zp = Z0 - vr.range(2, 4), Xp = X - dir * (6 + vr.range(-3, 3)); items.push({ z: Zp, f: ((Xp, Zp, rr) => () => medic(c, Xp, Zp, rr, 'pflege'))(Xp, Zp, vr.fork(`p${i}`)) }); }
  const Zt = Z0 - 6;
  for (const sd of [-1, 1]) { const Xt = X + sd * (bw / 2 + 4); items.push({ z: Zt, f: ((Xt, rr) => () => realTree(c, Xt, Zt, rr, rr.range(8, 11)))(Xt, vr.fork(`t${sd}`)) }); }
  const Zr = Z0 - (small ? 13 : 19);
  const pr = r.fork('parken');
  for (let i = 0; i < 6; i++) {
    const Xp = (i - 2.5) * 5.4 + pr.range(-0.4, 0.4) + (i >= 3 ? 6 : -6);
    if (pr.chance(0.25)) continue;
    items.push({ z: Zr, f: ((Xp, rr) => () => car(c, Xp, Zr, rr.sign(), rr.pick(['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40', '#9aa2ac', '#c9c3b4']), rr))(Xp, pr.fork(`c${i}`)) });
  }
  for (const sd of [-1, 1]) { const Xl = sd * 17; items.push({ z: Zr - 2.5, f: () => lamp(c, Xl, Zr - 2.5, -sd) }); }
  // Wegweiser: weißes H auf Blau, darunter Notaufnahme und Besucher
  const Zs = Zr - 3, Xs = dir * 9;
  items.push({ z: Zs, f: () => {
    const Y = c.ground(Xs, Zs);
    c.foot('Schild', Xs, Y, Zs);
    let s = rq(c, Xs - 0.05, Y, Xs + 0.05, Y + 2.6, Zs, c.air('#7a8088', Zs, 0.7));
    s += rq(c, Xs - 0.4, Y + 1.9, Xs + 0.4, Y + 2.7, Zs - 0.01, c.air('#1f4f9a', Zs, 0.7)) + textAt(c, Xs, Y + 2.05, Zs - 0.02, 0.6, 'H', '#ffffff', { weight: 800 });
    s += rq(c, Xs - 0.9, Y + 1.35, Xs + 0.9, Y + 1.8, Zs - 0.01, c.air('#ffffff', Zs, 0.7)) + textAt(c, Xs, Y + 1.47, Zs - 0.02, 0.26, 'Besucher', c.air('#1f4f9a', Zs, 0.7), { weight: 700 });
    return s;
  } });
  passers(c, items, zNear(c, 0, 4) * 1.1, Zr - 2, r.fork('passanten'), 5);
  return { items, people: 2, keep: (Xp, Zp) => Zp < Zr - 2 };
}
function hospitalGround(c, p, pl) { pl.noPlaza = true; pl.noFlags = true; pl.noTrees = true; }


// ================================================================================================ Windhose
/** Holzmast mit Querträger (Freileitung auf dem Land), leicht geneigt; liefert SVG und den Bildpunkt der Spitze */
function woodPole(c, X, Z, lean = 0) {
  const Y = c.ground(X, Z), h = 8.5;
  c.foot('Mast', X, Y, Z);
  const top = [X + lean, Y + h, Z], q = c.p(...top), w = Math.max(0.8, c.sx(0.22, Z));
  let s = Ln(seg(c, [X, Y, Z], top), c.air('#4a3a2c', Z, 0.7), w);
  s += Ln(seg(c, [X + lean - 1.1, Y + h - 0.6, Z], [X + lean + 1.1, Y + h - 0.6, Z]), c.air('#4a3a2c', Z, 0.7), Math.max(0.6, w * 0.6));
  return { s, a: c.p(X + lean - 1, Y + h - 0.6, Z), b: c.p(X + lean + 1, Y + h - 0.6, Z), q };
}

function tornadoItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, dir = c.wind >= 0 ? 1 : -1, W = c.W;
  // Trichter auf der einen Seite, Beobachter mit Auto auf der anderen
  const side = r.sign(), xb = W * (side > 0 ? r.range(0.62, 0.78) : r.range(0.22, 0.38));
  const sky = funnel(c, r.fork('trichter'), dir, xb);
  // Hof am Fuß des Trichters in der Ferne, Freileitung entlang der Straße
  const Zf = r.range(140, 220), Xf = ((xb - c.cx) * Zf) / c.f + side * r.range(10, 25);
  items.push({ z: Zf, f: farmstead(c, Xf, Zf, r.fork('hof')) });
  const pr = r.fork('masten'), Xm = X - side * 5.5;
  let prev = null;
  for (let Z = Z0 + 6, i = 0; Z < 420 && i < 12; Z += 26 + i * 6, i++) {
    const Zi = Z, ln = (i === 3 || i === 4 ? 1 : 0.15) * pr.range(-0.6, 0.9) * dir, pv = prev;
    const pole = woodPole(c, Xm, Zi, ln);
    items.push({ z: Zi, f: ((pole, pv) => () => {
      let s = pole.s;
      if (pv) s += Ln(`M${n(pole.a[0])} ${n(pole.a[1])}Q${n((pole.a[0] + pv.a[0]) / 2)} ${n(Math.max(pole.a[1], pv.a[1]) + 6)} ${n(pv.a[0])} ${n(pv.a[1])}M${n(pole.b[0])} ${n(pole.b[1])}Q${n((pole.b[0] + pv.b[0]) / 2)} ${n(Math.max(pole.b[1], pv.b[1]) + 6)} ${n(pv.b[0])} ${n(pv.b[1])}`, c.air('#2a2c30', Zi, 0.7), 0.8);
      return s;
    })(pole, pv) });
    prev = pole;
  }
  // Weidezaun auf der anderen Straßenseite
  const Xz = X + side * 6;
  items.push({ z: Z0 + 2, f: () => {
    let s = '', top = '';
    for (let Z = Z0 + 2; Z < Z0 + 140; Z += 3.5 + (Z - Z0) * 0.08) {
      const Y = c.ground(Xz, Z);
      c.foot('Pfahl', Xz, Y, Z);
      s += seg(c, [Xz, Y, Z], [Xz, Y + 1.2, Z]);
      top += (top ? 'L' : 'M') + c.p(Xz, Y + 1.05, Z).map(n).join(' ');
    }
    return Ln(s, c.air('#5a4a3a', Z0 + 20, 0.6), Math.max(0.8, c.sx(0.1, Z0 + 4))) + Ln(top, c.air('#6a6a6a', Z0 + 20, 0.6), 0.8);
  } });
  // gebeugte Bäume an den Feldrändern
  const tr = r.fork('baeume');
  for (let i = 0; i < 5; i++) { const Zt = Z0 + tr.range(15, 90), Xt = X + tr.sign() * tr.range(14, 40); items.push({ z: Zt, f: ((Xt, Zt, rr) => () => bentTree(c, Xt, Zt, rr, rr.range(7, 10)))(Xt, Zt, tr.fork(`b${i}`)) }); }
  // Auto am Straßenrand, Fahrertür offen; daneben filmt jemand mit dem Telefon, eine zweite Person zeigt hinüber
  const cr = r.fork('auto'), Xc = X - side * 2.6, Zc = Z0 + 3;
  items.push({ z: Zc, f: () => car(c, Xc, Zc, side, cr.pick(['#8c2f2f', '#2f5d8a', '#3a3a40', '#c9c3b4']), cr) });
  const Zp = Z0 + 1.2;
  items.push({ z: Zp, f: () => standing(c, Xc + side * 1.6, Zp, cr.fork('filmt'), { back: true, hands: [[side * 6, 94], [side * 10, 96]] }) });
  items.push({ z: Zp - 0.4, f: () => standing(c, Xc + side * 3.0, Zp - 0.4, cr.fork('zeigt'), { back: true, hands: [[side * 34, 112], [-side * 6, 52]] }) });
  // Laub und kleine Trümmer fliegen im Wind
  const lr = r.fork('laub');
  let lv = '';
  for (let i = 0; i < (c.lite ? 18 : 40); i++) { const x = lr.range(0, W), y = lr.range(c.hz - 160, c.H - 40), sz = lr.range(2, 5); lv += `M${n(x)} ${n(y)}l${n(sz)} ${n(-sz * 0.4)}l${n(-sz * 0.3)} ${n(sz * 0.8)}z`; }
  return { items, sky, front: P(lv, c.T.snow ? '#e8ecf0' : '#6a6a3a', O(0.8)), people: 2 };
}


// ================================================================================================ Stadtstraße
/**
 * Laubbaum wie fotografiert: konischer Stamm, Hauptäste in die Krone, Krone aus mehreren unregelmäßigen Laubballen
 * mit Schattenseite unten, Lichtseite zur Sonne und Lücken, durch die das Astwerk zu sehen ist. Im Winter kahl.
 */
export function realTree(c, X, Z, r, hm = 9) {
  const Y = c.ground(X, Z), T = c.T;
  c.foot('Baum', X, Y, Z);
  const [x, y] = c.p(X, Y, Z), h = c.sx(hm, Z), lx = c.side ?? 1;
  let s = c.shadowOn(contact(c, X, Y, Z, 1.4, 1.0, 0.3) + (c.shA ? E(...c.p(X + c.shadowV[0] * hm * 0.6, Y, Z + c.shadowV[1] * hm * 0.6), c.sx(hm * 0.3, Z), Math.max(2, c.sx(hm * 0.3, Z) * 0.25), c.shCol) : ''));
  if (h < 4) return s;
  if (T.snow) return s + winterTree(c, x, y, h, r, Z, h > 60 ? 3 : 2);
  let leaf = T.night ? '#2c4a3a' : r.pick(['#4f7f3e', '#5a8a44', '#46743c', '#6a8c48']);
  if (c.tod === 'dusk' || c.tod === 'dawn') leaf = mix(leaf, '#a07040', 0.25);
  const dk = c.air(darken(leaf, 0.32), Z, 0.9), md = c.air(leaf, Z, 0.9), lt = c.air(lighten(mix(leaf, T.sunCol ?? '#f4f0d0', 0.25), 0.12), Z, 0.9);
  const bark = c.air(r.pick(['#5a4a3c', '#4e4238', '#6a5a4a']), Z, 0.8);
  const fx = x + r.range(-0.03, 0.03) * h, fy = y - h * r.range(0.3, 0.38), w0 = Math.max(1, h * 0.045);
  s += P(`M${n(x - w0)} ${n(y)}L${n(fx - w0 * 0.55)} ${n(fy)}L${n(fx + w0 * 0.55)} ${n(fy)}L${n(x + w0)} ${n(y)}z`, bark);
  if (h > 24) s += Ln(`M${n(x + lx * w0 * 0.5)} ${n(y)}L${n(fx + lx * w0 * 0.3)} ${n(fy)}`, lighten(bark, 0.2), Math.max(0.5, w0 * 0.3), O(0.6));
  const k = h > 60 ? 6 : h > 18 ? 5 : 3, cl = [];
  for (let i = 0; i < k; i++) {
    const a = -Math.PI / 2 + (i / (k - 1 || 1) - 0.5) * 2.3 + r.range(-0.2, 0.2);
    const d = h * r.range(0.14, 0.26), cx = fx + Math.cos(a) * d, cy = fy - h * 0.28 + Math.sin(a) * d * 0.9;
    cl.push([cx, cy, h * r.range(0.16, 0.23)]);
  }
  let br = '';
  for (const [cx, cy] of cl) br += `M${n(fx)} ${n(fy)}Q${n((fx + cx) / 2)} ${n(fy - (fy - cy) * 0.2)} ${n(cx)} ${n(cy + h * 0.05)}`;
  s += Ln(br, bark, Math.max(0.6, w0 * 0.5));
  cl.sort((a, b) => a[1] - b[1]);
  let pd = '', pm = '', pl = '';
  const kk = h > 60 ? 7 : 5;
  for (const [cx, cy, rad] of cl) {
    pd += bumpy(cx, cy, rad, kk, r, 0.22);
    pm += bumpy(cx + lx * rad * 0.12, cy - rad * 0.16, rad * 0.78, kk, r, 0.24);
    if (h > 30) pl += bumpy(cx + lx * rad * 0.3, cy - rad * 0.36, rad * 0.42, kk - 2, r, 0.28);
  }
  s += P(pd, dk) + P(pm, md) + (pl ? P(pl, lt, O(0.9)) : '');
  return s;
}

const WALLS = ['#d8cfc0', '#c9b79c', '#b7c2c8', '#e2d8c4', '#a9b4a0', '#c8a890', '#dcd4cc', '#bfa58a'];
const SHOPS = [['BÄCKEREI KORN', '#8a5a2a'], ['OPTIK KLAR', '#2f4a6a'], ['BLUMEN LINDE', '#3f6a3a'], ['SCHUHHAUS STEG', '#5a3a3a'], ['CAFÉ ECKE', '#6a4a2a'], ['BUCHLADEN', '#2a4a4a'], ['FRISEUR SCHNITT', '#4a3a5a'], ['FEINKOST', '#6a5a2a']];

/**
 * Stadthaus: Sockel, Ladengeschoss mit Schaufenstern und Schriftband, Obergeschosse mit Fenstern in Laibungen und
 * Fensterbänken, Gesims mit Schattenkante, leichte Verschmutzung nach unten. o: { shop: [Name, Farbe] | null,
 * win: (F, w) => SVG im Schaufenster, floors, awning }
 */
function townhouse(c, x0, x1, Z, h, col, r, o = {}) {
  const T = c.T;
  // Material: Putz, rote Häuser aus Ziegel (material.js)
  const red = col === '#a8583e' || o.mat === 'ziegel';
  return solid(c, x0, x1, 0, h, Z, Z + 10, col, { mat: o.mat ?? (red ? 'ziegel' : 'putz'), face: (nm, F, w, hh, nv, ZZ) => {
    if (nm === 'top') return '';
    const wl = c.air(c.shade(col, nv, 1), ZZ, 1);
    let t = P(F.q(0, 0, w, 0.55), c.air(darken(col, 0.3), ZZ, 0.9));
    const gf = 4.2, fh = 3.2, rows = Math.max(1, Math.floor((hh - gf - 1) / fh)), cols = Math.max(1, Math.floor(w / 2.6)), dx = w / cols;
    let rev = '', gl = '', sill = '';
    const on = [], lit = T.win ?? 0, rw = T.night && r.fork ? r.fork(`licht${F.pt(0, 0).map(Math.round)}`) : null;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const a = dx * i + (dx - 1.25) / 2, b = gf + 0.8 + j * fh;
      if (c.sx(1.25, ZZ) > 5) rev += F.q(a - 0.14, b - 0.1, a + 1.39, b + 1.75);
      (r() < lit ? on.push([a, b, 1.25, 1.65]) : (gl += F.q(a, b, a + 1.25, b + 1.65)));
      if (c.sx(1.25, ZZ) > 14) sill += F.q(a - 0.2, b - 0.22, a + 1.45, b - 0.08);
    }
    if (nm === 'front') {
      t += P(rev, mix(wl, '#1a1a1a', 0.35)) + P(gl, c.air(T.night ? '#1a2240' : mix(T.sky[2] ?? '#9ab', '#2a3550', 0.5), ZZ, 0.85)) + litRooms(c, on, F.q, ZZ, c.sx(1.25, ZZ), rw, 0.5) + P(sill, c.air(lighten(col, 0.25), ZZ, 0.9));
      if (o.shop !== null) {
        const [name, sc] = o.shop ?? r.pick(SHOPS);
        const sg = c.air(T.night || T.lamps ? '#ffd690' : mix(T.sky[2] ?? '#9ab', '#1e2838', 0.6), ZZ, 0.8);
        t += P(F.q(0.5, 0.55, w - 0.5, 3.3), c.air('#2a2c30', ZZ, 0.8)) + P(F.q(0.65, 0.65, w - 0.65, 3.2), sg);
        let mu = '';
        for (let m = 1; m < Math.max(2, Math.round(w / 3)); m++) mu += F.q(0.5 + ((w - 1) * m) / Math.max(2, Math.round(w / 3)) - 0.06, 0.65, 0.5 + ((w - 1) * m) / Math.max(2, Math.round(w / 3)) + 0.06, 3.2);
        t += P(mu, c.air('#2a2c30', ZZ, 0.8));
        if (o.win) t += o.win(F, w, ZZ);
        t += P(F.q(0.3, 3.45, w - 0.3, 4.05), c.air(sc, ZZ, 0.8));
        const q = F.pt(w / 2, 3.58), fs = Math.min(c.sx(0.42, ZZ), (c.sx(w - 1, ZZ) * 1.5) / Math.max(6, name.length));
        if (fs > 3.5) t += `<text x="${n(q[0])}" y="${n(q[1])}" text-anchor="middle" font-size="${n(fs)}" font-weight="700" font-family="system-ui,sans-serif" fill="#f4f0e4">${name.replace(/&/g, '&amp;')}</text>`;
      }
      t += P(F.q(0, hh - 0.8, w, hh - 0.6), c.air(darken(col, 0.35), ZZ, 0.9)) + P(F.q(-0.15, hh - 0.6, w + 0.15, hh), c.air(lighten(col, 0.15), ZZ, 0.9));
    } else if (w > 6 && c.sx(1.25, ZZ) > 8) t += P(rev, mix(wl, '#1a1a1a', 0.35), O(0.7));
    t += P(F.q(0, 0, w, hh), `url(#${c.def('schmutz', (id) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3028" stop-opacity="0"/><stop offset=".7" stop-color="#3a3028" stop-opacity=".04"/><stop offset="1" stop-color="#2a2420" stop-opacity=".2"/></linearGradient>`)})`);
    return t;
  } });
}

/** Linienbus: Wagenkasten mit Fensterband, Türen, Zielanzeige */
function bus(c, X, Z, dir, r, o = {}) {
  const Y = c.ground(X, Z), L = 12, x0 = X - L / 2, x1 = X + L / 2, wd = 2.5, col = o.col ?? '#e8c23a';
  c.foot('Bus', X, Y, Z);
  shadowBox(c, x0, x1, Z, Z + wd, 3.1, Y, 0.45);
  let s = solid(c, x0, x1, Y + 0.35, Y + 3.1, Z, Z + wd, col, { snow: true, face: (nm, F, w) => {
    if (nm !== 'front') return '';
    const gl = c.air(mix('#22303e', c.T.sky[2] ?? '#9ab', 0.3), Z, 0.7);
    let t = P(F.q(0.3, 1.25, w - 0.3, 2.65), gl) + P(F.q(0, 0, w, 0.3), '#2a2c30') + P(F.q(0, 2.8, w, 3.1), c.air(darken(col, 0.15), Z, 0.7));
    let mu = '';
    for (let i = 1; i < 7; i++) mu += F.q((w * i) / 7 - 0.05, 1.25, (w * i) / 7 + 0.05, 2.65);
    t += P(mu, c.air(darken(col, 0.3), Z, 0.7));
    for (const dxx of [dir > 0 ? w - 1.9 : 0.6, w / 2 - 0.6]) t += P(F.q(dxx, 0.3, dxx + 1.3, 2.65), c.air('#1e2830', Z, 0.7)) + P(F.q(dxx + 0.62, 0.3, dxx + 0.68, 2.65), c.air('#9aa0a8', Z, 0.7));
    return t;
  } });
  s += textAt(c, dir > 0 ? x1 - 1.6 : x0 + 1.6, Y + 2.84, Z - 0.02, 0.24, o.line ?? '14 Nordring', c.air('#ffb43a', Z, 0.6), { weight: 700 });
  for (const wx of [x0 + 2.2, x1 - 2.6]) s += wheelSide(c, wx, Y, Z, 0.5);
  return s;
}

/** Wartehäuschen mit Glasrückwand, Dach, beleuchteter Werbevitrine und Haltestellenschild */
function shelter(c, X, Z, r) {
  const Y = c.ground(X, Z), w = 4.2, x0 = X - w / 2, x1 = X + w / 2, d = 1.5;
  c.foot('Haltestelle', X, Y, Z);
  const frame = c.air('#5a6068', Z, 0.7);
  let s = rq(c, x0, Y + 0.2, x1 - 1.3, Y + 2.3, Z + d, c.air(mix('#cfe0ea', c.T.sky[2] ?? '#9ab', 0.4), Z, 0.6), O(0.45));
  s += rq(c, x1 - 1.3, Y + 0.2, x1, Y + 2.3, Z + d - 0.02, c.air(c.T.night || c.T.lamps ? '#fff2d0' : '#e8ecef', Z, 0.6));
  s += rq(c, x1 - 1.2, Y + 0.35, x1 - 0.1, Y + 2.15, Z + d - 0.03, c.air(r.pick(['#3a6a9a', '#c0503a', '#4a8a5a']), Z, 0.6), O(0.8));
  for (const px of [x0, x1]) s += rq(c, px - 0.05, Y, px + 0.05, Y + 2.5, Z + d, frame);
  s += solid(c, x0 - 0.2, x1 + 0.2, Y + 2.5, Y + 2.62, Z - 0.1, Z + d + 0.1, '#7a8088', { snow: true });
  const sx = x0 - 0.8;
  s += rq(c, sx - 0.04, Y, sx + 0.04, Y + 2.9, Z, frame) + C(...c.p(sx, Y + 2.75, Z - 0.01), Math.max(1, c.sx(0.25, Z)), c.air('#f2c230', Z, 0.6));
  s += textAt(c, sx, Y + 2.66, Z - 0.02, 0.24, 'H', c.air('#1f6a3a', Z, 0.6), { weight: 800 });
  return s;
}

/** Ampel am Bordstein */
function signal(c, X, Z, r) {
  const Y = c.ground(X, Z);
  c.foot('Ampel', X, Y, Z);
  let s = rq(c, X - 0.05, Y, X + 0.05, Y + 3.2, Z, c.air('#4a4e54', Z, 0.7)) + rq(c, X - 0.17, Y + 2.2, X + 0.17, Y + 3.2, Z - 0.02, c.air('#2a2c30', Z, 0.7));
  const on = r.int(0, 2), cols = ['#ff4a3a', '#ffb43a', '#3ad06a'];
  for (let i = 0; i < 3; i++) s += C(...c.p(X, Y + 3.03 - i * 0.32, Z - 0.03), Math.max(0.8, c.sx(0.11, Z)), i === on ? cols[i] : '#3a3c40');
  return s;
}

/** Wartende oder plaudernde Gruppe (2 bis k Menschen dicht beieinander, einander zugewandt) */
export function group(c, items, X, Z, k, r, o = {}) {
  for (let i = 0; i < k; i++) {
    const Xi = X + (i - (k - 1) / 2) * r.range(0.55, 0.8), Zi = Z + r.range(-0.4, 0.4), rr = r.fork(`g${i}`);
    if (o.ok && !o.ok(Xi, Zi)) continue;
    items.push({ z: Zi, f: () => standing(c, Xi, Zi, rr, { back: o.back ?? rr.chance(0.4), dir: i < k / 2 ? 1 : -1, ...(o.each ? o.each(i, rr) : {}) }) });
  }
}

/**
 * Große Vordergrundgruppe: zwei bis drei Menschen so nah an der Kamera, dass sie ganz im Bild bleiben (Füße knapp über
 * dem unteren Rand) und deutlich größer wirken als alles dahinter; am Bildrand auf der Seite side, einander zugewandt.
 * o: { side, k (Anzahl), fx (Bildlage 0…1), z (Tiefenfaktor), Y (Bodenhöhe), mood: 'reden' | 'jubel' | 'sorge' |
 * 'schauen' (Telefon) | 'zeigen', office (Anzug, Aktentasche, Kaffeebecher), vest (Warnweste und Helm),
 * ok(X, Z) (begehbar?) }. Bei Regen trägt eine Person einen Schirm.
 */
export function foreGroup(c, items, r, o = {}) {
  const side = o.side ?? (c.edgeProp ? -c.edgeProp : r.sign()), k = o.k ?? r.int(2, 3), mood = o.mood ?? r.pick(['reden', 'reden', 'schauen', 'zeigen']);
  const Yg = o.Y ?? c.ground(c.camX ?? 0, zNear(c, 0, 18)), Z = Math.max(3.2, zNear(c, Yg, 18) * (o.z ?? r.range(1.06, 1.18)));
  const fx = o.fx ?? (side < 0 ? r.range(0.1, 0.2) : r.range(0.8, 0.9));
  const X0 = ((fx * c.W - c.cx) * Z) / c.f;
  if (o.ok && !o.ok(X0, Z)) return;
  const wet = c.T.wet || c.T.wx === 'rain' || c.T.wx === 'storm', umb = wet ? r.int(0, k - 1) : -1;
  for (let i = 0; i < k; i++) {
    const rr = r.fork(`v${i}`), Xi = X0 + (i - (k - 1) / 2) * rr.range(0.6, 0.75) * -side, Zi = Z + i * rr.range(0.25, 0.45), hm = rr.range(1.64, 1.86);
    // Haltung: Hände in Figureinheiten (Fuß 0, Scheitel 100, ux nach rechts im Bild)
    const face = i === 0 ? side : -side, fr = face;
    let hands = null, prop = null;   // ohne Gegenstand: Haltung aus dem Schlüssel der Figur (Taschen, gefaltet, hängend)
    if (i === umb) hands = null;
    else if (mood === 'jubel' && i === 0) hands = [[-10, 52], [9 * fr, 118]];
    else if (mood === 'sorge' && i !== 1) hands = [[-6, 96], [7, 95]];
    else if (mood === 'schauen' && i === 1) { hands = [[-3, 84], [4, 84]]; prop = 'tel'; }
    else if (mood === 'zeigen' && i === 0) hands = [[-10, 50], [26 * -side, 90]];
    else if (o.shop) { hands = [[-11, 44], [11, 44]]; prop = 'tueten'; }
    else if (o.office && i % 2 === 0) { hands = [[-11, 46], [9, 80]]; prop = 'tasse'; }
    else if (o.office) { hands = [[-11, 44], [11, 46]]; prop = 'tasche'; }
    else if (i === 2) { hands = [[-8, 60], [9, 58]]; prop = 'tel'; }
    // im Gespräch einander zugewandt: Kopf zum Gegenüber gedreht und leicht geneigt
    const opt = { hm, back: i === 1 && mood !== 'schauen', dir: face, hands: hands ?? undefined, talk: mood === 'reden', t3: mood === 'reden' ? 0.3 : undefined };
    if (i === umb) opt.umbrella = rr.pick(['#2a3550', '#7a2f2f', '#2f5a4a', '#e8e4dc']);
    if (o.office) opt.coat = rr.pick(['#2a2e3a', '#3a3a40', '#4a4e58', '#6a6a70', '#c8c0b0', '#7a3b3b']);
    if (o.vest) { opt.vest = rr.pick(['#f2c230', '#ff8a2a', '#c6e03a']); opt.cap = rr.pick(['#f4f1e8', '#f2c230', '#e8e4dc']); }
    items.push({ z: Zi, f: () => {
      let t = standing(c, Xi, Zi, rr, opt);
      if (!t) return t;
      const [x, y] = c.p(Xi, c.ground(Xi, Zi), Zi), u = c.sx(hm, Zi) / 100;
      // Hand mit Gegenstand: Lage des Handgelenks wie im Skelett (koerper.js: Schulter, Armlänge begrenzt)
      const hd = (j) => { const [tx, ty] = hands[j], sx0 = j ? SH : -SH, dx = tx - sx0, dy = ty - SY, d = Math.hypot(dx, dy), L = (UA + FA) * 0.995, q = d > L ? L / d : 1; return [x + (sx0 + dx * q) * u, y - (SY + dy * q) * u]; };
      if (prop === 'tasse') { const [hx, hy] = hd(1); t += R(hx - 2 * u, hy - 6 * u, 4 * u, 6.5 * u, '#f2eee4') + R(hx - 2.3 * u, hy - 7 * u, 4.6 * u, 1.3 * u, '#3a2a20') + R(hx - 2 * u, hy - 3.6 * u, 4 * u, 1.6 * u, c.pal.a1 ?? '#8a5a3a'); }
      if (prop === 'tasche') { const [hx, hy] = hd(0); t += R(hx - 6 * u, hy, 12 * u, 9 * u, '#3a2a1e') + R(hx - 2.5 * u, hy - 1.5 * u, 5 * u, 1.6 * u, '#2a1e14'); }
      if (prop === 'tueten') for (const j of i % 2 ? [1] : [0, 1]) { const [hx, hy] = hd(j), bc = rr.pick(['#c8a070', '#f2f0ea', '#7a1f2a', '#2f5d8a', '#e8c23a']); t += Ln(`M${n(hx - 2.5 * u)} ${n(hy + 3 * u)}L${n(hx)} ${n(hy)}L${n(hx + 2.5 * u)} ${n(hy + 3 * u)}`, darken(bc, 0.4), Math.max(0.5, u * 0.7)) + R(hx - 5 * u, hy + 3 * u, 10 * u, 12 * u, c.air(c.shade(bc, [0, 0, -1], 0.9), Zi, 0.8)); }
      if (prop === 'tel') { const [hx, hy] = hd(1); t += R(hx - 1.6 * u, hy - 5 * u, 3.2 * u, 5.6 * u, '#1a1c20') + (c.T.night || c.T.lamps ? R(hx - 1.2 * u, hy - 4.6 * u, 2.4 * u, 4.4 * u, '#9ad0ff', O(0.8)) : ''); }
      return t;
    } });
  }
}

/**
 * Straßenzug als Bühne für Stadtmotive: Häuserzeile (Hauptgebäude in der Mitte, Nachbarn mit Läden), Gehweg mit Bäumen
 * und Laternen, Fahrbahn mit fahrenden Autos, vorderer Gehweg mit Passanten. kind bestimmt das Hauptgebäude.
 */
function streetItems(c, p, pl, r, sc, kind, o = {}) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T;
  const zR0 = Z0 - 12, zR1 = Z0 - 4.2;
  const hw = halfW(c, Z0, 1.05) + 2;
  // Hauptgebäude
  const F = {
    strasse: { w: 12, h: 16, col: r.pick(WALLS), shop: r.pick(SHOPS) },
    tram: { w: 12, h: 16, col: r.pick(WALLS), shop: r.pick(SHOPS) },
    wahl: { w: 26, h: 12, col: '#a8583e', shop: null },
    kiosk: { w: 11, h: 15, col: r.pick(WALLS), shop: ['KIOSK & LOTTO', '#7a2f2f'] },
    reise: { w: 12, h: 16, col: r.pick(WALLS), shop: ['REISEBÜRO FERNWEH', '#1f4f7a'] },
    apo: { w: 12, h: 16, col: r.pick(WALLS), shop: ['APOTHEKE AM MARKT', '#1f7a4a'] },
    laden: { w: 12, h: 15, col: r.pick(WALLS), shop: r.pick(SHOPS) },
    kaufhaus: { w: 30, h: 21, col: '#d8d0c0', shop: ['KAUFHAUS WEBER', '#7a1f2a'] },
    cafe: { w: 12, h: 15, col: r.pick(WALLS), shop: ['CAFÉ AM ECK', '#4a3a2a'] },
    boerse: { w: 34, h: 20, col: '#d8d0c0', shop: null },
    bank: { w: 14, h: 17, col: '#e4dccc', shop: ['SPARBANK WIBORG', '#1f4f7a'] },
  }[kind];
  const fx0 = X - F.w / 2, fx1 = X + F.w / 2, hr = r.fork('haeuser');
  const win = kind === 'reise' ? (Fc, w, ZZ) => {
    // Bildschirm mit Weltkarte im Schaufenster, daneben ein Globus auf einem Sockel
    const a = 1.2, b = 1.0;
    let t = P(Fc.q(a, b, a + 2.6, b + 1.6), '#0e1a2a') + P(Fc.q(a + 0.1, b + 0.1, a + 2.5, b + 1.5), c.air('#2a6a9a', ZZ, 0.6));
    const L = (u, v, ru, rv) => { const q = Fc.pt(a + u, b + v), qq = Fc.pt(a + u + ru, b + v + rv); return E(q[0], q[1], Math.abs(qq[0] - q[0]), Math.abs(qq[1] - q[1]), c.air('#7ab86a', ZZ, 0.6)); };
    t += L(0.6, 1.05, 0.35, 0.18) + L(0.8, 0.55, 0.18, 0.3) + L(1.45, 1.05, 0.4, 0.2) + L(1.55, 0.62, 0.15, 0.28) + L(2.1, 0.45, 0.17, 0.1);
    const g = Fc.pt(w - 2, 1.6), gr = c.sx(0.45, ZZ);
    t += C(g[0], g[1], gr, c.air('#3a7ab0', ZZ, 0.6)) + E(g[0] - gr * 0.2, g[1] - gr * 0.1, gr * 0.4, gr * 0.5, c.air('#8ab86a', ZZ, 0.6)) + P(Fc.q(w - 2.15, 0.65, w - 1.85, 1.15), c.air('#8a6a3a', ZZ, 0.6));
    return t;
  } : kind === 'apo' ? (Fc, w, ZZ) => {
    // grünes Kreuz an der Fassade (leuchtet), Regale im Fenster
    let t = '';
    for (let i = 0; i < 3; i++) t += P(Fc.q(0.9, 1.0 + i * 0.6, w * 0.4, 1.06 + i * 0.6), c.air('#e8e4dc', ZZ, 0.7));
    return t;
  } : null;
  items.push({ z: Z0, f: () => { c.foot('Haus', X, 0, Z0); if (kind === 'boerse') return exchange(c, X, Z0, p, hr.fork('boerse'), o.bull); shadowBox(c, fx0, fx1, Z0, Z0 + 10, F.h, 0, 0.4); return townhouse(c, fx0, fx1, Z0, F.h, F.col, hr, { shop: F.shop, win }); } });
  for (const sd of [-1, 1]) {
    let xa = sd > 0 ? fx1 : fx0;
    for (let i = 0; i < 6 && Math.abs(xa - X) < hw; i++) {
      const w = hr.range(8, 13), h = hr.range(11, 19), col = hr.pick(WALLS), x0 = sd > 0 ? xa : xa - w, x1 = x0 + w, rr = hr.fork(`h${sd}${i}`), sh = rr.chance(0.85) ? rr.pick(SHOPS) : null;
      const Zh = Z0 + (i % 2) * 0.4;
      const mz = rr.fork('mat').chance(0.3) ? 'ziegel' : undefined;
      items.push({ z: Zh + 0.01, f: () => townhouse(c, x0, x1, Zh, h, col, rr, { shop: sh, mat: mz }) });
      xa = sd > 0 ? x1 : x0;
    }
  }
  // Extras am Hauptgebäude
  if (kind === 'apo') items.push({ z: Z0 - 0.5, f: () => {
    const q = c.p(fx1 - 0.2, 5.2, Z0 - 0.5), rr = Math.max(2, c.sx(0.45, Z0));
    const g = T.night || T.lamps ? '#3ae07a' : '#2aa05a';
    let t = rq(c, fx1 - 0.25, 4.6, fx1 + 0.05, 5.8, Z0 - 0.02, c.air('#5a6068', Z0, 0.7));
    t += R(q[0] - rr, q[1] - rr * 0.33, rr * 2, rr * 0.66, g) + R(q[0] - rr * 0.33, q[1] - rr, rr * 0.66, rr * 2, g);
    if (c.mirror == null) hook(c, { t: 'led', x: q[0], y: q[1], r: rr * 1.4, col: '#3ae07a' });
    return t;
  } });
  if (kind === 'wahl') {
    items.push({ z: Z0 - 0.02, f: () => textAt(c, X, 9.6, Z0 - 0.02, 0.85, 'GRUNDSCHULE AM WEIHERPARK', c.air('#f4efe2', Z0, 0.7), { weight: 700, ls: 1 }) + door(c, X, 0, Z0 - 0.02, 2.4, { h: 2.6, frame: '#3a3d44', lit: true }) + rq(c, X - 3, 3.0, X + 3, 3.3, Z0 - 0.5, c.air('#7a8088', Z0, 0.7)) });
    // Aufsteller „Wahllokal“, Schlange vor der Tür
    const Za = Z0 - 2.4, Xa = X + 2.6;
    items.push({ z: Za, f: () => {
      const Y = c.ground(Xa, Za);
      c.foot('Aufsteller', Xa, Y, Za);
      let t = P(dq([c.p(Xa - 0.45, Y, Za), c.p(Xa - 0.3, Y + 1.1, Za), c.p(Xa + 0.3, Y + 1.1, Za), c.p(Xa + 0.45, Y, Za)]), c.air('#f4f2ec', Za, 0.7));
      t += rq(c, Xa - 0.32, Y + 0.65, Xa + 0.32, Y + 0.95, Za - 0.01, c.air('#1f4f9a', Za, 0.7)) + textAt(c, Xa, Y + 0.72, Za - 0.02, 0.15, 'WAHLLOKAL', '#ffffff', { weight: 800 }) + textAt(c, Xa, Y + 0.45, Za - 0.02, 0.1, 'Stimmbezirk 012', c.air('#1f4f9a', Za, 0.7), { weight: 700 });
      return t;
    } });
    const qr = r.fork('schlange');
    for (let i = 0; i < 9; i++) {
      const Zq = Z0 - 1.0 - (i > 5 ? (i - 5) * 0.7 : 0), Xq = X - 0.9 - Math.min(i, 5) * 0.75 - (i > 5 ? 3.6 : 0) + qr.range(-0.1, 0.1), rr = qr.fork(`q${i}`);
      items.push({ z: Zq, f: () => standing(c, Xq, Zq, rr, { back: false, dir: 1, hands: rr.chance(0.3) ? [[-8, 55], [10, 88]] : undefined }) });
    }
    items.push({ z: Z0 - 1.2, f: () => bikes(c, X + 7.5, Z0 - 1.2, r.fork('raeder')) });
  }
  if (kind === 'kiosk') {
    // Zeitungsständer vor dem Laden: Gestell mit Zeitungsfächern, Kundschaft, jemand liest im Gehen
    const Zk = Z0 - 1.6, Xk = X - 1.5;
    items.push({ z: Zk, f: () => {
      const Y = c.ground(Xk, Zk);
      c.foot('Ständer', Xk, Y, Zk);
      let t = solid(c, Xk - 0.9, Xk + 0.9, Y, Y + 1.25, Zk, Zk + 0.5, '#4a5058', { snow: true, face: (nm, Fq, w) => {
        if (nm !== 'front') return '';
        let u = '';
        for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) u += P(Fq.q(0.08 + i * 0.43, 0.15 + j * 0.38, 0.45 + i * 0.43, 0.48 + j * 0.38), c.air(['#f4f2ec', '#e8e2d0', '#f2e6c8', '#dfe6ec'][(i + j) % 4], Zk, 0.7)) + P(Fq.q(0.1 + i * 0.43, 0.4 + j * 0.38, 0.43 + i * 0.43, 0.45 + j * 0.38), c.air(['#c0262d', '#1f4f9a', '#2a2c30'][(i * 2 + j) % 3], Zk, 0.7));
        return u;
      } });
      t += rq(c, Xk + 1.2, Y, Xk + 1.25, Y + 1.5, Zk, c.air('#4a4e54', Zk, 0.7)) + rq(c, Xk + 1.0, Y + 0.9, Xk + 1.9, Y + 1.5, Zk - 0.01, c.air('#f4f2ec', Zk, 0.7)) + textAt(c, Xk + 1.45, Y + 1.25, Zk - 0.02, 0.13, 'TAGESBLATT', c.air('#c0262d', Zk, 0.7), { weight: 800 }) + textAt(c, Xk + 1.45, Y + 1.03, Zk - 0.02, 0.08, 'Neu am Morgen', c.air('#2a2c30', Zk, 0.7), { weight: 600 });
      return t;
    } });
    group(c, items, X + 1.8, Z0 - 2.0, 2, r.fork('kunden'), { back: true });
    items.push({ z: Z0 - 3.2, f: () => standing(c, X - 4, Z0 - 3.2, r.fork('leser'), { hands: [[-8, 92], [8, 92]], dir: 1 }) + rq(c, X - 4.35, 1.38, X - 3.65, 1.75, Z0 - 3.4, c.air('#f2efe6', Z0, 0.7)) });
  }
  if (kind === 'reise') group(c, items, X - 1.5, Z0 - 1.2, 2, r.fork('schauen'), { back: true });
  if (kind === 'bank') {
    // Geldautomat in der Fassade neben dem Eingang (Bildschirm, Tastenfeld, Leuchtschild), davor eine kurze Schlange;
    // jemand zählt im Gehen Scheine, an der Tür eine Kundin mit Aktentasche
    const xa = fx1 - 2.2;
    items.push({ z: Z0 - 0.03, f: () => {
      const lit = T.night || T.lamps;
      let t = rq(c, xa - 0.75, 0.0, xa + 0.75, 2.5, Z0 - 0.02, c.air('#3a4048', Z0, 0.7));
      t += rq(c, xa - 0.6, 0.85, xa + 0.6, 2.2, Z0 - 0.03, c.air('#c8ccd0', Z0, 0.7));
      t += rq(c, xa - 0.3, 1.45, xa + 0.3, 1.9, Z0 - 0.04, lit ? '#8ac8ff' : c.air('#3a6a9a', Z0, 0.7));
      t += rq(c, xa - 0.22, 1.08, xa + 0.22, 1.32, Z0 - 0.04, c.air('#5a6068', Z0, 0.7)) + rq(c, xa - 0.4, 1.36, xa + 0.4, 1.4, Z0 - 0.04, '#1a1c20');
      t += rq(c, xa - 0.75, 2.5, xa + 0.75, 2.85, Z0 - 0.04, c.air('#1f4f7a', Z0, 0.7)) + textAt(c, xa, 2.6, Z0 - 0.05, 0.18, 'GELDAUTOMAT', '#ffffff', { weight: 800 });
      if (lit && c.mirror == null) hook(c, { t: 'led', ...(() => { const q = c.p(xa, 1.68, Z0 - 0.04); return { x: q[0], y: q[1] }; })(), r: Math.max(2, c.sx(0.4, Z0)), col: '#8ac8ff' });
      return t;
    } });
    const qr = r.fork('automat');
    items.push({ z: Z0 - 0.7, f: () => standing(c, xa, Z0 - 0.7, qr.fork('a'), { back: true, hands: [[-6, 66], [5, 68]] }) });
    for (let i = 0; i < 3; i++) { const Zq = Z0 - 1.9 - i * 0.8 + qr.range(-0.1, 0.1), Xq = xa - 0.3 - i * 0.35 + qr.range(-0.1, 0.1), rr = qr.fork(`q${i}`); items.push({ z: Zq, f: () => standing(c, Xq, Zq, rr, { back: rr.chance(0.6), dir: 1, m: 1, pose: i === 2 ? 'handy' : undefined }) }); }
    items.push({ z: Z0 - 3.4, f: () => standing(c, X - 3.2, Z0 - 3.4, r.fork('zaehlt'), { dir: -1, m: -1, hands: [[-4, 64], [5, 66]] }) + rq(c, X - 3.32, 1.07, X - 3.02, 1.14, Z0 - 3.6, c.air('#c8b88a', Z0, 0.7)) });
  }
  if (kind === 'apo') items.push({ z: Z0 - 1.5, f: () => standing(c, X + 2.5, Z0 - 1.5, r.fork('kunde'), { back: true }) });
  if (kind === 'laden' || kind === 'kaufhaus') {
    // Einkaufende mit Tüten vor den Schaufenstern, Paare und Gruppen
    const sr = r.fork('kaufen');
    for (let i = 0; i < 3; i++) group(c, items, X + (i - 1) * 7 + sr.range(-1.5, 1.5), Z0 - sr.range(1.2, 3), sr.int(1, 3), sr.fork(`k${i}`), { each: (j, rr) => ({ hands: rr.chance(0.6) ? [[-11, 48], [10, 58]] : undefined, bag: '#c8a070' }) });
    // Kaufhaus: großer Schriftzug gleich über dem Erdgeschoss (bleibt im nahen Ausschnitt sichtbar), Fahnenbanner
    if (kind === 'kaufhaus') items.push({ z: Z0 - 0.04, f: () => {
      let t = '';
      for (const xb of [fx0 + 2.2, fx1 - 2.2, X - 8, X + 8]) t += rq(c, xb - 0.7, 6.8, xb + 0.7, 12.5, Z0 - 0.04, c.air('#7a1f2a', Z0, 0.7)) + rq(c, xb - 0.5, 7.4, xb + 0.5, 7.6, Z0 - 0.05, c.air('#f4f0e4', Z0, 0.7)) + rq(c, xb - 0.5, 11.6, xb + 0.5, 11.8, Z0 - 0.05, c.air('#f4f0e4', Z0, 0.7)) + textAt(c, xb, 9.3, Z0 - 0.05, 0.9, 'W', c.air('#f4f0e4', Z0, 0.7), { weight: 800 });
      return t;
    } });
    if (kind === 'kaufhaus') items.push({ z: Z0 - 0.02, f: () => rq(c, X - 6.5, 4.5, X + 6.5, 6.4, Z0 - 0.03, c.air('#f4f0e4', Z0, 0.7)) + textAt(c, X, 4.75, Z0 - 0.04, 1.45, 'WEBER', c.air('#7a1f2a', Z0, 0.7), { weight: 800, ls: 4 }) + door(c, X - 2, 0, Z0 - 0.02, 2.6, { h: 2.6, frame: '#3a3d44', lit: true }) + door(c, X + 2, 0, Z0 - 0.02, 2.6, { h: 2.6, frame: '#3a3d44', lit: true }) });
  }
  if (kind === 'cafe') {
    // Markise, Tische mit Stühlen auf dem Gehweg, Gäste an Stehtischen, Bedienung
    items.push({ z: Z0, f: () => awning(c, X - 5.5, X + 5.5, Z0 - 0.05, 3.3, 2.2, 0.9, '#7a2f2a') });
    const tr2 = r.fork('tische');
    for (let i = 0; i < 4; i++) {
      const Xt = X - 4.2 + i * 2.8, Zt = Z0 - tr2.range(1.4, 2.6);
      items.push({ z: Zt, f: () => {
        const Y = c.ground(Xt, Zt);
        c.foot('Tisch', Xt, Y, Zt);
        let t = rq(c, Xt - 0.03, Y, Xt + 0.03, Y + 0.74, Zt, c.air('#3a3d44', Zt, 0.7)) + P(dq([c.p(Xt - 0.4, Y + 0.76, Zt - 0.35), c.p(Xt + 0.4, Y + 0.76, Zt - 0.35), c.p(Xt + 0.4, Y + 0.76, Zt + 0.35), c.p(Xt - 0.4, Y + 0.76, Zt + 0.35)]), c.air('#e8e4dc', Zt, 0.7));
        for (const sd of [-1, 1]) t += rq(c, Xt + sd * 0.65 - 0.2, Y, Xt + sd * 0.65 + 0.2, Y + 0.45, Zt, c.air('#6a5040', Zt, 0.7)) + rq(c, Xt + sd * 0.85 - 0.03, Y + 0.45, Xt + sd * 0.85 + 0.03, Y + 0.9, Zt, c.air('#6a5040', Zt, 0.7));
        return t;
      } });
      if (tr2.chance(0.7)) { const rr = tr2.fork(`g${i}`); items.push({ z: Zt - 0.4, f: () => standing(c, Xt + 0.5, Zt - 0.4, rr, { back: rr.chance(0.5), hands: [[-8, 60], [12, 76]] }) }); }
    }
    items.push({ z: Z0 - 3.0, f: () => standing(c, X + 6, Z0 - 3.0, r.fork('kellner'), { coat: '#f2f0ea', pants: '#1a1c20', hands: [[-8, 55], [14, 92]] }) });
  }
  // Gehweg hinten: Bäume in Baumscheiben, Laternen, Haltestelle bei der Straßenszene
  const tr = r.fork('baeume');
  for (let i = -3; i <= 3; i++) {
    const Xt = X + i * 11 + tr.range(-1, 1), Zt = Z0 - 3.4;
    if (Math.abs(Xt - X) < 4.5 || ((kind === 'strasse' || kind === 'tram') && Math.abs(Xt - (X - 6)) < 4)) continue;
    items.push({ z: Zt, f: ((Xt, rr) => () => realTree(c, Xt, Zt, rr, rr.range(7, 10)))(Xt, tr.fork(`t${i}`)) });
  }
  for (const sd of [-1, 1]) items.push({ z: Z0 - 3.8, f: () => lamp(c, X + sd * 16, Z0 - 3.8, -1) });
  if (kind === 'strasse' || kind === 'tram') {
    const Xs = X - 6;
    // Haltestelle auf dem vorderen Gehweg, der Bus hält davor; Wartende von hinten und von der Seite
    const Zs = zR0 - 2.2;
    items.push({ z: Zs, f: () => shelter(c, Xs, Zs, r.fork('haeuschen')) });
    group(c, items, Xs + 1.2, Zs - 0.9, 3, r.fork('wartende'), { back: true });
    if (kind === 'tram') {
      // Straßenbahn hält an der Haltestelle (Türen offen), Fahrdraht über dem Gleis, Spanndrähte zu den Fassaden
      const Zw = zR0 + 1.3 + 1.3, tw = halfW(c, Zw, 1.4) + 4;
      items.push({ z: zR0 + 1.3, f: () => tram(c, Xs + 4, zR0 + 1.3, -1, r.fork('tram'), { col: r.pick(['#e8c23a', '#d8dee4', '#c0392b', '#2f6e9a']), open: true }) });
      items.push({ z: zR0 + 1.2, f: () => {
        let d = seg(c, [-tw + X, 6, Zw], [tw + X, 6, Zw]);
        for (let x = X - tw + 7; x < X + tw; x += 30) d += seg(c, [x, 6.3, Z0 - 0.5], [x, 6.3, zR0 - 3]) + seg(c, [x, 6.3, Zw], [x, 6, Zw]);
        return Ln(d, c.air('#2a2c30', Zw, 0.7), Math.max(0.5, c.sx(0.025, Zw)), O(0.85));
      } });
    } else items.push({ z: zR0 + 0.5, f: () => bus(c, Xs + 2, zR0 + 0.5, -1, r.fork('bus'), { col: r.pick(['#e8c23a', '#d8dee4', '#c0392b', '#3a7a5a']) }) });
    items.push({ z: zR1 + 0.3, f: () => signal(c, X + 9, zR1 + 0.3, r.fork('ampel')) });
  }
  // Fahrbahn: fahrende Autos in beiden Richtungen, eines parkt
  const cr = r.fork('autos'), CC = ['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40', '#9aa2ac', '#c9c3b4', '#2a4a3a'];
  for (let i = 0; i < (o.plaza ? 0 : 3); i++) {
    const near = i !== 1, Zc = near ? zR0 + 1.6 : zR1 - 2.4, dir = near ? 1 : -1, Xc = X + (i - 1) * 13 + cr.range(-3, 3), col = cr.pick(CC), rr = cr.fork(`c${i}`);
    if (!near) continue;
    items.push({ z: Zc, f: () => driving(c, Xc, 0, Zc, 2.15, dir, 9, i + 3, () => car(c, Xc, Zc, dir, col, rr)) });
  }
  if (kind !== 'strasse' && kind !== 'wahl' && !o.plaza) { const Xp = X + (cr.chance(0.5) ? 8 : -8); items.push({ z: zR1 - 2, f: () => car(c, Xp, zR1 - 2, 1, cr.pick(CC), cr) }); }
  // vorderer Gehweg: Bäume, Litfaßsäule, Passanten in Gruppen
  if (!o.plaza) for (const sd of [-1, 1]) { const Xt = X + sd * cr.range(8, 13), Zt = zR0 - 1.6; items.push({ z: Zt, f: () => realTree(c, Xt, Zt, tr.fork(`v${sd}`), 9) }); }
  if (!o.plaza) passers(c, items, zNear(c, 0, 4) * 1.1, zR0 - 0.8, r.fork('passanten'), 4);
  // Bewegtbild: Radfahrer auf der Fahrbahn (rechts am Bordstein beider Richtungen)
  if (!o.plaza) c.film?.roads.push({ z: zR0 + 0.6, dir: 1 }, { z: zR1 - 0.6, dir: -1 });
  const gp = r.fork('paar'), Zg = Math.max(zNear(c, 0, 4) * 1.2, zR0 - 3);
  if (!o.plaza) group(c, items, X - 7, Zg, 2, gp, { back: false });
  // große Gruppe vorn am Bildrand (ganz im Bild)
  if (!o.plaza) foreGroup(c, items, r.fork('vorn'), { mood: kind === 'laden' || kind === 'kaufhaus' ? 'reden' : undefined, shop: kind === 'laden' || kind === 'kaufhaus' });
  // Boden: Asphalt, Bordsteine, Mittellinie, Zebrastreifen
  const A = (z) => halfW(c, z, 1.3) + 2;
  // auf dem Börsenplatz liegt Pflaster der Kulisse statt Fahrbahn
  if (o.plaza) return { items, ground: '', people: 2, keep: (Xp, Zp) => Zp < zNear(c, 0, 4), walk: (Xp, Zp) => Zp > zNear(c, 0, 4) && Zp < Z0 - 2.5 };
  let g = flat(c, [[-A(zR0) + X, zR0], [A(zR0) + X, zR0], [A(zR1) + X, zR1], [-A(zR1) + X, zR1]], 0.01, c.air(T.snow ? '#d8dde2' : '#4a4c50', Z0, 0.8));
  // Material (material.js): Asphalt mit Splitt, Flicken und Rissen, Reifenspuren je Spur, Ölflecken; im Schnee Matsch
  g += groundTex(c, T.snow ? 'schnee' : 'asphalt', zR0, zR1, 0.01, { a: T.snow ? 0.6 : 1 }) + roadWear(c, zR0, zR1, [zR0 + 1.6, zR1 - 2.4], 0.01);
  if (!T.snow) g += stains(c, r.fork('oel'), zR0 + 0.5, zR1 - 0.3, 0.01, { k: 4, r0: 0.4, r1: 1.2, light: 0, dark: 1.4 });
  for (const [za, zb] of [[zR0 - 0.25, zR0], [zR1, zR1 + 0.25]]) g += flat(c, [[-A(za) + X, za], [A(za) + X, za], [A(zb) + X, zb], [-A(zb) + X, zb]], 0.02, c.air('#b8b4ac', Z0, 0.8));
  let dash = '';
  const zm = (zR0 + zR1) / 2;
  for (let x = X - A(zm); x < X + A(zm); x += 6) dash += dq([c.p(x, 0.02, zm - 0.07), c.p(x + 3, 0.02, zm - 0.07), c.p(x + 3, 0.02, zm + 0.07), c.p(x, 0.02, zm + 0.07)]);
  if (!T.snow) g += P(dash, c.air('#e8e4d8', Z0, 0.8), O(0.85));
  if (kind === 'tram') { let rl = ''; for (const zz of [zR0 + 1.3 + 0.6, zR0 + 1.3 + 2.04]) rl += dq([c.p(X - A(zz), 0.015, zz - 0.04), c.p(X + A(zz), 0.015, zz - 0.04), c.p(X + A(zz), 0.015, zz + 0.04), c.p(X - A(zz), 0.015, zz + 0.04)]); g += P(rl, c.air('#a8aeb4', Z0, 0.8)); }
  if (kind === 'strasse' || kind === 'wahl' || kind === 'tram') {
    let zb = '';
    const xz = X + (kind === 'wahl' ? -8 : kind === 'tram' ? 9 : 4);
    for (let i = 0; i < 6; i++) zb += dq([c.p(xz + i * 1.0, 0.02, zR0 + 0.3), c.p(xz + i * 1.0 + 0.5, 0.02, zR0 + 0.3), c.p(xz + i * 1.0 + 0.5, 0.02, zR1 - 0.3), c.p(xz + i * 1.0, 0.02, zR1 - 0.3)]);
    g += P(zb, c.air('#ecebe4', Z0, 0.8), O(0.9));
  }
  if (T.wx === 'rain' || T.wx === 'storm') hook(c, { t: 'pud', ...(() => { const q = c.p(X + 3, 0, zR0 + 2); return { x: q[0], y: q[1], rx: c.sx(1.5, zR0 + 2), ry: c.sx(0.3, zR0 + 2) }; })() });
  // im Film gehen Passanten auf beiden Gehwegen (vorn und an den Schaufenstern)
  return { items, ground: g, people: 2, keep: (Xp, Zp) => Zp < zNear(c, 0, 4), walk: (Xp, Zp) => (Zp > zNear(c, 0, 4) && Zp < zR0 - 0.3) || (Zp > zR1 + 0.4 && Zp < Z0 - 0.8) };
}
function streetPre(c, p, pl) {
  pl.noPlaza = true; pl.noFlags = true; pl.noTrees = true; pl.noProps = true;
  // Die Häuserzeile füllt die ganze Bildbreite: die Kulisse lässt dahinter Verdecktes weg (spart Text)
  pl.hw = Math.max(pl.hw, halfW(c, pl.Z, 1.3) + 8);
  pl.dims = { ...pl.dims, h: 11 };
}
// Bildbreite je Ausschnitt so, dass vor der Fahrbahn immer ein Gehweg mit ganzen Menschen im Bild bleibt
const SW = { wide: 1, close: 1.24, low: 1, high: 1.34 };
const STREET = (kind, w = 30) => ({ fam: 'stadt', dims: (p) => ({ w: Math.max(w, 30) * (SW[p.framing] ?? 1), h: 16, d: 10 }), frac: 1.75, fit: false, center: true, tf: { wide: 0.5, close: 0.55, low: 0.36, high: 0.62 }, eye: { wide: 4, close: 3.5, low: 2, high: 12 }, cam: { wide: 2.1, close: 1.95, low: 1.1, high: 6 }, pre: streetPre, build: (c, p, pl, r, sc) => streetItems(c, p, pl, r, sc, kind) });



// ================================================================================================ Läden aus der Nähe
// Kiosk, Reisebüro, Apotheke und Café: Kamera auf dem Gehweg wenige Meter vor dem Laden (Augenhöhe), der Laden füllt
// zwei Drittel des Bildes, auf der offenen Seite geht der Blick an der Hausecke vorbei in die Straße (Kulisse nur dort
// im Hintergrund). Vorn steht, was den Laden ausmacht: Zeitungsständer, Prospektständer, Apothekenkreuz, Cafétische.
const SHOPW = { kiosk: 10, reise: 12, apo: 12, cafe: 13 };
const SHOPF = { kiosk: ['KIOSK & LOTTO', '#7a2f2f'], reise: ['REISEBÜRO FERNWEH', '#1f4f7a'], apo: ['APOTHEKE AM MARKT', '#1f7a4a'], cafe: ['CAFÉ AM ECK', '#4a3a2a'] };
const ZEITUNGEN = ['TAGESBLATT', 'ABENDPOST', 'NORDBOTE', 'KURIER', 'WIBORIER ZEITUNG', 'SPORT AM MORGEN', 'WOCHENSPIEGEL', 'STADTANZEIGER'];

function shopPre(kind) {
  return (c, p, pl, r) => {
    pl.noPlaza = true; pl.noFlags = true; pl.noTrees = true; pl.noProps = true;
    const w = SHOPW[kind], s = r.sign(), hv = halfW(c, pl.Z, 1), Xe = pl.X + s * hv * 0.3, Xc = Xe - (s * w) / 2;
    pl.shop = { s, w, Xc, Xe };
    // verdeckt wird nur, was hinter Laden und Nachbarhaus liegt; in der offenen Ecke zeigt die Kulisse die Straße
    pl.hide = s > 0 ? [Xc - w / 2 - 16, Xe] : [Xe, Xc + w / 2 + 16];
    pl.dims = { ...pl.dims, h: 13 };
  };
}

/** Schaufensterinhalt je Laden (Flächenkoordinaten der Fassade in m, Fenster 0,65…w−0,65 × 0,65…3,2) */
function shopWindow(c, kind, r) {
  const T = c.T;
  if (kind === 'kiosk') return (Fc, w, ZZ) => {
    // Zeitschriftenwand: Titel in Reihen, je Farbe ein Pfad
    const cols = ['#c0262d', '#1f4f9a', '#e8c23a', '#2a8a5a', '#f2f0ea', '#8a3a7a'], d = cols.map(() => '');
    let wb = '';
    for (let j = 0; j < 3; j++) for (let i = 0; 0.9 + i * 0.5 < w - 1.2; i++) {
      const a = 0.9 + i * 0.5, b = 0.95 + j * 0.72;
      d[(i * 3 + j * 2 + (i >> 2)) % cols.length] += Fc.q(a, b, a + 0.4, b + 0.56);
      wb += Fc.q(a + 0.04, b + 0.42, a + 0.36, b + 0.5);
    }
    return cols.map((cl, k) => P(d[k], c.air(cl, ZZ, 0.7))).join('') + P(wb, c.air('#f4f2ec', ZZ, 0.7), O(0.85));
  };
  if (kind === 'reise') return (Fc, w, ZZ) => {
    // große Weltkarte (Meer, Kontinente als Flächen, Reiserouten gestrichelt), daneben zwei Plakate mit Preisen
    const mw = w * 0.56, a0 = 0.9, b0 = 0.9, sea = c.air('#2f6e9a', ZZ, 0.6), land = c.air('#9ac46a', ZZ, 0.6);
    let t = P(Fc.q(a0 - 0.08, b0 - 0.08, a0 + mw + 0.08, b0 + 2.08), '#e8e2d0') + P(Fc.q(a0, b0, a0 + mw, b0 + 1.92), sea);
    const L = (u, v, ru, rv) => { const q = Fc.pt(a0 + u * mw, b0 + v * 1.92), qq = Fc.pt(a0 + (u + ru) * mw, b0 + (v + rv) * 1.92); return `M${n(q[0] - Math.abs(qq[0] - q[0]))} ${n(q[1])}a${n(Math.abs(qq[0] - q[0]))} ${n(Math.abs(qq[1] - q[1]))} 0 1 0 ${n(2 * Math.abs(qq[0] - q[0]))} 0a${n(Math.abs(qq[0] - q[0]))} ${n(Math.abs(qq[1] - q[1]))} 0 1 0 ${n(-2 * Math.abs(qq[0] - q[0]))} 0z`; };
    t += P(L(0.2, 0.68, 0.11, 0.16) + L(0.24, 0.45, 0.06, 0.12) + L(0.27, 0.25, 0.05, 0.1) + L(0.5, 0.72, 0.07, 0.1) + L(0.52, 0.4, 0.07, 0.2) + L(0.72, 0.68, 0.16, 0.14) + L(0.8, 0.45, 0.06, 0.08) + L(0.86, 0.22, 0.06, 0.06), land);
    const r0 = Fc.pt(a0 + 0.25 * mw, b0 + 1.3), r1 = Fc.pt(a0 + 0.55 * mw, b0 + 1.6), r2 = Fc.pt(a0 + 0.82 * mw, b0 + 1.25);
    t += Ln(`M${n(r0[0])} ${n(r0[1])}Q${n(r1[0])} ${n(r1[1] - c.sx(0.6, ZZ))} ${n(r2[0])} ${n(r2[1])}`, '#f2c230', Math.max(0.8, c.sx(0.035, ZZ)), ` stroke-dasharray="${n(c.sx(0.1, ZZ))} ${n(c.sx(0.07, ZZ))}"`);
    // Plakate: Strand mit Sonne, Berge mit Schnee; Preisschilder
    for (const [k, px] of [[0, a0 + mw + 0.35], [1, a0 + mw + 1.55]]) {
      if (px + 1.0 > w - 0.7) break;
      t += P(Fc.q(px, 1.0, px + 1.0, 2.6), c.air(k ? '#cfe4f2' : '#9ad4e8', ZZ, 0.6));
      if (k) t += P(Fc.poly([[px, 1.4], [px + 0.35, 2.2], [px + 0.55, 1.85], [px + 0.75, 2.3], [px + 1.0, 1.6], [px + 1.0, 1.4]]), c.air('#6a7a8a', ZZ, 0.6)) + P(Fc.poly([[px + 0.27, 2.04], [px + 0.35, 2.2], [px + 0.42, 2.06]]) + Fc.poly([[px + 0.67, 2.14], [px + 0.75, 2.3], [px + 0.83, 2.14]]), '#ffffff');
      else { const sn = Fc.pt(px + 0.72, 2.25); t += P(Fc.q(px, 1.0, px + 1.0, 1.45), c.air('#e8d29a', ZZ, 0.6)) + P(Fc.q(px, 1.45, px + 1.0, 1.7), c.air('#2f8ab0', ZZ, 0.6)) + C(sn[0], sn[1], c.sx(0.13, ZZ), c.air('#ffd23a', ZZ, 0.5)); }
      t += P(Fc.q(px + 0.1, 1.05, px + 0.9, 1.3), '#c0262d');
      const q = Fc.pt(px + 0.5, 1.11), fs = c.sx(0.15, ZZ);
      if (fs > 3) t += `<text x="${n(q[0])}" y="${n(q[1])}" text-anchor="middle" font-size="${n(fs)}" font-weight="800" font-family="system-ui,sans-serif" fill="#ffffff">ab ${k ? 449 : 299} €</text>`;
    }
    return t;
  };
  if (kind === 'apo') return (Fc, w, ZZ) => {
    // Regale mit Packungen, Plakat
    const cols = ['#f4f2ec', '#2aa05a', '#3a7ab0', '#e8a23a', '#c0392b'], d = cols.map(() => '');
    let sh = '';
    for (let j = 0; j < 4; j++) {
      const b = 0.95 + j * 0.55;
      sh += Fc.q(0.8, b - 0.05, w * 0.55, b);
      for (let i = 0; 0.85 + i * 0.22 < w * 0.55 - 0.2; i++) d[(i * 7 + j * 3) % cols.length] += Fc.q(0.85 + i * 0.22, b, 1.02 + i * 0.22, b + 0.3 + ((i + j) % 3) * 0.06);
    }
    let t = P(sh, c.air('#e8e4dc', ZZ, 0.7)) + cols.map((cl, k) => P(d[k], c.air(cl, ZZ, 0.7))).join('');
    const px = w * 0.62;
    if (px + 1.1 < w - 0.7) {
      t += P(Fc.q(px, 1.0, px + 1.1, 2.7), c.air('#eaf4ec', ZZ, 0.6)) + P(Fc.q(px + 0.15, 2.0, px + 0.95, 2.5), c.air('#2aa05a', ZZ, 0.6));
      const q = Fc.pt(px + 0.55, 1.6), fs = c.sx(0.12, ZZ);
      if (fs > 3) t += `<text x="${n(q[0])}" y="${n(q[1])}" text-anchor="middle" font-size="${n(fs)}" font-weight="700" font-family="system-ui,sans-serif" fill="#1f5a3a">Gut beraten</text>`;
    }
    return t;
  };
  return (Fc, w, ZZ) => {
    // Café: warmes Licht innen, Theke mit Kuchenvitrine, Hängelampen, Tafel mit Angebot
    const warm = c.air(T.night || T.lamps ? '#ffcf8a' : '#e8c8a0', ZZ, 0.6);
    let t = P(Fc.q(0.65, 0.65, w - 0.65, 3.2), warm, O(0.55)) + P(Fc.q(1.2, 0.65, w * 0.6, 1.6), c.air('#6a4a32', ZZ, 0.7)) + P(Fc.q(1.4, 1.6, w * 0.5, 2.0), c.air('#f2e8d8', ZZ, 0.6), O(0.8));
    let lp = '';
    for (let i = 0; i < 4; i++) { const q = Fc.pt(1.5 + i * (w - 3) / 3, 2.7); lp += `M${n(q[0])} ${n(q[1])}m${n(-c.sx(0.18, ZZ))} 0a${n(c.sx(0.18, ZZ))} ${n(c.sx(0.12, ZZ))} 0 0 1 ${n(c.sx(0.36, ZZ))} 0z`; }
    t += P(lp, c.air('#2a2c30', ZZ, 0.7));
    return t;
  };
}

/** Zeitungsständer: dreistufiges Gestell, Zeitungen mit Kopf (fiktive Titel) und Zeilen, oben ein Schild */
function newsStand(c, X, Z, r) {
  const Y = c.ground(X, Z), w = 2.2, d = 0.7;
  c.foot('Ständer', X, Y, Z);
  shadowBox(c, X - w / 2, X + w / 2, Z, Z + d, 1.4, Y, 0.45);
  let s = solid(c, X - w / 2, X + w / 2, Y, Y + 0.35, Z + 0.1, Z + d, '#3a4048', { snow: true });
  const k = 4, pw = (w - 0.1) / k;
  let paper = '', head = '', lines = '', red = '';
  const T = [];
  for (let j = 0; j < 3; j++) {
    const zt = Z + 0.1 + j * 0.2, y0 = Y + 0.35 + j * 0.34;
    s += solid(c, X - w / 2, X + w / 2, Y + 0.3, y0 + 0.08, zt, zt + 0.22, '#4a5058', { snow: false });
    for (let i = 0; i < k; i++) {
      const xa = X - w / 2 + 0.05 + i * pw, xb = xa + pw - 0.06, nm = r.pick(ZEITUNGEN);
      paper += dq([c.p(xa, y0, zt), c.p(xb, y0, zt), c.p(xb, y0 + 0.44, zt + 0.04), c.p(xa, y0 + 0.44, zt + 0.04)]);
      const hy = y0 + 0.36;
      (r.chance(0.4) ? (red += dq([c.p(xa + 0.03, hy - 0.02, zt + 0.03), c.p(xb - 0.03, hy - 0.02, zt + 0.03), c.p(xb - 0.03, hy + 0.06, zt + 0.035), c.p(xa + 0.03, hy + 0.06, zt + 0.035)])) : 0);
      T.push([(xa + xb) / 2, hy, zt + 0.03, nm, pw - 0.1]);
      for (let l = 0; l < 3; l++) { const ly = y0 + 0.08 + l * 0.07; lines += dq([c.p(xa + 0.04, ly, zt + 0.01), c.p(xb - 0.04 - (l === 2 ? 0.12 : 0), ly, zt + 0.01), c.p(xb - 0.04 - (l === 2 ? 0.12 : 0), ly + 0.025, zt + 0.012), c.p(xa + 0.04, ly + 0.025, zt + 0.012)]); }
    }
  }
  s += P(paper, c.air('#f4f2ec', Z, 0.7)) + P(red, c.air('#c0262d', Z, 0.7)) + P(lines, c.air('#8a8c90', Z, 0.7), O(0.8));
  for (const [x, y, z, nm, ww] of T) s += textAt(c, x, y, z, Math.min(0.075, (ww * 1.6) / nm.length), nm, '#1a1c20', { weight: 800 });
  // Schild auf zwei Stangen
  s += rq(c, X - w / 2 + 0.1, Y + 1.2, X - w / 2 + 0.14, Y + 1.8, Z + 0.5, '#3a4048') + rq(c, X + w / 2 - 0.14, Y + 1.2, X + w / 2 - 0.1, Y + 1.8, Z + 0.5, '#3a4048');
  s += rq(c, X - w / 2 + 0.05, Y + 1.5, X + w / 2 - 0.05, Y + 1.85, Z + 0.49, c.air('#c0262d', Z, 0.7)) + textAt(c, X, Y + 1.59, Z + 0.48, 0.2, 'ZEITUNGEN', '#ffffff', { weight: 800, ls: 2 });
  return s;
}

/** aufgeschlagene Zeitung vor dem Gesicht (zwei Seiten, Falz, Kopf und Zeilen) */
function newspaper(c, X, Y, Z) {
  let s = rq(c, X - 0.4, Y, X + 0.4, Y + 0.46, Z, c.air('#f2efe6', Z, 0.7)) + rq(c, X - 0.005, Y, X + 0.005, Y + 0.46, Z - 0.01, c.air('#b8b4ac', Z, 0.7));
  let d = '';
  for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) d += dq([c.p(X + sd * 0.05, Y + 0.08 + i * 0.07, Z - 0.01), c.p(X + sd * 0.34, Y + 0.08 + i * 0.07, Z - 0.01), c.p(X + sd * 0.34, Y + 0.1 + i * 0.07, Z - 0.01), c.p(X + sd * 0.05, Y + 0.1 + i * 0.07, Z - 0.01)]);
  return s + P(d, c.air('#8a8c90', Z, 0.7)) + rq(c, X - 0.36, Y + 0.37, X - 0.06, Y + 0.42, Z - 0.01, c.air('#2a2c30', Z, 0.7));
}

/** Prospektständer des Reisebüros: Drehständer mit bunten Katalogen in vier Fächern übereinander */
function brochureRack(c, X, Z, r) {
  const Y = c.ground(X, Z);
  c.foot('Ständer', X, Y, Z);
  shadowBox(c, X - 0.4, X + 0.4, Z, Z + 0.4, 1.6, Y, 0.4);
  let s = rq(c, X - 0.03, Y, X + 0.03, Y + 1.6, Z + 0.2, '#5a6068') + rq(c, X - 0.3, Y, X + 0.3, Y + 0.05, Z + 0.2, '#3a4048');
  const cols = ['#2f8ab0', '#e8a23a', '#c0392b', '#2aa05a', '#f2c230', '#8a3a7a'];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) s += rq(c, X - 0.38 + i * 0.26, Y + 0.35 + j * 0.32, X - 0.16 + i * 0.26, Y + 0.62 + j * 0.32, Z, c.air(cols[(i + j * 2) % cols.length], Z, 0.7));
  return s;
}

/** Bistrostuhl von hinten (Lehne als Bogen, Beine), danach eine sitzende Person darauf */
function bistroGuest(c, X, Z, r, o = {}) {
  const Y = c.ground(X, Z);
  c.foot('Stuhl', X, Y, Z);
  const fr = c.air('#2a2c30', Z, 0.7), lwd = Math.max(0.6, c.sx(0.03, Z));
  let s = Ln(seg(c, [X - 0.2, Y, Z - 0.2], [X - 0.2, Y + 0.46, Z - 0.2]) + seg(c, [X + 0.2, Y, Z - 0.2], [X + 0.2, Y + 0.46, Z - 0.2]) + seg(c, [X - 0.2, Y, Z + 0.2], [X - 0.2, Y + 0.46, Z + 0.2]) + seg(c, [X + 0.2, Y, Z + 0.2], [X + 0.2, Y + 0.46, Z + 0.2]), fr, lwd);
  if (o.empty) return s + P(dq([c.p(X - 0.22, Y + 0.46, Z - 0.22), c.p(X + 0.22, Y + 0.46, Z - 0.22), c.p(X + 0.22, Y + 0.46, Z + 0.22), c.p(X - 0.22, Y + 0.46, Z + 0.22)]), c.air('#6a5040', Z, 0.7)) + Ln(seg(c, [X - 0.2, Y + 0.46, Z + 0.2], [X - 0.2, Y + 0.9, Z + 0.22]) + seg(c, [X + 0.2, Y + 0.46, Z + 0.2], [X + 0.2, Y + 0.9, Z + 0.22]) + seg(c, [X - 0.2, Y + 0.9, Z + 0.22], [X + 0.2, Y + 0.9, Z + 0.22]), fr, lwd * 1.4);
  const [x, y] = c.p(X, Y + 0.46, Z), h = c.sx(r.range(1.62, 1.82), Z);
  c.dim('Mensch', X, Y, Z, Y + 1.75);
  c.shadowOn(contact(c, X, Y, Z, 0.7, 0.6, 0.4));
  s += seatedBack(c, x, y, h, r, Z, { pose: o.pose ?? r.pick(['ruhig', 'drehen']) });
  // Lehne vor dem Rücken
  return s + Ln(seg(c, [X - 0.2, Y + 0.46, Z - 0.22], [X - 0.2, Y + 0.88, Z - 0.24]) + seg(c, [X + 0.2, Y + 0.46, Z - 0.22], [X + 0.2, Y + 0.88, Z - 0.24]) + seg(c, [X - 0.2, Y + 0.88, Z - 0.24], [X + 0.2, Y + 0.88, Z - 0.24]), fr, lwd * 1.4);
}

/** Bistrotisch mit Tassen */
function bistroTable(c, X, Z, r) {
  const Y = c.ground(X, Z);
  c.foot('Tisch', X, Y, Z);
  c.shadowOn(contact(c, X, Y, Z, 0.8, 0.7, 0.35));
  let s = rq(c, X - 0.03, Y, X + 0.03, Y + 0.74, Z, c.air('#2a2c30', Z, 0.7)) + rq(c, X - 0.25, Y, X + 0.25, Y + 0.03, Z, c.air('#2a2c30', Z, 0.7));
  s += P(dq([c.p(X - 0.4, Y + 0.75, Z - 0.35), c.p(X + 0.4, Y + 0.75, Z - 0.35), c.p(X + 0.4, Y + 0.75, Z + 0.35), c.p(X - 0.4, Y + 0.75, Z + 0.35)]), c.air('#e8e4dc', Z, 0.7)) + rq(c, X - 0.4, Y + 0.72, X + 0.4, Y + 0.75, Z - 0.35, c.air('#b8b4ac', Z, 0.7));
  for (const dx of [-0.18, 0.15]) s += rq(c, X + dx - 0.04, Y + 0.75, X + dx + 0.04, Y + 0.83, Z - 0.05, '#f4f2ec');
  return s;
}

function shopNear(c, p, pl, r, sc, kind) {
  const items = [], T = c.T, Z0 = pl.Z, { s, w, Xc, Xe } = pl.shop, x0 = Xc - w / 2, x1 = Xc + w / 2, h = 13.5;
  const hr = r.fork('haus'), col = hr.pick(WALLS), sh = SHOPF[kind];
  const sx = (fx, Z) => ((fx * c.W - c.cx) * Z) / c.f, zF = zNear(c, 0, 18);
  items.push({ z: Z0, f: () => { c.foot('Haus', Xc, 0, Z0); shadowBox(c, x0, x1, Z0, Z0 + 10, h, 0, 0.4); return townhouse(c, x0, x1, Z0, h, col, hr, { shop: sh, win: shopWindow(c, kind, hr.fork('fenster')) }); } });
  // Nachbarhaus auf der geschlossenen Seite (angeschnitten)
  const nr = hr.fork('nachbar'), nx0 = s > 0 ? x0 - 16 : x1, nx1 = s > 0 ? x0 : x1 + 16, ncol = nr.pick(WALLS.filter((cc) => cc !== col)), nsh = nr.pick(SHOPS), nh = h + nr.range(-2.5, 1.5);
  items.push({ z: Z0 + 0.3, f: () => townhouse(c, nx0, nx1, Z0 + 0.3, nh, ncol, nr, { shop: nsh }) });
  // Ladentür an der offenen Seite, Stufe davor
  const Xd = Xe - s * 1.4;
  items.push({ z: Z0 - 0.03, f: () => door(c, Xd, 0, Z0 - 0.03, 1.5, { h: 2.4, frame: '#2a2c30', lit: true }) + solid(c, Xd - 1.0, Xd + 1.0, 0, 0.12, Z0 - 0.45, Z0, '#a8a49c') });
  // Laterne und Straßenbaum an der Ecke, dahinter die Straße der Kulisse
  items.push({ z: Z0 - 1.2, f: () => lamp(c, Xe + s * 2.2, Z0 - 1.2, -s) });
  items.push({ z: Z0 + 4, f: () => realTree(c, Xe + s * 6.5, Z0 + 4, hr.fork('baum'), 8) });
  if (kind === 'kiosk') {
    // Markise über dem Fenster; großer Zeitungsständer vorn; Aufsteller; Kunde am Ständer, Leser im Gehen
    items.push({ z: Z0, f: () => awning(c, x0 + 0.4, x1 - 0.4, Z0 - 0.05, 3.35, 1.6, 0.7, '#7a2f2f') });
    const Zs = zF * 1.3 + 0.6, Xs = sx(0.5 - s * 0.16, Zs);
    items.push({ z: Zs, f: () => newsStand(c, Xs, Zs, r.fork('staender')) });
    const Za = Z0 - 1.4, Xa = Xd - s * 2.4;
    items.push({ z: Za, f: () => {
      const Y = c.ground(Xa, Za);
      c.foot('Aufsteller', Xa, Y, Za);
      return P(dq([c.p(Xa - 0.4, Y, Za), c.p(Xa - 0.28, Y + 1.1, Za), c.p(Xa + 0.28, Y + 1.1, Za), c.p(Xa + 0.4, Y, Za)]), c.air('#2a2c30', Za, 0.7)) + rq(c, Xa - 0.28, Y + 0.25, Xa + 0.28, Y + 1.0, Za - 0.01, c.air('#f4f2ec', Za, 0.7)) + textAt(c, Xa, Y + 0.78, Za - 0.02, 0.1, 'TAGESBLATT', c.air('#c0262d', Za, 0.7), { weight: 800 }) + textAt(c, Xa, Y + 0.55, Za - 0.02, 0.08, 'neu am Morgen', c.air('#2a2c30', Za, 0.7), { weight: 600 }) + textAt(c, Xa, Y + 0.38, Za - 0.02, 0.08, 'LOTTO', c.air('#1f4f9a', Za, 0.7), { weight: 800 });
    } });
    const kr = r.fork('kunde');
    items.push({ z: Zs + 0.9, f: () => standing(c, Xs + s * 0.3, Zs + 0.9, kr, { back: true, hands: [[-8, 70], [10, 86]] }) });
    const lr = r.fork('leser'), Zl = Z0 - 2.4, Xl = Xd + s * 1.5;
    items.push({ z: Zl, f: () => standing(c, Xl, Zl, lr, { hands: [[-8, 92], [8, 92]], dir: -s }) + newspaper(c, Xl, 1.38, Zl - 0.2) });
  }
  if (kind === 'reise') {
    // Prospektständer vor der Tür, zwei schauen ins Fenster
    const Zr = Z0 - 1.3, Xr = Xd - s * 1.6;
    items.push({ z: Zr, f: () => brochureRack(c, Xr, Zr, r.fork('prospekte')) });
    group(c, items, Xc - s * 1.5, Z0 - 1.4, 2, r.fork('schauen'), { back: true });
  }
  if (kind === 'apo') {
    // großes grünes Kreuz an der Fassade (leuchtet) und ein Steckschild quer zur Fassade an der Hausecke
    const g = T.night || T.lamps ? '#3ae07a' : '#22a058', Xk = Xe - s * 3.0;
    items.push({ z: Z0 - 0.06, f: () => {
      const q = c.p(Xk, 6.0, Z0 - 0.06), a = c.sx(0.95, Z0), b = a / 3;
      let t = R(q[0] - a - b * 0.25, q[1] - b * 1.25, 2 * a + b * 0.5, b * 2.5, '#f4f2ec') + R(q[0] - b * 1.25, q[1] - a - b * 0.25, b * 2.5, 2 * a + b * 0.5, '#f4f2ec');
      t += R(q[0] - a, q[1] - b, 2 * a, 2 * b, g) + R(q[0] - b, q[1] - a, 2 * b, 2 * a, g);
      hook(c, { t: 'led', x: q[0], y: q[1], r: a * 1.3, col: '#3ae07a' });
      return t;
    } });
    const xa = Xe - s * 0.3, xs0 = Math.min(xa, xa + s * 0.16), xs1 = Math.max(xa, xa + s * 0.16);
    items.push({ z: Z0 - 1.3, f: () => {
      let t = rq(c, Xe - s * 0.2, 4.95, Xe - s * 0.2 + 0.01, 5.05, Z0 - 0.02, '#5a6068') + solid(c, xs0, xs1, 4.4, 5.6, Z0 - 1.3, Z0 - 0.1, '#f4f2ec', { face: (nm, F, ww, hh, nv, ZZ) => {
        if (nm === 'top') return '';
        const u = ww / 2, v = hh / 2, a = Math.min(ww, hh) * 0.4, b = a / 3;
        return P(F.q(u - a, v - b, u + a, v + b) + F.q(u - b, v - a, u + b, v + a), g);
      } });
      return t;
    } });
    const kr = r.fork('kundin'), Zk = Z0 - 1.6;
    items.push({ z: Zk, f: () => { const t = standing(c, Xd + s * 0.9, Zk, kr, { dir: s, hands: [[-10, 48], [11, 50]] }); const q = c.p(Xd + s * 0.9 + 0.2, 0.62, Zk - 0.15); return t + R(q[0] - c.sx(0.1, Zk), q[1] - c.sx(0.25, Zk), c.sx(0.2, Zk), c.sx(0.25, Zk), '#f4f2ec'); } });
    // Notdienstschild neben der Tür
    items.push({ z: Z0 - 0.04, f: () => rq(c, Xd + s * 1.1 - 0.25, 1.2, Xd + s * 1.1 + 0.25, 1.75, Z0 - 0.04, c.air('#f4f2ec', Z0, 0.7)) + rq(c, Xd + s * 1.1 - 0.22, 1.55, Xd + s * 1.1 + 0.22, 1.72, Z0 - 0.05, c.air('#c0262d', Z0, 0.7)) + textAt(c, Xd + s * 1.1, 1.58, Z0 - 0.06, 0.07, 'NOTDIENST', '#ffffff', { weight: 800 }) });
  }
  if (kind === 'cafe') {
    // Markise über die ganze Front, Tische auf dem Gehweg bis vorn, Gäste von hinten, Bedienung
    items.push({ z: Z0, f: () => awning(c, x0 + 0.3, x1 - 0.3, Z0 - 0.05, 3.4, 2.6, 0.9, '#7a2f2a') });
    const tr = r.fork('tische'), rows = [[Z0 - 1.8, 4], [Z0 - 4.2, 3], [zF * 1.25 + 0.8, 2]];
    let k = 0;
    for (const [Zt, m] of rows) {
      if (Zt < zF * 1.15 || (k && Zt > rows[k - 1][0] - 1.6)) { k++; continue; }
      for (let i = 0; i < m; i++) {
        const Xt = Xc + (i - (m - 1) / 2) * (w / m) * 0.9 + tr.range(-0.3, 0.3), rr = tr.fork(`t${k}${i}`);
        items.push({ z: Zt, f: () => bistroTable(c, Xt, Zt, rr) });
        const seat = (dx, dz, nm) => { const busy = rr.chance(k === 2 ? 0.95 : 0.65); items.push({ z: Zt + dz, f: () => bistroGuest(c, Xt + dx, Zt + dz, rr.fork(nm), { empty: !busy }) }); };
        seat(0, -0.75, 'a');
        if (rr.chance(0.7)) seat(-0.7, 0.2, 'b');
      }
      k++;
    }
    items.push({ z: Z0 - 3.0, f: () => standing(c, Xe - s * 3, Z0 - 3.0, r.fork('kellner'), { coat: '#f2f0ea', pants: '#1a1c20', hands: [[-8, 55], [14, 92]] }) });
  }
  foreGroup(c, items, r.fork('vorn'), { side: s, mood: kind === 'reise' ? 'zeigen' : kind === 'cafe' ? 'reden' : undefined, k: kind === 'cafe' ? 2 : undefined });
  return { items, ground: '', people: 3, keep: (Xp, Zp) => Zp > Z0 + 2, walk: (Xp, Zp) => (Zp > zNear(c, 0, 4) && Zp < Z0 - 1) || Zp > Z0 + 2 };
}
const SHOP = (kind) => ({ fam: 'stadt', dims: { w: 30, h: 13, d: 10 }, frac: 2.7, fit: false, center: true, cam: { wide: 1.7, close: 1.62, low: 0.95, high: 4.5 }, eye: null, pre: shopPre(kind), build: (c, p, pl, r, sc) => shopNear(c, p, pl, r, sc, kind) });


// ================================================================================================ Kursanzeige im Bild
/**
 * Statt einer schwebenden Kurskarte: eine digitale Infostele am Bildrand (gegenüber der Sonne) zeigt Kürzel, Pfeil
 * und Tagesverlauf in Rot oder Grün; davor bleiben Passanten stehen und schauen hin. Liefert Zeichenaufträge.
 */
export function tickerItems(c, p, pl, r) {
  const q = p.cue ?? {}, dir = q.arrow, items = [];
  if (!dir) return items;
  const up = dir === 'up', col = up ? '#3ad06a' : '#ff5a46';
  const Z = Math.max(4, zNear(c, 0, 6) * r.range(1.3, 1.6)), left = (c.sunScreen?.[0] ?? c.W) > c.W / 2;
  const X = (((left ? r.range(0.07, 0.12) : r.range(0.88, 0.93)) * c.W - c.cx) * Z) / c.f;
  items.push({ z: Z, f: () => {
    const Y = c.ground(X, Z);
    c.foot('Infostele', X, Y, Z);
    shadowBox(c, X - 0.55, X + 0.55, Z, Z + 0.3, 2.5, Y, 0.4);
    let s = solid(c, X - 0.55, X + 0.55, Y, Y + 2.5, Z, Z + 0.3, '#2a2e34', { snow: true });
    const a = c.p(X - 0.45, Y + 2.35, Z - 0.01), b = c.p(X + 0.45, Y + 0.75, Z - 0.01), w = b[0] - a[0], h = b[1] - a[1];
    s += R(a[0], a[1], w, h, '#0a0e14');
    const tag = String(q.tag ?? q.ticker ?? '%').slice(0, 6), fs = Math.min(w * 0.3, (w * 1.4) / Math.max(3, tag.length));
    if (fs > 3) s += `<text x="${n(a[0] + w * 0.08)}" y="${n(a[1] + h * 0.18)}" font-size="${n(fs)}" font-weight="700" font-family="system-ui,sans-serif" fill="#e8eef8">${tag.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`;
    // Pfeil
    const ax = a[0] + w * 0.78, ay = a[1] + h * 0.14, as = w * 0.12;
    s += P(up ? `M${n(ax)} ${n(ay - as)}l${n(as)} ${n(as * 1.2)}h${n(-as * 2)}z` : `M${n(ax)} ${n(ay + as)}l${n(as)} ${n(-as * 1.2)}h${n(-as * 2)}z`, col);
    // Tagesverlauf mit Raster
    let gr = '';
    for (let i = 1; i < 4; i++) gr += `M${n(a[0] + w * 0.06)} ${n(a[1] + h * (0.3 + i * 0.15))}h${n(w * 0.88)}`;
    s += Ln(gr, '#2a3440', Math.max(0.4, w * 0.01));
    let d = '', v = 0.5;
    const rr = r.fork('kurve');
    for (let i = 0; i <= 12; i++) { v = Math.max(0.05, Math.min(0.95, v + (up ? -0.04 : 0.04) + rr.range(-0.06, 0.06))); d += `${i ? 'L' : 'M'}${n(a[0] + w * (0.06 + i * 0.073))} ${n(a[1] + h * (0.3 + v * 0.62))}`; }
    s += Ln(d, col, Math.max(0.8, w * 0.025), ' stroke-linejoin="round"');
    s += R(a[0], a[1], w, h * 0.08, '#ffffff', O(0.06));
    if (c.mirror == null) hook(c, { t: 'scr', x: a[0], y: a[1], w, h });
    return s;
  } });
  // zwei Menschen bleiben stehen und schauen auf die Anzeige
  const k = r.int(1, 2);
  for (let i = 0; i < k; i++) {
    const Zi = Z - 1.0 - i * 0.4, Xi = X + (left ? 1 : -1) * (0.6 + i * 0.7), ri = r.fork(`s${i}`);
    items.push({ z: Zi, f: () => standing(c, Xi, Zi, ri, { back: true, hands: ri.chance(0.5) ? [[-6, 80], [8, 92]] : undefined }) });
  }
  return items;
}


// ================================================================================================ Börse außen
/**
 * Bronzeskulptur auf Granitsockel, im Profil und groß: der Stier im Angriff (massiger Nackenbuckel, Kopf tief, Hörner
 * nach vorn, Vorderbeine gestemmt, Hinterbeine stoßen ab, Schwanz peitscht hoch), der Bär aufgerichtet auf den
 * Hinterbeinen mit erhobener Pranke zum Hieb nach unten. Umrisse in Metern (u nach vorn, v nach oben, Ursprung auf der
 * Sockelmitte); Bronze mit Verlauf, Muskelschatten, blank gegriffenen Glanzkanten und Namensschild.
 */
function bronze(c, X, Z, kind, dir, r) {
  const Y = c.ground(X, Z), ph = 1.0, bear = kind === 'baer', pw = bear ? 1.7 : 2.6, pd = bear ? 1.1 : 1.3;
  c.foot('Sockel', X, Y, Z);
  shadowBox(c, X - pw, X + pw, Z, Z + pd * 2, ph + (bear ? 2.8 : 2.2), Y, 0.45);
  const gran = '#7e7a74';
  let s = solid(c, X - pw, X + pw, Y, Y + ph, Z, Z + pd * 2, gran, { snow: true, face: (nm, F, w) => (nm === 'front' ? P(F.q(0, ph - 0.1, w, ph), '#a29e96') + P(F.q(0, 0, w, 0.12), '#4e4a46') + P(F.q(0.25, 0.3, w - 0.25, 0.32), '#6a6660', O(0.6)) : '') });
  // Prüfmodus: Umriss der Skulptur samt Sockel im Bild (Figuren dürfen nicht teilweise dahinter stehen)
  if (c.occ) { const a = c.p(X - pw, Y, Z), b = c.p(X + pw, Y + ph + (bear ? 2.9 : 2.4), Z); c.occ.push({ name: kind, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), top: b[1], base: a[1] }); }
  const yT = Y + ph, Zf = Z + pd, lw = (m) => Math.max(0.7, c.sx(m, Zf));
  const ku = bear ? 1.18 : 0.94, pt = (u, v) => c.p(X + dir * u * ku, yT + v, Zf);
  // Pfad in Metern: Zahlenpaare „u,v“ werden projiziert
  const PP = (d) => d.replace(/(-?\d*\.?\d+),(-?\d*\.?\d+)/g, (m, u, v) => { const q = pt(+u, +v); return `${n(q[0])} ${n(q[1])}`; });
  const top = pt(0, bear ? 3.5 : 2.3), bot = pt(0, 0);
  // Bronze im Licht der Szene (nachts dunkel, nur die Glanzkanten bleiben)
  const B = (col) => mix(c.shade(col, [0, 0.4, -0.9], 1.25), col, c.T.night || c.T.lamps ? 0.5 : 0);
  const g = c.lgu([[0, B('#d0a466')], [0.3, B('#9a6a36')], [0.72, B('#5a3a20')], [1, B('#33220f')]], 0, top[1], 0, bot[1]);
  const far = B('#4a321a'), dk = '#2a1a0c', hi = B('#f8dca6');
  const edge = ` stroke="${dk}" stroke-width="${n(lw(0.025))}" stroke-linejoin="round"`;
  // Formen in Metern: jedes Glied als eigene Fläche (ferne Glieder dunkler hinter dem Rumpf, nahe davor), Gelenke an
  // anatomisch richtiger Stelle (Stier: Ellbogen, Vorderfußwurzel, Fesselgelenk, Knie, Sprunggelenk; Bär: Sohlengänger)
  const mus = (d, k = 0.42) => Ln(PP(d), dk, lw(0.035), O(k) + ' stroke-linecap="round"');
  const glanz = (d, k = 0.7) => Ln(PP(d), hi, lw(0.05), O(k) + ' stroke-linecap="round"');
  const g2 = c.lgu([[0, B('#a87a44')], [0.5, B('#6e4a26')], [1, B('#3a2614')]], 0, top[1], 0, bot[1]);
  // Glied als Umriss in Metern aus Gelenkpunkten [u, v, Radius]: Seitenlinien mit runden Enden (für PP)
  const limb = (pts) => {
    const L = [], Rr = [], f = (x) => x.toFixed(3);
    pts.forEach(([u, v, rad], k) => {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], du = b[0] - a[0], dv = b[1] - a[1], l = Math.hypot(du, dv) || 1;
      L.push([u - (dv / l) * rad, v + (du / l) * rad]); Rr.push([u + (dv / l) * rad, v - (du / l) * rad]);
    });
    const e = pts.at(-1), e2 = pts.at(-2), s0 = pts[0], s1 = pts[1];
    const te = [e[0] + ((e[0] - e2[0]) / Math.hypot(e[0] - e2[0], e[1] - e2[1])) * e[2] * 1.3, e[1] + ((e[1] - e2[1]) / Math.hypot(e[0] - e2[0], e[1] - e2[1])) * e[2] * 1.3];
    const ts = [s0[0] - ((s1[0] - s0[0]) / Math.hypot(s1[0] - s0[0], s1[1] - s0[1])) * s0[2] * 1.3, s0[1] - ((s1[1] - s0[1]) / Math.hypot(s1[0] - s0[0], s1[1] - s0[1])) * s0[2] * 1.3];
    return `M${L.map((q) => `${f(q[0])},${f(q[1])}`).join(' L')} Q${f(te[0])},${f(te[1])} ${Rr.slice().reverse().map((q) => `${f(q[0])},${f(q[1])}`).join(' L')} Q${f(ts[0])},${f(ts[1])} ${f(L[0][0])},${f(L[0][1])} Z`;
  };
  if (bear) {
    // Braunbär aufgerichtet auf den Hinterbeinen (Sohlen flach auf dem Sockel), Oberkörper leicht vorgebeugt, Kopf
    // gehoben mit geöffnetem Maul, beide Vorderbeine vor der Brust, Pranken hängen mit langen Krallen. Fernes
    // Hinterbein und ferner Arm dunkler hinter dem Körper
    s += P(PP('M0.02,0.95 Q0.2,0.62 0.16,0.32 Q0.14,0.14 0.2,0.06 L0.56,0.04 Q0.62,0.0 0.5,0.0 L-0.02,0.0 Q-0.06,0.2 -0.08,0.45 Q-0.1,0.75 -0.12,0.95 Z'), far, edge);
    s += P(PP(limb([[0.08, 2.2, 0.16], [0.4, 2.08, 0.13], [0.7, 2.14, 0.11]])), far, edge);
    s += E(...pt(0.8, 2.08), c.sx(0.1, Zf) * ku, c.sx(0.09, Zf), far);
    let cl = '';
    for (const k of [0, 1, 2]) cl += PP(`M${0.84 + k * 0.03},${2.04 - k * 0.02} Q${0.92 + k * 0.03},${1.98 - k * 0.02} ${0.9 + k * 0.03},${1.9 - k * 0.02}`);
    s += Ln(cl, '#d8c8a4', lw(0.022), ' stroke-linecap="round"');
    // Rumpf mit nahem Hinterbein: Ferse, Wade, gebeugtes Knie, kräftige Keule, Gesäß, Rücken mit Schulterbuckel,
    // Nacken, großer runder Kopf mit Stirnabsatz und kurzer Schnauze, offenes Maul, Kehle, Brust, Bauch
    s += P(PP('M-0.34,0.0 L0.5,0.0 Q0.58,0.02 0.54,0.08 L0.28,0.12 Q0.24,0.3 0.3,0.52 Q0.36,0.7 0.3,0.88 Q0.4,1.05 0.42,1.25 Q0.46,1.55 0.42,1.82 Q0.4,2.0 0.34,2.12 Q0.3,2.22 0.32,2.32 Q0.38,2.38 0.5,2.4 L0.62,2.46 Q0.66,2.5 0.6,2.54 L0.46,2.55 L0.68,2.56 Q0.74,2.6 0.72,2.66 Q0.68,2.72 0.58,2.72 Q0.46,2.74 0.4,2.8 Q0.3,2.88 0.14,2.88 Q-0.02,2.86 -0.12,2.76 Q-0.24,2.62 -0.34,2.46 Q-0.5,2.24 -0.54,1.98 Q-0.58,1.7 -0.62,1.44 Q-0.66,1.2 -0.64,1.0 Q-0.62,0.82 -0.5,0.68 Q-0.44,0.56 -0.42,0.42 Q-0.4,0.2 -0.34,0.0 Z'), g, edge);
    // Maul innen, Zähne, Nase, Auge, runde Ohren
    s += P(PP('M0.66,2.555 L0.47,2.553 L0.6,2.5 Z'), dk) + Ln(PP('M0.62,2.55 L0.615,2.53 M0.55,2.55 L0.55,2.53'), '#efe2c4', lw(0.018));
    s += E(...pt(0.72, 2.66), c.sx(0.04, Zf), c.sx(0.032, Zf), dk) + E(...pt(0.36, 2.74), c.sx(0.03, Zf), c.sx(0.024, Zf), dk);
    s += C(...pt(0.02, 2.86), c.sx(0.08, Zf), g2) + C(...pt(0.03, 2.85), c.sx(0.038, Zf), dk);
    // naher Arm: Schulter, Oberarm nach vorn, Ellbogen, Unterarm, Pranke mit hängenden Krallen
    s += P(PP(limb([[-0.06, 2.16, 0.19], [0.3, 1.94, 0.15], [0.6, 1.98, 0.12]])), g, edge);
    s += E(...pt(0.7, 1.92), c.sx(0.12, Zf) * ku, c.sx(0.1, Zf), g, edge);
    cl = '';
    for (const k of [0, 1, 2, 3]) cl += PP(`M${0.72 + k * 0.035},${1.88 - k * 0.012} Q${0.8 + k * 0.035},${1.82 - k * 0.012} ${0.78 + k * 0.035},${1.74 - k * 0.012}`);
    s += Ln(cl, '#ece0c2', lw(0.024), ' stroke-linecap="round"');
    // Fell- und Muskelzeichnung, Glanz auf Buckel, Stirn, Keule und Unterarm (blank gegriffen)
    s += mus('M-0.48,1.3 Q-0.24,1.06 0.06,1.0 M0.2,0.86 Q0.08,0.62 0.0,0.3 M0.16,1.86 Q0.3,1.6 0.36,1.4', 0.3);
    s += glanz('M-0.58,1.5 Q-0.52,2.0 -0.3,2.4 Q-0.14,2.64 0.06,2.8 M0.24,2.86 Q0.38,2.82 0.46,2.76 M-0.1,2.3 Q0.1,2.12 0.3,2.06 M-0.54,0.95 Q-0.4,0.7 -0.36,0.4');
  } else {
    // Stier im Angriff, Profil: ferne Glieder (Vorderbein senkrecht gestemmt, Hinterbein unter dem Bauch) und fernes Horn
    s += P(PP('M0.42,0.86 L0.72,0.86 Q0.7,0.62 0.67,0.46 Q0.64,0.36 0.64,0.16 L0.72,0.0 L0.48,0.0 L0.5,0.14 Q0.5,0.32 0.49,0.42 Q0.46,0.6 0.42,0.86 Z'), far, edge);
    s += P(PP('M-1.26,1.04 L-0.9,0.86 Q-1.02,0.64 -1.2,0.5 Q-1.28,0.42 -1.28,0.34 Q-1.26,0.18 -1.18,0.02 L-1.18,0.0 L-1.4,0.0 L-1.44,0.14 Q-1.48,0.3 -1.5,0.4 Q-1.52,0.56 -1.44,0.76 Q-1.38,0.92 -1.26,1.04 Z'), far, edge);
    s += P(PP('M1.42,1.46 Q1.56,1.78 1.92,1.8 Q1.98,1.78 1.94,1.74 Q1.68,1.7 1.56,1.4 Z'), B('#7a5a34'), edge);
    // Rumpf: Kruppe, leicht durchhängender Rücken, mächtiger Nackenbuckel, Nacken fällt zum gesenkten Kopf (breite
    // Stirn, Nasenrücken, Flotzmaul), Kehle, Wamme, tiefe Brust, Bauch, Flanke, Keule bis zum Sitzbeinhöcker
    s += P(PP('M-1.5,1.66 Q-1.16,1.72 -0.8,1.66 Q-0.42,1.62 -0.14,1.74 Q0.16,1.92 0.42,2.06 Q0.64,2.14 0.84,2.04 Q1.1,1.9 1.3,1.64 Q1.42,1.5 1.54,1.42 Q1.64,1.34 1.7,1.22 Q1.84,1.02 1.94,0.84 Q2.0,0.74 1.98,0.66 Q1.94,0.6 1.86,0.62 Q1.78,0.64 1.72,0.66 Q1.64,0.7 1.58,0.78 Q1.48,0.86 1.36,0.9 Q1.22,0.88 1.12,0.8 Q1.0,0.7 0.9,0.64 Q0.8,0.58 0.66,0.58 Q0.4,0.6 0.14,0.64 Q-0.2,0.66 -0.48,0.74 Q-0.74,0.82 -0.92,0.9 Q-1.2,1.0 -1.42,1.06 Q-1.62,1.18 -1.68,1.36 Q-1.68,1.54 -1.5,1.66 Z'), g, edge);
    // nahes Vorderbein weit vorgestemmt: kräftiger Unterarm, Vorderfußwurzel, Röhre, Fesselgelenk, Klaue
    s += P(PP('M0.56,1.02 Q0.78,1.06 0.92,0.98 Q1.02,0.76 1.08,0.5 Q1.12,0.42 1.13,0.36 Q1.18,0.22 1.28,0.08 L1.36,0.0 L1.1,0.0 L1.06,0.1 Q1.0,0.24 0.96,0.34 Q0.93,0.42 0.88,0.48 Q0.8,0.62 0.66,0.74 Q0.56,0.84 0.56,1.02 Z'), g, edge);
    // nahes Hinterbein stößt ab: Unterschenkel schräg nach hinten, Sprunggelenk mit Fersenhöcker, Röhre, Klaue
    s += P(PP('M-0.84,1.2 Q-0.82,0.96 -0.98,0.76 Q-1.14,0.6 -1.28,0.5 Q-1.4,0.38 -1.5,0.24 Q-1.58,0.12 -1.62,0.0 L-1.88,0.0 Q-1.84,0.12 -1.78,0.24 Q-1.72,0.36 -1.68,0.46 Q-1.66,0.54 -1.7,0.62 Q-1.74,0.8 -1.72,1.02 Q-1.68,1.3 -1.46,1.4 Q-1.1,1.42 -0.84,1.2 Z'), g, edge);
    // Ohr nach hinten, nahes Horn: kräftige Sichel aus der Stirn seitlich nach vorn und oben
    s += P(PP('M1.42,1.43 Q1.3,1.5 1.16,1.47 Q1.26,1.39 1.42,1.37 Z'), g2);
    s += P(PP('M1.48,1.52 Q1.64,1.9 2.04,1.9 Q2.12,1.88 2.06,1.83 Q1.76,1.8 1.64,1.44 Z'), B('#e2c48c'), edge);
    // Schwanz peitscht in S-Form nach oben, Quaste
    s += Ln(PP('M-1.58,1.6 Q-1.92,1.64 -1.92,1.92 Q-1.9,2.18 -2.08,2.32'), g2, lw(0.08), ' stroke-linecap="round"');
    s += E(...pt(-2.11, 2.36), c.sx(0.09, Zf), c.sx(0.14, Zf), B('#4a301a'));
    // Auge unter dem Hornansatz, Nüstern, Flotzmaul
    s += E(...pt(1.62, 1.2), c.sx(0.05, Zf), c.sx(0.035, Zf), dk) + C(...pt(1.93, 0.72), c.sx(0.035, Zf), dk) + Ln(PP('M1.84,0.64 Q1.78,0.68 1.72,0.67'), dk, lw(0.02));
    // Muskelzeichnung: Schulterblatt, Ellbogen, Rippenbogen, Flanke, Keule, Wamme; Glanz auf Buckel, Stirn, Keule
    s += mus('M0.84,1.96 Q0.6,1.5 0.68,1.06 M-0.92,1.52 Q-0.78,1.24 -0.92,1.0 M1.0,0.78 Q1.12,0.96 1.3,0.94 M-1.66,0.66 Q-1.6,0.56 -1.66,0.46', 0.3) + mus('M0.3,1.5 Q0.0,1.28 -0.3,1.36', 0.18);
    s += glanz('M-1.48,1.7 Q-1.0,1.74 -0.5,1.68 Q-0.12,1.78 0.28,2.0 Q0.6,2.16 0.88,2.04 M1.62,1.36 Q1.78,1.14 1.9,0.9 M-1.62,1.3 Q-1.6,1.06 -1.5,0.92 M0.94,0.86 Q1.02,0.64 1.08,0.48');
  }
  // Schild am Sockel
  s += rq(c, X - 0.75, Y + 0.32, X + 0.75, Y + 0.68, Z - 0.01, '#b8955a') + textAt(c, X, Y + 0.42, Z - 0.02, 0.17, bear ? 'DER BÄR' : 'DER STIER', '#2a1e10', { weight: 700, ls: 2 });
  return s;
}

/** Fernsehteam: Kamera auf Stativ mit Kameramann, Reporterin mit Mikrofon, Leuchte */
function tvTeam(c, items, X, Z, side, r) {
  const Zc = Z - 1.6, Xc = X - side * 0.6;
  items.push({ z: Zc, f: () => {
    const Y = c.ground(Xc, Zc);
    c.foot('Stativ', Xc, Y, Zc);
    const top = [Xc, Y + 1.45, Zc];
    let s = Ln(seg(c, [Xc - 0.35, Y, Zc - 0.2], top) + seg(c, [Xc + 0.35, Y, Zc - 0.2], top) + seg(c, [Xc, Y, Zc + 0.35], top), '#2a2c30', Math.max(0.6, c.sx(0.03, Zc)));
    s += rq(c, Xc - 0.25, Y + 1.45, Xc + 0.3, Y + 1.75, Zc, '#1e2024') + rq(c, Xc + side * 0.3 - 0.06, Y + 1.5, Xc + side * 0.3 + 0.06, Y + 1.7, Zc - 0.01, '#3a4a6a');
    return s + standing(c, Xc - side * 0.55, Zc + 0.3, r.fork('kamera'), { back: true, hands: [[side * 14, 88], [side * 10, 96]] });
  } });
  items.push({ z: Z, f: () => standing(c, X + side * 1.4, Z, r.fork('reporterin'), { dir: -side, coat: r.pick(['#b8413c', '#2f5d8a', '#e8e2d6']), hands: [[side * -9, 96], [side * 8, 50]] }) });
  const Zl = Z - 0.6, Xl = X + side * 2.6;
  items.push({ z: Zl, f: () => {
    const Y = c.ground(Xl, Zl);
    c.foot('Leuchte', Xl, Y, Zl);
    // Softbox auf Dreibeinstativ: schwarzes Gehäuse, leuchtende Front leicht zur Reporterin gedreht
    const tp = [Xl, Y + 1.9, Zl];
    let t = Ln(seg(c, [Xl - 0.4, Y, Zl - 0.25], tp) + seg(c, [Xl + 0.4, Y, Zl - 0.25], tp) + seg(c, [Xl, Y, Zl + 0.4], tp), '#2a2c30', Math.max(0.6, c.sx(0.03, Zl)));
    t += rq(c, Xl - 0.02, Y + 1.9, Xl + 0.02, Y + 2.05, Zl, '#2a2c30');
    t += rq(c, Xl - 0.34, Y + 2.0, Xl + 0.34, Y + 2.5, Zl - 0.01, '#16181c') + rq(c, Xl - 0.29, Y + 2.04, Xl + 0.29, Y + 2.46, Zl - 0.02, c.air('#f6efe0', Zl, 0.6));
    return t;
  } });
}

/** Börsengebäude: Sockelgeschoss, Freitreppe, Säulenportikus mit Giebel, LED-Kursband über dem Eingang */
function exchange(c, X, Z, p, r, bull = null) {
  const w = 34, h = 20, x0 = X - w / 2, x1 = X + w / 2, stone = '#d8d0c0';
  shadowBox(c, x0, x1, Z, Z + 14, h, 0, 0.4);
  let s = solid(c, x0, x1, 0, h, Z, Z + 14, stone, { face: (nm, F, ww, hh, nv, ZZ) => {
    if (nm !== 'front') return '';
    let t = P(F.q(0, 0, ww, 1.4), c.air('#b8b0a0', ZZ, 0.9));
    let jt = '';
    for (let y = 2.2; y < hh - 3; y += 0.9) jt += F.q(0, y, ww, y + 0.05);
    t += P(jt, c.air(darken(stone, 0.12), ZZ, 0.9), O(0.6));
    return t + P(F.q(0, 0, ww, hh), `url(#${c.def('schmutz', (id) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3028" stop-opacity="0"/><stop offset=".7" stop-color="#3a3028" stop-opacity=".04"/><stop offset="1" stop-color="#2a2420" stop-opacity=".2"/></linearGradient>`)})`);
  } });
  // Portikus: Stufen, dunkle Halle, Säulen, Gebälk und Giebel
  const px0 = X - 11, px1 = X + 11, pz = Z - 3.2;
  s += rq(c, px0, 1.4, px1, 13.5, Z - 0.02, c.air('#3a3630', Z, 0.8));
  for (let i = -1; i <= 1; i++) s += door(c, X + i * 4.5, 1.4, Z - 0.03, 2.2, { h: 4.2, frame: '#2a2622', lit: true, name: 'Portal' });
  s += steps(c, px0 - 1, px1 + 1, pz, 0, 1.4, 5, '#c8c0b0');
  s += solid(c, px0, px1, 1.4, 1.6, pz, Z, '#c8c0b0', { snow: true });
  for (let i = 0; i < 8; i++) s += column(c, px0 + 0.8 + (i * (px1 - px0 - 1.6)) / 7, pz + 0.4, 1.6, 13.4, 1.05, '#e4ddd0');
  s += solid(c, px0 - 0.3, px1 + 0.3, 13.4, 15, pz, Z, '#d8d0c0', { face: (nm, F, ww) => (nm === 'front' ? P(F.q(0, 0, ww, 0.2), '#a8a090') : '') });
  const g0 = c.p(px0 - 0.3, 15, pz), g1 = c.p(X, 18.6, pz), g2 = c.p(px1 + 0.3, 15, pz);
  s += P(`M${n(g0[0])} ${n(g0[1])}L${n(g1[0])} ${n(g1[1])}L${n(g2[0])} ${n(g2[1])}z`, c.air('#e0d8ca', pz, 0.9)) + Ln(`M${n(g0[0])} ${n(g0[1])}L${n(g1[0])} ${n(g1[1])}L${n(g2[0])} ${n(g2[1])}`, c.air('#a8a090', pz, 0.9), Math.max(0.8, c.sx(0.2, pz)));
  s += textAt(c, X, 13.75, pz - 0.02, 0.85, 'BÖRSE WIBORIEN', c.air('#5a5246', pz, 0.8), { weight: 700, ls: 3 });
  // LED-Kursband quer über die Halle hinter den Säulen
  const a = c.p(px0 + 0.5, 12.6, Z - 0.05), b = c.p(px1 - 0.5, 11.7, Z - 0.05);
  s += R(a[0], a[1], b[0] - a[0], b[1] - a[1], '#05070a');
  const up = p.cue?.arrow ? p.cue.arrow === 'up' : bull ?? (p.mood ?? 0) >= 0, tr = r.fork('kurse');
  const syms = ['WBX', 'NORD', 'KANT', 'LIND', 'FERR', 'ALTA', 'HAFN'];
  const its = syms.map((sy) => { const u = tr.chance(bull == null ? (up ? 0.75 : 0.25) : up ? 0.9 : 0.1); return [sy, (tr.range(20, 400)).toFixed(2).replace('.', ','), `${u ? '+' : '−'}${tr.range(0.2, 4.5).toFixed(1).replace('.', ',')} %`, u ? 1 : 0]; });
  const fs = (b[1] - a[1]) * 0.62;
  let tx = '', xx = a[0] + fs;
  for (const [sy, v, ch, u] of its) { if (xx > b[0] - fs * 6) break; tx += `<tspan x="${n(xx)}" fill="#f2c14e">${sy}</tspan><tspan dx="${n(fs * 0.4)}" fill="${u ? '#3fd18a' : '#ff5a52'}">${ch}</tspan>`; xx += fs * (sy.length * 0.66 + ch.length * 0.62 + 2); }
  if (fs > 3) s += `<text y="${n(b[1] - (b[1] - a[1]) * 0.24)}" font-size="${n(fs)}" font-weight="700" font-family="system-ui,sans-serif">${tx}</text>`;
  if (c.mirror == null) hook(c, { t: 'tick', x: a[0], y: a[1], w: b[0] - a[0], h: b[1] - a[1], items: its, alarm: false });
  return s;
}

/** Taxi: Auto in Elfenbein mit Dachschild */
function taxi(c, X, Z, dir, r) {
  const Y = c.ground(X, Z);
  return car(c, X, Z, dir, '#efe4b0', r) + rq(c, X - 0.3, Y + 1.5, X + 0.3, Y + 1.72, Z + 0.9, c.air('#f2c230', Z, 0.6)) + textAt(c, X, Y + 1.55, Z + 0.88, 0.14, 'TAXI', '#2a2c30', { weight: 800 });
}

/**
 * Börsenplatz aus Augenhöhe: die Skulptur steht groß im Vordergrund (Stier links, nach rechts anstürmend; Bär rechts,
 * aufgerichtet nach links), dahinter das angeschnittene Börsengebäude mit Kursband (grün beim Stier, rot beim Bären,
 * sofern das Thema keine Richtung vorgibt), daneben das Fernsehteam; vorn auf der Gegenseite eine große Gruppe aus dem
 * Büro (beim Stier mit gereckter Faust, beim Bären mit der Hand am Kopf). Kein Straßenverkehr vor der Börse.
 */
function boerseItems(c, p, pl, r, sc, kind) {
  const bull = kind !== 'baer';
  const res = streetItems(c, p, pl, r, sc, 'boerse', { plaza: true, bull });
  const items = res.items, X = pl.X, Z0 = pl.Z, side = bull ? -1 : 1;
  const sx = (fx, Z) => ((fx * c.W - c.cx) * Z) / c.f;
  // Skulptur: so nah, dass sie etwa ein Drittel der Bildhöhe einnimmt, ganz im Bild (Sockel auf dem Pflaster)
  const Zb = Math.max(zNear(c, 0, 14) * 1.25, 8.5), Xb = sx(bull ? 0.3 : 0.7, Zb);
  items.push({ z: Zb + 1, f: () => bronze(c, Xb, Zb, bull ? 'stier' : 'baer', -side, r.fork('bronze')) });
  // Fernsehteam neben der Skulptur (Reporterin mit dem Tier im Hintergrund), Zaungäste mit Telefon
  tvTeam(c, items, Xb - side * 5.6, Zb + 4.5, side, r.fork('tv'));
  // Zaungäste neben dem Sockel (nicht dahinter: sonst schneidet ihn der Sockel in der Hüfte ab), zur Skulptur gewandt,
  // eine fotografiert mit dem Telefon
  const zr = r.fork('zaungaeste'), pw = bull ? 2.6 * 0.94 : 1.7 * 1.18;
  for (let i = 0; i < 3; i++) { const Xi = Xb - side * (pw + 1.3 + i * 0.75) + zr.range(-0.15, 0.15), Zi = Zb + 0.6 + zr.range(0, 1.2), rr = zr.fork(`z${i}`); items.push({ z: Zi, f: () => standing(c, Xi, Zi, rr, { back: i !== 1, dir: side, m: side, pose: i === 1 ? 'handy' : i === 2 ? 'zeigen' : undefined }) }); }
  // verdeckt die Skulptur (Sockel samt Tier) eine Figur ganz oder teilweise? Dann steht dort niemand
  const sk0 = c.p(Xb - pw - 0.3, 0, Zb), sk1 = c.p(Xb + pw + 0.3, 0, Zb), skTop = c.p(Xb, c.ground(Xb, Zb) + (bull ? 3.4 : 4.6), Zb)[1];
  const behind = (Xi, Zi) => { if (Zi <= Zb) return false; const [x] = c.p(Xi, 0, Zi), wq = c.sx(0.5, Zi); return x + wq > Math.min(sk0[0], sk1[0]) && x - wq < Math.max(sk0[0], sk1[0]) && c.p(Xi, c.ground(Xi, Zi), Zi)[1] > skTop; };
  const fr = r.fork('fahnen');
  for (let i = 0; i < 4; i++) { const Xf = X - 13 + i * 2 + (i > 1 ? 22 : 0), Zf = Z0 - 2.6, col = ['#1f4f9a', '#c0262d', '#2e7d4f', '#e8c23a'][i]; items.push({ z: Zf, f: () => mastFlag(c, Xf, c.ground(Xf, Zf), Zf, 9, col) }); }
  const Zs = Zb + 6, Xs = sx(bull ? 0.88 : 0.12, Zs);
  items.push({ z: Zs, f: () => { const Y = c.ground(Xs, Zs); c.foot('Schild', Xs, Y, Zs); return rq(c, Xs - 0.04, Y, Xs + 0.04, Y + 2.9, Zs, '#5a6068') + rq(c, Xs - 0.9, Y + 2.5, Xs + 0.9, Y + 2.85, Zs - 0.01, c.air('#1f5a9a', Zs, 0.6)) + textAt(c, Xs, Y + 2.6, Zs - 0.02, 0.2, 'Börsenplatz', '#ffffff', { weight: 700 }); } });
  // Menschen aus den Büros im Mittelgrund vor der Freitreppe
  const br = r.fork('buero'), dress = (j, rr) => ({ coat: rr.pick(['#2a2e3a', '#3a3a40', '#4a4e58', '#6a6a70', '#c8c0b0']), hands: rr.chance(0.5) ? [[-11, 46], [9, 80]] : [[-10, 50], [11, 47]] });
  for (let i = 0; i < 4; i++) { const Xg = X + (i - 1.5) * 6 + br.range(-1, 1), Zg = Z0 - br.range(4, 8), k = br.int(1, 3), gr = br.fork(`b${i}`); group(c, items, Xg, Zg, k, gr, { each: dress, ok: (Xi, Zi) => !behind(Xi, Zi) }); }
  // Passanten quer über den Platz hinter der Skulptur
  const pr = r.fork('passanten');
  for (let i = 0; i < 4; i++) { const Zi = pr.range(Zb + 3, Z0 - 4), Xi = sx(pr.range(0.05, 0.95), Zi), rr = pr.fork(`p${i}`); if (behind(Xi, Zi)) continue; items.push({ z: Zi, f: () => strolling(c, Zi, 1.6 + (i % 3) * 0.7, i, () => human(c, Xi, Zi, rr, { back: false })) }); }
  // große Vordergrundgruppe auf der Gegenseite der Skulptur
  foreGroup(c, items, r.fork('vorn'), { side: -side, k: 3, fx: bull ? 0.86 : 0.14, mood: bull ? 'jubel' : 'sorge', office: true });
  // weitere Passanten (renderV3) weder hinter noch im Sockel
  const keep0 = res.keep;
  res.keep = (Xi, Zi) => (!keep0 || keep0(Xi, Zi)) && !behind(Xi, Zi) && !(Math.abs(Xi - Xb) < pw + 0.8 && Zi > Zb - 0.8 && Zi < Zb + 3.4);
  const walk0 = res.walk;
  res.walk = (Xi, Zi) => walk0(Xi, Zi) && !(Math.abs(Xi - Xb) < pw + 0.8 && Zi > Zb - 0.8 && Zi < Zb + 3.4);
  return res;
}

/**
 * Börsengang vor dem Börsengebäude: Banner der neuen Firma zwischen den Säulen (Logo aus dem Bildzeichen, sonst
 * Schriftzug), Konfetti über der Freitreppe, der Vorstand jubelt und klatscht vor dem Portal, Fernsehteam und
 * Fotografen davor, vorn eine Gruppe aus dem Büro. Kein Symbol im Himmel.
 */
function ipoItems(c, p, pl, r, sc) {
  const res = streetItems(c, p, pl, r, sc, 'boerse', { plaza: true, bull: true });
  const items = res.items, X = pl.X, Z0 = pl.Z, side = r.sign(), pz = Z0 - 3.2;
  const name = p.cue?.ticker ?? r.pick(['NORDWERK', 'ALTAVIS', 'LINDHOLM', 'KANTOR', 'FERRATA']);
  const bc = c.pal?.a1 ?? r.pick(['#1f4f9a', '#7a1f2a', '#1f6a4a', '#2a2e3a']);
  // Banner zwischen den Säulen (vor der Halle, hinter den Säulen) und zwei schmale Fahnen am Gebälk
  items.push({ z: pz + 0.3, f: () => {
    let t = '';
    for (const k of [-1, 1]) {
      const xm = X + k * 5.6;
      t += rq(c, xm - 1.6, 5.2, xm + 1.6, 13.2, pz + 0.3, c.air(c.shade(bc, [0, 0, -1], 0.95), pz, 0.8));
      t += logoFront(c, p.cue, xm, 10.6, pz + 0.29, 2.0, { ticker: false }) || textAt(c, xm, 10.4, pz + 0.29, 0.62, name.slice(0, 8), '#ffffff', { weight: 800 });
      t += textAt(c, xm, 6.4, pz + 0.29, 0.34, 'WILLKOMMEN', c.air('#f4efe2', pz, 0.8), { weight: 700, ls: 1 });
    }
    return t;
  } });
  // Vorstand vor dem Portal auf der unteren Stufe: jubelt, klatscht, eine hält den Daumen hoch
  const vr = r.fork('vorstand');
  for (let i = 0; i < 5; i++) {
    const Xi = X + (i - 2) * 1.0 + vr.range(-0.15, 0.15), Zi = pz - 2.0 - vr.range(0, 0.6), rr = vr.fork(`v${i}`);
    const hands = i === 2 ? [[-12, 116], [12, 118]] : i % 2 ? [[-2, 74], [2, 75]] : [[-10, 50], [10, 108]];
    items.push({ z: Zi, f: () => standing(c, Xi, Zi, rr, { coat: rr.pick(['#2a2e3a', '#3a3a40', '#1e2230', '#5a5e68']), kind: 'sakko', dir: rr.sign(), hands }) });
  }
  // Konfetti über der Gruppe (im Bildraum vor dem Portal, fällt; nur kleine Rechtecke in drei Farben)
  items.push({ z: pz - 2.6, f: () => {
    const cr = r.fork('konfetti'), a = c.p(X - 6, 2.2, pz - 2.6), b = c.p(X + 6, 7.5, pz - 2.6), sz = Math.max(1, c.sx(0.06, pz));
    const cols = ['#f2c230', '#e84a3a', '#3a8ae8', '#f4f2ec', '#3fd18a'];
    let t = '';
    for (let i = 0; i < 90; i++) { const x = cr.range(a[0], b[0]), y = cr.range(b[1], a[1]); t += `<rect x="${n(x)}" y="${n(y)}" width="${n(sz * 2)}" height="${n(sz)}" fill="${cols[i % cols.length]}" transform="rotate(${Math.round(cr.range(0, 180))} ${n(x)} ${n(y)})"/>`; }
    return t;
  } });
  // Fernsehteam und Fotografen vor der Treppe, zur Gruppe gewandt
  tvTeam(c, items, X + side * 7, pz - 7.5, -side, r.fork('tv'));
  const fr = r.fork('foto');
  for (let i = 0; i < 2; i++) { const Xi = X - side * (2.5 + i * 1.6), Zi = pz - 6.5 - i * 0.5, rr = fr.fork(`f${i}`); items.push({ z: Zi, f: () => standing(c, Xi, Zi, rr, { back: true, hands: [[-4, 88], [4, 88]] }) }); }
  foreGroup(c, items, r.fork('vorn'), { side: side, k: 2, mood: 'schauen', office: true });
  return res;
}

// ================================================================================================ Parlament
/** Absperrgitter der Polizei: Reihe verzinkter Gitter auf Füßen von x0 bis x1 bei Tiefe Z */
function barriers(c, x0, x1, Z) {
  const Y = c.ground((x0 + x1) / 2, Z);
  c.foot('Absperrung', x0, c.ground(x0, Z), Z);
  let d = '', f = '';
  for (let x = x0; x < x1 - 0.5; x += 2.5) {
    const a = c.p(x, Y + 1.1, Z), b = c.p(x + 2.3, Y + 0.1, Z);
    d += `M${n(a[0])} ${n(b[1])}V${n(a[1])}H${n(b[0])}V${n(b[1])}z`;
    for (let k = 1; k < 8; k++) { const xx = a[0] + ((b[0] - a[0]) * k) / 8; f += `M${n(xx)} ${n(a[1])}V${n(b[1])}`; }
  }
  const col = c.air('#a8b0b8', Z, 0.7);
  return Ln(d, col, Math.max(0.8, c.sx(0.05, Z))) + Ln(f, col, Math.max(0.4, c.sx(0.02, Z)), O(0.8));
}

/** Parlamentsgebäude: lange Flügel mit Fensterachsen, Mittelrisalit mit Säulenportikus und Giebel, Tambour mit Kuppel */
function parliamentHall(c, X, Z, r) {
  const w = 64, h = 17, x0 = X - w / 2, x1 = X + w / 2, stone = '#ddd6c8';
  shadowBox(c, x0, x1, Z, Z + 22, h, 0, 0.4);
  let s = solid(c, x0, x1, 0, h, Z, Z + 22, stone, { face: (nm, F, ww, hh, nv, ZZ) => {
    if (nm !== 'front') return '';
    let t = P(F.q(0, 0, ww, 1.6), c.air('#bdb5a6', ZZ, 0.9));
    let rv = '', gl = '', on = '';
    for (let j = 0; j < 3; j++) for (let x = 1.6; x < ww - 2; x += 3.2) {
      if (Math.abs(x - ww / 2) < 13) continue;
      const b = 2.6 + j * 4.6;
      rv += F.q(x - 0.15, b - 0.15, x + 1.55, b + 2.75);
      (r() < (c.T.win ?? 0) ? (on += F.q(x, b, x + 1.4, b + 2.6)) : (gl += F.q(x, b, x + 1.4, b + 2.6)));
    }
    t += P(rv, c.air(darken(stone, 0.35), ZZ, 0.9)) + P(gl, c.air(c.T.night ? '#1a2240' : mix(c.T.sky[2] ?? '#9ab', '#2a3550', 0.5), ZZ, 0.85)) + P(on, c.air('#ffd690', ZZ, 0.5));
    t += P(F.q(0, hh - 1.2, ww, hh - 0.9), c.air(darken(stone, 0.3), ZZ, 0.9)) + P(F.q(0, hh - 0.9, ww, hh), c.air(lighten(stone, 0.1), ZZ, 0.9));
    return t + P(F.q(0, 0, ww, hh), `url(#${c.def('schmutz', (id) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3028" stop-opacity="0"/><stop offset=".7" stop-color="#3a3028" stop-opacity=".04"/><stop offset="1" stop-color="#2a2420" stop-opacity=".2"/></linearGradient>`)})`);
  } });
  // Kuppel auf Tambour hinter dem Portikus
  const Zd = Z + 9, dr = 8.5, yb = h + 0.5;
  const d0 = c.p(X - dr, yb + 6, Zd), d1 = c.p(X + dr, yb, Zd);
  s += R(d0[0], d0[1], d1[0] - d0[0], d1[1] - d0[1], c.lgu([[0, darken(stone, 0.25)], [0.45, lighten(stone, 0.05)], [1, darken(stone, 0.3)]], d0[0], 0, d1[0], 0));
  let cl = '';
  for (let i = 0; i < 10; i++) { const xx = d0[0] + ((d1[0] - d0[0]) * (i + 0.5)) / 10; cl += `M${n(xx)} ${n(d0[1] + 2)}V${n(d1[1] - 1)}`; }
  s += Ln(cl, c.air(darken(stone, 0.4), Zd, 0.9), Math.max(0.6, c.sx(0.35, Zd)), O(0.6));
  const dc = c.p(X, yb + 6, Zd), rx = c.sx(dr * 1.02, Zd), ry = c.sx(dr * 0.95, Zd), copper = c.air('#6a9a8a', Zd, 0.85);
  s += P(`M${n(dc[0] - rx)} ${n(dc[1])}A${n(rx)} ${n(ry)} 0 0 1 ${n(dc[0] + rx)} ${n(dc[1])}z`, c.lgu([[0, lighten(copper, 0.15)], [0.5, copper], [1, darken(copper, 0.35)]], dc[0] - rx * c.side, 0, dc[0] + rx * c.side, 0));
  let rib = '';
  for (let i = 1; i < 6; i++) { const t = (i / 6) * 2 - 1, xx = dc[0] + t * rx; rib += `M${n(xx)} ${n(dc[1])}Q${n(dc[0] + t * rx * 0.6)} ${n(dc[1] - ry * 0.95)} ${n(dc[0])} ${n(dc[1] - ry)}`; }
  s += Ln(rib, darken(copper, 0.25), Math.max(0.5, c.sx(0.15, Zd)), O(0.7));
  const lt = c.p(X - 1.2, yb + 6 + dr * 0.95 + 2.6, Zd), lb = c.p(X + 1.2, yb + 6 + dr * 0.9, Zd);
  s += R(lt[0], lt[1], lb[0] - lt[0], lb[1] - lt[1], c.air(stone, Zd, 0.9)) + P(`M${n(lt[0] - 2)} ${n(lt[1])}L${n((lt[0] + lb[0]) / 2)} ${n(lt[1] - c.sx(1.4, Zd))}L${n(lb[0] + 2)} ${n(lt[1])}z`, copper);
  // Mittelrisalit mit Portikus
  const px0 = X - 12, px1 = X + 12, pz = Z - 3.6;
  s += solid(c, px0 - 1, px1 + 1, 0, h + 1.5, Z - 0.6, Z, stone, { snow: true });
  s += rq(c, px0, 1.6, px1, 12.8, Z - 0.62, c.air('#3a3630', Z, 0.8));
  for (let i = -1; i <= 1; i++) s += door(c, X + i * 5, 1.6, Z - 0.63, 2.2, { h: 4.4, frame: '#2a2622', lit: true, name: 'Portal' });
  s += steps(c, px0 - 2, px1 + 2, pz, 0, 1.6, 6, '#cfc7b8');
  s += solid(c, px0, px1, 1.6, 1.8, pz, Z - 0.6, '#cfc7b8', { snow: true });
  for (let i = 0; i < 8; i++) s += column(c, px0 + 0.9 + (i * (px1 - px0 - 1.8)) / 7, pz + 0.5, 1.8, 12.8, 1.15, '#e8e1d4');
  s += solid(c, px0 - 0.4, px1 + 0.4, 12.8, 14.6, pz, Z - 0.6, stone);
  const g0 = c.p(px0 - 0.4, 14.6, pz), g1 = c.p(X, 18.8, pz), g2 = c.p(px1 + 0.4, 14.6, pz);
  s += P(`M${n(g0[0])} ${n(g0[1])}L${n(g1[0])} ${n(g1[1])}L${n(g2[0])} ${n(g2[1])}z`, c.air(lighten(stone, 0.04), pz, 0.9)) + Ln(`M${n(g0[0])} ${n(g0[1])}L${n(g1[0])} ${n(g1[1])}L${n(g2[0])} ${n(g2[1])}`, c.air(darken(stone, 0.3), pz, 0.9), Math.max(0.8, c.sx(0.22, pz)));
  s += textAt(c, X, 13.25, pz - 0.02, 0.9, 'DEM VOLKE WIBORIENS', c.air('#5a5246', pz, 0.8), { weight: 700, ls: 3 });
  return s;
}

function parliamentItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z;
  items.push({ z: Z0, f: () => {
    // Kaihöhe der Kulisse (am Fluss liegt der Platz höher): Bau in Bodenhöhe verschoben zeichnen
    const Yb = c.ground(X, Z0), p0 = c.p, f0 = c.foot;
    c.foot('Parlament', X, Yb, Z0);
    c.p = (x, y, z) => p0(x, y + Yb, z); c.foot = (nm, x, y, z) => f0(nm, x, y + Yb, z);
    try { return parliamentHall(c, X, Z0, r.fork('bau')); } finally { c.p = p0; c.foot = f0; }
  } });
  // Fahnenmasten seitlich vor den Flügeln
  const cols = ['#1f4f9a', '#e8c23a', '#1f4f9a', '#c0262d', '#1f4f9a', '#e8c23a'];
  for (let i = 0; i < 6; i++) { const Xf = X + (i < 3 ? -24 + i * 3 : 18 + (i - 3) * 3), Zf = Z0 - 3; items.push({ z: Zf, f: () => mastFlag(c, Xf, c.ground(Xf, Zf), Zf, 11, cols[i]) }); }
  // Dienstwagen vor der Treppe, Fahrer wartet
  const dr = r.fork('dienst');
  for (let i = 0; i < 2; i++) { const Xc = X + (i ? 7 : -7), Zc = Z0 - 7.5; items.push({ z: Zc, f: () => car(c, Xc, Zc, i ? -1 : 1, '#1e2228', dr.fork(`c${i}`)) }); }
  items.push({ z: Z0 - 8.3, f: () => standing(c, X + 4.5, Z0 - 8.3, dr.fork('fahrer'), { coat: '#1e2228', pants: '#1e2228', dir: 1 }) });
  // Polizeiabsperrung mit Durchlass, Polizeiwagen, zwei Beamte
  const Zb = Z0 - 11;
  items.push({ z: Zb, f: () => barriers(c, X - 26, X - 3, Zb) + barriers(c, X + 3, X + 26, Zb) });
  const pr = r.fork('polizei'), side = pr.sign();
  items.push({ z: Zb - 2.8, f: () => van(c, X + side * 20, Zb - 2.8, -side, '#e8ecef', pr, 'POLIZEI') });
  for (let i = 0; i < 2; i++) items.push({ z: Zb - 0.8, f: () => standing(c, X + (i ? 2.4 : -2.4), Zb - 0.8, pr.fork(`b${i}`), { coat: '#2a3a5a', pants: '#1e2430', cap: '#2a3a5a', vest: i ? '#d8e840' : null }) });
  // Journalisten mit Kameras und Mikrofonen, Fernsehteam, Besuchergruppen
  tvTeam(c, items, X - side * 7, Zb - 4.5, side, r.fork('tv'));
  group(c, items, X + side * 6, Zb - 3.0, 4, r.fork('presse'), { back: true, each: (j, rr) => ({ hands: j % 2 ? [[-6, 96], [7, 98]] : [[-10, 52], [9, 94]] }) });
  const vr = r.fork('besucher');
  for (let i = 0; i < 4; i++) group(c, items, X + (i - 1.5) * 9 + vr.range(-2, 2), Zb - vr.range(6, 12), vr.int(2, 4), vr.fork(`v${i}`));
  // Baumreihen und Laternen an den Seiten des Vorplatzes (Uferpromenade)
  const tr = r.fork('baeume');
  for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) { const Zt = Zb - 2 - i * 6, Xt = X + sd * (30 - i * 1.5); items.push({ z: Zt, f: ((Xt, Zt, rr) => () => realTree(c, Xt, Zt, rr, rr.range(9, 12)))(Xt, Zt, tr.fork(`t${sd}${i}`)) }); }
  for (const sd of [-1, 1]) items.push({ z: Zb - 9, f: () => lamp(c, X + sd * 26, Zb - 9, -sd) });
  passers(c, items, zNear(c, 0, 4) * 1.1, Zb - 6, r.fork('passanten'), 4);
  return { items, people: 2, keep: (Xp, Zp) => Zp < Zb - 13 };
}

// ================================================================================================ Kraftwerk, Rechenzentrum, Pipeline
/** gemeinsamer Verschmutzungsverlauf (nach unten dunkler), auf jede Fläche legbar */
export const dirt = (c) => `url(#${c.def('schmutz', (id) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3028" stop-opacity="0"/><stop offset=".7" stop-color="#3a3028" stop-opacity=".04"/><stop offset="1" stop-color="#2a2420" stop-opacity=".2"/></linearGradient>`)})`;
/** senkrechte Blechfugen (Trapezblech), nur wenn sie im Bild auflösbar sind */
function ribs(c, F, w, h, ZZ, col, step = 1) {
  if (c.sx(step, ZZ) < 2.4) return '';
  let d = '';
  for (let a = step; a < w - 0.1; a += step) { const p0 = F.pt(a, 0.15), p1 = F.pt(a, h - 0.15); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; }
  return Ln(d, c.air(darken(col, 0.16), ZZ, 0.9), Math.max(0.4, c.sx(0.05, ZZ)), O(0.65));
}
/** Fensterband über die ganze Fläche (Industriebau), nachts teils erleuchtet */
function band(c, F, w, y0, y1, ZZ, r) {
  const T = c.T, gl = c.air(mix('#33465a', T.sky[2] ?? '#9ab', T.night ? 0.05 : 0.38), ZZ, 0.8);
  let s = P(F.q(0.6, y0, w - 0.6, y1), gl);
  if (c.sx(1.5, ZZ) > 3) { let d = ''; for (let a = 0.6 + 1.5; a < w - 0.7; a += 1.5) { const p0 = F.pt(a, y0), p1 = F.pt(a, y1); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; } s += Ln(d, c.air('#5a6068', ZZ, 0.8), Math.max(0.4, c.sx(0.08, ZZ))); }
  if (T.night || T.lamps) { let on = ''; for (let a = 0.6; a < w - 2; a += 1.5) if (r() < 0.22) on += F.q(a + 0.1, y0 + 0.1, a + 1.4, y1 - 0.1); if (on) s += P(on, '#f4d89a', O(0.55)); }
  return s;
}
/**
 * Naturzug-Kühlturm (Hyperboloid) um den Mittelpunkt X, Z: Fußradius R, Höhe H. Schale mit Licht von der Sonnenseite,
 * Stützenkranz unten, Witterungsstreifen, Schwaden oben (zieht mit dem Wind, Animationsmerkpunkt).
 */
function coolingTower(c, X, Z, R, H, r, steam = true) {
  c.foot('Kühlturm', X, 0, Z - R);
  c.shadowOn(castBox(c, X - R * 0.8, X + R * 0.8, Z - R * 0.8, Z + R * 0.8, H * 0.55, 0));
  const rad = (t) => R * (t < 0.78 ? 1 - 0.4 * Math.sin((t / 0.78) * Math.PI / 2) : 0.6 + 0.08 * ((t - 0.78) / 0.22));
  const L = [], Rr = [], k = 14;
  for (let i = 0; i <= k; i++) { const t = 0.06 + (0.94 * i) / k; L.push(c.p(X - rad(t), t * H, Z)); Rr.push(c.p(X + rad(t), t * H, Z)); }
  const a = c.p(X - R, 0, Z), b = c.p(X + R, 0, Z), top = c.p(X, H, Z), sd = c.side ?? 1;
  const base = '#cfccc4', hi = c.air(lighten(base, c.T.night ? 0 : 0.12), Z), mid = c.air(c.shade(base, [0, 0, -1]), Z), lo = c.air(darken(base, c.T.night ? 0.2 : 0.32), Z);
  const st = sd > 0 ? [[0, lo], [0.45, mid], [0.85, hi], [1, mid]] : [[0, mid], [0.15, hi], [0.55, mid], [1, lo]];
  // Stützenkranz: dunkle Öffnung mit schrägen Stützen
  const y6 = c.p(X, H * 0.06, Z)[1];
  let s = R_(a[0] + (L[0][0] - a[0]) * 0.2, y6, b[0] - a[0] - (L[0][0] - a[0]) * 0.4, a[1] - y6, c.air('#3a3834', Z));
  if (c.sx(R, Z) > 30) { let d = ''; const m = 16; for (let i = 0; i <= m; i++) { const x = a[0] + ((b[0] - a[0]) * i) / m, dx = ((b[0] - a[0]) / m) * 0.5; d += `M${n(x)} ${n(a[1])}L${n(x + dx)} ${n(y6)}M${n(x + dx)} ${n(a[1])}L${n(x)} ${n(y6)}`; } s += Ln(d, c.air('#9a968e', Z), Math.max(0.6, c.sx(0.5, Z))); }
  const body = `M${L.map((q) => `${n(q[0])} ${n(q[1])}`).join('L')}L${Rr.reverse().map((q) => `${n(q[0])} ${n(q[1])}`).join('L')}z`;
  s += P(body, c.lgu(st, a[0], 0, b[0], 0));
  // Witterung: Streifen von oben nach unten auslaufend, und dunklerer Rand oben
  s += P(body, c.lgu([[0, '#2a2620', 0.18], [0.25, '#2a2620', 0.04], [1, '#2a2620', 0]], 0, top[1], 0, a[1]));
  if (c.sx(R, Z) > 40) { let d = ''; for (let i = 0; i < 9; i++) { const t = r.range(0.15, 0.85), x0 = X - R * 0.62 + t * R * 1.24, q0 = c.p(x0, H * 0.99, Z), q1 = c.p(x0 + r.range(-0.6, 0.6), H * r.range(0.55, 0.8), Z); d += `M${n(q0[0])} ${n(q0[1])}L${n(q1[0])} ${n(q1[1])}`; } s += Ln(d, '#3a342c', Math.max(0.8, c.sx(0.5, Z)), O(0.05)); }
  const rx = Math.abs(Rr[0][0] - L[k][0]) / 2;
  s += E(top[0], top[1], rx, rx * 0.06, c.air('#6a665e', Z));
  if (steam && !c.T.wx?.startsWith?.('storm')) {
    const sr = r.fork('schwaden'), wx = c.wind * 1.2, col = c.air(c.T.night ? '#7a80a0' : '#f4f2ee', Z, 0.6);
    let d = '';
    for (let i = 0; i < 10; i++) { const t = i / 9, Xp = X + wx * H * 0.5 * t * (1 + t), Yp = H + R * 0.4 + H * 0.6 * t, q = c.p(Xp, Yp, Z); d += bumpy(q[0], q[1], c.sx(R * (0.55 + t * 0.7), Z), 8, sr, 0.16); }
    s += P(d, col, O(0.86)) + P(d, c.lgu([[0, '#ffffff', 0], [1, '#5a6070', 0.22]], 0, c.p(X, H * 1.6, Z)[1], 0, top[1]), O(0.86));
    hook(c, { t: 'smoke', x: top[0], y: top[1] - c.sx(R * 0.5, Z), r: c.sx(R * 0.5, Z), col: c.T.night ? '#7a80a0' : '#f4f2ee' });
  }
  return s;
}
const R_ = (x, y, w, h, f) => R(x, y, Math.max(0, w), Math.max(0, h), f);
/** Industriehalle aus Trapezblech mit Fensterband, Attika und Schmutz; o: { band: [y0, y1], name, sign } */
export function hall(c, x0, x1, z0, z1, h, col, r, o = {}) {
  shadowBox(c, x0, x1, z0, z1, h, 0, 0.45);
  return solid(c, x0, x1, 0, h, z0, z1, col, { snow: true, face: (nm, F, w, hh, nv, ZZ) => {
    if (nm === 'top') return '';
    let t = ribs(c, F, w, hh, ZZ, col, o.rib ?? 1.2) + P(F.q(0, 0, w, 0.8), c.air('#8a8680', ZZ, 0.9));
    if (o.band) t += band(c, F, w, o.band[0], o.band[1], ZZ, r.fork(nm));
    t += P(F.q(0, hh - 0.6, w, hh), c.air(darken(col, 0.22), ZZ, 0.9));
    return t + P(F.q(0, 0, w, hh), dirt(c));
  } });
}
/**
 * Stabgitterzaun (frontal, x0…x1 in Tiefe Z): Pfosten alle 2,5 m, Rahmen oben und unten; die Stäbe als Musterfüllung
 * (ein Rechteck statt hunderter Striche, hält die Bildgröße klein). o: { top: Übersteigschutz }
 */
export function mesh(c, x0, x1, Z, h, col, o = {}) {
  const cc = c.air(col, Z, 0.8), a = c.p(x0, 0.08, Z), b = c.p(x1, h, Z), gap = c.sx(0.2, Z);
  let posts = '';
  for (let x = x0; x <= x1 + 0.01; x += 2.5) { c.foot('Zaunpfosten', x, 0, Z); posts += rqd(c, x - 0.05, 0, x + 0.05, h + 0.05, Z); }
  let s = '';
  if (gap > 1.6) {
    const w = Math.round(gap * 2) / 2, id = c.def(`stab${n(w * 10)}${cc.slice(1)}`, (id) => `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${n(w)}" height="8"><rect width="${n(Math.max(0.5, w * 0.16))}" height="8" fill="${cc}"/></pattern>`);
    s += R(a[0], b[1], b[0] - a[0], a[1] - b[1], `url(#${id})`, O(0.8));
  } else s += R(a[0], b[1], b[0] - a[0], a[1] - b[1], cc, O(0.18));
  s += P(posts + rqd(c, x0, h - 0.12, x1, h - 0.04, Z) + rqd(c, x0, 0.12, x1, 0.2, Z), cc);
  if (o.top && gap > 1) { const t0 = c.p(x0, h + 0.15, Z), t1 = c.p(x1, h + 0.35, Z); s += R(t0[0], t1[1], t1[0] - t0[0], Math.max(0.6, t0[1] - t1[1]), cc, O(0.5)); }
  return s;
}
/** Pförtnerhaus mit Fenster und Vordach, Schild darüber */
export function gatehouse(c, X, Z, label, r) {
  c.foot('Pförtner', X, 0, Z);
  shadowBox(c, X - 2, X + 2, Z, Z + 3, 2.9, 0, 0.4);
  let s = solid(c, X - 2, X + 2, 0, 2.9, Z, Z + 3, '#dcd8cc', { snow: true, face: (nm, F, w) => (nm === 'front' ? P(F.q(0.4, 1.0, w - 0.4, 2.3), c.air(mix('#33465a', c.T.sky[2] ?? '#9ab', 0.3), Z, 0.8)) + ((c.T.night || c.T.lamps) ? P(F.q(0.5, 1.1, w - 0.5, 2.2), '#f2d79a', O(0.75)) : '') : '') });
  s += solid(c, X - 2.6, X + 2.6, 2.9, 3.15, Z - 0.8, Z + 3.2, '#9aa0a6', { snow: true });
  s += rq(c, X - 1.9, 3.2, X + 1.9, 3.85, Z - 0.6, c.air('#1f4f7a', Z, 0.8)) + textAt(c, X, 3.33, Z - 0.62, 0.36, label, '#ffffff', { weight: 800, ls: 1 });
  return s;
}
/** Parkreihe quer zur Blickrichtung (Autos in Seitenansicht), Lücken zufällig */
export function parkRow(c, items, x0, x1, Z, r, k = 0.25) {
  for (let x = x0; x < x1; x += 2.7) {
    if (r() < k) continue;
    items.push({ z: Z, f: ((Xp, rr) => () => car(c, Xp, Z, rr.sign(), rr.pick(['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40', '#9aa2ac', '#c9c3b4', '#40553f']), rr))(x, r.fork(`p${n(x)}`)) });
  }
}
/** Arbeiter-Gruppe: Schichtwechsel, einige mit Helm in der Hand, einige im Gespräch */
export function crew(c, items, X, Z, k, r, o = {}) {
  for (let i = 0; i < k; i++) {
    const Xi = X + (i - (k - 1) / 2) * r.range(0.7, 1.1) + r.range(-0.3, 0.3), Zi = Z + r.range(-0.8, 0.8), rr = r.fork(`a${i}`);
    items.push({ z: Zi, f: () => worker(c, Xi, Zi, rr, { back: o.back ?? rr.chance(0.3), ...(rr.chance(0.3) ? { hands: [[-10, 52], [12, 48]] } : {}) }) });
  }
}

/** Kraftwerk: Kühltürme, Kesselhaus, Maschinenhaus, Schornstein, Schaltanlage, Werkstor mit Schichtwechsel */
function powerItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, sd = r.fork('lage').sign(), T = c.T;
  // Kühltürme hinter dem Werk, leicht versetzt
  const tr = r.fork('tuerme'), nT = tr.chance(0.6) ? 2 : 1;
  for (let i = 0; i < nT; i++) { const Xt = X - sd * (40 + i * 66), Zt = Z0 + 120 + i * 40, R0 = tr.range(26, 30); items.push({ z: Zt - R0, f: ((rr) => () => coolingTower(c, Xt, Zt, R0, R0 * 3.1, rr, i === 0 || rr.chance(0.6)))(tr.fork(`k${i}`)) }); }
  // Kesselhaus (hoch, dunkler), davor Maschinenhaus mit Fensterband und Schriftzug
  const kx0 = X + sd * 4 - 11, kx1 = kx0 + 22, Zk = Z0 + 18;
  items.push({ z: Zk, f: () => { c.foot('Kesselhaus', (kx0 + kx1) / 2, 0, Zk); return hall(c, kx0, kx1, Zk, Zk + 20, 44, '#a7aab0', r.fork('kessel'), { band: [30, 33], rib: 1.5 }) + hall(c, kx0 + 4, kx1 - 4, Zk + 2, Zk + 16, 49, '#8e9298', r.fork('kessel2'), { rib: 1.5 }); } });
  const mx0 = X - 24, mx1 = X + 24, Zm = Z0;
  items.push({ z: Zm, f: () => {
    c.foot('Maschinenhaus', X, 0, Zm);
    let s = hall(c, mx0, mx1, Zm, Zm + 16, 21, '#c5c8c6', r.fork('mh'), { band: [12, 18] });
    s += rq(c, X - 13, 19.0, X + 13, 20.4, Zm - 0.02, c.air('#1f3a5a', Zm, 0.8)) + textAt(c, X, 19.25, Zm - 0.04, 0.95, 'KRAFTWERK WIBORIEN-OST', '#f2f2ee', { weight: 800, ls: 2 });
    s += door(c, X + sd * 14, 0, Zm - 0.03, 4.5, { h: 5, frame: '#5a6068', name: 'Rolltor' }) + door(c, X - sd * 6, 0, Zm - 0.03, 1.2, { h: 2.3, frame: '#5a6068', lit: true });
    return s;
  } });
  // Schornstein mit Ringen und Fahne
  const Xc = X + sd * 30, Zc = Z0 + 34;
  items.push({ z: Zc, f: () => chimney(c, Xc, Zc, 82, r.fork('schlot')) });
  // Schaltanlage seitlich vorn: Transformatoren hinter Zaun, Portal, abgehende Leitung zu Gittermasten
  const sx0 = X - sd * 36, Zs = Z0 - 4, sr = r.fork('schalt');
  for (let i = 0; i < 2; i++) { const Xt = sx0 + i * 9 * -sd; items.push({ z: Zs + 3, f: ((Xt, rr) => () => transformer(c, Xt, Zs + 3, rr))(Xt, sr.fork(`t${i}`)) }); }
  items.push({ z: Zs - 3, f: () => mesh(c, Math.min(sx0, sx0 - sd * 13) - 4, Math.max(sx0, sx0 - sd * 13) + 4, Zs - 3, 2.4, '#6a7078') });
  const pyl = [[sx0 - sd * 4, Zs + 22], [sx0 - sd * 46, Zs + 60], [sx0 - sd * 100, Zs + 120]];
  pyl.forEach(([Xp, Zp], i) => items.push({ z: Zp, f: () => {
    let s = lattice(c, Xp, Zp, i ? 42 : 24, i ? 4 : 3, i ? [[9, 32], [6, 38]] : [[7, 20]], '#6a6e76');
    if (i) { const [Xq, Zq] = pyl[i - 1], hq = i - 1 ? 32 : 20; let d = ''; for (const dx of [-1, 1]) d += sagLine(c, [Xq + dx * (i - 1 ? 9 : 7), hq, Zq], [Xp + dx * 9, 32, Zp], 3.5); s += Ln(d, c.air('#3a3c42', Zp, 0.8), Math.max(0.5, c.sx(0.06, Zp))); }
    return s;
  } }));
  // Werkstor: Zaun quer, Pförtner, Schranke, Werksstraße, Schichtwechsel, Fahrräder, Parkplatz davor
  const Zg = Z0 - 14, gx = X + sd * 4, gr = r.fork('tor');
  items.push({ z: Zg, f: () => mesh(c, -halfW(c, Zg, 1.3), gx - 5, Zg, 2.2, '#5a606a') + mesh(c, gx + 5, halfW(c, Zg, 1.3), Zg, 2.2, '#5a606a') });
  items.push({ z: Zg - 0.5, f: () => gatehouse(c, gx + 7.5, Zg - 0.5, 'WERKSTOR 1', gr) + barrier(c, gx + 4.6, 0, Zg - 0.6, 4, gr.chance(0.3)) });
  items.push({ z: Zg - 1, f: () => bikes(c, gx - 9, Zg - 1, gr.fork('rad')) });
  crew(c, items, gx - 1, Zg - 3, gr.int(4, 7), gr.fork('schicht'));
  crew(c, items, X - sd * 12, Z0 - 4, 3, gr.fork('werk'), { back: true });
  const ground = flat(c, [[gx - 4, zNear(c, 0, 0)], [gx + 4, zNear(c, 0, 0)], [gx + 4, Z0], [gx - 4, Z0]], 0.01, c.air(c.shade(T.snow ? '#e4e8ec' : '#7e7c78', [0, 1, 0]), Z0 * 0.5))
    + flat(c, [[-halfW(c, Z0, 1.3), Zg], [halfW(c, Z0, 1.3), Zg], [halfW(c, Z0, 1.3), Z0 + 40], [-halfW(c, Z0, 1.3), Z0 + 40]], 0.005, c.air(c.shade(T.snow ? '#e8ecf0' : '#9c9890', [0, 1, 0]), Z0));
  // Landstraße quer vor dem Werk: Fahrbahn mit Mittellinie, fahrende Autos, Haltestelle mit Wartenden
  const zq0 = Zg - 20, zq1 = Zg - 13, qw = halfW(c, zq1, 1.4), rr0 = r.fork('strasse');
  const road = flat(c, [[-qw, zq0], [qw, zq0], [qw, zq1], [-qw, zq1]], 0.012, c.air(c.shade(T.snow ? '#d8dce0' : '#6e6c6a', [0, 1, 0]), zq0));
  let dash = '';
  for (let x = -qw; x < qw; x += 6) dash += dq([c.p(x, 0.02, (zq0 + zq1) / 2 - 0.08), c.p(x + 3, 0.02, (zq0 + zq1) / 2 - 0.08), c.p(x + 3, 0.02, (zq0 + zq1) / 2 + 0.08), c.p(x, 0.02, (zq0 + zq1) / 2 + 0.08)]);
  for (let i = 0; i < 2; i++) { const dirC = i ? -1 : 1, Zc2 = i ? zq1 - 2.2 : zq0 + 1.2, Xc2 = rr0.range(-20, 20), cc = rr0.pick(['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40', '#9aa2ac']); items.push({ z: Zc2, f: ((rr) => () => driving(c, Xc2, 0, Zc2, 2.3, dirC, 14, i, () => car(c, Xc2, Zc2, dirC, cc, rr)))(rr0.fork(`c${i}`)) }); }
  const Xh = gx - sd * 8, Zh = zq0 - 1.5;
  items.push({ z: Zh, f: () => { c.foot('Haltestelle', Xh, 0, Zh); return rq(c, Xh - 0.05, 0, Xh + 0.05, 2.6, Zh, c.air('#7a8088', Zh)) + C(...c.p(Xh, 2.6, Zh - 0.01), c.sx(0.32, Zh), c.air('#f2c230', Zh, 0.8)) + textAt(c, Xh, 2.48, Zh - 0.02, 0.32, 'H', c.air('#1f6a3a', Zh, 0.8), { weight: 800 }); } });
  crew(c, items, Xh - sd * 1.6, Zh - 0.4, 2, rr0.fork('warten'), { back: false });
  parkRow(c, items, gx - 34, gx - 8, Zg - 9, gr.fork('pk1'));
  parkRow(c, items, gx + 12, gx + 30, Zg - 9, gr.fork('pk2'));
  for (const s2 of [-1, 1]) items.push({ z: Zg - 6, f: () => lamp(c, gx + s2 * 7, Zg - 6, -s2) });
  const br = r.fork('baeume');
  for (let i = 0; i < 4; i++) { const Zt = Zg - br.range(3, 12), Xt = (br.chance(0.5) ? -1 : 1) * br.range(34, 50); items.push({ z: Zt, f: ((rr) => () => realTree(c, Xt, Zt, rr, rr.range(8, 12)))(br.fork(`b${i}`)) }); }
  passers(c, items, zNear(c, 0, 4) * 1.1, Zg - 10, r.fork('passanten'), 3);
  return { items, ground: ground + road + (dash ? P(dash, c.air('#e8e4d8', zq0, 0.8)) : ''), people: 0, keep: () => false };
}

/** Rückkühler auf dem Dach: Kasten mit Lamellen, oben Ventilatorringe (nur von oben sichtbar) */
function chiller(c, x0, x1, Y, z0, z1) {
  return solid(c, x0, x1, Y, Y + 2.2, z0, z1, '#d2d6da', { face: (nm, F, w, h, nv, ZZ) => {
    if (nm === 'top') { let t = ''; for (let a = 1.2; a < w; a += 2.4) { const q = F.pt(a, (z1 - z0) / 2), rr = c.sx(0.9, ZZ); if (rr > 1.5) t += E(q[0], q[1], rr, rr * 0.3, c.air('#3a3e44', ZZ)); } return t; }
    if (c.sx(0.25, ZZ) < 1) return '';
    let d = '';
    for (let y = 0.5; y < h - 0.2; y += 0.25) { const p0 = F.pt(0.1, y), p1 = F.pt(w - 0.1, y); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; }
    return Ln(d, c.air('#8a9096', ZZ), Math.max(0.4, c.sx(0.04, ZZ)), O(0.8));
  } });
}
/** Notstromaggregat im Container mit Abgasrohr */
function genset(c, X, Z, r) {
  c.foot('Aggregat', X, 0, Z);
  shadowBox(c, X - 3, X + 3, Z, Z + 2.5, 2.6, 0, 0.4);
  let s = solid(c, X - 3, X + 3, 0, 2.6, Z, Z + 2.5, '#3f5a4a', { face: (nm, F, w, h, nv, ZZ) => (nm === 'front' ? ribs(c, F, w, h, ZZ, '#3f5a4a', 0.5) + P(F.q(0.4, 0.8, 1.6, 2.1), c.air('#2a3a32', ZZ)) + P(F.q(4.6, 1.6, 5.6, 2.3), c.air('#f2c230', ZZ, 0.8)) : '') });
  s += solid(c, X + 1.6, X + 1.9, 2.6, 4.4, Z + 1, Z + 1.3, '#7a7e84', { snow: false });
  return s;
}
/** Rechenzentrum: flacher Hallenkörper ohne Fenster, Bürokopf aus Glas, Rückkühler auf dem Dach, Aggregate, Zaun */
function datacenterItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, sd = r.fork('lage').sign(), T = c.T, hr = r.fork('halle');
  const x0 = X - 30, x1 = X + 30, D = 36, H = 13, col = '#c9cdd1';
  // Halle mit Kassettenfassade, Schriftzug und Bürokopf
  items.push({ z: Z0, f: () => {
    c.foot('Rechenzentrum', X, 0, Z0);
    let s = hall(c, x0, x1, Z0, Z0 + D, H, col, hr, { rib: 3 });
    for (let x = x0 + 4; x < x1 - 3; x += 4.8) s += chiller(c, x, x + 3.8, H, Z0 + 3, Z0 + 7) + chiller(c, x, x + 3.8, H, Z0 + 10, Z0 + 14);
    s += solid(c, x0, x1, H, H + 1.2, Z0, Z0 + 0.4, darken(col, 0.06), { snow: false });
    const ox0 = sd > 0 ? x0 - 1 : x1 - 17, ox1 = ox0 + 18;
    shadowBox(c, ox0, ox1, Z0 - 6, Z0, 11, 0, 0.4);
    s += solid(c, ox0, ox1, 0, 11, Z0 - 6, Z0, '#5a6a78', { face: (nm, F, w, h, nv, ZZ) => {
      if (nm === 'top') return '';
      let t = '', on = '';
      const gl = c.air(mix('#2a4058', T.sky[1] ?? '#9bc', T.night ? 0.05 : 0.45), ZZ, 0.8);
      for (let f = 0; f < 3; f++) { t += F.q(0.3, f * 3.6 + 0.9, w - 0.3, f * 3.6 + 3.3); if ((T.night || T.lamps) && hr() < 0.6) on += F.q(hr.range(0.3, w * 0.5), f * 3.6 + 1, w * hr.range(0.6, 0.97), f * 3.6 + 3.2); }
      let mu = '';
      if (c.sx(1.5, ZZ) > 3) for (let a = 1.5; a < w - 0.3; a += 1.5) { const p0 = F.pt(a, 0.9), p1 = F.pt(a, 10.6); mu += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; }
      return P(t, gl) + (on ? P(on, '#f6e2b0', O(0.8)) : '') + (mu ? Ln(mu, c.air('#a8b0b8', ZZ), Math.max(0.4, c.sx(0.06, ZZ))) : '');
    } });
    s += door(c, (ox0 + ox1) / 2, 0, Z0 - 6.03, 2.4, { h: 2.6, frame: '#3a4048', lit: true });
    const tx = sd > 0 ? x1 - 14 : x0 + 14;
    s += textAt(c, tx, H - 3.2, Z0 - 0.03, 1.5, 'DATENZENTRUM NORD', c.air('#2a4a6a', Z0, 0.8), { weight: 800, ls: 2 });
    s += P(dq([c.p(tx - 12, H - 3.6, Z0 - 0.03), c.p(tx + 12, H - 3.6, Z0 - 0.03), c.p(tx + 12, H - 3.5, Z0 - 0.03), c.p(tx - 12, H - 3.5, Z0 - 0.03)]), c.air('#3fa0c8', Z0, 0.8));
    return s;
  } });
  // Aggregate und Tank seitlich, Trafostation
  const gx = sd > 0 ? x1 + 8 : x0 - 8, gr = r.fork('aggregate');
  for (let i = 0; i < 3; i++) { const Zg = Z0 + 2 + i * 6; items.push({ z: Zg, f: ((rr) => () => genset(c, gx, Zg, rr))(gr.fork(`g${i}`)) }); }
  items.push({ z: Z0 + 24, f: () => transformer(c, gx, Z0 + 24, gr.fork('trafo')) });
  // Sicherheitszaun mit Übersteigschutz, Tor mit Schranke, Kameramasten
  const Zf = Z0 - 12, tx = X - sd * 10, fr = r.fork('zaun');
  items.push({ z: Zf, f: () => {
    let s = mesh(c, -halfW(c, Zf, 1.3), tx - 4, Zf, 2.6, '#4a5058', { top: true }) + mesh(c, tx + 4, halfW(c, Zf, 1.3), Zf, 2.6, '#4a5058', { top: true });
    return s;
  } });
  items.push({ z: Zf - 0.6, f: () => gatehouse(c, tx + 6.5, Zf - 0.6, 'EMPFANG', fr) + barrier(c, tx + 3.6, 0, Zf - 0.7, 3.4, false) });
  for (const xx of [tx - 5, tx + 10]) items.push({ z: Zf + 0.4, f: () => { c.foot('Mast', xx, 0, Zf + 0.4); const a = c.p(xx, 0, Zf + 0.4), b = c.p(xx, 5, Zf + 0.4), w = Math.max(0.6, c.sx(0.12, Zf)); return R(a[0] - w / 2, b[1], w, a[1] - b[1], c.air('#7a8088', Zf)) + rq(c, xx, 4.7, xx + 0.5, 5, Zf + 0.3, c.air('#e8e8e4', Zf)); } });
  // Zufahrt, Lieferwagen Kühltechnik, Techniker, Parkplatz, Bäume
  const za = zNear(c, 0, 0);
  const ground = flat(c, [[tx - 3.5, za], [tx + 3.5, za], [tx + 3.5, Z0 - 6], [tx - 3.5, Z0 - 6]], 0.01, c.air(c.shade(T.snow ? '#e4e8ec' : '#7e7c78', [0, 1, 0]), Z0 * 0.5))
    + flat(c, [[x0 - 14, Zf], [x1 + 14, Zf], [x1 + 14, Z0 + D], [x0 - 14, Z0 + D]], 0.005, c.air(c.shade(T.snow ? '#e8ecf0' : '#a29e96', [0, 1, 0]), Z0));
  const vr = r.fork('service'), Zv = Zf + 4;
  items.push({ z: Zv, f: () => van(c, tx + sd * 1, Zv, -sd, '#f2f2ee', vr, 'KÄLTETECHNIK') });
  crew(c, items, tx + sd * 5, Zv - 1, 2, vr.fork('techniker'));
  parkRow(c, items, tx + 8, tx + 30, Zf - 7, vr.fork('pk'));
  const br = r.fork('baeume');
  for (let i = 0; i < 5; i++) { const Zt = Zf - br.range(2, 10), Xt = (i % 2 ? -1 : 1) * br.range(20, 40); items.push({ z: Zt, f: ((rr) => () => realTree(c, Xt, Zt, rr, rr.range(7, 11)))(br.fork(`b${i}`)) }); }
  passers(c, items, zNear(c, 0, 4) * 1.1, Zf - 8, r.fork('passanten'), 2);
  return { items, ground, people: 0, keep: () => false };
}

/**
 * Pipeline über Land: zwei Rohre auf Betonsätteln laufen schräg vom Vordergrund in die Ferne, Schieberstation mit
 * Zaun und Hütte, gelbe Markierungspfähle, Leitungsdienst mit Wagen. Rohre in Abschnitten (richtige Verdeckung).
 */
function pipelineItems(c, p, pl, r) {
  const items = [], sd = r.fork('lage').sign(), T = c.T;
  const za = Math.max(zNear(c, 0, 0) * 1.1, 3), XA = -sd * halfW(c, za, 1.25);
  // Verlauf am Bild ausgerichtet (nicht an der Motivtiefe): vom Bildrand vorn bis knapp hinter die Bildmitte in Zm
  const Z0 = Math.max(pl.Z, za * 4), X = sd * halfW(c, Z0, 0.12);
  const at = (Z) => XA + (X - XA) * ((Z - za) / (Z0 - za));
  // zwei Rohre (Aluminiummantel) nebeneinander auf Stahlrahmen; Mittelpunkt yc über dem Boden
  const tubes = [[0, 0.5, 1.7, '#d4d8dc'], [sd * 1.5, 0.32, 1.52, '#c2c6ca']], zEnd = Z0 + 340;
  const grad = (col) => `url(#${c.def(`rohr${col.slice(1)}`, (id) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${darken(col, 0.1)}"/><stop offset=".22" stop-color="${lighten(col, 0.25)}"/><stop offset=".55" stop-color="${col}"/><stop offset="1" stop-color="${darken(col, 0.42)}"/></linearGradient>`)})`;
  const cuts = [];
  for (let Z = za, st = 8; Z < zEnd; Z += st, st *= 1.16) cuts.push(Z);
  for (let i = 0; i < cuts.length - 1; i++) {
    const Za = cuts[i], Zb = cuts[i + 1];
    items.push({ z: Za, f: () => {
      // Stahlrahmen unter dem nahen Ende: zwei Stützen, Querriegel
      const xr0 = at(Za) - sd * 0.8 - 0.4, xr1 = at(Za) + sd * 2.3 + 0.4, lo = Math.min(xr0, xr1), hi = Math.max(xr0, xr1);
      c.foot('Rohrstütze', lo, 0, Za); c.foot('Rohrstütze', hi, 0, Za);
      let s = rq(c, lo, 0, lo + 0.16, 1.2, Za, c.air('#5a5e66', Za)) + rq(c, hi - 0.16, 0, hi, 1.2, Za, c.air('#5a5e66', Za)) + rq(c, lo - 0.1, 1.1, hi + 0.1, 1.24, Za, c.air('#6a6e76', Za));
      c.shadowOn(castBox(c, lo, hi, Za - 0.1, Za + 0.1, 1.2, 0));
      for (const [off, rad, yc, col] of tubes) {
        const xa = at(Za) + off, xb = at(Zb) + off;
        const ta = c.p(xa, yc + rad, Za), tb = c.p(xb, yc + rad, Zb), ba = c.p(xa, yc - rad, Za), bb = c.p(xb, yc - rad, Zb);
        const q = dq([ta, tb, bb, ba]), hz = 1 - Math.exp(-Za / c.hazeZ);
        s += P(q, grad(c.shade(col, [0, 0.5, -0.85]))) + (hz > 0.05 ? P(q, c.haze, O(Math.min(0.9, hz))) : '');
        if (c.sx(0.1, Za) > 1) { const m0 = c.p(xa, yc + rad, Za), m1 = c.p(xa, yc - rad, Za); s += Ln(`M${n(m0[0])} ${n(m0[1])}L${n(m1[0])} ${n(m1[1])}`, '#7a7e84', Math.max(0.5, c.sx(0.04, Za)), O(0.7)); }
        const [dx, dz] = c.shadowV;
        c.shadowOn(P(dq([c.p(xa - rad + dx * yc, 0, Za + dz * yc), c.p(xb - rad + dx * yc, 0, Zb + dz * yc), c.p(xb + rad + dx * yc, 0, Zb + dz * yc), c.p(xa + rad + dx * yc, 0, Za + dz * yc)]), c.shCol));
      }
      return s;
    } });
  }
  // Markierungspfähle (gelb mit Kappe) an der Trasse
  const mr = r.fork('pfaehle');
  for (let Z = za + 4, i = 0; Z < Z0 + 200; Z += 24 + i * 6, i++) {
    const Xm = at(Z) - sd * 2.4;
    items.push({ z: Z, f: () => { c.foot('Pfahl', Xm, 0, Z); return rq(c, Xm - 0.06, 0, Xm + 0.06, 1.7, Z, c.air('#f2c230', Z, 0.8)) + rq(c, Xm - 0.09, 1.55, Xm + 0.09, 1.8, Z - 0.01, c.air('#d8402a', Z, 0.8)) + (c.sx(0.4, Z) > 6 ? rq(c, Xm - 0.22, 1.05, Xm + 0.22, 1.42, Z - 0.02, c.air('#f6f4ec', Z, 0.8)) + textAt(c, Xm, 1.16, Z - 0.03, 0.09, 'GASLEITUNG', '#2a2c30', { weight: 800 }) : ''); } });
  }
  // Schieberstation auf Schotter hinter Zaun: Rohr steigt aus dem Boden, gelbe Armaturen, Hütte
  const Zs = Z0 + 6, Xs = at(Zs) + sd * 7, srr = r.fork('station');
  items.push({ z: Zs + 4, f: () => {
    c.foot('Station', Xs, 0, Zs + 4);
    let s = solid(c, Xs - 2.5, Xs + 2.5, 0, 2.8, Zs + 4, Zs + 7, '#d6d0c2', { snow: true, face: (nm, F, w) => (nm === 'front' ? door(c, Xs + 1.2, 0, Zs + 3.98, 1, { h: 2.1, frame: '#5a6068' }) : '') });
    s += textAt(c, Xs - 0.9, 2.1, Zs + 3.97, 0.24, 'SCHIEBER 14', c.air('#2a2c30', Zs, 0.8), { weight: 800 });
    for (const dx of [-3.4, 3.4]) { const q = dx * sd; s += solid(c, Xs + q - 0.5, Xs + q + 0.5, 0, 1.1, Zs - 0.5, Zs + 0.5, '#f2c230', { snow: false }); s += solid(c, Xs + q - 0.15, Xs + q + 0.15, 1.1, 2.2, Zs - 0.15, Zs + 0.15, '#3a3e44', { snow: false }); const hw = c.p(Xs + q, 2.3, Zs), rr = c.sx(0.45, Zs); s += E(hw[0], hw[1], rr, rr * 0.3, 'none', ` stroke="${c.air('#d8402a', Zs, 0.8)}" stroke-width="${n(Math.max(0.8, c.sx(0.06, Zs)))}"`); }
    const a = c.p(Xs - 3.4 * sd, 0.55, Zs), b = c.p(Xs + 3.4 * sd, 0.55, Zs), th = c.sx(0.45, Zs);
    s += R(Math.min(a[0], b[0]), a[1] - th, Math.abs(b[0] - a[0]), th * 2, c.air('#f2c230', Zs, 0.8));
    return s;
  } });
  items.push({ z: Zs - 3, f: () => mesh(c, Xs - 6, Xs + 6, Zs - 3, 2.0, '#6a7078') });
  const ground = flat(c, [[Xs - 6, Zs - 3], [Xs + 6, Zs - 3], [Xs + 6, Zs + 9], [Xs - 6, Zs + 9]], 0.01, c.air(c.shade(T.snow ? '#e8ecf0' : '#a8a296', [0, 1, 0]), Zs))
    + flat(c, [[at(za) + sd * 6, za], [at(za) + sd * 9.5, za], [Xs + 1.5, Zs - 3], [Xs - 1.5, Zs - 3]], 0.008, c.air(c.shade(T.snow ? '#e4e8ec' : '#b4aa94', [0, 1, 0]), Zs * 0.5));
  // Leitungsdienst: Wagen am Weg, Team mit Messgerät an der Leitung
  const vr = r.fork('dienst'), Zv = Zs - 7, Xv = Xs - sd * 4;
  items.push({ z: Zv, f: () => van(c, Xv, Zv, -sd, '#f2f2ee', vr, 'LEITUNGSDIENST') });
  crew(c, items, at(Zv - 2) + sd * 4, Zv - 2, 3, vr.fork('team'));
  const br = r.fork('baeume');
  for (let i = 0; i < 6; i++) { const Zt = br.range(Z0 - 4, Z0 + 120), Xt = at(Zt) + (i % 2 ? -1 : 1) * br.range(14, 40); items.push({ z: Zt, f: ((rr) => () => realTree(c, Xt, Zt, rr, rr.range(7, 12)))(br.fork(`b${i}`)) }); }
  return { items, ground, people: 0, keep: () => false };
}

// ================================================================================================ Bahn
const ZIELE = ['Nordstedt', 'Kantenhafen', 'Ferrberg', 'Altmühlen', 'Lindwerder', 'Hafnitz', 'Seebrück'];
/** Gleis längs x mit Mitte in Tiefe Zc: Schotterbett, Schwellen (Musterfüllung), zwei Schienen; als Bodenzeichnung */
function trackGround(c, Zc, Y = 0) {
  const T = c.T, w = halfW(c, Zc + 2, 1.5) + 12;
  let s = flat(c, [[-w, Zc - 1.9], [w, Zc - 1.9], [w, Zc + 1.9], [-w, Zc + 1.9]], Y + 0.02, c.air(c.shade(T.snow ? '#e8ecf0' : '#8c867a', [0, 1, 0]), Zc));
  const a = c.p(-w, Y + 0.06, Zc - 1.3), b = c.p(w, Y + 0.06, Zc + 1.3), gap = c.sx(0.6, Zc);
  if (gap > 1.4 && !T.snow) {
    const g = Math.round(gap * 2) / 2, col = c.air(c.shade('#5e5246', [0, 1, 0]), Zc);
    const id = c.def(`schw${n(g * 10)}${col.slice(1)}`, (id) => `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${n(g)}" height="8"><rect width="${n(g * 0.42)}" height="8" fill="${col}"/></pattern>`);
    s += R(a[0], b[1], b[0] - a[0], a[1] - b[1], `url(#${id})`);
  }
  const rc = c.air(c.shade('#a8aeb4', [0, 1, 0]), Zc);
  for (const dz of [-0.72, 0.72]) s += rq(c, -w, Y + 0.06, w, Y + 0.2, Zc + dz, rc);
  return s;
}
/** Fahrleitung über den Gleisen bei Zs (Liste der Gleismitten): Masten vorn alle 60 m mit Ausleger, Fahrdraht, Tragseil */
function catenary(c, items, zs, x0, r) {
  const zM = zs[0] - 3, w = halfW(c, zM, 1.4) + 30, col = '#6a6e76';
  for (let x = x0 - Math.ceil((x0 + w) / 60) * 60; x < w; x += 60) {
    items.push({ z: zM, f: ((x) => () => {
      c.foot('Fahrleitungsmast', x, 0, zM);
      let s = rq(c, x - 0.14, 0, x + 0.14, 7.6, zM, c.air(col, zM));
      c.shadowOn(castPole(c, x, zM, 7.6, 0.3, 0));
      let d = '';
      for (const zc of zs) d += seg(c, [x, 6.9, zM], [x, 6.9, zc]) + seg(c, [x, 5.9, zM], [x, 5.6, zc]);
      return s + Ln(d, c.air(col, zM), Math.max(0.6, c.sx(0.08, zM)));
    })(x) });
  }
  items.push({ z: zs[0] - 1.65, f: () => {
    let d = '';
    for (const zc of zs) { d += seg(c, [-w, 5.6, zc], [w, 5.6, zc]); d += seg(c, [-w, 6.9, zc], [w, 6.9, zc]); }
    return Ln(d, c.air('#2a2c30', zs[0], 0.7), Math.max(0.5, c.sx(0.025, zs[0])), O(0.85));
  } });
}
/** Drehgestell mit zwei Radsätzen unter einem Wagen bei x, Tiefe Z */
const bogie = (c, x, Y, Z) => rq(c, x - 1.4, Y + 0.45, x + 1.4, Y + 0.95, Z + 0.1, c.air('#2a2c30', Z, 0.8)) + wheelSide(c, x - 0.9, Y + 0.06, Z, 0.46, { rim: '#6a6e74' }) + wheelSide(c, x + 0.9, Y + 0.06, Z, 0.46, { rim: '#6a6e74' });
/** Elektrolok (19 m): Führerstände an beiden Enden, Lüftergitter, Zierstreifen, Stromabnehmer am Fahrdraht */
function loco(c, x0, x1, Y, Z, col, r, dir) {
  const T = c.T, gl = c.air(mix('#1e2a38', T.sky[2] ?? '#9ab', 0.3), Z, 0.7);
  let s = solid(c, x0, x1, Y + 1.0, Y + 4.25, Z, Z + 3, col, { snow: true, face: (nm, F, w, h, nv, ZZ) => {
    if (nm === 'top') return '';
    if (nm !== 'front') return P(F.q(0.4, 2.0, w - 0.4, 2.9), gl);
    let t = P(F.q(0, 0.5, w, 0.85), c.air('#f2f0ea', ZZ, 0.7)) + P(F.q(0, 0, w, 0.25), c.air('#2a2c30', ZZ, 0.7));
    t += P(F.q(0.5, 1.9, 1.6, 2.8) + F.q(w - 1.6, 1.9, w - 0.5, 2.8), gl);
    let g = '';
    if (c.sx(0.25, ZZ) > 1.2) for (let a = 4; a < w - 4; a += 0.25) { const p0 = F.pt(a, 1.9), p1 = F.pt(a, 2.7); g += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; }
    if (g) t += Ln(g, c.air(darken(col, 0.3), ZZ, 0.7), Math.max(0.4, c.sx(0.05, ZZ)));
    t += P(F.q(2.0, 0.3, 2.9, 2.9) + F.q(w - 2.9, 0.3, w - 2.0, 2.9), c.air(darken(col, 0.18), ZZ, 0.7), O(0.7));
    return t;
  } });
  s += textAt(c, (x0 + x1) / 2, Y + 1.15, Z - 0.02, 0.32, `${r.int(180, 193)} ${r.int(100, 999)}`, c.air('#f2f0ea', Z, 0.7), { weight: 700 });
  for (const bx of [x0 + 4, x1 - 4]) s += bogie(c, bx, Y, Z);
  // Stromabnehmer: Scherenbügel vom Dach zum Fahrdraht (5,6 m über SO)
  const px = dir > 0 ? x0 + 5 : x1 - 5, b = c.p(px, Y + 4.3, Z + 1.5), m = c.p(px + dir * 0.9, Y + 5.0, Z + 1.5), t2 = c.p(px, Y + 5.6, Z + 1.5);
  s += Ln(`M${n(b[0])} ${n(b[1])}L${n(m[0])} ${n(m[1])}L${n(t2[0])} ${n(t2[1])}M${n(t2[0] - c.sx(0.8, Z))} ${n(t2[1])}h${n(c.sx(1.6, Z))}`, c.air('#3a3c42', Z, 0.7), Math.max(0.6, c.sx(0.07, Z)));
  return s;
}
/** Reisezugwagen (26,4 m): Fensterband, Türen an den Enden, Zierstreifen; o.deck: Doppelstock */
function coach(c, x0, x1, Y, Z, col, stripe, r, o = {}) {
  const T = c.T, top = o.deck ? 4.6 : 4.05, gl = c.air(mix('#1e2a38', T.sky[2] ?? '#9ab', 0.3), Z, 0.7);
  let s = solid(c, x0, x1, Y + 1.0, Y + top, Z, Z + 2.85, col, { snow: true, face: (nm, F, w, h, nv, ZZ) => {
    if (nm !== 'front') return '';
    let t = P(F.q(0, 0, w, 0.3), c.air('#2a2c30', ZZ, 0.7)) + P(F.q(0, 0.45, w, 0.75), c.air(stripe, ZZ, 0.7));
    let win = '', on = '';
    const rows = o.deck ? [[0.95, 1.65], [2.35, 3.05]] : [[1.3, 2.3]];
    for (const [ya, yb] of rows) for (let a = 3.6; a < w - 3.6; a += 2.1) { win += F.q(a, ya, a + 1.75, yb); if ((T.night || T.lamps) && r() < 0.8) on += F.q(a + 0.05, ya + 0.05, a + 1.7, yb - 0.05); }
    t += P(win, gl) + (on ? P(on, '#f6e2b0', O(0.75)) : '');
    for (const a of [1.2, w - 2.6]) t += P(F.q(a, 0.3, a + 1.4, 2.4), c.air(o.open && a < 2 ? '#1e2228' : darken(col, 0.25), ZZ, 0.7));
    return t;
  } });
  for (const bx of [x0 + 3.5, x1 - 3.5]) s += bogie(c, bx, Y, Z);
  return s;
}
/** Güterwagen (Länge L ab x0): Containertragwagen, Kesselwagen oder Schüttgutwagen */
function freightCar(c, x0, L, Y, Z, kind, r) {
  const x1 = x0 + L;
  let s = rq(c, x0 + 0.3, Y + 0.95, x1 - 0.3, Y + 1.3, Z, c.air('#3a3c40', Z, 0.8));
  if (kind === 'box') { const k = L > 18 ? 2 : 1; for (let i = 0; i < k; i++) { const a = x0 + 0.6 + i * (L - 1.2) / k; s += boxStack(c, a + 0.1, a + (L - 1.2) / k - 0.1, Y + 1.3, Z + 0.1, Z + 2.55, 1, r); } }
  else if (kind === 'tank') {
    const col = r.pick(['#d8d8d2', '#2a2c30', '#c8b040', '#7a8a96']), a = c.p(x0 + 0.8, Y + 4.0, Z + 0.2), b = c.p(x1 - 0.8, Y + 1.4, Z + 0.2), h = b[1] - a[1];
    s += `<rect x="${n(a[0])}" y="${n(a[1])}" width="${n(b[0] - a[0])}" height="${n(h)}" rx="${n(h / 2)}" fill="${c.lgu([[0, c.air(lighten(col, 0.15), Z, 0.8)], [0.4, c.air(col, Z, 0.8)], [1, c.air(darken(col, 0.4), Z, 0.8)]], 0, a[1], 0, b[1])}"/>`;
    s += rq(c, (x0 + x1) / 2 - 0.4, Y + 4.0, (x0 + x1) / 2 + 0.4, Y + 4.3, Z + 0.4, c.air('#5a5e64', Z, 0.8)) + rq(c, x0 + 1.5, Y + 2.4, x0 + 3.6, Y + 2.9, Z + 0.15, c.air('#e8762a', Z, 0.8));
  } else {
    const col = r.pick(['#8a5a3a', '#6a6e5a', '#9a8a6a', '#5a4a3e']);
    s += P(dq([c.p(x0 + 0.5, Y + 4.1, Z), c.p(x1 - 0.5, Y + 4.1, Z), c.p(x1 - 1.4, Y + 1.3, Z), c.p(x0 + 1.4, Y + 1.3, Z)]), c.air(col, Z, 0.8));
    if (c.sx(1.4, Z) > 3) { let d = ''; for (let a = x0 + 2; a < x1 - 1.5; a += 1.4) d += seg(c, [a, Y + 1.5, Z - 0.01], [a, Y + 4.0, Z - 0.01]); s += Ln(d, c.air(darken(col, 0.3), Z, 0.8), Math.max(0.4, c.sx(0.06, Z))); }
  }
  for (const bx of [x0 + 2.2, x1 - 2.2]) s += bogie(c, bx, Y, Z);
  return s;
}
/** Zug auf einem Gleis (Tiefe Zc, Höhe Y), Spitze bei xh, fährt in Richtung dir; kind: 'gueter' | 'regio' | 'fern' */
function train(c, xh, Y, Zc, dir, kind, r, o = {}) {
  const Z = Zc - 1.5, lc = r.pick(['#c0392b', '#2f5d8a', '#3a7a5a', '#d8a020', '#5a5e66']);
  let s = '', x = xh;
  const put = (L, fn) => { const a = dir > 0 ? x - L : x, b = a + L; s += fn(a, b); x = dir > 0 ? a - 0.8 : b + 0.8; };
  c.foot('Zug', xh - dir * 6, Y, Zc);
  if (kind === 'gueter') {
    put(19, (a, b) => loco(c, a, b, Y, Z, lc, r.fork('lok'), dir));
    const fr = r.fork('wagen'), kk = fr.pick([['box', 'box', 'box', 'tank'], ['tank', 'tank', 'hopper'], ['box', 'hopper', 'box']]);
    for (let i = 0; i < (o.n ?? 12); i++) { const kd = kk[i % kk.length], L = kd === 'box' ? fr.pick([13.9, 19.7]) : kd === 'tank' ? 15.5 : 14.2; put(L, (a) => freightCar(c, a, L, Y, Z, kd, fr.fork(`w${i}`))); }
  } else {
    const col = kind === 'fern' ? '#f2f2ee' : r.pick(['#e8e4dc', '#c0392b', '#2f6e5a']), st = kind === 'fern' ? '#c0392b' : r.pick(['#2f5d8a', '#f2f2ee', '#d8a020']);
    put(19, (a, b) => loco(c, a, b, Y, Z, kind === 'fern' ? '#f2f2ee' : lc, r.fork('lok'), dir));
    for (let i = 0; i < (o.n ?? 5); i++) put(26.4, (a, b) => coach(c, a, b, Y, Z, col, st, r.fork(`c${i}`), { deck: kind === 'regio', open: o.open }));
  }
  const len = Math.abs(x - xh);
  c.shadowOn(castBox(c, Math.min(xh, x), Math.max(xh, x), Zc - 1.5, Zc + 1.5, 4.2, Y));
  return { s, len };
}
/** Bahnsignal (Lichtsignal) mit Mastschild: rot oder grün */
function railSignal(c, X, Z, go) {
  c.foot('Signal', X, 0, Z);
  let s = rq(c, X - 0.08, 0, X + 0.08, 4.8, Z, c.air('#5a5e66', Z)) + rq(c, X - 0.35, 3.6, X + 0.35, 5.0, Z - 0.05, c.air('#1e2024', Z));
  const q = c.p(X, go ? 4.0 : 4.6, Z - 0.06), rr = Math.max(0.8, c.sx(0.12, Z));
  s += C(q[0], q[1], rr, go ? '#4adf8a' : '#ff4a3a') + glow(c, q[0], q[1], rr * 4, go ? '#4adf8a' : '#ff4a3a', go ? '#4adf8a' : '#ff4a3a', 0.35);
  return s + rq(c, X - 0.22, 2.6, X + 0.22, 3.0, Z - 0.05, c.air('#f2f0ea', Z));
}
/** Hobbyfotograf mit Stativkamera am Bahndamm */
function spotter(c, items, X, Z, r) {
  items.push({ z: Z, f: () => {
    const Y = c.ground(X + 0.8, Z - 0.2);
    c.foot('Stativ', X + 0.8, Y, Z - 0.2);
    const top = c.p(X + 0.8, Y + 1.45, Z - 0.2), lw = Math.max(0.6, c.sx(0.03, Z));
    let d = '';
    for (const dx of [-0.35, 0, 0.35]) { const q = c.p(X + 0.8 + dx, Y, Z - 0.2 + (dx ? 0 : 0.3)); d += `M${n(top[0])} ${n(top[1])}L${n(q[0])} ${n(q[1])}`; }
    return Ln(d, '#2a2c30', lw) + rq(c, X + 0.6, Y + 1.45, X + 1.05, Y + 1.75, Z - 0.25, '#1e2024');
  } });
  items.push({ z: Z + 0.2, f: () => standing(c, X, Z + 0.2, r, { back: true, hands: [[-6, 78], [10, 80]] }) });
}

/** Güterzug auf zweigleisiger Strecke: Fahrleitung, Signal, Bahndamm mit Zaun, Landstraße vorn, Fotograf */
function freightItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, sd = r.fork('lage').sign();
  const zs = [Z0, Z0 + 4.5];
  let ground = trackGround(c, zs[0]) + trackGround(c, zs[1]);
  catenary(c, items, zs, X, r.fork('fahrleitung'));
  const tr = r.fork('zug'), dir = tr.sign(), xh = X + dir * tr.range(10, 40);
  items.push({ z: zs[0] - 1.5, f: () => { const t = train(c, xh, 0, zs[0], dir, 'gueter', tr, { n: 14 }); return driving(c, xh - dir * t.len / 2, 0, zs[0], t.len / 2, dir, 16, 1, () => t.s); } });
  if (tr.chance(0.4)) { const xh2 = X - dir * tr.range(0, 60); items.push({ z: zs[1] - 1.5, f: () => { const t = train(c, xh2, 0, zs[1], -dir, 'regio', tr.fork('regio'), { n: 3 }); return driving(c, xh2 + dir * t.len / 2, 0, zs[1], t.len / 2, -dir, 25, 2, () => t.s); } }); }
  items.push({ z: Z0 - 3.4, f: () => railSignal(c, X - sd * 22, Z0 - 3.4, tr.chance(0.7)) });
  // Bahndamm: Zaun, Weg, Landstraße mit fahrenden Autos, Fotograf, Radfahrende
  const Zf = Z0 - 6;
  items.push({ z: Zf, f: () => mesh(c, -halfW(c, Zf, 1.4), halfW(c, Zf, 1.4), Zf, 1.6, '#6a7078') });
  const zq0 = Z0 - 15, zq1 = Z0 - 9, qw = halfW(c, zq1, 1.4);
  ground += flat(c, [[-qw, zq0], [qw, zq0], [qw, zq1], [-qw, zq1]], 0.012, c.air(c.shade(T.snow ? '#d8dce0' : '#6e6c6a', [0, 1, 0]), zq0));
  const rr0 = r.fork('strasse');
  for (let i = 0; i < 2; i++) { const dC = i ? -1 : 1, Zc2 = i ? zq1 - 2 : zq0 + 1.1, Xc2 = rr0.range(-25, 25), cc = rr0.pick(['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40', '#9aa2ac']); items.push({ z: Zc2, f: ((rr) => () => driving(c, Xc2, 0, Zc2, 2.3, dC, 14, i + 4, () => car(c, Xc2, Zc2, dC, cc, rr)))(rr0.fork(`c${i}`)) }); }
  spotter(c, items, X + sd * 9, Zf - 1.6, r.fork('foto'));
  const br = r.fork('baeume');
  for (let i = 0; i < 4; i++) { const Zt = Zf - br.range(0.8, 2.5), Xt = (i % 2 ? -1 : 1) * br.range(16, 34); items.push({ z: Zt, f: ((rr) => () => realTree(c, Xt, Zt, rr, rr.range(7, 11)))(br.fork(`b${i}`)) }); }
  passers(c, items, zNear(c, 0, 4) * 1.1, zq0 - 1, r.fork('passanten'), 2);
  return { items, ground, people: 0, keep: () => false };
}

/** Steinviadukt über ein Tal: Bögen mit Fugen, Zug oben, Bäume und Weg darunter */
function viaductItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, Hd = 24, span = 16, pw = 3.4, d = 8;   // Hd + 1,2 = Boden oben (viaductGround)
  const w = halfW(c, Z0, 1.4) + 20, stone = '#c2b49c';
  items.push({ z: Z0, f: () => {
    let path = '', jt = '';
    const x0 = X - Math.ceil((X + w) / span) * span, x1 = X + w;
    for (let x = x0; x < x1; x += span) {
      c.foot('Pfeiler', x, 0, Z0);
      const a = x + pw / 2, b = x + span - pw / 2, rr = (b - a) / 2, yS = Hd - 4 - rr;
      // Bogenöffnung als Loch (evenodd): senkrechte Laibungen bis yS, dann Halbkreis
      const pa = c.p(a, 0, Z0), pb = c.p(b, 0, Z0), qa = c.p(a, yS, Z0), qb = c.p(b, yS, Z0), R0 = (pb[0] - pa[0]) / 2;
      path += `M${n(pa[0])} ${n(pa[1])}L${n(qa[0])} ${n(qa[1])}A${n(R0)} ${n(R0)} 0 0 1 ${n(qb[0])} ${n(qb[1])}L${n(pb[0])} ${n(pb[1])}z`;
      if (c.sx(0.6, Z0) > 1.5) { for (let y = 2; y < yS; y += 1.2) jt += seg(c, [a - pw, y, Z0 - 0.01], [a, y, Z0 - 0.01]); }
    }
    const A = c.p(x0, 0, Z0), B = c.p(x1, Hd, Z0);
    let s = `<path d="M${n(A[0])} ${n(A[1])}H${n(B[0])}V${n(B[1])}H${n(A[0])}z${path}" fill="${c.air(c.shade(stone, [0, 0, -1]), Z0)}" fill-rule="evenodd"/>`;
    s += `<path d="M${n(A[0])} ${n(A[1])}H${n(B[0])}V${n(B[1])}H${n(A[0])}z${path}" fill="${dirt(c)}" fill-rule="evenodd"/>`;
    if (jt) s += Ln(jt, c.air(darken(stone, 0.2), Z0), Math.max(0.4, c.sx(0.05, Z0)), O(0.6));
    s += solid(c, x0, x1, Hd, Hd + 1.2, Z0 - 0.4, Z0 + d, '#a89a84', { snow: true });
    c.shadowOn(castBox(c, x0, x1, Z0, Z0 + d, Hd * 0.3, 0));
    // Geländer
    const g0 = c.p(x0, Hd + 2.1, Z0 - 0.3), g1 = c.p(x1, Hd + 2.1, Z0 - 0.3);
    s += Ln(`M${n(g0[0])} ${n(g0[1])}H${n(g1[0])}`, c.air('#4a4e54', Z0), Math.max(0.5, c.sx(0.08, Z0)));
    return s;
  } });
  const tr = r.fork('zug'), dir = tr.sign(), xh = X + dir * tr.range(20, 60), kind = tr.pick(['regio', 'fern', 'gueter']);
  items.push({ z: Z0 + 1.4, f: () => {
    const Y = Hd + 1.2, Zc = Z0 + 3.5;
    const t = train(c, xh, Y, Zc, dir, kind, tr, { n: kind === 'gueter' ? 12 : 6 });
    return driving(c, xh - dir * t.len / 2, Y, Zc, t.len / 2, dir, 30, 1, () => t.s);
  } });
  // Talgrund: Bäume (auch hinter den Bögen), Weg mit Wandernden, Weidezaun
  const br = r.fork('tal');
  for (let i = 0; i < 9; i++) { const Zt = i < 4 ? Z0 + br.range(10, 40) : Z0 - br.range(4, 30), Xt = X + br.range(-1, 1) * halfW(c, Zt, 1.1); items.push({ z: Zt, f: ((rr) => () => realTree(c, Xt, Zt, rr, rr.range(8, 14)))(br.fork(`b${i}`)) }); }
  const za = zNear(c, 0, 0);
  const ground = flat(c, [[X - 1.2, za], [X + 1.2, za], [X + span / 2 + 1, Z0 + 10], [X + span / 2 - 1, Z0 + 10]], 0.01, c.air(c.shade(T.snow ? '#e4e8ec' : '#b4aa94', [0, 1, 0]), Z0 * 0.5));
  group(c, items, X + 2, Z0 * 0.55, 2, r.fork('wandern'), { back: true });
  return { items, ground, people: 0, keep: () => false };
}

/** Viadukt: die Fahrbahn oben ist begehbarer Boden für den Zug (25,2 m über dem Tal) */
function viaductGround(c, p, pl) {
  pl.noPath = true; pl.band = [0, pl.Z + 12];
  const g0 = c.ground, z0 = pl.Z + 0.5, z1 = pl.Z + 7.5;
  c.ground = (X, Z) => (Z > z0 && Z < z1 ? 25.2 : g0(X, Z));
}
/** Bahnsteig: Kamera auf dem Bahnsteig, Zug steht mit offenen Türen, Reisende mit Koffern, Anzeiger, Dach, Empfangsgebäude */
function stationItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, Zt = Z0, Ze = Zt - 1.7;
  // Bahnsteig vorn (0,76 m hoch) bis zur Kante, gelbe Leitlinie, weiße Sicherheitslinie
  const w = halfW(c, Zt, 1.5) + 10, za = 0.6, ph = 0.76;
  const old = c.ground;
  // nur der vordere Bahnsteig ist begehbarer Boden; der Gegenbahnsteig wird nur gezeichnet
  c.ground = (x, z) => (z < Ze && Math.abs(x - X) < pl.hw ? ph : old(x, z));
  let ground = trackGround(c, Zt) + trackGround(c, Zt + 14.5);
  const pf = c.air(c.shade(T.snow ? '#e8ecf0' : '#9a9690', [0, 1, 0]), Ze * 0.6);
  ground += flat(c, [[-w, za], [w, za], [w, Ze], [-w, Ze]], ph, pf) + rq(c, -w, 0, w, ph, Ze, c.air('#7a766e', Ze));
  ground += flat(c, [[-w, Ze - 0.9], [w, Ze - 0.9], [w, Ze - 0.6], [-w, Ze - 0.6]], ph + 0.005, c.air('#e8e4dc', Ze), O(0.9)) + flat(c, [[-w, Ze - 0.5], [w, Ze - 0.5], [w, Ze - 0.2], [-w, Ze - 0.2]], ph + 0.005, c.air('#e8c23a', Ze), O(0.9));
  // Gegenbahnsteig hinter dem Gleis mit Dach
  const Zb0 = Zt + 3.4, Zb1 = Zt + 11, wb = halfW(c, Zb1, 1.5) + 10;
  ground += flat(c, [[-wb, Zb0], [wb, Zb0], [wb, Zb1], [-wb, Zb1]], ph, c.air(c.shade('#9a9690', [0, 1, 0]), Zb0)) + rq(c, -wb, 0, wb, ph, Zb0, c.air('#7a766e', Zb0));
  items.push({ z: Zb0 + 0.5, f: () => {
    let s = '';
    for (let x = -wb; x < wb; x += 12) { s += rq(c, x - 0.12, ph, x + 0.12, ph + 4.4, Zb0 + 3.8, c.air('#3a4048', Zb0)); }
    return s + solid(c, -wb, wb, ph + 4.4, ph + 4.9, Zb0 + 0.6, Zb1 - 0.6, '#4a5260', { snow: true }) + rq(c, -wb, ph + 4.4, wb, ph + 4.9, Zb0 + 0.59, c.air('#2a3038', Zb0));
  } });
  // Empfangsgebäude hinten: Hallenfront mit Bogenfenstern, Uhr, Schriftzug
  const Zh = Zt + 24, hw = 46;
  items.push({ z: Zh, f: () => {
    c.foot('Bahnhof', X, 0, Zh);
    let s = solid(c, X - hw, X + hw, 0, 16, Zh, Zh + 30, '#c8b89a', { face: (nm, F, ww, hh, nv, ZZ) => {
      if (nm !== 'front') return '';
      let t = '', fr = '';
      for (let a = 4; a < ww - 6; a += 9) { const p0 = F.pt(a, 3), p1 = F.pt(a + 6, 11), rx = (p1[0] - p0[0]) / 2; t += `M${n(p0[0])} ${n(p0[1])}V${n(p1[1] + rx)}A${n(rx)} ${n(rx)} 0 0 1 ${n(p1[0])} ${n(p1[1] + rx)}V${n(p0[1])}z`; fr += seg(c, [X - hw + a + 3, 3, ZZ], [X - hw + a + 3, 10.5, ZZ]); }
      return P(t, c.air(mix('#33465a', T.sky[2] ?? '#9ab', T.night ? 0.05 : 0.35), ZZ)) + (T.night || T.lamps ? P(t, '#f4d89a', O(0.45)) : '') + Ln(fr, c.air('#5a5246', ZZ), Math.max(0.4, c.sx(0.1, ZZ))) + P(F.q(0, 0, ww, hh), dirt(c));
    } });
    s += textAt(c, X, 12.6, Zh - 0.03, 1.6, 'HAUPTBAHNHOF', c.air('#3a3228', Zh, 0.8), { weight: 800, ls: 4 });
    const q = c.p(X + 22, 13.6, Zh - 0.05), cr = c.sx(1.2, Zh);
    s += C(q[0], q[1], cr, c.air('#f4f2ec', Zh)) + Ln(`M${n(q[0])} ${n(q[1])}l0 ${n(-cr * 0.75)}M${n(q[0])} ${n(q[1])}l${n(cr * 0.5)} ${n(cr * 0.2)}`, '#1e2024', Math.max(0.6, cr * 0.1));
    return s;
  } });
  // Zug am Bahnsteig mit offenen Türen
  const tr = r.fork('zug'), dir = tr.sign(), kind = tr.pick(['regio', 'fern']);
  items.push({ z: Zt - 1.5, f: () => train(c, X + dir * tr.range(40, 70), 0, Zt, dir, kind, tr, { n: 5, open: true }).s });
  // Zugzielanzeiger an zwei Stelen, Reisende mit Koffern in Gruppen, Ein- und Aussteigende
  const zr = r.fork('ziel'), ziel = zr.pick(ZIELE), Zd = Ze - 3.4, Xd = X + zr.sign() * 6;
  items.push({ z: Zd, f: () => {
    c.foot('Anzeiger', Xd, ph, Zd);
    let s = rq(c, Xd - 2.2, ph, Xd - 2.05, ph + 3.6, Zd, c.air('#4a5058', Zd)) + rq(c, Xd + 2.05, ph, Xd + 2.2, ph + 3.6, Zd, c.air('#4a5058', Zd));
    s += rq(c, Xd - 2.3, ph + 2.6, Xd + 2.3, ph + 3.6, Zd - 0.05, '#0e1a2e') + textAt(c, Xd - 1.9, ph + 3.15, Zd - 0.06, 0.32, `${kind === 'fern' ? 'IC' : 'RE'} ${zr.int(2, 39)}`, '#f2f2ee', { weight: 700, anchor: 'start' }) + textAt(c, Xd, ph + 2.8, Zd - 0.06, 0.38, ziel, '#f2f2ee', { weight: 800 }) + textAt(c, Xd + 1.95, ph + 3.15, Zd - 0.06, 0.3, `${zr.int(6, 22)}:${String(zr.int(0, 11) * 5).padStart(2, '0')}`, '#f2c230', { weight: 700 });
    return s + textAt(c, Xd, ph + 3.7, Zd - 0.06, 0.36, `Gleis ${zr.int(2, 9)}`, c.air('#1f4f9a', Zd, 0.7), { weight: 800 });
  } });
  // Bahnsteigleuchten mit Abschnittsschildern, Bänke und Abfallbehälter daneben
  const Zc0 = Ze - 4.2, cr = r.fork('masten');
  let ab = 0;
  const lw = Math.min(60, pl.hw - 3);
  for (let x = X - lw + cr.range(0, 15); x < X + lw; x += 15, ab++) {
    items.push({ z: Zc0, f: ((x, ab) => () => {
      c.foot('Leuchte', x, ph, Zc0);
      let s = rq(c, x - 0.07, ph, x + 0.07, ph + 4.2, Zc0, c.air('#3a4048', Zc0)) + rq(c, x - 0.5, ph + 4.1, x + 0.5, ph + 4.3, Zc0 - 0.01, c.air('#3a4048', Zc0));
      if (c.T.night || c.T.lamps) { const q = c.p(x, ph + 4.05, Zc0); s += glow(c, q[0], q[1], c.sx(1.4, Zc0), '#ffe0a0', '#fff4d8', 0.6); }
      s += rq(c, x - 0.35, ph + 3.0, x + 0.35, ph + 3.6, Zc0 - 0.02, c.air('#1f4f9a', Zc0)) + textAt(c, x, ph + 3.12, Zc0 - 0.03, 0.42, 'ABCDEFG'[ab % 7], '#ffffff', { weight: 800 });
      c.shadowOn(castPole(c, x, Zc0, 4.2, 0.15, ph));
      s += rq(c, x + 0.7, ph + 0.42, x + 2.5, ph + 0.5, Zc0 - 0.3, c.air('#6a4a32', Zc0)) + rq(c, x + 0.7, ph + 0.55, x + 2.5, ph + 0.95, Zc0 + 0.1, c.air('#6a4a32', Zc0)) + rq(c, x + 0.8, ph, x + 0.86, ph + 0.42, Zc0 - 0.3, c.air('#3a4048', Zc0)) + rq(c, x + 2.34, ph, x + 2.4, ph + 0.42, Zc0 - 0.3, c.air('#3a4048', Zc0));
      return s + rq(c, x - 0.75, ph, x - 0.3, ph + 0.9, Zc0 - 0.2, c.air('#5a6a5a', Zc0));
    })(x, ab) });
  }
  const nr = r.fork('vorn');
  for (let i = 0; i < 3; i++) { const Zg = nr.range(Math.max(za + 2.5, zNear(c, ph, 4) * 1.2), Zc0 - 0.8), Xg = X + (i - 1) * halfW(c, Zg, 0.55) + nr.range(-1, 1); group(c, items, Xg, Zg, nr.int(1, 2), nr.fork(`n${i}`), { back: nr.chance(0.5), each: (j, rr) => ({ hands: rr.chance(0.5) ? [[-11, 48], [10, 58]] : undefined, bag: rr.pick(['#2a2c30', '#7a3a2a', '#3a4a6a']) }) }); }
  const gr = r.fork('reisende');
  for (let i = 0; i < 5; i++) {
    const Zg = Ze - gr.range(1.2, 6), Xg = X + gr.range(-1, 1) * halfW(c, Zg, 0.8);
    group(c, items, Xg, Zg, gr.int(1, 3), gr.fork(`g${i}`), { back: gr.chance(0.6), each: (j, rr) => ({ hands: rr.chance(0.5) ? [[-11, 48], [10, 58]] : undefined, bag: rr.pick(['#2a2c30', '#7a3a2a', '#3a4a6a']) }) });
  }
  return { items, ground, people: 0, keep: () => false };
}

/** Straßenbahnzug (drei Glieder, 30 m) in Seitenansicht; Stromabnehmer am Fahrdraht in 6 m Höhe */
function tram(c, X, Z, dir, r, o = {}) {
  const Y = c.ground(X, Z), L = 30, x0 = X - L / 2, col = o.col ?? '#e8c23a', T = c.T;
  c.foot('Straßenbahn', X, Y, Z);
  shadowBox(c, x0, x0 + L, Z, Z + 2.65, 3.4, Y, 0.45);
  let s = '';
  for (let i = 0; i < 3; i++) {
    const a = x0 + i * 10.1, b = a + 9.8;
    s += solid(c, a, b, Y + 0.3, Y + 3.4, Z, Z + 2.65, col, { snow: true, face: (nm, F, w) => {
      if (nm !== 'front') return '';
      const gl = c.air(mix('#22303e', T.sky[2] ?? '#9ab', 0.3), Z, 0.7);
      let t = P(F.q(0.2, 1.1, w - 0.2, 2.75), gl) + P(F.q(0, 0, w, 0.32), c.air(darken(col, 0.45), Z, 0.7)) + P(F.q(0, 2.95, w, 3.1), c.air('#f2f2ee', Z, 0.7));
      t += P(F.q(w / 2 - 0.7, 0.32, w / 2 + 0.7, 2.75), c.air(o.open ? '#1e2228' : '#2a3440', Z, 0.7)) + P(F.q(w / 2 - 0.03, 0.32, w / 2 + 0.03, 2.75), c.air('#8a9096', Z, 0.7));
      if ((T.night || T.lamps)) t += P(F.q(0.3, 1.2, w / 2 - 0.8, 2.65) + F.q(w / 2 + 0.8, 1.2, w - 0.3, 2.65), '#f6e2b0', O(0.6));
      return t;
    } });
    if (i < 2) s += rq(c, b, Y + 0.5, b + 0.3, Y + 3.1, Z + 0.1, c.air('#2a2c30', Z, 0.7));
  }
  s += textAt(c, dir > 0 ? x0 + L - 2.2 : x0 + 2.2, Y + 2.88, Z - 0.02, 0.26, o.line ?? '3 Hauptbahnhof', c.air('#ffb43a', Z, 0.6), { weight: 700 });
  const px = X, b = c.p(px, Y + 3.4, Z + 1.3), m = c.p(px + 0.8, Y + 4.7, Z + 1.3), t2 = c.p(px, Y + 6, Z + 1.3);
  s += Ln(`M${n(b[0])} ${n(b[1])}L${n(m[0])} ${n(m[1])}L${n(t2[0])} ${n(t2[1])}M${n(t2[0] - c.sx(0.6, Z))} ${n(t2[1])}h${n(c.sx(1.2, Z))}`, c.air('#3a3c42', Z, 0.7), Math.max(0.6, c.sx(0.06, Z)));
  for (const wx of [x0 + 2, x0 + L / 2, x0 + L - 2]) s += wheelSide(c, wx, Y, Z, 0.34);
  return s;
}

// ================================================================================================ Gewitter, Regenbogen
/**
 * Zeichnet fn() auf der Bodenhöhe bei (X, Z): Projektion und Fußmeldung werden um diese Höhe verschoben (Kulissen mit
 * Kaimauer, Ufer oder Hang); Dinge mit fester Höhe 0 stehen so trotzdem auf dem Boden.
 */
function onGround(c, X, Z, fn) {
  const Yb = c.ground(X, Z);
  if (!Yb) return fn();
  const p0 = c.p, f0 = c.foot;
  c.p = (x, y, z) => p0(x, y + Yb, z); c.foot = (nm, x, y, z) => f0(nm, x, y + Yb, z);
  try { return fn(); } finally { c.p = p0; c.foot = f0; }
}
/** Scheune: Holzverschalung, großes Tor, Satteldach (Giebel zur Kamera) */
function barn(c, X, Z, r) {
  const w = 12, d = 18, h = 5.5, gh = 4.5, wood = r.pick(['#6a3a2a', '#5a4a3a', '#7a4a32']);
  c.foot('Scheune', X, 0, Z);
  shadowBox(c, X - w / 2, X + w / 2, Z, Z + d, h + gh * 0.6, 0, 0.45);
  let s = solid(c, X - w / 2, X + w / 2, 0, h, Z, Z + d, wood, { face: (nm, F, ww, hh, nv, ZZ) => {
    if (nm === 'top') return '';
    let t = '';
    if (c.sx(0.3, ZZ) > 1.4) { let d2 = ''; for (let a = 0.3; a < ww; a += 0.3) { const p0 = F.pt(a, 0.2), p1 = F.pt(a, hh); d2 += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; } t += Ln(d2, c.air(darken(wood, 0.3), ZZ), Math.max(0.4, c.sx(0.03, ZZ)), O(0.6)); }
    if (nm === 'front') t += P(F.q(ww / 2 - 2.2, 0, ww / 2 + 2.2, 4.2), c.air(darken(wood, 0.45), ZZ)) + Ln(`M${n(F.pt(ww / 2 - 2.2, 0)[0])} ${n(F.pt(0, 0)[1])}L${n(F.pt(ww / 2 + 2.2, 4.2)[0])} ${n(F.pt(0, 4.2)[1])}M${n(F.pt(ww / 2 + 2.2, 0)[0])} ${n(F.pt(0, 0)[1])}L${n(F.pt(ww / 2 - 2.2, 4.2)[0])} ${n(F.pt(0, 4.2)[1])}`, c.air(lighten(wood, 0.15), ZZ), Math.max(0.6, c.sx(0.1, ZZ)));
    return t + P(F.q(0, 0, ww, 0.5), c.air('#7a766e', ZZ));
  } });
  const g0 = c.p(X - w / 2 - 0.4, h, Z - 0.3), g1 = c.p(X, h + gh, Z - 0.3), g2 = c.p(X + w / 2 + 0.4, h, Z - 0.3);
  s += P(`M${n(g0[0])} ${n(g0[1])}L${n(g1[0])} ${n(g1[1])}L${n(g2[0])} ${n(g2[1])}z`, c.air(c.shade(wood, [0, 0, -1]), Z));
  s += Ln(`M${n(g0[0])} ${n(g0[1])}L${n(g1[0])} ${n(g1[1])}L${n(g2[0])} ${n(g2[1])}`, c.air('#3a3634', Z), Math.max(1, c.sx(0.35, Z)));
  return s;
}
/** Gewitter über dem Land: Zellen-Himmel wie bisher, davor Hof mit Haus und Scheune, Landstraße mit Auto (Licht an), Menschen mit Schirmen eilen heim */
function stormItems(c, p, pl, r) {
  const base = stormScene(c, p, pl, r), T = c.T, X = pl.X, Z0 = pl.Z, sd = pl.x < c.W / 2 ? 1 : -1;
  const items = [], hr = r.fork('hof2');
  items.push({ z: Z0, f: () => building(c, { x0: X - 5, x1: X + 5, z0: Z0, z1: Z0 + 8, Y: c.ground(X, Z0), h: 4.4, kind: 'haus', gable: 3.4, col: hr.pick(['#9a4a3a', '#a85a42', '#d8cfc0', '#c9b79c']) }, hr) });
  items.push({ z: Z0 - 0.02, f: () => { const q = c.p(X - 2, 2.2 + c.ground(X, Z0), Z0 - 0.02); return glow(c, q[0], q[1], c.sx(2.2, Z0), '#ffd890', '#fff2cc', 0.5); } });
  items.push({ z: Z0 + 4, f: () => onGround(c, X - sd * 14, Z0 + 4, () => barn(c, X - sd * 14, Z0 + 4, hr.fork('scheune'))) });
  for (let i = 0; i < 3; i++) { const Xt = X + sd * (8 + i * 6) + hr.range(-1, 1), Zt = Z0 + hr.range(1, 6); items.push({ z: Zt, f: ((rr) => () => bentTree(c, Xt, Zt, rr, rr.range(9, 13)))(hr.fork(`b${i}`)) }); }
  // Landstraße vorn, Auto mit Scheinwerfern, Weidezaun, Menschen mit Schirmen auf dem Weg zum Haus
  const zq0 = Z0 - 9, zq1 = Z0 - 4.5, qw = halfW(c, zq1, 1.4);
  const ground = flat(c, [[-qw, zq0], [qw, zq0], [qw, zq1], [-qw, zq1]], 0.012, c.air(c.shade('#4e4e50', [0, 1, 0]), zq0)) + flat(c, [[X - 1.2, zq1], [X + 1.2, zq1], [X + 1, Z0], [X - 1, Z0]], 0.01, c.air(c.shade('#8a8274', [0, 1, 0]), Z0));
  const cr = r.fork('auto'), dC = cr.sign(), Zc = zq0 + 1.2, Xc = X + cr.range(-12, 12);
  items.push({ z: Zc, f: () => {
    const s = car(c, Xc, Zc, dC, cr.pick(['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40']), cr);
    const q = c.p(Xc + dC * 2.2, 0.7, Zc - 0.05);
    return s + glow(c, q[0], q[1], c.sx(1.6, Zc), '#fff2c0', '#ffffff', 0.8) + P(`M${n(q[0])} ${n(q[1] - c.sx(0.15, Zc))}L${n(q[0] + dC * c.sx(14, Zc))} ${n(q[1] - c.sx(0.7, Zc))}L${n(q[0] + dC * c.sx(14, Zc))} ${n(q[1] + c.sx(0.9, Zc))}z`, c.lgu([[0, '#fff2c0', 0.35], [1, '#fff2c0', 0]], q[0], 0, q[0] + dC * c.sx(14, Zc), 0));
  } });
  const Zf = zq1 + 0.6;
  items.push({ z: Zf, f: () => { let s = ''; for (let x = -qw; x < qw; x += 3) { if (Math.abs(x - X) < 2) continue; const Yp = c.ground(x, Zf); c.foot('Pfahl', x, Yp, Zf); s += rq(c, x - 0.06, Yp, x + 0.06, Yp + 1.2, Zf, c.air('#6a5a48', Zf)); } const a = c.p(-qw, 1.0, Zf), b = c.p(qw, 0.6, Zf); return s + Ln(`M${n(a[0])} ${n(a[1])}H${n(b[0])}M${n(a[0])} ${n(b[1])}H${n(b[0])}`, c.air('#5a5a5a', Zf), Math.max(0.4, c.sx(0.02, Zf)), O(0.7)); } });
  const mr = r.fork('menschen');
  for (let i = 0; i < 2; i++) {
    const Zm = Z0 - mr.range(1.2, 3.5), Xm = X + (i ? 0.7 : -0.4), col = mr.pick(['#c0262d', '#1f4f9a', '#2a2c30', '#e8b020']), rr = mr.fork(`m${i}`);
    items.push({ z: Zm, f: () => standing(c, Xm, Zm, rr, { back: true, umbrella: col }) });
  }
  const Zw = zq0 - 1.6, Xw = X + sd * 6, wr = r.fork('wanderer');
  items.push({ z: Zw, f: () => strolling(c, Zw, 2.4, 1, () => standing(c, Xw, Zw, wr, { dir: -sd, umbrella: wr.pick(['#3a6a4a', '#7a2a4a', '#e8e4dc']) })) });
  return { items, ground, sky: base.sky, front: base.front, people: 0, keep: () => false };
}
/** Regenbogen: Bogen wie bisher, davor Aussichtspunkt am Feldweg mit Bank, Wandernden, Radfahrerin, nassem Weg mit Pfützen */
function rainbowItems(c, p, pl, r) {
  const base = rainbowScene(c, p, pl, r), T = c.T, X = pl.X, Z0 = pl.Z, items = [];
  const hr = r.fork('menschen2');
  // Gruppe am Weg schaut zum Bogen (eine zeigt), Bank mit zwei Sitzenden, Radfahrerin hält an
  for (let i = 0; i < 4; i++) { const Zm = Z0 + hr.range(-0.6, 0.6), Xm = X + (i - 1.5) * hr.range(0.6, 0.8), rr = hr.fork(`m${i}`); items.push({ z: Zm, f: () => standing(c, Xm, Zm, rr, { back: true, pose: i === 1 ? 'zeigen' : undefined, hands: i === 2 ? [[-11, 49], [8, 104]] : undefined }) }); }
  const Zb = Z0 - 2.5, Xb = X - 5.5;
  items.push({ z: Zb, f: () => onGround(c, Xb, Zb, () => { c.foot('Bank', Xb, 0, Zb); return rq(c, Xb - 1, 0.42, Xb + 1, 0.5, Zb, c.air('#6a4a32', Zb)) + rq(c, Xb - 1, 0.55, Xb + 1, 0.95, Zb + 0.35, c.air('#6a4a32', Zb)) + rq(c, Xb - 0.9, 0, Xb - 0.84, 0.42, Zb, c.air('#3a3634', Zb)) + rq(c, Xb + 0.84, 0, Xb + 0.9, 0.42, Zb, c.air('#3a3634', Zb)); }) });
  items.push({ z: Zb + 0.1, f: () => onGround(c, Xb, Zb, () => seatedBack(c, ...c.p(Xb - 0.45, 0.46, Zb + 0.1), c.sx(hr.range(1.62, 1.84), Zb), hr.fork('b1'), Zb) + seatedBack(c, ...c.p(Xb + 0.45, 0.46, Zb + 0.1), c.sx(hr.range(1.62, 1.84), Zb), hr.fork('b2'), Zb, { pose: 'zeigen' })) });
  const Zr = Z0 - 4.5, Xr = X + 4;
  items.push({ z: Zr, f: () => bikes(c, Xr + 1.9, Zr, hr.fork('rad')) + standing(c, Xr - 0.4, Zr - 0.3, hr.fork('fahrerin'), { back: true, cap: '#e8e4dc' }) });
  // nasser Feldweg mit Pfützen, die den Himmel spiegeln
  const za = zNear(c, 0, 0);
  let ground = flat(c, [[X - 1.4, za], [X + 1.4, za], [X + 1.1, Z0 + 4], [X - 1.1, Z0 + 4]], 0.01, c.air(c.shade(T.snow ? '#e4e8ec' : '#8a7e6a', [0, 1, 0]), Z0 * 0.5));
  const pr = r.fork('pfuetzen');
  for (let i = 0; i < 4; i++) { const Zp = pr.range(za * 1.2, Z0), Xp = X + pr.range(-0.8, 0.8), q = c.p(Xp, 0.012, Zp), rx = c.sx(pr.range(0.4, 0.9), Zp); ground += E(q[0], q[1], rx, rx * 0.18, c.air(T.sky[1] ?? '#9bc', Zp, 0.5), O(0.75)); }
  const tr = r.fork('baeume2');
  for (let i = 0; i < 4; i++) { const Zt = Z0 + tr.range(2, 30), Xt = X + (i % 2 ? -1 : 1) * tr.range(9, 30); items.push({ z: Zt, f: ((rr) => () => realTree(c, Xt, Zt, rr, rr.range(8, 12)))(tr.fork(`t${i}`)) }); }
  return { items, ground, sky: base.sky, people: 0, keep: () => false };
}

// ================================================================================================ Firmencampus
/** Firmencampus: Bauten wie bisher (motive.js), davor gepflasterter Platz mit Rasenfeldern, Bäumen, Bänken, Radständern, Gruppen von Beschäftigten und Infostele */
function campusItems(c, p, pl, r, sc) {
  const res = hqItems(c, p, pl, r, sc, 'campus') ?? {}, T = c.T, X = pl.X, Z0 = pl.Z, Wd = pl.dims.w, items = [...(res.items ?? [])];
  const za = zNear(c, 0, 0), zp = Z0 - 1, hw = halfW(c, Z0, 1.3);
  const pave = c.air(c.shade(T.snow ? '#e8ecf0' : '#c8c2b6', [0, 1, 0]), Z0 * 0.6), lawn = c.air(c.shade(T.snow ? '#eef2f6' : '#7aa05a', [0, 1, 0]), Z0 * 0.6);
  let ground = flat(c, [[X - hw, za], [X + hw, za], [X + hw, zp], [X - hw, zp]], 0.008, pave);
  for (const sd of [-1, 1]) ground += flat(c, [[X + sd * 4, za * 1.6], [X + sd * Wd * 0.45, za * 1.6], [X + sd * Wd * 0.45, Z0 - 5], [X + sd * 4, Z0 - 5]], 0.01, lawn);
  const tr = r.fork('baeume3');
  for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) { const Zt = Z0 - 6 - i * 5 + tr.range(-1, 1), Xt = X + sd * (8 + i * 6 + tr.range(-1, 1)); items.push({ z: Zt, f: ((rr) => () => realTree(c, Xt, Zt, rr, rr.range(7, 10)))(tr.fork(`t${sd}${i}`)) }); }
  // Bänke am Rasen mit Sitzenden, Radständer vor dem Eingang, Infostele
  const br = r.fork('baenke');
  for (const sd of [-1, 1]) {
    const Xb = X + sd * 6.5, Zb = Z0 - 8;
    items.push({ z: Zb, f: () => onGround(c, Xb, Zb, () => { c.foot('Bank', Xb, 0, Zb); return rq(c, Xb - 1, 0.42, Xb + 1, 0.5, Zb, c.air('#7a5a3a', Zb)) + rq(c, Xb - 0.9, 0, Xb - 0.84, 0.42, Zb, c.air('#3a3634', Zb)) + rq(c, Xb + 0.84, 0, Xb + 0.9, 0.42, Zb, c.air('#3a3634', Zb)); }) });
    if (br.chance(0.7)) items.push({ z: Zb + 0.1, f: ((rr) => () => onGround(c, Xb, Zb, () => seatedBack(c, ...c.p(Xb - 0.4, 0.46, Zb + 0.1), c.sx(rr.range(1.62, 1.84), Zb), rr, Zb, { pose: rr.pick(['ruhig', 'telefon', 'drehen']) })))(br.fork(`s${sd}`)) });
  }
  items.push({ z: Z0 - 3, f: () => bikes(c, X - 9, Z0 - 3, r.fork('raeder')) + bikes(c, X - 3, Z0 - 3, r.fork('raeder2')) });
  const Xs = X + 4.5, Zs = Z0 - 12;
  items.push({ z: Zs, f: () => onGround(c, Xs, Zs, () => { c.foot('Stele', Xs, 0, Zs); return solid(c, Xs - 0.6, Xs + 0.6, 0, 2.6, Zs, Zs + 0.3, '#3a4048', { snow: true }) + rq(c, Xs - 0.5, 1.3, Xs + 0.5, 2.4, Zs - 0.01, c.air('#e8ecef', Zs)) + textAt(c, Xs, 2.05, Zs - 0.02, 0.16, 'CAMPUS', c.air('#2a3a4a', Zs), { weight: 800, ls: 1 }) + textAt(c, Xs, 1.75, Zs - 0.02, 0.11, 'Haus A · B · C', c.air('#4a5a6a', Zs), { weight: 600 }); }) });
  // Beschäftigte: Gruppen im Gespräch, mit Taschen und Bechern, einige gehen zum Eingang
  const gr = r.fork('leute');
  for (let i = 0; i < 5; i++) { const Zg = gr.range(Math.max(za * 1.4, zNear(c, 0, 4) * 1.2), Z0 - 3), Xg = X + gr.range(-1, 1) * halfW(c, Zg, 0.7); group(c, items, Xg, Zg, gr.int(1, 3), gr.fork(`g${i}`), { back: gr.chance(0.4), each: (j, rr) => ({ hands: rr.chance(0.5) ? [[-11, 48], [10, 62]] : undefined, bag: rr.chance(0.5) ? rr.pick(['#2a2c30', '#4a3a2a']) : undefined }) }); }
  return { ...res, items, ground, people: 0, keep: () => false };
}

// Börsenplatz aus Augenhöhe, nah am Gebäude (angeschnitten): Platz für die große Skulptur im Vordergrund
const BOERSE = { ...STREET('boerse', 40), dims: { w: 40, h: 16, d: 10 }, frac: 1.95, tf: { wide: 0.3, close: 0.32, low: 0.2, high: 0.5 }, cam: { wide: 1.9, close: 1.75, low: 1.05, high: 6 }, eye: null, pre: (c, p, pl) => { streetPre(c, p, pl); pl.noProps = true; } };
/**
 * Szene mit großer Vordergrundgruppe und Kamera auf Augenhöhe: cam (Kamerahöhe je Ausschnitt), g (Optionen für
 * foreGroup oder Funktion (c, p, pl, res) → Optionen), weitere Felder überschreiben den Eintrag.
 */
export const withFore = (e, { cam, g, ...o } = {}) => ({ ...e, ...o, ...(cam ? { cam } : {}), build: (c, p, pl, r, sc) => {
  const res = e.build(c, p, pl, r, sc) ?? {};
  res.items ??= [];
  const go = typeof g === 'function' ? g(c, p, pl, res) : g;
  const n0 = res.items.length;
  if (go !== false) foreGroup(c, res.items, r.fork('vorn'), go ?? {});
  for (let i = n0; i < res.items.length; i++) res.items[i].fore = true;   // Vordergrundgruppe am Bildrand (Bewegtbild: darf passiert werden)
  return res;
} });
export const SZENEN_M = {
  'energie:kraftwerk': withFore({ fam: 'land', dims: { w: 76, h: 30, d: 40 }, frac: 1.35, fit: false, center: true, tf: { wide: 0.36, close: 0.4, low: 0.26, high: 0.5 }, eye: { wide: 5, close: 4, low: 2.4, high: 18 }, pre: (c, p, pl) => { pl.noPath = true; pl.band = [0, pl.Z + 160]; }, build: powerItems }, { cam: { wide: 2.6, close: 2.4, low: 1.4 }, g: { vest: true } }),
  'technik:rechenzentrum': withFore({ fam: 'land', dims: { w: 66, h: 16, d: 36 }, frac: 1.95, fit: false, center: true, tf: { wide: 0.4, close: 0.44, low: 0.3, high: 0.55 }, eye: { wide: 4, close: 3.5, low: 2.2, high: 16 }, pre: (c, p, pl) => { pl.noPath = true; pl.band = [0, pl.Z + 60]; }, build: datacenterItems }, { cam: { wide: 2.4, close: 2.2, low: 1.3 }, g: { mood: 'schauen' } }),
  'energie:pipeline': withFore({ fam: 'land', dims: { w: 24, h: 4, d: 20 }, frac: 1.4, fit: false, center: true, tf: { wide: 0.45, close: 0.5, low: 0.34, high: 0.58 }, eye: { wide: 2.6, close: 2.4, low: 1.6, high: 9 }, pre: (c, p, pl) => { pl.noPath = true; pl.band = [0, pl.Z + 40]; }, build: pipelineItems }, { cam: { wide: 2.1, close: 2.0, low: 1.2 }, g: { vest: true } }),
  'handel:gueterzug': withFore({ own: true, fam: 'land', dims: { w: 34, h: 6, d: 10 }, frac: 1.45, fit: false, center: true, tf: { wide: 0.45, close: 0.5, low: 0.34, high: 0.58 }, eye: { wide: 2.4, close: 2.2, low: 1.5, high: 10 }, pre: (c, p, pl) => { pl.noPath = true; pl.band = [0, pl.Z + 12]; }, build: freightItems }, { cam: { wide: 2.2, close: 2.0, low: 1.3 }, g: { mood: 'zeigen' } }),
  'verkehr:viadukt': withFore({ own: true, fam: 'land', dims: { w: 90, h: 30, d: 8 }, frac: 1.3, fit: false, center: true, tf: { wide: 0.3, close: 0.34, low: 0.22, high: 0.42 }, eye: { wide: 3, close: 2.6, low: 1.6, high: 12 }, pre: viaductGround, build: viaductItems }, { cam: { wide: 2.2, close: 2.0, low: 1.3 }, g: { mood: 'zeigen' } }),
  'verkehr:bahnhof': withFore({ own: true, fam: 'stadt', dims: { w: 40, h: 8, d: 14 }, frac: 1.4, fit: false, center: true, tf: { wide: 0.45, close: 0.5, low: 0.36, high: 0.6 }, eye: { wide: 2.45, close: 2.4, low: 1.7, high: 8 }, pre: (c, p, pl) => { pl.noPlaza = true; pl.noFlags = true; pl.noTrees = true; pl.hw = Math.max(pl.hw, halfW(c, pl.Z + 24, 1.3) + 8); pl.dims = { ...pl.dims, h: 30 }; }, build: stationItems }, { cam: { wide: 2.3, close: 2.2, low: 1.6 }, g: (c, p, pl) => ({ Y: c.ground(pl.X, 3), office: true }) }),
  'verkehr:tram': { ...STREET('tram'), own: true },
  'handel:lkw': withFore(OWN_M['handel:lkw'], { frac: 1.2, eye: null, cam: { wide: 2.5, close: 2.3, low: 1.5, high: 14 }, g: { vest: true } }),
  'handel:frachtflug': withFore(OWN_M['handel:frachtflug'], { cam: { wide: 2.4, close: 2.2, low: 1.4 }, g: { vest: true } }),
  'wetter:gewitter': withFore({ dims: { w: 12, h: 7, d: 8 }, frac: 0.6, fit: false, tf: { wide: 0.3, close: 0.34, low: 0.2, high: 0.4 }, eye: { wide: 2.2, close: 2, low: 1.5, high: 7 }, pre: (c, p, pl) => { pl.noPath = true; }, build: stormItems }, { cam: { wide: 1.9, close: 1.8, low: 1.2 }, g: { mood: 'schauen' } }),
  'wetter:regenbogen': withFore({ dims: { w: 5, h: 1.8, d: 2 }, frac: 0.6, fit: false, tf: { wide: 0.45, close: 0.5, low: 0.32, high: 0.55 }, pre: (c, p, pl) => { pl.noPath = true; }, build: rainbowItems }, { cam: { wide: 1.8, close: 1.7, low: 1.1 }, g: { mood: 'zeigen' } }),
  'firmen:campus': withFore({ dims: { w: 54, h: 15, d: 24 }, frac: 1.9, fit: false, center: true, tf: { wide: 0.32, close: 0.36, low: 0.22, high: 0.46 }, eye: { wide: 2.4, close: 2.2, low: 1.6, high: 9 }, pre: (c, p, pl) => { pl.noPlaza = true; pl.noPath = true; pl.noTrees = true; }, build: campusItems }, { cam: { wide: 2.0, close: 1.9, low: 1.2 }, g: { office: true } }),
  'politik:parlament': withFore({ dims: { w: 66, h: 34, d: 22 }, frac: 1.9, fit: false, center: true, tf: { wide: 0.5, close: 0.55, low: 0.36, high: 0.62 }, eye: { wide: 3, close: 3, low: 1.8, high: 12 }, pre: (c, p, pl) => { pl.noPlaza = true; pl.noFlags = true; pl.noTrees = true; pl.noProps = true; }, build: parliamentItems }, { cam: { wide: 2.3, close: 2.2, low: 1.4 } }),
  'verkehr:bushaltestelle': STREET('strasse'),
  'politik:wahlurne': STREET('wahl', 24),
  'generic:zeitungsstapel': SHOP('kiosk'),
  'generic:globus': SHOP('reise'),
  'gesundheit:apotheke': SHOP('apo'),
  'konsum:ladenzeile': STREET('laden'),
  'konsum:tueten': STREET('laden'),
  'konsum:kaufhaus': STREET('kaufhaus', 34),
  'konsum:cafe': SHOP('cafe'),
  'boerse:stier': { ...BOERSE, build: (c, p, pl, r, sc) => boerseItems(c, p, pl, r, sc, 'stier') },
  'boerse:baer': { ...BOERSE, build: (c, p, pl, r, sc) => boerseItems(c, p, pl, r, sc, 'baer') },
  'boerse:glocke': { ...BOERSE, build: ipoItems },
  'boerse:muenzen': STREET('bank'),
  'wetter:windhose': { dims: { w: 9, h: 3, d: 6 }, frac: 0.55, fit: false, tf: { wide: 0.5, close: 0.55, low: 0.36, high: 0.6 }, eye: { wide: 1.7, close: 1.7, low: 1.3, high: 6 }, build: tornadoItems },
  'gesundheit:klinik': { fam: 'stadt', dims: { w: 50, h: 33, d: 14 }, frac: 1.2, fitK: 1.0, center: true, tf: { wide: 0.42, close: 0.46, low: 0.3, high: 0.55 }, eye: { high: 14 }, pre: hospitalGround, build: (c, p, pl, r, sc) => hospitalItems(c, p, pl, r, sc, 'klinik') },
  'gesundheit:rettungswagen': { fam: 'stadt', dims: { w: 50, h: 33, d: 14 }, frac: 1.25, fitK: 1.0, center: true, tf: { wide: 0.42, close: 0.44, low: 0.3, high: 0.55 }, eye: { high: 14 }, pre: hospitalGround, build: (c, p, pl, r, sc) => hospitalItems(c, p, pl, r, sc, 'rtw') },
  'gesundheit:pflegeheim': { fam: 'stadt', dims: { w: 34, h: 19, d: 14 }, frac: 1.1, fitK: 1.0, center: true, tf: { wide: 0.45, close: 0.5, low: 0.32, high: 0.58 }, eye: { high: 10 }, pre: hospitalGround, build: (c, p, pl, r, sc) => hospitalItems(c, p, pl, r, sc, 'pflege') },
  'agrar:weizen': { own: true, fam: 'land', dims: { w: 12, h: 5, d: 30 }, frac: 0.9, fit: false, tf: { wide: 0.5, close: 0.55, low: 0.38, high: 0.6 }, eye: { wide: 4.5, close: 4, low: 2.4, high: 9 }, pre: (c, p, pl) => { pl.noPath = true; pl.band = [0, 400]; }, build: harvestItems },
  'agrar:maehdrescher': { fam: 'land', dims: { w: 12, h: 5, d: 30 }, frac: 0.9, fit: false, tf: { wide: 0.5, close: 0.55, low: 0.38, high: 0.6 }, eye: { wide: 4.5, close: 4, low: 2.4, high: 9 }, pre: (c, p, pl) => { pl.noPath = true; pl.band = [0, 400]; }, build: harvestItems },
  'bau:rohbau': { fam: 'stadt', dims: { w: 46, h: 40, d: 16 }, frac: 1.3, fit: false, center: true, tf: { wide: 0.42, close: 0.46, low: 0.3, high: 0.55 }, eye: { high: 14 }, pre: siteGround, build: (c, p, pl, r, sc) => siteItems(c, p, pl, r, sc, 'rohbau') },
  'bau:geruest': { fam: 'stadt', dims: { w: 46, h: 42, d: 16 }, frac: 1.3, fit: false, center: true, tf: { wide: 0.42, close: 0.46, low: 0.3, high: 0.55 }, eye: { high: 14 }, pre: siteGround, build: (c, p, pl, r, sc) => siteItems(c, p, pl, r, sc, 'geruest') },
  'bau:bagger': { fam: 'stadt', dims: { w: 46, h: 30, d: 16 }, frac: 1.3, fit: false, center: true, tf: { wide: 0.42, close: 0.46, low: 0.3, high: 0.55 }, eye: { high: 14 }, pre: siteGround, build: (c, p, pl, r, sc) => siteItems(c, p, pl, r, sc, 'bagger') },
  'bau:ziegel': { fam: 'stadt', dims: { w: 46, h: 40, d: 16 }, frac: 1.3, fit: false, center: true, tf: { wide: 0.42, close: 0.46, low: 0.3, high: 0.55 }, eye: { high: 14 }, pre: siteGround, build: (c, p, pl, r, sc) => siteItems(c, p, pl, r, sc, 'rohbau') },
  'energie:windpark': { fam: 'land', dims: { w: 30, h: 168, d: 10 }, frac: 0.3, fitK: 1.05, center: false, tf: { wide: 0.12, close: 0.14, low: 0.08, high: 0.2 }, zMin: 250, zMax: 900, pre: (c, p, pl) => { pl.noPath = true; }, build: windparkItems },
  'energie:solar': { own: true, fam: 'land', dims: { w: 14, h: 4, d: 10 }, frac: 0.9, fit: false, center: true, tf: { wide: 0.55, close: 0.6, low: 0.4, high: 0.65 }, eye: { wide: 6, close: 5, low: 3, high: 12 }, pre: (c, p, pl) => { pl.noPath = true; pl.band = [0, 220]; }, build: solarItems },
  'handel:container': { own: true, fam: 'wasser', dims: { w: 60, h: 62, d: 22 }, frac: 0.95, fitK: 0.78, center: true, tf: { wide: 0.3, close: 0.34, low: 0.22, high: 0.42 }, eye: { wide: 9, close: 7, low: 4, high: 18 }, zMax: 160, pre: (c, p, pl) => { pl.basin = 110; pl.work = true; }, build: terminalItems },
};
export { LOWF };
