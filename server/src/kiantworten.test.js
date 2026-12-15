// Gespeicherte Modellantworten (test/fixtures/kiantworten.json) durch den echten Weg: Rohtext → LlmAnalyzer (JSON aus
// Codeblock, Fließtext) → LlmHub (Sprachprüfung, Prüfung des Aufrufers) → Firmengeschichte bzw. Vorprüfung der
// Pressemitteilungen. Gute Antworten werden angenommen, reparierbare repariert (Satz mit echtem Ort, Geldzahl oder
// fremder Schrift entfällt), echte Firmen und zu viele Fehler weiterhin abgelehnt. Dazu der gezielte zweite Versuch
// der Firmengeschichte mit Hinweis auf den Ablehnungsgrund – nur, wenn das Stundenbudget reicht.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kiant-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { LlmHub } = await import('./llmhub.js');
const { LlmAnalyzer } = await import('./newsanalysis.js');
const { checkStory, closeJson, storyFromText, tameNumbers, STORY_ABROAD, STORY_MAX_REPAIR, P_STORY } = await import('./story.js');
const A = await import('./firmai.js');

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIX = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/kiantworten.json'), 'utf8'));
const YEAR = new Date().getFullYear();
const CTX = { minYear: 2001, maxYear: YEAR, facts: JSON.stringify({ firma: 'Testwerk AG', sitz: 'Mittelweiden', gruendungsjahr: 2001, mitarbeiter: '4.280' }), forbid: ['Novalith AG'] };

/** Sprachmodell-Server nachstellen: fetch liefert den gespeicherten Rohtext als Chat-Antwort */
function analyzerFor(raw, finish = 'stop') {
  const a = new LlmAnalyzer({ url: 'http://modell.test/v1', model: 'test' });
  const orig = globalThis.fetch;
  return {
    a,
    async chat(messages, o) {
      globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: raw }, finish_reason: finish }] }), { headers: { 'content-type': 'application/json' } });
      try { return await a.chat(messages, o); } finally { globalThis.fetch = orig; }
    },
  };
}
/** Rohtext durch Backend und Hub schicken; liefert {val, reasons, status} */
async function viaHub(raw, purpose, o) {
  const hub = new LlmHub(() => ({}));
  hub.purpose(purpose, { perHour: 10 });
  const b = analyzerFor(raw);
  hub.setBackend({ stats: b.a.stats, chat: (m, x) => b.chat(m, x) });
  const val = await hub.ask(purpose, [{ role: 'user', content: 'x' }], o);
  const st = hub.status().purposes.find((p) => p.name === purpose);
  return { val, st, hub };
}
const storyOpts = (extra = {}) => {
  const reasons = [], repaired = [];
  const validate = (obj, why = () => null) => checkStory(obj, { ...CTX, onRepair: (r) => repaired.push(...r), ...extra }, (x) => { reasons.push(x); return why(x); });
  validate.langChecked = true;
  return { o: { validate }, reasons, repaired };
};

test('Firmengeschichte: gute Antwort im Codeblock, abgeschnitten, als Abschnitte oder verschachtelt wird angenommen', async () => {
  for (const k of ['gut', 'abgeschnitten', 'abschnitte', 'verschachtelt']) {
    const { o, reasons } = storyOpts({ fallback: { short: 'Vorlage kurz für den Test hier.', chances: ['Vorlage-Chance eins für den Test.'], risks: ['Vorlage-Risiko eins für den Test.', 'Vorlage-Risiko zwei für den Test.'] } });
    const { val } = await viaHub(FIX.story[k], P_STORY, o);
    assert.ok(val, `${k}: ${reasons[0]}`);
    assert.match(val.model, /Wartungsverträgen/, `${k}: Geschäftsmodell gelesen`);
    assert.equal(val.milestones.length, 3, k);
    assert.equal(val.products.length, 2, k);
    assert.equal(val.chances.length, 2, k);
    assert.equal(val.risks.length, 2, k);
  }
  // abgeschnitten: der unvollständige letzte Eintrag fällt weg, die Vorlage ergänzt ihn
  const cut = closeJson(FIX.story.abgeschnitten);
  assert.equal(cut.risiken.length, 1);
  // abgeschnittenes JSON: kein inneres Teilobjekt (ein einzelner Meilenstein) als ganze Antwort
  const { extractJson } = await import('./newsanalysis.js');
  assert.equal(extractJson(FIX.story.abgeschnitten), null);
  assert.deepEqual(extractJson('Text { mit Klammer, dann {"text": "ok"}'), { text: 'ok' }, 'Klammer im Fließtext stört nicht');
  // Fließtext ohne Abschnitte: eigener, klarer Grund statt „Geschäftsmodell fehlt“
  const why = [];
  assert.equal(checkStory({ text: 'Die Testwerk AG ist eine Firma. Mehr weiß ich nicht.', plain: true }, CTX, (x) => { why.push(x); return null; }), null);
  assert.match(why[0], /Fließtext/);
  assert.equal(storyFromText('Kurz darauf kam nichts mehr.\nChancen gibt es viele.'), null, '„Kurz darauf“ ist keine Überschrift');
});

