// Meine Firma: Tageszahlen (Finanzen → Ergebnis) und die Zeile „Heute“ im Cockpit. Die Zahlen rechnet der Server
// (src/firmdaily.js) aus demselben Modell wie die Quartalszahlen; hier nur Darstellung.
import { esc, int, num } from './util.js';
import { icon } from './icons.js';
import { dayLbl } from './days.js';
import { mio, sMio, sPct, card, help, LBL } from './firmfmt.js';

const LV = { warn: ['warn', 'Warnung'], hint: ['bulb', 'Hinweis'], idea: ['bulb', 'Idee'] };
/** Kosten eines Tages: Umsatz − operatives Ergebnis, dazu belastende Buchungen; Erträge: Umsatz plus Sondererträge */
const costOf = (x) => x.u - x.o + Math.max(0, -x.b);
const incomeOf = (x) => x.u + Math.max(0, x.b);

/** Zeile „Heute“ im Cockpit (Klick öffnet die Tageszahlen unter Finanzen → Ergebnis) */
export function dailyLineHtml(f) {
  const d = f.daily;
  if (!d?.today) return '';
  const t = d.today;
  return `<p class="fd-line" id="firmDayLine">${icon('bars', { size: 15 })}<span><b>${t.fresh ? 'Heute' : esc(dayLbl(t.d, { year: false }))}:</b> ${esc(d.kindLabel)} ${mio(incomeOf(t))} · Kosten ${mio(costOf(t))} · Ergebnis <b class="${t.res >= 0 ? 'up' : 'down'}">${sMio(t.res)}</b></span>
    <button type="button" class="linkish" data-act="firmGo" data-area="finanzen/ergebnis" data-scroll="firmDayCard">Tageszahlen</button></p>`;
}

/** Zeilen einer Aufstellung (Betrag und Anteil) */
function rowsHtml(rows, total, { sign = false } = {}) {
  return rows.map((r) => `<div><dt>${esc(r.label)}</dt><dd class="num">${sign ? sMio(r.v) : mio(r.v)}${total > 0 && !sign ? ` <small class="muted">${num((r.v / total) * 100, 0)} %</small>` : ''}</dd></div>`).join('');
}

function todayHtml(d) {
  const t = d.today, c = t.costs;
  const kpi = (label, val, small = '', cls = '') => `<div class="td-kpi${cls ? ` ${cls}` : ''}"><small>${esc(label)}</small><b>${val}</b>${small ? `<span>${small}</span>` : ''}</div>`;
  const income = incomeOf(t), cost = costOf(t);
  const prev = d.prev?.perDay;
  const vs = (cur, ref) => (Number.isFinite(ref) && ref ? `<small class="${cur >= ref ? 'up' : 'down'}">${sPct(cur / ref - 1, 0)} ggü. ${esc(d.prev.label)} je Tag</small>` : '');
  const sp = t.k.length ? `<h4 class="small">${LBL.book} ${t.fresh ? 'heute' : 'an diesem Tag'}</h4><dl class="fi-cash fd-list">${rowsHtml(t.k, 0, { sign: true })}</dl>` : '';
  const of = t.rev.of.length ? `<p class="small muted">davon ${t.rev.of.map((x) => `${esc(x.label)} ${mio(x.v)}`).join(' · ')}</p>` : '';
  return `<div class="fd-kpis">
      ${kpi(d.kindLabel, mio(income), vs(t.u, prev?.u))}
      ${kpi('Kosten', mio(cost), t.b < 0 ? `davon Buchungen ${mio(-t.b)}` : 'laufend')}
      ${kpi('Ergebnis', `<span class="${t.res >= 0 ? 'up' : 'down'}">${sMio(t.res)}</span>`, `bereinigt ${sMio(t.o)}${t.b ? ` · Buchungen ${sMio(t.b)}` : ''}`)}
      ${kpi('Kasse', t.cash != null ? mio(t.cash) : '–', t.b ? `heute ${sMio(t.b)} durch Buchungen` : 'heute keine Buchung')}
    </div>
    <div class="fd-cols">
      <div><h4 class="small">${esc(d.kindLabel)} nach Herkunft</h4><dl class="fi-cash fd-list">${rowsHtml(t.rev.rows, t.u)}</dl>${of}</div>
      <div><h4 class="small">Kosten nach Art</h4><dl class="fi-cash fd-list">${rowsHtml(c.lines, c.total)}<div class="tot"><dt>Summe (${esc(d.kindLabel)} − bereinigtes Ergebnis)</dt><dd class="num">${mio(c.total)}</dd></div></dl>
      ${sp}</div>
    </div>
    <p class="small muted">${d.ledger ? `Umsatz und Kosten stehen jeden Tag im Hauptbuch (Euro-Treiber: ${int(d.ledger.lines)} Umsatzlinie${d.ledger.lines === 1 ? '' : 'n'}); in die Kasse fließen sie mit dem Quartalsbericht. Buchungen (Projekte, Absicherungen, Standorte, Energie zum Tagespreis …) sofort.` : 'Das bereinigte Ergebnis fließt mit dem Quartalsbericht in die Kasse; Buchungen (Projekte, Absicherungen, Standorte …) sofort.'}</p>`;
}

