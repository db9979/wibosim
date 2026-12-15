// Börsenaufsicht (WiBaFin – fiktive Wirtschafts- und Börsenaufsicht des Spiels).
// Referenz ist immer der ÖFFENTLICHE Mittelkurs zum Handelszeitpunkt (keine Strafen für legitimen Handel nach News).
// Schwellen sind in Euro bzw. relativ zum Tagesumsatz formuliert.

const WINDOW = 10 * 60_000;

export const VIOLATIONS = {
  offmarket:    'Geschäft weit abseits des Marktpreises zwischen Spielern (Vermögensverschiebung)',
  transfer:     'Systematische Vermögensverschiebung zwischen zwei Spielern',
  pairing:      'Auffällig häufiger Handel zwischen denselben Spielern (abgesprochene Geschäfte)',
  battle:       'Handel mit dem eigenen Battle-Gegner (Battle-Manipulation)',
  spoofing:     'Große marktnahe Orders, die kurz nach dem Einstellen wieder gelöscht werden (Spoofing)',
  multiaccount: 'Handel zwischen Konten vom selben Anschluss (Verdacht auf Mehrfachkonten)',
  politics:     'Handel in betroffenen Werten nach eigener Stimmabgabe in der Schlussphase einer Abstimmung',
  prevote:      'Handel in betroffenen Werten kurz vor der eigenen Stimme im Parlament (Stimme ruht)',
  fund:         'Geschäft zwischen dem verwalteten Clan-Fonds und einem eigenen Depot des Fondsmanagers (Vermögensverschiebung zulasten der Anleger)',
};

export class Regulator {
  constructor() {
    this.pairTrades = new Map(); // "a|b" -> [ts]
    this.transfers = new Map();  // "a|b|day" -> { sum, flagged }
    this.cancels = new Map();    // ownerId -> [ts]
    this.ipPairs = new Map();    // "a|b|day" -> count
    this.recent = new Map();     // owner -> [{ ts, sym, sector, side, notional }] (eigene Ausführungen, Regel „vor der Stimme“)
  }

  /** Eigene Ausführung merken (politics.checkTrade; ts in Spielzeit) – höchstens 200 je Spieler, älter als 6 h fällt heraus */
  noteTrade({ owner, sym, sector, side, notional = 0, ts }) {
    if (!owner || !sym || (side !== 'buy' && side !== 'sell')) return;
    const list = (this.recent.get(owner) ?? []).filter((t) => ts - t.ts < 6 * 3_600_000);
    list.push({ ts, sym, sector, side, notional: Math.abs(Number(notional) || 0) });
    if (list.length > 200) list.splice(0, list.length - 200);
    this.recent.set(owner, list);
  }

  /**
   * Handel in betroffenen Werten seit `since`, der von einer Ja- bzw. Nein-Stimme profitieren würde. effects: Branche →
   * Gewinnwirkung des Gesetzes (nur |Wirkung| ≥ 2 % zählt). Jede Ausführung mit yes/no: Kauf nützt bei positiver Wirkung
   * einer Ja-Stimme, Verkauf (auch Leerverkauf, Put, Turbo Short) bei negativer.
   */
  preVoteTrades(owner, effects, since) {
    const out = [];
    for (const t of this.recent.get(owner) ?? []) {
      if (t.ts < since) continue;
      const eff = Number(effects?.[t.sector]) || 0;
      if (Math.abs(eff) < 0.02) continue;
      const up = t.side === 'buy';
      out.push({ ...t, yes: eff > 0 ? up : !up, no: eff > 0 ? !up : up });
    }
    return out;
  }

  /**
   * Regel „Handel vor der eigenen Stimme“: Ausführungen in betroffenen Werten in den letzten Minuten vor der Stimme, die
   * der Stimmrichtung nützen, zusammen mindestens 2.000 € Basiswert-Volumen → Befund (Stimme ruht, Verwarnung/Bußgeld).
   * @returns {{ detail: string, notional: number } | null}
   */
  checkPreVote({ owner, effects, yes, since, minutes = 30 }) {
    const hits = this.preVoteTrades(owner, effects, since).filter((t) => (yes ? t.yes : t.no));
    const notional = hits.reduce((a, t) => a + t.notional, 0);
    if (!hits.length || notional < 2_000) return null;
    const syms = [...new Set(hits.map((t) => t.sym))];
    const side = hits.every((t) => t.side === 'buy') ? 'Käufe' : hits.every((t) => t.side === 'sell') ? 'Verkäufe' : 'Käufe/Verkäufe';
    return { notional, detail: `${side} in ${syms.slice(0, 4).join(', ')}${syms.length > 4 ? ' u. a.' : ''} über ≈ ${Math.round(notional).toLocaleString('de-DE')} € in den ${minutes} Handelsminuten vor der ${yes ? 'Ja' : 'Nein'}-Stimme` };
  }

