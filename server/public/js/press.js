// Presse: Meldungstexte zu Firmenmeldungen (nachgereicht) und die Börsenzeitung „Die Schlussglocke“ mit Archiv.
// Texte vom Sprachmodell tragen ein kleines „KI“-Kürzel; ohne Modell erscheinen die aus Spieldaten gesetzten Vorlagen.
import { art } from './art.js';
import { S, changed, loggedIn } from './state.js';
import { request, on } from './net.js';
import { toast } from './ui.js';
import { esc, int, num, pct, dirCls, arrow, when } from './util.js';
import { logo } from './logos.js';
import { icon } from './icons.js';
import { dayLbl } from './days.js';
import { lettersSectionHtml } from './exp.js';
import { mktNewsBtn } from './mktai.js';   // Volltext zu Meldungen (Märkte: KI-Texte)

const KI_TITLE = 'Von einem Sprachmodell formuliert – alle Fakten und Zahlen stammen aus dem Spiel';
/** Fließtext: escapen, „WIBO-10“ nicht am Bindestrich umbrechen */
const txt = (s) => esc(s).replace(/WIBO-(\d+)/g, 'WIBO\u2011$1');
export const kiTag = (by) => (by === 'ki' ? `<abbr class="pr-ki" title="${KI_TITLE}">KI</abbr>` : '');

/** Meldungstext unter einer Nachricht (nur wenn vorhanden) */
export function newsTextHtml(n) {
  const p = n?.press;
  if (!p?.text) return n?.mkt ? `<p class="n-body">${mktNewsBtn(n)}</p>` : '';
  return `<p class="n-body">${esc(p.text)} ${kiTag(p.by)}${n.mkt ? ` ${mktNewsBtn(n)}` : ''}</p>`;
}

// ================================================================ Börsenzeitung
let paper = null;          // letzte Antwort {name, claim, enabled, issue, archive}
let loading = false;
let wantId = null;         // gewählte Ausgabe aus dem Archiv (null = neueste)
let rerender = () => {};
let lastToast = 0;        // höchstens ein Hinweis auf eine neue Ausgabe je halbe Stunde (Turbo)

/** Zeitung laden (neueste oder gewählte Ausgabe) */
export async function loadPaper(id = wantId) {
  if (loading) return;
  loading = true;
  try { paper = (await request('paper', id ? { id } : {}, { feedback: false })).paper; wantId = id ?? null; }
  catch (err) { if (id) { wantId = null; loading = false; return loadPaper(null); } toast(err.message, 'err'); }
  finally { loading = false; }
  rerender();
}

const mv = (x) => `<span class="${dirCls(x)}"><span aria-hidden="true">${arrow(x)}</span> ${pct(x)}</span>`;

function moverRows(list, empty) {
  if (!list?.length) return `<li class="muted small">${esc(empty)}</li>`;
  return list.map((m) => `<li><button type="button" class="pr-mv" data-act="sym" data-sym="${esc(m.symbol)}" aria-label="${esc(m.name)} öffnen">${logo(m.symbol, { size: 22 })}<span class="pr-mv-n">${esc(m.name)}</span><span class="pr-mv-p num">${num(m.last)} €</span><span class="pr-mv-c num">${mv(m.change)}</span></button></li>`).join('');
}

function article(a, { cls = '', h = 'h3' } = {}) {
  if (!a) return '';
  return `<article class="pr-art ${cls}"><${h} class="pr-h">${esc(a.title)}</${h}><p class="pr-txt">${txt(a.text)} ${kiTag(a.by)}</p></article>`;
}

