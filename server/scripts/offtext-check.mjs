// Prüfwerkzeug für Autoren der Offline-Texte (server/src/offtext): rendert je Zweck viele Beispiele mit wechselnden
// Daten (beispiel(i) des Zwecks), nacheinander mit Gedächtnis wie im Spiel, und misst:
//   - Varianz: Anteil verschiedener Sätze, häufigste Sätze, Wiederholung desselben Satzes in zwei Texten hintereinander
//   - Fehler: Texte, die die Prüfung nicht bestehen (offener Platzhalter, Zahlwort, echte Namen …) bzw. ganz ausfallen
//   - Länge: kürzester, mittlerer, längster Text
//   - Satzbau (struktur.js): u. a. Eröffnung = Anteil der Texte, deren erste drei Wörter einem der zehn Texte davor gleichen
// Aufruf (im Ordner server):
//   node scripts/offtext-check.mjs                       alle Zwecke, 500 Beispiele
//   node scripts/offtext-check.mjs --zweck popWeek       nur Zwecke, deren Id so beginnt (mehrfach oder mit Komma)
//   node scripts/offtext-check.mjs --gebiet b            nur ein Gebiet (a, b, c, d)
//   node scripts/offtext-check.mjs --beispiele 200       Zahl der Beispiele
//   node scripts/offtext-check.mjs --zeigen 5            die ersten 5 Texte je Zweck ausgeben
//   node scripts/offtext-check.mjs --streng              Exitcode 1, wenn ein Zielwert verfehlt ist
// Zielwerte (docs/OFFLINE-TEXTE.md): ≥ 90 % verschiedene Sätze, 0 Wiederholungen in Folge, 0 Ausfälle; Satzbau:
// Eröffnung (erste 3 Wörter wie in einem der 10 vorigen Texte) ≤ 30 %, verschiedene Satzanfänge ≥ 40 % (struktur.js).
// Dazu gemeldet: Streuung der Satzlängen, Gleichtakt, Wortwiederholung im Text, doppelter Satzanfang, Grammatik-Treffer.
import { OffText, REGISTRY } from '../src/offtext/index.js';
import { saetze, norm } from '../src/offtext/engine.js';
import { textIssue, grammarIssue } from '../src/offtext/check.js';
import { struktur, strukturOk, ZIEL_STRUKTUR, EROEFFNUNG_FREI } from '../src/offtext/struktur.js';

const args = process.argv.slice(2);
const opt = (k, d = null) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const flag = (k) => args.includes(`--${k}`);
const N = Math.max(1, Number(opt('beispiele', 500)) || 500);
const SHOW = Math.max(0, Number(opt('zeigen', 0)) || 0);
const only = args.flatMap((a, i) => (args[i - 1] === '--zweck' ? a.split(',') : [])).filter(Boolean);
const area = opt('gebiet');
// anfang: Kurzname des Eröffnungs-Ziels (Coach-Tests); gemessen wird es einmal, in struktur.js (r.anfang = r.struktur.eroeffnung)
export const ZIEL = { distinct: 0.9, inFolge: 0, ausfall: 0, ...ZIEL_STRUKTUR, anfang: ZIEL_STRUKTUR.eroeffnung };
export { EROEFFNUNG_FREI };

