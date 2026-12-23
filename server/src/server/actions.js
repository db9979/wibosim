// Gemeinsame Aktionen für WebSocket, REST (/api/action/:name) und MCP (KI-Agenten): die Liste aller Spieler-Aktionen,
// welche davon nur lesen (READ_ONLY: keine Wiederholungssperre, während der Wartung erlaubt) und runAction als
// einziger Ausführungsweg (Wartungssperre, Bot-Erkennung, Freischaltungen, „Mein Tag“ auffrischen).
// Neue Aktionen: hier in ACTIONS eintragen (oder als Bündel aus dem eigenen Modul, z. B. clubActions); nur lesende
// zusätzlich in READ_ONLY.
import { VIOLATIONS } from '../regulator.js';
import { clubActions } from '../clubs.js';
import { fileThesis } from '../thesis.js';
import { tournamentActions } from '../tournaments.js';
import { evtActions } from '../specialevents.js';
import { expActions, EXP_READ } from '../experience.js';
import { unlActions } from '../unlocks.js';
import { firmActions, FIRM_READ } from '../firm.js';
import { factActions, FACT_READ } from '../steckbrief.js';
import { myTrades } from '../tradeoverlay.js';
import { portfolioMsg } from './tick.js';
import { clientCandles } from '../candlecap.js';
import { geoView } from '../geo.js';
import { sparkCloses } from '../sparks.js';
import { marketStats } from '../mstats.js';
import { setLook, lookView } from '../look.js';
import { badValues } from './security.js';

/**
 * Aktionen anlegen. guard = Bot-Erkennung (botguard.js).
 * @returns {{ACTIONS: Record<string, (p: any, m: any) => any>, READ_ONLY: Set<string>, MAINT_OK: Set<string>, maintBlocked: (name: string) => boolean, runAction: Function}}
 */
/** Klartext zu „Warum bewegt sich der Kurs?“ (marketwhy.js stockWhy); nur Aktien, Fehler brechen die Wertpapierseite nicht */
function safeWhy(game, sym, p) {
  if (game.stocks.get(sym)?.kind !== 'stock') return null;
  try { return game.mwhy?.stockWhy(sym, p ?? null) ?? null; } catch { return null; }
}

