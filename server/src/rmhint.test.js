// Hinweis auf Vorschläge vom reMarkable (remarkable/hinweis.js, public/js/rmhintcore.js): Zahl und Stapel, Eintrag in
// „Mein Tag“ samt Live-Versand über das Gateway (todo.diff), Push genau einmal je Stapel (nur ohne offenen Tab, Weg
// „reMarkable-Vorschläge“ abschaltbar), Antwort von GET /api/remarkable/hinweis, Testhaken nur mit NODE_ENV=test,
// Zeichnen der Einblendung. Ende zu Ende mit der Ersatz-Cloud (test/fake-rmapi.mjs) und dem Prüf-Push-Dienst.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rmh-'));
const SRC = path.dirname(fileURLToPath(import.meta.url));
const FAKE = path.join(SRC, '..', 'test', 'fake-rmapi.mjs');
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const S = await import('./remarkable/service.js');
const H = await import('./remarkable/hinweis.js');
const { WebPush, pushPayload, pushUrl } = await import('./webpush.js');
const { route, normPrefs, NOTIF_CATS } = await import('../public/js/notifycore.js');
const C = await import('../public/js/rmhintcore.js');
const { navTarget } = await import('../public/js/pwacore.js');
const { fakePushService } = await import('../test/fakepush.js');
const Y = await import('../test/rmsynth.js');
const express = (await import('express')).default;

settings.news.enabled = false;
Object.assign(settings.game, { firmInsideEvents: false });
const KEY = 'k'.repeat(16) + 'Schluessel-fuer-Tests-0123456789';
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJkZXZpY2UiOiJ0ZXN0LWdlcmFldCJ9.GEHEIM-geraete-token-0123456789abcdef';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rmht-'));
const envFor = () => ({
  PATH: `${path.dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
  WIBOSIM_SECRET_KEY: KEY, RMAPI_BIN: FAKE, RMAPI_FAKE_LOG: path.join(fs.mkdtempSync(path.join(TMP, 'log-')), 'calls.log'),
});
const tinyPdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const stub = async (p, kind, dev, key) => ({ pdf: tinyPdf, name: S.docName[kind](key) });
const berlin = (y, m, d, hh, mm) => Date.UTC(y, m - 1, d, hh - 1, mm);   // Dezember: UTC+1

const fp = await fakePushService();
after(() => fp.close());

function annotate(env, docPath, buf) {
  const dir = `${env.RMAPI_FAKE_LOG}.docs`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${path.basename(docPath)}.rmdoc`), buf);
  const file = `${env.RMAPI_FAKE_LOG}.cloud.json`;
  const c = JSON.parse(fs.readFileSync(file, 'utf8'));
  let d = c.docs.find((x) => x.path === docPath);
  if (!d) { d = { path: docPath, type: 'DocumentType' }; c.docs.push(d); }
  d.v = (d.v ?? 1) + 1;
  d.t = (d.t ?? Date.now()) + 1000;
  fs.writeFileSync(file, JSON.stringify(c));
}

/** Spiel mit gekoppeltem Spieler, Ersatz-Cloud, Web Push an den Prüf-Dienst, offener Ordermappe */
async function world({ visible = () => false } = {}) {
  const store = new Store(fs.mkdtempSync(path.join(TMP, 'g-')));
  const clock = { t: berlin(2026, 12, 16, 11, 0) };
  const g = new Game({ store, now: () => clock.t });
  const a = (await g.register({ name: `Rhea${Math.random().toString(36).slice(2, 6)}`, password: 'GeheimesPasswort99!' })).player;
  const syms = [...g.stocks.values()].filter((s) => s.kind === 'stock').map((s) => s.symbol);
  a.watch = syms.slice(3, 6);
  a.positions[syms[0]] = { qty: 40, avgCost: g.stocks.get(syms[0]).last };
  Object.assign(settings.game, { pushEnabled: true, pushPerHour: 12, pushSubject: '' });
  const push = new WebPush({ game: g, cfg: () => settings.game, dataDir: fs.mkdtempSync(path.join(TMP, 'v-')), visible, now: () => clock.t, env: { PUSH_EXTRA_HOSTS: fp.host } });
  const pending = new Set();
  const send = push.send.bind(push);
  push.send = (...x) => { const r = send(...x); pending.add(r); r.finally(() => pending.delete(r)).catch(() => {}); return r; };
  g.webPush = push;
  const dev = fp.device();
  push.subscribe(a, dev.subscription, { label: 'Telefon' });
  const cfg = { openTime: '09:00', closeTime: '17:30', timezone: 'Europe/Berlin' };
  const env = envFor();
  const rm = new S.Remarkable(g, { store, env, fetch: async () => new Response(TOKEN, { status: 200 }), cfg: () => cfg, playerGapMs: 0, render: stub });
  H.registerHintTodo(rm);
  await rm.pair(a, 'abcd2345');
  const before = new Set(rm.forms.keys());
  rm.sendForm(a, 'ordermappe');
  const f = [...rm.forms.values()].find((x) => !before.has(x.id));
  await rm.drain();
  const fr = rm.forms.get(f.id);
  const docPath = `/WiBoSim/Formulare/${fr.name}`;
  const settle = async () => { await new Promise((r) => setImmediate(r)); while (pending.size) await Promise.allSettled([...pending]); };
  const pushes = () => fp.messages.filter((m) => m.id === dev.id);
  const fetchWith = async (marks) => { annotate(env, docPath, Y.synthRmdoc({ layout: fr.layout, marks, grid: 'move' })); rm.enqueue(a.id, 'abholen', { free: true }); await rm.drain(); await settle(); };
  return { g, a, rm, clock, fetchWith, pushes, settle, syms };
}
const MARKS = [{ key: 'r0.side', v: 'sell' }, Y.qtyMark('r0', 10), { key: 'r1.side', v: 'buy' }, Y.qtyMark('r1', 25), { key: 'r2.side', v: 'buy' }, { key: 'r2.side', v: 'sell' }, Y.qtyMark('r2', 5)];

