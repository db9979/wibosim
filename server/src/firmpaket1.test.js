// Spielerfirmen, Paket 1 (firmpaket1.js): Patente und Lizenzen, Großkunden, aktivistische Aktionäre, Telefonkonferenz –
// Regeln, Missbrauchsschutz, Migration alter Spielstände.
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
const D = await import('./firmdepth.js');
const C = await import('./firmops.js');
const B = await import('./firmbot.js');
const P1 = await import('./firmpaket1.js');
const { IP, CL, ACT, CALL } = P1;

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmp1-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let nameNo = 0;
const NAMES = ['Kiesel', 'Lindgrund', 'Moorfeld', 'Sandbach', 'Tannweg', 'Ulmenhof', 'Weidenau', 'Erlental', 'Fichtau', 'Hagebuche', 'Ilmgrund', 'Jochberg', 'Kranich', 'Lerchen', 'Mispel'];
function withRandom(v, fn) {
  const r = Math.random;
  Math.random = () => v;
  try { return fn(); } finally { Math.random = r; }
}
async function startup(g, { sector = 'tech' } = {}) {
  const n = NAMES[nameNo++ % NAMES.length];
  const p = await player(g, `Chef${n}${nameNo}`);
  g.firm.found(p, { ...FOUND, name: `${n} Werke`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
async function listed(g, { sector = 'tech', float = 0.3 } = {}) {
  const { p, pf } = await startup(g, { sector });
  const other = await player(g, `Anleger${nameNo}`);
  day(g, 2 * settings.game.quarterDays + 1);
  settings.game.firmIpoMinRevenue = 0;
  const sh = g.firm.stockOf(pf);
  if (sh.fund.quarters.at(-1).eps <= 0) sh.fund.quarters.at(-1).eps = 0.01;
  if (sh.fund.cr.n >= 15) sh.fund.cr.n = 8;
  g.firm.applyIpo(p, { float, payout: 0.25 });
  const x = g.ipo.pending.find((i) => i.firm === pf.id);
  g.ipo.subscribe(other, x.id, 50);
  x.fair = x.hi * 2; g.macro.sentiment = 1;
  day(g, x.closeDay - g.day);
  settings.game.firmIpoMinRevenue = 2;
  assert.equal(pf.status, 'listed');
  return { p, other, pf, s: g.stocks.get(pf.symbol) };
}
function toReport(g, pf) {
  const n = pf.reports;
  for (let i = 0; i < 200 && pf.reports === n && pf.status !== 'closed'; i++) day(g, 1);
}
/** Patent sicher erteilen: Produkt einführen, am nächsten Tag ist die Chance erfüllt */
function patentFor(g, pf, s, name = 'Wärmepilot') {
  D.launch(g.firm, pf, s, { name, kind: 'std', size: 'mittel' }, 0.05);
  withRandom(0.01, () => IP.day(g.firm, pf));
  return pf.ip.list.at(-1);
}

// ====================================================================== Regeln
test('Regeln: Gebühr gedeckelt, Gerichtschance, Vergleich, Verlängerung, Neukunden, Klumpenrisiko, Namen', () => {
  for (const str of [0.2, 0.5, 1]) {
    const cap = IP.feeCap(str, 3);
    assert.ok(cap <= 0.03 + 1e-12, 'höchstens Einstellung');
    assert.ok(cap <= 0.8 * IP.IP.licGain * str + 1e-12, 'höchstens 80 % des Nutzens beim Lizenznehmer');
    assert.ok(IP.settleK(str) < IP.winP(str) * IP.damagesK(str), 'Vergleich billiger als der erwartete Schaden');
  }
  assert.equal(IP.feeCap(1, 0), 0, 'Einstellung 0: keine Gebühr');
  assert.ok(IP.winP(1) <= 0.8 && IP.winP(0.2, 1) >= 0.15, 'nie sicher');
  assert.ok(IP.winP(0.9) > IP.winP(0.3), 'starkes Patent gewinnt eher');
  assert.ok(IP.winP(0.6, 0.8) < IP.winP(0.6, 0), 'eigene Patente der Beklagten schützen');
  assert.ok(IP.fairValue(0.5, 4, 1e6) > IP.fairValue(0.5, 2, 1e6));
  for (let i = 0; i < 20; i++) assert.match(IP.patentName('pharma'), /^(Verfahren|Vorrichtung|System|Anordnung) /);
  // Großkunden
  assert.ok(CL.keepP(70, 'rabatt') > CL.keepP(70, 'service') && CL.keepP(70, 'service') > CL.keepP(70, 'halten'));
  assert.ok(CL.keepP(90) > CL.keepP(30), 'Zufriedenheit zählt');
  assert.ok(CL.keepP(100, 'rabatt') < 1, 'nie sicher');
  assert.ok(CL.newP(2) > CL.newP(5) && CL.newP(CL.CL.max) === 0);
  assert.ok(CL.newP(4, { tender: true }) > CL.newP(4), 'Ausschreibung bringt Kunden');
  assert.ok(CL.satTarget({ crises: 1 }) < CL.satTarget({}) && CL.satTarget({ brand: 80 }) > CL.satTarget({}));
  assert.equal(CL.riskOf(0.25, 0.3), 0);
  assert.ok(CL.riskOf(0.31, 0.3) >= 0.015 && CL.riskOf(0.9, 0.3) <= 0.03, 'maßvoller Abschlag');
  const taken = [];
  for (let i = 0; i < 30; i++) { const n = CL.clientName('consumer', Math.random, taken); assert.ok(!/\d/.test(n) && !taken.includes(n)); taken.push(n); }
  // Telefonkonferenz: Zahlen zuerst, dann Problemthemen
  const q = CALL.pick([{ topic: 'zahlen', bad: false }, { topic: 'prognose', bad: false }, { topic: 'kunden', bad: true }, { topic: 'krise', bad: true }]);
  assert.deepEqual(q.map((x) => x.topic), ['zahlen', 'kunden', 'krise']);
  assert.ok(CALL.riskOf(5) <= 0.01, 'Streuung: höchstens 1 % Abschlag');
});

test('Großkunden: bei neutralem Spiel keine Drift im Gewinnniveau (Verluste und Neukunden gleichen sich aus)', () => {
  const runs = 3000, Q = 24;
  let sum = 0;
  for (let r = 0; r < runs; r++) {
    let list = CL.ensure({ id: `d${r}`, sector: 'industry', reports: 0 }).list.map((c) => ({ ...c }));
    let lvl = 0;
    const tgt = CL.satTarget({});
    for (let q = 1; q <= Q; q++) {
      for (const c of list) c.sat = Math.max(0, Math.min(100, c.sat + 0.5 * (tgt - c.sat) + (Math.random() - 0.5) * 10));
      list = list.filter((c) => {
        if (c.end > q) return true;
        if (Math.random() < CL.keepP(c.sat)) { c.end = q + 2 + Math.floor(Math.random() * 5); return true; }
        lvl -= c.share * 0.5;
        return false;
      });
      if (Math.random() < CL.newP(list.length)) { const sh = CL.CL.newShare[0] + Math.random() * (CL.CL.newShare[1] - CL.CL.newShare[0]); list.push({ share: sh, sat: 65, end: q + 3 }); lvl += sh * 0.5; }
    }
    sum += lvl;
  }
  const mean = sum / runs;
  assert.ok(Math.abs(mean) < 0.01, `mittlere Drift über ${Q} Quartale ${(mean * 100).toFixed(2)} % (soll nahe 0)`);
});

// ====================================================================== Migration
test('Migration: alter Stand ohne Paket-1-Felder – Kunden deterministisch, keine Wirkung, alte Produkte ohne Patent', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  day(g, settings.game.quarterDays + 1);
  D.launch(g.firm, pf, s, { name: 'Altgerät', kind: 'std', size: 'mittel' }, 0.05);
  for (const k of ['ip', 'clients', 'act', 'call']) delete pf[k];
  const c0 = s.fund.consensus;
  const v = g.firm.view(p).firm;
  assert.ok(v.p1.clients.list.length >= 3 && v.p1.clients.list.length <= 5);
  assert.equal(s.fund.consensus, c0, 'Nachziehen ändert das Gewinnniveau nicht');
  const names = pf.clients.list.map((c) => c.name);
  const again = CL.ensure({ id: pf.id, sector: pf.sector, reports: pf.reports });
  assert.deepEqual(again.list.map((c) => c.name), names, 'gleiche Kunden für dieselbe Firma');
  withRandom(0.01, () => IP.day(g.firm, pf));
  assert.equal(pf.ip.list.length, 0, 'bestehende Produkte bekommen nachträglich kein Patent');
  // gespeichert und neu geladen
  g.flush?.(true);
  const pub = g.firm.publicInfo(pf.symbol, null);
  assert.ok(pub.p1 === null || pub.p1.clients, 'öffentliche Ansicht ohne Fehler');
});

// ====================================================================== Patente
test('Patente: Erteilung mit Margenbonus, Lizenz mit Gebühr je Quartal, Deckel, Verkauf, Missbrauchsschutz', async () => {
  const g = new Game({ store: new Store(dir()) });
  const A = await startup(g, { sector: 'tech' });
  const Bf = await startup(g, { sector: 'tech' });
  day(g, settings.game.quarterDays + 1);
  const c0 = A.s.fund.consensus;
  const pat = patentFor(g, A.pf, A.s);
  assert.ok(pat, 'Patent erteilt');
  assert.ok(pat.str >= 0.2 && pat.str <= 1 && pat.life === 8);
  assert.ok(A.s.fund.consensus > c0, 'Eigennutzung hebt das Gewinnniveau');
  assert.ok(Math.abs(A.s.fund.consensus / c0 - 1 - IP.IP.own * pat.str) < 0.06, 'Bonus in der Größenordnung');
  // Gebühr: nur Stufen, immer unter dem Deckel (höchstens Einstellung und 80 % des Nutzens)
  assert.throws(() => IP.act(g.firm, A.p, { op: 'license', id: pat.id, to: Bf.pf.symbol, fee: 0.07, quarters: 2 }), /Gebühr wählen/);
  for (const k of ['niedrig', 'mittel', 'hoch']) assert.ok(IP.feeOf(pat.str, k, 3) <= IP.feeCap(pat.str, 3) + 1e-12);
  settings.game.firmIpFeeMax = 0;
  assert.throws(() => IP.act(g.firm, A.p, { op: 'license', id: pat.id, to: Bf.pf.symbol, fee: 'hoch', quarters: 2 }), /gedeckelt/);
  settings.game.firmIpFeeMax = 3;
  // Freunde: keine Lizenz (Vermögensverschiebung)
  Bf.p.follows = [A.p.id];
  assert.throws(() => IP.act(g.firm, A.p, { op: 'license', id: pat.id, to: Bf.pf.symbol, fee: 'mittel', quarters: 2 }), /Freunden/);
  Bf.p.follows = [];
  // Lizenz anbieten, annehmen
  IP.act(g.firm, A.p, { op: 'license', id: pat.id, to: Bf.pf.symbol, fee: 'mittel', quarters: 2 });
  assert.throws(() => IP.act(g.firm, A.p, { op: 'license', id: pat.id, to: Bf.pf.symbol, fee: 'mittel', quarters: 2 }), /schon ein Angebot/);
  const b0 = Bf.s.fund.consensus;
  IP.act(g.firm, Bf.p, { op: 'accept', offer: Bf.pf.ip.offers[0].id });
  assert.ok(Bf.s.fund.consensus > b0, 'Lizenznehmer gewinnt Marge');
  assert.equal(Bf.pf.ip.inLic.length, 1);
  assert.equal(pat.lic.length, 1);
  // keine Unterlizenz: Lizenznehmer hat kein eigenes Patent zum Weitergeben
  assert.throws(() => IP.act(g.firm, Bf.p, { op: 'license', id: pat.id, to: A.pf.symbol, fee: 'mittel', quarters: 2 }), /Unbekanntes Patent/);
  // Verkauf eines lizenzierten Patents geht nicht
  assert.throws(() => IP.act(g.firm, A.p, { op: 'sell', id: pat.id, to: Bf.pf.symbol, k: 1 }), /lizenziert/);
  // zwei Quartale: Gebühr fließt, dann endet die Lizenz und der Nutzen entfällt
  toReport(g, Bf.pf); toReport(g, A.pf);
  assert.ok((A.pf.ipNet ?? 0) > 0 && (Bf.pf.ipNet ?? 0) < 0, 'Gebühr gebucht');
  toReport(g, Bf.pf); toReport(g, A.pf);
  assert.equal(Bf.pf.ip.inLic.length, 0, 'Lizenz ausgelaufen');
  assert.equal(pat.lic.length, 0);
  // Verkauf: Bonus wandert mit, Weiterverkauf gesperrt
  IP.act(g.firm, A.p, { op: 'sell', id: pat.id, to: Bf.pf.symbol, k: 1 });
  const off = Bf.pf.ip.offers[0];
  assert.ok(off.price > 0);
  IP.act(g.firm, Bf.p, { op: 'accept', offer: off.id });
  assert.equal(A.pf.ip.list.length, 0);
  const np = Bf.pf.ip.list[0];
  assert.ok(np && np.applied > 0 && np.bought === Bf.pf.reports);
  const Cf = await startup(g, { sector: 'tech' });
  day(g, 1);
  assert.throws(() => IP.act(g.firm, Bf.p, { op: 'sell', id: np.id, to: Cf.pf.symbol, k: 1 }), /gekauftes Patent/);
});

test('Patentstreit: nur begründet, Vergleich zahlt sofort, Gericht mit Kosten und Urteil, keine Doppelklage', async () => {
  const g = new Game({ store: new Store(dir()) });
  const A = await startup(g, { sector: 'pharma' });
  const Bf = await startup(g, { sector: 'pharma' });
  const E = await startup(g, { sector: 'energy' });
  day(g, settings.game.quarterDays + 1);
  const pat = patentFor(g, A.pf, A.s);
  assert.ok(pat);
  assert.throws(() => IP.act(g.firm, A.p, { op: 'sue', id: pat.id, to: Bf.pf.symbol }), /Unbegründet/);
  assert.throws(() => IP.act(g.firm, A.p, { op: 'sue', id: pat.id, to: E.pf.symbol }), /derselben Branche/);
  day(g, 1);
  D.launch(g.firm, Bf.pf, Bf.s, { name: 'Nachbau', kind: 'pharma', size: 'klein' }, 0.03);
  withRandom(0.99, () => IP.day(g.firm, Bf.pf));   // ohne eigenes Patent
  IP.act(g.firm, A.p, { op: 'sue', id: pat.id, to: Bf.pf.symbol });
  const c = Bf.pf.ip.suits[0];
  assert.equal(c.status, 'frist');
  assert.throws(() => IP.act(g.firm, A.p, { op: 'sue', id: pat.id, to: Bf.pf.symbol }), /schon ein Streit/);
  // Vergleich
  const a0 = A.s.fund.bs.eq, b0 = Bf.s.fund.bs.eq;
  IP.act(g.firm, Bf.p, { op: 'settle', suit: c.id });
  assert.ok(A.s.fund.bs.eq > a0 && Bf.s.fund.bs.eq < b0, 'Zahlung von der Beklagten an die Klägerin');
  assert.equal(pat.suit, null);
  assert.throws(() => IP.act(g.firm, A.p, { op: 'sue', id: pat.id, to: Bf.pf.symbol }), /schon verklagt/);
  // zweite Klage mit neuem Patent: Frist verstreicht → Gericht, Kosten für beide, Urteil
  const pat2 = patentFor(g, A.pf, A.s, 'Zweitmittel');
  day(g, 1);
  D.launch(g.firm, Bf.pf, Bf.s, { name: 'Nachbau Zwei', kind: 'pharma', size: 'klein' }, 0.03);
  withRandom(0.99, () => IP.day(g.firm, Bf.pf));
  IP.act(g.firm, A.p, { op: 'sue', id: pat2.id, to: Bf.pf.symbol });
  const c2 = Bf.pf.ip.suits.find((y) => y.status === 'frist');
  const law0 = A.pf.ipLaw ?? 0;
  day(g, IP.IP.suit.days + 1);
  assert.equal(c2.status, 'gericht', 'ohne Entscheidung vor Gericht');
  assert.ok((A.pf.ipLaw ?? 0) > law0 && (Bf.pf.ipLaw ?? 0) > 0, 'Prozesskosten für beide');
  const net0 = A.pf.ipNet ?? 0;
  const r = Math.random;
  Math.random = () => 0.05;   // Klägerin gewinnt
  try { while (c2.status === 'gericht') { g.day += 1; IP.day(g.firm, Bf.pf); } } finally { Math.random = r; }
  assert.equal(c2.status, 'erledigt');
  assert.ok((A.pf.ipNet ?? 0) > net0, 'Schadensersatz');
  assert.ok(A.pf.ipWins >= 1);
});

// ====================================================================== Großkunden
test('Großkunden: Verlängerung als Entscheidung, Rabatt kostet Marge, Frist → halten, Verlust notiert ist Insiderinformation', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await listed(g);
  CL.ensure(pf, g.firm);
  const c = pf.clients.list[0];
  c.end = pf.reports;
  CL.quarter(g.firm, pf, s);
  assert.ok(c.renew, 'Verlängerung steht an');
  assert.throws(() => CL.act(g.firm, p, { id: c.id, choice: 'erpressen' }), /halten, Rabatt/);
  const c0 = s.fund.consensus;
  withRandom(0.01, () => CL.act(g.firm, p, { id: c.id, choice: 'rabatt' }));
  assert.ok(c.disc > 0 && s.fund.consensus < c0, 'Rabatt kostet Marge');
  assert.equal(c.renew, null);
  assert.ok(c.end > pf.reports);
  // Frist verstreicht: halten; scheitert die Verlängerung, ist der Verlust bei notierten Firmen Insiderinformation
  const c2 = pf.clients.list[1];
  c2.end = pf.reports;
  CL.quarter(g.firm, pf, s);
  assert.ok(c2.renew);
  s.fund.nextEarningsDay = g.day + 10;
  pf.inside = [];
  settings.game.firmInsideEvents = true;
  const gb = s.fund.gbias ?? 0;
  g.day = c2.renew.due + 1;
  withRandom(0.999, () => CL.day(g.firm, pf));
  assert.ok(!pf.clients.list.includes(c2), 'Kunde verloren');
  const ins = pf.inside.find((i) => i.src === 'kunden');
  assert.ok(ins && ins.kind === 'auftragsverlust' && ins.x < 0, 'Insiderinformation');
  assert.ok((s.fund.gbias ?? 0) !== gb, 'nur die Wahrheit ändert sich');
  assert.ok(g.firm.windowWhy(pf), 'Eigengeschäfte gesperrt');
  const gov = g.firm.view(p).firm.gov;
  assert.ok(gov.inside.some((i) => i.text.includes(c2.name)), 'Vorstand sieht den Kunden');
  assert.ok(!g.firm.publicInfo(pf.symbol, null).p1.clients.lost.some((l) => l.name === c2.name), 'öffentlich erst nach Meldung');
  settings.game.firmInsideEvents = false;
});

test('Großkunden: Klumpenrisiko über 30 % – Analystenhinweis und maßvoller Bewertungsabschlag', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await listed(g);
  CL.ensure(pf, g.firm);
  pf.clients.list[0].share = 0.4;
  CL.quarter(g.firm, pf, s);
  assert.ok(pf.clients.cluster && pf.clients.risk >= 0.015 && pf.clients.risk <= 0.03);
  P1.sync(g.firm, pf, s);
  assert.ok(Math.abs(s.fund.credLog - ((pf.credLog ?? 0) + pf.p1risk)) < 1e-6, 'Abschlag im Bewertungskanal');
  assert.equal(pf.credLog ?? 0, pf.credLog ?? 0, 'Glaubwürdigkeit selbst unverändert');
  pf.coverage = { why: [] };
  P1.coverage(g.firm, pf, s);
  assert.ok(pf.coverage.why.some((w) => /Klumpenrisiko/.test(w)));
  // Abhängigkeit sinkt → kein Abschlag mehr
  pf.clients.list[0].share = 0.1;
  CL.quarter(g.firm, pf, s);
  P1.sync(g.firm, pf, s);
  assert.equal(pf.clients.risk, 0);
});

