// Abgeltungsteuer im Spiel: Die „Bank“ behält die Steuer bei jeder Realisierung direkt ein und erstattet sie, wenn im
// selben Steuerjahr (= Saison) später Verluste entstehen. Rechenregeln: public/js/taxcalc.js (auch im Orderticket).
//
// Wer zahlt Steuern? Nur das Hauptdepot (Spieler und Rivalen gleichermaßen). Battle-Depots sind steuerfrei – sie sind
// kurze Duelle mit eigenem Startkapital, beide Seiten haben dieselben Regeln. Clan-Fonds sind wie echte Investmentfonds
// im Fonds steuerfrei; versteuert wird beim Anleger der Gewinn bei Rückgabe oder Auflösung (Anteilswert minus Einstand).
//
// Wann gilt die Steuer? Einstellung „taxEnabled“. Einschalten wirkt ab der nächsten Saison (laufende Saison bleibt fair,
// niemand wird rückwirkend anders behandelt); ein frischer Server startet gleich mit Steuer. Ausschalten wirkt sofort
// (bereits Gezahltes bleibt gezahlt). Der Zustand je Konto steckt in acc.tax und wird mit #freshAccount zurückgesetzt.
import { taxState, taxDelta, bucketOf, fullRate } from '../public/js/taxcalc.js';
import { fmt } from './util.js';

/** Erträge, die versteuert werden (kind der Buchung → Art) */
const GAIN_KINDS = new Set(['firm', 'firmbond', 'trade', 'auction', 'evening', 'ipo', 'tender', 'default', 'maturity', 'delist', 'deriv', 'derivExpiry', 'derivKO', 'derivSeason', 'derivClose', 'derivDelist', 'fund',
  // Kapitalmaßnahmen (spinoff.js, merger.js): Einbuchung und Umtausch sind steuerneutral (realisiert 0 – der Einstand wird
  // übertragen); Barausgleich für Bruchteile und das Verrechnen mit einem Leerverkauf im selben Wert realisieren dagegen
  'spinoff', 'spinoffCash', 'merger', 'mergerCash']);
// Zinsen auf dem Verrechnungskonto (interest.js) sind Kapitalerträge; Sollzinsen (debitInterest) sind nicht abziehbar
const INCOME_KINDS = new Set(['dividend', 'coupon', 'interest']);
const c2 = (x) => Math.round(x * 100) / 100;

export const freshTax = () => ({ stock: 0, other: 0, paid: 0, withheld: 0, refunded: 0 });

/**
 * Steuertöpfe aus den Buchungen der Saison neu summieren (rein, testbar) – gleiche Regeln wie Tax.onFill.
 * @param {any[]} fills Buchungen des Hauptdepots (account = Spieler) @param {(s: string) => string} kindOf Art je Symbol
 */
export function potsFromFills(fills, account, kindOf) {
  const out = { stock: 0, other: 0 };
  for (const f of fills) {
    if (f.account !== account || f.kind === 'tax') continue;
    const income = INCOME_KINDS.has(f.kind);
    if (!income && !GAIN_KINDS.has(f.kind)) continue;
    const amount = f.realized ? Number(f.realized) : -(Number(f.fee) || 0);
    if (!amount) continue;
    const { pot, factor } = bucketOf(kindOf(f.symbol), income ? 'dividend' : 'gain');
    out[pot] += amount * factor;
  }
  return out;
}

/**
 * Einmalige Reparatur (0.105.1): Bis 0.105.0 wurden die Töpfe je Buchung auf Cent gerundet; die Gebühren sind es nicht.
 * Die Rundungsreste blieben im Topf stehen (Verlusttopf 737,93 € neben „Realisiert −737,90 €“). Die Töpfe der laufenden
 * Saison werden einmal aus den Buchungen neu summiert – nur, wenn der Unterschied ein Rundungsrest ist (unter 1 €);
 * die gezahlte Steuer bleibt, eine Differenz gleicht die nächste Buchung aus.
 * @returns {number} Zahl der korrigierten Konten
 */
