// Spielerfirmen, Schritt B (firmgov.js, firmbot.js): Ad-hoc-Meldungen, Insiderinformationen, Hauptversammlung, Lobby,
// Übernahme, Fusion, Rückzug, Insolvenz, Spielleitung, Rangliste/Ruhmeshalle, Rivalen als Gründer, Neuaufsetzen.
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
const M = await import('./firmmodel.js');
const G = await import('./firmgov.js');
const B = await import('./firmbot.js');
const { carryFirms } = await import('./prehistory.js');
const { N_C } = await import('./ratings.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmb-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { name: 'Nordlicht Werke', legal: 'AG', sector: 'tech', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let nameNo = 0;
const NAMES = ['Kiesel', 'Lindgrund', 'Moorfeld', 'Sandbach', 'Tannweg', 'Ulmenhof', 'Weidenau', 'Erlental', 'Fichtau', 'Hagebuche', 'Ilmgrund', 'Jochberg', 'Kranich'];

/** notierte Spielerfirma mit offenem Handelsfenster (Lock-up vorbei, Zahlen verarbeitet) */
async function listed(g, { sector = 'tech', float = 0.3, payout = 0.25, window = true } = {}) {
  const n = NAMES[nameNo++ % NAMES.length];
  const p = await player(g, `Chef${n}`);
  const other = await player(g, `Anleger${n}`);
  g.firm.found(p, { ...FOUND, name: `${n} Werke`, sector });
  const pf = g.firm.firmOf(p.id);
  day(g, 2 * settings.game.quarterDays + 1);
  settings.game.firmIpoMinRevenue = 0;
  const sh = g.firm.stockOf(pf);
  if (sh.fund.quarters.at(-1).eps <= 0) sh.fund.quarters.at(-1).eps = 0.01;
  if (sh.fund.cr.n >= 15) sh.fund.cr.n = 8;
  g.firm.applyIpo(p, { float, payout });
  const x = g.ipo.pending.find((i) => i.firm === pf.id);
  g.ipo.subscribe(other, x.id, 50);
  x.fair = x.hi * 2; g.macro.sentiment = 1;
  day(g, x.closeDay - g.day);
  settings.game.firmIpoMinRevenue = 2;
  assert.equal(pf.status, 'listed');
  const s = g.stocks.get(pf.symbol);
  if (window) {
    pf.lockUntil = g.day;
    day(g, s.fund.nextEarningsDay - g.day + 1);
    assert.equal(g.firm.windowWhy(pf), null, 'Handelsfenster offen');
  }
  return { p, other, pf, s };
}
/** Quartal bis zu den Zahlen vorspulen; surprise = echte Abweichung des Quartals (vor Prognose und Ad-hoc) */
function toEarnings(g, s, surprise = 0) {
  // die Hochrechnung (f.pre) ist ab drei Tagen vor den Zahlen fest – der Test legt sie selbst fest
  const pre = () => { s.fund.pre = { surprise, drift: 0, cutF: 1 }; const pf = g.firm.bySymbol(s.symbol); if (pf) { pf.preDay = null; pf.proj = null; } };
  while (s.fund.nextEarningsDay - g.day > 3) day(g, 1);
  pre();
  const end = s.fund.nextEarningsDay;
  while (g.day < end) { day(g, 1); if (s.fund.pre) s.fund.pre.surprise = surprise; }
}

test('Ad-hoc: nur Bausteine, Konsens statt Kurs, Grenze je Quartal, Wertung neutral, gedeckt', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, other, pf, s } = await listed(g);
  assert.throws(() => g.firm.adhoc(p, { kind: 'freitext', size: 'leicht' }), /Baustein/);
  assert.throws(() => g.firm.adhoc(p, { kind: 'grossauftrag', size: 'riesig' }), /Größe/);
  assert.throws(() => g.firm.adhoc(other, { kind: 'grossauftrag', size: 'leicht' }), /keine Firma/);
  const c0 = s.fund.consensus, unit0 = g.firm.unitPrice(pf), trust = pf.trust;
  g.firm.adhoc(p, { kind: 'grossauftrag', size: 'stark' });
  const a = pf.adhoc[0];
  assert.equal(a.status, 'open');
  assert.ok(Math.abs(a.eff - 0.2 * trust) < 1e-3, 'Wirkung = Größe × Vertrauen');
  assert.ok(Math.abs(s.fund.consensus / c0 - (1 + a.eff)) < 1e-3, 'Konsens verschoben');
  assert.ok(g.firm.unitPrice(pf) <= unit0 * 1.0001, 'die Meldung hebt den Beteiligungswert nicht');
  assert.ok(g.news.some((n) => /^Ad-hoc-Meldung: .*Großauftrag|gewinnt einen Großauftrag/.test(n.title)));
  assert.match(g.firm.windowWhy(pf), /Ad-hoc-Meldung/, 'am Tag der Meldung kein Eigengeschäft');
  g.firm.adhoc(p, { kind: 'kooperation', size: 'leicht' });
  assert.throws(() => g.firm.adhoc(p, { kind: 'produkt', size: 'leicht' }), /Höchstens 2/);
  // Zahlen decken die Meldungen (Quartal wirklich 25 % besser)
  const notices = (pf.notices ?? []).length;
  toEarnings(g, s, 0.25);
  assert.equal(pf.adhoc[0].status, 'covered');
  assert.equal(pf.adhoc[1].status, 'covered');
  assert.equal((pf.notices ?? []).length, notices, 'kein Hinweis der Aufsicht');
  assert.equal(pf.qAdj, 1, 'Quartalsanteil zurückgesetzt');
  assert.equal(g.firm.publicInfo(pf.symbol).adhoc.length, 2);
});

