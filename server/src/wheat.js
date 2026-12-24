// Weizen (WEIZ, Team Märkte): Agrarrohstoff mit eigener Logik.
//
// Preis (log.) = wanderndes Niveau (assets.js) + Zufallsdrift + Ernte + Weltmarkt + Energie − Exportstopp
//  - Saison: Nach der Ernte (Ende Juli) ist Weizen am Spotmarkt reichlich und billig; bis zum Frühsommer steigt er um die
//    Lagerkosten (rund 7 %), mit der neuen Ernte fällt er wieder. Gehandelt wird ein Terminkontrakt: Dieser planbare
//    Verlauf ist eingepreist und bewegt den Kurs nicht (BALANCING.md 68).
//  - Ernte: Wetter in der Wachstumszeit (März bis Juli) verschiebt die Ernteprognose. Der Markt preist sie umso stärker
//    ein, je näher die Ernte rückt; mit dem Erntebericht wird sie zur Ernte des Jahres, deren Wirkung über das folgende
//    Jahr langsam ausläuft (Lager, Einfuhren). Eine Missernte (−4 %) hebt den Preis um rund 10 %.
//  - Weltmarkt: fiktive Ausfuhrstopps, Rekordernten oder Schädlinge anderswo – Angebotsschocks, die über Wochen abklingen.
//  - Energie: Dünger und Diesel – teures Öl und Gas verteuern Weizen etwas.
//  - Agrarpolitik (Gesetze aus world.js): Exportstopp senkt den Inlandspreis (Landwirte unzufrieden), die staatliche
//    Getreidereserve dämpft Ernte- und Weltmarktschocks.
// Rückwirkung (über Assets.ext().wheat, nur Abweichung vom saisonüblichen Preis): Lebensmittelpreise in der Inflation,
// Gewinne von Konsum-/Lebensmittelwerten (begrenzt) und die Stimmung der Landbevölkerung (kleiner Haken in population.js).
// Auf Wirtschaft und Bevölkerung wirkt nur die Abweichung vom wandernden Niveau; sie kehrt zurück – keine Dauer-Einbahnstraße.
import { clamp, gauss, rnd } from './util.js';
import { MONTHS } from './assets.js';

export const WHEAT = 'WEIZ';
export const WHEAT_BASE = 218;
export const HARVEST = 0.58;            // Stelle im Jahr (≈ Ende Juli)
const GROW0 = 0.17, GROW1 = 0.56;      // Wachstumszeit (März … Mitte Juli): Wetter wirkt auf die Ernteprognose
const ELAST = 2.5;                      // Preis (log.) je Ernteabweichung (log.)
const CROP_HL = 0.5;                    // Halbwertszeit der Erntewirkung nach dem Erntebericht (Erntejahre)
const r3 = (x) => Math.round(x * 1000) / 1000;
const pick = (a) => a[Math.floor(Math.random() * a.length)];

/** Saisonanteil (log.): nach der Ernte −3,5 %, steigt bis kurz vor der Ernte auf +3,5 %, fällt in der Erntezeit zurück (Jahresmittel 0) */
export function wheatSeason(phase) {
  const h = (((phase - HARVEST) % 1) + 1) % 1;          // 0 = Ernte, 1 = nächste Ernte
  if (h < 0.88) return 0.08 * (h - 0.5) + 0.0048;
  return 0.0352 - (0.0704 * (h - 0.88)) / 0.12;
}
/** Gewicht, mit dem die Ernteprognose schon im Preis steckt (0 direkt nach der Ernte … 1 zur Ernte) */
export function forecastWeight(phase) {
  const h = (((phase - HARVEST) % 1) + 1) % 1;
  return clamp((h - 0.5) / 0.5, 0, 1) ** 1.5;
}
export const growing = (phase) => phase >= GROW0 && phase < GROW1;
/** Liegt die Erntezeit auf dem Weg von ph0 nach ph1 (vorwärts, über den Jahreswechsel)? Stillstand zählt nicht. */
export function crossedHarvest(ph0, ph1) {
  const fwd = (x) => (((x % 1) + 1) % 1);
  const step = fwd(ph1 - ph0), toHarvest = fwd(HARVEST - ph0);
  return step > 1e-9 && step < 0.9 && toHarvest > 1e-9 && toHarvest <= step;
}

