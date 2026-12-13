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

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-g-')), t0 = Date.now()) {
  const clock = { t: t0 };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  return { g, clock, dir, store };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const until = (ctx, pred, max = 400) => { for (let i = 0; i < max && !pred(); i++) step(ctx); assert.ok(pred(), 'Bedingung nicht erreicht'); };
const toContinuous = (ctx) => until(ctx, () => ctx.g.market.phase === 'continuous');
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;

test('Handelstag: Vorbörse → Eröffnungsauktion → Handel → Schlussauktion → neuer Tag', async () => {
  const ctx = setup();
  const seen = new Set();
  for (let i = 0; i < 130; i++) { step(ctx); seen.add(ctx.g.market.phase); }
  for (const ph of ['opening', 'continuous', 'closing']) assert.ok(seen.has(ph), ph);   // Turbo: auf den Schluss folgt direkt die nächste Vorbörse
  assert.ok(ctx.g.day >= 2, 'mindestens ein neuer Handelstag');
  assert.ok(ctx.store.dailyBars('NVLT').length >= 1, 'Tageskerze gespeichert');
});

test('Orders in der Vorbörse werden in der Eröffnungsauktion ausgeführt', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Auktion');
  step(ctx);
  assert.notEqual(g.market.phase, 'continuous');
  const o = g.placeOrder(a, { symbol: 'RHBK', side: 'buy', type: 'market', qty: 200 });
  assert.equal(o.status, 'open', 'gesammelt, nicht sofort ausgeführt');
  assert.equal(g.portfolio(a).orders[0].status, 'queued');
  toContinuous(ctx);
  assert.equal(a.positions.RHBK?.qty, 200);
  assert.equal(g.stocks.get('RHBK').lastAuction.kind, 'open');
});

test('Leerverkauf: Short eröffnen, Erlös gebunden, eindecken', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Alice');
  toContinuous(ctx);
  const o = g.placeOrder(a, { symbol: 'RHBK', side: 'sell', type: 'market', qty: 1000 });
  assert.equal(o.status, 'filled');
  assert.equal(a.positions.RHBK.qty, -1000);
  const m = g.margin(a);
  assert.ok(m.short > 15_000);
  assert.ok(Math.abs(m.buyingPower - (a.cash - m.short)) < 1e-6);
  g.placeOrder(a, { symbol: 'RHBK', side: 'buy', type: 'market', qty: 1000 });
  assert.equal(a.positions.RHBK, undefined);
});

test('Initial Margin begrenzt Leerverkäufe – offene Orders zählen mit', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Margin');
  toContinuous(ctx);
  const s = g.stocks.get('NVLT');
  const px = Math.round(s.last * 1.1 * 100) / 100;           // ruht über dem Markt
  const qty = Math.floor(150_000 / px);                       // 150 k Short bei 200 k Kapazität
  g.placeOrder(a, { symbol: 'NVLT', side: 'sell', type: 'limit', qty, price: px });
  assert.throws(() => g.placeOrder(a, { symbol: 'NVLT', side: 'sell', type: 'limit', qty, price: px }), /Margin reicht nicht/);
});

test('Margin Call deckt Shorts teilweise ein, bis die Auslastung wieder passt', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Bär');
  toContinuous(ctx);
  g.placeOrder(a, { symbol: 'RHBK', side: 'sell', type: 'market', qty: 6000 });
  const q0 = -a.positions.RHBK.qty;
  const s = g.stocks.get('RHBK');
  const p1 = a.cash / (1.25 * q0);            // Eigenkapital ≈ 25 % des Short-Volumens < 30 %
  s.fair = p1; s.last = p1; s.refAuction = p1;
  s.book.cancelAllOf(`bot:mm:${s.symbol}`); s.mmState = null;
  assert.ok(g.margin(a).usage >= 1);
  until(ctx, () => g.margin(a).usage < 1 || g.market.phase !== 'continuous', 30);
  assert.ok(-(a.positions.RHBK?.qty ?? 0) < q0, 'eingedeckt');
  assert.ok(-(a.positions.RHBK?.qty ?? 0) > 0, 'nur teilweise eingedeckt');
  assert.ok(a.achievements.includes('margin_call'));
});

