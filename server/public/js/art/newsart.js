// Bilder zu Meldungen: Kategorie aus Titel, Quelle, Kennung und Branche; Stimmung aus der Meldung; Startwert aus der
// Kennung. Dazu der Abstand zu den Nachbarn: Aufeinanderfolgende Meldungen teilen nie dasselbe Motiv mit demselben
// Hintergrund oder derselben Palette – sonst wird mit Startwert+1 neu gewürfelt (bleibt deterministisch).
// Ohne DOM und ohne Spielzustand, damit Node-Tests und Client dasselbe rechnen.
import { planScene } from './scene.js';
import { hash } from './rng.js';
import { matchNews } from './newsmatch.js';

// Schlagwörter im Titel → Kategorie (Reihenfolge = Vorrang)
const KEYWORDS = [
  ['proteste', /streik|protest|demonstr|kundgebung|mahnwache|sitzblockade|tarifkonflikt|arbeitskampf|unruhen/],
  ['sport', /turnier|battle|meisterschaft|pokal|finale|siegerehrung|champion|saisonsieg|liga-|ligen\b|duell/],
  ['wetter', /unwetter|sturm|orkan|dürre|hitzewelle|hitze|hochwasser|überschwemm|flut\b|starkregen|schnee|frost|glätte|klima|wetter|waldbrand/],
  ['krise', /krieg|konflikt|sanktion|embargo|eskalation|spannungen|blockade|grenzschließ|cyberangriff|notstand|krise\b|krisen/],
  ['agrar', /ernte|weizen|getreide|landwirt|agrar|dünger|milchpreis|mais\b|vieh|bauern/],
  ['gesundheit', /klinik|pharma|medikament|arznei|gesundheit|impf|krankenhaus|pflege|biotech|virus|pandemie|seuche|zulassung/],
  ['energie', /\böl|ölpreis|gas\b|gaspreis|gasspeicher|strom|energie|windkraft|windpark|solar|kraftwerk|pipeline|netzagentur|kohle|wasserstoff|lng|opec|brent/],
  ['technik', /chip|halbleiter|software|\bki\b|künstliche intelligenz|rechenzentr|digital|roboter|cloud|internet|satellit|quanten|cyber/],
  ['handel', /hafen|container|logistik|lieferkette|engpäss|zoll|zölle|export|import|fracht|reederei|welthandel|ausfuhr|einfuhr/],
  ['verkehr', /\bbahn|flughafen|verkehr|\bauto\b|autos\b|autobauer|fahrzeug|e-auto|elektroauto|airline|luftfahrt|maut|\bzug\b|züge/],
  ['bau', /\bbau|neubau|wohnungsbau|immobili|wohnung|mieten|miete\b|grundstück|bauzins|baugenehmig/],
  ['konsum', /einzelhandel|konsum|verbraucher|kaufkraft|weihnachtsgeschäft|supermarkt|kaufhaus|lebensmittel|onlinehandel/],
  ['politik', /parlament|wahl|regierung|gesetz|minister|partei|koalition|haushalt|steuer|abgeordnet|opposition|abstimmung|vorlage/],
  ['boerse', /zentralbank|leitzins|zins|börse|aktie|index|anleihe|rating|dividende|wibo-?\d|rendite|inflation|anleger|börsengang|krypto|wibocoin|volatilität/],
];
// Kategorie, wenn nur das Schlagwort zählt, das bei Firmenmeldungen nicht vom Firmennamen kommen kann
const FIRM_KEYWORDS = new Set(['proteste', 'sport', 'wetter', 'krise']);

