// Rechenkern des interaktiven Kurscharts (ohne DOM, daher auch im Node-Test nutzbar):
// sichtbarer Ausschnitt als Bereich in Balken-Indizes, Zoom um einen Ankerpunkt, Verschieben mit Grenzen,
// Mitlaufen bei neuen Balken, Zusammenfassen dichter Balken, Preisbereich und Indikatoren (gleitende Durchschnitte, Bollinger-Bänder).

/** Mindestanzahl sichtbarer Balken beim Hineinzoomen */
export const MIN_BARS = 5;

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

/**
 * Ausschnitt in die Grenzen der Daten legen. Balken i belegt [i, i+1]; der Ausschnitt {a, b} zeigt a … b.
 * Spanne mindestens MIN_BARS (bzw. alle, wenn es weniger gibt), höchstens alle Balken; nie über die Daten hinaus.
 */
export function clampView(v, n, minBars = MIN_BARS) {
  const N = Math.max(1, n);
  const span = clamp(Number.isFinite(v?.b - v?.a) ? v.b - v.a : N, Math.min(minBars, N), N);
  const a = clamp(Number.isFinite(v?.a) ? v.a : 0, 0, N - span);
  return { a, b: a + span };
}

/** Gesamter Datenbereich */
export const fullView = (n) => ({ a: 0, b: Math.max(1, n) });

/** Zeigt der Ausschnitt alle Balken? */
export const isFull = (v, n) => v.a <= 1e-6 && v.b >= Math.max(1, n) - 1e-6;

/** Liegt der rechte Rand (neueste Balken) im Bild? */
export const atRightEdge = (v, n) => v.b >= Math.max(1, n) - 0.5;

/** Standardansicht: alles (fit) oder die letzten Balken mit lesbarer Breite (perBar Pixel je Balken) */
export function defaultView(n, plotW, { fit = true, perBar = 7 } = {}) {
  if (fit || n <= 0) return fullView(n);
  const k = Math.max(10, Math.floor(plotW / perBar));
  return clampView({ a: n - k, b: n }, n);
}

/**
 * Zoomen um einen Anker: factor < 1 vergrößert (weniger Balken), > 1 verkleinert.
 * frac = Lage des Ankers im Zeichenbereich (0 = links, 1 = rechts); der Balken unter dem Anker bleibt dort.
 */
export function zoomAt(v, factor, frac, n, minBars = MIN_BARS) {
  const span = v.b - v.a;
  const N = Math.max(1, n);
  const next = clamp(span * factor, Math.min(minBars, N), N);
  const f = clamp(Number.isFinite(frac) ? frac : 1, 0, 1);
  const anchor = v.a + f * span;
  return clampView({ a: anchor - f * next, b: anchor - f * next + next }, n, minBars);
}

/** Verschieben um d Balken (positiv = in Richtung neuerer Daten) */
export const panBy = (v, d, n, minBars = MIN_BARS) => clampView({ a: v.a + d, b: v.b + d }, n, minBars);

/** Zwei-Finger-Zoom: Ausschnitt so, dass der Index unter der Startmitte (m0) unter der aktuellen Mitte (m1) liegt */
export function pinchView(v0, d0, d1, m0, m1, plotW, n, minBars = MIN_BARS) {
  const span0 = v0.b - v0.a;
  const N = Math.max(1, n);
  const span = clamp(span0 * (d0 / Math.max(1, d1)), Math.min(minBars, N), N);
  const idx = v0.a + (m0 / plotW) * span0;
  const a = idx - (m1 / plotW) * span;
  return clampView({ a, b: a + span }, n, minBars);
}

/** Sichtbare Balken-Indizes [from, to) */
export function visibleRange(v, n) {
  const from = clamp(Math.floor(v.a), 0, Math.max(0, n));
  const to = clamp(Math.ceil(v.b), from, Math.max(0, n));
  return { from, to };
}

/** Balken-Index an Pixel x (0 … plotW) */
export const indexAt = (v, x, plotW, n) => clamp(Math.floor(v.a + (x / plotW) * (v.b - v.a)), 0, Math.max(0, n - 1));

