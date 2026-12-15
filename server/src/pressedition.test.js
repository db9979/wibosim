// Börsenzeitung nach Kalender (press.js): Wochenend-, Sonntags-, Feiertags- und Morgenausgabe – richtige Art je Tag,
// einmaliges Erscheinen (auch nach Neustart), Abo je Art bei Hinweis und E-Mail, Übernahme alter Archive, Rubriken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pred-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { Press, paperSlot, holidayName, EDITIONS, LATE_MS } = await import('./press.js');
const { mailPaper, paperMailContent } = await import('./papermail.js');
const { renderMail } = await import('./mailtpl.js');
const { normPrefs, defaultPrefs, paperSub, route } = await import('../public/js/notifycore.js');
const { routeFor } = await import('./notifyprefs.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

/** Ortszeit Europe/Berlin im Dezember (UTC+1) */
const at = (d, hh, mm = 0) => Date.UTC(2026, 11, d, hh - 1, mm);
const MON = 7, SAT = 12, SUN = 13, MON2 = 14, HEILIGABEND = 24;

/** Spiel im Echtzeitkalender mit stellbarer Uhr (Welt im Turbo erzeugt, dann umgestellt) */
function setup(t0 = at(MON, 12), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pred-'))) {
  const clock = { t: t0 };
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  settings.game.timeMode = 'realtime';
  return { g, clock, dir };
}
const realtime = async (fn) => { try { return await fn(); } finally { settings.game.timeMode = 'turbo'; } };
const stock = (g, i = 0) => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted)[i];

test('Kalender: richtige Ausgabe je Wochentag, Feiertag und Handelstag; Zeiten, Schalter, nicht nachholen', () => {
  const cfg = { ...settings.game, timeMode: 'realtime', timezone: 'Europe/Berlin', openTime: '09:00', preOpenTime: '08:00' };
  assert.equal(paperSlot(cfg, at(SAT, 9, 59)), null, 'vor 10 Uhr noch nichts');
  assert.deepEqual(paperSlot(cfg, at(SAT, 10, 5)), { kind: 'wochenende', date: '2026-12-12', at: at(SAT, 10) });
  assert.equal(paperSlot(cfg, at(SAT, 10) + LATE_MS + 60_000), null, 'mehr als ein paar Stunden überfällig: entfällt');
  assert.equal(paperSlot(cfg, at(SUN, 12))?.kind ?? null, null, 'Sonntag erst am Abend');
  assert.equal(paperSlot(cfg, at(SUN, 18, 1)).kind, 'sonntag');
  assert.equal(paperSlot(cfg, at(HEILIGABEND, 10, 1)).kind, 'feiertag', 'Heiligabend (Donnerstag) ist börsenfrei');
  assert.equal(paperSlot(cfg, at(25, 10, 1)).kind, 'feiertag');
  assert.equal(paperSlot(cfg, at(26, 10, 1)).kind, 'wochenende', 'Feiertag am Samstag: Wochenendausgabe');
  assert.equal(holidayName('2026-12-24'), 'Heiligabend');
  assert.equal(holidayName('2026-04-03'), 'Karfreitag');
  assert.equal(holidayName('2026-04-06'), 'Ostermontag');
  assert.equal(holidayName('2026-12-14'), null);
  // Morgenausgabe: 30 Minuten vor der Eröffnung, nur bis zur Eröffnung
  assert.equal(paperSlot(cfg, at(MON2, 8, 29)), null);
  assert.deepEqual(paperSlot(cfg, at(MON2, 8, 31)), { kind: 'morgen', date: '2026-12-14', at: at(MON2, 8, 30) });
  assert.equal(paperSlot(cfg, at(MON2, 9, 1)), null, 'nach der Eröffnung keine Morgenausgabe mehr');
  assert.equal(paperSlot({ ...cfg, pressPaperMorgenMin: 120 }, at(MON2, 8, 1)).at, at(MON2, 8), 'frühestens zur Vorbörse');
  assert.equal(paperSlot(cfg, at(MON2, 13)), null, 'Handelstag tagsüber: nichts (Abendausgabe kommt zum Schluss)');
  // Schalter und Uhrzeiten der Spielleitung
  assert.equal(paperSlot({ ...cfg, pressPaperWochenendeAt: '07:30' }, at(SAT, 7, 45)).kind, 'wochenende');
  assert.equal(paperSlot({ ...cfg, pressPaperSonntag: false }, at(SUN, 18, 5)), null);
  assert.equal(paperSlot({ ...cfg, pressPaperMorgen: false }, at(MON2, 8, 40)), null);
  assert.equal(paperSlot({ ...cfg, pressPaper: false }, at(SAT, 10, 5)), null, 'Hauptschalter');
  assert.equal(paperSlot({ ...cfg, timeMode: 'turbo' }, at(SAT, 10, 5)), null, 'im Turbo nur die Abendausgabe');
});

