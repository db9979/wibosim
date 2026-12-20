// Text-Werkstatt der Offline-Texte: Lernen aus Modelltexten (Platzhalter, verworfene Sätze), Freigabe/Verwerfen/
// Abschalten, Persistenz über einen Neustart, Export/Import, Bewertungen (Gewichte, Ratenbegrenzung, eine Stimme je
// Text), Schattenmodus (Paare, Grenzen), Auswertung und Varianz-Messung im Worker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import '../../test/tmpclean.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-werk-'));
const { settings } = await import('../settings.js');
const { Store } = await import('../store.js');
const { Game } = await import('../game.js');
const { OffText, REGISTRY, gebietVon, jeGebiet } = await import('./index.js');
const { Session, rng } = await import('./engine.js');
const { Werkstatt, voteFactor, LIMITS, ADMIN_VOTE } = await import('./werkstatt.js');
const { extract, templateSentence, valueIndex } = await import('./lernen.js');
const { nomen } = await import('./de.js');

Object.assign(settings.game, { rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const ID = 'popWeek';
const fresh = () => { const ot = new OffText(); const w = new Werkstatt(null, { cfg: () => settings.news, day: () => 3 }); ot.werk = w; w.g = { offtext: ot }; return { ot, w }; };
/** Variablen eines Zwecks mit Beispieldaten (über einen echten Durchlauf) */
function varsOf(w, ot, id = ID, i = 3) {
  const data = REGISTRY.get(id).def.beispiel(i);
  ot.render(id, data, { memo: false, still: true, seed: 'v' });
  return { data, v: w.lastV };
}

// ================================================================ Lernen
test('Lernen: Platzhalter für Namen, Fälle, Zahlen und Prozente; Gegenprobe ergibt den Satz', () => {
  const v = { firma: 'Nordlicht AG', gruppe: nomen('f', 'Belegschaft'), quote: 2.345, inflation: '2,3 %', kurs: 1234.5, tage: 4 };
  const r = templateSentence('Bei der Belegschaft wächst der Unmut, die Nordlicht AG meldet 2,35 % Rendite.', v);
  assert.equal(r.t, 'Bei {gruppe|dat} wächst der Unmut, die {firma} meldet {quote|pct:2} Rendite.');
  const r2 = templateSentence('Die Teuerung liegt bei 2,3 % und der Kurs bei 1.235 €.', v);
  assert.equal(r2.t, 'Die Teuerung liegt bei {inflation} und der Kurs bei {kurs|eur}.');
  // Minus und Vorzeichen
  const r3 = templateSentence('Gegenüber der Vorwoche steht ein Minus von −4 Punkten zu Buche.', { chg: -4 });
  assert.equal(r3.t, 'Gegenüber der Vorwoche steht ein Minus von {chg} Punkten zu Buche.');
  // Sonderzeichen der Regel-Syntax im Literal werden gesichert
  const r4 = templateSentence('Die Lage ist ruhig | sagt die Zeitung, und das schon länger.', {});
  assert.equal(r4.t, 'Die Lage ist ruhig \\| sagt die Zeitung, und das schon länger.');
  assert.ok(valueIndex(v).some((x) => x.path === 'gruppe' && x.filter === 'dat'));
});

test('Lernen: Sätze mit nicht ersetzbaren Namen oder Zahlen und verbotene Wendungen fallen weg', () => {
  const v = { firma: 'Nordlicht AG', wert: 3.1 };
  const cases = [
    ['Greta Kerner aus dem Hafenviertel ist mit der Lage unzufrieden.', /Name ohne Datenbezug/],
    ['Vorstand Malte Brenner sieht die Nordlicht AG gut aufgestellt.', /Name ohne Datenbezug/],
    ['Der Umsatz legte um 17,4 % zu, die Stimmung ist gut.', /Zahl ohne Datenbezug/],
    ['Auch die Firma Sonnwerk Kontor profitiert von der Entwicklung.', /Eigenname/],
    ['Der Branchenprimus KWX legt wieder zu, sagen Beobachter.', /Kürzel/],
    ['Anleger sollten jetzt kaufen, solange die Nordlicht AG günstig ist.', /Prüfung: verbotenes Wort/],
    ['Wie bei Siemens läuft das Geschäft der Nordlicht AG gut.', /Prüfung: verbotenes Wort/],
    ['Das Kursziel für die Aktie liegt deutlich über dem Stand.', /Prüfung/],
  ];
  for (const [s, re] of cases) {
    const r = templateSentence(s, v);
    assert.equal(r.t, undefined, `nicht verworfen: ${s}`);
    assert.match(r.grund, re, s);
  }
  const ex = extract('Die Nordlicht AG legt um 3,1 % zu. Greta Kerner ist begeistert. Die Stimmung bleibt freundlich, heißt es.', v);
  assert.deepEqual(ex.saetze.map((x) => x.t), ['Die {firma} legt um {wert|pct} zu.', 'Die Stimmung bleibt freundlich, heißt es.']);
  assert.equal(ex.verworfen.length, 1);
  assert.equal(ex.ganz, null, 'ganzer Text nur, wenn jeder Satz übertragbar ist');
});

test('Lernen: Modelltext über das Sprachmodell wird Vorschlag – nichts geht ohne Freigabe live', () => {
  const { ot, w } = fresh();
  const { v } = varsOf(w, ot);
  const before = w.kand.length;
  const best = v.best.g;
  w.onText('popWeek', `Rückenwind bekommen ${best.nom} vor allem durch die Lage. Die Stimmung im Land bleibt gemischt, heißt es aus den Verbänden. Bettina Novak sieht das anders.`,
    { off: { id: ID, data: {}, v } });
  const neu = w.kand.filter((k) => k.st === 'neu');
  assert.equal(neu.length - before, 2);
  assert.ok(neu.some((k) => k.t.includes('{best.g}')), JSON.stringify(neu.map((k) => k.t)));
  assert.ok(neu.every((k) => k.r === 'lernbar' && k.z === ID && k.n === 1 && k.b));
  // gleicher Satz noch einmal: Zähler statt Dublette
  w.learn(ID, 'Die Stimmung im Land bleibt gemischt, heißt es aus den Verbänden.', v);
  assert.equal(w.kand.find((k) => k.t.startsWith('Die Stimmung im Land')).n, 2);
  assert.equal(w.eigen.length, 0, 'nichts automatisch freigegeben');
  // abgeschaltetes Lernen
  settings.news.offLearn = false;
  try { w.onText('popWeek', 'Die Verbände zeigen sich insgesamt eher abwartend gegenüber der Politik.', { off: { id: ID, data: {}, v } }); } finally { settings.news.offLearn = true; }
  assert.ok(!w.kand.some((k) => k.t.startsWith('Die Verbände zeigen')));
});

test('Lernen: Größengrenze je Zweck', () => {
  const { w } = fresh();
  for (let i = 0; i < LIMITS.kandProZweck + 15; i++) w.learn(ID, `Die Lage bleibt angespannt, und zwar ${'sehr '.repeat(0)}im Bereich ${['Nord', 'Süd', 'Ost', 'West'][i % 4]}wind Variante ${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))} heute.`, {});
  assert.ok(w.kand.filter((k) => k.z === ID && k.st === 'neu').length <= LIMITS.kandProZweck);
});

// ================================================================ Freigeben, verwerfen, abschalten
test('Freigabe: gelernter Baustein erscheint als Schlusssatz, verworfener nie; Prüfung gilt auch für Bausteine', () => {
  const { ot, w } = fresh();
  const { data, v } = varsOf(w, ot);
  w.learn(ID, 'Die Stimmung im Land bleibt gemischt, heißt es aus den Verbänden. Unterm Strich bleibt die Lage unübersichtlich für alle Beteiligten.', v);
  const [a, b] = w.kand.filter((k) => k.st === 'neu');
  assert.ok(a && b);
  w.decide(b.id, { aktion: 'weg' });
  assert.throws(() => w.decide(b.id, { aktion: 'frei' }), /schon entschieden/);
  const r = w.decide(a.id, { aktion: 'frei' }, 'Adele');
  assert.equal(r.eigen.quelle, 'gelernt');
  assert.equal(r.eigen.r, 'lernbar');
  let seenA = 0, seenB = 0;
  for (let i = 0; i < 60; i++) {
    const t = ot.render(ID, data, { day: i, key: `k${i}` })?.text ?? '';
    if (t.includes('bleibt gemischt, heißt es aus den Verbänden')) seenA++;
    if (t.includes('Unterm Strich bleibt die Lage unübersichtlich')) seenB++;
  }
  assert.ok(seenA > 0, 'freigegebener Baustein kommt vor');
  assert.equal(seenB, 0, 'verworfener Baustein nie');
  // ein Baustein mit verbotener Wendung oder echtem Namen besteht die Prüfung nicht
  assert.throws(() => w.addVariant({ zweck: ID, regel: 'lernbar', t: 'Jetzt kaufen Sie am besten sofort Aktien, wir empfehlen das.' }), /Prüfung/);
  assert.throws(() => w.addVariant({ zweck: ID, regel: 'lernbar', t: 'Ganz wie bei Siemens sieht es aus, meinen die Fachleute.' }), /Prüfung/);
  assert.throws(() => w.addVariant({ zweck: ID, regel: 'lernbar', t: 'Unbekannt bleibt {gibtsnicht.feld} für alle.' }), /Prüfung/);
});

test('Eigene Variante: Syntax, Längen, Regelnamen; Vorschau ohne Speichern; Abschalten einer Variante', () => {
  const { ot, w } = fresh();
  const { data } = varsOf(w, ot);
  assert.throws(() => w.addVariant({ zweck: 'gibtsnicht', t: 'x' }), /Unbekannter Zweck/);
  assert.throws(() => w.addVariant({ zweck: ID, regel: 'a b', t: 'x' }), /Regelname/);
  assert.throws(() => w.addVariant({ zweck: ID, regel: 'unbekannteRegel', t: 'x' }), /gibt es in diesem Zweck nicht/);
  assert.throws(() => w.addVariant({ zweck: ID, regel: 'text', t: 'Offen [a|b ohne Ende' }), /Syntaxfehler/);
  assert.throws(() => w.addVariant({ zweck: ID, regel: 'text', t: 'x'.repeat(601) }), /zu lang/);
  assert.throws(() => w.addVariant({ zweck: ID, regel: 'text', t: 'Gut so.', w: 9 }), /Gewicht/);
  // Vorschau speichert nichts und zeigt den Baustein allein (geprüft)
  const pv = w.preview(ID, { n: 3, t: '[Insgesamt|Alles in allem] bleibt das Bild der Gruppen gemischt, und die Debatte geht weiter.', regel: 'lernbar' });
  assert.equal(pv.texte.length, 3);
  assert.ok(pv.baustein.proben.every((p) => p.pruefung === null), JSON.stringify(pv.baustein));
  assert.ok(pv.texte.some((x) => x.text?.includes('bleibt das Bild der Gruppen gemischt')));
  assert.equal(w.eigen.length, 0);
  // Abschalten: erste Alternative von popWeek/text wird nie mehr gewählt, wieder einschalten geht; der alte
  // Index-Schlüssel wird dabei auf die stabile Kennung umgestellt
  const key = w.migrateKey(`${ID}/text#0`);
  assert.match(key, /^popWeek\/text~[0-9a-z]+$/);
  w.setAus(`${ID}/text#0`, true);
  assert.ok(w.aus.has(key));
  for (let i = 0; i < 40; i++) {
    const r = ot.render(ID, data, { day: i, key: `a${i}` });
    assert.ok(!r.spur.includes(key), 'abgeschaltete Variante gewählt');
  }
  assert.throws(() => w.setAus('fremd/text#0', true), /Ungültige Variante/);
  assert.throws(() => w.setAus(`${ID}/text`, true), /Ungültige Variante/);
  w.setAus(key, false);
  assert.equal(w.tune(`${ID}/text`, 0, key), 1);
});

test('Persistenz: Bausteine, Vorschläge, Abschaltungen und Bewertungen überstehen einen Neustart; Export und Import', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-werk-p-'));
  const g = new Game({ store: new Store(dir), sendTo: () => {}, broadcast: () => {} });
  assert.ok(g.offwerk && g.offtext.werk === g.offwerk, 'Werkstatt hängt am Spiel');
  const w = g.offwerk;
  const { v } = varsOf(w, g.offtext);
  w.learn(ID, 'Die Stimmung im Land bleibt gemischt, heißt es aus den Verbänden.', v);
  const e = w.addVariant({ zweck: ID, regel: 'lernbar', t: '[Insgesamt|Alles in allem] bleibt das Bild der Gruppen gemischt.' }, 'Adele');
  w.setAus(`${ID}/text#1`, true);
  const k1 = w.migrateKey(`${ID}/text#1`);
  const t = g.offtext.render(ID, REGISTRY.get(ID).def.beispiel(1), { day: 1, key: 'persist' }).text;
  w.vote({ pid: 'p1', text: t, gut: false });
  g.flush(true);
  g.store.close();

  const g2 = new Game({ store: new Store(dir), sendTo: () => {}, broadcast: () => {} });
  const w2 = g2.offwerk;
  assert.equal(w2.eigen.length, 1);
  assert.equal(w2.eigen[0].t, e.t);
  assert.equal(w2.kand.length, 1);
  assert.ok(w2.aus.has(k1));
  assert.ok(w2.votes.size > 0);
  assert.ok(w2.voters.has(`p1|${w.findSpur(t).h}`), 'Stimme je Text bleibt gemerkt');
  assert.equal(g2.offtext.werk, w2);

  // Export → leere Werkstatt → Import
  const x = JSON.parse(JSON.stringify(w2.exportData()));
  assert.equal(x.format, 'wibosim-offtext-werkstatt');
  assert.equal(x.bausteine.length, 1);
  const w3 = new Werkstatt(null, { cfg: () => settings.news });
  const res = w3.importData({ ...x, bausteine: [...x.bausteine, { zweck: ID, regel: 'text', t: 'Kaputt [a|b' }, { zweck: 'gibtsnicht', regel: 'text', t: 'Gut.' }] });
  assert.equal(res.neu, 1);
  assert.equal(res.uebersprungen, 2);
  assert.equal(res.fehler.length, 2);
  assert.ok(w3.aus.has(k1));
  assert.deepEqual([...w3.votes.keys()].sort(), [...w2.votes.keys()].sort());
  assert.throws(() => w3.importData({ format: 'anders' }), /Keine Werkstatt-Datei/);
  // ersetzen: vorher leeren
  const res2 = w3.importData({ format: 'wibosim-offtext-werkstatt', bausteine: [], aus: [] }, { ersetzen: true });
  assert.equal(res2.neu, 0);
  assert.equal(w3.eigen.length, 0);
  assert.equal(w3.aus.size, 0);
  g2.store.close();
});

// ================================================================ Bewertungen
test('Bewertungen: Gewichte (nie null), eine Stimme je Text, Ratenbegrenzung, Admin-Stimme zählt mehr', () => {
  assert.equal(voteFactor(0, 0), 1);
  assert.ok(voteFactor(0, 5) < 1 && voteFactor(0, 5) >= 0.3);
  assert.equal(voteFactor(0, 1000), 0.3, 'nie null');
  assert.ok(voteFactor(4, 0) > 1 && voteFactor(100, 0) <= 1.6);

  const { ot, w } = fresh();
  const data = REGISTRY.get(ID).def.beispiel(2);
  const r = ot.render(ID, data, { day: 1, key: 'bew' });
  assert.ok(Array.isArray(r.spur) && r.spur.length > 0, 'Spur im Ergebnis');
  assert.ok(!Object.keys(r).includes('spur'), 'Spur nicht aufzählbar (nicht im Spielstand)');
  assert.ok(!JSON.stringify(r).includes('spur'));
  const res = w.vote({ pid: 'p1', text: r.text, gut: false });
  assert.ok(res.varianten > 0);
  const k = w.findSpur(r.text).k[0];
  assert.deepEqual(w.votes.get(k), [0, 1]);
  assert.match(k, /~[0-9a-z]+$/, 'stabile Kennung in der Spur');
  assert.ok(w.tune('anders', 99, k) < 1);
  assert.throws(() => w.vote({ pid: 'p1', text: r.text, gut: true }), /schon bewertet/);
  // ein Satz des Textes reicht (Module kürzen oder setzen Texte zusammen)
  const first = r.text.split(/(?<=[.!?])\s+/).find((s) => s.length > 30);
  w.vote({ pid: 'p2', text: `Vorspann. ${first}`, gut: true });
  assert.throws(() => w.vote({ pid: 'p3', text: 'Diesen Text gab es nie im Spiel, das ist frei erfunden.', gut: true }), /nicht \(mehr\) bewerten/);
  assert.throws(() => w.vote({ pid: 'p3', text: r.text, gut: 'ja' }), /Bewertung fehlt/);
  // Admin-Stimme
  w.vote({ pid: 'admin:a', text: r.text, gut: true, admin: true });
  assert.equal(w.votes.get(k)[0], 1 + ADMIN_VOTE);
  // Ratenbegrenzung je Spieler
  const texts = [];
  for (let i = 0; i < LIMITS.rateMax + 3; i++) texts.push(ot.render(ID, REGISTRY.get(ID).def.beispiel(i + 10), { day: 2 + i, key: `r${i}` }).text);
  let ok = 0, limited = 0;
  for (const t of texts) { try { w.vote({ pid: 'spam', text: t, gut: false }); ok++; } catch (e) { if (/Zu viele/.test(e.message)) limited++; } }
  assert.ok(ok <= LIMITS.rateMax);
  assert.ok(limited >= 3);
});

test('Bewertungen: schlecht bewertete Varianten werden seltener gewählt, gut bewertete etwas öfter', () => {
  const rules = (name) => (name === 'r' ? ['alpha', 'beta', 'gamma'] : undefined);
  const count = (tune) => {
    const n = { alpha: 0, beta: 0, gamma: 0 };
    for (let i = 0; i < 3000; i++) n[new Session({ rules, v: {}, rand: rng(i * 7 + 1), where: 'x', tune }).rule('r')]++;
    return n;
  };
  const base = count(null);
  const w = new Werkstatt();
  w.votes.set('x/r#0', [0, 12]);   // alpha schlecht
  w.votes.set('x/r#2', [6, 0]);    // gamma gut
  const tuned = count((s, i) => w.tune(s, i));
  assert.ok(tuned.alpha < base.alpha * 0.6, JSON.stringify({ base, tuned }));
  assert.ok(tuned.alpha > 0, 'nie ganz weg ohne Abschalten');
  assert.ok(tuned.gamma > base.gamma, JSON.stringify({ base, tuned }));
  // abgeschaltet: nie; alle abgeschaltet: Abschaltung wirkt nicht (Text bleibt möglich)
  w.aus.set('x/r#1', 1);
  assert.equal(count((s, i) => w.tune(s, i)).beta, 0);
  w.aus.set('x/r#0', 1); w.aus.set('x/r#2', 1);
  const all = count((s, i) => w.tune(s, i));
  assert.ok(all.alpha + all.beta + all.gamma === 3000 && all.alpha > 0);
});

// ================================================================ Stabile Kennungen, Umstellung, Spuren über Neustarts
test('Stabile Kennungen: eingefügte Alternativen verschieben Bewertungen und Abschaltungen nicht', () => {
  const v1 = { r: ['alpha', 'beta [eins|zwei] ende', 'gamma'] };
  const v2 = { r: ['neu davor', 'alpha', 'noch neuer', 'beta [eins|zwei] ende', 'gamma'] };
  /** Kennung je gewähltem Text (Regel-Alternative und Alternative im Satz) */
  const ids = (rules) => {
    const out = new Map();
    for (let i = 0; i < 400; i++) {
      const s = new Session({ rules: (n) => rules[n], v: {}, rand: rng(i * 13 + 5), where: 'x' });
      const t = s.rule('r');
      for (const p of s.picks) out.set(p.site.includes('@') ? `${t}|inline` : t.replace(/ \S+ ende$/, ''), p.id);
    }
    return out;
  };
  const a = ids(v1), b = ids(v2);
  for (const t of ['alpha', 'beta', 'gamma', 'beta eins ende|inline', 'beta zwei ende|inline']) {
    assert.ok(a.get(t) && a.get(t) === b.get(t), `${t}: ${a.get(t)} / ${b.get(t)}`);
  }
  assert.notEqual(a.get('beta eins ende|inline'), a.get('beta zwei ende|inline'));
  // Bewertung und Abschaltung hängen an der Kennung: auch nach dem Einfügen trifft es dieselbe Alternative
  const w = new Werkstatt();
  w.votes.set(a.get('alpha'), [0, 30]);
  w.aus.set(a.get('gamma'), 1);
  const count = (rules) => {
    const n = {};
    for (let i = 0; i < 2000; i++) { const t = new Session({ rules: (x) => rules[x], v: {}, rand: rng(i * 7 + 1), where: 'x', tune: (s2, j, k) => w.tune(s2, j, k) }).rule('r'); n[t.split(' ')[0]] = (n[t.split(' ')[0]] ?? 0) + 1; }
    return n;
  };
  for (const rules of [v1, v2]) {
    const n = count(rules);
    assert.equal(n.gamma ?? 0, 0, 'abgeschaltete Variante kommt nie');
    assert.ok((n.alpha ?? 0) < (n.beta ?? 0) * 0.6, JSON.stringify(n));
  }
});

test('Umstellung: alte Index-Schlüssel (Regel, verschachtelt, im Satz) werden beim Laden einmal zur stabilen Kennung', () => {
  // jede Auswahl der Maschine meldet Stelle, Index und Kennung: der alte Schlüssel muss genau auf die Kennung führen
  const w = new Werkstatt();
  const seen = [];
  const ot = new OffText();
  ot.werk = { rules: (id, n, b) => b, tune: (site, i, key) => { seen.push([site, i, key]); return 1; }, anhang: () => 0, observe: () => {} };
  for (const id of ['popWeek', 'coach.notiz', 'mktBericht', 'pressPaper.kommentar', 'coachHilfe.antwort', 'firmWeek.aufmacher']) {
    if (!REGISTRY.has(id)) continue;
    for (let i = 0; i < 6; i++) ot.render(id, REGISTRY.get(id).def.beispiel(i), { day: i, key: `mig${i}`, memo: false });
  }
  const arten = { regel: 0, verschachtelt: 0, satz: 0 };
  let n = 0;
  for (const [site, i, key] of seen) {
    if (!key || site.includes('/$') || site.includes('/+')) continue;
    const rest = site.slice(site.indexOf('/') + 1);
    arten[rest.includes('@') ? 'satz' : rest.includes('.') ? 'verschachtelt' : 'regel']++;
    assert.equal(w.migrateKey(`${site}#${i}`), key, `${site}#${i}`);
    n++;
  }
  assert.ok(n > 200 && arten.regel > 0 && arten.satz > 0, JSON.stringify(arten));
  // Laden eines alten Spielstands: Schlüssel umgestellt, Stimmen gleicher Varianten zusammengezählt, einmalig
  const [site, i, key] = seen.find(([s2]) => s2.includes('@'));
  const alt = new Werkstatt({ v: 1, votes: { [`${site}#${i}`]: [1, 4], [key]: [2, 0], 'popWeek/gibtsnicht#3': [0, 1] }, aus: { 'popWeek/text#0': 5 } });
  assert.deepEqual(alt.votes.get(key), [3, 4]);
  assert.ok(alt.aus.has(alt.migrateKey('popWeek/text#0')));
  assert.deepEqual(alt.votes.get('popWeek/gibtsnicht#3'), [0, 1], 'nicht zuzuordnen: bleibt als Rückfall');
  assert.deepEqual(alt.migriert, { umgestellt: 2, rueckfall: 1 });
  const snap = JSON.parse(JSON.stringify(alt.snapshot()));
  assert.equal(snap.v, 2);
  const wieder = new Werkstatt(snap);
  assert.equal(wieder.migriert, undefined, 'nur einmal umgestellt');
  assert.deepEqual(wieder.votes.get(key), [3, 4]);
  // Rückfall: ein alter Index-Schlüssel wirkt weiter, wenn es keine Kennung gibt
  assert.ok(alt.tune('popWeek/gibtsnicht', 3, null) < 1);
});

test('Spuren überstehen einen Neustart (die letzten Texte, kompakt); Kennung für den Daumen; markieren', () => {
  const { ot, w } = fresh();
  const texte = [];
  for (let i = 0; i < 12; i++) texte.push(ot.render(ID, REGISTRY.get(ID).def.beispiel(i), { day: i, key: `neu${i}` }).text);
  const snap = JSON.parse(JSON.stringify(w.snapshot()));
  assert.ok(snap.sp?.k.length > 0 && snap.sp.e.length === 12);
  assert.ok(JSON.stringify(snap.sp).length < 12 * 1500, `Spuren zu groß: ${JSON.stringify(snap.sp).length}`);
  const w2 = new Werkstatt(snap, { cfg: () => settings.news, day: () => 3 });
  const res = w2.vote({ pid: 'p1', text: texte[0], gut: false });
  assert.ok(res.varianten > 0, 'Text von vor dem Neustart bewertbar');
  const sp = w2.findSpur(texte[3]);
  assert.deepEqual(sp.k, w.findSpur(texte[3]).k);
  // Kennung statt Text (der Client schickt sie mit)
  assert.equal(w2.vote({ pid: 'p2', id: sp.h, text: 'anders angezeigt', gut: true }).zweck, ID);
  // Grenze: nur die letzten LIMITS.spurenSave Texte
  const viele = new Werkstatt(null);
  for (let i = 0; i < LIMITS.spurenSave + 40; i++) viele.observe({ id: ID, data: {}, ctx: { still: true }, out: { text: `Das ist der erfundene Probetext ${[...String(i)].map((c) => 'abcdefghij'[c]).join('')} für die Spuren.`, spur: [`${ID}/text~a${i}`] } });
  assert.equal(viele.snapshot().sp.e.length, LIMITS.spurenSave);
  // Markieren: nur Offline-Texte mit Spur, nie Modelltexte; gespeicherte Objekte bleiben unverändert
  const box = { a: { text: texte[1], by: 'vorlage' }, b: { text: 'Ein Text ohne jede Spur in der Werkstatt, frei erfunden.', by: 'vorlage' },
    c: { text: texte[2], by: 'ki' }, liste: [{ paras: texte[4].split(/(?<=\.)\s+/), by: 'vorlage' }], d: { text: 'Notiz vom Modell, ganz anders.', by: 'ki', markt: texte[5] } };
  const m = w.markiere(box);
  assert.equal(m.a.offId.text, w.findSpur(texte[1]).h);
  assert.equal(m.b.offId, undefined);
  assert.equal(m.c.offId, undefined);
  assert.ok(m.liste[0].offId.paras);
  assert.ok(m.d.offId.markt && !m.d.offId.text, 'Marktbericht der Notiz bleibt bewertbar');
  assert.equal(box.a.offId, undefined, 'Original unverändert');
  assert.equal(w.markiere(box, { filter: () => false }).a.offId, undefined);
});

// ================================================================ Schattenmodus und Auswertung
test('Schattenmodus: Paare Modelltext/Offline-Text je Zweck, Ringpuffer mit Grenze; aus = keine Paare', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-werk-s-'));
  const g = new Game({ store: new Store(dir), sendTo: () => {}, broadcast: () => {} });
  const w = g.offwerk;
  const data = REGISTRY.get(ID).def.beispiel(4);
  const backend = { stats: { lastError: null }, chat: async () => ({ text: 'Die Stimmung der Gruppen geht weit auseinander, die Lage bleibt insgesamt gemischt und unübersichtlich für alle Beteiligten im Land.' }) };
  g.llm.setBackend(backend);
  g.llm.purpose('popWeek', { label: 'Stimmungsbericht', perHour: 1000 });   // Stundenbudget für den Test
  const ask = async () => {
    g.offtext.render(ID, data, { day: g.day, key: `s${Math.random()}` });
    return g.llm.askText('popWeek', 'System', 'Daten', { minLen: 20 });
  };
  settings.news.offShadow = false;
  assert.ok(await ask());
  assert.equal((w.proben.popWeek ?? []).length, 0, 'Schattenmodus aus: keine Paare');
  settings.news.offShadow = true;
  try {
    for (let i = 0; i < LIMITS.proben + 3; i++) assert.ok(await ask());
    // ohne vorab erzeugten Offline-Text: Paar mit Grund
    w.last.clear();
    await g.llm.askText('popWeek', 'System', 'Daten', { minLen: 20 });
    // Funktion ohne Offline-Zweck
    await g.llm.askText('nurModell', 'System', 'Daten', { minLen: 20 });
  } finally { settings.news.offShadow = false; }
  const list = w.proben.popWeek;
  assert.equal(list.length, LIMITS.proben);
  assert.match(list[0].grund, /keine Daten/);
  const p = list[1];
  assert.equal(p.zweck, ID);
  assert.ok(p.ki.includes('Stimmung der Gruppen'));
  assert.ok(p.off && p.off.length > 50, 'Offline-Text mit denselben Daten');
  assert.match(w.proben.nurModell[0].grund, /kein Offline-Zweck/);
  // Detailansicht zeigt die Paare, Auswertung zählt Modell- und Offline-Texte
  assert.equal(w.detail(ID).proben.length, LIMITS.proben);
  const rep = w.report(7);
  const ki = rep.zwecke.find((r) => r.art === 'sprachmodell' && r.zweck === 'popWeek');
  const off = rep.zwecke.find((r) => r.art === 'offline' && r.zweck === ID);
  assert.ok(ki.texte >= LIMITS.proben && off.texte >= LIMITS.proben);
  assert.ok(ki.eroeffnungWdh > 0.5, 'immer gleicher Satzanfang fällt auf');
  assert.equal(ki.pruefFehler, 0);
  w.onText('popWeek', 'Die Lage bleibt die die gleiche für alle hier im Land.', {});
  assert.equal(w.report(7).zwecke.find((r) => r.art === 'sprachmodell' && r.zweck === 'popWeek').pruefFehler, 1, 'Prüffehler im Modelltext gezählt');
  assert.ok(rep.ohneOffline.some((x) => x.zweck === 'nurModell'));
  assert.deepEqual(rep.ohneOffline.map((x) => x.zweck), ['nurModell'], 'jeder Zweck des Spiels hat einen Offline-Text (auch firmpressecheck, npcRssCheck, polVorlage)');
  // Ersatztexte je Bereich: popWeek gehört zu Gebiet B, „nurModell“ zu keinem Bestand
  const gb = rep.gebiete.find((x) => x.gebiet === 'b');
  assert.ok(gb && gb.ersatz >= LIMITS.proben && gb.modell >= LIMITS.proben && gb.anteilErsatz > 0 && gb.anteilErsatz < 1, JSON.stringify(rep.gebiete));
  assert.match(gb.name, /Politik/);
  assert.ok(rep.gebiete.some((x) => x.gebiet === 'ohne'));
  // Diagnose-Abschnitt
  const d = w.diag();
  assert.ok(d.auswertung.zwecke.length && d.schatten.some((x) => x.zweck === 'popWeek'));
  g.store.close();
});

