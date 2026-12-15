// Kontext der Offline-Texte: Gedächtnis, Figuren, Stimmung, Kalender, Wetter, Lokales, persönlicher Bezug
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  Gedaechtnis, GED, MAROTTE_PAUSE, kalender, wetter, WETTER, jahreszeitVon, stimmungAus, erkenne, autorFuer, figurById,
  stilAlts, bauen, ichFakten, kontextFuer, beispielKontext,
} from './kontext.js';
import { FIGUREN } from './corpus/gemeinsam/stimmen.js';
import { REGIONEN, ZEITUNGEN } from './corpus/gemeinsam/lokal.js';
import { OffText, REGISTRY, offRender } from './index.js';
import { ADVICE_C, FORECAST_C } from './corpus/c-spieler/forbid.js';

const T0 = Date.UTC(2026, 2, 3, 9);   // Dienstag, 10 Uhr in Wiborg

/** kleines Spiel: Werte mit Vortagesschluss, Leitindex, Ereignisse, Nachrichten, Spieler */
function fakeGame({ day = 5, chg = { AAA: 2, BBB: -1, CCC: 0.6 }, events = [], news = [], players = [] } = {}) {
  const stocks = new Map(Object.entries({ AAA: 'Aalbrecht Werke AG', BBB: 'Birkenstedt Bau AG', CCC: 'Celvara Chemie AG' })
    .map(([sym, name], i) => [sym, { symbol: sym, name, kind: 'stock', sector: i < 2 ? 'industrie' : 'chemie', prevClose: 100, last: 100 + (chg[sym] ?? 0) }]));
  const pl = new Map(players.map((p) => [p.id, p]));
  return {
    day, stocks, events, news, players: pl, cfg: { timezone: 'Europe/Berlin' }, clock: { now: () => T0 + day * 86_400_000 },
    index: () => ({ value: 1000 + day, change: 0.8 }),
    equity: (p) => p.eq ?? 0,
    clubs: { clubOf: (id) => (id === 'p1' ? { name: 'Nordlichter', tag: 'NL' } : null) },
  };
}

test('Gedächtnis: Ereignisse erkennen, doppelte Meldungen einmal, Serien über Tage', () => {
  const m = new Gedaechtnis();
  const g = fakeGame({ events: [{ ts: 10, text: 'Zentralbank erhöht den Leitzins auf 3,25 %' }], news: [{ ts: 11, title: 'Zentralbank erhöht den Leitzins' }] });
  m.tagesschluss(g);
  assert.equal(m.ev.filter((e) => e.a === 'zins').length, 1, 'Protokoll und Nachricht zählen einmal');
  assert.equal(m.ev[0].s, 'hoch');
  for (let d = 6; d <= 8; d++) m.tagesschluss(fakeGame({ day: d }));
  assert.equal(m.streak('s:AAA', 8), 4, 'vier Tage in Folge aufwärts');
  assert.equal(m.streak('s:BBB', 8), -4);
  assert.equal(m.streak('s:AAA', 9, 1), 5, 'heute weiter aufwärts: fünfter Tag');
  assert.equal(m.streak('s:AAA', 9, -1), 0, 'Richtungswechsel beendet die Serie');
  assert.equal(m.idx.length, 4);
  assert.equal(m.idxAm(7), 0.8);
  // erneutes Lesen derselben Einträge ändert nichts
  m.scan(g);
  assert.equal(m.ev.length, 1);
  // Fäden: Start ohne Ende bleibt offen, Ende schließt
  assert.ok(erkenne('Übernahmeangebot für Aalbrecht Werke'));
  m.note({ d: 8, a: 'streik', x: 'start', k: '', n: '' });
  m.note({ d: 9, a: 'streik', x: 'start', k: '', n: '' });
  assert.equal(m.faeden().find((f) => f.a === 'streik')?.n, 2);
  m.note({ d: 10, a: 'streik', x: 'ende', k: '', n: '' });
  assert.equal(m.faeden().find((f) => f.a === 'streik'), undefined);
});