/** Verlauf: Erträge und Kosten je Tag als Balken, Beschlüsse und Quartalsberichte als Marken */
function chartHtml(d) {
  const h = d.hist ?? [];
  if (h.length < 2) return '<p class="muted small">Der Verlauf füllt sich mit jedem Handelstag.</p>';
  const W = h.length * 10, H = 100;
  const max = Math.max(1, ...h.map((x) => Math.max(incomeOf(x), costOf(x))));
  const y = (v) => H - (Math.max(0, v) / max) * (H - 6);
  const decBy = new Map();
  for (const x of d.dec ?? []) decBy.set(x.d, [...(decBy.get(x.d) ?? []), x.text]);
  const bars = h.map((x, i) => {
    const inc = incomeOf(x), cost = costOf(x), dec = decBy.get(x.d);
    const tip = `${dayLbl(x.d, { wd: true, year: false })}: ${d.kindLabel} ${mio(inc)}, Kosten ${mio(cost)}, Ergebnis ${sMio(x.o + x.b)}${x.fin ? '' : ' (vorläufig)'}${x.rep ? ' · Quartalsbericht' : ''}${dec ? ` · Beschluss: ${dec.join('; ')}` : ''}`;
    return `<g class="${x.fin ? '' : 'fd-pre'}"><title>${esc(tip)}</title>
      <rect class="fd-hit" x="${i * 10}" y="0" width="10" height="${H}"/>
      ${x.rep ? `<line class="fd-rep" x1="${i * 10 + 0.3}" x2="${i * 10 + 0.3}" y1="0" y2="${H}"/>` : ''}
      ${dec ? `<rect class="fd-dec" x="${i * 10 + 4.2}" y="0" width="1.6" height="${H}"/>` : ''}
      <rect class="fd-u" x="${i * 10 + 1}" y="${y(inc).toFixed(2)}" width="3.8" height="${(H - y(inc)).toFixed(2)}"/>
      <rect class="fd-c" x="${i * 10 + 5.2}" y="${y(cost).toFixed(2)}" width="3.8" height="${(H - y(cost)).toFixed(2)}"/></g>`;
  }).join('');
  const sumU = h.reduce((a, x) => a + incomeOf(x), 0), sumC = h.reduce((a, x) => a + costOf(x), 0);
  const table = `<details class="fi-more fd-table"><summary>Als Tabelle</summary><div class="scroll-x"><table class="firm-t"><thead><tr><th>Tag</th><th class="num">${esc(d.kindLabel)}</th><th class="num">Kosten</th><th class="num">Ergebnis</th><th>Stand</th></tr></thead><tbody>
    ${[...h].reverse().map((x) => `<tr><td data-l="Tag">${esc(dayLbl(x.d, { wd: true, year: false }))}${decBy.has(x.d) ? ' <small class="muted">Beschluss</small>' : ''}</td><td data-l="${esc(d.kindLabel)}" class="num">${mio(incomeOf(x))}</td><td data-l="Kosten" class="num">${mio(costOf(x))}</td><td data-l="Ergebnis" class="num ${x.o + x.b >= 0 ? 'up' : 'down'}">${sMio(x.o + x.b)}</td><td data-l="Stand">${x.fin ? 'festgestellt' : 'vorläufig'}${x.rep ? ' · Bericht' : ''}</td></tr>`).join('')}
  </tbody></table></div></details>`;
  return `<div class="fd-chart"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(`${d.kindLabel} und Kosten der letzten ${h.length} Handelstage: zusammen ${mio(sumU)} gegen ${mio(sumC)}`)}">${bars}</svg>
    <div class="fd-axis small muted"><span>${esc(dayLbl(h[0].d, { year: false }))}</span><span>${esc(dayLbl(h.at(-1).d, { year: false }))}</span></div></div>
    <p class="fd-legend small"><span><i class="fd-k-u"></i>${esc(d.kindLabel)}</span><span><i class="fd-k-c"></i>Kosten</span><span><i class="fd-k-dec"></i>Beschluss</span><span><i class="fd-k-rep"></i>Quartalsbericht</span><span><i class="fd-k-pre"></i>vorläufig</span></p>
    ${table}`;
}

