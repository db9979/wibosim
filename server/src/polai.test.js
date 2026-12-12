// Politik: KI-Texte (polai.js) – Rückfall ohne Sprachmodell je Punkt, Prüfung der Vorlagen aus den Nachrichten
// (nur Bausteine, gedeckelt), Zahlenprüfung, nur erfundene Namen, Zwischenspeicher, Stundenlimit, Bürgerfragen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.LLM_URL = '';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const A = await import('./polai.js');
const { BILLS, BILL_TEMPLATES, NPC_PARTIES } = await import('./world.js');
const SP = await import('./stagepolitics.js');
const PV = await import('./popvoice.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-polai-'));
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
/** Sprachmodell-Attrappe: answer(system, user) → Text (wird zu {text}) oder Objekt (JSON-Antwort) */
function stub(g, answer) {
  const calls = [];
  g.llm.setBackend({ stats: {}, chat: async (messages) => { const sys = messages[0].content, user = messages.at(-1).content; calls.push({ sys, user }); const a = answer(sys, user); return typeof a === 'string' ? { text: a } : a; } });
  return calls;
}
/** Vorlage im Verfahren (ohne Abstimmung) */
function entry(g, bill = BILLS.find((b) => Object.keys(b.effects ?? {}).length >= 2) ?? BILLS[0]) {
  return { id: `t${Math.random().toString(36).slice(2, 7)}`, bill: { ...bill }, stage: 'ausschuss', source: 'catalog', stageEndsAt: g.clock.now() + 3_600_000, votes: {} };
}

test('Vorlagen aus den Nachrichten: nur feste Bausteine, Stärke klein/mittel, Wirkung gedeckelt, Zahlen und Namen geprüft', () => {
  const tpl = Object.keys(BILL_TEMPLATES)[0];
  const ok = { titel: 'Mehr Tempo für saubere Netze', begruendung: 'Die Meldung zeigt, dass Wiborien beim Ausbau hinterherhinkt und Betriebe warten.', baustein: tpl, branche: 'tech', staerke: 'mittel' };
  const d = A.validateDraft(ok, '{}');
  assert.equal(typeof d, 'object');
  assert.equal(d.template, tpl);
  assert.match(A.validateDraft({ ...ok, baustein: 'wunder' }), /unbekannter Baustein/);
  assert.match(A.validateDraft({ ...ok, branche: 'mond' }), /unbekannte Branche/);
  assert.match(A.validateDraft({ ...ok, staerke: 'gross' }), /Stärke nur klein oder mittel/);
  assert.match(A.validateDraft({ ...ok, begruendung: 'Die Förderung soll 40 Prozent mehr Gewinn für alle Betriebe bringen, sagt der Bericht.' }), /Zahl nicht in den Daten/);
  assert.equal(typeof A.validateDraft({ ...ok, begruendung: 'Laut Meldung warten 40 Betriebe auf den Anschluss, das bremst das ganze Land.' }, '{"meldung":"40 Betriebe warten"}'), 'object', 'Zahl aus der Meldung erlaubt');
  assert.match(A.validateDraft({ ...ok, titel: 'Vorschlag der SPD für Netze' }), /verbotenes Wort/);
  assert.match(A.validateDraft('kein objekt'), /keine JSON-Antwort/);
  // Wirkung nur aus dem Baustein, halbiert bei „klein“, höchstens DRAFT_MAX_EFF
  for (const [k, t] of Object.entries(BILL_TEMPLATES)) {
    for (const size of ['klein', 'mittel']) {
      const b = A.draftBill({ ...d, template: k, size, id: 'x' });
      assert.equal(b.key, `pp:${k}:tech`);
      assert.ok(Math.abs(b.effects.tech) <= A.DRAFT_MAX_EFF + 1e-9, `${k}/${size} gedeckelt`);
      assert.equal(Math.sign(b.effects.tech), Math.sign(t.eff), 'Richtung aus dem Baustein');
      assert.equal(Object.keys(b.effects).length, 1, 'nur die gewählte Branche');
      assert.ok(Math.abs(b.cost) <= Math.abs(t.cost ?? 0) + 1e-9);
    }
  }
});

