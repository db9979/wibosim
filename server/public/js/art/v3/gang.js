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
  const xs = clamp((stride * GANG.stance) / 2, 4, GANG.xsMax), amp = xs / GANG.xsMax;
  // Becken: am höchsten in der Mitte der Standphase eines Beins (φ = 0,3 und 0,8), am tiefsten im Doppelstand
  const bob = 1.4 * amp * Math.cos(4 * Math.PI * (phi - 0.3)) - 0.3;
  // Becken dreht sich mit dem Schritt (das vordere Hüftgelenk geht mit nach vorn), die Schultern drehen gegengleich
  const rot = Math.cos(2 * Math.PI * phi) * 1.3 * amp;
  const legs = [0, 0.5].map((o, i) => {
    const H = [(i ? -rot : rot), GANG.hip + bob];
    const f = footPhase(phi + o, xs);
    // reicht das Bein nicht bis zum Knöchel, rückt der Fuß zur Hüfte (das Becken bleibt ruhig)
    const dx = f.A[0] - H[0], dy = f.A[1] - H[1], L = Math.hypot(dx, dy), mx = GANG.thigh + GANG.shin - 0.05;
    const A = L > mx ? [H[0] + (dx * mx) / L, H[1] + (dy * mx) / L] : f.A;
    const ff = A === f.A ? f : footAt(A, f.th);
    return { H, K: knee(H, A), ...ff };
  });
  const arms = [1, -1].map((sg) => {
    // nahes Bein vorn (φ = 0) → naher Arm hinten; der Unterarm schwingt etwas nach (Phase später)
    const al = -sg * 19 * amp * Math.cos(2 * Math.PI * phi) - 2, al2 = -sg * 19 * amp * Math.cos(2 * Math.PI * (phi - 0.06)) - 2;
    const be = 10 + 26 * Math.max(0, al2 / 19);
    const S = [-0.6 - sg * rot * 0.55, 81 + bob * 0.9], a = al * D2R, b = (al + be) * D2R;
    const E1 = [S[0] + 19 * Math.sin(a), S[1] - 19 * Math.cos(a)], Wr = [E1[0] + 16.5 * Math.sin(b), E1[1] - 16.5 * Math.cos(b)];
    return { S, E: E1, W: Wr, ang: al + be };
  });
  // Kopf bleibt ruhiger als die Schultern (Blick hält die Höhe)
  return { H: legs[0].H, legs, arms, bob, hb: bob * 0.7, lean: 0.4 * Math.sin(4 * Math.PI * (phi - 0.05)) };
}

const r2 = (v) => Math.round(v * 100) / 100;
const COATS = ['#3b4a6b', '#8c3b3b', '#c79a48', '#4f6d4f', '#6b4f7a', '#2f2f35', '#b56d4a', '#5d7f9a', '#d8cfc0', '#8a8f96', '#2d5d8c', '#7a3b5e'];
const PANTS = ['#2e3440', '#3a3d44', '#4a4038', '#26303c', '#55504a', '#2b2b30', '#5a6470'];
const SHOES = [['#1e1a18', '#141210'], ['#2a2420', '#1a1614'], ['#3a2e26', '#201a16'], ['#1a1c20', '#e8e6e0'], ['#5a3a26', '#2a1e16'], ['#e8e6e0', '#f4f2ee'], ['#2f3a4e', '#e8e6e0']];

/** geschlossener glatter Umriss durch Punkte (quadratische Kurven über die Mitten); pt: Punkt → "x y" */
function smoothClosed(pts, pt) {
  const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], N = pts.length;
  let d = `M${pt(m(pts[N - 1], pts[0]))}`;
  for (let i = 0; i < N; i++) d += `Q${pt(pts[i])} ${pt(m(pts[i], pts[(i + 1) % N]))}`;
  return `${d}z`;
}

/**
 * Zeichenhilfen für eine Figur im Profil bei Bildpunkt (x0, y0), Maßstab s (px je Einheit), Blick in Richtung dir:
 * Kleidung, Schuhe, Hände, Kopf mit Frisur, Schirm. Gemeinsam für Gehende (walker) und Radfahrer (rider).
 */