function compareHtml(d) {
  const q = d.quarter, p = q.plan, pv = d.prev;
  // Zeilen statt Tabelle: bleiben auch am Handy einzeilig lesbar
  const row = (label, cur, ref) => {
    const ok = Number.isFinite(ref) && ref;
    return `<div><dt>${esc(label)}</dt><dd class="num">${mio(cur)} <small class="muted">Plan ${Number.isFinite(ref) ? mio(ref) : '–'}</small>${ok ? ` <span class="${cur >= ref ? 'up' : 'down'}">${sPct(cur / Math.abs(ref) - Math.sign(ref), 1)}</span>` : ''}</dd></div>`;
  };
  const planT = p ? `<h4 class="small">Quartal ${esc(q.label)} bis heute (${int(q.n)} von ${int(q.per)} Tagen) gegen den Plan</h4>
    <dl class="fi-cash fd-list">${row(d.kindLabel, q.u, p.uToDate)}${row(LBL.adj, q.o, p.oToDate)}</dl>
    <p class="small muted">Plan: die Erwartung des Vorstands zu Quartalsbeginn, gleichmäßig auf die Tage verteilt.${pv?.perDay?.o != null ? ` Vorquartal ${esc(pv.label)}: bereinigt ${mio(pv.perDay.o)} je Tag${pv.perDay.u != null ? `, ${esc(d.kindLabel)} ${mio(pv.perDay.u)} je Tag` : ''}.` : ''}${q.cons != null ? ` Erwartung der Analysten fürs ganze Quartal: ${mio(q.cons)} (mit eurer Prognose).` : ''}</p>`
    : '<p class="small muted">Der Plan steht ab dem ersten vollen Quartal mit Tageszahlen.</p>';
  const b = d.bench, r = d.ratios;
  // Paket 6: innerhalb von etwa einem Fünftel (mindestens 0,5 € je 100 €) gilt ein Posten als „wie die Branche“
  const vsB = (o, s) => (Number.isFinite(o) && Number.isFinite(s) ? ` · ${Math.abs(o - s) <= Math.max(0.005, Math.abs(s) * 0.2) ? 'wie die Branche' : o > s ? 'über der Branche' : 'unter der Branche'}` : '');
  const eu = (x) => (Number.isFinite(x) ? `${num(x * 100, 1)} €` : '–');
  const benchT = b && r ? `<h4 class="small">Je 100 € ${esc(d.kindLabel)}: ihr heute gegen die Branche <span class="muted">(${esc(d.sectorName)}, Mittel von ${int(b.n)} ${b.n === 1 ? 'Firma' : 'Firmen'})</span></h4>
    <dl class="fi-cash fd-list">${[['Gewinn nach Steuern', 'net', true], ['Betriebskosten', 'opex', false], ['Abschreibungen', 'da', false], ['Zinsen', 'zins', false]].map(([l, k, hi]) => {
      const o = r[k], s = b[k];
      const good = Number.isFinite(o) && Number.isFinite(s) ? (hi ? o >= s : o <= s) : null;
      return `<div><dt>${esc(l)}</dt><dd class="num"><span class="${good == null ? '' : good ? 'up' : 'down'}">${eu(o)}</span> <small class="muted">Branche ${eu(s)}${vsB(o, s)}</small></dd></div>`;
    }).join('')}</dl>
    <p class="small muted">Branche: Computerfirmen derselben Branche mit ihrem letzten Quartal, gleiches Bilanzmodell. Eure Personalkosten stehen in der GuV (Zeile Personal); die Computerfirmen führen sie nicht getrennt, darum fehlt hier der Vergleich.</p>` : '';
  return `${planT}${benchT}`;
}

