// Offline-Textmaschine: Determinismus, Wiederholungsschutz, Grammatik, Bedingungen, Persistenz
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Session, Memory, compile, cond, rng, saetze, norm } from './engine.js';
import { OffText, REGISTRY, timeVars } from './index.js';
import { textIssue } from './check.js';
import * as de from './de.js';

const T0 = Date.UTC(2026, 2, 2, 7);   // feste Uhrzeit (Montag, 8 Uhr in Wiborg)
const ausgang = { gruppe: 'arbeit', art: 'einigung', tage: 3, branche: 'Chemie', was: 'Lohnzuschüsse' };

/** kleine Regelwelt ohne Bestand: Regeln als Objekt, fester Startwert */
function run(rules, v = {}, seed = 1, memo = null) {
  const s = new Session({ rules: (n) => rules[n], v, rand: rng(seed), memo, where: 'test' });
  return { text: de.feinschliff(s.rule('text')), s };
}

test('Determinismus: gleicher Zweck, gleiche Daten, gleiche Uhrzeit – gleicher Text, ohne Math.random', () => {
  const orig = Math.random;
  Math.random = () => { throw new Error('Math.random benutzt'); };
  try {
    const a = new OffText(), b = new OffText();
    for (const id of ['popWeek', 'popProtest.meldung', 'polAusschuss', 'stagePolitics.rede']) {
      const d = REGISTRY.get(id).def.beispiel(3);
      const ra = a.render(id, d, { day: 4, now: T0 }), rb = b.render(id, d, { day: 4, now: T0 });
      assert.ok(ra?.text, id);
      assert.equal(ra.text, rb.text, id);
    }
    // anderer Tag, andere Daten: anderer Text
    const d = REGISTRY.get('popWeek').def.beispiel(3);
    assert.notEqual(a.render('popWeek', d, { day: 5, now: T0 }).text, new OffText().render('popWeek', d, { day: 6, now: T0 }).text);
  } finally { Math.random = orig; }
});

test('Wiederholungsschutz: kein Satz zweimal in aufeinanderfolgenden Texten, Gedächtnis zählt mit', () => {
  const ot = new OffText();
  let prev = new Set();
  for (let i = 0; i < 40; i++) {
    const r = ot.render('popProtest.ausgang', { ...ausgang, art: ['einigung', 'zugestaendnis', 'abgeebbt'][i % 3] }, { day: i, now: T0 + i * 3_600_000 });
    const ss = new Set(saetze(r.text).map(norm));
    for (const s of ss) assert.ok(!prev.has(s), `Satz wiederholt: ${s}`);
    prev = ss;
  }
  const st = ot.stats('popProtest');
  assert.equal(st.n, 40);
  assert.ok(st.quote < 0.2, `Wiederholungsquote ${st.quote}`);
});

test('Gedächtnis: Auswahlstellen meiden zuletzt gewählte Alternativen', () => {
  const memo = new Memory();
  const rules = { text: ['Alpha eins.', 'Beta zwei.', 'Gamma drei.', 'Delta vier.'] };
  const seen = [];
  for (let i = 0; i < 8; i++) {
    const { text, s } = run(rules, {}, 7, memo);   // gleicher Startwert – nur das Gedächtnis sorgt für Abwechslung
    for (const p of s.picks) memo.pick(p.site, p.i, p.keep);
    seen.push(text);
  }
  for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1], seen.join(' | '));
  assert.ok(new Set(seen).size >= 2);
  // ohne Gedächtnis liefert derselbe Startwert immer dasselbe
  assert.equal(new Set([1, 2, 3].map(() => run(rules, {}, 7).text)).size, 1);
});

test('Syntax: Alternativen, optionale Teile, Bedingungen, gemischte Aufzählung, @-Bindung, offene Platzhalter', () => {
  const rules = {
    text: ['{name|cap} [kommt|geht][?flag: heute][?!flag: morgen]. Liste: [~&<a>|<b>|<c>]. <p@person>'],
    a: ['A1'], b: ['B1'], c: ['C1'],
    p: ['Person {x.vorname} aus {x.ort}.'],
  };
  for (let seed = 1; seed < 20; seed++) {
    const { text } = run(rules, { name: 'maja', flag: true, person: { vorname: 'Ole', ort: 'Lindenhall' } }, seed);
    assert.match(text, /^Maja (kommt|geht) heute\. Liste: (A1|B1|C1), (A1|B1|C1) und (A1|B1|C1)\. Person Ole aus Lindenhall\.$/);
    assert.ok(!/morgen/.test(text));
  }
  const { text, s } = run({ text: ['Hier <fehlt>.'] });
  assert.deepEqual(s.missing, ['fehlt']);
  assert.match(textIssue(text, { min: 1, max: 100 }), /Platzhalter|offen/i);
  assert.throws(() => compile('kaputt [a|b', 'x'));
});

