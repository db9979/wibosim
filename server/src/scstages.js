// Lieferkette: Anmeldung weiterer Stufen und Entscheidungsarten (docs/LIEFERKETTE.md 2.4). Eigenes Modul ohne Importe,
// damit die Register schon stehen, wenn sich firmlog.js über den Importkreis (firmsc → firmops → … → firm.js → firmlog)
// meldet, bevor firmsc.js ausgewertet ist.
/** Stufen ab 2: {day, quarter, shift, view, adminRow, diag, close, holdRate, stockCap} (siehe firmsc.js) */
export const STAGES = [];
export function registerStage(def) { if (def && !STAGES.includes(def)) STAGES.push(def); }
/** Entscheidungsarten: apply(F, pf, s, d, opt, by) setzt die gewählte Möglichkeit um */
export const KINDS = new Map();
export function registerKind(kind, def) { KINDS.set(kind, def); }
