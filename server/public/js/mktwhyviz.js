// Marktanalyse – gemeinsame Darstellung für Spieler (mktwhy.js) und Spielleitung (adminmarkt.js):
// Ampel, Zerlegung der Indexbewegung (Beiträge der Werte, Ursachengruppen), Handelsanteile je Teilnehmerart und
// die Zeitleiste des Tages (Indexkurve mit Markern für Meldungen, Szenario, Zentralbank, Politik, große Orders).
// Nur Darstellung: alle Zahlen kommen fertig vom Server (src/marketwhy.js).
import { esc } from './util.js';

const MINUS = '−';
const de = (x, d = 1) => Number(x ?? 0).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
export const pctS = (x, d = 1) => `${x > 0 ? '+' : x < 0 ? MINUS : '±'}${de(Math.abs(x), d)} %`;
export const ppS = (x, d = 2) => `${x > 0 ? '+' : x < 0 ? MINUS : '±'}${de(Math.abs(x), d)} Pp.`;
const dir = (x) => (x > 0.004 ? 'up' : x < -0.004 ? 'down' : '');
export const AMPEL = { gruen: 'grün', gelb: 'gelb', rot: 'rot' };
export const WHO = { spieler: 'Spieler', rivale: 'KI-Rivalen', bot: 'Bots', mm: 'Market Maker' };
export const KIND = { szenario: 'Szenario', zins: 'Zentralbank', politik: 'Politik', news: 'Meldung', firma: 'Firmendaten', ereignis: 'Ereignis', order: 'Große Order' };
const hm = (ts) => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

/** Ampel als Punkt mit Text */
export function ampelHtml(level, { label = true } = {}) {
  return `<span class="mw-amp mw-amp-${esc(level)}"><span class="mw-amp-dot" aria-hidden="true"></span>${label ? `<span>Ampel ${esc(AMPEL[level] ?? level)}</span>` : `<span class="sr">Ampel ${esc(AMPEL[level] ?? level)}</span>`}</span>`;
}

/** Kopfzeile: Indexstand, Veränderung, Anteil der durch Ereignisse erklärten Bewegung */
export function headHtml(a, { amp = true } = {}) {
  const i = a.index;
  return `<div class="mw-head">
    <div class="mw-idx"><span class="mw-idx-n">${esc(i.name)}</span><b class="num">${de(i.value, 0)}</b><span class="num ${dir(i.change)}">${pctS(i.change, 2)}</span><small class="muted num">${i.points > 0 ? '+' : i.points < 0 ? MINUS : '±'}${de(Math.abs(i.points), 0)} Punkte</small></div>
    <div class="mw-expl" title="Anteil der erfassten Ereignisse (Meldungen, Zahlen, Szenario, Zentralbank, Politik) an allem, was den Index heute bewegt – der Rest ist Marktschwung, Branche und Handel ohne neue Nachricht">
      <span class="mw-expl-bar" aria-hidden="true"><i style="width:${Math.round(a.explained * 100)}%"></i></span><small>${a.drivers && !a.drivers.length ? 'noch keine Bewegung' : `<b class="num">${de(a.explained * 100, 0)} %</b> durch Ereignisse erklärt`}</small></div>
    ${a.regime?.level === 'unruhig' ? '<span class="mw-reg is-hot" title="Die Tagesbewegungen des Leitindex der letzten zwei Wochen sind deutlich größer als im Schnitt der letzten Monate">Unruhige Phase</span>' : a.regime?.level === 'ruhig' ? '<span class="mw-reg" title="Die Tagesbewegungen des Leitindex der letzten zwei Wochen sind deutlich kleiner als im Schnitt der letzten Monate">Ruhige Phase</span>' : ''}
    ${amp ? ampelHtml(a.ampel.level) : ''}</div>`;
}

/** Waagerechte Balken um eine Mittellinie: positive Beiträge nach rechts, negative nach links */
function divBar(v, max) {
  const w = max > 0 ? Math.min(50, (Math.abs(v) / max) * 50) : 0;
  return `<span class="mw-dbar" aria-hidden="true"><i class="${v >= 0 ? 'pos' : 'neg'}" style="width:${w.toFixed(1)}%;${v >= 0 ? 'left:50%' : `right:50%`}"></i></span>`;
}

