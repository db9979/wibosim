// Marktgesundheit (g.health): kleine Tageskennzahlen, mit denen die Spielleitung die Wirkung der Kursregeln im echten Spiel
// nachmessen kann – ohne Diagnose-Export (Admin → Protokoll & Sicherungen → Betrieb, Karte „Marktgesundheit“; Export-Abschnitt
// marktgesundheit in diagsections.js). Nur messen: nichts hier verändert Kurse, Bestände oder den Zufall.
//
// Je Handelstag eine Zeile (höchstens HEALTH_KEEP Tage, eigener Meta-Eintrag „mktHealth“, nicht im Meta-Schnappschuss):
//   h    Handelsstopps (Volatilitätsunterbrechungen, exchange.js startVola) je Klasse, Reihenfolge KLASSEN
//   hm   davon durch eine marktweite Unterbrechung (alle Werte zugleich), hw  Zahl der marktweiten Unterbrechungen
//   hs   betroffene Werte (verschiedene Symbole mit mindestens einem Stopp)
//   u    Lager des Market Makers je Klasse: [Mittel, größter Wert] von |Lagerabschlag| ÷ Grenze (bots.js mmSkew, mmSkewCap;
//        1 = Abschlag am Anschlag)
//   mmA  Aktien: [Median, größter Wert] von |Bestand| ÷ Aktienzahl – wie die Marktprüfung des Dauerlaufs (test/soak-run.js)
//   gap  Aktien: [Median, Mittel, größter Wert] von |Kurs ÷ innerer Wert − 1| – wie die Marktprüfung des Dauerlaufs
//   jp   große Kurssprünge je Klasse: Minutenrendite der Mitte (Geld/Brief) über JUMP_MIN, ohne Eröffnung und Unterbrechung –
//        Rechenweg wie scripts/abwaertsspirale.mjs (minRetMid); jpx: größter Betrag je Klasse
//   sk   Sprünge des Lagerabschlags je Klasse: |Änderung von mmSkew| je Minute ab SKEW_JUMP_MIN (abwaertsspirale.mjs skewJump);
//        skx: größte Änderung je Klasse
//   llm  [Antworten, Ersatztexte] des Tages aus den Zählern des Sprachmodells (llmhub.js status: ok, fallback); null ohne Modell
// Gespeichert gebündelt alle 5 Minuten (laufender Tag) und sofort zum Handelsschluss.
import { KiSaver } from './kisave.js';
import { mmSkew, mmSkewCap } from './bots.js';
import { BALANCE_TARGETS } from './diagtargets.js';

export const HEALTH_KEEP = 60;
export const HEALTH_VIEW_DAYS = 30;
/** Anlageklassen (Reihenfolge der Listen in einer Zeile) */
export const KLASSEN = ['stock', 'commodity', 'fx', 'bond', 'crypto', 'etf'];
export const KLASSE_LABEL = { stock: 'Aktien', commodity: 'Rohstoffe', fx: 'Devisen', bond: 'Anleihen', crypto: 'Krypto', etf: 'ETFs' };
/**
 * großer Kurssprung: Betrag der Minutenrendite der Mitte ab diesem Anteil. Etwa das Zwei- bis Dreifache des 99,9-%-Quantils
 * nach der Umstellung 0.192 (BALANCING.md 63.3: Aktien 0,56 %, Rohstoffe 0,42 %, ETFs 0,40 %, Anleihen 0,27 %, Devisen 0,08 %).
 * Werte, die rund um die Uhr handeln (Krypto), haben keine Handelsminuten im Sinne der Börse und werden nicht geprüft.
 */
export const JUMP_MIN = { stock: 0.015, commodity: 0.015, fx: 0.0025, bond: 0.0075, etf: 0.01 };
/** Sprung des Lagerabschlags: Änderung um mindestens 0,1 Prozentpunkte in einer Minute (vor 0.192: bis 0,8 Pp., danach ≤ 0,006) */
export const SKEW_JUMP_MIN = 0.001;
const SAMPLE_MS = 60_000;

/**
 * Schwellen der Ampel: grün bis gruen, gelb bis gelb, darüber rot. Ausgerichtet an den Messungen (BALANCING.md 63) und den
 * Marktprüfungen des Dauerlaufs (test/soak-run.js MARKET_LIMITS): Handelsstopps live-ähnlich 1,6 je Tag, Abstand zum
 * inneren Wert über 91 Tage 12 % (Dauerlauf: Warnung ab 15 %, Verstoß ab 30 %), Market Maker Aktien Median 2 % / 8 %,
 * größter Wert 10 % / 30 %; Ersatztexte wie im Diagnose-Ziel llmFallbackPct (diagtargets.js).
 */