// fiktive Ereignisse – Wetter in Wiborien während der Wachstumszeit (fc: Ernteprognose log., + = kleinere Ernte)
const WEATHER = [
  { title: 'Dürre in den Kornkammern Wiboriens: Felder vertrocknen, die Ernteprognose sinkt deutlich', fc: 0.035 },
  { title: 'Spätfrost über der Wiborischen Tiefebene schädigt die Wintersaat', fc: 0.02 },
  { title: 'Starkregen und Hagel: Landwirte melden Schäden an den Weizenfeldern', fc: 0.02 },
  { title: 'Ideales Wachstumswetter: Agrarverband erwartet eine überdurchschnittliche Weizenernte', fc: -0.025 },
  { title: 'Warmer, feuchter Frühling – Felder in Wiborien stehen so gut wie seit Jahren nicht', fc: -0.02 },
];
// fiktive Ereignisse am Weltmarkt (supply: log. Angebotsschock, + = knapper/teurer; klingt mit rund 1,5 Spielmonaten Halbwertszeit ab)
const WORLD = [
  { title: 'Getreide-Exportland Velmora verhängt einen Ausfuhrstopp für Weizen – Weltmarktpreise steigen', supply: 0.09 },
  { title: 'Heuschreckenplage in Ostkandrien vernichtet Teile der Ernte', supply: 0.07 },
  { title: 'Rekordernte in Kandrien drückt die Weltmarktpreise für Weizen', supply: -0.08 },
  { title: 'Velmora hebt Ausfuhrbeschränkungen auf – mehr Weizen auf dem Weltmarkt', supply: -0.07 },
  { title: 'Hafenstreik in Südmarken: Getreideschiffe stecken fest', supply: 0.05 },
];

export class Wheat {
  constructor(g) { this.g = g; }
  get cfg() { return this.g.cfg; }
  get s() { return this.g.stocks.get(WHEAT); }
  /** Zustand (im Makrozustand gespeichert; ältere Spielstände bekommen ihn beim ersten Zugriff) */
  state() { return (this.g.macro.wheat ??= { crop: 0, fc: 0, supply: 0, day: this.g.day, ph: null, lastHarvestDay: null, lastCrop: null, history: [] }); }
  lawActive(key) { return this.g.assets?.lawActive?.(key) ?? false; }
  phase() {
    const clock = this.g.clock;
    return this.g.assets.phaseAt(clock && !clock.turbo ? null : this.state().day);
  }
  /**
   * Handelstage je Erntejahr: im Turbo ein Spieljahr, sonst folgt die Saison dem Kalender (wie beim Gas) – ein Jahr hat
   * dann rund 261 Handelstage, auch wenn ein Spieljahr für Zinsen und Renditen kürzer gerechnet wird
   */
  cycleDays() { const c = this.g.clock; return c && !c.turbo ? 261 : this.cfg.daysPerYear; }
  /** Getreidereserve dämpft Ernte- und Weltmarktschocks */
  buffer() { return this.lawActive('grainres') ? 0.6 : 1; }

  /** Anteil am inneren Wert (log., ohne Niveau und Drift). Die Saison steckt im Terminaufschlag (BALANCING.md 68), nicht im Kurs. */
  term(ext = null) {
    const m = ext ?? { oil: 0, gas: 0 };
    const shocks = this.#plan(this.state().w ?? forecastWeight(this.phase()));
    return shocks + 0.12 * (m.oil ?? 0) + 0.06 * (m.gas ?? 0) - (this.lawActive('grainexp') ? 0.08 : 0);
  }

  /** Ernte-, Prognose- und Weltmarktanteil (log.) beim Gewicht w der Prognose (je Handelstag, newDay) */
  #plan(w) { const st = this.state(); return (st.crop * (1 - w) + st.fc * ELAST * w + st.supply) * this.buffer(); }

  /** Abweichung vom wandernden Niveau (log., begrenzt) – für Inflation, Branchen und Bevölkerung */
  dev() {
    const s = this.s;
    if (!s?.fv) return 0;
    return clamp(this.g.assets.dev(WHEAT), -0.6, 0.6);
  }
  /** Haken für die Landbevölkerung (population.js): gute Erzeugerpreise heben die Stimmung leicht, der Exportstopp drückt */
  landMood() {
    return clamp(0.25 * this.dev(), -0.08, 0.08) - (this.lawActive('grainexp') ? 0.04 : 0);
  }