test('Kategorie „reMarkable-Vorschläge“: Posteingang und Push als Vorgabe an, Push abschaltbar, Ruhezeit gilt', () => {
  const cat = NOTIF_CATS.find((c) => c.k === 'remarkable');
  assert.ok(cat && cat.kinds.includes('remarkable') && cat.label === 'reMarkable-Vorschläge');
  const r = route(normPrefs(null), 'remarkable', { now: berlin(2026, 12, 16, 11, 0), tz: 'Europe/Berlin' });
  assert.equal(r.push, true);
  assert.equal(r.inbox, true);
  assert.equal(r.toast, false, 'kein zweiter Hinweis neben der eigenen Einblendung');
  assert.equal(route(normPrefs({ c: { remarkable: { push: false } } }), 'remarkable').push, false);
  const quiet = normPrefs({ quiet: { on: true, from: '10:00', to: '12:00', tz: 'Europe/Berlin' } });
  assert.equal(route(quiet, 'remarkable', { now: berlin(2026, 12, 16, 11, 0), tz: 'Europe/Berlin' }).push, false, 'Ruhezeit: kein Push');
  // Push-Inhalt: fester kurzer Text, Ziel die Bestätigungsliste
  const item = { kind: 'remarkable', title: 'Vom reMarkable: 3 Vorschläge zum Bestätigen', text: 'Aus „Ordermappe OM-ABCDE“: …', action: { rmBack: true, n: 3 } };
  const pl = pushPayload(item);
  assert.equal(pl.b, '3 Vorschläge vom reMarkable warten auf deine Bestätigung.');
  assert.equal(pl.u, '/#vom-remarkable');
  assert.equal(pushPayload({ ...item, action: { rmBack: true, n: 1 } }).b, '1 Vorschlag vom reMarkable wartet auf deine Bestätigung.');
  assert.equal(pushUrl({ kind: 'info', action: { rmBack: true } }), '/#vom-remarkable', 'auch die Verfallsmeldung öffnet die Liste');
  assert.deepEqual(navTarget('https://x.example/#vom-remarkable', 'https://x.example'), { rm: true });
});

