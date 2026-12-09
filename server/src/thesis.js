// Saisonthese (docs/BALANCING.md Abschnitt 40): In den ersten Handelstagen einer Saison legt sich ein Spieler fest –
// bis zu drei Aktien oder eine Branche, eine Richtung (steigt, fällt, schlägt den WIBO-10) und eine Überzeugung
// (niedrig, mittel, hoch). Die These ist danach gesperrt und ab der Saisonmitte im Profil öffentlich. Zum Saisonende
// wird sie gewertet und wird ein Baustein der Karriere (career.js, Baustein „Saisonthese“) – nur Prestige, kein Geld.
//
// Wertung (rein, thesisScore):
//   Ergebnis x   = Rendite des Korbs (gleich gewichtet, Kurs bei Abgabe bis Saisonende); „fällt“: −Rendite;
//                  „schlägt WIBO-10“: Rendite − Rendite des WIBO-10 im selben Zeitraum
//   Treffer      = x > 0
//   Überzeugung  = angegebene Trefferwahrscheinlichkeit q (niedrig 55 %, mittel 65 %, hoch 80 %); Punkte nach der
//                  quadratischen Regel wie im Tippspiel (Abschnitt 36): S = (o − ½)² − (o − q)², normiert auf ¼ –
//                  im Mittel fährt am besten, wer die Stufe wählt, die seiner Trefferchance entspricht; Raten kostet
//   Größe        = m = ½ + |x| / (2 · erwartete Bewegung), 0,5 bis 1,5 – wie bei den Analysen: erwartete Bewegung =
//                  Schwankung des Korbs (bzw. gegen den Index) × Wurzel der Restlaufzeit, fest bei Abgabe
//   gegen den Index: „steigt“ getroffen, aber schwächer als der WIBO-10 (bzw. „fällt“ getroffen, aber weniger als
//                  der Index) – nur die halben Punkte. Der Markt allein macht keinen Treffer.
// Titel „Vordenker“: zwei Saisons nacheinander voll getroffen (Treffer und nicht nur gegen den Markt).
import { clamp } from './util.js';
import { SECTORS } from './world.js';
import { seasonMs } from './game/consts.js';
import { registerTodo } from './todo.js';

export const THESIS_DIRS = { up: 'steigt', down: 'fällt', beat: 'schlägt den WIBO-10' };
/** Überzeugung → angegebene Trefferwahrscheinlichkeit */
export const THESIS_CONV = { niedrig: 0.55, mittel: 0.65, hoch: 0.8 };
export const THESIS_MAX_PICKS = 3;
/** Punkte einer Saisonthese: Skalierung der normierten quadratischen Regel und Grenzen des Bausteins */
export const THESIS_SCALE = 12;
export const THESIS_MIN = -20, THESIS_MAX = 15;
const RHO = 0.35;              // angenommene Korrelation zwischen Aktien (Schwankung eines Korbs)
const MIN_EXP = 0.02;          // kleinste erwartete Bewegung (2 %)
const LOG_MAX = 12;            // gespeicherte Ergebnisse je Spieler

const de1 = (x) => x.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pctTxt = (x) => `${x >= 0 ? '+' : '−'}${de1(Math.abs(x) * 100)} %`;
const r4 = (x) => Math.round(x * 1e4) / 1e4;

/**
 * Wertung (rein, testbar). ret/idxRet als Anteil (0,05 = +5 %), exp = erwartete Bewegung (Anteil).
 * @returns {{x:number, z:number, hit:boolean, weak:boolean, m:number, q:number, pts:number}}
 */
export function thesisScore({ dir, conv, ret, idxRet = 0, exp }) {
  const r = Number(ret) || 0, i = Number(idxRet) || 0;
  const x = dir === 'down' ? -r : dir === 'beat' ? r - i : r;
  const E = Math.max(MIN_EXP, Number(exp) || 0);
  const z = x / E;
  const hit = x > 0;
  const q = THESIS_CONV[conv] ?? THESIS_CONV.mittel;
  const o = hit ? 1 : 0;
  const s = ((o - 0.5) ** 2 - (o - q) ** 2) / 0.25;
  const m = clamp(0.5 + Math.abs(z) / 2, 0.5, 1.5);
  const weak = hit && (dir === 'up' ? r < i : dir === 'down' ? r > i : false);
  const raw = s * THESIS_SCALE * m * (weak ? 0.5 : 1);
  return { x, z, hit, weak, m, q, pts: clamp(Math.round(raw), THESIS_MIN, THESIS_MAX) };
}

