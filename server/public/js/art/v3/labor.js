// Stufe 3: Labor als echter Arbeitsraum in Zentralperspektive. Die Kamera steht im Mittelgang; Laborbänke laufen quer
// durch den Raum (links und rechts des Gangs), jede mit Unterschränken, dunkler Arbeitsplatte und einem
// Reagenzienregal in der Mitte (Flaschen aus Braunglas, Klarglas und Kunststoff). Auf den Platten Kolben, Bechergläser,
// Pipettenständer, Mikroskop, Magnetrührer, Zentrifuge und kleine Monitore. An der Rückwand Abzüge mit Glasschieber und
// Innenlicht, in der Mitte ein kleiner Wandbildschirm mit dem Inhalt der Meldung. Menschen in Kittel, Schutzbrille und
// blauen Handschuhen arbeiten hinter den Bänken (zur Kamera) und davor (von hinten), eine Person am Abzug.
// Varianten: „chip“ = Reinraum (gelbes Licht, Anzüge mit Haube und Maske, Edelstahlbänke, große Anlagen an der
// Rückwand), „quanten“ = Kryostat im Gestell vor Elektronikschränken. Stimmung: Krise = Unruhe (Hände am Kopf,
// rote Anzeigen), gute Nachricht = jemand hält einen Kolben hoch, sonst konzentriertes Arbeiten.
// Bewegung (Animationsebene): Köpfe der Arbeitenden, eine Person im Mittelgang.
import { lighten, darken, n, dq, P, R, C, Ln, O, clamp, contact } from './core.js';
import { solid, shadowBox, rq } from './bau3.js';
import { standing, figure } from './figur.js';
import { head3, headStyle, SKIN3, HAIR3 } from './kopf.js';
import { moodOf, hook, leds, papers } from './raum.js';
import { qctx, screen, fillChart, monitor, flask, microscope, cabinetFront } from './moebel.js';

/** Kamera je Ausschnitt: Brennweite, Horizont (Anteil der Bildhöhe), Augenhöhe, Vorderkante der ersten Bank */
const LCAM = {
  wide: { f: 800, hz: 0.36, y: 1.95, z0: 2.7 },
  close: { f: 940, hz: 0.4, y: 1.8, z0: 3.0 },
  low: { f: 820, hz: 0.5, y: 1.35, z0: 2.6 },
  high: { f: 760, hz: 0.27, y: 2.7, z0: 3.0 },
};
const BD = 1.5, PITCH = 2.9, AX = 0.75;
const GLOVE = '#5b8fd9';

/** Vorbereitung: Kamera, Raumtiefe, niedrige Rasterdecke, Rückwand ohne Fenster (Abzüge) */
export function laborPre(c, p, pl, r) {
  const k = LCAM[p.framing] ?? LCAM.wide;
  c.f = k.f;
  c.hz = Math.round(c.H * (k.hz + r.range(-0.015, 0.015)));
  c.camY = k.y + r.range(-0.05, 0.05);
  c.camX = r.range(-0.3, 0.3);
  pl.X = 0;
  pl.z0 = k.z0;
  pl.Z = 9.2;
  pl.half = 5.0;
  pl.yc = Math.max(c.camY + 0.6, r.range(3.0, 3.3));
  pl.wall = { x0: -4.7, x1: 4.7, y0: 0.9, y1: pl.yc - 0.3 };
  pl.noPlants = true;
}

