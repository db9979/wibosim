// Stufe 3: Körper mit Gelenk-Skelett. Eine Figur ist 100 Einheiten groß (Fuß 0, Scheitel 100); die Proportionen
// folgen dem Menschen (Kopf etwa 1/7,5 der Größe): Kinn 87, Schultergelenk 81,5, Ellbogen etwa 63, Taille 62,
// Hüftgelenk 52, Knie 28, Knöchel 5. Arme werden über zwei Knochen (Oberarm 19, Unterarm 16,5) zum Ziel der Hand
// geführt (zweigliedrige Rückwärtsrechnung, Ellbogen nach außen, unten oder oben); Glieder sind sich verjüngende
// Kapseln, die Ärmel folgen den Gliedern, Hände haben Daumen. Kleidung (Hemd, Bluse, Pullover, Sakko, Kittel,
// Reinraumanzug) folgt dem Rumpf mit Schultern, Taille und Hüfte; Hosen den Beinen. Ansicht von vorn oder von
// hinten; sitzend (Bezugspunkt = Sitzfläche), kniend, stehend oder gehend. Posen sind benannte Gelenkziele (POSE),
// die Räume wählen sie nach Regeln (Stimmung, Nachbarn verschieden), nicht zufällig.
// Zeichenfolge: Beine, Arme hinter dem Rumpf, Rumpf, Arme vor dem Rumpf, Hals und Kopf, Arme vor dem Kopf.
// Stühle (Bürostuhl, Konferenzstuhl, Saalsitz) passen zur Sitzfläche und verdecken den Rücken richtig.
import { lighten, darken, n, P, R, C, E, O } from './core.js';

/** Rundung: große Figuren auf eine Nachkommastelle, kleinere ganzzahlig (spart Platz) */
let F = n;
const setRound = (h) => { F = h > 480 ? n : Math.round; };
import { head3, headStyle } from './kopf.js';
import { relPath } from './pfad.js';
export { relPath };

export const UA = 19, FA = 16.5, SH = 9.6, SY = 81.5, HIP = 52;
/** ab dieser Körpergröße (px) Falten und Stofflicht */
const FOLD = 200;

/** Zahlenfolge für Pfade: ohne Leerzeichen vor Minuszeichen (kürzer, gleichbedeutend) */
const J = (...v) => v.join(' ').replace(/ -/g, '-');
/** sich verjüngende Kapsel von (x1, y1, Radius r1) nach (x2, y2, r2) als Pfad (relativ, kurz) */
export function capsule(x1, y1, r1, x2, y2, r2) {
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 0.001, nx = -dy / L, ny = dx / L;
  const a = [F(x1 + nx * r1), F(y1 + ny * r1)], b = [F(x2 + nx * r2), F(y2 + ny * r2)], c = [F(x2 - nx * r2), F(y2 - ny * r2)], d = [F(x1 - nx * r1), F(y1 - ny * r1)];
  const D = (p, q) => J(F(q[0] - p[0]), F(q[1] - p[1]));
  return `M${J(...a)}l${D(a, b)}a${J(F(r2), F(r2))} 0 0 0 ${D(b, c)}l${D(c, d)}a${J(F(r1), F(r1))} 0 0 0 ${D(d, a)}z`;
}

/** Ellbogen für Schulter S, Handgelenk W (Einheiten, y nach oben), Knochenlängen a, b; Hinweis el: out|down|up */
export function solve(S, W, a, b, el, side) {
  let dx = W[0] - S[0], dy = W[1] - S[1], d = Math.hypot(dx, dy);
  const max = (a + b) * 0.995, min = Math.abs(a - b) + 0.5;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; }
  if (d < min) { const k = min / (d || 1); dx *= k; dy *= k; d = min; }
  const w = [S[0] + dx, S[1] + dy];
  const t = (a * a - b * b + d * d) / (2 * d);
  let hgt = Math.sqrt(Math.max(0, a * a - t * t));
  // gehobener Arm: Ellbogen nur leicht gebeugt (sonst spitzer Knick wie ">"; der Oberarm wirkt dann etwas verkürzt)
  if (el === 'out' && W[1] > S[1] + 15) hgt = Math.min(hgt, 0.04 * d);
  const ux = dx / d, uy = dy / d, mx = S[0] + ux * t, my = S[1] + uy * t;
  const e1 = [mx - uy * hgt, my + ux * hgt], e2 = [mx + uy * hgt, my - ux * hgt];
  let e;
  if (el === 'down') e = e1[1] < e2[1] ? e1 : e2;
  else if (el === 'up') e = e1[1] > e2[1] ? e1 : e2;
  else e = e1[0] * side > e2[0] * side ? e1 : e2;
  return [e, w];
}

/**
 * Kamera gesenkt? Die Hand an der Kamera liegt unter Augenhöhe (am Auge: Handgelenk bei 90 bzw. 93,5 Einheiten; vor
 * der Brust etwa 72): dann sitzt die Kamera in den Händen, und es blitzt nicht.
 */
export const camLow = (a) => a.w[1] < 88;