test('Ad-hoc-Missbrauch: nicht gedeckt → Hinweis, Glaubwürdigkeit, Bußgeld auf Eigengeschäft', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await listed(g);
  const trust0 = pf.trust, cred0 = pf.credLog ?? 0;
  g.firm.adhoc(p, { kind: 'grossauftrag', size: 'stark' });
  day(g, 1);
  assert.equal(g.firm.windowWhy(pf), null);
  const q = 1000;
  g.firm.deal(p, { side: 'sell', qty: q });
  assert.equal(pf.dd[0].pid, p.id);
  assert.equal(g.firm.publicInfo(pf.symbol).dd[0].pid, undefined, 'Spieler-ID bleibt intern');
  const cash = p.cash;
  toEarnings(g, s, 0);
  const a = pf.adhoc[0];
  assert.equal(a.status, 'uncovered');
  assert.ok(pf.trust < trust0, 'Vertrauen sinkt');
  assert.ok(pf.credLog > cred0, 'Bewertungsabschlag');
  const n = pf.notices[0];
  assert.equal(n.kind, 'adhoc');
  assert.ok(n.fine > 0, 'Bußgeld');
  assert.ok(p.cash < cash, 'Bußgeld abgebucht');
  assert.ok(g.news.some((x) => x.source === G.AUTHORITY), 'öffentlicher Hinweis');
  assert.ok((p.compliance?.fines ?? 0) >= 1);
  // weitere Hinweise (z. B. zufällige Insiderinformation, verspätete Meldung) sind hier nicht Gegenstand
  assert.equal(g.firm.publicInfo(pf.symbol).notices.filter((x) => x.kind === 'adhoc').length, 1);
});

test('Gewinnwarnung: Pflicht bei schlechter Hochrechnung, verspätet → Hinweis; rechtzeitig → kein Hinweis', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await listed(g);
  // Ohne Warnung: Hochrechnung −20 %, Zahlen −20 % → Hinweis
  toEarnings(g, s, -0.2);
  assert.equal(pf.notices?.[0]?.kind, 'late', 'verspätete Gewinnwarnung');
  // Nächstes Quartal: der Vorstand warnt nach der Hochrechnung
  while (s.fund.nextEarningsDay - g.day > 3) day(g, 1);
  s.fund.pre = { surprise: -0.2, drift: 0, cutF: 1 };
  pf.preDay = null;
  day(g, 1);
  assert.ok(pf.preDay != null && pf.proj <= M.LATE_WARN, 'Hochrechnung liegt vor');
  assert.match(g.firm.windowWhy(pf), /Hochrechnung|Handelssperre|schon entschieden|Handelsfenster/);
  const v = g.firm.view(p).firm.gov;
  assert.ok(v.proj?.duty, 'Pflicht zur Gewinnwarnung angezeigt');
  g.firm.adhoc(p, { kind: 'warnung', size: 'stark' });
  const before = pf.notices.length;
  const end = s.fund.nextEarningsDay;
  while (g.day < end) { day(g, 1); if (s.fund.pre) s.fund.pre.surprise = -0.2; }
  assert.equal(pf.notices.length, before, 'rechtzeitig gewarnt: kein neuer Hinweis');
  assert.equal(pf.adhoc[0].status, 'covered');
});

