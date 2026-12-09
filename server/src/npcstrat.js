// Strategie, Vorstand und Lebenszyklus der börsennotierten NPC-Firmen (nicht der Spielerfirmen). BALANCING.md Abschnitt 42.
//
// Jede NPC-Aktie trägt s.strat = { kind, since, why, ceo, phase, plan, ... }:
//  – Strategie (kind): wachstum, sparen, zukauf, dividende, umbau. Sie wirkt begrenzt auf das langfristige Wachstumsziel
//    (f.gT statt fest 3 %, fundamentals.js), die Ausschüttungsquote (s.strat.payK, fundamentals.payoutNow), das
//    Verschuldungsziel (b.levT, credit.js) und den Gewinnpfad (Gewinnwirkungen wie bei Gesetzen in f.policy, Kennung
//    „strat:…“; beim Umbau ein einmaliger Sonderaufwand f.charge im nächsten Quartal). Die Wachstumsziele aller Firmen
//    werden auf den Mittelwert zentriert – die Strategien verteilen Wachstum um, sie erzeugen keins für den ganzen Markt.
//  – Vorstand (ceo): fiktiver Name, Amtsantritt, Stil. Wechsel nach schwachen Quartalen, Herabstufungen, verweigerter
//    Entlastung, langer Amtszeit oder selten ohne Anlass. Danach Unsicherheitsphase (höhere Schwankung, breitere
//    Analystenspanne), oft ein Strategiewechsel und manchmal ein Kassensturz (schwaches Quartal durch Sonderaufwand).
//  – Lebenszyklus (phase): jung, wachstum, reif, niedergang, erneuerung – bewegt sich über mehrere Quartale aus Wachstum,
//    Gewinnentwicklung und Alter; verschiebt das Wachstumsziel und die passenden Strategien.
//  – Spieler: Gegenantrag „Strategiewechsel“ auf der Hauptversammlung (agmsocial.js), verweigerte Entlastung mit großem
//    Stimmenblock erzwingt eine Strategieprüfung (agm.js ruft onDischargeDenied).
//  – Umbau-Fortschritt (Abschnitt 45): s.strat.ub mit den Stufen angekündigt → Sonderaufwand gebucht → erste Wirkung →
//    Ergebnis (Termine aus st.pend und dem nächsten Berichtstag); Zwischenstufen als Ad-hoc-Mitteilung, ohne Spielwirkung.
//  – Wette auf die Wende (Abschnitt 45): Käufe im Niedergang (s.strat.nb, aus game.recordFill) werden beim Wechsel in die
//    Erneuerung gewertet (Saisonziel „wende“, Erfolg „turnaround_bet“). Aktivisten und Vorstandszeugnis: npcactivist.js,
//    npcreview.js (laufen im Takt von newDay).
//
// Zufall: nur aus einem Hash (Symbol, Tag, Zähler, Salz) – die Folge von Math.random bleibt unverändert.
//
// Schnittstelle für andere Module (defensiv importieren):
//   stratOf(s) → Art | null, phaseOf(s) → Phase | null, ceoOf(s) → {name, since} | null, isAcquirer(s) → bool,
//   isTarget(s) → 0..1, requestStrategyChange(g, s, kind, reason) → bool (mit Sperrfrist),
//   triggerCeoChange(g, s, reason) → bool, addOutlookShock(g, s, { dg, quarters, reason }) → bool.
import { SECTORS, NPC_FIRST } from './world.js';
import { hashUnit, hashGauss } from './margins.js';
import { clamp, r2 } from './util.js';
import { RATINGS } from './ratings.js';
import { addPolicyEffect, G_STAR } from './fundamentals.js';

export const KINDS = {
  wachstum: { label: 'Wachstum', dg: 0.012, payK: 0.85, levK: 1.15, eps: -0.02, verb: 'investiert in Wachstum' },
  sparen: { label: 'Sparkurs', dg: -0.006, payK: 1, levK: 0.85, eps: 0.02, verb: 'setzt auf einen Sparkurs' },
  zukauf: { label: 'Zukäufe', dg: 0.004, payK: 0.9, levK: 1.25, eps: 0, verb: 'will durch Zukäufe wachsen' },
  dividende: { label: 'Dividende', dg: -0.008, payK: 1.3, levK: 1, eps: 0, verb: 'schüttet mehr an die Aktionäre aus' },
  umbau: { label: 'Umbau', dg: -0.004, payK: 0.7, levK: 0.9, eps: 0, verb: 'baut das Unternehmen um' },
};
export const PHASES = {
  jung: { label: 'jung', dg: 0.02 },
  wachstum: { label: 'Wachstum', dg: 0.01 },
  reif: { label: 'reif', dg: 0 },
  niedergang: { label: 'Niedergang', dg: -0.015 },
  erneuerung: { label: 'Erneuerung', dg: 0.005 },
};
export const STYLES = {
  macher: { label: 'Macher', pref: 'wachstum' },
  sanierer: { label: 'Sanierer', pref: 'umbau' },
  bewahrer: { label: 'Bewahrer', pref: 'dividende' },
  stratege: { label: 'Stratege', pref: 'zukauf' },
  controller: { label: 'Kostenwächter', pref: 'sparen' },
};
// fiktive Namen (Vornamen teils aus dem Pool der Politik, Nachnamen eigen – keine echten Personen)
const FIRST = [...NPC_FIRST, 'Henrike', 'Ole', 'Clara', 'Jannik', 'Marlene', 'Tarek', 'Vera', 'Bastian', 'Selin', 'Konrad', 'Edda', 'Ruben'];
const LAST = ['Achterberg', 'Wendtland', 'Kluthe', 'Varnhorst', 'Ebeling', 'Saathoff', 'Grauberg', 'Lindemayer', 'Tiedjen', 'Osterkamp', 'Brakemeier', 'Hellwege',
  'Quandtner', 'Rosenau', 'Steinforth', 'Vahlenkamp', 'Wittekind', 'Zeisberg', 'Imhorst', 'Dannacker', 'Feldhagen', 'Mertensen', 'Ostrowski', 'Pahlke'];
