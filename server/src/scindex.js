// Einkaufsindizes der Lieferkette (docs/LIEFERKETTE.md Abschnitt 2.3): je Vorproduktgruppe die relative Preisabweichung
// vom Bezugspreis (0 = üblich, +0,2 = 20 % teurer), gemeinsam für Spielerfirmen und (ab Abschnitt 8) Computerfirmen.
//
//   own ← own · a + s · z            Mittelwert-Rückkehr mit Halbwertszeit, s so gewählt, dass die Schwankung σ bleibt
//   shk ← shk · 0,5^(1/30) + Sprung  Engpässe seltener und heftiger, Überangebote häufiger und milder – Mittel 0
//   rss ← rss · 0,5^(1/20)           Impulse aus echten Meldungen (Abschnitt 8.3, kommt später)
//   x   = clamp(own + shk + rss + Kopplung, −0,5, +0,8)
//
// Preise wirken linear in x, damit der Erwartungswert der Kosten genau dem Bezugspreis entspricht. Der Terminpreis
// (forward) ist der erwartete Preis – es gibt keine sichere Wette. Stufe 0 legt die Indizes an, lässt sie aber flach
// (Einstellung firmScPrices aus); Stufe 1 schaltet sie ein. Fester Zufall aus hrand (kein Math.random).
import { hash32, hrand } from './npcproducts.js';
import * as SR from './scrules.js';

const r6 = (x) => Math.round(x * 1e6) / 1e6;
const HIST_N = 60;

