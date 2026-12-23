// Trade-Auswertung: regelbasierte Analyse der eigenen Trades im Hauptdepot einer Saison – Trefferquote,
// durchschnittliche Haltedauer, Ergebnis je Branche und je Produktart, beste und schlechteste Entscheidung,
// Gebührenanteil und Verhaltensmuster (Gewinne zu früh mitgenommen, Verluste laufen gelassen, Übertrading).
//
// Grundlage sind die Ausführungen aus dem Journal (fills). Eine „Entscheidung“ ist eine schließende Ausführung mit
// realisiertem Ergebnis; Teilausführungen derselben Order (gleiche Seite, kurz hintereinander) werden zusammengefasst.
// Die Haltedauer kommt aus einem mitlaufenden, mengengewichteten Einstiegszeitpunkt je Wert (wie der Durchschnitts-
// Einstand im Depot). Positionen, deren Einstieg im Journal fehlt (Einbuchung ohne Kauf), zählen ohne Haltedauer.
//
// Erklären: Der Börsencoach (coach.js) kann die Auswertung erläutern. Die Vorlage (explainTemplate) entsteht immer
// regelbasiert; ist ein Sprachmodell eingerichtet, formuliert der Coach sie über game.llm nach – fällt es aus, bleibt
// die Vorlage stehen. Das Modell bekommt nur Zahlen und Namen aus dem Spiel und entscheidet über nichts.
import { SECTORS } from './world.js';
import { offRender } from './offtext/index.js';

const r2 = (x) => Math.round(x * 100) / 100;
const de = (x, d = 2) => Number(x ?? 0).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const eur = (x) => `${x < 0 ? '−' : ''}${de(Math.abs(Math.round(x ?? 0)), 0)} €`;
const sEur = (x) => `${x >= 0 ? '+' : '−'}${de(Math.abs(Math.round(x ?? 0)), 0)} €`;
const pc = (x, d = 0) => `${de(x, d)} %`;
const sPc = (x, d = 1) => `${x >= 0 ? '+' : '−'}${de(Math.abs(x), d)} %`;

const isDeriv = (k) => String(k ?? '').startsWith('deriv');
/** Ausführungen, die Bestände bewegen; Fonds-Buchungen und Splits laufen über eigene Wege */
const SKIP_KINDS = new Set(['fund', 'fundclose', 'fundfee', 'split', 'tax', 'admin', 'fine', 'lobby', 'party', 'pact', 'campaign']);
/** Zwangsweise oder durch Firmenereignisse geschlossen – zählt im Ergebnis, aber nicht als eigene Entscheidung im Muster */
const FORCED = new Set(['delist', 'default', 'maturity', 'liquidation', 'merger', 'mergerCash', 'spinoff', 'spinoffCash', 'derivKO', 'derivExpiry', 'derivSeason', 'derivDelist']);
export const KIND_LABEL = { stock: 'Aktien', etf: 'ETFs', bond: 'Anleihen', commodity: 'Rohstoffe', fx: 'Devisen', crypto: 'Krypto', deriv: 'Hebelprodukte' };

/** Schwellen der Verhaltensmuster (exportiert für Tests und die Erklärung) */
export const PATTERN = {
  minClosed: 3,            // so viele Entscheidungen braucht es für Muster
  earlyHoldRatio: 0.5,     // Gewinner höchstens halb so lange gehalten wie Verlierer
  earlySizeRatio: 0.5,     // Ø Gewinn (in %) höchstens halb so groß wie Ø Verlust (in %)
  lossSizeRatio: 1.5,      // Ø Verlust (in €) mindestens 1,5-mal so groß wie Ø Gewinn
  bigLossPct: -20,         // ein einzelner Verlust ab −20 % auf den Einsatz
  openLossPct: -15,        // offene Position mit mindestens −15 % …
  openLossDays: 3,         // … seit mindestens drei Handelstagen
  overFillsPerDay: 8,      // Ausführungen je aktivem Handelstag
  overFeeShare: 0.5,       // Gebühren fressen die Hälfte des Bruttogewinns
  overFeePctStart: 2,      // Gebühren über 2 % des Startkapitals
  goodProfitFactor: 1.5,
};

