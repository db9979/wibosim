// Stufe 3: Säle mit vielen Menschen als echte Räume. Pressekonferenz: Blick von der Kamerabühne hinten über die
// Stuhlreihen der Journalistinnen und Journalisten (Rücken, gehobene Hände mit Telefonen und Aufnahmegeräten, Blöcke),
// Fotografen an den Seiten, Fernsehkameras auf Stativen vorn im Bild, vorn das Podium mit drei Sitzenden am Tisch
// (Namensschilder, Mikrofone, Wasser), dahinter die Logowand (Muster) und zwei Fahnen. Plenarsaal: Blick von der
// Besuchertribüne in den Saal, Sitzreihen im Halbrund steigen zur Kamera an (Stufen mit Bodenhöhe für die
// Bodenprüfung), Abgeordnete von hinten an gebogenen Pulten, unten Rednerpult mit Redner, dahinter das erhöhte
// Präsidium, an der Stirnwand Wappen und Abstimmungsanzeigen. Alle Namen und Zeichen sind erfunden.
import { lighten, darken, n, dq, P, R, C, E, Ln, O, glow } from './core.js';
import { solid, shadowBox, rq, mark } from './bau3.js';
import { seatedBack, standing } from './figur.js';
import { head3, headStyle, SKIN3, HAIR3 } from './kopf.js';
import { body, dress, hallChair, pickPose, POSE } from './koerper.js';
import { poseLoop, flashAt } from './film.js';
import { moodOf, panel, hook } from './raum.js';

const SUITS = ['#2b3550', '#33373f', '#4a505c', '#1f2633', '#5a4a44', '#3a4a5a', '#6a6f78'];
const CASUAL = ['#f3f4f6', '#d4e3f3', '#b3bac4', '#8a3b3b', '#3b4a6b', '#c79a48', '#4f6d4f', '#2f2f35', '#d8cfc0', '#6b4f7a', '#5d7f9a', '#9fb3c8'];
const quad = (pts) => `M${pts.map((q) => `${n(q[0])} ${n(q[1])}`).join('L')}z`;

// ------------------------------------------------------------------------------------------- Pressekonferenz
// Teleobjektiv von der Kamerabühne hinten (gestauchte Tiefe: Podium groß, Köpfe davor kleiner); vorn beginnen die
// Reihen erst einige Meter vor der Kamera
const PCAM = { wide: { f: 1380, hz: 0.4, y: 2.3, z: 4.6 }, close: { f: 1650, hz: 0.42, y: 2.2, z: 5.2 }, low: { f: 1400, hz: 0.48, y: 1.7, z: 4.4 }, high: { f: 1300, hz: 0.3, y: 3.0, z: 4.8 } };
/** Vorbereitung: Kamera auf der Kamerabühne hinten, Saal 12 m tief, niedrige Decke, Logowand über die Rückwand */
export function pressePre(c, p, pl, r) {
  const k = PCAM[p.framing] ?? PCAM.wide;
  c.f = k.f;
  c.hz = Math.round(c.H * (k.hz + r.range(-0.015, 0.015)));
  c.camY = k.y + r.range(-0.05, 0.05);
  c.camX = r.range(-0.4, 0.4);
  pl.X = 0;
  pl.z0 = k.z;
  pl.Z = k.z + r.range(7.2, 8.0);
  pl.half = 6.2;
  pl.yc = Math.max(c.camY + 1.0, r.range(3.6, 3.9));
  pl.wall = { x0: -5.9, x1: 5.9, y0: 0.3, y1: pl.yc - 0.2 };
  pl.style = 'buehne';
  // Eckpflanzen stehen auf dem Podium (Höhe wie sh in presse())
  pl.cornerY = 0.25;
}

/** Fahne am Ständer (hängt), erfundene Landesfarben Wiboriens: Blau, Weiß, Grün mit Stern */
function standFlag(c, X, Y, Z, r) {
  c.foot('Fahnenständer', X, Y, Z);
  const g = c.p(X, Y, Z), t = c.p(X, Y + 2.5, Z), fw = c.sx(0.55, Z), fh = c.sx(1.5, Z), w = Math.max(1, c.sx(0.035, Z));
  let s = E(g[0], g[1], c.sx(0.2, Z), c.sx(0.05, Z), '#2a2d34') + Ln(`M${n(g[0])} ${n(g[1])}V${n(t[1])}`, '#c8b070', w) + C(t[0], t[1], w * 1.4, '#d9b64a');
  const x0 = t[0] + w * 0.8, y0 = t[1] + w * 2;
  const band = (i, col) => P(`M${n(x0)} ${n(y0 + (fh * i) / 3)}h${n(fw)}v${n(fh / 3)}h${n(-fw)}z`, col);
  s += band(0, '#2f5d8a') + band(1, '#f2efe6') + band(2, '#2f7a52');
  s += P(`M${n(x0 + fw * 0.82)} ${n(y0)}q${n(fw * 0.1)} ${n(fh * 0.5)} 0 ${n(fh)}h${n(fw * 0.18)}v${n(-fh)}z`, '#000', O(0.12));
  if (fw > 6) s += C(x0 + fw / 2, y0 + fh / 2, fw * 0.12, '#c9a227');
  return s;
}

/** Quader im Raum (gedreht um die Hochachse), sichtbare Flächen per Umlaufsinn; cols: [hinten, vorn, Seite, oben] */
function box3(c, X, Y, Z, w, h, d, yaw, cols, extra) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const pt = (u, v, t) => c.p(X + u * cs + t * sn, Y + v, Z - u * sn + t * cs);
  const u0 = -w / 2, u1 = w / 2, t0 = -d / 2, t1 = d / 2;
  const F = [
    [[pt(u0, 0, t0), pt(u1, 0, t0), pt(u1, h, t0), pt(u0, h, t0)], cols[0], 'back'],
    [[pt(u1, 0, t1), pt(u0, 0, t1), pt(u0, h, t1), pt(u1, h, t1)], cols[1], 'front'],
    [[pt(u0, 0, t1), pt(u0, 0, t0), pt(u0, h, t0), pt(u0, h, t1)], cols[2], 'left'],
    [[pt(u1, 0, t0), pt(u1, 0, t1), pt(u1, h, t1), pt(u1, h, t0)], cols[2], 'right'],
    [[pt(u0, h, t0), pt(u1, h, t0), pt(u1, h, t1), pt(u0, h, t1)], cols[3], 'top'],
  ];
  let s = '';
  for (const [q, col, nm] of F) {
    let a = 0;
    for (let i = 0; i < 4; i++) { const p0 = q[i], p1 = q[(i + 1) % 4]; a += p0[0] * p1[1] - p1[0] * p0[1]; }
    if (a <= 0) continue;
    s += P(dq(q), col);
    if (extra) s += extra(nm, q) || '';
  }
  return s;
}

