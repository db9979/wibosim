// Battle als Duell: beide Spieler (Avatar als Kopf auf einer gezeichneten Figur) stehen sich in einer wechselnden
// Kulisse gegenüber. Haltung und Miene folgen dem Vorsprung (gelassen, siegessicher, nervös, jubelnd), darunter ein
// Tauziehen, dessen Knoten zum Führenden wandert. Am Ende: Siegerpose mit erzeugtem Pokal, die Gegenseite gratuliert.
// Laufende Aktualisierungen verschieben nur den Knoten (CSS-Übergang); bei „Bewegung reduzieren“ steht alles still.
import { avatar, avatarImage, avatarHue, avatarLook } from '../avatar.js';
import { lookDecode, lookSvg } from './look.js';
import { hashStr, rng } from './emblem.js';
import { trophySvg } from './trophy.js';
import { esc, num, player } from '../util.js';
import { clanBadge } from '../clanmark.js';

const W = 320, FLOOR = 152;
const SKIN = ['#f3d2b5', '#e5b48f', '#c98e64', '#a26a43', '#7a4b2d', '#f0c9a0'];
const r1 = (x) => Math.round(x * 10) / 10;

// ---------------------------------------------------------------- Arena mit Publikum
// Halle mit Rängen: links die Anhänger von A in seiner Farbe, rechts die von B. Wer führt, dessen Seite jubelt (Arme
// hoch, Schals); Scheinwerfer auf beide, der des Führenden heller. Vorn eine Bühne mit Lichtkante, davor Köpfe von hinten.
// Oben eine Anzeigetafel mit dem Stand (wird bei jeder Aktualisierung nur im Text geändert).
const HYPE = { winner: 0.6, cheer: 0.45, confident: 0.2, neutral: 0.06, goodsport: 0.12, nervous: 0 };
const NEUTRAL = ['#4a5468', '#5d6a80', '#6b5a4e', '#3f5a52', '#58506e', '#7a6a58', '#46566e', '#6a6f78'];

