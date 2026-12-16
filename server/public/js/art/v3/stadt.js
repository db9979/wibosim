// Stufe 3, Kulisse „Stadt“ (Skyline, Bankenviertel, Altstadt, Vorstadt): ein Platz mit Pflaster in Fluchtperspektive,
// dahinter eine Querstraße mit Autos und eine Häuserzeile, seitlich Straßenwände, Bäume, Laternen, Bänke und Fahnen.
// Das Hauptmotiv steht frei auf dem Platz; vor ihm bleibt die Sicht frei.
import { streetTree, lamp, bench, flag, contact, mix, lighten, darken, n, dq, P, R, Ln, O } from './core.js';
import { building, car, farCity, tvTower, facadeCol } from './bauten.js';
import { plazaGround, dappled, adColumn, bikes, kiosk, pigeons, alley, fountain } from './platz.js';
import { groundTex, roadWear, stains } from './material.js';
import { driveBy, occluder } from './film.js';

export const BGS = ['skyline', 'bankenviertel', 'altstadt', 'vorstadt'];
const CARS = ['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40', '#c8a040', '#4f6d4f', '#9aa2ac'];

export function prep(c) {
  c.ground = () => 0;
  return { standY: 0, zMax: 120 };
}

/** Bodenstreifen zwischen den Tiefen z0 und z1 über die ganze Bildbreite */
export const strip = (c, z0, z1, fill, Y = 0, ex = '') => {
  const a = (z) => ((c.W / 2 + 80) * z) / c.f;
  return P(dq([c.p(-a(z0) + c.camX, Y, z0), c.p(a(z0) + c.camX, Y, z0), c.p(a(z1) + c.camX, Y, z1), c.p(-a(z1) + c.camX, Y, z1)]), fill, ex);
};

