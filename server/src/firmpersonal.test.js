// Paket 5 „Personal und Führung in Euro“: Gehaltsbänder nach Umsatzklasse, Antrittsgeld und Personalberater, kostenloses
// Gespräch, Vorsitz, Abfindung; Migration älterer Schlüsselpersonen ohne Sprung; Personalplan, Weiterbildung und
// Mitbestimmung (firmlabor.js); Aufsichtsrat ab der Gründung und Geschäftsordnung (firmgov.js); Hauptversammlung einmal je
// Geschäftsjahr; Computerfirmen bleiben bitgleich.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
process.env.DATA_DIR = DATA;
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const R = await import('./firmrules.js');
const C = await import('./firmops.js');
const D = await import('./firmdepth.js');
const LAB = await import('./firmlabor.js');
const G = await import('./firmgov.js');
const { setUidSource } = await import('./util.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0, firmCrisisRate: 0, firmMaxPerSeason: 50, firmMaxActive: 50 });
settings.news.enabled = false;

const dirs = [DATA];
const dir = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmp5-')); dirs.push(d); return d; };
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const qd = () => settings.game.quarterDays;
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let no = 0;
async function startup(g, sector = 'tech') {
  no++;
  const p = await player(g, `Leiterin${no}`);
  g.firm.found(p, { ...FOUND, name: `Personalwerk ${['Nord', 'Sued', 'Ost', 'West', 'Mitte', 'Hafen'][no % 6]} ${no}`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}

test('Regeln: Gehaltsband nach Umsatzklasse, Antrittsgeld höchstens ein Jahresgehalt, Personalberater 30 %, Gespräch kostenlos', () => {
  assert.equal(R.keySalary(1, 20e6), 180_000);
  assert.equal(R.keySalary(3, 20e6), 300_000);
  assert.equal(R.keySalary(1, 100e6), 300_000);
  assert.equal(R.keySalary(3, 100e6), 600_000);
  assert.equal(R.keySalary(1, 400e6), 500_000);
  assert.equal(R.keySalary(3, 400e6), 1_200_000);
  assert.equal(R.KEY_CHAIR, 0.3);
  assert.equal(R.KEY_TALK, 0);
  for (const str of [1, 2, 3]) for (const trait of [null, ...Object.keys(R.KEY_TRAITS)]) {
    const c = { str, trait, role: 'vertrieb' };
    for (const rev of [10e6, 120e6, 900e6]) {
      const sal = R.keyCandSal(c, rev);
      assert.ok(R.keyCandFee(c, rev) <= sal, 'Antrittsgeld höchstens 100 % des Jahresgehalts');
      assert.equal(R.keyCandHunter(c, rev), Math.round(0.3 * sal));
    }
  }
  // Wirkung in Euro: bei Stärke 2 trägt der Vertrieb etwa sein Gehalt, Stärke 3 mehr, Stärke 1 weniger
  const rev = 30e6, E = 800_000;
  const net = (str) => R.keyNet(R.keyLevel('vertrieb', str, rev, E), R.eurToLevel(R.keySalary(str, rev), E));
  assert.ok(net(3) > net(2) && net(2) > net(1));
  assert.ok(Math.abs(net(2)) < 0.02, `Stärke 2 etwa neutral (${net(2)})`);
  // Nebenbefund Projektgröße: „groß“ hat bei üblicher Bewertung den höchsten Erwartungswert, bei niedriger den schlechtesten
  const ev = (size, vq) => R.projectEV('std', { size, vq }).ev;
  assert.ok(ev('gross', 60) > ev('klein', 60) && ev('gross', 60) > ev('mittel', 60));
  assert.ok(ev('gross', 30) < ev('klein', 30));
});

test('Einstellen in Euro: Antrittsgeld und Personalberater aus der Kasse, Gespräch kostenlos (eines je Monat), Vorsitz, Abfindung ein halbes Jahresgehalt', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  day(g, qd() + 1);
  const d = g.firm.view(p).firm.depth;
  assert.ok(d.band?.label && d.band.lo > 0 && d.talkCost === 0 && d.talksLeft === 1);
  const c = d.cands.find((x) => x.role === 'vertrieb');
  assert.equal(c.upfront, c.fee + c.hunter);
  const eq0 = s.fund.bs.eq;
  g.firm.keyPerson(p, { op: 'talk', id: c.id });
  assert.equal(s.fund.bs.eq, eq0, 'Gespräch kostenlos');
  assert.equal(g.firm.view(p).firm.depth.talksLeft, 0);
  g.firm.keyPerson(p, { op: 'hire', id: c.id });
  const k = pf.keys[0];
  assert.equal(k.salEur, c.salYear);
  assert.equal(k.fee + k.hunter, c.upfront);
  assert.ok(Math.abs(eq0 - s.fund.bs.eq - c.upfront) <= 2, 'Antrittsgeld und Personalberater aus der Kasse');
  // Vorsitz: +30 % Gehalt über das Gewinnniveau, abgeben stellt es wieder her
  const lv0 = s.fund.consensus, ap0 = k.applied;
  g.firm.keyPerson(p, { op: 'chair', id: k.id });
  assert.ok(k.chair && s.fund.consensus < lv0 && k.applied < ap0);
  const dk = g.firm.view(p).firm.depth.keys[0];
  assert.ok(dk.chair && dk.salYear === Math.round(k.salEur * 1.3));
  g.firm.keyPerson(p, { op: 'chair', id: k.id });
  assert.ok(!k.chair, "Vorsitz abgegeben");
  assert.ok(Math.abs(s.fund.consensus / lv0 - 1) < 1e-9, `Gewinnniveau ${s.fund.consensus} gegen ${lv0}`);
  assert.ok(Math.abs(k.applied - ap0) < 1.5e-6, `applied ${k.applied} gegen ${ap0}`);
  // Abfindung: ein halbes Jahresgehalt
  const eq1 = s.fund.bs.eq;
  g.firm.keyPerson(p, { op: 'fire', id: k.id });
  assert.ok(Math.abs(eq1 - s.fund.bs.eq - 0.5 * k.salEur) <= 2, 'Abfindung');
  assert.equal(pf.keys.length, 0);
});

test('Migration: ältere Schlüsselpersonen bekommen ein Euro-Gehalt, Gewinnniveau und Kasse bleiben unverändert', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  day(g, qd() + 1);
  // Spielstand vor Paket 5: Gehalt als Anteil am Gewinnniveau, ohne Euro-Betrag
  pf.keys = [{ id: 'alt1', role: 'finanzen', name: 'Ilka Morwerth', past: 'aus einem Konzern', str: 2, trait: null, loyB: 0, sal: 0.008, applied: 0.0059, fee: 50_000, loyal: 60, day: g.day - 5, raises: 0, raiseDay: null, paidSal: 0, paidSince: g.day - 5, from: null, poach: null, cv: null }];
  const lv0 = s.fund.consensus, eq0 = s.fund.bs.eq;
  const v = g.firm.view(p).firm.depth;
  const k = pf.keys[0];
  const rev = C.revenueOf(s).year;
  assert.equal(k.salEur, R.keySalary(2, rev), 'Jahresgehalt aus dem Band');
  assert.equal(k.applied, 0.0059, 'verbuchte Wirkung unverändert');
  assert.equal(s.fund.consensus, lv0, 'kein Sprung im Gewinnniveau');
  assert.equal(s.fund.bs.eq, eq0, 'keine Buchung');
  assert.equal(k.migr, 5);
  assert.equal(v.keys[0].salary, Math.round(k.salEur / 4));
  // zweiter Aufruf ändert nichts mehr
  const snap = JSON.stringify(pf.keys);
  g.firm.view(p);
  assert.equal(JSON.stringify(pf.keys), snap);
});

test('Personalplan und Weiterbildung: Abbau mit Abfindung, Lohnwirkung, einmal je Quartal; Weiterbildung als laufender Posten', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g, 'industry');
  day(g, qd() + 1);
  const h = g.firm.view(p).firm.plus.hr;
  assert.ok(h && h.plan === 'bedarf' && h.N > 0);
  const sl = h.plans.find((x) => x.id === 'schlank');
  assert.ok(sl.heads < 0 && sl.once > 0 && sl.wageQ < 0);
  const lv0 = s.fund.consensus, eq0 = s.fund.bs.eq;
  g.firm.view(p);
  LAB.hrAct(g.firm, p, { op: 'plan', plan: 'schlank', over: true });
  assert.equal(pf.hr.plan, 'schlank');
  assert.ok(s.fund.consensus > lv0, 'weniger Lohn hebt das Gewinnniveau');
  assert.ok(eq0 - s.fund.bs.eq >= sl.once - 2, 'Abfindungen aus der Kasse');
  assert.throws(() => LAB.hrAct(g.firm, p, { op: 'plan', plan: 'puffer' }), /einmal je Quartal/);
  LAB.hrAct(g.firm, p, { op: 'train', train: 'stark' });
  assert.equal(pf.hr.train, 'stark');
  assert.ok(C.stagePOf(pf, { kind: 'std', stage: 0, budget: 'normal', size: 'mittel' }) > R.stageP('std', 0, { mood: pf.staff.mood, bonus: R.keyBonus(pf) }), 'Weiterbildung verbessert Projektchancen');
  assert.ok(LAB.hrMood(g.firm, pf) === R.HR_PLAN.schlank.mood + R.HR_TRAIN.stark.mood);
  const paid0 = pf.hr.trainPaid ?? 0;
  day(g, qd());
  assert.ok(pf.hr.trainPaid > paid0, 'Weiterbildung im Quartal bezahlt');
  // Mitbestimmung nach Beschäftigten
  assert.equal(R.mbOf(499).emp, 0);
  assert.equal(R.mbOf(500).emp, 1);
  assert.equal(R.mbOf(2000).emp, 3);
  assert.equal(R.mbOf(2000).seats, 6);
});

