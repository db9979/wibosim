// Abschnitt 50: Aktionärskampagnen von Spielern und Clans (playeractivist.js) und Bieterkampf bei Übernahmen
// (corporate.js: Gegenangebot, Nachbesserung, Andienung bei Bieter A oder B, Abschluss, Kurs auf den gewichteten Wert).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pact-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { MONEY } = await import('./invchecks.js');
const { warOdds } = await import('./corporate.js');
const PA = await import('./playeractivist.js');
const { ACHIEVEMENTS } = await import('./achievements.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, turboEvening: 0.25, agmEnabled: true });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pa-'))), now: () => clock.t });
  return { g, clock };
}
const step = (ctx, n = 1) => { for (let i = 0; i < n; i++) { ctx.clock.t += 1000; ctx.g.tick(); } };
const until = (ctx, cond, max = 900) => { for (let i = 0; i < max && !cond(); i++) step(ctx); assert.ok(cond(), 'Bedingung nicht erreicht'); };
const reg = async (g, name, cash = 5_000_000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.cash = cash; return p; };
const give = (p, s, qty) => { p.positions[s.symbol] = { qty, avgCost: s.last }; };
const npc = (g) => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.firm && !s.delisted && s.fund && s.strat?.kind);

// ====================================================================== Bieterkampf
test('warOdds: das höhere Angebot hat Vorrang, das andere halbe Chance danach; weißer Ritter gewinnt den Gleichstand', () => {
  assert.deepEqual(warOdds({ p: 0.6 }), { a: 0.6, b: 0, lead: 'a' });
  const o = { p: 0.6, price: 50, rival: { p: 0.8, price: 55 } };
  const w = warOdds(o);
  assert.equal(w.lead, 'b');
  assert.equal(w.b, 0.8);
  assert.equal(w.a, Math.round((0.2 * 0.6 * 0.5) * 100) / 100);
  assert.ok(w.a + w.b <= 1);
  assert.equal(warOdds({ p: 0.6, price: 55, rival: { p: 0.8, price: 55, knight: true } }).lead, 'b');
  assert.equal(warOdds({ p: 0.6, price: 55, rival: { p: 0.8, price: 55, knight: false } }).lead, 'a');
});