/** Labor (kind: Inhalt des Wandbildschirms; o.feature 'quanten'); kind 'chip' ohne feature = Reinraum */
export function labor(kind, o = {}) {
  return (c, p, pl, r) => {
    const R3 = c.room3, Zw = R3.Zw, half = R3.half, Yc = R3.Yc, items = [], mood = moodOf(p);
    const quant = o.feature === 'quanten', clean = kind === 'chip' && !quant;
    const q = qctx(c, p, r.fork('inhalt'));
    const XE = half - 1.35, occ = [], bobs = [];
    const coatC = clean ? '#f4f6f8' : '#f2f4f6';
    // ------------------------------------------------ Rückwand: Abzüge bzw. Anlagen, Wandbildschirm, Elektronik
    const units = [];
    for (const [a, b] of [[-half + 0.25, -1.3], [1.3, half - 0.25]]) {
      const k = Math.max(1, Math.round((b - a) / 1.6)), w = (b - a) / k;
      for (let i = 0; i < k; i++) units.push([a + w * i + 0.03, a + w * (i + 1) - 0.03]);
    }
    const ur = r.fork('abzug');
    units.forEach(([x0, x1], i) => {
      const zf = Zw - 0.9;
      items.push({ z: zf, f: () => (quant ? rack(c, x0, x1, zf, ur.fork(`u${i}`), mood) : hood(c, x0, x1, zf, ur.fork(`u${i}`), mood, clean)) });
    });
    // Mitte: niedriger Schrank mit Spüle, darüber der Wandbildschirm
    items.push({ z: Zw - 0.62, f: () => {
      let s = solid(c, -1.2, 1.2, 0, 0.88, Zw - 0.62, Zw - 0.02, clean ? '#d8dee4' : '#e6eaee', { top: '#c8d0d8', snow: false, face: (nm, F, w) => (nm === 'front' ? cabinetFront(F, w) : '') });
      s += solid(c, -1.22, 1.22, 0.88, 0.92, Zw - 0.64, Zw - 0.02, clean ? '#aab4be' : '#30353c', { top: clean ? '#c4ccd4' : '#3a4048', snow: false });
      if (!clean) {
        // Spüle mit Schwanenhals-Armatur
        const a = c.p(0.2, 0.921, Zw - 0.45), b = c.p(0.8, 0.921, Zw - 0.2);
        s += P(dq([c.p(0.2, 0.921, Zw - 0.5), c.p(0.8, 0.921, Zw - 0.5), c.p(0.8, 0.921, Zw - 0.15), c.p(0.2, 0.921, Zw - 0.15)]), '#9aa4ae') + R(a[0] + 2, b[1], b[0] - a[0] - 4, Math.max(1, a[1] - b[1]), '#7a848e', O(0.5));
        const t = c.p(0.5, 0.92, Zw - 0.08), h = c.p(0.5, 1.28, Zw - 0.08), e = c.p(0.5, 1.2, Zw - 0.32);
        s += Ln(`M${n(t[0])} ${n(t[1])}L${n(h[0])} ${n(h[1])}Q${n(e[0])} ${n(h[1] - 3)} ${n(e[0])} ${n(e[1])}`, '#b8c0c8', Math.max(1, c.sx(0.025, Zw)));
        s += papers(c, -0.6, 0.922, Zw - 0.35, r.fork('ablage'));
      }
      return s;
    } });
    items.push({ z: Zw - 0.01, f: () => screen(c, -1.0, 1.0, quant ? 2.05 : 1.35, quant ? 2.75 : 2.45, Zw - 0.03, fillChart(c, p, q, kind)) });
    // Warnschilder neben dem Bildschirm (gelbes Dreieck, blaues Gebotsschild)
    items.push({ z: Zw - 0.02, f: () => {
      let s = '';
      const a = c.p(-1.25, 2.3, Zw - 0.02), w = c.sx(0.22, Zw);
      s += P(`M${n(a[0] - w)} ${n(a[1])}l${n(w / 2)} ${n(-w * 0.86)}l${n(w / 2)} ${n(w * 0.86)}z`, '#f2c230') + P(`M${n(a[0] - w)} ${n(a[1])}l${n(w / 2)} ${n(-w * 0.86)}l${n(w / 2)} ${n(w * 0.86)}z`, 'none', ` stroke="#222" stroke-width="${n(Math.max(0.6, w * 0.08))}"`);
      const b = c.p(1.35, 2.2, Zw - 0.02);
      s += C(b[0], b[1], w * 0.5, '#2a64b8') + C(b[0], b[1], w * 0.28, 'none', ` stroke="#fff" stroke-width="${n(Math.max(0.5, w * 0.08))}"`);
      return s;
    } });
    // ------------------------------------------------ Kryostat (Quantenlabor): Gestell, Goldstufen, Pumpe
    if (quant) {
      const fz = Zw - 2.4, fx = 0;
      items.push({ z: fz - 0.6, f: () => {
        let s = '';
        for (const dx of [-0.8, 0.8]) { c.foot('Gestell', fx + dx, 0, fz - 0.6); s += rq(c, fx + dx - 0.05, 0, fx + dx + 0.05, 2.8, fz - 0.6, '#8a929c'); }
        s += rq(c, fx - 0.85, 2.7, fx + 0.85, 2.85, fz - 0.6, '#8a929c') + rq(c, fx - 0.7, 2.55, fx + 0.7, 2.68, fz - 0.6, '#c8ccd2');
        const g = '#d9a93a';
        for (let i = 0; i < 5; i++) {
          const y = 2.5 - i * 0.36, w = 0.62 - i * 0.09;
          s += rq(c, fx - w / 2, y - 0.07, fx + w / 2, y, fz - 0.6, c.lgu([[0, lighten(g, 0.25)], [0.5, g], [1, darken(g, 0.3)]], c.p(fx - w / 2, 0, fz)[0], 0, c.p(fx + w / 2, 0, fz)[0], 0));
          for (const sx of [-0.35, 0, 0.35]) s += rq(c, fx + sx * w - 0.012, y - 0.36, fx + sx * w + 0.012, y - 0.07, fz - 0.6, darken(g, 0.15));
        }
        // Kabel in Schlaufen
        const a = c.p(fx + 0.3, 2.3, fz - 0.6), b = c.p(fx + 0.3, 0.9, fz - 0.6);
        s += Ln(`M${n(a[0])} ${n(a[1])}C${n(a[0] + 20)} ${n(a[1] + 30)} ${n(b[0] + 30)} ${n(b[1] - 20)} ${n(b[0] + 8)} ${n(b[1])}`, '#3a6ab0', Math.max(0.6, c.sx(0.015, fz)));
        // Vakuumpumpe am Boden
        s += solid(c, fx + 1.0, fx + 1.5, 0, 0.45, fz - 0.9, fz - 0.4, '#5a6a7a', { top: '#6a7a8a', snow: false });
        return s;
      } });
    }
    // ------------------------------------------------ Bankreihen quer, Menschen hinter und vor den Bänken
    const rows = [];
    for (let z = pl.z0; z < Zw - 3.0; z += PITCH) rows.push(z);
    const pr = r.fork('kittel');
    let alarmed = 0;
    rows.forEach((zf, ri) => {
      for (const [x0, x1] of [[-XE, -AX], [AX, XE]]) {
        const br = pr.fork(`b${ri}${x0 < 0 ? 'l' : 'r'}`);
        items.push({ z: zf, f: () => bench(c, x0, x1, zf, br, { clean, quant, occ, q }) });
        // hinter der Bank (zur Kamera gewandt)
        const zb = zf + BD + 0.38;
        for (let x = x0 + 0.5; x < x1 - 0.3; x += br.range(1.0, 1.5)) {
          if (!br.chance(ri === 0 ? 0.75 : 0.6)) continue;
          const X = x + br.range(-0.1, 0.1);
          let hands = br.pick([[[-8, 53], [8, 53]], [[-3, 66], [9, 55]], [[-9, 54], [4, 62]]]);
          if (mood === 'alarm' && alarmed < 2 && br.chance(0.45)) { hands = [[-6, 93], [6, 93]]; alarmed++; }
          if (mood === 'gut' && alarmed < 1 && br.chance(0.6)) { hands = [[-9, 53], [7, 88]]; alarmed++; }
          const held = hands[1][1] > 85 && hands[0][1] < 60;
          items.push({ z: zb, f: ((X, rr, hands, held) => () => person(c, X, zb, rr, { hands, clean, coatC, occ, bobs, front: true, held }))(X, br.fork(`p${x.toFixed(1)}`), hands, held) });
        }
        // vor der Bank (von hinten), nur ab der zweiten Reihe
        if (ri > 0) for (let x = x0 + 0.7; x < x1 - 0.3; x += br.range(1.3, 1.9)) {
          if (!br.chance(0.45)) continue;
          const X = x + br.range(-0.1, 0.1), Z = zf - 0.36;
          items.push({ z: Z, f: ((X, rr) => () => person(c, X, Z, rr, { hands: [[-10, 56], [10, 56]], clean, coatC, occ, bobs, front: false }))(X, br.fork(`v${x.toFixed(1)}`)) });
        }
      }
    });
    // Person am Abzug (von hinten, Hände am Schieber)
    if (units.length) {
      const [x0, x1] = units[ur.int(0, units.length - 1)], X = (x0 + x1) / 2, Z = Zw - 1.3;
      items.push({ z: Z, f: () => person(c, X, Z, ur.fork('am'), { hands: [[-8, 64], [8, 64]], clean, coatC, occ, bobs, front: false }) });
    }
    // Reinraum: gelbes Licht (Lithografie) über allem
    if (clean) items.push({ z: 0.02, f: () => R(0, 0, c.W, c.H, '#ffcc33', O(0.13)) });
    // ------------------------------------------------ Merkpunkte für die Animationsebene
    const lr = r.fork('leben');
    items.push({ z: -1, f: () => {
      const free = (b, z) => !occ.some(([x, y, w, h, oz]) => oz < z - 0.05 && x < b.x + b.w && x + w > b.x && y < b.y + b.h && y + h > b.y);
      let k = 0;
      for (const b of bobs) { if (k >= 3) break; if (free(b, b.z) && lr() < 0.7) { hook(c, { t: 'bob', x: b.x, y: b.y, w: b.w, h: b.h, svg: b.svg }); k++; } }
      // Person im Mittelgang zwischen den Bänken
      const zA = Math.max(pl.z0 + 2.2, 4.6), zB = Math.min(Zw - 2, zA + 5), X = clamp(c.camX + lr.range(-0.15, 0.15), -0.3, 0.3);
      const toward = lr() < 0.5, hm = lr.range(1.64, 1.82), [x, y] = c.p(X, 0, zA), h = c.sx(hm, zA);
      const coat = c.air(c.shade(coatC, [0, 0, -1], 0.9), zA, 0.7);
      const svg = figure(c, x, y, h, { coat, pants: clean ? coat : '#3a4050', skin: lr.pick(SKIN3), hair: lr.pick(HAIR3), back: !toward, dir: 1, step: 0.5, hands: [[-10.5, 49], [10.5, 49]], lit: c.side, labcoat: true, suit: clean, glasses: !clean, glove: GLOVE });
      hook(c, { t: 'walk', x: x - h * 0.3, y: y - h * 1.08, w: h * 0.6, h: h * 1.12, svg, vx: c.cx, vy: c.hz, k: zA / zB, toward });
      return '';
    } });
    return { items };
  };
}

