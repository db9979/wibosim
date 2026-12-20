// Aktiensplit und Zusammenlegung (Reverse Split).
//
// Regel: Schließt eine Aktie mehrere Handelstage in Folge über der Schwelle (cfg.splitThreshold, z. B. 400 €) – oder hat
// sich ihr Kurs seit dem Börsengang bzw. dem letzten Split um cfg.splitRunUp vervielfacht und liegt über cfg.splitMinPrice –,
// kann das Unternehmen einen Split ankündigen (Wahrscheinlichkeit cfg.splitProb je Handelstag, sobald die Bedingung erfüllt ist).
// Verhältnis passend zur Höhe (2:1, 3:1, 4:1, 5:1, 10:1 – Ziel: ein „runder“ Kurs um ein Viertel der Schwelle).
// Pennystocks (Schluss mehrere Tage unter cfg.reverseSplitBelow) legen ihre Aktien zusammen (1:5, 1:10, 1:20).
// Wirksam wird die Maßnahme cfg.splitLeadDays Handelstage später zum Beginn eines Handelstags (Vorbörse, kein Handel).
// Kursreaktion: kleiner positiver Ankündigungseffekt (Signal: das Management erwartet weiter steigende Kurse); der Split
// selbst ändert den Wert nicht – alle Preise werden durch f geteilt, alle Stückzahlen mit f malgenommen (f = neu/alt).
//
// Umgerechnet wird alles, was Preise oder Stückzahlen je Aktie speichert:
//   Kurs und Kursdaten (letzter, Vortag, Eröffnung, Hoch/Tief, Referenz, Auktion, fairer/innerer Wert, Kursband),
//   Intraday-Kerzen, Umsätze (Tape), Tagesbalken in SQLite (rückwirkend, Volumen × f), Aktienzahl, Ausgangszahl für den
//   WIBO-10 (bleibt über s.splitF gespeichert), Marktmacher-Bestand, institutionelle Aufträge, Orderfluss des Vortags,
//   Fundamentaldaten je Aktie (Gewinn je Aktie, Konsens, Dividenden, Kursziele der Analysten, Buchwert-Historie),
//   Positionen aller Konten (Haupt, Battle, Clan-Fonds, Rivalen; auch Leerverkäufe) mit Einstandskurs, Rückrufe,
//   offene Orders (Menge × f, Limit ÷ f; Bot-Quotes werden gelöscht und neu gestellt), bedingte Orders (Auslöser, Limit,
//   Referenz des Trailing-Stopps), Kursalarme, Hebelprodukte (Basispreis/Knock-out ÷ f, Bezugsverhältnis × f, Volatilitäts-
//   referenz), Indizes (Stückzahlen je Wert × f – der Stand springt nicht), ETF-Körbe, Übernahme- und Pflichtangebote
//   (Preis, Andienungen, Abfindungsangebot), Hauptversammlungen (Sonderdividende, Stimmen), Analysen der Spieler,
//   Einstiegskurse der Rivalen, Börsengangsdaten (Ausgabepreis bereinigt).
// Journal: Eintrag „Aktiensplit 4:1“ ohne Gewinn/Verlust und ohne Steuer (kind 'split'). Bei einer Zusammenlegung werden
// Bruchteile (Spitzen) zum neuen Kurs in bar ausgeglichen.
import { roundTick, MIN_TICK } from './orderbook.js';
import { isBot } from './exchange.js';
import { fmt, r2, rnd, uid } from './util.js';
import { deInt } from './inboxtext.js';
import { markPrice } from './offex.js';

const r4 = (x) => Math.round(x * 1e4) / 1e4;
const r6 = (x) => Math.round(x * 1e6) / 1e6;
export const SPLIT_RATIOS = [2, 3, 4, 5, 10];
export const REVERSE_RATIOS = [5, 10, 20];
export const label = (num, den) => `${num}:${den}`;
const isRev = (x) => x.num < x.den;

