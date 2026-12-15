// Firmenchronik: wichtige Ereignisse je Unternehmen (Börsengang, Kapitalmaßnahmen, Ratings, Übernahmen, Splits,
// Hauptversammlungen, Dividendenänderungen, Rückzug von der Börse …) als Zeitleiste für die Aktienseite und die Ansicht
// „Ehemalige Firmen“.
//
// Schnittstelle (andere Module rufen sie defensiv auf, z. B. `this.g.chronicle?.add?.(sym, {...})`):
//   add(symbol, { kind, title, text?, day?, ts?, data? }) → Eintrag (oder null bei Dublette/ungültig)
//   list(symbol, limit?) → neueste zuerst
// Gespeichert im Meta-Stand (game.metaSnapshot → chronicle), je Firma höchstens MAX_PER Einträge (älteste fallen weg).
// Bestehende Spielstände werden beim ersten Laden einmalig aus vorhandenen Daten zurückgefüllt (backfill): Börsengang,
// Ratinghistorie, Ausfälle/Sanierungen, Unternehmensmeldungen, Hauptversammlungen, Rückzüge, Splits.
import { uid } from './util.js';

export const MAX_PER = 200;
/** eingestellte Firmen („Ehemalige Firmen“): so viele Einträge bleiben (neueste zuerst; Rückzug, Übernahme … stehen vorn) */
export const MAX_DELISTED = 4;
/** je Firma höchstens so viele Einträge „Produkte & Forschung“ (npcproducts.js: die häufigste Art, Langlauf 49 % der Chronik) */
export const MAX_PRODUCT = 6;
export const VERSION = 1;

/** Arten mit deutscher Bezeichnung (für Filter, Hilfetexte und unbekannte Arten im Client) */
export const KINDS = {
  ipo: 'Börsengang', split: 'Aktiensplit', reverseSplit: 'Zusammenlegung', spinoff: 'Abspaltung', merger: 'Fusion',
  delist: 'Rückzug von der Börse', capitalIncrease: 'Kapitalerhöhung', buyback: 'Aktienrückkauf', rating: 'Rating',
  default: 'Zahlungsausfall', restructure: 'Sanierung', takeover: 'Übernahme', agm: 'Hauptversammlung', dividend: 'Dividende',
  earnings: 'Quartalszahlen', warning: 'Gewinnwarnung', trial: 'Studie', mandatory: 'Pflichtangebot', corporate: 'Unternehmensmeldung',
  bond: 'Anleihe',   // Team Märkte: neue Anleihe mit fester Fälligkeit (mktbonds.js)
  product: 'Produkte & Forschung',   // Computerfirmen: Markteinführungen, Zulassungen, Aufträge, Pannen (npcproducts.js)
  strategy: 'Strategie', ceo: 'Vorstand',   // NPC-Firmen: Strategie, Lebenszyklus, Vorstandswechsel (npcstrat.js)
  guidance: 'Prognose', investorday: 'Investorentag',   // NPC-Firmen: Jahresprognose, Investorentag (npcguide.js)
  // Spielerfirmen (firm.js, firmgov.js)
  founder: 'Gründerfirma', board: 'Vorstandssitzung', dealing: 'Eigengeschäft', adhoc: 'Ad-hoc-Meldung', lobby: 'Lobbyregister', notice: 'Hinweis der Aufsicht', press: 'Pressemitteilung',
};

