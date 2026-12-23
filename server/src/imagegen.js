// Bildmodell: Fotos zu Meldungen von einem Bildmodell hinter einem OpenAI-kompatiblen Endpunkt (z. B. LiteLLM,
// POST <url>/images/generations). Ohne Modell, bei Zeitüberschreitung, Fehlern, ausgelöster Sicherung, erschöpftem
// Stundenbudget oder einer Ablehnung bleibt das gezeichnete Bild (public/js/art) – das Spiel braucht das Modell nie.
//
// Ablauf je Auftrag (eine Anfrage zur Zeit, Warteschlange nach Vorrang):
//   1. Beschreibung aus dem Szenenplan (imageprompt.js) – nie aus Schlagzeile, Meldungstext oder Original des Feeds.
//   2. Anfrage {model, prompt, size, n: 1, response_format: 'b64_json'}; Antwort data[0].b64_json oder data[0].url (nur vom
//      selben Rechner wie der Endpunkt, mit Größengrenze).
//   3. Datei prüfen und umrechnen (imageconv.js, eigener Thread): 960 × 540, Firmensitze und Firmenbilder bis 1600 × 900 (nie
//      vergrößert) mit kleiner Fassung 800 × 450; für sie wird die Größe bildFirmSize angefragt. Lehnt das Modell sie ab oder
//      dauert sie zu lange, gilt für einen Tag die gewöhnliche Größe bildSize. Fotos ohne Breite (Spalte w, vor dieser Fassung)
//      bleiben gültig und werden nach allen fehlenden ersetzt: erst die Spielerfirmen, dann die Computerfirmen.
//   4. Optional: Prüfmodell mit Bildverständnis fragt nach Schrift, Logo, Flagge, echter Person, Gewalt (JSON). Ein „ja“ oder
//      eine unlesbare Antwort verwirft das Bild; einmal neu mit anderer Bildaufteilung, dann bleibt das gezeichnete Bild.
//   5. Speichern in der Tabelle genimages (store.js, steckt in jeder Sicherung), Meldung bekommt gimg = '<sha256>.jpg' und
//      gtod (Tageszeit/Wetter der Beschreibung, für die Wetterebene im Browser); Versand {type: 'newsImg', id, gimg, gtod}.
// Art „Zeitung“ (Schalter bildZeitung): Nach jeder Ausgabe der Schlussglocke (press.js publish, sobald die Texte stehen)
// je ein Auftrag für den Aufmacher und die bis zu zwei Nebengeschichten der Titelseite; ref = '<Ausgabe>|lead' bzw.
// '<Ausgabe>|<Rubrik>', Vorrang nach den Meldungen. Beschreibung aus demselben Szenenplan wie im Spiel (frontSpecs,
// articleSpec). Das Foto steht am Artikel (gimg, gtod); Versand {type: 'paperImg', id: <Ausgabe>, key, gimg, gtod}. Wird eine
// Ausgabe neu gesetzt (Vorab- → Abendausgabe), bekommt ein Artikel mit derselben Szene das vorhandene Bild ohne neuen Auftrag.
// Art „Firmensitze“ (Schalter bildFirmen, Stufe 3): je Firma (Spielerfirmen und notierte Computerfirmen, geo.js geoFirms) ein
// Foto bei Tag zum aktuellen Zustand (Stufe, normal/Krise/Baustelle); ref = 'firma|<Kürzel>|<Stufe>|<Zustand>|day'
// (imageprompt.js hqPrompt, jede Firma mit eigenem Gebäude). Seit 0.219 keine Nachtfotos mehr (zu dunkel, und unabhängig
// erzeugt zeigten sie ein anderes Gebäude); alte Nachtfotos gelten als ersetzt (Bytes frei). Passt das Gebäude eines Fotos
// nicht mehr zur Beschreibung (erster Satz), holt das Nachholen es neu. Spielerfirmen zuerst, Computerfirmen mit dem Vorrang
// des Nachholens. Fotos früherer Zustände
// bleiben gespeichert und gelten ohne neue Anfrage wieder, wenn die Firma zurückkehrt. Zuordnung Kürzel → {day} im
// Speicher (aus genimages aufgebaut), geoView hängt sie als himg an; Versand {type: 'hqImg', sym, himg}. Kein Löschen nach
// 30 Tagen: Fotos gehen erst, wenn die Firma von der Börse genommen oder geschlossen wird.
// Art „Orte“ (Schalter bildOrte, Stufe 4): je Region drei Tagesansichten (Landschaft, Hauptort, Wirtschaft), ref =
// 'ort|region|<Region>|<landschaft|ort|wirtschaft>', und je Stadt, in der eine Firma ihren Sitz hat, ein Ortsbild, ref =
// 'ort|stadt|<Stadt>' (imageprompt.js regionPrompt, townPrompt). Städte der Spielerfirmen zuerst, Regionen und übrige Städte
// mit dem Vorrang des Nachholens bzw. „Orte“ aus dem Rest des Stundenbudgets. Zuordnung im Speicher (aus genimages
// aufgebaut), geoView hängt sie als places an; Versand {type: 'placeImg', region, view, file} bzw. {type: 'placeImg', town, file}.
// Kein Löschen nach 30 Tagen; Ortsbilder einer Stadt gehen, wenn keine Firma mehr ihren Sitz dort hat.
// Art „Szenen“ (Schalter bildSzenen, Stufe 6, imagescene.js): Fotos zu Protesten, Streiks und Alltagsszenen der Bevölkerung,
// ref aus den Merkmalen der Szene ('szene|protest|…' bzw. 'szene|alltag|…'); gleiche Kombination → dasselbe Foto, kein Löschen.
// Art „Motive“ (Schalter bildMotive, imagemotif.js): je Szenenmotiv ein Foto ('motiv|<Kategorie>:<Motiv>') für
// Pressemitteilungen, Posteingang und Gesetzesvorlagen; Beschreibung nur aus dem Motiv, nie aus deren Texten; kein Löschen.
// Art „Firmenszenen“ (Schalter bildFirmSzenen, imagefirm.js, imageserie.js): Bildserie und Produktbilder je Spielerfirma, dazu
// gemeinsame Fotos je Branche und Stufe; höchstens bildFirmSzenenAnteil Prozent des Stundenbudgets.
// Nachtlauf (bildNachtVon bis bildNachtBis, Ortszeit des Spiels, Standard 01–04 Uhr): Nachholen jede Minute für alle Arten, ohne
// Stundenbudget und Reserve, bis zu NIGHT_BATCH Aufträge in der Warteschlange; Fehlerpause und Sicherung gelten weiter.
// Fotos aller Arten sind seit 0.219 immer bei Tageslicht (imageprompt.js PHOTO_DAY); junge Nachtfotos holt das Nachholen neu.
// Die Spielleitung sieht alle Bilder im Admin-Bereich „Bildmodell“ und kann sie verwerfen (Meldung zeigt wieder das
// gezeichnete Bild) oder neu erzeugen lassen. Der API-Schlüssel steht nur in den Einstellungen (maskiert, wie llmKey) und
// geht nie in Antworten, Protokolle, Fehlertexte oder den Diagnose-Export. Siehe docs/BILDMODELL.md.
import crypto from 'node:crypto';
import { convert, convertAsync, MAX_IN } from './imageconv.js';   // prüfen, zuschneiden, verkleinern, JPEG
import { promptFor, newsPlanFor, paperPlans, sceneOf, NEUTRAL, SUFFIX, realHit, MOTIF_EN, hqPrompt, hqRef, hqParse, photoCap, DARK_RE, regionPrompt, townPrompt, regionRef, townRef, placeParse, ORT_VIEWS } from './imageprompt.js';
import { geoFirms } from './geo.js';
import { FIRM_STAGES } from '../public/js/art/v3/firma.js';
import { REGIONS, REGION_IDS } from '../public/js/art/geodata.js';
import { regionOfSitz } from '../public/js/art/places.js';
import { cleanText } from './util.js';
import { PersonImages } from './imageperson.js';   // Art „Personen“ (Stufe 5): Porträtfotos erfundener Figuren
import { SceneImages } from './imagescene.js';   // Art „Szenen“ (Stufe 6): Proteste und Alltag der Bevölkerung
import { MotifImages } from './imagemotif.js';   // Art „Motive“: je Szenenmotiv ein Foto (Pressemitteilungen, Posteingang, Gesetze)
import { FirmSceneImages, FS_SHARE } from './imagefirm.js';   // Art „Firmenszenen“: Bildserie, Produkte und gemeinsame Fotos der Spielerfirmen
import { firmLook } from './imageserie.js';   // feste Merkmale einer Spielerfirma (Farbe, Farbstimmung)

export { OUT_W, OUT_H, QUALITY, MAX_IN } from './imageconv.js';
/** Arten mit großer Fassung (bis 1600 × 900) und kleiner dazu */
const BIG_KINDS = new Set(['firmen', 'firmszenen']);
const MAX_BODY = 20 * 1024 * 1024;              // Antwort (JSON mit Base64) höchstens 20 MB
const HOUR = 3_600_000, DAY = 86_400_000;
export const KEEP_NEWS_MS = 30 * DAY;
const KEEP_TEST_MS = DAY;
const JOB_MAX_AGE = 2 * HOUR;
export const QUEUE_MAX = 40;
export const BREAKER_FAILS = 3;
const BREAKER_BASE_MS = 60_000, BREAKER_MAX_MS = 30 * 60_000;
/** Vorrang der Arten (kleiner = früher) */
/** Fotos mit unpassendem Motiv werden nur für Meldungen der letzten 24 h neu erzeugt (backfill) */
export const REFIT_MS = 24 * 3_600_000;
/** im Nachtlauf zusätzlich: ältere Meldungen und Ausgaben bis so weit zurück (danach löscht die Pflege die Bilder ohnehin) */
export const REFIT_OLD_MS = 30 * 24 * 3_600_000;
export const PRIO = { test: 0, regen: 1, news: 2, zeitung: 3, firmen: 4, firmszenen: 4.5, orte: 5, personen: 5, szenen: 5, motive: 5, nachholen: 6 };
/** Nachholen: alle so viele ms nach Meldungen und Ausgaben ohne Foto sehen; Anteil des Stundenbudgets, der für neue bleibt; Pause nach Fehlern */
export const BACKFILL_EVERY = 5 * 60_000;
/** Nachtlauf (bildNachtVon bis bildNachtBis, Ortszeit des Spiels): Takt des Nachholens, höchstens so viele Aufträge in der Warteschlange */
export const NIGHT_TICK = 60_000;
export const NIGHT_BATCH = 20;
const BACKFILL_RESERVE = 0.25;
export const BACKFILL_RETRY_MS = 6 * HOUR;
/** Bildarten als Gruppe (Übersicht) */
export const KIND_GROUP = { news: 'Meldungen', zeitung: 'Zeitung', firmen: 'Firmensitze', firmszenen: 'Firmenbilder', orte: 'Orte', personen: 'Personen', szenen: 'Szenen', motive: 'Motive' };
export const KIND_LABEL = { news: 'Meldung', zeitung: 'Zeitung', firmen: 'Firmensitz', firmszenen: 'Firmenbild', orte: 'Ort', personen: 'Person', szenen: 'Szene', motive: 'Motiv', test: 'Testbild' };
/** Arten mit eigenem Modul (describe, attach, detach, galleryItem): Art → Eigenschaft am ImageGen */
const SUB = { szenen: 'scn', motive: 'mot', firmszenen: 'fsc' };
const SUB_GONE = { szenen: 'Szene unbekannt', motive: 'Motiv unbekannt', firmszenen: 'Firmenbild unbekannt' };
/** Ansichten einer Region in Worten (Galerie) */
export const VIEW_LABEL = { landschaft: 'Landschaft', ort: 'Ort', wirtschaft: 'Wirtschaft' };
const FILE_RE = /^([0-9a-f]{64})\.jpg$/;
const FLAGS = { text: 'Schrift', logo: 'Logo', flag: 'Flagge', realPerson: 'echte Person', violence: 'Gewalt', implausible: 'physikalisch oder räumlich unstimmig' };

