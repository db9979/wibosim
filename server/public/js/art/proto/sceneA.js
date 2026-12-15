// Prototyp Szene A: Hafen Nordhafen in der Abenddämmerung bei leichtem Regen – Containerbrücken, Frachter,
// Speicherhäuser, Wasser mit Spiegelung, Lichter. Detailstufe L 1…4, gleiche Komposition in allen Stufen.
import { scene, sky, glow, person, rain, grain, paper, vignette, painterly, grade, bloom, svg, mix, lighten, darken, n, dq, P, R, C, E, Ln, G, O, circ } from './kit.js';

const BOX = ['#b8432f', '#2d5d8c', '#c99a2e', '#3f7a52', '#8a8f96', '#7a3b5e', '#d06a2a', '#2f4a6a', '#a8b0b6', '#5a3a2a'];

export function sceneA(L, seed = 'nordhafen-a', info = {}) {
  const c = scene({
    L, seed, hz: 372, f: 760, camY: 6.2, camX: 0, sun: [-0.12, 0.1, 1],
    sunCol: '#ffb070', skyCol: '#5a4a7e', amb: 0.5, cool: 0.22, lk: 1, haze: '#d98a7a', hazeZ: L === 1 ? 900 : 760,
  });
  // Oberflächen: eigener Kai vorn (z < 9), Kai rechts (x ≥ 40), Kai links (x ≤ −62), sonst Wasser (0)
  c.ground = (X, Z) => (Z < 9 || X >= 40 || X <= -62 ? 3 : 0);
  const r = c.r, { W, H } = c;
  const SKY = ['#25284f', '#433f73', '#7a4f7e', '#c0607a', '#ec8a5c', '#ffbf72'];
  const sunX = 560, sunY = c.hz - 22;
  let out = sky(c, SKY, [sunX, sunY], '#ffd08a', L >= 3 ? 620 : 520);
  // Sonne hinter Wolkenbändern
  out += sun(c, sunX, sunY);
  out += stratus(c, r.fork('wolken'));
  // ferne Stadtsilhouette von Wiborg am Horizont
  out += skyline(c, r.fork('stadt'));
  // Wasser mit Himmelsspiegelung
  out += water(c);
  // Welt (einmal gespiegelt, einmal normal)
  const world = (m) => {
    c.mirror = m ? 0 : null;
    c.refl = m;
    let s = '';
    s += warehouses(c, r.fork('speicher'));
    s += quayRight(c, r.fork('kai'));
    const cr = r.fork('kraene');
    const zs = [460, 380, 300, 220, 140];
    for (const z of zs) {
      if (z < 300) s += shipLayer(c, z);
      s += crane(c, z, cr.fork(`k${z}`), m);
    }
    s += tug(c, -14, 120, r.fork('schlepper'));
    c.mirror = null;
    c.refl = false;
    return s;
  };
  // Schiff wird zwischen den Kränen gezeichnet (Tiefenstaffelung): einmal anlegen, abschnittsweise ausgeben
  const ship = freighter(c, r.fork('schiff'));
  c.shipParts = ship;
  const refl = world(true);
  out += reflection(c, refl);
  out += lightStreaks(c);
  out += world(false);
  if (L >= 4) {
    // Dunst über dem Wasser, Leuchten der Lichter
    out += R(0, c.hz - 30, W, 90, c.lgu([[0, '#e8a090', 0], [0.5, '#e8a090', 0.35], [1, '#e8a090', 0]], 0, c.hz - 30, 0, c.hz + 60), ` filter="${c.blur(6)}"`);
    out += bloom(c, (c.lights ?? []).map(([x, y]) => C(x, y, 7, '#ffd890')).join(''), 9);
  }
  out += nearQuay(c, r.fork('vorn'));
  // Regen, Licht, Struktur
  out += rainLayer(c);
  out += post(c);
  if (L >= 4) out = painterly(c, out, 2);
  info.feet = c.checkFeet();
  return svg(c, out, 'Prototyp: Hafen Nordhafen in der Abenddämmerung bei Regen mit Containerbrücken und Frachter');
}

