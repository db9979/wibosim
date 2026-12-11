// Heute kompakt (Server: src/steckbrief.js todayWidget, Aktion „todayWidget“): Ansicht wie ein Widget für den
// Home-Bildschirm – die nächsten drei Termine der eigenen Werte (Depot und Watchlist) und die jüngsten Firmenereignisse
// dieser Werte. Erreichbar über den Kurzbefehl „Heute kompakt“ im App-Symbol (manifest.json shortcuts, #kompakt).
// Große Schrift, wenig Bedienung; frischt sich alle paar Minuten auf, solange die Ansicht offen und sichtbar ist.
import { S, loggedIn } from './state.js';
import { request, api, isOpen } from './net.js';
import { esc, $, int, num, chg, time } from './util.js';
import { logo } from './logos.js';
import { icon } from './icons.js';
import { dayLbl } from './days.js';
import { emptyArt } from './art.js';

const REFRESH_MS = 5 * 60_000;
let data = null, at = 0, timer = null, busy = false;
const IC = { earnings: 'bars', agm: 'ballot', product: 'rocket', invday: 'target', exdiv: 'dividend' };

function whenTxt(d) {
  if (Number.isFinite(d.day)) return d.dayIn === 0 ? 'Heute' : d.dayIn === 1 ? 'Morgen' : dayLbl(d.day, { wd: true, year: false });
  if (Number.isFinite(d.ts)) { const t = new Date(d.ts); return `${['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][t.getDay()]} ${time(d.ts)}`; }
  return d.when ?? '';
}
const markHtml = (m) => `<span class="kp-mark${m === 'Depot' ? ' kp-depot' : ''}">${esc(m)}</span>`;

function html() {
  if (!loggedIn()) return `<div class="kp">${emptyArt('calendar', 'Melde dich an: Hier stehen dann die nächsten Termine deiner Werte und die jüngsten Meldungen aus Depot und Watchlist.', { title: 'Heute kompakt', size: 'sm' })}</div>`;
  if (!data) return '<div class="kp"><p class="muted">Lade …</p></div>';
  const ix = S.market?.index ?? null;
  const dates = data.dates.length ? `<ol class="kp-dates">${data.dates.map((d) => `<li><button type="button" class="kp-row" data-act="sym" data-sym="${esc(d.symbol)}">
      <span class="kp-when">${esc(whenTxt(d))}</span>${logo(d.symbol, { size: 30, name: d.name })}<span class="kp-t"><b>${esc(d.label)}</b><small>${esc(d.name)}${d.name !== d.symbol ? ` · ${esc(d.symbol)}` : ''}</small></span>${icon(IC[d.kind] ?? 'calendar', { size: 18 })}${markHtml(d.mark)}</button></li>`).join('')}</ol>`
    : `<p class="kp-empty muted">${data.held + data.watch ? 'In nächster Zeit keine Termine zu deinen Werten.' : 'Noch keine Werte im Depot oder auf der Watchlist – merke dir Aktien mit dem Stern in der Marktliste.'}</p>`;
  const evs = data.events.length ? `<ul class="kp-evs">${data.events.map((e) => `<li><button type="button" class="kp-ev" data-act="sym" data-sym="${esc(e.symbol)}">${logo(e.symbol, { size: 22, name: e.name })}<span class="kp-ev-t"><span class="kp-tag">${esc(e.tag)}</span> ${esc(e.title)}</span>${Number.isFinite(e.day) && e.day !== data.day ? `<small class="muted">${esc(dayLbl(e.day, { year: false }))}</small>` : ''}</button></li>`).join('')}</ul>`
    : '<p class="kp-empty muted">Keine neuen Ereignisse zu deinen Werten.</p>';
  return `<div class="kp">
    <header class="kp-head"><div><p class="kp-k">Heute kompakt</p><h1 class="kp-h">${esc(Number.isFinite(data.day) ? dayLbl(data.day, { wd: true }) : data.when)}</h1></div>
      ${ix && Number.isFinite(ix.value) ? `<p class="kp-ix">WIBO-10 <b class="num">${num(ix.value)}</b> ${Number.isFinite(ix.change) ? chg(ix.change) : ''}</p>` : ''}</header>
    ${!(data.held + data.watch) && !data.dates.length && !data.events.length ? `<section class="kp-sec kp-none"><p class="kp-empty">Noch keine Werte im Depot oder auf der Watchlist. Merke dir Aktien mit dem Stern in der Marktliste – dann stehen hier ihre Termine und Meldungen.</p><p><button type="button" class="btn small" data-act="view" data-view="markt">${icon('market', { size: 14 })} Zum Markt</button></p></section>` : `<section class="kp-sec" aria-labelledby="kpD"><h2 id="kpD" class="kp-sh">${icon('calendar', { size: 16 })} Nächste Termine <small class="muted">${int(data.held)} im Depot · ${int(data.watch)} auf der Watchlist</small></h2>${dates}</section>
    <section class="kp-sec" aria-labelledby="kpE"><h2 id="kpE" class="kp-sh">${icon('eye', { size: 16 })} Watchlist &amp; Depot</h2>${evs}</section>`}
    <p class="kp-foot"><button type="button" class="btn ghost small" data-act="view" data-view="termine">${icon('calendar', { size: 14 })} Alle Termine</button>
      <button type="button" class="btn ghost small" data-act="kpRefresh">${icon('refresh', { size: 14 })} Aktualisieren</button>
      <small class="muted">Stand ${esc(time(at))}</small></p>
  </div>`;
}

function paint() { const el = $('#v-kompakt'); if (el && S.view === 'kompakt') el.innerHTML = html(); }

async function load() {
  if (!loggedIn() || busy) return;
  busy = true;
  try {
    data = isOpen() ? (await request('todayWidget', {}, { feedback: false })).widget : (await api('/api/action/todayWidget', { method: 'POST', body: {}, feedback: false })).widget;
    at = Date.now();
  } catch { /* nächster Versuch beim Aufruf */ } finally { busy = false; }
  paint();
}

let wired = false;
function wire() {
  if (wired) return;
  wired = true;
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-act="kpRefresh"]')) load(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.view === 'kompakt' && Date.now() - at > 60_000) load(); });
}

export function showKompakt() {
  wire();
  paint();
  if (!data || Date.now() - at > 30_000) load();
  clearInterval(timer);
  timer = setInterval(() => { if (S.view !== 'kompakt') { clearInterval(timer); return; } if (document.visibilityState === 'visible') load(); }, REFRESH_MS);
}