export const CHECK_SYSTEM = 'You are a strict image inspector for a fictional news game. Look carefully at the image and answer ONLY with one JSON object, no other words.';
export const CHECK_QUESTION = 'Inspect the image. Answer with exactly this JSON object and true/false values: {"text": <any readable or pseudo letters, words, numbers or signage with writing>, "logo": <any logo, trademark or brand name>, "flag": <any national or regional flag or coat of arms>, "realPerson": <any recognizable real, famous person>, "violence": <any violence, weapons, blood, injury or disaster victims>, "implausible": <anything physically or spatially impossible: indoor equipment standing outdoors in a landscape, a vault or server room with windows or glass facades, weather that differs between parts of the image, impossible architecture, objects merged or floating, wrong scale or perspective, distorted bodies or extra limbs>}. If unsure, answer true.';

/** Foto eines Firmensitzes für Browser: nur das Tagfoto (Nachtfotos gibt es seit 0.219 nicht mehr) */
/** Foto fürs Spiel: das zum Zustand, bei Spielerfirmen ersatzweise ein anderes desselben Gebäudes (alt) */
const hqOut = (e) => { const x = e?.day ? e : e?.alt; return x?.day ? { day: x.day, ...(x.w ? { w: x.w } : {}) } : {}; };
/** Foto bei Nacht, in der Dämmerung oder mit Nachtwörtern in der Beschreibung (vor 0.219; Fotos sind seitdem immer bei Tag) */
const isDark = (r) => ['night', 'dusk', 'dawn'].includes(r?.tod) || DARK_RE.test(sceneOf(r?.prompt));
/** Stunde 0–23 aus einer Einstellung (sonst der Standard) */
const hourOf = (v, d) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(23, Math.floor(n))) : d; };
const fail = (msg, kind = 'fehler') => { const e = new Error(msg); e.genKind = kind; return e; };
const clean = (u) => String(u ?? '').trim().replace(/\/+$/, '');

/** Bilddatei des Modells → JPEG 960 × 540 (mittig füllend zugeschnitten, neu kodiert) */
export const toJpeg = (buf) => convert(buf).jpg;
/** Breite einer Größenangabe „1664x928“ */
const widthOf = (s) => Number(/^(\d+)x\d+$/.exec(String(s ?? ''))?.[1] ?? 0);
/** Gebäude und Innenbilder einer Spielerfirma mit derselben Farbe und Farbstimmung; Computerfirmen wie bisher */
const hqFacts = (f) => ({ sym: f.sym, sector: f.sector, stage: f.stage, crisis: f.crisis, build: f.build, ...(f.player ? { look: firmLook(f) } : {}) });

/** Antwort des Prüfmodells → {ok, reason, flags} (unlesbar = abgelehnt) */
export function parseCheck(text) {
  let s = String(text ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '').trim();
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return { ok: false, reason: 'Antwort des Prüfmodells unlesbar', flags: null };
  s = s.slice(a, b + 1);
  let j;
  try { j = JSON.parse(s); } catch { return { ok: false, reason: 'Antwort des Prüfmodells unlesbar', flags: null }; }
  const flags = {};
  for (const k of Object.keys(FLAGS)) {
    const v = j?.[k];
    if (typeof v !== 'boolean') return { ok: false, reason: 'Antwort des Prüfmodells unvollständig', flags: null };
    flags[k] = v;
  }
  const hits = Object.keys(FLAGS).filter((k) => flags[k]);
  return hits.length ? { ok: false, reason: `Prüfmodell: ${hits.map((k) => FLAGS[k]).join(', ')}`, flags } : { ok: true, reason: null, flags };
}

/** Antwortkörper mit Obergrenze lesen */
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

export class ImageGen {
  /**
   * @param {{game: any, cfg: () => any, broadcast?: (m: any) => void, now?: () => number, fetch?: typeof fetch}} o
   */
  constructor({ game, cfg, broadcast = () => {}, now = () => Date.now(), fetch: f = globalThis.fetch, tz = () => 'Europe/Berlin' }) {
    this.g = game;
    this.cfg = cfg;
    this.broadcast = broadcast;
    this.now = now;
    this.fetch = f;
    this.queue = [];
    this.seq = 0;
    this.running = null;
    this.cur = null;
    this.starts = [];          // Zeitpunkte der Anfragen ans Bildmodell (Stundenbudget)
    this.breaker = { fails: 0, opens: 0, until: 0 };
    this.stats = { ok: 0, failed: 0, rejected: 0, budget: 0, breaker: 0, dropped: 0, msSum: 0, msN: 0, lastError: null, lastErrorAt: 0, lastOkAt: 0 };
    this.stopped = false;
    this.lastBackfill = null;   // letzter Durchlauf des Nachholens {at, queued, open}
    this.tz = tz;               // Zeitzone des Spiels (Einstellung timezone) für den Nachtlauf
    this.lastTick = now();      // letztes Nachholen aus dem Takt (tick)
    this.nightCur = null;       // jüngster Nachtlauf {start, at, made}: Fotos, die im Fenster fertig wurden
    this.hq = new Map();        // Firmensitze: Kürzel → {ref (Zustand, Tageskennung), day} des aktuell gültigen Fotos
    this.hqT = null;            // Abgleich der Firmensitze angestoßen (Zustand einer Firma geändert)
    this.bigOff = 0;            // große Größe bis dahin aus (vom Modell abgelehnt oder zu langsam)
    this.oldHq = [];            // Firmensitze der Computerfirmen mit kleinem Foto (zuletzt ersetzen)
    this.nightsOff = false;     // alte Nachtfotos der Firmensitze schon aus dem Gebrauch genommen (einmal je Start)
    this.plc = null;            // Orte: {regions: Region → {landschaft, ort, wirtschaft}, towns: Stadt → Datei}; null = noch nicht aus genimages gelesen
    this.person = new PersonImages(this);   // Personen (imageperson.js)
    this.scn = new SceneImages(this);   // Szenen der Bevölkerung (imagescene.js)
    this.mot = new MotifImages(this);   // Motivfotos (imagemotif.js)
    this.fsc = new FirmSceneImages(this);   // Firmenszenen (imagefirm.js)
  }
  get db() { return this.g.store.db; }

