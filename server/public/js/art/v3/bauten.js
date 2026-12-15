// Stufe 3: Bauten und Fahrzeuge im Raum, die mehrere Kulissen nutzen – Häuser mit Fenstern, Giebeln und Läden,
// Glastürme, Hallen, Autos, ferne Stadtsilhouetten. Jedes Ding meldet seinen Fußpunkt (Bodenkontakt-Prüfung) und
// wirft seinen Schatten in die gemeinsame Schattenrichtung.
import { castBox, contact, aoFoot, faceLight, windows, mix, lighten, darken, n, dq, P, R, C, E, Ln, G, O, circ, glow } from './core.js';
import { texOn, texBig, glassFace } from './material.js';

const FAC = ['#e9d8b4', '#dcb08a', '#cf9478', '#e6d09a', '#bcc8c2', '#d9c6b0', '#c9a37c', '#efe3c9', '#d8bfa0', '#b7bfcc'];
const BRICK = ['#9a4a3a', '#8a4434', '#a85a42', '#7a3e30'];
const ROOF = ['#6a4a42', '#5a3c36', '#4a4e58', '#7a4a3a'];
export const facadeCol = (r) => r.pick(FAC);

/**
 * Haus als Quader: b = { x0, x1, z0, z1, h, kind ('alt'|'buero'|'glas'|'bank'|'giebel'|'haus'|'halle'|'speicher'),
 * plainFront (Stirnseite ohne Fenster, wenn ein Haus davor sie verdeckt),
 * col, Y (Bodenhöhe), shop (Laden im Erdgeschoss), roof }
 */