test('Stop-Loss löst aus, Bracket-Order aktiviert Ausstiege erst nach Ausführung', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Stopper');
  toContinuous(ctx);
  const s = g.stocks.get('MEDX');
  g.placeOrder(a, { symbol: 'MEDX', side: 'buy', type: 'market', qty: 50 });
  const c = g.placeOrder(a, { symbol: 'MEDX', side: 'sell', type: 'stop', qty: 50, trigger: s.last * 0.97 });
  assert.equal(c.status, 'conditional');
  // Bracket: Kauf-Limit unter dem Markt → Ausstiege warten
  const lim = Math.round(s.last * 0.9 * 100) / 100;
  g.placeOrder(a, { symbol: 'MEDX', side: 'buy', type: 'limit', qty: 10, price: lim, bracket: { stopTrigger: lim * 0.95, tpTrigger: lim * 1.1 } });
  assert.equal(g.ex.condOrders.filter((x) => x.parent && x.status === 'pending').length, 2);
  // Kurs fällt → Stop-Loss
  s.fair *= 0.9; s.last = s.last * 0.95; s.mmState = null;
  // der Sprung kann eine Volatilitätsunterbrechung auslösen (Stopps ruhen dann) – bis zu 40 Takte auf die Auslösung warten
  for (let i = 0; i < 40 && (a.positions.MEDX?.qty ?? 0) >= 50; i++) step(ctx, 1);
  assert.ok((a.positions.MEDX?.qty ?? 0) < 50, 'Stop ausgelöst');
});

test('OCO: Ausführung eines Beins löscht das andere', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Oco');
  toContinuous(ctx);
  const s = g.stocks.get('HLIO');
  g.placeOrder(a, { symbol: 'HLIO', side: 'buy', type: 'market', qty: 100 });
  g.placeOrder(a, { symbol: 'HLIO', side: 'sell', type: 'takeprofit', qty: 100, trigger: s.last * 1.05, oco: { trigger: s.last * 0.95 } });
  assert.equal(g.ex.condOrders.filter((c) => c.owner === a.id).length, 2);
  s.last *= 1.06; s.fair *= 1.06; s.mmState = null;
  step(ctx, 2);
  assert.equal(g.ex.condOrders.filter((c) => c.owner === a.id).length, 0);
});

test('Dividende: Zahlung am Ex-Tag, Kurs um den Betrag gesenkt, ruhende Orders gelöscht', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Divi');
  toContinuous(ctx);
  const s = g.stocks.get('HLIO');
  g.placeOrder(a, { symbol: 'HLIO', side: 'buy', type: 'market', qty: 1000 });
  g.placeOrder(a, { symbol: 'HLIO', side: 'buy', type: 'limit', qty: 10, price: Math.round(s.last * 0.9 * 100) / 100, tif: 'gtc' });
  const cash = a.cash, last = s.last;
  g.ex.exDividend(s, 0.5);
  assert.equal(Math.round((a.cash - cash) * 100) / 100, 500);
  assert.ok(Math.abs(s.last - (last - 0.5)) < 0.011);
  assert.equal(s.book.openOrdersOf(a.id).length, 0);
});

test('Neustart: Depot, offene und bedingte Orders bleiben erhalten', async () => {
  const ctx = setup();
  const { g, dir } = ctx;
  const a = await player(g, 'Persist');
  toContinuous(ctx);
  const s = g.stocks.get('KRMA');
  g.placeOrder(a, { symbol: 'KRMA', side: 'buy', type: 'market', qty: 300 });
  const o = g.placeOrder(a, { symbol: 'KRMA', side: 'buy', type: 'limit', qty: 50, price: Math.round(s.last * 0.85 * 100) / 100, tif: 'gtc' });
  g.placeOrder(a, { symbol: 'KRMA', side: 'sell', type: 'trailing', qty: 300, trailPct: 5 });
  step(ctx);
  const tok = g.sessions.create(a.id);
  g.flush(true);
  ctx.store.close();
  const ctx2 = setup(dir, ctx.clock.t);
  const a2 = ctx2.g.players.get(a.id);
  assert.equal(a2.positions.KRMA.qty, 300);
  assert.equal(ctx2.g.stocks.get('KRMA').book.openOrdersOf(a.id)[0]?.id, o.id);
  assert.equal(ctx2.g.ex.condOrders.filter((c) => c.owner === a.id).length, 1);
  assert.equal(ctx2.g.byToken(tok)?.id, a.id, 'Sitzung gilt weiter');
  assert.ok(ctx2.store.journal(a.id, 1).length >= 1, 'Journal gespeichert');
});