/* ---------- Himmel ---------- */
function sun(c, x, y) {
  const L = c.L;
  if (L === 1) return C(x, y, 30, '#ffd88a') + C(x, y, 20, '#fff0c0');
  return C(x, y, 90, c.rg([[0, '#fff2c8', 0.9], [0.3, '#ffd08a', 0.5], [1, '#ffb070', 0]])) + C(x, y, 22, '#fff4d8');
}
function stratus(c, r) {
  const L = c.L, { W } = c;
  let s = '';
  // Wolkenbänder: oben dunkel-violett, nach unten vom Abendlicht angestrahlt
  const k = L === 1 ? 6 : L === 2 ? 9 : 13;
  for (let i = 0; i < k; i++) {
    const t = i / (k - 1);
    const y = 30 + t * (c.hz - 90), w = r.range(300, 760), x = r.range(-200, W);
    const hgt = r.range(8, 22) * (1 - t * 0.5);
    const base = mix('#3a3566', '#d77a6e', t), lit = mix('#7a5a8a', '#ffc08a', t);
    const d = `M${n(x)} ${n(y)}q${n(w * 0.25)} ${n(-hgt * 1.6)} ${n(w * 0.5)} ${n(-hgt * 0.4)}q${n(w * 0.2)} ${n(-hgt * 1.2)} ${n(w * 0.5)} ${n(hgt * 0.4)}q${n(-w * 0.5)} ${n(hgt * 0.9)} ${n(-w)} 0z`;
    if (L === 1) { s += P(d, base) + P(`M${n(x + w * 0.1)} ${n(y)}q${n(w * 0.4)} ${n(hgt * 0.5)} ${n(w * 0.8)} 0z`, lit); continue; }
    const fill = c.lg([[0, base], [0.65, base], [1, lit]]);
    s += P(d, fill, L >= 3 ? ` filter="${L >= 4 ? c.filter('strat', '<feTurbulence type="fractalNoise" baseFrequency="0.004 0.03" numOctaves="3" seed="4" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="30" xChannelSelector="R" yChannelSelector="G" result="d"/><feGaussianBlur in="d" stdDeviation="2"/>', 'x="-20%" y="-100%" width="140%" height="300%"') : c.blur(2.5)}"` : '');
    if (L >= 3) s += Ln(`M${n(x + w * 0.15)} ${n(y + 1)}q${n(w * 0.35)} ${n(hgt * 0.5)} ${n(w * 0.7)} 0`, lighten(lit, 0.2), 1.6, O(0.7) + ` filter="${c.blur(1)}"`);
  }
  return s;
}
function skyline(c, r) {
  const L = c.L;
  const Z = 2600;
  const col = c.air('#4a3a5e', Z, 0.55);
  let d = '', lights = '';
  let x = -220;
  const y0 = c.p(0, 0, Z)[1];
  while (x < 260) {
    const w = r.range(8, 26), h = r.chance(0.2) ? r.range(60, 110) : r.range(12, 40);
    const a = c.p(x, 0, Z), b = c.p(x + w, h, Z);
    d += `M${n(a[0])} ${n(y0)}V${n(b[1])}H${n(b[0])}V${n(y0)}z`;
    if (L >= 2) for (let i = 0; i < h / 12; i++) if (r.chance(0.5)) lights += circ(a[0] + r.range(0.5, b[0] - a[0] - 0.5), y0 - r.range(1, (y0 - b[1]) * 0.9), 0.5);
    x += w + r.range(0, 6);
  }
  // Fernsehturm
  const t = c.p(-120, 0, Z), tt = c.p(-120, 220, Z), kk = c.p(-120, 170, Z);
  d += `M${n(t[0] - 1.6)} ${n(y0)}L${n(t[0] - 0.4)} ${n(kk[1])}h0.8L${n(t[0] + 1.6)} ${n(y0)}z` + circ(t[0], kk[1], 2.6, 2) + `M${n(t[0] - 0.3)} ${n(kk[1])}V${n(tt[1])}h0.6V${n(kk[1])}z`;
  let s = P(d, col);
  if (L >= 2) s += P(lights, '#ffd9a0', O(0.8)) + C(t[0], tt[1], L >= 3 ? 2.2 : 1.4, '#ff4a3a');
  // Leuchtturm auf der Mole
  const lt = c.p(150, 0, 1800), lh = c.p(150, 26, 1800);
  s += R(lt[0] - 1.2, lh[1], 2.4, lt[1] - lh[1], c.air('#5a4058', 1800, 0.5)) + glow(c, lt[0], lh[1], L >= 3 ? 26 : 16, '#ffe6a0');
  return s;
}

/* ---------- Wasser ---------- */
function water(c) {
  const L = c.L, { W, H } = c;
  const top = c.hz;
  let s;
  if (L === 1) {
    s = R(0, top, W, H - top, '#4a3f66');
    const bands = ['#e59a72', '#b06a78', '#7a5277', '#5a4670'];
    for (let i = 0; i < bands.length; i++) s += R(0, top + i * 10, W, 10, bands[i]);
  } else {
    s = R(0, top, W, H - top, c.lgu([[0, '#f2a874'], [0.06, '#c27076'], [0.3, '#6a4c74'], [1, '#2c2a4a']], 0, top, 0, H));
  }
  // Glitzerbahn der Sonne
  const sx = 560;
  if (L === 1) {
    let d = '';
    for (let i = 0; i < 9; i++) { const y = top + 4 + i * i * 2.2, w = 34 - i * 2; d += `M${n(sx - w)} ${n(y)}h${n(2 * w)}v2h${n(-2 * w)}z`; }
    s += P(d, '#ffd08a', O(0.8));
  } else {
    s += R(0, top, W, H - top, c.rgu([[0, '#ffd08a', L >= 3 ? 0.55 : 0.4], [1, '#ffd08a', 0]], sx, top, 260, 2.2));
  }
  return s;
}
function reflection(c, refl) {
  const L = c.L, { W, H } = c;
  const cl = c.clip(`M0 ${c.hz}H${W}V${H}H0z`);
  if (L === 1) return G(G(refl, O(0.45)), `clip-path="${cl}"`) + R(0, c.hz, W, H - c.hz, '#3a3060', O(0.25));
  const f = L === 2
    ? c.filter('refl2', '<feGaussianBlur stdDeviation="0.6 2.5"/>')
    : c.filter(`refl${L}`, `<feTurbulence type="fractalNoise" baseFrequency="${L >= 4 ? '0.003 0.11' : '0.004 0.08'}" numOctaves="2" seed="8" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="${L >= 4 ? 16 : 12}" xChannelSelector="R" yChannelSelector="G" result="d"/><feGaussianBlur in="d" stdDeviation="0.5 1.6"/>`, 'x="0" y="0" width="100%" height="100%" filterUnits="userSpaceOnUse"');
  let s = G(G(refl, `filter="${f}"`), `clip-path="${cl}" opacity="${L >= 3 ? 0.62 : 0.55}"`);
  // Wellenlinien: helle Kanten (Himmel) und dunkle Täler
  const r = c.r.fork('wellen');
  let hi = '', lo = '';
  const k = L === 2 ? 70 : L === 3 ? 160 : 320;
  for (let i = 0; i < k; i++) {
    const y = c.hz + Math.pow(r(), 1.6) * (H - c.hz), sc = (y - c.hz) / (H - c.hz);
    const x = r.range(-20, W), w = 6 + sc * r.range(20, 70);
    const seg = `M${n(x)} ${n(y)}q${n(w / 2)} ${n(-1 - sc * 2)} ${n(w)} 0`;
    if (r.chance(0.5)) hi += seg; else lo += seg;
  }
  s += Ln(hi, '#ffc6a0', 0.9, O(0.35)) + Ln(lo, '#1e1a38', 1.1, O(0.35));
  if (L >= 4) {
    // Regenringe auf dem Wasser
    let rings = '';
    for (let i = 0; i < 70; i++) { const y = c.hz + 40 + Math.pow(r(), 0.8) * (H - c.hz - 40), sc = (y - c.hz) / (H - c.hz); rings += circ(r.range(0, W), y, 2 + sc * 9, (2 + sc * 9) * 0.25); }
    s += Ln(rings, '#ffd8b8', 0.6, O(0.35));
  }
  return s;
}
function lightStreaks(c) {
  // senkrechte Lichtbahnen auf dem Wasser unter jeder Lichtquelle
  const L = c.L;
  let s = '';
  for (const [x, y, wy, col] of c.lights ?? []) {
    const len = Math.min(c.H - wy, (wy - y) * 1.8 + 30);
    if (len < 4) continue;
    if (L === 1) { s += R(x - 1.5, wy, 3, len * 0.6, col, O(0.5)); continue; }
    const w = L >= 3 ? 5 : 4;
    s += R(x - w, wy, w * 2, len, c.lgu([[0, col, 0.7], [1, col, 0]], 0, wy, 0, wy + len), L >= 3 ? ` filter="${c.filter('streak', '<feTurbulence type="fractalNoise" baseFrequency="0.02 0.25" numOctaves="1" seed="3" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="10" xChannelSelector="R" yChannelSelector="G"/>', 'x="-200%" y="0" width="500%" height="100%"')}"` : '');
  }
  return s;
}