test('Gedächtnis: Größengrenze und Neustart', () => {
  const m = new Gedaechtnis();
  for (let i = 0; i < 1000; i++) m.note({ d: Math.floor(i / 25), t: i, a: 'skandal', k: `S${i % 40}`, n: `Firma mit einem recht langen Namen Nummer ${i}`, x: '' });
  for (let i = 0; i < 2000; i++) m.serie[`s:X${i}`] = [40, 123.45, 3];
  assert.ok(m.ev.length <= GED.EV_MAX, 'höchstens EV_MAX Ereignisse');
  const snap = m.snapshot();
  assert.ok(JSON.stringify(snap).length <= GED.BYTES, `Schnappschuss ${JSON.stringify(snap).length} Byte`);
  assert.ok(m.ev.every((e) => 40 - e.d <= GED.EV_TAGE), 'alte Ereignisse fallen weg');
  // Neustart: OffText mit gespeichertem Stand
  const ot = new OffText();
  ot.kontext.note({ d: 3, a: 'zins', s: 'hoch', k: '', n: '' });
  ot.kontext.serie.i = [3, 1000, 2];
  ot.kontext.figurText('valborn', 1);
  const neu = new OffText(JSON.parse(JSON.stringify(ot.snapshot())));
  assert.deepEqual(neu.kontext.ev, ot.kontext.ev);
  assert.deepEqual(neu.kontext.serie, ot.kontext.serie);
  assert.deepEqual(neu.kontext.maro, { valborn: { 1: 0 } });
  assert.equal(neu.kontext.streak('i', 4, 1), 3);
  // alter Spielstand ohne Kontext
  assert.equal(new OffText({ v: 1 }).kontext.ev.length, 0);
});

test('Figuren: 12 bis 20, eindeutig, Rotation je Tag, Stilgewichte', () => {
  assert.ok(FIGUREN.length >= 12 && FIGUREN.length <= 20, `${FIGUREN.length} Figuren`);
  assert.equal(new Set(FIGUREN.map((f) => f.id)).size, FIGUREN.length);
  for (const f of FIGUREN) {
    assert.ok(f.byline && f.name && f.haltung && f.satz && f.bild, f.id);
    assert.ok(f.marotten.length >= 3, f.id);
  }
  const ids = new Set([1, 2, 3, 4, 5, 6, 7].map((d) => autorFuer('kommentar', d).id));
  assert.ok(ids.size >= 3, 'Kommentatoren wechseln über die Woche');
  assert.equal(autorFuer('kommentar', 9).id, autorFuer('kommentar', 9).id);
  const alts = ['@skeptisch a', '@begeistert b', 'c', { t: '@kurz d' }];
  const w = stilAlts(alts, 'skeptisch|lang');
  assert.equal(w[0].w, 4); assert.equal(w[0].t, 'a');
  assert.equal(w[1].w, 0.2);
  assert.equal(w[2], 'c');
  assert.equal(w[3].w, 0.5);
  assert.equal(stilAlts(alts, 'skeptisch|lang'), w, 'Zwischenspeicher');
  assert.equal(stilAlts(alts, '').every((a) => typeof a === 'string' || a.w === 1), true, 'ohne Figur gleichgewichtig');
});

test('Figuren: Stil erkennbar, Marotte höchstens einmal je Text, Sperrzeit', () => {
  const id = 'pressPaper.kommentar';
  const def = REGISTRY.get(id).def;
  const kern = { skeptisch: ['skeptisch', 'zu glatt', 'Misstrauen', 'traue dem Bild', 'warte lieber ab', 'zweite Blick', 'Mangelware'],
    ironisch: ['Wer hätte das gedacht', 'Welch eine Überraschung', 'Man gönnt sich', 'kleinen Dramen', 'die Kritik weniger', 'schreibt sich offenbar selbst', 'Pointe kommt'] };
  const zaehl = { skeptisch: { skeptisch: 0, ironisch: 0 }, ironisch: { skeptisch: 0, ironisch: 0 } };
  const ot = new OffText();
  const letzte = {};
  for (let i = 0; i < 400; i++) {
    const d = def.beispiel(i);
    const day = 10 + i;
    const kx = bauen({ mem: null, now: T0 + i * 86_400_000, day, seed: `t|${i}` }, id, d);
    const r = ot.render(id, { ...d, kx }, { day, now: T0 + i * 86_400_000, key: `k${i}` });
    assert.ok(r?.text, `Text ${i}`);
    const f = figurById(kx.autor.id);
    assert.equal(r.autor, f.byline, 'Autor als Metadatum');
    // Marotte höchstens einmal
    const hits = f.marotten.map((m, j) => [j, r.text.split(m).length - 1]).filter(([, n]) => n > 0);
    assert.ok(hits.reduce((a, [, n]) => a + n, 0) <= 1, `Marotte doppelt: ${r.text}`);
    for (const [j] of hits) {
      const n = ot.kontext.an[f.id] - 1;   // Zähler dieses Texts
      const vor = letzte[`${f.id}|${j}`];
      if (vor != null) assert.ok(n - vor >= MAROTTE_PAUSE, `${f.id}: Marotte ${j} nach ${n - vor} Texten wieder`);
      letzte[`${f.id}|${j}`] = n;
    }
    if (zaehl[f.haltung]) for (const h of ['skeptisch', 'ironisch']) zaehl[f.haltung][h] += kern[h].filter((k) => r.text.includes(k)).length;
  }
  assert.ok(Object.keys(letzte).length > 0, 'Marotten kommen vor');
  assert.ok(zaehl.skeptisch.skeptisch > 2 * zaehl.skeptisch.ironisch, `skeptisch: ${JSON.stringify(zaehl.skeptisch)}`);
  assert.ok(zaehl.ironisch.ironisch > 2 * zaehl.ironisch.skeptisch, `ironisch: ${JSON.stringify(zaehl.ironisch)}`);
});