/** Haltedauer lesbar: Echtzeit in Minuten/Stunden/Tagen, Turbo in Handelstagen */
export function holdLabel(ms, { turbo = false, dayMs = 86_400_000 } = {}) {
  if (ms === null || ms === undefined || !(ms >= 0)) return '–';
  if (turbo) {
    const d = ms / dayMs;
    if (d < 1) return 'unter einem Handelstag';
    return `${de(d, d < 10 ? 1 : 0).replace(/,0$/, '')} Handelstag${Math.round(d * 10) === 10 ? '' : 'e'}`;
  }
  const min = ms / 60_000;
  if (min < 60) return `${Math.max(1, Math.round(min))} Min.`;
  const h = min / 60;
  if (h < 24) return `${de(h, h < 10 ? 1 : 0).replace(/,0$/, '')} Std.`;
  const d = h / 24;
  return `${de(d, d < 10 ? 1 : 0).replace(/,0$/, '')} Tag${Math.round(d * 10) === 10 ? '' : 'e'}`;
}

const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

/**
 * Auswertung aus den Ausführungen (rein, testbar).
 * @param {any[]} fills Journal der Saison, aufsteigend
 * @param {{account: string, startCash?: number, kindOf?: (s: string) => string, sectorOf?: (s: string) => string|null,
 *   nameOf?: (s: string) => string, deriv?: (id: string) => ({name: string, u?: string}|null), positions?: Record<string, {qty: number, avgCost: number}>,
 *   priceOf?: (s: string) => number|undefined, now?: number, dayMs?: number, turbo?: boolean}} ctx
 */
