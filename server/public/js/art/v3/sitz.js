// Firmensitz im Firmenporträt (Stufe 3): kleine Bauten für die ersten Firmenstufen, die es unter den
// Nachrichtenmotiven nicht gibt (Garagenfirma, kleines Büro), Baustelle mit Turmdrehkran neben dem Sitz, solange
// Projekte laufen, und sitzPlan(): Firma (Stufe, Branche, Region, Tageszeit, Wetter, Logo) → Plan für renderV3.
// Größere Stufen nutzen die vorhandenen 3D-Motive (Bürohaus, Glasturm, Bankturm, Campus, Werk).
import { mix, darken, P, O, glow, human, lamp } from './core.js';
import { solid, shadowBox, rq, rqd, textAt, door, logoFront, mastFlag } from './bau3.js';
import { car } from './bauten.js';
import { house } from './orte.js';
import { office } from './motive.js';
import { towerCrane, realTree, hall, mesh, van } from './szenen.js';
import { rng } from '../rng.js';

const WALL = ['#e8dcc4', '#e4e0d4', '#dcd4c8', '#d8c8a8'];
const CARS = ['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40', '#9aa2ac', '#c9c3b4', '#40553f'];
const PLATE = 'rgba(250,250,248,.92)';
const warm = (c) => !!(c.T.night || c.T.lamps || c.T.wx);

/** Schild mit Logo und Kürzel auf einer Fläche (Mitte X, Unterkante Y, Tiefe Z, Breite w m) */
function board(c, p, X, Y, Z, w, h, col = '#f4f2ec') {
  let s = rq(c, X - w / 2, Y, X + w / 2, Y + h, Z, c.air(c.shade(col, [0, 0, -1]), Z, 0.85));
  s += P(rqd(c, X - w / 2, Y, X + w / 2, Y + 0.07, Z - 0.005), c.air('#3a3c42', Z, 0.8));
  const ls = h * 0.78;
  if (p.cue?.logo) s += logoFront(c, { logo: p.cue.logo }, X - w / 2 + ls * 0.75, Y + h / 2, Z - 0.01, ls);
  const label = p.cue?.ticker ?? '';
  if (label) s += textAt(c, X + (p.cue?.logo ? ls * 0.45 : 0), Y + h * 0.3, Z - 0.02, h * 0.42, label, c.air('#23262c', Z, 0.7), { weight: 800 });
  return s;
}

