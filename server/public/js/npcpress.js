// Ad-hoc- und Pressemitteilungen der Computerfirmen (Server: src/firmpress.js, Aktionen npcPress und npcPressList).
// Eine Meldung im Ticker mit Verweis (n.fp) lässt sich aufklappen und zeigt die Mitteilung im Wortlaut; im Firmenporträt
// steht das Archiv der Firma (Abschnitt „Mitteilungen“). Vom Sprachmodell formulierte Texte tragen das Kürzel „KI“ –
// Fakten und Zahlen stammen immer aus dem Spiel, die Texte bewegen keine Kurse.
// Unter der Mitteilung: die Reaktion eines Analysehauses (src/analystreact.js, r.analyst) und – für Einsteiger oder nach
// Wahl unter Profil & Einstellungen – die Lesehilfe „Zwischen den Zeilen“ (src/readaid.js, r.aid; notifycore.js aidOn).
import { S, changed } from './state.js';
import { request, on } from './net.js';
import { esc, escNb } from './util.js';
import { icon } from './icons.js';
import { dayLbl } from './days.js';
import { rateHtml } from './textrate.js';
import { aidOn, normPrefs } from './notifycore.js';
import { openSettings } from './account.js';
import { illHtml, articlePlan } from './art/ill.js';   // Szenenbild über der Mitteilung (Archiv im Firmenporträt)

const KI_TITLE = 'Von einem Sprachmodell formuliert – alle Fakten und Zahlen stammen aus dem Spiel';
const kiMark = (by) => (by === 'ki' ? ` <abbr class="pr-ki" title="${KI_TITLE}">KI</abbr>` : '');
const cache = new Map();   // Mitteilung → Volltext
const open = new Set();    // aufgeklappte Mitteilungen in der Meldungsliste
const busy = new Set();