export function repairTaxPots(g) {
  g.repairs ??= {};
  if (g.repairs.taxPots) return 0;
  g.repairs.taxPots = Date.now();
  if (!g.season?.tax || !g.store?.seasonFills) return 0;
  const kindOf = (sym) => g.stocks.get(sym)?.kind ?? 'other';
  let n = 0;
  for (const p of g.players.values()) {
    const t = p.tax;
    if (!t || (!t.stock && !t.other)) continue;
    let fills;
    try { fills = g.store.seasonFills(p.id, g.season.n); } catch { continue; }
    const pots = potsFromFills(fills, p.id, kindOf);
    const dS = pots.stock - t.stock, dO = pots.other - t.other;
    if ((Math.abs(dS) < 0.005 && Math.abs(dO) < 0.005) || Math.abs(dS) >= 1 || Math.abs(dO) >= 1) continue;
    t.stock = pots.stock; t.other = pots.other;
    g.markDirty?.(p);
    n++;
  }
  if (n) console.log(`[steuer] Rundungsreste in ${n} Steuertöpfen bereinigt`);
  return n;
}

export class Tax {
  constructor(g) {
    this.g = g;
    // Spielstand ohne Steuerangabe: Hat in der laufenden Saison schon jemand gehandelt (Spielstand von vor der Steuer),
    // bleibt sie steuerfrei. Sonst (neuer Server, Neuaufsetzen der Börse mit frischen Depots) gilt die Einstellung sofort.
    if (g.season && g.season.tax === undefined) g.season.tax = [...g.players.values()].some((p) => (p.trades ?? 0) > 0 || Object.keys(p.positions ?? {}).length) ? false : !!g.cfg.taxEnabled;
  }
  get cfg() { return this.g.cfg; }
  get rate() { return this.cfg.taxRate ?? 0.25; }
  get allowance() { return this.cfg.taxAllowance ?? 1000; }

  /** Gilt die Steuer gerade? (Neue Saison: Einstellung wird beim ersten Zugriff übernommen) */
  active() {
    const s = this.g.season;
    if (!s) return false;
    if (s.tax === undefined) { s.tax = !!this.cfg.taxEnabled; this.g.metaDirty = true; }
    return !!s.tax && !!this.cfg.taxEnabled;
  }

  /** Steuerpflichtiges Konto? Nur Hauptdepots */
  #taxed(acc) { return !!acc && !acc.owner && this.g.players.get(acc.id) === acc; }

  /** Art eines Wertpapiers für die Töpfe (Aktie, ETF, sonst) */
  kindOf(symbol) {
    const s = this.g.stocks.get(symbol);
    return s ? s.kind : 'other';
  }

