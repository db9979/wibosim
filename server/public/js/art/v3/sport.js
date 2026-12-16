// Stufe 3, Sport: Stadion von innen (Rasen mit Linien, Tribüne mit Publikum in Reihen, Dach mit Flutlicht, Bandenwerbung
// erfundener Firmen), Anzeigetafel mit Spielstand, Siegerpodest auf der Laufbahn, Pokalübergabe auf der Bühne mit
// Konfetti, Zieleinlauf beim Stadtlauf und Sportfest mit Wimpelketten. Vereine, Städte und Werbung sind erfunden.
import { lighten, darken, mix, n, dq, P, R, C, E, Ln, O, glow, castPole, contact } from './core.js';
import { solid, shadowBox, rq, textAt } from './bau3.js';
import { groundTex, stains } from './material.js';
import { standing } from './figur.js';
import { zNear, halfW, flat, seg, realTree, withFore } from './szenen.js';
import { cylV, handAt, quad, PLATZ } from './orte.js';
import { spot, clearOf, strollers } from './film.js';

const lit = (c) => !!(c.T.night || c.T.lamps);
const hook = (c, o) => { if (c.mirror == null && c.hooks && c.hooks.length < 150) c.hooks.push(o); };

// erfundene Vereine (Kürzel, Name, Trikot, Hose) und Werbepartner
const CLUBS = [
  ['NHF', 'NORDHAFEN', '#1f5f9a', '#f2f2ee'], ['SEE', 'SEEFELD', '#2e7d4f', '#f2f2ee'], ['KAN', 'KANTENBURG', '#b8202a', '#1e2024'],
  ['WIB', 'WIBORG', '#e8c23a', '#1e2a4a'], ['HOL', 'HOLMSTEDT', '#5a2f7a', '#f2f2ee'], ['ALT', 'ALTMARKT', '#f07a28', '#2a2c30'],
];
const ADS = ['WIBORG BAHN', 'KANTEN ENERGIE', 'SEEFELD VERSICHERUNG', 'HOLMSTEDT BAU', 'WIBO MOBIL', 'HOLM GETRÄNKE', 'OSTHAFEN BANK', 'FUNKNETZ WIBORIEN'];
const NSN = { snow: false };

/** Spielerin oder Spieler im Trikot (Oberteil Trikotfarbe, Hose Vereinsfarbe) */
function player(c, X, Z, r, club, o = {}) {
  return standing(c, X, Z, r, { hm: r.range(1.72, 1.9), coat: club[2], pants: club[3], kind: 'pulli', ...o });
}

// ------------------------------------------------------------------------------------------------ Rasen und Linien
/** Spielfeld: Mähstreifen quer, Seitenlinie hinten bei zt, Mittellinie bei x = Xm, Mittelkreis (wenn im Bild) */
function pitch(c, hw, za, zt, Xm, r) {
  const T = c.T, on = lit(c), g0 = T.snow ? '#e8eef2' : '#4f8a3a', g1 = T.snow ? '#dfe6ec' : '#447d32';
  let s = '', d0 = '', d1 = '';
  for (let z = za, i = 0; z < zt + 3; z += 5.5, i++) { const q = dq([c.p(-hw, 0, z), c.p(hw, 0, z), c.p(hw, 0, Math.min(zt + 3, z + 5.5)), c.p(-hw, 0, Math.min(zt + 3, z + 5.5))]); if (i % 2) d1 += q; else d0 += q; }
  s += P(d0, c.air(c.shade(g0, [0, 1, 0]), zt * 0.6, 0.8)) + P(d1, c.air(c.shade(g1, [0, 1, 0]), zt * 0.6, 0.8));
  // Rasen (material.js): Halme vorn, weiter hinten glatt; dazu abgetretene Stellen vor dem Tor und an der Seitenlinie
  if (!T.snow) s += groundTex(c, 'gras', za, zt + 3, 0, { up: true, half: hw }) + stains(c, r.fork('tritt'), za, zt, 0, { k: 5, xr: hw * 0.8, light: 0.6, dark: 0.7, r0: 1.5, r1: 4 });
  // Linien (Breite 12 cm): Seitenlinie, Mittellinie, Mittelkreis und Anstoßpunkt
  const lc = c.air('#f4f6f2', zt * 0.6, 0.6);
  let ln = dq([c.p(-hw, 0.01, zt), c.p(hw, 0.01, zt), c.p(hw, 0.01, zt + 0.12), c.p(-hw, 0.01, zt + 0.12)]);
  ln += dq([c.p(Xm - 0.06, 0.01, za), c.p(Xm + 0.06, 0.01, za), c.p(Xm + 0.06, 0.01, zt), c.p(Xm - 0.06, 0.01, zt)]);
  s += P(ln, lc);
  const zc = zt - 34;
  if (zc + 9.15 > za + 1) {
    let o = '';
    for (let k = 0; k <= 64; k++) { const a = (k / 64) * Math.PI * 2, z1 = zc + Math.sin(a) * 9.15; if (z1 < za + 0.5) { o += ' '; continue; } const p1 = c.p(Xm + Math.cos(a) * 9.15, 0.01, z1); o += `${/\d$/.test(o) ? 'L' : 'M'}${n(p1[0])} ${n(p1[1])}`; }
    if (o.trim()) s += Ln(o.replace(/ +/g, ''), lc, Math.max(0.8, c.sx(0.12, zc)), ' stroke-linejoin="round"');
    if (zc > za) { const q = c.p(Xm, 0.01, zc); s += E(q[0], q[1], c.sx(0.2, zc), c.sx(0.06, zc), lc); }
  }
  // Flutlicht: hellere Mitte, nachts Lichtkegel auf dem Rasen
  if (on) s += R(0, c.p(0, 0, zt)[1], c.W, c.H, c.rgu([[0, '#f4fbff', 0.18], [1, '#f4fbff', 0]], c.W / 2, c.p(0, 0, zt * 0.6)[1], c.W * 0.6, 0.5));
  return s;
}
/** Laufbahn (rot, Bahnlinien längs x) von z0 bis z1, mit Bahnnummern vorn */
function track(c, hw, z0, z1, k = 8) {
  const T = c.T, col = T.snow ? '#e4d8d4' : '#b8473a', w = (z1 - z0) / k;
  let s = flat(c, [[-hw, z0], [hw, z0], [hw, z1], [-hw, z1]], 0.004, c.air(c.shade(col, [0, 1, 0]), z1, 0.85));
  let ln = '';
  for (let i = 0; i <= k; i++) { const z = z0 + i * w; ln += dq([c.p(-hw, 0.008, z), c.p(hw, 0.008, z), c.p(hw, 0.008, z + 0.05), c.p(-hw, 0.008, z + 0.05)]); }
  s += P(ln, c.air('#f4f2ec', z1, 0.7), O(0.9));
  return s;
}

// ------------------------------------------------------------------------------------------------ Tribüne
/** Muster „Publikum“: zwölf Plätze je Kachel, Köpfe, Oberkörper in Vereinsfarbe und bunt, einige jubeln, einige Plätze frei */
function crowdPat(c, u, home, away, seat, night, r) {
  const key = `pub${Math.round(u * 2)}${home.slice(1)}${night ? 'n' : ''}`;
  return c.def(key, (id) => {
    const H = u * 1.75, k = 12, rr = r.fork(key);
    const SK = ['#f1c9a5', '#e0ac7e', '#c68a5c', '#8d5a3b', '#5c3a26'], HR = ['#2a1e16', '#4a3422', '#8a6a3a', '#c8a060', '#1a1a1a', '#8a8a8a'];
    let s = `<rect width="${n(u * k)}" height="${n(H)}" fill="${seat}"/>`;
    for (let j = 0; j < k; j++) {
      if (rr.chance(0.08)) continue;
      const x = j * u, top = rr.pick([home, home, home, home, away, '#f2f2ee', '#2a2c30', '#3a4a6a', '#8a8a90', '#c8b090']), cx = x + u / 2 + rr.range(-0.06, 0.06) * u, hy = H * rr.range(0.36, 0.44);
      const t = night ? mix(top, '#1a2030', 0.25) : top, sk = night ? mix(rr.pick(SK), '#1a2030', 0.25) : rr.pick(SK);
      if (rr.chance(0.22)) s += `<path d="M${n(cx - u * 0.32)} ${n(hy + u * 0.3)}L${n(cx - u * 0.42)} ${n(hy - u * 0.45)}M${n(cx + u * 0.32)} ${n(hy + u * 0.3)}L${n(cx + u * 0.42)} ${n(hy - u * 0.45)}" stroke="${t}" stroke-width="${n(u * 0.16)}" stroke-linecap="round"/>`;
      s += `<rect x="${n(cx - u * 0.38)}" y="${n(hy + u * 0.22)}" width="${n(u * 0.76)}" height="${n(H - hy)}" rx="${n(u * 0.2)}" fill="${t}"/>`;
      s += `<circle cx="${n(cx)}" cy="${n(hy)}" r="${n(u * 0.21)}" fill="${sk}"/><path d="M${n(cx - u * 0.21)} ${n(hy)}a${n(u * 0.21)} ${n(u * 0.21)} 0 0 1 ${n(u * 0.42)} 0z" fill="${rr.pick(HR)}"/>`;
    }
    return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${n(u * k)}" height="${n(H)}">${s}</pattern>`;
  });
}
/**
 * Tribüne quer zur Blickrichtung: k Reihen ab zs (Reihentiefe 0,8 m, Steigung 0,42 m), Aufgänge alle 16 m, Publikum
 * als Muster je Reihe (versetzt), Stirnwand vorn mit Vereinsfarbe, Dach mit Blende und Flutlichtleiste.
 * Liefert { f, top, roofY, zr } (Zeichnung, Höhe der letzten Reihe, Dachunterkante, Dachvorderkante).
 */
