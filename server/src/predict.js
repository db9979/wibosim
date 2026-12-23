// Prognose-Tippspiel mit Einsatz: Spieler tippen auf den nächsten Handelstag und setzen dabei eine Sicherheit
// (vorsichtig, normal, sicher). Gewertet wird mit einer quadratischen (Brier-)Regel gegen eine Ausgangswahrscheinlichkeit:
// Ein sicherer Treffer bringt viel, ein sicherer Fehltipp kostet mehr; wer ohne Wissen tippt, verliert im Mittel Punkte.
// Die Regel ist „ehrlich“: Im Mittel am besten fährt, wer die Sicherheit wählt, die seiner Einschätzung entspricht.
//  – Abendrunde (nach Handelsschluss bis zur Vorbörse): Eröffnung des WIBO-10, Ausgabepreis eines Börsengangs,
//    WiboCoin bis zur Eröffnung, beste Branche des Tages; dazu Zahlen und Zinsentscheid, falls nicht schon tagsüber.
//  – Tagesrunde (ab Eröffnung, Einstellung predictDayRound): Zahlen und Zinsentscheid des nächsten Handelstags (bis zur
//    Vorbörse) und „Schließt der WIBO-10 morgen höher als heute?“ (bis Handelsschluss) – für Spieler, die mittags spielen.
//  – Bekannte Information zählt nicht: Die Indexfrage misst gegen die vorbörsliche Indikation zum Zeitpunkt des Tipps
//    (ein später Tipp kennt die Indikation, gewinnt damit aber nichts), WiboCoin gegen den Kurs beim Tipp, die Zinsfrage
//    gegen die Markterwartung beim Tipp (wer dem Markt folgt, bekommt fast nichts; Punkte bringen nur Abweichungen).
//  – Zahlenfrage: gewertet wird gegen die Ausgangslage EARN_BASE (Firmen übertreffen den Konsens etwas öfter, weil
//    schwache Quartale oft schon vorab gewarnt werden) bzw. nach einer Gewinnwarnung gegen WARN_BASE, jeweils zum
//    Zeitpunkt des Tipps – wer immer „Ja“ sagt oder nur die Warnung abliest, gewinnt damit nichts.
//  – Kein Geldeinsatz: Punkte (auch negative) für die Saison-Rangliste, dazu Erfahrung: TIP_XP je gewertetem Tipp und
//    noch einmal je Treffer, unabhängig von den Punkten. Rivalen tippen mit.
import { SECTORS, INDEX_SYMBOLS } from './world.js';
import { uid, fmt, fmtEps } from './util.js';
import { indexIndication } from './offex.js';

/** Punkte eines sicheren Treffers ohne Vorwissen (Skala je Frageart) */
export const PTS = { index_open: 10, index_close: 10, earnings: 10, wibc: 10, cb: 15, ipo: 20, sector: 25 };
/** Sicherheitsstufen: Anteil t des Wegs von der Ausgangswahrscheinlichkeit b bis zur Gewissheit (c = b + (1 − b) · t) */
export const CONF = [
  { lvl: 1, t: 0.2, label: 'vorsichtig' },
  { lvl: 2, t: 0.5, label: 'normal' },
  { lvl: 3, t: 0.8, label: 'sicher' },
];
/** Ausgangslage der Zahlenfrage: Anteil „besser als der Konsens“ ohne bzw. nach Gewinnwarnung (gemessen, docs/BALANCING.md) */
export const EARN_BASE = 0.65, WARN_BASE = 0.05;
/** Erfahrungspunkte je gewertetem Tipp und zusätzlich je Treffer */
export const TIP_XP = 3;
const CONF_BY = new Map(CONF.map((c) => [c.lvl, c]));
const r1 = (x) => Math.round(x * 10) / 10 || 0;
const clampP = (x) => Math.min(0.98, Math.max(0.02, x));

/** Wahrscheinlichkeit, die eine Sicherheitsstufe bei Ausgangswahrscheinlichkeit b ausdrückt */
export const confProb = (b, lvl) => { const c = CONF_BY.get(Number(lvl)) ?? CONF_BY.get(2); return b + (1 - b) * c.t; };

/**
 * Punkte eines Tipps (rein, testbar): quadratische Regel S = (o − b)² − (o − c)², o = 1 bei Treffer, sonst 0;
 * b = Ausgangswahrscheinlichkeit der gewählten Antwort (ohne Vorwissen 1/Anzahl, Zinsfrage: Markterwartung),
 * c = ausgedrückte Wahrscheinlichkeit. Normiert auf (1 − 1/Anzahl)², damit ein sicherer Treffer ohne Vorwissen etwa die
 * Grundpunkte bringt. Auf eine Nachkommastelle gerundet: Ganze Punkte verschoben den Erwartungswert je Sicherheit.
 * @param {{kind: string, n: number, b?: number, lvl?: number, hit: boolean}} x
 */
