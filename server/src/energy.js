// Energielage Wiboriens: echte Strom- und Gasdaten (energydata.js) setzen langsam die Richtung für Energie-, Versorger-
// und Industriewerte, den Gaspreis und die Stimmung der Bevölkerung.
//
// 1. Kennzahlen → Abweichung vom saisonalen Normal (nicht der absolute Wert), je Komponente begrenzt auf ±1,5:
//      p Strompreis   ln(Preis / Normal) / 0,5     (+65 % über Normal ≙ +1)
//      g Gasverbrauch (Verbrauch / Normal − 1) / 0,12
//      l Stromverbrauch (Verbrauch / Normal − 1) / 0,05
//      r Anteil Erneuerbare (Prozentpunkte über Normal) / 10
//      s Speicherlücke (Prozentpunkte unter Vorjahr bzw. Mittel der Vorjahre) / 15
//    Veraltete Daten verlieren ihr Gewicht schrittweise (keine Daten → neutral, Spiel läuft mit seinem eigenen Modell).
//    Dazu kleine Spielschwankungen (Ornstein-Uhlenbeck, ±0,1) – nur solange echte Daten vorliegen.
// 2. Energieindex Wiborien = 100 + 20 · Druck, Druck = 0,4 p + 0,25 g + 0,15 l − 0,1 r + 0,1 s (100 = normal).
// 3. Ziel je Wert = Σ Empfindlichkeit · Komponente × Stärke (leicht 0,5 · spürbar 1 · stark 1,6), begrenzt auf ±5 % × Stärke
//    (höchstens ±8 %); Erdgas (GAS) höchstens ±10 % × Stärke (höchstens ±12 %).
// 4. Der eingepreiste Wert nähert sich dem Ziel nur während des fortlaufenden Handels, mit Zeitkonstante 1 Handelstag
//    und höchstens 2 % je Handelstag. Eingepreist wird über econ.revalue (innerer Wert, Ursache „Energielage“); die
//    Kurse selbst entstehen weiter im Orderbuch – Preiskorridore und Auktionen gelten unverändert.
import { settings } from './settings.js';
import { SECTORS } from './world.js';
import { clamp, gauss, uid } from './util.js';

const H = 3_600_000, DAY = 24 * H;
export const STRENGTH = { leicht: 0.5, spuerbar: 1, stark: 1.6 };
export const CAP = 0.05, HARD_CAP = 0.08;
export const GAS_CAP = 0.1, GAS_HARD_CAP = 0.12;
export const MAX_PER_DAY = 0.02;
export const TAU_DAYS = 1;
const COMMIT = 0.0015;          // so viel Änderung sammelt sich, bevor neu bewertet wird
const NOISE_SD = 0.1, NOISE_HL = 0.5;
export const CAUSE = 'Energielage (Strom & Gas)';

/** Empfindlichkeit je Branche (log. Wert je Einheit einer Komponente bei Stärke 1) */
export const SECTOR_SENS = {
  energy:     { p: 0.02, g: 0.006, l: 0.006 },
  utilities:  { p: 0.008, g: 0.006, l: 0.008 },
  materials:  { p: -0.025, g: -0.012, s: -0.006 },
  industry:   { p: -0.014, g: -0.004 },
  auto:       { p: -0.006 },
  consumer:   { p: -0.008, g: -0.006 },
  logistics:  { p: -0.004 },
  realestate: { g: -0.004 },
  tech:       { p: -0.003 },
};
/** einzelne Firmen weichen ab (Erzeugungsmix, Energieintensität) */
export const SYMBOL_SENS = {
  HLIO: { p: 0.025, g: 0.005, l: 0.006 },              // Gas-, Wind- und Solarkraftwerke: verdient an hohen Strompreisen
  NRDW: { p: 0.012, r: 0.02 },                         // Windparks: viel Wind = viel Erzeugung
  SOLR: { p: 0.012, r: 0.015 },                        // Solarparks mit Speichern
  GRNH: { p: -0.006, r: 0.012 },                       // Elektrolyse braucht billigen Überschussstrom
  STWK: { p: 0.012, g: 0.004, l: 0.01 },               // Stadtwerke mit Gaskraftwerken
  WMNT: { p: -0.004, g: 0.008, s: -0.004 },            // Fernwärme aus Gas: mehr Absatz, aber teure Beschaffung
  BRWK: {},                                            // Wasser: kaum energieabhängig
  CHMX: { p: -0.03, g: -0.015, s: -0.008 },            // Chemie: Gas als Rohstoff, Strom für Elektrolysen
  SLBR: { p: -0.028, g: -0.012 },                      // Glasschmelze
  STHL: { p: -0.03, g: -0.006 },                       // Elektrostahl, Walzwerke
  FLDK: { p: -0.012, g: -0.016, s: -0.006 },           // Dünger aus Erdgas
};
/**
 * Erdgas (GAS): hoher Verbrauch macht Gas teurer, teurer Strom zieht Gas mit. Der Füllstand der Speicher wirkt nicht hier,
 * sondern über den Gasspeicher des Spiels (assets.gasTerm), der den Messwert übernimmt – sonst zählte er doppelt.
 */