test('Textprüfung: echte Parteien, Kursaussagen, Links und Programme', () => {
  assert.match(A.textIssue('Die CDU will das auch.'), /verbotenes Wort/);
  assert.equal(A.textIssue('Die Grüne Allianz will das auch.'), null, 'erfundene Partei in Wiborien erlaubt');
  assert.match(A.textIssue('Das treibt die Kurse nach oben.', { forbid: [A.MARKET_RE] }), /verbotenes Wort/);
  assert.match(A.textIssue('Mehr unter https://example.org'), /verbotenes Wort/);
  assert.match(A.textIssue('Wir senken die Abgaben um 3 %.', { noDigits: true }), /Zahl/);
  assert.throws(() => A.checkProgram('kurz'), /Programm: 40 bis 700/);
  assert.throws(() => A.checkProgram('Wir arbeiten eng mit der SPD zusammen und wollen gute Schulen für alle Kinder in Wiborien.'), /echten Parteien/);
  assert.match(A.checkProgram('Wir wollen gute Schulen, sichere Renten und bezahlbare Energie für ganz Wiborien.'), /Schulen/);
  for (const p of NPC_PARTIES) { const t = A.programTpl(p); assert.ok(t.includes(p.short) && t.length >= 40 && t.length <= 700); assert.equal(A.textIssue(t), null); }
});