function profileKit(c, x0, y0, s, Z, r, o) {
  const dir = o.dir ?? 1, h = 100 * s;
  const col = (v, k = 0.8) => c.air(v, Z, k);
  // look: Kleidung, Haut und Haar einer Figur des stehenden Bildes (sie geht im Film), sonst eigener Zufall
  const lk = o.look ?? {};
  const coat = lk.coat ?? col(c.shade(o.coat ?? r.pick([...COATS, c.pal.a1]), [0, 0, -1], 0.9));
  const pants = lk.pants ?? col(o.pants ?? r.pick(PANTS));
  const sh = r.pick(SHOES), shoes = col(sh[0], 0.6), sole = col(sh[1], 0.6);
  const skin = lk.skin ?? r.pick(SKIN3), hk = headStyle(`${n(x0)}|${n(y0)}|${skin}|gang`);
  const hair = lk.hair ?? (hk.grey ? '#b8b4ac' : r.pick(HAIR3));
  const kind = o.kind ?? r.weighted([['jacke', 4], ['mantel', 2], ['pulli', 1.5]]);
  const umb = o.umbrella ? col(o.umbrella, 0.75) : null;
  const helmet = o.cap ? col(o.cap, 0.75) : null;
  const lit = (c.side ?? 1) * dir;   // Licht von vorn (+1) oder von hinten (−1) im Profil
  const X2 = (u) => x0 + dir * u * s, Y2 = (v) => y0 - v * s;
  const pt = (q) => `${n(X2(q[0]))} ${n(Y2(q[1]))}`;
  const cap = (a, ra, b, rb) => {
    const ax = X2(a[0]), ay = Y2(a[1]), bx = X2(b[0]), by = Y2(b[1]), dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 0.01, nx = -dy / L, ny = dx / L;
    const q1 = ra * s, q2 = rb * s;
    return `M${n(ax + nx * q1)} ${n(ay + ny * q1)}L${n(bx + nx * q2)} ${n(by + ny * q2)}A${n(q2)} ${n(q2)} 0 0 0 ${n(bx - nx * q2)} ${n(by - ny * q2)}L${n(ax - nx * q1)} ${n(ay - ny * q1)}A${n(q1)} ${n(q1)} 0 0 0 ${n(ax + nx * q1)} ${n(ay + ny * q1)}z`;
  };
  const poly = (pts) => `M${pts.map(pt).join('L')}z`;
  const far = (v) => darken(v, 0.2);
  const tg = (base) => c.lg(lit > 0 ? [[0, darken(base, 0.16)], [0.55, base], [1, lighten(base, 0.1)]] : [[0, lighten(base, 0.1)], [0.45, base], [1, darken(base, 0.16)]], dir > 0 ? 0 : 1, 0, dir > 0 ? 1 : 0, 0);
  const hem = kind === 'mantel' ? 31 : 47;
  const lw = (k) => Math.max(0.4, k * s);
  // Schuh in Fußkoordinaten (u entlang der Sohle nach vorn, w nach oben; Knöchel bei 0, 0): Sohle mit Absatz und
  // Spitze, Oberleder mit Ferse, Rist und Kappe, Glanzkante auf dem Rist
  const shoe = (f, cl, sl) => {
    const Q = (u, w) => [f.A[0] + u * f.d[0] + w * f.nv[0], f.A[1] + u * f.d[1] + w * f.nv[1]];
    let t = P(`M${pt(Q(-3.6, -2.4))}L${pt(Q(-3.5, -3.7))}L${pt(Q(10.4, -3.7))}Q${pt(Q(12, -3.6))} ${pt(Q(11.9, -2.5))}z`, sl);
    t += P(`M${pt(Q(-3.5, -2.5))}C${pt(Q(-4, -0.6))} ${pt(Q(-3.6, 1.2))} ${pt(Q(-2.4, 2.2))}L${pt(Q(1.6, 2.4))}C${pt(Q(3.4, 1.6))} ${pt(Q(6.6, 0.4))} ${pt(Q(9, -0.5))}C${pt(Q(11.6, -1.2))} ${pt(Q(12.2, -2.2))} ${pt(Q(11.4, -2.6))}z`, cl);
    if (h > 90) t += Ln(`M${pt(Q(2.4, 1.7))}C${pt(Q(5, 0.8))} ${pt(Q(7.6, -0.1))} ${pt(Q(10.4, -0.9))}`, lighten(cl, 0.35), lw(0.45), O(0.7));
    if (h > 220) t += Ln(`M${pt(Q(-3.5, -2.45))}L${pt(Q(11.6, -2.45))}`, darken(sl, 0.3), lw(0.25), O(0.6));
    return t;
  };
  // Hosenbein: Oberschenkel, Unterschenkel, Saum über dem Schuh (deckt den Knöchel)
  const leg = (L, cp, cs, cl) => {
    const A = L.A, nv = L.nv, hemP = [A[0] + nv[0] * 0.4 - L.d[0] * 0.6, A[1] + nv[1] * 0.4 - L.d[1] * 0.6];
    let t = shoe(L, cs, cl);
    t += P(cap(L.H, 5.4, L.K, 3.9) + cap(L.K, 3.8, hemP, 3.2), cp);
    if (h > 120) t += Ln(`M${pt([L.K[0] + 1.2, L.K[1] + 2.5])}Q${pt([L.K[0] + 2.6, L.K[1]])} ${pt([L.K[0] + 0.8, L.K[1] - 3])}`, darken(cp, 0.35), lw(0.5), O(0.55));
    return t;
  };
  // Hand: Handteller entlang des Unterarms, Daumen nach vorn
  const hand = (a, cl) => {
    const ux = Math.sin(a.ang * D2R), uy = -Math.cos(a.ang * D2R), W = a.W, tip = [W[0] + ux * 4.2, W[1] + uy * 4.2];
    let t = P(cap([W[0] + ux * 0.4, W[1] + uy * 0.4], 1.75, tip, 1.35), cl);
    if (h > 60) t += P(cap([W[0] + ux * 1 + 1.2, W[1] + uy * 1], 0.75, [W[0] + ux * 2.6 + 1.9, W[1] + uy * 2.6], 0.6), darken(cl, 0.06));
    return t;
  };
  const arm = (a, cl, hc, noHand) => {
    let t = P(cap(a.S, 3.4, a.E, 2.8) + cap(a.E, 2.75, a.W, 2.2), cl);
    if (h > 120) t += Ln(`M${pt([a.W[0] - 2.1, a.W[1] + 0.9])}L${pt([a.W[0] + 2.1, a.W[1] - 0.6])}`, darken(cl, 0.28), lw(0.45), O(0.6));
    if (!noHand) t += hand(a, hc);
    return t;
  };
  // Rumpf im Profil (x vorn): Rücken, Gesäß, Saum, Bauch, Brust, Hals; leicht vorgebeugt; tilt: Neigung um die Hüfte
  const torso = (bob, tilt = 0) => {
    const ca = Math.cos(tilt * D2R), sa = Math.sin(tilt * D2R);
    const lean = (q) => { const u = q[0] + (q[1] - 50) * 0.06, v = q[1] - 54; return [u * ca + v * sa, 54 + v * ca - u * sa + bob]; };
    const fl = kind === 'mantel' ? 1.6 : 0;
    const pts = [[-3, 87.5], [-6.1, 83], [-6.3, 76], [-5.4, 66], [-5.2, 60], [-6.5, 54], [-6.7 - fl, hem + 2], [-6.8 - fl, hem], [6 + fl, hem], [6.1 + fl * 0.6, hem + 3], [5.4, 55], [5.5, 62], [6.6 + (hk.fem ? 0.8 : 0), 70], [6.3, 77], [5.2, 82], [2.8, 86.5]].map(lean);
    let t = P(`M${pt(pts[0])}C${pt(pts[1])} ${pt(pts[2])} ${pt(pts[3])}L${pts.slice(4, 8).map(pt).join('L')}L${pt(pts[8])}L${pt(pts[9])}C${pt(pts[10])} ${pt(pts[11])} ${pt(pts[12])}C${pt(pts[13])} ${pt(pts[14])} ${pt(pts[15])}z`, tg(coat));
    if (h > 60) {
      // Kragen und Gürtellinie bzw. Taschenklappe als feine Linien, Naht am Rücken, Reißverschluss vorn
      t += Ln(`M${pt(lean([-2.6, 86.8]))}Q${pt(lean([0, 83.6]))} ${pt(lean([2.9, 86]))}`, darken(coat, 0.3), lw(0.7));
      if (kind !== 'pulli') t += Ln(`M${pt(lean([0.6, 58]))}L${pt(lean([4.4, 58]))}`, darken(coat, 0.3), lw(0.6), O(0.7));
      if (h > 150) t += Ln(`M${pt(lean([5.6, 80]))}C${pt(lean([6.4, 72]))} ${pt(lean([5.6, 62]))} ${pt(lean([5.9, hem + 1]))}`, darken(coat, 0.22), lw(0.4), O(0.6));
      if (h > 150 && kind === 'mantel') t += Ln(`M${pt(lean([-1, 66]))}L${pt(lean([-1.6, hem + 1]))}`, darken(coat, 0.25), lw(0.4), O(0.5));
    }
    return t;
  };
  // Kopf im Profil: Hals, Schädel und Gesicht (Stirn, Nase, Mund, Kinn), Frisur mit Volumen, Ohr, Auge, Braue
  const head = (bob) => {
    const q = (u, v) => [u, v + bob];
    let t = P(poly([q(-1.9, 84.5), q(2.3, 84.5), q(2.6, 89), q(-1.6, 89.5)]), darken(skin, 0.12));
    const fp = [q(1.4, 87.2), q(-3.2, 88.6), q(-5.2, 92.6), q(-4.6, 97.6), q(-1, 100.4), q(3.4, 100), q(5.6, 97.6), q(6.1, 95), q(6.3, 93.9), q(7.8, 91.9), q(6.5, 91.3), q(6.6, 90.1), q(6.3, 89.6), q(6.2, 88.4), q(5, 87.4), q(3, 87.3)];
    const st = hk.style;
    // Frisur: Umriss liegt etwas über dem Schädel (Volumen), Haaransatz an Stirn, Schläfe und Nacken
    let hp;
    if (st === 'glatze') hp = [q(-5.1, 95.4), q(-5.3, 92.6), q(-3.6, 89.4), q(-2.4, 89.9), q(-1.6, 92.6), q(-3.4, 94.4)];
    else if (st === 'lang' || st === 'schulter' || st === 'zopf') {
      const bot = st === 'schulter' ? 84.5 : 79;
      hp = [q(5.4, 97.6), q(4.6, 100.2), q(1.6, 101.7), q(-2.6, 101), q(-5.6, 98.4), q(-6.6, 93.6), q(-6.9, 88), q(-6.4, bot), q(-4.9, bot - 0.6), q(-3.9, 84.5), q(-3.3, 88.6), q(-1.4, 90.4), q(0.6, 93.4), q(2.4, 95.6), q(4.2, 96.8)];
    } else if (st === 'dutt') hp = [q(5.4, 97.6), q(4.6, 100.2), q(1.4, 101.5), q(-2.4, 101.2), q(-5.2, 99.4), q(-7.6, 99.6), q(-8.3, 97.2), q(-7.2, 95.4), q(-5.6, 95.2), q(-5.4, 92), q(-3.8, 89.2), q(-2.2, 90.2), q(-0.6, 92.8), q(1.6, 95.4), q(3.8, 97)];
    else if (st === 'locken') hp = [q(6.2, 97.6), q(5.6, 100.6), q(3, 102.4), q(-0.4, 103), q(-3.6, 102.2), q(-6.2, 99.8), q(-7.2, 96.2), q(-6.8, 92.2), q(-5.4, 88.8), q(-3.4, 88.4), q(-1.8, 91.2), q(0.2, 94.6), q(2.6, 96.6), q(4.6, 97.2)];
    else hp = [q(5.5, 97.7), q(4.9, 100.2), q(2.2, 101.5), q(-1.4, 101.6), q(-4.4, 100.2), q(-5.8, 97.4), q(-5.9, 93.6), q(-5.2, 90.4), q(-3.8, 89.4), q(-2.8, 90.4), q(-1.4, 93), q(0.4, 94.8), q(1.2, 93.2), q(2, 95.2), q(3.8, 96.9)];
    const hairG = c.lg([[0, lighten(hair, lit > 0 ? 0.2 : 0.1)], [0.45, hair], [1, darken(hair, 0.3)]], 0, 0, 0, 1);
    const hairBack = st === 'lang' || st === 'schulter' || st === 'zopf';
    // langes Haar fällt hinter dem Hals (vor dem Kopf gezeichnet wirkte es wie ein Tuch)
    const hairS = P(smoothClosed(hp, pt), hairG);
    if (hairBack) t = hairS + t;
    t += P(`M${pt(fp[0])}Q${pt(fp[1])} ${pt(fp[2])}Q${pt(fp[3])} ${pt(fp[4])}Q${pt(fp[5])} ${pt(fp[6])}L${fp.slice(7).map(pt).join('L')}z`, skin);
    if (h > 40) {
      // Schatten unter dem Kiefer, Wange zur Lichtseite heller
      t += P(`M${pt(q(5, 87.4))}Q${pt(q(2, 88.6))} ${pt(q(-1.6, 88.6))}L${pt(q(1.4, 87.2))}z`, '#000', O(0.16));
      if (lit < 0) t += P(poly([q(5.6, 97.6), q(6.1, 95), q(6.3, 93.9), q(7.8, 91.9), q(6.5, 91.3), q(6.6, 90.1), q(6.2, 88.4), q(5, 87.4), q(4.4, 90), q(4.6, 95)]), '#000', O(0.12));
    }
    if (!hairBack) t += hairS;
    else t += P(smoothClosed([q(5.4, 97.6), q(4.6, 100.2), q(1.6, 101.7), q(-2.6, 101), q(-5.2, 98.6), q(-4.4, 95.6), q(-1.8, 95.4), q(1.4, 96.2), q(3.8, 97)], pt), hairG);
    if (h > 70 && st !== 'glatze') {
      // Glanz auf dem Scheitel, ein paar Strähnen zum Nacken hin
      t += Ln(`M${pt(q(3.6, 100.2))}Q${pt(q(0.4, 101.6))} ${pt(q(-3, 100.4))}`, lighten(hair, 0.35), lw(0.7), O(lit > 0 ? 0.45 : 0.25));
      if (h > 130) t += Ln(`M${pt(q(2.6, 99.2))}Q${pt(q(-2.4, 99.4))} ${pt(q(-4.6, 95))}M${pt(q(1.2, 97.6))}Q${pt(q(-2.6, 97))} ${pt(q(-4, 92))}`, darken(hair, 0.35), lw(0.35), O(0.6));
    }
    if (st === 'zopf' && h > 50) t = P(cap(q(-6, 86), 1.8, q(-6.6, 76), 1.2), darken(hair, 0.08)) + t;
    // Schutzhelm (Baustelle): Schale über dem Schädel, Schirm vorn über der Stirn
    if (helmet) {
      t += P(`M${pt(q(-6.4, 95.2))}C${pt(q(-6.8, 101.6))} ${pt(q(-2.4, 104.8))} ${pt(q(0.8, 104.8))}C${pt(q(4.6, 104.8))} ${pt(q(6.8, 101.4))} ${pt(q(6.6, 96.4))}L${pt(q(9, 95.9))}L${pt(q(8.8, 95))}L${pt(q(-6.4, 94.6))}z`, helmet);
      if (h > 40) t += Ln(`M${pt(q(-2, 104.2))}Q${pt(q(2, 105.2))} ${pt(q(5.4, 102))}`, lighten(helmet, 0.3), lw(0.6), O(0.6));
    }
    if (h > 40) {
      // Ohr vor dem Haar, Auge mit Braue, Nasenflügel, Mund
      const ear = [q(0.9, 94.6), q(-0.6, 94.4), q(-1.2, 92.6), q(-0.8, 90.6), q(0.4, 90.4), q(0.9, 92.2)];
      t += P(smoothClosed(ear, pt), darken(skin, 0.06));
      if (h > 90) t += Ln(`M${pt(q(0.2, 93.6))}Q${pt(q(-0.6, 92.6))} ${pt(q(0, 91.2))}`, darken(skin, 0.3), lw(0.35), O(0.7));
      t += E(X2(4.7), Y2(94.3 + bob), 0.6 * s, 0.42 * s, '#2a2220');
      if (h > 70) t += Ln(`M${pt(q(3.6, 95.6))}Q${pt(q(4.8, 96.2))} ${pt(q(6, 95.6))}`, darken(hair, 0.15), lw(0.55));
      if (h > 110) t += Ln(`M${pt(q(6.2, 89.6))}L${pt(q(5.2, 89.7))}`, darken(skin, 0.35), lw(0.35)) + Ln(`M${pt(q(6.6, 91.4))}Q${pt(q(6.2, 91.0))} ${pt(q(6.4, 90.6))}`, darken(skin, 0.3), lw(0.3));
    }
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
  return { coat, pants, shoes, sole, skin, hair, kind, umb, lit, hem, far, X2, Y2, pt, cap, poly, leg, arm, hand, torso, head, umbrella, tg };
}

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
  const K = profileKit(c, x0, y0, s, Z, r, o);
  const { coat, pants, shoes, sole, skin, umb, kind, hem, far } = K;
  const umbArm = (bob) => ({ S: [-0.6, 81 + bob], E: [3.2, 63.5 + bob], W: [9.5, 67 + bob], ang: 70 });
  const frame = (j) => () => {
    const g = gaitPose(j / nF, strideU), [Ln0, Lf] = g.legs, [An, Af] = g.arms;
    let t = K.arm(Af, far(coat), far(skin)) + K.leg(Lf, far(pants), far(shoes), far(sole));
    t += K.torso(g.bob, g.lean);
    // Saum über dem nahen Oberschenkel (Mantel deckt die Beine bis zum Knie)
    t += K.leg(Ln0, pants, shoes, sole);
    if (kind === 'mantel') t += P(K.cap([Ln0.H[0] + 0.5, g.H[1] - 1], 5.6, [(Ln0.H[0] + Ln0.K[0]) / 2 + 0.6, Math.max(hem + 2, (Ln0.H[1] + Ln0.K[1]) / 2)], 5.2), K.tg(coat));
    t += K.head(g.hb);
    t += umb ? K.arm(umbArm(g.bob), coat, skin, true) + P(K.cap([9.5, 67 + g.bob], 1.9, [9.5, 69 + g.bob], 1.9), skin) + K.umbrella(g.bob) : K.arm(An, coat, skin);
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

// ---------------------------------------------------------------------------------------------- Radfahrer
const BIKES = ['#2a2c30', '#8c2f2f', '#2f5d8a', '#e8e4da', '#3a6a4a', '#b8a070', '#5a5e66'];
/**
 * Radfahrer im Profil bei (X, Z) auf dem Boden Y, Blick in Richtung dir: Fahrrad (Laufräder, Rahmen, Sattel, Lenker,
 * Kettenblatt, Kurbeln), Fahrerin bzw. Fahrer sitzt vorgebeugt, Füße auf den Pedalen. o: { dir, hm, n (Posen je
 * Kurbelumdrehung) }. Liefert { frames, shadow, box, h, foot, dev (m je Kurbelumdrehung) } oder null.
 */
export function rider(c, X, Z, r, o = {}) {
  const Y = o.Y ?? c.ground(X, Z);
  const hm = o.hm ?? r.range(1.64, 1.86), dir = o.dir ?? 1;
  const [x0, y0] = c.p(X, Y, Z), h = c.sx(hm, Z), s = h / 100;
  if (h < 14) return null;
  const nF = o.n ?? (h >= 110 ? 12 : 10);
  const K = profileKit(c, x0, y0, s, Z, r, { ...o, kind: r.weighted([['jacke', 4], ['pulli', 2]]) });
  const { coat, pants, shoes, sole, skin, far } = K;
  const u = (m) => (m / 1.75) * 100;   // Rad in Einheiten einer 1,75 m großen Person (Rahmen passt zur Person)
  const frameCol = c.air(c.shade(r.pick(BIKES), [0, 0, -1], 0.9), Z, 0.8), dark = c.air('#1c1d20', Z, 0.7), metal = c.air('#a8acb2', Z, 0.7);
  const helmet = r.chance(0.45) ? c.air(r.pick(['#e8e6e0', '#2a2c30', '#c0392b', '#2f6e9a', '#e8c23a']), Z, 0.8) : null;
  const city = r.chance(0.55);
  const R = u(0.34), Ra = [u(-0.42), R], Fa = [u(0.62), R], BB = [0, u(0.29)], Sc = [u(-0.15), u(0.84)], Ht = [u(0.5), u(0.88)], Hb = [u(0.55), u(0.72)];
  const saddle = [u(-0.18), u(0.97)], hip = [u(-0.15), u(1.02)], grip = city ? [u(0.42), u(1.04)] : [u(0.6), u(0.93)];
  const crank = u(0.17);
  const lineW = (m) => Math.max(0.5, c.sx(m, Z));
  const seg = (a, b) => `M${K.pt(a)}L${K.pt(b)}`;
  const wheel = (A) => {
    const [x, y] = [K.X2(A[0]), K.Y2(A[1])], rr = R * s;
    let t = `<circle cx="${n(x)}" cy="${n(y)}" r="${n(rr - lineW(0.02))}" fill="none" stroke="${dark}" stroke-width="${n(lineW(0.045))}"/>`;
    t += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(rr * 0.86)}" fill="none" stroke="${metal}" stroke-width="${n(lineW(0.012))}"/>`;
    if (h > 70) t += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(rr * 0.82)}" fill="${metal}" opacity=".12"/>`;
    t += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(Math.max(0.6, rr * 0.08))}" fill="${metal}"/>`;
    return t;
  };
  // Kurbel zur Phase φ: Pedal, Knöchel etwas dahinter und darüber (Ballen auf dem Pedal), Fuß leicht geneigt
  const pedal = (phi) => [BB[0] + crank * Math.sin(2 * Math.PI * phi), BB[1] - crank * Math.cos(2 * Math.PI * phi)];
  const footOn = (phi) => {
    const pd = pedal(phi), th = -8 + 14 * Math.sin(2 * Math.PI * phi);
    const t = th * D2R, d = [Math.cos(t), -Math.sin(t)], nv = [Math.sin(t), Math.cos(t)];
    const A = [pd[0] - 7 * d[0] + 3.4 * nv[0], pd[1] - 7 * d[1] + 3.4 * nv[1]];
    return { A, th, d, nv, pd };
  };
  const legAt = (phi) => {
    const f = footOn(phi), H = hip, dx = f.A[0] - H[0], dy = f.A[1] - H[1], L = Math.hypot(dx, dy), mx = GANG.thigh + GANG.shin - 0.05;
    const A = L > mx ? [H[0] + (dx * mx) / L, H[1] + (dy * mx) / L] : f.A;
    return { H, K: knee(H, A), A, d: f.d, nv: f.nv, pd: f.pd };
  };
  // Oberkörper vorgebeugt, Arme zum Lenker (Ellbogen leicht gebeugt, nach hinten unten)
  const tilt = city ? 24 : 40;
  const shoulder = (bob) => { const a = tilt * D2R, L = 81 - 54; return [hip[0] - 0.6 + L * Math.sin(a), 54 + bob + L * Math.cos(a) + (hip[1] - 54)]; };
  const armTo = (S, Wr) => {
    const a = 19, b = 16.5, dx = Wr[0] - S[0], dy = Wr[1] - S[1];
    let d = Math.hypot(dx, dy); const ux = dx / d, uy = dy / d; d = Math.min(d, a + b - 0.01);
    const t = (a * a - b * b + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, a * a - t * t)), m = [S[0] + ux * t, S[1] + uy * t];
    const e1 = [m[0] - uy * hh, m[1] + ux * hh], e2 = [m[0] + uy * hh, m[1] - ux * hh], E1 = e1[1] < e2[1] ? e1 : e2;
    const W2 = [S[0] + ux * d, S[1] + uy * d];
    return { S, E: E1, W: W2, ang: Math.atan2(W2[0] - E1[0], E1[1] - W2[1]) / D2R };
  };
  const frame = (j) => () => {
    const phi = j / nF, bob = 0.35 * Math.cos(4 * Math.PI * phi);
    const Ln0 = legAt(phi), Lf = legAt(phi + 0.5), S = shoulder(bob);
    const yOff = hip[1] - 54;
    let t = wheel(Ra) + wheel(Fa);
    // Schutzbleche (Stadtrad)
    if (city && h > 40) for (const A of [Ra, Fa]) t += `<path d="M${K.pt([A[0] - R * 0.95, A[1] + R * 0.25])}Q${K.pt([A[0], A[1] + R * 1.42])} ${K.pt([A[0] + R * 0.95, A[1] + R * 0.25])}" fill="none" stroke="${frameCol}" stroke-width="${n(lineW(0.03))}"/>`;
    // ferner Arm und ferne Seite: Bein, Kurbel, Pedal
    t += K.arm(armTo([S[0] - 0.4, S[1] - 0.4], [grip[0] - 0.5, grip[1]]), far(coat), far(skin));
    const fpd = pedal(phi + 0.5);
    t += Ln(seg(BB, fpd), dark, lineW(0.025)) + K.leg({ ...Lf }, far(pants), far(shoes), far(sole));
    // Rahmen: Sitzrohr, Oberrohr, Unterrohr, Kettenstreben, Sitzstreben, Gabel, Steuerrohr, Sattelstütze, Vorbau
    const tubes = seg(BB, Sc) + seg(Sc, Ht) + seg(Hb, BB) + seg(BB, Ra) + seg(Sc, Ra) + seg(Ht, Hb);
    t += `<path d="${tubes}" fill="none" stroke="${frameCol}" stroke-width="${n(lineW(0.035))}" stroke-linecap="round" stroke-linejoin="round"/>`;
    t += `<path d="M${K.pt(Hb)}Q${K.pt([Fa[0] - u(0.02), (Hb[1] + Fa[1]) / 2])} ${K.pt(Fa)}" fill="none" stroke="${frameCol}" stroke-width="${n(lineW(0.028))}" stroke-linecap="round"/>`;
    t += Ln(seg(Sc, [saddle[0] + u(0.02), saddle[1] - u(0.02)]) + seg(Ht, [Ht[0] + u(city ? -0.02 : 0.05), Ht[1] + u(0.1)]) + seg([Ht[0] + u(city ? -0.02 : 0.05), Ht[1] + u(0.1)], grip), metal, lineW(0.022));
    t += P(`M${K.pt([saddle[0] - u(0.11), saddle[1] + u(0.03)])}Q${K.pt([saddle[0], saddle[1] + u(0.05)])} ${K.pt([saddle[0] + u(0.12), saddle[1] + u(0.02)])}L${K.pt([saddle[0] + u(0.1), saddle[1] - u(0.01)])}Q${K.pt([saddle[0], saddle[1] - u(0.02)])} ${K.pt([saddle[0] - u(0.11), saddle[1] - u(0.01)])}z`, dark);
    if (city && h > 50) t += P(K.poly([[Fa[0] - u(0.02), u(0.96)], [Fa[0] + u(0.28), u(0.98)], [Fa[0] + u(0.25), u(0.8)], [Fa[0] + u(0.01), u(0.8)]]), c.air('#6a5a44', Z, 0.7), O(0.9));
    // Rumpf (sitzt), Kopf vorgebeugt, Helm
    t += `<g transform="translate(${n(dir * hip[0] * s)} ${n(-yOff * s)})">${K.torso(bob, tilt)}</g>`;
    const hx = S[0] + 2.4, hy = S[1] + 4.4;
    const hd = K.head(0);
    // Kopf: aus der Lage über dem aufrechten Hals (0, 86) an den Hals des Fahrers schieben und nach vorn neigen
    const dxp = K.X2(hx) - K.X2(0), dyp = K.Y2(hy) - K.Y2(86);
    const rotDeg = dir * (tilt * 0.35);
    t += `<g transform="translate(${n(dxp)} ${n(dyp)}) rotate(${n(rotDeg)} ${n(K.X2(0))} ${n(K.Y2(86))})">${hd}${helmet ? P(`M${K.pt([6.4, 97.6])}Q${K.pt([5.6, 103.2])} ${K.pt([-0.6, 103.6])}Q${K.pt([-6.4, 103])} ${K.pt([-7, 96.4])}L${K.pt([-5.4, 96.8])}Q${K.pt([0, 98.6])} ${K.pt([6.4, 97.6])}z`, helmet) : ''}</g>`;
    // nahe Kurbel mit Kettenblatt, nahes Bein, naher Arm
    const pd = pedal(phi);
    t += `<circle cx="${n(K.X2(BB[0]))}" cy="${n(K.Y2(BB[1]))}" r="${n(u(0.1) * s)}" fill="none" stroke="${metal}" stroke-width="${n(lineW(0.018))}"/>`;
    t += Ln(seg(BB, pd), metal, lineW(0.03)) + K.leg(Ln0, pants, shoes, sole);
    t += K.arm(armTo(S, grip), coat, skin);
    return t;
  };
  const frames = Array.from({ length: nF }, (_, j) => frame(j));
  const k = hm / 1.75, L0 = X - 0.8 * k, L1 = X + 1.0 * k;
  const shadow = () => contact(c, X - 0.42 * k * dir, Y, Z, 0.7, 0.35, 0.3) + contact(c, X + 0.62 * k * dir, Y, Z, 0.7, 0.35, 0.3) + castBox(c, Math.min(L0, L1) + 0.2, Math.max(L0, L1) - 0.2, Z - 0.12, Z + 0.12, hm * 0.85, Y);
  const sv = c.shadowV ?? [0, 0], tip = c.shA ? c.p(X + sv[0] * hm, Y, Math.max(1.2, Z + sv[1] * hm)) : [x0, y0];
  const lim = 1.5 * h, bx = [x0 - 0.75 * h, y0 - 1.0 * h, x0 + 0.75 * h, y0 + 0.08 * h];
  const box = [Math.max(x0 - lim, Math.min(bx[0], tip[0] - 0.3 * h)), Math.min(bx[1], tip[1] - 0.1 * h), Math.min(x0 + lim, Math.max(bx[2], tip[0] + 0.3 * h)), Math.min(y0 + 0.5 * h, Math.max(bx[3], tip[1] + 0.1 * h))];
  return { frames, shadow, box, h, foot: [x0, y0], dev: 5.2 * k, hm, Y };
}
