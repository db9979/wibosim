// Depot-Grafiken: Aufteilungsring nach Branche oder Anlageklasse (Umschalter, Summe in der Mitte) und der Verlauf
// gegen den WIBO-10 mit eigenen Käufen und Verkäufen. depot.js zeichnet die Seite als Text (patch mit morph) – die
// Funktionen hier liefern deshalb HTML; geänderte Zahlen ziehen nur Attribute nach. Daten für den Verlauf kommen aus
// dem Saisonrückblick (Tagesschlüsse samt Index) und dem Journal (Ausführungen); geladen wird bei Bedarf.
import { S } from '../state.js';
import { request } from '../net.js';
import { esc, eur, frac, store, when, kurs, int } from '../util.js';
import { sectorHue } from '../sectoricons.js';
import { donutSvg, foldSegments } from './donut.js';
import { perfPoints, perfMarks, perfSvg } from './perf.js';
import { dayLbl } from '../days.js';

// ================================================================ Aufteilung
const KIND_LABEL = { stock: 'Aktien', etf: 'ETFs', bond: 'Anleihen', commodity: 'Rohstoffe', fx: 'Devisen', crypto: 'Krypto' };
const SEG_LABEL = { cash: 'Bargeld', ...KIND_LABEL, deriv: 'Hebelprodukte', fund: 'Fondsanteile', firm: 'Firmenbeteiligung', short: 'Short' };
let allocMode = store.get('vzAlloc', 'sector') === 'class' ? 'class' : 'sector';   // Standard: nach Branche

/** Segmente nach Branche: Aktien je Branche, übrige Anlagen je Klasse, Bargeld (Short bleibt außen vor) */
export function sectorSegments(p) {
  const sum = new Map();
  const add = (k, v) => sum.set(k, (sum.get(k) ?? 0) + v);
  for (const x of p.positions ?? []) {
    if (x.short) continue;
    const t = S.tickerMap?.get(x.symbol);
    const kind = t?.kind ?? 'stock';
    const v = Math.abs(x.value ?? 0);
    if (kind === 'stock') add(`s:${t?.sector ?? 'sonst'}`, v); else add(`c:${KIND_LABEL[kind] ? kind : 'stock'}`, v);
  }
  for (const [k, v] of [['deriv', p.derivValue], ['fund', p.fundValue], ['firm', p.firmValue]]) if (v > 0) add(`c:${k}`, v);
  const segs = [...sum].map(([k, v]) => {
    const sec = k.startsWith('s:') ? k.slice(2) : null;
    const c = sec ? null : k.slice(2);
    return { k, v, label: sec ? S.info?.sectors?.[sec]?.name ?? sec : SEG_LABEL[c] ?? c, color: sec ? sectorHue(sec) : 'var(--c)', cls: sec ? '' : `dpc-${c}` };
  }).sort((a, b) => b.v - a.v);
  const cash = Math.max(0, p.cash ?? 0);
  if (cash > 0.005) segs.push({ k: 'c:cash', v: cash, label: 'Bargeld', color: 'var(--c)', cls: 'dpc-cash' });
  return foldSegments(segs, 8, { keep: ['c:cash'], label: 'Weitere' }).map((s) => (s.k === '_more' ? { ...s, label: `Weitere (${s.n})`, color: 'var(--vz-more)', cls: '' } : s));
}

/**
 * Ring mit Umschalter. alloc: Ergebnis von allocation(p) aus depot.js (Anlageklassen, gleiche Rechnung wie bisher).
 * @param {any} p @param {{total: number, minus: number, segs: {k: string, v: number, f: number}[]}} alloc
 */
