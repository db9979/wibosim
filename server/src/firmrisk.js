/**
 * Risiko der Spielerfirmen (docs/BALANCING.md, Abschnitt 36):
 *  - Zinsen: Unterhalb von BBB zahlt die Firma auf ihre Nettoschulden den Risikoaufschlag ihrer Note (ratings.spreadPp)
 *    über dem einer BBB-Firma – vorher waren Schulden im Modell gratis.
 *  - Kreditauflagen (Covenants): Verschuldung über COV.warnLev bzw. Note ab COV.warnN bringt eine Vorwarnung der Bank,
 *    ein Bruch (Verschuldung über COV.lev, Zinsdeckung unter COV.icr, Note ab COV.n oder kein EBITDA) ein Bankgespräch
 *    mit Frist. Antworten: tilgen (Notverkauf), Verzicht gegen Gebühr (höchstens zweimal), Kapitalerhöhung (notiert).
 *    Ohne Antwort kündigt die Bank: Kredit zurück auf „wenig“, Strafkosten, schlechtere Note. Bricht die Firma die
 *    Auflagen innerhalb von vier Berichten nach einer Kündigung erneut (oder ist das Eigenkapital aufgezehrt), ist sie
 *    insolvent.
 *  - Preisschocks (Fat Tails): selten, für alle Firmen zugleich, je Instrument (Strom, Gas, Öl, Dollar). Treffer nach dem
 *    Anteil am Geschäft, abgesicherte Anteile (firmops hedge) zählen nicht.
 *  - Bonität und Bewertung: Offene (nicht abgesicherte) Preisrisiken verschlechtern die Note (b.riskAdj, credit.scoreNotch),
 *    offene Risiken und schwankende Gewinne senken den Multiple (f.riskLog, fundamentals.fundamentalValue).
 * Nur über die Firmenkasse (firmops book/level) – keine Dauerschleifen, alles aus pf.bank und pf.risk.
 */
import * as C from './firmops.js';
import * as R from './firmrules.js';
import * as M from './firmmodel.js';
import { metrics } from './credit.js';
import { RATINGS, spreadPp } from './ratings.js';
import { mio, pctS } from './firmstrat.js';
import { clamp, r2 } from './util.js';
import { effNd } from './fundamentals.js';   // Nettoschulden mit Überleitung (Hauptbuch, Stufe 2)

export const COV = {
  freeN: 8,            // bis BBB kein Zinsaufschlag
  warnLev: 3.0, warnN: 12,
  lev: 4.0, icr: 2.5, n: 14,
  days: 5,             // Frist des Bankgesprächs in Handelstagen
  sell: 0.15,          // Notverkauf beim Tilgen (Anteil am Quartalsgewinn)
  waiver: 0.25,        // Gebühr für den Verzicht (steigt mit jedem weiteren)
  waiverMax: 2,
  call: 0.6,           // Strafkosten der Kündigung
  callAdj: 1,          // Notenmalus nach der Kündigung (Notches, vier Berichte)
  callRep: 10,
  memory: 4,           // Berichte, in denen ein erneuter Bruch nach der Kündigung die Insolvenz bedeutet
};
export const SHOCK = {
  p: 0.08,             // je Instrument und Quartal
  jumps: [[0.6, 0.5], [0.3, 1.5], [0.1, 4]],   // Wahrscheinlichkeit, Sprung (relativ zur Bezugsgröße)
  k: 1.5,              // Wirkung je Sprung: k × Anteil am Geschäft × Quartalsgewinn
};
export const RISKV = { free: 0.08, adjK: 2, logK: 0.08, volFree: 0.15, volK: 0.15, volMax: 0.4 };
const INSTS = ['strom', 'gas', 'oel', 'usd'];
const DEBT_DOWN = { hoch: 'mittel', mittel: 'niedrig', niedrig: 'netcash', netcash: 'netcash' };

const human = (F, pf) => !F.g.players.get(pf.owner)?.rival;
const qd = (F) => Math.max(3, F.cfg.quarterDays ?? 21);
function state(pf) {
  pf.bank ??= { talk: null, warn: -1, breaches: 0, waivers: 0, called: null, log: [] };
  return pf.bank;
}