test('Anmeldung: falsches Passwort, Sperre nach Fehlversuchen, Passwortwechsel meldet ab', async () => {
  const ctx = setup();
  const { g } = ctx;
  const { player: p, token } = await g.register({ name: 'Login', password: 'geheim123' });
  await assert.rejects(g.register({ name: 'login', password: 'geheim123' }), /vergeben/);
  await assert.rejects(g.login('Login', 'falsch'), /falsch/);
  for (let i = 0; i < 9; i++) await g.login('Login', 'falsch').catch(() => {});
  await assert.rejects(g.login('Login', 'geheim123'), /Fehlversuche/);
  const r = await g.updateProfile(p, { password: 'neuesPasswort', oldPassword: 'geheim123' });
  assert.equal(g.byToken(token), null, 'alte Sitzung beendet');
  assert.equal(g.byToken(r.token)?.id, p.id);
});

test('Admin-Einrichtung nur mit Code, danach geschlossen', async () => {
  const ctx = setup();
  const { g } = ctx;
  const p = await player(g, 'Chefin');
  assert.equal(p.isAdmin, false, 'erster Spieler wird nicht automatisch Admin');
  assert.throws(() => g.claimAdmin(p, 'falsch'), /falsch/);
  g.claimAdmin(p, g.setupCode);
  assert.equal(p.isAdmin, true);
  const q = await player(g, 'Zweite');
  assert.throws(() => g.claimAdmin(q, 'egal'), /bereits/);
});

test('Sperren beendet Orders, Battles und Sitzungen; Löschen entfernt den Spieler dauerhaft', async () => {
  const ctx = setup();
  const { g, dir } = ctx;
  const admin = await player(g, 'Admin');
  g.claimAdmin(admin, g.setupCode);
  const { player: b, token } = await g.register({ name: 'Bob', password: 'geheim123' });
  toContinuous(ctx);
  const s = g.stocks.get('VOLT');
  g.placeOrder(b, { symbol: 'VOLT', side: 'buy', type: 'limit', qty: 5, price: Math.round(s.last * 0.9 * 100) / 100, tif: 'gtc' });
  g.bat.challenge(admin, 'Bob', g.bat.durations()[0], 'arena');
  g.bat.respond(b, g.bat.mine(b.id).invites[0].id, true);
  assert.ok(g.bat.active(b.id));
  g.adminAction(admin, 'ban', { id: b.id });
  assert.equal(s.book.openOrdersOf(b.id).length, 0);
  assert.equal(g.bat.active(b.id), undefined);
  assert.equal(g.byToken(token), null);
  assert.throws(() => g.adminAction(admin, 'ban', { id: admin.id }), /eigenen Konto/);
  g.adminAction(admin, 'delete', { id: b.id });
  g.flush(true);
  ctx.store.close();
  const ctx2 = setup(dir, ctx.clock.t);
  assert.equal(ctx2.g.byName('Bob'), null);
  assert.ok(ctx2.store.auditLog().some((x) => x.action === 'delete'));
});

