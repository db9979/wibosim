// Haken zur Unternehmensstrategie der Computerfirmen (npcstrat.js: Strategie, Vorstand, Lebensphase).
//
// Produkte & Forschung (npcproducts.js), Übernahmen aus der Lage (corporate.js, merger.js) und Firmenmeldungen aus echten
// Nachrichten (npcrss.js) fragen die Strategie einer Firma nur über diese Datei ab. Gibt es npcstrat.js (noch) nicht oder
// fehlt dort eine Funktion, gelten neutrale Rückfälle:
//   stratOf → null, phaseOf → null, ceoOf → null, isAcquirer → false, isTarget → einfache Schwächezahl aus Bewertung,
//   Rating und den letzten Quartalen, requestStrategyChange/triggerCeoChange → false (nichts passiert),
//   addOutlookShock → begrenzte Änderung des erwarteten Wachstums (fund.g), die wie jedes Wachstum zum langfristigen
//   Mittel zurückläuft.
// Spielerfirmen (s.firm) sind nie betroffen: Für sie liefern alle Haken die neutralen Werte.
import { clamp } from './util.js';
import { effNd } from './fundamentals.js';

let M = null;
try {
  M = await import('./npcstrat.js');
} catch (e) {
  // fehlt die Datei, ist das der vorgesehene Rückfall; jeder andere Fehler wird gemeldet
  if (e?.code !== 'ERR_MODULE_NOT_FOUND' || !String(e?.message ?? '').includes('npcstrat.js')) console.warn('[npcstrat] nicht geladen:', e?.message ?? e);
  M = null;
}

/** Ist das Strategiemodul geladen? (Diagnose, Tests) */
export const hasStrategyModule = () => !!M;
const fn = (name) => (M && typeof M[name] === 'function' ? M[name] : null);
const npc = (s) => !!s && s.kind === 'stock' && !s.firm && !s.delisted;
const safe = (f, fb) => { try { const v = f(); return v === undefined ? fb : v; } catch (e) { console.warn('[npcstrat]', e?.message ?? e); return fb; } };

export const STRATEGIES = ['wachstum', 'sparen', 'zukauf', 'dividende', 'umbau'];
export const PHASES = ['jung', 'wachstum', 'reif', 'niedergang', 'erneuerung'];

/** Strategie: 'wachstum'|'sparen'|'zukauf'|'dividende'|'umbau'|null */
export function stratOf(s) {
  const f = fn('stratOf');
  if (!f || !npc(s)) return null;
  const v = safe(() => f(s), null);
  return STRATEGIES.includes(v) ? v : null;
}

/** Lebensphase: 'jung'|'wachstum'|'reif'|'niedergang'|'erneuerung'|null */
export function phaseOf(s) {
  const f = fn('phaseOf');
  if (!f || !npc(s)) return null;
  const v = safe(() => f(s), null);
  return PHASES.includes(v) ? v : null;
}

/** Vorstand (Form bestimmt npcstrat.js; hier nur durchgereicht) */
export function ceoOf(s) {
  const f = fn('ceoOf');
  return f && npc(s) ? safe(() => f(s), null) : null;
}

/** Amtsjahre bzw. Amtszeit des Vorstands in Handelstagen, soweit bekannt (für die Auswahl bei Wechselmeldungen) */
export function ceoTenure(g, s) {
  const c = ceoOf(s);
  if (!c || typeof c !== 'object') return null;
  const since = Number(c.since ?? c.sinceDay ?? c.startDay);
  return Number.isFinite(since) ? Math.max(0, (g?.day ?? 0) - since) : null;
}

/** Will die Firma zukaufen? (Strategie „zukauf“ oder Vorgabe von npcstrat.js) */
export function isAcquirer(s) {
  const f = fn('isAcquirer');
  if (!npc(s)) return false;
  if (f) return !!safe(() => f(s), false);
  return false;
}

/**
 * Rückfall der Übernahmeneigung: Schwäche aus Bewertung (Kurs unter innerem Wert), Rating (spekulativ, schlechter als
 * zum Start), den letzten drei Quartalen (unter den Erwartungen) und einem schwachen Wachstum. 0 = keine Schwäche, 1 = sehr schwach.
 */
