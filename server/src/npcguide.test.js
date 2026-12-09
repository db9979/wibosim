// Branchenwettbewerb, Jahresprognose mit Glaubwürdigkeit des Vorstands und Investorentag der Computerfirmen (npcguide.js):
// Gegenwirkung bei den Wettbewerbern (nach Börsenwert, begrenzt), Prognose ohne Wirkung auf Gewinn und Konsens,
// Kursreaktion nach Glaubwürdigkeit, Färbung nach Stil, Jahresbilanz bereinigt um den Markt, Investorentag mit Prüfung,
// Mitteilungen, Ansichten, Kalender, kein Math.random, Speichern und Laden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-npcguide-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const Gd = await import('./npcguide.js');
const F = await import('./firmpress.js');

Object.assign(settings.game, { dayMs: 20_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0 });
settings.news.enabled = false;
const DEF = { npcGuide: true, npcPeers: true, npcInvDay: true, npcPeerShare: 0.3, npcGuideReact: 0.2, npcGuideBias: 1 };

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-npcg-'))) {
  Object.assign(settings.game, DEF);
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, clock, dir };
}
const npc = (g) => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.firm && !s.delisted && s.fund);
const cap = (s) => s.last * s.shares;
const polLog = (s, key) => (s.fund.policy ?? []).filter((p) => p.bill === key).reduce((a, p) => a + p.log, 0);
/** Math.random während fn mitzählen */
function noRandom(fn) {
  const orig = Math.random;
  let n = 0;
  Math.random = () => { n++; return orig(); };
  try { fn(); } finally { Math.random = orig; }
  return n;
}
/** Sektor mit mindestens drei Computerfirmen */
function sectorWithPeers(g) {
  const by = {};
  for (const s of npc(g)) (by[s.sector] ??= []).push(s);
  return Object.values(by).find((l) => l.length >= 3);
}

test('Wettbewerb: Erfolg belastet die Wettbewerber, nach Börsenwert verteilt und begrenzt; Rückschlag hilft; abschaltbar', () => {
  const { g } = setup();
  const L = sectorWithPeers(g);
  assert.ok(L, 'Branche mit Wettbewerbern');
  // eine Firma, deren Wirkung weder zu klein noch gekappt ist
  const capOf = (x) => g.npcGuide.peersOf(x).reduce((a, y) => a + cap(y), 0);
  const s = L.find((x) => { const e = (0.3 * 0.03 * cap(x)) / capOf(x); return e >= 5e-4 && e <= 0.011; }) ?? L[0];
  const peers = g.npcGuide.peersOf(s);
  assert.ok(peers.length >= 2 && peers.every((x) => x.sector === s.sector && x !== s));
  const news = [];
  const add = g.addNews.bind(g);
  g.addNews = (n, a) => { news.push(n); return add(n, a); };
  const fv0 = new Map(peers.map((x) => [x.symbol, g.econ.valueOf(x, g.econ.ctx())]));
  let out;
  assert.equal(noRandom(() => { out = g.npcGuide.peers(s, 0.03, { label: 'Großauftrag' }); }), 0, 'kein Math.random');
  assert.ok(out?.length === peers.length);
  const e = out[0].eff;
  assert.ok(e < 0, 'umgekehrtes Vorzeichen');
  const sumCap = peers.reduce((a, x) => a + cap(x), 0);
  // Summe der Wertänderungen der Wettbewerber = −Anteil × Wertänderung bei der Firma (ohne Kappung)
  assert.ok(Math.abs(e * sumCap + 0.3 * 0.03 * cap(s)) / (0.3 * 0.03 * cap(s)) < 0.02, `nach Börsenwert: ${e}`);
  for (const x of peers) {
    assert.ok(Math.abs(polLog(x, `wettbewerb:${s.name}`) - Math.log(1 + e)) < 1e-9, 'Gewinnwirkung als wettbewerb:…');
    const v1 = g.econ.valueOf(x, g.econ.ctx());
    assert.ok(v1 < fv0.get(x.symbol), 'innerer Wert sinkt');
  }
  const n = news.find((x) => x.id.startsWith('peer-'));
  if (Math.abs(e) >= 0.001) assert.match(n?.title ?? '', /^Konkurrenz unter Druck: Großauftrag bei /);
  // Ursache in der Liste der Kursbewegungen
  const items = g.causes.state.bySym[peers[0].symbol]?.at(-1)?.items ?? {};
  assert.ok(Object.keys(items).some((k) => k.startsWith('Konkurrenz: Großauftrag bei')), 'Ursache „Konkurrenz: …“');
  // die größte Firma: Wirkung je Wettbewerber begrenzt (60 % der eigenen, höchstens 1,2 %)
  const big = L.sort((a, b) => cap(b) - cap(a))[0];
  const o2 = g.npcGuide.peers(big, -0.035, { label: 'Panne' });
  assert.ok(o2[0].eff > 0 && o2[0].eff <= Math.min(0.6 * 0.035, 0.012) + 1e-9, `Rückschlag hilft, begrenzt: ${o2[0].eff}`);
  settings.game.npcPeers = false;
  assert.equal(g.npcGuide.peers(s, 0.03, { label: 'x' }), null);
  settings.game.npcPeers = true;
  settings.game.npcPeerShare = 0;
  assert.equal(g.npcGuide.peers(s, 0.03, { label: 'x' }), null);
  Object.assign(settings.game, DEF);
});

