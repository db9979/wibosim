// Fusion durch Aktientausch: Ein Unternehmen übernimmt ein anderes und bezahlt mit eigenen Aktien.
//
// Ablauf
//  1. Ankündigung (Zufall etwa alle cfg.mergerEveryDays Handelstage oder Admin): Umtauschverhältnis r Käuferaktien je
//     Zielaktie, mit Aufschlag (12–30 %) auf den Kurs des Ziels. Meldung, Kalender, Hinweis an die Aktionäre beider Seiten.
//  2. Hauptversammlung des Ziels (nach etwa der halben Frist): Zustimmung mit Wahrscheinlichkeit pHv. Nötig sind drei
//     Viertel der abgegebenen Stimmen (MERGER_MAJ); ist das Ziel eine Spielerfirma, wird ausgezählt (firmgov.mergerVote).
//  3. Kartellprüfung bzw. Vollzug (Ende der Frist): bei gleicher Branche prüft das Wettbewerbsamt strenger (pK).
//     Beide Hürden zusammen scheitern etwa mit cfg.mergerFailProb.
//  4. Vollzug (Vorbörse): Je Zielaktie r Käuferaktien ins Depot (Bruchteile bar zum Käuferkurs), Einstand wird übertragen
//     (steuerneutraler Tausch). Leerverkäufe des Ziels werden zu Leerverkäufen des Käufers (r je Stück, Bruchteil bar).
//     Treffen eingebuchte Käuferaktien auf einen Leerverkauf des Käufers im selben Depot (typische Fusions-Arbitrage:
//     Ziel long, Käufer short), wird verrechnet – das realisiert den Gewinn gegen den übertragenen Einstand.
//     Ruhende und bedingte Orders auf das Ziel werden gestrichen (mit Nachricht), Kursalarme und Merklisten auf den Käufer
//     umgestellt. Hebelprodukte auf das Ziel rechnet delist.js zum Umtauschwert ab. Zahlen und Aktienzahl des Käufers
//     werden zusammengeführt. Das Ziel wird über delist.js mit Grund „merger“ eingestellt – ohne Barabfindung, weil
//     dort keine Positionen mehr übrig sind.
//
// Kurs in der Ankündigungsphase: Der innere Wert des Ziels ist p × r × Käuferkurs + (1 − p) × eigener Wert (p = Chance
// auf Vollzug). Der faire Kurs des Ziels läuft mit dem Käuferkurs mit (Gewicht = Anteil des Angebots am Wert). Die Spanne
// zwischen Umtauschwert und Kurs ist die Prämie für das Risiko des Scheiterns – darauf kann man spekulieren.
import { ADJACENT } from './corporate.js';
import { bookIn, cashFraction, whereTxt, cancelBook, adjustConds, adjustAlerts, mergeFunds, battleSymbols, eur, num } from './corpaction.js';
import { rnd, clamp, uid, r2 } from './util.js';
import { balanceSnap, BS_HIST_MAX } from './credit.js';
import { acquirerScore, targetScore, targetSize, bidderWhy, targetWhy } from './npchooks.js';

/** Nötige Mehrheit der Hauptversammlung für eine Fusion (Anteil der abgegebenen Stimmen) */
export const MERGER_MAJ = 0.75;
const AUTHORITY = 'Wettbewerbsamt Wiborien';
const MIN_SIZE = 1.5;   // Käufer mindestens anderthalbmal so groß (Börsenwert) wie das Ziel
// Historie: im Speicher und im Spielstand gleich lang (sonst ändert ein Neustart die Liste)
const HIST_MAX = 30;

/**
 * Bilanzhistorie des Käufers pro forma mit der des Ziels zusammenführen (wie die Quartalszahlen in mergeFunds): sonst
 * springen Gewinn und Buchwert je Aktie in der Quartalstabelle am Fusionstag. Stichtage werden – wie die Quartale –
 * von hinten paarweise zugeordnet. Summen werden addiert, Werte je Aktie nach Aktienzahl gewichtet, Kennzahlen aus den
 * Summen neu berechnet; Note und Ausblick bleiben die des Käufers (das war seine damalige Note). Markierung pf: true.
 */
