// Bildmodell, Art „Motive“ (Schalter bildMotive): je Szenenmotiv ein Foto bei Tageslicht für die Stellen, die kein eigenes
// Foto je Text haben – Pressemitteilungen (Spielerfirmen und Computerfirmen), Lesebereich des Posteingangs und das Bild zur
// Gesetzesvorlage. Kennung = Motiv des Plans, den das Spiel zeichnet (public/js/art/motifspec.js, ill.js articlePlan):
//   motiv|<Kategorie>:<Motiv>
// Kein Foto je Mitteilung oder Meldung, und kein Wort aus Pressemitteilung, Posteingang oder Vorlage geht ans Bildmodell:
// Die Beschreibung entsteht nur aus dem Motiv (imageprompt.js promptFor mit einem eigenen Plan, immer bei Tag). Die Texte
// wählen hier am Server nur, welche Motive gerade gebraucht werden. Fotos bleiben (kein Löschen nach 30 Tagen).
//
// Wer zuerst: die Motive, die gerade zu sehen sind – jüngste Pressemitteilungen, Vorlagen im Gesetzgebungsgang, Meldungen der
// letzten Tage im Posteingang (Vorrang „Motive“, aus dem ganzen Stundenbudget, auch bei ausgeschaltetem Nachholen); dann mit
// dem Vorrang des Nachholens und nur aus dem Rest des Stundenbudgets alle übrigen Motive. Im Nachtlauf ohne Stundengrenze
// (imagegen.js). Zuordnung Kennung → Datei im Speicher (aus genimages), GET /api/motifimg, Rundruf motifImg.
import { promptFor, realHit, SUFFIX } from './imageprompt.js';
import { planScene } from '../public/js/art/scene.js';
import { MOTIFS, CAT_LABEL } from '../public/js/art/motifs/index.js';
import { articleSpec } from '../public/js/art/newsart.js';
import { setFirmNames } from '../public/js/art/newsmatch.js';
import { motifKey, firmPressArticle, npcPressArticle, billArticle, inboxArticle, INBOX_PIC_KINDS } from '../public/js/art/motifspec.js';
import { SECTORS } from './world.js';
import { QUEUE_MAX } from './imagegen.js';   // nur zur Laufzeit gelesen (gegenseitiger Import)

const HOUR = 3_600_000, DAY = 86_400_000;
/** Pause nach Fehler oder Ablehnung durch das Prüfmodell (wie imagegen.js BACKFILL_RETRY_MS) */
const RETRY_MS = 6 * HOUR;
/** Pressemitteilungen und Meldungen im Posteingang so weit zurück gelten als „gerade zu sehen“ */
const RECENT_MS = 3 * DAY;
/** höchstens so viele Mitteilungen der Computerfirmen bzw. Meldungen im Posteingang je Abgleich ansehen */
const NPC_MAX = 60, INBOX_MAX = 300;
/** Merker Startwert → Kennung (Plan zu berechnen kostet etwas; Texte ändern sich nicht) */
const MEMO_MAX = 3000;
const REF_RE = /^motiv\|([a-z_]+):([a-z0-9_]+)$/i;
const NEUTRAL_EN = 'Press photo of an ordinary street scene in a small invented city';

/** alle Motive in fester Reihenfolge (Kategorie, Motiv) */
export const ALL_MOTIFS = Object.entries(MOTIFS).flatMap(([c, l]) => l.map((m) => `${c}:${m.k}`));
const KNOWN = new Set(ALL_MOTIFS);
export const motifRef = (key) => `motiv|${key}`;
/** Kennung → Motivschlüssel „<Kategorie>:<Motiv>“ oder null (unbekannt) */
export function motifParse(ref) {
  const m = REF_RE.exec(String(ref ?? ''));
  if (!m) return null;
  const key = `${m[1]}:${m[2]}`;
  return KNOWN.has(key) ? key : null;
}
/** Plan zum Motiv: immer bei Tag, weiter Bildausschnitt, neutrale Stimmung */
export function motifPlan(key) {
  const [category, motif] = String(key).split(':');
  return planScene({ seed: `motiv|${key}`, category, motif, tod: 'day', framing: 'wide', w: 320, h: 180 });
}
/** Beschreibung zu einer Kennung (variant > 0: andere Kameraposition) → {prompt, tod: 'day', neutral} oder null */
export function motifPrompt(ref, { variant = 0 } = {}) {
  const key = motifParse(ref);
  if (!key) return null;
  const plan = motifPlan(key);
  if (motifKey(plan) !== key) return null;   // Motiv nicht erreichbar (kann nicht vorkommen)
  const r = promptFor(plan, { variant });
  let prompt = r.prompt, neutral = r.neutral;
  if (realHit(prompt)) { prompt = `${NEUTRAL_EN}, in natural daylight.${variant > 0 ? ` Alternative composition number ${variant + 1}, different camera position.` : ''} ${SUFFIX}`; neutral = true; }
  return { prompt, tod: 'day', neutral };
}
/** Titel in Worten (Galerie) */
export function motifTitle(ref) {
  const key = motifParse(ref);
  if (!key) return null;
  const [c, k] = key.split(':');
  const m = MOTIFS[c].find((x) => x.k === k);
  return `${CAT_LABEL[c] ?? c}: ${m?.label ?? k}`;
}