export function allocHtml(p, alloc) {
  if (!alloc.total || !alloc.segs.some((s) => s.k !== 'cash')) return '';   // nur Bargeld: kein Ring
  const segs = allocMode === 'sector' ? sectorSegments(p)
    : alloc.segs.map((s) => ({ k: s.k, v: s.v, label: SEG_LABEL[s.k] ?? s.k, color: 'var(--c)', cls: `dpc-${s.k}` }));
  const tot = segs.reduce((a, s) => a + s.v, 0) || 1;
  const desc = segs.map((s) => `${s.label} ${frac(s.v / tot, 0)}`).join(', ');
  const sw = `<div class="seg mini vz-alloc-sw" role="group" aria-label="Aufteilung nach" data-nofeedback>${[['sector', 'Branche'], ['class', 'Anlageklasse']].map(([k, l]) => `<button type="button" data-act="vzAlloc" data-mode="${k}" aria-pressed="${allocMode === k}">${l}</button>`).join('')}</div>`;
  return `<div class="dp-alloc vz-alloc">
    ${sw}
    <div class="vz-alloc-row">${donutSvg(segs, { value: eur(p.equity, 0), sub: 'Depotwert', aria: `Aufteilung nach ${allocMode === 'sector' ? 'Branche' : 'Anlageklasse'}: ${desc}` })}
    <ul class="vz-dleg">${segs.map((s) => `<li class="${esc(s.cls ?? '')}"><i style="background:${esc(s.color)}"></i><span>${esc(s.label)}</span><b class="num">${frac(s.v / tot, 0)}</b><small class="num">${eur(s.v, 0)}</small></li>`).join('')}${alloc.minus > 0.5 ? `<li class="vz-dleg-sum"><small class="muted">abzüglich ${(p.firmValue ?? 0) < 0 ? 'Short und Firmen-Saisonverlust' : 'Short'}: Depotwert ${eur(alloc.total - alloc.minus, 0)}</small></li>` : ''}</ul></div>
  </div>`;
}

// ================================================================ Verlauf gegen den WIBO-10
const perf = { review: null, rows: null, key: '', loading: false, w: 0, rerender: null, xs: [], pts: [], marks: [] };
// Zeiträume des Verlaufs: Anzahl Handelsschlüsse (null = ganze Saison)
const RANGES = [['1W', 5, '1 Woche'], ['1M', 21, '1 Monat'], ['S', null, 'Saison']];
let perfRange = RANGES.some(([k]) => k === store.get('vzPerfRange')) ? store.get('vzPerfRange') : 'S';

async function loadPerf(key) {
  perf.loading = true;
  try {
    const [r, j] = await Promise.all([request('seasonReview', {}, { feedback: false }), request('journal', {}, { feedback: false }).catch(() => null)]);
    perf.review = r?.review ?? r ?? null;
    perf.rows = j?.journal?.rows ?? perf.rows ?? [];
    perf.key = key;
  } catch { perf.key = key; }   // ohne Daten: beim nächsten Tag/Trade erneut
  perf.loading = false;
  if (S.view === 'depot') perf.rerender?.();
}

const tipFor = (m) => {
  const p = perf.pts[m.i];
  const day = p?.now ? 'heute' : dayLbl(p?.d, { year: false });
  const list = m.trades.map((t) => `${int(t.qty)} ${t.symbol} zu ${kurs(t.price)} € (${when(t.ts)})`).join('; ');
  return `${m.side === 'buy' ? 'Kauf' : 'Verkauf'} ${day}: ${list}${m.n > m.trades.length ? ` und ${m.n - m.trades.length} weitere` : ''}`;
};

/** Breite der Grafik: gemessen, sonst geschätzt (erster Aufbau) */
const width = () => Math.round(document.getElementById('vzPerf')?.clientWidth || perf.w || (matchMedia('(max-width: 760px)').matches ? 330 : 560));

/**
 * Verlauf als Figur (leer, solange keine Daten da sind – dann zeigt depot.js die bisherige Linie).
 * @param {any} p Hauptdepot @param {() => void} rerender Depot neu zeichnen, wenn Daten nachkommen
 */
