// Team App: Web Push für private Nachrichten (Bündelung, Blockieren, Melden, Weg aus, Ruhezeit, nur Absender) und
// für Margin-Warnungen (Pflichtmeldung: auch in der Ruhezeit, aber je Stufe entprellt). Zugestellt wird an den lokalen
// Prüf-Push-Dienst (test/fakepush.js), der das JWT prüft und die Nachricht entschlüsselt.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pushdm-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { WebPush, dmPayload, dmUrl, marginLevel, MARGIN_GAP_MS } = await import('./webpush.js');
const { normPrefs, defaultPrefs, route, kindCat, NOTIF_CATS } = await import('../public/js/notifycore.js');
const { navTarget } = await import('../public/js/pwacore.js');
const { fakePushService } = await import('../test/fakepush.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const fp = await fakePushService();
after(() => fp.close());
// Deterministisch statt fester Wartezeiten: settle() wartet, bis alle angestoßenen Pushes beim Prüf-Dienst angekommen
// sind; die Bündelung läuft über eine eigene Uhr (clock.t) und einen eigenen Zeitgeber (fire() löst ihn aus).
const inflight = new Set();
async function settle() {
  while (inflight.size) await Promise.allSettled([...inflight]);
}
const SRC = path.dirname(new URL(import.meta.url).pathname);

async function setup({ visible = () => false, perHour = 12, bundle = 200, clock = null, preview = 'text' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pushdm-g-'));
  const g = new Game({ store: new Store(dir), now: () => Date.now() });
  settings.game.pushEnabled = true;
  settings.game.pushPerHour = perHour;
  settings.game.pushSubject = '';
  clock ??= { t: Date.now() };
  const timers = [];
  const timer = (fn, ms) => { const h = { fn, ms, unref() { return h; } }; timers.push(h); return h; };
  const push = new WebPush({ game: g, cfg: () => settings.game, dataDir: dir, visible, env: { PUSH_EXTRA_HOSTS: fp.host }, dmBundleMs: bundle, now: () => clock.t, timer });
  const send = push.send.bind(push);
  push.send = (...a) => { const r = send(...a); inflight.add(r); r.finally(() => inflight.delete(r)); return r; };
  /** Bündelungsfrist ablaufen lassen: Uhr vorstellen, fällige Zeitgeber auslösen, Zustellung abwarten */
  const fire = async () => { clock.t += bundle; for (const h of timers.splice(0)) h.fn(); await settle(); };
  g.webPush = push;
  const tag = Math.random().toString(36).slice(2, 6);
  const anna = (await g.register({ name: `Anna${tag}`, password: 'geheim123' })).player;
  const bernd = (await g.register({ name: `Bernd${tag}`, password: 'geheim123' })).player;
  for (const p of [anna, bernd]) p.inbox = [];
  bernd.dmPolicy = 'all';
  if (preview) bernd.notifyPrefs = normPrefs({ scope: { dm: preview } });   // die meisten Tests prüfen den Textanfang
  const dev = fp.device();
  push.subscribe(bernd, dev.subscription);
  /** Anna schreibt Bernd (ohne die 2-Sekunden-Sperre zwischen zwei Nachrichten) */
  const write = (text, from = anna, to = bernd) => { g.msgs.lastSent.clear(); return g.msgs.send(from, { to: to.name, text }); };
  const got = () => fp.messages.filter((m) => m.id === dev.id);
  return { g, push, anna, bernd, dev, write, got, clock, timers, fire };
}

test('Kern: Kategorie „Private Nachrichten“ (nur Push, Vorgabe an), Vorschau-Auswahl, Deep-Link in die Unterhaltung', () => {
  const c = NOTIF_CATS.find((x) => x.k === 'dm');
  assert.deepEqual(c.ch, ['push']);
  assert.equal(kindCat('dm'), 'dm');
  const d = defaultPrefs();
  assert.equal(d.c.dm.push, true);
  assert.equal(d.scope.dm, 'sender', 'Vorgabe: nur der Absender auf dem Sperrbildschirm');
  assert.equal(normPrefs({ scope: { dm: 'text' } }).scope.dm, 'text');
  assert.equal(normPrefs({ scope: { dm: 'alles' } }).scope.dm, 'sender');
  assert.equal(normPrefs({ scope: { dm: 'sender' } }).scope.interview, 'related', 'Interview-Bereich unberührt');
  assert.equal(route(d, 'dm').push, true);
  assert.equal(route(d, 'dm').toast, false);
  assert.equal(route({ ...d, quiet: { on: true, from: '00:00', to: '23:59' } }, 'dm', { now: Date.UTC(2026, 5, 1, 10) }).push, false, 'Ruhezeit');
  assert.equal(dmUrl('Anna Müller'), '/#post/nachrichten/Anna%20M%C3%BCller');
  assert.deepEqual(navTarget('https://x.de/#post/nachrichten/Anna%20M%C3%BCller', 'https://x.de'), { dm: 'Anna Müller' });
  assert.equal(navTarget('https://x.de/#post/nachrichten/%3Cscript%3E', 'https://x.de'), null);
  assert.equal(navTarget('https://x.de/#post/nachrichten/%E0%A4%A', 'https://x.de'), null, 'kaputte Kodierung');
  const pl = dmPayload('Anna', 'x'.repeat(400), { n: 3, preview: true, unread: 2, tagKey: 'k' });
  assert.equal(pl.t, '3 neue Nachrichten von Anna');
  assert.ok(pl.b.length <= 160);
  assert.equal(pl.tag, 'wibo-dm-k');
  assert.equal(dmPayload('Anna', 'geheim', { preview: false }).b.includes('geheim'), false);
});

test('Private Nachricht: Push mit Absender, Textanfang und Deep-Link; nur Absender, wenn so eingestellt', async () => {
  const { anna, bernd, write, got } = await setup();
  write('Hallo Bernd, wie läuft dein Short auf NVLT? '.repeat(8));
  await settle();
  assert.equal(got().length, 1);
  const m = got()[0].json;
  assert.equal(m.t, `Neue Nachricht von ${anna.name}`);
  assert.ok(m.b.startsWith('Hallo Bernd') && m.b.length <= 160);
  assert.equal(m.u, `/#post/nachrichten/${encodeURIComponent(anna.name)}`);
  assert.match(m.tag, /^wibo-dm-/);
  assert.equal(m.n, 1, 'eine ungelesene Unterhaltung');
  // andere Unterhaltung → anderer tag; Vorgabe ohne eigene Einstellung: „nur Absender“
  const s2 = await setup({ preview: null });
  assert.equal(s2.bernd.notifyPrefs ?? null, null);
  s2.write('Streng geheimer Tipp');
  await settle();
  assert.equal(s2.got().length, 1);
  assert.equal(s2.got()[0].json.b.includes('geheim'), false, 'kein Inhalt im Push');
  assert.notEqual(s2.got()[0].json.tag, m.tag);
  assert.ok(bernd);
});

test('Private Nachrichten: mehrere hintereinander werden gebündelt (ein Push sofort, danach einer mit der Zahl)', async () => {
  const { push, write, got, clock, timers, fire } = await setup({ bundle: 250 });
  write('eins');
  clock.t += 30;
  write('zwei');
  write('drei');
  await settle();
  assert.equal(got().length, 1, 'nur die erste sofort');
  assert.equal(push.stats.bundled, 2);
  assert.equal(timers.length, 1, 'ein Zeitgeber für die ganze Unterhaltung');
  assert.equal(timers[0].ms, 220, 'Frist ab der ersten Nachricht');
  await fire();
  assert.equal(got().length, 2, 'danach genau ein gebündelter Push');
  const b = got()[1].json;
  assert.equal(b.t.startsWith('2 neue Nachrichten von'), true);
  assert.equal(b.b, 'drei', 'Textanfang der neuesten');
  assert.equal(b.tag, got()[0].json.tag, 'gleiche Unterhaltung → gleicher tag (ersetzt die alte Benachrichtigung)');
  await fire();
  assert.equal(timers.length, 0);
  assert.equal(got().length, 2, 'kein weiterer Push ohne neue Nachricht');
});

test('Private Nachrichten: kein Push bei Blockieren (auch während der Bündelung), gemeldetem Absender, Weg aus, Ruhezeit, sichtbarem Tab', async () => {
  // Blockieren während der Bündelung: gesammelte Nachrichten werden nicht mehr gepusht
  const a = await setup({ bundle: 150 });
  a.write('eins'); a.write('zwei');
  await settle();
  assert.equal(a.got().length, 1);
  assert.equal(a.timers.length, 1, 'zweite Nachricht wartet in der Bündelung');
  a.g.msgs.block(a.bernd, a.anna.name);
  await a.fire();
  assert.equal(a.got().length, 1, 'nach dem Blockieren kein gebündelter Push');
  assert.equal(a.push.dm(a.bernd, a.anna, { text: 'x' }), false, 'blockiert');
  // gemeldeter Absender (Meldung offen)
  const b = await setup();
  const r = b.write('Kauf meine Pennystocks');
  await settle();
  assert.equal(b.got().length, 1);
  b.g.msgs.report(b.bernd, b.g.store.dmThread(b.g.store.dmConvs(b.bernd.id)[0].conv, 0).at(-1).id, 'Werbung');
  b.clock.t += 1000;   // außerhalb der Bündelung
  b.write('Letzte Chance');
  await settle();
  assert.equal(b.got().length, 1, 'gemeldeter Absender: kein Push');
  assert.ok(r);
  // stummgeschalteter Absender
  const c = await setup();
  c.anna.mutedUntil = Date.now() + 60_000;
  assert.equal(c.push.dm(c.bernd, c.anna, { text: 'x' }), false);
  // Weg aus
  const d = await setup();
  d.bernd.notifyPrefs = normPrefs({ c: { dm: { push: false } } });
  d.write('Hallo');
  await settle();
  assert.equal(d.got().length, 0);
  // Ruhezeit: Fenster von zwei Stunden vor bis zwei Stunden nach jetzt (UTC, auch über Mitternacht) – gilt zu jeder Uhrzeit
  const e = await setup();
  const hhmm = (ms) => new Date(ms).toISOString().slice(11, 16);
  e.bernd.notifyPrefs = normPrefs({ quiet: { on: true, from: hhmm(Date.now() - 2 * 3_600_000), to: hhmm(Date.now() + 2 * 3_600_000), tz: 'UTC' } });
  e.write('Hallo');
  await settle();
  assert.equal(e.got().length, 0);
  // sichtbarer Tab
  let vis = true;
  const f = await setup({ visible: () => vis });
  f.write('Hallo');
  await settle();
  assert.equal(f.got().length, 0);
  assert.equal(f.push.stats.skippedVisible, 1);
  vis = false;
  f.write('Bist du da?');
  await settle();
  assert.equal(f.got().length, 1);
});

test('Private Nachrichten: Grenze je Stunde gilt', async () => {
  const { anna, push, g, bernd, write, got } = await setup({ perHour: 2, bundle: 0 });
  write('1'); write('2'); write('3');
  await settle();
  assert.equal(got().length, 2);
  assert.equal(push.stats.skippedRate, 1);
  assert.ok(anna && g && bernd);
});

test('Margin: Warnung als Push ins Depot, Dringlichkeit hoch, auch in der Ruhezeit und über der Grenze je Stunde; je Stufe höchstens alle 30 Minuten', async () => {
  const clock = { t: Date.UTC(2026, 5, 1, 1, 0) };   // 03:00 in Berlin
  const { push, g, bernd, got } = await setup({ perHour: 1, clock });
  bernd.notifyPrefs = normPrefs({ quiet: { on: true, from: '00:00', to: '23:59', tz: 'UTC' } });   // Ruhezeit (fast) immer
  push.notice(bernd, { kind: 'alert', title: 'Kursalarm', text: 'x' }, { inbox: false });            // Grenze je Stunde (1) ausgeschöpft
  await settle();
  const base = got().length;
  assert.equal(base, 1);
  assert.equal(push.notice(bernd, { kind: 'alert', title: 'Kursalarm 2', text: 'x' }), false, 'Grenze erreicht');
  push.margin(bernd, 0.86);
  await settle();
  assert.equal(got().length, base + 1, 'Pflichtmeldung trotz Ruhezeit und Grenze');
  const w = got().at(-1);
  assert.equal(w.json.t, 'Margin-Auslastung 86 %');
  assert.equal(w.json.u, '/#depot');
  assert.equal(w.json.tag, 'wibo-margin-warn');
  assert.equal(w.headers.urgency, 'high');
  // Entprellung: gleiche Stufe innerhalb von 30 Minuten → nichts
  clock.t += 10 * 60_000;
  assert.equal(push.margin(bernd, 0.9), false);
  assert.equal(push.stats.skippedMargin, 1);
  // andere Stufe (Margin Call über social.notify) → kommt, aber auch nur einmal je 30 Minuten
  g.notify(bernd.id, { kind: 'margin', title: 'Margin Call', text: 'Margin Call: 10 Stück Short-Positionen zwangsweise eingedeckt', email: 'margin' });
  g.notify(bernd.id, { kind: 'margin', title: 'Margin Call', text: 'noch einmal' });
  await settle();
  assert.equal(got().length, base + 2);
  assert.equal(got().at(-1).json.u, '/#depot');
  assert.equal(got().at(-1).json.tag, 'wibo-margin-call');
  g.notify(bernd.id, { kind: 'margin', title: 'Depot gesperrt', text: 'Eigenkapital negativ' });
  await settle();
  assert.equal(got().length, base + 3, 'eigene Stufe');
  // nach 30 Minuten wieder
  clock.t += MARGIN_GAP_MS;
  push.margin(bernd, 0.95);
  await settle();
  assert.equal(got().length, base + 4);
  assert.equal(got().at(-1).json.t, 'Margin-Auslastung 95 %');
  assert.equal(marginLevel({ title: 'Depot entsperrt' }), 'unlocked');
  assert.equal(marginLevel({ title: 'Depot gesperrt' }), 'locked');
});

test('Margin: kein Push bei sichtbarem Tab, ohne Gerät, für Bots; Battle-Depot im Titel', async () => {
  let vis = true;
  const { push, bernd, anna, got } = await setup({ visible: () => vis });
  assert.equal(push.margin(bernd, 0.9), false);
  assert.equal(push.margin(anna, 0.9), false, 'ohne Gerät');
  assert.equal(push.margin({ ...bernd, rival: true }, 0.9), false);
  vis = false;
  push.margin(bernd, 0.83, { battle: true });
  await settle();
  assert.equal(got().at(-1).json.t, 'Margin-Auslastung 83 % (Battle-Depot)');
});

test('Einhängepunkte: messages.send → webPush.dm, Margin-Warnung in exchange.js → webPush.margin (markiert)', () => {
  const msgs = fs.readFileSync(path.join(SRC, 'messages.js'), 'utf8');
  assert.match(msgs, /this\.g\.webPush\?\.dm\(o, p, m\).*Team App/);
  const ex = fs.readFileSync(path.join(SRC, 'exchange.js'), 'utf8');
  const i = ex.indexOf("type: 'marginWarning'");
  assert.ok(i > 0);
  assert.match(ex.slice(i, i + 400), /g\.webPush\?\.margin\(owner, m\.usage, \{ battle: !!acc\.owner \}\).*Team App/);
  const ui = fs.readFileSync(path.join(SRC, '../public/js/notifyprefs.js'), 'utf8');
  assert.match(ui, /data-npscope="dm"/);
  assert.match(ui, /querySelectorAll\('\[data-npscope\]'\)/);
});