/* ---------- Speicherhäuser links ---------- */
function warehouses(c, r) {
  const L = c.L;
  let s = '';
  const xf = -70;
  // Kaimauer und Kaifläche links
  const q0 = c.p(xf + 8, 3, 40), q1 = c.p(xf + 8, 3, 900), w0 = c.p(xf + 8, 0, 40), w1 = c.p(xf + 8, 0, 900);
  s += P(dq([c.p(xf, 3, 40), q0, q1, c.p(xf, 3, 900)]), c.air('#4a3f52', 300));
  s += P(dq([q0, q1, w1, w0]), c.air(c.shade('#5a4a50', [1, 0, 0]), 300));
  const blds = [];
  let z = 70;
  while (z < 640) { const len = r.range(28, 40); blds.push([z, z + len]); z += len + r.range(0, 3); }
  blds.reverse();
  for (const [z0, z1] of blds) {
    const zm = (z0 + z1) / 2, h = r.range(20, 26);
    const F = c.face([xf, 3, z0], [0, 0, 1]);
    const len = z1 - z0;
    c.foot('Speicherhaus', xf, 3, z0); c.foot('Speicherhaus', xf, 3, z1);
    const brick = c.air(c.shade('#8a4a3a', [1, 0, 0]), zm);
    const front = c.face([xf, 3, z0], [-1, 0, 0]);
    // Stirnseite mit Giebel
    s += P(front.poly([[0, 0], [22, 0], [22, h], [11, h + 9], [0, h]]), c.air(c.shade('#7a4234', [0, 0, -1]), z0));
    // Wasserseite mit Treppengiebeln je Achse
    const bays = Math.max(2, Math.round(len / 9)), bw = len / bays;
    const prof = [[0, 0], [len, 0], [len, h]];
    for (let i = bays - 1; i >= 0; i--) {
      const a = i * bw, m = a + bw / 2;
      prof.push([a + bw, h], [a + bw * 0.85, h + 2], [a + bw * 0.7, h + 2], [a + bw * 0.7, h + 4], [m + bw * 0.08, h + 4], [m + bw * 0.08, h + 6], [m - bw * 0.08, h + 6], [m - bw * 0.08, h + 4], [a + bw * 0.3, h + 4], [a + bw * 0.3, h + 2], [a + bw * 0.15, h + 2], [a, h]);
    }
    s += P(F.poly(prof), L >= 2 ? c.lgu([[0, lighten(brick, 0.1)], [1, darken(brick, 0.15)]], 0, F.pt(0, h + 6)[1], 0, F.pt(0, 0)[1]) : brick);
    // Fensterreihen, abends teils erleuchtet
    let dk = '', lit = '', fr = '', hoist = '';
    for (let i = 0; i < bays; i++) {
      const a = i * bw;
      for (let f = 0; f < 5; f++) {
        const y0 = 2 + f * 4.2;
        for (const du of [0.25, 0.5, 0.75]) {
          const u0 = a + bw * du - 0.6, u1 = u0 + 1.2;
          const on = r.chance(0.32);
          const q = F.q(u0, y0, u1, y0 + 2.2);
          if (!on && ((c.refl && L <= 2) || L === 1)) continue;
          if (on) { lit += q; if (L >= 2 && r.chance(0.3)) (c.lights ??= []).push([F.pt((u0 + u1) / 2, y0)[0], F.pt(0, y0)[1], c.gy(zm, 0), '#ffb860']); } else dk += q;
          if (L >= 3) fr += F.q(u0 - 0.15, y0 + 2.2, u1 + 0.15, y0 + 2.5);
        }
      }
      if (L >= 2) hoist += F.q(a + bw * 0.5 - 0.15, h + 1, a + bw * 0.5 + 0.15, h + 2.4);
    }
    s += P(dk, c.air('#2a2236', zm, 0.7)) + P(lit, L >= 2 ? c.air('#ffc070', zm, 0.4) : '#ffb860') + P(fr, c.air('#b07a62', zm), O(0.7)) + P(hoist, c.air('#2a2026', zm));
    if (L >= 3) s += Ln(F.poly(prof.slice(2)).replace('z', ''), '#ffb890', 1, O(0.45));
    // Laternen am Kai
    if (L >= 1) {
      c.foot('Laterne', xf + 6, 3, z0 + 6);
      const lp = c.p(xf + 6, 3, z0 + 6), lt = c.p(xf + 6, 8, z0 + 6);
      s += Ln(`M${n(lp[0])} ${n(lp[1])}L${n(lt[0])} ${n(lt[1])}`, c.air('#2a2230', z0), Math.max(0.6, c.sx(0.2, z0)));
      if (c.mirror == null) { s += glow(c, lt[0], lt[1], c.sx(L >= 3 ? 9 : 6, z0) + 6, '#ffc070'); (c.lights ??= []).push([lt[0], lt[1], c.gy(z0 + 6, 0), '#ffc070']); }
    }
  }
  return s;
}

