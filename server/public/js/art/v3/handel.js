// Stufe 3: Handelssaal einer Bank als echter Raum in Zentralperspektive. Die Kamera steht im Mittelgang (bei „hoch“
// auf der Galerie); Tischreihen (Doppeltische, die Händler sitzen sich gegenüber) laufen quer in die Tiefe, dazwischen
// der Gang. Je Platz eine Bildschirmwand aus zwei Reihen mit drei leicht zueinander gewinkelten Monitoren, davor
// Tastatur, Maus, Telefonanlage (Tastenfeld mit Hörer), Becher, Flaschen, Papiere. Niedrige Rasterdecke mit
// Einbauleuchten, Glasfassade seitlich (innen.js, Raumstil „handel“), am Ende die Videowand mit Leitindex, Wärmekarte,
// Kurstabelle, Nachrichtensender (erfunden), digitalen Weltuhren und LED-Laufband. Menschen in Hemd und Bluse, mit
// Headset, Telefonhörer, Sakko über der Lehne; einige stehen, zeigen auf Bildschirme, reden. Stimmung der Meldung:
// Krise = Hektik (mehr Stehende, Hände am Kopf, rote Monitore), gute Nachricht = Gesten und Freude, sonst
// konzentriertes Arbeiten. Bildschirminhalte als wiederverwendete Muster (<use>), entfernte Reihen vereinfacht.
// Was sich in der Animationsebene bewegen darf (Köpfe, eine Person im Gang, wechselnde Monitore), meldet Merkpunkte.
// Keine echten Namen: Sender, Kürzel und Städte sind erfunden.
import { lighten, darken, n, P, R, C, E, Ln, O, clamp } from './core.js';
import { solid, shadowBox, rq, textAt } from './bau3.js';
import { seatedBack, standing, figure } from './figur.js';
import { body, officeChair, pickPose, POSE } from './koerper.js';
import { head3, headStyle, bust3, SKIN3, HAIR3 } from './kopf.js';
import { moodOf, worldy, content, panel, tickerBand, hook, cup, papers } from './raum.js';
import { FONT } from '../cue.js';

/** Hemden, Blusen, Westen und Sakkos (Büro) */
const SHIRTS = ['#f3f4f6', '#eef1f5', '#d4e3f3', '#c3d6ec', '#dcdfe4', '#b3bac4', '#efe4e6', '#e4ebf1', '#f5f0e6', '#9fb3c8'];
const JACKETS = ['#2b3550', '#33373f', '#4a505c', '#3a3330', '#1f2633'];
const DESK = '#e4e2dc';

/** Kamera je Ausschnitt: Brennweite, Horizont (Anteil der Bildhöhe), Augenhöhe, Mitte des ersten Doppeltischs */
const CAM = {
  wide: { f: 780, hz: 0.4, y: 2.25, z0: 3.5 },
  close: { f: 880, hz: 0.44, y: 1.95, z0: 3.5 },
  low: { f: 820, hz: 0.5, y: 1.5, z0: 3.1 },
  high: { f: 740, hz: 0.34, y: 3.0, z0: 3.7 },
};
const PITCH = 3.6, AISLE = 0.9, STW = 1.6;

/** Vorbereitung (vor dem Raum): Kamera, Raumtiefe, niedrige Decke, Breite und Videowand */
export function handelPre(c, p, pl, r) {
  const k = CAM[p.framing] ?? CAM.wide;
  c.f = k.f;
  c.hz = Math.round(c.H * (k.hz + r.range(-0.015, 0.015)));
  c.camY = k.y + r.range(-0.08, 0.08);
  c.camX = r.range(-0.3, 0.3);
  pl.X = 0;
  pl.hz0 = k.z0 + r.range(-0.15, 0.15);
  // Rückwand hinter der vierten Tischreihe (innen.js legt sie 2 bis 4 m hinter pl.Z)
  pl.Z = pl.hz0 + 3 * PITCH - 0.4;
  pl.half = 8.4;
  pl.yc = p.framing === 'high' ? 3.9 : r.range(3.4, 3.6);
  const yc = Math.max(c.camY + 0.6, pl.yc);
  pl.wall = { x0: -5.7, x1: 5.7, y0: 1.55, y1: yc - 0.36 };
  pl.style = 'handel';
}

// Zeichenkontext der alten Bausteine (wie in moebel.js)
const qctx = (c, p, r) => {
  c.qn = (c.qn ?? 0) + 1;
  const pre = `${c.idp}q${c.qn}`;
  return { r, pre, mood: p.mood ?? 0, cue: p.cue ?? null, P: { ...c.pal, lamp: '#ffd27a', shc: '#1a2030' }, defs: { push: (t) => c.defs.push(String(t).replaceAll('§', pre)) }, k: 0, W: c.W, H: c.H };
};

// ------------------------------------------------------------------------------------------- Bildschirminhalte
/**
 * Inhalte der Arbeitsplatz-Monitore als Muster im Feld 100 × 60 (einmal je Bild, <use> je Monitor): Kurve, Kerzen,
 * Kurstabelle, Wärmekarte, Terminal (bernsteinfarbene Zeilen), Nachrichtenbild, Orderbuch. Inhalt und Farben nach
 * Stimmung (Krise: rot, gute Nachricht: grün). Liefert { pick(r) → Kennung, markup(kind) → SVG, col(kind) → Grundton }.
 */
