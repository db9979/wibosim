// Zeichnungen im Kurschart (reine Regeln, ohne DOM – Server und Client nutzen dieselben): Trendlinie, waagerechte
// Linie, Rechteck/Zone und Fibonacci-Retracement. Ankerpunkte sind {t (Zeitpunkt in ms), p (Kurs)} – so bleibt eine
// Zeichnung beim Wechsel von Zeitraum und Kerzenlänge an derselben Stelle. Waagerechte Linien und Trendlinien können
// einen Linienalarm tragen (Kreuzen nach oben oder unten, einmalig), den der Server prüft (chartdrawings.js).

export const DRAW_KINDS = ['trend', 'hline', 'rect', 'fib'];
export const DRAW_LABEL = { trend: 'Trendlinie', hline: 'Waagerechte Linie', rect: 'Zone', fib: 'Fibonacci' };
export const MAX_DRAW_PER_SYMBOL = 30;
export const MAX_DRAW_SYMBOLS = 40;
export const MAX_LINE_ALERTS = 10;
export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
/** Farben (Index -> CSS-Variable des Charts) */
export const DRAW_COLORS = ['accent', 'gold', 'up', 'down', 'bb'];

const ID_RE = /^[a-z0-9]{4,12}$/;
const okP = (p) => Number.isFinite(p) && p > 0 && p < 1e9;
const okT = (t) => Number.isFinite(t) && t > 0 && t < 1e14;
const pt = (x) => (x && okT(Number(x.t)) && okP(Number(x.p)) ? { t: Math.round(Number(x.t)), p: Math.round(Number(x.p) * 1e6) / 1e6 } : null);

/**
 * Raster, auf dem eine Trendlinie gezeichnet wurde (x): 'c' = Minutenkerzen (1T, 1W aus Minutenkerzen), 'd' = Tageskerzen
 * und daraus gebündelte (1W bis Max). Der Chart zeichnet die Linie gerade über die Kerzenpositionen – Nächte und
 * Wochenenden ohne Kerzen zählen nicht mit; der Linienalarm rechnet auf demselben Raster (linePriceAt mit Kerzen).
 */
export const GRIDS = ['c', 'd'];

/** Kann diese Art einen Linienalarm tragen? */
export const alertable = (k) => k === 'hline' || k === 'trend';

/**
 * Eine Zeichnung prüfen und bereinigen (vom Client gesendet oder aus der Datenbank). Liefert null, wenn unbrauchbar.
 * Ein Alarm {dir: 'up'|'down', st: 'armed'|'fired', at?, px?} bleibt nur an Linien; st kommt hier unverändert durch –
 * welcher Zustand gilt, entscheidet der Server beim Speichern (mergeDrawings).
 */
export function cleanDrawing(d) {
  if (!d || typeof d !== 'object' || !DRAW_KINDS.includes(d.k) || !ID_RE.test(String(d.id ?? ''))) return null;
  const a = pt(d.a);
  if (!a) return null;
  const out = { id: String(d.id), k: d.k, a };
  if (d.k !== 'hline') {
    const b = pt(d.b);
    if (!b) return null;
    if (d.k === 'trend' && b.t === a.t) return null;   // senkrecht: keine Trendlinie
    out.b = b;
  }
  const c = Math.round(Number(d.c));
  if (c > 0 && c < DRAW_COLORS.length) out.c = c;
  if (d.k === 'trend' && GRIDS.includes(d.x)) out.x = d.x;
  if (alertable(d.k) && d.al && (d.al.dir === 'up' || d.al.dir === 'down')) {
    out.al = { dir: d.al.dir, st: d.al.st === 'fired' ? 'fired' : 'armed' };
    if (okT(Number(d.al.at))) out.al.at = Number(d.al.at);
    if (okP(Number(d.al.px))) out.al.px = Number(d.al.px);
    if (d.al.arm === true) out.al.arm = true;
  }
  return out;
}

/** Liste bereinigen: gültige Zeichnungen, jede Kennung einmal, höchstens MAX_DRAW_PER_SYMBOL */
export function cleanDrawings(list) {
  const out = [], seen = new Set();
  for (const d of Array.isArray(list) ? list : []) {
    const c = cleanDrawing(d);
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
    if (out.length >= MAX_DRAW_PER_SYMBOL) break;
  }
  return out;
}

