// Weitere Anlageklassen: Staatsanleihen mit konstanter Laufzeit (Zinskurve), Rohstoffe und US-Dollar.
// Alle Instrumente werden über dasselbe Orderbuch gehandelt wie Aktien (Market Maker, Auktionen, Leerverkauf).
// Ihr „innerer Wert“ folgt der Makrolage: Anleihen der Zinskurve, Öl der Konjunktur und Angebotsschocks,
// Gold Realzins und Angst, der Dollar der Zinsdifferenz. Umgekehrt wirken Öl und Dollar auf Inflation,
// Wachstum und Unternehmensgewinne; der Risikoaufschlag aus dem Staatshaushalt verteuert Kredite.
import { INFL_TARGET, TREND_GDP } from './world.js';
import { gauss, clamp, rnd, fmt } from './util.js';

export const ASSET_CLASSES = { stock: 'Aktien', bond: 'Anleihen', commodity: 'Rohstoffe', fx: 'Devisen', crypto: 'Krypto' };

// price: Startkurs (Anleihen werden beim Start aus der Zinskurve bewertet) · shares: Größe für Markttiefe/Leihe
// pullDays/misSd: wie eng der Kurs dem inneren Wert folgt · vol: Basisvolatilität p. a.
export const INSTRUMENTS = [
  { symbol: 'WIB2',  kind: 'bond', name: 'Wiborien-Anleihe 2 J.', maturity: 2, coupon: 2.75, price: 100, shares: 6e8, vol: 0.018, pullDays: 0.3, misSd: 0.002,
    desc: 'Staatsanleihe der Republik Wiborien mit konstanter Restlaufzeit von 2 Jahren. Kurs in € je 100 € Nennwert, Kupon 2,75 % p. a. (vierteljährlich).' },
  { symbol: 'WIB10', kind: 'bond', name: 'Wiborien-Anleihe 10 J.', maturity: 10, coupon: 3.0, price: 100, shares: 6e8, vol: 0.065, pullDays: 0.3, misSd: 0.004,
    desc: 'Staatsanleihe der Republik Wiborien mit konstanter Restlaufzeit von 10 Jahren. Kurs in € je 100 € Nennwert, Kupon 3,0 % p. a. (vierteljährlich).' },
  { symbol: 'OEL',   kind: 'commodity', name: 'Rohöl (1 Barrel)', price: 72.4, shares: 4e8, vol: 0.34, pullDays: 2, misSd: 0.04,
    desc: 'Rohöl-Kontrakt, Preis in € je Barrel. Folgt der Weltkonjunktur und Förderentscheidungen des (fiktiven) Petrolia-Kartells. Teures Öl treibt die Inflation und belastet Auto, Industrie und Handel.' },
  { symbol: 'GOLD',  kind: 'commodity', name: 'Gold (10 g)', price: 742.0, shares: 6e7, vol: 0.16, pullDays: 3, misSd: 0.03,
    desc: 'Gold, Preis in € je 10 Gramm. Sicherer Hafen: steigt bei Angst, fallenden Realzinsen und Zweifeln an den Staatsfinanzen.' },
  { symbol: 'USD',   kind: 'fx', name: 'US-Dollar (100 $)', price: 92.5, shares: 5e8, vol: 0.08, pullDays: 3, misSd: 0.015,
    desc: 'Preis von 100 US-Dollar in Euro. Steigt, wenn der Euro schwächer wird – etwa bei sinkender Zinsdifferenz. Ein teurer Dollar hilft Exporteuren und erhöht die Inflation.' },
  // Krypto: rund um die Uhr handelbar (auch nachts und am Wochenende), keine Auktionen, keine Leerverkäufe, kein innerer Wert
  // im klassischen Sinn – der Kurs folgt Stimmung, Hype, Nachrichten und der Zinslage. corridorMult: breitere Preiskorridore.
  { symbol: 'WIBC',  kind: 'crypto', name: 'WiboCoin', price: 418.0, shares: 2.1e7, vol: 0.85, pullDays: 1.5, misSd: 0.1, corridorMult: 2.5, noShort: true, allDay: true,
    desc: 'Fiktive Kryptowährung mit begrenzter Menge (21 Mio. Coins). Rund um die Uhr handelbar, auch wenn die Börse geschlossen ist. Keine Zinsen, keine Dividende, keine Leerverkäufe – der Kurs lebt von Stimmung, Hype und Nachrichten und schwankt sehr stark.' },
];
const BASE = Object.fromEntries(INSTRUMENTS.map((i) => [i.symbol, i.price]));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
// fiktive Krypto-Ereignisse (size: log. Hype-Schub)
const CRYPTO_EVENTS = [
  { title: 'Zahlungsdienst Fintaxo akzeptiert WiboCoin – Kurs springt', size: 0.25, sectors: ['banks'] },
  { title: 'Großanleger „Nordlicht Capital“ steigt mit Millionenbetrag bei WiboCoin ein', size: 0.3 },
  { title: 'Krypto-Börse „CoinHafen“ meldet Hackerangriff – WiboCoin unter Druck', size: -0.35 },
  { title: 'Finanzaufsicht prüft strengere Regeln für Kryptowährungen', size: -0.2 },
  { title: 'WiboCoin-Halbierung: Neue Coins werden ab sofort nur noch halb so schnell ausgegeben', size: 0.18 },
  { title: 'Influencer-Hype: WiboCoin trendet in sozialen Netzwerken', size: 0.22 },
  { title: 'Großer WiboCoin-Fonds muss Anteile zurücknehmen – Notverkäufe', size: -0.28 },
  { title: 'Zentralbank warnt vor Spekulation mit Kryptowährungen', size: -0.12 },
];
export const FOREIGN_RATE = 3.5;     // Zinsniveau im Ausland (langfristiger Mittelwert)
const CURVE_POINTS = [0.25, 1, 2, 3, 5, 7, 10, 20, 30];