function screenSet(c, mood, r) {
  const G = '#3fd18a', Rd = '#ff5a52', B = '#7fb0ff', A = '#f2a93b';
  const dn = mood === 'alarm' || mood === 'schlecht', up = mood === 'gut';
  const main = dn ? Rd : up ? G : B;
  const curve = (dir, y0, amp) => {
    let v = dir < 0 ? y0 - amp : dir > 0 ? y0 + amp : y0, d = '';
    for (let i = 0; i <= 12; i++) { d += `${i ? 'L' : 'M'}${4 + i * 7.6} ${n(clamp(v, 8, 54))}`; v += dir * (amp * 2 / 12) + r.range(-3.5, 3.5); }
    return d;
  };
  const K = {};
  // Kurve mit Fläche und Gitter
  K.kurve = (() => {
    const d = curve(dn ? 1 : up ? -1 : r.sign() * 0.3, 32, 18);
    return `<rect width="100" height="60" fill="#0b1322"/><path d="M4 15H96M4 30H96M4 45H96" stroke="#24344e" stroke-width=".6"/><path d="${d}L95 56L4 56z" fill="${main}" opacity=".2"/><path d="${d}" stroke="${main}" stroke-width="1.8" fill="none"/><rect x="4" y="3" width="26" height="6" fill="#b9cbe6" opacity=".7"/>`;
  })();
  // Kerzen
  K.kerzen = (() => {
    let g = '', rd = '', v = 30;
    for (let i = 0; i < 14; i++) {
      const o = v; v = clamp(v + (dn ? 2 : up ? -2 : 0) + r.range(-5, 5), 10, 50);
      const x = 5 + i * 6.6, y = Math.min(o, v), h = Math.max(1.5, Math.abs(v - o));
      const s = `M${n(x + 1.6)} ${n(y - 3)}v${n(h + 6)}M${n(x)} ${n(y)}h3.2v${n(h)}h-3.2z`;
      if (v > o) rd += s; else g += s;
    }
    return `<rect width="100" height="60" fill="#0d1018"/><path d="${g}" fill="${G}" stroke="${G}" stroke-width=".6"/><path d="${rd}" fill="${Rd}" stroke="${Rd}" stroke-width=".6"/>`;
  })();
  // Kurstabelle: Zeilen mit Kürzel, Kurs, Veränderung (Farbbalken)
  K.tabelle = (() => {
    let w = '', g = '', rd = '';
    for (let i = 0; i < 9; i++) {
      const y = 5 + i * 6, bw = n(r.range(16, 30));
      w += `M5 ${y}h${n(r.range(12, 22))}M34 ${y}h${n(r.range(10, 16))}`;
      const seg = `M62 ${y - 2}h${bw}v4h-${bw}z`;
      if (r() < (dn ? 0.75 : up ? 0.25 : 0.5)) rd += seg; else g += seg;
    }
    return `<rect width="100" height="60" fill="#0b1322"/><path d="${w}" stroke="#c8d4e6" stroke-width="2"/><path d="${g}" fill="${G}"/><path d="${rd}" fill="${Rd}"/>`;
  })();
  // Wärmekarte (Branchenfelder)
  K.waerme = (() => {
    const cols = dn ? ['#c8382f', '#8f2a26', '#d8574a', '#2f7a52'] : up ? ['#2f9e6a', '#1f6e4a', '#3fd18a', '#c8382f'] : ['#2f9e6a', '#c8382f', '#1f6e4a', '#8f2a26'];
    let s = '<rect width="100" height="60" fill="#0b0f18"/>';
    const paths = cols.map(() => '');
    for (let x = 0; x < 5; x++) for (let y = 0; y < 3; y++) { const k = r.weighted([[0, 5], [1, 2], [2, 2], [3, 1]]); paths[k] += `M${2 + x * 19.4} ${2 + y * 19.3}h18v18h-18z`; }
    paths.forEach((d, i) => { if (d) s += `<path d="${d}" fill="${cols[i]}"/>`; });
    return s;
  })();
  // Terminal: schwarzer Grund, bernsteinfarbene Zeilen, farbige Werte
  K.terminal = (() => {
    let a = '', g = '', rd = '';
    for (let i = 0; i < 8; i++) {
      const y = 6 + i * 6.6;
      a += `M4 ${n(y)}h${n(r.range(14, 30))}`;
      const red = r() < (dn ? 0.7 : up ? 0.3 : 0.5);
      const seg = `M${n(r.range(52, 60))} ${n(y)}h${n(r.range(10, 22))}`;
      if (red) rd += seg; else g += seg;
    }
    return `<rect width="100" height="60" fill="#05060a"/><rect width="100" height="5" fill="${A}" opacity=".85"/><path d="${a}" stroke="${A}" stroke-width="2.2"/><path d="${g}" stroke="${G}" stroke-width="2.2"/><path d="${rd}" stroke="${Rd}" stroke-width="2.2"/>`;
  })();
  // Nachrichtenbild: Studio mit Sprecherin, Bauchbinde
  K.news = `<rect width="100" height="60" fill="#1d3a66"/><rect y="38" width="100" height="22" fill="#14284a"/><circle cx="50" cy="24" r="7" fill="#d9a882"/><path d="M36 44q14-14 28 0v6H36z" fill="#2b3550"/><rect x="0" y="44" width="100" height="10" fill="${mood === 'alarm' ? '#c0262d' : '#f2f2ee'}"/><rect x="4" y="47" width="40" height="4" fill="${mood === 'alarm' ? '#ffffff' : '#2a2e36'}" opacity=".8"/><rect x="82" y="4" width="14" height="7" fill="#c0262d"/>`;
  // Orderbuch: zwei Säulen Balken (Kauf grün, Verkauf rot)
  K.orderbuch = (() => {
    let g = '', rd = '';
    for (let i = 0; i < 8; i++) { const y = 4 + i * 7; g += `M48 ${y}h-${n(r.range(8, up ? 40 : 26))}v5H48z`; rd += `M52 ${y}h${n(r.range(8, dn ? 40 : 26))}v5H52z`; }
    return `<rect width="100" height="60" fill="#0b1322"/><path d="${g}" fill="${G}" opacity=".85"/><path d="${rd}" fill="${Rd}" opacity=".85"/>`;
  })();
  const W = dn ? [['kurve', 4], ['tabelle', 3], ['terminal', 3], ['waerme', 2], ['kerzen', 2], ['news', mood === 'alarm' ? 2 : 1], ['orderbuch', 1.5]]
    : up ? [['kurve', 4], ['tabelle', 3], ['terminal', 3], ['waerme', 2], ['kerzen', 2], ['news', 1], ['orderbuch', 1.5]]
      : [['kurve', 3], ['tabelle', 3], ['terminal', 3.5], ['waerme', 1.5], ['kerzen', 2.5], ['news', 0.6], ['orderbuch', 1.5]];
  const ids = {};
  const id = (k) => (ids[k] ??= c.def(`hs-${k}`, (i) => `<g id="${i}">${K[k]}</g>`));
  const base = { kurve: '#16283f', kerzen: '#1a1f2a', tabelle: '#1a2a40', waerme: dn ? '#7a2a26' : '#24603f', terminal: '#2a2214', news: '#28467a', orderbuch: '#1e3040' };
  return { pick: (rr) => rr.weighted(W), id, markup: (k) => K[k], col: (k) => base[k] };
}

