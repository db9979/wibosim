// Unternehmensereignisse: Kapitalerhöhung, Aktienrückkauf, Übernahmeangebot (mit Andienung durch Spieler)
// und Studienergebnisse (Pharma). Erwartete Ereignisse werden mit ihrer Wahrscheinlichkeit eingepreist –
// bei der Entscheidung bewegt sich der Kurs nur um die Überraschung.
import { SECTORS } from './world.js';
import { addPolicyEffect } from './fundamentals.js';
import { startInstitutional } from './bots.js';
import { applyFill } from './accounts.js';
import { rnd, clamp, fmt, uid, r2 } from './util.js';
import { pctTxt, drawAccept } from './delist.js';
import { acquirerScore, targetScore, bidderWhy, targetWhy, hostileChance, stratOf } from './npchooks.js';
import { hrand } from './npcproducts.js';

const AUTHORITY = 'Wettbewerbsamt Wiborien';
// Wertschöpfungsketten für Übernahmen (wer kauft wen bevorzugt)
const MIN_SIZE = 2;   // Bieter mindestens doppelt so groß (Börsenwert) wie das Ziel
export const ADJACENT = {
  auto: ['industry', 'tech'], industry: ['auto', 'energy', 'defense', 'materials'], energy: ['industry', 'utilities'], tech: ['tech', 'industry', 'telecom'], pharma: ['pharma', 'health'],
  banks: ['banks', 'realestate'], consumer: ['consumer', 'media'], defense: ['industry', 'tech'],
  realestate: ['realestate'], utilities: ['utilities', 'energy'], telecom: ['telecom', 'media'], logistics: ['logistics', 'consumer'], media: ['media'],
  materials: ['materials', 'energy'], health: ['health', 'pharma'],
};

export class Corporate {
  constructor(g, saved) {
    this.g = g;
    this.offers = saved?.offers ?? [];        // laufende Übernahmeangebote
    this.trials = saved?.trials ?? [];        // angekündigte Studienergebnisse
    this.history = saved?.history ?? [];
    this.lastTakeoverDay = saved?.lastTakeoverDay ?? 0;
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return { offers: this.offers, trials: this.trials, history: this.history.slice(0, 60), lastTakeoverDay: this.lastTakeoverDay }; }
  stocks() { return [...this.g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted); }

  /** Aufschlag auf den Fundamentalwert durch laufende Angebote/Studien (Erwartungswert) */
  adjust(s, v) {
    const o = this.offers.find((x) => x.target === s.symbol && !x.mandatory && !x.partial);   // Pflicht- und Teilangebote (holdings.js, firmleague.js) wirken nicht auf den Wert
    if (o) v = o.p * o.price + (1 - o.p) * v;
    const t = this.trials.find((x) => x.symbol === s.symbol);
    if (t) v *= t.p * (1 + t.up) + (1 - t.p) * (1 - t.down);
    const ctl = s.control;
    if (ctl && this.g.day <= ctl.untilDay) v = Math.max(v, ctl.floor);   // Abfindungsangebot für Minderheitsaktionäre
    return v;
  }

