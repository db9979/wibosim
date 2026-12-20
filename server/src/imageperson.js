// Bildmodell, Stufe 5: Porträtfotos erfundener Figuren (Art „Personen“, Schalter bildPersonen). Teil des Bilddienstes
// (imagegen.js ruft hier: Abgleich im Takt des Nachholens, Ausführung der Aufträge, Galerie, Verwerfen, Pflege).
//
// Wer: feste Figuren – Schlüsselpersonen der Spielerfirmen (zuerst) und ihre Bewerber, Vorstandschefs der Computerfirmen,
// Regierungschef/in und Kabinett, Redner der Debatten und der Regierungserklärung, Spitzenkandidaten – und Bürger
// (Stimmen aus dem Volk zum letzten Gesetz, Reportage des Stimmungsberichts, Gesichter der Bevölkerungsgruppen). Spieler
// behalten ihren Avatar: Spielernamen kommen nie auf die Liste.
// Was: je Person drei Fotos derselben Person: ernst (zuerst, POST <url>/images/generations), daraus freundlich und besorgt
// (POST <url>/images/edits, multipart mit dem gespeicherten JPEG). Kann der Dienst nicht bearbeiten (404, 405, 501 oder
// ein anderer 4xx außer 401/403/429), merkt sich der Dienst das 24 Stunden und alle Stimmungen zeigen das ernste Foto –
// nie ein zweites, unabhängiges Foto (das wäre eine andere Person).
// Beschreibung aus portraitTraits desselben Startwerts wie im Spiel (Geschlecht, Alter, Hautton, Frisur und Haarfarbe,
// Brille, Bart, Kleidung nach Rolle, Schmuck) – nur feste englische Wörterbücher, nie Name oder Spielbegriff; Pressefoto,
// Kopf und Schultern, Tageslicht, unscharfer Hintergrund zur Rolle, keine Schrift, kein Logo, kein Namensschild, keine Flagge.
// Kennung (ref in genimages): 'person|<Startwert>|<ernst|freundlich|besorgt>'. Browser: Karte personId(Startwert) →
// {ernst, freundlich?, besorgt?} (GET /api/personimg, Rundruf {type: 'personImg', id, img}). Siehe docs/BILDMODELL.md.
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { inspectImage } from './images.js';
import { realHit } from './imageprompt.js';
import { KEY_ROLES } from './firmrules.js';
import { portraitTraits, groupTraits } from '../public/js/art/people.js';
import { personId, PERSON_EXPR } from '../public/js/art/personphoto.js';

const require = createRequire(import.meta.url);
let Resvg = null, jpeg = null;

const HOUR = 3_600_000, DAY = 86_400_000;
export const PERSON_W = 512, PERSON_SIZE = '1024x1024', PERSON_Q = 85;
const MAX_IN = 12 * 1024 * 1024, MAX_BODY = 20 * 1024 * 1024, MAX_SIDE = 4096, MIN_SIDE = 64;
/** Bearbeiten nicht unterstützt: so lange keine Ausdrücke bestellen */
export const EDIT_OFF_MS = 24 * HOUR;
/** so viele Serverfehler beim Bearbeiten nacheinander (ohne Erfolg dazwischen) gelten als „kann nicht bearbeiten“ */
export const EDIT_FAILS_MAX = 3;
/** Fotos von Personen, die nicht mehr im Spiel sind, nach so langer Zeit ohne Nutzung löschen */
export const PERSON_GONE_MS = 30 * DAY;
const RESERVE = 0.25;               // wie BACKFILL_RESERVE in imagegen.js: ein Viertel des Stundenbudgets bleibt für neue Meldungen
const RETRY_MS = 6 * HOUR;          // Pause nach Fehler oder Ablehnung durch das Prüfmodell
export const EXPR_LABEL = { ernst: 'ernst', freundlich: 'freundlich', besorgt: 'besorgt' };
export { PERSON_EXPR, personId };

const fail = (msg, kind = 'fehler', extra = {}) => Object.assign(new Error(msg), { genKind: kind }, extra);

// ---------------------------------------------------------------- Kennung
export const personRef = (seed, expr = 'ernst') => `person|${seed}|${expr}`;
/** 'person|<Startwert>|<Ausdruck>' → {seed, expr} oder null (der Startwert darf selbst | enthalten) */
export function personParse(ref) {
  const s = String(ref ?? '');
  if (!s.startsWith('person|')) return null;
  const i = s.lastIndexOf('|');
  const expr = s.slice(i + 1), seed = s.slice(7, i);
  return i > 6 && seed && PERSON_EXPR.includes(expr) ? { seed, expr } : null;
}

// ---------------------------------------------------------------- Wer
const GROUP_ROLE = { arbeit: 'arbeit', rente: 'rente', unter: 'unter', jung: 'jung', land: 'land' };   // wie crowd.js moodFaces
const GROUP_DE = { arbeit: 'Beschäftigte', rente: 'Rentner/innen', unter: 'Selbstständige', jung: 'Junge Leute', land: 'Landbevölkerung' };
const str = (x) => (typeof x === 'string' ? x.trim() : '');
/**
 * Alle Figuren mit Porträt im Spiel, in der Reihenfolge des Bestellens: Schlüsselpersonen der Spielerfirmen, Bewerber,
 * Vorstandschefs der Computerfirmen, Regierung, Redner, Spitzenkandidaten, dann Bürger. Je Startwert einmal (der erste
 * gewinnt). Startwert, Name und Rolle genau wie im Spiel (pplPic/moodFaces), sonst passen Foto und Zeichnung nicht.
 * → [{seed, name, role, player, kind: 'fest'|'buerger', title, traits}]
 */
