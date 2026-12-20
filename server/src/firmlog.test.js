// Lieferkette der Spielerfirmen, Stufe 2 Lager und Logistik mit Kapitalbindung (firmlog.js, scrules.js, credit.js) –
// docs/LIEFERKETTE.md Abschnitte 5 und 11: Migration ohne Sprung (Niveau, Kasse, Nettoschulden), Autopilot ohne Drift,
// fester Zufall ohne Math.random, Aktionen mit Prüfungen (Stufe, Prototyp-Schlüssel, NaN), Entscheidungen mit Frist,
// Kapitalbindung bilanztreu (keine Geldschöpfung, kein Ausweichen vor dem Kreditrahmen), Speichern und Laden.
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
const L = await import('./firmlog.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmlog-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen robuste Antriebsteile für Landmaschinen in Wiborien.', capital: 25_000, levers: { price: 'masse', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let no = 0;
const NAMES = ['Birkfeld', 'Dornau', 'Eschental', 'Fohlenweg', 'Grauwacke', 'Holderbach', 'Immengrund', 'Kalmus', 'Lindau', 'Mergel'];
async function startup(g, { sector = 'industry' } = {}) {
  const n = NAMES[no++ % NAMES.length];
  const p = await player(g, `Logistik${n}${no}`);
  g.firm.found(p, { ...FOUND, name: `${n} Werke`, sector });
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

const credit = await import('./credit.js');
// ohne Ausfälle beim Einkauf (auch keine notierten Lieferanten): Tests auf die Kapitalbindung dürfen nicht vom Zufallsstand abhängen (Ausfälle zehren am Bestand)
const CALM = { firmScFailP: 0, firmScPartialK: 0, firmScInsolvP: 0, firmScNpcSupP: 0 };
const tier1 = (pf) => { pf.growth = { ...(pf.growth ?? {}), tier: 1 }; };
const snap = (pf, s) => JSON.stringify([s.fund.consensus, pf.cash ?? null, s.fund.cash ?? null, s.fund.bs?.eq, s.fund.bs?.nd, s.fund.bs?.cash, s.fund.bs?.debt, pf.ctlBook ?? 0]);

test('Einstellungen: Stufe 2 in der Gruppe Lieferkette, Vorgaben im Rahmen, Stufe 0 im Testbetrieb', () => {
  for (const k of ['firmScWhMax', 'firmScFleetCost', 'firmScOtifK', 'firmScEsgK', 'firmScWcSpread', 'firmScWhFire']) {
    assert.ok(SCHEMA.game[k], `Einstellung ${k}`);
    assert.equal(SCHEMA.game[k][1].group, 'Spielerfirmen: Lieferkette');
  }
  assert.equal(settings.game.firmScStage, 0);
  // Zahlungsziele: Aufschlag ≈ Kapitalkosten des gestreckten Ziels bei üblichem Zins (5 % + 2 % je Jahr), nie geschenkt
  const kc = (0.05 + 0.02) / 4;
  for (const d of [60, 90]) {
    const gain = (kc * (d - 30)) / 90;
    assert.ok(SR.PAY[d].sur >= 0.9 * gain && SR.PAY[d].sur <= 1.4 * gain, `Ziel ${d}: Aufschlag ${SR.PAY[d].sur} ggü. Ersparnis ${gain}`);
    assert.ok(SR.PAY[d].rel < 0, 'längeres Ziel kostet Liefertreue');
  }
  // Erfundene Spediteure: Zuverlässigkeit im Mittel wie der Branchenbezug (92), Aufschlag im Mittel 0
  assert.equal((SR.CARRIER_REL[0] + SR.CARRIER_REL[1]) / 2, 92);
  assert.equal(SR.carrierSur(92, 0.5), 0);
});

test('Migration ohne Sprung: Stufe 2 anlegen ändert weder Niveau, Kasse noch Nettoschulden; Kapitalbindung bei 0', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await withStage(1, async () => {
    const f = await firmWithProducts(g, 'industry');
    SC.ensureSup(g.firm, f.pf, f.s);
    day(g, 5);
    return f;
  });
  await withStage(2, async () => {
    // Entscheidung aus Stufe 1: mehr Bestand (steckt schon in den Zahlen) – darf beim Umstellen keinen Sprung machen
    const before = snap(pf, s);
    const x = noRandom(() => L.ensureLog(g.firm, pf, s));
    assert.equal(snap(pf, s), before, 'Niveau, Kasse, Bilanz unverändert');
    assert.equal(x.v, L.LOG_V);
    assert.equal(s.fund.bs.wc.delta, 0, 'Kapitalbindung startet bei 0');
    assert.ok(s.fund.bs.wc.inv > 0 && s.fund.bs.wc.ar > 0 && s.fund.bs.wc.ap > 0, 'Vorräte, Forderungen, Verbindlichkeiten angelegt');
    assert.equal(x.wh.length, 1);
    assert.equal(x.wh[0].kind, 'werk');
    // zweiter Aufruf ändert nichts
    const xs = JSON.stringify(x);
    L.ensureLog(g.firm, pf, s);
    assert.equal(JSON.stringify(x), xs);
    // ein Quartal Autopilot: keine Kapitalbindung ohne Entscheidung
    noRandom(() => { for (let i = 0; i < settings.game.quarterDays; i++) SC.day(g.firm, pf); SC.quarter(g.firm, pf, s); });
    assert.ok(Math.abs(s.fund.bs.wc.delta) < 1, `Autopilot bindet kein Kapital (${s.fund.bs.wc.delta})`);
    assert.ok(Number.isFinite(s.fund.bs.nd));
  }, CALM);
});

test('Aktionen mit Prüfungen: Stufe, Mittelstand, Prototyp-Schlüssel, NaN, Lagerart', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await firmWithProducts(g, 'industry');
  await withStage(1, async () => {
    SC.ensureSup(g.firm, pf, s);
    assert.throws(() => g.firm.scLogistics(p, { op: 'mode', leg: 'out', mode: 'schiene' }), /abgeschaltet/);
  });
  await withStage(2, async () => {
    const x = L.ensureLog(g.firm, pf, s);
    pf.growth = { ...(pf.growth ?? {}), tier: 0 };
    assert.throws(() => g.firm.scLogistics(p, { op: 'wh', kind: 'lager', region: 'wiborg' }), /ab Mittelstand/);
    assert.throws(() => g.firm.scLogistics(p, { op: 'fleet', on: true }), /ab Mittelstand/);
    tier1(pf);
    const before = JSON.stringify(x);
    for (const k of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', '', 'NaN']) {
      assert.throws(() => g.firm.scLogistics(p, { op: k }), /Unbekannte Aktion/);
      assert.throws(() => g.firm.scLogistics(p, { op: 'mode', leg: k, mode: 'strasse' }), /Strom/);
      assert.throws(() => g.firm.scLogistics(p, { op: 'mode', leg: 'out', mode: k }), /Weg/);
      assert.throws(() => g.firm.scLogistics(p, { op: 'wh', kind: k, region: 'wiborg' }), /Art/);
      assert.throws(() => g.firm.scLogistics(p, { op: 'wh', kind: 'lager', region: k }), /Unbekannte Region/);
      assert.throws(() => g.firm.scLogistics(p, { op: 'whClose', id: k }), /Unbekanntes Lager/);
      assert.throws(() => g.firm.scLogistics(p, { op: 'carrier', offer: k }), /Unbekanntes Angebot/);
      assert.throws(() => g.firm.scLogistics(p, { op: 'pay', sup: k, days: 60 }), /Unbekannter Lieferant/);
    }
    for (const d of [NaN, 0, -30, 45, 1e9, '60x', null]) assert.throws(() => g.firm.scLogistics(p, { op: 'pay', sup: x.sup[0].id, days: d }), /Zahlungsziel/);
    assert.throws(() => g.firm.scLogistics(p, { op: 'pay', sup: x.sup[0].id, days: 30 }), /gilt schon/);
    assert.throws(() => g.firm.scLogistics(p, { op: 'whClose', id: x.wh[0].id }), /Werkslager bleibt/);
    assert.equal(JSON.stringify(x), before, 'abgewiesene Eingaben ändern nichts');
    assert.equal(Object.getPrototypeOf(x.net.mode), Object.prototype);
    // Hafenlager nur in Nordhafen
    assert.throws(() => g.firm.scLogistics(p, { op: 'wh', kind: 'hafen', region: 'wiborg' }), /nur in/);
    // Lager eröffnen: Kapazität für 30/40 Tage; schließen kürzt den Bestand
    const reg = [...new Set(pf.sites.map((y) => y.region))][0] ?? 'wiborg';
    g.firm.scLogistics(p, { op: 'wh', kind: 'lager', region: reg, over: true });
    assert.equal(x.wh.length, 2);
    const inp = Object.keys(x.stock).find((i) => SR.stockMax(i, SC.buyStore(pf)) > 0);
    if (inp) {
      g.firm.scSupplier(p, { op: 'stock', in: inp, days: 30 });
      assert.equal(x.stock[inp].tgt, 30);
      g.firm.scLogistics(p, { op: 'whClose', id: x.wh[1].id });
      assert.ok(x.stock[inp].tgt <= 20, 'Bestand passt wieder ins Werkslager');
    }
  });
});

test('Zahlungsziel: Kapitalbindung bilanztreu – Nettoschulden sinken um genau die Kapitalbindung, zurück ohne Rest', async () => {
  await withStage(2, async () => {
    const g = new Game({ store: new Store(dir()) });
    const { p, pf, s } = await firmWithProducts(g, 'industry');
    SC.ensureSup(g.firm, pf, s);
    const x = L.ensureLog(g.firm, pf, s);
    const b = s.fund.bs;
    const sup = x.sup.find((y) => Object.keys(y.ins).some((i) => SR.INDICES[i] && !SR.INDICES[i].via)) ?? x.sup[0];
    const lvl0 = s.fund.consensus;
    g.firm.scLogistics(p, { op: 'pay', sup: sup.id, days: 90 });
    assert.ok(s.fund.consensus < lvl0, 'Preisaufschlag senkt das Gewinnniveau');
    assert.equal(sup.pay, 90);
    // Kapitalbindung geht nur über credit.onWorkingCapital: dort ändern sich Nettoschulden um genau die Kapitalbindung
    const calls = [];
    const orig = g.credit.onWorkingCapital.bind(g.credit);
    g.credit.onWorkingCapital = (st, dn, parts) => { const nd = st.fund.bs.nd, wd = st.fund.bs.wc.delta; const r = orig(st, dn, parts); calls.push({ dn, dNd: st.fund.bs.nd - nd, dWd: st.fund.bs.wc.delta - wd }); return r; };
    const d0 = b.wc.delta;
    for (let i = 0; i < settings.game.quarterDays; i++) SC.day(g.firm, pf);
    SC.quarter(g.firm, pf, s);
    const dWc = b.wc.delta - d0;
    assert.ok(dWc < 0, `längeres Ziel setzt Kapital frei (${dWc})`);
    assert.ok(calls.length >= 1 && calls.every((c) => Math.abs(c.dNd - c.dn) < 1e-6 && Math.abs(c.dWd - c.dn) < 0.01), 'Nettoschulden ändern sich um genau die Kapitalbindung');
    // Verschuldung für Note und Auflagen: frei gewordenes Kapital zählt nicht
    const m = credit.metrics(s);
    if (Number.isFinite(m.lev)) assert.ok(m.lev * Math.max(1e-9, m.ebitda) >= b.nd - b.wc.delta - 1, 'lev ohne frei gewordenes Kapital');
    // zurück auf 30 Tage: Kapitalbindung und Nettoschulden zurück (kein Geld geschaffen)
    g.firm.scLogistics(p, { op: 'pay', sup: sup.id, days: 30 });
    for (let i = 0; i < settings.game.quarterDays; i++) SC.day(g.firm, pf);
    SC.quarter(g.firm, pf, s);
    assert.ok(Math.abs(b.wc.delta) < 1, `Kapitalbindung zurück bei 0 (${b.wc.delta})`);
    assert.ok(Math.abs(calls.reduce((a, c) => a + c.dNd, 0)) < 1, 'Nettoschulden aus der Kapitalbindung zusammen 0 (kein Geld geschaffen)');
    assert.ok(Number.isFinite(b.cash) && b.cash >= 0 && Number.isFinite(b.debt) && b.debt >= 0);
  }, CALM);
});

test('Streik und Spediteur-Insolvenz: Entscheidung mit Frist und Empfehlung, Ruhemodus entscheidet sofort, kein Math.random', async () => {
  await withStage(2, async () => {
    const g = new Game({ store: new Store(dir()) });
    const { p, pf, s } = await firmWithProducts(g, 'consumer');
    SC.ensureSup(g.firm, pf, s);
    const x = L.ensureLog(g.firm, pf, s);
    noRandom(() => g.firm.adminScLogEvent(pf.id, 'streik'));
    const d = x.dec.find((y) => y.area === 'logistik' && y.kind === 'streik');
    assert.ok(d, 'Streik-Entscheidung');
    assert.ok(d.opts.some((o) => o.id === d.rec), 'Empfehlung vorausgewählt');
    assert.ok(d.due > g.day, 'mit Frist');
    noRandom(() => g.firm.adminScLogEvent(pf.id, 'spedinsolvenz'));
    assert.ok(x.net.carrier.out, 'Spediteur ausgefallen');
    assert.throws(() => g.firm.adminScLogEvent(pf.id, 'spedinsolvenz'), /Schon insolvent/);
    assert.throws(() => g.firm.adminScLogEvent(pf.id, '__proto__'), /Art/);
    assert.ok(x.dec.some((y) => y.kind === 'spedersatz'), 'Ersatz-Entscheidung');
    g.firm.scAuto(p, { area: 'logistik', mode: 'ruhe' });
    assert.equal(x.dec.filter((y) => y.area === 'logistik').length, 0, 'Ruhe: alles nach Empfehlung');
    assert.ok(!x.net.carrier.out, 'Ersatzspediteur fährt');
    // ein Quartal mit Störungen: alles endlich, Abweichung gedeckelt
    noRandom(() => { for (let i = 0; i < settings.game.quarterDays; i++) SC.day(g.firm, pf); });
    const dev = L.logDeviation(g.firm, pf, s);
    assert.ok(dev.posten.every((y) => Number.isFinite(y.plan) && Number.isFinite(y.ist) && Number.isFinite(y.ab)));
    SC.quarter(g.firm, pf, s);
    const h = x.hist.at(-1);
    assert.ok(Math.abs(h.posten.filter((y) => y.area === 'logistik').reduce((a, y) => a + y.ab, 0)) <= Number(settings.game.firmScBuyCapE) * Math.abs(h.E ?? 1e12) + 1, 'gedeckelt');
  });
});

test('Wege: Schiene bzw. Schiff senken die Fracht und verlängern den Weg; Gewinnniveau sofort, Kapital unterwegs gebunden', async () => {
  await withStage(2, async () => {
    const g = new Game({ store: new Store(dir()) });
    const { p, pf, s } = await firmWithProducts(g, 'industry');
    SC.ensureSup(g.firm, pf, s);
    const x = L.ensureLog(g.firm, pf, s);
    const v0 = ((g.firm.view(p).firm ?? g.firm.view(p)).depth.sc.lg);
    assert.ok(!v0.modes.some((y) => y.opts.includes('luft')), 'Luftfracht nicht im Angebot');
    assert.throws(() => g.firm.scLogistics(p, { op: 'mode', leg: 'export', mode: 'luft' }), /Weg/);
    const m = v0.modes.find((y) => y.opts.some((o) => o === 'schiene' || o === 'schiff'));
    if (!m) return;   // Hauptstandort ohne Bahn- und Hafenweg
    // Bezug Straße (Industrie fährt als sperrige Branche schon Schiene): von dort aus langsamer und sauberer
    if (m.mode !== 'strasse') { g.firm.scLogistics(p, { op: 'mode', leg: m.leg, mode: 'strasse' }); m.mode = 'strasse'; }
    const to = m.opts.includes('schiff') ? 'schiff' : 'schiene';
    const co20 = x.lplan.co2Ratio, inv0 = L.wcNow(g.firm, pf, s).dInv;
    const lvl0 = s.fund.consensus, ratio0 = x.lplan.ratio, lead0 = x.lplan.lead[m.leg];
    g.firm.scLogistics(p, { op: 'mode', leg: m.leg, mode: to });
    // Vor- und Nachlauf: auf kurzen Wegen kann Schiene teurer sein – das Gewinnniveau folgt den Plankosten
    assert.notEqual(x.lplan.ratio, ratio0, 'andere Fracht');
    assert.equal(Math.sign(s.fund.consensus - lvl0), Math.sign(ratio0 - x.lplan.ratio), 'Gewinnniveau folgt der Fracht');
    assert.ok(x.lplan.lead[m.leg] > lead0, 'längerer Weg');
    assert.ok(x.lplan.co2Ratio < co20, 'weniger CO₂');
    const w = L.wcNow(g.firm, pf, s);
    assert.ok(w.dInv > inv0, 'mehr Ware unterwegs (gleicher Tag, gleicher Bestand)');
    assert.throws(() => g.firm.scLogistics(p, { op: 'mode', leg: m.leg, mode: to }), /schon gewählt/);
    // zurück: Gewinnniveau wie vorher (kein Gewinn aus Hin und Her)
    g.firm.scLogistics(p, { op: 'mode', leg: m.leg, mode: m.mode });
    const rt = s.fund.consensus / lvl0 - 1;
    assert.ok(rt < 1e-5 && rt > -1e-3, `hin und zurück ohne Gewinn (${rt})`);
  });
});

test('Speichern und Laden mit Stufe 2: pf.sc und Kapitalbindung bitgleich, danach derselbe Verlauf; Tage verschieben', async () => {
  await withStage(2, async () => {
    const d = dir();
    const g = new Game({ store: new Store(d) });
    const { pf, s } = await firmWithProducts(g, 'auto');
    SC.ensureSup(g.firm, pf, s);
    L.ensureLog(g.firm, pf, s);
    day(g, 8);
    const sc = JSON.stringify(pf.sc), wc = JSON.stringify(s.fund.bs.wc);
    g.flush(true);
    const g2 = new Game({ store: new Store(d) });
    const pf2 = g2.firm.get(pf.id), s2 = g2.firm.stockOf(pf2);
    assert.equal(JSON.stringify(pf2.sc), sc, 'pf.sc bitgleich');
    assert.equal(JSON.stringify(s2.fund.bs.wc), wc, 'Kapitalbindung bitgleich');
    for (let i = 0; i < 5; i++) { g.day++; g2.day++; SC.day(g.firm, pf); SC.day(g2.firm, pf2); }
    // Kennungen neuer Entscheidungen des Einkaufs sind Zufallskennungen (Stufe 1, uid) – ohne sie vergleichen
    const noId = (sc) => JSON.stringify({ ...sc, dec: sc.dec.map(({ id, ...d }) => d) });
    assert.equal(noId(pf2.sc), noId(pf.sc), 'gleicher Verlauf nach dem Laden');
    const due = pf.sc.lmode?.wx?.day ?? null;
    SC.shiftDays(pf, -3);
    if (due != null) assert.equal(pf.sc.lmode.wx.day, due - 3);
  });
});

test('Öffentlich: Werk und Lager ohne Verträge; Zufriedenheit und Umweltwert nur mit Stufe 2', async () => {
  const ESG = await import('./firmesg.js');
  const CL = await import('./firmclients.js');
  assert.equal(CL.satTarget({ otif: 3 }) - CL.satTarget({}), 3);
  await withStage(2, async () => {
    const g = new Game({ store: new Store(dir()) });
    const { pf, s } = await firmWithProducts(g, 'industry');
    SC.ensureSup(g.firm, pf, s);
    L.ensureLog(g.firm, pf, s);
    const pub = L.whPublic(g.firm, pf);
    assert.ok(pub.length >= 1 && pub.every((h) => Object.keys(h).every((k) => ['kind', 'label', 'region'].includes(k))), 'nur Art und Region');
    pf.sc.lplan.co2Ratio = 0.5;
    assert.ok(ESG.target(g.firm, pf).parts.some((y) => y.k === 'transport' && y.v > 0));
  });
  await withStage(1, async () => {
    const g = new Game({ store: new Store(dir()) });
    const { pf } = await firmWithProducts(g, 'industry');
    assert.ok(!ESG.target(g.firm, pf).parts.some((y) => y.k === 'transport'), 'ohne Stufe 2 kein Transportteil');
    assert.equal(L.whPublic(g.firm, pf), null);
  });
});

test('Balance (kurze Simulation): Autopilot ohne Drift, Hin und Her und Zahlungsziele schlagen ihn nicht, Kapitalbindung zum Bezug', () => {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const out = path.join(dir(), 'scsim2.json');
  execFileSync(process.execPath, [path.join(root, 'scripts', 'scsim.mjs'), '--stage', '2', '--worlds', '1', '--firms', '24', '--quarters', '8', '--seed', '5', '--policies', 'auto,spam,ziel90,billig,schlank,gierig', '--json', out], { stdio: 'ignore', timeout: 180_000 });
  const r = Object.fromEntries(JSON.parse(fs.readFileSync(out, 'utf8')).map((x) => [x.pol, x]));
  // Index-Schwankungen (Preise, Fracht) prüft firmsc1.test.js; hier die Posten der Logistik ohne Index: Störungen, Verderb, Kapital
  const own = ['stoerung', 'verderb', 'kapital'].reduce((a, k) => a + (r.auto.posten[k] ?? 0), 0);
  assert.ok(Math.abs(own) < 0.001, `Autopilot ohne Drift in Störungen, Verderb und Kapital: ${own}`);
  assert.ok(Math.abs(r.auto.ccc - r.auto.cccRef) < 0.5 && Math.abs(r.auto.wcE) < 0.001, 'Autopilot bindet Kapital wie die Branche');
  assert.ok(Math.abs(r.auto.sat) < 0.3, `Lieferquote des Autopiloten im Branchenschnitt (${r.auto.sat} Punkte)`);
  assert.ok(r.spam.mean - r.auto.mean < 0.001, `Hin und Her bringt nichts (${r.spam.mean - r.auto.mean})`);
  assert.ok(r.ziel90.mean - r.auto.mean < 0.002, `Zahlungsziel 90 kostet etwa, was es spart (${r.ziel90.mean - r.auto.mean})`);
  assert.ok(r.billig.sat < r.auto.sat && r.billig.esg > 0, 'billige Wege: weniger Lieferquote, besserer Umweltwert');
  // kein Sicherheitsbestand: Lagerkosten und Kapital gespart, dafür teurere Krise „Lieferengpass“ und mehr Ausfall
  assert.ok(r.schlank.mean - r.auto.mean < 0.002, `schlank schlägt den Autopiloten nicht (${r.schlank.mean - r.auto.mean})`);
  // billig + schlank + 90 Tage: was an Geld bleibt, kostet Zufriedenheit der Großkunden (Geldwert SR.SAT_E je Punkt)
  const net = r.gierig.mean - r.auto.mean + SR.SAT_E * (r.gierig.sat - r.auto.sat);
  assert.ok(net < 0.002, `gierig netto höchstens neutral (${net})`);
});

test('Neugründung mit Startprodukten unter Stufe 2: Lieferanten, Bestand, Lager, Wege, Kapitalbindung ohne Sprung; Plan-Kurve bleibt', async () => {
  await withStage(2, async () => {
    const g = new Game({ store: new Store(dir()) });
    const p = await player(g, 'StartLogistik');
    p.cash = Math.max(p.cash, 200_000);
    g.firm.found(p, { ...FOUND, capital: 60_000, name: 'Quellgrund Werke', sector: 'consumer' });
    const pf = g.firm.firmOf(p.id), s = g.firm.stockOf(pf);
    assert.equal(pf.products.length, 3, 'drei Startprodukte');
    const c0 = s.fund.consensus;
    const before = snap(pf, s);
    g.day++;
    noRandom(() => SC.day(g.firm, pf));
    const x = pf.sc;
    assert.equal(snap(pf, s), before, 'erster Tag: Niveau, Kasse, Bilanz bitgleich');
    assert.ok(x.sup.length >= 2 && Object.keys(x.stock).length >= 1, 'Lieferanten und Bestand');
    assert.ok(x.wh[0]?.kind === 'werk' && x.net?.mode && x.lplan, 'Werkslager, Wege, Plan');
    assert.equal(x.v, L.LOG_V);
    assert.equal(s.fund.bs.wc.delta, 0, 'Kapitalbindung bei 0');
    // Autopilot über 12 Quartale (ohne Ausfälle, Insolvenzen und notierte Lieferanten: Ausfälle zehren am Bestand,
    // Ersatz ändert das Niveau bewusst – beides hängt am Zufallsstand der Welt): Plan-Kurve der
    // Startprodukte und Lieferkette lassen das Gewinnniveau gleich, Nettoschulden bewegen sich nur mit der Kapitalbindung
    const qd = settings.game.quarterDays;
    const nd0 = s.fund.bs.nd;
    // Buchungen an der Bilanz mitzählen (Kasse der Abweichung): Rückflüsse und Ausschüttungen der Firmenkasse
    let booked = 0;
    const cr = g.credit, inc = cr.onCapitalIncrease.bind(cr), out = cr.onPayout.bind(cr);
    cr.onCapitalIncrease = (st, v) => { if (st === s) booked += v; return inc(st, v); };
    cr.onPayout = (st, v) => { if (st === s) booked -= v; return out(st, v); };
    const path = [];
    noRandom(() => {
      for (let q = 0; q < 12; q++) {
        for (let i = 0; i < qd; i++) { g.day++; SC.day(g.firm, pf); }
        pf.reports++;
        D.quarterProducts(g.firm, pf, s);
        SC.quarter(g.firm, pf, s);
        path.push(s.fund.consensus / c0);
        // Nettoschulden: Buchungen der Abweichung (Kasse) und die Kapitalbindung, sonst nichts
        assert.ok(Math.abs(s.fund.bs.nd - nd0 + booked - s.fund.bs.wc.delta) < 2, `Nettoschulden nur mit Kasse und Kapitalbindung (${s.fund.bs.nd - nd0} / ${booked} / ${s.fund.bs.wc.delta})`);
      }
    });
    assert.ok(path.every((v) => Math.abs(v - 1) < 1e-9), `Gewinnniveau unverändert: ${path.map((v) => v.toFixed(6)).join(' ')}`);
    assert.ok(Math.abs(s.fund.bs.wc.delta) < 1, `Autopilot bindet kein Kapital (${s.fund.bs.wc.delta})`);
    assert.ok(Number.isFinite(x.otif.q) && x.otif.q >= 0 && x.otif.q <= 100);
  }, CALM);
});

test('Stichtag: Bestand kurz vor dem Bericht abbauen senkt Kapitalbindung und Nettoschulden nicht (kein Schönen)', async () => {
  await withStage(2, async () => {
    const g = new Game({ store: new Store(dir()) });
    const { p, pf, s } = await firmWithProducts(g, 'industry');
    SC.ensureSup(g.firm, pf, s);
    const x = L.ensureLog(g.firm, pf, s);
    tier1(pf);
    const reg = [...new Set(pf.sites.map((y) => y.region))][0] ?? 'wiborg';
    g.firm.scLogistics(p, { op: 'wh', kind: 'lager', region: reg, over: true });
    const ins = Object.keys(x.stock).filter((i) => SR.stockMax(i, SC.buyStore(pf)) > 0);
    assert.ok(ins.length, 'lagerbares Vorprodukt');
    const setAll = (d) => { for (const i of ins) if (x.stock[i].tgt !== d) g.firm.scSupplier(p, { op: 'stock', in: i, days: d }); };
    const qd = settings.game.quarterDays;
    const run = (n) => noRandom(() => { for (let i = 0; i < n; i++) { g.day++; SC.day(g.firm, pf); } });
    setAll(30);
    run(qd + 3);   // Bestand aufgebaut
    pf.reports++; SC.quarter(g.firm, pf, s);
    run(qd); pf.reports++; SC.quarter(g.firm, pf, s);
    const full = s.fund.bs.wc.delta;
    assert.ok(full > 0, `voller Bestand bindet Kapital (${full})`);
    const nd1 = s.fund.bs.nd;
    // Schönen: bis kurz vor dem Stichtag voll, dann leer
    run(qd - 2); setAll(0); run(2);
    pf.reports++; SC.quarter(g.firm, pf, s);
    // gebucht wird mindestens das Quartalsmittel (hier gut drei Viertel des Quartals voll), nicht der leere Stichtag
    assert.ok(s.fund.bs.wc.delta > 0.5 * full, `Stichtag zählt nicht allein (${s.fund.bs.wc.delta} ggü. ${full})`);
    assert.ok(s.fund.bs.nd > nd1 - 0.5 * full, 'Nettoschulden nicht geschönt');
    const m = credit.metrics(s);
    if (Number.isFinite(m.lev) && m.ebitda > 0) assert.ok(m.lev * m.ebitda >= s.fund.bs.nd - 1, 'Verschuldung mit gebundenem Kapital');
    // echter Abbau: ein ganzes Quartal leer (unter dem üblichen Bestand) – dann ist das Kapital frei
    run(qd); pf.reports++; SC.quarter(g.firm, pf, s);
    assert.ok(s.fund.bs.wc.delta < 0, `nach einem Quartal ohne Bestand frei (${s.fund.bs.wc.delta})`);
  }, CALM);
});
