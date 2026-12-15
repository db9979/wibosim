// Bewegtbild (film.js): Menschen, die im Film quer durchs Bild gehen, im Profil mit echtem Schrittzyklus. Die Figur
// ist 100 Einheiten groß (Fuß 0, Scheitel 100) wie in koerper.js; x zeigt in Gehrichtung. Ein Doppelschritt (stride)
// besteht aus Standphase (60 %: Ferse setzt auf, Fuß rollt ab, Zehen drücken ab) und Schwungphase (40 %: Knie
// gebeugt, Fuß über dem Boden nach vorn); das Becken hebt sich in der Mitte der Standphase und senkt sich, wenn beide
// Füße am Boden sind; die Arme schwingen gegengleich, der vordere Ellbogen ist stärker gebeugt.
// Je Doppelschritt entstehen n Bilder (Posen). Der Film rückt die Figur mit jedem Bild um genau stride / n weiter
// (gestufte Bewegung, film.js): Der Fuß am Boden steht dann in der Welt still – kein Rutschen der Füße.
import { lighten, darken, n, P, E, Ln, O } from './kit.js';
import { contact, castBox } from './core.js';
import { headStyle, SKIN3, HAIR3 } from './kopf.js';

/** Stellschrauben des Gangs (Einheiten der Figur) */
export const GANG = {
  stance: 0.6,      // Anteil der Standphase am Doppelschritt
  heel: 0.08,       // Ferse rollt ab (bis hier)
  toe: 0.45,        // ab hier hebt sich die Ferse (Abdruck über die Zehen)
  xsMax: 17.5,      // halbe Fußspanne der Standphase höchstens (Bein bleibt im Rahmen seiner Länge)
  thigh: 26.5, shin: 25.5,
  hip: 54,          // Hüftgelenk (Mitte); das Standbein ist in der Mitte der Standphase fast gestreckt
  heelUp: 35,       // Fußneigung beim Abdruck (Grad)
  toeUp: 12,        // Zehen beim Aufsetzen angehoben (Grad)
};
const D2R = Math.PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => t * t * (3 - 2 * t);
/** Doppelschritt (Einheiten) zu einer halben Fußspanne xs der Standphase und umgekehrt */
export const strideOf = (xs) => (2 * xs) / GANG.stance;
export const maxStride = () => strideOf(GANG.xsMax);

/** Fuß (Knöchel A, Neigung th in Grad, Ferse und Spitze der Sohle) aus Knöchel und Neigung */
function footAt(A, th) {
  const t = th * D2R, d = [Math.cos(t), -Math.sin(t)], nv = [Math.sin(t), Math.cos(t)];
  return { A, th, heel: [A[0] - 3 * d[0] - 3.5 * nv[0], A[1] - 3 * d[1] - 3.5 * nv[1]], toe: [A[0] + 11 * d[0] - 3.5 * nv[0], A[1] + 11 * d[1] - 3.5 * nv[1]], d, nv };
}
/** Knöchel aus der Ferse bzw. aus der Spitze (Sohle bei y 0,5) bei Neigung th */
const fromHeel = (hx, th) => { const t = th * D2R; return [hx + 3 * Math.cos(t) + 3.5 * Math.sin(t), 0.5 - 3 * Math.sin(t) + 3.5 * Math.cos(t)]; };
const fromToe = (tx, th) => { const t = th * D2R; return [tx - 11 * Math.cos(t) + 3.5 * Math.sin(t), 0.5 + 11 * Math.sin(t) + 3.5 * Math.cos(t)]; };

