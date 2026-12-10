// NPC-Firmen mit Strategie, Vorstand und Lebenszyklus (npcstrat.js): Anlage, Wirkungen in engen Grenzen und über alle
// Firmen zentriert, Vorstandswechsel mit Unsicherheitsphase und Kassensturz, Lebenszyklus, Schnittstelle für andere
// Module, Gegenantrag „Strategiewechsel“ und Strategieprüfung nach verweigerter Entlastung, Speichern und Laden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-npcstrat-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const N = await import('./npcstrat.js');
const { G_STAR, payoutNow, payoutOf, creditPayoutK, dailyFundamentals } = await import('./fundamentals.js');
const S = await import('./agmsocial.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, turboEvening: 0.25, agmEnabled: true });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-npcs-'))) {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, clock, dir };
}
const step = (ctx, n = 1) => { for (let i = 0; i < n; i++) { ctx.clock.t += 1000; ctx.g.tick(); } };
const until = (ctx, cond, max = 900) => { for (let i = 0; i < max && !cond(); i++) step(ctx); assert.ok(cond(), 'Bedingung nicht erreicht'); };
const npc = (g) => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.firm && !s.delisted && s.fund);
const reg = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
/** Sperrfristen umgehen: Strategie und Vorstand liegen lange zurück */
const age = (g, s) => { s.strat.since = g.day - 1000; s.strat.ceo.since = g.day - 1000; };

test('Anlage: jede NPC-Aktie hat Strategie, Phase und Vorstand; reproduzierbar je Salz; Wachstumsziele zentriert', () => {
  const { g } = setup();
  const L = npc(g);
  assert.ok(L.length >= 10);
  for (const s of L) {
    assert.ok(N.KINDS[N.stratOf(s)], `${s.symbol}: Strategie`);
    assert.ok(N.PHASES[N.phaseOf(s)], `${s.symbol}: Phase`);
    const c = N.ceoOf(s);
    assert.ok(c?.name && Number.isFinite(c.since), `${s.symbol}: Vorstand`);
    assert.ok(s.strat.why.length > 20, 'deutsche Begründung');
    assert.ok(s.fund.gT >= G_STAR - 0.03 - 1e-9 && s.fund.gT <= G_STAR + 0.04 + 1e-9, `${s.symbol}: Wachstumsziel ${s.fund.gT}`);
  }
  // mehr als eine Strategie und Phase im Markt
  assert.ok(new Set(L.map(N.stratOf)).size >= 3, 'mehrere Strategien');
  assert.ok(new Set(L.map(N.phaseOf)).size >= 2, 'mehrere Phasen');
  // zentriert: der Markt als Ganzes wächst nicht schneller (Abweichung nur durch die Kappung je Firma)
  assert.ok(Math.abs(mean(L.map((s) => s.fund.gT)) - G_STAR) < 0.004, `Mittel ${mean(L.map((s) => s.fund.gT))}`);
  // gleiches Salz, gleiche Ausgangslage: gleiche Strategien und Vorstände
  const before = L.map((s) => [s.symbol, s.strat.kind, s.strat.phase, s.strat.ceo.name]);
  for (const s of L) { if (s.fund.bs && Number.isFinite(s.strat.levBase)) s.fund.bs.levT = s.strat.levBase; delete s.strat; }
  const again = new N.NpcStrat(g, { salt: g.npcStrat.salt });
  g.npcStrat = again;
  again.ensureAll();
  assert.deepEqual(L.map((s) => [s.symbol, s.strat.kind, s.strat.phase, s.strat.ceo.name]), before);
  // Spielerfirmen und Anleihen bekommen keine Strategie
  assert.equal(N.stratOf({ firm: 'x', strat: { kind: 'wachstum' } }), null);
  assert.equal(N.ceoOf({ firm: 'x', strat: { ceo: { name: 'A', since: 1 } } }), null);
  for (const s of g.stocks.values()) if (s.kind !== 'stock') assert.equal(s.strat, undefined);
});