export function build(c, p, r, pl) {
  const bg = p.bg, T = c.T;
  // hinter einem tiefen 3D-Motiv (Gebäude) beginnt die Querstraße erst hinter seiner Rückseite
  const Zb = pl.Z + Math.max(r.range(14, 26), pl.v3m ? (pl.d ?? 0) + 13 : 0);
  const items = [];
  const add = (z, f) => items.push({ z, f });
  // ------------------------------------------------ Ferne
  const fr = r.fork('fern');
  let far = '';
  if (bg === 'skyline' || bg === 'bankenviertel') {
    far += farCity(c, fr, 2400, 'tuerme') + farCity(c, fr.fork('m'), 1200, 'buero');
    if (bg === 'skyline' || fr.chance(0.4)) far += tvTower(c, fr.range(-0.8, 0.8) * (c.W / 2) * 1800 / c.f, 1800);
  } else if (bg === 'altstadt') far += farCity(c, fr, 1500, 'alt') + farCity(c, fr.fork('n'), 700, 'alt');
  else far += farCity(c, fr, 1600, 'flach') + farCity(c, fr.fork('n'), 600, 'flach');
  // ------------------------------------------------ Boden: Platz, Gehweg, Querstraße
  const zr0 = Zb - 11, zr1 = Zb - 1.5;
  const snow = T.snow, wet = T.wet;
  const paveC = snow ? '#e8edf2' : c.shade(bg === 'altstadt' ? '#b8a48a' : bg === 'vorstadt' ? '#a8a49a' : '#b4b0a8', [0, 1, 0]);
  const roadC = snow ? '#c8ced6' : c.shade(wet ? '#3a3e46' : '#55585e', [0, 1, 0]);
  let ground = R(0, c.hz - 2, c.W, c.H - c.hz + 2, c.air(paveC, 60, 0.6));
  ground += strip(c, 1, zr0, c.lgu([[0, c.air(paveC, zr0)], [1, darken(paveC, wet ? 0.25 : 0.05)]], 0, c.p(0, 0, zr0)[1], 0, c.H));
  ground += strip(c, zr0, zr0 + 0.25, c.air(lighten(paveC, 0.2), zr0)) + strip(c, zr0 + 0.25, zr1, c.air(roadC, Zb)) + strip(c, zr1, Zb + 60, c.air(paveC, Zb));
  // Fahrbahnmarkierung (gestrichelte Mittellinie)
  if (!snow) {
    let d = '';
    const zm = (zr0 + zr1) / 2, a = ((c.W / 2 + 80) * zm) / c.f;
    for (let x = -a; x < a; x += 6) d += dq([c.p(x, 0, zm - 0.08), c.p(x + 3, 0, zm - 0.08), c.p(x + 3, 0, zm + 0.08), c.p(x, 0, zm + 0.08)]);
    ground += P(d, c.air('#f0ede4', zm), O(0.8));
  }
  // Pflasterfugen in Fluchtperspektive (Querfugen nach Tiefe, Längsfugen zum Fluchtpunkt)
  {
    let d = '';
    const fz = (z) => ((c.W / 2 + 80) * z) / c.f;
    for (let z = 2; z < zr0; z *= 1.16) { const a = c.p(-fz(z), 0, z), b = c.p(fz(z), 0, z); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    for (let x = -60; x <= 60; x += 2.5) { const a = c.p(x, 0, 1.2), b = c.p(x, 0, zr0); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    ground += Ln(d, darken(paveC, 0.22), c.lite ? 0.8 : 0.7, O(snow ? 0.2 : 0.45));
  }
  ground += plazaGround(c, r.fork('platz'), zr0, paveC);
  // Materialien (material.js): Platten mit Körnung und Flecken, Asphalt mit Splitt, Flicken, Rissen und Fahrspuren;
  // im Schnee Verwehungen und Trittspuren, auf der Fahrbahn dunkle Reifenspuren
  ground += groundTex(c, snow ? 'schnee' : 'pflaster', 1, zr0) + groundTex(c, snow ? 'schnee' : 'asphalt', zr0 + 0.25, zr1, 0, { a: snow ? 0.6 : 1 });
  ground += roadWear(c, zr0 + 0.25, zr1, [zr0 + 1.2, zr0 + 5]);
  if (!snow) ground += stains(c, r.fork('flecken'), 2, zr0 - 0.5, 0, { k: 7 }) + stains(c, r.fork('oel'), zr0 + 0.6, zr1 - 0.4, 0, { k: 3, r0: 0.4, r1: 1.1, light: 0, dark: 1.4 });
  if (wet) {
    // nasser Platz spiegelt den hellen Himmel; Pfützen
    ground += strip(c, 1, zr0, c.lgu([[0, T.sky[3], 0.35], [1, T.sky[3], 0.05]], 0, c.p(0, 0, zr0)[1], 0, c.H));
    const pr = r.fork('pfuetzen');
    for (let i = 0; i < 3; i++) {
      const X = pr.range(-8, 8), Z = pr.range(4, Math.max(5, pl.Z - 2)), [x, y] = c.p(X, 0, Z), rx = c.sx(pr.range(0.8, 1.6), Z), ry = Math.max(2, rx * 0.18);
      ground += `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${T.sky[2]}" opacity=".45"/>`;
      c.hooks.push({ t: 'pud', x, y, rx, ry });
    }
  }
  // hinter einem hohen 3D-Motiv ganz verdeckte Dinge weglassen (Bildausschnitt x0…x1 und Oberkante im Bild unter der
  // Oberkante des Motivs); spart Text und Zeichenzeit, das Bild bleibt gleich
  const hidden = (x0, x1, top, Z) => {
    if (!pl.v3m || !pl.dims || Z <= pl.Z + (pl.d ?? 0)) return false;
    // pl.hide: [x0, x1] des verdeckenden Gebäudes, wenn es nicht mittig über pl.hw liegt (Laden an der Straßenecke)
    const a = c.p(pl.hide?.[0] ?? pl.X - pl.hw, 0, pl.Z), b = c.p(pl.hide?.[1] ?? pl.X + pl.hw, pl.dims.h * 0.92, pl.Z), q0 = c.p(x0, top, Z), q1 = c.p(x1, 0, Z);
    return q0[0] > a[0] + 2 && q1[0] < b[0] - 2 && q0[1] > b[1] + 2;
  };
  // ------------------------------------------------ Häuserzeile hinter der Straße
  const br = r.fork('zeile');
  const span = ((c.W / 2 + 120) * Zb) / c.f;
  let x = -span;
  while (x < span) {
    const vor = bg === 'vorstadt';
    const w = vor ? br.range(9, 12) : br.range(12, 22);
    let h, kind = 'alt', gable = 0, col = facadeCol(br), warn = false;
    if (bg === 'bankenviertel') { kind = br.chance(0.45) ? 'glas' : 'bank'; h = kind === 'glas' ? br.range(48, 110) : br.range(20, 30); warn = kind === 'glas' && h > 70; col = kind === 'bank' ? mix('#d8d0c0', col, 0.3) : col; }
    else if (bg === 'skyline') { kind = br.chance(0.3) ? 'glas' : 'buero'; h = kind === 'glas' ? br.range(40, 80) : br.range(18, 32); warn = h > 60; }
    else if (bg === 'altstadt') { kind = 'alt'; h = br.range(11, 16); gable = br.range(4, 7); }
    else { kind = 'haus'; h = br.range(5.5, 7); gable = br.range(2.6, 3.6); }
    const b = { x0: x, x1: x + w, z0: Zb + (vor ? br.range(2, 6) : 0), z1: Zb + br.range(12, 18), h, kind, col, gable, warn, shop: !vor && kind !== 'glas' && br.chance(0.7) ? br.pick([c.pal.a1, c.pal.a3, '#b8413c', '#2f6e5e', '#3b5a8c']) : null };
    if (!hidden(b.x0, b.x1, b.h + gable, b.z0)) add(b.z0, ((b, rr) => () => building(c, b, rr))(b, br.fork(`b${n(x)}`)));
    x += w + (vor ? br.range(4, 8) : br.range(0, 1.5));
  }
  // ------------------------------------------------ Seitliche Häuserwände (lassen das Motiv frei)
  const sr = r.fork('seiten');
  const sides = bg === 'vorstadt' ? [] : sr.chance(0.75) ? [-1, 1] : [sr.sign()];
  const sideFoot = [];   // Grundrisse der seitlichen Häuser: dort geht und steht niemand
  for (const sd of sides) {
    const edge = sd < 0 ? Math.min(-11, pl.X - pl.hw - 5) : Math.max(11, pl.X + pl.hw + 5);
    let z = sr.range(2, 6);
    let i = 0;
    while (z < zr0 - 1) {
      const len = Math.min(zr0 - 1 - z, sr.range(10, 18)), h = bg === 'bankenviertel' ? sr.range(18, 34) : bg === 'skyline' ? sr.range(16, 28) : sr.range(12, 17);
      const kind = bg === 'bankenviertel' && sr.chance(0.3) ? 'glas' : bg === 'altstadt' ? 'alt' : sr.chance(0.5) ? 'alt' : 'buero';
      const b = { x0: sd < 0 ? edge - 14 : edge, x1: sd < 0 ? edge : edge + 14, z0: z, z1: z + len, h, kind, col: facadeCol(sr), shop: kind !== 'glas' ? sr.pick([c.pal.a1, c.pal.a2, '#b8413c', '#2f6e5e', '#3b5a8c']) : null };
      sideFoot.push(b);
      add(z + len, () => building(c, b, sr.fork(`s${sd}${i}`)));
      z += len;
      i++;
    }
  }
  // Bewegtbild: die Seitenhäuser verdecken, was hinter ihrer Front quer aus der Seitenstraße kommt (je Meter Tiefe
  // ein Streifen bis zur Hauskante)
  if (c.film) for (const b of sideFoot) {
    const ex = b.x1 <= 0 ? b.x1 : b.x0;
    for (let z = Math.max(b.z0, 1.5); z <= b.z1; z += 1) {
      const [xe, yb] = c.p(ex, c.ground(ex, z), z), yt = c.p(ex, c.ground(ex, z) + b.h, z)[1];
      if (b.x1 <= 0) occluder(c, z, -4000, xe - 1, yt, yb); else occluder(c, z, xe + 1, 6000, yt, yb);
    }
  }
  // ------------------------------------------------ Bäume, Laternen, Autos, Bänke, Fahnen
  const or = r.fork('dinge');
  let frontLeaves = '';
  const frei = (X, Z, m = 1.5) => Z > pl.Z + (pl.v3m ? pl.d ?? 0 : 0) + 1 || Math.abs(X - pl.X) > pl.hw + m;
  for (let X = -span; X < span; X += or.range(9, 14)) {
    const Z = zr0 - 1.2;
    // pl.noTrees: das Motiv pflanzt seine Bäume selbst (Straßenszenen in v3/szenen.js)
    if ((bg !== 'bankenviertel' || or.chance(0.5)) && !pl.noTrees && !hidden(X - 3, X + 3, 9, Z)) add(Z, ((X) => () => streetTree(c, X, Z, or.fork(`t${n(X)}`), bg === 'vorstadt' ? 8 : 7))(X));
  }
  for (let X = -span + or.range(0, 8); X < span; X += 16) { const Z = zr0 - 0.6; if (!hidden(X - 1, X + 2, 5.5, Z)) add(Z, ((X) => () => lamp(c, X, Z, 1))(X)); }
  const nc = or.int(1, 3);
  for (let i = 0; i < nc; i++) {
    const lane = or.chance(0.5), Z = lane ? zr0 + 1.2 : zr0 + 5, dir = lane ? -1 : 1, X = or.range(-span * 0.8, span * 0.8), col = or.pick([...CARS, c.pal.a1]);
    add(Z, () => driveBy(c, X, c.ground(X, Z), Z, dir, 9, 2.15, 1.42, () => car(c, X, Z, dir, col, or), `sc${i}`));
  }
  // Bewegtbild: Radfahrer am rechten Rand beider Fahrspuren
  c.film?.roads.push({ z: zr0 + 0.75, dir: -1 }, { z: zr1 - 0.75, dir: 1 });
  // Vordergrund: Bäume und Bänke am Rand, abseits des Motivs
  for (const sd of [-1, 1]) {
    if (!or.chance(0.65)) continue;
    const Z = or.range(7, 13), X = sd * or.range(7.5, 10) * (Z / 9);
    if (frei(X, Z, 3) && !pl.noTrees) add(Z, () => streetTree(c, X, Z, or.fork(`v${sd}`), 7.5));
    const Zb2 = or.range(5, 9), Xb = sd * or.range(4, 6);
    if (frei(Xb, Zb2, 2.5) && or.chance(0.6)) add(Zb2, () => bench(c, Xb, Zb2));
  }
  // Vorplatz: steht das Motiv weit hinten, möblieren Laternen, Pflanzkübel, Bänke und Poller die Tiefe davor (am Rand,
  // die Sichtachse zum Motiv bleibt frei); nachts liegen dort die Lichtflecken der Laternen
  {
    const pr = r.fork('vorplatz');
    const zNear = Math.max(6, (c.f * c.camY) / (c.H - c.hz - 20));
    let k = 0;
    // pl.noPlaza: das Motiv füllt den Platz davor selbst (z. B. die Schlange vor der Jobbörse)
    for (let Z = zNear + pr.range(0.5, 2); !pl.noPlaza && Z < Math.min(pl.Z - 3, zr0 - 3); Z *= pr.range(1.45, 1.75), k++) {
      for (const sd of [-1, 1]) {
        const sx = sd < 0 ? pr.range(0.05, 0.2) : pr.range(0.8, 0.95), X = ((sx * c.W - c.cx) * Z) / c.f;
        // vor dem Motiv nur am Bildrand (Sichtachse frei), neben ihm nicht im Grundriss
        if (Z > pl.Z - 3 && !frei(X, Z, 2)) continue;
        const kind = (k + (sd > 0 ? 1 : 0)) % 3;
        if (kind === 0) add(Z, ((X, Z, sd) => () => lamp(c, X, Z, -sd))(X, Z, sd));
        else if (kind === 1) add(Z, ((X, Z, rr) => () => planter(c, X, Z, rr))(X, Z, pr.fork(`k${k}${sd}`)));
        else if (pr.chance(0.6)) add(Z, ((X, Z) => () => bench(c, X, Z))(X, Z));
        else add(Z, ((X, Z) => () => bollards(c, X, Z))(X, Z));
      }
    }
  }
  // Vordergrund am Bildrand: Litfaßsäule, Fahrradständer oder Kiosk (Tiefe); Tauben auf dem Pflaster; Baumschatten
  {
    const lr = r.fork('leben');
    // Beiwerk vor dem Motiv: erlaubt, wenn es seitlich neben der Bildmitte des Motivs steht oder so niedrig ist, dass
    // es im Bild unter dem Fuß des Motivs bleibt (verdeckt weder Eingang noch Logo)
    const footY = c.p(pl.X, 0, pl.Z)[1];
    const dfrei = (X2, Z2, h = 2) => { const [x2] = c.p(X2, 0, Z2), top = c.p(X2, 0 + h, Z2)[1]; return frei(X2, Z2, 1.5) || Math.abs(x2 - pl.x) > c.W * 0.24 || top > footY + 6; };
    const Z = Math.max(5.5, (c.f * c.camY) / (c.H * 0.97 - c.hz)) * lr.range(1.05, 1.25), sd = lr.sign();
    const X = ((((sd < 0 ? lr.range(0.04, 0.1) : lr.range(0.9, 0.96)) * c.W) - c.cx) * Z) / c.f;
    const kind = lr.pick(['saeule', 'raeder', 'kiosk']);
    // pl.noProps: das Motiv stellt seinen Vordergrund selbst (Börsenplatz mit Skulptur)
    // c.edgeProp: Seite des Beiwerks, die große Vordergrundgruppe der Szenen stellt sich auf die andere Seite
    if (Z < zr0 - 3 && !pl.noProps && dfrei(X, Z, 3.2)) { c.edgeProp = sd; add(Z, () => (kind === 'saeule' ? adColumn(c, X, Z, lr) : kind === 'raeder' ? bikes(c, X, Z, lr) : kiosk(c, X, Z, lr))); }
    const zp = Math.min(zr0 - 3, pl.Z - 1);
    if (zp > 6) add(lr.range(6, zp), () => pigeons(c, lr.fork('tauben'), 6, zp, (X2, Z2) => dfrei(X2, Z2, 0.4)));
    ground += dappled(c, lr.fork('schatten'));
    // Baumallee, Brunnen seitlich auf dem Platz, Laub von oben in einer Ecke
    const zA = Math.max(6, (c.f * (c.camY - 0)) / (c.H - c.hz));
    if (!pl.noPlaza && lr.chance(0.7)) for (const [z, f] of alley(c, lr.fork('allee'), zA, Math.min(zr0 - 3, pl.Z + 2), (X2, Z2) => dfrei(X2, Z2, 7.5), (X2, Z2, rr, lod) => streetTree(c, X2, Z2, rr, 7.5, lod))) add(z, f);
    const zf = zA * lr.range(1.5, 2.2), xf = lr.sign() * ((c.W * 0.3 * zf) / c.f);
    if (!pl.noPlaza && lr.chance(0.45) && !pl.noFountain && zf < Math.min(zr0 - 6, pl.Z - 5) && dfrei(xf, zf, 2.6)) add(zf, () => fountain(c, xf, zf, lr.fork('brunnen')));
    lr.chance(0.5);   // früher: unscharfes Laub in einer Bildecke (wirkte wie ein Fleck), Zufallszug bleibt für stabile Bilder
  }
  if (!pl.noFlags && (bg === 'bankenviertel' || or.chance(0.3))) {
    const cols = ['#2f5d8a', '#b8413c', '#c98a2b', c.pal.a1];
    for (let i = 0; i < 3; i++) { const X = pl.X + (i - 1) * 4 + (or.chance(0.5) ? pl.hw + 4 : -pl.hw - 4), Z = Math.min(zr0 - 2, pl.Z + 3); add(Z, () => flag(c, X, Z, 8, cols[i], or)); }
  }
  return { far, ground, items, front: frontLeaves, walk: (X, Z) => Z > 2 && Z < zr0 - 1.5 && !sideFoot.some((b) => X > b.x0 - 0.6 && X < b.x1 + 0.6 && Z > b.z0 - 0.6 && Z < b.z1 + 0.6), zFront: zr0, people: 6 };
}

/** Pflanzkübel aus Beton mit kleinem Baum (Stamm im Kübel) */
export function planter(c, X, Z, r) {
  const Y = c.ground(X, Z);
  c.foot('Pflanzkübel', X, Y, Z);
  const col = c.air(c.shade('#a8a49c', [0, 0, -1]), Z), top = c.air(c.shade('#8a867e', [0, 1, 0]), Z);
  const a = c.p(X - 0.7, Y + 0.6, Z), b = c.p(X + 0.7, Y, Z);
  let s = c.shadowOn(contact(c, X, Y, Z, 1.6, 1.2, 0.3)) + streetTree(c, X, Z + 0.3, r, 3.6, 2);
  s += R(a[0], a[1], b[0] - a[0], b[1] - a[1], col) + R(a[0], a[1], b[0] - a[0], Math.max(1, (b[1] - a[1]) * 0.15), top);
  return s;
}
/** drei Poller in einer Reihe */
function bollards(c, X, Z) {
  let s = '';
  for (let i = -1; i <= 1; i++) {
    const x = X + i * 1.4, Y = c.ground(x, Z);
    c.foot('Poller', x, Y, Z);
    const a = c.p(x - 0.1, Y + 0.9, Z), b = c.p(x + 0.1, Y, Z);
    s += c.shadowOn(contact(c, x, Y, Z, 0.4, 0.4, 0.3)) + R(a[0], a[1], b[0] - a[0], b[1] - a[1], c.air('#3a3e46', Z, 0.7)) + R(a[0], a[1] + (b[1] - a[1]) * 0.12, b[0] - a[0], (b[1] - a[1]) * 0.08, '#e8e4dc', O(0.8));
  }
  return s;
}