/** Lage eines Fußes zur Phase p (0…1 seines eigenen Zyklus), halbe Spanne xs */
function footPhase(p, xs) {
  const S = GANG.stance;
  p = ((p % 1) + 1) % 1;
  const heelX = (q) => xs * (1 - (2 * q) / S);
  if (p < S) {
    if (p < GANG.heel) {
      // Ferse setzt auf, Zehen kommen herunter (Drehung um die Ferse)
      const th = -GANG.toeUp * (1 - p / GANG.heel);
      return footAt(fromHeel(heelX(p), th), th);
    }
    if (p < GANG.toe) return footAt([heelX(p) + 3, 4], 0);
    // Abdruck: die Spitze bleibt stehen, die Ferse hebt sich
    const q = (p - GANG.toe) / (S - GANG.toe), th = GANG.heelUp * q * q;
    return footAt(fromToe(heelX(p) + 14, th), th);
  }
  // Schwungphase: vom Abdruck (hinten, Ferse oben) zum Aufsetzen (vorn, Zehen oben)
  const s = (p - S) / (1 - S);
  const a = footPhase(S - 1e-6, xs).A, b = fromHeel(xs, -GANG.toeUp);
  const th = GANG.heelUp * (1 - s) ** 1.6 - GANG.toeUp * s * s;
  const x = a[0] + (b[0] - a[0]) * smooth(s), y = a[1] + (b[1] - a[1]) * s + 4.2 * Math.sin(Math.PI * Math.min(1, s * 1.15)) * (1 - s * 0.35);
  return footAt([x, y], th);
}

/** Knie zu Hüfte H und Knöchel A (Knie zeigt nach vorn, +x) */
function knee(H, A) {
  const a = GANG.thigh, b = GANG.shin, dx = A[0] - H[0], dy = A[1] - H[1];
  let d = Math.hypot(dx, dy);
  const ux = dx / d, uy = dy / d;
  d = Math.min(d, a + b - 0.01);
  const t = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - t * t));
  const m = [H[0] + ux * t, H[1] + uy * t], k1 = [m[0] - uy * h, m[1] + ux * h], k2 = [m[0] + uy * h, m[1] - ux * h];
  return k1[0] > k2[0] ? k1 : k2;
}

/**
 * Gelenke zur Phase φ (0…1; 0 = vorderes, nahes Bein setzt mit der Ferse auf). stride: Doppelschritt in Einheiten.
 * Liefert Becken, Beine (nah, fern), Schultern und Arme (nah, fern), Hebung des Oberkörpers.
 */
export function gaitPose(phi, stride) {
  const xs = clamp((stride * GANG.stance) / 2, 4, GANG.xsMax);
  // Becken: am höchsten in der Mitte der Standphase eines Beins (φ = 0,3 und 0,8), am tiefsten im Doppelstand
  const bob = 1.4 * Math.cos(4 * Math.PI * (phi - 0.3)) - 0.3;
  const H = [0, GANG.hip + bob];
  const legs = [0, 0.5].map((o) => {
    const f = footPhase(phi + o, xs);
    // reicht das Bein nicht bis zum Knöchel, rückt der Fuß zur Hüfte (das Becken bleibt ruhig)
    const dx = f.A[0] - H[0], dy = f.A[1] - H[1], L = Math.hypot(dx, dy), mx = GANG.thigh + GANG.shin - 0.05;
    const A = L > mx ? [H[0] + (dx * mx) / L, H[1] + (dy * mx) / L] : f.A;
    const ff = A === f.A ? f : footAt(A, f.th);
    return { H, K: knee(H, A), ...ff };
  });
  const arms = [1, -1].map((sg) => {
    // nahes Bein vorn (φ = 0) → naher Arm hinten
    const al = -sg * 21 * Math.cos(2 * Math.PI * phi), be = 9 + 24 * Math.max(0, al / 21);
    const S = [-0.6, 81 + bob], a = al * D2R, b = (al + be) * D2R;
    const E1 = [S[0] + 19 * Math.sin(a), S[1] - 19 * Math.cos(a)], Wr = [E1[0] + 16.5 * Math.sin(b), E1[1] - 16.5 * Math.cos(b)];
    return { S, E: E1, W: Wr, ang: al + be };
  });
  return { H, legs, arms, bob };
}

