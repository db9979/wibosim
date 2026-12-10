// Gebiet B (Politik & Volk): alle Zwecke liefern gültige Texte; Varianz-Zielwerte mit fester Beispielmenge;
// Schalter „Sprachmodell aus – nur Offline-Texte“
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REGISTRY, OffText } from './index.js';
import { checkPurpose, ZIEL } from '../../scripts/offtext-check.mjs';
import { LlmHub } from '../llmhub.js';

const T0 = Date.UTC(2026, 2, 2, 7);
const B = [...REGISTRY].filter(([, r]) => r.area.gebiet === 'B').map(([id]) => id);

/** Zwecke mit erreichtem Varianzziel (≥ 90 % verschiedene Sätze bei 300 Beispielen). Die übrigen B-Zwecke sind gültig,
 * aber noch nicht reich genug – Stand und Nacharbeit siehe docs/OFFLINE-TEXTE.md */
const VARIANZ = ['popWeek', 'popReport.absatz', 'popVoices.stimme', 'bevoelkerung.stimme', 'popProtest.meldung', 'popProtest.ausgang', 'popPolls', 'popAsk'];

test('Gebiet B: alle Zwecke registriert und mit Beispiel-Daten', () => {
  assert.ok(B.length >= 25, `nur ${B.length} Zwecke`);
  for (const id of B) assert.equal(typeof REGISTRY.get(id).def.beispiel, 'function', id);
  for (const id of VARIANZ) assert.ok(B.includes(id), id);
});

test('Gebiet B: jeder Zweck liefert gültige Texte (feste Startwerte, keine offenen Platzhalter, keine Prüfungsfehler)', () => {
  const ot = new OffText();
  for (const id of B) {
    const r = checkPurpose(id, 40, { ot, t0: T0 });
    assert.equal(r.ausfall, 0, `${id}: Ausfall`);
    assert.equal(r.pruefung, 0, `${id}: Prüfung ${JSON.stringify(r.issueEx)}`);
    assert.equal(r.inFolge, 0, `${id}: Satz in zwei Texten hintereinander`);
    for (const s of r.samples ?? []) assert.ok(!/[{}<>[\]]|undefined|NaN/.test(s), `${id}: ${s}`);
  }
});

test('Gebiet B: Varianz-Zielwerte (300 Beispiele je Zweck)', () => {
  for (const id of VARIANZ) {
    const r = checkPurpose(id, 300, { ot: new OffText(), t0: T0 });
    assert.ok(r.distinct >= ZIEL.distinct, `${id}: nur ${(r.distinct * 100).toFixed(1)} % verschiedene Sätze`);
    assert.equal(r.inFolge, 0, id);
  }
});

test('Gebiet B: besondere Pflichten einzelner Zwecke', () => {
  const ot = new OffText();
  const buero = ot.render('polBuergerfrage.buero', { name: 'Tamara Okafor', thema: 'die Energiepreise' }, { day: 1, now: T0 });
  assert.match(buero.text, /^Das Büro von Tamara Okafor/);
  assert.ok(!/\d/.test(buero.text));
  for (let i = 0; i < 8; i++) {
    const f = ot.render('polBuergerfrage.frage', { thema: ['haushalt', 'arbeit', 'energie', 'pflege', 'netz', 'sicherheit', 'preise', 'vorlage'][i], titel: 'Pflegereform' }, { day: i, now: T0 });
    assert.match(f.text, /\?/);
  }
  const k = ot.render('polWahlkampf.kundgebung', { name: 'Ilka Brandvold', rolle: 'Spitzenkandidat/in der GA', short: 'GA', ort: 'Lindenhall', thema: 'die Preise', haltung: 'Wir entlasten gezielt.' }, { day: 2, now: T0 });
  assert.match(k.text, /Brandvold/);
  const p = ot.render('popProtest.meldung', { gruppe: 'arbeit', branche: 'Chemie' }, { day: 3, now: T0 });
  assert.ok(p.speaker && p.role && p.demands.length === 2 && p.quote && p.city);
  assert.match(p.text, /Gewerkschaftsbund Wiborien/);
  const s = ot.render('popVoices.stimme', { gruppe: 'rente', anlass: 'inflation' }, { day: 3, now: T0 });
  assert.match(s.who, /^.+ aus .+$/);
  const poll = ot.render('popPolls', { ...REGISTRY.get('popPolls').def.beispiel(1), phase: 'start' }, { day: 4, now: T0 });
  assert.match(poll.text, /Auftakt des Wahlkampfs/);
});

test('Schalter „nur offline“: keine Anfragen ans Modell, Status zeigt den Schalter und die Offline-Zählung', async () => {
  const cfg = { llmOffline: true };
  const hub = new LlmHub(() => cfg, () => T0);
  let calls = 0;
  hub.setBackend({ chat: async () => { calls++; return '{"text":"x"}'; }, analyze: async () => { calls++; return { score: 1 }; } });
  hub.purpose('popWeek', { label: 'Stimmungsbericht' });
  assert.equal(hub.available, false);
  assert.equal(hub.canAsk('popWeek'), false);
  assert.equal(await hub.ask('popWeek', [{ role: 'user', content: 'x' }], {}), null);
  assert.equal(await hub.askText('popWeek', 'sys', 'user', {}), null);
  assert.equal(await hub.analyze('t', 'd', {}), null);
  assert.equal(calls, 0);
  const ot = new OffText();
  ot.render('popWeek', REGISTRY.get('popWeek').def.beispiel(1), { day: 1, now: T0 });
  hub.offStats = (n) => ot.stats(n);
  const st = hub.status();
  assert.equal(st.offline, true);
  assert.equal(st.purposes.find((x) => x.name === 'popWeek').off.n, 1);
  cfg.llmOffline = false;
  assert.equal(hub.available, true);
});
