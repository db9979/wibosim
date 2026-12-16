// Pressemitteilungen der Computerfirmen (firmpress.js): Vorlagen je Art und Stufe bestehen die eigene Prüfung, Ton nach
// Lage und Stil des Vorstands, Weg über das Sprachmodell (gültiger Text ersetzt die Vorlage; fremde Zahlen, echte Namen
// oder fremde Personen lassen die Vorlage stehen), Abstand und Doppelmeldungen, Speichern und Laden, Ansichten und die
// Haken an bestehenden Ereignissen (Übernahmeangebot, Rückzug von der Börse).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.LLM_URL = '';
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-fp-'));
process.env.DATA_DIR = ROOT;
after(() => fs.rmSync(ROOT, { recursive: true, force: true }));

const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const F = await import('./firmpress.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0 });
settings.news.enabled = false;
const DEF = { npcPress: true, npcPressLlm: true, npcPressPerHour: 20, npcPressKeep: 6, npcPressCooldownDays: 3, npcPressPmPerDay: 10 };

let n = 0;
function world() {
  Object.assign(settings.game, DEF);
  const dir = fs.mkdtempSync(path.join(ROOT, `w${++n}-`));
  const store = new Store(dir);
  return { g: new Game({ store }), store, dir };
}
const npc = (g, i = 0) => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && !s.firm)[i];
/** Sprachmodell-Attrappe: antwortet nur auf Anfragen der Pressestelle */
function stub(g, text) {
  const calls = [];
  g.llm.setBackend({ stats: {}, chat: async (messages) => { const sys = messages[0].content; if (!sys.includes('Pressestelle')) return null; calls.push({ sys, user: messages.at(-1).content }); return { text: typeof text === 'function' ? text(sys) : text }; } });
  return calls;
}

const FACTS = {
  strategy: { from: 'Wachstum um jeden Preis', to: 'Effizienz', reason: 'schwache Nachfrage', expChangePct: -4 },
  ceo: { oldCeo: 'Bernd Halmer', newCeo: 'Lena Morgenstern', reason: 'Neuanfang' },
  kasse: { amountMio: 420, expChangePct: -18, eps: 0.82 },
  umbau_ok: { savingsMio: 85, jobs: 1200, expChangePct: 6 },
  umbau_fail: { costMio: 140, reason: 'Verzögerungen im Werk', expChangePct: -9 },
  phase: { from: 'wachstum', to: 'niedergang' },
  review: { result: 'Die Strategie bleibt, das Tempo wird erhöht', votePct: 61.4 },
  product_announce: { product: 'Nova X', launchDays: 12, costMio: 60 },
  product_ok: { product: 'Nova X', revenueMio: 210, expChangePct: 7.5 },
  product_fail: { product: 'Nova X', writeOffMio: 95, expChangePct: -11 },
  recall: { product: 'Nova X', units: 42000, costMio: 33, expChangePct: -3 },
  takeover_offer: { role: 'bidder', partner: 'Bergwerk Montan AG', price: 12.4, premiumPct: 31, days: 8, mode: 'Barangebot' },
  takeover_done: { role: 'bidder', partner: 'Bergwerk Montan AG', price: 12.4 },
  takeover_fail: { role: 'target', partner: 'Bergwerk Montan AG', reason: 'Mindestannahmeschwelle verfehlt' },
  warning: { expChangePct: -12, eps: 1.05, oldEps: 1.19, daysToEarnings: 3 },
  default: { recoveryPct: 35, creditorsPct: 92, rating: 'B' },
  delist: { reason: 'Squeeze-out', price: 18.25 },
  spinoff: { child: 'Nova Chips AG', unit: 'Chips', ratio: '1 neue Aktie je 4 NVLT-Aktien', sharePct: 22, recordDay: 41 },
  rating: { up: false, ratingFrom: 'BBB-', ratingTo: 'BB+', agency: 'Ratingagentur Meridian' },
  other: { headline: 'Neuer Standort', summary: 'Die Firma eröffnet einen Standort' },
};

