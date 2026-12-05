import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MultiGuard, pairKey } from './multiacct.js';

const MIN = 60_000, DAY = 86_400_000;

function setup({ cfg: over = {}, battles = [], flows = [], funds = {} } = {}) {
  const meta = new Map();
  const audits = [];
  const store = { metaGet: (k) => meta.get(k) ?? null, metaPut: (k, v) => meta.set(k, JSON.parse(JSON.stringify(v))), audit: (...a) => audits.push(a) };
  const players = new Map([
    ['p:a', { id: 'p:a', name: 'Anna' }], ['p:b', { id: 'p:b', name: 'Bernd' }], ['p:c', { id: 'p:c', name: 'Clara' }],
    ['p:r', { id: 'p:r', name: 'Rivale', rival: true }],
  ]);
  const cfg = { guardMulti: true, guardMinScore: 30, guardKeepDays: 30, guardLoginGapMin: 3, ...over };
  let now = Date.UTC(2026, 11, 1, 10);
  const g = new MultiGuard({ store, cfg: () => cfg, players: () => players, battles: () => battles, fundFlows: () => flows, fundManager: (id) => funds[id] ?? null, now: () => now });
  return { g, meta, audits, players, cfg, tick: (ms) => { now += ms; }, at: () => now };
}
const pair = (g, a, b) => g.analyze().find((x) => x.key === pairKey(a, b));

test('Mehrfachkonten: gleiche Geräte-Kennung und gleicher Anschluss ergeben einen Punktwert mit Begründung', () => {
  const { g, tick } = setup();
  g.noteIp({ id: 'p:a' }, '203.0.113.7');
  g.noteDevice({ id: 'p:a' }, 'abcdef0123456789');
  tick(5 * MIN);
  g.noteIp({ id: 'p:b' }, '203.0.113.7');
  g.noteDevice({ id: 'p:b' }, 'abcdef0123456789');
  g.noteIp({ id: 'p:c' }, '198.51.100.1');
  const p = pair(g, 'p:a', 'p:b');
  assert.ok(p);
  assert.equal(p.score, 75);
  assert.deepEqual(p.signals.map((s) => s.k), ['device', 'ip']);
  assert.equal(pair(g, 'p:a', 'p:c'), undefined);
  const v = g.view();
  assert.equal(v.pairs.length, 1);
  assert.equal(v.pairs[0].a.name, 'Anna');
  assert.equal(v.open, 1);
});

test('Mehrfachkonten: Datenschutz – nur Hashes und Zeitpunkte, Salz je Installation, Rivalen ausgenommen', () => {
  const { g, meta } = setup();
  g.noteIp({ id: 'p:a' }, '203.0.113.7');
  g.noteDevice({ id: 'p:a' }, 'geraet-12345678');
  g.noteIp({ id: 'p:r', rival: true }, '203.0.113.7');
  g.noteDevice({ id: 'p:a' }, 'zu kurz');   // ungültige Kennung: ignoriert
  g.flush();
  const raw = JSON.stringify(meta.get('guardMulti'));
  assert.ok(!raw.includes('203.0.113.7'));
  assert.ok(!raw.includes('geraet-12345678'));
  const st = meta.get('guardMulti');
  assert.equal(Object.keys(st.ev).length, 1);
  assert.equal(st.ev['p:a'].length, 2);
  assert.ok(st.ev['p:a'].every((e) => Object.keys(e).length === 2 && e.ts));
  const other = setup();
  assert.notEqual(other.g.hash('ip', '203.0.113.7'), g.hash('ip', '203.0.113.7'));
});

test('Mehrfachkonten: Wiederholte Verbindungen mit derselben Kennung werden zusammengefasst; Aufbewahrung begrenzt', () => {
  const { g, tick, meta, players } = setup({ cfg: { guardKeepDays: 7 } });
  for (let i = 0; i < 10; i++) { g.noteIp({ id: 'p:a' }, '203.0.113.7'); tick(MIN); }
  assert.equal(g.state.ev['p:a'].length, 1);
  tick(8 * DAY);
  g.noteIp({ id: 'p:b' }, '203.0.113.8');
  g.prune();
  g.flush();
  assert.equal(meta.get('guardMulti').ev['p:a'], undefined);
  players.delete('p:b');
  g.prune();
  assert.equal(g.state.ev['p:b'], undefined);
});

test('Mehrfachkonten: Werte-Verschiebung über gegenseitige Orders zu auffälligen Preisen', () => {
  const { g, tick } = setup();
  for (let i = 0; i < 6; i++) {
    // Bernd kauft weit unter dem Mittelkurs von Anna: Anna verschenkt Wert
    g.noteTrade({ buyerOwner: 'p:b', sellerOwner: 'p:a', price: 50, qty: 100, mid: 100 });
    tick(DAY / 2);
  }
  g.noteTrade({ buyerOwner: 'p:b', sellerOwner: 'p:r', price: 1, qty: 1000, mid: 100 });   // Rivale: ignoriert
  const p = pair(g, 'p:a', 'p:b');
  assert.ok(p);
  const t = p.signals.find((s) => s.k === 'trade');
  assert.equal(t.pts, 45);
  assert.match(t.detail, /an Bernd/);
  assert.ok(p.signals.some((s) => s.k === 'pairing'));
  assert.equal(p.score, 55);
  assert.equal(pair(g, 'p:b', 'p:r'), undefined);
});

