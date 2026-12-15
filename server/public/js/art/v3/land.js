// Stufe 3, Kulisse „Land“ (Industriepark, Felder, Hügel, Moor, Weinberge, Dünen, Steinbruch, Gebirge, Seewald):
// Hügel- und Bergketten in der Ferne (Luftperspektive), Felder in Fluchtperspektive, ein Weg zum Motiv. Je nach Ort
// ein Werk (Hallen, Tanks, Kugelbehälter auf Stützen, Rohrbrücke auf Stützen, Schornsteine mit Rauch im Wind),
// Windräder (Rotor gegen den Wind gedreht), eine Stromtrasse (Leiterseile hängen durch) oder ein Solarfeld.
import { streetTree, contact, castBox, castPole, mix, lighten, darken, n, dq, P, R, C, E, Ln, G, O, circ, bumpy, glow } from './core.js';
import { building } from './bauten.js';
import { groundTex, metalStops, metalSphere } from './material.js';

export const BGS = ['industrie', 'felder', 'huegel', 'moor', 'weinberge', 'duenen', 'steinbruch', 'berge', 'seewald'];

export function prep(c, p, r) {
  c.ground = () => 0;
  // Windrichtung in der Ebene: x wie Regen und Rauch (c.wind), z quer dazu (für die Drehung der Windräder)
  c.windZ = (r.chance(0.5) ? -1 : 1) * r.range(0.5, 1);
  return { standY: 0, zMax: 140 };
}

/** Hügel- oder Bergkette bei Tiefe Z: Höhe hMax (m), Farbe; Fußlinie auf dem Boden */
function ridge(c, r, Z, hMax, col, fq, snowCap = false) {
  const y0 = c.p(0, 0, Z)[1];
  let d = `M-10 ${n(y0 + 2)}`, cap = '';
  const ph = r.range(0, 6), ph2 = r.range(0, 6);
  const pts = [];
  for (let x = -10; x <= c.W + 10; x += 16) {
    const t = x / c.W;
    const h = hMax * (0.55 + 0.3 * Math.sin(t * fq + ph) + 0.15 * Math.sin(t * fq * 2.7 + ph2)) * (snowCap ? 0.6 + 0.4 * Math.abs(Math.sin(t * fq * 1.3 + ph)) : 1);
    const y = c.p(0, h, Z)[1];
    pts.push([x, y]);
    d += `L${x} ${n(y)}`;
  }
  d += `L${c.W + 10} ${n(y0 + 2)}z`;
  let s = P(d, col);
  if (snowCap) {
    // Schneekappe als Form: alles oberhalb der Schneegrenze, unten mit Zungen in die Rinnen, an die Kette geschnitten;
    // Lichtseite hell, Schattenseite bläulich (Flanken je nach Steigung der Kammlinie)
    const lim = c.p(0, hMax * 0.6, Z)[1], sr = r.fork('schnee');
    let edge = `M-10 -10H${c.W + 10}`;
    for (let x = c.W + 10; x >= -10; x -= 12) edge += `L${x} ${n(lim + sr.range(-6, 6) + (sr() < 0.3 ? sr.range(8, 22) : 0))}`;
    const cl = c.clip(d);
    let sh = '';
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      if (Math.min(y0, y1) > lim) continue;
      // Flanke von der Kammlinie schräg nach unten (abgewandte Seite eines Gipfels liegt im Schatten)
      const away = (y1 - y0) * c.side > 0;
      if (away) sh += `M${x0} ${n(y0)}L${x1} ${n(y1)}L${n(x1 + (x1 - x0) * 0.4)} ${n(lim + 30)}L${n(x0 + (x1 - x0) * 0.4)} ${n(lim + 30)}z`;
    }
    s += G(P(edge + 'z', mix('#ffffff', col, 0.12)) + (sh ? P(sh, '#9aaac8', O(0.35)) : ''), `clip-path="${cl}"`);
  }
  return s;
}