test('Erscheinen: genau einmal je Art und Tag, auch nach Neustart; Morgenausgabe erst in der Vorbörse', async () => {
  const { g, clock, dir } = setup(at(SAT, 10, 5));
  await realtime(async () => {
    const x = g.press.tick(clock.t);
    assert.ok(x, 'Wochenendausgabe erschienen');
    assert.equal(x.kind, 'wochenende');
    assert.equal(x.edition, 'Wochenendausgabe');
    assert.equal(x.date, '2026-12-12');
    assert.equal(x.id, `${g.season.n}-wochenende-2026-12-12`);
    assert.equal(g.press.tick(clock.t), null, 'gleiche Minute');
    clock.t += 5 * 60_000;
    assert.equal(g.press.tick(clock.t), null, 'gleicher Tag: nicht noch einmal');
    assert.equal(g.press.issues.filter((i) => i.kind === 'wochenende').length, 1);
    await g.press.ready;
    g.flush(true);
    const g2 = new Game({ store: new Store(dir), now: () => clock.t });
    clock.t += 60_000;
    assert.equal(g2.press.tick(clock.t), null, 'nach Neustart nicht doppelt');
    assert.equal(g2.press.sched.wochenende, '2026-12-12');
    clock.t = at(SUN, 18, 2);
    assert.equal(g2.press.tick(clock.t)?.kind, 'sonntag');
    // Server war am Sonntagabend aus und kommt erst Mitternacht wieder: nichts nachholen
    const { g: g3, clock: c3 } = setup(at(SUN, 23, 30));
    assert.equal(g3.press.tick(c3.t), null);
    // Morgenausgabe: Handelstag muss begonnen haben
    const { g: g4, clock: c4 } = setup(at(MON2, 8, 35));
    g4.market.phase = 'closed';
    assert.equal(g4.press.tick(c4.t), null, 'noch keine Vorbörse');
    g4.market.phase = 'preopen';
    c4.t += 60_000;
    const m = g4.press.tick(c4.t);
    assert.equal(m?.kind, 'morgen');
    assert.equal(m.agenda.title, 'Termine heute');
    assert.ok(m.night.text.length > 20);
    // Abschalten der Abendausgabe lässt die anderen Arten unberührt
    settings.game.pressPaperAbend = false;
    try { assert.equal(g4.press.onClose(), null); } finally { settings.game.pressPaperAbend = true; }
  });
});

