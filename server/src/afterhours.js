// Feierabend: alles, was nach Börsenschluss und am Wochenende Spaß macht und auf den nächsten Handelstag vorbereitet.
//  – Watchlist und Kursalarme (Börsenwerte im Börsenhandel, ab der Eröffnung; WiboCoin rund um die Uhr – offex.js)
//  – Plan für den nächsten Handelstag: gesammelte Auktionsorders, Alarme, Termine der eigenen Werte
//  – Wochenrückblick nach dem letzten Handelstag der Woche (Rendite, beste/schlechteste Trades, Vergleich mit
//    Index und Rivalen)
//  – Clan-Wochenziel „Feierabend“: Tipps, HV-Stimmen und Abendtrades der Mitglieder zählen gemeinsam
//  – Krypto-Wochenende: am Wochenende ist bei WiboCoin mehr los
import { uid, fmt, rnd } from './util.js';
import { pctTxt } from './inboxtext.js';
import { analyzeTrades } from './tradejournal.js';
import { indication, afterView, sessionChangePct } from './offex.js';
import { isPctAlert, makePctAlert, parsePct, pctAlertHit, pctAlertText, COST_DIRS } from '../public/js/pctalertcore.js';

const MAX_ALERTS = 20, MAX_WATCH = 30, MAX_NOTE = 120;
/** Notiz zu einem Kursalarm: eine Zeile, ohne Steuerzeichen, höchstens 120 Zeichen */
const alertNote = (n) => String(n ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE);
const WEEKEND_CRYPTO = [
  { title: 'Wochenend-Rallye: Kleinanleger kaufen WiboCoin, während die Börse schläft', size: 0.2 },
  { title: 'Sonntagsflaute am Kryptomarkt: WiboCoin rutscht in dünnem Handel ab', size: -0.18 },
  { title: 'Gerücht am Wochenende: Großer Online-Händler prüft Zahlungen mit WiboCoin', size: 0.24 },
  { title: 'Wochenend-Panne: Wallet-Anbieter stundenlang offline – WiboCoin unter Druck', size: -0.22 },
];
const CLAN_GOAL = { tip: 2, agm: 3, evening: 1 };   // Punkte je Aktivität

/**
 * Einmalige Reparatur (0.105.1): Der Wochenrückblick der Woche, in der die Saison 2 begann (Neuaufsetzen mit Vorjahr),
 * entstand noch mit der alten Rechnung – WIBO-10 seit Montag der Vorwelt, bester Trade samt Ausführungen vor dem
 * Saisonstart, Rivalen ohne Ranglisten-Filter. Index, Trades und Ergebnis werden ab Saisonstart neu gerechnet; der
 * Rivalenvergleich lässt sich für den damaligen Schluss nicht mehr rekonstruieren und entfällt.
 * @returns {number} Zahl der korrigierten Rückblicke
 */
export function repairWeekRecaps(g) {
  g.repairs ??= {};
  if (g.repairs.weekRecap) return 0;
  g.repairs.weekRecap = Date.now();
  const at = g.season?.startedAt, c = g.clock;
  if (!at || !c?.localDay) return 0;
  let days = [];
  try { days = g.store?.dayTimes?.() ?? []; } catch { days = []; }
  const hist = g.indices?.st?.hist?.WIBO10 ?? [];
  const i0 = g.review?.state?.n === g.season.n ? g.review.state.i0 : null;
  let n = 0;
  for (const p of g.players.values()) {
    const r = p.weekRecap;
    if (!r || r.sinceSeason || !(r.ts >= at) || c.localDay(r.ts).week !== c.localDay(at).week) continue;
    const day = days.filter((x) => x.ts <= r.ts).reduce((m, x) => (m === null || x.day > m ? x.day : m), null);
    const close = day === null ? null : hist.find(([d]) => d === day)?.[1] ?? null;
    r.index = i0 > 0 && close > 0 ? (close / i0 - 1) * 100 : null;
    let fills = [];
    try { fills = (g.store?.fillsSince?.(p.id, at) ?? []).filter((f) => f.ts <= r.ts); } catch { fills = []; }
    const a = analyzeTrades(fills, { account: p.id });
    r.best = a.best ? { symbol: a.best.symbol, realized: a.best.pnl } : null;
    r.worst = a.worst ? { symbol: a.worst.symbol, realized: a.worst.pnl } : null;
    r.trades = a.closed;
    r.sinceSeason = true;
    r.rivals = 0; r.rivalsBeaten = 0; r.topRival = null;
    g.markDirty?.(p);
    n++;
  }
  if (n) console.log(`[wochenrückblick] ${n} Rückblicke der Startwoche ab Saisonstart neu gerechnet`);
  return n;
}

