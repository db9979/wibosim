// Stufe 3: Firmensitz einer Firma (Meine Firma > Übersicht, Firmenporträt, öffentliche Firmenansicht) als 3D-Motiv in
// der Kulisse der Nachrichtenbilder: dieselbe Kamera, dasselbe Licht nach Tageszeit und Wetter, dieselben Bauteile
// (motive.js office/hqItems/factoryItems, szenen.js Kran und Rohbau, bauten.js Wohnhaus, core.js Bäume und Menschen).
// Das Gebäude wächst mit der Stufe (0 Garage, 1 kleines Büro, 2 Bürohaus, 3 Hochhaus, 4 Campus) und folgt der Branche
// (Industrie, Auto, Chemie, Verteidigung, Logistik ab Stufe 2: Werk mit Halle, Schornstein und Tor; Banken und
// Immobilien: Bankhaus). Baustil, Fassade, Seite und Beiwerk kommen fest aus dem Startwert der Firma, Tageszeit und
// Wetter ändern nur das Licht, nicht den Aufbau. Laufende Projekte zeigen einen Turmdrehkran mit Rohbau, eine Krise
// ein eingerüstetes, halb dunkles Haus.
// firmPlan(o) baut den Plan (planScene + p.firm), firmEntry(p) liefert den Motiv-Eintrag für renderV3 (index.js).
import { rng } from '../rng.js';
import { planScene } from '../scene.js';
import { mix, darken, n, dq, P, R, Ln, O, glow, streetTree, human } from './core.js';
import { building } from './bauten.js';
import { solid, shadowBox, rq, mastFlag, textAt } from './bau3.js';
import { office, brandOn, withMirror, hqItems, factoryItems } from './motive.js';
import { towerCrane, shell, seg } from './szenen.js';
import { bikes } from './platz.js';
import { planter } from './stadt.js';
import { spot } from './film.js';

/** Branchen, deren Sitz ab Stufe 2 ein Werk ist */
const WERK = new Set(['industry', 'auto', 'materials', 'defense', 'logistics']);
/** Branchen mit Bankhaus statt Glasturm */
const BANK = new Set(['banks', 'realestate']);
const TOD = { morgen: 'dawn', tag: 'day', abend: 'dusk', nacht: 'night' };
export const FIRM_STAGES = ['Garage', 'Kleines Büro', 'Bürohaus', 'Hochhaus', 'Campus'];

/** Art des Sitzes zu Stufe und Branche */
export function firmKind(f) {
  const st = Math.max(0, Math.min(4, f?.stage | 0));
  if (st === 0) return 'garage';
  if (st >= 2 && WERK.has(f.sector)) return 'werk';
  return ['garage', 'klein', 'buero', 'turm', 'campus'][st];
}

/** Bezeichnung der Art des Sitzes (Steckbrief, Bildbeschreibung): dieselbe Quelle wie das Bild */
const KIND_LBL = { garage: 'Garage', klein: 'Kleines Büro', buero: 'Bürohaus', turm: 'Hochhaus', campus: 'Campus', werk: 'Werk mit Verwaltung' };
export const firmKindLabel = (f) => KIND_LBL[firmKind(f)] ?? FIRM_STAGES[Math.max(0, Math.min(4, f?.stage | 0))];

/** Umgebung des Sitzes je Art (erster Zug aus dem Startwert der Firma) */
function bgPick(kind, r) {
  return kind === 'garage' ? 'vorstadt' : kind === 'werk' ? 'industrie' : kind === 'turm' ? r.pick(['altstadt', 'skyline', 'altstadt'])
    : kind === 'campus' ? r.pick(['huegel', 'seewald', 'felder']) : kind === 'klein' ? r.pick(['altstadt', 'vorstadt', 'skyline']) : r.pick(['skyline', 'altstadt', 'vorstadt']);
}
/** Umgebung des Sitzes wie in firmPlan (seed: Kürzel; f: {stage, sector}) – auch für die Fotos (imageprompt.js hqPrompt) */
export const firmBg = (seed, f) => bgPick(firmKind(f), rng(`firma|${seed ?? ''}`));
/**
 * Feste Merkmale wie in der Zeichnung (Fassade, Farben, Seite) zum Kürzel – auch für die Fotos (imageprompt.js hqPrompt).
 * Der Plan trägt den Startwert „firma|<Kürzel>“, die Merkmale kommen aus „firma|<Startwert des Plans>“.
 */
