// KI-Marktteilnehmer mit unterschiedlichem Verhalten. Alle handeln über das echte Orderbuch –
// außer dem Market Maker nur mit marketable Limit-Orders (IOC, ±1 % Preisschutz).
import { roundTick, tickOf } from './orderbook.js';
import { depthNotional } from './exchange.js';
import { quoteFair } from './offex.js';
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
  arb:      { name: 'Arbitrageure',    desc: 'Kennen den fairen Kurs und nehmen veraltete Limits sofort mit' },
};

/** Mitte, um die der Market Maker quotiert: fairer Wert (Quote-Basis, offex.quoteFair), Market Impact und Lagerbestand */
function mmMid(s) {
  return quoteFair(s) * Math.exp(s.imp ?? 0) * (1 - mmSkew(s));
}

/** Wertarten, deren Lagerabschlag mit der Basisvolatilität schrumpft (BALANCING.md 58) */
const SKEW_BY_VOL = new Set(['commodity', 'fx', 'bond']);

/** Grenze des Lagerabschlags je Wert (Anteil der Mitte); auch für die Messung der Marktgesundheit (markthealth.js) */
export const mmSkewCap = (s) => (SKEW_BY_VOL.has(s.kind) ? 0.004 * clamp((s.vol ?? 0.3) / 0.3, 0.1, 1) : 0.004);

/**
 * Lagerabschlag des Market Makers (Anteil der Mitte): bei Rohstoffen, Devisen und Anleihen höchstens 0,4 % · vol/0,3
 * (mindestens ein Zehntel davon) – ein fester Abschlag von 0,4 % war bei Gold oder Anleihen größer als eine typische
 * Tagesbewegung, und weil die Eröffnungstaxe ihn bisher nicht kannte, entstand daraus jeden Tag eine Lücke, die der
 * Handel wieder zurückgab (BALANCING.md 58).
 */
export function mmSkew(s) {
  const cap = mmSkewCap(s);
  if (s.kind === 'crypto') return clamp((s.mmInv ?? 0) / 20_000, -cap, cap);
  // Abschlag wächst linear mit dem Bestand in Losgrößen (lot: Stückzahlen der Bots wachsen bei billigen Werten mit
  // √(100/Kurs)) und erreicht die Grenze bei MM_SKEW_LOTS_STOCK Losen. Seit Abschnitt 63 auch bei Rohstoffen, Devisen,
  // Anleihen und Indexfonds: Bestand / 20 000 als Anteil erreichte die Grenze schon bei wenigen Dutzend Stück, der Abschlag
  // sprang bei jedem Vorzeichenwechsel des Bestands um die doppelte Grenze (Gold 0,8 %, Anleihen 0,27 % in einer Minute).
  // Grenze (cap) je Klasse unverändert.
  const px = s.last > 0 ? s.last : s.fair > 0 ? s.fair : 100;
  return clamp((cap * (s.mmInv ?? 0)) / Math.sqrt(100 / Math.max(5, px)) / MM_SKEW_LOTS_STOCK, -cap, cap);
}

/**
 * Aktien: Bestand in Losgrößen (bei einem Kurs von 100 € = Stück), bei dem der Lagerabschlag seine Grenze (0,4 %) erreicht
 * (docs/BALANCING.md, Abschnitt 62). Vorher Bestand / 20 000 als Anteil: Die Grenze war schon bei 80 Stück erreicht, der
 * Abschlag sprang also bei jedem Vorzeichenwechsel des Bestands um 0,8 % zwischen −0,4 und +0,4 % – neben dem Kursimpuls
 * der Bots die Hauptquelle des Minutenrauschens. Rohstoffe, Devisen und Anleihen unverändert (Abschnitt 58).
 */
export const MM_SKEW_LOTS_STOCK = 200_000;

/**
 * Market Maker: quotiert nur neu, wenn sich die Mitte spürbar bewegt hat oder Quotes aufgebraucht sind. Beim Neuquotieren
 * bleiben Quotes auf unveränderten Preisstufen liegen – so behält er seine Zeitpriorität, und ein Spieler, der sich an
 * denselben Kurs stellt, steht dahinter (früher verlor der Bot bei jedem Neuquotieren den Platz in der Warteschlange).
 * Der Spread wächst mit Volatilität und „toxischem“ Spielerflow.
 */