function hintsHtml(d) {
  const list = d.hints ?? [];
  if (!list.length) return `<p class="small muted">${icon('check', { size: 14 })} Kein Posten fällt gerade auf.</p>`;
  return `<ul class="fi-coach plain fd-hints">${list.map((x) => `<li class="fi-coach-i fi-${x.lvl === 'idea' ? 'hint' : esc(x.lvl)}"><span class="fi-coach-ic">${icon(LV[x.lvl]?.[0] ?? 'info', { size: 18, label: LV[x.lvl]?.[1] ?? '' })}</span>
    <div><b>${esc(x.title)}</b>${Number.isFinite(x.gain) && x.gain > 0 ? ` <small class="up">etwa ${sMio(x.gain)} je Quartal</small>` : ''}<p class="small">${esc(x.text)}</p>
    <button type="button" class="btn small ghost" data-act="firmGo" data-area="${esc(x.area)}">Zum Hebel</button></div></li>`).join('')}</ul>`;
}

function projHtml(d) {
  const q = d.quarter, p = q.proj, pv = d.prev;
  const ref = pv ? pv.o + (pv.sp ?? 0) : null;   // dieselbe Abgrenzung wie die Hochrechnung: bereinigt plus Buchungen
  return `<div class="kpis fd-proj">
      <div><small>${esc(d.kindLabel)}</small><b>${mio(p.u)}</b>${pv?.u != null ? `<small class="muted">${esc(pv.label)}: ${mio(pv.u)}</small>` : ''}</div>
      <div><small>${LBL.adj}</small><b>${mio(p.o)}</b>${pv ? `<small class="muted">${esc(pv.label)}: ${mio(pv.o)}</small>` : ''}</div>
      <div><small>${LBL.book}</small><b>${sMio(p.b)}</b><small class="muted">bisher ${sMio(q.b)}${p.energy ? ` · Energie ${sMio(p.energy)}` : ''}</small></div>
      <div><small>Bereinigt plus Buchungen</small><b class="${p.res >= 0 ? 'up' : 'down'}">${mio(p.res)}</b>${Number.isFinite(ref) ? `<small class="muted">${esc(pv.label)}: ${mio(ref)}</small>` : ''}</div>
    </div>
    <p class="small muted">Bisher plus ${int(q.left)} weitere${q.left === 1 ? 'r Tag' : ' Tage'} wie heute${Number.isFinite(p.known) ? `; die Abweichung des Quartals steht schon fest (${sPct(p.known, 0)} ggü. der Erwartung)` : ''}${p.energy ? (d.ledger ? '; Energie und Dollar der restlichen Tage, wenn die Preise bleiben' : '; Energie und Dollar: Abrechnung mit dem Bericht, wenn die Preise bleiben') : ''}. Weitere Buchungen und die Überraschung der Zahlen können das Ergebnis noch verschieben.${d.ledger ? ` Das ${LBL.rep} steht erst mit dem Abschluss fest: In der GuV zählen nur Buchungen, die Kosten oder Erträge sind – Investitionen stehen in der Bilanz –, dazu Abschreibungen und Steuern${pv?.rep != null ? ` (${esc(pv.label)}: berichtet ${mio(pv.rep)})` : ''}.` : ''}</p>`;
}