test('Mehrfachkonten: Fonds-Einzahlungen mit Verlust und Battle-Absprachen', () => {
  const now = Date.UTC(2026, 11, 1, 10);
  const battles = [1, 2, 3, 4].map((i) => ({ id: `b${i}`, a: 'p:a', b: 'p:c', aName: 'Anna', bName: 'Clara', status: 'done', winner: 'Anna', startedAt: now - i * DAY, endsAt: now - i * DAY + 3600_000 }));
  battles.push({ id: 'b5', a: 'p:c', b: 'p:a', aName: 'Clara', bName: 'Anna', status: 'annulled', winner: null, forfeit: 'p:c', startedAt: now - DAY, endsAt: now });
  battles.push({ id: 'b6', a: 'p:c', b: 'p:a', aName: 'Clara', bName: 'Anna', status: 'annulled', winner: null, forfeit: 'p:c', startedAt: now - DAY, endsAt: now });
  battles.push({ id: 'b7', a: 'p:b', b: 'bot', aName: 'Bernd', bName: 'Index', status: 'done', bot: true, winner: 'Bernd', endsAt: now });
  const flows = [
    { ts: now - DAY, owner: 'p:b', symbol: 'f:clan1', side: 'invest', qty: 1000, price: 10, realized: 0 },
    { ts: now - 1000, owner: 'p:b', symbol: 'f:clan1', side: 'redeem', qty: 1000, price: 6, realized: -4000 },
    { ts: now - 1000, owner: 'p:a', symbol: 'f:clan1', side: 'invest', qty: 10, price: 10, realized: 0 },   // Manager selbst
  ];
  const { g } = setup({ battles, flows, funds: { 'f:clan1': 'p:a' } });
  const ac = pair(g, 'p:a', 'p:c');
  const b = ac.signals.find((s) => s.k === 'battle');
  assert.equal(b.pts, 32);
  assert.match(b.detail, /4-mal gewinnt Anna/);
  assert.match(b.detail, /2 abgebrochene/);
  const ab = pair(g, 'p:a', 'p:b');
  const f = ab.signals.find((s) => s.k === 'fund');
  assert.equal(f.pts, 30);
  assert.match(f.detail, /Bernd zahlt 10\.000 € in den Fonds von Anna, Verlust beim Auszahlen 4\.000 €/);
});

test('Mehrfachkonten: zeitlich gekoppelte Anmeldungen an mehreren Tagen', () => {
  const { g, tick } = setup();
  for (let d = 0; d < 4; d++) {
    g.noteIp({ id: 'p:a' }, `10.0.0.${d}`);
    tick(MIN);
    g.noteIp({ id: 'p:b' }, `10.1.0.${d}`);
    tick(DAY);
  }
  const p = pair(g, 'p:a', 'p:b');
  const l = p.signals.find((s) => s.k === 'login');
  assert.equal(l.pts, 13);
  assert.match(l.detail, /4-mal innerhalb von 3 Minuten/);
  assert.equal(p.score, 13);
  assert.equal(g.view().pairs.length, 0, 'unter der Schwelle nicht in der Liste');
});

test('Mehrfachkonten: Markierung „okay“ blendet aus, bis der Punktwert deutlich steigt; Audit-Log', () => {
  const { g, audits, tick } = setup();
  g.noteIp({ id: 'p:a' }, '203.0.113.7');
  g.noteIp({ id: 'p:b' }, '203.0.113.7');
  g.noteIp({ id: 'p:a' }, '203.0.113.9');
  g.noteIp({ id: 'p:b' }, '203.0.113.9');
  const key = pairKey('p:a', 'p:b');
  assert.equal(g.view().pairs[0].score, 30);
  g.mark(key, 'okay', 'Anna');
  let v = g.view();
  assert.equal(v.pairs[0].mark.mark, 'okay');
  assert.equal(v.open, 0);
  assert.equal(audits[0][1], 'multiMark');
  assert.throws(() => g.mark('p:a|p:x', 'okay', 'Anna'), /nicht gefunden/);
  assert.throws(() => g.mark(key, 'weg', 'Anna'), /Ungültige/);
  tick(2 * MIN);
  g.noteDevice({ id: 'p:a' }, 'gemeinsamesgeraet');
  g.noteDevice({ id: 'p:b' }, 'gemeinsamesgeraet');
  v = g.view();
  assert.equal(v.pairs[0].mark, null);
  assert.equal(v.pairs[0].wasMarked.mark, 'okay');
  assert.equal(v.open, 1);
  g.mark(key, null, 'Anna');
  assert.equal(g.state.marks[key], undefined);
});

test('Mehrfachkonten: ausgeschaltet sammelt nichts; viele Konten an einem Anschluss zählen nicht', () => {
  const off = setup({ cfg: { guardMulti: false } });
  off.g.noteIp({ id: 'p:a' }, '1.2.3.4');
  off.g.noteTrade({ buyerOwner: 'p:a', sellerOwner: 'p:b', price: 1, qty: 1, mid: 2 });
  assert.deepEqual(off.g.state.ev, {});
  assert.deepEqual(off.g.state.trades, {});

  const { g, players } = setup();
  for (let i = 0; i < 12; i++) { players.set(`p:s${i}`, { id: `p:s${i}`, name: `Schüler ${i}` }); g.noteIp({ id: `p:s${i}` }, '192.0.2.1'); }
  assert.equal(g.analyze().length, 0);
});