export function tipPoints({ kind, n, b, lvl = 2, hit }) {
  const k = Math.max(2, n | 0);
  const b0 = 1 / k;
  const bb = clampP(Number.isFinite(b) ? b : b0);
  const c = confProb(bb, lvl);
  const o = hit ? 1 : 0;
  const s = (o - bb) ** 2 - (o - c) ** 2;
  return r1((PTS[kind] ?? 10) * s / (1 - b0) ** 2);
}

export class Predict {
  constructor(g, saved) {
    this.g = g;
    this.state = { questions: [], scores: {}, season: g.season?.n ?? 1, history: [], ...(saved ?? {}) };
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return this.state; }
  get qs() { return this.state.questions; }

  // ================================================================ Bezugswerte
  /** WIBO-10 nach der vorbörslichen Indikation (außerhalb des Handels), sonst der aktuelle Stand */
  indexRef() {
    const g = this.g, v = g.index().value;
    let r = null;
    try { r = indexIndication(g, [...INDEX_SYMBOLS].map((x) => g.stocks.get(x)).filter((s) => s && s.kind === 'stock')); } catch { r = null; }
    return r && Number.isFinite(r.factor) && r.factor > 0 ? v * r.factor : v;
  }
  /** Markterwartung zum Zinsentscheid als Wahrscheinlichkeit je Antwort */
  cbBase() {
    const pr = this.g.econ?.cbExpect?.probs;
    if (!pr) return null;
    const out = { down: 0, hold: 0, up: 0 };
    for (const [k, v] of Object.entries(pr)) out[Number(k) > 0 ? 'up' : Number(k) < 0 ? 'down' : 'hold'] += Number(v) || 0;
    return out;
  }
  /** Ausgangslage der Zahlenfrage: Hat die Firma für dieses Quartal schon gewarnt, verfehlt sie den Konsens fast immer */
  earnBase(sym) {
    const yes = this.g.stocks.get(sym)?.fund?.warningIssued ? WARN_BASE : EARN_BASE;
    return { yes, no: 1 - yes };
  }
  /** Ausgangswahrscheinlichkeit der Antwort key für Spieler pid (Zins- und Zahlenfrage: Stand beim Tipp) */
  #base(q, key, pid = null) {
    if (q.kind === 'cb') { const b = (pid && q.bases?.[pid]) || this.cbBase(); if (b && Number.isFinite(b[key])) return b[key]; }
    if (q.kind === 'earnings' && q.v >= 2) return (pid && q.bases?.[pid]?.[key]) || this.earnBase(q.symbol)[key];
    return 1 / q.options.length;
  }

  // ================================================================ Fragen anlegen
  #add(q) {
    const g = this.g;
    // dieselbe Frage nicht doppelt (Zahlen und Zinsentscheid gibt es schon ab der Tagesrunde)
    if (this.qs.some((x) => x.kind === q.kind && x.day === q.day && (x.symbol ?? null) === (q.symbol ?? null) && (q.kind !== 'ipo' || x.ref === q.ref))) return null;
    const full = { id: uid(4), status: 'open', answers: {}, createdAt: g.clock.now(), v: 2, ...q };
    this.qs.push(full);
    return full;
  }
  /** Punkte einer Frage; vor der Umstellung angelegte Fragen (ohne q.v) werden mit ganzen Punkten zu Ende gespielt */
  #pts(q, b, lvl, hit) {
    const x = tipPoints({ kind: q.kind, n: q.options.length, b, lvl, hit });
    return q.v >= 2 ? x : Math.round(x) || 0;
  }
  /** Zahlen und Zinsentscheid des Handelstags day (Tipps bis lockAt) */
  #eventQs(day, lockAt, round = 'evening') {
    const g = this.g;
    const earn = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && s.fund?.nextEarningsDay === day).slice(0, 2);
    for (const s of earn) this.#add({ kind: 'earnings', day, lockAt, round, symbol: s.symbol, text: `Übertrifft ${s.name} am nächsten Handelstag den Konsens von ${fmtEps(s.fund.consensus)} € je Aktie? Gewertet wird gegen die Ausgangslage: Rund ${Math.round(EARN_BASE * 100)} % der Firmen übertreffen ihn, nach einer Gewinnwarnung fast keine.`, options: [['yes', 'Ja, besser'], ['no', 'Nein, schwächer']] });
    if (g.econ.nextCbDay() === day) {
      this.#add({ kind: 'cb', day, lockAt, round, text: 'Zinsentscheid am nächsten Handelstag: Was macht die Zentralbank? Gewertet wird gegen die Markterwartung zum Zeitpunkt deines Tipps.', options: [['down', 'Senken'], ['hold', 'Halten'], ['up', 'Erhöhen']] });
    }
  }

  /** Tagesrunde nach der Eröffnung (Mittagsspieler): Fragen bis Handelsschluss bzw. bis zur Vorbörse */
  #dayRound() {
    const g = this.g;
    if (this.cfg.predictDayRound === false) return;
    const st = g.phaseInfo ?? g.clock.state();
    const now = g.clock.now();
    if (!(st.closeAt > now) || !(st.nextPreOpen > st.closeAt)) return;
    const day = g.day;
    this.#add({ kind: 'index_close', day, round: 'day', lockAt: st.closeAt, text: 'Schließt der WIBO-10 am nächsten Handelstag höher als heute zum Handelsschluss?', options: [['up', 'Höher'], ['down', 'Tiefer']] });
    this.#eventQs(day + 1, st.nextPreOpen, 'day');
    this.#publish();
  }

  #publish() {
    this.state.questions = this.qs.filter((q) => q.status !== 'done').concat(this.qs.filter((q) => q.status === 'done').slice(-40));
    this.g.metaDirty = true;
    this.g.broadcast({ type: 'predict', open: this.qs.filter((q) => q.status === 'open').length });
  }

  /** nach Handelsschluss: Tagesfragen festhalten bzw. auflösen, Abendrunde anlegen */
  onClose() {
    const g = this.g;
    if (!this.cfg.predictEnabled) return;
    if (this.state.season !== g.season.n) this.#newSeason();
    // offene Branchenfrage des abgelaufenen Tages auflösen
    for (const q of this.qs.filter((x) => x.kind === 'sector' && x.status === 'locked' && x.resolveDay <= g.day)) this.#resolveSector(q);
    // „Schließt der WIBO-10 morgen höher?“: Bezug ist der heutige Schluss, aufgelöst zum Schluss des Folgetags
    const idx = g.index();
    for (const q of this.qs.filter((x) => x.kind === 'index_close' && x.status !== 'done')) {
      if (!Number.isFinite(q.ref) && g.day >= q.day) { q.ref = idx.value; q.refDay = g.day; if (q.status === 'open') q.status = 'locked'; }
      else if (Number.isFinite(q.ref) && g.day > q.refDay) this.#resolve(q, idx.value > q.ref ? 'up' : 'down');
    }
    const st = g.phaseInfo ?? g.clock.state();
    const lockAt = st.nextPreOpen;
    if (!(lockAt > g.clock.now())) { this.#publish(); return; }
    const day = g.day + 1;
    this.#add({ kind: 'index_open', day, lockAt, text: `Eröffnet der WIBO-10 am nächsten Handelstag höher als die vorbörsliche Indikation bei deinem Tipp (Schluss ${fmt(idx.value)})?`, options: [['up', 'Höher'], ['down', 'Tiefer']], ref: idx.value });
    this.#eventQs(day, lockAt);
    for (const x of g.ipo?.pending ?? []) {
      if (x.status !== 'signup' || x.closeDay !== day) continue;
      this.#add({ kind: 'ipo', day, lockAt, ref: x.id, symbol: x.symbol, text: `Börsengang ${x.name} (Spanne ${fmt(x.lo)}–${fmt(x.hi)} €): Wo liegt der Ausgabepreis?`, options: [['low', 'Unteres Drittel'], ['mid', 'Mitte'], ['high', 'Oberes Drittel'], ['cancel', 'Abgesagt']] });
    }
    const wibc = g.stocks.get('WIBC');
    if (wibc) this.#add({ kind: 'wibc', day, lockAt, text: `Steht WiboCoin zur Eröffnung höher als jetzt (${fmt(wibc.last)} €)?`, options: [['up', 'Höher'], ['down', 'Tiefer']], ref: wibc.last });
    this.#add({ kind: 'sector', day, lockAt, text: 'Welche Branche entwickelt sich am nächsten Handelstag am besten?', options: Object.entries(SECTORS).map(([k, v]) => [k, v.name]), resolveDay: day });
    this.#publish();
  }

  // ================================================================ Tippen
  /**
   * Tipp abgeben oder ändern (bis zum Tippschluss).
   * @param {number} [lvl] Sicherheit 1 vorsichtig, 2 normal (Standard), 3 sicher
   */
  tip(p, id, choice, lvl = 2) {
    const q = this.qs.find((x) => x.id === String(id ?? ''));
    if (!q) throw new Error('Unbekannte Frage');
    if (q.status !== 'open' || this.g.clock.now() >= q.lockAt) throw new Error('Tipps für diese Frage sind geschlossen');
    if (!q.options.some(([k]) => k === choice)) throw new Error('Ungültiger Tipp');
    const l = lvl === undefined || lvl === null || lvl === '' ? 2 : Number(lvl);
    if (!CONF_BY.has(l)) throw new Error('Ungültige Sicherheit (vorsichtig, normal oder sicher)');
    const first = !q.answers[p.id];
    q.answers[p.id] = choice;
    (q.conf ??= {})[p.id] = l;
    // Bezug beim Tipp: Was zu diesem Zeitpunkt bekannt ist, zählt nicht als Treffer
    if (q.kind === 'wibc') { const s = this.g.stocks.get('WIBC'); if (s?.last > 0) (q.refs ??= {})[p.id] = s.last; }
    if (q.kind === 'index_open') { const r = this.indexRef(); if (r > 0) (q.refs ??= {})[p.id] = r; }
    if (q.kind === 'cb') { const b = this.cbBase(); if (b) (q.bases ??= {})[p.id] = b; }
    if (q.kind === 'earnings' && q.v >= 2) (q.bases ??= {})[p.id] = this.earnBase(q.symbol);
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
        if (q.kind === 'index_open' || q.kind === 'wibc' || q.kind === 'index_close') c = style === 'contra' ? (g.macro.sentiment > 0 ? 'down' : 'up') : style === 'momentum' ? (g.index().change >= 0 ? 'up' : 'down') : c;
        if (q.kind === 'cb' && g.econ.cbExpect) { const m = g.econ.cbExpect.mean; c = m > 0.1 ? 'up' : m < -0.1 ? 'down' : 'hold'; if (style === 'contra') c = c === 'hold' ? 'up' : 'hold'; }
        const lvl = style === 'contra' || style === 'momentum' ? 2 : 1 + Math.floor(Math.random() * 2);
        try { this.tip(p, q.id, c, lvl); } catch { /* egal */ }
      }
    }
  }

  // ================================================================ Auflösen
  /** nach der Eröffnungsauktion: Abendfragen auflösen, Tagesrunde anlegen */
  onOpen() {
    const g = this.g;
    for (const q of this.qs) {
      if (q.status === 'done' || q.day > g.day) continue;
      if (q.kind === 'index_open') { const v = g.index().value; this.#resolve(q, v > q.ref ? 'up' : 'down', (pid) => (v > (q.refs?.[pid] ?? q.ref) ? 'up' : 'down')); }
      else if (q.kind === 'wibc') { const s = g.stocks.get('WIBC'); if (s) this.#resolve(q, s.last > q.ref ? 'up' : 'down', (pid) => (s.last > (q.refs?.[pid] ?? q.ref) ? 'up' : 'down')); }
      else if (q.kind === 'earnings') {
        const last = g.stocks.get(q.symbol)?.fund?.quarters?.at(-1);
        if (last && last.day === q.day) this.#resolve(q, last.surprise > 0 ? 'yes' : 'no');
        else this.#void(q);
      } else if (q.status === 'open' && q.kind !== 'index_close') q.status = 'locked';
    }
    if (!this.cfg.predictEnabled) return;
    if (this.state.season !== g.season.n) this.#newSeason();
    this.#dayRound();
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
      else if (q.kind === 'index_close' && g.day > q.day + 3) this.#void(q);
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

  /** per(pid): richtige Antwort je Spieler (Index, WiboCoin: eigener Bezug), sonst gilt correct für alle */
  #resolve(q, correct, per = null) {
    const g = this.g;
    q.status = 'done';
    q.correct = correct;
    if (per) q.won = [];
    q.got = {};
    let hits = 0;
    for (const [pid, c] of Object.entries(q.answers)) {
      const sc = (this.state.scores[pid] ??= { pts: 0, n: 0, hits: 0, streak: 0, best: 0 });
      sc.n++;
      const p = g.players.get(pid);
      const hit = c === (per ? per(pid) : correct);
      const lvl = q.conf?.[pid] ?? 2;
      const pts = this.#pts(q, this.#base(q, c, pid), lvl, hit);
      q.got[pid] = pts;
      sc.pts = r1(sc.pts + pts);
      if (hit) {
        hits++;
        if (per) q.won.push(pid);   // je Spieler entschieden: wer richtig lag (Anzeige „Richtig getippt!“)
        sc.hits++;
        sc.streak++;
        sc.best = Math.max(sc.best, sc.streak);
      } else sc.streak = 0;
      if (p && !p.rival) {
        g.prog.addXp(p, TIP_XP * (hit ? 2 : 1));
        if (hit) g.prog.event(p, 'tip_hit');
        g.sendTo(pid, { type: 'predictResult', ok: hit, text: this.#text(q, p), pts, streak: sc.streak, conf: CONF_BY.get(lvl)?.label ?? 'normal' });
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
  /** Fragetext mit dem Bezug des Betrachters (WiboCoin: Kurs, Index: Indikation – jetzt bzw. beim eigenen Tipp) */
  #text(q, viewer) {
    const mine = viewer ? q.refs?.[viewer.id] : null;
    if (q.kind === 'wibc') {
      if (mine) return `Steht WiboCoin zur Eröffnung höher als bei deinem Tipp (${fmt(mine)} €)?`;
      const s = this.g.stocks.get('WIBC');
      return q.status === 'open' && s?.last > 0 ? `Steht WiboCoin zur Eröffnung höher als jetzt (${fmt(s.last)} €)?` : q.text;
    }
    if (q.kind === 'index_open') {
      if (mine) return `Eröffnet der WIBO-10 höher als die Indikation bei deinem Tipp (${fmt(mine)} Punkte)?`;
      if (q.status === 'open') return `Eröffnet der WIBO-10 am nächsten Handelstag höher als die aktuelle vorbörsliche Indikation (${fmt(this.indexRef())} Punkte)?`;
    }
    if (q.kind === 'index_close' && Number.isFinite(q.ref)) return `Schließt der WIBO-10 am nächsten Handelstag höher als ${fmt(q.ref)} Punkte (Schluss vom Tipptag)?`;
    if (q.kind === 'cb') {
      const b = (viewer && q.bases?.[viewer.id]) || (q.status === 'open' ? this.cbBase() : null);
      if (b) return `Zinsentscheid am nächsten Handelstag: Was macht die Zentralbank? Markterwartung${viewer && q.bases?.[viewer.id] ? ' bei deinem Tipp' : ''}: senken ${Math.round(b.down * 100)} %, halten ${Math.round(b.hold * 100)} %, erhöhen ${Math.round(b.up * 100)} %.`;
    }
    if (q.kind === 'earnings' && q.v >= 2 && ((viewer && q.bases?.[viewer.id]) || (q.status === 'open' ? this.earnBase(q.symbol) : null))?.yes === WARN_BASE) return q.text.replace(/ Gewertet wird gegen .*$/, ` Die Firma hat für dieses Quartal schon gewarnt – solche Firmen verfehlen ihn fast immer, gewertet wird deshalb gegen ${Math.round(WARN_BASE * 100)} %.`);
    return q.text;
  }

  publicQ(q, viewer = null) {
    const counts = {};
    for (const c of Object.values(q.answers)) counts[c] = (counts[c] ?? 0) + 1;
    const n = Object.keys(q.answers).length;
    // Einsatz je Antwort und Sicherheit: Punkte bei Treffer und bei Fehltipp (Zinsfrage: gegen die aktuelle Erwartung)
    const pay = (key) => CONF.map((c) => {
      const b = this.#base(q, key, q.status === 'open' ? null : viewer?.id);
      return { lvl: c.lvl, label: c.label, conf: Math.round(confProb(clampP(b), c.lvl) * 100), win: this.#pts(q, b, c.lvl, true), lose: this.#pts(q, b, c.lvl, false) };
    });
    const mine = viewer ? q.answers[viewer.id] ?? null : null;
    return {
      id: q.id, kind: q.kind, text: this.#text(q, viewer),
      options: q.options.map(([key, l]) => ({ key, label: l, share: q.status !== 'open' && n ? (counts[key] ?? 0) / n : null, ...(q.status === 'open' ? { pay: pay(key) } : {}) })),
      lockAt: q.lockAt, status: q.status, correct: q.correct ?? null, void: !!q.void, detail: q.detail ?? null, symbol: q.symbol ?? null,
      pts: PTS[q.kind] ?? 10, tips: n, mine, mineLvl: mine ? q.conf?.[viewer.id] ?? 2 : null,
      got: viewer && q.got && Number.isFinite(q.got[viewer.id]) ? q.got[viewer.id] : null,
      hit: viewer && q.won && q.answers[viewer.id] ? q.won.includes(viewer.id) : null,
      round: q.round ?? 'evening',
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
      conf: CONF.map(({ lvl, label }) => ({ lvl, label })), dayRound: this.cfg.predictDayRound !== false,
    };
  }
}
