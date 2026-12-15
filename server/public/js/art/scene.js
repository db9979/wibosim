// Szenen-Komponist: baut aus Schichten eine Illustration (SVG-Zeichenkette).
// Himmel/Tageszeit → Hintergrund-Landschaft → Requisiten im Mittelgrund → Hauptmotiv → Menschen → Vordergrund →
// Wetter → Farbstimmung und Vignette. Alle Entscheidungen hängen nur vom Startwert ab (gleicher Startwert, gleiches Bild).
import { rng } from './rng.js';
import { mix, darken, lighten, desat } from './color.js';
import { PALETTES } from './palette.js';
import { n, rect, g, op, rad, lin, path, ell, circ, pattern, once } from './svg.js';
import { castShadow, glow } from './parts/light.js';
import { skyLayer } from './parts/sky.js';
import { background, BACKGROUNDS, BG_LABEL } from './parts/land.js';
import { tree, lamp, bench, fence, pylon, bollard, hedge, rock, haybale, signpost, kiosk, buoy, grass, flowers, puddles, branch, turbine } from './parts/props.js';
import { crowd, person } from './parts/people.js';
import { weatherLayer } from './parts/weather.js';
import { car } from './parts/vehicles.js';
import { stage, frame, cityFar, fogDepth, GROUND } from './parts/street.js';
import { MOTIFS, CATEGORIES, CAT_LABEL } from './motifs/index.js';
import { badge, banner, firmSign } from './cue.js';

/** Tageszeiten und Wetterlagen */
export const TODS = {
  dawn: { sky: ['#56689f', '#f6b49a'], tint: '#ff9e7a', amt: 0.12, b: -0.02, sun: 'sun', sy: 0.86, stars: 0.15, label: 'im Morgenrot' },
  day: { sky: ['#4f9fdc', '#cde7f7'], tint: '#ffffff', amt: 0, b: 0, sun: 'sun', sy: 0.25, label: 'bei Tag' },
  dusk: { sky: ['#3a3878', '#f08a5d'], tint: '#c76b6b', amt: 0.18, b: -0.08, sun: 'sun', sy: 0.9, label: 'in der Abenddämmerung' },
  night: { sky: ['#0c1332', '#2a3a6c'], tint: '#1b2550', amt: 0.45, b: -0.25, sun: 'moon', sy: 0.22, stars: 1, night: true, label: 'bei Nacht' },
  overcast: { sky: ['#93a0ad', '#d3d9df'], tint: '#8d99a6', amt: 0.2, b: -0.03, clouds: 3, label: 'unter grauem Himmel' },
  storm: { sky: ['#2b313d', '#5a6474'], tint: '#3b4252', amt: 0.32, b: -0.16, wx: 'storm', clouds: 3, label: 'im Gewitter' },
  snow: { sky: ['#b5c4d5', '#eef2f6'], tint: '#dfe7f0', amt: 0.22, b: 0.06, wx: 'snow', clouds: 2, label: 'im Schneetreiben' },
  fog: { sky: ['#c6cbd0', '#e8eaeb'], tint: '#d9dcdf', amt: 0.2, b: 0.02, wx: 'fog', label: 'im Nebel' },
  rain: { sky: ['#6a798b', '#a7b3bf'], tint: '#6f7c8c', amt: 0.26, b: -0.09, wx: 'rain', clouds: 3, label: 'im Regen' },
};
export const TOD_KEYS = Object.keys(TODS);
const TOD_W = {
  pos: { dawn: 1.25, day: 1.4, dusk: 1.15, night: 0.95, overcast: 0.6, storm: 0.25, snow: 0.9, fog: 0.7, rain: 0.4 },
  neu: { dawn: 1, day: 1.15, dusk: 1, night: 1, overcast: 0.95, storm: 0.8, snow: 0.95, fog: 0.95, rain: 0.95 },
  neg: { dawn: 0.75, day: 0.75, dusk: 1, night: 1.1, overcast: 1.15, storm: 1.25, snow: 0.95, fog: 1, rain: 1.2 },
};
const FRAMES = {
  wide: { hz: 0.6, s: 0.86, label: 'Weitwinkel' },
  close: { hz: 0.68, s: 1.22, label: 'nah' },
  low: { hz: 0.75, s: 1.08, label: 'Untersicht' },
  high: { hz: 0.47, s: 0.8, label: 'Aufsicht' },
};
const moodKey = (m) => (m > 0.15 ? 'pos' : m < -0.15 ? 'neg' : 'neu');

/** Motivliste „kategorie:motiv“ (oder „kategorie:*“) → [[kategorie, Motiv], …] */
function candidates(refs) {
  const out = [];
  for (const ref of refs ?? []) {
    const [c, k] = String(ref).split(':');
    if (!MOTIFS[c]) continue;
    if (k === '*') { for (const m of MOTIFS[c]) if (!m.hidden) out.push([c, m]); continue; }
    const m = MOTIFS[c].find((x) => x.k === k);
    if (m && !out.some(([cc, mm]) => cc === c && mm === m)) out.push([c, m]);
  }
  return out;
}