export function personsOf(g) {
  const out = [], seen = new Set();
  const playerNames = new Set();
  try { for (const p of g.players?.values?.() ?? []) if (p?.name) playerNames.add(String(p.name)); } catch { /* egal */ }
  const add = (o) => {
    const seed = str(o.seed ?? o.name);
    if (!seed || seen.has(seed) || (o.name && playerNames.has(o.name))) return;
    seen.add(seed);
    let traits;
    try { traits = o.traits ?? portraitTraits({ seed, role: o.role, name: o.name || undefined }); } catch { return; }
    out.push({ seed, name: o.name ?? '', role: o.role ?? 'buerger', player: !!o.player, kind: o.kind ?? 'fest', title: o.title ?? o.name ?? seed, traits });
  };
  const safe = (fn) => { try { fn(); } catch (e) { console.warn('[bildmodell]', e.message); } };
  const firms = (g.firm?.list ?? []).filter((f) => f && f.status !== 'closed');
  // Schlüsselpersonen der Spielerfirmen (Organigramm: pplPic(k.name, {role}))
  safe(() => { for (const f of firms) for (const k of f.keys ?? []) if (str(k?.name)) add({ name: k.name, role: k.role, player: true, title: `${KEY_ROLES[k.role]?.title ?? 'Vorstand'} ${k.name} (${f.name ?? f.symbol})` }); });
  // Bewerber (firmdepth.js: pplPic(c.name, {role: c.role}))
  safe(() => { for (const f of firms) for (const c of f.cands?.list ?? []) if (str(c?.name) && !c.hired) add({ name: c.name, role: c.role, title: `Bewerbung ${KEY_ROLES[c.role]?.title ?? ''}: ${c.name} (${f.name ?? f.symbol})` }); });
  // Vorstandschefs der Computerfirmen (npcstrat.js stratHtml: pplPic(ceo.name, {role: 'ceo'}))
  safe(() => {
    for (const s of g.stocks?.values?.() ?? []) {
      if (s?.kind !== 'stock' || s.delisted || s.firm || !str(s.strat?.ceo?.name)) continue;
      add({ name: s.strat.ceo.name, role: 'ceo', title: `Vorstandschef/in ${s.strat.ceo.name} (${s.name ?? s.symbol})` });
    }
  });
  // Regierung (politics.js: Regierungschef/in und Kabinett, role 'minister'; Spieler mit Avatar ausgenommen)
  safe(() => {
    const gov = g.gov, c = gov?.coalition;
    if (c && str(c.head) && !c.headPid) add({ name: c.head, role: 'minister', title: `Regierungschef/in ${c.head}` });
    for (const m of gov?.ministers ?? []) if (!m?.pid && str(m?.name)) add({ name: m.name, role: 'minister', title: `Minister/in ${m.name}` });
    // Regierungserklärung, Debatten, Wahlkampf (stage.js speechHtml/pledgesHtml, role 'politik')
    const decl = c?.declaration;
    if (str(decl?.name)) add({ name: decl.name, role: 'politik', title: `${decl.role ?? 'Regierung'}: ${decl.name}` });
    for (const e of g.pol?.pipeline ?? []) for (const sp of [e?.debate?.pro, e?.debate?.contra, ...(e?.debate?.more ?? [])]) if (str(sp?.name)) add({ name: sp.name, role: 'politik', title: `${sp.role ?? 'Fraktion'}: ${sp.name}` });
    for (const pl of Object.values(gov?.election?.pledges ?? {})) if (str(pl?.name)) add({ name: pl.name, role: 'politik', title: `${pl.role ?? 'Spitzenkandidat/in'}: ${pl.name}` });
  });
  // Bürger: Stimmen zum letzten Gesetz (politics.js), Reportage des Stimmungsberichts (popvoice.js), Gesichter der Gruppen (crowd.js)
  safe(() => {
    const pop = g.pop;
    if (!pop) return;
    for (const v of pop.lastLaw?.voices ?? []) if (str(v?.who)) add({ seed: `${v.who}|${v.text}`, name: v.who, role: v.group, kind: 'buerger', title: `Bürgerstimme: ${v.who}` });
    for (const x of pop.voice?.week?.reportage?.lines ?? []) if (x?.group) add({ seed: `${x.who}|${x.group}|rep`, name: x.who || x.group, role: x.group, kind: 'buerger', title: `Reportage: ${x.who || GROUP_DE[x.group] || x.group}` });
    for (const gid of Object.keys(pop.mood ?? {})) {
      const role = GROUP_ROLE[gid] ?? 'buerger';
      const list = [0, 1, 2].map((i) => ({ seed: `${gid}||${i}`, role }));
      const ts = groupTraits(list);
      list.forEach((x, i) => add({ seed: x.seed, role, kind: 'buerger', traits: ts[i], title: `Gesicht ${i + 1} der Gruppe ${GROUP_DE[gid] ?? gid}` }));
    }
  });
  return out;
}

// ---------------------------------------------------------------- Beschreibung
const GENDER_EN = { f: 'woman', m: 'man', x: 'adult person with an androgynous appearance' };
const AGE_EN = ['in their mid-twenties', 'in their late thirties', 'in their mid-fifties', 'in their late sixties'];
const SKIN_EN = ['very fair', 'fair', 'light', 'light beige', 'light olive', 'medium', 'medium tan', 'tan', 'medium brown', 'brown', 'dark brown', 'deep dark brown'];
const FACE_EN = { oval: 'an oval face', rund: 'a round face', lang: 'a long narrow face', eckig: 'a square jaw', herz: 'a heart-shaped face', raute: 'high cheekbones' };
const EYE_EN = ['dark brown', 'brown', 'hazel', 'green', 'blue', 'grey'];
const HAIRCOL_EN = { schwarz: 'black', dunkelbraun: 'dark brown', braun: 'brown', hellbraun: 'light brown', kastanie: 'chestnut', kupfer: 'copper', rot: 'red', dunkelblond: 'dark blond',
  blond: 'blond', hellblond: 'light blond', grau: 'grey', silber: 'silver-grey', weiss: 'white', blau: 'dyed blue', violett: 'dyed violet', pink: 'dyed pink', petrol: 'dyed teal' };
