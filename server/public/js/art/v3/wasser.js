// Stufe 3, Kulisse „Wasser“ (Hafen, Werft, Kanal, Bucht, Promenade, Fluss, Küste): die Kamera steht auf einem Kai
// bzw. einer Promenade; dahinter Wasser bis zum anderen Ufer (oder bis zum Horizont an der Küste). Alles am und auf dem
// Wasser spiegelt sich senkrecht darunter (gespiegelte Projektion an der Wasserfläche, leicht gewellt). Kräne haben
// ein Gegengewicht, Lasten hängen senkrecht am Seil, Schiffe liegen mit der Wasserlinie auf dem Wasser.
import { streetTree, lamp, bench, contact, castBox, castPole, mix, lighten, darken, n, dq, P, R, C, E, Ln, G, O, circ, glow } from './core.js';
import { building, farCity, tvTower, facadeCol } from './bauten.js';
import { strip, planter } from './stadt.js';
import { plazaGround, dappled, adColumn, bikes, kiosk, pigeons, alley, fountain } from './platz.js';
import { groundTex, texK, stains } from './material.js';
import { rockShip, hoist } from './film.js';

export const BGS = ['hafen', 'werft', 'kanal', 'bucht', 'promenade', 'fluss', 'kueste'];
const QY = 1.3;   // Höhe der Kaikante über dem Wasser (m)
const BOX = ['#b8432f', '#2d5d8c', '#c99a2e', '#3f7a52', '#8a8f96', '#7a3b5e', '#d06a2a', '#2f4a6a', '#a8b0b6'];

export function prep(c, p, r) {
  const st = { zq: Infinity, piers: [] };
  c.wst = st;
  c.ground = (X, Z) => {
    if (Z < st.zq) return QY;
    for (const q of st.piers) if (X >= q.x0 && X <= q.x1 && Z >= q.z0 && Z <= q.z1) return q.y;
    return 0;
  };
  // Wasser: hinter der Kaikante, außer auf Piers und Ufern
  c.water = (X, Z) => Z >= st.zq && !st.piers.some((q) => X >= q.x0 && X <= q.x1 && Z >= q.z0 && Z <= q.z1);
  return { standY: QY, zMax: 70 };
}