export function build(c, p, r, pl) {
  const bg = p.bg, T = c.T, snow = T.snow;
  const items = [];
  const add = (z, f) => items.push({ z, f });
  // Nadelbäume unter den Bäumen (im Winter mit Schnee auf den Etagen) in Wald-, Berg- und Hügelland
  c.conifers = bg === 'seewald' || bg === 'berge' || bg === 'huegel' || bg === 'moor';
  // ------------------------------------------------ Ferne: Bergketten, Hügel, Wald, See
  const fr = r.fork('fern');
  const grass = snow ? '#e8edf2' : bg === 'duenen' ? '#d8c08a' : bg === 'moor' ? '#7a7a4e' : bg === 'steinbruch' ? '#9a9478' : '#6f9a4e';
  let far = '';
  const hcol = (Z, base, k = 1) => c.air(c.shade(snow ? '#dfe6ee' : base, [0, 0.4, -1]), Z, k);
  if (bg === 'berge') {
    // Gebirge: weniger Dunst, damit die Ketten (und ihre Schneekappen) auch im Schnee und Nebel sichtbar bleiben;
    // im Schnee dunkler Fels unter weißen Kappen
    const rock = (Z, base, k) => c.air(c.shade(snow ? '#7a8898' : base, [0, 0.4, -1]), Z, k);
    far += ridge(c, fr, 9000, 1500, rock(9000, '#6a7a90', 0.62), 7, true) + ridge(c, fr, 4000, 600, rock(4000, '#5a6e7a', 0.55), 9, true);
  } else far += ridge(c, fr, 5000, bg === 'huegel' ? 260 : 160, hcol(5000, '#6a8090'), 5);
  far += ridge(c, fr.fork('m'), 1800, bg === 'huegel' || bg === 'weinberge' ? 120 : bg === 'duenen' ? 18 : 55, hcol(1800, bg === 'duenen' ? '#c8b080' : '#5a7a50'), 8);
  if (bg === 'seewald' || bg === 'berge' || bg === 'huegel') {
    // Waldrand in mittlerer Ferne: Nadelbäume als Zackenkante
    const Z = 700, y0 = c.p(0, 0, Z)[1];
    let d = `M-10 ${n(y0 + 1)}`;
    for (let x = -10; x <= c.W + 10; x += 6) d += `L${x} ${n(c.p(0, (x / 6) % 2 ? fr.range(9, 15) : fr.range(16, 26), Z)[1])}`;
    far += P(d + `L${c.W + 10} ${n(y0 + 1)}z`, c.air(c.shade(snow ? '#5a6a64' : '#2f4a3a', [0, 0, -1]), Z, 0.9));
  }
  if (bg === 'steinbruch') {
    // Abbauwand in Stufen
    const Z = 900;
    let d = '';
    for (let i = 0; i < 4; i++) { const a = c.p(-400 + i * 30, 12 + i * 12, Z), b = c.p(400 - i * 30, 24 + i * 12, Z); d += `M${n(a[0])} ${n(b[1])}H${n(b[0])}V${n(c.p(0, 12 + i * 12, Z)[1])}H${n(a[0])}z`; }
    far += P(d, c.air(c.shade('#b8ae98', [0, 0, -1]), Z, 0.9));
  }
  // ------------------------------------------------ Boden: Felder in Fluchtperspektive, Weg zum Motiv
  let ground = R(0, c.hz - 1, c.W, c.H - c.hz + 1, c.air(c.shade(grass, [0, 1, 0]), 400, 0.8));
  const gr = r.fork('felder');
  const fz = (z) => ((c.W / 2 + 80) * z) / c.f;
  if (bg === 'seewald') {
    const z0 = Math.max(pl.Z + 30, 120), z1 = 690;
    const lake = (m) => P(dq([c.p(-fz(z1), 0, z1), c.p(fz(z1), 0, z1), c.p(fz(z0), 0, z0), c.p(-fz(z0), 0, z0)]), c.lgu([[0, mix(T.sky[T.sky.length - 1], '#3a5a6a', 0.3)], [1, mix(T.sky[1], '#2a4050', 0.5)]], 0, c.p(0, 0, z1)[1], 0, c.p(0, 0, z0)[1]));
    c.lakeS = lake(0);
    c.hooks.push({ t: 'water', y0: c.p(0, 0, z1)[1], y1: c.p(0, 0, z0)[1] });
  }
  const fieldCols = snow ? ['#eef2f6', '#e2e8ee', '#f4f6f9'] : bg === 'moor' ? ['#6a6a40', '#7a6a4a', '#5a6a48', '#8a7a52'] : bg === 'duenen' ? ['#dcc490', '#d0b67e', '#e4d0a0'] : bg === 'weinberge' ? ['#6a8a44', '#7a9a50', '#5e7e3e'] : ['#c9a54a', '#7a9a44', '#a8a050', '#5e8a3e', '#b89a5a', '#8aa04a'];
  // Felder: Bänder in der Tiefe, je Band einige Schläge mit eigener Farbe und Furchen zum Fluchtpunkt
  let zA = 6;
  while (zA < 600) {
    const zB = zA * gr.range(1.35, 1.8);
    let x = -fz(zB) - 20;
    while (x < fz(zB) + 20) {
      const w = gr.range(30, 90) * (zB / 60) ** 0.5, col = c.air(c.shade(gr.pick(fieldCols), [0, 1, 0]), zA);
      ground += P(dq([c.p(x, 0, zA), c.p(x + w, 0, zA), c.p(x + w, 0, zB), c.p(x, 0, zB)]), col);
      if (!snow && bg !== 'duenen' && c.p(0, 0, zA)[1] - c.p(0, 0, zB)[1] > 6) {
        let d = '';
        const k = Math.min(14, Math.round(w / 3));
        for (let i = 1; i < k; i++) { const xx = x + (w * i) / k, a = c.p(xx, 0, zA), b = c.p(xx, 0, zB); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
        ground += Ln(d, darken(col, 0.18), 0.7, O(0.45));
      }
      x += w;
    }
    zA = zB;
  }
  // Material (material.js): Halme über Wiesen und Feldern (stehen senkrecht, deshalb nicht verkürzt), im Schnee
  // Verwehungen und Trittspuren; Dünen und Steinbruch bleiben glatt bzw. steinig
  ground += groundTex(c, snow ? 'schnee' : bg === 'duenen' ? 'beton' : bg === 'steinbruch' ? 'stein' : 'gras', 1, 600, 0, { up: !snow && bg !== 'duenen' && bg !== 'steinbruch', a: bg === 'duenen' ? 0.5 : 1 });
  if (c.lakeS) { ground += c.lakeS; c.lakeS = ''; }
  // Moor: Wasserlöcher spiegeln den Himmel
  if (bg === 'moor') for (let i = 0; i < 6; i++) { const X = gr.range(-40, 40), Z = gr.range(12, 120), [x, y] = c.p(X, 0, Z), rx = c.sx(gr.range(3, 8), Z); ground += E(x, y, rx, Math.max(1.5, rx * 0.12), mix(T.sky[2], '#3a4a50', 0.3), O(0.85)); }
  // Weg (Feldweg mit Spurrillen) vom Vordergrund zum Motiv (nicht bei Motiven mit eigenem Boden: Vorfeld, Autobahn, Fluss)
  if (!pl.noPath) {
    const Xa = pl.X * 0.3 + (pl.x < c.W / 2 ? 3 : -3), zw = pl.Z - 1;
    const pc = snow ? '#dfe5ec' : bg === 'industrie' ? '#6a6c70' : '#a89070';
    const half = (z) => 1.8 + z * 0.002;
    const xAt = (z) => Xa + (pl.X - Xa) * ((z - 1) / (zw - 1));
    const pts = [];
    for (let z = 1; z <= zw; z *= 1.25) pts.push(z);
    pts.push(zw);
    const L = pts.map((z) => c.p(xAt(z) - half(z), 0, z)), Rr = pts.map((z) => c.p(xAt(z) + half(z), 0, z)).reverse();
    ground += P(dq([...L, ...Rr]), c.air(c.shade(pc, [0, 1, 0]), pl.Z * 0.5, 0.6));
    if (!snow) { let d = ''; for (const o of [-0.8, 0.8]) d += 'M' + pts.map((z) => { const q = c.p(xAt(z) + o, 0, z); return `${n(q[0])} ${n(q[1])}`; }).join('L'); ground += Ln(d, darken(pc, 0.2), 1.4, O(0.4)); }
    if (T.wet) { const q = c.p(xAt(5), 0, 5), rx = c.sx(0.9, 5); ground += E(q[0], q[1], rx, rx * 0.2, T.sky[2], O(0.5)); c.hooks.push({ t: 'pud', x: q[0], y: q[1], rx, ry: rx * 0.2 }); }
  }
  // ------------------------------------------------ Dinge
  const or = r.fork('dinge');
  const side = pl.x < c.W / 2 ? 1 : -1;
  // pl.band: Tiefenband über die ganze Breite, das ein Motiv mit eigenem Boden belegt (Vorfeld, Fahrbahnen)
  const frei = (X, Z, m = 2) => !(pl.band && Z > pl.band[0] - m && Z < pl.band[1] + m) && (Z > pl.Z + (pl.v3m ? pl.d ?? 0 : 0) + 2 || Math.abs(X - pl.X) > pl.hw + m);
  const zBack = pl.Z + (pl.v3m ? (pl.d ?? 0) + 15 : 0) + or.range(40, 90);
  if ((bg === 'industrie' || bg === 'steinbruch') && !pl.band) plant(c, or.fork('werk'), zBack, pl, add);
  if (bg === 'felder' || bg === 'huegel' || bg === 'moor' || bg === 'duenen' || (bg === 'industrie' && or.chance(0.4))) {
    const k = or.int(3, 6);
    for (let i = 0; i < k; i++) { const Z = or.range(220, 900), X = ((or.range(0.05, 0.95) * c.W - c.cx) * Z) / c.f; add(Z, ((X, Z, i) => () => turbine(c, X, Z, or.fork(`w${i}`)))(X, Z, i)); }
  }
  if (bg === 'felder' || bg === 'huegel' || bg === 'moor' || bg === 'industrie' || bg === 'weinberge') {
    if (!pl.band && or.chance(0.6)) powerLine(c, or.fork('trasse'), pl, add);
  }
  if (!pl.band && (bg === 'felder' || bg === 'moor' || bg === 'duenen') && or.chance(0.4)) solarField(c, or.fork('solar'), pl, add);
  if (bg === 'weinberge') vines(c, or.fork('reben'), pl, add);
  // Bäume und Hecken
  const tk = bg === 'duenen' || bg === 'steinbruch' ? 2 : 8;
  for (let i = 0; i < tk; i++) {
    const Z = or.range(10, 160), X = ((or.range(0.02, 0.98) * c.W - c.cx) * Z) / c.f;
    // pl.dry (Dürre): keine grünen Bäume
    if (pl.dry) continue;
    if (frei(X, Z, 3)) add(Z, ((X, Z, i) => () => streetTree(c, X, Z, or.fork(`t${i}`), or.range(7, 12)))(X, Z, i));
  }
  // Weidezaun entlang des Wegs
  if (!pl.noPath && bg !== 'industrie' && bg !== 'duenen' && or.chance(0.6)) {
    const X0 = pl.X * 0.3 + side * 6;
    add(4, () => fence(c, X0, 3, Math.min(pl.Z - 2, 30)));
  }
  return { far, ground, items, walk: (X, Z) => Z > 2 && Z < pl.Z * 1.4, zFront: pl.Z * 1.4, people: 1 };
}

/** Werk: Hallen, Tanks, Kugelbehälter auf Stützen, Rohrbrücke auf Stützen, Schornsteine mit Rauch in Windrichtung */
function plant(c, r, Z0, pl, add) {
  const span = ((c.W / 2) * Z0) / c.f;
  let x = -span * 1.1;
  while (x < span * 1.1) {
    const kind = r.pick(['halle', 'halle', 'tank', 'kugel', 'schlot']);
    const z = Z0 + r.range(0, 40);
    if (kind === 'halle') {
      const w = r.range(25, 50), b = { x0: x, x1: x + w, z0: z, z1: z + r.range(20, 40), h: r.range(9, 16), kind: 'halle', col: r.pick(['#c8c4bc', '#a8b0b8', '#d8d0c0']) };
      add(z, () => building(c, b, r.fork(`h${n(x)}`)));
      x += w + r.range(3, 10);
    } else if (kind === 'tank') {
      const rad = r.range(5, 9);
      add(z, ((X, Z) => () => cylinder(c, X, Z, rad, r.range(8, 14), '#d8dadc'))(x + rad, z));
      x += 2 * rad + r.range(3, 8);
    } else if (kind === 'kugel') {
      const rad = r.range(5, 7.5);
      add(z, ((X, Z) => () => sphere(c, X, Z, rad))(x + rad, z));
      x += 2 * rad + r.range(4, 9);
    } else {
      const h = r.range(45, 80);
      add(z, ((X, Z) => () => chimney(c, X, Z, h, r.fork(`s${n(X)}`)))(x + 2, z));
      x += r.range(8, 14);
    }
  }
  // Rohrbrücke vor dem Werk auf Stützen
  const zr = Z0 - 6;
  add(zr, () => pipeRack(c, -span * 1.2, span * 1.2, zr, 5));
}

function cylinder(c, X, Z, rad, h, col) {
  c.foot('Tank', X, 0, Z);
  c.shadowOn(castBox(c, X - rad, X + rad, Z, Z + 2 * rad, h, 0) + contact(c, X, 0, Z + rad, 2 * rad + 1, 2 * rad, 0.35));
  const a = c.p(X - rad, 0, Z), b = c.p(X + rad, h, Z), ry = Math.max(1, (c.p(X, h, Z)[1] - c.p(X, h, Z + 2 * rad)[1]) / 2);
  const lit = c.side > 0;
  const fill = c.lgu(metalStops(c, c.air(c.shade(col, [0, 0, -1]), Z), lit, 0.8), a[0], 0, b[0], 0);
  let s = R(a[0], b[1], b[0] - a[0], a[1] - b[1], fill) + E((a[0] + b[0]) / 2, a[1], (b[0] - a[0]) / 2, ry, fill);
  s += E((a[0] + b[0]) / 2, b[1], (b[0] - a[0]) / 2, ry, c.air(c.T.snow ? '#f2f5f8' : lighten(col, 0.1), Z));
  return s;
}
/** Kugelbehälter auf Stützen (die Kugel liegt auf den Stützen, die Stützen stehen auf dem Boden) */
function sphere(c, X, Z, rad) {
  const Y = rad * 0.9 + rad;   // Mittelpunkt
  let s = '';
  for (const [dx, dz] of [[-0.7, 0], [0.7, 0], [0, 0.7], [-0.45, -0.55], [0.45, -0.55]]) { c.foot('Kugelstütze', X + dx * rad, 0, Z + rad + dz * rad); }
  c.shadowOn(castBox(c, X - rad, X + rad, Z, Z + 2 * rad, Y + rad, 0) + contact(c, X, 0, Z + rad, 2 * rad, 2 * rad, 0.35));
  let legs = '';
  for (const dx of [-0.7, -0.25, 0.25, 0.7]) { const a = c.p(X + dx * rad, 0, Z + rad * 0.4), b = c.p(X + dx * rad * 0.9, Y - rad * 0.3, Z + rad * 0.4); legs += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  s += Ln(legs, c.air('#6a6e76', Z), Math.max(1, c.sx(0.5, Z)));
  const [x, y] = c.p(X, Y, Z + rad), rr = c.sx(rad, Z + rad);
  s += metalSphere(c, x, y, rr, c.air(c.shade('#e2e6ea', [0, 0, -1], 0.95), Z), Z);
  s += Ln(`M${n(x - rr)} ${n(y)}Q${n(x)} ${n(y + rr * 0.25)} ${n(x + rr)} ${n(y)}`, c.air('#8a929c', Z), Math.max(0.5, c.sx(0.2, Z)), O(0.6));
  return s;
}
/** Schornstein mit rot-weißen Ringen; Rauchfahne zieht in Windrichtung (wie Regen und Fahnen) */
export function chimney(c, X, Z, h, r) {
  c.foot('Schornstein', X, 0, Z);
  const w = 2.6;
  c.shadowOn(castPole(c, X, Z, h, w, 0));
  const a = c.p(X - w / 2, 0, Z), b = c.p(X + w / 2, h, Z), tw = (b[0] - a[0]) * 0.7;
  let s = P(dq([a, [a[0] + (b[0] - a[0] - tw) / 2, b[1]], [a[0] + (b[0] - a[0] + tw) / 2, b[1]], [b[0], a[1]]]), c.air(c.shade('#d8d4cc', [0, 0, -1]), Z));
  for (const t of [0.04, 0.12]) { const y0 = c.p(X, h * (1 - t), Z)[1], y1 = c.p(X, h * (1 - t - 0.04), Z)[1]; s += R(a[0] + (b[0] - a[0] - tw) / 2, y0, tw, y1 - y0, c.air('#c0392b', Z, 0.8)); }
  if (c.T.night || c.T.lamps || c.T.wx) { s += C((a[0] + b[0]) / 2, b[1], Math.max(1.2, c.sx(0.6, Z)), '#ff4a3a'); c.hooks.push({ t: 'warn', x: (a[0] + b[0]) / 2, y: b[1], r: Math.max(1, c.sx(0.5, Z)) }); }
  if (r.chance(0.75)) {
    // Rauch: Ballen steigen und werden mit der Höhe vom Wind versetzt
    const top = c.p(X, h, Z);
    let d = '';
    const sr = r.fork('rauch'), wx = c.wind * (c.T.wx === 'storm' ? 2.4 : 1.4);
    for (let i = 0; i < 9; i++) {
      const t = i / 8, Xp = X + wx * 22 * t * (1 + t), Yp = h + 6 + 24 * t * (1 - Math.abs(c.wind) * 0.5), rad = 2 + t * 7;
      const q = c.p(Xp, Yp, Z), rr = c.sx(rad, Z);
      d += bumpy(q[0], q[1], rr, 7, sr, 0.15);
    }
    s += P(d, c.air(c.T.night ? '#6a7090' : '#f0eeea', Z, 0.7), O(0.75));
    c.hooks.push({ t: 'smoke', x: top[0], y: top[1] - c.sx(4, Z), r: c.sx(4, Z), col: c.T.night ? '#6a7090' : '#f0eeea' });
  }
  return s;
}
/** Rohrbrücke: Rohre liegen auf Querträgern, die Querträger auf Stützen alle 8 m */
function pipeRack(c, x0, x1, Z, h) {
  let s = '', legs = '';
  for (let x = x0; x <= x1; x += 8) { c.foot('Rohrstütze', x, 0, Z); const a = c.p(x, 0, Z), b = c.p(x, h + 0.3, Z); legs += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; const q0 = c.p(x - 0.2, h, Z), q1 = c.p(x + 0.2, h, Z); legs += `M${n(q0[0])} ${n(q0[1])}L${n(q1[0])} ${n(q1[1])}`; }
  s += Ln(legs, c.air('#5a5e66', Z), Math.max(0.8, c.sx(0.3, Z)));
  const cols = ['#a8b0b8', '#c8a040', '#8a9aa8'];
  cols.forEach((col, i) => { const a = c.p(x0, h + 0.4 + i * 0.6, Z), b = c.p(x1, h + 0.4 + i * 0.6, Z); s += Ln(`M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`, c.air(col, Z), Math.max(0.8, c.sx(0.5, Z))); });
  return s;
}
/** Windrad: Turm auf dem Boden, Gondel, Rotor gegen den Wind gedreht (Rotorebene senkrecht zur Windrichtung) */
function turbine(c, X, Z, r) {
  c.foot('Windrad', X, 0, Z);
  const hh = 95, R0 = 55;
  const [bx, by] = c.p(X, 0, Z), top = c.p(X, hh, Z), w = Math.max(1, c.sx(3.5, Z));
  const col = c.air(c.shade('#eef0f2', [0, 0, -1]), Z, 0.9);
  let s = P(dq([[bx - w / 2, by], [top[0] - w / 4, top[1]], [top[0] + w / 4, top[1]], [bx + w / 2, by]]), col);
  // Rotorebene: senkrecht zum Wind (wx, wz); u ist die waagerechte Achse in der Rotorebene
  const wx = c.wind, wz = c.windZ, len = Math.hypot(wx, wz) || 1, u = [wz / len, -wx / len];
  const a0 = r.range(0, 2.1);
  let blades = '';
  for (let i = 0; i < 3; i++) {
    const a = a0 + (i * Math.PI * 2) / 3;
    const tip = c.p(X + u[0] * Math.cos(a) * R0, hh + Math.sin(a) * R0, Z + u[1] * Math.cos(a) * R0);
    const mid = c.p(X + u[0] * Math.cos(a + 0.08) * R0 * 0.3, hh + Math.sin(a + 0.08) * R0 * 0.3, Z + u[1] * Math.cos(a + 0.08) * R0 * 0.3);
    blades += `M${n(top[0])} ${n(top[1])}L${n(mid[0])} ${n(mid[1])}L${n(tip[0])} ${n(tip[1])}z`;
  }
  // Gondel zeigt in den Wind
  const nose = c.p(X - (wx / len) * 4, hh, Z - (wz / len) * 4), tail = c.p(X + (wx / len) * 5, hh, Z + (wz / len) * 5);
  s += Ln(`M${n(nose[0])} ${n(nose[1])}L${n(tail[0])} ${n(tail[1])}`, col, Math.max(1, c.sx(3, Z)));
  s += P(blades, col) + Ln(blades, col, Math.max(0.5, c.sx(0.6, Z)));
  if (c.T.night || c.T.lamps) { s += C(top[0], top[1] - 1, 1.4, '#ff4a3a'); c.hooks.push({ t: 'warn', x: top[0], y: top[1] - 1, r: 1 }); }
  return s;
}
/** Stromtrasse: Gittermasten, Leiterseile hängen zwischen den Masten durch */
function powerLine(c, r, pl, add) {
  const Xs = (pl.x < c.W / 2 ? 1 : -1) * r.range(30, 70);
  const zs = [];
  for (let z = pl.Z + 25; z < 1400; z *= 1.55) zs.push(z);
  const hp = 38, arms = [[-7, hp - 4], [7, hp - 4], [-5, hp - 11], [5, hp - 11]];
  zs.forEach((Z, i) => add(Z, () => {
    c.foot('Strommast', Xs, 0, Z);
    const col = c.air('#5a606a', Z, 0.9), lw = Math.max(0.5, c.sx(0.35, Z));
    const b0 = c.p(Xs - 3, 0, Z), b1 = c.p(Xs + 3, 0, Z), t0 = c.p(Xs - 0.8, hp, Z), t1 = c.p(Xs + 0.8, hp, Z);
    let d = `M${n(b0[0])} ${n(b0[1])}L${n(t0[0])} ${n(t0[1])}L${n(t1[0])} ${n(t1[1])}L${n(b1[0])} ${n(b1[1])}`;
    for (let k = 0; k < 6; k++) { const ya = (hp * k) / 6, yb = (hp * (k + 1)) / 6, xa = 3 - 2.2 * (k / 6), xb = 3 - 2.2 * ((k + 1) / 6); const p0 = c.p(Xs - xa, ya, Z), p1 = c.p(Xs + xb, yb, Z), p2 = c.p(Xs + xa, ya, Z), p3 = c.p(Xs - xb, yb, Z); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}M${n(p2[0])} ${n(p2[1])}L${n(p3[0])} ${n(p3[1])}`; }
    for (const [ax, ay] of [[-7, hp - 4], [-5, hp - 11]]) { const a = c.p(Xs + ax, ay, Z), e = c.p(Xs - ax, ay, Z); d += `M${n(a[0])} ${n(a[1])}L${n(e[0])} ${n(e[1])}`; }
    let s = Ln(d, col, lw);
    // Leiterseile zum nächsten (ferneren) Mast: Kettenlinie, tiefster Punkt in der Mitte
    if (i + 1 < zs.length) {
      const Z2 = zs[i + 1];
      let w = '';
      for (const [ax, ay] of arms) {
        for (let k = 0; k <= 12; k++) {
          const t = k / 12, Zt = Z + (Z2 - Z) * t, sag = 4 * t * (1 - t) * (5 + (Z2 - Z) * 0.012);
          const q = c.p(Xs + ax, ay - sag, Zt);
          w += (k ? 'L' : 'M') + n(q[0]) + ' ' + n(q[1]);
        }
      }
      s += Ln(w, c.air('#3a3e46', Z, 0.9), Math.max(0.5, c.sx(0.08, Z) + 0.3), O(0.8));
    }
    c.shadowOn(castBox(c, Xs - 3, Xs + 3, Z - 3, Z + 3, hp * 0.6, 0));
    return s;
  }));
}
/** Solarfeld: Modulreihen auf Gestellen (die Gestelle stehen auf dem Boden) */
function solarField(c, r, pl, add) {
  const sd = pl.x < c.W / 2 ? 1 : -1;
  const X0 = pl.X + sd * (pl.hw + 6), X1 = X0 + sd * r.range(30, 60);
  const za = pl.Z + 6;
  for (let k = 0; k < 8; k++) {
    const Z = za + k * 7;
    add(Z, () => {
      const xa = Math.min(X0, X1), xb = Math.max(X0, X1);
      c.foot('Solargestell', xa, 0, Z); c.foot('Solargestell', xb, 0, Z);
      const low = 0.6, high = 2.2, dz = 2.6;
      let s = '';
      for (let x = xa; x <= xb; x += 6) { const a = c.p(x, 0, Z + dz), b = c.p(x, high, Z + dz), e = c.p(x, 0, Z), f = c.p(x, low, Z); s += Ln(`M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}M${n(e[0])} ${n(e[1])}L${n(f[0])} ${n(f[1])}`, c.air('#6a6e76', Z), Math.max(0.5, c.sx(0.12, Z))); }
      const q = dq([c.p(xa, low, Z), c.p(xb, low, Z), c.p(xb, high, Z + dz), c.p(xa, high, Z + dz)]);
      s += P(q, c.lgu([[0, c.air(mix('#1e3050', c.T.sky[2], 0.35), Z)], [1, c.air('#16243c', Z)]], 0, c.p(0, high, Z + dz)[1], 0, c.p(0, low, Z)[1]));
      if (c.T.snow) s += P(q, '#f2f5f8', O(0.7));
      c.shadowOn(castBox(c, xa, xb, Z, Z + dz, 1.4, 0));
      return s;
    });
  }
}
/** Rebzeilen am Weinberg: Zeilen im Abstand von 2,2 m in die Tiefe, Rebstöcke an Pfählen, Laubwand mit Trauben */
function vines(c, r, pl, add) {
  const sd = pl.x < c.W / 2 ? 1 : -1;
  const T = c.T;
  const leaf = T.snow ? '#c8d0d6' : c.tod === 'dusk' || c.tod === 'dawn' ? '#5e6e34' : '#4e7a34';
  for (let k = 0; k < 9; k++) {
    const X = pl.X + sd * (pl.hw + 4 + k * 2.2);
    const z0 = Math.max(3.5, Math.abs(X) * c.f / (c.W * 0.62));
    const zs = [];
    for (let z = z0; z < 140; z *= 1.09) zs.push(z);
    const rr = r.fork(`z${k}`);
    add(z0, () => {
      let posts = '', top = [], bot = [], grapes = '';
      for (const z of zs) {
        c.foot('Rebstock', X, 0, z);
        const a = c.p(X, 0, z), b = c.p(X, 1.7, z);
        posts += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`;
        top.push(c.p(X, 1.45 + rr.range(-0.12, 0.12), z));
        bot.push(c.p(X, 0.55 + rr.range(-0.05, 0.05), z));
        if (!T.snow && c.sx(1, z) > 30 && rr() < 0.6) { const q = c.p(X + rr.range(-0.1, 0.1), 0.75, z); grapes += `M${n(q[0])} ${n(q[1])}m-2 0a2 3 0 1 0 4 0a2 3 0 1 0 -4 0`; }
      }
      const zm = zs[Math.floor(zs.length / 3)];
      c.shadowOn(castBox(c, X - 0.3, X + 0.3, z0, 140, 1.4, 0));
      let s = Ln(posts, c.air('#5a4636', zm, 0.8), 1);
      s += P(dq([...top, ...bot.reverse()]), c.lgu([[0, c.air(lighten(leaf, 0.1), zm)], [1, c.air(darken(leaf, 0.25), zm)]], 0, top[0][1], 0, bot[bot.length - 1][1]));
      if (grapes) s += P(grapes, '#4a2a4a', O(0.85));
      return s;
    });
  }
}
/** Weidezaun: Pfähle im Boden, zwei Drähte */
function fence(c, X, z0, z1) {
  let posts = '', wire = '';
  for (let z = z0; z <= z1; z *= 1.18) { c.foot('Zaunpfahl', X, 0, z); const a = c.p(X, 0, z), b = c.p(X, 1.2, z); posts += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  for (const y of [0.7, 1.1]) { const a = c.p(X, y, z0), b = c.p(X, y, z1); wire += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  return Ln(posts, c.air('#6a5040', 10), 2) + Ln(wire, c.air('#4a4440', 10), 0.6, O(0.7));
}
