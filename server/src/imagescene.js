// Bildmodell, Art „Szenen“ (Stufe 6, Schalter bildSzenen): Fotos zu den Szenen der Bevölkerung – Proteste und Streiks
// (crowd.js crowd) und ruhiger Alltag (streetScene: Markt, Café, Park je Jahreszeit). Die Kennung kommt aus den Merkmalen
// der gezeichneten Szene (public/js/art/scenespec.js), nicht aus der Protest-ID:
//   szene|protest|<Ort>|<Thema>|<Gruppe>|<Größe>|<Jahreszeit>   und   szene|alltag|<Art>|<Jahreszeit>|<Fassung 1|2>
// Kommt dieselbe Kombination wieder, gilt das gespeicherte Foto ohne neue Anfrage. Fotos bleiben (kein Löschen nach 30 Tagen).
//
// Wer zuerst: der laufende Protest und die Alltagsszene des Tages (Vorrang „Szenen“, aus dem ganzen Stundenbudget, auch bei
// ausgeschaltetem Nachholen); dann mit dem Vorrang des Nachholens und nur aus dem Rest des Stundenbudgets: die Kombinationen
// der Proteste der letzten zehn Handelstage, das Kopfbild „Mein Tag“ (szene|kopf|<Motiv>|<Kulisse>, 4 × 5), die wahrscheinlichen Kombinationen der Gruppen mit schlechter Stimmung (Protest
// droht) und alle Alltagsszenen (3 Arten × 4 Jahreszeiten × 2 Fassungen), die aktuelle Jahreszeit zuerst. Im Nachtlauf ohne
// Stundengrenze (imagegen.js). Zuordnung Kennung → Datei im Speicher (aus genimages), GET /api/sceneimg, Rundruf sceneImg.
//
// Beschreibung nur aus festen Wörterbüchern: dokumentarisches Pressefoto, immer bei Tageslicht (Jahreszeit ja: Schnee,
// Herbstlaub; nie Regen, nie Nacht), friedlich, Schilder und Transparente leer bzw. nur abstrakte Formen in erfundenen Farben,
// keine lesbare Schrift, keine Flaggen echter Länder, keine Polizeigewalt, keine Verletzten. Nie die Überschrift des Protests.
import { SUFFIX, realHit, promptFor } from './imageprompt.js';
import { planScene } from '../public/js/art/scene.js';
import { QUEUE_MAX } from './imagegen.js';   // nur zur Laufzeit gelesen (gegenseitiger Import)
import { protestScene, alltagScene, activeProtest, sceneParse, sceneTitle, sizesFor, placesFor, protestRef, alltagRef, GROUP_TOPIC, kopfRef, kopfBg, KOPF_MOTIFS, KOPF_BGS,
  SCENE_SEASONS, ALLTAG_KINDS, ALLTAG_VARIANTS, SCENE_GROUPS } from '../public/js/art/scenespec.js';

const HOUR = 3_600_000;
/** Pause nach Fehler oder Ablehnung durch das Prüfmodell (wie imagegen.js BACKFILL_RETRY_MS) */
const RETRY_MS = 6 * HOUR;
/** Proteste so vieler Handelstage zurück bestellen (gleiche Kombination kommt oft wieder) */
const RECENT_DAYS = 10;
/** Stimmung (0–100), ab der die wahrscheinlichen Protestszenen einer Gruppe vorab entstehen (Proteste ab etwa 25) */
const MOOD_PREFETCH = 35;

