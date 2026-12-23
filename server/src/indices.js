// Aktienindizes und Marktsegmente.
//
// Segmente: Die zehn Werte des Leitindex WIBO-10 bilden das Segment „Leitindex“ (feste Zusammensetzung, damit Hebelprodukte
// und Ranglisten vergleichbar bleiben). Alle übrigen Aktien werden nach Börsenwert sortiert: die MID_COUNT größten sind
// Mid Caps (WIBO-Mid), der Rest Small Caps (WIBO-Small). Börsenneulinge zählen bis zur nächsten Überprüfung als Small Cap.
//
// Indizes:
//   WIBO-10         Leitindex, unverändert: Gewichte fest nach Ausgangszahl der Aktien (game.index()).
//   WIBO-Mid        Mid Caps, gewichtet nach Börsenwert, je Wert höchstens 10 %.
//   WIBO-Small      Small Caps, gewichtet nach Börsenwert, je Wert höchstens 10 %.
//   WIBO-All-Share  alle Aktien, gewichtet nach Börsenwert, je Wert höchstens 8 %.
// Überprüfung (Rebalancing) zum Handelsschluss jedes Quartals (cfg.quarterDays): Segmente neu einteilen (Puffer: wer schon im
// WIBO-Mid ist, zählt mit 15 % Bonus auf den Börsenwert, damit Werte an der Grenze nicht jedes Quartal wechseln), dann
// Gewichte neu setzen. Der Indexstand ändert sich dabei nicht (Verkettung: neue Stückzahlen ergeben denselben Wert).
// Zwischen zwei Überprüfungen sind die Stückzahlen je Wert fest – Kapitalmaßnahmen verschieben den Index nicht.
import { exLast } from './offex.js';
import { INDEX_SYMBOLS, COMPANIES } from './world.js';
import { shuffled } from './util.js';

// Ausgangszusammensetzung des WIBO-10 (vor jedem Nachrücken). Scheidet ein Wert aus (Rückzug von der Börse), rückt der
// größte übrige Wert nach; INDEX_SYMBOLS wird dann angepasst und die neue Basis gespeichert (st.w10), damit der
// Indexstand nicht springt. Beim Laden wird die gespeicherte Zusammensetzung wiederhergestellt.
const W10_DEFAULT = [...INDEX_SYMBOLS];
const W10_BASE = COMPANIES.filter((c) => INDEX_SYMBOLS.has(c.symbol)).reduce((a, c) => a + c.price * c.shares, 0);

/** WIBO-10-Zusammensetzung aus einem gespeicherten Stand (oder die Ausgangszusammensetzung) setzen */
export function restoreW10(w10) {
  INDEX_SYMBOLS.clear();
  for (const sym of w10?.members?.length ? w10.members : W10_DEFAULT) INDEX_SYMBOLS.add(sym);
}

export const MID_COUNT = 20;
const MID_BUFFER = 1.15;
const HIST_MAX = 400;

export const SEGMENTS = {
  large: { name: 'Leitindex', index: 'WIBO10', short: 'WIBO-10' },
  mid: { name: 'Mid Caps', index: 'WIBOMID', short: 'Mid' },
  small: { name: 'Small Caps', index: 'WIBOSMALL', short: 'Small' },
};

export const INDEX_DEFS = [
  { id: 'WIBO10', name: 'WIBO-10', seg: 'large', base: 10_000, desc: 'Leitindex: die zehn Standardwerte, gewichtet nach ihrer Ausgangszahl an Aktien.' },
  { id: 'WIBOMID', name: 'WIBO-Mid', seg: 'mid', cap: 0.1, base: 5_000, desc: `Die ${MID_COUNT} größten Werte nach dem Leitindex, gewichtet nach Börsenwert (je Wert höchstens 10 %).` },
  { id: 'WIBOSMALL', name: 'WIBO-Small', seg: 'small', cap: 0.1, base: 2_000, desc: 'Alle kleineren Werte (Small Caps), gewichtet nach Börsenwert (je Wert höchstens 10 %).' },
  { id: 'WIBOALL', name: 'WIBO-All-Share', seg: null, cap: 0.08, base: 1_000, desc: 'Alle Aktien der Börse, gewichtet nach Börsenwert (je Wert höchstens 8 %).' },
];
export const INDEX_IDS = INDEX_DEFS.map((d) => d.id);