test('Wettbewerb: Produktereignisse lösen die Gegenwirkung aus', () => {
  const { g } = setup();
  const L = sectorWithPeers(g);
  const s = L[0];
  const p = L.find((x) => x !== s);
  g.npcProd.spawn(s, { kind: 'win', key: 'test-win' });
  assert.ok(polLog(p, `wettbewerb:${s.name}`) < 0, 'Großauftrag belastet den Wettbewerber');
  const x = g.npcProd.spawn(L[1], { kind: 'launch', key: 'test-launch' });
  g.npcProd.resolve(x, false);
  assert.ok(polLog(s, `wettbewerb:${L[1].name}`) > 0, 'Fehlschlag hilft dem Wettbewerber');
});

test('Jahresprognose: angelegt für alle; Anhebung und Senkung ändern weder Gewinn noch Konsens; Reaktion nach Glaubwürdigkeit', () => {
  const { g } = setup();
  const L = npc(g);
  for (const s of L) {
    const v = g.npcGuide.view(s);
    assert.ok(v?.guidance && v.guidance.lo < v.guidance.hi, `${s.symbol}: Spanne`);
    assert.ok(Number.isFinite(v.cred.score) && v.cred.score >= 0 && v.cred.score <= 100);
    assert.ok(Number.isFinite(v.investorDay.next) && v.investorDay.next > g.day, 'Investorentag geplant');
  }
  const s = L.find((x) => x.fund.consensus > 0.2);
  const f = s.fund;
  const rel = [];
  const rl = g.firmPress.release.bind(g.firmPress);
  g.firmPress.release = (st, o) => { rel.push(o); return rl(st, o); };
  // Anhebung: die Erwartung steigt deutlich (z. B. durch eine Konsensänderung)
  f.consensus *= 1.25;
  const cons = f.consensus, q = JSON.stringify(f.quarters), pol = JSON.stringify(f.policy);
  const v0 = g.econ.valueOf(s, g.econ.ctx());
  assert.equal(noRandom(() => g.npcGuide.onEarnings(s, { quarter: f.quarters.at(-1) })), 0, 'kein Math.random');
  assert.equal(f.gd.st, 'angehoben');
  assert.equal(f.consensus, cons, 'Konsens unverändert');
  assert.equal(JSON.stringify(f.quarters), q, 'Zahlen unverändert');
  assert.equal(JSON.stringify(f.policy), pol, 'keine Gewinnwirkung');
  assert.ok(f.gdLog > 0 && f.gdLog <= 0.03 + 1e-9, `vorübergehende Reaktion ${f.gdLog}`);
  assert.ok(g.econ.valueOf(s, g.econ.ctx()) > v0);
  assert.equal(rel.at(-1).kind, 'guidance');
  assert.equal(rel.at(-1).level, 'pm');
  assert.equal(rel.at(-1).facts.change, 'angehoben');
  // Senkung: Ad-hoc, Glaubwürdigkeit sinkt
  const sc0 = f.cred.score;
  f.gdLog = 0;
  f.consensus *= 0.7;
  g.npcGuide.onEarnings(s, { quarter: f.quarters.at(-1) });
  assert.equal(f.gd.st, 'gesenkt');
  assert.ok(f.cred.score < sc0, 'Glaubwürdigkeit sinkt');
  assert.equal(rel.at(-1).level, 'adhoc');
  assert.ok(rel.at(-1).facts.expChangePct < 0);
  assert.ok(f.gdLog < 0);
  // geringe Glaubwürdigkeit → stärkere Reaktion auf dieselbe Änderung
  const react = (score) => {
    f.gdLog = 0; f.cred.score = score;
    const [lo, hi] = [f.gd.lo, f.gd.hi];
    f.consensus *= 0.9;
    g.npcGuide.onEarnings(s, { quarter: f.quarters.at(-1) });
    const r = f.gdLog;
    f.consensus /= 0.9; f.gd.lo = lo; f.gd.hi = hi;
    return r;
  };
  const low = react(15), high = react(95);
  assert.ok(Math.abs(low) > Math.abs(high) * 1.5, `gering ${low} vs. hoch ${high}`);
  assert.ok(Gd.reactMult(10) > 1.5 && Gd.reactMult(100) <= 0.6 + 1e-9);
  // bestätigt: Erwartung in der Spanne
  f.gdLog = 0;
  const mid = (f.gd.lo + f.gd.hi) / 2;
  const n0 = g.npcGuide.stats.bestaetigt;
  const E = g.npcGuide.expYear(s);
  f.consensus *= (mid - E.rep) / Math.max(1e-6, E.exp - E.rep) / (1 + (Gd.STYLE_BIAS[s.strat?.ceo?.style] ?? 0) * E.rem / 4);
  g.npcGuide.onEarnings(s, { quarter: f.quarters.at(-1) });
  assert.ok(g.npcGuide.stats.bestaetigt >= n0, 'bestätigt oder knapp angepasst');
  // die Reaktion klingt ab
  f.gdLog = 0.015;
  for (let i = 0; i < 20; i++) g.npcGuide.newDay();
  assert.ok(!f.gdLog || f.gdLog < 0.006, `abgeklungen: ${f.gdLog}`);
});

