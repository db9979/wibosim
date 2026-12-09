// Erfolge – sorgen für Langzeitmotivation über Saisons hinweg (bleiben beim Saison-Reset erhalten).
export const ACHIEVEMENTS = {
  first_trade:   { icon: 'target', title: 'Erster Trade',        desc: 'Führe deinen ersten Trade aus' },
  trades_100:    { icon: 'bolt', title: 'Daytrader',            desc: '100 Trades in einer Saison' },
  trades_1000:   { icon: 'chip', title: 'Hochfrequenz',         desc: '1.000 Trades in einer Saison' },
  diversified:   { icon: 'pie', title: 'Diversifiziert',       desc: 'Halte gleichzeitig Aktien aus 5 Sektoren' },
  return_10:     { icon: 'chart-up', title: 'Zweistellig',          desc: '+10 % Rendite in einer Saison (zu einem Handelsschluss)' },
  return_50:     { icon: 'rocket', title: 'Raketenstart',         desc: '+50 % Rendite in einer Saison (zu einem Handelsschluss)' },
  millionaire:   { icon: 'moneybag', title: 'Millionär',            desc: 'Depotwert über 1.000.000 €' },
  drawdown:      { icon: 'bandage', title: 'Lehrgeld',             desc: 'Erleide einen Drawdown von 25 %' },
  comeback:      { icon: 'refresh', title: 'Comeback',             desc: 'Komm nach −20 % wieder ins Plus' },
  voter:         { icon: 'ballot', title: 'Wähler',               desc: 'Stimme bei 10 Gesetzesvorlagen ab' },
  short_profit:  { icon: 'bear', title: 'Bär',                  desc: 'Schließe einen Leerverkauf mit Gewinn' },
  margin_call:   { icon: 'chart-down', title: 'Margin Call',          desc: 'Werde zwangsweise glattgestellt – passiert den Besten' },
  dividend_5:    { icon: 'euro', title: 'Dividendenjäger',      desc: 'Kassiere 5 Dividendenzahlungen' },
  risk_manager:  { icon: 'shield-check', title: 'Risikomanager',        desc: 'Lass dich von einem Stop-Loss vor Schlimmerem bewahren' },
  battle_win:    { icon: 'swords', title: 'Duellant',             desc: 'Gewinne ein Battle' },
  battle_10:     { icon: 'medal', title: 'Gladiator',            desc: 'Gewinne 10 Battles' },
  elo_1200:      { icon: 'crown', title: 'Meisterhändler',       desc: 'Erreiche eine Battle-Elo von 1.200' },
  season_gold:   { icon: 'medal-1', title: 'Saisonsieger',         desc: 'Platz 1 am Saisonende' },
  season_silver: { icon: 'medal-2', title: 'Vizemeister',          desc: 'Platz 2 am Saisonende' },
  season_bronze: { icon: 'medal-3', title: 'Podium',               desc: 'Platz 3 am Saisonende' },
  tournament_win:{ icon: 'trophy', title: 'Turniersieger',        desc: 'Gewinne ein Turnier im K.-o.-System' },
  networker:     { icon: 'handshake', title: 'Netzwerker',           desc: 'Ein eingeladener Freund hat seinen ersten Handel gemacht' },
  networker_3:   { icon: 'network', title: 'Netzwerker II',        desc: 'Drei eingeladene Freunde handeln aktiv' },
  networker_10:  { icon: 'globe', title: 'Netzwerker III',       desc: 'Zehn eingeladene Freunde handeln aktiv' },
  lever_first:   { icon: 'bolt', title: 'Hebel angesetzt',      desc: 'Kaufe dein erstes Hebelprodukt (Optionsschein oder Turbo)' },
  lever_double:  { icon: 'chart-up', title: 'Verdoppelt',           desc: 'Verkaufe ein Hebelprodukt zum doppelten Einstandskurs oder mehr' },
  lever_ko:      { icon: 'flame', title: 'Ausgeknockt',          desc: 'Erlebe einen Knock-out – Hebel wirkt in beide Richtungen' },
  // ---- Firmenleben: Börsengang, Kapitalmaßnahmen, Rückzug (group = eigener Abschnitt in der Erfolgsübersicht)
  ipo_first:     { icon: 'ticket', title: 'Zeichnungsschein',     desc: 'Erhalte bei einem Börsengang eine Zuteilung – die Glocke läutet auch für dich', group: 'corp' },
  ipo_5:         { icon: 'ticket', title: 'Emissionsprofi',       desc: 'Erhalte bei fünf verschiedenen Börsengängen eine Zuteilung', group: 'corp' },
  ipo_rocket:    { icon: 'rocket', title: 'Frühstarter',          desc: 'Halte einen Börsenneuling mit Gewinn, während er binnen eines Spieljahres 50 % über seiner Erstnotiz steht', group: 'corp' },
  split_held:    { icon: 'pie', title: 'Geteilte Freude',      desc: 'Halte eine Aktie über einen Aktiensplit – gleicher Kuchen, mehr Stücke', group: 'corp' },
  spinoff_received:{ icon: 'gift', title: 'Ableger',            desc: 'Bekomme Aktien aus einer Abspaltung ins Depot gebucht', group: 'corp' },
  merger_converted:{ icon: 'handshake', title: 'Ja-Wort',       desc: 'Deine Aktien wurden bei einer Fusion in den neuen Konzern umgetauscht', group: 'corp' },
  delist_paid:   { icon: 'archive', title: 'Abgefunden',           desc: 'Erhalte eine Abfindung, wenn eine Aktie von der Börse genommen wird', group: 'corp' },
  squeeze_profit:{ icon: 'moneybag', title: 'Zitronenpresse',     desc: 'Lass dich beim Squeeze-out mit Gewinn hinausdrängen', group: 'corp' },
  squeeze_out:   { icon: 'crown', title: 'Alleineigentümer',     desc: 'Übernimm ein Unternehmen ganz: Squeeze-out nach deinem Angebot – die Aktie geht von der Börse', group: 'corp' },
  delist_zero:   { icon: 'trash', title: 'Wertpapier-Tapete',    desc: 'Halte Aktien bis zur Abwicklung – ausgebucht zu 0 €, aber immerhin schön gerahmt', group: 'corp' },
  sold_before_default:{ icon: 'alarm', title: 'Rettungsboot',   desc: 'Steige höchstens fünf Handelstage vor einer Insolvenz aus – mit Gewinn oder höchstens 10 % Verlust', group: 'corp' },
  short_default: { icon: 'bear', title: 'Pleitegeier',          desc: 'Halte einen Leerverkauf, bis die Firma abgewickelt wird – eingedeckt zu 0 €', group: 'corp' },
  turnaround_bet:{ icon: 'refresh', title: 'Wette auf die Wende', desc: 'Kaufe eine Firma im Niedergang und halte sie, bis sie in derselben Saison in die Erneuerung kommt', group: 'corp' },
  activist_win:  { icon: 'flag', title: 'Aktionärsstimme',      desc: 'Setze mit einer eigenen Aktionärskampagne (allein oder für deinen Clan) eine Forderung bei einer Computerfirma durch', group: 'corp' },
  corp_chronicler:{ icon: 'book', title: 'Wirtschaftshistoriker', desc: 'Sammle fünf Erfolge aus dem Firmenleben', group: 'corp' },
  // ---- Unternehmer (Spielerfirmen, firm.js / firmgov.js)
  firm_listed:   { icon: 'rocket', title: 'Glockenläuten',        desc: 'Bring deine eigene Firma an die Börse (als Gründer oder Mitgründer)', group: 'firm' },
  firm_dividend: { icon: 'dividend', title: 'Erste Ausschüttung', desc: 'Deine Firma zahlt ihre erste Dividende an die Aktionäre', group: 'firm' },
  firm_mid:      { icon: 'chart-up', title: 'Aufsteiger',          desc: 'Deine Firma steigt in den WIBO-Mid auf', group: 'firm' },
  firm_top:      { icon: 'crown', title: 'Unternehmer der Saison', desc: 'Platz 1 der Unternehmer-Rangliste am Saisonende – mit Eintrag in der Ruhmeshalle', group: 'firm' },
  mentor_ipo:    { icon: 'cap', title: 'Mentor',               desc: 'Ein Startup, das du als Mentor begleitet hast, geht an die Börse', group: 'firm' },
  mentee_ipo:    { icon: 'rocket', title: 'Gut beraten',       desc: 'Bring dein Startup mit Mentor an die Börse', group: 'firm' },
  onboarding:    { icon: 'cap', title: 'Gut gestartet',        desc: 'Schließe alle Aufgaben des geführten Einstiegs in deinen ersten Handelstagen ab' },
  boersenprofi:  { icon: 'crown', title: 'Börsenprofi',          desc: 'Erreiche Stufe 10 – alle Freischaltungen geschafft' },
  // ---- Sonderereignisse (specialevents.js): Sonderturniere am Wochenende, Saisonfinale-Woche
  evt_special_play: { icon: 'ticket', title: 'Sonderschicht',    desc: 'Nimm an einem Sonderturnier teil' },
  evt_special_win:  { icon: 'trophy', title: 'Sonderpokal',      desc: 'Gewinne ein Sonderturnier' },
  evt_special_all:  { icon: 'crown',  title: 'Allrounder',       desc: 'Gewinne ein Sonderturnier in jeder der drei Wochenend-Arten (Krypto, Montags-Tipp, Wochenend-Portfolio) oder in jedem der drei Sondermodi' },
  evt_final_podium: { icon: 'flag',   title: 'Endspurt',         desc: 'Belege Platz 1 bis 3 in der Wertung der Saisonfinale-Woche' },
  evt_final_win:    { icon: 'medal-1', title: 'Finalsieger',     desc: 'Gewinne die Wertung der Saisonfinale-Woche' },
  // ---- Saisonziele (seasongoals.js)
  goal_first:       { icon: 'flag',   title: 'Zielstrebig',      desc: 'Erreiche ein selbst gewähltes Saisonziel' },
  goal_double:      { icon: 'target', title: 'Doppelt hält besser', desc: 'Erreiche zwei Saisonziele in derselben Saison' },
  goal_five:        { icon: 'crown',  title: 'Planerfüller',     desc: 'Erreiche insgesamt fünf Saisonziele' },
};