test('Battle Arena: eigenes Depot, Ende mit Elo-Wertung', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Ares');
  const b = await player(g, 'Bia');
  toContinuous(ctx);
  g.bat.challenge(a, 'Bia', g.bat.durations()[0], 'arena');
  const bt = g.bat.respond(b, g.bat.mine(b.id).invites[0].id, true);
  g.placeOrder(a, { symbol: 'NVLT', side: 'buy', type: 'market', qty: 50, account: 'battle' });
  assert.ok(g.battleAccounts.get(bt.aAcc).positions.NVLT, 'Kauf im Battle-Depot');
  assert.equal(a.positions.NVLT, undefined, 'Hauptdepot unberührt');
  bt.endsAt = Date.now() - 1;
  step(ctx);
  assert.equal(bt.status, 'done');
  assert.ok(a.elo !== 1000 || b.elo !== 1000 || bt.winner === null);
  assert.equal(g.battleAccounts.size, 0, 'Battle-Depots aufgeräumt');
  // Posteingang: Ergebnis zuerst, Du-Form, deutsches Zahlenformat, Revanche-Knopf
  const n = a.inbox.find((i) => i.kind === 'battle' && i.action?.rematch === bt.id);
  assert.ok(n, 'Meldung mit Revanche');
  assert.match(n.title, /^(Knapp |Deutlich )?(gewonnen|verloren|Gewonnen|Verloren)|^Unentschieden/);
  assert.match(`${n.title} | ${n.text}`, /Du [+−±]\d+,\d\d\u00a0%, Bia [+−±]\d+,\d\d\u00a0%( \| | – ).*Elo [+−±]\d+ \(jetzt [\d.]+\)\.$/);
  assert.doesNotMatch(`${n.title} ${n.text}`, /Ares|vs\.|Sieger:/, 'keine Selbstnennung in der dritten Person');
  const nb = b.inbox.find((i) => i.kind === 'battle' && i.action?.rematch);
  assert.match(`${nb.title} | ${nb.text}`, /Du [+−±][\d,]+\u00a0%, Ares /);
});

test('Battle über das Saisonende: Hinweis in der Ansicht und einmalige Nachricht an beide, Abbruch ohne Wertung', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Saisa');
  const b = await player(g, 'Saisb');
  toContinuous(ctx);
  const dur = Math.max(...g.bat.durations());
  g.season.endsAt = Date.now() + 60_000;   // Saison endet in einer Minute, das Battle liefe länger
  assert.equal(g.bat.mine(a.id).seasonEndsAt, g.season.endsAt);
  g.bat.challenge(a, 'Saisb', dur, 'arena');
  const bt = g.bat.respond(b, g.bat.mine(b.id).invites[0].id, true);
  assert.equal(g.bat.seasonCut(bt), true);
  assert.equal(g.bat.view(bt).seasonCut, g.season.endsAt, 'Ansicht trägt das Saisonende');
  const notes = (p) => p.inbox.filter((x) => x.title === 'Battle endet nach dem Saisonende');
  assert.equal(notes(a).length, 1, 'beim Start im Vorlauf sofort gewarnt');
  assert.equal(notes(b).length, 1);
  assert.match(notes(a)[0].text, /ohne Wertung abgebrochen \(keine Elo, keine XP\)/);
  step(ctx, 3);
  assert.equal(notes(a).length, 1, 'nur einmal je Battle');
  const elo = [a.elo, b.elo];
  g.bat.cancelAllRunning();
  assert.equal(bt.status, 'cancelled');
  assert.deepEqual([a.elo, b.elo], elo, 'keine Elo-Änderung');
  // Battle, das vor dem Saisonende endet: kein Hinweis
  g.season.endsAt = Date.now() + 10 * 86_400_000;
  g.bat.challenge(a, 'Saisb', g.bat.durations()[0], 'arena');
  const bt2 = g.bat.respond(b, g.bat.mine(b.id).invites[0].id, true);
  assert.equal(g.bat.seasonCut(bt2), false);
  assert.equal(g.bat.view(bt2).seasonCut, undefined);
});

test('Schnell-Battle gegen den Index-Bot', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Solo');
  toContinuous(ctx);
  g.bat.queueJoin(a, 'arena', g.bat.durations()[0], true);
  const bt = g.bat.active(a.id);
  assert.ok(bt?.bot);
  bt.endsAt = Date.now() - 1;
  step(ctx);
  assert.equal(bt.status, 'done');
});

