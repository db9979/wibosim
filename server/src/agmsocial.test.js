// Hauptversammlungen, Spieltiefe Runde 2 Teil B (agmsocial.js): Stimmrechtsvollmachten mit Weisungen und Stichtag,
// Aktionärsvereinigung Wiborien, Gegenanträge mit begrenzter Wirkung, Stimmpakte mit Kaution (Geldfluss über 'pact').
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
const { MONEY } = await import('./invchecks.js');
const S = await import('./agmsocial.js');
const { boardMembers } = await import('./firmmarket.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, turboEvening: 0.25, agmEnabled: true });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-hvs-'));
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, clock };
}
const step = (ctx, n = 1) => { for (let i = 0; i < n; i++) { ctx.clock.t += 1000; ctx.g.tick(); } };
const until = (ctx, cond, max = 600) => { for (let i = 0; i < max && !cond(); i++) step(ctx); assert.ok(cond(), 'Bedingung nicht erreicht'); };
const reg = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
/** Versammlung ansetzen; Fondshaltung festlegen (0,5 = gespalten), ohne Sonderdividende, falls gewünscht */
function meeting(ctx, sym, { noDiv = false, inst = 0.5 } = {}) {
  const { g } = ctx;
  g.agm.state.meetings = [];
  const m = g.agm.announce(g.stocks.get(sym));
  if (noDiv) m.items = m.items.filter((it) => it.key !== 'dividend');
  for (const it of m.items) it.inst = inst;
  return m;
}
const closed = (ctx, m) => () => !ctx.g.agm.open.some((x) => x.id === m.id);
const hist = (g, m) => g.agm.state.history.find((x) => x.id === m.id);

test('Frist: Antragsfrist und Stichtag zwischen der Mittags- (12:30) und der Abendsitzung (20:00)', () => {
  // Echtzeit-Kalender nachgebildet: Abendhandel ab 17:35, Einladung 8:00, Abstimmung bis zur Vorbörse am nächsten Morgen
  const day = Date.UTC(2027, 0, 11);
  const h = (x) => day + x * 3_600_000;
  const A = { cfg: { dayMs: 86_400_000 }, g: { clock: { turbo: false, state: (t) => ((t - day) % 86_400_000 >= 17.5833 * 3_600_000 && (t - day) % 86_400_000 < 22 * 3_600_000 ? { after: 'evening' } : {}) } } };
  const cut = S.cutoffAt(A, h(8), h(32));
  assert.ok(cut > h(12.5) && cut < h(20), `Frist ${new Date(cut).toISOString()}`);
  assert.ok(Math.abs(cut - h(17.5833)) < 6 * 60_000);
});

test('Vollmacht: Vertreter ohne Aktien stimmt mit den Stimmen des Vollmachtgebers, Weisung geht vor, Stichtag zählt', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  const s = g.stocks.get('NRDW');
  const a = await reg(g, 'Geberin');
  const b = await reg(g, 'Vertreter');
  const c = await reg(g, 'Spaetkauf');
  a.positions.NRDW = { qty: 3000, avgCost: s.last };
  const m = meeting(ctx, 'NRDW', { noDiv: true });
  assert.throws(() => g.agm.vote(b, m.id, { [m.items[0].key]: 'yes' }), /Vertreter mit Vollmacht/);
  const [i1, i2] = m.items;
  // Vollmacht an b mit Weisung zum zweiten Punkt (falls vorhanden)
  const instr = i2 ? { [i2.key]: 'no' } : {};
  g.agm.proxy(a, { op: 'grant', id: m.id, to: { type: 'player', name: 'Vertreter' }, instr });
  assert.throws(() => g.agm.proxy(a, { op: 'grant', id: m.id, to: { type: 'player', name: 'Geberin' } }), /dich selbst/);
  const v = g.agm.view(b).open.find((x) => x.id === m.id);
  assert.ok(v.canVote && v.held?.n === 1, 'Vertreter darf abstimmen');
  g.agm.vote(b, m.id, Object.fromEntries(m.items.map((it) => [it.key, 'yes'])));
  // c kauft nach dem Stichtag und erteilt dann eine Vollmacht: zählt nicht
  until(ctx, () => m.cut);
  assert.ok(m.record[a.id] === 3000 && !m.record[c.id]);
  c.positions.NRDW = { qty: 5000, avgCost: s.last };
  g.agm.proxy(c, { op: 'grant', id: m.id, to: { type: 'avw' } });
  until(ctx, closed(ctx, m));
  const h = hist(g, m);
  const r1 = h.results.find((r) => r.key === i1.key);
  assert.equal(r1.proxy.yes, 3000, 'Stimmen der Geberin nach Wahl des Vertreters');
  if (i2) assert.equal(h.results.find((r) => r.key === i2.key).proxy.no, 3000, 'Weisung geht vor');
  assert.equal(h.proxyVotes, 3000, 'nach dem Stichtag gekaufte Aktien stimmen nicht per Vollmacht');
  const used = g.agm.view(a).me.given.find((x) => x.to === 'Vertreter');
  assert.equal(used.uses[0].w, 3000);
  assert.ok(used.uses[0].items.length >= 1);
  assert.equal(used.status, 'erledigt', 'Vollmacht für eine Versammlung endet mit ihr');
});