export const GAS_SENS = { g: 0.04, p: 0.015 };
/** Gewichte des Energieindex */
export const INDEX_W = { p: 0.4, g: 0.25, l: 0.15, r: -0.1, s: 0.1 };
const COMPONENTS = ['p', 'g', 'l', 'r', 's'];
const LABEL = { p: 'Strompreis', g: 'Gasverbrauch', l: 'Stromverbrauch', r: 'Anteil Erneuerbare', s: 'Gasspeicher' };

/** Gewicht nach Alter der Daten: voll bis maxAge, dann linear bis 2·maxAge auf null */
export const freshness = (until, maxAge, now) => (Number.isFinite(until) && until > 0 ? clamp(2 - (now - until) / maxAge, 0, 1) : 0);
const ok = (x) => typeof x === 'number' && Number.isFinite(x);

/**
 * Komponenten und Energieindex aus den Daten (energydata.js). Fehlende Quellen zählen neutral.
 * @returns {{z: Record<string, number>, weights: {power: number, gas: number, storage: number}, pressure: number, index: number, active: boolean}}
 */
export function scores(data, now = Date.now()) {
  const P = data?.power, G = data?.gas, S = data?.storage;
  const wp = freshness(P?.until, 3 * DAY, now), wg = freshness(G?.until, 10 * DAY, now), ws = freshness(S?.until, 5 * DAY, now);
  const z = { p: 0, g: 0, l: 0, r: 0, s: 0 };
  if (ok(P?.price?.now) && ok(P?.price?.normal) && P.price.normal > 0) z.p = clamp(Math.log(Math.max(5, P.price.now) / Math.max(5, P.price.normal)) / 0.5, -1.5, 1.5) * wp;
  if (ok(P?.load?.dev)) z.l = clamp(P.load.dev / 0.05, -1.5, 1.5) * wp;
  if (ok(P?.ren?.dev)) z.r = clamp(P.ren.dev / 10, -1.5, 1.5) * wp;
  if (ok(G?.dev)) z.g = clamp(G.dev / 0.12, -1.5, 1.5) * wg;
  if (ok(S?.dev)) z.s = clamp(-S.dev / 15, -1.5, 1.5) * ws;
  const pressure = pressureOf(z);
  return { z, weights: { power: wp, gas: wg, storage: ws }, pressure, index: indexOf(pressure), active: wp + wg + ws > 0 };
}
export const pressureOf = (z) => clamp(COMPONENTS.reduce((a, k) => a + INDEX_W[k] * (z[k] ?? 0), 0), -1.5, 1.5);
export const indexOf = (pressure) => Math.round((100 + 20 * pressure) * 10) / 10;

/** Empfindlichkeit eines Werts (Firma vor Branche) */
export const sensOf = (s) => SYMBOL_SENS[s.symbol] ?? SECTOR_SENS[s.sector] ?? null;

