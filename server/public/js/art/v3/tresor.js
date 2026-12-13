// Stufe 3: Tresorraum einer Bank als echter Raum. Die Kamera steht im Vorraum; die Wände sind mit Schließfächern
// verkleidet (Stahl oder Messing, Fugenraster in Perspektive). In der Rückwand die runde Tresoröffnung mit
// Stahlkragen, die mächtige runde Tür ist zum Raum hin aufgeschwenkt: man sieht ihre Kante mit den Riegelbolzen und
// die Innenseite mit Riegelgestänge und Zeitschlössern. Durch die Öffnung der Blick in den Tresor selbst
// (Schließfachwände, warmes Licht), davor die Gittertür. Im Vorraum ein Tisch mit geöffnetem Schließfach und eine
// Kundin bzw. ein Kunde, neben der Öffnung eine Mitarbeiterin bzw. ein Mitarbeiter der Bank. Kein Fenster.
// Stimmung: Krise = Warnleuchte über der Tür, Gittertür geschlossen; gute Nachricht = Goldbarren im Tresor;
// sonst ruhiger Betrieb. Bewegung (Animationsebene): Kopf der Kundin bzw. des Kunden, Warnleuchte.
import { lighten, darken, n, dq, P, R, C, Ln, O, contact } from './core.js';
import { solid, rq } from './bau3.js';
import { standing } from './figur.js';
import { head3, headStyle, SKIN3, HAIR3 } from './kopf.js';
import { moodOf, hook, leds, beacon } from './raum.js';

const TCAM = {
  wide: { f: 800, hz: 0.45, y: 1.6 },
  close: { f: 980, hz: 0.45, y: 1.6 },
  low: { f: 820, hz: 0.56, y: 1.1 },
  high: { f: 760, hz: 0.3, y: 2.3 },
};
const SUITS = ['#2b3550', '#33373f', '#1f2633', '#3a3330'];
const CLOTHES = ['#8c3b3b', '#c79a48', '#4f6d4f', '#6b4f7a', '#5d7f9a', '#d8cfc0', '#2d5d8c'];

/** Vorbereitung: Kamera, schmaler Vorraum, niedrige Decke, keine Fenster */
export function tresorPre(c, p, pl, r) {
  const k = TCAM[p.framing] ?? TCAM.wide;
  c.f = k.f;
  c.hz = Math.round(c.H * (k.hz + r.range(-0.015, 0.015)));
  c.camY = k.y + r.range(-0.04, 0.04);
  c.camX = r.range(-0.2, 0.2);
  pl.X = 0;
  pl.Z = 5.4;
  pl.half = 3.4;
  pl.yc = Math.max(c.camY + 0.6, r.range(2.8, 3.0));
  pl.wall = { x0: -3.3, x1: 3.3, y0: 0, y1: pl.yc };
  pl.noPlants = true;
}