/** Haltungen: Arm-Ziele (Handgelenk, Einheiten im Stehrahmen), Ellbogen, Ebene, Gegenstand. m = führende Seite (±1) */
export function POSE(name, m = 1, view = 'front') {
  const p = poseOf(name, m, view);
  // von hinten: Hände vor dem Körper (Ebene 'back') sind verdeckt – keine Hand, die seitlich hervorschaut
  if (view === 'back') p.arms = p.arms.map((a) => (a.layer === 'back' && !a.hold ? { ...a, hold: 'tuck' } : a));
  return p;
}
function poseOf(name, m, view) {
  const A = (u, v, o = {}) => ({ w: [u, v], el: 'out', layer: 'mid', k1: 1, k2: 1, ...o });
  const hide = view === 'back' ? 'back' : 'mid';   // Hände vor dem Körper: von hinten verdeckt
  const flip = (a) => ({ ...a, w: [-a.w[0], a.w[1]], ...(a.e ? { e: [-a.e[0], a.e[1]] } : {}) });
  const pair = (a, b) => (m > 0 ? [a, b] : [flip(b), flip(a)]);
  const mir = (a) => (m > 0 ? a : flip(a));
  switch (name) {
    case 'haengen': return { arms: [A(-11.4, 46.5), A(11.4, 46.5)] };
    case 'gefaltet': return view === 'back'
      // von hinten: gefaltete Hände vor dem Bauch verdeckt, Unterarme enden unter der Jacke
      ? { arms: [A(-2.4, 55, { layer: 'back', k2: 0.85 }), A(2.4, 55.5, { layer: 'back', k2: 0.85 })] }
      : { arms: [A(-1.6, 50, { layer: hide, k2: 0.85 }), A(1.6, 50.5, { layer: hide, k2: 0.85 })] };
    case 'huefte': return { arms: [A(-10.6, 55, { k2: 0.8 }), A(10.6, 55, { k2: 0.8 })] };
    case 'huefte1': return { arms: pair(A(-11.4, 46.5), A(10.6, 55, { k2: 0.8 })) };
    // Hände in den Hosentaschen (beide bzw. eine): Unterarm endet an der Hüfte
    case 'tasche': return { arms: [A(-10.2, 51, { hold: 'pocket', k2: 0.8 }), A(10.2, 51, { hold: 'pocket', k2: 0.8 })] };
    case 'tasche1': return { arms: pair(A(-11.4, 46.5), A(10.2, 51, { hold: 'pocket', k2: 0.8 })) };
    case 'verschraenkt': return view === 'back'
      // von hinten: Oberarme hängen seitlich am Rücken, Ellbogen in Taillenhöhe etwas abgespreizt, die Unterarme gehen
      // nach vorn (stark verkürzt), Hände unter den Oberarmen verdeckt
      ? { arms: [A(-9.4, 65, { e: [-12.3, 62.5], layer: 'mid', hold: 'tuck' }), A(9.4, 65.5, { e: [12.3, 63], layer: 'mid', hold: 'tuck' })] }
      : { arms: [A(5.2, 67.5, { layer: 'mid', k1: 0.9, k2: 0.75, el: 'down', hold: 'tuck' }), A(-5.2, 66, { layer: 'mid', k1: 0.9, k2: 0.75, el: 'down', hold: 'tuck' })] };
    case 'gehen': return { arms: [A(-11, 48 + 2.5 * m), A(11, 48 - 2.5 * m)], walk: true };
    case 'tippen': return { arms: [A(-6.5, 66, { layer: hide, k1: 0.82, k2: 0.32, el: 'down' }), A(6.5, 66, { layer: hide, k1: 0.82, k2: 0.32, el: 'down' })] };
    case 'maus': return { arms: pair(A(-6.5, 66, { layer: hide, k1: 0.82, k2: 0.32, el: 'down' }), A(12.5, 65, { layer: hide, k1: 0.8, k2: 0.35, el: 'down' })) };
    case 'telefon': return { arms: pair(A(-6.5, 66, { layer: hide, k1: 0.82, k2: 0.32, el: 'down' }), A(8.6, 86, { e: [14, 69], layer: view === 'back' ? 'back' : 'top', hold: 'handset' })) };
    case 'kopf': return { arms: [A(-6.2, 95.5, { layer: 'top', k2: 0.9 }), A(6.2, 95.5, { layer: 'top', k2: 0.9 })] };
    case 'stirn': return { arms: pair(A(-11.4, 47), A(4.6, 92.5, { e: [16.5, 74], layer: view === 'back' ? 'back' : 'top' })) };
    case 'zurueck': return view === 'back'
      // Hände hinter dem Kopf verschränkt: von hinten treffen sie sich mittig am Hinterkopf
      ? { arms: [A(-2, 95, { layer: 'top', k2: 0.9 }), A(2, 95.4, { layer: 'top', k2: 0.9 })], lean: 0, sink: 2.5 }
      : { arms: [A(-4.2, 95.5, { layer: 'back', k2: 0.9 }), A(4.2, 95.5, { layer: 'back', k2: 0.9 })], lean: 0, sink: 2.5 };
    case 'handy': return { arms: pair(A(-11.4, 47), A(9, 114, { hold: 'phone', el: 'out', k1: 0.95 })) };
    case 'handy2': return { arms: pair(A(-11.4, 47), A(11.5, 103, { e: [15.5, 87.5], hold: 'phone' })) };   // Oberarm nach vorn (verkürzt), Unterarm hoch
    case 'zeigen': return { arms: pair(A(-11.4, 47), A(27, 95, { hold: 'point', el: 'down' })) };
    case 'zeigen-sitz': if (view === 'back') return { arms: pair(A(-6.5, 66, { layer: 'back', k1: 0.82, k2: 0.32, el: 'down' }), A(11.5, 99, { e: [13, 88], hold: 'point' })) };   // nach vorn gestreckt, von hinten verkürzt
      return { arms: pair(A(-6.5, 66, { layer: hide, k1: 0.82, k2: 0.32, el: 'down' }), A(14, 98, { hold: 'point', el: 'down', k2: 0.8 })) };
    case 'melden': return { arms: pair(A(-11.4, 47), A(10.5, 118, { hold: 'open', el: 'out' })) };
    case 'jubel': return { arms: [A(-15, 116, { hold: 'fist' }), A(15, 116, { hold: 'fist' })] };
    case 'faust': return { arms: pair(A(-11.4, 47), A(12, 114, { hold: 'fist' })) };
    case 'notiz': return { arms: pair(A(-2.5, 64, { layer: hide, k2: 0.55, el: 'down', hold: 'pad' }), A(2.5, 66.5, { layer: hide, k2: 0.5, el: 'down', hold: 'pen' })) };
    case 'foto': return view === 'back'
      // von hinten: Unterarme und Kamera vor dem Gesicht, vom Kopf verdeckt; Ellbogen seitlich abgespreizt
      // von hinten: Ellbogen hoch und seitlich abgewinkelt, Hände auf Ohrhöhe an den Enden der Kamera
      ? { arms: [A(-8.4, 93.5, { e: [-17.5, 85], layer: 'mid', k2: 0.5, hold: 'camera' }), A(8.4, 93.5, { e: [17.5, 85], layer: 'mid', k2: 0.5 })] }
      : { arms: [A(-6.2, 90, { layer: 'top', k2: 0.55, el: 'down', hold: 'camera' }), A(6.2, 90, { layer: 'top', k2: 0.55, el: 'down' })] };
    case 'stativ': return { arms: pair(A(-11.4, 47), A(11.8, 64, { k1: 0.92, k2: 0.45, el: 'down', layer: hide })) };   // Hand vorn am Schwenkarm
    case 'arbeit': return { arms: [A(-6, 54, { layer: hide, k1: 0.85, k2: 0.5, el: 'down' }), A(6, 54, { layer: hide, k1: 0.85, k2: 0.5, el: 'down' })] };
    case 'pipette': return { arms: pair(A(-6, 54, { layer: hide, k1: 0.85, k2: 0.5, el: 'down' }), A(4, 70, { layer: hide, k2: 0.55, el: 'down', hold: 'pipette' })) };
    case 'kolben': return { arms: pair(A(-6, 54, { layer: hide, k1: 0.85, k2: 0.5, el: 'down' }), A(13, 101, { hold: 'flask', el: 'out' })) };
    case 'schieber': return { arms: [A(-7.5, 64, { layer: hide, k2: 0.6, el: 'down' }), A(7.5, 64, { layer: hide, k2: 0.6, el: 'down' })] };
    case 'pult': return { arms: [A(-10.5, 61, { layer: hide, k2: 0.6, el: 'down' }), A(10.5, 61, { layer: hide, k2: 0.6, el: 'down' })] };
    case 'geste': return { arms: pair(A(-10.5, 61, { layer: hide, k2: 0.6, el: 'down' }), A(17, 83, { el: 'down', hold: 'open' })) };
    case 'tisch': return { arms: [A(-7.5, 63, { layer: hide, k1: 0.85, k2: 0.45, el: 'down' }), A(7.5, 63, { layer: hide, k1: 0.85, k2: 0.45, el: 'down' })] };
    case 'kinn': return { arms: pair(A(-7.5, 63, { layer: hide, k1: 0.85, k2: 0.45, el: 'down' }), A(3, 84, { e: [9, 65], layer: view === 'back' ? 'back' : 'top' })) };
    case 'kasten': return { arms: [A(-6, 55, { layer: hide, k1: 0.85, k2: 0.5, el: 'down' }), A(5, 56, { layer: hide, k1: 0.85, k2: 0.5, el: 'down' })] };
    default: return { arms: [mir(A(-11.4, 46.5)), mir(A(11.4, 46.5))] };
  }
}

/** Kennzahlen einer Figur aus ihrem Schlüssel (Frisur, Bart, Bau, Standbein, Kopfneigung), ohne Zufall der Szene */
/** Ruhehaltung aus dem Figurenschlüssel (var): 35 % hängend, 20 % beide Hände in den Taschen, 20 % eine, 10 % gefaltet, 15 % eine Hand an der Hüfte */
export function restPose(v) { v %= 20; return v < 7 ? 'haengen' : v < 11 ? 'tasche' : v < 15 ? 'tasche1' : v < 17 ? 'gefaltet' : 'huefte1'; }
export function figKey(x, y, o) {
  const hk = headStyle(`${F(x)}|${F(y)}|${o.skin}|${o.hair}`);
  if (o.style) { hk.style = o.style; hk.grey = o.grey; }
  if (o.fem != null) hk.fem = o.fem;
  return hk;
}
const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
/** Breite je Höhe v (Bau: Schultern, Taille, Hüfte) */
function widthOf(hk) {
  const sK = hk.fem ? 0.9 : 1 + (hk.var % 7) * 0.012, wK = (hk.fem ? 0.93 : 1) + (hk.var > 82 ? 0.09 : 0), hK = hk.fem ? 1.07 : 1 + (hk.var > 82 ? 0.05 : 0);
  return (v) => (v < 40 ? 1 : v < 50 ? lerp(1, hK, (v - 40) / 10) : v < 62 ? lerp(hK, wK, (v - 50) / 12) : v < 76 ? lerp(wK, sK, (v - 62) / 14) : v < 86 ? sK : lerp(sK, 1, (v - 86) / 2));
}
/**
 * Lage der Gelenke im Bild (Einheiten): Breite nach Bau, Vorbeugen (lean), Sinken (sink), Kontrapost (Standbein ws:
 * Becken zur Standbeinseite verschoben und dort höher, Schultern gegengleich geneigt).
 */
function geom(hk, ws, lean, H0, sink) {
  const kw = widthOf(hk);
  const L = (v) => lean * Math.max(0, Math.min(1.6, (v - HIP) / 30));
  const sh = (v) => ws * (v < 50 ? 1.4 * Math.max(0, v) / 50 : lerp(1.4, 0.5, (v - 50) / 30));
  const tl = (v) => ws * (v < 40 ? 0 : v < 54 ? 0.11 * (v - 40) / 14 : v < 72 ? lerp(0.11, -0.07, (v - 54) / 18) : v < 88 ? -0.07 : lerp(-0.07, 0, (v - 88) / 3));
  return {
    x: (u, v) => u * kw(v) + L(v) + (ws ? sh(v) : 0),
    y: (u, v) => v + H0 - (v > HIP ? sink : 0) + (ws ? tl(v) * u : 0),
    kw,
  };
}

/**
 * Körper an Bildpunkt (x, y) mit Körpergröße h px. o: { view: 'front' | 'back', seat (y = Sitzfläche), kneel, pose
 * (Name oder {arms}), m (führende Seite), lean, dir, top (Oberteil-Farbe), kind (hemd | bluse | pulli | sakko |
 * kittel | suit | jacke), under (Hemd unter Sakko/Kittel), tie, pants, shoes, skin, hair, style, grey, headset,
 * glasses, glove, cap, vest, scarf, lit, rim, step (0…1), legs: false (Beine weglassen, z. B. hinter dem Tisch), maxLod
 * (Detailstufe begrenzen, wenn der Körper größtenteils verdeckt ist),
 * onHead(cx, cy, rad, svg) }
 */