/**
 * Szene planen (billig, ohne Zeichnen): welche Motiv-, Hintergrund-, Paletten- und Tageszeit-Kombination.
 * o: { seed, category, mood −1…1, variant (Neuwurf), motif?, bg?, pal?, tod?, framing? }
 * Bildbezug (newsmatch.js): motifs [„kategorie:motiv“ …] (das erste zählt doppelt), bgs/tods (Vorlieben), cue
 * (Bildzeichen), topic und desc (Thema für Schlüssel und Beschreibung). Mit motifs wechselt ein Neuwurf nur innerhalb
 * der passenden Motive und variiert sonst Hintergrund, Tageszeit, Ausschnitt und Palette.
 */
export function planScene(o = {}) {
  const mk = moodKey(o.mood ?? 0), variant = o.variant ?? 0;
  const cands = o.motifs ? candidates(o.motifs) : [];
  let cat, m, key, r;
  if (cands.length) {
    key = `${o.seed ?? ''}|${o.topic ?? 'bezug'}|${mk}|${variant}`;
    r = rng(key);
    const fix = o.motif ? cands.find(([, x]) => x.k === o.motif) : null;
    [cat, m] = fix ?? r.weighted(cands.map((x, i) => [x, i === 0 ? 2.2 : 1]));
  } else {
    cat = MOTIFS[o.category] ? o.category : 'generic';
    key = `${o.seed ?? ''}|${cat}|${mk}|${variant}`;
    r = rng(key);
    const list = MOTIFS[cat].filter((x) => !x.hidden);
    m = MOTIFS[cat].find((x) => x.k === o.motif);
    if (!m) {
      // Vorlieben je Kategorie (z. B. Firmensitz nach Branche): gewichtete Auswahl
      const pref = o.prefer ? list.filter((x) => o.prefer.includes(x.k)) : [];
      m = pref.length && r.chance(0.6) ? r.pick(pref) : r.pick(list);
    }
  }
  const tw = TOD_W[mk];
  const allowed = m.tods ?? TOD_KEYS;
  const likes = o.tods ? allowed.filter((k) => o.tods.includes(k)) : [];
  const tod = TODS[o.tod] ? o.tod : likes.length && r.chance(0.8) ? r.pick(likes) : r.weighted(allowed.map((k) => [k, tw[k] ?? 1]));
  const bgOk = (o.bgs ?? []).filter((b) => BACKGROUNDS.includes(b));
  let bg = BACKGROUNDS.includes(o.bg) ? o.bg : bgOk.length && r.chance(0.75) ? r.pick(bgOk) : m.bgs && r.chance(0.45) ? r.pick(m.bgs) : r.pick(BACKGROUNDS);
  // Motive mit festem Umfeld (z. B. Zentralbank nur in der Stadt, nicht im Hafen)
  if (m.only && !m.only.includes(bg) && !BACKGROUNDS.includes(o.bg)) bg = m.only[r.int(0, m.only.length - 1)];
  const pal = Number.isInteger(o.pal) ? o.pal % PALETTES.length : r.int(0, PALETTES.length - 1);
  const framing = FRAMES[o.framing] ? o.framing : r.pick(['wide', 'wide', 'close', 'low', 'high']);
  const p = { key, seed: o.seed ?? '', cat, mood: o.mood ?? 0, mk, variant, motif: m.k, tod, bg, pal, framing, w: o.w ?? 320, h: o.h ?? 180, sector: o.sector ?? null };
  if (o.cue && Object.keys(o.cue).length) p.cue = o.cue;
  if (o.topic) p.topic = o.topic;
  if (o.desc) p.desc = o.desc;
  return p;
}

/** Bildzeichen in Worten (für die Bildbeschreibung) */
export function cueLabel(q) {
  if (!q) return '';
  const a = [];
  if (q.ticker) a.push(`Logo und Kürzel ${q.ticker}`);
  if (q.portrait) a.push('Porträt auf der Leinwand');
  if (q.arrow) a.push(`${q.tag === '%' ? 'Prozentzeichen mit ' : ''}Pfeil nach ${q.arrow === 'up' ? 'oben' : 'unten'}${q.tag && q.tag !== '%' && q.tag !== q.ticker ? ` (${q.tag})` : ''}`);
  if (q.slogan) a.push(`Transparent „${q.slogan}“`);
  return a.length ? `, ${a.join(', ')}` : '';
}
/** kurze deutsche Bildbeschreibung zu einem Plan */
export function sceneLabel(p) {
  const m = MOTIFS[p.cat].find((x) => x.k === p.motif);
  const topic = p.desc && !m.label.startsWith(p.desc) ? `${p.desc} – ` : '';
  return `Illustration: ${topic}${m.label} ${BG_LABEL[p.bg]}, ${TODS[p.tod].label}${cueLabel(p.cue)}`;
}