/** Beiträge der Ursachengruppen zur Indexbewegung (Pp.), Handel/Orderfluss als Rest */
export function driversHtml(a, { plain = false } = {}) {
  const ds = a.drivers ?? [];
  if (!ds.length) return '<p class="muted small">Noch keine Bewegung im Index.</p>';
  const max = Math.max(...ds.map((d) => Math.abs(d.contrib)), 0.01);
  const REST = new Set(['markt', 'branche', 'handel']);
  // plain: Begriffe in Alltagssprache (Spieler), sonst die Fachbegriffe der Spielleitung
  const restLbl = (d) => (!plain ? null : d.group === 'markt' ? 'Der ganze Markt bewegt sich mit' : d.group === 'branche' ? `Alle Firmen einer Branche${d.top ? ` (vor allem ${d.top})` : ''}` : d.group === 'handel' ? handelLabel(d.contrib) : null);
  const lbl = (d) => restLbl(d) ?? (d.group === 'nachrichten' && d.top ? `Meldung „${d.top}“` : d.group === 'szenario' && a.scenario ? `Szenario „${a.scenario}“` : d.group === 'branche' && d.top ? `Branchenbewegung (vor allem ${d.top})` : d.label);
  return `<ul class="mw-bars">${ds.map((d) => `<li class="${REST.has(d.group) ? 'is-rest' : ''}"><span class="mw-bl" title="${esc(lbl(d))}">${esc(lbl(d))}</span>${divBar(d.contrib, max)}<span class="mw-bv num ${dir(d.contrib)}">${ppS(d.contrib)}</span></li>`).join('')}</ul>`;
}

/** Beiträge der Indexwerte (Gewicht × Veränderung); sym: Knopf zum Wert (data-mw-sym) */
export function contribHtml(a, { n = 6, sym = true } = {}) {
  const rows = (a.contrib ?? []).slice(0, n);
  if (!rows.length) return '';
  const max = Math.max(...rows.map((r) => Math.abs(r.contrib)), 0.01);
  return `<ul class="mw-bars mw-contrib">${rows.map((r) => `<li>${sym ? `<button type="button" class="mw-bl linkish" data-mw-sym="${esc(r.symbol)}" title="Kursursachen von ${esc(r.name)}">${esc(r.name)}</button>` : `<span class="mw-bl">${esc(r.name)}</span>`}
    <small class="mw-bw muted num" title="Gewicht im Index">${de(r.weight, 0)} %</small>${divBar(r.contrib, max)}<span class="mw-bv num ${dir(r.contrib)}" title="Veränderung ${esc(pctS(r.change, 2))}">${ppS(r.contrib)}</span></li>`).join('')}</ul>`;
}

/** Handelsanteile je Teilnehmerart als gestapelter Balken */
export function whoHtml(by, { title = '' } = {}) {
  const ks = Object.keys(WHO).filter((k) => (by?.[k] ?? 0) > 0.004);
  if (!ks.length) return '<p class="muted small">Heute noch kein Umsatz.</p>';
  return `<div class="mw-who"${title ? ` aria-label="${esc(title)}"` : ''}><span class="mw-who-bar" aria-hidden="true">${ks.map((k) => `<i class="w-${k}" style="width:${(by[k] * 100).toFixed(1)}%"></i>`).join('')}</span>
    <ul class="mw-who-l">${ks.map((k) => `<li><span class="mw-sw w-${k}" aria-hidden="true"></span>${esc(WHO[k])} <b class="num">${de(by[k] * 100, 0)} %</b></li>`).join('')}</ul></div>`;
}