function stand(c, x0, x1, zs, k, club, away, r, o = {}) {
  const T = c.T, on = lit(c), y0 = o.y0 ?? 1.2, dz = 0.8, dy = 0.42, zt = zs + k * dz, top = y0 + k * dy;
  const roofY = top + 4.2, zr = zs + (o.roofIn ?? 4);
  const seat = darken(club[2], 0.25), conc = c.T.snow ? '#e8ecef' : '#a8a8a4';
  const f = () => {
    c.foot('Tribüne', (x0 + x1) / 2, 0, zs);
    let s = '';
    // Rückwand hinter der letzten Reihe bis unters Dach
    s += quad(c, [[x0, top, zt], [x1, top, zt], [x1, roofY, zt], [x0, roofY, zt]], c.air(c.shade(darken(conc, 0.35), [0, 0, -1]), zt, 0.85));
    const night = !!T.night, rr = r.fork('publikum');
    for (let i = k - 1; i >= 0; i--) {
      const z = zs + i * dz, yb = y0 + i * dy;
      // Stufe (Setzstufe) und Sitzreihe
      s += quad(c, [[x0, yb - dy, z], [x1, yb - dy, z], [x1, yb, z], [x0, yb, z]], c.air(c.shade(conc, [0, 0, -1]), z, 0.85));
      if (c.camY > yb) s += quad(c, [[x0, yb, z], [x1, yb, z], [x1, yb, z + dz], [x0, yb, z + dz]], c.air(c.shade(conc, [0, 1, 0]), z, 0.85));
      const zp = z + 0.4, a = c.p(x0, yb + 0.85, zp), b = c.p(x1, yb - 0.02, zp), u = c.sx(0.5, zp);
      if (u < 1.2) { s += R(a[0], a[1], b[0] - a[0], b[1] - a[1], c.air(mix(club[2], '#8a8a90', 0.5), zp, 0.8), O(0.9)); continue; }
      const pid = crowdPat(c, u, club[2], away[2], c.air(seat, zp, 0.8), night, rr);
      const dx = rr.range(0, u * 12);
      s += `<g transform="translate(${n(a[0] - dx)} ${n(a[1])})"><rect x="${n(dx)}" y="0" width="${n(b[0] - a[0])}" height="${n(b[1] - a[1])}" fill="url(#${pid})"/></g>`;
    }
    // Aufgänge: Treppenstreifen über alle Reihen
    let au = '';
    for (let x = Math.ceil(x0 / 16) * 16; x < x1; x += 16) au += dq([c.p(x - 0.6, y0 - 0.1, zs), c.p(x + 0.6, y0 - 0.1, zs), c.p(x + 0.6, top + 0.9, zt), c.p(x - 0.6, top + 0.9, zt)]);
    s += P(au, c.air(c.shade(lighten(conc, 0.05), [0, 0.5, -0.8]), zt, 0.85));
    // Stirnwand vorn: Vereinsfarbe mit Schriftband
    s += quad(c, [[x0, 0, zs - 0.02], [x1, 0, zs - 0.02], [x1, y0 - dy + 0.02, zs - 0.02], [x0, y0 - dy + 0.02, zs - 0.02]], c.air(c.shade(club[2], [0, 0, -1]), zs, 0.85));
    // Dach: Untersicht (dunkel), Blende vorn mit Flutlichtleiste
    s += quad(c, [[x0, roofY, zr], [x1, roofY, zr], [x1, roofY + 0.6, zt + 2], [x0, roofY + 0.6, zt + 2]], c.air(darken(conc, 0.55), zr, 0.85));
    s += quad(c, [[x0, roofY, zr], [x1, roofY, zr], [x1, roofY + 1.6, zr], [x0, roofY + 1.6, zr]], c.air(c.shade('#e8eaec', [0, 0, -1]), zr, 0.85));
    s += quad(c, [[x0, roofY + 1.15, zr - 0.01], [x1, roofY + 1.15, zr - 0.01], [x1, roofY + 1.35, zr - 0.01], [x0, roofY + 1.35, zr - 0.01]], c.air(club[2], zr, 0.85));
    let fl = '';
    const lights = [];
    for (let x = Math.ceil(x0 / 6) * 6 + 3; x < x1; x += 6) { fl += dq([c.p(x - 1.4, roofY - 0.05, zr), c.p(x + 1.4, roofY - 0.05, zr), c.p(x + 1.4, roofY - 0.7, zr), c.p(x - 1.4, roofY - 0.7, zr)]); lights.push(c.p(x, roofY - 0.4, zr)); }
    s += P(fl, on ? '#f4f8ff' : c.air('#5a5e66', zr, 0.85));
    if (on) {
      const rad = c.sx(5, zr);
      for (const [x, y] of lights) if (x > -rad && x < c.W + rad) s += glow({ ...c, L: 3 }, x, y, rad, '#eef6ff', '#ffffff', 0.55);
      c.lights.push([c.W / 2, lights[0]?.[1] ?? c.hz, c.p(0, 0, zs)[1], '#eef6ff']);
    }
    return s;
  };
  return { f, top, roofY, zr, zt };
}
/** Bandenwerbung (LED-Banden) längs x bei Z: Felder mit erfundenen Namen, nachts leuchtend */
function boards(c, x0, x1, Z, r) {
  const on = lit(c), h = 0.9, wd = 9;
  c.foot('Bande', (x0 + x1) / 2, 0, Z);
  let s = solid(c, x0, x1, 0, h, Z, Z + 0.3, '#2a2c30', NSN);
  const rr = r.fork('banden'), start = Math.floor(x0 / wd) * wd;
  for (let x = start, i = 0; x < x1; x += wd, i++) {
    const a = Math.max(x0, x), b = Math.min(x1, x + wd), bg = rr.pick(['#1f5f9a', '#f2f2ee', '#b8202a', '#2e7d4f', '#1e2024', '#e8c23a']), fg = bg === '#f2f2ee' || bg === '#e8c23a' ? '#1e2024' : '#f4f2ec';
    s += rq(c, a + 0.05, 0.08, b - 0.05, h - 0.08, Z - 0.01, on ? lighten(bg, 0.1) : c.air(bg, Z, 0.8));
    if (b - a > 4) s += textAt(c, (a + b) / 2, 0.3, Z - 0.02, 0.42, rr.pick(ADS), on ? fg : c.air(fg, Z, 0.8), { weight: 800 });
  }
  return s;
}
/** Anzeigetafel (Videowand) unter der Dachblende: Vereinskürzel, Stand, Spielzeit, Laufband */
function scoreboard(c, X, Yt, Z, w, h, home, away, r) {
  const on = true, a = r.int(0, 4), b = r.int(0, 3), min = r.int(52, 90), sec = r.int(0, 59);
  let s = solid(c, X - w / 2 - 0.3, X + w / 2 + 0.3, Yt - h - 0.3, Yt, Z, Z + 0.8, '#1e2024', NSN);
  s += rq(c, X - w / 2, Yt - h, X + w / 2, Yt - 0.25, Z - 0.01, '#0a0c12');
  // Vereinsfelder, Spielstand
  s += rq(c, X - w / 2 + 0.4, Yt - h * 0.62, X - w * 0.17, Yt - h * 0.2, Z - 0.02, home[2]) + rq(c, X + w * 0.17, Yt - h * 0.62, X + w / 2 - 0.4, Yt - h * 0.2, Z - 0.02, away[2]);
  const fh = h * 0.27;
  s += textAt(c, X - w * 0.31, Yt - h * 0.52, Z - 0.03, fh, home[0], home[2] === '#e8c23a' || home[2] === '#f2f2ee' ? '#1e2024' : '#ffffff', { weight: 800 });
  s += textAt(c, X + w * 0.31, Yt - h * 0.52, Z - 0.03, fh, away[0], away[2] === '#e8c23a' || away[2] === '#f2f2ee' ? '#1e2024' : '#ffffff', { weight: 800 });
  s += textAt(c, X, Yt - h * 0.55, Z - 0.03, h * 0.3, `${a}:${b}`, '#ffe680', { weight: 800 });
  s += textAt(c, X, Yt - h * 0.86, Z - 0.03, h * 0.12, `${min}:${String(sec).padStart(2, '0')}`, '#e8f0ff', { weight: 700 });
  s += rq(c, X - w / 2, Yt - h, X + w / 2, Yt - h + h * 0.08, Z - 0.02, '#1f4f7a') + textAt(c, X, Yt - h + h * 0.012, Z - 0.03, h * 0.06, `${home[1]} GEGEN ${away[1]} · LANDESLIGA`, '#e8f0ff', { weight: 700 });
  const q = c.p(X, Yt - h / 2, Z);
  if (on && lit(c)) { const a0 = c.p(X - w / 2 - 1.5, Yt + 1.5, Z), b0 = c.p(X + w / 2 + 1.5, Yt - h - 1.5, Z); s = R(a0[0], a0[1], b0[0] - a0[0], b0[1] - a0[1], c.rgu([[0, '#a8c8ff', 0.25], [1, '#a8c8ff', 0]], q[0], q[1], (b0[0] - a0[0]) * 0.6, 0.8)) + s; }
  hook(c, { t: 'led', x: q[0], y: c.p(X, Yt - h * 0.86, Z)[1], r: c.sx(1.2, Z), col: '#ffe680' });
  return s;
}

