// @ts-check
// Kleine Hilfsfunktionen, die von mehreren Modulen genutzt werden.
import { randomBytes } from 'node:crypto';

/** @param {number} a @param {number} b */
export const rnd = (a, b) => a + Math.random() * (b - a);
/** Standardnormalverteilte Zufallszahl (Box-Muller) */
export const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
/** @param {number} x @param {number} a @param {number} b */
/** Einzahl oder Mehrzahl zur Anzahl: plural(n, 'Quartal', 'Quartale') – statt „Quartal(e)“ */
export const plural = (n, one, many) => (Math.abs(Number(n)) === 1 ? one : many);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** Auf Cent runden @param {number} x */
export const r2 = (x) => Math.round(x * 100) / 100;
export const r4 = (x) => Math.round(x * 1e4) / 1e4;
/**
 * Gewinn je Aktie für Texte: unter 1 € mit drei, unter 10 Cent mit vier Nachkommastellen („0,0642“). Gerechnet wird mit
 * vier Stellen; auf ganze Cent gerundet stünde bei sehr billigen Aktien „0,06 € – Erwartung 0,06 € übertroffen“.
 */
export const fmtEps = (x) => { const v = Number(x) || 0, a = Math.abs(v), d = a >= 0.995 || a < 0.00005 ? 2 : a < 0.0995 ? 4 : 3; return v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: d }).replace(/^-(?=\d)/, '\u2212'); };
/** Gemischte Kopie nach Fisher-Yates: jede Reihenfolge gleich wahrscheinlich (sort(() => Math.random() - 0.5) ist es nicht) */
export function shuffled(list, rand = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// Ein Formatierer für alle Aufrufe: toLocaleString mit Optionen baut ihn jedes Mal neu (rund 40-mal langsamer; der
// Kalender formatiert je Aufruf über hundert Beträge – im Lasttest ein spürbarer Anteil der CPU).
const FMT2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'negative' });   // auf null gerundet: kein Minus
/** @param {number} x */
/** Betrag mit zwei Nachkommastellen; negative Zahlen mit echtem Minus (U+2212) wie im Client (public/js/util.js num) */
export const fmt = (x) => (typeof x === 'number' ? FMT2.format(x) : x.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })).replace(/^-(?=\d)/, '\u2212');
/** Prozent mit Vorzeichen im deutschen Format für Ereignistexte: „+1,25 %“, „−6,17 %“, „0,00 %“ (echtes Minus, nie „−0,00“) */
export const pctDe = (x) => {
  const v = Number(x) || 0;
  const s = FMT2.format(Math.abs(v));
  return `${s === '0,00' ? '' : v > 0 ? '+' : '−'}${s} %`;
};
let uidBytes = randomBytes;
/**
 * Nur für reproduzierbare Prüfläufe (test/soak-run.js): Quelle der Zufallsbytes für uid; null = wieder crypto. Kennungen aus
 * lauter Ziffern stehen in Objekten vorn (Schlüsselreihenfolge) – mit echtem Zufall lief derselbe Startwert sonst auseinander.
 * @param {((n: number) => Buffer) | null} fn
 */
export function setUidSource(fn) { uidBytes = fn ?? randomBytes; }
/** @param {number} [n] */
export const uid = (n = 6) => uidBytes(n).toString('hex');
/** Normalverteilungsfunktion Φ(x) @param {number} x */
export function normCdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}
/** Ringpuffer-Helfer: hängt vorne an und kürzt @template T @param {T[]} arr @param {T} item @param {number} max */
export function pushFront(arr, item, max) {
  arr.unshift(item);
  if (arr.length > max) arr.length = max;
  return arr;
}
/** Text bereinigen: Steuerzeichen raus, Länge begrenzen @param {unknown} s @param {number} max */
export const cleanText = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
/** Nur http(s)-Links zulassen @param {unknown} u */
export function safeUrl(u) {
  try { const url = new URL(String(u)); return ['http:', 'https:'].includes(url.protocol) ? url.href : null; } catch { return null; }
}
