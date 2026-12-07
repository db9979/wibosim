// Infomonitor: Weckgrund je Wachphase (X-Wake, X-Diag rr/ch/wn), Warnung „wacht am Akku nicht von selbst auf“ (einmal je
// Strecke, höchstens einmal am Tag, mit Hinweis auf ein wartendes Update) und Grund eines misslungenen Updates (X-Diag
// of/oh/oe/ov, ab Firmware 1.4.4) als Ereignis. Einheit (Game + Devices).
import '../test/tmpclean.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { Devices, parseDiag, wakeClass, otaFailText, unpackVersion, WAKE_WARN_MS } = await import('./eink/devices.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const dirs = [process.env.DATA_DIR];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;

async function setup(fwVersion = null) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkwake-'));
  dirs.push(dir);
  const g = new Game({ store: new Store(dir), now: () => Date.now(), sendTo: () => {} });
  const clk = { t: Date.now() };
  const fw = { v: fwVersion, info() { return this.v ? { version: this.v } : null; } };
  const dv = g.eink = new Devices({ game: g, firmware: fw, now: () => clk.t });
  const p = (await g.register({ name: 'Weckerin', password: 'geheim123' })).player;
  p.inbox = [];
  const a = dv.start({ model: 'X3', fw: '1.4.3' });
  const d = dv.byId.get(dv.pair(p, a.code).id);
  const sent = [];
  const orig = g.social.notify.bind(g.social);
  g.social.notify = (pid, n) => { sent.push({ pid, ...n }); return orig(pid, n); };
  /** ein Abruf mit Kennwerten; ch = am Netzteil */
  const fetch = (wake, { rr = 8, wn, ch = 0, fw: v = '1.4.3', extra = '' } = {}) =>
    dv.report(d, { battery: '80', fw: v, wake, diag: `mv=3900;rr=${rr};ch=${ch}${wn !== undefined ? `;wn=${wn}` : ''}${extra}` });
  return { g, dv, d, p, clk, fw, sent, fetch };
}

test('Kopfzeilen und Einordnung: wn/of/oh/oe/ov begrenzt, rr 8 = Tiefschlaf, Kaltstart, Neustart, Klartext zum Grund', () => {
  assert.deepEqual(parseDiag('wn=12;of=4;oh=-7;oe=300;ov=10404'), { wn: 12, of: 4, oh: -7, oe: 255, ov: 10404 });
  assert.equal(wakeClass('timer', 8), 't');
  assert.equal(wakeClass('button', 8), 'b');
  assert.equal(wakeClass('timer', undefined), 't', 'ohne rr zählt X-Wake');
  assert.equal(wakeClass('button', 1), 'k', 'Strom an');
  assert.equal(wakeClass('button', 9), 'k', 'Unterspannung');
  assert.equal(wakeClass('button', 3), 'r', 'Neustart durch die Firmware');
  assert.equal(wakeClass('button', 4), 'r', 'Absturz');
  assert.equal(unpackVersion(10404), '1.4.4');
  assert.equal(unpackVersion(0), null);
  assert.match(otaFailText(1, 404), /HTTP 404/);
  assert.match(otaFailText(1, -11), /abgebrochen/);
  assert.match(otaFailText(4), /Übertragung abgebrochen/);
  assert.match(otaFailText(6), /Prüfsumme/);
  assert.match(otaFailText(7, 200, 8), /Fehler 8/);
  assert.match(otaFailText(8, 22), /22 %.*30 %/);
});

