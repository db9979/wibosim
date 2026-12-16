// Stufe 3 („Illustration“): gemeinsame Teile aller Kulissen. Licht nach Tageszeit und Wetter (eine Lichtquelle, eine
// Schattenrichtung), Kamera nach Bildausschnitt (ein Horizont, ein Fluchtpunkt), Himmel mit Wolken hinter allem,
// Wetter (Regen und Schnee im Wind, Nebel am Boden, Blitz in der Ferne), Schatten auf dem Boden, Menschen, Bäume,
// Laternen und das Hauptmotiv der Meldung. Alle Entscheidungen hängen nur vom Plan ab; die Detailstufe (Liste oder
// groß) ändert nur Struktur und Weichzeichnung, nie Lage oder Anzahl der Dinge im Bild.
import { mix, lighten, darken, rgb } from '../color.js';
import { SKIN3, HAIR3 } from './kopf.js';
import { PALETTES } from '../palette.js';
import { standing } from './figur.js';
import { waveFlag } from './film.js';
import { glow, person, tree, grain, vignette, grade as kitGrade, n, dq, P, R, C, E, Ln, G, O, clamp, circ, bumpy } from './kit.js';

export const W = 1280, H = 720;

/**
 * Licht je Tageszeit. sun: Richtung zur Lichtquelle (x rechts, y oben, z in die Tiefe); diffus = kein Schlagschatten,
 * nur Kontaktschatten. shA: Deckkraft der Schlagschatten. win: Anteil erleuchteter Fenster. lamps: Laternen an.
 */
const LOOK = {
  day: { sky: ['#3d7cc2', '#5f98d2', '#9cc2e4', '#d6e6f1'], sun: [0.55, 0.75, -0.4], sunCol: '#fff1cf', skyCol: '#9cc4e8', amb: 0.6, lk: 1.6, haze: '#cddcea', hazeZ: 560, shA: 0.34, win: 0, cloud: '#ffffff', cloudSh: '#b6cbe0', warm: '#ffe2a8', cool: '#3a5a8a', ground: 1 },
  dawn: { sky: ['#3a4a80', '#7b78a8', '#d498a0', '#f6c39a', '#ffe1b4'], sun: [0.45, 0.17, 1], sunCol: '#ffc890', skyCol: '#7c82b8', amb: 0.5, lk: 1.4, haze: '#e6b8a6', hazeZ: 620, shA: 0.3, win: 0.12, cloud: '#ffd2b8', cloudSh: '#8c7ea6', warm: '#ffb878', cool: '#46407a', disk: '#fff0cc', ground: 0.86 },
  dusk: { sky: ['#25284f', '#433f73', '#7a4f7e', '#c0607a', '#ec8a5c', '#ffbf72'], sun: [0.45, 0.16, 1], sunCol: '#ffb070', skyCol: '#5a4a7e', amb: 0.46, lk: 1.4, haze: '#d78c7c', hazeZ: 700, shA: 0.3, win: 0.3, lamps: true, cloud: '#f2a07e', cloudSh: '#5a4672', warm: '#ff9a5a', cool: '#3a2f66', disk: '#fff0c8', ground: 0.7 },
  night: { sky: ['#060a1c', '#0c1531', '#18244c', '#2a3868'], sun: [0.4, 0.42, 1], sunCol: '#a9bcff', skyCol: '#1c2850', amb: 0.3, lk: 0.55, haze: '#27325c', hazeZ: 900, shA: 0.14, win: 0.5, lamps: true, night: true, cloud: '#37406a', cloudSh: '#1a2142', warm: '#ffcf7a', cool: '#0a1030', moon: true, ground: 0.34 },
  overcast: { sky: ['#7b8794', '#98a3af', '#c0c8d0', '#dbe0e6'], sun: [0.3, 1, -0.2], diffuse: true, sunCol: null, skyCol: '#b8c2cc', amb: 0.74, lk: 0.3, haze: '#c7ced6', hazeZ: 420, shA: 0, win: 0.08, cloud: '#cfd5dc', cloudSh: '#8e98a4', warm: '#f2ead8', cool: '#4a5666', ground: 0.82 },
  rain: { sky: ['#4a5664', '#65717e', '#88939f', '#a8b1bb'], sun: [0.3, 1, -0.2], diffuse: true, sunCol: null, skyCol: '#98a4b0', amb: 0.66, lk: 0.25, haze: '#97a2ad', hazeZ: 300, shA: 0, win: 0.22, lamps: true, wet: true, wx: 'rain', cloud: '#8b96a3', cloudSh: '#58626e', warm: '#e8dcc0', cool: '#2e3a4c', ground: 0.66 },
  storm: { sky: ['#1a2029', '#2c3441', '#485262', '#68727f'], sun: [0.3, 1, -0.2], diffuse: true, sunCol: null, skyCol: '#4e5868', amb: 0.52, lk: 0.2, haze: '#55606d', hazeZ: 260, shA: 0, win: 0.3, lamps: true, wet: true, wx: 'storm', cloud: '#59636f', cloudSh: '#262d38', warm: '#d8d0c0', cool: '#121a28', ground: 0.5 },
  snow: { sky: ['#a7b4c4', '#c1cbd7', '#dbe2ea', '#edf0f4'], sun: [0.3, 1, -0.2], diffuse: true, sunCol: null, skyCol: '#c9d3de', amb: 0.8, lk: 0.3, haze: '#dce3eb', hazeZ: 280, shA: 0, win: 0.15, snow: true, wx: 'snow', cloud: '#dfe5ec', cloudSh: '#a6b1bf', warm: '#fff4e4', cool: '#6a7c96', ground: 0.95 },
  fog: { sky: ['#b7bdc4', '#cbd0d5', '#dde1e4', '#e8eaec'], sun: [0.3, 1, -0.2], diffuse: true, sunCol: null, skyCol: '#d4d9de', amb: 0.8, lk: 0.25, haze: '#e0e3e6', hazeZ: 95, shA: 0, win: 0.1, lamps: true, wx: 'fog', cloud: '#e4e7ea', cloudSh: '#c2c8ce', warm: '#f6efe2', cool: '#7a8590', ground: 0.86 },
};
export const TOD_V3 = Object.keys(LOOK);

/** Kamera je Bildausschnitt: Horizont (Anteil der Höhe), Augenhöhe in m, Brennweite in px */
const CAM = {
  wide: { hz: 0.585, camY: 3.4, f: 860 },
  close: { hz: 0.6, camY: 2.3, f: 980 },
  low: { hz: 0.69, camY: 1.25, f: 900 },
  high: { hz: 0.47, camY: 12, f: 860 },
};

const COATS = ['#3b4a6b', '#8c3b3b', '#c79a48', '#4f6d4f', '#6b4f7a', '#2f2f35', '#b56d4a', '#5d7f9a', '#d8cfc0', '#8a8f96', '#2d5d8c', '#7a3b5e'];
// Haut- und Haarfarben der Passanten: dieselbe breite Auswahl wie die Figuren (kopf.js)
const SKIN = SKIN3, HAIR = HAIR3;

/** Licht, Kamera und Farben zu einem Plan (billig, ohne Zeichnen) */
export function setup(p, r) {
  const T = LOOK[p.tod] ?? LOOK.day;
  const cam = CAM[p.framing] ?? CAM.wide;
  const side = r.sign();
  const sun = [T.sun[0] * side, T.sun[1], T.sun[2]];
  let wind = r.range(-1, 1);
  if (T.wx === 'storm') wind = (wind < 0 ? -1 : 1) * r.range(0.65, 1);
  const pal = PALETTES[p.pal] ?? PALETTES[0];
  // Stimmung: gute Nachricht etwas wärmer und heller, schlechte kühler und dunkler
  const mood = p.mood ?? 0;
  return { T, cam, side, sun, wind, pal, mood, hz: Math.round(H * (cam.hz + r.range(-0.02, 0.02))) };
}