test('Jahresprognose: Macher zuversichtlicher als Kostenwächter; neuer Vorstand beginnt bei 50', () => {
  const { g } = setup();
  const s = npc(g).find((x) => x.strat?.ceo && x.fund.consensus > 0.2);
  const f = s.fund;
  const E = g.npcGuide.expYear(s);
  const mid = (style) => {
    s.strat.ceo.style = style;
    delete f.gd;
    g.npcGuide.ensure(s);
    return (f.gd.lo + f.gd.hi) / 2 / E.exp;
  };
  const m = mid('macher'), c = mid('controller');
  assert.ok(m > c + 0.04 * (E.rem / 4), `Macher ${m} vs. Kostenwächter ${c}`);
  // Vorstandswechsel: neue Glaubwürdigkeit 50, die alte bleibt als prev
  f.cred.score = 88;
  g.npcStrat.ceoChange(s, 'Test', { force: true });
  const cr = g.npcGuide.credOf(s);
  assert.equal(cr.score, 50);
  assert.equal(cr.prev.score, 88);
  // der neue Vorstand übernimmt die Prognose bei den nächsten Zahlen ohne Wirkung auf seine Glaubwürdigkeit
  f.consensus *= 0.8;
  g.npcGuide.onEarnings(s, { quarter: f.quarters.at(-1) });
  assert.equal(f.gd.ceo, cr.ceo);
  assert.equal(f.cred.score, 50);
  assert.equal(f.gd.lo0, f.gd.lo, 'die Prognose des neuen Vorstands gilt als seine erste');
});