const r2 = (v) => Math.round(v * 100) / 100;
const COATS = ['#3b4a6b', '#8c3b3b', '#c79a48', '#4f6d4f', '#6b4f7a', '#2f2f35', '#b56d4a', '#5d7f9a', '#d8cfc0', '#8a8f96', '#2d5d8c', '#7a3b5e'];
const PANTS = ['#2e3440', '#3a3d44', '#4a4038', '#26303c', '#55504a', '#2b2b30', '#5a6470'];

/**
 * Gehende Figur in der Welt bei (X, Z) auf dem Boden Y (Profil, Blick in Richtung dir), Größe hm (m). o: { dir, hm,
 * stride (m je Doppelschritt), n (Bilder je Doppelschritt), umbrella (Farbe), coat, pants }. Liefert { frames (n
 * Zeichenaufträge), box (Bildrechteck aller Posen samt Schatten), h (px), stride (px) } oder null (zu klein).
 */
export function walker(c, X, Z, r, o = {}) {
  const Y = o.Y ?? c.ground(X, Z);
  const hm = o.hm ?? r.range(1.62, 1.86), dir = o.dir ?? 1;
  const [x0, y0] = c.p(X, Y, Z), h = c.sx(hm, Z), s = h / 100;
  if (h < 12) return null;
  const strideU = ((o.stride ?? 1.2) / hm) * 100, nF = o.n ?? 16;
  const col = (v, k = 0.8) => c.air(v, Z, k);
  // look: Kleidung, Haut und Haar einer Figur des stehenden Bildes (sie geht im Film), sonst eigener Zufall
  const lk = o.look ?? {};
  const coat = lk.coat ?? col(c.shade(o.coat ?? r.pick([...COATS, c.pal.a1]), [0, 0, -1], 0.9));
  const pants = lk.pants ?? col(o.pants ?? r.pick(PANTS)), shoes = col(r.pick(['#1e1a18', '#2a2420', '#3a2e26', '#1a1c20']), 0.6);
  const skin = lk.skin ?? r.pick(SKIN3), hk = headStyle(`${n(x0)}|${n(y0)}|${skin}|gang`);
  const hair = lk.hair ?? (hk.grey ? '#b8b4ac' : r.pick(HAIR3));
  const kind = r.weighted([['jacke', 4], ['mantel', 2], ['pulli', 1.5]]);
  const umb = o.umbrella ? col(o.umbrella, 0.75) : null;
  const lit = (c.side ?? 1) * dir;   // Licht von vorn (+1) oder von hinten (−1) im Profil
  const X2 = (u) => x0 + dir * u * s, Y2 = (v) => y0 - v * s;
  const pt = (q) => `${n(X2(q[0]))} ${n(Y2(q[1]))}`;
  const cap = (a, ra, b, rb) => {
    const ax = X2(a[0]), ay = Y2(a[1]), bx = X2(b[0]), by = Y2(b[1]), dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 0.01, nx = -dy / L, ny = dx / L;
    const r1 = ra * s, r2 = rb * s;
    return `M${n(ax + nx * r1)} ${n(ay + ny * r1)}L${n(bx + nx * r2)} ${n(by + ny * r2)}A${n(r2)} ${n(r2)} 0 0 0 ${n(bx - nx * r2)} ${n(by - ny * r2)}L${n(ax - nx * r1)} ${n(ay - ny * r1)}A${n(r1)} ${n(r1)} 0 0 0 ${n(ax + nx * r1)} ${n(ay + ny * r1)}z`;
  };
  const poly = (pts) => `M${pts.map(pt).join('L')}z`;
  const far = (v) => darken(v, 0.2);
  const tg = (base) => c.lg(lit > 0 ? [[0, darken(base, 0.16)], [0.55, base], [1, lighten(base, 0.1)]] : [[0, lighten(base, 0.1)], [0.45, base], [1, darken(base, 0.16)]], dir > 0 ? 0 : 1, 0, dir > 0 ? 1 : 0, 0);
  const hem = kind === 'mantel' ? 31 : 47;
  const shoe = (f, cl) => P(poly([f.heel, f.toe, [f.toe[0] + f.nv[0] * 2.1, f.toe[1] + f.nv[1] * 2.1], [f.A[0] + f.d[0] * 4.5 + f.nv[0] * 1.6, f.A[1] + f.d[1] * 4.5 + f.nv[1] * 1.6], [f.A[0] + f.d[0] * 1.2 + f.nv[0] * 2.4, f.A[1] + f.d[1] * 1.2 + f.nv[1] * 2.4], [f.A[0] - f.d[0] * 2.4 + f.nv[0] * 2, f.A[1] - f.d[1] * 2.4 + f.nv[1] * 2], [f.heel[0] + f.nv[0] * 2.6, f.heel[1] + f.nv[1] * 2.6]]), cl);
  const leg = (L, cp, cs) => P(cap(L.H, 5.4, L.K, 3.9) + cap(L.K, 3.8, L.A, 2.6), cp) + shoe(L, cs);
  const arm = (a, cl, hand, umbArm) => {
    let t = P(cap(a.S, 3.3, a.E, 2.8) + cap(a.E, 2.7, a.W, 2.15), cl);
    const hx = a.W[0] + Math.sin(a.ang * D2R) * 1.6, hy = a.W[1] - Math.cos(a.ang * D2R) * 1.6;
    if (!umbArm) t += E(X2(hx), Y2(hy), 1.9 * s, 2.3 * s, hand);
    return t;
  };
  // Rumpf im Profil (x vorn): Rücken, Gesäß, Saum, Bauch, Brust, Hals; leicht vorgebeugt
  const torso = (bob) => {
    const lean = (q) => [q[0] + (q[1] - 50) * 0.06, q[1] + bob];
    const fl = kind === 'mantel' ? 1.6 : 0;
    const pts = [[-3, 87.5], [-6.1, 83], [-6.3, 76], [-5.4, 66], [-5.2, 60], [-6.5, 54], [-6.7 - fl, hem + 2], [-6.8 - fl, hem], [6 + fl, hem], [6.1 + fl * 0.6, hem + 3], [5.4, 55], [5.5, 62], [6.6 + (hk.fem ? 0.8 : 0), 70], [6.3, 77], [5.2, 82], [2.8, 86.5]].map(lean);
    let t = P(`M${pt(pts[0])}C${pt(pts[1])} ${pt(pts[2])} ${pt(pts[3])}L${pts.slice(4, 8).map(pt).join('L')}L${pt(pts[8])}L${pt(pts[9])}C${pt(pts[10])} ${pt(pts[11])} ${pt(pts[12])}C${pt(pts[13])} ${pt(pts[14])} ${pt(pts[15])}z`, tg(coat));
    if (h > 60) {
      // Kragen und Gürtellinie bzw. Taschenklappe als feine Linien
      t += Ln(`M${pt(lean([-2.6, 86.8]))}Q${pt(lean([0, 83.6]))} ${pt(lean([2.9, 86]))}`, darken(coat, 0.3), Math.max(0.5, 0.7 * s));
      if (kind !== 'pulli') t += Ln(`M${pt(lean([0.6, 58]))}L${pt(lean([4.4, 58]))}`, darken(coat, 0.3), Math.max(0.4, 0.6 * s), O(0.7));
    }
    return t;
  };
  const head = (bob) => {
    const q = (u, v) => [u, v + bob];
    let t = P(poly([q(-1.9, 84.5), q(2.3, 84.5), q(2.6, 89), q(-1.6, 89.5)]), darken(skin, 0.12));
    // Schädel und Gesicht im Profil: Hinterkopf, Scheitel, Stirn, Nase, Mund, Kinn, Kiefer
    const fp = [q(1.4, 87.2), q(-3.2, 88.6), q(-5.2, 92.6), q(-4.6, 97.6), q(-1, 100.4), q(3.4, 100), q(5.6, 97.6), q(6.1, 95), q(6.3, 93.9), q(7.8, 91.9), q(6.5, 91.3), q(6.6, 90.1), q(6.3, 89.6), q(6.2, 88.4), q(5, 87.4), q(3, 87.3)];
    t += P(`M${pt(fp[0])}Q${pt(fp[1])} ${pt(fp[2])}Q${pt(fp[3])} ${pt(fp[4])}Q${pt(fp[5])} ${pt(fp[6])}L${fp.slice(7).map(pt).join('L')}z`, skin);
    if (h > 40) {
      t += E(X2(0), Y2(92.6 + bob), 1.2 * s, 1.8 * s, darken(skin, 0.14));
      t += E(X2(4.7), Y2(94.3 + bob), 0.55 * s, 0.45 * s, '#2a2220');
      if (lit < 0) t += P(poly([q(5.6, 97.6), q(6.1, 95), q(6.3, 93.9), q(7.8, 91.9), q(6.5, 91.3), q(6.6, 90.1), q(6.2, 88.4), q(5, 87.4), q(4.4, 90), q(4.6, 95)]), '#000', O(0.12));
    }
    // Haar nach Frisur
    const st = hk.style;
    let hp;
    if (st === 'glatze') hp = [q(-5, 95), q(-4.9, 92.4), q(-3.4, 89.6), q(-2.2, 90.3), q(-3.2, 93.8)];
    else if (st === 'lang' || st === 'schulter' || st === 'zopf') hp = [q(5.8, 97.2), q(4.4, 99.8), q(0.4, 101), q(-4.2, 99), q(-5.8, 94.5), q(-6.2, st === 'schulter' ? 85.5 : 80.5), q(-4.6, st === 'schulter' ? 84.6 : 79.8), q(-3.6, 87.5), q(-1.4, 90.6), q(0.6, 94.6), q(3.6, 96.8)];
    else if (st === 'dutt') hp = [q(5.8, 97.2), q(4.4, 99.8), q(0.4, 101), q(-3.4, 100.6), q(-6.6, 100.4), q(-7, 97.4), q(-5.2, 96.6), q(-5.2, 92.2), q(-3.6, 89), q(-2, 90.4), q(0.4, 95), q(3.6, 96.8)];
    else if (st === 'locken') hp = [q(6, 97.4), q(4.6, 100.8), q(0.4, 102), q(-4.6, 100), q(-6.4, 95), q(-5.6, 89.4), q(-3.4, 88.6), q(-1.6, 91.4), q(0.6, 95.4), q(3.8, 97.2)];
    else hp = [q(5.8, 97.2), q(4.4, 99.9), q(0.4, 100.9), q(-4.2, 99), q(-5.5, 94.6), q(-4.6, 89.8), q(-3, 89.2), q(-1.6, 91.6), q(0.4, 95.2), q(3.6, 96.9)];
    t += P(`M${hp.map(pt).join('L')}z`, hair, ' stroke-linejoin="round" stroke="' + hair + '" stroke-width="' + n(0.9 * s) + '"');
    return t;
  };
  // Schirm (Regen): die nahe Hand hält den Stock vor der Brust, das Dach über dem Kopf
  const umbrella = (bob) => {
    if (!umb) return '';
    const hx = 9.5, hy = 66 + bob, top = 121 + bob, R0 = 23;
    let t = Ln(`M${pt([hx, hy])}L${pt([hx - 1.2, top])}`, '#2a2522', Math.max(0.6, 1.2 * s));
    const cx = hx - 1.2;
    t += P(`M${pt([cx - R0, top - 6])}Q${pt([cx - R0 * 0.85, top + 9])} ${pt([cx, top + 10])}Q${pt([cx + R0 * 0.85, top + 9])} ${pt([cx + R0, top - 6])}Q${pt([cx + R0 * 0.5, top - 3.6])} ${pt([cx, top - 5.4])}Q${pt([cx - R0 * 0.5, top - 3.6])} ${pt([cx - R0, top - 6])}z`, umb);
    if (h > 50) t += Ln(`M${pt([cx - R0 * 0.45, top - 4.5])}Q${pt([cx - R0 * 0.3, top + 5])} ${pt([cx, top + 10])}M${pt([cx + R0 * 0.45, top - 4.5])}Q${pt([cx + R0 * 0.3, top + 5])} ${pt([cx, top + 10])}`, darken(umb, 0.3), Math.max(0.5, 0.7 * s));
    return t;
  };
  const umbArm = (bob) => ({ S: [-0.6, 81 + bob], E: [3.2, 63.5 + bob], W: [9.5, 67 + bob], ang: 70 });
  const frame = (j) => () => {
    const g = gaitPose(j / nF, strideU), [Ln0, Lf] = g.legs, [An, Af] = g.arms;
    let t = arm(Af, far(coat), far(skin), false) + leg(Lf, far(pants), far(shoes));
    t += torso(g.bob);
    // Saum über dem nahen Oberschenkel (Mantel deckt die Beine bis zum Knie)
    t += leg(Ln0, pants, shoes);
    if (kind === 'mantel') t += P(cap([Ln0.H[0] + 0.5, g.H[1] - 1], 5.6, [(Ln0.H[0] + Ln0.K[0]) / 2 + 0.6, Math.max(hem + 2, (Ln0.H[1] + Ln0.K[1]) / 2)], 5.2), tg(coat));
    t += head(g.bob);
    t += umb ? arm(umbArm(g.bob), coat, skin, true) + P(cap([9.5, 67 + g.bob], 1.9, [9.5, 69 + g.bob], 1.9), skin) + umbrella(g.bob) : arm(An, coat, skin, false);
    return t;
  };
  const frames = Array.from({ length: nF }, (_, j) => frame(j));
  // Schatten (gleich für alle Posen): Kontakt unter den Füßen, Schlagschatten der Figur
  const shadow = () => contact(c, X, Y, Z, 0.9, 0.5, 0.36) + castBox(c, X - 0.25, X + 0.25, Z - 0.15, Z + 0.15, hm, Y);
  // Rechteck aller Posen samt Schatten (großzügig: Schritt, Armschwung, Schirm)
  const sv = c.shadowV ?? [0, 0], tip = c.shA ? c.p(X + sv[0] * hm, Y, Math.max(1.2, Z + sv[1] * hm)) : [x0, y0];
  // lange Schatten (Morgen, Abend) höchstens 1,5 Körperhöhen weit: dort läuft der Schatten weich aus (fade)
  const lim = 1.5 * h, bx = [x0 - 0.62 * h, y0 - (umb ? 1.36 : 1.07) * h, x0 + 0.62 * h, y0 + 0.08 * h];
  const box = [Math.max(x0 - lim, Math.min(bx[0], tip[0] - 0.2 * h)), Math.min(bx[1], tip[1] - 0.1 * h), Math.min(x0 + lim, Math.max(bx[2], tip[0] + 0.2 * h)), Math.min(y0 + 0.5 * h, Math.max(bx[3], tip[1] + 0.1 * h))];
  const fade = [tip[0] - 0.2 * h < box[0] ? r2(0.3 * h) : 0, tip[0] + 0.2 * h > box[2] ? r2(0.3 * h) : 0, tip[1] + 0.1 * h > box[3] ? r2(0.15 * h) : 0];
  return { frames, shadow, box, fade, h, foot: [x0, y0], strideM: ((strideU / 100) * hm), hm, Y };
}