test('Vollmacht: eigene Stimme geht vor, Widerruf, Aktionärsvereinigung nach Leitlinie, Clan-Gründer stimmt für den Clan', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  const s = g.stocks.get('HNSA');
  const a = await reg(g, 'Selbst');
  const b = await reg(g, 'Clanchefin');
  const c = await reg(g, 'Mitglied');
  const d = await reg(g, 'Kleinanleger');
  for (const p of [a, c, d]) p.positions.HNSA = { qty: 1000, avgCost: s.last };
  const club = g.clubs.create(b, { name: 'Stimmclan', tag: 'STM', open: true });
  g.clubs.join(c, club.id);
  const m = meeting(ctx, 'HNSA', { noDiv: true });
  const key = m.items[0].key;
  // a: Vollmacht bis auf Widerruf an die Vereinigung, stimmt aber selbst ab → eigene Stimme zählt, nicht die Vollmacht
  g.agm.proxy(a, { op: 'grant', scope: 'standing', symbol: 'HNSA', to: { type: 'avw' } });
  g.agm.vote(a, m.id, { [key]: m.avw[key].choice === 'yes' ? 'no' : 'yes' });
  // c: Vollmacht an den eigenen Clan, die Gründerin stimmt
  assert.throws(() => g.agm.proxy(d, { op: 'grant', id: m.id, to: { type: 'clan' } }), /keinem Clan/);
  g.agm.proxy(c, { op: 'grant', id: m.id, to: { type: 'clan' } });
  g.agm.vote(b, m.id, { [key]: 'no' });
  // d: erst an die Vereinigung, dann widerrufen
  g.agm.proxy(d, { op: 'grant', id: m.id, to: { type: 'avw' } });
  const pid = g.agm.view(d).me.given[0].id;
  g.agm.proxy(d, { op: 'revoke', pid });
  until(ctx, closed(ctx, m));
  const r = hist(g, m).results.find((x) => x.key === key);
  assert.equal(r.proxy.no, 1000, 'nur die Clan-Vollmacht wird genutzt (Gründerin: Nein)');
  assert.equal(r.proxy.yes, 0);
  assert.equal(r.players.yes + r.players.no, 2000, 'eigene Stimme von a und Clan-Stimmen von c');
  assert.ok(r.avw === 'yes' || r.avw === 'no', 'Vereinigung stimmt nach Leitlinie mit');
  assert.equal(g.agm.view(a).me.given[0].status, 'aktiv', 'Vollmacht bis auf Widerruf bleibt');
});

test('Vollmacht: Börsenaufsicht sperrt Konten vom selben Anschluss, Stimmpakt und Vollmacht schließen sich aus', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  const s = g.stocks.get('NRDW');
  const a = await reg(g, 'Haupt');
  const b = await reg(g, 'Zweit');
  a.positions.NRDW = { qty: 500, avgCost: s.last };
  const m = meeting(ctx, 'NRDW');
  const orig = g.sharedIp.bind(g);
  g.sharedIp = (x, y) => (new Set([x, y]).has(a.id) && new Set([x, y]).has(b.id)) || orig(x, y);
  assert.throws(() => g.agm.proxy(a, { op: 'grant', id: m.id, to: { type: 'player', name: 'Zweit' } }), /Anschluss/);
  g.sharedIp = orig;
  g.agm.pact(a, { op: 'create', id: m.id, item: m.items[0].key, choice: 'yes', qty: 500 });
  assert.throws(() => g.agm.proxy(a, { op: 'grant', id: m.id, to: { type: 'avw' } }), /Stimmpakt/);
});