// {c} = Haarfarbe
const HAIR_EN = {
  stoppel: 'a very short {c} buzz cut', kurz: 'short {c} hair', seitenscheitel: 'short side-parted {c} hair', tolle: 'short {c} hair with a quiff',
  geheimratsecken: 'short {c} hair with a receding hairline', haarkranz: 'thinning {c} hair, balding on top', zurueck: 'combed-back {c} hair', 'locken-kurz': 'short curly {c} hair',
  afro: 'a natural {c} afro', 'afro-puff': '{c} hair in an afro puff', twists: '{c} hair in two-strand twists', locs: 'shoulder-length {c} locs', cornrows: '{c} hair in neat cornrows',
  'box-braids': '{c} hair in long box braids', 'zwei-zoepfe': '{c} hair in two braids', zopf: '{c} hair in a braided ponytail', bob: 'a chin-length {c} bob',
  'lang-glatt': 'long straight {c} hair', 'lang-wellig': 'long wavy {c} hair', pferdeschwanz: '{c} hair tied in a ponytail', 'dutt-hoch': '{c} hair tied in a high bun',
  'dutt-tief': '{c} hair tied in a low bun', pixie: 'a {c} pixie cut', pony: '{c} hair with straight bangs', 'seitlich-lang': 'long {c} hair swept to one side',
  undercut: '{c} hair in an undercut', strubbel: 'tousled short {c} hair', mittelscheitel: 'middle-parted {c} hair', maennerdutt: '{c} hair tied in a small bun',
  'lang-locken': 'long curly {c} hair', schulterlang: 'shoulder-length {c} hair', fransen: 'short fringed {c} hair', fade: 'short {c} hair with faded sides', wellen: 'short wavy {c} hair',
  'high-top': 'a {c} high-top fade', dauerwelle: 'short permed {c} curls', halblang: 'medium-length {c} hair', wuschel: 'fluffy tousled {c} hair', seitenzopf: '{c} hair in a side braid',
  flechtkranz: '{c} hair in a braided crown', hochsteck: '{c} hair in an elegant updo', 'space-buns': '{c} hair in two small buns',
};
const COVER_EN = { hijab: 'wearing a plain hijab headscarf in a calm solid colour', kopftuch: 'wearing a plain headscarf tied at the back', turban: 'wearing a plain turban' };
const HAT_EN = { muetze: 'a plain knit beanie without any logo', basecap: 'a plain baseball cap without any logo', schiebermuetze: 'a plain flat cap' };
const GLASSES_EN = { rund: 'round glasses', eckig: 'rectangular glasses', horn: 'horn-rimmed glasses', katze: 'cat-eye glasses', oval: 'oval glasses', dick: 'thick-framed glasses', randlos: 'rimless glasses', halb: 'half-rim glasses' };
const BEARD_EN = { stoppeln: 'light stubble', vollbart: 'a full beard', kinnbart: 'a goatee', schnurrbart: 'a moustache', kurz: 'a short trimmed beard', lang: 'a long beard', 'oberlippe-kinn': 'a moustache and chin beard' };
const TOP_EN = {
  tee: 'a plain t-shirt', vneck: 'a v-neck sweater', blazer: 'a blazer over a plain shirt', blazerTie: 'a dark business suit with a shirt and tie', shirt: 'a button-down shirt', polo: 'a polo shirt',
  turtle: 'a turtleneck sweater', hoodie: 'a plain hoodie', lab: 'a white lab coat over a shirt', vest: 'a high-visibility work vest over a t-shirt', overall: 'work overalls', cardigan: 'a cardigan',
  blouse: 'a blouse', knit: 'a knit sweater', uniform: 'a plain work uniform shirt', jacket: 'a casual jacket',
};
const EAR_EN = { stecker: 'small stud earrings', ring: 'small hoop earrings', tropfen: 'small drop earrings' };
const BG_EN = {
  office: 'a softly blurred modern office corridor with glass walls',
  tech: 'a softly blurred bright engineering office with workbenches',
  politics: 'a softly blurred hallway of a government building with stone columns and tall windows',
  press: 'a softly blurred newsroom with desks',
  arbeit: 'a softly blurred factory yard',
  land: 'a softly blurred farmyard with fields behind',
  unter: 'a softly blurred small workshop',
  street: 'a softly blurred residential town street with trees',
};
const ROLE_BG = {
  ceo: 'office', vorstand: 'office', chef: 'office', aufsicht: 'office', finanzen: 'office', vertrieb: 'office', analyst: 'office', berater: 'office', interview: 'office', rivale: 'office',
  kandidat: 'office', coach: 'office', technik: 'tech', politik: 'politics', minister: 'politics', sprecher: 'politics', journalist: 'press', presse: 'press',
  arbeit: 'arbeit', land: 'land', unter: 'unter', rente: 'street', jung: 'street', gewerkschaft: 'street', buerger: 'street',
};
export const EXPR_EN = {
  ernst: 'a calm, serious, neutral facial expression with the mouth closed',
  freundlich: 'a warm, friendly, natural smile',
  besorgt: 'a worried, concerned facial expression with slightly furrowed brows',
};
export const PERSON_SUFFIX = 'Real documentary press photograph for a business newspaper, indistinguishable from a real photo: true-to-life skin tones and textures, natural anatomy, '
  + '85mm portrait lens, shallow depth of field, eye level, sharp focus on the face, daytime with natural daylight. '
  + 'Respectful, dignified and natural, not a caricature, no exaggerated features. The person is an adult and entirely fictional, not resembling any real or famous person, no celebrity. '
  + 'Not an illustration, not a painting, not a 3D render, not a cartoon. '
  + 'No text, no letters, no numbers, no logos, no brand names, no name tag, no badge with writing, no flags, no coats of arms, no watermark.';
export const PERSON_NEUTRAL = 'Press photo portrait: head and shoulders of a fictional adult person in a plain dark jacket, calm neutral expression, softly blurred office corridor in the background, natural daylight.';

/** Farbe (#rrggbb) → englisches Farbwort */
export function colorWord(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? ''));
  if (!m) return 'dark';
  const n = parseInt(m[1], 16), r = (n >> 16) / 255, gg = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), l = (mx + mn) / 2, d = mx - mn;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (s < 0.16 || d < 0.07) return l < 0.22 ? 'charcoal' : l < 0.42 ? 'dark grey' : l < 0.7 ? 'grey' : 'light grey';
  let h = d === 0 ? 0 : mx === r ? ((gg - b) / d) % 6 : mx === gg ? (b - r) / d + 2 : (r - gg) / d + 4;
  h = (h * 60 + 360) % 360;
  const dark = l < 0.3;
  if (h < 15 || h >= 345) return dark ? 'burgundy' : l > 0.65 ? 'pink' : 'red';
  if (h < 40) return dark ? 'brown' : l > 0.7 ? 'beige' : s < 0.45 ? 'tan' : 'orange';
  if (h < 65) return l > 0.7 ? 'cream' : s < 0.5 ? 'khaki' : 'mustard yellow';
  if (h < 90) return 'olive';
  if (h < 160) return dark ? 'dark green' : 'green';
  if (h < 200) return 'teal';
  if (h < 250) return dark || l < 0.38 ? 'navy blue' : l > 0.6 ? 'light blue' : 'blue';
  if (h < 300) return dark ? 'dark purple' : 'purple';
  return dark ? 'plum' : 'mauve';
}

