// Zeichnungen im Kurschart je Spieler und Wertpapier (Trendlinie, waagerechte Linie, Zone, Fibonacci) – gespeichert in
// einer eigenen kleinen Tabelle (chart_drawings, store.js), damit sie Neuladen und Gerätewechsel überstehen. Linien können
// einen Linienalarm tragen: Kreuzt der Kurs die Linie in der gewählten Richtung, meldet der Server das einmalig über
// denselben Weg wie Kursalarme (notify -> Posteingang, Hinweis, Push nach den Einstellungen) und markiert den Alarm als
// ausgelöst. Geprüft wird wie bei Kursalarmen: Börsenwerte nur im Börsenhandel, Krypto rund um die Uhr. Eine Trendlinie
// rechnet der Server auf demselben Kerzenraster weiter, auf dem sie gezeichnet wurde (d.x: Minuten- bzw. Tageskerzen),
// damit Alarm und gezeichnete Linie übereinstimmen – Nächte und Wochenenden ohne Kerzen schieben sie nicht weiter. Der
// Kurs zählt zur Kerze, in der er liegt (chartdraw.js trendLevel); andere Ansichten zeichnen die Linie mit denselben
// Regeln über ihre eigenen Kerzen (trendPath), das Raster dafür liefert chart mit grid: true (game/views.js).
// Regeln und Grenzen stehen in public/js/chartdraw.js (Client und Server gleich).
import { fmt } from './util.js';
import {
  cleanDrawings, mergeDrawings, armedCount, linePriceAt, trendLevel, dayGrid, gridFor, bucketGrid, crossed,
  MAX_DRAW_SYMBOLS, MAX_LINE_ALERTS, DRAW_LABEL,
} from '../public/js/chartdraw.js';

const SYM_RE = /^[A-Z0-9.-]{1,16}$/;

export class ChartDrawings {
  /** @param {import('./game.js').Game} g */
  constructor(g) {
    this.g = g;
    /** scharfe Linienalarme: Schlüssel `${pid}|${sym}|${id}` -> {pid, sym, d, prev (Seite des Kurses zuletzt: −1/0/+1)} */
    this.armed = new Map();
    /** Tageskerzen-Raster je Wert (nur Zeitpunkte) für Trendlinien auf Tageskerzen: sym -> {key, bars} */
    this.days = new Map();
    /** Minutenraster je Wert (s.candles, gebündelte Fassungen gemerkt): sym -> {cs, grid} */
    this.mins = new Map();
    this.load();
  }

  /** scharfe Alarme aus der Datenbank sammeln (Start, Neuladen) */
  load() {
    this.armed.clear();
    let rows = [];
    try { rows = this.g.store.drawingsArmed?.() ?? []; } catch (e) { console.warn('[zeichnungen]', e.message); }
    for (const r of rows) {
      let list = [];
      try { list = cleanDrawings(JSON.parse(r.data)); } catch { continue; }
      for (const d of list) if (d.al?.st === 'armed') this.#arm(r.player, r.symbol, d);
    }
  }

