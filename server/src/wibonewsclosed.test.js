// Meldungen bei geschlossener Börse (wibonews/closed.js): keine Schlagzeile und kein Meldungstext behauptet eine laufende
// Kursbewegung an der Börse Wiborien, solange dort nicht gehandelt wird; bei offener Börse bleibt alles wie bisher.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
const W = await import('./wibonews.js');
const { liveClaim, closedText, marketClosed, CLOSED_NOTE } = await import('./wibonews/closed.js');
const { TABLE } = await import('../test/wibonews-corpus.js');

test('liveClaim: laufende Kursbewegung in Wiborien erkannt, Stimmung und Erwartung erlaubt', () => {
  for (const s of [
    'Entspannung in den Nachbarländern: Sorgen lassen nach und die Börse Wiborien reagiert positiv',
    'Bankaktien an der Börse Wiborien gefragt',
    'Anleger in Wiborg greifen bei Energiewerten zu',
    'An der Börse Wiborien geraten Logistikwerte unter Druck.',
    'Ruhe im Ausland gibt der Börse Wiborien Auftrieb',
  ]) assert.ok(liveClaim(s), s);
  for (const s of [
    'Die Börse Wiborien dürfte freundlich reagieren.',
    'Anleger in Wiborg erleichtert',
    'An der Börse Wiborien rücken Pharmawerte in den Blick.',
    'Aufatmen an den Märkten in Übersee',
    'Gute Unternehmenszahlen treiben die Kurse an den Börsen in Fernost.',
  ]) assert.ok(!liveClaim(s), s);
});

test('closedText: umformen, sonst einmal Hinweis auf den Handelsstart; ohne Behauptung unverändert', () => {
  assert.equal(closedText('Der Ölpreis steigt. An der Börse Wiborien geraten Logistikwerte unter Druck.'),
    'Der Ölpreis steigt. Zum nächsten Handelsstart dürften an der Börse Wiborien Logistikwerte unter Druck geraten.');
  const t = closedText('Die Lage beruhigt sich. Bankaktien an der Börse Wiborien sind gefragt. Anleger in Wiborg greifen zu.');
  assert.equal(t, `Die Lage beruhigt sich. ${CLOSED_NOTE}`);
  const same = 'Die Lage beruhigt sich. Die Börse Wiborien dürfte freundlich reagieren.';
  assert.equal(closedText(same), same);
});

test('marketClosed: geschlossen und Vorbörse ohne Handel, sonst offen', () => {
  assert.equal(marketClosed({ market: { phase: 'closed' } }), true);
  assert.equal(marketClosed({ market: { phase: 'preopen' } }), true);
  assert.equal(marketClosed({ market: { phase: 'continuous' } }), false);
  assert.equal(marketClosed({ market: { phase: 'closing' } }), false);
  assert.equal(marketClosed(null), false);
});

test('Übertragungstabelle bei geschlossener Börse: keine Schlagzeile, kein Satz mit laufender Kursbewegung', () => {
  let shown = 0, openClaims = 0;
  for (const [orig] of TABLE) {
    const r = W.wiboFor(orig, null, { closed: true });
    if (r.kind === 'still' || !r.title) continue;
    shown++;
    assert.ok(!liveClaim(r.title), `Schlagzeile: ${r.title}`);
    for (const s of r.text.match(/[^.!?]+[.!?]+/gu) ?? []) assert.ok(!liveClaim(s), `Text: ${s}`);
    assert.ok(!W.wiboIssue(r.title, orig), `Prüfung Schlagzeile: ${r.title}`);
    assert.ok(!W.wiboTextIssue(r.text, orig), `Prüfung Text: ${r.text}`);
    const o = W.wiboFor(orig);
    if (liveClaim(o.title) || (o.text.match(/[^.!?]+[.!?]+/gu) ?? []).some(liveClaim)) openClaims++;
  }
  assert.ok(shown > 100, `${shown} sichtbare Meldungen`);
  assert.ok(openClaims > 0, 'bei offener Börse bleiben Kursbewegungen erlaubt');
});

test('Sprachmodell-Entwurf mit Kursbewegung wird bei geschlossener Börse verworfen', () => {
  const g = { market: { phase: 'closed' }, news: [], cfg: {} };
  const wb = new W.WiboNews(g);
  const orig = TABLE.find(([o]) => W.wiboFor(o).kind === 'wirtschaft')[0];
  const draft = 'Sorgen lassen nach und die Börse Wiborien reagiert positiv';
  const res = wb.convert({ title: orig, wiboDraft: draft, real: true });
  assert.notEqual(res.title, draft);
  assert.equal(res.by, 'regel');
  g.market.phase = 'continuous';
  const res2 = new W.WiboNews(g).convert({ title: orig, wiboDraft: draft, real: true });
  assert.equal(res2.by, W.wiboIssue(draft, orig) ? 'regel' : 'llm');
});