  /**
   * Buchung prüfen (aus game.recordFill): bei Gewinn/Verlust/Ertrag die Steuer anpassen. Setzt f.tax (Einbehalt > 0,
   * Erstattung < 0), damit die Ausführungsmeldung sie zeigen kann.
   */
  onFill(f) {
    if (f.kind === 'tax' || !this.active()) return 0;
    const income = INCOME_KINDS.has(f.kind);
    if (!income && !GAIN_KINDS.has(f.kind)) return 0;
    const acc = this.g.account(f.account);
    if (!this.#taxed(acc)) return 0;
    // Eröffnung (realized 0): die Ordergebühr mindert sofort den Ertrag (vereinfachte Anschaffungsnebenkosten)
    const amount = f.realized ? f.realized : -(f.fee ?? 0);
    if (!amount) return 0;
    const t = (acc.tax ??= freshTax());
    const { pot, factor } = bucketOf(this.kindOf(f.symbol), income ? 'dividend' : 'gain');
    // Töpfe ungerundet führen (gerundet wird nur die Steuer selbst): sonst wichen sie mit jeder Buchung um Bruchteile
    // eines Cents vom Ergebnis im Depot ab (Verlusttopf 725,46 € neben „Realisiert −725,43 €“)
    t[pot] += amount * factor;
    const delta = c2(taxState(t, this.allowance, this.rate).due - t.paid);
    if (Math.abs(delta) < 0.01) return 0;
    acc.cash -= delta;
    t.paid = c2(t.paid + delta);
    if (delta > 0) t.withheld = c2(t.withheld + delta); else t.refunded = c2(t.refunded - delta);
    try { this.g.gov?.notePlayerTax?.(delta); } catch { /* nur Haushaltsübersicht */ }   // fließt in die Einnahmen Wiboriens (budget.js)
    f.tax = delta;
    this.g.recordFill({ ts: f.ts, owner: f.owner, account: f.account, symbol: f.symbol, side: delta > 0 ? 'tax' : 'taxrefund', qty: 0, price: 0, fee: 0, realized: -delta, kind: 'tax' });
    this.g.markDirty(acc);
    return delta;
  }

  /** Schätzung für einen Ertrag (Orderticket, Tests) */
  preview(acc, symbol, amount, income = false) {
    if (!this.active() || !this.#taxed(acc)) return 0;
    return taxDelta(acc.tax ?? freshTax(), amount, { kind: this.kindOf(symbol), income: income ? 'dividend' : 'gain', allowance: this.allowance, rate: this.rate });
  }

  /**
   * Latente Steuer auf nicht realisierte Gewinne/Verluste: so viel fiele an (bzw. würde erstattet, dann negativ), wenn das
   * Hauptdepot jetzt zum Bewertungskurs glattgestellt würde – mit den Verlusttöpfen und dem Freibetrag der Saison.
   * Bewertet wie der Depotwert (game.priceOf; Hebelprodukte zum Geldkurs, Clan-Fondsanteile zum Anteilswert gegen den
   * Einstand). Grundlage der Saisonwertung (game.rankEquity): Depotwert minus latente Steuer, damit Realisieren nicht
   * schlechter dasteht als Liegenlassen (BALANCING.md, Abschnitt „Geld und Kosten“).
   */
  latent(acc) {
    if (!this.active() || !this.#taxed(acc)) return 0;
    const g = this.g;
    const t = { ...(acc.tax ?? freshTax()) };
    const add = (kind, gain) => { if (!Number.isFinite(gain) || !gain) return; const { pot, factor } = bucketOf(kind, 'gain'); t[pot] += gain * factor; };
    for (const [sym, pos] of Object.entries(acc.positions ?? {})) {
      const s = g.stocks.get(sym);
      if (!s || !pos.qty) continue;
      let px = s.last;
      try { const m = g.priceOf?.(sym); if (m > 0) px = m; } catch { /* letzter Kurs */ }
      add(s.kind, (px - pos.avgCost) * pos.qty);
    }
    // Hebelprodukte (Geldkurs des Emittenten) und Clan-Fondsanteile (Anteilswert gegen Einstand): Topf „sonstige“
    try {
      for (const d of g.derivs?.positions?.(acc) ?? []) add('other', d.pnl);
    } catch { /* ohne Hebelprodukte */ }
    try {
      for (const c of g.clubs?.clubs?.values?.() ?? []) {
        const fa = c.fundId && g.battleAccounts.get(c.fundId);
        const u = fa?.units?.[acc.id], cost = fa?.unitCost?.[acc.id];
        if (u > 0 && Number.isFinite(cost)) add('other', u * g.clubs.nav(fa) - cost);
      }
    } catch { /* ohne Fonds */ }
    return c2(taxState(t, this.allowance, this.rate).due - (acc.tax?.paid ?? 0));
  }

  /** Steuer-Übersicht für das Depot */
  view(acc) {
    const on = this.active();
    if (!this.#taxed(acc)) return { on: false, exempt: acc?.kind === 'fund' ? 'fund' : 'battle' };
    const t = acc.tax ?? freshTax();
    const st = taxState(t, this.allowance, this.rate);
    return {
      on, enabled: !!this.cfg.taxEnabled, nextSeason: !on && !!this.cfg.taxEnabled, rate: this.rate, fullRate: fullRate(this.rate), allowance: this.allowance,
      stock: t.stock, other: t.other, paid: t.paid, withheld: t.withheld, refunded: t.refunded,
      allowanceLeft: st.allowanceLeft, allowanceUsed: st.allowanceUsed, stockLossPot: st.stockLossPot, generalLossPot: st.generalLossPot,
      taxable: st.taxable, latent: this.latent(acc),
    };
  }

  /** Kurzer Text für Benachrichtigungen */
  text(delta) { return delta > 0 ? `Steuer ${fmt(delta)} € einbehalten` : `Steuererstattung ${fmt(-delta)} €`; }
}
