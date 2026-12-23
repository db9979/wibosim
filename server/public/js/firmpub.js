// Öffentliche Ansicht einer Spielerfirma (Unternehmensansicht der Aktie und – für Startups – als Dialog aus der
// Unternehmer-Rangliste). Gestaltet wie das Firmenporträt: Kopf mit Logo, Branche, Stand und Gründer, Kacheln mit
// öffentlichen Zahlen, dann Abschnitte (Produkte, Meilensteine, Glaubwürdigkeit, Meldungen, Aktionärsbrief,
// Hauptversammlung und Investorentag, Inhaber). Grundlage ist allein die öffentliche Firmenansicht des Servers
// (firmInfo: head, play, ctl, depth, info) – Insiderzahlen, Kasse und Budget kommen dort gar nicht an.
import { S } from './state.js';
import { request } from './net.js';
import { toast, openModal } from './ui.js';
import { esc, int, num, frac, player, date } from './util.js';
import { logo, markSvg, noteMark } from './logos.js';
import { icon } from './icons.js';
import { art } from './art.js';
import { dayLbl } from './days.js';
import { mio, sPct } from './firmfmt.js';
import { publicCtlHtml } from './firmctl.js';
import { publicInfoHtml } from './firminfo.js';
import { publicP1Html } from './firmpaket1.js';   // Paket 1: Patente, Großkunden, Aktionärsanträge, Telefonkonferenz
import { plusPubHtml } from './firmplus.js';   // [Paket Strategie] Verantwortung, Tarif, Ausland, Töchter
import { growthPubHtml } from './firmgrowth.js';   // Wachstum über Saisons
import { legacyPubHtml } from './firmlegacy.js';   // [Vermächtnis] Tradition und Chronik
import { netPubHtml } from './firmnet.js';   // Liefernetz, Mentor, Wirtschaftsrat
import { hqFigHtml } from './karte.js';   // Firmensitz als Bild mit Lageplan
import { texteHtml } from './firmtexte.js';   // Paket 4: freigegebene Texte des Vorstands

const STATUS = { startup: 'nicht notiert', ipo: 'Zeichnung läuft', listed: 'börsennotiert', closed: 'beendet' };
const ADHOC_ST = { open: ['offen', ''], covered: ['gedeckt', 'up'], uncovered: ['nicht gedeckt', 'down'], void: ['gegenstandslos', ''] };
const tile = (sym, name, o, size) => `<svg class="tlogo firm-logo" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true" focusable="false">${markSvg(sym, name, o)}</svg>`;
const sec = (id, title, body, sub = '') => (body ? `<section class="fpb-sec" id="fpb-${esc(id)}" aria-labelledby="fpb-${esc(id)}-h"><h3 class="fpb-h" id="fpb-${esc(id)}-h">${title}${sub ? ` <small class="muted">${sub}</small>` : ''}</h3>${body}</section>` : '');
const kpi = (label, val, small = '') => `<div class="fpb-kpi"><small>${esc(label)}</small><b>${val}</b>${small ? `<small class="muted">${small}</small>` : ''}</div>`;
const GRADE_CLS = (g) => (/^A/.test(g) ? 'g-a' : /^B/.test(g) ? 'g-b' : /^C/.test(g) ? 'g-c' : 'g-d');