test('Auswertung im Modus „nur Offline-Texte“: gezählt werden die tatsächlich erzeugten Texte und Ausfälle', () => {
  const { ot, w } = fresh();
  const data = REGISTRY.get(ID).def.beispiel(5);
  for (let i = 0; i < 6; i++) ot.render(ID, data, { day: 3, key: `o${i}` });
  w.observe({ id: ID, fail: true, ctx: { day: 3 } });
  const r = w.report(7);
  const row = r.zwecke.find((x) => x.zweck === ID);
  assert.equal(row.texte, 6);
  assert.equal(row.ausfall, 1);
  assert.equal(row.vorlageNotfall, 1);
  assert.ok(row.neueSaetze > 0.5);
  assert.deepEqual(r.abgelehnt, [{ zweck: ID, ausfall: 1 }]);
  assert.deepEqual(r.gebiete.map((x) => [x.gebiet, x.ersatz, x.anteilErsatz]), [[REGISTRY.get(ID).areaKey, 6, 1]], 'nur Offline: Anteil Ersatz 100 %');
});

test('Ersatztexte je Bereich: Zuordnung von Offline- und Modell-Zwecken zu den Gebieten', () => {
  assert.equal(gebietVon('popWeek').key, 'b');
  assert.equal(gebietVon('stagePolitics.rede').key, 'b');
  assert.equal(gebietVon('coach').key, 'c');
  assert.equal(gebietVon('pressNews').key, 'a');
  assert.equal(gebietVon('firmbrief').key, 'd');
  assert.equal(gebietVon('gibtEsNicht').key, 'ohne');
  const r = jeGebiet([{ zweck: 'popWeek', ersatz: 3, modell: 1 }, { zweck: 'popAsk', ersatz: 1, modell: 3 }, { zweck: 'coach', ersatz: 0, modell: 2 }]);
  assert.deepEqual(r.map((x) => [x.gebiet, x.ersatz, x.modell, x.anteilErsatz]), [['b', 4, 4, 0.5], ['c', 0, 2, 0]]);
});