const GROWTHY = new Set(['tech', 'pharma', 'health', 'media', 'defense']);
const DEFENSIVE = new Set(['utilities', 'telecom', 'realestate', 'consumer', 'banks']);
const HIST = 8, LOG_MAX = 300;
const pp = (x) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Pp.`;
const pc = (x) => `${(x * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;

const isNpc = (s) => !!s && s.kind === 'stock' && !s.firm && !s.delisted && !!s.fund;
const cfgOf = (g) => g?.cfg ?? {};
const on = (g) => cfgOf(g).npcStrat !== false && !!g?.npcStrat;

// ====================================================================== öffentliche Schnittstelle (ohne Zustand)
/** aktuelle Strategie (Art) oder null */
/** Vorstand für die Mitteilungen (firmpress.js) */
export function pressCeo(s) { const c = !s?.firm ? s?.strat?.ceo : null; return c?.name ? { name: c.name, style: c.style ?? null } : null; }
export function stratOf(s) { return s && !s.firm && s.strat?.kind ? s.strat.kind : null; }
/** Phase im Lebenszyklus oder null */
export function phaseOf(s) { return s && !s.firm && s.strat?.phase ? s.strat.phase : null; }
/** Vorstandsvorsitz {name, since} oder null */
export function ceoOf(s) { const c = !s?.firm ? s?.strat?.ceo : null; return c?.name ? { name: c.name, since: c.since } : null; }
/** gilt als wahrscheinlicher Käufer (Strategie Zukäufe) */
export function isAcquirer(s) {
  const st = !s?.firm ? s?.strat : null;
  if (!st) return false;
  if (st.kind === 'zukauf') return true;
  return false;
}
/** Übernahmekandidat 0..1: Niedergang, Umbau, schwache Note, kleine Firma, Führung im Umbruch */
export function isTarget(s) {
  const st = !s?.firm ? s?.strat : null;
  if (!st || s.delisted) return 0;
  const n = s.fund?.cr?.n ?? 8;
  let x = 0.1;
  if (st.phase === 'niedergang') x += 0.4;
  else if (st.phase === 'erneuerung') x += 0.1;
  if (st.kind === 'umbau') x += 0.15;
  if (n >= 10) x += 0.1;
  if (n >= 13) x += 0.1;
  if (st.unc) x += 0.05;
  if (st.kind === 'zukauf') x -= 0.1;
  return r2(clamp(x, 0, 1));
}
export function requestStrategyChange(g, s, kind, reason) { try { return !!g?.npcStrat?.request(s, kind, reason); } catch { return false; } }
export function triggerCeoChange(g, s, reason) { try { return !!g?.npcStrat?.ceoChange(s, reason); } catch { return false; } }
export function addOutlookShock(g, s, o) { try { return !!g?.npcStrat?.shock(s, o); } catch { return false; } }

// ====================================================================== Kennzahlen
function ttmTrend(f) {
  const q = f?.quarters ?? [];
  if (q.length < 8) return null;
  // bereinigt um angekündigten Sonderaufwand (Umbau, Kassensturz; q.charge): sonst hielt der Aufwand des Umbaus den
  // Trend vier Quartale lang unter der Schwelle, und der Weg aus dem Niedergang in die Erneuerung blieb versperrt
  const adj = (y) => (y.charge < 0 && y.charge > -0.95 ? y.eps / (1 + y.charge) : y.eps);
  const a = q.slice(-4).reduce((x, y) => x + adj(y), 0), b = q.slice(-8, -4).reduce((x, y) => x + adj(y), 0);
  return b > 0 ? clamp(a / b - 1, -1, 2) : a > 0 ? 0.2 : -0.2;
}
/** Gewinntrend relativ zum Markt (Median aller NPC-Firmen): eine Rezession allein ist kein Niedergang */
function relTrend(g, f) {
  const tr = ttmTrend(f);
  if (tr === null) return null;
  const ref = g?.npcStrat?.ref?.tr;
  return Number.isFinite(ref) ? tr - ref : tr;
}
const median = (a) => { const x = a.filter(Number.isFinite).sort((p, q) => p - q); return x.length ? x[Math.floor(x.length / 2)] : null; };
function levRatio(s) {
  const b = s.fund?.bs;
  if (!b || b.bank) return 1;
  const e = (b.ebitdaQ ?? []).reduce((x, y) => x + y, 0);
  const base = s.strat?.levBase ?? b.levT ?? 1;
  if (!(e > 0)) return 2;
  return base > 0.05 ? clamp(b.nd / (base * e), -2, 4) : (b.nd > 0 ? 2 : 0);
}

/** Passung einer Strategie zur Lage 0..1 (auch Grundlage der Fondsstimmen auf der Hauptversammlung) */
export function fitOf(g, s, kind, ctx = {}) {
  const f = s.fund ?? {};
  const n = f.cr?.n ?? 8, hy = n >= 10;
  const gr = f.g ?? s.growth ?? 0.03;
  const ph = ctx.phase ?? s.strat?.phase ?? 'reif';
  const tr = relTrend(g, f) ?? clamp(gr - 0.03, -0.2, 0.3);
  const lr = levRatio(s);
  let cap = 0.02;
  try { cap = g?.credit?.payoutCapacity?.(s) ?? 0.02; } catch { cap = 0.02; }
  const sz = ctx.size ?? 0.5;
  const sec = s.sector;
  let x;
  switch (kind) {
    case 'wachstum': x = 0.35 + 3 * (gr - 0.05) + (ph === 'jung' || ph === 'wachstum' ? 0.25 : ph === 'erneuerung' ? 0.1 : ph === 'niedergang' ? -0.3 : 0) + (GROWTHY.has(sec) ? 0.1 : 0) - (hy ? 0.35 : 0) - Math.max(0, lr - 1.2) * 0.2; break;
    case 'sparen': x = 0.25 + (hy ? 0.4 : 0) + Math.max(0, -tr) * 1.5 + (ph === 'niedergang' ? 0.2 : ph === 'reif' ? 0.05 : 0) + Math.max(0, lr - 1) * 0.3 - Math.max(0, gr - 0.06) * 3; break;
    case 'zukauf': x = 0.2 + cap * 6 + (lr < 0.7 ? 0.2 : 0) + sz * 0.2 + (gr < 0.04 ? 0.1 : 0) + (ph === 'reif' ? 0.1 : 0) - (hy ? 0.5 : 0) - (ph === 'niedergang' ? 0.2 : 0); break;
    case 'dividende': x = 0.25 + (DEFENSIVE.has(sec) ? 0.2 : 0) + (gr < 0.04 ? 0.15 : -Math.max(0, gr - 0.06) * 3) + (n <= 7 ? 0.1 : 0) + cap * 3 + (ph === 'reif' ? 0.1 : 0) - (hy ? 0.4 : 0) - (ph === 'niedergang' ? 0.15 : 0); break;
    case 'umbau': x = 0.12 + (ph === 'niedergang' ? 0.55 : ph === 'reif' && tr < -0.05 ? 0.15 : 0) + Math.max(0, -tr) * 2.5 + (hy ? 0.2 : 0) + (n >= 13 ? 0.2 : 0) - (ph === 'jung' || ph === 'wachstum' ? 0.3 : 0); break;
    default: x = 0;
  }
  return clamp(x, 0, 1);
}

/** kurze deutsche Begründung zur Strategie aus der Lage */
function rationale(s, kind, why = null, g = null) {
  const f = s.fund ?? {};
  const n = f.cr?.n;
  const rt = Number.isFinite(n) && n < 21 ? RATINGS[n] : null;
  const gr = f.g ?? s.growth ?? 0;
  const tr = relTrend(g, f);
  const trTxt = tr === null ? '' : tr >= 0 ? `Gewinnentwicklung ${pc(tr)} besser als der Markt` : `Gewinnentwicklung ${pc(-tr)} schwächer als der Markt`;
  const base = {
    wachstum: `Erwartetes Wachstum ${pc(gr)}${rt ? `, Bonität ${rt}` : ''}: Der Vorstand investiert in Produkte und Kapazitäten. Das kostet kurzfristig Gewinn und erhöht die Schulden, soll aber das Wachstum stützen.`,
    sparen: `${rt && n >= 10 ? `Bonität ${rt} im Hochzinsbereich` : trTxt || 'Druck auf die Marge'}: Kostensenkungen heben den Gewinn bald, Schulden werden abgebaut. Das Wachstum leidet etwas.`,
    zukauf: `Starke Bilanz bei mäßigem Wachstum (${pc(gr)}): Der Vorstand sucht Übernahmen und nimmt dafür mehr Schulden in Kauf.`,
    dividende: `Wenig Wachstum (${pc(gr)})${rt ? `, solide Bonität ${rt}` : ''}: Ein größerer Teil des Gewinns geht an die Aktionäre.`,
    umbau: `${trTxt || 'Schwache Entwicklung'}: Der Vorstand baut das Unternehmen um – mit Sonderaufwand im nächsten Quartal und ungewissem Ergebnis danach.`,
  }[kind] ?? '';
  return why ? `${base} Anlass: ${why}.` : base;
}

// ====================================================================== Modul
export class NpcStrat {
  constructor(g, saved) {
    this.g = g;
    const sv = saved && typeof saved === 'object' ? saved : {};
    this.salt = Number.isFinite(sv.salt) ? sv.salt : Math.floor(hashUnit(`npcstrat|${g?.season?.startedAt ?? 0}|${g?.day ?? 0}`) * 1e9);
    this.log = Array.isArray(sv.log) ? sv.log.slice(0, LOG_MAX) : [];
    this.counts = { strat: 0, ceo: 0, phase: 0, agm: 0, ...(sv.counts ?? {}) };
    this.center = Number.isFinite(sv.center) ? sv.center : 0;
  }
  get cfg() { return this.g.cfg; }
  snapshot() { return { salt: this.salt, log: this.log.slice(0, LOG_MAX), counts: this.counts, center: this.center }; }
  on() { return this.cfg.npcStrat !== false; }
  qDays() { return Math.max(2, Number(this.cfg.quarterDays) || 63); }
  yearDays() { return Math.max(8, Number(this.cfg.daysPerYear) || 252); }
  scale() { return clamp(Number(this.cfg.npcStratScale ?? 1), 0, 2); }
  stocks() { return [...this.g.stocks.values()].filter(isNpc); }
  #rnd(s, tag) { const st = s.strat; return hashUnit(`${this.salt}|${s.symbol}|${this.g.day}|${tag}|${st?.n ?? 0}`); }

  // ---------------------------------------------------------------- Anlegen
  #sizeRank(s) {
    const all = this.stocks().map((x) => x.last * x.shares).sort((a, b) => a - b);
    const v = s.last * s.shares;
    return all.length > 1 ? all.filter((x) => x < v).length / (all.length - 1) : 0.5;
  }
  #name(s, k) {
    const h = `${this.salt}|${s.symbol}|ceo|${k}`;
    const first = FIRST[Math.floor(hashUnit(`${h}|v`) * FIRST.length)];
    const last = LAST[Math.floor(hashUnit(`${h}|n`) * LAST.length)];
    return `${hashUnit(`${h}|t`) < 0.3 ? 'Dr. ' : ''}${first} ${last}`;
  }
  #initialPhase(s) {
    const gr = s.fund?.g ?? s.growth ?? 0.03;
    const yr = Number(s.founded) || 1990;
    const q = this.qDays();
    if (s.ipo && Number.isFinite(s.ipo.day) && this.g.day - s.ipo.day < 4 * q) return 'jung';
    if (gr >= 0.15 && yr >= 2010) return 'jung';
    if (gr >= 0.08) return 'wachstum';
    if (gr <= 0.01 && hashUnit(`${this.salt}|${s.symbol}|ph0`) < 0.6) return 'niedergang';
    return 'reif';
  }
  /** Strategie für eine Aktie ohne Strategie anlegen (Spielstart, alter Spielstand, Börsengang, Abspaltung) */
  ensure(s, { silent = false } = {}) {
    if (!isNpc(s) || s.strat?.kind) return s?.strat ?? null;
    const g = this.g, day = g.day;
    const phase = this.#initialPhase(s);
    const size = this.#sizeRank(s);
    const styleKeys = Object.keys(STYLES);
    const style = styleKeys[Math.floor(hashUnit(`${this.salt}|${s.symbol}|style0`) * styleKeys.length)];
    const st = { v: 1, n: 0, kind: null, since: day, why: '', phase, phaseSince: day, hist: [], ceoHist: [], pend: [], shocks: [], rv: { weak: 0 } };
    st.ceo = { name: this.#name(s, 0), since: Math.round(day - hashUnit(`${this.salt}|${s.symbol}|ten`) * 6 * this.yearDays()), style, n0: s.fund?.cr?.n ?? null };
    s.strat = st;
    let best = 'dividende', bv = -1;
    for (const k of Object.keys(KINDS)) {
      const v = fitOf(g, s, k, { phase, size }) + 0.08 * (hashUnit(`${this.salt}|${s.symbol}|ini|${k}`) - 0.5) + (STYLES[style].pref === k ? 0.05 : 0);
      if (v > bv) { bv = v; best = k; }
    }
    // Umbau zum Start ohne Sonderaufwand (die Firma steckt schon mittendrin)
    st.kind = best;
    st.since = day - Math.round(hashUnit(`${this.salt}|${s.symbol}|since`) * 4 * this.qDays());
    st.why = rationale(s, best, null, g);
    st.levBase = s.fund?.bs && !s.fund.bs.bank ? s.fund.bs.levT : null;
    st.hist.push({ day: st.since, kind: best, why: 'Ausgangslage' });
    this.#fx(s);
    if (!silent) {
      g.chronicle?.add?.(s.symbol, { kind: 'strategy', title: `Strategie: ${KINDS[best].label}`, text: `${st.why} Vorstand: ${st.ceo.name}. Lebenszyklus: ${PHASES[phase].label}.` });
    }
    return st;
  }
  /** alle Aktien prüfen (Laden: still, ohne Kurswirkung) */
  ensureAll({ silent = true } = {}) {
    if (!this.on()) return 0;
    let n = 0;
    for (const s of this.stocks()) if (!s.strat?.kind) { this.ensure(s, { silent }); n++; }
    this.#recenter();
    for (const s of this.stocks()) if (s.strat?.kind) this.#fx(s);
    this.fxCenter = this.#fxKey();
    return n;
  }

  // ---------------------------------------------------------------- Wirkungen
  /** Roh-Verschiebung des Wachstumsziels aus Strategie und Phase (ohne Schocks) */
  #rawDg(s) {
    const st = s.strat;
    return (KINDS[st.kind]?.dg ?? 0) + (PHASES[st.phase]?.dg ?? 0);
  }
  #recenter() {
    const L = this.stocks().filter((s) => s.strat?.kind && KINDS[s.strat.kind]);
    const avg = (a, d) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : d);
    const sc = this.scale();
    this.center = avg(L.map((s) => this.#rawDg(s)), 0);
    // Ausschüttung und Verschuldungsziel ebenfalls im Mittel neutral: Strategien verteilen um, der Markt als Ganzes
    // schüttet nicht weniger aus und verschuldet sich nicht stärker
    this.payC = Math.max(0.5, avg(L.map((s) => 1 + sc * (KINDS[s.strat.kind].payK - 1)), 1));
    this.levC = Math.max(0.5, avg(L.filter((s) => s.fund?.bs && !s.fund.bs.bank).map((s) => 1 + sc * (KINDS[s.strat.kind].levK - 1)), 1));
  }
  /** Kennung der Zentrierung (ändert sie sich, werden alle Firmen neu eingestellt) */
  #fxKey() { return `${r2(this.center * 1e6)}|${r2((this.payC ?? 1) * 1e4)}|${r2((this.levC ?? 1) * 1e4)}`; }
  /** Parameter in Fundamentaldaten und Bilanz schreiben (ohne Kurswirkung – dafür #apply) */
  #fx(s) {
    const st = s.strat, f = s.fund, k = KINDS[st.kind];
    if (!f || !k) return;
    const sc = this.scale();
    const shock = (st.shocks ?? []).reduce((a, x) => a + x.dg, 0);
    f.gT = r2((G_STAR + clamp(sc * (this.#rawDg(s) - this.center), -0.03, 0.04) + clamp(shock, -0.04, 0.04)) * 1e4) / 1e4;
    st.payK = r2((1 + sc * (k.payK - 1)) / (this.payC ?? 1));
    const b = f.bs;
    if (b && !b.bank) {
      st.levBase ??= b.levT;
      if (Number.isFinite(st.levBase)) b.levT = Math.round(st.levBase * clamp((1 + sc * (k.levK - 1)) / (this.levC ?? 1), 0.4, 2) * 1e4) / 1e4;
    }
    st.plan = { gT: f.gT, payK: st.payK, levK: st.levBase > 0 && b && !b.bank ? r2(b.levT / st.levBase) : 1 };
  }
  /** Änderung mit Neubewertung: nur die Differenz des inneren Werts wirkt (eigene Ursache) */
  #apply(s, label, fn) {
    const e = this.g.econ;
    if (!e?.valueOf) { fn(); return; }
    const v0 = e.valueOf(s, e.ctx());
    fn();
    const v1 = e.valueOf(s, e.ctx());
    if (v0 > 0 && v1 > 0 && Math.abs(v1 / v0 - 1) > 1e-6) {
      const c = this.g.causes;
      if (c?.with) c.with(label, () => e.shiftFair(s, v1 / v0)); else e.shiftFair(s, v1 / v0);
    }
    s.fv = v1;
  }
  #news(s, id, title, sentiment = 0, chron = null, pr = null) {
    const g = this.g;
    const nid = `${id}-${g.day}-${s.symbol}-${s.strat?.n ?? 0}`;
    g.addNews?.({ id: nid, title, source: 'Unternehmensmeldung', real: false, sentiment, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
    g.log?.('corporate', title, { symbol: s.symbol });
    if (chron) g.chronicle?.add?.(s.symbol, chron);
    // Mitteilung der Firma (firmpress.js): nur Text, ändert nichts am Spiel
    if (pr) g.firmPress?.release(s, { ...pr, newsId: nid, ceo: pr.ceo ?? pressCeo(s), phase: pr.phase ?? s.strat?.phase, strategy: pr.strategy ?? KINDS[s.strat?.kind]?.label });
  }
  #note(s, type, from, to, why = '') {
    this.log.unshift({ day: this.g.day, sym: s.symbol, type, from: from ?? null, to: to ?? null, why: String(why).slice(0, 120) });
    if (this.log.length > LOG_MAX) this.log.length = LOG_MAX;
    this.counts[type] = (this.counts[type] ?? 0) + 1;
    this.g.metaDirty = true;
  }
  #tellHolders(s, title, text) {
    const g = this.g;
    for (const p of g.players?.values?.() ?? []) {
      if (p.rival || p.banned || !((p.positions?.[s.symbol]?.qty ?? 0) > 0)) continue;
      try { g.notify?.(p.id, { kind: 'corporate', title, text, action: { symbol: s.symbol } }); } catch { /* egal */ }
    }
  }

  // ---------------------------------------------------------------- Strategiewechsel
  /** Strategie wechseln. force: ohne Sperrfrist (Hauptversammlung, neuer Vorstand). Liefert true bei Wechsel. */
  change(s, kind, why, { force = false, by = 'vorstand' } = {}) {
    const g = this.g;
    if (!this.on() || !isNpc(s) || !KINDS[kind]) return false;
    const st = s.strat ?? this.ensure(s);
    if (!st || st.kind === kind) return false;
    const q = this.qDays();
    const cool = Math.max(1, Number(this.cfg.npcStratCooldownQ ?? 3)) * q;
    if (!force && g.day - (st.since ?? -1e9) < cool) return false;
    const from = st.kind;
    const sc = this.scale();
    const label = `Strategiewechsel: ${KINDS[kind].label}`;
    st.n = (st.n ?? 0) + 1;
    this.#apply(s, label, () => {
      st.kind = kind;
      st.since = g.day;
      st.why = rationale(s, kind, why, g);
      st.hist = [{ day: g.day, kind, from, why: String(why ?? '').slice(0, 140), by }, ...(st.hist ?? [])].slice(0, HIST);
      const k = KINDS[kind];
      if (k.eps && sc > 0) addPolicyEffect(s, k.eps * sc, g.day, q, kind === 'wachstum' ? 'strat:Investitionsprogramm' : 'strat:Sparprogramm');
      if (kind === 'wachstum' && sc > 0) st.pend = [...(st.pend ?? []), { day: g.day + 4 * q, eff: -k.eps * sc / (1 + k.eps * sc), label: 'strat:Investitionen tragen Früchte' }];
      if (kind === 'umbau' && sc > 0) {
        const ch = -(0.25 + 0.35 * hashUnit(`${this.salt}|${s.symbol}|${g.day}|charge|${st.n}`));
        s.fund.charge = clamp((s.fund.charge ?? 0) + ch * Math.min(1, sc), -0.9, 0);
        const eff = clamp(0.03 + 0.035 * hashGauss(`${this.salt}|${s.symbol}|${g.day}|umbau|${st.n}`), -0.03, 0.09) * sc;
        st.pend = [...(st.pend ?? []), { day: g.day + 2 * q, eff, label: eff >= 0 ? 'strat:Umbau zahlt sich aus' : 'strat:Umbau enttäuscht', umbau: true }];
        // Umbau-Fortschritt (nur Anzeige und Mitteilungen): angekündigt → Sonderaufwand gebucht → erste Wirkung → Ergebnis
        const ce = Number.isFinite(s.fund.nextEarningsDay) && s.fund.nextEarningsDay > g.day ? s.fund.nextEarningsDay : g.day + q;
        st.ub = { start: g.day, n: st.n, chargePct: r2(-ch * Math.min(1, sc) * 100), chargeExp: ce, chargeDay: null, midExp: ce + q, midDay: null, mid: null, resExp: g.day + 2 * q, resDay: null, eff: null };
      }
      this.#recenter();
      this.#fx(s);
    });
    if (kind === 'umbau') g.econ?.bumpVol?.(s, 1.6);
    this.#note(s, 'strat', from, kind, why);
    const title = `${s.name} ${KINDS[kind].verb}: neue Strategie „${KINDS[kind].label}“ statt „${KINDS[from]?.label ?? from}“${why ? ` (${why})` : ''}`;
    this.#news(s, 'strat', title, kind === 'umbau' ? -0.3 : kind === 'sparen' || kind === 'dividende' ? 0.1 : 0,
      { kind: 'strategy', title: `Neue Strategie: ${KINDS[kind].label}`, text: st.why, data: { from, to: kind } },
      { kind: 'strategy', level: 'pm', facts: { from: KINDS[from]?.label ?? from, to: KINDS[kind].label, reason: why || st.why } });
    this.#tellHolders(s, `${s.symbol}: neue Strategie „${KINDS[kind].label}“`, st.why);
    g.metaDirty = true;
    return true;
  }
  /** Wunsch eines anderen Moduls (Produkte, Ereignisse): mit Sperrfrist */
  request(s, kind, reason) { return this.change(s, kind, reason || 'Lage im Markt', { by: 'ereignis' }); }

  // ---------------------------------------------------------------- Vorstandswechsel
  ceoChange(s, why, { force = false } = {}) {
    const g = this.g;
    if (!this.on() || !isNpc(s)) return false;
    const st = s.strat ?? this.ensure(s);
    if (!st) return false;
    const q = this.qDays();
    if (!force && g.day - (st.ceo?.since ?? -1e9) < 2 * q) return false;
    const old = st.ceo?.name ?? '';
    st.n = (st.n ?? 0) + 1;
    const styleKeys = Object.keys(STYLES);
    // der neue Stil passt eher zur Lage
    let style = styleKeys[Math.floor(this.#rnd(s, 'style') * styleKeys.length)];
    const ph = st.phase;
    if ((s.fund?.cr?.n ?? 8) >= 10 || ph === 'niedergang') style = this.#rnd(s, 'style2') < 0.6 ? 'sanierer' : 'controller';
    let name = this.#name(s, st.n);
    if (name === old) name = this.#name(s, st.n + 97);
    st.ceoHist = [{ day: g.day, name, from: old, why: String(why ?? '').slice(0, 140) }, ...(st.ceoHist ?? [])].slice(0, HIST);
    st.ceo = { name, since: g.day, style, n0: s.fund?.cr?.n ?? null };
    st.rv = { weak: 0 };
    const uq = clamp(Number(this.cfg.npcCeoUncertQ ?? 1.5), 0, 4);
    if (uq > 0) { st.unc = { until: g.day + Math.round(uq * q) }; st.uncK = 1.5; }
    g.econ?.bumpVol?.(s, 1.5);
    this.#note(s, 'ceo', old, name, why);
    const title = `${s.name}: Vorstandswechsel – ${name} folgt auf ${old || 'die bisherige Führung'}${why ? ` (${why})` : ''}`;
    this.#news(s, 'ceo', title, -0.1, { kind: 'ceo', title: `Neuer Vorstandsvorsitz: ${name}`, text: `${name} (${STYLES[style].label}) folgt auf ${old || 'die bisherige Führung'}. Anlass: ${why || 'Nachfolge'}.`, data: { from: old, to: name } },
      { kind: 'ceo', level: 'pm', facts: { oldCeo: old || null, newCeo: name, reason: why || 'Nachfolge' } });
    this.#tellHolders(s, `${s.symbol}: neuer Vorstandsvorsitz`, `${name} folgt auf ${old}. In den nächsten Wochen schwankt die Aktie stärker, die Analysten sind sich uneiniger.`);
    // Kassensturz: neuer Vorstand räumt auf (Sonderaufwand im laufenden Quartal)
    if (!(s.fund.charge < 0) && this.#rnd(s, 'kasse') < 0.4 && this.scale() > 0) {
      s.fund.charge = -(0.15 + 0.3 * this.#rnd(s, 'kasse2')) * Math.min(1, this.scale());
      this.#news(s, 'kasse', `${s.name}: Kassensturz – ${name} kündigt Sonderabschreibungen im laufenden Quartal an`, -0.3,
        { kind: 'ceo', title: 'Kassensturz angekündigt', text: `Sonderaufwand von etwa ${pc(-s.fund.charge)} eines Quartalsgewinns im nächsten Bericht.` },
        { kind: 'kasse', level: 'adhoc', facts: { expChangePct: Math.round(s.fund.charge * 100), reason: `Bestandsaufnahme durch ${name}` } });
    }
    // oft ein Strategiewechsel nach dem Stil der neuen Führung
    // (Stil der neuen Führung, sonst die passendste andere Strategie, wenn sie kaum schlechter passt als die bisherige)
    const pref = STYLES[style].pref;
    const fCur = fitOf(g, s, st.kind);
    const [alt, fAlt] = Object.keys(KINDS).filter((k) => k !== st.kind).map((k) => [k, fitOf(g, s, k)]).sort((a, b) => b[1] - a[1])[0] ?? [];
    const want = pref !== st.kind && fitOf(g, s, pref) >= 0.35 ? pref : fAlt >= fCur - 0.15 ? alt : null;
    if (want && want !== st.kind && this.#rnd(s, 'ceoStrat') < 0.7) this.change(s, want, `neuer Vorstand ${name}`, { force: true, by: 'vorstand' });
    g.metaDirty = true;
    return true;
  }

  // ---------------------------------------------------------------- Schocks anderer Module
  shock(s, o = {}) {
    const g = this.g;
    if (!this.on() || !isNpc(s)) return false;
    const st = s.strat ?? this.ensure(s);
    if (!st) return false;
    const max = clamp(Number(this.cfg.npcOutlookMax ?? 3), 0, 5) / 100;
    const dg = clamp(Number(o.dg) || 0, -max, max);
    if (!dg) return false;
    const quarters = clamp(Math.round(Number(o.quarters) || 2), 1, 8);
    const live = (st.shocks ?? []).filter((x) => x.until > g.day);
    if (live.length >= 3) return false;
    const sum = live.reduce((a, x) => a + x.dg, 0);
    const d = clamp(sum + dg, -0.04, 0.04) - sum;
    if (Math.abs(d) < 1e-4) return false;
    const reason = String(o.reason ?? 'Ausblick').slice(0, 80);
    this.#apply(s, `Ausblick: ${reason}`, () => {
      st.shocks = [...live, { dg: d, until: g.day + quarters * this.qDays(), why: reason }];
      s.fund.g = clamp((s.fund.g ?? 0.03) + d, -0.2, 0.6);
      this.#fx(s);
    });
    g.metaDirty = true;
    return true;
  }

  // ---------------------------------------------------------------- Takt
  /** Bezugswerte des Markts: Median von Gewinntrend und letzter Überraschung (Konjunktur trifft alle, nicht nur den Vorstand) */
  #updateRef() {
    const L = this.stocks(), day = this.g.day;
    this.ref = { day, tr: median(L.map((s) => ttmTrend(s.fund))), su: median(L.filter((s) => day - (s.fund.quarters.at(-1)?.day ?? -1e9) <= this.qDays()).map((s) => s.fund.quarters.at(-1)?.surprise)) };
  }
  /** Vorbörse: fällige Wirkungen, Schocks, Unsicherheitsphase, neue Aktien */
  newDay() {
    if (!this.on()) return;
    const g = this.g, day = g.day;
    let fresh = 0;
    this.#updateRef();
    for (const s of this.stocks()) {
      if (!s.strat?.kind) { this.ensure(s, { silent: false }); fresh++; continue; }
      const st = s.strat;
      // fällige Gewinnwirkungen (Investitionen, Umbau)
      const due = (st.pend ?? []).filter((x) => x.day <= day);
      if (due.length) {
        st.pend = st.pend.filter((x) => x.day > day);
        for (const x of due) {
          this.#apply(s, x.label.replace(/^strat:/, 'Strategie: '), () => addPolicyEffect(s, x.eff, day, this.qDays(), x.label));
          if (x.umbau) {
            st.umbauDone = day; st.umbauEff = x.eff;
            if (st.ub && st.ub.resDay == null) { st.ub.resDay = day; st.ub.eff = r2(x.eff * 1e4) / 1e4; }
            this.#news(s, 'umbau', `${s.name}: ${x.eff >= 0 ? 'Umbau zahlt sich aus' : 'Umbau enttäuscht'} – Gewinnerwartung ${x.eff >= 0 ? '+' : '−'}${pc(Math.abs(x.eff))}`, x.eff >= 0 ? 0.4 : -0.4,
              { kind: 'strategy', title: x.eff >= 0 ? 'Umbau zahlt sich aus' : 'Umbau enttäuscht', text: `Wirkung auf den Gewinn: ${x.eff >= 0 ? '+' : '−'}${pc(Math.abs(x.eff))}` },
              { kind: x.eff >= 0 ? 'umbau_ok' : 'umbau_fail', level: x.eff >= 0 ? 'pm' : 'adhoc', facts: { expChangePct: Math.round(x.eff * 1000) / 10 } });
          }
        }
      }
      // abgelaufene Schocks
      if ((st.shocks ?? []).some((x) => x.until <= day)) this.#apply(s, 'Ausblick normalisiert', () => { st.shocks = st.shocks.filter((x) => x.until > day); this.#fx(s); });
      // Unsicherheitsphase nach Vorstandswechsel: höhere Schwankung
      if (st.unc) {
        if (day > st.unc.until) { delete st.unc; delete st.uncK; } else g.econ?.bumpVol?.(s, clamp(Number(this.cfg.npcCeoUncertVol ?? 1.25), 1, 2));
      }
    }
    // Wachstumsziele zentrieren (Strategien verteilen Wachstum um, erzeugen aber keins für den ganzen Markt)
    this.#recenter();
    if (fresh || this.#fxKey() !== this.fxCenter) {
      for (const s of this.stocks()) if (s.strat?.kind) this.#fx(s);
      this.fxCenter = this.#fxKey();
    }
    // aktivistische Großaktionäre und Vorstandszeugnis (npcactivist.js, npcreview.js) laufen im selben Takt
    try { g.npcAct?.newDay?.(); } catch (e) { console.warn('[aktivisten]', e.message); }
    try { g.npcRev?.newDay?.(); } catch (e) { console.warn('[vorstandszeugnis]', e.message); }
  }

  // ---------------------------------------------------------------- Umbau-Fortschritt (BALANCING.md Abschnitt 45)
  /** Zwischenstufen nach den Quartalszahlen: Sonderaufwand gebucht, danach erste Wirkung (nur Text, ohne Spielwirkung) */
  #umbauStep(s, qq) {
    const st = s.strat, ub = st.ub, g = this.g;
    if (!ub || ub.resDay != null || !(qq?.day >= ub.start)) return;
    const say = this.cfg.npcUmbauTrack !== false;
    if (ub.chargeDay == null) {
      if (!(qq.charge < 0) && qq.day < ub.chargeExp) return;
      ub.chargeDay = qq.day;
      if (qq.charge < 0) ub.chargePct = r2(-qq.charge * 100);
      if (say) this.#ubSay(s, 'umbau_charge', 'Umbau: Sonderaufwand gebucht', `Der Sonderaufwand von etwa ${pc(ub.chargePct / 100)} eines Quartalsgewinns steht in den Zahlen. Erste Wirkung erwartet um Handelstag ${ub.midExp}, Ergebnis um Handelstag ${ub.resExp}.`,
        `Sonderaufwand für den Umbau gebucht`, `Der Sonderaufwand für den Umbau ist mit den Quartalszahlen verbucht (etwa ${pc(ub.chargePct / 100)} eines Quartalsgewinns); über erste Fortschritte berichtet der Vorstand mit den nächsten Zahlen.`);
      return;
    }
    if (ub.midDay != null || qq.day <= ub.chargeDay) return;
    // Zwischenstand: Signal aus der späteren Wirkung mit fester Unschärfe (Hash) – ein Hinweis, keine Gewissheit
    const pend = (st.pend ?? []).find((x) => x.umbau);
    const sig = (pend?.eff ?? 0) + 0.025 * hashGauss(`${this.salt}|${s.symbol}|ubmid|${ub.start}`);
    ub.mid = sig >= 0.025 ? 'plan' : sig >= -0.005 ? 'gemischt' : 'hinter';
    ub.midDay = qq.day;
    const txt = { plan: 'Der Umbau liegt im Plan: erste Einsparungen sind sichtbar.', gemischt: 'Gemischtes Bild: Teile des Umbaus greifen, andere verzögern sich.', hinter: 'Der Umbau liegt hinter dem Plan: die Einsparungen bleiben bisher aus.' }[ub.mid];
    if (say) this.#ubSay(s, 'umbau_mid', `Umbau: erste Wirkung (${{ plan: 'im Plan', gemischt: 'gemischt', hinter: 'hinter Plan' }[ub.mid]})`, `${txt} Ergebnis erwartet um Handelstag ${ub.resExp}.`,
      { plan: 'Umbau im Plan', gemischt: 'Umbau mit gemischtem Zwischenstand', hinter: 'Umbau hinter dem Plan' }[ub.mid], `${txt} Das Ergebnis des Umbaus folgt in den nächsten Wochen.`);
    g.metaDirty = true;
  }
  /** Zwischenmeldung zum Umbau: Chronik und Ad-hoc-Mitteilung, keine Meldung im Nachrichtenstrom (bewegt keine Kurse) */
  #ubSay(s, kind, chronTitle, chronText, headline, summary) {
    const g = this.g;
    g.chronicle?.add?.(s.symbol, { kind: 'strategy', title: chronTitle, text: chronText });
    g.firmPress?.release(s, { kind, level: 'adhoc', facts: { headline, summary }, ceo: pressCeo(s), phase: s.strat?.phase, strategy: KINDS[s.strat?.kind]?.label });
  }
  /** Fortschritt für die Anzeige (Aktienseite, Porträt): vier Stufen mit Tag bzw. erwartetem Tag */
  #umbauView(st) {
    const ub = st.ub, day = this.g.day;
    if (!ub) return null;
    // läuft, solange die Wirkung des Umbaus aussteht (auch wenn ein neuer Vorstand die Strategie inzwischen gewechselt hat)
    const live = ub.resDay == null && (st.pend ?? []).some((x) => x.umbau && x.day >= ub.start);
    if (!live && !(ub.resDay != null && day - ub.resDay <= 2 * this.qDays())) return null;
    const mid = { plan: 'im Plan', gemischt: 'gemischt', hinter: 'hinter Plan' }[ub.mid] ?? null;
    const stages = [
      { key: 'start', label: 'angekündigt', day: ub.start, exp: null, done: true, note: null },
      { key: 'charge', label: 'Sonderaufwand gebucht', day: ub.chargeDay, exp: ub.chargeExp, done: ub.chargeDay != null, note: ub.chargeDay != null && ub.chargePct ? `${pc(ub.chargePct / 100)} eines Quartalsgewinns` : null },
      { key: 'mid', label: 'erste Wirkung', day: ub.midDay, exp: ub.midExp, done: ub.midDay != null, note: mid, skipped: ub.midDay == null && ub.resDay != null },
      { key: 'result', label: 'Ergebnis', day: ub.resDay, exp: ub.resExp, done: ub.resDay != null, note: ub.resDay != null ? `${ub.eff >= 0 ? 'zahlt sich aus' : 'enttäuscht'}: Gewinnerwartung ${ub.eff >= 0 ? '+' : '−'}${pc(Math.abs(ub.eff))}` : null },
    ];
    return { stages, done: ub.resDay != null, ok: ub.resDay != null ? ub.eff >= 0 : null, current: stages.filter((x) => x.done).length };
  }

  // ---------------------------------------------------------------- Wette auf die Wende (Saisonziel und Erfolg)
  /** Ausführung (game.recordFill): Kauf im Hauptdepot während der Niedergangsphase vormerken */
  noteFill(f) {
    if (!f || f.side !== 'buy' || f.account !== f.owner || !['trade', 'auction', 'evening'].includes(f.kind ?? 'trade')) return;
    const s = this.g.stocks.get(f.symbol);
    if (!isNpc(s) || s.strat?.phase !== 'niedergang') return;
    const p = this.g.players.get(f.owner);
    if (!p || p.rival || p.bot) return;
    const nb = (s.strat.nb ??= {});
    if (!nb[f.owner]) {
      const keys = Object.keys(nb);
      if (keys.length >= 300) delete nb[keys[0]];
      nb[f.owner] = { n: this.g.season?.n ?? 0, d: this.g.day };
    }
  }
  /** Phase wechselt von Niedergang zu Erneuerung: wer im Niedergang gekauft hat und noch hält, hat die Wende erwischt */
  #wende(s) {
    const g = this.g, nb = s.strat.nb ?? {};
    let n = 0;
    for (const [pid, e] of Object.entries(nb)) {
      const p = g.players?.get?.(pid);
      if (!p || p.rival || p.banned || e?.n !== g.season?.n || !((p.positions?.[s.symbol]?.qty ?? 0) > 0)) continue;
      const w = p.wende?.n === g.season.n ? p.wende : { n: g.season.n, hits: 0, syms: [] };
      if (w.syms.includes(s.symbol)) continue;
      p.wende = { n: w.n, hits: w.hits + 1, syms: [...w.syms, s.symbol].slice(-10) };
      n++;
      try { g.markDirty?.(p); } catch { /* egal */ }
      try { g.achievements?.onEvent?.(p, 'turnaroundBet', { symbol: s.symbol }); } catch { /* egal */ }
      try { g.notify?.(p.id, { kind: 'corporate', title: `Wette auf die Wende: ${s.symbol}`, text: `${s.name} kommt aus dem Niedergang in die Erneuerung – du hast im Niedergang gekauft und hältst noch.`, action: { symbol: s.symbol } }); } catch { /* egal */ }
    }
    this.counts.wende = (this.counts.wende ?? 0) + n;
    delete s.strat.nb;
  }

  /** nach den Quartalszahlen einer NPC-Aktie (economy.#runFundamentals, nach der Ratingprüfung) */
  onEarnings(s, ev) {
    if (!this.on() || !isNpc(s)) return;
    const st = s.strat ?? this.ensure(s, { silent: true });
    if (!st) return;
    const g = this.g, q = this.qDays(), f = s.fund;
    const qq = ev?.quarter ?? f.quarters.at(-1);
    if (!qq) return;
    // Leistung: schwache Quartale in Folge
    const yAgo = f.quarters.length >= 5 ? f.quarters.at(-5) : null;
    if (!this.ref) this.#updateRef();
    const ref = this.ref ?? {};
    const yoy = yAgo && yAgo.eps > 0 ? qq.eps / yAgo.eps - 1 : null;
    const weak = (qq.surprise ?? 0) - (ref.su ?? 0) < -0.025 || (yoy !== null && yoy - (ref.tr ?? 0) < -0.06);
    st.rv ??= { weak: 0 };
    st.rv.weak = weak ? (st.rv.weak ?? 0) + 1 : 0;
    this.#scanAgm(s);
    this.#umbauStep(s, qq);
    // 1. Vorstand
    const n = f.cr?.n ?? 8;
    const n0 = st.ceo?.n0 ?? n;
    const tenureY = (g.day - (st.ceo?.since ?? g.day)) / this.yearDays();
    const maxY = clamp(Number(this.cfg.npcCeoTenureY ?? 8), 2, 20);
    let p = clamp(Number(this.cfg.npcCeoRandomQ ?? 1), 0, 10) / 100, why = 'Nachfolge';
    const add = (x, w) => { if (x > 0) { p += x; if (x >= 0.1) why = w; } };
    if (st.rv.weak >= 3) add(0.08 * (st.rv.weak - 2), `${st.rv.weak} schwache Quartale in Folge`);
    if (n - n0 >= 2) add(0.12 + 0.04 * (n - n0 - 2), `Bonität von ${RATINGS[n0] ?? '–'} auf ${RATINGS[n] ?? '–'} gefallen`);
    if (st.rv.denied && g.day - st.rv.denied < 2 * q) add(0.35, 'Hauptversammlung verweigerte die Entlastung');
    if (tenureY > maxY) add(0.05 * (tenureY - maxY + 1), `nach ${Math.floor(tenureY)} Jahren im Amt`);
    p = clamp(p, 0, 0.8);
    if (g.day - (st.ceo?.since ?? -1e9) >= 2 * q && this.#rnd(s, 'ceo') < p) {
      delete st.rv.denied;
      this.ceoChange(s, why);
    }
    // 2. Lebenszyklus
    this.#phaseStep(s);
    // 3. Strategie nach Lage
    this.#review(s);
  }

  /** Hauptversammlungen defensiv nachlesen: angenommener Gegenantrag „Entlastung verweigern“ seit der letzten Prüfung */
  #scanAgm(s) {
    const st = s.strat, g = this.g;
    try {
      for (const h of g.agm?.state?.history ?? []) {
        if (h?.symbol !== s.symbol || !Array.isArray(h.results)) continue;
        if ((h.endsAt ?? 0) <= (st.rv.agmTs ?? 0)) continue;
        st.rv.agmTs = Math.max(st.rv.agmTs ?? 0, h.endsAt ?? 0);
        if (h.results.some((r) => r?.ok && (r.denied || /Entlastung verweigern/.test(String(r.title ?? ''))))) st.rv.denied = g.day;
      }
    } catch { /* ältere Stände */ }
  }

  #phaseStep(s) {
    const st = s.strat, g = this.g, q = this.qDays(), f = s.fund;
    const minQ = clamp(Number(this.cfg.npcPhaseMinQ ?? 3), 1, 12);
    const inPhase = (g.day - (st.phaseSince ?? g.day)) / q;
    const gr = f.g ?? 0.03;
    const tr = relTrend(g, f) ?? 0;
    const ageQ = s.ipo && Number.isFinite(s.ipo.day) ? (g.day - s.ipo.day) / q : 99;
    let want = st.phase;
    switch (st.phase) {
      case 'jung': if (ageQ >= 6 || inPhase >= 8) want = gr >= 0.06 || tr > 0.1 ? 'wachstum' : 'reif'; break;
      case 'wachstum': if (gr < 0.05 && tr < 0.05) want = 'reif'; break;
      case 'reif':
        // erfolgreicher Umbau einer reifen Firma: Neuanfang
        if (st.umbauDone && st.umbauDone >= (st.phaseSince ?? 0) && (st.umbauEff ?? 0) > 0 && tr > -0.05) want = 'erneuerung';
        else if (gr >= 0.08 || (tr > 0.25 && gr >= 0.04)) want = 'wachstum';
        else if (tr < -0.15 && gr < 0.04) want = 'niedergang';
        break;
      case 'niedergang': {
        // erneuert: Umbau abgeschlossen oder begonnen, oder neue Führung seit Beginn des Niedergangs
        const renewed = (st.umbauDone && st.umbauDone >= (st.phaseSince ?? 0)) || (st.ceo?.since ?? 0) >= (st.phaseSince ?? 0)
          || (st.kind === 'umbau' && (st.since ?? 0) >= (st.phaseSince ?? 0));
        if (renewed && st.kind === 'umbau' && tr > -0.15) want = 'erneuerung';
        else if (renewed && tr > -0.08) want = 'erneuerung';
        else if (tr > 0.06) want = 'reif';
        break;
      }
      case 'erneuerung': if (inPhase >= 6) want = gr >= 0.06 || tr > 0.08 ? 'wachstum' : tr < -0.08 ? 'niedergang' : 'reif'; break;
      default: want = 'reif';
    }
    // Der Weg in die Erneuerung hat einen konkreten Anlass (Umbau, neuer Vorstand): kürzere Mindestdauer npcRenewMinQ
    // (höchstens die halbe Mindestdauer) und eine Prüfung genügt. Mit halber Mindestdauer und zwei Prüfungen lag die
    // Erneuerung frühestens drei Quartale nach Beginn des Niedergangs – im Anleger-Turnier (BALANCING.md Abschnitt 49)
    // kam sie in acht Läufen über fünf Saisons kein einziges Mal vor, die Wette auf die Wende ging nie auf.
    const renewQ = clamp(Number(this.cfg.npcRenewMinQ ?? 1), 0.25, 12);
    const need = want === 'erneuerung' ? Math.min(minQ / 2, renewQ) : minQ;
    if (want === st.phase || inPhase < need) { st.phasePend = null; return; }
    // sonst zwei Prüfungen in Folge (über mehrere Saisons, kein Hin und Her)
    if (st.phasePend !== want && want !== 'erneuerung') { st.phasePend = want; return; }
    const from = st.phase;
    this.#apply(s, `Lebenszyklus: ${PHASES[want].label}`, () => {
      st.phase = want; st.phaseSince = g.day; st.phasePend = null;
      this.#recenter();
      this.#fx(s);
    });
    this.#note(s, 'phase', from, want, '');
    if (from === 'niedergang') { if (want === 'erneuerung') this.#wende(s); else delete st.nb; }
    const txt = {
      wachstum: 'wächst wieder kräftig – Analysten sehen die Firma in einer Wachstumsphase',
      reif: 'ist in einer reifen Phase angekommen – stabiles Geschäft, wenig Wachstum',
      niedergang: 'verliert an Boden – Analysten sprechen von einer Phase des Niedergangs',
      erneuerung: 'erfindet sich neu – nach Umbau und Führungswechsel beginnt die Erneuerung',
      jung: 'steht am Anfang',
    }[want];
    this.#news(s, 'phase', `${s.name} ${txt}`, want === 'niedergang' ? -0.3 : want === 'reif' ? 0 : 0.2,
      { kind: 'strategy', title: `Lebenszyklus: ${PHASES[want].label}`, text: `Vorher: ${PHASES[from]?.label ?? from}.` },
      { kind: 'phase', level: 'pm', phase: want, facts: { from, to: want } });
  }

  /** Strategie nach Lage prüfen (mit Sperrfrist) */
  #review(s) {
    const st = s.strat, g = this.g, f = s.fund;
    const q = this.qDays();
    const cool = Math.max(1, Number(this.cfg.npcStratCooldownQ ?? 3)) * q;
    const sinceCh = g.day - (st.since ?? -1e9);
    if (sinceCh < cool) {
      // im Niedergang greift der Vorstand schon nach npcDeclineUmbauQ Quartalen zum Umbau (Weg in die Erneuerung) –
      // sonst sperrte die Frist der letzten Strategie den Neuanfang oft länger, als der Niedergang dauert
      const dq = clamp(Number(this.cfg.npcDeclineUmbauQ ?? 1), 0.25, 12) * q;
      if (sinceCh >= dq && st.phase === 'niedergang' && st.kind !== 'umbau' && !(st.umbauDone >= (st.phaseSince ?? 0)) && this.#rnd(s, 'declineUmbau') < 0.5) {
        this.change(s, 'umbau', 'Geschäft im Niedergang', { force: true });
      }
      return;
    }
    const n = f.cr?.n ?? 8;
    const size = this.#sizeRank(s);
    const fit = Object.fromEntries(Object.keys(KINDS).map((k) => [k, fitOf(g, s, k, { size })]));
    const best = Object.keys(fit).sort((a, b) => fit[b] - fit[a])[0];
    let to = null, why = '';
    if (n >= 10 && !['sparen', 'umbau'].includes(st.kind)) {
      to = fit.umbau > fit.sparen ? 'umbau' : 'sparen'; why = `Bonität ${RATINGS[n] ?? ''} im Hochzinsbereich`;
    } else if (st.phase === 'niedergang' && st.kind !== 'umbau' && !(st.umbauDone >= (st.phaseSince ?? 0)) && this.#rnd(s, 'declineUmbau') < 0.5) {
      // im Niedergang greift der Vorstand oft zum Umbau (Weg in die Erneuerung)
      to = 'umbau'; why = 'Geschäft im Niedergang';
    } else if (st.kind === 'umbau' && st.umbauDone && st.umbauDone >= st.since) {
      to = Object.keys(fit).filter((k) => k !== 'umbau').sort((a, b) => fit[b] - fit[a])[0]; why = 'Umbau abgeschlossen';
    } else {
      let cap = 0;
      try { cap = g.credit?.payoutCapacity?.(s) ?? 0; } catch { cap = 0; }
      if (cap >= 0.03 && (f.g ?? 0.03) < 0.03 && levRatio(s) < 0.8 && !['zukauf', 'dividende'].includes(st.kind)) {
        to = fit.zukauf >= fit.dividende ? 'zukauf' : 'dividende'; why = 'viel freies Kapital bei wenig Wachstum';
      } else if (best !== st.kind && fit[best] - (fit[st.kind] ?? 0) > 0.25 && this.#rnd(s, 'review') < 0.35) {
        to = best; why = 'veränderte Lage';
      }
    }
    if (to && to !== st.kind) this.change(s, to, why);
  }

  // ---------------------------------------------------------------- Hauptversammlung
  /** Zustimmungsanteil der Fonds zum Gegenantrag „Strategiewechsel“ (Passung der verlangten Strategie zur Lage) */
  agmStance(s, target) {
    const st = s?.strat;
    if (!st || !KINDS[target]) return 0.1;
    const fT = fitOf(this.g, s, target), fC = fitOf(this.g, s, st.kind);
    const prem = s.fv > 0 ? s.last / s.fv - 1 : 0;
    return clamp(0.2 + 0.7 * (fT - fC) + ((st.rv?.weak ?? 0) >= 2 ? 0.1 : 0) - prem * 0.5, 0.05, 0.85);
  }
  /** Leitlinie der Aktionärsvereinigung zum Strategiewechsel */
  avwChoice(s, target) {
    const st = s?.strat;
    if (!st || !KINDS[target]) return { choice: 'no', why: 'Keine Strategie bekannt' };
    const fT = fitOf(this.g, s, target), fC = fitOf(this.g, s, st.kind);
    return fT > fC + 0.1 ? { choice: 'yes', why: `„${KINDS[target].label}“ passt besser zur Lage als „${KINDS[st.kind].label}“` } : { choice: 'no', why: `Die bisherige Strategie „${KINDS[st.kind].label}“ passt zur Lage` };
  }
  /** angenommener Gegenantrag „Strategiewechsel“ */
  onAgmStrategy(s, cm) {
    if (!this.on() || !isNpc(s) || !KINDS[cm?.target]) return false;
    this.counts.agm = (this.counts.agm ?? 0) + 1;
    return this.change(s, cm.target, `Beschluss der Hauptversammlung (Gegenantrag von ${cm.name ?? 'Aktionären'})`, { force: true, by: 'hv' });
  }
  /**
   * Verweigerte Entlastung (Gegenantrag angenommen). Hält ein Block der Spieler (eigene Stimmen, Vollmachten, Pakte)
   * oder der Antragsteller mindestens npcStratBlocPct % der Aktien, folgt eine Strategieprüfung und oft ein Vorstandswechsel.
   */
  onDischargeDenied(s, m, r, cm) {
    if (!this.on() || !isNpc(s)) return false;
    const st = s.strat ?? this.ensure(s, { silent: true });
    if (!st) return false;
    const g = this.g;
    st.rv ??= { weak: 0 };
    st.rv.denied = g.day;
    const shares = Math.max(1, s.shares ?? 1);
    let bloc = (Number(r?.players?.yes) || 0) / shares;
    try { if (cm?.pid && g.holdings?.stake) bloc = Math.max(bloc, g.holdings.stake(cm.pid, s.symbol).qty / shares); } catch { /* egal */ }
    const need = clamp(Number(this.cfg.npcStratBlocPct ?? 2), 0.1, 50) / 100;
    if (bloc < need) return false;
    this.counts.agm = (this.counts.agm ?? 0) + 1;
    const fit = Object.keys(KINDS).filter((k) => k !== st.kind).map((k) => [k, fitOf(g, s, k)]).sort((a, b) => b[1] - a[1]);
    const why = `Strategieprüfung nach verweigerter Entlastung (Block mit ${pc(bloc)} der Aktien)`;
    this.#news(s, 'review', `${s.name}: Aufsichtsrat ordnet nach der Hauptversammlung eine Strategieprüfung an`, -0.1,
      { kind: 'strategy', title: 'Strategieprüfung angeordnet', text: why },
      { kind: 'review', level: 'adhoc', facts: { result: 'Strategieprüfung angeordnet', votePct: Math.round(bloc * 1000) / 10 } });
    if (this.#rnd(s, 'hvceo') < 0.5) this.ceoChange(s, 'Hauptversammlung verweigerte die Entlastung', { force: true });
    if (st.kind !== fit[0]?.[0] && fit[0]) this.change(s, fit[0][0], 'Strategieprüfung nach verweigerter Entlastung', { force: true, by: 'hv' });
    return true;
  }

  // ---------------------------------------------------------------- Ansichten
  /** öffentliche Sicht (Aktienseite, Porträt) */
  view(s) {
    if (!s || s.firm || !s.strat?.kind) return null;
    const st = s.strat, g = this.g, f = s.fund ?? {};
    const yd = this.yearDays();
    return {
      kind: st.kind, label: KINDS[st.kind]?.label ?? st.kind, why: st.why ?? '', since: st.since ?? null,
      phase: st.phase, phaseLabel: PHASES[st.phase]?.label ?? st.phase, phaseSince: st.phaseSince ?? null,
      ceo: st.ceo ? { name: st.ceo.name, since: st.ceo.since, years: Math.max(0, Math.round(((g.day - st.ceo.since) / yd) * 10) / 10), style: STYLES[st.ceo.style]?.label ?? null } : null,
      plan: {
        growth: Number.isFinite(f.gT) ? f.gT : null, growthDelta: Number.isFinite(f.gT) ? r2((f.gT - G_STAR) * 1e4) / 1e4 : null,
        payout: st.payK ?? 1, lev: st.plan?.levK ?? 1,
        text: [`langfristiges Wachstumsziel ${Number.isFinite(f.gT) ? pc(f.gT) : '–'}${Number.isFinite(f.gT) ? ` (${pp(f.gT - G_STAR)} ggü. üblich)` : ''}`,
          `Ausschüttung ${st.payK >= 1.01 ? 'erhöht' : st.payK <= 0.99 ? 'gesenkt' : 'üblich'}`,
          `Verschuldungsziel ${(st.plan?.levK ?? 1) >= 1.01 ? 'höher' : (st.plan?.levK ?? 1) <= 0.99 ? 'niedriger' : 'üblich'}`].join(' · '),
      },
      uncertain: !!st.unc, umbau: st.kind === 'umbau' && !(st.umbauDone >= st.since), acquirer: isAcquirer(s),
      hist: (st.hist ?? []).slice(0, 5).map((h) => ({ day: h.day, label: KINDS[h.kind]?.label ?? h.kind, why: h.why ?? '' })),
      ceoHist: (st.ceoHist ?? []).slice(0, 4).map((h) => ({ day: h.day, name: h.name, from: h.from, why: h.why ?? '' })),
      charge: f.charge < 0 ? r2(-f.charge) : 0,
      umbauTrack: this.#umbauView(st),
      activist: (() => { try { return g.npcAct?.view?.(s.symbol) ?? null; } catch { return null; } })(),
      campaign: (() => { try { return g.pAct?.view?.(s.symbol) ?? null; } catch { return null; } })(),   // Aktionärskampagne der Spieler (playeractivist.js)
      review: (() => { try { return g.npcRev?.view?.(s.symbol) ?? null; } catch { return null; } })(),
    };
  }
  /** Diagnose: Verteilung und Ereignisse */
  diag() {
    const L = this.stocks();
    const cnt = (fn) => L.reduce((o, s) => { const k = fn(s) ?? '–'; o[k] = (o[k] ?? 0) + 1; return o; }, {});
    const yd = this.yearDays(), day = this.g.day;
    const recent = this.log.filter((x) => day - x.day <= yd);
    const by = (t) => recent.filter((x) => x.type === t).length;
    const gT = L.map((s) => s.fund?.gT).filter(Number.isFinite);
    return {
      an: this.on(), aktien: L.length, mitStrategie: L.filter((s) => s.strat?.kind).length,
      strategie: cnt((s) => s.strat?.kind), phase: cnt((s) => s.strat?.phase), unsicher: L.filter((s) => s.strat?.unc).length,
      letztesJahr: { strategie: by('strat'), vorstand: by('ceo'), phase: by('phase') }, gesamt: this.counts,
      zentrum: r2(this.center * 1e4) / 1e4, wachstumsziel: gT.length ? { min: Math.min(...gT), max: Math.max(...gT), mittel: r2((gT.reduce((a, x) => a + x, 0) / gT.length) * 1e4) / 1e4 } : null,
      sonderaufwand: L.filter((s) => s.fund?.charge < 0).length,
      umbauLaufend: L.filter((s) => s.strat?.ub && s.strat.ub.resDay == null).map((s) => ({ wert: s.symbol, start: s.strat.ub.start, sonderaufwand: s.strat.ub.chargeDay, zwischenstand: s.strat.ub.mid, ergebnisErwartet: s.strat.ub.resExp })),
      wendeKaeufer: L.reduce((a, s) => a + Object.keys(s.strat?.nb ?? {}).length, 0),
      log: this.log.slice(0, 20).map((x) => ({ tag: x.day, wert: x.sym, art: x.type, von: x.from, nach: x.to })),
    };
  }
}

export const KIND_LIST = Object.entries(KINDS).map(([k, v]) => ({ k, label: v.label }));