test('Firmengeschichte: einzelner Satz mit echtem Ort, Geldzahl oder fremder Schrift wird entfernt statt verworfen', async () => {
  const cases = { ortReparierbar: [/Brandenburg/, 'founding'], geldReparierbar: [/Millionen/, 'short'], fremdeSchrift: [/\p{Script=Han}/u, 'model'] };
  for (const [k, [gone, field]] of Object.entries(cases)) {
    const { o, reasons, repaired } = storyOpts();
    const { val, st } = await viaHub(FIX.story[k], P_STORY, o);
    assert.ok(val, `${k}: ${reasons[0]}`);
    assert.doesNotMatch(val[field], gone, `${k}: Satz entfernt`);
    assert.ok(val[field].length >= 20, `${k}: Feld noch gültig`);
    assert.equal(repaired.length, 1, k);
    assert.equal(st.ok, 1, `${k}: zählt als KI-Text`);
  }
  // ohne Reparatur abgelehnt: zeigt, dass die Prüfung selbst unverändert streng ist
  const raw = JSON.parse(FIX.story.ortReparierbar);
  const r = checkStory(raw, CTX);
  assert.ok(r && !/Brandenburg/.test(r.founding));
});

test('Firmengeschichte: echte Firma und zu viele Fehler bleiben abgelehnt; Kurzfeld ohne Rest nicht repariert', async () => {
  let { o, reasons } = storyOpts();
  let res = await viaHub(FIX.story.echteFirma, P_STORY, o);
  assert.equal(res.val, null);
  assert.match(reasons[0], /echte Firma oder Marke: „Telekom“/);
  assert.equal(res.st.rejects[0].reason, 'echte Firma oder Marke');
  ({ o, reasons } = storyOpts());
  res = await viaHub(FIX.story.zuVieleFehler, P_STORY, o);
  assert.equal(res.val, null, `mehr als ${STORY_MAX_REPAIR} Sätze wären weg`);
  assert.match(reasons[0], /echter Ort/);
  // einziger Satz im Geschäftsmodell mit Geldzahl: nach dem Entfernen fehlt das Pflichtfeld → ursprünglicher Grund
  const good = JSON.parse(FIX.story.verschachtelt).profil;
  const why = [];
  assert.equal(checkStory({ ...good, Geschäftsmodell: 'Der Umsatz lag zuletzt bei 120 Mio. € pro Jahr.' }, CTX, (x) => { why.push(x); return null; }), null);
  assert.match(why[0], /Geld- oder Kurszahl/);
  // fremde Schrift überall: weiterhin abgelehnt (Sprachprüfung jetzt in checkStory)
  why.length = 0;
  assert.equal(checkStory({ ...good, Kurzbeschreibung: '\u7a33\u56fa\u7a33\u56fa Firma \u7a33\u56fa aus Mittelweiden für alle.', Geschäftsmodell: '\u7a33\u56fa Pumpen \u7a33\u56fa für Stadtwerke im ganzen Land.', Chancen: ['\u7a33\u56fa Chance für die Firma hier.', 'Noch eine \u7a33\u56fa Chance für alle.'] }, CTX, (x) => { why.push(x); return null; }), null);
  assert.match(why[0], /fremde Schrift/);
});

test('Prompt-Hilfen: Millionenzahlen in den Daten entschärft, fiktive Regionen und Nachbarländer', async () => {
  assert.equal(tameNumbers('Internet für 1,8 Mio. Haushalte und 2 Mrd. Zugriffe'), 'Internet für Millionen Haushalte und Milliarden Zugriffe');
  const { COUNTRIES } = await import('./firmabroad.js');
  assert.deepEqual(STORY_ABROAD, Object.values(COUNTRIES).map((c) => c.name), 'gleiche Nachbarländer wie firmabroad.js');
});