export class ScIndex {
  constructor(g, saved) {
    this.g = g;
    const st = saved && typeof saved === 'object' ? saved : {};
    this.st = {
      v: 1,
      seed: Number.isFinite(st.seed) ? st.seed : hash32(`einkaufsindex|${g?.season?.n ?? 1}|${g?.day ?? 0}`),
      day: Number.isFinite(st.day) ? st.day : null,
      own: { ...(st.own ?? {}) }, shk: { ...(st.shk ?? {}) }, rss: { ...(st.rss ?? {}) },
      netz: st.netz && typeof st.netz === 'object' ? { ...st.netz } : { season: null, x: 0 },
      jumps: Array.isArray(st.jumps) ? st.jumps.slice(0, 12) : [],
      hist: st.hist && typeof st.hist === 'object' ? { ...st.hist } : {},   // Stufe 1: je Index die letzten 60 Tageswerte (Anzeige)
    };
    for (const k of SR.DYN_INDICES) { this.st.own[k] ??= 0; this.st.shk[k] ??= 0; this.st.rss[k] ??= 0; }
  }
  get on() { return this.g?.cfg?.firmScPrices === true; }
  /** Standardnormalverteilt aus festem Zufall (Box-Muller) */
  normal(...parts) {
    const u1 = hrand(this.st.seed, 'n1', ...parts) + 1e-12, u2 = hrand(this.st.seed, 'n2', ...parts);
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }
  /** ein Handelstag (vor dem Firmentakt, nach assets.step); aus: alle Indizes bleiben bei 0 */
  day(day = this.g?.day ?? 0) {
    const st = this.st;
    if (st.day === day) return;
    st.day = day;
    if (!this.on) {
      for (const k of SR.DYN_INDICES) { st.own[k] = 0; st.shk[k] = 0; st.rss[k] = 0; }
      st.netz = { season: this.g?.season?.n ?? null, x: 0 };
      return;
    }
    this.step(day, Math.max(1, Number(this.g?.cfg?.quarterDays ?? 21)));
    const season = this.g?.season?.n ?? 1;
    if (st.netz.season !== season) st.netz = { season, x: r6((hrand(st.seed, 'netz', season) - 0.5) * 2 * SR.INDICES.netz.season) };
    for (const k of [...SR.DYN_INDICES, 'netz']) st.hist[k] = [...(st.hist[k] ?? []), Math.round(this.x(k) * 1000) / 1000].slice(-HIST_N);
  }
  /** Fortschreibung um einen Tag (rein im Zustand; Tests rufen das direkt) */
  step(day, qd = 21) {
    const st = this.st;
    const ks = SR.decay(SR.SHOCK_HL), kr = SR.decay(SR.RSS_HL);
    for (const k of SR.DYN_INDICES) {
      const p = SR.INDICES[k];
      const a = SR.decay(p.hl);
      st.own[k] = r6(st.own[k] * a + p.sd * Math.sqrt(1 - a * a) * this.normal(k, day));
      const u = hrand(st.seed, 'sprung', k, day);
      let j = 0;
      if (u < p.pUp / qd) j = p.up; else if (u < (p.pUp + p.pDn) / qd) j = -p.dn;
      st.shk[k] = r6(st.shk[k] * ks + j);
      st.rss[k] = r6(st.rss[k] * kr);
      if (j) st.jumps = [{ day, k, j: r6(j) }, ...st.jumps].slice(0, 12);
    }
  }
  /** Teil ohne Kopplung */
  raw(k) { return (this.st.own[k] ?? 0) + (this.st.shk[k] ?? 0) + (this.st.rss[k] ?? 0); }
  /** relative Preisabweichung eines Index (null bei reinen Anzeige-Indizes mit via) */
  x(k) {
    const p = SR.INDICES[k];
    if (!p || p.via) return null;
    if (k === 'netz') return this.st.netz?.x ?? 0;
    const c = p.couple ? p.couple.k * this.raw(p.couple.to) : 0;
    return SR.xOf(this.raw(k) + c);
  }
  /** erwarteter Preisfaktor in h Handelstagen (linear; ohne Kappung): 1 + own·a^h + shk·0,5^(h/30) + rss·0,5^(h/20) */
  forward(k, h = 0) {
    const p = SR.INDICES[k];
    if (!p || p.via) return 1;
    if (k === 'netz') return 1 + (this.st.netz?.x ?? 0);
    const part = (id) => (this.st.own[id] ?? 0) * SR.decay(SR.INDICES[id].hl) ** h + (this.st.shk[id] ?? 0) * 0.5 ** (h / SR.SHOCK_HL) + (this.st.rss[id] ?? 0) * 0.5 ** (h / SR.RSS_HL);
    return 1 + part(k) + (p.couple ? p.couple.k * part(p.couple.to) : 0);
  }
  /**
   * mittlerer Terminpreis über die nächsten h Handelstage (Rahmenvertrag, Abschnitt 4.4): der erwartete Durchschnittspreis
   * der Laufzeit – so ist ein Rahmenvertrag im Mittel weder billiger noch teurer als der Tagespreis.
   */
  avgForward(k, h = 21) {
    const n = Math.max(1, Math.round(h));
    let a = 0;
    for (let d = 1; d <= n; d++) a += this.forward(k, d);
    return a / n;
  }
  /** Spielleitung: Indexsprung setzen (scIndexAdmin, Testbetrieb) – läuft wie ein Sprung mit Halbwertszeit 30 Tage ab */
  jump(k, j) {
    const p = SR.INDICES[k];
    if (!p?.hl) throw new Error('Unbekannter Einkaufsindex');
    const v = Number(j);
    if (!Number.isFinite(v) || Math.abs(v) > 1) throw new Error('Sprung zwischen −1 und +1');
    this.st.shk[k] = r6((this.st.shk[k] ?? 0) + v);
    this.st.jumps = [{ day: this.g?.day ?? 0, k, j: r6(v), admin: true }, ...this.st.jumps].slice(0, 12);
    return { k, x: this.x(k) };
  }
  /** Anzeige (scIndexView, Admin) */
  view() {
    return {
      on: this.on, day: this.st.day,
      list: Object.entries(SR.INDICES).map(([id, p]) => ({ id, label: p.label, via: p.via ?? null, x: this.x(id), q: p.via ? null : r6(this.forward(id, Number(this.g?.cfg?.quarterDays ?? 21)) - 1), hist: p.via ? [] : (this.st.hist?.[id] ?? []).slice(-HIST_N) })),
      jumps: this.st.jumps.slice(0, 6),
    };
  }
  snapshot() { return this.st; }
}