/** Glaubwürdigkeit als Balken mit Verlauf (auch im eigenen Bereich „Kapitalmarkt“) */
export function credBarHtml(cred, { id = 'fpbCred' } = {}) {
  if (!cred) return '';
  const v = Math.max(0, Math.min(100, cred.v ?? 0));
  const tone = v >= 75 ? 'good' : v >= 55 ? 'mid' : 'bad';
  const hist = cred.hist ?? [];
  return `<div class="fpb-cred" id="${esc(id)}">
    <div class="fpb-meter ${tone}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${int(v)}" aria-label="Glaubwürdigkeit ${int(v)} von 100 (${esc(cred.label)})"><i style="width:${v}%"></i></div>
    <p class="small"><b>${int(v)}</b> von 100 – ${esc(cred.label)}${cred.misses ? ` · ${int(cred.misses)} verfehlte Prognose${cred.misses === 1 ? '' : 'n'}` : ''}</p>
    ${hist.length > 1 ? `<ol class="fpb-hist" aria-label="Verlauf je Quartal">${hist.map((h) => `<li class="${h.missed ? 'miss' : ''}" title="${esc(`${h.label}: ${h.v}${h.missed ? ', Prognose verfehlt' : ''}`)}"><i style="height:${Math.max(4, h.v)}%"></i><span>${esc(h.label.replace(/^Q(\d).*/, 'Q$1'))}</span></li>`).join('')}</ol>` : '<p class="muted small">Der Verlauf füllt sich mit jedem Quartalsbericht.</p>'}
  </div>`;
}
/** Quartalsnoten als Reihe (neueste zuerst) */
export function gradesRowHtml(grades, { max = 4 } = {}) {
  if (!grades?.length) return '';
  return `<ul class="fpb-grades plain">${grades.slice(0, max).map((g) => `<li><span class="fq-grade ${GRADE_CLS(g.grade)}" aria-label="Note ${esc(g.grade)}">${esc(g.grade)}</span><div><b>${esc(g.label)}</b><small>${esc((g.reasons ?? []).map((r) => (typeof r === 'string' ? r : r.t)).join(' · ') || 'ohne besondere Ereignisse')}</small></div></li>`).join('')}</ul>`;
}

