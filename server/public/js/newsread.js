// Lesemodus einer Meldung: großes Titelbild (Illustration), Rubrik, Quelle und Zeit, Überschrift, Meldungstext und
// betroffene Werte. Geöffnet über das Vorschaubild in der Nachrichtenliste, in „Mein Tag“ und im Morgenbriefing.
import { S } from './state.js';
import { openModal } from './ui.js';
import { esc, int, when, safeUrl, dirCls, arrow } from './util.js';
import { newsCat, NEWS_CATS } from './newscat.js';
import { icon } from './icons.js';
import { logo } from './logos.js';
import { newsTextHtml } from './press.js';
import { illHtml, newsPlan, resized } from './art/ill.js';
import { on } from './net.js';

/** Meldung nach Kennung in allen bekannten Listen suchen */
function findNews(id) {
  for (const list of [S.news, S.briefing?.news, S.company?.news]) for (const n of list ?? []) if (String(n.id) === id) return n;
  return null;
}

export function openNewsRead(n) {
  const ck = newsCat(n), cat = NEWS_CATS[ck];
  const s = n.sentiment ?? 0;
  const url = safeUrl(n.url);
  const pic = resized(newsPlan(n), 640, 300);
  const aff = [...new Set([n.symbol, ...(n.affected ?? [])].filter(Boolean))];
  const html = `<article class="ill-read">
    <figure class="ill-hero">${illHtml(pic, { eager: true })}</figure>
    <p class="ill-rd-meta"><span class="n-catl nc-${ck}">${icon(cat.icon, { size: 13 })}${esc(cat.label)}</span><span>${esc(n.source ?? '')}</span>${n.ts ? `<span>${esc(when(n.ts))}</span>` : ''}${Math.abs(s) >= 0.2 ? `<span class="${dirCls(s)}">${arrow(s)} Stimmung ${s > 0 ? 'positiv' : 'negativ'}</span>` : ''}</p>
    <h2 class="ill-rd-h">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a>` : esc(n.title)}</h2>
    ${newsTextHtml(n)}
    ${aff.length ? `<div class="n-aff ill-rd-aff" aria-label="Betroffene Werte">${aff.slice(0, 8).map((x) => `<button type="button" class="n-affb" data-act="sym" data-sym="${esc(x)}">${logo(x, { size: 16 })}${esc(x)}</button>`).join('')}${aff.length > 8 ? `<span class="muted small">+${int(aff.length - 8)}</span>` : ''}</div>` : ''}
  </article>`;
  const m = openModal(html, { wide: true, cls: 'ill-modal' });
  m.el.querySelector('.ill-read')?.setAttribute('data-nid', String(n.id ?? ''));
  m.el.addEventListener('click', (e) => { if (e.target.closest('[data-act="sym"]')) m.close(); });
  return m;
}

export function initNewsRead() {
  // Foto vom Bildmodell nachgereicht oder verworfen: Titelbild im offenen Lesemodus tauschen (press.js aktualisiert die Listen)
  on('newsImg', (m) => {
    const art = document.querySelector(`.ill-read[data-nid="${CSS.escape(String(m.id ?? ''))}"]`);
    const n = findNews(String(m.id ?? ''));
    const fig = art?.querySelector('.ill-hero');
    if (!fig || !n) return;
    const view = { ...n, gimg: m.gimg ?? undefined, gtod: m.gtod ?? undefined, gcap: m.gcap ?? undefined };
    fig.innerHTML = illHtml(resized(newsPlan(view), 640, 300), { eager: true });
  });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act="newsRead"]');
    if (!a) return;
    const n = findNews(a.dataset.id ?? '');
    if (n) { e.preventDefault(); openNewsRead(n); }
  });
}
