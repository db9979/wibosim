// Unternehmensanleihen mit fester Fälligkeit (Team Märkte).
//
// Neben den Anleihen mit konstanter Restlaufzeit aus credit.js (NVLT5, HLIO10 …) begeben einige Firmen Anleihen mit
// echtem Fälligkeitstag: Nennwert 100 €, fester Kupon (vierteljährlich, wie Dividenden gebucht und versteuert),
// Restlaufzeit schrumpft Tag für Tag. Ausgewählt werden mktBondCount Emittenten quer durch die Bonitätsskala.
//
//  - Kurs: Barwert aller ausstehenden Kupons und der Rückzahlung, abgezinst mit Staatsrendite gleicher Restlaufzeit +
//    Risikoaufschlag nach Rating (credit.spread). Herab-/Hochstufung und schwache Bilanz (schlechtere Note, schlechte
//    Stimmung) weiten bzw. verengen den Aufschlag und bewegen den Kurs. Zur Fälligkeit läuft der Kurs auf 100 zu.
//  - Fälligkeit: Rückzahlung zum Nennwert an alle Konten (auch Battle-Depots und Clan-Fonds; Leerverkäufer decken zu 100
//    ein), ruhende Orders werden gestrichen. Danach begibt der Emittent manchmal eine neue Anleihe (Meldung).
//  - Ausfall (credit.default): Abwicklung zur Rückzahlungsquote (Restwert 20–50 %, vorrangig vor den Aktionären, die bei
//    der Sanierung bis auf 8 % verwässert werden bzw. bei der Abwicklung leer ausgehen); die Anleihe ist danach beendet.
//  - Übernahme auf Kredit (credit.onAcquisition): ein Teil der neuen Schulden (mktBondDebtShare) wird als Anleihe begeben.
//    Die Anleihe bildet nur einen Teil der Bilanzschulden ab – die Bilanz ändert sich dadurch nicht (keine Doppelzählung).
//  - Übernahme des Emittenten (Rückzug von der Börse): Kündigungsrecht der Gläubiger – Rückzahlung zu 100 €.
// Die Anleihen sind „Plätze“ (Slots) mit festem Kürzel: Eine neue Emission desselben Emittenten nutzt das Kürzel erneut.
import { applyFill } from './accounts.js';
import { yieldAt } from './assets.js';
import { RATINGS, N_D } from './ratings.js';
import { clamp, fmt, rnd } from './util.js';

const TERMS = [3, 2, 4, 5, 3, 2, 4, 5, 3, 2, 4, 5];
const HIST_MAX = 40;
const r2 = (x) => Math.round(x * 100) / 100;
const nf = (x, d) => x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
/** Kupon ohne überflüssige Nullen: 4,375 · 4,25 · 5,5 · 10 */
const cpTxt = (c) => { const m = Math.round(c * 1000); return nf(c, m % 10 ? 3 : m % 100 ? 2 : m % 1000 ? 1 : 0); };

/** Kurs (mit Stückzinsen) je 100 € Nennwert: Kupon c (% p. a., vierteljährlich), Restlaufzeit T, Rendite y (%), qY: Kuponabstand */
export function fixedDirty(c, T, y, qY = 0.25) {
  const v = (t) => (1 + y / 400) ** (-4 * t);
  let pv = 100 * v(Math.max(0, T));
  for (let t = T; t > 1e-9; t -= qY) pv += (c / 4) * v(t);
  return pv;
}

