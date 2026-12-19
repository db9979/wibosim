// Insiderinformation der Spielerfirmen: gemeinsame Hilfe für Großkunden (firmclients.js) und die Lieferkette (firmsc.js,
// docs/LIEFERKETTE.md Abschnitt 2.8). Bei notierten Firmen ändert ein wesentliches Ereignis nur die wahre Erwartung
// (f.gbias) und legt pf.inside an – der Konsens folgt erst mit der Ad-hoc-Meldung bzw. den Zahlen. Kurz vor den Zahlen,
// als Startup oder mit abgeschalteten Insiderereignissen geht die Wirkung direkt ins Gewinnniveau. Nie direkt auf den Kurs.
import * as C from './firmops.js';
import { r2, uid } from './util.js';

/**
 * Wirkung x (relative Änderung des Gewinnniveaus) als Insiderinformation bzw. direkt. kind: Art aus firmmodel.INSIDE,
 * why: Ursache für die Gewinnbrücke. true = als Insiderinformation angelegt.
 */
export function insideShift(F, pf, s, x, kind, text, why) {
  const f = s?.fund;
  if (!f || !x) return;
  // Insiderereignisse abgeschaltet (firmInsideEvents): die Wirkung geht direkt ins Gewinnniveau
  if (pf.status === 'listed' && F.cfg.firmInsideEvents !== false && Number.isFinite(f.nextEarningsDay) && f.nextEarningsDay - F.g.day > 3) {
    f.gbias = (1 + (f.gbias ?? 0)) / (1 + x) - 1;
    pf.inside = [...(pf.inside ?? []), { id: uid(3), day: F.g.day, report: pf.reports, kind, x: r2(x * 1000) / 1000, text, src: why, published: false }].slice(-6);
    return true;
  }
  C.mut(F, pf, s, () => C.level(s, x), why);
  return false;
}

/**
 * Lieferkette: wesentlich ab |x| ≥ firmScAdhocK. Unwesentlich oder Startup → { level: false } – der Aufrufer bucht dann
 * in der Kasse (Abweichungsrechnung). Wesentlich → über das Gewinnniveau (insideShift); einmalige Ereignisse (oneOff)
 * nimmt firmsc.quarter nach dem nächsten Bericht wieder heraus (pf.sc.oneOff).
 */
export function scInside(F, pf, s, x, kind, text, why, { oneOff = false } = {}) {
  if (!s?.fund || !Number.isFinite(x) || !x) return { level: false, inside: false };
  const K = Number(F.cfg.firmScAdhocK ?? 0.05);
  if (pf.status !== 'listed' || Math.abs(x) < K) return { level: false, inside: false };
  const inside = insideShift(F, pf, s, x, kind, text, why) === true;
  if (oneOff && pf.sc) pf.sc.oneOff = [...(pf.sc.oneOff ?? []), { x, r: pf.reports, why, day: F.g.day }].slice(-8);
  return { level: true, inside };
}