/** Mensch im Kittel (bzw. Reinraumanzug); front: zur Kamera gewandt (Schutzbrille sichtbar), meldet Kopf für die Animation */
function person(c, X, Z, rr, o) {
  const skin = rr.pick(SKIN3), hair = rr.pick(HAIR3), hm = rr.range(1.62, 1.84), dir = rr() < 0.5 ? -1 : 1;
  const opt = { hm, coat: o.coatC, skin, hair, hands: o.hands, back: !o.front, dir, step: 0.5, labcoat: true, glasses: !o.clean, glove: GLOVE, suit: o.clean, shadow: false };
  if (o.clean) opt.pants = o.coatC;
  let s = standing(c, X, Z, rr, opt);
  const [x, y] = c.p(X, 0, Z), h = c.sx(hm, Z), sc = h / 100;
  o.occ.push([x - 12 * sc, y - 100 * sc, 24 * sc, 100 * sc, Z]);
  // Kolben in der erhobenen Hand (gute Nachricht)
  if (o.held && h > 30) {
    const hx = x + 7 * sc + (o.hands[1][0] - 7) * sc * 0.9, hy = y - o.hands[1][1] * sc;
    s += P(`M${n(hx - 1.2 * sc)} ${n(hy - 9 * sc)}h${n(2.4 * sc)}v${n(3.5 * sc)}l${n(3 * sc)} ${n(6 * sc)}h${n(-8.4 * sc)}l${n(3 * sc)} ${n(-6 * sc)}z`, '#dfeaf2', O(0.7)) + P(`M${n(hx - 3.4 * sc)} ${n(hy - 1.6 * sc)}h${n(6.8 * sc)}l${n(0.8 * sc)} ${n(2 * sc)}h${n(-8.4 * sc)}z`, '#3fd18a', O(0.9));
  }
  if (o.front && !o.clean && !c.lite && h * 0.066 >= 4) {
    const rad = 6.6 * sc, hx = x + 0.6 * dir * sc, hy = y - 92 * sc, hk = headStyle(`${n(x)}|${n(y)}|${skin}|${hair}`);
    const hs = head3(hx, hy, rad, { skin, hair, style: hk.style, grey: hk.grey, back: false, dir, lit: c.side, face: true })
      + `<rect x="${n(hx - 5.6 * sc)}" y="${n(y - 94.6 * sc)}" width="${n(11.2 * sc)}" height="${n(2.9 * sc)}" rx="${n(1.2 * sc)}" fill="#cfe8f4" fill-opacity=".45" stroke="#5a6a78" stroke-width="${n(0.6 * sc)}"/>`;
    o.bobs.push({ x: hx - rad * 1.45, y: hy - rad * 1.6, w: rad * 2.9, h: rad * 2.9, svg: hs, z: Z });
  }
  return s;
}