export const firmTraits = (seed, brand = null) => traits({ firm: { brand } }, rng(`firma|firma|${seed ?? ''}`));

/**
 * Plan für das Bild des Firmensitzes. o: { seed (Kürzel), stage 0–4, sector, crisis, build, tod ('morgen'|'tag'|
 * 'abend'|'nacht'), weather ('klar'|'wolkig'|'regen'|'schnee'|'nebel'), logo (SVG 40 × 40), label (Kürzel unter dem
 * Logo), brand (Firmenfarbe) }. Der Schlüssel hängt nicht von Tageszeit und Wetter ab (gleicher Aufbau zu jeder Zeit).
 */
export function firmPlan(o = {}) {
  const stage = Math.max(0, Math.min(4, Number(o.stage) | 0));
  const f = { stage, sector: o.sector ?? null, crisis: !!o.crisis, build: !!o.build, brand: o.brand ?? null };
  const kind = firmKind(f);
  const r = rng(`firma|${o.seed ?? ''}`);
  const bg = bgPick(kind, r);
  let tod = TOD[o.tod] ?? 'day';
  if (tod !== 'night') {
    if (o.weather === 'regen') tod = 'rain';
    else if (o.weather === 'schnee') tod = 'snow';
    else if (o.weather === 'nebel') tod = 'fog';
    else if (o.weather === 'wolkig' && tod === 'day') tod = 'overcast';
  }
  const cue = o.logo ? { logo: o.logo, ticker: o.label ? String(o.label).slice(0, 6) : undefined } : undefined;
  // Hochhaus in Untersicht (tiefer Horizont, viel Himmel): sonst bliebe der Turm im Querformat winzig
  const p = planScene({ seed: `firma|${o.seed ?? ''}`, category: 'firmen', motif: 'handelshaus', tod, bg, framing: kind === 'turm' ? 'low' : 'wide', mood: f.crisis ? -0.3 : 0.25, w: 320, h: 180, cue, pal: r.int(0, 99) });
  p.key = `firma|${o.seed ?? ''}|${stage}|${f.sector ?? ''}|${f.crisis ? 1 : 0}|${f.build ? 1 : 0}`;
  p.firm = f;
  return p;
}

// ---------------------------------------------------------------------------------------------- Merkmale
/** feste Merkmale je Firma (unabhängig von Stufe und Tageszeit) */
function traits(p, r) {
  const t = r.fork('merkmale');
  return {
    side: t.sign(),                                                     // Seite für Kran, Garage, Fahnen
    kind: t.pick(['band', 'stein', 'glas', 'band']),                    // Fassade des Bürohauses
    small: t.pick(['stein', 'band', 'stein']),                          // Fassade des kleinen Büros
    house: t.pick(['#e8dcc4', '#d8cbb0', '#e4e0d6', '#c9b79a', '#dfd3c2', '#b8a58a']),
    band: p.firm?.brand ?? t.pick(['#2f5d8a', '#b8413c', '#2e7d4f', '#c98a2b', '#5a4b8a']),
    car: t.pick(['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40', '#9aa2ac', '#4f6d4f']),
  };
}
/** Fahnen in Firmenfarbe und Weiß */
const flagCol = (tr, i) => (i % 2 ? '#f2efe6' : tr.band);

// ---------------------------------------------------------------------------------------------- Garage (Stufe 0)
/**
 * Gründung in der Garage: Wohnhaus mit Satteldach, daneben die Garage mit offenem Sektionaltor; drinnen Werkbank,
 * Regale und Bildschirm unter einer Leuchtstoffröhre, das Firmenschild über dem Tor. Einfahrt aus Beton, Fahrräder,
 * Hecke und Baum im Garten.
 */