/** Branche → Kategorie und bevorzugte Firmensitze */
export const SECTOR_CAT = {
  tech: 'technik', telecom: 'technik', energy: 'energie', utilities: 'energie', auto: 'verkehr', banks: 'boerse', pharma: 'gesundheit',
  health: 'gesundheit', consumer: 'konsum', industry: 'firmen', defense: 'firmen', realestate: 'bau', logistics: 'handel', media: 'firmen', materials: 'firmen',
};
export const SECTOR_HQ = {
  tech: ['glasturm', 'campus'], telecom: ['glasturm', 'medienhaus'], energy: ['energiesitz'], utilities: ['energiesitz'], banks: ['bankturm', 'glasturm'],
  pharma: ['campus'], health: ['campus'], consumer: ['handelshaus'], industry: ['werk'], materials: ['werk'], defense: ['werk'], auto: ['werk'],
  logistics: ['logistiksitz'], media: ['medienhaus'], realestate: ['glasturm'],
};
// Rubrik der Nachrichtenliste (newscat.js) → Kategorie
const NEWSCAT = { politik: 'politik', zentralbank: 'boerse', konjunktur: 'handel', rating: 'boerse', energie: 'energie', krypto: 'technik', unternehmen: 'firmen', boerse: 'boerse', redaktion: 'generic', spielwelt: 'generic' };
const ID_CAT = [[/^(tour|battle|season|liga|bw)-/, 'sport'], [/^(halt|recall|idx|ipo)-/, 'boerse'], [/^(cb|fg|rating|crate)-/, 'boerse'], [/^(bill|pol|wahl|mv|duell|wk|budget|haushalt)-/, 'politik'],
  [/^(energie|gas|gasrep|oil)-/, 'energie'], [/^weiz/, 'agrar'], [/^(macro|pmi|chain)-/, 'handel'], [/^crypto-/, 'technik']];

/** Kategorie einer Meldung; o.sector = Branche des Symbols (falls bekannt), o.cat = Rubrik aus newscat.js */
export function newsCategory(n, o = {}) {
  const title = String(n?.title ?? '').toLowerCase();
  const id = String(n?.id ?? '');
  const firm = !!n?.symbol;
  for (const [k, re] of KEYWORDS) if ((!firm || FIRM_KEYWORDS.has(k)) && re.test(title)) return k;
  for (const [re, k] of ID_CAT) if (re.test(id)) return k;
  const sec = o.sector ?? n?.sectors?.[0];
  if (firm) {
    // Firmenmeldungen: meist der Firmensitz nach Branche, manchmal ein Motiv der Branche
    return sec && SECTOR_CAT[sec] && hash(`${id}|sec`) % 5 < 2 ? SECTOR_CAT[sec] : 'firmen';
  }
  if (sec && SECTOR_CAT[sec]) return SECTOR_CAT[sec];
  const nc = o.cat ? NEWSCAT[o.cat] : null;
  if (nc && nc !== 'generic') return nc;
  if (n?.real === true) return (n.sentiment ?? 0) < -0.4 ? 'krise' : 'generic';
  return nc ?? 'generic';
}

/**
 * Startwert, Motive, Stimmung und Bildzeichen einer Meldung für planScene(). Der Bildbezug kommt aus newsmatch.js
 * (Thema → passende Motive, Hintergründe, Tageszeiten, Bildzeichen). Mit o.category nur die Kategorie (ohne Bildbezug).
 * o: { sector, cat, category, name, mark, firmSector }
 */
export function newsSpec(n, o = {}) {
  const seed = String(n?.id ?? n?.title ?? '');
  const sec = o.sector ?? n?.sectors?.[0] ?? null;
  const mood = Math.max(-1, Math.min(1, Number(n?.sentiment ?? o.mood ?? 0) || 0));
  if (o.category) return { seed, category: o.category, mood, sector: sec, prefer: o.category === 'firmen' && sec ? SECTOR_HQ[sec] : undefined };
  const mt = matchNews(n, o);
  const cat = mt.motifs[0].split(':')[0];
  return { seed, category: cat, mood, sector: sec, motifs: mt.motifs, bgs: mt.bgs ?? undefined, tods: mt.tods ?? undefined, cue: mt.cue, topic: mt.topic, desc: mt.desc || undefined, fam: mt.fam, level: mt.level, fallback: mt.fallback };
}

/**
 * Startwert, Motive und Stimmung eines Zeitungsartikels für planScene() (articlePlan im Spiel, articleScenePlan am E-Ink,
 * Bildmodell am Server): Bildbezug aus Kicker, Überschrift und Text (newsmatch.js); passt nichts, die vorgegebene Kategorie.
 * o: { seed, category, mood, sector, name }
 */
export function articleSpec(a, { seed, category, mood = 0, sector, name } = {}) {
  const n = { id: seed ?? a?.title ?? '', title: `${a?.kicker ?? ''} ${a?.title ?? ''}`, text: a?.text ?? '', symbol: a?.symbol ?? null, sentiment: mood };
  const mt = matchNews(n, { sector, name });
  if (mt.fallback) return { seed: n.id, category: category ?? 'generic', mood };
  return { seed: n.id, category: mt.motifs[0].split(':')[0], mood, motifs: mt.motifs, bgs: mt.bgs ?? undefined, tods: mt.tods ?? undefined, cue: mt.cue, topic: mt.topic, desc: mt.desc || undefined };
}

