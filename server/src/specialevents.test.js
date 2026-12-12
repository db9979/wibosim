// Sonderereignisse (specialevents.js): Sondermodi der Battles, Wochenend-Sonderturniere, Plan der Spielleitung,
// Erfolge, Saisonfinale-Woche mit eigener Wertung, Abschnitt in der Börsenzeitung (mit und ohne Sprachmodell).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-evt-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { smallCapSymbols, duelSectors, BATTLE_MODES } = await import('./battles.js');
const { ROTATION, CLASSIC_ROTATION } = await import('./specialevents.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-ev-'))) {
  const clock = { t: Date.now() };
  const sent = [];
  const g = new Game({ store: new Store(dir), now: () => clock.t, broadcast: (m) => sent.push(m) });
  return { g, clock, dir, sent };
}
const player = async (g, name, elo = 1000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.elo = elo; return p; };
const admin = async (g) => { const a = await player(g, 'Spielleitung'); a.isAdmin = true; return a; };
/** Takt im Zeitraffer auf den Tag idx (ab Spielbeginn) stellen */
const toDay = ({ g, clock }, idx) => { clock.t = g.clock.turboEpoch + idx * settings.game.dayMs + 2000; };
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };

test('Sondermodi: nur in Sonderturnieren; Nebenwerte, ohne Hebel und Branchen-Duell schränken das Battle-Depot ein', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Anke'), b = await player(g, 'Bodo');
  for (const m of ['smallcaps', 'nolever', 'sectorduel']) {
    assert.ok(BATTLE_MODES[m].special);
    assert.throws(() => g.bat.challenge(a, 'Bodo', g.bat.durations()[0], m), /Sonderturnieren/);
    assert.throws(() => g.bat.queueJoin(a, m, g.bat.durations()[0]), /Sonderturnieren/);
  }
  // Nur Nebenwerte
  const small = smallCapSymbols(g);
  assert.ok(small.length >= 3);
  const big = [...g.stocks.values()].find((s) => s.kind === 'stock' && !s.delisted && !small.includes(s.symbol));
  let bt = g.bat.start(a, b, 'smallcaps', g.bat.durations()[0]);
  assert.deepEqual(g.battleAccounts.get(bt.aAcc).rules.symbols, small);
  assert.throws(() => g.placeOrder(a, { symbol: big.symbol, side: 'buy', type: 'market', qty: 1, account: 'battle' }), /Nebenwerte/);
  g.bat.annul(bt, 'Test');
  // Ohne Hebel: keine Hebelprodukte, keine Leerverkäufe
  bt = g.bat.start(a, b, 'nolever', g.bat.durations()[0]);
  const prod = [...g.derivs.products.values()].find((x) => x.status === 'active');
  assert.throws(() => g.placeDeriv(a, { id: prod.id, side: 'buy', qty: 10, ack: true, account: 'battle' }), /Hebelprodukte nicht erlaubt/);
  const st = [...g.stocks.values()].find((s) => s.kind === 'stock' && !s.delisted);
  assert.throws(() => g.placeOrder(a, { symbol: st.symbol, side: 'sell', type: 'limit', price: st.last, qty: 5, account: 'battle' }), /Leerverkäufe/);
  g.bat.annul(bt, 'Test');
  // Branchen-Duell: zwei verschiedene Branchen, je Seite eigene Liste
  bt = g.bat.start(a, b, 'sectorduel', g.bat.durations()[0]);
  assert.notEqual(bt.rules.duel.a.key, bt.rules.duel.b.key);
  const ra = g.battleAccounts.get(bt.aAcc).rules, rb = g.battleAccounts.get(bt.bAcc).rules;
  assert.ok(ra.symbols.every((x) => g.stocks.get(x).sector === bt.rules.duel.a.key));
  assert.ok(rb.symbols.every((x) => g.stocks.get(x).sector === bt.rules.duel.b.key));
  const foreign = rb.symbols[0];
  assert.throws(() => g.placeOrder(a, { symbol: foreign, side: 'buy', type: 'market', qty: 1, account: 'battle' }), new RegExp(`Branche ${bt.rules.duel.a.name}`));
  // feste Wunschbranchen werden übernommen
  const [x, y] = duelSectors(g, [bt.rules.duel.b.key, bt.rules.duel.a.key]);
  assert.equal(x.key, bt.rules.duel.b.key);
  assert.equal(y.key, bt.rules.duel.a.key);
  g.bat.annul(bt, 'Test');
});

