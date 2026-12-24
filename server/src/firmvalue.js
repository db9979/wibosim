// Anteilswert nicht notierter Spielerfirmen (docs/BALANCING.md, Abschnitt 68; docs/FIRMA-BUCHHALTUNG.md, Abschnitt 26).
//
// Bis Version 0.258 zählte vor dem Börsengang allein der Buchwert: Er wuchs jedes Quartal um den Gewinn und kannte weder
// Zinsen noch Konjunktur noch Kursschwankungen. Eine Firma, die nie an die Börse ging, war dadurch eine Geldanlage fast ohne
// Risiko. Jetzt gilt ein marktnaher Wert, wie ihn ein Beteiligungsfonds ansetzt:
//
//   Anteilswert (alle Aktien) = BOOK_W × Buchwert + (1 − BOOK_W) × d × Marktwert
//
//   Buchwert   Eigenkapital, nach einer Wertminderung mit dem noch verteilten Teil (firmacc.softStake)
//   Marktwert  innerer Wert nach denselben Regeln wie bei notierten Firmen (Gewinne, Zinsen, Branche, Rohstoffe, Bonität)
//              einschließlich der dauerhaften Kursschwankung vergleichbarer Aktien (dayNoise)
//   d          Abgleich je Firma (pf.mv.d): so gewählt, dass der Anteilswert bei Gründung, Laden eines älteren
//              Spielstands, Einstieg, Nachschuss und Ausschüttung nie springt; dazwischen fest
//
// Zahlungen zwischen Inhabern und Firma ändern den Anteilswert genau um den gezahlten Betrag (settle). Neues Geld hebt den
// Marktwert höchstens um sich selbst (gainK), eine Ausschüttung senkt ihn mindestens um sich selbst (lossK) – Hin- und
// Herschieben schafft also auch keinen Wert, der erst beim Börsengang sichtbar würde.
import * as ACC from './firmacc.js';
import { clamp } from './util.js';
import { hashGauss } from './margins.js';

/** Gewicht des Buchwerts im Anteilswert */
export const BOOK_W = 0.25;
const DAY_YEAR = 252;
/** Anteil von Markt und Branche an der Schwankung einer Aktie (economy.js: mktFactorRho + sectorFactorRho) */
const commonShare = (cfg) => clamp((cfg.mktFactorRho ?? 0) + (cfg.sectorFactorRho ?? 0), 0, 0.9);

export const on = (cfg) => cfg?.firmMarketValue !== false;
const unlisted = (pf) => pf?.status === 'startup' || pf?.status === 'ipo';

/** Buchwert aller Aktien in € (Firmenmaßstab), nach einer Wertminderung mit dem verteilten Teil */
export function bookOf(F, pf, s) {
  const soft = ACC.softStake(F, pf, s);
  return Math.max(0, soft ? soft.value : s?.fund?.bs?.eq ?? 0);
}
/** Marktwert aller Aktien (innerer Wert). Einmal je Handelstag und nach jeder Änderung an den Zahlen neu gerechnet. */
export function marketOf(F, s, fresh = false) {
  const f = s.fund, g = F.g;
  const key = `${g.day}|${f.consensus}|${s.shares}|${f.bs?.eq}|${f.nLog ?? 0}|${f.g}|${f.cr?.n}`;
  if (!fresh && s.mvc?.key === key) return s.mvc.v;
  const v = Math.max(1, g.econ.valueOf(s, g.econ.ctx()) * s.shares);
  // nicht aufzählbar: gehört nicht in Spielstand und Kopien
  Object.defineProperty(s, 'mvc', { value: { key, v }, configurable: true, writable: true, enumerable: false });
  return v;
}
const mix = (book, d, V) => BOOK_W * book + (1 - BOOK_W) * d * V;

/** Abgleich beim ersten Mal (Gründung, älterer Spielstand): der Anteilswert ist im Moment des Anlegens der Buchwert */
export function ensure(F, pf, s) {
  if (!on(F.cfg) || !unlisted(pf) || !s?.fund?.bs) return null;
  if (!(pf.mv?.d > 0)) {
    if (!F.mvReady) return null;   // beim Laden: erst wenn Zinsen, Rohstoffe und Gesetze stehen (firm.js valueReady)
    const book = bookOf(F, pf, s);
    if (!(book > 0)) return null;
    pf.mv = { d: book / marketOf(F, s, true), day: F.g.day };
  }
  return pf.mv;
}
/** Anteilswert aller Aktien einer nicht notierten Firma in € (Firmenmaßstab) */
export function stakeTotal(F, pf, s, fresh = false) {
  const book = bookOf(F, pf, s);
  const mv = ensure(F, pf, s);
  if (!mv || !(s.fund.bs.eq > 0)) return book;
  return Math.max(0, mix(book, mv.d, marketOf(F, s, fresh)));
}
/** Teile für die Anzeige: { book, market, total, bookW } in € (null: notiert oder abgeschaltet) */
export function parts(F, pf, s = F.stockOf(pf)) {
  const mv = ensure(F, pf, s);
  if (!mv) return null;
  const book = bookOf(F, pf, s), total = stakeTotal(F, pf, s);
  return { book, total, market: mv.d * marketOf(F, s), bookW: BOOK_W };
}
/**
 * Nach einer Zahlung der Inhaber (x > 0) oder an sie (x < 0): d so setzen, dass der Anteilswert genau um x von before
 * abweicht. before: Anteilswert vor der Zahlung (stakeTotal mit fresh).
 */