test('Battle zwischen Menschen: Zustand der Bot-Erkennung macht niemanden zum Index-Bot', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Erste');
  const b = await player(g, 'Zweite');
  b.bot = { score: 0, signals: {}, level: 'ok', since: 0, notifiedAt: 0, checks: 0 };   // wie von der Bot-Erkennung angelegt
  toContinuous(ctx);
  const bt = g.bat.start(a, b, 'arena', 5);
  assert.equal(bt.bot, false);
  assert.ok(bt.bAcc, 'Battle-Depot für Spieler B');
  assert.equal(bt.bStart, g.cfg.battleCash);
  const v = g.bat.view(bt);
  assert.ok(Math.abs(v.bReturn) < 1, `Rendite B plausibel: ${v.bReturn}`);
  // alter Spielstand mit falsch markiertem Battle wird beim Laden annulliert
  const { Battles } = await import('./battles.js');
  const broken = { ...structuredClone(bt), id: 'kaputt', bot: true, bStart: 1, bAcc: undefined };
  const again = new Battles(g, { list: [broken] });
  assert.equal(again.list[0].status, 'annulled');
  assert.equal(again.list[0].bot, false);
});

test('Aufsicht: Geschäft weit abseits des Marktes zwischen zwei Spielern', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Schieber');
  const b = await player(g, 'Empfänger');
  toContinuous(ctx);
  const s = g.stocks.get('AEGS');
  g.placeOrder(b, { symbol: 'AEGS', side: 'buy', type: 'market', qty: 200 });
  s.book.cancelAllOf(`bot:mm:${s.symbol}`);
  const px = Math.round(s.last * 1.15 * 100) / 100;
  g.placeOrder(b, { symbol: 'AEGS', side: 'sell', type: 'limit', qty: 100, price: px });
  g.placeOrder(a, { symbol: 'AEGS', side: 'buy', type: 'limit', qty: 100, price: px });
  assert.ok(g.cases.some((c) => c.kind === 'offmarket' && c.owner === a.id));
  assert.equal(a.compliance.warnings, 1);
});

test('Parlament: Verfahren Lesung → Ausschuss → Abstimmung → Länderkammer, Quorum, Einpreisung', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx);
  const ps = [];
  for (let i = 0; i < 4; i++) ps.push(await player(g, `Wähler${i}`));
  const e = g.pol.pipeline.find((x) => x.stage === 'lesung');
  assert.ok(e, 'neue Vorlage in Erster Lesung');
  assert.ok(e.p > 0 && e.p < 1, 'Wahrscheinlichkeit eingepreist');
  const sec = Object.keys(e.bill.effects)[0];
  assert.ok(Math.abs(g.pol.expectFactors()[sec] - 1) > 0, 'Erwartung wirkt auf den Sektor');
  e.stageEndsAt = 0; g.pol.tick();
  assert.equal(e.stage, 'ausschuss');
  e.stageEndsAt = 0; g.pol.tick();
  assert.equal(e.stage, 'abstimmung');
  assert.equal(g.pol.cur, e);
  for (const p of ps) g.pol.vote(p, e.id, true);
  const v = g.pol.view(ps[0].id);
  assert.equal(v.voters, 4);
  assert.ok(v.weight > 0, 'Quorum erreicht');
  assert.equal(v.myVote, true);
  e.baseline = 0.9;                       // sicher angenommen
  g.pol.close();
  assert.ok(ps[0].votes >= 1);
  assert.ok(g.pol.pipeline.some((x) => x.stage === 'lesung' && x !== e), 'nächste Vorlage startet');
  if (g.pol.pipeline.includes(e)) {
    assert.equal(e.stage, 'laenderkammer');
    for (let i = 0; i < 3 && g.pol.pipeline.includes(e); i++) { e.stageEndsAt = 0; g.pol.tick(); }
  }
  assert.ok(!g.pol.pipeline.includes(e), 'Verfahren abgeschlossen');
  assert.equal(g.pol.history[0].billId, e.bill.id);
});

test('Spielervorlage: nur Parteimitglieder, Mitzeichner, kommt als nächste Vorlage', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx);
  const [a, b, c] = [await player(g, 'Antrag'), await player(g, 'Mitz1'), await player(g, 'Mitz2')];
  assert.throws(() => g.pol.propose(a, { template: 'foerder', sector: 'auto' }), /Parteimitglieder/);
  g.gov.join(a, 'ga');
  g.pol.propose(a, { template: 'foerder', sector: 'auto' });
  assert.throws(() => g.pol.propose(a, { template: 'steuer', sector: 'tech' }), /bereits/);
  const id = g.pol.proposals[0].id;
  g.pol.cosign(b, id); g.pol.cosign(c, id);
  assert.equal(g.pol.view(b.id).proposals[0].cosigners, 2);
  g.pol.pipeline = [];
  g.pol.newBill();
  assert.equal(g.pol.pipeline[0].source, 'player');
  assert.match(g.pol.pipeline[0].bill.title, /Förderprogramm für die Automobilindustrie/);
  assert.equal(g.pol.proposals.length, 0);
});

