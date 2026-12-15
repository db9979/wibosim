// Bildbezug der Nachrichtenbilder (public/js/art/newsmatch.js): Schlagzeile → erwartete Motivfamilie, Rückfallquote auf
// realistischen Meldungen, Determinismus, Größe (Liste < 36 KB, groß < 64 KB), Tempo, Bildzeichen (Logo, Pfeil, Losung) ohne fremden Text
// und Abstandsregel innerhalb eines Themas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { XMLValidator } from 'fast-xml-parser';
import { matchNews, setFirmNames, TOPIC_KEYS } from '../public/js/art/newsmatch.js';
import { newsSpec, planScene, renderScene, sceneLabel, planFeed, comboOf, clash, MOTIFS } from '../public/js/art/index.js';
import { slogansFor } from '../public/js/art/crowd.js';
import { HEADLINES, GAME_ITEMS } from '../test/newsmatch-corpus.js';
import { SIM_TEMPLATES } from './news.js';
import { STORIES } from '../scripts/newsstories.mjs';
import { COMPANIES } from './world.js';

setFirmNames(COMPANIES.map((c) => c.name));
const SEC = Object.fromEntries(COMPANIES.map((c) => [c.symbol, c.sector]));
const NAME = Object.fromEntries(COMPANIES.map((c) => [c.symbol, c.name]));
const optsOf = (n) => (n.symbol ? { sector: SEC[n.symbol], name: NAME[n.symbol] } : {});
const LABELED = [...HEADLINES.map(([title, fam], i) => [{ id: `h${i}`, title, sentiment: 0 }, fam]), ...GAME_ITEMS];

test('Bildbezug: Schlagzeile → Motivfamilie (Prüfsatz, mindestens 95 %, jede Familie vertreten)', () => {
  const miss = [];
  for (const [n, fam] of LABELED) {
    const m = matchNews(n, optsOf(n));
    if (!fam.split('|').includes(m.fam)) miss.push(`${n.title} → ${m.fam} (erwartet ${fam})`);
  }
  const rate = 1 - miss.length / LABELED.length;
  assert.ok(rate >= 0.95, `nur ${(rate * 100).toFixed(1)} % passend:\n${miss.join('\n')}`);
  assert.ok(LABELED.length >= 120, `Prüfsatz zu klein (${LABELED.length})`);
  // die wichtigsten Ereignisarten müssen ausnahmslos stimmen
  const must = [['Zentralbank erhöht den Leitzins auf 3,25 %', 'zentralbank'], ['Modehändler meldet Insolvenz an', 'insolvenz'], ['Warnstreik bei der Bahn: Pendler müssen sich auf Ausfälle einstellen', 'streik'],
    ['Neuer Vorstandschef beim Stahlkonzern', 'portraet'], ['Börsengang des Rüstungszulieferers stark überzeichnet', 'boersengang'], ['Ölpreis steigt nach Förderkürzung der Opec', 'oel'],
    ['Hochwasser: Pegel an der Elbe steigt weiter', 'hochwasser'], ['Bundestag beschließt Heizungsgesetz', 'parlament']];
  for (const [title, fam] of must) assert.equal(matchNews({ id: title, title }).fam, fam, title);
});

test('Bildbezug: Rückfall auf ein allgemeines Motiv bei weniger als 5 % realistischer Meldungen', () => {
  const items = [
    ...SIM_TEMPLATES.map(([title, s, sec], i) => ({ id: `sim-${i}`, title, sentiment: s, sectors: sec ? [sec] : [] })),
    ...STORIES.flatMap((st) => st.variants.map((title, i) => ({ id: `${st.id}-${i}`, title, real: true }))),
    ...LABELED.map(([n]) => n),
  ];
  const fb = items.filter((n) => matchNews(n, optsOf(n)).fallback);
  assert.ok(fb.length / items.length < 0.05, `${fb.length} von ${items.length} ohne Bezug: ${fb.map((n) => n.title).join(' | ')}`);
  // jedes Thema verweist nur auf vorhandene Motive
  for (const k of TOPIC_KEYS) assert.ok(k.length > 1);
  for (const [n] of LABELED) for (const ref of matchNews(n, optsOf(n)).motifs) {
    const [c, mk] = ref.split(':');
    assert.ok(MOTIFS[c] && (mk === '*' || MOTIFS[c].some((x) => x.k === mk)), `unbekanntes Motiv ${ref}`);
  }
});

test('Bildbezug: deterministisch, gültiges SVG (Liste < 36 KB, groß < 64 KB), deutsche Bildbeschreibung, Motiv aus dem Thema', () => {
  let max = 0;
  for (const [n] of LABELED) {
    const sp = newsSpec(n, optsOf(n));
    const p = planScene({ ...sp, w: 320, h: 180 });
    assert.deepEqual(planScene({ ...newsSpec(n, optsOf(n)), w: 320, h: 180 }), p, n.title);
    assert.ok(sp.motifs.includes(`${p.cat}:${p.motif}`) || sp.motifs.includes(`${p.cat}:*`), `${n.title}: ${p.cat}:${p.motif} nicht unter ${sp.motifs}`);
    for (const [w, h] of [[320, 180], [640, 300]]) {
      const svg = renderScene({ ...p, w, h }, { idp: 't' });
      assert.equal(svg, renderScene({ ...p, w, h }, { idp: 't' }));
      assert.equal(XMLValidator.validate(svg), true, n.title);
      // große Formate werden in echter Auflösung gezeichnet (mehr Fenster, Menschen, feinere Linien), daher größer
      assert.ok(svg.length < (w > 320 ? 64_000 : 36_000), `${n.title} (${w}×${h}): ${svg.length} B`);
      max = Math.max(max, svg.length);
    }
    const lbl = sceneLabel(p);
    assert.match(lbl, /^Illustration: /);
    if (!sp.fallback && sp.desc) assert.ok(lbl.includes(sp.desc.split(' ')[0]) || lbl.includes(MOTIFS[p.cat].find((x) => x.k === p.motif).label), lbl);
  }
  assert.ok(max > 3000);
});