function arena(s, mA, mB) {
  const r = rng(hashStr(`arena:${s.id}`));
  const hueA = avatarHue(s.aName), hueB = s.bBot ? 215 : avatarHue(s.bName);
  const fan = (h, l = 46) => `hsl(${h} 58% ${l}%)`;
  let o = '<defs><linearGradient id="duel-hall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1022"/><stop offset=".55" stop-color="#18203e"/><stop offset="1" stop-color="#0d1226"/></linearGradient>'
    + '<linearGradient id="duel-spot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6d6" stop-opacity=".9"/><stop offset="1" stop-color="#fff6d6" stop-opacity="0"/></linearGradient>'
    + '<radialGradient id="duel-floor" cx=".5" cy=".35" r=".7"><stop offset="0" stop-color="#3a3f6a"/><stop offset="1" stop-color="#1a1d36"/></radialGradient>'
    + '<linearGradient id="duel-led" x1="0" y1="0" x2="1" y2="0">'
    + `<stop offset="0" stop-color="${fan(hueA, 50)}"/><stop offset=".48" stop-color="${fan(hueA, 30)}"/><stop offset=".52" stop-color="${fan(hueB, 30)}"/><stop offset="1" stop-color="${fan(hueB, 50)}"/></linearGradient>`
    + '<path id="duel-sp" d="M-4.6 5.4Q-4.6 1.6 0 1.4Q4.6 1.6 4.6 5.4V8H-4.6Z"/></defs>';
  o += `<rect width="${W}" height="170" fill="url(#duel-hall)"/>`;
  // Dachträger mit Lampen
  o += '<path d="M0 6h320M0 6l20 8 20-8 20 8 20-8 20 8 20-8 20 8 20-8 20 8 20-8 20 8 20-8 20 8 20-8 20 8 20-8" fill="none" stroke="#2a3358" stroke-width="1.2"/>';
  for (const lx of [40, 120, 200, 280]) o += `<circle cx="${lx}" cy="9" r="2.2" fill="#fff4c4" opacity=".9"/><circle cx="${lx}" cy="9" r="6" fill="#fff4c4" opacity=".12"/>`;
  // Ränge: fünf Reihen, oben klein und im Dunst
  const up = [[], []];
  const rows = 5;
  for (let k = 0; k < rows; k++) {
    const t = k / (rows - 1);                 // 0 = hinten oben
    const y = 24 + k * 15, sc = 0.72 + t * 0.42, haze = (1 - t) * 0.5;
    o += `<rect x="0" y="${r1(y + 6.5 * sc)}" width="${W}" height="${r1(15 - 6.5 * sc + 2)}" fill="#232b4e"/>`;
    const step = 9.4 * sc;
    for (let x = -3 + (k % 2) * step / 2; x < W + 4; x += step * (0.92 + r() * 0.16)) {
      if (r() < 0.06) continue;                 // freier Platz
      const side = x < W / 2 ? 0 : 1;
      const hype = HYPE[side ? mB : mA] ?? 0;
      const own = r() < 0.58;
      const shirt = own ? fan(side ? hueB : hueA, 40 + Math.floor(r() * 16)) : NEUTRAL[Math.floor(r() * NEUTRAL.length)];
      const skin = SKIN[Math.floor(r() * SKIN.length)];
      const yy = y + r() * 1.4;
      const raised = own && r() < hype;
      const g = `<g transform="translate(${r1(x)} ${r1(yy)}) scale(${r1(sc * 0.95)})">`
        + (raised ? `<path d="M-3.4 3.5L-5.4 -3.6M3.4 3.5L5.4 -3.6" stroke="${shirt}" stroke-width="2" stroke-linecap="round"/><circle cx="-5.5" cy="-4" r="1.1" fill="${skin}"/><circle cx="5.5" cy="-4" r="1.1" fill="${skin}"/>` : '')
        + `<use href="#duel-sp" fill="${shirt}"/><circle cy="-1.2" r="2.7" fill="${skin}"/>`
        + (raised && r() < 0.35 ? `<rect x="-6" y="-8.2" width="12" height="3" rx=".8" fill="${fan(side ? hueB : hueA, 56)}"/>` : '')
        + '</g>';
      if (raised) up[side].push(g); else o += g;
    }
    // jubelnde Anhänger je Seite als Gruppe (wippt gemeinsam), danach Dunst über die Reihe
    o += `<g class="duel-fans duel-fans-a">${up[0].join('')}</g><g class="duel-fans duel-fans-b">${up[1].join('')}</g>`;
    up[0] = []; up[1] = [];
    if (haze > 0.01) o += `<rect y="${r1(y - 12)}" width="${W}" height="${r1(12 + 9 * sc)}" fill="#151b33" opacity="${r1(haze)}"/>`;
  }
  // Bande mit Lichtband
  o += `<rect y="96" width="${W}" height="9" fill="url(#duel-led)"/><rect y="96" width="${W}" height="1" fill="#fff" opacity=".35"/>`;
  for (let x = 6; x < W; x += 16) o += `<rect x="${x}" y="99" width="9" height="3" rx="1" fill="#fff" opacity=".18"/>`;
  // Hallenboden und Bühne
  o += `<rect y="105" width="${W}" height="65" fill="#121630"/>`;
  o += `<path d="M24 120Q160 110 296 120L310 ${FLOOR + 6}Q160 ${FLOOR + 14} 10 ${FLOOR + 6}Z" fill="url(#duel-floor)"/>`;
  o += `<path d="M10 ${FLOOR + 6}Q160 ${FLOOR + 14} 310 ${FLOOR + 6}" fill="none" stroke="#9fb4ff" stroke-width="1.2" opacity=".55"/>`;
  o += `<path d="M10 ${FLOOR + 6}Q160 ${FLOOR + 14} 310 ${FLOOR + 6}L312 170H8Z" fill="#0c0f22"/>`;
  for (let i = 0; i < 13; i++) { const x = 22 + i * 23; o += `<circle cx="${x}" cy="${r1(FLOOR + 11 + Math.sin((x / 320) * Math.PI) * 3.2)}" r="1.1" fill="#ffd77a" opacity=".85"/>`; }
  // Scheinwerfer: der Führende im helleren Licht
  const lead = (m) => (m === 'winner' || m === 'cheer' || m === 'confident' ? 0.3 : m === 'nervous' || m === 'goodsport' ? 0.12 : 0.2);
  o += `<path d="M38 0L62 0L120 ${FLOOR + 4}L64 ${FLOOR + 4}Z" fill="url(#duel-spot)" opacity="${lead(mA)}"/><path d="M258 0L282 0L256 ${FLOOR + 4}L200 ${FLOOR + 4}Z" fill="url(#duel-spot)" opacity="${lead(mB)}"/>`;
  o += `<ellipse cx="92" cy="${FLOOR + 2}" rx="30" ry="5.5" fill="#fff6d6" opacity="${r1(lead(mA) * 0.8)}"/><ellipse cx="228" cy="${FLOOR + 2}" rx="30" ry="5.5" fill="#fff6d6" opacity="${r1(lead(mB) * 0.8)}"/>`;
  // Anzeigetafel
  const live = s.live && !s.done;
  o += '<g class="duel-sb"><path d="M160 0v5" stroke="#3a4570" stroke-width="1.5"/><rect x="100" y="5" width="120" height="27" rx="4" fill="#070a16" stroke="#3a4570" stroke-width="1.2"/>'
    + `<text x="160" y="12.6" text-anchor="middle" font-size="5.4" font-weight="800" fill="${live ? '#ff6b6b' : '#c9d3f0'}" letter-spacing=".12em" style="font-family:inherit">${s.done ? 'ENDSTAND' : live ? '● LIVE' : 'ABGABE'}</text>`
    + `<text class="duel-sb-a" x="156" y="26" text-anchor="end" font-size="8.6" font-weight="800" fill="${fan(hueA, 66)}" style="font-family:inherit;font-variant-numeric:tabular-nums">${esc(s.aTxt ?? '')}</text>`
    + '<text x="160" y="25.6" text-anchor="middle" font-size="8" font-weight="800" fill="#6f7aa0">:</text>'
    + `<text class="duel-sb-b" x="164" y="26" font-size="8.6" font-weight="800" fill="${fan(hueB, 66)}" style="font-family:inherit;font-variant-numeric:tabular-nums">${esc(s.bTxt ?? '')}</text></g>`;
  return o;
}

