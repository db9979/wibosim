// Firmenporträt: eigene, ausführliche Seite je Unternehmen (Server: src/portrait.js, Aktion „portrait“).
// Aufruf über den Knopf „Firmenporträt“ (Kopf des Werts, Reiter „Unternehmen“, Hinweis zu eingestellten Werten) oder die
// teilbare Adresse /firma/NVLT bzw. #firma/NVLT. Die Seite liegt als Ebene über der App, hat einen eigenen Eintrag im
// Browserverlauf („Zurück“ schließt sie) und ist zum Drucken gestaltet: „Drucken / als PDF“ ruft window.print() –
// das Druck-CSS (style.css, Block „Firmenporträt“) blendet alles andere aus, bricht zwischen den Abschnitten um und
// setzt eine Kopfzeile mit Firma und Datum sowie die Quelle in die Fußzeile.
import { api } from './net.js';
import { S } from './state.js';
import { esc, num, epsEur, int, eur, pct, compact, frac, dirCls, dateY, plural } from './util.js';
import { toast, closeAllModals } from './ui.js';
import { logo, logoBig, noteMark } from './logos.js';
import { icon } from './icons.js';
import { art } from './art.js';
import { dayLbl, datedDays } from './days.js';
import { chronicleHtml } from './chronicle.js';
import { stratHtml } from './npcstrat.js';   // NPC-Firma: Strategie, Vorstand, Lebenszyklus
import { guideHtml } from './npcguide.js';   // NPC-Firma: Jahresprognose, Glaubwürdigkeit, Investorentag
import { SOURCE, HASH_RE, portraitSym, portraitUrl, barsSvg, lineSvg, norm } from './portraitcore.js';
import { storySectionHtml, storyShortHtml } from './story.js';
import { firmDepthSecHtml } from './firmdepth.js';   // Spielerfirma: Produkte, Marktanteil, Meilensteine
import { npcPressListHtml } from './npcpress.js';   // Ad-hoc- und Pressemitteilungen der Firma
import { factsTopHtml } from './steckbrief.js';   // Firmen-Steckbrief oben im Porträt
import { deskSecHtml } from './npcdesk.js';   // Telefonkonferenz, Directors' Dealings, Leerverkäufer-Studien
import { hqFigHtml } from './karte.js';   // Firmensitz als Bild mit Lageplan
import { chartEvents, EVENT_KINDS } from './chartevents.js';   // Ereignismarker im Kursverlauf
import { illHtml, newsPlans } from './art/ill.js';   // Vorschaubilder der wichtigsten Meldungen (wie in der Nachrichtenliste)
import { openNewsRead } from './newsread.js';   // Lesemodus mit großem Bild

export { portraitSym, portraitUrl, portraitBtn } from './portraitcore.js';

let cur = null;          // {sym, data, pushed, polls, timer}
let el = null;
let lastFocus = null;
let baseTitle = null;
let later = [];          // Hinweise/Einführung, die erst nach dem Schließen erscheinen (Direktaufruf /firma/SYM)

/**
 * fn sofort ausführen – oder, solange ein Firmenporträt offen ist, erst nach dessen Schließen. So legen sich Begrüßung,
 * Einführung und Willkommenshinweis beim Direktaufruf einer Porträt-Adresse nicht über die Seite.
 */
export function afterPortrait(fn) {
  if (!cur) { fn(); return; }
  later.push(fn);
}

// ================================================================ Öffnen / Schließen / Verlauf
export async function openPortrait(sym, { push = true } = {}) {
  sym = String(sym ?? '').toUpperCase().slice(0, 16);
  if (!sym) return;
  closeAllModals();
  if (!el) {
    el = document.createElement('div');
    el.id = 'prtPage';
    el.className = 'prt-page';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.tabIndex = -1;
    document.body.append(el);
  }
  if (!cur) { lastFocus = document.activeElement; baseTitle = document.title; }
  if (cur?.timer) clearTimeout(cur.timer);
  const pushed = cur?.pushed ?? false;
  cur = { sym, data: null, pushed, polls: 0, timer: null };
  el.setAttribute('aria-label', `Firmenporträt ${sym}`);
  el.hidden = false;
  document.body.classList.add('prt-open');
  el.innerHTML = `${barHtml(sym)}<div class="prt-doc"><p class="muted prt-loading">Firmenporträt ${esc(sym)} wird geladen …</p></div>`;
  el.focus({ preventScroll: true });
  if (push) {
    try {
      const state = { ...(history.state ?? {}), prt: sym };
      delete state.wbModal;
      if (history.state?.prt) history.replaceState(state, '', `#firma/${sym}`);
      else { history.pushState(state, '', `#firma/${sym}`); cur.pushed = true; }
    } catch { /* egal */ }
  }
  await load(sym);
}

async function load(sym, { quiet = false } = {}) {
  let r;
  try { r = await api('/api/action/portrait', { method: 'POST', body: { symbol: sym }, feedback: false }); }
  catch (e) {
    if (cur?.sym !== sym) return;
    if (quiet) return;
    el.querySelector('.prt-doc').innerHTML = `<div class="prt-err">${art('news', { cls: 'prt-err-art' })}<p><b>Kein Porträt für „${esc(sym)}“.</b></p><p class="muted">${esc(e.message)}</p></div>`;
    return;
  }
  if (cur?.sym !== sym) return;
  const d = r.portrait;
  if (quiet && cur.data) {
    // nur Fazit und Firmengeschichte austauschen (Modelltext ist nachgekommen)
    cur.data.fazit = d.fazit;
    const box = el.querySelector('#prtFazit');
    if (box) box.outerHTML = fazitHtml(d);
    if (cur.data.story?.pending || d.story?.by !== cur.data.story?.by) {
      cur.data.story = d.story;
      const sb = el.querySelector('#prtStory');
      if (sb) sb.outerHTML = storySectionHtml(d.story);
      const dsc = el.querySelector('.prt-desc');
      if (dsc) dsc.innerHTML = storyShortHtml(d.story, d.head?.desc);
    }
  } else {
    cur.data = d;
    // Handeln nur bei notierten Werten (eingestellte Firmen haben keine Handelsseite mehr)
    const tb = el.querySelector('[data-prt-act="trade"]');
    if (tb) tb.hidden = !d.head?.listed;
    el.querySelector('.prt-doc').outerHTML = docHtml(d);
    drawCharts();
    setPageStyle(d);
    document.title = `${d.head.name} (${d.symbol}) – Firmenporträt · WiBoSim`;
  }
  if ((d.fazit?.pending || d.story?.pending) && cur.polls < 4) { cur.polls++; cur.timer = setTimeout(() => load(sym, { quiet: true }), 7000); }
  else if (d.fazit?.pending || d.story?.pending) el.querySelectorAll('#prtFazit .prt-wait, #prtStory .prt-wait').forEach((w) => w.remove());   // nicht ewig „wird formuliert“ zeigen
}