export function settle(F, pf, s, before, x) {
  if (!pf.mv?.d || !on(F.cfg)) return;
  const book = bookOf(F, pf, s), V = marketOf(F, s, true);
  const d = (Math.max(0, before + x) - BOOK_W * book) / ((1 - BOOK_W) * V);
  if (Number.isFinite(d)) pf.mv.d = Math.max(1e-3, d);
}
/** Zuwachs der Gewinnkraft durch neues Geld real: höchstens so viel, dass der Marktwert um real steigt */
export function gainK(F, s, real) {
  const eq = Math.max(1, s.fund.bs.eq);
  return real / (on(F.cfg) ? Math.max(eq, marketOf(F, s, true)) : eq);
}
/** Rückgang der Gewinnkraft durch eine Auszahlung real: mindestens so viel, dass der Marktwert um real fällt */
export function lossK(F, s, real) {
  const eq = Math.max(1, s.fund.bs.eq);
  return Math.min(0.9, real / (on(F.cfg) ? Math.min(eq, marketOf(F, s, true)) : eq));
}
/** Auflösungswert: der kleinere aus Buchwert (ohne verteilte Wertminderung) und Anteilswert – keine Rückgabe über Wert */
export function closeTotal(F, pf, s) {
  const eq = Math.max(0, s?.fund?.bs?.eq ?? 0);
  return s?.fund && on(F.cfg) ? Math.min(eq, stakeTotal(F, pf, s, true)) : eq;
}

/**
 * Tägliche Schwankung (Vorbörse): der gemeinsame Teil folgt den Aktien der Branche (dauerhafter Teil ihres
 * Kursrauschens, fund.nLog), der Rest ist eigen. Zusammen so viel wie bei einer notierten Firma gleicher Volatilität; im
 * Erwartungswert neutral und ohne Rückkehr zu einem Mittel. Fester Zufall je Firma und Tag (kein Math.random): Spieler-
 * firmen verschieben so keine Zufallsfolge der Computerfirmen.
 */
export function dayNoise(F) {
  const g = F.g, cfg = F.cfg;
  if (!on(cfg)) return;
  const list = F.active().filter((pf) => unlisted(pf) && F.sh.get(pf.id)?.fund);
  if (!list.length) { F.mvPrev = null; return; }
  const phi = clamp(cfg.noisePermShare ?? 0, 0, 1), core = (cfg.volCore ?? 1) * 0.86;
  const varDay = (vol) => ((phi * core * vol) ** 2) / DAY_YEAR;
  const prev = F.mvPrev, now = new Map(), sec = {};
  for (const s of g.stocks.values()) {
    if (s.kind !== 'stock' || s.firm || s.delisted || !s.fund) continue;
    const n = s.fund.nLog ?? 0;
    now.set(s.symbol, n);
    if (!prev?.has(s.symbol)) continue;
    const a = (sec[s.sector] ??= { x: 0, v: 0, n: 0 });
    a.x += clamp(n - prev.get(s.symbol), -0.2, 0.2); a.v += varDay(s.vol); a.n++;
  }
  F.mvPrev = now;
  if (!prev) return;   // erster Tag nach dem Laden: kein Vergleichswert, keine Schwankung
  const rho = commonShare(cfg);
  for (const pf of list) {
    const s = F.sh.get(pf.id), a = sec[s.sector], own = varDay(s.vol);
    const vc = a ? rho * (a.v / a.n) + ((1 - rho) * a.v) / a.n / a.n : 0;
    const c = a ? a.x / a.n + 0.5 * (a.v / a.n) : 0;   // Branchenmittel ohne den Erwartungswert-Abzug der Einzelaktien
    const k = vc > 0 ? Math.min(1, Math.sqrt(own / vc)) : 0;
    const rest = Math.max(0, own - k * k * vc);
    if (!ensure(F, pf, s)) continue;
    s.fund.nLog = (s.fund.nLog ?? 0) + k * c + Math.sqrt(rest) * hashGauss(`mv|${g.distress?.salt ?? ''}|${pf.id}|${g.day}`) - 0.5 * own;
  }
}