export function analyzeTrades(fills, ctx) {
  const dayMs = ctx.dayMs ?? 86_400_000;
  const startCash = ctx.startCash ?? 100_000;
  const nameOf = ctx.nameOf ?? ((s) => s);
  const kindOf = ctx.kindOf ?? (() => 'stock');
  const sectorOf = ctx.sectorOf ?? (() => null);
  const pos = new Map();          // symbol → {qty, ts} (mengengewichteter Einstiegszeitpunkt)
  const decisions = [];
  let group = null;
  let tradeFees = 0, otherFees = 0, turnover = 0, fills_ = 0, gross = 0, dividends = 0, interest = 0;
  const days = new Set();

  const flush = () => { if (group) decisions.push(group); group = null; };
  for (const f of fills) {
    if (f.account !== ctx.account) continue;
    const kind = f.kind ?? 'trade';
    if (kind === 'dividend' || kind === 'coupon') { dividends += Number(f.realized) || 0; continue; }
    if (kind === 'interest' || kind === 'debitInterest') { interest += Number(f.realized) || 0; continue; }
    if (f.side === 'fee') { otherFees += Number(f.fee) || 0; continue; }
    if (SKIP_KINDS.has(kind) || (f.side !== 'buy' && f.side !== 'sell')) continue;
    const qty = Math.abs(Number(f.qty) || 0);
    const price = Number(f.price) || 0;
    const fee = Number(f.fee) || 0;
    const realized = Number(f.realized) || 0;
    const deriv = isDeriv(kind);
    const forced = FORCED.has(kind);
    if (!forced) { tradeFees += fee; turnover += qty * price; fills_++; days.add(Math.floor(f.ts / dayMs)); }
    // Haltedauer: Bestand je Wert mitführen
    let hold = null;
    if (qty > 0) {
      const signed = f.side === 'buy' ? qty : -qty;
      const cur = pos.get(f.symbol) ?? { qty: 0, ts: null };
      if (cur.qty === 0 || Math.sign(cur.qty) === Math.sign(signed)) {
        const q = Math.abs(cur.qty);
        cur.ts = cur.ts === null && q > 0 ? null : ((cur.ts ?? f.ts) * q + f.ts * qty) / (q + qty);
        cur.qty += signed;
      } else {
        if (cur.ts !== null) hold = Math.max(0, f.ts - cur.ts);
        const rest = cur.qty + signed;
        if (rest !== 0 && Math.sign(rest) !== Math.sign(cur.qty)) cur.ts = f.ts;   // Seitenwechsel: Rest neu eröffnet
        cur.qty = rest;
      }
      if (cur.qty === 0) pos.delete(f.symbol); else pos.set(f.symbol, cur);
    }
    if (!realized) continue;
    gross += realized + fee;
    // Teilausführungen derselben Order zusammenfassen
    const key = `${f.symbol}|${f.side}|${kind}`;
    const basis = basisOf(f);
    if (group && group.key === key && f.ts - group.ts <= 120_000) {
      group.pnl += realized; group.qty += qty; group.basis += basis; group.ts = f.ts;
      if (hold !== null) group.holds.push([hold, qty]);
      continue;
    }
    flush();
    const d = deriv ? ctx.deriv?.(f.symbol) : null;
    const pk = deriv ? 'deriv' : kindOf(f.symbol) ?? 'stock';
    group = {
      key, symbol: f.symbol, name: deriv ? d?.name ?? f.symbol : nameOf(f.symbol), product: pk,
      sector: pk === 'stock' ? sectorOf(f.symbol) : null, side: f.side === 'sell' ? 'long' : 'short',
      qty, pnl: realized, basis, ts: f.ts, forced, holds: hold !== null ? [[hold, qty]] : [],
    };
  }
  flush();

  const list = decisions.map((x) => {
    const wq = x.holds.reduce((a, [, q]) => a + q, 0);
    const holdMs = wq > 0 ? x.holds.reduce((a, [h, q]) => a + h * q, 0) / wq : null;
    return { symbol: x.symbol, name: x.name, product: x.product, sector: x.sector, side: x.side, qty: x.qty, pnl: r2(x.pnl),
      pct: x.basis > 0 ? r2((x.pnl / x.basis) * 100) : null, ts: x.ts, holdMs, forced: x.forced };
  });
  const wins = list.filter((x) => x.pnl > 0), losses = list.filter((x) => x.pnl < 0);
  const sumW = wins.reduce((a, x) => a + x.pnl, 0), sumL = losses.reduce((a, x) => a + x.pnl, 0);
  const holdOf = (a) => avg(a.map((x) => x.holdMs).filter((h) => h !== null));
  const pctOf = (a) => avg(a.map((x) => x.pct).filter((v) => v !== null));

  // Ergebnis je Branche (nur Aktien) und je Produktart
  const bucket = (map, k, x) => { const b = map.get(k) ?? { n: 0, wins: 0, pnl: 0 }; b.n++; if (x.pnl > 0) b.wins++; b.pnl += x.pnl; map.set(k, b); };
  const bySec = new Map(), byKind = new Map();
  for (const x of list) { bucket(byKind, x.product, x); if (x.product === 'stock') bucket(bySec, x.sector ?? 'sonst', x); }
  const rows = (map, label) => [...map.entries()].map(([k, b]) => ({ key: k, label: label(k), n: b.n, wins: b.wins, pnl: r2(b.pnl), hitRate: b.n ? b.wins / b.n : 0 }))
    .sort((a, b) => b.pnl - a.pnl);

  // offene Positionen: Buchverlust und Haltedauer (für „Verluste laufen lassen“)
  const open = [];
  const now = ctx.now ?? Date.now();
  for (const [sym, p] of Object.entries(ctx.positions ?? {})) {
    const px = ctx.priceOf?.(sym);
    if (!p?.qty || !(px > 0) || !(p.avgCost > 0)) continue;
    const pct = ((px / p.avgCost) - 1) * 100 * Math.sign(p.qty);
    const t = pos.get(sym);
    open.push({ symbol: sym, name: nameOf(sym), pct: r2(pct), pnl: r2(p.qty * (px - p.avgCost)), holdMs: t && t.ts !== null ? Math.max(0, now - t.ts) : null });
  }

  const sorted = [...list].sort((a, b) => b.pnl - a.pnl);
  const best = sorted[0]?.pnl > 0 ? sorted[0] : null;
  const worst = sorted.at(-1)?.pnl < 0 ? sorted.at(-1) : null;
  const net = gross - tradeFees;
  const res = {
    closed: list.length, wins: wins.length, losses: losses.length, hitRate: list.length ? wins.length / list.length : 0,
    avgWin: wins.length ? r2(sumW / wins.length) : 0, avgLoss: losses.length ? r2(sumL / losses.length) : 0,
    avgWinPct: pctOf(wins), avgLossPct: pctOf(losses),
    profitFactor: losses.length ? (sumW > 0 ? r2(sumW / Math.abs(sumL)) : 0) : null,
    holdMs: holdOf(list), holdWinMs: holdOf(wins), holdLossMs: holdOf(losses),
    realized: r2(list.reduce((a, x) => a + x.pnl, 0)), gross: r2(gross), net: r2(net), dividends: r2(dividends), interest: r2(interest),
    fees: r2(tradeFees), otherFees: r2(otherFees), turnover: r2(turnover), fills: fills_, activeDays: days.size,
    fillsPerDay: days.size ? fills_ / days.size : 0,
    feePctTurnover: turnover > 0 ? (tradeFees / turnover) * 100 : 0,
    feeShareGross: gross > 0 ? tradeFees / gross : null,
    feePctStart: (tradeFees / Math.max(1, startCash)) * 100,
    bySector: rows(bySec, (k) => SECTORS[k]?.name ?? 'Sonstige'),
    byKind: rows(byKind, (k) => KIND_LABEL[k] ?? k),
    best, worst, open, decisions: list,
  };
  res.patterns = patternsOf(res, { dayMs, turbo: !!ctx.turbo });
  return res;
}