/** Handelstage vor einer Insolvenz, in denen ein Ausstieg als „rechtzeitig“ gilt */
export const SOLD_BEFORE_DAYS = 5;
/** „kleiner Verlust“ beim rechtzeitigen Ausstieg: höchstens so viel vom Einstand */
export const SOLD_BEFORE_MAX_LOSS = 0.10;
/** so viele Erfolge aus dem Firmenleben für „Wirtschaftshistoriker“ */
export const CORP_CHRONICLER_N = 5;
const IPO_TIERS = [[1, 'ipo_first'], [5, 'ipo_5']];

import { SECTOR_OF } from './world.js';

/**
 * Liefert IDs der Erfolge, die jetzt erfüllt sind (Engine filtert bereits freigeschaltete).
 * Renditeerfolge (Zweistellig, Raketenstart, Millionär) zählen nur zum Handelsschluss (atClose): Zwischendurch können
 * dünne Abend- und Wochenendkurse, Krypto-Spitzen oder ein kurzer Kursausreißer den Depotwert für Minuten über die
 * Schwelle heben – „+10 % in einer Saison“ soll ein Depotwert sein, der an einem Schluss auch so dasteht.
 */
export function checkAchievements(p, equity, startCash, { atClose = false } = {}) {
  const out = [];
  const ret = equity / startCash - 1;
  if (p.trades >= 1) out.push('first_trade');
  if (p.trades >= 100) out.push('trades_100');
  if (p.trades >= 1000) out.push('trades_1000');
  const sectors = new Set(Object.keys(p.positions).filter((s) => p.positions[s].qty > 0).map((s) => SECTOR_OF[s]));
  if (sectors.size >= 5) out.push('diversified');
  if (atClose && ret >= 0.10) out.push('return_10');
  if (atClose && ret >= 0.50) out.push('return_50');
  if (atClose && equity >= 1_000_000) out.push('millionaire');
  if (p.peakEquity && equity <= p.peakEquity * 0.75) out.push('drawdown');
  if (ret <= -0.20) p.wasDown20 = true;
  if (p.wasDown20 && ret > 0) out.push('comeback');
  if ((p.votes ?? 0) >= 10) out.push('voter');
  return out;
}

