// Rückzug von der Börse (Delisting).
//
// Auslöser:
//  – Insolvenz ohne Sanierung (credit.js → insolvencyRule): Eine Firma wird abgewickelt statt saniert, wenn
//      a) sie innerhalb kurzer Zeit erneut zahlungsunfähig wird (cfg.delistRepeatQuarters Quartale),
//      b) eine Bank kein Eigenkapital mehr hat (keine Basis für einen Neustart),
//      c) der Restwert der Anleihen sehr niedrig ist (cfg.delistMinRecovery – das Vermögen deckt die Schulden kaum),
//      d) sonst mit kleiner Wahrscheinlichkeit (cfg.delistInsolvencyProb: die Gläubiger lehnen den Sanierungsplan ab).
//    Aktionäre bekommen 0 €: Bei einer Abwicklung werden die Gläubiger zuerst bedient, und schon die Anleihen bringen nur
//    20–50 % – für die Eigentümer bleibt nichts (Rangfolge wie im echten Insolvenzrecht). Leerverkäufer decken zu 0 € ein.
//  – Übernahme (corporate.js): Hält der Bieter nach dem Angebot mindestens cfg.squeezeOutPct % der Aktien, werden die
//    übrigen Aktionäre zum Angebotspreis abgefunden (Squeeze-out) und die Aktie wird eingestellt.
//  – Squeeze-out durch einen Spieler (holdings.js): Nach einem eigenen Angebot hält er mindestens cfg.squeezeOutPct %
//    im Hauptdepot und drängt die übrigen Aktionäre hinaus (Abfindungspreis siehe holdings.js, Grund 'squeeze').
//  – Admin (Spielleitung, mit Audit): Abfindung zum letzten Kurs.
//
// Ablauf: Kurs einfrieren (s.delisted = {day, ts, reason, price}; die Aktie bleibt in game.stocks, damit Journal,
// Historie und alte Meldungen auflösbar bleiben), Orders löschen, alle Positionen aller Konten (Haupt-, Battle-,
// Fonds- und Rivalen-Depots; Bots haben keine Depots) zum Abfindungspreis glattstellen und über recordFill buchen
// (Journal, Steuer, Rangliste), Hebelprodukte abrechnen, Merklisten/Kursalarme bereinigen, laufende Angebote,
// Hauptversammlungen und Tippfragen beenden, Indizes verkettet neu zusammensetzen (Nachrücker im WIBO-10), ETFs
// umschichten (NAV bleibt), Battles „3 Aktien“ bekommen einen Nachrücker (battles.js), Marke freigeben, Meldung.
import { applyFill } from './accounts.js';
import { fmt, r2, clamp, rnd } from './util.js';
import { deInt } from './inboxtext.js';
import { roundTick } from './orderbook.js';

export const REASONS = { insolvency: 'Abwicklung nach Insolvenz', takeover: 'Übernahme (Squeeze-out)', admin: 'Entscheidung der Börse', merger: 'Fusion (Aktientausch)', squeeze: 'Squeeze-out', withdrawal: 'Rückzug auf Antrag des Vorstands (Abfindung mit Aufschlag)', matured: 'Fälligkeit (Rückzahlung zum Nennwert)', called: 'Kündigung nach Übernahme des Emittenten (Rückzahlung zum Nennwert)', default: 'Zahlungsausfall des Emittenten (Rückzahlungsquote)' };
/** Grund als Text; beim Squeeze-out durch einen Spieler mit Namen („Squeeze-out durch Anna“) */
export const reasonText = (reason, byName = null) => (reason === 'squeeze' && byName ? `Squeeze-out durch ${byName}` : REASONS[reason] ?? reason);
/** so viele Rückzüge merkt sich die Börse (im Speicher und im Spielstand gleich viele – sonst ändert ein Neustart die Liste) */
const HISTORY_MAX = 60;
const pctTxt = (x) => `${(Math.round(x * 10) / 10).toLocaleString('de-DE')} %`;

/** Annahmequote des übrigen Streubesitzes bei einem Übernahmeangebot: steigt mit dem Aufschlag (20–40 % → im Mittel 78–94 %) */
export const drawAccept = (premium = 0.3) => Math.round(clamp(0.62 + 0.8 * premium + rnd(-0.12, 0.12), 0.3, 0.99) * 1000) / 1000;