test('Gegenantrag: Schwelle, eigener Punkt, angenommene Gegendividende ersetzt den Vorschlag', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  let m = null, s = null;
  // Aktie mit Sonderdividende auf der Tagesordnung suchen (Sonderdividende ist selten: für den Test erzwingen)
  settings.game.agmSpecialDivPerYear = 400;
  for (const sym of ['NRDW', 'HNSA', 'RHBK', 'KRMA', 'STHL', 'HLIO', 'VOLT', 'MEDX']) {
    s = g.stocks.get(sym);
    g.credit.payoutCapacity = () => 0.05;
    m = meeting(ctx, sym);
    if (m.items.some((it) => it.key === 'dividend')) break;
  }
  const base = m.items.find((it) => it.key === 'dividend').amount;
  const small = await reg(g, 'Klein');
  const big = await reg(g, 'Gross');
  small.positions[s.symbol] = { qty: 1, avgCost: s.last };
  big.positions[s.symbol] = { qty: Math.ceil(20_000 / s.last), avgCost: s.last };
  assert.throws(() => g.agm.counter(small, { op: 'file', id: m.id, kind: 'dividende', amount: base * 1.2 }), /Gegenanträge ab/);
  const r = S.divRange(g.agm, m);
  assert.ok(r.hi >= base && r.lo < base);
  assert.throws(() => g.agm.counter(big, { op: 'file', id: m.id, kind: 'dividende', amount: r2(base * 3) }), /zwischen/);
  const amount = Math.round(Math.min(r.hi, base * 1.4) * 100) / 100;
  g.agm.counter(big, { op: 'file', id: m.id, kind: 'dividende', amount, reason: 'Die Kasse ist voll, die Aktionäre sollen teilhaben.' });
  assert.throws(() => g.agm.counter(big, { op: 'file', id: m.id, kind: 'entlastung' }), /Je Aktionär/);
  const it = m.items.find((x) => x.counter);
  assert.ok(it && it.key.startsWith('gg_') && m.avw[it.key], 'Gegenantrag steht auf der Tagesordnung, Leitlinie dazu');
  assert.equal(m.avw[it.key].choice, 'yes', 'Vereinigung unterstützt mehr Ausschüttung');
  assert.ok(g.news.some((n) => n.title.startsWith('Gegenantrag zur Hauptversammlung')));
  // geschlossene Mehrheit für den Gegenantrag
  big.positions[s.symbol].qty = 50_000;
  it.inst = 0.5;
  g.agm.vote(big, m.id, { [it.key]: 'yes', dividend: 'yes' });
  const fills = [];
  const rec = g.recordFill.bind(g);
  g.recordFill = (f) => { fills.push(f); return rec(f); };
  until(ctx, closed(ctx, m));
  const h = hist(g, m);
  const rc = h.results.find((x) => x.key === it.key);
  assert.ok(rc.ok && rc.counter, 'Gegenantrag angenommen');
  assert.ok(h.results.find((x) => x.key === 'dividend').replaced, 'Vorschlag des Vorstands ersetzt');
  // genau eine Sonderdividende über den Betrag des Gegenantrags (nicht zusätzlich die des Vorstands)
  const divs = fills.filter((f) => f.kind === 'dividend' && f.account === big.id);
  assert.equal(divs.length, 1);
  assert.equal(divs[0].price, rc.amount);
  assert.equal(divs[0].qty, 50_000);
  assert.ok(rc.amount <= r.hi + 1e-9 && rc.amount > base, 'Rahmen eingehalten');
  settings.game.agmSpecialDivPerYear = 1;
});
const r2 = (x) => Math.round(x * 100) / 100;