/** Mitte von Balken i in Pixeln */
export const xOf = (v, i, plotW) => ((i + 0.5 - v.a) / (v.b - v.a)) * plotW;

/**
 * Ausschnitt nach Datenänderung fortschreiben: oldN → newN Balken, removed vorn entfernte (z. B. Kappung auf 500).
 * War alles zu sehen, bleibt alles zu sehen; war der rechte Rand im Bild, läuft der Ausschnitt mit; sonst bleibt er auf denselben Balken.
 */
export function followData(v, oldN, newN, removed = 0, minBars = MIN_BARS) {
  if (isFull(v, oldN)) return fullView(newN);
  const span = v.b - v.a;
  if (atRightEdge(v, oldN)) return clampView({ a: newN - span, b: newN }, newN, minBars);
  return clampView({ a: v.a - removed, b: v.b - removed }, newN, minBars);
}

/** Schlüssel eines Balkens (Zeitpunkt bzw. Handelstag) zum Wiedererkennen nach einer Aktualisierung */
export const barKey = (b) => b?.t ?? b?.ts ?? b?.day ?? null;

/** Schlüssel der ersten Balken merken (zum Erkennen, wie viele vorn weggefallen sind) */
export const headKeys = (bars, n = 64) => bars.slice(0, n).map(barKey);

/**
 * Wie viele Balken sind vorn weggefallen? oldHead = headKeys() der alten Balken.
 * Liefert die Anzahl (0 = gleicher Anfang) oder -1, wenn der neue erste Balken unbekannt ist (andere Daten).
 */
export function droppedFront(oldHead, bars) {
  if (!oldHead?.length || !bars.length) return -1;
  return oldHead.indexOf(barKey(bars[0]));
}

/**
 * Dichte Balken zusammenfassen: je k Balken ein Balken (Eröffnung des ersten, Schluss des letzten, Hoch/Tief/Volumen gesamt).
 * Gruppen beginnen bei Vielfachen von k, damit sich die Gruppen beim Verschieben nicht verändern.
 */
export function aggregate(bars, from, to, k) {
  if (k <= 1) {
    const out = [];
    for (let i = from; i < to; i++) out.push({ ...bars[i], i, k: 1 });
    return out;
  }
  const out = [];
  for (let s = Math.floor(from / k) * k; s < to; s += k) {
    const e = Math.min(bars.length, s + k);
    if (e <= 0) continue;
    const s0 = Math.max(0, s);
    let h = -Infinity, l = Infinity, v = 0;
    for (let i = s0; i < e; i++) { const b = bars[i]; if (b.h > h) h = b.h; if (b.l < l) l = b.l; v += b.v ?? 0; }
    out.push({ o: bars[s0].o, h, l, c: bars[e - 1].c, v, i: s0, k: e - s0 });
  }
  return out;
}

/** Bündelgröße, damit ein Balken mindestens minPx breit ist */
export const bucketSize = (slot, minPx = 2) => (slot >= minPx ? 1 : Math.ceil(minPx / Math.max(1e-6, slot)));

/**
 * Preisbereich der sichtbaren Balken (line: nur Schlusskurse) plus Zusatzwerte, die in der Nähe liegen
 * (near: innerhalb 60 % der Spanne; weit entfernte Werte drücken die Kerzen sonst platt). Mit Rand oben/unten.
 */
export function priceRange(bars, from, to, { line = false, extras = [], near = [], pad = 0.06 } = {}) {
  let lo = Infinity, hi = -Infinity, vmax = 0;
  for (let i = from; i < to; i++) {
    const b = bars[i];
    const l = line ? b.c : b.l, h = line ? b.c : b.h;
    if (l < lo) lo = l;
    if (h > hi) hi = h;
    if ((b.v ?? 0) > vmax) vmax = b.v;
  }
  for (const x of extras) if (Number.isFinite(x)) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
  if (!Number.isFinite(lo)) return null;
  const sp = Math.max(hi - lo, Math.abs(hi) * 0.01);
  for (const x of near) if (Number.isFinite(x) && x > lo - sp * 0.6 && x < hi + sp * 0.6) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
  if (hi - lo < Math.abs(hi) * 0.002 || hi === lo) { const m = Math.abs(hi) * 0.002 || 0.01; hi += m; lo -= m; }
  const p = (hi - lo) * pad;
  return { lo: lo - p, hi: hi + p, vmax: Math.max(1, vmax) };
}

