// Ereignismarker im Kurschart (reine Funktionen, ohne DOM): Quartalszahlen, Ex-Tag der Dividende, wichtige Meldungen,
// Aktiensplits und eigene Käufe/Verkäufe den Balken des Charts zuordnen. Je Balken und Art ein Eintrag mit kurzer
// Erklärung; candlechart.js zeichnet daraus antippbare Marken auf der Zeitachse (zu dichte Marken werden gebündelt).
import { barIndexAt } from './chartmarks.js';

/** Arten in fester Reihenfolge: Kürzel auf der Marke, Bezeichnung, Farbe (CSS-Variable) */
export const EVENT_KINDS = {
  earnings: { glyph: 'Q', label: 'Quartalszahlen', color: '--accent' },
  dividend: { glyph: 'D', label: 'Dividende', color: '--gold' },
  split: { glyph: 'S', label: 'Aktiensplit', color: '--cc-bb' },
  news: { glyph: 'N', label: 'Meldung', color: '--muted' },
  buy: { glyph: 'K', label: 'Dein Kauf', color: '--up' },
  sell: { glyph: 'V', label: 'Dein Verkauf', color: '--down' },
};
export const KIND_ORDER = Object.keys(EVENT_KINDS);

const fmt = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '–');
const eps = (x) => fmt(x, Math.abs(x) >= 0.995 ? 2 : Math.abs(x) < 0.0995 ? 4 : 3);   // Gewinn je Aktie bei billigen Aktien genauer
const sgn = (x, d = 1) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${fmt(Math.abs(x), d)} %`;
const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** Chronik-Arten, die als eigene Meldung zählen (Quartalszahlen kommen aus den Quartalen, Dividendenänderungen zur Dividende) */
const CHRON_SPLIT = new Set(['split', 'reverseSplit']);
const CHRON_SKIP = new Set(['earnings', 'product', 'board', 'press', 'bond']);

/**
 * Balken eines Handelstags (Tagesbalken mit day/dayTo; zusammengefasste Balken decken mehrere Tage ab). -1: nicht im Bild.
 * @param {{day?: number, dayTo?: number}[]} bars
 */
export function barIndexOfDay(bars, day) {
  if (!Number.isFinite(day) || !bars.length || !Number.isFinite(bars[0]?.day)) return -1;
  let lo = 0, hi = bars.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, b = bars[mid];
    if (day < b.day) hi = mid - 1;
    else if (day > (b.dayTo ?? b.day)) lo = mid + 1;
    else return mid;
  }
  // zwischen zwei Balken (Feiertag, Lücke): nächster Balken danach
  return lo < bars.length && lo > 0 ? lo : -1;
}

/**
 * Ereignisse für die gezeigten Balken.
 * @param {object|null} company Antwort von „company“ (quarters, chronicle, news, symbol, day)
 * @param {{ts: number, side: string, qty: number, price: number}[]} trades eigene Trades (aufsteigend)
 * @param {object[]} bars Balken des Charts
 * @param {{minute?: boolean, today?: number}} [o] minute: Balken mit Zeitstempel t (Tageschart)
 * @returns {{i: number, kind: string, items: {title: string, text?: string}[]}[]} sortiert nach Index und Art
 */
export function chartEvents(company, trades, bars, { minute = false, today = null } = {}) {
  const n = bars?.length ?? 0;
  if (!n) return [];
  const by = new Map();
  const add = (i, kind, title, text = '') => {
    if (!(i >= 0 && i < n) || !EVENT_KINDS[kind]) return;
    const k = `${i}|${kind}`;
    let e = by.get(k);
    if (!e) { e = { i, kind, items: [] }; by.set(k, e); }
    if (e.items.some((x) => x.title === title)) return;
    e.items.push(text ? { title, text } : { title });
  };
  const atTs = (ts) => (Number.isFinite(ts) ? barIndexAt(bars, ts, { minute }) : -1);
  // Tagesereignis: Tagesbalken über den Handelstag; im Tageschart nur, wenn es heute ist (dann am Anfang des Tages)
  const atDay = (day) => (minute ? (Number.isFinite(today) && day === today ? 0 : -1) : barIndexOfDay(bars, day));
  const c = company ?? {};
  const sym = c.symbol;
  const chron = Array.isArray(c.chronicle?.items) ? c.chronicle.items : Array.isArray(c.chronicle) ? c.chronicle : [];

  // Quartalszahlen und Ex-Tag (Tag nach den Zahlen, nur mit erklärter Dividende)
  for (const q of c.quarters ?? []) {
    if (!(q?.day > 0)) continue;
    const surp = Number.isFinite(q.surprise) ? q.surprise * 100 : null;
    const ts = chron.find((x) => x.kind === 'earnings' && x.day === q.day)?.ts;
    const i = minute && Number.isFinite(ts) ? atTs(ts) : atDay(q.day);
    add(i, 'earnings', `Quartalszahlen ${q.label ?? ''}`.trim(),
      `Gewinn je Aktie ${eps(q.eps)} € bei erwarteten ${eps(q.est)} €${surp !== null ? ` (${sgn(surp)}): Erwartung ${surp >= 0 ? 'übertroffen' : 'verfehlt'}` : ''}.`);
    if (q.dps > 0) add(atDay(q.day + 1), 'dividend', `Ex-Tag: ${fmt(q.dps)} € Dividende`, 'Ab heute ohne Anspruch auf die Dividende – der Kurs sinkt rechnerisch um den Betrag, Aktionäre bekommen ihn gutgeschrieben.');
  }
  for (const x of chron) {
    if (!x?.title || CHRON_SKIP.has(x.kind)) continue;
    const i = Number.isFinite(x.ts) && (minute || !Number.isFinite(x.day)) ? atTs(x.ts) : atDay(x.day);
    if (CHRON_SPLIT.has(x.kind)) add(i, 'split', clip(x.title, 70), clip(x.text || 'Stückzahl und Kurs werden umgerechnet, der Wert der Position bleibt gleich. Kurse davor sind bereinigt.', 160));
    else if (x.kind === 'dividend') add(i, 'dividend', clip(x.title, 70), clip(x.text, 160));
    else add(i, 'news', clip(x.title, 80), clip(x.text, 160));
  }
  // wichtige Meldungen zur Firma selbst (nicht nur zur Branche): direkt betroffen oder mit deutlicher Stimmung
  for (const m of c.news ?? []) {
    if (!m?.title || !Number.isFinite(m.ts)) continue;
    const direct = m.symbol === sym || (sym && m.affected?.includes?.(sym));
    if (!direct) continue;
    const s = Number(m.sentiment) || 0;
    add(atTs(m.ts), 'news', clip(m.title, 80), `${m.source ? `${clip(m.source, 40)} · ` : ''}${s > 0.25 ? 'eher gute Nachricht' : s < -0.25 ? 'eher schlechte Nachricht' : 'Einschätzung neutral'}`);
  }
  // eigene Trades
  const tr = new Map();
  for (const t of trades ?? []) {
    if (!(t?.qty > 0)) continue;
    const kind = t.side === 'buy' ? 'buy' : 'sell';
    const i = atTs(t.ts);
    if (!(i >= 0 && i < n)) continue;
    const k = `${i}|${kind}`;
    if (!tr.has(k)) tr.set(k, { i, kind, list: [] });
    tr.get(k).list.push(`${kind === 'buy' ? 'Kauf' : 'Verkauf'}: ${fmt(t.qty, 0)} Stück zu ${fmt(t.price)} €`);
  }
  for (const { i, kind, list } of tr.values()) {
    const e = { i, kind, items: list.slice(0, 3).map((title) => ({ title })) };
    if (list.length > 3) e.items.push({ title: `… und ${list.length - 3} weitere` });
    by.set(`${i}|${kind}`, e);
  }
  return [...by.values()].sort((a, b) => a.i - b.i || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}

/**
 * Nahe Marken bündeln: Marken, deren Mitte weniger als minGap Pixel auseinanderliegt, werden eine Gruppe (Mitte = Schnitt).
 * @param {{x: number, kind: string}[]} marks nach x sortiert @returns {{x: number, marks: any[]}[]}
 */
export function clusterMarks(marks, minGap = 28) {
  const out = [];
  for (const m of marks) {
    const g = out.at(-1);
    if (g && m.x - g.x0 < minGap) { g.marks.push(m); g.x = (g.x0 + m.x) / 2; } else out.push({ x: m.x, x0: m.x, marks: [m] });
  }
  return out;
}

/** Textfassung (Bildschirmleser): „Im Zeitraum: 2 × Quartalszahlen, 1 × Dividende.“ */
export function eventsText(events) {
  const cnt = {};
  for (const e of events) cnt[e.kind] = (cnt[e.kind] ?? 0) + 1;
  const parts = KIND_ORDER.filter((k) => cnt[k] && k !== 'buy' && k !== 'sell').map((k) => `${cnt[k]} × ${EVENT_KINDS[k].label}`);
  return parts.length ? `Ereignisse im Zeitraum: ${parts.join(', ')}.` : '';
}
