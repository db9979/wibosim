// Karikatur zum Kommentar der Börsenzeitung „Die Schlussglocke“: eine kleine, harmlose Federzeichnung als Inline-SVG.
// Motive kommen aus dem Spiel: Bulle und Bär, die Zentralbank von Wiborien, das Parlament von Wiborien, der Vorstand
// einer Firma, Flaute am Parkett. Menschen sind fiktive Figuren aus people.js (nur aufgerufen, nicht verändert): ein
// Porträt als Kopf auf einem gezeichneten Körper, keine echten Personen, keine Namen im Bild.
//
//   cartoonMotif(issue)                 → 'zins' | 'parlament' | 'bulle' | 'baer' | 'flaute' | 'vorstand'
//   cartoon({ seed, motif, rate, label }) → { svg, caption, alt }
//
// Deterministisch (gleicher Startwert, gleiches Bild), ohne DOM nutzbar, ohne Netz und ohne Bilddateien.
import { portrait, rng, hashStr } from './people.js';

const INK = '#1f1c18', PAPER = '#fbf6ea', WASH = '#efe5cf', GOLD = '#d4a23a', RED = '#c2453b', GREEN = '#2f8f5b', BLUE = '#3f6fae';
const BULL = '#b9783f', BULL2 = '#9a5f2e', BEAR = '#7b5b45', BEAR2 = '#5f4433';
const f = (n) => Math.round(n * 10) / 10;
const P = (d, fill = 'none', sw = 2, extra = '') => `<path d="${d}" fill="${fill}"${/ stroke="/.test(extra) ? '' : ` stroke="${INK}"`} stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
const E = (cx, cy, rx, ry, fill, sw = 2, extra = '') => `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" fill="${fill}" stroke="${INK}" stroke-width="${sw}"${extra}/>`;
const T = (x, y, s, txt, extra = '') => `<text x="${f(x)}" y="${f(y)}" font-size="${s}" font-family="Georgia, 'Times New Roman', serif" font-weight="700"${/ fill="/.test(extra) ? '' : ` fill="${INK}"`} text-anchor="middle"${extra}>${txt}</text>`;

/** Schraffur als Schatten unter Figuren und Gebäuden */
const hatch = (x, y, w, n = 6) => Array.from({ length: n }, (_, i) => `M${f(x + (i * w) / n)} ${f(y)}l${f(w / n / 1.4)} -5`).join('');
const shadow = (x, y, w) => P(`M${f(x - w / 2)} ${f(y)}h${f(w)}`, 'none', 1.4) + P(hatch(x - w / 2 + 4, y + 1, w - 8, Math.max(3, Math.round(w / 9))), 'none', 1, ' opacity=".55"');

// ---------------------------------------------------------------- Tiere
/** Bulle von der Seite (Blick nach rechts, dir = -1 nach links); x, y = Mitte am Boden, s = Größe */
function bull(x, y, s = 1, { dir = 1, mood = 'proud', flag = '' } = {}) {
  const g = [];
  g.push(shadow(0, 0, 76));
  // Beine, Schwanz, Körper
  for (const lx of [-24, -12, 14, 25]) g.push(P(`M${lx} -22v20h7v-20`, lx < 0 ? BULL2 : BULL, 2));
  g.push(P('M-34 -40q-12 -2 -12 10q0 6 -4 8', 'none', 2) + E(-50, -21, 3, 4, INK, 0));
  g.push(E(0, -36, 36, 19, BULL, 2.2));
  g.push(P('M-20 -24q14 6 32 0', 'none', 1.3, ' opacity=".5"'));
  // Kopf mit Hörnern und Nasenring
  g.push(P('M26 -50q12 -10 22 -4q8 6 6 18q-2 10 -14 10q-12 0 -16 -10z', BULL, 2.2));
  g.push(P('M32 -52q-6 -14 -16 -14q8 4 10 12', '#f4ead4', 1.8) + P('M44 -54q8 -12 18 -10q-8 4 -12 12', '#f4ead4', 1.8));
  g.push(E(50, -30, 7, 5, '#e2a37a', 1.8) + `<circle cx="48" cy="-31" r="1.2" fill="${INK}"/><circle cx="53" cy="-31" r="1.2" fill="${INK}"/>`);
  g.push(P('M46 -25a4 4 0 1 0 8 0', 'none', 1.6, ` stroke="${GOLD}"`));
  g.push(mood === 'sleepy' ? P('M38 -45q3 2 6 0', 'none', 1.8) : mood === 'worried' ? `<circle cx="41" cy="-44" r="2.4" fill="${INK}"/>${P('M36 -50l8 2', 'none', 1.6)}` : `<circle cx="41" cy="-44" r="2.4" fill="${INK}"/>${P('M36 -49l8 -2', 'none', 1.6)}`);
  g.push(P('M24 -46q-6 -6 -12 -2', BULL2, 1.6));
  if (flag) g.push(P('M-6 -54v-40', 'none', 2.4) + P('M-6 -94h34l-6 7l6 7h-34z', GREEN, 1.8) + T(10, -84, 8, flag, ' fill="#ffffff"'));
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s * dir)} ${f(s)})">${g.join('')}</g>`;
}