  #sym(symbol) {
    const sym = String(symbol ?? '').toUpperCase();
    if (!SYM_RE.test(sym) || !this.g.stocks.get(sym)) throw new Error('Unbekanntes Wertpapier');
    return sym;
  }

  /**
   * Kerzen des Rasters, auf dem eine Trendlinie liegt (wie der Chart sie zeigt): 'c' Minutenkerzen aus dem Speicher,
   * 'd' gespeicherte Tageskerzen samt laufendem Handelstag (fester Zeitpunkt, chartdraw.js dayGrid). Ohne Angabe (ältere
   * Zeichnungen): Minutenkerzen, wenn sie bis zum ersten Anker zurückreichen, sonst Tageskerzen.
   */
  #grid(sym, d) {
    if (d?.k !== 'trend') return null;
    const g = this.g, s = g.stocks.get(sym);
    const cs = s?.candles ?? [];
    const x = d.x ?? (cs.length >= 2 && cs[0].t <= Math.min(d.a.t, d.b.t) ? 'c' : 'd');
    if (x === 'c') {
      const c = this.mins.get(sym);
      const grid = c?.cs === cs ? c.grid : { x: 'c', bars: cs, ms: g.cfg?.candleMs };
      if (c?.cs !== cs) this.mins.set(sym, { cs, grid });
      return gridFor({ ...d, x: 'c' }, { c: grid }) ?? bucketGrid(grid, d.u);   // gebündelt (d.u) wie im Chart, gemerkt am Raster
    }
    const phase = g.market?.phase;
    const key = `${g.day}|${phase}`;
    let c = this.days.get(sym);
    if (c?.key !== key) {
      let rows = [];
      try { rows = g.store.dailyBarsFrom?.(sym, 0) ?? []; } catch { rows = []; }
      const live = (phase === 'continuous' || phase === 'closing') && !rows.some((b) => b.day === g.day);
      c = { key, live, grid: dayGrid(rows, live ? g.clock.now() : 0) };   // laufender Handelstag mit festem Zeitpunkt
      this.days.set(sym, c);
    }
    if (c.live && c.grid.live) c.grid.live = g.clock.now();
    return c.grid;
  }

  /** Kurs der Linie jetzt (Trendlinie auf ihrem Kerzenraster: Kerze, in der „jetzt“ liegt) */
  #level(sym, d) { return d?.k === 'trend' ? trendLevel(d, this.g.clock.now(), this.#grid(sym, d)) : linePriceAt(d, this.g.clock.now()); }

  /** Seite des Kurses zur Linie: −1 darunter, +1 darüber, 0 unbekannt */
  #side(sym, d) {
    const s = this.g.stocks.get(sym);
    const lv = this.#level(sym, d);
    if (!(s?.last > 0) || !Number.isFinite(lv)) return 0;
    return s.last > lv ? 1 : s.last < lv ? -1 : 0;
  }

  #arm(pid, sym, d) { this.armed.set(`${pid}|${sym}|${d.id}`, { pid, sym, d, prev: this.#side(sym, d) }); }

  /** Zeichnungen eines Werts (für den Kurschart) */
  get(p, symbol) {
    const sym = this.#sym(symbol);
    return { symbol: sym, drawings: this.#read(p.id, sym) };
  }

  #read(pid, sym) {
    const raw = this.g.store.drawingsGet(pid, sym);
    if (!raw) return [];
    try { return cleanDrawings(JSON.parse(raw)); } catch { return []; }
  }

  /**
   * Zeichnungen eines Werts ersetzen (der Client schickt die ganze Liste). Grenzen: höchstens MAX_DRAW_PER_SYMBOL je Wert
   * (überzählige fallen weg), höchstens MAX_DRAW_SYMBOLS Werte mit Zeichnungen, höchstens MAX_LINE_ALERTS scharfe
   * Linienalarme über alle Werte. Den Alarmzustand führt der Server (mergeDrawings).
   */
  save(p, symbol, list) {
    const sym = this.#sym(symbol);
    if (!Array.isArray(list)) throw new Error('Ungültige Zeichnungen');
    const prev = this.#read(p.id, sym);
    const next = mergeDrawings(prev, cleanDrawings(list));
    if (next.length && !prev.length && this.g.store.drawingsSymbols(p.id) >= MAX_DRAW_SYMBOLS) throw new Error(`Zeichnungen sind bei höchstens ${MAX_DRAW_SYMBOLS} Werten möglich – lösche ältere Zeichnungen`);
    // scharfe Alarme: diese Liste plus alle anderen Werte des Spielers
    let other = 0;
    for (const a of this.armed.values()) if (a.pid === p.id && a.sym !== sym) other++;
    const mine = armedCount(next);
    const before = armedCount(prev);
    if (mine > before && other + mine > MAX_LINE_ALERTS) throw new Error(`Höchstens ${MAX_LINE_ALERTS} aktive Linienalarme`);
    this.g.store.drawingsSet(p.id, sym, next.length ? JSON.stringify(next) : null);
    for (const k of [...this.armed.keys()]) if (k.startsWith(`${p.id}|${sym}|`)) this.armed.delete(k);
    for (const d of next) if (d.al?.st === 'armed') this.#arm(p.id, sym, d);
    return { symbol: sym, drawings: next };
  }

  /** Kapitalmaßnahme (Split, Abschlag): alle Kurse der Zeichnungen eines Werts umrechnen (map: alter -> neuer Kurs) */
  scale(symbol, map) {
    const sym = String(symbol ?? '');
    for (const r of this.g.store.drawingsOfSymbol(sym)) {
      let list = [];
      try { list = cleanDrawings(JSON.parse(r.data)); } catch { continue; }
      const P = (q) => ({ ...q, p: Math.max(0.0001, Math.round(map(q.p) * 1e6) / 1e6) });
      const next = list.map((d) => ({ ...d, a: P(d.a), ...(d.b ? { b: P(d.b) } : {}), ...(d.al?.px ? { al: { ...d.al, px: map(d.al.px) } } : {}) }));
      this.g.store.drawingsSet(r.player, sym, JSON.stringify(next));
      for (const d of next) if (d.al?.st === 'armed') this.#arm(r.player, sym, d);
    }
  }

  /** Spieler gelöscht: seine Zeichnungen und Alarme entfernen */
  dropPlayer(pid) {
    for (const k of [...this.armed.keys()]) if (k.startsWith(`${pid}|`)) this.armed.delete(k);
    try { this.g.store.drawingsDelPlayer(pid); } catch (e) { console.warn('[zeichnungen]', e.message); }
  }

  /** nach der Eröffnungsauktion: Lücken über eine Linie melden sich mit dem Eröffnungskurs */
  onOpen() { this.check(true); }

  /** je Takt (game.js): Linienalarme prüfen */
  tick() { if (this.armed.size && this.g.tickCount % 2 === 0) this.check(); }

  /** Linienalarme prüfen: Börsenwerte nur im Börsenhandel, Krypto rund um die Uhr; einmalig, dann „ausgelöst“ */
  check(open = false) {
    const g = this.g;
    const live = g.market.phase === 'continuous';
    const now = g.clock.now();
    const fired = new Map();   // `${pid}|${sym}` -> Zeichnungen, die auslösten
    for (const [key, a] of this.armed) {
      const s = g.stocks.get(a.sym);
      const p = g.players.get(a.pid);
      if (!s || !p) { this.armed.delete(key); continue; }
      if (!s.allDay && !live) continue;
      const lv = this.#level(a.sym, a.d);
      if (!Number.isFinite(lv) || !(s.last > 0)) continue;
      const side = s.last > lv ? 1 : s.last < lv ? -1 : 0;
      // erst wenn der Kurs einmal auf der anderen Seite war, zählt das Kreuzen (prev = Seite beim letzten Prüfen)
      const prevPx = a.prev < 0 ? lv - 1e-9 : a.prev > 0 ? lv + 1e-9 : NaN;
      const hit = crossed(a.d.al.dir, prevPx, s.last, lv);
      if (side !== 0) a.prev = side;
      if (!hit) continue;
      this.armed.delete(key);
      const k = `${a.pid}|${a.sym}`;
      if (!fired.has(k)) fired.set(k, []);
      fired.get(k).push({ d: a.d, lv, px: s.last });
    }
    for (const [k, hits] of fired) {
      const [pid, sym] = k.split('|');
      const s = g.stocks.get(sym);
      const list = this.#read(pid, sym);
      for (const h of hits) {
        const d = list.find((x) => x.id === h.d.id);
        if (!d?.al) continue;
        d.al = { ...d.al, st: 'fired', at: now, px: h.px };
        const up = d.al.dir === 'up';
        const where = open && !s.allDay ? ' zur Eröffnung' : '';
        const what = DRAW_LABEL[d.k] ?? 'Linie';
        g.notify(pid, { kind: 'alert', title: `Linienalarm ${sym}: ${fmt(h.px)} €${where}`, text: `${s.name} hat deine ${what} bei ${fmt(h.lv)} € nach ${up ? 'oben' : 'unten'} gekreuzt. Der Alarm ist damit erledigt – im Chart kannst du ihn neu scharf stellen.`, action: { symbol: sym } });
        g.sendTo(pid, { type: 'alert', symbol: sym, price: h.px, target: Math.round(h.lv * 100) / 100, dir: up ? 'above' : 'below', line: true });
      }
      this.g.store.drawingsSet(pid, sym, JSON.stringify(list));
      g.sendTo(pid, { type: 'drawings', symbol: sym, drawings: list });
    }
  }

  /** für Tests und Diagnose */
  view() { return { armed: this.armed.size }; }
}

