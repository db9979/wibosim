import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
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
  step(ctx, 3);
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

test('Parlament: Quorum, Abstimmung, Beschluss wirkt; Einpreisung nur als Erwartung', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx);
  const ps = [];
  for (let i = 0; i < 4; i++) ps.push(await player(g, `Wähler${i}`));
  const cur = g.pol.cur;
  assert.ok(cur);
  for (const p of ps) g.pol.vote(p, cur.id, true);
  const v = g.pol.view(ps[0].id);
  assert.equal(v.voters, 4);
  assert.ok(v.weight > 0, 'Quorum erreicht');
  assert.equal(v.myVote, true);
  g.pol.close();
  assert.ok(g.pol.history[0].billId === cur.bill.id);
  assert.ok(g.pol.cur && g.pol.cur.id !== cur.id, 'neue Vorlage');
  assert.ok(ps[0].votes >= 1);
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