/** Laborbank quer zum Gang: Unterschränke, Arbeitsplatte, Regal in der Mitte mit Flaschen bzw. Geräten, Geräte vorn */
function bench(c, x0, x1, zf, r, o) {
  const zb = zf + BD, zm = zf + BD / 2, top = 0.91;
  c.foot('Laborbank', (x0 + x1) / 2, 0, zf);
  c.shadowOn(contact(c, (x0 + x1) / 2, 0, zm, (x1 - x0) * 1.05, BD, 0.3));
  const body = o.clean ? '#d4dae0' : '#e6eaee', plate = o.clean ? '#aeb8c2' : '#30353c';
  let s = solid(c, x0, x1, 0, 0.86, zf + 0.04, zb - 0.04, body, { snow: false, face: (nm, F, w) => (nm === 'front' ? cabinetFront(F, w) : '') });
  s += solid(c, x0 - 0.02, x1 + 0.02, 0.86, top, zf, zb, plate, { top: o.clean ? '#c4ccd4' : '#3c424a', snow: false });
  // Geräte auf der hinteren Hälfte (hinter dem Regal, zwischen Platte und Regalboden sichtbar)
  const lite = c.lite, far = c.sx(1, zf) < 70;
  const slots = (zz, step) => { const out = []; for (let x = x0 + 0.3; x < x1 - 0.25; x += step) out.push(x); return out; };
  for (const x of slots(zb - 0.35, 0.8)) if (r.chance(0.5)) s += gadget(c, x, top, zb - 0.35, r, o, far || lite, true);
  // Regal in der Mitte: Stützen, zwei Böden; Flaschen (Labor) bzw. Messgeräte (Quantenlabor); im Reinraum kein Regal
  if (!o.clean) {
    let up = '';
    for (let x = x0 + 0.05; x <= x1 - 0.04; x += Math.max(0.6, (x1 - x0 - 0.1) / Math.round((x1 - x0) / 1.2))) up += rq(c, x - 0.02, top, x + 0.02, 1.48, zm, '#9aa4ae');
    s += up;
    s += solid(c, x0 + 0.02, x1 - 0.02, 1.1, 1.13, zm - 0.16, zm + 0.16, '#dfe4e8', { top: '#eef1f4', snow: false });
    s += solid(c, x0 + 0.02, x1 - 0.02, 1.42, 1.45, zm - 0.16, zm + 0.16, '#dfe4e8', { top: '#eef1f4', snow: false });
    // Steckdosenleiste unter dem unteren Boden
    s += rq(c, x0 + 0.05, 0.95, x1 - 0.05, 1.0, zm - 0.12, '#c8ced4');
    if (o.quant) s += devices(c, x0, x1, zm - 0.1, r, far || lite, 1.13) + devices(c, x0, x1, zm - 0.1, r, far || lite, 1.45, 0.6);
    else s += bottles(c, x0, x1, 1.13, zm - 0.06, r, far || lite, 1, 0.3) + bottles(c, x0, x1, 1.45, zm - 0.06, r, far || lite, 0.6, 0.6);
    const a = c.p(x0, 1.55, zm), b = c.p(x1, 0.91, zm);
    o.occ.push([a[0], a[1], b[0] - a[0], b[1] - a[1], zm]);
  }
  // Geräte auf der vorderen Hälfte
  for (const x of slots(zf + 0.35, 0.7)) if (r.chance(o.clean ? 0.55 : 0.6)) s += gadget(c, x, top, zf + 0.33, r, o, far || lite);
  return s;
}