export function closePortrait({ fromPop = false } = {}) {
  if (!cur) return;
  if (cur.timer) clearTimeout(cur.timer);
  const pushed = cur.pushed;
  cur = null;
  if (el) { el.hidden = true; el.innerHTML = ''; }
  document.body.classList.remove('prt-open');
  document.getElementById('prtPageStyle')?.remove();
  if (baseTitle) document.title = baseTitle;
  if (!fromPop) {
    try {
      if (pushed && history.state?.prt) history.back();
      else if (history.state?.prt || HASH_RE.test(location.hash)) { const st = { ...(history.state ?? {}) }; delete st.prt; const v = st.view ?? S.view ?? 'markt'; history.replaceState({ ...st, view: v }, '', `#${v}`); }
    } catch { /* egal */ }
  }
  try { lastFocus?.focus?.({ preventScroll: true }); } catch { /* egal */ }
  const run = later;
  later = [];
  if (run.length) setTimeout(() => { for (const fn of run) { try { fn(); } catch { /* egal */ } } }, 250);
}

/** Beim Start: Adresse #firma/… (nach dem ersten go() der App aufrufen) */
export function portraitStart(hash = location.hash) {
  const sym = portraitSym(hash);
  if (sym) openPortrait(sym);
}

export function initPortrait() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-prt]');
    if (!b) return;
    e.preventDefault();
    openPortrait(b.dataset.prt);
  });
  window.addEventListener('popstate', (e) => {
    const sym = e.state?.prt ?? portraitSym(location.hash);
    if (sym) { if (cur?.sym !== sym) openPortrait(sym, { push: !e.state?.prt }); }
    else if (cur) closePortrait({ fromPop: true });
  });
  // Erfassungsphase: liegt ein Dialog über dem Porträt, schließt Escape nur den Dialog
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && cur && !e.defaultPrevented && !document.querySelector('.modal-bg, .cel')) { e.preventDefault(); closePortrait(); }
  }, true);
  // Diagramme für den Druck in Seitenbreite zeichnen, danach wieder für den Bildschirm
  window.addEventListener('beforeprint', () => { if (cur?.data) drawCharts(680); });
  window.addEventListener('afterprint', () => { if (cur?.data) drawCharts(); });
  let rt = null;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (cur?.data) drawCharts(); }, 200); }, { passive: true });
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('#prtPage [data-prt-act]');
    if (!a) return;
    const act = a.dataset.prtAct;
    if (act === 'close') closePortrait();
    else if (act === 'print') window.print();
    else if (act === 'news') {
      // Meldung im Lesemodus: aus der Nachrichtenliste, sonst aus den Daten des Porträts
      const id = a.dataset.id ?? '', n = (S.news ?? []).find((x) => String(x.id) === id) ?? cur?.data?.news?.find((x) => String(x.id) === id);
      if (n) openNewsRead(n.press || !n.text ? n : { ...n, press: { text: n.text } });
    }
    else if (act === 'copy') copyLink(cur?.sym);
    else if (act === 'trade' && cur?.sym) {
      const s = cur.sym;
      closePortrait();
      document.querySelector(`[data-act="sym"][data-sym="${CSS.escape(s)}"]`)?.click();
    }
  });
}

async function copyLink(sym) {
  if (!sym) return;
  const url = portraitUrl(sym);
  try { await navigator.clipboard.writeText(url); toast('Link zum Firmenporträt kopiert.', 'ok'); }
  catch { toast(url, 'info', { title: 'Link zum Firmenporträt', now: true }); }
}

/** Kopf- und Fußzeile jeder gedruckten Seite (Seitenränder) */
function setPageStyle(d) {
  const q = (s) => `"${String(s).replace(/[\\"]/g, '\\$&').replace(/[\n\r]+/g, ' ')}"`;
  let st = document.getElementById('prtPageStyle');
  if (!st) { st = document.createElement('style'); st.id = 'prtPageStyle'; document.head.append(st); }
  st.textContent = `@media print { @page { size: A4; margin: 16mm 13mm 15mm;
    @top-left { content: ${q(`${d.head.name} (${d.symbol}) – Firmenporträt`)}; font: 600 9pt system-ui, sans-serif; color: #334; }
    @top-right { content: ${q(`Stand ${standTxt(d)}`)}; font: 9pt system-ui, sans-serif; color: #556; }
    @bottom-left { content: ${q(`Quelle: ${SOURCE} · Spieldaten, keine Anlageberatung`)}; font: 8pt system-ui, sans-serif; color: #667; }
    @bottom-right { content: "Seite " counter(page) " von " counter(pages); font: 8pt system-ui, sans-serif; color: #667; } } }`;
}

// ================================================================ Darstellung
const standTxt = (d) => `${dateY(d.generatedAt)}${datedDays() ? '' : ` · Handelstag ${int(d.day)}`}`;
const mio = (v, d = 0) => (Number.isFinite(v) ? (Math.abs(v) >= 1000 ? `${num(v / 1000, 1)}\u00a0Mrd.` : `${num(v, d)}\u00a0Mio.`) : '–');
const signed = (x, d = 1) => (Number.isFinite(x) ? `<span class="${dirCls(x)}">${pct(x, d)}</span>` : '<span class="muted">–</span>');
const dash = '<span class="muted">–</span>';
const DIR = { up: 'steigt', down: 'fällt' };

function barHtml(sym) {
  return `<div class="prt-bar" role="toolbar" aria-label="Firmenporträt">
    <button type="button" class="btn ghost small" data-prt-act="close" aria-label="Firmenporträt schließen">${icon('back')}<span>Zurück</span></button>
    <span class="prt-bar-t">Firmenporträt <b>${esc(sym)}</b></span>
    <span class="prt-bar-sp"></span>
    <button type="button" class="btn ghost small" data-prt-act="copy" title="Teilbaren Link kopieren">${icon('link')}<span class="prt-bl">Link</span></button>
    <button type="button" class="btn ghost small" data-prt-act="trade" title="Zur Handelsseite des Werts">${icon('trade')}<span class="prt-bl">Handeln</span></button>
    <button type="button" class="btn small" data-prt-act="print" title="Drucken oder im Druckdialog „Als PDF speichern“ wählen">${icon('print')}<span>Drucken / als PDF</span></button>
  </div>`;
}

/**
 * Großansicht oben im Porträt: Kopfbild des Firmensitzes (dasselbe Bild wie im Lageplan darunter, art/hq.js über hqFigHtml)
 * mit großem Logo. Der Lageplan zeigt danach nur noch Karte und Beschriftung, damit das Gebäude nicht doppelt erscheint.
 */
function heroHtml(d, fig) {
  const m = /<div class="hq-pic">([\s\S]*?)<\/div>\s*<div class="hq-side">/.exec(fig ?? '');
  if (!m) return '';
  const h = d.head;
  const art = m[1].replace('<svg ', '<svg preserveAspectRatio="xMidYMid slice" ');
  // data-hq-hero: karte.js tauscht das Bild, sobald die Kartendaten (und damit ein Foto vom Bildmodell) da sind
  return `<figure class="lk-hero hq-fig"><div class="lk-hero-art" data-hq-hero="${esc(h.symbol)}">${art}</div><div class="lk-hero-in">${logoBig(h.symbol, { size: 96, name: h.name, mark: h.mark ?? undefined, sector: h.sector, label: `Logo von ${h.name}`, uid: `prt-${h.symbol}` })}
    <div class="lk-hero-t"><b>${esc(h.symbol)}</b><small>${h.hq ? `Firmensitz ${esc(h.hq)}` : esc(h.sectorName ?? '')}</small></div></div></figure>`;
}

