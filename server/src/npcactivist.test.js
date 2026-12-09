// Abschnitt 45: Umbau-Fortschritt (npcstrat.js), aktivistische Großaktionäre (npcactivist.js), Wette auf die Wende
// (Saisonziel und Erfolg), Vorstandszeugnis zum Saisonende (npcreview.js) – Speichern, Ansichten, Diagnose.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-npcact-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const N = await import('./npcstrat.js');
const A = await import('./npcactivist.js');
const R = await import('./npcreview.js');
const { GOALS } = await import('./seasongoals.js');
const { ACHIEVEMENTS } = await import('./achievements.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, turboEvening: 0.25, agmEnabled: true });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-npca-'))) {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, clock, dir };
}
const step = (ctx, n = 1) => { for (let i = 0; i < n; i++) { ctx.clock.t += 1000; ctx.g.tick(); } };
const until = (ctx, cond, max = 900) => { for (let i = 0; i < max && !cond(); i++) step(ctx); assert.ok(cond(), 'Bedingung nicht erreicht'); };
const npc = (g) => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.firm && !s.delisted && s.fund);
const reg = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const age = (g, s) => { s.strat.since = g.day - 1000; s.strat.ceo.since = g.day - 1000; };
const quarter = (g, s, extra = {}) => { const q = { label: 'T', eps: 1, est: 1, surprise: 0, revenue: 1, day: g.day, ...extra }; s.fund.quarters.push(q); return q; };

test('Umbau-Fortschritt: vier Stufen mit erwarteten Tagen, Zwischenmeldungen als Ad-hoc-Mitteilung, Ergebnis', () => {
  const { g } = setup();
  g.npcStrat.ceoChange = () => false;   // kein zufälliger Vorstandswechsel im Test
  const s = npc(g).find((x) => x.strat.kind !== 'umbau');
  age(g, s);
  assert.ok(g.npcStrat.change(s, 'umbau', 'Test'));
  const ub = s.strat.ub;
  assert.ok(ub && ub.start === g.day && ub.chargeExp > g.day && ub.midExp === ub.chargeExp + g.npcStrat.qDays() && ub.resExp === g.day + 2 * g.npcStrat.qDays(), 'Termine aus st.pend');
  let v = g.npcStrat.view(s).umbauTrack;
  assert.equal(v.stages.length, 4);
  assert.equal(v.current, 1);
  assert.deepEqual(v.stages.map((x) => x.label), ['angekündigt', 'Sonderaufwand gebucht', 'erste Wirkung', 'Ergebnis']);
  // erste Quartalszahlen mit dem Sonderaufwand
  g.day = ub.chargeExp;
  const q1 = quarter(g, s, { charge: -0.3 });
  g.npcStrat.onEarnings(s, { quarter: q1 });
  assert.equal(ub.chargeDay, g.day);
  assert.ok(g.firmPress.items.some((x) => x.sym === s.symbol && x.kind === 'umbau_charge' && x.lvl === 'adhoc'), 'Ad-hoc-Mitteilung zum Sonderaufwand');
  // nächste Zahlen: Zwischenstand
  g.day = ub.midExp;
  const q2 = quarter(g, s);
  g.npcStrat.onEarnings(s, { quarter: q2 });
  assert.ok(['plan', 'gemischt', 'hinter'].includes(ub.mid), `Zwischenstand ${ub.mid}`);
  assert.ok(g.firmPress.items.some((x) => x.sym === s.symbol && x.kind === 'umbau_mid'), 'Zwischenmeldung');
  v = g.npcStrat.view(s).umbauTrack;
  assert.equal(v.current, 3);
  // Ergebnis zum fälligen Tag (st.pend)
  const eff = s.strat.pend.find((x) => x.umbau).eff;
  g.day = ub.resExp;
  g.npcStrat.newDay();
  assert.equal(ub.resDay, g.day);
  assert.equal(Math.sign(ub.eff || 1), Math.sign(eff || 1));
  v = g.npcStrat.view(s).umbauTrack;
  assert.ok(v.done && v.current === 4 && v.ok === eff >= 0);
  // Fest: dasselbe Salz ergibt denselben Zwischenstand (kein Math.random)
  const st2 = { ...s.strat, ub: { ...ub, midDay: null, mid: null, resDay: null }, pend: [{ eff, umbau: true }] };
  const s2 = { ...s, strat: st2 };
  g.npcStrat.onEarnings(s2, { quarter: { ...q2, day: ub.midExp } });
  assert.equal(st2.ub.mid, ub.mid);
});