// ------------------------------------------------------------------------------------------------ Fans vorn
/**
 * Fans von hinten am unteren Bildrand (ganz im Bild): jubeln, einer hält einen Schal über den Kopf. side: Bildseite der
 * Gruppe (0: zwei Gruppen links und rechts)
 */
function fans(c, items, r, club, o = {}) {
  const k = o.k ?? r.int(3, 4), Z0 = Math.max(3.2, zNear(c, 0, 18) * r.range(1.05, 1.14));
  const xs = o.fx ?? (r.chance(0.5) ? [0.1, 0.2, 0.82, 0.92] : [0.08, 0.18, 0.28, 0.9]);
  for (let i = 0; i < k; i++) {
    const rr = r.fork(`f${i}`), Z = Z0 + rr.range(0, 0.5), X = ((xs[i] * c.W - c.cx) * Z) / c.f, hm = rr.range(1.66, 1.86);
    const mode = i === 1 ? 'schal' : rr.pick(['jubel', 'arme', 'ruhig', 'jubel']);
    const hands = mode === 'schal' ? [[-14, 112], [14, 112]] : mode === 'arme' ? [[-12, 116], [12, 116]] : mode === 'jubel' ? [[-11, 50], [11, 118]] : [[-11, 46], [11, 46]];
    const coat = rr.chance(0.6) ? club[2] : rr.pick(['#2a2c30', '#3a4a6a', '#6a6e76', '#8a3b3b']);
    items.push({ z: Z, f: () => {
      let s = standing(c, X, Z, rr, { hm, back: true, coat, hands, kind: 'jacke' });
      if (mode === 'schal' && s) {
        const a = handAt(c, X, Z, hm, hands[0], 0), b = handAt(c, X, Z, hm, hands[1], 1), u = c.sx(hm, Z) / 100;
        const y = (a[1] + b[1]) / 2;
        s += R(a[0], y - u * 3, b[0] - a[0], u * 5, club[2]);
        let st = '';
        for (let x = a[0] + u * 3; x < b[0] - u * 2; x += u * 6) st += `M${n(x)} ${n(y - u * 3)}h${n(u * 2.5)}v${n(u * 5)}h${n(-u * 2.5)}z`;
        s += P(st, club[3] === '#1e2024' || club[3] === '#2a2c30' ? '#f2f2ee' : club[3]) + Ln(`M${n(a[0])} ${n(y + u * 2)}v${n(u * 6)}M${n(b[0])} ${n(y + u * 2)}v${n(u * 6)}`, club[2], u * 1.2);
      }
      return s;
    } });
  }
}

/**
 * Seitenlinie vorn (Kamera am Spielfeldrand): Trainerin zeigt aufs Feld, Co-Trainer mit Block, Auswechselspieler im
 * Leibchen; alle ganz im Bild, von hinten oder halb seitlich. Liefert die Tiefe der vorderen Seitenlinie.
 */
function sideline(c, items, r, club) {
  const Z0 = Math.max(3.2, zNear(c, 0, 18) * r.range(1.05, 1.12)), side = r.sign(), fx = side < 0 ? r.range(0.12, 0.2) : r.range(0.8, 0.88);
  const X0 = ((fx * c.W - c.cx) * Z0) / c.f, in1 = -side;
  const ppl = [
    { dx: 0, dz: 0, o: { back: true, coat: '#1e2430', kind: 'sakko', dir: in1, hands: [[-10, 50], [26 * in1, 92]] } },
    { dx: 0.75 * in1 * -1, dz: 0.35, o: { back: false, dir: in1, coat: club[2], kind: 'jacke', pose: 'notiz' } },
    { dx: 1.5 * in1 * -1, dz: 0.6, o: { back: true, dir: in1, coat: club[2], pants: club[3], kind: 'pulli', vest: '#ff8a2a', hands: [[-9, 56], [9, 56]] } },
  ];
  ppl.forEach(({ dx, dz, o }, i) => { const rr = r.fork(`s${i}`), X = X0 + dx, Z = Z0 + dz; spot(c, X, Z); items.push({ z: Z, f: () => standing(c, X, Z, rr, { hm: rr.range(1.68, 1.86), ...o }) }); });
  return Z0 + 1.6;
}