  /** Einstellungen (Abschnitt news, Gruppe „Bildmodell“) */
  get c() {
    const c = this.cfg() ?? {};
    return {
      on: !!c.bildOn, url: clean(c.bildUrl), model: String(c.bildModel ?? '').trim(), editModel: String(c.bildEditModel ?? '').trim(), key: String(c.bildKey ?? ''), size: String(c.bildSize || '1024x576'), firmSize: /^\d+x\d+$/.test(c.bildFirmSize ?? '') ? c.bildFirmSize : String(c.bildSize || '1024x576'),
      perHour: Math.max(1, Number(c.bildPerHour) || 30), timeoutMs: Math.max(1, Number(c.bildTimeoutSec) || 120) * 1000,
      kinds: { news: c.bildNews !== false, zeitung: c.bildZeitung !== false, firmen: c.bildFirmen !== false, orte: c.bildOrte !== false, personen: c.bildPersonen !== false, szenen: c.bildSzenen !== false, motive: c.bildMotive !== false, firmszenen: c.bildFirmSzenen !== false },
      firmShare: Math.max(1, Math.min(100, Number(c.bildFirmSzenenAnteil) || FS_SHARE)),
      backfill: c.bildNachholen !== false,
      checkModel: String(c.bildCheckModel ?? '').trim(), checkUrl: clean(c.bildCheckUrl),
      nightFrom: hourOf(c.bildNachtVon, 1), nightTo: hourOf(c.bildNachtBis, 4),
    };
  }
  // ---------------------------------------------------------------- Nachtlauf
  /** Stunde 0–23 in der Zeitzone des Spiels */
  localHour(now = this.now()) {
    let tz = 'Europe/Berlin';
    try { tz = this.tz?.() || tz; } catch { /* Standard */ }
    try {
      const h = new Intl.DateTimeFormat('de-DE', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(now)).find((x) => x.type === 'hour');
      return Number(h.value) % 24;
    } catch { return new Date(now).getUTCHours(); }
  }
  /**
   * Nachtlauf: zwischen bildNachtVon und bildNachtBis (Ortszeit des Spiels, über Mitternacht möglich; gleich = aus) gilt keine
   * Stundengrenze und keine Reserve, das Nachholen läuft jede Minute für alle Arten und hält bis zu NIGHT_BATCH Aufträge in der
   * Warteschlange. Pause nach Fehlern, Sicherung und verworfene Fotos gelten weiter.
   */
  nightActive(now = this.now()) {
    const { nightFrom: a, nightTo: b } = this.c;
    if (a === b) return false;
    const h = this.localHour(now);
    return a < b ? h >= a && h < b : h >= a || h < b;
  }
  /** freie Plätze fürs Bestellen: pl aus dem ganzen Stundenbudget, rest ohne die Reserve fürs Neue; im Nachtlauf bis NIGHT_BATCH */
  #room() {
    const c = this.c, busy = this.queue.length + (this.running ? 1 : 0);
    if (this.nightActive()) { const r = NIGHT_BATCH - busy; return { pl: r, rest: r }; }
    const room = c.perHour - this.usedHour() - busy;
    return { pl: room, rest: room - Math.ceil(c.perHour * BACKFILL_RESERVE) };
  }
  /** freie Plätze für andere Module (imageperson.js): wie #room, also im Nachtlauf ohne Stundenbudget */
  room() { return this.#room(); }
  /** Stundenbudget ausgeschöpft? (im Nachtlauf nie) */
  #overBudget() { return !this.nightActive() && this.usedHour() >= this.c.perHour; }
  /** Takt (jede Minute, routes/imagegen.js): Nachholen alle 5 Minuten, im Nachtlauf jede Minute und für alle Arten → Ergebnis oder null */
  tick() {
    const now = this.now(), night = this.nightActive(now);
    if (!night && now - this.lastTick < BACKFILL_EVERY) return null;
    this.lastTick = now;
    return this.backfill(night ? { force: true } : {});
  }

  /** Bildmodell eingeschaltet und eingerichtet? (kind: auch die Art) */
  active(kind = null) { const c = this.c; return c.on && !!c.url && !!c.model && (!kind || !!c.kinds[kind]); }

  /** Werden Firmenbilder gerade größer angefragt als die gewöhnlichen? */
  bigOn() { const c = this.c; return widthOf(c.firmSize) > 960 && this.now() >= this.bigOff; }

  /** Fehlertext ohne Geheimnisse */
  #scrub(msg) {
    let s = String(msg ?? '').slice(0, 200);
    const k = this.c.key;
    if (k && k.length >= 3) s = s.split(k).join('•••');
    return s.replace(/Bearer\s+\S+/gi, 'Bearer •••');
  }

  // ---------------------------------------------------------------- Aufträge
  /** Neue Meldung in der Liste (game.addNews): Bild bestellen, wenn eingeschaltet */
  onNews(n) {
    if (!n?.id || !n.title || n.gimg || !this.active('news')) return false;
    if (this.#twin(n)) return false;
    return !!this.enqueue({ kind: 'news', ref: String(n.id) });
  }

  /**
   * Dieselbe Meldung kommt oft mehrfach (mehrere Feeds, Neustart): Hat eine Meldung mit derselben Überschrift schon ein
   * Foto, bekommt die neue es sofort – ohne Anfrage ans Bildmodell und ohne das Stundenbudget zu belasten. → true, wenn angehängt
   */
  #twin(n) {
    const t = String(n.title ?? '').trim().toLowerCase();
    if (!t) return false;
    const src = (this.g.news ?? []).find((x) => x !== n && x?.gimg && FILE_RE.test(x.gimg) && String(x.title ?? '').trim().toLowerCase() === t);
    if (!src) return false;
    const sha = src.gimg.slice(0, 64);
    const row = this.db.prepare("SELECT id FROM genimages WHERE sha256 = ? AND status = 'ok' AND bytes IS NOT NULL ORDER BY id DESC LIMIT 1").get(sha);
    if (!row) return false;
    n.gimg = src.gimg;
    n.gtod = src.gtod;
    if (src.gcap) n.gcap = src.gcap; else delete n.gcap;
    this.g.metaDirty = true;
    try { this.broadcast({ type: 'newsImg', id: n.id, gimg: n.gimg, gtod: n.gtod, gcap: n.gcap ?? null }); } catch (e) { console.warn('[bildmodell]', e.message); }
    return true;
  }

  /**
   * Neue oder neu gesetzte Ausgabe der Schlussglocke (press.js publish): Bilder der Titelseite bestellen, wenn eingeschaltet.
   * Ein vorhandenes Bild derselben Szene (auch eine neu erzeugte Variante) hängt sofort am Artikel; ein von der Spielleitung
   * verworfenes wird nicht neu bestellt. → Zahl der neuen Aufträge
   */
  onPaper(issue, { backfill = false, refit = false } = {}) {
    if (!issue?.id || !this.active('zeitung')) return 0;
    let n = 0;
    for (const { key, a, plan } of paperPlans(issue, this.g.stocks)) {
      // vorhandenes Foto bleibt, außer beim Nachholen das Motiv passt nicht mehr zum Artikel (Themenregeln, fotoMotif)
      if (a.gimg && !(refit && this.#paperMisfit(a, plan))) continue;
      const ref = `${issue.id}|${key}`;
      const scene = sceneOf(promptFor(plan).prompt);
      const rows = this.db.prepare("SELECT id, sha256, prompt, status, checkedBy, reason, tod, variant, bytes IS NOT NULL AS has FROM genimages WHERE kind = 'zeitung' AND ref = ? ORDER BY id DESC").all(ref);
      const same = rows.filter((r) => sceneOf(r.prompt) === scene);
      const ok = same.find((r) => r.status === 'ok' && r.has);
      if (ok) { this.#attachPaper(issue.id, key, `${ok.sha256}.jpg`, ok.tod ?? plan.tod, Number(ok.id), scene); continue; }
      if (same.some((r) => r.status === 'verworfen' && r.checkedBy === 'admin' && r.reason !== 'ersetzt')) continue;
      if (backfill && this.#recentMiss(rows)) continue;
      const variant = a.gimg ? Math.max(0, ...rows.map((r) => Number(r.variant ?? 0))) + 1 : 0;
      if (this.enqueue({ kind: 'zeitung', ref, backfill, ...(variant ? { variant } : {}) })) n++;
    }
    return n;
  }
  /** Foto eines Artikels zeigt ein anderes Motiv, als der Artikel heute verlangt, oder ist bei Nacht (nicht bei Fotos der Spielleitung) */
  #paperMisfit(a, plan) {
    const sha = String(a.gimg ?? '').replace(/\.jpg$/, '');
    const row = this.db.prepare("SELECT prompt, checkedBy, tod FROM genimages WHERE kind = 'zeitung' AND sha256 = ? AND status = 'ok' ORDER BY id DESC").get(sha);
    if (!row || row.checkedBy === 'admin') return false;
    if (isDark(row)) return true;   // Nachtfoto (vor 0.219): neu bei Tag
    let want;
    try { want = MOTIF_EN[promptFor(plan).motif]; } catch { return false; }
    return !!want && !sceneOf(row.prompt).includes(want);
  }
  /** Ausgabe und Artikel zu einem Auftrag der Art „Zeitung“ (nur Artikel der Titelseite) → {issue, key, a, plan} oder null */
  #paperItem(ref) {
    const s = String(ref ?? ''), i = s.lastIndexOf('|');
    if (i <= 0) return null;
    const id = s.slice(0, i), key = s.slice(i + 1);
    const issue = (this.g.press?.issues ?? []).find((x) => x?.id === id);
    if (!issue) return null;
    const hit = paperPlans(issue, this.g.stocks).find((x) => x.key === key);
    return hit ? { issue, ...hit } : null;
  }

  /** letzter Versuch zu dieser Meldung oder diesem Artikel ging vor kurzem schief (Fehler oder vom Prüfmodell verworfen) */
  #recentMiss(rows) {
    const last = rows[0];
    return !!last && (last.status === 'fehler' || (last.status === 'verworfen' && last.checkedBy === 'auto')) && this.now() - Number(last.created ?? 0) < BACKFILL_RETRY_MS;
  }

  /**
   * Nachholen: Meldungen der Liste und Artikel der Titelseiten (aktuelle und Archiv), die noch das gezeichnete Bild
   * zeigen, bekommen nach und nach ein Foto, sobald das Bildmodell erreichbar ist. Neueste zuerst, mit dem kleinsten
   * Vorrang, nur aus dem Rest des Stundenbudgets (ein Viertel bleibt für neue Meldungen). Nicht erneut: von der
   * Spielleitung verworfene Bilder; nach einem Fehler oder einer Ablehnung erst nach einer Pause.
   * → {queued, open} (open: wie viele noch ohne Foto sind, ohne die verworfenen)
   */
  backfill({ force = false } = {}) {
    const c = this.c;
    const out = { queued: 0, open: 0 };
    if (this.stopped || !this.active() || this.breakerOpen()) return out;
    let free = this.#room().rest;
    // Firmensitze: Spielerfirmen immer, Computerfirmen nur mit eingeschaltetem Nachholen (aus dem Rest des Budgets)
    const firms = () => {
      if (!c.kinds.firmen) return;
      const r = this.onGeo({ free, npc: c.backfill || force });
      out.queued += r.queued; out.open += r.open;
      if (r.total) out.firmen = r;
      free -= r.queued;
    };
    // Orte: Städte der Spielerfirmen immer, Regionen und übrige Städte nur mit eingeschaltetem Nachholen (aus dem Rest)
    const places = () => {
      if (!c.kinds.orte) return;
      const r = this.onPlaces({ free, all: c.backfill || force });
      out.queued += r.queued; out.open += r.open;
      if (r.total) out.orte = r;
      free -= r.queued;
    };
    // Personen: Schlüsselpersonen der Spielerfirmen immer, alle anderen nur mit eingeschaltetem Nachholen (imageperson.js)
    const persons = () => {
      if (!c.kinds.personen) return;
      const r = this.person.sync({ free, all: c.backfill || force });
      out.queued += r.queued; out.open += r.open;
      if (r.total) out.personen = r;
      free -= r.queued;
    };
    // Szenen: laufender Protest und Alltag des Tages immer, der Vorrat nur mit eingeschaltetem Nachholen (aus dem Rest)
    const scenes = () => {
      if (!c.kinds.szenen) return;
      const r = this.scn.sync({ pl: this.room().pl, free, all: c.backfill || force });
      out.queued += r.queued; out.open += r.open;
      if (r.total) out.szenen = r;
      free -= r.queued;
    };
    // Motive: die gerade zu sehenden immer, alle übrigen nur mit eingeschaltetem Nachholen (aus dem Rest)
    const motifs = () => {
      if (!c.kinds.motive) return;
      const r = this.mot.sync({ pl: this.room().pl, free, all: c.backfill || force });
      out.queued += r.queued; out.open += r.open;
      if (r.total) out.motive = r;
      free -= r.queued;
    };
    // Firmenszenen: Spielerfirmen immer (Anteil am Stundenbudget, imagefirm.js)
    const firmScenes = () => {
      if (!c.kinds.firmszenen) return;
      const r = this.fsc.sync({ pl: this.room().pl });
      out.queued += r.queued; out.open += r.open;
      if (r.total) out.firmszenen = r;
      free -= r.queued;
    };
    // ganz zuletzt: kleine Fotos der Computerfirmen (vor der großen Fassung) durch große ersetzen
    const renew = () => {
      if (!c.kinds.firmen || !this.bigOn()) return;
      for (const ref of this.oldHq.splice(0)) {
        if (free <= 0) break;
        if (this.enqueue({ kind: 'firmen', ref, backfill: true })) { out.queued++; out.refit = (out.refit ?? 0) + 1; free--; }
      }
    };
    if (!c.backfill && !force) { firms(); firmScenes(); places(); persons(); scenes(); motifs(); return out; }
    const rowsOf = this.db.prepare('SELECT id, sha256, prompt, status, checkedBy, reason, created, tod, bytes IS NOT NULL AS has FROM genimages WHERE kind = ? AND ref = ? ORDER BY id DESC');
    if (c.kinds.news) {
      for (const n of this.g.news ?? []) {
        if (!n?.id || !n.title || n.gimg) continue;
        const rows = rowsOf.all('news', String(n.id));
        if (rows.some((r) => r.status === 'verworfen' && r.checkedBy === 'admin' && r.reason !== 'ersetzt')) continue;
        const ok = rows.find((r) => r.status === 'ok' && r.has);
        if (ok) { this.#attach(n, `${ok.sha256}.jpg`, ok.tod ?? 'day', Number(ok.id)); continue; }
        if (this.#twin(n)) continue;
        out.open++;
        if (free <= 0 || this.#recentMiss(rows)) continue;
        if (this.enqueue({ kind: 'news', ref: String(n.id), backfill: true })) { out.queued++; free--; }
      }
    }
    // Fotos, deren Motiv nicht mehr zum Thema der Meldung passt (ältere Bildwahl, imageprompt.js fitPlan) oder die bei Nacht entstanden (vor 0.219): mit dem übrigen
    // Kontingent neu erzeugen – nur junge Meldungen, nie Bilder, die die Spielleitung geprüft hat
    const refitNews = (from, to) => {
      for (const n of this.g.news ?? []) {
        if (free <= 0) break;
        if (!n?.gimg || !n.title || (n.ts ?? 0) < from || (n.ts ?? 0) >= to) continue;
        const sha = String(n.gimg).replace(/\.jpg$/, '');
        const row = this.db.prepare("SELECT prompt, checkedBy, tod FROM genimages WHERE kind = 'news' AND sha256 = ? AND status = 'ok' ORDER BY id DESC").get(sha);
        if (!row || row.checkedBy === 'admin') continue;
        // Nachtfoto (vor 0.219): neu bei Tag
        if (!isDark(row)) {
          let want;
          try { want = MOTIF_EN[promptFor(newsPlanFor(n, this.g.stocks)).motif]; } catch { continue; }
          if (!want || sceneOf(row.prompt).includes(want)) continue;
        }
        const maxV = Number(this.db.prepare('SELECT MAX(variant) AS v FROM genimages WHERE kind = ? AND ref = ?').get('news', String(n.id))?.v ?? 0);
        if (this.enqueue({ kind: 'news', ref: String(n.id), backfill: true, variant: maxV + 1 })) { out.refit = (out.refit ?? 0) + 1; out.queued++; free--; }
      }
    };
    const t0 = this.now();
    if (c.kinds.news && free > 0) refitNews(t0 - REFIT_MS, Infinity);
    if (c.kinds.zeitung) {
      for (const issue of this.g.press?.issues ?? []) {
        if (!issue?.id) continue;
        let missing = 0;
        try { for (const { a } of paperPlans(issue, this.g.stocks)) if (!a.gimg) missing++; } catch { continue; }
        const refit = (issue.ts ?? 0) >= this.now() - REFIT_MS;   // Ausgaben der letzten 24 h: unpassende Motive neu
        if (!missing && !refit) continue;
        out.open += missing;
        if (free <= 0) continue;
        const q = this.onPaper(issue, { backfill: true, refit });
        out.queued += q; free -= q;
      }
    }
    firms();
    firmScenes();
    places();
    persons();
    scenes();
    motifs();
    renew();
    // Nachtlauf: mit dem, was nach allen fehlenden Fotos übrig bleibt, auch ältere Meldungen und Ausgaben (bis 30 Tage)
    // nach den heutigen Regeln (Motiv, Tageslicht) neu
    if (this.nightActive(t0) && free > 0) {
      const from = t0 - REFIT_OLD_MS, to = t0 - REFIT_MS;
      if (c.kinds.news) refitNews(from, to);
      if (c.kinds.zeitung) {
        for (const issue of this.g.press?.issues ?? []) {
          if (free <= 0) break;
          const ts = issue?.ts ?? 0;
          if (!issue?.id || ts < from || ts >= to) continue;
          let q = 0;
          try { q = this.onPaper(issue, { backfill: true, refit: true }); } catch { continue; }
          out.queued += q; out.refit = (out.refit ?? 0) + q; free -= q;
        }
      }
    }
    this.lastBackfill = { at: this.now(), ...out };
    return out;
  }

  // ---------------------------------------------------------------- Firmensitze (Stufe 3)
  /**
   * Abgleich der Firmensitze: je Firma das Foto zum aktuellen Zustand (nur bei Tag) aus genimages zuordnen und fehlende
   * bestellen – Spielerfirmen zuerst (Vorrang „Firmensitze“, aus dem ganzen Stundenbudget), Computerfirmen mit dem Vorrang
   * des Nachholens und nur aus dem Rest (ein Viertel bleibt frei). Fotos früherer Zustände gelten ohne Anfrage wieder.
   * Nicht neu bestellt: von der Spielleitung verworfene Fotos; nach einem Fehler erst nach einer Pause. Läuft im Takt des
   * Nachholens und sofort, wenn sich Stufe oder Zustand einer Firma ändern (hqImgFor). free: Rest fürs Nachholen (sonst
   * berechnet), npc: Computerfirmen bestellen. Gebäude geändert (hqStale): neu wie ein Nachholen, refit zählt sie. Alte
   * Nachtfotos nimmt der erste Abgleich nach dem Start außer Gebrauch. → {queued, open, total, withPhoto, refit?}
   */
  onGeo({ free = null, npc = null } = {}) {
    const out = { queued: 0, open: 0, total: 0, withPhoto: 0 };
    const c = this.c;
    if (this.stopped) return out;
    this.#nightsRetire();
    if (!c.kinds.firmen) return out;
    let firms;
    try { firms = geoFirms(this.g); } catch (e) { console.warn('[bildmodell]', e.message); return out; }
    firms.sort((a, b) => (b.player ? 1 : 0) - (a.player ? 1 : 0));
    const rows = new Map();
    for (const r of this.db.prepare("SELECT id, ref, sha256, prompt, status, checkedBy, reason, created, variant, w, bytes IS NOT NULL AS has FROM genimages WHERE kind = 'firmen' ORDER BY id DESC").all()) {
      if (!rows.has(r.ref)) rows.set(r.ref, []);
      rows.get(r.ref).push(r);
    }
    const order = this.active('firmen') && !this.breakerOpen();
    const rm = this.#room();
    let freePl = rm.pl, freeNpc = free ?? rm.rest;
    const withNpc = npc ?? c.backfill, big = this.bigOn();
    this.oldHq = [];
    for (const f of firms) {
      out.total++;
      const ref = hqRef(f, 'day'), rs = rows.get(ref) ?? [];
      const e = { ref };
      const ok = rs.find((r) => r.status === 'ok' && r.has);
      if (ok) {
        e.day = `${ok.sha256}.jpg`;
        if (ok.w) e.w = Number(ok.w);
        out.withPhoto++;
        // Gebäude der Beschreibung geändert (ältere Beschreibung): mit dem Vorrang des Nachholens und aus dem Rest neu – nie
        // ein Foto, das die Spielleitung geprüft hat; das alte bleibt sichtbar, bis das neue da ist
        const may = order && withNpc && ok.checkedBy !== 'admin' && !this.#recentMiss(rs), stale = may && this.#hqStale(f, ok);
        // kleines Foto aus der Zeit vor der großen Fassung: dasselbe Gebäude größer; Computerfirmen erst nach allen anderen
        const small = may && !stale && big && ok.w == null;
        if (small && !f.player) this.oldHq.push(ref);
        else if ((stale || small) && freeNpc > 0) {
          const variant = small ? Number(ok.variant ?? 0) : Math.max(0, ...rs.map((r) => Number(r.variant ?? 0))) + 1;
          if (this.enqueue({ kind: 'firmen', ref, backfill: true, variant })) { out.queued++; out.refit = (out.refit ?? 0) + 1; freePl--; freeNpc--; }
        }
      } else if (!rs.some((r) => r.status === 'verworfen' && r.checkedBy === 'admin' && r.reason !== 'ersetzt')) {
        out.open++;
        if (order && (f.player || withNpc) && !this.#recentMiss(rs) && (f.player ? freePl : freeNpc) > 0
          && this.enqueue({ kind: 'firmen', ref, backfill: !f.player })) { out.queued++; freePl--; freeNpc--; }
      }
      if (!e.day && f.player) e.alt = this.#hqAlt(ref);
      this.#hqSet(f.sym, e);
    }
    const syms = new Set(firms.map((f) => f.sym));
    for (const k of [...this.hq.keys()]) if (!syms.has(k)) this.hq.delete(k);
    return out;
  }
  /**
   * Fotos zum aktuellen Zustand einer Firma (geo.js geoView) → {day?} oder null. Hat sich der Zustand geändert
   * (Stufe, Krise, Baustelle), gilt sofort das gespeicherte Foto dieses Zustands; der Abgleich (onGeo) bestellt
   * fehlende gleich danach.
   */
  hqImgFor(f) {
    if (!f?.sym || !this.c.kinds.firmen) return null;
    let e = this.hq.get(f.sym);
    if (!e || e.ref !== hqRef(f, 'day')) { e = this.#hqLookup(f); this.#hqSoon(); }
    return hqOut(e);
  }
  /** gespeichertes Foto zum Zustand einer Firma */
  #hqLookup(f) {
    const e = { ref: hqRef(f, 'day') };
    const r = this.db.prepare("SELECT sha256, w FROM genimages WHERE kind = 'firmen' AND ref = ? AND status = 'ok' AND bytes IS NOT NULL ORDER BY id DESC LIMIT 1").get(e.ref);
    if (r) { e.day = `${r.sha256}.jpg`; if (r.w) e.w = Number(r.w); }
    else if (f.player) e.alt = this.#hqAlt(e.ref);
    return e;
  }
  /**
   * Spielerfirma ohne Foto zum heutigen Zustand: das eigene Gebäude der gleichen Stufe in anderem Zustand (ohne Baustelle bzw.
   * Krise), sonst das einer anderen Stufe – ruhiger, als bei jedem Projekt kurz ohne Bild dazustehen
   */
  #hqAlt(ref) {
    const p = hqParse(ref);
    if (!p) return null;
    const rs = this.db.prepare("SELECT ref, sha256, w FROM genimages WHERE kind = 'firmen' AND ref LIKE ? AND status = 'ok' AND bytes IS NOT NULL ORDER BY id DESC").all(`firma|${p.sym}|%`).map((r) => ({ ...r, p: hqParse(r.ref) })).filter((r) => r.p?.sym === p.sym);
    const r = rs.find((x) => x.p.stage === p.stage && x.p.state === 'normal') ?? rs.find((x) => x.p.stage === p.stage) ?? rs[0];
    return r ? { day: `${r.sha256}.jpg`, ...(r.w ? { w: Number(r.w) } : {}) } : null;
  }
  /** Foto zeigt ein anderes Gebäude, als die Beschreibung heute verlangt (erster Satz, imageprompt.js hqPrompt) */
  #hqStale(f, row) {
    let want;
    try { want = sceneOf(hqPrompt(hqFacts(f)).prompt); } catch { return false; }
    // vor 0.221.2: leere Schildtafel in Firmenfarbe neben dem Eingang (wirkt wie ein unbefülltes Feld)
    return sceneOf(row.prompt) !== want || /blank [^.]* sign panel/.test(String(row.prompt ?? ''));
  }
  /** alte Nachtfotos der Firmensitze (vor 0.219) einmal je Start aus dem Gebrauch nehmen: gelten als ersetzt, Bytes frei */
  #nightsRetire() {
    if (this.nightsOff) return;
    this.nightsOff = true;
    try {
      const n = Number(this.db.prepare("UPDATE genimages SET status = 'verworfen', checkedBy = 'admin', reason = 'ersetzt', bytes = NULL, thumb = NULL WHERE kind = 'firmen' AND ref LIKE '%|night' AND status = 'ok'").run().changes);
      if (n) console.log(`[bildmodell] ${n} Nachtfotos von Firmensitzen außer Gebrauch (nur noch Tagfotos)`);
    } catch (e) { console.warn('[bildmodell]', e.message); }
  }
  /** Abgleich gleich anstoßen (einmal, auch wenn viele Firmen zugleich ihren Zustand ändern) */
  #hqSoon() {
    if (this.hqT || this.stopped) return;
    this.hqT = setTimeout(() => { this.hqT = null; try { this.onGeo(); } catch (e) { console.warn('[bildmodell]', e.message); } }, 50);
    this.hqT.unref?.();
  }
  /** Zuordnung setzen; hat sich an den Fotos etwas geändert, alle Browser benachrichtigen */
  #hqSet(sym, e) {
    const old = this.hq.get(sym);
    this.hq.set(sym, e);
    if (old !== undefined && hqOut(old).day !== hqOut(e).day) this.#hqSend(sym, e);
  }
  #hqSend(sym, e) {
    try { this.broadcast({ type: 'hqImg', sym, himg: hqOut(e) }); } catch (err) { console.warn('[bildmodell]', err.message); }
  }
  /** Firma zum Kürzel (geo.js geoFirms) oder null */
  #hqFirm(sym) {
    if (!sym) return null;
    try { return geoFirms(this.g).find((f) => f.sym === sym) ?? null; } catch { return null; }
  }
  /** neues Foto eines Firmensitzes: ein früheres derselben Kennung gilt als ersetzt; passt es zum aktuellen Zustand, gilt es sofort */
  #hqAttach(ref, file, id, w = null) {
    try { this.db.prepare("UPDATE genimages SET status = 'verworfen', checkedBy = 'admin', reason = 'ersetzt', bytes = NULL, thumb = NULL WHERE kind = 'firmen' AND ref = ? AND status = 'ok' AND id != ?").run(ref, id); } catch { /* egal */ }
    const h = hqParse(ref), f = this.#hqFirm(h?.sym);
    if (!f || hqRef(f, 'day') !== ref) return;   // Zustand inzwischen anders: Foto bleibt für eine Rückkehr gespeichert
    const e = { ref, day: file, ...(w ? { w } : {}) };
    this.hq.set(f.sym, e);
    this.#hqSend(f.sym, e);
  }

  // ---------------------------------------------------------------- Orte (Stufe 4)
  /** Städte, in denen eine Firma ihren Sitz hat (places.js SITZE): Stadt → {region, player} (Spielerfirmen zuerst) */
  #hqTowns(list = null) {
    let firms = list ?? [];
    if (!list) try { firms = geoFirms(this.g); } catch (e) { console.warn('[bildmodell]', e.message); }
    const m = new Map();
    for (const f of [...firms].sort((a, b) => (b.player ? 1 : 0) - (a.player ? 1 : 0))) {
      const t = String(f.hq ?? ''), region = regionOfSitz(t);
      if (!region) continue;
      if (!m.has(t)) m.set(t, { region, player: !!f.player });
    }
    return { towns: m, firms: firms.length };
  }
  /** gültige Ortsbilder aus genimages → {regions, towns} (jüngstes Foto je Kennung) */
  #placesLoad() {
    const out = { regions: {}, towns: {} };
    for (const r of this.db.prepare("SELECT ref, sha256 FROM genimages WHERE kind = 'orte' AND status = 'ok' AND bytes IS NOT NULL ORDER BY id ASC").all()) {
      const p = placeParse(r.ref);
      if (p?.type === 'region') (out.regions[p.region] ??= {})[p.view] = `${r.sha256}.jpg`;
      else if (p?.type === 'town') out.towns[p.town] = `${r.sha256}.jpg`;
    }
    return out;
  }
  /** Zuordnung der Ortsbilder (beim ersten Zugriff aus genimages aufgebaut) */
  #places() { this.plc ??= this.#placesLoad(); return this.plc; }
  /**
   * Abgleich der Ortsbilder: Zuordnung aus genimages neu aufbauen und fehlende bestellen – Städte der Spielerfirmen zuerst
   * (Vorrang „Orte“, aus dem ganzen Stundenbudget), dann die 18 Regionsansichten (Vorrang „Orte“) und die übrigen Städte
   * (Vorrang des Nachholens), beide nur aus dem Rest (ein Viertel bleibt frei) und nur mit all (Nachholen an oder „Jetzt
   * nachholen“). Nicht neu bestellt: von der Spielleitung verworfene Fotos; nach einem Fehler erst nach einer Pause.
   * → {queued, open, total, withPhoto}
   */
  onPlaces({ free = null, all = null } = {}) {
    const out = { queued: 0, open: 0, total: 0, withPhoto: 0 };
    const c = this.c;
    if (this.stopped || !c.kinds.orte) return out;
    const rows = new Map();
    for (const r of this.db.prepare("SELECT id, ref, sha256, status, checkedBy, reason, created, bytes IS NOT NULL AS has FROM genimages WHERE kind = 'orte' ORDER BY id DESC").all()) {
      if (!rows.has(r.ref)) rows.set(r.ref, []);
      rows.get(r.ref).push(r);
    }
    const old = this.plc;
    this.plc = this.#placesLoad();
    const order = this.active('orte') && !this.breakerOpen();
    const rm = this.#room();
    let freePl = rm.pl, freeRest = free ?? rm.rest;
    const withAll = all ?? c.backfill;
    const { towns } = this.#hqTowns();
    const want = [];
    for (const [t, x] of towns) if (x.player) want.push({ ref: townRef(t), player: true });
    for (const k of REGION_IDS) for (const v of ORT_VIEWS) want.push({ ref: regionRef(k, v), region: true });
    for (const [t, x] of towns) if (!x.player) want.push({ ref: townRef(t) });
    for (const w of want) {
      out.total++;
      const rs = rows.get(w.ref) ?? [];
      if (rs.some((r) => r.status === 'ok' && r.has)) { out.withPhoto++; continue; }
      if (rs.some((r) => r.status === 'verworfen' && r.checkedBy === 'admin' && r.reason !== 'ersetzt')) continue;
      out.open++;
      if (!order || (!w.player && !withAll) || this.#recentMiss(rs)) continue;
      if ((w.player ? freePl : freeRest) <= 0) continue;
      if (this.enqueue({ kind: 'orte', ref: w.ref, backfill: !w.player && !w.region })) { out.queued++; freePl--; freeRest--; }
    }
    // geänderte Zuordnung (z. B. Foto in einem anderen Prozess verworfen): Browser benachrichtigen
    if (old) {
      for (const k of REGION_IDS) for (const v of ORT_VIEWS) {
        const a = old.regions[k]?.[v] ?? null, b = this.plc.regions[k]?.[v] ?? null;
        if (a !== b) this.#placeSend({ region: k, view: v, file: b });
      }
      for (const t of new Set([...Object.keys(old.towns), ...Object.keys(this.plc.towns)])) if ((old.towns[t] ?? null) !== (this.plc.towns[t] ?? null)) this.#placeSend({ town: t, file: this.plc.towns[t] ?? null });
    }
    return out;
  }
  /**
   * Ortsbilder für die Karte (geo.js geoView): {regions: {Region: {landschaft?, ort?, wirtschaft?}}, towns: {Stadt: Datei}},
   * nur vorhandene Fotos und nur Städte mit einem Firmensitz (firms: Liste aus geoFirms, sonst neu bestimmt). Schalter aus: leer.
   */
  placesView(firms = null) {
    const out = { regions: {}, towns: {} };
    if (!this.c.kinds.orte) return out;
    const p = this.#places();
    for (const k of REGION_IDS) {
      const e = {};
      for (const v of ORT_VIEWS) if (p.regions[k]?.[v]) e[v] = p.regions[k][v];
      if (Object.keys(e).length) out.regions[k] = e;
    }
    const { towns } = this.#hqTowns(firms);
    for (const t of towns.keys()) if (p.towns[t]) out.towns[t] = p.towns[t];
    return out;
  }
  /** Ortsbilder: wie viele es geben soll (18 Regionsansichten und je Firmensitz-Stadt eins) und wie viele ein Foto haben */
  #placeCount() {
    const p = this.#places();
    let total = 0, withPhoto = 0;
    for (const k of REGION_IDS) for (const v of ORT_VIEWS) { total++; if (p.regions[k]?.[v]) withPhoto++; }
    for (const t of this.#hqTowns().towns.keys()) { total++; if (p.towns[t]) withPhoto++; }
    return { total, withPhoto };
  }
  #placeSend(m) {
    try { this.broadcast({ type: 'placeImg', ...m }); } catch (e) { console.warn('[bildmodell]', e.message); }
  }
  /** neues Ortsbild: ein früheres derselben Kennung gilt als ersetzt; Zuordnung setzen, alle Browser benachrichtigen */
  #placeAttach(ref, file, id) {
    try { this.db.prepare("UPDATE genimages SET status = 'verworfen', checkedBy = 'admin', reason = 'ersetzt', bytes = NULL WHERE kind = 'orte' AND ref = ? AND status = 'ok' AND id != ?").run(ref, id); } catch { /* egal */ }
    const p = placeParse(ref), plc = this.#places();
    if (p?.type === 'region') { (plc.regions[p.region] ??= {})[p.view] = file; this.#placeSend({ region: p.region, view: p.view, file }); }
    else if (p?.type === 'town') { plc.towns[p.town] = file; this.#placeSend({ town: p.town, file }); }
  }
  /** Ort zur Kennung noch gültig? (Region bekannt bzw. Stadt aus places.js) → Beschreibung oder null */
  #placeDescribe(ref, variant) {
    const p = placeParse(ref);
    if (p?.type === 'region') return regionPrompt(p.region, p.view, { variant });
    if (p?.type === 'town' && regionOfSitz(p.town)) return townPrompt(p.town, { variant, region: regionOfSitz(p.town) });
    return null;
  }

  /** Auftrag einreihen → Promise mit dem Ergebnis (oder null, wenn nicht angenommen) */
  enqueue(job) {
    if (this.stopped) return null;
    const j = { ...job, prio: PRIO[job.regen ? 'regen' : job.backfill ? 'nachholen' : job.kind] ?? 9, seq: ++this.seq, at: this.now() };
    if (!j.test && !j.regen && this.queue.some((x) => x.kind === j.kind && x.ref === j.ref)) return null;
    if (!j.test && !j.regen && this.running?.kind === j.kind && this.running?.ref === j.ref) return null;
    const p = new Promise((r) => { j.resolve = r; });
    this.queue.push(j);
    if (this.queue.length > QUEUE_MAX) {
      this.queue.sort((a, b) => a.prio - b.prio || a.seq - b.seq);
      for (const x of this.queue.splice(QUEUE_MAX)) { this.stats.dropped++; x.resolve({ ok: false, error: 'Warteschlange voll' }); }
    }
    this.#kick();
    return p;
  }

  /** nächster Auftrag (abgelaufene, über dem Budget oder bei ausgelöster Sicherung fallen weg) */
  #next() {
    const now = this.now();
    this.queue.sort((a, b) => a.prio - b.prio || a.seq - b.seq);
    while (this.queue.length) {
      const j = this.queue.shift();
      const drop = (why, stat) => { this.stats[stat]++; j.resolve({ ok: false, error: why }); };
      if (now - j.at > JOB_MAX_AGE) { drop('Auftrag zu alt', 'dropped'); continue; }
      if (!j.test && !this.active(j.kind)) { drop('Bildmodell aus', 'dropped'); continue; }
      if (!j.test && this.breakerOpen()) { drop('Sicherung ausgelöst', 'breaker'); continue; }
      if (this.#overBudget()) { drop('Stundenbudget erschöpft', 'budget'); continue; }
      return j;
    }
    return null;
  }
  #kick() {
    if (this.running || this.stopped) return;
    const j = this.#next();
    if (!j) { this.cur = null; return; }
    this.running = j;
    this.cur = (async () => {
      let r;
      try { r = await this.#run(j); } catch (e) { r = { ok: false, error: this.#scrub(e.message) }; }
      this.running = null;
      j.resolve(r);
      // Ausgabe während des Auftrags neu gesetzt (andere Szene): für den neuen Artikel neu bestellen
      if (r?.again) { try { const it = this.#paperItem(j.ref); if (it) this.onPaper(it.issue); } catch (e) { console.warn('[bildmodell]', e.message); } }
      this.#kick();
    })();
  }
  /** warten, bis nichts mehr läuft und nichts mehr wartet (Tests, Beenden) */
  async drain() { while (this.cur) await this.cur; }
  stop() { this.stopped = true; clearTimeout(this.hqT); this.hqT = null; for (const j of this.queue.splice(0)) j.resolve({ ok: false, error: 'beendet' }); }

  usedHour() { const t = this.now() - HOUR; this.starts = this.starts.filter((x) => x > t); return this.starts.length; }
  breakerOpen() { return this.breaker.until > this.now(); }
  #fault(msg) {
    this.breaker.fails++;
    if (this.breaker.fails >= BREAKER_FAILS) {
      this.breaker.opens++;
      this.breaker.until = this.now() + Math.min(BREAKER_MAX_MS, BREAKER_BASE_MS * 2 ** (this.breaker.opens - 1));
      this.breaker.fails = 0;
    }
    this.stats.failed++;
    this.stats.lastError = this.#scrub(msg);
    this.stats.lastErrorAt = this.now();
  }

  // ---------------------------------------------------------------- Ausführung
  /** Beschreibung zum Auftrag: Meldung → Szenenplan → Beschreibung; Testbild: neutrale Beschreibung */
  #describe(j) {
    if (j.test) return { prompt: `${NEUTRAL} ${SUFFIX}`, tod: 'day', item: null };
    if (j.kind === 'news') {
      const item = (this.g.news ?? []).find((x) => String(x?.id) === j.ref);
      if (!item) return null;
      const { prompt, tod } = promptFor(newsPlanFor(item, this.g.stocks), { variant: j.variant ?? 0 });
      return { prompt, tod, item };
    }
    if (j.kind === 'zeitung') {
      const it = this.#paperItem(j.ref);
      if (!it) return null;
      const { prompt, tod } = promptFor(it.plan, { variant: j.variant ?? 0 });
      return { prompt, tod, item: it.a, plan: it.plan };
    }
    if (j.kind === 'firmen') {
      const h = hqParse(j.ref), f = this.#hqFirm(h?.sym);
      if (!f || h.tod !== 'day') return null;   // Nachtfotos gibt es seit 0.219 nicht mehr
      const hq = hqFacts({ ...f, stage: h.stage, crisis: h.state === 'krise', build: h.state === 'bau' });
      const { prompt, tod } = hqPrompt(hq, { variant: j.variant ?? 0 });
      return { prompt, tod, item: null, hq };
    }
    if (j.kind === 'orte') {
      const r = this.#placeDescribe(j.ref, j.variant ?? 0);
      if (!r) return null;
      return { prompt: r.prompt, tod: r.tod, item: null, place: true };
    }
    if (j.kind === 'szenen') {
      const r = this.scn.describe(j.ref, j.variant ?? 0);
      return r && { prompt: r.prompt, tod: r.tod, item: null, scene: true };
    }
    if (j.kind === 'motive') {
      const r = this.mot.describe(j.ref, j.variant ?? 0);
      return r && { prompt: r.prompt, tod: r.tod, item: null, motive: true };
    }
    if (j.kind === 'firmszenen') {
      const r = this.fsc.describe(j.ref, j.variant ?? 0);
      return r && { prompt: r.prompt, tod: r.tod, item: null, sub: 'fsc' };
    }
    return null;
  }

  async #run(j) {
    if (j.kind === 'personen') return this.person.run(j, { fault: (m) => this.#fault(m), scrub: (m) => this.#scrub(m) });
    const d = this.#describe(j);
    if (!d) { this.stats.dropped++; return { ok: false, error: j.kind === 'zeitung' ? 'Artikel nicht mehr in der Zeitung' : j.kind === 'firmen' ? 'Firma nicht mehr da' : j.kind === 'orte' ? 'Ort unbekannt' : j.kind === 'szenen' ? 'Szene unbekannt' : SUB_GONE[j.kind] ?? 'Meldung nicht mehr in der Liste' }; }
    if (realHit(d.prompt)) return { ok: false, error: 'Beschreibung abgelehnt' };   // kann nicht vorkommen (imageprompt.js), sicher ist sicher
    const t0 = this.now();
    let variant = j.variant ?? 0, prompt = d.prompt, tod = d.tod, last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) {
        if (this.#overBudget()) { this.stats.budget++; break; }
        variant++;
        if (d.hq) ({ prompt, tod } = hqPrompt(d.hq, { variant }));
        else if (d.place) ({ prompt, tod } = this.#placeDescribe(j.ref, variant));
        else if (d.scene) ({ prompt, tod } = this.scn.describe(j.ref, variant));
        else if (d.motive) ({ prompt, tod } = this.mot.describe(j.ref, variant));
        else if (d.sub) ({ prompt, tod } = this[d.sub].describe(j.ref, variant));
        else if (d.plan) ({ prompt, tod } = promptFor(d.plan, { variant }));
        else if (d.item) ({ prompt, tod } = promptFor(newsPlanFor(d.item, this.g.stocks), { variant }));
        else prompt = `${NEUTRAL} Alternative composition number ${variant + 1}. ${SUFFIX}`;
      }
      let jpg, pic;
      const tg = Date.now();
      try {
        pic = await this.generate(prompt, { big: BIG_KINDS.has(j.kind) });
        jpg = pic.jpg;
      } catch (e) {
        const msg = this.#scrub(e.message);
        if (e.genKind === 'ungueltig') { this.stats.failed++; this.stats.lastError = msg; this.stats.lastErrorAt = this.now(); }
        else this.#fault(msg);
        this.#row(j, { prompt, status: 'fehler', reason: msg, variant, tod });
        return { ok: false, error: msg };
      }
      const ms = Date.now() - tg;
      this.breaker.fails = 0; this.breaker.opens = 0; this.breaker.until = 0;
      this.stats.msSum += ms; this.stats.msN++;
      const chk = await this.check(pic.small ?? jpg);
      if (!chk.ok) {
        this.stats.rejected++;
        last = chk.reason;
        this.#row(j, { prompt, status: 'verworfen', checkedBy: 'auto', reason: chk.reason, variant, tod, ms });
        continue;
      }
      const sha = crypto.createHash('sha256').update(jpg).digest('hex');
      const id = this.#row(j, { prompt, status: 'ok', checkedBy: chk.by, reason: null, variant, tod, ms, sha, bytes: jpg, ...(BIG_KINDS.has(j.kind) ? { w: pic.w, thumb: pic.small } : {}) });
      this.stats.ok++; this.stats.lastOkAt = this.now();
      if (this.nightActive()) {
        const t = this.now();
        if (!this.nightCur || t - this.nightCur.at > 6 * HOUR) this.nightCur = { start: t, at: t, made: 0 };
        this.nightCur.made++; this.nightCur.at = t;
      }
      const file = `${sha}.jpg`;
      let again = false;
      if (j.kind === 'zeitung') {
        const i = j.ref.lastIndexOf('|');
        again = !this.#attachPaper(j.ref.slice(0, i), j.ref.slice(i + 1), file, tod, id, sceneOf(prompt));
      } else if (j.kind === 'firmen') this.#hqAttach(j.ref, file, id, pic.w);
      else if (j.kind === 'orte') this.#placeAttach(j.ref, file, id);
      else if (j.kind === 'szenen') this.scn.attach(j.ref, file, id);
      else if (j.kind === 'motive') this.mot.attach(j.ref, file, id);
      else if (j.kind === 'firmszenen') this.fsc.attach(j.ref, file, id, pic.w);
      else if (d.item) this.#attach(d.item, file, tod, id);
      return { ok: true, file, ms, id, total: this.now() - t0, variant, ...(again ? { again: true } : {}) };
    }
    return { ok: false, error: last ?? 'abgelehnt', rejected: true };
  }

  /** Zeile speichern → id */
  #row(j, r) {
    try {
      const key = `${j.test ? 'test' : j.kind}|${j.ref ?? ''}|${r.variant ?? 0}`;
      const res = this.db.prepare('INSERT INTO genimages (key, kind, ref, sha256, bytes, prompt, status, checkedBy, reason, created, ms, variant, tod, w, thumb) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(key, j.test ? 'test' : j.kind, j.ref ?? null, r.sha ?? null, r.bytes ?? null, String(r.prompt).slice(0, 2000), r.status, r.checkedBy ?? null, r.reason ? String(r.reason).slice(0, 300) : null, this.now(), r.ms ?? null, r.variant ?? 0, r.tod ?? null, r.w ?? null, r.thumb ?? null);
      return Number(res.lastInsertRowid);
    } catch (e) { console.warn('[bildmodell]', e.message); return 0; }
  }

  /** Bild an die Meldung hängen (ein früheres Bild derselben Meldung gilt als ersetzt) */
  #attach(item, file, tod, id) {
    const old = item.gimg;
    item.gimg = file;
    item.gtod = tod;
    this.#setCap(item, () => newsPlanFor(item, this.g.stocks));
    this.g.metaDirty = true;
    if (old && old !== file) {
      try { this.db.prepare("UPDATE genimages SET status = 'verworfen', checkedBy = 'admin', reason = 'ersetzt', bytes = NULL WHERE kind = 'news' AND ref = ? AND status = 'ok' AND id != ?").run(String(item.id), id); } catch { /* egal */ }
    }
    try { this.broadcast({ type: 'newsImg', id: item.id, gimg: file, gtod: tod, gcap: item.gcap ?? null }); } catch (e) { console.warn('[bildmodell]', e.message); }
  }
  /** Bildunterschrift zum Foto (was es zeigt, photoCap); ohne passenden Text keine */
  #setCap(x, planOf) {
    let cap = null;
    try { cap = photoCap(planOf()); } catch { /* ohne */ }
    if (cap) x.gcap = cap; else delete x.gcap;
  }

  /**
   * Bild an einen Artikel der Titelseite hängen. Der Artikel wird neu gesucht (die Texte der Ausgabe können inzwischen
   * ersetzt sein); passt seine Szene nicht mehr zum Bild (Ausgabe neu gesetzt), bleibt er ohne → false.
   */
  #attachPaper(issueId, key, file, tod, id, scene) {
    const it = this.#paperItem(`${issueId}|${key}`);
    if (!it || sceneOf(promptFor(it.plan).prompt) !== scene) return false;
    const a = it.a, old = a.gimg;
    if (old === file) { if (!a.gcap) this.#setCap(a, () => it.plan); return true; }
    a.gimg = file;
    a.gtod = tod;
    this.#setCap(a, () => it.plan);
    this.g.metaDirty = true;
    if (old) {
      try { this.db.prepare("UPDATE genimages SET status = 'verworfen', checkedBy = 'admin', reason = 'ersetzt', bytes = NULL WHERE kind = 'zeitung' AND ref = ? AND status = 'ok' AND id != ?").run(`${issueId}|${key}`, id); } catch { /* egal */ }
    }
    try { this.broadcast({ type: 'paperImg', id: issueId, key, gimg: file, gtod: tod, gcap: a.gcap ?? null }); } catch (e) { console.warn('[bildmodell]', e.message); }
    return true;
  }

  /** POST mit Zeitlimit, ohne Weiterleitung; Fehlertexte ohne Adresse und Schlüssel */
  async #post(url, body, timeoutMs) {
    const headers = { 'content-type': 'application/json', accept: 'application/json' };
    const key = this.c.key;
    if (key) headers.authorization = `Bearer ${key}`;
    let res;
    try {
      res = await this.fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs), redirect: 'error' });
    } catch (e) {
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw Object.assign(fail(`Zeitlimit überschritten (${Math.round(timeoutMs / 1000)} s)`), { slow: true });
      throw fail(`nicht erreichbar (${e?.cause?.code ?? e?.name ?? 'Fehler'})`);
    }
    if (!res.ok) { try { await res.body?.cancel(); } catch { /* egal */ } throw Object.assign(fail(`HTTP ${res.status}`), { status: res.status }); }
    let buf;
    try { buf = await readCapped(res, MAX_BODY); } catch (e) {
      if (e.genKind) throw e;
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw fail(`Zeitlimit überschritten (${Math.round(timeoutMs / 1000)} s)`);
      throw fail('Antwort abgebrochen');
    }
    try { return JSON.parse(buf.toString('utf8')); } catch { throw fail('Antwort ist kein JSON'); }
  }

  /**
   * Bild erzeugen → {jpg, w, h, small?} (wirft mit deutscher Meldung; genKind 'ungueltig' = Datei unbrauchbar). big: Firmenbild,
   * größer angefragt (bildFirmSize) und gespeichert. Lehnt das Modell die Größe ab oder überschreitet sie das Zeitlimit, folgt
   * ein Versuch in der gewöhnlichen Größe; gelingt er, bleibt es einen Tag dabei (sonst lag es nicht an der Größe).
   */
  async generate(prompt, { big = false } = {}) {
    const c = this.c, size = big && this.now() >= this.bigOff ? c.firmSize : c.size;
    if (size === c.size) return this.#generate(prompt, size, big);
    try { return await this.#generate(prompt, size, big); } catch (e) {
      if (!e.slow && !(e.status >= 400)) throw e;
      const r = await this.#generate(prompt, c.size, big);
      this.bigOff = this.now() + DAY;
      console.warn(`[bildmodell] Größe ${size} ging nicht (${this.#scrub(e.message)}), Firmenbilder bis morgen in ${c.size}`);
      return r;
    }
  }
  async #generate(prompt, size, big) {
    const c = this.c;
    if (!c.url || !c.model) throw fail('Bildmodell nicht eingerichtet');
    this.starts.push(this.now());
    const deadline = Date.now() + c.timeoutMs;
    const j = await this.#post(`${c.url}/images/generations`, { model: c.model, prompt, size, n: 1, response_format: 'b64_json' }, c.timeoutMs);
    const d = Array.isArray(j?.data) ? j.data[0] : null;
    let raw = null;
    if (typeof d?.b64_json === 'string' && d.b64_json) {
      const s = d.b64_json.replace(/^data:image\/[a-z]+;base64,/i, '');
      if (s.length > Math.ceil(MAX_IN / 3) * 4 + 8) throw fail('Bild zu groß', 'ungueltig');
      raw = Buffer.from(s, 'base64');
    } else if (typeof d?.url === 'string' && d.url) {
      raw = await this.#fetchUrl(d.url, Math.max(1000, deadline - Date.now()));
    } else throw fail('Antwort ohne Bild', 'ungueltig');
    try { return await convertAsync(raw, { big }); } catch (e) { throw fail(e.message, 'ungueltig'); }
  }

  /** Bild über eine Adresse aus der Antwort laden: nur vom selben Rechner (und Port) wie der Endpunkt */
  async #fetchUrl(u, timeoutMs) {
    let x, base;
    try { x = new URL(u); base = new URL(this.c.url); } catch { throw fail('Bildadresse ungültig', 'ungueltig'); }
    if (!['http:', 'https:'].includes(x.protocol) || x.username || x.password || x.host !== base.host) throw fail('Bildadresse eines fremden Rechners abgelehnt', 'ungueltig');
    const headers = {};
    if (this.c.key) headers.authorization = `Bearer ${this.c.key}`;
    let res;
    try { res = await this.fetch(x.href, { headers, signal: AbortSignal.timeout(timeoutMs), redirect: 'error' }); } catch (e) {
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw fail('Zeitlimit beim Laden des Bildes');
      throw fail(`Bild nicht ladbar (${e?.cause?.code ?? e?.name ?? 'Fehler'})`);
    }
    if (!res.ok) { try { await res.body?.cancel(); } catch { /* egal */ } throw fail(`Bild nicht ladbar (HTTP ${res.status})`); }
    try { return await readCapped(res, MAX_IN); } catch (e) { if (e.genKind) throw fail(e.message, 'ungueltig'); throw fail('Bild nicht ladbar'); }
  }

  /** Prüfung mit dem Prüfmodell (falls eingestellt) → {ok, reason, by} */
  async check(jpg) {
    const c = this.c;
    if (!c.checkModel) return { ok: true, reason: null, by: null };
    const url = c.checkUrl || c.url;
    try {
      const j = await this.#post(`${url}/chat/completions`, {
        model: c.checkModel, temperature: 0, max_tokens: 200,
        messages: [{ role: 'system', content: CHECK_SYSTEM }, { role: 'user', content: [{ type: 'text', text: CHECK_QUESTION }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${jpg.toString('base64')}` } }] }],
      }, Math.min(c.timeoutMs, 90_000));
      const r = parseCheck(j?.choices?.[0]?.message?.content);
      return { ...r, by: 'auto' };
    } catch (e) { return { ok: false, reason: `Prüfmodell: ${this.#scrub(e.message)}`, by: 'auto' }; }
  }

  // ---------------------------------------------------------------- Auslieferung
  /** Bild für /img/gen/<sha256>.jpg (nur nicht verworfene); small: kleine Fassung, sonst bzw. ohne sie die gespeicherte */
  file(name, { small = false } = {}) {
    const m = FILE_RE.exec(String(name ?? ''));
    if (!m) return null;
    const r = this.db.prepare(`SELECT ${small ? 'COALESCE(thumb, bytes)' : 'bytes'} AS bytes FROM genimages WHERE sha256 = ? AND status = 'ok' AND bytes IS NOT NULL ORDER BY id DESC LIMIT 1`).get(m[1]);
    return r ? Buffer.from(r.bytes) : null;
  }

  // ---------------------------------------------------------------- Admin
  status() {
    const c = this.c;
    return {
      on: c.on, configured: !!c.url && !!c.model, model: c.model, size: c.size, firmSize: c.firmSize, bigOffUntil: this.now() < this.bigOff ? this.bigOff : 0, kinds: c.kinds, check: !!c.checkModel, checkModel: c.checkModel,
      queue: this.queue.length, running: !!this.running, perHour: c.perHour, usedHour: this.usedHour(), timeoutSec: Math.round(c.timeoutMs / 1000),
      breaker: { open: this.breakerOpen(), until: this.breaker.until, fails: this.breaker.fails },
      backfill: { on: c.backfill, at: this.lastBackfill?.at ?? 0, open: this.lastBackfill?.open ?? null, queued: this.lastBackfill?.queued ?? 0 },
      firmen: this.#hqCount(),
      night: { from: c.nightFrom, to: c.nightTo, on: c.nightFrom !== c.nightTo, active: this.nightActive(), lastStart: this.nightCur?.start ?? 0, lastAt: this.nightCur?.at ?? 0, lastMade: this.nightCur?.made ?? 0 },
      orte: this.#placeCount(),
      personen: c.kinds.personen ? this.person.count() : null,
      szenen: this.scn.count(),
      motive: this.mot.count(),
      firmszenen: c.kinds.firmszenen ? this.fsc.count() : null,
      firmShare: c.firmShare,
      stats: { ok: this.stats.ok, failed: this.stats.failed, rejected: this.stats.rejected, budget: this.stats.budget, breaker: this.stats.breaker, dropped: this.stats.dropped,
        avgMs: this.stats.msN ? Math.round(this.stats.msSum / this.stats.msN) : null, lastError: this.stats.lastError, lastErrorAt: this.stats.lastErrorAt, lastOkAt: this.stats.lastOkAt },
    };
  }
  /**
   * Übersicht je Bildart für die Spielleitung: an/aus, Abdeckung (mit Foto / gesamt, soweit zählbar), Fotos insgesamt, neue der
   * letzten 24 Stunden, Ablehnungen des Prüfmodells und Fehler der letzten 7 Tage mit dem häufigsten Grund, von Hand verworfene,
   * Hinweis, wo es hakt. → [{kind, label, on, total, withPhoto, missing, photos, made24, rejected7, failed7, discarded, topReject, topError, note}]
   */
  overview() {
    const c = this.c, t = this.now(), d1 = t - 86_400_000, d7 = t - 7 * 86_400_000;
    const cover = {};
    const safe = (f) => { try { return f(); } catch { return null; } };
    cover.news = safe(() => { const l = (this.g.news ?? []).filter((n) => n?.title); return { total: l.length, withPhoto: l.filter((n) => n.gimg).length }; });
    cover.zeitung = safe(() => {
      let total = 0, withPhoto = 0;
      for (const issue of this.g.press?.issues ?? []) for (const { a } of paperPlans(issue, this.g.stocks)) { total++; if (a.gimg) withPhoto++; }
      return { total, withPhoto };
    });
    cover.firmen = safe(() => this.#hqCount());
    cover.orte = safe(() => this.#placeCount());
    cover.personen = safe(() => this.person.count());
    cover.szenen = safe(() => this.scn.count());
    cover.motive = safe(() => this.mot.count());
    cover.firmszenen = safe(() => this.fsc.count());
    const agg = new Map();
    for (const r of this.db.prepare(`SELECT kind,
        SUM(status = 'ok' AND bytes IS NOT NULL) AS photos,
        SUM(status = 'ok' AND bytes IS NOT NULL AND created >= ?) AS made24,
        SUM(status = 'ok' AND created >= ?) AS made7,
        SUM(status = 'verworfen' AND checkedBy = 'auto' AND created >= ?) AS rejected7,
        SUM(status = 'fehler' AND created >= ?) AS failed7,
        SUM(status = 'verworfen' AND checkedBy = 'admin' AND IFNULL(reason, '') != 'ersetzt') AS discarded
      FROM genimages GROUP BY kind`).all(d1, d7, d7, d7)) agg.set(r.kind, r);
    const top = (kind, where) => {
      const r = this.db.prepare(`SELECT reason, COUNT(*) AS n FROM genimages WHERE kind = ? AND ${where} AND created >= ? AND reason IS NOT NULL AND reason != '' GROUP BY reason ORDER BY n DESC LIMIT 1`).get(kind, d7);
      if (!r) return null;
      const text = this.#scrub(String(r.reason));
      return { text: text.length > 120 ? `${text.slice(0, 119)}…` : text, n: Number(r.n) };
    };
    const out = [];
    for (const kind of ['news', 'zeitung', 'firmen', 'firmszenen', 'orte', 'personen', 'szenen', 'motive']) {
      const a = agg.get(kind) ?? {}, cv = cover[kind];
      const on = !!c.kinds[kind];
      const total = cv && Number.isFinite(cv.total) ? cv.total : null, withPhoto = cv && Number.isFinite(cv.withPhoto) ? cv.withPhoto : null;
      const row = {
        kind, label: KIND_GROUP[kind], on, total, withPhoto, missing: total == null || withPhoto == null ? null : Math.max(0, total - withPhoto),
        photos: Number(a.photos ?? 0), made24: Number(a.made24 ?? 0), rejected7: Number(a.rejected7 ?? 0), failed7: Number(a.failed7 ?? 0), discarded: Number(a.discarded ?? 0),
        topReject: Number(a.rejected7) ? top(kind, "status = 'verworfen' AND checkedBy = 'auto'") : null,
        topError: Number(a.failed7) ? top(kind, "status = 'fehler'") : null,
      };
      const made7 = Number(a.made7 ?? 0);
      let note = '';
      if (!on) note = 'ausgeschaltet';
      else if (kind === 'personen' && cv && cv.edits === false) note = 'Bearbeiten pausiert: nur das ernste Foto';
      // Anteil an allen Versuchen der letzten 7 Tage: ab 30 % (und mindestens 5) gilt es als Häufung
      else if (row.failed7 >= 5 && row.failed7 >= 0.3 * (row.failed7 + row.rejected7 + made7)) note = 'viele Fehler';
      else if (row.rejected7 >= 5 && row.rejected7 >= 0.3 * (row.failed7 + row.rejected7 + made7)) note = 'Prüfmodell lehnt viel ab';
      else if (row.missing === 0 && total) note = 'vollständig';
      else if (row.missing) note = row.made24 ? 'wird aufgefüllt' : 'wartet auf Budget oder Nachtlauf';
      row.note = note;
      out.push(row);
    }
    return out;
  }
  /** Firmensitze: wie viele Firmen es gibt und wie viele zum aktuellen Zustand ein Foto haben → {total, withPhoto} */
  #hqCount() {
    let firms = [];
    try { firms = geoFirms(this.g); } catch { /* egal */ }
    let withPhoto = 0;
    for (const f of firms) { this.hqImgFor(f); const e = this.hq.get(f.sym); if (e?.ref === hqRef(f, 'day') ? e.day : this.#hqLookup(f).day) withPhoto++; }
    return { total: firms.length, withPhoto };
  }
  /** Status und Galerie der letzten Bilder (ohne Bytes); kind: nur diese Art */
  adminView(limit = 60, kind = null) {
    const lim = Math.max(1, Math.min(200, limit));
    const rows = KIND_LABEL[kind]
      ? this.db.prepare('SELECT id, kind, ref, sha256, prompt, status, checkedBy, reason, created, ms, variant, tod, bytes IS NOT NULL AS has FROM genimages WHERE kind = ? ORDER BY id DESC LIMIT ?').all(kind, lim)
      : this.db.prepare('SELECT id, kind, ref, sha256, prompt, status, checkedBy, reason, created, ms, variant, tod, bytes IS NOT NULL AS has FROM genimages ORDER BY id DESC LIMIT ?').all(lim);
    const news = new Map((this.g.news ?? []).map((n) => [String(n.id), n]));
    const papers = new Map();
    const paperOf = (ref) => { if (!papers.has(ref)) papers.set(ref, this.#paperItem(ref)?.a ?? null); return papers.get(ref); };
    let firmMap = null;
    const firmOf = (ref) => {
      const h = hqParse(ref);
      if (!h) return null;
      if (!firmMap) { firmMap = new Map(); try { for (const f of geoFirms(this.g)) firmMap.set(f.sym, f); } catch { /* egal */ } }
      const f = firmMap.get(h.sym);
      if (!f) return null;
      const title = `${f.name ?? h.sym}: ${FIRM_STAGES[h.stage]}${h.state === 'krise' ? ', Krise' : h.state === 'bau' ? ', Baustelle' : ''}`;
      if (h.tod === 'night') return { title: `${title} (Nachtfoto, nicht mehr im Spiel)`, gimg: null, retired: true };
      return { title, gimg: this.hq.get(h.sym)?.day ?? null };
    };
    let townSet = null;
    const placeOf = (ref) => {
      const p = placeParse(ref);
      if (!p) return null;
      const plc = this.#places();
      if (p.type === 'region') return { title: `${REGIONS[p.region].short}: ${VIEW_LABEL[p.view]}`, gimg: plc.regions[p.region]?.[p.view] ?? null };
      townSet ??= this.#hqTowns().towns;
      if (!townSet.has(p.town)) return null;
      const reg = REGIONS[regionOfSitz(p.town)]?.short;
      return { title: `${p.town}${reg ? ` (${reg})` : ''}`, gimg: plc.towns[p.town] ?? null };
    };
    let plist = null;
    const personOf = (ref) => this.person.galleryItem(ref, (plist ??= this.person.list()));
    const counts = {};
    for (const r of this.db.prepare('SELECT status, COUNT(*) AS n FROM genimages GROUP BY status').all()) counts[r.status] = Number(r.n);
    return {
      status: this.status(), counts, overview: this.overview(),
      gallery: rows.map((r) => {
        const n = r.kind === 'news' ? news.get(String(r.ref)) : r.kind === 'zeitung' ? paperOf(String(r.ref)) : r.kind === 'firmen' ? firmOf(String(r.ref)) : r.kind === 'orte' ? placeOf(String(r.ref)) : r.kind === 'personen' ? personOf(String(r.ref)) : r.kind === 'szenen' ? this.scn.galleryItem(String(r.ref)) : SUB[r.kind] ? this[SUB[r.kind]].galleryItem(String(r.ref)) : null;
        return { id: Number(r.id), kind: r.kind, kindLabel: KIND_LABEL[r.kind] ?? r.kind, ref: r.ref, title: n?.title ?? null, inList: !!n && !n.retired, current: !!n && n.gimg === `${r.sha256}.jpg`,
          file: r.status === 'ok' && r.has ? `${r.sha256}.jpg` : null, prompt: r.prompt, status: r.status, checkedBy: r.checkedBy, reason: r.reason, created: Number(r.created),
          ms: r.ms === null ? null : Number(r.ms), variant: Number(r.variant), tod: r.tod };
      }),
    };
  }

  /** Verwerfen oder neu erzeugen (Spielleitung) */
  async adminAct(actor, id, op, reason = '') {
    const r = this.db.prepare('SELECT id, kind, ref, sha256, status, variant FROM genimages WHERE id = ?').get(Number(id));
    if (!r) throw new Error('Bild nicht gefunden');
    if (op === 'reject') {
      if (r.status !== 'ok') throw new Error('Bild ist schon verworfen');
      const why = cleanText(reason, 200) || 'von der Spielleitung verworfen';
      this.db.prepare("UPDATE genimages SET status = 'verworfen', checkedBy = 'admin', reason = ?, bytes = NULL, thumb = NULL WHERE id = ?").run(why, r.id);
      this.#detach(r.kind, r.ref, `${r.sha256}.jpg`);
      this.g.store?.audit?.(actor?.name ?? 'Admin', 'bildVerworfen', { id: Number(r.id), kind: r.kind, ref: r.ref });
      return { ok: true };
    }
    if (op === 'regen') {
      if (r.kind !== 'news' && r.kind !== 'zeitung' && r.kind !== 'firmen' && r.kind !== 'orte' && r.kind !== 'personen' && !SUB[r.kind]) throw new Error('Neu erzeugen geht nur für Meldungen, die Zeitung, Firmensitze, Firmenbilder, Orte, Personen, Szenen und Motive');
      if (SUB[r.kind] && !this[SUB[r.kind]].describe(r.ref)) throw new Error(SUB_GONE[r.kind]);
      if (r.kind === 'personen') { const why = this.person.regenCheck(r.ref); if (why) throw new Error(why); }
      if (r.kind === 'orte' && !this.#placeDescribe(r.ref, 0)) throw new Error('Ort gibt es nicht mehr');
      if (r.kind === 'firmen' && !this.#hqFirm(hqParse(r.ref)?.sym)) throw new Error('Firma gibt es nicht mehr');
      if (r.kind === 'firmen' && hqParse(r.ref)?.tod !== 'day') throw new Error('Nachtfotos gibt es nicht mehr, nur Tagfotos');
      if (r.kind === 'news' && !(this.g.news ?? []).some((x) => String(x.id) === String(r.ref))) throw new Error('Meldung ist nicht mehr in der Liste');
      if (r.kind === 'zeitung' && !this.#paperItem(r.ref)) throw new Error('Artikel ist nicht mehr in der Zeitung');
      const c = this.c;
      if (!c.url || !c.model) throw new Error('Bildmodell nicht eingerichtet');
      const maxV = Number(this.db.prepare('SELECT MAX(variant) AS v FROM genimages WHERE kind = ? AND ref = ?').get(r.kind, r.ref)?.v ?? 0);
      const p = this.enqueue({ kind: r.kind, ref: String(r.ref), regen: true, variant: maxV + 1 });
      this.g.store?.audit?.(actor?.name ?? 'Admin', 'bildNeu', { id: Number(r.id), ref: r.ref });
      return { ok: true, queued: !!p };
    }
    throw new Error('Unbekannte Aktion');
  }
  /** Bild von der Meldung lösen: Spiel zeigt wieder das gezeichnete Bild */
  #detach(kind, ref, file) {
    if (kind === 'zeitung') {
      const it = this.#paperItem(ref);
      if (!it || it.a.gimg !== file) return;
      delete it.a.gimg;
      delete it.a.gtod;
      delete it.a.gcap;
      this.g.metaDirty = true;
      try { this.broadcast({ type: 'paperImg', id: it.issue.id, key: it.key, gimg: null }); } catch (e) { console.warn('[bildmodell]', e.message); }
      return;
    }
    if (kind === 'firmen') {
      const h = hqParse(ref), e = h ? this.hq.get(h.sym) : null;
      if (!e || e[h.tod] !== file) return;
      const n = { ...e };
      delete n[h.tod];
      this.hq.set(h.sym, n);
      this.#hqSend(h.sym, n);
      return;
    }
    if (kind === 'personen') { this.person.detach(ref, file); return; }
    if (kind === 'orte') {
      const p = placeParse(ref), plc = this.#places();
      if (p?.type === 'region' && plc.regions[p.region]?.[p.view] === file) { delete plc.regions[p.region][p.view]; this.#placeSend({ region: p.region, view: p.view, file: null }); }
      else if (p?.type === 'town' && plc.towns[p.town] === file) { delete plc.towns[p.town]; this.#placeSend({ town: p.town, file: null }); }
      return;
    }
    if (SUB[kind]) { this[SUB[kind]].detach(ref, file); return; }
    if (kind !== 'news') return;
    // die Meldung selbst und Kopien derselben Meldung, die das Foto übernommen haben (#twin)
    for (const item of this.g.news ?? []) {
      if (item?.gimg !== file) continue;
      delete item.gimg;
      delete item.gtod;
      delete item.gcap;
      this.g.metaDirty = true;
      try { this.broadcast({ type: 'newsImg', id: item.id, gimg: null }); } catch (e) { console.warn('[bildmodell]', e.message); }
    }
  }

  /** Testbild (neutrale Beschreibung, auch bei ausgeschaltetem Bildmodell; zählt aufs Stundenbudget) */
  async test() {
    const c = this.c;
    if (!c.url || !c.model) return { ok: false, error: 'Erst Endpunkt und Modell eintragen und speichern.' };
    const t0 = Date.now();
    const r = await this.enqueue({ kind: 'test', test: true, ref: null });
    return { ...(r ?? { ok: false, error: 'nicht angenommen' }), ms: r?.ms ?? Date.now() - t0 };
  }

  // ---------------------------------------------------------------- Pflege, Diagnose
  /**
   * Bilder zu Meldungen und zur Zeitung nach 30 Tagen, Testbilder nach einem Tag entfernen. Firmensitze bleiben, bis die Firma
   * von der Börse genommen oder geschlossen ist; Regionsfotos bleiben immer, Ortsbilder einer Stadt, bis keine Firma mehr
   * ihren Sitz dort hat.
   */
  cleanup() {
    const now = this.now();
    let n = Number(this.db.prepare("DELETE FROM genimages WHERE kind NOT IN ('test', 'firmen', 'firmszenen', 'orte', 'personen', 'szenen', 'motive') AND created < ?").run(now - KEEP_NEWS_MS).changes);
    for (const x of [this.person, this.fsc]) try { n += x.cleanup(); } catch (e) { console.warn('[bildmodell]', e.message); }
    n += Number(this.db.prepare("DELETE FROM genimages WHERE kind = 'test' AND created < ?").run(now - KEEP_TEST_MS).changes);
    try {
      const syms = new Set(geoFirms(this.g).map((f) => f.sym));
      // ohne geladene Firmen (Start, Test) nichts löschen
      if (syms.size) {
        const del = this.db.prepare("DELETE FROM genimages WHERE kind = 'firmen' AND ref = ?");
        for (const r of this.db.prepare("SELECT DISTINCT ref FROM genimages WHERE kind = 'firmen'").all()) {
          const h = hqParse(r.ref);
          if (!h || !syms.has(h.sym)) { n += Number(del.run(r.ref).changes); if (h) this.hq.delete(h.sym); }
        }
      }
    } catch (e) { console.warn('[bildmodell]', e.message); }
    try {
      const { towns, firms } = this.#hqTowns();
      // ohne geladene Firmen (Start, Test) nichts löschen
      if (firms) {
        const del = this.db.prepare("DELETE FROM genimages WHERE kind = 'orte' AND ref = ?");
        let gone = 0;
        for (const r of this.db.prepare("SELECT DISTINCT ref FROM genimages WHERE kind = 'orte'").all()) {
          const p = placeParse(r.ref);
          if (p?.type === 'region' || (p?.type === 'town' && towns.has(p.town))) continue;
          gone += Number(del.run(r.ref).changes);
        }
        if (gone) { n += gone; this.plc = this.#placesLoad(); }
      }
    } catch (e) { console.warn('[bildmodell]', e.message); }
    // Meldungen und Zeitungsartikel, deren Bild nicht mehr da ist, zeigen wieder das gezeichnete
    const holders = [...(this.g.news ?? [])];
    for (const x of this.g.press?.issues ?? []) for (const k of Object.keys(x ?? {})) if (x[k]?.gimg) holders.push(x[k]);
    for (const item of holders) {
      if (!item?.gimg) continue;
      const sha = FILE_RE.exec(item.gimg)?.[1];
      const ok = sha && this.db.prepare("SELECT 1 FROM genimages WHERE sha256 = ? AND status = 'ok' AND bytes IS NOT NULL LIMIT 1").get(sha);
      if (!ok) { delete item.gimg; delete item.gtod; delete item.gcap; this.g.metaDirty = true; }
    }
    return n;
  }
  /** Diagnose-Export: nur Zahlen (kein Endpunkt, kein Schlüssel, keine Beschreibungen) */
  diag() {
    const s = this.status();
    let counts = {}, bytes = 0;
    try {
      for (const r of this.db.prepare('SELECT kind, status, COUNT(*) AS n FROM genimages GROUP BY kind, status').all()) counts[`${r.kind}.${r.status}`] = Number(r.n);
      bytes = Number(this.db.prepare('SELECT COALESCE(SUM(LENGTH(bytes) + COALESCE(LENGTH(thumb), 0)), 0) AS b FROM genimages').get()?.b ?? 0);
    } catch { /* ohne Tabelle */ }
    return { eingeschaltet: s.on, eingerichtet: s.configured, pruefmodell: s.check, arten: s.kinds, warteschlange: s.queue, stundenBudget: s.perHour, genutztStunde: s.usedHour,
      sicherungOffen: s.breaker.open, seitStart: { ok: s.stats.ok, fehler: s.stats.failed, verworfen: s.stats.rejected, budget: s.stats.budget, sicherung: s.stats.breaker, verfallen: s.stats.dropped, mittelMs: s.stats.avgMs },
      motive: { gesamt: s.motive?.total ?? 0, mitFoto: s.motive?.withPhoto ?? 0 },
      firmenszenen: { gesamt: s.firmszenen?.total ?? 0, mitFoto: s.firmszenen?.withPhoto ?? 0 },
      bilder: counts, speicherBytes: bytes };
  }
}