/** Bär von der Seite (Blick nach rechts); pose: stand | sit | slide */
function bear(x, y, s = 1, { dir = 1, mood = 'calm', pose = 'stand', prop = '' } = {}) {
  const g = [];
  g.push(shadow(0, 0, 70));
  if (pose === 'sit') {
    g.push(E(-4, -30, 28, 26, BEAR, 2.2) + E(10, -6, 12, 6, BEAR2, 2) + E(-18, -6, 10, 6, BEAR2, 2));
  } else {
    for (const lx of [-20, -8, 10, 20]) g.push(P(`M${lx} -18v16q0 2 4 2h4q2 0 2 -2v-16`, lx < 0 ? BEAR2 : BEAR, 2));
    g.push(E(0, -32, 32, 20, BEAR, 2.2));
  }
  // Kopf
  const hx = pose === 'sit' ? 14 : 28, hy = pose === 'sit' ? -58 : -46;
  g.push(`<circle cx="${hx - 8}" cy="${hy - 12}" r="6" fill="${BEAR2}" stroke="${INK}" stroke-width="2"/><circle cx="${hx + 8}" cy="${hy - 13}" r="6" fill="${BEAR2}" stroke="${INK}" stroke-width="2"/>`);
  g.push(E(hx, hy, 15, 14, BEAR, 2.2) + E(hx + 9, hy + 5, 8, 6, '#c9a184', 1.8) + E(hx + 14, hy + 3, 2.6, 2, INK, 0));
  g.push(mood === 'sleepy' ? P(`M${hx - 4} ${hy - 3}q3 2 6 0`, 'none', 1.8) : mood === 'happy' ? P(`M${hx - 4} ${hy - 2}q3 -3 6 0`, 'none', 1.8) + P(`M${hx + 6} ${hy + 9}q4 3 8 0`, 'none', 1.5)
    : `<circle cx="${hx - 1}" cy="${hy - 3}" r="2.3" fill="${INK}"/>`);
  if (pose === 'sit') g.push(P('M-20 -36q-10 10 -4 18', 'none', 2) + P('M10 -34q10 6 8 16', BEAR2, 2));
  if (prop === 'binoculars') g.push(`<rect x="${hx + 4}" y="${hy - 8}" width="14" height="8" rx="3" fill="${INK}"/><circle cx="${hx + 20}" cy="${hy - 4}" r="3.4" fill="#9ab6d8" stroke="${INK}" stroke-width="1.6"/>`);
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s * dir)} ${f(s)})">${g.join('')}</g>`;
}

