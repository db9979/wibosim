// KI-Marktteilnehmer mit unterschiedlichem Verhalten. Alle handeln über das echte Orderbuch –
// außer dem Market Maker nur mit marketable Limit-Orders (IOC, ±1 % Preisschutz).
import { roundTick, TICK } from './orderbook.js';
import { rnd, gauss, clamp } from './util.js';

/** Stückzahl-Skalierung: teure Aktien → weniger Stück */
const lot = (price, base) => Math.max(1, Math.round(base * Math.sqrt(100 / Math.max(5, price))));

export const ARCHETYPES = {
  mm:       { name: 'Market Maker',    desc: 'Stellt laufend An- und Verkaufskurse, verdient am Spread' },
  noise:    { name: 'Privatanleger',   desc: 'Kleine, zufällige Orders mit leichter Tendenz zur Stimmung' },
  momentum: { name: 'Trendfolger',     desc: 'Kauft steigende, verkauft fallende Kurse' },
  value:    { name: 'Value-Investor',  desc: 'Kauft deutlich unter, verkauft deutlich über dem inneren Wert' },
  panic:    { name: 'Panik & FOMO',    desc: 'Verkauft in Angst-Phasen, kauft bei Euphorie' },
  inst:     { name: 'Institutionelle', desc: 'Große Aufträge, zeitlich gestreckt und unregelmäßig ausgeführt' },
};

/** Mitte, um die der Market Maker quotiert: fairer Wert, Market Impact und Lagerbestand */
function mmMid(s) {
  const skew = clamp(s.mmInv / 20_000, -0.004, 0.004);
  return s.fair * Math.exp(s.imp ?? 0) * (1 - skew);
}

/**
 * Market Maker: quotiert nur neu, wenn sich die Mitte spürbar bewegt hat oder Quotes aufgebraucht sind –
 * so behält er seine Zeitpriorität. Der Spread wächst mit Volatilität und „toxischem“ Spielerflow.
 */
export function marketMaker(g, s, volNow) {
  const id = `bot:mm:${s.symbol}`;
  s.mmInv ??= 0;
  const mid = mmMid(s);
  const half = Math.max(TICK, mid * (0.0004 + volNow * 0.0012)) * (1 + 3 * (s.toxic ?? 0));
  const st = (s.mmState ??= { mid: 0, ticks: 0, half: 0 });
  st.ticks++;
  const live = s.book.countOf(id);
  const moved = Math.abs(mid - st.mid) >= Math.max(TICK, half * 0.3) || Math.abs(half - st.half) > half * 0.3;
  if (live >= 10 && !moved && st.ticks < 20) return;
  s.book.cancelAllOf(id);
  st.mid = mid; st.ticks = 0; st.half = half;
  const depthFactor = clamp(0.35 / volNow, 0.4, 1.5);
  for (let i = 0; i < 6; i++) {
    const off = half * (1 + i * 0.8);
    const size = Math.round(lot(mid, rnd(120, 480)) * (1 + i * 0.6) * depthFactor);
    g.ex.botQuote(s, 'buy', roundTick(mid - off), size);
    g.ex.botQuote(s, 'sell', roundTick(mid + off), size);
  }
}

/** Auktion: der Market Maker stellt eine Orderleiter um seine Mitte (ohne Ausführung bis zum Ausgleich) */
export function auctionLadder(g, s, volNow) {
  const id = `bot:mm:${s.symbol}`;
  s.book.cancelAllOf(id);
  const mid = mmMid(s);
  const half = Math.max(TICK, mid * (0.0008 + volNow * 0.002));
  for (let i = 0; i < 6; i++) {
    const off = half * (1 + i * 0.8);
    const size = Math.round(lot(mid, rnd(200, 600)) * (1 + i * 0.5));
    s.book.addResting({ ownerId: id, side: 'buy', type: 'limit', qty: size, price: roundTick(mid - off) });
    s.book.addResting({ ownerId: id, side: 'sell', type: 'limit', qty: size, price: roundTick(mid + off) });
  }
}

const tickScale = (g) => g.cfg.tickMs / 1000;

export function noiseTraders(g, s) {
  if (Math.random() > 0.7 * tickScale(g)) return;
  const n = 1 + Math.floor(Math.random() * 2);
  for (let i = 0; i < n; i++) {
    const pBuy = 0.5 + g.macro.sentiment * 0.1 + (g.macro.sectorMood[s.sector] ?? 0) * 0.05;
    g.ex.botOrder(s, 'noise', Math.random() < pBuy ? 'buy' : 'sell', lot(s.last, Math.abs(gauss()) * 60));
  }
}

/** Trendfolger: Rendite der letzten ~6 Kerzen */
export function momentum(g, s) {
  const c = s.candles;
  if (c.length < 8 || Math.random() > 0.35 * tickScale(g)) return;
  const ret = c[c.length - 1].c / c[c.length - 7].c - 1;
  if (Math.abs(ret) < 0.004) return;
  g.ex.botOrder(s, 'momentum', ret > 0 ? 'buy' : 'sell', lot(s.last, clamp(Math.abs(ret) * 6000, 10, 150)));
}

/** Value-Investor: handelt gegen große Abweichungen vom inneren Wert (geduldig) */
export function value(g, s) {
  if (Math.random() > 0.15 * tickScale(g) || !s.fv) return;
  const gap = s.fv / s.last - 1;
  if (Math.abs(gap) < 0.08) return;
  g.ex.botOrder(s, 'value', gap > 0 ? 'buy' : 'sell', lot(s.last, clamp(Math.abs(gap) * 900, 20, 160)));
}

/** Panik & FOMO: verstärken starke Tagesbewegungen bei extremer Stimmung */
export function panic(g, s) {
  const day = s.last / s.prevClose - 1;
  const sent = g.macro.sentiment + (g.macro.sectorMood[s.sector] ?? 0);
  const p = 0.5 * tickScale(g);
  if (day < -0.03 && sent < -0.25 && Math.random() < p) g.ex.botOrder(s, 'panic', 'sell', lot(s.last, rnd(40, 200)));
  if (day > 0.03 && sent > 0.25 && Math.random() < p) g.ex.botOrder(s, 'panic', 'buy', lot(s.last, rnd(40, 200)));
}

/** Institutionelle: großer Elternauftrag, unregelmäßig in Scheiben ausgeführt (nicht vorhersagbar) */
export function institutional(g, s) {
  const job = s.instJob;
  if (!job) {
    if (Math.random() < 0.0015 * tickScale(g)) startInstitutional(s, Math.random() < 0.5 ? 'buy' : 'sell', rnd(0.5, 1.5));
    return;
  }
  if (Math.random() < 0.3) return; // zufällige Teilnahme
  const slice = Math.min(job.remaining, Math.ceil((job.total / job.ticks) * rnd(0.5, 1.8)));
  g.ex.botOrder(s, 'inst', job.side, slice);
  job.remaining -= slice;
  if (job.remaining <= 0) s.instJob = null;
}

/** Startet einen gestreckten Auftrag. strength ~ 1 = normal */
export function startInstitutional(s, side, strength = 1) {
  const total = lot(s.last, 4000 * strength);
  s.instJob = { side, total, remaining: total, ticks: Math.round(rnd(90, 300)) };
}

export function runBots(g, s, volNow) {
  marketMaker(g, s, volNow);
  noiseTraders(g, s);
  momentum(g, s);
  value(g, s);
  panic(g, s);
  institutional(g, s);
}