test('Bieterkampf: Gegenangebot, Frist verlängert, Kurs auf den gewichteten Wert, Andienung bei A oder B, Nachbesserung', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await reg(g, 'Bieterfan'), h = await reg(g, 'Halter');
  const t = g.stocks.get('GRNH');
  give(a, t, 500); give(h, t, 300);
  const o = g.corp.takeover('GRNH', 'HLIO');
  assert.ok(o && !o.rival);
  const fv0 = t.fv;
  const end0 = o.endDay;
  g.corp.tender(a, 'GRNH', 200);
  const r = g.corp.counterBid(o);
  assert.ok(r, 'Gegenbieter gefunden');
  assert.notEqual(r.bidder, 'HLIO');
  assert.ok(r.price > o.price, 'Gegenangebot höher');
  assert.ok(o.endDay >= Math.max(end0, g.day + settings.game.bidWarExtendDays));
  assert.ok(g.corp.inDeal(r.bidder), 'Gegenbieter ist gebunden');
  assert.equal(g.corp.counterBid(o), null, 'nur ein Gegenangebot je Angebot');
  // Kurs: innerer Wert läuft auf den gewichteten Angebotswert zu (höher als vorher, weil B mehr bietet)
  assert.ok(t.fv > fv0 * 0.999, `fv ${t.fv} vs ${fv0}`);
  const w = warOdds(o);
  assert.equal(w.lead, 'b');
  // Meldung, Ad-hoc-Mitteilung des Ziels, Pressemitteilung des Gegenbieters
  assert.ok(g.corp.history.some((x) => x.symbol === 'GRNH' && x.title.startsWith('Gegenangebot:')));
  assert.ok(g.firmPress.items.some((x) => x.sym === 'GRNH' && x.kind === 'bid_war'));
  assert.ok(g.firmPress.items.some((x) => x.sym === r.bidder && x.kind === 'takeover_offer'));
  // Andienung bei B hebt die bei A auf, beide Bücher gesperrt
  g.corp.tender(a, 'GRNH', 300, 'b');
  assert.equal(o.tenders[a.id], undefined);
  assert.equal(o.rival.tenders[a.id], 300);
  assert.equal(g.corp.tenderedOf(o, a.id), 300);
  assert.throws(() => g.corp.tender(a, 'GRNH', 600, 'b'), /nur 500/);
  // Ansicht für die Aktienseite
  const v = g.corp.view('GRNH', a.id).offer;
  assert.ok(v.war && v.war.price === r.price && v.war.myTender === 300 && v.war.lead === 'b' && v.war.hints.length >= 2);
  assert.ok(v.war.acceptB > 0 && v.war.playersHeld === 800);
  assert.equal(g.corp.view(r.bidder, null).offer.role, 'rival');
  // Kalender: Fristende als Bieterkampf und Frist zur Nachbesserung
  const cal = g.corp.calendarItems((d) => d);
  assert.ok(cal.some((x) => x.title.startsWith('Bieterkampf: Ende der Annahmefrist')));
  assert.ok(cal.some((x) => x.title.startsWith('Bieterkampf: Frist zur Nachbesserung')));
  // Nachbesserung: A überbietet B einmal
  assert.ok(g.corp.raise(o));
  assert.ok(o.price > r.price && o.raised);
  assert.equal(g.corp.raise(o), false, 'nur einmal');
  assert.equal(warOdds(o).lead, 'a');
  // Aufgaben „Mein Tag“: Halter wird auf den Bieterkampf hingewiesen
  const todo = g.todo.view(h);
  assert.ok(JSON.stringify(todo).includes('Bieterkampf um'));
});

test('Bieterkampf: Abschluss – B gewinnt, B-Andienungen werden ausgeführt, A-Andienungen bleiben im Depot', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await reg(g, 'NachB'), h = await reg(g, 'NachA');
  const t = g.stocks.get('GRNH');
  give(a, t, 400); give(h, t, 250);
  const o = g.corp.takeover('GRNH', 'HLIO');
  const r = g.corp.counterBid(o);
  assert.ok(r);
  g.corp.tender(a, 'GRNH', 400, 'b');
  g.corp.tender(h, 'GRNH', 250);
  Object.assign(o, { p: 0, endDay: g.day });
  o.rival.p = 1;
  const cash0 = a.cash, bPrice = r.price, bSym = r.bidder;
  g.corp.newDay();
  assert.ok(!g.corp.offers.some((x) => x.target === 'GRNH'), 'Angebot abgeschlossen');
  assert.equal(a.positions.GRNH?.qty ?? 0, 0, 'bei B angedient: ausgebucht');
  assert.ok(g.pendingFills.some((f) => f.kind === 'tender' && f.owner === a.id && f.qty === 400 && f.price === bPrice), 'zum Preis von B ausgebucht');
  assert.ok(a.cash > cash0 + 400 * bPrice * 0.7, 'Erlös gutgeschrieben (abzüglich Steuer)');
  assert.equal(h.positions.GRNH.qty, 250, 'bei A angedient: bleibt im Depot');
  assert.equal(t.control?.by, bSym, 'B kontrolliert das Ziel');
  assert.equal(g.corp.war.siegB, 1);
  assert.ok(g.corp.history.some((x) => x.title.startsWith('Bieterkampf entschieden:')));
  assert.ok(g.corp.history.some((x) => x.title.startsWith('Übernahme vollzogen:') && x.title.includes(g.stocks.get(bSym).name)));
});