test('Insiderinformation sperrt Eigengeschäfte bis zur Meldung', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await listed(g);
  settings.game.firmInsideEvents = true;
  const rnd = Math.random;
  const gb0 = s.fund.gbias ?? 0, c0 = s.fund.consensus;
  try { Math.random = () => 0; G.insiderDay(g.firm, pf, s); } finally { Math.random = rnd; settings.game.firmInsideEvents = false; }
  assert.equal(pf.inside.length, 1);
  const i = pf.inside[0];
  assert.equal(i.kind, 'grossauftrag');
  assert.equal(s.fund.consensus, c0, 'Konsens unverändert – nur die Wahrheit ändert sich');
  assert.notEqual(s.fund.gbias ?? 0, gb0);
  assert.match(g.firm.windowWhy(pf), /Insiderinformation/);
  assert.throws(() => g.firm.deal(p, { side: 'sell', qty: 10 }), /Insiderinformation/);
  assert.equal(g.firm.view(p).firm.gov.inside.length, 1, 'Gründer sieht die Information');
  assert.equal(g.firm.publicInfo(pf.symbol).inside, undefined, 'öffentlich unsichtbar');
  g.firm.adhoc(p, { kind: 'grossauftrag', size: M.sizeFor(i.x) });
  assert.ok(pf.inside[0].published);
  day(g, 1);
  assert.equal(g.firm.windowWhy(pf), null);
});

test('Hauptversammlung: Anträge, Gründergruppe stimmt, Interessenkonflikt, Vergütung, Entlastung', async () => {
  const g = new Game({ store: new Store(dir()) });
  settings.game.agmEnabled = true;
  const { p, other, pf, s } = await listed(g, { float: 0.3 });
  const cap = G.payCap(g.firm, pf, s);
  assert.ok(cap > 0 && cap <= settings.game.firmPayMax);
  assert.throws(() => g.firm.agmPlan(p, { pay: cap + 1 }), /Vergütung höchstens/);
  assert.throws(() => g.firm.agmPlan(p, { dividend: 0.5 }), /Ungültige/);
  assert.throws(() => g.firm.agmPlan(other, { pay: 10 }), /keine Firma/);
  g.firm.agmPlan(p, { dividend: 0.02, split: 2, pay: Math.min(cap, 300), convene: true });
  const m = g.agm.open.find((x) => x.symbol === pf.symbol);
  assert.ok(m, 'Hauptversammlung einberufen');
  assert.deepEqual(m.items.map((i) => i.key), ['dividend', 'split', 'pay', 'discharge']);
  assert.ok(m.items.every((i) => i.firm && i.impact === 0), 'kein Kurshebel');
  const w = g.firm.agmWeights(s);
  assert.ok(w.group > 0.6 && w.cof === 0);
  const cash = p.cash, pay = m.items.find((i) => i.key === 'pay').pay;
  m.endsAt = 0;
  g.agm.tick();
  const r = Object.fromEntries(m.results.map((x) => [x.key, x]));
  assert.ok(r.dividend.ok && r.dividend.share >= w.group * 100 - 1e-6, 'Gründergruppe trägt die Sonderdividende');
  assert.equal(r.pay.group, 0, 'Vergütung: Gründer stimmt nicht mit');
  assert.ok(g.splits.pendingOf(pf.symbol), 'Split angekündigt');
  if (r.pay.ok) {
    assert.ok(p.cash >= cash + pay - 1e-6, 'Vergütung gezahlt');
    assert.equal(pf.payTotal, pay);
    assert.ok(g.news.some((n) => /Vorstandsvergütung/.test(n.title)), 'öffentlich');
  }
  assert.ok(pf.lastAgm?.results.length === 4);
  assert.equal(pf.agmPlan, null);
  assert.throws(() => g.firm.agmPlan(p, { pay: 10, convene: true }), /schon getagt/);
  // verweigerte Entlastung kostet Glaubwürdigkeit
  const t0 = pf.trust, r0 = pf.refused ?? 0;   // die echte HV kann die Entlastung schon verweigert haben
  g.firm.agmApply({ id: 'x', items: [] }, s, [{ key: 'discharge', title: 'Entlastung des Vorstands', ok: false, share: 30 }]);
  assert.ok(pf.trust < t0);
  assert.equal(pf.refused, r0 + 1);
  settings.game.agmEnabled = false;
});

