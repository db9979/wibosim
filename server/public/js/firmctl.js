// Meine Firma, Schritt C: Bereiche Geschäft (Projekte, Produkte, Lage & Krisen, Partner, Marke), Team und Geld,
// dazu Kacheln auf der Übersicht und der öffentliche Teil in der Unternehmensansicht (Aufsichtsrat, Anleihen,
// Investorentag). Die Regeln stehen auf dem Server (firmrules.js, firmops.js, firmmarket.js); hier nur Darstellung.
import { request } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, int, num, eur, frac, plural } from './util.js';
import { depthTilesHtml, productsTabHtml, keysCardHtml, candsCardHtml, payCardHtml, shareMiniHtml, buyTabHtml } from './firmdepth.js';   // Tiefe: Produkte, Schlüsselpersonen, Zukäufe
import { reportsHtml, pressHtml, publicInfoHtml } from './firminfo.js';   // Berichte, Pressemitteilungen (Überblick & Kommunikation)
import { icon } from './icons.js';
import { AREAS, SUBS, resolveArea, canonArea, visibleAreas, visibleSubs } from './firmareas.js';   // Paket 2: sechs Bereiche, Aliase
import { dayLbl } from './days.js';
import { mio, sMio, help, tidy, levelE } from './firmfmt.js';   // eine Skala für alle Firmenbeträge; Erklärungen aufklappbar am Kartenende
import { p1TilesHtml, patentsTabHtml, clientsTabHtml } from './firmpaket1.js';   // Paket 1: Patente, Großkunden
import { plusTabHtml, plusTilesHtml } from './firmplus.js';   // [Paket Strategie] Verantwortung, Tarif, Ausland, Töchter (Paket 2: verteilt auf Vorstand, Personal, Wachstum)
import { growthTabHtml, growthTileHtml, longProjHtml } from './firmgrowth.js';   // Wachstum über Saisons
import { netPartnerHtml } from './firmnet.js';   // Mentoring, Liefernetz, Hinweis Wirtschaftsrat
import { anlassHtml, bankHtml, pickHtml, riskAct } from './firmrisk.js';   // Vorstandsanlässe, Bank und Preisrisiko, Stufenwahl
import { succSelectHtml, einkaufTabHtml, einkaufTileHtml } from './firmsc.js';   // Lieferkette: Nachfolger eines Produkts, Einkauf (Stufe 1)
import { logistikTabHtml, logistikTileHtml, kapitalCardHtml } from './firmlog.js';   // Lieferkette Stufe 2: Lager und Logistik, Kapitalbindung
import { vertriebTabHtml, vertriebTileHtml } from './firmsales.js';   // Lieferkette Stufe 3: Vertrieb
import { texteHtml } from './firmtexte.js';   // Paket 4: Texte des Vorstands (Personal, Lage & Krisen, Produkte)
import { rolesCardHtml, b2bCardHtml, b2bTileHtml } from './firmroles.js';   // Lieferkette Stufe 4: Zuständigkeiten, Handel mit Spielerfirmen
import { hrCardHtml, arCardHtml, goCardHtml } from './firmpersonal.js';   // Paket 5: Personalplan, Aufsichtsrat ab der Gründung, Geschäftsordnung

// Bereiche (Paket 2 „Sechs Bereiche“): Cockpit, Vorstand & Aufsicht, Geschäft, Personal, Finanzen, Wachstum & Berichte –
// Aufteilung, Unterreiter und alte Adressen (Aliase) stehen rein in firmareas.js.
export { AREAS, SUBS };
export const TABS = AREAS;   // ältere Aufrufer
let tab = 'uebersicht';
const sub = Object.fromEntries(Object.entries(SUBS).map(([a, l]) => [a, l[0][0]]));
let anchor = null;   // Abschnitt im Unterreiter, auf den eine alte Adresse zeigt (einmal anspringen)
export const curTab = () => tab;
export const curSub = () => sub[tab] ?? null;
/** Abschnitt, den die letzte Adresse anspringen soll (danach vergessen) */
export const takeAnchor = () => { const a = anchor; anchor = null; return a; };
/** Bereich (und Unterbereich) setzen: 'finanzen', 'geschaeft/lage' oder ein alter Schlüssel ('geld', 'team', 'strategie/tarif' …).
 *  Ein bloßer Bereich öffnet seinen Einstieg – aus der Bereichsleiste (nav) den zuletzt gewählten Unterreiter. */
export function setTab(t, { nav = false } = {}) {
  const r = resolveArea(t);
  if (!r) return false;
  tab = r.area;
  if (SUBS[tab]) sub[tab] = r.sub ?? (nav ? sub[tab] : SUBS[tab][0][0]);
  anchor = r.anchor;
  return true;
}
/** Pfad für die Adresszeile (#gruender/<bereich>[/<unterbereich>]) */
export const tabPath = () => (tab === 'uebersicht' ? '' : SUBS[tab] ? `${tab}/${sub[tab]}` : tab);
/** Bereich und Unterreiter auf sichtbare stellen (z. B. „Hauptversammlung“ bei einer nicht notierten Firma, „Geschäft“ vor
 *  dem Freischalten der Steuerung) – vor dem Zeichnen und vor dem Schreiben der Adresse */
export function fitTab(f) {
  if (!f) return;
  if (!visibleAreas(f).some(([k]) => k === tab)) tab = 'uebersicht';
  const vis = visibleSubs(f, tab);
  if (SUBS[tab] && vis.length && !vis.some(([k]) => k === sub[tab])) sub[tab] = vis[0][0];
}

const pc = (x, d = 0) => frac(x, d);
const sgnP = (x, d = 1) => (Number.isFinite(x) ? `${x >= 0 ? '+' : '−'}${num(Math.abs(x) * 100, d)} %` : '–');
const opt = (list, cur, fmt = (x) => x.label) => list.map((x) => `<option value="${esc(x.id)}"${x.id === cur ? ' selected' : ''}>${esc(fmt(x))}</option>`).join('');
const card = (title, body, extra = '') => `<div class="card"${extra}><h2 class="card-h">${title}</h2><div class="body">${tidy(body)}</div></div>`;
const fv = (r) => r?.firm?.firm ?? null;   // Firmenansicht aus der Antwort (für sprechende Bestätigungen)
const dis = (f) => (f.isFounder ? '' : ' disabled');
const onlyFounder = (f) => (f.isFounder ? '' : '<p class="note small">Entscheidungen trifft der Gründer (Vorstand); Mitgründer sehen alles mit.</p>');

/** offene Entscheidungen je Bereich und Unterreiter (Badges); alte Adressen der Meldungen über die Aliase */
export function openBy(f) {
  const out = {};
  for (const x of f.info?.todo ?? []) {
    if (x.level === 'idea') continue;
    const c = canonArea(x.area ?? '');
    if (!c || c === 'uebersicht') continue;
    const a = c.split('/')[0];
    out[a] = (out[a] ?? 0) + 1;
    out[c] = (out[c] ?? 0) + 1;
  }
  return out;
}
/** Bereichsleiste (klebt unter dem Firmenkopf), dazu die Unterreiter des Bereichs (am Handy seitlich wischbar) */
export function tabsHtml(f) {
  fitTab(f);
  const list = visibleAreas(f);
  const n = openBy(f);
  const crisis = !!f.ctl?.crisis;
  const badge = (k) => (k === 'geschaeft' && crisis ? ' <span class="badge-s halt">Krise</span>' : n[k] ? ` <span class="badge-s halt" aria-label="${int(n[k])} offen">${int(n[k])}</span>` : '');
  const vis = visibleSubs(f, tab);
  const subs = SUBS[tab] && vis.length > 1 ? `<div class="firm-subtabs" role="tablist" aria-label="Unterbereiche von ${esc(AREAS.find(([k]) => k === tab)?.[1] ?? '')}">${vis.map(([k, l]) => `<button type="button" role="tab" aria-selected="${sub[tab] === k}" data-act="firmTab" data-tab="${tab}/${k}">${esc(l)}${n[`${tab}/${k}`] ? ` <span class="badge-s halt">${int(n[`${tab}/${k}`])}</span>` : k === 'lage' && crisis ? ' <span class="badge-s halt">Krise</span>' : ''}</button>`).join('')}</div>` : '';
  return `<nav class="firm-nav" id="firmNav" aria-label="Bereiche der Firma"><div class="tabs firm-tabs" role="tablist">${list.map(([k, l]) => `<button type="button" role="tab" aria-selected="${k === tab}" data-act="firmTab" data-nav="1" data-tab="${k}">${esc(l)}${badge(k)}</button>`).join('')}</div>${subs}</nav>`;
}

/** Kacheln im Cockpit: Kurzstand je Bereich, Klick öffnet ihn */
export function tilesHtml(f) {
  const c = f.ctl, m = f.mkt;
  if (!c) return f.fin ? `<div class="firm-tiles" id="firmTiles"><button type="button" class="firm-tile" data-act="firmTab" data-tab="finanzen/finanzierung"><small>Finanzierung</small><b>${levelE() ? mio(f.fin.rate * levelE()) : pc(f.fin.rate)}</b><span>Ausschüttung je Quartal (${pc(f.fin.rate)})</span></button></div>` : '';
  const t = (k, label, big, small, cls = '') => `<button type="button" class="firm-tile${cls ? ` ${cls}` : ''}" data-act="firmTab" data-tab="${k}"><small>${esc(label)}</small><b>${big}</b><span>${small}</span></button>`;
  const all = `${t('geschaeft/projekte', 'Projekte', `${int(c.projects.length)} / ${int(c.projMax)}`, c.launches ? `${int(c.launches)} Produkt${c.launches === 1 ? '' : 'e'} eingeführt` : c.projects.length ? 'laufend' : 'keins in Arbeit')}
    ${t('geschaeft/lage', 'Lage & Krisen', c.crisis ? esc(c.crisis.title) : 'ruhig', c.crisis ? `Frist: noch ${int(Math.max(0, c.crisis.left))} T.` : `${int(m?.tenders?.open?.length ?? 0)} ${plural(m?.tenders?.open?.length ?? 0, 'Ausschreibung', 'Ausschreibungen')}`, c.crisis ? 'alert' : '')}
    ${t('personal/belegschaft', 'Personal', esc(c.staff.moodText), `Stimmung ${int(c.staff.mood)} · ${int(c.sites.length)} Standort${c.sites.length === 1 ? '' : 'e'}`)}
    ${t('finanzen/finanzierung', 'Finanzierung', f.fin ? (levelE() ? mio(f.fin.rate * levelE()) : pc(f.fin.rate)) : `${int(c.hedges.length)} Absich.`, f.fin ? `Ausschüttung je Quartal (${pc(f.fin.rate)})` : `${m?.bonds?.filter((b) => b.status === 'live').length ?? 0} ${plural(m?.bonds?.filter((b) => b.status === 'live').length ?? 0, 'Anleihe', 'Anleihen')}${m?.subsidy ? ' · Förderung' : ''}`)}
    ${t('geschaeft/partner', 'Partner', `${int((m?.supply?.length ?? 0) + c.projects.filter((x) => x.jv).length)}`, m?.boardReq ? 'Antrag beim Aufsichtsrat' : m?.jvIn?.length ? `${int(m.jvIn.length)} Vorschlag/Vorschläge` : 'Verträge und Joint Ventures')}
    ${t('geschaeft/marke', 'Marke', int(c.brand.value), esc(c.brand.text))}
    ${depthTilesHtml(f)}
    ${einkaufTileHtml(f)}
    ${logistikTileHtml(f)}
    ${vertriebTileHtml(f)}
    ${b2bTileHtml(f)}
    ${p1TilesHtml(f)}
    ${plusTilesHtml(f)}
    ${growthTileHtml(f)}`;
  return tilesSplitHtml(all);
}