export class Delist {
  constructor(g, saved) {
    this.g = g;
    this.history = saved?.history ?? [];   // [{day, ts, symbol, name, reason, price, why}]
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return { history: this.history.slice(0, HISTORY_MAX) }; }

  /**
   * Insolvenz: sanieren (null) oder abwickeln (Begründung)? Reihenfolge der Regeln wie im Kopfkommentar.
   * @param {{recovery: number, bank: boolean, equity: number, prevDefaultDay: number|null}} x
   */
  insolvencyRule(s, { recovery, bank, equity, prevDefaultDay }) {
    const cfg = this.cfg, g = this.g;
    if (!cfg.delistInsolvency) return null;
    const window = (cfg.delistRepeatQuarters ?? 0) * cfg.quarterDays;
    if (window > 0 && Number.isFinite(prevDefaultDay) && g.day - prevDefaultDay <= window) return `erneute Insolvenz nur ${g.day - prevDefaultDay} Handelstage nach der letzten Sanierung`;
    if (bank && !(equity > 0)) return 'die Bank hat kein Eigenkapital mehr – keine Grundlage für eine Sanierung';
    if (recovery <= (cfg.delistMinRecovery ?? 0) + 1e-9) return `das Vermögen deckt die Schulden kaum (Restwert ${Math.round(recovery * 100)} %)`;
    if (Math.random() < (cfg.delistInsolvencyProb ?? 0)) return 'die Gläubiger lehnen den Sanierungsplan ab';
    return null;
  }

  /**
   * Anteil des Bieters nach einem erfolgreichen Übernahmeangebot: angediente Spieleraktien plus der Teil des übrigen
   * Streubesitzes (Fonds, Kleinanleger außerhalb des Spiels), der angenommen hat. Die Annahmequote steigt mit dem Aufschlag;
   * sie wird beim Angebot festgelegt (o.accept), damit sie beim Neustart gleich bleibt.
   */
  takeoverStake(o, target, tenderedQty) {
    const g = this.g;
    o.accept ??= drawAccept(o.premium);
    let players = 0;
    for (const acc of g.allAccounts()) players += Math.max(0, acc.positions[target.symbol]?.qty ?? 0);
    players += tenderedQty;            // vor der Andienung gehaltene Stücke zählen zum Spielerbestand
    const float = Math.max(0, target.shares - players);
    return clamp((float * o.accept + tenderedQty) / Math.max(1, target.shares), 0, 1);
  }