/** Startzustand je Instrument (wird mit dem Spielstand gespeichert) */
export function initAsset(s, day) {
  if (s.kind === 'bond') return { couponStart: day };
  if (s.kind === 'crypto') return { drift: 0, hype: 0 };
  return { drift: 0, supply: 0 };
}

/** Rendite (in %) für eine Laufzeit T in Jahren – Nelson-Siegel-artig zwischen Leitzins und langfristigem Niveau */
export function yieldAt(T, ctx) {
  const k = 1.5;
  const f = (1 - Math.exp(-T / k)) / (T / k);
  const long = ctx.longNeutral;
  return long + (ctx.rateEff - long) * f + 0.15 * Math.sqrt(T) + ctx.risk * Math.min(1, T / 5) + 0.12 * ctx.sentiment;
}

/** Sauberer Anleihekurs je 100 Nennwert bei vierteljährlichem Kupon */
export function bondPrice(coupon, T, y) {
  const n = Math.round(T * 4), c = coupon / 4, r = y / 400;
  let pv = 0;
  for (let i = 1; i <= n; i++) pv += c / (1 + r) ** i;
  return pv + 100 / (1 + r) ** n;
}

export class Assets {
  constructor(g) { this.g = g; this.foreignRate = FOREIGN_RATE; }
  get cfg() { return this.g.cfg; }
  list() { return [...this.g.stocks.values()].filter((s) => s.kind !== 'stock'); }
  get(sym) { return this.g.stocks.get(sym); }

  /** Makrogrößen, die für alle Bewertungen gelten */
  curveCtx(base) {
    const m = this.g.macro;
    const pub = m.published ?? m;
    const infExp = 0.6 * pub.inflation + 0.4 * INFL_TARGET;
    return {
      rateEff: base.rateEff, risk: base.risk ?? 0, sentiment: m.sentiment,
      longNeutral: 0.6 + infExp, inflation: pub.inflation,
    };
  }