/** ein Gerät oder Glas auf der Arbeitsplatte */
function gadget(c, X, Y, Z, r, o, simple, rear = false) {
  const w = c.sx(1, Z);
  if (w < 6) return '';
  const k = o.clean ? r.pick(['wafer', 'mikro', 'monitor', 'kasten']) : o.quant ? r.pick(['monitor', 'kasten', 'oszi', 'kasten']) : r.pick(['kolben', 'kolben', 'becher', 'staender', 'mikro', 'monitor', 'ruehrer', 'zentrifuge', 'flasche']);
  const P2 = (x0, y0, x1, y1, col, ex = '') => rq(c, X + x0, Y + y0, X + x1, Y + y1, Z, col, ex);
  switch (k) {
    case 'kolben': return flask(c, X, Y, Z, r.pick(['#3fd18a', '#7fd4ff', '#ff8a5a', '#d9b64a', '#c58aff']), r.range(0.8, 1.2)) + (simple ? '' : flask(c, X + 0.14, Y, Z + 0.05, r.pick(['#7fd4ff', '#f2f2f2']), 0.6));
    case 'becher': return P2(-0.05, 0, 0.05, 0.13, '#dfeaf2', O(0.55)) + P2(-0.05, 0, 0.05, 0.06, r.pick(['#7fd4ff', '#ff8a5a', '#3fd18a']), O(0.8)) + (simple ? '' : P2(0.09, 0, 0.16, 0.09, '#dfeaf2', O(0.5)));
    case 'staender': {
      let s = P2(-0.14, 0, 0.14, 0.05, '#e8ecf0');
      if (!simple) { const cols = ['#ff8a5a', '#7fd4ff', '#3fd18a', '#f2c14e']; for (let i = 0; i < 6; i++) s += P2(-0.12 + i * 0.045, 0.05, -0.1 + i * 0.045, 0.15, cols[i % 4], O(0.85)); }
      return s;
    }
    case 'mikro': return microscope(c, X, Y, Z);
    // Monitore hinten stehen zu den Arbeitenden hinter der Bank: von hier die Rückseite
    case 'monitor': return rear ? P2(-0.015, 0, 0.015, 0.2, '#3a3e46') + P2(-0.2, 0.14, 0.2, 0.4, '#3a3e46') + P2(-0.18, 0.16, 0.18, 0.38, '#454a54') : monitor(c, X, Y, Z, o.q, 0.42);
    case 'ruehrer': return P2(-0.1, 0, 0.1, 0.07, '#e8ecf0') + P2(-0.06, 0.07, 0.06, 0.2, '#dfeaf2', O(0.55)) + P2(-0.06, 0.07, 0.06, 0.13, r.pick(['#7fd4ff', '#c58aff']), O(0.8)) + (simple ? '' : leds(c, c.p(X - 0.06, Y + 0.035, Z)[0], c.p(X, Y + 0.035, Z)[1], 2, w * 0.04, Math.max(0.6, w * 0.008), ['#3fd18a', '#ff5a52']));
    case 'zentrifuge': return solid(c, X - 0.2, X + 0.2, Y, Y + 0.24, Z - 0.15, Z + 0.2, '#eef0f2', { top: '#d0d6dc', snow: false }) + (simple ? '' : P2(-0.15, 0.1, -0.02, 0.17, '#1a2a3a'));
    case 'flasche': return P2(-0.05, 0, 0.05, 0.22, r.pick(['#8a4a1e', '#eef0ee', '#3a6ab0'])) + P2(-0.025, 0.22, 0.025, 0.26, '#2a2d34');
    case 'wafer': return solid(c, X - 0.12, X + 0.12, Y, Y + 0.12, Z - 0.1, Z + 0.1, '#e8eef4', { top: '#cfd8e0', snow: false }) + (simple ? '' : P2(-0.1, 0.02, 0.1, 0.1, '#7a8aa0', O(0.4)));
    case 'oszi': return solid(c, X - 0.2, X + 0.2, Y, Y + 0.22, Z - 0.1, Z + 0.15, '#cfd4da', { top: '#b8bec6', snow: false }) + P2(-0.17, 0.04, 0.02, 0.18, '#0f2a1f') + (simple ? '' : Ln(`M${n(c.p(X - 0.16, 0, Z)[0])} ${n(c.p(0, Y + 0.11, Z)[1])}q${n(w * 0.04)} ${n(-w * 0.05)} ${n(w * 0.08)} 0t${n(w * 0.08)} 0`, '#3fd18a', Math.max(0.5, w * 0.006)));
    default: return solid(c, X - 0.2, X + 0.2, Y, Y + 0.18, Z - 0.12, Z + 0.12, '#dfe3e8', { top: '#c8ced6', snow: false }) + (simple ? '' : leds(c, c.p(X - 0.15, 0, Z)[0], c.p(0, Y + 0.09, Z)[1], 3, w * 0.035, Math.max(0.6, w * 0.008), ['#3fd18a', '#f2c14e', '#3fd18a']));
  }
}

