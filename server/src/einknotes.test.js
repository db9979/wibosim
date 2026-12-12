// Benachrichtigungen auf dem E-Ink-Infomonitor: Weg „Infomonitor“ (Vorgaben, Übernahme alter Einstellungen, nur mit
// gekoppeltem Gerät), Sammeln und Begrenzen (20 Meldungen, 24 h, Teilausführungen zusammengefasst), Erledigt-Logik
// (gezeigt nach einer Weile, im Posteingang gelesen), eigene Seite (kein Meldungsband mehr), ETag, Taktung, eilige Meldungen
// einmal als eingeschobene Seite (noteAuto).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { normPrefs, defaultPrefs, route, kindCat, einkCat, EINK_SYS_CATS, NOTIF_CHANNELS, PREFS_V } = await import('../public/js/notifycore.js');
const { routeFor } = await import('./notifyprefs.js');
const { Devices, urgentSecs, DEFAULT_PAGES } = await import('./eink/devices.js');
const { withNotes, pageSvg, noteIdsOf, NOTE_PAGE, PAGE_IDS } = await import('./eink/pages.js');
const { NOTE_MAX, NOTE_AGE, SHOWN_MS, noteState, noteNews, urgentWaiting, urgentUnshown, addNote } = await import('./eink/notes.js');
const { renderAll } = await import('./eink/render.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

/** Spiel mit Uhr t (für Geräte und Meldungen), Spieler mit und ohne Gerät */
async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einknotes-'));
  const sent = [];
  const g = new Game({ store: new Store(dir), now: () => Date.now(), sendTo: (pid, m) => sent.push({ pid, m }) });
  const clk = { t: Date.now() };
  const dv = g.eink = new Devices({ game: g, now: () => clk.t });
  const mit = (await g.register({ name: 'Monitorin', password: 'geheim123' })).player;
  const ohne = (await g.register({ name: 'Ohnegerät', password: 'geheim123' })).player;
  mit.inbox = []; ohne.inbox = [];
  const a = dv.start({ model: 'X3', fw: '1.1.0' });
  const d = dv.byId.get(dv.pair(mit, a.code).id);
  return { g, dv, d, mit, ohne, sent, clk };
}

test('Weg Infomonitor: Vorgaben, Pflichtmeldungen einzeln wählbar, alte Einstellungen sauber übernommen', () => {
  assert.ok(NOTIF_CHANNELS.some((c) => c.k === 'eink' && c.label === 'Infomonitor'));
  const d = defaultPrefs();
  assert.equal(d.v, PREFS_V);
  for (const k of ['alert', 'firmdue', 'orders', 'margin', 'adhoc', 'regulator', 'admin', 'deriv']) assert.equal(d.c[k].eink, true, `${k} an`);
  for (const k of ['corporate', 'interview', 'paper', 'battle', 'clan', 'politics', 'weekletter', 'coach', 'achievement', 'social', 'season']) assert.equal(d.c[k].eink, false, `${k} aus`);
  assert.equal(d.c.dm.eink, undefined, 'private Nachrichten nie auf dem Display');
  // Pflichtmeldungen bleiben Pflicht: alle anderen Wege wie bisher, nur eink nach Wahl
  assert.equal(kindCat('margin'), null);
  assert.equal(einkCat('margin'), 'margin');
  assert.equal(einkCat('order'), 'orders');
  const off = normPrefs({ v: PREFS_V, c: { margin: { eink: false } } });
  assert.deepEqual([route(off, 'margin').inbox, route(off, 'margin').push, route(off, 'margin').eink], [true, true, false]);
  assert.equal(route(d, 'margin').eink, true);
  // Ruhezeit: Infomonitor zeigt lautlos weiter an
  const q = normPrefs({ v: PREFS_V, quiet: { on: true, from: '00:00', to: '23:59', tz: 'Europe/Berlin' } });
  const r = route(q, 'alert', { now: Date.UTC(2026, 5, 1, 10) });
  assert.deepEqual([r.push, r.eink], [false, true]);
  // Übernahme: ein Thema, das auf allen bisherigen Wegen aus war, bleibt aus; sonst Vorgabe
  const old = normPrefs({ c: { alert: { toast: false, inbox: false, push: false, taby: true }, firmdue: { toast: false, inbox: true, push: false } } });
  assert.equal(old.c.alert.eink, false, 'alter „alles aus“ bleibt aus');
  assert.equal(old.c.firmdue.eink, true, 'teilweise an → Vorgabe');
  assert.equal(old.v, PREFS_V);
  assert.equal(normPrefs({ v: PREFS_V, c: { alert: { toast: false, inbox: false, push: false, eink: true } } }).c.alert.eink, true, 'neue Fassung: Wahl gilt');
  assert.equal(normPrefs(old).c.alert.eink, false, 'zweimal normalisiert bleibt gleich');
  for (const c of EINK_SYS_CATS) assert.deepEqual(c.ch, ['eink']);
});