// Reihenfolge für die eine Kachelreihe: erst alles mit Handlungsbedarf, dann die wichtigsten Bereiche
const TILE_TOP = ['geschaeft/projekte', 'geschaeft/lage', 'geschaeft/produkte', 'personal/belegschaft', 'finanzen/finanzierung', 'geschaeft/kunden'];
const TILE_MAX = 6;
/** Kacheln aufteilen: eine Reihe mit höchstens sechs (Handlungsbedarf zuerst), der Rest unter „Weitere Bereiche“ (rein, testbar) */
export function tilesSplitHtml(html) {
  const tiles = html.split('</button>').map((x) => x.trim()).filter((x) => x.startsWith('<button')).map((x, i) => {
    const tab = /data-tab="([^"]*)"/.exec(x)?.[1] ?? '';
    const alert = /class="firm-tile[^"]*\balert\b/.test(x);
    const top = TILE_TOP.indexOf(tab);
    return { html: `${x}</button>`, i, rank: (alert ? 0 : 100) + (top < 0 ? 50 + i : top) };
  });
  const main = [...tiles].sort((a, b) => a.rank - b.rank).slice(0, TILE_MAX);
  const keep = new Set(main);
  const rest = tiles.filter((x) => !keep.has(x));
  const alerts = rest.filter((x) => x.rank < 100).length;
  return `<div class="firm-tiles fm-tiles-main" id="firmTiles">${main.map((x) => x.html).join('')}</div>${rest.length ? `<details class="tm-fold fm-tiles-more" id="firmTilesMore"><summary>Weitere Bereiche <small class="muted">(${int(rest.length)}${alerts ? ` · ${int(alerts)} mit Handlungsbedarf` : ''})</small></summary><div class="tm-fold-b"><div class="firm-tiles">${rest.map((x) => x.html).join('')}</div></div></details>` : ''}`;
}

/** Abschnitt in einem zusammengelegten Unterreiter (Ziel alter Adressen: #fsec-<abschnitt>) */
export const secHtml = (id, title, body) => (body ? `<section class="fm-sec" id="fsec-${esc(id)}" aria-labelledby="fsec-${esc(id)}-h"><h2 class="fm-sec-h" id="fsec-${esc(id)}-h">${title}</h2>${body}</section>` : '');
/** Inhalt der Bereiche Geschäft und Personal (Teil Steuerung); Cockpit, Vorstand, Finanzen und Berichte baut firm.js */
export function tabHtml(f, v) {
  const cat = v.ctlCatalog;
  if (!cat || !f.ctl) return '';
  const k = sub[tab];
  if (tab === 'personal') {
    if (k === 'fuehrung') return `<div class="grid2">${rolesCardHtml(f)}${keysCardHtml(f, { cands: false })}</div>${payCardHtml(f)}${f.depth?.keysOn ? candsCardHtml(f) : ''}`;   // Bewerbungen in voller Breite (Vergleich nebeneinander)
    if (k === 'tarif') return plusTabHtml(f, 'tarif');
    return `<div class="grid2">${staffHtml(f, cat)}${sitesHtml(f, cat)}</div>${hrCardHtml(f)}${texteHtml(f, 'personal/belegschaft')}`;
  }
  if (tab !== 'geschaeft') return '';
  if (k === 'kunden') return `${clientsTabHtml(f)}${f.depth?.sc?.sl ? secHtml('vertrieb', 'Vertrieb', vertriebTabHtml(f)) : ''}${secHtml('marke', 'Marke und Investorentag', `<div class="grid2">${brandHtml(f, cat)}${shareMiniHtml(f)}${idayHtml(f, cat)}${pressHtml(f)}</div>`)}`;   // Großkunden, Vertrieb (Lieferkette Stufe 3), Marke
  if (k === 'einkauf') return `${einkaufTabHtml(f)}${f.depth?.sc?.lg ? secHtml('logistik', 'Lager und Logistik', logistikTabHtml(f)) : ''}`;   // Lieferkette Stufe 1 und 2
  if (k === 'lage') return `<div class="grid2">${anlassHtml(f)}${crisisHtml(f)}${tendersHtml(f, cat)}${energyHtml(f)}</div>${texteHtml(f, 'geschaeft/lage')}`;
  if (k === 'partner') return `<div class="grid2">${partnerHtml(f, cat)}${b2bCardHtml(f)}${netPartnerHtml(f)}${competitionHtml(f)}</div>${secHtml('patente', 'Patente und Lizenzen', patentsTabHtml(f))}`;
  return `${productsTabHtml(f)}${texteHtml(f, 'geschaeft/produkte')}${secHtml('projekte', 'Projekte', `<div class="grid2">${projectsHtml(f, cat)}${longProjHtml(f)}</div>`)}`;   // Produkte & Projekte
}
/** Karten der Finanzierung aus der Steuerung (auch vor dem Freischalten: Ausschüttung und Nachschuss) */
export function finCtlHtml(f, v) {
  const cat = v.ctlCatalog;
  return `<div class="grid2">${cat ? financeHtml(f, cat) : ''}${bankHtml(f)}</div>${f.ctl ? buyTabHtml(f) : ''}`;
}
/** Aufsichtsrat (Bereich Vorstand & Aufsicht) */
export function supervisoryHtml(f) {
  // Paket 5: Aufsichtsrat ab der Gründung und Geschäftsordnung; die Abstimmungen der Aktionäre (boardHtml) nach dem Börsengang
  return `${arCardHtml(f)}${goCardHtml(f)}${f.mkt && (f.status === 'listed' || !f.ar) ? boardHtml(f) : ''}`;
}
export { kapitalCardHtml, plusTabHtml, growthTabHtml };
export { reportsHtml };

