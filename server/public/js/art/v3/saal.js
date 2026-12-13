// Stufe 3: Säle mit vielen Menschen als echte Räume. Pressekonferenz: Blick von der Kamerabühne hinten über die
// Stuhlreihen der Journalistinnen und Journalisten (Rücken, gehobene Hände mit Telefonen und Aufnahmegeräten, Blöcke),
// Fotografen an den Seiten, Fernsehkameras auf Stativen vorn im Bild, vorn das Podium mit drei Sitzenden am Tisch
// (Namensschilder, Mikrofone, Wasser), dahinter die Logowand (Muster) und zwei Fahnen. Plenarsaal: Blick von der
// Besuchertribüne in den Saal, Sitzreihen im Halbrund steigen zur Kamera an (Stufen mit Bodenhöhe für die
// Bodenprüfung), Abgeordnete von hinten an gebogenen Pulten, unten Rednerpult mit Redner, dahinter das erhöhte
// Präsidium, an der Stirnwand Wappen und Abstimmungsanzeigen. Alle Namen und Zeichen sind erfunden.
import { lighten, darken, n, dq, P, R, C, E, Ln, O, glow } from './core.js';
import { solid, shadowBox, rq, mark } from './bau3.js';
import { seatedBack, standing, figure } from './figur.js';
import { head3, headStyle, SKIN3, HAIR3 } from './kopf.js';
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

/** Fernsehkamera auf Stativ (Profigerät mit Sucher, Gegenlichtblende, Kabel) */
function tvCam(c, X, Z, r, dir = 0) {
  c.foot('Stativ', X, 0, Z);
  const top = c.p(X, 1.45, Z), g = c.p(X, 0, Z), l = c.sx(0.42, Z), w = Math.max(0.8, c.sx(0.03, Z));
  let s = Ln(`M${n(top[0])} ${n(top[1])}L${n(g[0] - l)} ${n(g[1] + c.sx(0.06, Z))}M${n(top[0])} ${n(top[1])}L${n(g[0] + l)} ${n(g[1] + c.sx(0.06, Z))}M${n(top[0])} ${n(top[1])}L${n(g[0] + l * 0.2)} ${n(g[1] - c.sx(0.12, Z))}`, '#22252b', w);
  s += Ln(`M${n(g[0] - l * 0.6)} ${n(g[1])}L${n(g[0] + l * 0.6)} ${n(g[1])}`, '#22252b', w * 0.7);
  // Kopf mit Kamera (von hinten leicht schräg), Sucher, Objektiv mit Blende
  const a = c.p(X - 0.14, 1.78, Z), b = c.p(X + 0.14, 1.48, Z);
  s += R(a[0], a[1], b[0] - a[0], b[1] - a[1], '#1c1e24') + R(a[0], a[1], (b[0] - a[0]) * 0.22, b[1] - a[1], '#2c3038');
  const v = c.p(X + (dir || -1) * 0.2, 1.8, Z);
  s += R(Math.min(v[0], a[0]), v[1] - c.sx(0.06, Z), Math.abs(v[0] - a[0]) + c.sx(0.05, Z), c.sx(0.08, Z), '#2a2d34');
  s += P(`M${n(a[0] + (b[0] - a[0]) * 0.3)} ${n(a[1] - c.sx(0.05, Z))}h${n((b[0] - a[0]) * 0.4)}v${n(c.sx(0.05, Z))}h${n(-(b[0] - a[0]) * 0.4)}z`, '#2a2d34');
  // rote Aufnahmeleuchte
  const [lx, ly] = c.p(X + 0.1, 1.72, Z - 0.01), lr = Math.max(0.8, c.sx(0.02, Z));
  s += C(lx, ly, lr, '#ff3b30');
  hook(c, { t: 'led', x: lx, y: ly, r: lr * 2.5, col: '#ff3b30' });
  // Kabel zum Boden
  s += Ln(`M${n(g[0])} ${n(top[1] + (g[1] - top[1]) * 0.3)}Q${n(g[0] + l * 0.4)} ${n(g[1])} ${n(g[0] + l * 1.5)} ${n(g[1] + c.sx(0.05, Z))}`, '#121316', Math.max(0.6, w * 0.6));
  return s;
}

