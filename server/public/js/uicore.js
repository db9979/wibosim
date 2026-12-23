// Kleine Regeln der Oberfläche ohne DOM (von Tests direkt geladen): welche Meldung wartet, Absätze in Debattentexten,
// Aufschlüsselung der Erträge im Depot.

/** Muss diese Meldung warten, solange ein Dialog offen ist? (rein, testbar) */
export const holdToast = (kind, opt = {}, open = false) => open && !opt.now && !!opt.title && (kind === 'info' || kind === 'gold');

/** Jeder Redner („Name (Partei): …“) beginnt einen Absatz */
export const speechBreaks = (t) => String(t ?? '').replace(/(“) (?=[A-ZÄÖÜ][^„“:()\n]{2,60} \([A-ZÄÖÜ][^()]{0,8}\): „)/g, '$1\n');

/**
 * „Erträge gesamt“ aufgeschlüsselt: Handelsergebnis (dieselbe Zahl wie unten), Dividenden, Zinsen und der Rest
 * (Gebühren und Buchungen außerhalb des Handels). Alle Zeilen stammen aus demselben Stand, die Summe geht auf.
 */
export function incomeRows(v) {
  if (!v?.enabled || !Number.isFinite(v.total)) return [];
  const rest = v.total - v.net - v.dividends - (v.interest ?? 0);
  return [['Handelsergebnis', v.net, 'Käufe und Verkäufe nach Gebühren'], ['Dividenden und Kupons', v.dividends, ''], ['Zinsen', v.interest ?? 0, 'Guthabenzins minus Sollzins'],
    ['Übriges', Math.abs(rest) < 0.005 ? 0 : rest, 'z. B. Bußgelder, Spenden, Anteile an Firmen und Fonds']].filter(([k, x]) => k === 'Handelsergebnis' || Math.abs(x) >= 0.005);
}
