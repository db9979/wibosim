// Meine Firma, Cockpit (Übersicht): Kopf mit Bild des Firmensitzes, Name und vier Kennzahlen; „Jetzt entscheiden“ mit den
// Möglichkeiten direkt zum Antippen (firmchoice.js); Verlauf von Umsatz und Ergebnis mit einem Satz dazu; „Zuletzt
// passiert“ und „Als Nächstes“ nebeneinander. Nur Darstellung aus firmView.firm, ohne eigenen Zustand (testbar ohne Browser).
// Kopf (heroShell, kpiTile), Satz und Diagramm zum Verlauf nutzt auch die öffentliche Ansicht jeder Firma (firmpublic.js).
import { esc, int, num, frac } from './util.js';
import { icon } from './icons.js';
import { mio, sMio, dep, pct, sPct, LBL, softNote } from './firmfmt.js';
import { decisions, choiceHtml, nb } from './firmchoice.js';

const inDays = (d) => (d == null ? '' : d < 0 ? 'überfällig' : d === 0 ? 'heute' : d === 1 ? 'morgen' : `in ${int(d)} Tagen`);
/** eigener Anteil (0…1) oder null */
const myPct = (f) => (f.shares > 0 && f.mine ? (f.mine.shares ?? 0) / f.shares : null);

// ================================================================ Kopf
/** kleine Verlaufslinie (rein): Werte auf 100 × 28 abgebildet, ohne Achsen; leer unter drei Werten */
export function sparkHtml(vals, label) {
  const v = (vals ?? []).filter(Number.isFinite);
  if (v.length < 3) return '';
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo;
  const y = (x) => (span < 1e-9 ? 14 : 3 + (1 - (x - lo) / span) * 22);
  const pts = v.map((x, i) => `${((i / (v.length - 1)) * 100).toFixed(1)},${y(x).toFixed(1)}`);
  return `<svg class="ck-sp" viewBox="0 0 100 28" preserveAspectRatio="none" role="img" aria-label="${esc(label)}" focusable="false"><path class="ck-sp-a" d="M0,28 L${pts.join(' L')} L100,28Z"/><polyline class="ck-sp-l" points="${pts.join(' ')}"/></svg>`;
}
/** Veränderung mit Pfeil und Bezug („+0,7 Mio. € seit dem Bericht“) */
export function deltaHtml(d, txt, ref) {
  if (!Number.isFinite(d)) return '';
  const s = Math.abs(d) < 1e-9 ? 0 : Math.sign(d);
  return `<span class="ck-d ${s > 0 ? 'up' : s < 0 ? 'down' : ''}"><b>${s > 0 ? '▲ ' : s < 0 ? '▼ ' : ''}${nb(txt)}</b> ${esc(ref)}</span>`;
}
/** Kennzahl am Kopfbild; go: Attribute des Ziels beim Antippen (ohne: kein Knopf) */
export const kpiTile = (label, val, sub, spark = '', go = '') => `<${go ? `button type="button" class="ck-kpi" ${go}` : 'div class="ck-kpi"'}><small>${esc(label)}</small><b class="ck-v">${nb(val)}</b>${sub || '<span class="ck-d"></span>'}${spark}</${go ? 'button' : 'div'}>`;
const kpi = (area, label, val, sub, spark = '') => kpiTile(label, val, sub, spark, `data-act="firmGo" data-area="${area}"`);

