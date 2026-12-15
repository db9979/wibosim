// Beteiligungen: Meldeschwellen (Stimmrechtsmitteilungen), Pflichtangebot ab 30 % und Aktionärsstruktur.
//
// Meldeschwellen (nach deutschem Vorbild): 3, 5, 10, 15, 20, 25, 30, 50 und 75 % der Aktien. Wer eine Schwelle über- oder
// unterschreitet, muss das melden – im Spiel erscheint dann eine öffentliche „Stimmrechtsmitteilung“ mit Namen (Nachricht,
// Unternehmenschronik) und der Meldepflichtige bekommt eine Benachrichtigung. Es zählen nur Long-Bestände.
//
// Zurechnung („wem gehören die Stimmen?“): Je Person zählen Hauptdepot, eigene Battle-Depots und ein selbst verwalteter
// Clan-Fonds zusammen – sonst ließen sich Schwellen über Nebenkonten umgehen. Einfache Clan-Mitglieder werden NICHT
// zusammengerechnet („acting in concert“ müsste man nachweisen; jedes Mitglied entscheidet selbst). Rivalen sind Personen
// wie Spieler. Geprüft wird nur nach Ausführungen (gesammelt je Takt), nie im Takt für alle Konten.
//
// Pflichtangebot: Wer 30 % erreicht, muss allen übrigen Aktionären ein Angebot machen. Mindestpreis = höchster Preis,
// den der Bieter in den letzten ~6 Monaten Spielzeit für die Aktie gezahlt hat, und mindestens der volumengewichtete
// Durchschnittskurs (VWAP) der letzten ~3 Monate. Angedient wird wie bei Übernahmen (corporate.js) aus dem Hauptdepot;
// annehmen können nur Spieler (der computergesteuerte Streubesitz bleibt investiert).
// Finanzierung (exploit-sicher): Eine Kauforder, mit der jemand 30 % erreichen würde, braucht eine ausdrückliche
// Bestätigung und eine „Finanzierungsbestätigung“: Das frei verfügbare Geld muss reichen, um alle übrigen Spieleraktien
// zum geschätzten Mindestpreis zu kaufen. Ab der Ankündigung wird dieser Betrag im Hauptdepot reserviert (Kaufkraft sinkt).
// Fehlt bei Fristende trotzdem Geld, wird anteilig zugeteilt. Das Angebot verschiebt den inneren Wert NICHT (sonst könnte
// der Bieter mit hohen eigenen Käufen den Wert seines Pakets hochschreiben).
//
// Squeeze-out durch einen Spieler: Wer nach einem eigenen Angebot (Pflichtangebot) im Hauptdepot mindestens
// cfg.squeezeOutPct % des Grundkapitals hält, darf die übrigen Aktionäre hinausdrängen. Abfindung je Aktie (für alle
// übrigen Konten, auch Battle-Depots, Clan-Fonds und Rivalen; Leerverkäufer decken zum selben Preis ein) =
// höchster Wert aus Angebotspreis, Durchschnittskurs der letzten N Handelstage (cfg.squeezeOutAvgDays, 0 = ~3 Monate),
// höchstem eigenem Kaufpreis der letzten ~6 Monate (wie beim Pflichtangebot) und letztem Kurs. Danach Rückzug von der
// Börse (delist.js, Grund 'squeeze').
// Der Hauptaktionär selbst: Er übernimmt das ganze Unternehmen und bekommt dessen Wert zum fairen Kurs gutgeschrieben –
// min(Durchschnittskurs, letzter Kurs) je Aktie auf ALLE Aktien –, bezahlt aber die Abfindung der übrigen Aktionäre.
// Netto zahlt er also genau den Aufschlag, den die Minderheit über dem fairen Kurs bekommt. So verschwindet sein
// Depotwert nicht (sonst würde ein Squeeze-out ~10 % des Firmenwerts vernichten und keiner nutzte ihn), und er kann
// nichts gewinnen: Wer den Kurs mit eigenen Käufen hochtreibt, erhöht nur die Abfindung der anderen, nicht seine
// Gutschrift (die nimmt den niedrigeren der beiden Werte). Gebucht wird das als eine Abfindungsbuchung seines Pakets.
// Missbrauchsschutz: nur Hauptdepot (Bestände in eigenen Battle-Depots oder einem selbst verwalteten Clan-Fonds müssen
// vorher aufgelöst sein – sonst flösse Geld vom Hauptdepot ins Battle-Depot), Mindestfrist nach dem Angebotsende
// (cfg.squeezeOutWaitDays), höchstens zwei Quartale danach, nicht in den letzten cfg.squeezeOutSeasonGuardDays Tagen
// der Saison, nicht während eines Angebots, einer Fusion, Abspaltung oder eines Aktiensplits.
import { applyFill } from './accounts.js';
import { fmt, uid, r2 } from './util.js';