/** Farben der Szene nach Palette, Tageszeit und Stimmung */
function grade(pal, T, mood) {
  const warm = mood > 0.15 ? Math.min(0.14, mood * 0.14) : 0, cold = mood < -0.15 ? Math.min(0.22, -mood * 0.22) : 0;
  const gr = (hex) => {
    let x = mix(hex, T.tint, T.amt);
    x = T.b >= 0 ? lighten(x, T.b) : darken(x, -T.b);
    if (warm) x = lighten(mix(x, '#ffc46b', warm), warm * 0.25);
    if (cold) x = desat(mix(x, '#2d3a5a', cold * 0.6), cold);
    return x;
  };
  const skyA = gr(mix(T.sky[0], pal.a3, T.night ? 0.08 : 0.16)), skyB = gr(mix(T.sky[1], pal.far, T.night ? 0.1 : 0.22));
  const P = {
    skyA, skyB, haze: skyB,
    a1: gr(pal.a1), a2: gr(pal.a2), a3: gr(pal.a3), lt: gr(pal.lt), dk: gr(pal.dk),
    far: mix(gr(pal.far), skyB, 0.5), mid: mix(gr(pal.mid), skyB, 0.22), ground: gr(pal.ground),
    water: mix(gr(pal.a3), skyA, 0.4), leaf: gr(mix(pal.ground, '#3d7a40', 0.35)),
    lamp: mix('#ffd27a', '#ffffff', 0.1), glow: '#ffd27a',
    sun: T.sky === TODS.dusk.sky ? '#ff9a5a' : T.sky === TODS.dawn.sky ? '#ffc07a' : '#fff0b0',
    rain: '#d4deea', fog: gr('#e9ecef'),
  };
  P.sunCore = lighten(P.sun, 0.45);
  P.win = T.night ? mix('#283152', P.dk, 0.3) : mix(skyA, P.lt, 0.45);
  P.winOff = mix('#283152', P.dk, 0.4);
  P.winCar = mix(skyA, P.dk, 0.35);
  P.cloud = T.night ? mix('#3a4570', skyA, 0.3) : T.wx === 'storm' ? '#59636f' : T.wx === 'rain' ? '#8b97a5' : mix('#ffffff', skyB, 0.25);
  if (T.sky === TODS.dusk.sky || T.sky === TODS.dawn.sky) P.cloud = mix(P.cloud, P.sun, 0.35);
  P.cloudSh = mix(darken(P.cloud, T.night ? 0.15 : 0.1), skyA, 0.35);
  // Licht: Farbe der Glanzkanten, der Schatten und des Horizontleuchtens nach Tageszeit
  const HL = { dawn: '#ffd8b0', day: '#fff4d6', dusk: '#ffb58a', night: '#a9bcff' };
  const tk = T.k;
  P.hl = HL[tk] ?? '#f3f6fa';
  P.shc = mix(P.dk, T.night ? '#0a1030' : '#1f2448', 0.55);
  P.horizon = tk === 'dusk' ? mix(skyB, '#ffb070', 0.55) : tk === 'dawn' ? mix(skyB, '#ffd2a0', 0.5) : tk === 'night' ? mix(skyB, '#5a6aa8', 0.4) : lighten(skyB, 0.3);
  P.smoke = mix(P.lt, skyB, 0.55);
  P.sil = mix(P.dk, skyB, 0.12);
  return P;
}

const URBAN = new Set(['skyline', 'altstadt', 'vorstadt', 'bankenviertel', 'hafen', 'industrie', 'bucht', 'werft', 'kanal', 'promenade']);
const COAST = new Set(['kueste', 'duenen', 'hafen', 'bucht', 'seewald', 'werft', 'kanal', 'promenade']);