// ================================================================ 1. Projekte
function stageBar(x) {
  return `<ol class="firm-stages">${x.stages.map((s, i) => `<li class="${i < x.stage ? 'done' : i === x.stage ? 'now' : ''}">${esc(s)}</li>`).join('')}</ol>`;
}
const TL_ST = { done: 'erledigt', now: 'läuft', open: 'offen' };
/** Zeitbalken der laufenden Stufe: noch X von Y Handelstagen bis zur Entscheidung */
function projBar(x) {
  const t = x.tl;
  if (!t || t.total == null) return '';
  const gone = Math.max(0, Math.min(t.total, t.total - t.left));
  const pct = Math.round((gone / t.total) * 100);
  return `<div class="fpt-bar${t.left <= 1 ? ' soon' : ''}" id="fpBar-${esc(x.id)}">
    <div class="fpt-bar-h">${icon('hourglass', { size: 15 })}<span>${t.left <= 0 ? '<b>Heute</b> fällt die Entscheidung' : `noch <b>${int(t.left)}</b> von ${int(t.total)} Handelstag${t.total === 1 ? '' : 'en'} bis zur Entscheidung`}</span></div>
    <div class="fpt-track" role="progressbar" aria-valuemin="0" aria-valuemax="${int(t.total)}" aria-valuenow="${int(gone)}" aria-label="Laufende Stufe: ${int(gone)} von ${int(t.total)} Handelstagen vergangen"><i style="width:${pct}%"></i></div>
    <small class="muted">Entscheidung am ${esc(dayLbl(t.decide, { wd: true, year: false }))}${t.byPartner ? ' (Termin des Partners, der das Joint Venture führt)' : ''} · Stufe begann ${esc(dayLbl(t.start, { year: false }))}</small></div>`;
}
/** Zeitleiste über alle Stufen: Status, Kosten (bezahlt bzw. erwartet), Chance; dazu der erwartete Markteintritt */
function projTimeline(x) {
  const t = x.tl;
  if (!t) return stageBar(x);
  const cost = (s) => (s.cost == null ? (s.status === 'open' ? '–' : 'bezahlt') : `${s.paid ? 'bezahlt' : 'erwartet'} ${mio(s.cost)}`);
  const e = t.entry;
  return `<ol class="fpt-tl" id="fpTl-${esc(x.id)}" aria-label="Zeitleiste ${esc(x.name)}">${t.stages.map((s, i) => `<li class="fpt-st ${s.status}${s.accel ? ' accel' : ''}">
      <span class="fpt-dot" aria-hidden="true">${s.status === 'done' ? icon('check', { size: 12 }) : int(i + 1)}</span>
      <b>${esc(s.label)}</b>
      <small class="fpt-s">${s.accel ? 'läuft mit (beschleunigt)' : `${TL_ST[s.status]}${s.end != null && s.status !== 'done' ? ` · ${s.status === 'now' ? 'bis' : 'ca.'} ${esc(dayLbl(s.end, { year: false }))}` : ''}`}</small>
      <small>${cost(s)}</small>
      <small>${s.p == null ? 'bestanden' : `Chance ${pc(s.p)}`}</small></li>`).join('')}
    <li class="fpt-st goal"><span class="fpt-dot" aria-hidden="true">${icon('rocket', { size: 13 })}</span><b>Markt</b><small class="fpt-s">${esc(e.label ?? '–')}</small><small>${e.day != null ? esc(dayLbl(e.day, { year: false })) : ''}</small><small>gesamt ${pc(e.p)}</small></li></ol>
    <p class="small fpt-entry">${icon('rocket', { size: 14 })}<span>Erwarteter Markteintritt ${e.day != null ? `um den <b>${esc(dayLbl(e.day, { wd: true, year: false }))}</b>` : '–'}${e.label ? ` (Quartal ${esc(e.label)})` : ''}, wenn alle Stufen gelingen – Chance insgesamt <b>${pc(e.p)}</b>. Jede Stufe hat ihre eigene Laufzeit (Umfang, Budget, Branche, etwas Zufall) und entscheidet an ihrem eigenen Tag.${x.accel ? ' Beschleunigt: die nächste Stufe wird am selben Tag mit entschieden – ihre Laufzeit entfällt, aber riskanter.' : ''}${t.spentOld != null ? ` Bisher insgesamt ${mio(t.spentOld)} ausgegeben (Aufteilung je Stufe erst für neue Stufen).` : ''}</span></p>`;
}
/** abgeschlossene Projekte: kompakte Leiste, an welcher Stufe gescheitert bzw. eingeführt (mit Verweis aufs Produkt) */
function projDoneHtml(c) {
  if (!c.projDone?.length) return '';
  const cls = (x, i) => (i < x.at ? 'done' : i === x.at && !x.ok ? (x.how === 'gescheitert' ? 'fail' : 'stop') : 'open');
  const item = (x, j) => `<li class="fpt-done-i ${x.ok ? 'ok' : x.how === 'gescheitert' ? 'fail' : 'stop'}" id="fpDone-${int(j)}">
      <div class="fpt-done-h"><b>${esc(x.name)}</b> <span class="badge-s${x.ok ? ' up' : x.how === 'gescheitert' ? ' halt' : ''}">${esc(x.how)}</span> <small class="muted">${esc(dayLbl(x.day, { year: false }))}${x.spent ? ` · ${mio(x.spent)}` : ''}</small></div>
      <ol class="fpt-mini" aria-label="${esc(x.ok ? `${x.name}: alle Stufen bestanden, eingeführt` : `${x.name}: ${x.how} in der Stufe ${x.stages[x.at] ?? ''}`)}">${x.stages.map((s, i) => `<li class="${cls(x, i)}"><span>${esc(s)}</span></li>`).join('')}${x.ok ? `<li class="launch"><span>${icon('rocket', { size: 11 })} Markt</span></li>` : ''}</ol>
      ${x.product ? `<button type="button" class="btn small ghost fpt-prod" data-act="firmTab" data-tab="produkte">${icon('go', { size: 13 })} Zum Produkt ${esc(x.product.name)}</button>` : x.ok ? '<small class="muted">Produkt nicht mehr am Markt</small>' : ''}</li>`;
  const first = c.projDone.slice(0, 2), rest = c.projDone.slice(2);
  return `<h3 class="h4">Abgeschlossen</h3><ul class="fpt-done plain" id="firmProjDone">${first.map(item).join('')}</ul>
    ${rest.length ? `<details class="tm-fold" id="firmProjDoneMore"><summary>${int(rest.length)} ältere Projekte</summary><div class="tm-fold-b"><ul class="fpt-done plain">${rest.map((x, j) => item(x, j + 2)).join('')}</ul></div></details>` : ''}`;
}
/** Laufzeiten der Stufen (mittlerer Umfang, normales Budget) in Handelstagen – aus den Regeln des Servers */
function stageDaysHtml(f, cat) {
  const q = cat.stageQ?.[f.sector === 'pharma' ? 'pharma' : 'std'], qd = cat.qd;
  if (!q || !qd) return '';
  const names = f.sector === 'pharma' ? ['Phase I', 'Phase II', 'Phase III'] : ['Forschung', 'Test', 'Markteinführung'];
  const days = q.map((x) => Math.round(x * qd));
  return `<p class="small muted" id="fpDays">Laufzeit je Stufe bei mittlerem Umfang und normalem Budget: ${names.map((n, i) => `${esc(n)} etwa ${int(days[i])}`).join(', ')} Handelstage (± ${int(Math.round((cat.stageT?.jitter ?? 0.2) * 100))} %). Klein und erhöhtes Budget gehen schneller, groß und knappes Budget dauern länger.</p>`;
}
function projectsHtml(f, cat) {
  const c = f.ctl;
  const list = c.projects.length ? c.projects.map((x) => `<div class="firm-proj" id="fpProj-${esc(x.id)}">
      <p><b>${esc(x.name)}</b>${x.jv ? ` <span class="badge-s">Joint Venture mit ${esc(x.jv.partner)} (${pc(x.jv.share)})</span>` : ''}${x.fast ? ` <span class="badge-s" title="Erstes Projekt der Firma: jede Stufe läuft kürzer, Kosten und Chancen wie sonst">Startbonus: Stufen ${pc(1 - x.fast, 0)} kürzer</span>` : ''} <span class="muted small">${esc(cat.sizes.find((s) => s.id === x.size)?.label ?? x.size)}, Budget ${esc(cat.budgets.find((s) => s.id === x.budget)?.label ?? x.budget)}${x.accel ? ', beschleunigt' : ''}</span></p>
      ${projBar(x)}
      ${pickHtml(f, x)}
      ${projTimeline(x)}
      ${x.desc ? `<p class="small">${esc(x.desc)}</p>` : ''}
      <p class="small muted">Erfolgschance der laufenden Stufe ${pc(x.p)} · bisher ${mio(x.spent)} · nächste Stufe etwa ${mio(x.nextCost)}</p>
      ${f.isFounder ? `<form class="inline-form firm-proj-f" data-id="${esc(x.id)}"><label class="small muted" for="fpB-${esc(x.id)}">Budget dieses Projekts</label><select id="fpB-${esc(x.id)}"${x.jv && !x.jv.lead ? ' disabled' : ''}>${opt(cat.budgets, x.budget)}</select>
        <button type="submit" class="btn small"${x.jv && !x.jv.lead ? ' disabled' : ''}>Budget ändern</button>
        <button type="button" class="btn small ghost" data-act="firmProjAccel" data-id="${esc(x.id)}"${x.accel || (x.jv && !x.jv.lead) || x.stage >= x.stages.length - 1 ? ' disabled' : ''}>Beschleunigen</button>
        <button type="button" class="btn small ghost" data-act="firmProjStop" data-id="${esc(x.id)}" data-spent="${esc(mio(x.spent))}">Projekt abbrechen</button></form>` : ''}
    </div>`).join('') : '<p class="muted">Gerade läuft kein Projekt.</p>';
  const evs = cat.sizes.map((s) => `${esc(s.label)}: ${c.ev[s.id] >= 0 ? '+' : '−'}${mio(Math.abs(c.ev[s.id]))}`).join(' · ');
  return card(`Projekte <span class="muted small">${int(c.projects.length)} von ${int(c.projMax)}</span>`, `
    ${help(`Neue Produkte entstehen in Stufen: ${f.sector === 'pharma' ? 'Phase I, Phase II, Phase III und Zulassung' : 'Forschung, Test, Markteinführung'}. Jede Stufe kostet Geld aus der Firmenkasse und kann scheitern – dann sind die bisherigen Kosten abgeschrieben. Jede Stufe hat ihre eigene Laufzeit: kleine Projekte und mehr Budget sind schneller${f.sector === 'pharma' ? ', Studien dauern länger' : ''}. Zur Halbzeit kommt ein Zwischenbericht, am Ende fällt die Entscheidung. Gelingt die Markteinführung, steigen Gewinnniveau und Wachstum über die nächsten Quartalszahlen.`)}
    ${list}
    ${f.isFounder ? `<h3 class="h4 firm-proj-new">Neues Projekt starten</h3><form id="firmProjForm" class="firm-form"><div class="row2">
      <div class="field"><label for="fpSize">Umfang</label><select id="fpSize">${opt(cat.sizes, 'mittel', (x) => (x.short ? `${x.label} – ${x.short}` : x.label))}</select></div>
      <div class="field"><label for="fpBudget">Budget</label><select id="fpBudget">${opt(cat.budgets, 'normal', (x) => `${x.label} – ${x.short}`)}</select></div></div>
      ${succSelectHtml(f)}
      ${stageDaysHtml(f, cat)}
      <p class="small muted">Rechnerischer Wert bei normalem Budget – möglicher Ertrag mal Erfolgschance aller Stufen, minus erwartete Kosten: ${evs}. Ein großes Projekt muss der Aufsichtsrat genehmigen, wenn es einen gibt.</p>
      <div class="row-actions"><button type="submit" class="btn"${c.projects.length >= c.projMax ? ' disabled' : ''}>Projekt starten</button></div></form>` : onlyFounder(f)}
    ${projDoneHtml(c)}`, ' id="firmProjCard"');
}