export function marketMaker(g, s, volNow) {
  const id = `bot:mm:${s.symbol}`;
  s.mmInv ??= 0;
  const mid = mmMid(s);
  // Unternehmensanleihen: je schlechter das Rating, desto weiter die Quotes (credit.js)
  // Liquidität (s.liq, Small Caps ≈ 0,5): breitere Spanne (∝ 1/√liq) und dünnere Quotes (∝ liq)
  const liq = s.liq ?? 1;
  const TICK = tickOf(mid);   // Kursraster nach Preis (ticksize.js)
  // Krypto (cryptoSpreadScale): engere Spanne – sonst sprang der Schluss jeder Minutenkerze zwischen Geld und Brief (BALANCING.md 27)
  // Aktien: Spanne zur Eröffnung weiter, mittags enger (√ der U-Form, economy.intradayWeight; Abschnitt 60)
  const uK = s.kind === 'stock' ? Math.sqrt(g.econ?.intradayWeight?.() ?? 1) : 1;
  const half = Math.max(TICK, mid * (0.0004 + volNow * 0.0012) * uK * (s.kind === 'crypto' ? g.cfg.cryptoSpreadScale ?? 1 : 1)) * (1 + 3 * (s.toxic ?? 0)) * (s.issuer ? g.credit?.mmWiden(s) ?? 1 : 1) / Math.sqrt(liq);
  const st = (s.mmState ??= { mid: 0, ticks: 0, half: 0 });
  st.ticks++;
  const live = s.book.countOf(id);
  const moved = Math.abs(mid - st.mid) >= Math.max(TICK, half * 0.3) || Math.abs(half - st.half) > half * 0.3;
  if (live >= 10 && !moved && st.ticks < 20) return;
  st.mid = mid; st.ticks = 0; st.half = half;
  const depthFactor = clamp(0.35 / volNow, 0.4, 1.5) * liq;
  const want = [];
  for (let i = 0; i < 6; i++) {
    const off = half * (1 + i * 0.8);
    const size = Math.round(lot(mid, rnd(120, 480)) * (1 + i * 0.6) * depthFactor);
    const bp = roundTick(mid - off), ap = roundTick(mid + off);
    // nie gekreuzt und nie auf derselben Stufe (Rundung an einer Rastergrenze)
    want.push({ side: 'buy', price: bp, size }, { side: 'sell', price: ap > bp ? ap : roundTick(bp + tickOf(bp)), size });
  }
  // Quotes auf gleicher Preisstufe mit nennenswertem Rest behalten (Zeitpriorität), übrige löschen
  for (const o of s.book.openOrdersOf(id)) {
    const w = want.find((x) => !x.kept && x.side === o.side && Math.abs(x.price - o.price) < tickOf(o.price) / 2 && o.filled <= o.qty * 0.7);
    if (w) w.kept = true;
    else s.book.cancel(o.id);
  }
  for (const w of want) if (!w.kept) g.ex.botQuote(s, w.side, w.price, w.size);
}

/** Mindestvorteil, ab dem der Arbitrageur eine veraltete Spielerquote nimmt (Anteil vom fairen Kurs) */
export const ARB_EDGE = 0.0006;

/**
 * Arbitrageur (informierter Händler): kennt den fairen Kurs und nimmt sofort Spieler-Limits, die auf der falschen
 * Seite davon liegen – etwa ein Verkaufslimit unter dem fairen Kurs, nachdem eine Nachricht ihn nach oben geschoben hat.
 * Das ist die adverse Selektion, gegen die sich jeder Market Maker wehren muss: wer seine Quotes nicht schnell genug
 * nachzieht, wird genau dann ausgeführt, wenn es ihm schadet. Bot-Quotes nimmt er nicht gezielt.
 */
export function arbitrage(g, s) {
  const fair = quoteFair(s) * Math.exp(s.imp ?? 0);
  if (!(fair > 0)) return;
  const edge = Math.max(tickOf(fair), fair * ARB_EDGE);
  for (const side of ['buy', 'sell']) {
    const book = side === 'buy' ? s.book.asks : s.book.bids;
    let qty = 0, px = null;
    for (const o of book) {
      if (o.type !== 'limit') continue;
      if (side === 'buy' ? o.price > fair - edge : o.price < fair + edge) break;
      if (String(o.ownerId).startsWith('bot:')) continue;
      qty += o.peak ? o.show : o.qty - o.filled;
      px = o.price;
    }
    if (qty > 0) g.ex.botOrder(s, 'arb', side, qty, px);
  }
}

/** Auktion: der Market Maker stellt eine Orderleiter um seine Mitte (ohne Ausführung bis zum Ausgleich) */
export function auctionLadder(g, s, volNow) {
  const id = `bot:mm:${s.symbol}`;
  s.book.cancelAllOf(id);
  const mid = mmMid(s);
  const liq = s.liq ?? 1;
  const half = Math.max(tickOf(mid), mid * (0.0008 + volNow * 0.002)) * (s.issuer ? g.credit?.mmWiden(s) ?? 1 : 1) / Math.sqrt(liq);
  for (let i = 0; i < 6; i++) {
    const off = half * (1 + i * 0.8);
    const size = Math.max(1, Math.round(lot(mid, rnd(200, 600)) * (1 + i * 0.5) * liq));
    s.book.addResting({ ownerId: id, side: 'buy', type: 'limit', qty: size, price: roundTick(mid - off) });
    s.book.addResting({ ownerId: id, side: 'sell', type: 'limit', qty: size, price: roundTick(mid + off) });
  }
}

const tickScale = (g) => g.cfg.tickMs / 1000;