test('Aufsichtsrat ab der Gründung: drei Mitglieder der Firma mit Vergütung, Sitze der Belegschaft ab 500 und 2.000 Beschäftigten', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  day(g, 1);
  const a = g.firm.view(p).firm.ar;
  assert.ok(a && pf.ar && !pf.ar.migr, 'neue Firma: Vergütung ab der Gründung');
  assert.equal(a.rows.length, 3);
  assert.ok(a.rows.every((r) => !r.human && r.side === 'anteil' && r.pay > 0));
  assert.equal(a.rows.filter((r) => r.chair).length, 1);
  assert.equal(a.eurYear, a.rows.reduce((t, r) => t + r.pay, 0));
  // gleiche Namen bei jedem Aufruf (fest je Firma)
  assert.deepEqual(g.firm.view(p).firm.ar.rows.map((r) => r.name), a.rows.map((r) => r.name));
  s.employees = 800;
  const b = G.arSeats(g.firm, pf, s);
  assert.equal(b.rows.length, 3);
  assert.equal(b.rows.filter((r) => r.side === 'arbeit').length, 1);
  s.employees = 2500;
  assert.equal(G.arSeats(g.firm, pf, s).rows.filter((r) => r.side === 'arbeit').length, 3);
  assert.equal(G.arSeats(g.firm, pf, s).rows.length, 6);
});

