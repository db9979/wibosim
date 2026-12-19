// Lieferkette der Spielerfirmen, Stufe 3 Vertrieb (firmsales.js, salesrules.js) – docs/LIEFERKETTE.md Abschnitte 6 und 11:
// Regeln (Empfehlung = bester Erwartungswert, Plan = Erwartung, Wege und Absicherung ohne Vorteil im Mittel), Migration
// ohne Sprung, fester Zufall ohne Math.random, Entscheidungen mit Frist und Überlastungsschutz, Aktionen mit Prüfungen
// (Stufe, Prototyp-Schlüssel, NaN), Forderungen in der Bilanz, Großkunden über die Pipeline, Speichern und Laden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings, SCHEMA } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const C = await import('./firmops.js');
const D = await import('./firmdepth.js');
const SC = await import('./firmsc.js');
const L = await import('./firmlog.js');
const S = await import('./firmsales.js');
const SL = await import('./salesrules.js');
const CL = await import('./firmclients.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmsales-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen robuste Antriebsteile für Landmaschinen in Wiborien.', capital: 25_000, levers: { price: 'masse', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let no = 0;
const NAMES = ['Ahornweg', 'Brachfeld', 'Distelhof', 'Erlengrund', 'Fichtenau', 'Ginsterbach', 'Haselmoor', 'Ilmenhain', 'Kiefernrod', 'Lärchtal'];
async function startup(g, { sector = 'industry' } = {}) {
  const n = NAMES[no++ % NAMES.length];
  const p = await player(g, `Vertrieb${n}${no}${process.pid % 1000}`);
  g.firm.found(p, { ...FOUND, name: `${n} Vertrieb ${no}`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
async function withStage(n, fn, extra = {}) {
  const keep = { firmScStage: settings.game.firmScStage, firmScPrices: settings.game.firmScPrices, ...Object.fromEntries(Object.keys(extra).map((k) => [k, settings.game[k]])) };
  Object.assign(settings.game, { firmScStage: n, firmScPrices: true, ...extra });
  try { return await fn(); } finally { Object.assign(settings.game, keep); }
}
function noRandom(fn) {
  const r = Math.random;
  Math.random = () => { throw new Error('Math.random in der Lieferkette'); };
  try { return fn(); } finally { Math.random = r; }
}
async function firmWithProducts(g, sector = 'industry') {
  const f = await startup(g, { sector });
  day(g, settings.game.quarterDays + 1);
  C.ensure(f.pf); D.ensure(f.pf, g.firm);
  D.launch(g.firm, f.pf, f.s, { name: 'Pressenwerk', kind: 'std', size: 'mittel' }, 0.06);
  D.launch(g.firm, f.pf, f.s, { name: 'Greiferarm', kind: 'std', size: 'klein' }, 0.03);
  return f;
}
const CALM = { firmScFailP: 0, firmScPartialK: 0, firmScInsolvP: 0, firmScNpcSupP: 0 };
const snap = (pf, s) => JSON.stringify([s.fund.consensus, pf.cash ?? null, s.fund.cash ?? null, s.fund.bs?.eq, s.fund.bs?.nd, s.fund.bs?.cash, s.fund.bs?.debt, pf.ctlBook ?? 0]);
/** Firma bis Stufe 2 aufbauen, dann Stufe 3 anlegen */
async function stage3(g, sector = 'industry') {
  const f = await withStage(2, async () => {
    const r = await firmWithProducts(g, sector);
    SC.ensureSup(g.firm, r.pf, r.s);
    L.ensureLog(g.firm, r.pf, r.s);
    return r;
  }, CALM);
  return f;
}
/** n Handelstage nur die Lieferkette dieser Firma (ohne Börse) */
const scDays = (g, pf, n) => { for (let i = 0; i < n; i++) { g.day += 1; SC.day(g.firm, pf); } };

test('Regeln: Empfehlung ist das beste Angebot, Plan = Erwartung, Absicherung und Wege ohne Vorteil im Mittel', () => {
  const k = { fr: 0.01, kc: 0.0175, pd60: 0.008, G: 0, elK: 1 };
  for (const cls of Object.keys(SL.CLS_SALES)) {
    for (const fastOk of [false, true]) {
      const Lv = { R: 1000, m: SL.clsSales(cls).m, chan: 'direkt', rating: 'B', gk: false };
      const ctx = { cls, fastOk };
      const rec = SL.recOffer(Lv, ctx, k);
      for (const o of SL.offerOpts(fastOk)) assert.ok(SL.leadEV(Lv, o, ctx, k).ev <= rec.e.ev + 1e-9, `${cls}: ${o.id} nicht besser als die Empfehlung`);
      assert.ok(rec.e.p > 0.5 && rec.e.p < 0.95, `Abschlussquote ${rec.e.p}`);
    }
  }
  // Bedarf und Bonität: Mittel 5 Punkte und 60 Tage
  assert.equal(SL.NEED_D.reduce((a, [d, w]) => a + d * w, 0).toFixed(2), '5.00');
  assert.equal(SL.NEED_T.reduce((a, [t, w]) => a + t * w, 0), 60);
  // Absicherung: Versicherung und Factoring kosten im Mittel etwas (kein Gratisgewinn)
  const el = 0.008 * SL.LGD;
  assert.ok(SL.INSURE_COVER * el < settings.game.firmScInsureFee, 'Versicherung leicht über dem erwarteten Verlust');
  const kc = (0.05 + 0.02) / 4;
  assert.ok(SL.FACTOR_DSO * kc + el < settings.game.firmScFactorFee, 'Factoring leicht über Zinsersparnis und Verlust');
  // Wege: kein Weg schlägt direkt um mehr als die Passung (höchstens rund 1 % des Pipeline-Beitrags je Punkt)
  for (const c of Object.keys(SL.CHANNELS)) assert.ok(SL.chanVal(c, { m: 0.2, fr: 0.01, kc, fit: 0 }) <= 0.02, `Weg ${c}`);
  // Prototyp-Schlüssel
  for (const key of ['__proto__', 'constructor', 'toString']) { assert.equal(SL.isOffer(key), false); assert.equal(SL.isChan(key), false); assert.equal(SL.isArMode(key), false); assert.equal(SL.clsSales(key), SL.CLS_SALES.mittel); }
});

test('Einstellungen: Gruppe Vertrieb, Stufe 0 im Testbetrieb', () => {
  for (const k of ['firmScLeadsQ', 'firmScDealDays', 'firmScDealMax', 'firmScPd60', 'firmScFactorFee', 'firmScInsureFee']) {
    assert.ok(SCHEMA.game[k], `Einstellung ${k}`);
    assert.equal(SCHEMA.game[k][1].group, 'Spielerfirmen: Vertrieb');
  }
  assert.equal(settings.game.firmScStage, 0);
});

test('Migration ohne Sprung, fester Zufall, Quartal unter dem Autopiloten', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await stage3(g);
  await withStage(3, async () => {
    const before = snap(pf, s);
    const wc0 = JSON.stringify(s.fund.bs.wc);
    const x = noRandom(() => S.ensureSales(g.firm, pf, s));
    assert.equal(snap(pf, s), before, 'Niveau, Kasse, Bilanz unverändert');
    assert.equal(JSON.stringify(s.fund.bs.wc), wc0);
    assert.equal(x.v, SL.SALES_V);
    assert.deepEqual(x.pipe, []);
    assert.equal(x.ar.mode, 'keine');
    const xs = JSON.stringify(x.sales);
    S.ensureSales(g.firm, pf, s);
    assert.equal(JSON.stringify(x.sales), xs, 'zweiter Aufruf ändert nichts');
    // Ruhemodus: alles entscheidet der Autopilot, ohne Math.random
    x.auto.vertrieb = 'ruhe';
    noRandom(() => { scDays(g, pf, settings.game.quarterDays); });
    const ev = x.sales.funnel.anfragen;
    assert.ok(ev >= 1, `Anfragen im Quartal (${ev})`);
    assert.equal((x.dec ?? []).filter((d) => d.area === 'vertrieb').length, 0, 'Ruhemodus: keine offenen Vertriebsentscheidungen');
    const c0 = s.fund.consensus;
    noRandom(() => SC.quarter(g.firm, pf, s));
    const h = x.hist.at(-1);
    assert.ok(Number.isFinite(h.ab.vertrieb), 'Abweichung Vertrieb gebucht');
    assert.ok(Math.abs(h.ab.vertrieb) <= 0.5 * h.E + 1, 'gedeckelt');
    assert.ok(h.posten.some((p) => p.area === 'vertrieb' && p.k === 'menge'));
    assert.ok(h.funnel && h.funnel.anfragen === ev);
    assert.ok(Math.abs(s.fund.consensus / c0 - 1) < 1e-9, 'Standardwege und keine Absicherung: Gewinnniveau unverändert');
  }, CALM);
});

/** Anfragen bis zur ersten offenen Angebotsentscheidung (Vorschlagsmodus) */
function untilOffer(g, pf, max = 200) {
  for (let i = 0; i < max; i++) {
    const d = (pf.sc.dec ?? []).find((y) => y.area === 'vertrieb' && y.kind === 'angebot');
    if (d) return d;
    g.day += 1; SC.day(g.firm, pf);
  }
  return null;
}

test('Entscheidungen: Frist, Empfehlung vorausgewählt, höchstens firmScDealMax sichtbar, endgültig, Mein Tag', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await stage3(g);
  await withStage(3, async () => {
    const x = S.ensureSales(g.firm, pf, s);
    x.auto.vertrieb = 'vorschlag';
    const d = untilOffer(g, pf);
    assert.ok(d, 'eine Anfrage kommt herein');
    assert.equal(d.due - d.day, settings.game.firmScDealDays);
    assert.ok(d.opts.some((o) => o.id === d.rec), 'Empfehlung ist eine der Möglichkeiten');
    for (const id of ['standard', 'entgegen', 'hart']) assert.ok(d.opts.some((o) => o.id === id), id);
    const L = x.pipe.find((y) => y.id === d.ref);
    assert.ok(L && L.stage === 'anfrage');
    assert.ok(!JSON.stringify(SC.view(g.firm, pf).sl.pipe).includes('"need"'), 'Bedarf bleibt verdeckt');
    // viele Anfragen auf einmal: höchstens firmScDealMax offen, die übrigen nimmt der Autopilot
    for (let i = 0; i < 6; i++) S.adminEvent(g.firm, pf, 'anfrage');
    assert.ok(x.dec.filter((y) => y.area === 'vertrieb').length <= settings.game.firmScDealMax);
    // Mein Tag: heute, Ziel Geschäft → Vertrieb
    const items = g.todo.items(p).filter((y) => y.area === 'firmsc');
    assert.ok(items.length <= settings.game.firmScTodoMax, 'höchstens firmScTodoMax Einträge');
    const it = items.find((y) => y.title.includes('Anfrage'));
    assert.ok(it, 'Anfrage in Mein Tag');
    assert.equal(it.group, 'today');
    assert.equal(it.target.area, 'geschaeft/vertrieb');
    // Entscheidung umsetzen: endgültig, Würfel fest
    const open = x.dec.find((y) => y.area === 'vertrieb');
    SC.decide(g.firm, p, { id: open.id, opt: open.rec });
    assert.throws(() => SC.decide(g.firm, p, { id: open.id, opt: open.rec }), /nicht mehr vor/);
    // Frist verstrichen: Autopilot
    for (let i = 0; i < 5; i++) { g.day += 1; SC.day(g.firm, pf); }
    assert.ok(x.dec.filter((y) => y.area === 'vertrieb').every((y) => y.due >= g.day), 'nichts über der Frist');
  }, CALM);
});

test('Aktionen mit Prüfungen: Stufe, Prototyp-Schlüssel, NaN, nur erschlossene Wege, gilt ab dem nächsten Bericht', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await stage3(g, 'consumer');
  await withStage(2, async () => {
    assert.throws(() => g.firm.scSales(p, { op: 'ar', mode: 'factoring' }), /abgeschaltet/);
  });
  await withStage(3, async () => {
    const x = S.ensureSales(g.firm, pf, s);
    const before = JSON.stringify([x.chan, x.ar]);
    for (const k of ['__proto__', 'constructor', 'toString', '', 'NaN']) {
      assert.throws(() => g.firm.scSales(p, { op: k }), /Unbekannte Vertriebsaktion/);
      assert.throws(() => g.firm.scSales(p, { op: 'ar', mode: k }), /Kreditversicherung oder Factoring/);
    }
    for (const v of [NaN, Infinity, '3x', null]) assert.throws(() => g.firm.scSales(p, { op: 'chan', mix: { direkt: v, haendler: 0, online: 0, export: 0 } }), /Stufe 0–3/);
    assert.throws(() => g.firm.scSales(p, { op: 'chan', mix: { direkt: 0, haendler: 0, online: 0, export: 0 } }), /mindestens ein Weg/);
    assert.throws(() => g.firm.scSales(p, { op: 'chan', mix: { direkt: 1, export: 3 } }), /erschlossene/);
    assert.throws(() => g.firm.scSales(p, { op: 'chan', mix: JSON.parse('{"__proto__": {"direkt": 3}}') }), /Stufe 0–3/);
    assert.equal(JSON.stringify([x.chan, x.ar]), before, 'nichts geändert');
    // gültig: vorgemerkt, wirkt erst beim Bericht
    const c0 = s.fund.consensus;
    g.firm.scSales(p, { op: 'chan', mix: { direkt: 1, haendler: 3, online: 3, export: 0 } });
    g.firm.scSales(p, { op: 'ar', mode: 'versicherung' });
    assert.equal(s.fund.consensus, c0, 'noch keine Wirkung');
    assert.equal(x.ar.mode, 'keine');
    assert.ok(x.chan.next && x.ar.next === 'versicherung');
    // Hin und her vor dem Bericht ändert nichts: nur der letzte Stand zählt
    g.firm.scSales(p, { op: 'ar', mode: 'keine' });
    assert.equal(x.ar.next, null);
    g.firm.scSales(p, { op: 'ar', mode: 'versicherung' });
    x.auto.vertrieb = 'ruhe';
    scDays(g, pf, settings.game.quarterDays);
    SC.quarter(g.firm, pf, s);
    assert.equal(x.ar.mode, 'versicherung');
    assert.ok(x.ar.lvl < 0 && x.ar.lvl > -0.01, `Versicherung kostet etwas (${x.ar.lvl})`);
    assert.ok(Math.abs(x.chan.lvl) < 0.005, `Wege höchstens maßvoll (${x.chan.lvl})`);
    // Rücknahme: Gewinnniveau zurück auf den Ausgangswert (bis auf Rundung)
    g.firm.scSales(p, { op: 'ar', mode: 'keine' });
    g.firm.scSales(p, { op: 'chan', mix: x.chan.base });
    scDays(g, pf, settings.game.quarterDays);
    const cBefore = s.fund.consensus;
    SC.quarter(g.firm, pf, s);
    assert.equal(x.ar.lvl, 0);
    assert.equal(x.chan.lvl, 0);
    assert.ok(Number.isFinite(s.fund.consensus) && s.fund.consensus > 0 && Math.abs(s.fund.consensus / cBefore - 1) < 0.02);
  }, CALM);
});

test('Forderungen in der Bilanz: Factoring setzt Kapital frei (einmal, ohne Doppelzählung), Autopilot ohne Kapitalbindung', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await stage3(g, 'industry');
  await withStage(3, async () => {
    const x = S.ensureSales(g.firm, pf, s);
    x.auto.vertrieb = 'ruhe';
    scDays(g, pf, settings.game.quarterDays);
    SC.quarter(g.firm, pf, s);
    const d0 = s.fund.bs.wc.delta;
    // Forderungen des Vertriebs unter dem Autopiloten: nur lange bzw. kurze Zahlungsziele einzelner Abschlüsse (klein)
    const r0 = SC.stageHook('dAr', g.firm, pf, s);
    const open = x.ar.items.reduce((a, it) => a + it.amt, 0);
    assert.ok(Number.isFinite(r0) && Math.abs(r0) <= open + 1, `Autopilot: nur die Zahlungsziele offener Abschlüsse (${r0}, offen ${open})`);
    g.firm.scSales(p, { op: 'ar', mode: 'factoring' });
    scDays(g, pf, settings.game.quarterDays);
    SC.quarter(g.firm, pf, s);
    assert.equal(x.ar.mode, 'factoring');
    assert.equal(x.ar.items.length, 0, 'Forderungen verkauft');
    // nächster Bericht: Forderungen unter dem Grundwert (Stichtag und Quartalsmittel: höchstens einmal frei)
    scDays(g, pf, settings.game.quarterDays);
    SC.quarter(g.firm, pf, s);
    const d1 = s.fund.bs.wc.delta;
    const r1 = SC.stageHook('dAr', g.firm, pf, s);
    assert.ok(r1 < r0 - 0.1 * C.qE(s), `Factoring setzt Kapital in Forderungen frei (${r0} → ${r1})`);
    assert.ok(r1 > -1.5 * C.qE(s), 'nicht mehr als die Forderungen im Risiko');
    assert.ok(d1 < d0, `in der Bilanz angekommen (${d0} → ${d1})`);
    const nd = s.fund.bs.nd;
    scDays(g, pf, settings.game.quarterDays);
    SC.quarter(g.firm, pf, s);
    assert.ok(Math.abs(s.fund.bs.wc.delta - d1) < 0.1 * C.qE(s), 'kein zweites Mal');
    assert.ok(Number.isFinite(nd) && Number.isFinite(s.fund.bs.nd));
  }, CALM);
});

test('Großkunden über die Pipeline: Neukunden-Zug als Anfrage, gewonnene Anfrage wird Großkunde, ohne Math.random', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await stage3(g);
  await withStage(3, async () => {
    const x = S.ensureSales(g.firm, pf, s);
    x.auto.vertrieb = 'ruhe';
    const cl = CL.ensure(pf, g.firm);
    while (cl.list.length > 3) cl.list.pop();
    // Zug über der Chance: keine Anfrage; darunter: Anfrage „möglicher Großkunde“ (Ruhemodus: sofort entschieden)
    const n0 = x.sales.seq;
    noRandom(() => S.gkLead(g.firm, pf, s, { p: 0.2, u: 0.99 }));
    assert.equal(x.sales.seq, n0);
    let won = 0;
    for (let i = 0; i < 12 && cl.list.length < 6; i++) {
      const len = cl.list.length;
      noRandom(() => S.gkLead(g.firm, pf, s, { p: 0.5, u: 0 }));
      // Gegenangebote im Ruhemodus ebenfalls sofort
      if (cl.list.length > len) won++;
    }
    assert.ok(x.sales.seq > n0, 'Anfragen entstanden');
    assert.ok(won >= 1, 'mindestens ein Großkunde gewonnen');
    const c = cl.list.at(-1);
    assert.ok(c.share >= CL.CL.newShare[0] && c.share <= CL.CL.newShare[1] && /^k/.test(c.id), 'Anteil im Rahmen, feste Kennung');
    // Kalibrierung: Chance je Anfrage × Abschlussquote = newP (gemittelt über die Empfehlung)
    assert.ok(x.sales.gkP > 0.3 && x.sales.gkP <= 1, `Abschlussquote möglicher Großkunden ${x.sales.gkP}`);
  }, CALM);
});

