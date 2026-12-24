// Stufen 1–10 und Aufgaben nach Machbarkeit in Echtzeit mit fester Uhr: Wochenende (Sa 12.12.2026), Feiertag (24.12.2026),
// Anmeldung Freitagabend, Limit im Abendhandel zählt für den Einstieg, Clan-Einladung an gesperrte Spieler, Firma mit
// Opt-out, Ersetzen unmachbarer Aufgaben, abgeschaltete Funktionen, Stufentabelle, Migration der Einstellungen,
// Trades je Order, Stop nur als Absicherung, Wochenrendite zum Wochenschluss, Stufenaufstieg und Stufe 10.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'realtime';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const DEFAULTS = { game: { ...settings.game } };
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { QUESTS, questOk, questFair, questDef, xpForLevel, levelOf } = await import('./progress.js');
const { unlMigrate, UNL_TABLE_VERSION } = await import('./unlschema.js');
const { UNL_FEATURES, UNL_MAX_LEVEL, unlStages, unlXpFor } = await import('../public/js/unlocks.js');
const { ONB_TASKS } = await import('./onboarding.js');

Object.assign(settings.game, { rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;
const BASE = { ...settings.game };

const dirs = [process.env.DATA_DIR];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

let no = 0;
function setup(iso, cfg = {}) {
  Object.assign(settings.game, BASE, cfg);
  const clock = { t: Date.parse(iso) };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-stufen-'));
  dirs.push(dir);
  const sent = [];
  const g = new Game({ store: new Store(dir), now: () => clock.t, sendTo: (pid, m) => sent.push({ pid, ...m }) });
  g.tick();
  const reg = async (name = 'Spieler') => (await g.register({ name: `${name}${++no}`, password: 'geheim123' })).player;
  const run = (ms, step = 5_000) => { for (let t = 0; t < ms; t += step) { clock.t += step; g.tick(); } };
  return { g, clock, sent, reg, run };
}
const OPEN_ONLY = ['d_trade3', 'd_maker', 'd_auction', 'd_profit'];
const stock = (g) => [...g.stocks.values()].find((s) => s.kind === 'stock' && !s.delisted && !s.allDay && s.last > 5);

test('Stufentabelle 1–10: Kurve 50·(N−1)·N, je Stufe 2–9 etwas Neues, Stufe 10 Abschluss', () => {
  const want = { 1: 0, 2: 100, 3: 300, 4: 600, 5: 1000, 6: 1500, 7: 2100, 8: 2800, 9: 3600, 10: 4500 };
  for (const [n, xp] of Object.entries(want)) {
    assert.equal(xpForLevel(Number(n)), xp, `Stufe ${n}`);
    assert.equal(unlXpFor(Number(n)), xp);
    assert.equal(levelOf(xp), Number(n));
    if (xp > 0) assert.equal(levelOf(xp - 1), Number(n) - 1);
  }
  assert.equal(UNL_MAX_LEVEL, 10);
  const st = unlStages({});
  assert.deepEqual(st.map((x) => x.level), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (const x of st) if (x.level >= 2 && x.level <= 9) assert.ok(x.features.length >= 1, `Stufe ${x.level} bringt etwas`);
  assert.deepEqual(Object.fromEntries(UNL_FEATURES.map((f) => [f.id, f.level])),
    { etf: 2, battlebot: 2, bond: 3, advorders: 3, battles: 3, clans: 4, commodity: 4, politics: 5, short: 6, derivs: 7, firm: 8, takeover: 9 });
  // Admin-Schwellen wirken auf die Leiter
  assert.ok(unlStages({ unlFirmLvl: 3 }).find((x) => x.level === 3).features.includes('firm'));
});

test('Einstellungen: alte Vorgaben (Tabelle 1) werden auf die neue Tabelle gehoben, eigene Werte bleiben', () => {
  const g1 = { unlEtfLvl: 2, unlClansLvl: 3, unlDerivsLvl: 5, unlTakeoverLvl: 6, unlShortLvl: 77, firmMinLevel: 6, onbDays: 7 };
  const out = unlMigrate(g1, DEFAULTS.game);
  assert.equal(g1.unlTable, UNL_TABLE_VERSION);
  assert.equal(g1.unlClansLvl, DEFAULTS.game.unlClansLvl);
  assert.equal(g1.unlDerivsLvl, 7);
  assert.equal(g1.unlTakeoverLvl, 9);
  assert.equal(g1.unlShortLvl, 77, 'bewusst geänderter Wert bleibt');
  assert.equal(g1.unlFirmLvl, 6, 'eigene Firmen-Mindeststufe geht in unlFirmLvl auf');
  assert.ok(!('firmMinLevel' in g1));
  assert.equal(g1.onbDays, 5);
  assert.ok(out.includes('unlDerivsLvl'));
  assert.deepEqual(unlMigrate(g1, DEFAULTS.game), [], 'nur einmal');
  const g2 = { firmMinLevel: 5 };
  unlMigrate(g2, DEFAULTS.game);
  assert.ok(!('unlFirmLvl' in g2), 'alte Vorgabe 5 → neue Vorgabe 8');
});

test('Samstag 12.12.2026: kein Handelstag – nur machbare Tagesaufgaben, Wochenendhandel nur wenn eingeschaltet', async () => {
  for (const weekendTrading of [true, false]) {
    const { g, reg } = setup('2026-12-12T10:00:00Z', { weekendTrading, eveningTrading: weekendTrading });
    for (let i = 0; i < 12; i++) {
      const p = await reg('Samstag');
      const q = g.prog.quests(p);
      assert.equal(q.tradingDay, false);
      const ids = q.daily.map((x) => x.id);
      assert.ok(ids.length >= 2 && ids.length <= 3);
      for (const id of OPEN_ONLY) assert.ok(!ids.includes(id), `${id} am Samstag`);
      assert.ok(!ids.includes('d_stop'), 'ohne Depot kein Stop');
      assert.ok(!q.weekly.some((x) => x.feat && g.unl.lockOf(p, x.feat)), 'neues Konto: keine Wochenaufgabe zu gesperrten Battles');
      if (!weekendTrading) {
        assert.ok(!ids.includes('d_weekend'));
        assert.ok(!q.weekly.some((x) => x.id === 'w_evening'), 'ohne Abend-/Wochenendhandel keine Abendaufgabe');
      }
    }
  }
  const env = { open: false, cfg: { weekendTrading: true } };
  assert.equal(questOk(questDef('d_weekend'), env), true);
  assert.equal(questOk(questDef('d_weekend'), { ...env, open: true }), false, 'werktags keine Wochenendaufgabe');
});

test('Feiertag 24.12.2026 (Donnerstag): kein Handelstag', async () => {
  const { g, reg } = setup('2026-12-24T10:00:00Z');
  const p = await reg('Heiligabend');
  const q = g.prog.quests(p);
  assert.equal(q.tradingDay, false);
  for (const id of OPEN_ONLY) assert.ok(!q.daily.some((x) => x.id === id), id);
  // Werktag davor: Handelstag
  const w = setup('2026-12-23T10:00:00Z');
  assert.equal(w.g.prog.quests(await w.reg('Mittwoch')).tradingDay, true);
});

test('Aufgaben ersetzen: vergebene, heute unmachbare und unbegonnene Aufgaben werden getauscht – ohne XP-Verlust', async () => {
  const { g, reg } = setup('2026-12-12T10:00:00Z');
  const p = await reg('Altstand');
  g.prog.quests(p);
  // Spielstand von vor der Machbarkeitsprüfung: Trade- und Auktionsaufgabe am Samstag, eine davon schon begonnen
  p.quests.daily = [{ id: 'd_trade3', progress: 1, done: false }, { id: 'd_auction', progress: 0, done: false }, { id: 'd_maker', progress: 1, done: true }];
  delete p.quests.chk;
  p.quests.fair = 1;
  const xp = p.xp ?? 0;
  const ids = g.prog.quests(p).daily.map((x) => x.id);
  assert.equal(ids[0], 'd_trade3', 'begonnen bleibt');
  assert.equal(ids[2], 'd_maker', 'erledigt bleibt');
  assert.notEqual(ids[1], 'd_auction', 'unbegonnen und unmachbar → ersetzt');
  assert.ok(questOk(questDef(ids[1]), g.prog.questEnv(p)));
  assert.equal(p.quests.chk, `${p.quests.day}|w`, 'geprüft für diesen Abschnitt des Tages (Samstag: handelsfrei)');
  assert.ok(!('fair' in p.quests));
  assert.equal(p.xp ?? 0, xp, 'kein XP-Verlust');
  // rein: questFair tauscht nur Unbegonnenes
  const e = [{ id: 'd_auction', progress: 0, done: false }];
  assert.equal(questFair(e, QUESTS.daily, () => false, 's', (d) => !d.need?.includes('open')), true);
  assert.ok(!questDef(e[0].id).need?.includes('open'));
});

test('Abgeschaltete Funktionen: kein Tippspiel → keine Tipp-Aufgaben, Einstieg mit Ersatzaufgabe; keine HV ohne HV', async () => {
  const cfg = { predictEnabled: false, agmEnabled: false, weekendTrading: true };
  assert.equal(questOk(questDef('d_tip'), { open: true, cfg }), false);
  assert.equal(questOk(questDef('w_tiphit'), { open: true, cfg }), false);
  assert.equal(questOk(questDef('d_agm'), { open: true, cfg, agm: true }), false);
  assert.equal(questOk(questDef('d_tip'), { open: true, cfg: { predictEnabled: true } }), true);
  const { g, reg } = setup('2026-12-14T09:00:00Z', cfg);
  for (let i = 0; i < 10; i++) {
    const p = await reg('OhneTipp');
    const q = g.prog.quests(p);
    for (const x of [...q.daily, ...q.weekly]) assert.ok(!['tip', 'tip_hit', 'agm'].includes(x.kind), x.id);
    if (i === 0) {
      const tasks = g.onb.view(p).tasks;
      assert.ok(!tasks.some((t) => t.id === 'tip' && /Tipp/.test(t.title)), 'Tippspiel-Aufgabe ersetzt');
      assert.equal(tasks.length, ONB_TASKS.length);
    }
  }
});

test('Anmeldung Freitagabend: Frist zählt 5 Handelstage ab Montag, Limit-Order im Abendhandel zählt für den Einstieg', async () => {
  const { g, reg } = setup('2026-12-11T19:30:00Z');   // Fr 20:30 in Wiborien (Abendhandel)
  const p = await reg('Feierabend');
  assert.equal(p.onb.day0, g.day);
  const v = g.onb.view(p);
  assert.equal(v.active, true);
  assert.equal(v.days, 5);
  assert.equal(v.daysLeft, 5, 'Freitagabend kostet keinen Einstiegstag');
  // Ende: Vorbörse am Montag 21.12. (14.–18.12. sind die 5 Handelstage)
  assert.equal(new Date(v.endsAt).toISOString().slice(0, 10), '2026-12-21');
  // Kein Text verlangt etwas, das abends nicht geht
  for (const t of v.tasks) assert.doesNotMatch(`${t.title} ${t.text}`, /Trailing-Stop|nächste Auktion gesammelt|Hauptversammlung/);
  const s = stock(g);
  const qt = g.ex.eveningQuote(s);
  assert.ok(qt, 'Abendhandel offen');
  assert.throws(() => g.ex.place(p, { venue: 'evening', symbol: s.symbol, side: 'buy', type: 'limit', qty: 1, price: Math.round(qt.bid * 0.9 * 100) / 100 }), /Für Eröffnung vormerken/);
  g.ex.place(p, { venue: 'evening', symbol: s.symbol, side: 'buy', type: 'limit', qty: 2, price: qt.ask });
  assert.ok(p.onb.done.buy, 'erster Kauf');
  assert.ok(p.onb.done.limit, 'Limit-Order im Abendhandel zählt');
});

test('Clan-Einladung an Spieler ohne Clans: verständliche Erklärung statt stiller Einladung', async () => {
  const { g, reg } = setup('2026-12-14T09:00:00Z');
  const a = await reg('Clanchefin');
  const b = await reg('Neuling');
  g.unl.optOut(a, true);
  assert.throws(() => g.unl.check(a, 'clanInvite', { name: b.name }), new RegExp(`${b.name} kann Clans erst ab Stufe 4 beitreten`));
  g.unl.optOut(b, true);
  assert.doesNotThrow(() => g.unl.check(a, 'clanInvite', { name: b.name }));
});

test('Firma: Stufe 8 für neue Konten, „Alles freischalten“ schließt sie ein, Bestandsspieler bleiben frei', async () => {
  const { g, reg } = setup('2026-12-14T09:00:00Z');
  const p = await reg('Gruenderin');
  const lk = g.unl.lockOf(p, 'firm');
  assert.ok(lk);
  assert.equal(lk.req.level, 8);
  assert.ok(g.firm.canFound(p).some((w) => /Gründen ab Stufe 8/.test(w)));
  assert.throws(() => g.unl.check(p, 'firmFound', {}), /Stufe 8/);
  g.unl.optOut(p, true);
  assert.equal(g.unl.lockOf(p, 'firm'), null);
  assert.equal(g.firm.view(p).firmFree, true);
  const old = await reg('Altspieler');
  delete old.unl;   // Bestandskonto ohne Stufen
  assert.equal(g.unl.lockOf(old, 'firm'), null);
});

test('Trades zählen je Order, Stop zählt nur als Absicherung einer gehaltenen Aktie', async () => {
  const { g, reg, run } = setup('2026-12-14T07:58:00Z');
  run(5 * 60_000);
  assert.equal(g.market.phase, 'continuous');
  const p = await reg('Ordertrader');
  g.unl.optOut(p, true);
  const ev = [];
  const orig = g.prog.event.bind(g.prog);
  g.prog.event = (pl, k, n) => { if (pl === p) ev.push(k); return orig(pl, k, n); };
  const s = stock(g);
  const r = g.ex.place(p, { symbol: s.symbol, side: 'buy', type: 'market', qty: 40 });
  assert.equal(r.status, 'filled');
  assert.equal(ev.filter((k) => k === 'trade').length, 1, 'eine Order = ein Trade, auch bei Teilausführungen');
  ev.length = 0;
  g.ex.place(p, { symbol: s.symbol, side: 'buy', type: 'stop', qty: 1, trigger: Math.round(s.last * 1.2 * 100) / 100 });
  assert.ok(!ev.includes('stop'), 'Stop-Kauf ist keine Absicherung');
  g.ex.place(p, { symbol: s.symbol, side: 'sell', type: 'stop', qty: 10, trigger: Math.round(s.last * 0.8 * 100) / 100 });
  assert.ok(ev.includes('stop'), 'Stop-Loss auf gehaltene Aktie');
  g.prog.event = orig;
});

test('Wochenrendite: gewertet zum letzten Handelsschluss der Woche (auch vor Weihnachten), nicht mittwochs', async () => {
  const mk = async (iso) => {
    const ctx = setup(iso);
    const p = await ctx.reg('Woche');
    g0(ctx.g, p);
    p.weekStartEquity = ctx.g.equity(p) / 1.05;   // +5 % seit Montag
    ctx.g.prog.dayClose();
    return p.quests.weekly[0];
  };
  const g0 = (g, p) => { g.prog.quests(p); p.quests.weekly = [{ id: 'w_return', progress: 0, done: false }]; };
  assert.equal((await mk('2026-12-09T17:00:00Z')).done, false, 'Mittwoch: noch nicht gewertet');
  assert.equal((await mk('2026-12-11T17:00:00Z')).done, true, 'Freitag nach Schluss');
  assert.equal((await mk('2026-12-23T17:00:00Z')).done, true, 'Mittwoch 23.12.: letzter Handelstag der Woche');
});

test('Stufenaufstieg nennt, was neu frei ist; Stufe 10 bringt Abzeichen und Titel „Börsenprofi“', async () => {
  const { g, reg, sent } = setup('2026-12-14T09:00:00Z');
  const p = await reg('Aufsteiger');
  p.trades = 1;
  g.prog.addXp(p, 100);
  const m = sent.filter((x) => x.pid === p.id && x.type === 'levelUp').at(-1);
  assert.equal(m.level, 2);
  assert.deepEqual([...m.unlocked].sort(), ['etf'], 'Schnell-Battle erst nach dem ersten vergangenen Handelstag');
  assert.ok(m.names.some((n) => /ETF/.test(n)));
  assert.equal(m.next.id, 'battlebot');
  assert.match(m.next.miss, /noch 1 Handelstag/);
  assert.ok(p.quests.fresh.some((e) => e.id === 'u_etf'), 'Neu-frei-Aufgabe angelegt');
  assert.ok(!p.achievements?.includes('boersenprofi'));
  g.prog.addXp(p, 4400);
  const fin = sent.filter((x) => x.pid === p.id && x.type === 'levelUp').at(-1);
  assert.equal(fin.level, 10);
  assert.equal(fin.final, true);
  assert.ok(p.achievements.includes('boersenprofi'));
  assert.ok(g.career.ensure(p).profi, 'Profiltitel freigeschaltet');
});

test('Stufenaufstieg ohne genug Trades: nennt das Fehlende statt der schon erreichten Stufe', async () => {
  const { g, reg, sent } = setup('2026-12-14T09:00:00Z');
  const p = await reg('Zögerer');
  const notes = [];
  const orig = g.notify.bind(g);
  g.notify = (pid, n) => { notes.push(n); return orig(pid, n); };
  p.trades = 0;   // ETF und Schnell-Battle brauchen Stufe 2 und einen Trade
  g.prog.addXp(p, 100);
  const m = sent.filter((x) => x.pid === p.id && x.type === 'levelUp').at(-1);
  assert.equal(m.level, 2);
  assert.deepEqual(m.unlocked, []);
  assert.ok(m.next.level <= 2);
  assert.match(m.next.miss, /noch 1 Trade/);
  const n = notes.find((x) => x.kind === 'level');
  assert.ok(n, 'Mitteilung zum Aufstieg');
  assert.ok(!/ab Stufe 2/.test(n.text), `kein „ab Stufe 2“ nach Erreichen von Stufe 2: ${n.text}`);
  assert.match(n.text, /Als Nächstes: .+ – noch 1 Trade\./);
});