export class MktBonds {
  constructor(g, saved) {
    this.g = g;
    this.slots = saved?.slots ?? [];
    this.history = saved?.history ?? [];
    this.stats = { issued: 0, matured: 0, defaults: 0, debt: 0, called: 0, ...(saved?.stats ?? {}) };
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return { slots: this.slots, history: this.history.slice(0, HIST_MAX), stats: this.stats }; }
  /** Stammdaten der gespeicherten Anleihen für den Aufbau der Wertpapierliste beim Laden (game.js) */
  static defs(saved) { return (saved?.slots ?? []).map((sl) => MktBonds.def(sl)); }
  static def(sl) {
    return {
      kind: 'bond', symbol: sl.symbol, issuer: sl.issuer, coupon: sl.coupon, maturity: sl.term, matDay: sl.matDay, issueDay: sl.issueDay, fixed: true,
      price: 100, shares: Math.round(sl.size / 100), vol: sl.vol ?? 0.05, pullDays: 0.5, misSd: sl.hy ? 0.008 : 0.004, name: sl.name, desc: sl.desc,
    };
  }
  /** Plätze mit Emittenten (ohne stillgelegte) */
  live() { return this.slots.filter((x) => !x.retired); }
  /** laufende Anleihen plus fest geplante Anschlussemissionen (Maß für das Auffüllen mit neuen Emittenten) */
  #running() { return this.live().filter((sl) => sl.pendingDay !== null || (this.g.stocks.get(sl.symbol) && !this.g.stocks.get(sl.symbol).delisted)).length; }
  slotOf(sym) { return this.slots.find((x) => x.symbol === sym) ?? null; }
  list() { return this.slots.map((sl) => this.g.stocks.get(sl.symbol)).filter(Boolean); }
  active() { return this.list().filter((s) => !s.delisted); }
  get Y() { return this.cfg.daysPerYear; }
  get qD() { return this.cfg.quarterDays; }

  // ------------------------------------------------ Bewertung
  /** Restlaufzeit in Jahren */
  T(s) { return Math.max(0, (s.matDay - this.g.day) / this.Y); }
  /** Rendite aus Zinskurve + Aufschlag (für die Bewertung) */
  fairYield(s, c = null) {
    const ctx = c ?? this.g.assets.curveCtx(this.g.econ.ctx());
    return yieldAt(Math.max(0.02, this.T(s)), ctx) + (this.g.credit?.spread(s) ?? 0);
  }
  /** innerer Wert (mit Stückzinsen) */
  value(s, c) {
    if (s.delisted) return s.last;
    const y = this.fairYield(s, c), T = this.T(s), qY = this.qD / this.Y;
    return this.g.credit?.distressPrice(s, (sp) => fixedDirty(s.coupon, T, y - this.g.credit.spread(s) + sp, qY)) ?? fixedDirty(s.coupon, T, y, qY);
  }
  accrued(s) { return (s.coupon / 4) * clamp((this.g.day - (s.asset?.couponStart ?? this.g.day)) / this.qD, 0, 1); }
  /** Kennzahlen für Ticker/Detail: Rendite aus dem Marktkurs (Newton), Duration, Fälligkeit */
  info(s) {
    const T = this.T(s), qY = this.qD / this.Y, acc = this.accrued(s);
    const dirty = s.last;
    let y = this.fairYield(s);
    // Rendite aus dem Marktkurs; in den letzten Wochen vor der Fälligkeit ist sie kaum aussagekräftig (Cent-Abweichungen
    // ergäben zweistellige Renditen) – dann gilt die Bewertungsrendite
    for (let i = 0; i < 25 && T > 0.08; i++) {
      const p = fixedDirty(s.coupon, T, y, qY), d = (fixedDirty(s.coupon, T, y + 0.01, qY) - p) / 0.01;
      if (!d) break;
      y = clamp(y - (p - dirty) / d, -5, 80);
      if (Math.abs(p - dirty) < 1e-8) break;
    }
    const dur = T > 0 ? (fixedDirty(s.coupon, T, y - 0.01, qY) - fixedDirty(s.coupon, T, y + 0.01, qY)) / (0.02 * dirty) * 100 : 0;
    const matIn = Math.max(0, s.matDay - this.g.day);
    return {
      kind: 'bond', fixed: true, maturity: T, matDay: s.matDay, matIn, issueDay: s.issueDay ?? null, coupon: s.coupon, yield: y, accrued: acc,
      cleanPrice: s.last - acc, duration: dur, nextCouponIn: Math.max(0, Math.min(matIn, this.qD - (this.g.day - (s.asset?.couponStart ?? this.g.day)))),
    };
  }
  /** Zusatzangaben für die Detailansicht */
  view(s) {
    const sl = this.slotOf(s.symbol);
    const govYield = this.g.assets.yieldAtT(Math.max(0.02, this.T(s)));
    return {
      fixed: true, matIn: Math.max(0, s.matDay - this.g.day), maturity: this.T(s), issueDay: s.issueDay ?? null, term: sl?.term ?? null, size: s.shares * 100,
      govYield, spread: this.g.credit?.spread(s) ?? 0, issues: sl?.issues ?? 1,
      status: s.delisted ? (s.delisted.reason === 'matured' ? 'getilgt' : s.delisted.reason === 'called' ? 'gekündigt' : 'ausgefallen') : 'läuft',
      history: this.history.filter((h) => h.symbol === s.symbol).slice(0, 8),
    };
  }

