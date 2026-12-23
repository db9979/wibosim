// Firmenporträt: eigene, ausführliche Seite je Unternehmen (Server: src/portrait.js, Aktion „portrait“).
// Aufruf über den Knopf „Firmenporträt“ (Kopf des Werts, Reiter „Unternehmen“, Hinweis zu eingestellten Werten) oder die
// teilbare Adresse /firma/NVLT bzw. #firma/NVLT. Die Seite liegt als Ebene über der App, hat einen eigenen Eintrag im
// Browserverlauf („Zurück“ schließt sie) und ist zum Drucken gestaltet: „Drucken / als PDF“ ruft window.print() –
// das Druck-CSS (style.css, Block „Firmenporträt“) blendet alles andere aus, zeigt alle Reiter und Klappen, bricht zwischen
// den Abschnitten um und setzt eine Kopfzeile mit Firma und Datum sowie die Quelle in die Fußzeile.
// Aufbau wie „Meine Firma“ (firmpublic.js): Kopf mit Bild und vier Kennzahlen, fünf Reiter; jeder beginnt mit einem Satz und
// einem Diagramm, alles Weitere liegt in Klappen.
import { api } from './net.js';
import { S } from './state.js';
import { esc, num, epsEur, int, eur, pct, compact, frac, dirCls, dateY, plural } from './util.js';
import { toast, closeAllModals } from './ui.js';
import { logo } from './logos.js';
import { icon } from './icons.js';
import { art } from './art.js';
import { dayLbl, datedDays } from './days.js';
import { chronicleHtml } from './chronicle.js';
import { stratHtml } from './npcstrat.js';   // NPC-Firma: Strategie, Vorstand, Lebenszyklus
import { guideHtml } from './npcguide.js';   // NPC-Firma: Jahresprognose, Glaubwürdigkeit, Investorentag
import { SOURCE, HASH_RE, portraitSym, portraitUrl, barsSvg, lineSvg, norm } from './portraitcore.js';
import { storyBodyHtml, storyShortHtml, storyBadge } from './story.js';
import { firmDepthSecHtml } from './firmdepth.js';   // Spielerfirma: Produkte, Marktanteil, Meilensteine
import { npcPressListHtml } from './npcpress.js';   // Ad-hoc- und Pressemitteilungen der Firma
import { factCardHtml } from './steckbrief.js';   // Firmen-Steckbrief
import { callsHtml, dealsHtml, shortsHtml } from './npcdesk.js';   // Telefonkonferenz, Directors' Dealings, Leerverkäufer-Studien
import { siteHtml } from './karte.js';   // Standort mit Ortsbild
import { pubHeroHtml, KPI, folder, foldsHtml, flowLead, epsSentence, epsColumns, beats, bold1, geld, inT, nOf } from './firmpublic.js';
import { lead, bars } from './firmfold.js';
import { chartEvents, EVENT_KINDS } from './chartevents.js';   // Ereignismarker im Kursverlauf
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
    swapFold(fazitFold(d));
    if (cur.data.story?.pending || d.story?.by !== cur.data.story?.by) {
      cur.data.story = d.story;
      swapFold(storyFold(d));
      const dsc = el.querySelector('.pub-desc');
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

/** Inhalt und Stand einer Klappe erneuern: offen bleibt offen, der Fokus auf ihrer Zeile bleibt stehen */
function swapFold(x) {
  const t = document.createElement('template');
  t.innerHTML = x?.html ?? '';
  const now = t.content.firstElementChild, old = now && el.querySelector(`#${CSS.escape(now.id)}`);
  if (!old) return;
  for (const q of ['.sx-b', '.sx-t']) { const a = old.querySelector(q), b = now.querySelector(q); if (a && b) a.innerHTML = b.innerHTML; }
}

/** Reiter wechseln; focus: Reiter ansteuern (Pfeiltasten) */
function showTab(k, { focus = false } = {}) {
  if (!cur || !TABS.some(([t]) => t === k)) return;
  cur.tab = k;
  for (const b of el.querySelectorAll('.prt-tabs [role="tab"]')) { const on = b.dataset.prtTab === k; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on) { b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (focus) b.focus({ preventScroll: true }); } }
  for (const p of el.querySelectorAll('.prt-panel')) p.hidden = p.id !== `prt-p-${k}`;
  // steht die Leiste schon oben, beginnt der neue Reiter direkt darunter
  const tabs = el.querySelector('.prt-tabs'), bar = el.querySelector('.prt-bar');
  if (tabs && el.scrollTop > tabs.previousElementSibling.offsetTop + tabs.previousElementSibling.offsetHeight - bar.offsetHeight) el.scrollTop = tabs.previousElementSibling.offsetTop + tabs.previousElementSibling.offsetHeight - bar.offsetHeight + 1;
  drawCharts();
}
/** Alle Klappen öffnen (Druck) und danach wieder so herstellen, wie es war */
function openAll(on) {
  if (!el) return;
  for (const d of el.querySelectorAll('details.sx')) {
    if (on && !d.open) { d.open = true; d.dataset.prn = ''; }
    else if (!on && 'prn' in d.dataset) { d.open = false; delete d.dataset.prn; }
  }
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
  window.addEventListener('beforeprint', () => { if (cur?.data) { openAll(true); drawCharts(680); } });
  window.addEventListener('afterprint', () => { openAll(false); if (cur?.data) drawCharts(); });
  // Diagramm in einer Klappe erst beim Aufklappen in voller Breite zeichnen
  document.addEventListener('toggle', (e) => { if (cur?.data && e.target.open && !('prn' in e.target.dataset) && e.target.closest?.('#prtPage')) drawCharts(); }, true);
  document.addEventListener('keydown', (e) => {
    const t = e.target.closest?.('.prt-tabs [role="tab"]');
    if (!t || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const i = TABS.findIndex(([k]) => k === t.dataset.prtTab), n = TABS.length;
    showTab(TABS[e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + (e.key === 'ArrowRight' ? 1 : n - 1)) % n][0], { focus: true });
  });
  let rt = null;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (cur?.data) drawCharts(); }, 200); }, { passive: true });
  document.addEventListener('click', (e) => {
    const t = e.target.closest?.('#prtPage [data-prt-tab]');
    if (t) { showTab(t.dataset.prtTab); return; }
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
    <button type="button" class="btn small" data-prt-act="trade" title="Zur Handelsseite des Werts">${icon('trade')}<span class="prt-bl">Handeln</span></button>
    <button type="button" class="btn ghost small" data-prt-act="print" aria-label="Drucken / als PDF" title="Drucken oder im Druckdialog „Als PDF speichern“ wählen">${icon('print')}<span class="prt-bl">Drucken / als PDF</span></button>
  </div>`;
}

/** Reiter: [Kennung, Name] */
const TABS = [['ueber', 'Überblick'], ['zahlen', 'Zahlen'], ['aktie', 'Aktie'], ['firma', 'Firma'], ['news', 'Nachrichten']];
const F = folder('prt');
const MIN = (x) => (Number.isFinite(x) ? Math.round(x * 1e6) : NaN);   // Mio. € → €

function docHtml(d) {
  const P = { ueber: overviewHtml(d), zahlen: figuresHtml(d), aktie: stockHtml(d), firma: companyHtml(d), news: newsTabHtml(d) };
  return `<article class="prt-doc ck pub" data-sym="${esc(d.symbol)}">
    ${headHtml(d)}
    <div class="prt-tabs firm-subtabs" role="tablist" aria-label="Bereiche des Firmenporträts">${TABS.map(([k, t], i) => `<button type="button" role="tab" id="prt-t-${k}" data-prt-tab="${k}" aria-controls="prt-p-${k}" aria-selected="${!i}" tabindex="${i ? -1 : 0}">${t}</button>`).join('')}</div>
    ${TABS.map(([k, t], i) => `<div class="prt-panel" role="tabpanel" id="prt-p-${k}" aria-labelledby="prt-t-${k}"${i ? ' hidden' : ''}><h2 class="prt-ph">${t}</h2>${P[k]}</div>`).join('')}
    <footer class="prt-foot"><p>Stand ${esc(standTxt(d))} · Quelle: ${esc(SOURCE)}. Alles frei erfunden, keine Anlageberatung.</p></footer>
  </article>`;
}

const kv = (items) => `<dl class="prt-kv">${items.filter(Boolean).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

/** Quartale mit Ergebnis in € (alt → neu) */
const flowOf = (d) => (d.quarters ?? []).map((q) => ({ label: q.label, revenue: q.revenue, profit: MIN(q.netIncome) }));
/** Kopfzahl nur bei Computerfirmen: Für Spielerfirmen liefert das Porträt die Zahl vom Börsengang, die Firma selbst die heutige */
const staff = (h) => (h.founder || !Number.isFinite(h.employees) ? null : h.employees);
function headHtml(d) {
  const h = d.head, q = flowOf(d), k = d.kpi ?? {}, go = (t) => `data-prt-tab="${t}"`;
  const gone = h.listed ? '' : `<p class="prt-gone" role="note">${icon('archive')} <span><b>Nicht mehr notiert</b> – ${esc(h.delisted?.reasonText ?? 'von der Börse genommen')}${h.delisted?.day !== undefined ? ` am ${esc(dayLbl(h.delisted.day))}` : ''}${Number.isFinite(h.delisted?.price) ? `, ${h.delisted.reason === 'merger' ? 'Umtauschwert' : 'Abfindung'} ${eur(h.delisted.price)} je Aktie` : ''}${h.delisted?.byName ? ` (${esc(h.delisted.byName)})` : ''}.</span></p>`;
  const o = d.corporate?.offer;
  const offer = o ? `<p class="prt-note">${icon('handshake')} <span>Laufendes ${o.mandatory ? 'Pflichtangebot' : 'Übernahmeangebot'}: ${esc(o.bidderName ?? '')} bietet ${eur(o.price)} je Aktie von ${esc(o.targetName ?? '')}, noch ${int(o.daysLeft)} ${plural(o.daysLeft, 'Handelstag', 'Handelstage')}.</span></p>` : '';
  return `${pubHeroHtml({ symbol: h.symbol, name: h.name, sector: h.sector, sectorName: h.sectorName, mark: h.mark, hq: h.hq, employees: staff(h), listed: true, player: !!h.founder, mcap: h.mcap, w10: (h.indices ?? []).some((w) => w.id === 'WIBO10'), desc: storyShortHtml(d.story, h.desc),
    badges: [[h.symbol], h.founder ? [`Spielerfirma von ${h.founder}`] : null, h.listed ? (h.index ? [h.index] : null) : ['nicht mehr notiert', 'short']],
    kpis: [KPI.price(h.last, h.change, { listed: h.listed, spark: (d.price?.series ?? []).slice(-20).map((x) => x[1]), go: go('aktie') }), KPI.mcap(h.mcap, k.pe ? `KGV ${num(k.pe, 1)}, Branche ${num(k.sectorPe, 0)}` : '', { go: go('aktie') }), KPI.profit(q, { go: go('zahlen'), none: 'noch kein Bericht' }), KPI.rating(h.rating, h.outlook, { go: go('zahlen') })] }, { h: 'h1', at: 'prt' })}${gone}${offer}`;
}

// ---------------------------------------------------------------- Überblick
function storyFold(d) {
  const st = d.story;
  return st ? F('story', 'Geschichte und Geschäftsmodell', storyBodyHtml(st), { id: 'prtStory', st: `gegründet ${esc(d.head.founded ?? '')} ${storyBadge(st)}` }) : null;
}
function fazitFold(d) {
  const f = d.fazit;
  if (!f) return null;
  const badge = f.by === 'ki' ? '<span class="ki-badge" title="Vom Sprachmodell aus den Zahlen dieser Seite formuliert">KI</span>' : '<span class="prt-by" title="Aus den Zahlen dieser Seite zusammengesetzt (ohne Sprachmodell)">Vorlage</span>';
  return F('fazit', 'Analystenfazit', `<div aria-live="polite"><p class="prt-fz">${esc(f.text)}</p>
    ${f.pending ? '<p class="muted prt-wait">Ein ausführlicheres Fazit wird gerade formuliert …</p>' : ''}
    <p class="muted">Zusammenfassung der Zahlen im Spiel – keine Kauf- oder Verkaufsempfehlung und kein Kursziel.</p></div>`, { id: 'prtFazit', st: `Einordnung aus den Zahlen ${badge}` });
}
function overviewHtml(d) {
  const k = d.kpi ?? {}, h = d.head, x = d.facts, st = d.strategy, q = (d.price?.cmp ?? []).find((c) => c.key === 'q');
  return `${flowLead(flowOf(d), { rev: k.revLabel ?? 'Umsatz', none: Number.isFinite(k.nextEarningsIn) ? inT(k.nextEarningsIn) : 'mit dem nächsten Bericht',
    sub: Number.isFinite(k.margin) ? `Von 100 € ${esc(k.revLabel ?? 'Umsatz')} bleiben im Jahr ${num(k.margin * 100, 1)} € Gewinn.` : '',
    facts: [st?.kind ? ['Strategie', esc(st.label), st.umbau ? 'Umbau läuft' : esc(st.phaseLabel !== st.label ? st.phaseLabel ?? '' : '')] : ['Bonität', esc(h.rating ?? '–'), h.outlook ? `Ausblick ${esc(h.outlook)}` : ''], ['Kurs im Quartal', Number.isFinite(q?.stock) ? pct(q.stock, 1) : null, Number.isFinite(q?.index) ? `${esc(d.price.indexName)} ${pct(q.index, 1)}` : '', dirCls(q?.stock)], ['Dividende', frac(k.divYield, 1), 'vom Kurs im Jahr'], h.listed ? ['Nächste Zahlen', inT(k.nextEarningsIn)] : null] })}
    ${foldsHtml([['', [fazitFold(d), x ? F('facts', 'Steckbrief', factCardHtml(x, { head: false, cls: 'sb-wide' }), { st: x.ceo?.name ? `Vorstand ${esc(x.ceo.name)}` : '' }) : null, storyFold(d),
      F('ort', 'Standort', siteHtml({ sym: h.symbol, name: h.name, sector: h.sector, hq: h.hq }), { st: esc(h.hq ?? '') })]]])}`;
}

// ---------------------------------------------------------------- Kennzahlen
function figuresHtml(d) {
  const k = d.kpi;
  const qs = d.quarters ?? [];
  if (!k) return lead({ id: '', say: 'Für diese Firma liegen keine Kennzahlen vor.' });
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
  const years = (d.years ?? []).length ? `<div class="scroll-x prt-tw"><table class="prt-t"><thead><tr><th scope="col">Zeitraum</th><th scope="col" class="num">${rl} €</th><th scope="col" class="num">Gewinn €</th><th scope="col" class="num">Marge</th><th scope="col" class="num">Gewinn je Aktie</th><th scope="col" class="num">Dividende${anyEst ? '*' : ''}</th><th scope="col" class="num">Nettoschulden / EBITDA</th></tr></thead>
    <tbody>${d.years.map((y) => `<tr><th scope="row">${esc(y.label)}</th><td class="num">${mio(y.revenue)}</td><td class="num">${mio(y.netIncome, 1)}</td><td class="num">${frac(y.margin, 1)}</td><td class="num">${epsEur(y.eps)}</td><td class="num">${dv(y)}</td><td class="num">${Number.isFinite(y.lev) ? `${num(y.lev, 2)}×` : dash}</td></tr>`).join('')}</tbody></table></div>` : '';
  const note = `<p class="muted">${anyEst ? '* Mit „≈“ markierte Dividenden sind geschätzt (Gewinn je Aktie × heutige Ausschüttungsquote) – für diese älteren Quartale ist die tatsächliche Ausschüttung nicht gespeichert. ' : 'Dividende: je Aktie für das Quartal erklärt und am Ex-Tag ausgezahlt. '}${k.revKind === 'ertraege' ? 'Bei Banken und Zahlungsdiensten stehen statt Umsatz die Erträge (Zins- und Provisionsüberschuss); die Marge bezieht sich darauf. ' : k.revKind === 'beitraege' ? 'Bei Versicherungen stehen statt Umsatz die Beitragseinnahmen; die Marge bezieht sich darauf. ' : ''}KGV am Tag der Zahlen (Schlusskurs / Gewinn der letzten vier Quartale). Bilanzwerte gibt es erst für Stichtage im Spiel.</p>`;
  const [hit, of] = beats(qs), gd = d.guidance?.guidance, last = qs.at(-1), bonds = d.bonds ?? [], b0 = bonds[0];
  return `${lead({ id: '', say: bold1(epsSentence(qs)), sub: of > 1 ? `In ${int(hit)} von ${int(of)} Quartalen lag der Gewinn über der Erwartung.` : '', pic: epsColumns(qs, d.head.listed ? k.consensus : null),
    facts: [['Umsatz im Jahr'.replace('Umsatz', k.revLabel ?? 'Umsatz'), geld(k.revenueTTM * 1e6)], ['Gewinn im Jahr', geld(k.netIncomeTTM)], ['Nettomarge', frac(k.margin, 1)], k.bank ? ['Eigenkapitalquote', frac(k.eqRatio, 1)] : [k.netDebt < 0 ? 'Nettokasse' : 'Nettoschulden', Number.isFinite(k.netDebt) ? geld(Math.abs(k.netDebt)) : null]] })}
    ${foldsHtml([['', [
      F('kpi', 'Kennzahlen', now, { st: `KGV ${Number.isFinite(k.pe) ? num(k.pe, 1) : 'n. a.'} · Marge ${frac(k.margin, 1)}` }),
      F('quart', 'Quartale', `<div class="prt-minis">${minis}</div>
        <div class="scroll-x prt-tw"><table class="prt-t"><thead><tr><th scope="col">Quartal</th><th scope="col" class="num">${rl} €</th><th scope="col" class="num">Gewinn €</th><th scope="col" class="num">Marge</th><th scope="col" class="num">Gewinn je Aktie</th><th scope="col" class="num">ggü. Erwartung</th><th scope="col" class="num">KGV</th><th scope="col" class="num">Dividende${anyEst ? '*' : ''}</th><th scope="col" class="num">Nettoschulden €</th><th scope="col" class="num">ND / EBITDA</th><th scope="col">Rating</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="11" class="muted">Noch keine Quartalszahlen.</td></tr>'}</tbody></table></div>${note}`, { st: last ? `${int(qs.length)} bis ${esc(last.label)}` : 'noch keine' }),
      F('years', 'Jahreswerte', years, { st: d.years?.length ? nOf(d.years.length, 'Jahr', 'Jahre') : '' }),
      d.guidance ? F('guide', 'Prognose und Investorentag', guideHtml(d.guidance, { heading: false }), { st: gd ? `${eur(gd.lo)} bis ${eur(gd.hi)} je Aktie` : '' }) : null,
      F('bonds', 'Unternehmensanleihen', bondsHtml(bonds), { st: b0 ? `${nOf(bonds.length, 'Anleihe', 'Anleihen')}${Number.isFinite(b0.yield) ? ` · ${num(b0.yield, 1)} % Rendite` : ''}` : '' }),
    ]]])}`;
}
const bondsHtml = (l) => (l.length ? `<div class="scroll-x prt-tw"><table class="prt-t"><thead><tr><th scope="col">Anleihe</th><th scope="col" class="num">Kupon</th><th scope="col" class="num">Kurs</th><th scope="col" class="num">Rendite</th><th scope="col">Fälligkeit</th><th scope="col">Status</th></tr></thead><tbody>${l.map((b) => `<tr><th scope="row">${esc(b.name)} <small class="muted">${esc(b.symbol)}</small></th><td class="num">${num(b.coupon, 3)} %</td><td class="num">${num(b.last, 2)}</td><td class="num">${Number.isFinite(b.yield) ? `${num(b.yield, 2)} %` : dash}</td><td>${b.fixed ? (b.matDay ? `${esc(dayLbl(b.matDay))}${Number.isFinite(b.matIn) && b.status === 'läuft' ? ` <small class="muted">in ${int(b.matIn)} T.</small>` : ''}` : dash) : `rollierend, ${num(b.maturity, 1)} J. Restlaufzeit`}</td><td>${esc(b.status)}</td></tr>`).join('')}</tbody></table></div>` : '');

// ---------------------------------------------------------------- Kurs
/** ein Satz zum Kurs: Aktie gegen den Index über den längsten vorliegenden Zeitraum (rein) */
function priceSentence(p) {
  const c = [...(p.cmp ?? [])].reverse().find((x) => Number.isFinite(x.stock) && Number.isFinite(x.index)) ?? p.cmp?.find((x) => Number.isFinite(x.stock));
  if (!c) return ['Für einen Kursvergleich ist die Aktie noch zu jung.', ''];
  const w = (v) => `${num(Math.abs(v), 1)} % ${v >= 0 ? 'gewonnen' : 'verloren'}`, gap = c.stock - c.index;
  return [`Die Aktie hat <b>${w(c.stock)}</b> (${esc(c.label)}).`, Number.isFinite(c.index) ? `Der ${esc(p.indexName)} hat in dieser Zeit ${w(c.index)}, die Aktie lief also ${Math.abs(gap) < 1 ? 'etwa gleich' : gap > 0 ? 'besser' : 'schlechter'}.` : ''];
}
function stockHtml(d) {
  const p = d.price, o = d.owners, L = o?.lending;
  const cmpRows = [['Aktie', 'stock'], [p.indexName, 'index'], [`Branche (Ø ${int(p.sectorCount)} Werte)`, 'sector']]
    .map(([l, k]) => `<tr${k === 'stock' ? ' class="prt-self"' : ''}><th scope="row">${esc(l)}</th>${p.cmp.map((c) => `<td class="num">${signed(c[k], 1)}</td>`).join('')}</tr>`).join('');
  const hl = (x) => (x ? `${eur(x.low)} – ${eur(x.high)}` : dash);
  const pos = p.year && Number.isFinite(d.head.last) && p.year.high > p.year.low ? ((d.head.last - p.year.low) / (p.year.high - p.year.low)) * 100 : null;
  const [say, sub] = priceSentence(p), dk = d.desk, ana = d.analyses ?? [], deals = dk?.deals?.rows?.length ?? 0;
  return `${lead({ id: '', say, sub, pic: `<figure class="prt-chart"><div class="prt-svg" data-chart="price" role="img" aria-label="Kursverlauf der letzten ${int(p.series.length)} Handelstage"></div><figcaption>Schlusskurse in Euro, ${int(p.series.length)} Handelstage</figcaption></figure>` }).replace('sx-lead', 'sx-lead wide')}
    ${foldsHtml([['', [
      F('cmp', 'Vergleich mit Index und Branche', `<div class="scroll-x prt-tw"><table class="prt-t prt-cmp"><thead><tr><th scope="col">Zeitraum</th>${p.cmp.map((c) => `<th scope="col" class="num">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${cmpRows}</tbody></table></div>
        <figure class="prt-chart prt-chart-s"><figcaption class="muted">Verlauf, Start = 100: <span class="prt-lg prt-lg-a">Aktie</span> <span class="prt-lg prt-lg-i">${esc(p.indexName)}</span> <span class="prt-lg prt-lg-s">Branche</span></figcaption><div class="prt-svg" data-chart="cmp" role="img" aria-label="Aktie, Index und Branche im Vergleich, Start gleich 100"></div></figure>`, { st: esc(p.indexName ?? '') }),
      F('range', 'Spannen und Schwankung', kv([
        [`Spanne Spieljahr (${int(p.yearDays)} Tage)`, hl(p.year)],
        [`Spanne Saison (${int(p.seasonDays)} Tage)`, hl(p.season)],
        pos !== null ? ['Lage in der Jahresspanne', `<span class="prt-range" aria-hidden="true"><i style="left:${pos.toFixed(1)}%"></i></span> ${num(pos, 0)} %`] : null,
        ['Schwankung (Tagesschlüsse)', Number.isFinite(p.vola) ? `${frac(p.vola, 0)} p. a.` : dash],
        Number.isFinite(p.volaNow) ? ['Volatilität aktuell', `${frac(p.volaNow, 0)} p. a.`] : null,
      ]), { st: hl(p.year) }),
      F('peers', 'Wettbewerber der Branche', peersHtml(d), { st: d.peers.length ? nOf(d.peers.length, 'Firma', 'Firmen') : 'keine' }),
      F('owners', 'Aktionäre', ownersHtml(o), { st: o ? `${num(o.freeFloat, 0)} % Streubesitz` : 'keine mehr' }),
      F('lend', 'Leerverkauf und Leihe', lendHtml(o), { st: L ? `${num(o.shortPct, 2)} % leerverkauft${L.hardToBorrow ? ', schwer leihbar' : ''}` : '' }),
      dk ? F('dealings', "Directors' Dealings", dealsHtml(dk.deals, { portrait: true }), { st: deals ? nOf(deals, 'Geschäft', 'Geschäfte') : 'keine Geschäfte' }) : null,
      dk ? F('short', 'Leerverkäufer-Studien', shortsHtml(dk.shorts, dk.houses, { portrait: true }), { st: nOf(dk.shorts?.length ?? 0, 'Studie', 'Studien') }) : null,
      F('ana', 'Analysen der Spieler', ana.length ? `<ul class="prt-news">${ana.map((a) => `<li><span class="prt-tone ${a.dir === 'up' ? 'up' : 'down'}" aria-hidden="true"></span><div><p class="prt-nt"><b>${esc(a.name)}</b>: erwartet, dass der Kurs ${esc(DIR[a.dir] ?? a.dir)} <small class="muted">${a.status === 'open' ? `läuft bis ${esc(dayLbl(a.endDay))}` : a.hit === true ? 'eingetroffen' : a.hit === false ? 'nicht eingetroffen' : esc(a.status)}</small></p><p>${esc(a.text)}</p></div></li>`).join('')}</ul>` : '', { st: nOf(ana.length, 'Analyse', 'Analysen') }),
    ]]])}`;
}

// ---------------------------------------------------------------- Aktionäre und Leihe
function ownersHtml(o) {
  if (!o) return '<p class="muted">Die Aktie ist nicht mehr notiert – es gibt keine Aktionäre und keine Wertpapierleihe mehr.</p>';
  const major = o.major.length
    ? `<div class="scroll-x prt-tw"><table class="prt-t"><thead><tr><th scope="col">Großaktionär</th><th scope="col" class="num">Anteil</th><th scope="col" class="num">Meldeschwelle</th></tr></thead><tbody>${o.major.map((m) => `<tr><th scope="row">${esc(m.name)}${m.rival ? ' <span class="ki-badge" title="Computergesteuerter Rivale">KI</span>' : ''}</th><td class="num">${num(m.pct, 2)} %</td><td class="num">${Number.isFinite(m.level) ? `${num(m.level, 0)} %` : dash}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="muted">Kein Spieler hält 3 % oder mehr – keine meldepflichtigen Beteiligungen.</p>';
  const top = o.top.length
    ? `<ol class="prt-top">${o.top.map((h) => `<li><span>${esc(h.name)}</span><span class="num">${int(h.qty)} St. · ${num(h.pct, 3)} %</span></li>`).join('')}</ol>`
    : '<p class="muted">Derzeit hält kein Spieler Aktien im Hauptdepot.</p>';
  return `<div class="prt-two">
      <div><h3 class="prt-h3">Struktur</h3>${kv([
        ['Streubesitz', `${num(o.freeFloat, 1)} %`],
        ['Spieler gesamt', `${num(o.playersPct, 2)} %`],
        ['Meldeschwellen', o.thresholds.map((t) => `${t} %`).join(' · ')],
        Number.isFinite(o.offerAt) ? ['Pflichtangebot ab', `${num(o.offerAt, 0)} %`] : null,
        o.control ? ['Beherrscht von', esc(o.control.name)] : null,
      ])}${major}</div>
      <div><h3 class="prt-h3">Größte Anteilseigner (Spieler)</h3>${top}</div></div>`;
}
function lendHtml(o) {
  if (!o) return '';
  const L = o.lending, util = L ? Math.min(100, L.util * 100) : 0;
  return kv([
    ['Short-Quote', `${num(o.shortPct, 3)} % <small class="muted">(${int(o.shortQty)} St.)</small>`],
    L ? ['Leihpool', `${int(L.used)} von ${int(L.pool)} St. verliehen`] : null,
    L ? ['Auslastung', `<span class="prt-meter" aria-hidden="true"><i class="${util > 90 ? 'hot' : util > 60 ? 'warm' : ''}" style="width:${util.toFixed(1)}%"></i></span> ${num(util, 1)} %${L.hardToBorrow ? ' <span class="badge-s short">schwer leihbar</span>' : ''}`] : null,
    L ? ['Leihzins', `${frac(L.rate, 1)} p. a.`] : null,
    L && L.recalled > 0 ? ['Zurückgerufen', frac(L.recalled, 0)] : null,
  ]);
}

// ---------------------------------------------------------------- Firma
const CAP_KINDS = new Set(['capitalIncrease', 'buyback', 'split', 'reverseSplit', 'spinoff']);
const DEAL_KINDS = new Set(['takeover', 'merger', 'mandatory', 'delist']);
/** Produkte & Forschung (npcproducts.js): Marken, angekündigte Termine, letzte Ereignisse */
function productsHtml(d) {
  const p = d.products;
  if (!p || (!p.products?.length && !p.pending?.length && !p.recent?.length)) return '';
  const brands = (p.products ?? []).map((x) => esc(typeof x === 'string' ? x : x?.name ?? '')).filter(Boolean).join(', ');
  const next = (p.pending ?? []).map((x) => `<li><b>${esc(x.label)}</b> „${esc(x.name)}“ · ${x.daysLeft <= 0 ? 'heute' : `in ${int(x.daysLeft)} Handelstagen`} · Erfolgschance ${frac(x.probability, 0)}</li>`).join('');
  const last = (p.recent ?? []).map((x) => `<li><span class="muted">${esc(dayLbl(x.day))} ·</span> <span class="${x.ok ? 'up' : 'down'}">${x.ok ? 'Erfolg' : 'Rückschlag'}</span> ${esc(x.title)}</li>`).join('');
  return `
    ${brands ? `<p>Bekannte Produkte und Marken: ${brands}.</p>` : ''}
    ${next ? `<h3 class="h4">Angekündigte Termine</h3><ul class="plain">${next}</ul>` : ''}
    ${last ? `<h3 class="h4">Zuletzt</h3><ul class="plain">${last}</ul>` : ''}`;
}

/** Beschlüsse, Kapitalmaßnahmen und Übernahmen */
function resolutionsHtml(d) {
  const items = d.chronicle?.items ?? [];
  const list = (kinds, empty) => { const arr = items.filter((e) => kinds.has(e.kind)); return arr.length ? `<ul class="prt-list">${arr.slice(0, 8).map((e) => `<li><time>${esc(dayLbl(e.day))}</time> ${esc(e.title)}</li>`).join('')}</ul>` : `<p class="muted">${esc(empty)}</p>`; };
  const agm = d.agm.length
    ? d.agm.map((m) => `<div class="prt-agm"><p><b>Hauptversammlung</b> <small class="muted">${esc(m.endsAt ? dateY(m.endsAt) : '')} · ${int(m.voters)} Spieler abgestimmt</small></p>
      <ul class="prt-list">${m.results.map((r) => `<li><span class="${r.ok ? 'up' : 'down'}">${r.ok ? 'angenommen' : 'abgelehnt'}</span> ${esc(r.title)} <small class="muted">${num(r.share, 1)} % Ja</small></li>`).join('')}</ul></div>`).join('')
    : '<p class="muted">Noch keine Hauptversammlung mit Beschlüssen im Spiel.</p>';
  const open = d.agmOpen.length ? `<p>Laufende Hauptversammlung: ${d.agmOpen.map((m) => esc(m.items.join(', '))).join('; ')}</p>` : '';
  const split = d.split?.pending ? `<p>Angekündigt: ${esc(d.split.pending.reverse ? 'Zusammenlegung' : 'Aktiensplit')} ${esc(d.split.pending.label)} ${esc(dayLbl(d.split.pending.day))}.</p>` : '';
  return `<div class="prt-two"><div><h3 class="prt-h3">Hauptversammlungen und Beschlüsse</h3>${open}${agm}</div>
      <div><h3 class="prt-h3">Splits, Kapitalmaßnahmen, Rückkäufe</h3>${split}${list(CAP_KINDS, 'Keine Kapitalmaßnahmen verzeichnet.')}
        <h3 class="prt-h3">Übernahmen und Fusionen</h3>${list(DEAL_KINDS, 'Keine Übernahmen oder Fusionen verzeichnet.')}</div></div>`;
}
/** Was den Gewinn bewegt: Wirkung von Öl, Gas, Dollar und Leitzins je üblicher Schwankung; stärkste zuerst */
function driversOf(s = {}) {
  const rate = Math.abs(s.rate ?? 0) >= 0.001 ? s.rate : s.rateEps ?? 0;
  return [['Ölpreis +10\u00a0%', (s.oil ?? 0) * 10], ['Gaspreis +10\u00a0%', (s.gas ?? 0) * 10], ['Dollar +10\u00a0%', (s.fx ?? 0) * 10], ['Leitzins +1 Punkt', rate * 100]]
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
}
function companyHtml(d) {
  const h = d.head, st = d.strategy, pr = d.products, D = driversOf(d.env?.sens), [n0, v0] = D[0], max = Math.max(1e-9, ...D.map(([, v]) => Math.abs(v))), any = Math.abs(v0) >= 0.05, gdp = d.env?.sens?.gdp;
  const next = pr?.pending?.[0], fd = d.firmDepth, last = d.agm?.[0], pol = d.env?.policy ?? [];
  const say = any ? `Am stärksten hängt der Gewinn am ${esc(n0.split(' ')[0].replace('Dollar', 'Dollarkurs'))}: ${esc(n0.slice(n0.indexOf(' ') + 1))} bedeuten <b class="${dirCls(v0)}">${pct(v0, 1)}</b> Gewinn.` : 'Öl, Gas, Dollar und Zinsen bewegen den Gewinn dieser Firma <b>kaum</b>.';
  return `${lead({ id: '', say, sub: Number.isFinite(gdp) ? `Auf die Konjunktur reagiert die Branche ${num(gdp, 1)}-mal so stark wie der ganze Markt.` : '',
    pic: !any ? '' : bars(D.map(([l, v]) => ({ l: esc(l), v: Math.abs(v) < 0.05 ? 'kaum' : pct(v, 1), p: (Math.abs(v) / max) * 100, cls: Math.abs(v) < 0.05 ? '' : v > 0 ? 'ok' : 'bad' })), { label: 'Wirkung auf den Gewinn', cap: 'Änderung des Gewinns, wenn sonst alles gleich bleibt' }),
    facts: [['Mitarbeitende', staff(h) != null ? int(staff(h)) : null], ['Gegründet', h.founded ? esc(h.founded) : null], ['Börsengang', h.ipo ? esc(dayLbl(h.ipo.day ?? 0)) : 'vor Spielbeginn', Number.isFinite(h.ipo?.price) ? `zu ${eur(h.ipo.price)}` : ''], ['Ministerium', d.env?.ministry ? esc(d.env.ministry) : null]] })}
    ${foldsHtml([['', [
      st ? F('strat', 'Strategie und Vorstand', stratHtml(st, { heading: false }), { st: [st.label, st.ceo?.name].filter(Boolean).map(esc).join(' · ') }) : null,
      F('products', 'Produkte und Forschung', productsHtml(d), { st: next ? `${esc(next.label)} ${esc(inT(next.daysLeft))}` : nOf(pr?.products?.length ?? 0, 'Marke', 'Marken') }),
      firmDepthSecHtml(d, (k, t, b) => F(k, t, b, { st: [nOf(fd?.products?.length ?? 0, 'Produkt', 'Produkte'), fd?.share ? `${frac(fd.share.now, 1)} Marktanteil` : ''].filter(Boolean).join(' · ') })),
      F('env', 'Politik, Zins und Energie', envHtml(d), { st: pol.length ? nOf(pol.length, 'Gesetz wirkt', 'Gesetze wirken') : '' }),
      F('agm', 'Beschlüsse, Kapital und Übernahmen', resolutionsHtml(d), { st: d.agmOpen?.length ? 'Hauptversammlung läuft' : last ? `letzte Versammlung ${esc(last.endsAt ? dateY(last.endsAt) : '')}` : '' }),
    ]]])}`;
}

// ---------------------------------------------------------------- Nachrichten und Stimmung
const toneOf = (n) => (n.sentiment > 0.1 ? 'up' : n.sentiment < -0.1 ? 'down' : 'flat');
const TONE = { up: 'eher positiv', down: 'eher negativ', flat: 'neutral' };
const NEWS_MAX = 5;
function newsTabHtml(d) {
  const all = d.news ?? [], n = all.length, cnt = (k) => all.filter((x) => toneOf(x) === k).length, up = cnt('up'), down = cnt('down');
  const row = (x) => `<li><button type="button" class="prt-nrow" data-prt-act="news" data-id="${esc(x.id ?? '')}"><span class="prt-tone ${toneOf(x)}" role="img" aria-label="${TONE[toneOf(x)]}"></span><span><b>${esc(x.title)}</b><small class="muted">${esc(x.ts ? dateY(x.ts) : '')}${x.source ? ` · ${esc(x.source)}` : ''}</small></span></button></li>`;
  const list = (l) => `<ul class="prt-news">${l.map(row).join('')}</ul>`;
  const press = !d.head?.founder && Array.isArray(d.npcPress) ? d.npcPress : null, calls = d.desk?.calls, c0 = calls?.list?.[0];
  const chr = (d.chronicle?.items ?? []).filter((e) => e.kind !== 'earnings' && e.kind !== 'warning');
  const say = !n ? 'Zu dieser Firma gibt es gerade keine Meldungen.' : `<b>${int(n)}</b> ${plural(n, 'Meldung', 'Meldungen')}, davon ${up || down ? [up ? `<b class="up">${int(up)} positiv</b>` : '', down ? `<b class="down">${int(down)} negativ</b>` : ''].filter(Boolean).join(' und ') : 'keine mit klarer Richtung'}.`;
  const bar = (l, v, cls) => ({ l, v: int(v), p: (v / n) * 100, cls });
  return `${lead({ id: '', say, pic: n ? bars([bar('Eher positiv', up, 'ok'), bar('Neutral', n - up - down, ''), bar('Eher negativ', down, 'bad')], { label: 'Stimmung der Meldungen' }) : '' })}
    ${n ? `<section class="card prt-newsbox"><h2 class="card-h">Wichtigste Meldungen</h2>${list(all.slice(0, NEWS_MAX))}</section>` : ''}
    ${foldsHtml([['', [
      n > NEWS_MAX ? F('more', 'Weitere Meldungen', list(all.slice(NEWS_MAX)), { st: nOf(n - NEWS_MAX, 'Meldung', 'Meldungen') }) : null,
      press ? F('press', 'Mitteilungen', npcPressListHtml(press), { st: press[0] ? `zuletzt: ${esc(press[0].kindLabel ?? '')}` : 'noch keine' }) : null,
      calls ? F('call', 'Telefonkonferenz zu den Zahlen', callsHtml(d.symbol, calls, { portrait: true }), { st: c0 ? `zuletzt zu ${esc(c0.quarter ?? '')}` : 'noch keine' }) : null,
      F('chron', 'Chronik', chronicleHtml({ items: chr.slice(0, 14), total: chr.length }, { limit: 14, heading: '', empty: 'Noch keine Ereignisse verzeichnet.' }), { st: chr.length ? nOf(chr.length, 'Ereignis', 'Ereignisse') : 'noch leer' }),
      F('sector', 'Aus der Branche', d.sectorNews?.length ? `<ul class="prt-list">${d.sectorNews.map((x) => `<li><span class="prt-tone sm ${toneOf(x)}" role="img" aria-label="${TONE[toneOf(x)]}"></span> ${esc(x.title)}</li>`).join('')}</ul>` : '', { st: nOf(d.sectorNews?.length ?? 0, 'Meldung', 'Meldungen') }),
    ]]])}`;
}
/** Umfeld: Zins, Konjunktur, Energie, Gesetze */
function envHtml(d) {
  const e = d.env ?? {};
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
  return `${env}${policy}`;
}

// ---------------------------------------------------------------- Wettbewerber
function peersHtml(d) {
  const rows = [d.self, ...d.peers];
  if (!d.peers.length) return '<p class="muted">Keine weiteren notierten Firmen in dieser Branche.</p>';
  const best = (k, hi = true) => { const v = rows.map((r) => r[k]).filter(Number.isFinite); return v.length ? (hi ? Math.max(...v) : Math.min(...v)) : null; };
  const mark = (r, k, hi = true) => (Number.isFinite(r[k]) && r[k] === best(k, hi) ? ' prt-best' : '');
  const tr = (r, self) => `<tr class="${self ? 'prt-self' : ''}"><th scope="row"><span class="prt-peer">${logo(r.symbol, { size: 20, name: r.name })}<span><b>${esc(r.symbol)}</b> <small class="muted">${esc(r.name)}</small></span></span></th>
    <td class="num">${eur(r.last)}</td><td class="num">${compact(r.mcap)}</td><td class="num${mark(r, 'pe', false)}">${Number.isFinite(r.pe) ? num(r.pe, 1) : 'n. a.'}</td>
    <td class="num">${mio(r.revenue)}${r.revKind && r.revKind !== 'umsatz' ? `<sup class="prt-rk" title="${r.revKind === 'beitraege' ? 'Beitragseinnahmen' : 'Erträge (Zins- und Provisionsüberschuss)'}">${r.revKind === 'beitraege' ? 'B' : 'E'}</sup>` : ''}</td><td class="num${mark(r, 'margin')}">${frac(r.margin, 1)}</td><td class="num${mark(r, 'growth')}">${frac(r.growth, 1)}</td>
    <td class="num${mark(r, 'divYield')}">${frac(r.divYield, 2)}</td><td class="num${mark(r, 'lev', false)}">${Number.isFinite(r.lev) ? `${num(r.lev, 2)}×` : dash}</td>
    <td>${r.rating ? esc(r.rating) : dash}</td><td class="num">${signed(r.perfQ, 1)}</td></tr>`;
  return `
    <div class="scroll-x prt-tw"><table class="prt-t prt-peers"><thead><tr><th scope="col">Firma</th><th scope="col" class="num">Kurs</th><th scope="col" class="num">Börsenwert €</th><th scope="col" class="num">KGV</th><th scope="col" class="num">Umsatz € (4 Q.)</th><th scope="col" class="num">Marge</th><th scope="col" class="num">Wachstum</th><th scope="col" class="num">Div.-Rendite</th><th scope="col" class="num">ND / EBITDA</th><th scope="col">Rating</th><th scope="col" class="num">Quartal</th></tr></thead>
    <tbody>${tr(d.self, true)}${d.peers.map((r) => tr(r, false)).join('')}</tbody></table></div>
    <p class="muted">Hervorgehoben: jeweils bester Wert der Gruppe (niedrigstes KGV und geringste Verschuldung, sonst höchster Wert).${rows.some((r) => r.revKind && r.revKind !== 'umsatz') ? ' E = Erträge (Banken), B = Beitragseinnahmen (Versicherungen) statt Umsatz.' : ''}</p>`;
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
    const w = forceW ?? Math.max(280, Math.min(1000, box.clientWidth || 720));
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
    const w = forceW ?? Math.max(280, Math.min(1080, cb.clientWidth || 420));
    const from = p.series[0]?.[0] ?? d.day;
    cb.innerHTML = lineSvg([{ pts: norm(p.sector, from), cls: 's' }, { pts: norm(p.index, from), cls: 'i' }, { pts: norm(p.series, from), cls: 'a' }], { w, h: w > 600 ? 210 : 170, base: 100, xLbl: dayLbl, yFmt: (v) => num(v, 0) });
  }
}
