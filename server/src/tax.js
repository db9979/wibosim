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
const INCOME_KINDS = new Set(['dividend', 'coupon']);
const c2 = (x) => Math.round(x * 100) / 100;

export const freshTax = () => ({ stock: 0, other: 0, paid: 0, withheld: 0, refunded: 0 });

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

  /** Latente Steuer auf nicht realisierte Gewinne/Verluste (nur Info: so viel fiele bei Verkauf zum letzten Kurs an) */
  latent(acc) {
    if (!this.active() || !this.#taxed(acc)) return 0;
    const t = { ...(acc.tax ?? freshTax()) };
    for (const [sym, pos] of Object.entries(acc.positions ?? {})) {
      const s = this.g.stocks.get(sym);
      if (!s || !pos.qty) continue;
      const { pot, factor } = bucketOf(s.kind, 'gain');
      t[pot] += (s.last - pos.avgCost) * pos.qty * factor;
    }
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