/** Fernsehkamera auf Stativ: Dreibein mit Spinne, Fluidkopf, Schwenkarm, Kamerakörper, Objektiv mit Blende, Sucher, Tragegriff; Blick in den Saal */
function tvCam(c, X, Z, r, dir = 0, op = false) {
  c.foot('Stativ', X, 0, Z);
  const yaw = dir * r.range(0.5, 0.7), cs = Math.cos(yaw), sn = Math.sin(yaw);
  const W = (u, v, t) => c.p(X + u * cs + t * sn, v, Z - u * sn + t * cs);
  const w = Math.max(0.8, c.sx(0.028, Z)), hy = 1.22;
  let s = '';
  // Schatten unter dem Dreibein
  const g = c.p(X, 0, Z);
  s += `<ellipse cx="${n(g[0])}" cy="${n(g[1])}" rx="${n(c.sx(0.5, Z))}" ry="${n(c.sx(0.12, Z))}" fill="#000" fill-opacity=".25"/>`;
  // Kabel vom Kamerafuß zum Boden (hinter dem Stativ)
  const k0 = W(0, 1.3, -0.1), k1 = c.p(X - 0.9 * (dir || 1), 0, Z + 0.4);
  s += Ln(`M${n(k0[0])} ${n(k0[1])}Q${n(k0[0])} ${n(k1[1])} ${n(k1[0])} ${n(k1[1])}`, '#121316', Math.max(0.6, w * 0.5));
  // Dreibein: drei Beine, Bodenspinne, Mittelsäule
  const legs = [0.6, 2.7, 4.8].map((a) => [Math.sin(a + yaw) * 0.46, Math.cos(a + yaw) * 0.46]);
  const head = c.p(X, hy, Z);
  let d = '', sp = '';
  for (const [dx, dz] of legs) {
    const f = c.p(X + dx, 0.02, Z + dz), m = c.p(X + dx * 0.55, 0.62, Z + dz * 0.55);
    d += `M${n(head[0])} ${n(head[1])}L${n(f[0])} ${n(f[1])}`;
    sp += `M${n(c.p(X, 0.1, Z)[0])} ${n(c.p(X, 0.1, Z)[1])}L${n(c.p(X + dx * 0.95, 0.06, Z + dz * 0.95)[0])} ${n(c.p(X + dx * 0.95, 0.06, Z + dz * 0.95)[1])}`;
    s += Ln(`M${n(m[0])} ${n(m[1])}L${n(f[0])} ${n(f[1])}`, '#15171b', w * 0.8);
  }
  s += Ln(sp, '#3a3e46', w * 0.6) + Ln(d, '#2a2d33', w) + Ln(`M${n(head[0])} ${n(head[1])}L${n(c.p(X, 0.7, Z)[0])} ${n(c.p(X, 0.7, Z)[1])}`, '#3a3e46', w * 1.2);
  // Fluidkopf (Halbschale) und Schwenkarm zum Betrachter
  s += box3(c, X, hy, Z, 0.16, 0.1, 0.16, yaw, ['#30343c', '#30343c', '#25282e', '#454a54']);
  const pb0 = W(0.06, hy + 0.06, -0.05), pb1 = W(0.22, hy - 0.06, -0.6);
  s += Ln(`M${n(pb0[0])} ${n(pb0[1])}L${n(pb1[0])} ${n(pb1[1])}`, '#202227', w * 1.3) + Ln(`M${n(W(0.19, hy - 0.04, -0.5)[0])} ${n(W(0.19, hy - 0.04, -0.5)[1])}L${n(pb1[0])} ${n(pb1[1])}`, '#555b66', w * 1.6);
  // Kamerakörper mit Objektiv nach vorn (in den Saal), Akku hinten
  const by = hy + 0.1, cx = (u, t) => [X + u * cs + t * sn, Z - u * sn + t * cs];
  const parts = [];
  const lens = cx(0, 0.36), hood = cx(0, 0.5), bodyC = cx(0, 0.02), bat = cx(0, -0.24), vf = cx(-0.11, -0.12);
  parts.push([hood, () => box3(c, hood[0], by + 0.02, hood[1], 0.17, 0.15, 0.08, yaw, ['#0f1012', '#0f1012', '#1a1c20', '#24262b'])]);
  parts.push([lens, () => box3(c, lens[0], by + 0.04, lens[1], 0.11, 0.11, 0.26, yaw, ['#141519', '#141519', '#1d1f24', '#2b2e34'], (nm, q) => nm === 'right' || nm === 'left' || nm === 'top' ? Ln(`M${n((q[0][0] + q[1][0]) / 2)} ${n((q[0][1] + q[1][1]) / 2)}L${n((q[2][0] + q[3][0]) / 2)} ${n((q[2][1] + q[3][1]) / 2)}`, '#3a3e46', Math.max(0.5, w * 0.4)) : '')]);
  parts.push([bodyC, () => box3(c, bodyC[0], by, bodyC[1], 0.15, 0.22, 0.42, yaw, ['#3a3f48', '#30343c', '#4c525c', '#5e6570'], (nm, q) => {
    if (nm !== 'right' && nm !== 'left') return '';
    // Bedienfeld und Markenloses Typenschild auf der Seite
    const L = (a, b) => [q[0][0] + (q[1][0] - q[0][0]) * a + (q[3][0] - q[0][0]) * b, q[0][1] + (q[1][1] - q[0][1]) * a + (q[3][1] - q[0][1]) * b];
    return P(dq([L(0.25, 0.25), L(0.6, 0.25), L(0.6, 0.55), L(0.25, 0.55)]), '#16181c') + C(...L(0.75, 0.4), Math.max(0.5, c.sx(0.015, Z)), '#6a707c');
  })]);
  parts.push([bat, () => box3(c, bat[0], by + 0.03, bat[1], 0.12, 0.15, 0.06, yaw, ['#2a2d33', '#2a2d33', '#24272c', '#383c44'])]);
  // Tragegriff oben (zwei Stützen, Bügel)
  const hA = W(0, by + 0.22, -0.12), hB = W(0, by + 0.22, 0.14), hA2 = W(0, by + 0.3, -0.1), hB2 = W(0, by + 0.3, 0.12);
  const handle = () => Ln(`M${n(hA[0])} ${n(hA[1])}L${n(hA2[0])} ${n(hA2[1])}L${n(hB2[0])} ${n(hB2[1])}L${n(hB[0])} ${n(hB[1])}`, '#4a4f58', w * 0.8);
  // Sucher links oben, nach hinten gezogen, mit Augenmuschel
  const vfd = () => box3(c, vf[0], by + 0.2, vf[1], 0.07, 0.07, 0.16, yaw, ['#1a1c20', '#1a1c20', '#2a2d33', '#3a3e46']) + (() => { const e = W(-0.11, by + 0.235, -0.21); return `<ellipse cx="${n(e[0])}" cy="${n(e[1])}" rx="${n(c.sx(0.028, Z))}" ry="${n(c.sx(0.032, Z))}" fill="#15161a" stroke="#3a3e46" stroke-width="${n(Math.max(0.5, c.sx(0.008, Z)))}"/>`; })();
  // fernste Teile zuerst
  parts.sort((a, b) => b[1][1] - a[1][1]);
  for (const [, f] of parts) s += f();
  s += handle() + vfd();
  // rote Aufnahmeleuchte hinten oben (Tally)
  const [lx, ly] = W(0.05, by + 0.19, -0.22), lr = Math.max(0.8, c.sx(0.018, Z));
  s += C(lx, ly, lr, '#ff3b30');
  hook(c, { t: 'led', x: lx, y: ly, r: lr * 2.5, col: '#ff3b30' });
  return s;
}