// ================================================================================================ Garagenfirma
/** Wohnhaus mit angebauter Garage, Tor offen: Werkbank, Regale, Bildschirme, warmes Licht; Firmenschild über dem Tor */
function garageItems(c, p, pl, r, sc) {
  const X0 = pl.X, Z0 = pl.Z, Y = pl.Y, items = [];
  const sd = r.sign();
  const hx = X0 - sd * 4.2, gx0 = sd > 0 ? X0 + 0.9 : X0 - 7.1, gx1 = gx0 + 6.2, gz0 = Z0 + 1.2, gz1 = Z0 + 8.2, gh = 3.1;
  const wall = r.pick(WALL);
  items.push({ z: Z0 + 2, f: () => house(c, hx, Z0 + 2, 9.5, 8, r.fork('haus'), { wall }) });
  const gr = r.fork('garage');
  items.push({ z: gz0, f: () => {
    c.foot('Garage', (gx0 + gx1) / 2, Y, gz0);
    shadowBox(c, gx0, gx1, gz0, gz1, gh, Y);
    const ox0 = gx0 + 0.45, ox1 = gx1 - 0.45, oh = 2.45;
    let s = solid(c, gx0, gx1, Y, Y + gh, gz0, gz1, wall, { snow: true, top: '#6a6660', face: (nm, F, w, h, nv, Z) => {
      if (nm !== 'front') return '';
      return P(F.q(0, h - 0.35, w, h), c.air(darken(wall, 0.28), Z, 0.9));
    } });
    // Innenraum durch das offene Tor: Rückwand, Boden, Werkbank, Regale, Bildschirme, Lampe
    const dark = c.air('#2e2b28', gz0, 0.7), on = warm(c) || c.T.night ? 1 : 0.65;
    s += rq(c, ox0, Y, ox1, Y + oh, gz0 - 0.01, dark);
    const back = gz1 - 0.4;
    s += rq(c, ox0, Y, ox1, Y + oh, back, c.air(mix('#5a5048', '#f0c888', 0.35 * on), back, 0.7));
    s += solid(c, ox0 + 0.3, ox0 + 3.2, Y, Y + 0.92, back - 0.8, back, '#8a6a48', { snow: false, top: '#b08a5a' });
    for (const [a, b] of [[ox0 + 0.6, ox0 + 1.4], [ox0 + 1.8, ox0 + 2.7]]) s += rq(c, a, Y + 1.05, b, Y + 1.6, back - 0.55, c.air(gr.chance(0.5) ? '#6fb0e6' : '#8ad0c0', back, 0.6));
    s += solid(c, ox1 - 1.6, ox1 - 0.2, Y, Y + 2.1, back - 0.5, back, '#6a6058', { snow: false, face: (nm, F, w, h, nv, Z) => {
      if (nm !== 'front') return '';
      let d = '';
      for (let y = 0.45; y < h; y += 0.5) d += F.q(0.05, y, w - 0.05, y + 0.05);
      let b = '';
      for (let y = 0.5; y < h - 0.2; y += 0.5) for (let x = 0.12; x < w - 0.3; x += gr.range(0.25, 0.45)) b += F.q(x, y, x + 0.18, y + gr.range(0.18, 0.4));
      return P(d, c.air('#3a3632', Z, 0.8)) + P(b, c.air(gr.pick(['#b8413c', '#2f5d8a', '#c9a24a', '#6a8a5a']), Z, 0.8), O(0.85));
    } });
    // Kisten am Boden
    s += solid(c, ox1 - 2.6, ox1 - 1.9, Y, Y + 0.5, gz0 + 2.2, gz0 + 2.8, '#b08a5a', { snow: false });
    s += solid(c, ox1 - 2.5, ox1 - 2.0, Y + 0.5, Y + 0.85, gz0 + 2.3, gz0 + 2.75, '#c09a68', { snow: false });
    // Lichtschein aus dem Tor
    const q = c.p((ox0 + ox1) / 2, Y + oh * 0.8, gz0 + 1.5);
    s += glow({ ...c, L: 3 }, q[0], q[1], c.sx(2.4, gz0), '#ffd27a', '#fff2d0', 0.45 + 0.35 * on);
    // Torblende oben (hochgeschobenes Sektionaltor) und Zarge
    s += rq(c, ox0, Y + oh - 0.3, ox1, Y + oh, gz0 - 0.02, c.air('#d8d6d0', gz0, 0.85));
    s += P(rqd(c, ox0 - 0.1, Y, ox0, Y + oh, gz0 - 0.02) + rqd(c, ox1, Y, ox1 + 0.1, Y + oh, gz0 - 0.02), c.air('#8a8680', gz0, 0.8));
    // Firmenschild auf dem Garagendach (Logo und Kürzel)
    const bw = Math.min(5.2, gx1 - gx0 - 0.4);
    s += solid(c, gx0 + 0.6, gx0 + 0.7, Y + gh, Y + gh + 0.5, gz0 + 0.2, gz0 + 0.3, '#5a5e66', { snow: false }) + solid(c, gx1 - 0.7, gx1 - 0.6, Y + gh, Y + gh + 0.5, gz0 + 0.2, gz0 + 0.3, '#5a5e66', { snow: false });
    s += board(c, p, (gx0 + gx1) / 2, Y + gh + 0.2, gz0 + 0.15, bw, 1.15);
    return s;
  } });
  // Gründerin vor dem Tor, eine Person im Gespräch; Paket auf der Einfahrt
  const gxM = (gx0 + gx1) / 2, fr = r.fork('leute');
  items.push({ z: gz0 - 1.4, f: () => human(c, gxM - 1.1, gz0 - 1.4, fr.fork('a'), { dir: sd }) });
  items.push({ z: gz0 + 2.4, f: () => human(c, gxM + 1.3, gz0 + 2.4, fr.fork('b'), { back: false, dir: -sd }) });
  // Auto vor dem Haus, Briefkasten, Mülltonnen, Bäume
  const cr = r.fork('auto');
  items.push({ z: Z0 - 3.4, f: () => (cr.chance(0.5) ? van(c, hx - sd * 2.2, Z0 - 3.4, sd, cr.pick(['#e8e6e0', '#f2efe6', '#2f5d8a']), cr, p.cue?.ticker ?? '') : car(c, hx - sd * 2, Z0 - 3.4, sd, cr.pick(CARS), cr)) });
  const tr = r.fork('baum');
  items.push({ z: Z0 + 4, f: () => realTree(c, hx - sd * 7.2, Z0 + 4, tr, tr.range(7, 10)) });
  items.push({ z: Z0 - 1.2, f: () => {
    const X = gx0 + (sd > 0 ? gx1 - gx0 + 0.9 : -0.9), Z = Z0 - 1.2, Yb = c.ground(X, Z);
    c.foot('Mülltonne', X, Yb, Z);
    shadowBox(c, X - 0.35, X + 0.35, Z, Z + 0.7, 1.1, Yb, 0.35);
    return solid(c, X - 0.35, X + 0.35, Yb, Yb + 1.05, Z, Z + 0.7, '#2f4a3a', { snow: true, top: '#3a5a48' });
  } });
  return { items, logo: !!p.cue?.logo, people: 0 };
}

