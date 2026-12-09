// Firmenchronik: vertikale Zeitleiste der wichtigen Ereignisse eines Unternehmens (Server: src/chronicle.js) und die
// Ansicht „Ehemalige Firmen“ (von der Börse genommene Unternehmen mit Logo, Grund, Kursen und kleiner Verlaufslinie).
import { esc, eur, int, dateY } from './util.js';
import { icon } from './icons.js';
import { logo } from './logos.js';
import { dayLbl, datedDays } from './days.js';

/** Art → [Icon, Ton, Bezeichnung] (Ton = Farbfamilie der Markierung) */
export const CHRON_KIND = {
  ipo: ['rocket', 'accent', 'Börsengang'],
  split: ['pie', 'violet', 'Aktiensplit'],
  reverseSplit: ['pie', 'violet', 'Zusammenlegung'],
  spinoff: ['network', 'violet', 'Abspaltung'],
  merger: ['link', 'accent', 'Fusion'],
  delist: ['archive', 'muted', 'Rückzug von der Börse'],
  capitalIncrease: ['plus', 'info', 'Kapitalerhöhung'],
  buyback: ['repeat', 'up', 'Aktienrückkauf'],
  rating: ['scales', 'info', 'Rating'],
  default: ['warn', 'down', 'Zahlungsausfall'],
  restructure: ['bandage', 'gold', 'Sanierung'],
  takeover: ['handshake', 'gold', 'Übernahme'],
  mandatory: ['shield', 'gold', 'Pflichtangebot'],
  agm: ['ballot', 'accent', 'Hauptversammlung'],
  dividend: ['dividend', 'gold', 'Dividende'],
  earnings: ['bars', 'info', 'Quartalszahlen'],
  warning: ['chart-down', 'down', 'Gewinnwarnung'],
  trial: ['bulb', 'accent', 'Studie'],
  product: ['sparkles', 'accent', 'Produkte & Forschung'],
  corporate: ['news', 'muted', 'Unternehmensmeldung'],
  strategy: ['target', 'accent', 'Strategie'],
  ceo: ['briefcase', 'info', 'Vorstand'],
  founder: ['user', 'accent', 'Gründerfirma'],
  board: ['briefcase', 'info', 'Vorstandssitzung'],
  dealing: ['exchange', 'muted', 'Eigengeschäft'],
  adhoc: ['megaphone', 'accent', 'Ad-hoc-Meldung'],
  lobby: ['parliament', 'gold', 'Lobbyregister'],
  notice: ['warn', 'down', 'Hinweis der Aufsicht'],
};
const kindOf = (k) => CHRON_KIND[k] ?? CHRON_KIND.corporate;

/** Ton für Ratings: hoch = grün, runter = rot */
function toneOf(e) {
  const [, tone] = kindOf(e.kind);
  if (e.kind === 'rating') return /angehoben/.test(e.title) ? 'up' : /gesenkt/.test(e.title) ? 'down' : tone;
  if (e.kind === 'dividend') return /gesenkt|ausgesetzt/.test(e.title) ? 'down' : tone;
  if (e.kind === 'earnings') return /verfehlt/.test(e.title) ? 'down' : 'up';
  if (e.kind === 'product') return /Fehlschlag|Panne|verloren/.test(e.title) ? 'down' : /Erfolg|gewonnen/.test(e.title) ? 'up' : tone;
  return tone;
}

/** Datum eines Eintrags: Handelstag als Datum (days.js), sonst Zeitstempel */
const whenOf = (e) => (Number.isFinite(e.day) && (datedDays() || !e.ts) ? dayLbl(e.day) : e.ts ? dateY(e.ts) : '');

function itemHtml(e) {
  const [ic, , lbl] = kindOf(e.kind);
  const text = e.text && e.text !== e.title ? `<p class="chr-text">${esc(e.text)}</p>` : '';
  return `<li class="chr-i chr-${toneOf(e)}">
    <span class="chr-dot" aria-hidden="true">${icon(ic, { size: 15 })}</span>
    <div class="chr-body"><div class="chr-meta"><time>${esc(whenOf(e))}</time><span class="chr-kind">${esc(lbl)}</span></div>
      <p class="chr-title">${esc(e.title)}</p>${text}</div></li>`;
}

/**
 * Zeitleiste als HTML. ch: {items, total} vom Server. opt: {limit, heading, empty}
 * Die ersten `limit` Einträge sind sichtbar, der Rest steckt in „Alle … Ereignisse“.
 */