/** Flaschenreihe auf einem Regalboden (Pfade je Farbe gesammelt) */
function bottles(c, x0, x1, Y, Z, r, simple, k = 1, gap = 0.22) {
  const step = simple ? 0.14 : 0.085, body = {}, caps = {};
  const add = (m, col, d) => { m[col] = (m[col] ?? '') + d; };
  for (let x = x0 + 0.08; x < x1 - 0.06; x += step * r.range(0.85, 1.25)) {
    if (r() < gap) continue;
    const kind = r.weighted([['braun', 4], ['klar', 2], ['weiss', 3], ['blau', 1]]);
    const hh = r.range(0.12, 0.22) * k, ww = r.range(0.055, 0.085) * k;
    const a = c.p(x, Y + hh, Z), b = c.p(x + ww, Y, Z);
    if (b[0] - a[0] < 0.6) continue;
    const col = kind === 'braun' ? '#7a4220' : kind === 'klar' ? '#cfe0ea' : kind === 'weiss' ? '#eceeea' : '#3a6ab0';
    add(body, col, `M${n(a[0])} ${n(b[1])}V${n(a[1])}H${n(b[0])}V${n(b[1])}z`);
    const cw = (b[0] - a[0]) * 0.55, ch = Math.max(0.8, (b[1] - a[1]) * 0.14);
    add(caps, kind === 'weiss' ? r.pick(['#c03a2a', '#2a64b8', '#3a3e46']) : '#2a2d34', `M${n(a[0] + (b[0] - a[0] - cw) / 2)} ${n(a[1])}v${n(-ch)}h${n(cw)}v${n(ch)}z`);
  }
  let s = '';
  for (const [col, d] of Object.entries(body)) s += P(d, col, col === '#cfe0ea' ? O(0.75) : '');
  for (const [col, d] of Object.entries(caps)) s += P(d, col);
  return s;
}