test('Vorlagen: jede Art und Stufe besteht die eigene Prüfung (Zahlen, Namen, Firma, Erwartungsänderung)', () => {
  const { g } = world();
  const s = npc(g);
  for (const kind of Object.keys(F.KINDS)) {
    for (const level of ['adhoc', 'pm']) {
      for (const [phase, style] of [['niedergang', 'patriarch'], ['wachstum', 'visionaer'], [null, 'sanierer'], [null, null]]) {
        const ceo = style ? { name: 'Lena Morgenstern', style } : null;
        const ctx = { kind, level, name: s.name, symbol: s.symbol, sector: s.sector, facts: FACTS[kind], ceo, tone: F.toneOf({ level, phase, style }), seed: 'x' };
        const tpl = F.template(ctx);
        const label = `${kind}/${level}/${phase}/${style}`;
        assert.ok(tpl.title.includes(s.name), `${label}: Firma in der Überschrift`);
        assert.ok(tpl.paras.length === (level === 'pm' ? 4 : 1), `${label}: Absätze`);
        if (FACTS[kind]?.expChangePct) assert.match(tpl.paras.join(' '), /Gewinnerwartung ändert sich dadurch um [+−]\d/, `${label}: Erwartungsänderung genannt`);
        if (level === 'pm') assert.match(tpl.paras[1], /^„[^„“]+“, /, `${label}: Zitat`);
        const rec = { id: 'fp-t', sym: s.symbol, name: s.name, kind, lvl: level, tone: ctx.tone, title: tpl.title, paras: tpl.paras };
        const r = g.firmPress.request(rec, ctx, { phase });
        assert.equal(F.releaseIssue(tpl.paras.join('\n\n'), { data: r.user, name: s.name, allow: [FACTS[kind]?.partner, FACTS[kind]?.child].filter(Boolean), people: [ceo?.name, FACTS[kind]?.oldCeo, FACTS[kind]?.newCeo].filter(Boolean), level, ceoName: ceo?.name }), null, `${label}: ${tpl.paras.join(' ')}`);
        assert.equal(r.o.validate(tpl.paras.join('\n\n'), (x) => assert.fail(`${label}: ${x}`)), tpl.paras.join('\n\n'));
        assert.doesNotMatch(tpl.paras.join(' '), /\b(?:Dresden|Berlin|Hamburg|Frankfurt|München)\b/, `${label}: keine echten Orte`);
      }
    }
  }
});

test('Ton: Ad-hoc nüchtern, Sanierer nüchtern, Niedergang beschönigend, Wachstum zuversichtlich, sonst gemessen', () => {
  assert.equal(F.toneOf({ level: 'adhoc', phase: 'wachstum', style: 'visionaer' }), 'nuechtern');
  assert.equal(F.toneOf({ level: 'pm', phase: 'niedergang', style: 'sanierer' }), 'nuechtern');
  assert.equal(F.toneOf({ level: 'pm', phase: 'decline' }), 'euphemistisch');
  assert.equal(F.toneOf({ level: 'pm', phase: 'Krise', style: 'patriarch' }), 'euphemistisch');
  assert.equal(F.toneOf({ level: 'pm', phase: 'growth' }), 'zuversichtlich');
  assert.equal(F.toneOf({ level: 'pm', style: 'Visionärin' }), 'zuversichtlich');
  assert.equal(F.toneOf({ level: 'pm', phase: 'turnaround' }), 'nuechtern');
  assert.equal(F.toneOf({ level: 'pm' }), 'gemessen');
  const base = { kind: 'warning', level: 'pm', name: 'Novalith Systems AG', symbol: 'NVLT', sector: 'tech', facts: FACTS.warning, seed: 's' };
  const eu = F.template({ ...base, tone: 'euphemistisch', ceo: { name: 'Lena Morgenstern', style: 'patriarch' } });
  assert.equal(eu.title, 'Novalith Systems AG passt die Prognose an', 'beschönigende Überschrift');
  assert.match(eu.paras.join(' '), /fokussieren|Fokussierung/);
  assert.match(eu.paras[1], /Belegschaft/, 'Stil des Vorstands im Zitat');
  const sober = F.template({ ...base, tone: 'nuechtern', ceo: { name: 'Lena Morgenstern', style: 'sanierer' } });
  assert.match(sober.title, /senkt die Prognose \(−12 %\)/);
  assert.match(sober.paras[1], /Schönreden hilft niemandem/);
  const grow = F.template({ ...base, kind: 'product_announce', facts: FACTS.product_announce, tone: 'zuversichtlich', ceo: null });
  assert.match(grow.paras.join(' '), /wachsen|Wachstumszielen|Marktanteile/);
  assert.match(grow.paras[1], /heißt es aus dem Vorstand/, 'ohne Vorstand kein erfundener Name');
  // gleiche Eingabe, gleicher Text (kein Zufall)
  assert.deepEqual(F.template({ ...base, tone: 'gemessen' }), F.template({ ...base, tone: 'gemessen' }));
});

