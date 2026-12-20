// Spielerfirmen, Paket „Vermächtnis“ (firmlegacy.js): Firmenalter und Tradition über Saisonwechsel, Chronik mit
// Rückblick (Vorlage und KI), Gründerdividende (gedeckelt, in Raten, nicht nach Insolvenz oder Verkauf), Nachfolge
// (Karrierepunkte, Titel „Serienunternehmer“, Neugründung in anderer Branche).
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
const L = await import('./firmlegacy.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-legacy-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const FOUND = { name: 'Lindgrund Werke', legal: 'AG', sector: 'tech', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
/** Verkaufsfenster öffnen (letzte Saisonwoche) bzw. schließen */
const windowOpen = (g) => { g.season.endsAt = Date.now() + 60_000; };
const windowShut = (g) => { g.season.endsAt = Date.now() + 3600_000; };

test('Regeln: Rang nach Alter, Dividende gedeckelt, Raten, Verkaufspunkte gedeckelt', () => {
  assert.equal(L.tradOf(0).label, 'im ersten Jahr');
  assert.equal(L.tradOf(1).label, 'im ersten Jahr');
  assert.equal(L.tradOf(2).label, 'Etabliert');
  assert.equal(L.tradOf(3).label, 'Traditionshaus');
  assert.equal(L.tradOf(5).label, 'Traditionshaus');
  assert.equal(L.tradOf(6).label, 'Institution');
  assert.deepEqual(L.tradOf(4).next, { label: 'Institution', in: 2 });
  const R = L.rules({});
  // Bemessung: eingezahlte Einlage (hier 25.000 €), Deckel je Firma in Prozent des Startkapitals (100.000 €)
  assert.equal(L.divAmount(R, 25_000, 100_000, { profit: 1, grew: false }), 500, 'Standard: 2 % der Einlage bei Gewinn');
  assert.equal(L.divAmount(R, 25_000, 100_000, { profit: -1 }), 300, 'ohne Gewinn: Faktor 0,6');
  assert.equal(L.divAmount(R, 25_000, 100_000, { profit: 1, grew: true, rank: 1 }), 900, 'bester Fall: Faktor 1,8');
  assert.equal(L.divAmount(R, 50_000, 100_000, { profit: 1, grew: true, rank: 1 }), 1000, 'gedeckelt auf 1 % des Startkapitals');
  assert.equal(L.divAmount(L.rules({ legacyDivMaxPct: 0.5 }), 25_000, 100_000, { profit: 1, rank: 1 }), 500, 'Obergrenze einstellbar');
  assert.equal(L.divAmount(L.rules({ legacyDivPct: 4 }), 25_000, 100_000, { profit: 1 }), 1000, 'Satz einstellbar');
  assert.equal(L.divAmount(R, 0, 100_000, { profit: 1 }), 0, 'ohne Einlage keine Gründerdividende');
  assert.equal(L.divAmount(L.rules({ legacyDivOn: false }), 25_000, 100_000, { profit: 1 }), 0);
  assert.deepEqual(L.rateSplit(100, 4), [25, 25, 25, 25]);
  const r = L.rateSplit(100.01, 3);
  assert.equal(r.length, 3);
  assert.ok(Math.abs(r.reduce((a, b) => a + b, 0) - 100.01) < 1e-9, 'Summe der Raten = Betrag');
  assert.equal(L.salePoints(R, { survived: 9, rank: 1, listed: true, profit: 1 }), 25, 'Karrierepunkte gedeckelt');
  assert.ok(L.salePoints(R, { survived: 1 }) >= 5);
  const e3 = L.effects(R, 3), e0 = L.effects(R, 0);
  assert.equal(e0.kd, 0);
  assert.ok(Math.abs(e3.kd - 0.003) < 1e-12 && e3.strong, 'Institution: 0,3 Pp. Zinsvorteil, stärkere Bewerber');
});

test('Alter über zwei Saisonwechsel: Tradition, Chronik mit Vorlage, Zinsvorteil, Kundentreue, Bewerber', async () => {
  const g = new Game({ store: new Store(dir()) });
  const p = await player(g, 'Gruenderin');
  g.firm.found(p, FOUND);
  const pf = g.firm.firmOf(p.id);
  day(g, 2);
  assert.equal(pf.legacy.survived, 0);
  assert.equal(pf.legacy.season0, g.season.n);
  const n0 = g.season.n;
  g.endSeason();
  assert.equal(pf.legacy.survived, 1);
  assert.equal(pf.legacy.chron.length, 1);
  const e = pf.legacy.chron[0];
  assert.equal(e.n, n0);
  assert.ok(e.miles.includes('Gründung'), 'Meilenstein Gründung in der ersten Saison');
  assert.equal(e.review.by, 'vorlage', 'ohne Sprachmodell: Vorlage');
  assert.match(e.review.text, /Lindgrund Werke AG/);
  assert.equal(pf.legacy.cur.n, g.season.n, 'neuer Saisonbeginn festgehalten');
  day(g, 2);
  g.endSeason();
  assert.equal(pf.legacy.survived, 2);
  assert.equal(pf.legacy.chron.length, 2);
  assert.equal(pf.legacy.chron[1].n, n0 + 1);
  const v = g.firm.view(p).firm.legacy;
  assert.equal(v.trad.label, 'Etabliert');
  assert.equal(v.chron[0].n, n0 + 1, 'neueste Saison zuerst');
  assert.equal(g.firm.publicInfo(pf.symbol).legacy.trad.label, 'Etabliert', 'auch öffentlich');
  // Zinsvorteil an der Bilanz (Etabliert: ein Drittel von 0,3 Pp.)
  const b = g.firm.stockOf(pf).fund.bs;
  assert.ok(Math.abs(pf.legacy.kd - 0.001) < 1e-9);
  assert.ok(b.kdAdj >= 0.001 - 1e-9, 'Abschlag auf den Marktzins');
  // Kundentreue und Bewerber
  assert.ok(Math.abs(L.loyalty(g.firm, pf) - 0.02) < 1e-9);
  const list = [{ role: 'vertrieb', str: 1, salK: 0.1 }, { role: 'vertrieb', str: 2, salK: 0.12 }];
  L.adjustCands(g.firm, pf, list);
  assert.equal(list[0].salK, 0.09);
  assert.equal(list[0].str, 1, 'erst die Institution zieht stärkere Bewerber an');
  pf.legacy.survived = 6;
  L.adjustCands(g.firm, pf, list);
  assert.equal(list[0].str, 2);
  // abgeschaltet: keine Wirkung
  settings.game.legacyOn = false;
  try { assert.equal(L.loyalty(g.firm, pf), 0); } finally { delete settings.game.legacyOn; }
});

test('Gründerdividende: gedeckelt, nach Anteilen, in Raten als Dividende; Insolvenz stoppt die Raten', async () => {
  const g = new Game({ store: new Store(dir()) });
  const p = await player(g, 'Vorstand');
  const f = await player(g, 'Freundin');
  p.follows = [f.id];
  g.firm.found(p, FOUND);
  const pf = g.firm.firmOf(p.id);
  g.firm.invite(p, 'Freundin');
  g.firm.join(f, pf.id, 10_000);
  day(g, 3);
  const n0 = g.season.n;
  g.endSeason();
  const divs = g.firm.legacy.divs.filter((d) => d.firm === pf.id && d.season === n0);
  assert.equal(divs.length, 2, 'Gründer und Mitgründer');
  const total = divs.reduce((a, d) => a + d.total, 0);
  const paid = pf.holders[p.id].paid + pf.holders[f.id].paid;
  const cap = Math.min((g.cfg.startCash * (g.cfg.legacyDivMaxPct ?? 1)) / 100, (paid * (g.cfg.legacyDivPct ?? 2) * 1.8) / 100);
  assert.ok(total > 0 && total <= cap + 0.01, `gedeckelt (${total} ≤ ${cap})`);
  assert.ok(total <= paid * 0.036 + 0.01, 'an der Einlage bemessen, nicht am Startkapital');
  const dp = divs.find((d) => d.pid === p.id), df = divs.find((d) => d.pid === f.id);
  const sp = pf.holders[p.id].paid, sf = pf.holders[f.id].paid;
  assert.ok(Math.abs(dp.total / df.total - sp / sf) < 0.01, 'Aufteilung nach Einlage');
  assert.equal(dp.rates.length, 4);
  assert.equal(pf.legacy.chron.at(-1).div.total > 0, true, 'in der Chronik vermerkt');
  // erste Rate am ersten Handelstag, dann wöchentlich
  const c0 = p.cash;
  day(g, 1);
  assert.equal(dp.k, 1);
  assert.ok(p.cash > c0, 'Rate gutgeschrieben');
  assert.ok(g.pendingFills.some((x) => x.owner === p.id && x.kind === 'dividend' && x.legacy && Math.abs(x.realized - dp.rates[0]) < 1e-9), 'als Dividende gebucht');
  day(g, 4);
  assert.equal(dp.k, 1, 'eine Woche Abstand');
  day(g, 1);
  assert.equal(dp.k, 2);
  // Insolvenz: übrige Raten entfallen
  g.firm.end(pf, 'insolvenz');
  day(g, 20);
  assert.equal(dp.k, 2, 'keine weitere Rate');
  assert.equal(dp.void, 'insolvenz');
  assert.ok(Math.abs(dp.paid - dp.rates[0] - dp.rates[1]) < 1e-9);
  assert.equal(pf.legacy.chron.at(-1).end.text, 'insolvent', 'Chronik: Ende festgehalten');
  // insolvente Firma: beim nächsten Saisonwechsel keine Dividende
  const before = g.firm.legacy.divs.length;
  g.endSeason();
  assert.equal(g.firm.legacy.divs.filter((d) => d.firm === pf.id && d.season === n0 + 1).length, 0);
  assert.ok(g.firm.legacy.divs.length <= before);
});

test('Nachfolge: Angebot, Übergabe zum Saisonende, Karrierepunkte, keine Dividende, Neugründung; Rivale; Serienunternehmer', async () => {
  const g = new Game({ store: new Store(dir()) });
  const p = await player(g, 'Verkaeuferin');
  const b = await player(g, 'Kaeufer');
  const c = await player(g, 'Zweitbieter');
  g.firm.found(p, FOUND);
  const pf = g.firm.firmOf(p.id);
  day(g, 3);
  windowShut(g);
  assert.throws(() => L.act(g.firm, p, { op: 'offer' }), /letzten Saisonwoche/);
  windowOpen(g);
  day(g, 1);
  assert.throws(() => L.act(g.firm, b, { op: 'bid', id: pf.id }), /nicht zum Verkauf/);
  L.act(g.firm, p, { op: 'offer' });
  assert.equal(g.firm.view(b).legacy.offers.length, 1, 'Mitspieler sehen das Angebot');
  L.act(g.firm, b, { op: 'bid', id: pf.id });
  L.act(g.firm, c, { op: 'bid', id: pf.id });
  assert.throws(() => L.act(g.firm, b, { op: 'bid', id: pf.id }), /schon ein Angebot/);
  assert.equal(g.firm.view(p).firm.legacy.bids.length, 2);
  L.act(g.firm, p, { op: 'accept', pid: b.id });
  assert.equal(pf.legacy.sale.status, 'vereinbart');
  assert.equal(pf.legacy.bids.length, 0);
  const sector = pf.sector, n0 = g.season.n;
  g.endSeason();
  // Übergabe
  assert.equal(pf.owner, b.id);
  assert.equal(pf.ownerName, 'Kaeufer');
  assert.equal(pf.holders[b.id].role, 'founder');
  assert.ok(!pf.holders[p.id], 'Verkäuferin hält nichts mehr');
  assert.equal(g.firm.firmOf(b.id)?.id, pf.id);
  assert.equal(g.firm.firmOf(p.id), null);
  const e = pf.legacy.chron.at(-1);
  assert.equal(e.n, n0);
  assert.equal(e.sale.buyer, 'Kaeufer');
  assert.match(e.review.text, /übernahm Kaeufer/);
  // keine Gründerdividende nach dem Verkauf
  assert.equal(g.firm.legacy.divs.filter((d) => d.firm === pf.id && d.season === n0).length, 0);
  // Karrierepunkte im Baustein „Firmenverkauf“
  const ce = p.career.seasons.find((x) => x.n === n0);
  const part = ce.parts.find((x) => x.id === 'sale');
  assert.ok(part && part.pts > 0 && part.pts <= (g.cfg.legacySaleMaxPts ?? 25), 'Baustein Firmenverkauf');
  assert.equal(p.career.firmSales.length, 1);
  assert.ok(!g.career.view(p).style.titles.find((t) => t.id === 'serie').ok, 'Titel erst ab dem zweiten Verkauf');
  // Neugründung: sofort, ohne Saisonkontingent, nicht in derselben Branche
  settings.game.firmMaxPerSeason = 0;
  try {
    assert.doesNotMatch(g.firm.canFound(p).join(' '), /Saison/);
    assert.match(g.firm.canFound(c).join(' '), /Saison/, 'andere brauchen das Kontingent');
    assert.throws(() => g.firm.found(p, { ...FOUND, name: 'Moorfeld Werke', sector }), /Wettbewerbsverbot/);
    const other = g.firm.foundSectors().find((k) => k !== sector);
    g.firm.found(p, { ...FOUND, name: 'Moorfeld Werke', sector: other });
  } finally { delete settings.game.firmMaxPerSeason; }
  const pf2 = g.firm.firmOf(p.id);
  assert.ok(pf2 && pf2.id !== pf.id);
  assert.equal(L.quotaFree(g.firm, p), false, 'nur die erste Neugründung ist frei');
  // zweiter Verkauf: an einen KI-Rivalen
  day(g, 2);
  const r = await player(g, 'RivaleMax', 0);
  r.rival = { char: 'max', active: true };
  windowOpen(g);
  L.act(g.firm, p, { op: 'rival' });
  assert.equal(pf2.legacy.sale.buyerName, 'RivaleMax');
  // zurückziehen und erneut vereinbaren
  L.act(g.firm, p, { op: 'cancel' });
  assert.equal(pf2.legacy.sale, null);
  L.act(g.firm, p, { op: 'rival' });
  g.endSeason();
  assert.equal(pf2.owner, r.id);
  assert.ok(pf2.bot, 'Rivale führt mit seiner Strategie weiter');
  assert.equal(p.career.firmSales.length, 2);
  const t = g.career.view(p).style.titles.find((x) => x.id === 'serie');
  assert.ok(t.ok, 'Titel „Serienunternehmer“ freigeschaltet');
  g.career.setStyle(p, { title: 'serie' });
  assert.equal(g.career.publicView(p).title, 'Serienunternehmer');
  assert.equal(g.career.publicView(p).firmSales, 2);
});

test('Nachfolge platzt bei Insolvenz vor dem Saisonende: keine Punkte, keine Übergabe', async () => {
  const g = new Game({ store: new Store(dir()) });
  const p = await player(g, 'Pechvogel');
  const b = await player(g, 'Interessent');
  g.firm.found(p, FOUND);
  const pf = g.firm.firmOf(p.id);
  day(g, 2);
  windowOpen(g);
  L.act(g.firm, p, { op: 'offer' });
  L.act(g.firm, b, { op: 'bid', id: pf.id });
  L.act(g.firm, p, { op: 'accept', pid: b.id });
  assert.ok(g.firm.legacySale(p)?.pts > 0, 'vereinbart: Punkte in Aussicht');
  g.firm.end(pf, 'insolvenz');
  assert.equal(g.firm.legacySale(p), null);
  const n0 = g.season.n;
  g.endSeason();
  assert.equal(g.firm.firmOf(b.id), null);
  assert.ok(!(p.career.firmSales ?? []).length);
  assert.ok(!p.career.seasons.find((x) => x.n === n0)?.parts.some((x) => x.id === 'sale'));
});

test('Nachfolge: Käufer fest vorgemerkt, Punkte nur für vollzogene Übergabe (Regression Phantom-Verkauf)', async () => {
  const g = new Game({ store: new Store(dir()) });
  const a = await player(g, 'Erstverkauf');
  const b = await player(g, 'Zweitverkauf');
  const k = await player(g, 'Kaufwillig');
  g.firm.found(a, { ...FOUND, name: 'Erlental Werke' });
  g.firm.found(b, { ...FOUND, name: 'Fichtau Werke' });
  const pa = g.firm.firmOf(a.id), pb = g.firm.firmOf(b.id);
  const r = await player(g, 'RivaleEinzig', 0);
  r.rival = { char: 'max', active: true };
  day(g, 3);
  windowOpen(g);
  day(g, 1);
  // 1. Rivale: fest vorgemerkt, kein zweiter Gründer bekommt ihn, er gründet nicht selbst
  L.act(g.firm, a, { op: 'rival' });
  assert.equal(pa.legacy.sale.buyer, r.id);
  assert.equal(L.reservedFor(g.firm, r.id)?.id, pa.id);
  assert.throws(() => L.act(g.firm, b, { op: 'rival' }), /kein KI-Rivale/);
  assert.equal(g.firm.view(b).firm.legacy.rivalsFree, 0, 'Ansicht: kein freier Rivale');
  assert.match(g.firm.canFound(r).join(' '), /übernimmst zum Saisonende/);
  assert.match(g.firm.ipoCheck(pa).join(' '), /Übergabe zum Saisonende vereinbart/, 'kein Börsengang während einer vereinbarten Übergabe');
  // 2. Mitspieler: nach einer angenommenen Übernahme ist er für andere Firmen gesperrt
  L.act(g.firm, b, { op: 'offer' });
  L.act(g.firm, k, { op: 'bid', id: pb.id });
  // Altbestand vor dem Fix: zweite Vereinbarung mit demselben Rivalen (nur die ältere zählt)
  pb.legacy.sale = { status: 'vereinbart', season: g.season.n, day: g.day + 1, buyer: r.id, buyerName: r.name, rival: true };
  assert.equal(g.firm.legacySale(b), null, 'keine Punkte in Aussicht für die jüngere Vereinbarung');
  assert.ok(g.firm.legacySale(a)?.pts > 0);
  const n0 = g.season.n;
  g.endSeason();
  // Übergabe a → Rivale vollzogen: Punkte, Verkauf im Profil
  assert.equal(pa.owner, r.id);
  assert.equal(a.career.firmSales.length, 1);
  const pa0 = a.career.seasons.find((x) => x.n === n0)?.parts.find((x) => x.id === 'sale');
  assert.ok(pa0?.pts > 0, 'Baustein Firmenverkauf nach vollzogener Übergabe');
  // b: keine Übergabe, keine Punkte, Firma bleibt, Gründerdividende wie jeder Inhaber
  assert.equal(pb.owner, b.id, 'Firma bleibt beim Gründer');
  assert.equal(g.firm.firmOf(b.id)?.id, pb.id);
  assert.ok(!(b.career?.firmSales ?? []).length, 'kein Verkauf im Profil');
  assert.ok(!(b.career?.seasons ?? []).find((x) => x.n === n0)?.parts.some((x) => x.id === 'sale'), 'keine Karrierepunkte');
  assert.ok(g.firm.legacy.divs.some((d) => d.firm === pb.id && d.season === n0 && d.pid === b.id), 'Gründerdividende für die behaltene Firma');
  assert.ok((b.inbox ?? []).some((x) => /nicht zustande gekommen/.test(x.title)), 'Gründer informiert');
  assert.equal(pb.legacy.sale, null);
  // Mitspieler-Sperre: k bietet in der nächsten Saison auf zwei Firmen, nur eine Übernahme
  windowOpen(g);
  L.act(g.firm, b, { op: 'offer' });
  L.act(g.firm, k, { op: 'bid', id: pb.id });
  L.act(g.firm, b, { op: 'accept', pid: k.id });
  const c2 = await player(g, 'Drittgruender');
  g.firm.found(c2, { ...FOUND, name: 'Hagebuche Werke', sector: g.firm.foundSectors().find((x) => x !== pb.sector) });
  const pc = g.firm.firmOf(c2.id);
  day(g, 1);
  windowOpen(g);
  L.act(g.firm, c2, { op: 'offer' });
  assert.throws(() => L.act(g.firm, k, { op: 'bid', id: pc.id }), /übernimmst zum Saisonende schon/);
  assert.match(g.firm.canFound(k).join(' '), /übernimmst zum Saisonende/);
});

test('KI-Rückblick: geprüfter Text ersetzt die Vorlage, fremde Zahlen und Empfehlungen nicht', async () => {
  const g = new Game({ store: new Store(dir()) });
  let mode = 'gut';
  g.llm.setBackend({ stats: {}, chat: async (messages) => {
    const user = messages.at(-1).content;
    const firm = /"firma":"([^"]+)"/.exec(user)?.[1] ?? 'Firma';
    if (mode === 'zahl') return { text: `Die ${firm} steigerte ihren Wert um 4711 Prozentpunkte und blickt zufrieden auf die Saison zurück. Der Gründer plant das nächste Kapitel.` };
    if (mode === 'rat') return { text: `Die ${firm} hat eine ruhige Saison hinter sich. Kaufen Sie jetzt, bevor es andere tun, denn der Gründer plant schon das nächste Kapitel.` };
    return { text: `Die ${firm} hat eine ruhige Saison hinter sich gebracht. Der Gründer blickt zufrieden zurück und plant mit dem Team bereits das nächste Kapitel der Firmenchronik.` };
  } });
  const mk = async (name, fname) => { const p = await player(g, name); g.firm.found(p, { ...FOUND, name: fname }); return g.firm.firmOf(p.id); };
  const a = await mk('Erste', 'Kiesel Werke');
  day(g, 2);
  g.endSeason();
  await wait(80);
  assert.equal(a.legacy.chron.at(-1).review.by, 'ki');
  assert.match(a.legacy.chron.at(-1).review.text, /Kiesel Werke AG/);
  for (const m of ['zahl', 'rat']) {
    mode = m;
    g.endSeason();
    await wait(80);
    assert.equal(a.legacy.chron.at(-1).review.by, 'vorlage', `abgelehnt (${m}): Vorlage bleibt`);
  }
  // abgeschaltet: keine Anfrage
  settings.game.legacyAiReview = false;
  try {
    mode = 'gut';
    g.endSeason();
    await wait(80);
    assert.equal(a.legacy.chron.at(-1).review.by, 'vorlage');
  } finally { delete settings.game.legacyAiReview; }
});
