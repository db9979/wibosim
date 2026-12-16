// Analystenreaktion (analystreact.js), Lesehilfe „Zwischen den Zeilen“ (readaid.js) und Watchlist-Alarme
// (watchalerts.js): Einschätzung fest aus den Fakten ohne Kurswirkung und ohne inneren Wert, Meldung mit Verweis,
// Tagesgrenze, Prüfung des Modelltexts; Lesehilfe aus Stufe, Ton und Wortlaut; Alarme je Art und Beziehung zum Wert,
// Tagesgrenze mit Sammelmeldung, Modus „gesammelt“, Produkttermin am nächsten Handelstag, Speichern und Laden,
// Diagnose. docs/BALANCING.md §47.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.LLM_URL = '';
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-wa-'));
process.env.DATA_DIR = ROOT;
after(() => fs.rmSync(ROOT, { recursive: true, force: true }));

const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const AR = await import('./analystreact.js');
const { readAid } = await import('./readaid.js');
const { WatchAlerts } = await import('./watchalerts.js');
const { aidOn, normPrefs, defaultPrefs, watchWants, AID_MAX_LEVEL } = await import('../public/js/notifycore.js');
const { buildDiagnose } = await import('./diagnose.js');
await import('./diagsections.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;
const DEF = { npcPress: true, npcPressLlm: true, npcPressCooldownDays: 3, npcPressPmPerDay: 10, npcAnalystReact: true, npcAnalystLlm: true, npcAnalystPerDay: 8, watchAlerts: true, watchAlertsPerDay: 5 };

let n = 0;
async function world(names = []) {
  Object.assign(settings.game, DEF);
  const dir = fs.mkdtempSync(path.join(ROOT, `w${++n}-`));
  const store = new Store(dir);
  const g = new Game({ store, now: () => Date.now(), sendTo: () => {} });
  const ps = [];
  for (const name of names) { const p = (await g.register({ name, password: 'geheim123' })).player; p.inbox = []; ps.push(p); }
  return { g, store, ps };
}
const npcs = (g) => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && !s.firm && s.fund?.analysts?.ratings?.length);
const watchNotes = (p) => (p.inbox ?? []).filter((i) => i.kind === 'watch');

// ---------------------------------------------------------------- Analystenreaktion
test('Analystenreaktion: fest aus den Fakten, ohne inneren Wert, Einstufung nach Kurs und Lage', async () => {
  const { g } = await world();
  const s = npcs(g)[0];
  g.npcCred = null;   // ohne Glaubwürdigkeit (npcguide.js): reine Faktenwirkung
  const x = { kind: 'warning', facts: { expChangePct: -12 }, phase: null, day: 7 };
  const a = AR.assess(g, s, x);
  assert.ok(a, 'Reaktion');
  assert.deepEqual(AR.assess(g, s, x), a, 'gleiche Eingabe, gleiche Reaktion');
  const h = s.fund.analysts.ratings.find((r) => r.firm === a.house);
  assert.equal(a.prevTarget, Math.round(h.target * 100) / 100);
  assert.ok(Math.abs(a.chgPct - -7.2) < 0.15, `−12 % Erwartung → etwa −7,2 % Kursziel (${a.chgPct})`);
  const fv = s.fv;
  s.fv = fv * 3;   // der innere Wert spielt keine Rolle
  assert.deepEqual(AR.assess(g, s, x), a);
  s.fv = fv;
  const view = a.target / s.last - 1;
  assert.equal(a.rating, view > 0.1 ? 'Kaufen' : view < -0.05 ? 'Verkaufen' : 'Halten');
  // Krise: schlechte Nachricht wiegt schwerer, Kaufen braucht mehr Abstand
  const k = AR.assess(g, s, { ...x, phase: 'krise' });
  assert.ok(k.chgPct < a.chgPct, 'Krise verstärkt');
  // Glaubwürdigkeit über ein optionales Modul
  g.npcCred = () => 0;
  const c = AR.assess(g, s, x);
  assert.ok(c.chgPct < a.chgPct && c.cred === 0, 'wenig Vertrauen verstärkt schlechte Nachrichten');
  assert.match(AR.arTemplate(c, s.name), /traut das Haus/);
  delete g.npcCred;
  // ohne Zahl: Belastung gegen Börsenwert bzw. feste Tendenz; nicht für leichte Arten oder Abwicklung
  assert.ok(AR.assess(g, s, { kind: 'recall', facts: {}, day: 7 }).chgPct < 0);
  assert.ok(AR.assess(g, s, { kind: 'umbau_ok', facts: {}, day: 7 }).chgPct > 0);
  assert.equal(AR.assess(g, s, { kind: 'product_announce', facts: {}, day: 7 }), null);
  assert.equal(AR.assess(g, s, { kind: 'default', facts: { liquidated: true }, day: 7 }), null);
  // Übernahmeangebot an das Ziel: der gebotene Preis ist die Untergrenze, kein „Kaufen“
  const o = AR.assess(g, s, { kind: 'takeover_offer', facts: { role: 'target', price: s.last * 1.5 }, day: 7 });
  assert.ok(o.target >= Math.round(s.last * 1.5 * 100) / 100 - 0.01 && o.rating !== 'Kaufen');
  // Vorlage besteht die eigene Prüfung
  for (const r of [a, k, c, o]) {
    const t = AR.arTemplate(r, s.name, 'x');
    const req = AR.arRequest(g, s, r, t);
    assert.equal(AR.arIssue(t, req.chk), null, t);
  }
});