// ================================================================ 2. Lage & Krisen, Ausschreibungen, Energie
function crisisHtml(f) {
  const c = f.ctl, k = c.crisis;
  const hist = c.crises?.length ? `<h3 class="h4">Bisherige Krisen</h3><ul class="small firm-dec">${c.crises.map((x) => `<li>Tag ${int(x.day)}: ${esc(x.title)} – ${x.auto ? '<span class="down">Frist verpasst</span>, ' : ''}„${esc(x.choice)}“</li>`).join('')}</ul>` : '';
  if (!k) return card('Lage', `<p class="muted small">Gerade gibt es keine Krise.</p>${help('Krisen kommen im Mittel etwa alle vier Spielmonate (selten öfter als einmal im Quartal); dann habt ihr wenige Handelstage Zeit. Verpasst der Vorstand die Frist, gilt automatisch die schlechteste Reaktion.')}${c.fx ? `<p class="small muted">${int(c.fx)} ${plural(c.fx, 'Folge', 'Folgen')} früherer Entscheidungen ${plural(c.fx, 'zeigt', 'zeigen')} sich mit dem nächsten Quartalsbericht.</p>` : ''}${hist}`);
  return card(`Krise: ${esc(k.title)} <span class="badge-s halt">Frist: noch ${int(Math.max(0, k.left))} Handelstag${k.left === 1 ? '' : 'e'}</span>`, `
    <p id="firmCrisisStory">${esc(k.story?.text ?? k.text)}</p>
    <p class="small muted">${k.pub ? 'Die Öffentlichkeit weiß davon.' : 'Bisher weiß nur der Vorstand davon.'} Entscheidung bis Handelstag ${int(k.due)}. Die Folgen kommen teils sofort, teils erst mit dem nächsten Quartalsbericht.</p>
    <div class="firm-opts">${k.options.map((o) => `<button type="button" class="firm-opt${o.worst ? ' worst' : ''}" data-act="firmCrisisOpt" data-opt="${esc(o.id)}" data-label="${esc(o.label)}" data-cost="${esc(mio(o.cost))}"${dis(f)}>
      <b>${esc(o.label)}</b><span>${esc(o.short)}</span><small>sofort ${mio(o.cost)} · im Mittel insgesamt ${o.exp >= 0 ? `etwa ${mio(o.exp)} Kosten` : `etwa ${mio(-o.exp)} Vorteil`}${o.worst ? ' · gilt bei verpasster Frist' : ''}</small></button>`).join('')}</div>
    ${onlyFounder(f)}${hist}`, ' id="firmCrisisCard"');
}
function tendersHtml(f, cat) {
  const m = f.mkt;
  if (!m) return '';
  const t = m.tenders;
  const mine = t.open.filter((x) => x.sector === f.sector);
  return card('Staatsaufträge', `
    ${help(`Das Beschaffungsamt Wiborien schreibt regelmäßig Aufträge aus. Es gewinnt das Angebot mit der besten Wertung (Preis, dazu Marke, Bonität und Stimmung der Belegschaft). Alle Angebote werden nach der Vergabe veröffentlicht. Wer kurz zuvor zur eigenen Branche lobbyiert hat, kann von der Vergabekammer ausgeschlossen werden.`)}
    ${mine.length ? mine.map((x) => `<div class="firm-proj"><p><b>${esc(x.title)}</b> – ${mio(x.volume)} über vier Quartale, Angebote bis Handelstag ${int(x.due)} (${int(x.bids)} Angebot${x.bids === 1 ? '' : 'e'} bisher)</p>
      ${x.mine != null ? `<p class="small">Euer Angebot: Marge ${pc(x.mine)}</p>` : f.isFounder ? `<form class="inline-form firm-bid-f" data-id="${esc(x.id)}"><label class="sr" for="ftB-${esc(x.id)}">Kalkulation</label><select id="ftB-${esc(x.id)}">${opt(cat.bids, 'mittel', (b) => `${b.label}`)}</select><button type="submit" class="btn small"${m.contracts.length ? ' disabled' : ''}>Angebot abgeben</button></form>` : ''}</div>`).join('') : '<p class="muted small">Gerade keine offene Ausschreibung für eure Branche.</p>'}
    ${m.contracts.length ? `<h3 class="h4">Laufender Auftrag</h3><ul class="small firm-dec">${m.contracts.map((c) => `<li>${esc(c.title)}: ${mio(c.volume)}, kalkulierte Marge ${pc(c.m)}, noch ${int(c.left)} ${plural(c.left, 'Quartal', 'Quartale')}, Ergebnis bisher ${mio(c.result)}</li>`).join('')}</ul>` : ''}
    ${t.done.length ? `<details><summary>Letzte Vergaben (alle Angebote)</summary><ul class="small firm-dec">${t.done.map((x) => `<li><b>${esc(x.title)}</b> (${esc(x.sectorName)}): ${x.winner ? `an ${esc(x.winner.name)}` : 'nicht vergeben'} – ${(Array.isArray(x.bids) ? x.bids : []).map((b) => `${esc(b.name)} ${pc(b.m)} (${num(b.score, 3)})${b.out ? ' ausgeschlossen' : ''}`).join(', ')}</li>`).join('')}</ul></details>` : ''}`);
}
const BEZUG_HINT = 'Der Bezugspreis ist der innere Wert (Stand heute) – er kann vom Börsenkurs abweichen, denn über das Orderbuch lässt sich die Abrechnung nicht beeinflussen.';
/** Bezugsgröße je Instrument; Instrumente nur mit Mindestgröße (kaum eigener Bedarf) gekennzeichnet */
function exposureText(c) {
  const L = { strom: 'Strom', gas: 'Gas', oel: 'Öl', usd: 'Dollar' };
  const min = new Set(c.exposureMin ?? []);
  const list = Object.keys(L).map((k) => `${L[k]} ${mio(c.exposure[k])}${min.has(k) ? '*' : ''}`).join(', ');
  return `Bezugsgröße eurer Firma je Jahr: ${list}.${min.size ? ' * Mindestgröße – eure Firma braucht davon (fast) nichts; jede Absicherung darauf ist im Kern eine Wette auf den Preis.' : ''}`;
}
function energyHtml(f) {
  const e = f.ctl.energy, l = e.last;
  const fw = f.ctl.forwards;
  return card('Energie & Dollar', `
    <p class="small">Energie kostet etwa ${e.costQ ? `<b>${mio(e.costQ)} je Quartal</b> (${pc(e.need)} der Kosten)` : `${pc(e.need)} der Kosten`}${e.mix ? ` (Strom ${pc(e.mix.strom)}, Gas ${pc(e.mix.gas)}, Öl ${pc(e.mix.oel)})` : ''}. Steigen Strom-, Gas- oder Ölpreise in Wiborien, wird es teurer; ein teurer Dollar hilft Exporteuren. Abgerechnet wird mit jedem Quartalsbericht.</p>
    ${l ? `<div class="kpis"><div><small>Mehrkosten Energie (letztes Quartal)</small><b class="${l.cost > 0 ? 'down' : 'up'}">${mio(l.cost)}</b></div><div><small>Dollarwirkung</small><b class="${l.usd >= 0 ? 'up' : 'down'}">${mio(l.usd)}</b></div></div>` : '<p class="muted small">Noch kein Quartal abgerechnet.</p>'}
    <p class="small muted">Bezugspreise heute (in Klammern der Terminpreis in zwei Quartalen): Strom-Index ${num(fw.strom.now, 1)} (${num(fw.strom.q2, 1)}) · Gas ${num(fw.gas.now)} € (${num(fw.gas.q2)} €) · Öl ${num(fw.oel.now)} € (${num(fw.oel.q2)} €) · Dollar ${num(fw.usd.now)} (${num(fw.usd.q2)}).</p>
    <p class="small muted">${BEZUG_HINT} Absichern unter „Finanzen“, Reiter „Finanzierung“.</p>`);
}

// ================================================================ 3. Personal & Standorte
function staffHtml(f, cat) {
  const s = f.ctl.staff;
  return card('Personal', `
    <div class="kpis"><div><small>Mitarbeitende</small><b>${int(s.employees)}</b><small>${s.staffLed ? 'laut Hauptbuch (Euro-Treiber)' : 'aus Umsatz und Branche'}</small></div><div><small>Stimmung</small><b>${int(s.mood)}</b><small>${esc(s.moodText)}</small></div><div><small>Streiks bisher</small><b>${int(s.strikes)}</b></div><div><small>Streikgefahr</small><b class="${s.strikeP > 0 ? 'down' : ''}">${pc(s.strikeP)}</b><small>je Quartal</small></div></div>
    ${help(`Höhere Löhne kosten Marge, heben aber die Stimmung. Ist die Stimmung sehr gut, gelingen Projekte leichter (Arbeitgeberimage); ist sie schlecht, droht ein Streik – der kostet und schlägt sich auch in der Stimmung der Beschäftigten in ganz Wiborien nieder. Einmal im Jahr steht eine Tarifrunde an.`)}
    ${f.isFounder ? `<form id="firmStaffForm" class="firm-form"><div class="field"><label for="fsWage">Lohnniveau</label><select id="fsWage"${s.changed ? ' disabled' : ''}>${opt(cat.wages, s.wage, (x) => `${x.label} – ${x.short}`)}</select></div>
      <div class="row-actions"><button type="submit" class="btn"${s.changed ? ' disabled' : ''}>Lohnniveau ändern</button></div>${s.changed ? '<p class="small muted">In diesem Quartal schon geändert.</p>' : ''}</form>` : onlyFounder(f)}`);
}
function sitesHtml(f, cat) {
  const c = f.ctl;
  const free = cat.regions.filter((r) => !c.sites.some((x) => x.region === r.id));
  return card(`Standorte <span class="muted small">${int(c.sites.length)} von ${int(c.siteMax)}</span>`, `
    <ul class="firm-dec">${c.sites.map((x) => `<li><b>${esc(x.label)}</b>${x.main ? ' (Hauptsitz)' : ''}${x.sub ? ' <span class="badge-s">Fördergebiet</span>' : ''}${!x.main && f.isFounder ? ` <button type="button" class="btn small ghost" data-act="firmSiteClose" data-region="${esc(x.region)}">Schließen</button>` : ''}</li>`).join('')}</ul>
    ${help(`Jede Region hat eigene Lohn- und Energiekosten. Ein weiterer Standort kostet einmalig etwa ${mio(c.siteCost)}, bringt etwas mehr Wachstum und verschiebt die Kosten; Schließen kostet eine Abfindung.`)}
    ${f.isFounder && c.sites.length < c.siteMax ? `<form id="firmSiteForm" class="firm-form"><div class="field"><label for="fsRegion">Neuer Standort</label><select id="fsRegion">${free.map((r) => `<option value="${esc(r.id)}">${esc(r.label)} – Kosten ${num(r.cost * 100, 0)}, Energie ${num(r.energy * 100, 0)}${r.sub ? ', Fördergebiet' : ''}</option>`).join('')}</select></div>
      <div class="row-actions"><button type="submit" class="btn">Standort eröffnen</button></div></form>` : ''}`);
}