  /** Innerer Wert eines Nicht-Aktien-Instruments */
  value(s, ctx) {
    const c = this.curveCtx(ctx);
    const a = s.asset ?? {};
    const m = this.g.macro;
    if (s.kind === 'bond') {
      const y = yieldAt(s.maturity, c);
      const accrued = (s.coupon / 4) * clamp((this.g.day - (a.couponStart ?? this.g.day)) / ctx.quarterDays, 0, 1);
      return bondPrice(s.coupon, s.maturity, y) + accrued;
    }
    const realRate = c.rateEff - c.inflation;
    let ln = Math.log(BASE[s.symbol]) + (a.drift ?? 0);
    if (s.symbol === 'OEL') ln += 0.1 * (m.gdp - TREND_GDP) + 0.06 * m.sentiment + (a.supply ?? 0);
    else if (s.symbol === 'GOLD') ln += -0.08 * (realRate - 0.5) - 0.05 * m.sentiment + 0.1 * c.risk;
    else if (s.symbol === 'USD') ln += 0.04 * (this.foreignRate - c.rateEff - (FOREIGN_RATE - 2.5)) + 0.05 * c.risk;
    else if (s.kind === 'crypto') ln += (a.hype ?? 0) + 0.3 * m.sentiment - 0.06 * (c.rateEff - 2.5) + 0.15 * c.risk;
    return Math.exp(ln);
  }

  /** Außenwirtschaftliche Größen für Makro und Unternehmensgewinne (log. Abweichung vom Startniveau, geglättet über den inneren Wert) */
  ext() {
    const o = this.get('OEL'), u = this.get('USD');
    return {
      oil: o?.fv ? clamp(Math.log(o.fv / BASE.OEL), -1, 1) : 0,
      usd: u?.fv ? clamp(Math.log(u.fv / BASE.USD), -0.5, 0.5) : 0,
      risk: this.g.gov?.riskPremium() ?? 0,
    };
  }

  /** Langsame Zufallsbewegungen und abklingende Angebotsschocks (dt in Handelstagen) */
  step(dtDays) {
    for (const s of this.list()) this.stepOne(s, dtDays);
    const k = Math.LN2 / 120;
    this.foreignRate += k * (FOREIGN_RATE - this.foreignRate) * dtDays + 0.25 * Math.sqrt(dtDays / 21) * gauss() * 0.3;
    this.foreignRate = clamp(this.foreignRate, 0, 8);
  }

  /** Zufallsbewegung eines einzelnen Instruments */
  stepOne(s, dtDays) {
    const ou = (x, hl, sd) => {
      const k = Math.LN2 / hl;
      return x * Math.exp(-k * dtDays) + sd * Math.sqrt(2 * k * dtDays) * gauss();
    };
    {
      if (s.kind === 'bond') return;
      const a = (s.asset ??= initAsset(s, this.g.day));
      const sd = { OEL: 0.12, GOLD: 0.08, USD: 0.04 }[s.symbol] ?? (s.kind === 'crypto' ? 0.35 : 0.05);
      a.drift = ou(a.drift ?? 0, s.kind === 'crypto' ? 40 : 60, sd);
      if (a.supply) a.supply *= Math.exp((-Math.LN2 * dtDays) / 30);
      if (a.hype) a.hype *= Math.exp((-Math.LN2 * dtDays) / 6);      // Hype verfliegt (Halbwertszeit ~6 Handelstage)
    }
  }

  /** Vorbörse: Kupons, Förderentscheidungen */
  newDay() {
    this.g.causes?.set('Rohstoffe & Devisen: Marktlage');
    const g = this.g, cfg = this.cfg;
    for (const s of this.list()) {
      if (s.kind !== 'bond') continue;
      s.asset ??= initAsset(s, g.day);
      if (g.day - s.asset.couponStart >= cfg.quarterDays) {
        s.asset.couponStart = g.day;
        g.ex.exDividend(s, Math.round((s.coupon / 4) * 100) / 100, 'Kupon');
      }
    }
    // Ölkartell: im Mittel etwa zwei Entscheidungen je Spieljahr
    if (Math.random() < 2 / cfg.daysPerYear) this.oilShock(rnd(0.08, 0.22) * (Math.random() < 0.55 ? 1 : -1));
    // Krypto: etwa sechs große Ereignisse je Spieljahr
    if (Math.random() < 6 / cfg.daysPerYear) this.cryptoEvent();
  }