// ---------------------------------------------------------------- Menschen (fiktive Figuren aus people.js)
let clipN = 0;
/** Figur mit Anzug: Körper gezeichnet, Kopf ein Porträt aus people.js; arm: down | up | point | hold */
function figure(x, y, s, { seed, role = 'politik', mood = 'neutral', suit = BLUE, arm = 'down', idp = 'k' } = {}) {
  const id = `${idp}c${(clipN++).toString(36)}`;
  const head = portrait({ seed, role, mood, size: 120 }).replace(/^<svg /, '<svg x="-21" y="-122" width="42" height="42" ').replace(/ width="120" height="120"/, '').replace('viewBox="4 6 92 92"', 'viewBox="20 12 60 60"');
  const arms = {
    down: P('M-14 -70q-8 18 -6 34', 'none', 7, ` stroke="${suit}"`) + P('M14 -70q8 18 6 34', 'none', 7, ` stroke="${suit}"`),
    up: P('M-14 -70q-12 -14 -14 -32', 'none', 7, ` stroke="${suit}"`) + P('M14 -70q12 -14 14 -32', 'none', 7, ` stroke="${suit}"`),
    point: P('M-14 -70q-8 18 -6 34', 'none', 7, ` stroke="${suit}"`) + P('M14 -70q16 0 30 -8', 'none', 7, ` stroke="${suit}"`),
    hold: P('M-14 -70q6 14 14 18', 'none', 7, ` stroke="${suit}"`) + P('M14 -70q-6 14 -14 18', 'none', 7, ` stroke="${suit}"`),
  }[arm];
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})">${shadow(0, 0, 40)}
    ${P('M-9 -34l-3 32h9l3 -26l3 26h9l-3 -32z', '#3a3f4a', 2)}
    ${P('M-16 -76q16 -8 32 0l2 44h-36z', suit, 2.2)}${P('M-4 -78l4 12l4 -12', '#ffffff', 1.4)}${P('M0 -66l-2 14l2 4l2 -4z', RED, 1.2)}
    ${arms}
    <clipPath id="${id}"><circle cx="0" cy="-99" r="19"/></clipPath><g clip-path="url(#${id})">${head}</g>
    <circle cx="0" cy="-99" r="19" fill="none" stroke="${INK}" stroke-width="2"/></g>`;
}

// ---------------------------------------------------------------- Kulissen
/** Zentralbank von Wiborien: Säulenhalle mit Giebel und Inschrift */
function bank(x, y, w = 150) {
  const h = w * 0.62, cols = 5, cw = w / (cols * 2 + 1);
  let g = P(`M0 0h${w}v-8h-${w}z`, WASH, 2) + P(`M6 -8h${w - 12}v-6h-${w - 12}z`, WASH, 2);
  for (let i = 0; i < cols; i++) { const cx = cw * (1 + i * 2); g += P(`M${f(cx)} -14v-${f(h - 34)}h${f(cw)}v${f(h - 34)}z`, '#f7f0df', 1.8) + P(`M${f(cx + cw / 2)} -18v-${f(h - 42)}`, 'none', 0.8, ' opacity=".5"'); }
  g += P(`M-4 -${f(h - 20)}h${w + 8}v-10h-${w + 8}z`, WASH, 2) + P(`M-6 -${f(h - 10)}L${w / 2} -${f(h + 22)}L${w + 6} -${f(h - 10)}z`, '#f2e7cf', 2);
  g += `<circle cx="${f(w / 2)}" cy="-${f(h + 2)}" r="7" fill="${GOLD}" stroke="${INK}" stroke-width="1.6"/>`;
  g += T(w / 2, -(h - 17.5), 7.5, 'ZENTRALBANK WIBORIEN', ' letter-spacing=".6"');
  return `<g transform="translate(${f(x)} ${f(y)})">${g}</g>`;
}

/** Parlament von Wiborien: Kuppelbau mit Fahne */
function parliament(x, y, w = 170) {
  const h = w * 0.36;
  let g = P(`M0 0h${w}v-${f(h)}h-${w}z`, '#f3ead6', 2.2);
  for (let i = 0; i < 7; i++) g += P(`M${f(12 + i * (w - 24) / 6.5)} -6v-${f(h - 14)}`, 'none', 1.4);
  g += P(`M${f(w * 0.3)} -${f(h)}q${f(w * 0.2)} -${f(h * 1.3)} ${f(w * 0.4)} 0z`, '#e8dcc0', 2.2) + P(`M${f(w * 0.5)} -${f(h * 1.62)}v-22`, 'none', 2);
  g += P(`M${f(w * 0.5)} -${f(h * 1.62 + 22)}h20l-4 5l4 5h-20z`, BLUE, 1.6) + P(`M${f(w * 0.5)} -${f(h * 1.62 + 17)}h18`, 'none', 2, ` stroke="${GOLD}"`);
  g += T(w / 2, -6, 7.5, 'PARLAMENT VON WIBORIEN', ' letter-spacing=".5"');
  return `<g transform="translate(${f(x)} ${f(y)})">${g}</g>`;
}

/** Sprechblase mit kurzem Text (zwei Zeilen höchstens) */
function bubble(x, y, w, lines, tx, ty) {
  const h = 12 + lines.length * 12, a = x + w * 0.3, b = x + w * 0.5;
  return `<g><path d="M${f(a)} ${f(y + h - 1)}L${f(tx)} ${f(ty)}L${f(b)} ${f(y + h - 1)}" fill="#ffffff" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
    <rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="9" fill="#ffffff" stroke="${INK}" stroke-width="1.8"/>
    <path d="M${f(a + 1.5)} ${f(y + h)}H${f(b - 1.5)}" stroke="#ffffff" stroke-width="3"/>
    ${lines.map((l, i) => `<text x="${f(x + w / 2)}" y="${f(y + 15 + i * 12)}" font-size="10" font-family="Georgia, 'Times New Roman', serif" font-style="italic" fill="${INK}" text-anchor="middle">${l}</text>`).join('')}</g>`;
}

const cloud = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${P('M-30 0q-12 0 -12 -10q0 -12 14 -10q2 -14 18 -12q10 -10 22 0q16 -4 18 10q12 2 10 12q-2 10 -12 10z', '#dfe3e8', 2)}${P('M-22 6l-4 10M-6 6l-4 10M10 6l-4 10M26 6l-4 10', 'none', 1.6, ` stroke="${BLUE}"`)}</g>`;
const sun = (x, y) => `<g transform="translate(${x} ${y})"><circle r="13" fill="#f6d36b" stroke="${INK}" stroke-width="1.8"/>${Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return P(`M${f(Math.cos(a) * 18)} ${f(Math.sin(a) * 18)}L${f(Math.cos(a) * 24)} ${f(Math.sin(a) * 24)}`, 'none', 1.6); }).join('')}</g>`;
const ground = (W, y) => P(`M0 ${y}h${W}`, 'none', 2) + P(Array.from({ length: 14 }, (_, i) => `M${12 + i * 28} ${y + 6}h10`).join(''), 'none', 1, ' opacity=".4"');

