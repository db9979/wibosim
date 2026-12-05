// Kursalarme in Prozent – gemeinsame Regeln für Server (afterhours.js) und Browser (alerts.js), ohne DOM.
//  mode 'cost': Kurs bewegt sich um ±X % gegenüber dem Einstand der eigenen Position (einmalig, danach gelöscht)
//  mode 'day' : Tagesbewegung (gegenüber dem Vortagesschluss) übersteigt X % – höchstens einmal je Handelstag
// Ein €-Alarm hat keinen mode (bzw. 'price') und bleibt unverändert.

export const PCT_MODES = ['cost', 'day'];
export const PCT_MIN = 0.5, PCT_MAX = 50;
export const COST_DIRS = ['above', 'below', 'both'];

const r2 = (x) => Math.round(x * 100) / 100;
const fmtNum = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '–');
/** Prozentzahl ohne überflüssige Nachkommastellen (5 → „5“, 2,5 → „2,5“) */
export const fmtPct = (x) => fmtNum(x, Number.isInteger(x) ? 0 : Math.abs(x * 10 - Math.round(x * 10)) < 1e-9 ? 1 : 2);

export const isPctAlert = (a) => !!a && PCT_MODES.includes(a.mode);

/** Prozentwert prüfen (Komma oder Punkt), auf 0,01 runden; wirft mit deutscher Meldung */
export function parsePct(v) {
  const x = r2(Math.abs(Number(String(v ?? '').trim().replace(',', '.'))));
  if (!(x >= PCT_MIN && x <= PCT_MAX)) throw new Error(`Prozentwert zwischen ${fmtPct(PCT_MIN)} und ${fmtPct(PCT_MAX)} % angeben`);
  return x;
}

/**
 * Neuen Prozent-Alarm aus der Anfrage bauen (ohne id/ts/symbol).
 * @param {{mode: string, pct: any, dir?: string}} m
 * @param {{avgCost?: number, qty?: number}|null} pos eigene Position (nur für mode 'cost' nötig)
 */
export function makePctAlert(m, pos) {
  const mode = String(m?.mode ?? '');
  if (!PCT_MODES.includes(mode)) throw new Error('Unbekannte Alarmart');
  const pct = parsePct(m.pct);
  if (mode === 'day') return { mode, pct };
  if (!(pos?.qty) || !(pos.avgCost > 0)) throw new Error('Für einen Alarm „seit Kauf“ brauchst du eine Position in diesem Wert');
  const dir = COST_DIRS.includes(m.dir) ? m.dir : 'both';
  return { mode, pct, dir };
}

/**
 * Löst der Alarm jetzt aus?
 * @param {object} a Alarm
 * @param {{last: number, prevClose?: number}} s Kurs
 * @param {{qty: number, avgCost: number}|null} pos eigene Position (Hauptdepot)
 * @param {number} day aktueller Handelstag
 * @returns {null | {dir: 'above'|'below', target: number, move: number, ref: number}} move in Prozent (vorzeichenbehaftet)
 */
export function pctAlertHit(a, s, pos, day) {
  if (!isPctAlert(a) || !(s?.last > 0)) return null;
  if (a.mode === 'day') {
    if (a.firedDay === day) return null;
    const ref = s.prevClose;
    if (!(ref > 0)) return null;
    const move = (s.last / ref - 1) * 100;
    if (Math.abs(move) + 1e-9 < a.pct) return null;
    const dir = move >= 0 ? 'above' : 'below';
    return { dir, move, ref, target: r2(ref * (1 + (dir === 'above' ? a.pct : -a.pct) / 100)) };
  }
  const ref = pos?.qty ? pos.avgCost : null;
  if (!(ref > 0)) return null;   // Position geschlossen: Alarm wartet (meldet sich nicht ohne Einstand)
  const move = (s.last / ref - 1) * 100;
  const up = move >= a.pct - 1e-9, down = move <= -a.pct + 1e-9;
  if (!((up && a.dir !== 'below') || (down && a.dir !== 'above'))) return null;
  const dir = up ? 'above' : 'below';
  return { dir, move, ref, target: r2(ref * (1 + (dir === 'above' ? a.pct : -a.pct) / 100)) };
}

/** Kurzbeschreibung eines Alarms für Listen („≥ 12,50 €“, „±5 % seit Kauf“, „Tagesbewegung über 3 %“) */
export function alertLabel(a) {
  if (!isPctAlert(a)) return `${a.dir === 'above' ? '≥' : '≤'} ${fmtNum(a.price)} €`;
  if (a.mode === 'day') return `Tagesbewegung über ${fmtPct(a.pct)} %`;
  const sign = a.dir === 'above' ? '+' : a.dir === 'below' ? '−' : '±';
  return `${sign}${fmtPct(a.pct)} % seit Kauf`;
}

/**
 * Meldetext beim Auslösen.
 * @param {object} a Alarm  @param {{symbol: string, name?: string, last: number}} s  @param {{dir, move, ref}} hit
 * @param {{short?: boolean}} [o]
 */
export function pctAlertText(a, s, hit, { short = false } = {}) {
  const mv = `${hit.move >= 0 ? '+' : '−'}${fmtNum(Math.abs(hit.move))} %`;
  if (a.mode === 'day') {
    return { title: `Kursalarm ${s.symbol}: ${mv} heute`, text: `${s.name ?? s.symbol} bewegt sich heute um ${mv} (Vortagesschluss ${fmtNum(hit.ref)} €, jetzt ${fmtNum(s.last)} €) – mehr als deine Marke von ${fmtPct(a.pct)} %. Meldet sich heute nicht noch einmal.` };
  }
  const gain = short ? hit.move < 0 : hit.move > 0;
  return { title: `Kursalarm ${s.symbol}: ${mv} seit Kauf`, text: `${s.name ?? s.symbol} steht ${mv} gegenüber deinem Einstand von ${fmtNum(hit.ref)} € (jetzt ${fmtNum(s.last)} €)${short ? ' – deine Short-Position liegt damit im ' + (gain ? 'Gewinn' : 'Verlust') : ''}.` };
}