test('Varianz-Messung läuft im Worker mit den Bausteinen der Werkstatt', { timeout: 60_000 }, async () => {
  const w = new Werkstatt(null, { cfg: () => ({}) });
  const r = w.startVarianz({ ids: [ID, 'gibtsnicht'], n: 20 });
  assert.equal(r.gesamt, 1);
  assert.throws(() => w.startVarianz({ ids: [ID] }), /läuft schon/);
  const vr = await w.waitVarianz();
  assert.equal(vr.rows.length, 1);
  assert.equal(vr.rows[0].id, ID);
  assert.ok(vr.rows[0].distinct > 0 && vr.rows[0].n === 20, JSON.stringify(vr.rows[0]));
  assert.ok(w.overview().zwecke.find((z) => z.id === ID).varianz);
});

test('Schattenmodus aus echten Modulen: Meldungstext, Zeitung und Rivalen-Lagebild liefern Paare mit Offline-Text', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-werk-m-'));
  Object.assign(settings.game, { rivalsEnabled: true, rivalsTarget: 4, rivalsMin: 1, rivalsInLeagues: false });
  const g = new Game({ store: new Store(dir), sendTo: () => {}, broadcast: () => {} });
  const w = g.offwerk;
  const backend = {
    stats: { lastError: null },
    chat: async (msgs) => {
      const sys = String(msgs[0]?.content ?? '');
      if (String(msgs.at(-1)?.content ?? '').includes('Schätze die Lage')) return { mood: 0.2, risk: 0.5, sectors: {}, assets: {}, note: 'Ich bleibe ruhig und sehe mir die Lage in aller Ruhe an.' };
      if (sys.includes('Meldungstexte')) return { text: 'Die Meldung sorgt auf dem Parkett für Gesprächsstoff, die Anleger schauen jetzt sehr genau hin.' };
      return { text: 'Ein Handelstag mit vielen Facetten: Die Händler sprachen von einem lebhaften Geschäft, das Bild blieb insgesamt gemischt und spannend.' };
    },
  };
  g.llm.setBackend(backend);
  for (const p of ['pressNews', 'pressPaper', 'rivalen']) g.llm.purpose(p, { label: p, perHour: 1000 });
  settings.news.offShadow = true;
  try {
    // (1) Meldungstext: Offline-Text entsteht nur bei Ausfall – die Daten kommen ausdrücklich mit (askText o.off)
    const s = [...g.stocks.values()].find((x) => x.kind === 'stock' && !x.delisted);
    g.addNews({ id: `earn-w1-${s.symbol}`, title: `${s.name}: Quartal über den Erwartungen`, source: 'Unternehmensmeldung', real: false, sentiment: 0.4, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
    await g.press.onNews(g.news.find((n) => n.id === `earn-w1-${s.symbol}`));
    // (2) Zeitung: jeder Teil wird einzeln bestellt; die Daten kommen über die Vorlage (Offline-Text) oder ausdrücklich
    g.press.publish({ kind: 'abend' });
    await g.press.ready;
    // (3) Rivalen-Lagebild (JSON-Antwort): Notiz als Modelltext, Offline-Lagebild aus denselben Daten
    await g.rivals.ensure();
    g.rivals.mind.setLlm(g.llm);
    const r = g.rivals.active()[0];
    assert.ok(r, 'ein Rivale');
    await g.rivals.mind.requestView(r);
  } finally { settings.news.offShadow = false; settings.game.rivalsEnabled = false; }
  const paar = (purpose, id) => (w.proben[purpose] ?? []).find((x) => (!id || x.zweck === id) && x.off);
  const news = paar('pressNews', 'pressNews');
  assert.ok(news, `Meldungstext: ${JSON.stringify(w.proben.pressNews)}`);
  assert.ok(news.ki.includes('Gesprächsstoff') && news.off.length > 40);
  const paper = (w.proben.pressPaper ?? []);
  assert.ok(paper.length >= 2, 'Zeitungsteile');
  assert.ok(paper.filter((x) => x.off).length >= 2, `Zeitung: ${JSON.stringify(paper.map((x) => [x.zweck, x.grund]))}`);
  assert.ok(paper.some((x) => x.zweck === 'pressPaper.markt' && x.off), 'Marktbericht mit Daten');
  assert.ok(!paper.some((x) => /keine Daten/.test(x.grund ?? '')), 'kein „keine Daten“');
  const riv = paar('rivalen', 'rivalen.lagebild');
  assert.ok(riv, `Lagebild: ${JSON.stringify(w.proben.rivalen)}`);
  assert.ok(riv.ki.includes('ruhig') && riv.off.length > 20);
  g.store.close();
});

test('Paarung: zusammengesetzte Vorlage findet den Offline-Text, feste Vorlage rät nicht über offCtx, off: false', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-werk-p-'));
  const g = new Game({ store: new Store(dir), sendTo: () => {}, broadcast: () => {} });
  const w = g.offwerk;
  g.llm.setBackend({ stats: { lastError: null }, chat: async () => ({ text: 'Die Stimmung der Gruppen geht weit auseinander, die Lage bleibt insgesamt gemischt und unübersichtlich.' }) });
  g.llm.purpose('popWeek', { label: 'Stimmungsbericht', perHour: 1000 });
  const data = REGISTRY.get(ID).def.beispiel(6);
  settings.news.offShadow = true;
  try {
    // (1) Vorlage = Offline-Text mit Zusatz („Name: Text“, mehrere Absätze): Daten über den enthaltenen Text
    const r = g.offtext.render(ID, data, { day: g.day, key: 'teil' });
    w.last.clear();
    await g.llm.askText('popWeek', 'System', 'Daten', { minLen: 20, template: `Vorspann: ${r.text}\n\nNachsatz der Redaktion.` });
    assert.equal(w.proben.popWeek[0].zweck, ID, JSON.stringify(w.proben.popWeek[0]));
    // (2) feste Vorlage (kein Offline-Text): kein Raten über den eben erzeugten Text desselben Zwecks
    g.offtext.render(ID, data, { day: g.day, key: 'frisch' });
    await g.llm.askText('popWeek', 'System', 'Daten', { minLen: 20, template: 'Eine feste Vorlage, die nie aus der Textmaschine kam, mit genug Zeichen.' });
    assert.equal(w.proben.popWeek[0].zweck, null);
    assert.match(w.proben.popWeek[0].grund, /feste Vorlage/);
    // (3) ausdrücklich ohne Offline-Text
    await g.llm.askText('popWeek', 'System', 'Daten', { minLen: 20, off: false });
    assert.match(w.proben.popWeek[0].grund, /feste Vorlage/);
    // (4) ohne Vorlage gilt weiter der eben erzeugte Text (offCtx)
    g.offtext.render(ID, data, { day: g.day, key: 'ctx' });
    await g.llm.askText('popWeek', 'System', 'Daten', { minLen: 20 });
    assert.equal(w.proben.popWeek[0].zweck, ID);
  } finally { settings.news.offShadow = false; }
  g.store.close();
});