// ------------------------------------------------------------------------------------------------ Stadion
export function clubs(r) { const a = r.pick(CLUBS); let b = r.pick(CLUBS); while (b === a) b = r.pick(CLUBS); return [a, b]; }
/** Stadion: Rasen, Banden, Tribüne gegenüber; Spieler auf dem Feld; Fans vorn; optional Anzeigetafel unter dem Dach */
function arenaItems(c, p, pl, r, o = {}) {
  const items = [], Z0 = pl.Z, X = pl.X, [home, away] = clubs(r.fork('vereine'));
  const za = Math.max(zNear(c, 0, 0) * 1.0, 1.5), zs = Z0 + 6, zt = Z0, hw = halfW(c, zs + 30, 1.3) + 10;
  let ground = pitch(c, hw, za, zt, X + r.range(-6, 6), r.fork('rasen'));
  ground += flat(c, [[-hw, zt + 3], [hw, zt + 3], [hw, zs], [-hw, zs]], 0.003, c.air(c.shade(c.T.snow ? '#e8ecef' : '#6a6e72', [0, 1, 0]), zs, 0.85));
  const st = stand(c, -hw, hw, zs, o.rows ?? 26, home, away, r.fork('tribuene'));
  items.push({ z: zs, f: st.f });
  items.push({ z: zt + 2.2, f: () => boards(c, -hw, hw, zt + 2.2, r) });
  if (o.board) { const w = o.boardW ?? 17, h = w * 0.42; items.push({ z: zs - 0.4, f: () => scoreboard(c, X, st.roofY - 0.2, st.zr - 0.9, w, h, home, away, r.fork('tafel')) }); }
  // Trainerbank am Rand (überdacht, Plexiglas), Ersatzspieler
  const sb = r.sign(), xb = X + sb * r.range(12, 18), zb = zt + 0.5;
  spot(c, xb, zb + 0.75, 3.3, 0.8);
  items.push({ z: zb, f: () => {
    c.foot('Trainerbank', xb, 0, zb);
    shadowBox(c, xb - 3, xb + 3, zb, zb + 1.4, 2.1, 0, 0.35);
    let s = solid(c, xb - 3, xb + 3, 0, 0.45, zb + 0.5, zb + 1.3, '#3a3d44', NSN);
    s += quad(c, [[xb - 3, 0.1, zb], [xb + 3, 0.1, zb], [xb + 3, 2.1, zb + 0.2], [xb - 3, 2.1, zb + 0.2]], '#cfe0ef', O(0.25)) + solid(c, xb - 3.1, xb + 3.1, 2.1, 2.2, zb, zb + 1.5, '#d8dce0', NSN);
    return s;
  } });
  // Spielszene: Spieler beider Vereine, Schiedsrichter, Ball
  if (!o.noPlay) {
    const pr = r.fork('spiel'), zMin = Math.max(za + 6, 12);
    const k = c.lite ? 7 : 10, xBall = X + pr.range(-8, 8), zBall = pr.range(zMin + 4, Math.max(zMin + 6, zt - 10));
    for (let i = 0; i < k; i++) {
      const Zi = Math.max(zMin, zBall + pr.range(-8, 14)), Xi = xBall + pr.range(-18, 18), rr = pr.fork(`s${i}`), cl = i % 2 ? home : away;
      const run = rr.chance(0.6);
      // Hindernis im Film; wer läuft, braucht seinen Weg (hin und her, etwa 5 m)
      spot(c, Xi, Zi, run ? 2.8 : 0.5, 0.5);
      items.push({ z: Zi, f: () => player(c, Xi, Zi, rr, cl, { dir: rr.sign(), back: rr.chance(0.45), walk: run, hands: run ? undefined : [[-12, 52], [12, 52]] }) });
    }
    items.push({ z: zBall + 3, f: () => standing(c, xBall + pr.range(-6, 6), zBall + 3, pr.fork('sr'), { coat: '#1e2024', pants: '#1e2024', kind: 'pulli', dir: pr.sign(), walk: true }) });
    // Schiedsrichter (Stelle erst beim Zeichnen bekannt: ganzer Bereich) und Ball als Hindernisse im Film
    spot(c, xBall, zBall + 3, 6 + 2.8, 0.5);
    spot(c, xBall, zBall, 0.3);
    items.push({ z: zBall, f: () => { const q = c.p(xBall, 0.11, zBall), rr = Math.max(1, c.sx(0.11, zBall)); c.foot('Ball', xBall, 0, zBall); return C(q[0], q[1], rr, '#f4f4f0') + C(q[0] + rr * 0.2, q[1] - rr * 0.2, rr * 0.35, '#2a2c30', O(0.7)); } });
  }
  // vorn: Seitenlinie mit Trainerteam (Kamera am Spielfeldrand), weiße Linie vor ihren Füßen
  const zl = sideline(c, items, r.fork('bank'), home);
  ground += flat(c, [[-hw, zl], [hw, zl], [hw, zl + 0.12], [-hw, zl + 0.12]], 0.012, c.air('#f4f6f2', zl, 0.6));
  // Bewegtbild: begehbar sind der Rand vorn, das Spielfeld und der Streifen bis zur Bande (frei von Spielern, Bank,
  // Trainerteam); quer durchs ganze Bild nur vorn an der Seitenlinie (nie über den Platz). Ein Ordner in Warnjacke
  // geht hinten an der Bande entlang.
  const walk = (Xq, Zq) => Zq > za + 0.3 && Zq < zt + 1.9 && clearOf(c, Xq, Zq);
  const lanes = [{ z0: zt + 0.45, z1: zt + 1.6, x0: -hw, x1: hw, k: 1, ok: walk, o: { coat: r.fork('ordner').pick(['#f2c230', '#e8702a']), kind: 'jacke' } }];
  return { items, ground, people: 0, keep: () => false, walk, crossOk: (Xq, Zq) => Zq < zl - 0.3, lanes, st, home, away, zs, zt, za: zl, hw };
}
/** Gehende auf den Bahnen der Szene (nur im Bewegtbild) zu den Zeichenaufträgen */
function withLanes(c, res) {
  for (const it of strollers(c, res.lanes)) res.items.push(it);
  return res;
}

// ------------------------------------------------------------------------------------------------ Siegerpodest
/** Medaille am Band auf der Brust (Bildpunkte der Figur bei (X, Z), Größe hm) */
export function medal(c, X, Z, Y, hm, col) {
  const [x, y] = c.p(X, Y, Z), u = c.sx(hm, Z) / 100;
  if (u < 0.25) return '';
  return Ln(`M${n(x - u * 4)} ${n(y - u * 84)}L${n(x)} ${n(y - u * 70)}L${n(x + u * 4)} ${n(y - u * 84)}`, '#1f5f9a', Math.max(0.6, u * 1.6)) + C(x, y - u * 68, u * 3, col) + C(x - u * 0.8, y - u * 68.8, u * 1.4, lighten(col, 0.3));
}
/** Podest mit drei Stufen (1 in der Mitte), Ziffern vorn */
function podium(c, X, Z) {
  c.foot('Podest', X, 0, Z);
  shadowBox(c, X - 2.4, X + 2.4, Z, Z + 1.0, 0.8, 0, 0.4);
  const st = [[X - 2.4, X - 0.8, 0.5, '2'], [X - 0.8, X + 0.8, 0.8, '1'], [X + 0.8, X + 2.4, 0.35, '3']];
  let s = '';
  for (const [a, b, h, t] of st) s += solid(c, a, b, 0, h, Z, Z + 1.0, '#f2f2ee', { snow: true, face: (nm, F, w, hh, nv, ZZ) => (nm === 'front' ? P(F.q(0, hh - 0.06, w, hh), c.air('#1f5f9a', ZZ, 0.8)) : '') }) + textAt(c, (a + b) / 2, h * 0.25, Z - 0.01, Math.min(0.5, h * 0.6), t, '#1f5f9a', { weight: 800 });
  return s;
}
/** Siegerehrung auf der Laufbahn: Podest mit drei Sportlerinnen (Medaillen), Rückwand mit Titel, Fotografen, Tribüne */
function podiumItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, [home, away] = clubs(r.fork('vereine'));
  const za = Math.max(zNear(c, 0, 0), 1.5), hw = halfW(c, Z0 + 60, 1.3) + 10, zs = Z0 + 34;
  // Laufbahn vorn bis kurz vor das Podest, dahinter Rasen (Innenraum), hinten Bahn und Tribüne
  let ground = flat(c, [[-hw, za], [hw, za], [hw, zs], [-hw, zs]], 0.002, c.air(c.shade(c.T.snow ? '#e8eef2' : '#4f8a3a', [0, 1, 0]), Z0 + 10, 0.85));
  if (!c.T.snow) ground += groundTex(c, 'gras', Z0 - 2.5, zs - 7, 0, { up: true, half: hw });
  ground += track(c, hw, za, Z0 - 2.5, Math.max(3, Math.round((Z0 - 2.5 - za) / 1.22)));
  ground += track(c, hw, zs - 7, zs - 0.5, 6);
  const st = stand(c, -hw, hw, zs, 16, home, away, r.fork('tribuene'), { roofIn: 3 });
  items.push({ z: zs, f: st.f });
  // Rückwand mit Titel hinter dem Podest
  const zw = Z0 + 2.4, ww = 13, title = r.pick(['LANDESMEISTERSCHAFTEN', 'WIBORIEN-POKAL', 'HALLENMEISTERSCHAFT', 'STAFFELCUP']);
  items.push({ z: zw, f: () => {
    c.foot('Rückwand', X, 0, zw);
    c.shadowOn(contact(c, X, 0, zw, ww, 0.6, 0.35));
    let s = solid(c, X - ww / 2, X + ww / 2, 0, 3.2, zw, zw + 0.3, '#1f4f7a', { snow: true, face: (nm, F, w, h, nv, ZZ) => {
      if (nm !== 'front') return '';
      let t = P(F.q(0, 0, w, 0.5), c.air('#e8c23a', ZZ, 0.8));
      let lg = '';
      for (let u = 0.6; u < w; u += 2.2) lg += F.q(u, 0.9, u + 1.2, 1.2);
      return t + P(lg, c.air('#f4f2ec', ZZ, 0.8), O(0.25));
    } });
    s += textAt(c, X, 2.15, zw - 0.01, 0.6, title, '#f4f2ec', { weight: 800, ls: 1 });
    return s;
  } });
  // Stufen heben den Boden (Bodenprüfung): Sportlerinnen stehen auf der Stufe, nicht in der Luft
  const g0 = c.ground, steps = [[X - 2.4, X - 0.8, 0.5], [X - 0.8, X + 0.8, 0.8], [X + 0.8, X + 2.4, 0.35]];
  c.ground = (x, z) => { if (z > Z0 && z <= Z0 + 1.0) for (const [a, b, hh] of steps) if (x >= a && x <= b) return hh; return g0(x, z); };
  items.push({ z: Z0, f: () => podium(c, X, Z0) });
  // Sportlerinnen auf dem Podest: Siegerin jubelt mit beiden Armen, die anderen winken; Medaillen
  const ar = r.fork('athleten'), col = [['#e8c23a', 0, 0.8], ['#c8ccd0', -1.6, 0.5], ['#c88a4a', 1.6, 0.35]];
  col.forEach(([mc, dx, h], i) => {
    const rr = ar.fork(`a${i}`), Xi = X + dx, Zi = Z0 + 0.5, hm = rr.range(1.66, 1.84), club = i === 0 ? home : i === 1 ? away : rr.pick(CLUBS);
    const hands = i === 0 ? [[-12, 116], [12, 116]] : i === 1 ? [[-11, 46], [12, 110]] : [[-12, 108], [11, 46]];
    items.push({ z: Zi, f: () => standing(c, Xi, Zi, rr, { Y: h, hm, coat: club[2], pants: '#1e2024', kind: 'jacke', hands, name: 'Sportlerin' }) + medal(c, Xi, Zi, h, hm, mc) });
  });
  // Ehrengäste mit Blumen seitlich, Fotografen auf der Bahn
  const gr = r.fork('gaeste'), sg = gr.sign();
  items.push({ z: Z0 + 0.2, f: () => standing(c, X + sg * 3.6, Z0 + 0.2, gr.fork('g'), { dir: -sg, coat: '#2a2e3a', kind: 'sakko', hands: [[-8, 62], [8, 64]] }) });
  const fr = r.fork('foto');
  for (let i = 0; i < 3; i++) { const Xi = X + (i - 1) * fr.range(2.2, 3) + fr.range(-0.4, 0.4), Zi = Z0 - fr.range(4.5, 6.5), rr = fr.fork(`f${i}`); items.push({ z: Zi, f: () => standing(c, Xi, Zi, rr, { back: true, pose: 'foto', coat: rr.pick(['#2a2c30', '#3a3d44', '#4a4e58']) }) }); }
  fans(c, items, r.fork('fans'), home, { k: 2, fx: r.chance(0.5) ? [0.08, 0.18] : [0.82, 0.92] });
  // Bewegtbild: Helferinnen und Kampfrichter gehen hinten über den Innenraum (Rasen), nur seitlich der Rückwand im
  // Bild (sonst verdeckt), vor der hinteren Laufbahn
  const lanes = [];
  if (c.film) {
    const wl = c.p(X - ww / 2, 0, zw)[0], wr = c.p(X + ww / 2, 0, zw)[0];
    const ok = (Xq, Zq) => { const sx = c.p(Xq, 0, Zq)[0], m = c.sx(0.8, Zq); return (sx < wl - m || sx > wr + m) && clearOf(c, Xq, Zq); };
    lanes.push({ z0: Z0 + 5, z1: zs - 9, x0: -hw, x1: hw, k: 2, ok, o: { coat: r.fork('helfer').pick(['#1f4f7a', '#e8702a', '#2e7d4f']), kind: 'jacke' } });
  }
  return { items, ground, people: 0, keep: () => false, lanes };
}

