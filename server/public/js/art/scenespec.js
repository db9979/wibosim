// Szenen der Bevölkerung als Foto (imagegen.js Art „Szenen“, server/src/imagescene.js): feste Kennung aus den Merkmalen der
// gezeichneten Szene (crowd.js crowd, streetScene) – gemeinsam für Spiel und Server, ohne DOM. Die Kennung hängt nicht an der
// Protest-ID, sondern an Ort, Thema, Gruppe, Größe und Jahreszeit; kommt dieselbe Kombination wieder, gilt dasselbe Foto.
//
//   protestScene(e, groups, month)   → {ref, place, topic, group, size, season, n}   (laufender Protest oder Streik)
//   alltagScene(day, month)          → {ref, kind, season, v, seed}                 (ruhiger Alltag, zwei Fassungen je Art und Jahreszeit)
//   sceneParse(ref)                  → Merkmale oder null
//   kopfRef(motif, bg), kopfBg(day)  → Kopfbild „Mein Tag“ (today.js): Börsenmotiv × Kulisse des Handelstags
//   activeProtest(pop, day)          → laufender Protest (höchstens zwei Handelstage alt, ohne Ausgang) oder null
//   sizesFor(group, mood)            → mögliche Größen eines Protests dieser Gruppe bei dieser Stimmung
import { rng } from './people.js';
import { crowdPlan, streetPlan, seasonOf, PLACE_PREFER } from './crowd.js';

export const SCENE_SEASONS = ['fruehling', 'sommer', 'herbst', 'winter'];
export const ALLTAG_KINDS = ['markt', 'cafe', 'park'];
export const ALLTAG_VARIANTS = [1, 2];
export const PROTEST_PLACES = ['platz', 'strasse', 'parlament', 'werk', 'land'];
export const SCENE_GROUPS = ['arbeit', 'rente', 'unter', 'jung', 'land'];
export const SCENE_SIZES = ['klein', 'mittel', 'gross'];
/** Kopfbild „Mein Tag“ (today.js paintScene): Motive der Börse und Kulissen, je Handelstag eine Kulisse */
export const KOPF_MOTIFS = ['stier', 'baer', 'glocke', 'laufschrift'];
export const KOPF_BGS = ['bankenviertel', 'skyline', 'kanal', 'promenade', 'altstadt'];
export const kopfBg = (day) => KOPF_BGS[Math.abs(Number(day) || 0) % KOPF_BGS.length];
export const kopfRef = (motif, bg) => `szene|kopf|${motif}|${bg}`;
export const SCENE_TOPICS = ['lohn', 'jobs', 'rente', 'miete', 'energie', 'preise', 'bauern', 'klima', 'bildung', 'mittelstand', 'allgemein'];
/** Thema ohne Treffer in der Überschrift: das der Gruppe */
export const GROUP_TOPIC = { arbeit: 'lohn', rente: 'rente', unter: 'mittelstand', jung: 'bildung', land: 'bauern' };
// Thema aus der Überschrift (spezielle vor allgemeinen); nur zur Wahl, kein Wort davon geht in die Beschreibung
const TOPIC_RULES = [
  [/miete|wohn/i, 'miete'], [/energie|strom|gas|heiz/i, 'energie'], [/klima/i, 'klima'], [/bauer|traktor|agrar|diesel|landwirt/i, 'bauern'],
  [/rente|rentner/i, 'rente'], [/stellenabbau|entlassung|schließung|arbeitspl|jobs/i, 'jobs'], [/lohn|löhne|tarif|streik|gewerkschaft/i, 'lohn'],
  [/mittelstand|bürokratie|steuer|investition/i, 'mittelstand'], [/schul|schüler|studier|bildung|ausbildung|zukunft/i, 'bildung'], [/preis|inflation|teuer/i, 'preise'],
];
/** Thema eines Protests (Überschrift, sonst Gruppe) */
export function topicOf(title, group) {
  const t = String(title ?? '');
  for (const [re, k] of TOPIC_RULES) if (re.test(t)) return k;
  return GROUP_TOPIC[group] ?? 'allgemein';
}

/** Teilnehmerzahl je Gruppe (Grundwert), wie die Zeichnung sie zeigt */
export const BASE_N = { rente: 30000, jung: 25000, arbeit: 8000, land: 4000, unter: 1500 };
const moodBoost = (mood) => 1 + Math.max(0, 30 - (Number.isFinite(mood) ? mood : 30)) / 30;
/** Teilnehmerzahl eines Protests (Startwert aus der Protest-ID, schlechte Stimmung macht ihn größer); mood: 0–100 */
export function protestN(e, mood) {
  const r = rng(`n|${e.id}`);
  return Math.round((BASE_N[e.group] ?? 3000) * r.range(0.5, 1.5) * moodBoost(mood));
}
/** Größe: kleine Kundgebung, Demonstration mit einigen Hundert, große Demonstration mit Tausenden */
export const sizeOf = (n) => (n < 3000 ? 'klein' : n < 15000 ? 'mittel' : 'gross');
/** mögliche Größen eines Protests der Gruppe bei dieser Stimmung (0–100) */
export function sizesFor(group, mood) {
  const b = (BASE_N[group] ?? 3000) * moodBoost(mood);
  const lo = sizeOf(b * 0.5), hi = sizeOf(b * 1.5);
  return SCENE_SIZES.slice(SCENE_SIZES.indexOf(lo), SCENE_SIZES.indexOf(hi) + 1);
}
/** Orte, an denen die Gruppe protestiert (crowd.js) */
export const placesFor = (group) => PLACE_PREFER[group] ?? PROTEST_PLACES;

