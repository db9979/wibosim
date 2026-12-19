// Wochenzeitung „Firmen der Woche“ (firmweek.js, press.js; BALANCING.md Abschnitt 52): Erscheinungsfenster, Geschichten
// aus den Firmenereignissen, Fortsetzung über zwei Wochen, „Was wurde aus …?“, Abo-Schlüssel und Mail.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-fw-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { firmenSlot, FW_KIND, FW_MAX, FW_JOBS, FW_STORY_KEYS } = await import('./firmweek.js');
const { paperMailContent } = await import('./papermail.js');
const { PAPER_KINDS, paperSubKey, paperSub } = await import('../public/js/notifycore.js');
const { zonedTs } = await import('./calendar.js');

// kein Sprachmodell im Test (Zeitungstexte bleiben Vorlage)
Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, pressPaperLlm: false, pressNewsLlm: false });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.UTC(2026, 11, 8, 9, 0) };  // feste Zeit: mit Date.now() war die Geschichtenauswahl vom Zufall abhängig
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-fw-'))), now: () => clock.t, sendTo: () => {} });
  return { g, clock };
}
const step = (ctx, n) => { for (let i = 0; i < n; i++) { ctx.clock.t += 1000; ctx.g.tick(); } };
const npc = (g) => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.firm && !s.delisted && s.strat);

test('Erscheinungsfenster: sonntags ab 11:00 für 4 Stunden, nie im Turbo, abschaltbar', () => {
  const tz = 'Europe/Berlin';
  const cfg = { timezone: tz, pressPaper: true, pressPaperFirmen: true, pressPaperFirmenAt: '11:00' };
  const sun = zonedTs(2026, 12, 13, 11, 30, tz);   // Sonntag
  assert.deepEqual(firmenSlot(cfg, sun, false), { kind: 'firmen', date: '2026-12-13', at: zonedTs(2026, 12, 13, 11, 0, tz) });
  assert.equal(firmenSlot(cfg, zonedTs(2026, 12, 13, 10, 59, tz), false), null, 'vor 11 Uhr');
  assert.equal(firmenSlot(cfg, zonedTs(2026, 12, 13, 15, 1, tz), false), null, 'mehr als 4 Stunden überfällig');
  assert.equal(firmenSlot(cfg, zonedTs(2026, 12, 14, 11, 30, tz), false), null, 'Montag');
  assert.equal(firmenSlot(cfg, sun, true), null, 'Turbo');
  assert.equal(firmenSlot({ ...cfg, pressPaperFirmen: false }, sun, false), null);
  assert.equal(firmenSlot({ ...cfg, pressPaper: false }, sun, false), null);
  assert.ok(firmenSlot({ ...cfg, pressPaperFirmenAt: '09:15' }, zonedTs(2026, 12, 13, 9, 20, tz), false));
});

test('Abo und Modellaufgaben: eigene Zeitungsart, ab Werk abonniert; Aufmacher, sechs Geschichten, Kommentar', () => {
  assert.equal(FW_KIND, 'firmen');
  const k = PAPER_KINDS.find((x) => x.k === 'firmen');
  assert.ok(k && k.def === true && /Firmen der Woche/.test(k.label));
  assert.equal(paperSubKey('firmen'), 'firmen');
  assert.equal(paperSub({}, 'firmen'), true);
  assert.equal(paperSub({ paper: { firmen: false } }, 'firmen'), false);
  assert.deepEqual(Object.keys(FW_JOBS), ['lead', ...FW_STORY_KEYS, 'comment']);
  assert.equal(FW_STORY_KEYS.length, FW_MAX);
});