test('Veröffentlichen: Verweis an der Meldung, Ortszeile, Doppelmeldung, Abstand, Tagesgrenze, Spielerfirma, Schalter', () => {
  const { g } = world();
  const s = npc(g), t = npc(g, 1);
  const news = { id: `warn-test-${s.symbol}`, title: `Gewinnwarnung: ${s.name}`, source: 'Unternehmensmeldung', real: false, sentiment: -0.8, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() };
  g.addNews(news, false);
  const r = g.firmPress.release(s, { kind: 'warning', level: 'adhoc', newsId: news.id, facts: FACTS.warning });
  assert.ok(r && r.id.startsWith('fp-'));
  assert.equal(r.level, 'adhoc'); assert.equal(r.levelLabel, 'Ad-hoc-Mitteilung'); assert.equal(r.closing, 'Ende der Ad-hoc-Mitteilung');
  assert.equal(r.by, 'vorlage');
  assert.ok(F.FP_CITIES.some((c) => r.dateline.startsWith(`${c}, `)), 'erfundene Stadt in der Ortszeile');
  assert.equal(g.news.find((x) => x.id === news.id).fp, r.id, 'Meldung verweist auf die Mitteilung');
  // dieselbe Art am selben Handelstag: keine zweite Ad-hoc-Mitteilung
  const again = g.firmPress.release(s.symbol, { kind: 'warning', level: 'adhoc', facts: FACTS.warning });
  assert.equal(again.id, r.id);
  // Mitteilung vor der Meldung: Verweis beim Einspielen
  const r2 = g.firmPress.release(t, { kind: 'recall', level: 'adhoc', newsId: 'recall-x', facts: FACTS.recall });
  g.addNews({ id: 'recall-x', title: 'Rückruf', source: 'Unternehmensmeldung', real: false, sentiment: -0.3, sectors: [t.sector], symbol: t.symbol, affected: [t.symbol], ts: Date.now() }, false);
  assert.equal(g.news.find((x) => x.id === 'recall-x').fp, r2.id);
  // ausführlich, dann Abstand: die nächste wird Ad-hoc
  const pm1 = g.firmPress.release(s, { kind: 'spinoff', level: 'pm', facts: FACTS.spinoff });
  assert.equal(pm1.level, 'pm'); assert.ok(pm1.about && pm1.about.includes(s.name), '„Über“ bei Pressemitteilungen');
  const pm2 = g.firmPress.release(s, { kind: 'strategy', level: 'pm', facts: FACTS.strategy });
  assert.equal(pm2.level, 'adhoc', 'Abstand je Firma');
  g.day += 3;
  assert.equal(g.firmPress.release(s, { kind: 'umbau_ok', level: 'pm', facts: FACTS.umbau_ok }).level, 'pm', 'nach dem Abstand wieder ausführlich');
  // Tagesgrenze für alle Firmen
  settings.game.npcPressPmPerDay = 1;
  assert.equal(g.firmPress.release(t, { kind: 'umbau_ok', level: 'pm', facts: FACTS.umbau_ok }).level, 'adhoc');
  settings.game.npcPressPmPerDay = 10;
  // Spielerfirmen schreiben selbst; ausgeschaltet: nichts
  assert.equal(g.firmPress.release({ ...s, firm: true }, { kind: 'warning', facts: FACTS.warning }), null);
  settings.game.npcPress = false;
  assert.equal(g.firmPress.release(npc(g, 2), { kind: 'warning', facts: FACTS.warning }), null);
  settings.game.npcPress = true;
  // Archiv je Firma begrenzt
  settings.game.npcPressKeep = 2;
  for (let i = 0; i < 4; i++) { g.day += 1; g.firmPress.release(s, { kind: 'warning', facts: FACTS.warning }); }
  assert.equal(g.firmPress.forSymbol(s.symbol).length, 2);
  settings.game.npcPressKeep = 6;
  assert.ok(g.firmPress.diagView().archiv >= 3);
});

