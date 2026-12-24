// Zahlungsschwierigkeiten und Insolvenzen von Computerfirmen (docs/BALANCING.md, Abschnitt 68).
//
// Vorher ging in 30 Spieljahren eine einzige Firma pleite: Bis eine Note schlecht genug war, kam fast immer eine Fusion
// dazwischen. Jetzt gerät im Mittel alle npcDistressEveryDays Handelstage eine Firma mit schwacher Note in Not – nie ohne
// Vorwarnung:
//
//   1. Vorwarnung: Ad-hoc-Meldung, die Firma verhandelt mit ihren Gläubigern über eine Stundung. Die Note fällt auf CCC, der
//      innere Wert enthält ab sofort die Ausfallchance (fund.dsLog = ln(1 − npcDistressFail)). Wer die Aktie, ihre Anleihe
//      oder ein Hebelprodukt darauf hält, bekommt eine Nachricht; für den Ausstieg bleiben npcDistressDays Handelstage.
//   2. Entscheidung: Mit npcDistressFail lehnen die Gläubiger ab – Insolvenz ohne Sanierung (credit.default, delist.js):
//      Anleihen zum Restwert, Aktie 0 €. Sonst Rettung: Der Abschlag entfällt, die Note steigt in den B-Bereich.
//
// Der Kurs nach der Vorwarnung ist fair: Der Erwartungswert aus Totalverlust und Rettung entspricht dem Abschlag. Die
// Chance steht in der Meldung; wann und wie es ausgeht, weiß niemand vorher (Hash aus Salz, Kürzel und Tag erst am Tag der
// Entscheidung). Zufall nur per Hash – andere Zufallsfolgen des Spiels ändern sich nicht.
//
// Auswahl: nur Computerfirmen mit Note MIN_N (BB) oder schlechter, gewichtet mit der Ausfallwahrscheinlichkeit der Note (ratings.js), mit
// Verlusten 1,5-fach; keine laufende Fusion, Übernahme oder Abspaltung, kein Börsengang im letzten halben Jahr. Auch der
// Ausfall aus der Ratingüberprüfung (credit.review) beginnt bei Computerfirmen mit der Vorwarnung.
//
// Speicherung: meta.npcDistress {salt, nextDay, open: [{sym, day, due, n0}], stats}; an der Aktie fund.dsLog und fund.ds.
import { hashUnit } from './margins.js';
import { clamp } from './util.js';
import { RATINGS, defaultProbQ, N_CCC } from './ratings.js';
import { cancelPendingDividend } from './fundamentals.js';

/** schwächste Note, ab der eine Firma in Not geraten kann (BB) */
export const MIN_N = 11;
const NOTE = N_CCC + 1;          // CCC während der Verhandlung
const pct = (x) => `${Math.round(x * 100)} %`;

export class NpcDistress {
  constructor(g, saved) {
    this.g = g;
    // wie bei den anderen Bausteinen der Computerfirmen aus der Uhr, nicht aus uid(): die Kennungen im Spiel bleiben gleich
    this.salt = saved?.salt ?? Math.floor(hashUnit(`npcdistress|${g?.clock?.now?.() ?? 0}|${g?.season?.startedAt ?? 0}|${g?.day ?? 0}`) * 1e9);
    this.nextDay = Number.isFinite(saved?.nextDay) ? saved.nextDay : null;
    this.open = Array.isArray(saved?.open) ? saved.open : [];
    this.stats = { warn: 0, fail: 0, saved: 0, ...(saved?.stats ?? {}) };
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return { salt: this.salt, nextDay: this.nextDay, open: this.open, stats: this.stats }; }
  on() { return this.cfg.npcDistress !== false && Number(this.cfg.npcDistressEveryDays) > 0; }
  pFail() { return clamp(Number(this.cfg.npcDistressFail ?? 50) / 100, 0, 0.95); }
  of(sym) { return this.open.find((x) => x.sym === sym) ?? null; }
  #h(k) { return hashUnit(`${this.salt}|${this.g.day}|${k}`); }