// ================================================================================================ kleines Büro
const HEAVY = new Set(['industry', 'auto', 'materials', 'defense', 'energy', 'utilities', 'logistics']);
/** Dreigeschossiges Bürohaus mit Eingangshalle und Logo, daneben je Branche eine kleine Halle oder ein Pavillon, Parkplatz */
function kleinItems(c, p, pl, r, sc) {
  const X0 = pl.X, Z0 = pl.Z, Y = pl.Y, items = [];
  const sd = r.sign(), heavy = HEAVY.has(p.sector);
  const b = { x0: X0 - (sd > 0 ? 13 : -1), x1: X0 + (sd > 0 ? 1 : 13), z0: Z0, z1: Z0 + 12, h: r.range(10.6, 11.6), kind: r.pick(['band', 'band', 'stein']), Y };
  const doorX = b.x0 + (b.x1 - b.x0) * r.range(0.35, 0.65);
  const band = r.pick([c.pal.a1, c.pal.a3, '#2f5d8a', '#b8413c', '#2e7d4f']);
  items.push({ z: Z0, f: () => {
    let s = office(c, b, r.fork('b'), { lobby: 3.9, doorX, canopy: 4.2, attika: band });
    s += board(c, p, (b.x0 + b.x1) / 2, Y + b.h - 0.35, Z0 - 0.05, Math.min(7.5, b.x1 - b.x0 - 2), 1.6);
    return s;
  } });
  // Anbau: Halle (Industrie, Energie, Logistik) bzw. verglaster Pavillon
  const ax0 = sd > 0 ? b.x1 + 0.6 : b.x0 - 11.6, ax1 = ax0 + 11, az0 = Z0 + 2.5;
  const ar = r.fork('anbau');
  if (heavy) items.push({ z: az0, f: () => {
    let s = hall(c, ax0, ax1, az0, az0 + 14, 7.2, ar.pick(['#9aa4ae', '#b8bcc0', '#8a9aa8', '#c4bca8']), ar, { band: [4.6, 5.6] });
    // Rolltor mit Lkw-Rampe
    s += rq(c, ax0 + 2, Y, ax0 + 6.2, Y + 4.4, az0 - 0.02, c.air('#6a6e74', az0, 0.85));
    let d = '';
    for (let y = 0.3; y < 4.4; y += 0.32) d += rqd(c, ax0 + 2, Y + y, ax0 + 6.2, Y + y + 0.04, az0 - 0.03);
    return s + P(d, c.air('#4a4e54', az0, 0.8));
  } });
  else items.push({ z: az0, f: () => office(c, { x0: ax0, x1: ax1 - 2, z0: az0, z1: az0 + 9, h: 7.4, kind: 'glas', Y }, ar, { lobby: 0 }) });
  // Parkplatz vor dem Haus, Fahnen, Laterne, Bäume, Menschen am Eingang
  const pr = r.fork('park');
  for (let x = Math.min(b.x0, ax0) + 1.5, i = 0; x < Math.max(b.x1, ax1) - 1; x += 2.7, i++) {
    if (Math.abs(x - doorX) < 3 || pr() < 0.35) continue;
    items.push({ z: Z0 - 7.5, f: ((Xp, rr) => () => car(c, Xp, Z0 - 7.5, rr.sign(), rr.pick(CARS), rr))(x, pr.fork(`p${i}`)) });
  }
  const fr = r.fork('fahnen');
  for (let i = 0; i < 2; i++) { const X = doorX + sd * (4 + i * 2), Z = Z0 - 3.6; items.push({ z: Z, f: () => mastFlag(c, X, c.ground(X, Z), Z, 7, i ? '#f2efe6' : band) }); }
  items.push({ z: Z0 - 4.2, f: () => lamp(c, doorX - sd * 4.5, Z0 - 4.2, sd) });
  const tr = r.fork('baum');
  items.push({ z: Z0 + 3, f: () => realTree(c, (sd > 0 ? b.x0 : b.x1) - sd * 4, Z0 + 3, tr, tr.range(8, 11)) });
  const hr = r.fork('leute');
  for (let i = 0; i < 3; i++) { const X = doorX + hr.range(-2.5, 2.5), Z = Z0 - hr.range(1.6, 4.4), rr = hr.fork(`m${i}`); items.push({ z: Z, f: () => human(c, X, Z, rr) }); }
  return { items, logo: !!p.cue?.logo, people: 1 };
}

