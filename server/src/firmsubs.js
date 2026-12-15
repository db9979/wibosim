// Spielerfirmen: Tochterfirmen und Holding.
//
// Ein Zukauf (firmbuy.js) kann als Tochter weitergeführt werden statt integriert: Konzernzahlen wie beim Zukauf
// (vollständige Konsolidierung, keine Doppelzählung), aber kaum Integrationskosten, keine Synergien, Produkte und
// Standorte bleiben in der Tochter. Die Tochter ist ein Segment des Konzerns: share = Anteil am Konzerngewinn, die
// Segmente (Kerngeschäft + Töchter) ergeben immer genau den Konzern.
//
// Eigene kleine Entscheidungen: Budgetanteil je Quartal (0/5/10/15 % des Quartalsbudgets) – das Geld fließt in die
// Tochter, ihr Gewinn steigt ein Quartal später im Mittel etwa um das, was es kostet (mit Streuung).
// Ausstieg:
//  – Verkauf an einen Finanzinvestor: etwa der faire Anteil am Konzernwert (Abschlag und Streuung), Segment fällt weg
//  – Abspaltung (spinoff.js): die Aktionäre der Mutter bekommen Aktien der Tochter; die Gründergruppe bekommt ihre
//    Tochteraktien ins Depot (Bezugsverhältnis wie alle Aktionäre, Bruchteil bar)
//  – Teilbörsengang (ipo.js): 25–50 % der Tochter an die Börse, der Erlös geht in die Kasse der Mutter; die Mehrheit
//    bleibt (vollständig konsolidiert, Minderheitsanteile werden abgezogen). Den Rest kann die Mutter später zum
//    Börsenkurs verkaufen (höchstens zum inneren Wert – kein Hochtreiben des Kurses).
// Nur notierte Firmen können kaufen – also haben nur notierte Firmen Töchter. Rivalen (Strategie „gierig“) und die
// Simulationsstrategie „holding“ nutzen das ebenfalls.
import * as C from './firmops.js';
import * as P from './firmplay.js';
import * as A from './firmai.js';
import { scaleFund, bookIn } from './corpaction.js';
import { clamp, r2, uid, cleanText, plural } from './util.js';
import { VQ_REF, on as onK, founderOnly, news, mio, pctS, front, normal } from './firmstrat.js';

const KEY = 'firmSubs', LABEL = 'Die Holding (Tochterfirmen)';
export const on = (F) => onK(F, KEY);

export const SUB = {
  integK: 0.3,             // Anteil der üblichen Integrationskosten (firmrules BUY.integK)
  budgetPcts: [0, 5, 10, 15],
  payMean: 1, paySd: 0.45, // Ertrag einer Investition in Vielfachen der Kosten (Gewinnniveau, ein Quartal später)
  sellHoldQ: 1, exitHoldQ: 2,
  sellDisc: -0.03, sellSd: 0.05,
  keeps: [0.5, 0.6, 0.75],
  minShare: 0.05, stakeDisc: 0.97,
  buyers: ['Finanzinvestor Hafenkontor', 'Beteiligungshaus Lindenstein', 'Familienholding Grauwacht', 'Pensionsfonds Kesselbach'],
};
const STATUS = { aktiv: 'Tochter', zeichnung: 'Teilbörsengang läuft', abspaltung: 'Abspaltung angekündigt', boerse: 'börsennotierte Tochter (Mehrheit)' };

export function ensure(pf) { pf.subs ??= []; pf.subsLog ??= []; return pf.subs; }
const rest = (pf) => clamp(1 - pf.subs.reduce((a, x) => a + x.share, 0), 0, 1);
/** alle Segmentanteile mit Faktor k (nach Ab- oder Zugang) */
function rescale(pf, k, except = null) { for (const x of pf.subs) if (x !== except) x.share = Math.round(clamp(x.share * k, 0, 1) * 1e6) / 1e6; }

