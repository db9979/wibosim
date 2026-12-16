// Stufe 3, Kulisse „Innenraum“ (Saal, Börsensaal, Pressesaal, Labor … für Motive mit room): ein Raum als Kasten in
// Fluchtperspektive. Rückwand mit tiefen Fensterlaibungen (draußen der Ort der Meldung, Tageszeit und Wetter, in den
// Fenstern beider Wände), Jalousien, Wandgestaltung nach Raumstil (Lamellen, Akustikplatten, Fliesen, Sichtbeton,
// Sockelvertäfelung), Decke nach Raumstil (Lichtbänder mit Lüftungsrohr, Lichttraverse, Kassetten, Lichtplatten),
// Boden nach Raumstil (Teppichfliesen, Läufer, Linoleum, Stein, Parkett) mit Spiegelung und Lichtinseln,
// Kantenschatten in allen Ecken, Seitenwand mit Bildern, Tür mit Notausgangsschild, Feuerlöscher, Uhr, Pflanzen in
// den Ecken und eine Pflanze am Bildrand vorn (Tiefe). Stimmung: bei Krisen rotes Alarmlicht, bei guten Nachrichten
// warmes Licht. Raumstil und Stimmung: raum.js. Nachts warmes Licht innen, draußen Stadtlichter.
import { groundTex } from './material.js';
import { mix, lighten, darken, n, dq, P, R, C, E, Ln, G, O, circ, glow } from './core.js';
import { farCity } from './bauten.js';
import { STYLE, moodOf, hook, plant, sidePicture, sideDoor, sideShelf, extinguisher, sideQ, lightPool, beacon, clocks } from './raum.js';

const URBAN = new Set(['skyline', 'bankenviertel', 'altstadt', 'vorstadt', 'hafen', 'werft', 'kanal', 'promenade', 'bucht', 'industrie']);

export function prep(c) {
  c.ground = () => 0;
  return { standY: 0, zMax: 22, room: true };
}

/** Clip-Pfad mit Löchern (gerade-ungerade-Regel) */
const clipEO = (c, d) => `url(#${c.def(`ce${d}`, (id) => `<clipPath id="${id}"><path d="${d}" clip-rule="evenodd"/></clipPath>`)})`;