test('Abo je Art: Vorgaben, Prüfung, Hinweis nur bei abonnierter Ausgabe', async () => {
  const d = defaultPrefs();
  assert.deepEqual(d.paper, { abend: true, wochenende: true, sonntag: true, feiertag: true, morgen: false, firmen: true });
  const n = normPrefs({ paper: { morgen: true, wochenende: false, abend: 'ja', fremd: true } });
  assert.deepEqual(n.paper, { abend: true, wochenende: false, sonntag: true, feiertag: true, morgen: true, firmen: true });
  assert.equal(paperSub(null, 'morgen'), false);
  assert.equal(paperSub(null, 'vorab'), true, 'Vorabausgabe zählt zur Abendausgabe');
  const pr = normPrefs({ c: { paper: { toast: true, inbox: true } }, paper: { wochenende: false } });
  assert.equal(route(pr, 'paper', { paper: 'wochenende' }).inbox, false);
  assert.equal(route(pr, 'paper', { paper: 'sonntag' }).inbox, true);
  assert.equal(route(pr, 'paper').inbox, true, 'ohne Art wie bisher');

  const { g, clock } = setup(at(SAT, 10, 5));
  const a = (await g.register({ name: 'Abonnentin', password: 'geheim123' })).player;
  const b = (await g.register({ name: 'Abbesteller', password: 'geheim123' })).player;
  for (const p of [a, b]) { p.inbox = []; p.notifyPrefs = { c: { paper: { toast: true, inbox: true, push: false, eink: false } } }; }
  b.notifyPrefs.paper = { wochenende: false };
  assert.equal(routeFor(g, b, { kind: 'paper', paperKind: 'wochenende' }).inbox, false);
  await realtime(async () => {
    const x = g.press.tick(clock.t);
    assert.equal(x.kind, 'wochenende');
    assert.equal(a.inbox.filter((i) => i.kind === 'paper').length, 1, 'abonniert: Hinweis im Posteingang');
    assert.match(a.inbox[0].title, /Wochenendausgabe/);
    assert.equal(b.inbox.filter((i) => i.kind === 'paper').length, 0, 'nicht abonniert: kein Hinweis');
    // im Archiv für alle lesbar
    assert.equal(g.press.issue(x.id).issue.id, x.id);
  });
});

test('Abo je Art: E-Mail nur an Abonnenten der Ausgabe (Morgenausgabe ab Werk aus)', async () => {
  const issue = { id: '1-morgen-2026-12-14', nr: 9, day: 5, kind: 'morgen', edition: 'Morgenausgabe', index: { value: 8000, change: 0.4 },
    lead: { title: 'Vorbörse: WIBO-10 indiziert +0,40 %', text: 'Die Indikation steigt.' }, night: { title: 'Meldungen der Nacht', text: 'Ruhig.' },
    briefs: [{ title: 'Helion gewinnt Auftrag' }], agenda: { title: 'Termine heute', items: [{ when: 'Mo., 14.12.', title: 'Zinsentscheid der Zentralbank' }] } };
  const players = [
    { id: 1, name: 'Anna', email: 'a@x.test', notify: { paper: true } },                                            // Vorgabe: Morgen aus
    { id: 2, name: 'Bert', email: 'b@x.test', notify: { paper: true }, notifyPrefs: { paper: { morgen: true } } },
    { id: 3, name: 'Cem', email: 'c@x.test', notify: { paper: false }, notifyPrefs: { paper: { morgen: true } } },  // E-Mail aus
  ];
  const g = { players: new Map(players.map((p) => [p.id, p])), press: { issues: [issue] }, markDirty() {} };
  const sent = [];
  const n = await mailPaper(g, issue, null, { waitMs: 0, enabled: () => true, send: async (to, subj) => { sent.push({ to, subj }); return true; } });
  assert.equal(n, 1);
  assert.equal(sent[0].to, 'b@x.test');
  assert.match(sent[0].subj, /Nr\. 9 \(Morgenausgabe\)/);
  const wk = { ...issue, id: 'w', kind: 'wochenende', edition: 'Wochenendausgabe' };
  g.press.issues.unshift(wk);
  sent.length = 0;
  assert.equal(await mailPaper(g, wk, null, { waitMs: 0, enabled: () => true, send: async (to) => { sent.push(to); return true; } }), 2, 'Wochenende: Vorgabe an');
  const { html, text } = renderMail({ subject: 's', ...paperMailContent(issue, players[1]) });
  assert.match(text, /Morgenausgabe/);
  assert.match(html, /Zinsentscheid der Zentralbank/);
});