/**
 * Ereignis-Haken für Erfolge rund um das Firmenleben. Module, die ein spielerbezogenes Ereignis auslösen, rufen
 * defensiv `g.achievements?.onEvent?.(wer, kind, data)` auf – `wer` darf Spielerobjekt, Spieler-ID oder Name sein
 * (Battle-Depots: das Konto mit `owner`; Clan-Fonds zählen nicht). Freigeschaltet wird über `g.unlock` (dort auch
 * Schutz vor doppelter Vergabe, Persistenz, Mitteilung).
 *
 * kinds:
 *  ipoSubscribed   {symbol, qty, price, id}       Zuteilung bei einem Börsengang (ipo.js)
 *  delistPaid      {symbol, reason, pnl, qty, price}  Position beim Rückzug glattgestellt (delist.js; qty < 0 = Leerverkauf)
 *  soldBeforeDefault {symbol, days, pnl, pnlPct}  rechtzeitig vor der Insolvenz verkauft (aus onDefault)
 *  splitHeld       {symbol, ratio}                Aktie über einen Split gehalten
 *  spinoffReceived {symbol, from, qty}            Aktien aus einer Abspaltung erhalten
 *  mergerConverted {from, to, qty}                Aktien bei einer Fusion umgetauscht
 *  squeezeOut      {symbol, price, pct, pay}      Squeeze-out als Hauptaktionär verlangt (holdings.js)
 *  turnaroundBet   {symbol}                       im Niedergang gekauft, gehalten bis zur Erneuerung (npcstrat.js)
 *  firmListed / firmDividend / firmMid / firmTop {symbol}  eigene Firma: Börsengang, erste Dividende, WIBO-Mid, Platz 1
 *  mentorIpo / menteeIpo {symbol}                  Börsengang eines betreuten Startups (firmnet.js)
 */
