// Spielerfiguren, Profilbanner und Liga-Rahmen: Katalog, Freischaltungen, Prüfung und Zeichnen (reine Funktionen, ohne DOM –
// genutzt vom Client und vom Server, src/look.js). Die Figur entsteht aus den Bausteinen der Porträts (art/people.js):
// Hautton, Gesichtsform, Frisur, Haarfarbe, Augen, Brauen, Bart, Brille, Ohrschmuck, Oberteil mit zwei Farben, Zubehör,
// Ausdruck und Hintergrund. Manche Teile sind ab einer Stufe (progress.js) oder mit einem Erfolg (achievements.js) frei.
//
// Wer keine Figur gewählt hat, behält sein bisheriges Bild (Initialen oder hochgeladenes Profilbild, avatar.js) –
// bestehende Avatare bleiben also gültig. Gespeichert wird die Wahl als Objekt mit Kennungen ({hair: 'bob', …}); über die
// Leitung geht ein kurzer Code aus Listenplätzen (lookCode). Kataloge deshalb nur hinten ergänzen, nie umsortieren.
import { portrait, HAIRSTYLE_IDS, HAIR_COLORS, CLOTH_COLORS, BG_COLORS, SKIN, portraitTraits, hashStr } from './people.js';

const L = (id, label, need) => (need ? { id, label, need } : { id, label });
const lv = (n) => ({ lv: n });
const ach = (...ids) => ({ ach: ids });

const HAIR_LABEL = {
  glatze: 'Glatze', stoppel: 'Stoppeln', kurz: 'Kurz', seitenscheitel: 'Seitenscheitel', tolle: 'Tolle', geheimratsecken: 'Geheimratsecken',
  haarkranz: 'Haarkranz', zurueck: 'Zurückgekämmt', 'locken-kurz': 'Kurze Locken', afro: 'Afro', 'afro-puff': 'Afro-Puff', twists: 'Twists',
  locs: 'Locs', cornrows: 'Cornrows', 'box-braids': 'Box Braids', 'zwei-zoepfe': 'Zwei Zöpfe', zopf: 'Zopf', bob: 'Bob', 'lang-glatt': 'Lang, glatt',
  'lang-wellig': 'Lang, wellig', pferdeschwanz: 'Pferdeschwanz', 'dutt-hoch': 'Dutt oben', 'dutt-tief': 'Dutt tief', pixie: 'Pixie', pony: 'Pony',
  'seitlich-lang': 'Seitlich lang', undercut: 'Undercut', strubbel: 'Strubbelig', mittelscheitel: 'Mittelscheitel', maennerdutt: 'Knoten',
  'lang-locken': 'Lange Locken', schulterlang: 'Schulterlang', hijab: 'Hidschab', kopftuch: 'Kopftuch', turban: 'Turban', muetze: 'Strickmütze',
  basecap: 'Schirmmütze', schiebermuetze: 'Schiebermütze',
};
const HC_LABEL = { schwarz: 'Schwarz', dunkelbraun: 'Dunkelbraun', braun: 'Braun', hellbraun: 'Hellbraun', kastanie: 'Kastanie', kupfer: 'Kupfer', rot: 'Rot',
  dunkelblond: 'Dunkelblond', blond: 'Blond', hellblond: 'Hellblond', grau: 'Grau', silber: 'Silber', weiss: 'Weiß', blau: 'Blau', violett: 'Violett', pink: 'Pink', petrol: 'Petrol' };
const DYED = new Set(['blau', 'violett', 'pink', 'petrol']);