/** Sitzende von vorn hinter einem Tisch (Konferenzstuhl dahinter, Beine vom Tisch verdeckt); Bezug: Sitzfläche */
function panelist(c, X, Y, Z, r, o = {}) {
  const hm = r.range(1.66, 1.84), [x, y] = c.p(X, Y + 0.46, Z), h = c.sx(hm, Z);
  c.foot('Stuhl', X, Y, Z);
  c.dim('Mensch sitzend', X, Y, Z, Y + 0.46 + 0.48 * hm);
  const d = dress(r, 'anzug'), s = h / 100;
  // Lehne des Konferenzstuhls ragt hinter den Schultern hervor
  let t = `<path d="M${n(x - 9.5 * s)} ${n(y - 38 * s)}Q${n(x)} ${n(y - 41 * s)} ${n(x + 9.5 * s)} ${n(y - 38 * s)}V${n(y - 4 * s)}H${n(x - 9.5 * s)}z" fill="${c.air('#1f2228', Z, 0.5)}"/>`;
  t += body(c, x, y, h, { ...d, top: c.air(c.shade(d.top, [0, 0, -1], 0.9), Z, 0.6), view: 'front', seat: true, legs: false, pose: o.pose ?? 'tisch', m: o.m ?? 1, dir: o.dir ?? 1, lit: c.side ?? 1 });
  return t;
}

/** Bildrechteck einer sitzenden Person am Podium (alle Gebärden) */
function panelBox(c, X, Y, Z) {
  const [x, y] = c.p(X, Y + 0.46, Z), h = c.sx(1.84, Z);
  return [x - 0.42 * h, y - 0.66 * h, x + 0.42 * h, y + 0.08 * h];
}
/** Gebärden der Rednerin am Podium: offene Hand in drei Höhen, dazu die Hand am Pult (Posen als Gelenkziele) */
function speakPoses(m) {
  const g = POSE('geste', m, 'front'), k = g.arms.findIndex((a) => a.hold === 'open');
  const at = (u, v, o = {}) => ({ ...g, arms: g.arms.map((a, j) => (j === k ? { ...a, w: [m * u, v], ...o } : a)) });
  return ['geste', at(19, 89), at(13.5, 76), POSE('pult', m, 'front')];
}
/** Folge der Redner-Gebärden je Schlag (gleich lange Schläge): Hand sinkt, hebt sich zum Satzende, hält */
const SPEAK = [0, 0, 1, 1, 0, 2, 3, 3, 3, 2, 0, 1, 1, 1, 0, 0];
/** Fotografen: 0 Kamera am Auge, 1 halb gesenkt, 2 vor der Brust (Display prüfen) */
const FOTO = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 2, 2, 2, 1, 0, 0, 0, 0, 0, 0, 0];
/** Kamera gesenkt (Ansicht von hinten): t = -1 vor der Brust, -0,5 auf halber Höhe */
function camPose(t) {
  const u = -t;
  const layer = u > 0.7 ? 'back' : 'mid';   // vor der Brust: Hände und Kamera vom Rücken verdeckt
  return { arms: [
    { w: [-8.4 + u * 2.4, 93.5 - u * 21], e: [-17.5 + u * 5, 85 - u * 18], el: 'out', layer, k1: 1, k2: 0.5 + u * 0.1, hold: 'camera' },
    { w: [8.4 - u * 2.4, 93.5 - u * 21], e: [17.5 - u * 5, 85 - u * 18], el: 'out', layer, k1: 1, k2: 0.5 + u * 0.1 },
  ] };
}