test('Paket 5: Hauptversammlung einmal je Geschäftsjahr, Aufsichtsrat nach dem Börsengang mit Aktionären, Mitglieder der Firma genehmigen sofort', async () => {
  const g = new Game({ store: new Store(dir()) });
  settings.game.agmEnabled = true;
  try {
    const { p, other, pf, s } = await listed(g, { float: 0.3 });
    // Aufsichtsrat: der Zeichner hält Aktien, ab dem Mindestwert hat er einen Sitz statt eines Mitglieds der Firma
    const a = g.firm.view(p).firm.ar;
    assert.ok(a && a.rows.length === 3, 'drei Sitze');
    const human = a.rows.filter((r) => r.human);
    assert.equal(human.length, G.arSeats(g.firm, pf, s).rows.filter((r) => r.human).length);
    if (human.length) assert.ok(human.every((r) => r.pay === 0) && human.some((r) => r.name === other.name), 'Aktionäre ohne Vergütung');
    // Hauptversammlung: einmal je Geschäftsjahr
    g.firm.agmPlan(p, { convene: true });
    const m = g.agm.open.find((x) => x.symbol === pf.symbol);
    assert.ok(m);
    m.endsAt = 0;
    g.agm.tick();
    assert.equal(pf.agmFy, Math.floor(pf.reports / 4));
    assert.equal(g.firm.agmReady(s), false, 'im selben Geschäftsjahr keine zweite');
    assert.equal(g.firm.view(p).firm.agmYear.held, true);
    g.agm.state.held[pf.symbol] = -1;   // neue Saison simuliert
    assert.throws(() => g.firm.agmPlan(p, { convene: true }), /Geschäftsjahr/);
    // ohne menschliche Mitglieder: Mitglieder der Firma genehmigen sofort und stehen im Protokoll
    const log0 = (pf.boardLog ?? []).length;
    const keep = settings.game.firmBoardMinValue;
    settings.game.firmBoardMinValue = 1e12;
    try { assert.equal(g.firm.boardGate(pf, 'site', { open: 'nord' }, p), false); } finally { settings.game.firmBoardMinValue = keep; }
    assert.equal(pf.boardLog.length, Math.min(6, log0 + 1));
    assert.ok(pf.boardLog[0].npc && pf.boardLog[0].ok);
  } finally { settings.game.agmEnabled = false; }
});

test('Lobby: nur Gründer, nur eigene Branche, kostet Kasse und Ansehen, Register, Skandal, gedeckelte Wirkung', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, other, pf, s } = await listed(g);
  g.pol.newBill();
  const e = g.pol.pipeline.find((x) => ['lesung', 'ausschuss', 'abstimmung'].includes(x.stage));
  assert.ok(e, 'Vorlage im Parlament');
  e.bill.effects = { ...e.bill.effects, [pf.sector]: 0 };
  assert.throws(() => g.pol.lobby(p, e.id, -1), /Branche/);
  e.bill.effects[pf.sector] = -0.04;
  assert.throws(() => g.pol.lobby(other, e.id, -1), /Vorstand/);
  assert.throws(() => g.pol.lobby(p, e.id, 0), /dafür oder dagegen/);
  const eq0 = s.fund.bs.eq, rep0 = pf.rep ?? 60;
  g.pol.lobby(p, e.id, -1);
  assert.ok(s.fund.bs.eq < eq0, 'Firmenkasse zahlt');
  assert.ok(pf.rep < rep0, 'Ansehen sinkt');
  assert.equal(e.lobby[pf.id], -1);
  assert.throws(() => g.pol.lobby(p, e.id, -1), /schon im Lobbyregister/);
  const reg = g.pol.view(p.id).lobbyReg;
  assert.equal(reg[0].name, pf.name);
  assert.equal(g.firm.publicInfo(pf.symbol).lobby.length, 1);
  // Wirkung: Ausnahme vom belastenden Gesetz, gedeckelt
  assert.ok(Math.abs(g.firm.lobbyEffect(-0.04, -1) - (-0.04 + 0.012)) < 1e-9);
  assert.equal(g.firm.lobbyEffect(-0.2, -1), -0.2 + M.LOBBY_CAP);
  assert.equal(g.firm.lobbyEffect(-0.04, 1), -0.04, 'in die falsche Richtung wirkungslos');
  // Skandal erzwingen
  settings.game.firmLobbyScandal = 100;
  g.pol.newBill();
  const e2 = g.pol.pipeline.find((x) => x !== e && ['lesung', 'ausschuss', 'abstimmung'].includes(x.stage));
  if (e2) {
    e2.bill.effects = { ...e2.bill.effects, [pf.sector]: 0.03 };
    const c0 = pf.credLog ?? 0;
    g.pol.lobby(p, e2.id, 1);
    assert.equal(pf.scandals, 1);
    assert.ok(pf.credLog > c0, 'Kursabschlag über die Glaubwürdigkeit');
    assert.ok(g.news.some((n) => /Lobby-Skandal/.test(n.title)));
    assert.ok(g.pop.events.some((x) => x.kind === 'scandal'), 'Bevölkerung reagiert');
  }
  settings.game.firmLobbyScandal = 0;
});