test('Geschäftsordnung: verpasste Krisenfrist nach Vorgabe, zählt nicht in der Quartalsnote; ohne Vorgabe wie bisher', async () => {
  const g = new Game({ store: new Store(dir()) });
  const one = async (go) => {
    const { p, pf } = await startup(g);
    day(g, 2);
    if (go) g.firm.goSet(p, { cat: 'krise', style: 'ausgewogen' });
    C.openCrisis(g.firm, pf, 'rueckruf');
    day(g, (pf.crisis?.due ?? g.day) - g.day + 1);
    assert.equal(pf.crisis, null);
    return pf;
  };
  const a = await one(true);
  assert.equal(a.crises[0].go, true);
  assert.equal(a.crises[0].choice, R.CRISES.rueckruf.options[1].label, 'mittlere Antwort');
  assert.ok(a.goLog?.length);
  const b = await one(false);
  assert.ok(!b.crises[0].go);
  assert.equal(b.crises[0].choice, R.CRISES.rueckruf.options.find((o) => o.worst).label);
  day(g, qd() + 2);
  const reasons = (pf) => (pf.grades ?? []).flatMap((x) => x.reasons.map((r) => r.t));
  assert.ok(!reasons(a).includes('Krisenfrist verpasst'), 'mit Geschäftsordnung nicht verpasst');
  assert.ok(reasons(b).includes('Krisenfrist verpasst'), 'ohne Geschäftsordnung verpasst');
  assert.throws(() => g.firm.goSet(g.players.get(a.owner), { cat: 'krise', style: 'tollkuehn' }), /Unbekannte Vorgabe/);
});