export function perfHtml(p, rerender) {
  if (p?.kind !== 'main') return '';
  perf.rerender = rerender;
  const key = `${S.market?.day ?? ''}|${p.trades ?? 0}|${S.season?.n ?? ''}`;
  if (key !== perf.key && !perf.loading) loadPerf(key);
  const series = perf.review?.series;
  if (!Array.isArray(series) || series.length < 2) return '';
  let s = series.map((x) => ({ ...x }));
  // aktueller Stand live: Depotwert aus dem Portfolio, Index aus dem Markt
  const last = s.at(-1);
  if (last.now) { last.e = p.equity; if (S.market?.index?.value > 0) last.i = S.market.index.value; }
  // Zeitraum: nur angebotene Zeiträume, die kürzer als die Saison sind; Rendite ab dem ersten Punkt des Zeitraums
  const avail = RANGES.filter(([, n]) => n === null || s.length > n + 2);
  if (!avail.some(([k]) => k === perfRange)) perfRange = 'S';
  const rn = RANGES.find(([k]) => k === perfRange)[1];
  if (rn) s = s.slice(-(rn + 1));
  const pts = perfPoints(s);
  const t0 = pts[0]?.t;
  const marks = perfMarks((perf.rows ?? []).filter((r) => !rn || !Number.isFinite(t0) || r.ts > t0), pts);
  perf.pts = pts; perf.marks = marks;
  const w = Math.max(260, width());
  perf.w = w;
  const narrow = w < 480;
  const g = perfSvg(pts, marks, { w, h: narrow ? 176 : 230, idxName: perf.review?.indexName ?? 'WIBO-10', tip: tipFor });
  if (!g.svg) return '';
  perf.xs = g.xs;
  const lp = pts.at(-1);
  const nb = marks.filter((m) => m.side === 'buy').reduce((a, m) => a + m.n, 0), ns = marks.filter((m) => m.side === 'sell').reduce((a, m) => a + m.n, 0);
  const pc = (v) => (Number.isFinite(v) ? `${v > 0.05 ? '+' : v < -0.05 ? '−' : '±'}${Math.abs(v).toFixed(1).replace('.', ',')} %` : '–');
  const tri = (up) => `<svg class="vz-tri vz-mk-${up ? 'buy' : 'sell'}" viewBox="0 0 12 10" aria-hidden="true"><path d="${up ? 'M6 0l6 10H0z' : 'M6 10L0 0h12z'}"/></svg>`;
  return `<figure class="vz-perf" id="vzPerf">
    <figcaption class="vz-perf-h"><span class="vz-pk vz-pk-dep"><i></i>Dein Depot <b class="num">${pc(lp.dep)}</b></span><span class="vz-pk vz-pk-idx"><i></i>${esc(perf.review?.indexName ?? 'WIBO-10')} <b class="num">${pc(lp.idx)}</b></span>
      <span class="vz-pk">${tri(true)}${int(nb)} ${nb === 1 ? 'Kauf' : 'Käufe'}</span><span class="vz-pk">${tri(false)}${int(ns)} ${ns === 1 ? 'Verkauf' : 'Verkäufe'}</span></figcaption>
    ${avail.length > 1 ? `<div class="seg mini vz-range" role="group" aria-label="Zeitraum des Verlaufs" data-nofeedback>${avail.map(([k, , l]) => `<button type="button" data-act="vzRange" data-r="${k}" aria-pressed="${k === perfRange}" aria-label="${l}">${k === 'S' ? 'Saison' : k}</button>`).join('')}</div>` : ''}
    <div class="vz-perf-c">${g.svg}</div>
    <p class="vz-perf-f muted small">${rn ? `Letzte ${int(pts.length - 1)}` : `Seit Saisonstart · ${int(pts.length - 1)}`} ${pts.length === 2 ? 'Handelstag' : 'Handelstage'} · Dreiecke antippen für Details</p>
  </figure>`;
}

// ---------------------------------------------------------------- Hinweis (Tooltip) und Fadenkreuz
let tipEl = null;
function tip(text, x, y) {
  if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'vz-tip'; tipEl.setAttribute('role', 'status'); document.body.append(tipEl); }
  if (!text) { tipEl.hidden = true; return; }
  tipEl.hidden = false;
  tipEl.textContent = text;
  const r = tipEl.getBoundingClientRect();
  const W = document.documentElement.clientWidth;
  tipEl.style.left = `${Math.max(6, Math.min(W - r.width - 6, x - r.width / 2))}px`;
  tipEl.style.top = `${Math.max(6, y - r.height - 12)}px`;
}

