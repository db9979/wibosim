// Einmalige Umstellung beim Laden (game/persist.js, Merker g.repairs.places): Früher trugen die Firmensitze echte
// Städtenamen. Seitdem liegen alle Sitze in Wiborien (public/js/art/places.js). Ältere Spielstände haben die alten
// Namen noch in den Spielerfirmen (pf.hq, Aktiendefinition def.hq, Töchter), in Börsengängen und Abspaltungen
// (angekündigt, gelistet, Verlauf) und in den Aktien selbst. Diese Umstellung ersetzt jeden alten Sitz fest durch
// seinen neuen (ALT_ZU_NEU), damit Gründungsprüfung, Karte und Firmengeschichte weiter passen. Dazu werden Namen von
// Börsenneulingen mit echten Landschaften umbenannt, die vorgefertigte Beschreibung der Rivalen-Startups („… aus Ort,“)
// angepasst und Firmengeschichten mit einem alten Sitz im Text neu als Vorlage angelegt. Alte Meldungen bleiben.
// Die echten Namen stehen nur hier, als Schlüssel der Zuordnung.
import { SITZE } from '../public/js/art/places.js';

/** alter Sitz (echte Stadt) → neuer Sitz in Wiborien */
export const ALT_ZU_NEU = Object.freeze({
  'Berlin': 'Hallerbrück', 'Frankfurt am Main': 'Münzenau', 'Bonn': 'Funkenried', 'Darmstadt': 'Kristallbrunn', 'Köln': 'Turmhausen',
  'Bochum': 'Ziegelwerden', 'Leipzig': 'Lerchwald', 'München': 'Löwenhall', 'Martinsried': 'Hellried', 'Dresden': 'Glanzburg',
  'Saarbrücken': 'Kalmhagen', 'Potsdam': 'Parkstedt',
  'Hamburg': 'Ankerstedt', 'Bremerhaven': 'Gezeitenkoog', 'Bremen': 'Sternmünde', 'Kiel': 'Seewindhaven', 'Stralsund': 'Boddenwiek',
  'Rostock': 'Kutterbrück',
  'Duisburg': 'Schleusenhafen', 'Stuttgart': 'Eisenwangen', 'Dortmund': 'Zechenfeld', 'Ludwigshafen': 'Laugenhafen',
  'Wuppertal': 'Färberbrück', 'Schweinfurt': 'Kugelmühl', 'Essen': 'Schachtenau', 'Augsburg': 'Webersfeld',
  'Mannheim': 'Salbeihain', 'Hannover': 'Knotenstedt', 'Kassel': 'Mittelweiden', 'Jena': 'Linsenbrück', 'Freiburg': 'Rebenhalde',
  'Ulm': 'Spatzenau', 'Bamberg': 'Hopfenbrück', 'Heidelberg': 'Lesehain', 'Bielefeld': 'Ruhwiesen', 'Nürnberg': 'Trichterburg',
  'Würzburg': 'Traubenwang', 'Erfurt': 'Blütenroda', 'Heilbronn': 'Kelterhain',
  'Chemnitz': 'Klöppelgrund', 'Gotha': 'Quellenstein', 'Fulda': 'Hügelfurt', 'Tuttlingen': 'Nadelwang', 'Herford': 'Tischlerau',
  'Kempten': 'Almbrück', 'Michelstadt': 'Hahnenbrunn', 'Regensburg': 'Domhausen',
  'Halle (Saale)': 'Ährenstedt', 'Cottbus': 'Sonnwiesen', 'Magdeburg': 'Kornhagen', 'Osnabrück': 'Krähenmoor', 'Paderborn': 'Sandquell',
});

/** Namensteile von Börsenneulingen (ipo.js) mit echten Landschaften → neuer Namensteil */
export const NAME_ALT_ZU_NEU = Object.freeze({
  'Batteriewerk Lausitz': 'Batteriewerk Moorland', 'Fahrwerk Hessen': 'Fahrwerk Mitte', 'Lasertechnik Rhein': 'Lasertechnik Kessel',
  'Pumpenwerk Saar': 'Pumpenwerk Talgrund', 'Satcom Alpen': 'Satcom Bergland', 'Kunststoffwerk Lahn': 'Kunststoffwerk Mühlhagen',
});