test('Sammeln: nur mit Gerät, begrenzt auf 20 Meldungen und 24 h, Teilausführungen zusammengefasst', async () => {
  const { g, dv, mit, ohne, clk } = await setup();
  assert.equal(routeFor(g, ohne, { kind: 'margin' }).eink, false, 'ohne Gerät kein Infomonitor');
  assert.equal(routeFor(g, mit, { kind: 'margin' }).eink, true);
  assert.equal(g.profile(mit).einkDevices, 1);
  assert.equal(g.profile(ohne).einkDevices, 0, 'Client graut die Spalte aus');

  g.notify(ohne.id, { kind: 'margin', title: 'Margin Call', text: 'x' });
  assert.equal(ohne.einkNotes, undefined);
  g.notify(mit.id, { kind: 'margin', title: 'Margin Call', text: 'Bitte nachschießen' });
  g.notify(mit.id, { kind: 'politics', title: 'Abstimmung', text: 'Kleinkram' });
  assert.equal(mit.einkNotes.length, 1, 'Politik standardmäßig nicht auf dem Gerät');
  assert.equal(mit.einkNotes[0].cat, 'margin');
  assert.equal(mit.einkNotes[0].urgent, true);
  assert.equal(mit.einkNotes[0].ref, mit.inbox.find((i) => i.kind === 'margin').id, 'mit Posteingangs-Meldung verknüpft');

  // nur Infomonitor gewählt: kein Posteingang, kein Hinweis, aber auf dem Gerät
  await g.updateProfile(mit, { notifyPrefs: { v: PREFS_V, c: { corporate: { toast: false, inbox: false, push: false, eink: true } } } });
  const inboxBefore = mit.inbox.length;
  assert.equal(g.social.notify(mit.id, { kind: 'corporate', title: 'Aktiensplit 1:4', text: 'ABC' }), true);
  assert.equal(mit.inbox.length, inboxBefore);
  assert.equal(mit.einkNotes[0].title, 'Aktiensplit 1:4');
  assert.equal(mit.einkNotes[0].ref, undefined);

  // ausgeführte Orders: Teilausführungen kurz hintereinander werden eine Meldung
  const sym = [...g.stocks.keys()][0];
  g.sendTo(mit.id, { type: 'fill', side: 'buy', symbol: sym, qty: 30, price: 10, account: 'main', before: 0 });
  g.sendTo(mit.id, { type: 'fill', side: 'buy', symbol: sym, qty: 70, price: 11, account: 'main', before: 30 });
  assert.equal(mit.einkNotes[0].cat, 'orders');
  assert.equal(mit.einkNotes[0].title, `Kauf ausgeführt: 100 × ${sym}`);
  assert.match(mit.einkNotes[0].text, /im Schnitt zu 10,70 €/);
  g.sendTo(ohne.id, { type: 'fill', side: 'buy', symbol: sym, qty: 1, price: 1 });
  assert.equal(ohne.einkNotes, undefined);
  await g.updateProfile(mit, { notifyPrefs: { v: PREFS_V, c: { orders: { eink: false } } } });
  const n0 = mit.einkNotes.length;
  g.sendTo(mit.id, { type: 'fill', side: 'sell', symbol: sym, qty: 5, price: 12, account: 'main', before: 100 });
  assert.equal(mit.einkNotes.length, n0, 'abgewählt: nichts');
  await g.updateProfile(mit, { notifyPrefs: { v: PREFS_V } });

  // Ad-hoc-Meldung zu einem Wert im Depot
  mit.positions[sym] = { qty: 10, avg: 10 };
  assert.equal(noteNews(g, { title: 'Ad-hoc: Prognose angehoben', source: 'Ad-hoc-Meldung', symbol: sym, affected: [sym], real: false }), 1);
  assert.equal(mit.einkNotes[0].cat, 'adhoc');
  assert.equal(noteNews(g, { title: 'Echte Meldung', source: 'Ad-hoc-Meldung', symbol: sym, real: true }), 0, 'echte Feeds nie');

  // Grenzen: höchstens 20, keine älter als 24 h
  for (let i = 0; i < 30; i++) g.notify(mit.id, { kind: 'admin', title: `Spielleitung ${i}` });
  assert.equal(mit.einkNotes.length, NOTE_MAX);
  assert.equal(mit.einkNotes[0].title, 'Spielleitung 29');
  mit.einkNotes.at(-1).ts -= NOTE_AGE + 1;
  assert.equal(noteState(mit, Date.now()).live.length, NOTE_MAX - 1, '24 h alt fällt weg');
  void dv; void clk;
});