// ---------------------------------------------------------------------------------------------- Himmel
/**
 * Himmel wie im Foto: Verlauf vom tiefen Zenit zum hellen Dunst am Horizont (Luft streut dort am meisten), Lichthof
 * der Sonne bzw. des Mondes, Sterne; Sonnenscheibe nur, wenn sie im Bild steht, dann mit Streulicht in drei Weiten
 * (Hof, Glanz, Scheibe mit hellem Kern) und einem flachen, warmen Lichtband am Horizont unter ihr.
 */
export function skyLayer(c) {
  const T = c.T, r = c.r.fork('himmel');
  const bottom = c.hz + 6;
  // Dunst am Horizont (im Verlauf selbst): zum Horizont heller und weniger gesättigt; nachts Streulicht der Stadt,
  // bei Nebel und Regen dicht
  const hzA = T.wx === 'fog' ? 0.7 : T.diffuse ? 0.45 : T.night ? 0.3 : 0.5;
  const hzCol = T.night ? mix(T.haze, '#7a6070', 0.35) : lighten(T.haze, T.diffuse ? 0.05 : 0.12);
  const k = T.sky.length - 1, at = (t) => { const i = Math.min(k - 1, Math.floor(t * k)); return mix(T.sky[i], T.sky[i + 1], t * k - i); };
  const ts = [...new Set([...T.sky.map((_, i) => i / k), 0.7, 0.86, 0.96])].sort((a, b) => a - b);
  let s = R(0, 0, W, bottom, c.lgu(ts.map((t) => [n(t), mix(at(t), hzCol, hzA * Math.pow(Math.max(0, (t - 0.45) / 0.55), 1.6))]), 0, 0, 0, bottom));
  const sp = c.sunScreen;
  if (T.diffuse) {
    // heller Fleck hinter der Wolkendecke auf der Lichtseite
    s += R(0, 0, W, bottom, c.rgu([[0, lighten(T.sky[3], 0.35), 0.5], [1, T.sky[3], 0]], c.side > 0 ? W * 0.82 : W * 0.18, c.hz * 0.15, W * 0.55, 0.6));
  } else if (T.moon) {
    // Sterne als Punkte (runde Strichenden), nach Helligkeit und Größe gebündelt: ein Pfad je Stufe statt eines
    // Kreises je Stern (ein Fünftel des Textes)
    const lv = new Map();
    for (let i = 0; i < (c.lite ? 70 : 140); i++) {
      const x = r.range(0, W), y = Math.pow(r(), 1.5) * (c.hz - 40), a = r.range(0.3, 0.95), rad = r.range(0.6, 1.6);
      const k = `${Math.round(a * (1 - y / c.hz) * 5)}|${rad > 1.1 ? 1 : 0}`;
      lv.set(k, (lv.get(k) ?? '') + `M${Math.round(x)} ${Math.round(y)}h.01`);
    }
    for (const [k, d] of lv) { const [a, b] = k.split('|'); if (+a) s += Ln(d, '#ffffff', b === '1' ? 2.7 : 1.7, O(a / 5) + ' stroke-linecap="round"'); }
    // Mond mit Hof (Streulicht in der Luft) und angedeuteten Flecken
    s += C(sp[0], sp[1], 170, c.rg([[0, '#c8d4ff', 0.22], [0.35, '#c8d4ff', 0.08], [1, '#c8d4ff', 0]])) + C(sp[0], sp[1], 46, c.rg([[0, '#e8eeff', 0.35], [1, '#e8eeff', 0]]));
    s += C(sp[0], sp[1], 17, '#eef0f8') + C(sp[0] + 5, sp[1] - 3, 15, T.sky[1], O(0.18)) + (c.lite ? '' : C(sp[0] - 5, sp[1] + 4, 4, '#cfd4e2', O(0.6)) + C(sp[0] + 2, sp[1] - 6, 3, '#d6dae6', O(0.5)));
  } else if (sp[1] < c.hz && sp[0] > -200 && sp[0] < W + 200 && T.disk) {
    // Streulicht: weiter Hof über den halben Himmel, Glanz um die Scheibe, warmes Band am Horizont unter der Sonne
    s += R(0, 0, W, bottom, c.rgu([[0, T.sunCol, 0.8], [0.25, T.sunCol, 0.3], [1, T.sunCol, 0]], sp[0], sp[1], 640, 0.62));
    s += R(0, c.hz - 120, W, 126, c.rgu([[0, lighten(T.sunCol, 0.2), 0.55], [0.4, T.sunCol, 0.2], [1, T.sunCol, 0]], sp[0], c.hz, 620, 0.16));
    s += C(sp[0], sp[1], 110, c.rg([[0, '#fff4d8', 0.95], [0.18, '#fff0cc', 0.6], [0.45, T.sunCol, 0.22], [1, T.sunCol, 0]]));
    s += C(sp[0], sp[1], 22, c.rg([[0, '#fffdf4'], [0.7, T.disk], [1, mix(T.disk, T.sunCol, 0.5)]]));
  } else {
    // Sonne hinter der Kamera: heller Himmel auf der Lichtseite
    s += R(0, 0, W, bottom, c.rgu([[0, '#fff6dc', 0.55], [1, '#fff6dc', 0]], c.side > 0 ? W * 1.05 : -W * 0.05, -120, 900, 0.8));
  }
  return s;
}

/**
 * Haufenwolke mit Volumen: Grundkörper im Schatten, darüber die beleuchteten Ballen (zur Lichtseite versetzt), oben
 * helle Kuppen (in der Dämmerung warm von der tiefen Sonne), unten eine flache, dunklere Unterseite. Großbild weich
 * gezeichnet; das Listenbild bekommt dieselben Lagen ohne Weichzeichner.
 */
function cloud3(c, x, y, w, T, lit, r) {
  const blobs = [];
  const k = 7;
  for (let i = 0; i < k; i++) {
    const t = i / (k - 1), hump = Math.sin(Math.PI * t);
    const br = w * (0.09 + 0.15 * hump) * r.range(0.8, 1.15);
    blobs.push([x - w / 2 + w * t + r.range(-w * 0.04, w * 0.04), y - br * 0.35 - hump * w * 0.08, br]);
  }
  // Kuppen: zwei, drei Türmchen oben auf der Wolke
  for (let i = 0, m = r.int(2, 3); i < m; i++) { const bx = x + r.range(-0.22, 0.22) * w, br = w * r.range(0.08, 0.13); blobs.push([bx, y - w * 0.17 - br * 0.6, br]); }
  const base = y + w * 0.02;
  const ring = (bx, by, br) => circ(bx, by, br);
  const body = blobs.map(([bx, by, br]) => ring(bx, by, br)).join('') + `M${n(x - w / 2)} ${n(base - w * 0.1)}h${n(w)}v${n(w * 0.1)}h${n(-w)}z`;
  const sh = mix(T.cloudSh, T.cloud, 0.1), top = T.disk && T.sunCol ? mix(lighten(T.cloud, 0.1), T.sunCol, 0.4) : lighten(T.cloud, 0.12);
  // beleuchtete Ballen kleiner und zur Licht- und Oberseite versetzt: der Schattenkörper bleibt unten und auf der
  // abgewandten Seite sichtbar (Volumen statt flacher Fläche)
  const lb = blobs.map(([bx, by, br]) => ring(bx + lit * br * 0.2, by - br * 0.26, br * 0.74)).join('');
  const hi = blobs.filter(([, by]) => by < y - w * 0.05).slice(-5).map(([bx, by, br]) => ring(bx + lit * br * 0.32, by - br * 0.46, br * 0.46)).join('');
  let inner = P(body, sh) + P(lb, c.lg([[0, T.cloud], [0.7, mix(T.cloud, T.cloudSh, 0.3)], [1, mix(T.cloud, T.cloudSh, 0.55)]])) + P(hi, top, O(0.85));
  // Unterseite: dunkler, flach, nach oben weich in die Wolke übergehend
  inner += G(R(x - w, base - w * 0.2, w * 2, w * 0.2, c.lgu([[0, T.cloudSh, 0], [0.6, T.cloudSh, 0.6], [1, darken(T.cloudSh, 0.12), 0.95]], 0, base - w * 0.2, 0, base)), `clip-path="${c.clip(body)}"`);
  const flat = c.clip(`M${n(x - w)} ${n(base)}V${n(y - w)}H${n(x + w)}V${n(base)}z`);
  return G(c.lite ? inner : G(inner, `filter="${c.blur(2.2)}"`), `clip-path="${flat}"`);
}

