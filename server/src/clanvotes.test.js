// Abstimmungen im Clan-Fonds (clubs.js): Antrag und Rechte, Gewicht nach Anteilen, Quorum, Mehrheit, Ablauf, Umsetzung
// (Mandat, große Order, Misstrauensvotum), Sperre großer Orders ohne Abstimmung, Wartezeit, Meldungen und „Mein Tag“.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-clanvotes-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(t0 = Date.now()) {
  const clock = { t: t0 };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-cv-'))), now: () => clock.t, sendTo: () => {} });
  return { g, clock };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const toContinuous = (ctx) => { for (let i = 0; i < 400 && ctx.g.market.phase !== 'continuous'; i++) step(ctx); assert.equal(ctx.g.market.phase, 'continuous'); };
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const inbox = (p) => (p.inbox ?? []).filter((i) => i.kind === 'fund').map((i) => `${i.title} ${i.text}`).join(' | ');

/** Clan mit Fonds: Leitung 40 %, Anlegerin 35 %, Anleger 25 % (Anteile), dazu ein Mitglied ohne Anteile */
async function fundClub(tag = 'ABS') {
  const ctx = setup();
  const { g } = ctx;
  const lead = await player(g, `Leitung${tag}`), a = await player(g, `Anlegerin${tag}`), b = await player(g, `Anleger${tag}`), z = await player(g, `Zuschauer${tag}`);
  const club = g.clubs.create(lead, { name: `Stimmclan ${tag}`, tag });
  for (const p of [a, b, z]) g.clubs.join(p, club.id);
  const acc = g.clubs.openFund(lead);
  g.clubs.invest(lead, 40_000); g.clubs.invest(a, 35_000); g.clubs.invest(b, 25_000);
  return { ctx, g, lead, a, b, z, club: g.clubs.get(club.id), acc };
}

test('Antrag: Rechte je Art, eine offene Abstimmung je Art, Mandat mit weiteren Anlegern nur per Abstimmung', async () => {
  const { g, lead, a, b, z, club } = await fundClub('REC');
  assert.throws(() => g.clubs.setMandate(lead, 'dividende'), /nur per Abstimmung/);
  assert.throws(() => g.clubs.proposeVote(a, club.id, { type: 'mandate', mandate: 'dividende' }), /Clanleitung/);
  assert.throws(() => g.clubs.proposeVote(a, club.id, { type: 'trade', symbol: 'NVLT', side: 'buy', pct: 30 }), /Fondsmanager/);
  assert.throws(() => g.clubs.proposeVote(lead, club.id, { type: 'mandate', mandate: 'frei' }), /schon „frei“/);
  assert.throws(() => g.clubs.proposeVote(lead, club.id, { type: 'unsinn' }), /Unbekannte Art/);
  // Misstrauensvotum: Mindestanteil 10 %, Kandidat muss Mitglied sein
  assert.throws(() => g.clubs.proposeVote(z, club.id, { type: 'manager', candidate: a.name }), /mindestens 10 %/);
  assert.throws(() => g.clubs.proposeVote(b, club.id, { type: 'manager', candidate: 'Niemand' }), /Mitglied/);
  assert.throws(() => g.clubs.proposeVote(b, club.id, { type: 'manager', candidate: lead.name }), /bereits/);
  const v = g.clubs.proposeVote(lead, club.id, { type: 'mandate', mandate: 'dividende' });
  assert.equal(v.status, 'open');
  assert.match(v.question, /„frei“ auf „Dividende“/);
  assert.throws(() => g.clubs.proposeVote(lead, club.id, { type: 'mandate', mandate: 'wachstum' }), /läuft schon/);
  // andere Arten laufen parallel
  g.clubs.proposeVote(b, club.id, { type: 'manager', candidate: a.name });
  // Stimmberechtigt sind nur Anleger beim Start
  assert.throws(() => g.clubs.castVote(z, club.id, v.id, 'yes'), /nur Anleger/);
  assert.throws(() => g.clubs.castVote(a, club.id, v.id, 'vielleicht'), /Ja oder Nein/);
  // Meldung an die Anleger (nicht an den Antragsteller), Kategorie Fonds
  assert.match(inbox(a), /Abstimmung im Clan-Fonds/);
  assert.match(inbox(a), /35 % der Anteile/);
  assert.equal(inbox(z), '', 'ohne Anteile keine Meldung');
  // Ansicht: offene Abstimmungen, eigenes Gewicht, wer was starten darf
  const fv = g.clubs.view(a).club.fund.votes;
  assert.equal(fv.open.length, 2);
  const mv = fv.open.find((x) => x.type === 'mandate');
  assert.ok(Math.abs(mv.myWeight - 0.35) < 1e-6);
  assert.equal(mv.canVote, true);
  assert.match(fv.can.mandate, /Clanleitung/);
  assert.equal(g.clubs.view(lead).club.fund.votes.directMandate, false);
  assert.ok(!JSON.stringify(fv).includes(a.id), 'keine Spieler-IDs in der Ansicht');
});

