// Seite „Heute“ des E-Ink-Infomonitors (eink/pages.js zeichnet Rahmen, Band und Fußzeile): wie das Widget „Heute
// kompakt“ der App (steckbrief.js todayWidget) – die nächsten drei Termine der eigenen Werte (Depot und Watchlist:
// Quartalszahlen, Hauptversammlung, Produkttermin, Investorentag, Dividende) groß oben, darunter die jüngsten
// Firmenereignisse dieser Werte (Watchlist-Alarme des Tages, Mitteilungen der Firmen).
//
// Grundsätze wie in pages.js: nur Spieldaten; das Modell enthält alles, was auf dem Bild steht, und bleibt bei
// unveränderten Daten gleich (Hash = ETag) – keine Countdowns, Termine tragen Tag bzw. feste Uhrzeit. Zuschaltbar.
import { fit, wrap, textWidth } from './fontmetrics.js';
import { todayWidget } from '../steckbrief.js';
import { tzParts } from '../calendar.js';
import { K, D, L, WH, PX, RX, CW, wd, T, R, Ln, headPair, lh } from './pages.js';
import { minFont } from './textstyle.js';
import { outlineBadge } from './livepages.js';

export const WIDGET_PAGE = 'heute';
export const WIDGET_HEAD = 'Heute';
const EV_MAX = 8;
const dateTxt = (ts, tz) => { const q = tzParts(ts, tz); return `${wd(ts, tz)} ${q.d}.${q.m}.`; };

/** Modell: Termine (when/label/name/mark) und Ereignisse (tag/name/title/mark) – Texte schon gekürzt */
export function widgetModel(g, p, now) {
  const tz = g.cfg.timezone;
  let w;
  try { w = todayWidget(g, p, { dates: 3, events: EV_MAX }); } catch { w = { dates: [], events: [], held: 0, watch: 0 }; }
  const turbo = !!g.clock?.turbo;
  const dayWord = (d) => (d.dayIn === 0 ? 'Heute' : d.dayIn === 1 ? 'Morgen' : null);
  const dates = w.dates.map((d) => {
    const word = Number.isFinite(d.dayIn) ? dayWord(d) : null;
    const big = turbo ? (word ?? `Tag ${d.day ?? '?'}`) : (word ?? wd(d.ts, tz));
    const small = turbo || word ? '' : dateTxt(d.ts, tz).replace(/^\S+ /, '');
    return { big, small, label: d.label, name: String(d.name ?? d.symbol).slice(0, 60), sym: d.symbol, mark: d.mark };
  });
  const events = w.events.map((e) => ({ tag: e.tag, sym: e.symbol, title: String(e.title ?? '').slice(0, 140), mark: e.mark }));
  return { day: turbo ? `Tag ${g.day}` : dateTxt(now, tz), held: w.held, watch: w.watch, dates, events };
}

export const widgetRight = (d) => d.day;

/** Inhalt; B = untere Kante des freien Bereichs */
export function widgetBody(d, B) {
  const o = [];
  let y = 80;
  headPair(o, y, 'Nächste Termine', `${d.held} Depot · ${d.watch} Watchlist`);
  y += 10;
  if (!d.dates.length) {
    o.push(R(PX + 1, y + 1, CW - 2, 74, { stroke: D, sw: 2, r: 12 }));
    const ls = wrap(d.held + d.watch ? 'Keine Termine zu deinen Werten in Sicht.' : 'Noch keine Werte im Depot oder auf der Watchlist.', 18, CW - 36, 2);
    ls.forEach((l, i) => o.push(T(PX + 18, y + 32 + i * lh(18, 24), l, { size: 18, c: D })));
    y += 86;
  }
  const rowH = 72;
  for (const it of d.dates) {
    // Datumskachel links (schwarz), daneben Termin und Firma, rechts die Marke
    o.push(R(PX, y + 6, 104, rowH - 12, { fill: K, r: 10 }));
    o.push(T(PX + 52, y + (it.small ? 36 : 44), fit(it.big, 24, 94, { weight: 700 }), { size: 24, w: 700, c: WH, a: 'middle' }));
    if (it.small) o.push(T(PX + 52, y + 56, it.small, { size: 15, w: 600, c: L, a: 'middle' }));
    const x = PX + 120;
    const ob = outlineBadge(RX, y + 8, it.mark);
    const mw = ob.w;
    o.push(ob.svg);
    o.push(T(x, y + 32, fit(it.label, 22, RX - x - mw - 10, { weight: 700 }), { size: 22, w: 700 }));
    o.push(T(x, y + 60, fit(minFont() >= 20 ? it.sym : `${it.name} · ${it.sym}`, 17, RX - x), { size: 17, c: D }));
    y += rowH;
  }
  y += 18;
  o.push(Ln(PX, y - 6, RX, y - 6, K, 2));
  y += 18;
  o.push(T(PX, y, 'WATCHLIST & DEPOT', { size: 14, w: 700, c: D, ls: 1.2 }));
  y += 8;
  if (!d.events.length) { o.push(T(PX, y + 28, 'Keine neuen Ereignisse zu deinen Werten.', { size: 18, c: D })); return o.join(''); }
  let shown = 0;
  for (const e of d.events) {
    const head = `${e.tag.toUpperCase()} · ${e.sym}`;
    const lines = wrap(e.title, 18, CW, 2, { weight: 600 });
    const h = 26 + lines.length * lh(18, 23) + 8;
    if (y + h > B - (d.events.length - shown > 1 ? 24 : 0)) break;
    o.push(Ln(PX, y, RX, y, shown ? L : D, 1));
    o.push(T(PX, y + 22, head, { size: 13, w: 700, c: D, ls: 1 }));
    lines.forEach((l, i) => o.push(T(PX, y + 46 + i * lh(18, 23), l, { size: 18, w: 600 })));
    y += h;
    shown++;
  }
  const rest = d.events.length - shown;
  if (rest > 0 && y + 22 <= B) o.push(T(PX, y + 18, `+${rest} weitere (im Spiel: Heute kompakt)`, { size: 15, c: D }));
  return o.join('');
}