test('Sprachmodell: gültiger Text ersetzt die Vorlage, fremde Zahlen, echte Namen und fremde Personen nicht', async () => {
  const { g } = world();
  const s = npc(g);
  const ceo = { name: 'Lena Morgenstern', style: 'sanierer' };
  const good = `${s.name} senkt die Erwartung für das laufende Quartal deutlich: Die Gewinnerwartung fällt um 12 % auf 1,05 € je Aktie.\n\n„Wir benennen die Probleme offen und arbeiten sie ab“, sagt Lena Morgenstern.\n\nDie Quartalszahlen folgen in 3 Handelstagen.\n\nÜber weitere Schritte berichtet der Vorstand mit den Zahlen.`;
  let calls = stub(g, good);
  const r = g.firmPress.release(s, { kind: 'warning', level: 'pm', facts: FACTS.warning, ceo, phase: 'reife' });
  assert.equal(r.by, 'vorlage', 'Vorlage steht sofort');
  await g.firmPress.ready;
  assert.equal(calls.length, 1);
  assert.match(calls[0].sys, /fiktiven Land Wiborien/);
  assert.match(calls[0].sys, /nüchtern/, 'Ton nach dem Stil des Vorstands');
  assert.match(calls[0].user, /Sanierer/);
  const done = g.firmPress.item(r.id);
  assert.equal(done.by, 'ki');
  assert.equal(done.paras.length, 4);
  assert.match(done.paras[0], /12 %/);
  // schlechte Antworten: Vorlage bleibt
  const bad = [
    good.replace('1,05 €', '1,25 €'),                                            // Zahl nicht in den Daten
    good.replace('deutlich:', 'deutlich, ähnlich wie Siemens:'),                   // echte Firma
    good.replace('sagt Lena Morgenstern', 'sagt Herr Schulze'),                    // fremde Person
    good.replace('in 3 Handelstagen', 'in Frankfurt'),                            // echter Ort
    good.replace('fällt um 12 % auf', 'sinkt auf'),                               // Erwartungsänderung fehlt
    good.replaceAll(s.name, 'Die Firma'),                                         // Firmenname fehlt
  ];
  for (const [i, text] of bad.entries()) {
    const g2 = world().g;
    const s2 = npc(g2);
    calls = stub(g2, text.replaceAll(s.name, s2.name));
    const x = g2.firmPress.release(s2, { kind: 'warning', level: 'pm', facts: FACTS.warning, ceo });
    await g2.firmPress.ready;
    assert.equal(calls.length, 2, `Fall ${i}: gefragt, dann einmal mit dem Grund als Hinweis neu`);
    const y = g2.firmPress.item(x.id);
    assert.equal(y.by, 'vorlage', `Fall ${i}: Vorlage bleibt`);
    assert.deepEqual(y.paras, x.paras);
  }
  // Schalter: kein Modell gefragt
  const g3 = world().g;
  calls = stub(g3, good);
  settings.game.npcPressLlm = false;
  g3.firmPress.release(npc(g3), { kind: 'warning', facts: FACTS.warning });
  await g3.firmPress.ready;
  settings.game.npcPressLlm = true;
  assert.equal(calls.length, 0);
});