/**
 * Kennzahlen für Journal, Börsencoach und Saisonwertung aus der Auswertung – damit Trefferquote, Ø Gewinn/Verlust und
 * bester/schlechtester Trade überall gleich gezählt werden (Teilausführungen einer Order = ein Trade).
 */
export function journalStatsOf(a) {
  return {
    closedTrades: a.closed, winRate: a.hitRate, avgWin: a.avgWin, avgLoss: a.avgLoss,
    best: a.best?.pnl ?? 0, worst: a.worst?.pnl ?? 0, profitFactor: a.profitFactor,
  };
}

/** Einstand aus einer schließenden Ausführung zurückrechnen (realized = Menge · (Kurs − Einstand) · Richtung − Gebühr) */
function basisOf(f) {
  const g = (Number(f.realized) || 0) + (Number(f.fee) || 0);
  const dir = f.side === 'buy' ? -1 : 1;
  const q = Math.max(1, Math.abs(Number(f.qty) || 0));
  const a = f.price - dir * g / q;
  return a > 0 ? a * q : 0;
}

/** Verhaltensmuster aus den Kennzahlen: [{id, level: warn|hint|good, title, text}] */
export function patternsOf(a, { dayMs = 86_400_000, turbo = false } = {}) {
  const P = PATTERN;
  const out = [];
  const hl = (ms) => holdLabel(ms, { turbo, dayMs });
  const own = a.closed;
  if (own < P.minClosed) {
    out.push({ id: 'wenig', level: 'hint', title: 'Noch zu wenige abgeschlossene Trades',
      text: `Muster lassen sich ab ${P.minClosed} geschlossenen Trades erkennen – bisher ${own === 0 ? 'keiner' : `erst ${own}`}. Ein Trade zählt, sobald du eine Position (ganz oder teilweise) wieder verkaufst.` });
  }
  // Gewinne zu früh mitgenommen
  const holdEarly = a.wins >= 3 && a.losses >= 2 && a.holdWinMs > 0 && a.holdLossMs > 0 && a.holdWinMs <= a.holdLossMs * P.earlyHoldRatio;
  const sizeEarly = a.wins >= 3 && a.losses >= 2 && a.hitRate >= 0.5 && a.avgWinPct !== null && a.avgLossPct !== null && a.avgWinPct > 0
    && a.avgWinPct <= Math.abs(a.avgLossPct) * P.earlySizeRatio;
  if (holdEarly || sizeEarly) {
    out.push({ id: 'frueh', level: 'warn', title: 'Gewinne zu früh mitgenommen',
      text: holdEarly
        ? `Gewinner hältst du im Schnitt ${hl(a.holdWinMs)}, Verlierer ${hl(a.holdLossMs)}. Wer Gewinne schnell sichert und bei Verlusten auf Erholung wartet, macht viele kleine Plus und wenige große Minus.`
        : `Ein Gewinn bringt dir im Schnitt ${sPc(a.avgWinPct)}, ein Verlust kostet ${sPc(a.avgLossPct)}. Trotz Trefferquote ${pc(a.hitRate * 100)} bleibt so wenig übrig.` });
  }
  // Verluste laufen gelassen
  const bigLoss = a.worst && a.worst.pct !== null && a.worst.pct <= P.bigLossPct;
  const sizeLoss = a.losses >= 2 && a.wins >= 1 && Math.abs(a.avgLoss) >= a.avgWin * P.lossSizeRatio;
  const openLoss = (a.open ?? []).filter((x) => x.pct <= P.openLossPct && x.holdMs !== null && x.holdMs >= P.openLossDays * dayMs).sort((x, y) => x.pct - y.pct);
  if (sizeLoss || bigLoss || openLoss.length) {
    const t = [];
    if (sizeLoss) t.push(`Ein Verlust kostet dich im Schnitt ${eur(Math.abs(a.avgLoss))}, ein Gewinn bringt ${eur(a.avgWin)}.`);
    if (bigLoss) t.push(`Der größte Verlust (${a.worst.name}) lag bei ${sPc(a.worst.pct)} auf den Einsatz.`);
    if (openLoss.length) t.push(`Offen und deutlich im Minus: ${openLoss.slice(0, 2).map((x) => `${x.name} ${sPc(x.pct)} seit ${hl(x.holdMs)}`).join(', ')}.`);
    t.push('Ein Stop-Loss beim Kauf begrenzt Verluste, bevor sie groß werden.');
    out.push({ id: 'laufen', level: sizeLoss || bigLoss ? 'warn' : 'hint', title: 'Verluste laufen gelassen', text: t.join(' ') });
  }
  // Übertrading
  const manyFills = a.activeDays >= 2 && a.fillsPerDay >= P.overFillsPerDay;
  const feeEats = a.closed >= 6 && a.feeShareGross !== null && a.feeShareGross >= P.overFeeShare;
  const feeHigh = a.feePctStart >= P.overFeePctStart;
  if (manyFills || feeEats || feeHigh) {
    const t = [];
    if (manyFills) t.push(`Im Schnitt ${de(a.fillsPerDay, 1)} Ausführungen je Handelstag mit Handel.`);
    if (feeEats) t.push(`Die Gebühren fressen ${pc(a.feeShareGross * 100)} deines Gewinns vor Gebühren.`);
    else if (feeHigh) t.push(`Bisher ${eur(a.fees)} Gebühren – ${pc(a.feePctStart, 1)} deines Startkapitals.`);
    t.push('Jede Order kostet Fixentgelt und Spread. Weniger, dafür überlegtere und größere Orders lohnen sich meist mehr.');
    out.push({ id: 'uebertrading', level: feeEats || feeHigh ? 'warn' : 'hint', title: 'Übertrading', text: t.join(' ') });
  }
  if (own >= 5 && !out.some((x) => x.level === 'warn') && a.profitFactor !== null && a.profitFactor >= P.goodProfitFactor) {
    out.push({ id: 'diszipliniert', level: 'good', title: 'Diszipliniert gehandelt',
      text: `Deine Gewinne sind ${de(a.profitFactor, 1)}-mal so groß wie deine Verluste${a.holdWinMs && a.holdLossMs && a.holdWinMs > a.holdLossMs ? ', und Gewinner hältst du länger als Verlierer' : ''}. Bleib bei diesem Vorgehen.` });
  } else if (own >= P.minClosed && !out.length) {
    out.push({ id: 'unauffaellig', level: 'good', title: 'Keine auffälligen Muster',
      text: 'Haltedauer, Größe von Gewinnen und Verlusten und die Zahl deiner Orders sehen ausgewogen aus.' });
  }
  return out;
}