test('Übernahme alter Archive: Art, Kalendertag und Bezeichnung ergänzt, weiter lesbar und fortgezählt', () => {
  const { g } = setup();
  try {
    const ts = at(MON, 17, 40);
    const old = { id: '1-5', nr: 3, day: 5, season: 1, ts, name: 'Die Schlussglocke', by: 'vorlage', index: { value: 9000, change: 1 }, breadth: { up: 1, down: 0, flat: 0 },
      lead: { kicker: 'Markt', title: 'WIBO-10 legt zu', text: 'Text.', by: 'vorlage' }, market: { title: 'Marktbericht', text: 'Text.', by: 'vorlage' },
      movers: { up: [], down: [] }, sectors: [], briefs: [], politics: { title: 'Aus dem Parlament', text: 'Ruhig.', by: 'vorlage' }, comment: { title: 'K', text: 'T', by: 'vorlage' } };
    const sun = { ...old, id: '1-sonntag-2026-12-06', nr: 2, kind: 'sonntag', date: '2026-12-06', ts: ts - 2 * 86_400_000 };
    const pr = new Press(g, { nr: 3, issues: [old, sun] });
    const x = pr.issues[0];
    assert.equal(x.kind, 'abend');
    assert.equal(x.date, '2026-12-07');
    assert.equal(x.edition, 'Abendausgabe');
    assert.equal(pr.sched.sonntag, '2026-12-06', 'Erscheinen nach Kalender aus dem Archiv übernommen');
    const v = pr.issue('1-5');
    assert.equal(v.issue.lead.title, 'WIBO-10 legt zu');
    assert.deepEqual(v.archive.map((a) => [a.id, a.kind, a.edition]), [['1-5', 'abend', 'Abendausgabe'], ['1-sonntag-2026-12-06', 'sonntag', 'Sonntagsausgabe']]);
    g.press = pr;
    g.day = 6;
    assert.equal(pr.onClose().nr, 4, 'Nummern laufen weiter');
  } finally { settings.game.timeMode = 'turbo'; }
});

test('Rubriken der Wochenend- und Sonntagsausgabe aus Spieldaten; Feiertagsausgabe', async () => {
  const { g, clock } = setup(at(MON, 17, 40));
  for (const p of [...g.players.values()]) p.trades = 0;   // nur die beiden in der Wertung
  for (const [name, f] of [['Aurelia', 1.12], ['Bruno', 1.03]]) {
    const p = (await g.register({ name, password: 'geheim123' })).player;
    Object.assign(p, { trades: 10, cash: g.cfg.startCash * f, dayStartEquity: g.cfg.startCash, weekStartEquity: g.cfg.startCash });
  }
  g.bat.list.push({ id: 'bt-test', status: 'done', endedAt: at(SAT - 1, 20), winner: 'Aurelia', aName: 'Aurelia', bName: 'Bruno', a: 'x', b: 'y' });
  await realtime(async () => {
    const s = stock(g, 0), s2 = stock(g, 1);
    g.press.onClose();   // erster Schluss der Woche: Wochenbasis
    assert.equal(g.press.wk.key, '2026-12-07');
    assert.equal(g.press.wk.px[s.symbol], Math.round(s.prevClose * 1e4) / 1e4);
    clock.t = at(SAT - 1, 17, 40);
    g.press.onClose();
    assert.equal(g.press.wk.days, 2);
    s.last = g.press.wk.px[s.symbol] * 1.25; s.ah = null;   // +25 % in der Woche
    s2.last = g.press.wk.px[s2.symbol] * 0.8; s2.ah = null;   // −20 %
    g.market.lastCloseAt = clock.t;
    clock.t = at(SAT, 2);
    g.addNews({ id: `earn-wk-${s.symbol}`, title: `${s.name}: Gewinn je Aktie über den Erwartungen`, source: 'Unternehmensmeldung', real: false, sentiment: 0.5, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: clock.t }, false);
    clock.t = at(SAT, 10, 1);
    const w = g.press.tick(clock.t);
    assert.equal(w.kind, 'wochenende');
    assert.equal(w.lead.kicker, 'Wochenrückblick');
    assert.match(w.week.text, /umfasst 2 Handelstage/);
    assert.equal(w.week.title, 'Die Woche an der Börse');
    assert.deepEqual(w.indices.map((i) => i.id), ['WIBO10', 'WIBOMID', 'WIBOSMALL', 'WIBOALL'].filter((id) => w.indices.some((i) => i.id === id)));
    assert.ok(w.indices.length >= 2);
    assert.equal(w.movers.up[0].symbol, s.symbol);
    assert.equal(w.movers.up[0].change, 25);
    assert.equal(w.movers.down[0].symbol, s2.symbol);
    assert.equal(w.movers.down[0].change, -20);
    assert.ok(w.sectorList.length > 1);
    assert.ok(w.briefs.some((b) => b.symbol === s.symbol), 'Meldungen seit Freitagsschluss');
    assert.equal(w.politics.title, 'Politik der Woche');
    // Wortlaut aus dem Offline-Bestand (pressPaper.parkett, Woche): Wochensieger mit Prozent, Spitze, entschiedenes Battle
    assert.match(w.players.text, /Aurelia/);
    assert.match(w.players.text, /\+12,00/);
    assert.match(w.players.text, /Gesamtwertung/);
    assert.match(w.players.text, /Battle|Duell/);
    assert.equal(w.agenda.title, 'Die kommende Woche');
    assert.ok(Array.isArray(w.agenda.items));
    assert.ok(w.comment.text.length > 40);
    assert.equal(w.claim, EDITIONS.wochenende.claim);
    // Sonntag: Termine, Erwartung für Montag (Indikation, Rohstoffe, WiboCoin), Hintergrund
    clock.t = at(SUN, 18, 3);
    const so = g.press.tick(clock.t);
    assert.equal(so.kind, 'sonntag');
    assert.equal(so.agenda.title, 'Termine der Woche');
    assert.ok(so.agenda.items.length >= 1, 'Kalender kennt Termine (Konjunkturdaten, Zentralbank …)');
    assert.ok(so.agenda.items.every((i) => i.when && i.title));
    assert.match(so.monday.text, /WIBO-10/);
    assert.ok(so.assets.some((a) => a.kind === 'crypto'), 'WiboCoin');
    assert.ok(so.assets.some((a) => a.kind === 'commodity'), 'Rohstoffe');
    assert.ok(['Firmenporträt', 'Branchenblick', 'Im Gespräch'].includes(so.feature.kicker));
    assert.ok(so.feature.text.length > 30);
    // Archiv: mehrere Arten nebeneinander, neueste zuerst
    const kinds = g.press.archive().map((a) => a.kind);
    assert.deepEqual(kinds.slice(0, 3), ['sonntag', 'wochenende', 'abend']);
    // Feiertag (Heiligabend, Donnerstag): Rückblick, nächster Handelstag Montag 28.12.
    clock.t = at(HEILIGABEND, 10, 2);
    const f = g.press.tick(clock.t);
    assert.equal(f.kind, 'feiertag');
    assert.equal(f.holiday, 'Heiligabend');
    assert.match(f.lead.title, /Heiligabend/);
    assert.match(f.review.text, /WIBO-10/);
    assert.match(f.next.text, /28\.12\./);
  });
});