/** Pressekonferenz (kind 'logo'): siehe Kopf der Datei */
export function presse() {
  return (c, p, pl, r) => {
    const R3 = c.room3, Zw = R3.Zw, half = R3.half, Yc = R3.Yc, items = [], mood = moodOf(p);
    const acc = c.pal.a1, sh = 0.25, sz0 = Zw - 2.7;
    // ------------------------------------------------ Logowand (Muster) und Podium
    items.push({ z: Zw - 0.01, f: () => {
      const a = c.p(-half, Yc, Zw - 0.02), b = c.p(half, 0, Zw - 0.02), rr = c.sx(0.11, Zw), dx = c.sx(0.9, Zw), dy = c.sx(0.62, Zw);
      let s = R(a[0], a[1], b[0] - a[0], b[1] - a[1], c.lgu([[0, darken(acc, 0.55)], [0.5, darken(acc, 0.35)], [1, darken(acc, 0.6)]], a[0], 0, b[0], 0));
      if (rr >= 1.2) {
        const id = c.def(`plogo${n(dx)}`, (i) => `<pattern id="${i}" patternUnits="userSpaceOnUse" width="${n(dx)}" height="${n(dy * 2)}" x="${n(c.p(0, 0, Zw)[0])}" y="${n(a[1])}"><circle cx="${n(dx / 2)}" cy="${n(dy / 2)}" r="${n(rr)}" fill="#ffffff" fill-opacity=".22"/><circle cx="0" cy="${n(dy * 1.5)}" r="${n(rr)}" fill="#ffffff" fill-opacity=".22"/><circle cx="${n(dx)}" cy="${n(dy * 1.5)}" r="${n(rr)}" fill="#ffffff" fill-opacity=".22"/><rect x="${n(dx / 2 - rr * 1.6)}" y="${n(dy / 2 + rr * 1.5)}" width="${n(rr * 3.2)}" height="${n(Math.max(0.6, rr * 0.35))}" fill="#ffffff" fill-opacity=".18"/></pattern>`);
        s += R(a[0], a[1], b[0] - a[0], b[1] - a[1], `url(#${id})`);
      }
      // großes Zeichen mittig über dem Podium
      s += mark(c, 0, 2.55, Zw - 0.03, 0.75, lighten(acc, 0.1), r.fork('zeichen'));
      return s;
    } });
    items.push({ z: sz0 - 0.02, f: () => {
      const g0 = c.ground;
      c.ground = (X, Z) => (Z >= sz0 && Z <= Zw ? sh : g0(X, Z));
      c.foot('Bühne', 0, 0, sz0 - 0.02);
      return solid(c, -half + 0.2, half - 0.2, 0, sh, sz0, Zw, '#2a2f3a', { top: '#3a404c', snow: false, face: (nm, F, w, fh) => (nm === 'front' ? P(F.q(0, fh - 0.03, w, fh), '#ffffff', O(0.2)) : '') });
    } });
    // Fahnen hinter dem Tisch
    for (const sd of [-1, 1]) { const X = sd * 2.9, Z = Zw - 0.5; items.push({ z: Z, f: () => standFlag(c, X, sh, Z, r) }); }
    // Podiumstisch mit drei Personen (Mitte spricht), Namensschilder, Mikrofone, Wasser
    const tz = Zw - 1.7, tw = 3.6, pr = r.fork('podium');
    const k = 3;
    for (let i = 0; i < k; i++) {
      const X = -tw / 2 + (i + 0.5) * (tw / k), mid = i === 1;
      // Mitte spricht (Geste), die anderen hören zu: Hände auf dem Tisch, Notizen oder Kinn auf der Hand – nie gleich
      const pose = mid ? 'geste' : i === 0 ? pr.pick(['tisch', 'notiz', 'kinn']) : 'tisch';
      const pose2 = !mid && i === 2 ? ['notiz', 'kinn', 'tisch'].find((q) => q !== 'tisch') : pose;
      const m = X > 0 ? -1 : 1;
      items.push({ z: tz + 0.55, f: ((X, key, pose, m) => () => {
        const draw = (pz) => { const rr = pr.fork(key); return panelist(c, X, sh, tz + 0.55, rr, { pose: pz, m, dir: X > 0 ? -1 : X < 0 ? 1 : (rr() < 0.5 ? -1 : 1) }); };
        if (!mid || !c.film) return draw(pose);
        // Bewegtbild: die Rednerin bzw. der Redner unterstreicht Sätze mit der offenen Hand (heben, halten, senken)
        return poseLoop(c, 'gest', tz + 0.55, panelBox(c, X, sh, tz + 0.55), speakPoses(m).map((pz) => () => draw(pz)), SPEAK, c.film.T / Math.max(1, Math.round(c.film.T / 4.6)), () => draw(pose));
      })(X, `p${i}`, i === 2 ? pose2 : pose, mid ? pr.sign() : m) });
    }
    items.push({ z: tz, f: () => {
      shadowBox(c, -tw / 2 - 0.2, tw / 2 + 0.2, tz, tz + 0.75, 0.75, sh, 0.3);
      c.foot('Tisch', 0, sh, tz);
      let s = solid(c, -tw / 2 - 0.2, tw / 2 + 0.2, sh, sh + 0.73, tz, tz + 0.75, darken(acc, 0.45), { snow: false, face: (nm, F, w, h) => (nm === 'front' ? P(F.q(0, h * 0.82, w, h * 0.9), lighten(acc, 0.2), O(0.9)) : '') });
      s += solid(c, -tw / 2 - 0.25, tw / 2 + 0.25, sh + 0.73, sh + 0.77, tz - 0.05, tz + 0.8, '#e8e6e0', { snow: false });
      // Zeichen auf der Tischblende
      s += mark(c, 0, sh + 0.42, tz - 0.01, 0.34, '#ffffff', null);
      const tr = pr.fork('tisch');
      for (let i = 0; i < k; i++) {
        const X = -tw / 2 + (i + 0.5) * (tw / k);
        // Namensschild (Aufsteller), Mikrofon, Glas, Flasche, Papiere
        const a = c.p(X - 0.2, sh + 0.9, tz + 0.12), b = c.p(X + 0.2, sh + 0.77, tz + 0.12);
        s += R(a[0], a[1], b[0] - a[0], b[1] - a[1], '#f6f4ee') + (b[0] - a[0] > 30 ? Ln(`M${n(a[0] + (b[0] - a[0]) * 0.18)} ${n((a[1] + b[1]) / 2)}h${n((b[0] - a[0]) * 0.64)}`, '#2a2e36', Math.max(0.8, (b[1] - a[1]) * 0.22)) : '');
        const m0 = c.p(X + 0.12, sh + 0.77, tz + 0.3), m1 = c.p(X + 0.02, sh + 1.08, tz + 0.18), mw = Math.max(0.6, c.sx(0.012, tz));
        s += E(m0[0], m0[1], c.sx(0.06, tz), c.sx(0.015, tz), '#1e1e22') + Ln(`M${n(m0[0])} ${n(m0[1])}Q${n(m0[0])} ${n(m1[1])} ${n(m1[0])} ${n(m1[1])}`, '#1e1e22', mw) + C(m1[0], m1[1], Math.max(0.7, c.sx(0.025, tz)), '#2a2a2e');
        const [gx, gy] = c.p(X - 0.32, sh + 0.77, tz + 0.25), gw = c.sx(0.065, tz), gh = c.sx(0.11, tz);
        s += R(gx - gw / 2, gy - gh, gw, gh, '#dfeaf2', O(0.55)) + R(gx - gw / 2, gy - gh * 0.55, gw, gh * 0.55, '#a8d0ec', O(0.45));
        if (tr() < 0.6) { const [bx, by] = c.p(X - 0.45, sh + 0.77, tz + 0.35), bw = c.sx(0.07, tz), bh = c.sx(0.24, tz); s += R(bx - bw / 2, by - bh, bw, bh, '#bcd8ec', O(0.75)) + R(bx - bw * 0.25, by - bh - bw * 0.5, bw * 0.5, bw * 0.5, '#2f6fb0'); }
      }
      // Mikrofonwald vorn in der Mitte: bunte Würfel erfundener Sender
      const cols = ['#c0262d', '#2f5d8a', '#f2c14e', '#1f7a5a', '#6b4f7a', '#e8e6e0', '#d8573a'];
      for (let i = 0; i < 7; i++) {
        const X = -0.36 + i * 0.12, b0 = c.p(X, sh + 0.77, tz + 0.1), tp = c.p(X + (i - 3) * 0.02, sh + 1.0 + (i % 2) * 0.06, tz - 0.02), w = c.sx(0.065, tz);
        s += Ln(`M${n(b0[0])} ${n(b0[1])}L${n(tp[0])} ${n(tp[1])}`, '#1e1e22', Math.max(0.6, c.sx(0.014, tz))) + R(tp[0] - w / 2, tp[1] + w * 0.35, w, w * 0.8, cols[i]) + C(tp[0], tp[1], w * 0.42, '#2a2a2e');
      }
      return s;
    } });
    // Lichtständer (Flächenleuchten) an den Bühnenseiten
    for (const sd of [-1, 1]) {
      const X = sd * (half - 1.0), Z = sz0 + 0.6;
      items.push({ z: Z, f: () => {
        c.foot('Leuchte', X, sh, Z);
        const g = c.p(X, sh, Z), t = c.p(X, sh + 2.1, Z), a = c.p(X - 0.35, sh + 2.5, Z), b = c.p(X + 0.35, sh + 1.95, Z);
        let s = Ln(`M${n(g[0] - c.sx(0.3, Z))} ${n(g[1])}L${n(t[0])} ${n(t[1])}L${n(g[0] + c.sx(0.3, Z))} ${n(g[1])}`, '#2a2d34', Math.max(0.7, c.sx(0.025, Z)));
        s += R(a[0], a[1], b[0] - a[0], b[1] - a[1], '#2a2d34') + R(a[0] + 2, a[1] + 2, b[0] - a[0] - 4, b[1] - a[1] - 4, '#fff6e0');
        s += glow(c, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, c.sx(1.4, Z), '#ffe8b0', '#fff8e8', 0.55);
        return s;
      } });
    }
    // ------------------------------------------------ Fotografen vor dem Podium (seitlich, Kamera am Auge)
    const fr = r.fork('fotos'), nF = mood === 'alarm' ? 4 : 3;
    for (let i = 0; i < nF; i++) {
      const sd = i % 2 ? 1 : -1, X = sd * fr.range(1.6, half - 1.6), Z = sz0 - fr.range(0.4, 0.9);
      items.push({ z: Z, f: ((X, Z, key) => () => {
        let rr = fr.fork(key);
        const hm = rr.range(1.68, 1.84);
        // kniend oder stehend, von hinten; Kamera vor dem Gesicht (Gelenk-Pose „foto“)
        const kneel = rr() < 0.4;
        const nd = c.dims?.length ?? 0;
        const m = rr.sign();
        let s;
        // Blitzkopf, wie koerper.js ihn auf die Kamera am Auge zeichnet (nur diese Lage blitzt)
        let fl = null;
        const onFlash = (x, y, up) => { if (up) fl = [x, y]; };
        const [fx, fy] = c.p(X, c.ground(X, Z), Z), sc = c.sx(hm, Z) / 100, rad = Math.max(6, 18 * sc);
        if (c.film && c.mirror == null) {
          // Bewegtbild: Kamera meist am Auge, ab und zu gesenkt (Bild auf dem Display prüfen) und wieder gehoben
          const draw = (pz) => () => { const q = fr.fork(key); q.range(1, 2); q(); q.sign(); return standing(c, X, Z, q, { hm, ...dress(q, 'presse'), back: true, kneel, pose: pz, m, shadow: false, noFilm: true, onFlash }); };
          const h = c.sx(hm, Z);
          const ph = (i * 5) % FOTO.length, seq = FOTO.map((_, j) => FOTO[(j + ph) % FOTO.length]);
          s = poseLoop(c, 'foto', Z, [fx - 0.6 * h, fy - 1.1 * h, fx + 0.6 * h, fy + 0.08 * h], [draw('foto'), draw(camPose(-0.5)), draw(camPose(-1))], seq, c.film.T, draw('foto'));
          // Blitz in derselben Ebene und im Takt der Posen: nur, wenn die Kamera am Auge ist; steht der Fotograf still
          // (Budget), ist sie immer am Auge
          if (fl) s += flashAt(c, Z, fl[0], fl[1], rad, s.includes('<!--mv') ? seq : FOTO.map(() => 0), c.film.T);
        } else s = standing(c, X, Z, rr, { hm, ...dress(rr, 'presse'), back: true, kneel, pose: 'foto', m, shadow: false, onFlash });
        // Kniende nicht als stehende Menschen melden (sonst verschiebt sich der Maßstab der Größenprüfung)
        if (kneel && c.dims && c.dims.length > nd) c.dims[c.dims.length - 1][0] = 'Mensch kniend';
        // Merkpunkt für die Wetterebene (stehendes Bild: Kamera am Auge); im Film blitzt flashAt
        const cy = fy - (93.6 - (kneel ? 21 : 0)) * sc;
        const [bx, by] = fl ?? [fx + m * 7.6 * sc, cy - 12.5 * sc];
        hook(c, { t: 'flash', x: bx, y: by, r: rad });
        return s;
      })(X, Z, `f${i}`) });
    }
    // ------------------------------------------------ Stuhlreihen der Presse: Mittelgang, Rücken, gehobene Hände
    const ar = r.fork('presse');
    const rows = [];
    for (let z = sz0 - 1.7; z > pl.z0 - 0.4; z -= 1.05) rows.push(z);
    const zMin = (c.f * (c.camY - 1.25)) / (c.H * 1.05 - c.hz);
    rows.forEach((z, i) => {
      if (z < zMin) return;
      const halfR = Math.min(half - 0.6, ((c.W * 0.55) * z) / c.f + 0.6);
      items.push({ z, f: ((z, rr) => () => {
        let s = '';
        const recent = [];
        for (let x = -halfR; x <= halfR; x += 0.62) {
          if (Math.abs(x) < 0.5) continue;
          const xx = x + rr.range(-0.04, 0.04), [sx] = c.p(xx, 0, z);
          if (sx < -c.sx(0.4, z) || sx > c.W + c.sx(0.4, z)) continue;
          c.foot('Stuhl', xx, 0, z);
          const seat = c.p(xx, 0.46, z);
          const chair = hallChair(seat[0], seat[1], c.sx(1.75, z) / 100, c.air('#23262e', z, 0.5), { lite: c.lite });
          if (rr() < 0.8 && !(seat[1] - 0.29 * c.sx(1.75, z) > c.H - 0.05 * c.sx(1.75, z))) {
            // Haltung nach Stimmung: bei Alarm viele gehobene Telefone und Meldungen, sonst Zuhören und Mitschreiben
            const al = mood === 'alarm';
            const pose = pickPose(rr, [['ruhig', 4], ['notiz', 3.2], ['handy', al ? 2.6 : 0.8], ['melden', al ? 1.2 : 0.5], ['drehen', 1.2], ['handy2', al ? 1 : 0.4]], recent);
            const hm = rr.range(1.62, 1.84), h = c.sx(hm, z);
            c.dim('Mensch sitzend', xx, 0, z, 0.46 + 0.48 * hm);
            s += seatedBack(c, seat[0], seat[1], h, rr, z, { pose: pose === 'ruhig' ? 'haengen' : pose, coat: rr.pick(CASUAL), kind: rr.pick(['pulli', 'hemd', 'jacke', 'bluse']) }) + chair;
          } else s += chair;
        }
        return s;
      })(z, ar.fork(`r${i}`)) });
    });
    // ------------------------------------------------ Fernsehkameras auf Stativen im Mittelgang (Blick zum Podium)
    const cr = r.fork('kameras'), vis = rows.filter((z) => z >= zMin);
    const camZ = [vis[vis.length - 3] ?? vis[0], mood === 'alarm' || mood === 'schlecht' ? vis[vis.length - 5] : null].filter((z) => z != null).map((z) => z + 0.5);
    camZ.forEach((Z, i) => {
      const X = (i ? -1 : 1) * cr.range(0.02, 0.1), yr = cr.fork(`k${i}`);
      items.push({ z: Z, f: () => tvCam(c, X, Z, yr, i ? 1 : -1) });
      // Kameramann hinter dem Gerät, rechte Hand am Schwenkarm
      if (i === 0 || cr() < 0.5) {
        const orr = cr.fork(`op${i}`);
        items.push({ z: Z - 0.6, f: () => standing(c, X + 0.3, Z - 0.6, orr, { hm: orr.range(1.7, 1.86), ...dress(orr, 'presse'), back: true, pose: 'stativ', m: 1, step: 0.3 }) });
      }
    });
    return { items, logo: true };
  };
}