// ---------------------------------------------------------------- Spiel: Reparatur, zweiter Versuch, Budget
Object.assign(settings.game, { dayMs: 20_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, spinoffEveryDays: 0, recallsEnabled: false });
settings.news.enabled = false;
function setup() {
  Object.assign(settings.game, { styEnabled: true, styLlm: true, styPerHour: 12, styEverySec: 60 });
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kiant-'))) });
  let t = Date.now();
  g.story.now = () => t;
  return g;
}
const settle = async (pred) => { for (let i = 0; i < 400 && !pred(); i++) await new Promise((r) => setImmediate(r)); };
function storyFrom(messages) {
  const f = JSON.parse(String(messages.at(-1).content).split('Daten: ')[1].split('\n')[0]);
  const [lo, hi] = String(f.jahreErlaubt).split(' bis ').map(Number);
  return {
    kurz: `${f.firma} ist ein erzählerisch beschriebenes Unternehmen aus ${f.sitz}.`,
    geschaeftsmodell: 'Verdient an Aufträgen von Betrieben und an laufenden Wartungsverträgen.',
    produkte: ['Eisvogel – ein Werkzeug für Werkstätten', 'Kranich – ein Dienst für Behörden'],
    gruendung: `Gegründet wurde ${f.firma} ${f.gruendungsjahr} in ${f.sitz}. Anfangs arbeiteten nur wenige Leute in einer Werkstatt. Später kamen Kunden aus ganz Wiborien dazu. Heute sind es rund ${f.mitarbeiter} Beschäftigte.`,
    meilensteine: [{ jahr: lo, text: 'Gründung in einer Werkstatt' }, { jahr: Math.round((lo + hi) / 2), text: 'Neue Halle am Stadtrand' }, { jahr: hi, text: 'Neue Marke Kranich' }],
    chancen: ['Viele Betriebe suchen verlässliche Partner.', 'Neue Dienste bringen laufende Einnahmen.'],
    risiken: ['Fachkräfte sind knapp.', 'Größere Wettbewerber drücken die Preise.'],
  };
}

test('Spiel: abgelehnte Firmengeschichte bekommt einen gezielten zweiten Versuch mit Hinweis', async () => {
  const g = setup();
  const seen = [];
  g.llm.setBackend({ stats: { lastError: null }, chat: async (m) => {
    seen.push(String(m.at(-1).content));
    const s = storyFrom(m);
    return seen.length === 1 ? { ...s, chancen: ['Die Telekom wird ein wichtiger Kunde.', s.chancen[1]] } : s;
  } });
  assert.equal(g.story.tick(), true);
  await settle(() => !g.story.pending.size);
  assert.equal(seen.length, 2, 'zweiter Versuch');
  assert.match(seen[1], /abgelehnt \(echte Firma oder Marke: „Telekom“\)/);
  assert.doesNotMatch(seen[0], /abgelehnt/);
  const sym = Object.entries(g.story.by).find(([, s]) => s.by === 'ki')?.[0];
  assert.ok(sym, 'zweiter Versuch angenommen');
  assert.ok(!g.story.get(sym).failedAt);
  const st = g.llm.status().purposes.find((p) => p.name === P_STORY);
  assert.equal(st.retried, 1);
  assert.equal(st.ok, 1);
  assert.equal(st.fallback, 0, 'erster Versuch zählt nicht als Rückfall');
  // Prompt: fiktive Regionen, Nachbarländer, nur Deutsch, keine Millionenzahlen, Beispiel aus der Vorlage
  const sys = g.story.request(sym).messages[0].content;
  for (const re of [/Talheimer Mittelland/, /Nordmark/, /lateinischer Schrift/, /Millionen oder Milliarden/, /Bundesländer/, /Beispiel für Form und Ton/]) assert.match(sys, re);
  assert.ok(!/Brandenburg|Bayern/.test(sys), 'keine echten Regionen im Prompt');
  assert.equal(g.story.request(sym).o.maxTokens, 2000);
});

