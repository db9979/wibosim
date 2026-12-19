// Spielerfirmen: Wettbewerb über Saisons (firmleague.js) – Unternehmer-Liga über vier Saisons mit Kür (nur Kosmetik),
// Vorkaufsvorsprung über die Saisongrenze (Anspruch, Frist, Angebot), Abwehr des Gründers, Schutz vor Zweitkonten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const L = await import('./firmleague.js');
const G = await import('./firmgov.js');
const X = await import('./firmmarket.js');
const LEG = await import('./firmlegacy.js');
const { FRAMES } = await import('./career.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-fliga-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let nameNo = 0;
const NAMES = ['Kiesel', 'Lindgrund', 'Moorfeld', 'Sandbach', 'Tannweg', 'Ulmenhof', 'Weidenau', 'Erlental', 'Fichtau', 'Hagebuche'];

/** notierte Spielerfirma (Gründer p) */
async function listed(g, { sector = 'tech' } = {}) {
  const n = NAMES[nameNo++ % NAMES.length];
  const p = await player(g, `Chef${n}`);
  const other = await player(g, `Anleger${n}`);
  g.firm.found(p, { ...FOUND, name: `${n} Werke`, sector });
  const pf = g.firm.firmOf(p.id);
  day(g, 2 * settings.game.quarterDays + 1);
  settings.game.firmIpoMinRevenue = 0;
  const sh = g.firm.stockOf(pf);
  if (sh.fund.quarters.at(-1).eps <= 0) sh.fund.quarters.at(-1).eps = 0.01;
  if (sh.fund.cr.n >= 15) sh.fund.cr.n = 8;
  g.firm.applyIpo(p, { float: 0.3, payout: 0.25 });
  const x = g.ipo.pending.find((i) => i.firm === pf.id);
  g.ipo.subscribe(other, x.id, 50);
  x.fair = x.hi * 2; g.macro.sentiment = 1;
  day(g, x.closeDay - g.day);
  settings.game.firmIpoMinRevenue = 2;
  assert.equal(pf.status, 'listed');
  return { p, other, pf, s: g.stocks.get(pf.symbol) };
}
/** Beteiligung im Hauptdepot setzen (Anteil am Grundkapital) */
const stake = (p, s, pct) => { p.positions[s.symbol] = { qty: Math.ceil((s.shares * pct) / 100), avgCost: s.last }; };
/** Beteiligung im Hauptdepot setzen (Wert in Euro zum letzten Kurs) */
const stakeEur = (p, s, eur) => { p.positions[s.symbol] = { qty: Math.ceil(eur / s.last), avgCost: s.last }; };
const inboxHas = (p, re) => (p.inbox ?? []).some((n) => re.test(n.title));

test('Ligapunkte (rein): Platz und Meilensteine, gedeckelt; Jahrestabelle', () => {
  assert.deepEqual(L.leaguePoints({ rank: 1, miles: 0 }), { rank: 25, miles: 0, pts: 25 });
  assert.equal(L.leaguePoints({ rank: 3, miles: 2 }).pts, 15 + 6);
  assert.equal(L.leaguePoints({ rank: 14, miles: 0 }).pts, L.LEAGUE_REST, 'nach Platz 10 ein Punkt');
  assert.equal(L.leaguePoints({ rank: null, miles: 9 }, 12).pts, 12, 'Meilensteine gedeckelt');
  const seasons = { 1: [{ pid: 'a', name: 'Anna', firm: 'A AG', pts: 25, rank: 1 }, { pid: 'b', name: 'Bert', firm: 'B AG', pts: 18, rank: 2 }], 2: [{ pid: 'b', name: 'Bert', firm: 'B AG', pts: 25, rank: 1 }] };
  const t = L.yearTable(seasons, 1, 4, [{ pid: 'a', name: 'Anna', firm: 'A AG', pts: 15, rank: 3 }]);
  assert.equal(t[0].name, 'Bert');
  assert.equal(t[0].pts, 43);
  assert.equal(t[1].pts, 25);
  assert.equal(t[1].live, 15, 'Zwischenstand der laufenden Saison getrennt ausgewiesen');
});

test('Unternehmer-Liga über vier Saisons: Kür, Ruhmeshalle, Laudatio, nur Kosmetik', async () => {
  const g = new Game({ store: new Store(dir()) });
  const A = await listed(g);
  const B = await listed(g);
  const rk = g.firm.ranking();
  assert.equal(rk.length, 2);
  const lead = rk[0].id === A.pf.id ? A : B;
  const second = lead === A ? B : A;
  // Zwischenstand der laufenden Saison ist in der Unternehmer-Rangliste sichtbar
  const v0 = g.firm.rankingView(lead.p);
  assert.ok(v0.league.live[lead.pf.symbol] >= 25, 'Live-Punkte je Firma für die Ranglistenspalte (Platz 1 plus Meilensteine)');
  assert.equal(v0.league.me.live, v0.league.live[lead.pf.symbol]);
  // Kosmetik: nichts davon verändert Geld, Erfahrung oder Karrierepunkte
  const before = { cash: lead.p.cash, xp: lead.p.xp, pts: g.career.ensure(lead.p).points };
  // Sprachmodell-Attrappe: prüft mit der Validierung des Moduls (kicheck.js)
  const asked = [];
  let reply = 'Unternehmer des Jahres in Deutschland: ein Hoch auf Siemens!';
  g.llm = { canAsk: () => true, noteFallback() {}, purpose() {}, askText: async (purpose, sys, user, o) => { asked.push({ purpose, user }); return o.validate(reply, () => null); } };
  for (let n = 1; n <= 4; n++) {
    g.season.n = n;
    const r = g.firm.league.seasonEnd(n);
    assert.ok(r.rows.some((x) => x.name === lead.p.name && x.pts >= 25), `Saison ${n}: Platz 1 bringt 25 Punkte`);
    assert.equal(g.firm.league.seasonEnd(n), null, 'jede Saison nur einmal gewertet');
    if (n < 4) assert.equal(g.firm.league.hall.length, 0, 'gekürt wird erst nach der vierten Saison');
  }
  await new Promise((r) => setImmediate(r));
  const h = g.firm.league.hall[0];
  assert.equal(h.year, 1);
  assert.equal(h.top[0].name, lead.p.name);
  assert.ok(h.top[0].pts >= 100);
  assert.equal(h.top[1].name, second.p.name);
  assert.equal(asked.length, 1, 'Laudatio beim Sprachmodell bestellt');
  assert.equal(asked[0].purpose, 'firmliga');
  assert.equal(h.laud.by, 'vorlage', 'Text mit echten Ländern und Marken wird verworfen – die Vorlage bleibt');
  assert.match(h.laud.text, new RegExp(lead.p.name));
  // gültiger Text ersetzt die Vorlage
  reply = `Ein Hoch auf ${lead.p.name}: Mit der ${lead.pf.name} gelingen in vier Saisons ${h.top[0].pts} Ligapunkte. Glückwunsch auch an ${second.p.name} – nächstes Jahr wird es wieder spannend in Wiborien.`;
  g.firm.league.hall = [];
  g.firm.league.seasons[4] = undefined; delete g.firm.league.seasons[4];
  g.firm.league.seasonEnd(4);
  await new Promise((r) => setImmediate(r));
  assert.equal(g.firm.league.hall[0].laud.by, 'ki');
  // Rahmen und Titel freigeschaltet (career.js)
  assert.ok(FRAMES.unternehmer, 'eigener Rahmen');
  const c = g.career.ensure(lead.p);
  assert.deepEqual(c.entWins, [1]);
  const cv = g.career.setStyle(lead.p, { frame: 'unternehmer', title: 'unternehmer' });
  assert.equal(cv.frame, 'unternehmer');
  assert.equal(cv.title, 'Unternehmer des Jahres');
  assert.throws(() => g.career.setStyle(second.p, { frame: 'unternehmer' }), /nicht freigeschaltet/);
  assert.ok(inboxHas(lead.p, /Unternehmer des Jahres 1/), 'Meldung im Posteingang');
  assert.deepEqual({ cash: lead.p.cash, xp: lead.p.xp, pts: g.career.ensure(lead.p).points }, before, 'nur Kosmetik: kein Geld, keine Erfahrung, keine Karrierepunkte');
  // Ansicht: Vorjahressieger und neue Jahrestabelle
  g.season.n = 5;
  const v = g.firm.rankingView(lead.p).league;
  assert.equal(v.year, 2);
  assert.equal(v.hall[0].top[0].name, lead.p.name);
  assert.ok(v.hall[0].laud.text.length > 20);
  assert.equal(v.rows[0].pts, 0, 'neues Jahr: noch keine abgeschlossene Saison');
  assert.ok(v.rows[0].live > 0, 'Zwischenstand der laufenden Saison');
  assert.equal(v.hall[0].top[0].pid, undefined, 'keine Konto-IDs in der Ansicht');
  // Spielstand: Liga übersteht Speichern und Laden
  const snap = JSON.parse(JSON.stringify(g.firm.snapshot()));
  const L2 = new L.FirmLeague(g.firm, snap.league);
  assert.equal(L2.hall[0].year, 1);
});

test('Vorkaufsvorsprung: Anspruch übersteht den Saisonwechsel (Aktien nicht), Frist läuft ab, Abklingzeit', async () => {
  const g = new Game({ store: new Store(dir()) });
  const T = await listed(g);
  const H = await player(g, 'Haifisch');
  stake(H, T.s, 25);
  const n0 = g.season.n;
  g.endSeason();
  assert.equal(g.season.n, n0 + 1);
  assert.equal(H.positions[T.s.symbol], undefined, 'Depotpositionen werden zum Saisonende ausgebucht');
  const cl = g.firm.league.claimOf(H.id);
  assert.ok(cl, 'Anspruch gespeichert');
  assert.equal(cl.status, 'offen');
  assert.equal(cl.firm, T.pf.id);
  assert.ok(cl.pct >= 25 && cl.pct < 25.1, 'nur Quote und Ziel');
  assert.equal(cl.untilDay, g.day + 10, 'zwei Handelswochen');
  assert.equal(cl.bidFrom, g.day + 1 + 2, 'Bedenkzeit des Gründers');
  assert.ok(inboxHas(H, /Vorkaufsvorsprung auf .* aktiv/), 'Inhaber im Posteingang informiert');
  assert.ok(inboxHas(T.p, /Warnung: Vorkaufsvorsprung/), 'Gründer gewarnt');
  assert.ok(g.firm.league.reserved(T.s.symbol), 'Vorrang: Ziel für andere Übernahmen gesperrt');
  const v = g.firm.rankingView(H).league.claim;
  assert.equal(v.mine.status, 'offen');
  assert.ok(v.mine.why.some((w) => /Bedenkzeit|Vorstand einer notierten/.test(w)));
  assert.equal(g.firm.rankingView(T.p).league.claim.against.holder, 'Haifisch');
  // Frist läuft ab
  day(g, 10);
  assert.equal(cl.status, 'offen');
  day(g, 1);
  assert.equal(cl.status, 'abgelaufen');
  assert.equal(g.firm.league.reserved(T.s.symbol), false);
  assert.ok(inboxHas(H, /Frist abgelaufen/));
  // Abklingzeit: gleiche Beteiligung zum nächsten Saisonende bringt keinen neuen Anspruch
  stake(H, T.s, 25);
  g.endSeason();
  assert.equal(g.firm.league.claimOf(H.id), null, 'Abklingzeit');
  assert.ok(inboxHas(H, /Kein Vorkaufsvorsprung/));
  // ohne Wertung (Neuaufsetzen der Börse) wird nichts gespeichert
  const k = g.firm.league.claims.length;
  stake(H, T.s, 40);
  g.resetAccountsForRestart?.();
  assert.equal(g.firm.league.claims.length, k);
});

test('Vorkaufsvorsprung: Teilangebot bis unter 30 %, anteilig, Sitz und Stimme; Abwehr per Kapitalerhöhung mit Bezugsrecht', async () => {
  const g = new Game({ store: new Store(dir()) });
  settings.game.agmEnabled = true;
  const T = await listed(g);
  const Bd = await listed(g);   // Bieterin: Firma des Inhabers
  const H = Bd.p;
  stake(H, T.s, 30);
  const W = await player(g, 'Wackelkandidat');
  const T2 = await listed(g);
  stakeEur(W, T2.s, 10_300);   // knapp über der Schwelle (10 % des Startkapitals)
  g.endSeason();
  const cl = g.firm.league.claimOf(H.id), cl2 = g.firm.league.claimOf(W.id);
  assert.ok(cl && cl2);
  assert.ok(cl.pre, 'Vorkaufsrecht für die Saison');
  // Bedenkzeit, Mindestaufschlag
  assert.throws(() => g.firm.league.bid(H, { prem: 15 }), /Bedenkzeit/);
  day(g, 3);
  Bd.s.fund.cr.n = 4;
  settings.game.firmBuyMaxPct = 200;
  if (g.corp) g.corp.offers = [];   // zufällige Übernahmeangebote der Computerfirmen aus den drei Tagen stören die Prüfung nicht
  assert.throws(() => g.firm.league.bid(H, { prem: 2 }), /Mindestaufschlag/);
  // Abwehr 1: Kapitalerhöhung mit Bezugsrecht – knapper Anspruch fällt unter die Schwelle, die Gründergruppe wächst
  const sh0 = T2.s.shares, grp0 = g.firm.groupShares(T2.pf) / sh0, cash0 = T2.p.cash;
  g.firm.league.defend(T2.p, { kind: 'kapital' });
  assert.ok(T2.s.shares > sh0, 'neue Aktien');
  const grp1 = g.firm.groupShares(T2.pf) / T2.s.shares;
  assert.ok(grp1 > grp0 && grp1 >= 0.5, `Gründergruppe wächst (${grp0} → ${grp1})`);
  assert.ok(T2.p.cash < cash0, 'der Gründer bezahlt die neuen Aktien aus dem Depot');
  assert.equal(cl2.status, 'abgewehrt');
  assert.equal(cl2.pre, false, 'Abwehr beendet auch das Vorkaufsrecht');
  assert.ok(inboxHas(W, /abgewehrt/));
  assert.throws(() => g.firm.league.defend(T2.p, { kind: 'ritter' }), /kein Vorkaufsvorsprung/);
  assert.throws(() => g.firm.league.defend(H, { kind: 'kapital' }), /kein Vorkaufsvorsprung/, 'nur der Gründer der Zielfirma');
  // Kapitalerhöhung bei großer Quote: Vorsprung bleibt (verwässert), Gruppe nie unter 50 %, zweimal geht nicht
  const g0 = g.firm.groupShares(T.pf) / T.s.shares;
  g.firm.league.defend(T.p, { kind: 'kapital' });
  assert.equal(cl.status, 'offen');
  assert.ok(g.firm.groupShares(T.pf) / T.s.shares > g0, 'Gruppe wächst statt zu schrumpfen');
  assert.ok(g.firm.league.effPct(cl) < cl.pct && g.firm.league.effPct(cl) > 20);
  assert.throws(() => g.firm.league.defend(T.p, { kind: 'kapital' }), /schon genutzt/);
  // Teilangebot: Spieler Q dient an, Streubesitz nach Aufschlag; Grenze knapp unter 30 %
  const Q = await player(g, 'Kleinaktionaer');
  stake(Q, T.s, 5);
  const q0 = Q.positions[T.s.symbol].qty;
  const nd0 = Bd.s.fund.bs.nd;
  // zufällige Konzernangebote der Simulation aus den Testtagen nicht mit dieser Übernahme vermischen
  if (g.corp?.offers) g.corp.offers = g.corp.offers.filter((x) => ![T.s.symbol, Bd.s.symbol].includes(x.target) && ![T.s.symbol, Bd.s.symbol].includes(x.bidder));
  const off = g.firm.league.bid(H, { prem: 12 });
  assert.equal(off.target, T.s.symbol);
  assert.equal(off.bidder, Bd.s.symbol);
  assert.ok(off.partial && off.maxQty === L.stakeCap(T.s.shares), 'bis knapp unter 30 %');
  assert.ok(off.maxQty / T.s.shares < 0.3);
  assert.ok(g.corp.offers.includes(off));
  assert.equal(cl.status, 'angebot');
  assert.ok(g.firm.league.reserved(T.s.symbol), 'andere Übernahmen gesperrt');
  assert.equal(G.dealFor(g.firm, T.pf).o, null, 'kein Übernahmeangebot für die Gründergruppe');
  assert.ok(inboxHas(T.p, /Teilangebot für/));
  assert.throws(() => g.firm.league.defend(T.p, { kind: 'ritter' }), /Angebot läuft schon/);
  g.corp.tender(Q, T.s.symbol, q0);
  off.accept = 0.95;
  off.maxQty = Math.floor(off.maxQty / 2);   // kleineres Teilangebot – überzeichnet: anteilige Zuteilung
  off.endDay = g.day + 1;
  day(g, 1);
  assert.equal(g.corp.offers.includes(off), false);
  assert.equal(T.pf.status, 'listed', 'keine Übernahme – die Mehrheit bleibt');
  assert.equal(cl.status, 'erfolgreich');
  const st = g.firm.league.stakeOf(Bd.pf.id, T.pf.id);
  assert.ok(st, 'Beteiligung gebucht');
  const held = g.firm.league.holdersIn(T.pf.id)[0];
  assert.ok(held.pct > 0.1 && held.pct < 0.3, `unter dem Pflichtangebot (${held.pct})`);
  const q1 = Q.positions[T.s.symbol]?.qty ?? 0;
  assert.ok(q1 > 0 && q1 < q0, 'Spieler anteilig bedient');
  assert.ok(Bd.s.fund.bs.nd > nd0, 'Kaufpreis über den Kredit der Bieterin');
  assert.ok(g.news.some((n) => /Stimmrechtsmitteilung: .* Meldeschwelle \d+ % überschritten/.test(n.title)), 'Meldeschwelle');
  assert.ok(g.firm.league.cool.some((x) => x.holder === '*' && x.firm === T.pf.id), 'Abklingzeit für das Ziel nach einem Angebot');
  // (c) Sitz im Aufsichtsrat und Stimme auf der Hauptversammlung
  assert.ok(X.boardMembers(g.firm, T.pf).some((x) => x.pid === H.id), 'Sitz im Aufsichtsrat');
  const w = g.firm.agmWeights(T.s);
  assert.ok(w.blocks?.some((b) => b.pid === H.id && b.w > 0.1), 'Stimmgewicht auf der HV');
  const cap = G.payCap(g.firm, T.pf, T.s);
  g.firm.agmPlan(T.p, { pay: Math.max(1, Math.min(cap, 300)), convene: true });
  const m = g.agm.open.find((x) => x.symbol === T.s.symbol);
  assert.ok(m);
  g.agm.vote(H, m.id, { pay: 'no' });   // ohne eigene Aktien: Stimme mit dem Paket der Firma
  m.endsAt = 0;
  g.agm.tick();
  const r = m.results.find((x) => x.key === 'pay');
  assert.equal(r.ok, false, 'das Paket stimmt die Vergütung nieder (Interessenkonflikt: Gründer stimmt nicht mit)');
  // Paket abgeben: Schulden sinken, Sitz entfällt
  const nd1 = Bd.s.fund.bs.nd;
  // ein zufälliges Fremdangebot auf das Ziel (je nach Takt) sperrt den Verkauf; hier geht es nur um die Abgabe des Pakets
  if (g.corp?.offers) g.corp.offers = g.corp.offers.filter((x) => x.target !== T.s.symbol);
  g.firm.league.sellStake(H);
  assert.ok(Bd.s.fund.bs.nd < nd1);
  assert.equal(g.firm.league.stakeOf(Bd.pf.id, T.pf.id), null);
  assert.ok(!X.boardMembers(g.firm, T.pf).some((x) => x.pid === H.id));
  settings.game.firmBuyMaxPct = 100;
});

test('Vorkaufsrecht: bei einer Nachfolge in derselben Saison an die Stelle des Käufers treten', async () => {
  const g = new Game({ store: new Store(dir()) });
  const T = await listed(g);
  const H = await player(g, 'Vorkaeufer');
  stake(H, T.s, 25);
  g.endSeason();
  const cl = g.firm.league.claimOf(H.id);
  assert.ok(cl?.pre);
  assert.throws(() => g.firm.league.preempt(H), /keine Übergabe vereinbart/);
  // Frist des Teilangebots läuft ab – das Vorkaufsrecht bleibt bis zum Saisonende
  day(g, 12);
  assert.equal(cl.status, 'abgelaufen');
  assert.ok(g.firm.league.preOf(H.id), 'Vorkaufsrecht gilt die ganze Saison');
  const r = await player(g, 'RivaleVorkauf', 0);
  r.rival = { char: 'max', active: true };
  g.season.endsAt = Date.now() + 60_000;   // letzte Saisonwoche
  LEG.act(g.firm, T.p, { op: 'rival' });
  assert.ok(inboxHas(H, /Vorkaufsrecht: .* wird übergeben/), 'Berechtigter informiert');
  g.firm.league.preempt(H);
  assert.equal(T.pf.legacy.sale.buyer, H.id);
  assert.ok(inboxHas(T.p, /Vorkaufsrecht ausgeübt/));
  assert.equal(g.firm.league.preOf(H.id), null, 'nur einmal');
  g.endSeason();
  assert.equal(T.pf.owner, H.id, 'Übergabe an den Berechtigten');
  assert.equal(T.p.career.firmSales.length, 1, 'der Gründer verkauft wie vereinbart');
});

test('Abwehr weißer Ritter: Kosten für die Firma, Vorsprung erlischt', async () => {
  const g = new Game({ store: new Store(dir()) });
  const T = await listed(g);
  const H = await player(g, 'Raubritter');
  stake(H, T.s, 35);
  g.endSeason();
  const cl = g.firm.league.claimOf(H.id);
  assert.ok(cl);
  const eq0 = T.s.fund.bs.eq;
  g.firm.league.defend(T.p, { kind: 'ritter' });
  assert.equal(cl.status, 'abgewehrt');
  assert.ok(cl.knight);
  assert.equal(g.firm.league.preOf(H.id), null, 'weißer Ritter beendet auch das Vorkaufsrecht');
  assert.ok(T.s.fund.bs.eq < eq0, 'die Abwehr kostet die Firma Geld');
  assert.equal(g.firm.league.reserved(T.s.symbol), false);
  assert.throws(() => g.firm.league.bid(H, { prem: 20 }), /keinen laufenden Vorkaufsvorsprung/);
});

test('Fairness: keine Zweitkonten, keine Rivalen, keine Gründergruppe, nur ein Anspruch je Ziel', async () => {
  const g = new Game({ store: new Store(dir()) });
  const T = await listed(g);
  const Z = await player(g, 'Zweitkonto');
  const R = await player(g, 'Rivalino');
  R.rival = true;
  const K1 = await player(g, 'Konkurrentin');
  const K2 = await player(g, 'Konkurrent');
  T.p.ips = ['hash-1']; Z.ips = ['hash-1'];
  const found = [];
  const orig = g.findings.bind(g);
  g.findings = (list) => { found.push(...list); return orig(list); };
  stake(Z, T.s, 40);
  stake(R, T.s, 40);
  g.endSeason();
  assert.equal(g.firm.league.claimOf(Z.id), null, 'selber Anschluss: kein Vorsprung');
  assert.ok(found.some((f) => f.kind === 'multiaccount' && /Vorkaufsvorsprung/.test(f.detail)), 'Befund für die Spielleitung');
  assert.ok(inboxHas(Z, /Kein Vorkaufsvorsprung/));
  assert.equal(g.firm.league.claims.some((c) => c.holder === R.id), false, 'Rivalen bekommen keinen Vorsprung');
  // Gründergruppe hält sowieso viel – zählt nicht als Vorsprung auf die eigene Firma
  assert.equal(g.firm.league.claims.some((c) => c.holder === T.p.id), false);
  // zwei Bewerber: die größere Quote hat Vorrang, nur ein Anspruch je Ziel
  stake(K1, T.s, 22);
  stake(K2, T.s, 26);
  g.endSeason();
  const live = g.firm.league.claims.filter((c) => c.firm === T.pf.id && c.status === 'offen');
  assert.equal(live.length, 1);
  assert.equal(live[0].holderName, 'Konkurrent');
  // auch beim Bieten wird erneut geprüft (Anschluss erst nach dem Saisonwechsel geteilt)
  assert.equal(g.firm.league.fairWhy(K2, T.pf), null);
  K2.ips = ['hash-1'];
  assert.match(g.firm.league.fairWhy(K2, T.pf), /Anschluss/);
});

test('Vermächtnis: Firma mit vereinbarter Nachfolge bekommt keinen Vorkaufsvorsprung (kein zweiter Weg)', async () => {
  const g = new Game({ store: new Store(dir()) });
  const T = await listed(g);
  const H = await player(g, 'Nachzuegler');
  stake(H, T.s, 30);
  T.pf.legacy ??= {};
  const keep = T.pf.legacy.sale;
  T.pf.legacy.sale = { status: 'vereinbart', season: g.season.n, buyer: 'x', buyerName: 'Jemand' };
  assert.deepEqual(g.firm.league.capture(), []);
  assert.ok(inboxHas(H, /Kein Vorkaufsvorsprung/));
  T.pf.legacy.sale = keep ?? null;
  assert.equal(g.firm.league.capture().length, 1, 'ohne Nachfolge: Anspruch');
});

test('Vorkaufsvorsprung: Schwelle in Euro (Anteil am Startkapital), nur der größte Fremdaktionär', async () => {
  const g = new Game({ store: new Store(dir()) });
  const T = await listed(g);
  const A = await player(g, 'Kleinanleger'), B = await player(g, 'Grossanleger'), C = await player(g, 'Zweiter');
  stakeEur(A, T.s, 9_000);
  assert.deepEqual(g.firm.league.capture(), [], 'unter 10.000 € kein Anspruch');
  stakeEur(B, T.s, 40_000);
  stakeEur(C, T.s, 20_000);
  const out = g.firm.league.capture();
  assert.equal(out.length, 1, 'ein Anspruch je Zielfirma');
  assert.equal(out[0].holder, B.id, 'der größte Fremdaktionär');
  assert.ok(out[0].val >= 40_000 && out[0].val < 41_000);
});
