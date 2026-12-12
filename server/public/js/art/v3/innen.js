// Stufe 3, Kulisse „Innenraum“ (Saal, Börsensaal, Pressesaal, Labor … für Motive mit room): ein Raum als Kasten in
// Fluchtperspektive. Rückwand mit Fenstern (draußen der Ort der Meldung, Tageszeit und Wetter), Fensterwand auf der
// Sonnenseite mit Lichtbahnen auf dem Boden (Richtung aus der Sonnenrichtung), glänzender Boden mit senkrechter
// Spiegelung, Decke mit Leuchten an Seilen. Nachts warmes Licht innen, draußen Stadtlichter.
import { mix, lighten, darken, n, dq, P, R, C, E, Ln, G, O, circ, glow } from './core.js';
import { farCity } from './bauten.js';

const URBAN = new Set(['skyline', 'bankenviertel', 'altstadt', 'vorstadt', 'hafen', 'werft', 'kanal', 'promenade', 'bucht', 'industrie']);

export function prep(c) {
  c.ground = () => 0;
  return { standY: 0, zMax: 22, room: true };
}

export function build(c, p, r, pl) {
  const T = c.T, side = c.side;
  const Zw = pl.Z + r.range(2, 4);                     // Rückwand
  const half = Math.max(5.5, (((c.W / 2) * Zw) / c.f) * r.range(0.72, 0.86));
  const Yc = Math.max(c.camY + 2.2, r.range(4.6, 6.2)); // Decke
  const wallC = r.pick(['#e8e0d2', '#dfe4e6', '#e6dccd', '#d8d2c8', mix('#e8e0d2', c.pal.lt, 0.4)]);
  const wall = (nv) => c.shade(wallC, nv);
  const items = [];
  let s = '';
  // ------------------------------------------------ Draußen (hinter den Fenstern): Himmel ist schon gezeichnet
  const outside = () => {
    let o = '';
    if (URBAN.has(p.bg)) o += farCity(c, r.fork('draussen'), 900, p.bg === 'altstadt' ? 'alt' : 'tuerme', -1.2, 1.2, 0) + farCity(c, r.fork('draussen2'), 400, 'buero', -1.2, 1.2, 0);
    else {
      const y0 = c.p(0, 0, 900)[1];
      let d = `M0 ${n(y0 + 2)}`;
      for (let x = 0; x <= c.W; x += 40) d += `L${x} ${n(c.p(0, 20 + 14 * Math.sin(x * 0.009 + 1), 900)[1])}`;
      o += P(d + `L${c.W} ${n(y0 + 2)}z`, c.air(c.shade(T.snow ? '#e8edf2' : '#5d7a4a', [0, 0, -1]), 900, 0.9));
    }
    o += R(0, c.hz, c.W, c.H - c.hz, c.air(T.snow ? '#e8edf2' : '#7a8a6a', 300, 0.9));
    return o;
  };
  // ------------------------------------------------ Rückwand mit Fenstern
  const wy0 = 1.0, wy1 = Math.min(Yc - 0.6, 4.4);
  const k = r.int(2, 4), ww = (2 * half) / k;
  // Fenster der Rückwand: gleichmäßig verteilt; hängt dort eine Leinwand oder Tafel (pl.wall), nur links und rechts
  // davon (die Tafel verdeckt kein Fenster)
  const wins = [];
  if (pl.wall) {
    const gap = 0.7;
    for (const [a, b] of [[-half + 0.4, pl.wall.x0 - gap], [pl.wall.x1 + gap, half - 0.4]]) {
      const len = b - a;
      if (len < 1.4) continue;
      const kk = Math.max(1, Math.min(2, Math.floor(len / 2.6))), w1 = len / kk;
      for (let i = 0; i < kk; i++) wins.push([a + w1 * i + w1 * 0.12, a + w1 * (i + 1) - w1 * 0.12]);
    }
  } else for (let i = 0; i < k; i++) wins.push([-half + ww * i + ww * 0.18, -half + ww * (i + 1) - ww * 0.18]);
  let holes = '', frames = '';
  for (const [x0, x1] of wins) {
    const q = dq([c.p(x0, wy0, Zw), c.p(x1, wy0, Zw), c.p(x1, wy1, Zw), c.p(x0, wy1, Zw)]);
    holes += q;
    const a = c.p(x0, wy0, Zw), b = c.p(x1, wy1, Zw), m = c.p((x0 + x1) / 2, 0, Zw);
    frames += `M${n(a[0])} ${n(a[1])}H${n(b[0])}V${n(b[1])}H${n(a[0])}zM${n(m[0])} ${n(a[1])}V${n(b[1])}M${n(a[0])} ${n(c.p(0, wy0 + (wy1 - wy0) * 0.62, Zw)[1])}H${n(b[0])}`;
  }
  const back = dq([c.p(-half, 0, Zw), c.p(half, 0, Zw), c.p(half, Yc, Zw), c.p(-half, Yc, Zw)]);
  // Draußen nur in den Fensteröffnungen sichtbar
  if (holes) s += G(outside() + weatherOutside(c, r), `clip-path="${c.clip(holes)}"`);
  s += `<path d="${back}${holes}" fill="${c.air(wall([0, 0, -1]), 8, 0.3)}" fill-rule="evenodd"/>`;
  if (frames) s += Ln(frames, darken(wallC, 0.45), Math.max(1.5, c.sx(0.12, Zw)));
  // Fensterbank und Sockelleiste
  s += P(dq([c.p(-half, 0, Zw), c.p(half, 0, Zw), c.p(half, 0.12, Zw), c.p(-half, 0.12, Zw)]), darken(wallC, 0.3));
  // ------------------------------------------------ Seitenwände (eine mit Fenstern zur Sonnenseite)
  for (const sd of [-1, 1]) {
    const X = sd * half, nv = [-sd, 0, 0];
    const q = dq([c.p(X, 0, 0.6), c.p(X, 0, Zw), c.p(X, Yc, Zw), c.p(X, Yc, 0.6)]);
    let col = wall(nv);
    if (sd === side && !T.diffuse && !T.night) col = lighten(col, 0.04);
    s += P(q, col) + P(q, c.lgu([[0, '#000', 0.18], [1, '#000', 0]], c.p(X, 0, 1)[0], 0, c.p(X, 0, Zw)[0], 0));
    // Pfeiler bzw. Fenster
    let win = '', pil = '';
    for (let z = 2; z < Zw - 0.5; z += 3) {
      if (sd === side) win += dq([c.p(X, wy0, z), c.p(X, wy0, z + 1.8), c.p(X, wy1, z + 1.8), c.p(X, wy1, z)]);
      else pil += dq([c.p(X, 0, z), c.p(X, 0, z + 0.4), c.p(X, Yc, z + 0.4), c.p(X, Yc, z)]);
    }
    if (win) s += P(win, T.night ? '#141c38' : mix(T.sky[2], '#ffffff', T.diffuse ? 0.2 : 0.35)) + Ln(win, darken(wallC, 0.45), 1.2);
    if (pil) s += P(pil, darken(col, 0.06));
  }
  // ------------------------------------------------ Decke mit Platten und Leuchten an Seilen
  const ceil = dq([c.p(-half, Yc, 0.6), c.p(half, Yc, 0.6), c.p(half, Yc, Zw), c.p(-half, Yc, Zw)]);
  s += P(ceil, c.shade(lighten(wallC, 0.05), [0, -1, 0]));
  let cl = '';
  for (let z = 2; z < Zw; z += 2.5) { const a = c.p(-half, Yc, z), b = c.p(half, Yc, z); cl += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  for (let x = -half; x <= half; x += 2.5) { const a = c.p(x, Yc, 0.6), b = c.p(x, Yc, Zw); cl += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  s += Ln(cl, darken(wallC, 0.15), 0.8, O(0.6));
  // ------------------------------------------------ Boden: Parkett oder Stein, glänzend
  const floorC = r.pick(['#a8794f', '#8a6a4a', '#9a9a96', '#7a6a5a']);
  const fl = dq([c.p(-half, 0, 0.6), c.p(half, 0, 0.6), c.p(half, 0, Zw), c.p(-half, 0, Zw)]);
  s += P(fl, c.lgu([[0, c.shade(darken(floorC, 0.15), [0, 1, 0])], [1, c.shade(floorC, [0, 1, 0])]], 0, c.p(0, 0, Zw)[1], 0, c.H));
  let fd = '';
  for (let x = -half; x <= half; x += 0.9) { const a = c.p(x, 0, 0.6), b = c.p(x, 0, Zw); fd += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  s += Ln(fd, darken(floorC, 0.3), 0.6, O(0.45));
  // Spiegelung der Rückwandfenster im Boden: senkrecht darunter (an der Bodenfläche gespiegelt)
  c.mirror = 0;
  let mh = '';
  for (const [x0, x1] of wins) mh += dq([c.p(x0, wy0, Zw), c.p(x1, wy0, Zw), c.p(x1, wy1, Zw), c.p(x0, wy1, Zw)]);
  c.mirror = null;
  if (mh) s += G(P(mh, T.night ? '#3a4a7a' : T.sky[2]), `clip-path="${c.clip(fl)}" opacity="0.22"` + (c.lite ? '' : ` filter="${c.blur(2)}"`));
  // Lichtbahnen: Sonnenlicht fällt durch die Fenster der Sonnenseite schräg auf den Boden
  if (!T.diffuse && !T.night) {
    const S = c.sunV, X = side * half;
    let beams = '';
    for (let z = 2; z < Zw - 0.5; z += 3) {
      const corner = (y, zz) => { const t = y / S[1]; return c.p(X - S[0] * t, 0, zz - S[2] * t); };
      beams += dq([corner(wy0, z), corner(wy0, z + 1.8), corner(wy1, z + 1.8), corner(wy1, z)]);
    }
    s += G(P(beams, T.sunCol ?? '#fff4d6', O(T.tod === 'day' ? 0.28 : 0.34)), `clip-path="${c.clip(fl)}"`);
  }
  // Leuchten hängen an Seilen von der Decke, hinter dem Motiv (sonst verdecken sie Tafeln und Leinwände)
  for (const i of [-1, 1]) {
    const X = i * half * r.range(0.5, 0.7), Z = Math.min(Zw - 0.4, pl.Z + r.range(0.6, 1.4));
    items.push({ z: Z + 0.01, f: () => {
      const top = c.p(X, Yc, Z), y = Math.max(Yc - r.range(0.7, 1.1), pl.wall ? Math.min(Yc - 0.3, pl.wall.y1 + 0.6) : 0), l = c.p(X, y, Z), rw = c.sx(0.45, Z);
      let o = Ln(`M${n(top[0])} ${n(top[1])}V${n(l[1])}`, '#3a3a40', Math.max(0.6, c.sx(0.02, Z)));
      o += `<path d="M${n(l[0] - rw)} ${n(l[1] + rw * 0.55)}Q${n(l[0])} ${n(l[1] - rw * 0.5)} ${n(l[0] + rw)} ${n(l[1] + rw * 0.55)}z" fill="#2e3036"/>`;
      o += E(l[0], l[1] + rw * 0.52, rw * 0.8, rw * 0.16, '#fff2c8');
      o += glow(c, l[0], l[1] + rw * 0.6, rw * (T.night ? 5 : 3), '#ffd890', '#fff8e0', T.night ? 1 : 0.6);
      return o;
    } });
  }
  // Innenlicht: nachts warm, tagsüber Helligkeit zur Fensterseite
  const front = (T.night ? R(0, 0, c.W, c.H, c.rgu([[0, '#ffd890', 0.22], [1, '#ffd890', 0]], c.W / 2, c.H * 0.25, c.W * 0.7, 0.7)) : '')
    + R(0, 0, c.W, c.H, c.lgu([[0, '#000', 0.16], [0.5, '#000', 0], [1, '#000', 0.12]], 0, 0, c.W, 0));
  c.room = true;
  c.room3 = { Zw, half, Yc };
  return { far: '', ground: s, items, front, room: true, walk: (X, Z) => Math.abs(X) < half - 1 && Z > 2 && Z < Zw - 1, zFront: Zw - 1, people: 0, noMirror: true };
}

/** Wetter hinter dem Fenster: Regenstriche, Schneeflocken, Nebelschleier */
function weatherOutside(c, r) {
  const T = c.T;
  let s = '';
  if (T.wx === 'rain' || T.wx === 'storm') {
    let d = '';
    const rr = r.fork('fensterregen');
    for (let i = 0; i < 200; i++) { const x = rr.range(0, c.W), y = rr.range(0, c.H); d += `M${n(x)} ${n(y)}l${n(c.rainSlant * 20)} 20`; }
    s += Ln(d, '#dfe6ee', 1, O(0.4));
  }
  if (T.wx === 'snow') { let d = ''; const rr = r.fork('fensterschnee'); for (let i = 0; i < 160; i++) d += circ(rr.range(0, c.W), rr.range(0, c.H), rr.range(1, 2.6)); s += P(d, '#ffffff', O(0.85)); }
  if (T.wx === 'fog') s += R(0, 0, c.W, c.H, T.haze, O(0.6));
  return s;
}