// ---------------------------------------------------------------- Beschreibung
export const PLACE_EN = {
  platz: 'on a large paved town square framed by historic townhouses with plain facades',
  strasse: 'marching down a wide city street between apartment buildings',
  parlament: 'in front of a stately invented parliament building with columns and broad stone steps',
  werk: 'in front of a closed factory gate with brick industrial halls and a chimney behind',
  land: 'on a country road between open fields, with a long column of tractors driving slowly',
};
export const GROUP_EN = {
  arbeit: 'industrial workers in work clothes, high-visibility vests and hard hats',
  rente: 'pensioners, elderly women and men in coats and caps, some with walking sticks',
  unter: 'small business owners, craftspeople in work aprons and shopkeepers',
  jung: 'students and school pupils with backpacks, young people of mixed appearance',
  land: 'farmers in work jackets and caps',
};
export const TOPIC_EN = {
  lohn: 'demonstrating for higher wages', jobs: 'demonstrating to keep their jobs', rente: 'demonstrating for better pensions',
  miete: 'demonstrating for affordable rents', energie: 'demonstrating against high energy and heating prices', preise: 'demonstrating against rising living costs',
  bauern: 'protesting for fair farm incomes and fuel costs', klima: 'demonstrating for climate protection', bildung: 'demonstrating for education and their future',
  mittelstand: 'protesting against red tape and high taxes', allgemein: 'voicing their discontent',
};
const STRIKE_EN = { lohn: 'on a warning strike for higher wages', jobs: 'on strike to keep their jobs' };
export const SIZE_EN = {
  klein: 'a small rally of about thirty',
  mittel: 'a demonstration of several hundred',
  gross: 'a large demonstration of thousands of',
};
const SIZE_TAIL = { klein: '', mittel: '', gross: ', the crowd filling the whole space' };
export const SEASON_EN = {
  fruehling: 'on a mild spring day with fresh green leaves and blossoming trees',
  sommer: 'on a warm summer day with full green trees and bright sunshine',
  herbst: 'on a clear autumn day with colourful leaves on the trees and on the ground',
  winter: 'on a crisp clear winter day with snow on the ground and roofs, people in winter coats, scarves and hats',
};
export const ALLTAG_EN = {
  markt: ['a busy weekly farmers market on a cobbled town square, stalls with plain striped awnings, fruit, vegetables and flowers, shoppers with baskets',
    'a lively market street with bread, cheese and flower stalls in front of old townhouses, people browsing and chatting'],
  cafe: ['a street cafe terrace with small round tables and chairs on the pavement, people chatting over coffee and cake',
    'a pavement cafe on a quiet tree-lined street corner, a waiter serving, guests chatting and relaxing'],
  park: ['a city park with a pond, benches and gravel paths, people strolling and sitting',
    'a wide park lawn with paths and old trees, families, joggers and dog walkers'],
};
const ALLTAG_WINTER = { cafe: 'guests with blankets on their laps, some sitting by the window inside', park: 'snow-covered lawns and paths, the pond partly frozen', markt: 'stalls with warm drinks, people in winter coats' };
export const LIGHT_EN = 'in natural daylight with soft shadows';
export const PEACE_EN = 'Peaceful and orderly, calm faces and raised hands, no police violence, no clashes, no injuries, no weapons, no fire, no smoke bombs.';
export const SIGNS_EN = 'People carry no placards, boards or banners; instead they wave plain coloured cloth flags and wear scarves in invented colours, with no letters, no words, no numbers and no symbols; no flags of real countries.';
/** Satz älterer Beschreibungen (vor 0.221.2) mit leeren Plakaten: solche Fotos werden ersetzt */
export const SIGNS_OLD = 'placards and banners are blank';
const ALLTAG_PLAIN = 'Awnings, umbrellas and shop fronts are plain without any lettering.';
const PEOPLE_EN = 'Only ordinary anonymous people, natural poses, nobody looking into the camera.';
const NEUTRAL_EN = 'Documentary press photo of a peaceful crowd on a town square in an invented small country';
const vary = (variant) => (variant > 0 ? ` Alternative composition number ${variant + 1}, different camera position.` : '');

/** Szenenplan des Kopfbilds „Mein Tag“ wie in today.js, aber immer bei Tag; Stimmung nach dem Motiv */
export const kopfPlan = (motif, bg) => planScene({ seed: `kopf|${motif}|${bg}`, category: 'boerse', motif, bg, tod: 'day', framing: 'wide', w: 320, h: 180, mood: motif === 'stier' ? 0.5 : motif === 'baer' ? -0.5 : 0 });