const LOWCAM = { wide: 0.32, close: 0.4, low: 0.2, high: 0.48 };
/** Motive nur für den Firmensitz (in motifs/e.js mit hidden markiert, nie in Nachrichtenbildern) */
export const SITZ_M = {
  'firmen:garage': { dims: { w: 19, h: 8.5, d: 10 }, frac: 1.35, tf: { wide: 0.46, close: 0.5, low: 0.34, high: 0.56 }, build: garageItems },
  'firmen:kleinbuero': { dims: { w: 27, h: 12, d: 16 }, frac: 1.2, tf: LOWCAM, build: kleinItems },
};

// ================================================================================================ Baustelle
/**
 * Laufende Projekte: Turmdrehkran neben dem Sitz, Bauzaun, Baucontainer und Rohbau-Sockel; der Kran steht seitlich
 * hinter dem Motiv (pl aus index.js), Höhe nach der Größe des Sitzes.
 */
export function siteItems(c, p, pl, r) {
  const items = [], Wd = pl.dims?.w ?? pl.hw * 2, Hd = pl.dims?.h ?? pl.hm ?? 12, d = pl.dims?.d ?? 12;
  const sd = pl.x < c.W / 2 ? 1 : -1;
  const Xc = pl.X + sd * (Wd / 2 + 7), Zc = pl.Z + d * 0.55, Hm = Math.max(22, Math.min(46, Hd * 1.25 + 8)), jib = Math.max(18, Math.min(32, Wd * 0.75));
  items.push({ z: Zc, f: () => towerCrane(c, Xc, Zc, Hm, jib, -sd, r.fork('kran'), { brand: 'BAU', trolley: jib * r.range(0.4, 0.75), loadY: r.range(6, 12) }) });
  // Bauzaun vor dem Baufeld, Container mit Fenster
  const Zf = pl.Z + 1.5, x0 = Xc - 7, x1 = Xc + 7;
  items.push({ z: Zf, f: () => mesh(c, x0, x1, Zf, 2.0, '#9aa2aa') });
  const Xk = Xc - sd * 3.5, Zk = Zf + 2.5;
  items.push({ z: Zk, f: () => {
    const Y = c.ground(Xk, Zk);
    c.foot('Baucontainer', Xk, Y, Zk);
    shadowBox(c, Xk - 3, Xk + 3, Zk, Zk + 2.4, 2.6, Y, 0.4);
    return solid(c, Xk - 3, Xk + 3, Y, Y + 2.6, Zk, Zk + 2.4, '#e8e4dc', { snow: true, face: (nm, F, w, h, nv, Z) => (nm === 'front'
      ? P(F.q(0.6, 1.0, 1.8, 2.0) + F.q(3.4, 1.0, 4.6, 2.0), c.air(warm(c) ? '#f2d79a' : mix(c.T.sky[2] ?? '#9ab', '#2a3550', 0.5), Z, 0.8)) + P(F.q(0, h - 0.25, w, h), c.air('#2f5d8a', Z, 0.8))
      : '') });
  } });
  return items;
}

