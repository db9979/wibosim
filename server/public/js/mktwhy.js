// „Warum bewegt sich der Markt heute?“ – Karte für Spielerinnen und Spieler auf „Mein Tag“ und als Leiste im Handel.
// Zerlegt die Bewegung des WIBO-10 in Beiträge der Werte und Ursachen (Meldungen, Szenario, Zentralbank, Firmendaten,
// Handel/Orderfluss), zeigt Handelsanteile je Teilnehmerart und die Zeitleiste des Tages. Ohne Konten oder Namen
// anderer Spieler: der Server liefert die Spielerfassung (marketwhy.js playerView, Aktion marketWhy).
// Einbindung: today.js ruft mountWhyCard(el) neben der Marktkarte auf; im Handel füllt initMarketWhy() die Leiste #mwStrip.
import { S, sub } from './state.js';
import { request } from './net.js';
import { esc, $, morph } from './util.js';
import { openModal } from './ui.js';
import { selectSymbol } from './trade.js';
import { headHtml, driversHtml, contribHtml, whoHtml, timelineHtml, markerDetail, pctS, stockWhyHtml, stockRowHtml, helpQ, nbsp } from './mktwhyviz.js';

let data = null, at = 0, busy = null, sel = -1;
const MAX_AGE = 30_000;
const help = (term, label = term) => `<button type="button" class="help-q" data-term="${esc(term)}" aria-label="Erklärung: ${esc(label)}">?</button>`;

/** Analyse holen (höchstens alle 30 Sekunden; der Server rechnet selbst zwischengespeichert) */
export async function loadWhy(force = false) {
  if (!force && data && Date.now() - at < MAX_AGE) return data;
  if (busy) return busy;
  busy = request('marketWhy').then((r) => { data = r?.marketWhy ?? null; at = Date.now(); return data; }).catch(() => data).finally(() => { busy = null; });
  return busy;
}

function textHtml(a) {
  const t = a.text;
  if (!t?.text) return `<p class="mw-text">${esc(a.line ?? '')}</p>`;
  return `<p class="mw-text${t.pending ? ' is-pending' : ''}">${esc(t.text)}${t.by === 'ki' ? ' <span class="ki-badge" title="Vom Sprachmodell formuliert, Zahlen aus der Marktanalyse">KI</span>' : ''}</p>`;
}

/**
 * Werte mit Klartext, Balken und aufklappbaren Zahlen (bis zu vier, ohne die eigenen Depotwerte – die stehen darüber).
 * Ist ein Wert auch im Depot, kommen Betrag und Einordnung aus der Depotliste (mine).
 */
function stocksHtml(a, n = 4) {
  const mine = new Set((a.mine ?? []).map((m) => m.symbol));
  const ss = (a.stocks ?? []).filter((s) => Math.abs(s.change) >= 0.3 && !mine.has(s.symbol)).slice(0, n);
  if (!ss.length) return '';
  return `<ul class="mw-stocks">${ss.map((s) => `<li>${stockWhyHtml(s)}</li>`).join('')}</ul>`;
}

/** Werte im eigenen Depot: je Wert eine Zeile, die größte Bewegung zuoberst und aufgeklappt („Was heißt das für mich?“) */
function mineHtml(a) {
  const ms = [...(a.mine ?? [])].sort((x, y) => Math.abs(y.change ?? 0) - Math.abs(x.change ?? 0));
  if (!ms.length) return '';
  return `<details class="mw-fold mw-mine" data-k="mine" open><summary>Deine Werte heute <small class="muted">${ms.length === 1 ? 'eine Aktie' : `${ms.length} Aktien`} im Depot</small></summary><ul class="mw-stocks mw-ones">${ms.map((s, i) => `<li>${stockRowHtml(s, { open: i === 0 })}</li>`).join('')}</ul></details>`;
}

const phone = () => matchMedia('(max-width: 760px)').matches;
const contribPart = (a, n) => `${contribHtml(a, { n })}
        <p class="small muted">Gewicht im Index mal Veränderung. Antippen öffnet die Kursursachen.</p>`;