/** firmbuy.integrate: Zukauf als Tochter führen (nach der Konsolidierung). x: Daten des Zukaufs */
export function adopt(F, pf, s, x) {
  ensure(pf);
  const E = Math.max(1, C.qE(s));
  const share = clamp(x.E / E, 0.01, 0.8);
  rescale(pf, 1 - share);
  const q = x.from;
  const sub = { id: uid(3), name: cleanText(x.name, 40), sector: x.sector, share: Math.round(share * 1e6) / 1e6, day: F.g.day, r: pf.reports, budgetPct: 0, status: 'aktiv', invested: 0, pay: [],
    from: { kind: x.kind, total: Math.round(x.total), fair: Math.round(x.fair), prods: (q?.products ?? []).map((y) => y.name).slice(0, 4), sites: (q?.sites ?? []).length, employees: x.employees ?? 0 } };
  pf.subs.push(sub);
  pf.subsLog = front(pf.subsLog, { day: F.g.day, name: sub.name, what: 'als Tochter übernommen', v: -Math.round(x.total) }, 10);
  return sub;
}

// ====================================================================== Aktionen
/** Spieleraktion: op budget (pct) | sell | spinoff | carve (keep) | sellstake, id: Tochter */
export function act(F, p, o = {}) {
  const { pf, s } = founderOnly(F, p, KEY, LABEL);
  ensure(pf);
  const op = String(o.op ?? '');
  const sub = pf.subs.find((x) => x.id === String(o.id ?? ''));
  if (!sub) throw new Error('Tochter nicht gefunden');
  if (op === 'budget') {
    const pct = Number(o.pct);
    if (!SUB.budgetPcts.includes(pct)) throw new Error('Budgetanteil: 0, 5, 10 oder 15 %');
    if (sub.status !== 'aktiv') throw new Error('Nur für aktive Töchter');
    sub.budgetPct = pct;
    F.logDecision(pf, { kind: 'tochter', text: `${sub.name}: ${pct} % des Quartalsbudgets` });
  } else if (op === 'sell') sell(F, pf, s, sub);
  else if (op === 'spinoff') spin(F, pf, s, sub);
  else if (op === 'carve') carve(F, pf, s, sub, Number(o.keep));
  else if (op === 'sellstake') sellStake(F, pf, s, sub);
  else throw new Error('Unbekannte Aktion');
  F.touch();
  return F.view(p);
}
const heldQ = (pf, sub) => pf.reports - sub.r;
function needActive(pf, sub, q) {
  if (sub.status !== 'aktiv') throw new Error(`${sub.name}: ${STATUS[sub.status] ?? sub.status}`);
  if (heldQ(pf, sub) < q) throw new Error(`${sub.name}: frühestens ${q} ${plural(q, 'Quartal', 'Quartale')} nach dem Kauf`);
}
/** Anteil wegnehmen: Gewinnniveau −share, Erlös in die Kasse; übrige Segmente auf den kleineren Konzern beziehen */
function cut(F, pf, s, sub, share, proceeds, why) {
  C.mut(F, pf, s, () => { C.level(s, -share); if (proceeds > 0) C.book(F, pf, s, proceeds); }, 'toechter');
  pf.subs = pf.subs.filter((x) => x !== sub);
  rescale(pf, 1 / Math.max(0.05, 1 - share));
  pf.subsLog = front(pf.subsLog, { day: F.g.day, name: sub.name, what: why, v: Math.round(proceeds) }, 10);
}
function sell(F, pf, s, sub) {
  needActive(pf, sub, SUB.sellHoldQ);
  const V = C.valueOf(pf, s);
  const k = clamp(SUB.sellDisc + SUB.sellSd * normal(), -0.15, 0.08);
  const price = Math.round(sub.share * V * (1 + k));
  const buyer = SUB.buyers[Math.floor(Math.random() * SUB.buyers.length)];
  cut(F, pf, s, sub, sub.share, price, `an ${buyer} verkauft`);
  F.logDecision(pf, { kind: 'tochter', text: `${sub.name} an ${buyer} verkauft: ${mio(price)}` });
  const n = news(F, pf, `${pf.name} verkauft die Tochter ${sub.name} an ${buyer}`, 0, { chronicle: 'board', short: `Verkauf ${sub.name}` });
  try { A.paper(F, pf, 'tochter', { headline: n.title, text: `${pf.name} trennt sich von der Tochter ${sub.name}. Käufer ist ${buyer}; der Preis von ${mio(price)} fließt in die Firmenkasse.`, preis: mio(price), tochter: sub.name, kaeufer: buyer }, n); } catch (e) { console.warn('[firma/ki]', e.message); }
  F.tell(pf, `Tochter ${sub.name} verkauft`, `${buyer} zahlt ${mio(price)} (${k >= 0 ? '+' : '−'}${pctS(Math.abs(k))} gegenüber dem fairen Anteil am Konzernwert). Das Segment fällt aus den Konzernzahlen.`);
}
function spin(F, pf, s, sub) {
  const g = F.g;
  if (pf.status !== 'listed') throw new Error('Abspalten kann nur eine notierte Firma');
  needActive(pf, sub, SUB.exitHoldQ);
  if (sub.share < SUB.minShare || sub.share > 0.5) throw new Error(`Abspaltung nur für Töchter mit ${pctS(SUB.minShare)} bis 50 % des Konzerngewinns`);
  if (!g.spinoff) throw new Error('Abspaltungen sind nicht möglich');
  let x;
  try { x = g.spinoff.announce({ symbol: pf.symbol, alpha: r2(sub.share * 1000) / 1000 || sub.share, name: sub.name, source: 'firm', noFair: true }); }
  catch (e) { if (!/Name/.test(e.message)) throw e; x = g.spinoff.announce({ symbol: pf.symbol, alpha: sub.share, source: 'firm', noFair: true }); }
  sub.status = 'abspaltung'; sub.spin = x.id; sub.spinDay = x.recordDay;
  F.logDecision(pf, { kind: 'tochter', text: `Abspaltung von ${sub.name} angekündigt (Stichtag Handelstag ${x.recordDay}, ${x.ratio} : 1)` });
  F.tell(pf, `Abspaltung ${sub.name} angekündigt`, `Stichtag Handelstag ${x.recordDay}: Je ${x.ratio} Aktien der ${pf.name} gibt es eine Aktie ${x.symbol}. Die Gründergruppe bekommt ihre Tochteraktien ins Depot.`);
}
function carve(F, pf, s, sub, keep) {
  const g = F.g;
  if (pf.status !== 'listed') throw new Error('Einen Teilbörsengang kann nur eine notierte Firma machen');
  needActive(pf, sub, SUB.exitHoldQ);
  if (!SUB.keeps.includes(keep)) throw new Error('Die Mutter behält 50, 60 oder 75 %');
  if (sub.share < SUB.minShare) throw new Error(`Teilbörsengang erst ab ${pctS(SUB.minShare)} des Konzerngewinns`);
  if (!g.ipo) throw new Error('Börsengänge sind nicht möglich');
  const V = C.valueOf(pf, s);
  const Vs = sub.share * V;
  const shares = Math.max(1e6, Math.round(Vs / 25 / 1e5) * 1e5);
  const fair = r2(Vs / shares);
  const terms = { totalShares: shares, offered: Math.round(shares * (1 - keep)), lo: r2(fair * 0.88), hi: r2(fair * 0.98), fair, growth: r2(s.fund.g ?? 0.05), vol: r2(clamp((s.vol ?? 0.3) * 1.1, 0.15, 0.9)), payout: 0.3,
    desc: `Tochter der ${pf.name} (${pctS(keep)} bleiben bei der Mutter).`, employees: Math.round((s.employees ?? 500) * sub.share), hq: pf.hq };
  let x;
  try { x = g.ipo.announce({ sector: sub.sector, name: sub.name, source: 'carve', terms, carve: { firm: pf.id, sub: sub.id, keep, share: sub.share } }); }
  catch (e) { if (!/Name/.test(e.message)) throw e; x = g.ipo.announce({ sector: sub.sector, source: 'carve', terms, carve: { firm: pf.id, sub: sub.id, keep, share: sub.share } }); }
  sub.status = 'zeichnung'; sub.carve = x.id;
  F.logDecision(pf, { kind: 'tochter', text: `Teilbörsengang ${x.name}: ${pctS(1 - keep)} an die Börse, Spanne ${x.lo}–${x.hi} €` });
  F.tell(pf, `Teilbörsengang ${x.name} angekündigt`, `Zeichnung bis Handelstag ${x.closeDay}. Erlös bei der Erstnotiz in die Firmenkasse; ${pctS(keep)} bleiben bei der ${pf.name}.`);
}
function sellStake(F, pf, s, sub) {
  const g = F.g;
  if (sub.status !== 'boerse' || !sub.listed) throw new Error('Nur für börsennotierte Töchter');
  const t = g.stocks.get(sub.listed.symbol);
  if (!t || t.delisted) {
    cut(F, pf, s, sub, sub.share, 0, 'Aktie nicht mehr gehandelt – ausgebucht');
    return;
  }
  const px = Math.min(t.last, t.fv > 0 ? t.fv : t.last) * SUB.stakeDisc;
  const proceeds = Math.round(px * sub.listed.shares);
  cut(F, pf, s, sub, sub.share, proceeds, `Restanteil an ${t.symbol} verkauft`);
  F.logDecision(pf, { kind: 'tochter', text: `Restanteil an ${t.name} verkauft: ${mio(proceeds)}` });
  news(F, pf, `${pf.name} verkauft den Restanteil an ${t.name}`, 0, { short: `Restanteil ${t.symbol} verkauft` });
  F.tell(pf, `Restanteil an ${t.name} verkauft`, `${mio(proceeds)} in die Firmenkasse (Börsenkurs, höchstens innerer Wert, 3 % Abschlag für die Platzierung).`);
}