/** Bausteine je Platz: [Kennung, Beschriftung, Katalog]. Reihenfolge = Reihenfolge im Code (nur hinten ergänzen). */
export const LOOK_SLOTS = [
  ['skin', 'Hautton', SKIN.map((c, i) => ({ id: String(i), label: `Hautton ${i + 1}`, color: c }))],
  ['face', 'Gesichtsform', [L('oval', 'Oval'), L('rund', 'Rund'), L('lang', 'Länglich'), L('eckig', 'Eckig'), L('herz', 'Herzförmig'), L('raute', 'Rautenförmig')]],
  ['hair', 'Frisur', [...HAIRSTYLE_IDS.map((id) => L(id, HAIR_LABEL[id] ?? id)),
    L('fade', 'Fade', lv(2)), L('space-buns', 'Zwei Knoten', lv(3)), L('seitenzopf', 'Seitenzopf', lv(4)), L('wuschel', 'Wuschelkopf', lv(5)),
    L('flechtkranz', 'Flechtkranz', lv(7)), L('irokese', 'Irokese', lv(9)),
    L('fransen', 'Fransen'), L('wellen', 'Wellen'), L('high-top', 'High Top'), L('halblang', 'Halblang'), L('hochsteck', 'Hochgesteckt'), L('dauerwelle', 'Dauerwelle')]],
  ['hc', 'Haarfarbe', Object.entries(HAIR_COLORS).map(([id, c]) => ({ id, label: HC_LABEL[id] ?? id, color: c, ...(DYED.has(id) ? { need: lv(5) } : {}) }))],
  ['eyes', 'Augen', [L('punkt', 'Punkte'), L('mandel', 'Mandelform'), L('rund', 'Rund'), L('schmal', 'Schmal'), L('lid', 'Mit Lidstrich')]],
  ['brows', 'Brauen', [L('gerade', 'Gerade'), L('bogen', 'Bogen'), L('kraeftig', 'Kräftig'), L('fein', 'Fein'), L('kantig', 'Kantig')]],
  ['beard', 'Bart', [L('', 'Ohne'), L('stoppeln', 'Stoppeln'), L('vollbart', 'Vollbart'), L('kinnbart', 'Kinnbart'), L('schnurrbart', 'Schnurrbart'), L('kurz', 'Kurzer Bart'), L('lang', 'Langer Bart'), L('oberlippe-kinn', 'Oberlippe und Kinn')]],
  ['glasses', 'Brille', [L('', 'Ohne'), L('rund', 'Rund'), L('eckig', 'Eckig'), L('horn', 'Horn'), L('katze', 'Katzenauge'), L('oval', 'Oval'), L('dick', 'Breiter Rand'), L('randlos', 'Randlos'), L('halb', 'Halbrand')]],
  ['ear', 'Ohrschmuck', [L('', 'Ohne'), L('stecker', 'Stecker'), L('ring', 'Ring'), L('tropfen', 'Tropfen')]],
  ['top', 'Oberteil', [L('tee', 'T-Shirt'), L('vneck', 'V-Ausschnitt'), L('shirt', 'Hemd'), L('polo', 'Polohemd'), L('turtle', 'Rollkragen'), L('hoodie', 'Kapuzenpulli'),
    L('knit', 'Strickpulli'), L('cardigan', 'Strickjacke'), L('blouse', 'Bluse'), L('jacket', 'Jacke'), L('blazer', 'Sakko'), L('blazerTie', 'Sakko mit Krawatte'),
    L('lab', 'Laborkittel'), L('vest', 'Warnweste'), L('overall', 'Latzhose'), L('uniform', 'Uniform'),
    L('trikot', 'Trikot', ach('battle_win')), L('lederjacke', 'Lederjacke', lv(6)), L('dreiteiler', 'Dreiteiler', ach('season_gold', 'season_silver', 'season_bronze')),
    L('smoking', 'Smoking', ach('millionaire'))]],
  ['tc', 'Farbe Oberteil', CLOTH_COLORS.map((c, i) => ({ id: String(i), label: `Farbe ${i + 1}`, color: c }))],
  ['ac', 'Akzentfarbe', CLOTH_COLORS.map((c, i) => ({ id: String(i), label: `Akzent ${i + 1}`, color: c }))],
  ['acc', 'Zubehör', [L('', 'Ohne'), L('schal', 'Schal'), L('kopfhoerer', 'Kopfhörer', lv(2)), L('stirnband', 'Stirnband', lv(3)), L('fliege', 'Fliege', lv(4)),
    L('kette', 'Goldkette', lv(5)), L('perlenkette', 'Perlenkette', lv(5)), L('anstecker', 'Anstecknadel', ach('diversified')), L('headset', 'Headset', ach('trades_100')),
    L('hut', 'Hut', ach('dividend_5')), L('monokel', 'Monokel', ach('return_50')), L('helm', 'Schutzhelm', ach('firm_listed')),
    L('lorbeer', 'Lorbeerkranz', ach('tournament_win', 'evt_special_win')), L('krone', 'Krone', ach('season_gold', 'firm_top', 'elo_1200'))]],
  ['mood', 'Ausdruck', [L('smile', 'Lächelnd'), L('neutral', 'Gelassen'), L('serious', 'Ernst'), L('cheer', 'Jubelnd', lv(2))]],
  ['bg', 'Hintergrund', BG_COLORS.map(([a], i) => ({ id: String(i), label: `Hintergrund ${i + 1}`, color: a }))],
  ['banner', 'Profilbanner', [L('hafen', 'Hafen'), L('huegel', 'Hügelland'), L('skyline', 'Bankenviertel'), L('parkett', 'Parkett', lv(3)), L('kurven', 'Kurstafel', lv(5)),
    L('nordlicht', 'Nordlicht', lv(8)), L('goldregen', 'Goldregen', ach('millionaire')), L('arena', 'Battle-Arena', ach('battle_10')),
    L('podest', 'Siegerpodest', ach('season_gold', 'season_silver', 'season_bronze')), L('gruender', 'Glockenläuten', ach('firm_listed')), L('sternwarte', 'Sternwarte', ach('boersenprofi'))]],
];
export const LOOK_KEYS = LOOK_SLOTS.map(([k]) => k);
const BY = Object.fromEntries(LOOK_SLOTS.map(([k, , list]) => [k, list]));
const IDX = Object.fromEntries(LOOK_SLOTS.map(([k, , list]) => [k, new Map(list.map((x, i) => [x.id, i]))]));
/** Eintrag eines Platzes */
export const lookItem = (slot, id) => { const i = IDX[slot]?.get(String(id ?? '')); return i === undefined ? null : BY[slot][i]; };
/** Liste eines Platzes */
export const lookList = (slot) => BY[slot] ?? [];
/** höchstens so viele Erfolge in der Vitrine */
export const SHOWCASE_MAX = 6;

