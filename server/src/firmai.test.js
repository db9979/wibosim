// Spielerfirmen: Projekt-Zeitleiste (firmops.timeline) und KI-Texte (firmai.js) – Rückfall ohne Sprachmodell für jeden
// Punkt, Zahlenprüfung, Zwischenspeicher, Speicherung am Zustand, kein Einfluss auf Spielwerte.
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
const A = await import('./firmai.js');
const C = await import('./firmops.js');
const R = await import('./firmrules.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;
// Texte der Computerfirmen (Mitteilungen, Analysten, Zeugnis) belegen sonst die Warteschlange des Modells: hier geht es um die Spielerfirma
Object.assign(settings.game, { npcPressLlm: false, npcAnalystLlm: false, npcReviewLlm: false });

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmai-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const wait = (ms = 25) => new Promise((r) => setTimeout(r, ms));
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let no = 0;
const NAMES = ['Kiesel', 'Lindgrund', 'Moorfeld', 'Sandbach', 'Tannweg', 'Ulmenhof', 'Weidenau', 'Erlental', 'Fichtbach', 'Gerstrand'];
async function startup(g, { sector = 'tech' } = {}) {
  const n = NAMES[no++ % NAMES.length];
  const p = await player(g, `Chef${n}${no}`);
  g.firm.found(p, { ...FOUND, name: `${n} Werke`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
function toReport(g, pf) {
  const n = pf.reports;
  for (let i = 0; i < 200 && pf.reports === n && pf.status !== 'closed'; i++) day(g, 1);
}
/** Sprachmodell-Attrappe: antwort(system, user) → Text; zählt die Aufrufe je Zweck (am Systemprompt erkannt) */
function stub(g, answer) {
  const calls = [];
  g.llm.setBackend({ stats: {}, chat: async (messages) => { const sys = messages[0].content, user = messages.at(-1).content; calls.push({ sys, user }); return { text: answer(sys, user) }; } });
  return calls;
}

test('Zahlenprüfung: nur Zahlen aus den Daten', () => {
  assert.deepEqual(A.numbersOf('Ergebnis 1,2 Mio. € und 3.400 €'), ['12', '3400']);
  assert.equal(A.newNumber('Das Ergebnis stieg auf 1,2 Mio. €.', '{"ergebnis":"1,2 Mio. €"}'), null);
  assert.equal(A.newNumber('Das Ergebnis stieg um 17 %.', '{"ergebnis":"1,2 Mio. €"}'), '17');
  assert.ok(A.ADVICE_RE.test('Unser Kursziel liegt deutlich höher'));
  assert.ok(!A.ADVICE_RE.test('Wir investieren in neue Produkte'));
});

test('Projekt-Zeitleiste: Stufenbeginn, Entscheidungstag, Kosten je Stufe, Markteintritt, Beschleunigung, Altbestand', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  pf.firstProj = false;   // Laufzeiten ohne Startbonus (der steht in firmstart.test.js)
  toReport(g, pf);
  day(g, 2);
  g.firm.project(p, { op: 'start', size: 'mittel', budget: 'normal' });
  const x = pf.projects[0];
  assert.equal(x.stageStart, g.day, 'Beginn der Stufe = heute');
  assert.equal(x.endBy, 'tage', 'eigene Laufzeit je Stufe');
  const qd = settings.game.quarterDays ?? 21;
  const exp0 = R.stageQuarters(x.kind, 0, { size: 'mittel', budget: 'normal' }) * qd;
  assert.ok(x.stageEnd - x.stageStart >= Math.max(R.STAGE_MIN_DAYS, Math.floor(exp0 * 0.79)) && x.stageEnd - x.stageStart <= Math.ceil(exp0 * 1.21) + 1, 'Laufzeit aus Art, Umfang, Budget ± Zufall');
  assert.ok(x.paid[0] > 0 && Math.abs(x.paid[0] - x.spent) < 1, 'bezahlte Kosten der ersten Stufe');
  let v = g.firm.view(p).firm.ctl.projects[0];
  const tl = v.tl;
  assert.equal(tl.decide, x.stageEnd, 'Entscheidung am eigenen Tag der Stufe');
  assert.equal(tl.start, x.stageStart);
  assert.equal(v.stageEnd, x.stageEnd);
  // die Zeitleiste liest nur die Felder: anderes Ende wirkt ohne weitere Änderung
  const end0 = x.stageEnd;
  x.stageEnd = g.day + 3;
  assert.equal(g.firm.view(p).firm.ctl.projects[0].tl.left, 3);
  const cal = g.firm.view(p).firm.info.cal.find((c) => c.kind === 'project');
  assert.equal(cal?.day, g.day + 3, 'Kalender liest stageEnd');
  // Altbestand (bis 0.87): Entscheidung mit dem Quartalsbericht – der angekündigte Termin bleibt, dann eigene Laufzeiten
  x.endBy = 'bericht'; x.stageEnd = null; C.stageWindow(g.firm, pf, s, x);
  assert.equal(x.stageEnd, s.fund.nextEarningsDay);
  assert.equal(x.endBy, 'tage');
  x.stageEnd = end0;
  assert.equal(tl.total, tl.decide - tl.start);
  assert.equal(tl.left, tl.decide - g.day);
  assert.match(tl.label, /^Q[1-4]\/\d+$/);
  const st = R.STAGES[x.kind];
  assert.equal(tl.stages.length, st.length);
  assert.deepEqual(tl.stages.map((y) => y.status), st.map((_, i) => (i === 0 ? 'now' : 'open')));
  assert.equal(tl.stages[0].paid, true);
  assert.ok(tl.stages.slice(1).every((y) => y.cost > 0 && !y.paid && y.p > 0 && y.p < 1), 'offene Stufen: erwartete Kosten und Chance');
  const reach = tl.stages.reduce((a, y) => a * y.p, 1);
  assert.ok(Math.abs(tl.entry.p - reach) < 0.02, 'Chance bis zum Markteintritt = Produkt der Stufen');
  assert.equal(tl.entry.quarters, st.length, 'je Stufe eine Entscheidung');
  const rest = st.slice(1).reduce((a, _, i) => a + Math.max(R.STAGE_MIN_DAYS, Math.round(R.stageQuarters(x.kind, i + 1, { size: 'mittel', budget: 'normal' }) * qd)), 0);
  assert.equal(tl.entry.day, x.stageEnd + rest, 'Markteintritt: Entscheidungstag plus mittlere Laufzeit der weiteren Stufen');
  assert.ok(tl.stages.every((y, i) => i === 0 || y.end > tl.stages[i - 1].end), 'jede Stufe endet nach der vorigen');
  // Beschleunigung: die nächste Stufe wird mitbezahlt und am selben Tag entschieden – ihre Laufzeit entfällt
  g.firm.project(p, { op: 'accel', id: x.id });
  v = g.firm.view(p).firm.ctl.projects[0];
  assert.equal(v.tl.stages[1].status, 'now');
  assert.equal(v.tl.stages[1].accel, true);
  assert.equal(v.tl.stages[1].paid, true, 'Kosten der mitgezogenen Stufe bezahlt');
  assert.equal(v.tl.entry.quarters, st.length - 1);
  // Altbestand: ohne Stufenbeginn und Kostenaufteilung wird beim Laden nachgezogen bzw. ab dem letzten Bericht gerechnet
  delete x.stageStart; delete x.paid; x.stage = 1; x.accel = false;
  C.ensure(pf);
  assert.equal(x.stageStart, Math.max(x.day, pf.lastReportDay));
  // noch älterer Stand mit stageDay
  delete x.stageStart; x.stageDay = 5;
  C.ensure(pf);
  assert.equal(x.stageStart, 5);
  assert.equal(x.stageDay, undefined);
  v = g.firm.view(p).firm.ctl.projects[0];
  assert.equal(v.tl.spentOld, Math.round(x.spent), 'ohne Aufteilung: bisherige Kosten gesamt');
  assert.equal(v.tl.stages[0].cost, null);
  // abgeschlossen: kompakte Leiste (abgebrochen in Stufe 2)
  g.firm.project(p, { op: 'stop', id: x.id });
  const d = g.firm.view(p).firm.ctl.projDone[0];
  assert.equal(d.how, 'abgebrochen');
  assert.equal(d.at, 1);
  assert.equal(d.ok, false);
  assert.deepEqual(d.stages, st.map((y) => y.label));
});

test('Ohne Sprachmodell: überall Vorlagen, Spiel läuft identisch', async () => {
  A.resetTries();
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  const eq0 = s.fund.bs.eq;
  // 1. Vorstandsbrief
  toReport(g, pf);
  const b = pf.bridge.hist[0];
  assert.equal(b.letter.by, 'vorlage');
  assert.match(b.letter.text, new RegExp(b.label.replace('/', '\\/')));
  assert.equal(b.pubLetter, undefined, 'Startup: kein öffentlicher Brief');
  // 2. Coach: kein Modellsatz – höchstens der Satz der Offline-Textmaschine (aiBy offline), die Vorlage bleibt unter „Erklären“
  const v = g.firm.view(p).firm;
  assert.ok(v.info.coach.length > 0);
  assert.ok(v.info.coach.every((c) => !c.ai || c.aiBy === 'offline'));
  // 5. Lebensläufe
  assert.ok(v.depth.cands.length > 0 && v.depth.cands.every((c) => c.cv?.by === 'vorlage' && c.cv.text.includes(c.name) && !/\d/.test(c.cv.text)));
  // 6. Krise
  C.openCrisis(g.firm, pf, 'rueckruf');
  assert.equal(pf.crisis.story.by, 'vorlage');
  assert.match(pf.crisis.story.text, /Fehler/);
  assert.equal(g.firm.view(p).firm.ctl.crisis.story.text, pf.crisis.story.text);
  // 7. Produkt
  const prod = { id: 'x1', name: 'Projekt Nordlicht', size: 'mittel' };
  A.product(g.firm, pf, prod);
  assert.equal(prod.code, 'Projekt Nordlicht');
  assert.equal(prod.descBy, 'vorlage');
  assert.match(prod.desc, /Nordlicht/);
  // 4. Investorentag
  const d = { tone: 'selbstkritisch', letter: 'Liebe Aktionäre, Gewinn je Aktie 1,20 €.', questions: [{ id: 'q1', name: 'Bernd', text: 'Wie geht es mit dem Werk weiter?', answer: null }, { id: 'q2', name: 'Clara', text: 'Was ist mit der Marke?', answer: 'Wir werben mehr.' }] };
  assert.equal(A.idayAnswers(g.firm, pf, d), 1, 'nur unbeantwortete Fragen');
  assert.equal(d.questions[0].auto.by, 'vorlage');
  assert.match(d.questions[0].auto.text, /nicht alles gelungen|Fehler|hinter unserem Anspruch|nicht so, wie|zu spät/, 'selbstkritischer Ton');
  assert.equal(d.questions[1].auto, undefined, 'Gründer hat selbst geantwortet: keine Vorlage');
  // 3. und 8. Pressemitteilung: Artikel als Vorlage, keine Vorprüfung
  g.firm.view(p);
  const { press } = await import('./firminfo.js');
  press(g.firm, p, { title: 'Neue Werkstatt eröffnet', text: 'Unsere Teams arbeiten ab sofort in einer hellen, neuen Werkstatt am Hafen.' });
  assert.ok(g.news.some((x) => x.id === pf.press[0].nid), 'Pressemitteilung im Ticker');
  const art = g.news.find((x) => x.source === 'Börsenzeitung' && x.id.includes('-presse-'));
  assert.equal(art.press.by, 'vorlage');
  assert.equal(art.sentiment, 0);
  await wait();
  assert.equal(pf.press[0].ai.by, 'offline', 'ohne Modell: Hinweis der Musterprüfung');
  assert.equal(pf.press[0].ai.flag, 'ok');
  assert.match(pf.press[0].ai.why, /unbedenklich|Bedenken|beanstanden|In Ordnung/i);
  assert.ok(pf.press[0].ai.why.includes(pf.name), pf.press[0].ai.why);
  // Statistik: Rückfälle gezählt, Zwecke sichtbar
  const st = g.llm.status().purposes;
  for (const k of Object.values(A.P)) assert.ok(st.some((x) => x.name === k), `Zweck ${k} angemeldet`);
  assert.ok(s.fund.bs.eq > 0 && Number.isFinite(eq0));
});

test('Mit Sprachmodell: Texte werden nachgereicht, geprüft, gespeichert und nicht neu bestellt', async () => {
  A.resetTries();
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  let mode = 'gut';
  const calls = stub(g, (sys, user) => {
    if (/Brief zum Quartalsbericht/.test(sys)) {
      const erg = /"ergebnis":"([^"]+)"/.exec(user)?.[1] ?? '';
      return mode === 'zahl' ? 'Wir haben das Ergebnis um 9173 Prozent gesteigert. Das freut uns sehr und wir danken dem ganzen Team für die Arbeit. Alles läuft nach Plan, und wir bleiben bei unserer Linie.' : `Wir blicken auf ein bewegtes Quartal zurück. Am Ende steht ein Ergebnis von ${erg}. Den Weg dorthin zeigt die Gewinnbrücke. Wir bleiben bei unserem Kurs.`;
    }
    if (/Gründer-Coach/.test(sys)) return 'Schaut euch die Lage in Ruhe an und entscheidet in der nächsten Vorstandssitzung bewusst.';
    if (/Werdegänge/.test(sys)) {
      // ein Aufruf je Liste: je Person „Name: Werdegang“
      const names = [...user.matchAll(/^- ([^:]+):/gm)].map((m) => m[1]);
      return names.map((n) => `${n}: ${mode === 'zahl' ? 'Seit 2015 leitet die Person ein Team von 40 Leuten in einem großen Betrieb.' : 'Hat lange ein Entwicklungsteam bei einem Maschinenbauer im Norden Wiboriens geführt und gilt als besonnen.'}`).join('\n');
    }
    if (/konkrete Lage/.test(sys)) return 'Im Werk am Hauptsitz fallen Bauteile aus einer Charge aus, Händler melden enttäuschte Kunden.';
    if (/Marktnamen/.test(sys)) return 'Wärmewächter: Ein kleiner Regler, der Heizungen in Wiborien sparsamer laufen lässt.';
    if (/prüfst für die Spielleitung/.test(sys)) return 'kursaussage: Der Text deutet steigende Kurse an.';
    if (/Börsenzeitung/.test(sys)) return 'Die Firma meldet eine neue Werkstatt am Hafen. Die Redaktion gibt die Mitteilung ohne eigene Bewertung wieder.';
    if (/Investorentag/.test(sys)) return 'Wir haben aus Fehlern gelernt und stellen das Werk neu auf. Mehr dazu mit den nächsten Zahlen.';
    return 'Ein ganz normaler Satz ohne besondere Aussage für das Spiel.';
  });
  // 1. Brief: Text vom Modell, Zahl aus den Daten erlaubt
  toReport(g, pf);
  await wait();
  const b = pf.bridge.hist[0];
  assert.equal(b.letter.by, 'ki', 'Brief vom Modell');
  assert.match(b.letter.text, /bewegtes Quartal/);
  // erfundene Zahl → Vorlage bleibt
  mode = 'zahl';
  toReport(g, pf);
  await wait();
  assert.equal(pf.bridge.hist[0].letter.by, 'vorlage', 'erfundene Zahl abgelehnt');
  assert.ok(g.llm.rejects(A.P.letter).some((r) => /Zahl nicht in den Daten/.test(r.reason)));
  mode = 'gut';
  // 2. Coach: einmal bestellt, danach aus dem Zwischenspeicher
  g.firm.view(p);
  await wait();
  const v1 = g.firm.view(p).firm;
  assert.ok(v1.info.coach.some((c) => c.ai), 'formulierter Satz');
  const n1 = calls.filter((c) => /Gründer-Coach/.test(c.sys)).length;
  g.firm.view(p); g.firm.view(p);
  await wait();
  assert.equal(calls.filter((c) => /Gründer-Coach/.test(c.sys)).length, n1, 'nicht bei jedem Aufruf neu fragen');
  assert.ok(Object.keys(pf.coachAi).length >= 1, 'gespeichert an der Firma');
  // 5. Lebensläufe vom Modell (ohne Zahlen)
  const cv = g.firm.view(p).firm.depth.cands;
  assert.ok(cv.length === 3 * R.KEY_CANDS && cv.every((c) => c.cv.by === 'ki' && !/\d/.test(c.cv.text) && /Maschinenbauer/.test(c.cv.text)));
  assert.equal(calls.filter((c) => /Werdegänge/.test(c.sys)).length, 1, 'alle Lebensläufe einer Liste in einem Aufruf');
  // 6. Krise: Lage vom Modell, Wirkung unverändert
  const before = JSON.stringify(R.CRISES.rueckruf.options);
  C.openCrisis(g.firm, pf, 'rueckruf');
  await wait();
  assert.equal(pf.crisis.story.by, 'ki');
  assert.equal(JSON.stringify(R.CRISES.rueckruf.options), before);
  // 7. Produkt: Marktname vom Modell, Projektname bleibt als Kennung; umbenennen mit Prüfung
  const prod = { id: 'p7', name: 'Projekt Nordlicht', size: 'mittel' };
  pf.products.push(prod);
  A.product(g.firm, pf, prod);
  await wait();
  assert.equal(prod.name, 'Wärmewächter');
  assert.equal(prod.code, 'Projekt Nordlicht');
  assert.equal(prod.descBy, 'ki');
  assert.throws(() => g.firm.product(p, { op: 'rename', id: 'p7', name: 'Siemens Regler' }), /echten Firmen/);
  assert.throws(() => g.firm.product(p, { op: 'rename', id: 'p7', name: 'Regler 3000' }), /ohne Zahlen/);
  g.firm.product(p, { op: 'rename', id: 'p7', name: 'Heizfuchs' });
  assert.equal(prod.name, 'Heizfuchs');
  assert.equal(prod.named, true);
  // 8. Vorprüfung: Hinweis für die Spielleitung, Mitteilung bleibt veröffentlicht
  const { press } = await import('./firminfo.js');
  press(g.firm, p, { title: 'Neue Werkstatt eröffnet', text: 'Unsere Teams arbeiten ab sofort in einer hellen, neuen Werkstatt am Hafen.' });
  await wait();
  assert.equal(pf.press[0].ai.flag, 'kursaussage');
  assert.equal(pf.press[0].ai.by, 'ki', 'Einschätzung des Modells ersetzt die Musterprüfung');
  assert.ok(g.news.some((n) => n.id === pf.press[0].nid), 'keine Sperre');
  const adm = g.firm.adminView().press.list.find((x) => x.id === pf.press[0].id);
  assert.equal(adm.ai.label, 'versteckte Kursaussage');
  // 3. Artikel der Börsenzeitung vom Modell, ohne Kurswirkung
  const art = g.news.find((x) => x.source === 'Börsenzeitung' && x.id.includes('-presse-'));
  assert.equal(art.press.by, 'ki');
  assert.equal(art.sentiment, 0);
  // 4. Investorentag: Antwort vom Modell; hat der Gründer inzwischen geantwortet, bleibt seine Antwort
  const d = { tone: 'selbstkritisch', letter: 'Liebe Aktionäre, Gewinn je Aktie 1,20 €.', questions: [{ id: 'q9', name: 'Bernd', text: 'Wie geht es mit dem Werk weiter?', answer: null }] };
  A.idayAnswers(g.firm, pf, d);
  await wait();
  assert.equal(d.questions[0].auto.by, 'ki');
  // Einstellung aus: kein Text, keine Anfrage
  settings.game.firmAiCv = false;
  const n2 = calls.length;
  pf.cands = null;
  const v2 = g.firm.view(p).firm;
  await wait();
  assert.ok(v2.depth.cands.every((c) => c.cv.by === 'vorlage'));
  assert.equal(calls.filter((c) => /Werdegänge/.test(c.sys)).length, calls.slice(0, n2).filter((c) => /Werdegänge/.test(c.sys)).length);
  settings.game.firmAiCv = true;
  // Speichern und Laden: gespeicherte Texte bleiben
  const st = g.firm.snapshot?.() ?? null;
  assert.ok(st == null || JSON.stringify(st).includes('Heizfuchs'));
});

test('Öffentlicher Brief nur aus der groben Brücke (Grundgeschäft, Sondereffekte)', () => {
  const pf = { name: 'Kiesel Werke' };
  const b = { label: 'Q2/1', prevLabel: 'Q1/1', from: 1_000_000, to: 1_300_000, rows: [{ k: 'markt', label: 'Grundgeschäft', v: 200_000 }, { k: 'sonder', label: 'Sondereffekte', v: 100_000 }] };
  const t = A.letterTpl(pf, b, { pub: true });
  assert.match(t, /Grundgeschäft/);
  assert.match(t, /Sondereffekte/);
  assert.ok(!/Projekte|Energie|Förderung/.test(t));
  assert.equal(t.split('. ').length >= 3, true, 'drei bis vier Sätze');
  const full = A.letterTpl(pf, { ...b, op: 1_200_000, special: 100_000, rows: [{ k: 'markt', label: 'Grundgeschäft und Markt', v: 250_000 }, { k: 'energie', label: 'Energie und Dollar', v: -50_000 }, { k: 'foerderung', label: 'Förderung', v: 100_000 }] });
  assert.match(full, /Grundgeschäft und Markt/);
  assert.match(full, /Energie und Dollar/);
});

test('Projektnamen innerhalb der Firma eindeutig (auch KI-Produktnamen)', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf } = await startup(g);
  // ohne Startprodukte: deren Namen (aus dem Startwert der Firma) können mit den erwarteten Namen zusammenfallen
  pf.products = [];
  const orig = Math.random;
  try {
    Math.random = () => 0;   // Bausteine würden immer denselben Namen ergeben
    const a = C.projectNameFor(pf);
    pf.projDone = [{ name: a, day: 1, how: 'abgebrochen', spent: 0, stage: 0, kind: 'std' }];
    const b = C.projectNameFor(pf);
    assert.notEqual(a, b);
    assert.equal(b, `${a} II`);
    pf.products.push({ id: 'p1', name: b, code: b });
    assert.equal(C.projectNameFor(pf), `${a} III`);
  } finally { Math.random = orig; }
  assert.ok(A.nameTaken(pf, pf.products[0].name.toUpperCase()));
  assert.ok(!A.nameTaken(pf, pf.products[0].name, pf.products[0]) || pf.projDone.some((x) => x.name === pf.products[0].name), 'ohne das Produkt selbst');
});