/** Ursachen eines Werts als kurze Zeile */
export function causesLine(s) {
  const c = (s.causes ?? []).map((x) => `${esc(x.label)} <span class="num ${dir(x.pct)}">${pctS(x.pct)}</span>`);
  // Rest ohne Ereignis: Marktschwung (alle Aktien), Branche, Einzelwert/Orderfluss – aus den Kursen geschätzt
  if (Number.isFinite(s.markt) && Math.abs(s.markt) >= 0.05) c.push(`Marktschwung <span class="num ${dir(s.markt)}">${pctS(s.markt)}</span>`);
  if (Number.isFinite(s.branche) && Math.abs(s.branche) >= 0.05) c.push(`Branche <span class="num ${dir(s.branche)}">${pctS(s.branche)}</span>`);
  const own = Number.isFinite(s.idio) ? s.idio : s.rest;
  if (Math.abs(own) >= 0.05 || !c.length) c.push(`Handel/Orderfluss <span class="num ${dir(own)}">${pctS(own)}</span>`);
  return c.join(' · ');
}

/**
 * Zeitleiste des Tages als SVG: Indexkurve (Vortagesschluss gestrichelt) und Marker. Jeder Marker ist ein Knopf
 * (data-mw-mk = Index in tl.markers); darunter die Liste der Marker zum Antippen (auch ohne Maus und für Vorleser).
 */
export function timelineHtml(tl, { prev = null, sel = -1 } = {}) {
  if (!tl || !tl.pts?.length) return '<p class="muted small mw-tl-empty">Die Zeitleiste beginnt mit der Eröffnung des Handels.</p>';
  const W = 640, H = 150, pl = 6, pr = 6, pt = 12, pb = 20;
  const xs = tl.pts.map((p) => p[0]), ys = tl.pts.map((p) => p[1]);
  const base = prev ?? tl.prev ?? ys[0];
  const x0 = tl.from ?? xs[0], x1 = Math.max(tl.to ?? xs[xs.length - 1], x0 + 1000);
  let lo = Math.min(...ys, base), hi = Math.max(...ys, base);
  if (hi - lo < base * 0.002) { const m = (hi + lo) / 2; lo = m - base * 0.001; hi = m + base * 0.001; }
  const X = (t) => pl + ((t - x0) / (x1 - x0)) * (W - pl - pr);
  const Y = (v) => pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb);
  const yAt = (t) => { let k = 0; while (k < xs.length - 1 && xs[k + 1] <= t) k++; return ys[k]; };
  const path = tl.pts.map((p, k) => `${k ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
  const last = ys[ys.length - 1];
  const cls = last > base ? 'up' : last < base ? 'down' : '';
  const area = `${path}L${X(xs[xs.length - 1]).toFixed(1)},${Y(base).toFixed(1)}L${X(xs[0]).toFixed(1)},${Y(base).toFixed(1)}Z`;
  const ticks = [];
  const span = x1 - x0, step = span > 6 * 3600e3 ? 2 * 3600e3 : span > 2 * 3600e3 ? 3600e3 : span > 40 * 60e3 ? 15 * 60e3 : span > 10 * 60e3 ? 5 * 60e3 : 60e3;
  for (let t = Math.ceil(x0 / step) * step; t <= x1 && ticks.length < 12; t += step) ticks.push(t);
  const mk = (tl.markers ?? []).map((m, k) => {
    const x = X(m.ts), y = Y(yAt(m.ts));
    const shape = m.kind === 'order' ? `<rect x="${(x - 4).toFixed(1)}" y="${(y - 4).toFixed(1)}" width="8" height="8" transform="rotate(45 ${x.toFixed(1)} ${y.toFixed(1)})"/>` : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5"/>`;
    return `<g class="mw-mk k-${esc(m.kind)}${k === sel ? ' is-sel' : ''}" data-mw-mk="${k}" tabindex="-1"><title>${esc(hm(m.ts))} · ${esc(KIND[m.kind] ?? '')}: ${esc(m.label)}</title><line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${pt}" y2="${H - pb}"/>${shape}</g>`;
  }).join('');
  const svg = `<svg class="mw-tl-svg ${cls}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Verlauf des Leitindex heute mit ${(tl.markers ?? []).length} Markierungen">
    <path class="mw-tl-area" d="${area}"/><line class="mw-tl-base" x1="${pl}" x2="${W - pr}" y1="${Y(base).toFixed(1)}" y2="${Y(base).toFixed(1)}"/>
    <path class="mw-tl-line" d="${path}"/>${ticks.map((t) => `<text class="mw-tl-tick" x="${X(t).toFixed(1)}" y="${H - 5}" text-anchor="middle">${hm(t)}</text>`).join('')}${mk}</svg>`;
  return `<div class="mw-tl">${svg}<p class="mw-tl-leg small muted"><span class="mw-tl-dash" aria-hidden="true"></span> Vortagesschluss${tl.open ? ' · läuft' : ' · Handelsschluss'}</p>${markerList(tl.markers, sel)}</div>`;
}

