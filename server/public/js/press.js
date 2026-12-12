// Presse: Meldungstexte zu Firmenmeldungen (nachgereicht) und die Börsenzeitung „Die Schlussglocke“ mit Archiv –
// Abendausgabe nach Handelsschluss sowie Wochenend-, Sonntags-, Feiertags- und Morgenausgabe mit eigenen Rubriken.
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
import { npcPressNewsHtml } from './npcpress.js';   // Ad-hoc- und Pressemitteilungen der Firmen im Wortlaut
import { callNewsBtn } from './npcdesk.js';   // Telefonkonferenz zu den Quartalszahlen
import { rateHtml } from './textrate.js';   // Daumen an Offline-Texten (Aufmacher, Markt, Kommentar, Firmen der Woche)
import { illHtml, articlePlan } from './art/ill.js';   // Illustrationen der Titelseite

const KI_TITLE = 'Von einem Sprachmodell formuliert – alle Fakten und Zahlen stammen aus dem Spiel';
/** Fließtext: escapen, „WIBO-10“ nicht am Bindestrich umbrechen */
const txt = (s) => esc(s).replace(/WIBO-(\d+)/g, 'WIBO\u2011$1');
export const kiTag = (by) => (by === 'ki' ? `<abbr class="pr-ki" title="${KI_TITLE}">KI</abbr>` : '');

/** Meldungstext unter einer Nachricht (nur wenn vorhanden) */
export function newsTextHtml(n) {
  const p = n?.press;
  const fp = `${n?.fp ? `<div class="n-body fp-nb">${npcPressNewsHtml(n)}</div>` : ''}${n?.call ? `<div class="n-body nc-nb">${callNewsBtn(n)}</div>` : ''}`;
  if (!p?.text) return `${n?.mkt ? `<p class="n-body">${mktNewsBtn(n)}</p>` : ''}${fp}`;
  return `<p class="n-body">${esc(p.text)} ${kiTag(p.by)}${rateHtml(p)}${n.mkt ? ` ${mktNewsBtn(n)}` : ''}</p>${fp}`;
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
  return list.map((m) => `<li><button type="button" class="pr-mv" data-act="sym" data-sym="${esc(m.symbol)}" title="${esc(m.name)}" aria-label="${esc(m.name)} öffnen">${logo(m.symbol, { size: 22 })}<span class="pr-mv-n">${esc(m.name)}</span><span class="pr-mv-p num">${num(m.last)} €</span><span class="pr-mv-c num">${mv(m.change)}</span></button></li>`).join('');
}

