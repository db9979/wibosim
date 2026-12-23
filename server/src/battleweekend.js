// Wochenend-Modi der Battles ohne Handel (battles.js): „Montags-Tipp“ und „Wochenend-Portfolio“.
// Ein Wochenend-Fenster (Slot) gehört zum nächsten Handelstag nach einem freien Tag (Wochenende, Feiertag). Es öffnet
// nach Handelsschluss vor dem freien Tag und schließt am Vorabend des Handelstags (Abgabeschluss, Standard 20 Uhr).
//  – Montags-Tipp: Beide tippen die Eröffnungskurse einiger Aktien; gewertet nach der Eröffnungsauktion, wer im
//    Schnitt näher dran liegt (ähnlich dem Prognose-Tippspiel, predict.js). Fehlender Tipp zählt mit 10 % Abweichung.
//  – Wochenend-Portfolio: Zielgewichte für bis zu acht Aktien (Rest bleibt Bargeld, 0 %); gewertet die Entwicklung
//    vom Abgabeschluss bis 12 Uhr am Handelstag – Nachrichten vom Wochenende fließen am Montag in die Kurse ein.
// Die Abgabe gilt je Spieler und Fenster, auch für mehrere Battles (Turnierrunden am Montag werden sofort gewertet).
// Zeitraffer: jedes Fenster gehört zum übernächsten bzw. nächsten Turbo-Tag. Zeiten hier: Spieluhr (g.clock).
import { isTradingDate, zonedTs } from './calendar.js';
import { pickThree } from './indices.js';
import { shuffled } from './util.js';

const DAY = 86_400_000;
export const TIP_MISS = 10;        // Abweichung (Prozentpunkte) für einen fehlenden Tipp
export const PF_MAX = 8;           // höchstens so viele Werte im Wochenend-Portfolio
const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const hm = (s, def) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? '')); return m ? [Number(m[1]), Number(m[2])] : def; };
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

export class WeekendSlots {
  constructor(g, saved) {
    this.g = g;
    this.slots = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  }
  get cfg() { return this.g.cfg; }
  /** Abstand Wanduhr − Spieluhr (Battles rechnen mit der Wanduhr; im Betrieb 0) */
  get off() { return Date.now() - this.g.clock.now(); }