/** Kleidung in Worten (Oberteil, Farbe, Streifen, Einstecktuch, Anstecknadel, Schal, Helm) */
function clothesEn(t) {
  let top = TOP_EN[t.top] ?? 'a plain shirt';
  const col = colorWord(t.cloth);
  if (t.top === 'blazerTie') top = `a ${col} business suit with a light shirt and a plain tie`;
  else if (t.top === 'blazer') top = `a ${col} blazer over a plain light shirt`;
  else if (t.top === 'lab') top = 'a white lab coat over a shirt';
  else if (t.top === 'vest') top = 'a plain orange high-visibility work vest without any print over a t-shirt';
  else top = top.replace(/^an? /, `a ${t.wear === 'streifen' ? 'striped ' : ''}${col} `);
  const extra = [];
  if (t.wear === 'tuch') extra.push('a pocket square');
  if (t.wear === 'pin') extra.push('a small plain round lapel pin');
  if (t.acc === 'schal') extra.push(`a ${colorWord(t.cloth2)} scarf`);
  if (t.acc === 'helm') extra.push('a plain white hard hat without any print');
  return an(extra.length ? `${top}, with ${extra.join(' and ')}` : top);
}
/** Haar bzw. Kopfbedeckung in Worten */
function hairEn(t) {
  if (COVER_EN[t.hair]) return COVER_EN[t.hair];
  const col = HAIRCOL_EN[t.hairColor] ?? 'brown';
  if (HAT_EN[t.hair]) return `${col} hair under ${HAT_EN[t.hair]}`;
  if (t.hair === 'glatze') return 'a clean-shaven bald head';
  return an((HAIR_EN[t.hair] ?? 'neatly styled {c} hair').replace('{c}', col));
}
/** „a“ vor Vokal zu „an“ */
const an = (s) => s.replace(/\ba ([aeiou])/gi, 'an $1');

/**
 * Beschreibung des ernsten Grundfotos aus den Merkmalen der Zeichnung (portraitTraits bzw. groupTraits). variant > 0:
 * andere Kameraposition (zweiter Versuch, Neu erzeugen). Bei einem Treffer der Prüfung auf echte Namen die neutrale
 * Beschreibung. → {prompt, neutral}
 */
export function personPrompt(t, role = 'buerger', { variant = 0 } = {}) {
  const g = GENDER_EN[t?.gender] ?? GENDER_EN.x;
  const age = AGE_EN[t?.age] ?? AGE_EN[1];
  const parts = [`${SKIN_EN[t?.skin] ?? 'medium'} skin`, FACE_EN[t?.face] ?? 'an oval face', `${EYE_EN[t?.eyeColor] ?? 'brown'} eyes`, hairEn(t ?? {})];
  if (t?.beard) parts.push(BEARD_EN[t.beard] ?? 'a short beard');
  if (t?.glasses) parts.push(`wearing ${GLASSES_EN[t.glasses] ?? 'glasses'}`);
  if (t?.frk) parts.push('light freckles');
  if (t?.earrings) parts.push(EAR_EN[t.earrings] ?? 'small earrings');
  const bg = BG_EN[ROLE_BG[role] ?? 'street'];
  const frame = variant > 0 ? ` Alternative framing number ${variant + 1}: camera slightly ${variant % 2 ? 'to the left' : 'to the right'} of the person, three-quarter view.` : ' Facing the camera, slight three-quarter view.';
  const prompt = `Press photo portrait for a business newspaper: head and shoulders of a fictional ${g} ${age}, with ${parts.join(', ')}, dressed in ${clothesEn(t ?? {})}. `
    + `${cap(EXPR_EN.ernst)}.${frame} Background: ${bg}, shallow depth of field. ${PERSON_SUFFIX}`;
  if (realHit(prompt)) return { prompt: `${PERSON_NEUTRAL} ${PERSON_SUFFIX}`, neutral: true };
  return { prompt, neutral: false };
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Anweisung zum Bearbeiten: dieselbe Person, nur ein anderer Gesichtsausdruck */
export function editPrompt(expr, { variant = 0 } = {}) {
  return `Same person, same face, same hairstyle, same clothing, same background and framing. Only change the facial expression to ${EXPR_EN[expr] ?? EXPR_EN.ernst}.`
    + `${variant > 0 ? ` Variation ${variant + 1}, still the identical person.` : ''} Keep it a realistic press photo in natural daylight. No text, no logos, no name tag, no flags.`;
}

// ---------------------------------------------------------------- Datei
/** JPEG → PNG gleicher Größe (für Dienste, die zum Bearbeiten nur PNG annehmen); misslingt es, null */
export function jpegToPng(buf) {
  try {
    Resvg ??= require('@resvg/resvg-js').Resvg;
    const info = inspectImage(buf, { maxBytes: MAX_IN });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${info.w}" height="${info.h}"><image x="0" y="0" width="${info.w}" height="${info.h}" href="data:${info.mime};base64,${info.data.toString('base64')}"/></svg>`;
    return Buffer.from(new Resvg(svg, { fitTo: { mode: 'original' } }).render().asPng());
  } catch { return null; }
}
/** Bilddatei des Modells → JPEG 512 × 512 (mittig füllend zugeschnitten, neu kodiert, ohne Metadaten) */
export function toSquareJpeg(buf) {
  const info = inspectImage(buf, { maxBytes: MAX_IN });
  if (info.w > MAX_SIDE || info.h > MAX_SIDE || info.w < MIN_SIDE || info.h < MIN_SIDE) throw fail(`Bildgröße ${info.w}×${info.h} außerhalb des erlaubten Bereichs`, 'ungueltig');
  Resvg ??= require('@resvg/resvg-js').Resvg;
  jpeg ??= require('jpeg-js');
  const W = PERSON_W;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}"><image x="0" y="0" width="${W}" height="${W}" preserveAspectRatio="xMidYMid slice" href="data:${info.mime};base64,${info.data.toString('base64')}"/></svg>`;
  const img = new Resvg(svg, { fitTo: { mode: 'original' } }).render();
  if (img.width !== W || img.height !== W) throw fail('Bild ließ sich nicht umrechnen', 'ungueltig');
  const px = img.pixels;
  let seen = 0;
  for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.25], [0.75, 0.75], [0.25, 0.75], [0.75, 0.25]]) if (px[((Math.floor(fy * W) * W) + Math.floor(fx * W)) * 4 + 3] > 0) seen++;
  if (seen < 5) throw fail('Bildinhalt nicht lesbar', 'ungueltig');
  return Buffer.from(jpeg.encode({ data: Buffer.from(px.buffer, px.byteOffset, px.byteLength), width: W, height: W }, PERSON_Q).data);
}