const readHtml = '<p class="small muted">In Prozentpunkten (Pp.) der Indexbewegung. Kursiv: Teile ohne neue Meldung – „der ganze Markt bewegt sich mit“ heißt, fast alle Aktien laufen gemeinsam; „alle Firmen einer Branche“, eine Branche bewegt sich geschlossen; der Rest ist Kaufen und Verkaufen ohne neue Nachricht.</p>';
/** Vollständige Karte (Mein Tag, Fenster aus dem Handel) */
export function whyCardHtml(a, { compact = false } = {}) {
  const head = `<h3 class="td-gh mw-h">Warum bewegt sich der Markt heute? ${help('Aktienindex', 'Leitindex')}</h3>`;
  if (!a) return `<section class="card mw-card" aria-label="Warum bewegt sich der Markt heute?">${head}<div class="body"><p class="muted small">Die Marktanalyse lädt …</p></div></section>`;
  const tl = a.timeline;
  return `<section class="card mw-card" aria-label="Warum bewegt sich der Markt heute?">${head}<div class="body">
    ${a.fazit ? `<p class="mw-fazit"><b>Heute in Kürze:</b> ${nbsp(esc(a.fazit))}</p>` : ''}
    ${headHtml(a, { amp: false })}
    ${textHtml(a)}
    <div class="mw-cols">
      <div><h4 class="mw-sh">Was bewegt den ${esc(a.index.name)}? ${helpQ('Handel ohne Nachricht')}</h4>${driversHtml(a, { plain: true })}
        ${compact ? `<details class="mw-read" data-k="lesen"><summary class="small muted">In Prozentpunkten – so liest du die Zeilen</summary>${readHtml}</details>` : readHtml}</div>
      ${compact ? `<details class="mw-fold mw-contrib" data-k="contrib"${phone() ? '' : ' open'}><summary>Stärkste Beiträge</summary>${contribPart(a, 4)}</details>` : `<div><h4 class="mw-sh">Stärkste Beiträge</h4>${contribPart(a, 6)}</div>`}
    </div>
    <details class="mw-fold" data-k="tl" ${compact ? '' : 'open'}><summary>Zeitleiste des Tages – Meldung antippen zeigt, wie sie wirkt</summary><div class="mw-tlw" data-mw-tl>${timelineHtml(tl, { sel })}</div><div class="mw-mkd-slot" data-mw-mkd>${sel >= 0 ? markerDetail(a, sel) : ''}</div></details>
    ${mineHtml(a)}
    <details class="mw-fold" data-k="werte"${compact ? '' : ' open'}><summary>Was steckt hinter den einzelnen Werten?</summary>${stocksHtml(a) || '<p class="muted small">Heute keine größeren Bewegungen.</p>'}</details>
    <details class="mw-fold" data-k="who"><summary>Wer handelt heute? ${help('Market Maker')}</summary>${whoHtml(a.who?.all, { title: 'Umsatzanteile je Teilnehmerart' })}
      <p class="small muted">Anteile am Umsatz des Tages: Spieler, KI-Rivalen, Bots und Market Maker. Einzelne Konten zeigt die Analyse nicht.</p></details>
    <p class="small muted mw-foot">Mehr dazu: ${help('Wirkungskette')} Wirkungskette · ${help('Innerer Wert')} Innerer Wert · Kursursachen jeder Aktie stehen im Handel unter „Warum bewegt sich der Kurs?“.</p>
  </div></section>`;
}

/** Leiste im Handel: Indexbewegung, Hauptgrund in einem Satz, „Warum?“ öffnet die ganze Karte */
function stripHtml(a) {
  if (!a) return '';
  const i = a.index;
  const lead = (a.drivers ?? []).find((d) => d.group !== 'handel');
  const why = lead ? (lead.group === 'nachrichten' && lead.top ? `Meldung „${lead.top}“` : lead.group === 'szenario' && a.scenario ? `Szenario „${a.scenario}“` : lead.label) : 'vor allem Handel und Orderfluss';
  return `<button type="button" class="mw-strip-b" data-mw-open aria-haspopup="dialog">
    <span class="mw-strip-q">Warum bewegt sich der Markt?</span>
    <span class="mw-strip-i"><b>${esc(i.name)}</b> <span class="num ${i.change > 0 ? 'up' : i.change < 0 ? 'down' : ''}">${pctS(i.change, 2)}</span></span>
    <span class="mw-strip-w muted">${(a.drivers ?? []).length ? `${esc(Math.round(a.explained * 100))} % erklärt · ${esc(why)}` : 'noch keine Bewegung'}</span><span class="mw-strip-go" aria-hidden="true">›</span></button>`;
}