test('Regierung: Koalition mit Mehrheit, Partei gründen, Wahl mit Spielerstimmen, Amt sperrt Sektor', async () => {
  const ctx = setup();
  const { g } = ctx;
  const gov = g.gov;
  const coal = gov.coalition;
  assert.ok(coal && coal.parties.reduce((a, id) => a + gov.seats[id], 0) > 100, 'Mehrheitskoalition');
  assert.equal(gov.ministers.length, 7);
  const ps = [];
  for (let i = 0; i < 6; i++) ps.push(await player(g, `Partei${i}`));
  gov.found(ps[0], { name: 'Aktionärspartei', short: 'AKP', pos: { markt: 1, staat: -1, oeko: 0 } });
  assert.equal(ps[0].cash, settings.game.startCash - 5000);
  assert.throws(() => gov.vote(ps[1], gov.parties[0].id), /Wahlzettel/);
  gov.join(ps[1], gov.parties[0].id); gov.join(ps[2], gov.parties[0].id);
  for (const p of ps) gov.vote(p, gov.parties[0].id);
  settings.game.playerWeight = 1;
  gov.holdNow();
  settings.game.playerWeight = 0.4;
  const akp = gov.parties[0].id;
  assert.ok(gov.seats[akp] > 100, 'Spielerpartei gewinnt die Wahl');
  assert.ok(gov.coalition.parties.includes(akp));
  const m = gov.ministers.find((x) => x.pid === ps[0].id);
  assert.ok(m, 'Gründer wird Minister/in');
  const sector = (await import('./world.js')).MINISTRIES.find((x) => x.id === m.ministry).sectors[0];
  const sym = [...g.stocks.values()].find((s) => s.sector === sector).symbol;
  toContinuous(ctx);
  assert.throws(() => g.placeOrder(ps[0], { symbol: sym, side: 'buy', type: 'market', qty: 1 }), /Interessenkonflikt/);
  assert.equal(g.profile(ps[0]).office.ministry.length > 0, true);
  // Lobby
  const cash = ps[3].cash;
  gov.lobbyDonate(ps[3], { partyId: 'lmp', amount: 6000, sector: 'banks', direction: 'plus' });
  assert.equal(ps[3].cash, cash - 6000);
  assert.equal(gov.view().lobby[0].name, ps[3].name);
  assert.throws(() => gov.lobbyDonate(ps[3], { partyId: 'lmp', amount: 100, sector: 'banks' }), /ab 5\.000/);
});

test('Anleihen: Zinserhöhung drückt den Kurs, Kupon wird gezahlt, Rendite aus dem Kurs', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Rentner');
  const b10 = g.stocks.get('WIB10');
  const c0 = g.assets.curve();
  const before = g.econ.valueOf(b10, g.econ.ctx());
  g.econ.revalue(() => { g.macro.rate += 1; });
  const c1 = g.assets.curve();
  const after = g.econ.valueOf(b10, g.econ.ctx());
  assert.ok(after < before, `10-jährige verliert (${before.toFixed(2)} → ${after.toFixed(2)})`);
  assert.ok(c1.y2 - c0.y2 > c1.y10 - c0.y10 && c1.y10 > c0.y10, 'kurzes Ende reagiert stärker (Abflachung)');
  const y = g.assets.info(b10).yield;
  assert.ok(y > 2 && y < 8, `Rendite plausibel: ${y}`);
  toContinuous(ctx);
  g.placeOrder(a, { symbol: 'WIB10', side: 'buy', type: 'market', qty: 100 });
  assert.equal(a.positions.WIB10.qty, 100);
  const cash = a.cash;
  b10.asset.couponStart = g.day - settings.game.quarterDays;
  g.assets.newDay();
  assert.ok(Math.abs(a.cash - cash - 100 * 0.75) < 0.01, 'Kupon 3 % / 4 je 100 €');
  const curve = g.assets.curve();
  assert.equal(curve.points.length, 9);
});

