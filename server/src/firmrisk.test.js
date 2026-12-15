// Spielerfirmen: Risiko und Vorstandsanlässe (BALANCING 36) – Zinsaufschlag unterhalb von BBB, Kreditauflagen mit
// Vorwarnung, Bankgespräch und Insolvenz, Preisschocks mit und ohne Absicherung, Risikoabschläge in Note und Bewertung,
// wöchentliche Vorstandsanlässe ohne dominante Antwort, Stufenentscheidung in Projekten.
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
const C = await import('./firmops.js');
const R = await import('./firmrules.js');
const RK = await import('./firmrisk.js');
const AN = await import('./firmanlass.js');
const { scoreNotch } = await import('./credit.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0, firmCrisisRate: 0, firmAbroadTariff: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmrisk-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'hoch' } };
let nameNo = 0;
async function startup(g, { sector = 'materials' } = {}) {
  nameNo++;
  const p = await player(g, `Chef${nameNo}`);
  g.firm.found(p, { ...FOUND, name: `Risikowerk ${['Nord', 'Sued', 'Ost', 'West', 'Mitte', 'Hafen'][nameNo % 6]} ${nameNo}`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
const ttm = (a) => (a ?? []).slice(-4).reduce((x, y) => x + y, 0);
/** Bilanz so verschulden, dass die Auflagen brechen (Nettoschulden lev × EBITDA) */
function lever(s, lev) {
  const b = s.fund.bs;
  const e = Math.max(1, ttm(b.ebitdaQ));
  b.nd = lev * e; b.debt = b.nd + Math.max(0, b.cash);
}

test('Zinsaufschlag: unterhalb von BBB kosten Nettoschulden den Risikoaufschlag der Note', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await startup(g);
  lever(s, 2);
  s.fund.cr.n = 8;
  assert.equal(RK.spreadCost(s), 0, 'BBB: kein Aufschlag');
  s.fund.cr.n = 13;
  const fee = RK.spreadCost(s);
  assert.ok(fee > 0 && fee < s.fund.bs.nd * 0.05, `Aufschlag ${fee}`);
  const eq0 = s.fund.bs.eq;
  RK.quarter(g.firm, pf, s);
  assert.ok(s.fund.bs.eq < eq0, 'Aufschlag aus der Firmenkasse');
  assert.ok(pf.bank.interest > 0);
});

test('Kreditauflagen: Vorwarnung, Bankgespräch mit Frist, Verzicht höchstens zweimal, Kündigung, Insolvenz beim erneuten Bruch', async () => {
  const g = new Game({ store: new Store(dir()) });
  const F = g.firm;
  const { p, pf, s } = await startup(g);
  day(g, 1);
  s.fund.cr.n = 9;
  // Vorwarnung
  lever(s, RK.COV.warnLev + 0.3);
  RK.quarter(F, pf, s);
  assert.equal(RK.covenant(F, pf, s).state, 'warn');
  assert.equal(pf.bank.talk, null);
  assert.equal(pf.bank.warn, pf.reports);
  // Bruch: Bankgespräch
  lever(s, RK.COV.lev + 1);
  RK.quarter(F, pf, s);
  assert.ok(pf.bank.talk, 'Bankgespräch offen');
  const v = F.view(p).firm.risk;
  assert.deepEqual(v.talk.options.map((o) => o.id), ['tilgen', 'waiver', 'nichts']);
  // Verzicht: Gebühr, Schulden bleiben
  const eq0 = s.fund.bs.eq;
  F.view(p);
  RK.respond(F, p, { option: 'waiver' });
  assert.equal(pf.bank.talk, null);
  assert.ok(s.fund.bs.eq < eq0);
  assert.equal(pf.levers.debt, 'hoch');
  lever(s, RK.COV.lev + 1); RK.quarter(F, pf, s);
  RK.respond(F, p, { option: 'waiver' });
  lever(s, RK.COV.lev + 1); RK.quarter(F, pf, s);
  assert.throws(() => RK.respond(F, p, { option: 'waiver' }), /kein weiteres Mal/);
  // Tilgen: Verschuldungsziel eine Stufe runter
  RK.respond(F, p, { option: 'tilgen' });
  assert.equal(pf.levers.debt, 'mittel');
  // Frist verpasst: Kündigung
  lever(s, RK.COV.lev + 1); RK.quarter(F, pf, s);
  const due = pf.bank.talk.due;
  day(g, due - g.day);
  assert.equal(pf.bank.talk, null);
  assert.equal(pf.bank.called, pf.reports);
  assert.equal(pf.levers.debt, 'niedrig');
  assert.ok(RK.riskOf(F, pf, s).adj >= RK.COV.callAdj, 'Notenmalus nach der Kündigung');
  // erneuter Bruch kurz nach der Kündigung: Insolvenz
  lever(s, RK.COV.lev + 1); RK.quarter(F, pf, s);
  assert.ok(pf.bank.doom, 'Insolvenz steht fest');
  day(g, 1);
  assert.equal(pf.status, 'closed');
  assert.equal(pf.ended?.reason, 'insolvenz');
});

test('Preisschock: trifft offene Anteile, Absicherung fängt ab; offenes Risiko verschlechtert Note und Bewertung', async () => {
  const g = new Game({ store: new Store(dir()) });
  const F = g.firm;
  const a = await startup(g), b = await startup(g);
  const ra0 = RK.riskOf(F, b.pf, b.s);
  assert.ok(ra0.u > RK.RISKV.free, `offenes Risiko ${ra0.u}`);
  F.hedge(b.p, { inst: 'gas', side: 'long', frac: 1, quarters: 2 });
  F.hedge(b.p, { inst: 'strom', side: 'long', frac: 1, quarters: 2 });
  F.hedge(b.p, { inst: 'usd', side: 'short', frac: 1, quarters: 2 });
  assert.ok(RK.coverOf(b.pf, 'gas') === 1);
  const rb = RK.riskOf(F, b.pf, b.s);
  assert.ok(rb.u < ra0.u && rb.adj < ra0.adj, 'abgesichert: weniger offenes Risiko, bessere Note');
  assert.ok((b.s.fund.bs.riskAdj ?? 0) < RK.riskOf(F, a.pf, a.s).adj + 1e-9);
  // Notenaufschlag geht in die Bonität ein
  const n0 = scoreNotch(a.s);
  a.s.fund.bs.riskAdj = 2;
  assert.ok(Math.abs(scoreNotch(a.s) - n0 - 2) < 1e-9 || scoreNotch(a.s) === 20);
  a.s.fund.bs.riskAdj = 0;
  const ea = a.s.fund.bs.eq, eb = b.s.fund.bs.eq;
  RK.shock(F, 'gas', 4);
  const hitA = ea - a.s.fund.bs.eq, hitB = eb - b.s.fund.bs.eq;
  assert.ok(hitA > 0.1 * C.qE(a.s), `Schock ohne Absicherung ${hitA}`);
  assert.ok(hitB < 1, 'abgesichert: kein Treffer');
  assert.ok(b.pf.risk.last.saved > 0);
});

test('Vorstandsanlass: spätestens nach einer Woche, Frist bis zum Abend, Standardantwort, keine dominante Option', async () => {
  // keine Option ist zugleich im Mittel besser und weniger riskant als eine andere
  for (const [k, K] of Object.entries(AN.KINDS)) {
    const xs = K.options.map((o) => ({ id: o.id, ...AN.optionEV(o) }));
    for (const x of xs) for (const y of xs) {
      if (x === y) continue;
      assert.ok(!(x.ev >= y.ev && x.sd <= y.sd), `${k}: ${x.id} dominiert ${y.id}`);
    }
    assert.ok(K.options.some((o) => o.id === K.def), `${k}: Standardantwort`);
  }
  const g = new Game({ store: new Store(dir()) });
  const F = g.firm;
  const { p, pf, s } = await startup(g);
  for (let i = 0; i < AN.GAP.max + 1 && !pf.anlass?.cur; i++) day(g, 1);
  assert.ok(pf.anlass.cur, 'Anlass innerhalb einer Woche');
  const v = F.view(p).firm.anlass;
  assert.ok(v.cur.options.length >= 2 && v.cur.dueAt > 0);
  assert.ok(v.cur.options.some((o) => o.def));
  // antworten (die günstigste Option; Budget reicht in jedem Fall)
  const opt = v.cur.options.find((o) => !o.cost) ?? v.cur.options[0];
  F.view(p);
  AN.respond(F, p, { option: opt.id, over: true });
  assert.equal(pf.anlass.cur, null);
  assert.ok(pf.decisions.some((d) => d.kind === 'anlass'));
  // nächster Anlass, Frist verstreicht: Standardantwort
  AN.open(F, pf, 'kraft');
  pf.anlass.cur.dueAt = 0;
  day(g, 1);
  assert.equal(pf.anlass.log[0].auto, true);
  assert.equal(pf.anlass.log[0].choice, AN.KINDS.kraft.options.find((o) => o.id === AN.KINDS.kraft.def).label);
  // Folgen beim nächsten Bericht
  const n = pf.anlass.later.length;
  assert.ok(n >= 1);
  const r = pf.reports;
  for (let i = 0; i < 200 && pf.reports === r; i++) day(g, 1);
  assert.ok(pf.anlass.later.length < n + 2, 'fällige Folgen ausgelost');
  assert.ok(s.fund.bs.eq > 0);
});

test('Projekt: nach bestandener Stufe Befund und Wahl bis zum Abend (zügig, wie geplant, gründlich, Abbruch)', async () => {
  const g = new Game({ store: new Store(dir()) });
  const F = g.firm;
  const { p, pf, s } = await startup(g, { sector: 'tech' });
  F.project(p, { op: 'start', size: 'mittel', budget: 'normal', over: true });
  const x = pf.projects[0];
  const orig = Math.random;
  Math.random = () => 0.01;   // Stufe gelingt sicher
  try { for (let i = 0; i < 200 && !x.pick && pf.projects.includes(x); i++) day(g, 1); } finally { Math.random = orig; }
  assert.ok(x.pick, 'Stufenentscheidung offen');
  assert.ok(R.STAGE_SIGNAL[x.signal]);
  const v = F.view(p).firm.ctl.projects[0];
  assert.deepEqual(v.pick.options.map((o) => o.id), Object.keys(R.STAGE_CHOICE));
  assert.throws(() => F.project(p, { op: 'budget', id: x.id, budget: 'hoch' }), /Stufenentscheidung/);
  const pz = C.stagePOf(pf, x, x.stage, { choice: 'zuegig' }), pg = C.stagePOf(pf, x, x.stage, { choice: 'gruendlich' });
  assert.ok(pg > pz, 'gründlich ist sicherer als zügig');
  F.project(p, { op: 'stage', id: x.id, choice: 'gruendlich', over: true });
  assert.equal(x.pick, null);
  assert.equal(x.mode, 'gruendlich');
  assert.ok(x.stageEnd > g.day);
});