// ====================================================================== Brücken für spinoff.js und ipo.js
/** Abspaltung vollzogen: Segment fällt weg, Gründergruppe bekommt Tochteraktien ins Depot */
export function onSpinoff(F, rec, child, x) {
  const g = F.g;
  const pf = F.bySymbol(rec.parent);
  if (!pf) return;
  ensure(pf);
  const sub = pf.subs.find((y) => y.spin === x.id);
  const alpha = clamp(1 - (rec.factor ?? 1), 0, 0.9);
  if (sub) pf.subs = pf.subs.filter((y) => y !== sub);
  rescale(pf, 1 / Math.max(0.05, 1 - alpha));
  pf.subsLog = front(pf.subsLog, { day: g.day, name: child.name, what: `abgespalten (${child.symbol})`, v: 0 }, 10);
  const N = rec.ratio, px = rec.price;
  for (const [pid, h] of Object.entries(pf.holders ?? {})) {
    const p = g.players.get(pid);
    if (!p || !(h.shares > 0)) continue;
    const q = h.shares / pf.scale / N;
    const whole = Math.floor(q), frac = q - whole;
    if (whole) {
      bookIn(p, child.symbol, whole, px);
      g.recordFill({ ts: g.clock.now(), owner: pid, account: p.id, symbol: child.symbol, side: 'buy', qty: whole, price: px, fee: 0, realized: 0, kind: 'spinoff' });
    }
    if (frac > 1e-9) p.cash += r2(frac * px);
    g.markDirty(p);
    if (!p.rival) g.notify(pid, { kind: 'firm', title: `Abspaltung: ${child.name} im Depot`, text: `Für deine Gründeraktien der ${pf.name} wurden ${whole} ${child.symbol}-Aktien eingebucht (Startkurs ${r2(px).toLocaleString('de-DE')} €)${frac > 1e-9 ? `, Bruchteil ${r2(frac * px).toLocaleString('de-DE')} € gutgeschrieben` : ''}.`, action: { symbol: child.symbol } });
  }
  F.tell(pf, `Abspaltung ${child.name} vollzogen`, `${child.symbol} ist an der Börse. Der Konzern ist um etwa ${pctS(alpha)} kleiner; die übrigen Segmente beziehen sich auf den kleineren Konzern.`);
  F.logDecision(pf, { kind: 'tochter', text: `Abspaltung vollzogen: ${child.name} (${child.symbol})` });
  F.touch();
}
/** Teilbörsengang: Unternehmenszahlen der Tochter (Anteil share an den Zahlen der Mutter, je Tochteraktie) */
export function carveFund(F, x) {
  const pf = F.get(x.carve?.firm);
  const s = pf ? F.stockOf(pf) : null;
  if (!s?.fund) return null;
  const share = x.carve.share;
  const fund = scaleFund({ ...s.fund, analysts: null }, (share * s.shares) / x.totalShares, share);
  Object.assign(fund, { pendingDividend: 0, exDivDay: null, warningIssued: false, gbias: 0 });
  return fund;
}
export function onCarveListed(F, x, child) {
  const pf = F.get(x.carve?.firm);
  const s = pf ? F.stockOf(pf) : null;
  const sub = pf?.subs?.find((y) => y.id === x.carve.sub);
  if (!s?.fund || !sub) return;
  const keep = x.carve.keep;
  const proceeds = Math.round(x.price * x.offered);
  const drop = sub.share * (1 - keep);   // Minderheiten: dieser Teil des Gewinns gehört nicht mehr den Aktionären der Mutter
  C.mut(F, pf, s, () => { C.level(s, -drop); C.book(F, pf, s, proceeds); }, 'toechter');
  const k = 1 / Math.max(0.05, 1 - drop);
  rescale(pf, k, sub);
  sub.share = Math.round(clamp(sub.share * keep * k, 0, 1) * 1e6) / 1e6;
  sub.status = 'boerse'; sub.carve = null;
  sub.listed = { symbol: child.symbol, keep, shares: x.totalShares - x.offered, price: x.price, minor: r2((1 - keep) * 100) / 100 };
  pf.subsLog = front(pf.subsLog, { day: F.g.day, name: sub.name, what: `Teilbörsengang (${child.symbol})`, v: proceeds }, 10);
  F.tell(pf, `Teilbörsengang ${child.name} abgeschlossen`, `Ausgabepreis ${r2(x.price).toLocaleString('de-DE')} €, Erlös ${mio(proceeds)} in der Firmenkasse. Die ${pf.name} behält ${pctS(keep)}; Minderheiten erhalten ihren Anteil am Gewinn der Tochter.`);
  F.logDecision(pf, { kind: 'tochter', text: `Teilbörsengang ${child.name}: Erlös ${mio(proceeds)}` });
  F.touch();
}
export function onCarveCancelled(F, x) {
  const pf = F.get(x.carve?.firm);
  const sub = pf?.subs?.find((y) => y.id === x.carve.sub);
  if (!sub) return;
  sub.status = 'aktiv'; sub.carve = null;
  F.tell(pf, `Teilbörsengang ${x.name} abgesagt`, 'Zu wenig Nachfrage – die Tochter bleibt vollständig im Konzern.');
  F.touch();
}