/** affine Abbildung des Feldes 100 × 60 auf das Viereck (oben links a, oben rechts b, unten links d) */
const mat = (a, b, d, k = 1000) => `matrix(${[(b[0] - a[0]) / 100, (b[1] - a[1]) / 100, (d[0] - a[0]) / 60, (d[1] - a[1]) / 60, a[0], a[1]].map((v, i) => (i < 4 ? Math.round(v * k) / k : n(v))).join(' ')})`;
const quad = (pts) => `M${pts.map((q) => `${n(q[0])} ${n(q[1])}`).join('L')}z`;

/**
 * Bildschirmwand eines Platzes (Mitte X, Ebene zm, Bildschirme zeigen zum Platz bei z < zm): zwei Reihen à drei
 * Monitore, die äußeren zum Platz gewinkelt. Sammelt in acc: Rahmen (ein Pfad), Bildschirme als <use> bzw. bei kleiner
 * Größe als Farbflächen; meldet Kandidaten für wechselnde Inhalte.
 */
function monitorWall(c, X, zm, S, rr, acc, o = {}) {
  const th = 0.38, wM = 0.54, cs = Math.cos(th) * wM, sn = Math.sin(th) * wM;
  const cols = o.cols ?? 3;
  const tiers = [[0.86, 1.18], [1.2, 1.52]];
  // Ständer (Monitorarm) in der Mitte
  const st = [c.p(X - 0.03, 0.75, zm + 0.03), c.p(X + 0.03, 0.75, zm + 0.03), c.p(X + 0.03, 1.4, zm + 0.03), c.p(X - 0.03, 1.4, zm + 0.03)];
  acc.bz += quad(st);
  const edges = cols === 3
    ? [[[X - 0.27 - cs, zm - sn], [X - 0.28, zm]], [[X - 0.27, zm], [X + 0.27, zm]], [[X + 0.28, zm], [X + 0.27 + cs, zm - sn]]]
    : [[[X - 0.55, zm - 0.06], [X - 0.01, zm]], [[X + 0.01, zm], [X + 0.55, zm - 0.06]]];
  const wUse = c.lite ? 24 : 15;
  for (const [ti, [y0, y1]] of tiers.entries()) {
    // Rahmen einer Reihe als ein Linienzug über alle Monitore (oben hin, unten zurück)
    const es = edges.filter((_, ei) => !(ti === 1 && cols === 3 && o.top2 && ei === (o.top2 > 0 ? 0 : 2)));
    const topL = [], botL = [];
    for (const [[xa, za], [xb, zb]] of es) { topL.push(c.p(xa, y1 + 0.012, za), c.p(xb, y1 + 0.012, zb)); botL.push(c.p(xa, y0 - 0.012, za), c.p(xb, y0 - 0.012, zb)); }
    acc.bz += quad([...topL, ...botL.reverse()]);
    for (const [[xa, za], [xb, zb]] of es) {
      const a = c.p(xa, y1, za), b = c.p(xb, y1, zb), d = c.p(xa, y0, za);
      const w = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const k = S.pick(rr);
      // Bildschirmfläche (etwas eingerückt)
      const L = (u, v) => [a[0] + (b[0] - a[0]) * u + (d[0] - a[0]) * v, a[1] + (b[1] - a[1]) * u + (d[1] - a[1]) * v];
      const ta = L(0.035, 0.06), tb = L(0.965, 0.06), td = L(0.035, 0.94);
      if (w >= wUse) {
        acc.use += `<use href="#${S.id(k)}" transform="${mat(ta, tb, td, w < 60 ? 100 : 1000)}"/>`;
        if (w >= 34 && acc.swap) acc.swap.push({ k, ta, tb, td, te: L(0.965, 0.94) });
      } else {
        const col = S.col(k);
        acc.fill[col] = (acc.fill[col] ?? '') + quad([ta, tb, L(0.965, 0.94), td]);
      }
    }
  }
}

/** Doppeltisch (Bank) x0…x1 um zb: Platte 1,6 m tief, zurückgesetzte Blende, Kabelkanal in der Mitte */
function bench(c, x0, x1, zb) {
  c.foot('Tisch', (x0 + x1) / 2, 0, zb - 0.3);
  shadowBox(c, x0, x1, zb - 0.8, zb + 0.8, 0.75, 0, 0.22);
  let s = solid(c, x0 + 0.06, x1 - 0.06, 0, 0.7, zb - 0.3, zb + 0.3, '#5a6068', { snow: false });
  s += solid(c, x0, x1, 0.71, 0.75, zb - 0.8, zb + 0.8, DESK, { top: lighten(DESK, 0.04), snow: false });
  // Kabelkanal mit Steckdosen unter den Bildschirmen
  s += solid(c, x0 + 0.05, x1 - 0.05, 0.75, 0.81, zb - 0.07, zb + 0.07, '#7a8088', { snow: false });
  return s;
}