test('Analystenreaktion an der Mitteilung: Meldung ohne Kurswirkung, Konsens unverändert, Grenzen je Firma und Tag', async () => {
  const { g } = await world();
  const [s, s2] = npcs(g);
  const before = { last: s.last, fv: s.fv, an: JSON.stringify(s.fund.analysts) };
  const newsN = g.news.length;
  const r = g.firmPress.release(s, { kind: 'warning', level: 'adhoc', facts: { expChangePct: -12, eps: 1.05, oldEps: 1.19 } });
  assert.ok(r.analyst, 'Reaktion an der Mitteilung');
  assert.match(r.analyst.text, new RegExp(r.analyst.rating));
  assert.ok(r.aid?.items?.length >= 2, 'Lesehilfe mitgeliefert');
  const nw = g.news.find((x) => x.id === `ar-${r.id}`);
  assert.ok(nw && nw.sentiment === 0 && nw.fp === r.id && nw.press?.text === r.analyst.text, 'Meldung mit Verweis und Text');
  assert.match(nw.title, /Kursziel/);
  assert.equal(g.news.length, newsN + 1);
  assert.equal(s.last, before.last); assert.equal(s.fv, before.fv);
  assert.equal(JSON.stringify(s.fund.analysts), before.an, 'Analystenkonsens unverändert');
  // zweite Mitteilung derselben Firma am selben Tag: keine zweite Reaktion
  const r2 = g.firmPress.release(s, { kind: 'recall', level: 'adhoc', facts: { product: 'Nova X', costMio: 30 } });
  assert.equal(r2.analyst, undefined);
  // leichte Art: keine Reaktion
  assert.equal(g.firmPress.release(s2, { kind: 'product_announce', level: 'adhoc', facts: { product: 'Nova Y' } }).analyst, undefined);
  // Tagesgrenze
  settings.game.npcAnalystPerDay = 1;
  assert.equal(g.firmPress.release(s2, { kind: 'warning', level: 'adhoc', facts: { expChangePct: -5 } }).analyst, undefined);
  settings.game.npcAnalystPerDay = 8;
  // Schalter
  settings.game.npcAnalystReact = false;
  assert.equal(g.firmPress.release(npcs(g)[2], { kind: 'warning', level: 'adhoc', facts: { expChangePct: -5 } }).analyst, undefined);
  settings.game.npcAnalystReact = true;
  // Speichern und Laden: Reaktion bleibt an der Mitteilung
  const { FirmPress } = await import('./firmpress.js');
  const fp2 = new FirmPress(g, JSON.parse(JSON.stringify(g.firmPress.snapshot())));
  assert.equal(fp2.item(r.id).analyst.house, r.analyst.house);
  assert.equal(g.firmPress.diagView().analysten.imArchiv, 1);
});