  /**
   * Aktie von der Börse nehmen. opts: {reason: 'insolvency'|'takeover'|'admin'|'merger'|'squeeze', price: Abfindung je Aktie, why, by, byName}
   * Bei 'merger' sind die Positionen schon umgetauscht (merger.js); price ist dann der Umtauschwert (eingefrorener Kurs
   * für Indizes, ETFs und Historie) – gezahlt wird nichts, weil keine Positionen mehr übrig sind.
   * Liefert eine Zusammenfassung (Konten, Summen, Nachrücker im Index).
   */
  delist(s, { reason = 'admin', price = null, why = '', by = null, byName = null } = {}) {
    const g = this.g;
    if (!s || s.kind !== 'stock') throw new Error('Unbekannte Aktie');
    if (s.delisted) throw new Error(`${s.symbol} ist bereits von der Börse genommen`);
    if (!REASONS[reason]) throw new Error('Unbekannter Grund');
    const px = roundTick(Math.max(0, Number.isFinite(price) ? price : s.last));   // aufs Kursraster (unter 50 € drei Stellen)
    const sym = s.symbol;
    g.causes?.set(`Börsenrückzug: ${s.name}`);
    const ts = g.clock.now();
    const lastTraded = s.last;
    const seg = g.indices?.segOf?.(sym) ?? null;   // Segment vor dem Index-Umbau (Nachrücker im Battle)
    const rText = reasonText(reason, byName);
    s.delisted = { day: g.day, ts, reason, price: px, why: String(why ?? ''), by, last: lastTraded, ...(byName ? { byName: String(byName) } : {}) };
    // Kurs einfrieren: letzter „Kurs“ ist die Abfindung
    Object.assign(s, { last: px, close: px, fair: px, high: Math.max(s.high ?? px, px), low: Math.min(s.low ?? px, px), refAuction: px, volaEndsAt: 0, indicative: null, instJob: null, mis: 0, imp: 0, eveImp: 0 });
    if (s.mmState) s.mmState.mid = 0;
    s.control = null;

    // ---- Orders: Buch (auch Bots) und bedingte Orders
    const orderOwners = new Set();
    for (const o of s.book.removeWhere(() => true, 'cancelled')) {
      if (String(o.ownerId).startsWith('bot:')) continue;
      const acc = g.account(o.ownerId); if (acc) g.markDirty(acc);
      orderOwners.add(o.group ?? o.ownerId);
    }
    g.ex.condOrders = g.ex.condOrders.filter((c) => {
      if (c.symbol !== sym) return true;
      const acc = g.account(c.accountId); if (acc) g.markDirty(acc);
      orderOwners.add(c.owner);
      return false;
    });
    for (const pid of orderOwners) g.notify(pid, { kind: 'order', title: `Orders ${sym} gelöscht`, text: `${s.name} wurde von der Börse genommen – deine offenen und bedingten Orders in ${sym} sind erloschen.` });

    // ---- Positionen aller Konten glattstellen (long: Abfindung gutschreiben, short: zum selben Preis eindecken)
    let accounts = 0, paid = 0;
    const touched = new Set();
    for (const acc of g.allAccounts()) {
      if (acc.recalls?.length) acc.recalls = acc.recalls.filter((r) => r.symbol !== sym);
      const q = acc.positions[sym]?.qty ?? 0;
      if (!q) continue;
      const avg0 = acc.positions[sym]?.avgCost ?? 0;   // Einstand vor der Abwicklung (für die Meldung)
      const realized = applyFill(acc, sym, -q, px, 0);
      acc.trades -= 1;                                     // Abwicklung zählt nicht als Trade
      const owner = g.ownerOf(acc);
      g.recordFill({ ts, owner, account: acc.id, symbol: sym, side: q > 0 ? 'sell' : 'buy', qty: Math.abs(q), price: px, fee: 0, realized, kind: 'delist' });
      g.markDirty(acc);
      accounts++; paid += q * px;
      g.achievements?.onEvent?.(acc, 'delistPaid', { symbol: sym, reason, pnl: realized, qty: q, price: px });
      touched.add(owner);
      const pl = g.players.get(owner);
      if (pl && !pl.rival) {
        const where = acc.kind === 'fund' ? ' im Clan-Fonds' : acc.owner ? ' im Battle-Depot' : '';
        const what = q > 0
          ? `${Math.abs(q)} Stück${where} ${px > 0 ? `zu ${fmt(px)} € abgefunden (${fmt(q * px)} € gutgeschrieben)` : 'ausgebucht – die Aktionäre gehen leer aus'}`
          : `Leerverkauf über ${Math.abs(q)} Stück${where} zu ${fmt(px)} € eingedeckt`;
        const res = `${realized >= 0 ? '+' : '−'}${fmt(Math.abs(realized))} €`;
        g.notify(owner, { kind: 'corporate', title: `${sym} von der Börse genommen`, text: `${s.name}: ${rText}${why ? ` (${why})` : ''}. ${what}; Ergebnis ${res}. Die Position ist damit abgeschlossen – offene Orders, Merkliste und Kursalarme zu ${sym} entfallen.`,
          facts: [
            ['Grund', `${rText}${why ? ` (${why})` : ''}`],
            [q > 0 ? 'Abfindung je Aktie' : 'Eindeckkurs', px > 0 ? `${fmt(px)} €` : '0,00 € – ausgebucht', px > 0 ? null : 'neg'],
            [`Stückzahl${where}`, `${deInt(Math.abs(q))}${q < 0 ? ' (Leerverkauf)' : ''}, Einstand ${fmt(avg0)} €`],
            [q > 0 ? 'Gutschrift' : 'Belastung', `${fmt(Math.abs(q * px))} €`],
            ['Dein Ergebnis', res, realized > 0 ? 'pos' : realized < 0 ? 'neg' : null],
          ],
          action: { symbol: sym } });
      }
    }
    s.shortUsed = 0;
    if (s.lend) s.lend.recalled = 0;

    // ---- Hebelprodukte auf die Aktie zum Abfindungskurs abrechnen
    let derivs = 0;
    try { derivs = g.derivs?.onDelist?.(sym, px) ?? 0; } catch (e) { console.warn('[delist/hebel]', e.message); }

    // ---- Merklisten und Kursalarme
    for (const p of g.players.values()) {
      const w = p.watch?.includes(sym), a = p.alerts?.some((x) => x.symbol === sym);
      if (!w && !a) continue;
      if (w) p.watch = p.watch.filter((x) => x !== sym);
      if (a) p.alerts = p.alerts.filter((x) => x.symbol !== sym);
      g.markDirty(p);
      if (!touched.has(p.id) && !p.rival) g.notify(p.id, { kind: 'corporate', title: `${sym} von der Börse genommen`, text: `${s.name}: ${rText}. Der Wert wurde von deiner Merkliste und aus deinen Kursalarmen entfernt.` });
    }

    // ---- laufende Angebote (auch Pflichtangebote), Studien, Hauptversammlungen, Tippfragen
    const corp = g.corp;
    if (corp) {
      for (const o of corp.offers.filter((x) => x.target === sym || x.bidder === sym)) {
        const txt = o.target === sym ? `${s.name} wurde von der Börse genommen` : `Der Bieter ${s.name} wurde von der Börse genommen`;
        for (const pid of Object.keys(o.tenders ?? {})) g.notify(pid, { kind: 'corporate', title: `Angebot für ${o.target} entfällt`, text: `${txt}. ${o.target === sym ? 'Die Abfindung wurde direkt gebucht.' : 'Deine Aktien bleiben im Depot.'}` });
      }
      // Neubewertung: der eingepreiste Angebotsaufschlag anderer Ziele entfällt (nur die Differenz wirkt)
      g.econ.revalue(() => {
        corp.offers = corp.offers.filter((x) => x.target !== sym && x.bidder !== sym);
        corp.trials = corp.trials.filter((t) => t.symbol !== sym);
        for (const x of g.stocks.values()) if (x.control?.by === sym) x.control = null;   // Abfindungsangebot eines abgewickelten Konzerns entfällt
      });
    }
    if (g.agm) {
      for (const m of g.agm.state.meetings.filter((x) => x.symbol === sym && x.status === 'open')) {
        m.status = 'cancelled';
        for (const pid of Object.keys(m.votes ?? {})) { const p = g.players.get(pid); if (p && !p.rival) g.notify(pid, { kind: 'agm', title: `Hauptversammlung ${m.name} abgesagt`, text: 'Das Unternehmen wurde von der Börse genommen.' }); }
      }
      g.agm.state.meetings = g.agm.state.meetings.filter((x) => x.status === 'open');
    }
    for (const q of g.predict?.qs ?? []) if (q.symbol === sym && q.status !== 'done') Object.assign(q, { status: 'done', correct: null, void: true });
    // angekündigte Kapitalmaßnahmen sofort absagen (nicht erst zum Stichtag): Fusion, Abspaltung (gibt Kürzel und Logo
    // der Tochter frei), Aktiensplit – sonst stünden sie bis dahin im Kalender und hielten Reservierungen fest
    const gone = `${s.name} wurde von der Börse genommen`;
    try { g.merger?.abort?.(sym, gone); } catch (e) { console.warn('[delist/fusion]', e.message); }
    try { g.spinoff?.abort?.(sym, gone); } catch (e) { console.warn('[delist/abspaltung]', e.message); }
    try { g.splits?.abort?.(sym); } catch (e) { console.warn('[delist/split]', e.message); }

    // ---- Indizes (Nachrücker, Gewichte neu, verkettet) und ETFs (NAV bleibt, Korb ohne die Aktie)
    let idx = null;
    try { idx = g.indices?.onDelist?.(sym) ?? null; } catch (e) { console.warn('[delist/index]', e.message); }
    try { g.etfs?.onDelist?.(sym); } catch (e) { console.warn('[delist/etf]', e.message); }

    // ---- Battles „3 Aktien“: Nachrücker aus demselben Segment (beide Seiten gleich)
    let battles = 0;
    try { battles = g.bat?.onDelist?.(sym, { seg, sector: s.sector, mcap: lastTraded * s.shares, reason: rText }) ?? 0; } catch (e) { console.warn('[delist/battle]', e.message); }

    // ---- Marke freigeben (Logo-Pool), wenn vorhanden
    try { g.marks?.release?.(sym); } catch (e) { console.warn('[delist/marke]', e.message); }

    // ---- Meldung
    // Fusion (merger.js): Die Positionen wurden vorher in Aktien des Käufers umgetauscht – keine Barabfindung
    const payTxt = reason === 'insolvency'
      ? 'Die Aktionäre gehen leer aus (0 € je Aktie), Leerverkäufe wurden zu 0 € eingedeckt'
      : reason === 'merger' ? `Die Aktien wurden in Aktien des übernehmenden Unternehmens umgetauscht (Umtauschwert ${fmt(px)} € je Aktie, keine Barabfindung)`
        : `Alle verbliebenen Aktionäre werden mit ${fmt(px)} € je Aktie abgefunden`;
    const idxTxt = idx?.replacement ? ` ${idx.replacementName} rückt in den WIBO-10 nach.` : '';
    const title = `Rückzug von der Börse: ${s.name} (${sym}) wird nicht mehr gehandelt – ${rText}${why ? ` (${why})` : ''}. ${payTxt}.${idxTxt}`;
    g.addNews({ id: `delist-${ts}-${sym}`, title, source: 'Börse Wiborien', real: false, sentiment: reason === 'insolvency' ? -0.6 : 0, sectors: [s.sector], symbol: sym, affected: [sym, ...(idx?.replacement ? [idx.replacement] : [])], ts }, false);
    // Ad-hoc-Mitteilung der Firma (firmpress.js); Insolvenz und Fusion haben schon ihre eigene Mitteilung
    if (reason !== 'insolvency' && reason !== 'merger') g.firmPress?.release(s, { kind: 'delist', level: 'adhoc', newsId: `delist-${ts}-${sym}`, facts: { reason: rText, ...(px > 0 ? { price: px } : {}) } });
    g.log('corporate', title, { symbol: sym });
    corp?.note?.(s, title);
    g.chronicle?.add?.(sym, { kind: 'delist', title: `Rückzug von der Börse – ${rText}`, text: `${why ? `${why}. ` : ''}${payTxt}.${idxTxt}`, ts, data: { reason, price: px, by, ...(byName ? { byName } : {}) } });
    const rec = { day: g.day, ts, symbol: sym, name: s.name, sector: s.sector, reason, price: px, why: s.delisted.why, by, ...(byName ? { byName: String(byName) } : {}), accounts, paid: r2(paid), replacement: idx?.replacement ?? null, battles };
    this.history.unshift(rec);
    if (this.history.length > HISTORY_MAX) this.history.length = HISTORY_MAX;
    g.metaDirty = true;
    g.broadcast?.({ type: 'delisted', symbol: sym, name: s.name, reason, price: px, day: g.day, ts });
    return { ...rec, derivs, index: idx ? { before: idx.before, after: idx.after } : null };
  }