export function build(c, p, r, pl) {
  const bg = p.bg, T = c.T, st = c.wst;
  st.zq = pl.Z + Math.max(r.range(4, 9), pl.v3m ? (pl.d ?? 0) + 3 : 0);
  const zq = st.zq;
  const items = [], refl = [];
  const add = (z, f, mirror = false) => { items.push({ z, f }); if (mirror) refl.push({ z, f }); };
  st.refl = refl;   // 3D-Motive am Wasser (Kran, Schiff) tragen ihre Spiegelung hier ein
  // ------------------------------------------------ anderes Ufer
  const fr = r.fork('ufer');
  const zf = bg === 'kanal' ? 260 : bg === 'fluss' ? 320 : bg === 'kueste' ? 0 : fr.range(700, 1300);
  let far = '';
  if (zf) {
    const shore = (m) => {
      let s = '';
      const yA = c.p(0, 0, zf)[1];
      if (bg === 'fluss' || bg === 'bucht') {
        // grünes Ufer mit Hügeln und Bäumen
        let d = `M0 ${n(yA + 1)}`;
        for (let x = 0; x <= c.W; x += 40) d += `L${x} ${n(c.p(0, 6 + 8 * Math.sin(x * 0.011 + 2) + 5 * Math.sin(x * 0.03), zf)[1])}`;
        d += `L${c.W} ${n(yA + 1)}z`;
        s += P(d, c.air(c.shade(T.snow ? '#e4e9ee' : '#5d7a4a', [0, 0, -1]), zf, 0.9));
      }
      s += farCity(c, fr.fork(`s${m}`), zf, bg === 'promenade' ? 'tuerme' : bg === 'kanal' ? 'alt' : bg === 'fluss' ? 'alt' : 'buero', -1.1, 1.1, 0);
      if (bg === 'promenade' || bg === 'bucht') s += tvTower(c, ((fr.fork('tv')() - 0.5) * c.W * zf) / c.f, zf + 300);
      return s;
    };
    far += shore(0);
    refl.push({ z: zf, f: () => shore(0) });
    // Kaikante des anderen Ufers
    far += strip(c, zf - 4, zf, c.air('#5a5e66', zf), 0);
  }
  if (bg === 'bucht') {
    // Brücke über die Bucht: zwei Pylone, durchhängende Tragseile, Fahrbahn auf Hängern
    const zb = Math.min(zf - 60, 520), X0 = -360, X1 = 360;
    const bridge = () => {
      const col = c.air(c.shade('#b8443a', [0, 0, -1]), zb, 0.85);
      let s = '';
      const deck = (x) => c.p(x, 32, zb);
      s += P(dq([c.p(X0 - 300, 32, zb), c.p(X1 + 300, 32, zb), c.p(X1 + 300, 29, zb), c.p(X0 - 300, 29, zb)]), col);
      let cab = '', hang = '';
      for (const xp of [X0, X1]) { const a = c.p(xp - 5, 0, zb), b = c.p(xp + 5, 110, zb); s += R(a[0], b[1], b[0] - a[0], a[1] - b[1], col); }
      const sag = (x) => { const t = (x - X0) / (X1 - X0); return 110 - 74 * 4 * t * (1 - t); };
      for (let x = X0; x <= X1; x += 12) { const a = c.p(x, sag(x), zb); cab += (x === X0 ? 'M' : 'L') + n(a[0]) + ' ' + n(a[1]); const d = deck(x); hang += `M${n(a[0])} ${n(a[1])}V${n(d[1])}`; }
      return s + Ln(cab, col, 1.6) + Ln(hang, col, 0.6, O(0.7));
    };
    far += bridge();
    refl.push({ z: zb, f: bridge });
  }
  // ------------------------------------------------ Seiten: Kräne, Schiff, Speicher, Leuchtturm, Boote
  const sr = r.fork('seiten');
  const side = pl.x < c.W / 2 ? 1 : -1;   // Seite gegenüber dem Motiv
  if (bg === 'hafen' || bg === 'werft') {
    const xs = side * Math.max(34, Math.abs(pl.X) + pl.hw + 22, pl.basin ? side * pl.X + pl.basin : 0);
    st.piers.push({ x0: side > 0 ? xs : -1e4, x1: side > 0 ? 1e4 : xs, z0: zq, z1: 900, y: QY });
    // Pierfläche
    far += P(dq([c.p(xs, QY, zq), c.p(side * 3000, QY, zq), c.p(side * 3000, QY, 900), c.p(xs, QY, 900)]), c.air(c.shade(T.snow ? '#e6ebf0' : '#6a6c70', [0, 1, 0]), 300));
    far += P(dq([c.p(xs, QY, zq), c.p(xs, QY, 900), c.p(xs, 0, 900), c.p(xs, 0, zq)]), c.air(c.shade('#4a4c52', [-side, 0, 0]), 200));
    // Schiff am Pier: Rumpf auf dem Wasser, Aufbau achtern, Container an Deck
    const sx1 = xs - side * 2, sx0 = sx1 - side * 26, sz0 = zq + 30, sz1 = sz0 + 190;
    const ship = () => freighter(c, Math.min(sx0, sx1), Math.max(sx0, sx1), sz0, sz1, sr.fork('schiff'), side);
    add(sz0, ship, !pl.work);
    const kz = [sz0 + 20, sz0 + 80, sz0 + 140];
    for (const z of kz) add(z, ((z) => () => crane(c, xs, z, side, sr.fork(`k${n(z)}`)))(z), !pl.work);
    // Containerstapel auf dem Pier
    for (let i = 0; i < 4; i++) { const z = zq + 12 + i * 16, x = xs + side * (14 + (i % 2) * 7); add(z, ((x, z, i) => () => stack(c, x, z, sr.fork(`c${i}`)))(x, z, i), !pl.work); }
  } else if (bg === 'kanal') {
    // Speicherhäuser entlang beider Ufer (Kanal 34 m breit), lange Blöcke bis etwa 110 m Tiefe; dahinter die alte Stadt
    for (const sd of [-1, 1]) {
      // Ufer; ein 3D-Motiv mit Frachter (pl.basin) weitet den Kanal zum Hafenbecken
      const x = sd * Math.max(18, sd < 0 ? -(pl.X - pl.hw - 4) : pl.X + pl.hw + 4, pl.basin ? sd * pl.X + pl.basin + 4 : 0);
      st.piers.push({ x0: sd > 0 ? x - 4 : -1e4, x1: sd > 0 ? 1e4 : x + 4, z0: zq, z1: 900, y: QY });
      far += P(dq([c.p(x - sd * 4, QY, zq), c.p(sd * 3000, QY, zq), c.p(sd * 3000, QY, 400), c.p(x - sd * 4, QY, 400)]), c.air(c.shade(T.snow ? '#e6ebf0' : '#7a746a', [0, 1, 0]), 120));
      let z = zq + 2, i = 0;
      while (z < 88) {
        const len = sr.range(20, 30), b = { x0: sd < 0 ? x - 16 : x, x1: sd < 0 ? x : x + 16, z0: z, z1: z + len, h: sr.range(14, 20), kind: 'speicher', gable: sr.range(3, 5), Y: QY, plainFront: i > 0 };
        // Spiegelung im Wasser nur für den vordersten Speicher je Ufer (dahinter nur ein schmaler Streifen, kostet viel Text)
        add(z + len, ((b, i) => () => building(c, b, sr.fork(`sp${sd}${i}`)))(b, i), i === 0 || z < zq + 12);
        z += len + sr.range(0, 1);
        i++;
      }
    }
  } else if (bg === 'kueste') {
    // Leuchtturm auf einer Landzunge, Segelboot
    const xL = side * sr.range(160, 260), zL = 600;
    st.piers.push({ x0: xL - 80, x1: xL + 80, z0: zL - 60, z1: zL + 60, y: 4 });
    const head = () => {
      const col = c.air(c.shade(T.snow ? '#dfe5ea' : '#7a7a5a', [0, 0, -1]), zL, 0.9);
      let s = P(dq([c.p(xL - 140, 0, zL), c.p(xL - 60, 4, zL), c.p(xL + 70, 4, zL), c.p(xL + 160, 0, zL)]), col);
      const a = c.p(xL - 2.5, 4, zL), b = c.p(xL + 2.5, 28, zL), t = c.p(xL, 31, zL);
      s += P(dq([[a[0], a[1]], [a[0] + (b[0] - a[0]) * 0.15, b[1]], [b[0] - (b[0] - a[0]) * 0.15, b[1]], [b[0], a[1]]]), c.air('#f2efe8', zL, 0.8));
      s += R(a[0], (a[1] + b[1]) / 2, b[0] - a[0], (a[1] - b[1]) * 0.18, c.air('#c03a30', zL, 0.8)) + C(t[0], t[1], Math.max(1.5, c.sx(2.5, zL)), c.air('#3a3a40', zL, 0.8));
      if (T.night || T.lamps || T.wx) { s += glow({ ...c, L: 3 }, t[0], t[1], 40, '#ffe6a0', '#fffbe8', 1); c.lights.push([t[0], t[1], c.p(xL, 0, zL)[1], '#ffe6a0']); }
      c.foot('Leuchtturm', xL, 4, zL);
      return s;
    };
    add(zL, head, true);
    const bx = -side * sr.range(30, 80), bz = Math.max(sr.range(180, 320), zq + 40);
    add(bz, () => sailboat(c, bx, bz, sr.fork('boot')), true);
  } else {
    // Promenade/Fluss: ein Boot auf dem Wasser
    const bx = side * sr.range(20, 60), bz = Math.max(sr.range(90, 200), zq + 30);
    add(bz, () => (bg === 'fluss' ? barge(c, bx, bz, sr.fork('kahn')) : sailboat(c, bx, bz, sr.fork('boot'))), true);
  }
  // ------------------------------------------------ Wasser
  const water = () => waterLayer(c, zq, zf, refl, bg);
  // ------------------------------------------------ Kai bzw. Promenade vorn
  const snow = T.snow, wet = T.wet;
  const quayC = snow ? '#e8edf2' : c.shade(bg === 'promenade' || bg === 'fluss' ? '#b8ac98' : '#8a8a86', [0, 1, 0]);
  let front = '';
  let ground = strip(c, 1, zq, c.lgu([[0, c.air(quayC, zq)], [1, darken(quayC, wet ? 0.28 : 0.08)]], 0, c.p(0, QY, zq)[1], 0, c.H), QY);
  ground += strip(c, zq - 0.5, zq, c.air(lighten(quayC, 0.15), zq), QY);
  {
    let d = '';
    const fz = (z) => ((c.W / 2 + 80) * z) / c.f;
    for (let z = 2; z < zq; z *= 1.22) { const a = c.p(-fz(z), QY, z), b = c.p(fz(z), QY, z); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    if (bg === 'promenade' || bg === 'fluss') for (let x = -40; x <= 40; x += 1.6) { const a = c.p(x, QY, 1.2), b = c.p(x, QY, zq); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    ground += Ln(d, darken(quayC, 0.22), 0.7, O(snow ? 0.2 : 0.4));
  }
  ground += plazaGround(c, r.fork('platz'), zq - 0.6, quayC, QY);
  // Material: Promenade mit Plattenbelag, Kai aus Beton mit Flecken, Ölflecken und Rissen; im Schnee Trittspuren
  ground += groundTex(c, snow ? 'schnee' : bg === 'promenade' || bg === 'fluss' ? 'pflaster' : 'beton', 1, zq - 0.5, QY);
  if (!snow) ground += stains(c, r.fork('flecken'), 2, zq - 0.6, QY, { k: bg === 'promenade' || bg === 'fluss' ? 5 : 8, r1: bg === 'promenade' || bg === 'fluss' ? 2.5 : 4.5 });
  if (wet) ground += strip(c, 1, zq, c.lgu([[0, T.sky[3], 0.3], [1, T.sky[3], 0.04]], 0, c.p(0, QY, zq)[1], 0, c.H), QY);
  // Kaikante: Poller (Hafen) oder Geländer (Promenade), Laternen
  const or = r.fork('kai');
  const span = ((c.W / 2 + 60) * zq) / c.f;
  let frontLeaves = '';
  const frei = (X, Z, m = 1.5) => Z > pl.Z + (pl.v3m ? pl.d ?? 0 : 0) + 1 || Math.abs(X - pl.X) > pl.hw + m;
  if (bg === 'promenade' || bg === 'fluss' || bg === 'bucht' || bg === 'kueste') {
    add(zq - 0.4, () => railing(c, -span, span, zq - 0.4));
  } else {
    for (let X = -span + or.range(0, 6); X < span; X += or.range(8, 14)) add(zq - 0.8, ((X) => () => bollard(c, X, zq - 0.8))(X));
  }
  for (let X = -span + or.range(2, 10); X < span; X += 18) add(zq - 1.6, ((X) => () => lamp(c, X, zq - 1.6, 1))(X));
  // nachts und in der Dämmerung: Laternen nah an der Kamera am Bildrand (Lichtflecken auf dem Kai statt leerer Fläche)
  if (T.lamps) {
    const zN = Math.max(5, (c.f * (c.camY - QY)) / (c.H - c.hz - 30));
    for (const sd of [-1, 1]) {
      const Z = zN + or.range(0.5, 3), X = ((sd < 0 ? or.range(0.04, 0.14) : or.range(0.86, 0.96)) * c.W - c.cx) * Z / c.f;
      if (Z < zq - 2 && (Z < pl.Z - 2 || frei(X, Z))) add(Z, () => lamp(c, X, Z, -sd));
    }
  }
  for (const sd of [-1, 1]) {
    const Z = or.range(6, Math.max(7, zq - 3)), X = sd * or.range(5, 8);
    // pl.work: Arbeitsfläche (Containerterminal) ohne Bänke, Bäume, Kioske und Brunnen
    if (or.chance(0.5) && frei(X, Z) && !pl.work) add(Z, () => bench(c, X, Z));
    if ((bg === 'promenade' || bg === 'fluss') && or.chance(0.6)) { const Zt = or.range(7, 12), Xt = sd * or.range(7, 10); if (frei(Xt, Zt)) add(Zt, () => streetTree(c, Xt, Zt, or.fork(`b${sd}`), 7)); }
  }
  // Leben auf dem Kai: Pflanzkübel mit Bäumen am Rand, vorn Litfaßsäule, Räder oder Kiosk, Tauben, Baumschatten
  if (!pl.work) {
    const lr = r.fork('leben');
    // Beiwerk vor dem Motiv: erlaubt, wenn es seitlich neben der Bildmitte des Motivs steht oder so niedrig ist, dass
    // es im Bild unter dem Fuß des Motivs bleibt (verdeckt weder Eingang noch Logo)
    const footY = c.p(pl.X, QY, pl.Z)[1];
    const dfrei = (X2, Z2, h = 2) => { const [x2] = c.p(X2, QY, Z2), top = c.p(X2, QY + h, Z2)[1]; return frei(X2, Z2, 1.5) || Math.abs(x2 - pl.x) > c.W * 0.24 || top > footY + 6; };
    const zN = Math.max(5.5, (c.f * (c.camY - QY)) / (c.H * 0.97 - c.hz));
    for (let Z = zN * lr.range(1.4, 1.8), k = 0; Z < zq - 3 && k < 4; Z *= lr.range(1.45, 1.7), k++) {
      for (const sd of [-1, 1]) {
        const X = ((((sd < 0 ? lr.range(0.06, 0.18) : lr.range(0.82, 0.94)) * c.W) - c.cx) * Z) / c.f;
        if (!dfrei(X, Z, 3.6) || lr.chance(0.3)) continue;
        add(Z, ((X, Z, rr) => () => planter(c, X, Z, rr))(X, Z, lr.fork(`k${k}${sd}`)));
      }
    }
    const Z = zN * lr.range(1.02, 1.2), sd = lr.sign(), X = ((((sd < 0 ? lr.range(0.04, 0.1) : lr.range(0.9, 0.96)) * c.W) - c.cx) * Z) / c.f;
    const kind = lr.pick(['saeule', 'raeder', 'kiosk']);
    // c.edgeProp: Seite des Beiwerks, die große Vordergrundgruppe der Szenen stellt sich auf die andere Seite
    if (Z < zq - 3 && !pl.noProps && dfrei(X, Z, 3.2)) { c.edgeProp = sd; add(Z, () => (kind === 'saeule' ? adColumn(c, X, Z, lr) : kind === 'raeder' ? bikes(c, X, Z, lr) : kiosk(c, X, Z, lr))); }
    const zp = Math.min(zq - 2, pl.Z - 1);
    if (zp > 6) add(lr.range(6, zp), () => pigeons(c, lr.fork('tauben'), 6, zp, (X2, Z2) => dfrei(X2, Z2, 0.4)));
    ground += dappled(c, lr.fork('schatten'));
    // Baumallee, Brunnen seitlich auf dem Platz, Laub von oben in einer Ecke
    const zA = Math.max(6, (c.f * (c.camY - QY)) / (c.H - c.hz));
    if (lr.chance(0.7)) for (const [z, f] of alley(c, lr.fork('allee'), zA, Math.min(zq - 3, pl.Z + 2), (X2, Z2) => dfrei(X2, Z2, 7.5), (X2, Z2, rr, lod) => streetTree(c, X2, Z2, rr, 7.5, lod))) add(z, f);
    const zf = zA * lr.range(1.5, 2.2), xf = lr.sign() * ((c.W * 0.3 * zf) / c.f);
    if (lr.chance(0.45) && zf < Math.min(zq - 6, pl.Z - 5) && dfrei(xf, zf, 2.6)) add(zf, () => fountain(c, xf, zf, lr.fork('brunnen')));
    lr.chance(0.5);   // früher: unscharfes Laub in einer Bildecke (wirkte wie ein Fleck), Zufallszug bleibt für stabile Bilder
  }
  if (wet) {
    const pr = r.fork('pfuetzen');
    for (let i = 0; i < 2; i++) { const [x, y] = c.p(pr.range(-6, 6), QY, pr.range(4, Math.max(5, pl.Z - 1))), rx = c.sx(1.2, 6); ground += E(x, y, rx, rx * 0.18, T.sky[2], O(0.45)); c.hooks.push({ t: 'pud', x, y, rx, ry: rx * 0.18 }); }
  }
  return { far, ground, water, items, front: front + frontLeaves, walk: (X, Z) => Z > 2 && Z < zq - 1, zFront: zq, noMirror: false, people: 4 };
}

/** Wasserfläche: Himmelsspiegelung, gespiegelte Welt (gewellt), Wellenlinien, Lichtbahnen, Glitzern unter der Sonne */
function waterLayer(c, zq, zf, refl, bg) {
  const T = c.T, W = c.W, H = c.H;
  const top = zf ? c.p(0, 0, zf)[1] : c.hz, bot = c.p(0, QY, zq)[1];
  const wc = T.snow ? '#7a8a9a' : bg === 'kanal' || bg === 'fluss' ? '#3e5a5a' : '#2f5470';
  let s = R(0, top, W, bot - top + 2, c.lgu([[0, mix(T.sky[T.sky.length - 1], wc, 0.25)], [0.25, mix(T.sky[2], wc, 0.5)], [1, c.air(darken(wc, T.night ? 0.5 : 0.15), 20, 0.3)]], 0, top, 0, bot));
  c.hooks.push({ t: 'water', y0: top, y1: bot });
  // gespiegelte Welt: an der Wasserfläche (Y = 0) gespiegelte Projektion, also senkrecht unter den Dingen
  const keepS = c.shadowOn, keepL = c.lights, keepH = c.hooks;
  c.shadowOn = () => '';
  c.lights = [];
  c.hooks = [];
  c.mirror = 0;
  const m = refl.slice().sort((a, b) => b.z - a.z).map((it) => it.f()).join('');
  c.mirror = null;
  c.shadowOn = keepS; c.lights = keepL; c.hooks = keepH;
  const cl = c.clip(`M0 ${n(top)}H${W}V${n(bot)}H0z`);
  const f = c.lite ? c.filter('wr', '<feGaussianBlur stdDeviation="0.8 2.4"/>')
    : c.filter('wr3', '<feTurbulence type="fractalNoise" baseFrequency="0.004 0.09" numOctaves="2" seed="8" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="12" xChannelSelector="R" yChannelSelector="G" result="d"/><feGaussianBlur in="d" stdDeviation="0.5 1.5"/>', 'x="0" y="0" width="100%" height="100%" filterUnits="userSpaceOnUse"');
  s += G(G(m, `filter="${f}"`), `clip-path="${cl}" opacity="0.55"`);
  // Wasser wie im Foto (Fresnel): nah sieht man ins dunkle Wasser, weiter weg spiegelt es stärker den Himmel
  s += R(0, top, W, bot - top, c.lgu([[0, darken(wc, 0.2), 0], [0.55, darken(wc, 0.2), 0.08], [1, darken(wc, T.night ? 0.4 : 0.25), 0.4]], 0, top, 0, bot));
  // Wellen (material.js): Kacheln mit hellen Kämmen und dunklen Tälern, je Tiefenband verkürzt (Fluchtperspektive);
  // in der Ferne schmal und dicht, vorn breit. Bei Wind und Sturm kräftiger.
  const wk = (T.wx === 'storm' ? 1.5 : T.wet ? 1.2 : 1) * (0.8 + Math.abs(c.wind) * 0.4);
  s += groundTex(c, 'wasser', zq, zf || 3000, 0, { a: Math.min(1.3, wk) / texK(c) * (T.night ? 0.7 : 1), ratio: 1.5 });
  // Glitzerbahn unter der tiefstehenden Sonne bzw. dem Mond (senkrecht darunter)
  const sp = c.sunScreen;
  if (!T.diffuse && sp[0] > -100 && sp[0] < W + 100 && sp[1] < c.hz) s += R(0, top, W, bot - top, c.rgu([[0, T.sunCol, T.night ? 0.3 : 0.5], [1, T.sunCol, 0]], sp[0], top, 220, 2.6));
  // Lichtbahnen unter Lichtern am Wasser
  for (const [x, , wy, col] of [...c.lights, ...(c.wlights ?? [])]) {
    if (wy < top - 2 || wy > bot) continue;
    const len = Math.min(bot - wy, 30 + (wy - c.hz) * 1.5);
    s += R(x - 3, wy, 6, len, c.lgu([[0, col, 0.6], [1, col, 0]], 0, wy, 0, wy + len));
  }
  return s;
}

/** Containerbrücke: Portal auf dem Pier, Ausleger über dem Wasser, Gegengewicht auf der Landseite, Last am Seil */
function crane(c, xs, z, side, r) {
  const Y = QY, L = 16, Hp = 34, legX0 = xs + side * 4, legX1 = legX0 + side * L;
  c.foot('Kranbein', legX0, Y, z); c.foot('Kranbein', legX1, Y, z); c.foot('Kranbein', legX0, Y, z + 14); c.foot('Kranbein', legX1, Y, z + 14);
  c.shadowOn(castBox(c, Math.min(legX0, legX1), Math.max(legX0, legX1), z, z + 14, Hp, Y));
  const col = c.air(c.shade(r.pick(['#3d7f9a', '#c98a2b', '#b8443a', '#4f6d4f']), [0, 0, -1]), z, 0.85), dk = darken(col, 0.3);
  const lw = Math.max(1, c.sx(1, z));
  let s = '';
  for (const zz of [z + 14, z]) {
    const a = c.p(legX0, Y, zz), b = c.p(legX1, Y, zz), at = c.p(legX0, Y + Hp, zz), bt = c.p(legX1, Y + Hp, zz);
    const cc = zz === z ? col : dk;
    s += Ln(`M${n(a[0])} ${n(a[1])}L${n(at[0])} ${n(at[1])}M${n(b[0])} ${n(b[1])}L${n(bt[0])} ${n(bt[1])}M${n(at[0])} ${n(at[1])}L${n(bt[0])} ${n(bt[1])}`, cc, lw * 1.4);
    // Querverband
    const m0 = c.p(legX0, Y + Hp * 0.45, zz), m1 = c.p(legX1, Y + Hp * 0.45, zz);
    s += Ln(`M${n(m0[0])} ${n(m0[1])}L${n(m1[0])} ${n(m1[1])}M${n(a[0])} ${n(a[1])}L${n(m1[0])} ${n(m1[1])}`, cc, lw * 0.7);
  }
  // Ausleger: über das Wasser (Gegenrichtung von side) und kurz nach hinten mit Gegengewicht
  const zb = z + 7, yb = Y + Hp + 3;
  const out = legX0 - side * 38, back = legX1 + side * 14;
  const p0 = c.p(out, yb, zb), p1 = c.p(back, yb, zb), q0 = c.p(out, yb + 2.4, zb), q1 = c.p(back, yb + 2.4, zb);
  s += P(dq([p0, p1, q1, q0]), col);
  let truss = '';
  for (let x = Math.min(out, back); x < Math.max(out, back); x += 4) { const a = c.p(x, yb, zb), b = c.p(x + 2, yb + 2.4, zb), e = c.p(x + 4, yb, zb); truss += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}L${n(e[0])} ${n(e[1])}`; }
  if (c.sx(1, zb) > 1.2) s += Ln(truss, dk, lw * 0.5, O(0.8));
  // Spitze mit Abspannung zum Portalkopf
  const apex = c.p(legX0 + side * L * 0.5, yb + 14, zb);
  s += Ln(`M${n(apex[0])} ${n(apex[1])}L${n(q0[0])} ${n(q0[1])}M${n(apex[0])} ${n(apex[1])}L${n(q1[0])} ${n(q1[1])}M${n(apex[0])} ${n(apex[1])}V${n(c.p(0, Y + Hp, zb)[1])}`, dk, lw * 0.6);
  // Gegengewicht (Block am landseitigen Ende)
  const g0 = c.p(back - side * 5, yb - 4, zb), g1 = c.p(back, yb, zb);
  s += R(Math.min(g0[0], g1[0]), g1[1], Math.abs(g1[0] - g0[0]), g0[1] - g1[1], c.air('#4a4c52', zb, 0.8));
  // Laufkatze mit senkrecht hängender Last (Container) über dem Schiff
  const tx = legX0 - side * r.range(12, 30), t = c.p(tx, yb, zb), hookY = Y + r.range(8, 22), h = c.p(tx, hookY, zb);
  const cw = c.sx(6, zb), ch = c.sx(2.6, zb), boxCol = c.air(r.pick(BOX), zb, 0.8);
  const ropes = () => Ln(`M${n(t[0] - c.sx(0.6, zb))} ${n(t[1])}V${n(h[1])}M${n(t[0] + c.sx(0.6, zb))} ${n(t[1])}V${n(h[1])}`, '#2a2a2e', Math.max(0.5, lw * 0.25));
  const load = () => R(h[0] - cw / 2, h[1], cw, ch, boxCol);
  if (c.film && c.mirror == null) {
    // Bewegtbild: die Last hebt sich und senkt sich wieder (Seile kürzer und länger); Laufkatze und Ausleger stehen
    const lift = -c.sx(Math.min(5, (hookY - Y) * 0.4), zb);
    s += R(t[0] - c.sx(1.5, zb), t[1] - c.sx(0.5, zb), c.sx(3, zb), c.sx(1.4, zb), dk);
    s += hoist(c, z, [t[0] - c.sx(0.8, zb), t[1], t[0] + c.sx(0.8, zb), h[1]], [h[0] - cw / 2 - 1, h[1] - 1, h[0] + cw / 2 + 1, h[1] + ch + 1], lift, ropes, load, `kran${n(z)}`);
  } else {
    s += R(t[0] - c.sx(1.5, zb), t[1] - c.sx(0.5, zb), c.sx(3, zb), c.sx(1.4, zb), dk) + ropes();
    s += load();
  }
  if (c.T.night || c.T.lamps) { s += glow({ ...c, L: 3 }, t[0], t[1] + c.sx(1, zb), Math.max(6, c.sx(5, zb)), '#ffe0a0', '#fff8e0', 0.9); c.lights.push([t[0], t[1], c.p(tx, 0, zb)[1], '#ffe0a0']); }
  return s;
}

/** Containerstapel auf dem Boden */
function stack(c, x, z, r) {
  const Y = c.ground(x, z);
  c.foot('Container', x, Y, z);
  let s = '';
  const n2 = r.int(2, 4);
  c.shadowOn(castBox(c, x - 3, x + 3, z, z + 12, n2 * 2.6, Y) + contact(c, x, Y, z + 6, 6.5, 12, 0.35));
  for (let j = 0; j < n2; j++) {
    const col = r.pick(BOX);
    s += c.box(x - 3, x + 3, Y + j * 2.6, Y + (j + 1) * 2.6, z, z + 12, (nm, F, w, h, nv) => {
      let f = P(F.q(0, 0, w, h), c.air(c.shade(col, nv), z));
      if (nm !== 'top' && c.sx(1, z) > 1) { let d = ''; for (let a = 0.4; a < w; a += 0.6) { const p0 = F.pt(a, 0.15), p1 = F.pt(a, h - 0.15); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; } f += Ln(d, darken(col, 0.3), 0.5, O(0.5)); }
      return f;
    });
  }
  return s;
}

/** Frachter längs zum Pier: Rumpf mit Wasserlinie auf Y = 0, Container an Deck, Aufbau achtern */
function freighter(c, x0, x1, z0, z1, r, side) {
  c.foot('Schiff', (x0 + x1) / 2, 0, z0);
  c.ship('Frachter', x0, x1, z0, z1);
  const hull = c.shade('#2f3a4a', [0, 0, -1]);
  let s = c.box(x0, x1, 0, 9, z0, z1, (nm, F, w, h, nv) => P(F.q(0, 0, w, h), c.air(c.shade(nm === 'top' ? '#6a5a4a' : '#2f3a4a', nv), z0, 0.9)) + (nm !== 'top' ? P(F.q(0, 0, w, 1.6), c.air('#8a2f2a', z0, 0.9)) : ''));
  // Container an Deck in Reihen
  for (let z = z0 + 30; z < z1 - 10; z += 13) {
    const k = r.int(2, 5);
    for (let j = 0; j < k; j++) s += c.box(x0 + 2, x1 - 2, 9 + j * 2.6, 9 + (j + 1) * 2.6, z, z + 12, (nm, F, w, h, nv) => P(F.q(0, 0, w, h), c.air(c.shade(BOX[(j * 3 + Math.round(z)) % BOX.length], nv), z, 0.9)));
  }
  // Aufbau am Bug (zur Kamera hin)
  s += c.box(x0 + 3, x1 - 3, 9, 26, z0 + 4, z0 + 18, (nm, F, w, h, nv) => {
    let f = P(F.q(0, 0, w, h), c.air(c.shade('#e8e4dc', nv), z0, 0.9));
    if (nm === 'front') { let d = ''; for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) d += F.q(1 + i * (w - 2) / 6, 2 + j * 3.6, 1 + i * (w - 2) / 6 + 1.6, 3.2 + j * 3.6); f += P(d, c.air(c.T.night ? '#ffcf7a' : '#2a3550', z0, 0.8)); }
    return f;
  });
  if (c.T.night || c.T.lamps) { const t = c.p((x0 + x1) / 2, 28, z0 + 10); s += glow({ ...c, L: 3 }, t[0], t[1], 8, '#ffffff', '#ffffff', 0.9); }
  return s;
}

/** Segelboot auf dem Wasser, Mast senkrecht, Segel im Wind */
function sailboat(c, X, Z, r) {
  if (c.film && c.mirror == null) { const a = c.p(X - 5, 13, Z), b = c.p(X + 5.5, -0.6, Z); return rockShip(c, Z, [a[0], a[1], b[0], b[1]], c.sx(0.18, Z), 1.4, () => sailboatRaw(c, X, Z, r), `boot${n(X)}`); }
  return sailboatRaw(c, X, Z, r);
}
function sailboatRaw(c, X, Z, r) {
  c.foot('Boot', X, 0, Z);
  c.ship('Segelboot', X - 4, X + 4, Z, Z + 1.5);
  const a = c.p(X - 4, 0, Z), b = c.p(X + 4, 0, Z), d = c.p(X + 3.3, 1.2, Z), e = c.p(X - 3.6, 1.2, Z), m = c.p(X, 12, Z), mb = c.p(X, 1.2, Z);
  const dir = c.wind >= 0 ? 1 : -1, sail = c.p(X + dir * 4.2, 1.8, Z);
  let s = P(dq([e, d, b, a]), c.air('#f2efe8', Z, 0.9)) + Ln(`M${n(mb[0])} ${n(mb[1])}L${n(m[0])} ${n(m[1])}`, c.air('#3a3a40', Z, 0.9), Math.max(0.6, c.sx(0.15, Z)));
  s += P(`M${n(m[0])} ${n(m[1] + 1)}Q${n((m[0] + sail[0]) / 2 + dir * c.sx(1.2, Z))} ${n((m[1] + sail[1]) / 2)} ${n(sail[0])} ${n(sail[1])}L${n(mb[0])} ${n(sail[1])}z`, c.air('#faf6ee', Z, 0.85));
  return s;
}
/** Lastkahn auf dem Fluss */
function barge(c, X, Z, r) {
  if (c.film && c.mirror == null) { const a = c.p(X - 21, 7.5, Z), b = c.p(X + 21, -0.6, Z); return rockShip(c, Z, [a[0], a[1], b[0], b[1]], c.sx(0.1, Z), 0.35, () => bargeRaw(c, X, Z, r), `kahn${n(X)}`); }
  return bargeRaw(c, X, Z, r);
}
function bargeRaw(c, X, Z, r) {
  c.foot('Kahn', X, 0, Z);
  c.ship('Lastkahn', X - 20, X + 20, Z, Z + 9);
  return c.box(X - 20, X + 20, 0, 2.6, Z, Z + 9, (nm, F, w, h, nv) => P(F.q(0, 0, w, h), c.air(c.shade(nm === 'top' ? '#5a4a3a' : '#3a3e46', nv), Z, 0.9)))
    + c.box(X + 12, X + 18, 2.6, 6.5, Z + 1, Z + 8, (nm, F, w, h, nv) => P(F.q(0, 0, w, h), c.air(c.shade('#e8e4dc', nv), Z, 0.9)));
}
/** Poller an der Kaikante */
function bollard(c, X, Z) {
  c.foot('Poller', X, QY, Z);
  const [x, y] = c.p(X, QY, Z), w = c.sx(0.36, Z), h = c.sx(0.6, Z);
  c.shadowOn(contact(c, X, QY, Z, 0.6, 0.6, 0.35) + castPole(c, X, Z, 0.6, 0.36, QY));
  return R(x - w / 2, y - h, w, h, c.air('#2e3036', Z, 0.8)) + E(x, y - h, w * 0.75, w * 0.25, c.air('#3a3d44', Z, 0.8));
}
/** Geländer an der Kante (Pfosten stehen auf dem Kai) */
function railing(c, x0, x1, Z) {
  let posts = '', top = '';
  for (let x = x0; x <= x1; x += 2.2) { c.foot('Geländerpfosten', x, QY, Z); const a = c.p(x, QY, Z), b = c.p(x, QY + 1.05, Z); posts += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  const a = c.p(x0, QY + 1.05, Z), b = c.p(x1, QY + 1.05, Z), m0 = c.p(x0, QY + 0.55, Z), m1 = c.p(x1, QY + 0.55, Z);
  top = `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}M${n(m0[0])} ${n(m0[1])}L${n(m1[0])} ${n(m1[1])}`;
  const col = c.air('#2e3440', Z, 0.6);
  return Ln(posts, col, Math.max(0.8, c.sx(0.06, Z))) + Ln(top, col, Math.max(1, c.sx(0.07, Z)));
}
