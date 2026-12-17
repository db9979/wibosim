// Menschenmengen und Alltag in Wiborien: Stimmungsbarometer, Gesichterreihe je Bevölkerungsgruppe, Protestszenen
// (Platz, Straße, vor dem Parlament, Werkstor, Landstraße) mit leeren oder beschrifteten Schildern, Transparenten und
// Fahnen in erfundenen Farben – und ruhige Alltagsszenen (Markt, Café, Park) je Jahreszeit und Tageszeit.
// Alles aus einem Startwert (z. B. Protest-ID) stets gleich erzeugt, ohne DOM nutzbar.
//
//   moodGauge(value, trend, { size, label })                      → SVG-Text (Nadel-Barometer 0–100)
//   moodFaces({ group, mood, n, size })                             → HTML mit n kleinen Porträts
//   crowd({ seed, n, topic, group, place, w, h })                   → SVG-Text (Protest oder Streik)
//   streetScene({ seed, kind, season, hour, w, h })                 → SVG-Text (ruhiger Alltag)
//   slogansFor(topic, group)                                        → kurze Losungen für Schilder
//   crowdPlan(o), streetPlan(o)                                     → Gruppe/Ort bzw. Art/Jahreszeit wie in der Zeichnung
import { rng, mix, escA, SKIN, portrait, moodOf, MOOD_LABEL, groupTraits } from './people.js';
import { headStyle } from './v3/kopf.js';
import { withPersonPhoto } from './personphoto.js';   // Porträtfotos vom Bildmodell (ohne Foto unverändert die Zeichnung)

const f1 = (n) => +n.toFixed(1);
const P = (d, fill, x = '') => `<path d="${d}" fill="${fill}"${x}/>`;
const R = (x, y, w, h, fill, extra = '') => `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" fill="${fill}"${extra}/>`;
const C = (cx, cy, r, fill, x = '') => `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" fill="${fill}"${x}/>`;
const L = (x1, y1, x2, y2, stroke, sw, x = '') => `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"${x}/>`;
const FONT = 'font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-weight="800"';

// ---------------------------------------------------------------- Stimmungsbarometer
// Farbenblind-taugliche, divergierende Skala (Orange → Sand → Blau) plus Beschriftung; nie Farbe allein.
export const GAUGE = ['#b8481f', '#e48f52', '#d8d0bd', '#7aaad2', '#2f6aa3'];
export const moodWordDe = (v) => (v >= 75 ? 'sehr gut' : v >= 57 ? 'gut' : v > 43 ? 'gemischt' : v > 25 ? 'schlecht' : 'sehr schlecht');
/**
 * Nadel-Barometer. value 0–100, trend = Veränderung in Punkten (Pfeil und Zahl).
 */
export function moodGauge(value, trend = 0, { size = 200, label } = {}) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  const tr = Math.round(Number(trend) || 0);
  const cx = 100, cy = 98, r = 76;
  const pt = (val, rr) => { const a = Math.PI * (1 - val / 100); return [cx + Math.cos(a) * rr, cy - Math.sin(a) * rr]; };
  let arcs = '';
  for (let i = 0; i < 5; i++) {
    const [x1, y1] = pt(i * 20 + 0.6, r), [x2, y2] = pt((i + 1) * 20 - 0.6, r);
    arcs += `<path d="M${f1(x1)} ${f1(y1)}A${r} ${r} 0 0 1 ${f1(x2)} ${f1(y2)}" fill="none" stroke="${GAUGE[i]}" stroke-width="16"/>`;
  }
  let ticks = '';
  for (let i = 0; i <= 10; i++) { const [a1, b1] = pt(i * 10, r - 11), [a2, b2] = pt(i * 10, r - (i % 5 ? 15 : 19)); ticks += L(a1, b1, a2, b2, 'currentColor', i % 5 ? 1 : 1.8, ' opacity=".55"'); }
  const lbl = [[0, '0'], [50, '50'], [100, '100']].map(([val, t]) => { const [x, y] = pt(val, r - 28); return `<text x="${f1(x)}" y="${f1(y + 4)}" text-anchor="middle" font-size="10" fill="currentColor" opacity=".7">${t}</text>`; }).join('');
  const [nx, ny] = pt(v, r - 6);
  const a = Math.PI * (1 - v / 100), bx = Math.cos(a + Math.PI / 2) * 4.2, by = -Math.sin(a + Math.PI / 2) * 4.2;
  const needle = P(`M${f1(cx + bx)} ${f1(cy + by)}L${f1(nx)} ${f1(ny)}L${f1(cx - bx)} ${f1(cy - by)}Z`, 'currentColor') + C(cx, cy, 7, 'currentColor') + C(cx, cy, 2.8, 'var(--panel, #fff)');
  const word = moodWordDe(v);
  const up = tr > 0, dn = tr < 0;
  const arrow = up ? P('M118 121l6 -8l6 8h-3.8v5h-4.4v-5Z', GAUGE[4]) : dn ? P('M118 117l6 8l6 -8h-3.8v-5h-4.4v5Z', GAUGE[0]) : P('M117 117h8v-3.4l5.6 5.2l-5.6 5.2v-3.4h-8Z', 'currentColor', ' opacity=".6"');
  const trTxt = `${up ? '+' : dn ? '−' : '±'}${Math.abs(tr)}`;
  const aria = label ?? `Stimmungsbarometer: ${Math.round(v)} von 100, ${word}, Tendenz ${up ? `steigend um ${tr}` : dn ? `fallend um ${-tr}` : 'gleichbleibend'} Punkte`;
  return `<svg class="mood-gauge" viewBox="0 0 200 128" width="${size}" height="${Math.round(size * 0.64)}" role="img" aria-label="${escA(aria)}" focusable="false">`
    + `${arcs}${ticks}${lbl}<text x="22" y="122" font-size="9.5" fill="currentColor" opacity=".75">schlecht</text><text x="178" y="122" font-size="9.5" fill="currentColor" opacity=".75" text-anchor="end">gut</text>`
    + `${needle}<text x="100" y="125" text-anchor="middle" font-size="19" ${FONT} fill="currentColor">${Math.round(v)}</text>`
    + `${arrow}<text x="133" y="124" font-size="11" ${FONT} fill="currentColor">${trTxt}</text></svg>`;
}