// ====================================================================== Takt
/** Quartalsbericht: Erträge der Investitionen, neuer Budgetanteil fließt in die Töchter */
export function quarter(F, pf, s) {
  if (!on(F)) return;
  ensure(pf);
  const E = Math.max(1, C.qE(s));
  for (const sub of pf.subs) {
    const due = (sub.pay ?? []).filter((y) => y.due <= pf.reports);
    sub.pay = (sub.pay ?? []).filter((y) => y.due > pf.reports);
    for (const y of due) {
      C.mut(F, pf, s, () => C.level(s, y.k), 'toechter');
      const k = 1 / (1 + y.k);
      rescale(pf, k, sub);
      sub.share = Math.round(clamp((sub.share + y.k) * k, 0, 1) * 1e6) / 1e6;
    }
  }
  if (pf.status === 'closed' || F.cfg.firmBudgetEnabled === false) return;
  for (const sub of pf.subs.filter((y) => y.status === 'aktiv' && y.budgetPct > 0)) {
    const b = P.budget(F, pf, s);
    const X = Math.round(Math.min(sub.budgetPct / 100 * b.limit, Math.max(0, b.limit - b.used)));
    if (!(X > 0)) continue;
    C.mut(F, pf, s, () => C.book(F, pf, s, -X), 'toechter');
    P.spend(F, pf, s, X, 'toechter');
    const r = Math.max(0, SUB.payMean * Math.exp(SUB.paySd * normal() - SUB.paySd ** 2 / 2));
    sub.pay.push({ due: pf.reports + 1, k: Math.round((X * r / (VQ_REF * E)) * 1e7) / 1e7 });
    sub.invested = Math.round((sub.invested ?? 0) + X);
  }
}
/** täglich: abgesagte Abspaltung → Tochter wieder aktiv */
export function day(F, pf) {
  for (const sub of pf.subs ?? []) {
    if (sub.status === 'abspaltung' && !(F.g.spinoff?.pending ?? []).some((x) => x.id === sub.spin)) {
      const h = F.g.spinoff?.state?.history?.find((x) => x.id === sub.spin);
      if (h?.status === 'done') continue;   // onSpinoff hat schon ausgebucht
      sub.status = 'aktiv'; sub.spin = null;
      F.tell(pf, `Abspaltung ${sub.name} abgesagt`, h?.why ?? 'Die Tochter bleibt im Konzern.');
      F.touch();
    }
    if (sub.status === 'zeichnung' && !(F.g.ipo?.pending ?? []).some((x) => x.id === sub.carve && x.status === 'signup')) {
      const done = (F.g.ipo?.state?.history ?? []).find((x) => x.id === sub.carve);
      if (done?.status === 'listed') continue;
      sub.status = 'aktiv'; sub.carve = null;
      F.touch();
    }
  }
}
export function shiftDays(pf, d) {
  for (const x of [...(pf.subs ?? []), ...(pf.subsLog ?? [])]) { if (Number.isFinite(x.day)) x.day += d; if (Number.isFinite(x.spinDay)) x.spinDay += d; }
}

