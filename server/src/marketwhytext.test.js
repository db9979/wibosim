// Marktanalyse in Klartext (marketwhytext.js): Sätze je Aktie mit richtigen Vorzeichen, größter Treiber zuerst, keine
// Widersprüche; Wirkungskette, Tagesfazit, Einordnung gegen die übliche Schwankung – und im Spiel: Felder der
// Spielerfassung, eigene Depotwerte nur für das eigene Konto.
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
const K = await import('./marketwhytext.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const num = (t) => Number(t.replace('−', '-').replace('+', '').replace(/\./g, '').replace(',', '.'));
/** Prozentangaben in Klammern je Satz: [{sentence, vals[]}] – „zusammen −3,4 %“ zählt als Summe */
function parts(text) {
  return text.split(/(?<=\.)\s+(?=[A-ZÄÖÜ])/).map((sentence) => ({ sentence, vals: [...sentence.matchAll(/\(([^()]*?)([+−±][\d.,]+) %\)/g)].map((m) => num(m[2])) }));
}
const UPV = /\b(steigt|legt (vor allem )?zu|zulegt|gewinnt)\b/;
const DOWNV = /\b(fällt|gibt (vor allem )?nach|nachgibt|verliert)\b/;

/** Prüft einen Satz gegen seine Zerlegung: Richtung, Vorzeichen, Reihenfolge, keine Widersprüche */
function check(s, text) {
  assert.doesNotMatch(text, /undefined|NaN|null|\[object|\s{2,}| ,|\.\./, text);
  assert.ok(text.length > 30 && text.length < 600, text);
  const name = K.shortName(s.name);
  assert.ok(text.startsWith(name) || text.startsWith(`Dass ${name}`), `beginnt mit dem Namen: ${text}`);
  const ps = parts(text);
  if (Math.abs(s.change) < 0.15) { assert.match(ps[0].sentence, /bewegt sich kaum/); return; }
  const dir = Math.sign(s.change);
  const first = ps[0].sentence;
  // Verb des ersten Satzes passt zur Richtung, die Gegenrichtung kommt für die Aktie nicht vor
  // (Nebensätze beschreiben das Ereignis – „weil der Ölpreis steigt“ – und dürfen eine andere Richtung haben)
  const verb = first.replace(/^Dass /, '').slice(name.length).split(/,| –/)[0];
  assert.match(verb, dir > 0 ? UPV : DOWNV, `Verb passt zur Richtung: ${text}`);
  assert.doesNotMatch(verb, dir > 0 ? DOWNV : UPV, `kein Widerspruch im ersten Satz: ${text}`);
  // Treiber in Richtung der Bewegung: gleiche Vorzeichen, absteigend; Gegenkräfte nur in „gestützt/gebremst“-Sätzen
  const sameVals = [], counterVals = [];
  for (const p of ps) {
    if (/gestützt|gebremst/i.test(p.sentence)) {
      for (const v of p.vals) { assert.equal(Math.sign(v), -dir, `Gegenkraft mit Gegenvorzeichen: ${text}`); counterVals.push(v); }
      assert.match(p.sentence, dir > 0 ? /gebremst/i : /gestützt/i, `bremst bei Anstieg, stützt bei Rückgang: ${text}`);
    } else for (const v of p.vals) { assert.equal(Math.sign(v), dir, `Treiber mit Vorzeichen der Bewegung: ${text}`); sameVals.push(v); }
  }
  assert.ok(sameVals.length >= 1, `mindestens ein Treiber genannt: ${text}`);
  for (let i = 1; i < sameVals.length; i++) assert.ok(Math.abs(sameVals[i]) <= Math.abs(sameVals[i - 1]) + 1e-9, `größter Treiber zuerst: ${text}`);
  // der erste Treiber ist der größte in Richtung der Bewegung
  const ds = K.drivers(s).filter((d) => Math.sign(d.v) === dir);
  assert.ok(Math.abs(Math.abs(sameVals[0]) - Math.abs(ds[0].v)) < 0.051, `erster Treiber = größter (${ds[0].v}): ${text}`);
  // Gegenkräfte stehen am Ende
  const lastSame = ps.findLastIndex((p) => p.vals.length && !/gestützt|gebremst/i.test(p.sentence));
  const firstCounter = ps.findIndex((p) => /gestützt|gebremst/i.test(p.sentence));
  if (firstCounter >= 0) assert.ok(firstCounter > lastSame, `Gegenkräfte zuletzt: ${text}`);
  assert.ok(counterVals.length <= 1);
}

const KRMA = { name: 'Kaufrausch Retail AG', symbol: 'KRMA', sector: 'consumer', change: -4.5, markt: 0.9, branche: 0, idio: -2.0, causes: [
  { label: 'Meldung „Einzelhandel meldet Umsatzrückgang“', pct: -1.6, theme: 'konsum', ev: -1, isNews: true },
  { label: 'Meldung „Kauflaune sinkt im Herbst“', pct: -1.1, theme: 'konsum', ev: -1, isNews: true },
  { label: 'Meldung „Weniger Kunden in den Innenstädten“', pct: -0.7, theme: 'konsum', ev: -1, isNews: true }] };

test('Klartext: Beispiel aus der Aufgabe – drei Konsum-Meldungen, Handel ohne Nachricht, Markt stützt', () => {
  const t = K.stockText(KRMA, { seed: '12' });
  check(KRMA, t);
  assert.match(t, /^(Kaufrausch Retail (fällt|gibt vor allem nach|verliert)|Dass Kaufrausch Retail)/);
  assert.match(t, /die Leute in Wiborien weniger einkaufen \(drei Meldungen dazu, zusammen −3,4 %\)/);
  assert.match(t, /viele Anleger ohne neue Nachricht verkaufen \(−2,0 %\)/);
  assert.match(t, /Der ganze Markt hat leicht gestützt \(\+0,9 %\)\.$/);
  // feste Variante je Aktie und Tag, über Tage verschieden
  assert.equal(K.stockText(KRMA, { seed: '12' }), t);
  const vs = new Set(Array.from({ length: 30 }, (_, i) => K.stockText(KRMA, { seed: String(i) }).split(' (')[0]));
  assert.ok(vs.size >= 3, `Satzvarianten: ${[...vs].join(' | ')}`);
});

test('Klartext: Anstieg mit Gegenkraft, Branche und Markt; kaum Bewegung; ohne Ereignis', () => {
  const aegs = { name: 'Aegis Defence Group', symbol: 'AEGS', sector: 'defense', change: 3.1, markt: -0.6, branche: 0.6, idio: 0.4,
    causes: [{ label: 'Meldung „Spannungen an der Nordgrenze“', pct: 2.4, theme: 'krise', ev: 1, isNews: true }] };
  const t = K.stockText(aegs, { seed: '3' });
  check(aegs, t);
  assert.match(t, /die Spannungen in der Welt zunehmen \(eine Meldung dazu, \+2,4 %\)/);
  assert.match(t, /alle Firmen der Branche Verteidigung zulegen \(\+0,6 %\)/);
  assert.match(t, /Der ganze Markt hat (leicht )?gebremst \(−0,6 %\)/);
  // kaum Bewegung: Gegenkräfte heben sich auf, beide Richtungen mit richtigem Vorzeichen
  const flat = { name: 'Voltwerk Motoren AG', symbol: 'VOLT', sector: 'auto', change: 0.05, markt: -0.9, branche: -0.2, idio: -0.1, causes: [{ label: 'Quartalszahlen & Unternehmensdaten', pct: 1.2, theme: 'zahlen', ev: 0 }] };
  const f = K.stockText(flat);
  assert.match(f, /^Voltwerk Motoren bewegt sich kaum \(\+0,05 %\)/);
  assert.match(f, /Nach oben zieht, dass die neuen Geschäftszahlen gut ankommen \(\+1,2 %\); nach unten zieht, dass der ganze Markt nachgibt \(−0,9 %\)/);
  assert.match(K.stockText({ name: 'Ruhig AG', change: 0.02, causes: [], markt: 0.01, branche: 0, idio: 0.01 }), /^Ruhig bewegt sich kaum \(\+0,02 %\); /);
  // ohne Ereignis: Handel ohne Nachricht als Hauptgrund, Begriffe in Alltagssprache
  const hd = { name: 'Quantbit Software SE', symbol: 'QBIT', sector: 'tech', change: -2.2, markt: -0.4, branche: -0.3, idio: -1.5, causes: [] };
  const h = K.stockText(hd, { seed: '1' });
  check(hd, h);
  assert.match(h, /viele Anleger ohne neue Nachricht verkaufen \(−1,5 %\)/);
  assert.doesNotMatch(h, /Orderfluss|Marktschwung|Branchenbewegung/, 'keine Fachbegriffe im Satz');
  // Richtung des Ereignisses unbekannt: neutrale Wendung, nie „Ölpreis steigt“ ohne Beleg
  const oil = { name: 'Helion Energie AG', change: 1.4, sector: 'energy', markt: 0, branche: 0, idio: 0.2, causes: [{ label: 'Meldung „Förderländer beraten“', pct: 1.2, theme: 'oel', ev: 0, isNews: true }] };
  const o = K.stockText(oil, { seed: '2' });
  check(oil, o);
  assert.match(o, /Nachrichten zum Thema Öl die Firma stützen/);
  assert.doesNotMatch(o, /Ölpreis (steigt|sinkt)/);
});

test('Klartext: Zufallszerlegungen – Vorzeichen, Reihenfolge und Widerspruchsfreiheit', () => {
  let x = 7;
  const rnd = () => { x = (x * 1103515245 + 12345) % 2 ** 31; return x / 2 ** 31; };
  const themes = Object.keys(K.THEMES).concat(['sektor:tech', 'sektor:banks', 'sektor:media']);
  for (let i = 0; i < 400; i++) {
    const causes = Array.from({ length: Math.floor(rnd() * 5) }, (_, k) => ({ label: rnd() < 0.5 ? `Meldung „Testmeldung ${k}“` : `Ereignis ${k}`, pct: Math.round((rnd() - 0.5) * 600) / 100,
      theme: themes[Math.floor(rnd() * themes.length)], ev: [-1, 0, 1][Math.floor(rnd() * 3)], isNews: rnd() < 0.5 }));
    const s = { name: `Testwert ${i} AG`, symbol: `T${i}`, sector: ['tech', 'banks', 'consumer', 'energy'][i % 4], markt: Math.round((rnd() - 0.5) * 300) / 100,
      branche: Math.round((rnd() - 0.5) * 200) / 100, idio: Math.round((rnd() - 0.5) * 400) / 100, causes };
    s.change = Math.round((causes.reduce((a, c) => a + c.pct, 0) + s.markt + s.branche + s.idio) * 100) / 100;
    check(s, K.stockText(s, { seed: String(i) }));
  }
});

test('Themen: Meldung → Thema und Richtung (Themen der Meldung, Quelle, Branche) und Ereignisse ohne Meldung', () => {
  assert.deepEqual(K.themeOf('Nachricht: Ölpreis klettert', { topics: { oil: 0.6, risk: 0.2 } }, 'nachrichten'), { theme: 'oel', ev: 1, sector: null });
  assert.deepEqual(K.themeOf('Nachricht: Spannungen nehmen zu', { analysis: { topics: { risk: 0.7 } } }, 'nachrichten'), { theme: 'krise', ev: 1, sector: null });
  assert.equal(K.themeOf('Nachricht: Kauflaune sinkt', { sentiment: -0.4, sectors: ['consumer'] }, 'nachrichten').theme, 'konsum');
  assert.equal(K.themeOf('Nachricht: Kauflaune sinkt', { sentiment: -0.4, sectors: ['consumer'] }, 'nachrichten').ev, -1);
  assert.equal(K.themeOf('Nachricht: Neue Chipfabrik', { sentiment: 0.5, sectors: ['tech'] }, 'nachrichten').theme, 'sektor:tech');
  assert.equal(K.themeOf('Nachricht: Novalith gewinnt Großauftrag', { sentiment: 0.5, symbol: 'NVLT' }, 'nachrichten').theme, 'firma');
  assert.equal(K.themeOf('Quartalszahlen & Unternehmensdaten', null, 'unternehmen').theme, 'zahlen');
  assert.equal(K.themeOf('Zinsentscheid der Zentralbank', null, 'zentralbank').theme, 'zentralbank');
  assert.deepEqual(K.themeOf('Branchenausblick Banken: schwächer (Zinsen)', null, 'konjunktur'), { theme: 'ausblick', ev: -1, sector: null });
  assert.equal(K.themeOf('Frühindikatoren: besser als erwartet', null, 'sonstige').ev, 1);
  assert.equal(K.themeOf("Directors' Dealings: Insiderverkauf", null, 'unternehmen').ev, -1);
  assert.equal(K.themeOf('Szenario: Ölkrise', null, 'szenario').theme, 'szenario');
  assert.equal(K.themeOf('Abstimmung: Schärfere Mietpreisbremse', null, 'politik').theme, 'politik');
  // jede Kombination liefert vollständige Texte ohne Lücken
  for (const th of [...Object.keys(K.THEMES), 'sektor:tech', 'sektor:media']) for (const ev of [-1, 0, 1]) for (const eff of [-1, 1]) {
    const t = K.themeText(th, ev, eff);
    for (const k of ['name', 'weil', 'expect', 'wegen']) assert.ok(typeof t[k] === 'string' && t[k].length >= 2 && !/undefined|null/.test(t[k]), `${th}/${ev}/${eff}: ${k}`);
    assert.match(t.wegen, /^(wegen|trotz) /, `${th}: wegen`);
  }
});

test('Wirkungskette: Meldung → betroffen → Erwartung → Käufer/Verkäufer → Kurs', () => {
  const ch = K.chainSteps({ label: 'Nachricht: Kauflaune sinkt', theme: 'konsum', ev: -1, news: { title: 'Kauflaune sinkt', sectors: ['consumer'] } },
    [{ name: 'Kaufrausch Retail AG', pct: -1.1 }, { name: 'Voltwerk Motoren AG', pct: -0.3 }]);
  assert.deepEqual(ch.map((x) => x.k), ['meldung', 'betroffen', 'erwartung', 'handel', 'kurs']);
  assert.equal(ch[0].t, 'Meldung: „Kauflaune sinkt“');
  assert.equal(ch[1].t, 'Betrifft die Branche Konsum');
  assert.match(ch[2].t, /^Anleger erwarten weniger Umsatz/);
  assert.equal(ch[3].t, 'Mehr Anleger wollen verkaufen als kaufen');
  assert.equal(ch[4].t, 'Kurs: Kaufrausch Retail −1,1 %, Voltwerk Motoren −0,3 %');
  // Firmenmeldung, steigender Kurs; Zinsen mit gegenläufigen Werten
  const f = K.chainSteps({ label: 'Nachricht: Großauftrag', theme: 'firma', ev: 1, news: { title: 'Großauftrag', symbol: 'NVLT' } }, [{ name: 'Novalith Systems AG', pct: 2.1 }], { nameOf: () => 'Novalith Systems AG' });
  assert.equal(f[1].t, 'Betrifft direkt Novalith Systems');
  assert.equal(f[2].t, 'Anleger erwarten bessere Geschäfte');
  assert.equal(f[3].t, 'Mehr Anleger wollen kaufen als verkaufen');
  const z = K.chainSteps({ label: 'Zinsentscheid der Zentralbank', theme: 'zentralbank', ev: 0 }, [{ name: 'Uferbank Holding', pct: 0.8 }, { name: 'Wohnwerk Immobilien SE', pct: -0.6 }]);
  assert.match(z[0].t, /^Ereignis: Zinsentscheid/);
  assert.match(z[4].t, /andere Werte reagieren gegenläufig/);
});

test('Tagesfazit: überwiegende Nachrichten, Bewegung des Leitindex, Branche mit Grund – ohne Widerspruch', () => {
  const all = [
    { name: 'K', sector: 'consumer', change: -3, causes: [{ theme: 'konsum', ev: -1, pct: -2.5 }] },
    { name: 'N', sector: 'tech', change: -2, causes: [{ theme: 'sektor:tech', ev: -1, pct: -1.5 }] },
    { name: 'A', sector: 'defense', change: 2.5, causes: [{ theme: 'krise', ev: 1, pct: 2.2 }] },
    { name: 'B', sector: 'banks', change: -0.2, causes: [] },
  ];
  assert.equal(K.dayFazit({ name: 'WIBO-10', change: -0.8 }, all),
    'Heute überwiegen schlechte Nachrichten zu Konsum und IT; der WIBO-10 fällt um 0,8 %. Rüstung legt wegen Spannungen im Ausland zu (+2,5 % im Schnitt).');
  const calm = K.dayFazit({ name: 'WIBO-10', change: 0.05 }, [{ name: 'X', sector: 'banks', change: 0.1, causes: [] }]);
  assert.equal(calm, 'Neue Nachrichten gibt es heute kaum; die Kurse bewegen sich vor allem durch Kauf und Verkauf ohne Anlass; der Markt insgesamt tritt auf der Stelle.');
  const up = K.dayFazit({ name: 'WIBO-10', change: 1.2 }, [{ name: 'X', sector: 'banks', change: 1.5, causes: [{ theme: 'zahlen', ev: 0, pct: 1.4 }] }]);
  assert.match(up, /^Heute überwiegen gute Nachrichten zu Geschäftszahlen; der WIBO-10 steigt um 1,2 %\. Banken legt wegen guter Geschäftszahlen zu/);
});

test('Übliche Schwankung: Tagesbewegung aus Tagesschlüssen, Einordnung in Tagen und Wochen', () => {
  const closes = [100, 101, 100, 101, 100, 101, 100];   // ±1 % je Tag
  assert.ok(Math.abs(K.typicalDay(closes) - 1) < 0.02);
  assert.ok(K.typicalDay([], 0.3, 252) > 1 && K.typicalDay([], 0.3, 252) < 2, 'ohne Verlauf aus der Volatilität');
  assert.equal(K.usualMove(0.3, 1).level, 'ruhig');
  assert.equal(K.usualMove(-1.2, 1).text, 'im Rahmen der üblichen Schwankung');
  assert.equal(K.usualMove(1.8, 1).level, 'kraeftig');
  assert.equal(K.usualMove(-2.4, 1).text, 'ungewöhnlich stark: etwa so viel wie sonst in einer Woche');
  assert.match(K.usualMove(4, 1).text, /zwei bis vier Wochen/);
  assert.match(K.usualMove(-6, 1).text, /ganzen Monat/);
  assert.equal(K.eurTxt(-34.4), '−34 €');
  assert.equal(K.eurTxt(1250), '+1.250 €');
});

test('Spiel: Klartext, Balken, Wirkungskette und Fazit in der Spielerfassung; eigene Werte nur fürs eigene Konto', async () => {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mwk-'))), now: () => clock.t });
  g.market.phase = 'continuous';
  g.market.openedAt = clock.t - 3600_000;
  const p = (await g.register({ name: 'Depotprobe', password: 'geheim123' })).player;
  const q = (await g.register({ name: 'Nebenan', password: 'geheim123' })).player;
  const [a, b] = [...g.stocks.values()].filter((s) => s.kind === 'stock' && s.prevClose > 0);
  g.news.unshift({ id: 'n-test', title: 'Kauflaune in Wiborien sinkt deutlich', source: 'Wirtschaftsredaktion', real: false, sentiment: -0.5, sectors: ['consumer'], ts: clock.t, analysis: { topics: {} } });
  g.causes.with('Nachricht: Kauflaune in Wiborien sinkt deutlich', () => g.causes.record(a, 0.97));
  a.last = a.prevClose * 0.96;
  b.last = b.prevClose * 1.02;
  p.positions[a.symbol] = { qty: 50, avgCost: a.prevClose };
  q.positions[b.symbol] = { qty: 10, avgCost: b.prevClose };
  g.mwhy.analysis({ force: true });
  const pv = g.mwhy.view('spieler', p);
  assert.ok(typeof pv.fazit === 'string' && pv.fazit.length > 30, pv.fazit);
  const sa = pv.stocks.find((x) => x.symbol === a.symbol);
  assert.ok(sa, 'Wert mit Meldung in der Liste');
  check(sa, sa.text);
  assert.match(sa.text, /die Leute in Wiborien weniger einkaufen \(eine Meldung dazu, −3,0 %\)/);
  assert.deepEqual(sa.parts.map((x) => x.k), ['meldungen', 'markt', 'branche', 'handel']);
  assert.ok(Math.abs(sa.parts[0].v + 3) < 0.01);
  assert.deepEqual(sa.causes[0].chain.map((x) => x.k), ['meldung', 'betroffen', 'erwartung', 'handel', 'kurs']);
  assert.equal(sa.causes[0].chain[1].t, 'Betrifft die Branche Konsum');
  assert.ok(sa.usual?.text && sa.typical > 0);
  const mk = pv.timeline.markers.find((m) => m.label.includes('Kauflaune'));
  if (mk) assert.equal(mk.chain[0].t, 'Meldung: „Kauflaune in Wiborien sinkt deutlich“');
  // eigenes Depot: Betrag heute und Einordnung; fremde Positionen tauchen nicht auf
  assert.equal(pv.mine.length, 1);
  const m = pv.mine[0];
  assert.equal(m.symbol, a.symbol);
  assert.ok(Math.abs(m.eur - 50 * (a.last - a.prevClose)) < 0.01);
  assert.ok(m.eur < 0 && m.usual.text);
  assert.ok(!JSON.stringify(pv).includes(q.id) && !JSON.stringify(pv).includes('Nebenan'));
  assert.equal(g.mwhy.view('spieler').mine, undefined, 'ohne Konto keine Depotwerte');
  // Handel: „Warum bewegt sich der Kurs?“ je Wert mit eigenem Betrag
  const w = g.mwhy.stockWhy(a.symbol, p);
  assert.equal(w.symbol, a.symbol);
  assert.equal(w.qty, 50);
  assert.ok(w.text.startsWith(K.shortName(a.name)) || w.text.startsWith('Dass'));
  assert.equal(g.mwhy.stockWhy('GIBTSNICHT'), null);
});
