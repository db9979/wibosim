// Werkstatt: (3) Coach und Leitstand überstehen einen Neustart, (5) Probelauf und Ablehnungsstatistik,
// (6) Ton und Länge je Funktion, Rundungs-Toleranz der Zahlenprüfung. Jeweils mit Modell (Fake-Backend), ohne Modell
// (Vorlage) und mit werfendem bzw. kaputtem Modell (Sicherung, Rückweg).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kiw-'));
const { settings, updateSettings, publicSettings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { LlmHub } = await import('./llmhub.js');
const { OpsDesk, collectFacts } = await import('./opsdesk.js');
const { factsCheck, factsOnly, parseDe } = await import('./press.js');
const { styleFor, styleKeys, cleanHint, KI_STYLE_FUNCS, ROUND_KEY } = await import('./kistyle.js');
const { LlmAnalyzer } = await import('./newsanalysis.js');
const { startMockLlm } = await import('../test/mock-llm.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false,
  coachEnabled: true, coachLlm: true, coachHelpEnabled: true, coachHelpLlm: true, coachAskPerPlayer: 10 });
settings.news.enabled = false;

const tick = async (n = 50) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const fake = (fn) => ({ stats: { lastError: null }, chat: async (m, o) => fn(m, o) });
const throwing = () => ({ stats: { lastError: 'weg' }, chat: async () => { throw new Error('Verbindung abgelehnt'); } });
const newGame = (dir) => new Game({ store: new Store(dir), sendTo: () => {}, broadcast: () => {} });

// ================================================================ (3) Persistenz
test('Coach: Tagesnotiz, Antworten und ausgelöste Stopps überstehen einen Neustart (ohne Modell)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kiw-c-'));
  const g = newGame(dir);
  const p = (await g.register({ name: 'Persistina', password: 'geheim123' })).player;
  const s = [...g.stocks.values()].find((x) => x.kind === 'stock');
  const note = g.coach.note(p);
  assert.equal(note.by, 'vorlage');
  const a = g.coach.ask(p, { q: 'Wie hoch sind meine Gebühren?' }).answer;
  const h = g.coach.help(p, { q: 'Was ist ein Leerverkauf?' }).answer;
  g.coach.noteTrigger({ owner: p.id, symbol: s.symbol, type: 'stop', side: 'sell' }, { trig: s.last * 0.98, qty: 3, price: s.last * 0.97 });
  g.flush(true);   // Herunterfahren: speichert auch den Coach sofort
  const sv = g.store.metaGet('kiCoach');
  assert.ok(sv?.notes?.length && sv.answers?.length && sv.triggers?.length, 'eigener Meta-Eintrag geschrieben');
  g.store.close();

  const g2 = newGame(dir);
  const p2 = g2.players.get(p.id);
  assert.equal(g2.coach.notes.get(p.id)?.text, note.text, 'Tagesnotiz wieder da');
  assert.equal(g2.coach.note(p2).text, note.text, 'gilt weiter bis zum nächsten Handelsschluss');
  assert.equal(g2.coach.result(p2, a.id)?.text, a.text, 'Coach-Antwort nachladbar');
  assert.equal(g2.coach.result(p2, h.id)?.items?.length, h.items.length, 'Hilfe-Antwort samt Treffern');
  assert.equal(g2.coach.triggers.get(p.id)?.[0]?.symbol, s.symbol, 'Stopp-Erklärung bleibt');
  assert.ok(g2.coach.tips(p2).some((t) => t.topic === 'stopp' && t.symbol === s.symbol), 'Hinweis zum ausgelösten Stopp');
  // neue Antworten bekommen neue Kennungen (kein Zusammenstoß mit gespeicherten)
  const b = g2.coach.ask(p2, { q: 'Wie verteile ich mein Risiko?' }).answer;
  assert.ok(![a.id, h.id].includes(b.id));
  g2.store.close();
});