/** Erklärung als Vorlage (Rückweg ohne Sprachmodell) – Absätze durch Leerzeilen getrennt */
export function explainTemplate(a, { turbo = false, dayMs = 86_400_000 } = {}) {
  const hl = (ms) => holdLabel(ms, { turbo, dayMs });
  if (!a.closed) {
    return [
      'Du hast in dieser Saison noch keinen Trade abgeschlossen – die Auswertung braucht mindestens einen Verkauf (oder das Eindecken eines Leerverkaufs).',
      'Sobald du Positionen wieder schließt, siehst du hier deine Trefferquote, wie lange du Gewinner und Verlierer hältst, in welchen Branchen und Produkten du verdienst und wie viel die Gebühren kosten.',
    ].join('\n\n');
  }
  const p = [];
  p.push(`In dieser Saison hast du ${de(a.closed, 0)} Trade${a.closed === 1 ? '' : 's'} abgeschlossen, ${de(a.wins, 0)} davon mit Gewinn – eine Trefferquote von ${pc(a.hitRate * 100)}. Realisiert hast du ${sEur(a.realized)}${a.profitFactor !== null ? `, deine Gewinne sind ${de(a.profitFactor, 2)}-mal so groß wie deine Verluste` : ''}. Die Trefferquote allein sagt wenig: Entscheidend ist, wie groß Gewinne im Vergleich zu Verlusten ausfallen.`);
  if (a.holdMs !== null) {
    p.push(`Im Schnitt hältst du eine Position ${hl(a.holdMs)}${a.holdWinMs !== null && a.holdLossMs !== null ? ` – Gewinner ${hl(a.holdWinMs)}, Verlierer ${hl(a.holdLossMs)}` : ''}. ${a.holdWinMs !== null && a.holdLossMs !== null && a.holdWinMs < a.holdLossMs ? 'Verlierer bleiben bei dir länger im Depot als Gewinner. Viele Spieler hoffen bei Verlusten auf die Erholung und sichern Gewinne schnell – auf Dauer kehrt das das Verhältnis von Gewinn zu Verlust um.' : 'Gewinner bleiben bei dir mindestens so lange im Depot wie Verlierer – das ist ein gutes Zeichen.'}`);
  }
  const bs = a.bySector.filter((x) => x.n > 0);
  if (bs.length) {
    const top = bs[0], low = bs.at(-1);
    p.push(`Nach Branchen lief es in ${top.label} am besten (${sEur(top.pnl)} bei ${de(top.n, 0)} Trade${top.n === 1 ? '' : 's'})${low !== top && low.pnl < 0 ? `, in ${low.label} am schlechtesten (${sEur(low.pnl)})` : ''}.${a.byKind.length > 1 ? ` Nach Produktart: ${a.byKind.map((x) => `${x.label} ${sEur(x.pnl)}`).join(', ')}.` : ''}`);
  } else if (a.byKind.length) p.push(`Nach Produktart: ${a.byKind.map((x) => `${x.label} ${sEur(x.pnl)}`).join(', ')}.`);
  const bw = [];
  if (a.best) bw.push(`Beste Entscheidung war ${a.best.name} mit ${sEur(a.best.pnl)}${a.best.pct !== null ? ` (${sPc(a.best.pct)})` : ''}.`);
  if (a.worst) bw.push(`Am teuersten war ${a.worst.name} mit ${sEur(a.worst.pnl)}${a.worst.pct !== null ? ` (${sPc(a.worst.pct)})` : ''}.`);
  if (bw.length) p.push(bw.join(' '));
  p.push(`An Gebühren hast du ${eur(a.fees)} bezahlt, ${pc(a.feePctTurnover, 2)} deines Umsatzes.${a.feeShareGross !== null ? ` Das sind ${pc(a.feeShareGross * 100)} deines Gewinns vor Gebühren.` : a.gross < 0 ? ` Ohne Gebühren lägst du bei ${sEur(a.gross)} statt ${sEur(a.net)}.` : ''}`);
  const pat = (a.patterns ?? []).filter((x) => x.id !== 'wenig');
  if (pat.length) p.push(pat.map((x) => `${x.title}: ${x.text}`).join('\n\n'));
  p.push('Diese Auswertung gilt nur für das Spiel und ist keine Anlageberatung.');
  return p.join('\n\n');
}