test('Gehälter: Beträge unter 1 Mio. € in €, Übersicht je Führungskraft, Bewerber netto je Quartal', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  toReport(g, pf);
  const d0 = g.firm.view(p).firm.depth;
  assert.ok(d0.pay && d0.pay.keys === 0);
  const c = d0.cands[0];
  assert.ok(Number.isFinite(c.net) && Number.isFinite(c.gross));
  const raw = pf.cands.list.find((x) => x.id === c.id);
  // Paket 5: Gehalt und Wirkung in Euro (Band nach Umsatzklasse), verbucht als Anteil am Gewinnniveau
  const rev = C.revenueOf(s).year, E = C.qE(s);
  const salK = R.eurToLevel(R.keyCandSal(raw, rev), E);
  assert.equal(c.net, Math.round(R.keyNet(R.keyLevel(c.role, R.keyPow(raw), rev, E), salK) * E));
  assert.equal(c.salary, Math.round(R.keyCandSal(raw, rev) / 4));
  assert.equal(c.upfront, c.fee + c.hunter);
  if (c.net > 0 && c.upfront / c.net <= 40) assert.ok(Math.abs(c.payback - c.upfront / c.net) < 0.02);
  else assert.equal(c.payback, null);
  g.firm.keyPerson(p, { op: 'hire', id: c.id });
  let d = g.firm.view(p).firm.depth;
  const k = d.keys[0];
  assert.equal(k.paid, k.fee + k.hunter, 'zu Beginn: nur Antrittsgeld und Personalberater');
  assert.equal(k.raiseDay, null);
  assert.equal(d.pay.keys, k.salary);
  assert.ok(d.pay.shareE > 0 && d.pay.shareE < 1);
  assert.equal(d.pay.staff.label, R.WAGES[pf.staff.wage].label);
  assert.equal(d.pay.total, d.pay.keys + d.pay.staff.extra);
  const sal = k.salary;
  toReport(g, pf);
  d = g.firm.view(p).firm.depth;
  if (d.keys[0]) assert.ok(d.keys[0].paid >= k.fee + k.hunter + 0.5 * sal, 'Gehalt des Quartals erfasst');
  // Abfindung in der Entscheidungsliste in € statt „0,0 Mio. €“
  if (pf.keys[0]) {
    g.firm.keyPerson(p, { op: 'fire', id: pf.keys[0].id });
    const last = JSON.stringify(pf.decisions ?? pf.log ?? '');
    assert.ok(!/0,0 Mio/.test(last), 'keine 0,0 Mio. €');
  }
});
