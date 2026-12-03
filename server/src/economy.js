// Ökonomie: Makromodell, Konjunkturdaten mit Konsens, Zentralbank mit Markterwartung,
// Preisprozess je Aktie (GARCH + Rückkehr zum Fundamentalwert × verborgener Fehlbewertung),
// Quartalszahlen/Dividenden und Wirkung von Nachrichten.
import { SECTORS, stepMacro, releaseMacro, councilVote, cbExpectation, TREND_GDP, INFL_TARGET } from './world.js';
import { initFundamentals, dailyFundamentals, updateAnalysts, fundamentalValue } from './fundamentals.js';
import { startInstitutional } from './bots.js';
import { rnd, gauss, clamp, fmt } from './util.js';

const VOL_MIN = 0.4, VOL_MAX = 9;   // relative Varianz: 9 ≙ dreifache Volatilität
/** Volatilitätsschock (Faktor auf die relative Varianz), gedeckelt */
export function bumpVol(s, f) { s.hDay = clamp((s.hDay ?? 1) * f, VOL_MIN, VOL_MAX); }

export class Economy {
  constructor(g) {
    this.g = g;
    this.cbExpect = null;     // { probs, mean, day } – Markterwartung für die nächste Sitzung
    this.cbAt = 0;            // Zeitpunkt der Zinsentscheidung (Sitzungstag, Mitte des Handels)
    this.lastDecision = null;
  }
  get cfg() { return this.g.cfg; }
  get macro() { return this.g.macro; }

  /** Kontext für die Bewertung: Zinsniveau inkl. erwarteter Zinsänderung, eingepreiste Gesetze */
  ctx() {
    return {
      rateEff: this.macro.rate + (this.cbExpect?.mean ?? 0),
      expect: this.g.pol.expectFactors(),
      day: this.g.day, quarterDays: this.cfg.quarterDays,
    };
  }

  fv(s, ctx = this.ctx()) { return fundamentalValue(s, ctx); }

  /** Alle Fundamentalwerte neu berechnen und Zielwerte für den Preisprozess cachen */
  refreshFv() {
    const ctx = this.ctx();
    for (const s of this.g.stocks.values()) s.fv = fundamentalValue(s, ctx);
  }