test('Coach: laufende Modellanfragen gelten nach dem Neustart als beendet, alte Einträge werden aufgeräumt', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kiw-c2-'));
  const g = newGame(dir);
  const p = (await g.register({ name: 'Wartender', password: 'geheim123' })).player;
  g.llm.setBackend(fake(() => new Promise(() => {})));   // antwortet nie
  const a = g.coach.ask(p, { q: 'Warum hat mein Stopp ausgelöst?' }).answer;
  assert.equal(a.pending, true);
  // sehr alte Einträge eines zweiten Spielers
  const q = (await g.register({ name: 'Altlast', password: 'geheim123' })).player;
  const old = g.clock.now() - 30 * 86_400_000;
  g.coach.notes.set(q.id, { at: old, day: 1, text: 'alt', by: 'vorlage' });
  g.coach.answers.set(q.id, [{ id: 'c999', kind: 'coach', q: 'x', text: 'alt', by: 'vorlage', ts: old }]);
  g.coach.triggers.set(q.id, [{ ts: old, symbol: 'X' }]);
  g.coach.answers.set('gibt-es-nicht', [{ id: 'c998', kind: 'coach', text: 'weg', ts: g.clock.now() }]);
  assert.ok(g.coach.saveNow());
  g.flush(true);   // Spieler speichern
  g.store.close();
  const g2 = newGame(dir);
  assert.equal(g2.coach.result(g2.players.get(p.id), a.id)?.pending, false, 'Vorlage bleibt, Warten beendet');
  assert.equal(g2.coach.notes.has(q.id), false);
  assert.equal(g2.coach.answers.has(q.id), false);
  assert.equal(g2.coach.triggers.has(q.id), false);
  assert.equal(g2.coach.answers.has('gibt-es-nicht'), false, 'gelöschte Spieler fallen heraus');
  g2.store.close();
});

test('Coach: Modelltext wird gespeichert und nur gebündelt geschrieben', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kiw-c3-'));
  const g = newGame(dir);
  const p = (await g.register({ name: 'Kiara', password: 'geheim123' })).player;
  g.llm.setBackend(fake(() => ({ text: 'Dein Depot ist noch leer. Ein guter Anfang sind drei Werte aus verschiedenen Branchen im Spiel.' })));
  let puts = 0;
  const orig = g.store.metaPut.bind(g.store);
  g.store.metaPut = (k, v) => { if (k === 'kiCoach') puts++; return orig(k, v); };
  g.coach.note(p, { fresh: true });
  g.coach.ask(p, { q: 'Was fällt dir auf?' });
  await tick();
  assert.equal(puts, 0, 'nicht bei jeder Änderung schreiben');
  assert.ok(g.coach.saveNow());
  assert.equal(puts, 1);
  assert.equal(g.coach.saveNow(), false, 'ohne Änderung kein zweites Schreiben');
  g.flush(true);
  g.store.close();
  const g2 = newGame(dir);
  assert.equal(g2.coach.notes.get(p.id).by, 'ki');
  assert.equal(g2.coach.answers.get(p.id)[0].by, 'ki');
  g2.store.close();
});

/** kleine Spielwelt für den Leitstand */
function fakeGame() {
  const now = Date.now();
  return {
    players: new Map([['p:1', { id: 'p:1', name: 'Anna', lastSeen: now, joined: now - 9e8 }]]), day: 5, season: { n: 2, endsAt: now + 4e8 },
    market: { phase: 'continuous' }, cases: [], isOnline: () => true,
    listed: () => [{ symbol: 'AAA', name: 'Alpha Werke', kind: 'stock', last: 110, prevClose: 100 }],
    index: () => ({ value: 10_123, change: 1.2 }), econ: { publicMacro: () => ({ rate: 2.5, inflation: 3.1, gdp: 0.8, unemployment: 5.2 }) },
  };
}
const memStore = () => { const m = new Map(); return { m, metaGet: (k) => (m.has(k) ? JSON.parse(m.get(k)) : null), metaPut: (k, v) => m.set(k, JSON.stringify(v)) }; };
const opsDesk = (hub, store, now = Date.now) => new OpsDesk({ hub, store, now, cfg: () => ({ opsLlmPerHour: 20 }), facts: () => collectFacts({ game: fakeGame(), now: now() }) });