// ---------------------------------------------------------------- Einbindung
/** Inhalt ersetzen, aufgeklappte Abschnitte bleiben aufgeklappt */
let opened = null;   // aufgeklappte Abschnitte der Karte auf „Mein Tag“ (bleiben über Neuaufbau erhalten)
/** Zustand der Abschnitte: Schlüssel (data-k, sonst Stelle in der Karte) → offen */
const keyOf = (d, k) => d.dataset.k ?? `#${k}`;
const openMap = (el) => new Map([...el.querySelectorAll('details')].map((d, k) => [keyOf(d, k), d.open]));
function swap(el, html) {
  if (el._mwHtml === html) return;   // nichts geändert: DOM in Ruhe lassen
  const first = !el._mwHtml;
  el._mwHtml = html;
  if (!first && el.querySelector('details')) {
    // Nur Geändertes nachziehen. Wechselt die Reihenfolge der Depotwerte, gehört ein Abschnitt danach zu einem anderen Wert:
    // aufgeklappt bleibt, was der Schlüssel (data-k) sagt; neue Schlüssel nehmen die Vorgabe
    const open = openMap(el);
    const t = document.createElement('template');
    t.innerHTML = html;
    const want = [...t.content.querySelectorAll('details')].map((d, k) => open.get(keyOf(d, k)) ?? d.open);
    morph(el, t.content);
    el.querySelectorAll('details').forEach((d, k) => { if (d.open !== want[k]) d.open = want[k]; });
    return;
  }
  el.innerHTML = html;
  if (opened?.size) el.querySelectorAll('details').forEach((d, k) => { const v = opened.get(keyOf(d, k)); if (v !== undefined) d.open = v; });
}

/** Mein Tag: Platz anlegen (Ende der Seite); neu gezeichnet wird nur, wenn sich die Analyse geändert hat */
export function mountWhyCard(el) {
  if (!el) return;
  swap(el, whyCardHtml(data, { compact: true }));
  loadWhy().then((a) => { const x = document.getElementById('tdWhy'); if (x && a) swap(x, whyCardHtml(a, { compact: true })); });
}

function paintStrip() {
  const el = $('#mwStrip');
  if (el) el.innerHTML = stripHtml(data);
}

let modal = null;
function openWhy() {
  sel = -1;
  modal = openModal(`<div class="mw-modal">${whyCardHtml(data)}</div>`, { wide: true, cls: 'mw-dlg' });
  modal.el.addEventListener('click', (e) => { if (e.target.closest('[data-mw-sym],[data-act="newsRead"]')) modal?.close(); });
}

/** Marker gewählt: alle sichtbaren Karten aktualisieren (Hervorhebung und Einzelheiten) */
function pickMarker(k) {
  sel = sel === k ? -1 : k;
  for (const w of document.querySelectorAll('[data-mw-tl]')) w.innerHTML = timelineHtml(data?.timeline, { sel });
  for (const d of document.querySelectorAll('[data-mw-mkd]')) d.innerHTML = sel >= 0 ? markerDetail(data, sel) : '';
}

export function initMarketWhy() {
  document.addEventListener('toggle', (e) => {
    const w = e.target.closest?.('#tdWhy');
    if (w) opened = openMap(w);
  }, true);
  document.addEventListener('click', (e) => {
    const s = e.target.closest('[data-mw-sym]');
    if (s) { e.preventDefault(); selectSymbol(s.dataset.mwSym, { go: true }); return; }
    const m = e.target.closest('[data-mw-mk]');
    if (m && data) { e.preventDefault(); pickMarker(Number(m.dataset.mwMk)); return; }
    if (e.target.closest('[data-mw-open]')) { e.preventDefault(); loadWhy().then(() => openWhy()); }
  });
  // Im Handel und auf „Mein Tag“ regelmäßig auffrischen (der Server antwortet aus dem Zwischenspeicher)
  let last = 0;
  sub('market', () => {
    const v = S.view;
    if (v !== 'markt' && v !== 'handeln' && v !== 'heute') return;
    if (Date.now() - last < MAX_AGE) return;
    last = Date.now();
    loadWhy().then((a) => {
      if (!a) return;
      paintStrip();
      const x = document.getElementById('tdWhy');
      if (x) swap(x, whyCardHtml(a, { compact: true }));
    });
  });
  loadWhy().then(paintStrip);
}