test('Übernahme: Vorstand empfiehlt, Gründer dienen an, Firma endet, Aktie bleibt', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await listed(g, { sector: 'tech' });
  const o = g.corp.takeover(pf.symbol);
  assert.ok(o, 'Angebot');
  assert.equal(o.firm, pf.id);
  const p0 = o.p;
  assert.equal(p0, 0, 'ohne Andienung der Gründergruppe (über 50 %) kommt es nicht zustande');
  assert.throws(() => g.firm.respond(p, { rec: 'vielleicht' }), /annehmen oder ablehnen/);
  g.firm.respond(p, { rec: 'annehmen', tender: true });
  assert.ok(o.p > 0, 'mit Andienung möglich');
  assert.throws(() => g.firm.respond(p, { rec: 'ablehnen' }), /schon abgegeben/);
  assert.throws(() => g.firm.withdraw(p, { confirm: true }), /Übernahmeangebot|Handelsfenster/);
  const shares = pf.holders[p.id].shares, cash = p.cash;
  o.endDay = g.day;
  const rnd = Math.random;
  try { Math.random = () => 0; g.corp.newDay(); } finally { Math.random = rnd; }
  assert.equal(pf.status, 'closed');
  assert.equal(pf.ended.reason, 'uebernahme');
  assert.ok(Math.abs(pf.ended.paid - (shares * o.price) / pf.scale) < 1, 'Gründer erhält den Angebotspreis');
  assert.ok(p.cash > cash, 'Auszahlung (nach Abgeltungsteuer auf den Gewinn)');
  assert.equal(s.firm, undefined, 'Aktie ohne Gründerregister');
  assert.equal(g.firm.firmOf(p.id), null);
});

test('Fusion: Spielerfirma als Ziel, Gründergruppe stimmt nach Empfehlung, Ende mit Umtauschwert', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await listed(g, { sector: 'tech' });
  if (s.ipo) s.ipo.day -= 200;
  let d;
  try { d = g.merger.announce({ target: pf.symbol }); } catch (e) { if (/Kein passender Käufer/.test(e.message)) return; throw e; }
  assert.equal(d.target, pf.symbol);
  assert.equal(g.firm.view(p).firm.gov.offer.kind, 'fusion');
  assert.throws(() => g.firm.respond(p, { tender: true }), /Andienen geht nur/);
  g.firm.respond(p, { rec: 'ablehnen' });
  assert.equal(g.firm.mergerVote(d), false, 'Gründergruppe (über 50 %) lehnt ab');
  pf.offerRec = { id: d.id, rec: 'annehmen' };
  assert.equal(g.firm.mergerVote(d), true);
  const shares = pf.holders[p.id].shares, cash = p.cash;
  g.merger.complete(d);
  assert.equal(s.delisted?.reason, 'merger');
  day(g, 1);
  assert.equal(pf.status, 'closed');
  assert.equal(pf.ended.reason, 'fusion');
  assert.ok(Math.abs(pf.ended.paid - (shares * s.delisted.price) / pf.scale) < 1);
  assert.ok(p.cash > cash);
});