export function mergeBsHist(fb, bSh, ft, tSh, newSh) {
  const hb = fb?.bsHist, ht = ft?.bsHist ?? [];
  if (!Array.isArray(hb) || !hb.length) return;
  const per = (a, b) => (Number.isFinite(a) ? (a * bSh + (Number.isFinite(b) ? b : 0) * tSh) / newSh : a);
  const add = (a, b) => (Number.isFinite(a) ? Math.round(a + (Number.isFinite(b) ? b : 0)) : a);
  const fin = (x, d) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);
  fb.bsHist = hb.map((a, i) => {
    const b = ht[ht.length - (hb.length - i)];
    if (!b || !!a.bank !== !!b.bank) return { ...a, pf: true };
    const x = { ...a, pf: true };
    for (const k of ['eq', 'debt', 'nd', 'cash', 'ebitda', 'revenue']) x[k] = add(a[k], b[k]);
    x.bvps = fin(per(a.bvps, b.bvps), 2);
    if (Number.isFinite(a.eps)) x.eps = fin(per(a.eps, b.eps), 4);
    // Eigenkapitalrendite gewichtet nach Eigenkapital
    if (Number.isFinite(a.roe) && x.eq > 0) x.roe = fin(((a.roe ?? 0) * (a.eq ?? 0) + (b.roe ?? 0) * (b.eq ?? 0)) / x.eq, 4);
    if (a.bank) {
      // Bilanzsumme aus EK-Quote zurückrechnen
      const assets = (r) => (r.eqRatio > 0 ? r.eq / r.eqRatio : 0);
      const A = assets(a) + assets(b);
      if (A > 0) x.eqRatio = fin(x.eq / A, 4);
    } else {
      if (Number.isFinite(x.ebitda) && x.ebitda > 0 && Number.isFinite(x.nd)) x.lev = fin(x.nd / x.ebitda, 2);
      // Zinsaufwand je Seite aus EBITDA/Zinsdeckung zurückrechnen
      const intr = (r) => (r.icr > 0 && Number.isFinite(r.ebitda) ? Math.max(0, r.ebitda) / r.icr : 0);
      const I = intr(a) + intr(b);
      if (I > 1 && Number.isFinite(x.ebitda)) x.icr = fin(Math.min(99, x.ebitda / I), 2);
      if (x.eq > 0 && Number.isFinite(x.debt)) x.de = fin(x.debt / x.eq, 2);
      if (Number.isFinite(x.eq) && Number.isFinite(x.debt) && x.eq + x.debt > 0) x.eqRatio = fin(x.eq / (x.eq + x.debt), 4);
    }
    return x;
  });
}

export class Merger {
  constructor(g, saved) {
    this.g = g;
    this.state = { deals: [], history: [], nextDay: null, ...(saved ?? {}) };
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return { ...this.state, history: this.state.history.slice(0, HIST_MAX) }; }
  get deals() { return this.state.deals; }

  /** Laufende Fusion, an der die Aktie beteiligt ist (als Ziel oder Käufer) */
  dealOf(sym) { return this.deals.find((d) => d.target === sym || d.buyer === sym) ?? null; }