export function build(c, p, r, pl) {
  const T = c.T, side = c.side;
  const style = pl.style ?? 'halle', st = STYLE[style] ?? STYLE.halle, mood = moodOf(p);
  const dr = r.fork('deko');
  const Zw = pl.Z + r.range(2, 4);                     // Rückwand
  const half = pl.half ?? Math.max(5.5, (((c.W / 2) * Zw) / c.f) * r.range(0.72, 0.86));
  // Decke; ein Motiv kann eine niedrige Decke vorgeben (Handelssaal: etwa 3,5 m, die Kamera steht darunter)
  const Yc = pl.yc != null ? Math.max(c.camY + 0.6, pl.yc) : Math.max(c.camY + 2.2, r.range(st.yc[0], st.yc[1]));
  const wallC = style === 'halle' ? r.pick([...st.walls, mix('#e8e0d2', c.pal.lt, 0.4)]) : r.pick(st.walls);
  const dark = style === 'handel' || style === 'buehne';
  const wall = (nv) => c.shade(wallC, nv);
  const items = [];
  let s = '';
  // Kunstlicht: nachts, in der Dämmerung und bei Gewitter erhellen die Deckenleuchten den Raum (warm, von oben); ohne
  // das wäre ein Innenraum so dunkel wie die Straße draußen. Draußen vor dem Fenster bleibt das Licht der Tageszeit.
  const outdoor = { amb: c.amb, lk: c.lk, sunCol: c.sunCol, skyCol: c.skyCol };
  const art = T.night || c.tod === 'dusk' || T.wx === 'storm';
  if (art) Object.assign(c, { amb: T.night ? 0.7 : 0.66, lk: 0.5, sunCol: '#ffe0b0', skyCol: '#5a5450' });
  // innen: Kantenlicht nur schwach (Fenster, Leuchten), Licht von oben aus den Deckenleuchten, Verdeckung wie bei Tag
  Object.assign(c, { rimK: Math.min(c.rimK ?? 0, 0.34), rimCol: art ? '#fff0d0' : c.rimCol, skyK: 0.06, aoK: 1 });
  // ------------------------------------------------ Draußen (hinter den Fenstern): Himmel ist schon gezeichnet
  const outside = () => {
    const inner = { amb: c.amb, lk: c.lk, sunCol: c.sunCol, skyCol: c.skyCol };
    Object.assign(c, outdoor);
    const o = outside0();
    Object.assign(c, inner);
    return o;
  };
  const outside0 = () => {
    let o = '';
    if (URBAN.has(p.bg)) o += farCity(c, r.fork('draussen'), 900, p.bg === 'altstadt' ? 'alt' : 'tuerme', -1.2, 1.2, 0) + farCity(c, r.fork('draussen2'), 400, 'buero', -1.2, 1.2, 0) + farCity(c, r.fork('draussen3'), 140, p.bg === 'altstadt' || p.bg === 'vorstadt' ? 'alt' : 'buero', -1.6, 1.6, -2);
    else {
      const y0 = c.p(0, 0, 900)[1];
      let d = `M0 ${n(y0 + 2)}`;
      for (let x = 0; x <= c.W; x += 40) d += `L${x} ${n(c.p(0, 20 + 14 * Math.sin(x * 0.009 + 1), 900)[1])}`;
      o += P(d + `L${c.W} ${n(y0 + 2)}z`, c.air(c.shade(T.snow ? '#e8edf2' : '#5d7a4a', [0, 0, -1]), 900, 0.9));
      // Baumreihe in der Ferne
      let tr = '';
      const rr = r.fork('baeume');
      for (let x = rr.range(0, 30); x < c.W; x += rr.range(18, 46)) { const y = c.p(0, 0, 260)[1], h = rr.range(8, 18); tr += circ(x, y - h, h * 0.7, h); }
      o += P(tr, c.air(c.shade(T.snow ? '#c8d0d8' : '#3f5a3a', [0, 0, -1]), 260, 0.8));
    }
    o += R(0, c.hz, c.W, c.H - c.hz, c.air(T.snow ? '#e8edf2' : '#7a8a6a', 300, 0.9));
    return o;
  };
  // ------------------------------------------------ Rückwand mit Fenstern (tiefe Laibung)
  const wy0 = 1.0, wy1 = Math.min(Yc - 0.6, 4.4), depth = 0.28;
  const k = r.int(2, 4), ww = (2 * half) / k;
  // Fenster der Rückwand: gleichmäßig verteilt; hängt dort eine Leinwand oder Tafel (pl.wall), nur links und rechts
  // davon (die Tafel verdeckt kein Fenster)
  const wins = [];
  if (st.noWin || pl.noWin) { /* fensterloser Raum (Tresor, Reinraum) */ } else if (pl.wall) {
    const gap = 0.7;
    for (const [a, b] of [[-half + 0.4, pl.wall.x0 - gap], [pl.wall.x1 + gap, half - 0.4]]) {
      const len = b - a;
      if (len < 1.4) continue;
      const kk = Math.max(1, Math.min(2, Math.floor(len / 2.6))), w1 = len / kk;
      for (let i = 0; i < kk; i++) wins.push([a + w1 * i + w1 * 0.12, a + w1 * (i + 1) - w1 * 0.12]);
    }
  } else for (let i = 0; i < k; i++) wins.push([-half + ww * i + ww * 0.18, -half + ww * (i + 1) - ww * 0.18]);
  const Zg = Zw + depth;                                // Glasebene hinter der Laibung
  let holes = '', glass = '', frames = '', reveal = '', blinds = '';
  for (const [x0, x1] of wins) {
    const outer = dq([c.p(x0, wy0, Zw), c.p(x1, wy0, Zw), c.p(x1, wy1, Zw), c.p(x0, wy1, Zw)]);
    const inner = dq([c.p(x0, wy0, Zg), c.p(x1, wy0, Zg), c.p(x1, wy1, Zg), c.p(x0, wy1, Zg)]);
    holes += outer;
    glass += inner;
    reveal += outer + inner;
    const a = c.p(x0, wy0, Zg), b = c.p(x1, wy1, Zg), m = c.p((x0 + x1) / 2, 0, Zg);
    frames += `M${n(a[0])} ${n(a[1])}H${n(b[0])}V${n(b[1])}H${n(a[0])}zM${n(m[0])} ${n(a[1])}V${n(b[1])}M${n(a[0])} ${n(c.p(0, wy0 + (wy1 - wy0) * 0.62, Zg)[1])}H${n(b[0])}`;
    hook(c, { t: 'pane', x: a[0], y: b[1], w: b[0] - a[0], h: a[1] - b[1] });
    // Jalousie: bei manchen Fenstern halb heruntergelassen
    if (dr.chance(0.4)) {
      const yb = wy1 - (wy1 - wy0) * dr.range(0.2, 0.55);
      let d = '';
      for (let y = wy1 - 0.06; y > yb; y -= 0.09) { const u = c.p(x0, y, Zg - 0.03), v = c.p(x1, y, Zg - 0.03); d += `M${n(u[0])} ${n(u[1])}H${n(v[0])}`; }
      const u = c.p(x0, yb, Zg - 0.03), v = c.p(x1, wy1, Zg - 0.03);
      blinds += R(u[0], v[1], v[0] - u[0], u[1] - v[1], T.night ? '#3a3e48' : '#d8d6d0', O(0.82)) + Ln(d, T.night ? '#22262e' : '#a8a6a0', Math.max(0.5, c.sx(0.02, Zg)), O(0.8));
    }
  }
  const back = dq([c.p(-half, 0, Zw), c.p(half, 0, Zw), c.p(half, Yc, Zw), c.p(-half, Yc, Zw)]);
  // ------------------------------------------------ Seitenwände: Fenster auf der Sonnenseite, Pfeiler gegenüber
  // Glasfassade (Handelssaal): raumhohe Scheiben ohne Brüstung, sonst Fenster mit Brüstung im Abstand von 3 m
  const sideWins = [], fac = !!st.facade, sy0 = fac ? 0.25 : wy0, sy1 = fac ? Yc - 0.12 : wy1;
  if (st.noWin || pl.noWin) { /* keine Seitenfenster */ } else if (fac) for (let z = 1; z < Zw - 0.4; z += 1.5) sideWins.push([z, Math.min(z + 1.5, Zw - 0.2)]);
  else for (let z = 2; z < Zw - 0.5; z += 3) sideWins.push([z, z + 1.8]);
  let sideGlass = '';
  for (const [z0, z1] of sideWins) sideGlass += sideQ(c, side * half, z0, z1, sy0, sy1);
  // Draußen nur in den Fensteröffnungen sichtbar (Rückwand und Fensterseite)
  // ohne Niederschlag im Bild (c.wxOff) fällt Regen in den Fenstern der Rückwand nur in der eigenen Ebene darüber
  // (Merkpunkte 'pane', parts/weatherfx.js); die Seitenfenster ohne Merkpunkt behalten ihn im Bild
  if (glass) {
    const wo = weatherOutside(c, r);
    s += G(outside() + wo.fog + (c.wxOff ? '' : wo.prec), `clip-path="${c.clip(glass + sideGlass)}"`);
    if (c.wxOff && wo.prec && sideGlass) s += G(wo.prec, `clip-path="${c.clip(sideGlass)}"`);
  }
  // Rückwand mit Löchern, Wandgestaltung
  const backHoles = back + holes;
  s += `<path d="${backHoles}" fill="${c.air(wall([0, 0, -1]), 8, 0.3)}" fill-rule="evenodd"/>`;
  s += G(wallFinish(c, st.panel, wallC, -half, half, Yc, Zw, dr), `clip-path="${clipEO(c, backHoles)}"`);
  // Laibung (Ring zwischen Wandloch und Glas) und Fensterrahmen
  if (reveal) s += `<path d="${reveal}" fill="${darken(wall([0, 0, -1]), 0.14)}" fill-rule="evenodd"/>`;
  if (glass) s += P(glass, '#ffffff', O(T.night ? 0.03 : 0.07));
  s += blinds;
  if (frames) s += Ln(frames, darken(wallC, 0.5), Math.max(1.5, c.sx(0.1, Zg)));
  // Fensterbank (innen) unter jedem Fenster
  for (const [x0, x1] of wins) s += P(dq([c.p(x0 - 0.08, wy0, Zw - 0.12), c.p(x1 + 0.08, wy0, Zw - 0.12), c.p(x1 + 0.08, wy0, Zw + depth), c.p(x0 - 0.08, wy0, Zw + depth)]), lighten(wallC, 0.12));
  // Sockelleiste und Kantenschatten der Rückwand (Boden und Decke)
  s += P(dq([c.p(-half, 0, Zw), c.p(half, 0, Zw), c.p(half, 0.12, Zw), c.p(-half, 0.12, Zw)]), darken(wallC, 0.3));
  {
    const yF = c.p(0, 0, Zw)[1], yT = c.p(0, Yc, Zw)[1], yA = c.p(0, 0.9, Zw)[1], yB = c.p(0, Yc - 0.7, Zw)[1], xa = c.p(-half, 0, Zw)[0], xb = c.p(half, 0, Zw)[0];
    s += R(xa, yA, xb - xa, yF - yA, c.lgu([[0, '#000', 0], [1, '#000', 0.22]], 0, yA, 0, yF));
    s += R(xa, yT, xb - xa, yB - yT, c.lgu([[0, '#000', 0.2], [1, '#000', 0]], 0, yT, 0, yB));
    const xm = c.sx(0.8, Zw);
    s += R(xa, yT, xm, yF - yT, c.lgu([[0, '#000', 0.2], [1, '#000', 0]], xa, 0, xa + xm, 0)) + R(xb - xm, yT, xm, yF - yT, c.lgu([[0, '#000', 0], [1, '#000', 0.2]], xb - xm, 0, xb, 0));
  }
  // ------------------------------------------------ Seitenwände
  for (const sd of [-1, 1]) {
    const X = sd * half, nv = [-sd, 0, 0];
    const q = dq([c.p(X, 0, 0.6), c.p(X, 0, Zw), c.p(X, Yc, Zw), c.p(X, Yc, 0.6)]);
    let col = wall(nv);
    if (sd === side && !T.diffuse && !T.night) col = lighten(col, 0.04);
    const hole = sd === side ? sideGlass : '';
    s += `<path d="${q}${hole}" fill="${col}" fill-rule="evenodd"/>` + P(q + hole, c.lgu([[0, '#000', 0.18], [1, '#000', 0]], c.p(X, 0, 1)[0], 0, c.p(X, 0, Zw)[0], 0), ' fill-rule="evenodd"');
    // Sockelvertäfelung bzw. Brüstung: Leiste bei 1 m, Sockelleiste
    const rail = sideQ(c, X, 0.6, Zw, 0.95, 1.0), skirt = sideQ(c, X, 0.6, Zw, 0, 0.12);
    s += P(skirt, darken(wallC, 0.3)) + (style === 'labor' || style === 'tresor' || (fac && sd === side) ? '' : P(rail, darken(col, 0.12)));
    let win = '', pil = '';
    if (sd === side && !st.noWin && !pl.noWin) {
      const tr = fac ? 1.1 : wy0 + (wy1 - wy0) * 0.62;
      for (const [z0, z1] of sideWins) win += `M${n(c.p(X, sy0, z0)[0])} ${n(c.p(X, sy0, z0)[1])}L${n(c.p(X, sy0, z1)[0])} ${n(c.p(X, sy0, z1)[1])}L${n(c.p(X, sy1, z1)[0])} ${n(c.p(X, sy1, z1)[1])}L${n(c.p(X, sy1, z0)[0])} ${n(c.p(X, sy1, z0)[1])}z`
        + (fac ? '' : `M${n(c.p(X, wy0, (z0 + z1) / 2)[0])} ${n(c.p(X, wy0, (z0 + z1) / 2)[1])}L${n(c.p(X, wy1, (z0 + z1) / 2)[0])} ${n(c.p(X, wy1, (z0 + z1) / 2)[1])}`)
        + `M${n(c.p(X, tr, z0)[0])} ${n(c.p(X, tr, z0)[1])}L${n(c.p(X, tr, z1)[0])} ${n(c.p(X, tr, z1)[1])}`;
      s += P(sideGlass, '#ffffff', O(T.night ? 0.03 : 0.08)) + Ln(win, darken(wallC, 0.5), fac ? 2.2 : 1.6);
    } else {
      for (let z = 2; z < Zw - 0.5; z += 3) pil += sideQ(c, X, z, z + 0.4, 0, Yc);
      s += P(pil, darken(col, 0.06));
      // Wandschmuck zwischen den Pfeilern: Bild, Tür mit Notausgangsschild, Feuerlöscher, Uhr
      const bays = [];
      for (let z = 2.4; z + 2.6 < Zw - 0.3; z += 3) bays.push(z);
      bays.forEach((z, i) => {
        const kind = i === 0 ? 'tuer' : dr.pick(['bild', 'bild', 'uhr', 'leer']);
        if (kind === 'tuer') s += sideDoor(c, X, z + 0.5, z + 1.6, dr) + extinguisher(c, X, z + 2.2);
        else if (style === 'werk') { /* Fertigungshalle: kahle Wand, nur Tür und Feuerlöscher */ } else if (pl.noShelf) { /* Reinraum: glatte Wandpaneele, keine offenen Regale */ } else if (style === 'labor' || style === 'tresor' || (style === 'rat' && kind === 'leer')) s += sideShelf(c, X, z + 0.5, z + 2.4, dr, style === 'labor' ? 'flaschen' : 'ordner');
        else if (kind === 'bild') s += sidePicture(c, X, z + 0.5, z + 2.1, 1.5, Math.min(Yc - 0.8, 2.7), dr);
        else if (kind === 'uhr') s += clocks(c, X, 2.6, z + 1.3, 1, 0, dr, { labels: false, rad: 0.25 }).replace(/<circle/g, '<circle');
      });
    }
  }
  // ------------------------------------------------ Decke
  const ceil = dq([c.p(-half, Yc, 0.6), c.p(half, Yc, 0.6), c.p(half, Yc, Zw), c.p(-half, Yc, Zw)]);
  const ceilC = st.ceilC ? c.shade(st.ceilC, [0, -1, 0]) : dark ? darken(wallC, 0.25) : c.shade(lighten(wallC, 0.05), [0, -1, 0]);
  s += P(ceil, ceilC);
  const lamps = [];   // Lichtpunkte an der Decke (für Lichtinseln am Boden)
  s += ceiling(c, st.ceil, ceilC, half, Yc, Zw, lamps, dr, T);
  // Kantenschatten Decke an den Seitenwänden
  for (const sd of [-1, 1]) {
    const a = c.p(sd * half, Yc, 2), b = c.p(sd * (half - 1.2), Yc, 2);
    s += P(dq([c.p(sd * half, Yc, 0.6), c.p(sd * half, Yc, Zw), c.p(sd * (half - 1), Yc, Zw), c.p(sd * (half - 1), Yc, 0.6)]), c.lgu([[0, '#000', 0.18], [1, '#000', 0]], a[0], 0, b[0], 0));
  }
  // ------------------------------------------------ Boden
  const floorC = r.pick(st.floorC);
  const fl = dq([c.p(-half, 0, 0.6), c.p(half, 0, 0.6), c.p(half, 0, Zw), c.p(-half, 0, Zw)]);
  s += P(fl, c.lgu([[0, c.shade(darken(floorC, 0.15), [0, 1, 0])], [1, c.shade(floorC, [0, 1, 0])]], 0, c.p(0, 0, Zw)[1], 0, c.H));
  s += floorFinish(c, st.floor, floorC, half, Zw, dr, st.tile);
  // Material (material.js): Maserung im Parkett, Wolken und Körnung im Stein, leicht im Linoleum
  const fm = { parquet: 'holz', runner: 'holz', stone: 'stein', vinyl: 'stein' }[st.floor];
  if (fm) s += groundTex(c, fm, 0.6, Zw, 0, { half, a: st.floor === 'vinyl' ? 0.5 : 1 });
  const glossy = st.floor === 'parquet' || st.floor === 'vinyl' || st.floor === 'stone' || st.floor === 'runner';
  // Spiegelung der Rückwandfenster im Boden: senkrecht darunter (an der Bodenfläche gespiegelt)
  c.mirror = 0;
  let mh = '';
  for (const [x0, x1] of wins) mh += dq([c.p(x0, wy0, Zw), c.p(x1, wy0, Zw), c.p(x1, wy1, Zw), c.p(x0, wy1, Zw)]);
  c.mirror = null;
  if (mh) s += G(P(mh, T.night ? '#3a4a7a' : T.sky[2]), `clip-path="${c.clip(fl)}" opacity="${glossy ? 0.22 : 0.08}"` + (c.lite ? '' : ` filter="${c.blur(2)}"`));
  // Kantenschatten am Boden entlang der Wände
  for (const sd of [-1, 1]) {
    const a = c.p(sd * half, 0, 3), b = c.p(sd * (half - 0.9), 0, 3);
    s += P(dq([c.p(sd * half, 0, 0.6), c.p(sd * half, 0, Zw), c.p(sd * (half - 0.9), 0, Zw), c.p(sd * (half - 0.9), 0, 0.6)]), c.lgu([[0, '#000', 0.22], [1, '#000', 0]], a[0], 0, b[0], 0));
  }
  {
    const yb = c.p(0, 0, Zw)[1], yf = c.p(0, 0, Zw - 0.9)[1];
    s += R(0, yb, c.W, yf - yb, c.lgu([[0, '#000', 0.2], [1, '#000', 0]], 0, yb, 0, yf), ` clip-path="${c.clip(fl)}"`);
  }
  // Lichtinseln unter den Deckenleuchten (warm), nachts kräftiger
  let pools = '';
  for (const [X, Z] of lamps) pools += lightPool(c, X, Z, 1.4, '#fff0c8', T.night ? 0.2 : 0.09);
  s += pools;
  // Lichtbahnen: Sonnenlicht fällt durch die Fenster der Sonnenseite schräg auf den Boden
  if (!T.diffuse && !T.night) {
    const S = c.sunV, X = side * half;
    let beams = '';
    for (const [z0, z1] of sideWins) {
      const corner = (y, zz) => { const t = y / S[1]; return c.p(X - S[0] * t, 0, zz - S[2] * t); };
      beams += dq([corner(sy0, z0), corner(sy0, z1), corner(sy1, z1), corner(sy1, z0)]);
    }
    s += G(P(beams, T.sunCol ?? '#fff4d6', O(T.tod === 'day' ? 0.28 : 0.34)), `clip-path="${c.clip(fl)}"`);
  }
  // Leuchten hängen an Seilen von der Decke, hinter dem Motiv (sonst verdecken sie Tafeln und Leinwände)
  if (st.ceil !== 'strips' && st.ceil !== 'truss' && st.ceil !== 'raster') for (const i of [-1, 1]) {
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
  // ------------------------------------------------ Pflanzen: in den hinteren Ecken, vorn am Bildrand (Tiefe)
  const pr = r.fork('pflanzen');
  if (!pl.noPlants) for (const sd of [-1, 1]) {
    if (pr.chance(0.75)) { const X = sd * (half - 0.45), Z = Zw - 0.45; items.push({ z: Z, f: () => plant(c, X, Z, pr.fork(`e${sd}`), pr.range(1.3, 1.9), pl.cornerY ?? 0) }); }
  }
  if (!pl.noPlants && (style === 'halle' || style === 'labor' || style === 'rat') && pr.chance(0.5)) {
    const sd = pr.sign(), Z = pr.range(1.8, 2.2), X = sd * (((c.W * 0.5) * Z) / c.f);
    // nur wenn der Topf im Bild ist (bei hoher Kamera läge er weit unter dem Bildrand)
    if (c.p(X, 0.45, Z)[1] < c.H) items.push({ z: Z, f: () => G(plant(c, X, Z, pr.fork('vorn'), pr.range(1.1, 1.4)), c.lite ? 'opacity="0.96"' : `filter="${c.blur(1.2)}"`) });
  }
  // ------------------------------------------------ Stimmung: Alarm (rot), gute Nachricht (warm)
  if (mood === 'alarm') {
    for (const sd of [-1, 1]) items.push({ z: Zw - 0.05, f: () => beacon(c, sd * (half - 0.7), Yc - 0.35, Zw - 0.05) });
  }
  // Innenlicht: nachts warm, tagsüber Helligkeit zur Fensterseite; Stimmungsfarbe darüber
  let front = (T.night ? R(0, 0, c.W, c.H, c.rgu([[0, '#ffd890', 0.22], [1, '#ffd890', 0]], c.W / 2, c.H * 0.25, c.W * 0.7, 0.7)) : '')
    + R(0, 0, c.W, c.H, c.lgu([[0, '#000', 0.16], [0.5, '#000', 0], [1, '#000', 0.12]], 0, 0, c.W, 0));
  if (mood === 'alarm') front += R(0, 0, c.W, c.H * 0.45, c.lgu([[0, '#ff2a1a', 0.14], [1, '#ff2a1a', 0]], 0, 0, 0, c.H * 0.45));
  else if (mood === 'gut') front += R(0, 0, c.W, c.H, c.rgu([[0, '#ffc870', 0.16], [1, '#ffc870', 0]], c.W * (side > 0 ? 0.85 : 0.15), c.H * 0.2, c.W * 0.8, 0.7));
  else if (mood === 'schlecht') front += R(0, 0, c.W, c.H, '#1c2a48', O(0.08));
  c.room = true;
  c.room3 = { Zw, half, Yc, style, mood, wallC, dark, wins, wy0, wy1 };
  return { far: '', ground: s, items, front, room: true, walk: (X, Z) => Math.abs(X) < half - 1 && Z > 2 && Z < Zw - 1, zFront: Zw - 1, people: 0, noMirror: true };
}

/** Wandgestaltung der Rückwand nach Raumstil (wird auf die Wand ohne Fenster beschnitten) */
function wallFinish(c, kind, col, x0, x1, Yc, Z, r) {
  let s = '', d = '';
  const ln = (a, b, y0, y1) => rqd(c, a, y0, b, y1, Z);
  if (kind === 'slats') {
    // Sockel dunkel, darüber senkrechte Holzlamellen in warmem Ton (Akzentwand)
    s += rq(c, x0, 0, x1, 1.1, Z, darken(col, 0.18));
    for (let x = x0; x < x1; x += 0.22) d += ln(x, x + 0.1, 1.15, Yc);
    s += P(d, mix(col, '#a87a4a', 0.35), O(0.55));
    s += rq(c, x0, 1.1, x1, 1.16, Z, lighten(col, 0.2));
  } else if (kind === 'acoustic') {
    for (let x = x0; x < x1; x += 1.2) for (let y = 0.15; y < Yc; y += 1.2) if ((Math.round(x / 1.2) + Math.round(y / 1.2)) % 2) d += ln(x + 0.03, x + 1.17, y + 0.03, y + 1.17);
    s += P(d, lighten(col, 0.06));
    let j = '';
    for (let x = x0; x < x1; x += 1.2) j += ln(x, x + 0.02, 0, Yc);
    s += P(j, darken(col, 0.3), O(0.5));
  } else if (kind === 'tiles') {
    for (let x = x0; x < x1; x += 0.3) d += ln(x, x + 0.012, 0, 1.6);
    for (let y = 0.3; y < 1.6; y += 0.3) d += ln(x0, x1, y, y + 0.012);
    s += rq(c, x0, 0, x1, 1.6, Z, lighten(col, 0.04)) + P(d, darken(col, 0.18), O(0.7)) + rq(c, x0, 1.58, x1, 1.64, Z, '#5aa0b8', O(0.7));
  } else if (kind === 'concrete') {
    for (let x = x0; x < x1; x += 2.4) d += ln(x, x + 0.015, 0, Yc);
    for (let y = 1.2; y < Yc; y += 1.2) d += ln(x0, x1, y, y + 0.015);
    let dots = '';
    for (let x = x0 + 0.6; x < x1; x += 1.2) for (let y = 0.6; y < Yc; y += 0.6) { const [px, py] = c.p(x, y, Z); dots += circ(px, py, Math.max(0.6, c.sx(0.025, Z))); }
    s += P(d, darken(col, 0.25), O(0.6)) + P(dots, darken(col, 0.3), O(0.55));
  } else if (kind === 'wainscot') {
    s += rq(c, x0, 0, x1, 1.0, Z, darken(col, 0.08));
    for (let x = x0 + 0.1; x < x1 - 0.5; x += 1.0) d += ln(x, x + 0.85, 0.2, 0.85);
    s += P(d, lighten(col, 0.03)) + Ln(d, darken(col, 0.2), 0.6, O(0.6)) + rq(c, x0, 0.98, x1, 1.05, Z, darken(col, 0.18));
  }
  return s;
}

/** Decke nach Raumstil; lamps sammelt Lichtpunkte [X, Z] für Lichtinseln am Boden */
function ceiling(c, kind, col, half, Yc, Zw, lamps, r, T) {
  let s = '', d = '';
  const at = (x, z) => c.p(x, Yc - 0.005, z);
  const quad = (x0, x1, z0, z1, y = Yc - 0.01) => dq([c.p(x0, y, z0), c.p(x1, y, z0), c.p(x1, y, z1), c.p(x0, y, z1)]);
  if (kind === 'strips') {
    // Lichtbänder in der Tiefe, Lüftungsrohr, Kabeltrassen quer
    let li = '';
    for (const x of [-half * 0.62, -half * 0.2, half * 0.2, half * 0.62]) { li += quad(x - 0.07, x + 0.07, 1.2, Zw - 0.2); for (let z = 3; z < Zw; z += 4) lamps.push([x, z]); }
    s += P(li, '#f4f8ff') + G(P(li, '#cfe0ff', O(0.35)), c.lite ? '' : `filter="${c.blur(4)}"`);
    let tr = '';
    for (let z = 3; z < Zw - 0.5; z += 2.6) tr += dq([c.p(-half, Yc - 0.45, z), c.p(half, Yc - 0.45, z), c.p(half, Yc - 0.45, z + 0.3), c.p(-half, Yc - 0.45, z + 0.3)]);
    s += P(tr, '#6a707a', O(0.85)) + Ln(tr, '#2a2d34', 0.5, O(0.6));
    // Rohr: Viereck mit Rundungsverlauf
    const X = half * (r.chance(0.5) ? -0.82 : 0.82), rr = 0.32;
    const a0 = c.p(X - rr, Yc - 0.55, 1), a1 = c.p(X + rr, Yc - 0.55, 1), b0 = c.p(X - rr, Yc - 0.55, Zw), b1 = c.p(X + rr, Yc - 0.55, Zw);
    s += P(dq([a0, a1, b1, b0]), c.lgu([[0, '#9aa2ac'], [0.5, '#d8dde2'], [1, '#7a828c']], 0, a0[1], 0, b0[1]));
    for (let z = 2; z < Zw; z += 1.5) { const u = c.p(X - rr, Yc - 0.55, z), v = c.p(X + rr, Yc - 0.55, z); d += `M${n(u[0])} ${n(u[1])}L${n(v[0])} ${n(v[1])}`; }
    s += Ln(d, '#6a727c', 0.8, O(0.7));
  } else if (kind === 'raster') {
    // abgehängte Rasterdecke (Handelssaal): Plattenfugen, Einbauleuchten in Reihen, die in die Tiefe zusammenlaufen
    for (let z = 1.2; z < Zw; z += 1.2) { const a = at(-half, z), b = at(half, z); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    for (let x = -half + 0.6; x < half; x += 1.2) { const a = at(x, 0.6), b = at(x, Zw); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    s += Ln(d, darken(col, 0.2), 0.6, O(0.5));
    let li = '';
    for (let x = -half + 1.8; x < half - 0.6; x += 2.4) for (let z = 1.2; z < Zw - 0.6; z += 2.4) li += quad(x - 0.3, x + 0.3, z, z + 1.2);
    s += P(li, '#f6faff') + (c.lite ? '' : G(P(li, '#d8e8ff', O(0.4)), `filter="${c.blur(3)}"`));
  } else if (kind === 'truss') {
    // dunkle Decke, Raster schwach
    for (let z = 2; z < Zw; z += 2.5) { const a = at(-half, z), b = at(half, z); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    s += Ln(d, lighten(col, 0.1), 0.8, O(0.5));
    lamps.push([-half * 0.4, Zw - 2.5], [half * 0.4, Zw - 2.5]);
  } else if (kind === 'coffer') {
    for (let x = -half; x < half - 0.1; x += 1.6) for (let z = 1.6; z < Zw - 0.2; z += 1.6) {
      s += P(quad(x + 0.12, x + 1.48, z + 0.12, z + 1.48), lighten(col, 0.06));
      d += quad(x + 0.12, x + 1.48, z + 0.12, z + 1.48);
    }
    s += Ln(d, darken(col, 0.25), 0.7, O(0.6));
    for (let z = 3; z < Zw; z += 3.2) for (const x of [-half * 0.45, half * 0.45]) {
      lamps.push([x, z]);
      const [px, py] = at(x, z), rw = c.sx(0.3, z);
      s += E(px, py, rw, rw * 0.3, '#fff6d8') + glow(c, px, py, rw * 3, '#ffe0a0', '#fff8e0', 0.6);
    }
  } else {
    // Lichtplatten im Raster (60 × 60 cm Kassetten)
    for (let z = 2; z < Zw; z += 2.5) { const a = at(-half, z), b = at(half, z); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    for (let x = -half; x <= half; x += 2.5) { const a = at(x, 0.6), b = at(x, Zw); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    s += Ln(d, darken(col, 0.15), 0.8, O(0.6));
    let li = '';
    for (let z = 2.6; z < Zw - 0.6; z += 2.5) for (const x of [-half * 0.5, half * 0.5]) { li += quad(x - 0.6, x + 0.6, z, z + 1.2); lamps.push([x, z + 0.6]); }
    s += P(li, '#fbfcff') + Ln(li, '#c8ccd2', 0.6);
  }
  return s;
}

/** Bodenbelag nach Raumstil */
function floorFinish(c, kind, col, half, Zw, r, tile = 0.6) {
  const fq = (x0, x1, z0, z1) => dq([c.p(x0, 0, z0), c.p(x1, 0, z0), c.p(x1, 0, z1), c.p(x0, 0, z1)]);
  let s = '', d = '';
  if (kind === 'carpet') {
    // Teppichfliesen; was ganz außerhalb des Bildes liegt, entfällt
    const vis = (x0, x1, z) => { const a = c.p(x0, 0, z), b = c.p(x1, 0, z); return a[1] < c.H + 2 && b[0] > -2 && a[0] < c.W + 2; };
    const g = tile;
    for (let x = -half, i = 0; x < half; x += g, i++) for (let z = 0.6, j = 0; z < Zw; z += g, j++) if ((i + j) % 2 && vis(x, x + g, z + g)) d += fq(x, x + g, z, z + g);
    s += P(d, lighten(col, 0.04), O(0.45));
  } else if (kind === 'runner') {
    for (let x = -half; x <= half; x += 0.9) { const a = c.p(x, 0, 0.6), b = c.p(x, 0, Zw); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    s += Ln(d, darken(col, 0.3), 0.6, O(0.45));
    const rc = r.pick(['#8c2f2f', '#2f4a7a', '#5a2f4a']);
    s += P(fq(-1.3, 1.3, 0.6, Zw - 0.2), rc, O(0.92)) + Ln(fq(-1.15, 1.15, 0.6, Zw - 0.35), '#c9a227', 1, O(0.7));
  } else if (kind === 'vinyl' || kind === 'stone') {
    const g = kind === 'stone' ? 1.2 : 0.6;
    for (let x = -half; x <= half; x += g) { const a = c.p(x, 0, 0.6), b = c.p(x, 0, Zw); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    for (let z = 0.6; z < Zw; z += g) { const a = c.p(-half, 0, z), b = c.p(half, 0, z); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    s += Ln(d, darken(col, 0.22), 0.6, O(0.5));
  } else {
    // Parkett: Längsdielen mit versetzten Stößen
    for (let x = -half; x <= half; x += 0.3) { const a = c.p(x, 0, 0.6), b = c.p(x, 0, Zw); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    let j = '';
    for (let x = -half, i = 0; x < half; x += 0.3, i++) for (let z = 0.6 + (i % 3) * 0.6; z < Zw; z += 1.8) { const a = c.p(x, 0, z), b = c.p(x + 0.3, 0, z); j += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    s += Ln(d, darken(col, 0.3), 0.5, O(0.4)) + Ln(j, darken(col, 0.3), 0.5, O(0.3));
  }
  return s;
}

/** Wetter hinter dem Fenster: Niederschlag (prec: Regenstriche, Schneeflocken) und Nebelschleier (fog) */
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
  return { prec: s, fog: T.wx === 'fog' ? R(0, 0, c.W, c.H, T.haze, O(0.6)) : '' };
}

/** Rechteck bzw. Pfadstück auf der Rückwand (Vorderseite bei Tiefe Z) */
function rq(c, x0, y0, x1, y1, Z, fill, ex = '') { const a = c.p(x0, y1, Z), b = c.p(x1, y0, Z); return R(a[0], a[1], b[0] - a[0], b[1] - a[1], fill, ex); }
function rqd(c, x0, y0, x1, y1, Z) { const a = c.p(x0, y1, Z), b = c.p(x1, y0, Z); return `M${n(a[0])} ${n(a[1])}H${n(b[0])}V${n(b[1])}H${n(a[0])}z`; }