test('Bildbezug: Bildzeichen – Logo und Kürzel bei Firmenmeldungen, Pfeil in Textrichtung, Losung nur aus festen Listen', () => {
  const firm = { id: 'earn-1', title: 'Novalith Systems AG: Gewinn je Aktie 1,04 € – Erwartung verfehlt, Ausblick gesenkt', symbol: 'NVLT', sentiment: -0.4 };
  const m = matchNews(firm, optsOf(firm));
  assert.equal(m.cue.ticker, 'NVLT');
  assert.ok(m.cue.logo.startsWith('<rect'));
  assert.equal(m.cue.arrow, 'down');
  const svg = renderScene(planScene({ ...newsSpec(firm, optsOf(firm)), w: 320, h: 180 }), { idp: 'f' });
  assert.ok(/<svg x="/.test(svg) && svg.includes('>NVLT<'), 'Logo und Kürzel im Bild');
  assert.equal(matchNews({ id: 'z', title: 'Zentralbank senkt den Leitzins' }).cue.arrow, 'down');
  assert.equal(matchNews({ id: 'z2', title: 'Ratingagentur stuft Bonität des Landes herab' }).cue.arrow, 'down');
  assert.equal(matchNews({ id: 'z3', title: 'Ölpreis springt auf Jahreshoch' }).cue.arrow, 'up');
  // echte Schlagzeilen kommen nie ins Bild: jeder Text im SVG ist ein Kürzel, ein Zeichen, eine Preisangabe oder eine feste Losung
  const okText = (t, title) => /^[A-Z0-9-]{2,9}$|^WIBO-(10|30|Tech)$|^%$|^\d,\d\d$/.test(t) || ['GESCHLOSSEN', 'RÜCKRUF', 'NEU'].includes(t)
    || [...slogansFor(title), ...slogansFor(title, 'arbeit')].some((s) => s.toUpperCase() === t);
  for (const [n] of LABELED) {
    const real = { ...n, real: !n.symbol };
    const s = renderScene(planScene({ ...newsSpec(real, optsOf(real)), w: 320, h: 180 }), { idp: 'r' });
    for (const [, t] of s.matchAll(/<text[^>]*>([^<]*)<\/text>/g)) {
      const txt = t.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
      assert.ok(okText(txt, `${n.title}`), `fremder Text „${txt}“ im Bild zu: ${n.title}`);
    }
  }
});

test('Bildbezug: Abstandsregel hält bei 60 gleichartigen Meldungen, ohne das Thema zu verlassen; Tempo', () => {
  const items = Array.from({ length: 60 }, (_, i) => ({ id: `earn-${i}`, title: `Quartalszahlen: Umsatz wächst um ${i} %`, symbol: ['NVLT', 'HLIO', 'MEDX'][i % 3], sentiment: i % 4 ? 0.3 : -0.3 }));
  const memo = new Map();
  const plans = planFeed(items, { memo, window: 3, spec: (n) => newsSpec(n, optsOf(n)) });
  for (let i = 0; i < plans.length; i++) {
    const sp = newsSpec(items[i], optsOf(items[i]));
    assert.ok(sp.motifs.includes(`${plans[i].cat}:${plans[i].motif}`), `Meldung ${i}: ${plans[i].motif}`);
    for (let j = Math.max(0, i - 3); j < i; j++) assert.ok(!clash(comboOf(plans[i]), comboOf(plans[j])), `Meldung ${i} und ${j} zu ähnlich`);
  }
  assert.deepEqual(planFeed(items, { memo, window: 3, spec: (n) => newsSpec(n, optsOf(n)) }).map((p) => p.key), plans.map((p) => p.key));
  // Tempo: Zuordnung und Zeichnen
  const all = LABELED.map(([n]) => n);
  let t0 = performance.now();
  for (let k = 0; k < 5; k++) for (const n of all) matchNews(n, optsOf(n));
  const perMatch = (performance.now() - t0) / (all.length * 5);
  assert.ok(perMatch < 1.5, `Zuordnung ${perMatch.toFixed(3)} ms je Meldung`);
  const times = [];
  for (const n of all) { const p = planScene({ ...newsSpec(n, optsOf(n)), w: 320, h: 180 }); t0 = performance.now(); renderScene(p); times.push(performance.now() - t0); }
  times.sort((a, b) => a - b);
  assert.ok(times[Math.floor(times.length / 2)] < 6, `Median ${times[Math.floor(times.length / 2)].toFixed(2)} ms`);
});