/** Preisbereich um die Mitte strecken (k > 1 = mehr Spanne, flachere Kerzen) */
export function scaleRange(r, k) {
  if (!r || !(k > 0) || k === 1) return r;
  const m = (r.hi + r.lo) / 2, h = ((r.hi - r.lo) / 2) * k;
  return { ...r, lo: m - h, hi: m + h };
}

/** „schöne“ Achsenschritte (1, 2, 5 × 10^n) */
export function niceStep(range, n) {
  const raw = range / Math.max(1, n);
  if (!(raw > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
}

/** Nachkommastellen passend zum Achsenschritt */
export const stepDecimals = (step) => (step < 0.01 ? 3 : step < 1 ? 2 : step < 10 ? 1 : 0);

/** Indizes für Zeitbeschriftungen: Vielfache von every im sichtbaren Bereich (stabil beim Verschieben) */
export function timeTicks(from, to, every) {
  const out = [];
  const e = Math.max(1, Math.round(every));
  for (let i = Math.ceil(from / e) * e; i < to; i += e) out.push(i);
  return out;
}

/** Abstand der Zeitbeschriftungen: 1, 2, 5, 10, 15, 30, 60 … Balken, mindestens minPx Pixel */
export function tickEvery(slot, minPx) {
  const need = minPx / Math.max(1e-6, slot);
  for (const s of [1, 2, 5, 10, 15, 20, 30, 60, 120, 240, 500, 1000, 2000, 5000]) if (s >= need) return s;
  return Math.ceil(need / 5000) * 5000;
}

// ---------------------------------------------------------------- Indikatoren (fortschreibbar)
/**
 * Gleitender Durchschnitt der Schlusskurse ab Index start neu berechnen (davor bleibt out unverändert).
 * Indizes < p-1 bleiben NaN. Liefert out (Länge = Anzahl Balken).
 */
export function smaInto(bars, p, out = [], start = 0) {
  out.length = bars.length;
  const s0 = Math.max(0, Math.min(start, bars.length));
  // Summe des Fensters vor s0 aufbauen
  let sum = 0;
  for (let i = Math.max(0, s0 - p); i < s0; i++) sum += bars[i].c;   // inkl. bars[s0-p], der in der Schleife wieder abgezogen wird
  for (let i = s0; i < bars.length; i++) {
    sum += bars[i].c;
    if (i - p >= 0) sum -= bars[i - p].c;
    out[i] = i >= p - 1 ? sum / p : NaN;
  }
  return out;
}

/** Bollinger-Bänder (Periode p, k Standardabweichungen) ab Index start: {mid, up, lo} */
export function bollingerInto(bars, p, k, out = { mid: [], up: [], lo: [] }, start = 0) {
  smaInto(bars, p, out.mid, start);
  out.up.length = out.lo.length = bars.length;
  for (let i = Math.max(0, start); i < bars.length; i++) {
    if (i < p - 1) { out.up[i] = out.lo[i] = NaN; continue; }
    const m = out.mid[i];
    let q = 0;
    for (let j = i - p + 1; j <= i; j++) { const d = bars[j].c - m; q += d * d; }
    const sd = Math.sqrt(q / p);
    out.up[i] = m + k * sd;
    out.lo[i] = m - k * sd;
  }
  return out;
}

// ---------------------------------------------------------------- Gleitende Durchschnitte und Bollinger mit Vorlauf
/** Perioden der Indikatoren in der Kursfläche (Mindestzahl Kerzen für den ersten Wert) */
export const IND_NEED = { ma20: 20, ma50: 50, bb: 20 };
const IND_NAME = { ma20: 'MA20', ma50: 'MA50', bb: 'Bollinger' };

/** Leerer Rechenstand für indicatorsInto */
export const indState = () => ({ wkey: '', ma20: { full: [], a: [], from: 0 }, ma50: { full: [], a: [], from: 0 }, bb: { full: { mid: [], up: [], lo: [] }, a: { mid: [], up: [], lo: [] }, from: 0 } });

/** Schlüssel des Vorlaufs (andere Vorlaufkerzen: alles neu rechnen) */
export const warmKey = (w) => (w?.length ? `${w.length}|${w[0].t ?? w[0].ts}|${w[w.length - 1].t ?? w[w.length - 1].ts}|${w[w.length - 1].c}` : '');

/**
 * MA 20, MA 50 und Bollinger (20, 2) über Vorlauf plus gezeigte Kerzen fortschreiben – wie die Unterfenster (chartosc.js):
 * die Linien beginnen so am linken Rand des Zeitraums statt erst nach 20 bzw. 50 Kerzen. I.x.a ist so lang wie bars
 * (gezeigter Teil); gerechnet wird je Indikator nur ab I.x.from (neue Kerzen), bei anderem Vorlauf alles neu.
 * @param {object} I Rechenstand (indState) @param {object[]} bars @param {object[]} warm @param {{ma20?, ma50?, bb?}} on
 */
export function indicatorsInto(I, bars, warm, on) {
  const pre = Array.isArray(warm) ? warm.filter((b) => Number.isFinite(b?.c)) : [];
  const wk = warmKey(pre);
  if (wk !== I.wkey) { I.wkey = wk; I.ma20.from = I.ma50.from = I.bb.from = 0; }
  const W = pre.length, n = bars.length;
  I.have = W + n;   // für den Hinweis bei zu wenig Kerzen (indNote)
  let all = null;
  const get = () => (all ??= W ? [...pre, ...bars] : bars);
  for (const [k, p] of [['ma20', 20], ['ma50', 50]]) {
    if (!on?.[k] || I[k].from >= n) continue;
    smaInto(get(), p, I[k].full, W + I[k].from);
    I[k].a = W ? I[k].full.slice(W) : I[k].full;
    I[k].from = n;
  }
  if (on?.bb && I.bb.from < n) {
    const F = bollingerInto(get(), 20, 2, I.bb.full, W + I.bb.from);
    I.bb.a = W ? { mid: F.mid.slice(W), up: F.up.slice(W), lo: F.lo.slice(W) } : F;
    I.bb.from = n;
  }
  return I;
}

/**
 * Hinweis, wenn auch mit Vorlauf zu wenig Kerzen für einen eingeschalteten Indikator da sind (wie bei den Unterfenstern):
 * „zu wenig Kerzen für MA50 (32 da, 50 nötig)“, sonst ''. have = Vorlauf plus gezeigte Kerzen.
 */
export function indNote(on, have) {
  const miss = Object.keys(IND_NEED).filter((k) => on?.[k] && have < IND_NEED[k]);
  if (!miss.length) return '';
  const groups = [...new Set(miss.map((k) => IND_NEED[k]))].sort((a, b) => a - b).map((need) => ({ need, names: miss.filter((k) => IND_NEED[k] === need).map((k) => IND_NAME[k]) }));
  return `zu wenig Kerzen für ${groups.map((g, i) => `${g.names.join(' und ')} (${i ? '' : `${have} da, `}${g.need} nötig)`).join(', ')}`;
}

/** Ab welchem Index müssen Indikatoren neu gerechnet werden? (gleiche Daten: nur der letzte alte Balken und neue) */
export const recalcFrom = (sameData, oldN, removed) => (sameData && removed === 0 ? Math.max(0, oldN - 1) : 0);

// ---------------------------------------------------------------- Auflösung beim Zoomen (Kerzenlänge)
/** Mindestanzahl sichtbarer Kerzen im Tageschart (1T); tiefer zoomen wechselt in die nächstfeinere Auflösung */
export const RES_MIN = 20;
/** Zurück zur gröberen Auflösung erst ab RES_MIN × RES_UP Kerzen in der gröberen (Abstand gegen Hin- und Herspringen) */
export const RES_UP = 1.3;

/**
 * Kerzen der Länge ms aus feineren Kerzen bilden (Gruppen nach Zeit: Beginn = Vielfaches von ms).
 * Eröffnung der ersten, Schluss der letzten, Hoch/Tief/Volumen gesamt. bars aufsteigend nach t.
 */
export function bucketBars(bars, ms) {
  const out = [];
  let cur = null;
  for (const b of bars ?? []) {
    const t = Math.floor(b.t / ms) * ms;
    if (cur && cur.t === t) { if (b.h > cur.h) cur.h = b.h; if (b.l < cur.l) cur.l = b.l; cur.c = b.c; cur.v += b.v ?? 0; if (b.m > 0) cur.m = b.m; }
    else { cur = { t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v ?? 0 }; if (b.m > 0) cur.m = b.m; out.push(cur); }   // m: Mitte des Market Makers (außerbörslich)
  }
  return out;
}

/** Zeitpunkt an der (gebrochenen) Balkenposition x; Balken i deckt [t_i, t_i + ms) ab */
export function timeAtIndex(bars, x, ms) {
  const n = bars.length;
  if (!n) return NaN;
  const i = clamp(Math.floor(x), 0, n - 1);
  return bars[i].t + (x - i) * ms;
}

/** Balkenposition zum Zeitpunkt t (Gegenstück zu timeAtIndex); Zeiten in Lücken fallen auf den Beginn des nächsten Balkens */
export function indexAtTime(bars, t, ms) {
  const n = bars.length;
  if (!n || !Number.isFinite(t)) return 0;
  if (t <= bars[0].t) return 0;
  let lo = 0, hi = n - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m].t <= t) lo = m; else hi = m - 1; }
  return lo + Math.min(1, (t - bars[lo].t) / ms);
}