/** Sitzende von vorn hinter einem Tisch: Oberkörper, Hände auf der Platte (Podium) */
function panelist(c, X, Y, Z, r, o = {}) {
  const hm = r.range(1.25, 1.33), [x, y] = c.p(X, Y, Z), h = c.sx(hm, Z) * 1.32;
  c.foot('Stuhl', X, Y, Z);
  c.dim('Mensch sitzend', X, Y, Z, Y + hm);
  const coat = c.air(c.shade(o.coat ?? r.pick(SUITS), [0, 0, -1], 0.9), Z, 0.6);
  // Figur so hoch, dass der Kopf bei Sitzhöhe 0,46 + 0,85 m liegt; Beine verdeckt der Tisch
  const yy = y + (h * 0.24);
  return figure(c, x, yy, h, { coat, pants: '#22252c', skin: r.pick(SKIN3), hair: r.pick(HAIR3), hands: o.hands ?? [[-10, 60], [10, 60]], lit: c.side, step: 0.5, dir: o.dir ?? 1, scarf: o.tie ?? r.pick(['#8c2f2f', '#2f4a7a', '#f2f2ee', '#3a3e46']) });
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
      const hands = mid ? (pr() < 0.5 ? [[-10, 60], [16, 72]] : [[-12, 66], [12, 66]]) : pr() < 0.5 ? [[-9, 58], [9, 58]] : [[-6, 60], [8, 64]];
      items.push({ z: tz + 0.55, f: ((X, rr) => () => panelist(c, X, sh, tz + 0.55, rr, { hands, dir: X > 0 ? -1 : X < 0 ? 1 : (rr() < 0.5 ? -1 : 1) }))(X, pr.fork(`p${i}`)) });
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
      items.push({ z: Z, f: ((X, Z, rr) => () => {
        const hm = rr.range(1.68, 1.84);
        // kniend (niedriger) oder stehend, von hinten; Kamera vor dem Gesicht
        const kneel = rr() < 0.4, H = kneel ? hm * 0.68 : hm;
        const nd = c.dims?.length ?? 0;
        let s = standing(c, X, Z, rr, { hm: H, coat: rr.pick(CASUAL), back: true, hands: [[-7, 90], [7, 90]], step: 0.5, shadow: false });
        // Kniende nicht als stehende Menschen melden (sonst verschiebt sich der Maßstab der Größenprüfung)
        if (kneel && c.dims && c.dims.length > nd) c.dims[c.dims.length - 1][0] = 'Mensch kniend';
        const [cx, cy] = c.p(X, H * 0.9, Z - 0.1), cw = c.sx(0.16, Z);
        s += R(cx - cw / 2, cy - cw * 0.35, cw, cw * 0.6, '#16181c') + C(cx, cy - cw * 0.35, cw * 0.18, '#2a2d34');
        // Blitz auf der Kamera: Merkpunkt für die Animationsebene
        s += R(cx - cw * 0.2, cy - cw * 0.62, cw * 0.4, cw * 0.27, '#2a2d34');
        hook(c, { t: 'flash', x: cx, y: cy - cw * 0.5, r: Math.max(6, cw * 1.6) });
        return s;
      })(X, Z, fr.fork(`f${i}`)) });
    }
    // ------------------------------------------------ Stuhlreihen der Presse: Mittelgang, Rücken, gehobene Hände
    const ar = r.fork('presse');
    const rows = [];
    for (let z = sz0 - 1.7; z > pl.z0 - 0.4; z -= 0.95) rows.push(z);
    const zMin = (c.f * (c.camY - 1.25)) / (c.H * 1.05 - c.hz);
    rows.forEach((z, i) => {
      if (z < zMin) return;
      const halfR = Math.min(half - 0.6, ((c.W * 0.55) * z) / c.f + 0.6);
      items.push({ z, f: ((z, rr) => () => {
        let s = '';
        for (let x = -halfR; x <= halfR; x += 0.58) {
          if (Math.abs(x) < 0.5) continue;
          const xx = x + rr.range(-0.04, 0.04), [sx] = c.p(xx, 0, z);
          if (sx < -c.sx(0.4, z) || sx > c.W + c.sx(0.4, z)) continue;
          c.foot('Stuhl', xx, 0, z);
          const seat = c.p(xx, 0.46, z), back = c.p(xx, 0.9, z), w = c.sx(0.44, z);
          s += R(seat[0] - w / 2, back[1], w, seat[1] - back[1] + c.sx(0.05, z), c.air('#23262e', z, 0.5));
          if (rr() < 0.88) {
            const pose = rr.weighted([['ruhig', 4], ['tippen', 3], ['handy', mood === 'alarm' ? 3 : 1.6], ['zeigen', mood === 'alarm' ? 1.6 : 0.8], ['drehen', 1.2]]);
            const h = c.sx(rr.range(1.62, 1.84), z);
            c.dim('Mensch sitzend', xx, 0, z, 0.46 + (h / 100) * 52 * z / c.f);
            // in der Listenstufe ruhige Rücken weiter hinten vereinfacht, gehobene Hände bleiben voll
            if (c.lite && h < 240 && pose !== 'handy' && pose !== 'zeigen') s += miniBack(c, seat[0], seat[1], h, rr, rr.pick(CASUAL), '#23262e');
            else s += seatedBack(c, seat[0], seat[1], h, rr, z, { pose: pose === 'handy' ? 'zeigen' : pose, coat: rr.pick(CASUAL), phone: pose === 'handy' });
          }
        }
        return s;
      })(z, ar.fork(`r${i}`)) });
    });
    // ------------------------------------------------ Fernsehkameras auf Stativen vorn (Kamerabühne)
    const cr = r.fork('kameras');
    for (const sd of [-1, 1]) {
      const Z = pl.z0 - cr.range(0.6, 0.9), X = c.camX + sd * ((c.W * 0.4) * Z) / c.f;
      items.push({ z: Z, f: () => tvCam(c, X, Z, cr, -sd) });
    }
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
      const X = i * 0.9, Z = pz + 0.6, hm = pr.range(1.25, 1.33), [x, y] = c.p(X, ph, Z), h = c.sx(hm, Z) * 1.32;
      c.foot('Stuhl', X, ph, Z);
      s += figure(c, x, y + h * 0.24, h, { coat: c.air(pr.pick(SUITS), Z, 0.5), pants: '#22252c', skin: pr.pick(SKIN3), hair: pr.pick(HAIR3), hands: [[-9, 60], [9, 60]], lit: c.side, step: 0.5, dir: -i || 1 });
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
  items.push({ z: lz + 0.35, f: () => standing(c, 0.15, lz + 0.35, r.fork('redner'), { coat: r.pick(SUITS), hands: mood === 'alarm' ? [[-14, 78], [10, 62]] : [[-9, 62], [12, 70]], step: 0.5, shadow: false, dir: 1 }) });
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
      const br = r.fork(`bank${sd}`);
      for (let i = 0; i < 4; i++) {
        const X = X0 + sd * i * 0.85, Z = Z0 - i * 0.25;
        c.foot('Stuhl', X, 0, Z + 0.4);
        const hm = br.range(1.25, 1.33), [x, y] = c.p(X, 0, Z + 0.4), h = c.sx(hm, Z + 0.4) * 1.32;
        if (br() < 0.8) s += figure(c, x, y + h * 0.24 - c.sx(0.0, Z), h, { coat: c.air(br.pick(SUITS), Z, 0.5), pants: '#22252c', skin: br.pick(SKIN3), hair: br.pick(HAIR3), hands: [[-9, 58], [9, 58]], lit: c.side, step: 0.5, dir: -sd });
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
      for (const [X, Z] of seats) {
        const [sx] = c.p(X, Y, Z);
        if (sx < -c.sx(0.6, Z) || sx > c.W + c.sx(0.6, Z) || Z < 1) continue;
        c.foot('Stuhl', X, Y, Z);
        const [x, y] = c.p(X, Y + 0.46, Z), h = c.sx(rr.range(1.62, 1.82), Z);
        if (rr() < 0.82) {
          const pose = rr.weighted([['ruhig', 4], ['tippen', 2], ['drehen', 1.5], ['zurueck', 1], ['zeigen', mood === 'alarm' ? 1 : 0.3]]);
          const coat = rr.pick(SUITS.concat(CASUAL.slice(0, 4)));
          if (h >= (c.lite ? 260 : 190)) {
            // Sitz mit hoher Lehne vor dem Rücken (feste Bestuhlung)
            const w = c.sx(0.52, Z), b = c.p(X, Y + 0.98, Z);
            s += seatedBack(c, x, y, h, rr, Z, { pose, coat }) + `<rect x="${n(x - w / 2)}" y="${n(b[1])}" width="${n(w)}" height="${n(y - b[1] + c.sx(0.06, Z))}" rx="${n(w * 0.15)}" fill="${seatCol}"/>`;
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
  let o = `<path d="M${n(x - 9.5 * s)} ${n(y)}L${n(x - 12.5 * s)} ${n(y - 33 * s)}Q${n(x)} ${n(y - 41 * s)} ${n(x + 12.5 * s)} ${n(y - 33 * s)}L${n(x + 9.5 * s)} ${n(y)}z" fill="${coat}"/>`;
  // kleine Köpfe schlicht (Kreis mit Haarkappe), größere mit Frisur
  o += h < 45 ? C(x, y - 48 * s, 6.6 * s, skin) + P(`M${n(x - 6.9 * s)} ${n(y - 47 * s)}a${n(6.9 * s)} ${n(7.2 * s)} 0 0 1 ${n(13.8 * s)} 0z`, hk.grey ? '#c8c4bc' : hair) : head3(x, y - 48 * s, 6.6 * s, { skin, hair, style: hk.style, grey: hk.grey, back: true, lit: 1 });
  o += `<rect x="${n(x - 9 * s)}" y="${n(y - 26 * s)}" width="${n(18 * s)}" height="${n(22 * s)}" rx="${n(2 * s)}" fill="${seatCol}"/>`;
  return o;
}