export function createActions({ game, guard }) {
  const need = (p) => { if (!p) throw new Error('Bitte anmelden'); return p; };

  /** Nur lesende Aktionen – alle anderen sind gegen doppelte Zustellung derselben reqId geschützt */
  const READ_ONLY = new Set(['portfolio', 'journal', 'company', 'chart', 'curve', 'candles', 'calendar', 'briefing', 'leaderboard', 'regulator',
    'parliament', 'government', 'battles', 'liveBattles', 'quests', 'league', 'inbox', 'profile', 'friends', 'comments', 'clans', 'clan', 'clanMarks',
    'tournaments', 'me', 'ipoList', 'formerList', 'chronicle', 'agmList', 'predictList', 'plan', 'analyses', 'population', 'todo', 'derivs', 'derivQuote', 'dmList', 'dmThread', 'seasonReview', 'rivalInterviews', 'coach', 'coachResult', 'paper', 'mktDoc', 'mktDocs', 'evtView', 'npcPress', 'npcPressList', 'npcCall', 'npcDesk']);
  READ_ONLY.add('tradeJournal');   // Trade-Auswertung (tradejournal.js)
  READ_ONLY.add('popAskLast');     // letztes Ergebnis von „Frag das Volk“ (popvoice.js)
  for (const a of EXP_READ) READ_ONLY.add(a);   // Saisonziele, eigene Leserbriefe (experience.js)
  READ_ONLY.add('myTrades');       // eigene Trades im Kurschart (tradeoverlay.js)
  READ_ONLY.add('drawings');       // Zeichnungen im Kurschart (chartdrawings.js)
  READ_ONLY.add('unlView');        // Freischaltungen (unlocks.js)
  READ_ONLY.add('net');            // Delta-Takt/Sichtbarkeit (Team Netz)
  READ_ONLY.add('portrait');       // Firmenporträt (portrait.js)
  READ_ONLY.add('geo');            // Karte von Wiborien (geo.js)
  READ_ONLY.add('sparks');         // Mini-Kurven der Depot-Positionen (sparks.js)
  READ_ONLY.add('mstats');         // Kennzahlen der Handelsansichten Liste, Terminal, Heatmap (mstats.js)
  READ_ONLY.add('career'); READ_ONLY.add('careerBoard');   // Karriere (career.js)
  READ_ONLY.add('myCerts');        // Urkunden (playerai.js)
  READ_ONLY.add('ipShare');        // Hinweis „gemeinsamer Anschluss“ (multiacct.js)
  READ_ONLY.add('lookView');       // Spielerfigur und Vitrine (look.js)
  READ_ONLY.add('marketWhy');      // Marktanalyse „Warum bewegt sich der Markt?“ (marketwhy.js)
  for (const a of FIRM_READ) READ_ONLY.add(a);   // Spielerfirmen: Ansicht, öffentliche Angaben (firm.js)
  for (const a of FACT_READ) READ_ONLY.add(a);   // Firmen-Steckbrief, Heute kompakt (steckbrief.js)
  /** Während der Wartung (Neuaufsetzen der Börse) erlaubt: nur lesen, dazu An-/Abmelden und Prüfungen der Bot-Erkennung */
  const MAINT_OK = new Set(['clientEnv', 'humanCheck', 'read', 'todoHide', 'todoUnhide']);
  const maintBlocked = (name) => !!game.maintenance && !READ_ONLY.has(name) && !MAINT_OK.has(name);

  /**
   * Eine Aktion ausführen – gemeinsamer Weg für WebSocket, REST und MCP (KI-Agenten): Wartungssperre, Bot-Erkennung,
   * Ausführung, „Mein Tag“ auffrischen. via: 'ws' | 'rest' | 'mcp' (MCP: erklärte Automatisierung, siehe botguard.js).
   */
  function runAction(p, name, m, { via = 'ws' } = {}) {
    const fn = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : null;
    if (!fn) throw new Error(via === 'ws' ? 'Unbekannter Befehl' : 'Unbekannte Aktion');
    if (badValues(m)) throw new Error('Ungültige Eingabe');   // „constructor“ & Co. als Auswahlwert (security.js)
    const write = !READ_ONLY.has(name);
    let r, used = null;
    try {
      if (maintBlocked(name)) throw new Error(game.maintenance.text);
      if (p) guard.action(p, name, m, { rest: via === 'rest', agent: via === 'mcp' });
      if (p) used = game.unl.check(p, name, m, { via });   // Stufen: gesperrte Funktion → Fehlermeldung mit Weg zur Freischaltung
      r = fn(p, m) ?? {};
    } catch (e) {
      if (write && p && !p.rival) game.diag?.onAction(name, e);   // Ablehnungsgründe zählen (diaglog.js)
      throw e;
    }
    if (write && p && !p.rival) game.diag?.onAction(name, null, r);
    if (used?.length) { try { game.prog.used(p, used); } catch (e) { console.warn('[stufen]', e.message); } }   // Neu-frei-Aufgaben (progress.js)
    if (p && write) game.todo.touch(p.id);
    return r;
  }
  /** @type {Record<string, (p: any, m: any) => any>} */
  const ACTIONS = {
    // Handel
    clientEnv: (p, m) => { game.multi?.noteDevice(need(p), m.dev); return guard.clientEnv(need(p), { wd: m.wd === true }); },
    humanCheck: (p, m) => guard.humanCheck(need(p), { nonce: String(m.nonce ?? ''), ms: Number(m.ms), trusted: m.trusted === true }),
    order: (p, m) => ({ order: game.placeOrder(need(p), { ...m, type: m.orderType ?? m.type }) }),
    cancel: (p, m) => { game.cancelOrder(need(p), m.orderId); return {}; },
    cancelAll: (p, m) => { const acc = game.resolveAccount(need(p), m.account, m.accountId); game.ex.cancelAll(acc.id); return {}; },
    portfolio: (p) => portfolioMsg(game, need(p)),
    journal: (p) => ({ journal: game.journal(need(p)) }),
    seasonReview: (p, m) => game.seasonReview(need(p), m.season),
    rivalInterviews: (p, m) => ({ interviews: m.id ? game.stage.interviewById(String(m.id).slice(0, 40)) : game.stage.interviewList(m.name ? String(m.name).slice(0, 40) : null, 12) }),   // Interviews der Rivalen (stage.js)
    // Börsencoach und Hilfe-Chat (coach.js): sofort Vorlage, Modelltext folgt ggf. als Nachricht „coachAnswer“
    coach: (p) => ({ coach: game.coach.view(need(p)) }),
    coachAsk: (p, m) => { const r = game.coach.ask(need(p), { q: m.q, tip: m.tip }); game.onb.event(p, 'coach'); return r; },
    coachHelp: (p, m) => { const r = game.coach.help(need(p), { q: m.q }); game.onb.event(p, 'coach'); return r; },
    // Geführter Einstieg (onboarding.js) und Auswertung der eigenen Trades (tradejournal.js)
    onbSkip: (p) => ({ onb: game.onb.skip(need(p)) }),
    tradeJournal: (p) => ({ tradeJournal: game.tradeJournal.view(need(p)) }),
    coachResult: (p, m) => ({ answer: game.coach.result(need(p), m.id) }),
    // Markt & Information
    marketWhy: (p) => ({ marketWhy: game.mwhy?.view('spieler', p ?? null) ?? null }),   // ohne Kontonamen und Konzentration (marketwhy.js); mine: nur eigene Positionen
    company: (p, m) => { const c = game.company(String(m.symbol), p?.id ?? null); if (p) game.prog.event(p, 'company'); return { company: { ...c, causes: game.causes.view(String(m.symbol)), why: safeWhy(game, String(m.symbol), p) } }; },
    chart: (p, m) => ({ chart: game.chartRange(String(m.symbol ?? ''), String(m.range ?? '1M'), { fine: m.fine === true, warm: m.warm === true, grid: m.grid === true }) }),
    curve: () => ({ curve: game.assets.curveView() }),
    sparks: (p, m) => ({ sparks: sparkCloses(game, m?.symbols, m?.days) }),   // letzte Tagesschlüsse je Wert (Depot-Sparklines)
    mstats: () => ({ mstats: marketStats(game) }),   // Woche/Monat/Saison, RSI, Tagesverlauf je Wert (Handelsansichten)
    tender: (p, m) => ({ offer: game.corp.tender(need(p), String(m.symbol), m.qty, m.side === 'b' ? 'b' : 'a') }),   // side 'b': beim Gegenbieter (Bieterkampf)
    // Aktionärskampagnen (playeractivist.js): starten, anschließen/dagegenstellen
    campaignLaunch: (p, m) => ({ campaign: game.pAct.launch(need(p), { symbol: m.symbol, demand: m.demand, clan: m.clan === true, reason: m.reason }) }),
    campaignPledge: (p, m) => ({ campaign: game.pAct.pledge(need(p), { id: m.id, symbol: m.symbol, side: m.side }) }),
    squeezeOut: (p, m) => ({ squeeze: game.holdings.squeezeOut(need(p), String(m.symbol), { ack: m.ack === true }) }),   // Squeeze-out als Hauptaktionär (holdings.js)
    candles: (p, m) => { const s = game.stocks.get(String(m.symbol)); if (!s) throw new Error('Unbekannt'); return { candles: clientCandles(game, s) }; },
    calendar: (p) => ({ calendar: game.calendar(p ?? null) }),
    indexDetail: (p, m) => ({ index: game.indices.detail(String(m.id ?? 'WIBO10')) }),
    formerList: () => ({ former: game.formerCompanies() }),
    // Börsenzeitung (press.js): neueste Ausgabe samt Archivliste bzw. eine Ausgabe aus dem Archiv
    paper: (p, m) => { const r = { paper: m?.id ? game.press.issue(String(m.id)) : game.press.view() }; if (p && r.paper?.issue) { game.prog.event(p, 'paper'); if (r.paper.issue.id === game.press.issues[0]?.id && p.paperSeen !== r.paper.issue.id) { p.paperSeen = r.paper.issue.id; game.markDirty?.(p); } } return r; },
    // Märkte: KI-Texte (mktai.js): Volltext eines Dokuments bzw. die jüngsten Dokumente bestimmter Arten
    mktDoc: (p, m) => { const d = game.mktai.doc(String(m?.id ?? '').slice(0, 40)); if (!d) throw new Error('Text nicht gefunden'); return { doc: d }; },
    mktDocs: (p, m) => ({ docs: game.mktai.list(Array.isArray(m?.kinds) ? m.kinds.slice(0, 8) : [], m?.max) }),
    // Ad-hoc- und Pressemitteilungen der Computerfirmen (firmpress.js): eine Mitteilung bzw. das Archiv einer Firma
    npcPress: (p, m) => { const r = game.firmPress?.item(String(m?.id ?? '').slice(0, 40)); if (!r) throw new Error('Mitteilung nicht gefunden'); return { release: r }; },
    npcPressList: (p, m) => ({ releases: game.firmPress?.forSymbol(String(m?.symbol ?? '').toUpperCase().slice(0, 16)) ?? [] }),
    // Telefonkonferenz, Directors' Dealings, Leerverkäufer-Studien (npccall.js, npcdeals.js, npcshort.js)
    npcCall: (p, m) => { const c = game.npcCall?.item(String(m?.id ?? '').slice(0, 60)); if (!c) throw new Error('Telefonkonferenz nicht gefunden'); return { call: c }; },
    npcDesk: (p, m) => ({ desk: game.deskView(String(m?.symbol ?? '').toUpperCase().slice(0, 16), p ?? null) }),
    npcCallAsk: (p, m) => (m?.op === 'withdraw' ? game.npcCall.unask(need(p), { symbol: m.symbol }) : game.npcCall.ask(need(p), { symbol: m.symbol, topic: m.topic, text: m.text })),
    chronicle: (p, m) => ({ chronicle: game.chronicle.view(String(m.symbol ?? ''), Math.min(200, Math.max(1, Number(m.limit) || 60))) }),
    dayDates: () => ({ days: game.dayDates() }),
    // Hebelprodukte (Optionsscheine, Turbos) – Handel nur mit dem Emittenten
    derivs: (p, m) => ({ derivs: game.derivs.list(String(m.symbol ?? ''), p ?? null) }),
    derivQuote: (p, m) => ({ deriv: game.derivs.detail(m.id, p ?? null) }),
    derivOrder: (p, m) => ({ order: game.placeDeriv(need(p), { id: m.id, side: m.side, qty: m.qty, account: m.account, accountId: m.accountId, limit: m.limit, ack: m.ack === true, clientId: m.clientId }) }),
    briefing: (p) => ({ briefing: game.briefing(p) }),
    leaderboard: () => ({ leaderboard: game.prog.leaderboard() }),
    ipoList: (p) => ({ ipo: game.ipo.view(p) }),
    agmList: (p) => ({ agm: game.agm.view(p) }),
    predictList: (p) => ({ predict: game.predict.view(p) }),
    plan: (p) => ({ plan: game.after.plan(need(p)) }),
    watch: (p, m) => game.after.toggleWatch(need(p), String(m.symbol ?? '')),
    alertAdd: (p, m) => game.after.addAlert(need(p), { symbol: m.symbol, price: m.price, note: m.note, mode: m.mode, pct: m.pct, dir: m.dir }),
    alertEdit: (p, m) => game.after.editAlert(need(p), { id: m.id, price: m.price, note: m.note, pct: m.pct, dir: m.dir }),
    myTrades: (p, m) => ({ trades: myTrades(game, need(p), m.symbol) }),   // eigene Käufe/Verkäufe eines Werts für den Kurschart (tradeoverlay.js)
    alertDel: (p, m) => game.after.delAlert(need(p), m.id),
    // Zeichnungen im Kurschart samt Linienalarmen (chartdrawings.js): lesen bzw. die Liste eines Werts ersetzen
    drawings: (p, m) => game.draw.get(need(p), m.symbol),
    drawingsSave: (p, m) => game.draw.save(need(p), m.symbol, m.drawings),
    population: () => ({ population: game.pop.view() }),
    geo: () => ({ geo: geoView(game) }),   // Karte von Wiborien (geo.js), nur lesen
    analyses: (p, m) => ({ analyses: game.analyses.view(m.symbol ? String(m.symbol) : null, p) }),
    portrait: (p, m) => ({ portrait: game.portrait.view(String(m.symbol ?? '')) }),   // Firmenporträt (portrait.js), nur lesen
    analysisPost: (p, m) => ({ analysis: game.analyses.post(need(p), { symbol: String(m.symbol ?? ''), dir: m.dir, target: m.target, text: m.text }) }),
    analysisLike: (p, m) => ({ analysis: game.analyses.like(need(p), m.id) }),
    predictTip: (p, m) => ({ question: game.predict.tip(need(p), m.id, String(m.choice ?? ''), m.conf ?? 2) }),
    agmVote: (p, m) => ({ agm: game.agm.vote(need(p), m.id, m.choices, { ack: m.ack === true }) }),
    // Hauptversammlungen: Vollmachten, Gegenanträge, Stimmpakte (agmsocial.js); Antwort ist die ganze HV-Ansicht
    agmProxy: (p, m) => ({ agm: game.agm.proxy(need(p), { op: m.op, id: m.id, scope: m.scope, symbol: m.symbol, to: m.to, instr: m.instr, pid: m.pid }) }),
    agmCounter: (p, m) => ({ agm: game.agm.counter(need(p), { op: m.op, id: m.id, kind: m.kind, amount: m.amount, cand: m.cand, target: m.target, reason: m.reason, cid: m.cid, yes: m.yes === true }) }),
    agmPact: (p, m) => ({ agm: game.agm.pact(need(p), { op: m.op, id: m.id, pact: m.pact, item: m.item, choice: m.choice, qty: m.qty, invite: m.invite, name: m.name }) }),
    ipoSubscribe: (p, m) => { const pl = need(p); return { ipo: game.ipo.subscribe(pl, m.id, m.qty) }; },
    regulator: () => ({ cases: game.cases.slice(0, 50).map(({ owner, ...c }) => c), violations: VIOLATIONS }),
    // Politik
    parliament: (p) => ({ parliament: game.pol.view(p?.id) }),
    vote: (p, m) => ({ parliament: game.pol.vote(need(p), m.billId, !!m.yes) }),
    propose: (p, m) => ({ parliament: game.pol.propose(need(p), { template: m.template, sector: m.sector }) }),
    popAsk: (p, m) => game.pop.askPeople(need(p), { template: String(m.template ?? ''), sector: String(m.sector ?? '') }),   // Frag das Volk (popvoice.js): kostet Spielgeld
    popAskLast: (p) => ({ popAsk: game.pop.voice.lastAsk(need(p)) }),
    cosign: (p, m) => ({ parliament: game.pol.cosign(need(p), String(m.id)) }),
    withdrawBill: (p, m) => ({ parliament: game.pol.withdraw(need(p), String(m.id)) }),
    // Regierung, Parteien, Wahlen, Lobby
    government: (p) => ({ government: game.gov.view(p) }),
    partyFound: (p, m) => ({ government: game.gov.found(need(p), { name: m.name, short: m.short, pos: m.pos }) }),
    partyJoin: (p, m) => ({ government: game.gov.join(need(p), String(m.partyId)) }),
    partyLeave: (p) => ({ government: game.gov.leave(need(p)) }),
    electionVote: (p, m) => ({ government: game.gov.vote(need(p), String(m.partyId)) }),
    noConfidenceVote: (p, m) => ({ government: game.gov.voteNoConfidence(need(p), !!m.yes) }),
    partyProgram: (p, m) => game.pol.ai.partyProgram(need(p), { op: String(m.op ?? ''), text: m.text }),   // Wahlprogramm: Vorschlag holen oder speichern (polai.js)
    citizenAnswer: (p, m) => game.pol.ai.answer(need(p), String(m.id ?? ''), m.text),                     // Bürgerfrage beantworten (polai.js)
    termExample: (p, m) => game.pai.example(need(p), { term: m.term, symbol: m.symbol }),                  // Glossar: Beispiel aus der Spielsituation (playerai.js)
    myCerts: (p) => game.pai.certs(need(p)),                                                              // eigene Urkunden für seltene Erfolge (playerai.js)
    lobby: (p, m) => game.gov.lobbyDonate(need(p), { partyId: String(m.partyId), amount: m.amount, sector: m.sector, direction: m.direction }),
    // Battles
    battles: (p) => ({ battles: game.bat.mine(need(p).id) }),
    challenge: (p, m) => ({ invite: game.bat.challenge(need(p), m.opponent, m.durationMin, m.mode) }),
    respond: (p, m) => { game.bat.respond(need(p), m.inviteId, !!m.accept); return { battles: game.bat.mine(p.id) }; },
    rematch: (p, m) => { game.bat.rematch(need(p), m.battleId); return { battles: game.bat.mine(p.id) }; },
    queue: (p, m) => { game.bat.queueJoin(need(p), m.mode, m.durationMin, !!m.bot); return { battles: game.bat.mine(p.id) }; },
    queueLeave: (p) => { game.bat.queueLeave(need(p)); return { battles: game.bat.mine(p.id) }; },
    wkEntry: (p, m) => { game.bat.wkEntry(need(p), { tip: m.tip, pf: m.pf }); return { battles: game.bat.mine(p.id) }; },   // Montags-Tipp / Wochenend-Portfolio
    liveBattles: () => ({ live: game.bat.live() }),
    // Fortschritt
    quests: (p) => ({ quests: game.prog.quests(need(p)) }),
    league: (p) => ({ league: game.prog.league(need(p)) }),
    // Soziales
    inbox: (p) => ({ inbox: game.social.inbox(need(p)) }),
    read: (p, m) => ({ inbox: game.social.markRead(need(p), m.ids ?? 'all') }),
    dmList: (p) => ({ dms: game.msgs.summary(need(p)) }),
    dmThread: (p, m) => ({ thread: game.msgs.thread(need(p), m.with) }),
    dmSend: (p, m) => ({ ...game.msgs.send(need(p), { to: m.to, text: m.text }), dms: game.msgs.summary(need(p)) }),
    dmAct: (p, m) => ({ dms: game.msgs.act(need(p), m.with, m.op) }),
    dmBlock: (p, m) => ({ dms: game.msgs.block(need(p), m.with) }),
    dmUnblock: (p, m) => ({ dms: game.msgs.unblock(need(p), m.with) }),
    dmPolicy: (p, m) => ({ dms: game.msgs.setPolicy(need(p), m.policy) }),
    // Gemeinsamer Anschluss (multiacct.js): Hinweis ohne Namen, Freigabe beantragen oder zurückziehen
    ipShare: (p) => ({ ipShare: game.multi?.playerStatus(need(p)) ?? { on: false, shared: false } }),
    ipShareRequest: (p, m) => { if (!game.multi) throw new Error('Freigabe-Anträge sind derzeit abgeschaltet'); return { ipShare: game.multi.request(need(p), { reason: m.reason, text: m.text }) }; },
    ipShareWithdraw: (p) => { if (!game.multi) throw new Error('Kein Antrag gestellt'); return { ipShare: game.multi.withdraw(need(p)) }; },
    dmReport: (p, m) => game.msgs.report(need(p), m.id, m.reason),
    inboxAct: (p, m) => { const r = game.social.inboxAct(need(p), m.ids, m.op); return { inbox: { items: r.items, unread: r.unread }, n: r.n }; },
    profile: (p, m) => ({ profile: game.social.publicProfile(m.name, p) }),
    // Karriere über alle Saisons (career.js): eigene Ansicht, ewige Rangliste und Jahreswertung, Rahmen und Titel
    career: (p) => ({ career: game.career.view(need(p)) }),
    careerBoard: (p) => ({ board: game.career.board(p ?? null) }),
    careerStyle: (p, m) => ({ career: game.career.setStyle(need(p), { frame: m.frame, title: m.title }) }),
    // Spielerfigur, Profilbanner und Vitrine (look.js): Teile nur, wenn Stufe oder Erfolg sie freigeschaltet haben
    lookView: (p) => ({ look: lookView(need(p)) }),
    setLook: (p, m) => ({ look: setLook(game, need(p), { look: m.look, show: m.show }) }),
    // Saisonthese (thesis.js): in den ersten Handelstagen abgeben, danach gesperrt
    thesisFile: (p, m) => { fileThesis(game, need(p), { symbols: m.symbols, sector: m.sector, dir: m.dir, conv: m.conv }); return { career: game.career.view(p) }; },
    friends: (p) => ({ friends: game.social.friends(need(p)) }),
    follow: (p, m) => ({ friends: game.social.follow(need(p), m.name) }),
    unfollow: (p, m) => ({ friends: game.social.unfollow(need(p), m.name) }),
    comments: (p, m) => ({ comments: game.social.comments(m.target, p) }),
    comment: (p, m) => ({ comment: game.social.postComment(need(p), m.target, m.text) }),
    me: (p) => ({ profile: game.profile(need(p)) }),
    claimAdmin: (p, m) => ({ profile: game.claimAdmin(need(p), m.code) }),
    // Mein Tag
    todo: (p) => ({ todo: game.todo.view(need(p)) }),
    todoHide: (p, m) => ({ todo: game.todo.hide(need(p), m.id) }),
    todoUnhide: (p) => ({ todo: game.todo.unhide(need(p)) }),
    todoDecide: (p, m) => game.todo.decide(need(p), m.id, m.k),
    todoPlan: (p, m) => game.todo.plan(need(p), m.notes),
    todoClaim: (p, m) => { const { claimed, ...todo } = game.todo.claim(need(p), m.id); return { todo, claimed }; },
    // Clans & Fonds, Turniere
    ...clubActions(game, need),
    ...tournamentActions(game, need),
    ...evtActions(game),   // Sonderereignisse (specialevents.js)
    ...expActions(game, need),   // Rückkehr-Zusammenfassung, Leserbriefe, Saisonziele (experience.js)
    ...unlActions(game, need),   // Freischaltungen (unlocks.js)
    ...firmActions(game, need),  // Spielerfirmen: Gründung, Vorstand, Börsengang, Eigengeschäfte (firm.js)
    ...factActions(game, need),  // Firmen-Steckbrief und Heute kompakt (steckbrief.js)
  };
  // Daumen für Texte ohne Sprachmodell (public/js/textrate.js): In diesen Antworten bekommen Offline-Texte, zu denen die
  // Text-Werkstatt eine Spur kennt, eine Kennung (offId, werkstatt.js markiere) – nur angemeldet, nur wenn eingeschaltet.
  // Wert: Filter (nur diese Objekte markieren) oder null.
  const OFF_MARK = {
    coach: null, coachAsk: null, coachHelp: null, coachResult: null, tradeJournal: null, paper: null, npcPress: null,
    briefing: null, parliament: null, government: null, population: null, inbox: (x) => x.kind === 'weekletter',
  };
  for (const [name, filter] of Object.entries(OFF_MARK)) {
    const fn = ACTIONS[name];
    if (fn) ACTIONS[name] = (p, m) => { const r = fn(p, m); return p && game.offwerk ? game.offwerk.markiereFuer(r, { filter }) : r; };
  }
  return { ACTIONS, READ_ONLY, MAINT_OK, maintBlocked, runAction };
}
