// Battle als Duell: beide Spieler (Avatar als Kopf auf einer gezeichneten Figur) stehen sich in einer wechselnden
// Kulisse gegenüber. Haltung und Miene folgen dem Vorsprung (gelassen, siegessicher, nervös, jubelnd), darunter ein
// Tauziehen, dessen Knoten zum Führenden wandert. Am Ende: Siegerpose mit erzeugtem Pokal, die Gegenseite gratuliert.
// Laufende Aktualisierungen verschieben nur den Knoten (CSS-Übergang); bei „Bewegung reduzieren“ steht alles still.
import { avatar, avatarImage, avatarHue } from '../avatar.js';
import { hashStr, rng } from './emblem.js';
import { trophySvg } from './trophy.js';
import { esc, num, player } from '../util.js';
import { clanBadge } from '../clanmark.js';

const W = 320, FLOOR = 152;
const SKIN = ['#f3d2b5', '#e5b48f', '#c98e64', '#a26a43', '#7a4b2d', '#f0c9a0'];
const r1 = (x) => Math.round(x * 10) / 10;

// ---------------------------------------------------------------- Kulissen
function backdrop(seed) {
  const r = rng(hashStr(`kulisse:${seed}`));
  const v = Math.floor(r() * 6), pal = Math.floor(r() * 3);
  const g = (id, stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map((c, i) => `<stop offset="${(i / (stops.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const sky = `duel-sky-${v}-${pal}`;
  let s = '';
  if (v === 0) {   // Börsensaal mit Kurstafel
    const wall = [['#1d2a4a', '#0f1628'], ['#3a2433', '#1a1018'], ['#21363a', '#0e1a1c']][pal];
    s += `<defs>${g(sky, wall)}</defs><rect width="${W}" height="170" fill="url(#${sky})"/>`;
    s += '<rect x="58" y="14" width="204" height="52" rx="4" fill="#0a0f1a" stroke="#3b4a6b" stroke-width="2"/>';
    let x = 66;
    for (let i = 0; i < 16; i++, x += 12) {
      const up = r() > 0.45, h = 6 + r() * 16, y = 22 + r() * (36 - h);
      s += `<rect x="${x}" y="${r1(y)}" width="6" height="${r1(h)}" fill="${up ? '#2bd36b' : '#ff5c5c'}" opacity=".85"/><path d="M${x + 3} ${r1(y - 3)}v${r1(h + 6)}" stroke="${up ? '#2bd36b' : '#ff5c5c'}" stroke-width="1" opacity=".7"/>`;
    }
    s += '<path d="M14 16h20v136H14zM286 16h20v136h-20z" fill="#ffffff" opacity=".07"/><path d="M10 16h28M282 16h28" stroke="#fff" stroke-width="3" opacity=".12"/>';
    s += `<rect y="${FLOOR}" width="${W}" height="18" fill="#5a3b22"/>${Array.from({ length: 11 }, (_, i) => `<path d="M${i * 32} ${FLOOR}l-8 18" stroke="#3a2412" stroke-width="1.4"/>`).join('')}`;
  } else if (v === 1) {   // Hafen in der Abenddämmerung
    const st = [['#ff9a5a', '#c8507a', '#3a2a66'], ['#ffd27a', '#e88a5a', '#4a3a7a'], ['#9ad0ff', '#5a8ac8', '#203a6a']][pal];
    s += `<defs>${g(sky, st)}</defs><rect width="${W}" height="170" fill="url(#${sky})"/><circle cx="160" cy="96" r="22" fill="#fff3c4" opacity=".75"/>`;
    s += '<rect y="104" width="320" height="48" fill="#1c3a5c"/>';
    for (let i = 0; i < 5; i++) s += `<path d="M${r1(r() * 280)} ${112 + i * 8}h${r1(18 + r() * 30)}" stroke="#9cc7ff" stroke-width="1.4" opacity=".45"/>`;
    s += '<path d="M276 104V64l4-6 4 6v40z" fill="#e9edf3"/><path d="M276 76h8v6h-8zM276 90h8v6h-8z" fill="#c4363b"/><path d="M272 58h16l-8-8z" fill="#c4363b"/><path d="M284 61l30-8v14z" fill="#fff6b0" opacity=".55"/>';
    s += '<path d="M30 100h44l-6 8H36z" fill="#2a1f2e"/><path d="M51 70v30M52 72c10 6 14 14 14 26H52z" stroke="#2a1f2e" stroke-width="2" fill="#f3e6c8" opacity=".9"/>';
    s += `<rect y="${FLOOR}" width="${W}" height="18" fill="#7a5532"/>${Array.from({ length: 16 }, (_, i) => `<path d="M${i * 20} ${FLOOR}v18" stroke="#4e321a" stroke-width="1.2"/>`).join('')}`;
  } else if (v === 2) {   // Bergland
    const st = [['#bfe3ff', '#eaf6ff'], ['#ffe2b8', '#fff4e0'], ['#d6d0ff', '#f2efff']][pal];
    s += `<defs>${g(sky, st)}</defs><rect width="${W}" height="170" fill="url(#${sky})"/><circle cx="${r1(60 + r() * 200)}" cy="34" r="14" fill="#ffd34d" opacity=".9"/>`;
    s += '<path d="M0 120l50-60 30 30 40-56 50 66 40-40 50 50 60-60v110H0z" fill="#8aa3c4"/><path d="M110 34l10 14-6-2-4 6-4-6-6 2zM270 54l8 10-5-1-3 4-3-4-5 1z" fill="#fff"/>';
    s += '<path d="M0 132q60-24 120-6t110-4 90 2v28H0z" fill="#5f9a5a"/>';
    s += `<rect y="${FLOOR}" width="${W}" height="18" fill="#4c8a48"/>${Array.from({ length: 22 }, () => `<path d="M${r1(r() * 320)} ${FLOOR + 4 + r1(r() * 10)}l2-4 2 4" stroke="#2f6a2c" stroke-width="1" fill="none"/>`).join('')}`;
  } else if (v === 3) {   // Stadt bei Nacht
    const st = [['#0b1230', '#1c2c5a'], ['#1a0f2e', '#3a2356'], ['#0a1a24', '#183a48']][pal];
    s += `<defs>${g(sky, st)}</defs><rect width="${W}" height="170" fill="url(#${sky})"/>`;
    for (let i = 0; i < 26; i++) s += `<circle cx="${r1(r() * 320)}" cy="${r1(r() * 60)}" r="${r1(0.5 + r())}" fill="#fff" opacity="${r1(0.4 + r() * 0.5)}"/>`;
    s += '<path d="M262 16a14 14 0 1 0 10 24 11 11 0 1 1-10-24z" fill="#fff4c8"/>';
    let x = 0;
    while (x < W) {
      const w = 18 + r() * 26, h = 30 + r() * 60;
      s += `<rect x="${r1(x)}" y="${r1(FLOOR - h)}" width="${r1(w)}" height="${r1(h)}" fill="#141c34"/>`;
      for (let yy = FLOOR - h + 6; yy < FLOOR - 8; yy += 9) for (let xx = x + 4; xx < x + w - 5; xx += 7) if (r() > 0.55) s += `<rect x="${r1(xx)}" y="${r1(yy)}" width="3" height="4" fill="#ffd77a" opacity=".8"/>`;
      x += w + 2;
    }
    s += `<rect y="${FLOOR}" width="${W}" height="18" fill="#2a2f3c"/><path d="M0 ${FLOOR + 9}h320" stroke="#e3b341" stroke-width="1.5" stroke-dasharray="14 10" opacity=".6"/>`;
  } else if (v === 4) {   // Arena mit Scheinwerfern
    const st = [['#1a1030', '#2c1a4a'], ['#101a2c', '#1c2e4c'], ['#2a1414', '#4a2020']][pal];
    s += `<defs>${g(sky, st)}</defs><rect width="${W}" height="170" fill="url(#${sky})"/>`;
    for (let row = 0; row < 4; row++) for (let i = 0; i < 34; i++) s += `<circle cx="${r1(i * 9.6 + (row % 2) * 4.8)}" cy="${30 + row * 12}" r="3.4" fill="hsl(${Math.floor(r() * 360)} 30% ${30 + row * 6}%)"/>`;
    s += '<path d="M60 0l-30 152h90zM260 0l-60 152h90z" fill="#fff8d0" opacity=".14"/><rect y="84" width="320" height="6" fill="#000" opacity=".3"/>';
    s += `<rect y="${FLOOR}" width="${W}" height="18" fill="#3c2a5a"/><ellipse cx="92" cy="${FLOOR + 3}" rx="34" ry="5" fill="#fff8d0" opacity=".18"/><ellipse cx="228" cy="${FLOOR + 3}" rx="34" ry="5" fill="#fff8d0" opacity=".18"/>`;
  } else {   // Marktplatz mit Ständen
    const st = [['#a8d8ff', '#e8f4ff'], ['#ffd0a8', '#fff0e0'], ['#c8f0d8', '#f0fff6']][pal];
    const aw = [['#c4363b', '#f3e6c8'], ['#2756a8', '#f3e6c8'], ['#2f8a4e', '#f3e6c8']][(pal + Math.floor(r() * 3)) % 3];
    s += `<defs>${g(sky, st)}</defs><rect width="${W}" height="170" fill="url(#${sky})"/>`;
    s += '<path d="M0 60h70l10-14h40l10 14h60V40l20-18 20 18v20h90v92H0z" fill="#d9c8a8" opacity=".55"/>';
    for (const sx of [8, 242]) {
      s += `<rect x="${sx}" y="96" width="70" height="56" fill="#8a6038"/><rect x="${sx + 4}" y="112" width="62" height="10" fill="#e3b341"/>`;
      for (let i = 0; i < 7; i++) s += `<path d="M${sx + i * 10} 82h10v14q-5 5-10 0z" fill="${aw[i % 2]}"/>`;
    }
    s += `<rect y="${FLOOR}" width="${W}" height="18" fill="#9a9184"/>${Array.from({ length: 40 }, (_, i) => `<ellipse cx="${(i % 20) * 16 + (i >= 20 ? 8 : 0)}" cy="${FLOOR + (i >= 20 ? 13 : 5)}" rx="7" ry="3" fill="#7d756a"/>`).join('')}`;
  }
  return s;
}

// ---------------------------------------------------------------- Figuren
// Ortskoordinaten: Füße bei (0, 0), Blick nach +x (zum Gegner). [Ellbogen, Hand] für hinteren und vorderen Arm.
const POSES = {
  neutral: [
    { arms: [[[-16, -61], [-15, -43]], [[17, -61], [18, -43]]], legs: 'stand' },
    { arms: [[[-17, -62], [-12, -46]], [[18, -64], [24, -52]]], legs: 'stand', extra: 'point' },
  ],
  confident: [
    { arms: [[[-27, -63], [-13, -50]], [[27, -63], [13, -50]]], legs: 'wide' },
    { arms: [[[-14, -62], [9, -66]], [[15, -61], [-6, -64]]], legs: 'wide', crossed: true },
    { arms: [[[-16, -61], [-15, -43]], [[25, -70], [27, -90]]], legs: 'stand', extra: 'thumb' },
  ],
  nervous: [
    { arms: [[[-14, -62], [5, -61]], [[15, -63], [7, -92]]], legs: 'back', head: [-3, 1] },
    { arms: [[[-19, -67], [-11, -85]], [[21, -67], [27, -85]]], legs: 'back', head: [-4, 0] },
    { arms: [[[-16, -61], [-15, -43]], [[24, -94], [9, -117]]], legs: 'stand', head: [-2, 1] },
  ],
  cheer: [
    { arms: [[[-22, -100], [-28, -122]], [[22, -100], [28, -122]]], legs: 'stand' },
    { arms: [[[-20, -66], [-24, -54]], [[26, -93], [24, -118]]], legs: 'wide', extra: 'fist' },
    { arms: [[[-30, -96], [-42, -109]], [[30, -96], [42, -109]]], legs: 'jump', lift: 12 },
  ],
  winner: [
    { arms: [[[-22, -100], [-28, -122]], [[21, -100], [22, -124]]], legs: 'wide', extra: 'trophy' },
    { arms: [[[-22, -100], [-28, -122]], [[22, -64], [24, -78]]], legs: 'wide', extra: 'trophy' },
    { arms: [[[-30, -96], [-42, -109]], [[21, -100], [22, -124]]], legs: 'jump', lift: 10, extra: 'trophy' },
  ],
  goodsport: [
    { arms: [[[-6, -60], [15, -71]], [[18, -58], [20, -73]]], legs: 'stand', extra: 'clap' },
    { arms: [[[-16, -61], [-15, -43]], [[23, -86], [25, -106]]], legs: 'stand', extra: 'wave' },
    { arms: [[[-16, -61], [-15, -43]], [[16, -62], [4, -72]]], legs: 'stand', extra: 'heart' },
  ],
};
const LEGS = {
  stand: [[[-7, -22], [-8, 0]], [[8, -22], [9, 0]]],
  wide: [[[-11, -22], [-16, 0]], [[12, -22], [17, 0]]],
  back: [[[-9, -22], [-13, 0]], [[9, -22], [11, 0]]],
  jump: [[[-12, -22], [-6, -4]], [[13, -24], [9, -6]]],
};
const FACES = {
  neutral: ['M-9 -11h6M3 -11h6', 'M-4 12h8', false],
  confident: ['M-9 -10.5l6 .8M3 -12.5l6-1.6', 'M-4.5 11.5q5 2.8 9-1.8', false],
  nervous: ['M-9 -10l6-2.6M3 -12.6l6 2.6', 'M-5.5 12.6q1.4-2 2.8 0t2.8 0 2.8 0 2.8 0', false],
  cheer: ['M-9 -12q3-3.4 6 0M3 -12q3-3.4 6 0', 'M-5.5 9.5h11q0 6.5-5.5 6.5t-5.5-6.5z', true],
  winner: ['M-9 -12.5q3-3.4 6 0M3 -12.5q3-3.4 6 0', 'M-6 9.5h12q0 7-6 7t-6-7z', true],
  goodsport: ['M-9 -11q3-1.8 6 0M3 -11q3-1.8 6 0', 'M-4.5 10.5q4.5 4.2 9 0', false],
};

function face(cx, cy, mood) {
  const [brow, mouth, open] = FACES[mood] ?? FACES.neutral;
  const t = `translate(${r1(cx)} ${r1(cy)})`;
  return `<g transform="${t}" fill="none" stroke-linecap="round" stroke-linejoin="round" class="duel-face">`
    + `<path d="${brow} ${open ? '' : mouth}" stroke="#000" stroke-opacity=".5" stroke-width="3.4"/>`
    + `<path d="${brow} ${open ? '' : mouth}" stroke="#fff" stroke-width="1.7"/>`
    + (open ? `<path d="${mouth}" fill="#3a1420" stroke="#fff" stroke-width="1.4"/>` : '')
    + '</g>';
}

function head(name, x, y, bot) {
  const file = !bot ? avatarImage(name) : null;
  if (file) return `<g><image href="/img/${esc(file)}" x="${r1(x - 18)}" y="${r1(y - 18)}" width="36" height="36" clip-path="url(#duel-hclip)" preserveAspectRatio="xMidYMid slice"/><circle cx="${r1(x)}" cy="${r1(y)}" r="18" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.5"/></g>`;
  return avatar(name, { size: 36, badge: bot ? 'bot' : undefined }).replace('<svg ', `<svg x="${r1(x - 18)}" y="${r1(y - 18)}" `);
}

const arm = (s, [e, h], col, skin) => `<path d="M${s[0]} ${s[1]}L${e[0]} ${e[1]}L${h[0]} ${h[1]}" fill="none" stroke="${col}" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${h[0]}" cy="${h[1]}" r="4.6" fill="${skin}"/>`;

/** eine Figur: { body (im gespiegelten Ortsraster), head (absolut), headPos } */
function figure({ name, x, flip, mood, seed, bot, trophySeed }) {
  const r = rng(hashStr(`pose:${seed}:${name}:${mood}`));
  const list = POSES[mood] ?? POSES.neutral;
  const pose = list[Math.floor(r() * list.length) % list.length];
  const hue = avatarHue(name);
  const jacket = bot ? '#56607a' : `hsl(${hue} 42% 34%)`, jacketHi = bot ? '#6d7894' : `hsl(${hue} 42% 42%)`;
  const tie = bot ? '#e3b341' : `hsl(${(hue + 170) % 360} 62% 52%)`;
  const skin = bot ? '#b9c2d6' : SKIN[hashStr(name) % SKIN.length];
  const lift = pose.lift ?? 0;
  const [hdx, hdy] = pose.head ?? [0, 0];
  const legs = LEGS[pose.legs] ?? LEGS.stand;
  const leg = (hip, [k, f]) => `<path d="M${hip} -44L${k[0]} ${k[1]}L${f[0]} ${f[1]}" fill="none" stroke="#283041" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="${f[0] + 3}" cy="${f[1] + 1}" rx="7" ry="3.2" fill="#12151d"/>`;
  const [bArm, fArm] = pose.arms;
  let extra = '';
  const fh = fArm[1];
  if (pose.extra === 'thumb') extra = `<path d="M${fh[0] - 1.5} ${fh[1] - 3}v-7" stroke="${skin}" stroke-width="3.4" stroke-linecap="round"/>`;
  if (pose.extra === 'fist') extra = `<circle cx="${fh[0]}" cy="${fh[1]}" r="5.6" fill="${skin}" stroke="#000" stroke-opacity=".2"/>`;
  if (pose.extra === 'point') extra = `<path d="M${fh[0] + 3} ${fh[1]}h6" stroke="${skin}" stroke-width="3" stroke-linecap="round"/>`;
  if (pose.extra === 'wave') extra = `<path d="M${fh[0] + 7} ${fh[1] - 8}q4 4 0 8M${fh[0] + 11} ${fh[1] - 11}q6 7 0 14" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".8"/>`;
  if (pose.extra === 'clap') extra = `<path d="M30 -82l5-4M31 -74h6M30 -66l5 4" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".85"/>`;
  if (pose.extra === 'heart') extra = `<path d="M4 -76c-2-3-7-2-6 2 1 3 6 6 6 6s5-3 6-6c1-4-4-5-6-2z" fill="#e85a7a" stroke="#fff" stroke-width=".8"/>`;
  const body = `<g class="duel-body">${arm([-12, -80], bArm, jacket, skin)}${leg(-7, legs[0])}${leg(7, legs[1])}`
    + `<path d="M-3.5 -92h7v8h-7z" fill="${skin}"/>`
    + `<path d="M-14 -82Q0 -87 14 -82L12 -44Q0 -40 -12 -44Z" fill="${jacket}"/><path d="M-14 -82Q0 -87 14 -82L13 -70Q0 -74 -13 -70Z" fill="${jacketHi}" opacity=".5"/>`
    + `<path d="M-5.5 -84.5L0 -70l5.5-14.5z" fill="#f4f1ea"/><path d="M-1.7 -81h3.4l1 17-2.7 4-2.7-4z" fill="${tie}"/>`
    + `${pose.crossed ? `<path d="M-10 -66H12" stroke="${jacketHi}" stroke-width="9" stroke-linecap="round"/>` : ''}${arm([12, -80], fArm, jacket, skin)}${extra}</g>`;
  const sx = flip ? -1 : 1;
  const hx = x + sx * hdx, hy = FLOOR - lift - 104 + hdy;
  let trophy = '';
  if (pose.extra === 'trophy') trophy = `<g transform="translate(${r1(x + sx * fh[0] - 12)} ${r1(Math.max(6, FLOOR - lift + fh[1] - 26))})">${trophySvg(trophySeed, { size: 24 }).replace('<svg ', '<svg x="0" y="0" ')}</g>`;
  return {
    body: `<g class="duel-fig" transform="translate(${x} ${FLOOR - lift}) scale(${sx} 1)">${body}</g>`,
    head: `<g class="duel-headg">${head(name, hx, hy, bot)}${face(hx, hy, mood)}</g>${trophy}`,
    hx, hy, outward: -sx,
  };
}

function emote(f, mood, seed) {
  const x = f.hx + f.outward * 24, y = f.hy - 14;
  if (mood === 'nervous') return `<g class="duel-emote"><path d="M${r1(x)} ${r1(y - 6)}q4.5 5.5 4.5 8.5a4.5 4.5 0 0 1-9 0q0-3 4.5-8.5z" fill="#8fd0ff" stroke="#fff" stroke-width="1"/><path d="M${r1(x + f.outward * 7)} ${r1(y + 10)}q3 3.5 3 5.5a3 3 0 0 1-6 0q0-2 3-5.5z" fill="#8fd0ff" stroke="#fff" stroke-width=".8"/></g>`;
  if (mood === 'cheer' || mood === 'winner') return `<g class="duel-emote" stroke="#ffd34d" stroke-width="2.2" stroke-linecap="round"><path d="M${r1(f.hx - 12)} ${r1(f.hy - 26)}l-4-6M${r1(f.hx)} ${r1(f.hy - 29)}v-7M${r1(f.hx + 12)} ${r1(f.hy - 26)}l4-6"/></g>`;
  if (mood === 'confident') { const sx = f.hx - f.outward * 22, sy = f.hy - 18; return `<path class="duel-emote" d="M${r1(sx)} ${r1(sy - 6)}l1.6 4.4 4.4 1.6-4.4 1.6-1.6 4.4-1.6-4.4-4.4-1.6 4.4-1.6z" fill="#fff6b0"/>`; }
  return '';
}

function confetti(seed) {
  const r = rng(hashStr(`konfetti:${seed}`));
  const cols = ['#e3b341', '#c4363b', '#2bd36b', '#4c8dff', '#e88fa6', '#fff'];
  let s = '<g class="duel-confetti">';
  for (let i = 0; i < 34; i++) s += `<rect x="${r1(r() * 316)}" y="${r1(r() * 120)}" width="${r1(3 + r() * 3)}" height="${r1(2 + r() * 2)}" fill="${cols[i % cols.length]}" transform="rotate(${Math.floor(r() * 180)} ${r1(r() * 316)} ${r1(r() * 120)})" opacity=".9"/>`;
  return `${s}</g>`;
}

/** Stimmung aus dem Vorsprung in Prozentpunkten (eigene Rendite minus Gegner) */
export function duelMood(d) { return d > 1.5 ? 'cheer' : d > 0.25 ? 'confident' : d >= -0.25 ? 'neutral' : 'nervous'; }
/** Lage des Knotens im Tauziehen (Prozent von links): Führt A, wandert er nach links */
export function tugPos(d) { return 50 - 44 * Math.tanh(d / 2.5); }

/** Szene als SVG-Text (ohne Namen und Tauziehen) */
export function duelSceneSvg(s, mA, mB) {
  const fa = figure({ name: s.aName, x: 92, flip: false, mood: mA, seed: s.id, bot: false, trophySeed: s.id });
  const fb = figure({ name: s.bName, x: 228, flip: true, mood: mB, seed: s.id, bot: !!s.bBot, trophySeed: s.id });
  const label = s.done
    ? (s.winner ? `${s.winner} gewinnt das Duell` : 'Unentschieden')
    : `${s.aName} gegen ${s.bName}`;
  return `<svg class="duel-stage" viewBox="0 0 ${W} 170" role="img" aria-label="${esc(label)}" focusable="false" preserveAspectRatio="xMidYMid slice">`
    + '<defs><clipPath id="duel-hclip" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath></defs>'
    + backdrop(s.id)
    + `<ellipse cx="92" cy="${FLOOR + 2}" rx="22" ry="4" fill="#000" opacity=".25"/><ellipse cx="228" cy="${FLOOR + 2}" rx="22" ry="4" fill="#000" opacity=".25"/>`
    + (s.done && s.winner ? confetti(s.id) : '')
    + `<g class="duel-a duel-m-${mA}">${fa.body}${fa.head}${emote(fa, mA, s.id)}</g>`
    + `<g class="duel-b duel-m-${mB}">${fb.body}${fb.head}${emote(fb, mB, s.id)}</g>`
    + (s.done ? '' : `<text x="160" y="96" text-anchor="middle" font-size="22" font-weight="900" fill="#fff" stroke="#000" stroke-opacity=".45" stroke-width="3" paint-order="stroke" style="font-family:inherit;letter-spacing:.04em">VS</text>`)
    + '</svg>';
}

function caption(s, d) {
  if (s.done) return s.winner ? `<b>${esc(s.winner)}</b> gewinnt das Duell – ${esc(s.winner === s.aName ? s.bName : s.aName)} gratuliert fair.` : 'Unentschieden – beide geben sich die Hand.';
  if (!s.live) return 'Die Abgaben laufen – das Tauziehen beginnt mit der Wertung.';
  if (Math.abs(d) < 0.005) return 'Gleichstand – noch ist alles offen.';
  const lead = d > 0 ? s.aName : s.bName;
  return `<b>${esc(lead)}</b> führt mit ${num(Math.abs(d))} Prozentpunkten.`;
}

/**
 * Duell zeichnen bzw. aktualisieren. s: {id, aName, bName, bBot, aRet, bRet, aTxt, bTxt, live, done, winner, me}
 * Ändern sich nur die Zahlen, wandert der Knoten (CSS-Übergang); bei anderer Stimmung wird die Szene neu gezeichnet.
 */
export function renderDuel(el, s) {
  if (!el) return;
  const d = s.live || s.done ? (Number(s.aRet) || 0) - (Number(s.bRet) || 0) : 0;
  const win = s.done ? s.winner : null;
  const mA = s.done ? (win === s.aName ? 'winner' : 'goodsport') : duelMood(d);
  const mB = s.done ? (win === s.bName ? 'winner' : 'goodsport') : duelMood(-d);
  const pos = s.done ? (win === s.aName ? 8 : win === s.bName ? 92 : 50) : tugPos(d);
  const ba = clanBadge(s.aName, { size: 18 }), bb = s.bBot ? '' : clanBadge(s.bName, { size: 18 });
  const key = [s.id, s.aName, s.bName, mA, mB, s.done ? 1 : 0, win, s.me, ba, bb].join('|');
  if (el._duelKey !== key) {
    const start = el._duelId === s.id && Number.isFinite(el._duelPos) ? el._duelPos : pos;
    const side = (k, name, bot, badge) => `<div class="duel-n duel-n${k}${s.me === name ? ' me' : ''}">${badge}${bot ? `<b class="duel-bot">${esc(name)}</b>` : player(name)}${s.me === name ? ' <span class="duel-you">du</span>' : ''}<b class="duel-r duel-r${k}"></b></div>`;
    el.innerHTML = `<div class="duel${s.done ? ' duel-done' : ''}">${duelSceneSvg(s, mA, mB)}`
      + `<div class="duel-names">${side('a', s.aName, false, ba)}${side('b', s.bName, !!s.bBot, bb)}</div>`
      + `<div class="duel-tug" role="meter" aria-valuemin="0" aria-valuemax="100" aria-label="Tauziehen: Knoten wandert zum Führenden"><span class="duel-rope"></span><span class="duel-mid"></span><span class="duel-knot" style="--x:${r1(start)}%"></span></div>`
      + '<p class="duel-cap small" aria-live="polite"></p></div>';
    el._duelKey = key;
    el._duelId = s.id;
    el._duelPos = start;
  }
  const set = (sel, html) => { const n = el.querySelector(sel); if (n && n._h !== html) { n.innerHTML = html; n._h = html; } };
  set('.duel-ra', s.aTxt ?? '');
  set('.duel-rb', s.bTxt ?? '');
  set('.duel-cap', caption(s, d));
  const tug = el.querySelector('.duel-tug');
  if (tug) tug.setAttribute('aria-valuenow', String(Math.round(100 - pos)));
  if (el._duelPos !== pos) {
    const knot = el.querySelector('.duel-knot');
    const go = () => knot?.style.setProperty('--x', `${r1(pos)}%`);
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(go)); else go();
    el._duelPos = pos;
  }
}