/** Messgeräte im Regal (Quantenlabor) */
function devices(c, x0, x1, Z, r, simple, Y = 1.13, k = 1) {
  let s = '';
  for (let x = x0 + 0.1; x < x1 - 0.45; x += r.range(0.5, 0.8)) {
    if (r() < 0.25) continue;
    s += rq(c, x, Y, x + 0.42, Y + 0.2 * k, Z, '#cfd4da') + rq(c, x + 0.03, Y + 0.04 * k, x + 0.22, Y + 0.17 * k, Z, '#0f2a1f');
    if (!simple) s += leds(c, c.p(x + 0.28, 0, Z)[0], c.p(0, Y + 0.1, Z)[1], 2, c.sx(0.05, Z), Math.max(0.6, c.sx(0.012, Z)), ['#3fd18a', '#f2c14e']);
  }
  return s;
}

/** Abzug (Laborabzug) bzw. Anlage im Reinraum an der Rückwand */
function hood(c, x0, x1, zf, r, mood, clean) {
  const zb = c.room3.Zw - 0.02;
  c.foot('Abzug', (x0 + x1) / 2, 0, zf);
  shadowBox(c, x0, x1, zf, zb, 2.3, 0, 0.25);
  if (clean) {
    // Anlage: weißer Block mit Sichtfenster, Bedienbildschirm und Signalsäule
    let s = solid(c, x0, x1, 0, 2.2, zf, zb, '#eef0f2', { snow: false, face: (nm, F, w) => (nm === 'front' ? P(F.q(0.15, 1.0, w * 0.62, 1.7), '#2a3a4a') + P(F.q(0.15, 1.0, w * 0.62, 1.7), '#7fd4ff', O(0.18)) + P(F.q(w * 0.7, 1.2, w - 0.15, 1.55), '#1a2a3a') + P(F.q(0.05, 0.05, w - 0.05, 0.12), '#c8ced4') : '') });
    const [lx, ly] = c.p(x1 - 0.12, 2.2, zf);
    const w = c.sx(0.06, zf);
    s += R(lx - w / 2, ly - w * 6, w, w * 6, '#3a3e46') + R(lx - w / 2, ly - w * 6, w, w * 1.5, mood === 'alarm' ? '#ff3b30' : '#ff8a2a', O(0.9)) + R(lx - w / 2, ly - w * 4.5, w, w * 1.5, '#f2c14e') + R(lx - w / 2, ly - w * 3, w, w * 1.5, mood === 'alarm' ? '#5a3a3a' : '#3fd18a');
    return s;
  }
  const inner = '#d8e2ea';
  let s = solid(c, x0, x1, 0, 2.35, zf, zb, '#e2e6ea', { snow: false, face: (nm, F, w) => {
    if (nm !== 'front') return '';
    let t = P(F.q(0.08, 0.92, w - 0.08, 1.95), inner) + P(F.q(0.08, 1.88, w - 0.08, 1.95), '#fffbe8');
    t += P(F.q(0.06, 0, w - 0.06, 0.86), '#d6dce2') + P(F.q(w / 2 - 0.01, 0.06, w / 2 + 0.01, 0.8), '#9aa4ae');
    t += P(F.q(0.04, 0.86, w - 0.04, 0.92), '#30353c') + P(F.q(0.1, 2.05, w - 0.1, 2.25), '#2a3038');
    return t;
  } });
  // Geräte hinter der Scheibe, dann Glasschieber halb offen mit Griffleiste
  s += flask(c, x0 + 0.4, 0.92, zf + 0.25, r.pick(['#3fd18a', '#ff8a5a', '#7fd4ff']), 1.1) + flask(c, x0 + 0.75, 0.92, zf + 0.3, r.pick(['#d9b64a', '#c58aff']), 0.8);
  s += rq(c, x1 - 0.5, 0.92, x1 - 0.42, 1.35, zf + 0.3, '#9aa4ae');
  const sash = r.range(1.25, 1.5);
  s += rq(c, x0 + 0.08, sash, x1 - 0.08, 1.95, zf - 0.01, '#bfe0f0', O(0.38)) + rq(c, x0 + 0.08, sash - 0.04, x1 - 0.08, sash, zf - 0.02, '#8a949e');
  // Anzeige der Abluft: grün, bei Krise rot
  const [lx, ly] = c.p(x1 - 0.25, 2.15, zf - 0.01);
  s += leds(c, lx, ly, 2, -c.sx(0.08, zf), Math.max(0.8, c.sx(0.02, zf)), mood === 'alarm' ? ['#ff3b30', '#ff3b30'] : ['#3fd18a', '#f2c14e']);
  return s;
}