/** Requisiten im Mittelgrund passend zum Hintergrund */
function props(c, yb, avoid) {
  let s = '';
  const k = c.r.int(1, 4);
  const urban = URBAN.has(c.bg), coast = COAST.has(c.bg);
  for (let i = 0; i < k; i++) {
    let x = c.r() * c.W;
    if (Math.abs(x - avoid[0]) < avoid[1]) x = (x + avoid[1] * 2) % c.W;
    const sc = c.H * c.r.range(0.12, 0.22) * (yb - c.hz + 20) / (c.H - c.hz + 20);
    const pick = urban ? c.r.pick(['lamp', 'tree', 'bench', 'bollard', 'kiosk', 'car', 'hedge', 'tree'])
      : coast ? c.r.pick(['buoy', 'rock', 'tree', 'signpost', 'bollard', 'lamp'])
        : c.r.pick(['tree', 'tree', 'fence', 'pylon', 'haybale', 'rock', 'signpost', 'turbine', 'hedge']);
    if (pick === 'lamp') s += lamp(c, x, yb, sc * 1.3);
    else if (pick === 'tree') s += tree(c, x, yb, sc * 1.4, c.T.k === 'snow' ? 'pine' : undefined);
    else if (pick === 'bench') s += bench(c, x, yb, sc * 0.6);
    else if (pick === 'bollard') s += bollard(c, x, yb, sc * 0.3) + bollard(c, x + sc * 0.4, yb, sc * 0.3);
    else if (pick === 'kiosk') s += kiosk(c, x, yb, sc * 0.7);
    else if (pick === 'car') s += car(c, x, yb, sc * 1.1, undefined, c.r.sign());
    else if (pick === 'hedge') s += hedge(c, x, yb, sc * 1.4, sc * 0.3);
    else if (pick === 'buoy') s += buoy(c, x, yb, sc * 0.4);
    else if (pick === 'rock') s += rock(c, x, yb, sc * 0.6);
    else if (pick === 'signpost') s += signpost(c, x, yb, sc * 0.8);
    else if (pick === 'fence') s += fence(c, x, x + sc * 2, yb, sc * 0.3);
    else if (pick === 'pylon') s += pylon(c, x, yb, sc * 2);
    else if (pick === 'haybale') s += haybale(c, x, yb, sc * 0.2) + haybale(c, x + sc * 0.5, yb, sc * 0.2);
    else if (pick === 'turbine') s += turbine(c, x, yb, sc * 2);
  }
  return s;
}

/** Innenraum: Wand mit Fenstern (Landschaft scheint durch), Lichtbahnen auf dem Boden, Sockelleiste, glänzender
 * Boden mit Spiegelung der Fenster; nachts warm beleuchtet */
function room(c, floorY) {
  const P = c.P, W = c.W, H = c.H;
  let wallC = mix(mix(P.lt, P.mid, 0.35), P.a3, c.r.range(0, 0.3));
  if (c.T.night) wallC = mix(wallC, P.lamp, 0.12);
  const k = c.r.int(1, 3), ww = W * c.r.range(0.12, 0.2), wy = H * c.r.range(0.08, 0.16), wh = Math.max(H * 0.15, floorY - wy - H * c.r.range(0.18, 0.3));
  let holes = '', frames = '', beams = '', refl = '', sills = '';
  const lit = !c.T.night && !c.T.wx, dx = -c.lx * W * 0.08;
  for (let i = 0; i < k; i++) {
    const x = (W * (i + 0.5)) / k - ww / 2 + c.r.range(-W * 0.05, W * 0.05);
    holes += `M${n(x)} ${n(wy)}v${n(wh)}h${n(ww)}v${n(-wh)}z`;
    frames += `M${n(x)} ${n(wy)}h${n(ww)}v${n(wh)}h${n(-ww)}zM${n(x + ww / 2)} ${n(wy)}v${n(wh)}M${n(x)} ${n(wy + wh * 0.45)}h${n(ww)}`;
    sills += `M${n(x - 2)} ${n(wy + wh)}h${n(ww + 4)}v1.6h${n(-ww - 4)}z`;
    // Lichtbahn vom Fenster schräg auf den Boden, Spiegelung des Fensters im Boden
    beams += `M${n(x)} ${n(floorY)}h${n(ww)}l${n(dx * 2.2 + ww * 0.3)} ${n(H - floorY)}h${n(-ww * 1.6)}z`;
    refl += `M${n(x)} ${n(floorY + 1)}h${n(ww)}v${n((H - floorY) * 0.55)}h${n(-ww)}z`;
  }
  const floorC = c.r.pick([mix('#a8794f', P.a2, 0.25), mix(P.mid, P.dk, 0.35), mix(P.lt, P.dk, 0.25)]);
  let d = '';
  for (let i = -8; i <= 8; i++) d += `M${n(W / 2 + i * W * 0.07)} ${n(floorY)}L${n(W / 2 + i * W * 0.3)} ${n(H)}`;
  const wallF = lin(c, [[0, darken(wallC, 0.12)], [0.35, wallC], [1, lighten(wallC, 0.08)]]);
  return `<path d="M0 0H${W}V${n(floorY)}H0z${holes}" fill="${wallF}" fill-rule="evenodd"/>`
    + rect(0, 0, W, floorY, lin(c, [[0, P.shc, 0.3], [0.5, P.shc, 0], [1, P.shc, 0.25]], c.lx < 0 ? { x2: 1, y2: 0 } : { x1: 1, x2: 0, y2: 0 }))
    + path(frames, 'none', ` stroke="${darken(wallC, 0.35)}" stroke-width="2"`) + path(sills, lighten(wallC, 0.25))
    + rect(0, 0, W, H * 0.035, darken(wallC, 0.25), op(0.6)) + rect(0, H * 0.035, W, 0.8, lighten(wallC, 0.3), op(0.5))
    // Wandvertäfelung im unteren Drittel mit Profilleiste, Lisenen in gleichmäßigen Abständen
    + rect(0, floorY - H * 0.2, W, H * 0.15, darken(wallC, 0.07)) + rect(0, floorY - H * 0.2, W, 1, lighten(wallC, 0.25), op(0.8)) + rect(0, floorY - H * 0.2 + 1, W, 0.6, darken(wallC, 0.3), op(0.5))
    + path(Array.from({ length: 9 }, (_, i) => `M${n((W * (i + 0.5)) / 9)} ${n(floorY - H * 0.18)}v${n(H * 0.12)}`).join(''), 'none', ` stroke="${darken(wallC, 0.2)}" stroke-width="0.6"${op(0.6)}`)
    + rect(0, floorY - H * 0.05, W, H * 0.05, darken(wallC, 0.15)) + rect(0, floorY - H * 0.05, W, 0.8, lighten(wallC, 0.35), op(0.7))
    + rect(0, floorY, W, H - floorY, lin(c, [[0, darken(floorC, 0.18)], [1, lighten(floorC, 0.06)]]))
    + path(d, 'none', ` stroke="${darken(floorC, 0.25)}" stroke-width="0.6"${op(0.5)}`)
    + path(refl, lin(c, [[0, P.skyB, c.T.night ? 0.12 : 0.3], [1, P.skyB, 0]]))
    + (lit ? path(beams, lin(c, [[0, P.hl, 0.35], [1, P.hl, 0.05]])) : '')
    + rect(0, floorY, W, 3, P.shc, op(0.25))
    + (c.T.night ? rect(0, 0, W, floorY, rad(c, [[0, P.lamp, 0.3], [1, P.lamp, 0]], { cy: 0, r: 0.8 })) : '') + decor(c, floorY);
}
/** Raumschmuck: Pflanze, Hängeleuchten, Bilderrahmen */
function decor(c, floorY) {
  const P = c.P, W = c.W, H = c.H;
  let s = '';
  if (c.r.chance(0.55)) {
    const x = c.r.chance(0.5) ? W * c.r.range(0.03, 0.1) : W * c.r.range(0.9, 0.97), h = H * 0.16;
    s += path(`M${n(x - h * 0.18)} ${n(floorY)}l${n(h * 0.05)} ${n(-h * 0.3)}h${n(h * 0.26)}l${n(h * 0.05)} ${n(h * 0.3)}z`, c.r.pick([P.a1, P.a3, P.lt]));
    for (let i = 0; i < 6; i++) { const a = -150 + i * 24, lx = x + Math.cos((a * Math.PI) / 180) * h * 0.4, ly = floorY - h * 0.3 + Math.sin((a * Math.PI) / 180) * h * 0.55; s += ell((x + lx) / 2, (floorY - h * 0.3 + ly) / 2, h * 0.07, h * 0.3, darken(P.leaf, 0.1 * (i % 2)), ` transform="rotate(${n(a + 90)} ${n((x + lx) / 2)} ${n((floorY - h * 0.3 + ly) / 2)})"`); }
  }
  if (c.r.chance(0.4)) for (let i = 0; i < 3; i++) { const x = (W * (i + 0.5)) / 3, y = H * c.r.range(0.06, 0.12); s += path(`M${n(x)} 0V${n(y)}`, 'none', ` stroke="${P.dk}" stroke-width="0.6"`) + path(`M${n(x - 6)} ${n(y + 4)}a6 5 0 0 1 12 0z`, P.dk) + glow(c, x, y + 6, c.T.night ? 22 : 12, c.T.night ? 1 : 0.6) + ell(x, y + 4.3, 4, 1, P.lamp); }
  return s;
}

