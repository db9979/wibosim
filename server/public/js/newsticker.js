// Laufband („Live-Ticker“): Nachrichten laufen wie im Börsenfernsehen durch, dazwischen Index und größte Bewegungen.
// Desktop: feste Leiste am unteren Rand. Handy: schmale Leiste unter dem Kopf. Anhalten beim Darüberfahren/Antippen,
// eigener Pause-Knopf, ausblendbar (merkt sich der Browser). Bei „weniger Bewegung“ wechseln die Meldungen statt zu laufen.
import { S, sub } from './state.js';
import { esc, num, chg, time } from './util.js';
import { icon } from './icons.js';
import { logo } from './logos.js';

const KEY = 'wibo.ticker';           // 'off' = ausgeblendet
const PAUSE = 'wibo.tickerPause';    // '1' = angehalten
const SPEED = 70;                    // Pixel je Sekunde
const MAX_AGE = 36 * 3600_000;       // ältere Meldungen laufen nicht mehr mit
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

let el = null;
let sig = '';
let rotTimer = null;
let rotIdx = 0;
let lastTop = null;
let pending = null;   // neuer Inhalt, wird am Ende eines Durchlaufs übernommen (kein Sprung mitten im Lesen)

const strongNews = (n) => Math.abs(n.sentiment ?? 0) >= 0.6 && (n.analysis?.strength ?? 0) >= 0.7 && !n.analysis?.followUp;

function newsItems() {
  // Alter relativ zur neuesten Meldung (im Turbo-Modus läuft die Spielzeit schneller als die Uhr)
  // echte Meldungen laufen nur als Wiborien-Fassung mit (n.wibo, wibonews.js auf dem Server) – nie mit Originalschlagzeile
  const list = (S.news ?? []).filter((n) => n?.title && (!n.real || n.wibo));
  const newest = Math.max(0, ...list.map((n) => n.ts ?? 0));
  return list.filter((n) => newest - (n.ts ?? newest) < MAX_AGE).slice(0, 24);
}

function newsHtml(n) {
  const s = n.sentiment ?? 0;
  const dir = s >= 0.2 ? 'up' : s <= -0.2 ? 'down' : 'flat';
  const strong = strongNews(n);
  const sym = n.symbol && S.tickerMap?.get(n.symbol);
  return `<span class="tk-item${strong ? ' tk-strong' : ''}" data-dir="${dir}">
    ${strong ? '<span class="tk-flag">Eilmeldung</span>' : ''}
    <span class="tk-time">${esc(time(n.ts))}</span>
    ${n.source ? `<span class="tk-src">${esc(n.source)}</span>` : ''}
    <span class="tk-dir" aria-hidden="true">${dir === 'up' ? '▲' : dir === 'down' ? '▼' : '•'}</span>
    <button type="button" class="tk-title" data-act="view" data-view="news" title="Zu den Nachrichten">${esc(n.title)}</button>
    ${sym ? `<button type="button" class="tk-sym" data-act="sym" data-sym="${esc(sym.symbol)}">${logo(sym.symbol, { size: 16 })}${esc(sym.symbol)} ${chg(sym.change)}</button>` : ''}
  </span>`;
}

function marketHtml() {
  const m = S.market;
  const parts = [];
  const idxs = Array.isArray(m?.indices) && m.indices.length ? m.indices : m?.index ? [{ name: 'WIBO-10', ...m.index }] : [];
  for (const i of idxs) if (Number.isFinite(i.value)) parts.push(`<span class="tk-idx"><b>${esc(i.name ?? i.symbol ?? 'Index')}</b> ${num(i.value, 0)} ${chg(i.change)}</span>`);
  const stocks = (S.tickers ?? []).filter((t) => (t.kind ?? 'stock') === 'stock' && Number.isFinite(t.change));
  if (stocks.length >= 4) {
    const sorted = [...stocks].sort((a, b) => b.change - a.change);
    const btn = (t) => `<button type="button" class="tk-sym" data-act="sym" data-sym="${esc(t.symbol)}">${logo(t.symbol, { size: 16 })}${esc(t.symbol)} ${chg(t.change)}</button>`;
    parts.push(`<span class="tk-movers"><span class="tk-lbl">Gewinner</span>${sorted.slice(0, 3).map(btn).join('')}</span>`);
    parts.push(`<span class="tk-movers"><span class="tk-lbl">Verlierer</span>${sorted.slice(-3).reverse().map(btn).join('')}</span>`);
  }
  return parts.length ? `<span class="tk-item tk-market">${parts.join('<span class="tk-sep" aria-hidden="true"></span>')}</span>` : '';
}

function contentHtml() {
  const news = newsItems();
  const items = news.map(newsHtml);
  const mk = marketHtml();
  // Marktlage alle paar Meldungen einstreuen
  const out = [];
  if (mk) out.push(mk);
  items.forEach((h, i) => { out.push(h); if (mk && i % 6 === 5 && i < items.length - 1) out.push(mk); });
  if (!items.length) out.push('<span class="tk-item tk-empty">Noch keine Meldungen – sobald etwas passiert, läuft es hier durch.</span>');
  return out.join('<span class="tk-sep" aria-hidden="true"></span>');
}

const paused = () => localStorage.getItem(PAUSE) === '1';