test('Weckgrund-Zählung: jede Wachphase einmal (wn bzw. Abstand), Kaltstart, Netzteil, 24 h und 7 Tage', async () => {
  const { dv, d, clk, fetch } = await setup();
  assert.equal(dv.view(d).wake, null, 'vor dem ersten Abruf mit Kennwerten nichts');
  fetch('timer', { wn: 1 });
  fetch('timer', { wn: 1 });   // zweite Seite derselben Wachphase
  clk.t += 5 * MIN;
  fetch('timer', { wn: 2 });
  clk.t += 5 * MIN;
  fetch('button', { wn: 3 });
  clk.t += 2 * MIN;
  fetch('button', { wn: 3 });  // Tastendruck in derselben Wachphase, auch nach 2 Minuten
  clk.t += 5 * MIN;
  fetch('button', { rr: 1, wn: 1 });   // Akku neu eingesteckt
  clk.t += 5 * MIN;
  fetch('timer', { wn: 2, ch: 1 });    // am Netzteil
  // ältere Firmware ohne wn: Abstand entscheidet
  clk.t += 5 * MIN;
  fetch('timer', { fw: '1.4.2' });
  clk.t += 30_000;
  fetch('timer', { fw: '1.4.2' });
  clk.t += 2 * MIN;
  fetch('timer', { fw: '1.4.2' });
  dv.report(d, { battery: '80', fw: '1.4.2', wake: 'timer' });   // Sammelabruf/Vorabruf ohne Kennwerte zählt nie
  const w = dv.view(d).wake;
  assert.deepEqual(w.h24, { t: 5, b: 1, k: 1, r: 0, ac: 1, tb: 4 });
  assert.deepEqual(w.d7, w.h24);
  assert.equal(w.last.w, 't');
  assert.equal(w.last.text, 'Zeitgeber');
  assert.equal(w.warn, null);
  // nach zwei Tagen: 24 h leer, 7 Tage noch da; nach 8 Tagen alles weg
  clk.t += 2 * DAY;
  fetch('timer', { wn: 9 });
  assert.equal(dv.view(d).wake.h24.t, 1);
  assert.equal(dv.view(d).wake.d7.t, 6);
  clk.t += 8 * DAY;
  fetch('timer', { wn: 10 });
  assert.equal(dv.view(d).wake.d7.t, 1);
  assert.ok(d.wk.h.length <= 7 * 24 + 1, 'höchstens ein Fach je Stunde über 7 Tage');
  const dd = dv.diagDevices().geraete[0];
  assert.equal(dd.wecken.h24.t, 1);
  assert.equal(dd.wecken.zuletzt.grund, 't');
  assert.equal(JSON.stringify(dd.wecken).includes(d.id), false, 'keine Geräte-ID');
});

test('Warnung „wacht am Akku nicht von selbst auf“: nach 6 h nur per Knopf mit ausgefallenem Abruf, einmal je Strecke, höchstens einmal am Tag', async () => {
  const { dv, d, p, clk, fw, sent, fetch } = await setup('1.4.4');
  const warns = () => sent.filter((s) => s.kind === 'einkfw' && /wacht nicht von selbst auf/.test(s.title));
  let wn = 1;
  fetch('timer', { wn: wn++ });
  // Abruf in 15 Minuten angekündigt, das Gerät kommt aber erst 2 Stunden später per Knopf
  d.nextAt = clk.t + 15 * MIN;
  clk.t += 2 * HOUR;
  fetch('button', { wn: wn++ });
  d.nextAt = clk.t + 15 * MIN;
  assert.equal(dv.view(d).wake.warn, null, 'eine Wachphase reicht nicht');
  clk.t += 3 * HOUR;
  fetch('button', { wn: wn++ });
  d.nextAt = clk.t + 15 * MIN;
  assert.equal(dv.view(d).wake.warn, null, 'noch keine 6 Stunden');
  clk.t += WAKE_WARN_MS - 3 * HOUR + MIN;
  fetch('button', { wn: wn++ });
  d.nextAt = clk.t + 15 * MIN;
  const v = dv.view(d).wake;
  assert.ok(v.warn, 'Warnung');
  assert.match(v.warn.text, /^Wacht am Akku nicht von selbst auf/);
  assert.equal(v.warn.n, 3);
  assert.equal(v.warn.miss, 3);
  assert.equal(warns().length, 1, 'einmal als Benachrichtigung');
  assert.ok(d.events.some((e) => e.kind === 'weckt-nicht'));
  // Update steht an (1.4.4 auf dem Server, Gerät 1.4.3, Fenster „nachts“): Hinweis auf „Sofort“ oder Netzteil
  assert.match(v.updHint, /Update 1\.4\.4 wartet – Einstellung „Sofort“ wählen oder ans Netzteil/);
  dv.setOpt(p, d.id, { upd: 'sofort' });
  assert.equal(dv.view(d).wake.updHint, null, '„Sofort“ installiert schon nach dem Tastendruck');
  dv.setOpt(p, d.id, { upd: 'nachts' });
  fw.v = null;
  assert.equal(dv.view(d).wake.updHint, null, 'kein Update, kein Hinweis');
  fw.v = '1.4.4';
  // weitere Knopf-Wachphasen derselben Strecke: keine zweite Benachrichtigung
  clk.t += HOUR;
  fetch('button', { wn: wn++ });
  d.nextAt = clk.t + 15 * MIN;
  assert.equal(warns().length, 1);
  // am Netzteil per Zeitgeber: beendet die Strecke nicht (es geht um den Akku)
  clk.t += HOUR;
  fetch('timer', { wn: wn++, ch: 1 });
  assert.ok(dv.view(d).wake.warn);
  // Zeitgeber am Akku: Warnung weg
  clk.t += HOUR;
  fetch('timer', { wn: wn++ });
  assert.equal(dv.view(d).wake.warn, null);
  assert.ok(dv.view(d).wake.timerBat);
  // neue Strecke am selben Tag: Warnung im Spiel ja, Benachrichtigung nein (höchstens einmal am Tag)
  d.nextAt = clk.t + 15 * MIN;
  clk.t += HOUR;
  fetch('button', { wn: wn++ });
  d.nextAt = clk.t + 15 * MIN;
  clk.t += 7 * HOUR;
  fetch('button', { wn: wn++ });
  d.nextAt = clk.t + 15 * MIN;
  assert.ok(dv.view(d).wake.warn);
  assert.equal(warns().length, 1, 'nicht zweimal am Tag');
  // Tage später, wieder eine neue Strecke: darf erneut benachrichtigen
  clk.t += HOUR;
  fetch('timer', { wn: wn++ });
  d.nextAt = clk.t + 15 * MIN;
  clk.t += DAY;
  fetch('button', { wn: wn++ });
  d.nextAt = clk.t + 15 * MIN;
  clk.t += 7 * HOUR;
  fetch('button', { wn: wn++ });
  assert.equal(warns().length, 2, 'neue Strecke am nächsten Tag');
  assert.equal(dv.diag().wecken.wachtNichtVonSelbst, 1);
  // ältere Firmware ohne X-Update-Now: nur „ans Netzteil“
  d.fw = '1.4.2';
  assert.match(dv.view(d).wake.updHint, /ans Netzteil anschließen/);
});