export function noiseTraders(g, s) {
  if (Math.random() > 0.7 * tickScale(g)) return;
  const n = 1 + Math.floor(Math.random() * 2);
  // Aktien: Umsatz U-förmig über den Tag (Eröffnung und Schluss mehr, mittags weniger; economy.intradayWeight, Abschnitt 60)
  const u = s.kind === 'stock' ? g.econ?.intradayWeight?.() ?? 1 : 1;
  for (let i = 0; i < n; i++) {
    const pBuy = 0.5 + g.macro.sentiment * 0.1 + (g.macro.sectorMood[s.sector] ?? 0) * 0.05;
    g.ex.botOrder(s, 'noise', Math.random() < pBuy ? 'buy' : 'sell', lot(s.last, Math.abs(gauss()) * 60 * u));
  }
}

/**
 * Anteil der Markttiefe je Größeneinheit einer Trendfolger-Order (bei voller Größe 150 also 1,5 %, Kursimpuls ≤ 1,5 Bp.).
 * Höher schaukeln sich Trendfolger und Market Impact in dünnen Werten (WIBC, GOLD, kleine Aktien) zu einer Welle mit
 * 25–40 min Periode auf: Kauf → Impact → Trendsignal → mehr Käufe, bis der abklingende Impact das Signal umdreht.
 */
export const MOM_DEPTH = 1e-4;

/** Trendfolger: Rendite der letzten ~6 Kerzen, Größe nach Signal und Markttiefe */
export function momentum(g, s) {
  const c = s.candles;
  if (c.length < 8 || Math.random() > 0.35 * tickScale(g)) return;
  const ret = c[c.length - 1].c / c[c.length - 7].c - 1;
  if (Math.abs(ret) < 0.004) return;
  const size = clamp(Math.abs(ret) * 6000, 10, 150);
  // höchstens MOM_DEPTH × size der Markttiefe: sonst treibt der eigene (abklingende) Impact das Trendsignal und der
  // Kurs schwingt periodisch (docs/BALANCING.md, Abschnitt 8)
  const cap = (MOM_DEPTH * size * depthNotional(s)) / s.last;
  g.ex.botOrder(s, 'momentum', ret > 0 ? 'buy' : 'sell', Math.min(lot(s.last, size), cap));
}

/** Value-Investor: handelt gegen große Abweichungen vom inneren Wert (geduldig) */
export function value(g, s) {
  if (Math.random() > 0.15 * tickScale(g) || !s.fv) return;
  const gap = s.fv / s.last - 1;
  // Bilanz: unter Buchwert mit solidem Rating greifen sie eher zu, bei Hochzins-Ratings sind sie vorsichtiger
  const cr = s.fund?.cr, bv = s.fund?.bs ? s.fund.bs.eq / s.shares : 0;
  const buyAt = !cr ? 0.08 : cr.n > 9 ? 0.11 : bv > 0 && s.last < bv ? 0.06 : 0.08;
  if (gap > 0 ? gap < buyAt : -gap < 0.08) return;
  g.ex.botOrder(s, 'value', gap > 0 ? 'buy' : 'sell', lot(s.last, clamp(Math.abs(gap) * 900, 20, 160)));
}

/** Panik & FOMO: verstärken starke Tagesbewegungen bei extremer Stimmung */
export function panic(g, s) {
  // Krypto bei geschlossener Börse: Bezugskurs ist der Schluss des letzten Handelstags – übers Wochenende kaufte (oder
  // verkaufte) die Panik sonst ab 3 % Abstand in jedem Takt und hielt den Kurs am Impulsdeckel (+15 %), BALANCING.md 18
  if (s.allDay && g.market.phase !== 'continuous') return;
  const day = s.last / s.prevClose - 1;
  const sent = g.macro.sentiment + (g.macro.sectorMood[s.sector] ?? 0);
  const p = 0.5 * tickScale(g);
  const side = day < -0.03 && sent < -0.25 ? 'sell' : day > 0.03 && sent > 0.25 ? 'buy' : null;
  if (!side || Math.random() >= p) return;
  // Tagesbudget je Wert (Vielfaches der Markttiefe): Im echten 2-s-Takt (rund 15.000 Takte je Handelstag) handelte die
  // Panik sonst ab 3 % Tagesbewegung in jedem Takt und hielt den Kurs bis zum Impulsdeckel (±15 %) – die Ist-Volatilität
  // aller Aktien lag beim Doppelten des Ziels. Mit Budget wirkt sie wie im Zeitraffer: ein begrenzter Schub je Tag.
  const cap = g.cfg.panicDayDepth ?? 0;
  const qty = lot(s.last, rnd(40, 200));
  if (cap > 0) {
    const key = g.day;
    if (s.panicDay?.day !== key) s.panicDay = { day: key, used: 0 };
    if (s.panicDay.used >= cap * depthNotional(s)) return;
    s.panicDay.used += qty * s.last;
  }
  g.ex.botOrder(s, 'panic', side, qty);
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
  const total = Math.max(1, Math.round(lot(s.last, 4000 * strength) * (s.liq ?? 1)));
  s.instJob = { side, total, remaining: total, ticks: Math.round(rnd(90, 300)) };
}

export function runBots(g, s, volNow) {
  arbitrage(g, s);
  marketMaker(g, s, volNow);
  noiseTraders(g, s);
  momentum(g, s);
  value(g, s);
  panic(g, s);
  institutional(g, s);
}