export class AfterHours {
  constructor(g, saved) {
    this.g = g;
    this.state = { clanWeek: null, clan: {}, lastWeekly: null, weekStartIndex: null, weekKey: null, ...(saved ?? {}) };
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return this.state; }

  // ================================================================ Watchlist & Kursalarme
  toggleWatch(p, symbol) {
    if (!this.g.stocks.has(symbol)) throw new Error('Unbekanntes Wertpapier');
    p.watch ??= [];
    if (this.g.stocks.get(symbol).delisted && !p.watch.includes(symbol)) throw new Error(this.g.delist.error(this.g.stocks.get(symbol)));
    if (p.watch.includes(symbol)) p.watch = p.watch.filter((x) => x !== symbol);
    else { if (p.watch.length >= MAX_WATCH) throw new Error(`Höchstens ${MAX_WATCH} Werte auf der Watchlist`); p.watch.push(symbol); }
    this.g.markDirty(p);
    return { watch: p.watch };
  }

  /** Alarmkurs prüfen und runden (gleiche Regeln für Neu und Ändern) */
  #alertPrice(s, price) {
    price = Math.round(Number(String(price ?? '').replace(',', '.')) * 100) / 100;
    if (!(price > 0)) throw new Error('Ungültiger Kurs');
    if (Math.abs(price / s.last - 1) < 0.001) throw new Error('Der Alarmkurs liegt praktisch beim aktuellen Kurs');
    if (Math.abs(price / s.last - 1) > 0.5) throw new Error('Alarmkurs höchstens 50 % vom aktuellen Kurs entfernt');
    return price;
  }

  addAlert(p, { symbol, price, note, mode, pct, dir } = {}) {
    const s = this.g.stocks.get(String(symbol ?? ''));
    if (!s) throw new Error('Unbekanntes Wertpapier');
    if (s.delisted) throw new Error(this.g.delist.error(s));
    // Prozent-Alarm (seit Kauf / Tagesbewegung, pctalertcore.js) oder klassischer €-Alarm
    const pa = mode && mode !== 'price' ? makePctAlert({ mode, pct, dir }, p.positions?.[s.symbol]) : null;
    if (!pa) price = this.#alertPrice(s, price);
    p.alerts ??= [];
    if (p.alerts.length >= MAX_ALERTS) throw new Error(`Höchstens ${MAX_ALERTS} Kursalarme`);
    const a = pa ? { id: uid(3), symbol: s.symbol, ...pa, ts: this.g.clock.now() } : { id: uid(3), symbol: s.symbol, price, dir: price > s.last ? 'above' : 'below', ts: this.g.clock.now() };
    const n = alertNote(note);
    if (n) a.note = n;
    p.alerts.push(a);
    this.g.markDirty(p);
    if (!p.rival) this.g.prog?.event?.(p, 'alert');   // Tagesaufgabe „Kursalarm setzen“ (progress.js)
    return { alerts: p.alerts };
  }

  /** Alarm ändern: neuer Kurs (Richtung ergibt sich neu aus dem aktuellen Kurs) und/oder Notiz */
  editAlert(p, { id, price, note, pct, dir } = {}) {
    const a = (p.alerts ?? []).find((x) => x.id === String(id ?? ''));
    if (!a) throw new Error('Diesen Kursalarm gibt es nicht mehr – vielleicht hat er gerade ausgelöst');
    const s = this.g.stocks.get(a.symbol);
    if (!s) throw new Error('Unbekanntes Wertpapier');
    if (isPctAlert(a)) {
      if (pct !== undefined && pct !== null && pct !== '') { a.pct = parsePct(pct); delete a.firedDay; }
      if (a.mode === 'cost' && COST_DIRS.includes(dir)) a.dir = dir;
    } else if (price !== undefined && price !== null && price !== '') {
      const v = this.#alertPrice(s, price);
      a.price = v;
      a.dir = v > s.last ? 'above' : 'below';
    }
    if (note !== undefined) { const n = alertNote(note); if (n) a.note = n; else delete a.note; }
    a.edited = this.g.clock.now();
    this.g.markDirty(p);
    return { alerts: p.alerts };
  }

  delAlert(p, id) {
    p.alerts = (p.alerts ?? []).filter((a) => a.id !== String(id ?? ''));
    this.g.markDirty(p);
    return { alerts: p.alerts };
  }

  /** nach der Eröffnungsauktion (game/day.js): Alarme sofort mit dem Eröffnungskurs prüfen */
  onOpen() { this.#checkAlerts(true); }

  /**
   * Kursalarme prüfen. Börsenwerte nur im Börsenhandel: Abendkurse und der stehende Kurs der Nacht lösen nichts aus, eine
   * Lücke über den Alarmkurs meldet sich mit dem Eröffnungskurs (offex.js). Krypto rund um die Uhr.
   */
  #checkAlerts(open = false) {
    const g = this.g;
    const live = g.market.phase === 'continuous';
    for (const p of g.players.values()) {
      if (!p.alerts?.length) continue;
      const keep = [];
      for (const a of p.alerts) {
        const s = g.stocks.get(a.symbol);
        if (!s) continue;
        if (!s.allDay && !live) { keep.push(a); continue; }
        if (isPctAlert(a)) { if (!this.#pctHit(p, a, s, open) || a.mode === 'day') keep.push(a); continue; }
        const hit = a.dir === 'above' ? s.last >= a.price : s.last <= a.price;
        if (!hit) { keep.push(a); continue; }
        const where = open && !s.allDay ? ' zur Eröffnung' : '';
        g.notify(p.id, { kind: 'alert', title: `Kursalarm ${s.symbol}: ${fmt(s.last)} €${where}`, text: `${s.name} ist ${a.dir === 'above' ? 'über' : 'unter'} ${fmt(a.price)} € ${a.dir === 'above' ? 'gestiegen' : 'gefallen'}.${a.note ? ` Deine Notiz: ${a.note}` : ''}`, action: { symbol: s.symbol } });
        g.sendTo(p.id, { type: 'alert', symbol: s.symbol, price: s.last, target: a.price, dir: a.dir, ...(a.note ? { note: a.note } : {}) });
        // für „Mein Tag“: ausgelöste Alarme des Handelstags (Im Blick behalten)
        p.alertHits = [...(p.alertHits ?? []).filter((x) => x.day === g.day), { id: a.id, symbol: s.symbol, price: s.last, target: a.price, dir: a.dir, day: g.day }].slice(-10);
      }
      if (keep.length !== p.alerts.length) { p.alerts = keep; g.markDirty(p); }
    }
  }

  /** Prozent-Alarm prüfen und melden (gleiche Wege wie der €-Alarm: notify → Hinweis-Einstellungen, Kategorie Kursalarme) */
  #pctHit(p, a, s, open = false) {
    const g = this.g;
    const pos = p.positions?.[s.symbol] ?? null;
    const hit = pctAlertHit(a, s, pos, g.day);
    if (!hit) return false;
    const where = open && !s.allDay ? ' zur Eröffnung' : '';
    const msg = pctAlertText(a, s, hit, { short: (pos?.qty ?? 0) < 0 });
    g.notify(p.id, { kind: 'alert', title: msg.title + where, text: `${msg.text}${a.note ? ` Deine Notiz: ${a.note}` : ''}`, action: { symbol: s.symbol } });
    g.sendTo(p.id, { type: 'alert', symbol: s.symbol, price: s.last, target: hit.target, dir: hit.dir, mode: a.mode, pct: a.pct, ...(a.dir ? { pdir: a.dir } : {}), move: Math.round(hit.move * 100) / 100, ...(a.note ? { note: a.note } : {}) });
    p.alertHits = [...(p.alertHits ?? []).filter((x) => x.day === g.day), { id: a.mode === 'day' ? `${a.id}-${g.day}` : a.id, symbol: s.symbol, price: s.last, target: hit.target, dir: hit.dir, day: g.day, text: msg.text }].slice(-10);
    if (a.mode === 'day') { a.firedDay = g.day; g.markDirty(p); }
    return true;
  }

  // ================================================================ Plan für den nächsten Handelstag
  plan(p) {
    const g = this.g;
    const orders = g.ex.ordersOf(p.id).map((o) => {
      const s = g.stocks.get(o.symbol);
      return { symbol: o.symbol, side: o.side, qty: o.qty - (o.filled ?? 0), type: o.type, price: o.price ?? o.limit ?? null, trigger: o.kind === 'cond' ? g.ex.condTrigger(o) : null, kind: o.kind, last: s?.last ?? null };
    });
    const held = new Set(Object.entries(p.positions).filter(([, x]) => x.qty !== 0).map(([k]) => k));
    const watch = (p.watch ?? []).map((sym) => {
      const s = g.stocks.get(sym);
      return s ? { symbol: sym, name: s.name, last: s.last, close: s.close ?? s.prevClose, change: Math.round(sessionChangePct(s) * 1e6) / 1e6, eveChange: afterView(s)?.change ?? null, ind: indication(g, s), held: held.has(sym) } : null;
    }).filter(Boolean);
    const mine = new Set([...held, ...(p.watch ?? [])]);
    const events = g.calendar().items.filter((i) => (i.symbol && mine.has(i.symbol)) || ['cb', 'macro', 'election'].includes(i.kind)).filter((i) => i.ts >= g.clock.now() - 3_600_000).slice(0, 12);
    return { orders, alerts: p.alerts ?? [], watch, events, recap: p.weekRecap ?? null, clan: this.clanView(p) };
  }

  // ================================================================ Wochenrückblick
  /** nach jedem Handelsschluss: letzter Handelstag der Woche? */
  onClose() {
    const g = this.g, c = g.clock;
    const st = g.phaseInfo ?? c.state();
    const thisWeek = c.localDay(g.clock.now() - 60_000).week, nextWeek = c.localDay(st.nextPreOpen + 60_000).week;
    if (c.turbo ? g.day % 5 !== 4 : thisWeek === nextWeek) return;
    if (this.state.lastWeekly === `${g.season.n}|${thisWeek}`) return;
    this.state.lastWeekly = `${g.season.n}|${thisWeek}`;
    this.#weekly();
  }

  /** Wochenbeginn: Indexstand merken */
  onNewDay() {
    const wk = this.g.clock.localDay().week;
    if (this.state.weekKey !== wk) { this.state.weekKey = wk; this.state.weekStartIndex = this.g.index().value; }
  }

  #weekly() {
    const g = this.g;
    const idx = g.index().value;
    // Saison in dieser Woche begonnen (Saisonwechsel, Neuaufsetzen der Börse): Depots starten mit dem Startkapital –
    // Index, Trades und Rendite zählen dann ab Saisonstart, nicht ab Montag (sonst Vorwochen- bzw. Vorwelt-Werte)
    const fresh = !!g.prog?.seasonStartedThisWeek?.();
    const i0 = fresh ? g.review?.state?.i0 ?? null : this.state.weekStartIndex;
    const idxWeek = i0 ? (idx / i0 - 1) * 100 : null;
    const ret = (p) => (g.equity(p) / Math.max(1, p.weekStartEquity ?? g.cfg.startCash) - 1) * 100;
    // Rivalen wie in der Wochenrangliste (progress.js): aktiv und mit genug Trades für die Wertung – sonst stünde hier
    // „4 von 7 Rivalen“, während die Rangliste nur sechs zeigt
    const minTr = g.cfg.minTradesRanked ?? 0;
    const rivals = [...g.players.values()].filter((p) => p.rival?.active && !p.banned && (p.trades ?? 0) >= minTr).map((p) => ({ name: p.name, pct: ret(p) })).sort((a, b) => b.pct - a.pct);
    const humans = [...g.players.values()].filter((p) => !p.rival && !p.banned && (p.trades ?? 0) > 0);
    const ranked = humans.map((p) => ({ p, pct: ret(p) })).sort((a, b) => b.pct - a.pct);
    const since = Math.max(g.clock.now() - (g.clock.turbo ? 5 * g.cfg.dayMs : 7 * 86_400_000), g.season?.startedAt ?? 0);
    for (const [i, { p, pct }] of ranked.entries()) {
      let fills = [];
      try { fills = g.store.fillsSince(p.id, since); } catch { /* egal */ }
      // gleiche Zählung wie die Trade-Auswertung im Depot (tradejournal.js): Teilausführungen einer Order = ein Trade,
      // Ergebnis nach der Verkaufsgebühr, nur Hauptdepot
      const a = analyzeTrades(fills, { account: p.id });
      const best = a.best ? { symbol: a.best.symbol, realized: a.best.pnl } : null;
      const worst = a.worst ? { symbol: a.worst.symbol, realized: a.worst.pnl } : null;
      const beat = rivals.filter((r) => pct > r.pct).length;
      const recap = {
        week: this.state.lastWeekly, ts: g.clock.now(), day: g.day, pct, index: idxWeek, rank: i + 1, of: ranked.length, trades: a.closed, sinceSeason: fresh || undefined,
        best, worst, rivalsBeaten: beat, rivals: rivals.length, topRival: rivals[0] ?? null,
      };
      p.weekRecap = recap;
      g.markDirty(p);
      const vsIdx = idxWeek === null ? '' : pct >= idxWeek ? ` – ${fmt(pct - idxWeek)} Prozentpunkte besser als der WIBO-10` : ` – der WIBO-10 war ${fmt(idxWeek - pct)} Prozentpunkte besser`;
      g.notify(p.id, {
        kind: 'weekly', title: `Deine Woche: ${pctTxt(pct)}${fresh ? ' seit Saisonstart' : ''}`,
        text: `Platz ${i + 1} von ${ranked.length} in dieser Woche${fresh ? ' (gezählt ab Saisonstart)' : ''}${vsIdx}.${best ? ` Bester Trade: ${best.symbol} +${fmt(best.realized)} €.` : ''}${worst ? ` Schlechtester: ${worst.symbol} −${fmt(Math.abs(worst.realized))} €.` : ''}${rivals.length ? ` Du hast ${beat} von ${rivals.length} Rivalen geschlagen.` : ''}`,
        action: { view: 'termine' },
      });
      try { g.pai?.weekLetter(p, recap, since); } catch (e) { console.warn('[wochenbrief]', e.message); }   // „Dein Depot diese Woche“ (playerai.js)
    }
  }

  // ================================================================ Clan-Wochenziel „Feierabend“
  #clanKey() { return `${this.g.season.n}|${this.g.clock.localDay().week}`; }
  /** Aktivität nach Börsenschluss (aus progress.event) */
  clanEvent(p, kind) {
    const pts = CLAN_GOAL[kind];
    if (!pts || p.rival) return;
    const c = this.g.clubs?.clubOf(p.id);
    if (!c) return;
    const key = this.#clanKey();
    if (this.state.clanWeek !== key) { this.state.clanWeek = key; this.state.clan = {}; }
    const st = (this.state.clan[c.id] ??= { pts: 0, by: {}, done: false });
    st.pts += pts;
    st.by[p.id] = (st.by[p.id] ?? 0) + pts;
    this.g.metaDirty = true;
    const goal = this.#goal(c);
    if (!st.done && st.pts >= goal) {
      st.done = true;
      for (const m of c.members) {
        const mp = this.g.players.get(m.id);
        if (!mp) continue;
        this.g.prog.addXp(mp, 60);
        this.g.notify(m.id, { kind: 'clan', title: `Clan-Wochenziel geschafft: +60 XP`, text: `„${c.name}“ war gemeinsam nach Börsenschluss aktiv – du bekommst +60 XP, wie alle im Clan.` });
      }
    }
  }
  #goal(c) { return 10 + 6 * Math.max(1, c.members.length); }
  clanView(p) {
    const c = this.g.clubs?.clubOf(p.id);
    if (!c) return null;
    const st = this.state.clanWeek === this.#clanKey() ? this.state.clan[c.id] : null;
    return { name: c.name, pts: st?.pts ?? 0, goal: this.#goal(c), done: !!st?.done, mine: st?.by?.[p.id] ?? 0, rules: 'Tipp 2 Punkte · HV-Stimme 3 Punkte · Abendtrade 1 Punkt' };
  }

  // ================================================================ Takt
  tick(dtMs) {
    const g = this.g;
    if (g.tickCount % 5 === 0) this.#checkAlerts();
    // Krypto-Wochenende: im Mittel etwa alle 8 Stunden ein Ereignis
    if (g.afterHours() === 'weekend' && this.cfg.weekendCrypto && Math.random() < dtMs / (8 * 3_600_000)) {
      // gedämpft (weekendCryptoScale): Wochenend-Stimmung, keine besondere Nachricht – WiboCoin bleibt übers Wochenende in
      // der Regel innerhalb von etwa ±10 % (docs/BALANCING.md, Abschnitt 30)
      g.assets.cryptoEvent(WEEKEND_CRYPTO[Math.floor(rnd(0, WEEKEND_CRYPTO.length))], this.cfg.weekendCryptoScale ?? 1);
    }
    // Wahlkampf am Wochenende: etwa alle 6 Stunden eine Kundgebung/Umfrage
    if (g.afterHours() === 'weekend' && Math.random() < dtMs / (6 * 3_600_000)) g.gov.weekendCampaign();
  }
}