test('Umbau-Fortschritt: Schalter aus – keine Zwischenmeldungen, Anzeige bleibt', () => {
  const { g } = setup();
  g.npcStrat.ceoChange = () => false;
  settings.game.npcUmbauTrack = false;
  try {
    const s = npc(g).find((x) => x.strat.kind !== 'umbau');
    age(g, s);
    g.npcStrat.change(s, 'umbau', 'Test');
    g.day = s.strat.ub.chargeExp;
    g.npcStrat.onEarnings(s, { quarter: quarter(g, s, { charge: -0.2 }) });
    assert.ok(s.strat.ub.chargeDay != null);
    assert.ok(!g.firmPress.items.some((x) => x.sym === s.symbol && x.kind === 'umbau_charge'));
    assert.ok(g.npcStrat.view(s).umbauTrack);
  } finally { settings.game.npcUmbauTrack = true; }
});

test('Aktivist: Einstieg mit Anteil, Meldung, einmaliger Kursreaktion; Gegenantrag auf der Hauptversammlung; Spieler entscheiden mit', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  g.agm.state.meetings = [];
  g.agm.state.held = {};
  const s = npc(g).find((x) => x.strat.kind !== 'umbau');
  age(g, s);
  const h = await reg(g, 'Kleinaktionaerin');
  h.positions[s.symbol] = { qty: 500, avgCost: s.last };
  const fair0 = s.fair;
  const c = g.npcAct.start(s, 'umbau');
  assert.ok(c, 'Kampagne gestartet');
  assert.ok(c.stake >= 0.03 && c.stake <= 0.08, `Anteil ${c.stake}`);
  assert.ok(A.FUNDS.includes(c.fund));
  assert.equal(c.route, 'hv', 'Hauptversammlung steht noch aus');
  assert.ok(Math.abs(s.fair / fair0 - 1.02) < 1e-9, 'einmalige Kursreaktion über den inneren Wert');
  assert.ok(g.news.some((n) => n.symbol === s.symbol && n.title.includes(c.fund)));
  assert.ok(g.firmPress.items.some((x) => x.sym === s.symbol && x.kind === 'activist'));
  assert.equal(g.npcAct.start(s, 'dividende'), null, 'eine Kampagne je Firma');
  const v = g.npcStrat.view(s).activist;
  assert.equal(v.fund, c.fund);
  assert.equal(v.status, 'aktiv');
  // Einladung: Gegenantrag des Fonds
  const m = g.agm.announce(s);
  const it = m.items.find((x) => x.cmKind === 'strategie');
  assert.ok(it && it.fundShare > 0, 'Gegenantrag mit Stimmen des Anteils');
  assert.equal(it.target, 'umbau');
  const cm = m.counter.find((x) => x.fund);
  assert.equal(cm.name, c.fund);
  assert.equal(c.cm, cm.id);
  const mv = g.agm.view(h).open.find((x) => x.id === m.id);
  assert.ok(mv.counter.some((x) => x.fund && x.stakePct > 0), 'Ansicht zeigt den Fonds');
  // Frist: der Antrag des Fonds verfällt nicht (kein Spielerbestand)
  until(ctx, () => m.cut || !g.agm.open.includes(m));
  assert.notEqual(cm.status, 'verfallen');
  // die Kleinaktionärin stimmt dagegen; Fonds der Lage nach dagegen → abgelehnt
  it.inst = 0.05;
  g.agm.vote(h, m.id, { [it.key]: 'no' });
  until(ctx, () => !g.agm.open.some((x) => x.id === m.id));
  const r = g.agm.state.history.find((x) => x.id === m.id).results.find((x) => x.key === it.key);
  assert.equal(r.ok, false);
  g.npcAct.newDay();
  assert.equal(c.status, 'gescheitert');
  assert.ok(g.npcAct.counts.hv >= 1);
  // Ausstieg nach der Frist: Meldung, halbe Kursreaktion zurück, Archiv
  const f1 = s.fair;
  g.day += 10;
  g.npcAct.newDay();
  assert.ok(!g.npcAct.active(s.symbol) && g.npcAct.done[0] === c && c.exitDay === g.day);
  assert.ok(Math.abs(s.fair / f1 - 0.99) < 1e-9);
  assert.ok(g.news.some((n) => n.symbol === s.symbol && /verkauft den Anteil/.test(n.title)));
  assert.ok(g.npcAct.diag().beendet.length >= 1);
});