/** Gleiche Lage (Anker) zweier Zeichnungen? */
export const sameGeom = (x, y) => !!x && !!y && x.k === y.k && x.a.t === y.a.t && x.a.p === y.a.p && (x.b?.t ?? 0) === (y.b?.t ?? 0) && (x.b?.p ?? 0) === (y.b?.p ?? 0) && (x.x ?? '') === (y.x ?? '');

/**
 * Neue Liste des Clients mit dem gespeicherten Stand zusammenführen. Der Alarmzustand gehört dem Server: Ein ausgelöster
 * Alarm bleibt ausgelöst, solange Lage und Richtung gleich sind und der Client nicht ausdrücklich neu scharf stellt (arm).
 * Neue oder verschobene Linien mit Alarm sind scharf.
 */
export function mergeDrawings(prev, next) {
  const old = new Map((prev ?? []).map((d) => [d.id, d]));
  return next.map((d) => {
    if (!d.al) return d;
    const o = old.get(d.id);
    const keep = o?.al && o.al.dir === d.al.dir && sameGeom(o, d) && !d.al.arm;
    const al = keep ? { ...o.al } : { dir: d.al.dir, st: 'armed' };
    return { ...d, al };
  });
}

/** Zahl der scharfen Linienalarme in einer Liste */
export const armedCount = (list) => (list ?? []).filter((d) => d.al?.st === 'armed').length;

/**
 * Kurs der Linie zum Zeitpunkt t: waagerecht konstant, Trendlinie gerade durch beide Anker (nach rechts verlängert).
 * Mit bars (Kerzen des Rasters, auf dem die Linie gezeichnet ist, aufsteigend, {t|ts}) wie im Chart über die
 * Kerzenpositionen (xOfTime): Zeiten ohne Kerzen (Nacht, Wochenende) lassen die Linie nicht weiterlaufen. Ohne
 * (genug) Kerzen zeitlinear.
 */
export function linePriceAt(d, t, bars = null) {
  if (d?.k === 'hline') return d.a.p;
  if (d?.k !== 'trend' || !d.b || d.b.t === d.a.t) return NaN;
  if (bars?.length >= 2) {
    const xa = xOfTime(bars, d.a.t), xb = xOfTime(bars, d.b.t), xt = xOfTime(bars, t);
    if ([xa, xb, xt].every(Number.isFinite) && Math.abs(xb - xa) > 1e-9) return d.a.p + ((d.b.p - d.a.p) * (xt - xa)) / (xb - xa);
  }
  return d.a.p + ((d.b.p - d.a.p) * (t - d.a.t)) / (d.b.t - d.a.t);
}

/** Raster einer Trendlinie aus den Kerzen des Charts: Minutenkerzen tragen t, Tageskerzen nur ts/day */
export const gridOf = (bars) => (bars?.[0]?.t != null ? 'c' : 'd');

/** Hat der Kurs die Linie in Alarmrichtung gekreuzt? prev/px = Kurs vorher/jetzt, level = Linienkurs */
export function crossed(dir, prev, px, level) {
  if (![prev, px, level].every(Number.isFinite)) return false;
  return dir === 'up' ? prev < level && px >= level : dir === 'down' ? prev > level && px <= level : false;
}

/** Fibonacci-Stufen von a (Start der Bewegung) nach b (Ende): 0 % am Ende, 100 % am Start */
export function fibLevels(d) {
  if (!d?.a || !d?.b) return [];
  return FIB_LEVELS.map((r) => ({ r, p: d.b.p - (d.b.p - d.a.p) * r }));
}

// ---------------------------------------------------------------- Zeit und Balkenposition
export const barTime = (b) => b?.t ?? b?.ts;
const barT = barTime;

/** Mittlerer Abstand der letzten Balken (ms), für Positionen rechts vom letzten Balken */
function stepMs(bars) {
  const n = bars.length;
  if (n < 2) return 60_000;
  const k = Math.min(n - 1, 10);
  return Math.max(1, (barT(bars[n - 1]) - barT(bars[n - 1 - k])) / k);
}

