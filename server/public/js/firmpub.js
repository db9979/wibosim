// Öffentliche Ansicht einer Spielerfirma: als Dialog (nicht notierte Firmen aus Rangliste, Karte, Mitteilungen) und als
// Teile für den Reiter „Unternehmen“ der Aktienseite (trade.js). Kopf, Satz mit Diagramm und Klappen wie im Firmenporträt
// (firmpublic.js). Grundlage ist allein die öffentliche Firmenansicht des Servers (firmInfo: head, play, ctl, depth, info) –
// Insiderzahlen, Kasse und Budget kommen dort gar nicht an.
import { S } from './state.js';
import { request } from './net.js';
import { toast, openModal } from './ui.js';
import { esc, int, num, frac, player, date } from './util.js';
import { art } from './art.js';
import { dayLbl } from './days.js';
import { mio } from './firmfmt.js';
import { publicCtlHtml } from './firmctl.js';
import { publicInfoHtml } from './firminfo.js';
import { publicP1Html } from './firmpaket1.js';   // Paket 1: Patente, Großkunden, Aktionärsanträge, Telefonkonferenz
import { plusPubHtml } from './firmplus.js';   // [Paket Strategie] Verantwortung, Tarif, Ausland, Töchter
import { growthPubHtml } from './firmgrowth.js';   // Wachstum über Saisons
import { legacyPubHtml } from './firmlegacy.js';   // [Vermächtnis] Tradition und Chronik
import { netPubHtml } from './firmnet.js';   // Liefernetz, Mentor, Wirtschaftsrat
import { siteHtml } from './karte.js';   // Standort mit Ortsbild
import { pubHeroHtml, KPI, folder, foldsHtml, flowLead, bold1, inT, nOf } from './firmpublic.js';   // Bausteine der öffentlichen Ansicht
import { lead, columns } from './firmfold.js';
import { texteHtml } from './firmtexte.js';   // Paket 4: freigegebene Texte des Vorstands

const STATUS = { startup: 'nicht notiert', ipo: 'Zeichnung läuft', listed: 'börsennotiert', closed: 'beendet' };
const ADHOC_ST = { open: ['offen', ''], covered: ['gedeckt', 'up'], uncovered: ['nicht gedeckt', 'down'], void: ['gegenstandslos', ''] };
const GRADE_CLS = (g) => (/^A/.test(g) ? 'g-a' : /^B/.test(g) ? 'g-b' : /^C/.test(g) ? 'g-c' : 'g-d');