/** Elektronikschrank (Quantenlabor): dunkel, Einschübe mit Leuchten */
function rack(c, x0, x1, zf, r, mood) {
  const zb = c.room3.Zw - 0.02;
  c.foot('Schrank', (x0 + x1) / 2, 0, zf);
  shadowBox(c, x0, x1, zf, zb, 2.1, 0, 0.25);
  let s = solid(c, x0, x1, 0, 2.1, zf, zb, '#2a2e36', { snow: false, face: (nm, F, w) => {
    if (nm !== 'front') return '';
    let d = '';
    for (let y = 0.3; y < 1.95; y += 0.22) d += F.q(0.08, y, w - 0.08, y + 0.17);
    return P(d, '#3a3f48');
  } });
  if (c.sx(1, zf) > 40) {
    let l = '';
    for (let y = 0.38; y < 1.95; y += 0.22) { const [lx, ly] = c.p(x0 + 0.2, y, zf - 0.01); l += leds(c, lx, ly, 3, c.sx(0.06, zf), Math.max(0.6, c.sx(0.012, zf)), mood === 'alarm' ? ['#ff3b30', '#f2c14e', '#ff3b30'] : ['#3fd18a', '#3fd18a', r.pick(['#f2c14e', '#7fd4ff'])]); }
    s += l;
  }
  return s;
}