for (const [alt, neu] of Object.entries(ALT_ZU_NEU)) if (!Object.hasOwn(SITZE, neu)) throw new Error(`placemigrate: ${neu} (für ${alt}) fehlt in places.js`);

const esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ALT = Object.keys(ALT_ZU_NEU).sort((a, b) => b.length - a.length);
/** alter Sitz nach einer Ortspräposition im Fließtext („in Hamburg“, „aus Halle (Saale)“) */
const TEXT_RE = new RegExp(`(?<![\\p{L}])(?:in|aus|nach|von|bei)\\s+(?:${ALT.map(esc).join('|')})(?![\\p{L}])`, 'u');
/** vorgefertigte Beschreibung der Rivalen-Startups (firmbot.js): „…-Startup aus Ort, gegründet …“ */
const BOT_DESC_RE = new RegExp(`(-Startup aus )(${ALT.map(esc).join('|')})(,)`, 'gu');
const SKIP = new Set(['g', 'candles', 'tape', 'book', 'flow', 'orders']);

/** Text mit einem alten Sitz nach einer Ortspräposition? */
export const hasOldPlace = (t) => TEXT_RE.test(String(t ?? ''));

/** Einen Firmennamen umstellen (nur die bekannten Namensteile) */
export function renameName(name) {
  let s = String(name ?? '');
  for (const [alt, neu] of Object.entries(NAME_ALT_ZU_NEU)) if (s === alt || s.startsWith(`${alt} `)) s = neu + s.slice(alt.length);
  return s;
}

/**
 * Alte Sitze, Namen und Beschreibungen in einem Datenbaum umstellen (Objekte, Felder, Maps; Zyklen und Kerzen,
 * Orderbücher und Rückverweise auf das Spiel werden übersprungen). Liefert die Zahl der Änderungen.
 */
export function migrateTree(root, seen = new WeakSet(), depth = 0) {
  if (!root || typeof root !== 'object' || seen.has(root) || depth > 8) return 0;
  seen.add(root);
  let n = 0;
  if (root instanceof Map || Array.isArray(root) || root instanceof Set) {
    for (const v of root.values()) n += migrateTree(v, seen, depth + 1);
    return n;
  }
  for (const [k, v] of Object.entries(root)) {
    if (typeof v === 'string') {
      if (k === 'hq' && Object.hasOwn(ALT_ZU_NEU, v)) { root[k] = ALT_ZU_NEU[v]; n++; }
      else if ((k === 'name' || k === 'parentName') && renameName(v) !== v) { root[k] = renameName(v); n++; }
      else if (k === 'desc') { const t = v.replace(BOT_DESC_RE, (_, a, alt, c) => `${a}${ALT_ZU_NEU[alt]}${c}`); if (t !== v) { root[k] = t; n++; } }
    } else if (v && typeof v === 'object' && !SKIP.has(k)) n += migrateTree(v, seen, depth + 1);
  }
  return n;
}

/**
 * Einmalige Umstellung eines geladenen Spiels (Merker g.repairs.places). Liefert {changed, stories}: Zahl der
 * umgestellten Felder und der neu angelegten Firmengeschichten.
 */
export function migratePlaces(g) {
  g.repairs ??= {};
  if (g.repairs.places) return { changed: 0, stories: 0 };
  g.repairs.places = Date.now();
  const seen = new WeakSet();
  let changed = 0;
  for (const root of [g.firm?.list, g.firm?.sh, g.ipo?.state, g.spinoff?.state, g.merger?.state, g.stocks]) changed += migrateTree(root, seen);
  // Firmengeschichten mit altem Sitz im Text: neu als Vorlage (die KI-Fassung folgt im Hintergrund, story.js)
  let stories = 0;
  const by = g.story?.by;
  if (by) {
    for (const [sym, st] of Object.entries(by)) if (st && hasOldPlace(JSON.stringify(st))) { delete by[sym]; stories++; }
    if (stories || changed) { try { g.story.ensureAll?.(); } catch (e) { console.warn('[sitze] Firmengeschichten', e.message); } }
  }
  if (changed || stories) {
    if (process.env.NODE_ENV !== 'test') console.log(`[sitze] Firmensitze in Wiborien: ${changed} Felder umgestellt, ${stories} Firmengeschichten neu angelegt`);
    g.metaDirty = true;
  }
  return { changed, stories };
}