test('Wochenende: einmal je Spielwoche ein Sonderturnier, Arten im Wechsel; geplantes ersetzt das automatische', async () => {
  const ctx = setup();
  const { g, sent } = ctx;
  const adm = await admin(g);
  toDay(ctx, 2);
  g.evt.tick();
  assert.equal(g.tour.list.filter((t) => t.special).length, 0, 'mitten in der Woche nichts');
  const types = [];
  for (const w of [0, 1, 2, 3]) {
    toDay(ctx, w * 5 + 4);
    g.evt.tick();
    g.evt.tick();   // nur einmal je Woche
    const sp = g.tour.list.filter((t) => t.special);
    assert.equal(sp.length, w + 1);
    types.push(sp[0].mode);
    assert.equal(sp[0].status, 'signup');
    assert.equal(sp[0].evt.kind, 'weekend');
  }
  assert.deepEqual(types, [...ROTATION, ROTATION[0]]);
  assert.ok(sent.some((m) => m.type === 'evt' && m.what === 'special'));
  // geplant für die nächste Woche: Ankündigung später, ersetzt das automatische
  const at = g.clock.turboEpoch + 22 * settings.game.dayMs;
  const det = g.adminAction(adm, 'evt', { value: { op: 'plan', type: 'nolever', name: 'Großer Ohne-Hebel-Cup', size: 4, durationMin: g.bat.durations()[0], announceAt: at, signupEndsAt: g.clock.turboEpoch + 24 * settings.game.dayMs + 30_000, replaceWeekend: true } });
  assert.equal(det.status, 'planned');
  const before = g.tour.list.length;
  toDay(ctx, 22);
  g.evt.tick();
  assert.equal(g.tour.list.length, before + 1);
  assert.equal(g.tour.list[0].name, 'Großer Ohne-Hebel-Cup');
  assert.equal(g.tour.list[0].evt.kind, 'plan');
  toDay(ctx, 24);
  g.evt.tick();
  assert.equal(g.tour.list.length, before + 1, 'automatisches Turnier dieser Woche entfällt');
  // streichen
  const d2 = g.adminAction(adm, 'evt', { value: { op: 'plan', type: 'smallcaps', size: 8, durationMin: g.bat.durations()[0], announceAt: clockLater(ctx, 3), signupEndsAt: clockLater(ctx, 5) } });
  g.adminAction(adm, 'evt', { value: { op: 'unplan', id: d2.id } });
  assert.equal(g.evt.plan.find((x) => x.id === d2.id).status, 'cancelled');
  assert.throws(() => g.adminAction(adm, 'evt', { value: { op: 'plan', type: 'classic', size: 8, durationMin: 5, signupEndsAt: clockLater(ctx, 1) } }), /Unbekannte Art/);
  // Ansicht
  const v = g.evt.view(adm);
  assert.ok(v.weekend && v.weekend.title && v.weekend.at >= ctx.clock.t);
  assert.ok(g.evt.adminView().plan.length >= 2);
});
function clockLater({ clock }, days) { return clock.t + days * 86_400_000; }