test('Wirkungen: Ausschüttung, Verschuldungsziel und Wachstumsziel folgen der Strategie, Skala 0 schaltet sie ab', () => {
  const { g } = setup();
  const s = npc(g).find((x) => x.fund.bs && !x.fund.bs.bank && (x.fund.cr?.n ?? 8) < 10);
  age(g, s);
  const base = payoutOf(s) * creditPayoutK(s.fund.cr?.n);
  const kind0 = s.strat.kind === 'dividende' ? 'sparen' : 'dividende';
  assert.ok(g.npcStrat.change(s, kind0, 'Test'));
  assert.ok(g.npcStrat.change(s, 'dividende', 'Test', { force: true }) || s.strat.kind === 'dividende');
  // Dividende: rund 30 % mehr Ausschüttung (geteilt durch das Mittel aller Firmen, damit der Markt neutral bleibt)
  assert.ok(Math.abs(s.strat.payK - 1.3 / g.npcStrat.payC) < 0.006 && s.strat.payK > 1.2, `Faktor ${s.strat.payK}`);
  assert.ok(Math.abs(payoutNow(s) - Math.min(0.95, base * s.strat.payK)) < 1e-9);
  const gDiv = s.fund.gT;
  assert.ok(g.npcStrat.change(s, 'zukauf', 'Test', { force: true }));
  assert.ok(Math.abs(s.fund.bs.levT / s.strat.levBase - 1.25 / g.npcStrat.levC) < 1e-3 && s.fund.bs.levT > s.strat.levBase * 1.1, 'Zukäufe: höheres Verschuldungsziel');
  // im Mittel aller Firmen neutral
  const L = npc(g);
  assert.ok(Math.abs(mean(L.map((x) => x.strat.payK)) - 1) < 0.01, 'Ausschüttung im Mittel unverändert');
  const lv = L.filter((x) => x.fund.bs && !x.fund.bs.bank && x.strat.levBase > 0).map((x) => x.fund.bs.levT / x.strat.levBase);
  assert.ok(Math.abs(mean(lv) - 1) < 0.02, `Verschuldungsziel im Mittel unverändert (${mean(lv)})`);
  assert.ok(N.isAcquirer(s));
  assert.ok(g.npcStrat.change(s, 'wachstum', 'Test', { force: true }));
  assert.ok(s.fund.gT > gDiv, 'Wachstum: höheres Wachstumsziel als Dividende');
  assert.ok(s.fund.policy.some((p) => p.bill === 'strat:Investitionsprogramm'), 'Investitionen kosten zuerst Gewinn');
  assert.ok(s.strat.pend.some((p) => p.label === 'strat:Investitionen tragen Früchte'), 'und tragen später Früchte');
  assert.equal(s.strat.hist[0].kind, 'wachstum');
  // Nachrichten, Chronik, Zählung
  assert.ok(g.news.some((n) => n.symbol === s.symbol && /neue Strategie/.test(n.title)));
  assert.ok(g.npcStrat.log.some((x) => x.sym === s.symbol && x.type === 'strat'));
  // Skala 0: keine Wirkung
  const sc = settings.game.npcStratScale;
  settings.game.npcStratScale = 0;
  try {
    g.npcStrat.ensureAll();
    assert.ok(Math.abs(s.fund.gT - G_STAR) < 1e-9);
    assert.ok(Math.abs(payoutNow(s) - base) < 1e-9);
  } finally { settings.game.npcStratScale = sc; g.npcStrat.ensureAll(); }
});

test('Sperrfrist: Wechsel höchstens alle npcStratCooldownQ Quartale, außer erzwungen; request und Hauptschalter', () => {
  const { g } = setup();
  const s = npc(g)[0];
  age(g, s);
  const other = Object.keys(N.KINDS).filter((k) => k !== s.strat.kind);
  assert.equal(N.requestStrategyChange(g, s, other[0], 'Marktlage'), true);
  assert.equal(N.requestStrategyChange(g, s, other[1], 'Marktlage'), false, 'Sperrfrist');
  assert.equal(N.requestStrategyChange(g, s, 'gibtsnicht', 'x'), false);
  assert.equal(g.npcStrat.change(s, other[1], 'HV', { force: true }), true);
  settings.game.npcStrat = false;
  try {
    s.strat.since = g.day - 1000;
    assert.equal(N.requestStrategyChange(g, s, other[2], 'x'), false, 'Hauptschalter aus');
    assert.equal(N.triggerCeoChange(g, s, 'x'), false);
  } finally { settings.game.npcStrat = true; }
});