// ---------------------------------------------------------------- Gesichter je Gruppe
const GROUP_ROLE = { arbeit: 'arbeit', rente: 'rente', unter: 'unter', jung: 'jung', land: 'land' };
/** Reihe kleiner Porträts einer Gruppe; Ausdruck folgt der Stimmung (mit leichter Streuung je Gesicht) */
export function moodFaces({ group = 'buerger', mood = 50, n = 3, size = 32, seed = '' } = {}) {
  const r = rng(`faces|${group}|${seed}`);
  const out = [];
  // verschiedene Gesichter: Merkmale über die Gruppe gestreut (keine Doppelgänger nebeneinander)
  const role = GROUP_ROLE[group] ?? 'buerger';
  const ts = groupTraits(Array.from({ length: n }, (_, i) => ({ seed: `${group}|${seed}|${i}`, role })));
  for (let i = 0; i < n; i++) {
    const m = Math.max(0, Math.min(100, mood + (i === 0 ? 0 : r.range(-9, 9))));
    out.push(withPersonPhoto(portrait({ seed: `${group}|${seed}|${i}`, role, mood: m, size, traits: ts[i], fine: true }), `${group}|${seed}|${i}`, m, size));
  }
  const word = MOOD_LABEL[moodOf(mood)];
  return `<span class="mood-faces" role="img" aria-label="${escA(`Gesichter der Gruppe: überwiegend ${word}`)}">${out.join('')}</span>`;
}

// ---------------------------------------------------------------- Losungen
const SLOGANS = {
  arbeit: ['Faire Löhne!', 'Jobs sichern', 'Tarif jetzt!', 'Gute Arbeit', 'Wir sind das Werk', 'Mehr Lohn', 'Warnstreik', 'Respekt!', 'Nicht mit uns'],
  rente: ['Rente rauf!', 'Würde im Alter', 'Wir haben eingezahlt', 'Alt, nicht stumm', 'Gerechte Rente', 'Preise runter', 'Hört uns zu!'],
  unter: ['Weniger Bürokratie', 'Mittelstand stärken', 'Investieren statt belasten', 'Luft zum Atmen', 'Aufträge statt Auflagen', 'Fair besteuern'],
  jung: ['Zukunft jetzt', 'Klima schützen', 'Bildung statt Kürzung', 'Ausbildung für alle', 'Unsere Zukunft', 'Bezahlbar wohnen', 'Jetzt handeln'],
  land: ['Ohne Bauern kein Brot', 'Das Land lebt', 'Diesel bezahlbar', 'Höfe erhalten', 'Pendeln muss gehen', 'Stadt und Land'],
  buerger: ['Wir sind Wiborien', 'Hört uns zu!', 'Gemeinsam', 'Es reicht!', 'Für alle', 'Mitreden!'],
};
const KEYWORDS = [
  [/rente|rentner|alter/i, ['Rente rauf!', 'Würde im Alter']], [/lohn|tarif|streik|werk/i, ['Faire Löhne!', 'Tarif jetzt!']],
  [/klima|zukunft|schüler|studier/i, ['Zukunft jetzt', 'Klima schützen']], [/bauer|traktor|agrar|diesel/i, ['Ohne Bauern kein Brot', 'Diesel bezahlbar']],
  [/mittelstand|bürokratie|investition|steuer/i, ['Mittelstand stärken', 'Weniger Bürokratie']], [/miete|wohn/i, ['Bezahlbar wohnen']],
  [/energie|strom|gas|heiz/i, ['Energie bezahlbar']], [/preis|inflation/i, ['Preise runter']],
];
/** kurze Losungen (2–4 Wörter) aus Gruppe und Thema */
export function slogansFor(topic = '', group = null) {
  const t = String(topic ?? '');
  const out = [...(SLOGANS[group] ?? [])];
  for (const [re, list] of KEYWORDS) if (re.test(t)) out.unshift(...list);
  if (out.length < 4) out.push(...SLOGANS.buerger);
  return [...new Set(out)];
}
/** Gruppe aus Thema raten */
const groupOf = (topic) => (/rente|rentner/i.test(topic) ? 'rente' : /streik|lohn|tarif|werk|gewerkschaft/i.test(topic) ? 'arbeit' : /bauer|traktor|land/i.test(topic) ? 'land' : /schüler|studier|jung|klima|zukunft/i.test(topic) ? 'jung' : /mittelstand|wirtschaft|unternehm/i.test(topic) ? 'unter' : null);