test('Gewicht und Mehrheit: vorzeitig angenommen, sobald die Mehrheit feststeht; Mandat wird umgesetzt und protokolliert', async () => {
  const { g, lead, a, b, club } = await fundClub('MEH');
  const v = g.clubs.proposeVote(lead, club.id, { type: 'mandate', mandate: 'defensiv' });
  g.clubs.castVote(b, club.id, v.id, 'no');        // 25 % dagegen
  g.clubs.castVote(lead, club.id, v.id, 'yes');    // 40 % dafür – offen: 35 % könnten noch kippen
  assert.equal(v.status, 'open');
  g.clubs.castVote(b, club.id, v.id, 'yes');       // Stimme ändern: 65 % dafür → steht fest
  assert.equal(v.status, 'angenommen');
  assert.equal(club.mandate.kind, 'defensiv');
  assert.match(v.result, /Absicherung/);
  assert.match(inbox(a), /angenommen/);
  assert.ok(club.fundLog.some((l) => /Angenommen: Mandat/.test(l.text)), 'im Fondsprotokoll');
  assert.throws(() => g.clubs.castVote(a, club.id, v.id, 'no'), /beendet/);
  const past = g.clubs.view(a).club.fund.votes.past[0];
  assert.equal(past.status, 'angenommen');
  assert.ok(Math.abs(past.yes - 0.65) < 1e-6 && past.no === 0);
});

test('Mehrheit dagegen lehnt vorzeitig ab; Ablauf ohne Quorum lehnt ab; Wartezeit je Art', async () => {
  const { ctx, g, lead, a, b, club } = await fundClub('QUO');
  const v1 = g.clubs.proposeVote(lead, club.id, { type: 'mandate', mandate: 'wachstum' });
  g.clubs.castVote(a, club.id, v1.id, 'no');
  g.clubs.castVote(b, club.id, v1.id, 'no');       // 60 % dagegen → abgelehnt
  assert.equal(v1.status, 'abgelehnt');
  assert.match(v1.result, /dagegen/);
  assert.equal(club.mandate?.kind ?? 'frei', 'frei');
  // Wartezeit: 12 Spielstunden (Zeitraffer: halber Handelstag)
  assert.throws(() => g.clubs.proposeVote(lead, club.id, { type: 'mandate', mandate: 'wachstum' }), /erst in \d+ Spielstunden/);
  ctx.clock.t += settings.game.dayMs * 0.51;
  const v2 = g.clubs.proposeVote(lead, club.id, { type: 'mandate', mandate: 'wachstum' });
  // nur 25 % stimmen ab (Ja) – Quorum 50 % verfehlt, Ablauf nach 24 Spielstunden = ein Handelstag
  g.clubs.castVote(b, club.id, v2.id, 'yes');
  assert.equal(v2.status, 'open');
  step(ctx, 20);
  assert.equal(v2.status, 'open', 'vor Ablauf offen');
  ctx.clock.t = v2.endsAt + 1;
  step(ctx, 10);
  assert.equal(v2.status, 'abgelehnt');
  assert.match(v2.result, /Quorum verfehlt/);
  assert.equal(club.mandate?.kind ?? 'frei', 'frei');
});