/** Gebrochene Balkenposition (Mitte von Balken i = i + 0,5) zum Zeitpunkt t; außerhalb der Daten fortgesetzt */
export function xOfTime(bars, t) {
  const n = bars?.length ?? 0;
  if (!n || !Number.isFinite(t)) return NaN;
  const t0 = barT(bars[0]), tn = barT(bars[n - 1]);
  const st = stepMs(bars);
  if (t <= t0) return 0.5 + (t - t0) / st;
  if (t >= tn) return n - 0.5 + (t - tn) / st;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (barT(bars[m]) <= t) lo = m; else hi = m; }
  const a = barT(bars[lo]), b = barT(bars[hi]);
  return lo + 0.5 + (b > a ? (t - a) / (b - a) : 0);
}

/** Zeitpunkt zur gebrochenen Balkenposition x (Gegenstück zu xOfTime) */
export function timeOfX(bars, x) {
  const n = bars?.length ?? 0;
  if (!n || !Number.isFinite(x)) return NaN;
  const st = stepMs(bars);
  const f = x - 0.5;
  if (f <= 0) return barT(bars[0]) + f * st;
  if (f >= n - 1) return barT(bars[n - 1]) + (f - (n - 1)) * st;
  const i = Math.floor(f);
  return barT(bars[i]) + (f - i) * (barT(bars[i + 1]) - barT(bars[i]));
}

// ---------------------------------------------------------------- Treffer (Bildschirmkoordinaten)
/** Abstand eines Punkts zur Strecke (bzw. zum Strahl ab a über b hinaus, ray) */
export function distToSeg(px, py, x1, y1, x2, y2, ray = false) {
  const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy;
  let u = L ? ((px - x1) * dx + (py - y1) * dy) / L : 0;
  u = ray ? Math.max(0, u) : Math.max(0, Math.min(1, u));
  return Math.hypot(px - (x1 + u * dx), py - (y1 + u * dy));
}

/**
 * Welcher Teil einer Zeichnung liegt unter dem Punkt? S = {X(t) -> px, Y(p) -> px, w (Breite der Zeichenfläche)}.
 * Liefert 'a' | 'b' (Anker), 'body' (ganze Zeichnung) oder null.
 */
export function hitDrawing(d, x, y, S, tol = 8) {
  const ax = S.X(d.a.t), ay = S.Y(d.a.p);
  const near = (qx, qy) => Math.hypot(x - qx, y - qy) <= tol + 3;
  if (d.k === 'hline') return Math.abs(y - ay) <= tol && x >= 0 && x <= S.w ? 'body' : null;
  const bx = S.X(d.b.t), by = S.Y(d.b.p);
  if (near(ax, ay)) return 'a';
  if (near(bx, by)) return 'b';
  if (d.k === 'trend') return distToSeg(x, y, ax, ay, bx, by, true) <= tol ? 'body' : null;
  if (d.k === 'rect') {
    const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), y0 = Math.min(ay, by), y1 = Math.max(ay, by);
    return x >= x0 - tol && x <= x1 + tol && y >= y0 - tol && y <= y1 + tol ? 'body' : null;
  }
  if (d.k === 'fib') {
    const x0 = Math.min(ax, bx), x1 = Math.max(S.w, ax, bx);
    if (x < x0 - tol || x > x1) return null;
    return fibLevels(d).some((l) => Math.abs(y - S.Y(l.p)) <= tol) ? 'body' : null;
  }
  return null;
}

/** Zeichnung verschieben (dt in ms, dp in €) bzw. einen Anker setzen */
export function moveDrawing(d, part, dt, dp, to = null) {
  const sh = (q) => ({ t: Math.round(q.t + dt), p: Math.max(0.0001, q.p + dp) });
  if (part === 'a' && to) return { ...d, a: to };
  if (part === 'b' && to) return { ...d, b: to };
  return { ...d, a: sh(d.a), ...(d.b ? { b: sh(d.b) } : {}) };
}

/** Neue Kennung für eine Zeichnung */
export const drawId = () => Math.random().toString(36).slice(2, 10).padEnd(6, '0');