test('Schattenmodus aus echten Modulen: Tagesnotiz, Urkunde, Turnierbericht, Vorprüfung und Firmen-Coach bringen ihre Daten ausdrücklich mit', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-werk-x-'));
  const g = new Game({ store: new Store(dir), sendTo: () => {}, broadcast: () => {} });
  const w = g.offwerk;
  const seen = [];
  g.llm.setBackend({
    stats: { lastError: null },
    chat: async (msgs) => {
      const sys = String(msgs[0]?.content ?? '');
      seen.push(sys.slice(0, 60));
      if (sys.includes('gemeldete private Nachricht')) return { text: 'belaestigung: Die Nachricht droht dem Empfänger.' };
      return { text: 'Ein ruhiger Text mit vielen Facetten, der das Bild sachlich und freundlich zusammenfasst, ohne etwas zu erfinden.' };
    },
  });
  for (const p of ['coach', 'spUrkunde', 'spSpielbericht', 'spMeldungscheck', 'spBeispiel']) g.llm.purpose(p, { label: p, perHour: 1000 });
  const ps = [];
  for (const n of ['Hanna', 'Ivo', 'Jule', 'Kai', 'Lotte']) ps.push((await g.register({ name: n, password: 'geheim123' })).player);
  settings.news.offShadow = true;
  try {
    // Tagesnotiz: früher paarte offCtx den gleich danach erzeugten Marktbericht (gleicher Modell-Zweck „coach“)
    g.coach.note(ps[0], { fresh: true });
    // Vorprüfung: Befund der Musterprüfung als Daten
    g.pai.reportCheck(7, { text: 'Ich weiß wo du wohnst.', reason: 'Drohung', before: [] });
    // Turnierbericht: Vorlage ist der feste Satz, die Daten kommen ausdrücklich mit
    g.pai.tourReport({ id: 't1', name: 'Herbstpokal', modeName: 'Klassisch', winnerName: 'Hanna', totalRounds: 1, rounds: [[{ aName: 'Hanna', bName: 'Ivo', winnerName: 'Hanna', aReturn: 2.5, bReturn: 1.2 }]] });
    await g.pai.settle();
    await new Promise((r) => setTimeout(r, 50));
  } finally { settings.news.offShadow = false; }
  const coach = w.proben.coach ?? [];
  assert.ok(coach.length, `Tagesnotiz: ${JSON.stringify(seen)}`);
  assert.equal(coach[0].zweck, 'coach.notiz', JSON.stringify(coach[0]));
  assert.ok(coach[0].off, 'Offline-Tagesnotiz zum Vergleich');
  const chk = w.proben.spMeldungscheck ?? [];
  assert.equal(chk[0]?.zweck, 'spMeldungscheck', JSON.stringify(chk));
  assert.match(chk[0].off, /Belästigung/);
  assert.equal(g.pai.hint(7).by, 'ki', 'Modell ersetzt den Hinweis der Musterprüfung');
  const tour = w.proben.spSpielbericht ?? [];
  assert.equal(tour[0]?.zweck, 'spSpielbericht.turnier', JSON.stringify(tour));
  const alle = Object.values(w.proben).flat();
  assert.ok(!alle.some((x) => /keine Daten/.test(x.grund ?? '')), JSON.stringify(alle.filter((x) => x.grund).map((x) => [x.zweck, x.grund])));
  g.store.close();
});