// ------------------------------------------------------------------------------------------------ Pokal
/** Pokal in Bildpunkten: Fuß bei (x, y), Höhe h px (Schale mit Henkeln, Stiel, zweistufiger Sockel) */
export function cup(c, x, y, h) {
  const g = c.lgu([[0, '#a8781e'], [0.35, '#ffe08a'], [0.6, '#e8b23a'], [1, '#8a5a12']], x - h * 0.3, 0, x + h * 0.3, 0);
  const w = h * 0.36;
  let s = R(x - h * 0.2, y - h * 0.12, h * 0.4, h * 0.12, '#2a2422') + R(x - h * 0.15, y - h * 0.2, h * 0.3, h * 0.08, g);
  s += P(`M${n(x - h * 0.05)} ${n(y - h * 0.2)}L${n(x - h * 0.03)} ${n(y - h * 0.45)}H${n(x + h * 0.03)}L${n(x + h * 0.05)} ${n(y - h * 0.2)}z`, g);
  s += P(`M${n(x - w)} ${n(y - h)}Q${n(x - w)} ${n(y - h * 0.48)} ${n(x)} ${n(y - h * 0.45)}Q${n(x + w)} ${n(y - h * 0.48)} ${n(x + w)} ${n(y - h)}z`, g);
  s += Ln(`M${n(x - w * 0.95)} ${n(y - h * 0.9)}c${n(-h * 0.22)} 0 ${n(-h * 0.22)} ${n(h * 0.3)} ${n(-w * 0.15)} ${n(h * 0.3)}M${n(x + w * 0.95)} ${n(y - h * 0.9)}c${n(h * 0.22)} 0 ${n(h * 0.22)} ${n(h * 0.3)} ${n(w * 0.15)} ${n(h * 0.3)}`, '#c8922a', Math.max(0.8, h * 0.045));
  s += E(x, y - h, w, h * 0.05, '#ffe9a8') + E(x - w * 0.4, y - h * 0.75, w * 0.12, h * 0.16, '#fff4d0', O(0.6));
  return s;
}
/** Konfetti über dem Bild (Gold, Weiß, Vereinsfarbe), kleine gedrehte Rechtecke */
export function confetti(c, r, cols, y0, y1, k) {
  const ds = cols.map(() => '');
  for (let i = 0; i < k; i++) {
    const x = r.range(0, c.W), y = r.range(y0, y1), a = r.range(0, Math.PI), l = r.range(3, 7), w = l * 0.5, j = i % cols.length;
    const cx = Math.cos(a), sx = Math.sin(a);
    ds[j] += `M${n(x - cx * l / 2 - sx * w / 2)} ${n(y - sx * l / 2 + cx * w / 2)}l${n(cx * l)} ${n(sx * l)}l${n(sx * w)} ${n(-cx * w)}l${n(-cx * l)} ${n(-sx * l)}z`;
  }
  return ds.map((d, j) => P(d, cols[j], O(0.92))).join('');
}
/** Pokalübergabe im Stadion: Bühne vor der Kurve, Mannschaft jubelt, Kapitänin stemmt den Pokal, Konfetti, Fotografen */
function trophyItems(c, p, pl, r) {
  const res = arenaItems(c, p, pl, r, { noPlay: true });
  const items = res.items, X = pl.X, Zb = res.za + 4, home = res.home, hs = 0.6, wb = 12;
  // Bühne mit Treppe, Rückwand „MEISTER“ an Traversen
  const g0 = c.ground;
  c.ground = (x, z) => (x >= X - wb / 2 && x <= X + wb / 2 && z > Zb && z <= Zb + 4 ? hs : g0(x, z));
  items.push({ z: Zb, f: () => {
    c.foot('Bühne', X, 0, Zb);
    shadowBox(c, X - wb / 2, X + wb / 2, Zb, Zb + 4, hs, 0, 0.4);
    return solid(c, X - wb / 2, X + wb / 2, 0, hs, Zb, Zb + 4, '#2a2c30', { snow: true, top: '#3a3d44' });
  } });
  items.push({ z: Zb + 3.6, f: () => {
    let s = '';
    for (const sx of [-1, 1]) s += cylV(c, X + sx * (wb / 2 - 0.3), Zb + 3.6, hs, hs + 5.2, 0.12, '#b8bec4');
    s += solid(c, X - wb / 2, X + wb / 2, hs + 4.6, hs + 5.2, Zb + 3.5, Zb + 3.7, '#b8bec4', NSN);
    s += solid(c, X - wb / 2 + 0.4, X + wb / 2 - 0.4, hs + 1.6, hs + 4.5, Zb + 3.6, Zb + 3.65, home[2], { ...NSN, face: (nm, F, w, h, nv, ZZ) => (nm === 'front' ? (lit(c) ? P(F.q(0, 0, w, h), home[2], O(0.7)) : '') + P(F.q(0, 0, w, 0.25), c.air(lit(c) ? '#ffd84a' : '#e8c23a', ZZ, 0.8)) + P(F.q(0, h - 0.25, w, h), c.air('#e8c23a', ZZ, 0.8)) : '') });
    s += textAt(c, X, hs + 2.55, Zb + 3.59, 1.25, 'MEISTER', home[2] === '#e8c23a' || home[2] === '#f2f2ee' ? '#1e2024' : '#ffffff', { weight: 800, ls: 4 });
    return s;
  } });
  // Mannschaft auf der Bühne: zwei Reihen, die Kapitänin in der Mitte stemmt den Pokal
  const mr = r.fork('team'), k = c.lite ? 7 : 9;
  for (let i = 0; i < k; i++) {
    const back = i >= 5, Xi = X + (back ? (i - 7) * 1.5 + 0.75 : (i - 2) * 1.6) + mr.range(-0.2, 0.2), Zi = Zb + (back ? 2.4 : 1.2) + mr.range(-0.15, 0.15), rr = mr.fork(`t${i}`), cap = !back && i === 2;
    const hands = cap ? [[-9, 124], [9, 124]] : rr.pick([[[-12, 116], [12, 116]], [[-11, 50], [11, 118]], [[-11, 118], [11, 50]], [[-12, 110], [12, 60]]]);
    items.push({ z: Zi, f: () => {
      const hm = cap ? 1.76 : rr.range(1.7, 1.9);
      let s = player(c, Xi, Zi, rr, home, { Y: hs, hm, hands, dir: rr.sign(), name: 'Spielerin' });
      if (cap && s) { const a = handAt(c, Xi, Zi, hm, hands[0], 0), b = handAt(c, Xi, Zi, hm, hands[1], 1), u = c.sx(hm, Zi) / 100; s += cup(c, (a[0] + b[0]) / 2, Math.min(a[1], b[1]) + u * 2, u * 40); }
      return s;
    } });
  }
  // Fotografen vor der Bühne
  const fr = r.fork('foto');
  for (let i = 0; i < 3; i++) { const Xi = X + (i - 1) * fr.range(2.5, 3.2), Zi = Zb - fr.range(2.6, 4), rr = fr.fork(`f${i}`); spot(c, Xi, Zi); items.push({ z: Zi, f: () => standing(c, Xi, Zi, rr, { back: true, pose: 'foto', coat: rr.pick(['#2a2c30', '#3a3d44', '#4a4e58']) }) }); }
  // Bewegtbild: Bühne als Hindernis; hinter der Bühne gehen Betreuer übers Feld, nur wo die Rückwand sie nicht
  // verdeckt (seitlich davon im Bild)
  spot(c, X, Zb + 2, wb / 2 + 0.3, 2.3);
  if (c.film) {
    const wl = c.p(X - wb / 2, 0, Zb + 3.6)[0], wr = c.p(X + wb / 2, 0, Zb + 3.6)[0];
    const beside = (Xq, Zq) => { const sx = c.p(Xq, 0, Zq)[0], m = c.sx(0.8, Zq); return sx < wl - m || sx > wr + m; };
    res.lanes.push({ z0: Zb + 6, z1: res.zt - 3, x0: -res.hw, x1: res.hw, k: 1, ok: (Xq, Zq) => res.walk(Xq, Zq) && beside(Xq, Zq), o: { coat: r.fork('betreuer').pick(['#1f4f7a', '#2a2c30', home[2]]), kind: 'jacke' } });
  }
  // Konfetti vor allem (oben dichter)
  const cr = r.fork('konfetti');
  res.front = confetti(c, cr, ['#ffd24a', '#f4f2ec', home[2], '#e8a23a'], 0, c.H * 0.75, c.lite ? 60 : 140);
  return res;
}