test('Jahresbilanz im Spielverlauf: Geschäftsjahre werden nach der Berichtssaison bereinigt um den Markt bewertet', () => {
  const ctx = setup();
  const { g, clock } = ctx;
  const d0 = g.day;
  while (g.day < d0 + Math.round(settings.game.daysPerYear * 1.6)) { clock.t += 1000; g.tick(); }
  const rnd = g.npcGuide.stats;
  assert.ok(rnd.neu >= npc(g).length * 0.8, `neue Jahresprognosen ${rnd.neu}`);
  assert.ok(rnd.jahrOk + rnd.jahrVerfehlt >= npc(g).length * 0.5, `bewertete Jahre ${rnd.jahrOk}/${rnd.jahrVerfehlt}`);
  assert.ok(rnd.bestaetigt + rnd.angehoben + rnd.gesenkt > 0);
  assert.ok(g.npcGuide.mkt && g.npcGuide.mkt.m >= 0.85 && g.npcGuide.mkt.m <= 1.15, 'Marktbereinigung');
  assert.equal(g.npcGuide.pend.length, 0, 'keine offenen Jahre nach der Berichtssaison');
  const withLast = npc(g).filter((s) => s.fund.gdLast);
  assert.ok(withLast.length > 0);
  const v = g.npcGuide.view(withLast[0]);
  assert.ok(v.lastYear && typeof v.lastYear.ok === 'boolean' && Number.isFinite(v.lastYear.market));
  // Investorentage gestaffelt über das Jahr, jede Firma höchstens zweimal in 1,6 Jahren
  assert.ok(rnd.invday >= npc(g).length * 0.8, `Investorentage ${rnd.invday}`);
  assert.ok(g.npcGuide.mk.idx.length > 4, 'Gewinnindex des Markts');
  // Diagnose
  const d = g.npcGuide.diag();
  assert.ok(d.an.prognose && d.aktien > 0 && d.glaubwuerdigkeit);
});

test('Investorentag: Ziele aus Strategie und Stil, Prüfung ein Jahr später, Glaubwürdigkeit, Mitteilung, Kalender', () => {
  const { g } = setup();
  const s = npc(g).find((x) => x.strat?.ceo && x.fund.bs && !x.fund.bs.bank && x.fund.quarters.length >= 4);
  const f = s.fund;
  s.strat.ceo.style = 'macher';
  const tM = g.npcGuide.targets(s);
  s.strat.ceo.style = 'controller';
  const tC = g.npcGuide.targets(s);
  assert.ok(tM.growth > tC.growth, 'Macher verspricht mehr Wachstum');
  assert.ok(tM.lev >= tC.lev, 'und nimmt mehr Schulden in Kauf');
  const rel = [];
  const rl = g.firmPress.release.bind(g.firmPress);
  g.firmPress.release = (st, o) => { rel.push(o); return rl(st, o); };
  assert.equal(noRandom(() => g.npcGuide.investorDay(s)), 0, 'kein Math.random');
  assert.ok(f.inv.t && f.inv.day === g.day && f.inv.next > g.day);
  assert.equal(rel.at(-1).kind, 'investorday');
  assert.ok(Number.isFinite(rel.at(-1).facts.growthTargetPct));
  // ein Jahr später: Ziel klar verfehlt (Gewinn halbiert) → Glaubwürdigkeit sinkt
  f.inv.day -= settings.game.daysPerYear;
  f.inv.base = f.inv.base * 2;
  const sc0 = g.npcGuide.credOf(s).score;
  g.npcGuide.investorDay(s);
  const res = f.inv.res;
  assert.ok(res && res.n >= 2 && res.items.some((x) => x.k === 'growth' && !x.ok), 'Wachstumsziel verfehlt');
  assert.equal(res.ok, false);
  assert.ok(f.cred.score < sc0, 'Glaubwürdigkeit sinkt');
  assert.match(rel.at(-1).facts.prevResult ?? '', /^\d von \d erreicht$/);
  const v = g.npcGuide.view(s);
  assert.ok(v.investorDay.result.items.length === res.n);
  // Kalender: Investorentage im nächsten Quartal
  f.inv.next = g.day + 2;
  const items = g.npcGuide.calendarItems((d) => d);
  assert.ok(items.some((x) => x.symbol === s.symbol && x.title.startsWith('Investorentag')));
});

