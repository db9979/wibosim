// Kein Kurs ohne Handel: vorbörsliche Indikation, außerbörsliche Kurse und die Eröffnungslücke.
//
// Börsenwerte (alles außer Krypto) haben nur dann einen neuen Kurs, wenn wirklich gehandelt wurde: im fortlaufenden Handel,
// in einer Auktion oder im Abend-/Wochenendhandel mit dem Market Maker. Ohne Handel (nachts, am Wochenende außerhalb des
// Wochenendhandels, in der Vorbörse) bleibt der Kurs stehen – Schlusskurs bzw. letzter Abendhandelskurs.
// Was sich in dieser Zeit am fairen Wert ändert (Nachrichten, Zinsentscheid, Ausblick …), zeigt die vorbörsliche
// Indikation: der Kurs, zu dem die Eröffnungsauktion nach heutigem Stand ungefähr öffnen würde (Mitte des Market Makers).
// Mit der Eröffnungsauktion wird sie zum Kurs; Stops, Knock-outs, Margin-Prüfung und Kursalarme greifen erst dann.
// Abend- und Wochenendkurse sind außerbörslich: s.ah = {price, ts, venue} ab dem ersten Abendtrade bis zur nächsten
// Eröffnung. Index und Indizes rechnen nur mit börslichen Kursen (Schlusskurs statt Abendkurs). docs/BALANCING.md, Abschnitt 23.
import { roundTick } from './orderbook.js';

/**
 * Basis der Market-Maker-Quote: fairer Kurs mit dem noch nicht nachvollzogenen Modellanteil s.qd (economy.stepQuotes,
 * docs/BALANCING.md Abschnitt 30). Ohne qd genau der faire Kurs.
 */
export const quoteFair = (s) => (s.qd ? s.fair * Math.exp(s.qd) : s.fair);

/** Börse geschlossen oder Vorbörse (vor der Eröffnungsauktion): Zeit der Indikation */
export const preMarket = (g) => g.market.phase === 'closed' || g.market.phase === 'preopen';

/** Kurs für Index und Indizes: außerbörsliche Abendkurse zählen nicht, dort gilt der offizielle Schlusskurs */
export const exLast = (s) => (s.ah && !s.allDay && s.close > 0 ? s.close : s.last);

/**
 * Vorbörsliche Indikation eines Werts: Mitte des Market Makers (im Abend-/Wochenendhandel seine Quote, sonst fairer Wert mit
 * Kursimpuls wie in der Eröffnungsauktion). null für Krypto, eingestellte Werte und während des Börsenhandels.
 * change: gegenüber dem stehenden Kurs (Schluss- bzw. letzter Abendkurs) in Prozent.
 */
export function indication(g, s) {
  if (!s || s.allDay || s.delisted || !preMarket(g)) return null;
  const q = g.ex.eveningQuote(s);
  const px = q ? q.mid : roundTick(quoteFair(s) * Math.exp(s.imp ?? 0));
  if (!(px > 0) || !(s.last > 0)) return null;
  return { price: px, change: Math.round((px / s.last - 1) * 1e8) / 1e6 };
}

/** Indikation des WIBO-10 (gleiche Gewichte wie g.index) oder null */
export function indexIndication(g, members) {
  if (!preMarket(g)) return null;
  let now = 0, ind = 0;
  for (const s of members) {
    const i = indication(g, s);
    const px = exLast(s);
    now += px * s.baseShares;
    ind += (i?.price ?? px) * s.baseShares;
  }
  return now > 0 ? { factor: ind / now, change: Math.round((ind / now - 1) * 1e8) / 1e6 } : null;
}

/** Außerbörslicher Kurs (Abend-/Wochenendhandel) für die Anzeige oder null */
export function afterView(s) {
  if (!s?.ah || s.allDay || !(s.close > 0)) return null;
  return { venue: s.ah.venue, price: s.last, ts: s.ah.ts, close: s.close, change: Math.round((s.last / s.close - 1) * 1e8) / 1e6 };
}

/**
 * Einheitliche Basis der Tagesänderung („Heute“, „Änd.“) in allen Ansichten: Vortagesschluss – gilt ein außerbörslicher
 * Kurs (Abend-/Wochenendhandel), der offizielle Schlusskurs (wie ah.change). So zeigen Marktliste, Depot, ETF-Bestandteile
 * und Watchlist für denselben Wert dieselbe Zahl.
 */
export const dayBase = (s) => (afterView(s) ? s.close : s.prevClose);
/** Tagesänderung in Prozent auf der einheitlichen Basis (dayBase) */
export const dayChangePct = (s) => { const b = dayBase(s); return b > 0 ? (s.last / b - 1) * 100 : 0; };
/**
 * Tagesänderung für Anzeigen, gerundet wie change der Kursliste (sechs Nachkommastellen – erst die Anzeige rundet auf zwei): Depot, ETF-Bestandteile und
 * Marktliste runden so aus derselben Zahl – sonst zeigt das Depot „+19,06 %“ und die Kursliste „+19,07 %“ (Doppelrundung).
 */
export const dayChangeShown = (s) => Math.round(dayChangePct(s) * 1e6) / 1e6;
/** Veränderung des Handelstags (offizieller Schluss ggü. Vortag; ohne außerbörslichen Kurs gleich dayChangePct) */
export const sessionChangePct = (s) => (afterView(s) ? (s.prevClose > 0 ? (s.close / s.prevClose - 1) * 100 : 0) : dayChangePct(s));

/** Lücke in Prozent zwischen Auslöser/Schwelle und Ausführungskurs (für Meldungen) */
export const gapPct = (ref, px) => (ref > 0 ? (px / ref - 1) * 100 : 0);