test('Aktivist: angenommener Gegenantrag erzwingt den Strategiewechsel', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  g.agm.state.meetings = [];
  g.agm.state.held = {};
  const s = npc(g).find((x) => !['umbau', 'dividende'].includes(x.strat.kind));
  age(g, s);
  const h = await reg(g, 'Mitstreiter');
  h.positions[s.symbol] = { qty: 500, avgCost: s.last };
  const c = g.npcAct.start(s, 'dividende', { stake: 0.06 });
  const m = g.agm.announce(s);
  const it = m.items.find((x) => x.cmKind === 'strategie');
  it.inst = 0.5;
  g.agm.vote(h, m.id, { [it.key]: 'yes' });
  until(ctx, () => !g.agm.open.some((x) => x.id === m.id));
  assert.equal(s.strat.kind, 'dividende');
  const f0 = s.fair;
  g.npcAct.newDay();
  assert.equal(c.status, 'erfolg');
  assert.ok(Math.abs(s.fair / f0 - 1.015) < 0.002, `Erfolg: innerer Wert +1,5 % (npcActWinReact), ${s.fair / f0}`);
  const f1 = s.fair;
  g.day += 10;
  g.npcAct.newDay();
  assert.equal(s.fair, f1, 'nach Erfolg kein Abschlag beim Ausstieg');
});

test('Aktivist ohne Hauptversammlung: Druck mit geringerer Chance, Ergebnis fest aus dem Hash; Auswahl der Ziele', () => {
  const { g } = setup();
  const L = npc(g);
  for (const s of L) g.agm.state.held[s.symbol] = g.season.n;   // Versammlungen dieser Saison gelaufen
  g.agm.state.meetings = [];
  const s = L.find((x) => !['umbau'].includes(x.strat.kind));
  age(g, s);
  const c = g.npcAct.start(s, 'umbau');
  assert.equal(c.route, 'druck');
  const q = g.npcAct.qDays();
  g.day += q - 1;
  g.npcAct.newDay();
  assert.equal(c.status, 'aktiv', 'Frist läuft');
  settings.game.npcActPressureChance = 100;
  try {
    g.day += 1;
    g.npcAct.newDay();
    assert.equal(c.status, 'erfolg');
    assert.equal(s.strat.kind, 'umbau');
    assert.equal(s.strat.hist[0].by, 'ereignis', 'über npcstrat.request');
  } finally { settings.game.npcActPressureChance = 35; }
  // Kandidaten: nur NPC-Firmen ohne laufende Kampagne, Forderung passt besser als die laufende Strategie
  for (const x of g.npcAct.candidates()) {
    assert.ok(!x.s.firm && x.s.strat.kind !== x.demand && A.DEMANDS[x.demand]);
    assert.ok(N.fitOf(g, x.s, x.demand) >= Math.max(0.3, N.fitOf(g, x.s, x.s.strat.kind) - 0.1) - 1e-9);
  }
  // Schalter aus: keine neuen Kampagnen
  settings.game.npcActivists = false;
  try { assert.equal(g.npcAct.start(L.find((x) => x !== s && x.strat.kind !== 'umbau'), 'umbau'), null); } finally { settings.game.npcActivists = true; }
});

test('Aktivisten: Häufigkeit im Markt bleibt selten (Erwartungswert je Spieljahr)', () => {
  const { g } = setup();
  const yd = g.npcAct.yearDays();
  let n = 0;
  const d0 = g.day;
  for (let d = 0; d < 2 * yd; d++) {
    g.day = d0 + d;
    const before = g.npcAct.counts.start;
    g.npcAct.newDay();
    n += g.npcAct.counts.start - before;
  }
  assert.ok(n <= 14, `${n} Kampagnen in zwei Spieljahren`);
});