/** Titelseite der Schlussglocke: Rubrik → Kategorie der Nebengeschichten, Reihenfolge der Nebengeschichten */
export const FRONT_CAT = { politics: 'politik', events: 'krise', players: 'sport', pop: 'proteste', budget: 'politik', feature: 'firmen', weekend: 'boerse', week: 'boerse', next: 'boerse' };
export const FRONT_KEYS = ['politics', 'events', 'players', 'pop', 'budget', 'feature', 'weekend'];
/**
 * Bilder der Titelseite einer Ausgabe (press.js frontHtml im Spiel, imagegen.js am Server): Aufmacher und bis zu zwei
 * Nebengeschichten mit Startwert, Kategorie und Stimmung. → [{key: 'lead'|Rubrik, a: Artikel, seed, category, mood}]
 */
export function frontSpecs(x) {
  const lead = x?.lead;
  if (!lead || typeof lead !== 'object') return [];
  const mood = Math.max(-1, Math.min(1, (Number(x.index?.change) || 0) / 1.5));
  const out = [{ key: 'lead', a: lead, seed: `${x.id}|lead`, category: lead.symbol ? 'firmen' : 'boerse', mood }];
  for (const k of FRONT_KEYS.filter((k) => x[k]?.title && x[k]?.text).slice(0, 2)) {
    out.push({ key: k, a: x[k], seed: `${x.id}|${k}`, category: FRONT_CAT[k] ?? 'generic', mood: k === 'events' || k === 'pop' ? Math.min(0, mood) : mood * 0.5 });
  }
  return out;
}

/** Kennzeichen einer Kombination (Motiv, Hintergrund, Palette, Tageszeit) */
export const comboOf = (p) => ({ m: `${p.cat}:${p.motif}`, bg: p.bg, pal: p.pal, tod: p.tod });
/** zu ähnlich? gleiches Motiv mit gleichem Hintergrund oder gleicher Palette, oder gleicher Hintergrund mit gleicher Palette */
export function clash(a, b) {
  if (!a || !b) return false;
  return (a.m === b.m && (a.bg === b.bg || a.pal === b.pal)) || (a.bg === b.bg && a.pal === b.pal);
}

/**
 * Plan mit Abstand zu den letzten Bildern: variant 0, 1, 2 … bis keine Kollision mit `recent` (Liste von comboOf).
 * fixed: bekannte Variante (aus dem Gedächtnis) – gilt, solange sie nicht mit den Nachbarn kollidiert.
 */
export function planWithDistance(spec, recent = [], { fixed, max = 12, w, h } = {}) {
  const ok = (p) => { const k = comboOf(p); return !recent.some((r) => clash(r, k)); };
  if (Number.isInteger(fixed)) { const p = planScene({ ...spec, variant: fixed, w, h }); if (ok(p)) return p; }
  let p;
  for (let v = 0; v < max; v++) {
    p = planScene({ ...spec, variant: v, w, h });
    if (ok(p)) return p;
  }
  return p;
}

/**
 * Pläne für eine Folge von Meldungen (Feed-Reihenfolge): jede Meldung hält Abstand zu den `window` vorigen.
 * memo: Map oder Objekt id → Variante (Gedächtnis des Geräts); neu gewählte Varianten werden dort eingetragen.
 * seedRecent: Kombinationen, die zuletzt woanders gezeigt wurden (z. B. aus localStorage).
 */
export function planFeed(items, { memo = new Map(), window = 3, seedRecent = [], spec = newsSpec, w, h } = {}) {
  const out = [];
  const recent = [...seedRecent];
  const get = (id) => (memo instanceof Map ? memo.get(id) : memo[id]);
  const set = (id, v) => { if (memo instanceof Map) memo.set(id, v); else memo[id] = v; };
  for (const n of items) {
    const id = String(n?.id ?? n?.title ?? '');
    const known = get(id);
    const p = planWithDistance(spec(n), recent.slice(-window), { fixed: known, w, h });
    if (known !== p.variant) set(id, p.variant);
    out.push(p);
    recent.push(comboOf(p));
  }
  return out;
}
