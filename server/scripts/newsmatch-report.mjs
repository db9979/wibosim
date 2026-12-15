// Auswertung des Bildbezugs der Nachrichtenbilder (public/js/art/newsmatch.js):
//   node scripts/newsmatch-report.mjs [spielmeldungen.json] [--list]
// Prüfsatz (test/newsmatch-corpus.js) mit erwarteter Motivfamilie, simulierte Meldungen (news.js), selbst formulierte
// Feed-Schlagzeilen (scripts/newsstories.mjs) und – falls angegeben – Spielmeldungen aus einem Lauf als JSON
// ([{ id, title, source, symbol, sector, sentiment }]). Ausgabe: Trefferquote je Thema und Rückfallquote.
import fs from 'node:fs';
import { matchNews, setFirmNames } from '../public/js/art/newsmatch.js';
import { COMPANIES } from '../src/world.js';
import { HEADLINES, GAME_ITEMS } from '../test/newsmatch-corpus.js';
import { SIM_TEMPLATES } from '../src/news.js';
import { STORIES } from './newsstories.mjs';

const args = process.argv.slice(2);
const list = args.includes('--list');
const file = args.find((a) => !a.startsWith('--'));
setFirmNames(COMPANIES.map((c) => c.name));
const NAME = Object.fromEntries(COMPANIES.map((c) => [c.symbol, c.name]));
const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)} %` : '–');

function report(name, items) {
  const by = new Map();
  let fb = 0;
  for (const it of items) {
    const m = matchNews(it.n, it.o ?? {});
    if (m.fallback) fb++;
    const k = m.topic;
    by.set(k, (by.get(k) ?? 0) + 1);
    if (list) console.log(`  ${m.fallback ? 'RÜCKFALL ' : ''}${k.padEnd(12)} ${m.level.padEnd(9)} ${String(it.n.title).slice(0, 110)}`);
  }
  console.log(`\n${name}: ${items.length} Meldungen, Rückfall ${fb} (${pct(fb, items.length)})`);
  console.log(`  Themen: ${[...by].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  return { n: items.length, fb };
}

// Prüfsatz mit Erwartung
const lab = [...HEADLINES.map(([title, fam], i) => ({ n: { id: `h${i}`, title }, fam })), ...GAME_ITEMS.map(([n, fam]) => ({ n, fam }))];
const per = new Map();
let ok = 0;
const miss = [];
for (const it of lab) {
  const m = matchNews(it.n, it.n.symbol ? { sector: it.n.sector, name: NAME[it.n.symbol] } : {});
  const want = it.fam.split('|');
  const hit = want.includes(m.fam);
  const k = want[0];
  const e = per.get(k) ?? [0, 0];
  e[1]++; if (hit) { e[0]++; ok++; } else miss.push(`  ${it.n.title.slice(0, 80)} → ${m.fam} (erwartet ${it.fam})`);
  per.set(k, e);
}
console.log(`Prüfsatz: ${ok}/${lab.length} passend (${pct(ok, lab.length)})`);
console.log(`  je Familie: ${[...per].map(([k, [a, b]]) => `${k} ${a}/${b}`).join(', ')}`);
if (miss.length) console.log(`Abweichungen:\n${miss.join('\n')}`);

const tot = { n: 0, fb: 0 };
const add = (r) => { tot.n += r.n; tot.fb += r.fb; };
add(report('Simulierte Meldungen (news.js)', SIM_TEMPLATES.map(([title, s, sec], i) => ({ n: { id: `sim-${i}`, title, sentiment: s, sectors: sec ? [sec] : [] } }))));
add(report('Feed-Schlagzeilen (newsstories.mjs)', STORIES.flatMap((st) => st.variants.map((title, i) => ({ n: { id: `${st.id}-${i}`, title, real: true } })))));
if (file) {
  const items = JSON.parse(fs.readFileSync(file, 'utf8'));
  const seen = new Set();
  const uniq = items.filter((n) => { const k = n.title.replace(/[\d.,]+/g, '#'); if (seen.has(k)) return false; seen.add(k); return true; });
  add(report(`Spielmeldungen (${file.split('/').at(-1)}, alle)`, items.map((n) => ({ n, o: { sector: n.sector ?? undefined, name: NAME[n.symbol] } }))));
  report('Spielmeldungen (verschiedene Muster)', uniq.map((n) => ({ n, o: { sector: n.sector ?? undefined, name: NAME[n.symbol] } })));
}
console.log(`\nGesamt ohne Prüfsatz: ${tot.n} Meldungen, Rückfall ${pct(tot.fb, tot.n)}`);