export const THRESHOLDS = [3, 5, 10, 15, 20, 25, 30, 50, 75];
export const OFFER_AT = 30;
const DAY = 86_400_000;
const pctTxt = (x) => `${x.toLocaleString('de-DE', { maximumFractionDigits: x < 10 ? 2 : 1 })} %`;

/** höchste erreichte Schwelle (0 = unter 3 %) */
export const levelOf = (pct) => THRESHOLDS.filter((t) => pct + 1e-9 >= t).pop() ?? 0;

export class Holdings {
  constructor(g) {
    this.g = g;
    this.pending = new Set();   // "Person\tSymbol" seit dem letzten Takt
  }
  get cfg() { return this.g.cfg; }
  get on() { return this.cfg.holdingsEnabled !== false; }

  /** Konten einer Person: Hauptdepot, Battle-Depots, selbst verwalteter Clan-Fonds */
  accountsOf(pid) {
    const out = [];
    const p = this.g.players.get(pid);
    if (p) out.push(p);
    for (const a of this.g.battleAccounts.values()) if (a.owner === pid) out.push(a);
    return out;
  }

  /** zugerechneter Long-Bestand: {qty, fund} */
  stake(pid, sym) {
    let qty = 0, fund = 0;
    for (const a of this.accountsOf(pid)) {
      const q = Math.max(0, a.positions?.[sym]?.qty ?? 0);
      qty += q;
      if (a.kind === 'fund') fund += q;
    }
    return { qty, fund };
  }

  // ================================================================ Ausführungen
  /** aus game.recordFill: nur merken, geprüft wird gesammelt am Ende des Takts */
  noteFill(f) {
    if (!f || f.kind === 'tax' || !(f.qty > 0)) return;
    const s = this.g.stocks.get(f.symbol);
    if (s?.kind !== 'stock' || !this.g.players.has(f.owner)) return;
    this.pending.add(`${f.owner}\t${f.symbol}`);
  }

  /** gesammelte Prüfungen ausführen (Spieltakt; Tests rufen es direkt) */
  flush() {
    this.#dropStale();
    if (!this.pending.size) return;
    const list = [...this.pending];
    this.pending.clear();
    if (!this.on) return;
    for (const k of list) {
      const [pid, sym] = k.split('\t');
      try { this.check(pid, sym); } catch (e) { console.warn('[beteiligung]', e.message); }
    }
  }

  /** Schwellen einer Person in einer Aktie prüfen und ggf. melden */
  check(pid, sym) {
    const g = this.g, p = g.players.get(pid), s = g.stocks.get(sym);
    if (!p || !s || s.kind !== 'stock' || !(s.shares > 0)) return null;
    if (s.delisted) { if (p.stakes?.[sym]) { delete p.stakes[sym]; g.markDirty(p); } return null; }   // eingestellt: keine Meldungen mehr
    const st = this.stake(pid, sym);
    const pct = (st.qty / s.shares) * 100;
    const lvl = levelOf(pct);
    p.stakes ??= {};
    const prev = p.stakes[sym] ?? 0;
    if (lvl === prev) return null;
    if (lvl) p.stakes[sym] = lvl; else delete p.stakes[sym];
    g.markDirty(p);
    const up = lvl > prev;
    const crossed = up ? lvl : THRESHOLDS.find((t) => t > lvl);
    const via = st.fund > 0 ? ` (davon ${pctTxt((st.fund / s.shares) * 100)} über den Clan-Fonds)` : '';
    const title = `Stimmrechtsmitteilung: ${p.name} hält ${pctTxt(pct)} an ${s.name}${via} – Meldeschwelle ${crossed} % ${up ? 'überschritten' : 'unterschritten'}`;
    g.addNews({ id: `stake-${Date.now()}-${sym}-${uid(2)}`, title, source: 'Stimmrechtsmitteilung', real: false, sentiment: 0, sectors: [s.sector], symbol: sym, affected: [sym], ts: Date.now() }, false);
    g.corp?.note(s, title, 'corporate', `Stimmrechtsmitteilung: ${p.name} ${up ? 'über' : 'unter'} ${crossed} %`);
    g.log('corporate', title, { symbol: sym });
    if (!p.rival) g.notify(p.id, { kind: 'corporate', title: `Meldeschwelle ${crossed} % ${up ? 'überschritten' : 'unterschritten'}: ${sym}`, text: `Du hältst ${pctTxt(pct)} an ${s.name}${via}. Die Stimmrechtsmitteilung wurde mit deinem Namen veröffentlicht.`, action: { symbol: sym } });
    if (up && lvl >= OFFER_AT && prev < OFFER_AT) this.mandatory(p, s, pct);
    return { pct, lvl, prev };
  }

