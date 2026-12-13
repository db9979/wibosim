// Zinsen auf dem Verrechnungskonto: Guthabenzins, Zinsgutschrift auf Leerverkaufserlöse, Sollzins.
//
// Vorbild ist ein Wertpapierdepot mit Verrechnungskonto bei einer Direktbank:
//  – Freies Guthaben (Bargeld ohne die als Sicherheit gebundenen Leerverkaufserlöse) wird wie Tagesgeld verzinst:
//    Leitzins minus Abschlag (Standard 0,75 Prozentpunkte), nie negativ.
//  – Leerverkaufserlöse liegen als Sicherheit beim Leihgeber. Darauf gibt es eine Zinsgutschrift („Rebate“) knapp unter dem
//    Leitzins (Standard −0,25 Pp.); die Leihgebühr (exchange.js lendRate) wird wie bisher getrennt belastet. Netto trägt ein
//    leicht leihbarer Leerverkauf damit ungefähr Leitzins − 0,25 Pp. − Leihgebühr, ein knapper („hard to borrow“) kostet.
//  – Ist das freie Guthaben negativ (Zwangseindeckung, Steuer, Gebühren, gestiegene Short-Kurse), fällt Sollzins an:
//    Leitzins plus Aufschlag (Standard 4 Pp.).
// Abgrenzung je Takt nach Kalenderzeit (wie die Leihgebühr, calendar.calendarYears), Gutschrift bzw. Belastung alle
// interestBookDays Handelstage zum Handelsschluss und immer zum Saisonende (vor der Wertung). Steuer: Zinserträge sind
// Kapitalerträge (tax.js INCOME_KINDS, Topf „sonstige“); Sollzinsen sind wie im echten Steuerrecht nicht abziehbar.
// Verzinst werden Hauptdepots (Spieler und Rivalen) und Clan-Fonds; Battle-Depots nicht (kurze Duelle mit eigenem Kapital).
// Pure Rechenteile (Sätze, Bemessungsgrundlagen) sind exportiert und in interest.test.js geprüft.

const c2 = (x) => Math.round(x * 100) / 100;

/**
 * Zinssätze p. a. (als Anteil) aus dem Leitzins in Prozent.
 * @param {number} rate Leitzins in % @param {any} cfg Einstellungen
 * @returns {{credit: number, rebate: number, debit: number}}
 */
export function interestRates(rate, cfg = {}) {
  const r = Number.isFinite(rate) ? rate : 0;
  return {
    credit: Math.max(0, r - (cfg.cashRateSpread ?? 0.75)) / 100,
    rebate: Math.max(0, r - (cfg.shortRebateSpread ?? 0.25)) / 100,
    debit: Math.max(cfg.debitRateSpread ?? 4, r + (cfg.debitRateSpread ?? 4)) / 100,
  };
}

/**
 * Bemessungsgrundlagen: freies Guthaben, verzinste Leerverkaufserlöse, Sollsaldo (alle ≥ 0).
 * @param {number} cash Kontostand @param {number} short Kurswert der Leerverkäufe
 */
export function interestBases(cash, short) {
  const sh = Math.max(0, short || 0);
  const free = cash - sh;
  return {
    credit: Math.max(0, free),
    rebate: Math.max(0, Math.min(sh, cash)),
    debit: Math.max(0, -free),
  };
}

/** Kurswert der Leerverkäufe eines Kontos (letzter Kurs, wie die Leihgebühr) */
function shortValue(g, acc) {
  let v = 0;
  for (const [sym, p] of Object.entries(acc.positions ?? {})) {
    if (p.qty >= 0) continue;
    const s = g.stocks.get(sym);
    if (s) v += -p.qty * s.last;
  }
  return v;
}

export class Interest {
  constructor(g) { this.g = g; }
  get cfg() { return this.g.cfg; }
  on() { return this.cfg.interestEnabled !== false; }

  /** Konten mit Verrechnungskonto: Hauptdepots und Clan-Fonds */
  accounts() {
    const out = [...this.g.players.values()];
    for (const a of this.g.battleAccounts.values()) if (a.kind === 'fund') out.push(a);
    return out;
  }