async function readCapped(res, cap) {
  const len = Number(res.headers.get('content-length'));
  if (Number.isFinite(len) && len > cap) { try { await res.body?.cancel(); } catch { /* egal */ } throw fail('Antwort zu groß'); }
  if (!res.body) return Buffer.alloc(0);
  const parts = [];
  let n = 0;
  for await (const ch of res.body) {
    n += ch.length;
    if (n > cap) { try { await res.body.cancel(); } catch { /* egal */ } throw fail('Antwort zu groß'); }
    parts.push(Buffer.from(ch));
  }
  return Buffer.concat(parts);
}
/** Bearbeiten nicht unterstützt? (404, 405, 501 und andere 4xx außer 401, 403, 429) */
export const editUnsupported = (st) => st === 404 || st === 405 || st === 501 || (st >= 400 && st < 500 && ![401, 403, 408, 429].includes(st));

// ---------------------------------------------------------------- Dienst
export class PersonImages {
  /** @param {import('./imagegen.js').ImageGen} gen */
  constructor(gen) {
    this.gen = gen;
    this.map = null;            // Startwert → {ernst, freundlich?, besorgt?, id: Zeile des ernsten Fotos}
    this.editOffUntil = 0;      // Bearbeiten nicht unterstützt bis
    this.editFails = 0;         // Serverfehler beim Bearbeiten nacheinander
    this.seen = new Map();      // Startwert → zuletzt im Spiel gesehen
  }
  get db() { return this.gen.db; }
  get g() { return this.gen.g; }
  get on() { return this.gen.c.kinds.personen !== false; }
  editsOk() { return this.gen.now() >= this.editOffUntil; }
  list() { try { return personsOf(this.g); } catch (e) { console.warn('[bildmodell]', e.message); return []; } }
  find(seed) { return this.list().find((p) => p.seed === seed) ?? null; }

