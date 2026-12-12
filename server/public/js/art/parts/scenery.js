// Größere Bauteile für Außenszenen: Containerbrücke, Kai, Ladenfront mit Schaufenster und Markise, Tankstellendach,
// Pumpenbock als ferne Silhouette, Fackel, Portalkran im Containerlager, Säulenportal mit Attika. Alle Teile
// nehmen Lage und Größe als Parameter und beleuchten sich nach Tageszeit selbst (Fenster, Lichtschein, Warnlichter).
import { n, rect, rrect, circ, ell, poly, path, line, op, box, lin } from '../svg.js';
import { mix, darken, lighten } from '../color.js';
import { glow, cone, folds, shadeV, rim, material, warm } from './light.js';
import { windows } from './build.js';
import { container } from './vehicles.js';

const lit = (c) => c.T.night || c.T.k === 'dusk';

/** Containerbrücke (Seitenansicht): Portal mit Beinen auf dem Kai, Ausleger über dem Schiff, Katze mit Container */
export function stsCrane(c, x, yb, s, dir = 1, col, far = false) {
  const P = c.P, hp = s * 1.0, lw = Math.max(1, s * (far ? 0.025 : 0.034)), x2 = x - dir * s * 0.55, by = yb - hp * 1.08, gh = s * 0.07;
  col = col ?? c.r.pick([mix(P.a1, '#d24a3a', 0.4), mix(P.a3, '#2f6aa3', 0.4), mix(P.a2, '#e8a33a', 0.5)]);
  const dk = darken(col, 0.3), bx0 = x2 - dir * s * 0.45, bx1 = x + dir * s * 1.35, ax = (x + x2) / 2, ay = yb - hp * 1.6;
  let d = `M${n(x)} ${n(yb)}V${n(yb - hp)}M${n(x2)} ${n(yb)}V${n(yb - hp)}M${n(x)} ${n(yb - hp)}H${n(x2)}M${n(x)} ${n(yb - hp * 0.45)}H${n(x2)}`;
  d += `M${n(x)} ${n(yb - hp * 0.45)}L${n(x2)} ${n(yb - hp)}M${n(x - dir * s * 0.04)} ${n(by)}L${n(ax)} ${n(ay)}L${n(x2 + dir * s * 0.04)} ${n(by)}`;
  let s2 = path(d, 'none', ` stroke="${col}" stroke-width="${n(lw)}" stroke-linecap="square"`);
  // Ausleger mit Fachwerk, Abspannseile vom Turm
  s2 += path(`M${n(ax)} ${n(ay)}L${n(bx1)} ${n(by)}M${n(ax)} ${n(ay)}L${n(bx0)} ${n(by)}M${n(ax)} ${n(ay)}L${n(x + dir * s * 0.7)} ${n(by)}`, 'none', ` stroke="${dk}" stroke-width="${n(lw * 0.35)}"`);
  s2 += rect(Math.min(bx0, bx1), by, Math.abs(bx1 - bx0), gh, col) + rect(Math.min(bx0, bx1), by, Math.abs(bx1 - bx0), Math.max(0.5, gh * 0.18), lighten(col, 0.35), op(0.8));
  if (!far) {
    let t = '';
    const k = Math.round(Math.abs(bx1 - bx0) / (gh * 1.2));
    for (let i = 0; i < k; i++) { const xa = Math.min(bx0, bx1) + (i * Math.abs(bx1 - bx0)) / k; t += `M${n(xa)} ${n(by + gh)}l${n(gh * 0.6)} ${n(-gh)}l${n(gh * 0.6)} ${n(gh)}`; }
    s2 += path(t, 'none', ` stroke="${dk}" stroke-width="${n(Math.max(0.4, lw * 0.3))}"${op(0.8)}`);
  }
  // Maschinenhaus hinten auf dem Ausleger, Fahrerkabine unter der Katze
  s2 += rect(x2 - dir * s * 0.12 - s * 0.14, by - s * 0.12, s * 0.28, s * 0.12, mix(P.lt, col, 0.25)) + rect(x2 - dir * s * 0.12 - s * 0.14, by - s * 0.12, s * 0.28, 0.6, '#ffffff', op(0.4));
  const tx = x + dir * s * c.r.range(0.55, 1.15), ty = by + gh + s * c.r.range(0.25, 0.6);
  s2 += rect(tx - s * 0.06, by + gh, s * 0.12, s * 0.05, dk) + path(`M${n(tx - s * 0.04)} ${n(by + gh)}V${n(ty)}M${n(tx + s * 0.04)} ${n(by + gh)}V${n(ty)}`, 'none', ` stroke="${P.dk}" stroke-width="0.4"`);
  if (!far) s2 += rect(tx - s * 0.13, ty, s * 0.26, s * 0.025, P.dk) + container(c, tx - s * 0.13, ty + s * 0.12, s * 0.26, c.r.pick([P.a1, P.a2, P.a3]));
  // Fahrwerk auf den Schienen
  s2 += rect(x - s * 0.06, yb - s * 0.04, s * 0.12, s * 0.04, dk) + rect(x2 - s * 0.06, yb - s * 0.04, s * 0.12, s * 0.04, dk);
  if (c.T.night) s2 += circ(ax, ay, 1, '#ff5a4a') + circ(bx1, by, 0.9, '#ff5a4a') + glow(c, tx, by + gh * 2, s * 0.25, 0.7) + cone(c, tx, by + gh, Math.min(c.H, ty + s * 0.3), s * 0.12);
  return far ? `<g opacity="0.55">${s2}</g>` : s2;
}