test('Kalender und Wetter: deterministisch, Feiertage, Wetter passt zur Jahreszeit', () => {
  const k = kalender(T0, 'Europe/Berlin');
  assert.equal(k.wochentag, 'Dienstag');
  assert.equal(k.jahreszeit, 'fruehling');
  assert.deepEqual(kalender(T0, 'Europe/Berlin'), k);
  assert.equal(kalender(Date.UTC(2026, 11, 25, 10), 'Europe/Berlin').feiertag, 'Erster Weihnachtstag');
  assert.ok(kalender(Date.UTC(2026, 2, 31, 10), 'Europe/Berlin').quartalsende);
  const regionen = Object.keys(REGIONEN);
  for (let y = 2026; y <= 2027; y++) for (let m = 1; m <= 12; m++) for (let d = 1; d <= 28; d += 3) for (const r of regionen) {
    const w = wetter(y, m, d, r);
    assert.deepEqual(wetter(y, m, d, r), w, 'deterministisch');
    assert.ok(WETTER[w.art], w.art);
    assert.ok(Number.isInteger(w.temp));
    const jz = jahreszeitVon(m);
    if (jz === 'sommer') { assert.ok(!['verschneit', 'frostig'].includes(w.art), `${w.art} im Sommer`); assert.ok(w.temp >= 8, `${w.temp} Grad im Sommer`); }
    if (jz === 'winter') { assert.ok(!['heiss', 'schwuel'].includes(w.art), `${w.art} im Winter`); assert.ok(w.temp <= 14, `${w.temp} Grad im Winter`); }
    if (w.art === 'verschneit' || w.art === 'frostig') assert.ok(w.temp <= 0);
    if (w.art === 'heiss') assert.ok(w.temp >= 28);
  }
  // Wetter wechselt über die Tage, aber nicht jeden Tag völlig
  const arten = new Set(Array.from({ length: 30 }, (_, i) => wetter(2026, 4, i + 1, 'wiborg').art));
  assert.ok(arten.size >= 3);
});

test('Stimmung aus dem Indexverlauf', () => {
  const r = (cs) => cs.map((c, i) => ({ d: i, c, br: c > 0 ? 0.7 : 0.3 }));
  assert.equal(stimmungAus(r([1.2, 1.5, 0.9, 1.8, 2.1])), 'euphorie');
  assert.equal(stimmungAus(r([-1.5, -2.8, -3.2]), { c: -3.5 }), 'panik');
  assert.equal(stimmungAus(r([0.02, -0.03, 0.01, 0.0, 0.02])), 'flaute');
  assert.equal(stimmungAus([]), stimmungAus([]));
  const alle = new Set(Array.from({ length: 200 }, (_, i) => beispielKontext(i, 'pressPaper.kommentar', {}).stimmung));
  for (const s of ['euphorie', 'optimismus', 'unsicherheit', 'panik', 'flaute']) assert.ok(alle.has(s), `Beispiele zeigen ${s}`);
});

test('Kontext: Serie und Rückbezug nur mit Gedächtnis, Richtung passt zum Tag', () => {
  const m = new Gedaechtnis();
  for (let d = 1; d <= 4; d++) { m.serie.i = [d, 1000, d]; m.idx.push({ d, v: 1000, c: 0.7, br: 0.6 }); }
  m.note({ d: 2, a: 'zins', s: 'hoch', k: '', n: '' });
  let serie = 0, bezug = 0;
  for (let i = 0; i < 60; i++) {
    const kx = bauen({ mem: m, now: T0, day: 5, heute: { c: 0.9, br: 0.7 }, seed: `s${i}` }, 'pressPaper.markt', { change: 0.9 });
    if (kx.serie) { serie++; assert.equal(kx.serie.tage, 5); assert.ok(kx.serie.auf); }
    if (kx.bezug) { bezug++; assert.match(kx.bezug.dat, /Zins/); }
  }
  assert.ok(serie > 20 && bezug > 10, `serie ${serie}, bezug ${bezug}`);
  const leer = bauen({ mem: null, now: T0, day: 5, seed: 'x' }, 'pressPaper.markt', { change: 0.9 });
  assert.equal(leer.serie, undefined); assert.equal(leer.bezug, undefined);
});