/** Verhältnis für einen Split: Kurs danach möglichst nah an einem Viertel der Schwelle (z. B. 100 € bei 400 €) */
export function splitRatioFor(price, threshold = 400) {
  const target = Math.max(1, threshold / 4);
  let best = SPLIT_RATIOS[0];
  for (const n of SPLIT_RATIOS) if (Math.abs(Math.log(price / n / target)) < Math.abs(Math.log(price / best / target))) best = n;
  return best;
}
/** Verhältnis für einen Split nach einem starken Kursanstieg: Kurs danach möglichst nah am Bezugskurs (mindestens 2:1) */
export function runUpRatioFor(price, ref) {
  let best = SPLIT_RATIOS[0];
  if (!(ref > 0)) return best;
  for (const n of SPLIT_RATIOS) if (Math.abs(Math.log(price / n / ref)) < Math.abs(Math.log(price / best / ref))) best = n;
  return best;
}
/** Verhältnis für eine Zusammenlegung: Kurs danach etwa 10 € */
export function reverseRatioFor(price) {
  let best = REVERSE_RATIOS[0];
  for (const m of REVERSE_RATIOS) if (Math.abs(Math.log((price * m) / 10)) < Math.abs(Math.log((price * best) / 10))) best = m;
  return best;
}
/** „4:1“ oder „1:10“ in {num, den} */
export function parseRatio(x) {
  const m = /^\s*(\d{1,2})\s*[:/]\s*(\d{1,2})\s*$/.exec(String(x ?? ''));
  if (!m) return null;
  const num = Number(m[1]), den = Number(m[2]);
  if (!(num >= 1 && den >= 1) || num === den || (num !== 1 && den !== 1)) return null;
  if (num > 1 && !SPLIT_RATIOS.includes(num)) return null;
  if (den > 1 && !REVERSE_RATIOS.includes(den)) return null;
  return { num, den };
}

export class Splits {
  constructor(g, saved) {
    this.g = g;
    /** pending: angekündigt · history: vollzogen (neueste zuerst) · watch: Symbol → Handelstage in Folge über/unter der Schwelle */
    this.st = { pending: [], history: [], watch: {}, ...(saved ?? {}) };
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return { pending: this.st.pending, history: this.st.history.slice(0, 60), watch: this.st.watch, ref: this.st.ref ?? {} }; }

  pendingOf(sym) { return this.st.pending.find((x) => x.symbol === sym) ?? null; }

  /** Zuletzt vollzogene Maßnahme einer Aktie (für Depot-Hinweis und Aktienseite) */
  lastOf(sym) { return this.st.history.find((x) => x.symbol === sym) ?? null; }

  /** Split in den letzten cfg.splitNoticeDays Handelstagen? → {label, day} (Depot-Hinweis) */
  recent(sym) {
    const h = this.lastOf(sym);
    if (!h || this.g.day - h.day > (this.cfg.splitNoticeDays ?? 5)) return null;
    return { label: label(h.num, h.den), num: h.num, den: h.den, day: h.day, reverse: isRev(h) };
  }

  /**
   * Faktor, um einen früheren Preis (Zeitpunkt ts) auf heutige Aktien umzurechnen: Preis ÷ adjust(sym, ts).
   * Für Mindestpreise aus alten Ausführungen (Pflichtangebot) u. Ä. Berücksichtigt auch Abspaltungen der Aktie.
   */
  adjust(sym, ts) {
    let f = 1;
    for (const h of this.st.history) if (h.symbol === sym && h.ts > ts) f *= h.num / h.den;
    // Abspaltungen (spinoff.js): der Kurs der Mutter sank um den Wert der Tochter (Faktor < 1) – alte Preise ebenso
    for (const h of this.g.spinoff?.state?.history ?? []) if (h.status === 'done' && h.parent === sym && h.ts > ts && h.factor > 0) f /= h.factor;
    return f;
  }

  // ================================================================ Auslöser
  /** nach der Schlussauktion: Bedingungen zählen, ggf. ankündigen */
  onClose() {
    const g = this.g, cfg = this.cfg;
    if (cfg.splitsEnabled === false) return;
    const need = Math.max(1, cfg.splitDays ?? 5);
    for (const s of g.listed()) {
      if (s.kind !== 'stock' || s.allDay) continue;
      const px = s.close ?? s.last;
      const ref = this.refPrice(s, px);
      const abs = (cfg.splitThreshold ?? 0) > 0 && px > cfg.splitThreshold;
      // Kurs hat sich seit dem Börsengang bzw. dem letzten Split vervielfacht (und ist nicht mehr klein)
      const run = (cfg.splitRunUp ?? 0) > 1 && px >= (cfg.splitMinPrice ?? 0) && px >= cfg.splitRunUp * ref;
      const hi = abs || run;
      const lo = (cfg.reverseSplitBelow ?? 0) > 0 && px > 0 && px < cfg.reverseSplitBelow;
      const w = this.st.watch[s.symbol] ?? 0;
      const next = hi ? Math.max(1, w + 1) : lo ? Math.min(-1, w - 1) : 0;
      if (next) this.st.watch[s.symbol] = next; else delete this.st.watch[s.symbol];
      if (Math.abs(next) < need || !this.#eligible(s)) continue;
      if (Math.random() >= (cfg.splitProb ?? 0)) continue;
      try {
        if (next > 0) this.announce(s, { num: abs ? splitRatioFor(px, cfg.splitThreshold) : runUpRatioFor(px, ref), den: 1 });
        else this.announce(s, { num: 1, den: reverseRatioFor(px) });
      } catch (e) { console.warn('[split]', e.message); }
    }
  }

  /**
   * Bezugskurs für die Regel „Kurs vervielfacht“: Kurs beim ersten Schluss (Start, Börsengang) bzw. direkt nach dem letzten
   * Split oder der letzten Zusammenlegung, auf heutige Aktien umgerechnet (auch Abspaltungen). Fehlt er (ältere
   * Spielstände), gilt der heutige Schluss.
   */
  refPrice(s, px = s.close ?? s.last) {
    const ref = (this.st.ref ??= {});
    const r = ref[s.symbol];
    if (!(r?.p > 0)) { ref[s.symbol] = { p: px, ts: this.g.clock.now() }; return px; }
    return r.p / this.adjust(s.symbol, r.ts);
  }

  /** laufende Abspaltung (als Mutter) oder Fusion (als Ziel oder Käufer): Verhältnisse beziehen sich auf die alte Stückzahl */
  #corpBusy(s) {
    const g = this.g;
    if (g.spinoff?.pending?.some((x) => x.parent === s.symbol)) return 'Abspaltung angekündigt';
    if (g.merger?.dealOf?.(s.symbol)) return 'Fusion angekündigt';
    return null;
  }

