// Oszillatoren für die Unterfenster des Kurscharts (reine Rechnung, ohne DOM, auch im Node-Test nutzbar):
// RSI, MACD, Stochastik und ATR aus den Kerzen {o, h, l, c}. Jede Reihe ist so lang wie die Kerzen; Werte vor dem
// Einschwingen sind NaN. Gerechnet wird über Vorlauf (Kerzen vor dem Zeitraum, chartrange.js warm) plus gezeigte Kerzen,
// gezeichnet nur der gezeigte Teil. Der Chart rechnet nur neu, wenn sich Kerzen oder Einstellungen ändern (nicht je Bild).

const clampInt = (x, lo, hi, d) => { const n = Math.round(Number(x)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };

/** Exponentieller Durchschnitt über vals (NaN am Anfang werden übersprungen); Start = einfacher Durchschnitt der ersten p Werte */
export function emaOf(vals, p) {
  const out = new Array(vals.length).fill(NaN);
  const k = 2 / (p + 1);
  let start = 0;
  while (start < vals.length && !Number.isFinite(vals[start])) start++;
  if (vals.length - start < p) return out;
  let s = 0;
  for (let i = start; i < start + p; i++) s += vals[i];
  let e = s / p;
  out[start + p - 1] = e;
  for (let i = start + p; i < vals.length; i++) { e = vals[i] * k + e * (1 - k); out[i] = e; }
  return out;
}

/** Relative Stärke nach Wilder (Periode p): 0 … 100, erster Wert bei Index p */
export function rsiOf(bars, p = 14) {
  const n = bars.length, out = new Array(n).fill(NaN);
  if (n <= p) return out;
  let up = 0, dn = 0;
  for (let i = 1; i <= p; i++) { const d = bars[i].c - bars[i - 1].c; if (d > 0) up += d; else dn -= d; }
  up /= p; dn /= p;
  const val = () => (dn === 0 ? (up === 0 ? 50 : 100) : 100 - 100 / (1 + up / dn));
  out[p] = val();
  for (let i = p + 1; i < n; i++) {
    const d = bars[i].c - bars[i - 1].c;
    up = (up * (p - 1) + Math.max(0, d)) / p;
    dn = (dn * (p - 1) + Math.max(0, -d)) / p;
    out[i] = val();
  }
  return out;
}

/** MACD: Linie (EMA fast − EMA slow), Signallinie (EMA sig der Linie) und Histogramm (Linie − Signal) */
export function macdOf(bars, fast = 12, slow = 26, sig = 9) {
  const c = bars.map((b) => b.c);
  const ef = emaOf(c, fast), es = emaOf(c, slow);
  const line = c.map((_, i) => ef[i] - es[i]);
  const signal = emaOf(line, sig);
  const hist = line.map((x, i) => x - signal[i]);
  return { line, signal, hist };
}

/** Stochastik: %K über k Kerzen (Lage des Schlusskurses in der Spanne), %D = gleitender Durchschnitt von %K über d */
export function stochOf(bars, k = 14, d = 3) {
  const n = bars.length, K = new Array(n).fill(NaN), D = new Array(n).fill(NaN);
  for (let i = k - 1; i < n; i++) {
    let hh = -Infinity, ll = Infinity;
    for (let j = i - k + 1; j <= i; j++) { if (bars[j].h > hh) hh = bars[j].h; if (bars[j].l < ll) ll = bars[j].l; }
    K[i] = hh > ll ? ((bars[i].c - ll) / (hh - ll)) * 100 : 50;
  }
  for (let i = k - 1 + d - 1; i < n; i++) { let s = 0; for (let j = i - d + 1; j <= i; j++) s += K[j]; D[i] = s / d; }
  return { k: K, d: D };
}

/** Wahre Spanne je Kerze: größte von Hoch − Tief, |Hoch − Vorschluss|, |Tief − Vorschluss| */
export function trueRange(bars) {
  return bars.map((b, i) => (i ? Math.max(b.h - b.l, Math.abs(b.h - bars[i - 1].c), Math.abs(b.l - bars[i - 1].c)) : b.h - b.l));
}

/** Durchschnittliche wahre Spanne nach Wilder (Periode p), erster Wert bei Index p − 1 */
export function atrOf(bars, p = 14) {
  const tr = trueRange(bars), n = bars.length, out = new Array(n).fill(NaN);
  if (n < p) return out;
  let a = 0;
  for (let i = 0; i < p; i++) a += tr[i];
  a /= p;
  out[p - 1] = a;
  for (let i = p; i < n; i++) { a = (a * (p - 1) + tr[i]) / p; out[i] = a; }
  return out;
}

// ---------------------------------------------------------------- Einstellungen
export const OSC_KEYS = ['rsi', 'macd', 'stoch', 'atr'];
export const OSC_DEFAULTS = { rsi: { on: false, p: 14 }, macd: { on: false, f: 12, s: 26, sig: 9 }, stoch: { on: false, k: 14, d: 3 }, atr: { on: false, p: 14 } };

/** Einstellungen der Unterfenster bereinigen (aus localStorage): an/aus und Parameter in sinnvollen Grenzen */
export function cleanOsc(x) {
  const o = x && typeof x === 'object' ? x : {};
  const r = o.rsi ?? {}, m = o.macd ?? {}, s = o.stoch ?? {}, a = o.atr ?? {};
  let f = clampInt(m.f, 2, 50, 12), sl = clampInt(m.s, 3, 100, 26);
  if (sl <= f) sl = Math.min(100, f + 1);
  return {
    rsi: { on: r.on === true, p: clampInt(r.p, 2, 50, 14) },
    macd: { on: m.on === true, f, s: sl, sig: clampInt(m.sig, 2, 50, 9) },
    stoch: { on: s.on === true, k: clampInt(s.k, 3, 50, 14), d: clampInt(s.d, 1, 10, 3) },
    atr: { on: a.on === true, p: clampInt(a.p, 2, 50, 14) },
  };
}

/** Beschriftung mit Parametern („RSI 14“, „MACD 12/26/9“ …) */
export function oscLabel(key, cfg) {
  const c = cfg?.[key] ?? OSC_DEFAULTS[key];
  if (key === 'rsi') return `RSI ${c.p}`;
  if (key === 'macd') return `MACD ${c.f}/${c.s}/${c.sig}`;
  if (key === 'stoch') return `Stochastik ${c.k}/${c.d}`;
  if (key === 'atr') return `ATR ${c.p}`;
  return key;
}

/** Kurze Erklärungen (Was ist das? Wie lese ich es?) – kein Anlagerat */
export const OSC_HELP = {
  rsi: { name: 'RSI (Relative Stärke)', what: 'Vergleicht die durchschnittlichen Kursgewinne mit den Verlusten der letzten Kerzen und ergibt einen Wert zwischen 0 und 100.', read: 'Über 70 gilt ein Wert als heiß gelaufen, unter 30 als stark abverkauft. In kräftigen Trends kann der RSI lange dort bleiben – er ist ein Stimmungsmesser, kein Signal zum Kaufen oder Verkaufen.' },
  macd: { name: 'MACD', what: 'Abstand zwischen einem schnellen und einem langsamen exponentiellen Durchschnitt (Linie), dazu deren Durchschnitt (Signallinie) und die Differenz als Säulen.', read: 'Liegt die Linie über der Signallinie, gewinnt der Aufwärtsschwung an Kraft, darunter der Abwärtsschwung. Die Säulen zeigen, wie stark – Kreuzungen kommen oft verspätet.' },
  stoch: { name: 'Stochastik', what: 'Zeigt, wo der Schlusskurs innerhalb der Spanne aus Hoch und Tief der letzten Kerzen liegt (0 = am Tief, 100 = am Hoch); %D glättet %K.', read: 'Über 80 schließt der Kurs nahe am oberen Rand der Spanne, unter 20 nahe am unteren. Reagiert schneller als der RSI und liefert deshalb auch mehr Fehlsignale.' },
  atr: { name: 'ATR (Schwankungsbreite)', what: 'Durchschnittliche „wahre Spanne“ einer Kerze in Euro – inklusive Kurslücken zum Vorschluss.', read: 'Je höher, desto unruhiger der Wert. Nützlich, um Stops nicht zu eng zu setzen: Ein Stop näher als eine ATR liegt im normalen Rauschen. Sagt nichts über die Richtung.' },
};
export const OSC_NOTE = 'Indikatoren beschreiben vergangene Kurse – sie sind keine Anlageberatung und sagen die Zukunft nicht voraus.';

/** Mindestzahl Kerzen (Vorlauf plus gezeigte), ab der eine Reihe ihren ersten Wert hat */
export function oscNeed(key, cfg) {
  const c = cleanOsc(cfg);
  if (key === 'rsi') return { RSI: c.rsi.p + 1 };
  if (key === 'macd') return { MACD: c.macd.s, Signal: c.macd.s + c.macd.sig - 1 };
  if (key === 'stoch') return { '%K': c.stoch.k, '%D': c.stoch.k + c.stoch.d - 1 };
  if (key === 'atr') return { ATR: c.atr.p };
  return {};
}

/** Hinweis für ein Unterfenster, dessen Reihen (ganz oder teilweise) mangels Kerzen leer bleiben, sonst '' */
function shortNote(key, label, need, have) {
  const miss = Object.entries(need).filter(([, k]) => have < k);
  if (!miss.length) return '';
  const most = Math.max(...miss.map(([, k]) => k));
  const what = miss.length === Object.keys(need).length ? label : `${label}-${miss.map(([l]) => (l === 'Signal' ? 'Signallinie' : l)).join(', ')}`;
  return `zu wenig Kerzen für ${what} (${have} da, ${most} nötig)`;
}

/**
 * Unterfenster für den Chart: je eingeschaltetem Oszillator {key, title, lo, hi, guides, series [{vals, color, kind, label}],
 * note?}. Gerechnet über warm (Kerzen vor den gezeigten, gleiche Kerzenlänge) und bars; die Reihen sind so lang wie bars.
 * note: kurzer Hinweis, wenn auch mit Vorlauf zu wenig Kerzen für eine Reihe da sind. Farben sind CSS-Variablennamen.
 */
export function oscPanes(bars, cfg, warm = null) {
  const c = cleanOsc(cfg), out = [];
  if (!bars?.length) return out;
  const pre = Array.isArray(warm) ? warm.filter((b) => Number.isFinite(b?.c) && Number.isFinite(b?.h) && Number.isFinite(b?.l)) : [];
  const all = pre.length ? [...pre, ...bars] : bars, cut = pre.length;
  const vis = (vals) => (cut ? vals.slice(cut) : vals);
  const add = (key, pane, series) => {
    const note = shortNote(key, key === 'stoch' ? 'Stochastik' : key.toUpperCase(), oscNeed(key, c), all.length);
    out.push({ key, ...pane, title: oscLabel(key, c), series: series.map((x) => ({ ...x, vals: vis(x.vals) })), ...(note ? { note } : {}) });
  };
  if (c.rsi.on) add('rsi', { lo: 0, hi: 100, guides: [30, 50, 70], band: [30, 70], dec: 1 }, [{ vals: rsiOf(all, c.rsi.p), color: 'ma1', kind: 'line', label: 'RSI' }]);
  if (c.macd.on) {
    const m = macdOf(all, c.macd.f, c.macd.s, c.macd.sig);
    add('macd', { auto: true, zero: true, guides: [0], dec: 3 },
      [{ vals: m.hist, color: 'hist', kind: 'hist', label: 'Hist' }, { vals: m.line, color: 'ma1', kind: 'line', label: 'MACD' }, { vals: m.signal, color: 'ma2', kind: 'line', label: 'Signal' }]);
  }
  if (c.stoch.on) {
    const s = stochOf(all, c.stoch.k, c.stoch.d);
    add('stoch', { lo: 0, hi: 100, guides: [20, 50, 80], band: [20, 80], dec: 1 }, [{ vals: s.k, color: 'ma1', kind: 'line', label: '%K' }, { vals: s.d, color: 'ma2', kind: 'line', label: '%D' }]);
  }
  if (c.atr.on) add('atr', { auto: true, floor0: true, guides: [], dec: 2 }, [{ vals: atrOf(all, c.atr.p), color: 'bb', kind: 'line', label: 'ATR' }]);
  return out;
}

/** Wertebereich eines automatisch skalierten Unterfensters im sichtbaren Bereich [from, to) */
export function paneRange(pane, from, to) {
  if (!pane.auto) return { lo: pane.lo, hi: pane.hi };
  let lo = Infinity, hi = -Infinity;
  for (const s of pane.series) for (let i = Math.max(0, from); i < to; i++) { const v = s.vals[i]; if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } }
  if (!Number.isFinite(lo)) return { lo: 0, hi: 1 };
  if (pane.zero) { const m = Math.max(Math.abs(lo), Math.abs(hi)) || 1; return { lo: -m * 1.1, hi: m * 1.1 }; }
  if (pane.floor0) lo = Math.min(lo, 0);
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.1;
  return { lo: pane.floor0 ? lo : lo - pad, hi: hi + pad };
}