function headHtml(f, sym) {
  const h = f.head ?? {};
  const listed = f.status === 'listed';
  if (h.mark) noteMark(sym, h.mark, h.sector);
  const mark = listed ? logo(sym, { size: 56, name: f.name, cls: 'fpb-logo' }) : tile(sym, f.name, { mark: h.mark, sector: h.sector }, 56);
  return `<header class="fpb-head">
    <div class="fpb-id">${mark}
      <div class="fpb-id-t"><p class="fpb-kicker">Spielerfirma · ${esc(h.sectorName ?? '')} <span class="badge-s${listed ? ' earn' : f.status === 'ipo' ? ' warn' : ''}">${esc(STATUS[f.status] ?? f.status)}</span></p>
        <h3 class="fpb-name">${esc(f.name)} <span class="fpb-sym">${esc(sym)}</span></h3>
        <p class="fpb-founder">${icon('rocket', { size: 14 })} gegründet von ${player(f.founder, { av: 24 })}${h.hq ? ` · Sitz ${esc(h.hq)}` : ''}${Number.isFinite(f.foundedAt) ? ` · seit ${esc(date(f.foundedAt))}` : Number.isFinite(f.foundedDay) ? ` · seit ${esc(dayLbl(f.foundedDay, { year: false }))}` : ''}</p></div></div>
    ${h.desc ? `<p class="fpb-desc">${esc(h.desc)}</p>` : ''}
  </header>`;
}
function kpisHtml(f) {
  const h = f.head ?? {}, q = h.quarters ?? [], a = q.at(-1);
  const listed = f.status === 'listed';
  const next = Number.isFinite(h.nextReportIn) ? (h.nextReportIn <= 0 ? 'heute' : `in ${int(h.nextReportIn)} T.`) : '–';
  const rev = a?.revenue != null ? `${num(a.revenue, 1)} Mio. €` : '–';
  const tiles = listed ? [
    kpi('Kurs', `${num(h.last)} €`, Number.isFinite(h.change) ? `<span class="${h.change >= 0 ? 'up' : 'down'}">${sPct(h.change)}</span> heute` : ''),
    kpi('Börsenwert', mio(h.mcap)),
    kpi(`Umsatz${a ? ` ${a.label}` : ''}`, rev),
    kpi('Bereinigtes Ergebnis', a?.op != null ? mio(a.op) : '–', a?.surprise != null ? `Überraschung ${sPct(a.surprise)}` : ''),
    kpi('Bonität', esc(h.rating ?? '–'), esc(h.outlook ?? '')),
    kpi('Mitarbeitende', Number.isFinite(h.employees) ? int(h.employees) : '–'),
    kpi('Gründergruppe', f.groupPct != null ? frac(f.groupPct, 1) : '–', Number.isFinite(f.lockUntil) && (S.market?.day ?? 0) < f.lockUntil ? `Haltefrist bis ${esc(dayLbl(f.lockUntil, { year: false }))}` : 'Haltefrist abgelaufen'),
    kpi('Nächste Zahlen', next),
  ] : [
    kpi(`Umsatz${a ? ` ${a.label}` : ''}`, rev, a ? '' : 'noch keine Zahlen'),
    kpi('Eigenkapital', h.equity != null ? mio(h.equity) : '–', 'laut Handelsregister'),
    kpi('Bonität', esc(h.rating ?? '–'), esc(h.outlook ?? '')),
    kpi('Mitarbeitende', Number.isFinite(h.employees) ? int(h.employees) : '–'),
    kpi('Quartalsberichte', int(h.reports ?? 0)),
    kpi('Nächste Zahlen', next),
  ];
  const max = Math.max(1, ...q.map((x) => x.revenue ?? 0));
  const bars = q.length > 1 ? `<ol class="fpb-rev" aria-label="Umsatz je Quartal">${q.map((x) => `<li title="${esc(`${x.label}: ${x.revenue != null ? `${num(x.revenue, 1)} Mio. €` : '–'}`)}"><i style="height:${Math.max(3, Math.round(((x.revenue ?? 0) / max) * 100))}%"></i><span>${esc(x.label.replace(/^Q(\d).*/, 'Q$1'))}</span></li>`).join('')}</ol>` : '';
  return `<div class="fpb-kpis">${tiles.join('')}</div>${bars}`;
}
function productsHtml(f) {
  const d = f.depth;
  if (!d) return '';
  const prods = d.products?.length ? `<ul class="fpb-prods plain">${d.products.map((p) => `<li><b>${esc(p.name)}</b><span class="badge-s">${esc(p.phase)}</span></li>`).join('')}</ul>` : '<p class="muted small">Noch kein eigenes Produkt am Markt – Produkte entstehen aus Projekten.</p>';
  const share = d.share ? `<div class="fpb-share"><div class="fpb-meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${num((d.share.now ?? 0) * 100, 1)}" aria-label="Marktanteil"><i style="width:${Math.min(100, Math.max(1, (d.share.now ?? 0) * 100 * 4))}%"></i></div><p class="small">Marktanteil in der Branche <b>${frac(d.share.now, 1)}</b>${d.share.rank ? ` · Platz ${int(d.share.rank)} von ${int(d.share.n)}` : ''}</p></div>` : '';
  const keys = d.keys?.length ? `<p class="small muted">Führung: ${d.keys.map((k) => `${esc(k.name)} (${esc(k.title)})`).join(', ')}</p>` : '';
  const proj = f.ctl?.projects?.length ? `<p class="small">In Arbeit: ${f.ctl.projects.map((x) => `${esc(x.name)} (${esc(x.stage)})`).join(', ')}</p>` : '';
  return sec('prod', 'Produkte und Marktanteil', `${prods}${share}${proj}${keys}`);
}
function milesHtml(f) {
  const m = f.depth?.miles ?? [];
  return sec('miles', 'Meilensteine', m.length ? `<ul class="fd-badges" aria-label="Meilensteine">${m.map((x) => `<li title="${esc(x.label)}">${art(x.art, { cls: 'fd-badge-art', label: x.label })}<span>${esc(x.label)}</span></li>`).join('')}</ul>` : '<p class="muted small">Noch kein Meilenstein erreicht.</p>');
}
function credHtml(f) {
  const c = f.play?.cred;
  const grades = gradesRowHtml(f.play?.grades);
  const body = `${c ? credBarHtml(c) : ''}${grades ? `${c ? '<h4 class="fpb-h4">Quartalsnoten des Vorstands</h4>' : ''}${grades}` : ''}`;
  return sec('cred', c ? 'Glaubwürdigkeit des Vorstands' : 'Quartalsnoten des Vorstands', body || '<p class="muted small">Die erste Quartalsnote kommt mit den ersten Zahlen.</p>');
}
function newsHtml(f, sym) {
  const ad = f.adhoc?.length ? `<h4 class="fpb-h4">Ad-hoc-Meldungen</h4><ul class="fpb-list plain">${f.adhoc.slice(0, 5).map((a) => `<li><span class="muted small">${esc(dayLbl(a.day, { year: false }))}</span> <b>${esc(a.label)}</b> (${esc(a.sizeLabel)}) <span class="${ADHOC_ST[a.status]?.[1] ?? ''} small">${esc(ADHOC_ST[a.status]?.[0] ?? a.status)}</span></li>`).join('')}</ul>` : '';
  const notes = f.notices?.length ? `<h4 class="fpb-h4">Börsenaufsicht</h4><ul class="fpb-list plain">${f.notices.slice(0, 3).map((x) => `<li><span class="muted small">${esc(dayLbl(x.day, { year: false }))}</span> <span class="down">${esc(x.text)}</span></li>`).join('')}</ul>` : '';
  const press = publicInfoHtml(f, sym);   // Gewinnbrücke mit Aktionärsbrief, Pressemitteilungen (mit Melden-Knopf)
  return sec('news', 'Meldungen und Aktionärsbrief', `${ad}${notes}${press}` || '<p class="muted small">Noch keine Meldungen und Pressemitteilungen.</p>');
}
function agmHtml(f, sym) {
  const a = f.lastAgm;
  const agm = a ? `<p class="small">Letzte Hauptversammlung (${esc(dayLbl(a.day, { year: false }))}): ${(a.results ?? []).map((r) => `${esc(r.title)} <span class="${r.ok ? 'up' : 'down'}">${r.ok ? 'angenommen' : 'abgelehnt'}</span>`).join(' · ')}</p>` : '';
  const ctl = publicCtlHtml(f, sym, { info: false, depth: false });   // Aufsichtsrat (mit Abstimmung), Anleihen, Investorentag (mit Fragen)
  if (f.status !== 'listed' && !ctl) return '';
  return sec('agm', 'Hauptversammlung, Investorentag und Betrieb', `${agm}${ctl}` || '<p class="muted small">Die erste Hauptversammlung setzt die Börse nach dem Börsengang an.</p>');
}
function holdersHtml(f) {
  const hs = f.holders ?? [];
  if (!hs.length) return '';
  const dd = f.dd?.length ? `<h4 class="fpb-h4">Eigengeschäfte (Directors' Dealings)</h4><ul class="fpb-list plain">${f.dd.slice(0, 5).map((d) => `<li><span class="muted small">${esc(dayLbl(d.day, { year: false }))}</span> ${esc(d.name)} (${esc(d.role)}) ${d.side === 'sell' ? 'verkauft' : 'kauft'} ${int(d.qty)} Aktien zu ${num(d.price)} €</li>`).join('')}</ul>` : '';
  const lev = f.levers ? `<p class="small muted">Strategie: ${esc(f.levers.price)} · ${esc(f.levers.invest)} · ${esc(f.levers.focus)} · ${esc(f.levers.debt)}${f.levers.guidance ? ` · Prognose ${esc(f.levers.guidance)} · Dividendenquote ${int(f.levers.payout)} %` : ''}</p>` : '';
  return sec('hold', 'Inhaber', `<ul class="fpb-holders plain">${hs.map((h) => `<li>${player(h.name, { av: 22 })}<span class="muted small">${esc(h.role)}</span><b class="num">${h.pct != null ? frac(h.pct, 1) : '–'}</b></li>`).join('')}</ul>${lev}${dd}`);
}