test('Speichern und Laden mit Stufe 3: Pipeline bitgleich, danach derselbe Verlauf; Tage verschieben', async () => {
  await withStage(2, async () => {
    const d = dir();
    const g = new Game({ store: new Store(d) });
    const { pf, s } = await firmWithProducts(g, 'auto');
    SC.ensureSup(g.firm, pf, s);
    L.ensureLog(g.firm, pf, s);
    settings.game.firmScStage = 3;
    S.ensureSales(g.firm, pf, s);
    pf.sc.auto.vertrieb = 'ruhe';
    for (let i = 0; i < 3; i++) S.adminEvent(g.firm, pf, 'anfrage');
    day(g, 4);
    const sc = JSON.stringify(pf.sc);
    g.flush(true);
    const g2 = new Game({ store: new Store(d) });
    const pf2 = g2.firm.get(pf.id);
    assert.equal(JSON.stringify(pf2.sc), sc, 'pf.sc bitgleich');
    for (let i = 0; i < 5; i++) { g.day++; g2.day++; SC.day(g.firm, pf); SC.day(g2.firm, pf2); }
    const noId = (v) => JSON.stringify({ ...v, dec: v.dec.map(({ id, ...r }) => r) });
    assert.equal(noId(pf2.sc), noId(pf.sc), 'gleicher Verlauf nach dem Laden');
    const it = pf.sc.ar.items[0];
    const due = it?.due;
    SC.shiftDays(pf, -3);
    if (it) assert.equal(it.due, due - 3);
  }, CALM);
});

test('Spielleitung: Ereignisse mit Prüfung; Ansicht ohne Bedarf; Diagnose ohne Namen', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await stage3(g);
  await withStage(3, async () => {
    S.ensureSales(g.firm, pf, s);
    assert.throws(() => S.adminEvent(g.firm, pf, '__proto__'), /Art/);
    assert.throws(() => S.adminEvent(g.firm, pf, 'ausfall'), /Keine offene Forderung/);
    pf.sc.auto.vertrieb = 'ruhe';
    S.adminEvent(g.firm, pf, 'anfrage');
    const v = SC.view(g.firm, pf).sl;
    assert.ok(v && Array.isArray(v.chan) && v.ar.mode === 'keine');
    const dg = SC.diag(g.firm).vertrieb;
    assert.ok(dg && dg.firmen >= 1);
    assert.ok(!JSON.stringify(dg).includes(pf.name));
  }, CALM);
});