/** Kaikante von y bis zum unteren Rand: Betonplatten, gelbe Linie, Poller, Kranschienen, nasse Spiegelung */
export function quayFront(c, y) {
  const P = c.P, W = c.W, H = c.H, col = mix(mix(P.lt, P.mid, 0.5), '#9b9a94', 0.3), eh = Math.max(2, (H - y) * 0.09);
  let s = rect(0, y, W, H - y, lin(c, [[0, mix(col, P.haze, 0.2)], [1, darken(col, 0.2)]])) + rect(0, y, W, eh, darken(col, 0.15)) + rect(0, y, W, 0.7, lighten(col, 0.4));
  let d = '';
  for (let i = -8; i <= 8; i++) d += `M${n(W / 2 + i * W * 0.06)} ${n(y + eh)}L${n(W / 2 + i * W * 0.3)} ${n(H)}`;
  s += path(d, 'none', ` stroke="${darken(col, 0.25)}" stroke-width="0.5"${op(0.5)}`);
  s += path(`M0 ${n(y + eh * 1.8)}H${W}`, 'none', ` stroke="#e8c34a" stroke-width="${n(Math.max(0.6, eh * 0.2))}"${op(0.8)}`);
  const ry = y + (H - y) * 0.55;
  s += path(`M0 ${n(ry)}H${W}M0 ${n(ry + (H - y) * 0.12)}H${W}`, 'none', ` stroke="${lighten(col, 0.35)}" stroke-width="${n(Math.max(0.8, (H - y) * 0.025))}"`);
  let b = '';
  const bh = eh * 1.2;
  for (let x = c.r() * 30 + 10; x < W; x += W * 0.18) b += `M${n(x - bh * 0.35)} ${n(y + eh * 0.8)}v${n(-bh * 0.6)}q0 ${n(-bh * 0.3)} ${n(bh * 0.35)} ${n(-bh * 0.3)}q${n(bh * 0.35)} 0 ${n(bh * 0.35)} ${n(bh * 0.3)}v${n(bh * 0.6)}z`;
  s += path(b, mix(P.dk, '#2b2f36', 0.4));
  if (c.T.wx === 'rain' || c.T.wx === 'storm' || c.T.night) s += rect(0, y + eh, W, H - y - eh, lin(c, [[0, P.skyB, c.T.night ? 0.1 : 0.3], [1, P.skyB, 0.05]]));
  return s;
}

/** Markise mit Streifen, Bogenkante und Faltenwurf */
export function awning(c, x, y, w, h, c1, c2) {
  const k = Math.max(3, Math.round(w / 6)), sw = n(w / k);
  // Grundfläche in c1, jede zweite Bahn in c2 darüber; Bogenkante als ein durchgehender Pfad
  let b = '', sc = `M${n(x + w * 0.02)} ${n(y + h)}`;
  for (let i = 0; i < k; i++) {
    if (i % 2) b += `M${n(x + (i * w) / k)} ${n(y)}h${sw}l${n(w * 0.02)} ${n(h)}h-${sw}z`;
    sc += `a${n(w / k / 2)} ${n(h * 0.28)} 0 0 0 ${sw} 0`;
  }
  const all = `M${n(x)} ${n(y)}h${n(w)}l${n(w * 0.02)} ${n(h)}h${n(-w)}z`;
  return path(all, c1) + path(b, c2) + path(sc, c1) + path(all, folds(c)) + rect(x, y + h, w + w * 0.02, h * 0.6, '#000000', op(0.12));
}