test('Lokales: Regionen mit Schilfwangen am See, vier Zeitungen', () => {
  assert.ok(Object.values(REGIONEN).some((r) => r.orte.includes('Schilfwangen am See')));
  assert.ok(Object.keys(ZEITUNGEN).length >= 3 && Object.keys(ZEITUNGEN).length <= 4);
  const kx = Array.from({ length: 80 }, (_, i) => beispielKontext(i, 'popWeek', {}));
  assert.ok(kx.some((k) => k.lokal?.zeitung) && kx.some((k) => k.lokal?.spruch) && kx.some((k) => k.lokal?.stimme));
});

test('Persönlicher Bezug: nur eigene, wahre Fakten, höchstens zwei, keine Fremddepots', () => {
  const players = [
    { id: 'p1', name: 'Kurskapitänin', eq: 900, positions: { AAA: { qty: 10 }, BBB: { qty: 0 } }, watch: ['BBB'] },
    { id: 'p2', name: 'Zinsfuchs', eq: 1200, positions: { CCC: { qty: 500 } }, watch: [] },
    { id: 'p3', name: 'Depotdrossel', eq: 800, positions: {}, watch: [] },
  ];
  const g = fakeGame({ players });
  const f = ichFakten(g, 'p1', {});
  assert.deepEqual(Object.keys(f), ['pos', 'watch'], 'höchstens zwei Fakten');
  assert.equal(f.pos.name, 'Aalbrecht Werke AG');
  assert.equal(f.pos.pct, '+2,0 %');
  assert.equal(f.watch.name, 'Birkenstedt Bau AG');
  assert.equal(f.watch.pct, '−1,0 %');
  const s = JSON.stringify(f);
  assert.ok(!s.includes('Celvara'), 'keine Position eines anderen Spielers');
  // ohne Watchlist: Rangliste (nur Name des Vordermanns) und Clan
  const f2 = ichFakten(fakeGame({ players: [{ ...players[0], positions: {}, watch: [] }, players[1]] }), 'p1', {});
  assert.deepEqual(f2, { vorMir: { name: 'Zinsfuchs' }, clan: { name: 'Nordlichter', tag: 'NL' } });
  assert.equal(ichFakten(g, 'nix', {}), null);
  // Texte für den Spieler: Fakten wahr, keine Ratschläge oder Prognosen
  g.offtext = new OffText();
  let mit = 0;
  for (let i = 0; i < 60; i++) {
    for (const id of ['spWochenbrief', 'expAway']) {
      const d = REGISTRY.get(id).def.beispiel(i);
      delete d.kx;
      const r = offRender(g, id, d, { key: `p|${i}`, spieler: 'p1' });
      assert.ok(r?.text, id);
      assert.ok(!ADVICE_C.test(r.text) && !FORECAST_C.test(r.text), r.text);
      assert.ok(!r.text.includes('Celvara') && !r.text.includes('Depotdrossel'), r.text);
      if (r.text.includes('Aalbrecht')) { mit++; assert.ok(!/Aalbrecht[^.]*−/.test(r.text), `falsches Vorzeichen: ${r.text}`); }
    }
  }
  assert.ok(mit > 0, 'eigene Position kommt vor');
  // ohne Spieler-ID kein persönlicher Bezug
  assert.equal(kontextFuer(g, g.offtext.kontext, 'spWochenbrief', {}, { key: 'x' })?.ich ?? null, null);
});

test('Aufräumen: keine Stilmarke mitten im Satz, kein Kontext-Zweck ohne Beispiel mit Kontext, Stilmarke im Text ist ein Prüffehler', async () => {
  const { stilMarkenImSatz, kontextOhneBeispiel } = await import('../../scripts/offtext-check.mjs');
  const { textIssue, stilMarke } = await import('./check.js');
  assert.deepEqual(stilMarkenImSatz(), [], 'gemeinsame Regeln');
  for (const id of REGISTRY.keys()) {
    assert.deepEqual(stilMarkenImSatz(id), [], id);
    assert.equal(kontextOhneBeispiel(id), false, `${id}: nutzt kx, kein Beispiel bringt Kontext mit`);
  }
  assert.equal(stilMarke('Ein ganz normaler Satz über den Markt.'), null);
  assert.equal(stilMarke('Der Markt @ironisch bleibt ruhig.'), '@ironisch');
  assert.equal(stilMarke('Post an info@kurzweil.example'), null, 'kein Treffer in längeren Wörtern');
  assert.match(textIssue('Der Leitindex @trocken schloss im Plus, die Händler blieben gelassen.') ?? '', /Stilmarke/);
});