test('Leitstand: Zusammenfassung und Entwürfe überstehen einen Neustart, Alte fallen heraus', async () => {
  const store = memStore();
  const hub = new LlmHub();
  const ops = opsDesk(hub, store);
  const s = ops.summarize();
  const d1 = ops.draft({ kind: 'wartung', note: 'Neustart um 20 Uhr' });
  const d2 = ops.draft({ kind: 'markt' });
  ops.removeDraft(d1.id);
  ops.saveNow();
  const ops2 = opsDesk(new LlmHub(), store);
  assert.equal(ops2.view().summary.text, s.text);
  assert.equal(ops2.view().summary.preview, undefined, 'keine Vorschau, sondern die gespeicherte Zusammenfassung');
  assert.deepEqual(ops2.drafts.map((d) => d.id), [d2.id]);
  assert.ok(ops2.draft({ kind: 'frei' }).id > d2.id, 'Kennungen laufen weiter');
  // 15 Tage später: Entwürfe und Zusammenfassung sind aufgeräumt
  const later = () => Date.now() + 15 * 86_400_000;
  ops2.saveNow();
  const ops3 = opsDesk(new LlmHub(), store, later);
  assert.equal(ops3.drafts.length, 0);
  assert.equal(ops3.summary, null);
});

test('Leitstand: Modelltext wird nach dem Eintreffen gespeichert, ein Ausfall lässt die Vorlage stehen', async () => {
  const store = memStore();
  const hub = new LlmHub(() => ({ llmBreakerFails: 1, llmBreakerSec: 60 }));
  hub.setBackend(fake(() => ({ text: 'Achtung an alle: Heute Abend gibt es eine kurze Wartungspause. Danke für eure Geduld!' })));
  const ops = opsDesk(hub, store);
  const d = ops.draft({ kind: 'wartung' });
  await tick();
  assert.equal(d.by, 'ki');
  ops.saveNow();
  assert.equal(opsDesk(new LlmHub(), store).drafts[0].by, 'ki');
  hub.setBackend(throwing());
  const d2 = ops.draft({ kind: 'saison' });
  await tick();
  assert.equal(d2.by, 'vorlage');
  assert.equal(d2.pending, false);
  ops.saveNow();
  assert.equal(opsDesk(new LlmHub(), store).drafts[0].by, 'vorlage');
});

// ================================================================ (5) Ablehnungsstatistik und Probelauf
test('Ablehnungsgründe werden je Zweck gezählt; validate ohne zweiten Parameter bleibt gültig', async () => {
  const hub = new LlmHub(() => ({ llmBreakerFails: 5, llmRetry: false }));   // ohne zweiten Versuch: jede Antwort zählt einmal
  hub.purpose('x', { perHour: 50 });
  let reply = { text: 'zu kurz' };
  hub.setBackend(fake(() => reply));
  assert.equal(await hub.askText('x', 'S', 'U', { minLen: 20 }), null);
  reply = { text: 'Der DAX schloss heute deutlich im Plus, die Stimmung war gut.' };
  assert.equal(await hub.askText('x', 'S', 'U', { forbid: [/\bDAX\b/] }), null);
  reply = { text: 'Der Kurs stieg um 17 Prozent, ein starker Tag für alle Anleger.' };
  assert.equal(await hub.askText('x', 'S', 'U', { validate: (t, why) => why('Zahl nicht in den Daten: „17“') }), null);
  assert.equal(await hub.askText('x', 'S', 'U', { validate: (t, why) => why('Zahl nicht in den Daten: „18“') }), null);
  assert.ok(await hub.askText('x', 'S', 'U', { validate: (t) => t }), 'alte Prüfung mit einem Parameter');
  reply = { nix: 1 };
  assert.equal(await hub.askText('x', 'S', 'U'), null);
  // unbrauchbare Antwort (Backend meldet e.unusable): eigener Fall, Sicherung bleibt zu
  hub.setBackend(fake(() => { const e = new Error('kein JSON in der Antwort: Leider weiß ich'); e.unusable = true; throw e; }));
  assert.equal(await hub.askText('x', 'S', 'U'), null);
  assert.equal(hub.status().breaker.fails, 0);
  assert.equal(hub.status().totals.unusable, 1);
  hub.setBackend(throwing());
  assert.equal(await hub.askText('x', 'S', 'U'), null);
  const r = hub.status().purposes.find((p) => p.name === 'x').rejects;
  const by = Object.fromEntries(r.map((x) => [x.reason, x]));
  assert.equal(by['Zahl nicht in den Daten'].n, 2);
  assert.equal(by['Zahl nicht in den Daten'].example, '„18“', 'letztes Beispiel');
  assert.equal(r[0].reason, 'Zahl nicht in den Daten', 'häufigster Grund zuerst');
  assert.ok(by['zu kurz'] && by['verbotenes Wort'] && by['kein Feld „text“ in der Antwort']);
  for (const k of ['zu kurz', 'verbotenes Wort', 'Zahl nicht in den Daten']) assert.equal(by[k].kind, 'abgelehnt', k);
  assert.equal(by['kein JSON in der Antwort'].kind, 'unbrauchbar');
  assert.equal(by['kein JSON in der Antwort'].example, 'Leider weiß ich');
  assert.equal(by['Verbindung abgelehnt'].kind, 'ausfall');
  assert.match(by['verbotenes Wort'].example, /DAX/);
});

