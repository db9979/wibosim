// Bilanz, Bonität, Gewinnserie, Branchenausblick und Unternehmensanleihen (Anzeige).
import { gl } from './ui.js';
import { esc, num, epsNum, int, eur, compact, frac, pct, dirCls, arrow, uid } from './util.js';
import { dayLbl, dayAxis } from './days.js';
import { roundParts, outlookParts } from './sumround.js';   // Einzelbeiträge ergeben die angezeigte Summe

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
/** Begründung: die größten Einflüsse plus „übrige Einflüsse“, gerundet so, dass sie die angezeigte Summe ergeben */
const why = (o) => {
  const rs = outlookParts(o);
  const vals = roundParts(rs.map((r) => r.pp), 1, Number.isFinite(o.total) ? Math.round(o.total * 10) / 10 : undefined);
  return rs.map((r, i) => `${esc(r.label)} ${pp(vals[i])}${r.priced || r.rest ? '' : '*'}`).join(' · ') || 'keine besonderen Einflüsse';
};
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
  const bonds = (k.bonds ?? []).map((b) => `<li><button type="button" class="linkish" data-act="sym" data-sym="${esc(b.symbol)}">${esc(b.symbol)}</button> ${esc(b.name)}: Kurs ${num(b.last)} · Kupon ${num(b.coupon, 3)} % · Rendite ${num(b.yield, 2)} % (${gl('Risikoaufschlag', 'Aufschlag')} ${num(b.spread * 100, 0)} Bp.)</li>`).join('');
  return `<div class="credit-card">
    <div class="cc-head">
      <h3 class="h4">Bilanz &amp; Bonität ${help('Buchwert')}</h3>
      <div class="cc-rating">${gl('Rating')} ${ratingBadge(k.rating, k.outlook)} <small class="muted">Ausblick ${esc(k.outlook)}${k.highYield ? ' · Hochzins' : ''}</small></div>
    </div>
    ${k.distress ? `<p class="note small warn" id="ccDistress"><b>Zahlungsschwierigkeiten:</b> Die Firma verhandelt mit ihren Gläubigern, Entscheidung ${k.distress.left > 1 ? `in ${int(k.distress.left)} Handelstagen` : 'am nächsten Handelstag'}. Scheitern die Gespräche (Chance etwa ${int((k.distress.p ?? 0) * 100)} %), wird die Aktie wertlos.</p>` : ''}
    <div class="kpis">
      ${kpi('Eigenkapital', `${compact(k.equity)} €`, null)}
      ${k.bank ? kpi('Bilanzsumme', `${compact(k.assets)} €`, null) : kpi('Finanzschulden', `${compact(k.debt)} €`, null, `Kasse ${compact(k.cash)} €`)}
      ${k.bank ? '' : kpi('Nettoverschuldung', `${compact(k.netDebt)} €`, 'Verschuldungsgrad')}
      ${kpi('Buchwert je Aktie', eur(k.bookPerShare), 'Buchwert')}
      ${kpi('KBV', k.pb === null ? 'n. a.' : num(k.pb, 2), 'KBV', k.pb !== null && k.pb < 1 ? 'unter Buchwert' : '')}
      ${lev}${icr}
    </div>
    <p class="muted small">${esc(k.profile)}.${k.rateSens < -0.005 ? ` Hohe Schulden: Leitzins +1 Pp. kostet rund ${num(Math.abs(k.rateSens) * 100, 1)} % Gewinn zusätzlich.` : ''}${k.defaulted ? ` <b class="down">Ausfall am ${dayLbl(k.defaulted)}</b> – nach Schuldenschnitt saniert.` : ''}</p>
    ${streakLine}${hit}
    ${o ? `<p class="ol-own">${gl('Branchenausblick')} ${esc(o.name)}: <b class="${dirCls(dz(o.total))}">${arrow(dz(o.total))} ${pp(o.total)} (${word(o.total)})</b> <small class="muted">${why(o)}</small></p>` : ''}
    ${bonds ? `<h4 class="h5">${gl('Unternehmensanleihe', 'Anleihen')} des Unternehmens</h4><ul class="plain small">${bonds}</ul>` : ''}
    ${historyHtml(k)}
  </div>`;
}

// ---------------------------------------------------------------- Historie
// Auf-/Zugeklappt-Zustand überlebt das Neuzeichnen der Karte (die Karte wird bei jedem Kurs neu aufgebaut)
const openState = new Map();
if (typeof document !== 'undefined') {
  document.addEventListener('toggle', (e) => { const key = e.target?.dataset?.keep; if (key) openState.set(key, e.target.open); }, true);
}
const keepOpen = (key, dflt = false) => ((openState.get(key) ?? dflt) ? ' open' : '');

