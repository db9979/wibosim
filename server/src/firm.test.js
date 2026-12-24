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
const { checkFirmText } = await import('./firm.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firm-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { name: 'Nordlicht Werke', legal: 'AG', sector: 'tech', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };

test('Gründung: Stufe, Kapital, Namensfilter, Logo, Depotwert neutral', async () => {
  const g = new Game({ store: new Store(dir()) });
  const p = await player(g, 'Gruenderin');
  const eq0 = g.equity(p);
  const low = await player(g, 'Neuling', 0);
  assert.match(g.firm.canFound(low).join(' '), /Stufe/);
  assert.throws(() => g.firm.found(low, FOUND), /Stufe/);
  assert.throws(() => g.firm.found(p, { ...FOUND, name: 'Siemens Neu' }), /Marken/);
  assert.throws(() => g.firm.found(p, { ...FOUND, name: 'Idiot Werke' }), /Beleidigungen/);
  assert.throws(() => g.firm.found(p, { ...FOUND, desc: 'Mehr unter www.example.com bitte ansehen' }), /Links/);
  assert.throws(() => g.firm.found(p, { ...FOUND, hq: 'Berlin-Mitte' }), /Sitz/);
  assert.throws(() => g.firm.found(p, { ...FOUND, capital: 10_000 }), /Mindestkapital/);
  assert.throws(() => g.firm.found(p, { ...FOUND, capital: 90_000 }), /Höchstens/);
  const mark = g.firm.freeMarks('tech')[0];
  const v = g.firm.found(p, { ...FOUND, mark });
  assert.equal(v.firm.status, 'startup');
  assert.equal(v.firm.mark, mark);
  assert.equal(g.marks.of(v.firm.symbol), mark);
  assert.ok(Math.abs(g.equity(p) - eq0) < 1, 'Depotwert bleibt gleich (Einlage = Beteiligungswert)');
  assert.throws(() => g.firm.found(p, { ...FOUND, name: 'Zweite Firma' }), /eine Firma je Spieler/);
  assert.ok(g.story.get(v.firm.symbol)?.short.includes('Steuerchips'), 'Kurzbeschreibung des Gründers in der Geschichte');
  assert.ok(g.ipo.nameTaken('Nordlicht Werke AG'), 'Name reserviert');
  assert.equal(checkFirmText('Wiborische Werke'), 'Wiborische Werke');
});

test('Admin kann Gründung vor der Mindeststufe freigeben', async () => {
  const g = new Game({ store: new Store(dir()) });
  const low = await player(g, 'Fruehstarter', 0);
  assert.match(g.firm.canFound(low).join(' '), /Stufe/);
  g.adminAction({ name: 'admin' }, 'firmEarly', { id: low.id, value: true });
  assert.equal(low.firmEarly, true);
  assert.doesNotMatch(g.firm.canFound(low).join(' '), /Stufe/);
  assert.equal(g.firm.view(low).early, true);
  const v = g.firm.found(low, FOUND);
  assert.equal(v.firm.status, 'startup');
  const low2 = await player(g, 'Zurueckgenommen', 0);
  g.adminAction({ name: 'admin' }, 'firmEarly', { id: low2.id, value: true });
  g.adminAction({ name: 'admin' }, 'firmEarly', { id: low2.id, value: false });
  assert.match(g.firm.canFound(low2).join(' '), /Stufe/);
});

test('Startup-Takt, Vorstand, Börsengang, Lock-up, Eigengeschäfte, Neustart', async () => {
  const d = dir();
  const g = new Game({ store: new Store(d) });
  const p = await player(g, 'Vorstand');
  const f = await player(g, 'Freundin');
  const other = await player(g, 'Fremder');
  p.follows = [f.id];
  g.firm.found(p, FOUND);
  const pf = g.firm.firmOf(p.id);
  assert.throws(() => g.firm.invite(p, 'Fremder'), /Freunde/);
  g.firm.invite(p, 'Freundin');
  assert.equal(g.firm.view(f).invites.length, 1);
  g.firm.join(f, pf.id, 10_000);
  assert.equal(pf.holders[f.id].role, 'cofounder');
  // Vorstand vor den ersten Zahlen: nicht offen
  assert.throws(() => g.firm.decide(p, { price: 'masse' }), /schon entschieden/);
  const q = settings.game.quarterDays;
  day(g, q + 1);
  assert.equal(pf.reports, 1);
  assert.ok(g.firm.boardOpen(pf));
  assert.throws(() => g.firm.decide(f, { price: 'masse' }), /nur der Gründer/);
  g.firm.decide(p, { invest: 'offensiv' });
  assert.equal(pf.levers.invest, 'offensiv');
  assert.throws(() => g.firm.decide(p, { invest: 'gewinn' }), /schon entschieden/);
  day(g, q);
  assert.equal(pf.reports, 2);
  // Börsengang: Mindestumsatz und Gewinn für den Test sicherstellen
  settings.game.firmIpoMinRevenue = 0;
  const sh = g.firm.stockOf(pf);
  if (sh.fund.quarters.at(-1).eps <= 0) sh.fund.quarters.at(-1).eps = 0.01;
  assert.deepEqual(g.firm.ipoCheck(pf), []);
  assert.throws(() => g.firm.applyIpo(p, { float: 0.6, payout: 0 }), /Streubesitz/);
  g.firm.applyIpo(p, { float: 0.3, payout: 0.25 });
  assert.equal(pf.status, 'ipo');
  const x = g.ipo.pending.find((i) => i.firm === pf.id);
  assert.match(x?.prospectus?.text ?? '', /Eigenkapital/);
  assert.throws(() => g.ipo.subscribe(p, x.id, 10), /Gründer/);
  assert.throws(() => g.ipo.subscribe(f, x.id, 10), /Gründer/);
  g.ipo.subscribe(other, x.id, 50);
  x.fair = x.hi * 2; g.macro.sentiment = 1;
  day(g, x.closeDay - g.day);
  assert.equal(pf.status, 'listed', 'notiert');
  const s = g.stocks.get(pf.symbol);
  assert.ok(s && s.firm === pf.id);
  assert.ok(Math.abs(s.shares - x.totalShares) < 2);
  assert.ok(pf.proceeds > 0);
  assert.ok(Number.isFinite(g.equity(p)));
  // Insider: kein Orderbuch
  assert.throws(() => g.placeOrder(p, { symbol: pf.symbol, side: 'sell', qty: 1, type: 'market' }), /Insiderregel/);
  // Lock-up: Eigengeschäfte gesperrt
  assert.match(g.firm.windowWhy(pf), /Haltefrist|Quartalszahlen/);
  assert.throws(() => g.firm.deal(p, { side: 'sell', qty: 1 }), /Haltefrist|Quartalszahlen/);
  // Nach Lock-up und Zahlen: Fenster offen, vor der Vorstandssitzung
  pf.lockUntil = g.day;
  day(g, s.fund.nextEarningsDay - g.day);
  assert.match(g.firm.windowWhy(pf), /Handelstag nach den Quartalszahlen/);
  day(g, 1);
  for (const i of pf.inside ?? []) i.published = true;   // zufällige Insiderinformation (Schritt B) hier nicht Gegenstand
  assert.equal(g.firm.windowWhy(pf), null);
  const sharesBefore = pf.holders[p.id].shares;
  const cash0 = p.cash;
  const max = Math.floor(0.02 * s.shares);
  assert.throws(() => g.firm.deal(p, { side: 'sell', qty: max + 1 }), /Höchstens/);
  g.firm.deal(p, { side: 'sell', qty: 1000 });
  assert.equal(pf.holders[p.id].shares, sharesBefore - 1000);
  assert.ok(p.cash > cash0);
  assert.ok(g.news.some((n) => /Directors' Dealings/.test(n.title)));
  assert.equal(pf.dd[0].name, 'Vorstand');
  // Vorstand entscheidet → Handelssperre bis zu den nächsten Zahlen
  // Optimistische Prognose hebt den Konsens über die wahre Erwartung. Zufällige Ereignisse (Insiderinformation, Ad-hoc,
  // Prognose-Anteil aus dem Börsengang) verschieben den Abstand vorher in beide Richtungen; der Test setzt ihn deshalb
  // auf null und prüft genau den Anteil der Prognose (früher wackelte hier „gbias > 0“).
  s.fund.gbias = 0; pf.guideB = 0; pf.trust = 1;
  const cons0 = s.fund.consensus;
  g.firm.decide(p, { guidance: 'optimistisch', payout: 0.5 });
  assert.ok(Math.abs(s.fund.gbias - M.GUIDE.optimistisch.bias) < 1e-9, `Prognose-Abstand ${s.fund.gbias}`);
  assert.ok(Math.abs(s.fund.consensus / cons0 - (1 + M.GUIDE.optimistisch.bias)) < 1e-9);
  assert.match(g.firm.windowWhy(pf), /Handelssperre/);
  assert.throws(() => g.firm.deal(p, { side: 'sell', qty: 10 }), /Handelssperre/);
  // öffentliche Angaben
  const info = g.company(pf.symbol, other.id).firm;
  assert.equal(info.founder, 'Vorstand');
  assert.ok(info.dd.length >= 1);
  assert.equal(g.tickers().find((t) => t.symbol === pf.symbol).founder, 'Vorstand');
  // Porträt: Gründer und Beschäftigte wie in der öffentlichen Firmenansicht, nicht der Stand der Aktie vom Börsengang
  const info0 = g.firm.publicInfo.bind(g.firm);
  g.firm.publicInfo = (...x) => { const r = info0(...x); return { ...r, head: { ...r.head, employees: 777 } }; };
  const prt = g.portrait.view(pf.symbol).head;
  delete g.firm.publicInfo;
  assert.deepEqual([prt.founder, prt.employees], ['Vorstand', 777]);
  // Neustart
  const shares = pf.holders[p.id].shares;
  g.flush(true);
  g.store.close();
  const g2 = new Game({ store: new Store(d) });
  const pf2 = g2.firm.get(pf.id);
  assert.equal(pf2.status, 'listed');
  assert.equal(pf2.holders[p.id].shares, shares);
  assert.equal(g2.stocks.get(pf.symbol).firm, pf.id);
  assert.equal(g2.stocks.get(pf.symbol).payout, 0.5);
  assert.equal(g2.story.get(pf.symbol)?.short, FOUND.desc, 'Kurzbeschreibung des Gründers bleibt nach dem Neustart');
  assert.ok(Math.abs(g2.firm.equityOf(p.id) - g.firm.equityOf(p.id)) < 1);
  settings.game.firmIpoMinRevenue = 2;
});

test('Startup übersteht Neustart; Auflösen zahlt höchstens den Buchwert aus; Saisonwechsel setzt Stand neu', async () => {
  const d = dir();
  const g = new Game({ store: new Store(d) });
  const p = await player(g, 'Aufloeser');
  g.firm.found(p, { ...FOUND, name: 'Kiesel Logistik', sector: 'logistics' });
  const pf = g.firm.firmOf(p.id);
  day(g, settings.game.quarterDays + 1);
  const eqSh = g.firm.stockOf(pf).fund.bs.eq;
  g.flush(true);
  g.store.close();
  const g2 = new Game({ store: new Store(d) });
  const pf2 = g2.firm.get(pf.id);
  assert.equal(pf2.status, 'startup');
  assert.ok(Math.abs(g2.firm.stockOf(pf2).fund.bs.eq - eqSh) < 1);
  assert.equal(pf2.reports, 1);
  const p2 = g2.players.get(p.id);
  const stake = g2.firm.stakeValue(pf2, p.id);
  const pay = g2.firm.view(p2).firm.mine.share.close;   // Auszahlung nach Kosten: der kleinere aus Buchwert und Marktwert
  const cash = p2.cash;
  const eq = g2.equity(p2);
  assert.throws(() => g2.firm.dissolve(p2, {}), /bestätigen/);
  g2.firm.dissolve(p2, { confirm: true });
  assert.equal(pf2.status, 'closed');
  assert.ok(Math.abs(p2.cash - cash - pay) < 1);
  assert.ok(pay <= stake * 0.95 + 1, 'Auflösen bringt nie mehr als den Anteilswert abzüglich Kosten');
  assert.ok(Math.abs(g2.equity(p2) - (eq - stake + pay)) < 1, 'Depotwert: nur der Abschlag beim Auflösen geht verloren');
  assert.equal(g2.marks.of(pf2.symbol), null, 'Logo wieder frei');
  g2.endSeason();
  assert.ok(Math.abs(g2.equity(p2) - settings.game.startCash) < 1);
});

test('Saisonwechsel: Beteiligung zählt nur mit ihrer Veränderung', async () => {
  const g = new Game({ store: new Store(dir()) });
  const p = await player(g, 'Saisonfest');
  g.firm.found(p, { ...FOUND, name: 'Saison Werke' });
  const pf = g.firm.firmOf(p.id);
  g.endSeason();
  assert.ok(Math.abs(g.equity(p) - settings.game.startCash) < 1, 'neue Saison: Start bei Startkapital');
  assert.equal(pf.holders[p.id].baseSeason, g.season.n);
  assert.ok(pf.holders[p.id].base > 0);
});

test('Grenzen: Höchstzahl je Saison, Admin-Übersicht und Beenden', async () => {
  const g = new Game({ store: new Store(dir()) });
  settings.game.firmMaxPerSeason = 1;
  const a = await player(g, 'Erste');
  const b = await player(g, 'Zweite');
  g.firm.found(a, { ...FOUND, name: 'Erste Werke' });
  assert.match(g.firm.canFound(b).join(' '), /schon 1 Firmen/);
  const av = g.firm.adminView();
  assert.equal(av.firms.length, 1);
  const id = av.firms[0].id;
  g.adminAction({ name: 'admin' }, 'firmClose', { value: { id } });
  assert.equal(g.firm.get(id).status, 'closed');
  settings.game.firmMaxPerSeason = 3;
});

test('Geschäftsmodell (firmmodel): Hebel, Prognose, Glaubwürdigkeit', () => {
  assert.throws(() => M.cleanLevers({ price: 'billig' }), /Ungültige/);
  const l = M.cleanLevers({ price: 'masse', invest: 'offensiv', focus: 'wachstum', debt: 'hoch', payout: 0.5, guidance: 'optimistisch' });
  assert.ok(M.levelOf(l) < 1, 'offensive Hebel kosten laufend Gewinn');
  assert.ok(M.boostOf(l, { rd: 1 }) > M.boostOf(M.defaultLevers(), { rd: 1 }));
  assert.ok(M.biasOf('optimistisch', 1) > 0 && M.biasOf('vorsichtig', 1) < 0 && M.biasOf('realistisch', 1) === 0);
  assert.ok(M.biasOf('optimistisch', 0.3) < M.biasOf('optimistisch', 1), 'wenig Vertrauen: Prognose wirkt schwächer');
  const c = M.updateCredibility({ trust: 0.8, credLog: 0 }, 'optimistisch', { surprise: -0.05 });
  assert.ok(c.missed && c.credLog > 0 && c.trust < 0.8);
  const c2 = M.updateCredibility(c, 'realistisch', { surprise: 0.01 });
  assert.ok(c2.credLog < c.credLog && c2.trust > c.trust);
  assert.ok(M.neighbors('tech').length > 0);
});

test('Gründer ändert die Kurzbeschreibung: ohne Kennzahlen, mit Sperrfrist, öffentlich', async () => {
  const g = new Game({ store: new Store(dir()) });
  const p = await player(g, 'Beschreiberin');
  const other = await player(g, 'Fremde');
  assert.throws(() => g.firm.found(p, { ...FOUND, desc: 'Klebstoffe für die Industrie mit 500 Mitarbeitern in Wiborien.' }), /Kennzahlen/);
  const v = g.firm.found(p, FOUND);
  const sym = v.firm.symbol;
  assert.throws(() => g.firm.editDesc(other, 'Ganz andere Beschreibung für diese Firma hier.'), /führst keine Firma/);
  assert.throws(() => g.firm.editDesc(p, 'Sparsame Chips mit 3 Mio. Umsatz im Jahr in Wiborien.'), /Kennzahlen/);
  assert.throws(() => g.firm.editDesc(p, 'kurz'), /20 Zeichen/);
  const neu = 'Wir entwickeln leise Steuerchips für Wärmepumpen und Lüftungen in Wiborien.';
  const r = g.firm.editDesc(p, neu);
  assert.equal(r.firm.desc, neu);
  assert.equal(g.firm.stockOf(g.firm.firmOf(p.id)).desc, neu);
  if (g.story.get(sym)) assert.equal(g.story.get(sym).short, neu);
  assert.ok(r.firm.decisions.some((d) => d.kind === 'desc'), 'im Beschlussverlauf');
  assert.throws(() => g.firm.editDesc(p, `${neu} Neu.`), /Handelstage/);
  day(g, settings.game.firmDescDays ?? 5);
  assert.equal(g.firm.editDesc(p, `${neu} Neu.`).firm.desc, `${neu} Neu.`);
});

test('Admin: Geschichte einer Gründerfirma neu schreiben (vor dem Börsengang)', async () => {
  const g = new Game({ store: new Store(dir()) });
  const p = await player(g, 'Erzaehlerin');
  const v = g.firm.found(p, FOUND);
  const sym = v.firm.symbol;
  const r = g.adminAction({ name: 'admin' }, 'story', { value: { symbol: sym } });
  assert.equal(r.symbol ?? r.detail?.symbol ?? sym, sym);
  const st = g.story.get(sym);
  assert.ok(st && st.firm === v.firm.id, 'Vorlage der Spielerfirma');
  assert.equal(st.short, FOUND.desc, 'Kurzbeschreibung des Gründers bleibt');
  assert.ok((st.rev ?? 0) >= 1, 'neue Variante');
});
