// Wiborien-Fassung echter Meldungen (wibonews.js, wibonews/*.js): Übertragungstabelle, Satzbau, Prüfung, Wiederholungen,
// Sammelmeldungen, Spiel, Persistenz, Client
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const W = await import('./wibonews.js');
const { analyze } = await import('./newsanalysis.js');
const { kiIssue, REAL, REAL_PARTIES } = await import('./kicheck.js');
const { SUBS, detect } = await import('./wibonews/themen.js');
const { compose, countBausteine, bankFor, fill } = await import('./wibonews/compose.js');
const { SentenceMemory, headKey, MEM_MAX } = await import('./wibonews/memory.js');
const { FIRM_SHORT, wiboNames } = await import('./wibonews/names.js');
const { COMPANIES } = await import('./world.js');
const { HEADLINES } = await import('../test/newsmatch-corpus.js');
const { STORIES } = await import('../scripts/newsstories.mjs');
const { TABLE } = await import('../test/wibonews-corpus.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, recallsEnabled: false });
settings.news.enabled = false;


/** groß geschriebene Wörter des Originals, die in der Fassung stehen und nicht auf der Positivliste sind */
function leaks(fassung, orig) {
  const words = fassung.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
  return W.capitalWords(orig).filter((w) => !W.ALLOW.has(w.toLowerCase()) && words.some((x) => x === w.toLowerCase() || (w.length >= 4 && x.startsWith(w.toLowerCase()))));
}
const CASUALTY = /(?<![\p{L}])(?:tote[nr]?|todesopfer|verletzte[nr]?|opfer|getötet|verletzt|leichen?|vermisste)(?![\p{L}])/iu;
/** Grammatik und Form einer Fassung: Liste der Mängel */
function formIssues(title, text) {
  const out = [];
  for (const [what, s] of [['Schlagzeile', title], ['Text', text]]) {
    if (/\{|\}/.test(s)) out.push(`${what}: offener Platzhalter`);
    if (/\s{2,}|\s[,.:?!]|\.\.|,,|::/.test(s)) out.push(`${what}: Leerzeichen oder Satzzeichen`);
    const ws = s.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
    for (let i = 1; i < ws.length; i++) if (ws[i] === ws[i - 1] && ws[i].length > 2) out.push(`${what}: doppeltes Wort „${ws[i]}“`);
    if (!/^[\p{Lu}]/u.test(s)) out.push(`${what}: Anfang klein`);
    if (/\d/.test(s)) out.push(`${what}: Ziffer`);
  }
  if (title.length < 20 || title.length > W.MAX_LEN) out.push(`Länge der Schlagzeile ${title.length}`);
  if (/[.]$/.test(title)) out.push('Schlagzeile mit Punkt');
  const n = (text.match(/[.!?](?=\s|$)/g) ?? []).length;
  if (n < 2 || n > 3) out.push(`${n} Sätze`);
  if (!/[.!?]$/.test(text)) out.push('Text ohne Satzende');
  if (text.length < W.TEXT_MIN || text.length > W.TEXT_MAX) out.push(`Länge des Texts ${text.length}`);
  return out;
}

test('Übertragungstabelle: mindestens 200 Schlagzeilen, Behandlung und Unterthema wie erwartet, deterministisch', () => {
  assert.ok(TABLE.length >= 200, `${TABLE.length} Schlagzeilen`);
  const kinds = { wirtschaft: 0, lage: 0, still: 0 };
  for (const [orig, want, sub, dir] of TABLE) {
    const r = W.wiboFor(orig);
    assert.equal(r.kind, want, `${orig} → ${r.kind} (${r.why})`);
    kinds[r.kind]++;
    assert.deepEqual(W.wiboFor(orig), r, `deterministisch: ${orig}`);
    if (want === 'still') { assert.equal(r.title, undefined, orig); continue; }
    if (sub) assert.equal(r.sub ?? r.what, sub, `Unterthema: ${orig}`);
    if (dir) assert.equal(r.dir, dir, `Richtung: ${orig}`);
    for (const s of [r.title, r.text]) {
      assert.deepEqual(leaks(s, orig), [], `Originalwort in der Fassung: ${orig} → ${s}`);
      assert.equal(kiIssue(s, { real: [...REAL, REAL_PARTIES] }), null, `echte Namen: ${s}`);
      assert.ok(!CASUALTY.test(s), `keine Opferzahlen oder Opfer: ${s}`);
    }
    assert.equal(W.wiboIssue(r.title, orig), null, `Prüfung: ${orig} → ${r.title}`);
    assert.equal(W.wiboTextIssue(r.text, orig), null, `Prüfung Text: ${orig} → ${r.text}`);
    assert.deepEqual(formIssues(r.title, r.text), [], `Form: ${r.title} / ${r.text}`);
    // keine Ziffer, die im Original steht (und überhaupt keine)
    assert.ok(!/\d/.test(r.title + r.text), `keine Zahlen: ${r.title}`);
    assert.ok([W.SOURCE_HOME, W.SOURCE_ABROAD].includes(r.source));
    if (want === 'lage') { assert.match(r.title, /Ausland/, `Lagemeldung nur im Ausland: ${r.title}`); assert.equal(r.source, W.SOURCE_ABROAD); }
  }
  for (const k of Object.keys(kinds)) assert.ok(kinds[k] >= 10, `${k}: ${kinds[k]}`);
  // deutlich mehr als vorher übertragen (vorher 42 % der Tabelle von 97 Schlagzeilen)
  assert.ok(kinds.wirtschaft / TABLE.length > 0.6, `übertragen ${kinds.wirtschaft} von ${TABLE.length}`);
});

test('Erkennung: Abschwächer, Verneinung, Firma → Branche, Streik → betroffene Branche; Namen nur als Eingabe', () => {
  const d = (t) => { const r = W.wiboFor(t); return [r.sub, r.dir, r.dom ?? null]; };
  assert.deepEqual(d('Chinas Wirtschaft wächst schwächer').slice(0, 2), ['growth', 'down']);
  assert.deepEqual(d('US-Wirtschaft wächst weniger als erwartet').slice(0, 2), ['growth', 'down']);
  assert.deepEqual(d('Siemens verfehlt die Prognose').slice(0, 2), ['bilanz', 'down']);
  assert.deepEqual(d('BASF senkt Gewinnprognose'), ['bilanz', 'down', 'chemie']);
  assert.deepEqual(d('Lufthansa-Streik legt Flugverkehr lahm'), ['streik', 'down', 'luftfahrt']);
  assert.deepEqual(d('GDL kündigt neuen Bahnstreik an'), ['streik', 'down', 'bahn']);
  assert.deepEqual(d('Tarifeinigung bei der Bahn: Keine Streiks mehr'), ['streik', 'up', 'bahn']);
  assert.deepEqual(d('Kein Stellenabbau bei Siemens').slice(0, 2), ['jobs', 'up']);
  assert.deepEqual(d('Hackerangriff legt Produktion bei Autozulieferer lahm'), ['cyber', 'down', 'auto']);
  assert.equal(d('Ryanair streicht Flüge im Winter')[2] ?? d('Ryanair streicht Flüge im Winter')[0], 'luftfahrt');
  // Speiseöl ist kein Rohöl
  assert.notEqual(W.wiboFor('Olivenölpreise steigen weiter').sub, 'oil');
  // Firmen der echten Welt nie in der Ausgabe, auch nicht im Text
  for (const t of ['Lufthansa-Streik legt Flugverkehr lahm', 'BASF senkt Gewinnprognose', 'Tesla verkauft weniger Autos', 'Rheinmetall erhält Milliardenauftrag']) {
    const r = W.wiboFor(t);
    assert.ok(!/Lufthansa|BASF|Tesla|Rheinmetall/i.test(r.title + r.text), r.title + r.text);
  }
});

test('Regeln: Sport, Kultur, Folgemeldung und Unglück im Inland bleiben unsichtbar; Politik nur mit Wirtschaftsthema', () => {
  assert.equal(W.classify('Bundesliga: Ölpreis-Sponsor steigt beim Meister ein').kind, 'still');
  assert.equal(W.classify('Ölpreis steigt kräftig', null, { followUp: true }).kind, 'still');
  const home = W.classify('Explosion in Chemiewerk in Deutschland – Ölpreis steigt');
  assert.equal(home.kind, 'still', home.why);
  // Unglück bei einer Firma aus dem Inland (Firmenname): auch unsichtbar
  assert.equal(W.classify('Explosion bei BASF: Produktion gestoppt').kind, 'still');
  const abroad = W.classify('Explosion in Raffinerie in Texas – Ölpreis steigt');
  assert.equal(abroad.kind, 'lage');
  const v = W.ruleVersion(abroad, 'Explosion in Raffinerie in Texas – Ölpreis steigt');
  assert.match(v.title, /Ausland/);
  assert.match(v.text, /Ausland/);
  assert.equal(W.wiboFor('EZB senkt den Leitzins', null, { followUp: true }).kind, 'still');
  // Parteipolitik ohne Wirtschaft unsichtbar, mit Wirtschaftsthema übertragen
  assert.equal(W.wiboFor('CDU gewinnt Landtagswahl in Sachsen').kind, 'still');
  assert.equal(W.wiboFor('Kanzler kündigt Steuersenkung für Unternehmen an').kind, 'wirtschaft');
  assert.equal(W.wiboFor('Frankreichs Regierung stürzt: Anleger nervös').kind, 'wirtschaft');
});

test('Satzbausteine: über tausend, alle Unterthemen in beiden Richtungen, ohne Ziffern, echte Namen und offene Platzhalter', () => {
  assert.ok(countBausteine() >= 1000, `${countBausteine()} Bausteine`);
  const need = ['stahl', 'auto', 'chips', 'software', 'telekom', 'agrar', 'lebensmittel', 'tourismus', 'luftfahrt', 'schifffahrt', 'bahn', 'bau', 'banken',
    'versicherung', 'ruestung', 'pharma', 'chemie', 'strom', 'erneuerbare', 'rohstoffe', 'handel', 'streik', 'fusion', 'insolvenz', 'haushalt', 'steuern', 'wahl',
    'notenbank', 'anleihen', 'waehrung', 'boerse', 'cyber', 'wetter', 'oil', 'gas', 'rates', 'inflation', 'gold', 'risk', 'tariffs', 'labor', 'growth', 'crypto', 'supply'];
  for (const sub of need) {
    assert.ok(SUBS[sub], sub);
    for (const dir of ['up', 'down']) {
      const B = bankFor({ sub, dir, dom: sub === 'wetter' ? 'agrar' : null });
      assert.ok(B, `${sub} ${dir}`);
      assert.ok(B.k.length >= 4 && B.w.length >= 3 && B.b.length >= 3, `${sub} ${dir}: zu wenige Bausteine`);
    }
  }
  const all = [];
  const walk = (x) => { if (typeof x === 'string') all.push(x); else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') Object.values(x).forEach(walk); };
  walk(Object.values(SUBS).map((s) => (s.art === 'branche' || s.art === 'ereignis' ? null : null)));
  for (const sub of need) for (const dir of ['up', 'down']) walk(bankFor({ sub, dir, dom: 'agrar' }));
  const SLOT = /\{(\w+)(?::\w+)?\}/g;
  const KNOWN = new Set(['in', 'In', 'wer', 'Wer', 'werte', 'Werte', 'werteDat', 'branche', 'brancheAkk', 'brancheDat', 'inBranche', 'ort', 'ortAdj', 'ortDat', 'firma', 'Firma',
    'akteur', 'akteure', 'Akteure', 'akteurenDat', 'einAkteur', 'einGrosser', 'EinGrosser', 'einenGrossen', 'beiEinem', 'beiDen', 'l', 'L', 'lDat']);
  for (const s of all) {
    assert.ok(!/\d/.test(s), `Ziffer: ${s}`);
    assert.ok(!/[„“"»«]/.test(s), `Zitat: ${s}`);
    for (const m of s.matchAll(SLOT)) assert.ok(KNOWN.has(m[1]), `unbekannter Platzhalter ${m[0]} in ${s}`);
    assert.equal(kiIssue(s.replace(SLOT, 'Wiborg').replace(/^[fh]:/, ''), { real: [...REAL, REAL_PARTIES] }), null, `echte Namen: ${s}`);
  }
});

test('Namen aus Wiborien: genannte Firmen und Orte gibt es im Spiel, Institutionen sind fiktiv und auf der Positivliste', () => {
  const syms = new Set(COMPANIES.map((c) => c.symbol));
  for (const s of Object.keys(FIRM_SHORT)) assert.ok(syms.has(s), s);
  for (const n of wiboNames()) for (const w of W.capitalWords(n)) assert.ok(W.ALLOW.has(w.toLowerCase()), `${w} auf der Positivliste`);
  for (const inst of ['Zentralbank von Wiborien', 'Gewerkschaftsbund Wiborien', 'Handelskammer Wiborg', 'Finanzaufsicht WiBaFin', 'Hafenverband Nordhafen']) {
    assert.equal(kiIssue(inst, { real: [...REAL, REAL_PARTIES] }), null, inst);
  }
});

/** Simulierter Nachrichtenstrom: Tabelle, Bildbezug-Prüfsatz und Geschichten, deterministisch gemischt */
function stream(n, seed = 7) {
  const pool = [...TABLE.map((r) => r[0]), ...HEADLINES.map((h) => h[0]), ...STORIES.flatMap((s) => s.variants)];
  let x = seed >>> 0;
  const out = [];
  for (let i = 0; i < n; i++) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; out.push(pool[x % pool.length]); }
  return out;
}
function simulate(n, { seed = 7, stepMs = 20 * 60_000 } = {}) {
  const news = [];
  const g = { news, cfg: {}, broadcast: () => {}, stocks: null };
  const wb = new W.WiboNews(g, null);
  let t = Date.UTC(2026, 0, 5, 8);
  wb.clock = () => t;
  const shown = [];
  let i = 0;
  for (const title of stream(n, seed)) {
    t += stepMs;
    const a = analyze(title);
    const item = { id: `rw-sim${i++}`, title, real: true, sentiment: a.sentiment, sectors: a.sectors, analysis: a, ts: t };
    const res = wb.convert(item);
    if (res.kind !== 'still') { applyWibo(item, res, { title }); news.unshift(item); shown.push({ orig: title, ...res }); }
  }
  return { shown, wb };
}
const { applyWibo } = W;

test('Wiederholungen: 500 simulierte Meldungen – identische Schlagzeilen unter 2 %, Form und Prüfung stimmen', () => {
  const { shown, wb } = simulate(500);
  assert.ok(shown.length >= 200, `${shown.length} gezeigt`);
  const seen = new Map();
  for (const s of shown) seen.set(s.title, (seen.get(s.title) ?? 0) + 1);
  const dup = shown.length - seen.size;
  assert.ok(dup / shown.length < 0.02, `identische Schlagzeilen: ${dup} von ${shown.length}`);
  // Texte: auch kaum gleiche Texte
  const texts = new Set(shown.map((s) => s.text));
  assert.ok(texts.size / shown.length > 0.95, `gleiche Texte: ${shown.length - texts.size}`);
  for (const s of shown) {
    assert.deepEqual(formIssues(s.title, s.text), [], `Form: ${s.title} / ${s.text}`);
    assert.equal(W.wiboIssue(s.title, s.orig), null, `${s.orig} → ${s.title}`);
    assert.equal(W.wiboTextIssue(s.text, s.orig), null, `${s.orig} → ${s.text}`);
  }
  // Sammelmeldungen und Fortsetzungen kommen vor
  assert.ok(wb.stats.zusammengefasst > 0 && wb.stats.fortsetzung > 0, JSON.stringify(wb.stats));
  // Firmen der Spielwelt erscheinen gelegentlich, aber nicht in jeder Meldung, und verteilt
  const firms = shown.map((s) => s.firm).filter(Boolean);
  assert.ok(firms.length > shown.length * 0.15 && firms.length < shown.length * 0.8, `${firms.length} Meldungen mit Firma von ${shown.length}`);
  assert.ok(new Set(firms).size >= 20, `${new Set(firms).size} verschiedene Firmen`);
});

test('Determinismus: gleicher Nachrichtenstrom → gleiche Fassungen', () => {
  const a = simulate(120).shown.map((s) => [s.title, s.text]);
  const b = simulate(120).shown.map((s) => [s.title, s.text]);
  assert.deepEqual(a, b);
});

test('Sammel- und Folgemeldungen: dieselbe Lage binnen drei Stunden wird angehängt, später als Fortsetzung formuliert', () => {
  const sent = [];
  const news = [];
  const g = { news, cfg: {}, broadcast: (m) => sent.push(m), stocks: null };
  const wb = new W.WiboNews(g, null);
  let t = Date.UTC(2026, 0, 5, 8);
  wb.clock = () => t;
  const add = (id, title) => {
    const a = analyze(title);
    const item = { id, title, real: true, sentiment: a.sentiment, sectors: a.sectors, analysis: a, ts: t };
    const res = wb.convert(item);
    if (res.kind !== 'still') { applyWibo(item, res, { title }); news.unshift(item); }
    return res;
  };
  const first = add('rw-a', 'Ölpreis steigt kräftig');
  assert.equal(first.kind, 'wirtschaft');
  t += 60 * 60_000;
  const second = add('rw-b', 'Rohöl verteuert sich deutlich');
  assert.equal(second.kind, 'still');
  assert.equal(second.why, 'Zusammengefasst mit früherer Meldung');
  assert.equal(second.merged.id, 'rw-a');
  assert.equal(news[0].wibo.n, 2);
  assert.ok(news[0].press.text.length > first.text.length, 'Nachtrag im Meldungstext');
  assert.ok(sent.some((m) => m.type === 'newsText' && m.id === 'rw-a'));
  // nach fünf Stunden: eigene Meldung, als Fortsetzung formuliert
  t += 4 * 60 * 60_000;
  const third = add('rw-c', 'Ölpreis zieht weiter an');
  assert.equal(third.kind, 'wirtschaft');
  assert.equal(third.fort, true);
  assert.notEqual(third.title, first.title);
  // Gegenrichtung ist eine neue Lage
  const fourth = add('rw-d', 'Ölpreis fällt deutlich');
  assert.equal(fourth.kind, 'wirtschaft');
  assert.equal(fourth.fort, false);
});

test('Gedächtnis: begrenzt, gespeichert, aus älterem Spielstand übernommen', () => {
  const m = new SentenceMemory(null);
  const t0 = Date.UTC(2026, 0, 1);
  for (let i = 0; i < MEM_MAX + 500; i++) m.add([`k${i}`], t0 + i);
  assert.ok(m.e.size <= MEM_MAX);
  assert.ok(m.seen(`k${MEM_MAX + 499}`, t0 + MEM_MAX + 500));
  // nach einer Woche vergessen
  assert.ok(!m.seen(`k${MEM_MAX + 499}`, t0 + 8 * 24 * 3_600_000));
  const snap = JSON.parse(JSON.stringify(m.snapshot()));
  const m2 = new SentenceMemory(snap);
  assert.equal(m2.e.size, m.e.size);
  // alter Spielstand (ohne mem): Schlagzeilen des Protokolls gelten als benutzt
  const log = [{ wibo: 'Ölpreis zieht kräftig an', ts: Date.now() - 3_600_000 }, { wibo: null, ts: Date.now() }];
  const wb = new W.WiboNews({ news: [], cfg: {} }, { log, stats: {} });
  assert.ok(wb.mem.seen(headKey('Ölpreis zieht kräftig an'), Date.now()));
  assert.equal(wb.snapshot().mem.v, 2);
  const wb2 = new W.WiboNews({ news: [], cfg: {} }, JSON.parse(JSON.stringify(wb.snapshot())));
  assert.ok(wb2.mem.seen(headKey('Ölpreis zieht kräftig an'), Date.now()));
});

test('Prüfung der Fassung (Sprachmodell): Namen aus dem Original, echte Welt, Zahlen, Länge, Sprache; Text', () => {
  const orig = 'EZB-Chefin Lagarde: Zinsen sinken im Juni';
  assert.equal(W.wiboIssue('Zinssenkung im Währungsraum: Kredite in Wiborien werden billiger', orig), null);
  assert.match(W.wiboIssue('Lagarde kündigt Zinssenkung in Wiborien an', orig), /Original/);
  assert.match(W.wiboIssue('Zentralbank folgt der EZB: Zinsen in Wiborien sinken', orig), /EZB|Original|verboten/);
  assert.match(W.wiboIssue('Zinsen sinken – Exporteure in Deutschland jubeln', 'Zinsen sinken'), /verboten/);
  assert.match(W.wiboIssue('Siemens-Werk in Wiborg schließt', 'Siemens schließt Werk in Görlitz'), /Original|verboten/);
  assert.match(W.wiboIssue('Zinsen in Wiborien sinken um 2 Prozent', orig), /Ziffer/);
  assert.match(W.wiboIssue('Zu kurz', orig), /kurz/);
  assert.match(W.wiboIssue('Die Zinsen in Wiborien sinken. '.repeat(6), orig), /lang/);
  assert.ok(W.wiboIssue('The central bank cuts rates and our investors are happy with the outlook', orig));
  assert.match(W.wiboIssue('Görlitzer Fabriken in Wiborien unter Druck', 'Siemens schließt Werk in Görlitz'), /Original/);
  assert.match(W.wiboIssue('Rückenwind für {firma} in Wiborg', orig), /Platzhalter/);
  // Meldungstext: zwei bis drei Sätze, gleiche Namensprüfung
  assert.equal(W.wiboTextIssue('Die Notenbank im Währungsraum senkt den Leitzins. Für Bauherren in Wiborien wird Geld günstiger.', orig), null);
  assert.match(W.wiboTextIssue('Die Notenbank im Währungsraum senkt den Leitzins. Lagarde zeigt sich mit dem Ergebnis zufrieden.', orig), /Original/);
  assert.match(W.wiboTextIssue('Ein Satz ohne Ende und ohne zweiten Satz, aber lang genug für die Prüfung hier', orig), /Sätze|Satzende/);
  assert.match(W.wiboTextIssue('Die Notenbank senkt den Leitzins um zwei Punkte. Das sind 2 Prozent weniger als vorher.', orig), /Ziffer/);
});

test('Begründungen für Spieler: keine Zitate aus dem Original, Regionen wie im Spiel', () => {
  const a = analyze('EZB senkt Leitzins');
  const r = W.publicReasons(a.reasons, 'EZB senkt Leitzins');
  assert.ok(r.length >= 1);
  for (const x of r) { assert.ok(!/„|ezb/i.test(x), x); }
  assert.deepEqual(W.publicReasons(['Investition im Ausland (USA): für Wiborien kaum Wirkung'], 'x'), ['Investition im Ausland (Übersee): für Wiborien kaum Wirkung']);
  assert.deepEqual(W.publicReasons(['„siemens … streicht“ −'], 'Siemens streicht Stellen'), []);
  assert.deepEqual(W.publicReasons(['Siemens belastet die Industrie'], 'Siemens streicht Stellen'), []);
});

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-w-'))) {
  const clock = { t: Date.now() };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  return { g, clock, dir, store };
}
const real = (id, title, extra = {}) => {
  const a = analyze(title);
  return { id, title, source: 'tagesschau – Wirtschaft', url: /^https?:/.test(id) ? id : `https://example.org/${id}`, real: true, weight: 1, sentiment: a.sentiment, sectors: a.sectors, ts: Date.now(), analysis: a, ...extra };
};

test('Spiel: Spieler bekommen nur die Fassung mit Meldungstext – kein Original, kein Link, eigene Kennung; Admin sieht beides', () => {
  const { g } = setup();
  const sent = [];
  g.broadcast = (m) => sent.push(m);
  const o0 = g.stocks.get('OEL').fair;
  g.addNews(real('https://example.org/artikel-1', 'Opec kürzt überraschend die Fördermenge'));
  const n = g.news[0];
  assert.ok(n.wibo, 'Fassung gesetzt');
  assert.match(n.id, /^rw-/);
  assert.equal(n.url, null);
  assert.match(n.title, /Petrolia-Kartell/);
  assert.ok(n.press?.text?.length >= W.TEXT_MIN, 'Meldungstext');
  assert.equal(n.press.by, 'vorlage');
  assert.equal(n.wibo.sub, 'oil');
  assert.ok(g.stocks.get('OEL').fair > o0, 'Kurswirkung wie bisher');
  const wire = JSON.stringify([g.news, sent, g.marketView?.()]);
  for (const bad of ['Opec', 'Fördermenge', 'example.org', 'artikel-1', 'tagesschau']) assert.ok(!wire.includes(bad), `${bad} beim Client`);
  const causes = JSON.stringify(g.causes.snapshot());
  assert.ok(!causes.includes('Opec'), 'Ursache ohne Original');
  assert.ok(causes.includes(n.title.slice(0, 30)));
  const adm = g.wibo.adminView();
  assert.equal(adm.items[0].title, 'Opec kürzt überraschend die Fördermenge');
  assert.equal(adm.items[0].url, 'https://example.org/artikel-1');
  assert.equal(adm.items[0].wibo, n.title);
  assert.equal(adm.items[0].text, n.press.text);
  g.addNews(real('https://example.org/artikel-1', 'Opec kürzt überraschend die Fördermenge'));
  assert.equal(g.news.filter((x) => x.wibo).length, 1);
  // weiterer Bericht zur selben Lage: angehängt, Kursursache trägt die frühere Meldung
  g.addNews(real('https://example.org/artikel-2', 'Rohöl verteuert sich deutlich'));
  assert.equal(g.news.filter((x) => x.wibo).length, 1);
  assert.equal(g.wibo.adminView().items[0].merged, n.title);
  assert.ok(!JSON.stringify(g.causes.snapshot()).includes('verteuert sich'));
});

test('Spiel: Meldung mit klarem Unterthema ohne Wirkung der Auswertung bekommt eine kleine Wirkung und eine Fassung', () => {
  const { g } = setup();
  const title = 'Ryanair streicht Flüge im Winter';
  const n = real('r1', title, { sentiment: 0, sectors: [], analysis: { topics: {}, reasons: [], relevant: false } });
  g.addNews(n);
  const shown = g.news.find((x) => x.id === W.wiboId('r1'));
  assert.ok(shown, 'übertragen');
  assert.ok(shown.sentiment < 0, 'kleine negative Stimmung');
  assert.ok(shown.sectors.includes('logistics'));
  assert.ok(!/Ryanair/i.test(shown.title + shown.press.text));
});

test('Spiel: unsichtbare Meldungen wirken auf die Kurse, erscheinen aber nirgends als Text', () => {
  const { g } = setup();
  const sent = [];
  g.broadcast = (m) => sent.push(m);
  const before = g.news.length;
  const n = real('k1', 'Zugunglück in Bayern: Ölpreis steigt nach Sperrung der Raffinerie');
  g.addNews(n);
  assert.equal(g.news.length, before, `nicht in der Liste: ${JSON.stringify(g.news[0]?.title)} ${g.news[0]?.real}`);
  assert.ok(!sent.some((m) => m.type === 'news'), 'nicht gesendet');
  assert.ok(n.affected?.length, 'aber Kurswirkung');
  const causes = JSON.stringify(g.causes.snapshot());
  assert.ok(causes.includes(W.STILL_LABEL) && !causes.includes('Bayern'));
  assert.equal(g.wibo.adminView().items[0].kind, 'still');
  g.addNews(real('k2', 'DGB kündigt konkreten Widerstand gegen AfD'));
  g.addNews(real('k3', 'Bundesliga: Leverkusen bleibt Tabellenführer'));
  assert.equal(g.news.length, before);
});

test('Sprachmodell: bekommt Thema, Richtung, Ort, Firma und Beispiele; geprüfte Fassung wird übernommen, verworfene fällt auf die Vorlage zurück', async () => {
  const { g } = setup();
  const replies = ['Zinswende im Währungsraum: Wiborgs Bauherren atmen auf', 'EZB-Zinssenkung hilft Wiborien', 'Neue Zölle treffen die Müller AG in Kesselbach'];
  const users = [];
  g.llm.canAsk = () => true;
  g.llm.askText = async (purpose, system, user, o) => { assert.equal(purpose, W.PURPOSE); assert.ok(!/ChatGPT|Claude|GPT/.test(system)); users.push(user); const t = replies.shift(); return o.validate(t, () => null) ?? null; };
  await g.wibo.submit(real('m1', 'EZB senkt den Leitzins')); g.drainNews();
  assert.equal(g.news[0].wibo.by, 'llm');
  assert.equal(g.news[0].title, 'Zinswende im Währungsraum: Wiborgs Bauherren atmen auf');
  assert.ok(g.news[0].press.text, 'Text aus den Bausteinen');
  const data = JSON.parse(users[0].split('Daten: ')[1].split('\n')[0]);
  assert.equal(data.thema, 'Zinsen');
  assert.equal(data.ort, 'im Währungsraum');
  assert.ok(Array.isArray(data.beispiele) && data.beispiele.length >= 2);
  await g.wibo.submit(real('m2', 'Fed erhöht die Zinsen erneut deutlich – Banken unter Druck')); g.drainNews();
  const n2 = g.news.find((x) => x.id === W.wiboId('m2'));
  if (n2) { assert.equal(n2.wibo.by, 'regel'); assert.ok(!/EZB/.test(n2.title)); }
  assert.ok(g.wibo.stats.verworfen >= 1, 'Antwort mit EZB verworfen');
  await g.wibo.submit(real('m4', 'Trump kündigt Strafzölle auf Stahl an')); g.drainNews();
  assert.equal(g.wibo.reject.why, 'erfundene Firma');
  let asked = 0;
  g.llm.askText = async () => { asked++; return null; };
  await g.wibo.submit(real('m3', 'Ölpreis fällt deutlich', { quiet: true })); g.drainNews();
  assert.equal(asked, 0);
});

test('Persistenz: gespeicherte echte Meldungen werden beim Laden umgeschrieben oder ausgeblendet; Gedächtnis bleibt', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-wm-'));
  const a = setup(dir);
  const old = [
    { id: 'https://example.org/a', title: 'Trump droht mit Strafzöllen auf deutsche Autos', source: 'SPIEGEL – Wirtschaft', url: 'https://example.org/a', real: true, weight: 1, sentiment: -0.4, sectors: ['auto'], ts: Date.now(), analysis: { ...analyze('Trump droht mit Strafzöllen auf deutsche Autos') } },
    { id: 'https://example.org/b', title: 'Bayern München gewinnt gegen Dortmund', source: 'ZDFheute', url: 'https://example.org/b', real: true, weight: 1, sentiment: 0, sectors: [], ts: Date.now(), analysis: { topics: {}, reasons: [] } },
    { id: 'sim-1', title: 'Maschinenbau: Auftragseingang überraschend stark gestiegen', source: 'WiBo-Ticker (simuliert)', url: null, real: false, sentiment: 0.5, sectors: ['industry'], ts: Date.now() },
  ];
  a.g.news = [...old.map((x) => ({ ...x })), ...a.g.news.filter((x) => !x.real)];
  const sym = [...a.g.stocks.keys()][0];
  a.g.causes.state.bySym[sym] = [{ day: a.g.day, items: { 'Nachricht: Trump droht mit Strafzöllen auf deutsche Autos': { lr: 0.01, ts: Date.now(), n: 1 } } }];
  a.g.wibo.log = [];
  a.g.wibo.mem.add(['h:test'], Date.now());
  a.g.flush(true);
  a.store.close?.();
  const b = setup(dir);
  const wire = JSON.stringify(b.g.news);
  for (const bad of ['Trump', 'Bayern München', 'example.org', 'SPIEGEL', 'ZDFheute']) assert.ok(!wire.includes(bad), `${bad} nach dem Laden`);
  const n = b.g.news.find((x) => x.wibo);
  assert.ok(n, 'umgeschrieben');
  assert.ok(n.press?.text, 'mit Meldungstext');
  assert.match(n.id, /^rw-/);
  assert.ok(b.g.news.some((x) => x.id === 'sim-1'), 'Spielwelt-Meldungen bleiben');
  const causes = JSON.stringify(b.g.causes.snapshot());
  assert.ok(!causes.includes('Trump'), 'Kursursache umbenannt');
  assert.ok(b.g.wibo.adminView().items.some((x) => x.title.startsWith('Trump')), 'Original für den Admin');
  assert.ok(b.g.wibo.mem.seen('h:test', Date.now()), 'Gedächtnis gespeichert');
});

test('Client: Laufband lässt Wiborien-Fassungen mitlaufen, Originale nie; Meldungstext in Liste und Lesemodus; Regionen ohne echte Länder', () => {
  const src = fs.readFileSync(new URL('../public/js/newsticker.js', import.meta.url), 'utf8');
  assert.match(src, /filter\(\(n\) => n\?\.title && \(!n\.real \|\| n\.wibo\)\)/);
  const trade = fs.readFileSync(new URL('../public/js/trade.js', import.meta.url), 'utf8');
  assert.match(trade, /const REGION_NAMES = \{[^}]*usa: 'Übersee'/);
  assert.ok(!/usa: 'USA'/.test(trade.match(/const REGION_NAMES = \{[^}]*\}/)[0]));
  assert.match(trade, /newsTextHtml\(n\)/);
  const read = fs.readFileSync(new URL('../public/js/newsread.js', import.meta.url), 'utf8');
  assert.match(read, /newsTextHtml\(n\)/);
  const press = fs.readFileSync(new URL('../public/js/press.js', import.meta.url), 'utf8');
  assert.match(press, /kiTag = \(by\) => \(by === 'ki'/, 'Vorlage ohne KI-Hinweis');
});

test('Sprachmodell: keine Anfrage für Meldungen, die ohnehin mit einer früheren Lage zusammengefasst werden', async () => {
  const { g } = setup();
  let t = Date.UTC(2026, 0, 5, 8);
  g.wibo.clock = () => t;
  let asked = 0;
  g.llm.canAsk = () => true;
  g.llm.askText = async (purpose, system, user, o) => { asked++; return o.validate('Ölpreis zieht an: Wiboriens Raffinerien rechnen neu', () => null) ?? null; };
  await g.wibo.submit(real('o1', 'Ölpreis steigt kräftig')); g.drainNews();
  assert.equal(asked, 1);
  t += 60 * 60_000;
  await g.wibo.submit(real('o2', 'Rohöl verteuert sich deutlich')); g.drainNews();
  assert.equal(asked, 1, 'Nachtrag zur selben Lage braucht keine eigene Schlagzeile');
  assert.equal(g.wibo.stats.gespart, 1);
  t += 5 * 60 * 60_000;
  await g.wibo.submit(real('o3', 'Ölpreis zieht weiter an')); g.drainNews();
  assert.equal(asked, 2, 'spätere Fortsetzung bekommt wieder eine Schlagzeile');
});