test('Kein Band über den Seiten, eigene Seite, Erledigt-Logik und Taktung', async () => {
  const { g, dv, d, mit, clk } = await setup();
  assert.ok(PAGE_IDS.includes(NOTE_PAGE));
  assert.ok(!DEFAULT_PAGES.includes(NOTE_PAGE), 'Seite schaltet man selbst zu');
  dv.setPrefs(mit, { pages: [...DEFAULT_PAGES, NOTE_PAGE], night: 'aus' });
  const f0 = dv.frame(d, mit, { page: 1 });

  g.notify(mit.id, { kind: 'margin', title: 'Margin Call: Eigenkapital unter der Schwelle', text: 'Bitte Positionen verkleinern oder Geld nachschießen.' });
  g.notify(mit.id, { kind: 'alert', title: 'Kursalarm ABC: 12,00 €', text: 'ABC ist über 12,00 € gestiegen.' });
  // seit 0.133.1: kein Meldungsband mehr (störte beim Lesen)
  for (const id of DEFAULT_PAGES) {
    const m = withNotes(g, mit, id, { now: clk.t });
    assert.equal(m.band, undefined, `kein Band auf ${id}`);
    assert.equal(noteIdsOf(m).length, 0);
    assert.doesNotMatch(pageSvg(m, '10:00'), /KURSALARM/);
  }
  dv.frame(d, mit, { page: 1, etag: f0.etag });
  assert.equal(mit.einkNotes[0].shown, null, 'noch nicht gezeigt');

  // eigene Seite: beide Meldungen mit Uhrzeit, neue markiert
  const np = withNotes(g, mit, NOTE_PAGE, { now: clk.t });
  assert.equal(np.band, undefined, 'kein Band auf der eigenen Seite');
  assert.equal(np.data.items.length, 2);
  assert.ok(np.data.items.every((x) => x.fresh && /^\d\d:\d\d$/.test(x.when)));
  assert.equal(noteIdsOf(np).length, 2);
  const npSvg = pageSvg(np, '10:00');
  assert.match(npSvg, /Margin Call/);
  assert.match(npSvg, /2 neu/);

  // Taktregel für eilige Meldungen bleibt rechnerisch bestehen, wird ohne Band aber nicht mehr angestoßen
  assert.equal(urgentWaiting(mit, clk.t), true);
  assert.equal(urgentSecs(3600, { phase: 'continuous' }, true), 300);
  assert.equal(urgentSecs(1800, { phase: 'closed', after: 'evening' }, true), 300, 'Abendhandel');
  assert.equal(urgentSecs(3600, { phase: 'closed' }, true), 3600, 'nachts nicht');
  assert.equal(urgentSecs(3600, { phase: 'continuous' }, false), 3600);
  assert.equal(urgentSecs(300, { phase: 'continuous' }, true), 300, 'ohnehin 5 Minuten: unverändert');

  // im Spiel gelesen → nicht mehr neu
  g.social.inboxAct(mit, [mit.inbox.find((i) => i.kind === 'margin').id], 'read');
  g.social.inboxAct(mit, [mit.inbox.find((i) => i.kind === 'alert').id], 'read');
  assert.equal(urgentWaiting(mit, clk.t), false);
  const late = withNotes(g, mit, NOTE_PAGE, { now: clk.t });
  assert.equal(late.data.fresh, 0);
  assert.equal(late.data.items.length, 2, 'Liste behält die letzten 24 h');

  // Seite erscheint in der Liste und ist abschaltbar wie die anderen
  assert.ok(dv.state(mit).pages.some((p) => p.id === NOTE_PAGE));
  assert.deepEqual(dv.setPrefs(mit, { pages: ['markt'] }).pages, ['markt']);
});

