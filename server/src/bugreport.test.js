import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { BugReports, redact } from './bugreport.js';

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
