// Ad-hoc- und Pressemitteilungen der Computerfirmen (Server: src/firmpress.js, Aktionen npcPress und npcPressList).
// Eine Meldung im Ticker mit Verweis (n.fp) lässt sich aufklappen und zeigt die Mitteilung im Wortlaut; im Firmenporträt
// steht das Archiv der Firma (Abschnitt „Mitteilungen“). Vom Sprachmodell formulierte Texte tragen das Kürzel „KI“ –
// Fakten und Zahlen stammen immer aus dem Spiel, die Texte bewegen keine Kurse.
import { S, changed } from './state.js';
import { request, on } from './net.js';
import { esc } from './util.js';
import { icon } from './icons.js';
import { dayLbl } from './days.js';

const KI_TITLE = 'Von einem Sprachmodell formuliert – alle Fakten und Zahlen stammen aus dem Spiel';
const kiMark = (by) => (by === 'ki' ? ` <abbr class="pr-ki" title="${KI_TITLE}">KI</abbr>` : '');
const cache = new Map();   // Mitteilung → Volltext
const open = new Set();    // aufgeklappte Mitteilungen in der Meldungsliste
const busy = new Set();

/** Volltext einer Mitteilung als Artikel; h = Überschriftenebene */
export function npcPressDocHtml(r, { h = 'h4' } = {}) {
  if (!r) return '';
  const adhoc = r.level === 'adhoc';
  return `<article class="fp-doc${adhoc ? ' fp-adhoc' : ''}" data-k="fp-${esc(r.id)}">
    <p class="fp-kicker"><span class="fp-lvl">${esc(r.levelLabel ?? (adhoc ? 'Ad-hoc-Mitteilung' : 'Pressemitteilung'))}</span> · ${esc(r.kindLabel ?? '')}</p>
    <${h} class="fp-title">${esc(r.title)}${kiMark(r.by)}</${h}>
    <p class="fp-line">${esc(r.dateline ?? '')}${Number.isFinite(r.day) ? ` <small class="muted">(${esc(dayLbl(r.day))})</small>` : ''}</p>
    ${(r.paras ?? []).map((p) => `<p class="fp-p">${esc(p)}</p>`).join('')}
    ${r.closing ? `<p class="fp-end small muted">${esc(r.closing)}</p>` : ''}
    ${r.about ? `<p class="fp-about small"><b>Über ${esc(r.name)}:</b> ${esc(r.about)}</p>` : ''}
  </article>`;
}

/** Knopf (und aufgeklappter Text) unter einer Meldung mit Verweis auf eine Mitteilung */
export function npcPressNewsHtml(n) {
  if (!n?.fp) return '';
  const isOpen = open.has(n.fp);
  const label = n.fpLvl === 'pm' ? 'Pressemitteilung' : 'Ad-hoc-Mitteilung';
  const btn = `<button type="button" class="link-btn fp-nbtn" data-act="npcPress" data-id="${esc(n.fp)}" aria-expanded="${isOpen ? 'true' : 'false'}">${icon('megaphone', { size: 13 })}${esc(isOpen ? `${label} zuklappen` : `${label} der Firma lesen`)}</button>`;
  if (!isOpen) return btn;
  const r = cache.get(n.fp);
  return `${btn}<div class="fp-inline">${r ? npcPressDocHtml(r) : '<p class="muted small">Lade …</p>'}</div>`;
}

/** Archiv einer Firma (Firmenporträt): neueste zuerst, jede Mitteilung zum Aufklappen */
export function npcPressListHtml(list) {
  if (!list?.length) return '<p class="muted small">Diese Firma hat im Spiel noch keine Ad-hoc- oder Pressemitteilung veröffentlicht.</p>';
  for (const r of list) cache.set(r.id, r);
  return `<ul class="fp-list">${list.map((r, i) => `<li><details class="fp-det"${i === 0 ? ' open' : ''}>
    <summary><span class="fp-lvl${r.level === 'adhoc' ? ' fp-adhoc' : ''}">${esc(r.levelLabel)}</span> <time>${esc(dayLbl(r.day))}</time> <span class="fp-st">${esc(r.title)}</span>${kiMark(r.by)}</summary>
    ${npcPressDocHtml(r, { h: 'h3' })}</details></li>`).join('')}</ul>
    <p class="muted small fp-foot">Mitteilungen der Firmen selbst: Fakten und Zahlen stammen aus dem Spiel, der Ton aus der Lage der Firma und dem Stil des Vorstands. Mit „KI“ markierte Texte hat ein Sprachmodell daraus formuliert. Keine Anlageberatung.</p>`;
}

async function toggle(id) {
  if (open.has(id)) { open.delete(id); changed('news'); return; }
  open.add(id);
  changed('news');
  if (cache.has(id) || busy.has(id)) return;
  busy.add(id);
  try { const r = (await request('npcPress', { id }, { feedback: false })).release; if (r) cache.set(id, r); }
  catch { open.delete(id); }
  finally { busy.delete(id); changed('news'); }
}

export function initNpcPress() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act="npcPress"]');
    if (!a) return;
    e.preventDefault();
    toggle(a.dataset.id);
  });
  // Verweis an einer schon verteilten Meldung nachgereicht
  on('newsNpcPress', (m) => {
    let hit = false;
    for (const list of [S.news, S.company?.news]) for (const n of list ?? []) if (n.id === m.id) { n.fp = m.fp; n.fpLvl = m.lvl; hit = true; }
    if (hit) changed('news');
  });
  // Sprachmodell hat den Text nachgereicht
  on('npcPressText', (m) => {
    if (!m.release) return;
    const old = cache.get(m.id);
    cache.set(m.id, old ? { ...old, ...m.release } : m.release);
    if (open.has(m.id)) changed('news');
  });
}