/** Telefonanlage des Händlers (Tastenfeld schräg, Hörer mit Spiralkabel), Lage X, Z auf der Platte */
function turret(c, X, Z, rr) {
  const a = c.p(X - 0.17, 0.87, Z + 0.12), b = c.p(X + 0.17, 0.87, Z + 0.12), e = c.p(X + 0.17, 0.76, Z - 0.08), d = c.p(X - 0.17, 0.76, Z - 0.08);
  const w = b[0] - a[0];
  if (w < 3) return '';
  let s = P(quad([a, b, e, d]), '#22252c');
  if (w > (c.lite ? 30 : 14)) {
    // Tastenreihen und leuchtende Tasten
    let g = '';
    for (let i = 1; i < 4; i++) { const u = c.p(X - 0.15, 0.76 + 0.11 * i / 4, Z - 0.08 + 0.2 * i / 4), v = c.p(X + 0.12, 0.76 + 0.11 * i / 4, Z - 0.08 + 0.2 * i / 4); g += `M${n(u[0])} ${n(u[1])}L${n(v[0])} ${n(v[1])}`; }
    s += Ln(g, '#5a6070', Math.max(0.6, w * 0.035), ` stroke-dasharray="${n(w * 0.06)} ${n(w * 0.025)}"`);
    for (let i = 0; i < 3; i++) { const q = c.p(X - 0.12 + rr.range(0, 0.22), 0.8 + rr.range(0, 0.05), Z + rr.range(-0.02, 0.06)); s += C(q[0], q[1], Math.max(0.6, w * 0.025), rr.pick(['#3fd18a', '#f2c14e', '#ff5a52'])); }
  }
  // Hörer seitlich
  const h0 = c.p(X + 0.2, 0.77, Z - 0.02), h1 = c.p(X + 0.22, 0.77, Z + 0.16), hw = Math.max(1, c.sx(0.045, Z));
  s += Ln(`M${n(h0[0])} ${n(h0[1])}L${n(h1[0])} ${n(h1[1])}`, '#1a1c22', hw, ' stroke-linecap="round"');
  return s;
}

/** Wasserflasche auf der Platte */
function bottle(c, X, Z) {
  const b = c.p(X, 0.75, Z), t = c.p(X, 0.98, Z), w = c.sx(0.065, Z);
  if (w < 1.2) return '';
  return R(b[0] - w / 2, t[1] + w * 0.6, w, b[1] - t[1] - w * 0.6, '#bcd8ec', O(0.75)) + R(b[0] - w * 0.25, t[1], w * 0.5, w * 0.7, '#2f6fb0') + R(b[0] - w / 2, t[1] + (b[1] - t[1]) * 0.45, w, (b[1] - t[1]) * 0.18, '#f2f2ee', O(0.8));
}

/** Maus mit Unterlage */
function mouse(c, X, Z) {
  const [x, y] = c.p(X, 0.755, Z), w = c.sx(0.06, Z);
  return w < 1 ? '' : E(x, y, w * 0.55, w * 0.32, '#30333a');
}

/** sitzende Person von vorn hinter der Bildschirmwand gegenüber (Bürostuhl dahinter, Beine vom Tisch verdeckt) */
function seatedFront(c, X, Z, rr, coat, mood) {
  const [x, y] = c.p(X, 0.46, Z), h = c.sx(rr.range(1.62, 1.82), Z);
  if (h < 8) return '';
  const pose = rr.weighted(mood === 'alarm' ? [['telefon', 2], ['tisch', 2], ['kinn', 1]] : [['tisch', 3], ['telefon', 1], ['kinn', 1]]);
  let o = officeChair(x, y, h / 100, c.air('#262a33', Z, 0.5), { view: 'front', lite: true });
  o += body(c, x, y, h, { view: 'front', seat: true, legs: false, bust: true, pose, m: rr.sign(), top: coat, kind: 'hemd', skin: rr.pick(SKIN3), hair: rr.pick(HAIR3), headset: rr() < 0.3, dir: rr.sign(), lit: c.side ?? 1 });
  // Bildschirmlicht im Gesicht
  o += E(x, y - 44 * h / 100, 9 * h / 100, 9 * h / 100, '#9cc8ff', O(0.16));
  return o;
}

/** leerer Bürostuhl (von hinten), auf Wunsch mit Sakko über der Lehne */
function emptyChair(c, X, Z, rr, jacket) {
  c.foot('Stuhl', X, 0, Z);
  const s0 = c.p(X, 0.48, Z), b = c.p(X, 1.02, Z), g = c.p(X, 0, Z), w = c.sx(0.46, Z);
  let s = Ln(`M${n(g[0])} ${n(g[1])}V${n(s0[1])}M${n(g[0] - w * 0.5)} ${n(g[1])}L${n(g[0] + w * 0.5)} ${n(g[1])}`, '#1a1c20', Math.max(0.8, c.sx(0.04, Z)));
  s += `<rect x="${n(b[0] - w / 2)}" y="${n(b[1])}" width="${n(w)}" height="${n(s0[1] - b[1])}" rx="${n(w * 0.16)}" fill="#262a33"/>`;
  if (jacket) s += P(`M${n(b[0] - w * 0.56)} ${n(b[1] + w * 0.04)}Q${n(b[0])} ${n(b[1] - w * 0.1)} ${n(b[0] + w * 0.56)} ${n(b[1] + w * 0.04)}L${n(b[0] + w * 0.6)} ${n(b[1] + (s0[1] - b[1]) * 0.75)}H${n(b[0] - w * 0.6)}z`, jacket);
  return s;
}

const POSES = {
  ruhig: [['tippen', 5], ['maus', 3], ['telefon', 1.6], ['drehen', 1.4], ['zurueck', 1], ['kinn', 0.8], ['zeigen', 0.4]],
  schlecht: [['tippen', 4], ['maus', 2], ['telefon', 2], ['drehen', 1.2], ['kopf', 0.8], ['kinn', 1], ['zeigen', 0.6]],
  alarm: [['telefon', 3], ['kopf', 2], ['tippen', 2.5], ['maus', 1.2], ['zeigen', 1.4], ['stirn', 0.8]],
  gut: [['tippen', 3], ['maus', 1.5], ['jubel', 1.3], ['zurueck', 1.4], ['drehen', 1.4], ['telefon', 1.4], ['zeigen', 0.8]],
};
/** Haltungen der Stehenden (Namen aus koerper.js POSE) */
/**
 * Bewegtbild: Gebärden der Stehenden je Haltung (Posen, Folge je Schlag): telefonieren und dabei mit der freien Hand
 * reden, Handzeichen über die Tische (offene Hand hoch, Faust, Zeigen), Zeigen auf den Bildschirm, Jubel.
 */