export function body(c, x, y, h, o) {
  const t = bodyRaw(c, x, y, h, o).replace(/ d="([^"]*)"/g, (m, d) => ` d="${relPath(d)}"`);
  // Prüfmodus (renderV3 mit o.mark): jede Figur als markierte Gruppe, damit Tests Transparenz und Verdeckung prüfen können
  if (c.markFig && t) { c.markFig.push([x, y, h]); return `<g data-fig="">${t}</g>`; }
  return t;
}
function bodyRaw(c, x, y, h, o) {
  setRound(h);
  const s = h / 100;
  if (h < 2.5) return '';
  const lod = Math.min(o.maxLod ?? 2, h < 16 ? 0 : h < 120 || (c.lite && h < 420) ? 1 : 2);
  const back = o.view === 'back', lit = o.lit ?? c.side ?? 1, m = o.m ?? 1;
  // Stehende ohne bestimmte Haltung: nicht alle gleich – aus dem Schlüssel der Figur Hände hängend, in den Taschen
  // (beide oder eine), vorn gefaltet oder eine Hand an der Hüfte
  let pn = o.pose ?? 'haengen';
  if (pn === 'haengen' && !o.seat && !o.kneel) pn = restPose(figKey(x, y, o).var);
  const pz = typeof o.pose === 'object' && o.pose ? o.pose : POSE(pn, m, back ? 'back' : 'front');
  const H0 = o.seat ? -50 : o.kneel ? -21 : 0;
  const lean = (o.lean ?? pz.lean ?? 0), sink = (o.sink ?? pz.sink ?? 0);
  const hk = figKey(x, y, o);
  const walking = !!(pz.walk || o.walk) && !o.seat && !o.kneel;
  const ws = o.seat || o.kneel || walking ? 0 : o.stance ?? hk.stance;   // Standbein (Kontrapost)
  const g = geom(hk, ws, lean, H0, sink);
  const X = (u, v) => x + g.x(u, v) * s, Y = (v, u = 0) => y - g.y(u, v) * s;
  const pt = (u, v) => `${F(X(u, v))} ${F(Y(v, u))}`;
  // Faltenstrich: Bogen von (u0, v0) über (u1, v1) nach (u2, v2), relativ geschrieben (kurz)
  const fq = (u0, v0, u1, v1, u2, v2) => { const x0 = F(X(u0, v0)), y0 = F(Y(v0, u0)); return `M${J(x0, y0)}q${J(F(X(u1, v1) - x0), F(Y(v1, u1) - y0), F(X(u2, v2) - x0), F(Y(v2, u2) - y0))}`; };
  const top = o.top ?? '#4a5568', kind = o.kind ?? 'hemd', skin = o.skin, pants = o.pants ?? '#2e3440', shoes = o.shoes ?? '#1e1a18';
  const sleeve = kind === 'suit' || kind === 'kittel' ? top : top, hand = o.glove ?? skin;
  const longCoat = kind === 'kittel' || kind === 'suit';
  let legs = '', armsB = '', torso = '', armsM = '', head = '', armsT = '';
  // sitzend: hängende Hände ruhen auf den Oberschenkeln (von hinten verdeckt)
  let arms = o.seat ? pz.arms.map((a) => (a.w[1] < 56 && !a.e ? { ...a, w: [a.w[0] * 0.8, 57], k2: 0.6, el: 'down', layer: back ? 'back' : a.layer } : a)) : pz.arms;
  // Gehen: Arme gegengleich zu den Beinen; der vordere Arm schwingt vor den Körper (Hand etwas höher, zur Mitte), der
  // hintere hinter die Hüfte
  if (walking && pz.walk) {
    const st = ((o.step ?? 0.5) * 2 - 1) * (back ? -1 : 1), fs = st >= 0 ? 1 : -1, a = Math.abs(st);
    const fw = { w: [fs * (11 - 3 * a), 47 + 6 * a], el: 'out', layer: back ? 'back' : 'mid', k1: 1, k2: 1 }, bw = { w: [-fs * (11.6 + a), 47 + 3 * a], el: 'out', layer: back ? 'mid' : 'back', k1: 1, k2: 1 };
    arms = fs > 0 ? [bw, fw] : [fw, bw];
  }
  if (lod < 2) return bodyLite(c, x, y, s, o, { back, lit, m, X, Y, arms, kind, top, skin, pants, shoes, hand, lod, H0, ws, walking, hk });
  // ------------------------------------------------ Beine
  if (o.legs !== false) {
    const pc = longCoat && kind === 'suit' ? top : pants, pd = darken(pc, 0.14);
    const leg = (hx, hy, kx, ky, ax, ay, col, sole, tx = 0, heel = 0) => {
      let t = P(capsule(X(hx, hy), Y(hy, hx), 4.7 * s, X(kx, ky), Y(ky), 3.7 * s) + capsule(X(kx, ky), Y(ky), 3.6 * s, X(ax, ay), Y(ay), 2.6 * s), col);
      if (lod > 0) t += sole ? E(X(ax, ay), Y(ay) + 0.6 * s, 2.9 * s, 1.6 * s, darken(shoes, 0.2)) : shoe(ax, ay, tx, heel);
      // Hose: Falten unter dem Schritt, am Knie und über dem Schuh (Stoff staucht sich)
      if (lod === 2 && h >= FOLD && !sole) {
        const sd = hx < 0 ? -1 : 1;
        folds += fq(sd * 1.2, 47.5, sd * 2.6, 44, sd * 3.4, 40.5) + fq(kx - 2, ky + 1.2, kx, ky + 0.2, kx + 2, ky + 1.2) + (h >= 280 ? fq(ax - 2.4, ay + 3.4, ax, ay + 4.4, ax + 2.4, ay + 3.4) : '');
      }
      return t;
    };
    // Schuh von vorn: Kappe zur Kamera (tiefer im Bild), Spitze nach außen bzw. zur Blickseite; Sohle; Glanz auf der Kappe
    const shoe = (ax, ay, tx, heel) => {
      const ty = ay - 3.2 + heel, x0 = X(ax, ay - 0.6), y0 = Y(ay - 0.6), x1 = X(ax + tx * 2.4, ty), y1 = Y(ty);
      let t = P(capsule(x0, y0, 2.45 * s, x1, y1, (heel ? 2.2 : 2.65) * s), shoes);
      if (h >= 300) t += `<path d="M${F(x1 - 2.5 * s)} ${F(y1 + 1.6 * s)}Q${F(x1)} ${F(y1 + 2.9 * s)} ${F(x1 + 2.5 * s)} ${F(y1 + 1.6 * s)}" fill="none" stroke="${lighten(shoes, 0.12)}" stroke-width="${F(0.5 * s)}"/>` + E(x1 + lit * 0.7 * s, y1 - 0.5 * s, 1.3 * s, 0.7 * s, '#fff', ' opacity=".18"');
      return t;
    };
    let folds = '';
    if (o.seat && !back) {
      // sitzend von vorn: Oberschenkel zur Kamera (verkürzt), Unterschenkel senkrecht bis zum Boden (Sitz 26 über Boden)
      legs += P(capsule(X(-4.4, 52), Y(52), 5 * s, X(-5.4, 47), Y(47), 4.4 * s) + capsule(X(4.4, 52), Y(52), 5 * s, X(5.4, 47), Y(47), 4.4 * s), pants);
      legs += P(capsule(X(-5.6, 47), Y(47), 3.6 * s, X(-6, 27.5), Y(27.5), 2.6 * s) + capsule(X(5.6, 47), Y(47), 3.6 * s, X(6, 27.5), Y(27.5), 2.6 * s), pd);
      if (lod > 0) legs += E(X(-6.4, 26), Y(26), 3.4 * s, 2 * s, shoes) + E(X(6.4, 26), Y(26), 3.4 * s, 2 * s, shoes);
    } else if (o.seat) {
      // von hinten verdeckt Stuhl bzw. Sitz die Beine
    } else if (o.kneel) {
      // kniend (von hinten bzw. vorn): ein Knie am Boden, das andere Bein aufgestellt
      const k = m;
      legs += leg(-4.4 * k, 52, -5 * k, 25.5, -5.5 * k, 21, pd, back);
      legs += leg(4.4 * k, 52, 5.5 * k, 44, 5.8 * k, 21.5, pc, false);
    } else {
      const dd = (o.dir ?? 1) * (o.t3 ?? 0.15) * 0.8;   // Fußspitzen zur Blickseite
      if (walking) {
        // Gehen auf die Kamera zu: vorderes Bein gestreckt, Fuß tiefer im Bild (näher); hinteres Bein mit gebeugtem
        // Knie, Ferse gehoben (Schuh steiler, höher im Bild)
        const st = ((o.step ?? 0.5) * 2 - 1) * (back ? -1 : 1), fwd = st >= 0 ? -1 : 1, a = Math.abs(st);
        for (const sd of [-1, 1]) {
          const front = sd === fwd, col = sd < 0 ? pd : pc;
          const ay = front ? 5 - 3.2 * a : 5 + 2.6 * a, ky = front ? 28 - 1.2 * a : 28 + 2.2 * a;
          legs += leg(sd * 4.3, 51, sd * (front ? 4.6 : 3.6), ky, sd * (front ? 4.4 : 3.9), ay, col, false, front ? sd * 0.3 + dd : dd * 0.5, front ? 0 : 1.6 * a);
          if (!front && c.moves && h > 40) c.moves.push([X(sd * 3.9, ay), Y(ay - 2), 4.5 * s, 0, 2.2 * s * a]);
        }
      } else if (ws) {
        // Kontrapost: Standbein gestreckt unter dem Becken, Spielbein mit lockerem Knie etwas seitlich und vorn
        legs += leg(ws * 4.3, 51, ws * 3.9, 28, ws * 3.3, 5, ws < 0 ? pd : pc, false, ws * 0.35 + dd);
        legs += leg(-ws * 4.3, 51, -ws * 4.4, 27.4, -ws * 6.6, 4, ws < 0 ? pc : pd, false, -ws * 0.55 + dd);
      } else {
        legs += leg(-4.3, 51, -4.7, 28, -4.7, 5, pd, false, -0.35 + dd);
        legs += leg(4.3, 51, 4.7, 28, 4.7, 5, pc, false, 0.35 + dd);
      }
      // Becken (Hose) zwischen den Hüften
      legs += P(`M${pt(-8.6, 54)}L${pt(8.6, 54)}L${pt(8.2, 46)}Q${pt(0, 43)} ${pt(-8.2, 46)}z`, pc);
      if (folds) legs += `<path d="${folds}" fill="none" stroke="${darken(pc, 0.32)}" stroke-width="${F(0.55 * s)}" stroke-linecap="round" opacity=".5"/>`;
    }
  }
  // ------------------------------------------------ Rumpf
  const hem = kind === 'kittel' || kind === 'suit' ? (o.seat ? 47 : 29) : kind === 'sakko' || kind === 'jacke' ? 47 : 51.5;
  const hw = longCoat ? (o.seat ? 9.6 : 10.6) : 8.8;
  const lt = lighten(top, 0.12), dk = darken(top, 0.16);
  const fill = `url(#${c.def(`kg${top}${lit}`, (id) => `<linearGradient id="${id}"><stop offset="0" stop-color="${lit > 0 ? dk : lt}"/><stop offset=".55" stop-color="${top}"/><stop offset="1" stop-color="${lit > 0 ? lt : dk}"/></linearGradient>`)})`;
  const tp = `M${pt(-3.2, 85)}Q${pt(-6.6, 84.8)} ${pt(-10, 83)}Q${pt(-12.7, 81.8)} ${pt(-12.2, 76.5)}L${pt(-10.4, 71.5)}Q${pt(-9.6, 66.5)} ${pt(-7.9, 62)}Q${pt(-8.3, 57)} ${pt(-hw, hem + 3)}L${pt(-hw, hem)}L${pt(hw, hem)}L${pt(hw, hem + 3)}Q${pt(8.3, 57)} ${pt(7.9, 62)}Q${pt(9.6, 66.5)} ${pt(10.4, 71.5)}L${pt(12.2, 76.5)}Q${pt(12.7, 81.8)} ${pt(10, 83)}Q${pt(6.6, 84.8)} ${pt(3.2, 85)}z`;
  torso += P(tp, fill);
  if (lod > 0 && kind !== 'kittel' && kind !== 'suit' && hem > 50 && !(o.seat && back)) torso += P(`M${pt(-8.7, 53)}L${pt(8.7, 53)}L${pt(8.7, 51.4)}L${pt(-8.7, 51.4)}z`, darken(pants, 0.25));
  if (o.vest) torso += P(`M${pt(-8.4, 79)}L${pt(-8.2, 52)}L${pt(8.2, 52)}L${pt(8.4, 79)}Q${pt(0, 76)} ${pt(-8.4, 79)}z`, o.vest) + (lod === 2 ? P(`M${pt(-8.3, 62)}L${pt(8.3, 62)}L${pt(8.3, 60.5)}L${pt(-8.3, 60.5)}zM${pt(-8.3, 70)}L${pt(8.3, 70)}L${pt(8.3, 68.5)}L${pt(-8.3, 68.5)}z`, '#f4f4ec', O(0.85)) : '');
  if (lod === 2) {
    const ln = (d, col, w, ex = '') => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${F(w * s)}"${ex}/>`;
    if (back) {
      // Rücken: Mittelnaht bzw. Passe, Schulterblatt-Falten
      // Rücken eindeutig als Rücken: Kittel mit Rückengurt, Sakko mit Rückennaht ab der Taille, Hemd mit nach oben
      // gewölbter Passe (keine Linie, die wie eine Knopfleiste oder ein Ausschnitt wirkt)
      if (kind === 'kittel') torso += P(`M${pt(-5.5, 61.5)}L${pt(5.5, 61.5)}L${pt(5.5, 59.3)}L${pt(-5.5, 59.3)}z`, darken(top, 0.1)) + (h >= 200 ? C(X(-4.5, 60.4), Y(60.4), 0.55 * s, darken(top, 0.3)) + C(X(4.5, 60.4), Y(60.4), 0.55 * s, darken(top, 0.3)) : '');
      else if (h < 200) { /* Nähte erst bei großen Figuren */ } else if (kind === 'sakko' || kind === 'jacke') torso += ln(`M${pt(0, 66)}L${pt(0, hem + 0.5)}`, darken(top, 0.3), 0.6, ' opacity=".6"');
      else torso += ln(`M${pt(-9.5, 77.5)}Q${pt(0, 80.5)} ${pt(9.5, 77.5)}`, darken(top, 0.25), 0.6, ' opacity=".5"');
      if (h > 300) torso += ln(`M${pt(-6, 74)}Q${pt(-4, 68)} ${pt(-5.5, 63)}M${pt(6, 74)}Q${pt(4, 68)} ${pt(5.5, 63)}`, darken(top, 0.2), 0.5, ' opacity=".4"');
      // Kragen hinten
      torso += P(`M${pt(-3.6, 85.2)}Q${pt(0, 86.4)} ${pt(3.6, 85.2)}L${pt(3.2, 83.8)}Q${pt(0, 84.6)} ${pt(-3.2, 83.8)}z`, kind === 'sakko' ? darken(top, 0.2) : kind === 'hemd' || kind === 'bluse' ? lighten(top, 0.08) : darken(top, 0.12));
    } else {
      const und = o.under ?? '#f2f2ee';
      if (kind === 'sakko' || kind === 'kittel' || kind === 'jacke') {
        // offenes Oberteil: Hemd im V, Revers, Krawatte, Knöpfe
        const vb = kind === 'kittel' ? 70 : 66;
        torso += P(`M${pt(-3.4, 85)}L${pt(0, vb)}L${pt(3.4, 85)}z`, und);
        if (o.tie) torso += P(`M${pt(-0.9, 84.2)}L${pt(0.9, 84.2)}L${pt(1.4, vb + 1)}L${pt(0, vb - 0.8)}L${pt(-1.4, vb + 1)}z`, o.tie);
        torso += ln(`M${pt(-3.6, 85)}L${pt(-5.4, 78)}L${pt(-1.2, vb + 1.5)}M${pt(3.6, 85)}L${pt(5.4, 78)}L${pt(1.2, vb + 1.5)}`, darken(top, 0.32), 0.6);
        torso += ln(`M${pt(0, vb)}L${pt(0, hem + 0.5)}`, darken(top, 0.28), 0.5);
        if (kind === 'kittel') torso += ln(`M${pt(-8.2, 60)}h${F(4.5 * s)}M${pt(3.7, 60)}h${F(4.5 * s)}M${pt(3.8, 77)}h${F(3.4 * s)}`, darken(top, 0.22), 0.5);
        else torso += C(X(0.6, 60), Y(60), 0.5 * s, darken(top, 0.35)) + C(X(0.6, 55.5), Y(55.5), 0.5 * s, darken(top, 0.35));
      } else if (kind === 'hemd') {
        torso += P(`M${pt(-3.4, 85.2)}L${pt(-1.2, 81.6)}L${pt(0, 83.4)}L${pt(1.2, 81.6)}L${pt(3.4, 85.2)}z`, lighten(top, 0.14)) + ln(`M${pt(0, 83)}L${pt(0, 52)}`, darken(top, 0.22), 0.45);
        if (o.tie) torso += P(`M${pt(-0.8, 83.2)}L${pt(0.8, 83.2)}L${pt(1.3, 63)}L${pt(0, 61.6)}L${pt(-1.3, 63)}z`, o.tie);
      } else if (kind === 'bluse' || kind === 'pulli') {
        torso += P(`M${pt(-3.6, 85.1)}Q${pt(0, 81.4)} ${pt(3.6, 85.1)}z`, kind === 'pulli' ? darken(top, 0.18) : darken(skin, 0.08));
      }
    }
    // Stoff: Zugfalten von der Achsel zur Taille, Stauchfalten an der Taille bzw. am Knopf, Licht auf Brust und Schulter
    if (h >= FOLD && kind !== 'suit') {
      let fd = '';
      for (const sd of [-1, 1]) fd += fq(sd * 10.2, 76, sd * 7.6, 71, sd * 5.4, 65.5);
      if (kind === 'sakko' || kind === 'jacke') fd += back ? fq(-4, 70, 0, 72, 4, 70) : `M${pt(-5, 63.5)}L${pt(0.4, 60)}L${pt(5, 64)}`;
      else if (hem > 50) fd += fq(-6.5, 55.5, -3, 54.5, 0, 55.5) + fq(0, 55.5, 3, 54.5, 6, 55.5);
      else fd += fq(-3, 40, -2, 34, -3, 30) + fq(4, 41, 3.4, 35, 4.2, 30);
      torso += ln(fd, darken(top, 0.3), 0.55, ' stroke-linecap="round" opacity=".5"');
      torso += ln(fq(lit * 3.6, 79, lit * 7, 77.6, lit * 9.8, 79) + fq(lit * 6.2, 74.5, lit * 7.4, 69, lit * 7.2, 64), lighten(top, 0.3), 1.1, ' stroke-linecap="round" opacity=".32"');
    }
    // Lichtkante auf der Lichtseite
    if (o.rim && (c.rimK ?? 0.5) > 0.05) torso += ln(`M${pt(lit * 12.1, 77)}L${pt(lit * 10.4, 71.5)}Q${pt(lit * 9.6, 66.5)} ${pt(lit * 7.9, 62)}`, o.rim, 0.9 + (c.rimK ?? 0) * 0.6, ` opacity="${Math.min(0.8, 0.3 + (c.rimK ?? 0.5) * 0.5).toFixed(2)}"`);
  }
  if (o.scarf && lod > 0) torso += P(`M${pt(-4.4, 86)}Q${pt(0, 83.5)} ${pt(4.4, 86)}L${pt(4.2, 82.5)}Q${pt(0, 80.5)} ${pt(-4.2, 82.5)}z`, o.scarf);
  // ------------------------------------------------ Arme
  const rimS = lod === 2 ? ` stroke="${darken(sleeve, 0.32)}" stroke-width="${F(0.9 * s)}"` : '';
  const wrist = {};   // Handgelenke im Bild je Seite (Kamera in den gesenkten Händen)
  const armOf = (a, side) => {
    // Schulter nach Bau und Neigung (Kontrapost), Handziel im Rahmen ohne Becken-Verschiebung (Gegenstände der Szenen
    // werden an derselben Stelle gezeichnet)
    const S = [side * SH * g.kw(SY), SY + g.y(side * SH, SY) - g.y(0, SY)];
    const [e, w] = a.e ? [a.e, a.w] : solve(S, a.w, UA * a.k1, FA * a.k2, a.el, side);
    const col = side === lit ? lighten(sleeve, 0.05) : darken(sleeve, 0.1);
    const XA = (u, v) => x + (u + (v > HIP ? lean * Math.max(0, Math.min(1.6, (v - HIP) / 30)) : 0)) * s, YA = (v) => y - (v + H0 - (v > HIP ? sink : 0)) * s;
    const sx = XA(S[0], S[1]), sy = YA(S[1]), ex = XA(e[0], e[1]), ey = YA(e[1]), wx = XA(w[0], w[1]), wy = YA(w[1]);
    wrist[side] = [wx, wy];
    let t = '';
    const pocket = a.hold === 'pocket', tuck = a.hold === 'tuck';   // tuck: Hand unter dem anderen Oberarm (verschränkt)
    // in der Tasche: Unterarm endet an der Hüfte (Hand verdeckt), etwas kürzer
    const wq = pocket ? [wx - (wx - ex) * 0.12, wy - (wy - ey) * 0.12] : [wx, wy];
    const ad = capsule(sx, sy, 2.95 * s, ex, ey, 2.4 * s) + capsule(ex, ey, 2.35 * s, wq[0], wq[1], (pocket ? 2.1 : 1.85) * s);
    // Umriss nur außen: Kontur unter der Fläche (paint-order), so verdeckt die Fläche die Nähte am Ellbogen
    t += rimS && h > 320 ? `<path d="${ad}" fill="${col}"${rimS} paint-order="stroke"/>` : P(ad, col);
    // Stoff: Falten in der Armbeuge, Licht auf der Oberseite des Ärmels
    if (lod === 2 && h >= 280) {
      const k = 1.2 * s;
      t += `<path d="M${J(F(ex - k), F(ey - 1.6 * k))}q${J(F(k), F(k * 0.8), F(2 * k), F(0.2 * k))}M${J(F(ex - k * 0.6), F(ey + 0.2 * k))}q${J(F(k * 0.9), F(k * 0.6), F(1.8 * k))} 0" fill="none" stroke="${darken(col, 0.3)}" stroke-width="${F(0.55 * s)}" stroke-linecap="round" opacity=".55"/>`;
    }
    // Manschette (Hemd unter Sakko bzw. Kittel)
    const dx = wx - ex, dy = wy - ey, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    if (lod === 2 && !pocket && !tuck && (kind === 'sakko' || kind === 'jacke')) t += P(capsule(wx - ux * 1.2 * s, wy - uy * 1.2 * s, 1.9 * s, wx, wy, 1.85 * s), o.under ?? '#f2f2ee');
    if (tuck) return t;
    if (pocket) { if (lod === 2) t += `<path d="M${F(wq[0] - 2.4 * s)} ${F(wq[1] + 0.6 * s)}l${F(4.8 * s)} ${F(-1.2 * s)}" stroke="${darken(pants, 0.35)}" stroke-width="${F(0.6 * s)}"/>`; return t; }
    // Hand in echter Größe (etwa 1/10 der Körpergröße): Handfläche, Finger leicht zum Körper gekrümmt, Daumen vorn
    const fist = a.hold === 'fist', open = a.hold === 'open' || a.hold === 'point';
    const pl = (fist ? 3.4 : 4.9) * Math.max(0.6, Math.min(1, a.k2 + 0.15));
    const hx = wx + ux * pl * s, hy = wy + uy * pl * s;
    const cu = open ? 0 : -side * 0.32, fx2 = ux * Math.cos(cu) - uy * Math.sin(cu), fy2 = ux * Math.sin(cu) + uy * Math.cos(cu);
    const nx = -uy * -side, ny = ux * -side;   // zur Körpermitte
    const hc = side === lit ? hand : darken(hand, 0.08);
    let hd = capsule(wx, wy, 1.75 * s, hx, hy, (fist ? 2.5 : 2.2) * s);
    if (!fist) hd += capsule(hx, hy, 2.05 * s, hx + fx2 * 4 * s, hy + fy2 * 4 * s, 1.35 * s);
    const tb = [wx + ux * 1.4 * s + nx * 1.3 * s, wy + uy * 1.4 * s + ny * 1.3 * s];
    if (h >= 240) hd += capsule(tb[0], tb[1], 1.05 * s, tb[0] + (ux * 2.9 + nx * (open ? 1.6 : 0.9)) * s, tb[1] + (uy * 2.9 + ny * (open ? 1.6 : 0.9)) * s, 0.75 * s);
    t += P(hd, hc);
    if (lod === 2 && h > 300 && !fist) t += `<path d="M${F(hx + fx2 * 0.6 * s - nx * 0.7 * s)} ${F(hy + fy2 * 0.6 * s - ny * 0.7 * s)}l${F(fx2 * 3 * s)} ${F(fy2 * 3 * s)}M${F(hx + fx2 * 0.6 * s + nx * 0.6 * s)} ${F(hy + fy2 * 0.6 * s + ny * 0.6 * s)}l${F(fx2 * 3 * s)} ${F(fy2 * 3 * s)}" stroke="${darken(hand, 0.25)}" stroke-width="${F(0.3 * s)}" opacity=".6"/>`;
    if (lod === 2 && a.hold === 'point') t += P(capsule(hx, hy, 0.8 * s, hx + ux * 5 * s, hy + uy * 5 * s, 0.6 * s), hc);
    // Bewegungsunschärfe (Foto): schwingende Hand beim Gehen
    if (walking && c.moves && h > 40) c.moves.push([hx, hy, 6 * s, 0, 2.4 * s]);
    // Gegenstände in der Hand
    if (a.hold === 'phone') {
      const pw = 4.2 * s, ph = 7.6 * s;
      t += R(hx - pw / 2, hy - ph * 0.85, pw, ph, '#16181d') + (back ? R(hx - pw / 2 + 0.5 * s, hy - ph * 0.85 + 0.6 * s, pw - s, ph - 1.2 * s, '#5a86c0', O(0.9)) : '');
      t += P(capsule(wx, wy, 1.65 * s, hx, hy, 1.75 * s), hand);
    } else if (a.hold === 'handset' && lod === 2) {
      if (!back) t += P(capsule(hx + side * 0.6 * s, hy + 1.5 * s, 1.3 * s, X(side * 1.4, 86.6), Y(86.6), 1.3 * s), '#1d1f26');
      else t += C(hx, hy - 0.5 * s, 1.5 * s, '#1d1f26');
    } else if (a.hold === 'pen' && lod === 2 && !back) t += P(capsule(hx, hy, 0.35 * s, hx - 2 * s, hy + 3 * s, 0.3 * s), '#1d2b5a');
    else if (a.hold === 'pad' && !back) t = P(`M${F(hx - 5.5 * s)} ${F(hy - 6 * s)}h${F(9 * s)}v${F(9.5 * s)}h${F(-9 * s)}z`, '#f6f4ec') + (lod === 2 ? P(`M${F(hx - 5.5 * s)} ${F(hy - 6 * s)}h${F(9 * s)}v${F(1.4 * s)}h${F(-9 * s)}z`, '#3a4a6a') : '') + t;
    else if (a.hold === 'pipette' && !back) t += P(capsule(hx, hy - 1 * s, 0.9 * s, hx + side * 0.6 * s, hy + 9 * s, 0.35 * s), '#e8ecf0') + C(hx, hy - 2 * s, 1.1 * s, '#3a6ab0');
    else if (a.hold === 'flask') t += P(`M${F(hx - 1.1 * s)} ${F(hy - 9 * s)}h${F(2.2 * s)}v${F(3.6 * s)}l${F(3 * s)} ${F(6 * s)}h${F(-8.2 * s)}l${F(3 * s)} ${F(-6 * s)}z`, '#dfeaf2', O(0.75)) + P(`M${F(hx - 3.3 * s)} ${F(hy - 1.6 * s)}h${F(6.6 * s)}l${F(0.8 * s)} ${F(2 * s)}h${F(-8.2 * s)}z`, '#3fd18a', O(0.9));
    return t;
  };
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1, a = arms[i];
    const t = armOf(a, side);
    if (a.layer === 'back') armsB += t;
    else if (a.layer === 'top') armsT += t;
    else armsM += t;
  }
  // Kamera vor dem Gesicht (Fotograf): zwischen den Händen; gesenkt (Bild auf dem Display prüfen) sitzt sie in den
  // Händen vor der Brust und nicht mehr vor dem Gesicht
  const camA = arms.find((a) => a.hold === 'camera'), cam = !!camA, low = cam && camLow(camA);
  // ------------------------------------------------ Hals und Kopf
  const rad = 6.65 * s;
  const cx = X(0, 93.35) + (back ? 0 : 0.35 * (o.dir ?? 1) * s), cy = Y(93.35);
  // Hals mit Schatten unter dem Kinn
  head += P(capsule(X(0, 84), Y(84), 2.5 * s, X(0, 89.5), Y(89.5), 2.25 * s), o.suit ? darken(top, 0.08) : darken(skin, 0.14));   // im Reinraumanzug deckt die Haube den Hals
  if (!back && !o.suit && h >= 120) head += E(X(0, 87.4), Y(87.4), 2.4 * s, 1 * s, '#000', ' opacity=".2"');
  // Kopfansicht immer aus derselben Ausrichtung wie der Rumpf (keine halb gedrehten Köpfe auf Rücken)
  const ho = { skin, hair: o.hair, style: o.cap || o.suit ? 'kurz' : hk.style, grey: hk.grey, beard: o.suit || o.mask ? null : hk.beard, back, dir: o.dir ?? 1, t3: o.t3 ?? 0.15, lit, face: lod === 2, def: c.def };
  // Kopfneigung (aus dem Schlüssel oder o.tilt): leicht zur Seite, im Gespräch zum Gegenüber; ohne Zubehör am Kopf
  // dreht head3 selbst (eine Gruppe weniger)
  const tilt = o.tilt ?? (cam || o.cap || o.headset || o.onHead ? 0 : hk.tilt + (o.talk ? (o.dir ?? 1) * 4 : 0));
  const own = !o.suit && !(o.glasses && !back && lod === 2) && !o.headset && !o.cap;
  if (own) ho.rot = Math.round(tilt);
  let hs = head3(cx, cy, rad, ho);
  c.figs?.push({ x, y, h, lod, torso: back ? 'back' : 'front', head: ho.back ? 'back' : ho.turn ? 'halb' : 'front', face: !ho.back });
  if (o.suit) {
    hs += back ? C(cx, cy, rad * 1.14, top) : `<path d="M${F(cx - rad * 1.14)} ${F(cy + rad * 1.1)}V${F(cy - rad * 0.1)}C${F(cx - rad * 1.14)} ${F(cy - rad * 1.65)} ${F(cx + rad * 1.14)} ${F(cy - rad * 1.65)} ${F(cx + rad * 1.14)} ${F(cy - rad * 0.1)}V${F(cy + rad * 1.1)}H${F(cx + rad * 0.72)}V${F(cy - rad * 0.26)}H${F(cx - rad * 0.72)}V${F(cy + rad * 1.1)}z" fill="${top}"/>` + R(cx - rad * 0.7, cy + rad * 0.1, rad * 1.4, rad * 0.75, '#e8f0f4');
  }
  if (o.glasses && !back && lod === 2) hs += `<rect x="${F(cx - rad * 0.86)}" y="${F(cy - rad * 0.12)}" width="${F(rad * 1.72)}" height="${F(rad * 0.44)}" rx="${F(rad * 0.18)}" fill="#cfe8f4" fill-opacity=".45" stroke="#5a6a78" stroke-width="${F(rad * 0.09)}"/>`;
  if (o.headset && lod > 0) hs += `<path d="M${F(cx - rad * 1.05)} ${F(cy + rad * 0.1)}C${F(cx - rad * 1.12)} ${F(cy - rad * 1.45)} ${F(cx + rad * 1.12)} ${F(cy - rad * 1.45)} ${F(cx + rad * 1.05)} ${F(cy + rad * 0.1)}" stroke="#1d1f26" stroke-width="${F(rad * 0.17)}" fill="none"/>` + E(cx - rad * 1.02, cy + rad * 0.12, rad * 0.24, rad * 0.34, '#1d1f26') + E(cx + rad * 1.02, cy + rad * 0.12, rad * 0.24, rad * 0.34, '#1d1f26') + (back ? '' : P(`M${F(cx + rad * 1.0)} ${F(cy + rad * 0.3)}Q${F(cx + rad * 0.9)} ${F(cy + rad * 1.0)} ${F(cx + rad * 0.3)} ${F(cy + rad * 0.95)}`, 'none', ` stroke="#1d1f26" stroke-width="${F(rad * 0.1)}"`));
  if (o.cap) hs += `<path d="M${F(cx - rad * 1.04)} ${F(cy - rad * 0.3)}Q${F(cx)} ${F(cy - rad * 1.6)} ${F(cx + rad * 1.04)} ${F(cy - rad * 0.3)}z" fill="${o.cap}"/>` + R(cx - rad * 1.18, cy - rad * 0.4, rad * 2.36, rad * 0.22, darken(o.cap, 0.25));
  let camS = '';
  if (cam) {
    const kx = low ? (wrist[-1][0] + wrist[1][0]) / 2 : cx, ky = low ? (wrist[-1][1] + wrist[1][1]) / 2 - 1.5 * s : cy + 0.5 * s;
    if (back) {
      // von hinten: Kamerakörper breiter als der Kopf (ragt links und rechts heraus), Aufsteckblitz an der Seite m auf
      // einer Schiene, Blitzkopf über Kopfhöhe – fest mit der Kamera verbunden
      const cw = 19 * s, chh = 8.5 * s, fx = kx + m * 7.6 * s;
      camS = R(kx - cw / 2, ky - chh / 2, cw, chh, '#1b1d22', ` rx="${F(1.2 * s)}"`) + R(kx - cw / 2, ky - chh / 2, cw, 1.6 * s, '#2c3038');
      camS += R(fx - 0.7 * s, ky - chh / 2 - 6 * s, 1.4 * s, 6 * s, '#2a2d34') + R(fx - 2.6 * s, ky - chh / 2 - 10.4 * s, 5.2 * s, 4.6 * s, '#22252b') + R(fx - 2.2 * s, ky - chh / 2 - 10 * s, 4.4 * s, 1.5 * s, '#e8eef4');
      // Mitte des Blitzkopfs melden (Animationsebene: dort blitzt es, und nur bei Kamera am Auge)
      o.onFlash?.(fx, ky - chh / 2 - 8.1 * s, !low);
    } else {
      const cw = 13 * s, chh = 8 * s;
      camS = R(kx - cw / 2, ky - chh / 2, cw, chh, '#17191e') + R(kx - cw * 0.12, ky - chh / 2 - 2.6 * s, cw * 0.32, 2.6 * s, '#22252b');
      camS += C(kx + 1.5 * s, ky + 0.5 * s, 3.2 * s, '#2a2e36') + C(kx + 1.5 * s, ky + 0.5 * s, 2 * s, '#4a6a8a');
    }
  }
  head += tilt && !own ? `<g transform="rotate(${Math.round(tilt)} ${F(cx)} ${F(cy + rad)})">${hs}</g>` : hs;
  if (o.onHead) o.onHead(cx, cy, rad, hs);
  // Fotograf von hinten: Kamera vor dem Gesicht (also hinter dem Kopf gezeichnet), Hände seitlich sichtbar; gesenkt
  // vor der Brust hinter dem Rumpf (nur der Blitzkopf ragt über die Schulter)
  if (cam && back && low) armsB = camS + armsB;
  else if (cam && back) head = camS + head;
  else if (cam) armsT = camS + armsT;
  // Brustbild (hinter Bildschirmen): Arme unterhalb der Schultern sind ohnehin verdeckt
  // Gegenlicht: Kopf und Schulterlinie (der Rumpf hat seine Lichtkante oben)
  const rimH = !o.cap ? rimEdge(c, o, lit, cx, cy, rad, `M${pt(lit * 10.6, 83.2)}Q${pt(lit * 12.6, 81.6)} ${pt(lit * 12.2, 76.5)}`, s) : '';
  if (o.bust) return torso + head + armsT + rimH;
  return legs + armsB + torso + armsM + head + armsT + rimH;
}