function garageItems(c, p, pl, r, sc, tr) {
  const sd = tr.side, X0 = pl.X - sd * 2.5, Z0 = pl.Z, Y = pl.Y, items = [];
  const gw = 6.6, hw = 9;
  const gx0 = sd > 0 ? X0 + 0.6 : X0 - 0.6 - gw, gx1 = gx0 + gw;
  const hx0 = sd > 0 ? gx0 - hw : gx1, hx1 = hx0 + hw;
  const house = { x0: hx0, x1: hx1, z0: Z0 + 1.6, z1: Z0 + 10.5, h: 5.4, kind: 'haus', col: tr.house, gable: 3.2, Y };
  items.push({ z: house.z0, f: withMirror(c, sc, () => building(c, house, r.fork('haus')), Y, house.z0) });
  // Garage: Flachdach mit Attika, Tor offen (Torblatt oben unter der Decke), Licht innen
  const gh = 3.0, oy = 2.35, ox0 = gx0 + 0.45, ox1 = gx1 - 0.45, zg = Z0, zb = Z0 + 6.5;
  const night = c.T.night || c.T.lamps, ir = r.fork('innen');
  items.push({ z: zg, f: withMirror(c, sc, () => {
    c.foot('Garage', (gx0 + gx1) / 2, Y, zg);
    shadowBox(c, gx0, gx1, zg, zb, gh, Y);
    let s = solid(c, gx0, gx1, Y, Y + gh, zg, zb, tr.house, { mat: 'putz', face: (nm, F, w, h, nv, Z) => (nm === 'front' ? P(F.q(0, h - 0.35, w, h), c.air(darken(tr.house, 0.22), Z)) : '') });
    // Innenraum: Rückwand, Boden, Seitenwände in der Öffnung (dunkel, vom Licht innen aufgehellt)
    const light = night ? 1 : 0.55;
    const wall = c.air(mix('#4a4640', '#f0e2c0', 0.25 * light), zg, 0.5), deep = c.air(mix('#2a2826', '#d8c8a0', 0.18 * light), zg, 0.5);
    const a = c.p(ox0, Y + oy, zg), b = c.p(ox1, Y, zg);
    s += R(a[0], a[1], b[0] - a[0], b[1] - a[1], c.lgu([[0, wall], [0.75, deep], [1, c.air('#5a5650', zg, 0.5)]], 0, a[1], 0, b[1]));
    // Regale an der Rückwand (Kisten, Ordner), Werkbank mit Bildschirm, Lampe unter der Decke
    const back = zg + 5.8, q = (x0, y0, x1, y1) => { const u = c.p(x0, Y + y1, back), v = c.p(x1, Y + y0, back); return `M${n(u[0])} ${n(u[1])}H${n(v[0])}V${n(v[1])}H${n(u[0])}z`; };
    let shelf = '', box = '';
    const sx0 = ox0 + 0.4, sx1 = sx0 + 1.6;
    for (const y of [0.5, 1.1, 1.7]) { shelf += q(sx0, y, sx1, y + 0.05); for (let x = sx0 + 0.05; x < sx1 - 0.3; x += ir.range(0.25, 0.45)) box += q(x, y + 0.05, x + ir.range(0.18, 0.3), y + ir.range(0.25, 0.45)); }
    s += P(shelf, c.air('#8a8276', back, 0.5)) + P(box, c.air(ir.pick(['#b8905a', '#3f6d96', '#c8c0b0', '#8c3a2f']), back, 0.5), O(0.9));
    const bx0 = ox1 - 2.6, bx1 = ox1 - 0.4;
    s += P(q(bx0, 0.85, bx1, 0.92) + q(bx0 + 0.1, 0, bx0 + 0.18, 0.85) + q(bx1 - 0.18, 0, bx1 - 0.1, 0.85), c.air('#6a5a48', back, 0.5));
    const ms = q(bx0 + 0.5, 0.95, bx0 + 1.2, 1.4);
    s += P(ms, '#1c2028') + P(q(bx0 + 0.55, 1.0, bx0 + 1.15, 1.36), night ? '#9fc4f0' : '#6a8cb0', O(0.9));
    if (night) { const m = c.p(bx0 + 0.85, Y + 1.2, back); s += glow(c, m[0], m[1], c.sx(0.9, back), '#9fc4f0', '#e8f2ff', 0.35); }
    const tube = c.p((ox0 + ox1) / 2, Y + oy - 0.12, zg + 2.5), tw = c.sx(1.3, zg + 2.5);
    s += R(tube[0] - tw / 2, tube[1] - 1, tw, Math.max(1.5, c.sx(0.06, zg)), '#fbf6e6');
    if (night) s += glow(c, tube[0], tube[1] + c.sx(0.6, zg), c.sx(3.2, zg), '#fff2cc', '#fffbe8', 0.55);
    // Torblatt hochgefahren unter der Decke (sichtbare Unterkante), Laibung
    s += rq(c, ox0, Y + oy - 0.32, ox1, Y + oy, zg + 0.25, c.air('#d8d6d0', zg, 0.7)) + rq(c, ox0, Y + oy - 0.34, ox1, Y + oy - 0.3, zg + 0.24, c.air('#8a8880', zg, 0.7));
    s += Ln(seg(c, [ox0, Y, zg], [ox0, Y + oy, zg]) + seg(c, [ox1, Y, zg], [ox1, Y + oy, zg]), c.air(darken(tr.house, 0.35), zg), Math.max(0.6, c.sx(0.08, zg)));
    if (night) c.lights.push([c.p((ox0 + ox1) / 2, Y + 1.2, zg)[0], c.p(0, Y + 1.2, zg)[1], c.p(0, Y, zg)[1], '#fff2cc']);
    // Firmenschild über dem Tor (Logo und Kürzel auf heller Tafel), sonst Hausnummer
    const ls = Math.min(1.15, (gh - oy) * 1.35);
    s += brandOn(c, p, (gx0 + gx1) / 2 + sd * 1.4, Y + oy + (gh - oy) * 0.48, zg - 0.03, ls, r.fork('logo'), 'rgba(250,250,248,.94)');
    return s;
  }, Y, zg) });
  // Einfahrt aus Betonplatten bis zur Straße
  const za = 1.5, dw = gw - 0.6;
  const drive = P(dq([c.p(gx0 + 0.3, Y, za), c.p(gx1 - 0.3, Y, za), c.p(gx1 - 0.3, Y, zg), c.p(gx0 + 0.3, Y, zg)]), c.air(c.T.snow ? '#dfe5ec' : c.shade('#b8b4ac', [0, 1, 0]), Z0));
  let joints = '';
  for (let z = zg - 2.2; z > za; z -= 2.2) joints += seg(c, [gx0 + 0.3, Y, z], [gx1 - 0.3, Y, z]);
  joints += seg(c, [gx0 + 0.3 + dw / 2, Y, za], [gx0 + 0.3 + dw / 2, Y, zg]);
  // Vorgarten: Rasen vor dem Haus bis zur Einfahrt, Hecke an der Straße
  const lawn = P(dq([c.p(hx0 - 2, Y, za), c.p(hx1 + 0.3, Y, za), c.p(hx1 + 0.3, Y, house.z0), c.p(hx0 - 2, Y, house.z0)].map((q, i) => (sd < 0 && (i === 0 || i === 3) ? [q[0], q[1]] : q))), c.air(c.T.snow ? '#e8edf2' : c.shade('#6f9a4e', [0, 1, 0]), Z0, 0.9));
  const ground = lawn + drive + Ln(joints, c.air('#8a867e', Z0), 0.6, O(0.6));
  // Hecke an der Straße (vor dem Rasen), Auto vor dem Haus, Fahrräder neben dem Tor, Baum im Garten
  const Zh = za + 0.3;
  items.push({ z: Zh, f: () => {
    c.foot('Hecke', (hx0 + hx1) / 2, Y, Zh);
    shadowBox(c, hx0 - 1.5, hx1, Zh, Zh + 0.7, 1.0, Y, 0.3);
    return solid(c, sd > 0 ? hx0 - 1.5 : hx0 + 0.6, sd > 0 ? hx1 - 0.6 : hx1 + 1.5, Y, Y + 1.0, Zh, Zh + 0.7, c.T.snow ? '#dfe6e0' : '#3f6a3a', { top: c.T.snow ? '#eef2f6' : '#4f7a44' });
  } });
  const Xb = sd > 0 ? gx1 + 1.6 : gx0 - 1.6, Zb = zg - 0.6;
  items.push({ z: Zb, f: () => bikes(c, Xb, Zb, r.fork('rad')) });
  const Xt = sd > 0 ? hx0 - 3 : hx1 + 3, Zt = Z0 + 4;
  items.push({ z: Zt, f: () => streetTree(c, Xt, Zt, r.fork('baum'), 7.5) });
  // Gründerin in der Garage (steht im Tor, schaut hinein)
  const Xg = (ox0 + ox1) / 2 - sd * 0.8, Zgp = zg + 0.8;
  items.push({ z: Zgp, f: () => human(c, Xg, Zgp, r.fork('gruender'), { back: true }) });
  spot(c, Xg, Zgp, 1.2, 0.6);
  return { items, logo: !!p.cue?.logo, ground, people: 1, keep: (X, Z) => !(Z > za - 0.5 && Z < house.z1 + 1 && X > Math.min(hx0, gx0) - 2 && X < Math.max(hx1, gx1) + 2.5) };
}