test('Probelauf: Vorlage, Rohantwort, geprüfter Text, Dauer und Prompt – am Budget vorbei', async () => {
  const hub = new LlmHub();
  hub.purpose('demo', { label: 'Demo', perHour: 0 });   // Budget 0: im Spiel aus, Probelauf geht trotzdem
  hub.sampler('demo', () => ({ system: 'Du schreibst Demo-Texte.', user: 'Daten: {"wert":"10.123"}', o: { minLen: 10, maxLen: 300, validate: (t, why) => (factsCheck(t, '10.123', 2).ok ? t : why(`Zahl nicht in den Daten: „${factsCheck(t, '10.123', 2).bad}“`)) }, template: 'Vorlage: Wert 10.123.' }));
  // ohne Modell: Rückweg mit Vorlage und Prompt
  let r = await hub.probe('demo');
  assert.equal(r.configured, false);
  assert.equal(r.template, 'Vorlage: Wert 10.123.');
  assert.match(r.prompt.system, /Demo-Texte[\s\S]*JSON-Objekt/);
  assert.match(r.error, /Kein Sprachmodell/);
  // mit Modell: gerundete Zahl wird angenommen
  r = await hub.probe('demo', { backend: fake(() => ({ text: 'Der Wert liegt bei rund 10.000 Punkten.' })) });
  assert.equal(r.ok, true);
  assert.equal(r.text, 'Der Wert liegt bei rund 10.000 Punkten.');
  assert.match(r.raw, /rund 10\.000/);
  assert.ok(r.ms >= 0);
  assert.equal(r.source, 'beispiel');
  // erfundene Zahl: Ablehnungsgrund nennt sie
  r = await hub.probe('demo', { backend: fake(() => ({ text: 'Der Wert liegt bei 12.500 Punkten, sagt die Redaktion.' })) });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'Zahl nicht in den Daten: „12.500“');
  // werfendes Modell: Fehler, Sicherung bleibt unberührt
  assert.equal(r.kind, 'abgelehnt');
  r = await hub.probe('demo', { backend: throwing() });
  assert.equal(r.ok, false);
  assert.equal(r.kind, 'ausfall');
  assert.match(r.error, /Verbindung abgelehnt/);
  // unbrauchbare Antwort: getrennt von Ausfall und Ablehnung, Rohtext sichtbar
  r = await hub.probe('demo', { backend: fake((m, o) => { o.onRaw?.('Ich denke nach …'); const e = new Error('kein JSON in der Antwort'); e.unusable = true; throw e; }) });
  assert.equal(r.kind, 'unbrauchbar');
  assert.equal(r.raw, 'Ich denke nach …');
  assert.match(r.reason, /^Antwort unbrauchbar: kein JSON/);
  assert.equal(hub.status().breaker.fails, 0, 'Probelauf löst die Sicherung nicht aus');
  assert.equal(hub.status().purposes[0].used, 0, 'kein Budget verbraucht');
  assert.equal(hub.status().purposes[0].probe, true);
  // Zeitlimit
  r = await hub.probe('demo', { backend: fake(() => new Promise(() => {})), timeoutMs: 50 });
  assert.match(r.error, /keine Antwort nach/);
  // unbekannter Zweck und Zweck ohne Beispiel
  assert.match((await hub.probe('gibtsnicht')).error, /Unbekannter Zweck/);
  hub.purpose('leer');
  assert.match((await hub.probe('leer')).error, /noch keine Beispieldaten/);
});

