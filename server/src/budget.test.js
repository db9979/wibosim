// Staatshaushalt aufgeschlüsselt (budget.js): Summe = Defizit, keine negativen Posten, keine NaN, Gesetzesbereiche,
// Jahresabschluss mit Meldung und Zeitungsabschnitt, Abgeltungsteuer der Spieler, MCP-Werkzeug – und vor allem:
// am Spielverlauf (Schulden, Defizit, Rating) ändert sich nichts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-budget-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { compute, afterStep, pressSection, hhOf } = await import('./budget.js');
const { areaOf, billMoneyText, toMrd, BIP_START } = await import('../public/js/budgetcore.js');
const { BILLS, BILL_TEMPLATES } = await import('./world.js');
const { TOOLS } = await import('./mcptools.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000 });
settings.news.enabled = false;

const setup = () => new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-bu-'))), broadcast: () => {} });
const sum = (o) => Object.values(o).reduce((a, x) => a + x, 0);
const allFinite = (o) => Object.values(o).every((x) => Number.isFinite(x));

test('Aufteilung: Ausgaben − Einnahmen = Defizit, nie negativ, auch bei extremen Werten', () => {
  for (let i = 0; i < 2000; i++) {
    const r = () => Math.random() * 2 - 1;
    const laws = {};
    for (const a of ['r:vat', 'r:corp', 'r:nrg', 'r:inc', 'r:oth', 'social', 'def', 'energy', 'infra', 'subs', 'edu', 'other']) if (Math.random() < 0.4) laws[a] = r() * (i % 10 === 0 ? 30 : 2);
    const parts = { s: r() * 4, cyc: r() * 4, un: r() * 2, i: Math.random() * 6, oil: r(), gas: r(), laws };
    const deficit = i % 7 === 0 ? r() * 15 : parts.s + parts.cyc + parts.un + parts.i;
    const bd = compute(parts, deficit);
    assert.ok(allFinite(bd.rev) && allFinite(bd.exp), 'keine NaN');
    for (const v of [...Object.values(bd.rev), ...Object.values(bd.exp)]) assert.ok(v >= 0, `kein negativer Posten (${v})`);
    assert.ok(Math.abs(sum(bd.exp) - sum(bd.rev) - deficit) < 1e-9, 'Summe = Defizit');
    assert.ok(Math.abs(bd.deficit - deficit) < 1e-9);
  }
  // kaputte Eingaben: NaN wird zu 0 bzw. Ausweichwert
  const bad = compute({ s: NaN, cyc: undefined, i: Infinity, laws: { social: NaN } }, NaN);
  assert.ok(allFinite(bad.rev) && allFinite(bad.exp));
});

test('Abschwung: Sozialausgaben steigen, Steuern sinken', () => {
  const base = compute({ s: 0, cyc: 0, un: 0, i: 1.5, laws: {} }, 1.5);
  const down = compute({ s: 0, cyc: 1.5, un: 0.5, i: 1.5, laws: {} }, 3.5);
  assert.ok(down.exp.social > base.exp.social);
  assert.ok(down.rev.inc < base.rev.inc && down.rev.corp < base.rev.corp && down.rev.vat < base.rev.vat);
  // teure Energie: weniger Energiesteuer, dafür mehr Mehrwertsteuer (Summe gleich)
  const oil = compute({ s: 0, cyc: 0, un: 0, i: 1.5, oil: 0.4, laws: {} }, 1.5);
  assert.ok(oil.rev.nrg < base.rev.nrg && oil.rev.vat > base.rev.vat);
  assert.ok(Math.abs(oil.totalRev - base.totalRev) < 1e-9);
});

test('Gesetze: jeder Katalogeintrag und Baustein hat einen Bereich; Mrd.-Text', () => {
  for (const b of BILLS) assert.notEqual(areaOf(b.id), undefined, b.id);
  assert.equal(areaOf('vat'), 'r:vat');
  assert.equal(areaOf('repeal:defense'), 'def');
  assert.equal(areaOf('pp:foerder:tech'), 'subs');
  assert.equal(areaOf('repeal:pp:klima:energy'), 'r:nrg');
  for (const k of Object.keys(BILL_TEMPLATES)) if (BILL_TEMPLATES[k].cost) assert.notEqual(areaOf(`pp:${k}:tech`), 'other', k);
  assert.equal(billMoneyText(0.5), 'kostet 20 Mrd. € pro Jahr');
  assert.equal(billMoneyText(-0.3), 'bringt 12 Mrd. € pro Jahr');
  assert.equal(billMoneyText(0), 'haushaltsneutral');
  assert.equal(toMrd(1, BIP_START), 40);
});

test('Spielverlauf unverändert: Aufschlüsselung ändert weder Schulden noch Defizit, Rating oder Strukturdefizit', () => {
  const g = setup();
  const b = g.gov.budget;
  const before = JSON.stringify({ debt: b.debt, deficit: b.deficit, structural: b.structural, rating: b.rating, crisis: b.crisis, rp: g.gov.riskPremium() });
  afterStep(g.gov, { s: b.structural, cyc: 0.3, un: 0.1, i: 1.6, dt: 1 / g.cfg.daysPerYear, nominal: 0.03 });
  g.gov.view();
  g.gov.budgetView();
  assert.equal(JSON.stringify({ debt: b.debt, deficit: b.deficit, structural: b.structural, rating: b.rating, crisis: b.crisis, rp: g.gov.riskPremium() }), before);
  // applyCost: die Kosten kommen in den Aufbau (pending) und erreichen das strukturelle Defizit erst über die Zeit
  const s0 = b.structural, p0 = b.pending ?? 0;
  g.gov.applyCost(0.9, areaOf('vat'));
  assert.equal(b.structural, s0);
  assert.ok(Math.abs(b.pending - (p0 + 0.9)) < 1e-12);
  g.gov.applyCost(0.2);   // ohne Bereich (Altaufrufe) weiterhin erlaubt
  assert.ok(Math.abs(b.pending - (p0 + 1.1)) < 1e-12);
});

test('Haushalt über Spieljahre: Summe = Defizit, plausible Werte, Gesetzeskosten im richtigen Bereich, Jahresabschluss', () => {
  const g = setup();
  const gv = g.gov;
  const dpy = g.cfg.daysPerYear;
  const news0 = g.news.length;
  for (let d = 0; d < 3; d++) { g.day++; gv.newDay(); }
  const vat0 = gv.budgetView().rev.find((x) => x.k === 'vat').pct;
  gv.applyCost(0.9, areaOf('vat'));
  // Aufbau über einige Wochen (budget.js LAW_PHASE_IN_RATE): nach einem Tag kaum, nach einem Quartal größtenteils wirksam
  g.day++; gv.newDay();
  const vatDay = gv.budgetView().rev.find((x) => x.k === 'vat').pct;
  assert.ok(vat0 - vatDay < 0.1, `kein Sprung am ersten Tag (${vat0} → ${vatDay})`);
  for (let d = 0; d < Math.round(dpy / 4); d++) { g.day++; gv.newDay(); }
  const v1 = gv.budgetView();
  const vat1 = v1.rev.find((x) => x.k === 'vat').pct;
  assert.ok(vat0 - vat1 > 0.4, `Mehrwertsteuer-Senkung senkt die MwSt-Einnahmen (${vat0} → ${vat1})`);
  assert.ok(v1.split.pending < 0.3, `Aufbau größtenteils abgeschlossen (${v1.split.pending})`);
  for (let d = 0; d < dpy * 2.2; d++) {
    g.day++;
    gv.newDay();
    const v = gv.budgetView();
    const b = gv.budget;
    const exact = compute(b.hh.parts, b.deficit);
    assert.ok(Math.abs(exact.totalExp - exact.totalRev - b.deficit) < 1e-9, 'Summe = angezeigtes Defizit');
    assert.ok(Math.abs(v.deficit - b.deficit) < 0.002);
    for (const x of [...v.rev, ...v.exp]) { assert.ok(Number.isFinite(x.pct) && x.pct >= 0, `${x.label} ${x.pct}`); assert.ok(Number.isFinite(x.mrd)); }
    assert.ok(v.totalRev > 15 && v.totalRev < 45, `Einnahmen ${v.totalRev}`);
    assert.ok(v.gdpNom > 3000 && v.gdpNom < 6000);
  }
  const h = gv.budget.hh;
  assert.ok(h.years.length >= 2, 'mindestens zwei Jahresabschlüsse');
  assert.ok(h.years[0].y > h.years[1].y);
  const v = gv.budgetView();
  assert.ok(v.prev && v.rev.every((x) => Number.isFinite(x.prev)), 'Vorjahr zum Vergleich');
  assert.ok(g.news.slice(0, g.news.length - news0).some((n) => /^Haushaltsabschluss Jahr \d+/.test(n.title)), 'Meldung zum Abschluss');
  // Zeitung: Abschnitt nur in der ersten Ausgabe nach dem Abschluss
  const sec = pressSection(gv, 0);
  assert.match(sec.title, /Haushaltsabschluss Jahr/);
  assert.equal(pressSection(gv, h.closed.ts + 1), null);
  const issue = g.press.publish({ kind: 'vorab' });
  assert.ok(issue.budget === null || /Haushaltsabschluss/.test(issue.budget.title));
  // gespeicherter Stand bleibt klein
  assert.ok(JSON.stringify(h).length < 8000, `Haushaltsstand ${JSON.stringify(h).length} Zeichen`);
  // Gesetzesanteile klingen wie das Strukturdefizit ab (Halbwertszeit eine Legislatur: nach gut zwei Jahren < 10 % übrig)
  assert.ok(!h.laws['r:vat'] || Math.abs(h.laws['r:vat']) < 0.09);
});

test('Zeitung bringt den Haushaltsabschluss als Abschnitt', async () => {
  const g = setup();
  const gv = g.gov;
  const h = hhOf(gv.budget, g);
  for (let d = 0; d < g.cfg.daysPerYear + 2; d++) { g.day++; gv.newDay(); }
  assert.ok(h.years.length >= 1);
  const issue = g.press.publish({ kind: 'vorab' });
  assert.ok(issue.budget, 'Abschnitt vorhanden');
  assert.match(issue.budget.text, /Einnahmen .*Mrd\./);
  await g.press.ready;
});

test('Abgeltungsteuer der Spieler fließt als eigene Zahl in die Übersicht', async () => {
  const g = setup();
  const p = (await g.register({ name: 'Steuerzahlerin', password: 'geheim123' })).player;
  const before = g.gov.budgetView().playerTax;
  p.tax = { stock: 5000, other: 0, paid: 1054.5, withheld: 1054.5, refunded: 0 };
  g.gov.notePlayerTax(1054.5);
  const after = g.gov.budgetView().playerTax;
  assert.ok(Math.abs(after.season - before.season - 1054.5) < 0.01);
  assert.ok(Math.abs(after.total - before.total - 1054.5) < 0.01);
  assert.ok(after.shareOfRevenue > 0 && after.shareOfRevenue < 1e-3, 'winzig im Verhältnis zum BIP');
});

test('Ansichten: Politik nennt Bereiche, Regierung liefert Aufschlüsselung, MCP get_budget', () => {
  const g = setup();
  const pa = g.pol.view();
  for (const e of pa.pipeline) assert.ok(typeof e.bill.area === 'string');
  const gv = g.gov.view();
  assert.ok(gv.budget.breakdown && gv.budget.breakdown.rev.length === 5 && gv.budget.breakdown.exp.length === 8);
  assert.equal(gv.budget.hh, undefined, 'interner Stand wird nicht verschickt');
  const t = TOOLS.find((x) => x.name === 'get_budget');
  assert.ok(t && t.annotations.readOnlyHint);
  const r = t.run({ game: g, p: null }, {});
  assert.match(r.text, /Einnahmen/);
  assert.ok(Number.isFinite(r.data.deficit) && r.data.exp.length === 8);
});