  /** Alte Fenster kappen: behalten, was ein laufendes Battle braucht, sonst die letzten vier */
  snapshot(keep = new Set()) {
    const keys = Object.keys(this.slots).sort((a, b) => this.#ord(b) - this.#ord(a));
    for (const k of keys.slice(4)) if (!keep.has(k)) delete this.slots[k];
    return this.slots;
  }
  #ord(key) { const m = /^T(\d+)$/.exec(key); return m ? Number(m[1]) : Date.parse(key) || 0; }

  /**
   * Offenes Fenster für neue Battles und Abgaben (Spieluhr) oder null.
   * @returns {{key: string, lockAt: number, tipAt: number, pfEvalAt: number} | null}
   */
  window(now = this.g.clock.now()) {
    const clock = this.g.clock, cfg = this.cfg;
    const st = clock.state(now);
    if (clock.turbo) {
      const dayMs = Number(cfg.dayMs) || 15 * 60_000;
      const idx = Math.floor((now - clock.turboEpoch) / dayMs);
      const pos = now - clock.turboEpoch - idx * dayMs;
      const n = idx + (pos < 0.6 * dayMs ? 1 : 2);
      const start = clock.turboEpoch + n * dayMs;
      return { key: `T${n}`, lockAt: start, tipAt: start + Math.min(15_000, dayMs * 0.05), pfEvalAt: start + Math.round(0.35 * dayMs) };
    }
    if (st.phase !== 'closed') return null;
    const [y, m, d] = String(st.date).split('-').map(Number);
    const prev = new Date(Date.UTC(y, m - 1, d) - DAY);
    const py = prev.getUTCFullYear(), pm = prev.getUTCMonth() + 1, pd = prev.getUTCDate();
    if (isTradingDate(py, pm, pd)) return null;   // kein freier Tag vor dem nächsten Handelstag
    const [lh, lm] = hm(cfg.battleWkLock, [20, 0]);
    const lockAt = zonedTs(py, pm, pd, lh, lm, cfg.timezone);
    if (now >= lockAt) return null;
    const [eh, em] = hm(cfg.battleWkPfEval, [12, 0]);
    return { key: st.date, lockAt, tipAt: st.openAt, pfEvalAt: zonedTs(y, m, d, eh, em, cfg.timezone) };
  }

  /** Fenster für ein neues Battle: vorgegebenes (Turnierrunde) oder das offene; legt es bei Bedarf an */
  forStart(key = null) {
    if (key && this.slots[key]) return this.slots[key];
    const w = this.window();
    if (!w) return null;
    return this.slots[w.key] ?? this.#create(w);
  }

  #create(w) {
    const g = this.g;
    const listed = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && !s.allDay && s.last > 0);
    const segOf = (sym) => g.indices?.segOf?.(sym) ?? 'large';
    const big = [...listed].sort((a, b) => b.last * b.shares - a.last * a.shares).slice(0, 2).map((s) => s.symbol);
    const tip = [...big];
    for (const sym of pickThree(listed.filter((s) => !big.includes(s.symbol)), segOf)) if (tip.length < 5) tip.push(sym);
    const ref = Object.fromEntries(tip.map((sym) => { const s = g.stocks.get(sym); return [sym, r2(s.close ?? s.last)]; }));
    const slot = { key: w.key, lockAt: w.lockAt, tipAt: w.tipAt, pfEvalAt: w.pfEvalAt, tip, ref, entries: {}, locked: false, lockPx: null, idxLock: null, tipOpen: null, pfPx: null, idxEval: null, createdAt: g.clock.now() };
    this.slots[w.key] = slot;
    g.metaDirty = true;
    return slot;
  }

  /** Auswertungszeitpunkt (Spieluhr) je Art */
  evalAt(slot, kind) { return kind === 'tip' ? slot.tipAt : slot.pfEvalAt; }
  /** Wanduhr */
  wall(t) { return Math.round(t + this.off); }

  // ================================================================ Abgabe
  /** Abgabe eines Spielers ({tip: {SYM: Kurs}} bzw. {pf: {SYM: Gewicht %}}); bis zum Abgabeschluss änderbar */
  submit(p, bt, data = {}) {
    const g = this.g;
    const slot = this.slots[bt.wkSlot];
    if (!slot) throw new Error('Wochenend-Fenster nicht gefunden');
    if (slot.locked || g.clock.now() >= slot.lockAt) throw new Error('Abgabeschluss ist vorbei – deine Abgabe steht fest');
    const e = slot.entries[p.id] ?? (slot.entries[p.id] = {});
    if (bt.wkKind === 'tip') e.tip = this.#cleanTip(slot, data.tip);
    else e.pf = this.cleanPf(data.pf);
    e.ts = g.clock.now();
    g.metaDirty = true;
    return e;
  }

  #cleanTip(slot, tip) {
    if (!tip || typeof tip !== 'object') throw new Error('Bitte mindestens einen Kurs tippen');
    const out = {};
    for (const sym of slot.tip) {
      const raw = tip[sym];
      if (raw === undefined || raw === null || raw === '') continue;
      const v = Number(String(raw).replace(',', '.'));
      const ref = slot.ref[sym];
      if (!(v > 0) || v < ref * 0.5 || v > ref * 1.5) throw new Error(`${sym}: Tipp muss zwischen ${r2(ref * 0.5)} und ${r2(ref * 1.5)} € liegen`);
      out[sym] = r2(v);
    }
    if (!Object.keys(out).length) throw new Error('Bitte mindestens einen Kurs tippen');
    return out;
  }

  /** Zielgewichte prüfen: bis zu acht gelistete Aktien, ganze Prozent, zusammen höchstens 100 % */
  cleanPf(pf) {
    const g = this.g;
    if (!pf || typeof pf !== 'object') throw new Error('Bitte mindestens einen Wert mit Gewicht angeben');
    const out = {};
    let sum = 0;
    for (const [sym, raw] of Object.entries(pf)) {
      const w = Math.round(Number(raw));
      if (!w) continue;
      const s = g.stocks.get(String(sym));
      if (!s || s.kind !== 'stock' || s.delisted || s.allDay) throw new Error(`${sym}: nur gelistete Aktien sind erlaubt`);
      if (!(w >= 1 && w <= 100)) throw new Error(`${sym}: Gewicht zwischen 1 und 100 %`);
      out[s.symbol] = w;
      sum += w;
    }
    const n = Object.keys(out).length;
    if (!n) throw new Error('Bitte mindestens einen Wert mit Gewicht angeben');
    if (n > PF_MAX) throw new Error(`Höchstens ${PF_MAX} Werte`);
    if (sum > 100) throw new Error(`Zusammen höchstens 100 % (jetzt ${sum} %) – der Rest bleibt Bargeld`);
    return out;
  }

  /** Rivalen geben selbst ab (beim Start ihres Battles), nach ihrem Stil */
  autoEntry(p, bt) {
    const g = this.g, slot = this.slots[bt.wkSlot];
    if (!slot || slot.locked || slot.entries[p.id]?.[bt.wkKind]) return;
    const style = g.rivals?.character?.(p)?.style ?? 'index';
    const idx = g.index?.() ?? { change: 0 };
    const tilt = style === 'momentum' ? Math.sign(idx.change) * 0.004 : style === 'contra' ? -Math.sign(idx.change) * 0.004 : 0;
    const e = slot.entries[p.id] ?? (slot.entries[p.id] = {});
    if (bt.wkKind === 'tip') {
      e.tip = Object.fromEntries(slot.tip.map((sym) => [sym, r2(slot.ref[sym] * (1 + tilt + gauss() * 0.012))]));
    } else {
      const listed = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && !s.allDay && s.last > 0);
      const chg = (s) => s.last / (s.prevClose || s.last) - 1;
      const order = style === 'momentum' ? listed.sort((a, b) => chg(b) - chg(a))
        : style === 'contra' ? listed.sort((a, b) => chg(a) - chg(b))
          : style === 'index' || style === 'income' ? listed.sort((a, b) => b.last * b.shares - a.last * a.shares)
            : shuffled(listed);
      const pick = order.slice(0, 3 + Math.floor(Math.random() * 3));
      const w = Math.floor((style === 'income' ? 80 : 100) / Math.max(1, pick.length));
      e.pf = Object.fromEntries(pick.map((s) => [s.symbol, w]));
    }
    e.ts = g.clock.now();
    e.auto = true;
    g.metaDirty = true;
  }

  // ================================================================ Ablauf
  #past(key) {
    const d = this.g.market?.date;
    if (!d) return false;
    const a = /^T(\d+)$/.exec(key), b = /^T(\d+)$/.exec(d);
    return a && b ? Number(b[1]) > Number(a[1]) : !a && !b && d > key;
  }

  /** Abgabeschluss: Kurse und WIBO-10 festhalten; Portfolio am Handelstag um 12 Uhr werten */
  tick(now = this.g.clock.now()) {
    const g = this.g;
    for (const slot of Object.values(this.slots)) {
      if (!slot.locked && now >= slot.lockAt) this.#lock(slot);
      const today = g.market?.date === slot.key && ['continuous', 'closing', 'closed'].includes(g.market.phase);
      if (slot.locked && !slot.pfPx && ((today && now >= slot.pfEvalAt) || this.#past(slot.key))) {
        slot.pfPx = Object.fromEntries(Object.keys(slot.lockPx ?? {}).map((sym) => [sym, g.stocks.get(sym)?.last ?? slot.lockPx[sym]]));
        slot.idxEval = g.index().value;
        g.metaDirty = true;
      }
      if (slot.locked && !slot.tipOpen && this.#past(slot.key)) this.onOpen(true);   // Server war bei der Eröffnung aus
    }
  }

  #lock(slot) {
    const g = this.g;
    slot.locked = true;
    slot.lockPx = Object.fromEntries([...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && s.last > 0).map((s) => [s.symbol, s.last]));
    slot.idxLock = g.index().value;
    g.metaDirty = true;
  }

  /** nach der Eröffnungsauktion (game/day.js): Eröffnungskurse für den Montags-Tipp festhalten */
  onOpen(late = false) {
    const g = this.g;
    for (const slot of Object.values(this.slots)) {
      if (slot.tipOpen || !(g.market?.date === slot.key || (late && this.#past(slot.key)))) continue;
      if (!slot.locked) this.#lock(slot);
      slot.tipOpen = Object.fromEntries(slot.tip.map((sym) => { const s = g.stocks.get(sym); return [sym, s?.open ?? s?.last ?? slot.ref[sym]]; }));
      g.metaDirty = true;
    }
  }

  /** Ist die Wertung für dieses Battle fertig? */
  ready(bt) {
    const slot = this.slots[bt.wkSlot];
    return !!slot && (bt.wkKind === 'tip' ? !!slot.tipOpen : !!slot.pfPx);
  }

  // ================================================================ Wertung
  /**
   * Wert für die Rangfolge (höher = besser) einer Seite. Tipp: minus mittlere Abweichung in Prozent (vor der Eröffnung 0).
   * Portfolio: Rendite in Prozent seit Abgabeschluss (vorher 0; zwischen Eröffnung und Wertung laufend).
   * bot = Index-Bot (tippt „unverändert“, Portfolio = WIBO-10).
   */
  score(bt, pid, bot = false) {
    const slot = this.slots[bt.wkSlot];
    if (!slot) return 0;
    const e = bot ? null : slot.entries[pid];
    if (bt.wkKind === 'tip') {
      if (!slot.tipOpen) return 0;
      return -this.tipDev(slot, bot ? slot.ref : e?.tip);
    }
    if (!slot.locked || !slot.lockPx) return 0;
    const g = this.g;
    if (bot) return r4(((slot.idxEval ?? g.index().value) / (slot.idxLock || 1) - 1) * 100);
    let ret = 0;
    for (const [sym, w] of Object.entries(e?.pf ?? {})) {
      const p0 = slot.lockPx[sym];
      if (!p0) continue;
      const p1 = slot.pfPx?.[sym] ?? g.stocks.get(sym)?.last ?? p0;
      ret += (w / 100) * (p1 / p0 - 1);
    }
    return r4(ret * 100);
  }

  /** mittlere Abweichung (Prozent) eines Tipps von den Eröffnungskursen */
  tipDev(slot, tip) {
    const syms = slot.tip.filter((sym) => slot.tipOpen?.[sym] > 0);
    if (!syms.length) return 0;
    const sum = syms.reduce((a, sym) => a + (tip?.[sym] > 0 ? Math.abs(tip[sym] / slot.tipOpen[sym] - 1) * 100 : TIP_MISS), 0);
    return r4(sum / syms.length);
  }

  // ================================================================ Ansicht
  /** Angaben zum Fenster für die Battle-Karte; Abgabe des Gegners erst nach dem Abgabeschluss */
  view(bt, pid = null) {
    const g = this.g, slot = this.slots[bt.wkSlot];
    if (!slot) return null;
    const opp = pid === bt.a ? bt.b : pid === bt.b ? bt.a : null;
    const names = Object.fromEntries(slot.tip.map((sym) => [sym, g.stocks.get(sym)?.name ?? sym]));
    const pub = (id) => {
      const e = slot.entries[id];
      if (!e) return null;
      return bt.wkKind === 'tip' ? { tip: e.tip ?? null, ts: e.ts } : { pf: e.pf ?? null, ts: e.ts };
    };
    const mine = pid ? pub(pid) : null;
    const show = slot.locked;
    return {
      kind: bt.wkKind, key: slot.key, lockAt: this.wall(slot.lockAt), evalAt: this.wall(this.evalAt(slot, bt.wkKind)), locked: !!slot.locked, done: this.ready(bt),
      tip: bt.wkKind === 'tip' ? slot.tip.map((sym) => ({ symbol: sym, name: names[sym], ref: slot.ref[sym], open: slot.tipOpen?.[sym] ?? null })) : null,
      lockPx: bt.wkKind === 'pf' && show ? slot.lockPx : null,
      mine, oppDone: opp ? !!slot.entries[opp]?.[bt.wkKind] || opp === 'bot:index' : null,
      a: show ? pub(bt.a) : null,
      b: show ? (bt.b === 'bot:index' ? { bot: true } : pub(bt.b)) : null,
      miss: TIP_MISS, pfMax: PF_MAX,
    };
  }
}