/** Ein Zweck: N Beispiele rendern und auswerten */
export function checkPurpose(id, n = N, { show = 0, ot = new OffText(), t0 = Date.UTC(2026, 2, 2, 7) } = {}) {
  const { def } = REGISTRY.get(id);
  const all = [], counts = new Map();
  let prev = new Set(), inRow = 0, fail = 0, issues = 0, lens = [];
  const issueEx = new Map();
  const samples = [];
  const texts = [];
  let grammatik = 0;
  const grammatikEx = [];
  for (let i = 0; i < n; i++) {
    const data = def.beispiel ? def.beispiel(i) : {};
    const now = t0 + i * 3 * 3_600_000;
    const r = ot.render(id, data, { day: Math.floor(i / 3), now });
    if (!r) { fail++; continue; }
    if (samples.length < show) samples.push(r);
    const bad = textIssue(r.text, {});
    if (bad) { issues++; if (issueEx.size < 5) issueEx.set(bad, r.text); }
    lens.push(r.text.length);
    texts.push(r.text);
    const gi = grammarIssue(r.text);
    if (gi) { grammatik++; if (grammatikEx.length < 3) grammatikEx.push(gi); }
    const ss = saetze(r.text).map(norm).filter((s) => s.length >= 12);
    const cur = new Set(ss);
    for (const s of cur) if (prev.has(s)) inRow++;
    prev = cur;
    for (const s of ss) { all.push(s); counts.set(s, (counts.get(s) ?? 0) + 1); }
  }
  const distinct = all.length ? counts.size / all.length : 1;
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, Number(process.env.OFFTEXT_TOP ?? 3)).filter(([, c]) => c > 1);
  lens.sort((a, b) => a - b);
  const st = struktur(texts);
  return { id, n, saetze: all.length, distinct, inFolge: inRow, ausfall: fail, pruefung: issues, anfang: st.eroeffnung, issueEx: [...issueEx], top, samples,
    len: lens.length ? { min: lens[0], mittel: Math.round(lens.reduce((a, b) => a + b, 0) / lens.length), max: lens.at(-1) } : null,
    stats: ot.st[id] ?? null, struktur: st, grammatik, grammatikEx };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  const ids = [...REGISTRY.keys()].filter((id) => (!only.length || only.some((o) => id.startsWith(o))) && (!area || REGISTRY.get(id).areaKey === area));
  if (!ids.length) { console.log('Keine Zwecke gefunden.'); process.exit(flag('streng') ? 1 : 0); }
  let miss = 0;
  const schwach = [];
  const proGebiet = new Map();
  const t0 = performance.now();
  console.log(`Offline-Texte: ${ids.length} Zwecke, je ${N} Beispiele\n`);
  for (const id of ids) {
    const r = checkPurpose(id, N, { show: SHOW });
    const s = r.struktur;
    const frei = EROEFFNUNG_FREI.has(id);
    const sOk = strukturOk(s, frei ? { ...ZIEL_STRUKTUR, eroeffnung: 1 } : ZIEL_STRUKTUR);
    const ok = r.distinct >= ZIEL.distinct && r.inFolge <= ZIEL.inFolge && r.ausfall <= ZIEL.ausfall && !r.pruefung && sOk;
    if (!ok) miss++;
    if (!sOk) schwach.push([id, s]);
    const g = REGISTRY.get(id).areaKey;
    const pg = proGebiet.get(g) ?? { n: 0, er: 0, an: 0, st: 0, gt: 0 };
    pg.n++; pg.er += s.eroeffnung; pg.an += s.anfaenge; pg.st += s.streuung ?? 0; pg.gt += s.gleichtakt;
    proGebiet.set(g, pg);
    const P = (x) => `${(x * 100).toFixed(0).padStart(3)} %`;
    console.log(`${ok ? 'ok  ' : 'FEHL'} ${id.padEnd(28)} verschieden ${(r.distinct * 100).toFixed(1).padStart(5)} %  Sätze ${String(r.saetze).padStart(5)}  in Folge ${r.inFolge}  Ausfall ${r.ausfall}  Prüfung ${r.pruefung}  Länge ${r.len ? `${r.len.min}/${r.len.mittel}/${r.len.max}` : '–'}`);
    console.log(`     Satzbau: Eröffnung wdh. ${P(s.eroeffnung)}${frei ? ' (frei)' : ''}  Satzanfänge ${P(s.anfaenge)}  Streuung ${s.streuung == null ? '–' : s.streuung.toFixed(2)}  Gleichtakt ${P(s.gleichtakt)}  Wort nah ${P(s.wortnah)}  Anfang doppelt ${P(s.anfangDoppelt)}  Grammatik ${r.grammatik}`);
    if (!sOk) for (const [k, c] of s.topEroeffnung) console.log(`     Eröffnung ${c}× „${k}“`);
    if (!sOk) for (const [k, c] of s.topAnfaenge) console.log(`     Satzanfang ${c}× „${k}“`);
    for (const gi of r.grammatikEx) console.log(`     Grammatik: ${gi}`);
    if (r.stats?.issues && Object.keys(r.stats.issues).length) console.log(`     verworfene Versuche: ${Object.entries(r.stats.issues).map(([k, v]) => `${k} ${v}×`).join(', ')}`);
    for (const [s, c] of r.top) console.log(`     ${c}× „${s.slice(0, 110)}“`);
    for (const [why, t] of r.issueEx) console.log(`     Prüfung: ${why} – ${t.slice(0, 160)}`);
    for (const s of r.samples) console.log(`   › ${s.title ? `[${s.title}] ` : ''}${s.text}${s.wer ? `  (${s.wer})` : ''}`);
  }
  const ms = performance.now() - t0;
  console.log(`\nSatzbau je Gebiet (Mittel): ${[...proGebiet].sort().map(([g, x]) => `${g.toUpperCase()}: Eröffnung ${(x.er / x.n * 100).toFixed(1)} %, Satzanfänge ${(x.an / x.n * 100).toFixed(1)} %, Streuung ${(x.st / x.n).toFixed(2)}, Gleichtakt ${(x.gt / x.n * 100).toFixed(1)} %`).join(' · ')}`);
  if (schwach.length) {
    console.log(`Satzbau-Ziele verfehlt (Eröffnung ≤ ${ZIEL.eroeffnung * 100} %, Satzanfänge ≥ ${ZIEL.anfaenge * 100} %):`);
    for (const [id, s] of schwach.sort((a, b) => b[1].eroeffnung - a[1].eroeffnung)) console.log(`  ${id.padEnd(28)} Eröffnung ${(s.eroeffnung * 100).toFixed(0)} %  Satzanfänge ${(s.anfaenge * 100).toFixed(0)} %`);
  }
  console.log(`Zeit: ${(ms / 1000).toFixed(1)} s für ${ids.length * N} Texte (${(ms / ids.length / N).toFixed(2)} ms je Text)`);
  console.log(`\n${miss ? `${miss} Zweck(e) verfehlen die Zielwerte` : 'Alle Zielwerte erreicht.'}`);
  if (flag('streng') && miss) process.exit(1);
}
