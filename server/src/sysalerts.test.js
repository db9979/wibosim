import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SysAlerts, conditions } from './sysalerts.js';

const MIN = 60_000, HOUR = 3_600_000;
const baseCfg = { sysAlertEnabled: true, sysAlertMail: true, sysAlertTaby: true, sysAlertRepeatH: 6, sysAlertRecovery: true, sysAlertLlmMin: 30, sysAlertTickErrors: 5, sysAlertTickMs: 2500 };
const okFacts = () => ({ backupLast: { ok: true }, backupProblem: null, probeLast: { ok: true }, disk: [], llm: { configured: true, bad: false }, tickErrors: 0, tickMs: 40, staleMs: 500 });

function setup(over = {}) {
  const meta = new Map();
  const store = { metaGet: (k) => meta.get(k) ?? null, metaPut: (k, v) => meta.set(k, JSON.parse(JSON.stringify(v))), audit: (...a) => audits.push(a) };
  const audits = [];
  const cfg = { ...baseCfg, ...over };
  let now = Date.UTC(2026, 11, 5, 10);
  let f = okFacts();
  const sent = [];
  const al = new SysAlerts({ store, cfg: () => cfg, now: () => now, facts: () => f, deliver: async (m) => { sent.push(m); return { mail: '1 von 1 Empfänger(n)' }; } });
  return { al, sent, cfg, audits, meta, store, now: () => now, set: (x) => { f = { ...okFacts(), ...x }; }, tick: (ms) => { now += ms; } };
}

test('Ausfall-Meldung: alles in Ordnung → keine Meldung', async () => {
  const { al, sent } = setup();
  assert.deepEqual(await al.check(), []);
  assert.equal(sent.length, 0);
});

test('Ausfall-Meldung: fehlgeschlagene Sicherung wird sofort gemeldet, entprellt und mit Entwarnung beendet', async () => {
  const { al, sent, set, tick } = setup();
  set({ backupLast: { ok: false, error: 'NAS voll' } });
  await al.check();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].kind, 'alarm');
  assert.equal(sent[0].key, 'backup');
  assert.match(sent[0].text, /NAS voll/);
  // weiter gestört: höchstens alle 6 Stunden
  for (let i = 0; i < 30; i++) { tick(10 * MIN); await al.check(); }
  assert.equal(sent.length, 1, 'innerhalb von 5 Stunden keine Wiederholung');
  tick(HOUR + MIN);
  await al.check();
  assert.equal(sent.length, 2, 'nach 6 Stunden Erinnerung');
  // läuft wieder → Entwarnung
  set({});
  await al.check();
  assert.equal(sent.length, 3);
  assert.equal(sent[2].kind, 'ok');
  assert.match(sent[2].title, /Entwarnung/);
  assert.match(sent[2].text, /läuft wieder/);
  await al.check();
  assert.equal(sent.length, 3);
  assert.deepEqual(al.view().active, []);
  assert.equal(al.view().log.length, 3);
});

test('Ausfall-Meldung: Speicher und langer Takt erst nach zwei Prüfungen; kurzes Flackern bleibt still', async () => {
  const { al, sent, set, tick } = setup();
  set({ disk: ['Wenig Speicher frei im Datenverzeichnis (SD-Karte): 300 MB (3 %)'] });
  await al.check();
  assert.equal(sent.length, 0);
  set({});
  tick(MIN);
  await al.check();
  assert.equal(sent.length, 0, 'ohne Meldung auch keine Entwarnung');
  set({ tickMs: 4000 });
  await al.check(); tick(MIN); await al.check();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].key, 'tickSlow');
  assert.match(sent[0].text, /4000 ms/);
});

test('Ausfall-Meldung: Takt steht ganz', () => {
  const l = conditions({ ...okFacts(), staleMs: 5 * MIN }, baseCfg, { llmBadMin: 0, tickErrors10m: 0 });
  assert.equal(l[0].key, 'tickSlow');
  assert.match(l[0].text, /kein Spieltakt/);
});

test('Ausfall-Meldung: Sprachmodell erst nach X Minuten Störung; Takt-Fehler im 10-Minuten-Fenster', async () => {
  const { al, sent, set, tick } = setup();
  set({ llm: { configured: true, bad: true, lastError: 'Zeitüberschreitung' } });
  for (let i = 0; i < 29; i++) { await al.check(); tick(MIN); }
  assert.equal(sent.filter((m) => m.key === 'llm').length, 0);
  tick(2 * MIN);
  await al.check();
  const llm = sent.filter((m) => m.key === 'llm');
  assert.equal(llm.length, 1);
  assert.match(llm[0].text, /Zeitüberschreitung/);
  // nicht eingerichtet → nie
  const c = conditions({ ...okFacts(), llm: { configured: false, bad: true } }, baseCfg, { llmBadMin: 999, tickErrors10m: 0 });
  assert.equal(c.length, 0);

  const b = setup();
  let errs = 0;
  for (let i = 0; i < 12; i++) { errs += 1; b.set({ tickErrors: errs }); await b.al.check(); b.tick(MIN); }
  assert.equal(b.sent.filter((m) => m.key === 'tickErr').length, 1);
});

test('Ausfall-Meldung: ausgeschaltet, ohne Entwarnung, Testknopf mit Audit', async () => {
  const off = setup({ sysAlertEnabled: false });
  off.set({ probeLast: { ok: false, error: 'kaputt' } });
  await off.al.check();
  assert.equal(off.sent.length, 0);

  const nr = setup({ sysAlertRecovery: false });
  nr.set({ probeLast: { ok: false, error: 'kaputt' } });
  await nr.al.check();
  nr.set({});
  await nr.al.check();
  assert.deepEqual(nr.sent.map((m) => m.kind), ['alarm']);

  const t = setup();
  const ch = await t.al.test('Anna');
  assert.equal(t.sent[0].kind, 'test');
  assert.deepEqual(ch, { mail: '1 von 1 Empfänger(n)' });
  assert.equal(t.audits[0][1], 'sysAlertTest');
  assert.equal(t.al.view().log[0].kind, 'test');
});

test('Ausfall-Meldung: Zustand übersteht einen Neustart (keine doppelte Meldung)', async () => {
  const a = setup();
  a.set({ backupProblem: 'Zielordner /backup-nas nicht erreichbar' });
  await a.al.check();
  assert.equal(a.sent.length, 1);
  const b = new SysAlerts({ store: a.store, cfg: () => baseCfg, now: a.now, facts: () => ({ ...okFacts(), backupProblem: 'Zielordner /backup-nas nicht erreichbar' }), deliver: async (m) => { a.sent.push(m); return {}; } });
  await b.check();
  assert.equal(a.sent.length, 1);
});

test('Ausfall-Meldung: Versandfehler bricht die Prüfung nicht ab', async () => {
  const store = { metaGet: () => null, metaPut: () => {} };
  const al = new SysAlerts({ store, cfg: () => baseCfg, facts: () => ({ ...okFacts(), probeLast: { ok: false, error: 'x' } }), deliver: async () => { throw new Error('SMTP weg'); } });
  const r = await al.check();
  assert.equal(r.length, 1);
  assert.match(al.view().log[0].ch.fehler, /SMTP weg/);
});