const RATING_ORDER = ['AAA', 'AA+', 'AA', 'AA-', 'A+', 'A', 'A-', 'BBB+', 'BBB', 'BBB-', 'BB+', 'BB', 'BB-', 'B+', 'B', 'B-', 'CCC+', 'CCC', 'CCC-', 'CC', 'C', 'D'];
const notchOf = (r) => RATING_ORDER.indexOf(r);
const KIND_WORD = { up: 'Hochstufung', down: 'Herabstufung', default: 'Zahlungsausfall', restructure: 'neue Note nach Sanierung', liquidation: 'Abwicklung, Rückzug von der Börse' };
const SVG_W = 320, SVG_H = 130, PL = 40, PR = 8, PT = 8, PB = 18;

/** Veränderung zum Vorquartal: der Pfeil zeigt die Richtung des Werts, die Farbe, ob das gut ist (better +1: höher ist besser) */
function delta(cur, prev, { d = 1, better = 1, eps = 0.05 } = {}) {
  if (!Number.isFinite(cur) || !Number.isFinite(prev)) return '';
  const x = cur - prev;
  if (Math.abs(x) < eps) return '<small class="hd flat" title="unverändert ggü. Vorquartal"><span aria-hidden="true">■</span></small>';
  const good = x * better > 0;
  return `<small class="hd ${good ? 'up' : 'down'}" title="ggü. Vorquartal ${good ? 'besser' : 'schlechter'}"><span aria-hidden="true">${arrow(x)}</span> ${num(Math.abs(x), d)}</small>`;
}

/** Fläche unter einer Linie: Verlauf in Linienfarbe (CSS-Klasse bestimmt die Farbe), läuft nach unten aus */
function areaSvg(d, xa, xb, cls) {
  const id = uid('hg');
  const base = (SVG_H - PB).toFixed(1);
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="hs0 ${cls}"/><stop offset=".65" class="hs1 ${cls}"/><stop offset="1" class="hs2 ${cls}"/></linearGradient></defs>`
    + `<path d="${d} L${xb.toFixed(1)},${base} L${xa.toFixed(1)},${base} Z" fill="url(#${id})" class="ar"/>`;
}
/** Markierter aktueller Wert am Linienende: Punkt mit Ring und Wertschild */
function endSvg(x, y, text, cls) {
  const w = text.length * 6.2 + 10;
  const bx = Math.max(PL + 2, x - w - 8), by = y - 9 < PT + 2 ? y + 6 : y - 21;
  return `<g class="hend ${cls}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6.5" class="halo"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.6" class="dot"/>`
    + `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${w.toFixed(1)}" height="15" rx="4" class="tag"/><text x="${(bx + w / 2).toFixed(1)}" y="${(by + 11).toFixed(1)}" text-anchor="middle" class="tagt">${esc(text)}</text></g>`;
}

