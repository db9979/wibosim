// Börsencoach ohne Sprachmodell im laufenden Spiel: freie Fragen und „Erklären“ nutzen die Zahlen des Spielers,
// bleiben je Spieler/Tag/Hinweis stabil und enthalten keine Kauf-/Verkaufsempfehlung oder Prognose.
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
const { FORBID } = await import('./offtext/corpus/c-spieler/forbid.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;
Object.assign(settings.game, { coachEnabled: true, coachLlm: false, coachHelpEnabled: true, coachHelpLlm: false, coachAskPerPlayer: 1000 });

const de = (n) => Math.round(n).toLocaleString('de-DE');
const sauber = (t, wo) => { for (const re of FORBID) assert.ok(!re.test(t), `${wo}: „${t.match(re)?.[0]}“ in ${t}`); };

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-coachoff-'));
  const g = new Game({ store: new Store(dir), sendTo: () => {} });
  const p = (await g.register({ name: `Offline${Math.floor(Math.random() * 1e6)}`, password: 'geheim123' })).player;
  const eq = g.portfolio(p).equity;
  const st = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted);
  const pos = [[st[0], 0.45, 1.3], [st[5], 0.15, 0.9], [st[9], 0.1, 1.1]];
  for (const [s, v, k] of pos) {
    const qty = Math.floor((eq * v) / s.last);
    p.positions[s.symbol] = { qty, avgCost: s.last * k };
    p.cash -= qty * s.last;
  }
  return { g, p, syms: pos.map(([s]) => s.symbol) };
}

test('freie Fragen: Antworten nennen die Zahlen und Werte des Spielers', async () => {
  const { g, p, syms } = await setup();
  const pf = g.portfolio(p);
  const ask = (q) => g.coach.ask(p, { q }).answer;

  const cash = ask('wie viel bargeld hab ich noch?');
  assert.equal(cash.by, 'vorlage');
  assert.ok(cash.text.includes(de(pf.cash)), `Bargeld ${de(pf.cash)} fehlt: ${cash.text}`);

  const klump = ask('ist mein depot zu klumpig?');
  assert.ok(klump.text.includes(syms[0]), `größte Position ${syms[0]} fehlt: ${klump.text}`);

  const kurs = ask(`warum faellt ${syms[1]} heute`);
  assert.ok(kurs.text.includes(syms[1]), kurs.text);

  const zwei = ask('Ist mein Depot zu einseitig und was kosten mich die Gebüren?');
  assert.match(zwei.text, /Fixentgelt|Gebühr/);
  assert.ok(zwei.text.includes(syms[0]), zwei.text);

  const regel = ask('was ist ein etf?');
  assert.match(regel.text, /Hilfe/, 'reine Regelfrage verweist auf den Hilfe-Chat');

  for (const q of ['wie laeuft mein depot', 'was mach ich mit den steuern', 'welche stufe hab ich', 'was ist mit meinem stop loss',
    'battle stand?', 'wo steh ich in der rangliste', 'hebel zu hoch?', 'wann gibts dividende', 'hallo coach']) {
    const a = ask(q);
    assert.ok(a.text.length > 60, q);
    sauber(a.text, q);
  }
});

test('Erklären: Hinweise mit eigenen Zahlen, stabil je Spieler und Tag, ohne Empfehlung', async () => {
  const { g, p, syms } = await setup();
  const a = g.coach.tips(p);
  const b = g.coach.tips(p);
  assert.ok(a.length >= 2);
  assert.deepEqual(a, b, 'gleicher Tag, gleiche Daten: gleiche Fassung');
  const k = a.find((t) => t.id.startsWith('klumpen'));
  assert.ok(k, 'Klumpen-Hinweis');
  assert.ok(k.detail.includes(syms[0]), k.detail);
  assert.ok(k.detail.length > k.text.length, 'Erklärung ist ausführlicher als der Kurztext');
  for (const t of a) {
    assert.ok(t.title && t.text && t.detail, t.id);
    for (const s of [t.title, t.text, t.detail]) sauber(s, t.id);
  }
  const e = g.coach.ask(p, { tip: k.id }).answer;
  assert.ok(e.text.includes(syms[0]), e.text);
});