/** Vordergrund: Gras, Blumen, Pfützen, Zweig am Rand, Bordstein */
function foreground(c) {
  let s = '';
  const urban = URBAN.has(c.bg);
  if (c.T.wx === 'rain' || c.T.wx === 'storm') s += puddles(c, c.H * 0.86, c.r.int(1, 3));
  if (!urban && c.T.k !== 'snow') s += grass(c, 0, c.W, c.H + 1, c.H * 0.06, undefined, c.r.int(6, 16));
  if (!urban && c.mood > 0 && c.T.k !== 'snow' && c.r.chance(0.5)) s += flowers(c, 0, c.W, c.H - 2, c.r.int(5, 12));
  if (urban && c.r.chance(0.5)) s += rect(0, c.H - c.H * 0.035, c.W, c.H * 0.035, darken(c.P.lt, 0.3)) + rect(0, c.H - c.H * 0.035, c.W, 0.8, lighten(c.P.lt, 0.2), op(0.6));
  if (c.r.chance(0.18)) s += branch(c, c.r.sign());
  return s;
}

/** feine Körnung (zwei versetzte Punktmuster, wirkt wie Druck auf Papier) */
const grain = (c) => once(c, 'gr', () => pattern(c, 7, 7, '<path d="M1 1h.7v.7H1zM4.5 3h.6v.6h-.6zM2.5 5.5h.6v.6h-.6z" fill="#fff" fill-opacity=".22"/><path d="M5.5 .5h.6v.6h-.6zM3 2.5h.6v.6H3zM.5 4h.6v.6H.5zM6 5h.6v.6H6z" fill="#000" fill-opacity=".14"/>'));