export function tresor(c, p, pl, r) {
  const R3 = c.room3, Zw = R3.Zw, half = R3.half, Yc = R3.Yc, items = [], mood = moodOf(p);
  const brass = r.chance(0.45), boxC = brass ? '#b4955a' : '#b3b9c0', lineC = brass ? '#6e5a34' : '#6a727c';
  const cx = 0.45, cy = 1.2, RD = 1.05, TW = 0.6;          // Öffnung: Mitte, Radius, Wandstärke
  const gateShut = mood === 'alarm', gold = mood === 'gut' || r.chance(0.3);
  // ------------------------------------------------ Schließfächer an beiden Seitenwänden (Raster in Perspektive)
  items.push({ z: Zw + 0.5, f: () => {
    let s = '';
    for (const sd of [-1, 1]) s += boxWall(c, sd * (half - 0.01), 0.6, Zw - 0.01, 0.1, Yc - 0.25, boxC, lineC, r.fork(`w${sd}`));
    return s;
  } });
  // ------------------------------------------------ Rückwand: Stahlverkleidung, Blick in den Tresor, Kragen
  items.push({ z: Zw - 0.005, f: () => {
    const ring = (rad, Z, k = 40) => { const pts = []; for (let i = 0; i < k; i++) { const a = (i / k) * Math.PI * 2; pts.push(c.p(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, Z)); } return pts; };
    const hole = dq(ring(RD, Zw)), far = dq(ring(RD, Zw + TW));
    // Wand mit Loch
    const wall = dq([c.p(-half, 0, Zw), c.p(half, 0, Zw), c.p(half, Yc, Zw), c.p(-half, Yc, Zw)]);
    let s = `<path d="${wall}${hole}" fill="${c.shade('#8e949b', [0, 0, -1])}" fill-rule="evenodd"/>`;
    // Plattenfugen und Nieten der Stahlverkleidung
    let d = '';
    for (let x = -half + 1.1; x < half; x += 1.1) { const a = c.p(x, 0, Zw), b = c.p(x, Yc, Zw); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    for (const y of [0.9, 1.9]) { const a = c.p(-half, y, Zw), b = c.p(half, y, Zw); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    s += `<g clip-path="${c.clip(wall + hole)}" clip-rule="evenodd">${Ln(d, '#5e646c', Math.max(0.6, c.sx(0.012, Zw)))}</g>`;
    // Innenraum hinter der Öffnung (im Durchgang zugeschnitten)
    s += `<g clip-path="${c.clip(hole)}">${vaultInside(c, cx, cy, RD, Zw, TW, boxC, lineC, gold, r.fork('innen'))}`;
    // Laibung (Stahlzylinder) als Ring zwischen Öffnung und Ende des Durchgangs
    s += `<path d="${hole}${far}" fill="#6a7078" fill-rule="evenodd"/>`;
    // Gittertür im Durchgang: geschlossen (Krise) oder zur Seite geöffnet
    s += gate(c, cx, cy, RD, Zw + TW * 0.45, gateShut) + '</g>';
    // Kragen um die Öffnung (Stahlring mit Glanz)
    const [ox, oy] = c.p(cx, cy, Zw - 0.01), rr = c.sx(RD, Zw), rw = c.sx(0.16, Zw);
    s += `<circle cx="${n(ox)}" cy="${n(oy)}" r="${n(rr + rw / 2)}" fill="none" stroke="${c.lgu([[0, '#d6dbe0'], [0.5, '#9aa2aa'], [1, '#5e666e']], ox - rr, oy - rr, ox + rr, oy + rr)}" stroke-width="${n(rw)}"/>`;
    // Schwelle unter der Öffnung
    s += solid(c, cx - 0.7, cx + 0.7, 0, cy - RD + 0.02, Zw - 0.25, Zw, '#7a8088', { top: '#9aa0a8', snow: false });
    return s;
  } });
  // Warnleuchte über der Tür (Krise), Kamera an der Decke
  items.push({ z: Zw - 0.05, f: () => {
    let s = '';
    if (mood === 'alarm') s += beacon(c, cx, cy + RD + 0.35, Zw - 0.05);
    const X = half - 0.4, Y = Yc - 0.2, Z = Zw - 0.4, [x, y] = c.p(X, Y, Z), w = c.sx(0.28, Z);
    s += Ln(`M${n(x)} ${n(c.p(X, Yc, Z)[1])}V${n(y)}`, '#3a3e46', Math.max(0.6, c.sx(0.03, Z))) + `<path d="M${n(x)} ${n(y)}l${n(-w)} ${n(w * 0.25)}v${n(w * 0.3)}l${n(w)} ${n(-w * 0.1)}z" fill="#d8dce0"/>`;
    s += leds(c, x - w * 0.9, y + w * 0.4, 1, 0, Math.max(0.8, c.sx(0.02, Z)), ['#ff3b30']);
    return s;
  } });
  // ------------------------------------------------ Die aufgeschwenkte Tür (Scharnier links an der Öffnung)
  const th = (r.range(122, 136) * Math.PI) / 180, hx = cx - RD - 0.12, hz = Zw - 0.06;
  items.push({ z: hz - RD, f: () => door(c, hx, hz, th, cy, RD, 0.55) });
  // ------------------------------------------------ Tisch mit geöffnetem Schließfach und Kundschaft
  const tz = Zw - 3.0, tx = 1.3;
  const cr = r.fork('kunde'), skin = cr.pick(SKIN3), hair = cr.pick(HAIR3);
  items.push({ z: tz + 0.85, f: () => {
    const hm = cr.range(1.62, 1.8);
    let s = standing(c, tx, tz + 0.85, cr, { hm, coat: cr.pick(CLOTHES), skin, hair, hands: [[-8, 55], [8, 55]], dir: -1, step: 0.5 });
    const [x, y] = c.p(tx, 0, tz + 0.85), sc = c.sx(hm, tz + 0.85) / 100, rad = 6.6 * sc;
    if (!c.lite && rad >= 4) {
      const hx2 = x - 0.6 * sc, hy = y - 92 * sc, hk = headStyle(`${n(x)}|${n(y)}|${skin}|${hair}`);
      hook(c, { t: 'bob', x: hx2 - rad * 1.45, y: hy - rad * 1.6, w: rad * 2.9, h: rad * 2.9, svg: head3(hx2, hy, rad, { skin, hair, style: hk.style, grey: hk.grey, back: false, dir: -1, lit: c.side, face: true }) });
    }
    return s;
  } });
  items.push({ z: tz, f: () => {
    c.foot('Tisch', tx, 0, tz);
    c.shadowOn(contact(c, tx, 0, tz + 0.35, 1.3, 0.8, 0.3));
    let s = '';
    for (const dx of [-0.55, 0.55]) s += rq(c, tx + dx - 0.025, 0, tx + dx + 0.025, 0.86, tz + 0.05, '#4a4f58');
    s += solid(c, tx - 0.62, tx + 0.62, 0.86, 0.9, tz, tz + 0.7, '#5a606a', { top: '#7a808a', snow: false });
    // Schließfachkassette mit offenem Deckel, Umschläge und Schmuckkästchen
    const b0 = 0.9;
    s += solid(c, tx - 0.32, tx + 0.18, b0, b0 + 0.09, tz + 0.2, tz + 0.5, boxC, { top: darken(boxC, 0.3), snow: false });
    s += P(dq([c.p(tx - 0.32, b0 + 0.09, tz + 0.5), c.p(tx + 0.18, b0 + 0.09, tz + 0.5), c.p(tx + 0.18, b0 + 0.3, tz + 0.58), c.p(tx - 0.32, b0 + 0.3, tz + 0.58)]), lighten(boxC, 0.1));
    s += P(dq([c.p(tx - 0.28, b0 + 0.091, tz + 0.24), c.p(tx + 0.14, b0 + 0.091, tz + 0.24), c.p(tx + 0.14, b0 + 0.091, tz + 0.46), c.p(tx - 0.28, b0 + 0.091, tz + 0.46)]), '#2a2420');
    s += P(dq([c.p(tx + 0.25, b0 + 0.002, tz + 0.15), c.p(tx + 0.5, b0 + 0.002, tz + 0.18), c.p(tx + 0.48, b0 + 0.002, tz + 0.34), c.p(tx + 0.23, b0 + 0.002, tz + 0.31)]), '#efe8d8');
    s += solid(c, tx - 0.5, tx - 0.4, b0, b0 + 0.06, tz + 0.18, tz + 0.28, '#7a1f2a', { top: '#9a2f3a', snow: false });
    return s;
  } });
  // Mitarbeiterin bzw. Mitarbeiter der Bank neben der Öffnung
  const er = r.fork('bank');
  items.push({ z: Zw - 0.9, f: () => standing(c, cx + RD + 0.75, Zw - 0.9, er, { coat: er.pick(SUITS), hands: [[-4, 50], [4, 50]], dir: -1, step: 0.5 }) });
  return { items };
}

/** Schließfachwand auf einer Seitenwand (X fest, z0…z1, y0…y1): Fläche, Fugenraster, Schlösser */
function boxWall(c, X, z0, z1, y0, y1, col, lineC, r) {
  const q = (za, zb, ya, yb) => dq([c.p(X, ya, za), c.p(X, ya, zb), c.p(X, yb, zb), c.p(X, yb, za)]);
  const nv = [X > 0 ? -1 : 1, 0, 0];
  let s = P(q(z0, z1, y0, y1), c.lgu([[0, c.shade(col, nv)], [1, darken(c.shade(col, nv), 0.12)]], c.p(X, 0, z0)[0], 0, c.p(X, 0, z1)[0], 0));
  // Zeilenhöhen gemischt (kleine und große Fächer), Spalten 0,32 m
  const rows = [];
  for (let y = y0; y < y1 - 0.1;) { const h = r.pick([0.18, 0.18, 0.26, 0.36]); rows.push([y, Math.min(y1, y + h)]); y += h; }
  let d = '', locks = '';
  for (const [ya] of rows) { const a = c.p(X, ya, z0), b = c.p(X, ya, z1); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  const zs = [];
  for (let z = z0 + 0.32; z < z1; z += 0.32) zs.push(z);
  for (const z of zs) { const a = c.p(X, y0, z), b = c.p(X, y1, z); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  const lw = (z) => c.sx(0.02, z);
  if (!c.lite || c.sx(0.32, z1) > 6) for (let i = 0; i < zs.length; i++) {
    const z = zs[i] - 0.16;
    if (lw(z) < 0.5) continue;
    for (const [ya, yb] of rows) { const [x, y] = c.p(X, (ya + yb) / 2, z); locks += `M${n(x - lw(z))} ${n(y)}h${n(lw(z) * 2)}`; }
  }
  s += Ln(d, lineC, Math.max(0.5, c.sx(0.012, (z0 + z1) / 2)), O(0.8));
  if (locks) s += Ln(locks, darken(lineC, 0.3), Math.max(0.6, c.sx(0.02, (z0 + z1) / 2)), O(0.9));
  return s;
}

/** Blick in den Tresor: Boden, Schließfachwände, warmes Licht, ggf. Goldbarren auf einem Wagen */
function vaultInside(c, cx, cy, RD, Zw, TW, boxC, lineC, gold, r) {
  const z0 = Zw + TW, z1 = Zw + TW + 3.6, hx = 2.0, Y1 = 2.5;
  const q = (a) => dq(a.map(([X, Y, Z]) => c.p(X, Y, Z)));
  let s = P(q([[cx - hx, 0, z0], [cx + hx, 0, z0], [cx + hx, 0, z1], [cx - hx, 0, z1]]), '#8a8378');
  s += P(q([[cx - hx, Y1, z0], [cx + hx, Y1, z0], [cx + hx, Y1, z1], [cx - hx, Y1, z1]]), '#c8c2b4');
  // Rückwand und Seitenwände mit Fächern
  s += P(q([[cx - hx, 0, z1], [cx + hx, 0, z1], [cx + hx, Y1, z1], [cx - hx, Y1, z1]]), c.shade(boxC, [0, 0, -1]));
  let d = '';
  for (let y = 0.15; y < Y1; y += 0.25) { const a = c.p(cx - hx, y, z1), b = c.p(cx + hx, y, z1); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  for (let x = cx - hx + 0.32; x < cx + hx; x += 0.32) { const a = c.p(x, 0.15, z1), b = c.p(x, Y1, z1); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  s += Ln(d, lineC, Math.max(0.5, c.sx(0.012, z1)), O(0.8));
  for (const sd of [-1, 1]) s += boxWall(c, cx + sd * hx, z0, z1, 0.15, Y1, boxC, lineC, r.fork(`s${sd}`));
  // warmes Licht von oben
  const [lx, ly] = c.p(cx, Y1, (z0 + z1) / 2);
  s += C(lx, ly, c.sx(2.4, z0), c.rg([[0, '#fff2d0', 0.35], [1, '#fff2d0', 0]]));
  if (gold) {
    const gz = z0 + 1.6, gx = cx + 0.3, g = '#d9a93a';
    s += solid(c, gx - 0.5, gx + 0.5, 0.7, 0.75, gz, gz + 0.6, '#5a606a', { snow: false });
    for (const dx of [-0.46, 0.46]) s += rq(c, gx + dx - 0.02, 0.06, gx + dx + 0.02, 0.7, gz, '#3a3e46');
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3 - j; i++) { const x0 = gx - 0.4 + j * 0.13 + i * 0.26; s += solid(c, x0, x0 + 0.22, 0.75 + j * 0.08, 0.83 + j * 0.08, gz + 0.1, gz + 0.35, g, { top: lighten(g, 0.25), snow: false }); }
  }
  return s;
}

/** Gittertür im Durchgang (senkrechte Stäbe, Querstreben); offen: nur ein schmaler Rest rechts sichtbar */
function gate(c, cx, cy, RD, Z, shut) {
  const x0 = shut ? cx - RD : cx + RD * 0.55, x1 = cx + RD;
  let d = '';
  for (let x = x0; x <= x1 + 0.001; x += 0.12) { const a = c.p(x, cy - RD, Z), b = c.p(x, cy + RD, Z); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  for (const y of [cy - RD * 0.5, cy + RD * 0.5]) { const a = c.p(x0, y, Z), b = c.p(x1, y, Z); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  return Ln(d, '#2a2d34', Math.max(0.8, c.sx(0.025, Z)));
}

/**
 * Runde Tür, um das Scharnier (hx, hz) um den Winkel th aufgeschwenkt. Türebene: u entlang der Scheibe (vom
 * Scharnier weg), v = Höhe, w = Dicke. Gezeichnet werden Kante (mit Riegelbolzen) und Innenseite mit Mechanik.
 */
function door(c, hx, hz, th, cy, RD, T) {
  const d = [Math.cos(th), -Math.sin(th)], nv = [Math.sin(th), Math.cos(th)];
  const P3 = (u, v, w) => c.p(hx + d[0] * u + nv[0] * w, v, hz + d[1] * u + nv[1] * w);
  const K = 40, ring = (rad, w) => { const out = []; for (let i = 0; i < K; i++) { const a = (i / K) * Math.PI * 2; out.push(P3(RD + Math.cos(a) * rad, cy + Math.sin(a) * rad, w)); } return out; };
  // die Tür hängt am Scharnier (Unterkante über dem Boden): kein Fußpunkt
  c.shadowOn(contact(c, hx + d[0] * RD, 0, hz + d[1] * RD, 0.8, 1.4, 0.35));
  const steel = '#9aa2aa', A = ring(RD, 0), B = ring(RD, T);
  // Kante: alle Streifen zwischen Außen- und Innenfläche (die Innenfläche deckt den Rest)
  let edge = '';
  for (let i = 0; i < K; i++) { const j = (i + 1) % K; edge += `M${n(A[i][0])} ${n(A[i][1])}L${n(A[j][0])} ${n(A[j][1])}L${n(B[j][0])} ${n(B[j][1])}L${n(B[i][0])} ${n(B[i][1])}z`; }
  let s = P(dq(A), darken(steel, 0.35)) + P(edge, darken(steel, 0.2));
  // abgestufte Kante: zwei Ringe in anderer Helligkeit
  s += Ln(dq(ring(RD, T * 0.35)), darken(steel, 0.38), Math.max(0.6, c.sx(0.02, hz - RD)));
  // Riegelbolzen ragen aus der Kante (Chrom)
  let bolts = '';
  const bw = Math.max(1.2, c.sx(0.075, hz - RD));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.11, ca = Math.cos(a), sa = Math.sin(a);
    if (ca < -0.75) continue;                                    // am Scharnier keine Bolzen
    const p0 = P3(RD + ca * RD, cy + sa * RD, T * 0.6), p1 = P3(RD + ca * (RD + 0.1), cy + sa * (RD + 0.1), T * 0.6);
    bolts += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`;
  }
  s += Ln(bolts, '#dfe4e8', bw, ' stroke-linecap="round"') + Ln(bolts, '#8a929a', bw * 0.35, ' stroke-linecap="round"');
  // Innenseite: Scheibe, Abdeckplatte, Riegelgestänge, Zeitschlösser
  const Bd = dq(B);
  s += P(Bd, c.lgu([[0, lighten(steel, 0.2)], [1, darken(steel, 0.15)]], c.p(hx, 0, hz)[0], 0, P3(2 * RD, cy, T)[0], 0));
  s += Ln(dq(ring(RD * 0.93, T)), darken(steel, 0.3), Math.max(0.6, c.sx(0.025, hz - RD)));
  s += P(dq(ring(RD * 0.62, T + 0.005)), '#c8cdd2') + Ln(dq(ring(RD * 0.62, T + 0.005)), darken(steel, 0.35), Math.max(0.5, c.sx(0.015, hz - RD)));
  let bars = '';
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.11;
    const p0 = P3(RD + Math.cos(a) * RD * 0.62, cy + Math.sin(a) * RD * 0.62, T + 0.01), p1 = P3(RD + Math.cos(a) * RD * 0.88, cy + Math.sin(a) * RD * 0.88, T + 0.01);
    bars += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`;
  }
  s += Ln(bars, '#e4e8ec', Math.max(1, c.sx(0.06, hz - RD)), ' stroke-linecap="round"');
  // Zeitschlösser: drei runde Uhrwerke in einer Reihe, Handrad in der Mitte
  for (const du of [-0.3, 0, 0.3]) {
    const p = P3(RD + du, cy + 0.28, T + 0.012), rr = Math.max(1, c.sx(0.09, hz - RD) * 0.7);
    s += C(p[0], p[1], rr, '#f4f2ea') + C(p[0], p[1], rr, 'none', ` stroke="#5a5e66" stroke-width="${n(Math.max(0.5, rr * 0.2))}"`);
  }
  let spokes = '';
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI + 0.4;
    const p0 = P3(RD - Math.cos(a) * 0.26, cy - 0.12 - Math.sin(a) * 0.26, T + 0.02), p1 = P3(RD + Math.cos(a) * 0.26, cy - 0.12 + Math.sin(a) * 0.26, T + 0.02);
    spokes += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`;
  }
  s += Ln(spokes, '#5a6068', Math.max(1, c.sx(0.035, hz - RD)), ' stroke-linecap="round"');
  // Scharnierarm zwischen Wand und Tür
  const h0 = c.p(hx, cy + 0.45, hz + 0.05), h1 = c.p(hx, cy - 0.45, hz + 0.05), h2 = P3(0.25, cy - 0.45, T * 0.5), h3 = P3(0.25, cy + 0.45, T * 0.5);
  s += P(`M${n(h0[0])} ${n(h0[1])}L${n(h1[0])} ${n(h1[1])}L${n(h2[0])} ${n(h2[1])}L${n(h3[0])} ${n(h3[1])}z`, darken(steel, 0.45));
  return s;
}
