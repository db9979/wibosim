// Offline-Texte: Varianz-Messung je Zweck für die Text-Werkstatt (dieselben Kennzahlen wie scripts/offtext-check.mjs,
// dazu die Wiederholung der Satzanfänge). Läuft im Worker (werkstatt-worker.js), nie im Spieltakt.
import { OffText, REGISTRY } from './index.js';
import { saetze, norm } from './engine.js';
import { textIssue } from './check.js';

/** Satzanfang eines Textes in Vergleichsform: die ersten drei Wörter */
export const eroeffnung = (t) => norm(saetze(t)[0] ?? '').split(' ').slice(0, 3).join(' ');

/**
 * Einen Zweck n-mal mit den Beispieldaten rendern (mit Gedächtnis wie im Spiel) und messen:
 * {id, n, saetze, distinct, inFolge, eroeffnungWdh, ausfall, pruefung, len {min, mittel, max}}
 */
export function measurePurpose(id, n = 200, { ot = new OffText(), t0 = Date.UTC(2026, 2, 2, 7) } = {}) {
  const reg = REGISTRY.get(id);
  if (!reg) return null;
  const { def } = reg;
  const counts = new Map();
  let all = 0, prev = new Set(), inRow = 0, fail = 0, issues = 0, openRep = 0, texts = 0;
  const lens = [];
  const opens = [];
  for (let i = 0; i < n; i++) {
    let data = {};
    try { data = def.beispiel ? def.beispiel(i) : {}; } catch { data = {}; }
    const r = ot.render(id, data, { day: Math.floor(i / 3), now: t0 + i * 3 * 3_600_000, still: true });
    if (!r) { fail++; continue; }
    texts++;
    if (textIssue(r.text, {})) issues++;
    lens.push(r.text.length);
    const op = eroeffnung(r.text);
    if (op && opens.slice(-10).includes(op)) openRep++;
    opens.push(op);
    const ss = saetze(r.text).map(norm).filter((s) => s.length >= 12);
    const cur = new Set(ss);
    for (const s of cur) if (prev.has(s)) inRow++;
    prev = cur;
    for (const s of ss) { all++; counts.set(s, (counts.get(s) ?? 0) + 1); }
  }
  lens.sort((a, b) => a - b);
  return {
    id, n, saetze: all, distinct: all ? Math.round((counts.size / all) * 1000) / 1000 : 1, inFolge: inRow,
    eroeffnungWdh: texts ? Math.round((openRep / texts) * 1000) / 1000 : 0, ausfall: fail, pruefung: issues,
    len: lens.length ? { min: lens[0], mittel: Math.round(lens.reduce((a, b) => a + b, 0) / lens.length), max: lens.at(-1) } : null,
  };
}
