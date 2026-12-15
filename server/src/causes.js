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
/** höchstens so viele Ursachen je Wert im Fenster seit Handelsschluss */
const WIN_KEEP = 16;   // früher 24 (Meta-Stand im Langlauf); die Erklärung nennt ohnehin nur die größten
/** Ursachen je Wert und Tag (view zeigt die 6 größten; mehr hielt nur den Meta-Stand groß – früher 30) */
const DAY_KEEP = 8;
/** Beitrag (log.) zum Speichern runden */
const rnd = (x) => (Number.isFinite(x) ? Math.round(x * 1e7) / 1e7 : x);

export class Causes {
  constructor(g, saved) {
    this.g = g;
    this.label = null;
    this.state = { bySym: {}, ...(saved ?? {}) };
  }
  /**
   * Gespeicherter Stand: Beiträge auf 7 Nachkommastellen (log.) gerundet – angezeigt werden Prozent mit zwei Stellen, die
   * vollen 17 Stellen machten rund ein Zehntel des Meta-Stands aus (docs/BETRIEB.md). Der laufende Stand bleibt ungerundet.
   */
  snapshot() {
    const st = this.state, items = (o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, { ...x, lr: rnd(x.lr) }]));
    const win = (w) => w && { ...w, bySym: Object.fromEntries(Object.entries(w.bySym).map(([sym, o]) => [sym, items(o)])) };
    return {
      ...st,
      bySym: Object.fromEntries(Object.entries(st.bySym).map(([sym, list]) => [sym, list.map((d) => ({ ...d, items: items(d.items) }))])),
      ...(st.win ? { win: win(st.win) } : {}),
      ...(st.winPrev ? { winPrev: win(st.winPrev) } : {}),
      ...(st.gap ? { gap: { ...st.gap, items: Object.fromEntries(Object.entries(st.gap.items).map(([k, o]) => [k, Object.fromEntries(Object.entries(o).map(([sym, x]) => [sym, rnd(x)]))])) } } : {}),
    };
  }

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
    this.#win(s, factor);
    try { this.g.diag?.onCause?.(s, this.label, Math.log(factor)); } catch { /* nur Statistik (Nachrichtenbilanz, diaglog.js) */ }
    if (Math.abs(factor - 1) < MIN) return;
    const day = this.g.day;
    if (this.prunedDay !== day) this.prune(day);
    const list = (this.state.bySym[s.symbol] ??= []);
    let d = list.find((x) => x.day === day);
    if (!d) { d = { day, items: {} }; list.push(d); while (list.length > KEEP_DAYS) list.shift(); }
    const it = (d.items[this.label] ??= { lr: 0, ts: 0, n: 0 });
    it.lr += Math.log(factor); it.ts = this.g.clock.now(); it.n++;
    const keys = Object.keys(d.items);
    if (keys.length > DAY_KEEP) {   // kleinste Einträge verwerfen (die laufende Ursache bleibt)
      const drop = keys.filter((k) => k !== this.label).sort((a, b) => Math.abs(d.items[a].lr) - Math.abs(d.items[b].lr));
      for (const k of drop.slice(0, keys.length - DAY_KEEP)) delete d.items[k];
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

  /** Fenster seit dem letzten Handelsschluss: Ursache → {lr, ts, n} je Wert (das vorige Fenster wandert nach winPrev) */
  #win(s, factor) {
    const key = this.g.market?.lastCloseAt || 0;
    let w = this.state.win;
    if (w?.key !== key) { if (w) this.state.winPrev = w; w = this.state.win = { key, bySym: {} }; }
    const items = (w.bySym[s.symbol] ??= {});
    const it = (items[this.label] ??= { lr: 0, ts: 0, n: 0 });
    it.lr += Math.log(factor); it.ts = this.g.clock?.now?.() ?? Date.now(); it.n++;
    const keys = Object.keys(items);
    if (keys.length > WIN_KEEP) {
      const drop = keys.filter((k) => k !== this.label).sort((a, b) => Math.abs(items[a].lr) - Math.abs(items[b].lr)).slice(0, keys.length - WIN_KEEP);
      for (const k of drop) delete items[k];
    }
  }

  /**
   * Ursachen der laufenden Tagesveränderung je Wert: {symbol: {label: {lr, ts, n}}}. Während des Handelstags (und davor)
   * das Fenster seit dem letzten Schluss; nach dem heutigen Schluss das abgeschlossene Fenster des Tages (danach eingetroffene
   * Meldungen wirken erst auf den nächsten Tag).
   */
  dayLedger() {
    const m = this.g.market ?? {};
    const key = m.lastCloseAt || 0;
    const closedToday = m.phase === 'closed' && key > 0 && key >= (m.openedAt || 0);
    const w = this.state.win, wp = this.state.winPrev;
    if (closedToday) return (w && w.key !== key ? w : wp && wp.key !== key ? wp : null)?.bySym ?? {};
    return w?.key === key ? w.bySym : {};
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

  /**
   * Einmal je Handelstag: Tage älter als KEEP_DAYS und Werte ohne solche Tage (eingestellt, lange ohne Ursache) entfernen.
   * Gekürzt wurde sonst nur beim nächsten Eintrag desselben Werts – eingestellte Werte blieben für immer im Meta-Stand
   * (Langlauf: Meta-Schnappschuss wuchs mit jedem Rückzug).
   */
  prune(day = this.g.day) {
    this.prunedDay = day;
    for (const [sym, list] of Object.entries(this.state.bySym)) {
      const keep = (list ?? []).filter((d) => d.day > day - KEEP_DAYS);
      if (!keep.length || this.g.stocks?.get(sym)?.delisted) delete this.state.bySym[sym];
      else if (keep.length !== list.length) this.state.bySym[sym] = keep;
    }
  }

  onSeason() { this.state.bySym = {}; this.state.win = null; this.state.winPrev = null; }
}