/** Schwankung p. a. eines gleich gewichteten Korbs aus Einzelschwankungen (Korrelation RHO) */
export function basketVol(vols) {
  const v = vols.filter((x) => Number.isFinite(x) && x > 0);
  if (!v.length) return 0.3;
  const n = v.length, avg = v.reduce((a, x) => a + x, 0) / n;
  return avg * Math.sqrt((1 + (n - 1) * RHO) / n);
}

/** Erwartete Bewegung bis Saisonende (Anteil): Richtung absolut mit der Korbschwankung, „schlägt“ gegen den Index */
export function expectedMove({ dir, basket, index, years }) {
  const t = Math.max(1 / 252, Number(years) || 0);
  const sb = Math.max(0.01, basket), si = Math.max(0, index ?? 0);
  const s = dir === 'beat' ? Math.sqrt(Math.max(sb * sb - si * si, 0.25 * sb * sb)) : sb;
  return Math.max(MIN_EXP, s * Math.sqrt(t));
}

// ================================================================ Spielzustand
const on = (g) => g.cfg.thesisOn !== false;
/** Länge eines Saisontags in ms (Echtzeit: Kalendertag, Turbo: Handelstag) */
const dayLen = (g) => seasonMs(g.cfg) / Math.max(1, g.cfg.seasonDays ?? 1);

/** Handelstag seit Saisonbeginn und Abgabefenster */
export function thesisWindow(g) {
  const days = Math.max(1, Math.round(Number(g.cfg.thesisDays ?? 5)));
  const st = g.review?.state;
  let dayIn;
  if (st && st.n === g.season.n && Number.isFinite(st.d0)) dayIn = g.day - st.d0;
  else dayIn = Math.floor(Math.max(0, g.clock.now() - (g.season.startedAt ?? 0)) / dayLen(g)) + 1;
  return { on: on(g), open: on(g) && dayIn <= days, dayIn: Math.max(0, dayIn), days, left: Math.max(0, days - dayIn) };
}
/** ab der Saisonmitte sind Thesen öffentlich */
export const thesisPublic = (g) => g.clock.now() >= (g.season.startedAt ?? 0) + ((g.season.endsAt ?? 0) - (g.season.startedAt ?? 0)) / 2;

/** wählbare Aktien: notierte Aktien ohne Spielerfirmen (dünner Markt, eigene Firma wäre beeinflussbar) */
const eligible = (s) => !!s && s.kind === 'stock' && !s.delisted && !s.firm && s.last > 0;
const idxNow = (g) => { try { return g.index().value; } catch { return null; } };
const pxNow = (s) => (s?.close > 0 && s.delisted ? s.close : s?.last ?? null);

/** Symbole des Korbs (Branche: alle wählbaren Aktien der Branche) */
function basketOf(g, th) {
  if (th.sector) return Object.keys(th.base ?? {});
  return th.picks ?? [];
}

/** Bezeichnung einer These („NVLT, KRB steigt“, „Branche Energie schlägt den WIBO-10“) */
export function thesisLabel(th) {
  const what = th.sector ? `Branche ${SECTORS[th.sector]?.name ?? th.sector}` : (th.picks ?? []).join(', ');
  return `${what} ${THESIS_DIRS[th.dir] ?? th.dir}`;
}

/**
 * These abgeben (gesperrt, keine Änderung). input: { symbols?: string[], sector?: string, dir, conv }
 */