// ---------------------------------------------------------------- Motive
const W = 400, H = 260, GY = 232;
const CAPTIONS = {
  zins: ['„Rauf, runter oder liegen lassen?“ – Das Parkett rätselt vor der Zentralbank.', 'Am Hebel sitzt die Zentralbank, am Zaun stehen Bulle und Bär.', 'Ein Viertelpunkt hin oder her – Bulle und Bär halten den Atem an.'],
  parlament: ['Im Parlament wird gezogen – am Parkett wird abgewartet.', 'Tauziehen um den Paragrafen: Bulle und Bär sehen von der Tribüne zu.', 'Wer zieht stärker? Das Parlament ringt, die Börse schaut zu.'],
  bulle: ['Stufe um Stufe: Der Bulle hat heute die Treppe für sich.', 'Der Bulle stürmt die Kurstreppe, der Bär sucht noch das Fernglas.', 'Ein Tag für die Bullen – der Bär kommt kaum hinterher.'],
  baer: ['Rutschpartie am Parkett: Der Bär hat seinen Spaß, der Bulle spannt den Schirm auf.', 'Abwärts geht es schneller – zumindest für den Bären.', 'Der Bär nimmt die Kursrutsche, der Bulle wartet auf besseres Wetter.'],
  flaute: ['Flaute am Parkett: Bulle und Bär warten gemeinsam auf Neuigkeiten.', 'Ruhetag auf der Bank: Selbst Bulle und Bär gähnen.', 'Nichts los an der Börse – Zeit für ein Päuschen auf der Bank.'],
  vorstand: ['Vorstandsbericht mit Pfeil nach oben – das Publikum bleibt kritisch.', 'Der Vorstand zeigt die Kurve, Bulle und Bär zählen nach.', 'Große Pläne am Flipchart – Bulle und Bär hören genau hin.'],
};
const ALT = {
  zins: 'Karikatur: Vor der Zentralbank von Wiborien stellt eine Figur einen großen Hebel mit dem Leitzins, Bulle und Bär sehen zu.',
  parlament: 'Karikatur: Vor dem Parlament von Wiborien ziehen zwei Figuren an einem Seil mit einem Paragrafen, Bulle und Bär schauen zu.',
  bulle: 'Karikatur: Ein Bulle mit Fahne stürmt eine Kurstreppe hinauf, unten späht ein Bär durch ein Fernglas.',
  baer: 'Karikatur: Ein Bär rutscht fröhlich eine fallende Kurslinie hinab, ein Bulle steht mit Regenschirm unter einer Wolke.',
  flaute: 'Karikatur: Bulle und Bär sitzen gähnend auf einer Bank vor einer großen Uhr.',
  vorstand: 'Karikatur: Eine Figur aus dem Vorstand zeigt auf ein Flipchart mit steigender Kurve, Bulle und Bär sitzen im Publikum.',
};