// ---------------------------------------------------------------- Kulissen
// Wiboriens Landesflagge (erfunden): Petrol, Weiß, Gold
const WIBO_FLAG = ['#1f7a8c', '#f4f1e8', '#e0b44c'];
const FLAGS = [['#1f7a8c', '#f4f1e8', '#e0b44c'], ['#c0392b', '#f4f1e8'], ['#2e7d4f', '#f2d16b'], ['#3a4f8f', '#e9e2cf', '#d9774b'], ['#7b3f8c', '#f1e4f3'],
  ['#e07b2b', '#1f2a44'], ['#2a9a96', '#f7f3e3', '#2a9a96'], ['#a7323f', '#f2c14e', '#2b3a55'], ['#4d7c3a', '#f4f1e8', '#4d7c3a'], ['#d95f8f', '#fbeef3']];
const SKY = {
  morgen: ['#f6c9a8', '#f8e7d2'], tag: ['#8fbfe6', '#d9ecf8'], abend: ['#e98a6a', '#f6d3a1'], nacht: ['#1d2747', '#3b4a72'],
};
const tod = (hour) => (hour < 6 || hour >= 21 ? 'nacht' : hour < 9 ? 'morgen' : hour < 17 ? 'tag' : 'abend');
const SEASON_TREE = { fruehling: ['#7cba6a', '#f2b8cc'], sommer: ['#4f9a4f', '#3f7f43'], herbst: ['#d98b3a', '#b9572e'], winter: ['#9aa7a8', '#ffffff'] };
export const seasonOf = (month) => (month >= 2 && month <= 4 ? 'fruehling' : month <= 7 && month >= 5 ? 'sommer' : month >= 8 && month <= 10 ? 'herbst' : 'winter');

function skyBg(id, w, h, t, r) {
  const [a, b] = SKY[t];
  let o = `<defs><linearGradient id="${id}k" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#${id}k)"/>`;
  if (t === 'nacht') for (let i = 0; i < 18; i++) o += C(r.range(0, w), r.range(0, h * 0.35), r.range(0.4, 1.1), '#ffffff', ` opacity="${f1(r.range(0.4, 0.9))}"`);
  else if (t === 'tag') for (let i = 0; i < 2; i++) { const x = r.range(20, w - 60), y = r.range(10, h * 0.2); o += P(`M${f1(x)} ${f1(y + 10)}q2 -9 11 -7q4 -7 13 -2q9 -2 10 7z`, '#ffffff', ' opacity=".75"'); }
  else o += C(r.range(w * 0.6, w * 0.9), h * (t === 'morgen' ? 0.3 : 0.25), 12, t === 'morgen' ? '#fbe2a6' : '#f7b267', ' opacity=".9"');
  return o;
}
/** Häuserzeile mit Giebeln und Fenstern */
function houses(r, w, y, hgt, night, tint = 0) {
  let o = '', x = -r.range(0, 12);
  const pal = ['#e8d2b0', '#d9a88a', '#c9b8a6', '#b8c6c9', '#e3c7c0', '#d6d0a8', '#a9b7a3', '#cdb5cf', '#e2dccd'];
  while (x < w) {
    const bw = r.range(30, 52), bh = hgt * r.range(0.7, 1.1), col = mix(r.pick(pal), '#6b7a8f', tint);
    o += R(x, y - bh, bw, bh + 2, col);
    if (r.chance(0.6)) o += P(`M${f1(x - 1)} ${f1(y - bh)}L${f1(x + bw / 2)} ${f1(y - bh - r.range(8, 16))}L${f1(x + bw + 1)} ${f1(y - bh)}Z`, mix(col, '#5a3a2a', 0.35));
    else o += R(x - 1, y - bh - 3, bw + 2, 3, mix(col, '#000000', 0.2));
    const cols = Math.max(2, Math.floor(bw / 11)), rows = Math.max(1, Math.floor((bh - 6) / 13));
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const lit = night && r.chance(0.55);
      o += `<rect x="${Math.round(x + 4 + i * ((bw - 8) / cols))}" y="${Math.round(y - bh + 5 + j * 13)}" width="${Math.round((bw - 8) / cols - 3)}" height="7" fill="${lit ? '#f7d774' : mix(col, '#2a3a4a', 0.45)}"/>`;
    }
    x += bw + r.range(0, 2);
  }
  return o;
}
function parliament(cx, y, sc, night) {
  const wl = '#ece6d8', sh = '#cfc5b0', dk = '#a69a82';
  let o = R(cx - 70 * sc, y - 46 * sc, 140 * sc, 46 * sc, wl) + R(cx - 78 * sc, y - 4 * sc, 156 * sc, 4 * sc, sh) + R(cx - 84 * sc, y, 168 * sc, 4 * sc, dk);
  o += P(`M${f1(cx - 46 * sc)} ${f1(y - 46 * sc)}L${f1(cx)} ${f1(y - 66 * sc)}L${f1(cx + 46 * sc)} ${f1(y - 46 * sc)}Z`, sh);
  for (let i = 0; i < 8; i++) o += R(cx - 42 * sc + i * 11.6 * sc, y - 44 * sc, 4 * sc, 40 * sc, i % 2 ? wl : '#f6f2e8');
  o += R(cx - 16 * sc, y - 82 * sc, 32 * sc, 16 * sc, wl) + P(`M${f1(cx - 18 * sc)} ${f1(y - 82 * sc)}A${f1(18 * sc)} ${f1(18 * sc)} 0 0 1 ${f1(cx + 18 * sc)} ${f1(y - 82 * sc)}Z`, '#8fb3a8');
  o += L(cx, y - 100 * sc, cx, y - 118 * sc, '#5a5a5a', 1.2) + flagShape(cx, y - 118 * sc, 16 * sc, 10 * sc, WIBO_FLAG, 1);
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) o += R(cx + s * (52 + i * 9) * sc - 3 * sc, y - (40 - j * 12) * sc, 6 * sc, 7 * sc, night ? '#f7d774' : '#9aa8b0');
  return o;
}
function factory(x, y, sc, r) {
  const wall = '#b7a99a', roof = '#7d7268';
  let o = R(x, y - 40 * sc, 120 * sc, 40 * sc, wall);
  for (let i = 0; i < 5; i++) o += P(`M${f1(x + i * 24 * sc)} ${f1(y - 40 * sc)}l${f1(24 * sc)} ${f1(-12 * sc)}v${f1(12 * sc)}z`, roof);
  for (let i = 0; i < 2; i++) { const cx = x + (20 + i * 70) * sc; o += R(cx, y - 78 * sc, 8 * sc, 40 * sc, '#8c7f73') + R(cx - 1 * sc, y - 70 * sc, 10 * sc, 3 * sc, '#c0392b'); }
  o += R(x + 46 * sc, y - 22 * sc, 28 * sc, 22 * sc, '#5d554e');
  for (let i = 0; i < 6; i++) o += L(x + 48 * sc + i * 4.6 * sc, y - 21 * sc, x + 48 * sc + i * 4.6 * sc, y, '#8a8178', 1);
  if (r.chance(0.6)) o += C(x + 24 * sc, y - 86 * sc, 6 * sc, '#ffffff', ' opacity=".5"') + C(x + 30 * sc, y - 94 * sc, 8 * sc, '#ffffff', ' opacity=".35"');
  return o;
}
function tree(x, y, s, season, r) {
  const [a, b] = SEASON_TREE[season];
  let o = R(x - 1.6 * s, y - 14 * s, 3.2 * s, 14 * s, '#6b4f3a');
  if (season === 'winter') o += L(x, y - 12 * s, x - 7 * s, y - 22 * s, '#6b4f3a', 1.4 * s) + L(x, y - 12 * s, x + 6 * s, y - 24 * s, '#6b4f3a', 1.4 * s) + L(x, y - 14 * s, x, y - 26 * s, '#6b4f3a', 1.6 * s) + C(x - 6 * s, y - 22 * s, 1.6 * s, b) + C(x + 5 * s, y - 24 * s, 1.6 * s, b);
  else { o += C(x, y - 22 * s, 10 * s, a) + C(x - 6 * s, y - 17 * s, 7 * s, mix(a, '#000000', 0.12)) + C(x + 6 * s, y - 18 * s, 7 * s, a); if (season === 'fruehling' || season === 'herbst') for (let i = 0; i < 5; i++) o += C(x + r.range(-9, 9) * s, y - r.range(14, 30) * s, 1.4 * s, b); }
  return o;
}
function flagShape(x, y, fw, fh, cols, dir = 1) {
  const n = cols.length, sh = fh / n;
  let o = '';
  cols.forEach((c, i) => { o += P(`M${f1(x)} ${f1(y + i * sh)}q${f1(dir * fw * 0.5)} ${f1(-fh * 0.18)} ${f1(dir * fw)} 0v${f1(sh)}q${f1(-dir * fw * 0.5)} ${f1(fh * 0.18)} ${f1(-dir * fw)} 0z`, c); });
  return o;
}

