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
//   node scripts/offtext-check.mjs --md datei.md         Messwerte und Beispieltexte je Zweck als Markdown (mit --zeigen,
//                                                        Standard 6 Beispiele je Zweck), gruppiert nach Gebiet
// Zielwerte (docs/OFFLINE-TEXTE.md): ≥ 90 % verschiedene Sätze, 0 Wiederholungen in Folge, 0 Ausfälle; Satzbau:
// Eröffnung (erste 3 Wörter wie in einem der 10 vorigen Texte) ≤ 30 %, verschiedene Satzanfänge ≥ 40 % (struktur.js).
// Dazu gemeldet: Streuung der Satzlängen, Gleichtakt, Wortwiederholung im Text, doppelter Satzanfang, Grammatik-Treffer.
import { OffText, REGISTRY } from '../src/offtext/index.js';
import { saetze, norm } from '../src/offtext/engine.js';
import { textIssue, grammarIssue, STIL_MARKE_RE } from '../src/offtext/check.js';
import { struktur, strukturOk, ZIEL_STRUKTUR, EROEFFNUNG_FREI } from '../src/offtext/struktur.js';
import { KONTEXT_ZWECKE } from '../src/offtext/kontext.js';
import { SHARED, AREAS } from '../src/offtext/corpus/index.js';
import fs from 'node:fs';

const args = process.argv.slice(2);
const opt = (k, d = null) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const flag = (k) => args.includes(`--${k}`);
const N = Math.max(1, Number(opt('beispiele', 500)) || 500);
const MD = opt('md');
const SHOW = Math.max(0, Number(opt('zeigen', MD ? 6 : 0)) || 0);
const only = args.flatMap((a, i) => (args[i - 1] === '--zweck' ? a.split(',') : [])).filter(Boolean);
const area = opt('gebiet');
// anfang: Kurzname des Eröffnungs-Ziels (Coach-Tests); gemessen wird es einmal, in struktur.js (r.anfang = r.struktur.eroeffnung)
export const ZIEL = { distinct: 0.9, inFolge: 0, ausfall: 0, ...ZIEL_STRUKTUR, anfang: ZIEL_STRUKTUR.eroeffnung };
export { EROEFFNUNG_FREI };

/**
 * Stilmarken mitten im Satz: „@ironisch“ wirkt nur am Anfang einer Alternative (kontext.js stilAlts); in einer Auswahl
 * im Satz (`[@ironisch …|…]`) bliebe sie als Text stehen. Liefert [{stelle, t}] für die Regeln eines Zwecks, seines
 * Gebiets und die gemeinsamen Regeln (ohne Zweck: nur die gemeinsamen).
 */
export function stilMarkenImSatz(id = null) {
  const out = [];
  const seen = new Set();
  const walk = (x, where) => {
    if (typeof x === 'string') {
      const rest = x.replace(/^(?:@[a-zäöü]+\s+)+/u, '');
      if (STIL_MARKE_RE.test(rest)) out.push({ stelle: where, t: x.slice(0, 120) });
    } else if (Array.isArray(x)) x.forEach((a, i) => walk(a, `${where}#${i}`));
    else if (x && typeof x === 'object' && 't' in x) walk(x.t, where);
  };
  const rules = (obj, pre) => { if (!obj || seen.has(obj)) return; seen.add(obj); for (const [k, v] of Object.entries(obj)) walk(v, `${pre}${k}`); };
  if (id && REGISTRY.has(id)) { const { def, area } = REGISTRY.get(id); rules(def.rules, `${id}/`); rules(area.regeln, `${REGISTRY.get(id).areaKey}/`); }
  rules(SHARED, 'gemeinsam/');
  return out;
}

/** Nutzt der Zweck den Kontext (kx), ohne dass seine Beispiele einen mitbringen? true = Beispiel ohne Kontext */
export function kontextOhneBeispiel(id, n = 20) {
  const { def } = REGISTRY.get(id);
  const nutzt = !!KONTEXT_ZWECKE[id] || JSON.stringify(def.rules ?? {}).includes('kx');
  if (!nutzt || !def.beispiel) return false;
  for (let i = 0; i < n; i++) { try { if (def.beispiel(i)?.kx) return false; } catch { /* unten */ } }
  return true;
}