/** Zeitpunkt der Zahlen in der Kopfzeile: „Stand: Schluss Fr 04.12.26“ oder „Stand: Fr 04.12.26, 14:32 Uhr“ */
export function standLbl(x) {
  const d = dayLbl(x.day, { wd: true });
  if (x.close == null) return x.kind === 'abend' ? `Stand: Schluss ${d}` : d;   // ältere Ausgaben ohne Angabe
  if (x.close) return `Stand: Schluss ${d}`;
  const t = Number.isFinite(x.ts) ? new Date(x.ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '';
  return t ? `Stand: ${d}, ${t} Uhr` : `Stand: ${d}`;
}

/** Die Zeitungsseite (HTML) – für den Reiter „Zeitung“ unter Nachrichten */
export function paperHtml() {
  if (!paper) {
    if (!loading) loadPaper();
    return `<div class="pr-paper pr-loading" aria-busy="true"><div class="pr-mast">${art('paper', { cls: 'pr-mast-art' })}<div><p class="pr-name">Die Schlussglocke</p><p class="pr-claim">Die Ausgabe wird geholt …</p></div></div></div>`;
  }
  const x = paper.issue;
  if (!x) {
    return `<div class="pr-paper"><div class="pr-mast">${art('paper', { cls: 'pr-mast-art' })}<div><p class="pr-name">${esc(paper.name)}</p><p class="pr-claim">${esc(paper.claim)}</p></div></div>
      <p class="muted pr-off">${paper.enabled ? 'Die erste Ausgabe erscheint nach dem nächsten Handelsschluss.' : 'Die Börsenzeitung ist zurzeit abgeschaltet.'}</p></div>`;
  }
  const latest = paper.archive?.[0]?.id === x.id;
  const edition = x.kind === 'vorab' ? 'Vorabausgabe' : 'Abendausgabe';
  const lead = x.lead;
  const ix = x.index ?? {};
  const br = x.breadth ?? { up: 0, down: 0, flat: 0 };
  const tot = Math.max(1, br.up + br.down + br.flat);
  const archive = (paper.archive ?? []).map((a) => `<li><button type="button" class="pr-arch${a.id === x.id ? ' on' : ''}" data-act="paperIssue" data-id="${esc(a.id)}"${a.id === x.id ? ' aria-current="true"' : ''}>
      <span class="pr-arch-nr">Nr. ${int(a.nr)}</span><span class="pr-arch-d">${esc(dayLbl(a.day, { wd: true }))}</span><span class="pr-arch-h">${esc(a.headline)}</span></button></li>`).join('');
  return `<div class="pr-paper${x.by === 'ki' ? ' pr-has-ki' : ''}">
    <header class="pr-mast">
      ${art('paper', { cls: 'pr-mast-art' })}
      <div class="pr-mast-t"><h2 class="pr-name">${esc(x.name)}</h2><p class="pr-claim">${esc(paper.claim)}</p></div>
      <p class="pr-line"><span>Nr. ${int(x.nr)}</span><span>${edition}</span><span>${esc(standLbl(x))}</span><span class="pr-line-ix">WIBO-10 <b class="num">${num(ix.value)}</b> ${mv(ix.change ?? 0)}</span></p>
    </header>
    ${latest ? '' : `<p class="pr-old">${icon('archive', { size: 14 })} Ältere Ausgabe aus dem Archiv · <button type="button" class="linkish" data-act="paperIssue" data-id="">Zur neuesten Ausgabe</button></p>`}
    <section class="pr-lead" aria-label="Aufmacher">
      ${lead.symbol ? `<button type="button" class="pr-lead-logo" data-act="sym" data-sym="${esc(lead.symbol)}" aria-label="${esc(lead.kicker)} öffnen">${logo(lead.symbol, { size: 56 })}</button>` : ''}
      <div><p class="pr-kicker">${esc(lead.kicker)}</p><h3 class="pr-lead-h">${esc(lead.title)}</h3><p class="pr-lead-t">${txt(lead.text)} ${kiTag(lead.by)}</p></div>
    </section>
    <div class="pr-grid">
      <div class="pr-col">
        ${article(x.market, { cls: 'pr-market' })}
        <div class="pr-breadth" role="img" aria-label="${int(br.up)} Werte gestiegen, ${int(br.down)} gefallen, ${int(br.flat)} unverändert">
          <i class="up" style="flex:${br.up / tot}"></i><i class="flat" style="flex:${br.flat / tot}"></i><i class="down" style="flex:${br.down / tot}"></i></div>
        <p class="pr-breadth-l small"><span class="up">${int(br.up)} im Plus</span><span class="muted">${int(br.flat)} unverändert</span><span class="down">${int(br.down)} im Minus</span></p>
        <div class="pr-movers">
          <section><h4 class="pr-sub">${icon('chart-up', { size: 15 })} Gewinner</h4><ul>${moverRows(x.movers?.up, 'Keine Gewinner an diesem Tag.')}</ul></section>
          <section><h4 class="pr-sub">${icon('chart-down', { size: 15 })} Verlierer</h4><ul>${moverRows(x.movers?.down, 'Keine Verlierer an diesem Tag.')}</ul></section>
        </div>
        ${x.sectors?.length === 2 ? `<p class="pr-sec small">Stärkste Branche: <b>${esc(x.sectors[0].name)}</b> ${mv(x.sectors[0].change)} · Schwächste: <b>${esc(x.sectors[1].name)}</b> ${mv(x.sectors[1].change)}</p>` : ''}
      </div>
      <div class="pr-col">
        <section class="pr-art pr-briefs"><h3 class="pr-h">Aus den Unternehmen</h3>
          ${x.briefs?.length ? `<ul>${x.briefs.map((b) => `<li class="${b.s > 0 ? 'pos' : b.s < 0 ? 'neg' : ''}"><button type="button" class="pr-brief" data-act="sym" data-sym="${esc(b.symbol)}">${logo(b.symbol, { size: 20 })}<span>${esc(b.title)}</span></button></li>`).join('')}</ul>`
            : '<p class="muted small">Keine Unternehmensmeldungen seit der letzten Ausgabe.</p>'}
        </section>
        ${article(x.politics, { cls: 'pr-pol' })}
        ${x.players ? article(x.players, { cls: 'pr-players' }) : ''}
        ${x.events ? article(x.events, { cls: 'pr-evt' }) : ''}
        ${x.pop ? article(x.pop, { cls: 'pr-pop' }) : ''}
        ${x.budget ? article(x.budget, { cls: 'pr-budget' }) : ''}
        ${x.macro ? `<dl class="pr-macro"><div><dt>Leitzins</dt><dd class="num">${num(x.macro.rate)} %</dd></div><div><dt>Inflation</dt><dd class="num">${num(x.macro.inflation, 1)} %</dd></div><div><dt>Wachstum</dt><dd class="num">${num(x.macro.gdp, 1)} %</dd></div><div><dt>Arbeitslose</dt><dd class="num">${num(x.macro.unemployment, 1)} %</dd></div></dl>` : ''}
      </div>
    </div>
    ${lettersSectionHtml(x)}
    <aside class="pr-comment" aria-label="Kommentar"><p class="pr-kicker">Kommentar der Redaktion</p><h3 class="pr-h">${esc(x.comment.title)}</h3><p class="pr-txt">${txt(x.comment.text)} ${kiTag(x.comment.by)}</p></aside>
    <footer class="pr-foot small muted">Alle Zahlen stammen aus dem Spiel und gelten nur in Wiborien – keine Anlageberatung.${x.by === 'ki' ? ' Mit „KI“ markierte Texte hat ein Sprachmodell aus diesen Daten formuliert.' : ''} Erschienen ${esc(when(x.ts))}.</footer>
    ${archive ? `<nav class="pr-archive" aria-label="Archiv der Börsenzeitung"><h3 class="pr-sub">Archiv</h3><ul>${archive}</ul></nav>` : ''}
  </div>`;
}

/**
 * Einbinden: render = Funktion, die die Nachrichtenansicht neu zeichnet, wenn der Zeitungsreiter offen ist;
 * isOpen = ist der Reiter gerade sichtbar?
 */
export function initPress({ render = () => {}, isOpen = () => false } = {}) {
  rerender = () => { if (isOpen()) render(); };
  // Meldungstext nachgereicht: Nachrichtenliste und ggf. geöffnete Firma aktualisieren
  on('newsText', (m) => {
    let hit = false;
    for (const list of [S.news, S.company?.news]) for (const n of list ?? []) if (n.id === m.id) { n.press = m.press; if (m.mkt) n.mkt = m.mkt; hit = true; }
    if (hit) changed('news');
  });
  on('paper', (m) => {
    if (!paper || !wantId || wantId === m.id) { if (isOpen()) loadPaper(wantId); else paper = null; }
    // Angemeldete bekommen den Hinweis je nach Einstellung vom Server (notifyprefs.js), Zuschauer wie bisher hier
    if (!m.update && !loggedIn() && document.visibilityState === 'visible' && Date.now() - lastToast > 30 * 60_000) {
      lastToast = Date.now();
      toast(`Neue Ausgabe: „${m.headline}“`, 'info', { title: 'Die Schlussglocke', art: 'paper', ms: 6000 });
    }
  });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act="paperIssue"]');
    if (!a) return;
    loadPaper(a.dataset.id || null);
    a.closest('.pr-paper')?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}
