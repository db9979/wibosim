// Spielerfirmen: Tageszahlen (firmdaily.js) – Summe der Tage = berichtetes Quartal, kein Einfluss aufs Spiel,
// nur die Gründergruppe sieht sie, kompakter Spielstand.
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
const { Firms } = await import('./firm.js');
const DL = await import('./firmdaily.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmday-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let no = 0;
const NAMES = ['Kiesel', 'Lindgrund', 'Moorfeld', 'Sandbach', 'Tannweg', 'Ulmenhof', 'Weidenau', 'Erlental'];
async function startup(g, { sector = 'tech' } = {}) {
  const n = NAMES[no++ % NAMES.length];
  const p = await player(g, `Chef${n}${no}`);
  g.firm.found(p, { ...FOUND, name: `${n} Werke`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf };
}
function toReport(g, pf) {
  const n = pf.reports;
  for (let i = 0; i < 200 && pf.reports === n && pf.status !== 'closed'; i++) day(g, 1);
}
/** notierte Spielerfirma (wie in firmctl.test.js) */
async function listed(g) {
  const { p, pf } = await startup(g);
  const other = await player(g, `Anleger${no}`);
  day(g, 2 * settings.game.quarterDays + 1);
  settings.game.firmIpoMinRevenue = 0;
  const sh = g.firm.stockOf(pf);
  if (sh.fund.quarters.at(-1).eps <= 0) sh.fund.quarters.at(-1).eps = 0.01;
  if (sh.fund.cr.n >= 15) sh.fund.cr.n = 8;
  g.firm.applyIpo(p, { float: 0.3, payout: 0.25 });
  const x = g.ipo.pending.find((i) => i.firm === pf.id);
  g.ipo.subscribe(other, x.id, 50);
  x.fair = x.hi * 2; g.macro.sentiment = 1;
  day(g, x.closeDay - g.day);
  settings.game.firmIpoMinRevenue = 2;
  assert.equal(pf.status, 'listed');
  return { p, other, pf };
}
const sumOf = (list, i) => list.reduce((a, e) => a + (e[i] ?? 0), 0);
/** jedes vollständig aufgezeichnete Quartal: Summe der Tage = berichtete Zahlen (Umsatz, operativ, Sondereffekte) */
function checkQuarters(g, pf) {
  const s = g.firm.stockOf(pf);
  const D = pf.daily;
  let checked = 0;
  for (const x of D.qs ?? []) {
    if (!x.full) continue;
    const q = s.fund.quarters.find((y) => y.label === x.label);
    assert.ok(q, `Quartal ${x.label} berichtet`);
    const list = D.log.filter((e) => e[1] === x.r);
    assert.equal(list.length, x.n, `${x.label}: alle Tage im Puffer`);
    assert.equal(sumOf(list, 2), Math.round(q.revenue * 1e6), `${x.label}: Umsatz der Tage = berichteter Umsatz`);
    assert.equal(sumOf(list, 3), Math.round(g.firm.quarterOp(pf, s, q)), `${x.label}: operatives Ergebnis der Tage = berichtet`);
    assert.equal(sumOf(list, 4), Math.round(q.sp ?? 0), `${x.label}: Buchungen der Tage = Sondereffekte`);
    checked++;
  }
  return checked;
}

test('Summe der Tageszahlen = berichtetes Quartal (Startup mit Buchungen, mehrere Quartale)', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  day(g, 2);
  // Buchungen und Hebel im Quartal: Absicherung (Gebühr), Werbung, Lohn, Standort
  g.firm.hedge(p, { inst: 'gas', side: 'long', frac: 0.5, quarters: 1 });
  g.firm.brand(p, { ads: 'viel' });
  toReport(g, pf);
  g.firm.staff(p, { wage: 'hoch' });
  g.firm.site(p, { open: 'oberwald', approved: true });
  for (let i = 0; i < 4; i++) toReport(g, pf);
  const n = checkQuarters(g, pf);
  assert.ok(n >= 4, `mindestens vier Quartale geprüft (${n})`);
  assert.ok(pf.daily.qs.some((x) => x.sp), 'Quartale mit Sondereffekten dabei');
  // festgestellte Tage sind gekennzeichnet, laufende vorläufig
  const v = g.firm.view(p).firm.daily;
  assert.ok(v.hist.some((h) => h.fin) && v.hist.at(-1).fin === false);
  // Kostenposten ergeben genau Umsatz − operatives Ergebnis
  assert.equal(v.today.costs.lines.reduce((a, x) => a + x.v, 0), v.today.u - v.today.o);
  assert.equal(v.today.rev.rows.reduce((a, x) => a + x.v, 0), v.today.u);
  assert.ok(v.today.costs.lines.some((x) => x.k === 'werbung'), 'Werbung als Kostenposten');
  assert.ok(v.today.costs.lines.some((x) => x.k === 'standorte'), 'Standort als Kostenposten');
  // Beschlüsse als Marken im Verlauf
  assert.ok(v.dec.length >= 1);
});

test('Summe der Tageszahlen = berichtetes Quartal (notierte Firma)', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await listed(g);
  for (let i = 0; i < 3; i++) toReport(g, pf);
  assert.ok(checkQuarters(g, pf) >= 3);
  const v = g.firm.view(p).firm.daily;
  assert.equal(v.insider, true);
  assert.ok(Number.isFinite(v.quarter.cons), 'Erwartung der Analysten');
});

