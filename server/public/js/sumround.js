// Runden mit stimmiger Summe: Teile so runden, dass sie zusammen genau die gerundete
// Summe ergeben (Verfahren des größten Rests). Für Umfragen (Parteien + Sonstige = 100 %) und Zerlegungen
// (Branchenausblick: Politik + Konjunktur + Zinsen = Summe). Ohne Abhängigkeiten, damit es auch in Tests läuft.

/**
 * @param {number[]} parts Einzelwerte
 * @param {number} decimals Nachkommastellen der Anzeige
 * @param {number} [total] Summe, auf die gerundet werden soll (Standard: Summe der Teile)
 * @returns {number[]} gerundete Teile, deren Summe gleich der gerundeten Summe ist
 */
export function roundParts(parts, decimals = 0, total = undefined) {
  const f = 10 ** decimals;
  const xs = parts.map((x) => (Number.isFinite(x) ? x * f : 0));
  const want = Math.round((total ?? xs.reduce((a, b) => a + b, 0) / f) * f);
  const fl = xs.map(Math.floor);
  let left = want - fl.reduce((a, b) => a + b, 0);
  const order = xs.map((x, i) => [x - fl[i], i]).sort((a, b) => (left >= 0 ? b[0] - a[0] : a[0] - b[0]));
  const out = [...fl];
  for (let k = 0; left !== 0 && order.length; k = (k + 1) % order.length) {
    const i = order[k][1];
    if (left > 0) { out[i]++; left--; } else { out[i]--; left++; }
  }
  return out.map((x) => x / f);
}

/**
 * Zeilen der Umfrage-Karte: Parteien auf dem Stimmzettel samt „Sonstige“, zusammen genau 100 %.
 * Fehlt eine Partei in der letzten Umfrage (neu auf dem Stimmzettel), gilt für alle die Projektion – sonst mischten
 * sich Umfrage und Projektion und die Summe läge über 100 %.
 * @param {Array<{id:string,onBallot?:boolean,projected?:number}>} parties
 * @param {{shares?:Object<string,number>}|null} last letzte veröffentlichte Umfrage
 * @returns {{rows:Array<{p:object,v:number}>, rest:number, fromPoll:boolean}} Anteile als Bruch (0,264 = 26,4 %)
 */
export function pollTable(parties, last) {
  const ballot = (parties ?? []).filter((p) => p.onBallot);
  const fromPoll = !!last?.shares && ballot.length > 0 && ballot.every((p) => Number.isFinite(last.shares[p.id]));
  let vs = ballot.map((p) => Math.max(0, Number(fromPoll ? last.shares[p.id] : p.projected) || 0));
  const sum = vs.reduce((a, b) => a + b, 0);
  if (sum > 1) vs = vs.map((v) => v / sum);
  const r = roundParts([...vs, Math.max(0, 1 - Math.min(1, sum))], 3, 1);   // Zehntelprozent
  const rows = ballot.map((p, i) => ({ p, v: r[i] })).sort((a, b) => b.v - a.v);
  return { rows, rest: r.at(-1), fromPoll };
}

/**
 * Einflüsse des Branchenausblicks zum Anzeigen: der Server schickt die drei größten; was zur Summe fehlt (weitere
 * kleine Einflüsse, Deckelung), erscheint als „übrige Einflüsse“, sobald es auf eine Nachkommastelle sichtbar ist.
 * @param {{total:number, reasons?:Array<{label:string,pp:number,priced?:boolean}>}} o
 */
export function outlookParts(o) {
  const rs = [...(o?.reasons ?? [])];
  if (!Number.isFinite(o?.total)) return rs;
  const rest = o.total - rs.reduce((a, r) => a + (Number(r.pp) || 0), 0);
  if (Math.abs(rest) >= 0.05) rs.push({ label: 'übrige Einflüsse', pp: rest, rest: true });
  return rs;
}

/**
 * Nachkommastellen für eine Produktkette „a × b × c = Ergebnis“ in Prozent: 0, wenn die gerundeten Faktoren
 * multipliziert wieder das gerundete Ergebnis geben, sonst 1 (98 % × 92 % × 100 % ergäbe 90 % statt 89 %).
 * @param {number} total Ergebnis (Bruch)
 * @param {number[]} factors Faktoren (Brüche)
 */
export function factorDigits(total, factors) {
  const f = 100;
  const prod = factors.reduce((a, x) => a * (Math.round(x * f) / f), 1);
  return Math.round(prod * 100) === Math.round(total * 100) ? 0 : 1;
}