test('Wette auf die Wende: Kauf im Niedergang, Wechsel in die Erneuerung → Erfolg und Saisonziel', async () => {
  const ctx = setup();
  const { g } = ctx;
  assert.ok(ACHIEVEMENTS.turnaround_bet && GOALS.wende);
  const s = npc(g)[0];
  const p = await reg(g, 'Wendehals');
  const q = await reg(g, 'Zuspaet');
  s.strat.phase = 'niedergang';
  g.npcStrat.noteFill({ owner: p.id, account: p.id, symbol: s.symbol, side: 'buy', qty: 10, kind: 'trade' });
  p.positions[s.symbol] = { qty: 10, avgCost: s.last };
  // q kauft vorher (nicht im Niedergang) – zählt nicht
  q.positions[s.symbol] = { qty: 10, avgCost: s.last };
  p.seasonGoals = { n: g.season.n, ids: ['wende'], at: Date.now(), track: { sec: [], lever: false, short: false, closed: 0, wins: 0, lk: null, lt: 0 }, result: null };
  let pr = g.exp.goals.progress(p).find((x) => x.id === 'wende');
  assert.equal(pr.state, 'open');
  assert.ok(pr.pct === 0.5, 'Kauf im Niedergang gehalten');
  // Phasenwechsel über die Quartalsprüfung erzwingen
  const st = s.strat;
  st.phaseSince = g.day - 10 * g.npcStrat.qDays();
  st.kind = 'umbau'; st.since = g.day - 1; st.umbauDone = g.day;
  st.phasePend = 'erneuerung';
  const qs = s.fund.quarters;
  for (let i = 0; i < 8; i++) qs.push({ label: 'X', eps: 1, est: 1, surprise: 0, revenue: 1, day: g.day });
  g.npcStrat.onEarnings(s, { quarter: qs.at(-1) });
  assert.equal(st.phase, 'erneuerung');
  assert.ok(p.achievements.includes('turnaround_bet'), 'Erfolg');
  assert.ok(!q.achievements.includes('turnaround_bet'), 'Kauf vor dem Niedergang zählt nicht');
  assert.equal(p.wende.hits, 1);
  pr = g.exp.goals.progress(p).find((x) => x.id === 'wende');
  assert.equal(pr.state, 'ok');
  assert.equal(st.nb, undefined, 'Vormerkungen gelöscht');
});

test('Erneuerung: nach Umbau oder neuem Vorstand schon nach npcRenewMinQ Quartalen und einer Prüfung', () => {
  const { g } = setup();
  g.npcStrat.ceoChange = () => false;
  const s = npc(g).find((x) => x.strat.kind !== 'umbau');
  const st = s.strat;
  const q = g.npcStrat.qDays();
  const cooldown = settings.game.npcStratCooldownQ;
  settings.game.npcStratCooldownQ = 99;   // keine Strategieprüfung in diesem Test
  try {
    st.phase = 'niedergang'; st.phaseSince = g.day - Math.round(0.5 * q); st.phasePend = null;
    st.ceo.since = g.day - 1;   // neuer Vorstand seit Beginn des Niedergangs
    for (let i = 0; i < 8; i++) quarter(g, s);
    g.npcStrat.onEarnings(s, { quarter: s.fund.quarters.at(-1) });
    assert.equal(st.phase, 'niedergang', 'ein halbes Quartal reicht nicht');
    st.phaseSince = g.day - q - 1;
    g.npcStrat.onEarnings(s, { quarter: s.fund.quarters.at(-1) });
    assert.equal(st.phase, 'erneuerung', 'nach einem Quartal genügt eine Prüfung');
    // Einstellung höher: wartet entsprechend (höchstens die halbe Mindestdauer)
    settings.game.npcRenewMinQ = 1.5;
    st.phase = 'niedergang'; st.phaseSince = g.day - q - 1; st.ceo.since = g.day - 1; st.phasePend = null;
    g.npcStrat.onEarnings(s, { quarter: s.fund.quarters.at(-1) });
    assert.equal(st.phase, 'niedergang');
  } finally { settings.game.npcStratCooldownQ = cooldown; settings.game.npcRenewMinQ = 1; }
});

test('Niedergang: Umbau schon nach npcDeclineUmbauQ statt erst nach der Sperrfrist der Strategie', () => {
  const { g } = setup();
  g.npcStrat.ceoChange = () => false;
  const q = g.npcStrat.qDays();
  const cooldown = settings.game.npcStratCooldownQ;
  settings.game.npcStratCooldownQ = 99;
  try {
    const list = npc(g).filter((x) => x.strat.kind !== 'umbau').slice(0, 12);
    const prep = (s, since) => { Object.assign(s.strat, { phase: 'niedergang', phaseSince: g.day - 2 * q, since, phasePend: null }); delete s.strat.umbauDone; s.strat.ceo.since = g.day - 1000; quarter(g, s); };
    // zu kurz nach dem letzten Wechsel: keiner
    for (const s of list) { prep(s, g.day - Math.round(q / 2)); g.npcStrat.onEarnings(s, { quarter: s.fund.quarters.at(-1) }); }
    assert.ok(list.every((s) => s.strat.kind !== 'umbau'), 'vor Ablauf von npcDeclineUmbauQ kein Umbau');
    // nach einem Quartal: etwa die Hälfte (Hash) greift zum Umbau; reife Firmen nicht
    for (const s of list) { prep(s, g.day - q - 1); g.npcStrat.onEarnings(s, { quarter: s.fund.quarters.at(-1) }); }
    const n = list.filter((s) => s.strat.kind === 'umbau').length;
    assert.ok(n >= 1 && n < list.length, `Umbau bei ${n} von ${list.length}`);
    const r = npc(g).find((x) => !list.includes(x) && x.strat.kind !== 'umbau');
    Object.assign(r.strat, { phase: 'reif', phaseSince: g.day - 2 * q, since: g.day - q - 1, phasePend: null });
    quarter(g, r);
    g.npcStrat.onEarnings(r, { quarter: r.fund.quarters.at(-1) });
    assert.notEqual(r.strat.kind, 'umbau', 'nur im Niedergang');
  } finally { settings.game.npcStratCooldownQ = cooldown; }
});