/**
 * Ausschnitt bei einem Wechsel der Auflösung übertragen: gleicher Zeitbereich in den neuen Balken. War der rechte
 * (linke) Rand im Bild, bleibt er es; win = 'full' zeigt alles.
 */
export function remapView(v, from, to, win = null) {
  const n = to.bars.length;
  if (win === 'full' || !from.bars.length || !n) return fullView(n);
  const w = win ?? { a: timeAtIndex(from.bars, v.a, from.ms), b: timeAtIndex(from.bars, v.b, from.ms) };
  let a = indexAtTime(to.bars, w.a, to.ms), b = indexAtTime(to.bars, w.b, to.ms);
  if (!win && atRightEdge(v, from.bars.length)) { const span = b - a; b = n; a = Math.max(0, n - span); }
  if (!win && v.a <= 1e-6) a = 0;
  if (b - a < 1e-6) b = a + 1;
  return { a, b };
}

/** Höchstens so viele Kerzen im Sichtfenster, bevor der Tageschart zu gröberen Kerzen bündelt (2, dann 5 Kerzenlängen) */
export const BUNDLE_MAX = 120;
/** Bündelstufen über der Kerzenlänge base (ms), von grob nach fein: 5- und 2-fach (Minutenkerzen → 5 und 2 Minuten) */
export const bundleLevels = (base) => [base * 5, base * 2];