// ------------------------------------------------------------------------------------------- Plenarsaal
const R0 = 3.4, RS = 1.15, TIERS = 7, TH = 0.32;
/** Vorbereitung: Besuchertribüne hinten oben, hoher Saal, breite Rückwand mit Wappen */
export function plenarPre(c, p, pl, r) {
  const fr = p.framing ?? 'wide';
  c.f = fr === 'close' ? 980 : fr === 'high' ? 760 : 840;
  c.hz = Math.round(c.H * (fr === 'high' ? 0.13 : fr === 'low' ? 0.3 : fr === 'close' ? 0.22 : 0.2));
  const Zc = R0 + RS * (TIERS - 1) + 2.2;
  c.camY = TH * TIERS + (fr === 'high' ? 4.2 : fr === 'low' ? 2.2 : 3.2) + r.range(-0.1, 0.1);
  c.camX = r.range(-0.6, 0.6);
  pl.X = 0;
  pl.Zc = Zc;
  pl.Z = Zc + 1.2;
  pl.half = 12;
  pl.yc = c.camY + 3.5;
  pl.wall = { x0: -4.5, x1: 4.5, y0: 2.6, y1: 6.2 };
  pl.style = 'rat';
}
/** Bodenhöhe im Halbrund: Stufe i (0 innen) liegt bei TH · (i + 1), innerhalb des Rings ist Boden 0 */
const tierAt = (Zc) => (X, Z) => {
  const d = Math.hypot(X, Z - Zc);
  if (Z > Zc + 0.5) return 0;
  const i = Math.floor((d - (R0 - RS / 2)) / RS);
  return i < 0 ? 0 : TH * (Math.min(i, TIERS - 1) + 1);
};