function setPauseBtn() {
  const b = el?.querySelector('[data-tk="pause"]');
  if (!b) return;
  const p = paused();
  b.innerHTML = p
    ? '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 2.5v11l9-5.5z" fill="currentColor"/></svg>'
    : '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="3.5" y="2.5" width="3" height="11" rx="1" fill="currentColor"/><rect x="9.5" y="2.5" width="3" height="11" rx="1" fill="currentColor"/></svg>';
  b.setAttribute('aria-label', p ? 'Laufband fortsetzen' : 'Laufband anhalten');
  b.title = b.getAttribute('aria-label');
  el.classList.toggle('tk-paused', p);
}

function startRotation() {
  clearInterval(rotTimer);
  const items = [...el.querySelectorAll('.tk-track > .tk-run > .tk-item')];
  rotIdx %= Math.max(1, items.length);
  items.forEach((it, i) => it.classList.toggle('tk-on', i === rotIdx));
  if (paused()) return;
  rotTimer = setInterval(() => {
    if (el.matches(':hover, :focus-within')) return;
    rotIdx += 1;
    if (pending !== null) { build(el.querySelector('.tk-track'), pending); return; }
    rotIdx %= Math.max(1, items.length);
    items.forEach((it, i) => it.classList.toggle('tk-on', i === rotIdx));
  }, 6000);
}

function render(force = false) {
  if (!el) return;
  const off = localStorage.getItem(KEY) === 'off';
  el.hidden = off;
  document.body.classList.toggle('has-ticker', !off);
  const re = $('#tickerOn');
  if (re) re.hidden = !off;
  if (off) return;
  const html = contentHtml();
  const s = `${reduce.matches}|${html}`;
  if (!force && s === sig) return;
  sig = s;
  const track = el.querySelector('.tk-track');
  // Läuft das Band schon, wird der neue Inhalt erst am Ende des Durchlaufs eingesetzt (Kurse ändern sich jeden Takt)
  if (!force && track.firstElementChild) { pending = html; return; }
  build(track, html);
}

function build(track, html) {
  pending = null;
  // Inhalt zweimal hintereinander → nahtlose Schleife
  track.innerHTML = reduce.matches ? `<div class="tk-run tk-rot">${html}</div>` : `<div class="tk-run">${html}</div><div class="tk-run" aria-hidden="true" inert>${html}</div>`;
  el.classList.toggle('tk-reduce', reduce.matches);
  if (reduce.matches) { startRotation(); return; }
  clearInterval(rotTimer);
  requestAnimationFrame(() => {
    const w = track.firstElementChild?.scrollWidth ?? 0;
    track.style.setProperty('--tk-dur', `${Math.max(20, Math.round(w / SPEED))}s`);
    track.style.setProperty('--tk-w', `${w}px`);
  });
}

const $ = (s) => document.querySelector(s);

/** neue Eilmeldung: kurz aufblinken lassen */
function flashNew() {
  const top = (S.news ?? [])[0];
  if (!top || top.id === lastTop) return;
  const first = lastTop === null;
  lastTop = top.id;
  if (first || !el || el.hidden) return;
  el.classList.remove('tk-new');
  void el.offsetWidth;
  el.classList.add('tk-new');
  el.querySelector('.tk-live small').textContent = strongNews(top) ? 'Eilmeldung' : 'Neu';
  setTimeout(() => { el.classList.remove('tk-new'); el.querySelector('.tk-live small').textContent = 'Live'; }, 5000);
}

export function initTicker() {
  el = document.getElementById('newsTicker');
  if (!el) return;
  el.innerHTML = `<div class="tk-live" aria-hidden="true"><i></i><small>Live</small></div>
    <div class="tk-viewport"><div class="tk-track" aria-live="off"></div></div>
    <div class="tk-ctl">
      <button type="button" class="tk-btn" data-tk="pause"></button>
      <button type="button" class="tk-btn" data-tk="close" aria-label="Laufband ausblenden" title="Laufband ausblenden (unter Nachrichten wieder einblenden)">${icon('close', { size: 14 })}</button>
    </div>`;
  setPauseBtn();
  el.querySelector('.tk-track').addEventListener('animationiteration', (e) => { if (pending !== null) build(e.currentTarget, pending); });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tk]');
    if (!b) return;
    if (b.dataset.tk === 'pause') { localStorage.setItem(PAUSE, paused() ? '0' : '1'); setPauseBtn(); if (reduce.matches) startRotation(); }
    else if (b.dataset.tk === 'close') { localStorage.setItem(KEY, 'off'); render(true); }
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="tickerOn"]')) { localStorage.removeItem(KEY); render(true); }
  });
  // Antippen auf dem Handy hält an (Hover gibt es dort nicht); nochmal antippen läuft weiter
  el.querySelector('.tk-viewport').addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') el.classList.toggle('tk-hold'); });
  reduce.addEventListener?.('change', () => render(true));
  // Neue Meldung: Band sofort neu aufbauen (neueste vorn); reine Kursänderungen warten auf das Ende des Durchlaufs
  let builtTop;
  sub('news', () => { flashNew(); const top = S.news?.[0]?.id; render(top !== builtTop); builtTop = top; });
  sub('market', () => render());
  render(true);
  flashNew();
}

/** Knopf zum Wiedereinblenden (z. B. in der Nachrichten-Ansicht) */
export const tickerToggleHtml = () => `<button type="button" class="btn ghost small" id="tickerOn" data-act="tickerOn" ${localStorage.getItem(KEY) === 'off' ? '' : 'hidden'}>${icon('news', { size: 14 })} Laufband einblenden</button>`;