test('Analystenreaktion: Sprachmodell glättet, fremde Zahlen und fremde Einstufungen bleiben draußen', async () => {
  const { g } = await world();
  const s = npcs(g)[0];
  let reply = null;
  g.llm.setBackend({ stats: {}, chat: async (messages) => { const sys = messages[0].content; if (!sys.includes('Analysehauses')) return null; return { text: reply(messages.at(-1).content) }; } });
  const data = (u) => JSON.parse(u.slice(u.indexOf('Daten: ') + 7));
  reply = (u) => { const d = data(u); return `${d.analysehaus} nimmt das Kursziel für ${d.firma} auf ${d.kursziel_neu} zurück. Die Einstufung lautet „${d.einstufung_neu}“, das Kursziel liegt ${d.abstand_zum_kurs} zum Kurs.`; };
  const r = g.firmPress.release(s, { kind: 'warning', level: 'adhoc', facts: { expChangePct: -12 } });
  await g.firmPress.arReady;
  const it = g.firmPress.item(r.id);
  assert.equal(it.analyst.by, 'ki', 'gültiger Text ersetzt die Vorlage');
  assert.equal(g.news.find((x) => x.id === `ar-${r.id}`).press.by, 'ki');
  // fremde Zahl
  const s2 = npcs(g)[1];
  // die fremde Zahl darf in den Daten nicht vorkommen (sonst wäre sie gedeckt und der Text gültig)
  // Die Zahlenprüfung vergleicht nur Ziffern („4,13“ deckt 413), daher ohne Punkt und Komma suchen
  const foreign = (u) => { const flat = u.replace(/[.,]/g, ''); for (let x = 413; ; x += 7) if (!flat.includes(String(x))) return x; };
  reply = (u) => { const d = data(u); return `${d.analysehaus} senkt das Kursziel für ${d.firma} auf ${d.kursziel_neu}, erwartet aber ${foreign(u)} % mehr Umsatz. Einstufung „${d.einstufung_neu}“.`; };
  const r2 = g.firmPress.release(s2, { kind: 'warning', level: 'adhoc', facts: { expChangePct: -12 } });
  await g.firmPress.arReady;
  assert.equal(g.firmPress.item(r2.id).analyst.by, 'vorlage');
  const chk = { data: '{"a":"50,00 €"}', name: s.name, house: 'Nordbank Research', rating: 'Halten', prevRating: 'Halten', target: 50 };
  assert.match(AR.arIssue(`Nordbank Research: „Halten“ für ${s.name}, Kursziel 50,00 €, früher „Kaufen“ bei Siemens.`, chk), /verbotenes Wort|fremde Einstufung/);
  assert.match(AR.arIssue(`Nordbank Research sieht ${s.name} bei 50,00 € fair.`, chk), /Einstufung fehlt/);
});