  // ================================================================ Pflichtangebot
  /** Spieltage für ~6 bzw. ~3 Monate */
  #span(months) { return Math.max(1, Math.round((this.cfg.daysPerYear * months) / 12)); }

  /** höchster gezahlter Preis der Person (alle ihre Konten) in den letzten ~6 Monaten */
  maxPaid(pid, sym) {
    const g = this.g;
    const days = this.#span(6);
    const ms = g.clock.turbo ? days * this.cfg.dayMs : (days * 7 * DAY) / 5;
    const since = g.clock.now() - ms;
    let max = 0;
    const rows = [...(g.store?.fillsSince?.(pid, since) ?? []), ...g.pendingFills.filter((f) => f.owner === pid && f.ts >= since)];
    // Kaufpreise vor einem Aktiensplit auf heutige Aktien umrechnen (splits.js)
    for (const f of rows) {
      if (f.symbol !== sym || f.side !== 'buy') continue;
      const px = f.price / (g.splits?.adjust?.(sym, f.ts) ?? 1);
      if (px > max) max = px;
    }
    return max;
  }

  /** volumengewichteter Durchschnittskurs der letzten ~3 Monate bzw. `days` Handelstage (Tagesschlusskurse × Umsatz, heute eingeschlossen) */
  vwap(sym, days = null) {
    const g = this.g, s = g.stocks.get(sym);
    const bars = g.store?.dailyBarsFrom?.(sym, Math.max(0, g.day - (days > 0 ? days : this.#span(3)))) ?? [];
    let pv = 0, v = 0;
    for (const b of bars) { pv += b.c * b.v; v += b.v; }
    if (s?.volume > 0 && s.turnover > 0) { pv += s.turnover; v += s.volume; }
    return v > 0 ? pv / v : s?.last ?? 0;
  }

  /** Mindestpreis eines Pflichtangebots: {price, maxPaid, vwap} */
  minPrice(pid, sym) {
    const mp = this.maxPaid(pid, sym), vw = this.vwap(sym);
    return { price: Math.ceil(Math.max(mp, vw) * 100) / 100, maxPaid: r2(mp), vwap: r2(vw) };
  }

  /** Long-Bestände der übrigen Spieler (Hauptdepots) – so viel könnte angedient werden */
  othersQty(pid, sym) {
    let n = 0;
    for (const q of this.g.players.values()) if (q.id !== pid && !q.banned) n += Math.max(0, q.positions?.[sym]?.qty ?? 0);
    return n;
  }

  offerOf(pid, sym) { return this.g.corp?.offers.find((o) => o.mandatory && o.bidder === pid && o.target === sym) ?? null; }

  /** Pflichtangebot ankündigen */
  mandatory(p, s, pct) {
    const g = this.g;
    if (this.cfg.mandatoryOffer === false || this.offerOf(p.id, s.symbol)) return null;
    const busy = g.corp.offers.find((o) => o.target === s.symbol);
    if (busy) {
      g.log('corporate', `${p.name} hält ${pctTxt(pct)} an ${s.name} – kein Pflichtangebot nötig, es läuft bereits ein Übernahmeangebot`, { symbol: s.symbol });
      return null;
    }
    const mp = this.minPrice(p.id, s.symbol);
    const days = Math.max(2, Math.round(this.cfg.quarterDays * 0.4));
    const o = {
      id: uid(3), mandatory: true, target: s.symbol, bidder: p.id, bidderName: p.name, bidderAcc: p.id, price: mp.price,
      premium: s.last > 0 ? mp.price / s.last - 1 : 0, p: 1, basis: { maxPaid: mp.maxPaid, vwap: mp.vwap, pct: r2(pct) },
      startDay: g.day, endDay: g.day + days, sameSector: false, tenders: {}, announcedAt: Date.now(), season: g.season.n,
    };
    g.corp.offers.push(o);   // bewusst ohne econ.revalue: das Angebot verschiebt den inneren Wert nicht
    g.metaDirty = true;
    const title = `Pflichtangebot: ${p.name} hat ${pctTxt(pct)} an ${s.name} erreicht und bietet allen übrigen Aktionären ${fmt(mp.price)} € je Aktie (Mindestpreis: höchster eigener Kaufpreis ${fmt(mp.maxPaid)} €, Durchschnittskurs 3 Monate ${fmt(mp.vwap)} €). Annahmefrist ${days} Handelstage.`;
    g.addNews({ id: `mand-${Date.now()}-${s.symbol}`, title, source: 'Pflichtangebot', real: false, sentiment: 0, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
    g.corp.note(s, title, 'mandatory', `Pflichtangebot von ${p.name}: ${fmt(mp.price)} € je Aktie`);
    g.log('corporate', title, { symbol: s.symbol });
    if (!p.rival) g.notify(p.id, { kind: 'corporate', title: `Pflichtangebot für ${s.symbol} veröffentlicht`, text: `Du hast 30 % erreicht. Bis zum Fristende sind ${fmt(this.hold(p))} € in deinem Hauptdepot für angediente Aktien reserviert.`, action: { symbol: s.symbol } });
    for (const q of g.players.values()) {
      if (q.id === p.id || q.rival || (q.positions[s.symbol]?.qty ?? 0) <= 0) continue;
      g.notify(q.id, { kind: 'corporate', title: `Pflichtangebot für ${s.symbol}`, text: `${p.name} bietet ${fmt(mp.price)} € je Aktie. Du kannst deine Aktien in der Unternehmensansicht andienen.`, action: { symbol: s.symbol } });
    }
    return o;
  }

  /** Reservierung im Hauptdepot des Bieters (für exchange.reserved): Angebotspreis × übrige Spieleraktien */
  hold(acc) {
    const offers = this.g.corp?.offers;
    if (!offers?.length || acc.owner) return 0;
    let v = 0;
    for (const o of offers) if (o.mandatory && o.bidderAcc === acc.id && o.season === this.g.season.n) v += o.price * this.othersQty(o.bidder, o.target);
    return v;
  }

  /** Fristende (aus corporate.js): angediente Aktien zum Angebotspreis übertragen */
  settle(o) {
    const g = this.g;
    g.corp.offers = g.corp.offers.filter((x) => x !== o);
    g.metaDirty = true;
    const s = g.stocks.get(o.target);
    const bidder = g.players.get(o.bidderAcc);
    if (!s || !bidder || bidder.banned || o.season !== g.season.n) {
      for (const pid of Object.keys(o.tenders)) g.notify(pid, { kind: 'corporate', title: `Pflichtangebot ${o.target} entfällt`, text: 'Der Bieter ist nicht mehr im Spiel oder die Saison wurde beendet. Deine Aktien bleiben im Depot.' });
      return { paid: 0, n: 0 };
    }
    const lots = [];
    for (const [pid, q0] of Object.entries(o.tenders)) {
      const p = g.players.get(pid);
      const q = Math.min(q0, Math.max(0, p?.positions[o.target]?.qty ?? 0));
      if (p && pid !== bidder.id && q > 0) lots.push([p, q]);
    }
    const want = lots.reduce((a, [, q]) => a + q * o.price, 0);
    const ratio = want > 0 ? Math.min(1, Math.max(0, bidder.cash) / want + 1e-9) : 1;   // +1e-9: Rundung, nicht Geld
    let paid = 0, n = 0;
    for (const [p, q0] of lots) {
      const q = Math.floor(q0 * ratio);
      if (q <= 0) continue;
      const ts = g.clock.now();
      const realized = applyFill(p, o.target, -q, o.price, 0);
      p.trades -= 1;
      g.recordFill({ ts, owner: p.id, account: p.id, symbol: o.target, side: 'sell', qty: q, price: o.price, fee: 0, realized, kind: 'tender' });
      applyFill(bidder, o.target, q, o.price, 0);
      bidder.trades -= 1;
      g.recordFill({ ts, owner: bidder.id, account: bidder.id, symbol: o.target, side: 'buy', qty: q, price: o.price, fee: 0, realized: 0, kind: 'tender' });
      g.markDirty(p);
      g.notify(p.id, { kind: 'corporate', title: `Andienung ${o.target} ausgeführt`, text: `${q} Stück zu ${fmt(o.price)} € (${fmt(q * o.price)} €) aus dem Pflichtangebot von ${bidder.name}${q < q0 ? ` – anteilig zugeteilt (${Math.round(ratio * 100)} %), dem Bieter fehlte Geld` : ''}.` });
      paid += q * o.price; n++;
    }
    this.noteOffer(bidder, o.target, o.price, 'mandatory');
    g.markDirty(bidder);
    const title = `Pflichtangebot für ${s.name} beendet: ${n ? `${n} Aktionär${n === 1 ? '' : 'e'} haben angedient, ${bidder.name} zahlt ${fmt(paid)} €` : 'keine Aktien angedient'}${ratio < 1 ? ` (anteilig ${Math.round(ratio * 100)} % – dem Bieter fehlte Geld)` : ''}.`;
    g.addNews({ id: `mandend-${Date.now()}-${s.symbol}`, title, source: 'Pflichtangebot', real: false, sentiment: 0, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
    g.corp.note(s, title, 'mandatory', `Pflichtangebot von ${bidder.name} beendet`);
    if (!bidder.rival) {
      const got = Math.round(paid / Math.max(1e-9, o.price));
      const pct = s.shares > 0 ? (this.stake(bidder.id, s.symbol).qty / s.shares) * 100 : 0;
      g.notify(bidder.id, {
        kind: 'corporate', title: `Pflichtangebot ${o.target} beendet`,
        text: n ? `${n} Aktionär${n === 1 ? '' : 'e'} ${n === 1 ? 'hat' : 'haben'} dir ${got.toLocaleString('de-DE')} Aktien zu ${fmt(o.price)} € angedient – du hast ${fmt(paid)} € gezahlt${ratio < 1 ? ` und wegen fehlender Kaufkraft nur ${Math.round(ratio * 100)} % übernommen` : ''}. Du hältst jetzt ${pctTxt(pct)} an ${s.name}.`
          : `Niemand hat dir Aktien angedient – dein reserviertes Geld ist wieder frei. Du hältst weiter ${pctTxt(pct)} an ${s.name}.`,
        facts: [
          ['Angedient', n ? `${got.toLocaleString('de-DE')} Aktien von ${n} Aktionär${n === 1 ? '' : 'en'}` : 'keine Aktien'],
          n && ['Gezahlt', `${fmt(paid)} € (${fmt(o.price)} € je Aktie)`],
          ratio < 1 && ['Zuteilung', `anteilig ${Math.round(ratio * 100)} % – Kaufkraft reichte nicht`, 'neg'],
          ['Dein Anteil jetzt', pctTxt(pct)],
        ],
        action: { symbol: o.target },
      });
    }
    return { paid, n, ratio };
  }

  /** Angebote aus einer früheren Saison (Depots wurden zurückgesetzt) verfallen still */
  #dropStale() {
    const offers = this.g.corp?.offers;
    if (!offers?.some((o) => o.mandatory && o.season !== this.g.season.n)) return;
    this.g.corp.offers = offers.filter((o) => !(o.mandatory && o.season !== this.g.season.n));
    this.g.metaDirty = true;
  }

  // ================================================================ Order-Prüfung
  /**
   * Vor einer Kauforder (exchange.place): Würde die Person damit 30 % erreichen, braucht es eine Bestätigung (o.ackOffer)
   * und genug freies Geld für das Pflichtangebot.
   */
  checkOrder(p, acc, s, side, qty, px, o = {}) {
    if (side !== 'buy' || s?.kind !== 'stock' || !this.on || this.cfg.mandatoryOffer === false || !(s.shares > 0)) return;
    const g = this.g, pid = g.ownerOf(acc);
    if (this.offerOf(pid, s.symbol) || g.corp?.offers.some((x) => x.target === s.symbol)) return;
    const cur = this.stake(pid, s.symbol).qty;
    let openBuys = 0;
    for (const a of this.accountsOf(pid)) for (const ord of s.book.openOrdersOf(a.id)) if (ord.side === 'buy') openBuys += ord.qty - ord.filled;
    const limit = (s.shares * OFFER_AT) / 100;
    if (cur >= limit || cur + openBuys + qty < limit) return;
    const corpAct = this.corpAction(s.symbol);
    if (corpAct) throw new Error(`Mit dieser Order erreichst du ${OFFER_AT} % an ${s.name}. Solange für ${s.symbol} ${corpAct} ist, kann kein Pflichtangebot starten – die Order ist erst nach dem Stichtag möglich (oder kaufe weniger als ${OFFER_AT} %).`);
    const mp = this.minPrice(pid, s.symbol);
    const price = Math.max(mp.price, px ?? 0);
    const cost = price * this.othersQty(pid, s.symbol);
    const main = g.players.get(pid);
    if (o.ackOffer !== true) {
      const e = new Error(`Mit dieser Order erreichst du ${OFFER_AT} % an ${s.name}. Dann musst du allen übrigen Aktionären ein Pflichtangebot zu mindestens ${fmt(price)} € je Aktie machen (geschätzt bis zu ${fmt(cost)} €, wird reserviert). Bitte bestätigen.`);
      e.needAck = 'offer';
      throw e;
    }
    const free = g.freeCash(main) - (acc === main ? qty * (px ?? s.last) : 0);
    if (cost > free + 1e-6) throw new Error(`Finanzierung fehlt: Für das Pflichtangebot müssen ${fmt(cost)} € frei verfügbar sein (nach dieser Order ${fmt(Math.max(0, free))} €).`);
  }

  /** angekündigte Kapitalmaßnahme der Aktie (Text) oder null: Abspaltung, Fusion, Aktiensplit */
  corpAction(sym) {
    const g = this.g;
    if (g.spinoff?.badge?.(sym)) return 'eine Abspaltung angekündigt';
    if (g.merger?.dealOf?.(sym)) return 'eine Fusion angekündigt';
    if (g.splits?.pendingOf?.(sym)) return 'ein Aktiensplit angekündigt';
    return null;
  }

  // ================================================================ Squeeze-out durch einen Spieler
  get squeezeOn() { return this.on && this.cfg.squeezeOutPlayer !== false; }

  /** abgeschlossenes eigenes Angebot merken (Grundlage für einen Squeeze-out) */
  noteOffer(p, sym, price, kind = 'mandatory') {
    if (!p || p.rival) return;
    p.bids ??= {};
    p.bids[sym] = { day: this.g.day, price: r2(price), kind, season: this.g.season.n };
    this.g.markDirty(p);
  }

  /** gültiges eigenes Angebot dieser Saison für die Aktie (oder null) */
  #bid(p, sym) {
    const b = p?.bids?.[sym];
    return b && b.season === this.g.season.n ? b : null;
  }

  /** Bestände der Person außerhalb des Hauptdepots (Battle-Depots, Clan-Fonds), long oder short */
  #sideQty(pid, sym) {
    let n = 0;
    for (const a of this.accountsOf(pid)) if (a.id !== pid) n += Math.abs(a.positions?.[sym]?.qty ?? 0);
    return n;
  }

  /**
   * Konditionen und Hinderungsgründe eines Squeeze-outs. Liefert null, wenn das Thema für die Person nicht ansteht
   * (kein eigenes Angebot in dieser Saison und unter der Schwelle), sonst
   * {ok, why, pct, needPct, price, ownPrice, qty, others, pay, credit, net, basis, fromDay, untilDay}.
   */
  squeezeQuote(pid, sym) {
    const g = this.g, cfg = this.cfg, p = g.players.get(pid), s = g.stocks.get(sym);
    if (!p || p.rival || s?.kind !== 'stock' || !(s.shares > 0) || s.delisted) return null;
    const qty = Math.max(0, p.positions?.[sym]?.qty ?? 0);
    const pct = (qty / s.shares) * 100;
    const needPct = cfg.squeezeOutPct ?? 90;
    const bid = this.#bid(p, sym);
    if (!bid && pct + 1e-9 < needPct) return null;
    const wait = Math.max(0, Math.round(cfg.squeezeOutWaitDays ?? 2));
    const fromDay = bid ? bid.day + wait : null, untilDay = bid ? bid.day + 2 * cfg.quarterDays : null;
    const avgDays = Math.max(0, Math.round(cfg.squeezeOutAvgDays ?? 0));
    const vw = this.vwap(sym, avgDays || null);
    const mp = this.maxPaid(pid, sym);
    const last = s.last;
    const price = Math.ceil(Math.max(bid?.price ?? 0, vw, mp, last) * 100) / 100;
    const ownPrice = Math.floor(Math.min(vw, last) * 100) / 100;
    const others = Math.max(0, s.shares - qty);
    const pay = others * price;                       // Abfindung der übrigen Aktionäre
    const credit = s.shares * ownPrice;               // ganzes Unternehmen zum fairen Kurs
    const net = credit - pay;                         // Gutschrift auf das Hauptdepot (Rest des Pakets)
    const leftDays = (g.season.endsAt - g.clock.now()) / (g.clock.turbo ? this.cfg.dayMs : DAY);   // Turbo: Saison in Handelstagen
    const guard = Math.max(0, cfg.squeezeOutSeasonGuardDays ?? 2);
    let why = null;
    if (!this.squeezeOn) why = 'Der Squeeze-out durch Spieler ist abgeschaltet.';
    else if (!bid) why = 'Ein Squeeze-out ist nur nach einem eigenen Angebot (Pflichtangebot) in dieser Saison möglich.';
    else if (pct + 1e-9 < needPct) why = `Dafür brauchst du mindestens ${pctTxt(needPct)} der Aktien im Hauptdepot (du hast ${pctTxt(pct)}).`;
    else if (g.day < fromDay) why = `Mindestfrist nach dem Angebot: frühestens ab Handelstag ${fromDay} (noch ${fromDay - g.day} Handelstag${fromDay - g.day === 1 ? '' : 'e'}).`;
    else if (g.day > untilDay) why = `Die Frist ist abgelaufen: Ein Squeeze-out ist bis zu zwei Quartale nach dem Angebot möglich (bis Handelstag ${untilDay}).`;
    else if (leftDays < guard) why = `In den letzten ${guard.toLocaleString('de-DE')} Tagen der Saison ist kein Squeeze-out mehr möglich.`;
    else if (g.corp?.offers?.some((o) => o.target === sym || o.bidder === sym)) why = `Für ${s.name} läuft gerade ein Angebot.`;
    else if (this.corpAction(sym)) why = `Für ${s.name} ist ${this.corpAction(sym)} – erst nach dem Stichtag möglich.`;
    else if (this.#sideQty(pid, sym)) why = `Squeeze-out nur aus dem Hauptdepot: Löse zuerst deine ${sym}-Position im Battle-Depot bzw. im Clan-Fonds auf.`;
    else if (!(ownPrice > 0)) why = 'Kein gültiger Kurs.';
    else if (!(net > 0)) why = `Zu teuer: Die Abfindung der übrigen Aktionäre (${fmt(pay)} €) übersteigt den Wert des Unternehmens zum fairen Kurs (${fmt(credit)} €).`;
    return {
      ok: !why, why, pct, needPct, price, ownPrice, qty, others, shares: s.shares, pay: r2(pay), credit: r2(credit), net: r2(net),
      basis: { offer: bid?.price ?? null, vwap: r2(vw), maxPaid: r2(mp), last: r2(last), avgDays: avgDays || this.#span(3) },
      fromDay, untilDay, day: g.day,
    };
  }

  /**
   * Squeeze-out ausführen (Hauptdepot der Person). Ohne ack: Fehler mit needAck='squeeze' und den Kosten im Text.
   * Liefert die Zusammenfassung des Rückzugs und die Buchung des Hauptaktionärs.
   */
  squeezeOut(p, sym, { ack = false } = {}) {
    const g = this.g, s = g.stocks.get(sym);
    if (!p || !s) throw new Error('Unbekannte Aktie');
    if (s.delisted) throw new Error(g.delist.error(s));
    const q = this.squeezeQuote(p.id, sym);
    if (!q) throw new Error(`Ein Squeeze-out ist nur nach einem eigenen Angebot und ab ${pctTxt(this.cfg.squeezeOutPct ?? 90)} der Aktien im Hauptdepot möglich.`);
    if (!q.ok) throw new Error(q.why);
    if (ack !== true) {
      const e = new Error(`Squeeze-out ${s.name}: Alle übrigen Aktionäre (${q.others.toLocaleString('de-DE')} Aktien) werden mit ${fmt(q.price)} € je Aktie abgefunden – das kostet dich ${fmt(q.pay)} €. Dafür bekommst du das ganze Unternehmen zu ${fmt(q.ownPrice)} € je Aktie gutgeschrieben (${fmt(q.credit)} €); netto ${q.net >= 0 ? '+' : '−'}${fmt(Math.abs(q.net))} €. Danach wird die Aktie von der Börse genommen. Bitte bestätigen.`);
      e.needAck = 'squeeze';
      throw e;
    }
    g.causes?.set(`Squeeze-out ${sym}`);
    // eigenes Paket: eine Abfindungsbuchung zum Nettopreis je Aktie (Gutschrift des Unternehmens minus Abfindung der anderen)
    const eff = q.net / q.qty;
    const ts = g.clock.now();
    const realized = applyFill(p, sym, -q.qty, eff, 0);
    p.trades -= 1;
    g.recordFill({ ts, owner: p.id, account: p.id, symbol: sym, side: 'sell', qty: q.qty, price: eff, fee: 0, realized, kind: 'delist' });
    delete p.bids?.[sym];
    g.markDirty(p);
    const why = `${p.name} hält ${pctTxt(q.pct)} der Aktien`;
    const r = g.delist.delist(s, { reason: 'squeeze', price: q.price, by: p.id, byName: p.name, why });
    g.notify(p.id, { kind: 'corporate', title: `Squeeze-out ${sym} vollzogen`, text: `${s.name} gehört jetzt ganz dir und wurde von der Börse genommen. Gutschrift ${fmt(q.credit)} € (${fmt(q.ownPrice)} € je Aktie), Abfindung der übrigen Aktionäre ${fmt(q.pay)} € (${fmt(q.price)} € je Aktie) – netto ${q.net >= 0 ? '+' : '−'}${fmt(Math.abs(q.net))} €, Ergebnis ${realized >= 0 ? '+' : '−'}${fmt(Math.abs(realized))} €.`, action: { symbol: sym } });
    g.log('corporate', `Squeeze-out ${sym} durch ${p.name}: ${fmt(q.price)} € je Aktie für ${q.others} Aktien`, { symbol: sym });
    g.achievements?.onEvent?.(p, 'squeezeOut', { symbol: sym, price: q.price, pct: q.pct, pay: q.pay });
    return { ...r, own: { qty: q.qty, price: r2(eff), realized: r2(realized), credit: q.credit, pay: q.pay, net: q.net } };
  }

  // ================================================================ Ansichten
  /** Aktionärsstruktur: Großaktionäre (ab 3 %), Spieler gesamt, Streubesitz */
  structure(s) {
    const g = this.g;
    const by = new Map();
    const add = (pid, q, fund) => {
      if (q <= 0) return;
      const e = by.get(pid) ?? by.set(pid, { qty: 0, fund: 0 }).get(pid);
      e.qty += q; if (fund) e.fund += q;
    };
    for (const p of g.players.values()) if (!p.banned) add(p.id, p.positions?.[s.symbol]?.qty ?? 0, false);
    for (const a of g.battleAccounts.values()) if (g.players.has(a.owner)) add(a.owner, a.positions?.[s.symbol]?.qty ?? 0, a.kind === 'fund');
    let players = 0;
    const major = [];
    for (const [pid, e] of by) {
      players += e.qty;
      const pct = (e.qty / s.shares) * 100;
      if (pct >= THRESHOLDS[0]) {
        const p = g.players.get(pid);
        major.push({ name: p.name, rival: !!p.rival, pct, qty: e.qty, fundPct: (e.fund / s.shares) * 100, level: levelOf(pct) });
      }
    }
    major.sort((a, b) => b.pct - a.pct);
    const majorPct = major.reduce((a, m) => a + m.pct, 0);
    const ctl = s.control && g.day <= s.control.untilDay ? { by: s.control.by, name: g.stocks.get(s.control.by)?.name ?? s.control.by } : null;
    return {
      shares: s.shares, major, majorPct, playersPct: (players / s.shares) * 100, freeFloat: Math.max(0, 100 - majorPct),
      thresholds: THRESHOLDS, offerAt: OFFER_AT, control: ctl,
    };
  }

  /** eigener Anteil (für Orderticket und Detailseite) */
  stakeView(pid, s) {
    if (!pid || s?.kind !== 'stock' || !(s.shares > 0)) return null;
    const st = this.stake(pid, s.symbol);
    const pct = (st.qty / s.shares) * 100;
    const next = THRESHOLDS.find((t) => t > pct + 1e-9) ?? null;
    return {
      qty: st.qty, pct, level: levelOf(pct), next, nextQty: next ? Math.max(0, Math.ceil((s.shares * next) / 100) - st.qty) : null,
      offerQty: Math.max(0, Math.ceil((s.shares * OFFER_AT) / 100) - st.qty), shares: s.shares,
      offer: !!this.offerOf(pid, s.symbol), enabled: this.on, mandatoryOn: this.cfg.mandatoryOffer !== false,
      squeeze: this.squeezeOn ? this.squeezeQuote(pid, s.symbol) : null,
    };
  }
}