// ---------------------------------------------------------------- Figuren
const COATS = ['#3d5a80', '#2a7f7a', '#b25b3a', '#6a4a7a', '#c9a03a', '#3a3d44', '#7b8089', '#7d2f3f', '#5b8c5a', '#d9776a', '#4a6b8f', '#e0a35a', '#9b5c8f', '#2f4566', '#c8b89a'];
const HAIRS = ['#1d1714', '#33241c', '#4e3628', '#86522f', '#a7865a', '#d3ad6d', '#8f8b86', '#bdb9b2'];
let FIG = 'f';
/** Bausteine einer Figur einmal je Szene (spart Bytes) */
const figDefs = (id) => { FIG = id; return `<defs><path id="${id}b" d="M-7 24V12Q-7 5.5 0 5Q7 5.5 7 12V24Z"/><path id="${id}h" d="M-4.4 .4a4.4 4.6 0 0 1 8.8 0q-4.4 -2.4 -8.8 0z"/><path id="${id}c" d="M-4.6 -.6a4.6 4.6 0 0 1 9.2 0z"/>`
  + `<path id="${id}l" d="M-4.7 .4a4.7 4.9 0 0 1 9.4 0v6.4h-2.1v-5.6q-2.6-2.3-5.2 0v5.6h-2.1z"/><path id="${id}u" d="M-4.4 .4a4.4 4.6 0 0 1 8.8 0q-4.4-2.4-8.8 0zM-2.2 -5.6a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0z"/>`
  + `<path id="${id}k" d="M-5 .6a2.3 2.3 0 0 1 1.2-4.4a2.5 2.5 0 0 1 4.6-1.2a2.5 2.5 0 0 1 4 2.4a2.2 2.2 0 0 1 .2 3.2q-5-2.8-10 0z"/><path id="${id}g" d="M-4.3 1.4q-.4-2.6 1.2-3.4l.4 2.6zM4.3 1.4q.4-2.6-1.2-3.4l-.4 2.6z"/>`
  + `<path id="${id}e" d="M-2.15 .5a.55 .65 0 1 0 1.1 0a.55 .65 0 1 0-1.1 0zM1.05 .5a.55 .65 0 1 0 1.1 0a.55 .65 0 1 0-1.1 0z"/></defs>`; };