// ====================================================================== Konzernzahlen
/** Segmente: Kerngeschäft + Töchter; Summe = Konzern (Gewinn, Umsatz, Eigenkapital, Wert) */
export function segments(F, pf, s) {
  ensure(pf);
  const E = C.qE(s), V = C.valueOf(pf, s);
  const f = s?.fund;
  const rev = (f?.quarters?.at(-1)?.revenue ?? 0) * 1e6;
  const eq = f?.bs?.eq ?? 0;
  const row = (name, share, extra = {}) => ({ name, share: Math.round(share * 1e4) / 1e4, E: Math.round(share * E), rev: Math.round(share * rev), eq: Math.round(share * eq), V: Math.round(share * V), ...extra });
  const out = [row(`${pf.name} (Kerngeschäft)`, rest(pf), { core: true })];
  for (const x of pf.subs) out.push(row(x.name, x.share, { id: x.id, status: x.status, listed: x.listed ?? null }));
  return { rows: out, total: { E: Math.round(E), rev: Math.round(rev), eq: Math.round(eq), V: Math.round(V) } };
}
export function view(F, pf, s) {
  ensure(pf);
  const b = (() => { try { return F.cfg.firmBudgetEnabled === false ? null : P.budget(F, pf, s); } catch { return null; } })();
  return {
    on: on(F), listed: pf.status === 'listed', seg: segments(F, pf, s), log: pf.subsLog.slice(0, 8), pcts: SUB.budgetPcts, keeps: SUB.keeps, integK: SUB.integK,
    subs: pf.subs.map((x) => {
      const t = x.listed ? F.g.stocks.get(x.listed.symbol) : null;
      return { id: x.id, name: x.name, sector: x.sector, share: x.share, status: x.status, statusText: STATUS[x.status] ?? x.status, day: x.day, heldQ: heldQ(pf, x), budgetPct: x.budgetPct, invested: x.invested ?? 0, budgetNext: b ? Math.round(x.budgetPct / 100 * b.limit) : 0,
        pending: (x.pay ?? []).length, from: x.from, canSell: x.status === 'aktiv' && heldQ(pf, x) >= SUB.sellHoldQ, canExit: x.status === 'aktiv' && heldQ(pf, x) >= SUB.exitHoldQ && pf.status === 'listed' && x.share >= SUB.minShare,
        spinOk: x.share <= 0.5, sellEst: Math.round(x.share * C.valueOf(pf, s) * (1 + SUB.sellDisc)),
        listed: x.listed ? { ...x.listed, last: t?.last ?? null, value: t ? Math.round(Math.min(t.last, t.fv > 0 ? t.fv : t.last) * SUB.stakeDisc * x.listed.shares) : null } : null };
    }),
  };
}
export function publicView(F, pf) {
  if (!on(F) || !pf.subs?.length) return null;
  return { subs: pf.subs.map((x) => ({ name: x.name, share: Math.round(x.share * 1000) / 1000, status: STATUS[x.status] ?? x.status, symbol: x.listed?.symbol ?? null })), core: Math.round(rest(pf) * 1000) / 1000 };
}
export function adminRow(pf) { return pf.subs?.length ? { subs: pf.subs.map((x) => `${x.name} ${Math.round(x.share * 100)} % (${STATUS[x.status] ?? x.status})`).join(', ') } : {}; }
export function todo(F, pf, add) {
  for (const x of pf.subs ?? []) if (x.status === 'aktiv' && heldQ(pf, x) >= SUB.exitHoldQ && x.budgetPct === 0 && pf.status === 'listed') { add(`sub-${x.id}`, 'idea', `Tochter ${x.name}: Plan festlegen`, 'Budgetanteil, Verkauf, Abspaltung oder Teilbörsengang.', null, 'strategie/toechter'); break; }
}

