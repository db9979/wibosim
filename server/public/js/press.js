// Presse: Meldungstexte zu Firmenmeldungen (nachgereicht) und die Börsenzeitung „Die Schlussglocke“ mit Archiv –
// Abendausgabe nach Handelsschluss sowie Wochenend-, Sonntags-, Feiertags- und Morgenausgabe mit eigenen Rubriken.
// Texte vom Sprachmodell tragen ein kleines „KI“-Kürzel; ohne Modell erscheinen die aus Spieldaten gesetzten Vorlagen.
import { speechBreaks } from './uicore.js';
import { emptyArt } from './art.js';
import { S, changed, loggedIn } from './state.js';
import { request, on } from './net.js';
import { toast } from './ui.js';
import { esc, int, num, pct, dirCls, arrow, when } from './util.js';
import { logo } from './logos.js';
import { icon } from './icons.js';
import { dayLbl } from './days.js';
import { lettersSectionHtml } from './exp.js';
import { mktNewsBtn } from './mktai.js';   // Volltext zu Meldungen (Märkte: KI-Texte)
import { npcPressNewsHtml } from './npcpress.js';   // Ad-hoc- und Pressemitteilungen der Firmen im Wortlaut
import { callNewsBtn } from './npcdesk.js';   // Telefonkonferenz zu den Quartalszahlen
import { rateHtml } from './textrate.js';   // Daumen an Offline-Texten (Aufmacher, Markt, Kommentar, Firmen der Woche)
import { illHtml, articlePlan, genPlan, genOn } from './art/ill.js';   // Illustrationen der Titelseite (mit Foto vom Bildmodell, falls da)
import { frontSpecs } from './art/newsart.js';   // Bilder der Titelseite: dieselben Pläne wie am Server (imagegen.js)
import { sceneLabel } from './art/index.js';   // Bildunterschriften
import { cartoon, cartoonMotif } from './art/cartoon.js';   // Karikatur zum Kommentar
import { skelHtml } from './skel.js';   // Platzhalter beim Laden

const KI_TITLE = 'Von einem Sprachmodell formuliert – alle Fakten und Zahlen stammen aus dem Spiel';
/** Fließtext: escapen, „WIBO-10“ nicht am Bindestrich umbrechen */
const txt = (s) => esc(s).replace(/WIBO-(\d+)/g, 'WIBO\u2011$1');
export const kiTag = (by) => (by === 'ki' ? `<abbr class="pr-ki" title="${KI_TITLE}">KI</abbr>` : '');