function markerList(ms, sel) {
  if (!ms?.length) return '<p class="muted small">Heute keine markanten Ereignisse.</p>';
  return `<ol class="mw-mks">${ms.map((m, k) => `<li><button type="button" class="mw-mki k-${esc(m.kind)}${k === sel ? ' is-sel' : ''}" data-mw-mk="${k}" aria-pressed="${k === sel}"><span class="mw-mk-dot" aria-hidden="true"></span><time class="num">${esc(m.pre ? 'vorbörslich' : hm(m.ts))}</time><span class="mw-mk-t">${esc(m.label)}</span>${m.contrib != null ? `<span class="num ${dir(m.contrib)}">${ppS(m.contrib)}</span>` : ''}</button></li>`).join('')}</ol>`;
}

/** Einzelheiten zu einem Marker: was ist passiert, welche Werte, Sprung zu Kursursachen oder Meldung */
export function markerDetail(a, k, { admin = false } = {}) {
  const m = a?.timeline?.markers?.[k];
  if (!m) return '';
  const st = m.symbol ? (a.stocks ?? []).find((s) => s.symbol === m.symbol) ?? (a.contrib ?? []).find((s) => s.symbol === m.symbol) : null;
  const acts = [];
  if (m.news && !admin) acts.push(`<button type="button" class="btn small ghost" data-act="newsRead" data-id="${esc(m.news)}">Meldung lesen</button>`);
  if (m.symbol && !admin) acts.push(`<button type="button" class="btn small ghost" data-mw-sym="${esc(m.symbol)}">Kursursachen ${esc(st?.name ?? m.symbol)}</button>`);
  if (admin && m.acc) acts.push(`<button type="button" class="btn small ghost" data-mw-acc="${esc(m.acc)}">Konto in der Spielerliste</button>`);
  const what = m.kind === 'order'
    ? `${esc(m.label)}.`
    : `${esc(m.label)} ${m.contrib != null ? `trägt <b class="num ${dir(m.contrib)}">${ppS(m.contrib)}</b> zur Indexbewegung bei` : ''}${st ? `, am stärksten bei ${esc(st.name)}` : ''}.`;
  const chain = !admin && m.chain?.length ? `<p class="small mw-chain-h"><b>So wirkt es:</b> ${helpQ('Wirkungskette')}</p>${chainHtml(m.chain)}` : '';
  return `<div class="mw-mkd k-${esc(m.kind)}" role="status"><b>${esc(KIND[m.kind] ?? 'Ereignis')} · ${esc(m.pre ? 'vorbörslich' : hm(m.ts))}</b><p class="small">${what}</p>${chain}${acts.length ? `<div class="mw-acts">${acts.join('')}</div>` : ''}</div>`;
}

// ---------------------------------------------------------------- Klartext je Aktie (Mein Tag, Handel)
// Sätze, Zerlegung und Wirkungsketten rechnet der Server (src/marketwhytext.js); hier nur die Darstellung.

/** „−0,3 %“ nicht zwischen Zahl und Prozentzeichen umbrechen */
export const nbsp = (t) => String(t).replace(/ %/g, '\u00a0%');

/** ?-Knopf zum Glossar */
export const helpQ = (term, label = term) => `<button type="button" class="help-q" data-term="${esc(term)}" aria-label="Erklärung: ${esc(label)}">?</button>`;