// ================================================================================================ Plan
/** Kulissen je Region (Stufe 0–1: ruhige Lagen; ab Stufe 2 auch Stadt und Hafen) */
const REG_BG = {
  wiborg: { klein: ['vorstadt', 'altstadt'], gross: ['skyline', 'bankenviertel', 'vorstadt', 'kanal'] },
  nordhafen: { klein: ['vorstadt'], gross: ['hafen', 'promenade', 'vorstadt', 'industrie'] },
  talheim: { klein: ['huegel', 'vorstadt', 'felder'], gross: ['fluss', 'huegel', 'vorstadt', 'felder'] },
  kesselbach: { klein: ['vorstadt', 'industrie'], gross: ['industrie', 'vorstadt', 'fluss'] },
  oberwald: { klein: ['berge', 'seewald', 'huegel'], gross: ['berge', 'seewald', 'huegel', 'fluss'] },
  rotenmoor: { klein: ['moor', 'felder'], gross: ['moor', 'felder', 'industrie'] },
};
/** Motiv je Stufe und Branche */
export function sitzMotif(stage, sector) {
  const heavy = HEAVY.has(sector) && !['energy', 'utilities', 'logistics'].includes(sector);
  if (stage <= 0) return 'garage';
  if (stage === 1) return 'kleinbuero';
  if (stage === 2) {
    if (heavy) return 'werk';
    if (sector === 'logistics') return 'logistiksitz';
    if (sector === 'energy' || sector === 'utilities') return 'energiesitz';
    if (['media', 'tech', 'telecom'].includes(sector)) return 'medienhaus';
    return 'handelshaus';
  }
  if (stage === 3) return sector === 'banks' ? 'bankturm' : heavy ? 'werk' : 'glasturm';
  return heavy ? 'werk' : 'campus';
}
const TOD_OF = { morgen: 'dawn', tag: 'day', abend: 'dusk', nacht: 'night' };
/** Wetterart des Spiels → Tageszeit mit Wetter der Szene (Nacht bleibt Nacht) */
export function sitzTod(phase, weather, crisis = false) {
  const t = TOD_OF[phase] ?? 'day';
  if (t === 'night') return 'night';
  const w = String(weather ?? '');
  if (/gewitt|stuerm|stürm/.test(w)) return 'storm';
  if (/regen|regn/.test(w)) return 'rain';
  if (/schnee|verschn|frost/.test(w)) return 'snow';
  if (/nebel|nebl/.test(w)) return 'fog';
  if (/grau|wolkig|windig/.test(w) || crisis) return t === 'day' ? 'overcast' : t;
  return t;
}
/**
 * Plan des Firmensitzes für renderV3 (über planScene, damit Palette und Ausschnitt wie bei Nachrichtenbildern
 * entstehen). o: { seed, stage, sector, region, phase, weather, crisis, build, logo (Inhalt der 40er-Kachel), ticker,
 * w, h }. planScene wird hereingereicht (kein Zyklus zwischen scene.js und v3).
 */
export function sitzPlan(planScene, MOTIFS, o = {}) {
  const stage = Math.max(0, Math.min(4, Number(o.stage) || 0));
  const motif = sitzMotif(stage, o.sector);
  const m = MOTIFS.firmen.find((x) => x.k === motif);
  const r = rng(`${o.seed}|sitz`);
  const reg = REG_BG[o.region] ?? REG_BG.wiborg;
  let bgs = stage <= 1 ? reg.klein : reg.gross;
  if (m?.only) { const ok = bgs.filter((b) => m.only.includes(b)); bgs = ok.length ? ok : m.only; }
  // Baukran und Bauzaun stehen auf festem Boden (nicht auf der Kaimauer)
  if (o.build) { const ok = bgs.filter((b) => !['hafen', 'promenade', 'werft', 'kanal', 'bucht', 'kueste', 'fluss'].includes(b)); if (ok.length) bgs = ok; }
  const bg = bgs[Math.floor(r() * bgs.length)];
  const tod = sitzTod(o.phase, o.weather, o.crisis);
  const cue = o.logo ? { logo: o.logo, ticker: o.ticker ?? null } : null;
  const p = planScene({ seed: `sitz|${o.seed}`, category: 'firmen', motif, bg, tod, framing: r() < 0.7 ? 'wide' : 'low', mood: o.crisis ? -0.5 : 0.2, w: o.w ?? 320, h: o.h ?? 180, sector: o.sector ?? null, cue });
  p.key = `${p.key}|${stage}|${bg}|${tod}|${o.build ? 'b' : ''}${o.crisis ? 'k' : ''}`;
  p.sitz = { stage, build: !!o.build, crisis: !!o.crisis };
  return p;
}