  /** Kann die Firma jetzt in Not geraten? */
  eligible(s) {
    const g = this.g, f = s?.fund;
    if (!f?.bs || s.kind !== 'stock' || s.firm || s.delisted || s.allDay || !(s.last > 0) || !f.cr || f.cr.n < MIN_N || f.ds) return false;
    if (s.ipo && g.day - (s.ipo.day ?? 0) < 2 * this.cfg.quarterDays) return false;
    if (s.control && g.day <= s.control.untilDay) return false;
    return !g.merger?.dealOf?.(s.symbol) && !g.spinoff?.badge?.(s.symbol) && !g.splits?.pendingOf?.(s.symbol)
      && !g.corp?.offers?.some((o) => o.target === s.symbol || o.bidder === s.symbol);
  }

  newDay() {
    const g = this.g;
    for (const x of [...this.open]) {
      const s = g.stocks.get(x.sym);
      if (!s || s.delisted) { this.#drop(x); continue; }
      if (g.day >= x.due) this.decide(s);
    }
    if (!this.on()) return;
    const every = Number(this.cfg.npcDistressEveryDays);
    this.nextDay ??= g.day + Math.round(every * (0.3 + 0.7 * this.#h('start')));
    if (g.day < this.nextDay || this.open.length >= 2) return;
    const pool = [...g.stocks.values()].filter((s) => this.eligible(s));
    if (!pool.length) return;   // keine schwache Firma: weiter warten
    const w = pool.map((s) => defaultProbQ(s.fund.cr.n) * ((g.credit.metricsOf?.(s)?.ni ?? 0) < 0 ? 1.5 : 1));
    let r = this.#h('wahl') * w.reduce((a, b) => a + b, 0);
    const s = pool.find((_, i) => (r -= w[i]) <= 0) ?? pool[0];
    this.warn(s);
  }

  /** Vorwarnung: Verhandlung mit den Gläubigern beginnt. Liefert den Eintrag oder null. */
  warn(s, why = null) {
    const g = this.g, f = s?.fund;
    if (!f?.cr || f.ds || s.firm || s.delisted) return null;
    const days = Math.max(3, Math.round(Number(this.cfg.npcDistressDays) || 25)), p = this.pFail();
    const x = { sym: s.symbol, day: g.day, due: g.day + days, n0: f.cr.n };
    const back = clamp(f.cr.n, 14, 15);   // Note nach einer Rettung
    x.n1 = back;
    const m = g.credit.metricsOf?.(s);
    const lage = m?.ni < 0 ? 'nach Verlusten' : m && Number.isFinite(m.lev) && m.lev > 4 ? 'wegen hoher Schulden' : 'wegen auslaufender Kredite';
    g.credit.setNote(s, NOTE, 'Stundungsgespräche mit den Gläubigern');
    g.causes?.set(`Zahlungsschwierigkeiten: ${s.name}`);
    g.econ.revalue(() => {
      f.ds = { day: x.day, due: x.due, p, n1: back };
      cancelPendingDividend(f);
      // Wert jetzt = (1 − Ausfallchance) × Wert nach einer Rettung
      const c = g.econ.ctx(), n = f.cr.n, now = g.econ.valueOf(s, c);
      f.cr.n = back; const ok = g.econ.valueOf(s, c); f.cr.n = n;
      f.dsLog = Math.log(1 - p) + (now > 0 && ok > 0 ? Math.log(ok / now) : 0);
    });
    g.econ.bumpVol(s, 4);
    for (const b of g.credit.bonds(s.symbol)) g.econ.bumpVol(b, 3);
    this.open.push(x);
    this.stats.warn++;
    // auch eine Not aus der Ratingprüfung zählt: der nächste zufällige Fall rückt nach hinten, die Zahl je Jahr bleibt
    const every = Number(this.cfg.npcDistressEveryDays);
    if (every > 0) this.nextDay = g.day + Math.max(5, Math.round(every * (0.5 + this.#h('abstand'))));
    const title = `Zahlungsschwierigkeiten: ${s.name} verhandelt ${why ?? lage} mit den Gläubigern über eine Stundung. Entscheidung in ${days} Handelstagen. Scheitern die Gespräche, folgt die Insolvenz und die Aktie wird wertlos; Beobachter sehen dafür eine Chance von ${pct(p)}.`;
    this.#news(s, title, 'distress', -0.8);
    g.chronicle?.add?.(s.symbol, { kind: 'rating', title: 'Zahlungsschwierigkeiten: Gespräche mit den Gläubigern', text: `Entscheidung in ${days} Handelstagen`, day: g.day });
    this.#tell(s, `${s.symbol} in Zahlungsschwierigkeiten`, `${s.name} verhandelt mit den Gläubigern über eine Stundung. Die Entscheidung fällt in ${days} Handelstagen. Scheitern die Gespräche (Chance etwa ${pct(p)}), wird die Aktie wertlos und Anleihen werden nur zu einem Teil zurückgezahlt. Bis dahin kannst du weiter handeln.`);
    g.metaDirty = true;
    return x;
  }

  /** Entscheidung der Gläubiger. fail: true/false erzwingt den Ausgang (Tests, Spielleitung). */
  decide(s, fail = null) {
    const g = this.g, x = this.of(s.symbol);
    if (!x) return null;
    const bad = typeof fail === 'boolean' ? fail : this.#h(`${s.symbol}|ausgang`) < this.pFail();
    if (bad) {
      this.stats.fail++;
      g.credit.default(s, null, { liquidate: true, why: 'die Gläubiger lehnen die Stundung ab' });
      this.#drop(x);
      return 'insolvenz';
    }
    this.stats.saved++;
    g.causes?.set(`Rettung: ${s.name}`);
    this.clear(s);
    g.credit.setNote(s, x.n1 ?? 14, 'Einigung mit den Gläubigern');
    g.econ.bumpVol(s, 2.5);
    this.#news(s, `Einigung: Die Gläubiger von ${s.name} stunden Zinsen und Tilgung – die Insolvenz ist abgewendet`, 'distress-ok', 0.7);
    g.chronicle?.add?.(s.symbol, { kind: 'restructure', title: 'Einigung mit den Gläubigern', text: 'Zinsen und Tilgung werden gestundet, die Insolvenz ist abgewendet.', day: g.day });
    this.#tell(s, `${s.symbol}: Insolvenz abgewendet`, `Die Gläubiger von ${s.name} stunden Zinsen und Tilgung. Der Abschlag für die Ausfallgefahr entfällt.`);
    return 'rettung';
  }
  /** Abschlag und Vermerk entfernen (Rettung, Sanierung auf anderem Weg), mit Neubewertung */
  clear(s) {
    const f = s?.fund;
    if (f?.ds || f?.dsLog) this.g.econ.revalue(() => { delete f.ds; delete f.dsLog; });
    const x = this.of(s.symbol);
    if (x) this.#drop(x);
  }
  #drop(x) { this.open = this.open.filter((y) => y !== x); this.g.metaDirty = true; }
  #news(s, title, prefix, sentiment) {
    const g = this.g;
    g.addNews({ id: `${prefix}-${g.day}-${s.symbol}`, title, source: 'Unternehmensmeldung', real: false, sentiment, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol, ...g.credit.bonds(s.symbol).map((b) => b.symbol)], ts: g.clock.now() }, false);
    g.log('corporate', title, { symbol: s.symbol });
    g.corp?.note?.(s, title);
  }
  #tell(s, title, text) {
    const g = this.g, syms = [s.symbol, ...g.credit.bonds(s.symbol).map((b) => b.symbol)];
    const pids = new Set();
    for (const acc of g.allAccounts()) {
      const pid = acc.owner ?? acc.id;
      const held = syms.some((k) => (acc.positions?.[k]?.qty ?? 0) !== 0) || Object.entries(acc.derivs ?? {}).some(([id, d]) => (d?.qty ?? 0) > 0 && g.derivs?.products?.get(id)?.u === s.symbol);
      if (held && g.players.get(pid) && !g.players.get(pid).rival) pids.add(pid);
    }
    for (const pid of pids) g.notify(pid, { kind: 'corporate', title, text, action: { symbol: s.symbol } });
  }
  /** Termine: Entscheidung der Gläubiger je Firma in Not */
  calendarItems(at) {
    return this.open.filter((x) => x.due >= this.g.day).map((x) => ({
      ts: at(x.due - this.g.day), dayIn: x.due - this.g.day, kind: 'corporate', symbol: x.sym, pin: true,
      title: `Gläubiger entscheiden: ${this.g.stocks.get(x.sym)?.name ?? x.sym}`, detail: 'Lehnen sie ab, folgt die Insolvenz und die Aktie wird wertlos',
    }));
  }
  diag() { return { an: this.on(), naechste: this.nextDay, offen: this.open, zaehler: this.stats, schwach: [...this.g.stocks.values()].filter((s) => this.eligible(s)).map((s) => `${s.symbol} ${RATINGS[s.fund.cr.n]}`) }; }
}
