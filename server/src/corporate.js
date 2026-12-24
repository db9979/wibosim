// Unternehmensereignisse: Kapitalerhöhung, Aktienrückkauf, Übernahmeangebot (mit Andienung durch Spieler)
// und Studienergebnisse (Pharma). Erwartete Ereignisse werden mit ihrer Wahrscheinlichkeit eingepreist –
// bei der Entscheidung bewegt sich der Kurs nur um die Überraschung.
//
// Bieterkampf (BALANCING.md Abschnitt 50): Während eines Übernahmeangebots für eine NPC-Firma kann ein zweiter, finanzstarker
// Bieter aus derselben oder einer benachbarten Branche ein höheres Gegenangebot abgeben (o.rival) – bei einem feindlichen
// Angebot als „weißer Ritter“, den der Vorstand begrüßt. Der erste Bieter darf einmal nachbessern. Spieler dienen bei
// Bieter A oder Bieter B an (nie bei beiden) oder halten. Entschieden wird zum Fristende: Das höhere Angebot hat Vorrang
// und gelingt mit seiner Erfolgschance; scheitert es, kann das andere noch (mit halber Chance) zum Zug kommen. Der Kurs
// des Ziels läuft auf den nach Erfolgschancen gewichteten Angebotswert zu (adjust, warOdds). Zufall nur aus Hashes.
import { SECTORS } from './world.js';
import { addPolicyEffect } from './fundamentals.js';
import { startInstitutional } from './bots.js';
import { applyFill } from './accounts.js';
import { rnd, clamp, fmt, uid, r2, r4, plural } from './util.js';
import { pctTxt, drawAccept } from './delist.js';
import { acquirerScore, targetScore, targetSize, bidderWhy, targetWhy, hostileChance, stratOf } from './npchooks.js';
import { hrand } from './npcproducts.js';

const AUTHORITY = 'Wettbewerbsamt Wiborien';
const numCfg = (cfg, k, d, lo, hi) => { const v = Number(cfg?.[k]); return clamp(Number.isFinite(v) ? v : d, lo, hi); };

/**
 * Ausgang eines Bieterkampfs (rein): Wahrscheinlichkeiten, dass Bieter A (o) bzw. Bieter B (o.rival) die Übernahme
 * vollzieht. Das höhere Angebot (bei Gleichstand der weiße Ritter) gelingt mit seiner Erfolgschance; scheitert es, kommt
 * das andere mit halber Chance zum Zug. Ohne Gegenangebot: {a: o.p, b: 0}.
 */