export const HEALTH_LIMITS = {
  halts: { gruen: 2, gelb: 4 },
  marktweit: { gruen: 0, gelb: 1 },
  abstand: { gruen: 0.15, gelb: 0.3 },
  lager: { gruen: 0.5, gelb: 0.8 },
  mmMed: { gruen: 0.02, gelb: 0.08 },
  mmMax: { gruen: 0.1, gelb: 0.3 },
  spruenge: { gruen: 5, gelb: 15 },
  skew: { gruen: 2, gelb: 10 },
  ersatz: { gruen: BALANCE_TARGETS.llmFallbackPct.ok[1] / 100, gelb: BALANCE_TARGETS.llmFallbackPct.warn[1] / 100 },
};
/** Tage, über die Zählungen (Stopps, Sprünge, Ersatztexte) für die Ampel gemittelt werden */
export const AMPEL_TAGE = 7;

const ORDER = { offen: 0, gruen: 1, gelb: 2, rot: 3 };
/** Ampel eines Werts: 'offen' (kein Wert) | 'gruen' | 'gelb' | 'rot' */
export function ampel(v, lim) {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'offen';
  return v <= lim.gruen + 1e-12 ? 'gruen' : v <= lim.gelb + 1e-12 ? 'gelb' : 'rot';
}
/** schlechtere zweier Ampeln */
export const worse = (a, b) => (ORDER[b] > ORDER[a] ? b : a);

export const medianOf = (arr) => { const a = arr.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : null; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const rnd = (x, n = 4) => (Number.isFinite(x) ? Math.round(x * 10 ** n) / 10 ** n : null);
const zeros = () => KLASSEN.map(() => 0);

/**
 * Probe der Aktien wie die Marktprüfung des Dauerlaufs (test/soak-run.js sampleMarket): |Kurs ÷ innerer Wert − 1| und
 * |Bestand des Market Makers| ÷ Aktienzahl je gelisteter Aktie
 */
export function stockSample(g) {
  const stocks = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && s.last > 0);
  return {
    mis: stocks.filter((s) => s.fv > 0).map((s) => Math.abs(s.last / s.fv - 1)),
    mm: stocks.filter((s) => s.shares > 0).map((s) => Math.abs(s.mmInv ?? 0) / s.shares),
  };
}

/** Lager des Market Makers je Klasse: [Mittel, größter Wert] von |Lagerabschlag| ÷ Grenze */
export function lagerByKind(g) {
  const by = KLASSEN.map(() => []);
  for (const s of g.stocks.values()) {
    const i = KLASSEN.indexOf(s.kind);
    if (i < 0 || s.delisted || !(s.last > 0)) continue;
    const cap = mmSkewCap(s);
    if (cap > 0) by[i].push(Math.min(1, Math.abs(mmSkew(s)) / cap));
  }
  return by.map((a) => (a.length ? [rnd(mean(a), 3), rnd(Math.max(...a), 3)] : null));
}

const freshCur = () => ({ day: null, h: zeros(), hm: 0, hw: 0, sym: {}, jp: zeros(), jpx: zeros(), sk: zeros(), skx: zeros(), llm: [0, 0] });

export class MarketHealth {
  constructor(g) {
    this.g = g;
    this.saver = new KiSaver({ store: g.store, key: 'mktHealth', snapshot: () => ({ v: 1, days: this.days, cur: this.cur }), delayMs: 5 * 60_000, alive: () => g.health === this });
    const saved = this.saver.load();
    this.days = Array.isArray(saved?.days) ? saved.days.slice(-HEALTH_KEEP) : [];
    this.cur = saved?.cur && Array.isArray(saved.cur.h) && saved.cur.h.length === KLASSEN.length ? { ...freshCur(), ...saved.cur } : freshCur();
    this.prev = new Map();   // Symbol → {mid, k, day, halt} der letzten Minutenprobe (nur im Speicher)
    this.lastSample = 0;
    this.llmSeen = [0, 0];   // Zähler des Sprachmodells beginnen mit jedem Prozess bei 0
  }

  /** Handelsstopp eines Werts (exchange.js startVola, nach dem Start der Unterbrechung) */
  onHalt(s, info) {
    const i = KLASSEN.indexOf(s?.kind);
    if (i < 0) return;
    this.cur.h[i]++;
    if (info?.kind === 'marktweit') this.cur.hm++;
    this.cur.sym[s.symbol] = 1;
    this.saver.mark();
  }