  rates() { return interestRates(this.g.macro?.rate, this.cfg); }

  /** Zinsen abgrenzen (jeder Takt, Kalenderzeit) */
  accrue(dtMs) {
    if (!this.on()) return;
    const years = this.g.clock.calendarYears(dtMs);
    if (!(years > 0)) return;
    const r = this.rates();
    for (const acc of this.accounts()) {
      if (acc.banned) continue;
      const b = interestBases(acc.cash, shortValue(this.g, acc));
      const plus = (b.credit * r.credit + b.rebate * r.rebate) * years;
      const minus = b.debit * r.debit * years;
      if (plus) acc.intAcc = (acc.intAcc ?? 0) + plus;
      if (minus) acc.intDebAcc = (acc.intDebAcc ?? 0) + minus;
    }
  }

  /** Abgegrenzte Zinsen buchen (Handelsschluss alle interestBookDays Tage, Saisonende: force) */
  book(force = false) {
    const g = this.g;
    const every = Math.max(1, Math.round(this.cfg.interestBookDays ?? 5));
    if (!force && (g.day ?? 0) % every !== 0) return 0;
    let n = 0;
    const r = this.rates();
    for (const acc of this.accounts()) {
      const plus = c2(acc.intAcc ?? 0), minus = c2(acc.intDebAcc ?? 0);
      if (plus >= 0.01) {
        acc.intAcc = 0;
        acc.cash += plus; acc.realized = (acc.realized ?? 0) + plus;
        acc.intEarned = c2((acc.intEarned ?? 0) + plus);
        const rec = { ts: g.clock.now(), owner: g.ownerOf(acc), account: acc.id, symbol: '-', side: 'interest', qty: 0, price: r.credit, fee: 0, realized: plus, kind: 'interest' };
        g.recordFill(rec);
        g.markDirty(acc);
        n++;
      }
      if (minus >= 0.01) {
        acc.intDebAcc = 0;
        acc.cash -= minus; acc.realized = (acc.realized ?? 0) - minus;
        acc.intPaid = c2((acc.intPaid ?? 0) + minus);
        g.recordFill({ ts: g.clock.now(), owner: g.ownerOf(acc), account: acc.id, symbol: '-', side: 'debitInterest', qty: 0, price: r.debit, fee: 0, realized: -minus, kind: 'debitInterest' });
        g.markDirty(acc);
        if (!acc.owner && !acc.rival) g.notify(acc.id, { kind: 'margin', title: 'Sollzinsen belastet', text: `Dein Verrechnungskonto war im Minus (freies Guthaben ohne Leerverkaufserlöse). Dafür wurden ${minus.toFixed(2).replace('.', ',')} € Sollzinsen belastet (${(r.debit * 100).toFixed(2).replace('.', ',')} % p. a.).` });
        n++;
      }
    }
    return n;
  }

  /** Anzeige im Depot: Sätze, Grundlagen, abgegrenzt und gebucht in der Saison */
  view(acc) {
    if (!acc || (acc.owner && acc.kind !== 'fund')) return { on: false, exempt: 'battle' };
    const r = this.rates();
    const b = interestBases(acc.cash, shortValue(this.g, acc));
    const rate = this.g.macro?.rate ?? 0;
    return {
      on: this.on(), policyRate: rate,
      creditRate: r.credit, rebateRate: r.rebate, debitRate: r.debit,
      creditBase: c2(b.credit), rebateBase: c2(b.rebate), debitBase: c2(b.debit),
      accrued: c2(acc.intAcc ?? 0), accruedDebit: c2(acc.intDebAcc ?? 0),
      earned: c2(acc.intEarned ?? 0), paid: c2(acc.intPaid ?? 0),
      bookDays: Math.max(1, Math.round(this.cfg.interestBookDays ?? 5)),
      perYear: c2(b.credit * r.credit + b.rebate * r.rebate - b.debit * r.debit),
    };
  }
}