test('Bieterkampf im Takt: Schalter aus → kein Gegenangebot; Chance 100 % → Gegenangebot am Tag nach dem Angebot', async () => {
  const ctx = setup();
  const { g } = ctx;
  const old = { bidWar: settings.game.bidWar, bidWarChance: settings.game.bidWarChance, corporateEvents: settings.game.corporateEvents };
  try {
    settings.game.corporateEvents = false;
    settings.game.bidWar = false;
    const o = g.corp.takeover('GRNH', 'HLIO');
    g.day += 1;
    g.corp.newDay();
    assert.equal(o.rival, undefined);
    settings.game.bidWar = true;
    settings.game.bidWarChance = 100;
    o.warRolled = false;
    g.corp.newDay();
    assert.ok(o.rival, 'Gegenangebot');
    // Gegenbieter fällt weg (Rückzug): A läuft weiter
    assert.equal(g.corp.withdraw(o.rival.bidder, 'Test'), 1);
    assert.ok(!o.rival && o.rivalGone && g.corp.offers.includes(o));
    // Speichern: Zähler bleiben
    assert.ok(g.corp.snapshot().war.gegenangebote >= 1);
    const d = g.corp.warDiag();
    assert.ok(d.an && d.zaehler.gegenangebote >= 1);
  } finally { Object.assign(settings.game, old); }
});

// ====================================================================== Aktionärskampagnen
test('Kampagne: Schwelle, Kosten als Senke, je Spieler eine, keine Spielerfirmen, Wartezeit', async () => {
  const ctx = setup();
  const { g } = ctx;
  const p = await reg(g, 'Aktivistin'), q = await reg(g, 'Kleinaktionaer');
  const s = npc(g).find((x) => x.strat.kind !== 'verkauf');
  // zu wenig Aktien
  give(q, s, 10);
  assert.match(g.pAct.whyNot(q, s), /Kampagnen ab/);
  // genug über den Kurswert (pActMinValue)
  const need = g.pAct.lockQty(s);
  assert.ok(need <= Math.ceil(settings.game.pActMinValue / s.last));
  give(p, s, need);
  assert.equal(g.pAct.whyNot(p, s), '');
  const cash0 = p.cash;
  const v = g.pAct.launch(p, { symbol: s.symbol, demand: 'verkauf', reason: 'Der Konzern ist mehr wert als sein Kurs' });
  assert.ok(v.campaign && v.campaign.demand === 'verkauf' && v.campaign.status === 'aktiv');
  assert.equal(r2(cash0 - p.cash), settings.game.pActFee, 'Kampagnenkosten gebucht');
  const fill = g.pendingFills.find((f) => f.kind === 'campaign' && f.owner === p.id);
  assert.ok(fill && MONEY.campaign(fill) === -settings.game.pActFee, 'Senke über die Buchungsart campaign');
  assert.ok(g.firmPress.items.some((x) => x.sym === s.symbol && x.kind === 'activist'), 'Stellungnahme des Vorstands');
  // je Spieler eine Kampagne, je Firma eine
  const s2 = npc(g).find((x) => x !== s);
  give(p, s2, g.pAct.lockQty(s2));
  assert.match(g.pAct.whyNot(p, s2), /schon eine Kampagne/);
  give(q, s, need);
  assert.match(g.pAct.whyNot(q, s), /läuft schon eine Aktionärskampagne/);
  // Leerverkauf
  const s3 = npc(g).find((x) => x !== s && x !== s2);
  q.positions[s3.symbol] = { qty: -5, avgCost: s3.last };
  assert.match(g.pAct.whyNot(q, s3), /Leerverkauf/);
  // Spielerfirma
  assert.match(g.pAct.whyNot(q, { ...s3, firm: 'x' }), /Spielerfirmen/);
  // Sperre: Verkauf unter die Schwelle beendet die Kampagne sofort
  p.positions[s.symbol].qty = need - 1;
  g.pAct.noteFill({ side: 'sell', symbol: s.symbol, owner: p.id, account: p.id });
  assert.equal(g.pAct.active(s.symbol), null);
  assert.equal(g.pAct.done[0].status, 'abgebrochen');
  // Wartezeit
  give(p, s2, g.pAct.lockQty(s2));
  assert.match(g.pAct.whyNot(p, s2), /Wartezeit/);
});