test('Gegenantrag: Entlastung verweigert (Aktie ohne Spielerfirma) mit begrenztem Abschlag; Antrag verfällt unter der Schwelle', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  const s = g.stocks.get('VOLT');
  const p = await reg(g, 'Kritikerin');
  const q = await reg(g, 'Verkaeufer');
  p.positions.VOLT = { qty: 40_000, avgCost: s.last };
  q.positions.VOLT = { qty: Math.ceil(12_000 / s.last), avgCost: s.last };
  const m = meeting(ctx, 'VOLT');
  // Fonds-Haltung hängt an der Bewertung: unter dem inneren Wert eher Zustimmung
  s.fv = s.last * 1.3;
  g.agm.counter(p, { op: 'file', id: m.id, kind: 'entlastung' });
  const it = m.items.find((x) => x.cmKind === 'entlastung');
  s.fv = s.last * 0.8;
  assert.ok(it.inst > 0.3, `Fonds bei Unterbewertung offen für die Verweigerung (${it.inst})`);
  // q stellt einen Dividenden-Gegenantrag (falls möglich) und verkauft vor dem Stichtag
  if (S.divRange(g.agm, m)) {
    g.agm.counter(q, { op: 'file', id: m.id, kind: 'dividende', amount: r2(S.divRange(g.agm, m).lo) });
    q.positions.VOLT.qty = 1;
  }
  it.inst = 0.5;
  g.agm.vote(p, m.id, { [it.key]: 'yes' });
  until(ctx, () => m.cut);
  assert.ok(!m.items.some((x) => x.cmKind === 'dividende'), 'Gegenantrag unter der Schwelle verfallen');
  const hit = settings.game.agmCmDischargeHit;
  assert.ok(hit > 0 && hit <= 5);
  until(ctx, closed(ctx, m));
  const r = hist(g, m).results.find((x) => x.key === it.key);
  assert.ok(r.ok);
  assert.ok(g.news.some((n) => n.title.includes('verweigert dem Vorstand die Entlastung')));
});

test('Stimmpakt: Kaution reserviert, Bruch kostet sie, die Treuen bekommen höchstens ihre eigene Kaution, Geldfluss gebucht', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  const s = g.stocks.get('MEDX');
  const a = await reg(g, 'Paktgruender');
  const b = await reg(g, 'Wortbrecher');
  const c = await reg(g, 'Treue');
  const out = await reg(g, 'Aussen');
  for (const p of [a, b, c]) p.positions.MEDX = { qty: 2000, avgCost: s.last };
  const m = meeting(ctx, 'MEDX', { noDiv: true });
  const key = m.items[0].key;
  const free0 = g.freeCash(a);
  g.agm.pact(a, { op: 'create', id: m.id, item: key, choice: 'no', qty: 2000, invite: ['Wortbrecher', 'Treue'] });
  const x = g.agm.state.pacts[0];
  const kA = x.members[0].kaution;
  assert.ok(Math.abs(kA - Math.max(250, 2000 * s.last * 0.05)) < 0.02, 'Kaution 5 % des Kurswerts');
  assert.ok(Math.abs(free0 - g.freeCash(a) - kA) < 0.02, 'Kaution als Kaufkraft reserviert');
  assert.throws(() => g.agm.pact(out, { op: 'join', pact: x.id, qty: 1 }), /Einladung/);
  g.agm.pact(b, { op: 'join', pact: x.id, qty: 2000 });
  g.agm.pact(c, { op: 'join', pact: x.id, qty: 1000 });
  assert.equal(m.votes[b.id].choices[key], 'no', 'Zusage als Stimme eingetragen');
  // öffentlich nur der Anteil
  const pub = g.agm.view(out).open.find((y) => y.id === m.id);
  assert.ok(pub.pacts.length === 1 && pub.pacts[0].pct > 0 && !pub.myPact, `öffentlich: ${JSON.stringify(pub.pacts)}`);
  assert.equal(JSON.stringify(pub.pacts).includes('Wortbrecher'), false);
  // Gegenstimme nur mit Bestätigung
  assert.throws(() => g.agm.vote(b, m.id, { [key]: 'yes' }), /Bitte bestätigen/);
  until(ctx, () => m.cut);
  assert.equal(x.status, 'gebunden');
  assert.throws(() => g.agm.pact(c, { op: 'leave', pact: x.id }), /Antragsfrist/);
  g.agm.vote(b, m.id, { [key]: 'yes' }, { ack: true });
  const cash = (p) => p.cash;
  const before = { a: cash(a), b: cash(b), c: cash(c) };
  const fills = [];
  const rec = g.recordFill.bind(g);
  g.recordFill = (f) => { if (f.kind === 'pact') fills.push(f); return rec(f); };
  until(ctx, closed(ctx, m));
  const kB = x.members.find((y) => y.name === 'Wortbrecher').kaution;
  const kC = x.members.find((y) => y.name === 'Treue').kaution;
  assert.equal(x.status, 'erfüllt');
  assert.equal(x.members.find((y) => y.name === 'Wortbrecher').status, 'gebrochen');
  assert.ok(Math.abs(before.b - b.cash - kB) < 0.02, 'Wortbrecher verliert die Kaution');
  const wonA = a.cash - before.a, wonC = c.cash - before.c;
  assert.ok(wonA > 0 && wonC > 0 && wonA <= kA + 0.01 && wonC <= kC + 0.01, `Treue erhalten Anteile (${wonA}, ${wonC}) höchstens bis zur eigenen Kaution`);
  assert.ok(Math.abs(wonA + wonC - kB * 0.5) < 0.05, 'die Hälfte an die Treuen, der Rest ist Senke');
  // Buchungen erklären die Geldbewegung vollständig (Invariante „kein Geld aus dem Nichts“)
  const flow = fills.reduce((t, f) => t + MONEY.pact(f), 0);
  assert.ok(Math.abs(flow - ((a.cash - before.a) + (b.cash - before.b) + (c.cash - before.c))) < 1e-6);
  assert.ok(flow < 0, 'netto Senke');
  assert.ok(Math.abs(g.freeCash(a) - free0 - wonA) < 0.05 || g.freeCash(a) > free0, 'Kaution wieder frei');
  assert.equal(g.agm.hold(a), 0);
});