test('Hauptversammlung einmal je Geschäftsjahr (Einstellung), sonst wie bisher je Saison', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await startup(g);
  day(g, 2);
  pf.status = 'listed';   // nur für agmReady (keine Notierung nötig)
  try {
    pf.agmFy = Math.floor((pf.reports ?? 0) / 4);
    assert.equal(g.firm.agmReady(s), false, 'in diesem Geschäftsjahr schon getagt');
    settings.game.firmAgmYearly = false;
    pf.agmDue = g.day; pf.agmDueSeason = g.season.n;
    assert.equal(g.firm.agmReady(s), true, 'ohne Einstellung: je Saison');
    settings.game.firmAgmYearly = true;
    pf.reports += 4;
    assert.equal(g.firm.agmReady(s), true, 'neues Geschäftsjahr');
  } finally { pf.status = 'startup'; settings.game.firmAgmYearly = true; }
});

test('Computerfirmen bitgleich: Paket 5 an oder aus ändert keine Computerfirma', async () => {
  const realNow = Date.now, realRnd = Math.random;
  const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const run = async (on) => {
    Math.random = rng(77);
    let t = Date.UTC(2026, 0, 5, 6, 0, 0);
    Date.now = () => t;
    let u = 0;
    setUidSource((n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (u++ * 37 + 11) & 255; return b; });
    Object.assign(settings.game, { firmPersonal: on, firmBoardNpc: on, firmGo: on, firmAgmYearly: on });
    try {
      const g = new Game({ store: new Store(dir()) });
      const { p, pf } = await startup(g, 'industry');
      const tick = (n) => { for (let i = 0; i < n; i++) { t += 60_000; g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
      tick(qd() + 1);
      if (on) { g.firm.goSet(p, { cat: 'krise', style: 'mutig' }); LAB.hrAct(g.firm, p, { op: 'train', train: 'basis' }); }
      C.openCrisis(g.firm, pf, 'datenleck');
      tick(2 * qd());
      const out = {};
      for (const s of g.stocks.values()) if (!s.firm) out[s.symbol] = JSON.stringify({ last: s.last, fv: s.fv ?? null, fund: s.fund ?? null });
      return out;
    } finally {
      setUidSource(null); Date.now = realNow; Math.random = realRnd;
      Object.assign(settings.game, { firmPersonal: true, firmBoardNpc: true, firmGo: true, firmAgmYearly: true });
    }
  };
  const A = await run(false), B = await run(true);
  assert.ok(Object.keys(A).length > 10);
  for (const k of Object.keys(A)) assert.equal(B[k], A[k], `${k} weicht ab`);
});