export function warOdds(o) {
  const r = o?.rival;
  if (!r) return { a: o?.p ?? 0, b: 0, lead: 'a' };
  const leadB = r.price > o.price + 1e-9 || (Math.abs(r.price - o.price) <= 1e-9 && !!r.knight);
  const pL = clamp(leadB ? r.p : o.p, 0, 1), pO = clamp(leadB ? o.p : r.p, 0, 1);
  const other = (1 - pL) * pO * 0.5;
  return leadB ? { a: r2(other), b: r2(pL), lead: 'b' } : { a: r2(pL), b: r2(other), lead: 'a' };
}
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
    this.war = { gegenangebote: 0, nachbesserungen: 0, siegA: 0, siegB: 0, ohne: 0, ...(saved?.war ?? {}) };   // Bieterkampf (Zähler)
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return { offers: this.offers, trials: this.trials, history: this.history.slice(0, 60), lastTakeoverDay: this.lastTakeoverDay, war: this.war }; }
  /** Aktie an einem laufenden Angebot beteiligt: als Ziel, Bieter oder Gegenbieter (Bieterkampf) */
  inDeal(sym) { return this.offers.some((o) => o.target === sym || o.bidder === sym || o.rival?.bidder === sym); }
  /** angediente Stück eines Kontos (bei Bieter A und B zusammen) – im Orderbuch gesperrt */
  tenderedOf(o, pid) { return (o?.tenders?.[pid] ?? 0) + (o?.rival?.tenders?.[pid] ?? 0); }
  stocks() { return [...this.g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted); }

  /** Aufschlag auf den Fundamentalwert durch laufende Angebote/Studien (Erwartungswert) */
  adjust(s, v) {
    const o = this.offers.find((x) => x.target === s.symbol && !x.mandatory && !x.partial);   // Pflicht- und Teilangebote (holdings.js, firmleague.js) wirken nicht auf den Wert
    if (o?.rival) { const w = warOdds(o); v = w.a * o.price + w.b * o.rival.price + (1 - w.a - w.b) * v; }   // Bieterkampf: gewichteter Angebotswert
    else if (o) v = o.p * o.price + (1 - o.p) * v;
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
    for (const o of [...this.offers]) { try { this.#warStep(o); } catch (e) { console.warn('[bieterkampf]', e.message); } }
    for (const t of [...this.trials]) if (g.day >= t.day) this.#trialResult(t);
    if (!this.cfg.corporateEvents) return;
    for (const s of this.stocks()) {
      if (s.firm) continue;   // Spielerfirmen: Kapitalmaßnahmen beschließt der Vorstand (firm.js), keine Zufallsereignisse
      if (this.inDeal(s.symbol)) continue;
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
    // Verkaufsprozess nach einer erfolgreichen Aktionärskampagne (playeractivist.js): Bieter werden gezielt gesucht
    // (ohne Math.random; bescheidener Aufschlag)
    for (const sym of g.pAct?.saleTargets?.() ?? []) {
      const s = g.stocks.get(sym);
      if (!s || !this.#free(s) || !this.bidders(s).length || hrand('verkauf', sym, g.day) >= 3 / q) continue;
      try { if (this.takeover(sym, null, { premium: [0.1, 0.2], source: 'verkauf' })) g.pAct?.onSaleOffer?.(sym); } catch (e) { console.warn('[verkaufsprozess]', e.message); }
      break;
    }
  }

  capitalIncrease(s, k = rnd(0.06, 0.15)) {
    this.g.causes?.set('Kapitalerhöhung');
    const disc = rnd(0.05, 0.12);
    const d = 1 - disc;
    const dil = (1 + k * d) / (1 + k);                    // Verwässerung je Aktie
    const proceeds = s.shares * k * s.last * d;
    this.g.econ.revalue(() => {
      s.shares = Math.round(s.shares * (1 + k));
      s.fund.consensus = r4(s.fund.consensus * dil);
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
      s.fund.consensus = r4(s.fund.consensus * acc);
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
    if (this.inDeal(s.symbol) || s.fund?.ds) return false;   // ds: Zahlungsschwierigkeiten (npcdistress.js)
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
    const w = pool.map(({ s, n }) => Math.sqrt(n) * clamp(med / targetSize(s), 0.3, 3) * (0.1 + 3 * targetScore(s) ** 2));   // Spielerfirmen nach Unternehmenswert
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
    const busy = (s) => this.inDeal(s.symbol) || (s.control && g.day <= s.control.untilDay) || !!g.merger?.dealOf?.(s.symbol) || !!g.spinoff?.badge?.(s.symbol);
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
    let premium = Array.isArray(opts.premium) ? rnd(opts.premium[0], opts.premium[1]) : rnd(0.2, 0.4);   // Verkaufsprozess: bescheidener Aufschlag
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

  /**
   * Spieler dient Aktien aus dem Hauptdepot an (oder zieht die Andienung zurück: qty 0). side 'b' = beim Gegenbieter
   * (Bieterkampf); eine Andienung bei einem Bieter hebt die beim anderen auf (dieselben Aktien nie doppelt).
   */
  tender(p, symbol, qty, side = 'a') {
    const o = this.offers.find((x) => x.target === symbol);
    if (!o) throw new Error('Kein laufendes Übernahmeangebot für diese Aktie');
    const isB = side === 'b';
    if (isB && !o.rival) throw new Error('Für diese Aktie liegt kein Gegenangebot vor');
    const have = Math.max(0, (p.positions[symbol]?.qty ?? 0) - (this.g.ex.reserved(p).sellQty[symbol] ?? 0));   // ohne Stück in offenen Verkaufsorders
    qty = Math.floor(Number(qty));
    if (!(qty >= 0)) throw new Error('Ungültige Stückzahl');
    if (qty > have) throw new Error(`Du hältst nur ${have} Stück`);
    if (o.mandatory && o.bidder === p.id) throw new Error('Du bist selbst der Bieter dieses Pflichtangebots');
    const book = isB ? o.rival.tenders : o.tenders, other = isB ? o.tenders : o.rival?.tenders;
    if (qty === 0) delete book[p.id]; else { book[p.id] = qty; if (other) delete other[p.id]; }
    this.g.metaDirty = true;
    return this.offerView(o, p.id);
  }

  // ---------------------------------------------------------------- Bieterkampf
  /** täglich: Gegenbieter auslosen (einmal je Angebot), Nachbesserung des ersten Bieters, Gegenbieter fällt weg */
  #warStep(o) {
    const g = this.g, cfg = this.cfg;
    if (o.mandatory || o.partial || o.firmBuy || o.firm || !this.offers.includes(o)) return;
    if (o.rival) {
      const b = g.stocks.get(o.rival.bidder);
      if (!b || b.delisted) { this.dropRival(o, `${b?.name ?? o.rival.bidder} ist nicht mehr börsennotiert`); return; }
      if (!o.rival.raiseDone && g.day >= (o.rival.raiseDay ?? 0)) {
        o.rival.raiseDone = true;
        const a = g.stocks.get(o.bidder);
        const k = numCfg(cfg, 'bidWarRaiseChance', 50, 0, 100) / 100 * clamp(0.6 + 0.2 * acquirerScore(a), 0.5, 1.4);
        if (a && o.rival.price >= o.price && hrand('bidwar-raise', o.id, o.rival.bidder) < k) this.raise(o);
        else this.#warPass(o);
        g.metaDirty = true;
      }
      return;
    }
    if (cfg.bidWar === false || o.warRolled || g.day <= o.startDay || o.endDay - g.day < 1) return;
    o.warRolled = true;
    const t = g.stocks.get(o.target);
    if (!t || t.firm) return;
    const k = (o.hostile === true ? numCfg(cfg, 'bidWarHostileK', 2, 0, 5) : 1) * (o.source === 'verkauf' ? 2 : 1);
    if (hrand('bidwar', o.id, o.target, o.bidder) >= numCfg(cfg, 'bidWarChance', 12, 0, 100) / 100 * k) return;
    this.counterBid(o);
  }

  /** Kandidaten für ein Gegenangebot: frei, deutlich größer, gleiche oder benachbarte Branche, finanzstark */
  rivalCands(o) {
    const t = this.g.stocks.get(o?.target);
    if (!t) return [];
    return this.bidders(t).filter((b) => b.symbol !== o.bidder && !b.firm && acquirerScore(b) >= 0.6);
  }

  /** Gegenangebot abgeben (Takt, Admin, Tests). Liefert o.rival oder null */
  counterBid(o, bidderSym = null) {
    const g = this.g, cfg = this.cfg;
    if (!o || o.rival || o.mandatory || o.partial || o.firmBuy || o.firm || !this.offers.includes(o)) return null;
    const t = g.stocks.get(o.target), a = g.stocks.get(o.bidder);
    if (!t || !a || t.firm) return null;
    const cands = this.rivalCands(o);
    let b = bidderSym ? cands.find((x) => x.symbol === bidderSym) ?? null : null;
    if (!bidderSym && cands.length) {
      const w = cands.map((x) => this.bidderWeight(x, t));
      let u = hrand('bidwar-pick', o.id) * w.reduce((s, x) => s + x, 0);
      b = cands.find((_, i) => (u -= w[i]) <= 0) ?? cands[0];
    }
    if (!b) return null;
    const lo = numCfg(cfg, 'bidWarStepMin', 5, 1, 50), hi = Math.max(lo, numCfg(cfg, 'bidWarStepMax', 12, 1, 60));
    const step = (lo + (hi - lo) * hrand('bidwar-step', o.id, b.symbol)) / 100;
    const base = o.price / (1 + (o.premium ?? 0.3));
    const price = r2(o.price * (1 + step));
    const premium = r2(price / base - 1);
    const sameSector = b.sector === t.sector;
    const knight = o.hostile === true;   // feindliches Angebot: der Vorstand begrüßt den weißen Ritter
    const p = r2(clamp((sameSector ? 0.6 : 0.78) + (hrand('bidwar-p', o.id, b.symbol) - 0.5) * 0.16 + (knight ? 0.05 : 0), 0.3, 0.92));
    const ext = Math.round(numCfg(cfg, 'bidWarExtendDays', 5, 0, 30));
    const accept = Math.round(clamp(0.62 + 0.8 * premium + (hrand('bidwar-acc', o.id) - 0.5) * 0.24, 0.3, 0.99) * 1000) / 1000;
    g.econ.revalue(() => {
      o.rival = { bidder: b.symbol, price, premium, p, knight, sameSector, tenders: {}, day: g.day, raiseDay: g.day + Math.max(1, Math.round(ext / 2)), accept, why: `${b.name} ${bidderWhy(b)}` };
      o.endDay = Math.max(o.endDay, g.day + ext);
    });
    const mcap = (s) => s.last * s.shares;
    g.econ.shiftFair(b, 1 - clamp(premium * (mcap(t) / mcap(b)) * 0.5, 0.01, 0.08));
    g.econ.bumpVol(t, 2.5); g.econ.bumpVol(b, 1.6);
    this.war.gegenangebote++;
    const days = o.endDay - g.day;
    const title = `Gegenangebot: ${b.name} bietet ${fmt(price)} € je Aktie für ${t.name} – ${Math.round(step * 100)} % mehr als ${a.name} (${fmt(o.price)} €). ${knight ? `Der Vorstand begrüßt ${b.name} als weißen Ritter.` : 'Es beginnt ein Bieterkampf um die Kontrolle.'} Annahmefrist verlängert: noch ${days} ${plural(days, 'Handelstag', 'Handelstage')}.`;
    const n = this.#news(t, title, 0.5, { affected: [a.symbol, b.symbol], kind: 'takeover', short: `Gegenangebot von ${b.name}: ${fmt(price)} € je Aktie`, data: { bidder: b.symbol, price, rival: true } });
    g.chronicle?.add?.(b.symbol, { kind: 'takeover', title: `Gegenangebot für ${t.name}: ${fmt(price)} € je Aktie`, data: { target: t.symbol, price } });
    const tf = { price, premiumPct: Math.round(premium * 100), days, mode: knight ? 'Barangebot als weißer Ritter' : 'konkurrierendes Barangebot' };
    g.firmPress?.release(b, { kind: 'takeover_offer', level: 'pm', newsId: n.id, facts: { role: 'bidder', partner: t.name, ...tf } });
    g.firmPress?.release(t, { kind: 'bid_war', level: 'adhoc', newsId: n.id, facts: { headline: knight ? `Vorstand begrüßt das Angebot von ${b.name}` : `Konkurrierendes Angebot von ${b.name}`, summary: `${b.name} bietet ${fmt(price)} € je Aktie und damit mehr als ${a.name} mit ${fmt(o.price)} €. ${knight ? `Der Vorstand empfiehlt, das Angebot von ${a.name} nicht anzunehmen.` : 'Der Vorstand prüft beide Angebote.'}`, partner: b.name, price } });
    this.#tellHolders(o, `Bieterkampf um ${t.symbol}`, `${b.name} bietet ${fmt(price)} € je Aktie (${a.name}: ${fmt(o.price)} €). Du kannst bei einem der beiden Bieter andienen oder halten – Frist noch ${days} ${plural(days, 'Handelstag', 'Handelstage')}.`);
    return o.rival;
  }

  /** Nachbesserung des ersten Bieters (einmal): überbietet das Gegenangebot um 2 bis 6 % */
  raise(o) {
    const g = this.g;
    if (!o?.rival || o.raised) return false;
    const t = g.stocks.get(o.target), a = g.stocks.get(o.bidder), b = g.stocks.get(o.rival.bidder);
    if (!t || !a || !b) return false;
    const from = o.price;
    const price = r2(o.rival.price * (1 + 0.02 + 0.04 * hrand('bidwar-raise-step', o.id)));
    const base = from / (1 + (o.premium ?? 0.3));
    g.econ.revalue(() => {
      o.raised = { from, day: g.day };
      o.price = price;
      o.premium = r2(price / base - 1);
      o.rival.raiseDone = true;
      o.endDay = Math.max(o.endDay, g.day + 2);
    });
    g.econ.shiftFair(a, 0.99);
    this.war.nachbesserungen++;
    const title = `Bieterkampf um ${t.name}: ${a.name} erhöht auf ${fmt(price)} € je Aktie (bisher ${fmt(from)} €) und überbietet ${b.name} (${fmt(o.rival.price)} €)`;
    const n = this.#news(t, title, 0.4, { affected: [a.symbol, b.symbol], kind: 'takeover', short: `${a.name} bessert nach: ${fmt(price)} € je Aktie`, data: { bidder: a.symbol, price, raised: true } });
    g.firmPress?.release(a, { kind: 'bid_raise', level: 'adhoc', newsId: n.id, facts: { headline: `Angebot für ${t.name} erhöht`, summary: `${a.name} erhöht das Angebot für ${t.name} auf ${fmt(price)} € je Aktie (bisher ${fmt(from)} €). Das Angebot ist endgültig.`, partner: t.name, price } });
    g.chronicle?.add?.(a.symbol, { kind: 'takeover', title: `Angebot für ${t.name} erhöht: ${fmt(price)} € je Aktie` });
    this.#tellHolders(o, `${t.symbol}: ${a.name} bessert nach`, `${a.name} bietet jetzt ${fmt(price)} € je Aktie, ${b.name} ${fmt(o.rival.price)} €. Deine Andienung kannst du bis zum Fristende umstellen.`);
    return true;
  }

  /** Gegenbieter fällt weg (Rückzug von der Börse, Insolvenz): seine Andienungen verfallen, Bieter A bleibt */
  dropRival(o, why) {
    const g = this.g;
    if (!o?.rival) return false;
    const r = o.rival, t = g.stocks.get(o.target);
    g.econ.revalue(() => { o.rival = null; o.rivalGone = { bidder: r.bidder, price: r.price, day: g.day, why }; });
    for (const pid of Object.keys(r.tenders ?? {})) g.notify(pid, { kind: 'corporate', title: `Gegenangebot für ${o.target} entfällt`, text: `${why}. Deine Andienung beim Gegenbieter ist aufgehoben – das Angebot von ${g.stocks.get(o.bidder)?.name ?? o.bidder} läuft weiter.`, action: { symbol: o.target } });
    if (t) this.#news(t, `Gegenangebot für ${t.name} entfällt: ${why}`, -0.2, { kind: 'takeover', short: 'Gegenangebot entfällt' });
    return true;
  }

  #warPass(o) {
    const g = this.g, t = g.stocks.get(o.target), a = g.stocks.get(o.bidder), b = g.stocks.get(o.rival?.bidder);
    if (!t || !a || !b) return;
    g.chronicle?.add?.(t.symbol, { kind: 'takeover', title: `Bieterkampf: ${a.name} bessert nicht nach`, text: `${b.name} bleibt mit ${fmt(o.rival.price)} € je Aktie vorn.` });
    this.#tellHolders(o, `${t.symbol}: ${a.name} bessert nicht nach`, `${b.name} bleibt mit ${fmt(o.rival.price)} € je Aktie vorn (${a.name}: ${fmt(o.price)} €).`);
  }
  #tellHolders(o, title, text) {
    const g = this.g;
    const seen = new Set([...Object.keys(o.tenders ?? {}), ...Object.keys(o.rival?.tenders ?? {})]);
    for (const pl of g.players.values()) {
      if (pl.rival || pl.banned || !((pl.positions?.[o.target]?.qty ?? 0) > 0 || seen.has(pl.id))) continue;
      try { g.notify(pl.id, { kind: 'corporate', title, text, action: { symbol: o.target } }); } catch { /* egal */ }
    }
  }

  /** Fristende eines Bieterkampfs: Sieger bestimmen; gewinnt B, übernimmt das Angebot dessen Daten (dann normaler Abschluss) */
  #warSettle(o) {
    const g = this.g;
    const r = o.rival, w = warOdds(o);
    const t = g.stocks.get(o.target), a = g.stocks.get(o.bidder), b = g.stocks.get(r.bidder);
    const u = hrand('bidwar-settle', o.id, g.day);
    const win = u < w.a ? 'a' : u < w.a + w.b ? 'b' : null;
    const loserTenders = win === 'b' ? o.tenders : r.tenders;
    const loser = win === 'b' ? a : b, winner = win === 'b' ? b : win === 'a' ? a : null;
    o.war = { a: o.bidder, aPrice: o.price, b: r.bidder, bPrice: r.price, knight: !!r.knight, raised: !!o.raised, win, oddsA: w.a, oddsB: w.b };
    const asB = { bidder: r.bidder, price: r.price, premium: r.premium, p: r.p, sameSector: r.sameSector, accept: r.accept, hostile: false, why: r.why ?? o.why };
    if (win === 'b') Object.assign(o, asB, { tenders: r.tenders });
    else if (!win && w.lead === 'b') Object.assign(o, asB, { tenders: { ...o.tenders, ...r.tenders } });
    else if (!win) o.tenders = { ...r.tenders, ...o.tenders };
    o.rival = null;
    o.warOk = !!win;
    if (!win) o.warReason = o.sameSector && hrand('bidwar-why', o.id) < 0.6 ? `${AUTHORITY} untersagt den Zusammenschluss` : 'Mindestannahmeschwelle verfehlt';
    this.war[win === 'a' ? 'siegA' : win === 'b' ? 'siegB' : 'ohne']++;
    if (winner && loser) {
      g.econ.shiftFair(loser, 1.015);   // Aktionäre des unterlegenen Bieters atmen auf
      for (const pid of Object.keys(loserTenders ?? {})) g.notify(pid, { kind: 'corporate', title: `Bieterkampf um ${o.target} entschieden`, text: `${winner.name} setzt sich durch – deine Andienung bei ${loser.name} verfällt, die Aktien bleiben im Depot.`, action: { symbol: o.target } });
      if (t) this.#news(t, `Bieterkampf entschieden: ${winner.name} setzt sich mit ${fmt(o.price)} € je Aktie gegen ${loser.name} durch`, 0.2, { affected: [a?.symbol, b?.symbol].filter(Boolean), kind: 'takeover', short: `Bieterkampf: ${winner.name} setzt sich durch` });
      g.chronicle?.add?.(loser.symbol, { kind: 'takeover', title: `Bieterkampf um ${t?.name ?? o.target} verloren`, text: `${winner.name} hat sich durchgesetzt.` });
    }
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
    if (o.rival) this.#warSettle(o);   // Bieterkampf: der Sieger übernimmt das Angebot
    const target = g.stocks.get(o.target), bidder = g.stocks.get(o.bidder);
    // Spielerfirma: Annahme nach Andienung der Gründergruppe und Empfehlung des Vorstands (firmgov.js)
    const fr = o.firm ? g.firm?.settleOffer?.(o) : o.firmBuy ? g.firm?.buySettle?.(o) : null;   // firmBuy: Zukauf einer Spielerfirma (firmbuy.js)
    const war = typeof o.warOk === 'boolean';
    const ok = fr ? fr.ok : war ? o.warOk : Math.random() < o.p;
    const reason = fr ? fr.reason : ok ? '' : war ? o.warReason : (o.sameSector && Math.random() < 0.6 ? `${AUTHORITY} untersagt den Zusammenschluss` : 'Mindestannahmeschwelle verfehlt');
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
        const res = `${realized >= 0 ? '+' : '−'}${fmt(Math.abs(realized))} €`;
        g.notify(p.id, { kind: 'corporate', title: `Andienung ${o.target} ausgeführt`, text: `Die Übernahme durch ${bidder.name} ist vollzogen: ${q} Stück zu ${fmt(o.price)} € (${fmt(q * o.price)} €) gutgeschrieben, dein Ergebnis ${res}.${q < q0 ? ` ${q0 - q} der angedienten Aktien hattest du nicht mehr im Depot.` : ''}`,
          facts: [['Verkauft', `${q} Stück zu ${fmt(o.price)} €`], ['Gutschrift', `${fmt(q * o.price)} €`, 'pos'], ['Dein Ergebnis', res, realized > 0 ? 'pos' : realized < 0 ? 'neg' : null], ['Käufer', bidder.name]],
          action: { symbol: o.target } });
        paid += q * o.price; n++; tendered += q;
      }
    } else {
      g.econ.shiftFair(bidder, 1.02);                  // Bieter-Aktionäre atmen auf
      for (const [pid, q0] of Object.entries(o.tenders)) g.notify(pid, { kind: 'corporate', title: `Übernahme ${o.target} gescheitert`, text: `${reason}: ${bidder.name} zieht das Angebot über ${fmt(o.price)} € je Aktie zurück. Deine ${q0} angedienten Aktien bleiben im Depot; der Angebotsaufschlag fällt aus der Bewertung, der Kurs schwankt vorerst stärker.`,
        facts: [['Grund', reason, 'neg'], ['Angebot war', `${fmt(o.price)} € je Aktie`], ['Kurs jetzt', `${fmt(target.last)} €`], ['Deine Aktien', `${q0} Stück bleiben im Depot`]],
        action: { symbol: o.target } });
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
    let dropped = 0;
    for (const o of this.offers) if (o.rival?.bidder === sym && o.target !== sym && this.dropRival(o, why)) dropped++;   // Gegenbieter fällt weg
    const hit = this.offers.filter((o) => o.target === sym || (!o.mandatory && o.bidder === sym));
    if (!hit.length) return dropped;
    g.econ.revalue(() => { this.offers = this.offers.filter((o) => !hit.includes(o)); });
    for (const o of hit) {
      const t = g.stocks.get(o.target);
      const who = o.mandatory ? `Pflichtangebot von ${o.bidderName}` : `Übernahmeangebot von ${g.stocks.get(o.bidder)?.name ?? o.bidder}`;
      const title = `${who} für ${t?.name ?? o.target} entfällt: ${why}`;
      for (const pid of new Set([...Object.keys(o.tenders ?? {}), ...Object.keys(o.rival?.tenders ?? {})])) g.notify(pid, { kind: 'corporate', title: `Angebot für ${o.target} entfällt`, text: `${why}. Deine Aktien bleiben im Depot.`, action: { symbol: o.target } });
      if (o.mandatory) { const bp = g.players.get(o.bidderAcc ?? o.bidder); if (bp && !bp.rival) g.notify(bp.id, { kind: 'corporate', title: `Pflichtangebot ${o.target} entfällt`, text: title, action: { symbol: o.target } }); }
      if (t) this.#news(t, title, -0.2, { affected: o.mandatory ? [] : [o.bidder], kind: o.mandatory ? 'mandatory' : 'takeover', short: `${o.mandatory ? 'Pflichtangebot' : 'Übernahmeangebot'} entfällt` });
      if (!o.mandatory && o.bidder !== o.target) g.chronicle?.add?.(o.bidder, { kind: 'takeover', title: `Angebot für ${t?.name ?? o.target} zurückgezogen`, text: why });
    }
    return hit.length + dropped;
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
      ...(o.raised ? { raisedFrom: o.raised.from, raisedDay: o.raised.day } : {}),
      war: o.rival ? this.#warView(o, pid) : null,
      ...(o.rivalGone ? { rivalGone: { bidder: o.rivalGone.bidder, why: o.rivalGone.why } } : {}),
    };
  }
  /** Bieterkampf für die Aktienseite: beide Angebote, Chancen, Andienungen, Annahme bisher, Hinweise */
  #warView(o, pid) {
    const g = this.g, r = o.rival, b = g.stocks.get(r.bidder), t = g.stocks.get(o.target), a = g.stocks.get(o.bidder);
    const w = warOdds(o);
    const sum = (x) => Object.values(x ?? {}).reduce((s, q) => s + q, 0);
    let held = 0;
    for (const pl of g.players.values()) if (!pl.rival) held += Math.max(0, pl.positions?.[o.target]?.qty ?? 0);
    const tA = sum(o.tenders), tB = sum(r.tenders);
    const base = o.price / (1 + (o.premium ?? 0.3));   // Kurs vor dem ersten Angebot (Aufschläge beziehen sich darauf)
    const exp = r2(w.a * o.price + w.b * r.price + Math.max(0, 1 - w.a - w.b) * base);
    const an = a?.name ?? o.bidder, bn = b?.name ?? r.bidder;
    const hints = [
      `Vorn liegt ${w.lead === 'b' ? bn : an} mit dem höheren Angebot${w.lead === 'b' && r.knight ? ' (vom Vorstand begrüßt)' : ''}.`,
      !o.raised && !r.raiseDone ? `${an} darf einmal nachbessern – Entscheidung ${r.raiseDay - g.day <= 0 ? 'heute' : `in ${r.raiseDay - g.day} Handelstagen`}.` : o.raised ? `${an} hat nachgebessert (vorher ${fmt(o.raised.from)} €) – weitere Erhöhungen gibt es nicht.` : `${an} hat auf eine Nachbesserung verzichtet.`,
      'Angedient wird bei einem der beiden Bieter; eine neue Andienung hebt die andere auf. Gewinnt der andere Bieter, bleiben deine Aktien im Depot.',
    ];
    return {
      bidder: r.bidder, bidderName: bn, price: r.price, premium: r.premium, probability: r.p, knight: !!r.knight, since: r.day, why: r.why ?? null,
      authority: r.sameSector ? AUTHORITY : null, tenderedTotal: tB, myTender: pid ? r.tenders[pid] ?? 0 : undefined,
      oddsA: w.a, oddsB: w.b, oddsNone: r2(Math.max(0, 1 - w.a - w.b)), lead: w.lead, expected: exp,
      acceptA: held > 0 ? r2(tA / held) : 0, acceptB: held > 0 ? r2(tB / held) : 0, playersHeld: held,
      raiseOpen: !o.raised && !r.raiseDone, raiseDay: r.raiseDay, raised: !!o.raised, hints,
    };
  }

  /** Für die Unternehmensansicht */
  view(symbol, pid) {
    const s = this.g.stocks.get(symbol);
    const o = this.offers.find((x) => x.target === symbol || x.bidder === symbol || x.rival?.bidder === symbol);
    const t = this.trials.find((x) => x.symbol === symbol);
    return {
      offer: o ? { ...this.offerView(o, pid), role: o.target === symbol ? 'target' : o.bidder === symbol ? 'bidder' : 'rival' } : null,
      trial: t ? { drug: t.drug, phase: t.phase, daysLeft: t.day - this.g.day, probability: t.p, up: t.up, down: t.down } : null,
      control: s.control && this.g.day <= s.control.untilDay ? { by: s.control.by, floor: s.control.floor, daysLeft: s.control.untilDay - this.g.day } : null,
      history: this.history.filter((h) => h.symbol === symbol).slice(0, 8),
    };
  }

  /** Kalendereinträge */
  calendarItems(at) {
    const g = this.g;
    const out = [];
    for (const o of this.offers) {
      if (o.rival) {
        const w = warOdds(o), bn = g.stocks.get(o.rival.bidder)?.name ?? o.rival.bidder, an = g.stocks.get(o.bidder)?.name ?? o.bidder;
        out.push({ ts: at(o.endDay - g.day), dayIn: o.endDay - g.day, kind: 'corporate', symbol: o.target, title: `Bieterkampf: Ende der Annahmefrist ${g.stocks.get(o.target)?.name ?? o.target}`, detail: `${an} ${fmt(o.price)} € (Chance ${Math.round(w.a * 100)} %) gegen ${bn} ${fmt(o.rival.price)} € (Chance ${Math.round(w.b * 100)} %)` });
        if (!o.raised && !o.rival.raiseDone) out.push({ ts: at(o.rival.raiseDay - g.day), dayIn: o.rival.raiseDay - g.day, kind: 'corporate', symbol: o.target, title: `Bieterkampf: Frist zur Nachbesserung für ${an}`, detail: `Überbietet ${an} das Gegenangebot von ${bn}?` });
        continue;
      }
      out.push({ ts: at(o.endDay - g.day), dayIn: o.endDay - g.day, kind: 'corporate', symbol: o.target, title: `Ende der Annahmefrist: ${o.mandatory ? `Pflichtangebot ${o.bidderName}` : g.stocks.get(o.bidder).name} → ${g.stocks.get(o.target).name}`, detail: `${fmt(o.price)} € je Aktie${o.mandatory ? '' : `, Erfolgschance ${Math.round(o.p * 100)} %`}` });
    }
    for (const t of this.trials) out.push({ ts: at(t.day - g.day), dayIn: t.day - g.day, kind: 'corporate', symbol: t.symbol, title: `Studienergebnis ${t.drug} (${g.stocks.get(t.symbol).name})`, detail: `Erfolgschance ${Math.round(t.p * 100)} %` });
    return out;
  }

  /** Spieler gelöscht/gesperrt: Andienungen entfernen */
  dropPlayer(pid) { for (const o of this.offers) { delete o.tenders[pid]; if (o.rival) delete o.rival.tenders[pid]; } }

  /** Diagnose: Bieterkämpfe (Zähler, laufende) */
  warDiag() {
    return {
      an: this.cfg.bidWar !== false, chancePct: numCfg(this.cfg, 'bidWarChance', 12, 0, 100), zaehler: this.war,
      laufend: this.offers.filter((o) => o.rival).map((o) => ({ ziel: o.target, a: o.bidder, aPreis: o.price, b: o.rival.bidder, bPreis: o.rival.price, weisserRitter: !!o.rival.knight, nachgebessert: !!o.raised, ende: o.endDay, chancen: warOdds(o) })),
    };
  }
  sectorName(s) { return SECTORS[s.sector]?.name ?? s.sector; }
}
