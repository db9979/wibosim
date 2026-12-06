// Prognose-Tippspiel: Nach Handelsschluss (abends, am Wochenende) tippen Spieler auf den nächsten Handelstag.
//  – Fragen: Eröffnung des WIBO-10, Quartalszahlen gegen den Konsens, Zinsentscheid, Ausgabepreis eines
//    Börsengangs, WiboCoin bis zur Eröffnung, beste Branche des Tages.
//  – Tipps bis zur Vorbörse des nächsten Handelstags. Kein Geldeinsatz – Punkte, XP und eine eigene Rangliste je Saison.
//  – Serien richtiger Tipps bringen Bonuspunkte. Rivalen tippen mit.
import { SECTORS } from './world.js';
import { uid, fmt } from './util.js';

const PTS = { index_open: 10, earnings: 10, wibc: 10, cb: 15, ipo: 20, sector: 25 };

export class Predict {
  constructor(g, saved) {
    this.g = g;
    this.state = { questions: [], scores: {}, season: g.season?.n ?? 1, history: [], ...(saved ?? {}) };
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return this.state; }
  get qs() { return this.state.questions; }

  // ================================================================ Fragen anlegen (nach Handelsschluss)
  onClose() {
    const g = this.g;
    if (!this.cfg.predictEnabled) return;
    if (this.state.season !== g.season.n) this.#newSeason();
    // offene Branchenfrage des abgelaufenen Tages auflösen
    for (const q of this.qs.filter((x) => x.kind === 'sector' && x.status === 'locked' && x.resolveDay <= g.day)) this.#resolveSector(q);
    const st = g.phaseInfo ?? g.clock.state();
    const lockAt = st.nextPreOpen;
    if (!(lockAt > g.clock.now())) return;
    const day = g.day + 1;
    const add = (q) => this.qs.push({ id: uid(4), day, lockAt, status: 'open', answers: {}, createdAt: g.clock.now(), ...q });
    const idx = g.index();
    add({ kind: 'index_open', text: `Eröffnet der WIBO-10 am nächsten Handelstag höher als heute (Schluss ${fmt(idx.value)})?`, options: [['up', 'Höher'], ['down', 'Tiefer']], ref: idx.value });
    const earn = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && s.fund?.nextEarningsDay === day).slice(0, 2);
    for (const s of earn) add({ kind: 'earnings', symbol: s.symbol, text: `Übertrifft ${s.name} morgen früh den Konsens von ${fmt(s.fund.consensus)} € je Aktie?`, options: [['yes', 'Ja, besser'], ['no', 'Nein, schwächer']] });
    if (g.econ.nextCbDay() === day) {
      const e = g.econ.cbExpect;
      add({ kind: 'cb', text: `Zinsentscheid am nächsten Handelstag${e ? ` (Markt erwartet ${e.mean >= 0 ? '+' : ''}${Math.round(e.mean * 100)} Bp.)` : ''}: Was macht die Zentralbank?`, options: [['down', 'Senken'], ['hold', 'Halten'], ['up', 'Erhöhen']] });
    }
    for (const x of g.ipo?.pending ?? []) {
      if (x.status !== 'signup' || x.closeDay !== day) continue;
      add({ kind: 'ipo', ref: x.id, symbol: x.symbol, text: `Börsengang ${x.name} (Spanne ${fmt(x.lo)}–${fmt(x.hi)} €): Wo liegt der Ausgabepreis?`, options: [['low', 'Unteres Drittel'], ['mid', 'Mitte'], ['high', 'Oberes Drittel'], ['cancel', 'Abgesagt']] });
    }
    const wibc = g.stocks.get('WIBC');
    if (wibc) add({ kind: 'wibc', text: `Steht WiboCoin zur Eröffnung höher als jetzt (${fmt(wibc.last)} €)?`, options: [['up', 'Höher'], ['down', 'Tiefer']], ref: wibc.last });
    add({ kind: 'sector', text: 'Welche Branche entwickelt sich am nächsten Handelstag am besten?', options: Object.entries(SECTORS).map(([k, v]) => [k, v.name]), resolveDay: day });
    this.state.questions = this.qs.filter((q) => q.status !== 'done').concat(this.qs.filter((q) => q.status === 'done').slice(-40));
    this.g.metaDirty = true;
    this.g.broadcast({ type: 'predict', open: this.qs.filter((q) => q.status === 'open').length });
  }

  // ================================================================ Tippen
  tip(p, id, choice) {
    const q = this.qs.find((x) => x.id === String(id ?? ''));
    if (!q) throw new Error('Unbekannte Frage');
    if (q.status !== 'open' || this.g.clock.now() >= q.lockAt) throw new Error('Tipps für diese Frage sind geschlossen');
    if (!q.options.some(([k]) => k === choice)) throw new Error('Ungültiger Tipp');
    const first = !q.answers[p.id];
    q.answers[p.id] = choice;
    // WiboCoin handelt rund um die Uhr: „höher als jetzt“ heißt höher als der Kurs beim (letzten) Tipp – sonst wäre
    // der Tipp am Wochenende längst entschieden und der Text nennte einen veralteten Kurs
    if (q.kind === 'wibc') { const s = this.g.stocks.get('WIBC'); if (s?.last > 0) (q.refs ??= {})[p.id] = s.last; }
    this.g.metaDirty = true;
    if (first && !p.rival) this.g.prog.event(p, 'tip');
    return this.publicQ(q, p);
  }

  /** Rivalen tippen (aus rivals.js) */
  rivalTips() {
    const g = this.g;
    for (const q of this.qs) {
      if (q.status !== 'open') continue;
      for (const p of g.rivals?.active() ?? []) {
        if (q.answers[p.id] || Math.random() < 0.3) continue;
        const style = g.rivals.character(p).style;
        let c = q.options[Math.floor(Math.random() * q.options.length)][0];
        if (q.kind === 'index_open' || q.kind === 'wibc') c = style === 'contra' ? (g.macro.sentiment > 0 ? 'down' : 'up') : style === 'momentum' ? (g.index().change >= 0 ? 'up' : 'down') : c;
        if (q.kind === 'cb' && g.econ.cbExpect) { const m = g.econ.cbExpect.mean; c = m > 0.1 ? 'up' : m < -0.1 ? 'down' : 'hold'; if (style === 'contra') c = c === 'hold' ? 'up' : 'hold'; }
        try { this.tip(p, q.id, c); } catch { /* egal */ }
      }
    }
  }

  // ================================================================ Auflösen
  /** nach der Eröffnungsauktion */
  onOpen() {
    const g = this.g;
    for (const q of this.qs) {
      if (q.status === 'done' || q.day > g.day) continue;
      if (q.kind === 'index_open') this.#resolve(q, g.index().value > q.ref ? 'up' : 'down');
      else if (q.kind === 'wibc') { const s = g.stocks.get('WIBC'); if (s) this.#resolve(q, s.last > q.ref ? 'up' : 'down', (pid) => (s.last > (q.refs?.[pid] ?? q.ref) ? 'up' : 'down')); }
      else if (q.kind === 'earnings') {
        const last = g.stocks.get(q.symbol)?.fund?.quarters?.at(-1);
        if (last && last.day === q.day) this.#resolve(q, last.surprise > 0 ? 'yes' : 'no');
        else this.#void(q);
      } else if (q.status === 'open') q.status = 'locked';
    }
  }

  tick() {
    const g = this.g, now = g.clock.now();
    for (const q of this.qs) {
      if (q.status === 'open' && now >= q.lockAt) { q.status = 'locked'; g.metaDirty = true; }
      if (q.status === 'done') continue;
      if (q.kind === 'cb' && g.econ.lastDecision && g.econ.lastDecision.ts > q.createdAt && g.day >= q.day) {
        const d = g.econ.lastDecision.decision;
        this.#resolve(q, d > 0 ? 'up' : d < 0 ? 'down' : 'hold');
      } else if (q.kind === 'ipo') {
        const h = g.ipo?.state.history.find((x) => x.id === q.ref);
        if (h) {
          if (h.status === 'cancelled') this.#resolve(q, 'cancel');
          else if (h.price !== null) { const r = (h.price - h.lo) / Math.max(0.01, h.hi - h.lo); this.#resolve(q, r < 1 / 3 ? 'low' : r < 2 / 3 ? 'mid' : 'high'); }
        } else if (g.day > q.day + 2) this.#void(q);
      } else if (q.kind === 'cb' && g.day > q.day + 1) this.#void(q);
    }
  }

  #resolveSector(q) {
    const g = this.g, perf = {};
    for (const s of g.stocks.values()) {
      if (s.kind !== 'stock' || s.delisted || !(s.prevClose > 0)) continue;
      (perf[s.sector] ??= []).push(s.close / s.prevClose - 1);
    }
    const avg = Object.entries(perf).map(([k, a]) => [k, a.reduce((x, y) => x + y, 0) / a.length]).sort((a, b) => b[1] - a[1]);
    if (!avg.length) return this.#void(q);
    q.detail = avg.slice(0, 3).map(([k, v]) => `${SECTORS[k]?.name ?? k} ${(v * 100).toFixed(2).replace('.', ',')} %`).join(' · ');
    this.#resolve(q, avg[0][0]);
  }

  #void(q) { q.status = 'done'; q.correct = null; q.void = true; this.g.metaDirty = true; }

  /** per(pid): richtige Antwort je Spieler (WiboCoin: eigener Bezugskurs), sonst gilt correct für alle */
  #resolve(q, correct, per = null) {
    const g = this.g;
    q.status = 'done';
    q.correct = correct;
    if (per) q.won = [];
    const base = PTS[q.kind] ?? 10;
    let hits = 0;
    for (const [pid, c] of Object.entries(q.answers)) {
      const sc = (this.state.scores[pid] ??= { pts: 0, n: 0, hits: 0, streak: 0, best: 0 });
      sc.n++;
      const p = g.players.get(pid);
      if (c === (per ? per(pid) : correct)) {
        hits++;
        if (per) q.won.push(pid);   // je Spieler entschieden: wer richtig lag (Anzeige „Richtig getippt!“)
        sc.hits++;
        sc.streak++;
        sc.best = Math.max(sc.best, sc.streak);
        const pts = base + Math.min(10, 2 * (sc.streak - 1));
        sc.pts += pts;
        if (p && !p.rival) {
          g.prog.addXp(p, pts);
          g.prog.event(p, 'tip_hit');
          g.sendTo(pid, { type: 'predictResult', ok: true, text: q.text, pts, streak: sc.streak });
        }
      } else {
        sc.streak = 0;
        if (p && !p.rival) g.sendTo(pid, { type: 'predictResult', ok: false, text: q.text, pts: 0 });
      }
    }
    q.hitRate = Object.keys(q.answers).length ? hits / Object.keys(q.answers).length : null;
    g.metaDirty = true;
  }

  #newSeason() {
    const top = this.board().slice(0, 3).map((r) => ({ name: r.name, pts: r.pts }));
    if (top.length) this.state.history.unshift({ season: this.state.season, top });
    this.state.history = this.state.history.slice(0, 10);
    this.state.scores = {};
    this.state.questions = [];
    this.state.season = this.g.season.n;
  }

  // ================================================================ Ansichten
  /** Fragetext: WiboCoin nennt den aktuellen Kurs (offen) bzw. den eigenen Bezugskurs (getippt) statt des Kurses zum Schluss */
  #text(q, viewer) {
    if (q.kind !== 'wibc') return q.text;
    const mine = viewer ? q.refs?.[viewer.id] : null;
    if (mine) return `Steht WiboCoin zur Eröffnung höher als bei deinem Tipp (${fmt(mine)} €)?`;
    const s = this.g.stocks.get('WIBC');
    return q.status === 'open' && s?.last > 0 ? `Steht WiboCoin zur Eröffnung höher als jetzt (${fmt(s.last)} €)?` : q.text;
  }

  publicQ(q, viewer = null) {
    const counts = {};
    for (const c of Object.values(q.answers)) counts[c] = (counts[c] ?? 0) + 1;
    const n = Object.keys(q.answers).length;
    return {
      id: q.id, kind: q.kind, text: this.#text(q, viewer), options: q.options.map(([k, l]) => ({ key: k, label: l, share: q.status !== 'open' && n ? (counts[k] ?? 0) / n : null })),
      lockAt: q.lockAt, status: q.status, correct: q.correct ?? null, void: !!q.void, detail: q.detail ?? null, symbol: q.symbol ?? null,
      pts: PTS[q.kind] ?? 10, tips: n, mine: viewer ? q.answers[viewer.id] ?? null : null,
      hit: viewer && q.won && q.answers[viewer.id] ? q.won.includes(viewer.id) : null,
    };
  }
  board() {
    return Object.entries(this.state.scores).map(([pid, sc]) => {
      const p = this.g.players.get(pid);
      return p ? { name: p.name, bot: !!p.rival, pts: sc.pts, n: sc.n, hits: sc.hits, rate: sc.n ? sc.hits / sc.n : 0, streak: sc.streak, best: sc.best } : null;
    }).filter(Boolean).sort((a, b) => b.pts - a.pts || b.rate - a.rate).slice(0, 25);
  }
  view(viewer) {
    const qs = this.qs.filter((q) => q.status !== 'done' || q.createdAt > this.g.clock.now() - (this.g.clock.turbo ? 3 : 72) * (this.g.clock.turbo ? this.cfg.dayMs : 3_600_000));
    const me = viewer ? this.state.scores[viewer.id] ?? null : null;
    return {
      open: qs.filter((q) => q.status === 'open').map((q) => this.publicQ(q, viewer)),
      waiting: qs.filter((q) => q.status === 'locked').map((q) => this.publicQ(q, viewer)),
      done: qs.filter((q) => q.status === 'done').slice(-12).reverse().map((q) => this.publicQ(q, viewer)),
      board: this.board(), me: me ? { ...me, rate: me.n ? me.hits / me.n : 0 } : null, season: this.state.season, history: this.state.history,
    };
  }
}