/** Karte „Tageszahlen“ (Finanzen → Ergebnis) */
export function dailyHtml(f) {
  const d = f.daily;
  if (!d?.today) {
    if (f.status === 'closed') return '';
    return card('firmDayCard', 'Tageszahlen', `<p class="small muted">Die Tageszahlen beginnen mit dem nächsten Handelstag (zur Vorbörse). Ab dann siehst du hier Umsatz, Kosten und Ergebnis je Tag, den Verlauf, den Vergleich mit Plan und Branche, Hinweise zum Gegensteuern und die Hochrechnung fürs Quartal.</p>`);
  }
  const closed = (d.closes ?? [])[0];
  const closeNote = closed ? (closed.full
    ? `Quartal ${esc(closed.label)} ist festgestellt: Die Tage ergeben zusammen genau die berichteten Zahlen (${esc(d.kindLabel)}${closed.led ? ' gebucht' : ''} ${mio(closed.u)}, bereinigt ${mio(closed.o)}, ${LBL.book} ${sMio(closed.sp ?? 0)}); die Abschlussdifferenz von ${sMio(closed.dop ?? 0)} beim bereinigten Ergebnis wurde gleichmäßig auf die ${int(closed.n)} Tage verteilt.`
    : `Quartal ${esc(closed.label)} wurde nur teilweise aufgezeichnet (${int(closed.n)} von ${int(closed.days ?? closed.n)} Tagen) – seine Tageswerte bleiben vorläufig.`) : '';
  const sec = (title, body, id = '') => `<section class="fd-sec"${id ? ` id="${id}"` : ''}><h3 class="small fd-h">${title}</h3>${body}</section>`;
  return card('firmDayCard', `Tageszahlen <span class="muted small">${d.today.fresh ? 'heute' : esc(dayLbl(d.today.d, { year: false }))} · Quartal ${esc(d.quarter.label)}, Tag ${int(d.quarter.n)} von ${int(d.quarter.per)}</span>`, `
    ${sec('Heute in Zahlen', todayHtml(d))}
    ${sec(`Verlauf der letzten ${int(d.hist.length)} Handelstage`, chartHtml(d))}
    ${sec('Vergleich', compareHtml(d))}
    ${sec('Wo gegensteuern?', hintsHtml(d), 'firmDayHints')}
    ${sec('Hochrechnung fürs Quartal', projHtml(d))}
    ${closeNote ? `<p class="small muted">${closeNote}</p>` : ''}
    ${d.insider ? `<p class="note small">${icon('lock', { size: 14 })} Vertraulich: Die Tageszahlen sieht nur die Gründergruppe. Für eine notierte Firma ist das Insiderwissen – öffentlich sind nur die berichteten Quartale.</p>` : '<p class="small muted">Nur die Gründergruppe sieht die Tageszahlen; öffentlich sind nur die berichteten Quartale.</p>'}
    ${d.ledger ? help('Umsatz und Kosten kommen aus dem Hauptbuch: Jeder Handelstag bucht seinen Anteil an der Plan-GuV in Euro – Umsatz je Linie (Stammgeschäft und Produkte mit Absatz und Stückpreis), Material nach Stückliste, Personal je Einheit und Führungskräfte, Energie, Fracht, Werbung, Standorte, Forschung und Verwaltung. Laufende Abweichungen (Energie zum Tagespreis, Einkauf, Logistik, Vertrieb) stehen als Buchungen an ihrem Tag. Mit dem Bericht wird das Quartal festgestellt: Die Abweichung der berichteten Zahlen wird gleichmäßig auf die Tage verteilt, danach ergeben die Tage zusammen auf den Euro das berichtete Quartal. „Wo gegensteuern?“ nennt nur Hebel, die es gibt, und ihre Wirkung nach den Regeln.') : help('Jeder Handelstag bekommt seinen Anteil am erwarteten Quartal, wie ihn der Vorstand an diesem Tag kennt – also genau die Größen, aus denen das Spiel die Quartalszahlen macht. Buchungen der Steuerung (Projekte, Absicherungen, Standorte, Krisen …) stehen an dem Tag, an dem sie gebucht werden. Bis zum Bericht sind die Werte vorläufig. Mit dem Bericht wird das Quartal festgestellt: Die Abweichung der berichteten Zahlen (Überraschung, Konjunktur, Rundung des Umsatzes auf volle Mio. €) wird gleichmäßig auf die Tage verteilt, danach ergeben die Tage zusammen auf den Euro das berichtete Quartal. Die Kosten teilen sich wie in der Bilanz: Steuern, Zinsen und Abschreibungen aus dem Bilanzmodell, darin die Posten, die das Spiel kennt (Energie, Forschung, Werbung, Standorte, Führungskräfte und Lohn gegenüber Tarif); Material, Belegschaft und Verwaltung sind im Spiel nicht weiter aufgeteilt. „Wo gegensteuern?“ nennt nur Hebel, die es gibt, und ihre Wirkung nach den Regeln.')}`);
}