// ------------------------------------------------------------------------------------------------ Zieleinlauf
/** Zielbogen aus Gittertraversen mit Banner „ZIEL“ und Laufzeituhr */
function finishArch(c, X, Z, w, r) {
  const h = 5.2, on = lit(c);
  c.foot('Zielbogen', X, 0, Z);
  let s = '';
  for (const sx of [-1, 1]) { const xp = X + sx * w / 2; c.shadowOn(castPole(c, xp, Z, h, 0.5)); s += solid(c, xp - 0.25, xp + 0.25, 0, h, Z, Z + 0.5, '#c8ccd0', NSN); s += solid(c, xp - 0.4, xp + 0.4, 0, 0.12, Z - 0.1, Z + 0.6, '#5a5e66', NSN); }
  s += solid(c, X - w / 2 - 0.25, X + w / 2 + 0.25, h - 1.4, h, Z, Z + 0.5, '#e8c23a', { ...NSN, face: (nm, F, fw, fh, nv, ZZ) => (nm === 'front' ? P(F.q(0.1, 0.1, fw - 0.1, fh - 0.1), c.air('#1f4f7a', ZZ, 0.8)) : '') });
  s += textAt(c, X, h - 1.12, Z - 0.01, 0.95, 'ZIEL', '#ffffff', { weight: 800, ls: 6 });
  // Laufzeituhr auf dem Bogen
  const t = `${r.int(2, 3)}:${String(r.int(4, 59)).padStart(2, '0')}:${String(r.int(0, 59)).padStart(2, '0')}`;
  s += solid(c, X - 1.3, X + 1.3, h, h + 0.8, Z + 0.05, Z + 0.4, '#16171a', NSN) + textAt(c, X, h + 0.17, Z + 0.04, 0.5, t, '#ff5a3a', { weight: 800 });
  const q = c.p(X, h + 0.4, Z);
  if (on) { const a0 = c.p(X - 2, h + 1.3, Z), b0 = c.p(X + 2, h - 0.3, Z); s = R(a0[0], a0[1], b0[0] - a0[0], b0[1] - a0[1], c.rgu([[0, '#ff5a3a', 0.3], [1, '#ff5a3a', 0]], q[0], q[1], (b0[0] - a0[0]) * 0.5, 0.5)) + s; }
  hook(c, { t: 'led', x: q[0], y: q[1], r: c.sx(0.8, Z), col: '#ff5a3a' });
  return s;
}
/** Absperrgitter (Hamburger Gitter) längs z bei x = X */
function rail(c, X, z0, z1) {
  const h = 1.1;
  let s = '', d = '';
  for (let z = z0; z < z1; z += 2.4) {
    const e = Math.min(z1, z + 2.3);
    c.foot('Absperrgitter', X, 0, z);
    d += seg(c, [X, h, z], [X, h, e]) + seg(c, [X, 0.15, z], [X, 0.15, e]);
    for (let u = z; u <= e + 0.01; u += 0.23) d += seg(c, [X, 0.15, u], [X, h, u]);
  }
  s += Ln(d, c.air('#b8bec4', (z0 + z1) / 2, 0.8), Math.max(0.5, c.sx(0.03, z0 + 3)));
  return s;
}
/** Zieleinlauf beim Stadtlauf: Straße in die Tiefe, Zielbogen, Läuferin zerreißt das Band, Läufer dahinter, Publikum an den Gittern */
function finishItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, rw = 9;
  const za = Math.max(zNear(c, 0, 0) * 1.02, 2), hw = halfW(c, Z0 + 40, 1.3) + 6;
  let ground = flat(c, [[X - rw / 2, za], [X + rw / 2, za], [X + rw / 2, Z0 + 160], [X - rw / 2, Z0 + 160]], 0.006, c.air(c.shade(T.snow ? '#dfe4ea' : '#5a5d62', [0, 1, 0]), Z0, 0.85));
  // blaue Ideallinie, Zielmatte quer
  if (!T.snow) ground += groundTex(c, 'asphalt', za, Z0 + 160, 0.006, { x: X, half: rw / 2 }) + stains(c, r.fork('oel'), za, Z0 + 60, 0.006, { k: 4, x: X, xr: rw / 2 - 0.8, r0: 0.4, r1: 1.1, light: 0, dark: 1.2 });
  ground += flat(c, [[X - 0.08, za], [X + 0.08, za], [X + 0.08, Z0 + 150], [X - 0.08, Z0 + 150]], 0.01, c.air('#2a7ac8', Z0, 0.8));
  ground += flat(c, [[X - rw / 2, Z0 - 0.4], [X + rw / 2, Z0 - 0.4], [X + rw / 2, Z0 + 0.6], [X - rw / 2, Z0 + 0.6]], 0.012, c.air('#1e2024', Z0, 0.8));
  for (const sd of [-1, 1]) ground += flat(c, [[X + sd * rw / 2, za], [X + sd * (rw / 2 + 4), za], [X + sd * (rw / 2 + 4), Z0 + 160], [X + sd * rw / 2, Z0 + 160]], 0.012, c.air(c.shade(T.snow ? '#e8ecf0' : '#a8a49c', [0, 1, 0]), Z0, 0.85));
  items.push({ z: Z0, f: () => finishArch(c, X, Z0, rw + 0.6, r.fork('bogen')) });
  // Zielband: zwei Helferinnen halten es, die Läuferin reißt es mit erhobenen Armen
  const hr = r.fork('band'), zb = Z0 - 1.6, wr = r.fork('lauf');
  const xr = X + wr.range(-0.6, 0.6), hmR = 1.7, handsR = [[-12, 116], [12, 116]];
  items.push({ z: zb + 0.01, f: () => {
    const a = handAt(c, X - rw / 2 + 0.6, zb, 1.7, [12, 55], 1), b = handAt(c, X + rw / 2 - 0.6, zb, 1.7, [-12, 55], 0), m = c.p(xr, 1.05, zb - 0.2);
    return Ln(`M${n(a[0])} ${n(a[1])}Q${n((a[0] + m[0]) / 2)} ${n(m[1] + c.sx(0.1, zb))} ${n(m[0] - c.sx(0.1, zb))} ${n(m[1])}M${n(b[0])} ${n(b[1])}Q${n((b[0] + m[0]) / 2)} ${n(m[1] + c.sx(0.1, zb))} ${n(m[0] + c.sx(0.1, zb))} ${n(m[1])}`, '#e8302a', Math.max(1, c.sx(0.05, zb)));
  } });
  for (const sd of [-1, 1]) items.push({ z: zb, f: () => standing(c, X + sd * (rw / 2 - 0.6), zb, hr.fork(`h${sd}`), { dir: -sd, coat: '#e8c23a', hands: [[-12 * sd, 46], [12 * -sd, 55]].map(([u, v]) => [u, v]), kind: 'jacke' }) });
  items.push({ z: zb - 0.25, f: () => standing(c, xr, zb - 0.25, wr.fork('sieg'), { hm: hmR, coat: wr.pick(['#e8302a', '#1f5f9a', '#2e7d4f', '#f07a28']), pants: '#1e2024', kind: 'pulli', hands: handsR, name: 'Läuferin' }) });
  // Startnummer auf der Brust
  items.push({ z: zb - 0.26, f: () => { const [x, y] = c.p(xr, 0, zb - 0.25), u = c.sx(hmR, zb - 0.25) / 100; return u > 0.3 ? R(x - u * 5, y - u * 72, u * 10, u * 7, '#f4f2ec') + `<text x="${n(x)}" y="${n(y - u * 66.8)}" text-anchor="middle" font-size="${n(u * 5)}" font-weight="800" font-family="system-ui,sans-serif" fill="#1e2024">${wr.int(10, 99)}</text>` : ''; } });
  // weitere Läufer dahinter (laufen auf die Kamera zu)
  const lr = r.fork('feld');
  for (let i = 0; i < (c.lite ? 4 : 7); i++) { const Zi = Z0 + 6 + i * lr.range(4, 9), Xi = X + lr.range(-rw / 2 + 0.8, rw / 2 - 0.8), rr = lr.fork(`l${i}`); items.push({ z: Zi, f: () => standing(c, Xi, Zi, rr, { coat: rr.pick(['#e8302a', '#1f5f9a', '#2e7d4f', '#f07a28', '#f2f2ee', '#5a2f7a', '#e8c23a']), pants: '#1e2024', kind: 'pulli', walk: true, dir: rr.sign() }) }); }
  // Absperrgitter und Publikum an beiden Seiten, Fähnchen und Klatschen
  const pr = r.fork('publikum');
  for (const sd of [-1, 1]) {
    const xr2 = X + sd * (rw / 2 + 0.4);
    items.push({ z: Math.max(za + 1, Z0 - 14), f: () => rail(c, xr2, Math.max(za + 1, Z0 - 14), Z0 - 0.4) });
    items.push({ z: Z0 + 1.5, f: () => rail(c, xr2, Z0 + 1.5, Z0 + 60) });
    for (let z = Math.max(za + 2.5, Z0 - 12); z < Z0 + 45; z += pr.range(0.9, 1.6)) {
      if (Math.abs(z - Z0) < 1.2) continue;
      const rr = pr.fork(`p${sd}${Math.round(z * 10)}`), Xi = xr2 + sd * rr.range(0.5, 1.6), act = rr.pick(['klatsch', 'winken', 'ruhig', 'handy', 'winken']);
      const hands = act === 'winken' ? [[-11, 46], [11, 116]] : act === 'klatsch' ? [[-3, 84], [3, 86]] : act === 'handy' ? [[-3, 90], [4, 90]] : undefined;
      items.push({ z, f: () => standing(c, Xi, z, rr, { dir: -sd, hands, pose: hands ? undefined : 'haengen' }) });
    }
  }
  return { items, ground, people: 0, keep: () => false };
}