test('Ohne Sprachmodell: jeder Punkt hat sofort eine Vorlage, Spielwerte bleiben unberührt', async () => {
  const g = new Game({ store: new Store(dir()) });
  assert.equal(g.llm.configured, false);
  const ai = g.pol.ai;
  // Zwecke angemeldet (Leitstand)
  const st = g.llm.status().purposes;
  for (const k of Object.values(A.P)) assert.ok(st.some((x) => x.name === k), `Zweck ${k} angemeldet`);
  // 1. ohne Modell: Vorschlag nach festen Regeln (Baustein aus Stichworten, Branche aus der Bewertung, Stärke klein)
  assert.equal(ai.noteNews('Regierung eines Nachbarlandes plant neue Regeln für Rechenzentren', true), false, 'Katalog passt: kein Vorschlag');
  assert.equal(ai.noteNews('Regierung eines Nachbarlandes plant neue Regeln für Rechenzentren', false), true);
  assert.equal(ai.drafts.length, 1);
  const od = ai.drafts[0];
  assert.equal(od.by, 'offline');
  assert.equal(od.template, 'regul');
  assert.equal(od.sector, 'tech');
  assert.equal(od.size, 'klein');
  assert.match(od.title, /für die Digitalwirtschaft$/);
  assert.ok(od.reason.length >= 30 && !/Nachbarland|Rechenzentr/.test(od.reason), od.reason);
  assert.equal(ai.noteNews('Datenleck bei großer Bank: Aufsicht ermittelt gegen Vorstand', false), false, 'höchstens alle polAiBillHours Stunden');
  assert.equal(ai.offlineDraft('Ölkonzern meldet Rekordgewinn im dritten Quartal'), false, 'ohne erkennbare Branche kein Vorschlag');
  const ob = ai.useDraft(ai.nextDraft());
  assert.equal(ob.ki, false);
  assert.equal(ob.news, true);
  assert.equal(ob.reason, od.reason);
  assert.ok(Math.abs(ob.effects.tech) <= A.DRAFT_MAX_EFF && ob.effects.tech < 0);
  assert.equal(ai.drafts.length, 0);
  ai.billAt = 0;
  // 2. Debatte: drei bis vier Beiträge
  const e = entry(g);
  const deb = SP.billDebate(g, e);
  const sp = SP.debateSpeeches(deb);
  assert.ok(sp.length >= 2 && sp.length <= 4);
  assert.ok(sp.every((x) => x.by === 'vorlage' && x.text.length > 40));
  assert.ok(SP.debateNewsText(deb).includes(deb.pro.name));
  // 3. Ausschussbericht
  const rep = ai.committee(e);
  assert.equal(rep.by, 'vorlage');
  assert.match(rep.text, /ausschuss/i);
  assert.equal(A.textIssue(rep.text, { forbid: [A.MARKET_RE] }), null, 'Bericht ohne Kursaussagen');
  // 4. Programme aller Parteien
  ai.ensurePrograms();
  for (const p of NPC_PARTIES) assert.equal(ai.programOf(p.id)?.by, 'vorlage');
  // 5. TV-Duell und Wahlkampf
  const [a, b] = NPC_PARTIES;
  const news = { id: 'duell-x', title: 'TV-Duell', source: 'Wahlkampf', real: false, sentiment: 0, sectors: [], ts: Date.now() };
  g.addNews(news, false);
  const sc = ai.duel({ winner: a, loser: b, news });
  assert.equal(sc.by, 'vorlage');
  assert.ok(sc.lines.length >= 3);
  assert.match(sc.lines.at(-1).text, new RegExp(a.short));
  assert.equal(news.press.by, 'vorlage');
  const r = ai.rally({ party: b, good: false });
  assert.equal(r.kind, 'patzer');
  assert.ok(g.pol.view().ai.scenes.length >= 2);
  // 6. Koalitionsverhandlungen
  const c = g.gov.coalition;
  assert.ok(c, 'Startkoalition');
  const n0 = g.news.length;
  const talks = ai.coalition(c, 'Neue Regierung');
  assert.ok(talks.steps.length >= 3 && talks.steps.length <= 4);
  assert.ok(talks.contract.text.length > 60);
  assert.equal(g.news.length - n0, talks.steps.length, 'je Schritt eine Meldung');
  assert.ok(g.gov.view().coalition.talks.steps.length >= 3);
  // 7. Misstrauensvotum: Begründung und Erwiderung
  const nc = { id: 'nc1', alt: { parties: NPC_PARTIES.filter((p) => !c.parties.includes(p.id)).slice(0, 2).map((p) => p.id) }, approval: 0.31, votes: {} };
  nc.alt.leader = nc.alt.parties[0];
  ai.noConf(nc);
  assert.equal(nc.motion.by, 'vorlage');
  assert.match(nc.motion.text, /31 %/);
  // 8./9. Reportage und Protestausgang (popvoice.js)
  const f = { gruppen: [{ id: 'arbeit', stimmung: 38, veraenderung: -4, gruende: ['Arbeitslosigkeit steigt'] }, { id: 'rente', stimmung: 61, veraenderung: 2, gruende: [] }] };
  const lines = PV.reportageTemplate(f, 'x');
  assert.equal(lines.length, 2);
  assert.ok(lines.every((l) => l.text.includes(l.name.split(' ').at(-1))));
  assert.match(PV.protestOutcomeTpl('arbeit', 'einigung', { days: 3, sectorName: 'Chemie' }), /3 Handelstagen/);
  // 11. Morgenbriefing: ohne Vorlage im Verfahren nichts, sonst Lage ohne Kursprognose
  g.pol.pipeline.push({ ...e, stage: 'lesung' });
  const brief = ai.briefing();
  assert.ok(brief?.items.length >= 1);
  assert.equal(brief.by, 'vorlage');
  assert.equal(A.textIssue(brief.text, { forbid: [A.MARKET_RE] }), null);
  g.cfg.polAiBrief = false;
  assert.equal(ai.briefing(), null, 'abschaltbar');
  g.cfg.polAiBrief = true;
  // 12. Enthüllung und Spende: nur Meldungen
  const story = ai.scandalStory({ firm: 'Kiesel Werke', founder: 'Chef Kiesel', sector: 'tech', bill: 'Förderung für Netze' });
  assert.equal(story.source, 'Börsenzeitung');
  assert.equal(story.press.by, 'vorlage');
  const p = await player(g, 'Spenderin');
  const party = NPC_PARTIES[0];
  assert.equal(ai.donation(p, party, { amount: 10_000, sector: 'tech', direction: 'Förderung' }), null, 'kleine Spende: keine Geschichte');
  const big = ai.donation(p, party, { amount: 300_000, sector: 'tech', direction: 'Förderung' });
  assert.match(big.press.text, /300\.000 €/);
  assert.equal(ai.donation(p, party, { amount: 300_000, sector: 'tech', direction: 'Förderung' }), null, 'Abstand zwischen zwei Enthüllungen');
  // Speichern und Laden
  const snap = JSON.parse(JSON.stringify(g.pol.snapshot()));
  const ai2 = new A.PolAi({ g, pipeline: [], proposals: [], inForceKey: () => false }, snap.ai);
  assert.equal(ai2.scenes.length, ai.scenes.length);
  assert.equal(ai2.programOf(NPC_PARTIES[0].id)?.text, ai.programOf(NPC_PARTIES[0].id)?.text);
});