function docHtml(d) {
  const fig = d.head?.listed ? hqFigHtml({ sym: d.symbol, name: d.head.name, sector: d.head.sector, hq: d.head.hq, mark: d.head.mark ?? undefined, employees: d.head.employees, mcap: d.head.mcap, w10: (d.head.indices ?? []).some((w) => /WIBO.?10/i.test(w.name ?? '')), player: !!d.head.founder, cls: 'hq-prt' }) : '';
  const hero = heroHtml(d, fig);
  return `<article class="prt-doc${hero ? ' prt-has-hero' : ''}" data-sym="${esc(d.symbol)}">
    ${hero}
    ${headHtml(d)}
    ${fig}
    ${factsTopHtml(d.facts)}
    ${storySectionHtml(d.story)}
    ${kpiHtml(d)}
    ${d.strategy ? sec('strat', 'Strategie & Vorstand', stratHtml(d.strategy, { heading: false })) : ''}
    ${d.guidance ? sec('guide', 'Prognose & Investorentag', guideHtml(d.guidance, { heading: false })) : ''}
    ${deskSecHtml(d, sec)}
    ${firmDepthSecHtml(d, sec)}
    ${priceHtml(d)}
    ${ownersHtml(d)}
    ${productsHtml(d)}
    ${chronHtml(d)}
    ${newsHtml(d)}
    ${pressHtml(d)}
    ${peersHtml(d)}
    ${fazitHtml(d)}
    <footer class="prt-foot"><p>Quelle: ${esc(SOURCE)} · Stand ${esc(standTxt(d))}. Alle Firmen, Kurse und Zahlen sind Teil des Spiels und frei erfunden – keine Anlageberatung.</p></footer>
  </article>`;
}