/** Ware im Schaufenster: Regale, Kartons, Flaschen, Kleidung auf Ständern, Preisschilder */
function goods(c, x, y, w, h, kind) {
  const P = c.P, cols = [P.a1, P.a2, P.a3, mix(P.a1, P.lt, 0.4), mix(P.a3, P.dk, 0.2)];
  let s = '', tags = '';
  if (kind === 'mode') {
    for (let i = 0; i < 3; i++) {
      const mx = x + w * (0.2 + i * 0.3), mh = h * 0.8, col = c.r.pick(cols);
      s += circ(mx, y + h - mh + mh * 0.08, mh * 0.07, mix(P.lt, '#d8c8b8', 0.5)) + path(`M${n(mx - mh * 0.16)} ${n(y + h - mh * 0.15)}l${n(mh * 0.04)} ${n(-mh * 0.6)}q${n(mh * 0.12)} ${n(-mh * 0.08)} ${n(mh * 0.24)} 0l${n(mh * 0.04)} ${n(mh * 0.6)}z`, col) + rect(mx - 0.4, y + h - mh * 0.15, 0.8, mh * 0.15, P.dk);
      tags += box(mx + mh * 0.12, y + h - mh * 0.55, mh * 0.12, mh * 0.08);
    }
  } else {
    // zwei Regalböden mit Waren in Reihen; je Farbe ein Pfad, Glanzkanten und Flaschenhälse gemeinsam
    const by = new Map();
    let hi = '', neck = '', shelf = '';
    for (let j = 0; j < 2; j++) {
      const sy = y + h * (0.48 + j * 0.5);
      shelf += box(x, sy, w, Math.max(0.6, h * 0.03));
      let px = x + w * 0.04;
      while (px < x + w * 0.92) {
        const pw = w * c.r.range(0.06, 0.12), ph = h * c.r.range(0.18, 0.36), col = c.r.pick(cols), bw = kind === 'flaschen' ? pw * 0.6 : pw;
        if (px > c.W) break;
        if (px + pw < 0) { px += pw * 1.3; continue; }
        by.set(col, (by.get(col) ?? '') + box(px, sy - ph, bw, ph));
        if (kind === 'flaschen') neck += box(px + pw * 0.18, sy - ph * 1.2, pw * 0.24, ph * 0.22); else hi += box(px, sy - ph, pw, Math.max(0.5, ph * 0.12));
        if (c.r.chance(0.35)) tags += box(px, sy - ph * 0.45, pw * 0.7, h * 0.07);
        px += pw * c.r.range(1.1, 1.5);
      }
    }
    for (const [col, d] of by) s += path(d, col);
    s += path(shelf, mix(P.lt, P.dk, 0.3)) + (hi ? path(hi, '#ffffff', op(0.3)) : '') + (neck ? path(neck, P.dk, op(0.6)) : '');
  }
  return s + path(tags, '#ffffff', op(0.95));
}

