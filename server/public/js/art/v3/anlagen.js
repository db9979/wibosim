// Stufe 3, Phase 2: Motive mit eigener Umgebung als 3D-Anlagen in einer Kulisse (bisher nur im alten Renderer, weil
// ihr Boden bis an den Bildrand reicht): Containerbrücke am Kai mit Frachter, Containerlager, Vorfeld mit Flugzeug und
// Terminal, Autobahn mit Verkehr, Umspannwerk, Staudamm im Tal, Hochwasser in der Stadt. Alles steht auf dem Boden der
// Kulisse (Kai, Vorfeld, Fahrbahn), Schiffe liegen mit der Wasserlinie auf dem Wasser, Schatten fallen in die gemeinsame
// Richtung (c.shadowV), Spiegelungen gibt es nur im Wasser (Hafenbecken, Fluss, Flutwasser).
import { mix, lighten, darken, n, dq, P, R, C, E, Ln, G, O, glow, contact, castBox, lamp, streetTree } from './core.js';
import { car } from './bauten.js';
import { groundTex, stains, roadWear } from './material.js';
import { solid, shadowBox, rq, rqd, lit, truck, fence, mark, textAt } from './bau3.js';
import { standing, figure, outfit } from './figur.js';
import { hoist, trolley, moored, ripple } from './film.js';

const BOX = ['#b8432f', '#2d5d8c', '#c99a2e', '#3f7a52', '#8a8f96', '#7a3b5e', '#d06a2a', '#2f4a6a', '#a8b0b6'];
const VEST = ['#f2c230', '#f07a28'];

/** waagerechte Fläche in Höhe Y aus Grundrisspunkten [x, z] */
const flat = (c, pts, Y, fill, ex = '') => P(dq(pts.map(([x, z]) => c.p(x, Y, Math.max(0.6, z)))), fill, ex);
/** Strecke zwischen zwei Weltpunkten */
const seg = (c, a, b) => { const p = c.p(...a), q = c.p(...b); return `M${n(p[0])} ${n(p[1])}L${n(q[0])} ${n(q[1])}`; };
/** Schatten einer waagerechten Fläche in Höhe h über dem Boden Y (Projektion in Lichtrichtung) */
function shadowFlat(c, pts, h, Y = 0) {
  if (!c.shA) return;
  const [dx, dz] = c.shadowV;
  c.shadowOn(P(dq(pts.map(([x, z]) => c.p(x + dx * h, Y, Math.max(1.2, z + dz * h)))), c.shCol));
}
/** Arbeiterin/Arbeiter mit Warnweste und Helm */
const worker = (c, X, Z, r, o = {}) => standing(c, X, Z, r, { vest: r.pick(VEST), cap: '#f4f1e8', ...o });

// ================================================================================================ Container
/** Containerreihe (Stapel) x0…x1 längs x, Tiefe z0…z1, ab Höhe Y, k Lagen à 2,6 m; Sicken auf der Vorderseite */
function boxStack(c, x0, x1, Y, z0, z1, k, r) {
  let s = '';
  for (let j = 0; j < k; j++) {
    const col = r.pick(BOX);
    s += solid(c, x0, x1, Y + j * 2.6, Y + (j + 1) * 2.6 - 0.05, z0, z1, col, { snow: j === k - 1, face: (nm, F, w, h, nv, Z) => {
      if (nm !== 'front' || c.sx(0.6, Z) < (c.lite ? 3 : 1.6)) return '';
      let d = '';
      for (let a = 0.4; a < w - 0.2; a += 0.6) { const p0 = F.pt(a, 0.12), p1 = F.pt(a, h - 0.12); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; }
      return Ln(d, darken(col, 0.35), Math.max(0.4, c.sx(0.06, Z)), O(0.5));
    } });
  }
  return s;
}
/** Containerstapel längs zur Kamera (Stirnseite vorn): Türflügel mit senkrechten Verschlussstangen, Sicken an der Seite */
function endStack(c, x0, Y, z0, k, r) {
  let s = '';
  for (let j = 0; j < k; j++) {
    const col = r.pick(BOX), y0 = Y + j * 2.6, y1 = y0 + 2.55;
    s += solid(c, x0, x0 + 2.44, y0, y1, z0, z0 + 12.2, col, { snow: j === k - 1, face: (nm, F, w, h, nv, Z) => {
      const dk = darken(col, 0.38);
      if (nm === 'front') {
        // zwei Türflügel, Mittelfuge, je zwei Verschlussstangen mit Griffen, Rahmen
        let d = '', g = '';
        const m0 = F.pt(w / 2, 0.08), m1 = F.pt(w / 2, h - 0.08);
        d += `M${n(m0[0])} ${n(m0[1])}L${n(m1[0])} ${n(m1[1])}`;
        for (const a of [w * 0.16, w * 0.36, w * 0.64, w * 0.84]) { const p0 = F.pt(a, 0.1), p1 = F.pt(a, h - 0.1); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; g += F.q(a - 0.03, h * 0.42, a + 0.1, h * 0.47); }
        return P(F.q(0, 0, w, 0.1) + F.q(0, h - 0.1, w, h) + F.q(0, 0, 0.08, h) + F.q(w - 0.08, 0, w, h), dk) + Ln(d, dk, Math.max(0.5, c.sx(0.045, Z)), O(0.85)) + P(g, dk);
      }
      if (nm === 'left' || nm === 'right') {
        let d = '';
        for (let a = 0.3; a < w - 0.2; a += 0.55) { const p0 = F.pt(a, 0.12), p1 = F.pt(a, h - 0.12); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; }
        return Ln(d, dk, Math.max(0.4, c.sx(0.05, Z)), O(0.45));
      }
      return '';
    } });
  }
  return s;
}
/** Lagerfläche mit Containerstapeln: Reihen längs x, zwischen ihnen Fahrgassen */
function yard(c, x0, x1, z0, z1, Y, r, items, o = {}) {
  for (let z = z0; z < z1 - 2; z += 9) {
    for (let x = x0; x < x1 - 6; x += 12.6) {
      if (r.chance(o.gap ?? 0.15)) continue;
      const k = r.int(1, o.max ?? 4), rr = r.fork(`y${n(x)}${n(z)}`);
      items.push({ z, f: () => { c.foot('Container', x + 6, Y, z); shadowBox(c, x, x + 12.2, z, z + 5, k * 2.6, Y, 0.3); return boxStack(c, x, x + 12.2, Y, z, z + 5, k, rr); } });
    }
  }
}

// ================================================================================================ Containerbrücke
/**
 * Containerbrücke (Portalkran) auf Schienen am Kai: Portal mit vier Beinen (Spur G in der Tiefe), Ausleger in die Tiefe
 * über das Schiff, Maschinenhaus auf dem landseitigen Ende, A-Bock mit Abspannung, Laufkatze mit Last am senkrechten
 * Seil. Liefert drei Zeichenaufträge (hintere Beine, Ausleger, vordere Beine) für die Tiefenordnung.
 */
function quayCrane(c, X, Y, Z0, G, zEnd, r, o = {}) {
  const hw = 8.5, Hp = 34, yb = Y + Hp + 3, yt = yb + 3.6, zB0 = Z0 - 7, Za = Z0 + G * 0.42, yA = yt + 20;
  const col = o.col ?? r.pick(['#c98a2b', '#3d7f9a', '#b8443a', '#d8d4c8']), dk = darken(col, 0.32);
  const zt = o.zt ?? zEnd - r.range(14, 30), yh = o.yh ?? Y + r.range(14, 24), boxC = r.pick(BOX);
  const lw = (z, m) => Math.max(0.8, c.sx(m, z));
  const under = (x0, x1, y, z0, z1, fill) => flat(c, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y, fill);
  const legs = (z) => () => {
    let s = '';
    for (const x of [X - hw, X + hw]) {
      c.foot('Kranbein', x, Y, z);
      s += solid(c, x - 2.4, x + 2.4, Y, Y + 1.5, z - 0.9, z + 0.9, '#3a3c42', { snow: false });
      s += solid(c, x - 0.75, x + 0.75, Y + 1.5, Y + Hp, z - 0.75, z + 0.75, col, { snow: false });
    }
    // Portalriegel oben und Kreuzverband im oberen Drittel (unten bleibt die Durchfahrt frei)
    s += solid(c, X - hw - 0.9, X + hw + 0.9, Y + Hp - 2.4, Y + Hp, z - 0.9, z + 0.9, col, { snow: false });
    s += Ln(seg(c, [X - hw, Y + Hp - 2.4, z], [X + hw, Y + Hp * 0.62, z]) + seg(c, [X + hw, Y + Hp - 2.4, z], [X - hw, Y + Hp * 0.62, z]) + seg(c, [X - hw, Y + Hp * 0.62, z], [X + hw, Y + Hp * 0.62, z]), c.air(dk, z), lw(z, 0.5));
    c.shadowOn(castBox(c, X - hw - 0.8, X - hw + 0.8, z - 0.8, z + 0.8, Hp, Y) + castBox(c, X + hw - 0.8, X + hw + 0.8, z - 0.8, z + 0.8, Hp, Y));
    return s;
  };
  const boom = () => {
    let s = '';
    // Seitenriegel des Portals (von unten sichtbar)
    for (const x of [X - hw, X + hw]) s += under(x - 0.8, x + 0.8, Y + Hp - 2.4, Z0, Z0 + G, c.air(darken(col, 0.45), Za));
    // A-Bock und Abspannung
    let st = '';
    for (const sd of [-1, 1]) st += seg(c, [X + sd * hw, Y + Hp, Za], [X + sd * 1.6, yA, Za]);
    st += seg(c, [X - 1.6, yA, Za], [X + 1.6, yA, Za]);
    for (const sd of [-1, 1]) st += seg(c, [X + sd * 1.6, yA, Za], [X + sd * 1.8, yt, zEnd - 6]) + seg(c, [X + sd * 1.6, yA, Za], [X + sd * 1.8, yt, zB0 + 3]);
    s += Ln(st, c.air(dk, Za), lw(Za, 0.55));
    // Ausleger: zwei Gurte mit Fachwerk, Unterseite mit Katzbahn
    s += under(X - 2.2, X + 2.2, yt, zB0, zEnd, c.air(darken(col, 0.5), Za));
    let truss = '';
    for (const sd of [-1, 1]) {
      const x = X + sd * 1.9;
      for (let z = zB0; z < zEnd - 0.1; z += 4) truss += seg(c, [x, yb, z], [x, yt, z + 2]) + seg(c, [x, yt, z + 2], [x, yb, Math.min(zEnd, z + 4)]);
      truss += seg(c, [x, yt, zB0], [x, yt, zEnd]);
    }
    s += Ln(truss, c.air(dk, Za), lw(Za, 0.3));
    for (const sd of [-1, 1]) s += under(X + sd * 1.9 - 0.45, X + sd * 1.9 + 0.45, yb, zB0, zEnd, c.air(col, Za));
    s += solid(c, X - 2.3, X + 2.3, yb, yt, zB0, zB0 + 0.6, col, { snow: false });
    // Maschinenhaus auf dem landseitigen Ende
    s += solid(c, X - 4.6, X + 4.6, yt, yt + 4.4, zB0 + 0.6, Z0 + 3, '#e6e2d8', { snow: false, face: (nm, F, w, h) => (nm === 'front' ? P(F.q(0.5, h - 1.0, w - 0.5, h - 0.7), c.air(col, zB0), O(0.9)) : '') });
    // Laufkatze, Führerhaus darunter, Seile senkrecht, Spreader mit Container (längs zum Schiff)
    const cat = () => solid(c, X - 2.1, X + 2.1, yb - 1.4, yb, zt - 2, zt + 2, dk, { snow: false })
      + solid(c, X + 0.6, X + 2.6, yb - 4.2, yb - 1.4, zt - 1.2, zt + 0.8, '#e8e4dc', { snow: false, face: (nm, F, w, h) => (nm === 'front' ? P(F.q(0.2, 0.9, w - 0.2, h - 0.4), c.air(c.T.night ? '#ffd690' : '#2a3550', zt, 0.8)) : '') });
    const ropes = () => Ln(seg(c, [X - 1.5, yb - 1.4, zt], [X - 1.5, yh + 3.0, zt]) + seg(c, [X + 1.5, yb - 1.4, zt], [X + 1.5, yh + 3.0, zt]), '#25262a', Math.max(0.5, c.sx(0.06, zt)));
    const load = () => solid(c, X - 6.2, X + 6.2, yh + 2.6, yh + 3.0, zt - 1.3, zt + 1.3, '#f2c230', { snow: false }) + boxStack(c, X - 6.1, X + 6.1, yh, zt - 1.25, zt + 1.25, 1, { pick: () => boxC });
    if (c.film && c.mirror == null && o.move) {
      // Bewegtbild: die Laufkatze fährt mit dem Container den Ausleger entlang zum Kai und zurück (steht an beiden Enden)
      const dz = -Math.min(16, Math.max(0, zt - zB0 - 4)), a0 = c.p(X, yb, zt), a1 = c.p(X, yb, zt + dz);
      const q0 = c.p(X - 6.6, yb, zt - 2.2), q1 = c.p(X + 6.6, yh - 0.4, zt - 2.2), q2 = c.p(X - 6.6, yb, zt + 2.2), q3 = c.p(X + 6.6, yh - 0.4, zt + 2.2);
      const bx = [Math.min(q0[0], q2[0]) - 2, Math.min(q0[1], q2[1]) - 2, Math.max(q1[0], q3[0]) + 2, Math.max(q1[1], q3[1]) + 2];
      s += trolley(c, Z0 + 0.05, bx, a1[0] - a0[0], a1[1] - a0[1], () => cat() + ropes() + load(), `qt${n(zt)}`);
    } else if (c.film && c.mirror == null) {
      s += cat();
      // Bewegtbild: der Container hebt sich ein Stück und senkt sich wieder ab (Seile werden kürzer und länger)
      const a = c.p(X - 1.7, yb - 1.4, zt), b = c.p(X + 1.7, yh + 3.0, zt), q0 = c.p(X - 6.4, yh + 3.2, zt - 1.4), q1 = c.p(X + 6.4, yh - 0.2, zt - 1.4), q2 = c.p(X - 6.4, yh + 3.2, zt + 1.4), q3 = c.p(X + 6.4, yh - 0.2, zt + 1.4);
      const lb = [Math.min(q0[0], q2[0]) - 1, Math.min(q0[1], q2[1]) - 1, Math.max(q1[0], q3[0]) + 1, Math.max(q1[1], q3[1]) + 1];
      s += hoist(c, Z0 + 0.05, [Math.min(a[0], b[0]) - 1, a[1], Math.max(a[0], b[0]) + 1, b[1]], lb, -c.sx(Math.min(4.5, (yh - Y) * 0.35), zt), ropes, load, `qk${n(zt)}`);
    } else s += cat() + ropes() + load();
    if (c.T.night || c.T.lamps) {
      for (const z of [Z0 + 2, Z0 + G - 2, zt]) {
        const q = c.p(X, yb - 0.2, z);
        s += glow({ ...c, L: 3 }, q[0], q[1], Math.max(6, c.sx(3, z)), '#fff0c8', '#ffffff', 0.9);
        c.lights.push([q[0], q[1], c.p(X, 0, z)[1], '#fff0c8']);
      }
    }
    return s;
  };
  return { back: legs(Z0 + G), boom, front: legs(Z0), zt };
}