  /** Krypto-Ereignis (fiktiv): Hype-Schub nach oben oder unten */
  cryptoEvent(ev = null) {
    const g = this.g, s = this.get('WIBC');
    if (!s) return null;
    ev ??= pick(CRYPTO_EVENTS);
    g.causes?.set(`Krypto: ${ev.title}`);
    this.hype(s, ev.size * rnd(0.7, 1.3));
    g.addNews({ id: `crypto-${Date.now()}-${Math.floor(Math.random() * 1e4)}`, title: ev.title, source: 'Kryptomarkt', real: false, sentiment: 0, sectors: ev.sectors ?? [], symbol: 'WIBC', affected: ['WIBC'], ts: Date.now() }, false);
    g.log('macro', ev.title);
    return ev;
  }
  /** Hype verschieben (log. Größe) – Nachrichten, Ereignisse */
  hype(s, size) {
    this.g.econ.revalue(() => { s.asset ??= initAsset(s, this.g.day); s.asset.hype = clamp((s.asset.hype ?? 0) + size, -1.5, 1.5); });
    this.g.econ.bumpVol(s, 1 + Math.min(3, Math.abs(size) * 8));
  }

  /** Angebotsschock beim Öl (log. Größe, + = knapper/teurer) */
  oilShock(size, reason) {
    const g = this.g, s = this.get('OEL');
    if (!s) return;
    g.econ.revalue(() => { s.asset.supply = (s.asset.supply ?? 0) + size; });
    g.econ.bumpVol(s, 2.5);
    const txt = reason ?? (size > 0
      ? `Petrolia-Kartell kürzt die Fördermenge – Ölpreis springt (Angebot −${Math.round(size * 20)} %)`
      : `Petrolia-Kartell weitet die Förderung aus – Ölpreis gibt nach`);
    g.addNews({ id: `oil-${Date.now()}`, title: txt, source: 'Rohstoffmärkte', real: false, sentiment: 0, sectors: ['energy'], symbol: 'OEL', affected: ['OEL'], ts: Date.now() }, false);
    g.log('macro', txt);
    g.econ.cascade('energy', size > 0 ? -size * 0.25 : -size * 0.15, 'Energiepreise');
  }

  /** Zinskurve für die Anzeige */
  curve() {
    const c = this.curveCtx(this.g.econ.ctx());
    const points = CURVE_POINTS.map((T) => ({ T, y: T === 0.25 ? this.g.macro.rate : yieldAt(T, c) }));
    const y2 = yieldAt(2, c), y10 = yieldAt(10, c);
    return {
      points, y2, y10, spread: y10 - y2, inverted: y10 < y2, foreignRate: this.foreignRate,
      riskPremium: c.risk, longNeutral: c.longNeutral,
    };
  }

  /** Kennzahlen je Instrument für Ticker/Detailansicht */
  info(s) {
    if (s.kind === 'bond') {
      const c = this.curveCtx(this.g.econ.ctx());
      const accrued = (s.coupon / 4) * clamp((this.g.day - (s.asset?.couponStart ?? this.g.day)) / this.cfg.quarterDays, 0, 1);
      // Rendite aus dem Marktkurs (Newton), nicht aus dem inneren Wert
      const clean = s.last - accrued;
      let y = yieldAt(s.maturity, c);
      for (let i = 0; i < 20; i++) {
        const p = bondPrice(s.coupon, s.maturity, y), d = (bondPrice(s.coupon, s.maturity, y + 0.01) - p) / 0.01;
        if (!d) break;
        y -= (p - clean) / d;
      }
      const dur = (bondPrice(s.coupon, s.maturity, y - 0.01) - bondPrice(s.coupon, s.maturity, y + 0.01)) / (0.02 * clean) * 100;
      return {
        kind: 'bond', maturity: s.maturity, coupon: s.coupon, yield: y, accrued, cleanPrice: clean, duration: dur,
        nextCouponIn: Math.max(0, this.cfg.quarterDays - (this.g.day - (s.asset?.couponStart ?? this.g.day))),
      };
    }
    return { kind: s.kind, base: BASE[s.symbol], changeFromStart: (s.last / BASE[s.symbol] - 1) * 100 };
  }

  /** Startkurse der Anleihen aus der Zinskurve (nur beim allerersten Start) */
  seed() {
    for (const s of this.list()) {
      if (s.kind !== 'bond' || s.seeded) continue;
      const v = Math.round(this.value(s, this.g.econ.ctx()) * 100) / 100;
      Object.assign(s, { fair: v, last: v, prevClose: v, close: v, open: v, high: v, low: v, refAuction: v, seeded: true });
    }
  }

  describeMove(s) { return `${s.name}: ${fmt(s.last)} €`; }
}