test('Probelauf: ohne Beispiel-Erzeuger wird die letzte echte (oder gemerkte) Anfrage wiederholt; nur einer gleichzeitig', async () => {
  const hub = new LlmHub();
  hub.purpose('rede', { perHour: 0 });
  hub.remember('rede', 'System der Rede', 'Daten der Rede', { minLen: 5, template: 'Vorlagenrede' });
  let r = await hub.probe('rede', { backend: fake((m) => ({ text: `Antwort auf ${m.at(-1).content}` })) });
  assert.equal(r.source, 'letzte');
  assert.equal(r.template, 'Vorlagenrede');
  assert.equal(r.text, 'Antwort auf Daten der Rede');
  // nicht-Text-Anfrage (Rivalen): Objekt wird geprüft und als JSON gezeigt
  hub.purpose('rivalen', { perHour: 0 });
  await hub.ask('rivalen', [{ role: 'user', content: 'Lage?' }], { validate: (o) => (o.mood ? { mood: o.mood } : null) });
  r = await hub.probe('rivalen', { backend: fake(() => ({ mood: 'gut', extra: 1 })) });
  assert.equal(r.text, '{"mood":"gut"}');
  // gleichzeitig
  const slow = fake(() => new Promise((res) => setTimeout(() => res({ text: 'langsam, aber fertig' }), 30)));
  const [x, y] = await Promise.all([hub.probe('rede', { backend: slow }), hub.probe('rede', { backend: slow })]);
  assert.equal(x.ok, true);
  assert.equal(y.busy, true);
});

test('Probelauf gegen das Ersatzmodell: Rohtext auch bei kaputter Antwort, Ausfall ohne Wartezeit', async () => {
  let mode = 'junk';
  const srv = await startMockLlm(0, () => mode);
  try {
    const backend = new LlmAnalyzer({ url: `http://127.0.0.1:${srv.address().port}/v1`, model: 'mock', timeoutMs: 3000 });
    const hub = new LlmHub();
    hub.purpose('demo');
    hub.sampler('demo', () => ({ system: 'Sys', user: 'Hallo Modell', o: { minLen: 10 } }));
    let r = await hub.probe('demo', { backend });
    assert.equal(r.raw, 'Leider weiß ich das nicht.', 'Rohantwort trotz fehlendem JSON');
    assert.equal(r.text, 'Leider weiß ich das nicht.', 'Klartext ohne JSON wird als Text übernommen (seit 0.50.1)');
    // abgeschnittener Denkblock: wirklich unbrauchbar, Rohtext trotzdem sichtbar
    mode = 'think';
    r = await hub.probe('demo', { backend: new LlmAnalyzer({ url: `http://127.0.0.1:${srv.address().port}/v1`, model: 'mock', timeoutMs: 3000, noThink: false }) });
    assert.match(r.raw, /<think>/);
    assert.match(r.error, /kein JSON/);
    mode = 'ok';
    r = await hub.probe('demo', { backend });
    assert.equal(r.ok, true);
    assert.match(r.text, /Ersatzmodells/);
    mode = 'down';
    r = await hub.probe('demo', { backend });
    assert.equal(r.ok, false);
    assert.match(r.error, /HTTP 503/);
  } finally { srv.close(); }
});

test('Probelauf im Spiel: Coach, Hilfe-Chat, Presse und Leitstand liefern Beispiele aus den Spieldaten, ohne etwas zu ändern', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kiw-g-'));
  const g = newGame(dir);
  await g.register({ name: 'Probina', password: 'geheim123' });
  new OpsDesk({ hub: g.llm, cfg: () => settings.game, facts: () => collectFacts({ game: g }) });
  const before = { issues: g.press.issues.length, notes: g.coach.notes.size, answers: g.coach.answers.size };
  const backend = fake((m) => {
    const u = String(m.at(-1).content);
    return { text: `Beispieltext zur Anfrage mit ${u.length} Zeichen Daten. Ein zweiter Satz rundet das ab.` };
  });
  for (const purpose of ['coach', 'coachHilfe', 'pressNews', 'pressPaper', 'opsSummary', 'opsDraft']) {
    const r = await g.llm.probe(purpose, { backend });
    assert.equal(r.source, 'beispiel', purpose);
    assert.ok(r.template?.length > 10, `${purpose}: Vorlage`);
    assert.ok(r.prompt.user.length > 10, `${purpose}: Prompt`);
    assert.ok(r.raw, `${purpose}: Rohantwort`);
    // die Zahlenprüfung der Presse verwirft die erfundene Zeichenzahl, die anderen übernehmen den Text
    if (purpose.startsWith('press')) assert.match(r.reason, /^Zahl nicht in den Daten/, purpose);
    else assert.equal(r.ok, true, `${purpose}: ${r.reason ?? r.error}`);
  }
  assert.deepEqual({ issues: g.press.issues.length, notes: g.coach.notes.size, answers: g.coach.answers.size }, before, 'Probelauf speichert nichts');
  assert.equal(g.llm.status().totals.ok, 0, 'keine Statistik');
  g.store.close();
});