test('Speichern und Laden: Archiv und Verweise überstehen einen Neustart', () => {
  const { g, store, dir } = world();
  const s = npc(g);
  g.addNews({ id: 'warn-persist', title: 'Gewinnwarnung', source: 'Unternehmensmeldung', real: false, sentiment: -0.8, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
  const r = g.firmPress.release(s, { kind: 'warning', newsId: 'warn-persist', facts: FACTS.warning });
  const pm = g.firmPress.release(npc(g, 1), { kind: 'default', facts: FACTS.default, phase: 'krise' });
  assert.equal(pm.level, 'pm');
  const snap = JSON.parse(JSON.stringify(g.firmPress.snapshot()));
  assert.ok(JSON.stringify(snap).length < 6000, 'kompakt');
  const fp2 = new F.FirmPress(g, snap);
  assert.deepEqual(fp2.item(r.id), g.firmPress.item(r.id));
  assert.equal(fp2.byNews.get('warn-persist'), r.id);
  g.flush(true);
  store.close?.();
  const g2 = new Game({ store: new Store(dir) });
  assert.deepEqual(g2.firmPress.item(pm.id), g.firmPress.item(pm.id));
  assert.equal(g2.news.find((x) => x.id === 'warn-persist')?.fp, r.id, 'Verweis an der Meldung bleibt');
  assert.equal(g2.firmPress.release(s, { kind: 'warning', facts: FACTS.warning }).id, r.id, 'Doppelmeldung auch nach dem Neustart erkannt');
});

test('Ansichten: Firmenporträt, Unternehmensansicht, Aktion; Haken an Übernahmeangebot und Rückzug von der Börse', () => {
  const { g } = world();
  const pairs = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.firm && !s.delisted).map((t) => [t, g.corp.bidders(t).find((b) => !b.firm)]);
  const [target, bidder] = pairs.find(([, b]) => b) ?? [];
  assert.ok(bidder, 'Bieter vorhanden');
  const o = g.corp.takeover(target.symbol, bidder.symbol);
  assert.ok(o);
  const bl = g.firmPress.forSymbol(bidder.symbol);
  assert.equal(bl[0]?.kind, 'takeover_offer'); assert.equal(bl[0].level, 'pm');
  assert.match(bl[0].paras.join(' '), new RegExp(target.name));
  const tl = g.firmPress.forSymbol(target.symbol);
  assert.equal(tl[0]?.kind, 'takeover_offer'); assert.equal(tl[0].level, 'adhoc');
  const n = g.news.find((x) => x.symbol === target.symbol && /Übernahmeangebot/.test(x.title));
  assert.equal(n.fp, bl[0].id, 'Meldung verweist auf die Mitteilung des Bieters');
  const v = g.portrait.view(bidder.symbol);
  assert.equal(v.npcPress[0].id, bl[0].id);
  const c = g.company(bidder.symbol);
  assert.equal(c.npcPress[0].id, bl[0].id);
  assert.ok(!('paras' in c.npcPress[0]), 'Kurzliste ohne Volltext');
  // Rückzug von der Börse: Ad-hoc-Mitteilung mit Abfindung
  const d = npc(g, 5);
  g.delist.delist(d, { reason: 'admin', price: d.last, why: 'Test' });
  const dl = g.firmPress.forSymbol(d.symbol);
  assert.equal(dl[0]?.kind, 'delist');
  assert.equal(g.news.find((x) => x.symbol === d.symbol && /Rückzug/.test(x.title))?.fp, dl[0].id);
});
