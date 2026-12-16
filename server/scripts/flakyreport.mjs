// Bericht des wöchentlichen Volllaufs (.github/workflows/weekly.yml): liest die Ergebnisse aller Wiederholungen
// (Testsuite je Teil, Smoketest, Prüf-Simulation) und schreibt eine Markdown-Zusammenfassung – welche Tests in wie
// vielen Wiederholungen fehlgeschlagen sind. Fällt ein Test nur in manchen Wiederholungen durch, ist er wackelig.
//
//   node scripts/flakyreport.mjs <ordner> [--fail]
//
// <ordner> enthält je Lauf einen Unterordner mit meta.json ({kind: 'test'|'smoke'|'soak', label, rep, code}) und
// out.log (bei Tests TAP-Ausgabe von node --test). Mit --fail endet das Skript mit Code 1, wenn ein Lauf rot war.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Ort eines Tests unabhängig vom Rechner, auf dem er lief: „src/x.test.js:12“ */
function relLoc(loc, root) {
  const r = path.relative(root, loc);
  if (!r.startsWith('..') && !path.isAbsolute(r)) return r;
  const i = loc.lastIndexOf('/server/');
  return i >= 0 ? loc.slice(i + 8) : loc;
}

/**
 * Fehlgeschlagene Blatt-Tests aus TAP-Ausgabe als „datei:zeile › name“ (Elterntests, die nur wegen eines
 * Untertests rot sind, zählen nicht extra).
 * @param {string} tap @param {string} [root]
 */
export function tapFailures(tap, root = ROOT) {
  const lines = tap.split('\n');
  const res = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\s*)not ok \d+ - (.*)$/.exec(lines[i]);
    if (!m) continue;
    let loc = '';
    let isParent = false;
    for (let j = i + 1; j < lines.length && j < i + 40; j++) {
      if (/^\s*(not )?ok \d+ - /.test(lines[j])) break;
      const l = /location: '(.*)'/.exec(lines[j]);
      if (l && !loc) loc = relLoc(l[1].replace(/:\d+$/, ''), root);
      if (/failureType: 'subtestsFailed'/.test(lines[j])) isParent = true;
    }
    if (!isParent) res.push(`${loc} › ${m[2]}`);
  }
  return res;
}

/** Fehlermeldungen des Smoketests (Block „N Fehler:“ am Ende der Ausgabe) */
export function smokeErrors(log) {
  const m = /\n\d+ Fehler:\n((?: {2}.*\n?)+)/.exec(log);
  return m ? m[1].split('\n').map((l) => l.trim()).filter(Boolean) : [];
}

/** verletzte Invarianten der Prüf-Simulation */
export const soakErrors = (log) => [...log.matchAll(/^INVARIANTE VERLETZT.*$/gm)].map((m) => m[0].trim());

/** alle Läufe aus dem Ergebnisordner: [{kind, label, rep, code, fails}] */
export function collect(dir, root = ROOT) {
  const runs = [];
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const p = path.join(dir, d.name);
    let meta;
    try { meta = JSON.parse(fs.readFileSync(path.join(p, 'meta.json'), 'utf8')); } catch { continue; }
    const log = fs.existsSync(path.join(p, 'out.log')) ? fs.readFileSync(path.join(p, 'out.log'), 'utf8') : '';
    const fails = meta.kind === 'test' ? tapFailures(log, root) : meta.kind === 'smoke' ? smokeErrors(log) : soakErrors(log);
    runs.push({ kind: meta.kind, label: String(meta.label ?? d.name), rep: Number(meta.rep ?? 1), code: Number(meta.code), fails: [...new Set(fails)] });
  }
  return runs.sort((a, b) => a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label) || a.rep - b.rep);
}

const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
// gleiche Meldung mit anderen Zahlen (Pixel, Millisekunden) zählt als dieselbe
const msgKey = (s) => s.replace(/\d+(?:[.,]\d+)?/g, '#');
const KIND = { test: 'Testsuite', smoke: 'Smoketest', soak: 'Prüf-Simulation' };

/**
 * Markdown-Bericht über alle Läufe.
 * @param {{kind: string, label: string, rep: number, code: number, fails: string[]}[]} runs
 * @returns {{md: string, red: number, flaky: number, broken: number}}
 */
export function report(runs) {
  const out = ['## Wöchentlicher Volllauf', ''];
  if (!runs.length) return { md: `${out.join('\n')}Keine Ergebnisse gefunden – sind alle Läufe ausgefallen?\n`, red: 1, flaky: 0, broken: 0 };
  out.push('| Teil | Läufe | grün | rot |', '|---|---:|---:|---:|');
  for (const k of Object.keys(KIND)) {
    const rs = runs.filter((r) => r.kind === k);
    if (rs.length) out.push(`| ${KIND[k]} | ${rs.length} | ${rs.filter((r) => r.code === 0).length} | ${rs.filter((r) => r.code !== 0).length} |`);
  }
  out.push('');
  // je Fehler (Test bzw. Meldung): in wie vielen Wiederholungen derselben Gruppe (Teil der Suite, Smoketest, Seed)
  const groups = new Map();   // kind|label → Läufe
  for (const r of runs) { const g = `${r.kind}|${r.label}`; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); }
  const rows = [];
  for (const [g, rs] of groups) {
    const [kind, label] = g.split('|');
    const hits = new Map();   // Schlüssel → {text, n}
    for (const r of rs) {
      for (const k of new Set(r.fails.map((f) => (kind === 'test' ? f : msgKey(f))))) {
        const h = hits.get(k) ?? { text: r.fails.find((f) => (kind === 'test' ? f : msgKey(f)) === k), n: 0 };
        h.n++;
        hits.set(k, h);
      }
    }
    for (const h of hits.values()) rows.push({ kind, label, text: h.text, n: h.n, of: rs.length });
    // rot ohne erkennbaren Einzelfehler: Abbruch, Zeitüberschreitung, Absturz
    const silent = rs.filter((r) => r.code !== 0 && !r.fails.length).length;
    if (silent) rows.push({ kind, label, text: `Lauf rot ohne erkennbaren Einzelfehler (Abbruch oder Zeitüberschreitung, Exit-Code ${[...new Set(rs.filter((r) => r.code !== 0 && !r.fails.length).map((r) => r.code))].join('/')})`, n: silent, of: rs.length });
  }
  rows.sort((a, b) => (b.n < b.of) - (a.n < a.of) || b.n - a.n || a.text.localeCompare(b.text));
  const flaky = rows.filter((r) => r.n < r.of).length, broken = rows.length - flaky;
  if (!rows.length) out.push('Alle Wiederholungen grün – keine wackligen Tests gefunden.');
  else {
    out.push(`**${flaky} wackelig** (nur in manchen Wiederholungen rot), **${broken} immer rot**.`, '');
    out.push('| Einordnung | Teil | Gruppe | Fehlgeschlagen | Test bzw. Meldung |', '|---|---|---|---:|---|');
    for (const r of rows) out.push(`| ${r.n < r.of ? 'wackelig' : 'immer rot'} | ${KIND[r.kind] ?? r.kind} | ${cell(r.label)} | ${r.n} von ${r.of} | ${cell(r.text)} |`);
  }
  return { md: `${out.join('\n')}\n`, red: runs.filter((r) => r.code !== 0).length, flaky, broken };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith('--'));
  if (!dir) { console.error('Aufruf: node scripts/flakyreport.mjs <ordner> [--fail]'); process.exit(2); }
  const r = report(fs.existsSync(dir) ? collect(dir) : []);
  process.stdout.write(r.md);
  if (args.includes('--fail') && r.red) process.exitCode = 1;
}