/** Ziel (log.) je Wert für die Komponenten z und den Stärkefaktor mult – begrenzt */
export function targetsFor(z, stocks, mult) {
  const out = {};
  if (!(mult > 0)) return out;
  const cap = Math.min(CAP * mult, HARD_CAP);
  for (const s of stocks) {
    let sens = null;
    if (s.delisted) continue;               // von der Börse genommen: keine Wirkung, keine Statistik
    if (s.kind === 'stock') sens = sensOf(s);
    else if (s.symbol === 'GAS') sens = GAS_SENS;
    if (!sens) continue;
    let v = 0;
    for (const k of COMPONENTS) v += (sens[k] ?? 0) * (z[k] ?? 0);
    v *= mult;
    const c = s.symbol === 'GAS' ? Math.min(GAS_CAP * mult, GAS_HARD_CAP) : cap;
    v = clamp(v, -c, c);
    if (Math.abs(v) >= 1e-5) out[s.symbol] = v;
  }
  return out;
}

/** Ein Schritt Richtung Ziel: Zeitkonstante TAU_DAYS, höchstens MAX_PER_DAY je Handelstag */
export function approach(cur, target, dtDays) {
  const keys = new Set([...Object.keys(cur), ...Object.keys(target)]);
  const k = 1 - Math.exp(-Math.max(0, dtDays) / TAU_DAYS);
  const maxStep = MAX_PER_DAY * Math.max(0, dtDays);
  const out = {};
  for (const sym of keys) {
    const a = cur[sym] ?? 0, t = target[sym] ?? 0;
    const v = a + clamp((t - a) * k, -maxStep, maxStep);
    if (Math.abs(v) >= 1e-6 || Math.abs(t) >= 1e-6) out[sym] = v;
  }
  return out;
}