test('Übernahme: Angebot eingepreist, Andienung wird zum Angebotspreis abgerechnet', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Andiener');
  toContinuous(ctx);
  g.placeOrder(a, { symbol: 'GRNH', side: 'buy', type: 'market', qty: 50 });
  const fvBefore = g.econ.valueOf(g.stocks.get('GRNH'), g.econ.ctx());
  const o = g.corp.takeover('GRNH', 'HLIO');
  const expect = o.p * o.price + (1 - o.p) * fvBefore;
  assert.ok(Math.abs(g.econ.valueOf(g.stocks.get('GRNH'), g.econ.ctx()) / expect - 1) < 0.02, 'Angebot mit Erfolgswahrscheinlichkeit eingepreist');
  assert.equal(g.company('GRNH', a.id).corporate.offer.role, 'target');
  g.corp.tender(a, 'GRNH', 50);
  assert.throws(() => g.corp.tender(a, 'GRNH', 51), /nur 50/);
  o.p = 1; o.endDay = g.day;
  const cash = a.cash;
  g.corp.newDay();
  assert.equal(a.positions.GRNH?.qty ?? 0, 0);
  assert.ok(Math.abs(a.cash - cash - 50 * o.price) < 0.01);
  assert.ok(g.stocks.get('GRNH').control, 'Abfindungsangebot');
});

test('Szenario und Neustart: Ausgangslage wirkt, Politik/Anleihen/Angebote überstehen den Neustart', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-g-'));
  const ctx = setup(dir);
  const { g } = ctx;
  const { applyScenario } = await import('./scenarios.js');
  applyScenario(g, 'kiblase');
  assert.equal(g.season.scenario.id, 'kiblase');
  assert.ok(g.stocks.get('NVLT').mis > 0.25);
  const p = await player(g, 'Politiker');
  g.gov.found(p, { name: 'Neustartpartei', short: 'NSP' });
  g.corp.takeover('KRMA', 'NVLT');
  step(ctx, 3);
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  assert.equal(g2.season.scenario.id, 'kiblase');
  assert.equal(g2.gov.parties[0].short, 'NSP');
  assert.equal(g2.players.get(p.id).party, g2.gov.parties[0].id);
  assert.equal(g2.corp.offers[0].target, 'KRMA');
  assert.ok(g2.stocks.get('WIB10').asset.couponStart >= 0);
  assert.ok(Math.abs(g2.stocks.get('WIB10').last - g.stocks.get('WIB10').last) < 0.01);
});

test('Saisonende: Rückblick, Ruhmeshalle, Reset, Liga', async () => {
  const ctx = setup();
  const { g } = ctx;
  const ps = [];
  for (let i = 0; i < 6; i++) ps.push(await player(g, `Saison${i}`));
  toContinuous(ctx);
  settings.game.minTradesRanked = 1;
  ps.forEach((p, i) => { g.placeOrder(p, { symbol: 'RHBK', side: 'buy', type: 'market', qty: 100 * (i + 1) }); p.cash += i * 1000; });
  g.prog.refresh();
  g.endSeason();
  settings.game.minTradesRanked = 5;
  assert.equal(g.season.n, 2);
  assert.equal(g.season.endsAt - g.season.startedAt, g.cfg.seasonDays * g.cfg.dayMs, 'Turbo: Saison in Handelstagen');
  assert.ok(g.prog.hallOfFame[0].top.length >= 6);
  for (const p of ps) {
    assert.equal(p.cash, settings.game.startCash);
    assert.ok(p.recap && p.recap.season === 1);
    assert.ok(p.inbox.some((x) => x.kind === 'season'));
  }
  assert.ok(ps.some((p) => p.achievements.includes('season_gold')));
});