  /** darf die Aktie jetzt einen Split ankündigen? (kein laufendes Angebot, kein frischer Börsengang, kein Split in Arbeit) */
  #eligible(s) {
    const g = this.g, q = this.cfg.quarterDays;
    if (s.delisted || this.pendingOf(s.symbol)) return false;
    if (this.#corpBusy(s)) return false;
    if (g.corp?.offers?.some((o) => o.target === s.symbol || o.bidder === s.symbol)) return false;
    if (s.ipo && g.day - (s.ipo.day ?? 0) < q) return false;
    const last = this.lastOf(s.symbol);
    if (last && g.day - last.day < q) return false;
    return true;
  }

  /**
   * Split ankündigen: Meldung, Kalender, Chronik, kleiner Ankündigungseffekt. Wirksam lead Handelstage später zum
   * Handelsbeginn (lead ≥ 1). opts: {num, den, lead, by, quiet (ohne Ankündigungseffekt)}
   */
  announce(s, { num, den = 1, lead, by = null, quiet = false } = {}) {
    const g = this.g, cfg = this.cfg;
    if (!s || s.kind !== 'stock') throw new Error('Unbekannte Aktie');
    if (s.delisted) throw new Error(g.delist.error(s));
    if (this.pendingOf(s.symbol)) throw new Error(`Für ${s.symbol} ist bereits ein Split angekündigt`);
    const busy = this.#corpBusy(s);
    if (busy) throw new Error(`${s.symbol}: ${busy} – Split erst danach`);
    const r = parseRatio(`${num}:${den}`);
    if (!r) throw new Error('Ungültiges Verhältnis (erlaubt: 2:1, 3:1, 4:1, 5:1, 10:1 oder 1:5, 1:10, 1:20)');
    const days = Math.max(1, Math.round(lead ?? cfg.splitLeadDays ?? 3));
    const x = { id: uid(3), symbol: s.symbol, name: s.name, num: r.num, den: r.den, day: g.day + days, announcedDay: g.day, ts: g.clock.now(), by };
    this.st.pending.push(x);
    delete this.st.watch[s.symbol];
    const rev = isRev(x), lbl = label(x.num, x.den);
    // Signalwirkung: Split = Zuversicht des Managements (klein, positiv); Zusammenlegung = eher Eingeständnis (klein, negativ)
    // Spielerfirmen (Beschluss der Hauptversammlung oder automatisch): keine Signalwirkung – kein Kurshebel für den Vorstand
    const eff = quiet || s.firm ? 0 : (cfg.splitAnnounceEffect ?? 1) / 100;
    if (eff > 0) {
      g.causes?.set(rev ? `Zusammenlegung ${lbl} angekündigt` : `Aktiensplit ${lbl} angekündigt`);
      g.econ.shiftFair(s, rev ? 1 - eff * rnd(0.5, 1) : 1 + eff * rnd(0.5, 1.5));
    }
    const what = rev ? `je ${x.den} Aktien werden zu einer zusammengelegt` : `aus jeder Aktie werden ${x.num}`;
    const title = rev
      ? `${s.name} legt Aktien im Verhältnis ${lbl} zusammen (${what}) – wirksam in ${days} Handelstag${days === 1 ? '' : 'en'} zum Handelsbeginn`
      : `${s.name} kündigt Aktiensplit ${lbl} an (${what}) – wirksam in ${days} Handelstag${days === 1 ? '' : 'en'} zum Handelsbeginn, Kurs dann etwa ${fmt(s.last * x.den / x.num)} €`;
    const an = { id: `split-a-${x.id}`, title, source: 'Unternehmensmeldung', real: false, sentiment: rev ? -0.1 : 0.2, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: g.clock.now() };
    if (!quiet) { try { g.mktai?.corpEvent('split', { title, firma: s.name, art: rev ? 'Zusammenlegung' : 'Aktiensplit', sector: s.sector, symbol: s.symbol }, an); } catch (e) { console.warn('[märkte/ki] split', e.message); } }   // Pressemitteilung und Einordnung (mktai.js)
    g.addNews(an, false);
    g.log('corporate', title, { symbol: s.symbol });
    g.corp?.note?.(s, title);
    g.chronicle?.add?.(s.symbol, { kind: rev ? 'reverseSplit' : 'split', title: `${rev ? 'Zusammenlegung' : 'Aktiensplit'} ${lbl} angekündigt`, text: `Wirksam zum Handelsbeginn in ${days} Handelstag${days === 1 ? '' : 'en'}; ${what}.`, data: { num: x.num, den: x.den, effectiveDay: x.day } });
    for (const p of g.players.values()) {
      if (p.rival || p.banned) continue;
      const q = this.#heldBy(p.id, s.symbol);
      if (!q) continue;
      const qAfter = rev ? Math.floor(Math.abs(q) / x.den) : Math.abs(q) * x.num;
      g.notify(p.id, { kind: 'corporate', title: `${rev ? 'Zusammenlegung' : 'Aktiensplit'} ${s.symbol} ${lbl} angekündigt`, text: `${s.name}: ${what}. Wirksam in ${days} Handelstag${days === 1 ? '' : 'en'} zum Handelsbeginn – aus deinen ${deInt(Math.abs(q))} Aktien werden dann ${rev ? 'etwa ' : ''}${deInt(qAfter)}. Der Wert deiner Position ändert sich dadurch nicht; Stückzahl, Einstand, Orders und Kursalarme werden automatisch umgerechnet.${rev ? ' Bruchteile werden in bar ausgeglichen.' : ''}`,
        facts: [
          ['Verhältnis', `${lbl} (${what})`],
          ['Wirksam', `Handelstag ${x.day}, zum Handelsbeginn`],
          ['Deine Stückzahl', `${deInt(Math.abs(q))} → ${rev ? 'etwa ' : ''}${deInt(qAfter)}`],
          ['Kurs danach etwa', `${fmt(s.last * x.den / x.num)} € (heute ${fmt(s.last)} €)`],
        ],
        action: { symbol: s.symbol } });
    }
    g.metaDirty = true;
    g.broadcast?.({ type: 'split', phase: 'announced', symbol: s.symbol, name: s.name, num: x.num, den: x.den, day: x.day });
    return x;
  }