/** Wolken liegen hinter allem und enden mindestens 40 px über dem Horizont (nie unter Dächern oder vor Häusern) */
export function cloudLayer(c) {
  const T = c.T, r = c.r.fork('wolken'), lit = -c.side;
  const top = c.hz - 40;
  let s = '';
  if (T.diffuse || c.tod === 'overcast') {
    // geschlossene Decke aus flachen Bändern: oben dunkler und schwerer, zum Horizont heller und dünner; jedes Band
    // mit heller Oberkante und dunklerer Unterseite (Volumen)
    const k = T.wx === 'storm' ? 9 : 7;
    for (let i = 0; i < k; i++) {
      const t = i / (k - 1), y = 20 + t * (top - 60), w = r.range(420, 900), x = r.range(-300, W - 100), h = r.range(18, 40) * (1 - t * 0.4);
      const col = mix(T.cloudSh, T.cloud, t * 0.8);
      const d = `M${n(x)} ${n(y)}q${n(w * 0.25)} ${n(-h * 1.6)} ${n(w * 0.5)} ${n(-h * 0.4)}q${n(w * 0.2)} ${n(-h * 1.2)} ${n(w * 0.5)} ${n(h * 0.4)}q${n(-w * 0.5)} ${n(h * 0.9)} ${n(-w)} 0z`;
      s += P(d, c.lg([[0, lighten(col, 0.12)], [0.5, col], [1, darken(col, 0.2)]]), c.lite ? O(0.85) : ` filter="${c.blur(3)}" opacity=".9"`);
    }
    return s;
  }
  const k = T.moon ? r.int(1, 3) : r.int(2, 5);
  for (let i = 0; i < k; i++) {
    const w = r.range(120, 260), x = r.range(60, W - 60), y = r.range(70, Math.max(90, top - w * 0.15));
    s += cloud3(c, x, y, w, T, lit, r.fork(`w${i}`));
  }
  // flache Schleier am Horizont (Dämmerung)
  if (c.tod === 'dusk' || c.tod === 'dawn') {
    for (let i = 0; i < 5; i++) {
      const y = top - r.range(10, 120), w = r.range(300, 700), x = r.range(-200, W);
      s += Ln(`M${n(x)} ${n(y)}q${n(w / 2)} -6 ${n(w)} 0`, mix(T.cloud, '#ffe0b0', 0.4), r.range(3, 7), O(0.5) + ' stroke-linecap="round"');
    }
  }
  return s;
}

// ---------------------------------------------------------------------------------------------- Schatten
/** Abfall der Umgebungsverdeckung: dunkel am Fußpunkt, nach außen weich auslaufend (kein harter Rand) */
const aoStops = (a) => [[0, '#0a0f1e', a], [0.3, '#0a0f1e', q2(a * 0.66)], [0.65, '#0a0f1e', q2(a * 0.2)], [1, '#0a0f1e', 0]];
// Deckkraft in Stufen von 0,04: wenige gemeinsame Verläufe statt vieler fast gleicher
const q2 = (v) => Math.round(v * 25) / 25;
/**
 * Kontaktschatten (Umgebungsverdeckung) unter einem Fußpunkt: Breite w, Tiefe d in m. Wie im Foto ein dunkler Kern
 * direkt unter dem Ding, der in einem weiten, weichen Hof ausläuft (Himmelslicht wird ringsum abgeschattet).
 * Stärke nach Licht (c.aoK): bei bedecktem Himmel kräftig (das einzige Licht kommt von oben), nachts schwächer.
 */
export function contact(c, X, Y, Z, w, d = w * 0.6, a = 0.42) {
  const [x, y] = c.p(X, Y, Z);
  const rx = c.sx(w / 2, Z), ry = Math.max(1, rx * (c.p(X, Y, Z - d / 2)[1] - c.p(X, Y, Z + d / 2)[1]) / Math.max(1, 2 * rx));
  const A = q2(a * (c.aoK ?? 1));
  if (A <= 0) return '';
  return E(x, y, rx * 1.4, ry * 1.5, c.rg(aoStops(A)));
}
/**
 * Umgebungsverdeckung am Wandfuß: dunkler Streifen auf dem Boden vor einer Wand (x0…x1 bei Tiefe z, Boden Y), weich
 * zur Kamera hin auslaufend (Tiefe dm in m). Liegt in der Schattenebene (wird dort weich gezeichnet).
 */
export function aoFoot(c, x0, x1, z, Y = 0, a = 0.3, dm = 0.9) {
  const A = q2(a * (c.aoK ?? 1));
  if (A <= 0 || z - dm < 1.2) return '';
  const pts = [c.p(x0 - 0.15, Y, z), c.p(x1 + 0.15, Y, z), c.p(x1 + 0.15, Y, z - dm), c.p(x0 - 0.15, Y, z - dm)];
  if (Math.abs(pts[2][1] - pts[1][1]) < 0.6) return '';
  return P(dq(pts), c.lg([[0, '#0a0f1e', A], [0.45, '#0a0f1e', q2(A * 0.35)], [1, '#0a0f1e', 0]], 0, 0, 0, 1));
}
/**
 * Schlagschatten eines Quaders (Grundfläche x0…x1, z0…z1, Höhe h über dem Boden Y) auf den Boden. Halbschatten: der
 * Schatten ist am Fuß des Dings dunkel und läuft zur Spitze hin heller aus (das Licht der Sonnenscheibe und des
 * Himmels greift dort um die Kante); weich gezeichnet wird er in der Schattenebene.
 */
