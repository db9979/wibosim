// Termine & Morgenbriefing, Nachrichten, Ereignisse, Konjunktur und Börsenaufsicht.
import { S, sub, loggedIn } from './state.js';
import { request } from './net.js';
import { toast, gl } from './ui.js';
import { newsList } from './trade.js';
import { esc, $, int, num, eur, pct, chg, frac, dirCls, arrow, countdown, now, when, wdDate, time, ago, patch, player } from './util.js';

const KIND = {
  earnings: ['📊', 'Quartalszahlen'], exdiv: ['💶', 'Ex-Dividende'], macro: ['📈', 'Konjunktur'], cb: ['🏦', 'Zentralbank'],
  bill: ['🏛️', 'Parlament'], law: ['📜', 'Gesetz'], auction: ['🔔', 'Auktion'], season: ['🏁', 'Saison'],
};
let newsTab = 'news';

function calendarHtml(cal) {
  if (!cal) return '<p class="muted">Lade Kalender …</p>';
  const groups = new Map();
  for (const it of cal.items) {
    const k = new Date(it.ts).toDateString();
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  const today = new Date(now()).toDateString();
  return [...groups.entries()].map(([k, items]) => `<h3 class="h4">${k === today ? 'Heute' : esc(wdDate(items[0].ts))}</h3>
    <ul class="cal">${items.map((i) => `<li class="k-${esc(i.kind)} ${i.ts < now() ? 'past' : ''}"><span class="ic" aria-hidden="true">${KIND[i.kind]?.[0] ?? '•'}</span>
      <time datetime="${new Date(i.ts).toISOString()}">${time(i.ts)}</time>
      <div><b>${i.symbol ? `<button type="button" class="linkish" data-act="sym" data-sym="${esc(i.symbol)}">${esc(i.title)}</button>` : esc(i.title)}</b>
      <small class="muted block">${esc(KIND[i.kind]?.[1] ?? i.kind)}${i.detail ? ` · ${esc(i.detail)}` : ''}${Number.isFinite(i.dayIn) && i.dayIn > 0 ? ` · in ${int(i.dayIn)} Handelstag(en)` : ''}${i.ts > now() ? ` · in ${countdown(i.ts - now())}` : ''}</small></div></li>`).join('')}</ul>`).join('') || '<p class="muted">Keine Termine.</p>';
}

function macroHtml(m) {
  if (!m) return '';
  const probs = Object.entries(m.cb?.probs ?? {}).map(([k, v]) => [Number(k), v]).sort((a, b) => a[0] - b[0]);
  const ld = m.lastDecision;
  return `<dl class="kv">
    <dt>Leitzins</dt><dd>${num(m.rate, 2)} %</dd>
    <dt>Inflation</dt><dd>${num(m.inflation, 1)} % <span class="muted small">(Ziel ${num(m.targets?.inflation, 1)} %)</span></dd>
    <dt>BIP-Wachstum</dt><dd>${num(m.gdp, 1)} %</dd>
    <dt>Arbeitslosigkeit</dt><dd>${num(m.unemployment, 1)} %</dd>
    <dt>Marktstimmung</dt><dd class="${dirCls(m.sentiment)}">${arrow(m.sentiment)} ${num(m.sentiment * 100, 0)}</dd>
    ${m.releasedAt ? `<dt>Letzte Daten</dt><dd>${when(m.releasedAt)}</dd>` : ''}
    ${ld ? `<dt>Letzter Zinsentscheid</dt><dd>${ld.decision > 0 ? '+' : ''}${num(ld.decision * 100, 0)} Bp. → ${num(ld.rate, 2)} %</dd>` : ''}
  </dl>
  ${probs.length ? `<h3 class="h4">Zentralbank – Markterwartung ${m.cbAt ? `(Sitzung ${when(m.cbAt)})` : ''}</h3>
    <div class="probs">${probs.map(([k, v]) => `<div class="prob"><span>${k > 0 ? '+' : ''}${num(k * 100, 0)} Bp.</span><div class="meter"><div style="width:${(v * 100).toFixed(0)}%"></div></div><b class="num">${frac(v, 0)}</b></div>`).join('')}</div>` : ''}`;
}

function briefingHtml(b) {
  if (!b) return '<p class="muted">Lade Briefing …</p>';
  const pa = b.parliament;
  return `<p class="lead">${esc(b.phaseText)} · WIBO-10 <b class="num">${num(b.index?.value, 0)}</b> ${chg(b.index?.change ?? 0)}${b.reportingSeason ? ' · <span class="badge-s earn">Berichtssaison</span>' : ''}</p>
    ${b.holdings?.length ? `<h3 class="h4">Deine Positionen</h3><table><thead><tr><th>Wert</th><th class="num">Stück</th><th class="num">Kurs</th><th class="num">Vortag</th><th class="num">Indikativ</th><th class="num">Änd.</th></tr></thead><tbody>
      ${b.holdings.map((h) => `<tr><td><button type="button" class="linkish" data-act="sym" data-sym="${esc(h.symbol)}">${esc(h.symbol)}</button></td><td class="num">${int(h.qty)}</td><td class="num">${num(h.last)}</td><td class="num">${num(h.prevClose)}</td><td class="num">${h.indicative ? num(h.indicative) : '–'}</td><td class="num">${chg(h.indicative ? (h.indicative / h.prevClose - 1) * 100 : h.change)}</td></tr>`).join('')}</tbody></table>`
      : (loggedIn() ? '<p class="muted">Keine offenen Positionen.</p>' : '')}
    <h3 class="h4">Heute wichtig</h3>
    ${b.today?.length ? `<ul class="plain">${b.today.map((i) => `<li>${KIND[i.kind]?.[0] ?? '•'} ${time(i.ts)} – ${esc(i.title)}${i.detail ? ` <span class="muted">(${esc(i.detail)})</span>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Keine Termine heute.</p>'}
    ${pa ? `<h3 class="h4">Parlament</h3><p>${esc(pa.bill.title)} – Markt erwartet <b>${frac(pa.probability, 0)}</b> Annahme, Abstimmung endet ${when(pa.endsAt)}. <button type="button" class="linkish" data-act="view" data-view="parlament">Zur Abstimmung</button></p>` : ''}
    <h3 class="h4">Was seit Handelsschluss passiert ist</h3>${newsList(b.news, 'Keine neuen Meldungen seit dem letzten Handelsschluss.')}`;
}

async function loadTermine() {
  try {
    const [c, b] = await Promise.all([request('calendar'), request('briefing')]);
    S.calendar = c.calendar; S.briefing = b.briefing;
  } catch (e) { toast(e.message, 'err'); }
  renderTermine();
}

function renderTermine() {
  patch($('#v-termine'), `<div class="grid2 page">
    <div class="card"><h2 class="card-h">Morgenbriefing <button type="button" class="btn ghost small" data-act="reloadTermine">Aktualisieren</button></h2><div class="body">${briefingHtml(S.briefing)}</div></div>
    <div class="card"><h2 class="card-h">Ereigniskalender ${S.calendar?.reportingSeason ? '<span class="badge-s earn">Berichtssaison</span>' : ''}</h2><div class="body">${calendarHtml(S.calendar)}</div></div>
  </div>`);
}

function eventsHtml() {
  const ICON = { market: '🔔', policy: '🏛️', battle: '⚔️', achievement: '🏅', regulator: '⚖️', player: '👋', season: '🏁', admin: '🛠️' };
  return S.events.length ? `<ul class="events">${S.events.slice(0, 80).map((e) => `<li><span class="ic" aria-hidden="true">${ICON[e.kind] ?? '•'}</span><span class="muted">${time(e.ts)}</span> ${esc(e.text)}</li>`).join('')}</ul>` : '<p class="muted">Noch keine Ereignisse.</p>';
}

function casesHtml() {
  if (!S.cases) return '<p class="muted">Lade …</p>';
  return S.cases.length ? `<table><thead><tr><th>Zeit</th><th>Spieler</th><th>Verstoß</th><th>Details</th><th class="num">Bußgeld</th></tr></thead><tbody>
    ${S.cases.map((c) => `<tr><td>${when(c.ts)}</td><td>${player(c.name)}</td><td>${esc(c.text)}</td><td>${esc(c.detail)}</td><td class="num">${c.fine ? eur(c.fine) : 'Verwarnung'}</td></tr>`).join('')}</tbody></table>`
    : '<p class="muted">Keine Verfahren – alle halten sich an die Regeln.</p>';
}

function renderNews() {
  const tabs = { news: 'Nachrichten', events: 'Ereignisse', macro: 'Konjunktur', cases: 'Börsenaufsicht (WiBaFin)' };
  let body = '';
  if (newsTab === 'news') body = newsList(S.news, 'Noch keine Nachrichten.');
  else if (newsTab === 'events') body = eventsHtml();
  else if (newsTab === 'macro') body = macroHtml(S.market?.macro);
  else body = casesHtml();
  patch($('#v-news'), `<div class="page"><div class="card">
    <div class="tabs" role="tablist" aria-label="Nachrichten">${Object.entries(tabs).map(([k, v]) => `<button type="button" role="tab" data-act="newsTab" data-tab="${k}" data-k="nt-${k}" aria-selected="${k === newsTab}">${esc(v)}</button>`).join('')}</div>
    <div class="body" role="tabpanel">${body}</div></div></div>`);
}

export function initInfo() {
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'reloadTermine') loadTermine();
    else if (a.dataset.act === 'newsTab') {
      newsTab = a.dataset.tab;
      if (newsTab === 'cases') { try { S.cases = (await request('regulator')).cases; } catch (err) { toast(err.message, 'err'); } }
      renderNews();
    }
  });
  sub('news events', () => { if (S.view === 'news' && newsTab !== 'macro') renderNews(); });
  sub('market', () => { if (S.view === 'news' && newsTab === 'macro') renderNews(); });
}
export const showTermine = () => { renderTermine(); loadTermine(); };
export const showNews = renderNews;
export { macroHtml };