/** Meldungstext unter einer Nachricht (nur wenn vorhanden) */
/** Längere Meldungstexte (z. B. Parlamentsdebatten) zeigen drei Zeilen und „mehr“; jeder Redner beginnt einen Absatz */
const LONG_TEXT = 280;
const openText = new Set();
const bodyId = (n) => String(n?.id ?? n?.title ?? '');
if (typeof document !== 'undefined') document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-act="newsMoreText"]');
  if (!b) return;
  const on = !openText.has(b.dataset.id), p = b.previousElementSibling;
  if (on) openText.add(b.dataset.id); else openText.delete(b.dataset.id);
  p?.classList.toggle('n-cut', !on);
  b.setAttribute('aria-expanded', String(on)); b.textContent = on ? 'weniger' : 'mehr';
});
export function newsTextHtml(n) {
  const p = n?.press;
  const fp = `${n?.fp ? `<div class="n-body fp-nb">${npcPressNewsHtml(n)}</div>` : ''}${n?.call ? `<div class="n-body nc-nb">${callNewsBtn(n)}</div>` : ''}`;
  if (!p?.text) return `${n?.mkt ? `<p class="n-body">${mktNewsBtn(n)}</p>` : ''}${fp}`;
  const long = p.text.length > LONG_TEXT, id = bodyId(n), open = openText.has(id);
  return `<p class="n-body${long ? ` n-long${open ? '' : ' n-cut'}` : ''}">${esc(speechBreaks(p.text))} ${kiTag(p.by)}${rateHtml(p)}${n.mkt ? ` ${mktNewsBtn(n)}` : ''}</p>${long ? `<button type="button" class="linkish n-more" data-act="newsMoreText" data-id="${esc(id)}" aria-expanded="${open}">${open ? 'weniger' : 'mehr'}</button>` : ''}${fp}`;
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

const mv = (x) => `<span class="${dirCls(x)}"><span aria-hidden="true">${arrow(x)}</span> ${pct(x)}</span>`;

// ---------------------------------------------------------------- Bausteine des Zeitungslayouts
/** Rubrik-Überschrift über die ganze Breite (Linie links und rechts) */
const rubrik = (t) => `<h3 class="pr-rubrik"><span>${esc(t)}</span></h3>`;
/** Bildunterschrift aus der Bildbeschreibung (ohne „Illustration:“), dazu die Quelle (Foto vom Bildmodell: „KI-Bild“) */
function caption(plan) {
  // Foto: was es zeigt (gcap vom Server, kann vom Motiv der Zeichnung abweichen), sonst die Beschreibung der Zeichnung
  const d = plan?.gimg && genOn() && plan.gcap ? plan.gcap : sceneLabel(plan).replace(/^Illustration:\s*/, '');
  const src = plan?.gimg && genOn() ? 'KI-Bild: Redaktion' : 'Illustration: Redaktion';
  return `<figcaption class="zt-cap"><span>${esc(d.charAt(0).toUpperCase() + d.slice(1))}</span> <span class="zt-cap-src">${src}</span></figcaption>`;
}
const fig = (plan, cls) => `<figure class="zt-fig">${illHtml(plan, { cls })}${caption(plan)}</figure>`;

/** Kurstabelle (Gewinner, Verlierer): Logo und Name als Knopf zur Aktie, Kurs, Veränderung */
function kursTable(title, ic, list, empty) {
  const rows = list?.length ? list.map((m) => `<tr><th scope="row"><button type="button" class="pr-mv" data-act="sym" data-sym="${esc(m.symbol)}" title="${esc(m.name)}" aria-label="${esc(m.name)} öffnen">${logo(m.symbol, { size: 20 })}<span class="pr-mv-n">${esc(m.name)}</span></button></th><td class="num">${num(m.last)}</td><td class="num">${mv(m.change)}</td></tr>`).join('')
    : `<tr><td colspan="3" class="muted small pr-kt-none">${esc(empty)}</td></tr>`;
  return `<section class="pr-kt"><h4 class="pr-sub">${icon(ic, { size: 15 })} ${esc(title)}</h4><table class="pr-tbl pr-kt-t"><thead><tr><th scope="col">Wert</th><th scope="col" class="num">Kurs €</th><th scope="col" class="num">Veränd.</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}
const moverTables = (mv2, ml = {}, empty = ['Keine Gewinner.', 'Keine Verlierer.']) => `<div class="pr-movers">${kursTable(ml.up ?? 'Gewinner', 'chart-up', mv2?.up, empty[0])}${kursTable(ml.down ?? 'Verlierer', 'chart-down', mv2?.down, empty[1])}</div>`;

/** Marktbreite als Balken mit Zahlen */
function breadthHtml(br) {
  if (!br) return '';
  const tot = Math.max(1, br.up + br.down + br.flat);
  return `<div class="pr-breadth" role="img" aria-label="${int(br.up)} Werte gestiegen, ${int(br.down)} gefallen, ${int(br.flat)} unverändert">
      <i class="up" style="flex:${br.up / tot}"></i><i class="flat" style="flex:${br.flat / tot}"></i><i class="down" style="flex:${br.down / tot}"></i></div>
    <p class="pr-breadth-l small"><span class="up">${int(br.up)} im Plus</span><span class="muted">${int(br.flat)} unverändert</span><span class="down">${int(br.down)} im Minus</span></p>`;
}

/** Infokasten mit Überschrift (Zahlen, Termine, Hintergrund) */
const infoBox = (title, body, { cls = '', ic = 'info' } = {}) => (body ? `<aside class="pr-box ${cls}" aria-label="${esc(title)}"><p class="pr-box-h">${icon(ic, { size: 14 })} ${esc(title)}</p>${body}</aside>` : '');

/** Kommentar mit Karikatur (art/cartoon.js): Motiv aus Kommentar, Zinsen, Politik und Indexlage */
function commentHtml(x) {
  const c = x.comment;
  if (!c) return '';
  const toon = cartoon({ seed: x.id, motif: cartoonMotif(x), rate: x.macro?.rate ?? S.market?.macro?.rate });
  return `<aside class="pr-comment pr-cmt" aria-label="Kommentar">
    <figure class="pr-toon">${toon.svg}<figcaption>${esc(toon.caption)}</figcaption></figure>
    <div class="pr-cmt-t"><p class="pr-kicker">Kommentar der Redaktion</p><h3 class="pr-h">${esc(c.title)}</h3><p class="pr-txt pr-drop">${txt(c.text)} ${kiTag(c.by)}${rateHtml(c)}</p>${c.autor ? `<p class="pr-by small muted">${esc(c.autor)}</p>` : ''}</div>
  </aside>`;
}

// Artikel, die schon auf der Titelseite stehen (je Zeichnen neu), erscheinen nicht noch einmal in den Spalten
let onFront = new Set();
function article(a, { cls = '', h = 'h4', drop = false } = {}) {
  if (!a || onFront.has(a)) return '';
  return `<article class="pr-art ${cls}">${a.kicker ? `<p class="pr-kicker">${esc(a.kicker)}</p>` : ''}<${h} class="pr-h">${esc(a.title)}</${h}><p class="pr-txt${drop ? ' pr-drop' : ''}">${txt(a.text)} ${kiTag(a.by)}${rateHtml(a)}</p></article>`;
}

const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
/** Kalendertag „2026-12-12“ als „Sa 12.12.26“ (im Turbo „T…“: Handelstag der Ausgabe) */
export function dateLbl(date, day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date ?? ''));
  if (!m) return dayLbl(day, { wd: true });
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return `${WD[d.getUTCDay()]} ${m[3]}.${m[2]}.${m[1].slice(2)}`;
}
/** Ausgabe zum Handelsschluss (Abend, Vorab) oder nach Kalender (Wochenende, Sonntag, Feiertag, Morgen)? */
const isDaily = (x) => !x?.kind || x.kind === 'abend' || x.kind === 'vorab';
const EDITION = { abend: 'Abendausgabe', vorab: 'Vorabausgabe', wochenende: 'Wochenendausgabe', sonntag: 'Sonntagsausgabe', feiertag: 'Feiertagsausgabe', morgen: 'Morgenausgabe', firmen: 'Firmen der Woche' };
const KIND_SHORT = { abend: 'Abend', vorab: 'Vorab', wochenende: 'Wochenende', sonntag: 'Sonntag', feiertag: 'Feiertag', morgen: 'Morgen', firmen: 'Firmen' };
export const editionLbl = (x) => x?.edition ?? EDITION[x?.kind] ?? EDITION.abend;

/** Zeitpunkt der Zahlen in der Kopfzeile: „Stand: Schluss Fr 04.12.26“ oder „Stand: Fr 04.12.26, 14:32 Uhr“ */
export function standLbl(x) {
  if (!isDaily(x)) {
    const t = Number.isFinite(x.ts) ? new Date(x.ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '';
    return `${dateLbl(x.date, x.day)}${t ? `, ${t} Uhr` : ''}`;
  }
  const d = dayLbl(x.day, { wd: true });
  if (x.close == null) return x.kind === 'abend' ? `Stand: Schluss ${d}` : d;   // ältere Ausgaben ohne Angabe
  if (x.close) return `Stand: Schluss ${d}`;
  const t = Number.isFinite(x.ts) ? new Date(x.ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '';
  return t ? `Stand: ${d}, ${t} Uhr` : `Stand: ${d}`;
}

// ---------------------------------------------------------------- Zeitungskopf
/** Glocke als Signet im Kopf (eigene Zeichnung, Federstrich) */
const BELL = `<svg class="zk-bell" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path d="M24 5v4" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M24 9c-8 0-12 6-12 14v7l-4 5h32l-4-5v-7c0-8-4-14-12-14z" fill="var(--zk-bell, #d4a23a)" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="M17 22c0-4 2-7 5-8" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2" stroke-linecap="round"/><path d="M19 39a5 5 0 0 0 10 0" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M5 18c-1 3-1 6 0 9M43 18c1 3 1 6 0 9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".55"/></svg>`;
function mastHtml(x, edition) {
  const ix = x.index ?? {};
  const ixl = x.indexLabel ?? 'WIBO-10';
  const ed = `<span class="pr-ed pr-k-${esc(x.kind ?? 'abend')}">${esc(edition)}</span>`;
  return `<header class="pr-mast zk">
      <div class="zk-ear zk-ear-l"><span class="zk-ear-k">Nr. ${int(x.nr)}</span>${ed}<span class="zk-ear-s">${x.season ? `Saison ${int(x.season)}` : ''}</span></div>
      <div class="zk-title">${BELL}<div class="pr-mast-t"><h2 class="pr-name" tabindex="-1">${esc(x.name)}</h2><p class="pr-claim">${esc(x.claim ?? paper.claim)}</p></div></div>
      <div class="zk-ear zk-ear-r"><span class="zk-ear-k">${esc(ixl)}</span><b class="num">${num(ix.value)}</b><span class="zk-ear-c">${mv(ix.change ?? 0)}</span></div>
      <p class="pr-line"><span>${esc(standLbl(x))}</span><span>Wiborg</span><span>Unabhängig und überparteilich</span><span class="pr-line-ix">${esc(ixl)} <b class="num">${num(ix.value)}</b> ${mv(ix.change ?? 0)}</span></p>
    </header>`;
}

// ---------------------------------------------------------------- Titelseite: Aufmacher mit großem Bild, Nebengeschichten mit kleinen
// Startwerte, Kategorien und Stimmung der Bilder: frontSpecs (art/newsart.js) – dieselben Pläne bestellt der Server beim
// Bildmodell (imagegen.js, Art „Zeitung“). Hat ein Artikel ein Foto (gimg) und sind „Fotos vom Bildmodell“ an, steht es
// statt der Zeichnung da (art/ill.js); lädt es nicht, die Zeichnung. Das Archiv zeigt keine Bilder.
/** Titelseite einer Ausgabe; merkt sich die Nebengeschichten (onFront), damit die Spalten sie nicht wiederholen */
function frontHtml(x) {
  onFront = new Set();
  const lead = x.lead;
  const specs = frontSpecs(x);
  const picOf = (sp) => genPlan(articlePlan(sp.a, { seed: sp.seed, category: sp.category, mood: sp.mood }), sp.a);
  const leadPic = picOf(specs[0]);   // 16 : 9 (Stufe 3), der Rahmen schneidet zu
  const secs = specs.slice(1);
  for (const sp of secs) onFront.add(sp.a);
  const sec = (sp) => {
    const a = sp.a;
    return `<article class="pr-art zt-sec">${fig(picOf(sp), 'zt-pic')}<div class="zt-sec-t">${a.kicker ? `<p class="pr-kicker">${esc(a.kicker)}</p>` : ''}<h3 class="pr-h">${esc(a.title)}</h3><p class="pr-txt">${txt(a.text)} ${kiTag(a.by)}${rateHtml(a)}</p></div></article>`;
  };
  return `<div class="zt-front${secs.length ? '' : ' zt-solo'}">
    <section class="pr-lead zt-lead" aria-label="Aufmacher">
      <div class="zt-lead-h">${lead.symbol ? `<button type="button" class="pr-lead-logo" data-act="sym" data-sym="${esc(lead.symbol)}" aria-label="${esc(lead.kicker)} öffnen">${logo(lead.symbol, { size: 48 })}</button>` : ''}
        <div><p class="pr-kicker">${esc(lead.kicker)}</p><h3 class="pr-lead-h">${esc(lead.title)}</h3></div></div>
      ${fig(leadPic, 'zt-hero')}
      <p class="pr-lead-t pr-drop">${txt(lead.text)} ${kiTag(lead.by)}${rateHtml(lead)}</p>
    </section>
    ${secs.length ? `<div class="zt-secs" aria-label="Weitere Geschichten">${secs.map(sec).join('')}</div>` : ''}
  </div>`;
}

/** Archiv: kleine Titelblätter der letzten Ausgaben */
function archiveHtml(x) {
  const list = paper.archive ?? [];
  if (!list.length) return '';
  return `<nav class="pr-archive" aria-label="Archiv der Börsenzeitung">${rubrik('Archiv')}<ul>${list.map((a) => `<li><button type="button" class="pr-arch${a.id === x.id ? ' on' : ''}" data-act="paperIssue" data-id="${esc(a.id)}"${a.id === x.id ? ' aria-current="true"' : ''}>
      <span class="pr-arch-m" aria-hidden="true">Die Schlussglocke</span>
      <span class="pr-arch-nr">Nr. ${int(a.nr)} <span class="pr-arch-k pr-k-${esc(a.kind ?? 'abend')}">${esc(KIND_SHORT[a.kind] ?? a.edition ?? 'Abend')}</span></span><span class="pr-arch-d">${esc(isDaily(a) ? dayLbl(a.day, { wd: true }) : dateLbl(a.date, a.day))}</span><span class="pr-arch-h">${esc(a.headline)}</span></button></li>`).join('')}</ul></nav>`;
}

/** Die Zeitungsseite (HTML) – für den Reiter „Zeitung“ unter Nachrichten */
export function paperHtml() {
  if (!paper) {
    if (!loading) loadPaper();
    return `<div class="pr-paper pr-loading">${skelHtml('paper', { label: 'Die Ausgabe der Schlussglocke wird geholt …' })}</div>`;
  }
  const x = paper.issue;
  if (!x) {
    return `<div class="pr-paper"><header class="pr-mast zk zk-solo"><div class="zk-title">${BELL}<div class="pr-mast-t"><h2 class="pr-name" tabindex="-1">${esc(paper.name)}</h2><p class="pr-claim">${esc(paper.claim)}</p></div></div></header>
      ${emptyArt('paper', paper.enabled ? 'Die erste Ausgabe erscheint nach dem nächsten Handelsschluss – mit Aufmacher, Marktbericht, Kurstabellen und Kommentar.' : 'Die Börsenzeitung ist zurzeit abgeschaltet.', { title: paper.enabled ? 'Noch keine Ausgabe' : 'Keine Ausgabe' })}</div>`;
  }
  const latest = paper.archive?.[0]?.id === x.id;
  const edition = editionLbl(x);
  const head = `${mastHtml(x, edition)}
    ${latest ? '' : `<p class="pr-old">${icon('archive', { size: 14 })} Ältere Ausgabe aus dem Archiv · <button type="button" class="linkish" data-act="paperIssue" data-id="">Zur neuesten Ausgabe</button></p>`}
    ${frontHtml(x)}`;
  const foot = `<footer class="pr-foot small muted">Alle Zahlen stammen aus dem Spiel und gelten nur in Wiborien – keine Anlageberatung.${x.by === 'ki' ? ' Mit „KI“ markierte Texte hat ein Sprachmodell aus diesen Daten formuliert.' : ''} Erschienen ${esc(when(x.ts))}.</footer>
    ${archiveHtml(x)}`;
  if (!isDaily(x)) return `<div class="pr-paper pr-ed-${esc(x.kind)}${x.by === 'ki' ? ' pr-has-ki' : ''}">${head}${specialBody(x)}${foot}</div>`;
  const m = x.macro;
  const numbers = [
    x.index ? `<div><dt>${esc(x.indexLabel ?? 'WIBO-10')}</dt><dd class="num">${num(x.index.value)} <small>${mv(x.index.change ?? 0)}</small></dd></div>` : '',
    x.sectors?.length === 2 ? `<div><dt>Stärkste Branche</dt><dd>${esc(x.sectors[0].name)} <small>${mv(x.sectors[0].change)}</small></dd></div><div><dt>Schwächste Branche</dt><dd>${esc(x.sectors[1].name)} <small>${mv(x.sectors[1].change)}</small></dd></div>` : '',
    m ? `<div><dt>Leitzins</dt><dd class="num">${num(m.rate)} %</dd></div><div><dt>Inflation</dt><dd class="num">${num(m.inflation, 1)} %</dd></div><div><dt>Wachstum</dt><dd class="num">${num(m.gdp, 1)} %</dd></div><div><dt>Arbeitslose</dt><dd class="num">${num(m.unemployment, 1)} %</dd></div>` : '',
  ].join('');
  const briefs = `<section class="pr-art pr-briefs"><h4 class="pr-h">Aus den Unternehmen</h4>${briefList(x.briefs, 'Keine Unternehmensmeldungen seit der letzten Ausgabe.')}</section>`;
  const flow = [briefs, article(x.politics, { cls: 'pr-pol' }), article(x.players, { cls: 'pr-players' }), article(x.events, { cls: 'pr-evt' }), article(x.pop, { cls: 'pr-pop' }), article(x.budget, { cls: 'pr-budget' })].join('');
  return `<div class="pr-paper${x.by === 'ki' ? ' pr-has-ki' : ''}">
    ${head}
    ${rubrik('Börse und Märkte')}
    <div class="pr-grid pr-g3">
      <div class="pr-col">${article(x.market, { cls: 'pr-market', drop: true })}${breadthHtml(x.breadth ?? { up: 0, down: 0, flat: 0 })}</div>
      <div class="pr-col">${moverTables(x.movers, {}, ['Keine Gewinner an diesem Tag.', 'Keine Verlierer an diesem Tag.'])}</div>
      <div class="pr-col">${infoBox('Markt in Zahlen', numbers ? `<dl class="pr-macro">${numbers}</dl>` : '', { ic: 'bars' })}</div>
    </div>
    ${rubrik('Wirtschaft und Politik')}
    <div class="pr-flow">${flow}</div>
    ${commentHtml(x)}
    ${lettersSectionHtml(x)}
    ${foot}
  </div>`;
}

/** Kurzmeldungen (Firmen mit Logo, übrige Meldungen als Text); leer: kleiner illustrierter Hinweis */
function briefList(list, empty) {
  if (!list?.length) return emptyArt('news', esc(empty), { size: 'sm' });
  return `<ul>${list.map((b) => `<li class="${b.s > 0 ? 'pos' : b.s < 0 ? 'neg' : ''}">${b.symbol
    ? `<button type="button" class="pr-brief" data-act="sym" data-sym="${esc(b.symbol)}">${logo(b.symbol, { size: 20 })}<span>${esc(b.title)}</span></button>`
    : `<span class="pr-brief pr-brief-t">${icon('news', { size: 16 })}<span>${esc(b.title)}</span></span>`}</li>`).join('')}</ul>`;
}

/** Termine (Ausblick der Wochenend-, Sonntags-, Feiertags- und Morgenausgabe) als Infokasten */
function agendaHtml(a, empty = 'Keine besonderen Termine im Kalender.') {
  if (!a) return '';
  return infoBox(a.title ?? 'Termine', a.items?.length ? `<ul class="pr-agenda">${a.items.map((i) => `<li><span class="pr-ag-w">${esc(i.when ?? '')}</span><span class="pr-ag-t">${esc(i.title)}${i.detail ? ` <small class="muted">${esc(i.detail)}</small>` : ''}</span></li>`).join('')}</ul>`
    : `<p class="muted small">${esc(empty)}</p>`, { cls: 'pr-box-agenda', ic: 'calendar' });
}

/** Kurstabelle mit Stand und Veränderung (Indizes im Wochenvergleich, Rohstoffe und WiboCoin) */
function valueTable(title, rows, col, { link = false } = {}) {
  if (!rows?.length) return '';
  return `<section class="pr-kt pr-vals"><h4 class="pr-sub">${icon('bars', { size: 15 })} ${esc(title)}</h4><table class="pr-tbl pr-kt-t"><thead><tr><th scope="col">Wert</th><th scope="col" class="num">Stand</th><th scope="col" class="num">${esc(col)}</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><th scope="row">${link && r.symbol ? `<button type="button" class="pr-mv" data-act="sym" data-sym="${esc(r.symbol)}">${logo(r.symbol, { size: 20 })}<span class="pr-mv-n">${esc(r.name)}</span></button>` : `<span class="pr-kt-n">${esc(r.name)}</span>`}</th><td class="num">${num(r.value ?? r.last)}</td><td class="num">${mv(r.change ?? 0)}</td></tr>`).join('')}
  </tbody></table></section>`;
}

/** Firmen der Woche (Server: src/firmweek.js): Geschichten s1–s6 mit Fortsetzungen, Zeugnisse, „Was wurde aus …?“ */
const TOPIC_CLS = { wende: 'pos', abstieg: 'neg' };
function firmenBody(x) {
  const stories = (x.storyKeys ?? []).map((k) => x[k]).filter(Boolean);
  const story = (st, i) => `<article class="pr-art pr-fw-story ${st.pol > 0 ? 'pos' : st.pol < 0 ? 'neg' : TOPIC_CLS[st.topic] ?? ''}">
      ${st.cont ? `<span class="pr-fw-cont">${icon('repeat', { size: 12 })} Fortsetzung von letzter Woche${st.cont.weeks > 2 ? ` · Woche ${int(st.cont.weeks)}` : ''}</span>` : ''}
      <div class="pr-fw-head"><button type="button" class="pr-fw-logo" data-act="sym" data-sym="${esc(st.symbol)}" aria-label="${esc(st.name)} öffnen">${logo(st.symbol, { size: 32 })}</button>
        <div><p class="pr-fw-topic">${esc(st.topicLabel)} · ${esc(st.name)}</p><h4 class="pr-h">${esc(st.title)}</h4></div></div>
      <p class="pr-txt${i === 0 ? ' pr-drop' : ''}">${txt(st.text)} ${kiTag(st.by)}${rateHtml(st)}</p>
      ${Number.isFinite(st.weekChange) ? `<p class="small muted">Aktie in der Woche ${mv(st.weekChange)}</p>` : ''}
    </article>`;
  const gr = x.grades;
  const gRow = (r) => `<tr><th scope="row"><button type="button" class="pr-mv" data-act="sym" data-sym="${esc(r.symbol)}">${logo(r.symbol, { size: 20 })}<span class="pr-mv-n">${esc(r.name)}</span></button></th><td class="num"><b>${int(r.grade)}</b></td><td class="small muted">${esc(r.label)}</td></tr>`;
  const gTable = (t, ic, list) => `<section class="pr-kt"><h4 class="pr-sub">${icon(ic, { size: 15 })} ${esc(t)}</h4><table class="pr-tbl pr-kt-t"><thead><tr><th scope="col">Firma</th><th scope="col" class="num">Note</th><th scope="col">Urteil</th></tr></thead><tbody>${list.map(gRow).join('')}</tbody></table></section>`;
  const grades = gr ? infoBox('Vorstandszeugnisse der Woche', `${gTable('Beste Noten', 'chart-up', gr.best)}${gr.worst.length ? gTable('Schwächste Noten', 'chart-down', gr.worst) : ''}`, { ic: 'medal' }) : '';
  const follow = x.follow?.length ? infoBox('Was wurde aus …?', `<ul class="plain small pr-fw-follow">${x.follow.map((f) => `<li><button type="button" class="linkish" data-act="sym" data-sym="${esc(f.symbol)}">${esc(f.name)}</button> <span class="muted">(letzte Woche: ${esc(f.prevTitle)})</span> – ${esc(f.text)}</li>`).join('')}</ul>`, { ic: 'repeat' }) : '';
  return `${rubrik('Geschichten aus den Unternehmen')}
    ${stories.length ? `<div class="pr-fw-grid">${stories.map(story).join('')}</div>` : emptyArt('briefcase', 'In dieser Woche gab es keine größeren Firmengeschichten – Vorstände, Prognosen und Übernahmen blieben ruhig.', { title: 'Ruhige Woche', size: 'sm' })}
    ${grades || follow ? `<div class="pr-grid">${grades ? `<div class="pr-col">${grades}</div>` : ''}${follow ? `<div class="pr-col">${follow}</div>` : ''}</div>` : ''}
    ${commentHtml(x)}`;
}

/** Inhalt der Ausgaben nach Kalender: eigene Rubriken je Art */
function specialBody(x) {
  if (x.kind === 'firmen') return firmenBody(x);
  const ml = x.moversLabel ?? {};
  const movers = (x.movers?.up?.length || x.movers?.down?.length) ? moverTables(x.movers, ml) : '';
  // Branchen: bei vielen nur die drei stärksten und die drei schwächsten (sonst eine lange Liste voller ±0,00 %)
  const secs = [...(x.sectorList ?? [])].sort((a, b) => b.change - a.change);
  const secRows = secs.length > 6 ? [...secs.slice(0, 3), ...secs.slice(-3)] : secs;
  const sectors = secRows.length > 1 ? infoBox('Branchen im Wochenvergleich', `<dl class="pr-macro pr-secs">${secRows.map((s) => `<div><dt>${esc(s.name)}</dt><dd>${mv(s.change)}</dd></div>`).join('')}</dl>`, { ic: 'bars' }) : '';
  const feature = x.feature && !onFront.has(x.feature) ? infoBox(x.feature.kicker ?? 'Hintergrund', `${x.feature.symbol ? `<button type="button" class="pr-feat-logo" data-act="sym" data-sym="${esc(x.feature.symbol)}" aria-label="Aktie öffnen">${logo(x.feature.symbol, { size: 36 })}</button>` : ''}
      <h4 class="pr-h">${esc(x.feature.title)}</h4><p class="pr-txt">${txt(x.feature.text)} ${kiTag(x.feature.by)}${rateHtml(x.feature)}</p>`, { cls: 'pr-feature', ic: 'book' }) : '';
  // leer: in der Morgenausgabe entfällt die Rubrik (die „Meldungen der Nacht“ sagen es schon), sonst ein ganzer Satz
  const briefs = x.briefs && (x.briefs.length || x.kind !== 'morgen') ? `<section class="pr-art pr-briefs"><h4 class="pr-h">${x.kind === 'morgen' ? 'Über Nacht' : 'Meldungen seit dem letzten Schluss'}</h4>${briefList(x.briefs, 'Seit dem letzten Börsenschluss gab es keine neuen Meldungen.')}</section>` : '';
  const main = [article(x.week, { cls: 'pr-market', drop: true }), article(x.review, { cls: 'pr-market', drop: true }), article(x.night, { cls: 'pr-market', drop: true }), article(x.monday, { cls: 'pr-market', drop: true })].join('');
  const tables = `${valueTable(x.indicesTitle ?? 'Indizes', x.indices, ml.col ?? 'Woche')}${movers}${valueTable('Rohstoffe und WiboCoin', x.assets, 'seit Schluss', { link: true })}`;
  const agenda = agendaHtml(x.agenda, x.kind === 'morgen' ? 'Heute stehen keine besonderen Termine an – der Blick richtet sich auf die Eröffnung.' : undefined);
  const side = `${sectors}${breadthHtml(x.kind === 'feiertag' ? x.breadth : null)}${feature}`;
  const flow = [briefs, article(x.weekend, { cls: 'pr-weekend' }), article(x.players, { cls: 'pr-players' }), article(x.events, { cls: 'pr-evt' }), article(x.politics, { cls: 'pr-pol' }), article(x.next, { cls: 'pr-next' })].join('');
  const RUB = { wochenende: 'Die Woche an der Börse', sonntag: 'Vor der neuen Woche', feiertag: 'Börse und Märkte', morgen: 'Vor der Eröffnung' };
  return `${rubrik(RUB[x.kind] ?? 'Börse und Märkte')}
    <div class="pr-grid pr-g3 pr-geq${tables.trim() && side.trim() ? '' : ' pr-g2'}">
      <div class="pr-col">${main}${agenda}</div>
      ${tables.trim() ? `<div class="pr-col">${tables}</div>` : ''}
      ${side.trim() ? `<div class="pr-col">${side}</div>` : ''}
    </div>
    ${flow.trim() ? `${rubrik(x.kind === 'morgen' ? 'Meldungen' : 'Wirtschaft und Politik')}<div class="pr-flow">${flow}</div>` : ''}
    ${commentHtml(x)}`;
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
  // Foto vom Bildmodell nachgereicht oder verworfen (imagegen.js): Bilder in Listen und Lesemodus tauschen ohne Neuladen
  on('newsImg', (m) => {
    let hit = false;
    for (const list of [S.news, S.briefing?.news, S.company?.news]) {
      for (const n of list ?? []) {
        if (n.id !== m.id) continue;
        if (m.gimg) { n.gimg = m.gimg; n.gtod = m.gtod; if (m.gcap) n.gcap = m.gcap; else delete n.gcap; } else { delete n.gimg; delete n.gtod; delete n.gcap; }
        hit = true;
      }
    }
    if (hit) changed('news');
  });
  // Foto vom Bildmodell zur Titelseite nachgereicht oder verworfen (imagegen.js, Art „Zeitung“): offene Ausgabe ohne Neuladen
  on('paperImg', (m) => {
    const x = paper?.issue;
    if (!x || x.id !== m.id || typeof m.key !== 'string') return;
    const a = m.key === 'lead' ? x.lead : x[m.key];
    if (!a || typeof a !== 'object') return;
    if (m.gimg) { a.gimg = m.gimg; a.gtod = m.gtod; if (m.gcap) a.gcap = m.gcap; else delete a.gcap; } else { delete a.gimg; delete a.gtod; delete a.gcap; }
    rerender();
  });
  // Fotos am Gerät an- oder abgeschaltet: Titelseite neu
  document.addEventListener('wibo:genphoto', () => rerender());
  on('paper', (m) => {
    if (!paper || !wantId || wantId === m.id) { if (isOpen()) loadPaper(wantId); else paper = null; }
    // Angemeldete bekommen den Hinweis je nach Einstellung vom Server (notifyprefs.js), Zuschauer wie bisher hier
    if (!m.update && !loggedIn() && document.visibilityState === 'visible' && Date.now() - lastToast > 30 * 60_000) {
      lastToast = Date.now();
      toast(`Neue Ausgabe: „${m.headline}“`, 'info', { title: m.edition && m.kind !== 'abend' && m.kind !== 'vorab' ? `Die Schlussglocke · ${m.edition}` : 'Die Schlussglocke', art: 'paper', ms: 6000 });
    }
  });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act="paperIssue"]');
    if (!a) return;
    const keyboard = e.detail === 0;   // Enter/Leertaste: danach den Fokus an den Kopf der Ausgabe (sonst landet er nach dem Neuzeichnen im Nichts)
    loadPaper(a.dataset.id || null).then(() => { if (keyboard) document.querySelector('.pr-paper .pr-name')?.focus({ preventScroll: true }); });
    a.closest('.pr-paper')?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}