export function castBox(c, x0, x1, z0, z1, h, Y = 0) {
  if (!c.shA) return '';
  const [dx, dz] = c.shadowV;
  const pts = [];
  for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) {
    pts.push([x, z]);
    pts.push([x + dx * h, z + dz * h]);
  }
  const img = pts.map(([x, z]) => c.p(x, Y, Math.max(1.2, z)));
  // Richtung Fuß → Spitze im Bild, in 8 Stufen (gemeinsame Verläufe statt einem je Schatten)
  const xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, b = c.p(xm, Y, Math.max(1.2, zm)), t = c.p(xm + dx * h, Y, Math.max(1.2, zm + dz * h));
  const ang = Math.round((Math.atan2(t[1] - b[1], t[0] - b[0]) / (Math.PI * 2)) * 8) / 8 * Math.PI * 2;
  const long = Math.hypot(t[0] - b[0], t[1] - b[1]) > c.sx(Math.max(x1 - x0, z1 - z0), Math.max(1.2, zm)) * 1.2;
  if (!long) return P(dq(hull(img)), c.shCol);
  const ux = Math.round(Math.cos(ang) * 50) / 100, uy = Math.round(Math.sin(ang) * 50) / 100;
  return P(dq(hull(img)), c.lg([[0.2, c.shCol], [1, c.shCol, 0.42]], n2(0.5 - ux), n2(0.5 - uy), n2(0.5 + ux), n2(0.5 + uy)));
}
const n2 = (v) => Math.round(v * 100) / 100;
/**
 * Licht einer senkrechten Fläche wie im Foto (über die Grundfarbe gelegt): oben etwas Himmelslicht, am Fuß
 * Umgebungsverdeckung (nur wenn die Fläche auf dem Boden steht: ground), dazu bei Gegenlicht eine helle Kante oben
 * und auf der Sonnenseite. nm: Name der Fläche aus c.box, F: Fläche, w × h in m. Kleine Flächen bleiben unberührt.
 */
