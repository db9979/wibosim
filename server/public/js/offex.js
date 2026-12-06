// Kein Kurs ohne Handel (Server: src/offex.js): vorbörsliche Indikation und außerbörsliche Kurse in der Anzeige.
// Ticker-Felder: ind {price, change} – Indikation vor der Eröffnung (gegenüber dem stehenden Kurs);
// ah {venue, price, close, change, ts} – letzter Kurs stammt aus dem Abend-/Wochenendhandel (change ggü. Schlusskurs);
// dayChange – Veränderung des Handelstags (offizieller Schluss ggü. Vortag), solange ein außerbörslicher Kurs gilt.
import { esc, kurs, pct, dirCls, chg } from './util.js';
import { gl } from './ui.js';

const VENUE = { evening: 'Abendhandel', weekend: 'Wochenendhandel' };
export const venueName = (v) => VENUE[v] ?? 'außerbörslich';

/** kleiner Prozentwert mit Vorzeichen und Farbklasse (ohne Pfeil, für dezente Zeilen) */
const p = (x) => `<span class="${dirCls(x)}">${pct(x)}</span>`;

/** Indikation erwähnenswert? (unter 0,05 % ist es der stehende Kurs) */
export const hasInd = (t) => !!t?.ind && Number.isFinite(t.ind.price) && Math.abs(t.ind.change ?? 0) >= 0.05;

/** Zeile in der Kursliste: „Indikation 10,42 (+1,8 %)“ */
export function indSmall(t) {
  if (!hasInd(t)) return '';
  return `<small class="ind ind-pre" title="Vorbörsliche Indikation: so würde der Wert nach heutigem Stand ungefähr eröffnen. Ohne Handel bleibt der Kurs stehen.">Indikation ${kurs(t.ind.price)} ${p(t.ind.change)}</small>`;
}

/** Kennzeichen „außerbörslich“ in der Kurszelle der Liste (mit offiziellem Schluss im Tooltip) */
export function ahMark(t) {
  if (!t?.ah) return '';
  return `<small class="ah-mark" title="${esc(`${venueName(t.ah.venue)}: außerbörslicher Kurs. Offizieller Schluss ${kurs(t.ah.close)} €, Veränderung ggü. Schluss`)}">außerb.</small>`;
}

/** Zusatz unter dem großen Kurs der Wertpapier-Seite: außerbörslich mit Schlusskurs, Indikation */
export function pxSubHtml(t) {
  const out = [];
  if (t?.ah) {
    out.push(`<span class="px-ah"><span class="ah-badge">${gl('außerbörslich', 'Außerbörslich')}</span> ${esc(venueName(t.ah.venue))} · ${p(t.ah.change)} ggü. Schluss · offizieller Schluss <b class="num">${kurs(t.ah.close)} €</b>${Number.isFinite(t.dayChange) ? ` (${p(t.dayChange)} am Handelstag)` : ''}</span>`);
  }
  if (hasInd(t)) {
    out.push(`<span class="px-ind"><span class="ind-badge">${gl('Indikation', 'Indikation')}</span> <b class="num">${kurs(t.ind.price)} €</b> ${p(t.ind.change)} · wird mit der ${gl('Eröffnungslücke', 'Eröffnungsauktion')} zum Kurs</span>`);
  }
  return out.length ? `<div class="px-sub">${out.join('')}</div>` : '';
}

/** Depot-Zeile: dezente Indikation bzw. außerbörslich-Kennzeichen hinter dem Kurs */
export function posTag(t) {
  if (hasInd(t)) return ` <small class="ind ind-pre" title="Vorbörsliche Indikation">Ind. ${kurs(t.ind.price)} ${p(t.ind.change)}</small>`;
  if (t?.ah) return ` <small class="ah-mark" title="${esc(`${venueName(t.ah.venue)} – offizieller Schluss ${kurs(t.ah.close)} €`)}">außerb.</small>`;
  return '';
}

/** Text im Hinweisband der Wertpapier-Seite, solange die Börse geschlossen ist (ohne Abend-/Wochenendhandel) */
export function closedBannerHtml(t, ph) {
  const head = `<b>${ph === 'preopen' ? 'Vorbörse' : 'Börse geschlossen'}</b> – kein Handel, der Kurs steht (${t?.ah ? 'letzter Abendhandelskurs' : 'Schlusskurs'}). Orders werden für die Eröffnungsauktion gesammelt; Stops, Knock-outs und Kursalarme greifen erst mit dem Eröffnungskurs.`;
  return hasInd(t) ? `${head} <span class="ind-line">Indikation <b class="num">${kurs(t.ind.price)} €</b> ${chg(t.ind.change)}</span>` : head;
}