  /** Ein Handelstag weiter: Schocks klingen ab, Erntebericht beim Überschreiten der Erntezeit, gelegentlich Ereignisse */
  newDay() {
    const g = this.g, st = this.state(), Y = this.cfg.daysPerYear, L = this.cycleDays();
    const dt = Math.min(L, Math.max(0, g.day - st.day));
    if (!dt) return;
    const ph0 = st.ph ?? this.phase();
    g.econ.revalue(() => {
      // Planbares (Auslaufen der Ernte, wachsendes Gewicht der Prognose) gleicht das Niveau aus, nur Neues bewegt den Kurs
      const t0 = this.#plan(st.w ?? forecastWeight(ph0));
      st.day = g.day;
      st.crop *= Math.exp((-Math.LN2 * dt) / (L * CROP_HL));
      st.supply *= Math.exp((-Math.LN2 * dt) / Math.max(3, Y / 8));   // Halbwertszeit rund 1,5 Spielmonate
      st.w = forecastWeight(this.phase());
      if (this.s) g.assets.lift(this.s, t0 - this.#plan(st.w));
      // kleine wetterbedingte Schwankung der Prognose in der Wachstumszeit (über die ganze Wachstumszeit rund ±3 %)
      if (growing(this.phase())) st.fc = clamp(st.fc + 0.03 * Math.sqrt(dt / ((GROW1 - GROW0) * L)) * gauss(), -0.12, 0.15);
    });
    const ph1 = this.phase();
    st.ph = ph1;
    if (crossedHarvest(ph0, ph1)) this.harvest();
    const n = this.cfg.mktWheatEvents ?? 4;
    if (n > 0 && Math.random() < (n * dt) / Y) this.event();
    st.history.push({ day: g.day, crop: r3(st.crop), fc: r3(st.fc) });
    if (st.history.length > 120) st.history.splice(0, st.history.length - 120);
  }

  /** Erntebericht: Prognose (plus Überraschung) wird zur Ernte des Jahres */
  harvest() {
    const g = this.g, st = this.state();
    const actual = clamp(st.fc + 0.012 * gauss(), -0.12, 0.15);
    g.causes?.set('Weizen: Erntebericht');
    g.econ.revalue(() => { st.crop = actual * ELAST; st.fc = 0; st.lastHarvestDay = g.day; st.lastCrop = r3(-actual); });
    const pct = Math.round(-actual * 1000) / 10;
    const how = pct >= 2 ? 'überdurchschnittlich' : pct <= -2 ? 'schwach' : 'durchschnittlich';
    const txt = `Erntebericht: Die Weizenernte in Wiborien fällt ${how} aus (${pct > 0 ? '+' : pct < 0 ? '−' : '±'}${String(Math.abs(pct)).replace('.', ',')} % ggü. dem Mittel)${pct <= -2 ? ' – Weizen wird teurer' : pct >= 2 ? ' – Weizen wird billiger' : ''}`;
    this.#news(txt, pct <= -2 ? ['consumer'] : []);
    g.econ.bumpVol(this.s, 1.8);
    return actual;
  }

  /** Wetter (in der Wachstumszeit) oder Weltmarkt-Ereignis */
  event(ev = null) {
    const g = this.g, s = this.s;
    if (!s || s.delisted) return null;
    const st = this.state();
    ev ??= growing(this.phase()) && Math.random() < 0.65 ? pick(WEATHER) : pick(WORLD);
    g.causes?.set(`Weizen: ${ev.title}`);
    g.econ.revalue(() => {
      if (ev.fc) st.fc = clamp(st.fc + ev.fc * rnd(0.7, 1.3), -0.12, 0.15);
      if (ev.supply) st.supply = clamp(st.supply + ev.supply * rnd(0.7, 1.3), -0.3, 0.3);
    });
    g.econ.bumpVol(s, 1.6);
    this.#news(ev.title, (ev.fc ?? ev.supply) > 0 ? ['consumer'] : []);
    return ev;
  }

  #news(title, sectors) {
    const g = this.g;
    g.addNews({ id: `weiz-${g.clock.now()}-${Math.floor(Math.random() * 1e4)}`, title, source: 'Agrarmärkte', real: false, sentiment: 0, sectors, symbol: WHEAT, affected: [WHEAT], ts: g.clock.now() }, false);
    g.log('macro', title);
  }

  /** Lage am Weizenmarkt für Anzeige, Hilfe und Agenten */
  info(hist = 60) {
    const st = this.state(), ph = this.phase(), Y = this.cycleDays();
    const h = (((ph - HARVEST) % 1) + 1) % 1;
    const stage = growing(ph) ? 'Wachstum' : h < 0.12 ? 'Ernte & Einlagerung' : ph < GROW0 || ph >= 0.85 ? 'Winterruhe' : 'Aussaat';
    return {
      month: MONTHS[Math.floor(ph * 12) % 12], stage, growing: growing(ph), cycle: r3(h),
      season: Math.exp(wheatSeason(ph)) - 1,
      forecast: -st.fc, forecastWeight: forecastWeight(ph), crop: st.lastCrop, cropEffect: Math.exp(st.crop * this.buffer()) - 1, forecastEffect: Math.exp(st.fc * ELAST * this.buffer()) - 1,
      world: Math.exp(st.supply * this.buffer()) - 1, nextHarvestIn: Math.max(0, Math.round((1 - h) * Y)),
      dev: this.dev(), exportStop: this.lawActive('grainexp'), reserve: this.lawActive('grainres'),
      history: hist ? st.history.slice(-hist) : [],
    };
  }
}