/**
 * Gewichte nach Börsenwert mit Obergrenze je Wert: Überhänge werden anteilig auf die übrigen Werte verteilt.
 * @param {Record<string, number>} mcaps @param {number} cap @returns {Record<string, number>}
 */
export function cappedWeights(mcaps, cap = 1) {
  const keys = Object.keys(mcaps).filter((k) => mcaps[k] > 0);
  if (!keys.length) return {};
  const c = Math.max(cap, 1 / keys.length);
  const w = {};
  const fixed = new Set();
  for (let iter = 0; iter < keys.length; iter++) {
    const free = keys.filter((k) => !fixed.has(k));
    const rest = 1 - fixed.size * c;
    const sum = free.reduce((a, k) => a + mcaps[k], 0);
    let over = false;
    for (const k of free) {
      w[k] = (rest * mcaps[k]) / sum;
      if (w[k] > c + 1e-12) { fixed.add(k); over = true; }
    }
    for (const k of fixed) w[k] = c;
    if (!over) break;
  }
  return w;
}

/**
 * Segmente neu einteilen. stocks: [{symbol, mcap}], prev: bisherige Einteilung (Puffer für Mid Caps)
 * @returns {Record<string, 'large'|'mid'|'small'>}
 */
export function assignSegments(stocks, prev = {}, midCount = MID_COUNT) {
  const out = {};
  const rest = [];
  for (const s of stocks) {
    if (INDEX_SYMBOLS.has(s.symbol)) out[s.symbol] = 'large';
    else rest.push({ symbol: s.symbol, score: s.mcap * (prev[s.symbol] === 'mid' ? MID_BUFFER : 1) });
  }
  rest.sort((a, b) => b.score - a.score || (a.symbol < b.symbol ? -1 : 1));
  rest.forEach((x, i) => { out[x.symbol] = i < midCount ? 'mid' : 'small'; });
  return out;
}

/**
 * Drei Aktien für den Battle-Modus „3 Aktien“: je eine aus Leitindex, Mid und Small Caps (fehlt ein Segment, aus dem Rest),
 * aus drei verschiedenen Branchen, wenn möglich.
 */
export function pickThree(stocks, segOf, rand = Math.random) {
  const pool = shuffled(stocks, rand);
  const out = [];
  for (const seg of ['large', 'mid', 'small']) {
    const s = pool.find((x) => segOf(x.symbol) === seg && !out.includes(x) && !out.some((o) => o.sector === x.sector))
      ?? pool.find((x) => segOf(x.symbol) === seg && !out.includes(x));
    if (s) out.push(s);
  }
  for (const s of pool) if (out.length < 3 && !out.includes(s)) out.push(s);
  return out.map((s) => s.symbol);
}

export class Indices {
  constructor(g, saved) {
    this.g = g;
    /** seg: Symbol → Segment · idx: Id → {units: {Symbol: Stück}} · hist: Id → [[Tag, Schlussstand]] · lastRebalanceDay */
    this.st = { seg: {}, idx: {}, hist: {}, lastRebalanceDay: 0, changes: [], w10: null, ...(saved ?? {}) };
    restoreW10(this.st.w10);
  }
  snapshot() { return this.st; }
  /** gelistete Aktien (eingestellte zählen in keinem Index) */
  stocks() { return [...this.g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted); }

  /** Basis des WIBO-10 (Börsenwert der Ausgangsgewichte zum Start; nach einem Nachrücken verkettet) */
  w10Base() { return this.st.w10?.base ?? W10_BASE; }