/** Plenarsaal (siehe Kopf der Datei) */
export function plenar(c, p, pl, r) {
  const R3 = c.room3, Zw = R3.Zw, half = R3.half, items = [], mood = moodOf(p), Zc = pl.Zc;
  c.ground = tierAt(Zc);
  const ang = 1.35;   // halber Öffnungswinkel des Halbrunds (rad)
  const arc = (rad, Y, a0 = -ang, a1 = ang, k = 28) => { const pts = []; for (let j = 0; j <= k; j++) { const a = a0 + ((a1 - a0) * j) / k; pts.push(c.p(rad * Math.sin(a), Y, Zc - rad * Math.cos(a))); } return pts; };
  // ------------------------------------------------ Stirnwand: Wappen, Abstimmungsanzeigen, Uhr
  items.push({ z: Zw - 0.01, f: () => {
    let s = rq(c, -half, 0, half, 2.4, Zw - 0.02, c.lgu([[0, '#8a6a4a'], [1, '#5a4430']], 0, c.p(0, 2.4, Zw)[1], 0, c.p(0, 0, Zw)[1]));
    // helle Steinplatten mit Fugen über der Vertäfelung, Gesims, Glasband oben
    let d = '';
    for (let xx = -half; xx < half; xx += 1.5) d += `M${n(c.p(xx, 2.4, Zw - 0.02)[0])} ${n(c.p(xx, 2.4, Zw - 0.02)[1])}V${n(c.p(xx, R3.Yc, Zw - 0.02)[1])}`;
    for (let yy = 3.6; yy < R3.Yc - 1; yy += 1.2) { const a = c.p(-half, yy, Zw - 0.02), b = c.p(half, yy, Zw - 0.02); d += `M${n(a[0])} ${n(a[1])}H${n(b[0])}`; }
    s += Ln(d, '#b8ac98', Math.max(0.6, c.sx(0.02, Zw)), O(0.7));
    s += rq(c, -half, 2.4, half, 2.55, Zw - 0.025, '#e8e0d0') + rq(c, -half, R3.Yc - 1.2, half, R3.Yc - 0.2, Zw - 0.025, '#c8d8e4', O(0.75));
    // Wappen: Schild mit Stern (erfunden)
    const [x, y] = c.p(0, 4.5, Zw - 0.03), w = c.sx(2.2, Zw);
    s += P(`M${n(x - w / 2)} ${n(y - w * 0.6)}h${n(w)}v${n(w * 0.55)}q0 ${n(w * 0.45)} ${n(-w / 2)} ${n(w * 0.65)}q${n(-w / 2)} ${n(-w * 0.2)} ${n(-w / 2)} ${n(-w * 0.65)}z`, '#2f5d8a') + P(`M${n(x)} ${n(y - w * 0.38)}l${n(w * 0.1)} ${n(w * 0.22)}l${n(w * 0.24)} ${n(w * 0.02)}l${n(-w * 0.18)} ${n(w * 0.16)}l${n(w * 0.06)} ${n(w * 0.24)}l${n(-w * 0.22)} ${n(-w * 0.13)}l${n(-w * 0.22)} ${n(w * 0.13)}l${n(w * 0.06)} ${n(-w * 0.24)}l${n(-w * 0.18)} ${n(-w * 0.16)}l${n(w * 0.24)} ${n(-w * 0.02)}z`, '#c9a227');
    // Anzeigen links und rechts (Ja, Nein, Enthaltung)
    const vr = r.fork('abstimmung');
    for (const sd of [-1, 1]) {
      s += panel(c, sd * 4.2 - 1.1, sd * 4.2 + 1.1, 3.4, 4.7, Zw - 0.03, (px, py, pw, ph) => {
        const ja = vr.range(0.3, 0.7), nein = (1 - ja) * vr.range(0.6, 0.9);
        let u = '';
        for (const [i, v, col] of [[0, ja, '#3fd18a'], [1, nein, '#ff5a52'], [2, 1 - ja - nein, '#9aa4ae']]) u += R(px + pw * 0.08, py + ph * (0.18 + i * 0.26), pw * 0.84 * v, ph * 0.16, col);
        return u;
      });
    }
    return s;
  } });
  // ------------------------------------------------ Präsidium (erhöht) mit drei Sitzenden, davor Stenografen
  const pz = Zc + 2.0, ph = 1.1;
  items.push({ z: pz + 0.6, f: () => {
    let s = '';
    const pr = r.fork('praesidium');
    for (let i = -1; i <= 1; i++) {
      // Präsidentin bzw. Präsident in der Mitte mit Glocke und Notizen, Schriftführer daneben
      const pose = i === 0 ? (mood === 'alarm' ? 'geste' : 'tisch') : pr.pick(['notiz', 'tisch', 'kinn']);
      s += panelist(c, i * 0.9, ph, pz + 0.6, pr.fork(`p${i}`), { pose, m: i || 1, dir: -i || 1 });
    }
    return s;
  } });
  items.push({ z: pz, f: () => {
    const g0 = c.ground;
    c.ground = (X, Z) => (Z >= pz - 0.3 && Math.abs(X) < 2.6 ? ph : g0(X, Z));
    c.foot('Podest', 0, 0, pz - 0.32);
    let s = solid(c, -2.6, 2.6, 0, ph, pz - 0.3, pz + 1.4, '#6a4e36', { top: '#7a5a3e', snow: false });
    s += solid(c, -1.7, 1.7, ph, ph + 0.75, pz, pz + 0.35, '#5a4230', { snow: false, face: (nm, F, w, h) => (nm === 'front' ? P(F.q(0, h * 0.85, w, h * 0.92), '#c9a227', O(0.8)) : '') });
    return s;
  } });
  // Rednerpult mit Redner (blickt in den Saal)
  const lz = Zc + 0.6;
  const rr0 = r.fork('redner');
  items.push({ z: lz + 0.35, f: () => standing(c, 0.15, lz + 0.35, rr0, { ...dress(rr0, 'anzug'), coat: rr0.pick(SUITS), pose: mood === 'alarm' ? 'zeigen' : mood === 'gut' ? 'geste' : rr0.pick(['pult', 'geste']), m: rr0.sign(), step: 0.5, shadow: false, dir: 1 }) });
  items.push({ z: lz, f: () => {
    c.foot('Pult', 0, 0, lz);
    c.dim('Pult', 0, 0, lz, 1.15);
    const a = c.p(-0.42, 1.12, lz), b = c.p(0.42, 1.12, lz), e = c.p(0.32, 0, lz), f = c.p(-0.32, 0, lz);
    let s = P(dq([a, b, e, f]), c.lgu([[0, '#8a6a4a'], [1, '#4a3424']], a[0], 0, b[0], 0)) + P(dq([c.p(-0.48, 1.12, lz), c.p(0.48, 1.12, lz), c.p(0.48, 1.18, lz), c.p(-0.48, 1.18, lz)]), '#9a7a58');
    s += mark(c, 0, 0.75, lz - 0.01, 0.32, '#2f5d8a', null);
    return s;
  } });
  // Regierungsbank (links) und Gegenbank (rechts) schräg vor der Stirnwand
  for (const sd of [-1, 1]) {
    const X0 = sd * 4.6, Z0 = Zc + 1.4;
    items.push({ z: Z0, f: () => {
      let s = '';
      const br = r.fork(`bank${sd}`), brec = [];
      for (let i = 0; i < 4; i++) {
        const X = X0 + sd * i * 0.85, Z = Z0 - i * 0.25;
        if (br() < 0.8) s += panelist(c, X, 0, Z + 0.4, br.fork(`b${i}`), { pose: pickPose(br, [['tisch', 3], ['notiz', 2], ['kinn', 1.2], ['verschraenkt', 0.8], ['telefon', mood === 'alarm' ? 1 : 0.2]], brec), m: br.sign(), dir: -sd });
        else c.foot('Stuhl', X, 0, Z + 0.4);
      }
      c.foot('Tisch', X0 + sd * 1.3, 0, Z0 - 0.3);
      s += solid(c, Math.min(X0, X0 + sd * 2.8) - 0.3, Math.max(X0, X0 + sd * 2.8) + 0.3, 0, 0.75, Z0 - 0.75, Z0 - 0.2, '#6a4e36', { top: '#8a6a4a', snow: false });
      return s;
    } });
  }
  // ------------------------------------------------ Halbrund: Stufen, gebogene Pulte, Abgeordnete von hinten
  const tr = r.fork('reihen');
  const seatCol = r.pick(['#3a5a8a', '#4a4e6a', '#5a3a3e']);
  for (let i = 0; i < TIERS; i++) {
    const rad = R0 + RS * i, Y = TH * (i + 1), rin = rad - RS / 2, rout = rad + RS / 2;
    items.push({ z: Zc - rad + 0.01, f: ((i, rad, Y, rr) => () => {
      // Stufe: Trittfläche als Ringstück, Vorderkante (zum Saal) dunkel
      const top = [...arc(rin, Y), ...arc(rout, Y).reverse()];
      let s = P(quad(top), c.shade('#8a6a52', [0, 1, 0]));
      // Pultreihe: Rückwand des Pults (zur Kamera) und Platte
      const dIn = rad - 0.42, dOut = rad - 0.12;
      s += P(quad([...arc(dOut, Y), ...arc(dOut, Y + 0.74).reverse()]), '#6a4e36');
      s += P(quad([...arc(dIn, Y + 0.76), ...arc(dOut, Y + 0.76).reverse()]), '#9a7a5c');
      // Sitze im Abstand von 0,8 m, von außen nach innen (fernere zuerst)
      const k = Math.floor((rad * ang * 2) / 0.86), seats = [];
      for (let j = 0; j <= k; j++) { const a = -ang + (2 * ang * j) / k, X = (rad + 0.2) * Math.sin(a), Z = Zc - (rad + 0.2) * Math.cos(a); seats.push([X, Z, a]); }
      seats.sort((u, v) => v[1] - u[1]);
      const recent = [];
      for (const [X, Z] of seats) {
        const [sx] = c.p(X, Y, Z);
        if (sx < -c.sx(0.6, Z) || sx > c.W + c.sx(0.6, Z) || Z < 1) continue;
        c.foot('Stuhl', X, Y, Z);
        const [x, y] = c.p(X, Y + 0.46, Z), h = c.sx(rr.range(1.62, 1.82), Z);
        // Vordergrund: liegen die Schultern unter dem Bildrand, bliebe nur ein Kopf ohne Körper – dort niemand
        const cut = y - 0.29 * h > c.H - 0.03 * h;
        if (rr() < 0.82 && !cut) {
          const al = mood === 'alarm';
          const pose = pickPose(rr, [['ruhig', 4], ['notiz', 2], ['tippen', 1.2], ['drehen', 1.2], ['zurueck', al ? 0.3 : 0.6], ['melden', al ? 1 : 0.25], ['zeigen', al ? 1 : 0.3]], recent);
          const coat = rr.pick(SUITS.concat(CASUAL.slice(0, 4)));
          // Arme hinter der hohen Lehne verborgen: vereinfachte Rückenansicht genügt (gleiche Maße wie das Skelett)
          const armsHidden = pose === 'ruhig' || pose === 'notiz' || pose === 'tippen';
          if (h >= 40 && !(armsHidden && h < (c.lite ? 200 : 90))) {
            // Sitz mit hoher Lehne vor dem Rücken (feste Bestuhlung)
            const w = c.sx(0.52, Z), b = c.p(X, Y + 0.98, Z);
            s += seatedBack(c, x, y, h, rr, Z, { pose, coat, kind: rr.pick(['sakko', 'sakko', 'bluse', 'hemd']), maxLod: h < 260 || c.lite ? 1 : 2 }) + `<rect x="${n(x - w / 2)}" y="${n(b[1])}" width="${n(w)}" height="${n(y - b[1] + c.sx(0.06, Z))}" rx="${n(w * 0.15)}" fill="${seatCol}"/>`;
          } else s += miniBack(c, x, y, h, rr, coat, seatCol);
        } else {
          // freier Sitz: Lehne
          const w = c.sx(0.5, Z), b = c.p(X, Y + 1.05, Z);
          s += `<rect x="${n(x - w / 2)}" y="${n(b[1])}" width="${n(w)}" height="${n(y - b[1])}" rx="${n(w * 0.15)}" fill="${seatCol}"/>`;
        }
      }
      return s;
    })(i, rad, Y, tr.fork(`t${i}`)) });
  }
  // Boden im Innenrund (Teppich) über dem Raumboden
  items.push({ z: Zc + 0.9, f: () => P(quad([...arc(R0 - RS / 2, 0.005, -ang - 0.2, ang + 0.2), c.p(3, 0.005, Zc + 0.9), c.p(-3, 0.005, Zc + 0.9)]), '#2f4a7a', O(0.85)) });
  return { items };
}