function figure(x, y, s, r, haze, hazeCol, { arm = 0, vest = false, hat = null } = {}) {
  const coat = mix(vest ? '#f08a24' : r.pick(COATS), hazeCol, haze);
  const skin = mix(r.pick(SKIN), hazeCol, haze);
  const hair = mix(r.pick(HAIRS), hazeCol, haze);
  let o = `<g transform="translate(${f1(x)} ${f1(y)}) scale(${+s.toFixed(2)})"><use href="#${FIG}b" fill="${coat}"/>`;
  if (arm) o += `<path d="M${arm * 5} 9L${arm * 7} -3" stroke="${coat}" stroke-width="2.6" stroke-linecap="round"/>` + `<circle cx="${arm * 7}" cy="-3.5" r="1.4" fill="${skin}"/>`;
  const hs = r.next();
  // vordere Reihen: Frisur aus mehreren Formen (kurz, lang, Knoten, Locken, Glatze) und Augen; hinten der schlichte Kopf
  if (!hat && s >= 1.1 && haze < 0.3) {
    const st = headStyle(`${f1(x)}|${f1(y)}|${skin}`), hcol = st.grey ? mix(hair, '#d8d4cc', 0.7) : hair;
    const id = { lang: 'l', schulter: 'l', dutt: 'u', zopf: 'u', locken: 'k', glatze: 'g' }[st.style] ?? 'h';
    if (id === 'l') o += `<use href="#${FIG}l" fill="${mix(hcol, '#000000', 0.2)}"/>`;
    return `${o}<circle r="4.2" fill="${skin}"/><use href="#${FIG}${id === 'l' ? 'h' : id}" fill="${hcol}"/><use href="#${FIG}e" fill="${mix(skin, '#120a06', 0.8)}"/></g>`;
  }
  o += `<circle r="4.2" fill="${skin}"/>`;
  if (hat) o += `<use href="#${FIG}c" fill="${mix(hat, hazeCol, haze)}"/>`;
  else if (hs < 0.75) o += `<use href="#${FIG}h" fill="${hair}"/>`;
  else if (hs < 0.85) o += `<circle cy="-.6" r="5.4" fill="${hair}"/><circle cy=".2" r="4" fill="${skin}"/>`;
  return `${o}</g>`;
}
function placard(x, y, s, text, fill, ink) {
  const bw = 30 * s, bh = 16 * s;
  let o = L(x, y, x, y - 18 * s, '#8a6a4a', 1.4 * s) + R(x - bw / 2, y - 18 * s - bh, bw, bh, fill, ` rx="${f1(1.2 * s)}" stroke="${mix(fill, '#000000', 0.25)}" stroke-width="${f1(0.6 * s)}"`);
  if (text) {
    const words = text.split(' ');
    const lines = words.length > 2 && text.length > 12 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [text];
    const fs = Math.min(6.4 * s, (bw * 1.75) / Math.max(...lines.map((l) => l.length)));
    lines.forEach((l, i) => { o += `<text x="${f1(x)}" y="${f1(y - 18 * s - bh / 2 + fs * 0.36 + (i - (lines.length - 1) / 2) * fs * 1.05)}" text-anchor="middle" font-size="${f1(fs)}" ${FONT} fill="${ink}">${escA(l)}</text>`; });
  }
  return o;
}
function banner(x1, x2, y, s, text, fill, ink) {
  const h = 14 * s;
  let o = L(x1, y + 22 * s, x1, y - h - 6 * s, '#8a6a4a', 1.5 * s) + L(x2, y + 22 * s, x2, y - h - 6 * s, '#8a6a4a', 1.5 * s);
  o += P(`M${f1(x1)} ${f1(y - h - 4 * s)}Q${f1((x1 + x2) / 2)} ${f1(y - h)} ${f1(x2)} ${f1(y - h - 4 * s)}V${f1(y - 2 * s)}Q${f1((x1 + x2) / 2)} ${f1(y + 2 * s)} ${f1(x1)} ${f1(y - 2 * s)}Z`, fill);
  const fs = Math.min(9 * s, ((x2 - x1) * 1.6) / Math.max(6, text.length));
  o += `<text x="${f1((x1 + x2) / 2)}" y="${f1(y - h / 2 - 1 * s + fs * 0.36)}" text-anchor="middle" font-size="${f1(fs)}" ${FONT} fill="${ink}" letter-spacing=".02em">${escA(text.toUpperCase())}</text>`;
  return o;
}
function tractor(x, y, s, col) {
  return R(x, y - 12 * s, 22 * s, 9 * s, col, ` rx="${f1(2 * s)}"`) + R(x + 12 * s, y - 22 * s, 10 * s, 11 * s, mix(col, '#000000', 0.15)) + R(x + 13.5 * s, y - 20.5 * s, 7 * s, 5 * s, '#cfe3ee')
    + C(x + 17 * s, y - 3 * s, 7 * s, '#2b2b2b') + C(x + 17 * s, y - 3 * s, 3 * s, '#9a9a9a') + C(x + 4 * s, y - 1 * s, 4 * s, '#2b2b2b') + C(x + 4 * s, y - 1 * s, 1.8 * s, '#9a9a9a') + L(x + 6 * s, y - 12 * s, x + 6 * s, y - 20 * s, '#555555', 1.4 * s);
}