  /**
   * Wert-Sprung durch neue Information (Zahlen, Zinsentscheid, Gesetz): fairer Wert springt um die Änderung
   * des Fundamentalwerts. Quotes des Market Makers werden bei spürbaren Sprüngen sofort gelöscht.
   */
  shiftFair(s, factor) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    s.fair *= factor;
    if (Math.abs(factor - 1) > 0.005) {
      s.book.cancelAllOf(`bot:mm:${s.symbol}`);
      if (s.mmState) s.mmState.mid = 0;
    }
  }

  /** Neubewertung nach einer Änderung von Daten: nur die Differenz wirkt */
  revalue(fn) {
    const before = new Map([...this.g.stocks.values()].map((s) => [s.symbol, fundamentalValue(s, this.ctx())]));
    fn();
    const ctx = this.ctx();
    for (const s of this.g.stocks.values()) {
      const after = fundamentalValue(s, ctx);
      this.shiftFair(s, after / before.get(s.symbol));
      s.fv = after;
    }
  }

  /** aktuelle annualisierte Volatilität */
  volNow(s) { return s.vol * Math.sqrt(s.hDay ?? 1); }

  // ================================================================ Takt
  /** @param {number} dtMs echte Zeit seit dem letzten Takt @param {boolean} marketHours */
  step(dtMs, marketHours) {
    if (!marketHours) return;
    const g = this.g, cfg = this.cfg, m = this.macro;
    const dtDays = g.clock.dayFraction(dtMs);
    if (dtDays <= 0) return;
    stepMacro(m, dtDays / cfg.daysPerYear, 2 / cfg.daysPerYear);
    const ctx = this.ctx();
    const pullK = (Math.LN2 / cfg.pullHalfLifeDays) * dtDays;
    const misK = (Math.LN2 / 15) * dtDays;
    const impDecay = Math.exp((-Math.LN2 * dtDays) / cfg.impactHalfLifeDays);
    for (const s of g.stocks.values()) {
      // Volatilitäts-Clustering: relative Varianz kehrt zu 1 zurück (Halbwertszeit 2 Handelstage),
      // Sprünge, Nachrichten und Zahlen treiben sie nach oben; dazu fette Ränder
      const L = (s.vol ** 2 * dtDays) / 252;
      let z = gauss();
      // relative Varianz im Log-Raum: kehrt mit Halbwertszeit 1 Handelstag zu 1 zurück, Schocks schieben sie hoch
      if (Math.random() < 0.2 * dtDays) { z *= rnd(2.5, 4); bumpVol(s, 1.4); }
      const x = Math.log(s.hDay ?? 1) * Math.exp(-Math.LN2 * dtDays) + 0.25 * Math.sqrt(dtDays) * gauss();
      s.hDay = clamp(Math.exp(x), VOL_MIN, VOL_MAX);
      const eps = Math.sqrt(s.hDay * L) * z;
      // verborgene Fehlbewertung (Ornstein-Uhlenbeck) – niemand kennt sie genau
      s.mis = (s.mis ?? 0) * (1 - misK) + cfg.misSd * Math.sqrt(2 * misK) * gauss();
      s.fv = fundamentalValue(s, ctx);
      const target = s.fv * Math.exp(s.mis);
      const pull = pullK * Math.log(target / s.fair);
      const drift = ((m.sectorMood[s.sector] * 0.8 + m.sentiment * 0.4) * dtDays) / 252;
      s.fair *= Math.exp(drift + pull - 0.5 * s.hDay * L + eps);
      s.imp = (s.imp ?? 0) * impDecay;
    }
    if (this.cbAt && g.clock.now() >= this.cbAt) this.#decide();
  }

  // ================================================================ Handelstag
  /** Vorbörse eines neuen Handelstags: Zahlen, Dividenden, Konjunkturdaten, Zentralbank-Termine */
  newDay() {
    const g = this.g, cfg = this.cfg;
    for (const s of g.stocks.values()) this.#runFundamentals(s);
    if (g.day % cfg.macroEveryDays === 0) this.#release();
    const untilCb = cfg.cbEveryDays - (g.day % cfg.cbEveryDays);
    if (untilCb === cfg.cbEveryDays) {
      // Sitzungstag: Entscheidung zur Mitte des Handelstags
      const st = g.clock.state();
      this.cbAt = st.openAt + (st.closeAt - st.openAt) * (g.clock.turbo ? 0.5 : 0.6);
    } else if (untilCb === 1) this.#forwardGuidance();
    if (!this.cbExpect || this.cbExpect.forDay < g.day) this.#expect();
    this.refreshFv();
    for (const s of g.stocks.values()) updateAnalysts(s, s.fv);
  }

  /** nächster Sitzungstag (Handelstag-Nummer) */
  nextCbDay() {
    const e = this.cfg.cbEveryDays;
    const d = this.g.day;
    return d % e === 0 && this.cbAt && this.g.clock.now() < this.cbAt ? d : d + (e - (d % e));
  }

  #expect(hint = null) {
    this.revalue(() => {
      const e = cbExpectation(this.macro);
      if (hint !== null) {
        // Forward Guidance: Erwartung verschiebt sich deutlich in Richtung des Signals
        for (const k of Object.keys(e.probs)) e.probs[k] *= 0.5;
        e.probs[hint] = (e.probs[hint] ?? 0) + 0.5;
        e.mean = Object.entries(e.probs).reduce((a, [k, v]) => a + Number(k) * v, 0);
      }
      this.cbExpect = { ...e, forDay: this.nextCbDay(), hint };
    });
  }

  #forwardGuidance() {
    const hint = councilVote(this.macro, { useTrue: true, noise: 0.15 }).decision;
    const word = hint > 0 ? 'eine Zinsanhebung' : hint < 0 ? 'eine Zinssenkung' : 'eine Zinspause';
    this.#expect(hint);
    const txt = `Notenbank-Präsidentin deutet für die morgige Sitzung ${word} an`;
    this.g.addNews({ id: `fg-${Date.now()}`, title: txt, source: 'Zentralbank', real: false, sentiment: 0, sectors: [], ts: Date.now() }, false);
    this.g.log('policy', txt);
  }

  #decide() {
    const g = this.g, m = this.macro;
    this.cbAt = 0;
    const { decision, votes } = councilVote(m);
    const expected = this.cbExpect?.mean ?? 0;
    const surprise = decision - expected;
    this.revalue(() => {
      m.rate = Math.max(0, +(m.rate + decision).toFixed(2));
      this.cbExpect = { probs: { 0: 1 }, mean: 0, forDay: this.nextCbDay(), hint: null };
    });
    if (Math.abs(surprise) > 0.1) for (const s of g.stocks.values()) bumpVol(s, 1.8);
    m.sentiment = clamp(m.sentiment - surprise * 0.5, -1, 1);
    const verb = decision === 0 ? `belässt den Leitzins bei ${m.rate.toFixed(2)} %` : `${decision > 0 ? 'erhöht' : 'senkt'} den Leitzins um ${Math.abs(decision * 100)} Bp. auf ${m.rate.toFixed(2)} %`;
    const exp = Math.abs(surprise) < 0.05 ? 'wie erwartet' : `Markt hatte ${expected >= 0 ? '+' : ''}${Math.round(expected * 100)} Bp. erwartet – ${surprise > 0 ? 'falkenhafte' : 'taubenhafte'} Überraschung`;
    const txt = `Zentralbank ${verb} (${exp}; Rat ${votes.map((v) => (v > 0 ? '+' : v < 0 ? '−' : '0')).join('')})`;
    this.lastDecision = { ts: Date.now(), decision, expected, votes, rate: m.rate };
    g.addNews({ id: `cb-${Date.now()}`, title: txt, source: 'Zentralbank', real: false, sentiment: 0, sectors: [], ts: Date.now() }, false);
    g.log('policy', txt);
    // Erwartung für die nächste Sitzung bildet sich am nächsten Tag
  }

  #release() {
    const g = this.g, m = this.macro;
    const r = releaseMacro(m);
    const su = r.surprise;
    // Überraschungen bewegen Stimmung und Sektoren; Inflation über Zinserwartung
    m.sentiment = clamp(m.sentiment + su.gdp * 0.3 - su.unemployment * 0.3 - Math.max(0, su.inflation) * 0.2, -1, 1);
    for (const [k, sec] of Object.entries(SECTORS)) m.sectorMood[k] = clamp(m.sectorMood[k] + su.gdp * sec.gdpSens * 0.15, -1, 1);
    this.#expect();
    const p = (x) => x.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const txt = `Konjunkturdaten: Inflation ${p(r.inflation)} % (erw. ${p(r.consensus.inflation)}), Wachstum ${p(r.gdp)} % (erw. ${p(r.consensus.gdp)}), Arbeitslosigkeit ${p(r.unemployment)} % (erw. ${p(r.consensus.unemployment)})`;
    g.addNews({ id: `macro-${Date.now()}`, title: txt, source: 'Statistikamt', real: false, sentiment: clamp(su.gdp - su.unemployment, -1, 1) * 0.5, sectors: [], ts: Date.now() }, false);
    g.log('macro', txt);
  }

  #runFundamentals(s) {
    const g = this.g;
    const before = fundamentalValue(s, this.ctx());
    for (const ev of dailyFundamentals(s, g.day, this.macro, this.cfg.quarterDays)) {
      if (ev.kind === 'earnings') {
        const q = ev.quarter;
        bumpVol(s, 3);
        const title = `${s.name}: Gewinn je Aktie ${fmt(q.eps)} € – Erwartung ${fmt(q.est)} € ${q.surprise >= 0 ? 'übertroffen' : 'verfehlt'} (${q.surprise >= 0 ? '+' : ''}${(q.surprise * 100).toFixed(1)} %), Ausblick ${ev.guidance >= 0.01 ? 'angehoben' : ev.guidance <= -0.01 ? 'gesenkt' : 'bestätigt'}${ev.dividend > 0 ? ` · Dividende ${fmt(ev.dividend)} €` : ''}`;
        g.addNews({ id: `earn-${Date.now()}-${s.symbol}`, title, source: 'Unternehmensmeldung', real: false, sentiment: clamp(q.surprise * 4, -1, 1), sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
      } else if (ev.kind === 'warning') {
        bumpVol(s, 2.5);
        startInstitutional(s, 'sell', 1.2);
        g.addNews({ id: `warn-${Date.now()}-${s.symbol}`, title: `Gewinnwarnung: ${s.name} senkt Prognose um ${(ev.cut * 100).toFixed(0)} %`, source: 'Unternehmensmeldung', real: false, sentiment: -0.8, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
      } else if (ev.kind === 'exdiv') {
        g.ex.exDividend(s, ev.amount);
      }
    }
    // Nur die Änderung des Fundamentalwerts wirkt (kein doppelter Sprung, kein planbarer Nachlauf).
    // Die Dividende selbst ist bereits über den Abschlag verrechnet.
    const after = fundamentalValue(s, this.ctx());
    // Ex-Tag: der Abschlag ist bereits gebucht – nur übrige Änderungen (z. B. Politikeffekte) wirken
    const move = s.fund.divAccStart === g.day ? (after + (s.fund.lastDividend ?? 0)) / before : after / before;
    if (Math.abs(move - 1) > 1e-4) {
      this.shiftFair(s, move);
      if (Math.abs(move - 1) > 0.02) startInstitutional(s, move > 1 ? 'buy' : 'sell', clamp(Math.abs(move - 1) * 25, 0.5, 3));
    }
    s.fv = after;
  }

  // ================================================================ Nachrichten
  /** Stimmungsnachricht: vorübergehender Impuls + Branchenstimmung (wirkt über die Zahlen nach) */
  newsImpact(n) {
    const g = this.g;
    const affected = [];
    for (const s of g.stocks.values()) {
      let impact = n.sentiment * 0.004 * this.cfg.newsImpact;
      if (n.sectors.includes(s.sector)) impact += n.sentiment * rnd(0.008, 0.025) * this.cfg.newsImpact;
      this.shiftFair(s, 1 + impact);
      bumpVol(s, 1 + Math.min(1, impact * impact * 1500));
      if (Math.abs(impact) > 0.005) affected.push(s.symbol);
      if (Math.abs(impact) > 0.015 && Math.random() < 0.5) startInstitutional(s, impact > 0 ? 'buy' : 'sell', Math.abs(impact) * 40);
    }
    for (const sec of n.sectors) this.macro.sectorMood[sec] = clamp(this.macro.sectorMood[sec] + n.sentiment * 0.3, -1, 1);
    this.macro.sentiment = clamp(this.macro.sentiment + n.sentiment * 0.1, -1, 1);
    return affected;
  }

  /** Öffentliche Makrosicht: veröffentlichte Daten, nicht die „wahren“ Werte */
  publicMacro() {
    const m = this.macro;
    const pub = m.published ?? m;
    return {
      rate: m.rate, inflation: pub.inflation, gdp: pub.gdp, unemployment: pub.unemployment,
      consensus: pub.consensus ?? null, surprise: pub.surprise ?? null, releasedAt: pub.ts ?? null,
      sentiment: m.sentiment, sectorMood: m.sectorMood,
      cb: this.cbExpect ? { probs: this.cbExpect.probs, mean: this.cbExpect.mean, day: this.cbExpect.forDay, hint: this.cbExpect.hint } : null,
      cbAt: this.cbAt || null, lastDecision: this.lastDecision,
      history: m.history.slice(-30),
      targets: { inflation: INFL_TARGET, gdp: TREND_GDP },
    };
  }

  init(s, idx) { return initFundamentals(s, idx, this.g.day); }
}