function gestOf(kindS, m, back, mood) {
  const view = back ? 'back' : 'front';
  const free = (name, w, o = {}) => { const g = POSE(name, m, view), k = g.arms.findIndex((a) => (name === 'geste' ? a.hold === 'open' : !a.hold)); return { ...g, arms: g.arms.map((a, j) => (j === k ? { ...a, w: [m * w[0], w[1]], k1: 1, k2: 0.8, el: 'down', ...o } : a)) }; };
  switch (kindS) {
    case 'telefon': return { gest: ['telefon', free('telefon', [-17, 80], { hold: 'open' }), free('telefon', [-14, 70], { hold: 'open' })], seq: [0, 0, 0, 1, 1, 2, 1, 1, 0, 0, 0, 0, 2, 2, 0, 0] };
    case 'zeigen': return mood === 'alarm'
      ? { gest: ['zeigen', 'melden', 'faust'], seq: [0, 0, 0, 1, 1, 1, 2, 2, 1, 1, 0, 0, 0, 0, 0, 0] }
      : { gest: ['zeigen', 'haengen', 'geste'], seq: [0, 0, 0, 0, 0, 2, 2, 2, 1, 1, 1, 1, 0, 0, 0, 0] };
    case 'reden': return { gest: ['geste', free('geste', [19, 90]), 'haengen', 'melden'], seq: mood === 'alarm' ? [0, 0, 3, 3, 3, 0, 1, 1, 0, 0, 3, 3, 0, 0, 2, 2] : [0, 0, 1, 1, 0, 0, 2, 2, 2, 0, 1, 0, 0, 2, 2, 2] };
    case 'jubel': return { gest: ['jubel', 'faust', 'haengen'], seq: [0, 0, 0, 1, 1, 0, 0, 0, 2, 2, 1, 1, 0, 0, 0, 0] };
    case 'kopf': return { gest: ['kopf', 'stirn', 'haengen'], seq: [0, 0, 0, 0, 1, 1, 1, 2, 2, 1, 1, 0, 0, 0, 0, 0] };
    default: return {};
  }
}
const STAND = { telefon: 'telefon', kopf: 'kopf', jubel: 'jubel', zeigen: 'zeigen', arme: 'verschraenkt', papier: 'notiz', reden: 'geste' };

/**
 * Handelssaal (kind: 'kurven' Videowand aus Kacheln, 'kerzen' großer Kerzenchart in der Mitte)
 */