// ---------------------------------------------------------------- Freischaltung
/** Text der Bedingung (deutsch); achTitle: (id) → Titel des Erfolgs */
export function needText(need, achTitle = (id) => id) {
  if (!need) return '';
  if (need.lv) return `ab Stufe ${need.lv}`;
  if (need.ach) return `mit dem Erfolg ${need.ach.map((a) => `„${achTitle(a)}“`).join(' oder ')}`;
  return '';
}
/** frei? ctx: {level, ach: Set|Array} */
export function needMet(need, ctx = {}) {
  if (!need) return true;
  if (need.lv) return (Number(ctx.level) || 0) >= need.lv;
  if (need.ach) { const has = ctx.ach instanceof Set ? ctx.ach : new Set(ctx.ach ?? []); return need.ach.some((a) => has.has(a)); }
  return false;
}

// ---------------------------------------------------------------- Vorgabe aus dem Namen
/** Startfigur aus dem Namen (dieselben Züge wie ein erzeugtes Porträt), nur freie Teile */
export function lookFromSeed(name) {
  const t = portraitTraits({ seed: `spieler|${name}`, role: 'buerger', name });
  const h = hashStr(`look|${name}`) >>> 0;
  const ok = (slot, id, dflt) => { const it = lookItem(slot, id); return it && !it.need ? it.id : dflt; };
  return {
    skin: String(t.skin), face: t.face, hair: ok('hair', t.hair, 'kurz'), hc: ok('hc', t.hairColor, 'braun'), eyes: t.eyes, brows: t.brows,
    beard: t.beard ?? '', glasses: t.glasses ?? '', ear: t.earrings ?? '', top: ok('top', t.top, 'tee'),
    tc: String(Math.max(0, CLOTH_COLORS.indexOf(t.cloth))), ac: String(Math.max(0, CLOTH_COLORS.indexOf(t.cloth2))), acc: t.acc === 'schal' ? 'schal' : '',
    mood: 'smile', bg: String(t.bg), banner: ['hafen', 'huegel', 'skyline'][h % 3],
  };
}

// ---------------------------------------------------------------- Prüfen und Kodieren
/**
 * Eingabe auf bekannte Kennungen bringen (unbekannte Plätze → Vorgabe). Wirft nichts; prüft keine Freischaltung.
 * @param {object} raw @param {object} [base] Vorgabe für fehlende Plätze
 */