/**
 * Bündelstufe für einen Zeitraum von bars Kerzen der Länge base: die feinste Stufe (base, 2 × base, 5 × base), in der
 * höchstens max Kerzen zu sehen sind (sonst die gröbste).
 */
export function bundleFor(bars, base, max = BUNDLE_MAX) {
  for (const ms of [base, ...bundleLevels(base).reverse()]) if ((bars * base) / ms <= max) return ms;
  return base * 5;
}

/**
 * Passende Auflösung für den Ausschnitt: levels von grob nach fein (ms), cur = aktuelle, span = sichtbare Balken.
 * Am Zoom-Anschlag (span ≤ min) geht es eine Stufe feiner – wenn ok(ms) sie erlaubt (Daten vorhanden) –,
 * ab min × RES_UP Balken in der gröberen Stufe wieder eine Stufe gröber. Zeigt der Ausschnitt schon alles (full),
 * reicht mehr als min Balken in der gröberen Stufe – sonst bliebe man früh am Tag in der feinen Stufe hängen.
 * Bündeln (opt.base = Kerzenlänge des Spiels, Stufen davor sind gebündelt): sind mehr als opt.max Kerzen im Bild, geht es
 * zur gröberen Bündelstufe; feiner wieder, sobald dort höchstens max / RES_UP Kerzen zu sehen wären (Abstand gegen
 * Hin- und Herspringen). Am Zoom-Anschlag einer Bündelstufe greift dieselbe Regel (min Kerzen ≪ max).
 */
