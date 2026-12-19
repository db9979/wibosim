// Lieferkette der Spielerfirmen, Stufe 1 Einkauf (firmsc.js, scrules.js, scindex.js) – docs/LIEFERKETTE.md Abschnitte 4
// und 11: Migration ohne Sprung (kein Niveau-, kein Kassensprung), Anteile und Bestand im Rahmen, fester Zufall ohne
// Math.random, Standardverträge ohne Krisen- und Risikoänderung, Spieler-Aktionen mit Prüfungen, Störungen mit Frist
// und Autopilot, Abweichung gedeckelt, Schwankungsbudget, Ansichten, Stufe 0 unverändert, Balance (kurze Simulation).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings, SCHEMA } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const C = await import('./firmops.js');
const D = await import('./firmdepth.js');
const SC = await import('./firmsc.js');
const SR = await import('./scrules.js');
const { openRisk } = await import('./firmrisk.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmsc1-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen robuste Antriebsteile für Landmaschinen in Wiborien.', capital: 25_000, levers: { price: 'masse', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let no = 0;
const NAMES = ['Birkfeld', 'Dornau', 'Eschental', 'Fohlenweg', 'Grauwacke', 'Holderbach', 'Immengrund', 'Kalmus', 'Lindau', 'Mergel'];
async function startup(g, { sector = 'industry' } = {}) {
  const n = NAMES[no++ % NAMES.length];
  const p = await player(g, `Einkauf${n}${no}`);
  g.firm.found(p, { ...FOUND, name: `${n} Werke`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
/** Stufe 1 an (mit Preisen) für die Dauer von fn */
async function withStage1(fn, extra = {}) {
  const keep = { firmScStage: settings.game.firmScStage, firmScPrices: settings.game.firmScPrices, ...Object.fromEntries(Object.keys(extra).map((k) => [k, settings.game[k]])) };
  Object.assign(settings.game, { firmScStage: 1, firmScPrices: true, ...extra });
  try { return await fn(); } finally { Object.assign(settings.game, keep); }
}
function noRandom(fn) {
  const r = Math.random;
  Math.random = () => { throw new Error('Math.random in der Lieferkette'); };
  try { return fn(); } finally { Math.random = r; }
}
/** Firma mit zwei Produkten, Einkauf noch nicht angelegt */
async function firmWithProducts(g, sector = 'industry') {
  const f = await startup(g, { sector });
  day(g, settings.game.quarterDays + 1);
  C.ensure(f.pf); D.ensure(f.pf, g.firm);
  D.launch(g.firm, f.pf, f.s, { name: 'Pressenwerk', kind: 'std', size: 'mittel' }, 0.06);
  D.launch(g.firm, f.pf, f.s, { name: 'Greiferarm', kind: 'std', size: 'klein' }, 0.03);
  return f;
}

test('Einstellungen: Gruppe „Spielerfirmen: Lieferkette“, Stufe 0 im Testbetrieb, Werte im Rahmen', () => {
  for (const k of ['firmScBuyCapE', 'firmScFrameFee', 'firmScFailP', 'firmScInsolvP', 'firmScPartialK', 'firmScDefectK', 'firmScNpcSupP', 'firmScHoldK', 'firmScSpotPrem', 'firmScCrisisCover', 'firmScVarShare']) {
    assert.ok(SCHEMA.game[k], `Einstellung ${k}`);
    assert.equal(SCHEMA.game[k][1].group, 'Spielerfirmen: Lieferkette');
  }
  assert.equal(settings.game.firmScStage, 0, 'Testbetrieb: Stufe 0 als Vorgabe, damit ältere Tests bitgleich bleiben');
  // Planquoten fest (Abschnitt „Entscheidungen“): je Schleife vorhanden, klein und positiv
  for (const k of ['voll', 'teilweise', 'lizenz', 'netz', 'eigen']) assert.ok(SR.PLAN_L[k] > 0 && SR.PLAN_L[k] < 0.01, `PLAN_L ${k}`);
});

test('Migration ohne Sprung: Einkauf anlegen ändert weder Gewinnniveau noch Kasse; Anteile, Bestand und Standard', async () => {
  await withStage1(async () => {
    const g = new Game({ store: new Store(dir()) });
    const { pf, s } = await firmWithProducts(g, 'industry');
    const cons = s.fund.consensus, cash = JSON.stringify([pf.cash, s.fund.cash, pf.books ?? null]);
    const risk0 = openRisk(g.firm, pf, s);
    const x = noRandom(() => SC.ensureSup(g.firm, pf, s));
    assert.equal(s.fund.consensus, cons, 'Gewinnniveau unverändert');
    assert.equal(JSON.stringify([pf.cash, s.fund.cash, pf.books ?? null]), cash, 'Kasse unverändert');
    assert.equal(x.v, SC.SC_V);
    assert.ok(x.sup.length >= SR.SUP_N[0] && x.sup.length <= SR.SUP_N[1]);
    for (const i of Object.keys(x.plan.need).filter((k) => x.plan.need[k] > 0)) {
      const sum = x.sup.reduce((a, y) => a + (y.ins[i] ?? 0), 0);
      assert.ok(Math.abs(sum - 1) < 1e-6, `Anteile ${i} = 1`);
      assert.ok(x.stock[i].days <= x.stock[i].tgt + 1e-9);
    }
    // Standardverträge: keine Änderung am offenen Preisrisiko und an der Krise „Lieferengpass“
    assert.equal(x.risk.d, 0);
    assert.deepEqual(openRisk(g.firm, pf, s), risk0);
    assert.equal(SC.crisisInfo(g.firm, pf).factor, 1);
    // zweiter Aufruf legt nichts neu an
    const json = JSON.stringify(x.sup);
    SC.ensureSup(g.firm, pf, s);
    assert.equal(JSON.stringify(pf.sc.sup), json);
  });
});

test('Fester Zufall: gleiche Firma ergibt dieselben Lieferanten und denselben Verlauf, kein Math.random', async () => {
  await withStage1(async () => {
    const g = new Game({ store: new Store(dir()) });
    const { pf, s } = await firmWithProducts(g, 'auto');
    const a = structuredClone(pf), b = structuredClone(pf);
    const sa = { ...s, fund: structuredClone(s.fund) }, sb = { ...s, fund: structuredClone(s.fund) };
    noRandom(() => {
      SC.ensureSup(g.firm, a, sa); SC.ensureSup(g.firm, b, sb);
      for (let i = 0; i < 40; i++) { SC.buyDay(g.firm, a, sa); SC.buyDay(g.firm, b, sb); }
    });
    assert.equal(JSON.stringify(a.sc.sup), JSON.stringify(b.sc.sup));
    assert.equal(JSON.stringify(a.sc.buy), JSON.stringify(b.sc.buy));
  });
});

test('Spieler-Aktionen: Bestand, Vertrag, Zweitlieferant und Wechsel mit Prüfungen', async () => {
  await withStage1(async () => {
    const g = new Game({ store: new Store(dir()) });
    const { p, pf, s } = await firmWithProducts(g, 'industry');
    const x = SC.ensureSup(g.firm, pf, s);
    const i = Object.keys(x.plan.need).filter((k) => x.plan.need[k] > 0 && SR.stockMax(k, SC.buyStore(pf)) > 0)[0];
    assert.ok(i, 'ein lagerbares Vorprodukt');
    assert.throws(() => g.firm.scSupplier(p, { op: 'stock', in: i, days: 7 }), /0, 5, 10 oder 20/);
    assert.throws(() => g.firm.scSupplier(p, { op: 'stock', in: 'gibtsnicht', days: 5 }), /Unbekanntes Vorprodukt/);
    g.firm.scSupplier(p, { op: 'stock', in: i, days: 0 });
    assert.equal(pf.sc.stock[i].tgt, 0);
    assert.equal(pf.sc.stock[i].days, 0, 'Bestand fällt sofort auf das neue Ziel');
    // Vertrag: Spot ↔ Rahmen
    const sup = pf.sc.sup.find((y) => Object.keys(y.ins).some((k) => !SR.INDICES[k]?.via));
    if (sup.con?.kind === 'rahmen') { g.firm.scSupplier(p, { op: 'contract', sup: sup.id, kind: 'spot' }); assert.equal(sup.con.kind, 'spot'); }
    assert.throws(() => g.firm.scSupplier(p, { op: 'contract', sup: sup.id, kind: 'rahmen', q: 3 }), /2 oder 4/);
    g.firm.scSupplier(p, { op: 'contract', sup: sup.id, kind: 'rahmen', q: 4 });
    assert.equal(sup.con.kind, 'rahmen');
    assert.equal(sup.con.end, pf.reports + 4);
    assert.throws(() => g.firm.scSupplier(p, { op: 'contract', sup: sup.id, kind: 'rahmen', q: 2 }), /läuft noch/);
    // Wechsel: Angebot muss passen, Anteile bleiben
    const view = g.firm.view(p);
    const offer = view.firm?.depth?.sc?.buy?.sups.find((y) => y.id === sup.id)?.offers?.[0];
    assert.ok(offer, 'Angebote in der Ansicht');
    assert.throws(() => g.firm.scSupplier(p, { op: 'switch', sup: sup.id, offer: 'x9' }), /Unbekanntes Angebot/);
    const ins = JSON.stringify(sup.ins);
    try { g.firm.scSupplier(p, { op: 'switch', sup: sup.id, offer: offer.id }); }
    catch (e) { assert.match(e.message, /Quartalsbudget/); g.firm.scSupplier(p, { op: 'switch', sup: sup.id, offer: offer.id, over: true }); }
    assert.equal(sup.name, offer.name);
    assert.equal(JSON.stringify(sup.ins), ins);
    // Zweitlieferant: 30 % an einen zweiten Lieferanten, Anteile bleiben bei 1
    const j = Object.keys(pf.sc.plan.need).find((k) => pf.sc.plan.need[k] > 0 && !pf.sc.sup.some((y) => (y.ins[k] ?? 0) > 0 && y.ins[k] < 0.5));
    if (j) {
      try { g.firm.scSupplier(p, { op: 'second', in: j, on: true }); }
      catch (e) { assert.match(e.message, /Quartalsbudget/); g.firm.scSupplier(p, { op: 'second', in: j, on: true, over: true }); }
      const sh = pf.sc.sup.map((y) => y.ins[j] ?? 0).filter((w) => w > 0);
      assert.ok(sh.some((w) => Math.abs(w - SR.SECOND.share) < 1e-6), 'Zweitlieferant mit 30 %');
      assert.ok(Math.abs(sh.reduce((a, w) => a + w, 0) - 1) < 1e-6);
    }
    assert.throws(() => g.firm.scSupplier(p, { op: 'nix' }), /Unbekannte Aktion/);
    assert.ok(pf.sc.stat.player >= 3);
  });
});

test('Störung: Entscheidung mit Frist und Empfehlung, Autopilot nach Frist, Ruhemodus entscheidet sofort', async () => {
  await withStage1(async () => {
    const g = new Game({ store: new Store(dir()) });
    const { p, pf, s } = await firmWithProducts(g, 'industry');
    const x = SC.ensureSup(g.firm, pf, s);
    const sup = x.sup[0];
    g.firm.adminScEvent(pf.id, sup.id, 'total');
    assert.ok(sup.out, 'Lieferant gestört');
    const d = pf.sc.dec.find((y) => y.area === 'einkauf');
    assert.ok(d, 'Entscheidung angelegt');
    assert.ok(d.opts.some((o) => o.id === d.rec), 'Empfehlung ist eine der Möglichkeiten');
    assert.throws(() => g.firm.adminScEvent(pf.id, sup.id, 'total'), /schon gestört/);
    for (let k = 0; k < 10 && pf.sc.dec.some((y) => y.id === d.id); k++) day(g, 1);
    assert.ok(!pf.sc.dec.some((y) => y.id === d.id), 'nach der Frist entschieden');
    assert.ok(pf.sc.log.some((l) => / \(Autopilot\)$/.test(l.text)));
    // Ruhe: offene Punkte sofort nach Empfehlung
    const other = pf.sc.sup.find((y) => !y.out);
    g.firm.adminScEvent(pf.id, other.id, 'teil');
    const open = pf.sc.dec.filter((y) => y.area === 'einkauf').length;
    g.firm.scAuto(p, { area: 'einkauf', mode: 'ruhe' });
    assert.equal(pf.sc.dec.filter((y) => y.area === 'einkauf').length, 0, `Ruhe: ${open} offen → 0`);
  });
});

test('Quartal: Abweichung gedeckelt und gebucht, Schwankungsbudget begrenzt, Ansichten und Diagnose', async () => {
  await withStage1(async () => {
    const g = new Game({ store: new Store(dir()) });
    const { p, pf, s } = await firmWithProducts(g, 'consumer');
    SC.ensureSup(g.firm, pf, s);
    const cap = settings.game.firmScBuyCapE;
    for (let q = 0; q < 4; q++) {
      const n = pf.reports;
      for (let i = 0; i < 200 && pf.reports === n; i++) day(g, 1);
      const h = pf.sc.hist.at(-1);
      assert.ok(Math.abs(h.ab.einkauf) <= cap * h.E + 1, 'Abweichung im Deckel');
      assert.ok(h.posten.every((x) => typeof x.k === 'string'));
    }
    assert.ok(s.fund.scVar == null || (s.fund.scVar >= 0 && s.fund.scVar <= settings.game.firmScVarShare + 1e-9), 'Schwankungsbudget');
    const v = g.firm.view(p).firm.depth.sc;
    assert.ok(v.buy && v.buy.inputs.length && v.buy.sups.length, 'Reiter Einkauf');
    assert.ok(['gruen', 'gelb', 'rot'].includes(v.buy.amp));
    const pub = SC.supPublic(g.firm, pf);
    assert.ok(pub.length >= 1 && pub.length <= 3);
    const dg = SC.diag(g.firm);
    assert.ok(dg.einkauf, 'Diagnose Einkauf');
  });
});

test('Stufe 0 bleibt unverändert: ohne Stufe 1 kein Einkauf, kein Schwankungsbudget', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await firmWithProducts(g, 'industry');
  const n = pf.reports;
  for (let i = 0; i < 200 && pf.reports === n; i++) day(g, 1);
  assert.equal(pf.sc?.sup, undefined);
  assert.equal(s.fund.scVar, undefined);
  assert.equal(SC.crisisInfo(g.firm, pf), null);
  assert.equal(SC.supPublic(g.firm, pf), null);
});

test('Balance (kurze Simulation): Autopilot ohne Drift, keine Politik deutlich besser, Rahmen senkt die Streuung', () => {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const out = path.join(dir(), 'scsim.json');
  execFileSync(process.execPath, [path.join(root, 'scripts', 'scsim.mjs'), '--worlds', '2', '--firms', '20', '--quarters', '12', '--seed', '5', '--policies', 'auto,spot,rahmen,ohne', '--json', out], { stdio: 'ignore', timeout: 120_000 });
  const r = Object.fromEntries(JSON.parse(fs.readFileSync(out, 'utf8')).map((x) => [x.pol, x]));
  assert.ok(Math.abs(r.auto.mean) < 0.002, `Autopilot ohne Drift: ${r.auto.mean}`);
  for (const k of ['spot', 'rahmen', 'ohne']) assert.ok(r[k].mean - r.auto.mean < 0.005, `${k} schlägt den Autopiloten nicht um mehr als 0,5 %`);
  assert.ok(r.rahmen.sdCh < r.spot.sdCh, 'Rahmenverträge senken die Streuung von Quartal zu Quartal');
});
