// Bilanz, Bonität, Gewinnserie, Branchenausblick und Unternehmensanleihen (Anzeige).
import { gl } from './ui.js';
import { esc, num, int, eur, compact, frac, dirCls, arrow } from './util.js';

const RCLS = (r) => (!r ? '' : r === 'D' ? 'rt-d' : /^(AAA|AA)/.test(r) ? 'rt-aa' : /^A/.test(r) ? 'rt-a' : /^BBB/.test(r) ? 'rt-bbb' : /^BB/.test(r) ? 'rt-bb' : 'rt-b');
/** Ratingschild, z. B. „BBB+ · stabil“ */
export function ratingBadge(r, outlook = null, { small = false } = {}) {
  if (!r) return '';
  const ol = outlook && outlook !== 'stabil' ? ` <span class="rt-ol ${outlook === 'positiv' ? 'up' : 'down'}" title="Ausblick ${esc(outlook)}">${outlook === 'positiv' ? '▲' : '▼'}</span>` : '';
  return `<span class="rt-badge ${RCLS(r)}${small ? ' sm' : ''}" title="Rating ${esc(r)}${outlook ? `, Ausblick ${esc(outlook)}` : ''}">${esc(r)}${ol}</span>`;
}
const help = (term) => `<button type="button" class="help-q" data-term="${esc(term)}" aria-label="Erklärung: ${esc(term)}">?</button>`;
const xTimes = (x, d = 1) => (Number.isFinite(x) ? `${num(x, d)}×` : '–');
const pp = (x, d = 1) => { const r = Math.round(x * 10 ** d) / 10 ** d; return `${r > 0 ? '+' : r < 0 ? '−' : '±'}${num(Math.abs(r), d)} Pp.`; };
/** Richtung mit Totzone: kleine Abweichungen gelten als „normal“ */
const dz = (x) => (Math.abs(x) < 0.4 ? 0 : x);

/** Branchenausblick als Zeile mit Balken (−6 … +6 Pp.) */
function outlookBar(o) {
  const w = Math.min(50, (Math.abs(o.total) / 6) * 50);
  return `<span class="ol-bar" aria-hidden="true"><i class="${o.total >= 0 ? 'up' : 'down'}" style="${o.total >= 0 ? 'left:50%' : `left:${(50 - w).toFixed(1)}%`};width:${w.toFixed(1)}%"></i></span>`;
}
const why = (o) => (o.reasons ?? []).map((r) => `${esc(r.label)} ${pp(r.pp)}${r.priced ? '' : '*'}`).join(' · ') || 'keine besonderen Einflüsse';
const word = (x) => (x >= 1.5 ? 'deutlich besser' : x >= 0.4 ? 'besser' : x <= -1.5 ? 'deutlich schwächer' : x <= -0.4 ? 'schwächer' : 'normal');

/** Branchenübersicht (Konjunktur & Zinsen, Briefing) */
export function outlookHtml(list, { title = true } = {}) {
  if (!list?.length) return '';
  const rows = [...list].sort((a, b) => b.total - a.total).map((o) => `<li>
      <span class="ol-name">${esc(o.name)}</span>${outlookBar(o)}
      <span class="ol-val ${dirCls(dz(o.total))}"><span aria-hidden="true">${arrow(dz(o.total))}</span> ${pp(o.total)}</span>
      <small class="ol-why muted">${why(o)}${Math.abs(o.change ?? 0) >= 0.1 ? ` · seit gestern ${pp(o.change)}` : ''}</small></li>`).join('');
  return `${title ? `<h3 class="h4">${gl('Branchenausblick')} ${help('Branchenausblick')}</h3>` : ''}
    <ul class="plain ol-list">${rows}</ul>
    <p class="muted small">Erwartetes Wachstum gegenüber dem Normalwachstum der Branche. Konjunktur, Inflation, Zinsen und Branchenstimmung verschieben den inneren Wert sofort (höchstens ±4 %); mit * markierte Einflüsse (Öl, Gas, Dollar, Politik) stecken schon in den Gewinnschätzungen.</p>`;
}