// ---------------------------------------------------------------- Protestszene
const PLACES = ['platz', 'strasse', 'parlament', 'werk', 'land'];
/**
 * Protest- oder Streikszene.
 * @param {{seed?:string, n?:number, topic?:string, group?:string, place?:string, w?:number, h?:number, hour?:number, label?:string}} o
 *   n: Zahl der Teilnehmenden (steuert die Dichte), place: platz | strasse | parlament | werk | land
 */
/** Orte, an denen eine Gruppe am ehesten protestiert (crowd wählt daraus) */
export const PLACE_PREFER = { rente: ['parlament', 'platz'], arbeit: ['werk', 'strasse', 'platz'], land: ['land', 'parlament'], jung: ['strasse', 'platz', 'parlament'], unter: ['platz', 'parlament', 'strasse'] };
/**
 * Gruppe und Ort einer Protestszene, genau wie crowd sie wählt (auch für das Foto der Szene, art/scenespec.js).
 * r: Zufallsquelle von crowd (sonst eine neue mit demselben Startwert) → {group, place}
 */
export function crowdPlan(o = {}, r = rng(`crowd|${String(o.seed ?? 'demo')}`)) {
  const topic = String(o.topic ?? '');
  const group = o.group ?? groupOf(topic) ?? r.pick(['arbeit', 'rente', 'jung', 'land', 'unter']);
  const prefer = PLACE_PREFER[group] ?? PLACES;
  const place = PLACES.includes(o.place) ? o.place : r.pick(prefer);
  return { group, place };
}
export function crowd(o = {}) {
  const w = o.w ?? 320, h = o.h ?? 180;
  const seed = String(o.seed ?? 'demo');
  const r = rng(`crowd|${seed}`);
  const topic = String(o.topic ?? '');
  const { group, place } = crowdPlan(o, r);
  const n = Math.max(20, Number(o.n) || r.range(400, 40000));
  const t = tod(Number.isFinite(o.hour) ? o.hour : r.pick([10, 12, 14, 16, 18]));
  const night = t === 'nacht';
  const id = `c${(r.int(0, 1e9)).toString(36)}`;
  const hz = SKY[t][1];
  const horizon = h * 0.52;
  let g = skyBg(id, w, h, t, r) + figDefs(id);
  // Kulisse
  if (place === 'parlament') { g += houses(r, w, horizon + 4, h * 0.2, night, 0.35); g += parliament(w / 2 + r.range(-30, 30), horizon + 6, Math.min(1, h / 200), night); }
  else if (place === 'werk') { g += houses(r, w, horizon + 2, h * 0.14, night, 0.4); g += factory(r.range(10, w - 140), horizon + 6, Math.min(1.1, h / 170), r); g += R(0, horizon + 4, w, 3, '#7a7a7a'); for (let x = 0; x < w; x += 9) g += L(x, horizon - 6, x, horizon + 6, '#6f747a', 1); }
  else if (place === 'land') { g += P(`M0 ${f1(horizon)}Q${f1(w * 0.3)} ${f1(horizon - 14)} ${f1(w * 0.6)} ${f1(horizon - 4)}T${w} ${f1(horizon - 8)}V${h}H0Z`, '#9cbf6e'); for (let i = 0; i < 5; i++) g += P(`M0 ${f1(horizon + 6 + i * 6)}Q${f1(w / 2)} ${f1(horizon + 2 + i * 6)} ${w} ${f1(horizon + 8 + i * 6)}`, 'none', ` stroke="${mix('#9cbf6e', '#5d7d3a', 0.4)}" stroke-width="1.2"`); g += R(r.range(w * 0.6, w * 0.85), horizon - 30, 12, 26, '#c9c2b2'); }
  else if (place === 'strasse') { g += R(0, horizon + 4, w, h - horizon, '#b9b2a4'); g += houses(r, w * 0.38, horizon + 4, h * 0.38, night, 0.1); g += `<g transform="translate(${f1(w)},0) scale(-1,1)">${houses(r, w * 0.38, horizon + 4, h * 0.38, night, 0.1)}</g>`; g += P(`M${f1(w * 0.38)} ${f1(horizon + 4)}L${f1(w * 0.62)} ${f1(horizon + 4)}L${w} ${h}L0 ${h}Z`, '#8d8f94'); }
  else { g += houses(r, w, horizon + 4, h * 0.3, night, 0); if (r.chance(0.6)) { const sx = r.range(w * 0.2, w * 0.8); g += R(sx - 5, horizon - 26, 10, 30, '#9a9488') + C(sx, horizon - 32, 6, '#8a8478'); } }
  if (place !== 'strasse' && place !== 'land') g += R(0, horizon + 4, w, h - horizon, '#b9b2a4');
  if (place === 'land') { const tc = r.pick(['#2e7d4f', '#c0392b', '#3a6ea5', '#d9a13a']); for (let i = 0; i < 3; i++) g += tractor(w * 0.1 + i * 70 + r.range(-6, 6), horizon + 16 + i * 2, 0.9 + i * 0.12, tc); }
  // Menge: Reihen von hinten nach vorn
  const dens = Math.max(0, Math.min(1, (Math.log10(n) - 2) / 2.7));
  const rows = Math.round(2 + dens * 3);
  const y0 = horizon + (place === 'land' ? 26 : 10);
  const slog = slogansFor(topic, group);
  const boards = ['#fbf8ef', '#fff3c4', '#e7f1fb', '#fde3dc', '#e6f3e1'];
  const flagCols = r.pick(FLAGS);
  let used = 0, nPl = 0;
  for (let k = 0; k < rows; k++) {
    const tt = rows === 1 ? 1 : k / (rows - 1);
    const s = 0.55 + tt * (0.95 + dens * 0.25) * (h / 180);
    const y = y0 + tt * (h - y0 - 14 * s);
    const haze = (1 - tt) * 0.45;
    const gap = (15 - dens * 3) * s * r.range(0.95, 1.15);
    const sparse = place === 'land' ? 0.55 : 1;
    let x = -r.range(0, gap);
    const props = [];
    let rowN = 0;
    while (x < w + gap) {
      if (r.chance(0.3 + 0.7 * dens * sparse) && rowN++ < 26) {
        const prop = r.next();
        const arm = prop < 0.16 ? 1 : 0;
        g += figure(x + r.range(-2, 2), y + r.range(-2, 2) * s, s, r, haze, hz, { arm, vest: group === 'arbeit' && r.chance(0.35), hat: group === 'land' && r.chance(0.3) ? '#6b5a3a' : group === 'arbeit' && r.chance(0.12) ? '#f2c230' : null });
        if (prop < 0.18 && tt > 0.2 && nPl < 7 && x > 14 && x < w - 14) { nPl++; props.push(['pl', x, y, s]); }
        else if (prop > 0.95) props.push(['fl', x, y, s]);
      }
      x += gap;
    }
    for (const [kind, px, py, ps] of props) {
      if (kind === 'pl') { const txt = r.chance(0.6) ? slog[(used++) % slog.length] : ''; g += placard(px + 6 * ps, py + 6 * ps, ps, txt, mix(r.pick(boards), hz, (1 - tt) * 0.3), '#2a2a33'); }
      else { g += L(px + 6 * ps, py + 10 * ps, px + 6 * ps, py - 26 * ps, '#5a5a5a', 1.2 * ps) + flagShape(px + 6 * ps, py - 26 * ps, 16 * ps, 10 * ps, r.chance(0.35) ? WIBO_FLAG : flagCols, r.chance(0.5) ? 1 : -1); }
    }
    // Transparent in der vordersten Reihe
    if (k === rows - 1) {
      const bw = Math.min(w * 0.62, 170 * s), bx = r.range(6, w - bw - 6);
      g += banner(bx, bx + bw, y - 4 * s, s, slog[(used++) % slog.length], r.pick(['#c0392b', '#1f7a8c', '#2e7d4f', '#3a4f8f', '#7b3f8c', '#d07a2a']), '#ffffff');
    }
  }
  const label = o.label ?? `Illustration: Protest${place === 'parlament' ? ' vor dem Parlament' : place === 'werk' ? ' vor dem Werkstor' : place === 'land' ? ' auf dem Land' : place === 'strasse' ? ' auf der Straße' : ' auf dem Platz'}, Schilder: ${slog.slice(0, 3).join(', ')}`;
  return `<svg class="ppl-crowd" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${escA(label)}" focusable="false">${g}</svg>`;
}

