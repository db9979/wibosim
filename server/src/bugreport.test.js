import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { BugReports, redact, BUG_LIMITS } from './bugreport.js';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';

test('Fehlerbericht: Ablage, E-Mail mit Anhängen, Schwärzung, Ratenbegrenzung, Admin-Verwaltung', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-bug-'));
  const mails = [];
  const b = new BugReports({ dir, sendMail: async (to, subject, text, extra) => { mails.push({ to, subject, text, extra }); return true; }, mailEnabled: () => true, admins: () => ['admin@example.org'], version: () => 'v0.14.0' });
  const p = { id: 'p:abc', name: 'Testerin' };
  await assert.rejects(() => b.submit(p, '1.2.3.4', { text: 'kurz' }), /mindestens 10/);
  const r = await b.submit(p, '1.2.3.4', {
    kind: 'ui', text: 'Die Order wurde doppelt angezeigt, Mail an spieler@example.org', screenshot: PNG,
    errors: [{ ts: 1, msg: 'TypeError: x is undefined', src: 'trade.js:12' }], actions: [{ ts: 2, what: 'order symbol=NVLT', ok: false, err: 'Zeitüberschreitung' }],
    context: { Ansicht: 'handeln', token: 'geheim' },
  });
  assert.equal(r.mailed, true);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'admin@example.org');
  assert.match(mails[0].subject, /Darstellung/);
  assert.match(mails[0].text, /TypeError/);
  assert.ok(!mails[0].text.includes('spieler@example.org'), 'E-Mail-Adresse geschwärzt');
  assert.equal(mails[0].extra.attachments.length, 2, 'JSON + Screenshot');
  const list = b.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].screenshot, true);
  assert.ok(fs.existsSync(b.screenshotPath(r.id)));
  b.setDone(r.id, true);
  assert.equal(b.get(r.id).done, true);
  assert.throws(() => b.get('../../etc'), /Unbekannt/);
  await b.submit(p, '1.2.3.4', { text: 'Zweiter Bericht mit genug Text' });
  await b.submit(p, '1.2.3.4', { text: 'Dritter Bericht mit genug Text' });
  await assert.rejects(() => b.submit(p, '1.2.3.4', { text: 'Vierter Bericht mit genug Text' }), /letzten Stunde/);
  b.remove(r.id);
  assert.equal(b.list().length, 2);
  const red = redact('Authorization: Bearer abcdefghijk12345 password=hunter2');
  assert.ok(!red.includes('abcdefghijk12345') && !red.includes('hunter2'), red);
});

test('Fehlerberichte ohne Anmeldung (L3): kein Screenshot, gedeckelte Ablage ohne Verdrängen, gedrosselte Mails', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-bug-l3-'));
  const mails = [];
  const b = new BugReports({ dir, sendMail: async (to, subject) => { mails.push(subject); return true; }, mailEnabled: () => true, admins: () => ['admin@example.org'], version: () => 'v1' });
  const keep = { ...BUG_LIMITS };
  try {
    const a = await b.submit(null, '203.0.113.1', { text: 'Anonymer Bericht mit Bild', screenshot: PNG });
    assert.equal(b.get(a.id).screenshot, null, 'anonym: Screenshot verworfen');
    const p = { id: 'p:1', name: 'Spielerin' };
    const big = `data:image/png;base64,${'A'.repeat(400_000)}`;
    const r1 = await b.submit(p, '1.1.1.1', { text: 'Bericht von angemeldet 1', screenshot: big });
    assert.ok(b.get(r1.id).screenshot, 'angemeldet: Screenshot bleibt');
    // Ablage so klein, dass nur noch die Berichte der Spielerin hineinpassen
    const d1 = path.join(dir, 'bugreports', r1.id);
    BUG_LIMITS.maxBytes = fs.readdirSync(d1).reduce((n, f) => n + fs.statSync(path.join(d1, f)).size, 0) + 300;
    await b.submit(null, '203.0.113.2', { text: 'Noch ein anonymer Bericht' }).catch(() => {});
    assert.ok(b.list().some((x) => x.id === r1.id), 'angemeldeter Bericht wird nie von anonymen verdrängt');
    assert.ok(!b.list().some((x) => x.id === a.id), 'ältester anonymer Bericht fällt zuerst weg');
    for (let i = 0; i < 3; i++) await assert.rejects(() => b.submit(null, `203.0.113.${10 + i}`, { text: `Flut ohne Anmeldung ${i} mit Text`, errors: [{ msg: 'x'.repeat(1500) }] }), /Ablage/);
    assert.ok(b.list().some((x) => x.id === r1.id));
    // Mails: höchstens anonMailsPerHour für anonyme Berichte
    BUG_LIMITS.maxBytes = keep.maxBytes;
    const before = mails.length;
    for (let i = 0; i < 5; i++) await b.submit(null, `198.51.100.${i}`, { text: `Anonym Nummer ${i} bitte` });
    assert.ok(mails.length - before <= BUG_LIMITS.anonMailsPerHour, `${mails.length - before} Mails`);
    assert.ok(mails.length <= BUG_LIMITS.mailsPerHour);
  } finally { Object.assign(BUG_LIMITS, keep); }
});