// ====================================================================== Preisrisiko
/** Anteil des Instruments am Geschäft (wie R.exposure, ohne Mindestgröße) */
export function shareOf(sector, inst) {
  const e = R.ENERGY[sector] ?? R.ENERGY.industry;
  return inst === 'usd' ? (e.usd ?? 0.1) * 0.3 : (e.need ?? 0.05) * (e[inst] ?? 0);
}
/** abgesicherter Anteil je Instrument (0 … 1): Strom/Gas/Öl gegen steigende, Dollar gegen fallende Kurse */
export function coverOf(pf, inst) {
  const side = inst === 'usd' ? 'short' : 'long';
  return clamp((pf.hedges ?? []).filter((h) => h.inst === inst && h.side === side).reduce((a, h) => a + h.frac, 0), 0, 1);
}
/** offenes Preisrisiko: Treffer eines einfachen Schocks auf alle Instrumente als Anteil am Quartalsgewinn */
export function openRisk(pf) {
  const e = INSTS.reduce((a, k) => a + SHOCK.k * shareOf(pf.sector, k) * (1 - coverOf(pf, k)), 0);
  // Lieferkette Stufe 1 (firmsc.js syncRisk): Materialteil gegenüber Standardverträgen – mit Standardverträgen 0 (gleiche
  // Note, gleicher Multiple wie ohne Lieferkette), mehr Rahmenverträge senken, weniger erhöhen das offene Risiko
  const m = pf.sc?.risk?.d;
  return Number.isFinite(m) && m ? Math.max(0, e + m) : e;
}
/** Schwankung des Quartalsgewinns (Standardabweichung der Veränderungen, letzte sechs Quartale) */
export function earnVol(s) {
  const e = (s?.fund?.quarters ?? []).slice(-7).map((q) => q.eps).filter(Number.isFinite);
  const ch = [];
  for (let i = 1; i < e.length; i++) if (Math.abs(e[i - 1]) > 1e-9) ch.push(clamp(e[i] / Math.abs(e[i - 1]) - 1, -2, 2));
  if (ch.length < 3) return 0;
  const m = ch.reduce((a, x) => a + x, 0) / ch.length;
  return Math.sqrt(ch.reduce((a, x) => a + (x - m) ** 2, 0) / ch.length);
}
/** Notenaufschlag und Bewertungsabschlag aus offenem Risiko, Gewinnschwankung und Kündigung */
export function riskOf(F, pf, s) {
  const b = state(pf);
  const u = openRisk(pf);
  const vol = earnVol(s);
  const called = b.called != null && (pf.reports ?? 0) - b.called < COV.memory;
  const adj = RISKV.adjK * Math.max(0, u - RISKV.free) + (called ? COV.callAdj : 0);
  const log = RISKV.logK * Math.max(0, u - RISKV.free) + RISKV.volK * clamp(vol - RISKV.volFree, 0, RISKV.volMax);
  return { u: r2(u), vol: r2(vol), adj: r2(adj), log: Math.round(log * 1e4) / 1e4, called };
}
/** Abschläge in Note und Bewertung übernehmen (nach jedem Bericht und nach jeder Absicherung) */
export function apply(F, pf, s) {
  const f = s?.fund;
  if (!f?.bs || F.cfg.firmRisk === false) return;
  const r = riskOf(F, pf, s);
  pf.risk = { u: r.u, vol: r.vol, adj: r.adj, log: r.log };
  if (Math.abs((f.bs.riskAdj ?? 0) - r.adj) < 1e-6 && Math.abs((f.riskLog ?? 0) - r.log) < 1e-6) return;
  C.mut(F, pf, s, () => { f.bs.riskAdj = r.adj; f.riskLog = r.log; }, 'sonst');
}