test('Rückzug von der Börse: Aufschlag für den Streubesitz, Kosten tragen die Gründer', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, other, pf, s } = await listed(g);
  const q = G.withdrawQuote(g.firm, pf);
  assert.ok(q.px > s.last && q.net < q.gross);
  assert.throws(() => g.firm.withdraw(p, {}), /bestätigen/);
  assert.throws(() => g.firm.withdraw(other, { confirm: true }), /keine Firma/);
  const qty = other.positions[pf.symbol]?.qty ?? 0;
  const cash = p.cash, cashO = other.cash;
  g.firm.withdraw(p, { confirm: true });
  assert.equal(s.delisted.reason, 'withdrawal');
  assert.equal(pf.status, 'closed');
  assert.equal(pf.ended.reason, 'rueckzug');
  assert.ok(Math.abs(pf.ended.paid - q.net) < 1 && p.cash > cash, 'Gründer erhält Beteiligungswert abzüglich Aufschlag und Kosten');
  if (qty > 0) assert.ok(Math.abs(other.cash - cashO - qty * q.px) < 1, 'Streubesitz mit Aufschlag abgefunden');
});

test('Rückzug gesperrt bei offener Ad-hoc-Meldung', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await listed(g);
  g.firm.adhoc(p, { kind: 'produkt', size: 'leicht' });
  day(g, 1);
  assert.throws(() => g.firm.withdraw(p, { confirm: true }), /Ad-hoc/);
  assert.equal(pf.status, 'listed');
});

test('Insolvenz bei Note C: Abwicklung, Friedhof, Gründer gehen leer aus', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await listed(g);
  const cash = p.cash;
  s.fund.cr.n = N_C;
  day(g, 1);
  assert.equal(s.delisted?.reason, 'insolvency');
  assert.equal(pf.status, 'closed');
  assert.equal(pf.ended.reason, 'insolvenz');
  assert.equal(p.cash, cash);
  assert.ok(g.delist.history.some((h) => h.symbol === pf.symbol), 'im Friedhof');
});

test('Spielleitung beendet notierte Firma: Börse nimmt die Aktie, Beteiligungswert ausgezahlt', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await listed(g);
  const stake = g.firm.stakeValue(pf, p.id), cash = p.cash;
  g.adminAction({ name: 'admin' }, 'firmClose', { value: { id: pf.id } });
  assert.equal(pf.status, 'closed');
  assert.equal(s.delisted.reason, 'admin');
  assert.ok(Math.abs(pf.ended.paid - stake) < 1 && p.cash > cash);
});

test('Rangliste, Erfolge und Ruhmeshalle', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await listed(g);
  assert.ok(p.achievements.includes('firm_listed'), 'Erfolg Börsengang');
  g.firm.onDividend(s, 0.5);
  assert.ok(p.achievements.includes('firm_dividend'));
  assert.ok(pf.dpsCum > 0);
  const rows = g.firm.ranking();
  assert.equal(rows[0].id, pf.id);
  assert.ok(Number.isFinite(rows[0].score));
  assert.equal(rows[0].founder, p.name);
  const v = g.firm.rankingView();
  assert.equal(v.rows.length, 1);
  g.endSeason();
  assert.equal(g.firm.fame[0].top[0].name, pf.name);
  assert.equal(g.firm.fame[0].season, g.season.n - 1);
  assert.ok(p.achievements.includes('firm_top'));
  assert.ok(g.firm.publicInfo(pf.symbol).rank?.rank === 1);
  // Punkte: Wertsteigerung (mit Dividenden), Rating – keine Zählpunkte je Ausschüttung (kein doppeltes Zählen)
  const sc = M.rankScore({ tsr: 0.5, dividends: 2, notch: 3 });
  assert.deepEqual([sc.value, sc.divs, sc.rating], [50, 0, 12]);
  assert.equal(M.rankScore({ tsr: 99, dividends: 99, notch: 30 }).total, 500 - 24);
});

test('Unternehmer-Rangliste: Gesamtrendite je Saison, Prognose- und Ad-hoc-Aufschlag wie im Depot bereinigt', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await listed(g);
  g.endSeason();
  assert.equal(pf.tsrBase?.season, g.season.n, 'Saisonstand gemerkt');
  assert.ok(Math.abs(G.tsrOf(pf, s)) < 1e-6, 'zum Saisonstart 0');
  // Kurs +10 %: zählt; Dividende zählt über dpsCum
  const px0 = s.last;
  s.last = px0 * 1.1;
  assert.ok(Math.abs(G.tsrOf(pf, s) - 0.1) < 1e-3);
  const k = (s.splitF ?? 1) / (pf.splitF0 ?? 1);
  pf.dpsCum = (pf.dpsCum ?? 0) + 0.05 * px0 * k;
  assert.ok(Math.abs(G.tsrOf(pf, s) - 0.15) < 2e-3, 'Dividende in der Gesamtrendite');
  // Ad-hoc-Aufschlag (qAdj) und Prognose (guideB) zählen weder im Depot noch in der Rangliste
  const v0 = g.firm.stakeValue(pf, p.id), t0 = G.tsrOf(pf, s);
  const q0 = pf.qAdj ?? 1;
  pf.qAdj = q0 * 1.2; s.last *= 1.2;
  assert.ok(Math.abs(g.firm.stakeValue(pf, p.id) - v0) < 0.01, 'Depot bereinigt');
  assert.ok(Math.abs(G.tsrOf(pf, s) - t0) < 1e-6, 'Rangliste bereinigt');
  pf.qAdj = q0; s.last /= 1.2;
  // nächste Saison: neuer Stand, die alte Wertsteigerung zählt nicht mehr
  g.endSeason();
  assert.ok(Math.abs(G.tsrOf(pf, s)) < 1e-6, 'neue Saison beginnt bei 0');
});

