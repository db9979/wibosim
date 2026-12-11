// Prüfwerkzeug für Autoren der Offline-Texte (server/src/offtext): rendert je Zweck viele Beispiele mit wechselnden
// Daten (beispiel(i) des Zwecks), nacheinander mit Gedächtnis wie im Spiel, und misst:
//   - Varianz: Anteil verschiedener Sätze, häufigste Sätze, Wiederholung desselben Satzes in zwei Texten hintereinander
//   - Fehler: Texte, die die Prüfung nicht bestehen (offener Platzhalter, Zahlwort, echte Namen …) bzw. ganz ausfallen
//   - Länge: kürzester, mittlerer, längster Text
//   - Anfang: Anteil der Texte, deren erste drei Wörter einem der zehn Texte davor gleichen (Zweck mit Zielwert: höchstens 30 %)
// Aufruf (im Ordner server):
//   node scripts/offtext-check.mjs                       alle Zwecke, 500 Beispiele
//   node scripts/offtext-check.mjs --zweck popWeek       nur Zwecke, deren Id so beginnt (mehrfach oder mit Komma)
//   node scripts/offtext-check.mjs --gebiet b            nur ein Gebiet (a, b, c, d)
//   node scripts/offtext-check.mjs --beispiele 200       Zahl der Beispiele
//   node scripts/offtext-check.mjs --zeigen 5            die ersten 5 Texte je Zweck ausgeben
//   node scripts/offtext-check.mjs --streng              Exitcode 1, wenn ein Zielwert verfehlt ist
// Zielwerte (docs/OFFLINE-TEXTE.md): ≥ 90 % verschiedene Sätze, 0 Wiederholungen in Folge, 0 Ausfälle.
import { OffText, REGISTRY } from '../src/offtext/index.js';
import { saetze, norm } from '../src/offtext/engine.js';
import { textIssue } from '../src/offtext/check.js';

const args = process.argv.slice(2);
const opt = (k, d = null) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const flag = (k) => args.includes(`--${k}`);
const N = Math.max(1, Number(opt('beispiele', 500)) || 500);
const SHOW = Math.max(0, Number(opt('zeigen', 0)) || 0);
const only = args.flatMap((a, i) => (args[i - 1] === '--zweck' ? a.split(',') : [])).filter(Boolean);
const area = opt('gebiet');
export const ZIEL = { distinct: 0.9, inFolge: 0, ausfall: 0, anfang: 0.3 };
/** Zwecke, für die der Zielwert „Anfang“ gilt (Antworten des Coaches, die Spieler oft hintereinander lesen) */
export const ANFANG_PFLICHT = /^coach(Frage|Tipp)\./;

/** Ein Zweck: N Beispiele rendern und auswerten */
export function checkPurpose(id, n = N, { show = 0, ot = new OffText(), t0 = Date.UTC(2026, 2, 2, 7) } = {}) {
  const { def } = REGISTRY.get(id);
  const all = [], counts = new Map();
  let prev = new Set(), inRow = 0, fail = 0, issues = 0, lens = [], openRep = 0;
  const opens = [];
  const issueEx = new Map();
  const samples = [];
  for (let i = 0; i < n; i++) {
    const data = def.beispiel ? def.beispiel(i) : {};
    const now = t0 + i * 3 * 3_600_000;
    const r = ot.render(id, data, { day: Math.floor(i / 3), now });
    if (!r) { fail++; continue; }
    if (samples.length < show) samples.push(r);
    const bad = textIssue(r.text, {});
    if (bad) { issues++; if (issueEx.size < 5) issueEx.set(bad, r.text); }
    lens.push(r.text.length);
    const open = norm(r.text).split(' ').slice(0, 3).join(' ');
    if (opens.slice(-10).includes(open)) openRep++;
    opens.push(open);
    const ss = saetze(r.text).map(norm).filter((s) => s.length >= 12);
    const cur = new Set(ss);
    for (const s of cur) if (prev.has(s)) inRow++;
    prev = cur;
    for (const s of ss) { all.push(s); counts.set(s, (counts.get(s) ?? 0) + 1); }
  }
  const distinct = all.length ? counts.size / all.length : 1;
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, Number(process.env.OFFTEXT_TOP ?? 3)).filter(([, c]) => c > 1);
  lens.sort((a, b) => a - b);
  return { id, n, saetze: all.length, distinct, inFolge: inRow, ausfall: fail, pruefung: issues, anfang: opens.length ? openRep / opens.length : 0, issueEx: [...issueEx], top, samples,
    len: lens.length ? { min: lens[0], mittel: Math.round(lens.reduce((a, b) => a + b, 0) / lens.length), max: lens.at(-1) } : null,
    stats: ot.st[id] ?? null };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  const ids = [...REGISTRY.keys()].filter((id) => (!only.length || only.some((o) => id.startsWith(o))) && (!area || REGISTRY.get(id).areaKey === area));
  if (!ids.length) { console.log('Keine Zwecke gefunden.'); process.exit(flag('streng') ? 1 : 0); }
  let miss = 0;
  console.log(`Offline-Texte: ${ids.length} Zwecke, je ${N} Beispiele\n`);
  for (const id of ids) {
    const r = checkPurpose(id, N, { show: SHOW });
    const ok = r.distinct >= ZIEL.distinct && r.inFolge <= ZIEL.inFolge && r.ausfall <= ZIEL.ausfall && !r.pruefung && (!ANFANG_PFLICHT.test(id) || r.anfang <= ZIEL.anfang);
    if (!ok) miss++;
    console.log(`${ok ? 'ok  ' : 'FEHL'} ${id.padEnd(28)} verschieden ${(r.distinct * 100).toFixed(1).padStart(5)} %  Sätze ${String(r.saetze).padStart(5)}  in Folge ${r.inFolge}  Ausfall ${r.ausfall}  Prüfung ${r.pruefung}  Anfang ${(r.anfang * 100).toFixed(0).padStart(3)} %  Länge ${r.len ? `${r.len.min}/${r.len.mittel}/${r.len.max}` : '–'}`);
    if (r.stats?.issues && Object.keys(r.stats.issues).length) console.log(`     verworfene Versuche: ${Object.entries(r.stats.issues).map(([k, v]) => `${k} ${v}×`).join(', ')}`);
    for (const [s, c] of r.top) console.log(`     ${c}× „${s.slice(0, 110)}“`);
    for (const [why, t] of r.issueEx) console.log(`     Prüfung: ${why} – ${t.slice(0, 160)}`);
    for (const s of r.samples) console.log(`   › ${s.title ? `[${s.title}] ` : ''}${s.text}${s.wer ? `  (${s.wer})` : ''}`);
  }
  console.log(`\n${miss ? `${miss} Zweck(e) verfehlen die Zielwerte` : 'Alle Zielwerte erreicht.'}`);
  if (flag('streng') && miss) process.exit(1);
}