/** Die öffentliche Ansicht (Teil der Unternehmensansicht bzw. Inhalt des Dialogs) */
export function firmPubHtml(f, sym) {
  if (!f) return '';
  const listed = f.status === 'listed';
  const ended = f.ended ? `<p class="note small">Die Firma ist beendet.</p>` : '';
  const note = !listed && f.status !== 'closed' ? `<p class="fpb-note" role="note">${icon('info', { size: 16 })} <span><b>Noch nicht börsennotiert.</b> ${f.status === 'ipo' && f.head?.ipo ? `Die Zeichnung läuft: Preisspanne ${num(f.head.ipo.lo)}–${num(f.head.ipo.hi)} € (unter „Termine → Börsengänge“).` : 'Die Aktie lässt sich noch nicht handeln; nicht notierte Firmen veröffentlichen nur Umsatz, Eigenkapital und Bonität.'}</span></p>` : '';
  return `<article class="fpb${listed ? ' listed' : ' startup'}" id="fpb-${esc(sym)}" aria-label="${esc(`Spielerfirma ${f.name}`)}">
    ${headHtml(f, sym)}${ended}${note}
    ${f.status !== 'closed' ? hqFigHtml({ sym, name: f.name, sector: f.head?.sector, hq: f.head?.hq, mark: f.head?.mark ?? null, tier: f.growth?.tier ?? 0, status: f.status, employees: f.head?.employees ?? 0, w10: !!f.growth?.w10, player: true, sites: f.ctl?.sites ?? [], build: (f.ctl?.projects?.length ?? 0) > 0 || (f.growth?.long ?? []).some((x) => x.status === 'laeuft'), cls: 'hq-pub' }) : ''}
    ${kpisHtml(f)}
    ${f.rank ? `<p class="small fpb-rank">${icon('trophy', { size: 14 })} Unternehmer-Rangliste: <b>Platz ${int(f.rank.rank)} von ${int(f.rank.of ?? f.rank.rank)}</b> · ${int(f.rank.score)} Punkte${f.rank.gap ? ` · ${int(f.rank.gap)} Punkt${f.rank.gap === 1 ? '' : 'e'} bis Platz ${int(f.rank.rank - 1)}` : ''}</p>` : ''}
    <div class="fpb-grid">${productsHtml(f)}${milesHtml(f)}${credHtml(f)}${holdersHtml(f)}${plusPubHtml(f, sec)}${legacyPubHtml(f, sec)}${netPubHtml(f, sec)}${growthPubHtml(f, sec)}</div>
    ${newsHtml(f, sym)}
    ${publicP1Html(f, sym)}
    ${texteHtml(f, null, { max: 3, pub: true })}
    ${agmHtml(f, sym)}
  </article>`;
}

/** Startup oder Spielerfirma als Dialog (aus Rangliste, Teaser, Mitteilungen) */
export async function openFirmPub(sym) {
  let f;
  try { f = (await request('firmInfo', { symbol: sym })).firmInfo; } catch (e) { toast(e.message, 'err'); return; }
  if (!f) { toast('Diese Firma gibt es nicht mehr.', 'err'); return; }
  const m = openModal(`<div class="fpb-dlg">${firmPubHtml(f, sym)}${f.status === 'listed' ? `<p class="row-actions"><button type="button" class="btn" data-act="sym" data-sym="${esc(sym)}">Zur Aktie ${esc(sym)}</button></p>` : ''}</div>`, { wide: true, cls: 'fpb-modal' });
  m?.el?.addEventListener('click', (e) => { if (e.target.closest('[data-act="sym"], [data-act="profile"]')) m.close(); });
}
let inited = false;
export function initFirmPub() {
  if (inited) return;
  inited = true;
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act="firmPub"]');
    if (!a?.dataset.sym) return;
    e.preventDefault();
    openFirmPub(a.dataset.sym);
  });
}
