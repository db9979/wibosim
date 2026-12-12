// Texte für den Posteingang rund um Battles und Turniere: Du-Form, Ergebnis zuerst, deutsches Zahlenformat
// mit echtem Minus („−1,66 %“). Reine Funktionen ohne Spielzustand – battles.js, rivals.js und tournaments.js
// liefern die Zahlen, hier entsteht nur der Wortlaut (Tests: inboxtext.test.js).

const NB = ' ';                // geschütztes Leerzeichen zwischen Zahl und Einheit
export const TITLE_MAX = 45;         // die Liste im Posteingang kürzt längere Titel

/** Zahl im deutschen Format, feste Nachkommastellen (min = max = d) bzw. Spanne [d, dMax] */
export function deNum(x, d = 2, dMax = d) {
  return Number(x ?? 0).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: dMax });
}
/** Prozent mit Vorzeichen wie im Client: „+1,20 %“, „−0,90 %“, „±0,00 %“ */
export function pctTxt(x, d = 2) {
  const v = Number(Number(x ?? 0).toFixed(d));
  return `${v > 0 ? '+' : v < 0 ? '−' : '±'}${deNum(Math.abs(v), d)}${NB}%`;
}
/** Prozent ohne Vorzeichen (Abweichungen beim Montags-Tipp) */
export const absPct = (x, d = 2) => `${deNum(Math.abs(Number(x ?? 0)), d)}${NB}%`;
/** Abstand in Prozentpunkten: „0,4 Punkte“, „2,15 Punkte“ */
export const gapTxt = (d) => `${deNum(Math.abs(d), 1, 2)}${NB}Punkte`;
/** Ganzzahl mit Tausenderpunkt */
export const deInt = (x) => Math.round(Number(x ?? 0)).toLocaleString('de-DE');
/** Ganzzahl mit Vorzeichen (Elo): „+12“, „−14“, „±0“ */
export const signInt = (x) => { const v = Math.round(Number(x ?? 0)); return `${v > 0 ? '+' : v < 0 ? '−' : '±'}${deInt(Math.abs(v))}`; };

export const TEXT_MAX = 500;         // social.notify kürzt längere Texte hart
/**
 * Text einer Meldung aus Teilen: Pflichtteil zuerst, dann optionale Sätze in absteigender Wichtigkeit. Optionale Teile,
 * die nicht mehr in TEXT_MAX passen, fallen weg (statt mitten im Wort abgeschnitten zu werden). Leere Teile werden übersprungen.
 */
