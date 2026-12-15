#!/usr/bin/env node
// Bericht zur Wiborien-Fassung echter Meldungen (src/wibonews.js): Umfang der Satzbausteine, Anteile (übertragen, Lagemeldung,
// unsichtbar, zusammengefasst), Wiederholungsrate über einen simulierten Nachrichtenstrom und Beispiele
// (Original → Schlagzeile → Meldungstext). Ohne Sprachmodell, deterministisch.
//
//   node scripts/wibonews-report.mjs [--n 500] [--examples 60] [--seed 7] [--out bericht.md]
import fs from 'node:fs';
import { analyze } from '../src/newsanalysis.js';
import * as W from '../src/wibonews.js';
import { SUBS } from '../src/wibonews/themen.js';
import { countBausteine } from '../src/wibonews/compose.js';
import { TABLE } from '../test/wibonews-corpus.js';
import { HEADLINES } from '../test/newsmatch-corpus.js';
import { STORIES } from './newsstories.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const N = Number(arg('n', 500));
const EX = Number(arg('examples', 60));
const SEED = Number(arg('seed', 7));
const OUT = arg('out', null);

const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1)} %` : '–');
const lines = [];
const say = (s = '') => lines.push(s);

// ---------------------------------------------------------------- Umfang
say('# Wiborien-Fassung echter Meldungen – Bericht');
say();
say(`- Satzbausteine: ${countBausteine()}`);
say(`- Unterthemen: ${Object.keys(SUBS).length} (${Object.values(SUBS).map((s) => s.label).join(', ')})`);
say();

// ---------------------------------------------------------------- Anteile im Prüfsatz
const kinds = { wirtschaft: 0, lage: 0, still: 0 };
const why = {};
for (const [t] of TABLE) { const r = W.wiboFor(t); kinds[r.kind]++; if (r.kind === 'still') why[r.why] = (why[r.why] ?? 0) + 1; }
say(`## Prüfsatz (${TABLE.length} Schlagzeilen, test/wibonews-corpus.js)`);
say();
say(`- übertragen: ${kinds.wirtschaft} (${pct(kinds.wirtschaft, TABLE.length)})`);
say(`- Lagemeldung: ${kinds.lage} (${pct(kinds.lage, TABLE.length)})`);
say(`- unsichtbar: ${kinds.still} (${pct(kinds.still, TABLE.length)}) – ${Object.entries(why).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
say();

// ---------------------------------------------------------------- Simulierter Strom
const pool = [...TABLE.map((r) => r[0]), ...HEADLINES.map((h) => h[0]), ...STORIES.flatMap((s) => s.variants)];
let x = SEED >>> 0;
const titles = [];
for (let i = 0; i < N; i++) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; titles.push(pool[x % pool.length]); }
const news = [];
const wb = new W.WiboNews({ news, cfg: {}, broadcast: () => {}, stocks: null }, null);
let t = Date.UTC(2026, 0, 5, 8);
wb.clock = () => t;
const shown = [];
const res = { wirtschaft: 0, lage: 0, still: 0, merged: 0 };
titles.forEach((title, i) => {
  t += 20 * 60_000;
  const a = analyze(title);
  const item = { id: `rw-r${i}`, title, real: true, sentiment: a.sentiment, sectors: a.sectors, analysis: a, ts: t };
  const r = wb.convert(item);
  if (r.merged) res.merged++;
  else res[r.kind]++;
  if (r.kind !== 'still') { W.applyWibo(item, r, { title }); news.unshift(item); if (news.length > 100) news.pop(); shown.push({ orig: title, ...r }); }
});
const uniq = new Set(shown.map((s) => s.title)).size;
const uniqText = new Set(shown.map((s) => s.text)).size;
const withFirm = shown.filter((s) => s.firm).length;
const forms = {};
for (const s of shown) forms[s.form ?? '?'] = (forms[s.form ?? '?'] ?? 0) + 1;
say(`## Simulierter Strom (${N} Meldungen, alle 20 Minuten, Startwert ${SEED})`);
say();
say(`- übertragen: ${res.wirtschaft} (${pct(res.wirtschaft, N)}), Lagemeldung: ${res.lage} (${pct(res.lage, N)}), zusammengefasst: ${res.merged} (${pct(res.merged, N)}), unsichtbar: ${res.still} (${pct(res.still, N)})`);
say(`- gezeigt: ${shown.length}, davon als Fortsetzung formuliert: ${wb.stats.fortsetzung}`);
say(`- identische Schlagzeilen: ${shown.length - uniq} (${pct(shown.length - uniq, shown.length)}), identische Texte: ${shown.length - uniqText} (${pct(shown.length - uniqText, shown.length)})`);
say(`- Meldungen mit Spielfirma: ${withFirm} (${pct(withFirm, shown.length)}), verschiedene Firmen: ${new Set(shown.map((s) => s.firm).filter(Boolean)).size}`);
say(`- Schlagzeilenformen: ${Object.entries(forms).map(([k, v]) => `${k} ${v}`).join(', ')} (A Kern, B Kern: Folge, C Kern – Folge, D Folge: Kern, E Frage, F Stimme, G Fortsetzung, L Lage)`);
say();

// ---------------------------------------------------------------- Beispiele
say(`## ${EX} Beispiele (Original → Schlagzeile → Meldungstext)`);
say();
const step = Math.max(1, Math.floor(shown.length / EX));
for (let i = 0, k = 0; i < shown.length && k < EX; i += step, k++) {
  const s = shown[i];
  say(`${k + 1}. ${s.orig}`);
  say(`   - **${s.title}** (${s.source}; ${s.kind === 'lage' ? 'Lagemeldung' : `${SUBS[s.sub]?.label ?? s.what}, ${s.dir === 'up' ? 'aufwärts' : 'abwärts'}`})`);
  say(`   - ${s.text}`);
}
const md = `${lines.join('\n')}\n`;
if (OUT) { fs.writeFileSync(OUT, md); console.log(`Bericht geschrieben: ${OUT}`); } else process.stdout.write(md);