const sec = (id, title, body, { cls = '', sub = '' } = {}) => `<section class="prt-sec ${cls}" id="prt-${id}" aria-labelledby="prt-${id}-h"><h2 id="prt-${id}-h">${esc(title)}${sub ? ` <small class="muted">${sub}</small>` : ''}</h2>${body}</section>`;
const kv = (items) => `<dl class="prt-kv">${items.filter(Boolean).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

function headHtml(d) {
  const h = d.head;
  if (h.mark) noteMark(h.symbol, h.mark, h.sector);   // dasselbe Pool-Logo wie unter „Meine Firma“
  const status = h.listed ? '' : `<p class="prt-gone">${icon('archive')} <b>Nicht mehr notiert</b> – ${esc(h.delisted?.reasonText ?? 'von der Börse genommen')} am ${esc(h.delisted?.day !== undefined ? dayLbl(h.delisted.day) : '')}${Number.isFinite(h.delisted?.price) ? `, ${h.delisted.reason === 'merger' ? 'Umtauschwert' : 'Abfindung'} ${eur(h.delisted.price)} je Aktie` : ''}${h.delisted?.byName ? ` (${esc(h.delisted.byName)})` : ''}.</p>`;
  return `<header class="prt-head">
    <div class="prt-id">${logo(h.symbol, { size: 64, name: h.name, cls: 'prt-logo' })}
      <div><p class="prt-kicker">Firmenporträt · ${esc(h.sectorName)}${h.index && h.listed ? ` · ${esc(h.index)}` : ''}${h.founder ? ` · <span class="badge-s founder-badge">Gründerfirma von ${esc(h.founder)}</span>` : ''}</p>
        <h1 class="prt-name">${esc(h.name)} <span class="prt-sym">${esc(h.symbol)}</span></h1>
        <p class="prt-desc">${storyShortHtml(d.story, h.desc)}</p>
        ${kv([
        ['Gegründet', h.founded ? esc(h.founded) : dash],
        ['Börsengang', h.ipo ? `${esc(dayLbl(h.ipo.day ?? 0))}${Number.isFinite(h.ipo.price) ? ` zu ${eur(h.ipo.price)}` : ''}` : '<span class="muted">vor Spielbeginn</span>'],
        ['Sitz', h.hq ? esc(h.hq) : dash],
        ['Mitarbeitende', Number.isFinite(h.employees) ? int(h.employees) : dash],
      ])}</div></div>
    <div class="prt-quote">
      <div class="prt-px"><span class="num">${eur(h.last)}</span>${h.listed && Number.isFinite(h.change) ? ` ${signed(h.change, 2)}` : ''}<small class="muted">${h.listed ? 'Kurs heute' : 'letzter Kurs'}</small></div>
      ${kv([
        ['Börsenwert', `${compact(h.mcap)}\u00a0€`],
        ['Bonität', h.rating ? `<b class="prt-rating">${esc(h.rating)}</b>${h.outlook ? ` <small class="muted">Ausblick ${esc(h.outlook)}</small>` : ''}` : dash],
        ['Aktien', compact(h.shares)],
        h.indices?.length ? ['Indizes', h.indices.map((w) => `${esc(w.name)} ${num(w.weight * 100, 1)}\u00a0%`).join(' · ')] : null,
      ])}
    </div>
    ${status}
    <p class="prt-stand muted small">Stand ${esc(standTxt(d))} · Quelle: ${esc(SOURCE)}</p>
  </header>`;
}

// ---------------------------------------------------------------- Kennzahlen
function kpiHtml(d) {
  const k = d.kpi;
  const qs = d.quarters ?? [];
  if (!k) return sec('kpi', 'Kennzahlen', '<p class="muted">Für diese Firma liegen keine Kennzahlen vor.</p>');
  const rl = esc(k.revLabel ?? 'Umsatz');
  // Dividende: echte Ausschüttung je Quartal; nur ältere Quartale (Spielstände vor der Erfassung) sind geschätzt („≈“)
  const dv = (x) => `${x.divEst ? '<span class="prt-est" title="geschätzt: Gewinn je Aktie × heutige Ausschüttungsquote">≈\u00a0</span>' : ''}${eur(x.div)}`;
  const anyEst = qs.some((q) => q.divEst);
  const minis = [
    [`${k.revLabel ?? 'Umsatz'} (Mio. €)`, qs.map((q) => q.revenue), (v) => mio(v)],
    ['Gewinn (Mio. €)', qs.map((q) => q.netIncome), (v) => mio(v, 1)],
    ['Nettomarge', qs.map((q) => (Number.isFinite(q.margin) ? q.margin * 100 : null)), (v) => `${num(v, 1)}\u00a0%`],
    ['Gewinn je Aktie', qs.map((q) => q.eps), (v) => epsEur(v)],
  ].map(([t, vals, f]) => `<figure class="prt-mini"><figcaption>${esc(t)}</figcaption>${barsSvg(vals, qs.map((q) => q.label), f)}<span class="prt-mini-v">${vals.length ? f(vals[vals.length - 1]) : '–'}</span></figure>`).join('');
  const now = kv([
    ['Gewinn je Aktie (4 Q.)', eur(k.epsTTM)],
    ['KGV / Branche', `${Number.isFinite(k.pe) ? num(k.pe, 1) : 'n. a.'} / ${num(k.sectorPe, 0)}`],
    [`${k.revLabel ?? 'Umsatz'} (4 Q.)`, `${mio(k.revenueTTM)}\u00a0€`],
    ['Nettomarge', frac(k.margin, 1)],
    ['Erw. Wachstum', frac(k.growth, 1)],
    ['Dividende', `${eur(k.lastDividend)} je Quartal · ${frac(k.divYield, 2)} p. a.`],
    ['Ausschüttungsquote', frac(k.payout, 0)],
    k.bank ? ['Eigenkapitalquote', frac(k.eqRatio, 1)] : ['Nettoschulden', Number.isFinite(k.netDebt) ? `${compact(k.netDebt)}\u00a0€` : dash],
    k.bank ? null : ['Nettoschulden / EBITDA', Number.isFinite(k.lev) ? `${num(k.lev, 2)}×` : dash],
    k.bank ? null : ['Zinsdeckung', Number.isFinite(k.icr) ? `${num(k.icr, 1)}×` : dash],
    ['Kurs-Buchwert', Number.isFinite(k.pb) ? num(k.pb, 2) : dash],
    ['Eigenkapitalrendite', frac(k.roe, 1)],
    k.streak ? ['Serie', esc(k.streak)] : null,
    Number.isFinite(k.nextEarningsIn) ? ['Nächste Zahlen', k.nextEarningsIn <= 0 ? 'heute' : `in ${int(k.nextEarningsIn)} Handelstagen · Konsens ${epsEur(k.consensus)}`] : null,
  ]);
  const rows = [...qs].reverse().map((q) => `<tr><th scope="row">${esc(q.label)}${q.day ? `<small class="muted">${esc(dayLbl(q.day))}</small>` : ''}</th>
    <td class="num">${mio(q.revenue)}</td><td class="num">${mio(q.netIncome, 1)}</td><td class="num">${frac(q.margin, 1)}</td>
    <td class="num">${epsEur(q.eps)}</td><td class="num">${signed(Number.isFinite(q.surprise) ? q.surprise * 100 : null, 1)}</td>
    <td class="num">${Number.isFinite(q.pe) ? num(q.pe, 1) : dash}</td><td class="num">${dv(q)}</td>
    <td class="num">${Number.isFinite(q.netDebt) ? compact(q.netDebt) : dash}</td><td class="num">${Number.isFinite(q.lev) ? `${num(q.lev, 2)}×` : dash}</td>
    <td>${q.rating ? esc(q.rating) : dash}</td></tr>`).join('');
  const years = (d.years ?? []).length ? `<h3 class="prt-h3">Jahreswerte (je vier Quartale)</h3>
    <div class="scroll-x prt-tw"><table class="prt-t"><thead><tr><th scope="col">Zeitraum</th><th scope="col" class="num">${rl} €</th><th scope="col" class="num">Gewinn €</th><th scope="col" class="num">Marge</th><th scope="col" class="num">Gewinn je Aktie</th><th scope="col" class="num">Dividende${anyEst ? '*' : ''}</th><th scope="col" class="num">Nettoschulden / EBITDA</th></tr></thead>
    <tbody>${d.years.map((y) => `<tr><th scope="row">${esc(y.label)}</th><td class="num">${mio(y.revenue)}</td><td class="num">${mio(y.netIncome, 1)}</td><td class="num">${frac(y.margin, 1)}</td><td class="num">${epsEur(y.eps)}</td><td class="num">${dv(y)}</td><td class="num">${Number.isFinite(y.lev) ? `${num(y.lev, 2)}×` : dash}</td></tr>`).join('')}</tbody></table></div>` : '';
  return sec('kpi', 'Kennzahlen über die Zeit', `
    <div class="prt-minis">${minis}</div>
    ${now}
    <h3 class="prt-h3">Quartale</h3>
    <div class="scroll-x prt-tw"><table class="prt-t"><thead><tr><th scope="col">Quartal</th><th scope="col" class="num">${rl} €</th><th scope="col" class="num">Gewinn €</th><th scope="col" class="num">Marge</th><th scope="col" class="num">Gewinn je Aktie</th><th scope="col" class="num">ggü. Erwartung</th><th scope="col" class="num">KGV</th><th scope="col" class="num">Dividende${anyEst ? '*' : ''}</th><th scope="col" class="num">Nettoschulden €</th><th scope="col" class="num">ND / EBITDA</th><th scope="col">Rating</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="11" class="muted">Noch keine Quartalszahlen.</td></tr>'}</tbody></table></div>
    ${years}
    <p class="muted small">${anyEst ? '* Mit „≈“ markierte Dividenden sind geschätzt (Gewinn je Aktie × heutige Ausschüttungsquote) – für diese älteren Quartale ist die tatsächliche Ausschüttung nicht gespeichert. ' : 'Dividende: je Aktie für das Quartal erklärt und am Ex-Tag ausgezahlt. '}${k.revKind === 'ertraege' ? 'Bei Banken und Zahlungsdiensten stehen statt Umsatz die Erträge (Zins- und Provisionsüberschuss); die Marge bezieht sich darauf. ' : k.revKind === 'beitraege' ? 'Bei Versicherungen stehen statt Umsatz die Beitragseinnahmen; die Marge bezieht sich darauf. ' : ''}KGV am Tag der Zahlen (Schlusskurs / Gewinn der letzten vier Quartale). Bilanzwerte gibt es erst für Stichtage im Spiel.</p>`);
}

// ---------------------------------------------------------------- Kurs
function priceHtml(d) {
  const p = d.price;
  const cmpRows = [['Aktie', 'stock'], [p.indexName, 'index'], [`Branche (Ø ${int(p.sectorCount)} Werte)`, 'sector']]
    .map(([l, k]) => `<tr${k === 'stock' ? ' class="prt-self"' : ''}><th scope="row">${esc(l)}</th>${p.cmp.map((c) => `<td class="num">${signed(c[k], 1)}</td>`).join('')}</tr>`).join('');
  const hl = (x) => (x ? `${eur(x.low)} – ${eur(x.high)}` : dash);
  const pos = p.year && Number.isFinite(d.head.last) && p.year.high > p.year.low ? ((d.head.last - p.year.low) / (p.year.high - p.year.low)) * 100 : null;
  return sec('price', 'Kurs', `
    <figure class="prt-chart"><figcaption class="prt-cap small muted">Schlusskurse in Euro, ${int(p.series.length)} Handelstage</figcaption><div class="prt-svg" data-chart="price" role="img" aria-label="Kursverlauf der letzten ${int(p.series.length)} Handelstage"></div></figure>
    <div class="prt-two">
      <div>${kv([
        [`Spanne Spieljahr (${int(p.yearDays)} Tage)`, hl(p.year)],
        [`Spanne Saison (${int(p.seasonDays)} Tage)`, hl(p.season)],
        pos !== null ? ['Lage in der Jahresspanne', `<span class="prt-range" aria-hidden="true"><i style="left:${pos.toFixed(1)}%"></i></span> ${num(pos, 0)}\u00a0%`] : null,
        ['Schwankung (Tagesschlüsse)', Number.isFinite(p.vola) ? `${frac(p.vola, 0)} p. a.` : dash],
        Number.isFinite(p.volaNow) ? ['Volatilität aktuell', `${frac(p.volaNow, 0)} p. a.`] : null,
      ])}</div>
      <div><h3 class="prt-h3">Vergleich in Prozent</h3>
        <div class="scroll-x prt-tw"><table class="prt-t prt-cmp"><thead><tr><th scope="col"></th>${p.cmp.map((c) => `<th scope="col" class="num">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${cmpRows}</tbody></table></div>
        <figure class="prt-chart prt-chart-s"><figcaption class="small muted">Verlauf, Start = 100: <span class="prt-lg prt-lg-a">Aktie</span> <span class="prt-lg prt-lg-i">${esc(p.indexName)}</span> <span class="prt-lg prt-lg-s">Branche</span></figcaption><div class="prt-svg" data-chart="cmp" role="img" aria-label="Aktie, Index und Branche im Vergleich, Start gleich 100"></div></figure>
      </div>
    </div>`, { cls: 'prt-keep' });
}