test('Analysten bewerten Spielerfirmen nach den Zahlen', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await listed(g);
  assert.ok(pf.coverage?.list?.length >= 1, 'Börsenzeitung');
  assert.equal(pf.coverage.list[0].by, 'Börsenzeitung');
  assert.ok(['Kaufen', 'Halten', 'Verkaufen'].includes(pf.coverage.list[0].rating));
  assert.ok(g.news.some((n) => n.id.startsWith(`corp-ana-${pf.id}`)));
  const v = M.analystView(120, 100, 0, 0);
  assert.equal(v.rating, 'Kaufen');
  assert.equal(M.analystView(90, 100).rating, 'Verkaufen');
  assert.ok(s.fund.analysts);
});

test('Rivalen als Gründer: Admin-Grenze, Strategie nach Charakter, kein Saisonkontingent', async () => {
  const g = new Game({ store: new Store(dir()) });
  const r = await player(g, 'RivaleRita', 0);
  r.rival = { char: Object.keys(g.rivals.constructor.CHARACTERS ?? {})[0] ?? 'x', active: true };
  settings.game.firmRivalMax = 0;
  assert.match(g.firm.canFound(r).join(' '), /Höchstzahl/);
  settings.game.firmRivalMax = 1;
  assert.deepEqual(g.firm.canFound(r), [], 'ohne Stufe');
  const used = g.firm.view(null).rules.seasonUsed;
  const pf = B.foundRival(g.firm, { rival: r });
  assert.ok(pf, 'Rivale gründet');
  assert.ok(B.STRATS.includes(pf.bot));
  assert.equal(g.firm.view(null).rules.seasonUsed, used, 'zählt nicht zum Saisonkontingent');
  assert.ok(!/Genossenschaft|Generationswechsel/.test(JSON.stringify(g.story.get(pf.symbol) ?? {})));
  const r2 = await player(g, 'RivaleRolf', 0);
  r2.rival = { char: 'x', active: true };
  assert.match(g.firm.canFound(r2).join(' '), /Höchstzahl/);
  assert.equal(g.firm.adminView().firms.find((x) => x.id === pf.id).rival, true);
  // Strategie läuft ohne Fehler
  day(g, 3);
  settings.game.firmRivalMax = 0;
});

test('Firmengeschichte einer Spielerfirma: Übernahme eines erfundenen Mittelständlers, keine Genossenschaft', async () => {
  const g = new Game({ store: new Store(dir()) });
  const p = await player(g, 'Erzaehler');
  g.firm.found(p, { ...FOUND, name: 'Funkenflug Werke' });
  const pf = g.firm.firmOf(p.id);
  const st = g.story.get(pf.symbol);
  const txt = JSON.stringify(st);
  // Erzählt wird die Übernahme eines eingeführten Betriebs – ohne Genossenschaft, Generationswechsel, Familie oder Tradition
  assert.ok(!/Genossenschaft|Generationswechsel|Familienbetrieb|Tradition|Startup|Garage/.test(txt), txt.slice(0, 300));
  assert.match(txt, /Kutterbrück/);
  assert.match(st.founding, /Übernahme|übernahm|übernehmen/);
  assert.ok(st.pre?.name && st.founding.includes(st.pre.name), 'Vorgänger mit Namen in der Gründungsgeschichte');
  assert.ok(!st.pre.name.includes('Funkenflug Werke'), 'Vorgänger heißt anders als die neue Firma');
  // Vorgeschichte: 8 bis 30 Jahre vor der Gründung, alle Jahre bis zur Gründung, die Übernahme im Gründungsjahr
  assert.ok(pf.founded - st.pre.year >= 8 && pf.founded - st.pre.year <= 30, `${st.pre.year} / ${pf.founded}`);
  assert.ok(st.pre.milestones.every((m) => m.year >= st.pre.year && m.year <= pf.founded));
  assert.equal(st.pre.milestones.at(-1).year, pf.founded);
  // Ansicht: Vorgeschichte vor den Meilensteinen aus dem Spielstand, die Gründung nennt die Übernahme
  const v = g.story.view(pf.symbol);
  assert.equal(v.milestones[0].year, st.pre.year);
  assert.ok(v.milestones.some((m) => /^Gründung in Kutterbrück/.test(m.text) && m.text.includes(st.pre.name)), JSON.stringify(v.milestones));
  // Modell: Vorgänger und Jahre in den Daten, keine Startup-Anweisung
  const ctx = g.story.context(pf.symbol);
  assert.equal(ctx.facts.vorgaenger, st.pre.name);
  assert.equal(ctx.minYear, st.pre.year);
  const r = g.story.request(pf.symbol);
  assert.ok(r && !/junges Startup/.test(r.messages[0].content) && /Mittelständler/.test(r.messages[0].content));
});

