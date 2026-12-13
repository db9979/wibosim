// Siegerehrung nach einem Turnier: Podest mit den Plätzen 1, 2 und 3 auf einer Bühne mit Vorhang und Scheinwerfern.
// Die Turnierleitung (Porträt aus people.js) reicht dem Sieger den Pokal (art/trophy.js, nur dessen Schnittstelle);
// Platz 2 und 3 tragen Medaillen. Die Übergabe ist eine kurze CSS-Bewegung – bei „Bewegung reduzieren“ steht der
// Pokal gleich in den Händen des Siegers. Reine Funktionen bis auf avatar.js (Kopf der Spieler).
import { avatar, avatarImage, avatarHue } from '../avatar.js';
import { hashStr, rng } from './emblem.js';
import { trophySvg } from './trophy.js';
import { portrait, portraitTraits, SKIN as PPL_SKIN } from './people.js';
import { esc } from '../util.js';

const r1 = (x) => Math.round(x * 10) / 10;

/**
 * Plätze aus dem Turnierbaum: 1 = Sieger des Finales, 2 = unterlegen im Finale, 3 = der bessere der beiden im Halbfinale
 * Ausgeschiedenen (höhere Rendite, bei Gleichstand der besser Gesetzte). Ohne Finale: null.
 * @returns {null|{first: string, second: string|null, third: string|null, thirdNote: string}}
 */
export function podiumPlaces(t) {
  const rounds = t?.rounds ?? [];
  const fin = rounds.at(-1)?.matches?.[0];
  const first = t?.winnerName ?? fin?.winnerName ?? null;
  if (!first || !fin) return null;
  const second = t.runnerUpName ?? (fin.aName === first ? fin.bName : fin.aName) ?? null;
  let third = null, thirdNote = '';
  const semis = rounds.length >= 2 ? rounds.at(-2).matches ?? [] : [];
  const losers = semis.filter((m) => m.status === 'done' && m.winnerName && m.aName && m.bName).map((m) => {
    const k = m.winnerName === m.aName ? 'b' : 'a';
    return { name: m[`${k}Name`], ret: Number(m[`${k}Return`]), seed: Number(m[`${k}Seed`]) || 99 };
  });
  if (losers.length) {
    losers.sort((x, y) => (Number.isFinite(y.ret) ? y.ret : -1e9) - (Number.isFinite(x.ret) ? x.ret : -1e9) || x.seed - y.seed);
    third = losers[0].name;
    thirdNote = losers.length > 1 ? 'Platz 3: bessere Rendite der beiden im Halbfinale Ausgeschiedenen' : '';
  }
  return { first, second, third, thirdNote };
}

function head(name, x, y, rad) {
  const file = avatarImage(name);
  if (file) return `<image href="/img/${esc(file)}" x="${r1(x - rad)}" y="${r1(y - rad)}" width="${2 * rad}" height="${2 * rad}" clip-path="url(#pod-hclip)" preserveAspectRatio="xMidYMid slice"/><circle cx="${r1(x)}" cy="${r1(y)}" r="${rad}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.2"/>`;
  return avatar(name, { size: 2 * rad }).replace('<svg ', `<svg x="${r1(x - rad)}" y="${r1(y - rad)}" `);
}