/** laufender Protest (höchstens zwei Handelstage alt) oder null */
export function activeProtest(pop, day) {
  return (pop?.events ?? []).find((e) => (e.kind === 'protest' || e.kind === 'strike') && Number.isFinite(day) && day - e.day <= 2 && !e.outcome) ?? null;
}

export const protestRef = ({ place, topic, group, size, season }) => `szene|protest|${place}|${topic}|${group}|${size}|${season}`;
export const alltagRef = ({ kind, season, v }) => `szene|alltag|${kind}|${season}|${v}`;

/**
 * Foto-Merkmale eines Protests wie in der Zeichnung (crowd mit seed = Protest-ID, topic = Überschrift, group). groups: Liste
 * {id, mood} (0–100) für die Größe; month: 0–11 (Jahreszeit). → {ref, place, topic, group, size, season, n}
 */
export function protestScene(e, groups, month) {
  const g = (groups ?? []).find((x) => x.id === e.group);
  const n = protestN(e, g?.mood ?? 30);
  const { group, place } = crowdPlan({ seed: e.id, topic: e.title, group: e.group });
  const out = { place, topic: topicOf(e.title, group), group, size: sizeOf(n), season: seasonOf(month), n };
  return { ref: protestRef(out), ...out };
}
/** Foto-Merkmale der Alltagsszene eines Handelstags (streetScene mit seed alltag|<Tag>); Fassung 1 oder 2 nach dem Tag */
export function alltagScene(day, month) {
  const seed = `alltag|${day ?? 0}`;
  const { kind, season } = streetPlan({ seed, season: seasonOf(month) });
  const v = ALLTAG_VARIANTS[rng(`szenev|${seed}`).int(0, ALLTAG_VARIANTS.length - 1)];
  return { ref: alltagRef({ kind, season, v }), kind, season, v, seed };
}

/** Kennung → Merkmale ({type: 'protest', place, topic, group, size, season} bzw. {type: 'alltag', kind, season, v}) oder null */
export function sceneParse(ref) {
  const p = String(ref ?? '').split('|');
  if (p[0] !== 'szene') return null;
  if (p[1] === 'protest' && p.length === 7) {
    const [, , place, topic, group, size, season] = p;
    if (PROTEST_PLACES.includes(place) && SCENE_TOPICS.includes(topic) && SCENE_GROUPS.includes(group) && SCENE_SIZES.includes(size) && SCENE_SEASONS.includes(season)) return { type: 'protest', place, topic, group, size, season };
  }
  if (p[1] === 'kopf' && p.length === 4 && KOPF_MOTIFS.includes(p[2]) && KOPF_BGS.includes(p[3])) return { type: 'kopf', motif: p[2], bg: p[3] };
  if (p[1] === 'alltag' && p.length === 5) {
    const [, , kind, season, vs] = p, v = Number(vs);
    if (ALLTAG_KINDS.includes(kind) && SCENE_SEASONS.includes(season) && ALLTAG_VARIANTS.includes(v)) return { type: 'alltag', kind, season, v };
  }
  return null;
}

// Wörter für Galerie und Bildunterschrift
export const PLACE_DE = { platz: 'auf dem Platz', strasse: 'auf der Straße', parlament: 'vor dem Parlament', werk: 'vor dem Werkstor', land: 'auf der Landstraße' };
export const TOPIC_DE = { lohn: 'Löhne', jobs: 'Arbeitsplätze', rente: 'Renten', miete: 'Mieten', energie: 'Energiepreise', preise: 'Preise', bauern: 'Landwirtschaft', klima: 'Klima', bildung: 'Bildung und Zukunft', mittelstand: 'Mittelstand', allgemein: 'Unmut' };
export const GROUP_DE = { arbeit: 'Beschäftigte', rente: 'Rentner', unter: 'Selbstständige', jung: 'Junge Leute', land: 'Landbevölkerung' };
export const SIZE_DE = { klein: 'kleine Kundgebung', mittel: 'Demonstration', gross: 'Großdemonstration' };
export const SEASON_DE = { fruehling: 'Frühling', sommer: 'Sommer', herbst: 'Herbst', winter: 'Winter' };
export const KIND_DE = { markt: 'Wochenmarkt', cafe: 'Straßencafé', park: 'Stadtpark' };
export const KOPF_DE = { stier: 'Bulle', baer: 'Bär', glocke: 'Börsenglocke', laufschrift: 'Kurstafel' };
export const BG_DE = { bankenviertel: 'Bankenviertel', skyline: 'Skyline', kanal: 'Kanal', promenade: 'Promenade', altstadt: 'Altstadt' };
/** Titel einer Szene in Worten (Galerie) */
export function sceneTitle(ref) {
  const p = sceneParse(ref);
  if (!p) return null;
  if (p.type === 'kopf') return `Kopfbild „Mein Tag“: ${KOPF_DE[p.motif]}, Kulisse ${BG_DE[p.bg]}`;
  if (p.type === 'protest') return `${SIZE_DE[p.size][0].toUpperCase()}${SIZE_DE[p.size].slice(1)} ${PLACE_DE[p.place]}: ${GROUP_DE[p.group]}, Thema ${TOPIC_DE[p.topic]} (${SEASON_DE[p.season]})`;
  return `Alltag: ${KIND_DE[p.kind]} im ${SEASON_DE[p.season]} (Fassung ${p.v})`;
}