/** die vier Kennzahlen am Kopfbild; px: Schlusskurse der letzten Handelstage (alt → neu) */
export function kpis4Html(f, px = []) {
  const li = f.status === 'listed' ? f.listedInfo : null;
  const q = f.quarters ?? [], a = q.at(-1), b = q.at(-2), cash = f.info?.cash;
  const m = f.mine ?? {}, paid = m.paid;
  const stakeD = paid > 0 && Number.isFinite(m.value) ? m.value / paid - 1 : NaN;
  const last = li?.last, line = li && px.length ? [...px, ...(Math.abs(last - px.at(-1)) > 1e-9 ? [last] : [])] : [];
  const from = line.length > 2 ? line[0] : li?.ipoPrice;
  const pxD = li && from > 0 ? last / from - 1 : NaN;
  const cashHist = [...(f.info?.monthly?.list ?? []).map((x) => x.cash).slice(-10), f.balance?.cash];
  return `<div class="ck-kpis">
    ${kpi('vorstand/aufsicht', 'Dein Beteiligungswert', dep(m.value), deltaHtml(stakeD, sPct(stakeD), 'zur Einlage'))}
    ${kpi('finanzen/ergebnis', `Ergebnis ${a ? a.label : 'des Quartals'}`, a ? mio(a.profit) : 'noch offen', a && b ? deltaHtml(a.profit - b.profit, sMio(a.profit - b.profit), `zu ${b.label}`) : `<span class="ck-d">${a ? 'erster Bericht' : `Zahlen ${esc(inDays(f.nextReportIn) || 'nach dem Quartal')}`}</span>`, sparkHtml(q.map((x) => x.profit), `Ergebnis der letzten ${q.length} Quartale`))}
    ${kpi('finanzen/kasse', 'Kasse', mio(f.balance?.cash), cash?.since != null ? deltaHtml(cash.now - cash.since, sMio(cash.now - cash.since), a ? `seit ${a.label}` : 'seit Gründung') : '', sparkHtml(cashHist, 'Verlauf der Kasse'))}
    ${li ? kpi('vorstand/kapitalmarkt', 'Kurs je Aktie', `${num(last)} €`, deltaHtml(pxD, sPct(pxD), line.length > 2 ? `in ${int(line.length - 1)} Tagen` : 'seit Ausgabe'), sparkHtml(line, `Kurs der letzten ${line.length} Handelstage`))
    : kpi('finanzen/bilanz', 'Anteilswert je Aktie', (m.share?.ps ?? f.valuation?.bps) != null ? `${num(m.share?.ps ?? f.valuation.bps)} €` : '–', f.valuation?.bps != null ? `<span class="ck-d">Buchwert ${nb(`${num(f.valuation.bps)} €`)}</span>` : '')}
  </div>`;
}
/**
 * Gerüst des Kopfs, gemeinsam für „Meine Firma“ und die öffentliche Ansicht: Bild, darauf Logo, Name, Eckdaten und Abzeichen,
 * daran die Kennzahlen. h: Überschriftenebene, more: weitere Zeile unter den Eckdaten, id/cls: Kennung und Klasse
 */
export const heroShell = ({ id = '', cls = '', pic = '', logo = '', name, facts = [], more = '', badges = '', kpis = '', h = 'h1' }) => `<section class="ck-hero${cls ? ` ${cls}` : ''}"${id ? ` id="${id}"` : ''} aria-label="Firma auf einen Blick">
    ${pic}
    <div class="ck-id">${logo}<div class="ck-id-t"><${h}>${esc(name)}</${h}><p>${facts.map(esc).join(' <span aria-hidden="true">·</span> ')}</p>${more}
      <p class="ck-badges">${badges}</p></div></div>
    ${kpis}</section>`;
/**
 * Kopf der Übersicht: Bild über die volle Breite, darauf Logo, Name, Branche, Ort und Status, daran die vier Kennzahlen.
 * o: { pic (HTML des Bilds samt kleinem Lageplan, karte.js), logo, status [Text, Klasse], badges, px }
 */
export function heroHtml(f, o = {}) {
  const [st, cls] = o.status ?? ['', ''];
  const facts = [f.sectorName, f.hq, f.employees > 0 ? `${int(f.employees)} Mitarbeitende` : ''].filter(Boolean);
  const build = !f.ctl?.crisis && (f.ctl?.projects?.length ?? 0) > 0;
  return heroShell({ id: 'firmKpis', pic: o.pic, logo: o.logo, name: f.name, facts, kpis: kpis4Html(f, o.px),
    badges: `<span class="badge-s${cls ? ` ${cls}` : ''}">${esc(st)}</span>${o.badges ?? ''}${f.ctl?.crisis ? '<span class="badge-s short">in der Krise</span>' : ''}${build ? '<span class="badge-s">Projekt läuft</span>' : ''}` });
}