// ================================================================ 4.–6. Finanzierung
function financeHtml(f, cat) {
  const out = [];
  if (f.fin) out.push(preFinanceHtml(f));
  if (f.ctl) out.push(hedgeHtml(f, cat));
  if (f.mkt) out.push(subsidyHtml(f));
  if (f.mkt && f.status === 'listed') out.push(bondsHtml(f, cat));
  if (f.status === 'listed') out.push(resHtml(f));
  return out.join('');
}
/** Paket 7: Reserve aus dem Börsengang freigeben (Beschluss des Vorstands) */
function resHtml(f) {
  const x = f.acc?.liq?.p6;
  if (!x || !(x.res > 0 || x.rel)) return '';
  const pcs = (x.relShares ?? [0.25, 0.5, 0.75, 1]);
  return card('Reserve aus dem Börsengang', `
    ${help('Was der Börsengang über das Fehlende hinaus einbrachte, liegt als Reserve in der Kasse. Sie ist eine Sicherheit: Solange sie nicht freigegeben ist, zahlt sie weder Erweiterungen noch Tilgungen noch Ausschüttungen, und die Bank rechnet sie zur Mindestkasse. Gibt der Vorstand sie ganz oder teilweise frei, wird der Betrag gewöhnliche Kasse: Über der Mindestkasse bezahlt er im nächsten Abschluss zuerst Erweiterungen und tilgt dann Kredite. Die Freigabe lässt sich nicht zurücknehmen.')}
    <div class="kpis"><div><small>Reserve</small><b>${mio(x.res)}</b><small>bleibt Kasse</small></div><div><small>Mindestkasse</small><b>${mio(x.minCash)}</b><small>übliche Größe der Branche</small></div>${x.rel ? `<div><small>Bisher freigegeben</small><b>${mio(x.rel.sum)}</b></div>` : ''}</div>
    ${f.isFounder && x.res > 0 ? `<form id="firmResForm" class="firm-form"><div class="field"><label for="frShare">Freigeben</label><select id="frShare">${pcs.map((r) => `<option value="${r}"${r === 1 ? ' selected' : ''}>${int(r * 100)} % – etwa ${mio(r * x.res)}</option>`).join('')}</select></div>
      <div class="row-actions"><button type="button" class="btn" data-act="firmResFree" data-res="${Math.round(x.res)}"${x.canRel === false ? ' disabled' : ''}>Reserve freigeben</button></div></form>` : ''}
    ${x.rel?.log?.length ? `<ul class="small firm-dec">${x.rel.log.map((l) => `<li>Tag ${int(l.day)}: ${mio(l.x)} freigegeben, Rest ${mio(l.left)}</li>`).join('')}</ul>` : ''}`);
}
/** eigener Anteil an der Firma (0…1) */
const myShare = (f) => (f.shares > 0 ? (f.mine?.shares ?? 0) / f.shares : 0);
function preFinanceHtml(f) {
  const x = f.fin;
  if (!x.on) return card('Finanzierung vor dem Börsengang', '<p class="muted">Derzeit abgeschaltet.</p>');
  return card('Finanzierung vor dem Börsengang', `
    ${help(`Vor dem Börsengang kann die Firma einen Teil des Quartalsgewinns an alle Inhaber ausschütten (anteilig, nach Abgeltungsteuer ins Depot). Was ausgeschüttet wird, fehlt der Firma als Eigenkapital und für Wachstum. Umgekehrt können Gründer und Mitgründer Geld nachschießen – zum Buchwert je Aktie (kurz nach einer Wertminderung des Firmenwerts zum Anteilswert je Aktie), ohne die anderen zu verwässern.`)}
    <div class="kpis"><div><small>Ausschüttung je Quartal</small><b>${levelE() ? mio(x.rate * levelE()) : pc(x.rate)}</b><small>${levelE() ? `Quote ${pc(x.rate)} · dein Anteil etwa ${mio(x.rate * levelE() * myShare(f))} (≈ ${int((x.rate * levelE() * myShare(f)) / Math.max(1, f.scale ?? 1))} Depot-€ vor Steuer)` : 'Quote'}</small></div><div><small>Bisher ausgeschüttet</small><b>${int(x.paidOut)} Depot-€</b><small>an alle Inhaber</small></div><div><small>Buchwert je Aktie</small><b>${num(x.bps)} €</b>${x.ps != null && x.ps > x.bps + 0.005 ? `<small>Nachschuss zum Anteilswert ${num(x.ps)} € je Aktie (Wertminderung wird noch verteilt)</small>` : ''}</div></div>
    ${x.divRcf > 0 && x.rate > 0 ? `<p class="note small warn"><b>Dividende aus Kreditlinie:</b> Die Kasse über der Mindestkasse reicht für diese Ausschüttung nicht; etwa ${mio(x.divRcf)} zahlte die Kreditlinie.</p>` : ''}
    ${x.why && x.rate > 0 ? `<p class="note small">Nächste Ausschüttung: ${esc(x.why)}</p>` : x.skip ? `<p class="note small">Zuletzt nicht ausgeschüttet: ${esc(x.skip.why)}</p>` : ''}
    ${f.isFounder ? `<form id="firmPreDivForm" class="firm-form"><div class="field"><label for="fnRate">Ausschüttung je Quartal (nur bei Gewinn)</label><select id="fnRate"${x.rateSet ? ' disabled' : ''}>${x.rates.map((r) => `<option value="${r}"${r === x.rate ? ' selected' : ''}>${levelE() ? `etwa ${mio(r * levelE())} je Quartal (${int(r * 100)} % des Quartalsgewinns)` : `${int(r * 100)} % des Quartalsgewinns`}</option>`).join('')}</select></div>
      <div class="row-actions"><button type="submit" class="btn"${x.rateSet ? ' disabled' : ''}>Quote festlegen</button></div></form>` : ''}
    <form id="firmTopUpForm" class="firm-form"><div class="field"><label for="fnAmount">Einlage nachschießen (Depot-€, Maßstab 1 : ${int(f.scale)})</label><input id="fnAmount" type="number" inputmode="numeric" min="${int(x.topUpMin)}" max="${Math.max(x.topUpMin, x.topUpMax)}" step="100" value="${Math.min(Math.max(x.topUpMin, x.topUpMax), 5000)}"></div>
      <p class="small muted">Mindestens ${int(x.topUpMin)}, höchstens ${int(x.topUpMax)} Depot-€ – das sind ${mio(x.topUpMin * f.scale)} bis ${mio(x.topUpMax * f.scale)} in der Firmenkasse (frei verfügbar; alle Einlagen zusammen höchstens der erlaubte Anteil deines Depotwerts). Einmal je Quartal, nicht im Quartal einer Ausschüttung – danach ruht die Ausschüttung ${int(x.hold)} Quartalsberichte.</p>
      <div class="row-actions"><button type="submit" class="btn"${x.topUpDone || x.topUpBlocked || x.topUpMax < x.topUpMin ? ' disabled' : ''}>Nachschießen</button></div></form>`);
}
function hedgeHtml(f, cat) {
  const c = f.ctl;
  // schmale Tabelle (passt in die Karte): Richtung unter dem Instrument, Bezugspreis heute unter dem Terminpreis
  const open = c.hedges.length ? `<div class="scroll-x"><table class="mini-t hedge-t"><thead><tr><th>Instrument</th><th class="num">Nennwert</th><th class="num">Termin<small class="block">heute</small></th><th class="num">Stand</th><th class="num">fällig</th></tr></thead><tbody>${c.hedges.map((h) => `<tr><td>${esc(cat.hedges.find((x) => x.id === h.inst)?.label ?? h.inst)}<small class="block muted">${h.side === 'long' ? 'gegen Anstieg' : 'gegen Rückgang'}</small></td><td class="num">${mio(h.notional)}</td><td class="num">${num(h.lock)}<small class="block muted">${num(h.now)}</small></td><td class="num ${h.pnl >= 0 ? 'up' : 'down'}">${mio(h.pnl)}</td><td class="num">in ${int(h.left)} T.</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small">Keine offene Absicherung.</p>';
  return card('Absicherung (Strom, Gas, Öl, Dollar)', `
    ${help(`Die Bank sichert Preise für bis zu vier Quartale zum Terminpreis ab – der Terminpreis rechnet schon ein, dass Preise zum Mittel zurückkehren. Abgerechnet wird bei Fälligkeit zum Bezugspreis (innerer Wert, nicht der Börsenkurs), echt aus der Firmenkasse. Wer mehr absichert als den eigenen Bedarf, wettet; die Gebühr (${pc(c.hedgeFee ?? 0.012, 1)} des Nennwerts je Quartal Laufzeit${c.hedgeFeeK < 1 ? `, mit Finanzvorstand ${pc(1 - c.hedgeFeeK, 1)} günstiger` : ''}) zahlt man immer, sofort bei Abschluss.`)}
    ${open}
    <p class="small muted">${exposureText(c)} Höchstens ${pc(c.hedgeMaxK)} davon je Instrument. Ergebnis bisher: <b class="${c.hedgePnl >= 0 ? 'up' : 'down'}">${mio(c.hedgePnl)}</b> nach Gebühren.</p>
    ${f.isFounder ? `<form id="firmHedgeForm" class="firm-form"><div class="row2">
      <div class="field"><label for="fhInst">Instrument</label><select id="fhInst">${opt(cat.hedges, 'gas')}</select></div>
      <div class="field"><label for="fhSide">Richtung</label><select id="fhSide"><option value="long">gegen steigende Preise</option><option value="short">gegen fallende Preise</option></select></div></div>
      <div class="row2"><div class="field"><label for="fhFrac">Umfang (Anteil der Bezugsgröße)</label><select id="fhFrac">${[0.25, 0.5, 0.75, 1, 1.5].filter((x) => x <= c.hedgeMaxK + 1e-9).map((x) => `<option value="${x}"${x === 0.5 ? ' selected' : ''}>${int(x * 100)} %</option>`).join('')}</select></div>
      <div class="field"><label for="fhQ">Laufzeit</label><select id="fhQ">${[1, 2, 3, 4].map((q) => `<option value="${q}"${q === 2 ? ' selected' : ''}>${q} Quartal${q > 1 ? 'e' : ''}</option>`).join('')}</select></div></div>
      <div class="row-actions"><button type="submit" class="btn">Absichern</button></div></form>` : ''}
    ${c.hedgeLog?.length ? `<details><summary>Abgerechnet</summary><ul class="small firm-dec">${c.hedgeLog.map((h) => `<li>Tag ${int(h.day)}: ${esc(cat.hedges.find((x) => x.id === h.inst)?.label ?? h.inst)} ${num(h.lock)} → ${num(h.now)}: <span class="${h.pnl >= 0 ? 'up' : 'down'}">${mio(h.pnl)}</span></li>`).join('')}</ul></details>` : ''}`);
}
function subsidyHtml(f) {
  const m = f.mkt;
  if (!m.subsOn) return '';
  return card('Förderprogramme', `
    ${help(`Das Ministerium für Wirtschaft Wiboriens fördert aus dem Staatshaushalt – immer mit Auflage. Wird die Auflage während der Laufzeit verletzt, fordert es 110 % zurück. Nach Lobbyarbeit gibt es eine Karenzzeit; jedes Programm einmal je Firma.`)}
    ${m.subsidy ? `<p class="${m.subsidy.ok ? '' : 'down'}"><b>${esc(m.subsidy.label)}</b>: ${mio(m.subsidy.amount)} erhalten, Auflage noch ${int(m.subsidy.left)} ${plural(m.subsidy.left, 'Quartal', 'Quartale')}: ${esc(m.subsidy.cond)} – ${m.subsidy.ok ? 'erfüllt' : 'derzeit verletzt!'}</p>` : ''}
    ${m.lobbyBlock ? '<p class="note small">Karenzzeit nach Lobbyarbeit – derzeit keine Förderung.</p>' : ''}
    <ul class="firm-dec">${m.programs.filter((x) => x.id !== m.subsidy?.id).map((x) => `<li><b>${esc(x.label)}</b> – ${mio(x.amount)}, Auflage ${int(x.quarters)} Quartale: ${esc(x.cond)} ${x.had ? '<span class="muted small">(schon erhalten)</span>' : f.isFounder && !m.subsidy ? `<button type="button" class="btn small${x.ok ? '' : ' ghost'}" data-act="firmSubsidy" data-id="${esc(x.id)}" data-label="${esc(x.label)}"${x.ok && !m.lobbyBlock ? '' : ' disabled'}>Beantragen</button>` : ''}${!x.ok && !x.had ? ' <span class="muted small">Auflage nicht erfüllt</span>' : ''}</li>`).join('')}</ul>
    ${m.subsHist.length ? `<p class="small muted">Bisher: ${m.subsHist.map((x) => `${esc(m.programs.find((y) => y.id === x.id)?.label ?? x.id)} (${esc(x.how)})`).join(', ')}</p>` : ''}`);
}
function bondsHtml(f, cat) {
  const m = f.mkt;
  if (!m.bondsOn) return '';
  const live = m.bonds.filter((b) => b.status === 'live');
  return card('Firmenanleihen', `
    ${help(`Die Firma kann Anleihen ausgeben, die Mitspieler über die Emissionsbank zeichnen. Der Kupon richtet sich nach Note und Laufzeit; der Kurs ist der Barwert. Ihr als Gründergruppe kauft nicht mit. Geht die Firma pleite, erhalten die Gläubiger nur die Erlösquote aus dem Insolvenzverfahren.`)}
    ${m.bonds.length ? `<div class="scroll-x"><table class="mini-t"><thead><tr><th>Anleihe</th><th class="num">Nennwert</th><th class="num">gezeichnet</th><th class="num">Kurs</th><th class="num">Rendite</th><th>Status</th></tr></thead><tbody>${m.bonds.map((b) => `<tr><td>${esc(b.name)}<br><small class="muted">fällig Tag ${int(b.matDay)}</small></td><td class="num">${mio(b.face * f.scale)}</td><td class="num">${mio(b.held * f.scale)}</td><td class="num">${b.px != null ? num(b.px) : '–'}</td><td class="num">${b.y != null ? `${num(b.y)} %` : '–'}</td><td>${b.status === 'live' ? 'läuft' : b.status === 'repaid' ? 'zurückgezahlt' : 'ausgefallen'}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${f.isFounder ? `<form id="firmBondForm" class="firm-form"><div class="row2">
      <div class="field"><label for="fbnFace">Nennwert (Mio. €)</label><input id="fbnFace" type="number" inputmode="decimal" min="${(5000 * f.scale) / 1e6}" step="0.5" max="${Math.max(5000, Math.floor(m.bondMax)) * f.scale / 1e6}" value="${(Math.max(5000, Math.min(m.bondMax, 10000)) * f.scale) / 1e6}" data-scale="${Number(f.scale) || 1}"></div>
      <div class="field"><label for="fbnTerm">Laufzeit</label><select id="fbnTerm">${cat.terms.map((t) => `<option value="${t}"${t === 3 ? ' selected' : ''}>${t} Jahre${m.bondQuote ? ` – Kupon ${num(m.bondQuote[t], 3)} %` : ''}</option>`).join('')}</select></div></div>
      <p class="small muted">Rahmen noch ${mio(m.bondMax * f.scale)} (alle Anleihen höchstens ein Fünftel des Eigenkapitals), höchstens zwei laufende Anleihen. Mitspieler zeichnen in Depot-€ (Maßstab 1 : ${int(f.scale)}). Gibt es einen Aufsichtsrat, muss er zustimmen.</p>
      <div class="row-actions"><button type="submit" class="btn"${live.length >= 2 || m.bondMax < 5000 ? ' disabled' : ''}>Anleihe ausgeben</button></div></form>` : ''}`);
}

// ================================================================ 7. Partner, Wettbewerb, Aufsichtsrat
function partnerHtml(f, cat) {
  const m = f.mkt;
  if (!m.partnersOn) return card('Partner', '<p class="muted">Partnerschaften sind derzeit abgeschaltet.</p>');
  const inc = m.jvIn.length ? `<h3 class="h4">Vorschläge an euch</h3>${m.jvIn.map((x) => `<div class="firm-proj"><p><b>${esc(x.fromName)}</b>: ${x.kind === 'jv' ? `Joint Venture (${esc(x.params.size)}), Partner trägt ${pc(x.params.share)} und erhält ${pc(x.params.share)}` : `Liefervertrag, Partner ${x.params.role === 'liefert' ? 'liefert an euch' : 'bezieht von euch'}, ${int(x.params.quarters)} Quartale, ${x.params.price ? `Preis ${x.params.price > 0 ? '+' : '−'}${pc(Math.abs(x.params.price))}` : 'Marktpreis'}`}</p>
    ${f.isFounder ? `<button type="button" class="btn small buy" data-act="firmPartnerAns" data-op="accept" data-id="${esc(x.id)}">Annehmen</button> <button type="button" class="btn small ghost" data-act="firmPartnerAns" data-op="decline" data-id="${esc(x.id)}">Ablehnen</button>` : ''}</div>`).join('')}` : '';
  const sup = m.supply.length ? `<h3 class="h4">Lieferverträge</h3><ul class="firm-dec">${m.supply.map((c) => `<li>${c.role === 'liefert' ? 'Ihr liefert an' : 'Ihr bezieht von'} <b>${esc(c.partnerName)}</b> – ${mio(c.vol)} je Quartal, ${c.price ? `Preis ${c.price > 0 ? '+' : '−'}${pc(Math.abs(c.price))}` : 'Marktpreis'}, noch ${int(c.left)} ${plural(c.left, 'Quartal', 'Quartale')}${f.isFounder ? ` <button type="button" class="btn small ghost" data-act="firmSupplyEnd" data-id="${esc(c.id)}">Kündigen</button>` : ''}</li>`).join('')}</ul>` : '';
  return card('Joint Ventures & Lieferverträge', `
    ${help(`Mit anderen Spielerfirmen: Ein Joint Venture ist ein gemeinsames Projekt – Kosten und Ertrag teilt ihr im selben Verhältnis. Lieferverträge gibt es nur zwischen verschiedenen Branchen; beide Seiten werden etwas effizienter. Zwischen Freunden und Clan-Mitgliedern gilt der Marktpreis, zwischen Konten vom selben Anschluss gar kein Vertrag (Börsenaufsicht).`)}
    ${inc}${sup}
    ${f.isFounder && m.partners.length ? `<form id="firmPartnerForm" class="firm-form">
      <div class="row2"><div class="field"><label for="fpaTo">Partnerfirma</label><select id="fpaTo">${m.partners.map((q) => `<option value="${esc(q.symbol)}">${esc(q.name)} (${esc(q.sectorName)})</option>`).join('')}</select></div>
        <div class="field"><label for="fpaKind">Art</label><select id="fpaKind"><option value="jv">Joint Venture</option><option value="supply">Liefervertrag</option></select></div></div>
      <div class="row2"><div class="field"><label for="fpaShare">Joint Venture: euer Anteil</label><select id="fpaShare">${cat.jvShares.map((x) => `<option value="${x}"${x === 0.5 ? ' selected' : ''}>${int(x * 100)} %</option>`).join('')}</select></div>
        <div class="field"><label for="fpaSize">Joint Venture: Umfang</label><select id="fpaSize">${opt(cat.sizes, 'mittel')}</select></div></div>
      <div class="row2"><div class="field"><label for="fpaRole">Liefervertrag: ihr …</label><select id="fpaRole"><option value="liefert">liefert</option><option value="bezieht">bezieht</option></select></div>
        <div class="field"><label for="fpaPrice">Liefervertrag: Preis</label><select id="fpaPrice">${cat.supplyPrices.map((x) => `<option value="${x}"${x === 0 ? ' selected' : ''}>${x ? `${x > 0 ? '+' : '−'}${int(Math.abs(x) * 100)} % zum Marktpreis` : 'Marktpreis'}</option>`).join('')}</select></div></div>
      <div class="field"><label for="fpaQ">Liefervertrag: Laufzeit</label><select id="fpaQ">${cat.supplyQ.map((x) => `<option value="${x}"${x === 4 ? ' selected' : ''}>${x} Quartale</option>`).join('')}</select></div>
      <div class="row-actions"><button type="submit" class="btn">Vorschlagen</button></div></form>` : !m.partners.length ? '<p class="muted small">Es gibt gerade keine andere Spielerfirma für eine Partnerschaft.</p>' : ''}`);
}
function competitionHtml(f) {
  const m = f.mkt, k = m.competition;
  const sh = f.depth?.share;
  // Die Anbieter-Tabelle steht unter „Produkte“ (Marktanteil aus den Umsätzen); hier nur die Spielerfirmen mit ihrer Marke
  const peers = k.rows.filter((r) => !r.me);
  return card('Wettbewerb in der Branche', `
    ${sh ? `<p class="small">Euer Marktanteil: <b>${pc(sh.now, 1)}</b>${sh.rank ? `, Platz ${int(sh.rank)} von ${int(sh.n)}` : ''}. <button type="button" class="linkish" data-act="firmTab" data-tab="geschaeft/produkte">Alle Anbieter unter „Produkte & Projekte“</button></p>` : ''}
    ${peers.length ? `<div class="scroll-x"><table class="mini-t"><thead><tr><th>Spielerfirma derselben Branche</th><th class="num">Marke</th></tr></thead><tbody>
      ${peers.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${int(r.brand)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small">Keine andere Spielerfirma in eurer Branche – ein Preiskampf träfe nur die Computerfirmen.</p>'}
    <p class="small">Preiskampf: Ihr senkt die Preise – das kostet einmalig etwa ${mio(m.warCost)}, bringt etwas Marktanteil und drückt die Marge der Spielerfirmen derselben Branche. Höchstens alle zwei Quartale.</p>
    ${f.isFounder ? `<div class="row-actions"><button type="button" class="btn ghost" data-act="firmPriceWar"${m.warOk ? '' : ' disabled'}>Preiskampf beginnen</button></div>` : ''}`);
}
function boardHtml(f) {
  const m = f.mkt;
  return card('Aufsichtsrat', `
    ${help(`Die drei größten Aktionäre außerhalb der Gründergruppe (ab ${eur(m.boardMin, 0)} Aktienbesitz) bilden den Aufsichtsrat. Großprojekte, Anleihen, Joint Ventures und neue Standorte brauchen seine Zustimmung; ohne Mehrheit dagegen gilt ein Antrag nach Fristablauf als genehmigt.`)}
    ${m.board.length ? `<ul class="firm-dec">${m.board.map((x) => `<li>${esc(x.name)} – ${pc(x.pct, 1)}</li>`).join('')}</ul>` : `<p class="muted small">${f.status === 'listed' ? 'Derzeit hat kein Aktionär genug Anteile für einen Sitz – der Vorstand entscheidet allein.' : 'Den Aufsichtsrat gibt es erst nach dem Börsengang.'}</p>`}
    ${m.boardReq ? `<p class="note small">Offener Antrag: <b>${esc(m.boardReq.label)}</b> (${esc(m.boardReq.text)}) – ${int(m.boardReq.votes)} von ${int(m.boardReq.seats)} Stimmen, Entscheidung bis Handelstag ${int(m.boardReq.due)}.</p>` : ''}
    ${m.boardLog.length ? `<ul class="small firm-dec">${m.boardLog.map((x) => `<li>Tag ${int(x.day)}: ${esc(x.text)} – <span class="${x.ok ? 'up' : 'down'}">${x.ok ? 'genehmigt' : 'abgelehnt'}</span> (${int(x.yes)}:${int(x.no)})</li>`).join('')}</ul>` : ''}`);
}

// ================================================================ 8. Marke und Investorentag
function brandHtml(f, cat) {
  const b = f.ctl.brand;
  return card('Marke', `
    <div class="kpis"><div><small>Markenwert</small><b>${int(b.value)}</b><small>${esc(b.text)}</small></div><div><small>Wirkung auf den Gewinn</small><b class="${b.mult >= 1 ? 'up' : 'down'}">${b.multE != null ? `${sMio(b.multE)}` : sgnP(b.mult - 1)}</b><small>${b.multE != null ? `je Quartal (${sgnP(b.mult - 1)})` : ''}</small></div><div><small>Werbekosten je Quartal</small><b>${mio(b.adCost)}</b></div><div><small>Konsumklima</small><b>${sgnP(b.climate, 0)}</b></div></div>
    ${help(`Werbung baut den Markenwert über mehrere Quartale auf; sie wirkt stärker, wenn die Leute in Wiborien gern einkaufen. ${b.consumer ? 'Eure Branche verkauft nah am Endkunden – die Marke zählt hier besonders.' : 'In eurer Branche zählt die Marke weniger als bei Endkunden-Geschäften.'} Eine starke Marke hilft auch bei Ausschreibungen und der Belegschaft.`)}
    ${f.isFounder ? `<form id="firmBrandForm" class="firm-form"><div class="field"><label for="fmAds">Werbebudget</label><select id="fmAds">${opt(cat.ads, b.ads)}</select></div><div class="row-actions"><button type="submit" class="btn">Übernehmen</button></div></form>` : ''}`);
}
function idayHtml(f, cat) {
  const c = f.ctl, d = c.iday;
  if (f.status !== 'listed') return card('Investorentag', '<p class="muted">Einen Investorentag gibt es nach dem Börsengang – einmal je Saison.</p>');
  const qa = d?.questions?.length ? `<ul class="firm-dec">${d.questions.map((x) => `<li><b>${esc(x.name)}</b>: ${esc(x.text)}${x.answer ? `<br><span class="small">Antwort: ${esc(x.answer)}</span>` : x.auto ? `<br><span class="small">Antwort aus dem Vorstandsbüro: ${esc(x.auto.text)}</span>` : f.isFounder && !d.report ? `<form class="inline-form firm-ans-f" data-id="${esc(x.id)}"><label class="sr" for="fqA-${esc(x.id)}">Antwort</label><input id="fqA-${esc(x.id)}" maxlength="300" placeholder="Antwort des Vorstands"><button type="submit" class="btn small">Antworten</button></form>` : ''}</li>`).join('')}</ul>` : '';
  return card('Investorentag', `
    ${help(`Einmal je Saison: Ihr veröffentlicht einen Aktionärsbrief, Mitspieler stellen Fragen, nach zwei Handelstagen berichtet die Börsenzeitung. Beantwortete Fragen stärken das Ansehen; ein selbstkritischer Ton nach verfehlten Prognosen schafft Vertrauen, Schönfärberei nicht.`)}
    ${d && c.idayDone ? `<p><b>Aktionärsbrief</b> (${esc(cat.tones.find((t) => t.id === d.tone)?.label ?? d.tone)}): ${esc(d.letter)}</p>${qa}${d.report ? `<p class="small"><b>Börsenzeitung:</b> ${esc(d.report.text)}</p>` : `<p class="small muted">Investorentag am Handelstag ${int(d.day)}.</p>`}`
      : f.isFounder ? `<form id="firmIdayForm" class="firm-form" data-draft><div class="field"><label for="fiTone">Ton des Aktionärsbriefs</label><select id="fiTone">${opt(cat.tones, 'nuechtern', (t) => `${t.label} – ${t.short}`)}</select></div><div class="row-actions"><button type="submit" class="btn">Investorentag ankündigen</button></div></form>` : '<p class="muted small">In dieser Saison noch nicht angekündigt.</p>'}`);
}

// ================================================================ Öffentlicher Teil (Unternehmensansicht)
/** Kasten für die Unternehmensansicht: Projekte, Krisen, Aufsichtsrat (Abstimmen), Anleihen (Zeichnen), Investorentag */
export function publicCtlHtml(f, sym, o = {}) {
  const c = f?.ctl;
  if (!c) return '';
  const parts = [];
  if (c.projects?.length || c.launches) parts.push(`<p class="small">Projekte: ${c.projects.map((x) => `${esc(x.name)} (${esc(x.stage)}${x.jv ? ', Joint Venture' : ''})`).join(', ') || 'keine laufenden'}${c.launches ? ` · ${int(c.launches)} ${plural(c.launches, 'Produkt', 'Produkte')} eingeführt` : ''}</p>`);
  parts.push(`<p class="small muted">Belegschaft: Stimmung ${esc(c.staffMood)}${c.strikes ? `, ${int(c.strikes)} ${plural(c.strikes, 'Streik', 'Streiks')}` : ''} · Standorte: ${c.sites.map(esc).join(', ')} · Marke ${esc(c.brand)} · ${esc(c.ads ?? '')}${c.subsidy ? ` · Förderung: ${esc(c.subsidy)}` : ''}${c.contracts?.length ? ` · Staatsauftrag: ${esc(c.contracts[0].title)}` : ''}</p>`);
  if (c.crises?.length) parts.push(`<p class="small">Krisen: ${c.crises.slice(0, 3).map((x) => `${esc(x.title)} – „${esc(x.choice)}“`).join(' · ')}</p>`);
  if (c.board?.length || c.boardReq) {
    const r = c.boardReq;
    parts.push(`<p class="small">Aufsichtsrat: ${c.board.map((x) => `${esc(x.name)} (${frac(x.pct, 1)})`).join(', ') || '–'}</p>
      ${r ? `<p class="note small">Antrag: <b>${esc(r.label)}</b> – ${esc(r.text)}, bis Handelstag ${int(r.due)}.${r.mySeat ? (r.myVote == null ? ` <button type="button" class="btn small buy" data-act="firmBoardVote" data-sym="${esc(sym)}" data-yes="1">Zustimmen</button> <button type="button" class="btn small sell" data-act="firmBoardVote" data-sym="${esc(sym)}" data-yes="0">Ablehnen</button>` : ` Deine Stimme: ${r.myVote ? 'dafür' : 'dagegen'}.`) : ''}</p>` : ''}`);
  }
  const live = (c.bonds ?? []).filter((b) => b.status === 'live');
  if (live.length || (c.bonds ?? []).some((b) => b.status === 'default')) parts.push(`<p class="small">Anleihen: ${(c.bonds ?? []).map((b) => `${esc(b.name)} (${b.status === 'live' ? `fällig Tag ${int(b.matDay)}` : b.status === 'default' ? `ausgefallen, Quote ${frac(b.recovery, 0)}` : 'zurückgezahlt'})`).join(' · ')}${live.length ? ` <button type="button" class="btn small ghost" data-act="firmBondsOpen" data-sym="${esc(sym)}">Zeichnen oder verkaufen</button>` : ''}</p>`);
  const d = c.iday;
  if (d) parts.push(`<details${d.report ? '' : ' open'}><summary>Investorentag (Handelstag ${int(d.day)})</summary><p class="small"><b>Aktionärsbrief</b> (${esc(d.tone)}): ${esc(d.letter)}</p>
    ${d.questions.length ? `<ul class="small plain">${d.questions.map((q) => `<li><b>${esc(q.name)}</b>: ${esc(q.text)}${q.answer ? ` – <i>${esc(q.answer)}</i>` : q.auto ? ` – <i>${esc(q.auto.text)}</i> <small class="muted">(Vorstandsbüro)</small>` : ''}</li>`).join('')}</ul>` : ''}
    ${d.report ? `<p class="small"><b>Börsenzeitung:</b> ${esc(d.report.text)}</p>` : `<form class="inline-form firm-q-f" data-sym="${esc(sym)}"><label class="sr" for="fqQ-${esc(sym)}">Frage an den Vorstand</label><input id="fqQ-${esc(sym)}" maxlength="200" placeholder="Deine Frage an den Vorstand"><button type="submit" class="btn small">Fragen</button></form>`}</details>`);
  if (o.info !== false) parts.push(publicInfoHtml(f, sym));   // grobe Gewinnbrücke, Pressemitteilungen (firmpub.js zeigt sie selbst)
  return `<div class="firm-ctl-pub">${parts.join('')}</div>`;
}

/** Anleihen kaufen/verkaufen (Dialog) */
async function bondsDialog(sym) {
  let list;
  try { list = (await request('firmBonds')).firmBonds.filter((b) => b.symbol === sym); } catch (e) { toast(e.message, 'err'); return; }
  if (!list.length) { toast('Keine Anleihe im Handel.', 'err'); return; }
  const b = list[0];
  const html = `<p class="small">${esc(b.name)}: Kupon ${num(b.coupon, 3)} %, Laufzeit noch ${num(b.T, 1)} Jahre, Note ${esc(b.rating ?? '–')}. Geld ${num(b.bid)} / Brief ${num(b.ask)} je 100 € Nennwert (Rendite ${num(b.y)} %). Frei bei der Emissionsbank: ${eur(b.free, 0)}. Du hältst ${eur(b.mine, 0)} Nennwert.</p>
    <p class="small muted">Kupons kommen vierteljährlich ins Depot (abgeltungsteuerpflichtig). Bei Insolvenz der Firma gibt es nur die Erlösquote. Zum Saisonende gehen die Anleihen mit dem Depot an die Emissionsbank zurück.</p>`;
  if (b.insider) { await ask({ title: 'Anleihe', html: `${html}<p class="note small">Als Gründer oder Mitgründer zeichnest du keine eigenen Anleihen.</p>`, ok: 'Schließen' }); return; }
  const face = await ask({ title: `Anleihe ${b.firm}`, html, input: { label: 'Nennwert in € (positiv = kaufen, negativ = verkaufen)', type: 'number', value: 1000, step: 100 }, ok: 'Ausführen' });
  const n = Math.round(Number(face));
  if (!n) return;
  try {
    await request('firmBond', { op: n > 0 ? 'buy' : 'sell', id: b.id, face: Math.abs(n) });
    toast(n > 0 ? 'Anleihe gezeichnet.' : 'Anleihe verkauft.', 'ok');
  } catch (e) { toast(e.message, 'err'); }
}

/** Ereignisse (einmal registriert): run(type, data, msg) aus firm.js, render() zum Neuzeichnen */
export function initFirmCtl({ run, render, reloadCompany, goArea }) {
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'firmTab') goArea(a.dataset.tab, { nav: a.dataset.nav === '1' });
    else if (await riskAct(act, a, run)) { /* Vorstandsanlass, Bankgespräch, Stufenwahl (firmrisk.js) */ }
    else if (act === 'firmCrisisOpt') { if (await ask({ title: `„${a.dataset.label}“ wählen?`, text: `Sofort ${a.dataset.cost} aus der Firmenkasse, der Rest zeigt sich mit den nächsten Zahlen. Die Reaktion lässt sich nicht zurücknehmen.`, ok: `„${a.dataset.label}“ wählen`, cancel: 'Noch überlegen' })) run('firmCrisis', { option: a.dataset.opt }, `Krise: „${a.dataset.label}“ gewählt – sofort ${a.dataset.cost}, der Rest mit den nächsten Zahlen.`); }
    else if (act === 'firmProjAccel') { if (await ask({ title: 'Projekt beschleunigen?', text: 'Die nächste Stufe wird gleich mitbezahlt und am selben Tag wie die laufende entschieden – ihre Laufzeit entfällt, aber teurer und riskanter.', ok: 'Beschleunigen' })) run('firmProject', { op: 'accel', id: a.dataset.id }, 'Projekt beschleunigt.'); }
    else if (act === 'firmProjStop') { if (await ask({ title: 'Projekt abbrechen?', text: `Die bisherigen Kosten${a.dataset.spent ? ` (${a.dataset.spent})` : ''} sind verloren; es entstehen keine weiteren.`, ok: 'Projekt abbrechen', cancel: 'Weiterlaufen lassen', danger: true })) run('firmProject', { op: 'stop', id: a.dataset.id }, 'Projekt abgebrochen.'); }
    else if (act === 'firmSiteClose') { if (await ask({ title: 'Standort schließen?', text: 'Die Schließung kostet eine Abfindung aus der Firmenkasse.', ok: 'Standort schließen', cancel: 'Behalten', danger: true })) run('firmSite', { close: a.dataset.region }, 'Standort geschlossen.'); }
    else if (act === 'firmSubsidy') { if (await ask({ title: `„${a.dataset.label}“ beantragen?`, text: 'Wird die Auflage während der Laufzeit verletzt, fordert das Ministerium 110 % zurück.', ok: 'Beantragen' })) run('firmSubsidy', { id: a.dataset.id }, (r) => `Förderung „${a.dataset.label}“ bewilligt${fv(r)?.mkt?.subsidy ? ` – Auflage: ${fv(r).mkt.subsidy.cond ?? 'einhalten'}` : ''}.`); }
    else if (act === 'firmResFree') {
      const sh = Number(document.getElementById('frShare')?.value);
      const amt = Number.isFinite(sh) ? sh * (Number(a.dataset.res) || 0) : 0;
      if (Number.isFinite(sh) && sh > 0 && await ask({ title: 'Reserve aus dem Börsengang freigeben?', text: `Der Vorstand gibt ${int(sh * 100)} % der Reserve frei (etwa ${mio(amt)}). Der Betrag wird gewöhnliche Kasse und bezahlt ab dem nächsten Abschluss Erweiterungen und Tilgungen. Die Freigabe lässt sich nicht zurücknehmen.`, ok: 'Freigeben', cancel: 'Noch überlegen' })) run('firmRes', { share: sh }, 'Reserve freigegeben.');
    }
    else if (act === 'firmPartnerAns') run('firmPartner', { op: a.dataset.op, id: a.dataset.id }, a.dataset.op === 'accept' ? 'Vorschlag angenommen.' : 'Vorschlag abgelehnt.');
    else if (act === 'firmSupplyEnd') { if (await ask({ title: 'Liefervertrag kündigen?', text: 'Bei vorzeitiger Kündigung erhält der Partner eine Vertragsstrafe.', ok: 'Kündigen', danger: true })) run('firmPartner', { op: 'end', id: a.dataset.id }, 'Vertrag gekündigt.'); }
    else if (act === 'firmPriceWar') { if (await ask({ title: 'Preiskampf beginnen?', text: 'Kostet sofort Geld aus der Firmenkasse und trifft die Mitbewerber; öffentlich.', ok: 'Preise senken', danger: true })) run('firmPartner', { op: 'pricewar' }, (r) => `Preiskampf begonnen – rund ${mio(fv(r)?.mkt?.warCost ?? 0)} Kosten; die Wirkung zeigt sich mit den nächsten Zahlen.`); }
    else if (act === 'firmBoardVote') {
      try { await request('firmPartner', { op: 'vote', symbol: a.dataset.sym, yes: a.dataset.yes === '1' }); toast('Stimme abgegeben.', 'ok'); reloadCompany?.(a.dataset.sym); } catch (err) { toast(err.message, 'err'); }
    } else if (act === 'firmBondsOpen') { await bondsDialog(a.dataset.sym); reloadCompany?.(a.dataset.sym); }
  });
  document.addEventListener('submit', async (e) => {
    const t = e.target;
    // Werte sofort festhalten: Während der Rückfrage kann die Seite im Hintergrund neu zeichnen und die Auswahl zurücksetzen
    const snap = Object.fromEntries([...(t.elements ?? [])].filter((x) => x.id).map((x) => [x.id, x.value]));
    const val = (id) => (id in snap ? snap[id] : $(`#${id}`)?.value);
    if (t.id === 'firmProjForm') { e.preventDefault(); const size = val('fpSize'), budget = val('fpBudget'), succOf = val('fpSucc') || null; run('firmProject', { op: 'start', size, budget, ...(succOf ? { succOf } : {}) }, (r) => { const p = fv(r)?.ctl?.projects?.at(-1); return p ? `Projekt „${p.name}“ gestartet (${p.size ?? size})${Number.isFinite(p.stageEnd) ? ` – erste Entscheidung am ${dayLbl(p.stageEnd, { year: false })}` : ''}.` : 'Projekt gestartet.'; }); }
    else if (t.classList.contains('firm-proj-f')) { e.preventDefault(); run('firmProject', { op: 'budget', id: t.dataset.id, budget: t.querySelector('select').value }, 'Projektbudget geändert – gilt ab der nächsten Stufe.'); }
    else if (t.classList.contains('firm-bid-f')) { e.preventDefault(); const bid = t.querySelector('select').value; if (await ask({ title: 'Angebot abgeben?', text: 'Nach der Vergabe werden alle Angebote veröffentlicht. Kostenabweichungen gehen zulasten der Firma.', ok: 'Abgeben' })) run('firmBid', { id: t.dataset.id, bid }, 'Angebot abgegeben.'); }
    else if (t.id === 'firmStaffForm') { e.preventDefault(); run('firmStaff', { wage: val('fsWage') }, (r) => { const st = fv(r)?.ctl?.staff; return st ? `Lohnniveau geändert – Stimmung ${int(st.mood)} (${st.moodText}).` : 'Lohnniveau geändert.'; }); }
    else if (t.id === 'firmSiteForm') { e.preventDefault(); if (await ask({ title: 'Standort eröffnen?', text: 'Kostet einmalig Geld aus der Firmenkasse.', ok: 'Eröffnen' })) { const region = val('fsRegion'), name = $('#fsRegion')?.selectedOptions?.[0]?.textContent ?? region; run('firmSite', { open: region }, (r) => (fv(r)?.mkt?.boardReq ? `Standort ${name}: Antrag liegt beim Aufsichtsrat.` : `Standort ${name} eröffnet.`)); } }
    else if (t.id === 'firmHedgeForm') { e.preventDefault(); if (await ask({ title: 'Absicherung abschließen?', text: 'Die Gebühr wird sofort fällig; Gewinn oder Verlust bei Fälligkeit gehen in die Firmenkasse.', ok: 'Absichern' })) run('firmHedge', { inst: val('fhInst'), side: val('fhSide'), frac: Number(val('fhFrac')), quarters: Number(val('fhQ')) }, 'Absicherung abgeschlossen.'); }
    else if (t.id === 'firmBondForm') {
      e.preventDefault();
      const scale = Number($('#fbnFace')?.dataset.scale) || 1, m = Number(String(val('fbnFace')).replace(',', '.'));
      const face = Math.round((m * 1e6) / scale), term = Number(val('fbnTerm'));
      if (await ask({ title: `Anleihe über ${mio(face * scale)} ausgeben?`, text: `Laufzeit ${term} Jahre; der Kupon läuft bis zur Fälligkeit. Mitspieler zeichnen ${int(face)} Depot-€ Nennwert; die Gründergruppe nicht.`, ok: 'Anleihe ausgeben', cancel: 'Zurück' })) run('firmBond', { op: 'issue', face, term }, 'Anleihe ausgegeben oder dem Aufsichtsrat vorgelegt.');
    }
    else if (t.id === 'firmPreDivForm') { e.preventDefault(); run('firmPreDiv', { rate: Number(val('fnRate')) }, 'Ausschüttungsquote festgelegt.'); }
    else if (t.id === 'firmTopUpForm') { e.preventDefault(); const amount = Number(val('fnAmount')); if (await ask({ title: `${int(amount)} Depot-€ nachschießen?`, cancel: 'Zurück', text: 'Das Geld geht aus deinem Depot in die Firmenkasse; du erhältst neue Aktien zum Buchwert. Zurück gibt es es nur über Ausschüttungen, den Börsengang oder das Auflösen.', ok: 'Nachschießen' })) run('firmTopUp', { amount }, 'Einlage nachgeschossen.'); }
    else if (t.id === 'firmPartnerForm') {
      e.preventDefault();
      const kind = val('fpaKind');
      const d = kind === 'jv' ? { op: 'propose', kind, to: val('fpaTo'), share: Number(val('fpaShare')), size: val('fpaSize') } : { op: 'propose', kind, to: val('fpaTo'), role: val('fpaRole'), price: Number(val('fpaPrice')), quarters: Number(val('fpaQ')) };
      run('firmPartner', d, 'Vorschlag gesendet.');
    } else if (t.id === 'firmBrandForm') { e.preventDefault(); run('firmBrand', { ads: val('fmAds') }, (r) => { const b = fv(r)?.ctl?.brand; return b ? `Werbung: ${b.adCost ? `${mio(b.adCost)} je Quartal` : 'keine'} – Markenwert ${int(b.value)} (${b.text}).` : 'Werbebudget geändert.'; }); }
    else if (t.id === 'firmIdayForm') { e.preventDefault(); if (await ask({ title: 'Investorentag ankündigen?', text: 'Der Aktionärsbrief wird sofort veröffentlicht; Mitspieler können zwei Handelstage lang Fragen stellen.', ok: 'Ankündigen' })) run('firmIday', { tone: val('fiTone') }, 'Investorentag angekündigt.', t); }
    else if (t.classList.contains('firm-ans-f')) { e.preventDefault(); run('firmAnswer', { id: t.dataset.id, text: t.querySelector('input').value.trim() }, 'Antwort veröffentlicht.'); }
    else if (t.classList.contains('firm-q-f')) {
      e.preventDefault();
      try { await request('firmQuestion', { symbol: t.dataset.sym, text: t.querySelector('input').value.trim() }); toast('Frage gestellt.', 'ok'); reloadCompany?.(t.dataset.sym); } catch (err) { toast(err.message, 'err'); }
    }
  });
}