/** Beschreibung zu einer Kennung (variant > 0: andere Kameraposition) → {prompt, tod: 'day', neutral} oder null */
export function scenePrompt(ref, { variant = 0 } = {}) {
  const p = sceneParse(ref);
  if (!p) return null;
  if (p.type === 'kopf') {
    // Kopfbild „Mein Tag“: dieselbe Beschreibung wie ein Nachrichtenfoto des Motivs (immer bei Tag, ohne Wetter)
    const r = promptFor(kopfPlan(p.motif, p.bg), { variant });
    return { prompt: r.prompt, tod: 'day', neutral: r.neutral };
  }
  let prompt;
  if (p.type === 'protest') {
    const doing = p.group === 'arbeit' && STRIKE_EN[p.topic] && p.place !== 'land' ? STRIKE_EN[p.topic] : TOPIC_EN[p.topic];
    const who = p.place === 'land' && p.group !== 'land' ? `${GROUP_EN[p.group]}, joined by farmers with tractors` : GROUP_EN[p.group];
    prompt = `Documentary press photo of ${SIZE_EN[p.size]} ${who} ${doing}, ${PLACE_EN[p.place]}${SIZE_TAIL[p.size]}, ${SEASON_EN[p.season]}, ${LIGHT_EN}, wide shot from slightly above the crowd. ${PEACE_EN} ${SIGNS_EN}${vary(variant)} ${SUFFIX}`;
  } else {
    const what = ALLTAG_EN[p.kind][p.v - 1];
    const winter = p.season === 'winter' ? `, ${ALLTAG_WINTER[p.kind]}` : '';
    prompt = `Documentary press photo of ${what}${winter}, ${SEASON_EN[p.season]}, ${LIGHT_EN}, calm everyday life in a small invented town. ${PEOPLE_EN} ${ALLTAG_PLAIN}${vary(variant)} ${SUFFIX}`;
  }
  let neutral = false;
  if (realHit(prompt)) { prompt = `${NEUTRAL_EN}, ${LIGHT_EN}. ${PEACE_EN} ${SIGNS_EN}${vary(variant)} ${SUFFIX}`; neutral = true; }
  return { prompt, tod: 'day', neutral };
}

/** Monat 0–11 in der Zeitzone des Spiels */
function monthIn(now, tz) {
  try {
    const m = new Intl.DateTimeFormat('en-US', { timeZone: tz || 'Europe/Berlin', month: 'numeric' }).formatToParts(new Date(now)).find((x) => x.type === 'month');
    return (Number(m.value) + 11) % 12;
  } catch { return new Date(now).getUTCMonth(); }
}