  #busy(s, role = 'target') {
    const g = this.g;
    if (!s || s.kind !== 'stock' || s.delisted || s.allDay || !(s.last > 0) || !(s.shares > 0)) return 'nicht handelbar';
    // Spielerfirmen (firmgov.js): nur als Ziel; die Gründergruppe stimmt in der Hauptversammlung nach ihrer Empfehlung ab
    if (s.firm && (role !== 'target' || this.cfg.firmTakeovers === false || g.firm?.bySymbol?.(s.symbol)?.status !== 'listed')) return 'Spielerfirma (nur als Übernahmeziel)';
    if (s.fund?.ds) return 'verhandelt mit den Gläubigern (Zahlungsschwierigkeiten)';
    if (this.dealOf(s.symbol)) return 'steckt bereits in einer Fusion';
    if (s.firm && g.firm?.league?.reserved?.(s.symbol)) return 'Vorkaufsvorsprung eines Mitspielers läuft';   // firmleague.js
    if (g.spinoff?.badge?.(s.symbol)) return 'Abspaltung angekündigt';
    if (g.splits?.pendingOf?.(s.symbol)) return 'Aktiensplit angekündigt';
    if (g.corp?.offers?.some((o) => o.target === s.symbol || o.bidder === s.symbol)) return 'Übernahmeangebot läuft';
    if (s.control && g.day <= s.control.untilDay) return 'wird von einem anderen Konzern beherrscht';
    if (s.ipo && g.day - (s.ipo.day ?? 0) < this.cfg.quarterDays) return 'frisch an der Börse';
    return null;
  }

  /** Mögliche Käufer: größer, gleiche oder benachbarte Branche, gleiche Bilanzart (Bank/keine Bank), frei */
  buyers(target) {
    const g = this.g, mcap = (s) => s.last * s.shares;
    const bank = !!target.fund?.bs?.bank;
    return [...g.stocks.values()].filter((b) => b !== target && !this.#busy(b, 'buyer') && mcap(b) >= mcap(target) * MIN_SIZE
      && !!b.fund?.bs?.bank === bank && (b.sector === target.sector || (ADJACENT[b.sector] ?? []).includes(target.sector)));
  }

  // ================================================================ Ankündigung
  /** Fusion ankündigen. opts: {target, buyer, premium, ratio, days, source}. Wirft, wenn nicht möglich. */
  announce(opts = {}) {
    const g = this.g, cfg = this.cfg;
    if (this.deals.length >= 2) throw new Error('Es laufen bereits zwei Fusionen');
    let target, buyer;
    if (opts.target) {
      target = g.stocks.get(String(opts.target));
      if (!target || target.kind !== 'stock') throw new Error('Unbekanntes Ziel');
      if (target.delisted) throw new Error(g.delist.error(target));
      const b = this.#busy(target);
      if (b) throw new Error(`${target.symbol}: ${b}`);
    } else {
      const pool = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !this.#busy(s)).map((s) => ({ s, n: this.buyers(s).length })).filter((x) => x.n > 0);
      if (!pool.length) throw new Error('Kein passendes Paar gefunden');
      // kleinere und schwache Firmen eher Ziel (Übernahmeneigung aus npcstrat.js bzw. Schwächezahl, npchooks.js);
      // Größe bei Spielerfirmen als Unternehmenswert (targetSize), bei Computerfirmen als Börsenwert
      const w = pool.map((x) => Math.sqrt(x.n) / Math.sqrt(targetSize(x.s) / 1e9 + 0.1) * (0.1 + 3 * targetScore(x.s) ** 2));
      let r = Math.random() * w.reduce((a, x) => a + x, 0);
      target = (pool.find((_, i) => (r -= w[i]) <= 0) ?? pool[0]).s;
    }
    if (opts.buyer) {
      buyer = g.stocks.get(String(opts.buyer));
      if (!buyer || buyer.kind !== 'stock' || buyer === target) throw new Error('Unbekannter Käufer');
      if (buyer.delisted) throw new Error(g.delist.error(buyer));
      const b = this.#busy(buyer, 'buyer');
      if (b) throw new Error(`${buyer.symbol}: ${b}`);
      if (!!buyer.fund?.bs?.bank !== !!target.fund?.bs?.bank) throw new Error('Bank und Nicht-Bank lassen sich nicht per Aktientausch verschmelzen');
    } else {
      const c = this.buyers(target);
      if (!c.length) throw new Error(`Kein passender Käufer für ${target.symbol}`);
      // Käufer aus der Lage: gleiche Branche, Größe gedämpft, starke Bilanz und Zukaufstrategie
      const w = c.map((b) => (b.sector === target.sector ? 2 : 1) * ((b.last * b.shares) / (target.last * target.shares)) ** 0.25 * acquirerScore(b));
      let r = Math.random() * w.reduce((a, x) => a + x, 0);
      buyer = c.find((_, i) => (r -= w[i]) <= 0) ?? c[0];
    }
    const premium = clamp(Number(opts.premium) || rnd(0.12, 0.3), 0, 1);
    const ratio = Number(opts.ratio) > 0 ? Number(opts.ratio) : Math.max(0.001, Math.round((target.last * (1 + premium) / buyer.last) * 1000) / 1000);
    const sameSector = buyer.sector === target.sector;
    const fail = clamp(Number(cfg.mergerFailProb ?? 0.15), 0, 0.9);
    const pHv = r2(1 - fail * 0.35);
    const pK = r2(clamp(1 - fail * (sameSector ? 0.75 : 0.25), 0.05, 1));
    const days = Math.max(2, Math.round(Number(opts.days) || cfg.mergerDays || 6));
    const d = {
      id: uid(4), target: target.symbol, targetName: target.name, buyer: buyer.symbol, buyerName: buyer.name, ratio, premium: r2(premium),
      sameSector, pHv, pK, p: r2(pHv * pK), maj: MERGER_MAJ, stage: 'vote', announcedDay: g.day, voteDay: g.day + Math.max(1, Math.ceil(days / 2)), endDay: g.day + days,
      lastBFair: buyer.fair, source: opts.source ?? 'auto', ts: Date.now(),
    };
    g.causes?.set(`Fusion ${buyer.symbol}/${target.symbol}`);
    g.econ.revalue(() => this.deals.push(d));
    if (target.firm) { try { g.firm?.onDeal?.(d); } catch (e) { console.warn('[fusion/firma]', e.message); } }
    // Käufer zahlt im Mittel zu viel (Aufschlag) – Abschlag je nach relativer Größe
    const rel = (target.last * target.shares) / (buyer.last * buyer.shares);
    g.econ.shiftFair(buyer, 1 - clamp(premium * rel * 0.5, 0.005, 0.06));
    d.lastBFair = buyer.fair;
    g.econ.bumpVol(target, 2.5); g.econ.bumpVol(buyer, 1.5);
    g.metaDirty = true;
    const ev = ratio * buyer.last;
    // Begründung aus der Lage (npchooks.js): „… sucht Wachstum durch Zukauf, … ist nach drei schwachen Quartalen günstig bewertet“
    const tw = target.firm ? '' : targetWhy(target);
    d.why = `${buyer.name} ${bidderWhy(buyer)}${tw ? `, ${target.name} ${tw}` : ''}`;
    const title = `Fusion angekündigt: ${buyer.name} übernimmt ${target.name} per Aktientausch – ${num(ratio)} ${buyer.symbol}-Aktien je ${target.symbol}-Aktie (Umtauschwert ${eur(ev)}, Aufschlag ${Math.round(premium * 100)} %). ${d.why}. Hauptversammlung am Handelstag ${d.voteDay}${sameSector ? `, Prüfung durch das ${AUTHORITY}` : ''}, Vollzug am Handelstag ${d.endDay}.`;
    const mn = { id: `merger-${d.id}`, title, source: 'Unternehmensmeldung', real: false, sentiment: 0.5, sectors: [target.sector], symbol: target.symbol, affected: [target.symbol, buyer.symbol], ts: Date.now() };
    try { g.mktai?.corpEvent('merger', { title, firma: target.name, partner: buyer.name, issuer: buyer.name, aufschlag: `${Math.round(premium * 100)} %`, sector: target.sector, symbol: target.symbol }, mn); } catch (e) { console.warn('[märkte/ki] fusion', e.message); }   // Pressemitteilung und Einordnung (mktai.js)
    g.addNews(mn, false);
    // Mitteilungen der Firmen (firmpress.js): Käufer ausführlich, Zielgesellschaft ad hoc – nur Text
    const mf = { ratio: `${num(ratio)} ${buyer.symbol}-Aktien je ${target.symbol}-Aktie`, premiumPct: Math.round(premium * 100), mode: 'Aktientausch', voteDay: d.voteDay, endDay: d.endDay };
    g.firmPress?.release(buyer, { kind: 'takeover_offer', level: 'pm', newsId: mn.id, facts: { role: 'bidder', partner: target.name, ...mf } });
    g.firmPress?.release(target, { kind: 'takeover_offer', level: 'adhoc', newsId: mn.id, facts: { role: 'target', partner: buyer.name, ...mf } });
    g.log('corporate', title, { symbol: target.symbol });
    g.corp?.note?.(target, title);
    g.corp?.note?.(buyer, title);
    for (const sym of [target.symbol, buyer.symbol]) g.chronicle?.add?.(sym, { kind: 'merger', title: sym === target.symbol ? `Fusion mit ${buyer.name} angekündigt` : `Übernahme von ${target.name} angekündigt`, text: title, day: g.day, data: { target: target.symbol, buyer: buyer.symbol, ratio } });
    this.#tellHolders(d, (acc, q, sym) => sym === target.symbol
      ? `${buyer.name} bietet ${num(ratio)} eigene Aktien je ${target.symbol}-Aktie. Bei Vollzug am Handelstag ${d.endDay} wird dein ${q > 0 ? 'Bestand' : 'Leerverkauf'} von ${Math.abs(q)} ${target.symbol}${whereTxt(acc)} in ${Math.floor(Math.abs(q) * ratio)} ${buyer.symbol} ${q > 0 ? '' : '(Leerverkauf) '}umgetauscht.`
      : `${buyer.name} will ${target.name} per Aktientausch übernehmen (${num(ratio)} ${buyer.symbol} je ${target.symbol}). Dafür werden neue ${buyer.symbol}-Aktien ausgegeben.`, `Fusion: ${buyer.symbol} übernimmt ${target.symbol}`);
    g.broadcast?.({ type: 'corpAction', kind: 'merger', symbol: target.symbol });
    return d;
  }

  /** Nachricht an alle Halter (long und short, alle Konten) von Ziel und Käufer */
  #tellHolders(d, textOf, title) {
    const g = this.g;
    const told = new Set();
    for (const sym of [d.target, d.buyer]) {
      for (const acc of g.allAccounts()) {
        const q = acc.positions[sym]?.qty ?? 0;
        if (!q) continue;
        const owner = g.ownerOf(acc), pl = g.players.get(owner);
        if (!pl || pl.rival || told.has(`${owner}|${sym}`)) continue;
        told.add(`${owner}|${sym}`);
        g.notify(owner, { kind: 'corporate', title, text: textOf(acc, q, sym), action: { symbol: sym } });
      }
    }
  }

  // ================================================================ Bewertung
  /** Innerer Wert des Ziels: Chance × Umtauschwert + Gegenchance × eigener Wert (aus economy.valueOf) */
  adjust(s, v) {
    const d = this.deals.find((x) => x.target === s.symbol);
    if (!d) return v;
    const b = this.g.stocks.get(d.buyer);
    if (!b || !(b.fair > 0)) return v;
    return d.p * d.ratio * b.fair + (1 - d.p) * v;
  }

  /** Spieltakt: der faire Kurs des Ziels läuft mit dem Käufer mit (Gewicht = Anteil des Angebots am Wert) */
  tick() {
    const g = this.g;
    for (const d of this.deals) {
      const t = g.stocks.get(d.target), b = g.stocks.get(d.buyer);
      if (!t || !b || t.delisted || b.delisted) continue;
      const B = b.fair;
      if (d.lastBFair > 0 && B > 0 && B !== d.lastBFair) {
        const w = clamp((d.p * d.ratio * B) / Math.max(1e-9, t.fv ?? t.fair), 0, 1);
        const k = 1 + w * (B / d.lastBFair - 1);
        if (Number.isFinite(k) && k > 0) t.fair *= k;
      }
      d.lastBFair = B;
    }
  }

  // ================================================================ Takt
  /** Vorbörse: Hauptversammlung, Kartellprüfung, Vollzug; ggf. neue Fusion */
  newDay() {
    const g = this.g, cfg = this.cfg;
    for (const d of [...this.deals]) {
      const t = g.stocks.get(d.target), b = g.stocks.get(d.buyer);
      if (!t || !b || t.delisted || b.delisted) { this.#fail(d, 'Ein beteiligtes Unternehmen wird nicht mehr gehandelt', { quiet: !t || !b }); continue; }
      try {
        if (d.stage === 'vote' && g.day >= d.voteDay) this.#vote(d);
        if (d.stage === 'antitrust' && g.day >= d.endDay) this.#close(d);
      } catch (e) { console.warn('[fusion]', e.message); }
    }
    if (!cfg.mergerEnabled || !(cfg.mergerEveryDays > 0)) return;
    this.state.nextDay ??= g.day + Math.round(cfg.mergerEveryDays * rnd(0.5, 1.5));
    if (g.day >= this.state.nextDay) {
      this.state.nextDay = g.day + Math.max(2, Math.round(cfg.mergerEveryDays * rnd(0.6, 1.4)));
      try { this.announce({ source: 'auto' }); } catch { /* kein passendes Paar */ }
    }
  }

  /** Hauptversammlung des Ziels. force: true/false (Tests, Admin) */
  #vote(d, force = null) {
    const g = this.g;
    // Spielerfirma: Gründergruppe stimmt nach der Empfehlung ihres Vorstands, der Streubesitz nach dem Aufschlag
    const pf = g.stocks.get(d.target)?.firm ? g.firm?.bySymbol?.(d.target) : null;
    const ok = force ?? (pf ? g.firm.mergerVote(d) : Math.random() < d.pHv);
    if (!ok) return this.#fail(d, `Die Hauptversammlung von ${d.targetName} lehnt die Fusion ab`);
    g.causes?.set(`Hauptversammlung ${d.target}`);
    g.econ.revalue(() => { d.stage = 'antitrust'; d.p = d.pK; d.votedDay = g.day; });
    const t = g.stocks.get(d.target);
    const title = `Hauptversammlung von ${d.targetName} stimmt der Fusion mit ${d.buyerName} zu – ${d.sameSector ? `jetzt entscheidet das ${AUTHORITY}` : 'Vollzug'} am Handelstag ${d.endDay}`;
    g.addNews({ id: `merger-v-${d.id}`, title, source: 'Unternehmensmeldung', real: false, sentiment: 0.3, sectors: [t.sector], symbol: d.target, affected: [d.target, d.buyer], ts: Date.now() }, false);
    g.log('corporate', title, { symbol: d.target });
    g.corp?.note?.(t, title);
    g.chronicle?.add?.(d.target, { kind: 'agm', title: 'Hauptversammlung: Zustimmung zur Fusion', text: title, day: g.day, data: { buyer: d.buyer } });
    g.metaDirty = true;
    return true;
  }

  #close(d, force = null) {
    const ok = force ?? Math.random() < d.pK;
    if (!ok) return this.#fail(d, d.sameSector ? `Das ${AUTHORITY} untersagt den Zusammenschluss` : 'Die Fusion scheitert an Auflagen der Behörden');
    this.complete(d);
    return true;
  }

  /**
   * Fusion abbrechen, weil ein Beteiligter in eine andere Maßnahme gerät, die das Umtauschverhältnis sinnlos macht
   * (Insolvenz mit Schuldenschnitt – die Aktienzahl verzwölffacht sich –, Rückzug von der Börse). Liefert die Zahl
   * abgebrochener Fusionen.
   */
  abort(sym, why) {
    let n = 0;
    for (const d of this.deals.filter((x) => x.target === sym || x.buyer === sym)) { this.#fail(d, why, { abort: true }); n++; }
    return n;
  }

  /** Testhilfe/Admin: Hauptversammlung bzw. Prüfung sofort entscheiden */
  decide(d, ok) {
    if (d.stage === 'vote') { if (!this.#vote(d, ok)) return false; }
    return this.#close(d, ok);
  }

  #fail(d, why, { quiet = false, abort = false } = {}) {
    const g = this.g;
    const t = g.stocks.get(d.target), b = g.stocks.get(d.buyer);
    g.causes?.set('Fusion gescheitert');
    g.econ.revalue(() => { this.state.deals = this.deals.filter((x) => x !== d); });
    if (b && !b.delisted && !quiet) g.econ.shiftFair(b, 1.015);   // Käufer-Aktionäre atmen auf
    if (t && !t.delisted) g.econ.bumpVol(t, 2.5);
    this.state.history.unshift({ id: d.id, target: d.target, targetName: d.targetName, buyer: d.buyer, buyerName: d.buyerName, ratio: d.ratio, day: g.day, ts: Date.now(), status: 'failed', why });
    if (this.state.history.length > HIST_MAX) this.state.history.length = HIST_MAX;
    g.metaDirty = true;
    if (quiet || !t) return false;
    // abgebrochen, weil ein Beteiligter eingestellt wurde: „bleiben eigenständig“ stimmt dann nicht
    const gone = !!(t.delisted || b?.delisted);
    const title = gone || abort ? `Fusion ${d.buyerName} / ${d.targetName} abgesagt: ${why}` : `Fusion gescheitert: ${why} – ${d.buyerName} und ${d.targetName} bleiben eigenständig`;
    g.addNews({ id: `merger-f-${d.id}`, title, source: 'Unternehmensmeldung', real: false, sentiment: -0.5, sectors: [t.sector], symbol: d.target, affected: [d.target, d.buyer], ts: Date.now() }, false);
    if (b && !b.delisted) g.firmPress?.release(b, { kind: 'takeover_fail', level: 'adhoc', newsId: `merger-f-${d.id}`, facts: { role: 'bidder', partner: d.targetName, reason: why } });   // Ad-hoc-Mitteilung des Käufers (firmpress.js)
    g.log('corporate', title, { symbol: d.target });
    g.corp?.note?.(t, title);
    if (b) g.corp?.note?.(b, title);
    for (const sym of [d.target, d.buyer]) g.chronicle?.add?.(sym, { kind: 'merger', title: gone || abort ? 'Fusion abgesagt' : 'Fusion gescheitert', text: title, day: g.day, data: { target: d.target, buyer: d.buyer } });
    this.#tellHolders(d, (acc, q, sym) => `${why}. ${g.stocks.get(sym)?.delisted ? 'Der Wert wurde von der Börse genommen.' : 'Deine Aktien bleiben unverändert im Depot.'}`, `Fusion ${d.buyer}/${d.target} ${gone || abort ? 'abgesagt' : 'gescheitert'}`);
    g.broadcast?.({ type: 'corpAction', kind: 'merger', symbol: d.target, failed: true });
    return false;
  }

  /** Vollzug: Bestände umtauschen, Zahlen zusammenführen, Ziel einstellen. Liefert eine Zusammenfassung. */
  complete(d) {
    const g = this.g;
    const t = g.stocks.get(d.target), b = g.stocks.get(d.buyer);
    g.causes?.set(`Fusion ${d.buyer}/${d.target}`);
    const r = d.ratio;
    const B = b.last;
    const px = r2(r * B);                      // Umtauschwert je Zielaktie
    const why = `Fusion mit ${b.name}`;

    // ---- Orders auf das Ziel streichen, Kursalarme und Merklisten auf den Käufer umstellen
    cancelBook(g, t, `Orders ${t.symbol} gestrichen`, `${why}: ${t.name} geht in ${b.name} auf – deine ruhenden Orders auf ${t.symbol} wurden gestrichen.`);
    adjustConds(g, t, null, `Bedingte Orders ${t.symbol} gestrichen`, `${why}: Deine Stopps und bedingten Orders auf ${t.symbol} wurden gestrichen. Lege sie bei Bedarf für ${b.symbol} neu an.`);
    adjustAlerts(g, t.symbol, 1 / r, `${why}: Deine Kursalarme auf ${t.symbol} gelten jetzt für ${b.symbol} (umgerechnet mit dem Umtauschverhältnis).`, b.symbol);
    for (const p of g.players.values()) {
      if (!p.watch?.includes(t.symbol)) continue;
      p.watch = [...new Set(p.watch.map((x) => (x === t.symbol ? b.symbol : x)))];
      g.markDirty(p);
    }
    // Battle „3 Aktien“: Aus dem Ziel werden Käuferaktien – die müssen im Battle-Depot handelbar bleiben
    battleSymbols(g, (list) => (list.includes(t.symbol) ? [...new Set(list.map((x) => (x === t.symbol ? b.symbol : x)))] : null));

    // ---- Bestände aller Konten umtauschen
    let accounts = 0, issuedToPlayers = 0;
    const owners = new Map();
    for (const acc of g.allAccounts()) {
      const pos = acc.positions[t.symbol];
      const q = pos?.qty ?? 0;
      if (!q) continue;
      const a = pos.avgCost;
      const cost = a / r;                       // Einstand je Käuferaktie (übertragen)
      const sign = Math.sign(q);
      const whole = Math.floor(Math.abs(q) * r + 1e-9);
      const frac = Math.abs(q) * r - whole;
      const owner = g.ownerOf(acc);
      const ts = g.clock.now();
      delete acc.positions[t.symbol];           // ausgebucht ohne Zahlung (Einstand geht auf den Käufer über)
      g.recordFill({ ts, owner, account: acc.id, symbol: t.symbol, side: sign > 0 ? 'sell' : 'buy', qty: Math.abs(q), price: px, fee: 0, realized: 0, kind: 'merger' });
      let realized = 0;
      if (whole) {
        realized += bookIn(acc, b.symbol, sign * whole, cost);
        g.recordFill({ ts, owner, account: acc.id, symbol: b.symbol, side: sign > 0 ? 'buy' : 'sell', qty: whole, price: r2(cost), fee: 0, realized, kind: 'merger' });
      }
      const fr = cashFraction(acc, sign * frac, B, cost);
      if (fr.cash) g.recordFill({ ts, owner, account: acc.id, symbol: b.symbol, side: sign > 0 ? 'sell' : 'buy', qty: 0, price: B, fee: 0, realized: fr.realized, cash: fr.cash, kind: 'mergerCash' });
      realized += fr.realized;
      if (acc.recalls?.length) acc.recalls = acc.recalls.filter((x) => x.symbol !== t.symbol);
      g.markDirty(acc);
      accounts++; issuedToPlayers += sign * whole;
      const o = owners.get(owner) ?? { items: [], qty: 0 };
      o.items.push({ acc, q, whole: sign * whole, cash: fr.cash, realized });
      o.qty += sign * whole;
      owners.set(owner, o);
    }
    for (const [owner, o] of owners) {
      const pl = g.players.get(owner);
      if (pl && !pl.rival) {
        const lines = o.items.map(({ acc, q, whole, cash, realized }) => (q > 0
          ? `${q} ${t.symbol}${whereTxt(acc)} in ${whole} ${b.symbol} umgetauscht${cash ? `, Bruchteil ${eur(cash)} gutgeschrieben` : ''}`
          : `Leerverkauf über ${Math.abs(q)} ${t.symbol}${whereTxt(acc)} in einen Leerverkauf über ${Math.abs(whole)} ${b.symbol} umgewandelt${cash ? `, Bruchteil ${eur(-cash)} belastet` : ''}`)
          + (Math.abs(realized) >= 0.01 ? ` (realisiert ${realized >= 0 ? '+' : '−'}${eur(Math.abs(realized))})` : '')).join('; ');
        g.notify(owner, { kind: 'corporate', title: `Fusion vollzogen: ${t.symbol} → ${b.symbol}`, text: `${lines}. Umtauschverhältnis ${num(r)} : 1, dein Einstand wurde übertragen – der Tausch selbst ist steuerfrei.`, action: { symbol: b.symbol } });
      }
      if (o.qty > 0) g.achievements?.onEvent?.(owner, 'mergerConverted', { from: t.symbol, to: b.symbol, qty: o.qty, ratio: r });
    }

    // ---- ETFs: Korb umtauschen (vor dem Rückzug, damit der NAV nicht auf den eingefrorenen Kurs angewiesen ist)
    try { g.etfs?.onMerger?.(t.symbol, b.symbol, r); } catch (e) { console.warn('[fusion/etf]', e.message); }

    // ---- Zahlen und Aktienzahl zusammenführen; Fusion aus der Liste
    const newShares = Math.round(t.shares * r);
    g.econ.revalue(() => {
      mergeFunds(b.fund, b.shares, t.fund, t.shares, b.shares + newShares);
      mergeBsHist(b.fund, b.shares, t.fund, t.shares, b.shares + newShares);
      b.shares += newShares;
      b.employees = (b.employees ?? 0) + (t.employees ?? 0);
      this.state.deals = this.deals.filter((x) => x !== d);
    });
    g.credit?.review?.(b, `Fusion mit ${t.name}`);
    // Stichtag „Fusion“ in der Bilanzhistorie: ab hier gelten die Zahlen des vereinten Konzerns
    if (b.fund?.bs && b.fund.cr) {
      const same = (b.fund.bsHist ?? []).find((h) => h.day === g.day);   // Quartalszahlen am selben Tag: deren Gewinn behalten
      const snap = { ...balanceSnap(b, b.fund, { day: g.day, label: 'Fusion' }), merger: t.symbol,
        ...(same ? { label: `${same.label} · Fusion`, eps: same.eps, revenue: same.revenue, surprise: same.surprise } : {}) };
      b.fund.bsHist = [...(b.fund.bsHist ?? []).filter((h) => h.day !== g.day), snap].sort((x, y) => x.day - y.day).slice(-BS_HIST_MAX);
    }

    // ---- Ziel einstellen (keine Barabfindung: Positionen sind schon umgetauscht)
    const dl = g.delist.delist(t, { reason: 'merger', price: px, by: b.symbol, why: `${num(r)} ${b.symbol}-Aktien je Aktie` });

    const rec = { id: d.id, target: t.symbol, targetName: t.name, buyer: b.symbol, buyerName: b.name, ratio: r, price: px, buyerPrice: B, newShares, day: g.day, ts: Date.now(), accounts, issued: issuedToPlayers, status: 'done', replacement: dl?.replacement ?? null };
    this.state.history.unshift(rec);
    if (this.state.history.length > HIST_MAX) this.state.history.length = HIST_MAX;
    const title = `Fusion vollzogen: ${t.name} geht in ${b.name} auf – je ${t.symbol}-Aktie ${num(r)} ${b.symbol}-Aktien (${eur(px)}), ${newShares.toLocaleString('de-DE')} neue ${b.symbol}-Aktien`;
    const dn = { id: `merger-d-${d.id}`, title, source: 'Unternehmensmeldung', real: false, sentiment: 0.1, sectors: [b.sector], symbol: b.symbol, affected: [b.symbol, t.symbol], ts: Date.now() };
    try { g.mktai?.corpEvent('mergerDone', { title, firma: b.name, partner: t.name, sector: b.sector, symbol: b.symbol }, dn); } catch (e) { console.warn('[märkte/ki] fusion', e.message); }   // Pressemitteilung und Einordnung (mktai.js)
    g.addNews(dn, false);
    g.firmPress?.release(b, { kind: 'takeover_done', level: 'pm', newsId: dn.id, facts: { role: 'bidder', partner: t.name, ratio: `${num(r)} ${b.symbol}-Aktien je ${t.symbol}-Aktie`, mode: 'Aktientausch' } });   // Mitteilung des Käufers (firmpress.js)
    g.log('corporate', title, { symbol: b.symbol });
    g.corp?.note?.(b, title);
    for (const sym of [t.symbol, b.symbol]) g.chronicle?.add?.(sym, { kind: 'merger', title: sym === t.symbol ? `Aufgegangen in ${b.name}` : `${t.name} übernommen`, text: title, day: g.day, data: { target: t.symbol, buyer: b.symbol, ratio: r, price: px } });
    g.metaDirty = true;
    g.broadcast?.({ type: 'corpAction', kind: 'merger', symbol: b.symbol, target: t.symbol, done: true });
    return rec;
  }

  // ================================================================ Ansichten
  /** Für die Unternehmensansicht: laufende Fusion (Ziel oder Käufer) mit Umtauschwert und Spanne */
  view(symbol, pid = null) {
    const g = this.g;
    const d = this.dealOf(symbol);
    if (!d) {
      const h = this.state.history.find((x) => x.buyer === symbol && x.status === 'done' && g.day - x.day <= Math.max(5, this.cfg.quarterDays));
      return h ? { role: 'done', ...h } : null;
    }
    const t = g.stocks.get(d.target), b = g.stocks.get(d.buyer);
    const acc = pid ? g.players.get(pid) : null;
    const q = acc?.positions?.[d.target]?.qty ?? 0;
    const ev = d.ratio * b.last;
    return {
      role: d.target === symbol ? 'target' : 'buyer', id: d.id, target: d.target, targetName: d.targetName, buyer: d.buyer, buyerName: d.buyerName,
      ratio: d.ratio, premium: d.premium, probability: d.p, stage: d.stage, why: d.why ?? null, announcedDay: d.announcedDay, voteDay: d.voteDay, endDay: d.endDay, maj: d.maj ?? 0.5, day: g.day,
      daysToVote: d.voteDay - g.day, daysLeft: d.endDay - g.day, authority: d.sameSector ? AUTHORITY : null,
      exchangeValue: r2(ev), targetLast: t.last, buyerLast: b.last, spread: t.last > 0 ? ev / t.last - 1 : null,
      mine: q ? { qty: q, buyerQty: Math.sign(q) * Math.floor(Math.abs(q) * d.ratio + 1e-9) } : null,
    };
  }

  calendarItems(at) {
    const g = this.g;
    const out = [];
    for (const d of this.deals) {
      if (d.stage === 'vote') out.push({ ts: at(d.voteDay - g.day), dayIn: d.voteDay - g.day, kind: 'corporate', symbol: d.target, title: `Hauptversammlung ${d.targetName}: Abstimmung über die Fusion mit ${d.buyerName}`, detail: `${num(d.ratio)} ${d.buyer} je Aktie · nötig: ${d.maj > 0 ? `${Math.round(d.maj * 100)} % der Stimmen` : 'einfache Mehrheit'}` });
      out.push({ ts: at(d.endDay - g.day), dayIn: d.endDay - g.day, kind: 'corporate', symbol: d.target, title: `Fusion ${d.buyerName} / ${d.targetName}: ${d.sameSector ? 'Kartellentscheidung und ' : ''}Vollzug`, detail: `Umtausch ${num(d.ratio)} ${d.buyer} je ${d.target} · Chance ${Math.round(d.p * 100)} %` });
    }
    return out;
  }

  badge(symbol) { return this.dealOf(symbol) ? 'merger' : null; }

  adminView() { return { deals: this.deals, history: this.state.history.slice(0, 10) }; }
}