/** täglich (firm.js newDay), einmal für alle Firmen: seltene Preisschocks */
export function dayAll(F) {
  if (F.cfg.firmRisk === false || !C.on(F)) return;
  // nur mit laufenden Spielerfirmen würfeln (sonst bliebe die Zufallsfolge des übrigen Spiels nicht unverändert)
  const live = F.active().filter((pf) => pf.status !== 'closed' && pf.status !== 'ipo');
  if (!live.length) return;
  const p = (F.cfg.firmShockP ?? SHOCK.p) / qd(F);
  for (const inst of INSTS) {
    if (!(Math.random() < p)) continue;
    let r = Math.random(), jump = SHOCK.jumps[0][1];
    for (const [w, j] of SHOCK.jumps) { if (r < w) { jump = j; break; } r -= w; }
    shock(F, inst, jump);
  }
  for (const pf of F.active()) {
    if (pf.status === 'closed' || pf.status === 'ipo') continue;
    try { day(F, pf); } catch (e) { console.warn('[firma/risiko]', pf.id, e.message); }
  }
}
const SHOCK_TXT = {
  strom: 'Strompreise springen nach Kraftwerksausfällen', gas: 'Erdgaspreise schießen nach Lieferstörungen in die Höhe',
  oel: 'Ölpreis springt nach Förderausfällen', usd: 'US-Dollar bricht ein – Exporterlöse schrumpfen',
};
/** Preisschock auf ein Instrument: trifft alle Firmen nach Anteil und offener (nicht abgesicherter) Menge */
export function shock(F, inst, jump) {
  const g = F.g;
  const size = jump >= 4 ? 'heftig' : jump >= 1.5 ? 'deutlich' : 'spürbar';
  g.addNews({ id: `firmshock-${inst}-${g.day}`, title: `Preisschock: ${SHOCK_TXT[inst]} (${size})`, source: 'Börsenzeitung', real: false, sentiment: -0.2, sectors: [], ts: Date.now() }, false);
  const hits = [];
  for (const pf of F.active()) {
    if (pf.status === 'closed' || pf.status === 'ipo') continue;
    const s = F.stockOf(pf);
    if (!s?.fund) continue;
    const share = shareOf(pf.sector, inst), cover = coverOf(pf, inst);
    const E = C.qE(s);
    const hit = jump * SHOCK.k * share * (1 - cover) * E;
    const saved = jump * SHOCK.k * share * cover * E;
    pf.risk = { ...(pf.risk ?? {}), last: { inst, day: g.day, jump, hit: Math.round(hit), saved: Math.round(saved) } };
    if (hit >= 1) C.mut(F, pf, s, () => C.book(F, pf, s, -hit), inst === 'usd' ? 'ausland' : 'energie');
    if (hit >= 0.02 * E || saved >= 0.02 * E) {
      F.tell(pf, `Preisschock ${R.HEDGE[inst].label}: ${hit >= 1 ? `${mio(hit)} Mehrkosten` : 'abgesichert'}`,
        `${SHOCK_TXT[inst]}. ${pf.name} trifft das mit ${mio(hit)} (${pctS(hit / Math.max(1, E))} eines Quartalsgewinns)${saved >= 1 ? `; die Absicherung hat ${mio(saved)} abgefangen` : '; eine Absicherung hätte den Schaden begrenzt'}.`);
      hits.push(pf.id);
    }
  }
  F.touch();
  return hits;
}

// ====================================================================== Bank
/** Auflagen prüfen: Kennzahlen und Befund ('ok', 'warn', 'bruch') */
export function covenant(F, pf, s) {
  const f = s?.fund;
  if (!f?.bs || f.bs.bank) return { state: 'ok' };
  const m = metrics(s, f);
  const n = f.cr?.n ?? 8;
  const lev = Number.isFinite(m.lev) ? m.lev : 99;
  const icr = Number.isFinite(m.icr) ? m.icr : 99;
  const debt = (m.nd ?? 0) > 0.05 * Math.max(1, Math.abs(m.ebitda ?? 0));
  const out = { lev: r2(lev), icr: r2(icr), n, rating: RATINGS[n], limits: { lev: COV.lev, icr: COV.icr, n: RATINGS[COV.n], warnLev: COV.warnLev, warnN: RATINGS[COV.warnN] } };
  if (!debt) return { ...out, state: 'ok' };
  const reasons = [];
  if (lev > COV.lev) reasons.push(`Verschuldung ${fmt1(lev)}-faches EBITDA (Grenze ${fmt1(COV.lev)})`);
  if (icr < COV.icr) reasons.push(`Zinsdeckung ${fmt1(icr)} (mindestens ${fmt1(COV.icr)})`);
  if (n >= COV.n) reasons.push(`Note ${RATINGS[n]} (Grenze ${RATINGS[COV.n - 1]})`);
  if (reasons.length) return { ...out, state: 'bruch', reasons };
  if (lev > COV.warnLev || n >= COV.warnN) return { ...out, state: 'warn', reasons: [lev > COV.warnLev ? `Verschuldung ${fmt1(lev)}-faches EBITDA` : `Note ${RATINGS[n]}`] };
  return { ...out, state: 'ok' };
}
const fmt1 = (x) => (Math.round(x * 10) / 10).toLocaleString('de-DE');