// ---------------------------------------------------------------- Dienst
export class SceneImages {
  /** gen: ImageGen (imagegen.js) */
  constructor(gen) {
    this.gen = gen;
    this.map = null;   // Kennung → Datei (jüngstes gültiges Foto); null = noch nicht aus genimages gelesen
  }
  get db() { return this.gen.db; }
  get g() { return this.gen.g; }
  on() { return !!this.gen.c.kinds.szenen; }
  /** Szenen der Bevölkerung nur mit eingeschalteter Stimmung (sonst zeigt das Spiel keine); Kopfbild „Mein Tag“ mit einem Handelstag */
  #popOn() { return !!this.g.pop?.on; }
  #kopfOn() { return Number.isFinite(this.g.day); }
  needed() { return this.on() && (this.#popOn() || this.#kopfOn()); }

  #load() {
    const m = new Map();
    // Protestfotos mit leeren Plakaten (vor 0.221.2) außer Gebrauch: Zeichnung, bis das neue Foto da ist
    try { this.db.prepare("UPDATE genimages SET status = 'verworfen', checkedBy = 'admin', reason = 'ersetzt', bytes = NULL WHERE kind = 'szenen' AND status = 'ok' AND IFNULL(checkedBy, '') != 'admin' AND instr(prompt, ?) > 0").run(SIGNS_OLD); } catch (e) { console.warn('[bildmodell]', e.message); }
    for (const r of this.db.prepare("SELECT ref, sha256 FROM genimages WHERE kind = 'szenen' AND status = 'ok' AND bytes IS NOT NULL ORDER BY id ASC").all()) if (sceneParse(r.ref)) m.set(r.ref, `${r.sha256}.jpg`);
    return m;
  }
  #map() { this.map ??= this.#load(); return this.map; }
  #send(ref, file) { try { this.gen.broadcast({ type: 'sceneImg', ref, file }); } catch (e) { console.warn('[bildmodell]', e.message); } }

  /** Zustand für die Szenen: Monat (Jahreszeit), Handelstag, Gruppen {id, mood 0–100}, Ereignisse */
  #state() {
    const g = this.g, now = this.gen.now();
    let tz = 'Europe/Berlin';
    try { tz = this.gen.tz?.() || tz; } catch { /* Standard */ }
    const pop = g.pop?.on ? g.pop : null;   // ohne Bevölkerung: nur Alltag
    const groups = pop ? SCENE_GROUPS.map((k) => ({ id: k, mood: Math.round(50 + 50 * (pop.mood?.[k] ?? 0)) })) : [];
    return { month: monthIn(now, tz), day: Number.isFinite(g.day) ? g.day : 0, groups, events: pop ? pop.events ?? [] : [] };
  }

  /**
   * Gewünschte Kennungen, wichtigste zuerst: [{ref, cur}] – cur: laufender Protest bzw. Alltagsszene des Tages (Vorrang
   * „Szenen“), sonst Vorrat (Vorrang des Nachholens)
   */
  wanted() {
    const s = this.#state(), out = [], seen = new Set(), pop = this.#popOn();
    const add = (ref, cur = false) => { if (!seen.has(ref)) { seen.add(ref); out.push({ ref, cur }); } };
    const season = alltagScene(s.day, s.month).season;
    if (pop) {
      const act = activeProtest({ events: s.events }, s.day);
      if (act) add(protestScene(act, s.groups, s.month).ref, true);
      add(alltagScene(s.day, s.month).ref, true);
      for (const e of s.events) {
        if ((e.kind !== 'protest' && e.kind !== 'strike') || !SCENE_GROUPS.includes(e.group) || s.day - (e.day ?? -99) > RECENT_DAYS) continue;
        add(protestScene(e, s.groups, s.month).ref);
      }
    }
    // Kopfbild „Mein Tag“: alle Motive × Kulissen (20), die Kulisse des Tages zuerst
    if (this.#kopfOn()) {
      const bg0 = kopfBg(s.day);
      for (const bg of [bg0, ...KOPF_BGS.filter((x) => x !== bg0)]) for (const m of KOPF_MOTIFS) add(kopfRef(m, bg));
    }
    if (!pop) return out;
    // Gruppen mit schlechter Stimmung: Protest droht – wahrscheinliche Kombinationen vorab (Thema der Gruppe)
    for (const g of [...s.groups].sort((a, b) => a.mood - b.mood)) {
      if (g.mood > MOOD_PREFETCH) continue;
      for (const place of placesFor(g.id)) for (const size of sizesFor(g.id, g.mood)) add(protestRef({ place, topic: GROUP_TOPIC[g.id], group: g.id, size, season }));
    }
    const seasons = [season, ...SCENE_SEASONS.filter((x) => x !== season)];
    for (const se of seasons) for (const v of ALLTAG_VARIANTS) for (const kind of ALLTAG_KINDS) add(alltagRef({ kind, season: se, v }));
    return out;
  }