test('Umbau: angekündigter Sonderaufwand drückt ein Quartal (ohne Überraschung), Erholung oder Enttäuschung danach', () => {
  const { g } = setup();
  const s = npc(g).find((x) => x.strat.kind !== 'umbau');
  age(g, s);
  assert.ok(g.npcStrat.change(s, 'umbau', 'Test'));
  assert.ok(s.fund.charge < -0.2 && s.fund.charge > -0.61, `Sonderaufwand ${s.fund.charge}`);
  assert.ok(g.npcStrat.view(s).charge > 0 && g.npcStrat.view(s).umbau);
  const pend = s.strat.pend.find((x) => x.umbau);
  assert.ok(pend && pend.eff >= -0.03 && pend.eff <= 0.09);
  assert.ok(N.isTarget(s) > 0.1, 'Umbau macht zum Übernahmekandidaten');
  // Quartalszahlen: Gewinn mit Sonderaufwand, Überraschung gegen die bereinigte Erwartung
  const f = s.fund, chg = f.charge;
  f.nextEarningsDay = g.day;
  const macro = { gdp: 1.2, inflation: 2, sectorMood: {}, regime: 'normal', ext: {} };
  const cons = f.consensus;
  const ev = dailyFundamentals(s, g.day, macro, settings.game.quarterDays ?? 8, 0);
  const q = f.quarters.at(-1);
  assert.ok(ev?.quarter || q.day === g.day, 'Zahlen gemeldet');
  assert.ok(Math.abs(q.charge - chg) < 1e-3);
  assert.equal(f.charge, undefined, 'Sonderaufwand verbraucht');
  assert.ok(Math.abs(q.surprise) < 0.2, `Überraschung ohne Sonderaufwand-Effekt (${q.surprise})`);
  assert.ok(f.consensus > cons * 0.8, 'Konsens rechnet mit dem bereinigten Gewinn weiter');
  // Bonität: bereinigte Ertragskraft (ohne Sonderaufwand), Eigenkapital trägt den Aufwand
  const earn = (Array.isArray(ev) ? ev : []).find((e) => e.kind === 'earnings');
  if (earn && f.bs && !f.bs.bank) {
    const eq0 = f.bs.eq;
    g.credit.onEarnings(s, earn, null);
    assert.ok(Math.abs(f.bs.niQ.at(-1) - (q.eps / (1 + q.charge)) * s.shares) < 1e-6 * s.shares, 'Ertragskraft bereinigt');
    assert.ok(f.bs.eq - eq0 < (q.eps / (1 + q.charge)) * s.shares, 'Eigenkapital mit Aufwand');
  }
});

test('Vorstandswechsel: Name erfunden, Unsicherheitsphase mit höherer Streuung, Sperrfrist, oft Strategiewechsel', () => {
  const ctx = setup();
  const { g } = ctx;
  // Reproduzierbar: festes Salz (sonst aus Date.now) und alle NPC-Firmen statt zwölf – der Strategiewechsel hängt an
  // einem 70-%-Wurf und daran, dass eine passende Strategie existiert (fitOf); bei zwölf Firmen schlug die feste
  // Schwelle gelegentlich fehl.
  g.npcStrat.salt = 12345;
  let changedStrat = 0, kasse = 0, n = 0;
  for (const s of npc(g)) {
    age(g, s);
    const k0 = s.strat.kind, c0 = N.ceoOf(s).name;
    assert.ok(N.triggerCeoChange(g, s, 'Test'));
    n++;
    const c = N.ceoOf(s);
    assert.notEqual(c.name, c0);
    assert.equal(c.since, g.day);
    assert.ok(/^(Dr\. )?[A-ZÄÖÜ][a-zäöüß]+ [A-ZÄÖÜ][a-zäöüß]+$/.test(c.name), `Name ${c.name}`);
    assert.ok(s.strat.unc && s.strat.uncK > 1, 'Unsicherheitsphase');
    assert.equal(s.strat.ceoHist[0].from, c0);
    assert.equal(N.triggerCeoChange(g, s, 'gleich nochmal'), false, 'Sperrfrist zwei Quartale');
    if (s.strat.kind !== k0) changedStrat++;
    if (s.fund.charge < 0) kasse++;
  }
  assert.ok(n >= 30 && changedStrat >= Math.max(3, Math.ceil(n / 10)), `oft ein Strategiewechsel (${changedStrat}/${n})`);
  assert.ok(kasse >= 1, `manchmal ein Kassensturz (${kasse}/${n})`);
  // Unsicherheitsphase endet
  const s = npc(g)[0];
  until(ctx, () => !s.strat.unc, 2000);
  assert.equal(s.strat.uncK, undefined);
});