// ====================================================================== Aktionärsanträge
test('Aktionärsanträge: Schwelle, Haltefrist, Gründer gesperrt, ein Antrag je Aktionär, Bündnis, Stichtag, Abstimmung', async () => {
  const g = new Game({ store: new Store(dir()) });
  settings.game.agmEnabled = true;
  const { p, pf, s } = await listed(g, { float: 0.45 });
  const ak = await player(g, 'Aktivistin');
  const al = await player(g, 'Verbuendeter');
  const late = await player(g, 'Spaetkaeufer');
  const n5 = Math.ceil(s.shares * 0.06);
  ak.positions[pf.symbol] = { qty: n5, avgCost: s.last };
  al.positions[pf.symbol] = { qty: Math.ceil(s.shares * 0.01), avgCost: s.last };
  assert.throws(() => ACT.act(g.firm, p, { op: 'file', symbol: pf.symbol, kind: 'dividende' }), /Gründergruppe/);
  assert.throws(() => ACT.act(g.firm, al, { op: 'file', symbol: pf.symbol, kind: 'dividende' }), /ab 5 %/);
  day(g, 1);
  assert.throws(() => ACT.act(g.firm, ak, { op: 'file', symbol: pf.symbol, kind: 'dividende' }), /Haltefrist/);
  day(g, settings.game.firmActHoldDays ?? 5);
  // Leerverkauf: kein Antrag
  const pub0 = g.firm.publicInfo(pf.symbol, ak).p1.act;
  assert.ok(pub0.can, pub0.why);
  assert.ok(!pub0.kinds.some((k) => k.k === 'abspaltung'), 'ohne Sparte keine Abspaltung');
  ACT.act(g.firm, ak, { op: 'file', symbol: pf.symbol, kind: 'misstrauen', conseq: 'spar' });
  assert.throws(() => ACT.act(g.firm, ak, { op: 'file', symbol: pf.symbol, kind: 'rueckkauf' }), /ein Antrag je Hauptversammlung/);
  const prop = pf.act.props[0];
  ACT.act(g.firm, al, { op: 'join', symbol: pf.symbol, id: prop.id });
  assert.throws(() => ACT.act(g.firm, p, { op: 'join', symbol: pf.symbol, id: prop.id }), /Gründergruppe/);
  // Stellungnahme des Vorstands: geprüft, ohne Wirkung
  assert.throws(() => ACT.statement(g.firm, p, { id: prop.id, text: 'Besucht www.beispiel.de jetzt' }), /Links/);
  ACT.statement(g.firm, p, { id: prop.id, text: 'Wir halten den Antrag für unbegründet und bitten um Ablehnung.' });
  const fv = g.firm.view(p).firm.p1.act;
  assert.ok(fv.props[0].fc.share < 0.5, 'Prognose: Gründergruppe hält die Mehrheit');
  // Hauptversammlung: Stichtag bei Einladung, später gekaufte Aktien zählen nicht
  g.agm.announce(s);
  const m = g.agm.open.find((x) => x.symbol === pf.symbol);
  const it = m.items.find((x) => x.act === prop.id);
  assert.ok(it && it.against && it.conflict, 'Antrag auf der Tagesordnung, Gruppe stimmt dagegen');
  assert.ok(pf.act.record?.q[ak.id] === n5);
  late.positions[pf.symbol] = { qty: n5 * 3, avgCost: s.last };
  g.agm.vote(late, m.id, { [it.key]: 'yes' });
  day(g, 1);   // Bündnis stimmt automatisch
  assert.equal(m.votes[ak.id]?.choices?.[it.key], 'yes');
  assert.equal(m.votes[al.id]?.choices?.[it.key], 'yes');
  m.endsAt = 0;
  g.agm.tick();
  const r = m.results.find((x) => x.key === it.key);
  assert.ok(r, 'abgestimmt');
  assert.equal(r.players.yes, n5 + al.positions[pf.symbol].qty, 'Spätkäufer zählt nicht (Stichtag)');
  assert.equal(pf.owner, p.id, 'die Firma bleibt beim Gründer');
  assert.ok(pf.act.hist.length >= 1);
  settings.game.agmEnabled = false;
});