test('Stimmpakt: Austritt vor der Frist ohne Verlust, Bestand unter der Zusage zum Stichtag bricht den Pakt, Treue behalten alles', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  const s = g.stocks.get('KRMA');
  const a = await reg(g, 'Bleibt');
  const b = await reg(g, 'Geht');
  const c = await reg(g, 'Verkauft');
  for (const p of [a, b, c]) p.positions.KRMA = { qty: 3000, avgCost: s.last };
  const m = meeting(ctx, 'KRMA', { noDiv: true });
  const key = m.items[0].key;
  g.agm.pact(a, { op: 'create', id: m.id, item: key, choice: 'yes', qty: 3000, invite: 'Geht, Verkauft' });
  const x = g.agm.state.pacts[0];
  g.agm.pact(b, { op: 'join', pact: x.id, qty: 3000 });
  g.agm.pact(c, { op: 'join', pact: x.id, qty: 3000 });
  g.agm.pact(b, { op: 'leave', pact: x.id });
  assert.equal(g.agm.hold(b), 0, 'Austritt vor der Frist gibt die Kaution frei');
  c.positions.KRMA.qty = 1000;   // verkauft vor dem Stichtag
  const cashA = a.cash, cashB = b.cash;
  until(ctx, () => m.cut);
  assert.equal(x.members.find((y) => y.name === 'Verkauft').status, 'gebrochen');
  until(ctx, closed(ctx, m));
  assert.equal(b.cash, cashB);
  assert.ok(a.cash > cashA, 'Treue erhält einen Anteil der verfallenen Kaution');
  assert.equal(m.votes[a.id].choices[key], 'yes');
});

test('Stimmpakt: abgesagte Versammlung löst Pakte ohne Geldwirkung auf', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  const s = g.stocks.get('STHL');
  const a = await reg(g, 'Absage');
  a.positions.STHL = { qty: 1000, avgCost: s.last };
  const m = meeting(ctx, 'STHL');
  g.agm.pact(a, { op: 'create', id: m.id, item: m.items[0].key, choice: 'yes', qty: 1000 });
  assert.ok(g.agm.hold(a) > 0);
  const cash = a.cash;
  g.agm.cancel('STHL', 'Test');
  assert.equal(g.agm.hold(a), 0);
  assert.equal(g.agm.state.pacts[0].status, 'aufgelöst');
  assert.equal(a.cash, cash);
});

test('Aufsichtsrat: gewählter Gegenkandidat erhält einen Sitz (ersetzt den kleinsten), solange er Aktionär bleibt', () => {
  const players = new Map();
  const mk = (id, qty) => { const p = { id, name: id, positions: { PFX: { qty } } }; players.set(id, p); return p; };
  mk('g1', 100); mk('a1', 900); mk('a2', 800); mk('a3', 700); const cand = mk('kand', 10);
  const F = { g: { players, stocks: new Map([['PFX', { symbol: 'PFX', last: 100, shares: 10_000 }]]), season: { n: 3 } }, cfg: { firmBoardMinValue: 5000 }, league: null };
  const pf = { status: 'listed', symbol: 'PFX', holders: { g1: { shares: 6000 } } };
  assert.deepEqual(boardMembers(F, pf).map((x) => x.pid), ['a1', 'a2', 'a3']);
  pf.agmSeat = { pid: 'kand', name: 'kand', season: 3, until: 4 };
  assert.deepEqual(boardMembers(F, pf).map((x) => x.pid), ['a1', 'a2', 'kand']);
  F.g.season.n = 5;
  assert.ok(!boardMembers(F, pf).some((x) => x.pid === 'kand'), 'Sitz endet nach der nächsten Saison');
  F.g.season.n = 4; cand.positions.PFX.qty = 0;
  assert.ok(!boardMembers(F, pf).some((x) => x.pid === 'kand'), 'ohne Aktien kein Sitz');
});