// ---------------------------------------------------------------------------------------------- kleines Büro (Stufe 1)
/** Dreigeschossiges Bürohaus mit verglastem Erdgeschoss, Vordach, Firmenschild auf dem Gesims, Kübel und Räder */
function smallItems(c, p, pl, r, sc, tr) {
  const X0 = pl.X, Z0 = pl.Z, Y = pl.Y, Wd = pl.dims.w, Hd = pl.dims.h, items = [];
  const b = { x0: X0 - Wd / 2, x1: X0 + Wd / 2, z0: Z0, z1: Z0 + 14, h: Hd, kind: tr.small, Y };
  const doorX = X0 - tr.side * Wd * 0.22;
  items.push({ z: Z0, f: withMirror(c, sc, () => {
    let s = office(c, b, r.fork('b'), { lobby: 3.8, doorX, canopy: 4.2, attika: darken(tr.band, 0.1) });
    // Schriftband auf dem Gesims mit Logo (proportional: Logo 1,6 m)
    s += rq(c, b.x0, Y + Hd - 1.9, b.x1, Y + Hd - 0.7, Z0 - 0.02, c.air(c.shade(tr.band, [0, 0, -1]), Z0));
    s += brandOn(c, p, X0 + tr.side * Wd * 0.26, Y + Hd - 1.3, Z0 - 0.04, 1.25, r.fork('l'), 'rgba(250,250,248,.94)');
    return s;
  }, Y, Z0) });
  for (const sd of [-1, 1]) { const X = doorX + sd * 3.4, Z = Z0 - 1.6; items.push({ z: Z, f: () => planter(c, X, Z, r.fork(`k${sd}`)) }); spot(c, X, Z, 1, 0.8); }
  const Xb = X0 + tr.side * Wd * 0.3, Zb = Z0 - 2.4;
  items.push({ z: Zb, f: () => bikes(c, Xb, Zb, r.fork('rad')) });
  spot(c, Xb, Zb, 3.2, 0.6);
  if (!p.firm.crisis) entrance(c, items, doorX, Z0, r.fork('eingang'), 2);
  return { items, logo: !!p.cue?.logo };
}