/** Zinsaufschlag des Quartals für Nettoschulden unterhalb von BBB (in €, ≥ 0) */
export function spreadCost(s) {
  const f = s?.fund, b = f?.bs;
  const nd = b && !b.bank ? effNd(b) : 0;   // Hauptbuch (Stufe 2): Nettoschulden mit Überleitung, wie die Note
  if (!b || b.bank || !(nd > 0)) return 0;
  const n = f.cr?.n ?? 8;
  if (n <= COV.freeN) return 0;
  return nd * Math.max(0, spreadPp(n) - spreadPp(COV.freeN)) / 100 / 4;
}

/** nach jedem Quartalsbericht (firm.js #afterReport): Zinsaufschlag, Auflagen, Risikoabschläge */
export function quarter(F, pf, s) {
  if (F.cfg.firmRisk === false || !C.on(F) || !s?.fund) return;
  const b = state(pf);
  const fee = spreadCost(s);
  if (fee >= 1) { C.mut(F, pf, s, () => C.bookRun(F, pf, s, -fee), 'zinsen'); b.interest = Math.round((b.interest ?? 0) + fee); b.lastFee = Math.round(fee); } else b.lastFee = 0;
  if (!b.talk) {
    const cv = covenant(F, pf, s);
    if (cv.state === 'bruch') breach(F, pf, s, cv);
    else if (cv.state === 'warn' && b.warn !== pf.reports) {
      b.warn = pf.reports;
      F.tell(pf, `Vorwarnung der Bank: ${pf.name} nähert sich den Kreditauflagen`, `${cv.reasons.join(', ')}. Grenzen: Verschuldung ${fmt1(COV.lev)}-faches EBITDA, Zinsdeckung ${fmt1(COV.icr)}, Note besser als ${RATINGS[COV.n]}. Wer jetzt Schulden abbaut (Verschuldungsziel senken) oder absichert, vermeidet ein Bankgespräch.`);
    }
  }
  apply(F, pf, s);
}

/** Bruch der Auflagen: Bankgespräch – oder Insolvenz, wenn die Bank schon gekündigt hatte */
function breach(F, pf, s, cv) {
  const b = state(pf);
  b.breaches++;
  const recent = b.called != null && (pf.reports ?? 0) - b.called < COV.memory;
  // Insolvenz erst im nächsten Tagestakt (nicht mitten in der Verarbeitung der Quartalszahlen)
  if (recent || (s.fund.bs.eq ?? 1) <= 0) { b.doom = `Erneuter Bruch der Kreditauflagen (${cv.reasons.join(', ')})${recent ? ' nach der Kündigung' : ''}`; return; }
  b.talk = { day: F.g.day, due: F.g.day + COV.days, reasons: cv.reasons, lev: cv.lev, report: pf.reports };
  b.log = [{ day: F.g.day, what: `Auflagen gebrochen: ${cv.reasons.join(', ')}` }, ...b.log].slice(0, 8);
  F.logDecision(pf, { kind: 'bank', text: `Kreditauflagen gebrochen: ${cv.reasons.join(', ')} – Bankgespräch bis Handelstag ${b.talk.due}` });
  if (!human(F, pf)) { respondFirm(F, pf, s, 'tilgen'); return; }
  F.tell(pf, `Bankgespräch: ${pf.name} hat die Kreditauflagen gebrochen`, `${cv.reasons.join(', ')}. Die Bank verlangt bis Handelstag ${b.talk.due} eine Antwort: Schulden abbauen (Notverkauf), einen Verzicht gegen Gebühr${pf.status === 'listed' ? ' oder eine Kapitalerhöhung' : ''}. Ohne Antwort kündigt sie den Kredit – ein weiterer Bruch danach bedeutet die Insolvenz.`);
}
function insolvent(F, pf, s, why) {
  const g = F.g;
  state(pf).talk = null;
  F.adminNote(`${pf.name}: Insolvenz – ${why}`, pf.id);
  if (pf.status === 'listed' && F.cfg.firmInsolvency !== false) {
    g.credit?.default(s, null, { liquidate: true, why: `${why}: Die Bank stellt die Kredite fällig, die ${pf.name} kann sie nicht bedienen` });
    if (s.delisted) F.end(pf, 'insolvenz');
  } else if (pf.status !== 'listed') F.end(pf, 'insolvenz');
}