test('Leitlinie der Aktionärsvereinigung ist vorhersagbar und vorab sichtbar', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  const s = g.stocks.get('NRDW');
  assert.equal(S.avwGuide(g.agm, s, { key: 'dividend' }).choice, 'yes');
  assert.equal(S.avwGuide(g.agm, s, { key: 'pay', rich: true }).choice, 'no');
  assert.equal(S.avwGuide(g.agm, { ...s, fv: s.last * 2 }, { key: 'buyback' }).choice, 'yes');
  assert.equal(S.avwGuide(g.agm, { ...s, fv: s.last / 2 }, { key: 'buyback' }).choice, 'no');
  const m = meeting(ctx, 'NRDW');
  const v = g.agm.view(null).open.find((x) => x.id === m.id);
  for (const it of v.items) assert.ok(['yes', 'no', 'abstain'].includes(it.avw) && it.avwWhy, it.key);
  assert.ok(v.cutAt > m.announcedAt && v.cutAt < m.endsAt);
  assert.ok(g.calendar().items?.some?.((i) => /Antragsfrist/.test(i.title)) ?? true);
});

// ====================================================================== Spielerfirmen
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
const fday = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
async function listedFirm(g) {
  const p = await reg(g, 'Gruenderin');
  p.xp = 3000;
  g.firm.found(p, { ...FOUND, name: 'Kiesel Werke', sector: 'tech' });
  const pf = g.firm.firmOf(p.id);
  const other = await reg(g, 'Zeichner');
  fday(g, 2 * settings.game.quarterDays + 1);
  settings.game.firmIpoMinRevenue = 0;
  const sh = g.firm.stockOf(pf);
  if (sh.fund.quarters.at(-1).eps <= 0) sh.fund.quarters.at(-1).eps = 0.01;
  if (sh.fund.cr.n >= 15) sh.fund.cr.n = 8;
  g.firm.applyIpo(p, { float: 0.45, payout: 0.25 });
  const x = g.ipo.pending.find((i) => i.firm === pf.id);
  g.ipo.subscribe(other, x.id, 50);
  x.fair = x.hi * 2; g.macro.sentiment = 1;
  fday(g, x.closeDay - g.day);
  settings.game.firmIpoMinRevenue = 2;
  assert.equal(pf.status, 'listed');
  return { p, pf, s: g.stocks.get(pf.symbol) };
}

test('Spielerfirma: Gegenantrag „Entlastung verweigern“ – nur Mitgründer stimmen dagegen, Annahme kostet Glaubwürdigkeit', async () => {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-hvsf-'))) });
  Object.assign(settings.game, { firmInsideEvents: false, firmLobbyScandal: 0 });
  const { p, pf, s } = await listedFirm(g);
  const k = await reg(g, 'Kritiker');
  k.positions[pf.symbol] = { qty: Math.ceil(s.shares * 0.2), avgCost: s.last };
  g.agm.state.meetings = [];
  const m = g.agm.announce(s);
  assert.throws(() => g.agm.counter(p, { op: 'file', id: m.id, kind: 'entlastung' }), /Gründergruppe/);
  g.agm.counter(k, { op: 'file', id: m.id, kind: 'entlastung' });
  const it = m.items.find((x) => x.cmKind === 'entlastung');
  assert.ok(it.firm && it.against && it.conflict, 'Gruppe (nur Mitgründer) stimmt dagegen');
  assert.throws(() => g.agm.counter(p, { op: 'stance', id: m.id, cid: m.counter[0].id, yes: true }), /befangen/);
  for (const x of m.items) x.inst = 0.5;
  g.agm.vote(k, m.id, { [it.key]: 'yes', discharge: 'no' });
  const refused = pf.refused ?? 0;
  m.endsAt = 0;
  g.agm.tick();
  const r = m.results.find((x) => x.key === it.key);
  assert.ok(r.ok, `angenommen (${r.share} %)`);
  assert.equal(m.results.find((x) => x.key === 'discharge').ok, false);
  assert.equal(pf.refused, refused + 1, 'Entlastung verweigert (Glaubwürdigkeit sinkt in firmgov)');
});