  /**
   * Prüft ein Geschäft zwischen zwei Spielern.
   * @returns Array von { owner, kind, detail }
   */
  checkTrade({ buyerOwner, sellerOwner, price, qty, mid, battleOpponents, sameIp, advNotional = 1e6, buyerFund = false, sellerFund = false, day = new Date().toISOString().slice(0, 10) }) {
    const out = [];
    if (!buyerOwner || !sellerOwner) return out;
    if (buyerOwner === sellerOwner) {
      // Fonds ↔ eigenes Depot des Managers: grundsätzlich unzulässig (Self-Trade-Prevention verhindert es meist schon)
      if (buyerFund !== sellerFund) out.push({ owner: buyerOwner, kind: 'fund', detail: `${qty} Stück zu ${price.toFixed(2)} € zwischen Fonds und eigenem Depot` });
      return out;
    }
    const both = (kind, detail) => out.push({ owner: buyerOwner, kind, detail }, { owner: sellerOwner, kind, detail });
    const ref = mid || price;
    const dev = Math.abs(price / ref - 1);
    const notional = price * qty;
    if (dev > 0.03 && notional > Math.max(2_000, advNotional * 0.002)) {
      both('offmarket', `${qty} Stück zu ${price.toFixed(2)} € (${(dev * 100).toFixed(1)} % vom Mittelkurs ${ref.toFixed(2)} €)`);
    }
    const pair = [buyerOwner, sellerOwner].sort().join('|');
    // Vermögensverschiebung: Summe der Abweichungen vom Mittelkurs je Paar und Tag
    const tk = `${pair}|${day}`;
    const tr = this.transfers.get(tk) ?? { sum: 0, flagged: false };
    tr.sum += (price - ref) * qty * (buyerOwner < sellerOwner ? 1 : -1);
    this.transfers.set(tk, tr);
    if (!tr.flagged && Math.abs(tr.sum) > 2_000) {
      tr.flagged = true;
      both('transfer', `≈ ${Math.abs(tr.sum).toFixed(0)} € über dem/unter dem Marktpreis an einem Tag verschoben`);
    }
    const now = Date.now();
    const list = (this.pairTrades.get(pair) ?? []).filter((t) => now - t.ts < WINDOW);
    list.push({ ts: now, notional });
    this.pairTrades.set(pair, list);
    if (list.length === 8 && list.reduce((a, t) => a + t.notional, 0) > 20_000) {
      both('pairing', `${list.length} Geschäfte miteinander in 10 Minuten`);
    }
    if (battleOpponents) both('battle', `Geschäft mit Battle-Gegner: ${qty} Stück zu ${price.toFixed(2)} €`);
    if (sameIp) {
      const n = (this.ipPairs.get(tk) ?? 0) + 1;
      this.ipPairs.set(tk, n);
      if (n === 3) both('multiaccount', 'Wiederholter Handel zwischen Konten vom selben Anschluss');
    }
    return out;
  }

  /** Storno: große, marktnahe Orders, die nach < 5 s gelöscht werden, zählen als Spoofing-Indiz. */
  checkCancel({ owner, order, avgTradeNotional = 5_000, nearBest = true }) {
    if (!owner || order.type !== 'limit') return [];
    const age = Date.now() - order.ts;
    const notional = (order.qty - order.filled) * (order.price ?? 0);
    if (age > 5_000 || !nearBest || notional < Math.max(25_000, avgTradeNotional * 10)) return [];
    const now = Date.now();
    const list = (this.cancels.get(owner) ?? []).filter((t) => now - t < 5 * 60_000);
    list.push(now);
    this.cancels.set(owner, list);
    return list.length === 6 ? [{ owner, kind: 'spoofing', detail: `${list.length} große marktnahe Orders innerhalb von Sekunden gelöscht` }] : [];
  }

  cleanup() {
    const now = Date.now();
    const today = new Date().toISOString().slice(0, 10);
    for (const [k, v] of this.pairTrades) if (!v.some((t) => now - t.ts < WINDOW)) this.pairTrades.delete(k);
    for (const [k, v] of this.cancels) if (!v.some((t) => now - t < 5 * 60_000)) this.cancels.delete(k);
    if (this.recent.size > 2000) this.recent.clear();
    for (const m of [this.transfers, this.ipPairs]) for (const k of m.keys()) if (!k.endsWith(today)) m.delete(k);
  }
}