/** Daten für die Erklärung aus dem Offline-Korpus (Gebiet C, journal.erklaerung): fertig formatierte Werte */
export function explainData(a, { turbo = false, dayMs = 86_400_000 } = {}) {
  const hl = (ms) => holdLabel(ms, { turbo, dayMs });
  const bs = a.bySector.filter((x) => x.n > 0);
  const top = bs[0] ?? null, low = bs.length > 1 && bs.at(-1).pnl < 0 ? bs.at(-1) : null;
  const dec = (x) => x && { name: x.name, pnlT: sEur(x.pnl), pctT: x.pct !== null ? sPc(x.pct) : null };
  return {
    closed: a.closed, wins: a.wins, hitPct: Math.round(a.hitRate * 100), hitT: pc(a.hitRate * 100), realizedT: sEur(a.realized),
    pfT: a.profitFactor !== null ? de(a.profitFactor, 2) : null,
    hold: a.holdMs !== null ? { schnitt: hl(a.holdMs), gew: a.holdWinMs !== null && a.holdLossMs !== null ? hl(a.holdWinMs) : null, verl: a.holdLossMs !== null ? hl(a.holdLossMs) : null } : null,
    verlLaenger: a.holdWinMs !== null && a.holdLossMs !== null && a.holdWinMs < a.holdLossMs,
    top: top ? { label: top.label, pnlT: sEur(top.pnl), n: top.n } : null, low: low ? { label: low.label, pnlT: sEur(low.pnl) } : null,
    kinds: a.byKind.length > 1 ? a.byKind.map((x) => `${x.label} ${sEur(x.pnl)}`) : [],
    best: dec(a.best), worst: dec(a.worst), feesT: eur(a.fees), feePctT: pc(a.feePctTurnover, 2),
    feeGrossT: a.feeShareGross !== null ? pc(a.feeShareGross * 100) : null, grossT: a.feeShareGross === null && a.gross < 0 ? sEur(a.gross) : null, netT: sEur(a.net),
  };
}