/** Ladenfront: Obergeschosse mit Fenstern, Erdgeschoss mit Schaufenstern, Tür, Markise und Ladenschild */
export function shopFront(c, x, yb, w, h, o = {}) {
  const P = c.P, gh = h * 0.42, col = o.col ?? c.r.pick([mix(P.lt, '#d9c2a0', 0.3), mix(P.lt, P.a2, 0.25), mix(P.lt, P.a3, 0.2), mix('#a5583f', P.lt, 0.15)]);
  const brick = o.col == null && c.r.chance(0.35), top = yb - h;
  let s = rect(x, top, w, h, col) + (brick ? rect(x, top, w, h - gh, material(c, 'brick'), op(0.9)) : '');
  s += windows(c, x + w * 0.06, top + h * 0.06, w * 0.88, h - gh - h * 0.14, { style: c.r.pick(['grid', 'arch']), fw: Math.max(3, w * 0.07), cols: Math.max(2, Math.round(w / 18)) });
  s += rect(x - w * 0.02, top - h * 0.04, w * 1.04, h * 0.05, darken(col, 0.18)) + rect(x - w * 0.02, top - h * 0.04, w * 1.04, 0.8, lighten(col, 0.3));
  // Ladenschild, Markise, Pfeiler
  const sy = yb - gh, acc = o.acc ?? c.r.pick([P.a1, P.a3, mix(P.a2, P.dk, 0.2), '#2e5f4a', '#8c2f39']);
  s += rect(x, sy - h * 0.1, w, h * 0.1, acc) + rect(x, sy - h * 0.1, w, 0.8, lighten(acc, 0.4), op(0.8));
  s += rrect(x + w * 0.08, sy - h * 0.085, w * 0.14, h * 0.07, h * 0.02, '#ffffff', op(0.9)) + path(`${box(x + w * 0.27, sy - h * 0.065, w * 0.3, h * 0.012)}${box(x + w * 0.27, sy - h * 0.04, w * 0.2, h * 0.01)}`, '#ffffff', op(0.75));
  s += rect(x, sy, w, gh, darken(col, 0.3));
  const win = lit(c) ? mix(P.lamp, '#fff4dc', 0.4) : mix(P.win, P.dk, 0.15), door = w * 0.16, dx = x + w * (o.door ?? c.r.pick([0.18, 0.5, 0.82])) - door / 2;
  const panes = [[x + w * 0.04, dx - w * 0.02], [dx + door + w * 0.02, x + w * 0.96]].filter(([a, b]) => b - a > w * 0.1);
  const kind = o.goods ?? c.r.pick(['mode', 'regal', 'flaschen']);
  for (const [a, b] of panes) {
    const py = sy + gh * 0.14, ph = gh * 0.72;
    s += rect(a, py, b - a, ph, win) + goods(c, a + 1, py + ph * 0.12, b - a - 2, ph * 0.86, kind);
    if (!lit(c)) s += rect(a, py, b - a, ph, lin(c, [[0, P.skyB, 0.45], [0.45, P.skyB, 0.12], [1, P.skyB, 0]], { x2: 1, y2: 1 }));
    s += rect(a - 0.6, py - 0.6, b - a + 1.2, ph + 1.2, 'none', ` stroke="${darken(col, 0.5)}" stroke-width="1"`) + rect(a, py + ph, b - a, gh * 0.08, lighten(col, 0.1));
  }
  s += rect(dx, sy + gh * 0.1, door, gh * 0.9, darken(acc, 0.35)) + rect(dx + door * 0.15, sy + gh * 0.18, door * 0.7, gh * 0.55, lit(c) ? P.lamp : mix(P.win, P.dk, 0.4), lit(c) ? op(0.8) : '') + rect(dx + door * 0.72, sy + gh * 0.5, door * 0.08, gh * 0.12, mix(P.lt, '#c9b37a', 0.5));
  s += awning(c, x - w * 0.01, sy, w * 1.0, gh * 0.16, acc, mix(P.lt, '#ffffff', 0.4));
  s += rect(x, top, w, h, shadeV(c)) + rim(c, x, top, w, h) + warm(c, x, top, w, h);
  if (lit(c)) s += ell(x + w / 2, yb + 1, w * 0.55, gh * 0.18, P.lamp, op(c.T.night ? 0.35 : 0.18)) + glow(c, x + w / 2, sy + gh * 0.5, w * 0.6, 0.6);
  return s;
}

/** Tankstellendach mit Blende, beleuchteter Unterseite und Strahlern (nachts heller Lichtteppich) */
export function canopy(c, x, y, w, h, acc) {
  const P = c.P, roof = mix(P.lt, '#ffffff', 0.35);
  let s = rect(x, y + h, w, h * 0.35, lin(c, [[0, lit(c) ? lighten(P.lamp, 0.4) : mix(P.lt, P.dk, 0.15)], [1, lit(c) ? mix(P.lamp, P.lt, 0.5) : mix(P.lt, P.dk, 0.35)]]));
  s += rect(x, y, w, h, roof) + rect(x, y + h * 0.62, w, h * 0.38, acc) + rect(x, y, w, 0.8, '#ffffff', op(0.7)) + rect(x, y, w, h, shadeV(c));
  const k = Math.max(2, Math.round(w / 22));
  let d = '';
  for (let i = 0; i < k; i++) d += box(x + (w * (i + 0.5)) / k - w * 0.03, y + h * 1.2, w * 0.06, Math.max(0.6, h * 0.08));
  s += path(d, lit(c) ? '#ffffff' : mix(P.lt, P.dk, 0.3));
  return s;
}

/** Pumpenbock als ferne Silhouette (eine Farbe, für die Tiefe des Förderfelds) */
export function jackSil(c, x, yb, h, col, a = 0) {
  const t = a * 0.25, py = yb - h * 0.62, L = h * 0.75, hx = x + Math.cos(t) * L * 0.55, hy = py + Math.sin(t) * L * 0.55, bx = x - Math.cos(t) * L * 0.45, by = py - Math.sin(t) * L * 0.45;
  return path(`M${n(x - h * 0.22)} ${n(yb)}L${n(x)} ${n(py)}L${n(x + h * 0.22)} ${n(yb)}M${n(bx)} ${n(by)}L${n(hx)} ${n(hy)}M${n(hx + h * 0.1)} ${n(hy + h * 0.1)}V${n(yb)}`, 'none', ` stroke="${col}" stroke-width="${n(Math.max(0.6, h * 0.05))}"`)
    + path(`M${n(hx)} ${n(hy - h * 0.1)}q${n(h * 0.18)} ${n(h * 0.05)} ${n(h * 0.12)} ${n(h * 0.24)}l${n(-h * 0.1)} ${n(-h * 0.02)}z`, col) + rect(x - h * 0.42, yb - h * 0.14, h * 0.2, h * 0.14, col);
}