  /**
   * Aktie wurde von der Börse genommen (delist.js): aus allen Indizes nehmen, WIBO-10 mit dem größten übrigen Wert
   * auffüllen (Basis so angepasst, dass der Stand gleich bleibt), dann Segmente und Gewichte der übrigen Indizes neu
   * setzen (verkettet). Der Termin der regulären Überprüfung bleibt.
   */
  onDelist(sym) {
    const g = this.g;
    const before = Object.fromEntries(INDEX_DEFS.map((d) => [d.id, this.value(d.id)]));
    let replacement = null;
    if (INDEX_SYMBOLS.has(sym)) {
      const sum = () => [...INDEX_SYMBOLS].reduce((a, x) => { const s = g.stocks.get(x); return a + (s ? exLast(s) * s.baseShares : 0); }, 0);
      const old = sum(), base = this.w10Base();
      INDEX_SYMBOLS.delete(sym);
      const cand = this.stocks().filter((s) => !INDEX_SYMBOLS.has(s.symbol) && s.last > 0 && s.symbol !== sym).sort((a, b) => b.last * b.shares - a.last * a.shares);
      replacement = cand[0] ?? null;
      if (replacement) INDEX_SYMBOLS.add(replacement.symbol);
      const now = sum();
      this.st.w10 = { members: [...INDEX_SYMBOLS], base: old > 0 && now > 0 ? (base * now) / old : base };
    }
    delete this.st.seg[sym];
    const prevSeg = { ...this.st.seg };
    const keep = this.st.lastRebalanceDay;
    this.rebalance({ silent: true });
    this.st.lastRebalanceDay = keep;
    const ups = Object.keys(this.st.seg).filter((x) => this.st.seg[x] === 'mid' && prevSeg[x] !== 'mid' && x !== replacement?.symbol);
    this.st.changes = [{ day: g.day, up: ups, down: [], out: sym, w10: replacement?.symbol ?? null }, ...(this.st.changes ?? [])].slice(0, 12);
    g.metaDirty = true;
    const after = Object.fromEntries(INDEX_DEFS.map((d) => [d.id, this.value(d.id)]));
    return { replacement: replacement?.symbol ?? null, replacementName: replacement?.name ?? null, ups, before, after };
  }

  /** Summe des WIBO-10 (Kurs × Ausgangsstückzahl) – für die Verkettung bei Kapitalmaßnahmen */
  w10Sum() { return [...INDEX_SYMBOLS].reduce((a, x) => { const s = this.g.stocks.get(x); return a + (s && !s.delisted ? exLast(s) * s.baseShares : 0); }, 0); }

  /**
   * Abspaltung (spinoff.js), nachdem der Kurs der Mutter angepasst wurde: Wie an echten Börsen kommt die Tochter mit
   * dem Bezugsverhältnis in alle Indizes, in denen die Mutter steckt (je Mutter-Stück perShare Töchter) – der Stand
   * springt nicht. Beim WIBO-10 (feste zehn Werte) wird stattdessen die Basis verkettet. Bei der nächsten Überprüfung
   * werden die Gewichte wie üblich neu gesetzt. w10Before: Summe des WIBO-10 vor der Kursanpassung.
   */
  onSpinoff(parentSym, childSym, perShare, w10Before) {
    const g = this.g;
    if (INDEX_SYMBOLS.has(parentSym) && w10Before > 0) {
      const now = this.w10Sum();
      const base = this.w10Base();
      this.st.w10 = { members: [...INDEX_SYMBOLS], base: now > 0 ? (base * now) / w10Before : base };
    }
    for (const def of INDEX_DEFS) {
      const u = this.st.idx[def.id]?.units;
      if (u?.[parentSym] > 0) u[childSym] = (u[childSym] ?? 0) + u[parentSym] * perShare;
    }
    this.st.seg[childSym] ??= 'small';
    g.metaDirty = true;
  }

  /** Beim Laden: alte Spielstände (ohne Indizes) bekommen Segmente, Gewichte und eine zurückgerechnete Historie */
  init() {
    const fresh = !this.st.idx.WIBOALL;
    if (fresh) this.rebalance({ silent: true });
    for (const s of this.stocks()) if (!this.st.seg[s.symbol]) this.st.seg[s.symbol] = INDEX_SYMBOLS.has(s.symbol) ? 'large' : 'small';
    if (fresh) this.#backfill();
  }

