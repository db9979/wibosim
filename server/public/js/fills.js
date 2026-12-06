// Meldung bei Ausführung eigener Orders: Firmenlogo, „10 × NVLT gekauft zu 144,97 €“, grün bzw. rot getönt,
// mit kurzem Funkenregen (bei Gewinn zusätzlich Münzen). Teilausführungen kurz hintereinander werden gebündelt.
import { toast } from './ui.js';
import { burstFrom } from './celebrate.js';
import { eur, int, num } from './util.js';
import { accLong, multiAcc } from './acct.js';

const VERB = { buy: 'gekauft', cover: 'eingedeckt', sell: 'verkauft', short: 'leer verkauft' };

/** Art der Ausführung aus Seite und Bestand davor: buy | cover | sell | short */
export function fillKind(side, before) {
  if (side === 'buy') return Number.isFinite(before) && before < 0 ? 'cover' : 'buy';
  return Number.isFinite(before) && before <= 0 ? 'short' : 'sell';
}

/** Mehrere Ausführungen (gleicher Wert, gleiche Seite) zusammenfassen */
export function sumFills(list) {
  const f0 = list[0];
  const qty = list.reduce((a, f) => a + f.qty, 0);
  const add = (k) => list.reduce((a, f) => a + (f[k] ?? 0), 0);
  return {
    symbol: f0.symbol, side: f0.side, account: f0.account, before: f0.before, qty,
    price: qty ? list.reduce((a, f) => a + f.qty * f.price, 0) / qty : f0.price,
    mixed: new Set(list.map((f) => f.price)).size > 1, n: list.length,
    fee: add('fee'), realized: add('realized'), tax: add('tax'),
    auction: list.some((f) => f.auction), evening: list.some((f) => f.evening),
    gap: list.find((f) => f.gap)?.gap ?? null,
  };
}

/** Überschrift „10 × NVLT gekauft zu 144,97 €“ */
export const fillHeadline = (f) => `${int(f.qty)} × ${f.symbol} ${VERB[fillKind(f.side, f.before)]} zu ${eur(f.price)}`;

/** Zeile mit Einzelheiten (Gebühr, realisiert, Steuer, Handelsplatz, Depot) */
export function fillDetails(f) {
  const parts = [];
  // Konto zuerst: Battle-Depot/Clan-Fonds immer, das Hauptdepot nur, wenn es daneben ein anderes Konto gibt
  const acc = f.account ?? 'main';
  if (acc !== 'main' || multiAcc()) parts.push(accLong(acc));
  if (f.mixed) parts.push(`Durchschnitt aus ${int(f.n)} Teilausführungen`);
  // Stop zur Eröffnung (Server: offex.js): Lücke zwischen Auslöser und Eröffnungskurs
  if (f.gap) parts.push(`Stop zur Eröffnung: Auslöser ${eur(f.gap.trig)}, Eröffnung ${eur(f.gap.open)} (Lücke ${f.gap.pct > 0 ? '+' : f.gap.pct < 0 ? '−' : ''}${num(Math.abs(f.gap.pct), 1)} %)`);
  if (f.auction) parts.push('Auktion');
  else if (f.evening) parts.push('Abendhandel');
  if (f.fee) parts.push(`Gebühr ${eur(f.fee)}`);
  if (Math.abs(f.realized ?? 0) >= 0.005) parts.push(`realisiert ${f.realized > 0 ? '+' : ''}${eur(f.realized)}`);
  if (f.tax > 0.005) parts.push(`Steuer ${eur(f.tax)}`);
  else if (f.tax < -0.005) parts.push(`Steuererstattung ${eur(-f.tax)}`);
  return parts.join(' · ');
}

let fxAt = 0;
/**
 * Ausführungsmeldung zeigen. f: Einzel- oder zusammengefasste Ausführung; opt.note: Zusatz (z. B. Rest im Orderbuch)
 * @returns {HTMLElement|undefined} das Toast-Element
 */
export function fillToast(f, { note = '', kind } = {}) {
  const fk = fillKind(f.side, f.before);
  const buy = fk === 'buy' || fk === 'cover';
  const body = [fillDetails(f), note].filter(Boolean).join(' · ') || 'Ausgeführt.';
  const el = toast(body, kind ?? 'ok', { title: fillHeadline(f), logo: f.symbol, badge: buy ? 'buy' : 'sell', cls: `fill-toast ${buy ? 'fill-buy' : 'fill-sell'}`, ms: 6500 });
  if (el && Date.now() - fxAt > 1200) {
    fxAt = Date.now();
    const mark = el.querySelector('.t-ic') ?? el;
    burstFrom(mark, 'sparks', { n: 18 });
    if (f.realized > 0.005) burstFrom(mark, 'coins', { n: 10 });   // mit Gewinn geschlossen
  }
  return el;
}

// ---------------------------------------------------------------- Bündeln (Ausführungen ruhender Orders)
const BUNDLE_MS = 900;
const pending = new Map();   // Schlüssel → {list, timer}
/** Ausführung einer ruhenden Order melden – Teilausführungen kurz hintereinander kommen als eine Meldung */
export function queueFill(m) {
  const key = `${m.account ?? 'main'}|${m.symbol}|${m.side}`;
  let b = pending.get(key);
  if (!b) { b = { list: [], first: Date.now() }; pending.set(key, b); }
  b.list.push(m);
  clearTimeout(b.timer);
  const flush = () => { pending.delete(key); fillToast(sumFills(b.list)); };
  // spätestens nach 3 s melden, auch wenn weiter Teilausführungen eintreffen
  b.timer = setTimeout(flush, Date.now() - b.first > 3000 ? 0 : BUNDLE_MS);
}
