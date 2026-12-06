// Märkte: KI-Texte (Server: src/mktai.js) – Pressekonferenz und Protokoll der Zentralbank, Telefonkonferenzen zu
// Quartalszahlen, Analystenkommentare, Hauptversammlungen, Pressemitteilungen zu Konzernereignissen, Rohstoff- und
// Energiebericht, Bescheide der Börsenaufsicht. Jeder Text besteht aus Abschnitten (Sprecher und Text); vom Sprachmodell
// formulierte tragen das Kürzel „KI“, Zahlen und Folgen stammen immer aus den Regeln.
import { S, changed } from './state.js';
import { request, on } from './net.js';
import { openModal, toast } from './ui.js';
import { esc, num } from './util.js';
import { icon } from './icons.js';
import { dayLbl } from './days.js';
import { kiTag } from './press.js';

/** Art → [Symbol, kurze Bezeichnung] */
export const MKT_KIND = {
  cb: ['bank', 'Pressekonferenz'], minutes: ['doc', 'Protokoll'], call: ['phone', 'Telefonkonferenz'], analyst: ['target', 'Analysten'],
  agm: ['users', 'Hauptversammlung'], corp: ['handshake', 'Pressemitteilung'], commod: ['bolt', 'Rohstoffe'], bafin: ['scales', 'Aufsicht'],
};
const RCLS = { Kaufen: 'up', Halten: 'gold-t', Verkaufen: 'down' };

/** Abschnitte eines Dokuments: Sprecher als Überschrift, Fragen leicht abgesetzt */
function partsHtml(d, max = Infinity) {
  return `<ol class="mk-parts">${d.parts.slice(0, max).map((p) => {
    const q = /^Frage\b/.test(p.who);
    return `<li class="mk-part${q ? ' q' : ''}${p.fixed ? ' fixed' : ''}"><span class="mk-who">${esc(p.who)}</span><p class="mk-txt">${esc(p.text)}</p></li>`;
  }).join('')}</ol>`;
}

/** Zusatzangaben aus den Regeln (Kursziel, Ergebnis, Wochenwerte, Aktenzeichen, Hinweis zur Nacht) */
function metaHtml(d) {
  const m = d.meta ?? {};
  const out = [];
  if (d.kind === 'analyst' && m.firm) out.push(`<p class="mk-rate"><span class="${RCLS[m.from] ?? ''}">${esc(m.from)}</span> ${icon('go', { size: 14, label: 'wird zu' })} <b class="${RCLS[m.to] ?? ''}">${esc(m.to)}</b>${Number.isFinite(m.target) ? ` <span class="muted small">· Kursziel des Hauses ${num(m.target)} € (aus dem Bewertungsmodell, nicht vom Sprachmodell)</span>` : ''}</p>`);
  if (d.kind === 'commod' && m.items?.length) {
    out.push(`<ul class="mk-chips" aria-label="Veränderung der Woche">${m.items.map((x) => `<li class="${x.chg > 0 ? 'up' : x.chg < 0 ? 'down' : ''}"><span>${esc(x.name)}</span><b class="num">${x.chg > 0 ? '+' : x.chg < 0 ? '−' : '±'}${num(Math.abs(x.chg), 1)} %</b></li>`).join('')}${m.power ? `<li><span>Energieindex</span><b class="num">${num(m.power.index, 1)}</b></li>` : ''}</ul>`);
  }
  if (d.kind === 'bafin' && m.az) out.push(`<p class="mk-az small"><span class="muted">Aktenzeichen</span> <b>${esc(m.az)}</b></p>`);
  if (m.note) out.push(`<p class="mk-note small">${icon('moon', { size: 14 })}<span>${esc(m.note)}</span></p>`);
  return out.join('');
}

/** ein Dokument als Karte; compact: nur die ersten Abschnitte und „Ganzen Text lesen“ */
export function mktDocHtml(d, { compact = false, h = 'h4' } = {}) {
  if (!d) return '';
  const [ic, short] = MKT_KIND[d.kind] ?? ['doc', 'Text'];
  const more = compact && d.parts.length > 2;
  return `<article class="mk-doc mk-${esc(d.kind)}" data-k="mk-${esc(d.id)}">
    <header class="mk-head"><span class="mk-ic" aria-hidden="true">${icon(ic, { size: 18 })}</span><div><p class="mk-kicker">${esc(d.label ?? short)} · ${esc(dayLbl(d.day))}</p><${h} class="mk-title">${esc(d.title)} ${kiTag(d.by)}</${h}></div></header>
    ${metaHtml(d)}
    ${partsHtml(d, compact ? 2 : Infinity)}
    ${more ? `<button type="button" class="btn ghost small mk-more" data-act="mktDoc" data-id="${esc(d.id)}">${icon('doc', { size: 14 })}Ganzen Text lesen (${d.parts.length} Abschnitte)</button>` : ''}
  </article>`;
}