/** Ein Zweck: N Beispiele rendern und auswerten */
export function checkPurpose(id, n = N, { show = 0, ot = new OffText(), t0 = Date.UTC(2026, 2, 2, 7) } = {}) {
  const { def } = REGISTRY.get(id);
  const all = [], counts = new Map();
  let prev = new Set(), inRow = 0, fail = 0, issues = 0, lens = [];
  const issueEx = new Map();
  const samples = [];
  const texts = [];
  let grammatik = 0, stilmarken = 0;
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
    if (STIL_MARKE_RE.test(r.text)) stilmarken++;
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
    stats: ot.st[id] ?? null, struktur: st, grammatik, grammatikEx, stilmarken,
    stilImSatz: stilMarkenImSatz(id), kxOhneBeispiel: kontextOhneBeispiel(id) };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  const ids = [...REGISTRY.keys()].filter((id) => (!only.length || only.some((o) => id.startsWith(o))) && (!area || REGISTRY.get(id).areaKey === area));
  if (!ids.length) { console.log('Keine Zwecke gefunden.'); process.exit(flag('streng') ? 1 : 0); }
  let miss = 0;
  const schwach = [];
  const proGebiet = new Map();
  const t0 = performance.now();
  const md = [];   // --md: Abschnitte je Zweck
  console.log(`Offline-Texte: ${ids.length} Zwecke, je ${N} Beispiele\n`);
  for (const id of ids) {
    const r = checkPurpose(id, MD ? Math.max(N, SHOW) : N, { show: SHOW });
    const s = r.struktur;
    const frei = EROEFFNUNG_FREI.has(id);
    const sOk = strukturOk(s, frei ? { ...ZIEL_STRUKTUR, eroeffnung: 1 } : ZIEL_STRUKTUR);
    const ok = r.distinct >= ZIEL.distinct && r.inFolge <= ZIEL.inFolge && r.ausfall <= ZIEL.ausfall && !r.pruefung && sOk && !r.stilmarken && !r.stilImSatz.length && !r.kxOhneBeispiel;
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
    if (r.stilmarken) console.log(`     Stilmarke als Text in ${r.stilmarken} Texten`);
    for (const x of r.stilImSatz.slice(0, 5)) console.log(`     Stilmarke mitten im Satz (wirkt nicht, bliebe als Text stehen): ${x.stelle} „${x.t}“`);
    if (r.kxOhneBeispiel) console.log('     Kontext (kx) genutzt, aber beispiel(i) bringt keinen mit – Beispiel mit mitKontext(…) umhüllen');
    if (r.stats?.issues && Object.keys(r.stats.issues).length) console.log(`     verworfene Versuche: ${Object.entries(r.stats.issues).map(([k, v]) => `${k} ${v}×`).join(', ')}`);
    for (const [s, c] of r.top) console.log(`     ${c}× „${s.slice(0, 110)}“`);
    for (const [why, t] of r.issueEx) console.log(`     Prüfung: ${why} – ${t.slice(0, 160)}`);
    if (!MD) for (const s of r.samples) console.log(`   › ${s.title ? `[${s.title}] ` : ''}${s.text}${s.wer ? `  (${s.wer})` : ''}`);
    if (MD) md.push({ id, g, r, ok, sOk, frei });
  }
  if (MD) fs.writeFileSync(MD, mdBericht(md));
  const ms = performance.now() - t0;
  console.log(`\nSatzbau je Gebiet (Mittel): ${[...proGebiet].sort().map(([g, x]) => `${g.toUpperCase()}: Eröffnung ${(x.er / x.n * 100).toFixed(1)} %, Satzanfänge ${(x.an / x.n * 100).toFixed(1)} %, Streuung ${(x.st / x.n).toFixed(2)}, Gleichtakt ${(x.gt / x.n * 100).toFixed(1)} %`).join(' · ')}`);
  if (schwach.length) {
    console.log(`Satzbau-Ziele verfehlt (Eröffnung ≤ ${ZIEL.eroeffnung * 100} %, Satzanfänge ≥ ${ZIEL.anfaenge * 100} %):`);
    for (const [id, s] of schwach.sort((a, b) => b[1].eroeffnung - a[1].eroeffnung)) console.log(`  ${id.padEnd(28)} Eröffnung ${(s.eroeffnung * 100).toFixed(0)} %  Satzanfänge ${(s.anfaenge * 100).toFixed(0)} %`);
  }
  console.log(`Zeit: ${(ms / 1000).toFixed(1)} s für ${ids.length * N} Texte (${(ms / ids.length / N).toFixed(2)} ms je Text)`);
  if (MD) console.log(`Beispiele: ${MD}`);
  console.log(`\n${miss ? `${miss} Zweck(e) verfehlen die Zielwerte` : 'Alle Zielwerte erreicht.'}`);
  if (flag('streng') && miss) process.exit(1);
}

/** Markdown-Bericht (--md): je Gebiet eine Übersicht, je Zweck Messwerte, häufigste Sätze und Beispieltexte */
function mdBericht(rows) {
  const P = (x) => `${(x * 100).toFixed(1)} %`;
  const out = [`# Offline-Texte: Beispiele und Messwerte`, '', `${rows.length} Zwecke, je ${N} Beispiele für die Messung, ${SHOW} Beispieltexte je Zweck. `
    + `Ziel: verschiedene Sätze ≥ ${ZIEL.distinct * 100} %, Eröffnung wiederholt ≤ ${ZIEL.eroeffnung * 100} %, Satzanfänge ≥ ${ZIEL.anfaenge * 100} %, 0 Ausfälle, 0 Prüfungsfehler.`, ''];
  for (const g of [...new Set(rows.map((x) => x.g))].sort()) {
    const rs = rows.filter((x) => x.g === g);
    out.push(`## Gebiet ${g.toUpperCase()} – ${AREAS[g]?.name ?? g}`, '', '| Zweck | verschieden | Eröffnung wdh. | Satzanfänge | Ausfall | Prüfung | Grammatik | Länge | Ziel |', '|---|---|---|---|---|---|---|---|---|');
    for (const { id, r, ok } of rs) out.push(`| ${id} | ${P(r.distinct)} | ${P(r.struktur.eroeffnung)} | ${P(r.struktur.anfaenge)} | ${r.ausfall} | ${r.pruefung} | ${r.grammatik} | ${r.len ? `${r.len.min}/${r.len.mittel}/${r.len.max}` : '–'} | ${ok ? 'ok' : '**verfehlt**'} |`);
    out.push('');
    for (const { id, r } of rs) {
      out.push(`### ${id}${REGISTRY.get(id).def.label ? ` – ${REGISTRY.get(id).def.label}` : ''}`, '');
      if (r.top.length) out.push(`Häufigste Sätze: ${r.top.map(([t, c]) => `${c}× „${t.slice(0, 90)}“`).join(' · ')}`, '');
      for (const x of r.samples) out.push(`- ${x.title ? `**${x.title}** – ` : ''}${x.text.replace(/\n+/g, ' ¶ ')}${x.wer ? ` _(${x.wer})_` : ''}`);
      out.push('');
    }
  }
  return out.join('\n');
}