test('Spalte „Infomonitor“ im Dialog: ohne gekoppeltes Gerät ausgegraut, Einstellungen verlinken den Dialog', () => {
  const np = fs.readFileSync(new URL('../public/js/notifyprefs.js', import.meta.url), 'utf8');
  const im = fs.readFileSync(new URL('../public/js/infomonitor.js', import.meta.url), 'utf8');
  assert.match(np, /const einkOn = \(\) => \(S\.profile\?\.einkDevices \?\? 0\) > 0;/);
  assert.match(np, /const off = ch\.k === 'eink' && !einkOn\(\);/);
  assert.match(np, /\$\{off \? 'disabled' : ''\}/);
  assert.match(np, /Kein Infomonitor gekoppelt/);
  assert.match(np, /EINK_SYS_CATS\.map/);
  assert.match(im, /data-act="notifPrefs"/);
  assert.match(im, /einkDevices: st\.devices\.length/);
});

test('Eilige Meldung: Seite „Benachrichtigungen“ einmal eingeschoben, auch wenn ausgeschaltet; Seitenzahl, Takt, Nachtruhe, Sammelabruf', async () => {
  const { g, dv, d, mit, clk } = await setup();
  d.fw = '1.7.0';
  const live = { phase: 'continuous', nextPreOpen: clk.t + 20 * 3_600_000 };
  g.clock.state = () => live;
  const pr = dv.setPrefs(mit, { pages: ['markt', 'meldungen', 'abend'], night: 'aus' });
  assert.equal(pr.noteAuto, true, 'ab Werk an');
  assert.ok(!pr.pages.includes(NOTE_PAGE));
  const base = dv.frame(d, mit, { page: 2, fmt: 'bw', wake: 'timer' });
  assert.equal(base.pageId, 'meldungen');
  assert.equal(base.alt, false);

  // nicht eilige Meldung: keine Seite erzwungen
  addNote(g, mit, { cat: 'adhoc', title: 'Ad-hoc: Prognose angehoben' }, clk.t);
  assert.deepEqual(urgentUnshown(mit, clk.t), []);
  assert.equal(dv.frame(d, mit, { page: 2, fmt: 'bw', wake: 'timer' }).pageId, 'meldungen');

  // eilige Meldung: Vorabrufe und Nachtruhe lösen nichts aus
  g.notify(mit.id, { kind: 'margin', title: 'Margin Call: Eigenkapital unter der Schwelle', text: 'Bitte nachschießen.' });
  const margin = mit.einkNotes.find((x) => x.cat === 'margin');
  assert.deepEqual(urgentUnshown(mit, clk.t), [margin.id]);
  assert.equal(dv.frame(d, mit, { page: 2, fmt: 'bw', wake: 'button', prefetch: true }).pageId, 'meldungen', 'Vorabruf: nein');
  const h = new Date(clk.t).toLocaleString('en-US', { timeZone: g.cfg.timezone, hour: 'numeric', hourCycle: 'h23' });
  dv.setPrefs(mit, { night: { from: Number(h), to: (Number(h) + 2) % 24 } });
  assert.equal(dv.frame(d, mit, { page: 2, fmt: 'bw', wake: 'button' }).pageId, 'meldungen', 'Nachtruhe: nein');
  assert.equal(margin.shown, null);
  dv.setPrefs(mit, { night: 'aus' });

  // nächster angezeigter Abruf: statt Seite 2 die Benachrichtigungen – gleiche Nummer, gleiche Seitenliste, gleicher Takt
  const f = dv.frame(d, mit, { page: 2, fmt: 'bw', wake: 'timer', etag: base.etag });
  assert.deepEqual([f.pageId, f.page, f.pages, f.pageSet, f.alt], [NOTE_PAGE, 2, base.pages, base.pageSet, true]);
  assert.ok(f.body && f.etag !== base.etag, 'neues Bild');
  assert.equal(f.refresh, base.refresh, 'kein schnellerer (und kein langsamerer) Takt');
  assert.equal(f.subs, 0, 'keine Unterseiten auf der eingeschobenen Seite');
  assert.equal(f.note, '', 'kein Band');
  assert.ok(margin.shown, 'gilt als gezeigt');
  assert.equal(dv.stats.noteFrames, 1);
  // danach wieder normal (die Meldung bleibt 15 Minuten „neu“ auf der Seite, wird aber nicht noch einmal eingeschoben)
  clk.t += 60_000;
  const back = dv.frame(d, mit, { page: 2, fmt: 'bw', wake: 'timer', etag: f.etag });
  assert.equal(back.pageId, 'meldungen');
  assert.ok(back.body, 'Gerät hatte die Benachrichtigungen: wieder die richtige Seite');
  assert.equal(noteState(mit, clk.t).open.some((x) => x.id === margin.id), true);
  assert.equal(dv.frame(d, mit, { page: 1, fmt: 'bw', wake: 'button' }).pageId, 'markt');

  // eilige Meldung hinter acht neueren: gilt trotzdem als gezeigt (Seite kommt nur einmal)
  g.notify(mit.id, { kind: 'alert', title: 'Kursalarm ABC: 12,00 €', text: 'ABC ist über 12,00 € gestiegen.' });
  for (let i = 0; i < 9; i++) addNote(g, mit, { cat: 'adhoc', title: `Ad-hoc ${i}` }, clk.t + 1 + i);
  clk.t += 60_000;
  assert.equal(dv.frame(d, mit, { page: 1, fmt: 'bw', wake: 'timer' }).pageId, NOTE_PAGE);
  assert.deepEqual(urgentUnshown(mit, clk.t), []);
  assert.equal(dv.frame(d, mit, { page: 1, fmt: 'bw', wake: 'timer' }).pageId, 'markt');

  // Sammelabruf (ab 1.7.0): erster Teil die Benachrichtigungen, die übrigen Seiten normal, keine Unterseiten der verdrängten Seite
  g.notify(mit.id, { kind: 'margin', title: 'Margin Call 2', text: 'noch einmal' });
  clk.t += 60_000;
  const b = await dv.bundle(d, mit, { page: 1, fmt: 'bw', wake: 'timer', subs: true });
  assert.equal(b.frame.pageId, NOTE_PAGE);
  assert.equal(b.parts[0].pageId, NOTE_PAGE);
  assert.deepEqual(b.parts.filter((x) => x.page === 1).length, 1);
  assert.deepEqual(b.parts.filter((x) => x.sub === 0).map((x) => x.pageId), [NOTE_PAGE, 'meldungen', 'abend']);
  assert.equal(b.pages, 3);
  const b2 = await dv.bundle(d, mit, { page: 1, fmt: 'bw', wake: 'timer', subs: true });
  assert.equal(b2.frame.pageId, 'markt');

  // abschaltbar; Fehlwerte
  assert.equal(dv.setPrefs(mit, { noteAuto: false }).noteAuto, false);
  assert.equal(dv.state(mit).prefs.noteAuto, false);
  assert.throws(() => dv.setPrefs(mit, { noteAuto: 'ja' }), /an oder aus/);
  g.notify(mit.id, { kind: 'margin', title: 'Margin Call 3', text: 'aus' });
  assert.equal(dv.frame(d, mit, { page: 1, fmt: 'bw', wake: 'timer' }).pageId, 'markt', 'aus: nichts eingeschoben');
  // Seite eingeschaltet: steht in der Reihe, nichts eingeschoben
  dv.setPrefs(mit, { noteAuto: true, pages: ['markt', NOTE_PAGE] });
  assert.equal(dv.frame(d, mit, { page: 1, fmt: 'bw', wake: 'timer' }).pageId, 'markt', 'eingeschaltet: normal');
  assert.equal(dv.frame(d, mit, { page: 2, fmt: 'bw', wake: 'timer' }).pageId, NOTE_PAGE);

  // Einstellung im Infomonitor (Übersicht) mit kurzer Beschriftung
  const im = fs.readFileSync(new URL('../public/js/infomonitor.js', import.meta.url), 'utf8');
  assert.match(im, /id="ekNoteAuto"/);
  assert.match(im, /Eilige Meldungen einmal als eigene Seite zeigen/);
  assert.match(im, /\{ noteAuto: e\.target\.checked \}/);
});
