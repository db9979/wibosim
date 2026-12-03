// KI-Marktteilnehmer mit unterschiedlichem Verhalten. Alle handeln über das echte Orderbuch.
import { roundTick, TICK } from './orderbook.js';
import { fundamentalValue } from './fundamentals.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** Stückzahl-Skalierung: teure Aktien → weniger Stück */
const lot = (price, base) => Math.max(1, Math.round(base * Math.sqrt(100 / Math.max(5, price))));

export const ARCHETYPES = {
  mm:       { name: 'Market Maker',        desc: 'Stellt laufend An- und Verkaufskurse, verdient am Spread' },
  noise:    { name: 'Privatanleger',       desc: 'Kleine, zufällige Orders mit leichter Tendenz zum fairen Wert' },
  momentum: { name: 'Trendfolger',         desc: 'Kauft steigende, verkauft fallende Kurse' },
  value:    { name: 'Value-Investor',      desc: 'Kauft unter, verkauft über dem fundamentalen Wert' },
  panic:    { name: 'Panik & FOMO',        desc: 'Verkauft in Angst-Phasen, kauft bei Euphorie' },
  inst:     { name: 'Institutionelle',     desc: 'Große Aufträge, über viele Minuten verteilt (TWAP)' },
};

/** Market Maker: Quotes um eine Mischung aus fairem Wert und letztem Kurs; Spread wächst mit Volatilität und Lagerbestand. */
export function marketMaker(g, s, volNow) {
  const id = `bot:mm:${s.symbol}`;
  s.book.cancelAllOf(id);
  s.mmInv ??= 0;
  const skew = clamp(s.mmInv / 20_000, -0.004, 0.004);        // zu viel Bestand → Quotes nach unten
  const mid = (0.75 * s.fair + 0.25 * s.last) * (1 - skew);
  const half = Math.max(TICK, mid * (0.0004 + volNow * 0.0012));
  const depthFactor = clamp(0.35 / volNow, 0.4, 1.5);         // in hektischen Phasen dünneres Buch
  for (let i = 0; i < 6; i++) {
    const off = half * (1 + i * 0.8);
    const size = Math.round(lot(mid, rnd(120, 480)) * (1 + i * 0.6) * depthFactor);
    s.book.submit({ ownerId: id, side: 'buy', type: 'limit', qty: size, price: roundTick(mid - off) });
    s.book.submit({ ownerId: id, side: 'sell', type: 'limit', qty: size, price: roundTick(mid + off) });
  }
}

export function noiseTraders(g, s) {
  const n = Math.random() < 0.7 ? 1 + Math.floor(Math.random() * 2) : 0;
  for (let i = 0; i < n; i++) {
    const mis = (s.fair - s.last) / s.last;
    const pBuy = 0.5 + clamp(mis * 40, -0.35, 0.35) + g.macro.sentiment * 0.1;
    g.botOrder(s, 'noise', Math.random() < pBuy ? 'buy' : 'sell', lot(s.last, Math.abs(gauss()) * 60));
  }
}

/** Trendfolger: Rendite der letzten ~6 Kerzen */
export function momentum(g, s) {
  const c = s.candles;
  if (c.length < 8 || Math.random() > 0.35) return;
  const ret = c[c.length - 1].c / c[c.length - 7].c - 1;
  if (Math.abs(ret) < 0.004) return;
  const side = ret > 0 ? 'buy' : 'sell';
  g.botOrder(s, 'momentum', side, lot(s.last, clamp(Math.abs(ret) * 6000, 10, 150)));
}

/** Value-Investor: handelt gegen Abweichungen vom fundamentalen Wert (langsam, geduldig) */
export function value(g, s) {
  if (Math.random() > 0.15) return;
  const v = fundamentalValue(s, g.macro);
  const gap = v / s.last - 1;
  if (Math.abs(gap) < 0.06) return;
  g.botOrder(s, 'value', gap > 0 ? 'buy' : 'sell', lot(s.last, clamp(Math.abs(gap) * 900, 20, 160)));
}

/** Panik & FOMO: verstärken starke Tagesbewegungen bei extremer Stimmung */
export function panic(g, s) {
  const day = s.last / s.prevClose - 1;
  const sent = g.macro.sentiment + (g.macro.sectorMood[s.sector] ?? 0);
  if (day < -0.03 && sent < -0.25 && Math.random() < 0.5) g.botOrder(s, 'panic', 'sell', lot(s.last, rnd(40, 200)));
  if (day > 0.03 && sent > 0.25 && Math.random() < 0.5) g.botOrder(s, 'panic', 'buy', lot(s.last, rnd(40, 200)));
}

/** Institutionelle: großer Elternauftrag (z. B. nach News/Zahlen), in Scheiben pro Tick ausgeführt */
export function institutional(g, s) {
  const job = s.instJob;
  if (!job) {
    // gelegentlich Umschichtung ohne Anlass
    if (Math.random() < 0.0015) startInstitutional(s, Math.random() < 0.5 ? 'buy' : 'sell', rnd(0.5, 1.5));
    return;
  }
  const slice = Math.min(job.remaining, Math.ceil(job.total / job.ticks));
  g.botOrder(s, 'inst', job.side, slice);
  job.remaining -= slice;
  if (job.remaining <= 0) s.instJob = null;
}

/** Startet einen TWAP-Auftrag. strength ~ 1 = normal */
export function startInstitutional(s, side, strength = 1) {
  const total = lot(s.last, 4000 * strength);
  s.instJob = { side, total, remaining: total, ticks: Math.round(rnd(90, 300)) };
}

export function runBots(g, s, volNow, halted) {
  if (halted) { s.book.cancelAllOf(`bot:mm:${s.symbol}`); return; } // Handelsunterbrechung: niemand quotiert
  marketMaker(g, s, volNow);
  noiseTraders(g, s);
  momentum(g, s);
  value(g, s);
  panic(g, s);
  institutional(g, s);
}