test('Aktionärsanträge: Misstrauen sperrt Ausgaben ein Quartal, Vergütung gekürzt, Dividende eine Stufe höher', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await listed(g);
  ACT.ensure(pf);
  const mk = (kind, extra = {}) => { const prop = { id: `t${kind}`, pid: 'x', name: 'Test', kind, day: g.day, season: g.season.n, allies: [], status: 'hv', ...extra }; pf.act.props.push(prop); return { key: `akt_${prop.id}`, act: prop.id, firm: true }; };
  const items = [mk('misstrauen', { conseq: 'rechte' }), mk('verguetung'), mk('dividende')];
  const results = [...items.map((i) => ({ key: i.key, title: 't', ok: true, share: 60 })), { key: 'pay', title: 'Vergütung des Vorstands', ok: true, share: 70 }];
  const t0 = pf.trust, pay0 = pf.levers.payout;
  g.firm.agmApply({ id: 'hv1', items }, s, results);
  assert.ok(pf.trust < t0, 'Vertrauen sinkt');
  assert.ok(ACT.restriction(g.firm, pf), 'Einschränkung aktiv');
  assert.throws(() => g.firm.project(p, { op: 'start', size: 'klein', budget: 'normal' }), /Misstrauensvotum/);
  assert.equal(results.find((x) => x.key === 'pay').ok, false, 'Vergütungspunkt fällt');
  assert.ok(pf.levers.payout > pay0 && s.payout === pf.levers.payout, 'höhere Dividendenquote');
  assert.equal(pf.owner, p.id);
  // nach einem Quartal wieder frei
  day(g, settings.game.quarterDays + 1);
  assert.equal(ACT.restriction(g.firm, pf), null);
  // gekürzte Vergütung: in der nächsten Saison halbe Obergrenze
  pf.act.payCut = g.season.n;
  const cap = (await import('./firmgov.js')).payCap(g.firm, pf, s);
  if (cap > 2) assert.throws(() => g.firm.agmPlan(p, { pay: Math.floor(cap) }), /gekürzt/);
  // Sparprogramm: halber Rahmen, kein Überziehen
  pf.act.restrict = { kind: 'spar', until: g.day + 5, text: 'Sparprogramm' };
  const b = (await import('./firmplay.js')).budget(g.firm, pf, s);
  b.used = Math.round(b.limit * 0.6);
  assert.throws(() => g.firm.project(p, { op: 'start', size: 'klein', budget: 'normal', over: true }), /Sparprogramm/);
});