const MOTIF = {
  zins: (r, o) => {
    const rate = Number.isFinite(o.rate) ? `${String(o.rate.toFixed(2)).replace('.', ',')} %` : '? %';
    const up = r.chance(0.5);
    return `${bank(238, GY, 148)}${P('M40 50q10 -8 20 0q10 -8 20 0M300 40q8 -6 16 0q8 -6 16 0', 'none', 1.6, ' opacity=".6"')}
      <g transform="translate(196 ${GY - 6})">${P('M0 0v-70', 'none', 4)}<circle cx="0" cy="-74" r="8" fill="${RED}" stroke="${INK}" stroke-width="2"/>${P('M-40 0a40 40 0 0 1 80 0', '#fff7e2', 2)}${P('M-30 -2l4 -6M0 -38v8M30 -2l-4 -6', 'none', 1.4)}
        ${T(0, -14, 9, rate)}${P(`M0 -2L${up ? 22 : -22} -28`, 'none', 2.4, ` stroke="${RED}"`)}</g>
      ${figure(146, GY, 0.95, { seed: `${o.seed}|zb`, role: 'finanzen', mood: 'serious', suit: '#4b5a78', arm: 'point', idp: o.idp })}
      ${bull(40, GY, 0.6, { mood: 'worried' })}${bear(100, GY, 0.5, { mood: 'calm' })}
      ${bubble(16, 96, 116, ['Und? Hoch oder', 'runter?'], 106, 190)}`;
  },
  parlament: (r, o) => `${parliament(118, GY - 40, 180)}
      ${P(`M118 ${GY - 70}h176`, 'none', 2.6, ' stroke="#8a6a3a"')}
      <g transform="translate(206 ${GY - 92})">${E(0, 0, 18, 22, '#fff7e2', 2)}${T(0, 9, 26, '§')}</g>${P(`M206 ${GY - 70}v-0`, 'none', 2)}
      ${figure(110, GY, 0.9, { seed: `${o.seed}|pa`, role: 'politik', mood: 'serious', suit: '#3d6b8f', arm: 'hold', idp: o.idp })}
      ${figure(302, GY, 0.9, { seed: `${o.seed}|pb`, role: 'politik', mood: r.pick(['worried', 'serious']), suit: '#8f4b3d', arm: 'hold', idp: o.idp })}
      ${bull(40, GY, 0.45, { mood: 'calm' })}${bear(362, GY, 0.42, { dir: -1, mood: 'calm' })}
      ${bubble(14, 112, 100, ['Wer zieht', 'stärker?'], 58, 198)}`,
  bulle: (r, o) => {
    let st = '';
    for (let i = 0; i < 6; i++) st += P(`M${150 + i * 36} ${GY - i * 26}h36v${i * 26}h-36z`, i % 2 ? '#f1e6cc' : '#e9dcbd', 1.8);
    return `${sun(352, 36)}${st}${P(`M150 ${GY - 4}l36 -24l36 -18l36 -30l36 -22l36 -30l20 -14`, 'none', 3, ` stroke="${GREEN}"`)}${P('M342 82l14 -4l-4 14z', GREEN, 2)}
      ${bull(310, GY - 128, 0.62, { flag: 'WIBO' })}
      ${bear(64, GY, 0.6, { prop: 'binoculars', mood: 'calm' })}
      ${bubble(20, 110, 116, ['Schon wieder', 'eine Stufe!'], 86, 188)}`;
  },
  baer: (r, o) => `${cloud(318, 46, 1)}
      ${P(`M40 ${GY - 150}C120 ${GY - 150} 160 ${GY - 40} 300 ${GY - 20}`, 'none', 3.2, ` stroke="${RED}"`)}${P(`M290 ${GY - 30}l14 10l-16 6`, RED, 2)}
      <g transform="rotate(24 150 ${GY - 92})">${bear(150, GY - 82, 0.55, { mood: 'happy', pose: 'sit' })}</g>
      ${bull(318, GY, 0.6, { dir: -1, mood: 'worried' })}
      <g transform="translate(330 ${GY - 64})">${P('M0 0v-40', 'none', 2.4)}${P('M-30 -40q30 -26 60 0q-10 -6 -20 0q-10 -6 -20 0q-10 -6 -20 0z', '#c94f45', 2)}${P('M0 0q0 6 6 6', 'none', 2.4)}</g>
      ${bubble(40, 40, 90, ['Huiii!'], 118, 108)}`,
  flaute: (r, o) => `<g transform="translate(200 ${GY - 142})"><circle r="30" fill="#fff7e2" stroke="${INK}" stroke-width="2.4"/>${P('M0 0v-20M0 0l14 6', 'none', 2.6)}${P('M0 -26v4M26 0h-4M0 26v-4M-26 0h4', 'none', 1.6)}</g>
      ${P(`M104 ${GY - 34}h196M110 ${GY - 34}v32M294 ${GY - 34}v32M104 ${GY - 54}h196`, 'none', 3, ' stroke="#8a6a3a"')}
      ${bull(150, GY - 30, 0.62, { mood: 'sleepy' })}${bear(262, GY - 30, 0.62, { dir: -1, mood: 'sleepy', pose: 'sit' })}
      ${T(192, GY - 76, 11, 'z', ' font-style="italic"')}${T(202, GY - 90, 14, 'z', ' font-style="italic"')}${T(236, GY - 92, 12, 'z', ' font-style="italic"')}
      ${bubble(16, 64, 116, ['Wecken, wenn', 'was passiert.'], 150, 168)}`,
  vorstand: (r, o) => `<g transform="translate(206 ${GY})">${P('M0 0l18 -120M90 0l-18 -120', 'none', 2.4)}${P('M6 -120h84v-82h-84z', '#ffffff', 2.2)}
        ${P(`M16 -132l18 -14l16 8l18 -26l14 -10`, 'none', 3, ` stroke="${GREEN}"`)}${P('M76 -180l8 -2l-2 8', GREEN, 1.8)}${T(48, -190, 9, 'PLAN')}</g>
      ${figure(176, GY, 0.95, { seed: `${o.seed}|ceo`, role: 'ceo', mood: 'smile', suit: '#2f3a52', arm: 'point', idp: o.idp })}
      ${bull(56, GY, 0.5, { mood: 'calm' })}${bear(108, GY, 0.48, { mood: 'calm' })}
      ${bubble(14, 108, 118, ['Und die Zahlen', 'darunter?'], 74, 196)}`,
};