// ---------------------------------------------------------------------------------------------- Bürohaus (Stufe 2)
/** Bürohaus mit Fassade je Firma, farbiger Attika, Logo auf der Attika, Eingangshalle, Fahnen und Kübeln */
function officeItems(c, p, pl, r, sc, tr) {
  const X0 = pl.X, Z0 = pl.Z, Y = pl.Y, Wd = pl.dims.w, Hd = pl.dims.h, items = [];
  const b = { x0: X0 - Wd / 2, x1: X0 + Wd / 2, z0: Z0, z1: Z0 + 18, h: Hd, kind: tr.kind, Y };
  const doorX = X0 - tr.side * Wd * 0.18;
  items.push({ z: Z0, f: withMirror(c, sc, () => {
    let s = office(c, b, r.fork('b'), { lobby: 4.6, doorX, canopy: 6, attika: tr.band, col: tr.kind === 'stein' ? undefined : undefined });
    s += rq(c, b.x0, Y + Hd - 3.0, b.x1, Y + Hd - 0.7, Z0 - 0.01, c.air(c.shade(tr.band, [0, 0, -1]), Z0));
    s += brandOn(c, p, X0 + tr.side * Wd * 0.3, Y + Hd - 2.0, Z0 - 0.03, 2.3, r.fork('l'), 'rgba(250,250,248,.94)');
    return s;
  }, Y, Z0) });
  const fr = r.fork('fahnen');
  for (let i = 0; i < 3; i++) { const X = X0 + tr.side * (Wd / 2 - 2 - i * 2.2), Z = Z0 - 4.5; items.push({ z: Z, f: () => mastFlag(c, X, c.ground(X, Z), Z, 8, flagCol(tr, i + fr.int(0, 1))) }); spot(c, X, Z, 0.5, 0.5); }
  for (const sd of [-1, 1]) { const X = doorX + sd * 5, Z = Z0 - 2; items.push({ z: Z, f: () => planter(c, X, Z, r.fork(`k${sd}`)) }); spot(c, X, Z, 1, 0.8); }
  if (!p.firm.crisis) entrance(c, items, doorX, Z0, r.fork('eingang'), 3);
  return { items, logo: !!p.cue?.logo };
}