// Artikel, die schon auf der Titelseite stehen (je Zeichnen neu), erscheinen nicht noch einmal in den Spalten
let onFront = new Set();
function article(a, { cls = '', h = 'h3' } = {}) {
  if (!a || onFront.has(a)) return '';
  return `<article class="pr-art ${cls}"><${h} class="pr-h">${esc(a.title)}</${h}><p class="pr-txt">${txt(a.text)} ${kiTag(a.by)}${rateHtml(a)}</p></article>`;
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

// ---------------------------------------------------------------- Titelseite: Aufmacher mit großem Bild, Nebengeschichten mit kleinen
const FRONT_CAT = { politics: 'politik', events: 'krise', players: 'sport', pop: 'proteste', budget: 'politik', feature: 'firmen', weekend: 'boerse', week: 'boerse', next: 'boerse' };
const FRONT_KEYS = ['politics', 'events', 'players', 'pop', 'budget', 'feature', 'weekend'];
const clampMood = (v) => Math.max(-1, Math.min(1, Number(v) || 0));
/** Titelseite einer Ausgabe; merkt sich die Nebengeschichten (onFront), damit die Spalten sie nicht wiederholen */
function frontHtml(x) {
  onFront = new Set();
  const lead = x.lead;
  const mood = clampMood((x.index?.change ?? 0) / 1.5);
  const leadPic = articlePlan(lead, { seed: `${x.id}|lead`, category: lead.symbol ? 'firmen' : 'boerse', mood, w: 640, h: 300 });
  const secs = FRONT_KEYS.filter((k) => x[k]?.title && x[k]?.text).slice(0, 3);
  for (const k of secs) onFront.add(x[k]);
  const sec = (k) => {
    const a = x[k];
    const pic = articlePlan(a, { seed: `${x.id}|${k}`, category: FRONT_CAT[k] ?? 'generic', mood: k === 'events' || k === 'pop' ? Math.min(0, mood) : mood * 0.5 });
    return `<article class="pr-art zt-sec">${illHtml(pic, { cls: 'zt-pic' })}<div class="zt-sec-t">${a.kicker ? `<p class="pr-kicker">${esc(a.kicker)}</p>` : ''}<h3 class="pr-h">${esc(a.title)}</h3><p class="pr-txt">${txt(a.text)} ${kiTag(a.by)}${rateHtml(a)}</p></div></article>`;
  };
  return `<div class="zt-front${secs.length ? '' : ' zt-solo'}">
    <section class="pr-lead zt-lead" aria-label="Aufmacher">
      ${illHtml(leadPic, { cls: 'zt-hero' })}
      <div class="zt-lead-b">${lead.symbol ? `<button type="button" class="pr-lead-logo" data-act="sym" data-sym="${esc(lead.symbol)}" aria-label="${esc(lead.kicker)} öffnen">${logo(lead.symbol, { size: 56 })}</button>` : ''}
      <div><p class="pr-kicker">${esc(lead.kicker)}</p><h3 class="pr-lead-h">${esc(lead.title)}</h3><p class="pr-lead-t">${txt(lead.text)} ${kiTag(lead.by)}${rateHtml(lead)}</p></div></div>
    </section>
    ${secs.length ? `<div class="zt-secs" aria-label="Weitere Geschichten">${secs.map(sec).join('')}</div>` : ''}
  </div>`;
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
  const edition = editionLbl(x);
  const lead = x.lead;
  const ix = x.index ?? {};
  const br = x.breadth ?? { up: 0, down: 0, flat: 0 };
  const tot = Math.max(1, br.up + br.down + br.flat);
  const archive = (paper.archive ?? []).map((a) => `<li><button type="button" class="pr-arch${a.id === x.id ? ' on' : ''}" data-act="paperIssue" data-id="${esc(a.id)}"${a.id === x.id ? ' aria-current="true"' : ''}>
      <span class="pr-arch-nr">Nr. ${int(a.nr)} <span class="pr-arch-k pr-k-${esc(a.kind ?? 'abend')}">${esc(KIND_SHORT[a.kind] ?? a.edition ?? 'Abend')}</span></span><span class="pr-arch-d">${esc(isDaily(a) ? dayLbl(a.day, { wd: true }) : dateLbl(a.date, a.day))}</span><span class="pr-arch-h">${esc(a.headline)}</span></button></li>`).join('');
  const head = `<header class="pr-mast">
      ${art('paper', { cls: 'pr-mast-art' })}
      <div class="pr-mast-t"><h2 class="pr-name" tabindex="-1">${esc(x.name)}</h2><p class="pr-claim">${esc(x.claim ?? paper.claim)}</p></div>
      <p class="pr-line"><span>Nr. ${int(x.nr)}</span><span class="pr-ed pr-k-${esc(x.kind ?? 'abend')}">${esc(edition)}</span><span>${esc(standLbl(x))}</span><span class="pr-line-ix">${esc(x.indexLabel ?? 'WIBO-10')} <b class="num">${num(ix.value)}</b> ${mv(ix.change ?? 0)}</span></p>
    </header>
    ${latest ? '' : `<p class="pr-old">${icon('archive', { size: 14 })} Ältere Ausgabe aus dem Archiv · <button type="button" class="linkish" data-act="paperIssue" data-id="">Zur neuesten Ausgabe</button></p>`}
    ${frontHtml(x)}`;
  const foot = `<footer class="pr-foot small muted">Alle Zahlen stammen aus dem Spiel und gelten nur in Wiborien – keine Anlageberatung.${x.by === 'ki' ? ' Mit „KI“ markierte Texte hat ein Sprachmodell aus diesen Daten formuliert.' : ''} Erschienen ${esc(when(x.ts))}.</footer>
    ${archive ? `<nav class="pr-archive" aria-label="Archiv der Börsenzeitung"><h3 class="pr-sub">Archiv</h3><ul>${archive}</ul></nav>` : ''}`;
  if (!isDaily(x)) return `<div class="pr-paper pr-ed-${esc(x.kind)}${x.by === 'ki' ? ' pr-has-ki' : ''}">${head}${specialBody(x)}${foot}</div>`;
  return `<div class="pr-paper${x.by === 'ki' ? ' pr-has-ki' : ''}">
    ${head}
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
    <aside class="pr-comment" aria-label="Kommentar"><p class="pr-kicker">Kommentar der Redaktion</p><h3 class="pr-h">${esc(x.comment.title)}</h3><p class="pr-txt">${txt(x.comment.text)} ${kiTag(x.comment.by)}${rateHtml(x.comment)}</p>${x.comment.autor ? `<p class="pr-by small muted">${esc(x.comment.autor)}</p>` : ''}</aside>
    ${foot}
  </div>`;
}

/** Kurzmeldungen (Firmen mit Logo, übrige Meldungen als Text) */
function briefList(list, empty) {
  if (!list?.length) return `<p class="muted small">${esc(empty)}</p>`;
  return `<ul>${list.map((b) => `<li class="${b.s > 0 ? 'pos' : b.s < 0 ? 'neg' : ''}">${b.symbol
    ? `<button type="button" class="pr-brief" data-act="sym" data-sym="${esc(b.symbol)}">${logo(b.symbol, { size: 20 })}<span>${esc(b.title)}</span></button>`
    : `<span class="pr-brief pr-brief-t">${icon('news', { size: 16 })}<span>${esc(b.title)}</span></span>`}</li>`).join('')}</ul>`;
}

/** Termine (Ausblick der Wochenend-, Sonntags-, Feiertags- und Morgenausgabe) */
function agendaHtml(a, empty = 'Keine besonderen Termine im Kalender.') {
  if (!a) return '';
  return `<section class="pr-art pr-agenda"><h3 class="pr-h">${esc(a.title ?? 'Termine')}</h3>
    ${a.items?.length ? `<ul>${a.items.map((i) => `<li><span class="pr-ag-w">${esc(i.when ?? '')}</span><span class="pr-ag-t">${esc(i.title)}${i.detail ? ` <small class="muted">${esc(i.detail)}</small>` : ''}</span></li>`).join('')}</ul>`
      : `<p class="muted small">${esc(empty)}</p>`}</section>`;
}

/** Tabelle mit Stand und Veränderung (Indizes im Wochenvergleich, Rohstoffe und WiboCoin) */
function valueTable(title, rows, col, { link = false } = {}) {
  if (!rows?.length) return '';
  return `<section class="pr-art pr-vals"><h3 class="pr-h">${esc(title)}</h3><table class="pr-tbl"><thead><tr><th scope="col">Wert</th><th scope="col" class="num">Stand</th><th scope="col" class="num">${esc(col)}</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><th scope="row">${link && r.symbol ? `<button type="button" class="linkish" data-act="sym" data-sym="${esc(r.symbol)}">${esc(r.name)}</button>` : esc(r.name)}</th><td class="num">${num(r.value ?? r.last)}</td><td class="num">${mv(r.change ?? 0)}</td></tr>`).join('')}
  </tbody></table></section>`;
}

/** Firmen der Woche (Server: src/firmweek.js): Geschichten s1–s6 mit Fortsetzungen, Zeugnisse, „Was wurde aus …?“ */
const TOPIC_CLS = { wende: 'pos', abstieg: 'neg' };
function firmenBody(x) {
  const stories = (x.storyKeys ?? []).map((k) => x[k]).filter(Boolean);
  const story = (st) => `<article class="pr-art pr-fw-story ${st.pol > 0 ? 'pos' : st.pol < 0 ? 'neg' : TOPIC_CLS[st.topic] ?? ''}">
      ${st.cont ? `<span class="pr-fw-cont">${icon('repeat', { size: 12 })} Fortsetzung von letzter Woche${st.cont.weeks > 2 ? ` · Woche ${int(st.cont.weeks)}` : ''}</span>` : ''}
      <div class="pr-fw-head"><button type="button" class="pr-fw-logo" data-act="sym" data-sym="${esc(st.symbol)}" aria-label="${esc(st.name)} öffnen">${logo(st.symbol, { size: 32 })}</button>
        <div><p class="pr-fw-topic">${esc(st.topicLabel)} · ${esc(st.name)}</p><h3 class="pr-h">${esc(st.title)}</h3></div></div>
      <p class="pr-txt">${txt(st.text)} ${kiTag(st.by)}${rateHtml(st)}</p>
      ${Number.isFinite(st.weekChange) ? `<p class="small muted">Aktie in der Woche ${mv(st.weekChange)}</p>` : ''}
    </article>`;
  const gr = x.grades;
  const gRow = (r) => `<li><button type="button" class="linkish" data-act="sym" data-sym="${esc(r.symbol)}">${esc(r.name)}</button><span><b>Note ${int(r.grade)}</b> <small class="muted">${esc(r.label)}</small></span></li>`;
  const grades = gr ? `<section class="pr-art"><h3 class="pr-h">Vorstandszeugnisse der Woche</h3><div class="pr-fw-grades"><div><h4 class="pr-sub">Beste Noten</h4><ul>${gr.best.map(gRow).join('')}</ul></div>${gr.worst.length ? `<div><h4 class="pr-sub">Schwächste Noten</h4><ul>${gr.worst.map(gRow).join('')}</ul></div>` : ''}</div></section>` : '';
  const follow = x.follow?.length ? `<section class="pr-art pr-fw-follow"><h3 class="pr-h">Was wurde aus …?</h3><ul class="plain small">${x.follow.map((f) => `<li><button type="button" class="linkish" data-act="sym" data-sym="${esc(f.symbol)}">${esc(f.name)}</button> <span class="muted">(letzte Woche: ${esc(f.prevTitle)})</span> – ${esc(f.text)}</li>`).join('')}</ul></section>` : '';
  return `${stories.length ? `<div class="pr-fw-grid">${stories.map(story).join('')}</div>` : '<p class="muted pr-off">Keine Firmengeschichten in dieser Woche.</p>'}
    ${grades && follow ? `<div class="pr-grid"><div class="pr-col">${grades}</div><div class="pr-col">${follow}</div></div>` : grades || follow}
    ${x.comment ? `<aside class="pr-comment" aria-label="Kommentar"><p class="pr-kicker">Kommentar der Redaktion</p><h3 class="pr-h">${esc(x.comment.title)}</h3><p class="pr-txt">${txt(x.comment.text)} ${kiTag(x.comment.by)}${rateHtml(x.comment)}</p>${x.comment.autor ? `<p class="pr-by small muted">${esc(x.comment.autor)}</p>` : ''}</aside>` : ''}`;
}

/** Inhalt der Ausgaben nach Kalender: eigene Rubriken je Art */
function specialBody(x) {
  if (x.kind === 'firmen') return firmenBody(x);
  const ml = x.moversLabel ?? {};
  const movers = (x.movers?.up?.length || x.movers?.down?.length) ? `<div class="pr-movers">
      <section><h4 class="pr-sub">${icon('chart-up', { size: 15 })} ${esc(ml.up ?? 'Gewinner')}</h4><ul>${moverRows(x.movers?.up, 'Keine Gewinner.')}</ul></section>
      <section><h4 class="pr-sub">${icon('chart-down', { size: 15 })} ${esc(ml.down ?? 'Verlierer')}</h4><ul>${moverRows(x.movers?.down, 'Keine Verlierer.')}</ul></section>
    </div>` : '';
  // Branchen: bei vielen nur die drei stärksten und die drei schwächsten (sonst eine lange Zeile voller ±0,00 %)
  const secs = [...(x.sectorList ?? [])].sort((a, b) => b.change - a.change);
  const secItem = (s) => `<span class="pr-sec-i"><b>${esc(s.name)}</b> ${mv(s.change)}</span>`;
  const sectors = secs.length > 6
    ? `<p class="pr-sec small">Branchen im Wochenvergleich – vorn: ${secs.slice(0, 3).map(secItem).join(' · ')}; hinten: ${secs.slice(-3).reverse().map(secItem).join(' · ')}</p>`
    : secs.length > 1 ? `<p class="pr-sec small">Branchen im Wochenvergleich: ${secs.map(secItem).join(' · ')}</p>` : '';
  // Termine: in der Sonntags- und Morgenausgabe in die rechte Spalte (sonst ist die linke doppelt so lang)
  const agendaRight = x.kind === 'sonntag' || x.kind === 'morgen';
  const feature = x.feature && !onFront.has(x.feature) ? `<article class="pr-art pr-feature">${x.feature.symbol ? `<button type="button" class="pr-feat-logo" data-act="sym" data-sym="${esc(x.feature.symbol)}" aria-label="Aktie öffnen">${logo(x.feature.symbol, { size: 36 })}</button>` : ''}
      <p class="pr-kicker">${esc(x.feature.kicker ?? 'Hintergrund')}</p><h3 class="pr-h">${esc(x.feature.title)}</h3><p class="pr-txt">${txt(x.feature.text)} ${kiTag(x.feature.by)}${rateHtml(x.feature)}</p></article>` : '';
  // leer: in der Morgenausgabe entfällt die Rubrik (die „Meldungen der Nacht“ sagen es schon), sonst ein ganzer Satz
  const briefs = x.briefs && (x.briefs.length || x.kind !== 'morgen') ? `<section class="pr-art pr-briefs"><h3 class="pr-h">${x.kind === 'morgen' ? 'Über Nacht' : 'Meldungen seit dem letzten Schluss'}</h3>${briefList(x.briefs, 'Seit dem letzten Börsenschluss gab es keine neuen Meldungen.')}</section>` : '';
  return `<div class="pr-grid">
      <div class="pr-col">
        ${article(x.week, { cls: 'pr-market' })}${article(x.review, { cls: 'pr-market' })}${article(x.night, { cls: 'pr-market' })}${article(x.monday, { cls: 'pr-market' })}
        ${valueTable(x.indicesTitle ?? 'Indizes', x.indices, ml.col ?? 'Woche')}
        ${movers}${sectors}
        ${valueTable('Rohstoffe und WiboCoin', x.assets, 'seit Schluss', { link: true })}
        ${agendaRight ? '' : agendaHtml(x.agenda)}
      </div>
      <div class="pr-col">
        ${briefs}
        ${article(x.weekend, { cls: 'pr-weekend' })}
        ${article(x.players, { cls: 'pr-players' })}${article(x.events, { cls: 'pr-evt' })}${article(x.politics, { cls: 'pr-pol' })}
        ${feature}${article(x.next, { cls: 'pr-next' })}
        ${agendaRight ? agendaHtml(x.agenda, x.kind === 'morgen' ? 'Heute stehen keine besonderen Termine an – der Blick richtet sich auf die Eröffnung.' : undefined) : ''}
      </div>
    </div>
    ${x.comment ? `<aside class="pr-comment" aria-label="Kommentar"><p class="pr-kicker">Kommentar der Redaktion</p><h3 class="pr-h">${esc(x.comment.title)}</h3><p class="pr-txt">${txt(x.comment.text)} ${kiTag(x.comment.by)}${rateHtml(x.comment)}</p>${x.comment.autor ? `<p class="pr-by small muted">${esc(x.comment.autor)}</p>` : ''}</aside>` : ''}`;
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