test('Knopf vor dem planmäßigen Abruf ist kein Ausfall: keine Warnung', async () => {
  const { dv, d, clk, sent, fetch } = await setup();
  let wn = 1;
  for (let i = 0; i < 10; i++) {
    d.nextAt = clk.t + 2 * HOUR;
    clk.t += HOUR;
    fetch('button', { wn: wn++ });
  }
  assert.equal(d.wk.nt.miss, 0);
  assert.equal(dv.view(d).wake.warn, null);
  assert.equal(sent.length, 0);
});

test('Grund eines misslungenen Updates: Ereignis je Wachphase einmal, Anzeige bis zur neuen Version, zu wenig Akku = verschoben', async () => {
  const { dv, d, clk, fetch } = await setup('1.4.4');
  fetch('timer', { wn: 4, extra: ';of=4;oh=200;oe=0;ov=10404' });
  fetch('timer', { wn: 4, extra: ';of=4;oh=200;oe=0;ov=10404' });   // zweiter Abruf derselben Wachphase
  const ev = d.events.filter((e) => e.kind === 'update-fehler');
  assert.equal(ev.length, 1, 'einmal');
  assert.equal(ev[0].v, '1.4.4');
  assert.match(ev[0].why, /Übertragung abgebrochen/);
  let v = dv.view(d);
  assert.equal(v.otaErr.v, '1.4.4');
  assert.equal(v.otaErr.of, 4);
  assert.match(v.otaErr.why, /abgebrochen/);
  assert.equal(dv.diag().updates.gruende.abbruch, 1);
  assert.equal(dv.diagDevices().geraete[0].updateFehler.grund, 'abbruch');
  // nächster Versuch: zu wenig Akku
  clk.t += HOUR;
  fetch('timer', { wn: 5, extra: ';of=8;oh=22;ov=10404' });
  assert.ok(d.events.some((e) => e.kind === 'update-verschoben' && /22 %/.test(e.why)));
  assert.equal(dv.view(d).otaErr.of, 8);
  // ohne of: nichts Neues
  clk.t += HOUR;
  fetch('timer', { wn: 6 });
  assert.equal(d.events.filter((e) => e.kind.startsWith('update-')).length, 2);
  // Update gelingt: Hinweis verschwindet aus der Ansicht, das Ereignis bleibt
  clk.t += HOUR;
  fetch('timer', { wn: 1, rr: 3, fw: '1.4.4' });
  v = dv.view(d);
  assert.equal(v.otaErr, null);
  assert.equal(v.wake.last.w, 'r', 'Neustart nach dem Update');
  assert.match(v.wake.last.rrText, /Neustart/);
});