const pct = (x, d = 0) => `${(Math.abs(x) * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;
const n0 = (x) => Math.round(x).toLocaleString('de-DE');
const HEATING = (date) => { const m = Number(String(date).slice(5, 7)); return m >= 10 || m <= 3; };

/** Kandidaten für Spielmeldungen (nur fiktive Institutionen, Zahlen aus den echten Daten) */
export function newsCandidates(data, sc, now = Date.now()) {
  const out = [];
  const P = data?.power, G = data?.gas, S = data?.storage, w = sc.weights;
  const month = new Date(now).toISOString().slice(0, 10);
  if (w.gas >= 0.9 && ok(G?.dev) && Math.abs(G.dev) >= 0.12) {
    const up = G.dev > 0;
    out.push({ kind: up ? 'gasHoch' : 'gasTief', mag: Math.abs(sc.z.g), sentiment: up ? -0.3 : 0.2, sectors: ['utilities', 'materials', 'consumer'],
      title: up ? `${HEATING(month) ? 'Kältewelle: ' : ''}Gasverbrauch in Wiborien ${pct(G.dev)} über Normal – Netzagentur mahnt zum Sparen, Chemie und Industrie unter Druck`
        : `${HEATING(month) ? 'Milde Witterung: ' : ''}Gasverbrauch in Wiborien ${pct(G.dev)} unter Normal – Entlastung für Industrie und Haushalte` });
  }
  if (w.power >= 0.9 && ok(P?.price?.now) && ok(P?.price?.normal) && P.price.normal > 0) {
    const r = P.price.now / P.price.normal - 1;
    if (r >= 0.4) out.push({ kind: 'preisHoch', mag: Math.abs(sc.z.p), sentiment: -0.3, sectors: ['energy', 'materials', 'industry'], title: `Strom im Großhandel teuer: ${n0(P.price.now)} €/MWh im Wochenmittel, ${pct(r)} über Normal – Erzeuger verdienen, energieintensive Betriebe leiden` });
    else if (r <= -0.3) out.push({ kind: 'preisTief', mag: Math.abs(sc.z.p), sentiment: 0.2, sectors: ['energy', 'materials', 'industry'], title: `Strom im Großhandel günstig: ${n0(P.price.now)} €/MWh im Wochenmittel, ${pct(r)} unter Normal – Rückenwind für die Industrie` });
  }
  if (w.power >= 0.9 && ok(P?.ren?.dev) && ok(P?.ren?.now) && ok(P?.ren?.normal)) {
    if (P.ren.dev <= -12) out.push({ kind: 'flaute', mag: Math.abs(sc.z.r), sentiment: -0.2, sectors: ['energy'], title: `Dunkelflaute: Wind und Sonne liefern nur ${pct(P.ren.now)} des Stroms in Wiborien (üblich ${pct(P.ren.normal)}) – Gas- und Kohlekraftwerke springen ein` });
    else if (P.ren.dev >= 12) out.push({ kind: 'oekoHoch', mag: Math.abs(sc.z.r), sentiment: 0.2, sectors: ['energy'], title: `Viel Wind und Sonne: Erneuerbare decken ${pct(P.ren.now)} des Stroms in Wiborien (üblich ${pct(P.ren.normal)}) – Windparkbetreiber profitieren` });
  }
  if (w.power >= 0.9 && ok(P?.load?.dev) && Math.abs(P.load.dev) >= 0.05) {
    out.push({ kind: P.load.dev > 0 ? 'lastHoch' : 'lastTief', mag: Math.abs(sc.z.l), sentiment: P.load.dev > 0 ? 0.1 : -0.1, sectors: ['utilities'],
      title: `Stromverbrauch in Wiborien ${pct(P.load.dev, 1)} ${P.load.dev > 0 ? 'über' : 'unter'} Normal – ${P.load.dev > 0 ? 'Netze und Stadtwerke gefordert' : 'Industrie drosselt die Produktion'}` });
  }
  if (w.storage >= 0.9 && ok(S?.dev) && S.dev <= -10) {
    out.push({ kind: 'speicher', mag: Math.abs(sc.z.s), sentiment: -0.2, sectors: ['utilities', 'materials'], title: `Gasspeicher in Wiborien zu ${n0(S.now)} % gefüllt – ${n0(-S.dev)} Prozentpunkte unter ${S.source === 'agsi' ? 'dem Mittel der Vorjahre' : 'dem Vorjahr'}` });
  }
  return out.sort((a, b) => b.mag - a.mag);
}

export class Energy {
  constructor(g, saved) {
    this.g = g;
    const sv = saved ?? {};
    this.applied = sv.applied ?? {};      // eingepreist (log. je Wert) – steckt im inneren Wert
    this.goal = sv.goal ?? { ...this.applied };   // geglätteter Stand, wird bei genug Abstand eingepreist
    this.noise = sv.noise ?? { p: 0, g: 0, l: 0, r: 0, s: 0 };
    this.news = sv.news ?? { at: 0, kinds: {} };
    this.hist = sv.hist ?? [];            // [{ts, index}] – Verlauf des Index (stündlich)
  }
  get cfg() { return settings.energy ?? {}; }
  get mult() { return this.cfg.enabled ? STRENGTH[this.cfg.strength] ?? 1 : 0; }
  snapshot() { return { applied: this.applied, goal: this.goal, noise: this.noise, news: this.news, hist: this.hist.slice(-200) }; }
  /** Daten kommen vom Abruf im Hauptprozess (index.js setzt game.energyFeed); in der Vorjahres-Simulation gibt es keine → neutral */
  data() { return this.g.energyFeed?.data ?? null; }
  now() { return this.g.clock?.now?.() ?? Date.now(); }

  /** Komponenten inklusive Spielschwankung */
  current() {
    const sc = scores(this.data(), Date.now());
    if (!sc.active || !this.cfg.enabled) return { ...sc, zRaw: sc.z };
    const z = {};
    for (const k of COMPONENTS) z[k] = clamp(sc.z[k] + this.noise[k] * Math.min(1, sc.weights[k === 'g' ? 'gas' : k === 's' ? 'storage' : 'power'] * 2), -1.6, 1.6);
    const pressure = pressureOf(z);
    return { ...sc, zRaw: sc.z, z, pressure, index: indexOf(pressure) };
  }

  /** Takt: nur im fortlaufenden Handel bewegt sich der eingepreiste Wert (dtMs echte Zeit) */
  tick(dtMs, continuous) {
    if (!continuous || !(dtMs > 0)) return;
    const dtDays = this.g.clock.dayFraction(dtMs);
    if (!(dtDays > 0)) return;
    // Spielschwankung (Ornstein-Uhlenbeck, Halbwertszeit ½ Handelstag)
    const a = Math.exp((-Math.LN2 * dtDays) / NOISE_HL);
    for (const k of COMPONENTS) this.noise[k] = (this.noise[k] ?? 0) * a + NOISE_SD * Math.sqrt(1 - a * a) * gauss();
    const sc = this.current();
    const target = targetsFor(sc.z, this.g.stocks.values(), this.mult);
    this.goal = approach(this.goal, target, dtDays);
    // Verlauf des Index (höchstens stündlich)
    const t = this.now();
    if (!this.hist.length || t - this.hist.at(-1).ts >= H) { this.hist.push({ ts: t, index: sc.index }); if (this.hist.length > 400) this.hist.splice(0, this.hist.length - 400); }
    // einpreisen, sobald sich genug geändert hat
    let max = 0;
    for (const k of new Set([...Object.keys(this.goal), ...Object.keys(this.applied)])) max = Math.max(max, Math.abs((this.goal[k] ?? 0) - (this.applied[k] ?? 0)));
    if (max >= COMMIT) this.commit();
  }

  /** geglätteten Stand einpreisen (Neubewertung, Ursache „Energielage“) */
  commit() {
    const next = Object.fromEntries(Object.entries(this.goal).filter(([, v]) => Math.abs(v) >= 1e-6));
    const run = () => this.g.econ.revalue(() => { this.applied = next; });
    if (this.g.causes) this.g.causes.with(CAUSE, run); else run();
    this.g.metaDirty = true;
  }

  /** log. Aufschlag für einen Wert (Bewertung, fundamentals.js / assets.js) */
  logOf(symbol) { return this.applied[symbol] ?? 0; }

  /** Energiekosten für die Bevölkerung (−0,5 … +1): teurer Strom und hoher Gasverbrauch drücken die Stimmung */
  costPressure() {
    const m = this.mult;
    if (!m) return 0;
    const sc = scores(this.data(), Date.now());
    return clamp((0.5 * sc.z.p + 0.3 * sc.z.g + 0.2 * sc.z.s) * Math.min(1, m), -0.5, 1);
  }

  /** neue Daten: bei deutlichen Abweichungen eine Spielmeldung (mit Mindestabstand) */
  onData(data) {
    if (!this.cfg.enabled || !this.cfg.news) return null;
    const now = Date.now();
    const sc = scores(data, now);
    if (!sc.active) return null;
    const gap = Math.max(1, this.cfg.newsGapHours ?? 12) * H;
    if (now - (this.news.at ?? 0) < gap) return null;
    // Gasspeicher in Meldungen: dieselbe Zahl wie überall im Spiel (Messwert bzw. Stand beim Angleichen)
    const sv = data?.storage ? this.storageView() : null;
    const shown = sv && sv.source !== 'modell' ? { ...data, storage: { ...data.storage, now: sv.now, dev: sv.dev } } : data;
    for (const c of newsCandidates(shown, sc, now)) {
      const last = this.news.kinds[c.kind];
      // dieselbe Lage höchstens einmal am Tag – es sei denn, sie hat sich deutlich verschärft
      if (last && now - last.at < DAY && c.mag < last.mag * 1.5) continue;
      if (last && now - last.at < 3 * DAY && c.mag <= last.mag) continue;
      this.news = { at: now, kinds: { ...this.news.kinds, [c.kind]: { at: now, mag: Math.round(c.mag * 100) / 100 } } };
      const n = { id: `energie-${c.kind}-${uid(4)}`, title: c.title, source: 'Netzagentur Wiborien', url: null, real: false, sentiment: c.sentiment, sectors: c.sectors.filter((x) => SECTORS[x]), ts: now,
        analysis: { by: 'regeln', topics: {}, sectorImpact: {}, strength: 0, reasons: ['Energielage: Abweichung vom saisonalen Normal – wirkt langsam über den inneren Wert, nicht als Kurssprung'] } };
      // ohne direkten Kursimpuls: die Wirkung läuft schrittweise über die Energielage
      this.g.addNews(n, false);
      this.g.pol?.noteNews?.(c.title);
      this.g.metaDirty = true;
      return n;
    }
    return null;
  }

  /** Wirkung je Branche (Durchschnitt der eingepreisten bzw. angestrebten Werte, in %) */
  #bySector(map) {
    const acc = {};
    for (const s of this.g.stocks.values()) {
      if (s.kind !== 'stock' || s.delisted || !(s.symbol in map)) continue;
      const a = (acc[s.sector] ??= { sum: 0, n: 0 });
      a.sum += map[s.symbol]; a.n++;
    }
    return Object.entries(acc).map(([k, a]) => ({ sector: k, name: SECTORS[k]?.name ?? k, pct: Math.round((Math.exp(a.sum / a.n) - 1) * 1000) / 10 }))
      .filter((x) => Math.abs(x.pct) >= 0.1).sort((a, b) => b.pct - a.pct);
  }

  /** Öffentliche Sicht für die Energie-Karte */
  publicView() {
    const data = this.data();
    const sc = this.current();
    const target = targetsFor(sc.z, this.g.stocks.values(), this.mult);
    const r2 = (x) => Math.round(x * 100) / 100;
    const P = data?.power ?? null, G = data?.gas ?? null, S = data?.storage ?? null;
    return {
      on: !!this.cfg.enabled, strength: this.cfg.strength ?? 'spuerbar', active: sc.active && !!this.cfg.enabled,
      index: sc.index, pressure: r2(sc.pressure), z: Object.fromEntries(COMPONENTS.map((k) => [k, r2(sc.z[k])])), labels: LABEL,
      weights: Object.fromEntries(Object.entries(sc.weights).map(([k, v]) => [k, r2(v)])),
      power: P && { load: P.load, price: P.price, ren: P.ren, mix: P.mix, days: P.days, until: P.until, dates: P.dates },
      gas: G && { now: G.now, normal: G.normal, prev: G.prev, dev: G.dev, kw: G.kw, year: G.year, weeks: G.weeks, until: G.until, normalBy: G.normalBy },
      storage: this.storageView(),
      effects: this.#bySector(this.applied), goals: this.#bySector(target),
      gasPct: Math.round((Math.exp(this.applied.GAS ?? 0) - 1) * 1000) / 10,
      hist: this.hist.slice(-72).map((h) => ({ ts: h.ts, index: h.index })),
      fetchedAt: data?.fetchedAt ?? null,
    };
  }

  /**
   * Gasspeicher für Anzeige und Meldungen: dieselbe Zahl wie im Spiel (assets.storage) – der Messwert, sobald er gilt,
   * sonst das Spielmodell (source 'modell') bzw. der Stand beim Angleichen. Vergleich: Vorjahr bzw. Mittel der Vorjahre
   * aus den Daten, ohne Messwert der übliche Stand des Spielmodells.
   */
  storageView() {
    const a = this.g.assets;
    if (!a?.gasInfo) return null;
    const i = a.gasInfo(0), S = this.data()?.storage ?? null;
    const r1 = (x) => Math.round(x * 10) / 10;
    const now = r1(i.storage * 100), ref = r1(i.norm * 100);
    const measured = i.source !== 'modell';
    return {
      now, ref, dev: r1(now - ref), source: i.source, refLabel: measured ? S?.refLabel ?? 'Vorjahr' : 'üblich (Spielmodell)',
      date: measured ? S?.date ?? null : null, until: measured ? S?.until ?? null : null, origin: measured ? S?.source ?? null : null,
    };
  }

  /** Admin: zusätzlich Einzelwerte und Rohkomponenten */
  adminView() {
    const v = this.publicView();
    const sc = this.current();
    const top = Object.entries(this.applied).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 12)
      .map(([sym, x]) => ({ symbol: sym, pct: Math.round((Math.exp(x) - 1) * 1000) / 10 }));
    const S = this.data()?.storage ?? null;   // Rohdaten der Quelle (Spielleitung), die Anzeige nutzt storageView
    return { ...v, storageRaw: S && { now: S.now, ref: S.ref, dev: S.dev, refLabel: S.refLabel, date: S.date, until: S.until }, zRaw: Object.fromEntries(COMPONENTS.map((k) => [k, Math.round(sc.zRaw[k] * 100) / 100])), top, lastNews: this.news };
  }
}