export function pickRes(cur, levels, span, ok = () => true, min = RES_MIN, full = false, { base = levels[0], max = Infinity } = {}) {
  const i = levels.indexOf(cur);
  if (i < 0) return levels.includes(base) ? base : levels[0] ?? cur;
  const bi = Math.max(0, levels.indexOf(base));
  if (i < bi || (i === bi && bi > 0)) {
    const T = span * cur;    // sichtbare Zeit
    let j = i;
    while (j > 0 && T / levels[j] > max + 1e-6) j--;
    if (j < i) return levels[j];
    while (j < bi && T / levels[j + 1] <= max / RES_UP + 1e-6) j++;
    if (j > i) return levels[j];
    if (i < bi) return cur;
  }
  const finer = levels[i + 1], coarser = i > bi ? levels[i - 1] : undefined;
  if (finer && span <= min + 1e-6 && ok(finer)) return finer;
  const up = coarser ? (span * cur) / coarser : 0;
  if (coarser && (up >= min * RES_UP || (full && up > min + 1e-6))) return coarser;
  return cur;
}

/**
 * Breite des Kerzenkörpers (px) in einem Platz von slot px: rund 74 % des Platzes, mindestens 1 px Abstand zur
 * Nachbarkerze, höchstens maxW.
 */
export function bodyWidth(slot, maxW = 28) {
  const w = Math.min(slot * 0.74, maxW, slot - 1);
  return Math.max(1, w);
}

// ---------------------------------------------------------------- Gleiten des laufenden Kurses
/** Dauer, in der laufende Kerze, Kurslinie und Preisschild zum neuen Wert gleiten */
export const GLIDE_MS = 300;

/** Ease-out (kubisch): schnell los, sanft ankommen; t in 0 … 1 */
export const easeOut = (t) => 1 - (1 - clamp(Number.isFinite(t) ? t : 1, 0, 1)) ** 3;

/**
 * Stand eines Gleitvorgangs gl = {from, to, t0} zur Zeit now: Werte je Schlüssel (from → to) und done.
 * Fehlende oder ungültige Startwerte springen sofort auf den Zielwert.
 */
export function glideAt(gl, now, dur = GLIDE_MS) {
  const e = dur > 0 ? easeOut((now - gl.t0) / dur) : 1;
  const v = {};
  for (const k of Object.keys(gl.to)) {
    const a = gl.from?.[k], b = gl.to[k];
    v[k] = Number.isFinite(a) && Number.isFinite(b) ? a + (b - a) * e : b;
  }
  return { v, done: e >= 1 };
}

/**
 * Neues Ziel für das Gleiten: startet beim gerade gezeigten Stand (prev zur Zeit now). Ist die laufende Kerze eine andere
 * (bk = Schlüssel der Kerze), beginnen ihre Werte ohne Gleiten; nur der Kurs (p) gleitet weiter. jump: ohne Gleiten
 * (anderer Wert/Zeitraum, „Bewegung reduzieren“, Chart nicht sichtbar).
 */
export function glideTo(prev, to, bk, now, { jump = false, dur = GLIDE_MS } = {}) {
  if (jump || !prev) return { from: to, to, t0: now, bk };
  const cur = glideAt(prev, now, dur).v;
  const from = bk === prev.bk ? cur : { ...to, p: cur.p };
  return { from, to, t0: now, bk };
}

/** Indikator-Einstellungen bereinigen (aus localStorage) */
export function cleanInd(x) {
  const o = x && typeof x === 'object' ? x : {};
  return { ma20: o.ma20 === true, ma50: o.ma50 === true, bb: o.bb === true };
}