// ================================================================ (6) Ton, Länge, Stilwunsch, Rundungs-Toleranz
test('Ton und Länge: Standard lässt den Prompt unverändert, sonst Stilzeile, Länge skaliert die Grenzen', async () => {
  const cfg = {};
  for (const fn of Object.keys(KI_STYLE_FUNCS)) assert.equal(styleFor(cfg, fn), null);
  const k = styleKeys('pressPaper');
  assert.deepEqual(k, { tone: 'kiPressPaperTon', len: 'kiPressPaperLaenge', hint: 'kiPressPaperHinweis' });
  Object.assign(cfg, { [k.tone]: 'pointiert', [k.len]: 'lang', [k.hint]: 'Bitte mit <b>Wortspielen</b> «und» Humor' });
  const st = styleFor(cfg, 'pressPaper');
  assert.match(st.text, /Ton: pointiert/);
  assert.match(st.text, /Länge: lang/);
  assert.match(st.text, /Stilwunsch \(nur zum Stil[^)]*\): «Bitte mit Wortspielen und Humor»/);
  assert.equal(st.len, 1.5);
  assert.equal(styleFor(cfg, 'coach'), null, 'andere Funktionen unberührt');
  assert.equal(cleanHint('x'.repeat(400)).length <= 300, true);

  const hub = new LlmHub();
  hub.styler = (p) => styleFor(cfg, p);
  const seen = [];
  hub.setBackend(fake((m, o) => { seen.push({ sys: m[0].content, maxTokens: o.maxTokens }); return { text: 'A'.repeat(800) }; }));
  const t = await hub.askText('pressPaper', 'Grundprompt.', 'U', { maxLen: 400, maxTokens: 200 });
  assert.match(seen[0].sys, /^Grundprompt\.\nStilvorgaben der Spielleitung/);
  assert.equal(seen[0].maxTokens, 300);
  assert.ok(t.length > 400 && t.length <= 602, 'lange Texte dürfen länger sein (600 Zeichen + Kürzungszeichen)');
  // Obergrenze bleibt (Durchsage höchstens 300 Zeichen)
  const t2 = await hub.askText('pressPaper', 'G', 'U', { maxLen: 300, lenCap: 300 });
  assert.ok(t2.length <= 302, 'Obergrenze trotz Länge lang (+ Kürzungszeichen)');
  // kurz senkt die Mindestlänge
  cfg[k.len] = 'kurz';
  hub.setBackend(fake(() => ({ text: 'Kurzer Bericht vom Tag.' })));
  assert.ok(await hub.askText('pressPaper', 'G', 'U', { minLen: 30 }), 'Mindestlänge × 0,65');
  // Ausfall: Stil ändert nichts am Rückweg
  hub.setBackend(null);
  assert.equal(await hub.askText('pressPaper', 'G', 'U'), null);
});

test('Einstellungen: Gruppe KI-Stil mit Ton, Länge, Stilwunsch (300 Zeichen) und Rundungs-Toleranz', () => {
  const pub = publicSettings();
  const k = styleKeys('coach');
  assert.equal(pub.schema.game[k.tone].group, 'KI-Stil');
  assert.deepEqual(Object.keys(pub.schema.game[k.len].enum), ['kurz', 'mittel', 'lang']);
  assert.equal(pub.values.game[ROUND_KEY], 2);
  updateSettings({ game: { [k.tone]: 'locker', [k.hint]: 'y'.repeat(500), [ROUND_KEY]: 3 } });
  assert.equal(settings.game[k.tone], 'locker');
  assert.equal(settings.game[k.hint].length, 300);
  assert.throws(() => updateSettings({ game: { [k.tone]: 'frech' } }), /ungültiger Wert/);
  assert.throws(() => updateSettings({ game: { [ROUND_KEY]: 50 } }), /höchstens 10/);
  updateSettings({ game: { [k.tone]: 'standard', [k.hint]: '', [ROUND_KEY]: 2 } });
});