  /** marktweite Unterbrechung (exchange.js #checkMarketHalt) */
  onMarketHalt() { this.cur.hw++; this.saver.mark(); }

  /** je Takt (game.js tick): höchstens einmal je Minute eine Probe (Zeitraffer: jeder Takt) */
  tick(now) {
    const g = this.g;
    const every = g.clock?.turbo ? 0 : SAMPLE_MS;
    if (now - this.lastSample < every) return;
    this.lastSample = now;
    this.#llm();
    if (g.market?.phase !== 'continuous') return;
    const C = this.cur;
    for (const s of g.stocks.values()) {
      if (s.delisted || !(s.last > 0) || s.allDay) continue;
      const i = KLASSEN.indexOf(s.kind);
      if (i < 0) continue;
      const a = s.book?.bestAsk?.(), b = s.book?.bestBid?.();
      const mid = a && b ? (a + b) / 2 : s.last;
      const k = mmSkew(s);
      const p = this.prev.get(s.symbol);
      // nur innerhalb desselben Handelstags (keine Eröffnungslücke) und ohne laufende Unterbrechung
      if (p && p.day === g.day && !s.volaEndsAt && !p.halt && p.mid > 0) {
        const r = Math.abs(Math.log(mid / p.mid));
        if (r >= JUMP_MIN[s.kind]) C.jp[i]++;
        if (r > C.jpx[i]) C.jpx[i] = rnd(r, 5);
      }
      if (p && p.day === g.day) {
        const dk = Math.abs(k - p.k);
        if (dk >= SKEW_JUMP_MIN - 1e-12) C.sk[i]++;
        if (dk > C.skx[i]) C.skx[i] = rnd(dk, 6);
      }
      this.prev.set(s.symbol, { mid, k, day: g.day, halt: !!s.volaEndsAt });
    }
    this.saver.mark();
  }

  /** Antworten und Ersatztexte des Sprachmodells seit der letzten Probe (Neustart: Zähler beginnen bei 0) */
  #llm() {
    let st = null;
    try { st = this.g.llm?.status?.(); } catch { st = null; }
    if (!st?.configured) return;
    const ok = (st.purposes ?? []).reduce((x, p) => x + (p.ok || 0), 0), fb = (st.purposes ?? []).reduce((x, p) => x + (p.fallback || 0), 0);
    const [o0, f0] = this.llmSeen;
    this.cur.llm[0] += ok >= o0 ? ok - o0 : ok;
    this.cur.llm[1] += fb >= f0 ? fb - f0 : fb;
    this.cur.llmOn = true;
    this.llmSeen = [ok, fb];
  }

  /** Zeile des laufenden Tags aus Zählern und aktuellem Stand */
  row(now = Date.now()) {
    const g = this.g, C = this.cur;
    const { mis, mm } = stockSample(g);
    return {
      d: g.day, s: g.season?.n ?? null, ts: now,
      h: [...C.h], hm: C.hm, hw: C.hw, hs: Object.keys(C.sym).length,
      u: lagerByKind(g),
      mmA: [rnd(medianOf(mm), 6), rnd(mm.length ? Math.max(...mm) : null, 6)],
      gap: [rnd(medianOf(mis)), rnd(mean(mis)), rnd(mis.length ? Math.max(...mis) : null)],
      jp: [...C.jp], jpx: [...C.jpx], sk: [...C.sk], skx: [...C.skx],
      llm: C.llmOn ? [...C.llm] : null,
    };
  }

  /** Handelsschluss (game/day.js closeDayRest): Zeile ablegen, Tageszähler neu, sofort speichern */
  dayClose(now = Date.now()) {
    try { this.#llm(); } catch { /* nur Statistik */ }
    const r = this.row(now);
    if (this.days.at(-1)?.d === r.d) this.days[this.days.length - 1] = r; else this.days.push(r);
    if (this.days.length > HEALTH_KEEP) this.days.splice(0, this.days.length - HEALTH_KEEP);
    this.cur = freshCur();
    this.prev.clear();
    this.saver.mark();
    this.saver.saveNow();
    return r;
  }

  saveNow() { this.saver.saveNow(); }

  /** Kennzahlen mit Ampel, Verlauf (älteste zuerst) und heutigem Stand – für Admin-Karte und Diagnose-Export */
  view({ days = HEALTH_VIEW_DAYS, now = Date.now() } = {}) {
    const g = this.g;
    const rows = this.days.slice(-days);
    const heute = this.row(now);
    return {
      tag: g.day, phase: g.market?.phase ?? null, aufbewahrt: HEALTH_KEEP, aufzeichnungAb: this.days[0]?.d ?? null, ampelTage: AMPEL_TAGE,
      klassen: KLASSEN.map((k) => ({ k, label: KLASSE_LABEL[k] })),
      kennzahlen: kennzahlen(rows),
      heute: expand(heute),
      tage: rows.map(expand),
      grenzen: { sprung: JUMP_MIN, abschlagSprung: SKEW_JUMP_MIN },
    };
  }
}