// ---------------------------------------------------------------------------------------------- Zusätze
/** Gerüst mit Netz vor einer Fassade (x0…x1 bei Tiefe z, bis Höhe y1): Krise, Sanierung */
function scaffold(c, x0, x1, z, Y, y1, net) {
  c.foot('Gerüst', (x0 + x1) / 2, Y, z);
  let d = '';
  for (let x = x0; x <= x1 + 0.01; x += 2.5) d += seg(c, [x, Y, z], [x, y1, z]);
  for (let y = Y + 2; y <= y1; y += 2) d += seg(c, [x0, y, z], [x1, y, z]);
  for (let x = x0; x < x1 - 2.4; x += 5) d += seg(c, [x, Y + 2, z], [x + 2.5, Y + 4, z]);
  let s = Ln(d, c.air('#b8bec6', z, 0.8), Math.max(0.7, c.sx(0.08, z)));
  // Bohlenlagen alle 2 m, Netz vor den oberen Lagen (halb durchsichtig wie Gewebe)
  let pl = '';
  for (let y = Y + 2; y <= y1; y += 2) pl += dq([c.p(x0, y, z - 0.02), c.p(x1, y, z - 0.02), c.p(x1, y + 0.18, z - 0.02), c.p(x0, y + 0.18, z - 0.02)]);
  s += P(pl, c.air('#a88a5a', z, 0.8));
  s += P(dq([c.p(x0, Y + 4, z - 0.05), c.p(x1, Y + 4, z - 0.05), c.p(x1, y1, z - 0.05), c.p(x0, y1, z - 0.05)]), c.air(c.shade(net, [0, 0, -1]), z, 0.8), O(0.62));
  return s;
}

/** kleine Gruppe am Eingang (zwei bis vier Menschen, teils im Gespräch), nicht vor der Tür */
function entrance(c, items, X, Z0, r, k) {
  for (let i = 0; i < k; i++) {
    const Z = Z0 - r.range(2.5, 6), Xp = X + (i % 2 ? 1 : -1) * r.range(1.6, 4.5);
    spot(c, Xp, Z);
    items.push({ z: Z, f: ((Xp, Z, rr) => () => human(c, Xp, Z, rr))(Xp, Z, r.fork(`e${i}`)) });
  }
}