test('Tageszahlen ändern nichts am Spiel: kein Zufall, keine Buchung', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  day(g, 3);
  const s = g.firm.stockOf(pf);
  const before = JSON.stringify({ fund: s.fund, cash: pf.cashFlow, bridge: pf.bridge });
  const rnd = Math.random;
  Math.random = () => { throw new Error('Zufall gezogen'); };
  try {
    pf.daily.log.pop();
    DL.day(g.firm, pf);
    DL.view(g.firm, pf);
    g.firm.view(p);
  } finally { Math.random = rnd; }
  assert.equal(JSON.stringify({ fund: s.fund, cash: pf.cashFlow, bridge: pf.bridge }), before);
});

test('Nur die Gründergruppe sieht die Tageszahlen; öffentlich bleiben die Quartale', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await listed(g);
  const f = await player(g, 'Mitgruenderin');
  const stranger = await player(g, 'Fremde');
  toReport(g, pf);
  day(g, 2);
  // Mitgründer (Gründergruppe) sieht alles mit
  pf.holders[f.id] = { name: f.name, role: 'cofounder', shares: 10, paid: 1 };
  assert.ok(g.firm.view(p).firm.daily?.today, 'Gründer');
  assert.ok(g.firm.view(f).firm.daily?.today, 'Mitgründer');
  assert.equal(g.firm.view(stranger).firm, null, 'Fremde haben keine Firmenansicht');
  const pub = JSON.stringify(g.firm.publicInfo(pf.symbol, stranger));
  assert.ok(!/"daily"|"kindLabel"|"costs"|"hints"|"fin"/.test(pub), 'öffentliche Angaben ohne Tageszahlen');
  const today = g.firm.view(p).firm.daily.today;
  for (const v of [today.u, today.o]) assert.ok(!pub.includes(`:${v},`) && !pub.includes(`:${v}}`), `Tageswert ${v} nicht öffentlich`);
  delete pf.holders[f.id];
});

test('Spielstand: kompakter Ringpuffer, Neuaufsetzen verschiebt die Tage, beendete Firmen ohne Puffer', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  day(g, 120);
  assert.ok(pf.daily.log.length <= DL.DAYS_KEEP);
  const bytes = JSON.stringify(pf.daily).length;
  assert.ok(bytes < 6000, `höchstens etwa 6 KB je Firma (${bytes})`);
  const d0 = pf.daily.log.at(-1)[0];
  const F2 = new Firms(g, { ...JSON.parse(JSON.stringify(g.firm.snapshot())), dayShift: 100 });
  assert.equal(F2.get(pf.id).daily.log.at(-1)[0], d0 + 100);
  g.firm.dissolve(p, { confirm: true });
  assert.equal(pf.status, 'closed');
  assert.equal(pf.daily, undefined);
});

test('Nach einem Update mitten am Tag gibt es den Eintrag für heute sofort (ohne auf den nächsten Handelstag zu warten)', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  day(g, 3);
  const snap = JSON.parse(JSON.stringify(g.firm.snapshot()));
  const sp = snap.list.find((x) => x.id === pf.id);
  sp.daily = undefined;   // Stand von vor dem Update: noch keine Tageszahlen
  const F2 = new Firms(g, snap);
  const q = F2.get(pf.id);
  assert.equal(q.daily?.log?.length, 1, 'ein Eintrag für heute');
  assert.equal(q.daily.log[0][0], g.day);
  const again = new Firms(g, JSON.parse(JSON.stringify(F2.snapshot())));
  assert.equal(again.get(pf.id).daily.log.length, 1, 'kein doppelter Eintrag beim nächsten Start');
  assert.ok(p);
});