export function weakness(s) { return weaknessParts(s).w; }
/** Schwächezahl mit ihren Teilen (je 0..1), Ergebnis {w, cheap, rating, misses, slow, hit} (Diagnose: firmsim) */
export function weaknessParts(s) {
  const f = s?.fund;
  if (!f) return { w: 0, cheap: 0, rating: 0, misses: 0, slow: 0, hit: 0 };
  const cheap = s.fv > 0 && s.last > 0 ? clamp(s.fv / s.last - 1, 0, 0.4) / 0.4 : 0;
  const n = f.cr?.n, ref = f.cr?.ref ?? n;
  const rating = Number.isFinite(n) ? clamp((n - 9) / 6, 0, 1) * 0.6 + clamp((n - ref) / 3, 0, 1) * 0.4 : 0;
  const qs = (f.quarters ?? []).slice(-3);
  const misses = qs.filter((q) => (q.surprise ?? 0) < -0.005).length / 3;
  const slow = clamp((0.03 - (f.g ?? s.growth ?? 0.05)) / 0.05, 0, 1);
  const hit = clamp((f.streak?.hit ?? 0) / 0.05, 0, 1);
  return { w: clamp(0.3 * cheap + 0.25 * rating + 0.3 * misses + 0.1 * slow + 0.05 * hit, 0, 1), cheap, rating, misses, slow, hit };
}

/** Übernahmeneigung 0..1 (npcstrat.js oder Schwächezahl) */
export function isTarget(s) {
  if (!npc(s)) return 0;
  const f = fn('isTarget');
  const w = weakness(s);
  // mit Strategiemodul (und Strategie an der Firma): Mittel aus Lage (Phase, Umbau, Führung) und Schwäche (Bewertung,
  // Quartale, Rating) – sonst nur die Schwäche, damit ein abgeschaltetes Modul nicht alle Ziele auf null setzt
  if (f && s.strat) { const v = Number(safe(() => f(s), NaN)); if (Number.isFinite(v)) return clamp((clamp(v, 0, 1) + w) / 2, 0, 1); }
  return w;
}

/** Strategiewechsel anstoßen (npcstrat.js). Liefert true, wenn er angenommen wurde. Ohne Modul: false. */
export function requestStrategyChange(g, s, kind, reason) {
  const f = fn('requestStrategyChange');
  return f && npc(s) ? !!safe(() => f(g, s, kind, reason), false) : false;
}

/** Vorstandswechsel anstoßen (npcstrat.js). Liefert true, wenn er stattfindet. Ohne Modul: false. */
export function triggerCeoChange(g, s, reason) {
  const f = fn('triggerCeoChange');
  return f && npc(s) ? !!safe(() => f(g, s, reason), false) : false;
}

/** Größte Änderung des erwarteten Wachstums je Schock im Rückfall (absolut, z. B. 0,02 = 2 Prozentpunkte) */
export const SHOCK_MAX = 0.03;
/** Spanne, in der das erwartete Wachstum im Rückfall bleibt */
const G_MIN = -0.05, G_MAX = 0.4;

/**
 * Ausblick ändern: dg = Änderung des erwarteten Gewinnwachstums (absolut), quarters = Dauer (npcstrat.js; im Rückfall
 * läuft das Wachstum ohnehin je Quartal um 10 % zum langfristigen Mittel zurück). Liefert die angewandte Änderung.
 * Der Rückfall begrenzt dg auf ±SHOCK_MAX und fund.g auf G_MIN … G_MAX und bewertet neu (econ.revalue).
 */
export function addOutlookShock(g, s, { dg = 0, quarters = 4, reason = '' } = {}) {
  if (!npc(s) || !Number.isFinite(dg) || !dg) return 0;
  const f = fn('addOutlookShock');
  if (f) { const v = safe(() => f(g, s, { dg, quarters, reason }), 0); return Number.isFinite(Number(v)) ? Number(v) : dg; }
  const fund = s.fund;
  if (!fund) return 0;
  const d = clamp(dg, -SHOCK_MAX, SHOCK_MAX);
  const g0 = fund.g ?? s.growth ?? 0.05;
  const g1 = clamp(g0 + d, G_MIN, G_MAX);
  if (g1 === g0) return 0;
  const apply = () => { fund.g = g1; };
  if (g?.econ?.revalue) g.econ.revalue(apply); else apply();
  return g1 - g0;
}

// ---------------------------------------------------------------- Lage für Übernahmen (corporate.js, merger.js, npcrss.js)
/** Stärke als Käufer (0,05 … 6): wenig Schulden, gute Note, Zukaufstrategie (×3), Sparkurs (×0,35), Umbau (×0,6) */
export function acquirerScore(s) {
  const f = s?.fund ?? {};
  const b = f.bs;
  let lev = 2;
  if (b && !b.bank) { const e = (b.ebitdaQ ?? []).reduce((a, x) => a + x, 0) + (b.acqEbitda ?? 0); lev = e > 0 ? b.nd / e : 6; }
  const fin = clamp(1.5 - lev / 3, 0.2, 1.5);
  const n = f.cr?.n;
  const rat = Number.isFinite(n) ? clamp(1.4 - (n - 6) / 8, 0.25, 1.4) : 1;
  const strat = stratOf(s);
  const want = isAcquirer(s) ? 3 : strat === 'sparen' ? 0.35 : strat === 'umbau' ? 0.6 : 1;
  return clamp(fin * rat * want, 0.05, 6);
}