/** Begriffe in Alltagssprache je Teil der Zerlegung (Glossar-Begriff für die ?-Hilfe) */
export const handelLabel = (v) => (v < 0 ? 'Mehr Verkäufer als Käufer, ohne neue Nachricht' : v > 0 ? 'Mehr Käufer als Verkäufer, ohne neue Nachricht' : 'Käufer und Verkäufer halten sich die Waage');
export const PARTS = {
  meldungen: { label: () => 'Meldungen und Ereignisse', short: 'Meldungen', term: 'Wirkungskette' },
  markt: { label: () => 'Der ganze Markt bewegt sich mit', short: 'ganzer Markt', term: 'Ganzer Markt' },
  branche: { label: (s) => `Alle Firmen dieser Branche${s?.sectorName ? ` (${s.sectorName})` : ''}`, short: 'Branche', term: 'Branchenbewegung' },
  handel: { label: (s, v) => handelLabel(v), short: 'ohne Nachricht', term: 'Handel ohne Nachricht' },
};

/**
 * Balken je Aktie: grüne Teile ziehen nach oben (rechts der Mitte), rote nach unten (links), gestapelt nach Ursache.
 * Der Strich zeigt die Veränderung insgesamt. Textalternative als aria-label und Legende darunter.
 */
export function partsBarHtml(s) {
  const ps = (s.parts ?? []).filter((p) => Math.abs(p.v) >= 0.05);
  if (!ps.length) return '';
  const pos = ps.filter((p) => p.v > 0), neg = ps.filter((p) => p.v < 0);
  const S = Math.max(pos.reduce((a, p) => a + p.v, 0), -neg.reduce((a, p) => a + p.v, 0), Math.abs(s.change ?? 0), 0.05);
  const seg = (list, side) => { let at = 0; return list.map((p) => { const w = (Math.abs(p.v) / S) * 50; const st = `${side}:${(50 + at).toFixed(2)}%;width:${w.toFixed(2)}%`; at += w; return `<i class="mw-pb-s p-${esc(p.k)} ${side === 'left' ? 'pos' : 'neg'}" style="${side === 'left' ? st : `right:${(50 + at - w).toFixed(2)}%;width:${w.toFixed(2)}%`}"></i>`; }).join(''); };
  const net = Math.max(0, Math.min(100, 50 + ((s.change ?? 0) / S) * 50));
  const lbl = ps.map((p) => `${PARTS[p.k]?.short ?? p.k} ${pctS(p.v)}`).join(', ');
  return `<div class="mw-pb"><div class="mw-pb-ends small muted" aria-hidden="true"><span>zieht nach unten</span><span>zieht nach oben</span></div>
    <div class="mw-pb-bar" role="img" aria-label="Zerlegung der Veränderung von ${esc(s.name)} (${esc(pctS(s.change ?? 0, 2))}): ${esc(lbl)}">${seg(pos, 'left')}${seg(neg, 'right')}<b class="mw-pb-net" style="left:${net.toFixed(2)}%" title="insgesamt ${esc(pctS(s.change ?? 0, 2))}"></b></div>
    <ul class="mw-pb-leg small" aria-hidden="true">${ps.map((p) => `<li><span class="mw-pb-sw p-${esc(p.k)} ${p.v > 0 ? 'pos' : 'neg'}"></span>${esc(PARTS[p.k]?.short ?? p.k)} <span class="num ${dir(p.v)}">${pctS(p.v)}</span></li>`).join('')}</ul></div>`;
}

/** Wirkungskette: Meldung → betroffen → Erwartung → mehr Käufer/Verkäufer → Kurs (die Schritte beschreiben sich selbst) */
export function chainHtml(steps) {
  if (!steps?.length) return '';
  return `<ol class="mw-chain" aria-label="Wirkungskette">${steps.map((x) => `<li class="c-${esc(x.k)}">${nbsp(esc(x.t))}</li>`).join('')}</ol>`;
}

