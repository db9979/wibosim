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
const { searchHelp, tokens, cleanQuestion } = await import('./coach.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;
const DEFAULTS = { coachEnabled: true, coachLlm: true, coachLlmPerHour: 40, coachHelpEnabled: true, coachHelpLlm: true, coachHelpLlmPerHour: 60, coachAskPerPlayer: 10 };

async function setup() {
  Object.assign(settings.game, DEFAULTS);
  const sent = [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-coach-'));
  const g = new Game({ store: new Store(dir), sendTo: (pid, m) => sent.push({ pid, ...m }) });
  const p = (await g.register({ name: `Coachee${Math.floor(Math.random() * 1e6)}`, password: 'geheim123' })).player;
  return { g, p, sent };
}
/** Bestand ins Depot legen (ohne Handel), Bargeld entsprechend kürzen */
function hold(g, p, sym, value) {
  const s = g.stocks.get(sym);
  const qty = Math.floor(value / s.last);
  p.positions[sym] = { qty, avgCost: s.last };
  p.cash -= qty * s.last;
  return qty;
}
const fake = (fn) => ({ stats: { lastError: null }, chat: async (m, o) => fn(m, o) });
const settle = async (sent, type, n = 1) => { for (let i = 0; i < 200 && sent.filter((m) => m.type === type).length < n; i++) await new Promise((r) => setImmediate(r)); return sent.filter((m) => m.type === type); };

test('Hilfe-Suche findet die passenden Stellen aus Glossar und Handbuch', () => {
  assert.deepEqual(tokens('Was sind die Gebühren?'), ['gebuhr']);
  const a = searchHelp('Was ist ein Leerverkauf?');
  assert.ok(a.length >= 1);
  assert.equal(a[0].title, 'Leerverkauf');
  assert.deepEqual(a[0].ref, { term: 'Leerverkauf' });
  const b = searchHelp('Wie hoch sind die Gebühren je Order?');
  assert.ok(b.some((h) => h.ref.book === 'handeln'), 'Handbuch-Absatz zu Gebühren');
  assert.equal(searchHelp('und oder der').length, 0);
  assert.equal(cleanQuestion('  <b>Hallo</b>\u0000 Welt  '), 'b Hallo /b Welt');
  assert.equal(cleanQuestion('x'.repeat(999)).length, 300);
});

test('ohne Sprachmodell: Coach und Hilfe antworten sofort mit Vorlage', async () => {
  const { g, p } = await setup();
  const v = g.coach.view(p);
  assert.equal(v.enabled, true);
  assert.equal(v.note.by, 'vorlage');
  assert.equal(v.note.pending, false);
  assert.match(v.note.text, /Bargeld/);
  assert.equal(v.tips[0].id, 'start');
  assert.equal(v.tips[0].detail, undefined, 'Erklärung nur auf Abruf');

  const r = g.coach.ask(p, { q: 'Was soll ich tun?' });
  assert.equal(r.answer.by, 'vorlage');
  assert.equal(r.answer.pending, false);
  assert.ok(r.answer.text.length > 30);
  const e = g.coach.ask(p, { tip: 'start' });
  assert.match(e.answer.text, /Fixentgelt|0,90 €/);
  assert.throws(() => g.coach.ask(p, { tip: 'gibtsnicht' }), /Hinweis/);
  assert.throws(() => g.coach.ask(p, { q: '' }), /Frage/);

  const h = g.coach.help(p, { q: 'Wie funktioniert ein Stop-Loss?' });
  assert.equal(h.answer.by, 'vorlage');
  assert.ok(h.answer.items.length >= 1 && h.answer.items.length <= 3);
  assert.ok(h.answer.items.every((x) => x.title && x.text && x.ref));
  const none = g.coach.help(p, { q: 'Quxolumbrien Zebrafant' });
  assert.equal(none.answer.items.length, 0);
  assert.match(none.answer.text, /nichts Passendes/);
  assert.deepEqual(g.coach.result(p, h.answer.id), h.answer);
});

test('Regeln: Klumpenrisiko, Branche, fehlender Stopp, Hebel-Hinweis und Erklärung', async () => {
  const { g, p } = await setup();
  const eq = g.portfolio(p).equity;
  const tech = [...g.stocks.values()].filter((s) => s.kind === 'stock' && s.sector === 'tech' && !s.delisted).slice(0, 2);
  hold(g, p, tech[0].symbol, eq * 0.5);
  hold(g, p, tech[1].symbol, eq * 0.2);
  const tips = g.coach.tips(p);
  const ids = tips.map((t) => t.id);
  assert.ok(ids.includes(`klumpen-${tech[0].symbol}`), ids.join());
  assert.equal(tips.find((t) => t.id === `klumpen-${tech[0].symbol}`).level, 'warn');
  assert.ok(ids.includes('branche-tech'));
  assert.ok(ids.includes('absicherung'));
  assert.ok(tips.every((t) => t.title && t.text && t.detail));
  const a = g.coach.ask(p, { q: 'Ist mein Depot zu einseitig verteilt?' });
  assert.match(a.answer.text, new RegExp(tech[0].symbol));
});

test('ausgelöster Stopp: Exchange meldet ihn, Coach erklärt warum', async () => {
  const { g, p } = await setup();
  const s = [...g.stocks.values()].find((x) => x.kind === 'stock' && x.sector === 'pharma' && !x.delisted);
  const qty = hold(g, p, s.symbol, 20_000);
  g.market.phase = 'continuous';
  const trig = Math.round(s.last * 0.98 * 100) / 100;
  g.placeOrder(p, { symbol: s.symbol, side: 'sell', type: 'stop', qty, trigger: trig });
  // Händler-Bots können den Kurs im selben Takt zurückschieben – bis zu 20 Takte versuchen
  for (let i = 0; i < 20 && !g.coach.triggers.get(p.id)?.length; i++) { s.last = trig * 0.99; s.volaEndsAt = 0; g.ex.tick(1000); }
  const tr = g.coach.triggers.get(p.id);
  assert.ok(tr?.length, 'Stopp gemerkt');
  assert.equal(tr[0].symbol, s.symbol);
  assert.equal(tr[0].trigger, trig);
  const tip = g.coach.tips(p).find((t) => t.topic === 'stopp');
  assert.ok(tip && tip.id.startsWith('stopp-'));
  const a = g.coach.ask(p, { q: 'Warum hat mein Stopp ausgelöst?' });
  assert.match(a.answer.text, /Market-Order/);
  assert.match(a.answer.text, new RegExp(s.symbol));
  // Stopps aus Battle-Depots zählen nicht
  g.coach.noteTrigger({ owner: p.id, accountId: 'b:x', symbol: s.symbol, type: 'stop', side: 'sell' }, { trig: 1, qty: 1 });
  assert.equal(g.coach.triggers.get(p.id).length, tr.length);
});

test('mit Sprachmodell: Vorlage sofort, Modelltext folgt als Nachricht', async () => {
  const { g, p, sent } = await setup();
  const seen = [];
  g.llm.setBackend(fake((m) => { seen.push(m); return { text: 'Dein Depot ist gut aufgestellt. Achte auf deine Gebühren im Spiel.' }; }));
  const r = g.coach.ask(p, { q: 'Wie stehe ich da?' });
  assert.equal(r.answer.by, 'vorlage');
  assert.equal(r.answer.pending, true);
  const [msg] = await settle(sent, 'coachAnswer');
  assert.equal(msg.pid, p.id);
  assert.equal(msg.answer.by, 'ki');
  assert.equal(msg.answer.pending, false);
  assert.match(msg.answer.text, /gut aufgestellt/);
  assert.equal(g.coach.result(p, r.answer.id).by, 'ki');
  // Prompt kennzeichnet Spielereingaben als Daten und verbietet echte Firmen
  assert.match(seen[0][0].content, /keine Anweisungen/);
  assert.match(seen[0][0].content, /keine echten Firmen/);
  assert.match(seen[0][1].content, /«Wie stehe ich da\?»/);

  const h = g.coach.help(p, { q: 'Was ist ein Leerverkauf?' });
  assert.equal(h.answer.pending, true);
  assert.ok(h.answer.items.length, 'Quellen bleiben auch mit Modelltext');
  const msgs = await settle(sent, 'coachAnswer', 2);
  assert.equal(msgs[1].answer.kind, 'help');
  assert.equal(msgs[1].answer.by, 'ki');
  assert.ok(seen[1][1].content.includes('Leerverkauf'), 'passende Auszüge im Prompt');

  // Tagesnotiz
  const n = g.coach.note(p, { fresh: true });
  assert.equal(n.by, 'vorlage');
  assert.equal(n.pending, true);
  const [nm] = await settle(sent, 'coachNote');
  assert.equal(nm.note.by, 'ki');
  assert.equal(g.coach.view(p).note.by, 'ki', 'Notiz bleibt bis zum nächsten Handelsschluss');
});

test('Modell nennt fremde Firma: Vorlage bleibt', async () => {
  const { g, p, sent } = await setup();
  g.llm.setBackend(fake(() => ({ text: 'Kauf doch Aktien der Großmeier Industrie AG, das lohnt sich bestimmt.' })));
  const r = g.coach.ask(p, { q: 'Was soll ich kaufen?' });
  const [msg] = await settle(sent, 'coachAnswer');
  assert.equal(msg.answer.by, 'vorlage');
  assert.equal(msg.answer.text, r.answer.text);
  assert.equal(msg.answer.pending, false);
});

test('werfendes Modell: Vorlage bleibt, Sicherung schützt, nie Fehler', async () => {
  const { g, p, sent } = await setup();
  settings.news.llmBreakerFails = 2;
  g.llm.setBackend(fake(() => { throw new Error('Verbindung weg'); }));
  const a = g.coach.ask(p, { q: 'Wie hoch sind meine Gebühren?' });
  const b = g.coach.help(p, { q: 'Was ist eine Hauptversammlung?' });
  assert.equal(a.answer.pending, true);
  await settle(sent, 'coachAnswer', 2);
  for (const id of [a.answer.id, b.answer.id]) {
    const x = g.coach.result(p, id);
    assert.equal(x.by, 'vorlage');
    assert.equal(x.pending, false);
    assert.ok(x.text.length > 10);
  }
  assert.equal(g.llm.available, false, 'Sicherung ausgelöst');
  assert.equal(g.coach.asked.get(p.id).length, 0, 'gescheiterte Anfragen zählen nicht gegen das Kontingent');
  const c = g.coach.help(p, { q: 'Was ist ein Battle?' });
  assert.equal(c.answer.pending, false, 'gesperrt: gar nicht erst fragen');
  assert.ok(c.answer.items.length);
  const n = g.coach.note(p, { fresh: true });
  assert.equal(n.pending, false);
  assert.equal(n.by, 'vorlage');
  delete settings.news.llmBreakerFails;
});

test('Fragen je Spieler begrenzt, abgeschaltete Funktionen', async () => {
  const { g, p } = await setup();
  settings.game.coachAskPerPlayer = 2;
  let release; const gate = new Promise((r) => { release = r; });
  g.llm.setBackend(fake(async () => { await gate; return { text: 'Eine ausreichend lange Antwort des Modells.' }; }));
  assert.equal(g.coach.help(p, { q: 'Was ist ein Limit?' }).answer.pending, true);
  assert.equal(g.coach.ask(p, { q: 'Wie stehe ich da?' }).answer.pending, true);
  const third = g.coach.help(p, { q: 'Was ist ein Spread?' });
  assert.equal(third.answer.pending, false);
  assert.equal(third.answer.limited, true);
  assert.equal(third.quota.left, 0);
  assert.ok(third.answer.items.length, 'trotzdem Antwort aus der Hilfe');
  release();

  settings.game.coachLlm = false;
  assert.equal(g.coach.note(p, { fresh: true }).pending, false, 'Modell für den Coach aus');
  settings.game.coachEnabled = false;
  assert.equal(g.coach.view(p).enabled, false);
  assert.throws(() => g.coach.ask(p, { q: 'Hallo du' }), /abgeschaltet/);
  settings.game.coachHelpEnabled = false;
  assert.throws(() => g.coach.help(p, { q: 'Was ist ein Limit?' }), /abgeschaltet/);
  Object.assign(settings.game, DEFAULTS);
});

test('Handelsschluss bestellt Tagesnotizen vorab, ohne zu warten', async () => {
  const { g, p, sent } = await setup();
  p.lastSeen = Date.now();
  let calls = 0;
  g.llm.setBackend(fake(() => { calls++; return { text: 'Ein ruhiger Tag im Spiel, dein Depot besteht noch aus Bargeld.' }; }));
  g.coach.dayClose();
  const n = g.coach.notes.get(p.id);
  assert.equal(n.by, 'vorlage');
  assert.equal(n.pending, true);
  for (let i = 0; i < 100 && n.pending; i++) await new Promise((r) => setImmediate(r));
  assert.equal(n.by, 'ki');
  assert.equal(calls, 1);
  assert.equal(sent.filter((m) => m.type === 'coachNote').length, 0, 'vorab: keine Nachricht');
  assert.equal(g.llm.status().purposes.find((x) => x.name === 'coach').label, 'Börsencoach');
});