// ================================================================ Jetzt entscheiden
const LV_IC = { warn: 'warn', hint: 'alarm', idea: 'bulb' };
/** ruhige Zeile zum Antippen: Symbol, Titel mit einem Satz, rechts Frist oder Tag */
function row({ ic, cls = '', title, text = '', meta = '', attrs = '', tail = 'go', li = '' }) {
  const body = `<span class="ck-row-ic ${cls}">${icon(ic, { size: 17 })}</span><span class="ck-row-t"><b>${esc(nb(title))}</b>${text ? `<small>${esc(nb(text))}</small>` : ''}</span>${meta ? `<span class="ck-row-m">${esc(meta)}</span>` : ''}`;
  return `<li${li ? ` class="${li}"` : ''}>${attrs ? `<button type="button" class="ck-row" ${attrs}>${body}<span class="ck-row-go" aria-hidden="true">${icon(tail, { size: 15 })}</span></button>` : `<div class="ck-row">${body}</div>`}</li>`;
}
const goAttr = (area) => (area ? `data-act="firmGo" data-area="${esc(area)}"` : '');
const ROWS = 4;
/** „Jetzt entscheiden“: eine Entscheidung offen mit ihren Möglichkeiten, die übrigen als kurze Zeilen; open: gewählte */
export function decideHtml(f, open = null) {
  const list = decisions(f);
  if (!list.length) {
    return `<section class="ck-dec ok" id="firmNext"><div class="ck-dec-h"><span class="ck-dec-ic">${icon('check', { size: 20 })}</span><div><h2>Gerade wartet keine Entscheidung auf dich.</h2>
      <p>Die nächsten Quartalszahlen kommen ${esc(inDays(f.nextReportIn) || 'nach dem Quartal')}.</p></div>
      ${f.ctl && f.isFounder ? '<button type="button" class="btn ghost" data-act="firmGo" data-area="geschaeft/produkte">Neues Projekt planen</button>' : ''}</div></section>`;
  }
  const cur = list.find((x) => x.key === open && x.choice) ?? list[0];
  const rest = list.filter((x) => x !== cur);
  const li = (x) => row({ ic: LV_IC[x.level] ?? 'info', cls: `lv-${x.level}`, title: x.title, text: x.level === 'idea' ? x.text : '', meta: x.due, tail: x.choice ? 'plus' : 'go', li: x.choice ? 'has' : '',
    attrs: x.choice ? `data-act="firmDecOpen" data-k="${esc(x.key)}"` : goAttr(x.area) });
  const more = rest.slice(ROWS);
  return `<section class="ck-dec lv-${esc(cur.level)}" id="firmNext"${cur.level === 'warn' ? ' role="alert"' : ''}>
    <div class="ck-dec-h"><span class="ck-dec-ic">${icon(LV_IC[cur.level] ?? 'info', { size: 20 })}</span>
      <div><small class="ck-over">${cur.mine ? 'Jetzt entscheiden' : 'Beim Vorstand offen'}</small><h2>${esc(nb(cur.title))}</h2><p>${esc(nb(cur.text))}</p></div>
      ${cur.due ? `<span class="ck-due${cur.level === 'warn' || cur.left <= 0 ? ' soon' : ''}">${icon('alarm', { size: 15 })} ${esc(cur.due)}</span>` : ''}
      ${cur.choice ? '' : `<button type="button" class="btn${cur.mine ? '' : ' ghost'}" data-act="firmGo" data-area="${esc(cur.area)}">${cur.mine ? 'Öffnen' : 'Ansehen'}</button>`}</div>
    ${cur.choice ? choiceHtml(cur.choice) : ''}
    ${rest.length ? `<div class="ck-rest"><h3>Außerdem offen <span class="muted">${int(rest.length)}</span></h3><ul class="ck-rows two plain">${rest.slice(0, ROWS).map(li).join('')}</ul>
      ${more.length ? `<details class="tm-fold" data-k="ck-todo"><summary>${int(more.length)} weitere</summary><div class="tm-fold-b"><ul class="ck-rows two plain">${more.map(li).join('')}</ul></div></details>` : ''}</div>` : ''}
  </section>`;
}