export function faceLight(c, nm, F, w, h, Z, ground = true) {
  if (nm === 'top' || c.mirror != null) return '';
  const a = F.pt(0, 0), b = F.pt(w, h), px = Math.abs(a[1] - b[1]);
  if (px < (c.lite ? 90 : 56) || Math.abs(a[0] - b[0]) < 24) return '';
  const st = [];
  const sky = c.skyK ?? 0;
  let ao = ground ? q2(0.36 * (c.aoK ?? 1)) : 0;
  if (sky > 0) st.push([0, lighten(c.T.skyCol, 0.25), sky], [0.3, lighten(c.T.skyCol, 0.25), 0]);
  if (ao > 0) {
    // niedrige Flächen (Stufen, Sockel) nur schwach: die Verdeckung reicht etwa einen Meter hoch
    ao = q2(ao * clamp(h / 2.2, 0.35, 1));
    const f = Math.round(clamp(1.1 / Math.max(0.5, h), 0.1, 0.4) * 10) / 10;
    st.push([n2(1 - f), '#0a0f1e', 0], [n2(1 - f * 0.4), '#0a0f1e', q2(ao * 0.4)], [1, '#0a0f1e', ao]);
  }
  let s = st.length ? P(F.q(0, 0, w, h), c.lg(st, 0, 0, 0, 1)) : '';
  // Gegenlicht- bzw. Lichtkante: Oberkante und die Kante zur Sonne hin
  const rk = c.rimK ?? 0;
  if (rk > 0.15 && !c.lite && px > 110) {
    const lw = Math.max(0.7, Math.min(2.4, c.sx(0.07, Z)));
    let d = `M${n(F.pt(0, h)[0])} ${n(F.pt(0, h)[1])}L${n(F.pt(w, h)[0])} ${n(F.pt(w, h)[1])}`;
    // Vorderseite: senkrechte Kante auf der Sonnenseite; Seitenflächen: ihre äußere Kante, wenn sie zur Sonne zeigen
    if (nm === 'front') { const u = c.side > 0 ? w : 0; d += `M${n(F.pt(u, 0)[0])} ${n(F.pt(u, 0)[1])}L${n(F.pt(u, h)[0])} ${n(F.pt(u, h)[1])}`; }
    else if ((nm === 'left' && c.side < 0) || (nm === 'right' && c.side > 0)) d += `M${n(F.pt(0, 0)[0])} ${n(F.pt(0, 0)[1])}L${n(F.pt(0, h)[0])} ${n(F.pt(0, h)[1])}`;
    s += Ln(d, c.air(c.rimCol, Z, 0.6), lw, O(Math.min(0.75, rk * 0.6)) + ' stroke-linecap="round"');
  }
  return s;
}
/** Schlagschatten eines senkrechten Stabs (Mast, Stamm) mit Breite w */
export function castPole(c, X, Z, h, w, Y = 0) { return castBox(c, X - w / 2, X + w / 2, Z - w / 2, Z + w / 2, h, Y); }
/** konvexe Hülle (Bildpunkte) */
function hull(pts) {
  const a = pts.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cr = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const lo = [], up = [];
  for (const p of a) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = a.length - 1; i >= 0; i--) { const p = a[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

// ---------------------------------------------------------------------------------------------- Dinge im Raum
/** Mensch an (X, Z) auf dem Boden der Kulisse; o: { dir, back, umbrella } */
export function human(c, X, Z, r, o = {}) {
  // Passantinnen und Passanten mit Gelenk-Skelett (koerper.js über figur.standing): vollständiger Körper, deckend,
  // Füße auf dem Boden; Haltung aus einer kleinen Auswahl (gehen, stehen, telefonieren, aufs Telefon schauen)
  const wet = c.T.wx === 'rain' || c.T.wx === 'storm';
  const umbrella = o.umbrella ?? (wet && r.chance(0.65) ? r.pick(['#2a3550', '#7a2f2f', '#2f5a4a', '#1e1e24', c.pal.a1]) : null);
  const walk = r.chance(0.5);
  const pose = umbrella ? undefined : walk ? 'gehen' : r.weighted([['haengen', 3], ['handy2', 1.2], ['telefon', 0.8], ['verschraenkt', 0.8], ['huefte', 0.5]]);
  const back = o.back ?? r.chance(0.3);
  const dir = o.dir ?? r.sign();
  return standing(c, X, Z, r, { back, dir, m: dir, pose, walk, umbrella, kind: r.pick(['jacke', 'jacke', 'sakko', 'pulli', 'hemd']) });
}

/** Laubbaum (bzw. im Schnee kahle Krone mit Schnee) mit Stamm auf dem Boden */
export function streetTree(c, X, Z, r, hm = 7, lod = 0) {
  const Y = c.ground(X, Z);
  c.foot('Baum', X, Y, Z);
  const [x, y] = c.p(X, Y, Z);
  const h = c.sx(hm * r.range(0.85, 1.15), Z);
  const T = c.T;
  let leaf = c.air(T.snow ? '#7d8c78' : c.tod === 'night' ? '#2c4a3a' : '#4f8a4a', Z, 0.9);
  if (c.tod === 'dusk' || c.tod === 'dawn') leaf = mix(leaf, '#a07040', 0.25);
  // Kronenschatten: fällt er bei tiefer Sonne zur Kamera hin hinter die Bildebene, entfällt er (sonst stünde er gespiegelt am Himmel)
  const zS = Z + c.shadowV[1] * hm * 0.62;
  // Kronenschatten mit weichem Rand (Halbschatten: Licht fällt durch das Laub am Rand der Krone)
  let s = c.shadowOn(contact(c, X, Y, Z, 1.6, 1.2, 0.3) + (c.shA && zS > Math.max(1.2, Z * 0.5) ? E(...c.p(X + c.shadowV[0] * hm * 0.62, Y, zS), c.sx(hm * 0.36, Z), Math.max(2, c.sx(hm * 0.36, Z) * 0.25), c.rg([[0, c.shCol], [0.55, c.shCol, 0.9], [1, c.shCol, 0]])) : ''));
  const o = { leaf, lit: c.side, r, rim: c.T.sunCol ? lighten(c.T.sunCol, 0.3) : null, shadow: false, trunk: c.air('#5a4636', Z, 0.8) };
  const L = lod || (c.lite || h < 70 ? 2 : 3);
  // Winter: Laubbäume kahl mit Schnee auf den Ästen, auf dem Land auch Nadelbäume mit Schnee auf den Etagen
  if (T.snow) return s + (c.conifers && r.chance(0.45) ? conifer(c, x, y, h, r, Z) : winterTree(c, x, y, h, r, Z, L));
  // Detailstufe nach Bildgröße: kleine (ferne) Bäume und Kübelpflanzen mit glatten Ballen (spart viel Text)
  s += tree({ ...c, L }, x, y, h, o);
  return s;
}

/** Schneefarbe je Seite: Lichtseite hell, Schattenseite bläulich */
const snowCol = (c, Z, lit) => c.air(lit ? '#f6f9fc' : '#c4d0de', Z, 0.9);

/**
 * Kahler Laubbaum im Winter: Stamm, Äste in Gabelungen (deterministisch), Schnee liegt als schmale Auflage oben auf
 * den flachen Ästen und in den Astgabeln, an den Rändern unterbrochen; Lichtseite hell, Schattenseite bläulich.
 */
export function winterTree(c, x, y, h, r, Z, L = 2) {
  const lx = c.side ?? -1, trunk = c.air('#4e4036', Z, 0.8);
  const segs = [];   // [x0, y0, x1, y1, Breite]
  const grow = (x0, y0, ang, len, w, d) => {
    const x1 = x0 + Math.cos(ang) * len, y1 = y0 - Math.sin(ang) * len;
    segs.push([x0, y0, x1, y1, w]);
    if (d <= 0 || len < 2.5) return;
    const k = d >= 3 ? 3 : 2;
    for (let i = 0; i < k; i++) {
      const spread = k === 3 ? (i - 1) * 0.62 : (i ? 0.48 : -0.48);
      grow(x1, y1, ang + spread + r.range(-0.18, 0.18), len * r.range(0.62, 0.78), w * 0.62, d - 1);
    }
  };
  const tw = Math.max(1, h * 0.034), fork = y - h * 0.42;
  segs.push([x, y, x, fork, tw]);
  const depth = L >= 3 && h > 160 ? 5 : h < 40 ? 3 : 4;
  grow(x, fork, Math.PI / 2 + r.range(-0.25, -0.05), h * 0.24, tw * 0.75, depth);
  grow(x, fork + h * 0.04, Math.PI / 2 + r.range(0.3, 0.55), h * 0.2, tw * 0.6, depth - 1);
  grow(x, fork + h * 0.07, Math.PI / 2 - r.range(0.45, 0.7), h * 0.19, tw * 0.58, depth - 1);
  // Äste nach Stärke gebündelt (wenige Pfade)
  const byW = new Map();
  for (const [x0, y0, x1, y1, w] of segs) { const k = Math.max(0.5, Math.round(w * 2) / 2); byW.set(k, (byW.get(k) ?? '') + `M${n(x0)} ${n(y0)}L${n(x1)} ${n(y1)}`); }
  let s = '';
  for (const [w, d] of byW) s += Ln(d, trunk, w, ' stroke-linecap="round"');
  // Schnee: oben auf flachen Ästen (nicht auf steilen), unterbrochen, Lichtseite hell
  let hi = '', lo = '', fk = '';
  for (const [x0, y0, x1, y1, w] of segs) {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    if (len < 3 || Math.abs(dy) > len * 0.82) continue;   // steile Äste halten keinen Schnee
    const a = r.range(0.05, 0.25), b = r.range(0.7, 0.95), off = w * 0.55 + 0.4;
    const seg = `M${n(x0 + dx * a)} ${n(y0 + dy * a - off)}L${n(x0 + dx * b)} ${n(y0 + dy * b - off)}`;
    // Lichtseite: Äste, die zur Sonne zeigen, bekommen den hellen Schnee
    if (dx * lx >= 0) hi += seg; else lo += seg;
    if (w > 1.2 && r.chance(0.5)) fk += `M${n(x0 - w)} ${n(y0 - w * 0.2)}q${n(w)} ${n(-w * 1.3)} ${n(w * 2)} 0z`;
  }
  const sw = Math.max(0.8, tw * 0.32);
  if (lo) s += Ln(lo, snowCol(c, Z, false), sw, ' stroke-linecap="round"');
  if (hi) s += Ln(hi, snowCol(c, Z, true), sw, ' stroke-linecap="round"');
  if (fk) s += P(fk, snowCol(c, Z, true), O(0.9));
  return s;
}

/**
 * Nadelbaum mit Schnee: Etagen von unten nach oben schmaler, auf jeder Etage liegt Schnee entlang der oberen Kanten
 * mit unregelmäßigem Saum; Lichtseite hell, Schattenseite bläulich.
 */
export function conifer(c, x, y, h, r, Z) {
  const lx = c.side ?? -1, green = c.air('#2f4a3c', Z, 0.85), dark = c.air('#22382e', Z, 0.85), trunk = c.air('#4e4036', Z, 0.8);
  const k = h < 40 ? 4 : 5, w0 = h * 0.3;
  let s = P(`M${n(x - h * 0.025)} ${n(y)}h${n(h * 0.05)}V${n(y - h * 0.2)}h${n(-h * 0.05)}z`, trunk);
  let body = '', shade = '', snowL = '', snowD = '';
  for (let i = 0; i < k; i++) {
    const t = i / k, yb = y - h * (0.12 + t * 0.78), yt = yb - h * 0.34, w = w0 * (1 - t * 0.72);
    const L0 = [x - w, yb], R0 = [x + w, yb], T0 = [x, yt];
    body += `M${n(T0[0])} ${n(T0[1])}L${n(R0[0])} ${n(R0[1])}Q${n(x)} ${n(yb - h * 0.04)} ${n(L0[0])} ${n(L0[1])}z`;
    // Schattenseite der Etage
    shade += lx > 0 ? `M${n(T0[0])} ${n(T0[1])}L${n(L0[0])} ${n(L0[1])}Q${n(x - w * 0.5)} ${n(yb - h * 0.03)} ${n(x)} ${n(yb - h * 0.035)}z` : `M${n(T0[0])} ${n(T0[1])}L${n(R0[0])} ${n(R0[1])}Q${n(x + w * 0.5)} ${n(yb - h * 0.03)} ${n(x)} ${n(yb - h * 0.035)}z`;
    // Schnee: Band entlang der beiden oberen Kanten, der Saum unten gezackt
    for (const sd of [-1, 1]) {
      const e = [x + sd * w * 0.92, yb - h * 0.012], th = h * 0.045;
      let d = `M${n(T0[0])} ${n(T0[1] + 0.3)}L${n(e[0])} ${n(e[1])}`;
      const m = 4;
      for (let j = m; j >= 0; j--) {
        const u = j / m, px = T0[0] + (e[0] - T0[0]) * u, py = T0[1] + (e[1] - T0[1]) * u;
        d += `L${n(px - sd * th * 0.3)} ${n(py + th * (j % 2 ? r.range(0.9, 1.5) : r.range(0.3, 0.7)))}`;
      }
      d += 'z';
      if (sd === lx) snowL += d; else snowD += d;
    }
  }
  return s + P(body, green) + P(shade, dark, O(0.7)) + P(snowD, snowCol(c, Z, false)) + P(snowL, snowCol(c, Z, true));
}

/** Laterne: Mast auf dem Boden, Ausleger, Leuchte; nachts und in der Dämmerung mit Lichtkegel und Lichtfleck am Boden */
export function lamp(c, X, Z, toward = 1, hm = 5.2) {
  const Y = c.ground(X, Z);
  c.foot('Laterne', X, Y, Z);
  const [x, y] = c.p(X, Y, Z), top = c.p(X, Y + hm, Z), arm = c.p(X + toward * 1.1, Y + hm, Z);
  const w = Math.max(1, c.sx(0.14, Z)), col = c.air('#3a3f48', Z, 0.7);
  let s = c.shadowOn(castPole(c, X, Z, hm, 0.16, Y) + contact(c, X, Y, Z, 0.5, 0.5, 0.3));
  s += R(x - w / 2, top[1], w, y - top[1], col) + Ln(`M${n(x)} ${n(top[1] + w)}Q${n(x)} ${n(top[1] - w * 2)} ${n(arm[0])} ${n(arm[1])}`, col, w * 0.8);
  const lw = Math.max(2, c.sx(0.5, Z)), lh = Math.max(1, c.sx(0.16, Z));
  s += R(arm[0] - lw / 2, arm[1], lw, lh, col);
  if (c.T.lamps) {
    const on = c.T.night ? 1 : 0.75, ly = arm[1] + lh;
    s += R(arm[0] - lw * 0.4, ly - 0.5, lw * 0.8, Math.max(1, lh * 0.5), '#fff2c8');
    const g = c.p(X + toward * 1.1, Y, Z);
    // Lichtkegel nach unten (senkrecht unter der Leuchte) und Lichtfleck auf dem Boden
    s += P(dq([[arm[0] - lw * 0.4, ly], [arm[0] + lw * 0.4, ly], [g[0] + c.sx(2.2, Z), g[1]], [g[0] - c.sx(2.2, Z), g[1]]]), c.lgu([[0, '#ffd890', 0.28 * on], [1, '#ffd890', 0]], 0, ly, 0, g[1]));
    s += E(g[0], g[1], c.sx(2.8, Z), Math.max(2, c.sx(2.8, Z) * 0.22), c.rg([[0, '#ffd890', 0.4 * on], [1, '#ffd890', 0]]));
    s += glow({ ...c, L: 3 }, arm[0], ly, Math.max(8, c.sx(2.2, Z)), '#ffd890', '#fff8e0', on);
    c.lights.push([arm[0], ly, g[1], '#ffd890']);
  }
  return s;
}

/** Bank auf dem Boden */
export function bench(c, X, Z, along = 1) {
  const Y = c.ground(X, Z);
  c.foot('Bank', X, Y, Z);
  const a = c.p(X - along, Y, Z), b = c.p(X + along, Y, Z), seat = c.p(X, Y + 0.45, Z)[1], back = c.p(X, Y + 0.85, Z)[1];
  const col = c.air(c.shade('#6a4a32', [0, 0, -1]), Z, 0.8), leg = c.air('#2e3036', Z, 0.8), lw = Math.max(1, c.sx(0.08, Z));
  return c.shadowOn(contact(c, X, Y, Z, 2.2, 0.8, 0.3)) + R(a[0] + 2, seat, lw, a[1] - seat, leg) + R(b[0] - 2 - lw, seat, lw, b[1] - seat, leg)
    + R(a[0], seat - lw, b[0] - a[0], lw * 1.4, col) + R(a[0], back, b[0] - a[0], lw * 1.6, col) + R(a[0] + 3, back, lw, seat - back, leg) + R(b[0] - 3 - lw, back, lw, seat - back, leg);
}

/** Fahne am Mast; weht in Windrichtung (gleiches Vorzeichen wie Regen und Rauch) */
export function flag(c, X, Z, hm, col, r) {
  const Y = c.ground(X, Z);
  c.foot('Fahnenmast', X, Y, Z);
  const [x, y] = c.p(X, Y, Z), top = c.p(X, Y + hm, Z), w = Math.max(1, c.sx(0.12, Z));
  const fw = c.sx(1.8, Z) * (0.6 + Math.abs(c.wind) * 0.5), fh = c.sx(1.1, Z), dir = c.wind >= 0 ? 1 : -1;
  const wv = fh * 0.18 * (0.4 + Math.abs(c.wind));
  const d = `M${n(x)} ${n(top[1] + 2)}q${n(dir * fw / 2)} ${n(-wv)} ${n(dir * fw)} ${n(wv * 0.4)}v${n(fh)}q${n(-dir * fw / 2)} ${n(-wv)} ${n(-dir * fw)} ${n(-wv * 0.4)}z`;
  const pole = c.shadowOn(castPole(c, X, Z, hm, 0.12, Y)) + R(x - w / 2, top[1], w, y - top[1], c.air('#c8ccd2', Z, 0.6));
  const cloth = (dd) => P(dd, c.air(col, Z, 0.7)) + P(dd, c.lgu([[0, '#000', 0.12], [0.5, '#fff', 0.1], [1, '#000', 0.15]], x, 0, x + dir * fw, 0));
  if (!c.film) return pole + cloth(d);
  // Bewegtbild: das Tuch weht (Welle läuft vom Mast zum freien Ende), der Mast steht im Grundbild
  const amp = wv * 1.6 + fh * 0.06, y0 = top[1] + 2;
  const wave = (ph) => {
    let a = `M${n(x)} ${n(y0)}`, b = '';
    for (let i = 1; i <= 8; i++) {
      const u = i / 8, dy = Math.sin((u * 1.3 - ph) * Math.PI * 2) * amp * u, xx = x + dir * fw * u * (1 - 0.04 * Math.cos((u * 1.3 - ph) * Math.PI * 4));
      a += `L${n(xx)} ${n(y0 + dy + wv * 0.4 * u)}`;
      b = `L${n(xx)} ${n(y0 + fh + dy * 0.9 + wv * 0.4 * u)}` + b;
    }
    return cloth(`${a}${b.replace(/^L/, 'L')}L${n(x)} ${n(y0 + fh)}z`);
  };
  const box = [Math.min(x, x + dir * fw * 1.08) - 3, y0 - amp - 3, Math.max(x, x + dir * fw * 1.08) + 3, y0 + fh + amp + 3];
  return pole + waveFlag(c, Z, box, wave, () => cloth(d));
}

// ---------------------------------------------------------------------------------------------- Wetter
/**
 * Regen: schräge Striche im Wind; Neigung wie die Animationsebene (rainSlant). Als Muster (Kachel 427 × 360, dreimal
 * nebeneinander, zweimal untereinander) statt einzelner Striche über das ganze Bild: gleiche Dichte, ein Achtel des
 * Textes (Platz für die Materialien); die Wiederholung fällt im Regen nicht auf.
 */
export function rainLayer(c) {
  const r = c.r.fork('regen'), sl = c.rainSlant;
  const TW = 427, TH = 360;
  let far = '', near = '';
  const k = Math.round((c.T.wx === 'storm' ? 520 : 360) / 6);
  for (let i = 0; i < k; i++) {
    const x = r.range(0, TW), y = r.range(0, TH), l = r.range(14, 34), dx = Math.round(sl * l), dy = Math.round(l);
    // Striche über den Kachelrand werden auf der anderen Seite fortgesetzt (keine Kanten im Muster)
    let seg = '';
    for (const ox of [0, -TW, TW]) for (const oy of [0, -TH]) {
      const x0 = Math.round(x + ox), y0 = Math.round(y + oy);
      if (Math.max(x0, x0 + dx) < 0 || Math.min(x0, x0 + dx) > TW || y0 + dy < 0 || y0 > TH) continue;
      seg += `M${x0} ${y0}l${dx} ${dy}`;
    }
    if (r.chance(0.3)) near += seg; else far += seg;
  }
  const col = c.T.night ? '#9aa8c8' : '#dfe6ee';
  const id = c.def('regen', (id) => `<pattern id="${id}" width="${TW}" height="${TH}" patternUnits="userSpaceOnUse">${Ln(far, col, 0.8, O(0.34) + ' stroke-linecap="round"')}${Ln(near, col, 1.7, O(0.32) + ' stroke-linecap="round"')}</pattern>`);
  return R(0, 0, W, H, `url(#${id})`);
}
/** Schnee: Flocken in zwei Lagen, im Wind leicht versetzt */
export function snowLayer(c) {
  const r = c.r.fork('schnee');
  const aw = [], bw = [];
  for (let i = 0; i < 260; i++) {
    const x = Math.round(r.range(0, W)), y = Math.round(r.range(0, H)), big = r.chance(0.25);
    (big ? bw : aw).push([`M${x} ${y}h.01`, big ? r.range(2.2, 3.6) : r.range(0.9, 1.8)]);
  }
  // Flocken als Punkte (runde Strichenden, Breite = Durchmesser), nach Größe in drei Stufen gebündelt: halb so viel
  // Text wie Kreise (Platz für die Materialien)
  const grp = (L, lo, hi) => [0, 1, 2].map((i) => {
    const d = L.filter(([, rr]) => Math.min(2, Math.floor(((rr - lo) / (hi - lo)) * 3)) === i).map(([sg]) => sg).join('');
    return d ? `<path d="${d}" stroke-width="${n(2 * (lo + ((hi - lo) * (i + 0.5)) / 3))}"/>` : '';
  }).join('');
  return `<g fill="none" stroke="#fff" stroke-linecap="round" opacity=".8">${grp(aw, 0.9, 1.8)}</g><g fill="none" stroke="#fff" stroke-linecap="round" opacity=".75"${c.lite ? '' : ` filter="${c.blur(0.8)}"`}>${grp(bw, 2.2, 3.6)}</g>`;
}
/** Nebel liegt unten: dicht über dem Boden in der Ferne, nach oben dünn; vorn klar */
export function fogLayer(c) {
  const T = c.T;
  if (T.wx !== 'fog' && !(T.wet && c.r.fork('dunst')() < 0.5)) return '';
  const a = T.wx === 'fog' ? 0.85 : 0.35, col = T.haze;
  let s = R(0, c.hz - 120, W, 260, c.lgu([[0, col, 0], [0.42, col, a * 0.75], [0.55, col, a], [1, col, 0]], 0, c.hz - 120, 0, c.hz + 140));
  if (T.wx === 'fog') {
    const r = c.r.fork('nebelbank');
    for (let i = 0; i < 4; i++) {
      const y = c.hz + r.range(10, 90), w = r.range(500, 1000), x = r.range(-300, W - 200);
      s += E(x + w / 2, y, w / 2, r.range(14, 30), c.rg([[0, col, 0.5], [1, col, 0]]));
    }
  }
  return s;
}
/** Blitz in der Ferne: endet am Horizont (hinter allen Häusern), Lichtschein in den Wolken */
export function boltLayer(c) {
  if (c.T.wx !== 'storm') return '';
  // immer ein stehender Blitz hinter allen Bauten: sonst zeichnet die Wetter-Animation ihren eigenen Blitz über die
  // ganze Bildfläche (auch vor Türme); mit dem Merkpunkt 'bolt' flackert dort nur noch der Lichtschein
  const r = c.r.fork('blitz');
  const x = r.range(0.15, 0.85) * W;
  c.hooks.push({ t: 'bolt', x });
  let d = `M${n(x)} 0`, xx = x;
  for (let i = 1; i <= 7; i++) { xx += r.range(-26, 26); d += `L${n(xx)} ${n((c.hz * i) / 7)}`; }
  return R(0, 0, W, c.hz, c.rgu([[0, '#c8d4ff', 0.35], [1, '#c8d4ff', 0]], x, c.hz * 0.3, 520, 0.7))
    + Ln(d, '#fff6d0', 6, O(0.22) + ' stroke-linejoin="bevel"') + Ln(d, '#fffbe8', 2, ' stroke-linejoin="bevel"');
}

/** Licht, Farbstimmung, Vignette und Körnung über dem ganzen Bild */
export function postLayer(c) {
  const T = c.T;
  let s = '';
  const k = T.diffuse ? 0.45 : T.night ? 0.5 : 1;
  s += kitGrade(c, T.warm, T.cool, c.side, k);
  if (c.mood > 0.15 && !T.night) s += R(0, 0, W, H, c.rgu([[0, '#ffd890', 0.16 * c.mood], [1, '#ffd890', 0]], c.side > 0 ? W : 0, 0, W, 0.7));
  if (c.mood < -0.15) s += R(0, 0, W, H, c.lgu([[0, '#1c2440', 0.22 * -c.mood], [0.6, '#1c2440', 0.04], [1, '#1c2440', 0.14 * -c.mood]], 0, 0, 0, H));
  if (T.wx === 'storm') s += R(0, 0, W, H, '#101828', O(0.12));
  // mit Foto-Nachbearbeitung (foto.js) kommen Vignette und Filmkorn aus dem Canvas
  if (c.foto) return s;
  s += vignette(c, '#0a0e1a', T.night ? 0.5 : 0.32);
  if (c.lite) {
    // Listenbild: Körnung als kleine Kachel statt Rauschfilter (rastert viel schneller)
    const id = c.def('grk', (id) => `<pattern id="${id}" width="9" height="9" patternUnits="userSpaceOnUse"><path d="M1 1h1v1H1zM6 3h1v1H6zM3 6h1v1H3z" fill="#fff" fill-opacity=".18"/><path d="M7 0h1v1H7zM4 3h1v1H4zM0 5h1v1H0zM8 7h1v1H8z" fill="#000" fill-opacity=".12"/></pattern>`);
    s += R(0, 0, W, H, `url(#${id})`, O(0.8));
  } else s += grain(c, T.night ? 0.12 : 0.09);
  return s;
}

// ---------------------------------------------------------------------------------------------- Kontext
/** Zeichenkontext ergänzen: Licht, Schattenfarbe, Merkpunkte, Helfer */
export function enrich(c, S, p, lite) {
  const T = S.T;
  Object.assign(c, { T, tod: p.tod, side: S.side, wind: S.wind, pal: S.pal, mood: S.mood, lite, lights: [], hooks: [] });
  c.shA = T.shA;
  // Schattenrichtung am Boden: je Meter Höhe so weit (dx, dz); bei tiefer Sonne höchstens 6 m je Meter
  const len = Math.hypot(S.sun[0], S.sun[2]) || 1;
  const k = Math.min(6, len / Math.max(0.05, S.sun[1]));
  c.shadowV = [(-S.sun[0] / len) * k, (-S.sun[2] / len) * k];
  c.shCol = c.T.night ? '#050a1e' : mix('#14183a', T.skyCol, 0.25);
  // Schatten sammeln: sie liegen auf dem Boden unter allen stehenden Dingen
  c.shadows = [];
  c.shadowOn = (s) => { if (s) c.shadows.push(s); return ''; };
  // Sonne bzw. Mond im Bild
  const d = S.sun;
  c.sunScreen = d[2] > 0.05 ? [c.cx + (c.f * d[0]) / d[2], c.hz - (c.f * d[1]) / d[2]] : [S.side > 0 ? W * 1.2 : -W * 0.2, -200];
  // Regen- und Schneeneigung (dx je dy) folgt dem Wind; dieselbe Neigung nutzt die Animationsebene
  // Licht wie im Foto: Umgebungsverdeckung (aoK), Himmelslicht von oben (skyK), Gegenlicht-Kanten (rimK, rimCol).
  // Steht die Sonne hinter der Szene (Dämmerung), leuchten Kanten kräftig; bei bedecktem Himmel gibt es keine
  // Lichtkante, dafür kräftigere Verdeckung in Ecken und unter Dingen; nachts kommt das Kantenlicht von Laternen.
  const back = Math.max(0, d[2]) / (Math.hypot(...d) || 1);
  c.aoK = T.diffuse ? 1.15 : T.night ? 0.8 : 0.9;
  c.skyK = T.night ? 0 : T.diffuse ? 0.16 : 0.1;
  c.rimK = T.diffuse ? 0 : T.night ? 0.3 : clamp(0.22 + back * 0.85, 0, 1);
  c.rimCol = T.night ? '#ffd9a0' : lighten(T.sunCol ?? '#fff4dc', 0.35);
  c.rainSlant = c.wind * (T.wx === 'storm' ? 0.62 : 0.4);
  c.snowSlant = c.wind * 0.3;
  return c;
}

/**
 * Schattenebene (gesammelt): im Großbild mit einem Weichzeichner (2,6). Den Halbschatten tragen die Schatten selbst
 * (Verlauf vom Fuß zur Spitze, Kronenschatten mit weichem Rand, Kontaktschatten mit weitem Hof); das Listenbild bleibt
 * deshalb ohne Filter (rastert schneller), ein zweiter, gemischter Weichzeichner wäre teurer und rastert in resvg nicht
 * sicher.
 */
export function shadowLayer(c) {
  if (!c.shadows.length) return '';
  const body = c.shadows.join('');
  return G(body, `opacity="${n(c.shA ? 0.35 + c.shA : 0.85)}"` + (c.lite ? '' : ` filter="${c.blur(2.6)}"`));
}

/**
 * Erleuchtete Fenster: nachts Lichtfarbe je Raum (Glühlampe, warmweiß, kaltweiß, nur Schreibtischlampe), groß genug mit
 * hellerer Decke (Deckenleuchte), dunklem Raum unten (Möbel, Brüstung, Schreibtische) und bei Wohnungen Vorhängen an
 * den Seiten (nur nachts; bei Tag ein Farbton). L: Liste [a, b, ww, wh] in Flächenmaßen, q(a, b, a2, b2)
 * liefert die Fläche als Pfad; px: Fensterbreite in Pixeln; r: eigener Zweig des Zufalls (Rest der Szene bleibt
 * gleich), ohne r fest aus der Lage des Fensters. o.office: Büros (Deckenleuchten, Schreibtische, keine Vorhänge).
 */
export function litRooms(c, L, q, Z, px, r, k = 0.4, o = {}) {
  if (!L.length) return '';
  const night = !!c.T.night;
  // bei Tag ein Farbton (das Licht geht im Tageslicht unter, jeder weitere Pfad kostet Text)
  if (!night) return P(L.map(([a, b, w, h]) => q(a, b, a + w, b + h)).join(''), c.air('#ffe2a6', Z, k));
  const h0 = (a, b, i) => { const v = Math.sin(a * 12.9898 + b * 78.233 + i * 37.719) * 43758.5453; return v - Math.floor(v); };
  const rnd = (a, b, i) => (r ? r() : h0(a, b, i));
  const pal = o.office ? ['#ffeabc', '#d2dcee', '#ffd18a', '#c89a5a'] : ['#ffc56a', '#ffe0a8', '#cfdcec', '#d8904a'];
  const tone = ['', '', '', ''], big = px > (o.office ? 6 : 7) && !c.lite;
  let top = '', low = '', cur = '';
  for (const [a, b, w, h] of L) {
    const t = rnd(a, b, 0);
    tone[t < 0.5 ? 0 : t < 0.78 ? 1 : t < 0.92 ? 2 : 3] += q(a, b, a + w, b + h);
    if (!big) continue;
    if (o.office) {
      // Deckenleuchten als helles Band unter dem Sturz, Schreibtische und Stellwände als dunkles Band unten
      top += q(a, b + h * 0.82, a + w, b + h * 0.94);
      low += q(a, b, a + w, b + h * (0.26 + rnd(a, b, 1) * 0.12));
    } else {
      top += q(a, b + h * 0.64, a + w, b + h);
      low += q(a, b, a + w, b + h * (0.2 + rnd(a, b, 1) * 0.18));
      if (night && rnd(a, b, 2) < 0.7) { const e = w * (0.13 + rnd(a, b, 3) * 0.1); cur += q(a, b, a + e, b + h) + q(a + w - e * (0.6 + rnd(a, b, 4) * 0.6), b, a + w, b + h); }
    }
  }
  let s = '';
  pal.forEach((col, i) => { if (tone[i]) s += P(tone[i], c.air(col, Z, k), i === 3 ? O(0.75) : ''); });
  if (top) s += P(top, c.air('#fffaf0', Z, k), O(o.office ? 0.6 : 0.35));
  if (low) s += P(low, c.air(o.office ? '#3a3430' : '#4a3020', Z, 0.5), O(0.4));
  if (cur) s += P(cur, c.air('#a8643a', Z, 0.45), O(0.55));
  return s;
}

/** Fenster einer Fassade: Raster auf der Fläche F (Breite bw, Höhe bh in m); nachts teils erleuchtet */
export function windows(c, F, bw, bh, Z, r, o = {}) {
  const cols = Math.max(1, Math.round(bw / (o.dx ?? 3.4))), rows = Math.max(1, Math.round((bh - (o.y0 ?? 3.6)) / (o.dy ?? 3.3)));
  const ww = o.ww ?? 1.25, wh = o.wh ?? 1.7, y0 = o.y0 ?? 3.6, dy = (bh - y0 - 1) / rows, dx = bw / cols;
  if (c.sx(ww, Z) < (c.mirror != null ? 1.6 : 0.8)) return '';
  let off = '', sill = '';
  const on = [], rw = c.T.night && r.fork ? r.fork(`licht${F.pt(0, 0).map(Math.round)}`) : null;
  const lit = c.T.win, glass = o.glass ?? (c.T.night ? '#1a2240' : mix(c.T.sky[2], '#2a3550', 0.45));
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = dx * i + (dx - ww) / 2, b = y0 + dy * j;
    const isOn = r() < lit;
    // Fenster außerhalb des Bildes weglassen (hohe Türme, Aufsicht): spart viel Text, Zufallsfolge bleibt gleich
    const e0 = F.pt(a, b), e1 = F.pt(a + ww, b + wh);
    if (Math.max(e0[1], e1[1]) < -2 || Math.min(e0[1], e1[1]) > c.H + 2 || Math.max(e0[0], e1[0]) < -2 || Math.min(e0[0], e1[0]) > c.W + 2) continue;
    const q = F.q(a, b, a + ww, b + wh);
    if (isOn) {
      on.push([a, b, ww, wh]);
      if (c.hooks.length < 120 && r() < 0.25) {
        const p0 = F.pt(a, b + wh), p1 = F.pt(a + ww, b);
        c.hooks.push({ t: 'win', x: Math.min(p0[0], p1[0]), y: Math.min(p0[1], p1[1]), w: Math.abs(p1[0] - p0[0]), h: Math.abs(p1[1] - p0[1]) });
      }
    } else off += q;
    if (c.mirror == null && (!c.lite || c.sx(ww, Z) > 3)) sill += F.q(a - 0.1, b - 0.18, a + ww + 0.1, b);
  }
  return (glass === 'none' ? '' : P(off, c.air(glass, Z, 0.85))) + litRooms(c, on, F.q, Z, c.sx(ww, Z), rw) + (sill ? P(sill, c.air(o.sill ?? '#e8e2d6', Z, 0.85), O(0.8)) : '');
}

/** Hilfen für die Familien */
export { mix, lighten, darken, rgb, n, dq, P, R, C, E, Ln, G, O, clamp, circ, bumpy, glow };
