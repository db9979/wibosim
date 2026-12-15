// Depot aufgewertet: Mini-Kurven (Sparklines) der letzten Handelstage je Position, Kacheln „Gewinner und Verlierer
// heute“ und der animiert zählende Depotwert im Kopf. depot.js zeichnet die Seite als Text (patch mit morph); die
// Funktionen hier liefern HTML, Daten für die Kurven kommen gebündelt über die Aktion „sparks“ (sparks.js).
import { S } from '../state.js';
import { request } from '../net.js';
import { esc, eur, pct, int } from '../util.js';
import { logo } from '../logos.js';

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const DAYS = 10;

// ================================================================ Sparklines
const sp = { key: '', closes: {}, loading: '', rerender: null };

/** Kurven für die gehaltenen Werte laden (einmal je Handelstag und Bestand) */
export function wantSparks(symbols, rerender) {
  sp.rerender = rerender;
  const syms = [...new Set(symbols)].sort();
  if (!syms.length) return;
  const key = `${S.market?.day ?? ''}|${syms.join(',')}`;
  if (key === sp.key || key === sp.loading) return;
  sp.loading = key;
  request('sparks', { symbols: syms, days: DAYS }, { feedback: false }).then((r) => {
    sp.closes = { ...sp.closes, ...(r?.sparks?.closes ?? {}) };
    sp.key = key;
    if (S.view === 'depot') sp.rerender?.();
  }).catch(() => { sp.key = key; }).finally(() => { if (sp.loading === key) sp.loading = ''; });
}

/**
 * Pfadpunkte einer Mini-Kurve (reine Rechnung): Werte auf w×h abgebildet, flache Reihen in der Mitte.
 * @param {number[]} vals @returns {string} „x,y x,y …“
 */
export function sparkPoints(vals, w, h, pad = 2) {
  const v = vals.filter((x) => Number.isFinite(x));
  if (v.length < 2) return '';
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo;
  return v.map((x, i) => `${((i / (v.length - 1)) * w).toFixed(1)},${(span < 1e-9 ? h / 2 : pad + (1 - (x - lo) / span) * (h - 2 * pad)).toFixed(1)}`).join(' ');
}

/** Mini-Kurve einer Position: Tagesschlüsse und aktueller Kurs; Farbe nach Entwicklung im gezeigten Zeitraum */
export function sparkSvg(sym, last, { w = 84, h = 26, short = false } = {}) {
  const c = sp.closes[sym];
  if (!c?.length) return `<span class="dp-sl dp-sl-empty" aria-hidden="true"></span>`;
  const vals = [...c];
  if (Number.isFinite(last) && last > 0 && Math.abs(last - vals.at(-1)) > 1e-9) vals.push(last);
  if (vals.length < 2) return `<span class="dp-sl dp-sl-empty" aria-hidden="true"></span>`;
  const ch = (vals.at(-1) / vals[0] - 1) * 100;
  const good = short ? ch <= 0 : ch >= 0;
  const pts = sparkPoints(vals, w, h);
  const [ex, ey] = pts.split(' ').at(-1).split(',');
  const lbl = `${sym}: Verlauf der letzten ${int(vals.length)} Kurse, ${pct(ch, 1)}`;
  return `<svg class="dp-sl ${good ? 'up' : 'down'}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(lbl)}" focusable="false"><path class="dp-sl-a" d="M0,${h} L${pts.split(' ').join(' L')} L${w},${h}Z"/><polyline points="${pts}"/><circle cx="${ex}" cy="${ey}" r="2.2"/></svg>`;
}

// ================================================================ Gewinner und Verlierer heute
/** Veränderung heute in Euro aus Wert und Tagesprozent (Short: umgekehrt) */
export function dayEur(x) {
  const d = Number(x.dayChange);
  const v = Number(x.value);
  if (!Number.isFinite(d) || !Number.isFinite(v) || d <= -100) return 0;
  return v - v / (1 + d / 100);
}

/** Bis zu drei Gewinner und drei Verlierer des Tages (nach Euro-Veränderung); reine Rechnung */
export function movers(positions, n = 3) {
  const list = (positions ?? []).filter((x) => Number.isFinite(x.dayChange) && Math.abs(x.dayChange) > 0.0001).map((x) => ({ x, e: dayEur(x) }));
  const up = list.filter((m) => m.e > 0.005).sort((a, b) => b.e - a.e).slice(0, n);
  const down = list.filter((m) => m.e < -0.005).sort((a, b) => a.e - b.e).slice(0, n);
  return { up, down };
}

export function moversHtml(p) {
  const pos = p.positions ?? [];
  if (!pos.length) return '';
  const { up, down } = movers(pos);
  const tile = (m) => `<li><button type="button" class="dp-mv-t ${m.e >= 0 ? 'up' : 'down'}" data-act="sym" data-sym="${esc(m.x.symbol)}" aria-label="${esc(`${m.x.symbol}: heute ${pct(m.x.dayChange)}, ${m.e >= 0 ? 'plus' : 'minus'} ${eur(Math.abs(m.e))}`)}">
    ${logo(m.x.symbol, { size: 24 })}<span class="dp-mv-s"><b>${esc(m.x.symbol)}</b><small class="num">${pct(m.x.dayChange)}</small></span><span class="dp-mv-e num">${m.e >= 0 ? '+' : '−'}${eur(Math.abs(m.e), 0)}</span><i class="dp-mv-bar" style="--w:${Math.min(100, Math.abs(m.x.dayChange) * 12).toFixed(0)}%" aria-hidden="true"></i></button></li>`;
  const col = (cls, title, list, none) => `<div class="dp-mv-c ${cls}"><h3 class="dp-mv-h">${title}</h3>${list.length ? `<ul>${list.map(tile).join('')}</ul>` : `<p class="muted small dp-mv-none">${none}</p>`}</div>`;
  return `<section class="dp-movers" aria-label="Gewinner und Verlierer heute">
    ${col('up', 'Gewinner heute', up, 'Heute noch keine Position im Plus.')}
    ${col('down', 'Verlierer heute', down, 'Heute noch keine Position im Minus.')}
  </section>`;
}

// ================================================================ Depotwert zählt animiert
let shown = null;   // zuletzt angezeigter Wert
let anim = 0;
/** Nach dem Zeichnen: Zahl im Kopf vom bisherigen zum neuen Wert gleiten lassen (bei „weniger Bewegung“ sofort) */
export function countEquity(el, value) {
  if (!el || !Number.isFinite(value)) return;
  const from = shown;
  shown = value;
  cancelAnimationFrame(anim);
  if (from === null || reduced() || Math.abs(value - from) < 0.005 || document.hidden) { el.textContent = eur(value); el.classList.remove('dp-eq-up', 'dp-eq-down'); return; }
  const t0 = performance.now(), dur = Math.min(900, 350 + Math.log10(1 + Math.abs(value - from)) * 120);
  el.classList.remove('dp-eq-up', 'dp-eq-down');
  void el.offsetWidth;
  el.classList.add(value > from ? 'dp-eq-up' : 'dp-eq-down');
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3;
    el.textContent = eur(from + (value - from) * e);
    if (k < 1 && el.isConnected) anim = requestAnimationFrame(step); else el.textContent = eur(value);
  };
  el.textContent = eur(from);
  anim = requestAnimationFrame(step);
}
/** anderes Depot gewählt: nicht von einem fremden Wert aus zählen */
export const resetCount = () => { shown = null; };