/**
 * Zahlungsunfähigkeit aus der Buchhaltung (firmacc.js, Stufe 5: Frist der Liquiditätslücke verstrichen): Insolvenz im
 * nächsten Tagestakt wie ein erneuter Bruch der Kreditauflagen; ohne Risikomodul sofort.
 */
export function insolventLater(F, pf, why) {
  if (F.cfg.firmRisk !== false && C.on(F)) { state(pf).doom = why; return; }
  const s = F.stockOf(pf);
  if (s?.fund) insolvent(F, pf, s, why);
}

/** Optionen des Bankgesprächs mit Kosten in € */
export function options(F, pf, s) {
  const b = state(pf);
  const E = C.qE(s);
  const down = DEBT_DOWN[pf.levers?.debt] ?? 'niedrig';
  const o = [
    { id: 'tilgen', label: 'Schulden abbauen', cost: Math.round(COV.sell * E), text: `Verschuldungsziel auf „${M.DEBT[down]?.label ?? down}“, Notverkauf von Vorräten und Anlagen` },
    { id: 'waiver', label: 'Verzicht aushandeln', cost: Math.round(COV.waiver * (1 + b.waivers) * E), text: 'Die Bank verzichtet gegen Gebühr auf die Kündigung; die Schulden bleiben', off: b.waivers >= COV.waiverMax ? 'Die Bank verzichtet kein weiteres Mal' : null },
  ];
  if (pf.status === 'listed') o.push({ id: 'kapital', label: 'Kapitalerhöhung', cost: 0, text: `Neue Aktien mit Abschlag (${pctS(M.CI_K)} des Grundkapitals) – verwässert die Gründer, senkt die Schulden` });
  o.push({ id: 'nichts', label: 'Nicht reagieren', cost: Math.round(COV.call * E), text: `Die Bank kündigt: Kredit zurück auf „${M.DEBT.niedrig.label}“, Strafkosten, Note schlechter, Ansehen sinkt` });
  return o;
}
/** Antwort auf das Bankgespräch (Spieleraktion firmBank) */
export function respond(F, p, o = {}) {
  const pf = F.founderFirm(p);
  const s = F.stockOf(pf);
  if (!state(pf).talk) throw new Error('Gerade steht kein Bankgespräch an');
  const id = String(o.option ?? '');
  const opt = options(F, pf, s).find((x) => x.id === id);
  if (!opt) throw new Error('Bitte eine Antwort wählen');
  if (opt.off) throw new Error(opt.off);
  respondFirm(F, pf, s, id);
  return F.view(p);
}
function respondFirm(F, pf, s, id, auto = false) {
  const b = state(pf);
  const E = C.qE(s);
  if (id === 'tilgen') {
    const down = DEBT_DOWN[pf.levers?.debt] ?? 'niedrig';
    C.mut(F, pf, s, () => C.book(F, pf, s, -COV.sell * E), 'zinsen');
    F.setDebtLever(pf, s, down);
    b.log = [{ day: F.g.day, what: `Schulden abgebaut (Verschuldungsziel ${M.DEBT[down].label})` }, ...b.log].slice(0, 8);
  } else if (id === 'waiver') {
    const fee = COV.waiver * (1 + b.waivers) * E;
    C.mut(F, pf, s, () => C.book(F, pf, s, -fee), 'zinsen');
    b.waivers++;
    b.log = [{ day: F.g.day, what: `Verzicht der Bank gegen ${mio(fee)}` }, ...b.log].slice(0, 8);
  } else if (id === 'kapital') {
    F.capIncrease(pf, s);
    F.g.credit?.review?.(s, 'Kapitalerhöhung');
    b.log = [{ day: F.g.day, what: 'Kapitalerhöhung zur Entschuldung' }, ...b.log].slice(0, 8);
  } else {
    // Kündigung: Kredit zurück, Strafkosten, Notenmalus, Ansehen
    C.mut(F, pf, s, () => C.book(F, pf, s, -COV.call * E), 'zinsen');
    if (pf.levers?.debt === 'hoch' || pf.levers?.debt === 'mittel') F.setDebtLever(pf, s, 'niedrig');
    b.called = pf.reports ?? 0;
    pf.rep = clamp((pf.rep ?? 60) - COV.callRep, 0, 100);
    b.log = [{ day: F.g.day, what: 'Kredit gekündigt' }, ...b.log].slice(0, 8);
    F.tell(pf, `Die Bank kündigt den Kredit der ${pf.name}`, `${auto ? 'Die Frist ist verstrichen. ' : ''}Der Kredit wird auf „${M.DEBT.niedrig.label}“ zurückgeführt, die Strafkosten betragen ${mio(COV.call * E)}. Bricht die Firma die Auflagen in den nächsten ${COV.memory} Berichten erneut, ist sie insolvent.`);
    if (pf.status === 'listed') F.g.addNews({ id: `firmbank-${pf.id}-${F.g.day}`, title: `${pf.name}: Hausbank kündigt Kreditlinie nach Bruch der Auflagen`, source: 'Börsenzeitung', real: false, sentiment: -0.4, sectors: [pf.sector], symbol: pf.symbol, affected: [pf.symbol], ts: Date.now() }, false);
  }
  const lab = options(F, pf, s).find((x) => x.id === id)?.label ?? id;
  F.logDecision(pf, { kind: 'bank', text: `Bankgespräch: ${auto ? 'Frist verpasst – ' : ''}${lab}` });
  b.talk = null;
  apply(F, pf, s);
  F.touch();
}