export function normLook(raw, base = null) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const [k, , list] of LOOK_SLOTS) {
    const v = raw[k];
    const it = typeof v === 'string' || typeof v === 'number' ? lookItem(k, String(v)) : null;
    out[k] = it ? it.id : base?.[k] !== undefined && lookItem(k, base[k]) ? base[k] : list[0].id;
  }
  return out;
}
/** gesperrte Teile einer Figur: [{slot, id, label, need}] */
export function lookLocked(look, ctx) {
  const out = [];
  if (!look) return out;
  for (const [k] of LOOK_SLOTS) { const it = lookItem(k, look[k]); if (it?.need && !needMet(it.need, ctx)) out.push({ slot: k, id: it.id, label: it.label, need: it.need }); }
  return out;
}
/** Figur mit gesperrten Teilen ersetzt durch die erste freie Wahl des Platzes (z. B. nach einer Rücknahme der Spielleitung) */
export function safeLook(look, ctx) {
  const n = normLook(look);
  if (!n) return null;
  for (const x of lookLocked(n, ctx)) n[x.slot] = BY[x.slot].find((it) => !it.need)?.id ?? BY[x.slot][0].id;
  return n;
}
/** kurzer Code aus Listenplätzen (Basis 36, mit Punkten getrennt) */
export const lookCode = (look) => (look ? LOOK_KEYS.map((k) => (IDX[k].get(String(look[k] ?? '')) ?? 0).toString(36)).join('.') : '');
/** Code → Figur (fehlerhafte Stellen → erste Wahl) */
export function lookDecode(code) {
  if (typeof code !== 'string' || !/^[0-9a-z.]{1,80}$/.test(code)) return null;
  const parts = code.split('.');
  const out = {};
  LOOK_KEYS.forEach((k, i) => { const n = parseInt(parts[i] ?? '0', 36); out[k] = (BY[k][Number.isFinite(n) ? n : 0] ?? BY[k][0]).id; });
  return out;
}

// ---------------------------------------------------------------- Zeichnen
const HEADWEAR = new Set(['hut', 'kopfhoerer', 'headset', 'krone', 'lorbeer', 'stirnband']);
/** Merkmale für portrait({traits, extra}) */
export function lookTraits(look) {
  const n = normLook(look) ?? normLook({});
  const tc = CLOTH_COLORS[Number(n.tc)] ?? CLOTH_COLORS[0], ac = CLOTH_COLORS[Number(n.ac)] ?? CLOTH_COLORS[1];
  return {
    traits: {
      skin: Number(n.skin), face: n.face, hair: n.hair, hairColor: n.hc, eyes: n.eyes, brows: n.brows, beard: n.beard || null, glasses: n.glasses || null,
      earrings: n.ear || null, top: n.top, cloth: tc, cloth2: ac, hatColor: ac, acc: n.acc === 'schal' || n.acc === 'helm' ? n.acc : null, bg: Number(n.bg),
      age: 1, eyeColor: 1, part: 4, blush: true, freckles: false, gender: 'x', neckLen: 1, sb: 36, fw: 0.2,
    },
    extra: n.acc && n.acc !== 'schal' && n.acc !== 'helm' ? [n.acc] : [],
    mood: n.mood, headwear: HEADWEAR.has(n.acc),
  };
}
/**
 * Figur als Porträt-SVG (quadratisch, mit Hintergrund).
 * @param {object} look @param {{size?: number, label?: string, cls?: string, bare?: boolean, mood?: string}} [o]  mood: Ausdruck für diesen Auftritt
 */
export function lookSvg(look, o = {}) {
  const { traits, extra, mood } = lookTraits(look);
  const svg = portrait({ seed: `figur|${traits.face}|${traits.eyes}`, traits, extra, mood: o.mood ?? mood, size: o.size ?? 64, label: o.label ?? '', cls: `look-pt${o.cls ? ` ${o.cls}` : ''}`, bare: !!o.bare });
  return o.zoom && ZOOM[o.zoom] ? svg.replace(/viewBox="[^"]*"/, `viewBox="${ZOOM[o.zoom]}"`) : svg;
}
/** Bildausschnitte für die Auswahl im Editor: Gesicht (Augen, Brauen, Bart ...), Kopf (Frisuren, Hüte) */
const ZOOM = { gesicht: '25 18 50 50', kopf: '14 2 72 72' };

// ---------------------------------------------------------------- Liga-Rahmen (Profil)
/** Ligen (progress.js TIERS): Bronze, Silber, Gold, Platin, Diamant → Rahmenfarben */
export const LEAGUE_FRAMES = [
  { id: 'bronze', label: 'Bronze-Liga', a: '#ffd2a8', b: '#b46a32', c: '#6b3a16' },
  { id: 'silber', label: 'Silber-Liga', a: '#ffffff', b: '#aab4c6', c: '#5b667a' },
  { id: 'gold', label: 'Gold-Liga', a: '#fff1a8', b: '#d9a21e', c: '#7d5205' },
  { id: 'platin', label: 'Platin-Liga', a: '#ffffff', b: '#9fb2c9', c: '#3d4b60', gem: '#8fd6ff' },
  { id: 'diamant', label: 'Diamant-Liga', a: '#f2fbff', b: '#7fd0f0', c: '#1f5f86', gem: '#d8f6ff' },
];
const r1 = (x) => Math.round(x * 10) / 10;
/**
 * Rahmen einer Liga als SVG (viewBox 0 0 120 120, Mitte 60/60, Bild darunter mit Radius 46). Je höher die Liga, desto reicher:
 * Bronze Nieten, Silber Doppelring, Gold Lorbeer, Platin Edelsteine und Gravur, Diamant Facettenring mit Stern.
 */