const clean = (x, n) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export class Chronicle {
  constructor(g, saved) {
    this.g = g;
    /** Symbol → Einträge (neueste zuerst) */
    this.by = saved?.by && typeof saved.by === 'object' ? saved.by : {};
    this.v = saved?.v ?? 0;
  }
  snapshot() { if (this.prunedDay !== this.g?.day) this.prune(); return { v: this.v, by: this.by }; }

  /**
   * Einmal je Handelstag kürzen (Meta-Stand wuchs sonst mit jeder Firma, die die Börse verlässt): eingestellte Firmen auf
   * MAX_DELISTED Einträge, „Produkte & Forschung“ je Firma auf MAX_PRODUCT (jeweils die neuesten bleiben).
   */
  prune() {
    this.prunedDay = this.g?.day;
    for (const [sym, list] of Object.entries(this.by)) {
      if (!Array.isArray(list)) continue;
      let prod = 0;
      let out = list.filter((e) => e?.kind !== 'product' || ++prod <= MAX_PRODUCT);
      if (this.g?.stocks?.get(sym)?.delisted && out.length > MAX_DELISTED) out = out.slice(0, MAX_DELISTED);
      if (out.length !== list.length) this.by[sym] = out;
    }
  }

  /**
   * Ereignis eintragen. kind frei (siehe KINDS), title Pflicht. Dubletten (gleiche Art und gleicher Titel am selben
   * Handelstag) werden nicht doppelt gespeichert. Liefert den Eintrag oder null.
   */
  add(symbol, { kind = 'corporate', title, text = '', day, ts, data } = {}) {
    const sym = String(symbol ?? '');
    const t = clean(title, 240);
    if (!sym || !t) return null;
    const g = this.g;
    const e = {
      id: uid(4), kind: String(kind || 'corporate').slice(0, 24), title: t,
      day: Number.isFinite(day) ? day : g?.day ?? 0, ts: Number.isFinite(ts) ? ts : g?.clock?.now?.() ?? Date.now(),
    };
    const tx = clean(text, 600);
    if (tx) e.text = tx;
    if (data && typeof data === 'object') e.data = data;
    const list = (this.by[sym] ??= []);
    if (list.some((x) => x.kind === e.kind && x.title === e.title && x.day === e.day)) return null;
    // neueste zuerst; beim Rückfüllen kommen ältere Einträge dazu → nach Zeit einsortieren
    const at = list.findIndex((x) => (x.ts ?? 0) < e.ts);
    if (at < 0) list.push(e); else list.splice(at, 0, e);
    if (list.length > MAX_PER) list.length = MAX_PER;
    if (g) g.metaDirty = true;
    return e;
  }

  /** Einträge einer Firma, neueste zuerst */
  list(symbol, limit = MAX_PER) { return (this.by[String(symbol ?? '')] ?? []).slice(0, limit); }

  /** Anzahl Einträge einer Firma */
  count(symbol) { return this.by[String(symbol ?? '')]?.length ?? 0; }

  /**
   * Einmaliges Rückfüllen für bestehende Spielstände (idempotent: Dubletten werden übersprungen, Versionsmarke).
   * Quellen: Börsengänge (s.ipo), Ratinghistorie (fund.cr.hist), Unternehmensmeldungen (corp.history),
   * Hauptversammlungen (agm.history), Rückzüge (s.delisted), Splits (splits.history).
   */
  backfill() {
    if (this.v >= VERSION) return 0;
    const g = this.g;
    let n = 0;
    const put = (sym, e) => { if (this.add(sym, e)) n++; };
    const tsOf = (day) => g.indices?.dayTs?.(day) ?? null;
    // Handelstag zu einem Zeitpunkt (aus den gespeicherten Tagesbalken; sonst der heutige)
    let times = null;
    const dayOf = (ts) => {
      if (!times) { try { times = (g.store?.dayTimes?.() ?? []).sort((a, b) => a.ts - b.ts); } catch { times = []; } }
      let d = null;
      for (const x of times) { if (x.ts <= ts) d = x.day; else break; }
      return d ?? g.day;
    };
    for (const s of g.stocks.values()) {
      if (s.kind !== 'stock') continue;
      if (s.ipo) {
        const day = s.ipo.day ?? 0;
        put(s.symbol, { kind: 'ipo', day, ts: tsOf(day) ?? 0, title: `Börsengang zu ${eur(s.ipo.rawPrice ?? s.ipo.price)}`, text: s.ipo.ratio ? `${String(s.ipo.ratio).replace('.', ',')}-fach überzeichnet` : '', data: { price: s.ipo.rawPrice ?? s.ipo.price } });
      }
      for (const h of [...(s.fund?.cr?.hist ?? [])].reverse()) {
        const kind = h.kind === 'default' || h.kind === 'liquidation' ? 'default' : h.kind === 'restructure' ? 'restructure' : 'rating';
        const title = h.kind === 'liquidation' ? 'Abwicklung statt Sanierung' : kind === 'default' ? 'Zahlungsausfall – Rating D'
          : kind === 'restructure' ? `Sanierung: Schuldenschnitt, neues Rating ${h.to}` : `Rating ${h.kind === 'up' ? 'angehoben' : 'gesenkt'}: ${h.from} → ${h.to}`;
        put(s.symbol, { kind, day: h.day ?? 0, ts: h.ts ?? tsOf(h.day) ?? 0, title, text: h.reason ?? '', data: { from: h.from, to: h.to } });
      }
      if (s.delisted) {
        const d = s.delisted;
        const why = { insolvency: 'Abwicklung nach Insolvenz', takeover: 'Übernahme (Squeeze-out)', admin: 'Entscheidung der Börse', merger: 'Fusion (Aktientausch)' }[d.reason] ?? d.reason;
        put(s.symbol, { kind: 'delist', day: d.day ?? 0, ts: d.ts ?? 0, title: `Rückzug von der Börse – ${why}`, text: d.why ?? '', data: { reason: d.reason, price: d.price } });
      }
    }
    for (const h of [...(g.corp?.history ?? [])].reverse()) {
      if (!h.symbol || !h.title) continue;
      put(h.symbol, { kind: kindOfTitle(h.title), day: h.day ?? 0, ts: h.ts ?? 0, title: shortTitle(h.title), text: h.title });
    }
    for (const m of [...(g.agm?.state?.history ?? [])].reverse()) {
      const ok = (m.results ?? []).filter((r) => r.ok).map((r) => r.title);
      if (!m.symbol) continue;
      put(m.symbol, { kind: 'agm', ts: m.endsAt ?? 0, day: dayOf(m.endsAt ?? 0), title: ok.length ? `Hauptversammlung: ${ok.join(', ')} beschlossen` : 'Hauptversammlung: alle Vorschläge abgelehnt' });
    }
    for (const x of [...(g.splits?.st?.history ?? [])].reverse()) {
      put(x.symbol, { kind: x.num < x.den ? 'reverseSplit' : 'split', day: x.day, ts: x.ts, title: `${x.num < x.den ? 'Zusammenlegung' : 'Aktiensplit'} ${x.num}:${x.den}` });
    }
    this.v = VERSION;
    if (g) g.metaDirty = true;
    return n;
  }

  /** Für die Aktienseite und das Hinweis-Modal */
  view(symbol, limit = 60) { return { items: this.list(symbol, limit), total: this.count(symbol) }; }
}

const eur = (x) => `${Number(x ?? 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

/** Art einer älteren Unternehmensmeldung (corp.history) aus dem Titel ableiten */
export function kindOfTitle(t) {
  const s = String(t ?? '');
  if (/Kapitalerhöhung/.test(s)) return 'capitalIncrease';
  if (/Aktienrückkauf/.test(s)) return 'buyback';
  if (/Pflichtangebot/.test(s)) return 'mandatory';
  if (/Übernahme/.test(s)) return 'takeover';
  if (/Studie/.test(s)) return 'trial';
  if (/Insolvenz|Zahlungsausfall/.test(s)) return 'default';
  if (/Rückzug von der Börse/.test(s)) return 'delist';
  if (/Rating|herabgestuft|hochgestuft|Note/.test(s)) return 'rating';
  if (/Aktiensplit/.test(s)) return 'split';
  return 'corporate';
}

/** Kurzer Titel aus einer langen Meldung (erster Satzteil) */
export function shortTitle(t) {
  const s = String(t ?? '').trim();
  const cut = s.search(/[.:–]\s/);
  const head = cut > 12 && cut < 110 ? s.slice(0, cut) : s.slice(0, 110);
  return head.length < s.length && cut < 0 ? `${head} …` : head;
}