function crossAt(svg, clientX) {
  const box = svg.getBoundingClientRect();
  const vb = svg.viewBox.baseVal;
  const sx = vb.width / box.width;
  const x = (clientX - box.left) * sx;
  if (!perf.xs.length) return null;
  let i = 0;
  for (let k = 1; k < perf.xs.length; k++) if (Math.abs(perf.xs[k] - x) < Math.abs(perf.xs[i] - x)) i = k;
  const ln = svg.querySelector('.vz-cross');
  ln?.setAttribute('x1', perf.xs[i]); ln?.setAttribute('x2', perf.xs[i]); ln?.setAttribute('visibility', 'visible');
  const p = perf.pts[i];
  const pc = (v) => (Number.isFinite(v) ? `${v > 0.05 ? '+' : v < -0.05 ? '−' : '±'}${Math.abs(v).toFixed(1).replace('.', ',')} %` : '–');
  return { text: `${p.now ? 'Jetzt' : i === 0 ? 'Saisonstart' : dayLbl(p.d, { wd: true })}: Depot ${pc(p.dep)} (${eur(p.e, 0)}) · ${perf.review?.indexName ?? 'WIBO-10'} ${pc(p.idx)}`, x: box.left + perf.xs[i] / sx, y: box.top };
}

let wired = false;
/** einmal beim Start (depot.js): Umschalter, Hinweise an den Markern und das Fadenkreuz */
export function initDepotViz(rerender) {
  if (wired) return;
  wired = true;
  perf.rerender = rerender;
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('[data-act="vzAlloc"]');
    if (a) { allocMode = a.dataset.mode === 'sector' ? 'sector' : 'class'; store.set('vzAlloc', allocMode); rerender(); return; }
    const rg = e.target.closest?.('[data-act="vzRange"]');
    if (rg) { perfRange = rg.dataset.r; store.set('vzPerfRange', perfRange); rerender(); return; }
    const m = e.target.closest?.('.vz-mk');
    if (m) { const r = m.getBoundingClientRect(); tip(m.dataset.tip, r.left + r.width / 2, r.top); return; }
    if (!e.target.closest?.('.vz-perf-svg')) tip('');
  });
  document.addEventListener('pointermove', (e) => {
    const svg = e.target.closest?.('.vz-perf-svg');
    if (!svg) { if (tipEl && !tipEl.hidden && tipEl.dataset.src === 'cross') { tip(''); document.querySelectorAll('.vz-cross').forEach((l) => l.setAttribute('visibility', 'hidden')); } return; }
    const m = e.target.closest('.vz-mk');
    if (m) { const r = m.getBoundingClientRect(); tip(m.dataset.tip, r.left + r.width / 2, r.top); tipEl.dataset.src = 'mk'; return; }
    if (e.pointerType === 'touch') return;
    const c = crossAt(svg, e.clientX);
    if (c) { tip(c.text, c.x, c.y); tipEl.dataset.src = 'cross'; }
  }, { passive: true });
  document.addEventListener('focusin', (e) => {
    const m = e.target.closest?.('.vz-mk');
    if (m) { const r = m.getBoundingClientRect(); tip(m.dataset.tip, r.left + r.width / 2, r.top); }
  });
  document.addEventListener('focusout', (e) => { if (e.target.closest?.('.vz-mk')) tip(''); });
  if (typeof ResizeObserver !== 'undefined') {
    // Breite geändert (Drehen, Fenster): neu zeichnen, damit Schrift und Marker nicht verzerren
    let last = 0;
    const ro = new ResizeObserver(() => { const w = Math.round(document.getElementById('vzPerf')?.clientWidth || 0); if (w && Math.abs(w - last) > 8) { last = w; if (Math.abs(w - perf.w) > 8 && S.view === 'depot') rerender(); } });
    const watch = () => { const f = document.getElementById('vzPerf'); if (f && !f._vzRo) { f._vzRo = true; ro.observe(f); } };
    new MutationObserver(watch).observe(document.getElementById('v-depot') ?? document.body, { childList: true, subtree: true });
  }
}