// ---------------------------------------------------------------- Aktionäre und Leihe
function ownersHtml(d) {
  const o = d.owners;
  if (!o) return sec('owners', 'Aktionäre und Leihe', '<p class="muted">Die Aktie ist nicht mehr notiert – es gibt keine Aktionäre und keine Wertpapierleihe mehr.</p>');
  const major = o.major.length
    ? `<div class="scroll-x prt-tw"><table class="prt-t"><thead><tr><th scope="col">Großaktionär</th><th scope="col" class="num">Anteil</th><th scope="col" class="num">Meldeschwelle</th></tr></thead><tbody>${o.major.map((m) => `<tr><th scope="row">${esc(m.name)}${m.rival ? ' <span class="ki-badge" title="Computergesteuerter Rivale">KI</span>' : ''}</th><td class="num">${num(m.pct, 2)}\u00a0%</td><td class="num">${Number.isFinite(m.level) ? `${num(m.level, 0)}\u00a0%` : dash}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="muted small">Kein Spieler hält 3 % oder mehr – keine meldepflichtigen Beteiligungen.</p>';
  const top = o.top.length
    ? `<ol class="prt-top">${o.top.map((h) => `<li><span>${esc(h.name)}</span><span class="num">${int(h.qty)} St. · ${num(h.pct, 3)}\u00a0%</span></li>`).join('')}</ol>`
    : '<p class="muted small">Derzeit hält kein Spieler Aktien im Hauptdepot.</p>';
  const L = o.lending;
  const util = L ? Math.min(100, L.util * 100) : 0;
  return sec('owners', 'Aktionäre und Leihe', `
    <div class="prt-two">
      <div><h3 class="prt-h3">Struktur</h3>${kv([
        ['Streubesitz', `${num(o.freeFloat, 1)}\u00a0%`],
        ['Spieler gesamt', `${num(o.playersPct, 2)}\u00a0%`],
        ['Meldeschwellen', o.thresholds.map((t) => `${t}\u00a0%`).join(' · ')],
        Number.isFinite(o.offerAt) ? ['Pflichtangebot ab', `${num(o.offerAt, 0)}\u00a0%`] : null,
        o.control ? ['Beherrscht von', esc(o.control.name)] : null,
      ])}${major}</div>
      <div><h3 class="prt-h3">Größte Anteilseigner (Spieler)</h3>${top}
        <h3 class="prt-h3">Leerverkauf und Leihe</h3>${kv([
          ['Short-Quote', `${num(o.shortPct, 3)}\u00a0% <small class="muted">(${int(o.shortQty)} St.)</small>`],
          L ? ['Leihpool', `${int(L.used)} von ${int(L.pool)} St. verliehen`] : null,
          L ? ['Auslastung', `<span class="prt-meter" aria-hidden="true"><i class="${util > 90 ? 'hot' : util > 60 ? 'warm' : ''}" style="width:${util.toFixed(1)}%"></i></span> ${num(util, 1)}\u00a0%${L.hardToBorrow ? ' <span class="badge-s short">schwer leihbar</span>' : ''}`] : null,
          L ? ['Leihzins', `${frac(L.rate, 1)} p. a.`] : null,
          L && L.recalled > 0 ? ['Zurückgerufen', frac(L.recalled, 0)] : null,
        ])}</div>
    </div>`, { cls: 'prt-keep' });
}

// ---------------------------------------------------------------- Chronik
const CAP_KINDS = new Set(['capitalIncrease', 'buyback', 'split', 'reverseSplit', 'spinoff']);
const DEAL_KINDS = new Set(['takeover', 'merger', 'mandatory', 'delist']);
/** Produkte & Forschung (npcproducts.js): Marken, angekündigte Termine, letzte Ereignisse */
function productsHtml(d) {
  const p = d.products;
  if (!p || (!p.products?.length && !p.pending?.length && !p.recent?.length)) return '';
  const brands = (p.products ?? []).map((x) => esc(typeof x === 'string' ? x : x?.name ?? '')).filter(Boolean).join(', ');
  const next = (p.pending ?? []).map((x) => `<li><b>${esc(x.label)}</b> „${esc(x.name)}“ · ${x.daysLeft <= 0 ? 'heute' : `in ${int(x.daysLeft)} Handelstagen`} · Erfolgschance ${frac(x.probability, 0)}</li>`).join('');
  const last = (p.recent ?? []).map((x) => `<li><span class="muted">${esc(dayLbl(x.day))} ·</span> <span class="${x.ok ? 'up' : 'down'}">${x.ok ? 'Erfolg' : 'Rückschlag'}</span> ${esc(x.title)}</li>`).join('');
  return sec('products', 'Produkte & Forschung', `
    ${brands ? `<p>Bekannte Produkte und Marken: ${brands}.</p>` : ''}
    ${next ? `<h3 class="h4">Angekündigte Termine</h3><ul class="plain">${next}</ul>` : ''}
    ${last ? `<h3 class="h4">Zuletzt</h3><ul class="plain">${last}</ul>` : ''}`);
}