export function fitText(must, ...opt) {
  let t = String(must ?? '').trim();
  for (const o of opt) {
    const x = String(o ?? '').trim();
    if (x && t.length + 1 + x.length <= TEXT_MAX) t = t ? `${t} ${x}` : x;
  }
  return t;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** „im Halbfinale“ / „in Runde 2“ */
export const inRound = (rn) => (/^Runde/.test(rn) ? `in ${rn}` : `im ${rn}`);
/** „ins Finale“ / „in Runde 3“ */
export const intoRound = (rn) => (/^Runde/.test(rn) ? `in ${rn}` : `ins ${rn}`);

/** Titel kürzen: den ersten Vorschlag nehmen, der in die Liste passt */
const fit = (...opts) => opts.find((t) => t.length <= TITLE_MAX) ?? opts.at(-1);

/**
 * Ausgang eines Battles aus Sicht von „mir“. mine/theirs: Rendite in % (Montags-Tipp: negative mittlere Abweichung).
 * margin: close (unter 0,5 Punkte; Tipp 0,1), clear (ab 2 Punkte; Tipp 0,5), sonst ''.
 */
export function outcome(mine, theirs, tip = false) {
  const d = Number(mine ?? 0) - Number(theirs ?? 0);
  const res = Math.abs(d) < 0.01 ? 0 : d > 0 ? 1 : -1;   // wie die Wertung in battles.js
  const [close, clear] = tip ? [0.1, 0.5] : [0.5, 2];
  const margin = res === 0 ? '' : Math.abs(d) < close ? 'close' : Math.abs(d) >= clear ? 'clear' : '';
  const verdict = res === 0 ? 'Unentschieden'
    : `${margin === 'close' ? 'Knapp ' : margin === 'clear' ? 'Deutlich ' : ''}${res > 0 ? 'gewonnen' : 'verloren'}`;
  return { res, margin, diff: d, gap: gapTxt(d), verdict: cap(verdict) };
}
const adv = (o) => (o.margin === 'close' ? 'knapp ' : o.margin === 'clear' ? 'deutlich ' : '');

/** „Du −1,66 %, Doris Dividende −0,90 %“ bzw. beim Tipp die Abweichungen */
function scores(mine, theirs, opp, tip) {
  return tip ? `Ø Abweichung: du ${absPct(mine)}, ${opp} ${absPct(theirs)}` : `Du ${pctTxt(mine)}, ${opp} ${pctTxt(theirs)}`;
}

/**
 * Meldung „Battle vorbei“ an einen Teilnehmer.
 * @param {{mine:number, theirs:number, opp:string, tip?:boolean, elo?:number, eloNow?:number, xp?:number}} o
 */
export function battleEndMsg({ mine, theirs, opp, tip = false, elo = null, eloNow = null, xp = 0 }) {
  const o = outcome(mine, theirs, tip);
  const line = scores(mine, theirs, opp, tip);
  const title = tip || o.res === 0 ? fit(`${o.verdict} gegen ${opp}`, o.verdict) : fit(`${o.verdict}: ${line}`, `${o.verdict} gegen ${opp}`, o.verdict);
  const how = o.res === 0 ? 'gleichauf'
    : tip ? (o.res > 0 ? `du warst ${o.gap} genauer` : `${opp} war ${o.gap} genauer`)
    : o.res > 0 ? `du lagst ${o.gap} vorn` : `dir fehlten ${o.gap}`;
  const gain = [xp ? `+${deInt(xp)} XP` : '', Number.isFinite(elo) ? `Elo ${signInt(elo)}${Number.isFinite(eloNow) ? ` (jetzt ${deInt(eloNow)})` : ''}` : ''].filter(Boolean).join(', ');
  // Stehen die Zahlen schon im Titel, beginnt der Text mit dem Abstand (die Liste zeigt Titel und Textanfang untereinander)
  const head = title.includes(line) ? cap(how) : `${line} – ${how}`;
  return { title, text: `${head}.${gain ? ` ${gain}.` : ''}`, outcome: o };
}

/** Spruch eines KI-Gegners nach dem Battle: Titel „<Name> schreibt dir“, Text = Zitat plus Ausgang aus deiner Sicht */
export function rivalMsg({ name, quote, mine, theirs, tip = false }) {
  const q = String(quote ?? '').trim().replace(/^[„"“»«']+|[“"”«»']+$/g, '').trim();
  const o = outcome(mine, theirs, tip);
  let ctx;
  if (o.res === 0) ctx = `Ihr lagt gleichauf (${tip ? absPct(mine) : pctTxt(mine)}).`;
  else if (tip) ctx = o.res > 0 ? `Du hast ${adv(o)}genauer getippt als ${name} (Ø Abweichung ${absPct(mine)} zu ${absPct(theirs)}).`
    : `${name} hat ${adv(o)}genauer getippt (Ø Abweichung ${absPct(theirs)} zu deinen ${absPct(mine)}).`;
  else ctx = o.res > 0 ? `Du hast ${name} ${adv(o)}geschlagen: ${pctTxt(mine)} zu ${pctTxt(theirs)}.`
    : `${name} lag mit ${pctTxt(theirs)} ${adv(o)}vor dir (du: ${pctTxt(mine)}).`;
  return { title: fit(`${name} schreibt dir`, 'Dein Battle-Gegner schreibt dir'), text: `„${q}“ ${ctx}`, outcome: o };
}

/**
 * Turnier: Ausgang einer Paarung für einen Teilnehmer.
 * how.kind: battle | tie | bye | walkover | annulled | lost (Battle nicht auffindbar); how.cancelled: zum Saisonende abgebrochen;
 * how.meWhy/oppWhy (walkover): 'busy' | 'banned' | ''.
 * @param {{tour:string, rn:string, next?:string|null, final:boolean, won:boolean, opp?:string|null, mine?:number|null, theirs?:number|null,
 *   tip?:boolean, place?:string, field?:number, note?:string, how?:any}} o
 */
export function tourMsg({ tour, rn, next = null, final, won, opp = null, mine = null, theirs = null, tip = false, place = '', field = 0, note = '', how = {} }) {
  const kind = how.kind ?? 'battle';
  const out = `Platz ${place}${field ? ` von ${deInt(field)}` : ''}`;
  const onward = final ? 'Der Turniersieg gehört dir!' : `${cap(inRound(next))} geht es weiter, sobald alle Spiele dieser Runde entschieden sind.`;
  const t = (s) => `${s} · ${tour}`;   // Ergebnis zuerst – kürzt die Liste, fällt nur der Turniername weg
  const title = kind === 'bye' ? t(final ? 'Turniersieg!' : `Freilos – weiter ${intoRound(next)}`)
    : won ? t(final ? 'Finale gewonnen!' : `Weiter ${intoRound(next)}!`)
    : t(final ? 'Platz 2 – Finale verloren' : `Aus ${inRound(rn)}`);
  const sc = Number.isFinite(mine) && Number.isFinite(theirs) ? (tip ? `Ø Abweichung ${absPct(mine)} zu ${absPct(theirs)}` : `${pctTxt(mine)} zu ${pctTxt(theirs)}`) : '';
  let text;
  if (kind === 'bye') text = final ? 'Du hast das Turnier gewonnen.' : `Diese Runde hattest du ein Freilos und stehst direkt ${inRound(next)}.`;
  else if (kind === 'walkover') {
    const why = (w, who) => (w === 'busy' ? `${who} noch in einem anderen Battle` : `${who} gesperrt oder gelöscht`);
    if (how.meWhy && how.oppWhy) text = won ? `Weder du noch ${opp} konntet antreten – weil du besser gesetzt warst, kommst du weiter. ${onward}`
      : `Weder du noch ${opp} konntet antreten – ${opp} war besser gesetzt und kommt weiter. ${out}.`;
    else if (won) text = `${opp} konnte nicht antreten (${why(how.oppWhy, 'war')}) – du kommst kampflos weiter. ${onward}`;
    else text = `Du warst ${how.meWhy === 'busy' ? 'noch in einem anderen Battle' : 'gesperrt'} – das Spiel gegen ${opp} ging kampflos verloren. ${out}.`;
  } else if (kind === 'tie') {
    text = `${how.cancelled ? 'Zum Saisonende abgebrochen und nach Stand gewertet: ' : ''}Gleichstand mit ${opp}${sc ? ` (${sc})` : ''} – ${won ? 'weil du besser gesetzt warst, kommst du weiter.' : `${opp} war besser gesetzt und kommt weiter.`} ${won ? onward : `${out}.`}`;
  } else if (kind === 'battle') {
    const o = Number.isFinite(mine) && Number.isFinite(theirs) ? outcome(mine, theirs, tip) : null;
    const g = o ? o.gap : '';
    const lead = won
      ? (tip ? `Gegen ${opp} hast du ${g} genauer getippt` : `Gegen ${opp} lagst du ${g} vorn`)
      : (tip ? `${cap(inRound(rn))} hat ${opp} ${g} genauer getippt` : `${cap(inRound(rn))} fehlten dir gegen ${opp} ${g}`);
    text = `${how.cancelled ? 'Zum Saisonende abgebrochen und nach Stand gewertet: ' : ''}${lead}${sc ? ` (${sc})` : ''}. ${won ? onward : `${out}.`}`;
  } else {
    // annulliert / nicht auffindbar: Grund aus der Turniernotiz, dann der Ausgang
    text = `${note ? `${note.replace(/\.$/, '')}. ` : ''}${won ? `Du kommst weiter. ${onward}` : `Damit ist das Turnier für dich vorbei – ${out}.`}`;
  }
  return { title, text: text.replace(/\s+/g, ' ').trim() };
}

/** Plätze für Ausscheiden in Runde r von total: Finale → „2“, Halbfinale → „3–4“, Viertelfinale → „5–8“ (höchstens bis zur Feldgröße) */
export function placeOut(r, total, field = Infinity) {
  const lo = 2 ** (total - r - 1) + 1, hi = Math.max(lo, Math.min(2 ** (total - r), field));
  return lo === hi ? String(hi) : `${lo}–${hi}`;
}
