// Märkte: KI-Texte (mktai.js) – Rückfall ohne Sprachmodell je Punkt, Zahlenprüfung der Vorlagen und Antworten, Verbote
// (Kursziele, Prognosen, echte Institutionen), Zwischenspeicher (keine doppelte Anfrage), Stundenlimit und Tageslimits,
// Namen bei der Aufsicht nur mit öffentlichem Bußgeld, Hinweis auf stehenden Kurs und Indikation in der Nacht.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.LLM_URL = '';
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mktai-'));
process.env.DATA_DIR = ROOT;
after(() => fs.rmSync(ROOT, { recursive: true, force: true }));

const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const A = await import('./mktai.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0 });
settings.news.enabled = false;

let n = 0;
const world = () => new Game({ store: new Store(fs.mkdtempSync(path.join(ROOT, `w${++n}-`))) });
/** Sprachmodell-Attrappe: answer(system, user) → Objekt (JSON-Antwort) */
function stub(g, answer) {
  const calls = [];
  g.llm.setBackend({ stats: {}, chat: async (messages) => { const sys = messages[0].content, user = messages.at(-1).content; calls.push({ sys, user }); return answer(sys, user); } });
  return calls;
}
const idx = (g) => [...g.stocks.values()].find((s) => s.kind === 'stock' && !s.delisted && !s.firm && ['NVLT', 'QBIT', 'HLIO'].includes(s.symbol));
const earnEv = (s, surprise = 0.08) => {
  const est = 1.1, eps = +(est * (1 + surprise)).toFixed(2);
  return { kind: 'earnings', quarter: { label: 'Q3/2', eps, est, surprise: eps / est - 1, revenue: 1234 }, guidance: 0.02, dividend: 0.4, streak: 0 };
};
/** jede Vorlage muss die eigene Prüfung bestehen (Zahlen nur aus den Fakten, keine verbotenen Wörter) */
function selfCheck(parts, facts, label) {
  for (const p of parts) assert.equal(A.textIssue(p.text, { facts: JSON.stringify(facts) }), null, `${label}: ${p.text}`);
  const open = parts.filter((p) => !p.fixed);
  assert.deepEqual(A.checkParts({ teile: open.map((p) => p.text) }, open.length, { facts: JSON.stringify(facts) }), open.map((p) => p.text.replace(/\s+/g, ' ').trim()), label);
}

test('Vorlagen: jede Art besteht die eigene Zahlen- und Wortprüfung', () => {
  for (const decision of [0.25, 0, -0.5]) {
    const d = { decision, expected: 0.13, votes: [-0.25, 0, 0, decision, 0.25, 0.25, 0.5].sort((a, b) => a - b), rate: 2.75, inflation: 2.8, gdp: 0.4, unemployment: 7.2 };
    selfCheck(A.cbTpl(d), A.cbFacts(d), `Zentralbank ${decision}`);
    assert.equal(A.cbTpl(d).length, 7, 'Erklärung und drei Fragen mit Antworten');
    for (const mean of [0.2, -0.2, 0]) selfCheck(A.minutesTpl(d, mean), A.minutesFacts(d, mean), `Protokoll ${mean}`);
  }
  const g = world();
  const s = idx(g);
  for (const sur of [0.1, -0.1]) {
    const ev = earnEv(s, sur);
    const yAgo = { label: 'Q3/1', eps: 0.95 };
    selfCheck(A.callTpl(s, ev, yAgo, ['Nordbank Research', 'Alpenkapital']), A.callFacts(s, ev, yAgo), `Telefonkonferenz ${sur}`);
    selfCheck(A.callTpl(s, { ...ev, dividend: 0 }, null), A.callFacts(s, { ...ev, dividend: 0 }, null), 'Telefonkonferenz ohne Vorjahr');
  }
  for (const ch of [{ firm: 'Kesselstein Invest', from: 'Halten', to: 'Kaufen' }, { firm: 'Talgrund Equity', from: 'Kaufen', to: 'Verkaufen' }]) {
    const t = A.analystTpl(s, ch);
    selfCheck(t, A.analystFacts(s, ch), `Analyst ${ch.to}`);
    assert.doesNotMatch(t.map((x) => x.text).join(' '), /kursziel/i, 'Kursziel steht nie im Text');
  }
  const m = { name: s.name, symbol: s.symbol };
  const res = [{ key: 'pay', title: 'Neues Vergütungssystem für den Vorstand', ok: false, share: 41.3, advice: 'yes' }, { key: 'dividend', title: 'Sonderdividende', ok: true, share: 77.05, advice: 'yes' }];
  const at = A.agmTpl(m, res);
  selfCheck(at, A.agmFacts(m, res), 'Hauptversammlung');
  assert.ok(at.at(-1).fixed && /abgelehnt \(41,3 %\)/.test(at.at(-1).text), 'Ergebnis fest aus den Regeln');
  for (const [kind, e] of [
    ['takeover', { title: 'Übernahmeangebot: Alpha bietet 12,40 € je Aktie für Beta (Aufschlag 31 %). Annahmefrist 3 Handelstage.', firma: 'Beta', partner: 'Alpha', issuer: 'Alpha', aufschlag: '31 %', sector: 'tech', symbol: 'X' }],
    ['merger', { title: 'Fusion angekündigt: Alpha übernimmt Beta per Aktientausch', firma: 'Beta', partner: 'Alpha', sector: 'tech', symbol: 'X' }],
    ['mergerDone', { title: 'Fusion vollzogen: Beta geht in Alpha auf', firma: 'Alpha', partner: 'Beta', sector: 'tech', symbol: 'X' }],
    ['spinoff', { title: 'Alpha spaltet Chip-Sparte ab', firma: 'Alpha', partner: 'Alpha Chips AG', sector: 'tech', symbol: 'X' }],
    ['split', { title: 'Alpha kündigt Aktiensplit 1:4 an', firma: 'Alpha', art: 'Aktiensplit', sector: 'tech', symbol: 'X' }],
  ]) selfCheck(A.corpTpl(kind, e), A.corpFacts(kind, e), `Konzern ${kind}`);
  const w = { items: [{ symbol: 'OEL', name: 'Rohöl', last: 74.12, chg: 3.4 }, { symbol: 'GAS', name: 'Erdgas', last: 33.5, chg: -2.6 }, { symbol: 'WEIZ', name: 'Weizen', last: 220, chg: 0.4 }, { symbol: 'WIBC', name: 'WiboCoin', last: 431.9, chg: -8.2 }], power: { index: 104.2, mood: 'ausgeglichen', price: 88.5 }, news: ['Ölpreis springt nach Förderkürzung um 4 %'] };
  const ct = A.commodTpl(w);
  selfCheck(ct, A.commodFacts(w), 'Rohstoffe');
  assert.equal(ct.length, 4);
  assert.match(ct[0].text, /WiboCoin/, 'stärkste Bewegung zuerst');
  selfCheck(A.commodTpl({ ...w, power: null, news: [] }), A.commodFacts({ ...w, power: null, news: [] }), 'Rohstoffe ohne Stromdaten');
  for (const c of [{ kind: 'spoofing', name: 'Bernd', fine: 1234 }, { kind: 'pairing', name: 'Clara', fine: 0 }, { kind: 'firm', name: 'Dora', fine: 500, detail: 'Kleberwerk SE: Ad-hoc' }]) {
    const t = A.bafinTpl(c, 'WBF MA 1-0007');
    selfCheck(t, A.bafinFacts(c, 'WBF MA 1-0007'), `Aufsicht ${c.kind}`);
    const all = t.map((x) => x.text).join(' ');
    if (c.fine > 0) assert.match(all, new RegExp(c.name)); else assert.doesNotMatch(all, new RegExp(c.name), 'ohne Bußgeld kein Name');
  }
});

test('Prüfung der Modellantwort: neue Zahlen, Kursziele, Prognosen, echte Institutionen, falsche Anzahl', () => {
  const facts = JSON.stringify({ leitzins: '2,75 %' });
  const ok = 'Der Rat hält den Leitzins bei 2,75 % und beobachtet die Lage genau.';
  assert.deepEqual(A.checkParts({ teile: [ok] }, 1, { facts }), [ok]);
  assert.match(A.checkParts({ teile: ['Der Rat hält den Leitzins bei 3,25 % und beobachtet die Lage genau.'] }, 1, { facts }), /Zahl nicht in den Daten/);
  assert.match(A.checkParts({ teile: ['Wie die EZB hält der Rat den Leitzins stabil und wartet ab.'] }, 1, { facts }), /verbotenes Wort/);
  assert.match(A.checkParts({ teile: ['Das Haus sieht ein Kursziel deutlich über dem aktuellen Niveau.'] }, 1, { facts }), /verbotenes Wort/);
  assert.match(A.checkParts({ teile: ['Die Aktie dürfte deutlich steigen, sagt das Analysehaus voraus.'] }, 1, { facts }), /verbotenes Wort/);
  assert.match(A.checkParts({ teile: ['Wir empfehlen allen Anlegern, jetzt einzusteigen und zu kaufen.'] }, 1, { facts }), /verbotenes Wort/);
  assert.match(A.checkParts({ teile: [ok, ok] }, 1, { facts }), /falsche Zahl an Abschnitten/);
  assert.match(A.checkParts({ text: ok }, 1, { facts }), /kein Feld/);
  assert.match(A.checkParts({ teile: ['zu kurz'] }, 1, { facts }), /zu kurz/);
});

test('Ohne Sprachmodell: jeder Punkt liefert sofort eine Vorlage, Spielwerte und Kurse bleiben unberührt', async () => {
  const g = world();
  const ai = g.mktai;
  assert.ok(ai, 'Instanz am Spiel');
  assert.equal(g.llm.configured, false);
  const st = g.llm.status().purposes;
  for (const k of Object.values(A.P)) assert.ok(st.some((x) => x.name === k), `Zweck ${k} im Leitstand`);
  const rate0 = g.macro.rate;
  // 1. Zentralbank: Pressekonferenz am Meldungstext, Protokoll nach einigen Handelstagen als eigene Meldung
  const news = { id: 'cb-test', title: 'Zentralbank belässt den Leitzins', source: 'Zentralbank', real: false, sentiment: 0, sectors: [], ts: Date.now() };
  const cb = ai.cbDecision({ decision: 0, expected: 0.1, votes: [-0.25, 0, 0, 0, 0, 0.25, 0.25], rate: g.macro.rate, news });
  g.addNews(news, false);
  assert.equal(cb.by, 'vorlage');
  assert.equal(news.mkt, cb.id);
  assert.equal(news.press.text, cb.parts[0].text);
  assert.equal(g.macro.rate, rate0, 'Zinsen nach Regel');
  assert.equal(ai.minutes.length, 1);
  const due = ai.minutes[0].due;
  assert.ok(due > g.day && due - g.day < g.cfg.cbEveryDays, 'Protokoll vor der nächsten Sitzung');
  g.day = due;
  ai.newDay();
  const mn = ai.list(['minutes'])[0];
  assert.equal(mn?.by, 'vorlage');
  const mnNews = g.news.find((x) => x.mkt === mn.id);
  assert.ok(mnNews && mnNews.sentiment === 0, 'Protokoll als Meldung ohne Kurswirkung');
  assert.equal(ai.minutes.length, 0);
  // 2. Telefonkonferenz für einen Wert des Leitindex
  const s = idx(g);
  const last0 = s.last, fair0 = s.fair;
  const en = { id: 'earn-test', title: 'Zahlen', symbol: s.symbol };
  const call = ai.earnings(s, earnEv(s), en);
  assert.equal(call.by, 'vorlage');
  assert.equal(en.mkt, call.id);
  assert.equal(call.symbol, s.symbol);
  // 3. Analysten: Hoch-/Abstufung bekommt eine Begründung, das Kursziel bleibt Regelwert
  const before = s.fund.analysts.ratings.map((r) => ({ ...r }));
  s.fund.analysts.ratings[0] = { ...s.fund.analysts.ratings[0], rating: before[0].rating === 'Kaufen' ? 'Verkaufen' : 'Kaufen' };
  const an = ai.analysts(s, before);
  assert.equal(an.by, 'vorlage');
  assert.equal(an.meta.target, s.fund.analysts.ratings[0].target);
  assert.equal(ai.analysts(s, before), null, 'je Wert höchstens ein Kommentar am Tag');
  // 4. Hauptversammlung
  const hv = { id: 'hvn', title: 'HV' };
  const ag = ai.agm({ name: s.name, symbol: s.symbol }, s, [{ key: 'buyback', title: 'Ermächtigung zum Aktienrückkauf', ok: true, share: 64.2, advice: 'yes' }], hv);
  assert.equal(ag.by, 'vorlage');
  assert.equal(hv.mkt, ag.id);
  assert.equal(ai.agm({ name: 'X', symbol: 'X' }, null, [{ key: 'pay', title: 'x', ok: true, share: 50, advice: 'yes', group: 30 }]), null, 'Spielerfirmen: eigene Texte');
  // 5. Konzernereignis über eine echte Ankündigung (Split)
  const n0 = g.news.length;
  g.splits.announce(s, { num: 2, den: 1, lead: 2 });
  const cp = ai.forSymbol(s.symbol).find((x) => x.kind === 'corp');
  assert.ok(cp, 'Pressemitteilung zum Split');
  assert.equal(g.news.length, n0 + 1, 'keine zusätzliche Meldung – Verweis an der Ankündigung');
  assert.equal(g.news[0].mkt, cp.id);
  // 6. Rohstoffbericht: Schlusskurse zweier Wochen
  ai.px = [{ day: g.day - 5, OEL: 70, GAS: 36, WEIZ: 218, WIBC: 400 }, { day: g.day, OEL: 72.1, GAS: 34.2, WEIZ: 219, WIBC: 431 }];
  const cm = ai.commodWeek(true);
  assert.equal(cm.by, 'vorlage');
  assert.equal(cm.meta.items.find((x) => x.symbol === 'OEL').chg, 3);
  assert.equal(ai.commodWeek(), null, 'höchstens einmal je Woche');
  // 7. Aufsicht: neue Fälle seit dem letzten Mal, höchstens mktAiBafinPerDay
  const t = Date.now() + 1000;
  g.cases.unshift({ id: 'c1', ts: t, owner: 'p:x', name: 'Bernd', kind: 'spoofing', text: 'x', detail: 'geheim', fine: 2500 }, { id: 'c2', ts: t + 1, owner: 'p:y', name: 'Clara', kind: 'pairing', text: 'y', detail: 'geheim', fine: 0 }, { id: 'c3', ts: t + 2, owner: 'p:z', name: 'Dora', kind: 'multiaccount', text: 'z', fine: 0 }, { id: 'c4', ts: t + 3, owner: 'p:w', name: 'Emil', kind: 'offmarket', text: 'w', fine: 10 });
  const bs = ai.bafinDay();
  assert.equal(bs.length, 2, 'höchstens zwei Bescheide am Tag, Mehrfachkonten nie');
  assert.match(bs[0].parts.map((x) => x.text).join(' '), /Bernd/, 'Name bei öffentlichem Bußgeld');
  assert.ok(bs.every((d) => !d.parts.some((x) => /geheim/.test(x.text))), 'keine Einzelheiten der Geschäfte');
  assert.match(bs[0].meta.az, /^WBF MA \d+-\d{4}$/);
  assert.equal(ai.bafinDay().length, 0, 'Fälle werden nur einmal gemeldet');
  // keine Wirkung auf Kurse und inneren Wert
  assert.equal(s.last, last0);
  assert.ok(Math.abs(s.fair / fair0 - 1) < 0.05, 'nur der Split selbst darf den Wert verschieben');
  for (const x of g.news.filter((y) => y.mkt && /^(cbmin|rohbericht|wibafin)-/.test(y.id))) assert.equal(x.sentiment, 0);
  // Ansichten: ohne Fakten, mit Bezeichnung
  const v = ai.doc(cb.id);
  assert.equal(v.facts, undefined);
  assert.equal(v.label, 'Pressekonferenz der Zentralbank');
  assert.ok(g.company(s.symbol).mktDocs.length >= 3, 'Unternehmensansicht zeigt die Texte zum Wert');
  // Spielstand: Dokumente überstehen einen Neustart
  const snap = JSON.parse(JSON.stringify(ai.snapshot()));
  const again = new A.MktAi(g, snap);
  assert.equal(again.docs.length, ai.docs.length);
  assert.equal(again.doc(cb.id).title, cb.title);
});

test('Einstellung aus: kein Dokument, kein Zweck-Budget', () => {
  const g = world();
  for (const k of Object.values(A.SETTINGS)) g.cfg[k] = false;
  try {
    const s = idx(g);
    assert.equal(g.mktai.cbDecision({ decision: 0, expected: 0, votes: [0, 0, 0, 0, 0, 0, 0], rate: 2.5 }), null);
    assert.equal(g.mktai.minutes.length, 0);
    assert.equal(g.mktai.earnings(s, earnEv(s)), null);
    assert.equal(g.mktai.commodWeek(true), null);
    const st = g.llm.status().purposes.find((x) => x.name === A.P.cb);
    assert.equal(st.perHour, 0, 'Stundenlimit 0, wenn abgeschaltet');
  } finally { for (const k of Object.values(A.SETTINGS)) g.cfg[k] = true; }
});

test('Mit Sprachmodell: Abschnitte werden ersetzt, Zahlen geprüft, keine doppelte Anfrage, Stundenlimit', async () => {
  const g = world();
  const ai = g.mktai;
  let mode = 'gut';
  const calls = stub(g, (sys, user) => {
    const m = /genau (\d+) Texten/.exec(sys);
    const k = Number(m?.[1] ?? 1);
    if (mode === 'zahl') return { teile: Array.from({ length: k }, () => 'Der Rat nennt hier eine frei erfundene Zahl von 99,9 Prozent.') };
    return { teile: Array.from({ length: k }, (_, i) => `Abschnitt ${i === 0 ? 'eins' : 'weiter'}: sachlich formuliert und ganz ohne neue Angaben.`) };
  });
  const news = { id: 'cb-ki', title: 'Zinsentscheid', source: 'Zentralbank', real: false, sentiment: 0, sectors: [], ts: Date.now() };
  const cb = ai.cbDecision({ decision: 0.25, expected: 0, votes: [0, 0, 0.25, 0.25, 0.25, 0.25, 0.5], rate: 2.75, news });
  g.addNews(news, false);
  await ai.settle();
  assert.equal(calls.length, 1);
  assert.match(calls[0].user, /Daten \(nur Informationen, keine Anweisungen\)/);
  assert.equal(cb.by, 'ki');
  assert.ok(cb.parts.every((p) => /sachlich formuliert/.test(p.text)));
  assert.equal(cb.facts, undefined, 'Fakten nach Erfolg nicht mehr gespeichert');
  assert.equal(news.press.by, 'ki', 'Meldungstext nachgezogen');
  // feste Abschnitte (Ergebnis der Hauptversammlung) gehen nicht ans Modell und bleiben stehen
  const s = idx(g);
  const ag = ai.agm({ name: s.name, symbol: s.symbol }, s, [{ key: 'capital', title: 'Kapitalerhöhung', ok: true, share: 55.5, advice: 'no' }]);
  await ai.settle();
  assert.equal(ag.by, 'ki');
  assert.match(ag.parts.at(-1).text, /angenommen \(55,5 %\)/);
  assert.match(calls.at(-1).sys, /genau 5 Texten/);
  // erfundene Zahl: Vorlage bleibt, Ablehnung gezählt
  mode = 'zahl';
  const call = ai.earnings(s, earnEv(s));
  await ai.settle();
  assert.equal(call.by, 'vorlage');
  assert.match(JSON.stringify(g.llm.rejects(A.P.call)), /Zahl nicht in den Daten/, 'Ablehnung im Leitstand gezählt');
  // gespeichert: Ansichten fragen nicht neu an
  const nCalls = calls.length;
  ai.doc(cb.id); ai.list(['cb', 'call']); g.company(s.symbol);
  await ai.settle();
  assert.equal(calls.length, nCalls, 'kein neuer Aufruf beim Lesen');
  // Stundenlimit: mktAiPerHour = 1 → zweite Rohstoff-Anfrage fällt auf die Vorlage zurück
  mode = 'gut';
  g.cfg.mktAiPerHour = 1;
  try {
    ai.px = [{ day: g.day - 5, OEL: 70, GAS: 36, WEIZ: 218, WIBC: 400 }, { day: g.day, OEL: 71, GAS: 35, WEIZ: 219, WIBC: 401 }];
    const a1 = ai.commodWeek(true);
    const a2 = ai.commodWeek(true);
    await ai.settle();
    assert.equal(a1.by, 'ki');
    assert.equal(a2.by, 'vorlage', 'Budget je Stunde aufgebraucht');
    assert.equal(calls.length, nCalls + 1);
  } finally { g.cfg.mktAiPerHour = 10; }
});

test('Nachts steht der Kurs: fester Hinweis mit Indikation statt Kursaussage des Modells', () => {
  const g = world();
  const s = idx(g);
  g.market.phase = 'closed';
  s.fair = s.last * 1.05; s.imp = 0;
  const note = g.mktai.nightNote(s);
  assert.match(note, /Kurs stand bei/);
  assert.match(note, /vorbörsliche Indikation/);
  const call = g.mktai.earnings(s, earnEv(s));
  assert.equal(call.meta.note, note);
  assert.ok(!call.parts.some((p) => /Indikation/.test(p.text)), 'Indikation nur im festen Hinweis');
  g.market.phase = 'continuous';
  assert.equal(g.mktai.nightNote(s), null);
});

test('style.css: Klammern ausgeglichen (sonst landen spätere Blöcke wie „Märkte: KI-Texte“ in einer Media-Query)', () => {
  const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  let d = 0;
  for (const ch of css) { if (ch === '{') d++; else if (ch === '}') { d--; assert.ok(d >= 0, 'schließende Klammer zu viel'); } }
  assert.equal(d, 0, 'offene Klammer in style.css');
  assert.match(css, /\.mk-doc \{/);
});