// ---------------------------------------------------------------- Lesehilfe
test('Lesehilfe: Stufe, Ton und beschönigende Wendungen; sichtbar für Einsteiger oder nach Wahl', () => {
  const eu = readAid({ lvl: 'pm', kind: 'warning', tone: 'euphemistisch', title: 'Nordwerk passt die Prognose an', paras: ['… weiter zu fokussieren und auf eine tragfähige Grundlage zu stellen.'] });
  assert.match(eu.items[0], /^Pressemitteilung/);
  assert.ok(eu.items.some((t) => /Niedergang oder in der Krise/.test(t)), 'Ton erklärt');
  assert.ok(eu.items.some((t) => /senkt ihre Prognose/.test(t)), 'Wendung übersetzt');
  assert.ok(eu.items.some((t) => /^Gewinnwarnung/.test(t)), 'Art erklärt');
  assert.ok(eu.items.length <= 5);
  const ad = readAid({ level: 'adhoc', kind: 'other', tone: 'nuechtern', title: 'X: Mitteilung', paras: ['X informiert.'] });
  assert.deepEqual(ad.items.length, 1);
  assert.match(ad.items[0], /^Ad-hoc-Mitteilung/);
  assert.deepEqual(readAid({ lvl: 'pm', kind: 'ceo', tone: 'zuversichtlich', title: 't', paras: [] }), readAid({ lvl: 'pm', kind: 'ceo', tone: 'zuversichtlich', title: 't', paras: [] }));
  // Sichtbarkeit
  const d = defaultPrefs();
  assert.equal(d.aid, 'auto');
  assert.equal(aidOn(d, 1), true);
  assert.equal(aidOn(d, AID_MAX_LEVEL + 1), false);
  assert.equal(aidOn(d, 9, true), true, 'Einsteiger-Modus');
  assert.equal(aidOn(normPrefs({ aid: 'on' }), 9), true);
  assert.equal(aidOn(normPrefs({ aid: 'off' }), 1), false);
  assert.equal(normPrefs({ aid: 'quatsch' }).aid, 'auto');
});

// ---------------------------------------------------------------- Watchlist-Alarme
test('Watchlist-Alarme: Vorgaben, Prüfung der Eingaben, Wahl je Art und Wert', () => {
  const d = defaultPrefs();
  assert.equal(d.c.watch.inbox, true); assert.equal(d.c.watch.push, false);
  assert.equal(d.watch.held && d.watch.list && d.watch.mode === 'live', true);
  assert.equal(Object.values(d.watch.k).every(Boolean), true);
  const p = normPrefs({ watch: { held: false, mode: 'daily', k: { press: false, bogus: true }, list: 'ja' } });
  assert.deepEqual([p.watch.held, p.watch.list, p.watch.mode, p.watch.k.press, 'bogus' in p.watch.k], [false, true, 'daily', false, false]);
  assert.equal(watchWants(p, 'ceo', { held: true }), false);
  assert.equal(watchWants(p, 'ceo', { list: true }), true);
  assert.equal(watchWants(p, 'press', { list: true }), false);
});

test('Watchlist-Alarme: Mitteilung, Depot und Watchlist, Firmenmeldung nicht doppelt, Tagesgrenze und Sammelmeldung', async () => {
  const { g, ps: [wa, ho, no] } = await world(['Wachter', 'Halter', 'Niemand']);
  const [s, s2] = npcs(g);
  wa.watch = [s.symbol, s2.symbol];
  ho.positions = { ...(ho.positions ?? {}), [s.symbol]: { qty: 10, avg: s.last } };
  g.watchAlerts.newDay();
  g.firmPress.release(s, { kind: 'warning', level: 'adhoc', facts: { expChangePct: -12 } });
  const w1 = watchNotes(wa), h1 = watchNotes(ho);
  assert.equal(w1.length, 1); assert.equal(h1.length, 1); assert.equal(watchNotes(no).length, 0);
  assert.match(w1[0].title, /^Ad-hoc-Mitteilung: /);
  assert.match(w1[0].text, /auf deiner Watchlist/); assert.match(h1[0].text, /in deinem Depot/);
  assert.match(w1[0].text, /Analysten: .+ – „(Kaufen|Halten|Verkaufen)“/);
  assert.equal(w1[0].action.symbol, s.symbol);
  // gleiche Mitteilung noch einmal (Doppelmeldung liefert die vorhandene): kein zweiter Alarm
  g.firmPress.release(s, { kind: 'warning', level: 'adhoc', facts: { expChangePct: -12 } });
  assert.equal(watchNotes(wa).length, 1);
  // Vorstandswechsel einer NPC-Firma mit Strategie: Halter bekommen ihn schon als Firmenmeldung
  s.strat ??= { kind: 'wachstum' };
  g.watchAlerts.signal(s.symbol, 'ceo', { title: `${s.name}: neuer Vorstand` });
  assert.equal(watchNotes(ho).length, 1, 'Halter ohne Watchlist: nicht doppelt');
  assert.equal(watchNotes(wa).length, 2, 'Watchlist: ja');
  // abgewählte Art
  wa.notifyPrefs = normPrefs({ watch: { k: { phase: false } } });
  const wn = watchNotes(wa).length;
  assert.equal(g.watchAlerts.signal(s.symbol, 'phase', { title: 'Phase' }), 1, 'nur der Halter');
  assert.equal(watchNotes(wa).length, wn);
  // Tagesgrenze: 5 einzeln, der Rest gesammelt zum Handelsschluss
  for (let i = 0; i < 6; i++) g.watchAlerts.signal(s2.symbol, 'guidance', { title: `Ausblick ${i}`, key: `g${i}` });
  assert.equal(watchNotes(wa).length, 5);
  wa.email = 'w@x.test'; wa.notify.watch = true;
  const mails = g.watchAlerts.stats.mails;
  assert.equal(g.watchAlerts.onClose(), 1, 'eine Sammelmeldung');
  const dg = watchNotes(wa)[0];
  assert.match(dg.title, /3 weitere Ereignisse heute/);
  assert.match(dg.text, new RegExp(`${s2.symbol}: Ausblick 5`));
  assert.equal(g.watchAlerts.stats.mails, mails + 1, 'E-Mail-Zusammenfassung');
  assert.equal(g.watchAlerts.onClose(), 0, 'nur einmal');
  // Schalter
  settings.game.watchAlerts = false;
  assert.equal(g.watchAlerts.signal(s.symbol, 'press', { title: 'aus' }), 0);
  settings.game.watchAlerts = true;
});