/** Knappe Daten für das Sprachmodell (nur Spielwerte und Namen aus dem Spiel) */
export function promptData(a, { turbo = false, dayMs = 86_400_000 } = {}) {
  const hl = (ms) => (ms === null ? null : holdLabel(ms, { turbo, dayMs }));
  const one = (x) => x && { name: x.name, ergebnisEuro: Math.round(x.pnl), ergebnisProzent: x.pct, haltedauer: hl(x.holdMs) };
  return {
    geschlossen: a.closed, gewinner: a.wins, verlierer: a.losses, trefferquoteProzent: Math.round(a.hitRate * 100),
    realisiertEuro: Math.round(a.realized), profitFaktor: a.profitFactor,
    haltedauer: { schnitt: hl(a.holdMs), gewinner: hl(a.holdWinMs), verlierer: hl(a.holdLossMs) },
    jeBranche: a.bySector.slice(0, 6).map((x) => ({ branche: x.label, trades: x.n, ergebnisEuro: Math.round(x.pnl) })),
    jeProduktart: a.byKind.map((x) => ({ art: x.label, trades: x.n, ergebnisEuro: Math.round(x.pnl) })),
    besteEntscheidung: one(a.best), schlechtesteEntscheidung: one(a.worst),
    gebuehrenEuro: Math.round(a.fees), gebuehrenProzentVomUmsatz: r2(a.feePctTurnover),
    gebuehrenAnteilAmBruttogewinnProzent: a.feeShareGross === null ? null : Math.round(a.feeShareGross * 100),
    muster: (a.patterns ?? []).map((x) => `${x.title}: ${x.text}`),
  };
}

const CACHE_MS = 20_000;

export class TradeJournal {
  constructor(g) {
    this.g = g;
    this.cache = new Map();   // pid → {at, key, v}
  }

  get enabled() { return this.g.cfg.journalEnabled !== false; }
  #opts() { const g = this.g; return { turbo: !!g.clock.turbo, dayMs: g.clock.turbo ? g.cfg.dayMs : 86_400_000 }; }