/* ---------- Kai rechts mit Containerlager ---------- */
function quayRight(c, r) {
  const L = c.L;
  const x0 = 40;
  let s = '';
  s += P(dq([c.p(x0, 3, 18), c.p(160, 3, 18), c.p(160, 3, 900), c.p(x0, 3, 900)]), c.air('#4c4558', 200));
  s += P(dq([c.p(x0, 3, 18), c.p(x0, 3, 900), c.p(x0, 0, 900), c.p(x0, 0, 18)]), c.air(c.shade('#3e3646', [-1, 0, 0]), 200));
  if (L >= 2) {
    // Fender und Poller an der Kaikante
    let fd = '';
    for (let z = 22; z < 120; z += 7) fd += dq([c.p(x0 - 0.3, 2.6, z), c.p(x0 - 0.3, 2.6, z + 1.2), c.p(x0 - 0.3, 0.6, z + 1.2), c.p(x0 - 0.3, 0.6, z)]);
    s += P(fd, '#1e1a24');
  }
  // gestapelte Container vorn rechts
  const stacks = [];
  for (let z = 26; z < 100; z += 13) for (const x of [48, 51]) stacks.push([x, z, r.int(1, L >= 2 ? 4 : 3)]);
  stacks.sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  for (const [x, z, k] of stacks) {
    c.foot('Containerstapel', x, 3, z);
    for (let i = 0; i < k; i++) {
      const col = BOX[r.int(0, BOX.length - 1)];
      s += c.box(x, x + 2.44, 3 + i * 2.6, 3 + (i + 1) * 2.6 - 0.05, z, z + 12.2, (nm, f, w, hh, nv) => {
        if (nm === 'top') return P(f.q(0, 0, w, hh), c.air(c.shade(col, [0, 1, 0], 0.6), z));
        let t = P(f.q(0, 0, w, hh), c.air(c.shade(col, nv), z));
        if (L >= 2) t += ribs(c, f, w, hh, darken(c.air(c.shade(col, nv), z), 0.25), L >= 4 ? 0.35 : 0.8);
        return t;
      });
    }
  }
  return s;
}
function ribs(c, f, w, hh, col, step) {
  let d = '';
  const px = Math.abs(f.pt(w, 0)[0] - f.pt(0, 0)[0]);
  if (px / (w / step) < 1.6) return '';
  for (let u = step; u < w; u += step) { const a = f.pt(u, 0.1), b = f.pt(u, hh - 0.1); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  return Ln(d, col, 0.6, O(0.7));
}

/* ---------- Frachter ---------- */
function freighter(c, r) {
  // Ladung als Buchten (12,8 m), Höhe in Lagen; einmal auswürfeln
  const bays = [];
  for (let z = 104; z < 300; z += 12.8) bays.push({ z, k: r.int(3, 7), cols: Array.from({ length: 9 }, () => BOX[r.int(0, BOX.length - 1)]) });
  return { bays, r };
}
function shipLayer(c, zCut) {
  // zeichnet den Teil des Schiffs zwischen zCut und dem vorherigen Schnitt (Staffelung mit den Kränen)
  const prev = c.shipDone ?? 1e9;
  if (c.mirror != null && c.shipMirror == null) c.shipMirror = 1e9;
  const lo = zCut - 80, hi = c.mirror != null ? c.shipMirror : prev;
  const s = freighterPart(c, lo, hi);
  if (c.mirror != null) c.shipMirror = lo; else c.shipDone = lo;
  return s;
}
function freighterPart(c, zLo, zHi) {
  const L = c.L, sp = c.shipParts;
  const x0 = 12, x1 = 38, y1 = 14, zb = 92, ze = 330;
  let s = '';
  const zA = Math.max(zb, zLo), zB = Math.min(ze, zHi);
  if (zB <= zA && !(zLo <= zb && zHi > zb - 20)) return '';
  const hullC = (z) => c.air(c.shade('#22304a', [-1, 0, 0]), z);
  // Brücke (Deckshaus) hinten
  if (zHi > 300 && zLo <= 310) {
    s += c.box(x0 + 2, x1 - 2, y1, 42, 300, 314, (nm, f, w, hh, nv) => {
      if (nm === 'top') return '';
      let t = P(f.q(0, 0, w, hh), c.air(c.shade('#d8d4cc', nv), 307));
      let wl = '';
      for (let y = 3; y < hh - 3; y += 3) wl += f.q(0.6, y, w - 0.6, y + 1.1);
      t += P(wl, c.air('#2a2a3a', 307));
      t += P(f.q(0.4, hh - 2.6, w - 0.4, hh - 1), L >= 2 ? '#ffd890' : '#ffc070');
      return t;
    });
    s += c.box(22, 28, 42, 50, 316, 322, (nm, f, w, hh, nv) => nm === 'top' ? '' : P(f.q(0, 0, w, hh), c.air(c.shade('#b8402e', nv), 319)));
    if (c.mirror == null) { const p = c.p(x0 + 2, 42, 300); s += glow(c, p[0], p[1], 14, '#ff5a40', '#ffd0c0'); }
  }
  // Rumpf: Seite (x = x0) im gewählten Abschnitt
  if (zB > zA) {
    const S = c.face([x0, 0, zA], [0, 0, 1]);
    const len = zB - zA;
    c.foot('Frachter (Wasserlinie)', x0, 0, zA);
    s += P(S.q(0, 0, len, y1), hullC((zA + zB) / 2));
    s += P(S.q(0, 0, len, 2.2), c.air(c.shade('#8a2a2a', [-1, 0, 0]), (zA + zB) / 2));
    if (L >= 2) s += P(S.q(0, y1 - 0.5, len, y1), c.air('#d8d0c8', (zA + zB) / 2));
    if (L >= 3) s += Ln(`M${n(S.pt(0, y1)[0])} ${n(S.pt(0, y1)[1])}L${n(S.pt(len, y1)[0])} ${n(S.pt(len, y1)[1])}`, '#ffb890', 1, O(0.6));
    if (L >= 3) { let wm = ''; for (let k = 0; k < len / 3; k++) { const u = k * 3; wm += S.q(u, 2.2, u + 0.08, y1 - 0.6); } s += P(wm, '#000', O(0.12)); }
  }
  // Bug
  if (zLo <= zb && zHi > zb - 20) {
    const B = [[x0, 0, zb], [x0, y1 + 1.5, zb - 2], [25, y1 + 2, zb - 16], [25, 0, zb - 10]];
    s += P(dq(B.map((p) => c.p(...p))), c.air(c.shade('#22304a', [-0.8, 0, -0.6]), zb));
    s += P(dq([c.p(x0, 0, zb), c.p(x0, 2.2, zb - 0.3), c.p(25, 2.2, zb - 10.5), c.p(25, 0, zb - 10)]), c.air('#7a2626', zb));
    if (L >= 2) s += P(dq([c.p(x0, y1 + 1.3, zb - 2), c.p(x0, y1 + 1.7, zb - 2), c.p(25, y1 + 2.2, zb - 16), c.p(25, y1 + 1.8, zb - 16)]), c.air('#d8d0c8', zb));
    if (c.mirror == null && L >= 2) { const p = c.p(25, y1 + 6, zb - 14); s += Ln(`M${n(p[0])} ${n(c.p(25, y1 + 2, zb - 14)[1])}V${n(p[1])}`, '#222', 1) + glow(c, p[0], p[1], 10, '#fff0c0'); }
  }
  // Container-Buchten im Abschnitt
  const bays = sp.bays.filter((b) => b.z + 12.2 > zLo && b.z < zHi).sort((a, b) => b.z - a.z);
  for (const b of bays) {
    const zm = b.z + 6;
    // in der Spiegelung (Stufe 1/2) nur die Umrisse der Ladung
    if (c.refl && L <= 2) {
      s += P(c.face([x0 + 0.5, y1, b.z], [0, 0, 1]).q(0, 0, 12.2, b.k * 2.6), c.air('#4a3a50', zm));
      continue;
    }
    // Stirnseite nur, soweit sie über die nähere Bucht hinausragt
    const nb = sp.bays.find((q) => Math.abs(q.z - (b.z - 12.8)) < 0.1);
    const kHide = nb ? nb.k : 0;
    for (let i = 0; i < b.k; i++) {
      const y0 = y1 + i * 2.6, ya = y0 + 2.55;
      // Stirnseite der Bucht (zur Kamera): neun Container nebeneinander
      const Fr = c.face([x0 + 0.5, y0, b.z], [1, 0, 0]);
      let fr = '';
      if (i >= kHide) for (let j = 0; j < 9; j++) fr += `<path d="${Fr.q(j * 2.75, 0, j * 2.75 + 2.7, 2.55)}" fill="${c.air(mix(c.shade(b.cols[(j + i) % 9], [0, 0, -1]), '#3a2e4a', 0.35), b.z)}"/>`;
      s += fr;
      // Seite (zur Kamera, x = x0 + 0.5)
      const Sd = c.face([x0 + 0.5, y0, b.z], [0, 0, 1]);
      const col = c.air(mix(c.shade(b.cols[i % 9], [-1, 0, 0]), '#3a2e4a', 0.25), zm);
      s += P(Sd.q(0, 0, 12.2, 2.55), col);
      if (L >= 2) s += ribs(c, Sd, 12.2, 2.55, darken(col, 0.3), L >= 4 ? 0.3 : 0.6);
      if (L >= 3 && i === b.k - 1) s += Ln(`M${n(Sd.pt(0, 2.55)[0])} ${n(Sd.pt(0, 2.55)[1])}L${n(Sd.pt(12.2, 2.55)[0])} ${n(Sd.pt(12.2, 2.55)[1])}`, '#ffc0a0', 0.9, O(0.6));
      if (L >= 2) s += P(Sd.q(0, 0, 12.2, 0.12), '#000', O(0.35));
    }
  }
  return s;
}

/* ---------- Containerbrücke ---------- */
function crane(c, z, r, mirrored) {
  const L = c.L;
  let s = '';
  const col = '#c8463a', dk = '#2a2236';
  const beam = (x0, x1, y0, y1, z0, z1, k = 1) => c.box(x0, x1, y0, y1, z0, z1, (nm, f, w, hh, nv) => nm === 'top' ? '' : P(f.q(0, 0, w, hh), c.air(mix(c.shade(col, nv), dk, 0.45 * k), z)));
  // Beine (hinten zuerst) auf Fahrwerken, die auf den Kranschienen des Kais stehen
  for (const zz of [z + 9, z - 9]) for (const xx of [70, 44]) {
    c.foot('Kranfahrwerk', xx, 3, zz);
    s += c.box(xx - 1.4, xx + 1.4, 3, 4.6, zz - 3, zz + 3, (nm, f, w, hh, nv) => nm === 'top' ? '' : P(f.q(0, 0, w, hh), c.air(c.shade('#2a2230', nv), z)));
    s += beam(xx - 0.7, xx + 0.7, 4.6, 46, zz - 0.7, zz + 0.7);
  }
  // Riegel
  for (const zz of [z + 9, z - 9]) s += beam(44, 70, 43, 46, zz - 0.6, zz + 0.6) + beam(44, 70, 20, 21.5, zz - 0.4, zz + 0.4);
  s += beam(43.3, 44.7, 43, 46, z - 9, z + 9);
  // Ausleger über das Wasser mit Fachwerk
  const by0 = 46, by1 = 50, bx0 = -14, bx1 = 92;
  s += beam(bx0, bx1, by0, by1, z - 1.6, z + 1.6, 0.8);
  if (L >= 2) {
    const Fb = c.face([bx0, by0, z - 1.6], [1, 0, 0]);
    let tr = '';
    const step = L >= 4 ? 2.5 : 5;
    for (let u = 0; u < bx1 - bx0; u += step) { const a = Fb.pt(u, 0.3), b = Fb.pt(u + step / 2, 3.7), d = Fb.pt(u + step, 0.3); tr += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}L${n(d[0])} ${n(d[1])}`; }
    s += Ln(tr, c.air(mix(col, '#ffffff', 0.2), z), Math.max(0.5, c.sx(0.25, z)), O(0.8));
  }
  // A-Rahmen mit Abspannungen
  const apex = c.p(62, 76, z), tip = c.p(bx0 + 2, by1, z), back = c.p(bx1 - 2, by1, z), l1 = c.p(52, by1, z), l2 = c.p(70, by1, z);
  s += Ln(`M${n(l1[0])} ${n(l1[1])}L${n(apex[0])} ${n(apex[1])}L${n(l2[0])} ${n(l2[1])}`, c.air(mix(col, dk, 0.4), z), Math.max(1, c.sx(1.2, z)));
  s += Ln(`M${n(tip[0])} ${n(tip[1])}L${n(apex[0])} ${n(apex[1])}L${n(back[0])} ${n(back[1])}M${n(c.p(20, by1, z)[0])} ${n(c.p(20, by1, z)[1])}L${n(apex[0])} ${n(apex[1])}`, c.air(dk, z), Math.max(0.6, c.sx(0.35, z)));
  // Gegengewicht am hinteren Ausleger
  s += c.box(84, 92, by0 - 4, by1, z - 2.4, z + 2.4, (nm, f, w, hh, nv) => nm === 'top' ? '' : P(f.q(0, 0, w, hh), c.air(mix(c.shade('#4a4450', nv), dk, 0.4), z)));
  // Maschinenhaus
  s += c.box(64, 82, by1, by1 + 6, z - 3, z + 3, (nm, f, w, hh, nv) => nm === 'top' ? '' : P(f.q(0, 0, w, hh), c.air(mix(c.shade('#d8d4cc', nv), dk, 0.4), z)) + (L >= 2 ? P(f.q(1, 2, w - 1, 3.4), c.air('#ffc070', z, 0.4)) : ''));
  // Katze mit Spreader über dem Schiff
  const kx = r.range(14, 32), ky = r.range(26, 40);
  s += beam(kx - 2, kx + 2, by0 - 2, by0, z - 2, z + 2);
  const k0 = c.p(kx - 0.8, by0 - 2, z), k1 = c.p(kx + 0.8, by0 - 2, z), sp0 = c.p(kx - 0.8, ky, z), sp1 = c.p(kx + 0.8, ky, z);
  s += Ln(`M${n(k0[0])} ${n(k0[1])}L${n(sp0[0])} ${n(sp0[1])}M${n(k1[0])} ${n(k1[1])}L${n(sp1[0])} ${n(sp1[1])}`, c.air('#1a1622', z), 0.7);
  s += beam(kx - 6, kx + 6, ky - 0.8, ky, z - 1.2, z + 1.2);
  if (r.chance(0.6)) {
    const cc = BOX[r.int(0, BOX.length - 1)];
    s += c.box(kx - 6, kx + 6, ky - 3.4, ky - 0.8, z - 1.2, z + 1.2, (nm, f, w, hh, nv) => nm === 'top' ? '' : P(f.q(0, 0, w, hh), c.air(c.shade(cc, nv), z)));
  }
  // Lichter: Flutlicht unter dem Ausleger, rotes Warnlicht auf der Spitze
  if (!mirrored) {
    for (const xx of [bx0 + 6, 10, 30]) {
      const p = c.p(xx, by0 - 0.3, z - 1.6);
      s += glow(c, p[0], p[1], c.sx(L >= 3 ? 16 : 10, z) + 4, '#ffe0a0');
      (c.lights ??= []).push([p[0], p[1], c.gy(z, 0), '#ffd890']);
      if (L >= 3) {
        // Lichtkegel nach unten, im Regen sichtbar
        const g0 = c.p(xx - 6, 14, z), g1 = c.p(xx + 6, 14, z);
        s += P(`M${n(p[0])} ${n(p[1])}L${n(g1[0])} ${n(g1[1])}L${n(g0[0])} ${n(g0[1])}z`, c.lgu([[0, '#ffe8b0', L >= 4 ? 0.32 : 0.24], [1, '#ffe8b0', 0]], 0, p[1], 0, g0[1]), ` filter="${c.blur(2)}"`);
      }
    }
    s += glow(c, apex[0], apex[1], c.sx(10, z) + 4, '#ff3a30', '#ffc0b0');
  }
  if (L >= 3) s += Ln(`M${n(c.p(bx0, by1, z - 1.6)[0])} ${n(c.p(bx0, by1, z - 1.6)[1])}L${n(c.p(bx1, by1, z - 1.6)[0])} ${n(c.p(bx1, by1, z - 1.6)[1])}`, '#ffb88a', 0.9, O(0.6));
  return s;
}

/* ---------- Schlepper ---------- */
function tug(c, x, z, r) {
  const L = c.L;
  let s = '';
  const hull = [[x, 0, z], [x + 9, 0, z], [x + 9.6, 2.4, z], [x - 1.4, 2.4, z]];
  c.foot('Schlepper (Wasserlinie)', x, 0, z);
  const zz = z;
  // Bugwelle (nur im normalen Bild)
  if (c.mirror == null) {
    const a = c.p(x - 3, 0, z), b = c.p(x + 14, 0, z);
    s += P(`M${n(a[0])} ${n(a[1])}Q${n((a[0] + b[0]) / 2)} ${n(a[1] + 4)} ${n(b[0])} ${n(b[1])}Q${n((a[0] + b[0]) / 2)} ${n(a[1] + 1)} ${n(a[0])} ${n(a[1])}z`, '#e8c0b0', O(0.6));
    if (L >= 2) { let wk = ''; for (let i = 1; i < 5; i++) { const p = c.p(x + 12 + i * 6, 0, z + i * 4); wk += `M${n(p[0] - 10)} ${n(p[1])}q10 2 20 0`; } s += Ln(wk, '#ffd0b8', 1, O(0.5)); }
  }
  s += P(dq(hull.map((p) => c.p(...p))), c.air('#2a2236', zz));
  s += P(dq([c.p(x - 1.2, 2.2, z), c.p(x + 9.5, 2.2, z), c.p(x + 9.6, 2.6, z), c.p(x - 1.4, 2.6, z)]), c.air('#b8402e', zz));
  s += P(dq([c.p(x + 1.5, 2.6, z), c.p(x + 6, 2.6, z), c.p(x + 6, 6, z), c.p(x + 1.8, 6, z)]), c.air('#d8d0c4', zz));
  s += P(dq([c.p(x + 2, 4.5, z), c.p(x + 5.6, 4.5, z), c.p(x + 5.6, 5.5, z), c.p(x + 2.2, 5.5, z)]), L >= 2 ? '#ffd890' : '#ffc070');
  s += P(dq([c.p(x + 6.4, 2.6, z), c.p(x + 7.4, 2.6, z), c.p(x + 7.4, 7.5, z), c.p(x + 6.4, 7.5, z)]), c.air('#2a2236', zz));
  if (c.mirror == null) {
    const p = c.p(x + 4, 7.2, z);
    s += glow(c, p[0], p[1], 12, '#ffe0a0');
    (c.lights ??= []).push([p[0], p[1], c.gy(z, 0), '#ffe0a0']);
  }
  return s;
}

/* ---------- Vordergrund: eigener Kai mit Poller, Laterne und Mensch mit Schirm ---------- */
function nearQuay(c, r) {
  const L = c.L, { W, H } = c;
  const ze = 9, y = 3;
  const e = c.p(0, y, ze)[1];
  let s = '';
  // Kaifläche (nass): spiegelt den Himmel
  s += R(0, e, W, H - e, L === 1 ? '#3e3550' : c.lgu([[0, '#6a4e66'], [0.25, '#4a3c58'], [1, '#2a2438']], 0, e, 0, H));
  // Kante (Granit) und Mauerkrone
  s += R(0, e - 2, W, 5, L >= 2 ? '#8a7470' : '#7a6668');
  if (L >= 2) s += R(0, e - 2, W, 1.2, '#ffc0a0', O(0.6));
  // Pfützen mit Spiegelung des Abendhimmels
  const pud = [[300, 690, 170, 9], [1040, 705, 200, 10], [560, 668, 110, 5]];
  for (const [x, yy, w, h] of pud) {
    if (L === 1) { s += E(x, yy, w, h, '#a8687a', O(0.7)); continue; }
    s += E(x, yy, w, h, c.lgu([[0, '#f0a070'], [0.5, '#a8607a'], [1, '#4a3a5a']], 0, yy - h, 0, yy + h), O(0.85));
    if (L >= 3) s += E(x, yy, w, h, 'none', ` stroke="#ffd0b0" stroke-width="0.8" opacity=".4"`);
  }
  if (L >= 2) {
    // Fugen des Pflasters in Fluchtperspektive
    let j = '';
    for (let x = -40; x <= 40; x += 2) { const a = c.p(x, y, ze), b = c.p(x * 1, y, 3); j += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    for (let z = ze; z > 3; z *= 0.9) { j += `M0 ${n(c.p(0, y, z)[1])}H${W}`; }
    s += Ln(j, '#201a2a', 0.7, O(0.35));
  }
  // Poller mit Tau
  c.foot('Poller', -3.4, y, 7.4);
  const bp = c.p(-3.4, y, 7.4), bw = c.sx(0.45, 7.4), bh = c.sx(0.75, 7.4);
  s += E(bp[0], bp[1], bw * 1.4, bw * 0.3, '#000', O(0.35));
  s += P(`M${n(bp[0] - bw)} ${n(bp[1])}v${n(-bh * 0.75)}q0 ${n(-bh * 0.25)} ${n(-bw * 0.25)} ${n(-bh * 0.32)}h${n(bw * 2.5)}q${n(-bw * 0.25)} ${n(bh * 0.07)} ${n(-bw * 0.25)} ${n(bh * 0.32)}v${n(bh * 0.75)}z`, L >= 2 ? c.lg([[0, '#3a3040'], [0.35, '#6a5060'], [0.6, '#2a2230'], [1, '#1a1620']], 0, 0, 1, 0) : '#2e2636');
  s += Ln(`M${n(bp[0] - bw * 0.8)} ${n(bp[1] - bh * 0.6)}Q${n(bp[0] - bw * 4)} ${n(bp[1] - bh * 0.2)} ${n(bp[0] - bw * 6)} ${n(e)}`, '#b8a080', Math.max(2, bw * 0.3));
  if (L >= 3) s += Ln(`M${n(bp[0] + bw * 0.6)} ${n(bp[1] - bh * 0.9)}v${n(bh * 0.8)}`, '#ffb890', 1.4, O(0.6));
  // Laterne links mit Lichthof und Lichtpfütze
  c.foot('Laterne vorn', -4.8, y, 8.4);
  const lpb = c.p(-4.8, y, 8.4), lpt = c.p(-4.8, y + 4.6, 8.4);
  const lx = lpb[0], lb = lpb[1], lt = lpt[1], pw = c.sx(0.09, 8.4);
  s += E(lx, lb, pw * 4, pw * 1.2, '#000', O(0.4));
  s += R(lx - pw, lt, pw * 2, lb - lt, '#1e1a26') + R(lx - pw * 2.2, lb - pw * 4, pw * 4.4, pw * 4, '#1e1a26');
  s += P(`M${n(lx - pw * 4.5)} ${n(lt)}h${n(pw * 9)}l${n(-pw * 2)} ${n(-pw * 6)}h${n(-pw * 5)}z`, '#1e1a26') + R(lx - pw * 3, lt - 1, pw * 6, pw * 1.2, '#ffd890');
  s += glow(c, lx, lt + 2, L >= 3 ? 160 : 90, '#ffc070', '#fff4d0', 1.1);
  if (L >= 2) s += E(lx + 10, lb + 4, 150, 16, c.rg([[0, '#ffc070', 0.45], [1, '#ffc070', 0]]));
  // Mensch mit Schirm schaut auf den Hafen (von hinten, Gegenlicht)
  c.foot('Mensch mit Schirm', 3.4, y, 7.2);
  const pp = c.p(3.4, y, 7.2), px = pp[0], py = pp[1], ph = c.sx(1.78, 7.2);
  s += E(px + 10, py, 50, 7, '#000', O(0.3));
  s += person(c, px, py, ph, { coat: '#2e2a3e', pants: '#1e1a26', hair: '#1a1418', skin: '#c08a70', dir: -1, step: 0.5, lit: -1, rim: '#ffb880', long: true, back: true });
  // Schirm
  const ux = px + 4, uy = py - ph * 1.04, ur = ph * 0.34;
  s += Ln(`M${n(ux)} ${n(uy)}L${n(px + 2)} ${n(py - ph * 0.55)}`, '#1a1418', 2.2);
  s += P(`M${n(ux - ur)} ${n(uy + ur * 0.28)}Q${n(ux)} ${n(uy - ur * 0.75)} ${n(ux + ur)} ${n(uy + ur * 0.28)}q${n(-ur * 0.25)} ${n(-ur * 0.12)} ${n(-ur * 0.5)} 0q${n(-ur * 0.25)} ${n(-ur * 0.12)} ${n(-ur * 0.5)} 0q${n(-ur * 0.25)} ${n(-ur * 0.12)} ${n(-ur * 0.5)} 0q${n(-ur * 0.25)} ${n(-ur * 0.12)} ${n(-ur * 0.5)} 0z`, L >= 2 ? c.lg([[0, '#3a5a7a'], [1, '#1e2e44']], 0, 0, 1, 1) : '#2e4a66');
  if (L >= 3) s += Ln(`M${n(ux - ur * 0.9)} ${n(uy + ur * 0.2)}Q${n(ux - ur * 0.4)} ${n(uy - ur * 0.42)} ${n(ux + ur * 0.1)} ${n(uy - ur * 0.46)}`, '#ffc090', 1.6, O(0.7));
  if (L >= 4) { let dr = ''; for (let i = 0; i < 9; i++) { const xx = ux - ur + (i / 8) * ur * 2; dr += `M${n(xx)} ${n(uy + ur * 0.3)}v${n(r.range(4, 10))}`; } s += Ln(dr, '#d8e0f0', 1, O(0.6)); }
  // Spiegelung des Menschen in der Pfütze
  if (L >= 2) s += E(px + 4, py + 26, 14, 22, '#1e1a26', O(0.25));
  return s;
}

function rainLayer(c) {
  const L = c.L;
  const k = L === 1 ? 140 : L === 2 ? 260 : L === 3 ? 420 : 700;
  let s = rain(c, k, '#d8dcf0', -0.16, L >= 3 ? 30 : 22);
  if (L >= 4) {
    // Spritzer auf dem Kai
    let sp = '';
    const r = c.r.fork('spritzer');
    for (let i = 0; i < 90; i++) { const x = r.range(0, c.W), y = r.range(c.p(0, 3, 9)[1] + 6, c.H); sp += `M${n(x - 3)} ${n(y)}q3 -4 6 0`; }
    s += Ln(sp, '#e8e0f0', 0.8, O(0.5));
  }
  return s;
}

function post(c) {
  const L = c.L, { W, H } = c;
  let s = '';
  if (L >= 2) s += R(0, c.hz - 120, W, 200, c.lgu([[0, '#ffb890', 0], [0.6, '#ffb890', 0.22], [1, '#ffb890', 0]], 0, c.hz - 120, 0, c.hz + 80));
  if (L >= 3) {
    // Gegenlicht: warmer Schein von der Sonne über das ganze Bild, Dunst
    s += R(0, 0, W, H, c.rgu([[0, '#ffc890', L >= 4 ? 0.38 : 0.3], [0.5, '#ff9a70', 0.08], [1, '#ff9a70', 0]], 560, c.hz - 20, 760, 0.6), ' style="mix-blend-mode:screen"');
    s += grade(c, '#ffb070', '#2a2060', 1, L >= 4 ? 0.9 : 0.7);
    s += paper(c, 0.12);
    s += vignette(c, '#140f2a', 0.45);
    s += grain(c, L >= 4 ? 0.12 : 0.14);
  } else if (L === 2) s += vignette(c, '#140f2a', 0.3);
  return s;
}
