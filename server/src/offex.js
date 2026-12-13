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

/**
 * Ungerundete Mitte des Market Makers im Abend-/Wochenendhandel: fairer Wert mit Kursimpuls des Tages und Abenddruck
 * (exchange.eveningQuote rundet sie aufs Kursraster). Der Bewertungskurs nimmt sie ungerundet – so bleibt der Depotwert
 * bei einem Aktiensplit exakt gleich.
 */
export const mmMid = (s) => quoteFair(s) * Math.exp((s.imp ?? 0) + (s.eveImp ?? 0));

/** Börse geschlossen oder Vorbörse (vor der Eröffnungsauktion): Zeit der Indikation */
export const preMarket = (g) => g.market.phase === 'closed' || g.market.phase === 'preopen';

/** Zeit ohne fortlaufenden Börsenkurs vor der Eröffnung: geschlossen, Vorbörse oder Eröffnungsauktion (Kurse stehen noch auf dem Schluss) */
export const offHours = (g) => g.market.phase === 'closed' || g.market.phase === 'preopen' || g.market.phase === 'opening';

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

/**
 * Bewertungskurs eines Werts für Depotwert, Ranglisten, Battles, Clan-Fonds und Erfolge (docs/BALANCING.md, Abschnitt 53).
 * Im Börsenhandel und bei Krypto/eingestellten Werten der letzte Kurs. Im Abend-/Wochenendhandel die Mitte des Market
 * Makers (wie die Indikation): ein einzelner Abschluss zu Geld oder Brief bewertet sonst die ganze Position zum Spread-Rand.
 * Außerhalb des Market-Maker-Fensters (Nacht, Vorbörse, Eröffnungsauktion) der offizielle Schlusskurs, auch wenn ein
 * Abendkurs gilt.
 * Zum Tagesabschluss (g.markClose, game/day.js) zählt der offizielle Schlusskurs: Depotverlauf, Tagesrangliste und
 * Saisonende rechnen mit Schlusskursen. Mit der Eröffnungsauktion wird der Auktionskurs zum Bewertungskurs.
 */
export function markPrice(g, s) {
  if (!s) return 0;
  if (s.allDay || s.delisted) return s.last;
  const ph = g.market?.phase;
  // ein Abendkurs (s.ah) gilt bis zur Eröffnung – auch während der Eröffnungsauktion zählt er nicht
  if (!s.ah && ph !== 'closed' && ph !== 'preopen') return s.last;
  const close = s.ah && s.close > 0 ? s.close : s.last;
  if (g.markClose) return close;
  const q = g.ex?.eveningQuote?.(s);
  if (!q) return close;
  const m = mmMid(s);
  return m > 0 ? m : q.mid > 0 ? q.mid : close;
}

/**
 * Kurs, zu dem ein Wert gerade tatsächlich handelbar wäre – Grundlage für abgeleitete Werte, die außerhalb der Börsenzeit
 * nicht mit veralteten Kursen rechnen dürfen (indikativer NAV der ETFs, Ausgabe- und Rücknahmepreis der Clan-Fonds):
 * im Börsenhandel und in Auktionen der letzte Kurs, im Abend-/Wochenendhandel die Mitte des Market Makers (wie markPrice),
 * nachts, in der Vorbörse und während der Eröffnungsauktion die vorbörsliche Indikation (ungerundet). Krypto und eingestellte Werte: letzter Kurs.
 * Anders als markPrice nie der Schlusskurs, solange sich der faire Wert seitdem bewegt hat.
 */
export function fairPx(g, s) {
  if (!s) return 0;
  if (s.allDay || s.delisted || !offHours(g)) return s.last;
  const m = g.ex?.eveningQuote?.(s) ? mmMid(s) : quoteFair(s) * Math.exp(s.imp ?? 0);
  return m > 0 && Number.isFinite(m) ? m : s.last;
}

/**
 * Kurs für Margin und Kaufkraft: nie günstiger als bisher (letzter Kurs). Long-Positionen zählen mit dem kleineren,
 * Leerverkäufe mit dem größeren von Bewertungskurs und letztem Kurs.
 */
export function marginPrice(g, s, qty) {
  const m = markPrice(g, s);
  return qty < 0 ? Math.max(m, s.last) : Math.min(m, s.last);
}

/** Bewertungskurs weicht vom angezeigten Kurs ab (für Hinweise wie „abends bewertet mit Mitte …“) oder null */
export function markView(g, s) {
  const m = markPrice(g, s);
  if (!(m > 0) || Math.abs(m - s.last) < 1e-9) return null;
  return { price: m, kind: g.ex?.eveningQuote?.(s) && !g.markClose ? 'mid' : 'close' };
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