export function handel(kind) {
  return (c, p, pl, r) => {
    const R3 = c.room3, Zw = R3.Zw, half = R3.half, Yc = R3.Yc, items = [];
    const q = qctx(c, p, r.fork('inhalt'));
    const wl = pl.wall, mood = moodOf(p), world = worldy(p);
    const S = screenSet(c, mood, r.fork('monitore'));
    const shirt = (rr, Z) => c.air(c.shade(rr.pick(SHIRTS), [0, 0, -1], 0.9), Z, 0.7);
    const occ = [];        // Bildbereiche von Stehenden und Köpfen (gegen Überdeckung bewegter Teile)
    const bobs = [], swaps = [];
    // im Bild (mit Rand m Meter) bei Tiefe Z?
    const onScr = (X, Z, m = 0.9) => { const x = c.p(X, 0, Z)[0], d = c.sx(m, Z); return x > -d && x < c.W + d; };
    // ------------------------------------------------ Videowand, Weltuhren, Laufband
    items.push({ z: Zw - 0.01, f: () => videoWall(c, p, q, wl, Zw, half, Yc, mood, world, kind, r.fork('wand')) });
    // ------------------------------------------------ Tischreihen
    const z0 = pl.hz0, zEnd = Zw - 2.2, dr = r.fork('tische');
    const nStand = { alarm: 0.34, gut: 0.2, schlecht: 0.14, ruhig: 0.09 }[mood];
    const signs = ['AKTIEN', 'ANLEIHEN', 'DEVISEN', 'ROHSTOFFE', 'DERIVATE'];
    for (let i = 0, zb = z0; zb < zEnd && i < 5; zb += PITCH, i++) {
      const rr = dr.fork(`b${i}`);
      // sichtbare Plätze dieser Reihe (je Seite des Mittelgangs)
      const vis = (Z) => (c.W * 0.5 * Z) / c.f + 0.8;
      const st = [];
      for (let x = AISLE + STW / 2; x + STW / 2 <= half - 0.9; x += STW) for (const sd of [-1, 1]) if (Math.abs(sd * x - c.camX) < vis(zb + 1.2) + 1) st.push(sd * x);
      st.sort((a, b) => a - b);
      const xs = st.length ? [Math.min(...st) - STW / 2, Math.max(...st) + STW / 2] : [0, 0];
      const left = [xs[0], -AISLE], right = [AISLE, xs[1]];
      const big = c.sx(0.54, zb) >= (c.lite ? 30 : 15);
      // Gegenüber (Rücken zur Wand, Blick zur Kamera): meist verdeckt; Stehende ragen über die Bildschirme
      items.push({ z: zb + 1.25, f: ((zb, rr) => () => {
        let s = '';
        for (const X of st) {
          const v = rr();
          const zf = zb + 1.25;
          if (!onScr(X, zf)) continue;
          if (v < nStand * 0.8) {
            const sd = X > c.camX ? -1 : 1, kindS = mood === 'alarm' ? rr.pick(['telefon', 'kopf', 'zeigen', 'telefon']) : mood === 'gut' ? rr.pick(['jubel', 'reden', 'telefon', 'arme']) : rr.pick(['telefon', 'arme', 'reden']);
            const fx = X + rr.range(-0.3, 0.3);
            s += standing(c, fx, zf, rr.fork(`gs${n(X)}`), { coat: rr.pick(SHIRTS), kind: 'hemd', pose: STAND[kindS], m: sd, dir: sd, step: 0.5, shadow: false, ...gestOf(kindS, sd, false, mood), rf: () => rr.fork(`gs${n(X)}`) });
            s += E(...c.p(fx, 1.45, zf), c.sx(0.35, zf), c.sx(0.3, zf), '#9cc8ff', O(0.12));
          } else if (v < 0.85) {
            // Kopf über der Bildschirmwand nur, wenn er dort sichtbar wäre
            const top = c.p(X, 1.32, zf)[1], mon = c.p(X, 1.52, zb)[1];
            if (top < mon) s += seatedFront(c, X + rr.range(-0.12, 0.12), zf, rr.fork(`gf${n(X)}`), shirt(rr, zf), mood);
          }
        }
        return s;
      })(zb, rr.fork('gegen')) });
      // Tisch mit Bildschirmwänden und Kleinkram
      items.push({ z: zb, f: ((zb, rr) => () => {
        let s = bench(c, left[0], left[1], zb) + bench(c, right[0], right[1], zb);
        const acc = { bz: '', use: '', fill: {}, swap: i < 2 ? swaps : null };
        let glow = '', small = '';
        const gid = c.rg([[0, '#9cc8ff', mood === 'alarm' ? 0.2 : 0.3], [1, '#9cc8ff', 0]]);
        for (const X of st) {
          const r2 = rr.fork(`m${n(X)}`);
          if (!onScr(X, zb, 1.1)) continue;
          monitorWall(c, X, zb - 0.02, S, r2, acc, { cols: r2() < 0.8 ? 3 : 2, top2: r2() < 0.25 ? r2.sign() : 0 });
          // Bildschirmlicht auf der Platte
          const [gx, gy] = c.p(X, 0.751, zb - 0.35), gw = c.sx(0.8, zb - 0.35);
          glow += E(gx, gy, gw, gw * 0.18, gid);
          if (!big) continue;
          small += c.lite && c.sx(0.4, zb) < 40 ? '' : keyboardAt(c, X - 0.05, zb - 0.5) + mouse(c, X + 0.3, zb - 0.5);
          if (r2() < 0.85) small += turret(c, X - 0.5, zb - 0.45, r2);
          if (r2() < 0.45) small += cup(c, X + r2.pick([0.5, -0.65]), 0.75, zb - 0.6, r2, zb < 6 && r2() < 0.5);
          if (r2() < 0.3) small += bottle(c, X + r2.pick([0.62, -0.7]), zb - 0.3);
          if (r2() < 0.45) small += papers(c, X + r2.pick([0.42, -0.3]), 0.752, zb - 0.62, r2);
        }
        s += glow + small + P(acc.bz, '#14161b') + acc.use;
        for (const [col, d] of Object.entries(acc.fill)) s += P(d, col);
        // Schimmer auf den Bildschirmen (eine Fläche je Tisch)
        return s;
      })(zb, rr.fork('tisch')) });
      // Händlerinnen und Händler mit dem Rücken zur Kamera (vor der Bildschirmwand)
      items.push({ z: zb - 1.2, f: ((zb, rr) => () => {
        let s = '';
        const zs = zb - 1.2, recent = [];
        for (const X of st) {
          const v = rr(), r2 = rr.fork(`p${n(X)}`);
          if (!onScr(X, zs, 0.5)) continue;
          const pose = pickPose(r2, POSES[mood], recent);
          if (v < 0.9) {
            const opts = { chair: 'office', pose, coat: r2.pick(SHIRTS), kind: r2.chance(0.3) ? 'bluse' : 'hemd', headset: r2() < 0.35, jacket: r2() < 0.18 ? r2.pick(JACKETS) : null };
            c.foot('Stuhl', X, 0, zs);
            const [x, y] = c.p(X, 0.46, zs);
            opts.onHead = (cx, cy, rad, hs) => {
              occ.push([cx - rad * 1.2, cy - rad * 1.3, rad * 2.4, rad * 2.6, zs]);
              if ((pose === 'tippen' || pose === 'maus' || pose === 'drehen' || pose === 'zurueck') && rad >= 4 && !c.lite) bobs.push({ x: cx - rad * 1.45, y: cy - rad * 1.75, w: rad * 2.9, h: rad * 3.1, svg: hs, z: zs });
            };
            s += seatedBack(c, x, y, c.sx(r2.range(1.64, 1.82), zs), r2, zs, opts);
          } else s += emptyChair(c, X + r2.range(-0.12, 0.12), zs - 0.05, r2, r2() < 0.5 ? r2.pick(JACKETS) : null);
        }
        return s;
      })(zb, rr.fork('ruecken')) });
      // Stehende im Gang hinter den Sitzenden: zeigen auf den Bildschirm, reden, telefonieren (bei Krise mehr)
      const nS = Math.round(st.length * nStand * 0.6 + (mood === 'alarm' ? 1 : 0));
      const sr = rr.fork('stehen');
      const used = new Set();
      for (let j = 0; j < nS && st.length; j++) {
        const X = sr.pick(st);
        if (used.has(X)) continue;
        used.add(X);
        const zz = zb - 1.85 - sr.range(0, 0.25), sd = X > c.camX ? -1 : 1;
        const kindS = mood === 'alarm' ? sr.pick(['zeigen', 'kopf', 'telefon', 'zeigen']) : mood === 'gut' ? sr.pick(['jubel', 'reden', 'zeigen', 'arme']) : sr.pick(['zeigen', 'reden', 'papier', 'arme']);
        const fx = X + sd * -0.35;
        if (Math.abs(fx) < AISLE + 0.2 || !onScr(fx, zz, 0.4)) continue;
        items.push({ z: zz, f: ((fx, zz, kindS, sd, rr2, j) => () => {
          const h = c.sx(1.75, zz), [x, y] = c.p(fx, 0, zz);
          occ.push([x - h * 0.25, y - h * 1.3, h * 0.5, h * 1.3, zz]);
          const rf = () => { const q = sr.fork(`s${j}`); q.pick(SHIRTS); q.range(0.35, 0.65); return q; };
          return standing(c, fx, zz, rr2, { coat: rr2.pick(SHIRTS), kind: 'hemd', pose: STAND[kindS], m: sd, back: true, dir: sd, step: rr2.range(0.35, 0.65), ...gestOf(kindS, sd, true, mood), rf });
        })(fx, zz, kindS, sd, sr.fork(`s${j}`), j) });
      }
      // Hängeschilder der Abteilungen über den hinteren Reihen
      if (i === 1 && Yc - 2.3 > 0.5) for (const sd of [-1, 1]) {
        const X = sd * (AISLE + 3.9), txt = signs[(i * 2 + (sd > 0 ? 1 : 0)) % signs.length];
        const col = ['#2f5d8a', '#1f6a5a', '#5a4a8a', '#8a5a2f', c.pal.a1][(i + (sd > 0 ? 2 : 0)) % 5];
        items.push({ z: zb + 0.05, f: () => sign(c, X, zb + 0.05, Yc, txt, col) });
      }
    }
    // ------------------------------------------------ Gespräch im Quergang (zwei Stehende), bei Krise eine Traube
    {
      const gr = r.fork('gruppe'), zb = z0 + PITCH * gr.int(1, 2), zz = zb + 1.8;
      const X = gr.sign() * gr.range(AISLE + 1.4, AISLE + 3.2), k = mood === 'alarm' ? 3 : 2;
      for (let j = 0; j < k; j++) {
        const fx = X + (j - (k - 1) / 2) * 0.62, sd = j % 2 ? -1 : 1;
        const kindS = mood === 'gut' && j === 0 ? 'jubel' : mood === 'alarm' ? gr.pick(['kopf', 'reden', 'telefon']) : gr.pick(['reden', 'papier', 'arme']);
        items.push({ z: zz + j * 0.05, f: ((fx, sd, kindS, rr2, j) => () => standing(c, fx, zz, rr2, { coat: rr2.pick(SHIRTS), kind: 'hemd', pose: STAND[kindS], m: sd, dir: sd, step: 0.5, ...gestOf(kindS, sd, false, mood), rf: () => { const q = gr.fork(`g${j}`); q.pick(SHIRTS); return q; } }))(fx, sd, kindS, gr.fork(`g${j}`), j) });
      }
    }
    // ------------------------------------------------ bewegte Teile: Merkpunkte erst ganz am Ende (nach allem Gezeichneten)
    const lr = r.fork('leben');
    items.push({ z: -1, f: () => {
      const free = (b, z) => !occ.some(([x, y, w, h, oz]) => oz < z - 0.05 && x < b.x + b.w && x + w > b.x && y < b.y + b.h && y + h > b.y);
      let k = 0;
      for (const b of lr.shuffle ? lr.shuffle(bobs) : bobs) { if (k >= 4) break; if (free(b, b.z)) { hook(c, { t: 'bob', x: b.x, y: b.y, w: b.w, h: b.h, svg: b.svg }); k++; } }
      k = 0;
      for (const sw of swaps) {
        if (k >= 4) break;
        const xs = [sw.ta[0], sw.tb[0], sw.td[0], sw.te[0]], ys = [sw.ta[1], sw.tb[1], sw.td[1], sw.te[1]];
        const b = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
        if (b.w < 30 || !free(b, 99) || lr() < 0.5) continue;
        const alt = S.markup(lr.pick(['kurve', 'tabelle', 'terminal', 'kerzen', 'waerme'].filter((x) => x !== sw.k)));
        hook(c, { t: 'swap', ...b, svg: `<g transform="${mat(sw.ta, sw.tb, sw.td)}">${alt}</g>` });
        k++;
      }
      // keine zusätzliche gehende Person in der Animationsebene: als Kopie über dem stehenden Bild lief sie durch Tische
      // und Bildschirme hindurch und wurde beim Ein- und Ausblenden durchsichtig (Qualitätsstandard, docs/GRAFIK.md)
      return '';
    } });
    return { items };
  };
}

