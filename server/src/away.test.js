import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-away-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { awayLineTemplate, corpKind } = await import('./away.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000 });
settings.news.enabled = false;
const H = 3_600_000;

function setup() {
  const sent = [];
  const online = new Set();
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-aw-'))), sendTo: (pid, m) => sent.push({ pid, m }), isOnline: (pid) => online.has(pid) });
  return { g, sent, online };
}
const stock = (g) => [...g.stocks.values()].find((s) => s.kind === 'stock' && !s.delisted);

test('Rückkehr nach langer Abwesenheit: einmalige Zusammenfassung aus vorhandenen Daten', async () => {
  const { g } = setup();
  const p = (await g.register({ name: 'Wanda', password: 'geheim123' })).player;
  const s = stock(g);
  p.positions[s.symbol] = { qty: 10, avgCost: s.last };
  p.cash -= 10 * s.last;
  const t0 = Date.now() - 30 * H;
  g.exp.away.leave(p.id, t0);
  assert.ok(p.awaySnap, 'Ausgangswerte gemerkt');
  // während der Abwesenheit: Stopp ausgelöst, Tagesorders verfallen (Live-Hinweise, die sonst verloren gehen)
  g.sendTo(p.id, { type: 'condTriggered', text: `Stop-Loss ausgelöst: Verkauf 10 × ${s.symbol} (Auslöser 9,50 €)` });
  g.sendTo(p.id, { type: 'condTriggered', text: `2 Tagesorder(s) in ${s.symbol} sind mit Handelsschluss verfallen` });
  // Meldungen zu eigenen Werten, ein Gesetz, eine Zeitungsausgabe, ein Kursplus
  g.addNews({ id: `corp-${Date.now()}-${s.symbol}-x`, title: `${s.name} beschließt Sonderdividende`, source: 'Unternehmensmeldung', real: false, sentiment: 0.4, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
  g.addNews({ id: `split-77`, title: `${s.name}: Aktiensplit 1:4 wirksam`, source: 'Börse Wiborien', real: false, sentiment: 0, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
  g.pol.history.unshift({ id: 'x1', billId: 'b1', title: 'Gesetz zur Stärkung der Kleinanleger', passed: true, ts: Date.now() });
  g.press.publish({ kind: 'vorab' });
  s.last *= 1.1;
  g.recordFill({ ts: Date.now(), owner: p.id, account: p.id, symbol: s.symbol, side: 'buy', qty: 3, price: s.last, fee: 1, realized: 0, kind: 'trade' });
  g.recordFill({ ts: Date.now() + 1000, owner: p.id, account: p.id, symbol: s.symbol, side: 'buy', qty: 2, price: s.last, fee: 1, realized: 0, kind: 'trade' });   // Teilausführung derselben Order

  const v = g.exp.away.arrive(p);
  assert.ok(v, 'Zusammenfassung erzeugt');
  assert.ok(v.hours >= 29);
  assert.ok(v.depot.pct > 0 && v.depot.diff > 0, 'Depot gestiegen');
  assert.equal(v.orders.filled, 1, 'Teilausführungen zusammengefasst');
  assert.equal(v.orders.stops, 1);
  assert.equal(v.orders.expired, 2);
  assert.deepEqual(v.corp.map((c) => c.kind).sort(), ['Dividende', 'Split']);
  assert.equal(v.laws[0].title, 'Gesetz zur Stärkung der Kleinanleger');
  assert.equal(v.papers.length, 1, 'verpasste Ausgabe mit Verweis');
  assert.equal(v.line.by, 'vorlage');
  assert.match(v.line.text, /Depot/);   // Offline-Text (erlebnis.js expAway): wechselnde Fassungen, Zahlen aus den Daten
  assert.match(v.line.text, /\+0,\d\d %/);
  // einmalig: bis zur Bestätigung dieselbe Ansicht, danach nichts mehr
  assert.equal(g.exp.away.arrive(p), v);
  g.exp.away.ack(p);
  assert.equal(g.exp.away.arrive(p), null);
});

test('kurze Abwesenheit oder abgeschaltet: keine Zusammenfassung; Hinweise bei Anwesenheit werden nicht gezählt', async () => {
  const { g, online } = setup();
  const p = (await g.register({ name: 'Kurt', password: 'geheim123' })).player;
  g.exp.away.leave(p.id, Date.now() - 2 * H);
  assert.equal(g.exp.away.arrive(p), null);
  assert.equal(p.awaySnap, null, 'Ausgangswerte verbraucht');
  settings.game.expAway = false;
  try {
    assert.equal(g.exp.away.leave(p.id, Date.now() - 50 * H), null);
  } finally { settings.game.expAway = true; }
  g.exp.away.leave(p.id, Date.now() - 50 * H);
  online.add(p.id);
  g.sendTo(p.id, { type: 'condTriggered', text: 'Stop-Loss ausgelöst: Verkauf 1 × X' });
  assert.equal(p.awaySnap.ev.stopN, 0, 'online: nicht mitgezählt');
});

test('Einleitungssatz: Sprachmodell (geprüft), Vorlage ohne Modell und bei Ausfall', async () => {
  const { g, sent } = setup();
  const p = (await g.register({ name: 'Lotte', password: 'geheim123' })).player;
  // 1) mit Modell: Satz wird nachgereicht
  g.llm.setBackend({ stats: {}, chat: async () => ({ text: 'Schön, dass du wieder da bist – in der Zwischenzeit ist an der Börse einiges passiert.' }) });
  g.exp.away.leave(p.id, Date.now() - 20 * H);
  const v = g.exp.away.arrive(p);
  assert.equal(v.line.by, 'vorlage', 'sofort die Vorlage');
  await g.exp.away.ready;
  assert.equal(v.line.by, 'ki');
  assert.ok(sent.some((x) => x.m.type === 'awayLine' && x.pid === p.id));
  g.exp.away.ack(p);
  // 2) Modell erfindet Zahlen: abgelehnt, Vorlage bleibt
  g.llm.setBackend({ stats: {}, chat: async () => ({ text: 'Dein Depot hat in der Zeit um 4711 Prozent zugelegt, unglaublich gut gelaufen.' }) });
  g.exp.away.leave(p.id, Date.now() - 20 * H);
  const v2 = g.exp.away.arrive(p);
  await g.exp.away.ready;
  assert.equal(v2.line.by, 'vorlage');
  g.exp.away.ack(p);
  // 3) Modell wirft: Vorlage
  g.llm.setBackend({ stats: {}, chat: async () => { throw new Error('weg'); } });
  g.exp.away.leave(p.id, Date.now() - 20 * H);
  const v3 = g.exp.away.arrive(p);
  await g.exp.away.ready;
  assert.equal(v3.line.by, 'vorlage');
  assert.ok(v3.line.text.length > 10);
  g.exp.away.ack(p);
  // 4) kein Modell
  g.llm.setBackend(null);
  g.exp.away.leave(p.id, Date.now() - 20 * H);
  const v4 = g.exp.away.arrive(p);
  assert.equal(v4.line.by, 'vorlage');
});

test('Neue Saison während der Abwesenheit und Vorlagentexte', () => {
  assert.match(awayLineTemplate({ hours: 60, depot: { seasonChanged: true } }), /neue Saison/);
  assert.match(awayLineTemplate({ hours: 13, depot: { pct: -2.5, diff: -250 } }), /nachgegeben: −2,50 %/);
  assert.match(awayLineTemplate({ hours: 13, depot: { pct: 0, diff: 0 }, rank: { before: 5, now: 3 } }), /Platz 5 auf Platz 3 nach oben/);
  assert.equal(corpKind({ id: 'default-1-X', title: 'egal' }), 'Insolvenz');
  assert.equal(corpKind({ id: 'corp-1-X', title: 'Kapitalerhöhung beschlossen' }), 'Kapitalmaßnahme');
  assert.equal(corpKind({ id: 'pmi-1', title: 'Einkaufsmanager' }), null);
});