/** Abfackelturm mit Flamme und Lichtschein */
export function flare(c, x, yb, h) {
  const P = c.P, fl = h * 0.22, wd = c.wind * fl * 0.6;
  return rect(x - h * 0.012, yb - h, h * 0.024, h, mix(P.dk, P.mid, 0.3)) + path(`M${n(x - h * 0.03)} ${n(yb - h * 0.45)}l${n(h * 0.03)} ${n(-h * 0.1)}l${n(h * 0.03)} ${n(h * 0.1)}`, 'none', ` stroke="${mix(P.dk, P.mid, 0.3)}" stroke-width="0.4"`)
    + glow(c, x, yb - h - fl * 0.4, fl * 2.2, c.T.night ? 1 : 0.5)
    + path(`M${n(x - fl * 0.18)} ${n(yb - h)}q${n(-fl * 0.1)} ${n(-fl * 0.5)} ${n(wd + fl * 0.05)} ${n(-fl)}q${n(fl * 0.05)} ${n(fl * 0.4)} ${n(fl * 0.3 - wd)} ${n(fl)}z`, '#ff9a3a') + path(`M${n(x - fl * 0.08)} ${n(yb - h)}q${n(-fl * 0.04)} ${n(-fl * 0.3)} ${n(wd * 0.6 + fl * 0.02)} ${n(-fl * 0.6)}q${n(fl * 0.04)} ${n(fl * 0.3)} ${n(fl * 0.12 - wd * 0.6)} ${n(fl * 0.6)}z`, '#ffe08a');
}

/** Portalkran auf Gummireifen im Containerlager (überspannt eine Stapelreihe) */
export function rtgCrane(c, x, yb, w, h) {
  const P = c.P, col = mix(P.a2, '#e8b23a', 0.55), lw = Math.max(1, w * 0.035);
  let s = path(`M${n(x)} ${n(yb)}V${n(yb - h)}H${n(x + w)}V${n(yb)}M${n(x)} ${n(yb - h * 0.55)}L${n(x + w * 0.12)} ${n(yb - h)}M${n(x + w)} ${n(yb - h * 0.55)}L${n(x + w * 0.88)} ${n(yb - h)}`, 'none', ` stroke="${col}" stroke-width="${n(lw)}"`);
  s += rect(x - lw, yb - h - lw * 1.2, w + lw * 2, lw * 1.6, darken(col, 0.15)) + rect(x + w * 0.62, yb - h - lw * 3, w * 0.16, lw * 2, mix(P.lt, col, 0.3));
  s += circ(x, yb - lw * 0.6, lw * 0.9, P.dk) + circ(x + w, yb - lw * 0.6, lw * 0.9, P.dk);
  const tx = x + w * c.r.range(0.3, 0.7);
  s += path(`M${n(tx)} ${n(yb - h)}V${n(yb - h * c.r.range(0.4, 0.7))}`, 'none', ` stroke="${P.dk}" stroke-width="0.4"`);
  if (c.T.night) s += circ(x + w / 2, yb - h - lw, 0.9, '#ffb020') + glow(c, x + w / 2, yb - h, w * 0.4, 0.6);
  return s;
}

/** Wolke aus Konfetti, die von oben nach unten dünner wird */
export function confettiRain(c, num, y0, y1) {
  const P = c.P, cols = [P.a1, P.a2, P.a3, P.lt, '#e3b341'], d = cols.map(() => '');
  for (let i = 0; i < num; i++) {
    const x = c.r() * c.W, y = y0 + Math.pow(c.r(), 1.4) * (y1 - y0), w = c.r.range(1.4, 2.8), a = c.r.range(-1, 1);
    d[i % cols.length] += `M${n(x)} ${n(y)}l${n(w)} ${n(a)}l${n(-a * 0.4)} ${n(w * 0.45)}l${n(-w)} ${n(-a)}z`;
  }
  return d.map((p, i) => (p ? path(p, cols[i]) : '')).join('');
}