export function fileThesis(g, p, input = {}) {
  if (!p || p.rival) throw new Error('Computergesteuerte Rivalen geben keine Saisonthese ab');
  const w = thesisWindow(g);
  if (!w.on) throw new Error('Die Saisonthese ist zurzeit ausgeschaltet');
  if (p.thesis?.n === g.season.n) throw new Error('Deine Saisonthese steht schon fest – sie ist bis zum Saisonende gesperrt');
  if (!w.open) throw new Error(`Eine Saisonthese kann nur in den ersten ${w.days} Handelstagen der Saison abgegeben werden`);
  const dir = String(input.dir ?? '');
  if (!THESIS_DIRS[dir]) throw new Error('Richtung wählen: steigt, fällt oder schlägt den WIBO-10');
  const conv = String(input.conv ?? '');
  if (!(conv in THESIS_CONV)) throw new Error('Überzeugung wählen: niedrig, mittel oder hoch');
  const sector = input.sector ? String(input.sector) : null;
  let syms;
  if (sector) {
    if (!SECTORS[sector]) throw new Error('Unbekannte Branche');
    syms = [...g.stocks.values()].filter((s) => eligible(s) && s.sector === sector).map((s) => s.symbol);
    if (syms.length < 2) throw new Error('In dieser Branche gibt es zu wenige Aktien – bitte einzelne Werte wählen');
  } else {
    syms = [...new Set((Array.isArray(input.symbols) ? input.symbols : []).map((x) => String(x ?? '').trim().toUpperCase()).filter(Boolean))];
    if (!syms.length) throw new Error('Bitte bis zu drei Aktien oder eine Branche wählen');
    if (syms.length > THESIS_MAX_PICKS) throw new Error(`Höchstens ${THESIS_MAX_PICKS} Aktien`);
    for (const sym of syms) {
      const s = g.stocks.get(sym);
      if (!eligible(s)) throw new Error(`${sym}: nur notierte Aktien, keine Spielerfirmen, ETFs, Rohstoffe oder Krypto`);
    }
  }
  const idx0 = idxNow(g);
  if (!(idx0 > 0)) throw new Error('Der WIBO-10 hat gerade keinen Stand – bitte später noch einmal');
  const base = Object.fromEntries(syms.map((sym) => [sym, g.stocks.get(sym).last]));
  const vb = basketVol(syms.map((sym) => g.econ.volNow(g.stocks.get(sym))));
  let vi = 0.15;
  try { vi = g.derivs?.sigma?.('WIBO10') ?? vi; } catch { /* ohne Hebelprodukte */ }
  const msLeft = Math.max(0, (g.season.endsAt ?? 0) - g.clock.now());
  const tradeDays = (msLeft / dayLen(g)) * (g.clock.turbo ? 1 : 5 / 7);
  const years = tradeDays / Math.max(1, g.cfg.daysPerYear);
  const exp = expectedMove({ dir, basket: vb, index: vi, years });
  p.thesis = {
    n: g.season.n, day: g.day, ts: g.clock.now(), picks: sector ? [] : syms, sector, dir, conv, base, idx0, exp: r4(exp),
    vol: r4(vb), days: Math.round(tradeDays),
  };
  g.markDirty(p);
  g.log?.('thesis', `${p.name} gibt eine Saisonthese ab: ${thesisLabel(p.thesis)} (Überzeugung ${conv})`);
  return thesisView(g, p, p);
}

/** Zwischenstand bzw. Endstand einer These */
export function thesisResult(g, th) {
  if (!th) return null;
  const syms = basketOf(g, th);
  const rets = syms.map((sym) => { const s = g.stocks.get(sym), b = th.base?.[sym]; const px = pxNow(s); return b > 0 && px > 0 ? px / b - 1 : null; }).filter((x) => x !== null);
  const ret = rets.length ? rets.reduce((a, x) => a + x, 0) / rets.length : 0;
  const i1 = idxNow(g);
  const idxRet = th.idx0 > 0 && i1 > 0 ? i1 / th.idx0 - 1 : 0;
  const sc = thesisScore({ dir: th.dir, conv: th.conv, ret, idxRet, exp: th.exp });
  return { ret, idxRet, ...sc };
}

/** Begründung für den Karriere-Baustein */
export function thesisWhy(th, r) {
  const head = `${thesisLabel(th)} (Überzeugung ${th.conv})`;
  const vs = th.dir === 'beat' ? `Korb ${pctTxt(r.ret)}, WIBO-10 ${pctTxt(r.idxRet)}` : `Korb ${pctTxt(r.ret)} (WIBO-10 ${pctTxt(r.idxRet)})`;
  const res = r.hit ? (r.weak ? 'getroffen, aber nur mit dem Markt – halbe Punkte' : 'getroffen') : 'nicht getroffen';
  return `${head}: ${vs} – ${res}, Bewegung das ${de1(Math.abs(r.z))}-Fache der erwarteten`;
}