export function leagueFrameSvg(tier, { size = 120, uid = '' } = {}) {
  const i = Math.max(0, Math.min(LEAGUE_FRAMES.length - 1, Number(tier) || 0));
  const F = LEAGUE_FRAMES[i];
  const id = `lf${i}${String(uid).replace(/[^\w-]/g, '')}`;
  const ring = (r, w, x = '') => `<circle cx="60" cy="60" r="${r}" fill="none" stroke="url(#${id}g)" stroke-width="${w}"${x}/>`;
  let o = `<defs><linearGradient id="${id}g" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="${F.a}"/><stop offset=".35" stop-color="${F.b}"/><stop offset=".55" stop-color="${F.a}"/><stop offset=".8" stop-color="${F.c}"/><stop offset="1" stop-color="${F.b}"/></linearGradient></defs>`;
  o += ring(50.5, 7) + `<circle cx="60" cy="60" r="47" fill="none" stroke="${F.c}" stroke-width=".8" opacity=".6"/><circle cx="60" cy="60" r="54" fill="none" stroke="${F.c}" stroke-width=".8" opacity=".6"/>`;
  const at = (deg, rr) => { const a = ((deg - 90) * Math.PI) / 180; return [r1(60 + rr * Math.cos(a)), r1(60 + rr * Math.sin(a))]; };
  if (i === 0) for (let k = 0; k < 8; k++) { const [x, y] = at(k * 45 + 22.5, 50.5); o += `<circle cx="${x}" cy="${y}" r="1.7" fill="${F.a}" stroke="${F.c}" stroke-width=".6"/>`; }
  if (i >= 1) o += `<circle cx="60" cy="60" r="50.5" fill="none" stroke="${F.c}" stroke-width=".5" stroke-dasharray="1.2 2.2" opacity=".7"/>`;
  if (i === 1) for (let k = 0; k < 12; k++) { const [x, y] = at(k * 30, 50.5); o += `<circle cx="${x}" cy="${y}" r="1.4" fill="#fff" stroke="${F.c}" stroke-width=".5"/>`; }
  if (i >= 2) {
    // Lorbeerzweige unten links und rechts
    for (const sg of [-1, 1]) for (let k = 0; k < 7; k++) {
      const deg = 180 + sg * (30 + k * 14), [x, y] = at(deg, 57.5);
      o += `<ellipse cx="${x}" cy="${y}" rx="2.4" ry="5" fill="url(#${id}g)" stroke="${F.c}" stroke-width=".5" transform="rotate(${r1(deg + sg * 30)} ${x} ${y})"/>`;
    }
  }
  if (i >= 3) for (const deg of [0, 90, 270]) { const [x, y] = at(deg, 50.5); o += `<path d="M${x} ${r1(y - 4.6)}L${r1(x + 4.6)} ${y}L${x} ${r1(y + 4.6)}L${r1(x - 4.6)} ${y}Z" fill="${F.gem}" stroke="${F.c}" stroke-width=".7"/><path d="M${x} ${r1(y - 4.6)}L${r1(x + 4.6)} ${y}H${r1(x - 4.6)}Z" fill="#fff" opacity=".6"/>`; }
  if (i === 4) {
    let facets = '';
    for (let k = 0; k < 24; k++) { const [x1, y1] = at(k * 15, 47.2), [x2, y2] = at(k * 15 + 7.5, 54); facets += `M${x1} ${y1}L${x2} ${y2}`; }
    o += `<path d="${facets}" stroke="#fff" stroke-width=".6" opacity=".7"/>`;
    o += `<path d="M60 -1l3.2 6.6 7.2 1-5.2 5 1.2 7.2L60 15.4l-6.4 3.4 1.2-7.2-5.2-5 7.2-1z" fill="${F.gem}" stroke="${F.c}" stroke-width=".8" stroke-linejoin="round"/>`;
  }
  // Glanzlicht oben links
  o += `<path d="M24 34A44 44 0 0 1 46 15" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".7"/>`;
  return `<svg class="lg-frame lg-frame-${F.id}" viewBox="0 0 120 120" width="${size}" height="${size}" aria-hidden="true" focusable="false" style="overflow:visible">${o}</svg>`;
}