/** Krise: Fenster dunkler (weniger besetzte Büros) für alle Bauten des Sitzes */
const dim = (c, f) => () => { const keep = c.T; c.T = { ...keep, win: keep.win * 0.3 }; try { return f(); } finally { c.T = keep; } };

// ---------------------------------------------------------------------------------------------- Einträge
const LOWCAM = { wide: 0.16, close: 0.2, low: 0.08, high: 0.4 };
// Das Bild zeigt den Sitz groß (frac: Anteil an der Bildbreite gegenüber Nachrichtenbildern), der Platz davor bleibt
// knapp; Kiosk und Litfaßsäule der Stadtkulisse stehen nicht vor einem Firmensitz (pre: noProps)
const pre = (c, p, pl) => { pl.noProps = true; pl.noFountain = true; };
const KINDS = {
  garage: { dims: { w: 17, h: 9.2, d: 11 }, frac: 1.55, tf: { wide: 0.34, close: 0.38, low: 0.26, high: 0.46 }, pre, build: garageItems },
  klein: { dims: { w: 22, h: 11.6, d: 14 }, frac: 1.45, tf: { wide: 0.26, close: 0.3, low: 0.18, high: 0.42 }, pre, build: smallItems },
  buero: { dims: { w: 36, h: 21, d: 18 }, frac: 1.4, tf: { wide: 0.24, close: 0.28, low: 0.16, high: 0.42 }, pre, build: officeItems },
  turm: { dims: { w: 34, h: 64, d: 30 }, frac: 1.3, tf: { wide: 0.12, close: 0.16, low: 0.1, high: 0.4 }, pre, build: (c, p, pl, r, sc) => hqItems(c, p, pl, r, sc, BANK.has(p.firm.sector) ? 'bankturm' : 'turm') },
  campus: { dims: { w: 54, h: 15, d: 24 }, frac: 1.45, tf: { wide: 0.26, close: 0.3, low: 0.18, high: 0.42 }, pre, build: (c, p, pl, r, sc) => hqItems(c, p, pl, r, sc, 'campus') },
  werk: { dims: { w: 56, h: 16, d: 44 }, fit: false, frac: 1.75, tf: { wide: 0.3, close: 0.34, low: 0.2, high: 0.45 }, pre, build: (c, p, pl, r, sc) => factoryItems(c, p, pl, r, sc, 'offen') },
};
/** Breite der Baustelle neben dem Sitz (Kran und Rohbau der Erweiterung) */
const SITE = 16;