/** Glaubwürdigkeit als Balken mit Verlauf (auch im eigenen Bereich „Kapitalmarkt“) */
export function credBarHtml(cred, { id = 'fpbCred' } = {}) {
  if (!cred) return '';
  const v = Math.max(0, Math.min(100, cred.v ?? 0));
  const tone = v >= 75 ? 'good' : v >= 55 ? 'mid' : 'bad';
  const hist = cred.hist ?? [];
  return `<div class="fpb-cred"${id ? ` id="${esc(id)}"` : ''}>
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

/** Kopf; sec: Kennzahlen neben dem Kurs der Aktienseite (dort steht der Kurs schon oben) */
export function firmPubHero(f, sym, { stock = false, h = 'h2', at = 'cf' } = {}) {
  const x = f.head ?? {}, q = x.quarters ?? [], listed = f.status === 'listed';
  const flow = q.map((y) => ({ label: y.label, profit: y.op }));
  const kpis = listed ? [stock ? '' : KPI.price(x.last, x.change * 100), KPI.mcap(x.mcap, f.rank ? `Platz ${int(f.rank.rank)} von ${int(f.rank.of ?? f.rank.rank)} der Spielerfirmen` : ''), stock ? KPI.revenue(q) : '', KPI.profit(flow), KPI.rating(x.rating, x.outlook)]
    : [KPI.revenue(q, { none: 'noch keine Zahlen' }), KPI.text('Eigenkapital', x.equity != null ? mio(x.equity) : '–', 'laut Handelsregister'), KPI.rating(x.rating, x.outlook), KPI.text('Nächste Zahlen', inT(x.nextReportIn), nOf(x.reports ?? 0, 'Bericht bisher', 'Berichte bisher'))];
  return pubHeroHtml({ symbol: sym, name: f.name, sector: x.sector, sectorName: x.sectorName, mark: x.mark ?? null, hq: x.hq, employees: x.employees, listed, player: true, desc: esc(x.desc ?? ''), status: f.status, sites: f.ctl?.sites ?? [], tier: f.growth?.tier ?? 0, w10: !!f.growth?.w10,
    build: (f.ctl?.projects?.length ?? 0) > 0 || (f.growth?.long ?? []).some((y) => y.status === 'laeuft'), kpis: kpis.filter(Boolean),
    badges: [[`Spielerfirma von ${f.founder}`], [STATUS[f.status] ?? f.status, listed ? '' : f.status === 'ipo' ? 'warn' : '']] }, { h, at });
}
/** Satz und Diagramm: Ergebnis (notiert), sonst Umsatz */
export function firmPubLead(f) {
  const x = f.head ?? {}, q = x.quarters ?? [], next = inT(x.nextReportIn);
  if (f.status === 'listed') return flowLead(q.map((y) => ({ label: y.label, revenue: y.revenue, profit: y.op })), { word: 'bereinigter Gewinn', sub: 'Bereinigt heißt: ohne einmalige Sondereffekte.', none: next, facts: [['Gründergruppe', f.groupPct != null ? frac(f.groupPct, 1) : '–', Number.isFinite(f.lockUntil) && (S.market?.day ?? 0) < f.lockUntil ? `Haltefrist bis ${esc(dayLbl(f.lockUntil, { year: false }))}` : 'darf verkaufen'], ['Marktanteil', f.depth?.share ? frac(f.depth.share.now, 1) : null, f.depth?.share?.rank ? `Platz ${int(f.depth.share.rank)} von ${int(f.depth.share.n)}` : ''], ['Glaubwürdigkeit', f.play?.cred ? `${int(f.play.cred.v)} von 100` : null, esc(f.play?.cred?.label ?? '')], ['Nächste Zahlen', next]] });
  const l = q.filter((y) => Number.isFinite(y.revenue)), a = l.at(-1), b = l.at(-2), d = b?.revenue > 0 ? a.revenue / b.revenue - 1 : null;
  const say = !a ? `Die ersten Zahlen kommen <b>${esc(next)}</b>.` : bold1(`${num(a.revenue, 1)} Mio. € Umsatz in ${a.label}${d == null ? '' : `, ${Math.abs(d) < 0.005 ? 'so viel wie im Quartal davor' : `${num(Math.abs(d) * 100, 1)} % ${d > 0 ? 'mehr' : 'weniger'} als im Quartal davor`}`}.`);
  return lead({ say, id: '', sub: f.status === 'closed' ? 'Die Firma ist beendet.' : f.status === 'ipo' && x.ipo ? `Die Zeichnung läuft: ${num(x.ipo.lo)} bis ${num(x.ipo.hi)} € je Aktie, zu finden unter „Termine“, „Börsengänge“.` : 'Noch nicht an der Börse: Die Aktie lässt sich nicht handeln, öffentlich sind nur Umsatz, Eigenkapital und Bonität.',
    pic: columns(l.map((y) => ({ l: y.label, v: y.revenue, t: num(y.revenue, 1) })), { label: 'Umsatz je Quartal', cap: 'Umsatz je Quartal in Mio. €' }) });
}
const list = (l) => `<ul class="fpb-list plain">${l.join('')}</ul>`;
const tag = (d) => `<span class="muted">${esc(dayLbl(d, { year: false }))}</span>`;
function productsHtml(f) {
  const d = f.depth;
  if (!d) return '';
  const prods = d.products?.length ? list(d.products.map((p) => `<li><b>${esc(p.name)}</b> <span class="muted">${esc(p.phase)}</span></li>`)) : '<p class="muted">Noch kein eigenes Produkt am Markt – Produkte entstehen aus Projekten.</p>';
  const share = d.share ? `<p>Marktanteil in der Branche: <b>${frac(d.share.now, 1)}</b>${d.share.rank ? `, Platz ${int(d.share.rank)} von ${int(d.share.n)}` : ''}.</p>` : '';
  const keys = d.keys?.length ? `<p>Führung: ${d.keys.map((k) => `${esc(k.name)} (${esc(k.title)})`).join(', ')}.</p>` : '';
  const proj = f.ctl?.projects?.length ? `<p>In Arbeit: ${f.ctl.projects.map((x) => `${esc(x.name)} (${esc(x.stage)})`).join(', ')}.</p>` : '';
  return `${prods}${share}${proj}${keys}`;
}
function credHtml(f) {
  const c = f.play?.cred, grades = gradesRowHtml(f.play?.grades);
  return `${c ? credBarHtml(c, { id: '' }) : ''}${grades ? `${c ? '<h4 class="fpb-h4">Quartalsnoten des Vorstands</h4>' : ''}${grades}` : ''}` || '<p class="muted">Die erste Quartalsnote kommt mit den ersten Zahlen.</p>';
}
function newsHtml(f, sym) {
  const ad = f.adhoc?.length ? `<h4 class="fpb-h4">Ad-hoc-Meldungen</h4>${list(f.adhoc.slice(0, 5).map((a) => `<li>${tag(a.day)} <b>${esc(a.label)}</b> (${esc(a.sizeLabel)}) <span class="${ADHOC_ST[a.status]?.[1] ?? ''}">${esc(ADHOC_ST[a.status]?.[0] ?? a.status)}</span></li>`))}` : '';
  const notes = f.notices?.length ? `<h4 class="fpb-h4">Börsenaufsicht</h4>${list(f.notices.slice(0, 3).map((x) => `<li>${tag(x.day)} <span class="down">${esc(x.text)}</span></li>`))}` : '';
  return `${ad}${notes}${publicInfoHtml(f, sym)}`;   // dazu Gewinnbrücke mit Aktionärsbrief und Pressemitteilungen (mit Melden-Knopf)
}
function agmHtml(f, sym) {
  const a = f.lastAgm;
  const agm = a ? `<p>Letzte Hauptversammlung (${esc(dayLbl(a.day, { year: false }))}): ${(a.results ?? []).map((r) => `${esc(r.title)} <span class="${r.ok ? 'up' : 'down'}">${r.ok ? 'angenommen' : 'abgelehnt'}</span>`).join(' · ')}</p>` : '';
  const ctl = publicCtlHtml(f, sym);   // Aufsichtsrat (mit Abstimmung), Anleihen, Investorentag (mit Fragen)
  return f.status !== 'listed' && !ctl ? '' : `${agm}${ctl}` || '<p class="muted">Die erste Hauptversammlung setzt die Börse nach dem Börsengang an.</p>';
}
function holdersHtml(f) {
  const hs = f.holders ?? [];
  if (!hs.length) return '';
  const dd = f.dd?.length ? `<h4 class="fpb-h4">Eigengeschäfte (Directors' Dealings)</h4>${list(f.dd.slice(0, 5).map((d) => `<li>${tag(d.day)} ${esc(d.name)} (${esc(d.role)}) ${d.side === 'sell' ? 'verkauft' : 'kauft'} ${int(d.qty)} Aktien zu ${num(d.price)} €</li>`))}` : '';
  const lev = f.levers ? `<p class="muted">Strategie: ${[f.levers.price, f.levers.invest, f.levers.focus, f.levers.debt, f.levers.guidance ? `Prognose ${f.levers.guidance}` : '', f.levers.guidance ? `Dividendenquote ${int(f.levers.payout)} %` : ''].filter(Boolean).map(esc).join(' · ')}</p>` : '';
  const since = Number.isFinite(f.foundedAt) ? date(f.foundedAt) : Number.isFinite(f.foundedDay) ? dayLbl(f.foundedDay, { year: false }) : '';
  return `<ul class="fpb-holders plain">${hs.map((h) => `<li>${player(h.name, { av: 22 })}<span class="muted">${esc(h.role)}</span><b class="num">${h.pct != null ? frac(h.pct, 1) : '–'}</b></li>`).join('')}</ul>${since ? `<p class="muted">Gegründet am ${esc(since)} von ${player(f.founder)}.</p>` : ''}${lev}${dd}`;
}

/**
 * Klappen einer Spielerfirma, nach Themen. F: Klappenbauer der Fläche (firmpublic.js folder). Eine offene Abstimmung im
 * Aufsichtsrat, der laufende Investorentag und offene Aktionärsanträge tragen ein Abzeichen und stehen oben.
 */
export function firmPubFolds(f, sym, F, { ort = true } = {}) {
  const d = f.depth ?? {}, c = f.ctl ?? {}, p1 = publicP1Html(f, sym), x = f.p1 ?? {}, g = f.play?.grades?.[0], press = f.info?.press?.length ?? 0;
  const vote = c.boardReq?.mySeat && c.boardReq.myVote == null, ask = c.iday && !c.iday.report;
  const props = (x.act?.props ?? []).filter((p) => p.status === 'offen' || p.status === 'hv');
  const sec = (st = '', alert = '') => (id, title, body) => F(id, title, body, { st, alert });
  const miles = d.miles ?? [], part = (t, b) => (b ? `<section><h4 class="fpb-h4">${t}</h4>${b}</section>` : '');
  return {
    biz: [
      F('prod', 'Produkte und Marktanteil', `${productsHtml(f)}${part('Großkunden', p1.cli)}${part('Patente und Lizenzen', p1.pat)}`, { st: [nOf(d.products?.length ?? 0, 'Produkt', 'Produkte'), d.share ? `${frac(d.share.now, 1)} Marktanteil` : ''].filter(Boolean).join(' · ') }),
      netPubHtml(f, sec(f.net?.supply?.length ? nOf(f.net.supply.length, 'Liefervertrag', 'Lieferverträge') : '')),
      growthPubHtml(f, sec(esc(f.growth?.tier ?? ''))),
      f.status === 'closed' || !ort ? null : F('ort', 'Standort', siteHtml({ sym, name: f.name, sector: f.head?.sector, hq: f.head?.hq, sites: c.sites ?? [] }), { st: esc(f.head?.hq ?? '') }),
    ],
    gov: [
      F('agm', 'Hauptversammlung und Investorentag', `${agmHtml(f, sym)}${part('Aktionärsanträge', p1.akt)}`, { st: f.lastAgm ? `zuletzt ${esc(dayLbl(f.lastAgm.day, { year: false }))}` : '', alert: vote ? 'Deine Stimme fehlt' : ask ? 'Fragen möglich' : props.length ? nOf(props.length, 'Antrag offen', 'Anträge offen') : '' }),
      F('hold', 'Inhaber und Strategie', holdersHtml(f), { st: f.groupPct != null ? `Gründergruppe ${frac(f.groupPct, 1)}` : nOf(f.holders?.length ?? 0, 'Inhaber', 'Inhaber') }),
      F('cred', 'Quartalsnoten und Telefonkonferenz', `${credHtml(f)}${part('Telefonkonferenz', p1.tel)}`, { st: g ? `zuletzt Note ${esc(g.grade)}` : 'noch keine Note' }),
      plusPubHtml(f, sec(f.plus?.esg ? `Rating ${esc(f.plus.esg.letter)}` : '')),
      legacyPubHtml(f, sec(f.legacy?.forSale ? 'steht zum Verkauf' : esc(f.legacy?.trad?.label ?? ''))),
    ],
    news: [
      F('news', 'Meldungen und Mitteilungen des Vorstands', `${newsHtml(f, sym)}${texteHtml(f, null, { max: 3, pub: true })}`, { st: press ? nOf(press, 'Pressemitteilung', 'Pressemitteilungen') : f.texte?.length ? nOf(f.texte.length, 'Mitteilung', 'Mitteilungen') : '' }),
      F('miles', 'Meilensteine', miles.length ? `<ul class="fd-badges" aria-label="Meilensteine">${miles.map((m) => `<li title="${esc(m.label)}">${art(m.art, { cls: 'fd-badge-art', label: m.label })}<span>${esc(m.label)}</span></li>`).join('')}</ul>` : '', { st: `${int(miles.length)} erreicht` }),
    ],
  };
}

/** Die öffentliche Ansicht als Inhalt des Dialogs */
export function firmPubHtml(f, sym) {
  if (!f) return '';
  const l = firmPubFolds(f, sym, folder('fpb'));
  return `<article class="ck pub fpb" id="fpb-${esc(sym)}" aria-label="${esc(`Spielerfirma ${f.name}`)}">
    ${firmPubHero(f, sym, { at: 'fpb' })}${firmPubLead(f)}
    ${foldsHtml([['Geschäft', l.biz], ['Vorstand und Eigentümer', l.gov], ['Nachrichten', l.news]], { due: 'fpbDue' })}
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