/** Frachter längs zum Kai (Rumpf längs x, Wasserlinie Y = 0): Container an Deck, Brückenhaus mit Schornstein achtern */
function freighter(c, x0, x1, z0, z1, r, aft = -1) {
  const Hf = 11, hull = '#2c3644';
  const xs0 = aft < 0 ? x0 + 3 : x1 - 19, xs1 = xs0 + 16;
  return () => {
    c.foot('Schiff', (x0 + x1) / 2, 0, z0);
    c.ship('Frachter', x0 - (aft < 0 ? 0 : 9), x1 + (aft < 0 ? 9 : 0), z0, z1);
    let s = solid(c, x0, x1, 0, Hf, z0, z1, hull, { top: '#6a5c4c', snow: false, face: (nm, F, w, h) => (nm === 'front' ? P(F.q(0, 0, w, 1.8), c.air('#8a2f2a', z0, 0.9)) + P(F.q(0, h - 0.5, w, h - 0.25), '#e8e4dc', O(0.7)) : '') });
    // Bug: schräg ausgestellter Steven am vorderen Ende
    const bx = aft < 0 ? x1 : x0, bd = aft < 0 ? 1 : -1;
    s += P(dq([c.p(bx, 0, z0), c.p(bx, Hf, z0), c.p(bx + bd * 9, Hf + 0.6, z0), c.p(bx + bd * 6, 1.2, z0)]), c.air(c.shade(hull, [0, 0, -1]), z0, 0.9));
    s += P(dq([c.p(bx, 0, z0), c.p(bx + bd * 6, 1.2, z0), c.p(bx + bd * 5.6, 1.8, z0), c.p(bx, 1.8, z0)]), c.air('#8a2f2a', z0, 0.9));
    // Containerbuchten an Deck
    const cr = r.fork('ladung');
    const xa = aft < 0 ? xs1 + 3 : x0 + 4, xb = aft < 0 ? x1 - 5 : xs0 - 3;
    for (let x = xa; x + 12.4 <= xb; x += 12.8) s += boxStack(c, x, x + 12.4, Hf, z0 + 1.5, z1 - 1.5, cr.int(2, 6), cr);
    // Brückenhaus mit Fensterreihen, Nock und Schornstein
    s += solid(c, xs0, xs1, Hf, Hf + 22, z0 + 5, z1 - 5, '#ece8e0', { snow: false, face: (nm, F, w, h, nv, Z) => {
      if (nm !== 'front') return '';
      let d = '';
      for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) d += F.q(1 + (i * (w - 2)) / 6, 1.6 + j * 3.2, 1 + (i * (w - 2)) / 6 + 1.5, 2.8 + j * 3.2);
      return P(d, c.air(c.T.night || c.T.lamps ? '#ffcf7a' : '#2a3550', Z, 0.8)) + P(F.q(0, h - 2.6, w, h - 1.2), c.air('#1e2a40', Z, 0.8));
    } });
    s += solid(c, xs0 - 2, xs1 + 2, Hf + 20.5, Hf + 22, z0 + 1, z1 - 1, '#e2ded6', { snow: false });
    s += solid(c, xs0 + 5, xs0 + 10, Hf + 22, Hf + 29, z0 + 10, z0 + 16, '#3a3c42', { snow: false, face: (nm, F, w, h) => (nm === 'front' ? P(F.q(0, h - 2.6, w, h - 1.2), c.air(c.pal.a1, z0, 0.8)) : '') });
    if (c.T.night || c.T.lamps) { const t = c.p(xs0 + 8, Hf + 31, z0 + 12); s += glow({ ...c, L: 3 }, t[0], t[1], 7, '#ffffff', '#ffffff', 0.9); }
    return s;
  };
}

/** Hafenbecken für den Frachter freihalten: Piers und Ufer der Kulisse beginnen erst jenseits des Schiffs */
const basin = (c, p, pl) => { pl.basin = 92; };