function chronHtml(d) {
  const items = d.chronicle?.items ?? [];
  const main = items.filter((e) => e.kind !== 'earnings' && e.kind !== 'warning');
  const cap = items.filter((e) => CAP_KINDS.has(e.kind));
  const deals = items.filter((e) => DEAL_KINDS.has(e.kind));
  const list = (arr, empty) => (arr.length ? `<ul class="prt-list">${arr.slice(0, 8).map((e) => `<li><time>${esc(dayLbl(e.day))}</time> ${esc(e.title)}</li>`).join('')}</ul>` : `<p class="muted small">${esc(empty)}</p>`);
  const agm = d.agm.length
    ? d.agm.map((m) => `<div class="prt-agm"><p><b>Hauptversammlung</b> <small class="muted">${esc(m.endsAt ? dateY(m.endsAt) : '')} · ${int(m.voters)} Spieler abgestimmt</small></p>
      <ul class="prt-list">${m.results.map((r) => `<li><span class="${r.ok ? 'up' : 'down'}">${r.ok ? 'angenommen' : 'abgelehnt'}</span> ${esc(r.title)} <small class="muted">${num(r.share, 1)}\u00a0% Ja</small></li>`).join('')}</ul></div>`).join('')
    : '<p class="muted small">Noch keine Hauptversammlung mit Beschlüssen im Spiel.</p>';
  const open = d.agmOpen.length ? `<p class="small">Laufende Hauptversammlung: ${d.agmOpen.map((m) => esc(m.items.join(', '))).join('; ')}</p>` : '';
  const bonds = d.bonds.length
    ? `<div class="scroll-x prt-tw"><table class="prt-t"><thead><tr><th scope="col">Anleihe</th><th scope="col" class="num">Kupon</th><th scope="col" class="num">Kurs</th><th scope="col" class="num">Rendite</th><th scope="col">Fälligkeit</th><th scope="col">Status</th></tr></thead><tbody>${d.bonds.map((b) => `<tr><th scope="row">${esc(b.name)} <small class="muted">${esc(b.symbol)}</small></th><td class="num">${num(b.coupon, 3)}\u00a0%</td><td class="num">${num(b.last, 2)}</td><td class="num">${Number.isFinite(b.yield) ? `${num(b.yield, 2)}\u00a0%` : dash}</td><td>${b.fixed ? (b.matDay ? `${esc(dayLbl(b.matDay))}${Number.isFinite(b.matIn) && b.status === 'läuft' ? ` <small class="muted">in ${int(b.matIn)} T.</small>` : ''}` : dash) : `rollierend, ${num(b.maturity, 1)} J. Restlaufzeit`}</td><td>${esc(b.status)}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="muted small">Keine Unternehmensanleihen.</p>';
  const split = d.split?.pending ? `<p class="small">Angekündigt: ${esc(d.split.pending.reverse ? 'Zusammenlegung' : 'Aktiensplit')} ${esc(d.split.pending.label)} ${esc(dayLbl(d.split.pending.day))}.</p>` : '';
  const offer = d.corporate?.offer ? `<p class="prt-note">${icon('handshake')} Laufendes ${d.corporate.offer.mandatory ? 'Pflichtangebot' : 'Übernahmeangebot'}: ${esc(d.corporate.offer.bidderName ?? '')} → ${esc(d.corporate.offer.targetName ?? '')} zu ${eur(d.corporate.offer.price)} je Aktie, noch ${int(d.corporate.offer.daysLeft)} ${plural(d.corporate.offer.daysLeft, 'Handelstag', 'Handelstage')}.</p>` : '';
  return sec('chron', 'Chronik', `
    ${offer}
    <div class="prt-two">
      <div><h3 class="prt-h3">Hauptversammlungen und Beschlüsse</h3>${agm}${open}
        <h3 class="prt-h3">Splits, Kapitalmaßnahmen, Rückkäufe</h3>${split}${list(cap, 'Keine Kapitalmaßnahmen verzeichnet.')}
        <h3 class="prt-h3">Übernahmen und Fusionen</h3>${list(deals, 'Keine Übernahmen oder Fusionen verzeichnet.')}</div>
      <div><h3 class="prt-h3">Unternehmensanleihen</h3>${bonds}
        ${chronicleHtml({ items: main.slice(0, 14), total: main.length }, { limit: 14, heading: 'Wichtige Ereignisse', empty: 'Noch keine Ereignisse verzeichnet.' })}</div>
    </div>`);
}

// ---------------------------------------------------------------- Nachrichten und Stimmung
function newsHtml(d) {
  const e = d.env ?? {};
  // Vorschaubild je Meldung: derselbe Bildplan wie in der Nachrichtenliste (gemerkte Variante je Meldung), gezeichnet erst im Bild
  const pics = newsPlans(d.news.map((n) => ({ ...n, symbol: n.symbol ?? d.symbol ?? null })));
  const thumb = (n) => {
    const p = pics.get(String(n.id ?? n.title));
    return p ? `<button type="button" class="prt-nthumb" data-prt-act="news" data-id="${esc(n.id ?? '')}" aria-label="Meldung lesen: ${esc(n.title)}">${illHtml(p)}</button>` : '';
  };
  const news = d.news.length
    ? `<ul class="prt-news">${d.news.map((n) => `<li><span class="prt-tone ${n.sentiment > 0.1 ? 'up' : n.sentiment < -0.1 ? 'down' : 'flat'}" aria-label="${n.sentiment > 0.1 ? 'eher positiv' : n.sentiment < -0.1 ? 'eher negativ' : 'neutral'}"></span><div><p class="prt-nt">${esc(n.title)}</p>${n.text ? `<p class="small">${esc(n.text)}</p>` : ''}<small class="muted">${esc(n.ts ? dateY(n.ts) : '')}${n.source ? ` · ${esc(n.source)}` : ''}</small></div>${thumb(n)}</li>`).join('')}</ul>`
    : '<p class="muted small">Keine Meldungen zu dieser Firma im Speicher.</p>';
  const ana = d.analyses.length
    ? `<ul class="prt-news">${d.analyses.map((a) => `<li><span class="prt-tone ${a.dir === 'up' ? 'up' : 'down'}" aria-hidden="true"></span><div><p class="prt-nt"><b>${esc(a.name)}</b>: erwartet, dass der Kurs ${esc(DIR[a.dir] ?? a.dir)} <small class="muted">${a.status === 'open' ? `läuft bis ${esc(dayLbl(a.endDay))}` : a.hit === true ? 'eingetroffen' : a.hit === false ? 'nicht eingetroffen' : esc(a.status)}</small></p><p class="small">${esc(a.text)}</p></div></li>`).join('')}</ul>`
    : '<p class="muted small">Keine öffentlichen Analysen von Spielern.</p>';
  const sens = (x, what) => (Math.abs(x ?? 0) >= 0.005 ? `<span class="${dirCls(x)}">${x > 0 ? 'profitiert' : 'leidet'}</span> <small class="muted">(${what} +10 % → Gewinn ${pct(x * 10, 1)})</small>` : '<span class="muted">kaum betroffen</span>');
  const env = kv([
    ['Leitzins / Inflation / Wachstum', `${num(e.rate, 2)}\u00a0% / ${num(e.inflation, 1)}\u00a0% / ${pct(e.gdp, 1)}`],
    ['Zins', Math.abs(e.sens?.rate ?? 0) >= 0.001 ? `<span class="${dirCls(e.sens.rate)}">${e.sens.rate > 0 ? 'höhere Zinsen helfen' : 'höhere Zinsen belasten'}</span> <small class="muted">(je Prozentpunkt ${pct(e.sens.rate * 100, 1)} auf den Gewinn)</small>`
      : Number.isFinite(e.sens?.rateEps) && Math.abs(e.sens.rateEps) >= 0.001 ? `über die Schulden: je Prozentpunkt ${pct(e.sens.rateEps * 100, 2)} auf den Gewinn` : '<span class="muted">kaum betroffen</span>'],
    ['Konjunktur', `Empfindlichkeit ${num(e.sens?.gdp, 1)}× <small class="muted">(1 = wie der Markt)</small>`],
    ['Ölpreis', sens(e.sens?.oil, 'Öl')],
    ['Gaspreis', sens(e.sens?.gas, 'Gas')],
    ['Dollarkurs', sens(e.sens?.fx, 'Dollar')],
    e.energy ? ['Energiedaten', `Wirkung auf die Branche ${signed(e.energy.pct, 1)}${Number.isFinite(e.energy.gasPct) && e.energy.gasPct ? ` · Gaspreis ${pct(e.energy.gasPct, 1)}` : ''}`] : null,
    e.outlook ? ['Branchenausblick', `${frac(e.outlook.total, 1)} Gewinnwachstum erwartet <small class="muted">(normal ${frac(e.outlook.normal, 1)}${e.outlook.reasons?.length ? `; ${e.outlook.reasons.map((r) => `${esc(r.label)} ${r.pp >= 0 ? '+' : '−'}${num(Math.abs(r.pp) * 100, 1)} Pp.`).join(', ')}` : ''})</small>`] : null,
    e.ministry ? ['Zuständiges Ministerium', esc(e.ministry)] : null,
  ]);
  const policy = (e.policy ?? []).length ? `<h3 class="prt-h3">Wirkung beschlossener Gesetze</h3><ul class="prt-list">${e.policy.map((x) => `<li>${esc(x.bill)}: ${signed(x.pct, 1)} auf den Gewinn <small class="muted">in Kraft ab ${esc(dayLbl(x.startDay))}${Number.isFinite(x.passedDay) ? ` · beschlossen ${esc(dayLbl(x.passedDay))}` : ''}</small></li>`).join('')}</ul>` : '';
  const secNews = d.sectorNews?.length ? `<h3 class="prt-h3">Aus der Branche</h3><ul class="prt-list">${d.sectorNews.map((n) => `<li><span class="prt-tone sm ${n.sentiment > 0.1 ? 'up' : n.sentiment < -0.1 ? 'down' : 'flat'}" aria-hidden="true"></span> ${esc(n.title)}</li>`).join('')}</ul>` : '';
  return sec('news', 'Nachrichten und Stimmung', `
    <div class="prt-two">
      <div><h3 class="prt-h3">Wichtigste Meldungen</h3>${news}${secNews}</div>
      <div><h3 class="prt-h3">Analysen der Spieler <small class="muted">(öffentlich)</small></h3>${ana}
        <h3 class="prt-h3">Politik, Zins und Energie</h3>${env}${policy}</div>
    </div>`);
}