test('Ablauf mit Quorum: einfache Mehrheit der abgegebenen Stimmen entscheidet; Gewicht höchstens die aktuell gehaltenen Anteile', async () => {
  const { ctx, g, lead, a, b, club, acc } = await fundClub('ABL');
  const v = g.clubs.proposeVote(lead, club.id, { type: 'mandate', mandate: 'dividende' });
  g.clubs.castVote(a, club.id, v.id, 'yes');       // 35 % ja
  g.clubs.castVote(b, club.id, v.id, 'no');        // 25 % nein → 60 % abgestimmt, Leitung (40 %) könnte noch kippen
  assert.equal(v.status, 'open');
  // Anlegerin gibt ein Fünftel zurück: ihr Gewicht sinkt auf das, was sie noch hält (28 %)
  g.clubs.redeem(a, club.id, acc.units[a.id] / 5);
  const ov = g.clubs.view(a).club.fund.votes.open[0];
  assert.ok(Math.abs(ov.yes - 0.28) < 1e-3, `Ja ${ov.yes}`);
  assert.equal(v.status, 'open', 'die Leitung (40 %) könnte noch kippen');
  ctx.clock.t = v.endsAt + 1;
  step(ctx, 10);
  assert.equal(v.status, 'angenommen', '53 % abgestimmt, 28 % ja gegen 25 % nein');
  assert.equal(club.mandate.kind, 'dividende');
});

test('Große Order: ohne Abstimmung gesperrt, kleine Orders wie bisher; angenommen wird sie zum Marktpreis ausgeführt', async () => {
  const { ctx, g, lead, a, b, club, acc } = await fundClub('ORD');
  toContinuous(ctx);
  const s = g.stocks.get('NVLT');
  const big = Math.floor(30_000 / s.last);
  assert.throws(() => g.placeOrder(lead, { symbol: 'NVLT', side: 'buy', type: 'market', qty: big, account: 'fund' }), /Große Fondsorder: .* Über 20 %.*Abstimmung „Große Order“/);
  // auch als Limit- oder Stop-Order
  assert.throws(() => g.placeOrder(lead, { symbol: 'NVLT', side: 'buy', type: 'limit', price: Math.round(s.last * 100) / 100, qty: big, account: 'fund' }), /Große Fondsorder/);
  // unter der Schwelle: wie bisher
  g.placeOrder(lead, { symbol: 'NVLT', side: 'buy', type: 'market', qty: Math.floor(10_000 / s.last), account: 'fund' });
  const held0 = acc.positions.NVLT?.qty ?? 0;
  assert.ok(held0 > 0);
  // Antrag nur für Manager; Verkauf nur, was der Fonds hält
  assert.throws(() => g.clubs.proposeVote(lead, club.id, { type: 'trade', symbol: 'AEGS', side: 'sell', pct: 30 }), /hält keine AEGS/);
  assert.throws(() => g.clubs.proposeVote(lead, club.id, { type: 'trade', symbol: 'NVLT', side: 'buy', pct: 0 }), /1 bis 100/);
  const v = g.clubs.proposeVote(lead, club.id, { type: 'trade', symbol: 'NVLT', side: 'buy', pct: 30 });
  assert.match(v.question, /Kaufen: NVLT für bis zu 30 % des Fondsvermögens/);
  g.clubs.castVote(lead, club.id, v.id, 'yes');
  g.clubs.castVote(a, club.id, v.id, 'yes');       // 75 % dafür
  assert.equal(v.status, 'angenommen');
  assert.match(v.result, /Market-Order über \d+ NVLT/);
  assert.ok(acc.positions.NVLT.qty > held0 + big / 2, 'Order ausgeführt');
  const eq = g.equity(acc);
  assert.ok((acc.positions.NVLT.qty - held0) * s.last <= 0.31 * eq, 'höchstens der beschlossene Anteil');
  // Freigabe gilt nur für die Abstimmung selbst
  assert.throws(() => g.placeOrder(lead, { symbol: 'NVLT', side: 'sell', type: 'market', qty: acc.positions.NVLT.qty, account: 'fund' }), /Große Fondsorder/);
  // abgelehnt: nichts passiert
  ctx.clock.t += settings.game.dayMs;
  const v2 = g.clubs.proposeVote(lead, club.id, { type: 'trade', symbol: 'NVLT', side: 'sell', pct: 40 });
  const q = acc.positions.NVLT.qty;
  g.clubs.castVote(a, club.id, v2.id, 'no'); g.clubs.castVote(b, club.id, v2.id, 'no');
  assert.equal(v2.status, 'abgelehnt');
  assert.equal(acc.positions.NVLT.qty, q);
  void b;
});