export function building(c, b, r) {
  const Y = b.Y ?? 0, zm = (b.z0 + b.z1) / 2;
  c.foot('Gebäude', (b.x0 + b.x1) / 2, Y, b.z0);
  c.shadowOn(castBox(c, b.x0, b.x1, b.z0, b.z1, b.h + (b.gable ?? 0) * 0.6, Y) + aoFoot(c, b.x0, b.x1, b.z0, Y, 0.4, 1.4));
  const T = c.T, snow = T.snow;
  let s = '';
  const glass = b.kind === 'glas';
  const base = b.col ?? (b.kind === 'speicher' ? r.pick(BRICK) : r.pick(FAC));
  const gh = b.gable ?? 0;
  // Material der Fassade (material.js): Speicher und manche Altbauten aus Ziegel, Bürobauten aus Sichtbeton mit
  // Schalungsfugen, sonst Putz; eigener Zufallszweig, damit das übrige Bild gleich bleibt
  const mr = r.fork('mat');
  const fac = b.mat ?? (b.kind === 'speicher' ? 'ziegel' : b.kind === 'buero' ? (mr.chance(0.6) ? 'sichtbeton' : 'putz') : b.kind === 'halle' ? 'beton' : 'putz');
  s += c.box(b.x0, b.x1, Y, Y + b.h, b.z0, b.z1, (name, F, w, h, nv) => {
    const Z = name === 'front' ? b.z0 : zm;
    if (name === 'top') return P(F.q(0, 0, w, h), c.air(snow ? '#eef2f6' : c.shade(darken(base, 0.35), nv), Z));
    let col = c.air(c.shade(glass ? mix('#6f8aa6', T.sky[1], 0.4) : base, nv), Z);
    let f = P(F.q(0, 0, w, h), col);
    if (glass && name === 'front') {
      // Vorhangfassade wie fotografiert: Himmel und Gegenüber spiegeln sich, Scheiben verschieden hell, Rahmen
      f = glassFace(c, F, w, h, Z, { col: '#6f8aa6', dx: 3, dy: 3.6, r: mr.fork('glas') });
      if (T.night || T.win > 0.2) f += windows(c, F, w, h, Z, r, { dx: 3, dy: 3.6, ww: 2.6, wh: 3, y0: 0.4, glass: 'none' });
    } else if (glass) {
      // Glas spiegelt den Himmel: Verlauf von hell (oben) nach dunkel, Pfosten und Riegel
      const p0 = F.pt(0, h), p1 = F.pt(0, 0);
      f += P(F.q(0, 0, w, h), c.lgu([[0, lighten(T.sky[2], 0.1), T.night ? 0.15 : 0.55], [1, darken(T.sky[0], 0.2), 0.4]], 0, p0[1], 0, p1[1]));
      const k = Math.max(2, Math.round(w / 3)), kk = Math.max(2, Math.round(h / 3.6));
      let mul = '';
      if (c.sx(3, Z) > 2.5) {
        for (let i = 1; i < k; i++) { const a = F.pt((w * i) / k, 0), bb = F.pt((w * i) / k, h); mul += `M${n(a[0])} ${n(a[1])}L${n(bb[0])} ${n(bb[1])}`; }
        for (let j = 1; j < kk; j++) { const a = F.pt(0, (h * j) / kk), bb = F.pt(w, (h * j) / kk); mul += `M${n(a[0])} ${n(a[1])}L${n(bb[0])} ${n(bb[1])}`; }
        f += Ln(mul, c.air(darken(col, 0.35), Z), Math.max(0.5, c.sx(0.12, Z)), O(0.7));
      }
      if (T.night || T.win > 0.2) f += windows(c, F, w, h, Z, r, { dx: 3, dy: 3.6, ww: 2.6, wh: 3, y0: 0.4, glass: 'none' });
      // Lichtkante auf der Sonnenseite
      if (!T.diffuse && name !== 'front') f += P(F.q(0, 0, w * 0.12, h), '#ffffff', O(0.08));
    } else {
      // Struktur über der Grundfarbe, unter Fenstern und Gesims: Seitenflächen (verkürzt) nur mit Putzflecken
      const fm = name === 'front' ? fac : 'putz';
      if (texBig(c, F, w, h)) f += texOn(c, fm, F.q(0, 0, w, h), Z, 1, ...(fm === 'ziegel' || fm === 'sichtbeton' ? F.pt(0, 0) : [0, 0]));
    }
    if (glass) {
      // (oben gezeichnet)
    } else if (b.plainFront && name === 'front') {
      // Stirnseite, die das Haus davor verdeckt (Häuserzeile in Fluchtrichtung): ohne Fenster, spart viel Text
      f += P(F.q(0, h - 0.5, w, h), c.air(darken(col, 0.18), Z));
    } else {
      f += windows(c, F, w, h, Z, r, b.kind === 'halle' ? { dx: 6, ww: 4, wh: 1.2, y0: Math.max(2, h - 2.6), dy: 9 } : b.kind === 'haus' ? { dx: 3.2, dy: 2.8, y0: 1.1, ww: 1.1, wh: 1.3 } : b.kind === 'speicher' ? { dx: 3, dy: 3.2, ww: 1, wh: 1.6, y0: 1.4, sill: '#d8c8b0' } : { dy: b.kind === 'bank' ? 4.6 : 3.3, wh: b.kind === 'bank' ? 2.6 : 1.7, y0: b.shop ? 4.4 : 1.6 });
      // Gesims, Sockel
      f += P(F.q(0, h - 0.5, w, h), c.air(darken(col, 0.18), Z)) + P(F.q(0, 0, w, 0.6), c.air(darken(col, 0.25), Z));
      if (b.kind === 'bank' && name === 'front' && c.sx(1, Z) > 1.2) {
        // Säulen vor dem Erdgeschoss
        const k = Math.max(4, Math.round(w / 3.2));
        let col2 = '';
        for (let i = 0; i < k; i++) col2 += F.q((w * (i + 0.5)) / k - 0.35, 0.6, (w * (i + 0.5)) / k + 0.35, Math.min(h * 0.45, 9));
        f += P(F.q(0, Math.min(h * 0.45, 9), w, Math.min(h * 0.45, 9) + 0.8), c.air(lighten(col, 0.12), Z)) + P(col2, c.air(lighten(col, 0.15), Z)) + P(F.q(0, 0.6, w, Math.min(h * 0.45, 9)), c.air(darken(col, 0.4), Z), O(0.35));
      }
      if (b.shop && name === 'front' && c.sx(1, Z) > 1) {
        // Laden im Erdgeschoss: Schaufenster, Markise, abends warmes Licht
        const k = Math.max(1, Math.round(w / 7));
        let win = '', awn = '';
        for (let i = 0; i < k; i++) {
          const a = (w * i) / k + 0.6, e = (w * (i + 1)) / k - 0.6;
          win += F.q(a, 0.6, e, 3.2);
          awn += dq([F.pt(a - 0.2, 3.9), F.pt(e + 0.2, 3.9), [F.pt(e + 0.2, 3.9)[0], F.pt(e + 0.2, 3.1)[1] + c.sx(0.5, Z)], [F.pt(a - 0.2, 3.9)[0], F.pt(a - 0.2, 3.1)[1] + c.sx(0.5, Z)]]);
        }
        f += P(win, c.air(T.night || T.lamps ? '#ffd690' : mix('#2a3550', T.sky[2], 0.3), Z, 0.6), T.night ? '' : O(0.9)) + P(awn, c.air(c.shade(b.shop, nv), Z));
        if (T.night || T.lamps) c.lights.push([F.pt(w / 2, 1.6)[0], F.pt(w / 2, 1.6)[1], F.pt(w / 2, 0)[1], '#ffd690']);
      }
    }
    // Schattenseite etwas kühler, Kante zur Sonne hell
    if (!T.diffuse && c.light(nv) < 0.1) f += P(F.q(0, 0, w, h), c.T.cool, O(0.12));
    // Himmelslicht oben, Verdeckung am Fuß, Gegenlichtkante (core.js)
    f += faceLight(c, name, F, w, h, Z);
    return f;
  });
  if (gh) {
    // Satteldach mit Giebel zur Straße; im Schnee weiß
    const xm = (b.x0 + b.x1) / 2, top = Y + b.h + gh;
    const rc = c.air(snow ? '#eef2f6' : c.shade(b.roof ?? r.pick(ROOF), [0, 0.7, -0.7]), zm);
    const slopeL = dq([c.p(b.x0, Y + b.h, b.z0), c.p(xm, top, b.z0), c.p(xm, top, b.z1), c.p(b.x0, Y + b.h, b.z1)]);
    const slopeR = dq([c.p(b.x1, Y + b.h, b.z0), c.p(xm, top, b.z0), c.p(xm, top, b.z1), c.p(b.x1, Y + b.h, b.z1)]);
    const lSide = c.camX < xm;
    s += P(lSide ? slopeR : slopeL, darken(rc, 0.12)) + P(lSide ? slopeL : slopeR, rc);
    const gcol = c.air(c.shade(base, [0, 0, -1]), b.z0);
    s += P(dq([c.p(b.x0, Y + b.h - 0.02, b.z0), c.p(xm, top, b.z0), c.p(b.x1, Y + b.h - 0.02, b.z0)]), gcol);
    // Dachfenster im Giebel
    if (c.sx(1, b.z0) > 1.5) { const a = c.p(xm - 0.5, Y + b.h + gh * 0.25, b.z0), e = c.p(xm + 0.5, Y + b.h + gh * 0.55, b.z0); s += R(a[0], e[1], e[0] - a[0], a[1] - e[1], c.air(T.night && r() < T.win ? '#ffcf7a' : '#2a3550', b.z0, 0.8)); }
    // Schornstein steht auf dem Dach (Fußpunkt auf der Dachfläche)
    if (r.chance(0.6)) {
      const cx0 = b.x0 + (b.x1 - b.x0) * 0.25, cz = b.z0 + (b.z1 - b.z0) * 0.5, yb = Y + b.h + gh * 0.5;
      s += c.box(cx0 - 0.4, cx0 + 0.4, yb, top + 0.9, cz - 0.4, cz + 0.4, (nm, F, w, h, nv) => P(F.q(0, 0, w, h), c.air(c.shade('#7a4234', nv), cz)));
    }
  }
  if (b.warn && (T.night || T.wx || T.lamps)) {
    const pt = c.p((b.x0 + b.x1) / 2, Y + b.h + 0.6, b.z0 + 0.5);
    s += C(pt[0], pt[1], Math.max(1.2, c.sx(0.4, b.z0)), '#ff4a3a') + glow({ ...c, L: 3 }, pt[0], pt[1], Math.max(6, c.sx(3, b.z0)), '#ff5a40', '#ffd0c0', 0.8);
    c.hooks.push({ t: 'warn', x: pt[0], y: pt[1], r: Math.max(1, c.sx(0.4, b.z0)) });
  }
  // Putzstruktur: früher ein Rauschfilter über dem ganzen Bau, jetzt Materialmuster je Fläche (material.js)
  return s;
}

