// Rückblick-Modus (reine Rechnung, ohne DOM): Kerzen eines Werts Schritt für Schritt abspielen, ohne die folgenden zu
// zeigen, und im Übungsmodus gedachte Einstiege markieren. Alles bleibt im Browser – kein Einfluss auf Depot oder Rangliste.

export const REPLAY_SPEEDS = [1, 2, 4, 8];   // Kerzen je Sekunde

/** Startpunkt: etwa ein Drittel der Kerzen sichtbar (mindestens 10, höchstens alle bis auf eine) */
export const replayStart = (n) => Math.max(1, Math.min(n - 1, Math.max(10, Math.round(n / 3))));

/** sichtbare Kerzen im Rückblick (die ersten k) */
export const replayCut = (bars, k) => bars.slice(0, Math.max(1, Math.min(bars.length, Math.round(k))));

/** Schritt um d Kerzen, in den Grenzen 1 … n */
export const replayStep = (k, d, n) => Math.max(1, Math.min(n, k + d));

/**
 * Ergebnis der Übungstrades bis zur Kerze k − 1 (Schlusskurs): je Trade {side, i, px, exitI, exitPx, pct, open}.
 * trades [{side: 'buy'|'sell', i, px, exitI?, exitPx?}]; offene Trades werden zum aktuellen Schlusskurs bewertet.
 */
export function practiceResult(trades, bars, k) {
  const last = bars[Math.max(0, Math.min(bars.length, k) - 1)];
  const rows = (trades ?? []).filter((x) => x.i < k).map((x) => {
    const closed = Number.isFinite(x.exitI) && x.exitI < k;
    const exitPx = closed ? x.exitPx : last?.c;
    const pct = x.px > 0 && exitPx > 0 ? ((x.side === 'sell' ? x.px - exitPx : exitPx - x.px) / x.px) * 100 : 0;
    return { ...x, exitPx, exitI: closed ? x.exitI : k - 1, pct, open: !closed };
  });
  const n = rows.length;
  const wins = rows.filter((r) => r.pct > 0).length;
  const sum = rows.reduce((s, r) => s + r.pct, 0);
  return { rows, n, wins, sum, avg: n ? sum / n : 0 };
}