test('Ausblicksschock: begrenzt auf npcOutlookMax, höchstens drei, läuft aus', () => {
  const ctx = setup();
  const { g } = ctx;
  const s = npc(g)[1];
  const g0 = s.fund.gT;
  assert.ok(N.addOutlookShock(g, s, { dg: 0.5, quarters: 1, reason: 'Produkt' }));
  assert.ok(Math.abs(s.fund.gT - g0 - 0.03) < 1e-3, 'auf 3 Pp. gekappt');
  assert.ok(N.addOutlookShock(g, s, { dg: 0.03, quarters: 1, reason: 'B' }));
  assert.ok(s.strat.shocks.reduce((a, x) => a + x.dg, 0) <= 0.04 + 1e-9, 'Summe höchstens 4 Pp.');
  assert.equal(N.addOutlookShock(g, s, { dg: 0, quarters: 1 }), false);
  assert.equal(N.addOutlookShock(g, { symbol: 'X', firm: 'p1' }, { dg: 0.01 }), false, 'Spielerfirmen nicht');
  until(ctx, () => !s.strat.shocks.length, 2000);
  assert.ok(Math.abs(s.fund.gT - g0) < 0.005, 'Schock ausgelaufen');
});

test('Lebenszyklus: Niedergang bei dauerhaft schwachem Gewinntrend, Erneuerung erst nach Umbau oder neuem Vorstand', () => {
  const { g } = setup();
  const s = npc(g).find((x) => x.strat.phase === 'reif') ?? npc(g)[0];
  const st = s.strat;
  st.phase = 'reif'; st.phaseSince = g.day - 1000;
  age(g, s);
  // Gewinne fallen über ein Jahr deutlich, der Markt nicht
  g.npcStrat.ref = { day: g.day, tr: 0, su: 0 };
  const q = s.fund.quarters;
  const base = q.at(-1).eps;
  for (let i = 0; i < 8; i++) q.push({ label: `T${i}`, eps: i < 4 ? base : base * 0.6, est: base, surprise: i < 4 ? 0 : -0.05, day: g.day });
  while (q.length > 12) q.shift();
  s.fund.g = 0.0;
  const cooldown = settings.game.npcStratCooldownQ;
  settings.game.npcStratCooldownQ = 99;   // keine Strategieprüfung in diesem Test
  try {
    const ev = { quarter: q.at(-1) };
    g.npcStrat.onEarnings(s, ev);
    if (st.phase === 'reif') g.npcStrat.onEarnings(s, ev);   // zwei Prüfungen in Folge
    assert.equal(st.phase, 'niedergang');
    assert.ok(N.isTarget(s) >= 0.4, 'Niedergang: Übernahmekandidat');
    assert.ok(g.news.some((n) => n.symbol === s.symbol && /Niedergang/.test(n.title)));
    // ohne Erneuerung bleibt es beim Niedergang
    st.phaseSince = g.day - 1000;
    st.ceo.since = st.phaseSince - 1;
    g.npcStrat.onEarnings(s, ev); g.npcStrat.onEarnings(s, ev);
    assert.equal(st.phase, 'niedergang');
    // neuer Vorstand und Gewinne wieder im Markt: Erneuerung
    for (let i = 0; i < 4; i++) q.push({ label: `U${i}`, eps: base * 0.6, est: base * 0.6, surprise: 0, day: g.day });
    while (q.length > 12) q.shift();
    st.ceo.since = g.day;
    g.npcStrat.onEarnings(s, ev); g.npcStrat.onEarnings(s, ev);
    assert.equal(st.phase, 'erneuerung');
  } finally { settings.game.npcStratCooldownQ = cooldown; }
});

test('Hauptversammlung: Gegenantrag „Strategiewechsel“ – Ziel wählbar, Fonds nach Passung, Annahme erzwingt den Wechsel', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  const s = npc(g).find((x) => x.symbol === 'VOLT') ?? npc(g)[0];
  const p = await reg(g, 'Strategin');
  const h = await reg(g, 'Halterin');
  p.positions[s.symbol] = { qty: Math.ceil(0.03 * s.shares), avgCost: s.last };
  h.positions[s.symbol] = { qty: 100, avgCost: s.last };
  g.agm.state.meetings = [];
  const m = g.agm.announce(s);
  m.items = m.items.filter((it) => it.key !== 'dividend');
  const A = g.agm;
  const kinds = S.cmKinds(A, m).map((k) => k.k);
  assert.ok(kinds.includes('strategie'), `Gegenantrag angeboten (${kinds})`);
  const targets = S.stratTargets(A, m);
  assert.ok(targets.length === 4 && !targets.some((x) => x.k === s.strat.kind), 'alle außer der laufenden Strategie');
  assert.throws(() => A.counter(p, { op: 'file', id: m.id, kind: 'strategie', target: s.strat.kind }), /andere Strategie/);
  const target = targets[0].k;
  A.counter(p, { op: 'file', id: m.id, kind: 'strategie', target, reason: 'mehr Mut' });
  const it = m.items.find((x) => x.cmKind === 'strategie');
  assert.ok(it, 'auf der Tagesordnung');
  assert.ok(it.inst >= 0.05 && it.inst <= 0.85, `Fonds-Haltung ${it.inst}`);
  assert.equal(it.inst, g.npcStrat.agmStance(s, target), 'Fonds stimmen nach Passung');
  const mv = A.view(p).open.find((x) => x.id === m.id);
  assert.ok(mv.counter.some((c) => c.kind === 'strategie' && c.target === N.KINDS[target].label), 'Ziel in der Ansicht');
  it.inst = 0.6;
  A.vote(p, m.id, { [it.key]: 'yes' });
  until(ctx, () => !A.open.some((x) => x.id === m.id));
  const r = A.state.history.find((x) => x.id === m.id).results.find((x) => x.key === it.key);
  assert.ok(r.ok, 'angenommen');
  assert.equal(s.strat.kind, target, 'Strategie gewechselt');
  assert.equal(s.strat.hist[0].by, 'hv');
  assert.ok(g.npcStrat.counts.agm >= 1);
});