/** „Was heißt das für mich?“ – nur für Werte im eigenen Depot (qty, eur vom Server) */
export function forMeHtml(e) {
  if (!e?.qty) return '';
  const n = Math.abs(e.qty).toLocaleString('de-DE');
  const eur = meEur(e);
  const who = e.qty > 0 ? `Du hältst ${n} Aktien` : `Du bist mit ${n} Aktien short (auf fallende Kurse gesetzt)`;
  return `<div class="mw-me"><b>Was heißt das für mich?</b>
    <p>${who}: Das macht heute <b class="num ${dir(e.eur)}">${eur}</b>. ${esc(e.usual?.satz ?? '')}${e.typical ? ` <span class="muted">(Üblich sind bei dieser Aktie etwa ±${de(e.typical, 1)} % am Tag.)</span>` : ''}</p></div>`;
}

/** Ein Wert: Satz, Balken, „Was heißt das für mich?“ und aufklappbare Zahlen mit Wirkungsketten */
const meEur = (e) => `${e.eur > 0 ? '+' : e.eur < 0 ? MINUS : '±'}${Math.abs(Math.round(e.eur)).toLocaleString('de-DE')} €`;
/** Ein Depotwert als eine Zeile (Name, Betrag, Veränderung); Antippen öffnet die ganze Erklärung */
export function stockRowHtml(s, { open = false } = {}) {
  return `<details class="mw-one" data-k="row-${esc(s.symbol)}"${open ? ' open' : ''}><summary><span class="mw-one-n">${esc(s.name)}</span>${s.qty ? `<span class="num mw-one-e ${dir(s.eur)}">${meEur(s)}</span>` : ''}<span class="num mw-one-c ${dir(s.change)}">${pctS(s.change, 2)}</span></summary>${stockWhyHtml(s, { head: false })}</details>`;
}

export function stockWhyHtml(s, { link = true, kp = s.symbol, head = true } = {}) {
  const name = link ? `<button type="button" class="linkish mw-st-n" data-mw-sym="${esc(s.symbol)}">${esc(s.name)}</button>` : `<b class="mw-st-n">${esc(s.name)}</b>`;
  const shown = (s.causes ?? []).reduce((a, c) => a + c.pct, 0);
  const other = Number.isFinite(s.eventPct) ? s.eventPct - shown : 0;
  const cz = (s.causes ?? []).map((c, i) => `<li><details class="mw-cz" data-k="cz-${esc(kp)}-${i}"><summary><span class="mw-cz-l">${esc(c.label)}</span><span class="num ${dir(c.pct)}">${pctS(c.pct)}</span></summary>${chainHtml(c.chain) || '<p class="small muted">Keine Einzelheiten.</p>'}</details></li>`);
  if (Math.abs(other) >= 0.05) cz.push(`<li class="mw-st-r"><span>Weitere kleine Anlässe</span><span class="num ${dir(other)}">${pctS(other)}</span></li>`);
  const rest = (s.parts ?? []).filter((p) => p.k !== 'meldungen' && Math.abs(p.v) >= 0.05).map((p) => `<li class="mw-st-r"><span>${esc(PARTS[p.k].label(s, p.v))} ${helpQ(PARTS[p.k].term)}</span><span class="num ${dir(p.v)}">${pctS(p.v)}</span></li>`);
  return `<div class="mw-st">
    ${head ? `<div class="mw-st-h">${name} <span class="num ${dir(s.change)}">${pctS(s.change, 2)}</span></div>` : ''}
    <p class="mw-st-t">${nbsp(esc(s.text ?? ''))}</p>
    ${partsBarHtml(s)}
    ${forMeHtml(s)}
    <details class="mw-st-d" data-k="st-${esc(kp)}"><summary>Zahlen im Detail${cz.length ? ' – Eintrag antippen zeigt die Wirkungskette' : ''}</summary>
      <ul class="mw-st-l">${cz.join('')}${rest.join('')}</ul>
      <p class="small muted">Ungefähre Beiträge zur Veränderung heute in Prozent. Die Teile ohne Meldung schätzt die Analyse aus den Kursen aller Aktien.</p></details>${head ? '' : `<button type="button" class="linkish mw-st-go" data-mw-sym="${esc(s.symbol)}">${esc(s.symbol)} im Handel öffnen</button>`}</div>`;
}