test('Große Order: alleiniger Anleger braucht keine Abstimmung; Schwelle 0 schaltet die Sperre ab', async () => {
  const ctx = setup();
  const { g } = ctx;
  const m = await player(g, 'Alleinmanager'), x = await player(g, 'Mitgliedohneanteile');
  const club = g.clubs.create(m, { name: 'Alleinclan', tag: 'ALL' });
  g.clubs.join(x, club.id);
  const acc = g.clubs.openFund(m);
  g.clubs.invest(m, 40_000);
  toContinuous(ctx);
  g.placeOrder(m, { symbol: 'NVLT', side: 'buy', type: 'market', qty: Math.floor(30_000 / g.stocks.get('NVLT').last), account: 'fund' });
  assert.ok(acc.positions.NVLT.qty > 0);
  g.clubs.setMandate(m, 'wachstum');   // ohne weitere Anleger direkt
  g.clubs.invest(x, 10_000);
  settings.game.fundVoteTradePct = 0;
  try { g.placeOrder(m, { symbol: 'NVLT', side: 'sell', type: 'market', qty: acc.positions.NVLT.qty, account: 'fund' }); } finally { settings.game.fundVoteTradePct = 20; }
  assert.equal(acc.positions.NVLT?.qty ?? 0, 0);
});

test('Misstrauensvotum: angenommen übernimmt der Kandidat Clanleitung und Fonds, offene Fondsorders werden gestrichen', async () => {
  const { ctx, g, lead, a, b, z, club, acc } = await fundClub('MIS');
  toContinuous(ctx);
  const s = g.stocks.get('AEGS');
  g.placeOrder(lead, { symbol: 'AEGS', side: 'buy', type: 'limit', price: Math.round(s.last * 0.85 * 100) / 100, qty: 10, tif: 'gtc', account: 'fund' });
  assert.equal(g.ex.reserved(acc).count, 1);
  const v = g.clubs.proposeVote(a, club.id, { type: 'manager', candidate: z.name });
  assert.match(v.question, new RegExp(`${z.name} statt ${lead.name}`));
  g.clubs.castVote(a, club.id, v.id, 'yes');
  g.clubs.castVote(b, club.id, v.id, 'yes');       // 60 % dafür
  assert.equal(v.status, 'angenommen');
  assert.equal(club.founder, z.id);
  assert.equal(acc.owner, z.id);
  assert.equal(g.ex.reserved(acc).count, 0, 'Fondsorders gestrichen');
  assert.throws(() => g.placeOrder(lead, { symbol: 'AEGS', side: 'buy', type: 'market', qty: 1, account: 'fund' }), /Fonds/);
  g.placeOrder(z, { symbol: 'AEGS', side: 'buy', type: 'market', qty: 1, account: 'fund' });
  assert.equal(g.clubs.view(z).club.isFounder, true);
  // Kandidat nicht mehr im Clan: angenommen, aber nicht umgesetzt
  ctx.clock.t += settings.game.dayMs;
  const v2 = g.clubs.proposeVote(lead, club.id, { type: 'manager', candidate: b.name });
  g.clubs.leave(b);
  g.clubs.castVote(lead, club.id, v2.id, 'yes'); g.clubs.castVote(a, club.id, v2.id, 'yes');
  assert.equal(v2.status, 'angenommen');
  assert.match(v2.result, /nicht umgesetzt: .*kein Mitglied mehr/);
  assert.equal(club.founder, z.id);
});

test('„Mein Tag“, Saisonende und Neustart: offene Abstimmung als Eintrag, Auflösung bricht ab, Abstimmungen werden gespeichert', async () => {
  const { g, lead, a, b, club } = await fundClub('TAG');
  const v = g.clubs.proposeVote(lead, club.id, { type: 'mandate', mandate: 'dividende' });
  const items = g.todo.items(a);
  const it = items.find((x) => x.id === `fvote-${v.id}`);
  assert.ok(it, 'Eintrag „Abstimmung im Clan-Fonds offen“');
  assert.equal(it.title, 'Abstimmung im Clan-Fonds offen');
  assert.equal(it.target.anchor, 'clVotes');
  g.clubs.castVote(a, club.id, v.id, 'no');
  assert.ok(!g.todo.items(a).some((x) => x.id === `fvote-${v.id}`), 'nach der Stimme erledigt');
  // gespeichert: Snapshot enthält die Abstimmung
  const snap = JSON.parse(JSON.stringify(g.clubs.snapshot()));
  assert.equal(snap.list.find((c) => c.id === club.id).votes[0].id, v.id);
  // Saisonende: Fonds aufgelöst → Abstimmung abgebrochen, Anleger erfahren es
  g.clubs.seasonEnd('Test');
  assert.equal(v.status, 'abgebrochen');
  assert.match(inbox(b), /abgebrochen/);
});