  /** Auswertung des Hauptdepots in der laufenden Saison (kurz zwischengespeichert) */
  analysis(p) {
    const g = this.g;
    const n = g.season.n;
    const pend = g.pendingFills.filter((f) => f.owner === p.id && f.season === n);
    const key = `${n}|${p.trades ?? 0}|${pend.length}|${g.day}`;
    const hit = this.cache.get(p.id);
    if (hit && hit.key === key && Date.now() - hit.at < CACHE_MS) return hit.v;
    let fills = [];
    try { fills = g.store.seasonFills(p.id, n); } catch { /* ohne Datenbank */ }
    const o = this.#opts();
    const v = analyzeTrades([...fills, ...pend], {
      account: p.id, startCash: g.cfg.startCash, dayMs: o.dayMs, turbo: o.turbo, now: g.clock.now(),
      kindOf: (s) => g.stocks.get(s)?.kind ?? 'stock', sectorOf: (s) => g.stocks.get(s)?.sector ?? null,
      nameOf: (s) => g.stocks.get(s)?.name ?? s,
      deriv: (id) => { const x = g.derivs?.products?.get(id); return x ? { name: g.derivs.name(x), u: x.u } : null; },
      positions: p.positions, priceOf: (s) => (g.stocks.has(s) ? g.priceOf(s) : undefined),   // Bewertungskurs wie im Depot (offex.js markPrice)
    });
    v.total = r2(p.realized ?? 0);   // „Erträge gesamt“ im Depot zum selben Zeitpunkt (Aufschlüsselung)
    this.cache.set(p.id, { at: Date.now(), key, v });
    if (this.cache.size > 500) this.cache.delete(this.cache.keys().next().value);
    return v;
  }

  /**
   * Erklärung: aus dem Offline-Korpus in wechselnden Fassungen (gleiche Auswertung → gleicher Text), Muster und
   * Schlusssatz wie in der Vorlage; ohne Korpus die Vorlage explainTemplate.
   */
  explain(p, a = this.analysis(p), o = this.#opts()) {
    if (!a.closed) return explainTemplate(a, o);
    const key = `${p.id}|${a.closed}|${Math.round(a.realized)}|${Math.round(a.fees)}`;
    this.explained ??= new Map();
    const hit = this.explained.get(p.id);
    if (hit?.key === key) return hit.text;
    const off = offRender(this.g, 'journal.erklaerung', explainData(a, o), { key, player: p.id })?.text;
    if (!off) return explainTemplate(a, o);
    const pat = (a.patterns ?? []).filter((x) => x.id !== 'wenig');
    const text = [off, ...(pat.length ? [pat.map((x) => `${x.title}: ${x.text}`).join('\n\n')] : []), 'Diese Auswertung gilt nur für das Spiel und ist keine Anlageberatung.'].join('\n\n');
    this.explained.set(p.id, { key, text });
    if (this.explained.size > 500) this.explained.delete(this.explained.keys().next().value);
    return text;
  }

  /** Kennzahlen fürs Journal und den Coach (gleiche Zählung wie die Auswertung) */
  stats(p) { return journalStatsOf(this.analysis(p)); }

  /** Ansicht für den Client: Kennzahlen, Tabellen, Muster und die Erklärung als Vorlage */
  view(p) {
    if (!this.enabled) return { enabled: false };
    const a = this.analysis(p);
    const o = this.#opts();
    const hl = (ms) => (ms === null || ms === undefined ? null : holdLabel(ms, o));
    const dec = (x) => x && { ...x, hold: hl(x.holdMs) };
    return {
      enabled: true, season: this.g.season.n, ...a,
      hold: hl(a.holdMs), holdWin: hl(a.holdWinMs), holdLoss: hl(a.holdLossMs),
      best: dec(a.best), worst: dec(a.worst), open: undefined, decisions: undefined,
      explain: this.explain(p, a, o),
      coach: !!this.g.cfg.coachEnabled,
    };
  }

  /** Hinweis für den Börsencoach („Erklären“): Vorlage plus Daten für das Sprachmodell */
  coachTip(p) {
    if (!this.enabled) return null;
    const a = this.analysis(p);
    const o = this.#opts();
    const warn = a.patterns.find((x) => x.level === 'warn');
    return {
      id: 'journal', level: warn ? 'warn' : 'hint', topic: 'journal', title: 'Auswertung deiner Trades',
      text: a.closed ? `${de(a.closed, 0)} geschlossene Trades, Trefferquote ${pc(a.hitRate * 100)}${warn ? ` – auffällig: ${warn.title}` : ''}.` : 'Noch keine geschlossenen Trades.',
      detail: this.explain(p, a, o), data: promptData(a, o), llm: this.g.cfg.journalCoachLlm !== false,
    };
  }
}