/**
 * Geglättete Kurslinie ohne Überschwingen (monotone kubische Interpolation nach Steffen): Zwischen zwei Punkten
 * bleibt die Kurve immer zwischen deren Kursen – kein erfundenes Hoch oder Tief. Liefert je Abschnitt die
 * Bezier-Stützpunkte [c1x, c1y, c2x, c2y, x, y] (Start ist pts[0]); x muss aufsteigen.
 */
export function monoCurve(pts) {
  const n = pts.length;
  if (n < 2) return [];
  const h = [], d = [];
  for (let i = 0; i < n - 1; i++) {
    h[i] = pts[i + 1][0] - pts[i][0];
    d[i] = h[i] > 0 ? (pts[i + 1][1] - pts[i][1]) / h[i] : 0;
  }
  const m = new Array(n);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    const a = d[i - 1], b = d[i];
    if (a * b <= 0 || !(h[i - 1] > 0 && h[i] > 0)) { m[i] = 0; continue; }   // Wendepunkt oder Stufe: waagerecht
    const p = (a * h[i] + b * h[i - 1]) / (h[i - 1] + h[i]);
    m[i] = 2 * Math.sign(a) * Math.min(Math.abs(a), Math.abs(b), 0.5 * Math.abs(p));
  }
  const out = [];
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], t = h[i] / 3;
    out.push([x0 + t, y0 + m[i] * t, x1 - t, y1 - m[i + 1] * t, x1, y1]);
  }
  return out;
}

// ---------------------------------------------------------------- Beschriftung längerer Zeiträume
const LEVEL_WORDS = {
  candle: { day: 'Tageskerzen', week: 'Wochenkerzen (je 5 Handelstage)', month: 'Monatskerzen', quarter: 'Quartalskerzen', year: 'Jahreskerzen' },
  line: { day: 'Tagesschlusskurse', week: 'Wochenschlusskurse (je 5 Handelstage)', month: 'Monatsschlusskurse', quarter: 'Quartalsschlusskurse', year: 'Jahresschlusskurse' },
};
/**
 * Was ein Balken zeigt („Tageskerzen“, „Wochenschlusskurse …“) je Darstellung und Stufe. Linie und Fläche zeigen
 * Schlusskurse; unbekannte Darstellungen oder Stufen geben einen leeren Text statt eines Fehlers.
 */
export function levelNote(style, level) {
  return LEVEL_WORDS[style === 'candle' ? 'candle' : 'line'][level] ?? '';
}

/**
 * Preisschilder an der Preisachse ohne Überlappung setzen. tags in Rangfolge: das erste bleibt, wo es ist (letzter
 * Kurs); jedes weitere wird bei Überlappung knapp darüber oder darunter versetzt (näher am eigenen Kurs zuerst) und
 * weggelassen, wenn in der Nähe kein Platz ist.
 * @param {{y: number}[]} tags @param {{h?: number, lo?: number, hi?: number}} o h: Schildhöhe, lo/hi: erlaubte Mitte
 * @returns {{y: number, y0: number}[]} gesetzte Schilder (y: Mitte, y0: gewünschte Mitte) in Rangfolge
 */
export function placeTags(tags, { h = 18, lo = -Infinity, hi = Infinity } = {}) {
  const gap = h + 1;
  const out = [];
  const free = (y) => y >= lo - 1e-9 && y <= hi + 1e-9 && out.every((t) => Math.abs(t.y - y) >= gap - 1e-9);
  for (const t of tags) {
    if (!Number.isFinite(t?.y)) continue;
    const y0 = clamp(t.y, lo, hi);
    let y = free(y0) ? y0 : null;
    if (y === null) {
      const cands = out.flatMap((p) => [p.y - gap, p.y + gap]).filter(free).sort((a, b) => Math.abs(a - y0) - Math.abs(b - y0));
      if (cands.length && Math.abs(cands[0] - y0) <= gap * 2.5) y = cands[0];
    }
    if (y !== null) out.push({ ...t, y, y0 });
  }
  return out;
}