// ================================================================ Verlauf
/** ein Satz zu den letzten Zahlen (rein, testbar); o: { fmt (Betrag als Text), near (gilt als gleich), word (Name des Gewinns) } */
export function flowSentence(f, { fmt = mio, near = 50_000, word = 'Gewinn' } = {}) {
  const q = f.quarters ?? [], a = q.at(-1), b = q.at(-2);
  if (!a) return `Die ersten Quartalszahlen kommen ${inDays(f.nextReportIn) || 'nach dem ersten Quartal'}.`;
  const p = a.profit, d = b ? p - b.profit : null;
  const head = p >= 0 ? `${fmt(p)} ${word} in ${a.label}` : `${fmt(-p)} Verlust in ${a.label}`;
  const cmp = d == null ? '' : Math.abs(d) < near ? ', etwa so viel wie im Quartal davor' : p < 0 && b.profit >= 0 ? `, im Quartal davor waren es ${fmt(b.profit)} Gewinn` : p >= 0 && b.profit < 0 && word !== 'Gewinn' ? `, im Quartal davor waren es ${fmt(-b.profit)} Verlust` : `, ${fmt(Math.abs(d))} ${d > 0 ? 'mehr' : 'weniger'} als im Quartal davor`;
  return `${head}${p < 0 && b?.profit < 0 && d != null && Math.abs(d) >= near ? `, das Ergebnis ist ${fmt(Math.abs(d))} ${d > 0 ? 'besser' : 'schlechter'} als im Quartal davor` : cmp}.`;
}
/** warum das berichtete Ergebnis vom laufenden Geschäft abweicht (nur bei deutlichem Abstand) */
function flowWhy(a) {
  if (!a || !Number.isFinite(a.op) || !Number.isFinite(a.profit)) return '';
  const sp = a.profit - a.op;
  if (Math.abs(sp) < Math.max(100_000, Math.abs(a.op) * 0.1)) return '';
  return `Ohne Sondereffekte (${sMio(sp)}) waren es ${mio(a.op)}.`;
}
const MAXQ = 8;
/** Maßeinheit einer Reihe: ab 1 Mrd. € in Mrd., ab 100 Mio. € ohne Nachkommastelle; v in Mio. € */
const unitOf = (max) => (max >= 1000 ? ['Mrd.', (v) => num(v / 1000, 1)] : ['Mio.', (v) => num(v, max >= 100 ? 0 : 1)]);
/** Balken (Umsatz) und Linie (Ergebnis) je Quartal, zwei Felder mit gemeinsamer Zeitachse; Werte stehen dran. rev: Name der Balken */
export function flowChart(quarters, { rev = 'Umsatz' } = {}) {
  const q = (quarters ?? []).slice(-MAXQ);
  if (!q.length) return '';
  // ganz am Anfang Platz für die nächsten Quartale lassen, statt einen Balken über die volle Breite zu ziehen
  const n = q.length, slots = Math.max(4, n), rMax = Math.max(1e-9, ...q.map((x) => x.revenue ?? 0));
  const ps = q.map((x) => (Number.isFinite(x.profit) ? x.profit : 0));
  const lo = Math.min(0, ...ps), hi = Math.max(0, ...ps), span = hi - lo || 1;
  const y = (v) => 100 - ((v - lo) / span) * 100;
  const x = (i) => ((i + 0.5) / slots) * 100;
  const [ru, rv] = unitOf(rMax >= 1000 ? rMax : 0), [pu, pv] = unitOf(Math.max(...ps.map(Math.abs)) / 1e6);
  const alt = `${rev} und Ergebnis je Quartal: ${q.map((k) => `${k.label} ${rev} ${num(k.revenue, 1)} Mio. €, Ergebnis ${mio(k.profit)}`).join('; ')}`;
  return `<div class="ck-ch" style="--n:${slots}" role="img" aria-label="${esc(alt)}">
    <p class="ck-ch-l"><i class="k-bar"></i>${esc(rev)} in ${ru} €</p>
    <div class="ck-ch-b">${q.map((k) => `<span><b>${k.revenue != null ? rv(k.revenue) : '–'}</b><i style="--h:${((k.revenue ?? 0) / rMax).toFixed(4)}"></i></span>`).join('')}</div>
    <p class="ck-ch-l"><i class="k-line"></i>Ergebnis in ${pu} €</p>
    <div class="ck-ch-p"><i class="zero" style="top:${y(0).toFixed(1)}%"></i>${n > 1 ? `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${ps.map((v, i) => `${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(' ')}"/></svg>` : ''}${ps.map((v, i) => `<span class="${v < 0 ? 'neg' : 'pos'}${y(v) > 60 && v >= 0 && span > 0 ? '' : v < 0 ? ' under' : ''}" style="left:${x(i).toFixed(2)}%;top:${y(v).toFixed(2)}%"><b>${pv(v / 1e6)}</b></span>`).join('')}</div>
    <div class="ck-ch-x">${q.map((k) => `<span>${esc(k.label)}</span>`).join('')}${n < slots ? '<span class="soon">folgt</span>' : ''}</div></div>`;
}
const LIQ = { ok: ['gesichert', 'up'], knapp: ['knapp', 'down'], luecke: ['Linie überzogen', 'down'] };
/** Verlauf mit Satz, Diagramm und den Zahlen der zweiten Reihe; daily: Zeile mit den Tageszahlen */
export function flowHtml(f, daily = '') {
  const q = f.quarters ?? [], a = q.at(-1), l = f.acc?.liq, b = f.balance, li = f.status === 'listed' ? f.listedInfo : null, m = f.mine ?? {};
  const dt = (k, v, sub = '', cls = '') => `<div><dt>${esc(k)}</dt><dd><b${cls ? ` class="${cls}"` : ''}>${nb(v)}</b>${sub ? `<small>${nb(sub)}</small>` : ''}</dd></div>`;
  const led = a?.revLed != null && a.revenue != null && Math.abs(a.revLed - a.revenue) >= 0.05;
  const liq = l && LIQ[l.state] ? dt('Liquidität', LIQ[l.state][0], l.reserve != null ? `Reserve ${mio(l.reserve)}` : '', LIQ[l.state][1]) : b && Number.isFinite(b.netDebt) ? dt(b.netDebt < 0 ? 'Nettokasse' : 'Nettoschulden', mio(Math.abs(b.netDebt))) : '';
  const share = myPct(f) != null ? dt('Dein Anteil', frac(myPct(f), 1), f.scale ? `${mio((m.value ?? 0) * f.scale)} im Firmenmaßstab` : '') : '';
  const more = [
    share, a ? dt(LBL.adj, mio(a.op)) : '',
    dt('Deine Einlage', dep(m.paid)), m.divs ? dt('Dividenden erhalten', dep(m.divs)) : '',
    li ? dt('Börsenwert', mio(li.mcap), `Ausgabepreis ${num(li.ipoPrice)} €`) : '',
    !li && f.valuation?.fv != null ? dt('Innerer Wert je Aktie', `${num(f.valuation.fv)} €`) : '',
    led ? dt('Umsatz gebucht', `${num(a.revLed, 1)} Mio. €`, 'laut Hauptbuch') : Number.isFinite(f.growth) ? dt('Wachstum erwartet', frac(f.growth, 1)) : '',
  ].join('');
  const soft = m.soft ? `<p class="small" id="firmSoftKpi">${esc(softNote(m.soft, { short: true }))}</p>` : '';
  const why = flowWhy(a);
  return `<section class="ck-flow${a ? '' : ' new'}" id="firmFlow"><div class="ck-flow-m"><h2>${nb(esc(flowSentence(f)))}</h2>${why ? `<p class="ck-lead">${nb(esc(why))}</p>` : ''}${flowChart(q)}</div>
    <div class="ck-flow-s"><dl class="ck-facts">${a ? dt('Umsatz', `${num(a.revenue, 1)} Mio. €`, a.revenue > 0 && a.profit > 0 ? `davon bleiben ${pct(a.profit / (a.revenue * 1e6))}` : '') : ''}${liq}${dt('Bonität', f.rating ?? '–', f.outlook ? `Ausblick ${f.outlook}` : '')}</dl>
      <details class="tm-fold" data-k="ck-stake"><summary>Mehr zu deiner Beteiligung</summary><div class="tm-fold-b"><dl class="ck-facts">${more}</dl>${soft}</div></details></div>
    ${daily}</section>`;
}

// ================================================================ Zuletzt passiert, Als Nächstes
const TONE_IC = { good: ['check', 'up'], bad: ['warn', 'down'], info: ['info', ''] };
/** Ziel je Terminart (Pfade der sechs Bereiche) */
const CAL_AREA = { crisis: 'geschaeft/lage', tender: 'geschaeft/lage', project: 'geschaeft/projekte', hedge: 'finanzen/finanzierung', subsidy: 'finanzen/finanzierung', bond: 'finanzen/finanzierung', agm: 'vorstand/hv', window: 'vorstand/kapitalmarkt', ipo: 'vorstand/sitzung', board: 'vorstand/aufsicht', report: 'berichte/quartale', supply: 'geschaeft/partner', iday: 'geschaeft/marke', tarif: 'personal/tarif' };
const CAL_IC = { report: 'bars', agm: 'users', crisis: 'warn', project: 'bolt' };
function listCard(id, title, rows, empty, moreLbl) {
  const first = rows.slice(0, 3), rest = rows.slice(3);
  return `<section class="ck-list" id="${id}"><h2>${title}</h2>${rows.length ? `<ul class="ck-rows plain">${first.join('')}</ul>${rest.length ? `<details class="tm-fold" data-k="${id}-more"><summary>${esc(moreLbl(rest.length))}</summary><div class="tm-fold-b"><ul class="ck-rows plain">${rest.join('')}</ul></div></details>` : ''}` : `<p class="ck-empty">${esc(empty)}</p>`}</section>`;
}
/** Meldungstitel ohne den eigenen Firmennamen (steht schon groß im Kopf) */
export const ownTitle = (t, name) => String(t).replace(`bei ${name}`, '').replace(`von ${name}`, '').replace(name, '').replace(/\s+([:.,])/g, '$1').replace(/\s{2,}/g, ' ').replace(/[\s:,–]+$/, '').trim() || String(t);
export function recentHtml(f, dayLbl = (d) => `Tag ${int(d)}`) {
  const rows = (f.info?.recent ?? []).slice(0, 8).map((r) => row({ ic: TONE_IC[r.tone]?.[0] ?? 'info', cls: TONE_IC[r.tone]?.[1] ?? '', title: ownTitle(r.title, f.name), text: r.text, meta: dayLbl(r.day, { year: false }), attrs: goAttr(r.area) }));
  return listCard('firmRecent', 'Zuletzt passiert', rows, 'Noch keine Meldungen. Beschlüsse, Verträge und Zahlen erscheinen hier.', (n) => `${int(n)} ältere`);
}
export function nextHtml(f) {
  const rows = (f.info?.cal ?? []).map((c) => row({ ic: CAL_IC[c.kind] ?? 'calendar', cls: c.level ? `lv-${c.level}` : '', title: c.title, text: c.detail, meta: inDays(c.in), attrs: goAttr(CAL_AREA[c.kind]) }));
  return listCard('firmCalCard', 'Als Nächstes', rows, 'Gerade stehen keine Fristen an.', (n) => `${int(n)} ${n === 1 ? 'weiterer Termin' : 'weitere Termine'}`);
}