/** Ratingverlauf als Stufenlinie (Inline-SVG), oben = besser */
function ratingChart(hist, curRating, day, firstDay) {
  const asc = [...hist].reverse();
  const start = asc.length ? asc[0].from : curRating;
  const x0 = Math.min(firstDay ?? day, asc[0]?.day ?? day), x1 = Math.max(day, x0 + 1);
  const pts = [{ x: x0, r: start }, ...asc.map((h) => ({ x: h.day, r: h.to, kind: h.kind }))].filter((p) => notchOf(p.r) >= 0);
  if (!pts.length) return '';
  const ns = pts.map((p) => notchOf(p.r));
  let lo = Math.min(...ns) - 1, hi = Math.max(...ns) + 1;
  if (hi - lo < 4) { const m = (hi + lo) / 2; lo = Math.floor(m - 2); hi = Math.ceil(m + 2); }
  lo = Math.max(0, lo); hi = Math.min(21, hi);
  const X = (x) => PL + ((x - x0) / (x1 - x0)) * (SVG_W - PL - PR);
  const Y = (n) => PT + ((n - lo) / Math.max(1, hi - lo)) * (SVG_H - PT - PB);
  let path = `M${X(pts[0].x).toFixed(1)},${Y(notchOf(pts[0].r)).toFixed(1)}`;
  for (const p of pts.slice(1)) path += ` H${X(p.x).toFixed(1)} V${Y(notchOf(p.r)).toFixed(1)}`;
  path += ` H${X(x1).toFixed(1)}`;
  const step = hi - lo > 8 ? 3 : hi - lo > 5 ? 2 : 1;
  let grid = '';
  for (let n = lo; n <= hi; n += step) grid += `<line x1="${PL}" x2="${SVG_W - PR}" y1="${Y(n).toFixed(1)}" y2="${Y(n).toFixed(1)}" class="g"/><text x="${PL - 5}" y="${(Y(n) + 3.5).toFixed(1)}" text-anchor="end">${RATING_ORDER[n]}</text>`;
  const ig = lo <= 9 && hi >= 10 ? `<line x1="${PL}" x2="${SVG_W - PR}" y1="${Y(9.5).toFixed(1)}" y2="${Y(9.5).toFixed(1)}" class="ig"/><text x="${SVG_W - PR}" y="${(Y(9.5) - 3).toFixed(1)}" text-anchor="end" class="igt">Investment Grade</text>` : '';
  const dots = pts.slice(1).map((p) => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(notchOf(p.r)).toFixed(1)}" r="3.2" class="${p.kind === 'up' || p.kind === 'restructure' ? 'up' : 'down'}"><title>${dayLbl(p.x, { wd: true })}: ${esc(p.r)}</title></circle>`).join('');
  const label = `Ratingverlauf von ${dayLbl(x0)} bis ${dayLbl(x1)}: ${pts.map((p) => p.r).join(', ')}`;
  const lastR = pts.at(-1).r, lastY = Y(notchOf(lastR));
  return `<figure class="hist-fig"><figcaption>Rating <small class="muted">oben = besser</small></figcaption><svg viewBox="0 0 ${SVG_W} ${SVG_H}" role="img" aria-label="${esc(label)}" class="hist-svg">${grid}${areaSvg(path, X(pts[0].x), X(x1), 'inf')}${ig}<path d="${path}" class="ln"/>${dots}${endSvg(X(x1), lastY, lastR, 'inf')}
    <text x="${PL}" y="${SVG_H - 4}">${dayLbl(x0)}</text><text x="${SVG_W - PR}" y="${SVG_H - 4}" text-anchor="end">${dayAxis(x1)}</text></svg></figure>`;
}