// ---------------------------------------------------------------- Profilbanner
const BANNER_W = 640, BANNER_H = 160;
const rnd = (seed) => { let a = hashStr(seed) >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const lin = (id, stops, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops.map(([o, c, op]) => `<stop offset="${o}" stop-color="${c}"${op !== undefined ? ` stop-opacity="${op}"` : ''}/>`).join('')}</linearGradient>`;
function skyline(R, base, h0, h1, fill, win = '') {
  let d = '', w = '';
  for (let x = -10; x < BANNER_W + 10;) {
    const bw = 18 + R() * 34, bh = h0 + R() * (h1 - h0);
    d += `M${r1(x)} ${base}V${r1(base - bh)}H${r1(x + bw)}V${base}Z`;
    if (win) for (let yy = base - bh + 6; yy < base - 6; yy += 9) for (let xx = x + 4; xx < x + bw - 4; xx += 7) if (R() < 0.45) w += `M${r1(xx)} ${r1(yy)}h3v4h-3z`;
    x += bw + 2 + R() * 6;
  }
  return `<path d="${d}" fill="${fill}"/>${w ? `<path d="${w}" fill="${win}"/>` : ''}`;
}
const BANNERS = {
  hafen: (u, R) => `<defs>${lin(`${u}s`, [[0, '#7fb8e6'], [0.7, '#f6d8a8']])}${lin(`${u}w`, [[0, '#2f6c9c'], [1, '#173d5e']])}</defs><rect width="640" height="160" fill="url(#${u}s)"/>`
    + `<circle cx="500" cy="70" r="26" fill="#fff4cf" opacity=".9"/>` + skyline(R, 112, 8, 34, '#6d8fae')
    + `<path d="M90 112V40h6v72M70 52h70v5H70zM120 57v26" stroke="#2c4a66" stroke-width="3" fill="none"/><path d="M380 112V30h6v82M360 42h80v5h-80zM425 47v34" stroke="#2c4a66" stroke-width="3" fill="none"/>`
    + `<path d="M180 108h150l-12 14H194z" fill="#3b4a5c"/><path d="M200 96h28v12h-28zM232 92h28v16h-28zM264 98h28v10h-28z" fill="#c4572e"/>`
    + `<rect y="112" width="640" height="48" fill="url(#${u}w)"/>` + Array.from({ length: 9 }, (_, i) => `<path d="M${i * 75 + 10} ${126 + (i % 3) * 9}q12 -4 24 0" stroke="#fff" stroke-width="1.5" fill="none" opacity=".35"/>`).join(''),
  huegel: (u) => `<defs>${lin(`${u}s`, [[0, '#9fd2f2'], [1, '#e8f4fb']])}</defs><rect width="640" height="160" fill="url(#${u}s)"/><circle cx="120" cy="52" r="22" fill="#fff6c6"/>`
    + `<path d="M0 100Q120 50 260 92T520 78T640 90V160H0Z" fill="#9cc07e"/><path d="M0 122Q160 84 330 118T640 108V160H0Z" fill="#7aa864"/><path d="M0 142Q200 118 400 140T640 134V160H0Z" fill="#5d8f50"/>`
    + `<path d="M430 96v-12M426 88l4-6 4 6" stroke="#4a6e3e" stroke-width="2" fill="none"/>` + Array.from({ length: 7 }, (_, i) => `<circle cx="${60 + i * 85}" cy="${132 - (i % 2) * 6}" r="7" fill="#3f7a44"/>`).join(''),
  skyline: (u, R) => `<defs>${lin(`${u}s`, [[0, '#24365e'], [0.6, '#7a6aa8'], [1, '#f1a77a']])}</defs><rect width="640" height="160" fill="url(#${u}s)"/>`
    + skyline(R, 160, 30, 70, '#3b4776') + skyline(R, 160, 50, 120, '#1f2846', '#ffd98a') ,
  parkett: (u, R) => `<defs>${lin(`${u}s`, [[0, '#14203a'], [1, '#22355c']])}</defs><rect width="640" height="160" fill="url(#${u}s)"/>`
    + `<rect x="20" y="16" width="600" height="70" rx="6" fill="#0b1222" stroke="#2f4a7a"/>`
    + Array.from({ length: 30 }, (_, i) => { const up = R() < 0.55, h = 6 + R() * 30, y = 50 - (up ? h : 0) + R() * 10; return `<rect x="${32 + i * 19.4}" y="${r1(y)}" width="9" height="${r1(h)}" fill="${up ? '#36c27a' : '#e2574c'}"/>`; }).join('')
    + `<path d="M0 160V118Q320 96 640 118V160Z" fill="#2c3b5a"/>` + Array.from({ length: 8 }, (_, i) => `<rect x="${30 + i * 78}" y="112" width="52" height="14" rx="3" fill="#3f5784"/><rect x="${38 + i * 78}" y="100" width="36" height="12" rx="2" fill="#7fb2ff" opacity=".55"/>`).join(''),
  kurven: (u, R) => {
    const line = (col, w, k) => { let d = 'M0 ' + (100 + k * 10); let y = 100 + k * 10; for (let x = 16; x <= 640; x += 16) { y = Math.max(20, Math.min(150, y + (R() - 0.55 + k * 0.03) * 22)); d += `L${x} ${r1(y)}`; } return `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round"/>`; };
    return `<defs>${lin(`${u}s`, [[0, '#0d1b2a'], [1, '#14304a']])}</defs><rect width="640" height="160" fill="url(#${u}s)"/>`
      + Array.from({ length: 7 }, (_, i) => `<path d="M0 ${20 + i * 20}H640" stroke="#fff" opacity=".06"/>`).join('') + line('#3ad29f', 6, 0).replace('stroke-width="6"', 'stroke-width="6" opacity=".25"') + line('#3ad29f', 2.4, 0) + line('#5aa9ff', 2, 2) + line('#f3c54a', 1.6, -2);
  },
  nordlicht: (u, R) => `<defs>${lin(`${u}s`, [[0, '#050b1e'], [1, '#13305a']])}${lin(`${u}a`, [[0, '#4cf2b0', 0], [0.5, '#4cf2b0', 0.7], [1, '#8a6cff', 0]], 1, 0)}</defs><rect width="640" height="160" fill="url(#${u}s)"/>`
    + Array.from({ length: 50 }, () => `<circle cx="${r1(R() * 640)}" cy="${r1(R() * 90)}" r="${r1(0.5 + R())}" fill="#fff" opacity="${r1(0.4 + R() * 0.6)}"/>`).join('')
    + `<path d="M0 70Q160 20 320 60T640 40V70Q480 90 320 84T0 100Z" fill="url(#${u}a)" opacity=".85"/><path d="M0 92Q200 50 380 86T640 70V84Q460 110 300 104T0 112Z" fill="url(#${u}a)" opacity=".5"/>`
    + `<path d="M0 160V122L80 96l60 30 70-44 90 52 70-30 80 40 90-48 100 50V160Z" fill="#0a1626"/>`,
  goldregen: (u, R) => `<defs>${lin(`${u}s`, [[0, '#2a1048'], [1, '#5a2580']])}<radialGradient id="${u}c"><stop offset="0" stop-color="#fff6c4"/><stop offset=".6" stop-color="#f1c232"/><stop offset="1" stop-color="#a86f08"/></radialGradient></defs><rect width="640" height="160" fill="url(#${u}s)"/>`
    + Array.from({ length: 34 }, () => { const x = r1(R() * 640), y = r1(R() * 150), r = r1(5 + R() * 8), sk = r1(0.35 + R() * 0.65); return `<ellipse cx="${x}" cy="${y}" rx="${r1(r * sk)}" ry="${r}" fill="url(#${u}c)" stroke="#8a5a06" stroke-width=".8"/>`; }).join('')
    + Array.from({ length: 16 }, () => `<path d="M${r1(R() * 640)} ${r1(R() * 160)}l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z" fill="#fff" opacity=".8"/>`).join(''),
  arena: (u, R) => `<defs>${lin(`${u}s`, [[0, '#1a0f24'], [1, '#3a1420']])}${lin(`${u}l`, [[0, '#ffe7a8', 0.55], [1, '#ffe7a8', 0]])}</defs><rect width="640" height="160" fill="url(#${u}s)"/>`
    + `<path d="M120 0L60 160H220ZM520 0L420 160H580ZM320 0L250 160H390Z" fill="url(#${u}l)"/>`
    + Array.from({ length: 120 }, (_, i) => `<circle cx="${r1((i % 40) * 16.4 + (Math.floor(i / 40) % 2) * 8)}" cy="${r1(124 + Math.floor(i / 40) * 12 + R() * 3)}" r="6" fill="${['#3a2a40', '#4a2a36', '#2e2238'][i % 3]}"/>`).join('')
    + `<path d="M290 60l30-24 30 24-10 4-20-14-20 14z" fill="#e2574c"/><path d="M296 76l24-18 24 18" stroke="#5aa9ff" stroke-width="6" fill="none" stroke-linecap="round"/>`,
  podest: (u, R) => `<defs>${lin(`${u}s`, [[0, '#183a5a'], [1, '#2a6a8a']])}</defs><rect width="640" height="160" fill="url(#${u}s)"/>`
    + Array.from({ length: 60 }, () => `<rect x="${r1(R() * 640)}" y="${r1(R() * 120)}" width="4" height="8" fill="${['#f1c232', '#e2574c', '#5aa9ff', '#3ad29f', '#ffffff'][Math.floor(R() * 5)]}" transform="rotate(${Math.floor(R() * 180)} ${r1(R() * 640)} ${r1(R() * 120)})" opacity=".85"/>`).join('')
    + `<rect x="250" y="80" width="140" height="80" fill="#f1c232"/><rect x="110" y="104" width="140" height="56" fill="#c9d2de"/><rect x="390" y="118" width="140" height="42" fill="#d08a4a"/>`
    + `<text x="320" y="132" text-anchor="middle" font-size="40" font-weight="800" fill="#8a5a06" style="font-family:inherit">1</text><text x="180" y="144" text-anchor="middle" font-size="30" font-weight="800" fill="#5b667a" style="font-family:inherit">2</text><text x="460" y="150" text-anchor="middle" font-size="24" font-weight="800" fill="#6b3a16" style="font-family:inherit">3</text>`,
  gruender: (u, R) => `<defs>${lin(`${u}s`, [[0, '#ffd9a0'], [1, '#f07f5a']])}</defs><rect width="640" height="160" fill="url(#${u}s)"/>`
    + `<path d="M0 160V136H90V112h40v24h60V84h50v52h70V54h56v82h70V96h46v40h80V70h50v66h28V160Z" fill="#7a3a3a" opacity=".55"/>`
    + `<g transform="translate(320 64)"><path d="M-26 22C-26 -8 -16 -24 0 -24S26 -8 26 22l6 8H-32Z" fill="#f1c232" stroke="#8a5a06" stroke-width="2"/><circle cy="34" r="6" fill="#8a5a06"/><path d="M0 -24v-10" stroke="#8a5a06" stroke-width="3"/><path d="M-36 -6q-8 -10 -2 -22M36 -6q8 -10 2 -22M-46 2q-12 -14 -4 -32M46 2q12 -14 4 -32" stroke="#fff" stroke-width="2.4" fill="none" opacity=".8" stroke-linecap="round"/></g>`
    + Array.from({ length: 30 }, () => `<circle cx="${r1(R() * 640)}" cy="${r1(R() * 110)}" r="2" fill="#fff" opacity=".7"/>`).join(''),
  sternwarte: (u, R) => `<defs>${lin(`${u}s`, [[0, '#070b24'], [1, '#2a2f6a']])}</defs><rect width="640" height="160" fill="url(#${u}s)"/>`
    + Array.from({ length: 70 }, () => `<circle cx="${r1(R() * 640)}" cy="${r1(R() * 120)}" r="${r1(0.4 + R() * 1.1)}" fill="#fff" opacity="${r1(0.3 + R() * 0.7)}"/>`).join('')
    + `<path d="M80 40L130 28 170 52 220 36 250 60" stroke="#9fb6ff" stroke-width="1" fill="none" opacity=".6"/>` + [[80, 40], [130, 28], [170, 52], [220, 36], [250, 60]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.4" fill="#fff"/>`).join('')
    + `<path d="M0 160V132Q320 112 640 132V160Z" fill="#141838"/><path d="M450 132v-30a40 40 0 0 1 80 0v30z" fill="#c9d2de"/><path d="M486 62h8v40h-8z" fill="#8a96ad"/><path d="M490 70l52-34 4 6-52 34z" fill="#5b667a"/>`,
};
/**
 * Profilbanner als SVG (640 × 160, füllt die Breite, schneidet oben und unten passend ab).
 * @param {string} id Kennung aus dem Katalog @param {{uid?: string, label?: string}} [o]
 */
export function bannerSvg(id, o = {}) {
  const key = BANNERS[id] ? id : 'hafen';
  const u = `bn${key.slice(0, 3)}${String(o.uid ?? '').replace(/[^\w-]/g, '')}`;
  const a11y = o.label ? ` role="img" aria-label="${String(o.label).replace(/[&<>"]/g, '')}"` : ' aria-hidden="true"';
  return `<svg class="lk-banner-svg" viewBox="0 0 ${BANNER_W} ${BANNER_H}" preserveAspectRatio="xMidYMid slice" width="100%" height="100%"${a11y} focusable="false">${BANNERS[key](u, rnd(`banner|${key}`))}</svg>`;
}
export const BANNER_IDS = Object.keys(BANNERS);