  /** Börsenneuling (ipo.js): startet im Small-Segment – wie nach einem Neustart (init); Gewichte erst bei der Überprüfung */
  onListed(sym) {
    if (!this.st.seg[sym]) { this.st.seg[sym] = INDEX_SYMBOLS.has(sym) ? 'large' : 'small'; this.g.metaDirty = true; }
  }

  segOf(sym) { return INDEX_SYMBOLS.has(sym) ? 'large' : this.st.seg[sym] ?? 'small'; }

  /** Indexstand aus Kursen: field = 'last' (aktuell) oder 'prevClose' (Vortagesschluss) */
  value(id, field = 'last') {
    if (id === 'WIBO10') {
      const ix = this.g.index();
      return field === 'last' ? ix.value : ix.value / (1 + ix.change / 100);
    }
    const units = this.st.idx[id]?.units;
    if (!units) return null;
    let v = 0;
    for (const sym in units) {
      const s = this.g.stocks.get(sym);
      if (s) v += units[sym] * (field === 'last' ? exLast(s) : s[field]);   // außerbörsliche Abendkurse zählen nicht
    }
    return v;
  }

  /** Überprüfung: Segmente und Gewichte neu setzen, Indexstand bleibt (Verkettung) */
  rebalance({ silent = false } = {}) {
    const g = this.g;
    const list = this.stocks().map((s) => ({ symbol: s.symbol, name: s.name, mcap: exLast(s) * s.shares, s }));
    const prev = { ...this.st.seg };
    const seg = assignSegments(list, prev);
    const ups = [], downs = [];
    if (!silent) {
      for (const x of list) {
        if (!prev[x.symbol] || prev[x.symbol] === seg[x.symbol]) continue;
        if (seg[x.symbol] === 'mid') ups.push(x); else if (seg[x.symbol] === 'small' && prev[x.symbol] === 'mid') downs.push(x);
      }
    }
    for (const def of INDEX_DEFS) {
      if (def.id === 'WIBO10') continue;
      const members = list.filter((x) => (def.seg ? seg[x.symbol] === def.seg : true));
      const old = this.value(def.id);
      const level = Number.isFinite(old) && old > 0 ? old : def.base;
      const w = cappedWeights(Object.fromEntries(members.map((x) => [x.symbol, x.mcap])), def.cap ?? 1);
      const units = {};
      for (const x of members) if (w[x.symbol] > 0 && exLast(x.s) > 0) units[x.symbol] = (w[x.symbol] * level) / exLast(x.s);
      this.st.idx[def.id] = { units };
    }
    this.st.seg = seg;
    this.st.lastRebalanceDay = g.day;
    if (ups.length || downs.length) {
      const txt = `Indexüberprüfung: ${[...ups.map((x) => `${x.name} steigt in den WIBO-Mid auf`), ...downs.map((x) => `${x.name} wechselt in den WIBO-Small`)].join('; ')}`;
      this.st.changes = [{ day: g.day, up: ups.map((x) => x.symbol), down: downs.map((x) => x.symbol) }, ...(this.st.changes ?? [])].slice(0, 12);
      g.log('market', txt);
      g.addNews?.({ id: `idx-${g.day}-${Date.now()}`, title: txt, source: 'Börse Wiborien', real: false, sentiment: 0, sectors: [], affected: [...ups, ...downs].map((x) => x.symbol), ts: Date.now() }, false);
    }
    g.metaDirty = true;
    return { ups: ups.map((x) => x.symbol), downs: downs.map((x) => x.symbol) };
  }