  /** gültige Fotos aus genimages (jüngstes je Kennung; Ausdrücke nur, wenn jünger als das ernste Foto) */
  #load() {
    const m = new Map();
    for (const r of this.db.prepare("SELECT id, ref, sha256 FROM genimages WHERE kind = 'personen' AND status = 'ok' AND bytes IS NOT NULL ORDER BY id ASC").all()) {
      const p = personParse(r.ref);
      if (!p) continue;
      const e = m.get(p.seed) ?? {};
      e[p.expr] = `${r.sha256}.jpg`;
      if (p.expr === 'ernst') e.id = Number(r.id); else e[`${p.expr}Id`] = Number(r.id);
      m.set(p.seed, e);
    }
    for (const [seed, e] of m) {
      if (!e.ernst) { m.delete(seed); continue; }
      for (const x of ['freundlich', 'besorgt']) if (e[x] && !(e[`${x}Id`] > e.id)) delete e[x];
    }
    return m;
  }
  #map() { this.map ??= this.#load(); return this.map; }
  /** Fotos einer Person für Browser: {ernst, freundlich?, besorgt?} (nur vorhandene) oder null */
  #out(e) {
    if (!e?.ernst) return null;
    const o = { ernst: e.ernst };
    for (const x of ['freundlich', 'besorgt']) if (e[x]) o[x] = e[x];
    return o;
  }
  #send(seed) {
    try { this.gen.broadcast({ type: 'personImg', id: personId(seed), img: this.#out(this.#map().get(seed)) }); } catch (e) { console.warn('[bildmodell]', e.message); }
  }
  /** Karte für den Browser (GET /api/personimg): personId → {ernst, freundlich?, besorgt?}; Schalter aus: leer */
  view() {
    const out = {};
    if (!this.on) return out;
    for (const [seed, e] of this.#map()) { const o = this.#out(e); if (o) out[personId(seed)] = o; }
    return out;
  }
  /** wie viele Figuren es gibt und wie viele ein Foto haben → {total, withPhoto, edits} */
  count() {
    const m = this.#map();
    const ps = this.list();
    return { total: ps.length, withPhoto: ps.filter((p) => m.get(p.seed)?.ernst).length, edits: this.editsOk() };
  }

  #rows() {
    const rows = new Map();
    for (const r of this.db.prepare("SELECT id, ref, sha256, status, checkedBy, reason, created, bytes IS NOT NULL AS has FROM genimages WHERE kind = 'personen' ORDER BY id DESC").all()) {
      if (!rows.has(r.ref)) rows.set(r.ref, []);
      rows.get(r.ref).push(r);
    }
    return rows;
  }
  #recentMiss(rs) {
    const last = rs[0];
    return !!last && (last.status === 'fehler' || (last.status === 'verworfen' && last.checkedBy === 'auto')) && this.gen.now() - Number(last.created ?? 0) < RETRY_MS;
  }

  /**
   * Abgleich im Takt des Nachholens: Zuordnung neu aufbauen und fehlende Fotos bestellen. Schlüsselpersonen der
   * Spielerfirmen zuerst (Vorrang „Personen“, aus dem ganzen Stundenbudget, auch bei ausgeschaltetem Nachholen), alle
   * anderen mit dem Vorrang des Nachholens aus dem Rest (free) und nur mit all (Nachholen an oder „Jetzt nachholen“).
   * Je Person zuerst das ernste Foto, die Ausdrücke erst, wenn es da ist (und Bearbeiten geht). Nicht neu bestellt: von
   * der Spielleitung verworfene Fotos; nach einem Fehler erst nach einer Pause. → {queued, open, total, withPhoto}
   */
  sync({ free = null, all = null } = {}) {
    const out = { queued: 0, open: 0, total: 0, withPhoto: 0 };
    const gen = this.gen, c = gen.c;
    if (gen.stopped || !this.on) return out;
    const old = this.map;
    this.map = this.#load();
    const rows = this.#rows();
    const order = gen.active('personen') && !gen.breakerOpen();
    const rm = gen.room();   // im Nachtlauf ohne Stundenbudget
    let freePl = rm.pl, freeRest = free ?? rm.rest;
    const withAll = all ?? c.backfill;
    const edits = this.editsOk();
    const now = gen.now();
    const persons = this.list();
    for (const p of persons) {
      this.seen.set(p.seed, now);
      out.total++;
      const e = this.map.get(p.seed);
      const want = e?.ernst ? (edits ? ['freundlich', 'besorgt'].filter((x) => !e[x]) : []) : ['ernst'];
      if (e?.ernst) out.withPhoto++;
      for (const expr of want) {
        const ref = personRef(p.seed, expr);
        // Ausdrücke: nur Versuche seit dem aktuellen ernsten Foto zählen
        const rs = (rows.get(ref) ?? []).filter((r) => expr === 'ernst' || Number(r.id) > e.id);
        if (rs.some((r) => r.status === 'verworfen' && r.checkedBy === 'admin' && r.reason !== 'ersetzt')) continue;
        out.open++;
        if (!order || (!p.player && !withAll) || this.#recentMiss(rs)) continue;
        if ((p.player ? freePl : freeRest) <= 0) continue;
        if (gen.enqueue({ kind: 'personen', ref, backfill: !p.player })) { out.queued++; freePl--; freeRest--; }
      }
    }
    // geänderte Zuordnung (z. B. in einem anderen Prozess verworfen): Browser benachrichtigen
    if (old) for (const seed of new Set([...old.keys(), ...this.map.keys()])) {
      const a = JSON.stringify(this.#out(old.get(seed))), b = JSON.stringify(this.#out(this.map.get(seed)));
      if (a !== b) this.#send(seed);
    }
    return out;
  }

  // ---------------------------------------------------------------- Ausführung
  /**
   * Auftrag ausführen (aus imagegen.js #run). api: {fault, scrub} des Dienstes (Sicherung, Fehlertexte ohne Schlüssel).
   * → {ok, file, ms, id, variant} oder {ok: false, error}
   */
  async run(j, api) {
    const gen = this.gen;
    const pr = personParse(j.ref);
    const p = pr && this.find(pr.seed);
    if (!p) { gen.stats.dropped++; return { ok: false, error: 'Person nicht mehr im Spiel' }; }
    if (pr.expr === 'ernst') return this.#runBase(j, p, api);
    return this.#runEdit(j, p, pr.expr, api);
  }

  async #runBase(j, p, api) {
    const gen = this.gen;
    let variant = j.variant ?? 0, last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) { if (!gen.nightActive() && gen.usedHour() >= gen.c.perHour) { gen.stats.budget++; break; } variant++; }
      const { prompt } = personPrompt(p.traits, p.role, { variant });
      if (realHit(prompt)) return { ok: false, error: 'Beschreibung abgelehnt' };
      const r = await this.#once(j, api, prompt, variant, () => this.#request('generations', { prompt }));
      if (r.done) return r.res;
      last = r.reason;
    }
    return { ok: false, error: last ?? 'abgelehnt', rejected: true };
  }

  async #runEdit(j, p, expr, api) {
    const gen = this.gen;
    if (!this.editsOk()) { gen.stats.dropped++; return { ok: false, error: 'Bildmodell kann keine Bilder bearbeiten' }; }
    const base = this.db.prepare("SELECT id, bytes FROM genimages WHERE kind = 'personen' AND ref = ? AND status = 'ok' AND bytes IS NOT NULL ORDER BY id DESC LIMIT 1").get(personRef(p.seed, 'ernst'));
    if (!base) { gen.stats.dropped++; return { ok: false, error: 'Kein neutrales Foto' }; }
    const img = Buffer.from(base.bytes);
    let variant = j.variant ?? 0, last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) { if (!gen.nightActive() && gen.usedHour() >= gen.c.perHour) { gen.stats.budget++; break; } variant++; }
      const prompt = editPrompt(expr, { variant });
      const r = await this.#once(j, api, prompt, variant, () => this.#request('edits', { prompt, image: img }), Number(base.id));
      if (r.done) return r.res;
      last = r.reason;
    }
    return { ok: false, error: last ?? 'abgelehnt', rejected: true };
  }

  /** eine Anfrage samt Prüfung und Speichern → {done, res} oder {done: false, reason} (vom Prüfmodell verworfen) */
  async #once(j, api, prompt, variant, call, baseId = null) {
    const gen = this.gen;
    let jpg;
    const t0 = Date.now();
    try { jpg = await call(); } catch (e) {
      const msg = api.scrub(e.message);
      // Bearbeiten scheitert am Dienst (5xx, Zeitlimit, nicht erreichbar): nie die Sicherung auslösen – das Erzeugen neuer
      // Fotos kann trotzdem gehen; nach EDIT_FAILS_MAX Fehlern nacheinander gilt Bearbeiten als nicht unterstützt
      if (baseId != null && !e.unsupported && e.genKind !== 'ungueltig') {
        this.editFails++;
        gen.stats.failed++; gen.stats.lastError = msg; gen.stats.lastErrorAt = gen.now();
        this.#row(j, { prompt, status: 'fehler', reason: msg, variant });
        if (this.editFails >= EDIT_FAILS_MAX) { this.editOffUntil = gen.now() + EDIT_OFF_MS; this.editFails = 0; }
        return { done: true, res: { ok: false, error: msg } };
      }
      if (e.unsupported) {
        this.editOffUntil = gen.now() + EDIT_OFF_MS;
        gen.stats.lastError = msg; gen.stats.lastErrorAt = gen.now();
        return { done: true, res: { ok: false, error: msg, unsupported: true } };
      }
      if (e.genKind === 'ungueltig') { gen.stats.failed++; gen.stats.lastError = msg; gen.stats.lastErrorAt = gen.now(); } else api.fault(msg);
      this.#row(j, { prompt, status: 'fehler', reason: msg, variant });
      return { done: true, res: { ok: false, error: msg } };
    }
    const ms = Date.now() - t0;
    if (baseId != null) this.editFails = 0;
    gen.breaker.fails = 0; gen.breaker.opens = 0; gen.breaker.until = 0;
    gen.stats.msSum += ms; gen.stats.msN++;
    const chk = await gen.check(jpg);
    if (!chk.ok) {
      gen.stats.rejected++;
      this.#row(j, { prompt, status: 'verworfen', checkedBy: 'auto', reason: chk.reason, variant, ms });
      return { done: false, reason: chk.reason };
    }
    const pr = personParse(j.ref);
    // Grundfoto inzwischen ersetzt (Neu erzeugen): dieser Ausdruck gehört zu einer anderen Fassung
    if (baseId !== null && this.#map().get(pr.seed)?.id !== baseId) return { done: true, res: { ok: false, error: 'Grundfoto inzwischen ersetzt' } };
    const sha = crypto.createHash('sha256').update(jpg).digest('hex');
    const id = this.#row(j, { prompt, status: 'ok', checkedBy: chk.by, variant, ms, sha, bytes: jpg });
    gen.stats.ok++; gen.stats.lastOkAt = gen.now();
    this.#attach(pr, `${sha}.jpg`, id, j);
    return { done: true, res: { ok: true, file: `${sha}.jpg`, ms, id, variant } };
  }

  #row(j, r) {
    try {
      const res = this.db.prepare('INSERT INTO genimages (key, kind, ref, sha256, bytes, prompt, status, checkedBy, reason, created, ms, variant, tod) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(`personen|${j.ref}|${r.variant ?? 0}`, 'personen', j.ref, r.sha ?? null, r.bytes ?? null, String(r.prompt).slice(0, 2000), r.status, r.checkedBy ?? null, r.reason ? String(r.reason).slice(0, 300) : null, this.gen.now(), r.ms ?? null, r.variant ?? 0, 'day');
      return Number(res.lastInsertRowid);
    } catch (e) { console.warn('[bildmodell]', e.message); return 0; }
  }

  /** neues Foto: frühere derselben Kennung gelten als ersetzt; ein neues ernstes Foto macht die Ausdrücke ungültig und bestellt sie neu */
  #attach(pr, file, id, j) {
    const db = this.db, gen = this.gen;
    try { db.prepare("UPDATE genimages SET status = 'verworfen', checkedBy = 'admin', reason = 'ersetzt', bytes = NULL WHERE kind = 'personen' AND ref = ? AND status = 'ok' AND id != ?").run(j.ref, id); } catch { /* egal */ }
    const m = this.#map();
    if (pr.expr === 'ernst') {
      for (const x of ['freundlich', 'besorgt']) {
        try { db.prepare("UPDATE genimages SET status = 'verworfen', checkedBy = 'admin', reason = 'ersetzt', bytes = NULL WHERE kind = 'personen' AND ref = ? AND status = 'ok'").run(personRef(pr.seed, x)); } catch { /* egal */ }
      }
      m.set(pr.seed, { ernst: file, id });
      this.#send(pr.seed);
      // Ausdrücke gleich anschließen, wenn Bearbeiten geht und Platz im Budget ist (sonst beim nächsten Abgleich)
      if (this.editsOk() && this.on) {
        const p = this.find(pr.seed);
        for (const x of ['freundlich', 'besorgt']) {
          const rm = gen.room(), room = p?.player || j.regen ? rm.pl : rm.rest;
          if (room <= 0) break;
          gen.enqueue({ kind: 'personen', ref: personRef(pr.seed, x), ...(j.regen ? { regen: true } : { backfill: !p?.player }) });
        }
      }
      return;
    }
    const e = m.get(pr.seed);
    if (!e) return;
    e[pr.expr] = file; e[`${pr.expr}Id`] = id;
    this.#send(pr.seed);
  }

  // ---------------------------------------------------------------- Anfragen
  /** Anfrage ans Bildmodell (generations: JSON; edits: multipart mit Bild) → JPEG 512 × 512 */
  async #request(op, { prompt, image = null }) {
    try { return await this.#request1(op, { prompt, image }); } catch (e) {
      // manche Dienste lehnen Zusatzfelder beim Bearbeiten mit einem Serverfehler ab: einmal schlank wiederholen
      if (op !== 'edits' || !e.status5xx) throw e;
      return this.#request1(op, { prompt, image, lean: true });
    }
  }
  async #request1(op, { prompt, image = null, lean = false }) {
    const gen = this.gen, c = gen.c;
    if (!c.url || !c.model) throw fail('Bildmodell nicht eingerichtet');
    gen.starts.push(gen.now());
    const deadline = Date.now() + c.timeoutMs;
    const headers = { accept: 'application/json' };
    if (c.key) headers.authorization = `Bearer ${c.key}`;
    let body;
    if (op === 'edits') {
      body = new FormData();
      body.append('model', c.editModel || c.model);
      // schlanke Wiederholung als PNG: manche Dienste nehmen zum Bearbeiten nur PNG an und antworten sonst mit einem Serverfehler
      const png = lean ? jpegToPng(image) : null;
      body.append('image', png ? new Blob([png], { type: 'image/png' }) : new Blob([image], { type: 'image/jpeg' }), png ? 'person.png' : 'person.jpg');
      body.append('prompt', prompt);
      if (!lean) {
        body.append('size', PERSON_SIZE);
        body.append('n', '1');
        body.append('response_format', 'b64_json');
      }
    } else {
      headers['content-type'] = 'application/json';
      body = JSON.stringify({ model: c.model, prompt, size: PERSON_SIZE, n: 1, response_format: 'b64_json' });
    }
    let res;
    try {
      res = await gen.fetch(`${c.url}/images/${op}`, { method: 'POST', headers, body, signal: AbortSignal.timeout(c.timeoutMs), redirect: 'error' });
    } catch (e) {
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw fail(`Zeitlimit überschritten (${Math.round(c.timeoutMs / 1000)} s)`);
      throw fail(`nicht erreichbar (${e?.cause?.code ?? e?.name ?? 'Fehler'})`);
    }
    if (!res.ok) {
      try { await res.body?.cancel(); } catch { /* egal */ }
      if (op === 'edits' && editUnsupported(res.status)) throw fail(`Bearbeiten nicht unterstützt (HTTP ${res.status})`, 'fehler', { unsupported: true });
      throw fail(op === 'edits' ? `Bearbeiten: HTTP ${res.status}` : `HTTP ${res.status}`, 'fehler', res.status >= 500 ? { status5xx: true } : {});
    }
    let j;
    try { j = JSON.parse((await readCapped(res, MAX_BODY)).toString('utf8')); } catch (e) {
      if (e.genKind) throw e;
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw fail(`Zeitlimit überschritten (${Math.round(c.timeoutMs / 1000)} s)`);
      throw fail('Antwort ist kein JSON');
    }
    const d = Array.isArray(j?.data) ? j.data[0] : null;
    let raw;
    if (typeof d?.b64_json === 'string' && d.b64_json) {
      const s = d.b64_json.replace(/^data:image\/[a-z]+;base64,/i, '');
      if (s.length > Math.ceil(MAX_IN / 3) * 4 + 8) throw fail('Bild zu groß', 'ungueltig');
      raw = Buffer.from(s, 'base64');
    } else if (typeof d?.url === 'string' && d.url) raw = await this.#fetchUrl(d.url, Math.max(1000, deadline - Date.now()));
    else throw fail('Antwort ohne Bild', 'ungueltig');
    try { return toSquareJpeg(raw); } catch (e) { throw fail(e.message, 'ungueltig'); }
  }
  /** Bild über eine Adresse aus der Antwort: nur vom selben Rechner (und Port) wie der Endpunkt */
  async #fetchUrl(u, timeoutMs) {
    const c = this.gen.c;
    let x, base;
    try { x = new URL(u); base = new URL(c.url); } catch { throw fail('Bildadresse ungültig', 'ungueltig'); }
    if (!['http:', 'https:'].includes(x.protocol) || x.username || x.password || x.host !== base.host) throw fail('Bildadresse eines fremden Rechners abgelehnt', 'ungueltig');
    const headers = c.key ? { authorization: `Bearer ${c.key}` } : {};
    let res;
    try { res = await this.gen.fetch(x.href, { headers, signal: AbortSignal.timeout(timeoutMs), redirect: 'error' }); } catch (e) {
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw fail('Zeitlimit beim Laden des Bildes');
      throw fail(`Bild nicht ladbar (${e?.cause?.code ?? e?.name ?? 'Fehler'})`);
    }
    if (!res.ok) { try { await res.body?.cancel(); } catch { /* egal */ } throw fail(`Bild nicht ladbar (HTTP ${res.status})`); }
    try { return await readCapped(res, MAX_IN); } catch (e) { if (e.genKind) throw fail(e.message, 'ungueltig'); throw fail('Bild nicht ladbar'); }
  }

  // ---------------------------------------------------------------- Admin
  /** Galerie: {title, gimg} zur Kennung (Rolle und Name, Ausdruck) oder null, wenn die Person nicht mehr im Spiel ist */
  galleryItem(ref, list = null) {
    const pr = personParse(ref);
    if (!pr) return null;
    const p = (list ?? this.list()).find((x) => x.seed === pr.seed);
    if (!p) return null;
    const e = this.#map().get(pr.seed);
    return { title: `${p.title} · ${EXPR_LABEL[pr.expr]}`, gimg: e?.[pr.expr] ?? null };
  }
  /** Neu erzeugen möglich? → Fehlertext oder null */
  regenCheck(ref) {
    const pr = personParse(ref);
    if (!pr || !this.find(pr.seed)) return 'Person gibt es nicht mehr';
    if (pr.expr !== 'ernst' && !this.#map().get(pr.seed)?.ernst) return 'Erst das neutrale Foto erzeugen';
    if (pr.expr !== 'ernst' && !this.editsOk()) return 'Das Bildmodell kann keine Bilder bearbeiten';
    return null;
  }
  /** Foto verworfen: aus der Zuordnung nehmen; das ernste Foto nimmt die Ausdrücke mit (dieselbe Person) */
  detach(ref, file) {
    const pr = personParse(ref);
    if (!pr) return;
    const m = this.#map(), e = m.get(pr.seed);
    if (!e || e[pr.expr] !== file) return;
    if (pr.expr === 'ernst') {
      for (const x of ['freundlich', 'besorgt']) {
        try { this.db.prepare("UPDATE genimages SET status = 'verworfen', checkedBy = 'admin', reason = 'mit dem neutralen Foto verworfen', bytes = NULL WHERE kind = 'personen' AND ref = ? AND status = 'ok'").run(personRef(pr.seed, x)); } catch { /* egal */ }
      }
      m.delete(pr.seed);
    } else { delete e[pr.expr]; delete e[`${pr.expr}Id`]; }
    this.#send(pr.seed);
  }
  /** Pflege: Fotos von Personen, die seit 30 Tagen nicht mehr im Spiel sind, löschen (ohne Figuren im Spiel nichts) → Zahl */
  cleanup() {
    const persons = this.list();
    if (!persons.length) return 0;
    const now = this.gen.now(), cur = new Set(persons.map((p) => p.seed));
    for (const s of cur) this.seen.set(s, now);
    const del = this.db.prepare("DELETE FROM genimages WHERE kind = 'personen' AND ref = ?");
    let n = 0;
    const last = new Map(), refs = new Map();
    for (const r of this.db.prepare("SELECT ref, MAX(created) AS t FROM genimages WHERE kind = 'personen' GROUP BY ref").all()) {
      const pr = personParse(r.ref);
      if (pr && cur.has(pr.seed)) continue;
      const seed = pr?.seed ?? r.ref;
      last.set(seed, Math.max(last.get(seed) ?? 0, Number(r.t ?? 0), this.seen.get(seed) ?? 0));
      if (!refs.has(seed)) refs.set(seed, []);
      refs.get(seed).push(r.ref);
    }
    for (const [seed, t] of last) {
      if (now - t < PERSON_GONE_MS) continue;
      for (const ref of refs.get(seed)) n += Number(del.run(ref).changes);
      this.seen.delete(seed);
    }
    if (n) this.map = this.#load();
    return n;
  }
}