  /** Angekündigten Split absagen (Aktie eingestellt): aus Kalender und Liste nehmen. Liefert true, wenn einer lief. */
  abort(sym) {
    const n = this.st.pending.length;
    this.st.pending = this.st.pending.filter((x) => x.symbol !== sym);
    delete this.st.watch[sym];
    if (this.st.pending.length === n) return false;
    this.g.metaDirty = true;
    return true;
  }

  /** Vorbörse (game.#newDay, vor dem übrigen Tagesbeginn): fällige Splits vollziehen */
  newDay() {
    const g = this.g;
    for (const x of [...this.st.pending]) {
      if (x.day > g.day) continue;
      this.st.pending = this.st.pending.filter((y) => y !== x);
      const s = g.stocks.get(x.symbol);
      if (!s || s.delisted || s.kind !== 'stock') { g.metaDirty = true; continue; }
      try { this.apply(s, x); } catch (e) { console.warn('[split]', e.message); }
    }
  }

  /** gehaltene Stück einer Person über alle ihre Konten (Haupt, Battle, selbst verwalteter Fonds) */
  #heldBy(pid, sym) {
    let q = 0;
    for (const a of this.g.allAccounts()) if (this.g.ownerOf(a) === pid) q += Math.abs(a.positions?.[sym]?.qty ?? 0);
    return q;
  }

  /**
   * Split sofort vollziehen ({num, den}). Nur außerhalb des fortlaufenden Handels aufrufen (Vorbörse/geschlossen).
   * Liefert eine Zusammenfassung.
   */
  apply(s, { num, den = 1, by = null } = {}) {
    const g = this.g;
    const r = parseRatio(`${num}:${den}`);
    if (!r) throw new Error('Ungültiges Verhältnis');
    if (s.delisted) throw new Error(g.delist.error(s));
    const busy = this.#corpBusy(s);
    if (busy) throw new Error(`${s.symbol}: ${busy} – Split erst danach`);
    const f = r.num / r.den, sym = s.symbol, lbl = label(r.num, r.den), rev = f < 1;
    const ts = g.clock.now();
    const P = (x) => (Number.isFinite(x) ? x / f : x);         // Preis je Aktie
    const Q = (x) => (Number.isFinite(x) ? x * f : x);         // Stückzahl
    const QI = (x) => (Number.isFinite(x) ? Math.floor(x * f + 1e-9) : x);   // ganze Stück (Orders, Andienungen, Stimmen)
    g.causes?.set(`${rev ? 'Zusammenlegung' : 'Aktiensplit'} ${lbl}`);

    // ---- Kurs und Kursdaten (ungerundet: der Depotwert bleibt exakt gleich)
    for (const k of ['last', 'prevClose', 'close', 'open', 'high', 'low', 'fair', 'fv', 'refAuction', 'price']) if (Number.isFinite(s[k])) s[k] = P(s[k]);
    if (s.lastAuction) s.lastAuction = { ...s.lastAuction, price: P(s.lastAuction.price), volume: Math.round(Q(s.lastAuction.volume ?? 0)) };
    s.indicative = null; s.volaEndsAt = 0;
    s.volume = Math.round(Q(s.volume ?? 0));
    s.shares = Math.round(Q(s.shares));
    s.baseShares = Q(s.baseShares ?? s.shares);
    s.splitF = r6((s.splitF ?? 1) * f);
    s.mmInv = Math.round(Q(s.mmInv ?? 0));
    if (s.mmState) s.mmState.mid = 0;
    if (s.instJob) { s.instJob.total = Math.max(1, Math.round(Q(s.instJob.total))); s.instJob.remaining = Math.max(0, Math.round(Q(s.instJob.remaining))); }
    if (s.flowPrev) for (const k of Object.keys(s.flowPrev)) if (k !== 'day' && Number.isFinite(s.flowPrev[k])) s.flowPrev[k] = Math.round(Q(s.flowPrev[k]));
    if (s.flow) for (const k of Object.keys(s.flow)) s.flow[k] = Math.round(Q(s.flow[k] ?? 0));
    s.playerFlow = Math.round(Q(s.playerFlow ?? 0));
    s.shortUsed = Q(s.shortUsed ?? 0);
    s.candles = (s.candles ?? []).map((c) => ({ ...c, o: P(c.o), h: P(c.h), l: P(c.l), c: P(c.c), v: Math.round(Q(c.v ?? 0)) }));
    g.fine?.clear(s.symbol);   // feine Kerzen (finecandles.js) nicht umrechnen, sondern neu sammeln
    s.tape = (s.tape ?? []).map((t) => ({ ...t, price: P(t.price), qty: Math.round(Q(t.qty ?? 0)) }));
    if (s.control) s.control = { ...s.control, floor: r4(P(s.control.floor)) };
    if (s.ipo) s.ipo = { ...s.ipo, price: P(s.ipo.price), rawPrice: s.ipo.rawPrice ?? s.ipo.price };

    // ---- Fundamentaldaten je Aktie
    const fd = s.fund;
    if (fd) {
      fd.quarters = (fd.quarters ?? []).map((q) => ({ ...q, eps: r4(P(q.eps)), est: r4(P(q.est)), ...(Number.isFinite(q.dps) ? { dps: r4(P(q.dps)) } : {}), ...(Number.isFinite(q.epsRep) ? { epsRep: r4(P(q.epsRep)) } : {}) }));
      fd.consensus = r4(P(fd.consensus));
      fd.lastDividend = r4(P(fd.lastDividend ?? 0));
      fd.pendingDividend = r4(P(fd.pendingDividend ?? 0));
      if (fd.analysts) {
        const a = fd.analysts;
        fd.analysts = { ...a, target: r2(P(a.target)), low: r2(P(a.low)), high: r2(P(a.high)), ratings: (a.ratings ?? []).map((x) => ({ ...x, target: r2(P(x.target)) })) };
      }
      if (fd.bsHist) fd.bsHist = fd.bsHist.map((h) => ({ ...h, bvps: Number.isFinite(h.bvps) ? r2(P(h.bvps)) : h.bvps, eps: Number.isFinite(h.eps) ? r4(P(h.eps)) : h.eps }));
    }

    // ---- Positionen aller Konten (long und short), Rückrufe, Journal
    let accounts = 0, cashOut = 0;
    const owners = new Map();   // Person → [{where, before, after, avg}]
    for (const acc of g.allAccounts()) {
      for (const rc of acc.recalls ?? []) if (rc.symbol === sym) rc.targetShort = QI(rc.targetShort);
      const pos = acc.positions?.[sym];
      if (!pos || !pos.qty) continue;
      const before = pos.qty, sign = Math.sign(before);
      const exact = Math.abs(before) * f;
      const whole = Math.floor(exact + 1e-9);
      const frac = rev ? exact - whole : 0;
      const avg = P(pos.avgCost);
      pos.qty = rev ? sign * whole : before * r.num;
      pos.avgCost = avg;
      let realized = 0, pay = 0;
      if (frac > 1e-9) {
        // Spitzenausgleich: Bruchteile zum neuen Kurs in bar (long: Gutschrift, short: Belastung)
        // zum Bewertungskurs (offex.js markPrice; im Handel und vorbörslich ohne Abendkurs = letzter Kurs): Wert bleibt gleich
        const px = markPrice(g, s);
        pay = sign * frac * px;
        realized = sign * frac * (px - avg);
        acc.cash += pay; acc.realized = (acc.realized ?? 0) + realized;
        cashOut += pay;
      }
      if (!pos.qty) delete acc.positions[sym];
      const owner = g.ownerOf(acc);
      g.recordFill({ ts, owner, account: acc.id, symbol: sym, side: lbl, qty: Math.abs(pos.qty ?? 0), price: r4(avg), fee: 0, realized: r2(realized), cash: pay, before, kind: 'split' });
      g.markDirty(acc);
      accounts++;
      const where = acc.kind === 'fund' ? 'Clan-Fonds' : acc.owner ? 'Battle-Depot' : '';
      if (!owners.has(owner)) owners.set(owner, []);
      owners.get(owner).push({ where, before, after: pos.qty ?? 0, avg, frac, pay, short: before < 0 });
    }

    // ---- Orders: Buch (Spieler umrechnen, Bot-Quotes löschen) und bedingte Orders
    const touchedOrders = new Map();
    s.book.removeWhere((o) => isBot(o.ownerId), 'cancelled');
    const mine = s.book.removeWhere(() => true, 'cancelled');
    for (const o of mine) {
      const qty = QI(o.qty), filled = QI(o.filled ?? 0);
      const acc = g.account(o.ownerId); if (acc) g.markDirty(acc);
      if (qty - filled <= 0) {
        g.ex.dropChildrenOf?.([o]);   // wartende Bracket-Beine der gelöschten Order mit entfernen
        g.notify(o.group ?? o.ownerId, { kind: 'order', title: `Order ${sym} gelöscht`, text: `Nach der Zusammenlegung ${lbl} bliebe von deiner Order keine ganze Aktie übrig.` });
        continue;
      }
      s.book.addResting({ ...o, price: o.type === 'limit' ? Math.max(MIN_TICK, roundTick(P(o.price))) : null, qty, filled, peak: o.peak ? Math.max(1, QI(o.peak)) : null });
      touchedOrders.set(o.group ?? o.ownerId, (touchedOrders.get(o.group ?? o.ownerId) ?? 0) + 1);
    }
    g.ex.condOrders = g.ex.condOrders.filter((c) => {
      if (c.symbol !== sym) return true;
      const acc = g.account(c.accountId); if (acc) g.markDirty(acc);
      const qty = QI(c.qty);
      if (c.status === 'conditional' && c.qty > 0 && qty <= 0) {
        g.notify(c.owner, { kind: 'order', title: `Bedingte Order ${sym} gelöscht`, text: `Nach der Zusammenlegung ${lbl} bliebe keine ganze Aktie übrig.` });
        return false;
      }
      c.qty = qty;
      if (Number.isFinite(c.trigger) && c.trigger !== null) c.trigger = Math.max(MIN_TICK, roundTick(P(c.trigger)));
      if (Number.isFinite(c.limit) && c.limit !== null) c.limit = Math.max(MIN_TICK, roundTick(P(c.limit)));
      if (Number.isFinite(c.ref)) c.ref = P(c.ref);
      touchedOrders.set(c.owner, (touchedOrders.get(c.owner) ?? 0) + 1);
      return true;
    });

    // ---- Kursalarme, Analysen, Rivalen-Gedächtnis
    let alerts = 0;
    for (const p of g.players.values()) {
      let dirty = false;
      for (const a of p.alerts ?? []) if (a.symbol === sym && a.price) { a.price = r4(P(a.price)); alerts++; dirty = true; }   // Prozent-Alarme: Einstand wird mit umgerechnet
      if (p.thesis?.base?.[sym] > 0) { p.thesis.base[sym] = P(p.thesis.base[sym]); dirty = true; }   // Saisonthese (thesis.js): Ausgangskurs
      const e = p.rival?.mem?.entry?.[sym];
      if (e && Number.isFinite(e.px)) { e.px = P(e.px); dirty = true; }
      if (dirty) g.markDirty(p);
    }
    try { g.draw?.scale(sym, P); } catch (e) { console.warn('[zeichnungen]', e.message); }   // Zeichnungen im Kurschart (chartdrawings.js)
    for (const a of g.analyses?.state?.list ?? []) {
      if (a.symbol !== sym || a.status !== 'open') continue;
      a.start = P(a.start);
      if (a.target !== null && a.target !== undefined) a.target = r2(P(a.target));
    }

    // ---- Hebelprodukte: Basispreis/Knock-out ÷ f, Bezugsverhältnis × f (Wert je Schein bleibt gleich)
    let derivs = 0;
    const dv = g.derivs;
    if (dv) {
      for (const p of dv.products.values()) {
        if (p.u !== sym || p.status !== 'active') continue;
        p.strike = r6(P(p.strike));
        p.ratio = r6(Q(p.ratio));
        derivs++;
      }
      if (dv.vol?.[sym]?.last > 0) dv.vol[sym].last = P(dv.vol[sym].last);
    }

    // ---- Indizes (Stückzahl je Wert) und ETF-Körbe
    for (const ix of Object.values(g.indices?.st?.idx ?? {})) if (ix?.units?.[sym]) ix.units[sym] = Q(ix.units[sym]);
    for (const e of g.etfs?.list?.() ?? []) if (e.asset?.basket?.[sym]) e.asset.basket[sym] = Q(e.asset.basket[sym]);

    // ---- Übernahme- und Pflichtangebote, Hauptversammlungen
    for (const o of g.corp?.offers ?? []) {
      if (o.target !== sym) continue;
      o.price = r4(P(o.price));
      if (o.basis) o.basis = { ...o.basis, maxPaid: r4(P(o.basis.maxPaid ?? 0)), vwap: r4(P(o.basis.vwap ?? 0)) };
      for (const pid of Object.keys(o.tenders ?? {})) o.tenders[pid] = QI(o.tenders[pid]);
      if (o.rival) { o.rival.price = r4(P(o.rival.price)); for (const pid of Object.keys(o.rival.tenders ?? {})) o.rival.tenders[pid] = QI(o.rival.tenders[pid]); }   // Gegenangebot (Bieterkampf)
      if (o.raised) o.raised.from = r4(P(o.raised.from));
    }
    for (const m of g.agm?.state?.meetings ?? []) {
      if (m.symbol !== sym || m.status !== 'open') continue;
      for (const it of m.items ?? []) {
        if (it.key === 'dividend' && Number.isFinite(it.amount)) {
          it.amount = r4(P(it.amount));
          it.desc = `Einmalige Ausschüttung von ${fmt(it.amount)} € je Aktie aus den Rücklagen (zahlbar bei Annahme sofort; nach dem ${rev ? 'Zusammenlegen' : 'Split'} ${lbl} umgerechnet).`;
        }
      }
      for (const v of Object.values(m.votes ?? {})) v.qty = QI(v.qty);
    }

    // ---- Tagesbalken in SQLite rückwirkend bereinigen (atomar mit dem nächsten Speichern)
    (g.pendingBarScales ??= []).push({ symbol: sym, ts, f });

    // ---- Historie, Chronik, Meldung, Benachrichtigungen
    const rec = { id: uid(3), symbol: sym, name: s.name, num: r.num, den: r.den, day: g.day, ts, by, accounts, alerts, derivs, price: s.last };
    this.st.history.unshift(rec);
    if (this.st.history.length > 60) this.st.history.length = 60;
    (this.st.ref ??= {})[sym] = { p: s.last, ts: ts + 1 };
    const title = rev
      ? `${s.name}: Zusammenlegung ${lbl} ist wirksam – je ${r.den} Aktien wurden zu einer, Kurs jetzt ${fmt(s.last)} €`
      : `${s.name}: Aktiensplit ${lbl} ist wirksam – aus jeder Aktie wurden ${r.num}, Kurs jetzt ${fmt(s.last)} €`;
    g.addNews({ id: `split-${rec.id}`, title, source: 'Börse Wiborien', real: false, sentiment: 0, sectors: [s.sector], symbol: sym, affected: [sym], ts }, false);
    g.log('corporate', title, { symbol: sym });
    g.corp?.note?.(s, title);
    g.chronicle?.add?.(sym, { kind: rev ? 'reverseSplit' : 'split', title: `${rev ? 'Zusammenlegung' : 'Aktiensplit'} ${lbl}`, text: `Kurs, Aktienzahl, Orders, Kursalarme und Hebelprodukte wurden umgerechnet. Neuer Kurs ${fmt(s.last)} €, ${Math.round(s.shares).toLocaleString('de-DE')} Aktien.`, ts, data: { num: r.num, den: r.den } });
    for (const [owner, rows] of owners) {
      const p = g.players.get(owner);
      if (!p) continue;
      const long = rows.some((x) => !x.short && x.after > 0);
      if (long && !p.rival) g.achievements?.onEvent?.(owner, 'splitHeld', { symbol: sym, num: r.num, den: r.den });
      if (p.rival) continue;
      const parts = rows.map((x) => `${x.where ? `${x.where}: ` : ''}${x.short ? 'Leerverkauf ' : ''}${Math.abs(x.before).toLocaleString('de-DE')} → ${Math.abs(x.after).toLocaleString('de-DE')} Stück, Einstand ${fmt(x.avg)} €${x.frac > 1e-9 ? ` (Spitze ${fmt(x.frac)} Stück in bar ausgeglichen)` : ''}`);
      const cashBack = rows.reduce((a, x) => a + (x.pay ?? 0), 0);
      const facts = [
        ['Verhältnis', rev ? `${lbl} – je ${r.den} Aktien wurden zu einer` : `${lbl} – aus jeder Aktie wurden ${r.num}`],
        ['Kurs jetzt', `${fmt(s.last)} €`],
        ...rows.slice(0, 3).map((x) => [x.where ? `Stückzahl ${x.where}` : 'Deine Stückzahl', `${x.short ? 'Leerverkauf ' : ''}${deInt(Math.abs(x.before))} → ${deInt(Math.abs(x.after))}, Einstand ${fmt(x.avg)} €`]),
        Math.abs(cashBack) > 0.005 && ['Spitzenausgleich', `${fmt(cashBack)} € in bar ${cashBack > 0 ? 'gutgeschrieben' : 'belastet'}`],
        touchedOrders.has(owner) && ['Orders', `${touchedOrders.get(owner)} umgerechnet (Menge ${rev ? `÷ ${r.den}` : `× ${r.num}`}, Limit ${rev ? `× ${r.den}` : `÷ ${r.num}`})`],
      ];
      g.notify(owner, { kind: 'corporate', title: `${rev ? 'Zusammenlegung' : 'Aktiensplit'} ${sym} ${lbl}`, text: `${s.name}: ${parts.join('; ')}. Kurs jetzt ${fmt(s.last)} €. Der Wert deiner Position ist gleich geblieben${touchedOrders.has(owner) ? '; deine Orders wurden umgerechnet' : ''}.`, facts, action: { symbol: sym } });
    }
    for (const [pid, n] of touchedOrders) if (!owners.has(pid)) g.notify(pid, { kind: 'order', title: `Orders ${sym} umgerechnet`, text: `${s.name}: ${rev ? 'Zusammenlegung' : 'Aktiensplit'} ${lbl} – ${n} Order${n === 1 ? '' : 's'}: Menge ${rev ? `÷ ${r.den}` : `× ${r.num}`}, Limit und Auslöser ${rev ? `× ${r.den}` : `÷ ${r.num}`}.` });
    g.metaDirty = true;
    g.broadcast?.({ type: 'split', phase: 'done', symbol: sym, name: s.name, num: r.num, den: r.den, price: s.last });
    return { ...rec, cash: r2(cashOut) };
  }

  /** Kalendereinträge für angekündigte Splits */
  calendarItems(at) {
    const g = this.g;
    return this.st.pending.map((x) => ({
      ts: at(Math.max(0, x.day - g.day)), dayIn: x.day - g.day, kind: 'split', symbol: x.symbol,
      title: `${isRev(x) ? 'Zusammenlegung' : 'Aktiensplit'} ${label(x.num, x.den)}: ${g.stocks.get(x.symbol)?.name ?? x.name}`,
      detail: isRev(x) ? `Je ${x.den} Aktien werden zu einer – wirksam zum Handelsbeginn` : `Aus jeder Aktie werden ${x.num} – wirksam zum Handelsbeginn`,
    }));
  }

  /** Für die Aktienseite */
  view(sym) {
    const g = this.g;
    const p = this.pendingOf(sym), l = this.lastOf(sym);
    return {
      pending: p ? { num: p.num, den: p.den, label: label(p.num, p.den), day: p.day, dayIn: p.day - g.day, reverse: isRev(p) } : null,
      last: l ? { num: l.num, den: l.den, label: label(l.num, l.den), day: l.day, ts: l.ts, reverse: isRev(l) } : null,
      factor: g.stocks.get(sym)?.splitF ?? 1,
    };
  }

  /** Admin-Übersicht */
  adminView() { return { pending: this.st.pending, history: this.st.history.slice(0, 10) }; }
}