/** Kai mit Containerbrücke vor dem Frachter (Hafen, Werft, Kanal, Bucht, Küste) */
function harborItems(c, p, pl, r, sc, o = {}) {
  const st = c.wst, Y = pl.Y, X = pl.X, Z0 = pl.Z, G = 20, items = [];
  const zq = st?.zq ?? Z0 + 26;
  const sz0 = zq + 3, sz1 = sz0 + 30;
  const aft = r.sign();
  // Schiff ganz auf dem Wasser: Länge innerhalb des Hafenbeckens (pl.basin), Abstand zu Piers und Ufern
  let sx0 = X - r.range(55, 80), sx1 = X + r.range(55, 80);
  for (const q of st?.piers ?? []) if (q.z1 > sz0 && q.z0 < sz1 + 2) {
    if (q.x0 > X) sx1 = Math.min(sx1, q.x0 - 12);
    if (q.x1 < X) sx0 = Math.max(sx0, q.x1 + 12);
  }
  const ship = freighter(c, sx0, sx1, sz0, sz1, r.fork('schiff'), aft);
  if (c.film) {
    // Bewegtbild: das Schiff hebt sich kaum merklich am Kai, am Bug kräuselt sich das Wasser
    const a = c.p(sx0 - 10, 11 + 32, sz0), b = c.p(sx1 + 10, -0.8, sz0);
    items.push({ z: sz0, f: () => moored(c, sz0, [a[0], a[1], b[0], b[1]], c.sx(0.1, sz0), 0.05, ship, 'frachter') });
    const bx = aft < 0 ? sx1 : sx0, bd = aft < 0 ? 1 : -1, zw = sz0 - 0.3;
    const foam = (ph) => {
      let d = '';
      for (let i = 0; i < 7; i++) {
        const u = (i + ph) / 7, x = bx + bd * (6.4 - u * 14), y = 0.05 + 0.25 * Math.sin((u + ph) * 9), l = 1.2 + 1.6 * Math.sin(u * Math.PI);
        const p0 = c.p(x - l / 2, y, zw - u * 1.2), p1 = c.p(x + l / 2, y, zw - u * 1.2);
        d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`;
      }
      return Ln(d, c.air('#eef2f4', zw, 0.7), Math.max(0.6, c.sx(0.12, zw)), O(0.55));
    };
    const f0 = c.p(bx + bd * 7.5, 0.6, zw - 1.6), f1 = c.p(bx - bd * 8.5, -0.4, zw);
    items.push({ z: zw, f: () => ripple(c, zw, [Math.min(f0[0], f1[0]) - 2, Math.min(f0[1], f1[1]) - 2, Math.max(f0[0], f1[0]) + 2, Math.max(f0[1], f1[1]) + 2], [0, 1, 2].map((j) => () => foam(j / 3)), () => foam(0)) });
  } else items.push({ z: sz0, f: ship });
  if (st?.refl) st.refl.push({ z: sz0, f: ship });
  const cranes = [];
  const kr = r.fork('kraene');
  cranes.push(quayCrane(c, X, Y, Z0, G, sz1 - 4, kr.fork('k0'), { col: o.col, move: true }));
  // Nachbarkran in Fahrtrichtung der Schienen (gleiche Farbe, Ausleger hochgeklappt wäre zu viel: liegt ebenfalls)
  if (o.second !== false) { const sd = r.sign(), X2 = X + sd * r.range(30, 38); cranes.push(quayCrane(c, X2, Y, Z0, G, sz1 - 4, kr.fork('k1'), { col: undefined, zt: sz0 + 10 })); }
  for (const k of cranes) {
    items.push({ z: Z0 + G, f: k.back }, { z: Z0 + 0.05, f: k.boom }, { z: Z0, f: k.front });
    if (st?.refl) st.refl.push({ z: Z0 + G, f: k.back }, { z: Z0 + 0.05, f: k.boom }, { z: Z0, f: k.front });
  }
  // Schienen auf dem Kai
  const span = ((c.W / 2 + 80) * (Z0 + G)) / c.f + Math.abs(X);
  let rails = '';
  for (const z of [Z0, Z0 + G]) for (const dz of [-0.35, 0.35]) rails += dq([c.p(-span, Y, z + dz - 0.06), c.p(span, Y, z + dz - 0.06), c.p(span, Y, z + dz + 0.06), c.p(-span, Y, z + dz + 0.06)]);
  const ground = P(rails, c.air('#3a3c40', Z0), O(0.8));
  // Lkw unter dem Kran, Container auf dem Kai, Arbeiter vorn
  const tr = r.fork('lkw'), tz = Z0 + G * 0.45;
  items.push({ z: tz, f: () => truck(c, X + tr.range(-3, 3), tz, tr.sign(), tr.pick(['#c0392b', '#2f5d8a', '#e8e4dc', '#3f7a52']), tr) });
  const yr = r.fork('lager'), sd = X > 0 ? -1 : 1;
  yard(c, X + sd * (pl.hw + 6) - (sd < 0 ? 40 : 0), X + sd * (pl.hw + 6) + (sd > 0 ? 40 : 0), Z0 + 2, Z0 + G - 1, Y, yr, items, { max: 3, gap: 0.3 });
  // Vordergrund: Containerstapel am Bildrand, mit der Stirnseite zur Kamera (Türen mit Verschlussstangen), bündig
  // gestapelt auf dem Kai, Kontakt- und Schlagschatten auf dem Boden
  const fr = r.fork('vorn'), zN = Math.max(9, (c.f * (c.camY - Y)) / (c.H - c.hz - 60));
  for (let i = 0; i < 2; i++) {
    const Z = zN + i * 3.2, xe = ((sd < 0 ? 0.93 : 0.07) * c.W - c.cx) * Z / c.f, x0 = xe + (sd < 0 ? -2.44 - i * 3.0 : i * 3.0), k = i === 0 ? fr.int(2, 3) : 1, rr = fr.fork(`v${i}`);
    items.push({ z: Z, f: () => { c.foot('Container', x0 + 1.22, Y, Z); shadowBox(c, x0, x0 + 2.44, Z, Z + 12.2, k * 2.6, Y, 0.3); return endStack(c, x0, Y, Z, k, rr); } });
  }
  const wr = r.fork('arbeiter');
  for (let i = 0; i < 3; i++) {
    const Z = Z0 - wr.range(2, 6), Xw = X + (i - 1) * wr.range(3, 6) + wr.range(-1, 1);
    items.push({ z: Z, f: () => worker(c, Xw, Z, wr.fork(`w${i}`)) });
  }
  return { items, ground, people: 0, keep: (Xp, Zp) => Zp < Z0 - 1 || Math.abs(Xp - X) > pl.hw + 3 };
}

/** Containerlager: Stapelreihen, Portalstapler über einer Reihe, Lkw in der Gasse */
function yardItems(c, p, pl, r) {
  const items = [], X = pl.X, Y = pl.Y, Z0 = pl.Z;
  yard(c, X - pl.hw, X + pl.hw, Z0 + 4, Z0 + pl.d, Y, r.fork('lager'), items, { max: 4, gap: 0.12 });
  // Portalstapler (gummibereift) über der vordersten Reihe
  const gx = X + r.range(-6, 6), gz = Z0 + 3, H = 17, w2 = 10;
  items.push({ z: gz - 0.5, f: () => {
    let s = '';
    for (const x of [gx - w2, gx + w2]) for (const z of [gz, gz + 7]) { c.foot('Portalstapler', x, Y, z); }
    for (const x of [gx - w2, gx + w2]) s += solid(c, x - 0.6, x + 0.6, Y + 1.2, Y + H, gz, gz + 7, '#e0b030', { snow: false }) + solid(c, x - 1.2, x + 1.2, Y, Y + 1.3, gz - 0.4, gz + 7.4, '#2a2c30', { snow: false });
    s += solid(c, gx - w2 - 0.8, gx + w2 + 0.8, Y + H - 1.6, Y + H, gz, gz + 7, '#e0b030', { snow: false });
    s += solid(c, gx - 3, gx + 3, Y + H - 4, Y + H - 1.6, gz + 1, gz + 6, '#e8e4dc', { snow: false });
    s += Ln(seg(c, [gx - 1, Y + H - 4, gz + 3.5], [gx - 1, Y + 9.5, gz + 3.5]) + seg(c, [gx + 1, Y + H - 4, gz + 3.5], [gx + 1, Y + 9.5, gz + 3.5]), '#25262a', Math.max(0.5, c.sx(0.06, gz)));
    s += boxStack(c, gx - 6.1, gx + 6.1, Y + 6.8, gz + 2.3, gz + 4.7, 1, r.fork('last'));
    c.shadowOn(castBox(c, gx - w2, gx + w2, gz, gz + 7, H, Y));
    return s;
  } });
  const tz = Z0 + 0.5;
  items.push({ z: tz, f: () => truck(c, X + r.range(-8, 8), tz, r.sign(), r.pick(['#c0392b', '#2f5d8a', '#3f7a52']), r.fork('lkw')) });
  return { items, people: 2 };
}

// ================================================================================================ Flughafen
/** Verkehrsflugzeug in Seitenansicht, Rumpfachse bei Zc längs x, Bug in Richtung dir; 38 m lang, Seitenleitwerk 11,8 m */
function airliner(c, X, Zc, dir, r, o = {}) {
  const L = 38, xn = X + (dir * L) / 2, xt = X - (dir * L) / 2, yb = 1.9, yo = 5.9, zs = Zc - 2;
  const liv = r.pick(['#2f5d8a', '#b8413c', '#2e7d4f', '#c98a2b', '#5a3a7a']);
  const body = '#f2f1ec';
  const fx = (t) => X + dir * (t * L / 2);   // t = -1 Heck … 1 Bug
  return () => {
    for (const [x, z] of [[fx(-0.08), Zc - 3], [fx(-0.08), Zc + 3], [fx(0.78), Zc]]) c.foot('Fahrwerk', x, 0, z);
    c.dim('Flugzeug', X, 0, Zc, 11.8);
    shadowBox(c, Math.min(xn, xt), Math.max(xn, xt), Zc - 2, Zc + 2, 3, 0, 0.35);
    // Tragflächen (Pfeilung nach hinten), Schatten der nahen Fläche auf dem Vorfeld
    const wing = (sd) => [[fx(0.12), Zc + sd * 1.5], [fx(-0.26), Zc + sd * 1.5], [fx(-0.42), Zc + sd * 17], [fx(-0.32), Zc + sd * 17]];
    shadowFlat(c, wing(-1), 3.2);
    shadowFlat(c, wing(1), 3.2);
    let s = flat(c, wing(1), 3.4, c.air(c.shade('#d8d8d4', [0, 1, 0]), Zc + 8));
    // Fahrwerk: Beine und Räder auf dem Boden
    const gear = (list) => {
      let g = '', w = '';
      for (const [t, z] of list) { g += seg(c, [fx(t), yb + 0.3, z], [fx(t), 0.55, z]); const q = c.p(fx(t), 0.55, z); w += C(q[0], q[1], Math.max(1, c.sx(0.55, z)), '#1e1e22'); }
      return Ln(g, '#5a5e66', Math.max(1, c.sx(0.25, Zc))) + w;
    };
    s += gear([[-0.08, Zc + 3], [0.78, Zc]]);
    // Rumpf: Röhre mit runder Nase und hochgezogenem Heck
    const pN = c.p(xn, (yb + yo) / 2 - 0.4, zs), pT = c.p(xt, yo - 0.4, zs);
    const a = c.p(fx(0.82), yo, zs), b = c.p(fx(-0.62), yo, zs), e = c.p(fx(-0.62), yb, zs), f = c.p(fx(0.82), yb, zs);
    const k = c.sx(1, zs);
    const d = `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}Q${n(b[0] - dir * 3.5 * k)} ${n(b[1])} ${n(pT[0])} ${n(pT[1])}L${n(pT[0])} ${n(pT[1] + 1.2 * k)}Q${n(e[0] - dir * 2 * k)} ${n(e[1] - 0.2 * k)} ${n(e[0])} ${n(e[1])}L${n(f[0])} ${n(f[1])}Q${n(pN[0] - dir * 0.4 * k)} ${n(f[1])} ${n(pN[0])} ${n(pN[1])}Q${n(pN[0] - dir * 0.6 * k)} ${n(a[1])} ${n(a[0])} ${n(a[1])}z`;
    s += P(d, c.lgu([[0, lighten(lit(c, body, [0, 1, -1], zs), 0.05)], [0.55, lit(c, body, [0, 0, -1], zs)], [1, darken(lit(c, body, [0, -1, -1], zs), 0.18)]], 0, a[1], 0, f[1]));
    // Zierstreifen, Fenster, Türen, Cockpit
    s += P(dq([c.p(fx(0.8), 3.2, zs), c.p(fx(-0.66), 3.6, zs), c.p(fx(-0.66), 3.25, zs), c.p(fx(0.8), 2.85, zs)]), c.air(liv, zs, 0.8));
    let win = '';
    for (let t = -0.55; t < 0.7; t += 0.042) { const q = c.p(fx(t), 4.5, zs); win += `M${n(q[0])} ${n(q[1])}h${n(0.01 + 0.24 * k)}v${n(0.36 * k)}h${n(-0.24 * k)}z`; }
    if (k > 1.2 && !o.cargo) s += P(win, c.air(c.T.night ? '#ffd690' : '#2a3550', zs, 0.8));
    if (o.cargo) s += textAt(c, fx(0.1), 3.75, zs - 0.01, 1.3, 'WIBORIEN CARGO', c.air(liv, zs, 0.8), { weight: 800, ls: 2 });
    for (const t of [0.66, -0.5]) s += P(rqd(c, fx(t) - 0.45, yb + 0.6, fx(t) + 0.45, yb + 2.5, zs), 'none', ` stroke="${c.air('#9a9a96', zs)}" stroke-width="${n(Math.max(0.4, 0.06 * k))}"`);
    s += P(dq([c.p(fx(0.86), 4.7, zs), c.p(fx(0.93), 4.5, zs), c.p(fx(0.92), 4.15, zs), c.p(fx(0.86), 4.25, zs)]), c.air('#1e2a40', zs, 0.8));
    s += gear([[-0.08, Zc - 3]]);
    // Seitenleitwerk mit erfundenem Zeichen, Höhenleitwerk
    const fin = [c.p(fx(-0.62), yo, zs), c.p(fx(-0.84), yo, zs), c.p(fx(-1.0), 11.8, zs), c.p(fx(-0.9), 11.8, zs)];
    s += P(dq(fin), c.air(c.shade(liv, [0, 0, -1]), zs, 0.85));
    s += mark(c, fx(-0.84), 8.4, zs - 0.01, 1.6, '#ffffff', r);
    s += flat(c, [[fx(-0.78), zs], [fx(-0.92), zs], [fx(-1.0), Zc - 6.5], [fx(-0.94), Zc - 6.5]], 5.4, c.air(c.shade('#d8d8d4', [0, 1, 0]), Zc));
    // nahe Tragfläche mit Triebwerk darunter
    const ze = Zc - 6;
    s += solid(c, Math.min(fx(0.02), fx(-0.03)) - 0.15, Math.max(fx(0.02), fx(-0.03)) + 0.15, 2.7, 3.35, ze - 0.2, ze + 0.2, '#c8c8c4', { snow: false });
    const e0 = c.p(fx(0.2), 3.0, ze), e1 = c.p(fx(-0.06), 1.0, ze), er = c.sx(1.0, ze);
    s += `<rect x="${n(Math.min(e0[0], e1[0]))}" y="${n(e0[1])}" width="${n(Math.abs(e1[0] - e0[0]))}" height="${n(e1[1] - e0[1])}" rx="${n(er)}" fill="${c.air(c.shade('#e4e4e0', [0, 0, -1]), ze, 0.9)}"/>`;
    s += P(rqd(c, Math.min(fx(0.2), fx(0.17)), 1.15, Math.max(fx(0.2), fx(0.17)), 2.85, ze), c.air('#4a4e56', ze, 0.8));
    s += flat(c, wing(-1), 3.4, c.air(c.shade('#e2e2de', [0, 1, 0]), Zc - 8));
    c.shadowOn(contact(c, X, 0, Zc, L * 0.8, 6, 0.3));
    if (c.T.night || c.T.lamps) { const q = c.p(fx(-0.42), 3.5, Zc - 17), q2 = c.p(xt, yo, zs); s += C(q[0], q[1], 2, '#ff4a3a') + C(q2[0], q2[1], 1.8, '#ffffff'); c.hooks.push({ t: 'warn', x: q[0], y: q[1], r: 1.5 }); }
    return s;
  };
}
/** Gepäckschlepper mit Wagen */
function baggage(c, X, Z, dir, r) {
  let s = '';
  c.foot('Gepäckschlepper', X, 0, Z);
  s += solid(c, X - 1.3, X + 1.3, 0.35, 1.5, Z, Z + 1.5, '#f2c230', { snow: false });
  for (let i = 1; i <= 3; i++) {
    const x = X - dir * i * 3.2;
    c.foot('Gepäckwagen', x, 0, Z);
    s += solid(c, x - 1.3, x + 1.3, 0.45, 1.6, Z, Z + 1.5, '#9aa0a8', { snow: false, face: (nm, F, w, h) => (nm === 'front' ? P(F.q(0.2, 0.15, w - 0.2, h - 0.15), c.air(r.pick(['#3a4a6a', '#6a3a2a', '#2e3440', '#5a5a3a']), Z, 0.8)) : '') });
  }
  let wh = '';
  for (let i = 0; i <= 3; i++) for (const dx of [-0.8, 0.8]) { const q = c.p(X - dir * i * 3.2 + dx, 0.3, Z); wh += `M${n(q[0] + c.sx(0.3, Z))} ${n(q[1])}a${n(c.sx(0.3, Z))} ${n(c.sx(0.3, Z))} 0 1 1 0 0.01z`; }
  c.shadowOn(castBox(c, Math.min(X, X - dir * 11) - 1.3, Math.max(X, X - dir * 11) + 1.3, Z, Z + 1.5, 1.4, 0));
  return s + P(wh, '#1e1e22');
}
/** Vorfeld: Flugzeug an der Position, Fluggastbrücke, Terminal mit Glasfront, Tower, Bodenfahrzeuge, Startendes in der Ferne */
/** kleines Rad in Seitenansicht (Bodenfahrzeuge) */
const wheelS = (c, x, Z) => { const q = c.p(x, 0.25, Z); return C(q[0], q[1], Math.max(0.8, c.sx(0.25, Z)), '#1e1e22'); };
function airportItems(c, p, pl, r, o = {}) {
  const items = [], X = pl.X, Zc = pl.Z + 17, dir = r.sign(), T = c.T;
  const Zt = pl.Z + 44, span = ((c.W / 2 + 200) * Zt) / c.f + Math.abs(X);
  // Vorfeld (Beton) bis zum Terminal, Rollführungslinien
  const apron = T.snow ? '#e6ebf0' : c.shade('#a8a8a2', [0, 1, 0]);
  const fz = (z) => ((c.W / 2 + 100) * z) / c.f + Math.abs(X);
  let ground = flat(c, [[-fz(1.5), 1.5], [fz(1.5), 1.5], [fz(Zt), Zt], [-fz(Zt), Zt]], 0, c.lgu([[0, c.air(apron, Zt)], [1, darken(apron, T.wet ? 0.25 : 0.06)]], 0, c.p(0, 0, Zt)[1], 0, c.H));
  let joints = '';
  for (let z = 3; z < Zt; z *= 1.25) joints += seg(c, [-fz(z), 0, z], [fz(z), 0, z]);
  for (let x = -120; x <= 120; x += 7.5) joints += seg(c, [x, 0, 1.5], [x, 0, Zt]);
  ground += Ln(joints, darken(apron, 0.2), 0.6, O(0.35));
  // Vorfeldbeton (material.js), Gummiabrieb und Ölflecken an den Parkpositionen
  if (!T.snow) ground += groundTex(c, 'beton', 1.5, Zt, 0.002) + stains(c, r.fork('vorfeld'), 3, Zt * 0.8, 0.002, { k: 9, r0: 0.6, r1: 3, light: 0.4, dark: 1.3 });
  if (!T.snow) {
    const yl = c.air('#e8b020', 20, 0.6), lz = Zc - 9;
    ground += flat(c, [[-fz(lz), lz - 0.1], [fz(lz), lz - 0.1], [fz(lz), lz + 0.1], [-fz(lz), lz + 0.1]], 0, yl, O(0.85));
    ground += flat(c, [[X - 0.1, Zc + 1], [X + 0.1, Zc + 1], [X + 0.1, 2], [X - 0.1, 2]], 0, yl, O(0.7));
  }
  if (T.wet) ground += flat(c, [[-fz(1.5), 1.5], [fz(1.5), 1.5], [fz(Zt), Zt], [-fz(Zt), Zt]], 0, c.lgu([[0, T.sky[3], 0.3], [1, T.sky[3], 0.05]], 0, c.p(0, 0, Zt)[1], 0, c.H));
  // Terminal: lange Glasfront, auskragendes Dach
  items.push({ z: Zt, f: () => {
    c.foot('Terminal', X, 0, Zt);
    shadowBox(c, -span, span, Zt, Zt + 30, 16, 0, 0.3);
    let s = solid(c, -span, span, 0, 16, Zt, Zt + 30, '#c8ccd2', { face: (nm, F, w, h, nv, Z) => {
      if (nm !== 'front') return '';
      if (o.cargo) {
        // Frachthalle: Trapezblech, große Tore an der Vorfeldseite, Schriftzug
        let t = '', d = '';
        for (let a = 0; a < w; a += 1.2) { const p0 = F.pt(a, 0.5), p1 = F.pt(a, h - 1); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; }
        if (c.sx(1.2, Z) > 2.2) t += Ln(d, c.air('#9aa0a8', Z), Math.max(0.4, c.sx(0.05, Z)), O(0.6));
        for (let a = w / 2 - 70; a < w / 2 + 70; a += 14) t += P(F.q(a, 0, a + 10, 7.5), c.air(c.T.night || c.T.lamps ? '#e8c890' : '#4a5058', Z));
        return t;
      }
      const gl = c.T.night || c.T.lamps ? '#e8c890' : mix('#5a6a80', c.T.sky[2], 0.45);
      let f = P(F.q(0, 1.0, w, h - 2.6), c.lgu([[0, c.air(lighten(gl, 0.1), Z)], [1, c.air(darken(gl, 0.2), Z)]], 0, c.p(0, h, Z)[1], 0, c.p(0, 0, Z)[1]));
      let d = '';
      for (let a = 0; a < w; a += 3) { const p0 = F.pt(a, 1.0), p1 = F.pt(a, h - 2.6); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; }
      for (const y of [5.5, 10]) { const p0 = F.pt(0, y), p1 = F.pt(w, y); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; }
      return f + Ln(d, c.air('#3a404a', Z), Math.max(0.5, c.sx(0.12, Z)), O(0.7));
    } });
    s += solid(c, -span, span, 15.4, 16.6, Zt - 4, Zt + 2, '#e8e8e4', { snow: true });
    if (o.cargo) s += textAt(c, X, 11, Zt - 0.05, 2.2, 'LUFTFRACHTZENTRUM', c.air('#2a4a6a', Zt, 0.8), { weight: 800, ls: 3 });
    return s;
  } });
  // Tower seitlich hinter dem Terminal
  const tX = X - dir * r.range(55, 80), tZ = Zt + 26;
  items.push({ z: tZ, f: () => {
    c.foot('Tower', tX, 0, tZ);
    shadowBox(c, tX - 2.5, tX + 2.5, tZ, tZ + 5, 40, 0, 0.25);
    let s = solid(c, tX - 2.5, tX + 2.5, 0, 38, tZ, tZ + 5, '#dcdcd6', { snow: false });
    s += solid(c, tX - 5, tX + 5, 38, 44, tZ - 2.5, tZ + 7.5, '#3a4250', { snow: false, face: (nm, F, w, h) => P(F.q(0.2, 1.2, w - 0.2, h - 1.0), c.air(c.T.night || c.T.lamps ? '#a8e0d0' : mix('#2a3a50', c.T.sky[2], 0.4), tZ, 0.8)) });
    s += solid(c, tX - 5.5, tX + 5.5, 44, 45, tZ - 3, tZ + 8, '#e8e8e4');
    s += Ln(seg(c, [tX, 45, tZ + 2.5], [tX, 51, tZ + 2.5]), c.air('#5a5e66', tZ), 1.2);
    if (c.T.night || c.T.lamps) { const q = c.p(tX, 51, tZ + 2.5); s += C(q[0], q[1], 2, '#ff4a3a'); c.hooks.push({ t: 'warn', x: q[0], y: q[1], r: 1.5 }); }
    return s;
  } });
  // Fluggastbrücke vom Terminal zur vorderen Tür (auf der abgewandten Seite, vom Rumpf verdeckt)
  const bx = X + dir * 12.5;
  if (!o.cargo) items.push({ z: Zc + 2.2, f: () => {
    c.foot('Brückenstütze', bx, 0, Zc + 8);
    let s = Ln(seg(c, [bx, 0, Zc + 8], [bx, 3.8, Zc + 8]), c.air('#5a5e66', Zc + 8), Math.max(1, c.sx(0.5, Zc + 8)));
    s += solid(c, bx - 1.5, bx + 1.5, 3.8, 6.6, Zc + 2.2, Zt, '#b8bcc4', { snow: false });
    return s;
  } });
  const plane = airliner(c, X, Zc, dir, r.fork('flieger'), { cargo: o.cargo });
  items.push({ z: Zc - 2, f: plane });
  // Bodenfahrzeuge und Vorfeldpersonal
  const gr = r.fork('boden');
  const gz = Zc - 10.5;
  if (!o.cargo) items.push({ z: gz, f: () => baggage(c, X - dir * 4, gz, dir, gr.fork('gepaeck')) });
  else {
    // Luftfrachtpaletten (ULD) auf Dollys in einer Reihe, Hubwagen an der Frachttür
    const ux = X - dir * 2, uz = gz + 1;
    items.push({ z: uz, f: () => {
      let s = '';
      for (let i = 0; i < 5; i++) {
        const a = ux - dir * i * 3.4, x0 = Math.min(a, a - dir * 3.0), x1 = x0 + 3.0;
        c.foot('Dolly', (x0 + x1) / 2, 0, uz);
        s += rq(c, x0, 0.3, x1, 0.5, uz, c.air('#3a3c42', uz)) + wheelS(c, x0 + 0.4, uz) + wheelS(c, x1 - 0.4, uz);
        s += P(dq([c.p(x0 + 0.1, 0.5, uz), c.p(x1 - 0.1, 0.5, uz), c.p(x1 - 0.1, 2.0, uz), c.p(x1 - 0.7, 2.4, uz), c.p(x0 + 0.1, 2.4, uz)]), c.air(gr.pick(['#c8ccd0', '#b8bcc0', '#d8d4c8']), uz));
        if (gr.chance(0.5)) s += P(dq([c.p(x0 + 0.2, 0.6, uz - 0.02), c.p(x1 - 0.2, 0.6, uz - 0.02), c.p(x1 - 0.2, 2.3, uz - 0.02), c.p(x0 + 0.2, 2.3, uz - 0.02)]), c.air('#2a3a2a', uz), O(0.35));
      }
      c.shadowOn(castBox(c, Math.min(ux, ux - dir * 17), Math.max(ux, ux - dir * 17), uz, uz + 2.4, 2.4, 0));
      return s;
    } });
    const kx = X + dir * 9, kz = Zc - 3.6;
    items.push({ z: kz, f: () => {
      c.foot('Hubwagen', kx, 0, kz);
      let s = solid(c, kx - 3, kx + 3, 0.4, 1.2, kz, kz + 2.6, '#e8c23a', { snow: false });
      s += Ln(seg(c, [kx - 2.5, 1.2, kz], [kx + 2.5, 3.3, kz]) + seg(c, [kx + 2.5, 1.2, kz], [kx - 2.5, 3.3, kz]), c.air('#3a3c42', kz), Math.max(0.8, c.sx(0.12, kz)));
      s += solid(c, kx - 3, kx + 3, 3.3, 3.6, kz, kz + 2.6, '#d8b030', { snow: true });
      return s + wheelS(c, kx - 2.2, kz) + wheelS(c, kx + 2.2, kz);
    } });
  }
  for (let i = 0; i < 2; i++) { const Z = gz - gr.range(0.5, 2.5), Xw = X + dir * gr.range(2, 12); items.push({ z: Z, f: () => worker(c, Xw, Z, gr.fork(`w${i}`)) }); }
  // Flutlichtmasten
  for (const sd of [-1, 1]) { const Z = Zc + 12, Xm = X + sd * r.range(30, 40); items.push({ z: Z, f: () => lamp(c, Xm, Z, -sd, 20) }); }
  // startendes Flugzeug in der Ferne (klein, im Steigflug, ohne Schatten)
  const sx = r.range(0.15, 0.85) * c.W, sy = c.hz - r.range(70, 140), sk = r.range(0.9, 1.4), sd = r.sign();
  const sky = `<g transform="translate(${n(sx)} ${n(sy)}) rotate(${n(-sd * 9)}) scale(${n(sd * sk)} ${n(sk)})" opacity=".8"><path d="M-14 0Q-12 -2.2 0 -2.2H11Q15 -2 15 0Q14 1.4 11 1.4H-10Q-13 1.4 -14 0zM-13 -0.6L-15 -6H-12L-8 -1zM-2 0L-7 6H-4L4 0z" fill="${c.air('#d8dce2', 2000, 0.8)}"/></g>`;
  // Vordergrund: Leitkegel am Rand des Vorfelds
  const kz = Math.max(4, (c.f * c.camY) / (c.H - c.hz - 30));
  for (let i = 0; i < 4; i++) {
    const Z = kz + i * 1.6, Xk = (((i < 2 ? r.range(0.05, 0.18) : r.range(0.82, 0.95)) * c.W - c.cx) * Z) / c.f;
    items.push({ z: Z, f: () => { c.foot('Leitkegel', Xk, 0, Z); const a = c.p(Xk, 0, Z), b = c.p(Xk, 0.75, Z), w = c.sx(0.2, Z); c.shadowOn(contact(c, Xk, 0, Z, 0.5, 0.5, 0.35)); return P(`M${n(a[0] - w)} ${n(a[1])}L${n(b[0] - w * 0.2)} ${n(b[1])}H${n(b[0] + w * 0.2)}L${n(a[0] + w)} ${n(a[1])}z`, c.air('#f07a28', Z, 0.5)) + R(a[0] - w * 0.6, a[1] - (a[1] - b[1]) * 0.55, w * 1.2, (a[1] - b[1]) * 0.15, '#f4f4ec', O(0.9)) + R(a[0] - w * 1.3, a[1] - w * 0.2, w * 2.6, w * 0.2, c.air('#2a2c30', Z, 0.5)); } });
  }
  return { items, ground, sky, people: 0, keep: () => false };
}

// ================================================================================================ Autobahn
/** Autobahn quer durchs Bild (längs x): je Richtung drei Fahrstreifen, Mittelschutzwand, Leitplanke, Lärmschutzwand */
function motorwayItems(c, p, pl, r, o = {}) {
  const items = [], z0 = pl.Z, T = c.T;
  const lanes = [2.5 + 1.875, 2.5 + 5.625, 2.5 + 9.375, 17.25 + 1.875, 17.25 + 5.625, 17.25 + 9.375].map((d) => z0 + d);
  const z1 = z0 + 31;
  const fz = (z) => ((c.W / 2 + 120) * z) / c.f + Math.abs(pl.X) + 20;
  const band = (za, zb, fill, ex = '') => flat(c, [[-fz(za), za], [fz(za), za], [fz(zb), zb], [-fz(zb), zb]], 0, fill, ex);
  const asph = T.snow ? '#b8c0c8' : c.shade(T.wet ? '#3a3e44' : '#55585e', [0, 1, 0]);
  let ground = band(z0 - 1.2, z1 + 1.2, c.air(asph, z0 + 15));
  if (!T.snow) ground += groundTex(c, 'asphalt', z0 - 1.2, z1 + 1.2, 0.002) + roadWear(c, z0, z1, [z0 + 3, z0 + 6.75, z0 + 18, z0 + 21.75], 0.002);
  if (T.wet) ground += band(z0, z1, c.lgu([[0, T.sky[3], 0.25], [1, T.sky[3], 0.04]], 0, c.p(0, 0, z1)[1], 0, c.p(0, 0, z0)[1]));
  // Markierungen: Randlinien durchgezogen, Leitlinien gestrichelt
  let mk = '';
  const line = (z, w) => dq([c.p(-fz(z), 0, z - w), c.p(fz(z), 0, z - w), c.p(fz(z), 0, z + w), c.p(-fz(z), 0, z + w)]);
  for (const z of [z0 + 2.5, z0 + 13.75, z0 + 17.25, z0 + 28.5]) mk += line(z, 0.1);
  for (const zz of [z0 + 6.25, z0 + 10, z0 + 21, z0 + 24.75]) for (let x = -fz(zz); x < fz(zz); x += 12) mk += dq([c.p(x, 0, zz - 0.08), c.p(x + 6, 0, zz - 0.08), c.p(x + 6, 0, zz + 0.08), c.p(x, 0, zz + 0.08)]);
  if (!T.snow) ground += P(mk, c.air('#f0ede4', z0 + 15), O(0.85));
  // Leitplanke vorn (Pfosten im Boden), Mittelschutzwand, Lärmschutzwand hinten
  const zg = z0 - 0.6;
  items.push({ z: zg, f: () => {
    let posts = '';
    for (let x = -fz(zg); x < fz(zg); x += 4) { c.foot('Leitplankenpfosten', x, 0, zg); posts += rqd(c, x - 0.06, 0, x + 0.06, 0.75, zg); }
    return P(posts, c.air('#7a7e86', zg)) + P(rqd(c, -fz(zg), 0.45, fz(zg), 0.75, zg), c.air(lighten('#a8aeb6', 0.05), zg));
  } });
  const zm = z0 + 15.5;
  items.push({ z: zm - 0.3, f: () => { c.foot('Mittelschutzwand', 0, 0, zm - 0.3); return solid(c, -fz(zm), fz(zm), 0, 0.9, zm - 0.3, zm + 0.3, '#c8c4bc'); } });
  for (let x = -fz(zm) + r.range(0, 20); x < fz(zm); x += 42) items.push({ z: zm, f: ((x) => () => lamp(c, x, zm, 1, 10) + lamp(c, x, zm + 0.01, -1, 10))(x) });
  const zw = z1 + 2.5;
  items.push({ z: zw, f: () => {
    c.foot('Lärmschutzwand', 0, 0, zw);
    return solid(c, -fz(zw), fz(zw), 0, 4.5, zw, zw + 0.4, '#7a8a7a', { face: (nm, F, w, h, nv, Z) => {
      if (nm !== 'front') return '';
      let d = '';
      for (let a = 0; a < w; a += 4) { const p0 = F.pt(a, 0), p1 = F.pt(a, h); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; }
      return Ln(d, c.air('#4a5a4a', Z), Math.max(0.5, c.sx(0.12, Z)), O(0.6)) + P(F.q(0, h * 0.55, w, h), c.air(mix('#9ab0b8', c.T.sky[2], 0.4), Z), O(0.6));
    } });
  } });
  // Verkehr: eine Richtung stockt (dicht), die andere fließt
  const vr = r.fork('verkehr'), jam = vr.int(0, 1);
  const cols = ['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40', '#c8a040', '#4f6d4f', '#9aa2ac', '#1e1e22', c.pal.a1];
  lanes.forEach((zc, li) => {
    const side = li < 3 ? 0 : 1, dir = side ? -1 : 1, dense = side === jam || (o.trucks && (li === 0 || li === 5));
    const Z = zc - 0.9;
    let x = -fz(Z) + vr.range(0, 8);
    while (x < fz(Z)) {
      const isTruck = (o.trucks ? li === 0 || li === 1 || li === 5 : li === 0 || li === 5) && vr.chance(o.trucks ?? 0.45);
      const len = isTruck ? 16 : 4.3, xc = x + len / 2;
      if (isTruck) items.push({ z: Z - 0.3, f: ((xc, rr) => () => truck(c, xc, Z - 0.3, dir, rr.pick(['#c0392b', '#2f5d8a', '#e8e4dc', '#3f7a52', '#3a3a40']), rr))(xc, vr.fork(`t${li}${n(x)}`)) });
      else items.push({ z: Z, f: ((xc, col, rr) => () => car(c, xc, Z, dir, col, rr))(xc, vr.pick(cols), vr.fork(`c${li}${n(x)}`)) });
      x += len + (dense ? vr.range(2.5, 5) : vr.range(25, 70));
    }
  });
  return { items, ground, people: 0, keep: (Xp, Zp) => Zp < z0 - 2 };
}

// ================================================================================================ Umspannwerk
/** Gittermast: verjüngter Schaft mit Ausfachung, Traversen */
export function lattice(c, X, Z, h, w0, arms, col) {
  c.foot('Gittermast', X, 0, Z);
  const w1 = w0 * 0.3, lw = Math.max(0.5, c.sx(0.22, Z));
  let d = seg(c, [X - w0, 0, Z], [X - w1, h, Z]) + seg(c, [X + w0, 0, Z], [X + w1, h, Z]);
  const k = 7;
  for (let i = 0; i < k; i++) {
    const ya = (h * i) / k, yb2 = (h * (i + 1)) / k, wa = w0 + (w1 - w0) * (i / k), wb = w0 + (w1 - w0) * ((i + 1) / k);
    d += seg(c, [X - wa, ya, Z], [X + wb, yb2, Z]) + seg(c, [X + wa, ya, Z], [X - wb, yb2, Z]);
  }
  for (const [ax, ay] of arms) d += seg(c, [X - ax, ay, Z], [X + ax, ay, Z]);
  c.shadowOn(castBox(c, X - w0, X + w0, Z - w0, Z + w0, h * 0.5, 0));
  return Ln(d, c.air(col, Z, 0.9), lw);
}
/** Durchhängendes Leiterseil zwischen zwei Weltpunkten */
export function sagLine(c, a, b, sag) {
  let d = '';
  for (let k = 0; k <= 10; k++) { const t = k / 10, q = c.p(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * t * (1 - t) * sag, a[2] + (b[2] - a[2]) * t); d += (k ? 'L' : 'M') + n(q[0]) + ' ' + n(q[1]); }
  return d;
}
/** Leistungstransformator auf Sockel: Kessel mit Kühlrippen, Durchführungen (Isolatoren) oben, Ausdehnungsgefäß */
export function transformer(c, X, Z, r) {
  c.foot('Transformator', X, 0, Z);
  shadowBox(c, X - 3, X + 3, Z, Z + 4, 6.5, 0, 0.4);
  const body = r.pick(['#6a7a6a', '#7a8088', '#5e6e60']);
  let s = solid(c, X - 3.4, X + 3.4, 0, 0.6, Z - 0.3, Z + 4.3, '#b8b4ac');
  s += solid(c, X - 2.6, X + 2.6, 0.6, 4.4, Z, Z + 3.6, body, { face: (nm, F, w, h, nv, Z2) => {
    if (nm === 'top' || c.sx(0.3, Z2) < 0.9) return '';
    let d = '';
    for (let a = 0.3; a < w - 0.2; a += 0.3) { const p0 = F.pt(a, 0.4), p1 = F.pt(a, h - 0.4); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; }
    return Ln(d, darken(body, 0.35), Math.max(0.4, c.sx(0.08, Z2)), O(0.6));
  } });
  // Ausdehnungsgefäß (liegender Zylinder) hinten oben
  const g0 = c.p(X - 2.2, 5.6, Z + 3.2), g1 = c.p(X + 2.2, 4.6, Z + 3.2);
  s += `<rect x="${n(g0[0])}" y="${n(g0[1])}" width="${n(g1[0] - g0[0])}" height="${n(g1[1] - g0[1])}" rx="${n((g1[1] - g0[1]) / 2)}" fill="${lit(c, body, [0, 0.4, -1], Z)}"/>`;
  // drei Durchführungen mit Schirmen
  for (const dx of [-1.5, 0, 1.5]) s += insulator(c, X + dx, 4.4, Z + 1.8, 2.6, '#8a5a3a');
  return s;
}
/** Stützisolator mit Schirmen von Y0 an, Höhe h */
function insulator(c, X, Y0, Z, h, col = '#c8c4bc') {
  const a = c.p(X, Y0, Z), b = c.p(X, Y0 + h, Z), w = Math.max(0.8, c.sx(0.18, Z));
  let s = R(a[0] - w / 2, b[1], w, a[1] - b[1], c.air(col, Z));
  const k = Math.max(3, Math.round(h / 0.35));
  if (c.sx(0.4, Z) > 1.2) { let d = ''; for (let i = 1; i < k; i++) { const q = c.p(X, Y0 + (h * i) / k, Z); d += `M${n(q[0] - w)} ${n(q[1])}h${n(w * 2)}`; } s += Ln(d, c.air(darken(col, 0.15), Z), Math.max(0.6, w * 0.5)); }
  return s;
}
/** Umspannwerk: Schotterfläche hinter Zaun, Transformatoren, Portale mit Sammelschienen, abgehende Leitung */
function substationItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, hw = pl.hw, D = pl.d, T = c.T;
  const gravel = T.snow ? '#e6ebf0' : c.shade('#a09a90', [0, 1, 0]);
  const ground = flat(c, [[X - hw, Z0], [X + hw, Z0], [X + hw, Z0 + D], [X - hw, Z0 + D]], 0, c.air(gravel, Z0 + D / 2))
    + (T.snow ? '' : flat(c, [[X - hw, Z0], [X + hw, Z0], [X + hw, Z0 + D], [X - hw, Z0 + D]], 0, c.lgu([[0, '#000', 0.12], [1, '#000', 0]], 0, c.p(0, 0, Z0 + D)[1], 0, c.p(0, 0, Z0)[1])));
  // Zaun vorn mit Warnschild, seitlich in die Tiefe
  items.push({ z: Z0, f: () => {
    let s = fence(c, X - hw, X + hw, Z0, 0, 2.4, '#6a7078');
    const q = c.p(X + hw * 0.3, 1.6, Z0 - 0.02), sz = c.sx(0.55, Z0);
    s += P(`M${n(q[0])} ${n(q[1] - sz)}L${n(q[0] + sz)} ${n(q[1] + sz * 0.75)}H${n(q[0] - sz)}z`, '#f2c230', ` stroke="#1e1e22" stroke-width="${n(Math.max(0.5, sz * 0.12))}"`);
    s += Ln(`M${n(q[0] + sz * 0.1)} ${n(q[1] - sz * 0.45)}L${n(q[0] - sz * 0.2)} ${n(q[1] + sz * 0.15)}H${n(q[0] + sz * 0.2)}L${n(q[0] - sz * 0.1)} ${n(q[1] + sz * 0.6)}`, '#1e1e22', Math.max(0.5, sz * 0.12));
    return s;
  } });
  for (const sd of [-1, 1]) items.push({ z: Z0 + D, f: () => {
    const x = X + sd * hw;
    let posts = '';
    for (let z = Z0; z <= Z0 + D; z += 3) { c.foot('Zaunpfosten', x, 0, z); posts += seg(c, [x, 0, z], [x, 2.4, z]); }
    return Ln(posts + seg(c, [x, 2.4, Z0], [x, 2.4, Z0 + D]) + seg(c, [x, 1.2, Z0], [x, 1.2, Z0 + D]), c.air('#6a7078', Z0 + D / 2), Math.max(0.6, c.sx(0.08, Z0)));
  } });
  // Transformatoren in einer Reihe
  const tr = r.fork('trafo'), k = hw > 22 ? 3 : 2, tz = Z0 + 7;
  const tx = Array.from({ length: k }, (_, i) => X + (i - (k - 1) / 2) * (hw * 1.6 / k));
  tx.forEach((x, i) => items.push({ z: tz, f: () => transformer(c, x, tz, tr.fork(`t${i}`)) }));
  // Portale (Gittertraversen) mit Sammelschienen und Geräteständern
  const pz = [Z0 + 18, Z0 + 28];
  for (const z of pz) {
    items.push({ z, f: () => {
      let s = '';
      const xs = [X - hw + 3, X - hw / 3, X + hw / 3, X + hw - 3];
      for (const x of xs) s += lattice(c, x, z, 15, 0.9, [], '#7a8088');
      s += Ln(seg(c, [xs[0], 15, z], [xs[3], 15, z]) + seg(c, [xs[0], 13.6, z], [xs[3], 13.6, z]), c.air('#7a8088', z), Math.max(0.6, c.sx(0.3, z)));
      let bus = '';
      for (const y of [11.5, 10.2, 8.9]) bus += seg(c, [xs[0], y, z], [xs[3], y, z]);
      s += Ln(bus, c.air('#c8b080', z), Math.max(0.5, c.sx(0.12, z)));
      // Leistungsschalter: Ständer mit Isolatoren vor dem Portal
      for (let x = xs[0] + 3; x < xs[3] - 2; x += 5) { c.foot('Geräteständer', x, 0, z - 2); s += Ln(seg(c, [x, 0, z - 2], [x, 2.5, z - 2]), c.air('#7a8088', z), Math.max(0.6, c.sx(0.3, z))) + insulator(c, x, 2.5, z - 2, 2.6); }
      return s;
    } });
  }
  // Verbindungen Trafo → Portal
  items.push({ z: tz + 0.1, f: () => {
    let d = '';
    for (const x of tx) for (const dx of [-1.5, 0, 1.5]) d += sagLine(c, [x + dx, 7.0, tz + 1.8], [x + dx * 2, 10.2, pz[0]], 0.6);
    return Ln(d, c.air('#3a3e46', tz), Math.max(0.5, c.sx(0.06, tz) + 0.3));
  } });
  // abgehende Leitung zu einem Gittermast hinter der Anlage und weiter in die Ferne
  const mz = Z0 + D + r.range(45, 70), mx = X + r.range(-10, 10), mz2 = mz * 1.8, mx2 = mx + r.range(-20, 20);
  const arms = [[7, 30], [5.5, 24]];
  items.push({ z: mz, f: () => {
    let s = lattice(c, mx, mz, 34, 3, arms, '#5a606a');
    let w = '';
    for (const [ax, ay] of arms) for (const sd of [-1, 1]) w += sagLine(c, [X + sd * ax * 0.8, 15, pz[1]], [mx + sd * ax, ay, mz], 2) + sagLine(c, [mx + sd * ax, ay, mz], [mx2 + sd * ax, ay, mz2], 6);
    return s + Ln(w, c.air('#3a3e46', mz, 0.9), Math.max(0.5, c.sx(0.08, mz) + 0.3), O(0.85));
  } });
  items.push({ z: mz2, f: () => lattice(c, mx2, mz2, 34, 3, arms, '#5a606a') });
  // kleines Betriebsgebäude
  const bx = X + (X > 0 ? -1 : 1) * (hw - 6), bz = Z0 + D - 7;
  items.push({ z: bz, f: () => { c.foot('Betriebsgebäude', bx, 0, bz); shadowBox(c, bx - 4, bx + 4, bz, bz + 6, 4, 0); return solid(c, bx - 4, bx + 4, 0, 4, bz, bz + 6, '#9a4a3a', { top: '#5a5a5e', face: (nm, F, w, h) => (nm === 'front' ? P(F.q(1, 0, 2, 2.1), c.air('#4a4e56', bz)) + P(F.q(3.5, 1.4, 6.5, 2.6), c.air(c.T.night ? '#ffd690' : '#2a3550', bz)) : '') }); } });
  return { items, ground, people: 1, keep: (Xp, Zp) => Zp < Z0 - 1 || Math.abs(Xp - X) > hw + 2 };
}

// ================================================================================================ Staudamm
/** Staudamm im Tal: geneigte Luftseite aus Betonblöcken, Krone mit Straße und Laternen, Überlauf mit Gischt, Fluss davor */
function damItems(c, p, pl, r) {
  const items = [], X = pl.X, Zd = pl.Z, Wd = pl.dims.w, Hd = pl.dims.h, T = c.T;
  const zc = Zd + Hd * 0.72, x0 = X - Wd / 2, x1 = X + Wd / 2;
  const conc = T.snow ? '#e4e8ec' : '#ada594';
  items.push({ z: Zd, f: () => {
    c.foot('Staumauer', X, 0, Zd);
    const face = dq([c.p(x0, 0, Zd), c.p(x1, 0, Zd), c.p(x1, Hd, zc), c.p(x0, Hd, zc)]);
    let s = P(face, c.lgu([[0, lit(c, conc, [0, 0.6, -0.8], zc)], [1, darken(lit(c, conc, [0, 0.6, -0.8], Zd), 0.12)]], 0, c.p(0, Hd, zc)[1], 0, c.p(0, 0, Zd)[1]));
    // Blockfugen: waagerecht in Höhenstufen, senkrecht entlang der Neigung
    let d = '';
    for (let y = 6; y < Hd; y += 6) { const z = Zd + (zc - Zd) * (y / Hd); d += seg(c, [x0, y, z], [x1, y, z]); }
    for (let x = x0 + 12; x < x1; x += 12) d += seg(c, [x, 0, Zd], [x, Hd, zc]);
    s += Ln(d, c.air(darken(conc, 0.3), Zd), Math.max(0.5, c.sx(0.15, Zd)), O(0.45));
    // Wasserflecken unter den Fugen
    s += P(face, c.lgu([[0, '#000', 0], [0.7, '#000', 0.08], [1, '#3a3428', 0.18]], 0, c.p(0, Hd, zc)[1], 0, c.p(0, 0, Zd)[1]));
    // Krone: Straße mit Brüstung, Laternen und Wärterhaus
    s += solid(c, x0 - 6, x1 + 6, Hd, Hd + 2.2, zc, zc + 9, '#d4cec2', { top: '#8a8a86' });
    let posts = '';
    for (let x = x0; x <= x1; x += 2) posts += rqd(c, x - 0.05, Hd + 2.2, x + 0.05, Hd + 3.2, zc);
    s += P(posts + rqd(c, x0, Hd + 3.1, x1, Hd + 3.3, zc), c.air('#5a5e66', zc));
    const hx = X + Wd * 0.28;
    s += solid(c, hx - 4, hx + 4, Hd + 2.2, Hd + 7.5, zc + 1, zc + 7, '#e8e2d4', { top: '#7a4a3a', face: (nm, F, w, h) => (nm === 'front' ? P(F.q(1.2, 1.4, 3, 3.6) + F.q(5, 1.4, 6.8, 3.6), c.air(c.T.night || c.T.lamps ? '#ffd690' : '#2a3550', zc)) : '') });
    for (let x = x0 + 10; x < x1; x += 22) {
      const a = c.p(x, Hd + 2.2, zc), b = c.p(x, Hd + 7, zc);
      s += Ln(`M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`, c.air('#3a3e46', zc), Math.max(0.6, c.sx(0.15, zc)));
      if (c.T.lamps) { s += glow({ ...c, L: 3 }, b[0], b[1], Math.max(5, c.sx(3, zc)), '#ffd890', '#fff8e0', 0.9); c.lights.push([b[0], b[1], c.p(x, 0, Zd)[1], '#ffd890']); }
    }
    // Überlauf: Rinne mit herabschießendem Wasser, Gischt am Fuß
    const sw = 7, sx0 = X - sw, sx1 = X + sw;
    s += P(dq([c.p(sx0, 0, Zd - 0.1), c.p(sx1, 0, Zd - 0.1), c.p(sx1, Hd, zc - 0.1), c.p(sx0, Hd, zc - 0.1)]), c.lgu([[0, c.air('#d8e4ea', zc)], [1, c.air('#f4f8fa', Zd)]], 0, c.p(0, Hd, zc)[1], 0, c.p(0, 0, Zd)[1]), O(0.92));
    const wr = r.fork('wasser');
    let st = '';
    for (let i = 0; i < 18; i++) { const x = sx0 + wr.range(0.3, sw * 2 - 0.3), y0 = wr.range(0, Hd * 0.8), y1 = Math.min(Hd, y0 + wr.range(4, 12)); st += seg(c, [x, y0, Zd + (zc - Zd) * (y0 / Hd) - 0.15], [x, y1, Zd + (zc - Zd) * (y1 / Hd) - 0.15]); }
    s += Ln(st, c.air('#ffffff', Zd), Math.max(0.6, c.sx(0.25, Zd)), O(0.7));
    for (let i = 0; i < 14; i++) { const q = c.p(X + wr.range(-sw * 1.6, sw * 1.6), wr.range(0, 3), Zd - wr.range(0, 4)), rr = c.sx(wr.range(1.5, 4), Zd); s += C(q[0], q[1], rr, '#ffffff', O(wr.range(0.35, 0.7))); }
    // Kalk- und Wasserschlieren unter der Krone
    const sr = r.fork('schlieren');
    let sl = '';
    for (let i = 0; i < 22; i++) { const x = x0 + sr.range(2, Wd - 2); if (Math.abs(x - X) < sw + 1) continue; const y1 = Hd - sr.range(0, 3), y0 = y1 - sr.range(6, 22); sl += seg(c, [x, y0, Zd + (zc - Zd) * (y0 / Hd) - 0.05], [x, y1, Zd + (zc - Zd) * (y1 / Hd) - 0.05]); }
    s += Ln(sl, c.air('#4a4436', Zd), Math.max(0.8, c.sx(0.9, Zd)), O(0.14));
    // Kontrollgang (Galerie) quer über die Mauer
    const yg = Hd * 0.45, zg = Zd + (zc - Zd) * 0.45;
    s += P(rqd(c, x0 + 4, yg, X - sw - 0.5, yg + 0.25, zg - 0.1) + rqd(c, X + sw + 0.5, yg, x1 - 4, yg + 0.25, zg - 0.1), c.air('#6a665c', zg), O(0.7));
    const jq = c.p(X, 1, Zd - 1), jw = c.sx(sw * 2.6, Zd);
    c.hooks.push({ t: 'jet', x: jq[0], y: jq[1], w: jw, h: c.sx(6, Zd) });
    c.shadowOn(contact(c, X, 0, Zd, Wd, 4, 0.3));
    return s;
  } });
  // Krafthaus am Mauerfuß mit Trafos, Leitung die Flanke hinauf
  const ksd = pl.x < c.W / 2 ? 1 : -1, kx = X + ksd * (7 + 14), kz = Zd - 10;
  items.push({ z: kz, f: () => {
    c.foot('Krafthaus', kx, 0, kz);
    shadowBox(c, kx - 10, kx + 10, kz, kz + 9, 9, 0, 0.35);
    let s = solid(c, kx - 10, kx + 10, 0, 9, kz, kz + 9, T.snow ? '#e0e2e4' : '#c9c2b2', { top: '#7a7a76', face: (nm, F, w, h) => (nm === 'front' ? P(F.q(1.5, 4.5, 3.5, 7.5) + F.q(5, 4.5, 7, 7.5) + F.q(8.5, 4.5, 10.5, 7.5) + F.q(12, 4.5, 14, 7.5) + F.q(15.5, 4.5, 17.5, 7.5), c.air(c.T.night || c.T.lamps ? '#ffd690' : mix('#2a3550', T.sky[2], 0.35), kz, 0.8)) + P(F.q(8.5, 0, 11.5, 3.6), c.air('#5a5e66', kz, 0.8)) : '') });
    // Auslauf unter dem Krafthaus: drei dunkle Öffnungen mit Wasserwirbeln
    for (let i = -1; i <= 1; i++) s += rq(c, kx + i * 5 - 1.6, 0, kx + i * 5 + 1.6, 1.6, kz - 0.02, c.air('#1e262c', kz, 0.8));
    // Trafos und Isolatoren vor dem Haus
    for (let i = 0; i < 2; i++) { const tx = kx + ksd * (13 + i * 5); s += solid(c, tx - 1.6, tx + 1.6, 0, 3, kz + 1, kz + 4, '#7a8088', { top: '#9aa0a8' }); for (let k = -1; k <= 1; k++) s += rq(c, tx + k * 0.9 - 0.12, 3, tx + k * 0.9 + 0.12, 4.4, kz + 0.98, c.air('#b88a5a', kz, 0.8)); }
    // Schriftzug
    s += textAt(c, kx, 8.0, kz - 0.02, 0.9, 'KRAFTWERK', c.air('#3a3e46', kz, 0.7), { ls: '.2em' });
    if (c.T.lamps) { const q = c.p(kx, 4, kz); c.lights.push([q[0], q[1], c.p(kx, 0, kz)[1], '#ffd690']); }
    return s;
  } });
  // Freileitung: Masten die Talflanke hinauf
  items.push({ z: Zd - 3, f: () => {
    let s = '', prev = null;
    const lc = c.air('#4a4e56', Zd, 0.8), lw = Math.max(0.5, c.sx(0.12, Zd));
    for (let i = 0; i < 3; i++) {
      const mx = kx + ksd * (24 + i * 18), mz = Zd - 3 - i * 2, my = 4 + i * 12, mh = 16;
      const a = c.p(mx, my, mz), b = c.p(mx, my + mh, mz), w = c.sx(3, mz);
      s += Ln(`M${n(a[0] - w * 0.5)} ${n(a[1])}L${n(b[0])} ${n(b[1])}L${n(a[0] + w * 0.5)} ${n(a[1])}M${n(b[0] - w)} ${n(b[1] + w * 0.4)}H${n(b[0] + w)}M${n(a[0] - w * 0.35)} ${n((a[1] + b[1]) / 2)}H${n(a[0] + w * 0.35)}`, lc, lw * 1.4);
      if (prev) s += Ln(`M${n(prev[0] - prev[2])} ${n(prev[1])}Q${n((prev[0] + b[0]) / 2)} ${n((prev[1] + b[1]) / 2 + w)} ${n(b[0] - w)} ${n(b[1] + w * 0.4)}M${n(prev[0] + prev[2])} ${n(prev[1])}Q${n((prev[0] + b[0]) / 2)} ${n((prev[1] + b[1]) / 2 + w)} ${n(b[0] + w)} ${n(b[1] + w * 0.4)}`, lc, lw * 0.6);
      prev = [b[0], b[1] + w * 0.4, w];
    }
    return s;
  } });
  // Ufer mit Felsblöcken und Büschen, Infotafel und Bank am Aussichtspunkt
  const ur = r.fork('ufer');
  for (let i = 0; i < 10; i++) {
    const z = Math.max(3, Zd * ur.range(0.08, 0.8)), sd = ur.sign(), bx = X + Math.sin(z * 0.08) * 3 + sd * (9 + (Zd - z) * 0.02 + ur.range(0.5, 4));
    const rad = ur.range(0.6, 1.8), bush = ur.chance(0.45), rr = ur.fork(`u${i}`);
    items.push({ z, f: () => {
      c.foot('Uferstein', bx, 0, z);
      const q = c.p(bx, 0, z), w = c.sx(rad, z);
      if (w < 0.8) return '';
      if (bush && !T.snow) return C(q[0], q[1] - w * 0.7, w, c.air(c.shade('#4f7a3c', [0, 0.4, -1]), z, 0.85)) + C(q[0] - w * 0.4, q[1] - w * 0.9, w * 0.6, c.air('#6a9a4a', z, 0.85), O(0.8));
      const k = rr.range(0.55, 0.8);
      return P(`M${n(q[0] - w)} ${n(q[1])}Q${n(q[0] - w * 0.9)} ${n(q[1] - w * k)} ${n(q[0] - w * 0.1)} ${n(q[1] - w * k * 1.05)}Q${n(q[0] + w * 0.8)} ${n(q[1] - w * k)} ${n(q[0] + w)} ${n(q[1])}z`, c.air(c.shade(T.snow ? '#dfe4ea' : '#8e887c', [0, 0.6, -1]), z, 0.85));
    } });
  }
  // Talflanken links und rechts: verdecken die Mauerenden (die Mauer bindet in den Fels ein), mit Nadelwald
  const fr = r.fork('flanken');
  for (const [zf, hk] of [[Zd - 2, 1], [Zd * 0.55, 0.8]]) {
    for (const sd of [-1, 1]) {
      const xe = X + sd * (Wd / 2 - 30 * hk), span = ((c.W / 2 + 200) * zf) / c.f + Math.abs(X) + Wd;
      const pts = [];
      for (let t = 0; t <= 1.0001; t += 0.05) pts.push([xe + sd * t * span, (Hd + 26) * hk * Math.min(1, t * 8) * (0.88 + 0.12 * Math.sin(t * 14 + fr.range(0, 6)))]);
      items.push({ z: zf, f: ((zf, sd, pts, hk) => () => {
        c.foot('Talflanke', pts[0][0], 0, zf);
        const col = T.snow ? '#e8edf2' : hk < 1 ? '#5a6e48' : '#6a7258';
        let d = dq([c.p(pts[0][0], 0, zf), ...pts.map(([x, y]) => c.p(x, y, zf)), c.p(pts[pts.length - 1][0], 0, zf)]);
        let s = P(d, c.lgu([[0, c.air(c.shade(col, [sd * -0.5, 0.5, -1]), zf, 0.9)], [1, c.air(darken(col, 0.2), zf, 0.9)]], 0, c.p(0, (Hd + 26) * hk, zf)[1], 0, c.p(0, 0, zf)[1]));
        // Fels an der Kante zum Tal
        s += P(dq([c.p(pts[0][0], 0, zf), c.p(pts[1][0], pts[1][1], zf), c.p(pts[2][0], pts[2][1] * 0.6, zf), c.p(pts[2][0], 0, zf)]), c.air(c.shade(T.snow ? '#d8dee4' : '#8a8478', [sd * -0.5, 0.3, -1]), zf, 0.9));
        // Nadelbäume auf der Flanke
        let tr = '', sn = '';
        for (let i = 0; i < 26; i++) {
          const t = fr.range(0.1, 0.95), x = xe + sd * t * span, ytop = (Hd + 26) * hk * Math.min(1, t * 8) * 0.85, y = fr.range(ytop * 0.3, ytop * 0.92);
          const q = c.p(x, y, zf - 0.2), h = c.sx(fr.range(8, 14), zf), w = h * 0.32;
          tr += `M${n(q[0])} ${n(q[1] - h)}L${n(q[0] + w)} ${n(q[1])}H${n(q[0] - w)}z`;
          // im Winter Schnee auf zwei Etagen (Kappe und Mittelstufe), Saum unregelmäßig
          if (T.snow) for (const [a, b] of [[0, 0.32], [0.45, 0.7]]) {
            const ya = q[1] - h * (1 - a), yb = q[1] - h * (1 - b), wa = w * a, wb = w * b;
            sn += `M${n(q[0] - wa)} ${n(ya)}L${n(q[0] + wa)} ${n(ya)}L${n(q[0] + wb)} ${n(yb)}L${n(q[0] + wb * 0.4)} ${n(yb - h * 0.05)}L${n(q[0])} ${n(yb + h * 0.02)}L${n(q[0] - wb * 0.5)} ${n(yb - h * 0.04)}L${n(q[0] - wb)} ${n(yb)}z`;
          }
        }
        s += P(tr, c.air(T.snow ? '#3a4a42' : '#2f4a34', zf, 0.9));
        if (sn) s += P(sn, c.air('#eef3f8', zf, 0.9));
        return s;
      })(zf, sd, pts, hk) });
    }
  }
  // Fluss vom Mauerfuß zur Kamera, spiegelt den Himmel
  const rw = (z) => 9 + (Zd - z) * 0.02;
  const zs = [];
  for (let z = Zd; z > 1.4; z /= 1.3) zs.push(z);
  zs.push(1.4);
  const wav = (z) => Math.sin(z * 0.08) * 3;
  const L = zs.map((z) => c.p(X + wav(z) - rw(z), 0, z)), Rr = zs.map((z) => c.p(X + wav(z) + rw(z), 0, z)).reverse();
  let ground = P(dq([...L, ...Rr]), c.lgu([[0, mix(T.sky[2], '#4a6a70', 0.45)], [1, mix(T.sky[T.sky.length - 1], '#2a4048', 0.5)]], 0, c.p(0, 0, Zd)[1], 0, c.H));
  ground += Ln('M' + L.map((q) => `${n(q[0])} ${n(q[1])}`).join('L') + 'M' + Rr.map((q) => `${n(q[0])} ${n(q[1])}`).join('L'), c.air('#d8d0b8', 30), 1.6, O(0.6));
  c.hooks.push({ t: 'water', y0: c.p(0, 0, Zd)[1], y1: c.H });
  // Aussichtspunkt vorn: Geländer und zwei Menschen mit Blick zur Mauer
  const vz = Math.max(4.5, (c.f * c.camY) / (c.H - c.hz - 30)), vx = X + (pl.x < c.W / 2 ? 1 : -1) * ((c.W * 0.3) * vz) / c.f;
  items.push({ z: vz, f: () => {
    let posts = '';
    for (let x = vx - 3; x <= vx + 3; x += 1.5) { c.foot('Geländerpfosten', x, 0, vz); posts += rqd(c, x - 0.04, 0, x + 0.04, 1.05, vz); }
    return P(posts + rqd(c, vx - 3, 1.0, vx + 3, 1.08, vz) + rqd(c, vx - 3, 0.55, vx + 3, 0.6, vz), c.air('#3a3e46', vz, 0.5));
  } });
  items.push({ z: vz + 0.2, f: () => {
    const bx = vx + 4.2;
    c.foot('Infotafel', bx, 0, vz + 0.2);
    let s = P(rqd(c, bx - 0.75, 0, bx - 0.68, 1.3, vz + 0.2) + rqd(c, bx + 0.68, 0, bx + 0.75, 1.3, vz + 0.2), c.air('#4a3a2a', vz, 0.5));
    s += rq(c, bx - 0.8, 1.15, bx + 0.8, 2.1, vz + 0.19, c.air('#2f5d4a', vz, 0.5));
    s += rq(c, bx - 0.7, 1.25, bx + 0.7, 2.0, vz + 0.18, c.air('#e8e2d4', vz, 0.5));
    s += textAt(c, bx, 1.78, vz + 0.17, 0.16, 'STAUSEE', '#2f5d4a');
    const m = c.p(bx, 1.45, vz + 0.17), mw = c.sx(1.1, vz);
    s += Ln(`M${n(m[0] - mw / 2)} ${n(m[1])}q${n(mw * 0.25)} ${n(-mw * 0.12)} ${n(mw * 0.5)} 0t${n(mw * 0.5)} 0`, '#3a7ab8', Math.max(0.6, c.sx(0.05, vz)));
    return s;
  } });
  const hr = r.fork('besucher');
  for (let i = 0; i < 2; i++) { const Z = vz + 0.5, Xp = vx - 1 + i * 1.3; items.push({ z: Z, f: () => standing(c, Xp, Z, hr.fork(`b${i}`), { back: true }) }); }
  return { items, ground, people: 0, keep: () => false };
}

// ================================================================================================ Hochwasser
/** Hochwasser in der Stadt: Flutwasser in Höhe Yw als Tiefenstreifen zwischen den Dingen (verdeckt Füße, Räder, Sockel),
 *  Rettungsboot, Sandsackwall, Helfer im Wasser */
function floodItems(c, p, pl, r) {
  const items = [], T = c.T, Yw = r.range(0.55, 0.8);
  const muddy = T.snow ? '#7a8088' : '#6e5e46';
  const fz = (z) => ((c.W / 2 + 80) * z) / c.f;
  const zEnd = pl.Z + 70;
  c.water = (X, Z) => Z >= 1.2 && Z <= zEnd;   // die ganze Straße steht unter Wasser
  // Streifen von fern nach nah; jeder verdeckt, was hinter seiner Vorderkante unter Wasser liegt
  const wr = r.fork('flut');
  for (let z = 1.2; z < zEnd; z *= 1.07) {
    const za = z, zb = Math.min(zEnd, z * 1.07 + 0.02), t = Math.min(1, za / 80);
    const col = mix(mix(muddy, T.sky[2], 0.15 + t * 0.45), T.sky[3], t * 0.25);
    items.push({ z: za - 0.001, f: ((za, zb, col) => () => {
      let s = P(dq([c.p(-fz(zb), Yw, zb), c.p(fz(zb), Yw, zb), c.p(fz(za), Yw, za), c.p(-fz(za), Yw, za)]), c.air(col, za, 0.6));
      if (wr() < 0.35 && c.sx(1, za) > 4) { const x = wr.range(-fz(za), fz(za)), q = c.p(x, Yw, (za + zb) / 2), w = c.sx(wr.range(1.5, 4), za); s += Ln(`M${n(q[0] - w)} ${n(q[1])}q${n(w / 2)} ${n(-w * 0.06)} ${n(w)} 0t${n(w)} 0`, lighten(col, 0.25), Math.max(0.6, w * 0.03), O(0.6)); }
      return s;
    })(za, zb, col) });
  }
  c.hooks.push({ t: 'water', y0: c.p(0, Yw, zEnd)[1], y1: c.H });
  // Rettungsboot (Schlauchboot) mit zwei Helfern in Westen, Bugwelle
  const bX = pl.X, bZ = pl.Z, dir = r.sign();
  items.push({ z: bZ - 0.01, f: () => {
    c.ship('Rettungsboot', bX - 2.3, bX + 2.3, bZ, bZ + 1.8);
    const br = r.fork('boot');
    let s = '';
    for (let i = 0; i < 2; i++) {
      const x = bX - dir * (0.4 + i * 1.5), [px, py] = c.p(x, Yw - 0.25, bZ + 0.9);
      s += figure(c, px, py, c.sx(1.75, bZ), { ...outfit(c, br, bZ, { coat: '#e85a1e' }), vest: '#f07a28', cap: '#e8e4dc', lit: c.side, step: 0.5, hands: [[-10, 56], [10, 56]] });
    }
    const a = c.p(bX - 2.3, Yw - 0.1, bZ), b = c.p(bX + 2.3, Yw + 0.55, bZ), rr = (b[1] - a[1]) * -0.5;
    s += `<rect x="${n(a[0])}" y="${n(b[1])}" width="${n(b[0] - a[0])}" height="${n(a[1] - b[1])}" rx="${n(Math.abs(rr))}" fill="${c.air(c.shade('#e85a1e', [0, 0, -1]), bZ, 0.7)}"/>`;
    s += R(a[0] + (b[0] - a[0]) * 0.1, b[1] + (a[1] - b[1]) * 0.4, (b[0] - a[0]) * 0.8, Math.max(1, (a[1] - b[1]) * 0.12), '#f4f1e8', O(0.8));
    const m = c.p(bX - dir * 2.5, Yw + 0.3, bZ), w0 = c.p(bX + dir * 2.4, Yw, bZ);
    s += P(`M${n(m[0])} ${n(m[1])}l${n(-dir * c.sx(0.6, bZ))} ${n(c.sx(0.6, bZ))}h${n(dir * c.sx(0.4, bZ))}z`, '#2a2c30');
    s += Ln(`M${n(w0[0])} ${n(w0[1])}l${n(dir * c.sx(1.4, bZ))} ${n(c.sx(0.1, bZ))}M${n(m[0])} ${n(w0[1])}l${n(-dir * c.sx(3, bZ))} ${n(c.sx(0.15, bZ))}`, '#f2efe8', Math.max(0.8, c.sx(0.1, bZ)), O(0.7));
    return s;
  } });
  // Sandsackwall vorn am Rand und ein Helfer mit Sack
  const sd = pl.x < c.W / 2 ? 1 : -1, sz = Math.max(5, (c.f * c.camY) / (c.H - c.hz - 40)), sx = ((sd > 0 ? 0.62 : 0.06) * c.W - c.cx) * sz / c.f, sx1 = sx + ((c.W * 0.32) * sz) / c.f;
  items.push({ z: sz, f: () => {
    c.foot('Sandsäcke', (sx + sx1) / 2, 0, sz);
    let s = '';
    const bw = 0.6, bh = 0.16;
    for (let j = 0; j < 6; j++) for (let x = sx + (j % 2) * bw / 2; x < sx1 - bw / 2; x += bw) {
      const q = c.p(x + bw / 2, j * bh + bh / 2, sz), rx = c.sx(bw * 0.52, sz), ry = c.sx(bh * 0.6, sz);
      s += E(q[0], q[1], rx, ry, c.air(c.shade(j % 2 ? '#c8b088' : '#bca47c', [0, 0.3, -1]), sz, 0.6)) + E(q[0], q[1] - ry * 0.3, rx * 0.8, ry * 0.4, '#fff', O(0.08));
    }
    return s;
  } });
  const hz = sz + 1.2, hx = sx1 + 1.2 * sd;
  items.push({ z: hz, f: () => worker(c, hx, hz, r.fork('helfer'), { hands: [[-6, 66], [6, 66]] }) + (() => { const q = c.p(hx, 1.17, hz); return E(q[0], q[1], c.sx(0.32, hz), c.sx(0.14, hz), c.air('#c8b088', hz, 0.6)); })() });
  return { items, people: 2 };
}

// ================================================================================================ Verzeichnis
const LOWF = { wide: 0.3, close: 0.34, low: 0.2, high: 0.45 };
export const OWN_M = {
  'handel:kran': { own: true, fam: 'wasser', dims: { w: 22, h: 62, d: 22 }, frac: 0.9, fitK: 0.74, center: true, tf: { wide: 0.32, close: 0.36, low: 0.24, high: 0.42 }, zMax: 140, pre: basin, build: (c, p, pl, r, sc) => harborItems(c, p, pl, r, sc) },
  'handel:hafen': { own: true, fam: 'wasser', dims: { w: 22, h: 62, d: 22 }, frac: 0.62, fitK: 0.8, tf: { wide: 0.3, close: 0.34, low: 0.22, high: 0.4 }, zMax: 160, pre: basin, build: (c, p, pl, r, sc) => harborItems(c, p, pl, r, sc, { second: true }) },
  'handel:container': { dims: { w: 44, h: 18, d: 30 }, frac: 1.2, fit: false, tf: LOWF, build: yardItems },
  'verkehr:flughafen': { own: true, fam: 'land', dims: { w: 40, h: 12, d: 34 }, frac: 1.5, fit: false, tf: { wide: 0.42, close: 0.46, low: 0.3, high: 0.55 },
    pre(c, p, pl) { pl.noPath = true; pl.band = [0, pl.Z + 80]; }, build: airportItems },
  'handel:lkw': { own: true, fam: 'land', dims: { w: 24, h: 4, d: 34 }, frac: 0.7, fit: false, center: true, tf: { wide: 0.42, close: 0.48, low: 0.32, high: 0.55 }, eye: { wide: 10, close: 9, low: 5, high: 18 },
    pre(c, p, pl) { pl.noPath = true; pl.band = [pl.Z - 2, pl.Z + 36]; }, build: (c, p, pl, r) => motorwayItems(c, p, pl, r, { trucks: 0.9 }) },
  'handel:frachtflug': { own: true, fam: 'land', dims: { w: 40, h: 12, d: 34 }, frac: 1.5, fit: false, tf: { wide: 0.42, close: 0.46, low: 0.3, high: 0.55 },
    pre(c, p, pl) { pl.noPath = true; pl.band = [0, pl.Z + 80]; }, build: (c, p, pl, r) => airportItems(c, p, pl, r, { cargo: true }) },
  'verkehr:autobahn': { own: true, fam: 'land', dims: { w: 24, h: 4, d: 34 }, frac: 1.5, fit: false, center: true, tf: { wide: 0.42, close: 0.48, low: 0.32, high: 0.55 },
    pre(c, p, pl) { pl.noPath = true; pl.band = [pl.Z - 2, pl.Z + 36]; }, build: motorwayItems },
  'energie:umspannwerk': { own: true, fam: 'land', dims: { w: 48, h: 16, d: 40 }, frac: 1.35, fit: false, tf: { wide: 0.36, close: 0.4, low: 0.24, high: 0.5 }, build: substationItems },
  'energie:staudamm': { own: true, fam: 'land', dims: { w: 150, h: 55, d: 50 }, frac: 1.2, fitK: 0.95, center: true, tf: { wide: 0.2, close: 0.24, low: 0.12, high: 0.3 }, zMax: 600,
    pre(c, p, pl) { pl.noPath = true; }, build: damItems },
  'wetter:hochwasser': { own: true, fam: 'stadt', dims: { w: 5, h: 2, d: 3 }, frac: 0.75, fit: false, tf: { wide: 0.45, close: 0.5, low: 0.35, high: 0.55 }, build: floodItems },
};

// Bausteine für die Außenszenen (szenen.js)
export { quayCrane, freighter, boxStack, endStack, yard, BOX };