/**
 * Gegenlicht-Kante einer Figur (Kopf und Schulter auf der Lichtseite): bei tiefer Sonne hinter der Szene kräftig, sonst
 * schwach, bei bedecktem Himmel keine (Stärke c.rimK aus core.js). Kopfmitte (cx, cy), Radius rad.
 */
function rimEdge(c, o, lit, cx, cy, rad, sh, s) {
  const rk = c.rimK ?? 0, col = o.rim ?? c.rimCol;
  if (!col || rk < 0.3 || rad < (c.lite ? 6 : 4)) return '';
  const a = Math.min(0.85, rk * 0.8);
  const d = `M${F(cx + lit * rad * 0.15)} ${F(cy - rad * 1.0)}A${F(rad * 1.02)} ${F(rad * 1.02)} 0 0 ${lit > 0 ? 1 : 0} ${F(cx + lit * rad * 1.0)} ${F(cy + rad * 0.2)}` + sh;
  return `<path d="${d}" stroke="${col}" stroke-width="${F(Math.max(0.6, 1.4 * s))}" fill="none" stroke-linecap="round" opacity="${a.toFixed(2)}"/>`;
}

/** vereinfachter Körper für kleine Figuren: Beine und Arme als Striche, Rumpf als Vieleck, Kopf ohne Gesicht */
function bodyLite(c, x, y, s, o, k) {
  const { back, lit, X, Y, arms, kind, top, skin, pants, hand, lod } = k;
  const pt = (u, v) => `${F(X(u, v))} ${F(Y(v))}`;
  const long = kind === 'kittel' || kind === 'suit', hem = long ? (o.seat ? 47 : 29) : kind === 'sakko' || kind === 'jacke' ? 47 : 51.5;
  const hw = long ? 10.4 : 8.8;
  let t = '';
  if (o.legs !== false && !(o.seat && back)) {
    const pc = kind === 'suit' ? top : pants;
    let d;
    if (o.seat) d = `M${pt(-4.6, 51)}L${pt(-5.6, 46)}L${pt(-6, 27)}M${pt(4.6, 51)}L${pt(5.6, 46)}L${pt(6, 27)}`;
    else if (o.kneel) d = `M${pt(-4.4, 50)}L${pt(-5, 25)}L${pt(-5.5, 21)}M${pt(4.4, 50)}L${pt(5.5, 44)}L${pt(5.8, 22)}`;
    else if (k.ws) { const w = k.ws; d = `M${pt(w * 4.4, 50)}L${pt(w * 3.8, 28)}L${pt(w * 3.3, 4)}M${pt(-w * 4.4, 50)}L${pt(-w * 4.5, 27.5)}L${pt(-w * 6.4, 3.4)}`; }
    else if (k.walking) { const st = ((o.step ?? 0.5) * 2 - 1) * (back ? -1 : 1), a = Math.abs(st), f = st >= 0 ? -1 : 1; d = `M${pt(f * 4.4, 50)}L${pt(f * 4.6, 28 - a)}L${pt(f * 4.4, 4 - 3 * a)}M${pt(-f * 4.4, 50)}L${pt(-f * 3.8, 28 + 2 * a)}L${pt(-f * 3.9, 4 + 2.6 * a)}`; if (c.moves && s > 0.4) c.moves.push([X(-f * 3.9, 6), Y(6), 4.5 * s, 0, 2.2 * s * a]); }
    else d = `M${pt(-4.4, 50)}L${pt(-4.6, 28)}L${pt(-4.5, 4)}M${pt(4.4, 50)}L${pt(4.6, 28)}L${pt(4.5, 4)}`;
    t += `<path d="${d}" stroke="${pc}" stroke-width="${F(7.6 * s)}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
    // Schuhe (ab mittlerer Größe): kurze dunkle Kappen unter den Knöcheln, Spitzen leicht nach außen
    if (lod > 0 && !o.seat && !o.kneel && s * 100 >= 40) {
      const ends = d.split('M').filter(Boolean).map((q) => q.split('L').pop().split(' ').map(Number));
      t += `<path d="${ends.map(([ax, ay]) => `M${F(ax)} ${F(ay - 0.8 * s)}l${F((ax < x ? -1.6 : 1.6) * s)} ${F(2.6 * s)}`).join('')}" stroke="${o.shoes ?? '#1e1a18'}" stroke-width="${F(4.6 * s)}" stroke-linecap="round"/>`;
    }
  }
  const seg = (a, side) => {
    const S = [side * SH, SY];
    const [e, w] = a.e ? [a.e, a.w] : solve(S, a.w, UA * a.k1, FA * a.k2, a.el, side);
    return { d: `M${pt(S[0], S[1])}L${pt(e[0], e[1])}L${pt(w[0], w[1])}`, w, e, a };
  };
  const A = [seg(arms[0], -1), seg(arms[1], 1)];
  if (k.walking && c.moves && s > 0.4) for (const q of A) c.moves.push([X(q.w[0], q.w[1]), Y(q.w[1]), 5 * s, 0, 2 * s]);
  const armP = (list) => list.length ? `<path d="${list.map((q) => q.d).join('')}" stroke="${darken(top, 0.08)}" stroke-width="${F(4.8 * s)}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>` + (lod > 0 ? list.filter((q) => q.a.hold !== 'pocket' && q.a.hold !== 'tuck').map((q) => C(X(q.w[0], q.w[1]), Y(q.w[1]), 2.2 * s, hand)).join('') : '') : '';
  const under = o.bust ? [] : A.filter((q) => q.a.layer === 'back'), over = A.filter((q) => q.a.layer !== 'back' && (!o.bust || q.a.layer === 'top'));
  const tc = t.length;   // hier steht die gesenkte Kamera (von hinten hinter Armen und Rumpf)
  t += armP(under);
  t += P(`M${pt(-3.4, 85)}L${pt(-10.5, 83)}L${pt(-12, 77)}L${pt(-8, 62)}L${pt(-hw, hem)}L${pt(hw, hem)}L${pt(8, 62)}L${pt(12, 77)}L${pt(10.5, 83)}L${pt(3.4, 85)}z`, top);
  if (o.vest) t += P(`M${pt(-8.2, 78)}L${pt(-8, 53)}L${pt(8, 53)}L${pt(8.2, 78)}z`, o.vest);
  const hold = A.find((q) => q.a.hold === 'phone');
  t += armP(over.filter((q) => q.a.layer !== 'top'));
  const rad = 6.65 * s, cx = X(0, 93.35), cy = Y(93.35);
  let hs;
  if (lod === 0) hs = E(cx, cy, rad * 0.82, rad, skin) + P(`M${F(cx - rad * 0.86)} ${F(cy)}a${F(rad * 0.86)} ${F(rad)} 0 0 1 ${F(rad * 1.72)} 0z`, o.suit ? top : o.hair);
  else {
    const hk = o.style ? { style: o.style, grey: o.grey } : headStyle(`${F(x)}|${F(y)}|${skin}|${o.hair}`);
    const ho = { skin, hair: o.hair, style: o.suit ? 'kurz' : hk.style, grey: hk.grey, back, lit, face: false, ears: rad >= 7, def: c.def };
    hs = head3(cx, cy, rad, ho);
    c.figs?.push({ x, y, h: s * 100, lod, torso: back ? 'back' : 'front', head: ho.back ? 'back' : ho.turn ? 'halb' : 'front', face: !ho.back });
    if (o.suit) hs += back ? C(cx, cy, rad * 1.14, top) : P(`M${F(cx - rad * 1.14)} ${F(cy + rad * 1.0)}V${F(cy - rad * 0.1)}C${F(cx - rad * 1.14)} ${F(cy - rad * 1.65)} ${F(cx + rad * 1.14)} ${F(cy - rad * 1.65)} ${F(cx + rad * 1.14)} ${F(cy - rad * 0.1)}V${F(cy + rad * 1.0)}H${F(cx + rad * 0.7)}V${F(cy - rad * 0.2)}H${F(cx - rad * 0.7)}V${F(cy + rad * 1.0)}z`, top);
    if (o.headset) hs += `<path d="M${F(cx - rad)} ${F(cy)}C${F(cx - rad)} ${F(cy - rad * 1.4)} ${F(cx + rad)} ${F(cy - rad * 1.4)} ${F(cx + rad)} ${F(cy)}" stroke="#1d1f26" stroke-width="${F(rad * 0.2)}" fill="none"/>`;
  }
  // Kamera vor dem Gesicht: von hinten hinter dem Kopf (ragt seitlich heraus), von vorn davor; gesenkt in den Händen
  // vor der Brust (von hinten hinter dem Rumpf, nur der Blitzkopf ragt heraus)
  const cq = A.find((q) => q.a.hold === 'camera'), low = !!cq && camLow(cq.a);
  const kx = low ? (X(A[0].w[0], A[0].w[1]) + X(A[1].w[0], A[1].w[1])) / 2 : cx, ky = low ? (Y(A[0].w[1]) + Y(A[1].w[1])) / 2 - 1 * s : cy;
  const cam = cq ? R(kx - (back ? 9.5 : 6.5) * s, ky - 3.5 * s, (back ? 19 : 13) * s, 8 * s, '#17191e') + (back ? R(kx + k.m * 7.6 * s - 2.4 * s, ky - 13.5 * s, 4.8 * s, 10 * s, '#22252b') + R(kx + k.m * 7.6 * s - 2 * s, ky - 13.1 * s, 4 * s, 1.5 * s, '#e8eef4') : '') : '';
  if (cq && back) o.onFlash?.(kx + k.m * 7.6 * s, ky - 12.35 * s, !low);
  if (back && low) t = t.slice(0, tc) + cam + t.slice(tc);
  else if (back) t += cam;
  t += hs;
  if (o.onHead) o.onHead(cx, cy, rad, hs);
  t += armP(over.filter((q) => q.a.layer === 'top'));
  if (hold) t += R(X(hold.w[0], hold.w[1]) - 2 * s, Y(hold.w[1]) - 8 * s, 4 * s, 7 * s, back ? '#3a5a8a' : '#16181d');
  if (!back) t += cam;
  if (lod > 0 && !o.cap) t += rimEdge(c, o, lit, cx, cy, rad, `M${pt(lit * 10.5, 83)}L${pt(lit * 12, 77)}L${pt(lit * 8, 62)}`, s);
  return t;
}

// ------------------------------------------------------------------------------------------- Stühle
/**
 * Bürostuhl an der Sitzfläche (x, y) px, Maßstab s = h/100 der sitzenden Person. back: von hinten gesehen (Lehne vor
 * dem Rücken; danach zeichnen), sonst von vorn (Lehne hinter dem Körper; vorher zeichnen: part 'back', danach 'front').
 */
export function officeChair(x, y, s, col, o = {}) {
  setRound(s * 100);
  const hi = lighten(col, 0.16), lite = o.lite;
  let t = '';
  const w = 8.2;
  if (o.view === 'back') {
    t += `<path d="M${F(x - w * s)} ${F(y - 27 * s)}Q${F(x)} ${F(y - 29.5 * s)} ${F(x + w * s)} ${F(y - 27 * s)}L${F(x + (w - 0.8) * s)} ${F(y - 8 * s)}Q${F(x)} ${F(y - 6 * s)} ${F(x - (w - 0.8) * s)} ${F(y - 8 * s)}z" fill="${col}"/>`;
    if (!lite) t += `<path d="M${F(x - (w - 1) * s)} ${F(y - 26.3 * s)}Q${F(x)} ${F(y - 28.6 * s)} ${F(x + (w - 1) * s)} ${F(y - 26.3 * s)}" stroke="${hi}" stroke-width="${F(0.9 * s)}" fill="none" opacity=".7"/>`;
    if (o.jacket) t += `<path d="M${F(x - (w + 0.8) * s)} ${F(y - 28 * s)}Q${F(x)} ${F(y - 31 * s)} ${F(x + (w + 0.8) * s)} ${F(y - 28 * s)}L${F(x + (w + 1.4) * s)} ${F(y - 9 * s)}H${F(x - (w + 1.4) * s)}z" fill="${o.jacket}"/>` + (lite ? '' : `<path d="M${F(x - 3 * s)} ${F(y - 29.5 * s)}L${F(x)} ${F(y - 21 * s)}L${F(x + 3 * s)} ${F(y - 29.5 * s)}" stroke="${darken(o.jacket, 0.35)}" stroke-width="${F(0.8 * s)}" fill="none"/>`);
    // Träger der Lehne, Sitz, Armlehnen-Stummel
    t += R(x - 1.4 * s, y - 7 * s, 2.8 * s, 7 * s, darken(col, 0.2)) + `<path d="M${F(x - 11.5 * s)} ${F(y - 0.8 * s)}h${F(23 * s)}l${F(-1 * s)} ${F(3.6 * s)}h${F(-21 * s)}z" fill="${col}"/>`;
  } else {
    // von vorn: ganzer Stuhl vor dem Körper zeichnen (Beine und Rumpf liegen darüber)
    t += `<path d="M${F(x - (w + 0.6) * s)} ${F(y - 33 * s)}Q${F(x)} ${F(y - 36 * s)} ${F(x + (w + 0.6) * s)} ${F(y - 33 * s)}L${F(x + w * s)} ${F(y - 6 * s)}H${F(x - w * s)}z" fill="${darken(col, 0.1)}"/>`;
    if (o.part === 'back') return `<path d="M${F(x - (w + 0.6) * s)} ${F(y - 33 * s)}Q${F(x)} ${F(y - 36 * s)} ${F(x + (w + 0.6) * s)} ${F(y - 33 * s)}L${F(x + w * s)} ${F(y - 6 * s)}H${F(x - w * s)}z" fill="${darken(col, 0.1)}"/>`;
    t += `<path d="M${F(x - 11.5 * s)} ${F(y - 1 * s)}h${F(23 * s)}l${F(-1 * s)} ${F(3.4 * s)}h${F(-21 * s)}z" fill="${col}"/>`;
  }
  t += R(x - 1.1 * s, y + 2.6 * s, 2.2 * s, 17.5 * s, '#5a5e66');
  if (!lite) {
    const fy = y + 23.5 * s;
    t += `<path d="M${F(x)} ${F(y + 20 * s)}L${F(x - 12 * s)} ${F(fy)}M${F(x)} ${F(y + 20 * s)}L${F(x + 12 * s)} ${F(fy)}M${F(x)} ${F(y + 20 * s)}L${F(x - 5 * s)} ${F(fy + 1.6 * s)}M${F(x)} ${F(y + 20 * s)}L${F(x + 5 * s)} ${F(fy + 1.6 * s)}" stroke="${col}" stroke-width="${F(1.8 * s)}" stroke-linecap="round"/>`;
    for (const [dx, dy] of [[-12, 0], [12, 0], [-5, 1.6], [5, 1.6]]) t += C(x + dx * s, fy + (dy + 1.2) * s, 1.3 * s, '#15171c');
  }
  return t;
}

/** Konferenz- bzw. Saalstuhl von hinten: Lehne vor dem Rücken, Sitzkante, vier Beine (danach zeichnen) */
export function hallChair(x, y, s, col, o = {}) {
  setRound(s * 100);
  const w = 8.6, top = o.high ? 33 : 26;
  let t = `<path d="M${F(x - w * s)} ${F(y - top * s)}Q${F(x)} ${F(y - (top + 2) * s)} ${F(x + w * s)} ${F(y - top * s)}L${F(x + (w - 0.4) * s)} ${F(y - 7 * s)}H${F(x - (w - 0.4) * s)}z" fill="${col}"/>`;
  if (!o.lite) t += `<path d="M${F(x - (w - 1) * s)} ${F(y - (top - 0.8) * s)}Q${F(x)} ${F(y - (top + 1.2) * s)} ${F(x + (w - 1) * s)} ${F(y - (top - 0.8) * s)}" stroke="${lighten(col, 0.18)}" stroke-width="${F(0.8 * s)}" fill="none" opacity=".7"/>`;
  t += `<path d="M${F(x - 10 * s)} ${F(y - 1 * s)}h${F(20 * s)}l${F(-0.6 * s)} ${F(3 * s)}h${F(-18.8 * s)}z" fill="${darken(col, 0.15)}"/>`;
  if (!o.noLegs) t += `<path d="M${F(x - 8.6 * s)} ${F(y + 2 * s)}V${F(y + 26 * s)}M${F(x + 8.6 * s)} ${F(y + 2 * s)}V${F(y + 26 * s)}" stroke="#3a3e46" stroke-width="${F(1.2 * s)}"/>`;
  return t;
}

/** Kleidung, Haut und Haare einer Person deterministisch aus r (Büro, Presse, Labor, Bank) */
export function dress(r, set, pal = {}) {
  const SKIN = ['#f6dcc6', '#f0c8a8', '#e7b896', '#e0b090', '#d29e78', '#c99470', '#b27c58', '#a8745a', '#8e5c40', '#7a5040', '#62402e', '#4e3224'];
  const HAIR = ['#2a2018', '#3a2a20', '#1a1614', '#5a4030', '#8a6a48', '#a5532c', '#c8b090', '#d9bd86', '#6a6a6a', '#9a968f', '#d8d4cc', '#3a2a20'];
  const skin = r.pick(SKIN), hair = r.pick(HAIR);
  const SHIRT = ['#f3f4f6', '#eef1f5', '#d4e3f3', '#c3d6ec', '#dcdfe4', '#efe4e6', '#e4ebf1', '#f5f0e6', '#9fb3c8'];
  const SUIT = ['#2b3550', '#33373f', '#4a505c', '#3a3330', '#1f2633', '#5a4a3a'];
  const CAS = ['#8c3b3b', '#c79a48', '#4f6d4f', '#6b4f7a', '#5d7f9a', '#c9ccd2', '#2d5d8c', '#7a3b5e', '#3b4a6b', '#8a8f96', '#a3403a'];   // keine hautähnlichen Töne (Oberkörper wirkte sonst nackt)
  const PANTS = ['#2a2e38', '#33373f', '#2b3550', '#3a3330', '#4a4f58', '#1f2633'];
  const TIES = ['#7a1f2a', '#1d2b5a', '#2f4a3a', '#5a4a1a', '#3a3a4a'];
  let o;
  if (set === 'buero') {
    const k = r.weighted([['hemd', 5], ['bluse', 3], ['sakko', 2], ['pulli', 1.2]]);
    o = { kind: k, top: k === 'sakko' ? r.pick(SUIT) : k === 'pulli' ? r.pick(['#3b4a6b', '#4a505c', '#6b4f7a', '#2f4a3a', '#8a8f96']) : r.pick(SHIRT), under: r.pick(SHIRT.slice(0, 5)), tie: k === 'hemd' && r.chance(0.25) ? r.pick(TIES) : k === 'sakko' && r.chance(0.5) ? r.pick(TIES) : null, pants: r.pick(PANTS) };
  } else if (set === 'anzug') {
    o = { kind: 'sakko', top: r.pick(SUIT), under: r.pick(SHIRT.slice(0, 5)), tie: r.chance(0.6) ? r.pick(TIES) : null, pants: null };
    o.pants = darken(o.top, 0.05);
  } else if (set === 'labor') o = { kind: 'kittel', top: '#f2f4f6', under: r.pick([...SHIRT.slice(2, 6), '#3b4a6b', '#8c3b3b']), pants: r.pick(PANTS), glasses: true, glove: '#5b8fd9' };
  else if (set === 'rein') o = { kind: 'suit', top: '#f4f6f8', pants: '#f4f6f8', suit: true, glove: '#e8eef4', shoes: '#d8dee4' };
  else {
    const k = r.weighted([['jacke', 3], ['pulli', 3], ['hemd', 2], ['bluse', 2]]);
    o = { kind: k, top: k === 'hemd' || k === 'bluse' ? r.pick(SHIRT.concat(CAS.slice(0, 3))) : r.pick(CAS), under: r.pick(SHIRT), pants: r.pick(PANTS.concat(['#3a4a6a', '#5a5048'])), tie: null };
  }
  return { skin, hair, shoes: '#1e1a18', ...o, ...pal };
}

/** Haltung für Nachbarn verschieden wählen: Liste [Name, Gewicht], die letzten gewählten werden gemieden */
export function pickPose(r, list, recent) {
  const w = list.map(([k, g]) => [k, recent.includes(k) ? g * 0.15 : g]);
  const k = r.weighted(w);
  recent.push(k);
  if (recent.length > 2) recent.shift();
  return k;
}