test('Sonderturnier: Erfolge, XP, Ruhmeshalle; alle drei Arten gewonnen → Allrounder', async () => {
  const ctx = setup();
  const { g } = ctx;
  const ps = [await player(g, 'Erika', 1300), await player(g, 'Fritz', 1100)];
  for (const type of CLASSIC_ROTATION) {
    const t = g.evt.createSpecial(type, { signupEndsAt: ctx.clock.t + 60_000, durationMin: g.bat.durations()[0], size: 4 });
    for (const p of ps) g.tour.join(p, t.id);
    t.signupEndsAt = Date.now() - 1;   // Turniere rechnen mit der echten Uhr
    step(ctx);
    assert.equal(t.status, 'running');
    const m = t.rounds[0].find((x) => x.status === 'running');
    const bt = g.bat.list.find((b) => b.id === m.battleId);
    assert.equal(bt.mode, type);
    // Erika gewinnt: ihr Battle-Depot bekommt Geld dazu
    const acc = g.battleAccounts.get(bt.a === ps[0].id ? bt.aAcc : bt.bAcc);
    acc.cash += 5000;
    bt.endsAt = Date.now() - 1;   // Battles rechnen mit der echten Uhr
    const xp0 = ps[0].xp ?? 0;
    step(ctx, 3);
    assert.equal(t.status, 'done');
    assert.equal(t.winnerName, 'Erika');
    assert.ok((ps[0].xp ?? 0) > xp0);
  }
  assert.ok(ps[0].achievements.includes('evt_special_win'));
  assert.ok(ps[0].achievements.includes('evt_special_all'));
  assert.ok(ps[1].achievements.includes('evt_special_play'));
  assert.ok(!ps[1].achievements.includes('evt_special_win'));
  assert.equal(g.evt.hall.length, 3);
  assert.equal(g.evt.view(ps[0]).hall[0].winner, 'Erika');
});

test('Saisonfinale-Woche: Start im Fenster mit Ankündigung, Wertung mit Mindest-Trades, Nachschuss neutral, Podest am Saisonende', async () => {
  const ctx = setup();
  const { g, dir, sent } = ctx;
  const adm = await admin(g);
  const a = await player(g, 'Greta'), b = await player(g, 'Hanno'), c = await player(g, 'Ida');
  settings.game.evtFinaleMinTrades = 2;
  const n = g.season.n;
  g.evt.tick();
  assert.equal(g.evt.finale, null, 'vor dem Fenster nichts');
  const notes = [];
  const orig = g.notify.bind(g);
  g.notify = (pid, x) => { notes.push({ pid, ...x }); orig(pid, x); };
  ctx.clock.t = g.evt.finaleStartAt() + 1000;
  g.evt.tick();
  assert.ok(g.evt.finaleActive());
  assert.ok(sent.some((m) => m.type === 'evt' && m.what === 'finale'));
  assert.equal(notes.filter((x) => x.title === 'Saisonfinale-Woche beginnt').length, 4, 'Ankündigung an alle Spieler');
  // Greta +10 %, Hanno +5 %, Ida +20 % aber ohne Trades; Spielleitung schießt Hanno Geld nach (zählt nicht)
  a.cash *= 1.1; a.trades = (a.trades ?? 0) + 3;
  b.cash *= 1.05; b.trades = (b.trades ?? 0) + 2;
  c.cash *= 1.2;
  g.adminAction(adm, 'cash', { id: b.id, value: 50_000 });
  ctx.clock.t += 1000; g.tickCount++;
  const rows = g.evt.ranking();
  assert.deepEqual(rows.filter((r) => r.ok).map((r) => r.name), ['Greta', 'Hanno']);
  const S0 = g.cfg.startCash;
  assert.equal(rows.find((r) => r.name === 'Hanno').ret, Math.round(((S0 * 1.05 + 50_000) / (S0 + 50_000) - 1) * 1e4) / 100, 'Nachschuss erhöht nur die Basis');
  assert.equal(rows.find((r) => r.name === 'Ida').rank, null);
  const v = g.evt.view(a);
  assert.equal(v.finale.me.rank, 1);
  assert.ok(!('id' in v.finale.rows[0]), 'keine internen Kennungen');
  // Zeitung berichtet
  const sec = g.evt.pressSection();
  assert.match(sec.text, /Greta/);   // Wortlaut aus dem Offline-Bestand (pressPaper.turniere), Fakten fest
  assert.match(sec.text, /Saisonfinale|Finalwoche/);
  assert.match(sec.text, /Saisonende|bis zum Schluss/);
  // Neustart: Ausgangswerte bleiben
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  assert.ok(g2.evt.finaleActive());
  assert.deepEqual(Object.keys(g2.evt.finale.start).sort(), Object.keys(g.evt.finale.start).sort());
  // Saisonende: Podest belohnen
  const xp0 = a.xp ?? 0;
  g.endSeason();
  assert.equal(g.season.n, n + 1);
  assert.ok(a.achievements.includes('evt_final_win'));
  assert.ok(a.achievements.includes('evt_final_podium'));
  assert.ok(b.achievements.includes('evt_final_podium'));
  assert.ok(!c.achievements.includes('evt_final_podium'));
  assert.ok((a.xp ?? 0) > xp0);
  assert.equal(g.evt.finaleHall[0].podium[0].name, 'Greta');
  assert.ok(!g.evt.finaleActive());
  const fin = g.evt.pressSection()?.text ?? '';
  assert.match(fin, /Greta/);
  assert.match(fin, /Saison \d+/);
  assert.match(fin, /Finalwoche/);
  // Spielleitung: starten und ohne Wertung beenden
  g.adminAction(adm, 'evt', { value: { op: 'finaleStart' } });
  assert.ok(g.evt.finaleActive());
  assert.throws(() => g.adminAction(adm, 'evt', { value: { op: 'finaleStart' } }), /läuft bereits/);
  g.adminAction(adm, 'evt', { value: { op: 'finaleStop' } });
  assert.ok(!g.evt.finaleActive());
  settings.game.evtFinaleMinTrades = 3;
});

