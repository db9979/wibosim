// Spielerfirmen, Paket „Strategie“: gemeinsame Grundlagen für Verantwortungs-Rating (firmesg.js), Tochterfirmen
// (firmsubs.js), Auslandsmärkte (firmabroad.js) und Tarifrunde (firmlabor.js). Gebündelt von firmplus.js.
//
// Grundsätze wie in Schritt C (firmops.js): Nichts wirkt direkt auf den Kurs. Ausgaben laufen über das Quartalsbudget
// (firmplay.js) und die Firmenkasse (firmops.book), dauerhafte Wirkungen über das Gewinnniveau (firmops.level), jede
// Buchung mit Ursache für die Gewinnbrücke (firminfo.js BRIDGE: verantwortung, ausland, toechter, tarif).
import * as C from './firmops.js';
import * as P from './firmplay.js';
import { clamp, uid } from './util.js';

/** neue Budgetposten (Anzeige „Investitionsbudget“ in firmplay.view) – erst beim ersten Gebrauch eintragen: firmplay.js
 *  kann beim Laden dieses Moduls noch nicht ausgewertet sein (gegenseitige Importe der Firmenmodule) */
export function budgetKinds() { if (!P.BUDGET_KINDS.toechter) Object.assign(P.BUDGET_KINDS, { verantwortung: 'Nachhaltiger Umbau', ausland: 'Auslandsmärkte', toechter: 'Tochterfirmen' }); }

/** Bewertungsmaßstab für „lohnt sich das?“: Wert einer Firma in Quartalsgewinnen (KGV 15 im Jahr) */
export const VQ_REF = 60;

export const mio = (x) => `${(x / 1e6).toLocaleString('de-DE', { maximumFractionDigits: Math.abs(x) >= 1e8 ? 0 : 1 })} Mio. €`;
export const pctS = (x, d = 0) => `${(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;
export const qdOf = (F) => Math.max(3, F.cfg.quarterDays ?? 21);
/** Teil eingeschaltet? (Steuerung an und eigene Einstellung nicht aus) */
export const on = (F, key) => C.on(F) && F.cfg[key] !== false;

/** Aktion nur durch den Gründer (Vorstand) einer laufenden Firma */
export function founderOnly(F, p, key, label) {
  const pf = F.founderFirm(p);
  if (pf.status === 'ipo' || pf.status === 'closed') throw new Error(pf.status === 'ipo' ? 'Während der Zeichnungsfrist ruht der Betrieb der Vorstandsentscheidungen' : 'Die Firma ist beendet');
  if (!on(F, key)) throw new Error(`${label} ist derzeit abgeschaltet`);
  C.ensure(pf);
  const s = F.stockOf(pf);
  if (!s?.fund) throw new Error('Firma nicht gefunden');
  return { pf, s };
}
/** Ausgabe aus dem Quartalsbudget (mit Rückfrage beim Überziehen) und der Firmenkasse */
export function spend(F, pf, s, real, kind, o = {}, what = '') {
  budgetKinds();
  const over = P.gate(F, pf, s, real, { over: !!o.over });
  C.mut(F, pf, s, () => C.book(F, pf, s, -real), kind);
  P.spend(F, pf, s, real, kind);
  if (over) P.charge(F, pf, s, over, what || P.BUDGET_KINDS[kind] || kind);
}
/** freies Quartalsbudget (Bots; ohne Budget-Regel unbegrenzt) */
export function budgetFree(F, pf, s) {
  if (F.cfg.firmBudgetEnabled === false || !s?.fund) return Infinity;
  try { const b = P.budget(F, pf, s); return Math.max(0, b.limit - b.used); } catch { return Infinity; }
}
/** Meldung (notiert: mit Kürzel und Chronik) */
export function news(F, pf, title, sentiment = 0, extra = {}) {
  const g = F.g;
  const listed = pf.status === 'listed';
  const n = { id: `firms-${pf.id}-${uid(3)}`, title, source: extra.source ?? 'Unternehmensmeldung', real: false, sentiment, sectors: [pf.sector], ...(listed ? { symbol: pf.symbol, affected: [pf.symbol] } : {}), ts: Date.now(), ...(extra.press ? { press: extra.press } : {}) };
  g.addNews(n, false);
  if (listed && extra.chronicle) g.chronicle?.add?.(pf.symbol, { kind: extra.chronicle, title: extra.short ?? title });
  return n;
}
/** fester Zufall je Schlüssel (gleiche Eingabe → gleiche Folge) */
export function seeded(key) {
  let h = 2166136261;
  for (const ch of String(key)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return () => { h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5) >>> 0; return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
}
/** Normalverteilt (Box-Muller) aus einer Zufallsquelle */
export function normal(rnd = Math.random) { return Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()); }
/** Gewinnniveau-Faktor beim Ändern um k (sicher gegen −100 %) */
export const lv = (k) => clamp(k, -0.6, 0.6);
/** Verlauf (neueste zuerst) begrenzen */
export const front = (arr, x, n = 8) => [x, ...(arr ?? [])].slice(0, n);