test('Watchlist-Alarme: nur gesammelt, Produkttermin am nächsten Handelstag, Aktivisten-Modul, Speichern und Laden, Diagnose', async () => {
  const { g, store, ps: [wa] } = await world(['Sammler']);
  const s = npcs(g)[0];
  wa.watch = [s.symbol];
  wa.notifyPrefs = normPrefs({ watch: { mode: 'daily' } });
  g.watchAlerts.newDay();
  g.npcProd.state.pending.push({ symbol: s.symbol, kind: 'launch', name: 'Kestrel 3', day: g.day + 1, p: 0.7, up: 0.03, down: 0.07 });
  const d0 = g.day;
  g.npcActivist = { list: () => [{ symbol: s.symbol, day: d0, investor: 'Falkenstein Capital', stakePct: 3.2 }] };
  g.watchAlerts.newDay();
  g.watchAlerts.newDay();   // derselbe Tag: nichts doppelt
  assert.equal(watchNotes(wa).length, 0, 'nur gesammelt: keine Einzelhinweise');
  const st = g.watchAlerts.per.get(wa.id);
  assert.deepEqual(st.list.map((x) => x.kind).sort(), ['activist', 'product']);
  assert.match(st.list.find((x) => x.kind === 'product').title, /Kestrel 3.*nächsten Handelstag/);
  // Speichern und Laden
  const w2 = new WatchAlerts(g, JSON.parse(JSON.stringify(g.watchAlerts.snapshot())));
  assert.equal(w2.per.get(wa.id).keys.length, 2);
  assert.equal(w2.seenAct.length, 1);
  assert.equal(w2.signal(s.symbol, 'activist', { title: 'x', key: st.keys.find((k) => k.startsWith('activist')) }), 0, 'Schlüssel überstehen den Neustart');
  assert.equal(g.watchAlerts.onClose(), 1);
  assert.match(watchNotes(wa)[0].title, /2 weitere Ereignisse/);
  // neuer Handelstag: Liste leer
  g.day++;
  g.watchAlerts.newDay();
  assert.equal(g.watchAlerts.per.size, 0, 'neuer Tag, nichts doppelt');
  delete g.npcActivist;
  const { data } = buildDiagnose({ g, ctx: { store }, settings });
  assert.ok(data.watchAlarme?.alarme?.an === true && 'analysten' in data.watchAlarme, 'Diagnoseabschnitt');
  assert.equal(data.watchAlarme.lesehilfe.auto, 1);
});