/** Liste von Dokumenten (Unternehmensansicht, Rohstoff) – bereits mitgeliefert */
export function mktListHtml(list, { title = 'Stimmen und Berichte', empty = '', compact = true } = {}) {
  if (!list?.length) return empty ? `<p class="muted small">${esc(empty)}</p>` : '';
  return `<section class="mk-list" aria-label="${esc(title)}"><h3 class="h4">${esc(title)}</h3>${list.map((d) => mktDocHtml(d, { compact })).join('')}
    <p class="muted small mk-foot">Zahlen, Kursziele und Ergebnisse stammen aus den Regeln des Spiels. Mit „KI“ markierte Texte hat ein Sprachmodell daraus formuliert – ohne Kursprognose.</p></section>`;
}

// ---------------------------------------------------------------- Nachladen je Art (Konjunktur & Zinsen, Energie, Aufsicht)
const cache = new Map();   // Schlüssel (Arten) → {docs, at, busy}
/** Dokumente bestimmter Arten aus dem Zwischenspeicher; lädt nach, wenn älter als eine Minute */
export function mktDocsBlock(kinds, opt = {}) {
  const key = kinds.join(',');
  const c = cache.get(key);
  if (!c || (Date.now() - c.at > 60_000 && !c.busy)) {
    const e = c ?? { docs: null, at: 0, busy: false };
    e.busy = true; cache.set(key, e);
    request('mktDocs', { kinds, max: opt.max ?? 4 }, { feedback: false })
      .then((r) => { e.docs = r.docs ?? []; })
      .catch(() => { e.docs = e.docs ?? []; })
      .finally(() => { e.busy = false; e.at = Date.now(); changed('mktdocs'); });
  }
  if (!c?.docs) return `<section class="mk-list" aria-busy="true"><h3 class="h4">${esc(opt.title ?? 'Berichte')}</h3><p class="muted small">Lade …</p></section>`;
  return mktListHtml(c.docs, { ...opt, empty: opt.empty ?? 'Noch keine Berichte.' });
}

/** Volltext in einem Dialog */
export async function openMktDoc(id) {
  let d = null;
  try { d = (await request('mktDoc', { id })).doc; } catch (err) { toast(err.message, 'err'); return; }
  openModal(`<div class="mk-modal">${mktDocHtml(d, { h: 'h2' })}<p class="muted small mk-foot">Zahlen, Kursziele und Ergebnisse stammen aus den Regeln des Spiels${d.by === 'ki' ? '; ein Sprachmodell hat den Text daraus formuliert' : ''}. Keine Anlageberatung.</p></div>`, { wide: true, cls: 'mk-dlg' });
}

/** Knopf unter einer Meldung, die ein Dokument hat */
export const mktNewsBtn = (n) => (n?.mkt ? `<button type="button" class="link-btn mk-nbtn" data-act="mktDoc" data-id="${esc(n.mkt)}">${icon('doc', { size: 13 })}${esc(MKT_LINK[n.mkt.split('-').pop()] ?? 'Ganzen Text lesen')}</button>` : '');
const MKT_LINK = {
  cb: 'Pressekonferenz lesen', minutes: 'Protokoll lesen', call: 'Auszug der Telefonkonferenz', agm: 'Reden und Fragen der Hauptversammlung',
  corp: 'Pressemitteilung und Einordnung', commod: 'Bericht lesen', bafin: 'Bescheid lesen', analyst: 'Kommentar lesen',
};

export function initMktAi() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act="mktDoc"]');
    if (!a) return;
    e.preventDefault();
    openMktDoc(a.dataset.id);
  });
  // Verweis an einer schon verteilten Meldung nachgereicht
  on('newsMkt', (m) => {
    let hit = false;
    for (const list of [S.news, S.company?.news]) for (const n of list ?? []) if (n.id === m.id) { n.mkt = m.mkt; hit = true; }
    if (hit) changed('news');
  });
  // neue Meldung mit Dokument: Listen beim nächsten Zeichnen neu laden
  on('news', (m) => { if (m.news?.mkt) cache.clear(); });
}