/** Eingabe für career.seasonPoints (oder null) */
export function thesisInput(g, p, n = g.season.n) {
  const th = p?.thesis;
  if (!on(g) || !th || th.n !== n) return null;
  const r = thesisResult(g, th);
  return { pts: r.pts, why: thesisWhy(th, r), hit: r.hit && !r.weak, res: r };
}

/** Saisonende (career.seasonEnd): Ergebnis ins Karriere-Protokoll, Titel bei zwei vollen Treffern nacheinander */
export function thesisSeasonEnd(g, p, c, input, n) {
  if (!input || !c) return false;
  const th = p.thesis;
  c.theses = [...(c.theses ?? []).filter((e) => e.n !== n), {
    n, label: thesisLabel(th), dir: th.dir, conv: th.conv, hit: input.hit, weak: !!input.res.weak, pts: input.pts,
    ret: r4(input.res.ret), idxRet: r4(input.res.idxRet),
  }].sort((a, b) => a.n - b.n).slice(-LOG_MAX);
  const prev = c.theses.find((e) => e.n === n - 1);
  let title = false;
  if (input.hit && prev?.hit && !c.thesisTitle) { c.thesisTitle = Date.now(); title = true; }
  return title;
}

/** Ansicht: eigene These (mit Zwischenstand), Abgabefenster, Auswahl; öffentlich nur ab der Saisonmitte */
export function thesisView(g, p, viewer = null) {
  const own = !!viewer && viewer.id === p.id;
  const th = p.thesis?.n === g.season.n ? p.thesis : null;
  const pub = thesisPublic(g);
  const hist = (p.career?.theses ?? []).slice(-6).reverse();
  if (!own) {
    if (!th && !hist.length) return null;
    return {
      cur: th && pub ? { label: thesisLabel(th), dir: th.dir, conv: th.conv, day: th.day, picks: th.picks, sector: th.sector } : null,
      hidden: !!th && !pub, hist, title: !!p.career?.thesisTitle,
    };
  }
  const w = thesisWindow(g);
  const live = th ? thesisResult(g, th) : null;
  return {
    window: w, public: pub, publicFrom: (g.season.startedAt ?? 0) + ((g.season.endsAt ?? 0) - (g.season.startedAt ?? 0)) / 2,
    cur: th ? { label: thesisLabel(th), dir: th.dir, conv: th.conv, day: th.day, ts: th.ts, picks: th.picks, sector: th.sector, exp: th.exp, base: th.base, live: live ? { ret: live.ret, idxRet: live.idxRet, hit: live.hit, weak: live.weak, pts: live.pts, z: live.z } : null } : null,
    hist, title: !!p.career?.thesisTitle, maxPicks: THESIS_MAX_PICKS, dirs: THESIS_DIRS, conv: THESIS_CONV,
    sectors: Object.entries(SECTORS).filter(([k]) => [...g.stocks.values()].filter((s) => eligible(s) && s.sector === k).length >= 2).map(([k, v]) => ({ key: k, name: v.name })),
  };
}

/** Kapitalmaßnahme (Split, Abspaltung): Ausgangskurs im selben Verhältnis anpassen wie den Kurs */
export function thesisAdjust(g, sym, fn) {
  for (const p of g.players.values()) {
    const b = p.thesis?.base;
    if (b && b[sym] > 0) { b[sym] = fn(b[sym]); g.markDirty(p); }
  }
}

// „Mein Tag“: Erinnerung, solange das Abgabefenster offen ist
registerTodo('thesis', (g, p) => {
  if (p.rival || p.bot || !on(g) || p.thesis?.n === g.season.n) return [];
  const w = thesisWindow(g);
  if (!w.open) return [];
  return [{ id: `thesis-${g.season.n}`, group: 'watch', icon: 'flag', title: `Saisonthese abgeben (noch ${w.left + 1} Handelstag${w.left ? 'e' : ''})`,
    detail: 'Leg dich fest: bis zu drei Aktien oder eine Branche, Richtung und Überzeugung. Zum Saisonende ein Baustein deiner Karriere – Treffer bringen Punkte, Fehlschläge kosten, je nach Überzeugung.',
    target: { view: 'fortschritt', tab: 'career' }, btn: 'These abgeben' }];
});