test('Bedingungen: Flags, Negation, und/oder, Vergleiche, Gleichheit', () => {
  const v = { a: 1, b: 0, x: 3, art: 'einigung', o: { y: true } };
  assert.ok(cond('a', v));
  assert.ok(!cond('b', v));
  assert.ok(cond('a & !b', v));
  assert.ok(cond('b | o.y', v));
  assert.ok(cond('x>=3', v));
  assert.ok(!cond('x>3', v));
  assert.ok(cond('art=="einigung"', v));
  assert.ok(!cond('art=="abgeebbt"', v));
  // Tageszeit als Bedingung
  assert.ok(timeVars(T0, 'Europe/Berlin').morgens);
  assert.ok(timeVars(Date.UTC(2026, 2, 2, 20), 'Europe/Berlin').abends);
});

test('Grammatik: Kasus aus dem Bestand, Plural, Zahlen im Spielformat, keine Zahlwörter', () => {
  const n = de.nomen('m', 'Gewerkschaftsbund Wiborien');
  assert.equal(n.nom, 'der Gewerkschaftsbund Wiborien');
  assert.equal(n.dat, 'dem Gewerkschaftsbund Wiborien');
  const f = de.nomen('pl', 'Beschäftigten');
  assert.equal(f.dat, 'den Beschäftigten');
  const r = run({ text: ['{g|nom|cap} {g|num:kommt:kommen} auf {p|pct}, {d|signed:0} Punkte, {e|eur}.'] }, { g: f, p: 2.5, d: -3, e: 1234567 }).text;
  assert.equal(r, 'Die Beschäftigten kommen auf 2,5 %, −3 Punkte, 1.234.567 €.');
  assert.equal(de.liste(['A', 'B', 'C']), 'A, B und C');
  assert.equal(de.menge(1, 'Handelstag', 'Handelstage'), '1 Handelstag');
  assert.match(textIssue('Die Inflation steigt um drei Prozent im Jahr.', { min: 1, max: 200 }) ?? '', /Zahl/i);
  assert.match(textIssue('Das ist das das Ende.', { min: 1, max: 200 }) ?? '', /doppelt/i);
  assert.equal(de.feinschliff('ein  Satz ,ohne Mühe . zweiter satz'), 'Ein Satz, ohne Mühe. Zweiter satz');
});

test('Persistenz: Gedächtnis und Zähler überstehen Speichern und Laden', () => {
  const a = new OffText();
  const d = REGISTRY.get('popPolls').def.beispiel(2);
  for (let i = 0; i < 5; i++) a.render('popPolls', d, { day: i, now: T0 });
  const snap = JSON.parse(JSON.stringify(a.snapshot()));
  const b = new OffText(snap);
  assert.deepEqual(b.snapshot(), snap);
  const ra = a.render('popPolls', d, { day: 9, now: T0 }), rb = b.render('popPolls', d, { day: 9, now: T0 });
  assert.equal(ra.text, rb.text);
  assert.equal(b.stats('popPolls').n, 6);
  // Speichergrenze: Satzgedächtnis je Zweck bleibt begrenzt
  const c = new OffText();
  for (let i = 0; i < 200; i++) c.render('popProtest.ausgang', ausgang, { day: i, now: T0 });
  const sn = c.snapshot();
  assert.ok(JSON.stringify(sn).length < 200_000, `Spielstand zu groß: ${JSON.stringify(sn).length}`);
  // ohne Gedächtnis (memo: false): rein deterministisch, nichts gemerkt
  const e = new OffText();
  e.render('popPolls', d, { memo: false, seed: 'x' });
  assert.equal(e.stats('popPolls'), null);
});