/** Verschuldung je Bilanzstichtag (Linie mit Punkten); Banken: Eigenkapitalquote */
function leverageChart(rows, bank) {
  const pts = rows.filter((r) => !r.partial && Number.isFinite(bank ? r.eqRatio : r.lev)).map((r) => ({ x: r.day, y: bank ? r.eqRatio * 100 : r.lev, l: r.label })).reverse();
  if (pts.length < 2) return '';
  let lo = Math.min(...pts.map((p) => p.y)), hi = Math.max(...pts.map((p) => p.y));
  if (!bank) lo = Math.min(lo, 0);
  if (hi - lo < 0.5) { hi += 0.25; lo -= 0.25; }
  const pad = (hi - lo) * 0.1; hi += pad; if (bank || lo < 0) lo -= pad;
  const x0 = pts[0].x, x1 = Math.max(pts.at(-1).x, x0 + 1);
  const X = (x) => PL + ((x - x0) / (x1 - x0)) * (SVG_W - PL - PR);
  const Y = (y) => PT + ((hi - y) / (hi - lo)) * (SVG_H - PT - PB);
  const unit = bank ? ' %' : '×';
  const grid = [lo, (lo + hi) / 2, hi].map((v) => `<line x1="${PL}" x2="${SVG_W - PR}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="g"/><text x="${PL - 5}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end">${num(v, 1)}${unit}</text>`).join('');
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
  const dots = pts.map((p) => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="2.6" class="pt"><title>${esc(p.l)} (${dayLbl(p.x)}): ${num(p.y, bank ? 1 : 2)}${unit}</title></circle>`).join('');
  const what = bank ? 'Eigenkapitalquote' : 'Nettoschulden/EBITDA';
  return `<figure class="hist-fig"><figcaption>${what} <small class="muted">${bank ? 'höher = solider' : 'niedriger = solider'}</small></figcaption><svg viewBox="0 0 ${SVG_W} ${SVG_H}" role="img" aria-label="${esc(`${what} je Quartal: ${pts.map((p) => num(p.y, 1)).join(', ')}`)}" class="hist-svg">${grid}${areaSvg(d, X(pts[0].x), X(pts.at(-1).x), 'acc')}<path d="${d}" class="ln acc"/>${dots}${endSvg(X(pts.at(-1).x), Y(pts.at(-1).y), `${num(pts.at(-1).y, bank ? 1 : 2)}${unit}`, 'acc')}
    <text x="${PL}" y="${SVG_H - 4}">${dayLbl(x0)}</text><text x="${SVG_W - PR}" y="${SVG_H - 4}" text-anchor="end">${dayAxis(x1)}</text></svg></figure>`;
}

/** Tabelle der letzten Bilanzstichtage mit Veränderung zum Vorquartal */
function quarterTable(rows, bank) {
  const na = '<span class="muted" title="Für diesen älteren Spielstand nicht gespeichert">·</span>';
  const x = (v, d = 1) => (Number.isFinite(v) ? `${num(v, d)}×` : '–');
  const body = rows.map((r, i) => {
    const p = rows[i + 1] && !rows[i + 1].partial ? rows[i + 1] : null;
    const rp = rows[i + 1];
    const rn = notchOf(r.rating), pn = rp ? notchOf(rp.rating) : -1;
    const rDelta = rn >= 0 && pn >= 0 && rn !== pn ? `<small class="hd ${rn < pn ? 'up' : 'down'}" title="${rn < pn ? 'hochgestuft' : 'herabgestuft'} um ${Math.abs(rn - pn)} Stufe${Math.abs(rn - pn) === 1 ? '' : 'n'}"><span aria-hidden="true">${rn < pn ? '▲' : '▼'}</span> ${Math.abs(rn - pn)}</small>` : '';
    const ol = r.outlook && r.outlook !== 'stabil' ? ` <small class="${r.outlook === 'positiv' ? 'up' : 'down'}" title="Ausblick ${esc(r.outlook)}">${r.outlook === 'positiv' ? 'pos.' : 'neg.'}</small>` : '';
    let c1, c2, c3, bv;
    if (r.partial) c1 = c2 = c3 = bv = na;
    else if (bank) {
      c1 = `${frac(r.eqRatio, 1)} ${delta(r.eqRatio * 100, p ? p.eqRatio * 100 : NaN, { better: 1 })}`;
      c2 = `${frac(r.roe, 1)} ${delta(r.roe * 100, p ? p.roe * 100 : NaN, { better: 1, eps: 0.1 })}`;
      c3 = `${compact(r.eq)} €`;
    } else {
      c1 = `${r.lev === null ? 'n. a.' : x(r.lev)} ${delta(r.lev, p ? p.lev : NaN, { better: -1 })}`;
      c2 = `${r.icr === null ? 'hoch' : x(r.icr)} ${delta(r.icr ?? 99, p ? p.icr ?? 99 : NaN, { better: 1, eps: 0.1 })}`;
      c3 = `${compact(r.nd)} €`;
    }
    if (!r.partial) bv = `${num(r.bvps)} ${delta(r.bvps, p ? p.bvps : NaN, { better: 1, d: 2, eps: 0.005 })}`;
    const eps = Number.isFinite(r.eps) ? `${epsNum(r.eps)}${Number.isFinite(r.surprise) ? ` <small class="${dirCls(r.surprise)}" title="Überraschung ggü. Erwartung">${pct(r.surprise * 100, 0)}</small>` : ''}` : '<span class="muted">–</span>';
    const pf = r.pf ? ' <small class="pf-tag" title="Pro forma: Zahlen von Käufer und übernommenem Unternehmen zusammengerechnet">pro forma</small>' : '';
    return `<tr${r.partial ? ' class="partial"' : r.merger ? ' class="merger-row"' : ''}><th scope="row"><b>${esc(r.label)}</b>${pf} <small class="muted">${dayLbl(r.day)}</small></th>
      <td class="rt-c">${r.rating ? ratingBadge(r.rating, null, { small: true }) : '–'}${ol} ${rDelta}</td>
      <td class="num">${c1}</td><td class="num">${c2}</td><td class="num">${c3}</td><td class="num">${bv}</td><td class="num">${eps}</td></tr>`;
  }).join('');
  const hd = bank ? ['EK-Quote', 'EK-Rendite', 'Eigenkapital'] : ['Nettoschulden/ EBITDA', 'Zinsdeckung', 'Nettoschulden'];
  return `<div class="scroll-x hist-tw"><table class="hist-t" aria-label="Bilanzkennzahlen der letzten Quartale">
    <thead><tr><th scope="col">Quartal</th><th scope="col">Rating</th>${hd.map((h) => `<th scope="col" class="num">${h}</th>`).join('')}<th scope="col" class="num">Buchwert/ Aktie</th><th scope="col" class="num">Gewinn/ Aktie</th></tr></thead>
    <tbody>${body}</tbody></table></div>
    ${rows.some((r) => r.pf) ? '<p class="muted small">Pro forma: Stichtage vor der Fusion sind mit den Zahlen des übernommenen Unternehmens zusammengerechnet (je Aktie auf die neue Aktienzahl), damit sie mit den Zahlen danach vergleichbar sind. Die Note ist die damalige.</p>' : ''}
    ${rows.some((r) => r.partial) ? '<p class="muted small">· Für diese älteren Quartale wurden keine Bilanzwerte gespeichert; Gewinn und Rating sind aus den Quartalszahlen und der Ratinghistorie rekonstruiert.</p>' : ''}`;
}

/** Ratingwechsel (neueste zuerst) */
function ratingList(hist) {
  if (!hist.length) return '<p class="muted small">Bisher keine Hoch- oder Herabstufung.</p>';
  return `<ol class="plain rh-list">${hist.map((h) => {
    const kind = h.kind ?? (notchOf(h.to) < notchOf(h.from) ? 'up' : 'down');
    const good = kind === 'up' || kind === 'restructure';
    const ig = h.ig === 'lost' ? ' · <b class="down">Investment Grade verloren</b>' : h.ig === 'regained' ? ' · <b class="up">zurück im Investment Grade</b>' : '';
    const why = [h.reason ? `Anlass: ${esc(h.reason)}` : '', h.why ? esc(h.why) : '', h.outlook ? `Ausblick ${esc(h.outlook)}` : ''].filter(Boolean).join(' · ');
    return `<li><span class="rh-day muted">${dayLbl(h.day)}</span>
      <span class="rh-move"><span class="${good ? 'up' : 'down'}" aria-hidden="true">${good ? '▲' : '▼'}</span> ${ratingBadge(h.from, null, { small: true })} → ${ratingBadge(h.to, null, { small: true })} <span class="rh-kind">${KIND_WORD[kind] ?? ''}</span>${ig}</span>
      ${why ? `<small class="muted rh-why">${why}</small>` : ''}</li>`;
  }).join('')}</ol>`;
}

/** Historie: Verlaufsgrafiken, Bilanzstichtage und Ratingwechsel (aufklappbar) */
export function historyHtml(k, { key = 'cc-hist', title = 'Historie: Bilanz & Rating' } = {}) {
  const rows = k.qhist ?? [];
  const hist = k.hist ?? [];
  const firstDay = rows.length ? rows.at(-1).day : null;
  const charts = `${ratingChart(hist, k.rating, k.day ?? rows[0]?.day ?? 0, firstDay)}${leverageChart(rows, k.bank)}`;
  const nQ = rows.filter((r) => r.label !== 'Start').length;
  const sum = `${esc(title)} <small class="muted">${nQ ? `${int(nQ)} Quartal${nQ === 1 ? '' : 'e'}` : 'noch keine Quartalszahlen'} · ${hist.length ? `${int(hist.length)} Ratingwechsel` : 'keine Ratingwechsel'}</small>`;
  return `<details class="cc-hist" data-keep="${esc(key)}"${keepOpen(key)}><summary>${sum}</summary>
    ${charts ? `<div class="hist-charts">${charts}</div>` : ''}
    <h4 class="h5">Bilanzstichtage</h4>${rows.length ? quarterTable(rows, k.bank) : '<p class="muted small">Die Historie entsteht mit den nächsten Quartalszahlen.</p>'}
    <h4 class="h5">Ratingwechsel</h4>${ratingList(hist)}
  </details>`;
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
    <p class="muted small">Rendite = Staatsrendite + Risikoaufschlag nach Rating. ${k.highYield ? '<b>Hochzins:</b> hoher Kupon, aber echtes Ausfallrisiko – ' : ''}Herabstufungen weiten den Aufschlag und drücken den Kurs, in schlechter Marktstimmung werden alle Aufschläge breiter. Fällt der Emittent aus (Rating D), wird die Anleihe zum ${gl('Ausfall', 'Restwert')} (20–50 % des Nennwerts) abgewickelt.${d ? ` Letzter Ausfall: ${dayLbl(d.day)}, Restwert ${frac(d.recovery, 0)}.` : ''}</p>
    ${m ? historyHtml(m, { key: `bond-hist-${k.issuer}`, title: `Historie des Emittenten ${k.issuerName}` }) : ''}`;
}