// ------------------------------------------------------------------------------------------------ Sportfest mit Wimpeln
/** Wimpelkette zwischen zwei Weltpunkten (durchhängend), bunte Dreiecke */
export function bunting(c, a, b, sag, r) {
  const k = Math.max(4, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.6)), cols = ['#e8302a', '#e8c23a', '#1f6f8b', '#2e7d4f', '#f2f2ee', '#f07a28'];
  const pt = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  let line = '';
  const ds = cols.map(() => '');
  for (let i = 0; i <= k; i++) { const q = c.p(...pt(i / k)); line += `${i ? 'L' : 'M'}${n(q[0])} ${n(q[1])}`; }
  for (let i = 0; i < k; i++) {
    const p0 = pt(i / k), p1 = pt((i + 0.85) / k), pm = pt((i + 0.42) / k), q0 = c.p(...p0), q1 = c.p(...p1), tip = c.p(pm[0], pm[1] - 0.32, pm[2]);
    ds[i % cols.length] += `M${n(q0[0])} ${n(q0[1])}L${n(q1[0])} ${n(q1[1])}L${n(tip[0] + c.wind * 2)} ${n(tip[1])}z`;
  }
  const Zm = (a[2] + b[2]) / 2;
  return Ln(line, c.air('#3a3d44', Zm, 0.8), Math.max(0.5, c.sx(0.012, Zm))) + ds.map((d, j) => P(d, c.air(cols[j], Zm, 0.8))).join('');
}
/** Pavillon (Faltzelt 3 × 3 m) mit Spitzdach, Volant mit Aufschrift */
function tent(c, X, Z, w, col, label) {
  const h = 2.2, hr = 0.9;
  c.foot('Zelt', X, 0, Z);
  shadowBox(c, X - w / 2, X + w / 2, Z, Z + w, h + hr, 0, 0.3);
  let s = '';
  for (const sx of [-1, 1]) s += rq(c, X + sx * (w / 2 - 0.04) - 0.03, 0, X + sx * (w / 2 - 0.04) + 0.03, h, Z, c.air('#b8bec4', Z, 0.8));
  // Rückwand innen (Schatten), Tisch
  s += quad(c, [[X - w / 2, 0, Z + w], [X + w / 2, 0, Z + w], [X + w / 2, h, Z + w], [X - w / 2, h, Z + w]], c.air(darken('#f2f2ee', 0.2), Z, 0.8));
  s += solid(c, X - w / 2 + 0.3, X + w / 2 - 0.3, 0.72, 0.78, Z + 0.4, Z + 1.1, '#f2f2ee', { snow: false }) + rq(c, X - w / 2 + 0.3, 0, X + w / 2 - 0.3, 0.72, Z + 0.4, c.air('#e8e4dc', Z, 0.8));
  // Dach: zwei Dachflächen nach vorn (Pyramide), Volant
  const ap = [X, h + hr, Z + w / 2];
  s += quad(c, [[X - w / 2, h, Z], [X + w / 2, h, Z], ap, ap], c.air(c.shade(col, [0, 0.6, -0.8]), Z, 0.8));
  s += quad(c, [[X + w / 2, h, Z], [X + w / 2, h, Z + w], ap, ap], c.air(c.shade(col, [0.8, 0.6, 0]), Z, 0.8));
  s += quad(c, [[X - w / 2, h, Z], [X - w / 2, h, Z + w], ap, ap], c.air(c.shade(col, [-0.8, 0.6, 0]), Z, 0.8));
  s += rq(c, X - w / 2, h - 0.28, X + w / 2, h, Z - 0.01, c.air(col, Z, 0.8));
  if (label) s += textAt(c, X, h - 0.21, Z - 0.02, 0.16, label, '#ffffff', { weight: 800 });
  return s;
}
/** kleines Fußballtor (3 × 2 m) mit Netz */
function goal(c, X, Z) {
  c.foot('Tor', X, 0, Z);
  let s = '', d = '';
  for (let x = X - 1.5; x <= X + 1.5; x += 0.25) d += seg(c, [x, 0, Z + 1], [x, 2, Z + 1]);
  for (let y = 0; y <= 2; y += 0.25) d += seg(c, [X - 1.5, y, Z + 1], [X + 1.5, y, Z + 1]);
  s += Ln(d, c.air('#f2f2ee', Z, 0.7), 0.5, O(0.5));
  s += Ln(seg(c, [X - 1.5, 0, Z], [X - 1.5, 2, Z]) + seg(c, [X - 1.5, 2, Z], [X + 1.5, 2, Z]) + seg(c, [X + 1.5, 2, Z], [X + 1.5, 0, Z]), '#f4f4f0', Math.max(1, c.sx(0.08, Z)));
  return s;
}
/** Sportfest auf dem Vereinsplatz: Wimpelketten über dem Platz, Pavillons, Kinder am Tor, Familien, Vereinsheim */
function festItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, club = r.pick(CLUBS);
  const za = Math.max(zNear(c, 0, 0) * 1.02, 2), hw = halfW(c, Z0 + 30, 1.3) + 6;
  let ground = flat(c, [[-hw, za], [hw, za], [hw, Z0 + 40], [-hw, Z0 + 40]], 0.003, c.air(c.shade(T.snow ? '#e8eef2' : '#5f9a44', [0, 1, 0]), Z0, 0.85));
  if (!T.snow) ground += groundTex(c, 'gras', za, Z0 + 40, 0, { up: true, half: hw }) + stains(c, r.fork('tritt'), za, Z0 + 20, 0, { k: 4, light: 0.6, dark: 0.7, r0: 1.2, r1: 3.5 });
  ground += flat(c, [[-hw, Z0 + 2], [hw, Z0 + 2], [hw, Z0 + 2.15], [-hw, Z0 + 2.15]], 0.006, c.air('#f4f4f0', Z0, 0.8), O(0.8));
  // Vereinsheim hinten
  const xh = X + r.range(-6, 6), zh = Z0 + 14;
  items.push({ z: zh, f: () => {
    c.foot('Vereinsheim', xh, 0, zh);
    shadowBox(c, xh - 7, xh + 7, zh, zh + 8, 4, 0, 0.35);
    let s = solid(c, xh - 7, xh + 7, 0, 3.4, zh, zh + 8, '#e8dcc4', { face: (nm, F, w, h, nv, ZZ) => { if (nm !== 'front') return ''; let t = ''; for (let u = 1; u < w - 1; u += 3) t += F.q(u, 1.0, u + 1.6, 2.3); return P(t, lit(c) ? '#f2d79a' : c.air('#3a4a5a', ZZ, 0.8)); } });
    s += quad(c, [[xh - 7.4, 3.4, zh - 0.4], [xh + 7.4, 3.4, zh - 0.4], [xh + 7.4, 5.2, zh + 4], [xh - 7.4, 5.2, zh + 4]], c.air(c.shade('#8c3b30', [0, 0.7, -0.7]), zh, 0.8));
    s += rq(c, xh - 3, 2.55, xh + 3, 3.25, zh - 0.02, c.air(club[2], zh, 0.8)) + textAt(c, xh, 2.74, zh - 0.03, 0.38, `SV ${club[1]}`, '#ffffff', { weight: 800 });
    return s;
  } });
  // Pavillons in einer Reihe
  const tr = r.fork('zelte'), nt = 3, cols = [club[2], '#f2f2ee', '#e8302a', '#1f6f8b'], labs = ['ANMELDUNG', 'KUCHEN', 'GRILL', 'SIEGEREHRUNG'];
  for (let i = 0; i < nt; i++) { const Xi = X + (i - 1) * 6.5 + tr.range(-0.5, 0.5), Zi = Z0 + 4 + tr.range(0, 1.5), col = tr.pick(cols), lab = labs[i + tr.int(0, 1)]; items.push({ z: Zi, f: () => tent(c, Xi, Zi, 3, col, lab) }); }
  // Wimpelketten: zwischen Masten quer über den Platz, in zwei Tiefen
  const br = r.fork('wimpel');
  const poles = [[X - 14, Z0 - 2], [X - 4, Z0 - 3], [X + 6, Z0 - 2.5], [X + 15, Z0 - 2]];
  for (const [xp, zp] of poles) items.push({ z: zp, f: () => { c.foot('Mast', xp, 0, zp); c.shadowOn(castPole(c, xp, zp, 5, 0.12)); return cylV(c, xp, zp, 0, 5, 0.06, '#c8ccd0'); } });
  for (let i = 0; i < poles.length - 1; i++) { const a = [poles[i][0], 4.9, poles[i][1]], b = [poles[i + 1][0], 4.9, poles[i + 1][1]]; items.push({ z: Math.min(a[2], b[2]) - 0.05, f: () => bunting(c, a, b, 0.9, br) }); }
  for (let i = 0; i < 3; i++) { const a = [poles[i][0], 4.7, poles[i][1]], b = [X + (i - 1) * 6.5, 3.0, Z0 + 4]; items.push({ z: a[2] + 0.5, f: () => bunting(c, a, b, 0.4, br) }); }
  // Kindertor mit Kindern, Familien, Trainerin mit Pfeife
  const kr = r.fork('kinder'), xg = X - r.sign() * 9, zg = Z0 + 0.5;
  items.push({ z: zg, f: () => goal(c, xg, zg) });
  for (let i = 0; i < 4; i++) { const Xi = xg + kr.range(-3, 3), Zi = zg - kr.range(1.5, 5), rr = kr.fork(`k${i}`); items.push({ z: Zi, f: () => standing(c, Xi, Zi, rr, { hm: rr.range(1.15, 1.4), dimName: 'Kind', coat: rr.chance(0.6) ? club[2] : rr.pick(['#e8302a', '#e8c23a', '#f2f2ee']), pants: club[3], kind: 'pulli', walk: true, dir: rr.sign(), name: 'Kind' }) }); }
  items.push({ z: zg - 2.2, f: () => { const q = c.p(xg + 1.2, 0.11, zg - 2.2); return C(q[0], q[1], Math.max(1, c.sx(0.11, zg)), '#f4f4f0'); } });
  const fr = r.fork('familien');
  for (let i = 0; i < 5; i++) { const Xi = X + fr.range(-10, 10), Zi = Z0 + fr.range(0.5, 3), rr = fr.fork(`m${i}`); items.push({ z: Zi, f: () => standing(c, Xi, Zi, rr, { back: rr.chance(0.4), dir: rr.sign(), pose: rr.pick(['haengen', 'gehen', 'handy2', 'verschraenkt']) }) }); }
  // Bäume am Rand
  for (const sd of [-1, 1]) { const Xt = X + sd * r.range(17, 21), Zt = Z0 + r.range(6, 10); items.push({ z: Zt, f: () => realTree(c, Xt, Zt, r.fork(`baum${sd}`), 9) }); }
  return { items, ground, people: 0, keep: () => false };
}

