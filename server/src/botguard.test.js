import test from 'node:test';
import assert from 'node:assert/strict';
import { BotGuard } from './botguard.js';

function setup(over = {}) {
  let t = 1_700_000_000_000;
  const mails = [], flags = [];
  const cfg = { botDetect: true, botAction: 'pruefen', botThreshold: 60, botBurst: 5, botPerMin: 45, botSlowPerMin: 6, ...over };
  const g = new BotGuard({ cfg: () => cfg, now: () => t, notifyAdmins: (s, x) => mails.push({ s, x }), onFlag: (p, e) => flags.push(e) });
  return { g, cfg, mails, flags, adv: (ms) => { t += ms; }, now: () => t };
}
const player = (id = 'p:1') => ({ id, name: `Spieler ${id}` });

test('Bot-Erkennung: Mensch im Browser bleibt unauffällig', () => {
  const { g, adv } = setup();
  const p = player();
  g.connect(p, { origin: 'http://localhost', ua: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130' });
  g.clientEnv(p, { wd: false });
  for (let i = 0; i < 40; i++) { adv(4000 + Math.random() * 20_000); g.action(p, 'order', { hi: 2 + (i % 3) }); }
  assert.equal(g.view(p)?.score ?? 0, 0);
  assert.equal(g.status(p).check, null);
});

test('Bot-Erkennung: Skript ohne Browser, gleichmäßig und ohne Eingaben wird erkannt und um Bestätigung gebeten', () => {
  const { g, adv, mails, flags } = setup();
  const p = player();
  g.connect(p, { origin: '', ua: 'python-requests/2.31' });
  let blocked = null;
  for (let i = 0; i < 40 && !blocked; i++) {
    adv(2000);
    try { g.action(p, 'order', {}); } catch (e) { blocked = e; }
  }
  const v = g.view(p);
  assert.ok(v.score >= 60, `Score ${v.score}`);
  assert.equal(v.level, 'verdacht');
  assert.ok(v.signals.some((s) => s.key === 'noOrigin'));
  assert.ok(v.signals.some((s) => s.key === 'scriptUa'));
  assert.ok(blocked?.humanCheck, 'Order wird mit Menschen-Bestätigung blockiert');
  assert.equal(mails.length, 1);
  assert.equal(flags.length, 1);
  // per Skript ausgelöster Klick besteht nicht
  const fail = g.humanCheck(p, { nonce: blocked.humanCheck, ms: 5, trusted: false });
  assert.equal(fail.passed, false);
  // echter Klick besteht und senkt die Punkte unter die Schwelle
  const nonce = g.status(p).check;
  assert.ok(nonce);
  const ok = g.humanCheck(p, { nonce, ms: 1800, trusted: true });
  assert.equal(ok.passed, true);
  assert.ok(g.view(p).score < 60);
  assert.doesNotThrow(() => g.action(p, 'order', { hi: 1 }));
});

test('Bot-Erkennung: Tempo, Pausieren, Bremsen und Abklingen', () => {
  const { g, cfg, adv } = setup({ botAction: 'pausieren' });
  const p = player();
  g.clientEnv(p, { wd: true });                          // ferngesteuerter Browser: 40
  for (let i = 0; i < 6; i++) { adv(50); try { g.action(p, 'order', { hi: 0 }); } catch { /* */ } }  // burst: 20
  assert.equal(g.view(p).level, 'verdacht');
  assert.throws(() => g.action(p, 'order', { hi: 1 }), /pausiert/);
  cfg.botAction = 'bremsen';
  let n = 0;
  for (let i = 0; i < 10; i++) { adv(1000); try { g.action(p, 'cancel', { hi: 1 }); n++; } catch (e) { assert.match(e.message, /Gebremst/); } }
  assert.equal(n, 6);
  // nach drei Tagen sind die Punkte weitgehend abgeklungen
  adv(3 * 24 * 3_600_000);
  assert.ok(g.view(p).score < 30);
  assert.doesNotThrow(() => g.action(p, 'order', { hi: 1 }));
});

test('Bot-Erkennung: Ausnahmen (Rivalen, unbedenklich, ausgeschaltet, nur lesende Befehle)', () => {
  const { g, cfg, adv } = setup();
  const r = { ...player('r:x'), rival: { char: 'x' } };
  g.connect(r, { origin: '', ua: 'node' });
  assert.equal(r.bot, undefined);
  const p = player();
  g.connect(p, { origin: '', ua: 'curl/8' });
  g.admin(p, 'botOk');
  for (let i = 0; i < 10; i++) { adv(100); g.action(p, 'order', {}); }
  assert.equal(g.view(p).score, 0);
  const q = player('p:2');
  for (let i = 0; i < 50; i++) { adv(10); g.action(q, 'company', {}); }
  assert.equal(q.bot, undefined);
  cfg.botDetect = false;
  g.connect(q, { origin: '', ua: '' });
  assert.equal(q.bot, undefined);
});