// ---------------------------------------------------------------- Dienst
export class MotifImages {
  /** gen: ImageGen (imagegen.js) */
  constructor(gen) {
    this.gen = gen;
    this.map = null;          // Motivschlüssel → Datei (jüngstes gültiges Foto); null = noch nicht aus genimages gelesen
    this.memo = new Map();    // Startwert|Titel → Motivschlüssel
    this.namesSig = '';
  }
  get db() { return this.gen.db; }
  get g() { return this.gen.g; }
  on() { return !!this.gen.c.kinds.motive; }
  /** nur mit laufendem Spiel (Handelstag gesetzt) */
  needed() { return this.on() && Number.isFinite(this.g.day); }

  #load() {
    const m = new Map();
    for (const r of this.db.prepare("SELECT ref, sha256 FROM genimages WHERE kind = 'motive' AND status = 'ok' AND bytes IS NOT NULL ORDER BY id ASC").all()) {
      const k = motifParse(r.ref);
      if (k) m.set(k, `${r.sha256}.jpg`);
    }
    return m;
  }
  #map() { this.map ??= this.#load(); return this.map; }
  #send(key, file) { try { this.gen.broadcast({ type: 'motifImg', key, file }); } catch (e) { console.warn('[bildmodell]', e.message); } }

  /** Firmennamen an den Bildbezug geben (wie ill.js sectorMap im Spiel), damit Wörter im Namen nicht als Thema zählen */
  #names() {
    const st = this.g.stocks;
    if (typeof st?.values !== 'function') return;
    const list = [];
    for (const s of st.values()) if (s && (s.kind === 'stock' || !s.kind) && s.name) list.push(s.name);
    const sig = `${list.length}|${list[0] ?? ''}|${list.at(-1) ?? ''}`;
    if (sig !== this.namesSig) { this.namesSig = sig; this.memo.clear(); setFirmNames(list); }
  }
  /**
   * Motivschlüssel zu Artikelangaben (art/motifspec.js) – derselbe Rechenweg wie im Spiel (ill.js articlePlan): Branche und
   * Name aus dem Kurszettel. → Schlüssel oder ''
   */
  keyOf(x) {
    if (!x?.a?.title) return '';
    const mk = `${x.seed}|${x.a.title}|${x.mood}`;
    const hit = this.memo.get(mk);
    if (hit !== undefined) return hit;
    let key = '';
    try {
      const st = x.a.symbol && typeof this.g.stocks?.get === 'function' ? this.g.stocks.get(x.a.symbol) : null;
      key = motifKey(planScene({ ...articleSpec(x.a, { seed: x.seed, category: x.category, mood: x.mood, sector: st?.sector, name: st?.name }), w: 320, h: 180 }));
    } catch { key = ''; }
    this.memo.set(mk, key);
    if (this.memo.size > MEMO_MAX) this.memo.delete(this.memo.keys().next().value);
    return key;
  }

  /** Artikelangaben der Stellen, die gerade zu sehen sind (neueste zuerst) */
  #current() {
    const g = this.g, now = this.gen.now(), out = [];
    // Pressemitteilungen der Spielerfirmen (firminfo.js: pf.press, Kürzel und Name der Firma)
    for (const pf of g.firm?.list ?? []) {
      if (!pf || pf.status === 'closed') continue;
      for (const x of (pf.press ?? []).slice(0, 6)) if (now - Number(x?.ts ?? 0) < RECENT_MS || x === pf.press[0]) out.push({ ts: Number(x.ts ?? 0), x: firmPressArticle(x, pf.symbol, pf.name) });
    }
    // Ad-hoc- und Pressemitteilungen der Computerfirmen (firmpress.js; öffentliche Form wie im Spiel)
    const fp = g.firmPress;
    for (const it of (fp?.items ?? []).slice(0, NPC_MAX)) {
      let r = null;
      try { r = fp.pub(it, false); } catch { r = null; }
      if (r) out.push({ ts: Number(r.ts ?? 0), x: npcPressArticle(r) });
    }
    // Vorlagen im Gesetzgebungsgang (politics.js; Bild zur Abstimmung)
    for (const e of g.pol?.pipeline ?? []) {
      if (e?.id && e.bill?.title) out.push({ ts: now, x: billArticle(e.id, e.bill, (k) => SECTORS[k]?.name ?? k) });
    }
    // Posteingang: Meldungen mit Nachrichtencharakter der letzten Tage (nur die Kennung wird hier berechnet)
    let n = 0;
    if (g.players && typeof g.players.values === 'function') {
      outer: for (const p of g.players.values()) {
        for (const i of p?.inbox ?? []) {
          if (!INBOX_PIC_KINDS[i?.kind] || now - Number(i.ts ?? 0) >= RECENT_MS) continue;
          const x = inboxArticle(i);
          if (x) { out.push({ ts: Number(i.ts ?? 0), x }); if (++n >= INBOX_MAX) break outer; }
        }
      }
    }
    return out.sort((a, b) => b.ts - a.ts).map((o) => o.x);
  }

  /** Gewünschte Motive, wichtigste zuerst: [{ref, key, cur}] – cur: gerade zu sehen (Vorrang „Motive“), sonst Vorrat */
  wanted() {
    const out = [], seen = new Set();
    const add = (key, cur) => { if (KNOWN.has(key) && !seen.has(key)) { seen.add(key); out.push({ ref: motifRef(key), key, cur }); } };
    this.#names();
    for (const x of this.#current()) add(this.keyOf(x), true);
    for (const k of ALL_MOTIFS) add(k, false);
    return out;
  }

  /**
   * Abgleich (imagegen.js backfill): Zuordnung neu aus genimages, fehlende Fotos bestellen. pl: Plätze aus dem ganzen
   * Stundenbudget (Motive, die gerade zu sehen sind), free: Rest fürs Nachholen; all: auch den Vorrat bestellen (Nachholen an
   * oder „Jetzt nachholen“). Nicht neu: von der Spielleitung verworfene Fotos; nach Fehler oder Ablehnung erst nach 6 Stunden.
   * → {queued, open, total, withPhoto}
   */
  sync({ pl = 0, free = 0, all = false } = {}) {
    const out = { queued: 0, open: 0, total: 0, withPhoto: 0 };
    if (!this.needed()) return out;
    const rows = new Map();
    for (const r of this.db.prepare("SELECT id, ref, status, checkedBy, reason, created, bytes IS NOT NULL AS has FROM genimages WHERE kind = 'motive' ORDER BY id DESC").all()) {
      if (!rows.has(r.ref)) rows.set(r.ref, []);
      rows.get(r.ref).push(r);
    }
    const old = this.map;
    this.map = this.#load();
    const order = this.gen.active('motive') && !this.gen.breakerOpen();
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
      if (this.gen.enqueue({ kind: 'motive', ref: w.ref, backfill: !w.cur })) { out.queued++; pl--; free--; }
    }
    // geänderte Zuordnung (z. B. in einem anderen Prozess verworfen): Browser benachrichtigen
    if (old) for (const k of new Set([...old.keys(), ...this.map.keys()])) if ((old.get(k) ?? null) !== (this.map.get(k) ?? null)) this.#send(k, this.map.get(k) ?? null);
    return out;
  }

  /** Fotos für das Spiel (GET /api/motifimg): {on, map: {Motivschlüssel: Datei}}; Schalter aus: leer */
  view() {
    if (!this.on()) return { on: false, map: {} };
    return { on: true, map: Object.fromEntries(this.#map()) };
  }
  /** Zählerzeile „Motive: n von m mit Foto“ (current: davon gerade zu sehen) */
  count() {
    if (!this.needed()) return { total: 0, withPhoto: 0, current: 0, currentWithPhoto: 0 };
    const m = this.#map(), w = this.wanted(), cur = w.filter((x) => x.cur);
    return { total: w.length, withPhoto: w.filter((x) => m.has(x.key)).length, current: cur.length, currentWithPhoto: cur.filter((x) => m.has(x.key)).length };
  }
  /** Beschreibung zum Auftrag (null: Kennung unbekannt) */
  describe(ref, variant = 0) { return motifPrompt(ref, { variant }); }
  /** neues Foto: ein früheres desselben Motivs gilt als ersetzt; Zuordnung setzen, alle Browser benachrichtigen */
  attach(ref, file, id) {
    const key = motifParse(ref);
    if (!key) return;
    try { this.db.prepare("UPDATE genimages SET status = 'verworfen', checkedBy = 'admin', reason = 'ersetzt', bytes = NULL WHERE kind = 'motive' AND ref = ? AND status = 'ok' AND id != ?").run(ref, id); } catch { /* egal */ }
    this.#map().set(key, file);
    this.#send(key, file);
  }
  /** Foto verworfen: aus der Zuordnung nehmen, das Spiel zeigt wieder die Zeichnung */
  detach(ref, file) {
    const key = motifParse(ref), m = this.#map();
    if (!key || m.get(key) !== file) return;
    m.delete(key);
    this.#send(key, null);
  }
  /** Galerie: Titel in Worten und ob das Foto gerade gilt */
  galleryItem(ref) {
    const title = motifTitle(ref);
    return title ? { title, gimg: this.#map().get(motifParse(ref)) ?? null } : null;
  }
}