test('Neuaufsetzen: Firmen werden mitgenommen und neu bewertet – oder auf Wunsch aufgelöst', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await listed(g);
  const q = await player(g, 'StartupLeni');
  g.firm.found(q, { ...FOUND, name: 'Startup Leni' });
  const live = g.metaSnapshot();
  const sim = { core: { day: live.core.day + 500 }, stocks: {}, ipo: { listed: [] }, marks: { bySym: {} } };
  const out = carryFirms(live, sim, { ...sim });
  assert.equal(out.firm.dayShift, 500);
  assert.ok(out.ipo.listed.some((x) => x.symbol === pf.symbol), 'Stammdaten der Aktie');
  assert.ok(out.stocks[pf.symbol]?.fund, 'Unternehmenszahlen');
  assert.equal(out.stocks[pf.symbol].fund.nextEarningsDay, s.fund.nextEarningsDay + 500, 'Tage verschoben');
  const out2 = carryFirms(live, sim, { ...sim }, { keepStocks: false });
  assert.ok(out2.firm.list.length === 2 && !out2.ipo.listed.length, 'ohne Aktien');
  // Neubewertung: Der Sprung zählt nicht, die Saisonwertung beginnt neu (wie die Depots)
  s.last *= 1.7;
  const n = g.firm.afterRestart();
  assert.equal(n, 1);
  assert.ok(Math.abs(G.tsrOf(pf, s)) < 0.01, 'Saisonwertung beginnt nach dem Neuaufsetzen neu');
  assert.ok(Math.abs(g.firm.equityOf(p.id)) < 1, 'Saisonstand neu gesetzt');
  // Auflösen: Einlagen zurück, ranglistenneutral
  // nach dem Neuaufsetzen gehört der alte Saisonstand zur alten Saison
  const hq = g.firm.firmOf(q.id).holders[q.id];
  hq.baseSeason = g.season.n - 1;
  const cash = q.cash, paid = hq.paid;
  g.firm.dissolveAll();
  assert.equal(g.firm.active().length, 0);
  assert.ok(Math.abs(q.cash - cash - paid) < 1, 'Einlage zurück');
  assert.ok(Math.abs(q.cash - cash + g.firm.equityOf(q.id)) < 1, 'Rangliste neutral: die Rückzahlung zählt nicht als Gewinn');
  assert.equal(pf.ended.reason, 'neustart');
});

test('Neuaufsetzen (Spielstand): verschobene Tage nach dem Laden', async () => {
  const d = dir();
  const g = new Game({ store: new Store(d) });
  const p = await player(g, 'Verschieber');
  g.firm.found(p, { ...FOUND, name: 'Zeitsprung Werke' });
  const pf = g.firm.firmOf(p.id);
  const fd = pf.foundedDay, ne = g.firm.stockOf(pf).fund.nextEarningsDay;
  const { Firms } = await import('./firm.js');
  const snap = JSON.parse(JSON.stringify({ ...g.firm.snapshot(), dayShift: 100 }));
  const F2 = new Firms(g, snap);
  const pf2 = F2.get(pf.id);
  assert.equal(pf2.foundedDay, fd + 100);
  assert.equal(F2.stockOf(pf2).fund.nextEarningsDay, ne + 100);
});