const eur = (x) => `${Number(x).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\u00a0€`;
const spct = (x) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}\u00a0%`;
const RATING_CLS = { Kaufen: 'up', Verkaufen: 'down', Halten: 'flat' };

/** Reaktion eines Analysehauses (nur Text, bewegt keine Kurse) */
export function analystHtml(a) {
  if (!a?.house) return '';
  const moved = a.rating !== a.prevRating;
  const tgt = Math.abs(a.chgPct ?? 0) >= 0.05 ? `${eur(a.prevTarget)} → ${eur(a.target)} <small class="${a.chgPct > 0 ? 'up' : 'down'}">(${spct(a.chgPct)})</small>` : `${eur(a.target)} <small class="muted">(unverändert)</small>`;
  return `<aside class="fp-ar" aria-label="Analystenreaktion">
    <p class="fp-ar-h">${icon('target', { size: 14 })}<b>Analystenreaktion</b> · ${esc(a.house)}${kiMark(a.by)}</p>
    <p class="fp-ar-k"><span class="fp-ar-r fp-ar-${RATING_CLS[a.rating] ?? 'flat'}">${esc(a.rating)}</span>${moved ? ` <small class="muted">bisher ${esc(a.prevRating)}</small>` : ''} <span class="fp-ar-t">Kursziel ${tgt}</span></p>
    <p class="fp-ar-x">${escNb(a.text ?? '')}</p>
  </aside>`;
}

/** Lesehilfe „Zwischen den Zeilen“ – nur, wenn der Spieler sie sehen will (Einsteiger oder Wahl in den Einstellungen) */
export function aidHtml(r) {
  const items = r?.aid?.items;
  if (!items?.length || !aidOn(normPrefs(S.profile?.notifyPrefs), S.profile?.level, S.simple)) return '';
  return `<aside class="fp-aid" aria-label="Zwischen den Zeilen">
    <p class="fp-aid-h">${icon('cap', { size: 14 })}<b>Zwischen den Zeilen</b> <small class="muted">Lesehilfe</small></p>
    <ul>${items.map((t) => `<li>${escNb(t)}</li>`).join('')}</ul>
    <p class="fp-aid-f small muted">Abschalten oder für alle Stufen einschalten: <button type="button" class="linkish" data-act="fpAidSettings">Profil &amp; Einstellungen</button></p>
  </aside>`;
}

// Stimmung des Bildes nach der Art der Mitteilung (wie die Polarität in src/firmpress.js, grob)
const KIND_MOOD = { kasse: -0.6, umbau_fail: -0.5, product_fail: -0.5, recall: -0.6, takeover_fail: -0.5, warning: -0.7, default: -0.8,
  umbau_ok: 0.4, product_announce: 0.4, product_ok: 0.6, takeover_done: 0.5, spinoff: 0.3 };
/** Bildplan zu einer Mitteilung: Bildbezug aus Art, Titel und Text, sonst Firmensitz der Branche */
export function npcPressPlan(r, { w = 320, h = 180 } = {}) {
  const mood = r.kind === 'rating' ? (/herab|gesenkt|abgestuft/i.test(r.title ?? '') ? -0.5 : 0.3) : KIND_MOOD[r.kind] ?? 0;
  return articlePlan({ kicker: r.kindLabel ?? '', title: r.title, text: (r.paras ?? []).slice(0, 2).join(' '), symbol: r.symbol }, { seed: `fp|${r.id}`, category: 'firmen', mood, w, h });
}

/** Volltext einer Mitteilung als Artikel; h = Überschriftenebene; pic = Szenenbild oben (nicht unter einer Meldung, die schon eines hat) */
export function npcPressDocHtml(r, { h = 'h4', pic = false } = {}) {
  if (!r) return '';
  const adhoc = r.level === 'adhoc';
  return `<article class="fp-doc${adhoc ? ' fp-adhoc' : ''}${pic ? ' fp-has-fig' : ''}" data-k="fp-${esc(r.id)}">
    ${pic ? `<figure class="fp-fig">${illHtml(npcPressPlan(r))}</figure>` : ''}
    <p class="fp-kicker"><span class="fp-lvl">${esc(r.levelLabel ?? (adhoc ? 'Ad-hoc-Mitteilung' : 'Pressemitteilung'))}</span> · ${esc(r.kindLabel ?? '')}</p>
    <${h} class="fp-title">${escNb(r.title)}${kiMark(r.by)}</${h}>
    <p class="fp-line">${esc(r.dateline ?? '')}${Number.isFinite(r.day) ? ` <small class="muted">(${esc(dayLbl(r.day))})</small>` : ''}</p>
    ${(r.paras ?? []).map((p) => `<p class="fp-p">${escNb(p)}</p>`).join('')}
    ${r.closing ? `<p class="fp-end small muted">${escNb(r.closing)}</p>` : ''}${rateHtml(r, 'paras') ? `<p class="fp-rate small">${rateHtml(r, 'paras')}</p>` : ''}
    ${r.about ? `<p class="fp-about small"><b>Über ${esc(r.name)}:</b> ${escNb(r.about)}</p>` : ''}
    ${analystHtml(r.analyst)}${aidHtml(r)}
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
    <summary><span class="fp-lvl${r.level === 'adhoc' ? ' fp-adhoc' : ''}">${esc(r.levelLabel)}</span> <time>${esc(dayLbl(r.day))}</time> <span class="fp-st">${escNb(r.title)}</span>${kiMark(r.by)}</summary>
    ${npcPressDocHtml(r, { h: 'h3', pic: true })}</details></li>`).join('')}</ul>
    <p class="muted small fp-foot">Mitteilungen der Firmen selbst: Fakten und Zahlen stammen aus dem Spiel, der Ton aus der Lage der Firma und dem Stil des Vorstands. Die Analystenreaktionen sind Einschätzungen erfundener Analysehäuser aus denselben Fakten und bewegen keine Kurse. Mit „KI“ markierte Texte hat ein Sprachmodell daraus formuliert. Keine Anlageberatung.</p>`;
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
    if (e.target.closest('[data-act="fpAidSettings"]')) { e.preventDefault(); openSettings(); return; }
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