/** Zeile → lesbare Form (Objekte je Klasse) */
export function expand(r) {
  const by = (arr) => Object.fromEntries(KLASSEN.map((k, i) => [k, arr?.[i] ?? null]));
  const sum = (arr) => (arr ?? []).reduce((a, b) => a + (b || 0), 0);
  return {
    tag: r.d, saison: r.s, ts: r.ts,
    stopps: sum(r.h), stoppsEinzeln: sum(r.h) - (r.hm ?? 0), stoppsMarktweit: r.hm ?? 0, marktweit: r.hw ?? 0, betroffeneWerte: r.hs ?? 0, stoppsJeKlasse: by(r.h),
    lager: by(r.u), lagerMax: maxMean(r.u),
    mmAktien: { median: r.mmA?.[0] ?? null, max: r.mmA?.[1] ?? null },
    abstand: { median: r.gap?.[0] ?? null, mittel: r.gap?.[1] ?? null, max: r.gap?.[2] ?? null },
    spruenge: sum(r.jp), spruengeJeKlasse: by(r.jp), groessterSprung: by(r.jpx),
    abschlagSpruenge: sum(r.sk), abschlagSpruengeJeKlasse: by(r.sk), groessterAbschlagSprung: by(r.skx),
    sprachmodell: r.llm ? { antworten: r.llm[0], ersatz: r.llm[1], anteil: r.llm[0] + r.llm[1] ? rnd(r.llm[1] / (r.llm[0] + r.llm[1])) : null } : null,
  };
}
/**
 * größtes Klassenmittel der Lagerauslastung, ohne Krypto: Dort gilt weiter Bestand ÷ 20 000 (bots.js mmSkew, BALANCING.md 63.3),
 * der Abschlag steht schon bei wenigen Dutzend Stück am Anschlag – die Auslastung ist fast immer 100 % und sagt nichts
 */
export const LAGER_OHNE = new Set(['crypto']);
const maxMean = (u) => { const v = (u ?? []).filter((x, i) => x && !LAGER_OHNE.has(KLASSEN[i])).map((x) => x[0]).filter(Number.isFinite); return v.length ? Math.max(...v) : null; };

const TEXT = {
  halts: 'Wie oft ein einzelner Wert kurz angehalten wurde, weil sein Kurs zu schnell lief (Volatilitätsunterbrechung). Ein paar am Tag sind normal, viele heißen: Die Kurse zappeln zu stark.',
  marktweit: 'Alle Werte zugleich angehalten, weil der WIBO-10 stark gefallen ist. Das soll sehr selten sein.',
  abstand: 'Wie weit die Aktienkurse im Mittel (Median) von ihrem inneren Wert entfernt sind. Ein kleiner Abstand ist gewollt; wächst er dauerhaft, finden die Kurse nicht zurück.',
  lager: 'Wie voll das Lager des Market Makers ist: 100 % heißt, sein Preisabschlag steht am Anschlag. Dazu bei Aktien der Bestand im Verhältnis zur Aktienzahl. Krypto zählt nicht mit (eigene Regel, fast immer am Anschlag).',
  spruenge: 'Minuten, in denen die Mitte aus Geld und Brief ungewöhnlich weit gesprungen ist (Aktien ab 1,5 %, Devisen ab 0,25 %). Ohne Eröffnung und Unterbrechungen.',
  skew: 'Minuten, in denen der Preisabschlag des Market Makers um 0,1 Prozentpunkte oder mehr gekippt ist. Seit dem gleitenden Abschlag sollte das kaum vorkommen.',
  ersatz: 'Anteil der Texte, die mit einer Vorlage statt mit dem Sprachmodell entstanden sind (Ausfall, Zeitlimit, Prüfung verworfen).',
};