  /** Anleihe eines abgewickelten Emittenten einstellen (Positionen sind schon zum Restwert abgewickelt) */
  delistBond(b, price) {
    if (!b || b.delisted) return;
    const g = this.g;
    b.delisted = { day: g.day, ts: g.clock.now(), reason: 'insolvency', price: r2(price), last: b.last };
    Object.assign(b, { last: r2(price), close: r2(price), fair: r2(price), volaEndsAt: 0, indicative: null });
    b.book.removeWhere(() => true, 'cancelled');
    g.ex.condOrders = g.ex.condOrders.filter((c) => c.symbol !== b.symbol);
    for (const p of g.players.values()) {
      if (!p.watch?.includes(b.symbol) && !p.alerts?.some((x) => x.symbol === b.symbol)) continue;
      p.watch = (p.watch ?? []).filter((x) => x !== b.symbol);
      p.alerts = (p.alerts ?? []).filter((x) => x.symbol !== b.symbol);
      g.markDirty(p);
    }
    g.metaDirty = true;
  }

  /** Hinweis für Aktienseite, Journal und Fehlermeldungen */
  info(s) {
    const d = s?.delisted;
    if (!d) return null;
    const byName = d.byName ?? (d.by ? this.g.stocks.get(d.by)?.name ?? this.g.players.get(d.by)?.name ?? d.by : null);
    return { day: d.day, ts: d.ts, reason: d.reason, reasonText: reasonText(d.reason, byName), price: d.price, why: d.why ?? '', by: d.by ?? null, byName, last: d.last ?? null };
  }

  /** Klare Fehlermeldung für Orders und Aktionen auf eine eingestellte Aktie */
  error(s) {
    const d = s.delisted;
    return `${s.name} (${s.symbol}) wurde am Handelstag ${d.day} von der Börse genommen (${reasonText(d.reason, d.byName)}) – kein Handel mehr möglich.`;
  }

  /** Liste für Ansichten (z. B. Unternehmenschronik, Admin) */
  view() { return { history: this.history.slice(0, 20) }; }
}

export { pctTxt };