test('Spiel: zweiter Versuch nur bei genug Budget, nie doppelt; Reparatur zählt als KI-Text', async () => {
  const g = setup();
  let n = 0;
  g.llm.setBackend({ stats: { lastError: null }, chat: async (m) => { n++; return { ...storyFrom(m), kurz: 'Wir empfehlen diese Aktie ausdrücklich allen Anlegern.' }; } });
  assert.equal(g.story.tick(), true);
  await settle(() => !g.story.pending.size);
  assert.equal(n, 2, 'erster und zweiter Versuch, kein dritter');
  assert.equal(Object.values(g.story.by).filter((s) => s.failedAt).length, 1);
  let st = g.llm.status().purposes.find((p) => p.name === P_STORY);
  assert.equal(st.fallback, 1, 'nach dem zweiten Fehlschlag gilt die Vorlage');
  // Budget knapp: kein zweiter Versuch
  const h = setup();
  let k = 0;
  h.llm.setBackend({ stats: { lastError: null }, chat: async (m) => { k++; return { ...storyFrom(m), kurz: 'Wir empfehlen diese Aktie ausdrücklich allen Anlegern.' }; } });
  settings.game.styPerHour = 2;
  assert.equal(h.story.tick(), true);
  await settle(() => !h.story.pending.size);
  assert.equal(k, 1, 'Budget knapp: nur ein Versuch');
  settings.game.styPerHour = 12;
  // Ausfall: kein zweiter Versuch
  const x = setup();
  let e = 0;
  x.llm.setBackend({ stats: { lastError: 'weg' }, chat: async () => { e++; throw new Error('Verbindung verloren'); } });
  x.story.tick();
  await settle(() => !x.story.pending.size);
  assert.equal(e, 1);
  // Reparatur: Satz mit echtem Ort fällt weg, Geschichte wird angenommen
  const y = setup();
  y.llm.setBackend({ stats: { lastError: null }, chat: async (m) => { const s = storyFrom(m); return { ...s, gruendung: `${s.gruendung} Ein Lager entstand später in Brandenburg.` }; } });
  y.story.tick();
  await settle(() => !y.story.pending.size);
  const ki = Object.values(y.story.by).find((s) => s.by === 'ki');
  assert.ok(ki && !/Brandenburg/.test(ki.founding));
  st = y.llm.status().purposes.find((p) => p.name === P_STORY);
  assert.equal(st.repaired, 1);
  // Probelauf: dieselbe Prüfung und Reparatur, aber keine Statistik
  const pr = await y.llm.probe(P_STORY, { backend: { chat: async (m) => { const s = storyFrom(m); return { ...s, gruendung: `${s.gruendung} Ein Lager entstand später in Brandenburg.` }; } } });
  assert.equal(pr.ok, true, pr.reason ?? pr.error);
  assert.ok(!/Brandenburg/.test(pr.text));
  assert.equal(y.llm.status().purposes.find((p) => p.name === P_STORY).repaired, 1, 'Probelauf zählt nicht');
});

// ---------------------------------------------------------------- Vorprüfung der Pressemitteilungen
test('Vorprüfung Pressemitteilungen: Kennwort robust gelesen, ohne Einschätzung weiterhin abgelehnt', async () => {
  assert.equal(A.checkFlagText('Einschätzung: ok – sachlich'), 'ok: sachlich');
  assert.equal(A.checkFlagText('**Kursaussage**: steigt'), 'kursaussage: steigt');
  assert.equal(A.checkFlagText('„unbedenklich“. Alles gut.'), 'ok: Alles gut.');
  assert.equal(A.checkFlagText('PROGNOSE'), 'prognose');
  assert.equal(A.checkFlagText('Okkulte Werbung'), null, 'kein Kennwort am Wortanfang');
  assert.equal(A.checkFlagText('Die Mitteilung klingt freundlich.'), null);
  assert.equal(A.checkFlagCoerce({ ergebnis: { Einschätzung: 'ok', Begründung: 'passt' } }), 'ok: passt');
  const expect = { gut: 'ok', einschaetzungDavor: 'ok', markdown: 'kursaussage', eigeneFelder: 'prognose', ohneKennwort: null };
  for (const [k, flag] of Object.entries(expect)) {
    A.resetTries();
    const hub = new LlmHub(() => ({}));
    const b = analyzerFor(FIX.pressecheck[k]);
    hub.setBackend({ stats: b.a.stats, chat: (m, x) => b.chat(m, x) });
    const notes = [];
    const F = { g: { llm: hub, day: 3, cfg: {} }, cfg: {}, adminNote: (t) => notes.push(t), touch: () => {} };
    A.registerLlm(F.g);
    const x = { id: `pm${k}`, title: 'Neues Produkt', text: 'Wir stellen heute unser neues Produkt vor.' };
    assert.equal(A.pressCheck(F, { id: 'f1', name: 'Testfirma' }, x), true);
    await settle(() => hub.status().purposes.find((p) => p.name === A.P.check).ok + hub.status().purposes.find((p) => p.name === A.P.check).failed > 0);
    const st = hub.status().purposes.find((p) => p.name === A.P.check);
    if (flag) {
      assert.equal(x.ai?.flag, flag, `${k}: ${JSON.stringify(st.rejects)}`);
      assert.equal(x.ai.by, 'ki', `${k}: Einschätzung des Modells ersetzt die Musterprüfung`);
      assert.ok(x.ai.why && !/^[*:]/.test(x.ai.why), `${k}: Begründung sauber`);
      assert.equal(notes.length, flag === 'ok' ? 0 : 1);
    } else {
      assert.equal(x.ai?.by, 'offline', 'ohne gültige Antwort bleibt der Hinweis der Musterprüfung');
      assert.equal(x.ai.flag, 'ok');
      assert.equal(st.rejects[0].reason, 'Einschätzung fehlt');
    }
  }
});