/** Motiv aus der Ausgabe: Kommentar, Zinsen, Politik und Indexlage */
export function cartoonMotif(x = {}) {
  const t = `${x.comment?.title ?? ''} ${x.comment?.text ?? ''}`.toLowerCase();
  if (x.kind === 'firmen') return 'vorstand';
  if (/leitzins|zentralbank|zinsentscheid|inflation|zinsen|zinswende/.test(t)) return 'zins';
  if (/parlament|gesetz|haushalt|regierung|koalition|wahl|abstimmung|steuer/.test(t)) return 'parlament';
  const c = Number(x.index?.change ?? x.week?.change ?? 0);
  if (c >= 0.6) return 'bulle';
  if (c <= -0.6) return 'baer';
  return 'flaute';
}

/**
 * Karikatur zeichnen. o: { seed, motif, rate (Leitzins in %), label (aria) }
 * @returns {{svg: string, caption: string, alt: string, motif: string}}
 */
export function cartoon(o = {}) {
  const motif = MOTIF[o.motif] ? o.motif : 'flaute';
  const seed = String(o.seed ?? motif);
  const r = rng(`cartoon|${seed}|${motif}`);
  const idp = `ct${(hashStr(seed) >>> 0).toString(36)}`;
  clipN = 0;
  const body = MOTIF[motif](r, { ...o, seed, idp });
  const caption = r.pick(CAPTIONS[motif]);
  const alt = o.label ?? ALT[motif];
  const svg = `<svg class="cartoon" viewBox="0 0 ${W} ${H}" role="img" aria-label="${alt.replace(/"/g, '&quot;')}" focusable="false">
    <rect width="${W}" height="${H}" fill="${PAPER}"/>${P(`M6 6h${W - 12}v${H - 12}h-${W - 12}z`, 'none', 1.2, ' opacity=".35"')}
    ${ground(W, GY)}${body}
    <text x="${W - 12}" y="${H - 10}" font-size="9" font-family="Georgia, serif" font-style="italic" fill="${INK}" text-anchor="end" opacity=".7">Zeichnung: Redaktion</text></svg>`;
  return { svg, caption, alt, motif };
}