const MEDAL = { 1: ['#ffe27a', '#d39a1c'], 2: ['#f4f7fb', '#9aa6ba'], 3: ['#f3c193', '#a8622c'] };
/** Figur auf dem Podest: Füße bei (x, y). pose: 'cup' (beide Arme hoch, Pokal), 'wave', 'clap' */
function figure(name, x, y, place, pose) {
  const hue = avatarHue(name);
  const jacket = `hsl(${hue} 40% 34%)`, hi = `hsl(${hue} 40% 44%)`;
  const skin = PPL_SKIN[hashStr(name) % PPL_SKIN.length];
  const arm = (d) => `<path d="${d}" fill="none" stroke="${jacket}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
  let arms;
  if (pose === 'cup') arms = arm('M-9 -52L-16 -70L-9 -89') + arm('M9 -52L16 -70L9 -89') + `<circle cx="-8.5" cy="-90" r="3.2" fill="${skin}"/><circle cx="8.5" cy="-90" r="3.2" fill="${skin}"/>`;
  else if (pose === 'wave') arms = arm('M-9 -52L-12 -40L-10 -30') + arm('M9 -52L17 -62L20 -74') + `<circle cx="-10" cy="-29" r="3" fill="${skin}"/><circle cx="20" cy="-75" r="3" fill="${skin}"/>`;
  else arms = arm('M-9 -52L-6 -40L2 -44') + arm('M9 -52L8 -40L3 -45') + `<circle cx="2.5" cy="-44.5" r="3.2" fill="${skin}"/>`;
  const [m1, m2] = MEDAL[place];
  const medal = `<path d="M-4 -56L0 -46L4 -56" fill="none" stroke="${place === 1 ? '#c4363b' : place === 2 ? '#2756a8' : '#2f8a4e'}" stroke-width="2"/><circle cx="0" cy="-43" r="3.8" fill="${m1}" stroke="${m2}" stroke-width="1.2"/>`;
  const body = `<g transform="translate(${x} ${y})">`
    + '<path d="M-5 -30L-6 -2M5 -30L6 -2" stroke="#283041" stroke-width="7" stroke-linecap="round"/><ellipse cx="-6" cy="0" rx="5" ry="2.4" fill="#12151d"/><ellipse cx="6" cy="0" rx="5" ry="2.4" fill="#12151d"/>'
    + `<path d="M-10 -56Q0 -60 10 -56L9 -28Q0 -25 -9 -28Z" fill="${jacket}"/><path d="M-10 -56Q0 -60 10 -56L9.5 -48Q0 -51 -9.5 -48Z" fill="${hi}" opacity=".5"/>`
    + `<path d="M-4 -58L0 -48l4-10z" fill="#f4f1ea"/><path d="M-2.4 -63h4.8v5h-4.8z" fill="${skin}"/>`
    + arms + medal + '</g>';
  return body + head(name, x, y - 75, 12);
}

/**
 * Bühne mit Podest. seed: Turnier-ID (Pokal, Vorhang, Konfetti). Liefert SVG-Text.
 * @param {{first: string, second?: string|null, third?: string|null}} pl
 * @param {{seed?: string, label?: string}} [o]  Bewegung: Klasse pod-arm/pod-play am umgebenden Element (CSS)
 */
export function podiumSvg(pl, { seed = 'turnier', label = '' } = {}) {
  const W = 320, H = 196, GROUND = 186;
  const r = rng(hashStr(`podest:${seed}`));
  const cur = ['#5a1f2e', '#7a2b3c'], cur2 = ['#2a2350', '#3b3270'];
  const [c0, c1] = r() < 0.5 ? cur : cur2;
  let s = `<defs><linearGradient id="pod-cur" x1="0" y1="0" x2="1" y2="0">${Array.from({ length: 9 }, (_, i) => `<stop offset="${(i / 8).toFixed(3)}" stop-color="${i % 2 ? c1 : c0}"/>`).join('')}</linearGradient>`
    + '<linearGradient id="pod-spot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6d6" stop-opacity=".75"/><stop offset="1" stop-color="#fff6d6" stop-opacity="0"/></linearGradient>'
    + '<linearGradient id="pod-blk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef1f8"/><stop offset="1" stop-color="#b9c1d3"/></linearGradient>'
    + '<clipPath id="pod-hclip" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath></defs>';
  s += `<rect width="${W}" height="${H}" fill="#12152a"/><rect width="${W}" height="${GROUND - 34}" fill="url(#pod-cur)"/>`;
  s += `<path d="M0 0h${W}v16q-${W / 8} 10-${W / 4} 0t-${W / 4} 0-${W / 4} 0-${W / 4} 0z" fill="${c1}"/><path d="M0 16q${W / 8} 10 ${W / 4} 0t${W / 4} 0 ${W / 4} 0 ${W / 4} 0" fill="none" stroke="#e3b341" stroke-width="1.6" opacity=".8"/>`;
  s += `<rect y="${GROUND - 34}" width="${W}" height="${H - GROUND + 34}" fill="#1c2040"/><path d="M0 ${GROUND - 34}h${W}" stroke="#fff" stroke-opacity=".12"/>`;
  // Scheinwerfer auf den Sieger
  s += '<path d="M140 0h40l46 152H94z" fill="url(#pod-spot)" opacity=".42"/><path d="M40 0h24l40 160H54z" fill="url(#pod-spot)" opacity=".2"/><path d="M256 0h24l-14 160h-50z" fill="url(#pod-spot)" opacity=".2"/>';
  s += `<ellipse cx="160" cy="${GROUND - 4}" rx="96" ry="9" fill="#fff6d6" opacity=".12"/>`;
  // Schriftband
  s += '<rect x="10" y="22" width="104" height="16" rx="3" fill="#0c0f22" opacity=".75"/><text x="62" y="33.4" text-anchor="middle" font-size="8" font-weight="800" letter-spacing=".22em" fill="#ffd77a" style="font-family:inherit">SIEGEREHRUNG</text>';
  // Podest: 2 – 1 – 3
  const blk = (x, w, top, n, edge) => `<rect x="${x}" y="${top}" width="${w}" height="${GROUND - top}" fill="url(#pod-blk)"/><rect x="${x}" y="${top}" width="${w}" height="4" fill="${edge}"/><rect x="${x}" y="${top}" width="${w}" height="${GROUND - top}" fill="none" stroke="#000" stroke-opacity=".18"/>`
    + `<text x="${x + w / 2}" y="${top + 4 + (GROUND - top - 4) / 2 + 9}" text-anchor="middle" font-size="${n === 1 ? 26 : 21}" font-weight="900" fill="#3a4258" opacity=".75" style="font-family:inherit">${n}</text>`;
  const T1 = 130, T2 = 148, T3 = 160;
  s += blk(122, 76, T1, 1, '#e3a826') + blk(52, 70, T2, 2, '#9aa6ba') + blk(198, 70, T3, 3, '#c47a3c');
  // Turnierleitung rechts, reicht den Pokal
  const px = 292, py = GROUND;
  s += `<g transform="translate(${px} ${py})"><path d="M-5 -30L-6 -2M5 -30L6 -2" stroke="#2b2f3a" stroke-width="7" stroke-linecap="round"/><path d="M-10 -56Q0 -60 10 -56L9 -28Q0 -25 -9 -28Z" fill="#3a3f4c"/><path d="M-4 -58L0 -48l4-10z" fill="#f4f1ea"/><path d="M-1.4 -55h2.8l.8 10-2.2 3-2.2-3z" fill="#e3b341"/><path d="M-9 -52L-18 -46L-26 -50" fill="none" stroke="#3a3f4c" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="-27" cy="-50" r="3" fill="${PPL_SKIN[portraitTraits({ seed: `turnierleitung:${seed}`, role: 'ceo' }).skin]}"/></g>`;
  s += `<clipPath id="pod-pclip"><circle cx="${px}" cy="${py - 76}" r="12"/></clipPath><g clip-path="url(#pod-pclip)">${portrait({ seed: `turnierleitung:${seed}`, role: 'ceo', mood: 'smile', size: 28 }).replace('<svg ', `<svg x="${px - 14}" y="${py - 90}" `)}</g><circle cx="${px}" cy="${py - 76}" r="12" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.2"/>`;
  // Figuren
  if (pl.second) s += figure(pl.second, 87, T2, 2, 'wave');
  if (pl.third) s += figure(pl.third, 233, T3, 3, 'clap');
  s += figure(pl.first, 160, T1, 1, 'cup');
  // Pokal: in den Händen des Siegers; die Übergabe startet bei der Turnierleitung
  const cupX = 160 - 13, cupY = T1 - 90 - 30;
  s += `<g class="pod-cup" style="--dx:${px - 27 - 160}px;--dy:${GROUND - 50 - (T1 - 90) + 12}px"><g transform="translate(${cupX} ${cupY})">${trophySvg(seed, { size: 26, place: 1 }).replace('<svg ', '<svg x="0" y="0" ')}</g></g>`;
  // ruhendes Konfetti
  const cols = ['#e3b341', '#c4363b', '#2bd36b', '#4c8dff', '#e88fa6', '#ffffff'];
  s += '<g class="pod-conf" opacity=".9">';
  for (let i = 0; i < 26; i++) { const x = r() * W, y = 18 + r() * 96; s += `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(2.5 + r() * 2.5)}" height="${r1(1.6 + r() * 1.6)}" fill="${cols[i % cols.length]}" transform="rotate(${Math.floor(r() * 180)} ${r1(x)} ${r1(y)})"/>`; }
  s += '</g>';
  const aria = label || `Siegerehrung: 1. ${pl.first}${pl.second ? `, 2. ${pl.second}` : ''}${pl.third ? `, 3. ${pl.third}` : ''}; die Turnierleitung überreicht den Pokal`;
  return `<svg class="pod-stage" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}" focusable="false">${s}</svg>`;
}