const STADION = (o) => ({ fam: 'stadt', own: true, fit: false, center: true, zMin: o.zMin ?? 36, zMax: o.zMax ?? 56, ...o, pre: (c, p, pl) => { pl.noPlaza = true; pl.noFlags = true; pl.noProps = true; pl.noTrees = true; pl.noPath = true; pl.hw = Math.max(pl.hw, 60); pl.band = [0, pl.Z + 60]; } });
export const SPORT_M = {
  'sport:arena': STADION({ dims: { w: 60, h: 16, d: 70 }, frac: 1.0, tf: { wide: 0.5, close: 0.55, low: 0.4, high: 0.6 }, cam: { wide: 3.4, close: 3.0, low: 1.7, high: 11 }, build: (c, p, pl, r) => withLanes(c, arenaItems(c, p, pl, r)) }),
  'sport:anzeigetafel': STADION({ dims: { w: 50, h: 16, d: 70 }, frac: 1.0, zMin: 30, zMax: 44, tf: { wide: 0.5, close: 0.55, low: 0.4, high: 0.6 }, cam: { wide: 2.6, close: 2.4, low: 1.5, high: 8 }, build: (c, p, pl, r) => withLanes(c, arenaItems(c, p, pl, r, { board: true, rows: 22 })) }),
  'sport:pokal': STADION({ dims: { w: 50, h: 16, d: 70 }, frac: 1.0, zMin: 30, zMax: 40, tf: { wide: 0.5, close: 0.55, low: 0.4, high: 0.6 }, cam: { wide: 2.2, close: 2.0, low: 1.3, high: 7 }, build: (c, p, pl, r) => withLanes(c, trophyItems(c, p, pl, r)) }),
  'sport:podest': STADION({ dims: { w: 24, h: 6, d: 70 }, frac: 1.0, zMin: 13, zMax: 19, tf: { wide: 0.5, close: 0.55, low: 0.4, high: 0.6 }, cam: { wide: 1.9, close: 1.8, low: 1.2, high: 6 }, build: (c, p, pl, r) => withLanes(c, podiumItems(c, p, pl, r)) }),
  'sport:ziel': { ...PLATZ({ fam: 'stadt', dims: { w: 16, h: 6, d: 26 }, frac: 1.45, keepW: 12, band: 60, tf: { wide: 0.5, close: 0.56, low: 0.38, high: 0.62 }, eye: { high: 9 }, build: finishItems }), cam: { wide: 1.9, close: 1.8, low: 1.1 } },
  'sport:wimpel': withFore({ ...PLATZ({ fam: 'land', dims: { w: 30, h: 6, d: 20 }, frac: 1.7, keepW: 20, band: 40, tf: { wide: 0.5, close: 0.56, low: 0.38, high: 0.62 }, eye: { high: 9 }, build: festItems }) }, { cam: { wide: 1.8, close: 1.7, low: 1.1 }, g: { mood: 'reden' } }),
};