// ---------------------------------------------------------------- Mitteilungen der Firma (firmpress.js)
function pressHtml(d) {
  if (d.head?.founder || !Array.isArray(d.npcPress)) return '';   // Spielerfirmen: eigene Pressemitteilungen unter „Meldungen“
  return sec('press', 'Mitteilungen', npcPressListHtml(d.npcPress), { sub: d.npcPress.length ? `${d.npcPress.length} im Archiv, neueste zuerst` : '' });
}

// ---------------------------------------------------------------- Wettbewerber
function peersHtml(d) {
  const rows = [d.self, ...d.peers];
  if (!d.peers.length) return sec('peers', 'Wettbewerber der Branche', '<p class="muted">Keine weiteren notierten Firmen in dieser Branche.</p>');
  const best = (k, hi = true) => { const v = rows.map((r) => r[k]).filter(Number.isFinite); return v.length ? (hi ? Math.max(...v) : Math.min(...v)) : null; };
  const mark = (r, k, hi = true) => (Number.isFinite(r[k]) && r[k] === best(k, hi) ? ' prt-best' : '');
  const tr = (r, self) => `<tr class="${self ? 'prt-self' : ''}"><th scope="row"><span class="prt-peer">${logo(r.symbol, { size: 20, name: r.name })}<span><b>${esc(r.symbol)}</b> <small class="muted">${esc(r.name)}</small></span></span></th>
    <td class="num">${eur(r.last)}</td><td class="num">${compact(r.mcap)}</td><td class="num${mark(r, 'pe', false)}">${Number.isFinite(r.pe) ? num(r.pe, 1) : 'n. a.'}</td>
    <td class="num">${mio(r.revenue)}${r.revKind && r.revKind !== 'umsatz' ? `<sup class="prt-rk" title="${r.revKind === 'beitraege' ? 'Beitragseinnahmen' : 'Erträge (Zins- und Provisionsüberschuss)'}">${r.revKind === 'beitraege' ? 'B' : 'E'}</sup>` : ''}</td><td class="num${mark(r, 'margin')}">${frac(r.margin, 1)}</td><td class="num${mark(r, 'growth')}">${frac(r.growth, 1)}</td>
    <td class="num${mark(r, 'divYield')}">${frac(r.divYield, 2)}</td><td class="num${mark(r, 'lev', false)}">${Number.isFinite(r.lev) ? `${num(r.lev, 2)}×` : dash}</td>
    <td>${r.rating ? esc(r.rating) : dash}</td><td class="num">${signed(r.perfQ, 1)}</td></tr>`;
  return sec('peers', 'Wettbewerber der Branche', `
    <div class="scroll-x prt-tw"><table class="prt-t prt-peers"><thead><tr><th scope="col">Firma</th><th scope="col" class="num">Kurs</th><th scope="col" class="num">Börsenwert €</th><th scope="col" class="num">KGV</th><th scope="col" class="num">Umsatz € (4 Q.)</th><th scope="col" class="num">Marge</th><th scope="col" class="num">Wachstum</th><th scope="col" class="num">Div.-Rendite</th><th scope="col" class="num">ND / EBITDA</th><th scope="col">Rating</th><th scope="col" class="num">Quartal</th></tr></thead>
    <tbody>${tr(d.self, true)}${d.peers.map((r) => tr(r, false)).join('')}</tbody></table></div>
    <p class="muted small">Hervorgehoben: jeweils bester Wert der Gruppe (niedrigstes KGV und geringste Verschuldung, sonst höchster Wert).${rows.some((r) => r.revKind && r.revKind !== 'umsatz') ? ' E = Erträge (Banken), B = Beitragseinnahmen (Versicherungen) statt Umsatz.' : ''}</p>`, { cls: 'prt-keep' });
}

// ---------------------------------------------------------------- Analystenfazit
function fazitHtml(d) {
  const f = d.fazit;
  if (!f) return '<div id="prtFazit" hidden></div>';
  const badge = f.by === 'ki' ? '<span class="ki-badge" title="Vom Sprachmodell aus den Zahlen dieser Seite formuliert">KI</span>' : '<span class="prt-by" title="Aus den Zahlen dieser Seite zusammengesetzt (ohne Sprachmodell)">Vorlage</span>';
  return `<section class="prt-sec prt-keep prt-fazit" id="prtFazit" aria-labelledby="prtFazitH" aria-live="polite">
    <h2 id="prtFazitH">Analystenfazit ${badge}</h2>
    <p class="prt-fz">${esc(f.text)}</p>
    ${f.pending ? '<p class="muted small prt-wait">Ein ausführlicheres Fazit wird gerade formuliert …</p>' : ''}
    <p class="muted small">Zusammenfassung der Zahlen im Spiel – keine Kauf- oder Verkaufsempfehlung und kein Kursziel.</p>
  </section>`;
}