test('Zeitung: Abschnitt Sonderereignisse – Vorlage ohne Modell, ersetzt mit Modell, Vorlage bei Ausfall', async () => {
  for (const mode of ['ohne', 'modell', 'ausfall']) {
    const ctx = setup();
    const { g } = ctx;
    const ps = [await player(g, 'Jana'), await player(g, 'Kai')];
    const t = g.evt.createSpecial('smallcaps', { signupEndsAt: ctx.clock.t + 60_000, durationMin: g.bat.durations()[0], size: 4 });
    for (const p of ps) g.tour.join(p, t.id);
    if (mode === 'modell') g.llm.setBackend({ stats: {}, chat: async (msgs) => ({ text: /Sonderereignisse/.test(String(msgs.at(-1).content).split('\n')[0]) ? 'Der Nebenwerte-Pokal füllt sich: Jana und Kai sind schon dabei, die Anmeldung läuft weiter.' : 'Ein ruhiger Handelstag in Wiborien ohne große Ausschläge bei den Kursen.' }) });
    if (mode === 'ausfall') g.llm.setBackend({ stats: {}, chat: async () => { throw new Error('weg'); } });
    const issue = g.press.onClose();
    assert.ok(issue.events, mode);
    assert.equal(issue.events.by, 'vorlage');
    assert.match(issue.events.text, /Nebenwerte-Pokal/);
    await g.press.ready;
    const v = g.press.view().issue;
    assert.equal(v.events.by, mode === 'modell' ? 'ki' : 'vorlage', mode);
    assert.ok(v.events.text.length > 30);
  }
  // nichts los → kein Abschnitt; abgeschaltet → keiner
  const { g } = setup();
  assert.equal(g.evt.pressSection(), null);
  assert.equal(g.press.onClose().events, null);
});