/** Auto parallel zur Bildebene (Seitenansicht), Mitte X, vordere Seite bei Z; dir = Fahrtrichtung */
export function car(c, X, Z, dir, col, r) {
  const Y = c.ground(X, Z);
  const L = 4.3, Wd = 1.8, x0 = X - L / 2, x1 = X + L / 2;
  c.foot('Auto', X, Y, Z);
  c.dim('Auto', X, Y, Z, Y + 1.42);
  c.shadowOn(contact(c, X, Y, Z + Wd / 2, 4.6, 2.2, 0.5) + castBox(c, x0, x1, Z, Z + Wd, 1.4, Y));
  const body = (y0, y1, a0, a1) => c.box(a0, a1, Y + y0, Y + y1, Z, Z + Wd, (nm, F, w, h, nv) => P(F.q(0, 0, w, h), c.air(c.shade(nm === 'top' ? lighten(col, 0.1) : col, nv), Z, 0.9)));
  let s = body(0.32, 0.92, x0, x1);
  const c0 = dir > 0 ? x0 + 0.9 : x0 + 1.3, c1 = dir > 0 ? x1 - 1.3 : x1 - 0.9;
  s += c.box(c0, c1, Y + 0.92, Y + 1.42, Z + 0.15, Z + Wd - 0.15, (nm, F, w, h, nv) => {
    let f = P(F.q(0, 0, w, h), c.air(c.shade(col, nv), Z, 0.9));
    if (nm === 'front') f += P(F.q(0.15, 0.06, w / 2 - 0.08, h - 0.08), c.air(mix('#2a3550', c.T.sky[2], 0.35), Z, 0.8)) + P(F.q(w / 2 + 0.08, 0.06, w - 0.15, h - 0.08), c.air(mix('#2a3550', c.T.sky[2], 0.35), Z, 0.8));
    return f;
  });
  // Räder auf dem Boden
  const rad = Math.max(1, c.sx(0.33, Z));
  for (const wx of [x0 + 0.8, x1 - 0.8]) { const [px, py] = c.p(wx, Y + 0.33, Z); s += C(px, py, rad, '#1a1a1e') + C(px, py, rad * 0.45, c.air('#9aa0a8', Z, 0.6)); }
  if (c.T.lamps) {
    const [hx, hy] = c.p(dir > 0 ? x1 : x0, Y + 0.7, Z), [tx, ty] = c.p(dir > 0 ? x0 : x1, Y + 0.7, Z);
    s += glow({ ...c, L: 3 }, hx, hy, Math.max(5, c.sx(1.4, Z)), '#fff2c0', '#ffffff', 0.9) + glow({ ...c, L: 3 }, tx, ty, Math.max(3, c.sx(0.8, Z)), '#ff3a2a', '#ff8a7a', 0.8);
    c.lights.push([hx, hy, c.p(X, Y, Z)[1], '#fff2c0']);
  }
  return s;
}

