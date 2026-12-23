// Spielerfirmen: Einfluss statt Geld (firmnet.js) – Wirtschaftsrat aus der Unternehmer-Rangliste, Vorlage über den
// bestehenden Weg des Parlaments, Mentoring mit Grenzen und Missbrauchsschutz, Karrierepunkte für den Mentor,
// Lieferverträge entlang der Lieferketten über die Saisongrenze und begrenzter Ausfall bei Insolvenz.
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
const NET = await import('./firmnet.js');
const { seasonPoints, careerWeights } = await import('./career.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0, firmCrisisRate: 0, firmAbroadTariff: 0, firmMaxPerSeason: 20 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmnet-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.spinoff?.newDay?.(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let nameNo = 0;
const NAMES = ['Kiesel', 'Lindgrund', 'Moorfeld', 'Sandbach', 'Tannweg', 'Ulmenhof', 'Weidenau', 'Erlental', 'Fichtau', 'Hagebuche', 'Ilmgrund', 'Jochberg', 'Kranich', 'Lerchen', 'Mispel', 'Nesselau'];
async function startup(g, { sector = 'tech' } = {}) {
  const n = NAMES[nameNo++ % NAMES.length];
  const p = await player(g, `Netz${n}${nameNo}`);
  g.firm.found(p, { ...FOUND, name: `${n} Netzwerke`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
/** vorhandenes Startup an die Börse bringen (Mindestquartale abwarten, Zeichnung durch einen Anleger) */
async function goPublic(g, { p, pf }) {
  const other = await player(g, `Zeichner${nameNo++}`);
  while ((pf.reports ?? 0) < (settings.game.firmIpoMinQuarters ?? 2)) day(g, 1);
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
  return { p, pf, s: g.stocks.get(pf.symbol), other };
}
async function listed(g, o) { return goPublic(g, await startup(g, o)); }
function toReport(g, pf) {
  const n = pf.reports;
  for (let i = 0; i < 200 && pf.reports === n && pf.status !== 'closed'; i++) day(g, 1);
}

// ====================================================================== Wirtschaftsrat
test('Wirtschaftsrat: Bildung beim Saisonwechsel aus der Unternehmer-Rangliste, Rivalen ausgenommen, Protokoll als Vorlage', async () => {
  const g = new Game({ store: new Store(dir()) });
  const A = await listed(g, { sector: 'tech' });
  const B = await listed(g, { sector: 'industry' });
  const R = await listed(g, { sector: 'energy' });
  R.p.rival = true;   // Rivalen zählen in der Rangliste, aber nicht für den Rat
  const ended = g.season.n;
  const ranking = g.firm.ranking();
  assert.equal(g.firm.net.council, null, 'vor dem Saisonwechsel kein Rat');
  g.endSeason();
  const c = g.firm.net.council;
  assert.ok(c, 'Rat gebildet');
  assert.equal(c.season, ended + 1);
  assert.equal(c.from, ended);
  assert.deepEqual(c.members.map((m) => m.pid).sort(), [A.p.id, B.p.id].sort(), 'die menschlichen Gründer der Rangliste');
  const order = ranking.filter((r) => !r.rival).map((r) => r.id);
  assert.deepEqual(c.members.map((m) => m.firmId), order, 'Reihenfolge der Rangliste');
  assert.ok(c.members.length <= 5);
  assert.ok(c.minutes.text.includes(A.p.name) && c.minutes.text.includes(B.p.name), 'Protokoll nennt die Mitglieder');
  assert.equal(c.minutes.ki, false, 'ohne Sprachmodell gilt die Vorlage');
  // Anzeige: Rangliste und Abzeichen am Profil
  assert.equal(g.firm.rankingView().council.council.members.length, 2);
  assert.ok(g.firm.netBadges(A.p.id).council);
  assert.equal(g.firm.netBadges(R.p.id), null);
  assert.ok(g.social.publicProfile(A.p.name, null).net.council, 'Abzeichen im öffentlichen Profil');
  // nächster Saisonwechsel: alter Rat ins Archiv, neuer Rat
  g.endSeason();
  assert.equal(g.firm.net.council.season, ended + 2);
  assert.equal(g.firm.net.councils[0].season, ended + 1);
  // Größe gedeckelt (3–5)
  assert.equal(NET.opts({ netCouncilSize: 9 }).councilSize, 5);
  assert.equal(NET.opts({ netCouncilSize: 1 }).councilSize, 3);
});

test('Wirtschaftsrat: eine Vorlage je Mitglied und Saison über den Weg des Parlaments, keine Begünstigung der eigenen Branche', async () => {
  const g = new Game({ store: new Store(dir()) });
  const A = await listed(g, { sector: 'tech' });
  const X = await startup(g, { sector: 'industry' });
  g.endSeason();
  const m = NET.councilMember(g.firm, A.p.id);
  assert.ok(m, 'Mitglied');
  assert.ok(!A.p.party, 'ohne Parteibuch');
  assert.throws(() => NET.councilPropose(g.firm, X.p, { template: 'dereg', sector: 'industry' }), /Nur Mitglieder/);
  assert.throws(() => NET.councilPropose(g.firm, A.p, { template: 'steuer', sector: 'tech' }), /Interessenkonflikt/);
  assert.throws(() => NET.councilPropose(g.firm, A.p, { template: 'gibtsnicht', sector: 'industry' }), /Baustein/);
  const acts = (await import('./firm.js')).firmActions(g, (x) => x);
  const r = acts.firmCouncilPropose(A.p, { template: 'dereg', sector: 'industry' });
  assert.ok(r.firmNet.council.members[0].proposal, 'Vorlage vermerkt');
  const x = g.pol.proposals.find((y) => y.by === A.p.id);
  assert.ok(x?.council, 'liegt als Ratsvorlage beim Parlament');
  assert.match(x.byName, /Wirtschaftsrat/);
  // zweite Vorlage in derselben Saison: abgelehnt
  assert.throws(() => NET.councilPropose(g.firm, A.p, { template: 'foerder', sector: 'energy' }), /bereits eine Vorlage/);
  // ohne Mitzeichner als Nächstes in die Erste Lesung (bestehender Mechanismus) – und verfällt nicht nach 7 Tagen
  const ts = x.ts;
  x.ts = ts - 8 * 86_400_000;
  g.pol.newDay();
  assert.ok(g.pol.proposals.includes(x), 'Ratsvorlage verfällt nicht');
  g.pol.pipeline = [];
  g.pol.newBill();
  const e = g.pol.pipeline.find((y) => y.bill.id === x.id);
  assert.ok(e, 'Vorlage im Gesetzgebungsverfahren');
  assert.equal(e.stage, 'lesung');
  assert.equal(e.proposerId, A.p.id);
  assert.ok(!g.pol.proposals.includes(x));
  assert.equal(NET.councilView(g.firm, A.p).council.members[0].proposal.state, 'in Erster Lesung');
  // neue Saison: das (wieder berufene) Mitglied darf wieder eine Vorlage einbringen
  g.endSeason();
  const m2 = NET.councilMember(g.firm, A.p.id);
  assert.ok(m2 && !m2.proposal);
  assert.ok(g.firm.net.councils[0].members[0].proposal, 'Archiv nennt die Vorlage');
});

// ====================================================================== Mentor
test('Mentor: Anfrage und Annahme, höchstens zwei Mentees, Schutz vor Zweitkonten', async () => {
  const g = new Game({ store: new Store(dir()) });
  const M = await listed(g, { sector: 'tech' });
  const S1 = await startup(g, { sector: 'industry' });
  const S2 = await startup(g, { sector: 'energy' });
  const S3 = await startup(g, { sector: 'consumer' });
  // nur wer schon eine frühere Saison oder einen Börsengang hinter sich hat
  assert.throws(() => NET.mentorAct(g.firm, S1.p, { op: 'ask', to: S2.pf.symbol }), /früheren Saison/);
  assert.throws(() => NET.mentorAct(g.firm, M.p, { op: 'ask', to: S1.pf.symbol }), /Nur eine nicht notierte Firma/);
  for (const S of [S1, S2]) {
    NET.mentorAct(g.firm, S.p, { op: 'ask', to: M.pf.symbol });
    assert.throws(() => NET.mentorAct(g.firm, S.p, { op: 'ask', to: M.pf.symbol }), /schon eine Anfrage/);
    const req = g.firm.net.mentor.reqs.find((x) => x.fromPid === S.p.id);
    assert.throws(() => NET.mentorAct(g.firm, S.p, { op: 'accept', id: req.id }), /nicht gefunden/, 'nur der Mentor nimmt an');
    const v = NET.mentorAct(g.firm, M.p, { op: 'accept', id: req.id });
    assert.equal(v.firm.net.mentor.mentees.length, S === S1 ? 1 : 2);
  }
  assert.throws(() => NET.mentorAct(g.firm, S3.p, { op: 'ask', to: M.pf.symbol }), /betreut schon 2/);
  // Tipps aus den Kennzahlen des Mentors, etwas besserer Bewerberpool
  const v1 = g.firm.view(S1.p).firm.net.mentor.mentor;
  assert.equal(v1.name, M.p.name);
  assert.ok(v1.tips.length >= 1 && v1.tips.length <= 3);
  const list = [{ role: 'cfo', str: 1 }, { role: 'cfo', str: 2 }, { role: 'cto', str: 3 }];
  NET.adjustCands(g.firm, S1.pf, list);
  assert.deepEqual(list.map((c) => c.str), [2, 2, 3], 'schwächster Bewerber je Rolle eine Stufe stärker, höchstens 3');
  const other = [{ role: 'cfo', str: 1 }];
  NET.adjustCands(g.firm, S3.pf, other);
  assert.equal(other[0].str, 1, 'ohne Mentor unverändert');
  // Mentoring beenden gibt einen Platz frei
  const pair = g.firm.net.mentor.pairs.find((x) => x.menteePid === S2.p.id);
  NET.mentorAct(g.firm, S2.p, { op: 'end', id: pair.id });
  assert.equal(g.firm.net.mentor.pairs.length, 1);
  // Missbrauch: Konten vom selben Anschluss, auffälliger Mehrfachkonto-Punktwert
  M.p.ips = ['h1']; S3.p.ips = ['h1'];
  const found = [];
  g.findings = (x) => found.push(...x);
  assert.throws(() => NET.mentorAct(g.firm, S3.p, { op: 'ask', to: M.pf.symbol }), /selben Anschluss/);
  assert.equal(found[0]?.kind, 'multiaccount', 'Meldung an die Aufsicht');
  S3.p.ips = ['h2'];
  const real = g.multi;
  g.multi = { analyze: () => [{ a: S3.p.id, b: M.p.id, score: 80, signals: [] }], ipCleared: () => false };
  assert.throws(() => NET.mentorAct(g.firm, S3.p, { op: 'ask', to: M.pf.symbol }), /auffällig/);
  g.multi = real;
  // Anfrage geht durch, wird aber nach einem gemeinsamen Anschluss bei der Annahme abgelehnt
  NET.mentorAct(g.firm, S3.p, { op: 'ask', to: M.pf.symbol });
  S3.p.ips = ['h1'];
  const r3 = g.firm.net.mentor.reqs.find((x) => x.fromPid === S3.p.id);
  assert.throws(() => NET.mentorAct(g.firm, M.p, { op: 'accept', id: r3.id }), /selben Anschluss/);
  assert.equal(g.firm.net.mentor.pairs.length, 1);
  assert.ok(g.firm.view(M.p).firm.net.mentor.mentees.length === 1);
});

test('Mentor: Börsengang des Mentees bringt beiden einen Erfolg und dem Mentor gedeckelte Karrierepunkte', async () => {
  const g = new Game({ store: new Store(dir()) });
  const M = await listed(g, { sector: 'tech' });
  const S = await startup(g, { sector: 'industry' });
  const n = g.season.n;
  NET.mentorAct(g.firm, S.p, { op: 'ask', to: M.pf.symbol });
  NET.mentorAct(g.firm, M.p, { op: 'accept', id: g.firm.net.mentor.reqs[0].id });
  toReport(g, S.pf);   // mindestens ein gemeinsamer Quartalsbericht
  await goPublic(g, S);
  assert.equal(g.firm.net.mentor.pairs.length, 0, 'Mentoring endet mit dem Börsengang');
  assert.ok(M.p.achievements.includes('mentor_ipo'));
  assert.ok(S.p.achievements.includes('mentee_ipo'));
  assert.equal(NET.mentorIpos(g.firm, M.p.id, n), 1);
  assert.equal(NET.mentorIpos(g.firm, S.p.id, n), 0, 'Punkte nur für den Mentor');
  // Karriere: eigener Baustein, gedeckelt
  assert.equal(NET.mentorPoints(settings.game, 1), 8);
  assert.equal(NET.mentorPoints(settings.game, 5), 16);
  const pure = seasonPoints({ mentorIpos: 1, mentorPts: 8 }, careerWeights({}));
  assert.equal(pure.parts.find((x) => x.id === 'mentor')?.pts, 8);
  assert.equal(seasonPoints({}, careerWeights({})).parts.find((x) => x.id === 'mentor'), undefined, 'ohne Mentoring kein Baustein');
  g.endSeason();
  const e = M.p.career.seasons.find((x) => x.n === n);
  assert.equal(e.parts.find((x) => x.id === 'mentor')?.pts, 8);
  const eS = S.p.career.seasons.find((x) => x.n === n);
  assert.equal(eS?.parts.find((x) => x.id === 'mentor'), undefined);
  assert.equal(g.firm.netBadges(M.p.id).mentorIpos, 1);
});

test('Mentor: Börsengang vor dem ersten gemeinsamen Bericht zählt nicht für die Karriere', async () => {
  const g = new Game({ store: new Store(dir()) });
  const M = await listed(g, { sector: 'tech' });
  const S = await startup(g, { sector: 'industry' });
  while ((S.pf.reports ?? 0) < (settings.game.firmIpoMinQuarters ?? 2)) day(g, 1);
  NET.mentorAct(g.firm, S.p, { op: 'ask', to: M.pf.symbol });
  NET.mentorAct(g.firm, M.p, { op: 'accept', id: g.firm.net.mentor.reqs[0].id });
  g.firm.net.mentor.pairs[0].reports0 = 1e6;   // Bericht seit Beginn des Mentorings noch ausstehend
  await goPublic(g, S);
  assert.equal(NET.mentorIpos(g.firm, M.p.id, g.season.n), 0);
  assert.ok(!M.p.achievements.includes('mentor_ipo'));
  assert.equal(g.firm.net.mentor.done.at(-1).counted, false);
  assert.equal(g.firm.net.mentor.pairs.length, 0);
});

// ====================================================================== Lieferverträge
test('Liefervertrag entlang der Lieferkette: wirkt auf Gewinnniveau und Umsatz und überdauert den Saisonwechsel', async () => {
  const g = new Game({ store: new Store(dir()) });
  const A = await startup(g, { sector: 'energy' });     // Energie beliefert Industrie (economy.SUPPLY 0,5)
  const B = await startup(g, { sector: 'industry' });
  const Cc = await startup(g, { sector: 'health' });    // Gesundheit → Medien: keine Lieferkette
  const D = await startup(g, { sector: 'media' });
  day(g, 2);
  assert.ok(NET.chainW('energy', 'industry') > 0);
  assert.equal(NET.chainW('health', 'media'), 0);
  g.firm.partner(A.p, { op: 'propose', kind: 'supply', to: B.pf.symbol, role: 'liefert', price: 0, quarters: 6 });
  g.firm.partner(B.p, { op: 'accept', id: B.pf.jvIn[0].id });
  g.firm.partner(Cc.p, { op: 'propose', kind: 'supply', to: D.pf.symbol, role: 'liefert', price: 0, quarters: 6 });
  g.firm.partner(D.p, { op: 'accept', id: D.pf.jvIn[0].id });
  const kA = A.s.fund.consensus, kB = B.s.fund.consensus, kC = Cc.s.fund.consensus;
  day(g, 1);
  assert.ok(Math.abs(A.pf.netChain - settings.game.netSupplyChainK) < 1e-9, 'Aufschlag beim Lieferanten');
  assert.ok(Math.abs(B.pf.netChain - settings.game.netSupplyChainK) < 1e-9, 'Aufschlag beim Abnehmer');
  assert.ok(A.s.fund.consensus > kA * 0.999 && B.s.fund.consensus > kB * 0.999);
  assert.equal(Cc.pf.netChain ?? 0, 0, 'ohne passende Kette kein Aufschlag');
  assert.ok(Cc.s.fund.consensus >= kC * 0.98);
  // Ansicht: Liste mit Lieferkette, öffentlich als Netz
  const rows = g.firm.view(A.p).firm.net.supply.rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].chain, true);
  assert.ok(g.firm.publicInfo(B.pf.symbol).net.supply[0].chain);
  assert.ok(NET.netEdges(g.firm).some((e) => e.from === A.pf.name && e.to === B.pf.name && e.chain));
  // Quartalszahlen des Lieferanten: Umsatz aus Lieferungen (gedeckelt)
  toReport(g, A.pf);
  const q = A.s.fund.quarters.at(-1);
  assert.ok(q.netRev > 0, 'Umsatz aus Lieferungen gebucht');
  assert.ok(q.netRev <= q.revenue * settings.game.netSupplyRevPct / 100 + 0.1, 'gedeckelt');
  assert.ok(!(q.revLed > 0) || q.revenue <= q.revLed * 1.2 + 1e-9, 'auch mit Lieferungen höchstens 20 % über den gebuchten Erlösen');
  const qd = D.s.fund.quarters.at(-1);
  assert.ok(!qd?.netRev, 'ohne Kette kein Zusatzumsatz');
  // Saisonwechsel: Vertrag und Aufschlag bleiben
  const left = A.pf.supply[0].left;
  g.endSeason();
  day(g, 1);
  assert.equal(A.pf.supply.length, 1, 'Vertrag läuft weiter');
  assert.equal(A.pf.supply[0].left, left);
  assert.ok(A.pf.netChain > 0);
  // Deckel je Firma
  assert.ok(NET.chainTarget({ ...g.firm, cfg: { ...settings.game, netSupplyChainK: 0.02 }, get: (id) => g.firm.get(id) }, A.pf) <= settings.game.netSupplyBonusMax + 1e-12);
});

test('Insolvenz eines Lieferpartners trifft die andere Seite nur begrenzt', async () => {
  const g = new Game({ store: new Store(dir()) });
  const A = await startup(g, { sector: 'energy' });
  const B = await startup(g, { sector: 'industry' });
  day(g, 2);
  g.firm.partner(A.p, { op: 'propose', kind: 'supply', to: B.pf.symbol, role: 'liefert', price: 0, quarters: 6, vol: 'gross' });
  g.firm.partner(B.p, { op: 'accept', id: B.pf.jvIn[0].id });
  day(g, 1);
  assert.ok(B.pf.netChain > 0);
  const k0 = B.s.fund.consensus / (1 + B.pf.netChain);
  const eq = B.s.fund.bs.eq;
  const vol = B.pf.supply[0].vol;
  g.firm.end(A.pf, 'insolvenz');
  const loss = eq - B.s.fund.bs.eq;
  assert.ok(loss > 0, 'Ausfall gebucht');
  assert.ok(loss <= eq * settings.game.netDefaultCapPct / 100 + 1, 'höchstens der Deckel vom Eigenkapital');
  assert.ok(loss <= vol * settings.game.netDefaultHitQ + 1, 'höchstens ein halbes Quartalsvolumen');
  assert.equal(B.pf.netHit.from, A.pf.name);
  assert.equal(B.pf.supply.length, 0, 'Vertrag beendet');
  assert.notEqual(B.pf.status, 'closed', 'keine Kettenreaktion');
  day(g, 1);
  assert.equal(B.pf.netChain, 0, 'Aufschlag zurückgenommen');
  assert.ok(B.s.fund.consensus > 0 && Number.isFinite(k0));
  // reguläres Ende (kein Insolvenzfall): kein Ausfall
  const Cc = await startup(g, { sector: 'energy' });
  const D = await startup(g, { sector: 'industry' });
  day(g, 1);
  g.firm.partner(Cc.p, { op: 'propose', kind: 'supply', to: D.pf.symbol, role: 'liefert', price: 0, quarters: 4 });
  g.firm.partner(D.p, { op: 'accept', id: D.pf.jvIn[0].id });
  const eqD = D.s.fund.bs.eq;
  g.firm.end(Cc.pf, 'aufgeloest');
  assert.ok(Math.abs(D.s.fund.bs.eq - eqD) < 1e-6, 'Auflösung: kein Ausfall');
  assert.equal(D.pf.netHit, undefined);
});