  #news(s, title, sentiment = 0, extra = {}) {
    const n = { id: `corp-${Date.now()}-${s.symbol}-${uid(2)}`, title, source: 'Unternehmensmeldung', real: false, sentiment, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol, ...(extra.affected ?? [])], ts: Date.now() };
    if (extra.mkt) { try { this.g.mktai?.corpEvent(extra.mkt.kind, { ...extra.mkt, title }, n); } catch (e) { console.warn('[märkte/ki] konzern', e.message); } }   // Pressemitteilung und Einordnung (mktai.js), nur Text
    this.g.addNews(n, false);
    this.g.log('corporate', title, { symbol: s.symbol });
    this.history.unshift({ ts: Date.now(), day: this.g.day, symbol: s.symbol, title });
    if (this.history.length > 60) this.history.pop();
    this.g.metaDirty = true;
    // Firmenchronik (chronicle.js): kurzer Titel, die volle Meldung als Text
    if (extra.kind) this.g.chronicle?.add?.(s.symbol, { kind: extra.kind, title: extra.short ?? title, text: extra.short ? title : '', data: extra.data });
    return n;
  }

  /** Vorbörse: neue Ereignisse und fällige Entscheidungen */
  newDay() {
    const g = this.g, q = this.cfg.quarterDays;
    for (const o of [...this.offers]) if (g.day >= o.endDay) this.#settleOffer(o);
    for (const t of [...this.trials]) if (g.day >= t.day) this.#trialResult(t);
    if (!this.cfg.corporateEvents) return;
    for (const s of this.stocks()) {
      if (s.firm) continue;   // Spielerfirmen: Kapitalmaßnahmen beschließt der Vorstand (firm.js), keine Zufallsereignisse
      if (this.offers.some((o) => o.target === s.symbol || o.bidder === s.symbol)) continue;
      const f = s.fund;
      const g0 = f.g ?? s.growth;
      // Kapitalerhöhung: wachstumsstarke, wenig profitable Firmen; Rückkauf: ausschüttungsstarke nach guten Zahlen
      const pCap = (g0 > 0.2 ? 0.15 : 0.03) / q;
      const lastSurprise = f.quarters.at(-1)?.surprise ?? 0;
      const pBuy = (lastSurprise > 0.03 && g0 < 0.15 ? 0.08 : 0.02) / q;   // ≈ 25 je Spieljahr (vorher ≈ 50, BALANCING.md Abschn. 14)
      if (Math.random() < pCap) this.capitalIncrease(s);
      else if (Math.random() < pBuy && (this.g.credit?.payoutCapacity(s) ?? 1) >= 0.02) this.buyback(s);
      if (s.sector === 'pharma' && !this.trials.some((t) => t.symbol === s.symbol) && Math.random() < 0.8 / q) this.announceTrial(s);
    }
    // Übernahme: höchstens eine gleichzeitig; gezogen werden nur Ziele mit passendem Bieter (im Mittel knapp eine je Saison)
    if (!this.offers.length && g.day - this.lastTakeoverDay > q / 2 && Math.random() < 1.2 / q) this.takeover();
  }

  capitalIncrease(s, k = rnd(0.06, 0.15)) {
    this.g.causes?.set('Kapitalerhöhung');
    const disc = rnd(0.05, 0.12);
    const d = 1 - disc;
    const dil = (1 + k * d) / (1 + k);                    // Verwässerung je Aktie
    const proceeds = s.shares * k * s.last * d;
    this.g.econ.revalue(() => {
      s.shares = Math.round(s.shares * (1 + k));
      s.fund.consensus = r2(s.fund.consensus * dil);
      this.g.credit?.onCapitalIncrease(s, proceeds);         // Erlös: Eigenkapital und Kasse steigen
    });
    this.g.econ.shiftFair(s, 1 - rnd(0.01, 0.03));         // Signalwirkung (vorübergehend)
    this.g.econ.bumpVol(s, 1.8);
    startInstitutional(s, 'sell', 0.8);
    const px = s.last * d;
    this.#news(s, `${s.name} beschließt Kapitalerhöhung: ${Math.round(k * 100)} % neue Aktien zu ${fmt(px)} € (Abschlag ${Math.round(disc * 100)} %)`, -0.4,
      { kind: 'capitalIncrease', short: `Kapitalerhöhung: ${Math.round(k * 100)} % neue Aktien zu ${fmt(px)} €`, data: { k: r2(k), price: r2(px) } });
    this.g.credit?.review(s, 'Kapitalerhöhung');
  }

  buyback(s, k = rnd(0.02, 0.05)) {
    k = Math.min(k, Math.max(0.005, this.g.credit?.payoutCapacity(s) ?? k));   // nur so viel, wie die Bilanz trägt
    this.g.causes?.set('Aktienrückkauf');
    const prem = 1.02;
    const acc = (1 - k * prem) / (1 - k);
    const cost = s.shares * k * s.last * prem;
    this.g.econ.revalue(() => {
      s.shares = Math.round(s.shares * (1 - k));
      s.fund.consensus = r2(s.fund.consensus * acc);
      this.g.credit?.onBuyback(s, cost);                     // Kasse (oder neue Schulden) gegen eigene Aktien
    });
    this.g.econ.shiftFair(s, 1 + rnd(0.005, 0.02));
    startInstitutional(s, 'buy', 1.2);
    this.#news(s, `${s.name} kündigt Aktienrückkauf über ${Math.round(k * 100)} % des Grundkapitals an`, 0.4,
      { kind: 'buyback', short: `Aktienrückkauf über ${Math.round(k * 100)} % des Grundkapitals`, data: { k: r2(k) } });
    this.g.credit?.review(s, 'Aktienrückkauf');
  }

  announceTrial(s) {
    const g = this.g;
    const days = Math.max(2, Math.round(this.cfg.quarterDays * rnd(0.3, 0.6)));
    const t = { id: uid(3), symbol: s.symbol, day: g.day + days, p: r2(rnd(0.45, 0.75)), up: r2(rnd(0.1, 0.2)), down: r2(rnd(0.08, 0.15)), drug: `${['WX', 'MD', 'ON'][Math.floor(Math.random() * 3)]}-${Math.floor(rnd(100, 999))}`, phase: 'III' };
    g.econ.revalue(() => this.trials.push(t));
    this.#news(s, `${s.name}: Ergebnisse der Phase-III-Studie zu ${t.drug} in ${days} Handelstagen erwartet (Erfolgschance laut Analysten ${Math.round(t.p * 100)} %)`, 0,
      { kind: 'trial', short: `Studie ${t.drug} angekündigt (Ergebnis in ${days} Handelstagen)` });
  }

  #trialResult(t) {
    const g = this.g, s = g.stocks.get(t.symbol);
    g.causes?.set(`Studienergebnis ${t.drug}`);
    const ok = Math.random() < t.p;
    g.econ.revalue(() => {
      this.trials = this.trials.filter((x) => x !== t);
      addPolicyEffect(s, ok ? t.up : -t.down, g.day, this.cfg.quarterDays, `studie-${t.drug}`);
    });
    g.econ.bumpVol(s, 3);
    this.#news(s, `${s.name}: Studie zu ${t.drug} ${ok ? 'erreicht den primären Endpunkt – Zulassungsantrag folgt' : 'verfehlt den primären Endpunkt'} (erwartet: ${Math.round(t.p * 100)} % Erfolgschance)`, ok ? 0.7 : -0.7,
      { kind: 'trial', short: `Studie ${t.drug} ${ok ? 'erfolgreich' : 'gescheitert'}` });
  }

  /** Mögliche Bieter für ein Ziel: deutlich größer, gleiche oder benachbarte Branche, nicht selbst gebunden oder frisch an der Börse */
  bidders(target) {
    const mcap = (s) => s.last * s.shares;
    return this.stocks().filter((b) => b !== target && this.#free(b, 'bidder') && mcap(b) >= mcap(target) * MIN_SIZE
      && (b.sector === target.sector || (ADJACENT[b.sector] ?? []).includes(target.sector)));
  }

  /** frei für eine Übernahme: nicht in einem laufenden Angebot, nicht kontrolliert, nicht im Handel ausgesetzt, kein frischer Börsengang */
  #free(s, role = 'target') {
    const g = this.g;
    if (s.kind !== 'stock' || s.allDay || s.delisted) return false;
    // Spielerfirmen (firmgov.js): nur als Ziel; der Vorstand empfiehlt, die Inhaber entscheiden (Admin-Schalter firmTakeovers)
    if (s.firm && (role !== 'target' || this.cfg.firmTakeovers === false || g.firm?.bySymbol?.(s.symbol)?.status !== 'listed')) return false;
    if (this.offers.some((o) => o.target === s.symbol || o.bidder === s.symbol)) return false;
    if (s.firm && g.firm?.league?.reserved?.(s.symbol)) return false;   // Vorkaufsvorsprung eines Mitspielers hat Vorrang (firmleague.js)
    if (g.merger?.dealOf?.(s.symbol) || g.spinoff?.badge?.(s.symbol)) return false;   // laufende Fusion oder Abspaltung
    if (s.control && g.day <= s.control.untilDay) return false;
    if (s.ipo && g.day - (s.ipo.day ?? 0) < this.cfg.quarterDays) return false;   // Haltefrist nach dem Börsengang
    return Number.isFinite(s.last) && s.last > 0 && s.shares > 0;
  }

  /**
   * Ziel aus der Lage: nur Aktien mit mindestens einem Bieter; bevorzugt kleinere und schwache Firmen (Übernahmeneigung
   * aus npcstrat.js bzw. Schwächezahl: schwache Quartale, günstige Bewertung, schwaches Rating, Niedergang).
   */
  #pickTarget() {
    const mcap = (s) => s.last * s.shares;
    const pool = this.stocks().filter((s) => this.#free(s)).map((s) => ({ s, n: this.bidders(s).length })).filter((x) => x.n > 0);
    if (!pool.length) return null;
    const med = pool.map((x) => mcap(x.s)).sort((a, b) => a - b)[Math.floor(pool.length / 2)];
    const w = pool.map(({ s, n }) => Math.sqrt(n) * clamp(med / mcap(s), 0.3, 3) * (0.1 + 3 * targetScore(s) ** 2));
    let r = Math.random() * w.reduce((a, x) => a + x, 0);
    for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i].s; }
    return pool[0].s;
  }

  /** Gewicht eines Bieters: gleiche Branche doppelt, Größe gedämpft, Stärke als Käufer (Bilanz, Rating, Zukaufstrategie) */
  bidderWeight(b, target) {
    const mcap = (s) => s.last * s.shares;
    return (b.sector === target.sector ? 2 : 1) * (mcap(b) / mcap(target)) ** 0.25 * acquirerScore(b);
  }

  /**
   * Ziel für einen vorgegebenen Käufer (Firmenmeldung aus echter Nachricht, npcrss.js): frei, kleiner, gleiche oder
   * benachbarte Branche, gewichtet nach Übernahmeneigung. u ∈ [0,1) (deterministischer Zufall des Aufrufers).
   */
  pickTargetFor(bidder, u = 0.5) {
    if (!bidder || !this.#free(bidder, 'bidder')) return null;
    const pool = this.stocks().filter((t) => t !== bidder && !t.firm && this.#free(t) && this.bidders(t).includes(bidder));
    if (!pool.length) return null;
    const w = pool.map((t) => 0.1 + targetScore(t));
    let r = u * w.reduce((a, x) => a + x, 0);
    for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i]; }
    return pool[pool.length - 1];
  }

  /** Übernahmeangebot: ein deutlich größeres Unternehmen bietet für ein kleineres aus derselben/benachbarter Branche */
  takeover(targetSym, bidderSym, opts = {}) {
    const g = this.g;
    const target = targetSym ? g.stocks.get(targetSym) : this.#pickTarget();
    if (!target) { if (targetSym) throw new Error('Unbekanntes Ziel'); return null; }
    if (target.kind !== 'stock') throw new Error('Übernahmeziel muss eine Aktie sein');
    if (target.delisted) throw new Error(this.g.delist.error(target));
    // Wer schon in einer Übernahme steckt (als Ziel oder Bieter) oder bereits kontrolliert wird, ist weder Ziel noch Bieter
    const busy = (s) => this.offers.some((o) => o.target === s.symbol || o.bidder === s.symbol) || (s.control && g.day <= s.control.untilDay) || !!g.merger?.dealOf?.(s.symbol) || !!g.spinoff?.badge?.(s.symbol);
    if (busy(target)) { if (targetSym) throw new Error(`${target.symbol} steckt bereits in einer Übernahme`); return null; }
    const mcap = (s) => s.last * s.shares;
    // Bieter aus der Lage: gleiche Branche bevorzugt, starke Bilanz und Zukaufstrategie (npchooks.acquirerScore)
    const cands = this.bidders(target);
    const cw = cands.map((b) => this.bidderWeight(b, target));
    let rr = Math.random() * cw.reduce((a, x) => a + x, 0);
    const picked = cands.find((_, i) => (rr -= cw[i]) <= 0) ?? cands[0];
    const bidder = bidderSym ? g.stocks.get(bidderSym) : picked;
    if (!bidder || bidder === target || bidder.kind !== 'stock' || bidder.delisted) { if (targetSym) throw new Error('Kein passender Bieter'); return null; }
    if (busy(bidder)) throw new Error(`${bidder.symbol} steckt bereits in einer Übernahme`);
    let premium = rnd(0.2, 0.4);
    const sameSector = bidder.sector === target.sector;
    let p = r2(clamp((sameSector ? 0.6 : 0.78) + rnd(-0.08, 0.08), 0.3, 0.9));
    // Feindlich oder freundlich (eigener Zufall, Math.random bleibt unberührt): Der Vorstand eines Ziels mit Wachstums-
    // oder Umbaukurs wehrt sich eher – höherer Aufschlag, geringere Erfolgschance; schwache Ziele begrüßen das Angebot.
    // Spielerfirmen: Der Vorstand empfiehlt über firmgov.js, hier keine Einordnung.
    const hostile = !target.firm && hrand('takeover', target.symbol, bidder.symbol, g.day) < hostileChance(target);
    if (!target.firm) { if (hostile) { premium += 0.05; p = r2(clamp(p - 0.12, 0.2, 0.9)); } else p = r2(clamp(p + 0.05, 0.3, 0.92)); }
    const price = r2(target.last * (1 + premium));
    const why = [`${bidder.name} ${bidderWhy(bidder)}`, targetWhy(target) ? `${target.name} ${targetWhy(target)}` : ''].filter(Boolean).join(', ');
    const days = Math.max(2, Math.round(this.cfg.quarterDays * 0.4));
    const o = { id: uid(3), target: target.symbol, bidder: bidder.symbol, price, premium, p, startDay: g.day, endDay: g.day + days, sameSector, tenders: {}, announcedAt: Date.now(), accept: drawAccept(premium),
      why, ...(target.firm ? {} : { hostile }), ...(opts.source ? { source: String(opts.source).slice(0, 12) } : {}) };
    g.econ.revalue(() => { this.offers.push(o); if (target.firm) g.firm?.onOffer?.(o); });
    // Bieter zahlt im Mittel zu viel – Kursabschlag je nach relativer Größe
    const overpay = premium * (mcap(target) / mcap(bidder)) * 0.5;
    g.econ.shiftFair(bidder, 1 - clamp(overpay, 0.01, 0.08));
    g.econ.bumpVol(target, 3); g.econ.bumpVol(bidder, 1.8);
    this.lastTakeoverDay = g.day;
    // Haltung des Vorstands vor der Begründung: kurz, damit sie nie abgeschnitten wird
    const stance = target.firm ? '' : hostile ? ` Der Vorstand lehnt ab${stratOf(target) === 'wachstum' ? ' (eigener Wachstumskurs)' : stratOf(target) === 'umbau' ? ' (laufender Umbau)' : ''} – ein feindliches Angebot.` : ' Der Vorstand begrüßt das Angebot.';
    const on = this.#news(target, `Übernahmeangebot: ${bidder.name} bietet ${fmt(price)} € je Aktie für ${target.name} (Aufschlag ${Math.round(premium * 100)} %).${stance} ${why ? `${why.charAt(0).toUpperCase()}${why.slice(1)}.` : ''} Annahmefrist ${days} Handelstage${sameSector ? `, Prüfung durch das ${AUTHORITY}` : ''}.`.replace(/\s+/g, ' '), 0.6,
      { affected: [bidder.symbol], kind: 'takeover', short: `${hostile ? 'Feindliches ' : ''}Übernahmeangebot von ${bidder.name}: ${fmt(price)} € je Aktie`, data: { bidder: bidder.symbol, price, ...(target.firm ? {} : { hostile }) },
        mkt: { kind: 'takeover', firma: target.name, partner: bidder.name, issuer: bidder.name, aufschlag: `${Math.round(premium * 100)} %`, sector: target.sector, symbol: target.symbol } });
    g.chronicle?.add?.(bidder.symbol, { kind: 'takeover', title: `Übernahmeangebot für ${target.name}: ${fmt(price)} € je Aktie`, data: { target: target.symbol, price } });
    // Mitteilungen der Firmen (firmpress.js): Bieter ausführlich, Zielgesellschaft ad hoc – nur Text
    const tf = { price, premiumPct: Math.round(premium * 100), days, mode: hostile && !target.firm ? 'feindliches Barangebot' : 'Barangebot' };
    g.firmPress?.release(bidder, { kind: 'takeover_offer', level: 'pm', newsId: on.id, facts: { role: 'bidder', partner: target.name, ...tf } });
    g.firmPress?.release(target, { kind: 'takeover_offer', level: 'adhoc', newsId: on.id, facts: { role: 'target', partner: bidder.name, ...tf } });
    for (const pl of g.players.values()) if ((pl.positions[target.symbol]?.qty ?? 0) > 0) g.notify(pl.id, { kind: 'corporate', title: `Übernahmeangebot für ${target.symbol}`, text: `${bidder.name} bietet ${fmt(price)} € je Aktie. Du kannst deine Aktien in der Unternehmensansicht andienen.`, action: { symbol: target.symbol } });
    return o;
  }

  /** Spieler dient Aktien aus dem Hauptdepot an (oder zieht die Andienung zurück: qty 0) */
  tender(p, symbol, qty) {
    const o = this.offers.find((x) => x.target === symbol);
    if (!o) throw new Error('Kein laufendes Übernahmeangebot für diese Aktie');
    const have = Math.max(0, (p.positions[symbol]?.qty ?? 0) - (this.g.ex.reserved(p).sellQty[symbol] ?? 0));   // ohne Stück in offenen Verkaufsorders
    qty = Math.floor(Number(qty));
    if (!(qty >= 0)) throw new Error('Ungültige Stückzahl');
    if (qty > have) throw new Error(`Du hältst nur ${have} Stück`);
    if (o.mandatory && o.bidder === p.id) throw new Error('Du bist selbst der Bieter dieses Pflichtangebots');
    if (qty === 0) delete o.tenders[p.id]; else o.tenders[p.id] = qty;
    this.g.metaDirty = true;
    return this.offerView(o, p.id);
  }

  #settleOffer(o) {
    const g = this.g;
    if (o.mandatory) return g.holdings.settle(o);   // Pflichtangebot eines Spielers (holdings.js)
    if (o.partial) {   // Teilangebot mit Vorkaufsvorsprung (firmleague.js): Zuteilung bis unter 30 %
      this.offers = this.offers.filter((x) => x !== o);
      try { g.firm?.league?.settlePartial?.(o); } catch (e) { console.warn('[firma/liga] teilangebot', e.message); }
      return;
    }
    g.causes?.set('Übernahmeangebot entschieden');
    const target = g.stocks.get(o.target), bidder = g.stocks.get(o.bidder);
    // Spielerfirma: Annahme nach Andienung der Gründergruppe und Empfehlung des Vorstands (firmgov.js)
    const fr = o.firm ? g.firm?.settleOffer?.(o) : o.firmBuy ? g.firm?.buySettle?.(o) : null;   // firmBuy: Zukauf einer Spielerfirma (firmbuy.js)
    const ok = fr ? fr.ok : Math.random() < o.p;
    const reason = fr ? fr.reason : ok ? '' : (o.sameSector && Math.random() < 0.6 ? `${AUTHORITY} untersagt den Zusammenschluss` : 'Mindestannahmeschwelle verfehlt');
    g.econ.revalue(() => {
      this.offers = this.offers.filter((x) => x !== o);
      if (ok && !o.firmBuy) {
        target.control = { by: o.bidder, floor: r2(o.price * 0.97), untilDay: g.day + this.cfg.quarterDays * 2 };
        g.credit?.onAcquisition(bidder, target, o.price);      // Kaufpreis überwiegend auf Kredit: Schulden des Käufers steigen
      }
    });
    g.econ.bumpVol(target, 2.5);
    let paid = 0, n = 0, tendered = 0;
    if (ok) {
      for (const [pid, q0] of Object.entries(o.tenders)) {
        const p = g.players.get(pid);
        const q = Math.min(q0, Math.max(0, p?.positions[o.target]?.qty ?? 0));
        if (!p || q <= 0) continue;
        const realized = applyFill(p, o.target, -q, o.price, 0);
        p.trades -= 1;                                  // Andienung zählt nicht als Trade
        g.recordFill({ ts: Date.now(), owner: p.id, account: p.id, symbol: o.target, side: 'sell', qty: q, price: o.price, fee: 0, realized, kind: 'tender' });
        g.markDirty(p);
        g.notify(p.id, { kind: 'corporate', title: `Andienung ${o.target} ausgeführt`, text: `${q} Stück zu ${fmt(o.price)} € (${fmt(q * o.price)} €) gutgeschrieben.` });
        paid += q * o.price; n++; tendered += q;
      }
    } else {
      g.econ.shiftFair(bidder, 1.02);                  // Bieter-Aktionäre atmen auf
      for (const pid of Object.keys(o.tenders)) g.notify(pid, { kind: 'corporate', title: `Übernahme ${o.target} gescheitert`, text: `${reason}. Deine Aktien bleiben im Depot.` });
    }
    const title = o.firmBuy ? (ok ? `Übernahme vollzogen: Die Spielerfirma ${bidder.name} übernimmt ${target.name} vollständig zu ${fmt(o.price)} € je Aktie – die Aktie wird vom Markt genommen, alle Aktionäre erhalten den Angebotspreis.` : `Übernahme gescheitert: ${reason} – ${bidder.name} zieht das Angebot für ${target.name} zurück.`) : ok
      ? `Übernahme vollzogen: ${bidder.name} kontrolliert ${target.name} (${fmt(o.price)} € je Aktie${n ? `, ${n} Spieler haben angedient (${fmt(paid)} €)` : ''}). Abfindungsangebot für Minderheitsaktionäre ${fmt(target.control.floor)} €.`
      : `Übernahme gescheitert: ${reason} – ${bidder.name} zieht das Angebot für ${target.name} zurück.`;
    const sn = this.#news(target, title, ok ? 0.2 : -0.6, { affected: [bidder.symbol], kind: 'takeover', short: ok ? `Übernahme durch ${bidder.name} vollzogen` : `Übernahme durch ${bidder.name} gescheitert` });
    // Mitteilungen der Firmen (firmpress.js): Spielerfirmen als Bieter schreiben selbst (release liefert dann null)
    g.firmPress?.release(bidder, { kind: ok ? 'takeover_done' : 'takeover_fail', level: ok ? 'pm' : 'adhoc', newsId: sn.id, facts: { role: 'bidder', partner: target.name, ...(ok ? { price: o.price } : { reason }) } });
    g.firmPress?.release(target, { kind: ok ? 'takeover_done' : 'takeover_fail', level: 'adhoc', newsId: sn.id, facts: { role: 'target', partner: bidder.name, ...(ok ? { price: o.price } : { reason }) } });
    if (o.firmBuy) { if (ok) g.firm?.buyDone?.(o); else g.chronicle?.add?.(bidder.symbol, { kind: 'takeover', title: `Übernahme von ${target.name} gescheitert`, text: reason }); return; }
    g.chronicle?.add?.(bidder.symbol, { kind: 'takeover', title: ok ? `Übernahme von ${target.name} vollzogen` : `Übernahme von ${target.name} gescheitert`, text: ok ? '' : reason });
    if (ok) g.credit?.review(bidder, `Übernahme von ${target.name}`);
    // Spielerfirma: Gründergruppe wird ausgezahlt, die Firma endet (die Aktie bleibt als gewöhnliche Aktie im Handel)
    const grp = ok && o.firm ? g.firm?.onTakeover?.(o) ?? 0 : 0;
    // Squeeze-out: Hält der Bieter danach fast alle Aktien, werden die übrigen Aktionäre zum Angebotspreis abgefunden
    if (ok && g.delist && this.cfg.delistTakeover && !target.delisted) {
      const stake = clamp(g.delist.takeoverStake(o, target, tendered) + grp * (1 - (o.accept ?? 0)), 0, 1);
      o.stake = stake;
      if (stake * 100 + 1e-9 >= (this.cfg.squeezeOutPct ?? 90)) {
        g.delist.delist(target, { reason: 'takeover', price: o.price, by: bidder.symbol, why: `${bidder.name} hält nach dem Angebot ${pctTxt(stake * 100)} der Aktien` });
      }
    }
  }

  /**
   * Laufende Angebote zurückziehen, an denen die Aktie beteiligt ist (als Ziel; als Bieter nur Firmenangebote) – etwa
   * nach einer Insolvenz mit Schuldenschnitt: Die Aktienzahl des Ziels verzwölffacht sich, der Angebotspreis je Aktie
   * hätte keine Grundlage mehr. Angediente Aktien bleiben im Depot. Liefert die Zahl zurückgezogener Angebote.
   */
  withdraw(sym, why) {
    const g = this.g;
    const hit = this.offers.filter((o) => o.target === sym || (!o.mandatory && o.bidder === sym));
    if (!hit.length) return 0;
    g.econ.revalue(() => { this.offers = this.offers.filter((o) => !hit.includes(o)); });
    for (const o of hit) {
      const t = g.stocks.get(o.target);
      const who = o.mandatory ? `Pflichtangebot von ${o.bidderName}` : `Übernahmeangebot von ${g.stocks.get(o.bidder)?.name ?? o.bidder}`;
      const title = `${who} für ${t?.name ?? o.target} entfällt: ${why}`;
      for (const pid of Object.keys(o.tenders ?? {})) g.notify(pid, { kind: 'corporate', title: `Angebot für ${o.target} entfällt`, text: `${why}. Deine Aktien bleiben im Depot.`, action: { symbol: o.target } });
      if (o.mandatory) { const bp = g.players.get(o.bidderAcc ?? o.bidder); if (bp && !bp.rival) g.notify(bp.id, { kind: 'corporate', title: `Pflichtangebot ${o.target} entfällt`, text: title, action: { symbol: o.target } }); }
      if (t) this.#news(t, title, -0.2, { affected: o.mandatory ? [] : [o.bidder], kind: o.mandatory ? 'mandatory' : 'takeover', short: `${o.mandatory ? 'Pflichtangebot' : 'Übernahmeangebot'} entfällt` });
      if (!o.mandatory && o.bidder !== o.target) g.chronicle?.add?.(o.bidder, { kind: 'takeover', title: `Angebot für ${t?.name ?? o.target} zurückgezogen`, text: why });
    }
    return hit.length;
  }

  /** Ereignis aus einem anderen Modul (Rating, Insolvenz) in die Unternehmenschronik aufnehmen */
  note(s, title, kind = null, short = null) {
    this.history.unshift({ ts: Date.now(), day: this.g.day, symbol: s.symbol, title });
    if (this.history.length > 60) this.history.pop();
    if (kind) this.g.chronicle?.add?.(s.symbol, { kind, title: short ?? title, text: short ? title : '' });
  }

  offerView(o, pid) {
    const t = this.g.stocks.get(o.target), b = this.g.stocks.get(o.bidder);
    return {
      mandatory: !!o.mandatory, basis: o.basis ?? null, mine: !!o.mandatory && o.bidder === pid, partial: !!o.partial, maxPct: o.partial ? o.maxPct ?? null : null,
      id: o.id, target: o.target, targetName: t.name, bidder: o.mandatory ? null : o.bidder, why: o.why ?? null, hostile: o.hostile ?? null, bidderName: o.mandatory ? o.bidderName : b.name, price: o.price, premium: o.premium,
      probability: o.p, endDay: o.endDay, daysLeft: o.endDay - this.g.day, authority: o.sameSector ? AUTHORITY : null,
      tenderedTotal: Object.values(o.tenders).reduce((a, x) => a + x, 0), myTender: pid ? o.tenders[pid] ?? 0 : undefined,
    };
  }

  /** Für die Unternehmensansicht */
  view(symbol, pid) {
    const s = this.g.stocks.get(symbol);
    const o = this.offers.find((x) => x.target === symbol || x.bidder === symbol);
    const t = this.trials.find((x) => x.symbol === symbol);
    return {
      offer: o ? { ...this.offerView(o, pid), role: o.target === symbol ? 'target' : 'bidder' } : null,
      trial: t ? { drug: t.drug, phase: t.phase, daysLeft: t.day - this.g.day, probability: t.p, up: t.up, down: t.down } : null,
      control: s.control && this.g.day <= s.control.untilDay ? { by: s.control.by, floor: s.control.floor, daysLeft: s.control.untilDay - this.g.day } : null,
      history: this.history.filter((h) => h.symbol === symbol).slice(0, 8),
    };
  }

  /** Kalendereinträge */
  calendarItems(at) {
    const g = this.g;
    const out = [];
    for (const o of this.offers) out.push({ ts: at(o.endDay - g.day), dayIn: o.endDay - g.day, kind: 'corporate', symbol: o.target, title: `Ende der Annahmefrist: ${o.mandatory ? `Pflichtangebot ${o.bidderName}` : g.stocks.get(o.bidder).name} → ${g.stocks.get(o.target).name}`, detail: `${fmt(o.price)} € je Aktie${o.mandatory ? '' : `, Erfolgschance ${Math.round(o.p * 100)} %`}` });
    for (const t of this.trials) out.push({ ts: at(t.day - g.day), dayIn: t.day - g.day, kind: 'corporate', symbol: t.symbol, title: `Studienergebnis ${t.drug} (${g.stocks.get(t.symbol).name})`, detail: `Erfolgschance ${Math.round(t.p * 100)} %` });
    return out;
  }

  /** Spieler gelöscht/gesperrt: Andienungen entfernen */
  dropPlayer(pid) { for (const o of this.offers) delete o.tenders[pid]; }
  sectorName(s) { return SECTORS[s.sector]?.name ?? s.sector; }
}