test('Kampagne über den Vorstand: Zusagen zählen nur mit gehaltenem Bestand, gleicher Anschluss ausgeschlossen, Erfolg → Verkaufsprozess und Erfolg', async () => {
  const ctx = setup();
  const { g } = ctx;
  const p = await reg(g, 'Initiator'), f1 = await reg(g, 'Unterstuetzer'), f2 = await reg(g, 'Gegner'), twin = await reg(g, 'Zwilling');
  const s = npc(g).find((x) => g.corp.bidders(x).length > 0);
  give(p, s, g.pAct.lockQty(s));
  give(f1, s, 50_000); give(f2, s, 10_000); give(twin, s, 1000);
  g.pAct.launch(p, { symbol: s.symbol, demand: 'verkauf' });
  const c = g.pAct.active(s.symbol);
  assert.equal(c.route, 'vorstand', 'Verkauf: immer der Vorstand');
  assert.ok(g.pAct.calendarItems((d) => d).some((x) => x.symbol === s.symbol && x.title.includes('Antwort des Vorstands') && x.dayIn === settings.game.pActBoardDays), 'Kalender');
  const orig = g.sharedIp.bind(g);
  g.sharedIp = (x, y) => (new Set([x, y]).has(p.id) && new Set([x, y]).has(twin.id)) || orig(x, y);
  assert.throws(() => g.pAct.pledge(twin, { symbol: s.symbol, side: 'pro' }), /selben Anschluss/);
  g.sharedIp = orig;
  assert.throws(() => g.pAct.pledge(p, { symbol: s.symbol, side: 'pro' }), /selbst/);
  g.pAct.pledge(f1, { symbol: s.symbol, side: 'pro' });
  g.pAct.pledge(f2, { symbol: s.symbol, side: 'contra' });
  const sup1 = g.pAct.support(c, s);
  assert.ok(sup1.proQty === c.startQty + 50_000 && sup1.contraQty === 10_000);
  // verkaufte Aktien zählen nicht mehr (Zusage höchstens Bestand)
  f1.positions[s.symbol].qty = 1000;
  assert.equal(g.pAct.support(c, s).proQty, c.startQty + 1000);
  const sv = g.pAct.stockView(s.symbol, f1.id);
  assert.ok(sv.campaign && sv.myPledge === 'pro' && sv.chance > 0);
  // Antwort des Vorstands nach pActBoardDays; Chance erzwungen
  g.pAct.chance = () => 1;
  g.day += settings.game.pActBoardDays;
  g.pAct.newDay();
  const d = g.pAct.done[0];
  assert.equal(d.status, 'erfolg');
  assert.deepEqual(g.pAct.saleTargets(), [s.symbol], 'Verkaufsprozess läuft');
  assert.ok(p.achievements.includes('activist_win'), 'Erfolg für den Initiator');
  assert.ok(ACHIEVEMENTS.activist_win.group === 'corp');
  // Verkaufsprozess: Angebot mit bescheidenem Aufschlag
  const o = g.corp.takeover(s.symbol, null, { premium: [0.1, 0.2], source: 'verkauf' });
  if (o) { assert.ok(o.premium >= 0.1 && o.premium <= 0.25); g.pAct.onSaleOffer(s.symbol); assert.deepEqual(g.pAct.saleTargets(), []); }
  // Speichern und Laden
  const snap = JSON.parse(JSON.stringify(g.pAct.snapshot()));
  const again = new PA.PlayerActivism(g, snap);
  assert.equal(again.done[0].id, d.id);
  assert.ok(again.counts.erfolg >= 1 && again.counts.kosten > 0);
  assert.ok(g.pAct.diag().beendet.length >= 1);
});