  // ------------------------------------------------ Auswahl und Emission
  /** Emittenten für neue Plätze: notierte Aktien mit Rating, ohne eigene Anleihe, quer über die Bonitätsskala */
  #candidates() {
    const taken = new Set([...this.g.stocks.values()].filter((b) => b.kind === 'bond' && b.issuer).map((b) => b.issuer));
    for (const sl of this.slots) taken.add(sl.issuer);
    return [...this.g.stocks.values()]
      .filter((s) => s.kind === 'stock' && !s.delisted && s.fund?.cr && s.fund.cr.n < N_D && !taken.has(s.symbol))
      .sort((a, b) => a.fund.cr.n - b.fund.cr.n || a.symbol.localeCompare(b.symbol));
  }
  #pickSpread(n) {
    const c = this.#candidates();
    if (!c.length || n <= 0) return [];
    if (n >= c.length) return c;
    const out = [];
    for (let i = 0; i < n; i++) out.push(c[Math.round((i * (c.length - 1)) / Math.max(1, n - 1))]);
    return [...new Set(out)];
  }
  #symbolFor(issuer, term) {
    for (let k = term; k < term + 40; k++) { const sym = `${issuer}${k}`; if (!this.g.stocks.has(sym)) return sym; }
    return `${issuer}${Date.now() % 97}`;
  }
  static shortName(s) { return String(s?.name ?? '').split(/\s+/)[0] || s?.symbol || ''; }

  /** Startbestand (neuer Spielstand) bzw. nachträglich ergänzte Plätze (ältere Spielstände, höhere Einstellung) */
  init() {
    // Restlaufzeit der laufenden Anleihen auf den heutigen Tag (nach dem Laden steht dort die ursprüngliche Laufzeit)
    for (const s of this.active()) s.maturity = this.T(s);
    const want = Math.max(0, Math.round(this.cfg.mktBondCount ?? 6));
    const have = this.#running();
    if (have >= want) return 0;
    const picks = this.#pickSpread(want - have);
    picks.forEach((s, i) => {
      const term = TERMS[(this.slots.length) % TERMS.length];
      const sl = this.#newSlot(s, term);
      // gestaffelte Restlaufzeiten: wie vor einiger Zeit begeben (ein bis term Jahre Restlaufzeit, ganze Quartale)
      const quarters = Math.max(1, Math.round((term * this.Y) / this.qD));
      const left = 1 + Math.floor(Math.random() * quarters);
      this.#issue(sl, { left, quiet: true });
    });
    return picks.length;
  }

  #newSlot(s, term) {
    const sl = { symbol: this.#symbolFor(s.symbol, term), issuer: s.symbol, term, coupon: 0, matDay: 0, issueDay: 0, size: 0, name: '', desc: '', issues: 0, pendingDay: null };
    this.slots.push(sl);
    return sl;
  }

  /**
   * Anleihe (neu) begeben: Kupon zur aktuellen Rendite (auf 1/8 Prozentpunkt), Kurs nahe 100.
   * left: Restlaufzeit in Quartalen (Start mit gestaffelten Laufzeiten), sonst term Jahre. size: Nennwert in €.
   */
  #issue(sl, { left = null, quiet = false, reason = null, size = null, term = null } = {}) {
    const g = this.g;
    const issuer = g.stocks.get(sl.issuer);
    if (!issuer || issuer.delisted || !issuer.fund?.cr) return null;
    if (term) sl.term = term;
    const quarters = left ?? Math.max(1, Math.round((sl.term * this.Y) / this.qD));
    const fullQ = Math.max(quarters, Math.round((sl.term * this.Y) / this.qD));
    sl.matDay = g.day + quarters * this.qD;
    sl.issueDay = sl.matDay - fullQ * this.qD;
    const T = (sl.matDay - g.day) / this.Y;
    const n = issuer.fund.cr.n;
    sl.hy = n > 9;
    const y = g.assets.yieldAtT(Math.max(0.02, T)) + (g.credit?.spread({ issuer: sl.issuer }) ?? 0);
    sl.coupon = Math.max(0.125, Math.round(y * 8) / 8);
    const mcap = issuer.last * issuer.shares;
    sl.size = Math.round(size ?? clamp(mcap * 0.04, 3e9, 1.5e10));
    sl.vol = r2(clamp(0.012 * sl.term + (sl.hy ? 0.03 : 0.01), 0.02, 0.12));
    sl.name = `${MktBonds.shortName(issuer)} ${cpTxt(sl.coupon)} %-Anleihe`;
    sl.desc = `Anleihe der ${issuer.name} mit fester Fälligkeit: Nennwert 100 €, Kupon ${cpTxt(sl.coupon)} % p. a. (vierteljährlich), Laufzeit ${sl.term} Jahre. Zur Fälligkeit wird zu 100 € zurückgezahlt – bis dahin schwankt der Kurs mit Zinsen und Rating des Emittenten. Bei einem Ausfall gibt es nur die Rückzahlungsquote (Restwert).`;
    sl.issues = (sl.issues ?? 0) + 1;
    sl.pendingDay = null;
    sl.retired = false;
    const def = MktBonds.def(sl);
    let s = g.stocks.get(sl.symbol);
    if (!s) {
      s = g.makeStock(def);
      s.seeded = true;
      g.stocks.set(s.symbol, s);
    } else {
      // Kürzel wiederverwenden: Stammdaten aktualisieren, wieder handelbar
      Object.assign(s, { coupon: def.coupon, maturity: def.maturity, matDay: def.matDay, issueDay: def.issueDay, name: def.name, desc: def.desc, shares: def.shares, baseShares: def.shares, vol: def.vol, misSd: def.misSd, delisted: null });
      s.book.removeWhere(() => true, 'cancelled');
    }
    // Kupontermine laufen auf den Fälligkeitstag zu: letzter Kupontermin = Fälligkeit − k Quartale
    const since = (g.day - sl.issueDay) % this.qD;
    s.asset = { couponStart: g.day - since };
    s.maturity = this.T(s);
    const v = r2(this.value(s, g.assets.curveCtx(g.econ.ctx())));
    Object.assign(s, { fair: v, last: v, prevClose: v, close: v, open: v, high: v, low: v, refAuction: v, fv: v, mis: 0, imp: 0, mmInv: 0, volaEndsAt: 0, indicative: null });
    if (s.mmState) s.mmState.mid = 0;
    this.stats.issued++;
    const rating = RATINGS[n];
    const text = `${issuer.name} begibt eine neue Anleihe (${s.symbol}): Kupon ${cpTxt(sl.coupon)} %, Laufzeit ${sl.term} Jahre, Volumen ${fmt(sl.size / 1e9)} Mrd. €, Rating ${rating}${reason ? ` – ${reason}` : ''}`;
    this.#hist({ symbol: s.symbol, issuer: sl.issuer, kind: 'issue', text: quiet ? `Begeben: Kupon ${cpTxt(sl.coupon)} %, fällig in ${sl.matDay - g.day} Handelstagen` : text });
    if (!quiet) {
      g.addNews({ id: `mktb-i-${g.clock.now()}-${s.symbol}`, title: text, source: 'Anleihemarkt', real: false, sentiment: 0, sectors: [issuer.sector], symbol: s.symbol, affected: [s.symbol, sl.issuer], ts: g.clock.now() }, false);
      g.log('market', text, { symbol: s.symbol });
      g.chronicle?.add?.(sl.issuer, { kind: 'bond', title: `Neue Anleihe ${s.symbol}`, text: `Kupon ${cpTxt(sl.coupon)} %, Laufzeit ${sl.term} Jahre${reason ? ` (${reason})` : ''}` });
    }
    g.metaDirty = true;
    return s;
  }

  // ------------------------------------------------ Tagesablauf
  /** Vorbörse (nach den Kupons in assets.newDay): Fälligkeiten, Kündigungen, neue Emissionen */
  newDay() {
    const g = this.g;
    for (const sl of this.slots) {
      const s = g.stocks.get(sl.symbol);
      if (!s) continue;
      const issuer = g.stocks.get(sl.issuer);
      if (!s.delisted) {
        s.maturity = this.T(s);
        if (g.day >= s.matDay) this.#redeem(sl, s, 'matured');
        else if (!issuer || (issuer.delisted && issuer.delisted.reason !== 'insolvency')) this.#redeem(sl, s, 'called');
        continue;
      }
      // beendete Anleihe: geplante neue Emission – oder selten später doch noch
      if (!issuer || issuer.delisted) { sl.retired = true; continue; }
      if (sl.retired) continue;
      if (sl.pendingDay !== null && g.day >= sl.pendingDay) this.#issue(sl, { reason: 'Anschlussfinanzierung', term: TERMS[Math.floor(Math.random() * 4)] });
      else if (sl.pendingDay === null && this.active().length < (this.cfg.mktBondCount ?? 6) && Math.random() < 1 / (3 * this.Y)) {
        this.#issue(sl, { reason: 'Refinanzierung', term: TERMS[Math.floor(Math.random() * 4)] });
      }
    }
    // Plätze ohne Emittenten (übernommen, abgewickelt): neuer Emittent, wenn zu wenige laufen
    if (this.#running() < (this.cfg.mktBondCount ?? 6)) this.init();
  }

  /** Rückzahlung zum Nennwert (Fälligkeit bzw. Kündigung nach Übernahme des Emittenten) */
  #redeem(sl, s, reason) {
    const g = this.g;
    const px = 100;
    this.#clearOrders(s, reason === 'matured' ? 'Die Anleihe ist fällig und wurde zum Nennwert zurückgezahlt.' : 'Die Anleihe wurde nach der Übernahme des Emittenten gekündigt und zum Nennwert zurückgezahlt.');
    let n = 0;
    for (const acc of g.allAccounts()) {
      const q = acc.positions[s.symbol]?.qty ?? 0;
      if (!q) continue;
      const realized = applyFill(acc, s.symbol, -q, px, 0);
      acc.trades -= 1;                                   // Rückzahlung zählt nicht als Trade
      const owner = g.ownerOf(acc);
      g.recordFill({ ts: g.clock.now(), owner, account: acc.id, symbol: s.symbol, side: q > 0 ? 'sell' : 'buy', qty: Math.abs(q), price: px, fee: 0, realized, kind: 'maturity' });
      g.markDirty(acc);
      n++;
      g.notify(owner, { kind: 'corporate', title: `Anleihe ${s.symbol} ${reason === 'matured' ? 'fällig' : 'gekündigt'}`, text: `${Math.abs(q)} Stück zum Nennwert von 100 € ${q > 0 ? 'zurückgezahlt' : 'eingedeckt'} (${fmt(Math.abs(q * px))} €).`, action: { symbol: s.symbol } });
    }
    g.delist.delistBond(s, px);
    s.delisted.reason = reason;
    s.maturity = 0;
    this.stats[reason === 'matured' ? 'matured' : 'called']++;
    const issuer = g.stocks.get(sl.issuer);
    const who = issuer?.name ?? sl.issuer;
    const text = reason === 'matured'
      ? `${who}: Anleihe ${s.symbol} (${cpTxt(sl.coupon)} %) ist fällig und wird zu 100 % zurückgezahlt`
      : `${who}: Anleihe ${s.symbol} nach der Übernahme gekündigt – Rückzahlung zu 100 %`;
    this.#hist({ symbol: s.symbol, issuer: sl.issuer, kind: reason, text: `${text} (${n} Depots)` });
    g.log('market', `${text} (${n} Depots)`, { symbol: s.symbol });
    // neue Emission? (selten, mit Meldung)
    const reissue = reason === 'matured' && issuer && !issuer.delisted && Math.random() < (this.cfg.mktBondReissue ?? 0.6)
      && this.active().length < (this.cfg.mktBondCount ?? 6) + 2;
    sl.pendingDay = reissue ? g.day + 1 + Math.floor(rnd(1, this.qD)) : null;
    g.addNews({ id: `mktb-m-${g.clock.now()}-${s.symbol}`, title: `${text}${sl.pendingDay ? ' – eine neue Anleihe ist geplant' : ''}`, source: 'Anleihemarkt', real: false, sentiment: 0, sectors: issuer ? [issuer.sector] : [], symbol: s.symbol, affected: [s.symbol], ts: g.clock.now() }, false);
    if (reason === 'called') sl.retired = true;   // Emittent nicht mehr notiert: Platz bleibt (Journal, Neustart), wird nicht neu begeben
    g.metaDirty = true;
  }

  #clearOrders(s, text) {
    const g = this.g;
    for (const o of s.book.removeWhere((o) => !String(o.ownerId).startsWith('bot:'), 'cancelled')) {
      g.ex.dropChildrenOf([o]);
      const acc = g.account(o.ownerId); if (acc) g.markDirty(acc);
      g.notify(o.group, { kind: 'order', title: `Order ${s.symbol} gelöscht`, text });
    }
    g.ex.condOrders = g.ex.condOrders.filter((c) => {
      if (c.symbol !== s.symbol) return true;
      const acc = g.account(c.accountId); if (acc) g.markDirty(acc);
      return false;
    });
  }

  // ------------------------------------------------ Haken aus credit.js
  /** Zahlungsausfall des Emittenten: Positionen sind bereits zum Restwert abgewickelt (credit.#settleBond) – Anleihe beenden */
  onDefault(issuer, R) {
    const g = this.g;
    for (const sl of this.slots) {
      if (sl.issuer !== issuer.symbol) continue;
      const s = g.stocks.get(sl.symbol);
      if (!s || s.delisted) continue;
      g.delist.delistBond(s, R * 100);
      s.delisted.reason = 'default';
      this.stats.defaults++;
      // nach der Sanierung irgendwann wieder am Kapitalmarkt (nicht sofort)
      sl.pendingDay = Math.random() < 0.5 ? g.day + this.qD * 2 : null;
      this.#hist({ symbol: s.symbol, issuer: sl.issuer, kind: 'default', text: `Zahlungsausfall – Abwicklung zur Rückzahlungsquote von ${nf(R * 100, 0)} %` });
    }
  }

  /** Übernahme auf Kredit: Teil der neuen Schulden als Anleihe (nur Abbild der Bilanzschulden, keine zweite Buchung) */
  onBorrow(bidder, amount) {
    const share = this.cfg.mktBondDebtShare ?? 0.1;
    if (!(share > 0) || !(amount > 0) || !bidder?.fund?.cr || bidder.fund.bs?.bank || bidder.delisted) return null;
    const nominal = clamp(amount * share, 1e9, 2e10);
    let sl = this.slots.find((x) => x.issuer === bidder.symbol);
    const s = sl ? this.g.stocks.get(sl.symbol) : null;
    if (s && !s.delisted) {
      // Aufstockung der laufenden Anleihe: mehr Stücke im Markt
      s.shares += Math.round(nominal / 100);
      sl.size = s.shares * 100;
      this.#hist({ symbol: s.symbol, issuer: sl.issuer, kind: 'tap', text: `Aufgestockt um ${fmt(nominal / 1e9)} Mrd. € zur Finanzierung einer Übernahme` });
      this.stats.debt++;
      this.g.metaDirty = true;
      return s;
    }
    if (!sl) {
      // höchstens drei Plätze über der Einstellung; Emittenten mit Anleihe konstanter Laufzeit bekommen keine zweite
      if (this.live().length >= (this.cfg.mktBondCount ?? 6) + 3) return null;
      if ([...this.g.stocks.values()].some((b) => b.kind === 'bond' && b.issuer === bidder.symbol && !b.matDay)) return null;
      sl = this.#newSlot(bidder, 4);
    }
    this.stats.debt++;
    return this.#issue(sl, { reason: 'Finanzierung einer Übernahme', size: nominal, term: 4 });
  }

  #hist(h) {
    this.history.unshift({ day: this.g.day, ts: this.g.clock.now(), ...h });
    if (this.history.length > HIST_MAX) this.history.length = HIST_MAX;
  }

  /** Übersicht für Agenten und Hilfe: alle Unternehmensanleihen (auch konstante Laufzeit) mit Rendite, Rating, Aufschlag */
  overview() {
    const g = this.g;
    return [...g.stocks.values()].filter((b) => b.kind === 'bond' && b.issuer && !b.delisted).map((b) => {
      const i = g.assets.info(b);
      return {
        symbol: b.symbol, name: b.name, issuer: b.issuer, rating: g.credit.ratingOf(b.issuer), last: b.last, coupon: b.coupon,
        yield: i.yield, spread: g.credit.spread(b), maturity: i.maturity, fixed: !!b.matDay, matIn: b.matDay ? Math.max(0, b.matDay - g.day) : null,
      };
    }).sort((a, b) => a.spread - b.spread);
  }
}