test('Verweigerte Entlastung mit großem Block: Strategieprüfung, Halter werden benachrichtigt; kleiner Block ohne Folgen', async () => {
  const { g } = setup();
  const sent = [];
  const notify0 = g.notify.bind(g);
  g.notify = (pid, n) => { sent.push([pid, n]); return notify0(pid, n); };
  const L = npc(g);
  const small = L[2], big = L[3];
  age(g, small); age(g, big);
  const h = await reg(g, 'Grosshalter');
  h.positions[big.symbol] = { qty: 100, avgCost: big.last };
  // kleiner Block
  assert.equal(g.npcStrat.onDischargeDenied(small, {}, { players: { yes: 0.001 * small.shares } }, { pid: 'x' }), false);
  assert.ok(small.strat.rv.denied === g.day, 'vermerkt (höhere Wahrscheinlichkeit für Vorstandswechsel)');
  // großer Block
  const k0 = big.strat.kind, c0 = big.strat.ceo.name;
  assert.equal(g.npcStrat.onDischargeDenied(big, {}, { players: { yes: 0.05 * big.shares } }, { pid: h.id }), true);
  assert.ok(g.news.some((n) => n.symbol === big.symbol && /Strategieprüfung/.test(n.title)));
  assert.ok(big.strat.kind !== k0 || big.strat.ceo.name !== c0, 'Strategie oder Vorstand gewechselt');
  assert.ok(sent.some(([pid, n]) => pid === h.id && n.action?.symbol === big.symbol), 'Halter benachrichtigt');
});

test('Ansichten und Diagnose: Aktienseite, Porträt, Diagnoseabschnitt', () => {
  const { g } = setup();
  const s = npc(g)[0];
  const v = g.company(s.symbol);
  const sv = g.npcStrat.view(s);
  assert.ok(sv.label && sv.phaseLabel && sv.ceo?.name && sv.plan.text.includes('Wachstumsziel'));
  assert.equal(v.strategy?.kind, s.strat.kind);
  const d = g.npcStrat.diag();
  assert.equal(d.aktien, d.mitStrategie);
  assert.ok(d.wachstumsziel.min >= G_STAR - 0.03 - 1e-9);
});

test('Speichern und Laden: Strategie bleibt erhalten; alter Spielstand ohne Strategie wird still ergänzt', () => {
  const ctx = setup();
  const { g, dir } = ctx;
  step(ctx, 3);
  const s = npc(g)[0];
  age(g, s);
  const to = Object.keys(N.KINDS).find((k) => k !== s.strat.kind);
  g.npcStrat.change(s, to, 'vor dem Speichern');
  const snap = { kind: s.strat.kind, ceo: s.strat.ceo.name, phase: s.strat.phase, gT: s.fund.gT, salt: g.npcStrat.salt };
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  const s2 = g2.stocks.get(s.symbol);
  assert.equal(s2.strat.kind, snap.kind);
  assert.equal(s2.strat.ceo.name, snap.ceo);
  assert.equal(s2.strat.phase, snap.phase);
  assert.equal(g2.npcStrat.salt, snap.salt);
  assert.ok(Math.abs(s2.fund.gT - snap.gT) < 1e-6);
  assert.ok(g2.npcStrat.log.some((x) => x.sym === s.symbol));
  // alter Stand: Strategie entfernen, neu laden
  for (const x of g2.stocks.values()) delete x.strat;
  delete g2.npcStrat;
  g2.flush(true);
  const g3 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  assert.ok(npc(g3).every((x) => x.strat?.kind), 'nachgerüstet');
});