// ================================================================ Diagramme (SVG, Bausteine in portraitcore.js)
/** Fadenkreuz im Kursverlauf: Maus folgt, Finger tippt oder zieht; Ereignismarken zeigen ihre Erklärung unter dem Diagramm */
function wireCross(box) {
  if (box.dataset.wired) return;
  box.dataset.wired = '1';
  const at = (e) => {
    const svg = box.querySelector('svg[data-geo]');
    if (!svg) return;
    const g = JSON.parse(svg.dataset.geo), pts = JSON.parse(box.dataset.pts || '[]');
    if (!pts.length) return;
    const r = svg.getBoundingClientRect(), sx = g.w / r.width;
    const vx = (e.clientX - r.left) * sx;
    const X = (x) => g.pl + ((x - g.x0) / Math.max(1, g.x1 - g.x0)) * (g.w - g.pl - g.pr);
    const Y = (y) => g.pt + (1 - (y - g.y0) / (g.y1 - g.y0)) * (g.h - g.pt - g.pb);
    let best = pts[0];
    for (const q of pts) if (Math.abs(X(q[0]) - vx) < Math.abs(X(best[0]) - vx)) best = q;
    const first = pts[0][1];
    const cx = X(best[0]), cy = Y(best[1]);
    const cr = svg.querySelector('.prt-cross');
    cr.setAttribute('visibility', 'visible');
    const ln = cr.querySelector('.prt-crl'); ln.setAttribute('x1', cx); ln.setAttribute('x2', cx);
    const c = cr.querySelector('.prt-crc'); c.setAttribute('cx', cx); c.setAttribute('cy', cy);
    const ch = first ? (best[1] / first - 1) * 100 : 0;
    const t1 = `${dayLbl(best[0])} · ${num(best[1], 2)} €`, t2 = `${ch > 0 ? '+' : ch < 0 ? '\u2212' : '±'}${num(Math.abs(ch), 1)} % seit Beginn`;
    const a = cr.querySelector('.prt-crt1'), b = cr.querySelector('.prt-crt2');
    a.textContent = t1; b.textContent = t2;
    b.setAttribute('class', `prt-crt prt-crt2 ${ch >= 0 ? 'up' : 'down'}`);
    const bw = Math.max(a.getComputedTextLength?.() ?? 120, b.getComputedTextLength?.() ?? 120) + 18;
    let bx = cx + 10; if (bx + bw > g.w - g.pr) bx = cx - 10 - bw; bx = Math.max(g.pl, bx);
    const by = Math.max(g.pt, Math.min(g.h - g.pb - 40, cy - 48));
    const rect = cr.querySelector('.prt-crb'); rect.setAttribute('x', bx); rect.setAttribute('y', by); rect.setAttribute('width', bw);
    a.setAttribute('x', bx + 9); a.setAttribute('y', by + 16); b.setAttribute('x', bx + 9); b.setAttribute('y', by + 31);
  };
  const off = () => box.querySelector('.prt-cross')?.setAttribute('visibility', 'hidden');
  box.style.touchAction = 'pan-y';
  box.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) at(e); });
  box.addEventListener('pointerdown', (e) => {
    const ev = e.target.closest?.('.prt-ev');
    const note = box.parentElement?.querySelector('.prt-evnote');
    if (ev && note) { note.textContent = ev.dataset.tip.replace(/\n/g, ' · '); return; }
    at(e);
  });
  box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') off(); });
}

function drawCharts(forceW = null) {
  if (!el || !cur?.data) return;
  const d = cur.data, p = d.price;
  const box = el.querySelector('[data-chart="price"]');
  if (box) {
    const w = forceW ?? Math.max(320, Math.min(1000, box.clientWidth || 720));
    const pts = p.series.slice();
    if (d.head.listed && pts.length && pts.at(-1)[0] < d.day && Number.isFinite(d.head.last)) pts.push([d.day, d.head.last]);
    const marks = [];
    if (pts.length > 2) {
      let hi = pts[0], lo = pts[0];
      for (const q of pts) { if (q[1] > hi[1]) hi = q; if (q[1] < lo[1]) lo = q; }
      marks.push({ x: hi[0], y: hi[1], label: `Hoch ${num(hi[1], 2)}`, cls: 'hi' }, { x: lo[0], y: lo[1], label: `Tief ${num(lo[1], 2)}`, cls: 'lo', below: true });
    }
    // Ereignisse: Quartalszahlen, Ex-Tag, Splits und Firmenereignisse der Chronik an den Tagesschlüssen
    const bars = pts.map(([day, c]) => ({ day, c }));
    const co = { symbol: d.symbol ?? cur.sym, quarters: (d.quarters ?? []).map((q) => ({ ...q, dps: q.divEst ? 0 : q.div })), chronicle: d.chronicle };
    const evs = [];
    for (const e of chartEvents(co, [], bars)) {
      const K = EVENT_KINDS[e.kind];
      if (e.kind === 'news' && !/warn|rating|übernahme|split|fusion|abspaltung|kapital|rückkauf|vorstand|prognose|ausfall|sanierung/i.test(e.items.map((x) => x.title).join(' '))) continue;
      for (const it of e.items.slice(0, 1)) evs.push({ x: bars[e.i].day, kind: e.kind, glyph: K.glyph, label: `${K.label} ${dayLbl(bars[e.i].day)}`, title: it.title, text: it.text ?? '' });
    }
    box.innerHTML = lineSvg([{ pts, cls: 'a', area: true }], { w, h: (w < 500 ? 200 : 240) + (evs.length ? 26 : 0), area: true, xLbl: dayLbl, yFmt: (v) => `${num(v, v >= 100 ? 0 : 2)} €`, marks, events: evs, cross: true });
    box.dataset.pts = JSON.stringify(pts);
    const cap = box.parentElement?.querySelector('.prt-evlist');
    const capHtml = evs.length ? `<p class="prt-evlist small muted"><span class="prt-evhint">Marken antippen:</span> ${['earnings', 'dividend', 'split', 'news'].filter((k) => evs.some((e) => e.kind === k)).map((k) => `<span class="prt-evk prt-ev-${k}"><b>${EVENT_KINDS[k].glyph}</b> ${EVENT_KINDS[k].label} (${evs.filter((e) => e.kind === k).length})</span>`).join(' ')}</p><p class="prt-evnote small" aria-live="polite"></p>` : '';
    if (cap) { cap.nextElementSibling?.classList.contains('prt-evnote') && cap.nextElementSibling.remove(); cap.remove(); }
    if (capHtml) box.insertAdjacentHTML('afterend', capHtml);
    wireCross(box);
  }
  const cb = el.querySelector('[data-chart="cmp"]');
  if (cb) {
    const w = forceW ? Math.round(forceW / 2) : Math.max(300, Math.min(640, cb.clientWidth || 420));
    const from = p.series[0]?.[0] ?? d.day;
    cb.innerHTML = lineSvg([{ pts: norm(p.sector, from), cls: 's' }, { pts: norm(p.index, from), cls: 'i' }, { pts: norm(p.series, from), cls: 'a' }], { w, h: 150, base: 100, xLbl: dayLbl, yFmt: (v) => num(v, 0) });
  }
}