test('Große Order: Stückeln am selben Handelstag umgeht die Abstimmung nicht, Verkäufe zählen einzeln', async () => {
  const { ctx, g, lead, a, b, club, acc } = await fundClub('STK');
  toContinuous(ctx);
  const s = g.stocks.get('NVLT'), eq = () => g.equity(acc);
  const qty = (share) => Math.floor((share * eq()) / (s.book.bestAsk() ?? s.last));
  const buy = (share, o = {}) => g.placeOrder(lead, { symbol: 'NVLT', side: 'buy', type: 'market', account: 'fund', ack: true, qty: qty(share), ...o });
  buy(0.1); step(ctx);
  const done = acc.dayBuys.by.NVLT;
  assert.ok(done > 0.08 * eq() && done < 0.11 * eq(), String(done));
  // offene Orders zählen mit: Limit weit unter dem Markt, Kauf-Stopp über dem Markt (OCO nur einmal)
  const lim = Math.round(s.last * 0.93);
  const open = buy(0.05, { type: 'limit', price: lim });
  assert.throws(() => buy(0.07), /Mit den heutigen Käufen und offenen Kauforders in NVLT.*Abstimmung „Große Order“ oder ordere höchstens \d+ Stück/);
  g.cancelOrder(lead, open.id); step(ctx);
  buy(0.05, { type: 'stop', trigger: Math.round(s.last * 1.12) });
  assert.throws(() => buy(0.07), /heutigen Käufen/);
  // anderer Wert: eigene Rechnung
  const s2 = g.stocks.get('WBNK') ?? [...g.stocks.values()].find((x) => x.kind === 'stock' && x !== s);
  g.placeOrder(lead, { symbol: s2.symbol, side: 'buy', type: 'market', account: 'fund', ack: true, qty: Math.floor((0.15 * eq()) / s2.last) });
  g.ex.cancelAll(acc.id); step(ctx, 2);
  // Verkäufe zählen einzeln und machen keinen Platz für neue Käufe
  const held = acc.positions.NVLT.qty;
  for (let i = 0; i < 3; i++) g.placeOrder(lead, { symbol: 'NVLT', side: 'sell', type: 'market', account: 'fund', ack: true, qty: Math.floor(held / 3) });
  step(ctx, 2);
  assert.ok((acc.positions.NVLT?.qty ?? 0) <= 2);
  assert.throws(() => buy(0.15), /heutigen Käufen/);
  // übersteht einen Neustart
  g.flush(true);
  assert.equal(JSON.parse(g.store.db.prepare('SELECT data FROM accounts WHERE id = ?').get(acc.id).data).dayBuys.by.NVLT, acc.dayBuys.by.NVLT);
  // beschlossene Order: läuft trotz der heutigen Käufe und zählt nicht zur Tagessumme
  const before = acc.dayBuys.by.NVLT, v = g.clubs.proposeVote(lead, club.id, { type: 'trade', symbol: 'NVLT', side: 'buy', pct: 40 });
  g.clubs.castVote(lead, club.id, v.id, 'yes'); g.clubs.castVote(a, club.id, v.id, 'yes');
  step(ctx, 12);
  assert.ok((acc.positions.NVLT?.qty ?? 0) * s.last > 0.25 * eq(), 'beschlossen und gekauft');
  assert.equal(acc.dayBuys.by.NVLT, before);
  buy(0.05); step(ctx);
  // neuer Handelstag: Summe beginnt von vorn
  const d = g.day;
  for (let i = 0; i < 400 && g.day === d; i++) step(ctx);
  toContinuous(ctx);
  assert.equal(g.clubs.fundBuysToday(acc, s), 0);
  g.store.close();
});