/** Köpfe von hinten vor der Bühne (Vordergrund) */
function frontRow(s, mA, mB) {
  const r = rng(hashStr(`vorn:${s.id}`));
  let o = '<g class="duel-front">';
  for (let x = -6; x < W + 8; x += 15 + r() * 6) {
    const side = x < W / 2 ? 0 : 1, hype = HYPE[side ? mB : mA] ?? 0;
    const y = 166 + r() * 3, rr = 7 + r() * 2.2;
    if (r() < hype * 0.7) o += `<path d="M${r1(x - 4)} ${r1(y - 4)}l-3 -14M${r1(x + 4)} ${r1(y - 4)}l3 -14" stroke="#05070f" stroke-width="3.4" stroke-linecap="round"/>`;
    o += `<ellipse cx="${r1(x)}" cy="${r1(y + rr * 0.9)}" rx="${r1(rr * 1.7)}" ry="${r1(rr)}" fill="#05070f"/><circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(rr * 0.78)}" fill="#0a0d1a"/>`;
  }
  return `${o}</g>`;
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

// Ausdruck der Spielerfigur je Stimmung im Duell (die Figur zeigt ihn selbst, ohne aufgemaltes Gesicht)
const LOOK_MOOD = { neutral: 'neutral', confident: 'smile', nervous: 'worried', cheer: 'cheer', winner: 'cheer', goodsport: 'smile' };
/** Spielerfigur als Kopf (oder null, wenn der Spieler keine gewählt hat) */
function lookHead(name, x, y, mood, bot) {
  const lk = !bot && !avatarImage(name) ? lookDecode(avatarLook(name) ?? '') : null;
  if (!lk) return null;
  const svg = lookSvg(lk, { size: 36, mood: LOOK_MOOD[mood] ?? 'neutral', zoom: 'kopf' }).replace(/^<svg class="[^"]*"/, `<svg x="${r1(x - 18)}" y="${r1(y - 18)}" clip-path="url(#duel-hclip)"`);
  return `<g>${svg}<circle cx="${r1(x)}" cy="${r1(y)}" r="18" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.5"/></g>`;
}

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
    head: `<g class="duel-headg">${lookHead(name, hx, hy, mood, bot) ?? head(name, hx, hy, bot) + face(hx, hy, mood)}</g>${trophy}`,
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
  return `<svg class="duel-stage" viewBox="0 0 ${W} 170" role="img" aria-label="${esc(`${label} – in der Arena vor Publikum`)}" focusable="false" preserveAspectRatio="xMidYMid slice">`
    + '<defs><clipPath id="duel-hclip" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath></defs>'
    + arena(s, mA, mB)
    + `<ellipse cx="92" cy="${FLOOR + 2}" rx="22" ry="4" fill="#000" opacity=".35"/><ellipse cx="228" cy="${FLOOR + 2}" rx="22" ry="4" fill="#000" opacity=".35"/>`
    + (s.done && s.winner ? confetti(s.id) : '')
    + `<g class="duel-a duel-m-${mA}">${fa.body}${fa.head}${emote(fa, mA, s.id)}</g>`
    + `<g class="duel-b duel-m-${mB}">${fb.body}${fb.head}${emote(fb, mB, s.id)}</g>`
    + frontRow(s, mA, mB)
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
  set('.duel-sb-a', esc(s.aTxt ?? ''));
  set('.duel-sb-b', esc(s.bTxt ?? ''));
  const tug = el.querySelector('.duel-tug');
  if (tug) tug.setAttribute('aria-valuenow', String(Math.round(100 - pos)));
  if (el._duelPos !== pos) {
    const knot = el.querySelector('.duel-knot');
    const go = () => knot?.style.setProperty('--x', `${r1(pos)}%`);
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(go)); else go();
    el._duelPos = pos;
  }
}