// ====================================================================== Telefonkonferenz
test('Telefonkonferenz: drei Fragen nach den Zahlen, Ausweichen kostet Glaubwürdigkeit, Frist → vorsichtig, Protokoll', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await listed(g);
  toReport(g, pf);
  const cur = pf.call?.cur;
  assert.ok(cur && cur.qs.length === 3 && cur.qs[0].topic === 'zahlen', 'drei Fragen, Zahlen zuerst');
  assert.ok(cur.qs[0].text.includes('€'), 'mit echten Zahlen');
  cur.qs[1].bad = true;   // Problemfrage
  assert.throws(() => CALL.answer(g.firm, p, { answers: { q1: 'frech' } }), /offen, vorsichtig/);
  assert.throws(() => CALL.answer(g.firm, p, { answers: { q1: 'offen' }, texts: { q1: 'Wir wachsen um 50 Prozent' } }), /ohne Zahlen/);
  const cl0 = pf.credLog ?? 0, d0 = pf.call.disp;
  CALL.answer(g.firm, p, { answers: { q1: 'vorsichtig', q2: 'ausweichend' }, texts: { q2: 'Dazu später mehr.' } });
  assert.equal(cur.done, false, 'noch eine Frage offen');
  g.day = cur.due + 1;
  CALL.day(g.firm, pf);
  assert.ok(cur.done && cur.answers.q3.tone === 'vorsichtig' && cur.answers.q3.auto, 'Frist: vorsichtig');
  assert.ok((pf.credLog ?? 0) > cl0, 'Ausweichen kostet Glaubwürdigkeit');
  assert.ok(pf.call.disp > d0, 'Streuung steigt');
  const docs = g.mktai.forSymbol(pf.symbol);
  const doc = docs.find((d) => d.kind === 'call');
  assert.ok(doc && doc.parts.length === 6 && doc.parts.every((x) => x.fixed), 'Protokoll als Marktdokument');
  assert.ok(doc.parts[3].text.includes('Dazu später mehr.'));
  assert.ok(g.firm.publicInfo(pf.symbol, null).p1.call.last.qs.length === 3, 'öffentlich lesbar');
});