export class AchievementHooks {
  constructor(g) {
    this.g = g;
    this.firstQuote = new Map();    // Symbol → Eröffnungskurs am ersten Handelstag (aus den Tagesbalken, nur im Speicher)
  }

  /** Spieler zu Objekt/ID/Name; Battle-Konto → Besitzer; Clan-Fonds → null */
  player(who) {
    const g = this.g;
    if (!who) return null;
    if (typeof who === 'object') {
      if (who.kind === 'fund') return null;
      if (g.players.get(who.id) === who) return who;
      return who.owner ? g.players.get(who.owner) ?? null : null;
    }
    return g.players.get(String(who)) ?? g.byName?.(String(who)) ?? null;
  }

  onEvent(who, kind, data = {}) {
    const p = this.player(who);
    if (!p || p.banned) return [];
    const got = [];
    const give = (id) => { if (!p.achievements.includes(id)) { this.g.unlock(p, id); if (p.achievements.includes(id)) got.push(id); } };
    switch (kind) {
      case 'ipoSubscribed': case 'ipoAllocated': {
        if (!((data.qty ?? 1) > 0)) break;
        const key = String(data.id ?? data.symbol ?? '');
        const st = (p.achStats ??= {});
        st.ipos = [...new Set([...(st.ipos ?? []), key].filter(Boolean))].slice(-20);
        this.g.markDirty(p);
        for (const [n, id] of IPO_TIERS) if (st.ipos.length >= n) give(id);
        break;
      }
      case 'delistPaid': {
        const qty = Number(data.qty ?? 0), px = Number(data.price ?? 0), pnl = Number(data.pnl ?? 0);
        if (qty > 0 && px > 0) give('delist_paid');
        if (qty > 0 && px > 0 && (data.reason === 'takeover' || data.reason === 'squeeze') && pnl > 0) give('squeeze_profit');
        if (qty > 0 && px <= 0) give('delist_zero');
        if (qty < 0 && data.reason === 'insolvency' && px <= 0) give('short_default');
        break;
      }
      case 'soldBeforeDefault': give('sold_before_default'); break;
      case 'squeezeOut': give('squeeze_out'); break;
      case 'turnaroundBet': give('turnaround_bet'); break;
      case 'campaignWin': give('activist_win'); break;
      case 'splitHeld': give('split_held'); break;
      case 'spinoffReceived': give('spinoff_received'); break;
      case 'mergerConverted': give('merger_converted'); break;
      case 'firmListed': give('firm_listed'); break;
      case 'firmDividend': give('firm_dividend'); break;
      case 'firmMid': give('firm_mid'); break;
      case 'firmTop': give('firm_top'); break;
      case 'mentorIpo': give('mentor_ipo'); break;
      case 'menteeIpo': give('mentee_ipo'); break;
      default: return [];
    }
    if (got.length && this.#chronicler(p)) got.push('corp_chronicler');
    return got;
  }

  /**
   * Insolvenz einer Aktie (credit.js, vor dem Glattstellen): Wer die Aktie in den letzten SOLD_BEFORE_DAYS
   * Handelstagen verkauft hat, sie jetzt nicht mehr hält und dabei höchstens SOLD_BEFORE_MAX_LOSS verloren hat,
   * bekommt „Rettungsboot“. Grundlage ist das Journal (gespeicherte und noch nicht geschriebene Fills).
   */
  onDefault(s) {
    const g = this.g;
    if (!s?.symbol) return;
    const since = this.#dayStartTs(g.day - SOLD_BEFORE_DAYS);
    const rows = [];
    try { rows.push(...(g.store?.sellsSince?.(s.symbol, since) ?? [])); } catch { /* ohne Speicher */ }
    for (const f of g.pendingFills ?? []) if (f.symbol === s.symbol && f.side === 'sell' && (f.kind ?? 'trade') === 'trade' && f.ts >= since) rows.push(f);
    const byOwner = new Map();
    for (const f of rows) {
      const acc = g.account(f.account);
      if (!acc || acc.kind === 'fund' || (acc.positions[s.symbol]?.qty ?? 0) > 0) continue;   // noch investiert → nicht „ausgestiegen“
      const cost = f.qty * f.price - f.realized;
      const x = byOwner.get(f.owner) ?? { pnl: 0, cost: 0 };
      x.pnl += f.realized; x.cost += Math.max(0, cost);
      byOwner.set(f.owner, x);
    }
    for (const [owner, x] of byOwner) {
      const pct = x.cost > 0 ? x.pnl / x.cost : 0;
      if (x.cost > 0 && pct >= -SOLD_BEFORE_MAX_LOSS) this.onEvent(owner, 'soldBeforeDefault', { symbol: s.symbol, days: SOLD_BEFORE_DAYS, pnl: x.pnl, pnlPct: pct });
    }
  }

  /** Zeitpunkt, ab dem ein Handelstag zählt (Schluss des Vortags laut Tagesbalken; sonst grob über die Taglänge) */
  #dayStartTs(day) {
    const g = this.g;
    let ts = null;
    try { ts = g.store?.dayCloseTs?.(day - 1) ?? null; } catch { /* egal */ }
    if (Number.isFinite(ts)) return ts;
    const span = g.clock?.turbo ? g.cfg.dayMs : 86_400_000;
    return g.clock.now() - (SOLD_BEFORE_DAYS + 1) * span;
  }