export function chronicleHtml(ch, { limit = 8, heading = 'Chronik', empty = 'Noch keine Ereignisse verzeichnet.' } = {}) {
  const items = ch?.items ?? [];
  const head = heading ? `<h3 class="h4 chr-h">${icon('book', { size: 16 })} ${esc(heading)} <span class="muted small">${int(ch?.total ?? items.length)} ${(ch?.total ?? items.length) === 1 ? 'Eintrag' : 'Einträge'}</span></h3>` : '';
  if (!items.length) return `<section class="chr" aria-label="${esc(heading || 'Chronik')}">${head}<p class="muted small">${esc(empty)}</p></section>`;
  const first = items.slice(0, limit), rest = items.slice(limit);
  return `<section class="chr" aria-label="${esc(heading || 'Chronik')}">${head}
    <ol class="chr-list">${first.map(itemHtml).join('')}</ol>
    ${rest.length ? `<details class="chr-more"><summary>Alle ${int(items.length)} Ereignisse zeigen</summary><ol class="chr-list">${rest.map(itemHtml).join('')}</ol></details>` : ''}
  </section>`;
}

// ================================================================ Ehemalige Firmen
/** kleine Verlaufslinie (SVG) der letzten Tagesschlüsse */
export function sparkSvg(vals, { w = 120, h = 34, label = '' } = {}) {
  const v = (vals ?? []).filter((x) => Number.isFinite(x));
  if (v.length < 2) return `<svg class="fc-spark empty" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="M2 ${h / 2}H${w - 2}" /></svg>`;
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pts = v.map((x, i) => [2 + (i / (v.length - 1)) * (w - 4), 3 + (1 - (x - lo) / span) * (h - 6)]);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const [lx, ly] = pts.at(-1);
  return `<svg class="fc-spark" viewBox="0 0 ${w} ${h}" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}><path class="fc-area" d="${d}L${lx.toFixed(1)} ${h}L2 ${h}Z"/><path class="fc-line" d="${d}"/><circle class="fc-end" cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="2.4"/></svg>`;
}

const REASON_SHORT = { insolvency: 'Abwicklung nach Insolvenz', takeover: 'Übernahme (Squeeze-out)', admin: 'Entscheidung der Börse' };
const REASON_ICON = { insolvency: 'bandage', takeover: 'handshake', admin: 'scales', squeeze: 'crown' };

function formerCard(x) {
  const when = x.ts && datedDays() ? dateY(x.ts) : `Handelstag ${int(x.day)}`;
  const paid = x.reason === 'insolvency' ? '<b>0,00 €</b> <small class="muted">für Aktionäre</small>' : `<b>${eur(x.price)}</b> <small class="muted">Abfindung</small>`;
  const start = x.startPrice ? `${x.startKind === 'ipo' ? 'Ausgabepreis' : 'Erster Kurs'} ${eur(x.startPrice)}` : '';
  return `<li><button type="button" class="fc-card" data-act="formerOpen" data-sym="${esc(x.symbol)}" aria-label="${esc(`${x.name}: ${REASON_SHORT[x.reason] ?? x.reasonText}, ${when}. Chronik öffnen`)}">
    <span class="fc-top">${logo(x.symbol, { size: 40, name: x.name })}
      <span class="fc-id"><b class="fc-name">${esc(x.name)}</b><small class="muted">${esc(x.symbol)} · ${esc(x.sectorName ?? '')}</small></span></span>
    <span class="fc-reason">${icon(REASON_ICON[x.reason] ?? 'archive', { size: 14 })} ${esc(REASON_SHORT[x.reason] ?? x.reasonText ?? '')}<span class="fc-when">${esc(when)}</span></span>
    <span class="fc-row"><span class="fc-px">${paid}${x.last !== null && x.last !== undefined && x.last !== x.price ? `<small class="muted">Letzter Kurs ${eur(x.last)}</small>` : ''}${start ? `<small class="muted">${esc(start)}</small>` : ''}</span>
      ${sparkSvg(x.spark, { label: `Verlauf der letzten ${x.spark?.length ?? 0} Handelstage` })}</span>
  </button></li>`;
}

/** Liste der ehemaligen Firmen (data: {list}) */
export function formerHtml(data) {
  if (!data) return '<p class="muted">Lade …</p>';
  const list = data.list ?? [];
  const intro = `<div class="fc-intro">${icon('archive', { size: 20 })}<p>Unternehmen, die nicht mehr an der Börse Wiboriens notiert sind – mit Grund, letztem Kurs und ihrer Geschichte. Antippen öffnet die Chronik.</p></div>`;
  if (!list.length) return `${intro}<p class="muted fc-empty">Bisher wurde kein Unternehmen von der Börse genommen.</p>`;
  return `${intro}<ul class="fc-grid" aria-label="Ehemalige Firmen">${list.map(formerCard).join('')}</ul>`;
}
