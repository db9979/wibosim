// „Warum bewegt sich der Kurs?“ – merkt sich je Wert, welche Ereignisse den inneren Wert verschoben haben.
// Aufrufer setzen vor einer Neubewertung eine Ursache (set/with); econ.shiftFair meldet jede Verschiebung hierher.
// Verschiebungen ohne gesetzte Ursache werden nicht gezählt – der Rest der Kursbewegung ist Handel/Orderfluss.
// Dazu ein Merkzettel für die Eröffnungslücke (state.gap): alle Verschiebungen der WIBO-10-Werte zwischen Handelsschluss und
// Eröffnungsauktion je Ursache (opengap.js zerlegt damit die Lücke des Leitindex und nennt die stärksten Meldungen).
import { INDEX_SYMBOLS } from './world.js';

const MIN = 0.0004;          // kleinere Verschiebungen ignorieren
const KEEP_DAYS = 3;
/** Phasen ohne fortlaufenden Handel, in denen sich die Eröffnungslücke aufbaut (wie economy.js) */
const GAP_PHASES = new Set(['closed', 'preopen', 'opening']);
/** höchstens so viele Ursachen je Schließzeit (die kleinsten fallen heraus) */
const GAP_KEEP = 120;

export class Causes {
  constructor(g, saved) {
    this.g = g;
    this.label = null;
    this.state = { bySym: {}, ...(saved ?? {}) };
  }
  snapshot() { return this.state; }

  set(label) { this.label = label ? String(label).slice(0, 140) : null; }
  /** fn mit Ursache ausführen, danach die vorige Ursache wiederherstellen */
  with(label, fn) {
    const prev = this.label;
    this.set(label);
    try { return fn(); } finally { this.label = prev; }
  }

  record(s, factor) {
    if (!this.label || !s || !Number.isFinite(factor) || factor <= 0 || factor === 1) return;
    this.#gap(s, factor);
    if (Math.abs(factor - 1) < MIN) return;
    const day = this.g.day;
    const list = (this.state.bySym[s.symbol] ??= []);
    let d = list.find((x) => x.day === day);
    if (!d) { d = { day, items: {} }; list.push(d); while (list.length > KEEP_DAYS) list.shift(); }
    const it = (d.items[this.label] ??= { lr: 0, ts: 0, n: 0 });
    it.lr += Math.log(factor); it.ts = this.g.clock.now(); it.n++;
    const keys = Object.keys(d.items);
    if (keys.length > 30) {   // kleinste Einträge verwerfen
      keys.sort((a, b) => Math.abs(d.items[a].lr) - Math.abs(d.items[b].lr));
      for (const k of keys.slice(0, keys.length - 30)) delete d.items[k];
    }
  }

  /** Eröffnungslücke: Verschiebung eines WIBO-10-Werts seit dem letzten Handelsschluss je Ursache merken (auch kleine) */
  #gap(s, factor) {
    const m = this.g.market;
    if (!m || !GAP_PHASES.has(m.phase) || !INDEX_SYMBOLS.has(s.symbol)) return;
    const key = m.lastCloseAt || 0;
    if (this.state.gap?.key !== key) this.state.gap = { key, items: {} };
    const items = this.state.gap.items;
    const it = (items[this.label] ??= {});
    it[s.symbol] = (it[s.symbol] ?? 0) + Math.log(factor);
    const keys = Object.keys(items);
    if (keys.length > GAP_KEEP) {
      const size = (k) => Object.values(items[k]).reduce((a, x) => a + Math.abs(x), 0);
      const drop = keys.filter((k) => k !== this.label).sort((a, b) => size(a) - size(b)).slice(0, keys.length - GAP_KEEP);
      for (const k of drop) delete items[k];
    }
  }

  /** Merkzettel der laufenden Schließzeit (nur, wenn er zum letzten Handelsschluss gehört) */
  gapLedger() {
    const gp = this.state.gap;
    return gp && gp.key === (this.g.market?.lastCloseAt || 0) ? gp.items : {};
  }

  /** Top-Ursachen je Tag (neuester zuerst), Beitrag in % */
  view(symbol) {
    const list = this.state.bySym[symbol] ?? [];
    return [...list].reverse().map((d) => ({
      day: d.day,
      items: Object.entries(d.items).map(([label, x]) => ({ label, pct: (Math.exp(x.lr) - 1) * 100, ts: x.ts, n: x.n }))
        .filter((x) => Math.abs(x.pct) >= 0.05).sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct)).slice(0, 6),
    })).filter((d) => d.items.length);
  }

  onSeason() { this.state.bySym = {}; }
}