test('Ausgabe: Geschichten aus den Ereignissen, Fortsetzung in der Folgewoche, „Was wurde aus …?“, Mail', () => {
  const ctx = setup();
  const { g, clock } = ctx;
  step(ctx, 300);
  const [a, b] = npc(g);
  for (const s of [a, b]) { s.strat.since = g.day - 1000; s.strat.ceo.since = g.day - 1000; }
  assert.ok(g.npcStrat.ceoChange(a, 'Test', { force: true }) !== false);
  g.npcStrat.change(b, 'umbau', 'Test', { force: true });
  // nur die beiden Testfirmen im Vorstands- und Strategie-Protokoll: sonst verdrängen zufällige Ereignisse anderer Firmen
  // aus den 300 Takten die Geschichte von a aus den sechs Plätzen (Test wackelte)
  g.npcStrat.log = g.npcStrat.log.filter((e) => e.sym === a.symbol || e.sym === b.symbol);
  // ebenso die übrigen Quellen (Aktivisten, Prognosen, Produkte, Übernahmen, Umbauten anderer Firmen): je nach Datum
  // der Testmaschine fielen sie in die Woche und verdrängten a (wackelte in CI)
  const clear = (arr) => { if (Array.isArray(arr)) arr.splice(0); };
  for (const arr of [g.npcAct?.list, g.npcAct?.done, g.npcGuide?.log, g.npcProd?.state?.history, g.merger?.deals, g.merger?.state?.history, g.corp?.offers]) clear(arr);
  for (const s of g.stocks.values()) if (s !== a && s !== b && s.strat?.ub) s.strat.ub = null;
  const i1 = g.press.publish({ kind: 'firmen' });
  assert.equal(i1.kind, 'firmen');
  assert.equal(i1.edition, 'Firmen der Woche');
  assert.ok(i1.storyKeys.length >= 1 && i1.storyKeys.length <= FW_MAX);
  const stories = i1.storyKeys.map((k) => i1[k]);
  assert.equal(new Set(stories.map((s) => s.symbol)).size, stories.length, 'je Firma eine Geschichte');
  const sa = stories.find((s) => s.symbol === a.symbol);
  assert.ok(sa, 'Vorstandswechsel ist eine Geschichte');
  assert.equal(sa.cont, null, 'erste Woche: keine Fortsetzung');
  assert.ok(sa.title && sa.text && sa.by === 'vorlage');
  assert.ok(i1.lead?.title && i1.lead.by === 'vorlage');
  assert.ok(g.press.fw?.threads?.[a.symbol], 'Faden gemerkt');
  // Mail: Geschichten stehen drin
  const mail = JSON.stringify(paperMailContent(i1));
  assert.ok(mail.includes(sa.title.slice(0, 30)), 'Geschichte in der Mail');
  assert.match(mail, /Firmen der Woche/);

  // eine Woche weiter: wieder ein Vorstandswechsel bei a → Fortsetzung; b ohne neues Ereignis → „Was wurde aus …?“
  step(ctx, 400);
  g.npcStrat.ceoChange(a, 'Test2', { force: true });
  const sbHad = stories.some((s) => s.symbol === b.symbol);
  const i2 = g.press.publish({ kind: 'firmen', now: clock.t + 8 * 86_400_000, date: '2099-01-01' });
  const st2 = i2.storyKeys.map((k) => i2[k]);
  const sa2 = st2.find((s) => s.symbol === a.symbol);
  assert.ok(sa2?.cont, 'Fortsetzung markiert');
  assert.equal(sa2.cont.weeks, 2);
  assert.equal(sa2.cont.prevTitle, sa.title);
  assert.match(sa2.text, /Letzte Woche|Vor einer Woche|In der Vorwoche|geht weiter|bleibt es spannend|Fortsetzung|Wieder|Erneut|Auch diese Woche/);
  assert.ok(i2.week.from > i1.week.to, 'zweite Ausgabe zeigt nur neue Handelstage');
  assert.equal(g.press.fw.to, i2.week.to);
  // höchstens vier Einträge: ist die Liste voll, kann b von anderen Geschichten der Vorwoche verdrängt sein
  if (sbHad && !st2.some((s) => s.symbol === b.symbol) && i2.follow.length < 4) assert.ok(i2.follow.some((f) => f.symbol === b.symbol), '„Was wurde aus …?“');
  assert.ok(i2.follow.length <= 4);
  // Speichern und Laden: Fäden überstehen den Neustart
  const snap = JSON.parse(JSON.stringify(g.press.snapshot()));
  assert.ok(snap.fw?.threads?.[a.symbol]);
});