/** Sitzende von hinten, vereinfacht (Rücken, Kopf, Lehne in Sitzfarbe) */
function miniBack(c, x, y, h, rr, coat, seatCol) {
  const s = h / 100;
  if (h < 6) return '';
  const skin = rr.pick(SKIN3), hair = rr.pick(HAIR3), hk = headStyle(`${n(x)}|${n(y)}|p`);
  // gleiche Maße wie das Skelett: Schultern 31,5 über dem Sitz, Kopfmitte 43,6, Radius 6,3
  let o = `<path d="M${n(x - 9 * s)} ${n(y)}L${n(x - 12 * s)} ${n(y - 30 * s)}Q${n(x)} ${n(y - 37 * s)} ${n(x + 12 * s)} ${n(y - 30 * s)}L${n(x + 9 * s)} ${n(y)}z" fill="${coat}"/>`;
  // kleine Köpfe schlicht (Kreis mit Haarkappe), größere mit Frisur
  o += h < 45 ? C(x, y - 43.6 * s, 6.3 * s, skin) + P(`M${n(x - 6.6 * s)} ${n(y - 42.6 * s)}a${n(6.6 * s)} ${n(6.9 * s)} 0 0 1 ${n(13.2 * s)} 0z`, hk.grey ? '#c8c4bc' : hair) : head3(x, y - 43.6 * s, 6.3 * s, { skin, hair, style: hk.style, grey: hk.grey, back: true, lit: 1 });
  o += `<rect x="${n(x - 9 * s)}" y="${n(y - 26 * s)}" width="${n(18 * s)}" height="${n(22 * s)}" rx="${n(2 * s)}" fill="${seatCol}"/>`;
  return o;
}