// ====================================================================== Bots
/** holding: kauft als Tochter, investiert 10 %, verkauft bzw. bringt nach sechs Quartalen an die Börse; gierig
 *  (Rivalen): ein Zukauf als Tochter; aufkaeufer: 5 % Budgetanteil für Töchter */
export function botAct(F, pf, p, strat, tryDo, s, BUY) {
  if (!on(F) || pf.status !== 'listed') return;
  ensure(pf);
  const pct = strat === 'holding' ? 10 : ['aufkaeufer', 'gierig'].includes(strat) ? 5 : 0;
  for (const x of pf.subs) {
    if (x.status === 'aktiv' && x.budgetPct !== pct) tryDo('sub-budget', () => act(F, p, { op: 'budget', id: x.id, pct }));
    if (strat === 'holding' && x.status === 'aktiv' && heldQ(pf, x) >= 6) tryDo('sub-exit', () => act(F, p, x.share >= 0.1 ? { op: 'carve', id: x.id, keep: 0.6 } : { op: 'sell', id: x.id }));
    if (strat === 'holding' && x.status === 'boerse' && heldQ(pf, x) >= 10) tryDo('sub-stake', () => act(F, p, { op: 'sellstake', id: x.id }));
  }
  const buyer = strat === 'holding' || (strat === 'gierig' && !pf.subs.length && (pf.reports ?? 0) >= 6);
  if (!buyer || pf.buy || F.g.day % 3 !== 0) return;
  let v = null;
  try { v = BUY.view(F, pf, p); } catch { v = null; }
  if (!v?.on || v.used >= v.perSeason) return;
  const opts = v.targets.filter((t) => !t.why.length).map((t) => ({ t, q: t.quotes.find((y) => y.ok && y.prem >= (t.kind === 'ai' ? 0.1 : 0.2)) })).filter((y) => y.q);
  const best = opts.sort((a, b) => a.q.total - b.q.total)[0];
  if (best) tryDo('buy-sub', () => F.buyFirm(p, { op: 'offer', target: best.t.symbol, prem: best.q.prem, asSub: true }));
}