test('Bürgerfragen: Frist, eigene Antwort einmal, Punkt Bürgernähe gedeckelt, sonst Antwort des Büros', async () => {
  const g = new Game({ store: new Store(dir()) });
  const ai = g.pol.ai;
  const p = await player(g, 'Ministerin');
  const other = await player(g, 'Andere');
  g.cfg.polAiCivicMax = 2;
  const good = 'Die Energiepreise belasten gerade Familien auf dem Land sehr. Wir prüfen deshalb eine gezielte Entlastung beim Heizen, sprechen mit den Versorgern über faire Tarife und bauen die Beratung zum Energiesparen in den Gemeinden aus. Darüber berichte ich im nächsten Monat.';
  const answers = [];
  for (let i = 0; i < 3; i++) {
    const q = ai.ask({ pid: p.id, office: 'Ministerium für Energie', topic: 'energie' });
    assert.equal(q.by, 'vorlage');
    assert.ok(q.text.includes('?'));
    assert.throws(() => ai.answer(other, q.id, good), /nicht gefunden/, 'nur die gefragte Person');
    assert.throws(() => ai.answer(p, q.id, 'Kurz.'), /30 bis 600/);
    assert.throws(() => ai.answer(p, q.id, 'Fragen Sie die SPD, die ist zuständig für all das hier.'), /echten Parteien/);
    const r = ai.answer(p, q.id, `${good} Teil ${'ABC'[i]} meiner Antwort mit neuen Gedanken: ${['Netze', 'Wärmepumpen', 'Speicher'][i]} sind der Schlüssel.`.replace(/^/, ['Erstens: ', 'Zweitens: ', 'Drittens: '][i]));
    answers.push(r);
    assert.throws(() => ai.answer(p, q.id, good), /schon beantwortet/, 'nur eine Antwort je Frage');
  }
  assert.deepEqual(answers.map((r) => r.reward), [true, true, false], 'höchstens polAiCivicMax Punkte je Saison');
  assert.equal(p.civic.pts, 2);
  assert.ok(g.news.some((n) => n.source === 'Bürgerfragen'));
  // Frist verpasst: neutrale Antwort des Büros, kein Punkt
  const q2 = ai.ask({ pid: other.id, office: 'Abgeordnete/r', topic: 'preise' });
  g.day = q2.due + 1;
  ai.questionsDay();
  assert.equal(q2.ansBy, 'buero');
  assert.equal(q2.good, false);
  assert.match(q2.answer, /Büro von Andere/);
  assert.throws(() => ai.answer(other, q2.id, good), /schon beantwortet|Frist/);
  // Ansicht: offene Fragen nur für die gefragte Person
  const q3 = ai.ask({ pid: other.id, office: 'Abgeordnete/r', topic: 'preise' });
  assert.ok(g.pol.view(other.id).ai.mine.some((x) => x.id === q3.id));
  assert.equal(g.pol.view(p.id).ai.mine.length, 0);
  assert.equal(g.pol.view().ai.mine, undefined, 'Broadcast ohne persönliche Fragen');
});