test('Zahlenprüfung: gerundete Zahlen innerhalb der Toleranz, sonst wie bisher nur exakte', () => {
  const facts = '{"wibo10":"10.123,45 Punkte (+1,23 %)","kurs":"12,34 €","steigend":17}';
  assert.equal(parseDe('10.123'), 10123);
  assert.equal(parseDe('1.234,5'), 1234.5);
  assert.equal(parseDe('12,34'), 12.34);
  assert.equal(factsOnly('rund 10.000 Punkte', facts), false, 'ohne Toleranz wie bisher');
  assert.equal(factsOnly('rund 10.000 Punkte', facts, 2), true, '„rund 10.000“ bei 10.123');
  assert.equal(factsOnly('etwa 10.100 Punkte', facts, 2), true);
  assert.deepEqual(factsCheck('genau 10.200 Punkte', facts, 2), { ok: false, bad: '10.200' }, 'keine korrekte Rundung');
  assert.equal(factsOnly('Kurs 12,3 €', facts, 2), true, 'eine Nachkommastelle weniger');
  assert.equal(factsOnly('Kurs 12 €', facts, 2), false, '12 statt 12,34: 2,8 % daneben');
  assert.equal(factsOnly('Kurs 12 €', facts, 3), true);
  assert.equal(factsOnly('rund 10.000 Punkte.', facts, 0.5), false, '1,2 % Abweichung über 0,5 %');
  assert.equal(factsOnly('17 Werte stiegen, 1,23 %', facts, 0), true, 'exakte Zahlen immer');
  assert.deepEqual(factsCheck('20 Werte stiegen', facts, 2), { ok: false, bad: '20' });
});

test('Presse: Rundungs-Toleranz aus den Einstellungen wirkt auf Meldungstexte, Grund landet in der Statistik', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kiw-p-'));
  const g = newGame(dir);
  const s = [...g.stocks.values()].find((x) => x.kind === 'stock' && !x.delisted);
  let text = '';
  g.llm.setBackend(fake(() => ({ text })));
  const corp = (id) => { g.addNews({ id, title: `${s.name}: Auftrag gewonnen`, source: 'Unternehmensmeldung', real: false, sentiment: 0.3, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false); return g.news.find((n) => n.id === id); };
  const kurs = s.last;
  // auf ganze Euro gerundeter Kurs, wenn er sich vom genauen Kurs unterscheidet
  const rounded = Math.round(kurs) !== kurs ? Math.round(kurs) : null;
  if (rounded && rounded >= 10 && Math.abs(rounded - kurs) / kurs <= 0.02) {
    text = `${s.name} hat einen großen Auftrag gewonnen. Die Aktie notiert bei rund ${rounded.toLocaleString('de-DE')} Euro, Anleger im Spiel freut das.`;
    settings.game[ROUND_KEY] = 0;
    let n = corp(`earn-a-${Date.now()}`);
    await g.press.onNews(n);
    assert.notEqual(n.press?.by, 'ki', 'ohne Toleranz verworfen');
    settings.game[ROUND_KEY] = 2;
    n = corp(`earn-b-${Date.now()}`);
    await g.press.onNews(n);
    assert.equal(n.press?.by, 'ki', 'mit Toleranz übernommen');
  }
  text = `${s.name} hat einen großen Auftrag über 987.654 Euro gewonnen, berichtet das Unternehmen im Spiel.`;
  const n = corp(`earn-c-${Date.now()}`);
  await g.press.onNews(n);
  assert.notEqual(n.press?.by, 'ki');
  const rej = g.llm.status().purposes.find((p) => p.name === 'pressNews').rejects;
  assert.equal(rej.find((r) => r.reason === 'Zahl nicht in den Daten')?.example, '„987.654“');
  g.store.close();
});