  /** regelmäßig je Spieler (game.js #periodic): Börsenneuling mit +50 % seit Erstnotiz im Depot */
  periodic(p) {
    if (p.achievements.includes('ipo_rocket')) return;
    const g = this.g;
    for (const [sym, pos] of Object.entries(p.positions ?? {})) {
      if (!(pos.qty > 0)) continue;
      const s = g.stocks.get(sym);
      if (!s?.ipo || s.delisted || !(g.day > s.ipo.day) || g.day - s.ipo.day > g.cfg.daysPerYear) continue;
      const first = this.#firstQuote(s);
      if (first > 0 && s.last >= first * 1.5 && s.last > pos.avgCost) { this.g.unlock(p, 'ipo_rocket'); this.#chronicler(p); return; }
    }
  }

  /** „Wirtschaftshistoriker“ prüfen; true, wenn gerade freigeschaltet */
  #chronicler(p) {
    if (p.achievements.includes('corp_chronicler')) return false;
    const n = p.achievements.filter((id) => ACHIEVEMENTS[id]?.group === 'corp' && id !== 'corp_chronicler').length;
    if (n >= CORP_CHRONICLER_N) this.g.unlock(p, 'corp_chronicler');
    return p.achievements.includes('corp_chronicler');
  }

  #firstQuote(s) {
    if (this.firstQuote.has(s.symbol)) return this.firstQuote.get(s.symbol);
    let first = null;
    try { first = this.g.store?.dailyBarsFrom?.(s.symbol, s.ipo.day)?.[0]?.o ?? null; } catch { /* egal */ }
    if (first > 0) this.firstQuote.set(s.symbol, first);
    return first;
  }
}

/** Text der Erfolgs-Meldung (Posteingang und E-Mail) */
export const achievementText = (a, xp = 25) => `Aufgabe „${String(a?.desc ?? '').replace(/\.$/, '')}“ erfüllt – dafür gibt es ${xp} XP.`;