// ---------------------------------------------------------------- Alltag (ruhige Lage)
/**
 * Ruhige Straßenszene: Markt, Café oder Park, nach Jahreszeit und Tageszeit.
 * @param {{seed?:string, kind?:'markt'|'cafe'|'park', season?:string, hour?:number, w?:number, h?:number, label?:string}} o
 */
/** Art und Jahreszeit einer Alltagsszene, genau wie streetScene sie wählt (auch für das Foto, art/scenespec.js) → {kind, season} */
export function streetPlan(o = {}, r = rng(`street|${o.seed ?? 'alltag'}`)) {
  const kind = ['markt', 'cafe', 'park'].includes(o.kind) ? o.kind : r.pick(['markt', 'cafe', 'park']);
  const season = SEASON_TREE[o.season] ? o.season : r.pick(Object.keys(SEASON_TREE));
  return { kind, season };
}
export function streetScene(o = {}) {
  const w = o.w ?? 320, h = o.h ?? 160;
  const r = rng(`street|${o.seed ?? 'alltag'}`);
  const { kind, season } = streetPlan(o, r);
  const t = tod(Number.isFinite(o.hour) ? o.hour : r.pick([8, 11, 14, 18, 22]));
  const night = t === 'nacht';
  const id = `s${(r.int(0, 1e9)).toString(36)}`;
  const hz = SKY[t][1];
  const horizon = h * 0.58;
  let g = skyBg(id, w, h, t, r) + figDefs(id);
  if (kind !== 'park') g += houses(r, w, horizon, h * 0.36, night, 0);
  else g += P(`M0 ${f1(horizon)}Q${f1(w * 0.25)} ${f1(horizon - 16)} ${f1(w * 0.5)} ${f1(horizon - 6)}T${w} ${f1(horizon - 10)}V${h}H0Z`, mix('#86b36a', '#c8d6c8', season === 'winter' ? 0.7 : 0));
  g += R(0, horizon, w, h - horizon, kind === 'park' ? (season === 'winter' ? '#e9eef0' : '#8fbf6e') : '#c9c0b0');
  if (kind !== 'park') for (let x = 0; x < w; x += 14) g += L(x, horizon + 2, x - 10, h, mix('#c9c0b0', '#000000', 0.08), 0.8);
  if (season === 'winter' && kind !== 'park') g += R(0, horizon, w, 3, '#ffffff', ' opacity=".8"');
  if (kind === 'markt') {
    const n = r.int(3, 5), sw = (w - 20) / n;
    for (let i = 0; i < n; i++) {
      const x = 10 + i * sw + 4, c = r.pick(['#c0392b', '#1f7a8c', '#2e7d4f', '#d07a2a', '#3a4f8f', '#7b3f8c']);
      g += R(x, horizon + 6, sw - 8, 18, '#a0784e') + R(x + 2, horizon + 1, sw - 12, 6, r.pick(['#e74c3c', '#f1c40f', '#7fb04a', '#e67e22', '#8e44ad']));
      for (let k = 0; k < 6; k++) g += P(`M${f1(x - 2 + k * (sw - 4) / 6)} ${f1(horizon - 12)}h${f1((sw - 4) / 6)}l0 8q${f1(-(sw - 4) / 12)} 4 ${f1(-(sw - 4) / 6)} 0z`, k % 2 ? '#ffffff' : c);
      g += L(x, horizon - 12, x, horizon + 24, '#6b4f3a', 1.2) + L(x + sw - 8, horizon - 12, x + sw - 8, horizon + 24, '#6b4f3a', 1.2);
    }
  } else if (kind === 'cafe') {
    const n = r.int(3, 5);
    g += R(w * 0.1, horizon - 20, w * 0.35, 6, r.pick(['#2e7d4f', '#7d2f3f', '#1f7a8c']));
    for (let i = 0; i < n; i++) {
      const x = 24 + i * ((w - 48) / n) + r.range(-6, 6), y = horizon + 16 + r.range(0, 14), uc = r.pick(['#e74c3c', '#f4f1e8', '#1f7a8c', '#e0b44c']);
      if (season !== 'winter') g += P(`M${f1(x - 18)} ${f1(y - 26)}Q${f1(x)} ${f1(y - 38)} ${f1(x + 18)} ${f1(y - 26)}Z`, uc) + L(x, y - 30, x, y, '#5a5a5a', 1.2);
      g += R(x - 8, y - 4, 16, 2.4, '#5a4a3a') + L(x, y - 2, x, y + 8, '#5a4a3a', 1.2) + C(x - 3, y - 6, 1.6, '#ffffff') + C(x + 3, y - 6, 1.3, '#f4e1c1');
    }
  } else {
    if (season !== 'winter') g += `<ellipse cx="${f1(w * 0.68)}" cy="${f1(horizon + 22)}" rx="${f1(w * 0.18)}" ry="9" fill="#7fb3d5"/>`;
    else g += `<ellipse cx="${f1(w * 0.68)}" cy="${f1(horizon + 22)}" rx="${f1(w * 0.18)}" ry="9" fill="#d7e6ee"/>`;
    g += R(w * 0.18, horizon + 20, 34, 3, '#7a5a3a') + R(w * 0.18, horizon + 14, 34, 2.4, '#7a5a3a') + L(w * 0.18 + 3, horizon + 23, w * 0.18 + 3, horizon + 29, '#5a4a3a', 1.4) + L(w * 0.18 + 31, horizon + 23, w * 0.18 + 31, horizon + 29, '#5a4a3a', 1.4);
    if (season !== 'winter') for (let i = 0; i < 2; i++) g += C(w * 0.62 + i * 12, horizon + 21, 1.8, '#ffffff') + C(w * 0.62 + i * 12 + 1.8, horizon + 20, 1, '#ffffff');
  }
  const nt = kind === 'park' ? r.int(4, 6) : r.int(1, 3);
  for (let i = 0; i < nt; i++) g += tree(r.range(10, w - 10), horizon + r.range(2, kind === 'park' ? 10 : 4), r.range(0.9, 1.3), season, r);
  // Laternen
  for (let i = 0; i < 2; i++) { const x = r.range(20, w - 20); g += L(x, horizon + 30, x, horizon - 18, '#3a3d44', 1.6) + C(x, horizon - 20, 2.6, night ? '#f7d774' : '#d8d8d8') + (night ? C(x, horizon - 20, 9, '#f7d774', ' opacity=".25"') : ''); }
  // Passanten
  const np = r.int(4, 9);
  for (let i = 0; i < np; i++) { const s = r.range(0.7, 1.15) * (h / 160); g += figure(r.range(10, w - 10), horizon + r.range(12, h - horizon - 28 * s), s, r, 0, hz, { hat: season === 'winter' && r.chance(0.5) ? r.pick(COATS) : null }); }
  if (season === 'winter') for (let i = 0; i < 26; i++) g += C(r.range(0, w), r.range(0, h), r.range(0.6, 1.4), '#ffffff', ' opacity=".85"');
  const KIND = { markt: 'Wochenmarkt', cafe: 'Straßencafé', park: 'Stadtpark' };
  const SEAS = { fruehling: 'im Frühling', sommer: 'im Sommer', herbst: 'im Herbst', winter: 'im Winter' };
  const TOD = { morgen: 'am Morgen', tag: 'am Tag', abend: 'am Abend', nacht: 'in der Nacht' };
  const label = o.label ?? `Illustration: ruhiger Alltag – ${KIND[kind]} ${SEAS[season]} ${TOD[t]}`;
  return `<svg class="ppl-street" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${escA(label)}" focusable="false">${g}</svg>`;
}