/** Szene zeichnen (SVG-Zeichenkette); Plan aus planScene oder Optionen wie dort */
export function renderScene(p, o = {}) {
  // jedes Format in seiner echten Größe zeichnen: große Bilder (Lesemodus, Titelseite) bekommen so mehr Fenster,
  // Menschen und feinere Linien statt eines hochskalierten Vorschaubilds
  const k = 1;
  const W = Math.round(p.w / k), H = Math.round(p.h / k), T = { ...TODS[p.tod], k: p.tod }, F = FRAMES[p.framing];
  const r = rng(`${p.key}|draw`);
  const pal = PALETTES[p.pal];
  const c = { r, W, H, T, defs: [], k: 0, mood: p.mood, bg: p.bg, cat: p.cat, sector: p.sector, cue: p.cue ?? null, lite: o.lite ?? 0, fx: o.fx ? [] : null };
  c.hz = Math.round(H * (F.hz + r.range(-0.04, 0.04)));
  c.lx = r.sign();
  c.wind = r.range(-1, 1);
  c.sunX = W * (c.lx < 0 ? r.range(0.08, 0.4) : r.range(0.6, 0.92));
  c.sunY = c.hz * (T.sy ?? 0.3) * r.range(0.85, 1.05);
  c.P = grade(pal, T, p.mood);
  c.crowdCols = [c.P.a1, c.P.a3, c.P.dk, mix(c.P.a2, c.P.dk, 0.4), mix(c.P.mid, c.P.dk, 0.45), mix(c.P.a1, c.P.dk, 0.5), mix(c.P.lt, c.P.dk, 0.55)];
  const m = MOTIFS[p.cat].find((x) => x.k === p.motif);
  // Hauptmotiv: Lage nach Drittelregel, Größe nach Bildausschnitt
  const mx = W * (m.center ? r.range(0.42, 0.58) : r.pick([0.32, 0.5, 0.66]) + r.range(-0.05, 0.05));
  const my = c.hz + (H - c.hz) * (m.base ?? r.range(0.62, 0.82));
  const ms = H * 0.5 * F.s * r.range(0.9, 1.1);
  // Stromausfall (Motive mit dark): Stadt ohne Licht
  c.blackout = !!m.dark?.(p);
  const sky = skyLayer(c);
  // Stadt in der Ferne (Luftperspektive) hinter Straßen, Kais und Werkshöfen
  const far = !m.room && GROUND[p.bg] && GROUND[p.bg] !== 'path' && GROUND[p.bg] !== 'sand' && !['skyline', 'bankenviertel', 'altstadt', 'kanal'].includes(p.bg) ? cityFar(c) : '';
  c.street = !m.room && m.ground !== false && ['street', 'yard', 'quay'].includes(GROUND[p.bg]);
  const bg = background(c, p.bg);
  bg.svg = far + bg.svg;
  // Luftperspektive: Dunst über dem Horizont lässt die fernen Schichten zurücktreten
  if (!m.room) {
    const y0 = c.hz - H * 0.38, y1 = c.hz + H * 0.08;
    bg.svg += rect(0, y0, W, y1 - y0, lin(c, [[0, c.P.horizon, 0], [0.82, c.P.horizon, T.night ? 0.22 : T.wx === 'fog' ? 0.2 : 0.32], [1, c.P.horizon, 0]]));
  }
  // Boden der Außenszene (Straße, Kai, Feldweg …) und gestaffelter Nebel; Requisiten stehen auf den Gehwegen
  const gk = GROUND[p.bg], paved = gk === 'street' || gk === 'yard';
  const floor = m.room ? '' : fogDepth(c, my) + stage(c, m, mx, my);
  const gy = c.gy ?? c.hz;
  const mid = m.room ? '' : props(c, paved && m.ground !== false && my - gy >= 16 ? gy + (my - gy) * (r.chance(0.5) ? 0.11 : 0.56) : c.hz + (my - c.hz) * r.range(0.25, 0.6), [mx, ms * 0.9]);
  const inner = m.room ? weatherLayer(c) + room(c, my - ms * r.range(0.05, 0.25)) : '';
  let motif = m.f(c, { x: mx, y: my, s: ms, w: W });
  // weicher Schlagschatten unter dem Hauptmotiv; auf nassem Boden (Regen, nachts in der Stadt) eine Spiegelung
  if (!m.room) {
    const wet = c.T.wx === 'rain' || c.T.wx === 'storm' || (c.T.night && URBAN.has(c.bg) && r.chance(0.5));
    if (wet && my < H - 4 && m.reflect !== false) {
      const id = `§${(c.k++).toString(36)}`, cl = `§${(c.k++).toString(36)}`;
      c.defs.push(`<clipPath id="${cl}"><rect x="0" y="${n(my)}" width="${W}" height="${n(H - my)}"/></clipPath>`);
      // Schrift und Logos nicht spiegeln: sie liegen über der gespiegelten Gruppe
      let over = '';
      motif = motif.replace(/<text[^>]*>[^<]*<\/text>|<svg [^>]*>[\s\S]*?<\/svg>/g, (t) => { over += t; return ''; });
      motif = `<g id="${id}">${motif}</g>${over}<g clip-path="url(#${cl})" opacity="0.22"><use href="#${id}" transform="matrix(1 0 0 -1 0 ${n(2 * my)})"/></g>`
        + rect(0, my, W, H - my, lin(c, [[0, c.P.ground, 0.15], [0.5, c.P.ground, 0.75], [1, c.P.ground, 0.9]]));
    } else motif = castShadow(c, mx, my, ms * 1.1) + motif;
  }
  // Menschen: einige Passanten, je nach Motiv mehr oder keine
  let ppl = '';
  const pn = m.people ?? r.int(0, 3);
  if (pn > 0) {
    const ph = H * 0.13 * F.s, side = r.chance(0.5) ? [W * 0.02, mx - ms * 0.55] : [mx + ms * 0.55, W * 0.98];
    if (side[1] - side[0] > ph) ppl = crowd(c, side[0], side[1], Math.min(H - 2, my + (H - my) * r.range(0.2, 0.7)), ph, pn, { pose: c.T.wx === 'rain' || c.T.wx === 'storm' ? () => (r.chance(0.6) ? 'umbrella' : 'walk') : undefined });
  }
  // Bildzeichen: Firmenschild (wenn das Motiv kein Logo trägt), Transparent mit Losung, Kursabzeichen
  const q = p.cue;
  let mark = '', top = '';
  if (q) {
    const cr = r.fork('cue');
    const cc = { ...c, r: cr };
    if (q.ticker && q.logo && !c.logoDone && !m.room) {
      const sx = mx < W / 2 ? Math.min(W * 0.9, mx + ms * 1.25) : Math.max(W * 0.1, mx - ms * 1.25);
      mark += firmSign(cc, sx, Math.min(H - 3, my + (H - my) * 0.55), H * 0.2);
    }
    // Transparent über der vorderen Reihe, von zwei Menschen getragen (nicht über die ganze Bildbreite)
    if (q.slogan) { const bw = Math.min(W * 0.4, ms * cr.range(1, 1.25)); mark += banner(cc, Math.max(W * 0.06, mx - bw), Math.min(W * 0.94, mx + bw), Math.min(H * 0.8, my - ms * 0.38), q.slogan); }
    if (q.arrow) top += badge(cc);
    c.k = cc.k;
    if (cc.once) c.once = cc.once;
    if (cc.defMap) c.defMap = cc.defMap;
  }
  const fg = m.room ? '' : foreground(c) + frame(c, m, mx, ms);
  const wx = m.room ? '' : weatherLayer(c);
  // Licht und Farbstimmung: Sonnenschein mit Lichthof, Schatten auf der sonnenabgewandten Seite, dunklerer
  // Vordergrund (Tiefe), warmes Licht bei guten, kühle Abdunklung bei schlechten Nachrichten, Vignette, Körnung
  let grad = '';
  const sunny = T.sun === 'sun' && !T.wx && T.k !== 'overcast', low = T.k === 'dusk' || T.k === 'dawn';
  const bloom = (sunny ? (low ? 0.34 : 0.16) : 0) + (p.mood > 0.15 && !T.night ? 0.18 : 0);
  if (bloom) grad += rect(0, 0, W, H, rad(c, [[0, c.P.sun, bloom], [0.45, c.P.sun, bloom * 0.3], [1, c.P.sun, 0]], { cx: c.sunX / W, cy: c.sunY / H, r: 0.95 }));
  const side = [[0, c.P.shc, 0], [0.45, c.P.shc, 0], [1, c.P.shc, T.night ? 0.12 : sunny ? 0.2 : 0.1]];
  // im Nebel nur wenig Lenkung durch Licht: die Szene selbst soll das Bild prägen
  if (T.wx !== 'fog') grad += rect(0, 0, W, H, c.lx < 0 ? lin(c, side, { x2: 1, y2: 0 }) : lin(c, side, { x1: 1, x2: 0, y2: 0 }));
  grad += rect(0, c.hz, W, H - c.hz, lin(c, [[0, c.P.shc, 0], [1, c.P.shc, T.night ? 0.3 : T.wx === 'fog' ? 0.1 : 0.22]]));
  if (p.mood < -0.15) grad += rect(0, 0, W, H, lin(c, [[0, '#1c2440', 0.28], [0.6, '#1c2440', 0.05], [1, '#1c2440', 0.18]]));
  grad += rect(0, 0, W, H, rad(c, [[0.5, c.P.shc, 0], [1, c.P.shc, T.night ? 0.5 : 0.34]], { r: 0.72 }));
  grad += rect(0, 0, W, H, grain(c), op(T.night ? 0.5 : 0.7));
  const label = o.label === false ? ' aria-hidden="true" focusable="false"' : ` role="img" aria-label="${(o.label ?? sceneLabel(p)).replace(/"/g, '&quot;')}"`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"${label}><defs>${c.defs.join('')}</defs>${sky}${bg.svg}${floor}${mid}${inner}${motif}${ppl}${mark}${fg}${wx}${grad}${top}</svg>`;
  // Größenbudget: wird ein Bild mit Stadt im Hintergrund zu groß, zeichnet die Stadt sparsamer (eigener Zufallszweig,
  // der Rest des Bildes bleibt gleich)
  if (svg.length > (W > 320 ? 61_000 : 34_000) && c.cityN && c.lite < 2) return renderScene(p, { ...o, lite: c.lite + 1 });
  // Merkdaten für die Animationsebene (parts/weatherfx.js): Lage von Horizont, Sonne, Wind, Farben und Ankerpunkten
  if (o.fx) {
    const P = c.P;
    Object.assign(o.fx, { seed: p.key, W, H, hz: c.hz, wind: c.wind, lx: c.lx, sunX: c.sunX, sunY: c.sunY, tod: p.tod, wx: T.wx ?? null, night: !!T.night,
      room: !!m.room, bg: p.bg, mood: p.mood, hooks: c.fx,
      P: { cloud: P.cloud, cloudSh: P.cloudSh, fog: P.fog, sun: P.sun, sunCore: P.sunCore, lamp: P.lamp, winOff: P.winOff, smoke: P.smoke } });
  }
  return o.idp === '§' ? svg : svg.replaceAll('§', o.idp ?? `w${p.pal.toString(36)}${(r() * 1e8 | 0).toString(36)}`);
}