/** Tastatur (etwas größer als der allgemeine Baustein, mit Tastenfeld) */
function keyboardAt(c, X, Z) {
  const q = [c.p(X - 0.23, 0.76, Z + 0.08), c.p(X + 0.23, 0.76, Z + 0.08), c.p(X + 0.23, 0.76, Z - 0.08), c.p(X - 0.23, 0.76, Z - 0.08)];
  return P(quad(q), '#2a2d34') + (c.sx(0.46, Z) > 40 ? P(quad([c.p(X - 0.2, 0.765, Z + 0.06), c.p(X + 0.12, 0.765, Z + 0.06), c.p(X + 0.12, 0.765, Z - 0.06), c.p(X - 0.2, 0.765, Z - 0.06)]), '#3e424c') : '');
}

/** Hängeschild über einer Reihe an zwei Seilen */
function sign(c, X, Z, Yc, text, col) {
  const w = Math.max(1.2, text.length * 0.14), y0 = Yc - 0.62, y1 = Yc - 0.38;
  const a = c.p(X - w / 2, y1, Z), b = c.p(X + w / 2, y0, Z), top = c.p(0, Yc, Z)[1];
  let s = Ln(`M${n(a[0] + 2)} ${n(top)}V${n(a[1])}M${n(b[0] - 2)} ${n(top)}V${n(a[1])}`, '#5a5e66', Math.max(0.5, c.sx(0.01, Z)));
  s += R(a[0], a[1], b[0] - a[0], b[1] - a[1], col);
  s += textAt(c, X, y0 + 0.065, Z - 0.01, 0.15, text, '#ffffff', { weight: 800, ls: 1 });
  return s;
}

/**
 * Videowand an der Rückwand: Kacheln (Leitindex groß bzw. Kerzenchart, Wärmekarte bzw. Weltkarte, Kurstabelle,
 * Nachrichtensender mit Bauchbinde, Kurve, Balken), darüber digitale Weltuhren, darunter das LED-Laufband
 */