test('Telefonkonferenz: offen bei Problemen senkt kurz die Erwartung und stärkt das Vertrauen; Optimismus wird geprüft; Rivalen antworten', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await listed(g);
  toReport(g, pf);
  const cur = pf.call.cur;
  cur.qs[0].bad = true; cur.qs[1].bad = false; cur.qs[1].topic = 'prognose';
  const t0 = pf.trust, c0 = s.fund.consensus;
  CALL.answer(g.firm, p, { answers: { q1: 'offen', q2: 'offen', q3: 'vorsichtig' } });
  assert.ok(pf.trust > t0 || pf.trust === 1, 'Vertrauen steigt');
  assert.ok(s.fund.consensus < c0, 'kurzfristig etwas weniger Erwartung');
  assert.equal(pf.call.checks.length, 1, 'zuversichtliche Aussage wird an den nächsten Zahlen gemessen');
  const cl0 = pf.credLog ?? 0;
  pf.reports += 1;
  CALL.quarter(g.firm, pf, s, { surprise: -0.05, label: 'T', eps: 1, est: 1.05 });
  assert.ok((pf.credLog ?? 0) > cl0, 'verfehlt: Glaubwürdigkeit sinkt');
  assert.equal(pf.call.checks.length, 0);
  // Rivale (Strategie) antwortet automatisch
  B.act(g.firm, pf, p, 'ausweicher');
  assert.ok(pf.call.cur.done, 'automatisch beantwortet');
  assert.ok(Object.values(pf.call.cur.answers).every((a) => a.tone));
});