/**
 * Nur das Hauptmotiv (und die Bildzeichen) im alten 2D-Stil zeichnen, für den Renderer der Stufe 3 (art/v3/), der das
 * Motiv in seine eigene Kulisse setzt. Koordinaten im Format des Plans (320 × 180); die Stufe 3 skaliert die Gruppe.
 * o: { hz, lx, wind, sunX, sunY, x, y, s, idp, sign: { x, yb, h }?, slogan: { x1, x2, y }? }
 * Liefert { svg, defs, sign, slogan, badge, hooks } – Kennungen mit dem Präfix o.idp, Merkdaten in Plan-Koordinaten.
 */
export function legacyMotif(p, o) {
  const W = p.w ?? 320, H = p.h ?? 180, T = { ...TODS[p.tod], k: p.tod };
  const r = rng(`${p.key}|v3motiv`);
  const pal = PALETTES[p.pal];
  const c = { r, W, H, T, defs: [], k: 0, mood: p.mood, bg: p.bg, cat: p.cat, sector: p.sector, cue: p.cue ?? null, lite: 0, fx: [] };
  Object.assign(c, { hz: o.hz, lx: o.lx, wind: o.wind, sunX: o.sunX, sunY: o.sunY, street: true });
  c.P = grade(pal, T, p.mood);
  c.crowdCols = [c.P.a1, c.P.a3, c.P.dk, mix(c.P.a2, c.P.dk, 0.4), mix(c.P.mid, c.P.dk, 0.45), mix(c.P.a1, c.P.dk, 0.5), mix(c.P.lt, c.P.dk, 0.55)];
  const m = MOTIFS[p.cat].find((x) => x.k === p.motif);
  c.blackout = !!m.dark?.(p);
  // o.motif === false: nur die Bildzeichen (Stufe 3 zeichnet das Motiv selbst als 3D-Objekt)
  const out = { svg: o.motif === false ? '' : m.f(c, { x: o.x, y: o.y, s: o.s, w: W }), sign: '', slogan: '', badge: '' };
  const q = p.cue;
  if (q) {
    const cc = { ...c, r: r.fork('cue') };
    if (q.ticker && q.logo && !c.logoDone && o.sign) out.sign = firmSign(cc, o.sign.x, o.sign.yb, o.sign.h);
    if (q.slogan && o.slogan) out.slogan = banner(cc, o.slogan.x1, o.slogan.x2, o.slogan.y, q.slogan);
    if (q.arrow) out.badge = badge(cc);
    c.k = cc.k;
  }
  const idp = o.idp ?? 'lm';
  const fix = (t) => t.replaceAll('§', idp);
  return { svg: fix(out.svg), sign: fix(out.sign), slogan: fix(out.slogan), badge: fix(out.badge), defs: fix(c.defs.join('')), hooks: c.fx };
}

/**
 * Szene in einem Schritt: scene({ seed, category, mood, w, h, variant?, motif?, bg?, pal?, tod?, framing?, idp?, label? })
 * → SVG-Zeichenkette (role="img", aria-label auf Deutsch).
 */
export function scene(o = {}) { return renderScene(planScene(o), o); }

export { CATEGORIES, CAT_LABEL };