test('Mit Sprachmodell: Texte nachgereicht, geprüft, gespeichert, nicht neu bestellt; Stundenlimit; Vorschlag aus den Nachrichten', async () => {
  const g = new Game({ store: new Store(dir()) });
  const ai = g.pol.ai;
  ai.resetTries();
  let mode = 'gut';
  const tpl = Object.keys(BILL_TEMPLATES)[0];
  const calls = stub(g, (sys, user) => {
    if (/Referentin im Parlament/.test(sys)) return { titel: 'Schnellere Netze für Wiborien', begruendung: 'Die Meldung zeigt, dass Betriebe in Wiborien zu lange auf schnelle Anschlüsse warten müssen.', baustein: tpl, branche: 'tech', staerke: 'mittel' };
    if (/Fachausschusses/.test(sys)) return mode === 'zahl' ? 'Der Ausschuss erwartet 45 Prozent mehr Gewinn für die Branche. Das sei ein großer Schritt für das ganze Land und alle Betriebe dort.' : 'Der Ausschuss hat die Vorlage geprüft. Profitieren dürften einige Branchen, andere werden belastet. Für die Menschen im Alltag ändert sich wenig, der Haushalt bleibt im Blick.';
    if (/Kurzprogramm/.test(sys)) return 'Wir wollen ein Wiborien, in dem gute Arbeit, sichere Renten und saubere Energie zusammengehören. Dafür treten wir an – mit Mut, Augenmaß und einem klaren Plan.';
    if (/Koalitionsverhandlungen|Koalitionsvertrag/.test(sys)) return 'Die Partner haben sich nach langen Gesprächen geeinigt. Die neue Regierung will die Vorhaben zügig angehen, den Haushalt im Blick behalten und das Land gemeinsam voranbringen.';
    return 'Ein ganz normaler Satz ohne besondere Aussage für das Spiel in Wiborien.';
  });
  // 3. Ausschussbericht vom Modell
  const e = entry(g);
  ai.committee(e);
  await ai.settle();
  assert.equal(e.report.by, 'ki');
  assert.match(e.report.text, /geprüft/);
  // gleiche Vorlage: nicht neu bestellt
  const n1 = calls.filter((c) => /Fachausschusses/.test(c.sys)).length;
  ai.committee(e);
  await ai.settle();
  assert.equal(calls.filter((c) => /Fachausschusses/.test(c.sys)).length, n1, 'Versuchssperre: nicht neu bestellt');
  assert.equal(e.report.by, 'vorlage', 'neuer Bericht steht sofort als Vorlage');
  // erfundene Zahl → Vorlage bleibt
  mode = 'zahl';
  const e2 = entry(g);
  ai.committee(e2);
  await ai.settle();
  assert.equal(e2.report.by, 'vorlage');
  assert.ok(g.llm.rejects(A.P.committee).some((r) => /Zahl nicht in den Daten/.test(r.reason)));
  mode = 'gut';
  // 4. Programme vom Modell, gespeichert
  ai.ensurePrograms();
  await ai.settle();
  assert.equal(ai.programOf(NPC_PARTIES[0].id).by, 'ki', JSON.stringify([g.llm.rejects(A.P.program), ai.programs[NPC_PARTIES[0].id]]));
  assert.equal(JSON.parse(JSON.stringify(ai.snapshot())).programs[NPC_PARTIES[0].id].by, 'ki');
  // 1. Vorschlag aus den Nachrichten: als Entwurf, Wirkung aus dem Baustein, Ratenbegrenzung
  assert.equal(ai.noteNews('Regierung eines Nachbarlandes plant neue Regeln für Rechenzentren', true), false, 'Katalog passt: kein Vorschlag');
  assert.equal(ai.noteNews('Regierung eines Nachbarlandes plant neue Regeln für Rechenzentren', false), true);
  await ai.settle();
  assert.equal(ai.drafts.length, 1);
  assert.equal(ai.noteNews('Eine weitere Meldung über langsame Netze im ganzen Land', false), false, 'höchstens alle polAiBillHours Stunden');
  const d = ai.nextDraft();
  const bill = ai.useDraft(d);
  assert.equal(bill.ki, true);
  assert.ok(Math.abs(bill.effects.tech) <= A.DRAFT_MAX_EFF);
  assert.equal(ai.drafts.length, 0);
  // Stundenlimit je Punkt
  g.cfg.polAiPerHour = 1;
  const before = calls.length;
  const e3 = entry(g), e4 = entry(g);
  g.llm.purposes.get(A.P.committee).used = 0;
  ai.committee(e3); ai.committee(e4);
  await ai.settle();
  assert.equal(calls.length - before, 1, 'nur eine Anfrage je Stunde');
  assert.equal(e3.report.by, 'ki');
  assert.equal(e4.report.by, 'vorlage', 'darüber hinaus bleibt die Vorlage');
  // Einstellung aus: gar keine Anfrage
  g.cfg.polAiPerHour = 12;
  g.cfg.polAiCommittee = false;
  const b2 = calls.length;
  ai.committee(entry(g));
  await ai.settle();
  assert.equal(calls.length, b2);
  g.cfg.polAiCommittee = true;
  // 6. Koalition vom Modell
  const talks = ai.coalition(g.gov.coalition, null, false);
  await ai.settle();
  assert.equal(talks.contract.by, 'ki');
  assert.ok(talks.steps.every((s) => s.by === 'ki'));
  await wait();
});