test('Mitteilungen: Vorlagen für Prognose und Investorentag bestehen die eigene Prüfung', () => {
  const { g } = setup();
  const s = npc(g)[0];
  const FACTS = {
    guidance: [{ change: 'gesenkt', fiscalYear: 3, guideLo: 3.95, guideHi: 4.15, oldLo: 4.2, oldHi: 4.6, expChangePct: -8.2 },
      { change: 'angehoben', fiscalYear: 3, guideLo: 4.4, guideHi: 4.8, oldLo: 4.2, oldHi: 4.6, expChangePct: 4.5 }, { change: 'neu', fiscalYear: 4, guideLo: 1.05, guideHi: 1.17 }],
    investorday: [{ growthTargetPct: 6.5, payoutTargetPct: 40, levTarget: 2.1, prevResult: '2 von 3 erreicht' }, { growthTargetPct: 3 }],
  };
  for (const [kind, list] of Object.entries(FACTS)) {
    for (const facts of list) {
      for (const level of ['adhoc', 'pm']) {
        for (const [phase, style] of [['niedergang', 'patriarch'], ['wachstum', 'macher'], [null, null]]) {
          const ceo = style ? { name: 'Lena Morgenstern', style } : null;
          const ctx = { kind, level, name: s.name, symbol: s.symbol, sector: s.sector, facts, ceo, tone: F.toneOf({ level, phase, style }), seed: 'x' };
          const tpl = F.template(ctx);
          const label = `${kind}/${facts.change ?? ''}/${level}/${phase}`;
          assert.ok(tpl.title.includes(s.name), label);
          const text = tpl.paras.join('\n\n');
          const rec = { id: 'fp-t', sym: s.symbol, name: s.name, kind, lvl: level, tone: ctx.tone, title: tpl.title, paras: tpl.paras };
          const r = g.firmPress.request(rec, ctx, { phase });
          assert.equal(r.o.validate(text, (x) => assert.fail(`${label}: ${x} – ${text}`)), text);
          if (facts.guideLo) assert.ok(text.includes('€'), `${label}: Spanne genannt`);
        }
      }
    }
  }
  assert.equal(F.polarityOf('guidance', { change: 'gesenkt' }), -1);
  assert.equal(F.polarityOf('guidance', { change: 'angehoben' }), 1);
  assert.match(F.template({ kind: 'guidance', level: 'pm', name: s.name, symbol: s.symbol, sector: s.sector, facts: FACTS.guidance[0], ceo: null, tone: 'euphemistisch' }).title, /passt die Jahresprognose an/);
});

test('Split: Prognose bleibt je Aktie richtig; Speichern und Laden erhält Prognose, Glaubwürdigkeit und Modulzustand', () => {
  const ctx = setup();
  const { g, dir } = ctx;
  const s = npc(g)[0];
  const v0 = g.npcGuide.view(s).guidance;
  s.splitF = (s.splitF ?? 1) * 2;
  const v1 = g.npcGuide.view(s).guidance;
  assert.ok(Math.abs(v1.lo - v0.lo / 2) <= 0.01 && Math.abs(v1.hi - v0.hi / 2) <= 0.01);
  s.splitF /= 2;
  s.fund.cred.score = 33;
  g.npcGuide.pend.push({ sym: s.symbol, y: 99, day: g.day });
  g.npcGuide.stats.peer = 7;
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  const s2 = g2.stocks.get(s.symbol);
  assert.equal(s2.fund.cred.score, 33);
  assert.deepEqual(s2.fund.gd, s.fund.gd);
  assert.equal(g2.npcGuide.stats.peer, 7);
  assert.equal(g2.npcGuide.salt, g.npcGuide.salt);
  assert.ok(g2.npcGuide.pend.some((x) => x.y === 99));
  // Stockansicht und Porträt tragen die Sicht
  assert.ok(g2.company(s.symbol)?.guidance?.guidance, 'Aktienansicht');
  s2.fund.inv.next = g2.day + 1;
  assert.ok(g2.calendar().items.some((x) => x.symbol === s.symbol && x.title.startsWith('Investorentag')), 'Kalender');
});

test('Abgeschaltet: keine Prognosen, Investorentage oder Kurswirkung', () => {
  Object.assign(settings.game, { npcGuide: false, npcInvDay: false, npcPeers: false });
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-npcg-'))), now: () => clock.t });
  try {
    for (const s of npc(g)) { assert.equal(s.fund.gd, undefined); assert.equal(s.fund.inv, undefined); }
    const s = npc(g)[0];
    g.npcGuide.onEarnings(s, { quarter: s.fund.quarters.at(-1) });
    assert.equal(s.fund.gd, undefined);
    assert.equal(g.npcGuide.view(s), null);
    assert.deepEqual(g.npcGuide.calendarItems((d) => d), []);
  } finally { Object.assign(settings.game, DEF); }
});