test('Aufgaben & XP: Trades zählen, Level steigt', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Fleißig');
  toContinuous(ctx);
  a.quests.daily = [{ id: 'd_trade3', progress: 0, done: false }, ...a.quests.daily.slice(1)];
  for (let i = 0; i < 3; i++) g.placeOrder(a, { symbol: 'STHL', side: 'buy', type: 'market', qty: 10 });
  const q = g.prog.quests(a);
  assert.ok(q.daily.find((x) => x.id === 'd_trade3').done);
  assert.ok(a.xp >= 30);
});

test('Kalender und Briefing liefern Termine', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Leser');
  step(ctx, 2);
  const cal = g.calendar();
  assert.ok(cal.items.some((i) => i.kind === 'earnings'));
  assert.ok(cal.items.some((i) => i.kind === 'cb'));
  assert.ok(cal.items.every((i, k) => k === 0 || cal.items[k - 1].ts <= i.ts), 'sortiert');
  const b = g.briefing(a);
  assert.ok(Array.isArray(b.today) && b.phase.label);
  const c = g.company('NVLT');
  assert.equal(c.fairValue, undefined, 'kein Fundamentalwert für Spieler');
  assert.ok(c.analysts.low <= c.analysts.high);
});

test('Kommentare: Länge, Takt, Stummschaltung', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Redner');
  const c = g.social.postComment(a, 'stock:NVLT', 'Starke Zahlen erwartet!');
  assert.ok(c.id);
  assert.throws(() => g.social.postComment(a, 'stock:NVLT', 'Noch einer'), /warte/);
  assert.throws(() => g.social.postComment(a, 'stock:XXXX', 'Hallo Welt'), /Kommentarziel/);
  a.mutedUntil = Date.now() + 60_000;
  g.social.lastComment.clear();
  assert.throws(() => g.social.postComment(a, 'stock:NVLT', 'Hallo Welt'), /stummgeschaltet/);
  assert.equal(g.social.comments('stock:NVLT').length, 1);
});

test('Nachrichten: Themen wirken auf Öl, Gold, Anleihen; Folgemeldungen schwächer', async () => {
  const { g } = setup();
  const { analyze } = await import('./newsanalysis.js');
  const fair = (s) => g.stocks.get(s).fair;
  const add = (id, title) => {
    const a = analyze(title);
    const n = { id, title, source: 'Test', real: true, sentiment: a.sentiment, sectors: a.sectors, ts: Date.now(), analysis: a };
    g.addNews(n);
    return n;   // Folgemeldungen und Meldungen ohne Wirkung bleiben unsichtbar (wibonews.js) – Wirkung steht am Objekt
  };
  const o0 = fair('OEL'), b0 = fair('WIB10');
  const n1 = add('t1', 'Ölpreis steigt drastisch nach Förderkürzung');
  assert.ok(fair('OEL') > o0 * 1.02, 'Öl teurer');
  assert.ok(n1.affected.includes('OEL'));
  const o1 = fair('OEL');
  const n2 = add('t2', 'Förderkürzung: Ölpreis steigt drastisch');
  assert.ok(n2.analysis.followUp, 'als Folgemeldung erkannt');
  assert.ok(fair('OEL') / o1 - 1 < (o1 / o0 - 1) * 0.6, 'Folgemeldung wirkt schwächer');
  const g0 = fair('GOLD');
  add('t3', 'Krieg eskaliert: Großangriff auf Hauptstadt');
  assert.ok(fair('GOLD') > g0, 'Gold als sicherer Hafen');
  add('t4', 'Notenbank erhöht Leitzins kräftig');
  assert.ok(fair('WIB10') < b0 * 1.01, 'lange Anleihe unter Druck');
  const n5 = add('t5', 'Gast im Restaurant: Unfall auf der A7');
  assert.ok(!n5.affected?.length, 'irrelevante Meldung bewegt nichts');
});

test('Version: Änderungsprotokoll passt zur Versionsnummer', async () => {
  const { VERSION, CHANGELOG } = await import('./version.js');
  assert.match(VERSION.version, /^\d+\.\d+\.\d+$/);
  assert.equal(CHANGELOG[0].version, VERSION.version, 'neuester Changelog-Eintrag = package.json-Version');
  for (const e of CHANGELOG) { assert.ok(e.title && e.items.length); for (const i of e.items) assert.ok(['neu', 'besser', 'fix'].includes(i.type)); }
});