/** Eintrag für renderV3 zu einem Plan mit p.firm (Maße und Aufbau je Art; Baustelle verbreitert das Motiv) */
export function firmEntry(p) {
  const kind = firmKind(p.firm), base = KINDS[kind];
  const ext = p.firm.build && kind !== 'garage';
  return {
    ...base,
    kind,
    dims: ext ? { ...base.dims, w: base.dims.w + SITE } : base.dims,
    build: (c, p2, pl, r, sc) => {
      const tr = traits(p2, rng(`firma|${p2.seed}`));
      // Hauptbau ohne die Baustelle: Mitte zur anderen Seite verschoben
      const plB = ext ? { ...pl, X: pl.X - tr.side * SITE / 2, dims: base.dims, hw: base.dims.w / 2 } : pl;
      const res = base.build(c, p2, plB, r, sc, tr) ?? {};
      const items = res.items ?? [];
      const keep0 = res.keep;
      let keep = keep0;
      if (ext) {
        // Erweiterung im Bau: Rohbau mit zwei Geschossen hinter einem Bauzaun, Turmdrehkran dahinter
        const sx0 = tr.side > 0 ? plB.X + base.dims.w / 2 + 2 : plB.X - base.dims.w / 2 - 2 - (SITE - 4);
        const sx1 = sx0 + SITE - 4, sz0 = pl.Z + 2, sz1 = sz0 + 12;
        const cr = r.fork('kran');
        const Xc = (sx0 + sx1) / 2 + tr.side * 2, Zc = sz1 + 3, Hm = Math.max(26, Math.min(base.dims.h + 12, 44));
        items.push({ z: Zc, f: () => towerCrane(c, Xc, Zc, Hm, Math.min(30, base.dims.w * 0.7 + 6), -tr.side, cr, { trolley: cr.range(8, 16), loadY: cr.range(7, 12) }) });
        items.push({ z: sz0, f: () => { c.foot('Rohbau', (sx0 + sx1) / 2, 0, sz0 - 0.5); shadowBox(c, sx0, sx1, sz0, sz1, 6.5, 0, 0.45); return shell(c, sx0, sx1, sz0, sz1, 3, r.fork('rohbau'), { facade: 1, scaffold: 1, topCols: true, net: '#2f5d8a' }); } });
        const Zf = sz0 - 3;
        items.push({ z: Zf, f: () => siteFenceLite(c, sx0 - 1, sx1 + 1, Zf) });
        spot(c, (sx0 + sx1) / 2, (sz0 + Zf) / 2, (sx1 - sx0) / 2 + 1.5, (sz1 - Zf) / 2 + 1);
        keep = (X, Z) => (keep0 ? keep0(X, Z) : true) && !(X > sx0 - 2 && X < sx1 + 2 && Z > Zf - 0.8 && Z < sz1 + 4);
      }
      if (p2.firm.crisis) {
        for (const it of items) it.f = dim(c, it.f);
        // Gerüst vor dem Hauptbau (dem Sockel des Turms bzw. dem vorderen Bau), Netz in neutralem Grau
        const H0 = kind === 'turm' ? 9 : kind === 'werk' ? 0 : Math.min(base.dims.h - 1, 15);
        if (H0 > 4) {
          const w0 = plB.X - tr.side * base.dims.w * 0.08, wa = Math.min(w0, w0 - tr.side * base.dims.w * 0.42), wb = Math.max(w0, w0 - tr.side * base.dims.w * 0.42);
          const zS = pl.Z - 1.1;
          items.push({ z: zS, f: () => scaffold(c, wa, wb, zS, pl.Y, pl.Y + H0, '#d8dcd8') });
          spot(c, (wa + wb) / 2, zS, (wb - wa) / 2, 0.5);
        }
      }
      return { ...res, items, keep, people: p2.firm.crisis ? 0 : res.people };
    },
  };
}
/** einfacher Bauzaun (Gitterfelder auf Betonfüßen) zwischen x0 und x1 bei Tiefe Z */
function siteFenceLite(c, x0, x1, Z) {
  let s = '', d = '';
  c.foot('Bauzaun', (x0 + x1) / 2, 0, Z);
  for (let x = x0; x <= x1 + 0.01; x += 3.5) { s += solid(c, x - 0.3, x + 0.3, 0, 0.15, Z - 0.12, Z + 0.12, '#9a968e', { snow: false, light: false }); d += seg(c, [x, 0.1, Z], [x, 2, Z]); }
  d += seg(c, [x0, 2, Z], [x1, 2, Z]) + seg(c, [x0, 0.15, Z], [x1, 0.15, Z]);
  let mesh = '';
  if (c.sx(0.25, Z) > 2.2) for (let x = x0; x < x1; x += 0.25) mesh += seg(c, [x, 0.15, Z], [x, 2, Z]);
  s += Ln(mesh, c.air('#8a9098', Z, 0.7), 0.5, O(0.5)) + Ln(d, c.air('#7a8088', Z, 0.7), Math.max(0.7, c.sx(0.04, Z)));
  // Plane mit Bauschild (erfunden, keine Firma)
  const bx = (x0 + x1) / 2 - 3.4;
  s += P(dq([c.p(bx, 0.35, Z - 0.03), c.p(bx + 6.8, 0.35, Z - 0.03), c.p(bx + 6.8, 1.9, Z - 0.03), c.p(bx, 1.9, Z - 0.03)]), c.air('#2f5d8a', Z, 0.6));
  s += textAt(c, bx + 3.4, 1.05, Z - 0.05, 0.42, 'ERWEITERUNG', '#ffffff', { weight: 800 });
  return s;
}