test('Abholen → Zahl, Stapel und Arten; Eintrag in „Mein Tag“ geht live raus; genau ein Push je Stapel', { timeout: 120_000 }, async () => {
  const { g, a, rm, clock, fetchWith, pushes, syms } = await world();
  assert.equal(H.hint(rm, g, { id: 'niemand' }), null, 'nicht gekoppelt: kein Hinweis');
  assert.equal(H.hint(rm, g, a).n, 0);
  assert.equal(g.todo.items(a).some((x) => x.area === 'remarkable'), false, 'ohne Vorschläge kein Eintrag');
  const online = new Set([a.id]);
  g.todo.diff(online, true);
  clock.t += 60_000;
  await fetchWith(MARKS);
  const h1 = H.hint(rm, g, a);
  assert.equal(h1.n, 3);
  assert.equal(h1.unklar, 1);
  assert.equal(h1.batchN, 3);
  assert.deepEqual(h1.kinds, { order: 3 });
  assert.equal(h1.text, '3 Orders');
  assert.equal(h1.batch, clock.t, 'Stapel = Zeitpunkt des Abholens');
  assert.ok(h1.due > clock.t);
  // „Mein Tag“: Eintrag mit Zähler, ohne Ausblenden, Ziel öffnet die Liste – und das Gateway schickt ihn sofort
  const it = g.todo.items(a).find((x) => x.area === 'remarkable');
  assert.equal(it.group, 'today');
  assert.equal(it.count, 3);
  assert.equal(it.nohide, true);
  assert.deepEqual(it.target, { act: 'rmback' });
  assert.equal(it.rm.batch, h1.batch);
  assert.ok(g.todo.view(a).total >= 1, 'zählt zu „zu tun“');
  const sent = g.todo.diff(online, false);
  assert.ok(sent.get(a.id)?.items.some((x) => x.id === 'rm-vorschlaege'), 'live über die Nachricht „todo“');
  // Push: genau einer, kurzer Text, Ziel die Liste
  let ps = pushes();
  assert.equal(ps.length, 1);
  assert.equal(ps[0].json.b, '3 Vorschläge vom reMarkable warten auf deine Bestätigung.');
  assert.equal(ps[0].json.u, '/#vom-remarkable');
  assert.ok(a.inbox.some((i) => i.kind === 'remarkable' && i.action?.rmBack), 'Posteingang bleibt');
  // unverändert abholen und dasselbe Dokument erneut: kein neuer Stapel, kein zweiter Push
  clock.t += 60_000;
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  clock.t += 60_000;
  await fetchWith(MARKS);
  assert.equal(pushes().length, 1, 'nicht mehr als ein Push je Stapel');
  assert.equal(H.hint(rm, g, a).batch, h1.batch);
  // auf dem Gerät geändert: neuer Stapel (jünger), ein weiterer Push mit der Zahl des Stapels
  clock.t += 60_000;
  await fetchWith([...MARKS.slice(0, 3), Y.qtyMark('r1', 50), ...MARKS.slice(4)]);
  const h2 = H.hint(rm, g, a);
  assert.ok(h2.batch > h1.batch);
  assert.equal(h2.batchN, 1);
  assert.equal(h2.n, 3);
  ps = pushes();
  assert.equal(ps.length, 2);
  assert.equal(ps[1].json.b, '1 Vorschlag vom reMarkable wartet auf deine Bestätigung.');
  // Kurs seit dem Formular deutlich bewegt → hervorgehoben
  const pr = [...rm.forms.values()].flatMap((f) => f.proposals ?? []).find((x) => x.row === 'r1' && x.status === 'offen');
  const s = g.stocks.get(pr.values.symbol);
  s.last = pr.values.ref * 1.06;
  assert.deepEqual(H.hint(rm, g, a).moved, [{ symbol: s.symbol, pct: 6 }]);
  s.last = pr.values.ref;
  // Entscheiden senkt die Zahl; der Stapel des Rests bleibt
  const open = rm.backView(a).proposals.filter((x) => x.status === 'offen');
  rm.reject(a, open[0].id);
  assert.equal(H.hint(rm, g, a).n, 2);
  void syms;
});

test('Push respektiert die Einstellung und den offenen Tab – der Hinweis im Spiel bleibt', { timeout: 120_000 }, async () => {
  let vis = false;
  const w = await world({ visible: () => vis });
  w.g.updateProfile(w.a, { notifyPrefs: { c: { remarkable: { inbox: true, push: false, eink: true } } } });
  w.clock.t += 60_000;
  await w.fetchWith(MARKS);
  assert.equal(w.pushes().length, 0, 'Weg Push aus: kein Push');
  assert.equal(H.hint(w.rm, w.g, w.a).n, 3, 'Symbol im Kopf trotzdem');
  assert.ok(w.a.inbox.some((i) => i.kind === 'remarkable'));
  // Push wieder an, aber Tab offen: kein Push (das Spiel zeigt den Hinweis selbst)
  w.g.updateProfile(w.a, { notifyPrefs: { c: { remarkable: { inbox: true, push: true, eink: true } } } });
  vis = true;
  w.clock.t += 60_000;
  await w.fetchWith([...MARKS.slice(0, 1), Y.qtyMark('r0', 5), ...MARKS.slice(2)]);
  assert.equal(w.pushes().length, 0, 'offener Tab: kein Push');
  vis = false;
  w.clock.t += 60_000;
  await w.fetchWith([...MARKS.slice(0, 1), Y.qtyMark('r0', 1), ...MARKS.slice(2)]);
  assert.equal(w.pushes().length, 1, 'Tab zu: Push');
});

