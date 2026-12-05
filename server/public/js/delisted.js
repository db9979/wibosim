// Von der Börse genommene Werte: Hinweis statt Handelsmaske (alter Link, Benachrichtigung, Journal, Meldung).
// Der Server liefert für eingestellte Werte über „company“ eine kurze Ansicht mit `delisted` (Tag, Grund, Abfindung).
import { request } from './net.js';
import { openModal, toast } from './ui.js';
import { esc, eur, dateY, int } from './util.js';
import { art } from './art.js';
import { logo } from './logos.js';
import { datedDays } from './days.js';
import { chronicleHtml } from './chronicle.js';
import { portraitBtn } from './portrait.js';

const REASON_TEXT = {
  insolvency: 'Das Unternehmen war zahlungsunfähig und wurde nicht saniert, sondern abgewickelt. Bei einer Abwicklung werden zuerst die Gläubiger bedient – für die Aktionäre blieb nichts übrig.',
  takeover: 'Nach einer Übernahme hielt der Bieter fast alle Aktien. Die übrigen Aktionäre wurden zum Angebotspreis abgefunden (Squeeze-out), danach wurde die Notierung eingestellt.',
  admin: 'Die Spielleitung hat die Notierung eingestellt. Alle Aktionäre wurden zum angegebenen Preis abgefunden.',
  squeeze: 'Ein Spieler hielt nach seinem Pflichtangebot fast alle Aktien und hat die übrigen Aktionäre hinausgedrängt (Squeeze-out). Alle anderen wurden zum Abfindungspreis abgefunden – mindestens Angebotspreis und Durchschnittskurs –, danach wurde die Notierung eingestellt.',
  merger: 'Das Unternehmen ist durch eine Fusion im übernehmenden Unternehmen aufgegangen. Die Aktionäre haben statt Geld Aktien des Käufers bekommen (Aktientausch).',
};

/** Datum (oder Handelstag) der Einstellung */
const whenTxt = (d) => (d.ts && datedDays() ? dateY(d.ts) : `Handelstag ${int(d.day)}`);

/** Hinweiskarte als HTML (für Modal und Aktienseite) */
export function delistedHtml(c) {
  const d = c.delisted;
  const reason = esc(d.reasonText ?? d.reason);
  const short = d.reason === 'insolvency', merger = d.reason === 'merger';
  const paid = short ? 'Aktionäre erhielten 0 € je Aktie, Leerverkäufe wurden zu 0 € eingedeckt.'
    : merger ? `Umtauschwert ${eur(d.price)} je Aktie – Leerverkäufe wurden zu Leerverkäufen des Käufers.` : `Abfindung ${eur(d.price)} je Aktie – auch Leerverkäufe wurden zu diesem Preis eingedeckt.`;
  return `<div class="dl-card">
    <div class="dl-head">${art('delisted', { cls: 'dl-art' })}
      <div class="dl-id">${logo(c.symbol, { size: 40, name: c.name })}<div><h2 class="dl-title">${esc(c.name)} <span class="muted">${esc(c.symbol)}</span></h2>
        <p class="dl-sub"><span class="dl-badge">Von der Börse genommen</span> <span class="dl-when">am ${esc(whenTxt(d))}</span></p></div></div></div>
    <dl class="dl-kv">
      <div><dt>Grund</dt><dd>${reason}${d.why && !merger ? ` <span class="muted">(${esc(d.why)})</span>` : ''}</dd></div>
      ${merger && d.why ? `<div><dt>Umtausch</dt><dd>${esc(d.why)}</dd></div>` : ''}
      <div><dt>${merger ? 'Umtauschwert je Aktie' : 'Abfindung je Aktie'}</dt><dd class="num"><b>${eur(d.price)}</b></dd></div>
      ${d.last !== null && d.last !== undefined && d.last !== d.price ? `<div><dt>Letzter Börsenkurs</dt><dd class="num">${eur(d.last)}</dd></div>` : ''}
      ${d.byName ? `<div><dt>Übernommen von</dt><dd>${esc(d.byName)}</dd></div>` : ''}
    </dl>
    <p class="dl-text">${esc(REASON_TEXT[d.reason] ?? '')} ${esc(paid)}</p>
    <p class="muted small">${merger
      ? `Alle Depots wurden automatisch umgetauscht. Die Buchung steht im Journal unter „Fusion (Umtausch)“; offene Orders zu ${esc(c.symbol)} wurden gestrichen, Kursalarme und Merklisten-Einträge auf ${esc(d.by ?? 'den Käufer')} umgestellt. Handel ist nicht mehr möglich.`
      : `Alle Depots wurden automatisch glattgestellt. Die Buchung steht im Journal unter „Börsenrückzug“; offene Orders, Kursalarme und Merklisten-Einträge zu ${esc(c.symbol)} wurden gelöscht. Handel ist nicht mehr möglich.`}</p>
    ${c.chronicle?.items?.length ? chronicleHtml(c.chronicle, { limit: 5, heading: 'Chronik des Unternehmens' }) : ''}
    ${c.news?.length ? `<details class="dl-newsbox"${c.chronicle?.items?.length ? '' : ' open'}><summary>Meldungen</summary><ul class="plain dl-news">${c.news.slice(0, 4).map((n) => `<li><small class="muted">${esc(n.ts ? dateY(n.ts) : '')}</small> ${esc(n.title)}</li>`).join('')}</ul></details>` : ''}
  </div>`;
}

/** Hinweis zu einem eingestellten Wert anzeigen (lädt die Daten vom Server) */
export async function showDelisted(sym, { quiet = false } = {}) {
  try {
    const r = await request('company', { symbol: sym });
    const c = r.company;
    if (!c?.delisted) { if (!quiet) toast(`${sym} ist derzeit nicht handelbar.`, 'info'); return; }
    const m = openModal(`${delistedHtml(c)}<div class="btn-row">${c.kind === 'stock' ? portraitBtn(c.symbol, { cls: 'btn ghost' }) : ''}<button type="button" class="btn" data-dlok>Verstanden</button></div>`, { label: `${c.name}: von der Börse genommen`, cls: 'dl-modal' });
    m.el?.querySelector?.('[data-dlok]')?.addEventListener('click', () => m.close());
    return m;
  } catch (e) { if (!quiet) toast(e.message, 'err'); }
}

/** Kurzer Text für Toasts und Listen */
export const delistedLine = (d) => `von der Börse genommen am ${whenTxt(d)}${d.reason === 'insolvency' ? ' (Insolvenz, 0 €)' : d.reason === 'merger' ? ` (Fusion mit ${d.byName ?? d.by ?? 'einem Käufer'}, Umtausch)` : ` (Abfindung ${eur(d.price)})`}`;