test('Echtzeit: Wochenend-Fenster ab Freitag, Anmeldeschluss Samstag 18 Uhr (Wochenend-Modi), zum Wochenendhandel bzw. Montag zur Eröffnung (Sondermodi)', async () => {
  const { Clock } = await import('./calendar.js');
  const { SpecialEvents } = await import('./specialevents.js');
  const cfg = { ...settings.game, timeMode: 'realtime', timezone: 'Europe/Berlin', weekendTrading: true, weekendStart: '10:00', openTime: '09:00', evtWeekendAnnounceHour: 12 };
  let t = 0;
  const clock = new Clock(() => cfg, () => t);
  const ev = new SpecialEvents({ clock, cfg });
  const at = (iso) => new Date(iso).getTime();
  assert.equal(ev.weekendWindow(at('2026-12-02T12:00:00+01:00')), null, 'Mittwoch');
  assert.equal(ev.weekendWindow(at('2026-12-04T11:00:00+01:00')), null, 'Freitag vor der Ankündigung');
  const fr = ev.weekendWindow(at('2026-12-04T13:00:00+01:00'));
  assert.equal(fr.key, '2026-11-30');
  assert.equal(fr.signupEndsAt, at('2026-12-05T18:00:00+01:00'), 'Wochenend-Modi: Samstag 18 Uhr');
  assert.equal(ev.weekendWindow(at('2026-12-04T13:00:00+01:00'), 'smallcaps').signupEndsAt, at('2026-12-05T10:00:00+01:00'), 'Sondermodus mit Handel: zum Wochenendhandel');
  const sa = ev.weekendWindow(at('2026-12-05T15:00:00+01:00'));
  assert.equal(sa.key, '2026-11-30', 'gleiche Woche: nur ein Turnier');
  assert.equal(sa.signupEndsAt, at('2026-12-05T18:00:00+01:00'), 'Samstagnachmittag: Anmeldung noch bis 18 Uhr');
  assert.equal(ev.weekendWindow(at('2026-12-05T17:30:00+01:00')).signupEndsAt, at('2026-12-05T19:30:00+01:00'), 'zu spät: kurze Anmeldung');
  cfg.weekendTrading = false;
  // Wochenend-Modi (Standard) brauchen keinen Wochenendhandel: Anmeldeschluss bleibt Samstag
  assert.equal(ev.weekendWindow(at('2026-12-04T13:00:00+01:00'), 'montip').signupEndsAt, at('2026-12-05T18:00:00+01:00'));
  assert.equal(ev.weekendWindow(at('2026-12-04T13:00:00+01:00'), 'nolever').signupEndsAt, at('2026-12-07T09:00:00+01:00'));
  cfg.evtWeekendSet = 'classic';
  assert.equal(ev.weekendWindow(at('2026-12-04T13:00:00+01:00')).signupEndsAt, at('2026-12-07T09:00:00+01:00'));
  t = at('2026-12-02T12:00:00+01:00');
  assert.equal(ev.nextWeekendAt(t), at('2026-12-04T12:00:00+01:00'));
});

test('Zeitraffer: Anmeldefrist höchstens 4 Handelstage, nie zwei automatische Sonderturniere zugleich in der Anmeldung', async () => {
  const ctx = setup();
  const { g } = ctx;
  const old = settings.game.evtWeekendSignupHours;
  settings.game.evtWeekendSignupHours = 6;   // 6 h Wanduhr – bei 1-Minuten-Tagen früher dutzende Turniere zugleich offen
  try {
    toDay(ctx, 4);
    g.evt.tick();
    const t1 = g.tour.list.find((t) => t.special);
    assert.ok(t1.signupEndsAt - Date.now() <= 4 * settings.game.dayMs + 1000, 'Frist in Handelstagen begrenzt');
    // nächste Spielwoche, ohne dass die Anmeldung abgelaufen ist (Wanduhr steht im Test): Vorgänger wird ersetzt
    toDay(ctx, 9);
    g.evt.tick();
    const open = g.tour.list.filter((t) => t.special && t.status === 'signup');
    assert.equal(open.length, 1, 'nur ein Sonderturnier in der Anmeldung');
    assert.equal(t1.status, 'cancelled');
    assert.match(t1.reason, /Ersetzt/);
  } finally { settings.game.evtWeekendSignupHours = old; }
});