  /**
   * Abgleich (imagegen.js backfill): Zuordnung neu aus genimages, fehlende Fotos bestellen. pl: Plätze aus dem ganzen
   * Stundenbudget (laufender Protest, Alltag des Tages), free: Rest fürs Nachholen; all: auch den Vorrat bestellen (Nachholen an
   * oder „Jetzt nachholen“). Nicht neu: von der Spielleitung verworfene Fotos; nach Fehler oder Ablehnung erst nach 6 Stunden.
   * → {queued, open, total, withPhoto}
   */
  sync({ pl = 0, free = 0, all = false } = {}) {
    const out = { queued: 0, open: 0, total: 0, withPhoto: 0 };
    if (!this.needed()) return out;
    const rows = new Map();
    for (const r of this.db.prepare("SELECT id, ref, status, checkedBy, reason, created, bytes IS NOT NULL AS has FROM genimages WHERE kind = 'szenen' ORDER BY id DESC").all()) {
      if (!rows.has(r.ref)) rows.set(r.ref, []);
      rows.get(r.ref).push(r);
    }
    const old = this.map;
    this.map = this.#load();
    const order = this.gen.active('szenen') && !this.gen.breakerOpen();
    const now = this.gen.now();
    for (const w of this.wanted()) {
      out.total++;
      const rs = rows.get(w.ref) ?? [];
      if (rs.some((r) => r.status === 'ok' && r.has)) { out.withPhoto++; continue; }
      if (rs.some((r) => r.status === 'verworfen' && r.checkedBy === 'admin' && r.reason !== 'ersetzt')) continue;
      out.open++;
      const last = rs[0];
      const miss = !!last && (last.status === 'fehler' || (last.status === 'verworfen' && last.checkedBy === 'auto')) && now - Number(last.created ?? 0) < RETRY_MS;
      if (!order || miss || (!w.cur && !all)) continue;
      if ((w.cur ? pl : free) <= 0) continue;
      if (this.gen.queue.length >= QUEUE_MAX) continue;   // Warteschlange voll: der Rest beim nächsten Abgleich
      if (this.gen.enqueue({ kind: 'szenen', ref: w.ref, backfill: !w.cur })) { out.queued++; pl--; free--; }
    }
    // geänderte Zuordnung (z. B. in einem anderen Prozess verworfen): Browser benachrichtigen
    if (old) for (const ref of new Set([...old.keys(), ...this.map.keys()])) if ((old.get(ref) ?? null) !== (this.map.get(ref) ?? null)) this.#send(ref, this.map.get(ref) ?? null);
    return out;
  }

  /** Fotos für das Spiel (GET /api/sceneimg): {on, map: {Kennung: Datei}}; Schalter aus: leer */
  view() {
    if (!this.on()) return { on: false, map: {} };
    return { on: true, map: Object.fromEntries(this.#map()) };
  }
  /** Zählerzeile „Szenen: n von m mit Foto“ */
  count() {
    if (!this.needed()) return { total: 0, withPhoto: 0 };
    const m = this.#map(), w = this.wanted();
    return { total: w.length, withPhoto: w.filter((x) => m.has(x.ref)).length };
  }
  /** Beschreibung zum Auftrag (null: Kennung unbekannt) */
  describe(ref, variant = 0) { return scenePrompt(ref, { variant }); }
  /** neues Foto: ein früheres derselben Kennung gilt als ersetzt; Zuordnung setzen, alle Browser benachrichtigen */
  attach(ref, file, id) {
    try { this.db.prepare("UPDATE genimages SET status = 'verworfen', checkedBy = 'admin', reason = 'ersetzt', bytes = NULL WHERE kind = 'szenen' AND ref = ? AND status = 'ok' AND id != ?").run(ref, id); } catch { /* egal */ }
    this.#map().set(ref, file);
    this.#send(ref, file);
  }
  /** Foto verworfen: aus der Zuordnung nehmen, das Spiel zeigt wieder die Zeichnung */
  detach(ref, file) {
    const m = this.#map();
    if (m.get(ref) !== file) return;
    m.delete(ref);
    this.#send(ref, null);
  }
  /** Galerie: Titel in Worten und ob das Foto gerade gilt */
  galleryItem(ref) {
    const title = sceneTitle(ref);
    return title ? { title, gimg: this.#map().get(ref) ?? null } : null;
  }
}