/** täglich je Firma: Frist des Bankgesprächs */
function day(F, pf) {
  const b = pf.bank;
  if (b?.doom) { const why = b.doom; b.doom = null; const s = F.stockOf(pf); if (s?.fund) insolvent(F, pf, s, why); return; }
  if (!b?.talk || F.g.day < b.talk.due) return;
  const s = F.stockOf(pf);
  if (!s?.fund) { b.talk = null; return; }
  respondFirm(F, pf, s, 'nichts', true);
}

// ====================================================================== Ansicht, Takt
export function view(F, pf, s) {
  if (F.cfg.firmRisk === false || !s?.fund) return null;
  const b = state(pf);
  const r = riskOf(F, pf, s);
  const E = C.qE(s);
  const cv = covenant(F, pf, s);
  return {
    talk: b.talk ? { ...b.talk, left: b.talk.due - F.g.day, options: options(F, pf, s) } : null,
    cov: { state: cv.state, lev: cv.lev ?? null, icr: cv.icr ?? null, rating: cv.rating ?? null, reasons: cv.reasons ?? [], limits: cv.limits ?? null },
    waivers: b.waivers, called: r.called, interest: b.interest ?? 0, lastFee: b.lastFee ?? 0, nextFee: Math.round(spreadCost(s)), log: b.log,
    open: r.u, openE: Math.round(r.u * E), vol: r.vol, adj: r.adj, valueK: r2(1 - Math.exp(-r.log)), valueE: Math.round((1 - Math.exp(-r.log)) * C.valueOf(pf, s)), nd: (() => { try { const m = metrics(s, s.fund); return Number.isFinite(m?.nd) ? Math.round(m.nd) : null; } catch { return null; } })(), last: pf.risk?.last ?? null,
    insts: INSTS.map((k) => ({ inst: k, label: R.HEDGE[k].label, share: r2(shareOf(pf.sector, k)), cover: r2(coverOf(pf, k)), hit: Math.round(SHOCK.k * 1.5 * shareOf(pf.sector, k) * (1 - coverOf(pf, k)) * E) })),
    shockP: SHOCK.p,
  };
}
export function adminRow(pf) { return { bank: pf.bank?.talk ? 'Bankgespräch' : pf.bank?.called != null ? 'gekündigt' : null, riskU: pf.risk?.u ?? null }; }
export function shiftDays(pf, d) {
  const b = pf.bank;
  if (b?.talk) { b.talk.day += d; b.talk.due += d; }
  for (const x of b?.log ?? []) if (Number.isFinite(x.day)) x.day += d;
  if (pf.risk?.last && Number.isFinite(pf.risk.last.day)) pf.risk.last.day += d;
}
export function actions(game, need) {
  return { firmBank: (p, m) => ({ firm: respond(game.firm, need(p), { option: m.option }) }) };
}