function videoWall(c, p, q, wl, Zw, half, Yc, mood, world, kind, r) {
  const Zs = Zw - 0.03, W0 = wl.x0, W1 = wl.x1, Y0 = wl.y0, Y1 = wl.y1;
  let s = rq(c, W0 - 0.1, Y0 - 0.1, W1 + 0.1, Y1 + 0.1, Zs + 0.01, '#0c0e12');
  const cols = 6, rows = 2, cw = (W1 - W0) / cols, rh = (Y1 - Y0) / rows, g = 0.035;
  const tile = (c0, r0, cs, rs, fill) => panel(c, W0 + c0 * cw + g, W0 + (c0 + cs) * cw - g, Y0 + r0 * rh + g, Y0 + (r0 + rs) * rh - g, Zs, fill, { frame: 0.015, bezel: '#0c0e12' });
  const alarm = mood === 'alarm';
  s += tile(0, 1, 1, 1, content(c, p, q, world ? 'map' : 'heat'));
  s += tile(0, 0, 1, 1, content(c, p, q, 'table'));
  s += tile(1, 0, 1, 2, content(c, p, q, kind === 'kerzen' ? 'table' : 'bars'));
  s += tile(2, 0, 2, 2, content(c, p, q, kind === 'kerzen' ? 'candles' : 'index'));
  s += tile(4, 1, 2, 1, tv(c, mood, r));
  s += tile(4, 0, 1, 1, content(c, p, q, alarm || world ? 'breaking' : 'chart'));
  s += tile(5, 0, 1, 1, content(c, p, q, world ? 'heat' : 'candles'));
  // Lichtschein der Wand auf Decke und Boden
  const a = c.p(W0, Y1, Zs), b = c.p(W1, Y1, Zs), f = c.p(0, Yc, Zs - 3);
  s += P(`M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}L${n(b[0] + (b[0] - c.cx) * 0.25)} ${n(f[1])}L${n(a[0] + (a[0] - c.cx) * 0.25)} ${n(f[1])}z`, c.lgu([[0, '#9cc0ff', 0.14], [1, '#9cc0ff', 0]], 0, a[1], 0, f[1]));
  // digitale Weltuhren über der Wand (erfundene Orte)
  if (Yc - Y1 > 0.2) {
    const yA = Y1 + 0.06, yB = Math.min(Yc - 0.05, Y1 + 0.28);
    s += rq(c, W0, yA, W1, yB, Zs, '#07080b');
    const names = ['WIBORIEN', 'NORDMARK', 'VALDORIA', 'OSTRAVIEN', 'SÜDMEER'], base = r.int(6, 17), min = r.int(0, 59);
    names.forEach((nm, i) => {
      const X = W0 + (W1 - W0) * (i + 0.5) / 5, t = `${String((base + [0, -1, 1, 3, 7][i] + 24) % 24).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      s += textAt(c, X - 0.5, yA + 0.05, Zs - 0.01, 0.12, nm, '#9aa4b2', { weight: 700, anchor: 'middle' }) + textAt(c, X + 0.45, yA + 0.05, Zs - 0.01, 0.15, t, '#ff9a3a', { weight: 800, anchor: 'middle' });
    });
  }
  // Laufband über die ganze Rückwand
  s += tickerBand(c, p, -half + 0.3, half - 0.3, Y0 - 0.36, Y0 - 0.12, Zw - 0.04, r);
  return s;
}

/** Fernsehbild eines erfundenen Nachrichtensenders: Studio, Sprecher, Bauchbinde, Senderkennung „W24“ */
function tv(c, mood, r) {
  const alarm = mood === 'alarm';
  return (x, y, w, h) => {
    let s = R(x, y, w, h, c.lgu([[0, '#28508a'], [1, '#0f2448']], x, y, x, y + h));
    s += R(x, y + h * 0.62, w, h * 0.38, '#0d1d3a', O(0.8));
    // Sprecherin bzw. Sprecher (Brustbild im Stil der Szenenköpfe, erfunden) links im Bild wie in der Nachrichtensendung:
    // Augen auf etwa einem Drittel der Höhe, Kopf gut ein Drittel hoch, Schultern unter der Bauchbinde; Grafik rechts
    const k1 = r.pick(['a', 'b', 'c', 'd']), k2 = r.pick(['e', 'f', 'g', 'h']);
    s += bust3(x + w * 0.3, y + h, h * 0.98, `tv${k1}${k2}${Math.round(x)}`, { def: c.def, lit: c.side ?? 1 });
    s += R(x + w * 0.58, y + h * 0.16, w * 0.36, h * 0.4, '#0b1322', O(0.85));
    s += Ln(`M${n(x + w * 0.6)} ${n(y + h * (alarm ? 0.24 : 0.48))}l${n(w * 0.1)} ${n(h * 0.06)}l${n(w * 0.08)} ${n(alarm ? h * 0.12 : -h * 0.1)}l${n(w * 0.1)} ${n(alarm ? h * 0.1 : -h * 0.12)}`, alarm || mood === 'schlecht' ? '#ff5a52' : '#3fd18a', Math.max(0.7, h * 0.025));
    // Bauchbinde und Senderkennung
    s += R(x, y + h * 0.74, w, h * 0.16, alarm ? '#c0262d' : '#f2f2ee') + R(x, y + h * 0.9, w, h * 0.1, '#0b1322');
    s += Ln(`M${n(x + w * 0.05)} ${n(y + h * 0.82)}h${n(w * 0.5)}`, alarm ? '#ffffff' : '#2a2e36', Math.max(0.7, h * 0.05), O(0.85));
    s += R(x + w * 0.84, y + h * 0.05, w * 0.12, h * 0.12, '#c0262d');
    if (h > 40) s += `<text x="${n(x + w * 0.9)}" y="${n(y + h * 0.145)}" text-anchor="middle" font-size="${n(h * 0.08)}" font-weight="800" ${FONT} fill="#fff">W24</text>`;
    return s;
  };
}