test('Vorstandszeugnis: Note aus Rendite, Erwartungen, Bonität und Umbau; Vorlage sofort; Speichern und Laden', () => {
  const ctx = setup();
  const { g, dir } = ctx;
  g.npcRev.newDay();
  const L = npc(g);
  assert.ok(Object.keys(g.npcRev.base).length === L.length);
  const [a, b] = L.filter((x) => x.sector === L[0].sector).length >= 2 ? L.filter((x) => x.sector === L[0].sector) : L;
  g.day += 30;
  a.last *= 1.3; b.last *= 0.8;
  quarter(g, a, { surprise: 0.05 });
  quarter(g, b, { surprise: -0.05 });
  if (a.fund.cr) a.fund.cr.n = Math.max(0, (g.npcRev.base[a.symbol].r ?? 8) - 2);
  if (b.fund.cr) b.fund.cr.n = Math.min(20, (g.npcRev.base[b.symbol].r ?? 8) + 2);
  const list = g.npcRev.seasonEnd();
  assert.ok(list.length >= L.length - 1);
  const ra = list.find((x) => x.sym === a.symbol), rb = list.find((x) => x.sym === b.symbol);
  assert.ok(ra.grade <= 2, `gute Note ${ra.grade}`);
  assert.ok(rb.grade >= 5, `schlechte Note ${rb.grade}`);
  assert.ok(ra.grade >= 1 && rb.grade <= 6);
  assert.equal(R.GRADES[ra.grade], ra.gradeLabel);
  const v = g.npcStrat.view(a).review;
  assert.ok(v.paras[0].startsWith(`Note ${ra.grade}`));
  assert.ok(v.paras.join(' ').includes('Prozentpunkte'));
  assert.equal(v.by, 'vorlage');
  assert.deepEqual(g.npcRev.base, {}, 'Ausgangswerte für die nächste Saison zurückgesetzt');
  // Notenbänder
  assert.equal(R.gradeOf(0), 3);
  assert.equal(R.gradeOf(1), 1);
  assert.equal(R.gradeOf(-1), 6);
  // Prüfung der Modelltexte: Note und Zahlen aus den Daten
  const q = g.npcRev.request(list[0]);
  assert.equal(q.check(list[0].paras.join('\n')), null, 'Vorlage besteht die eigene Prüfung');
  assert.ok(q.check(`${list[0].name}: Note ${list[0].grade} (${list[0].gradeLabel}). Der Gewinn stieg um 987654 %.`), 'erfundene Zahl');
  assert.ok(q.check(`${list[0].name} hat ein ordentliches Jahr hinter sich.`), 'ohne Note');
  // Diagnose und Speichern
  const d = g.npcRev.diag();
  assert.ok(d.zeugnisse >= 2);
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  assert.equal(g2.npcRev.view(a.symbol).grade, ra.grade);
});

test('Speichern und Laden: Kampagne und Umbau-Fortschritt bleiben erhalten; Diagnoseabschnitt', async () => {
  const ctx = setup();
  const { g, dir } = ctx;
  const s = npc(g).find((x) => !['umbau', 'dividende'].includes(x.strat.kind));
  age(g, s);
  g.npcStrat.change(s, 'umbau', 'Test');
  const t = npc(g).find((x) => x !== s && x.strat.kind !== 'umbau');
  age(g, t);
  const c = g.npcAct.start(t, 'umbau');
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  assert.equal(g2.npcAct.active(t.symbol)?.fund, c.fund);
  assert.equal(g2.npcAct.salt, g.npcAct.salt);
  assert.equal(g2.stocks.get(s.symbol).strat.ub.start, s.strat.ub.start);
  const { diagSections } = await import('./diagnose.js');
  await import('./diagsections.js');
  assert.ok(diagSections().some((x) => x.name === 'npcAktivisten' && x.covers.includes('meta:npcAct')));
});