test('Kampagne über die Hauptversammlung: Gegenantrag, Unterstützer stimmen zum Stichtag mit, Beschluss setzt die Strategie um', async () => {
  const ctx = setup();
  const { g } = ctx;
  g.npcStrat.ceoChange = () => false;
  const p = await reg(g, 'HvAktivist'), f1 = await reg(g, 'HvFreund'), f2 = await reg(g, 'HvGegner');
  const s = npc(g).find((x) => x.strat.kind !== 'umbau');
  g.agm.state.meetings = [];
  delete g.agm.state.held[s.symbol];
  give(p, s, g.pAct.lockQty(s));
  give(f1, s, 30_000); give(f2, s, 2000);
  g.pAct.launch(p, { symbol: s.symbol, demand: 'umbau' });
  const c = g.pAct.active(s.symbol);
  assert.equal(c.route, 'hv');
  const m = g.agm.announce(s);
  assert.ok(c.cm && c.agm === m.id, 'Gegenantrag gestellt');
  const cm = m.counter.find((x) => x.id === c.cm);
  assert.ok(cm.campaign === c.id && cm.kind === 'strategie' && cm.target === 'umbau');
  g.pAct.pledge(f1, { symbol: s.symbol, side: 'pro' });
  g.pAct.pledge(f2, { symbol: s.symbol, side: 'contra' });
  // eigene Stimme geht vor: f2 stimmt selbst mit Ja
  g.agm.vote(f2, m.id, { [c.cmKey]: 'yes' });
  // Stichtag: Zusagen als Stimmen
  until(ctx, () => m.cut);
  assert.equal(m.votes[p.id]?.choices?.[c.cmKey], 'yes');
  assert.equal(m.votes[f1.id]?.choices?.[c.cmKey], 'yes');
  assert.equal(m.votes[f2.id]?.choices?.[c.cmKey], 'yes', 'eigene Stimme bleibt');
  // Fonds stimmen zu (erzwungen), Versammlung endet
  for (const it of m.items) if (it.key === c.cmKey) it.inst = 0.95;
  until(ctx, () => !g.agm.open.some((x) => x.id === m.id));
  g.pAct.newDay();
  const d = g.pAct.done[0];
  assert.equal(s.strat.kind, 'umbau');
  assert.equal(d.status, 'erfolg');
  assert.match(d.result, /Hauptversammlung folgt/);
  assert.ok(p.achievements.includes('activist_win'));
  // Strategie-Kasten zeigt die Kampagne
  assert.equal(g.npcStrat.view(s).campaign?.status, 'erfolg');
});

test('Kampagne für den Clan: Bestände der Mitglieder zählen zusammen, nur Leitung oder Fondsmanager starten', async () => {
  const ctx = setup();
  const { g } = ctx;
  const boss = await reg(g, 'ClanChefin'), mem = await reg(g, 'ClanMitglied');
  g.clubs.create(boss, { name: 'Aktionaersbund', tag: 'AKB', open: true });
  const club = g.clubs.clubOf(boss.id);
  g.clubs.join(mem, club.id);
  assert.ok(g.clubs.isMember(mem.id, club.id));
  const s = npc(g)[2];
  const half = Math.ceil(g.pAct.lockQty(s) / 2);
  give(boss, s, half); give(mem, s, half);
  assert.match(g.pAct.whyNot(boss, s), /Kampagnen ab/, 'allein zu wenig');
  assert.equal(g.pAct.whyNot(boss, s, { clan: true }), '');
  assert.match(g.pAct.whyNot(mem, s, { clan: true }), /Clanleitung/);
  g.pAct.launch(boss, { symbol: s.symbol, demand: 'vorstand', clan: true });
  const c = g.pAct.active(s.symbol);
  assert.ok(c.clan && c.startQty === 2 * half);
  assert.throws(() => g.pAct.pledge(mem, { symbol: s.symbol, side: 'pro' }), /über den Clan/);
  // Verkauf eines Mitglieds unter die Schwelle beendet die Kampagne
  mem.positions[s.symbol].qty = 0;
  g.pAct.noteFill({ side: 'sell', symbol: s.symbol, owner: mem.id, account: mem.id });
  assert.equal(g.pAct.done[0].status, 'abgebrochen');
});

const r2 = (x) => Math.round(x * 100) / 100;