/** Kennzahlen mit Ampel aus den abgeschlossenen Tagen (älteste zuerst) */
export function kennzahlen(rows) {
  const E = rows.map(expand);
  const last = E.at(-1) ?? null;
  const win = E.slice(-AMPEL_TAGE);
  const avg = (f) => (win.length ? win.reduce((a, r) => a + f(r), 0) / win.length : null);
  const reihe = (f) => E.map((r) => ({ tag: r.tag, wert: f(r) }));
  const L = HEALTH_LIMITS;
  const out = [];
  const add = (key, o) => out.push({ key, ...o, erklaerung: TEXT[key] });
  const basis = `Mittel der letzten ${Math.min(AMPEL_TAGE, win.length) || AMPEL_TAGE} Handelstage`;

  const h = avg((r) => r.stoppsEinzeln);
  add('halts', { label: 'Handelsstopps je Tag', einheit: 'je Tag', wert: rnd(h, 2), ampel: ampel(h, L.halts), basis, grenzen: L.halts, reihe: reihe((r) => r.stoppsEinzeln),
    detail: last ? { jeKlasse: last.stoppsJeKlasse, betroffeneWerte: last.betroffeneWerte } : null });

  const mw = win.length ? win.reduce((a, r) => a + r.marktweit, 0) : null;
  add('marktweit', { label: 'Marktweite Handelsstopps', einheit: 'Anzahl', wert: mw, ampel: ampel(mw, L.marktweit), basis: `Summe der letzten ${Math.min(AMPEL_TAGE, win.length) || AMPEL_TAGE} Handelstage`, grenzen: L.marktweit, reihe: reihe((r) => r.marktweit) });

  const gap = last?.abstand.median ?? null;
  add('abstand', { label: 'Abstand zum inneren Wert (Aktien)', einheit: 'Anteil', wert: gap, ampel: ampel(gap, L.abstand), basis: 'Median am letzten Handelsschluss', grenzen: L.abstand, reihe: reihe((r) => r.abstand.median),
    detail: last ? { mittel: last.abstand.mittel, max: last.abstand.max } : null });

  const lg = last?.lagerMax ?? null, mA = last?.mmAktien ?? {};
  const lagerAmpel = last ? worse(worse(ampel(lg, L.lager), ampel(mA.median, L.mmMed)), ampel(mA.max, L.mmMax)) : 'offen';
  add('lager', { label: 'Lager des Market Makers', einheit: 'Anteil', wert: lg, ampel: lagerAmpel, basis: 'höchstes Klassenmittel am letzten Handelsschluss (ohne Krypto)', grenzen: L.lager, reihe: reihe((r) => r.lagerMax),
    detail: last ? { jeKlasse: last.lager, aktienBestandMedian: mA.median, aktienBestandMax: mA.max, grenzenAktien: { median: L.mmMed, max: L.mmMax } } : null });

  const j = avg((r) => r.spruenge);
  add('spruenge', { label: 'Große Kurssprünge je Tag', einheit: 'je Tag', wert: rnd(j, 2), ampel: ampel(j, L.spruenge), basis, grenzen: L.spruenge, reihe: reihe((r) => r.spruenge),
    detail: last ? { jeKlasse: last.spruengeJeKlasse, groesster: last.groessterSprung } : null });

  const k = avg((r) => r.abschlagSpruenge);
  add('skew', { label: 'Sprünge des Preisabschlags je Tag', einheit: 'je Tag', wert: rnd(k, 2), ampel: ampel(k, L.skew), basis, grenzen: L.skew, reihe: reihe((r) => r.abschlagSpruenge),
    detail: last ? { jeKlasse: last.abschlagSpruengeJeKlasse, groesster: last.groessterAbschlagSprung } : null });

  const lw = win.filter((r) => r.sprachmodell);
  const tot = lw.reduce((a, r) => [a[0] + r.sprachmodell.antworten, a[1] + r.sprachmodell.ersatz], [0, 0]);
  const share = tot[0] + tot[1] ? tot[1] / (tot[0] + tot[1]) : null;
  add('ersatz', { label: 'Ersatztexte statt Sprachmodell', einheit: 'Anteil', wert: rnd(share), ampel: ampel(share, L.ersatz), basis: lw.length ? `Summe der letzten ${win.length} Handelstage` : 'kein Sprachmodell eingerichtet', grenzen: L.ersatz,
    reihe: reihe((r) => r.sprachmodell?.anteil ?? null), detail: lw.length ? { antworten: tot[0], ersatz: tot[1] } : null });
  return out;
}