/** Bilanz & Bonität – Karte im Reiter „Unternehmen“ */
export function creditHtml(c) {
  const k = c.credit;
  if (!k) return '';
  const o = c.outlook;
  const st = k.streak ?? {};
  const kpi = (label, val, term, sub = '') => `<div><small>${term ? gl(term, label) : esc(label)}</small><b>${val}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const lev = k.bank
    ? kpi('Eigenkapitalquote', frac(k.eqRatio, 1), 'Verschuldungsgrad', `Ziel ${frac(k.eqTarget, 1)}`)
    : kpi('Nettoschulden/EBITDA', k.lev === null ? 'n. a.' : xTimes(k.lev), 'Verschuldungsgrad', k.netDebt < 0 ? 'Netto-Kasse' : `Schulden/EK ${k.debtEquity === null ? 'n. a.' : xTimes(k.debtEquity)}`);
  const icr = k.bank ? kpi('Eigenkapitalrendite', frac(k.roe, 1), null) : kpi('Zinsdeckung', k.icr === null ? 'hoch' : xTimes(k.icr), 'Zinsdeckung', `Zins Ø ${frac(k.kd, 1)}`);
  const streakLine = st.len >= 2
    ? `<p class="streak ${st.len >= 3 ? 'on' : ''}"><b>${esc(st.text)}</b>${st.premium > 0 ? ` – der Markt zahlt dafür ein KGV-Aufgeld von <b>${frac(st.premium, 1)}</b>` : ' – ab drei Quartalen zahlt der Markt ein Aufgeld'}. ${help('Gewinnserie')}</p>` : '';
  const hit = st.hit > 0.002 ? `<p class="streak broke">Gewinnserie ${st.last ? `nach ${int(st.last.n)} Quartalen ` : ''}gerissen: Enttäuschungsabschlag noch <b>${frac(st.hit, 1)}</b> (klingt ab). ${help('Gewinnserie')}</p>` : '';
  const hist = (k.hist ?? []).slice(0, 4).map((h) => `<li><span class="muted">Tag ${int(h.day)}:</span> ${esc(h.from)} → ${esc(h.to)}</li>`).join('');
  const bonds = (k.bonds ?? []).map((b) => `<li><button type="button" class="linkish" data-act="sym" data-sym="${esc(b.symbol)}">${esc(b.symbol)}</button> ${esc(b.name)}: Kurs ${num(b.last)} · Kupon ${num(b.coupon, 3)} % · Rendite ${num(b.yield, 2)} % (${gl('Risikoaufschlag', 'Aufschlag')} ${num(b.spread * 100, 0)} Bp.)</li>`).join('');
  return `<div class="credit-card">
    <div class="cc-head">
      <h3 class="h4">Bilanz &amp; Bonität ${help('Buchwert')}</h3>
      <div class="cc-rating">${gl('Rating')} ${ratingBadge(k.rating, k.outlook)} <small class="muted">Ausblick ${esc(k.outlook)}${k.highYield ? ' · Hochzins' : ''}</small></div>
    </div>
    <div class="kpis">
      ${kpi('Eigenkapital', `${compact(k.equity)} €`, null)}
      ${k.bank ? kpi('Bilanzsumme', `${compact(k.assets)} €`, null) : kpi('Finanzschulden', `${compact(k.debt)} €`, null, `Kasse ${compact(k.cash)} €`)}
      ${k.bank ? '' : kpi('Nettoverschuldung', `${compact(k.netDebt)} €`, 'Verschuldungsgrad')}
      ${kpi('Buchwert je Aktie', eur(k.bookPerShare), 'Buchwert')}
      ${kpi('KBV', k.pb === null ? 'n. a.' : num(k.pb, 2), 'KBV', k.pb !== null && k.pb < 1 ? 'unter Buchwert' : '')}
      ${lev}${icr}
    </div>
    <p class="muted small">${esc(k.profile)}.${k.rateSens < -0.005 ? ` Hohe Schulden: Leitzins +1 Pp. kostet rund ${num(Math.abs(k.rateSens) * 100, 1)} % Gewinn zusätzlich.` : ''}${k.defaulted ? ` <b class="down">Ausfall an Tag ${int(k.defaulted)}</b> – nach Schuldenschnitt saniert.` : ''}</p>
    ${streakLine}${hit}
    ${o ? `<p class="ol-own">${gl('Branchenausblick')} ${esc(o.name)}: <b class="${dirCls(dz(o.total))}">${arrow(dz(o.total))} ${pp(o.total)} (${word(o.total)})</b> <small class="muted">${why(o)}</small></p>` : ''}
    ${bonds ? `<h4 class="h5">${gl('Unternehmensanleihe', 'Anleihen')} des Unternehmens</h4><ul class="plain small">${bonds}</ul>` : ''}
    ${hist ? `<details><summary>Ratinghistorie</summary><ul class="plain small">${hist}</ul></details>` : ''}
  </div>`;
}

/** Detail einer Unternehmensanleihe (Emittent, Rating, Aufschlag) */
export function corpBondHtml(c) {
  const k = c.credit;
  if (!k) return '';
  const m = k.metrics;
  const d = k.lastDefault;
  return `<h3 class="h4">Emittent: <button type="button" class="linkish" data-act="sym" data-sym="${esc(k.issuer)}">${esc(k.issuerName)}</button></h3>
    <div class="kpis">
      <div><small>${gl('Rating')}</small><b>${ratingBadge(k.rating, k.outlook)}</b><small>Ausblick ${esc(k.outlook ?? '–')}</small></div>
      <div><small>${gl('Risikoaufschlag')}</small><b>${num(k.spread * 100, 0)} Bp.</b><small>über Staatsanleihe</small></div>
      <div><small>Staatsrendite gl. Laufzeit</small><b>${num(k.govYield, 2)} %</b></div>
      ${m ? (m.bank ? `<div><small>Eigenkapitalquote</small><b>${frac(m.eqRatio, 1)}</b></div>` : `<div><small>${gl('Verschuldungsgrad', 'Nettoschulden/EBITDA')}</small><b>${m.lev === null ? 'n. a.' : xTimes(m.lev)}</b></div><div><small>${gl('Zinsdeckung')}</small><b>${m.icr === null ? 'hoch' : xTimes(m.icr)}</b></div>`) : ''}
    </div>
    <p class="muted small">Rendite = Staatsrendite + Risikoaufschlag nach Rating. ${k.highYield ? '<b>Hochzins:</b> hoher Kupon, aber echtes Ausfallrisiko – ' : ''}Herabstufungen weiten den Aufschlag und drücken den Kurs, in schlechter Marktstimmung werden alle Aufschläge breiter. Fällt der Emittent aus (Rating D), wird die Anleihe zum ${gl('Ausfall', 'Restwert')} (20–50 % des Nennwerts) abgewickelt.${d ? ` Letzter Ausfall: Tag ${int(d.day)}, Restwert ${frac(d.recovery, 0)}.` : ''}</p>`;
}