test('GET /api/remarkable/hinweis: Form der Antwort; Testhaken nur mit NODE_ENV=test und für die Spielleitung', { timeout: 60_000 }, async () => {
  const store = new Store(fs.mkdtempSync(path.join(TMP, 'api-')));
  const g = new Game({ store });
  const a = (await g.register({ name: `Api${Math.random().toString(36).slice(2, 6)}`, password: 'GeheimesPasswort99!' })).player;
  const rm = new S.Remarkable(g, { store, env: {}, cfg: () => ({}) });
  const mk = (env) => {
    const app = express();
    app.use(express.json());
    const auth = (req, res, next) => { req.player = a; next(); };
    const admin = (req, res, next) => (req.get('x-admin') === '1' ? auth(req, res, next) : res.status(403).json({ error: 'nein' }));
    H.installHint(app, { game: g, auth, admin, apiLimit: (req, res, next) => next() }, rm, env);
    app.post('/api/remarkable/vorschlaege/:id/nein', auth, (req, res) => res.json({ ok: true }));
    return new Promise((r) => { const srv = app.listen(0, '127.0.0.1', () => r(srv)); });
  };
  const srv = await mk({ NODE_ENV: 'test' });
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    assert.deepEqual(await (await fetch(`${base}/api/remarkable/hinweis`)).json(), { n: 0, paired: false });
    assert.equal((await fetch(`${base}/api/remarkable/test/vorschlaege`, { method: 'POST' })).status, 403, 'nur Spielleitung');
    const r = await (await fetch(`${base}/api/remarkable/test/vorschlaege`, { method: 'POST', headers: { 'x-admin': '1', 'content-type': 'application/json' }, body: '{}' })).json();
    assert.ok(r.n >= 2 && r.moved.length === 1, JSON.stringify(r));
    const h = await (await fetch(`${base}/api/remarkable/hinweis`)).json();
    assert.deepEqual(Object.keys(h).sort(), ['batch', 'batchN', 'due', 'kinds', 'moved', 'n', 'text', 'unklar']);
    assert.equal(h.n, r.n);
    assert.match(h.text, /^2 Orders/);
    // Entscheidung über die Route: „Mein Tag“ wird sofort neu berechnet (touch)
    g.todo.touched.clear();
    await fetch(`${base}/api/remarkable/vorschlaege/x/nein`, { method: 'POST' });
    await new Promise((res) => setTimeout(res, 50));
    assert.ok(g.todo.touched.has(a.id));
  } finally { srv.close(); }
  const prod = await mk({ NODE_ENV: 'production' });
  try {
    const res = await fetch(`http://127.0.0.1:${prod.address().port}/api/remarkable/test/vorschlaege`, { method: 'POST', headers: { 'x-admin': '1' } });
    assert.equal(res.status, 404, 'ohne NODE_ENV=test gibt es den Haken nicht');
  } finally { prod.close(); }
});

test('Client: Hinweis aus „Mein Tag“, Einblendung je Stapel einmal, Text und Hervorhebung', () => {
  const rm = { n: 3, unklar: 1, batch: 5000, batchN: 3, kinds: { order: 2, tip: 1 }, moved: [{ symbol: 'ABC', pct: 4.2 }], due: 9000, text: '2 Orders, 1 Tipp' };
  assert.equal(C.hintOf({ items: [{ area: 'quests' }, { area: 'remarkable', rm }] }), rm);
  assert.equal(C.hintOf({ items: [{ area: 'remarkable', rm: { ...rm, n: 0 } }] }), null);
  assert.equal(C.hintOf(null), null);
  assert.equal(C.wantToast(rm, 0), true);
  assert.equal(C.wantToast(rm, 5000), false, 'gleicher Stapel: nicht noch einmal (auch nach Neuladen)');
  assert.equal(C.wantToast({ ...rm, batch: 4000 }, 5000), false, 'älterer Stapel nach Entscheidungen: nicht wieder');
  assert.equal(C.wantToast({ ...rm, batch: 6000 }, 5000), true, 'neuer Stapel');
  assert.equal(C.toastTitle(rm), 'Vom reMarkable: 3 Vorschläge – 2 Orders, 1 Tipp');
  const html = C.toastHtml(rm);
  assert.match(html, /Jetzt prüfen/);
  assert.match(html, /Später/);
  assert.match(html, /ABC \+4,2\s%/);
  assert.doesNotMatch(C.toastHtml({ ...rm, moved: [] }), /Kurs seit dem Formular/);
  assert.match(C.toastHtml({ ...rm, n: 5 }), /Insgesamt 5 Vorschläge offen/);
  assert.equal(C.badgeLabel(1), 'Vom reMarkable: 1 Vorschlag zu bestätigen');
  assert.equal(C.badgeNum(120), '99+');
  assert.equal(H.kindsText({ tip: 1, order: 2, beschluss: 1 }), '2 Orders, 1 Tipp, 1 Beschluss');
  const st = { proposals: [{ status: 'offen', live: {} }, { status: 'offen', live: {} }, { status: 'unklar', live: {} }, { status: 'bestaetigt', live: null }] };
  const head = C.drawerHeadHtml(st);
  assert.match(head, /3 Vorschläge<\/b> offen, davon 1 unklar/);
  assert.match(head, /Alle klaren bestätigen \(2\)/);
});