test('Auswertung: Neuaufbau mit gleichem Seed (Coach-Tipp mit neuen Zahlen) zählt einmal; Vorversuch ist kein Ausfall', () => {
  const { ot, w } = fresh();
  const id = 'coachTipp.klumpen';
  const def = REGISTRY.get(id).def;
  // derselbe Tipp (gleicher Seed) wird bei jeder Aktualisierung neu gerendert – vorher zählte jede als eigener Text mit
  // gleicher Eröffnung (95 % Wiederholung in der Statistik)
  for (let i = 0; i < 5; i++) ot.render(id, def.beispiel(i), { day: 3, seed: 'p1|3|klumpen', memo: false });
  for (let i = 0; i < 3; i++) ot.render(id, def.beispiel(i), { day: 3, seed: `p${i + 2}|3|klumpen`, memo: false });
  const row = w.report(7).zwecke.find((x) => x.zweck === id);
  assert.equal(row.texte, 4, 'je Seed ein Text');
  w.observe({ id: ID, fail: true, ctx: { day: 3, vorversuch: true } });
  assert.equal(w.report(7).zwecke.find((x) => x.zweck === ID), undefined, 'gescheiterter Vorversuch zählt nicht als Ausfall');
  w.observe({ id: ID, fail: true, ctx: { day: 3 } });
  assert.equal(w.report(7).zwecke.find((x) => x.zweck === ID).ausfall, 1);
});