  /** Handelsschluss: Schlussstände speichern, zum Quartalsende überprüfen */
  onClose() {
    const g = this.g;
    for (const id of INDEX_IDS) {
      const v = this.value(id);
      if (!Number.isFinite(v)) continue;
      const h = (this.st.hist[id] ??= []);
      if (h.length && h[h.length - 1][0] === g.day) h[h.length - 1][1] = r2(v);
      else h.push([g.day, r2(v)]);
      if (h.length > HIST_MAX) h.splice(0, h.length - HIST_MAX);
    }
    const q = this.g.cfg.quarterDays;
    if (q > 0 && g.day - (this.st.lastRebalanceDay ?? 0) >= q) this.rebalance();
  }

  /** Historie aus gespeicherten Tageskerzen zurückrechnen (alte Spielstände, mit den aktuellen Gewichten) */
  #backfill() {
    const store = this.g.store;
    if (!store?.dailyBarsFrom) return;
    try {
      const from = Math.max(0, this.g.day - HIST_MAX);
      const closes = new Map();   // Tag → {Symbol: Schluss}
      for (const s of this.stocks()) {
        for (const b of store.dailyBarsFrom(s.symbol, from)) (closes.get(b.day) ?? closes.set(b.day, {}).get(b.day))[s.symbol] = b.c;
      }
      if (!closes.size) return;
      const days = [...closes.keys()].sort((a, b) => a - b);
      const lastPx = {};
      const wiboBase = this.stocks().filter((s) => INDEX_SYMBOLS.has(s.symbol)).reduce((a, s) => a + s.price * s.baseShares, 0);
      for (const id of INDEX_IDS) this.st.hist[id] = [];
      for (const d of days) {
        Object.assign(lastPx, closes.get(d));
        let w10 = 0, ok = true;
        for (const s of this.stocks()) if (INDEX_SYMBOLS.has(s.symbol)) { if (lastPx[s.symbol] === undefined) ok = false; w10 += (lastPx[s.symbol] ?? s.price) * s.baseShares; }
        if (ok && wiboBase > 0) this.st.hist.WIBO10.push([d, r2((w10 / wiboBase) * 10_000)]);
        for (const id of INDEX_IDS) {
          if (id === 'WIBO10') continue;
          const units = this.st.idx[id]?.units ?? {};
          let v = 0, n = 0;
          for (const sym in units) if (lastPx[sym] !== undefined) { v += units[sym] * lastPx[sym]; n++; }
          if (n === Object.keys(units).length && n) this.st.hist[id].push([d, r2(v)]);
        }
      }
    } catch (e) { console.warn('[indizes]', e.message); }
  }

  /** In welchen Indizes steckt ein Wert und mit welchem Gewicht? → [{id, name, weight}] */
  weightsOf(sym) {
    const s = this.g.stocks.get(sym);
    if (!s || s.kind !== 'stock') return [];
    const out = [];
    if (INDEX_SYMBOLS.has(sym)) {
      const tot = this.stocks().filter((x) => INDEX_SYMBOLS.has(x.symbol)).reduce((a, x) => a + x.last * x.baseShares, 0);
      out.push({ id: 'WIBO10', name: 'WIBO-10', weight: tot ? (s.last * s.baseShares) / tot : 0 });
    }
    for (const d of INDEX_DEFS) {
      const u = this.st.idx[d.id]?.units?.[sym];
      if (!u) continue;
      const v = this.value(d.id);
      out.push({ id: d.id, name: d.name, weight: v ? (u * s.last) / v : 0 });
    }
    return out;
  }

  /**
   * Tagesverlauf für die Mini-Grafik der Index-Kacheln (nur im Speicher). Während des Handels kommt in festen
   * Abständen ein Stützpunkt dazu, dazwischen wandert der letzte mit. Werden es mehr als SPARK_MAX, wird jeder
   * zweite verworfen und der Abstand verdoppelt – so bleibt die Zeitachse gleichmäßig.
   */
  #spark(open) {
    const g = this.g;
    const now = g.clock?.now?.() ?? Date.now();
    let sp = this.spark;
    if (!sp || sp.day !== g.day) sp = this.spark = { day: g.day, at: 0, ms: Math.max(1000, Math.min(SPARK_MS, (g.cfg.dayMs || Infinity) / 40)), pts: {} };
    if (!open) return sp;
    const due = !sp.at || now - sp.at >= sp.ms;
    if (due) sp.at = now;
    let thin = false;
    for (const d of INDEX_DEFS) {
      const v = this.value(d.id);
      if (!Number.isFinite(v)) continue;
      const a = (sp.pts[d.id] ??= []);
      if (due || !a.length) a.push(r2(v)); else a[a.length - 1] = r2(v);
      if (a.length > SPARK_MAX) thin = true;
    }
    if (thin) {
      for (const id in sp.pts) sp.pts[id] = sp.pts[id].filter((_, i, a) => i % 2 === 0 || i === a.length - 1);
      sp.ms *= 2;
    }
    return sp;
  }

  /** Kurzansicht für die Marktdaten (jeder Takt) */
  view() {
    // Tagesverlauf nur im Börsenhandel: Indizes werden außerbörslich nicht berechnet (offex.js)
    const sp = this.#spark(['opening', 'continuous', 'closing'].includes(this.g.market?.phase));
    return INDEX_DEFS.map((d) => {
      const v = this.value(d.id), p = this.value(d.id, 'prevClose');
      const pts = sp.pts[d.id] ?? [];
      return {
        id: d.id, name: d.name, value: Number.isFinite(v) ? r2(v) : null, change: v && p ? Math.round((v / p - 1) * 1e8) / 1e6 : 0,
        // Tagesverlauf ab Vortagesschluss
        spark: Number.isFinite(p) && p > 0 && pts.length ? [r2(p), ...pts] : [],
      };
    });
  }

  /** Zeitpunkt eines Handelstags aus den gespeicherten Tagesbalken (zwischengespeichert je Handelstag) */
  dayTs(day) {
    if (this._dts?.day !== this.g.day) {
      let rows = [];
      try { rows = this.g.store?.dayTimes?.() ?? []; } catch { /* ohne Speicher: keine Daten */ }
      this._dts = { day: this.g.day, map: new Map(rows.map((r) => [r.day, r.ts])) };
    }
    return this._dts.map.get(day) ?? null;
  }

  /** Ausführliche Ansicht: Beschreibung, Bestandteile mit Gewicht, Verlauf, letzte Änderungen */
  detail(id) {
    const d = INDEX_DEFS.find((x) => x.id === id);
    if (!d) throw new Error('Unbekannter Index');
    const v = this.value(id), p = this.value(id, 'prevClose');
    let members;
    if (id === 'WIBO10') {
      const tot = this.stocks().filter((s) => INDEX_SYMBOLS.has(s.symbol)).reduce((a, s) => a + s.last * s.baseShares, 0);
      members = this.stocks().filter((s) => INDEX_SYMBOLS.has(s.symbol)).map((s) => ({ symbol: s.symbol, name: s.name, weight: (s.last * s.baseShares) / tot }));
    } else {
      const units = this.st.idx[id]?.units ?? {};
      members = Object.keys(units).map((sym) => { const s = this.g.stocks.get(sym); return s ? { symbol: sym, name: s.name, weight: (units[sym] * s.last) / v } : null; }).filter(Boolean);
    }
    members.sort((a, b) => b.weight - a.weight);
    const q = this.g.cfg.quarterDays;
    return {
      id, name: d.name, desc: d.desc, value: v, change: v && p ? (v / p - 1) * 100 : 0, members,
      dated: !this.g.clock?.turbo,
      hist: (this.st.hist[id] ?? []).map(([day, val]) => ({ day, v: val, ts: this.dayTs(day) ?? (day === this.g.day ? Date.now() : null) })),
      day: this.g.day,
      nextReviewIn: id === 'WIBO10' ? null : Math.max(0, (this.st.lastRebalanceDay ?? 0) + q - this.g.day),
      changes: (this.st.changes ?? []).slice(0, 4).map((c) => ({ day: c.day, up: c.up, down: c.down, out: c.out ?? null, w10: c.w10 ?? null })),
    };
  }
}

const r2 = (x) => Math.round(x * 100) / 100;
const SPARK_MAX = 48, SPARK_MS = 60_000;