/**
 * Ferne Stadtsilhouette (eine Fläche in Dunstfarbe, Fenster als Lichtpunkte bei Nacht), Fußlinie auf Höhe Y bei Tiefe Z.
 * stil: 'tuerme' | 'buero' | 'alt' | 'flach'
 */
export function farCity(c, r, Z, stil, x0 = -1.1, x1 = 1.1, Y = 0) {
  const T = c.T;
  const col = c.air(c.shade(T.night ? '#3a4466' : '#6a7486', [0, 0, -1]), Z, 0.9);
  const y0 = c.p(0, Y, Z)[1];
  const X0 = (x0 * c.W / 2) * Z / c.f, X1 = (x1 * c.W / 2) * Z / c.f;
  let d = '', lights = '';
  let x = X0;
  while (x < X1) {
    const tall = stil === 'tuerme' ? r.chance(0.35) : stil === 'buero' ? r.chance(0.2) : false;
    const w = r.range(12, 34) * (stil === 'flach' ? 1.4 : 1), h = tall ? r.range(80, 190) : stil === 'alt' ? r.range(10, 22) : stil === 'flach' ? r.range(6, 14) : r.range(20, 60);
    const a = c.p(x, Y, Z), b = c.p(x + w, Y + h, Z);
    d += `M${n(a[0])} ${n(y0)}V${n(b[1])}H${n(b[0])}V${n(y0)}z`;
    if (stil === 'alt' && r.chance(0.5)) { const m = (a[0] + b[0]) / 2; d += `M${n(a[0])} ${n(b[1])}L${n(m)} ${n(b[1] - c.sx(7, Z))}L${n(b[0])} ${n(b[1])}z`; }
    if (stil === 'alt' && r.chance(0.06)) { const m = (a[0] + b[0]) / 2, tp = c.p(0, Y + 62, Z)[1]; d += `M${n(m - c.sx(2.5, Z))} ${n(b[1])}L${n(m)} ${n(tp)}L${n(m + c.sx(2.5, Z))} ${n(b[1])}z`; }
    if (T.win > 0.1) for (let i = 0; i < h / 9; i++) if (r() < T.win) lights += `M${n(a[0] + r.range(0.6, b[0] - a[0] - 0.6))} ${n(y0 - r.range(1, (y0 - b[1]) * 0.92) + 0.7)}h1.4`; // ferne Fenster als Lichtpunkte (kleine Quadrate: kürzer als Kreise)
    x += w + r.range(0, 8);
  }
  let s = P(d, col);
  // ferne Fenster als kurze Striche (1,4 px breit): ein Quadrat mit halb so viel Text
  if (lights) s += Ln(lights, '#ffd9a0', 1.4, O(0.75));
  return s;
}

/** Fernsehturm von Wiborg als Wahrzeichen (fern) */
export function tvTower(c, X, Z) {
  const col = c.air(c.shade('#8a909a', [0, 0, -1]), Z, 0.9);
  const b = c.p(X, 0, Z), k = c.p(X, 170, Z), t = c.p(X, 228, Z), w = c.sx(9, Z);
  let s = P(`M${n(b[0] - w)} ${n(b[1])}L${n(b[0] - w * 0.25)} ${n(k[1])}h${n(w * 0.5)}L${n(b[0] + w)} ${n(b[1])}z` + circ(k[0], k[1], c.sx(9, Z), c.sx(6, Z)) + `M${n(b[0] - w * 0.12)} ${n(k[1])}V${n(t[1])}h${n(w * 0.24)}V${n(k[1])}z`, col);
  if (c.T.night || c.T.wx || c.T.lamps) { s += C(t[0], t[1], 1.6, '#ff4a3a'); c.hooks.push({ t: 'warn', x: t[0], y: t[1], r: 1 }); }
  return s;
}