/** Übernahmeneigung eines Ziels 0..1 – Spielerfirmen nach der Schwächezahl (npcstrat.js kennt sie nicht) */
export const targetScore = (s) => (s?.firm ? weakness(s) : isTarget(s));

/**
 * Größe eines Ziels für die Auswahl von Fusionen und Übernahmen (kleinere Ziele häufiger). Spielerfirmen nach dem
 * Unternehmenswert: Börsenwert plus Nettoschulden (die Kasse samt Reserve aus dem Börsengang abgezogen), mindestens ein
 * Viertel des Börsenwerts. Ein Käufer übernimmt die Schulden mit und bekommt die Kasse dazu: Eine Firma, die ihre
 * Reserve für Erweiterungen und Tilgung ausgegeben hat, ist bei gleichem Börsenwert kein kleineres Ziel als eine mit
 * voller Kasse (Paket 8). Computerfirmen wie bisher nach dem Börsenwert (bitgleich).
 */
export function targetSize(s) {
  const mcap = s.last * s.shares;
  if (!s.firm) return mcap;
  const b = s.fund?.bs, nd = b && !b.bank ? effNd(b) : 0;
  return Number.isFinite(nd) ? Math.max(0.25 * mcap, mcap + nd) : mcap;
}

const RATING_TXT = ['AAA', 'AA+', 'AA', 'AA−', 'A+', 'A', 'A−', 'BBB+', 'BBB', 'BBB−', 'BB+', 'BB', 'BB−', 'B+', 'B', 'B−', 'CCC+', 'CCC', 'CCC−', 'CC', 'C'];
const QWORD = ['', 'einem', 'zwei', 'drei'];

/** Begründung des Käufers (Satzteil nach dem Namen), z. B. „sucht Wachstum durch Zukauf“ */
export function bidderWhy(s) {
  const strat = stratOf(s);
  if (isAcquirer(s) || strat === 'zukauf') return 'sucht Wachstum durch Zukauf';
  const f = s?.fund ?? {}, b = f.bs, n = f.cr?.n;
  let lev = null;
  if (b && !b.bank) { const e = (b.ebitdaQ ?? []).reduce((a, x) => a + x, 0); lev = e > 0 ? b.nd / e : null; }
  if (Number.isFinite(n) && n <= 7 && (lev === null || lev < 1.5)) return `nutzt die starke Bilanz (Rating ${RATING_TXT[n]}${lev !== null && lev < 0.5 ? ', kaum Schulden' : ''})`;
  if (strat === 'wachstum') return 'will schneller wachsen';
  return 'will das eigene Geschäft ausbauen';
}

/** Begründung beim Ziel (Satzteil nach dem Namen), z. B. „ist nach drei schwachen Quartalen günstig bewertet“, oder '' */
export function targetWhy(s) {
  const f = s?.fund ?? {};
  const qs = (f.quarters ?? []).slice(-3);
  let miss = 0;
  for (let i = qs.length - 1; i >= 0 && (qs[i].surprise ?? 0) < -0.005; i--) miss++;
  const cheap = f.analysts?.target > 0 && s.last > 0 && f.analysts.target / s.last > 1.15;
  const n = f.cr?.n, ref = f.cr?.ref;
  const phase = phaseOf(s), strat = stratOf(s);
  if (miss >= 2) return `ist nach ${QWORD[miss]} schwachen Quartalen${cheap ? ' günstig bewertet' : ' unter Druck'}`;
  if (Number.isFinite(n) && Number.isFinite(ref) && n - ref >= 2 && n <= 20) return `wurde zuletzt auf ${RATING_TXT[n]} herabgestuft`;
  if (phase === 'niedergang') return 'steckt in einer Schwächephase';
  if (strat === 'umbau') return 'ist mitten im Umbau';
  if (cheap) return 'ist günstig bewertet (Kursziel der Analysten deutlich über dem Kurs)';
  if (miss === 1) return 'hat zuletzt die Erwartungen verfehlt';
  return '';
}

/**
 * Chance auf ein feindliches Angebot: Wachstums- oder Umbaukurs und wenig Schwäche → der Vorstand des Ziels wehrt sich
 * eher; schwache Ziele und Sparkurs → eher willkommen.
 */
export function hostileChance(t) {
  const strat = stratOf(t);
  return clamp(0.55 - 0.7 * targetScore(t) + (strat === 'wachstum' || strat === 'umbau' ? 0.25 : 0) + (strat === 'sparen' ? -0.15 : 0), 0.05, 0.85);
}