test('Ausgaben nach Kalender mit Modell: Texte ersetzt, Zahlen nur aus den Daten, Vorlage bleibt bei erfundener Zahl', async () => {
  const { g, clock } = setup(at(SAT, 10, 2));
  const calls = [];
  g.llm.setBackend({ stats: {}, chat: async (msgs) => {
    calls.push(msgs);
    const d = JSON.parse(String(msgs.at(-1).content).split('Daten: ')[1]);
    return { text: `Die Woche in Wiborien: Der WIBO-10 steht bei ${d.wibo10}. Anleger blicken auf eine bewegte Zeit zurück.` };
  } });
  await realtime(async () => {
    const w = g.press.tick(clock.t);
    await g.press.ready;
    const v = g.press.view().issue;
    assert.equal(v.id, w.id);
    assert.equal(v.by, 'ki');
    for (const k of ['lead', 'week', 'politics', 'comment']) { assert.equal(v[k].by, 'ki', k); assert.ok(v[k].tpl, `${k}: Vorlage gemerkt`); }
    assert.match(calls[0][0].content, /Wochenendausgabe/);
  });
  const { g: g2, clock: c2 } = setup(at(SUN, 18, 2));
  g2.llm.setBackend({ stats: {}, chat: async () => ({ text: 'Der WIBO-10 wird am Montag um 77 % steigen, sagen alle Beobachter in Wiborien.' }) });
  await realtime(async () => {
    g2.press.tick(c2.t);
    await g2.press.ready;
    const v = g2.press.view().issue;
    assert.equal(v.kind, 'sonntag');
    assert.equal(v.lead.by, 'vorlage');
    assert.equal(v.monday.by, 'vorlage');
  });
});
