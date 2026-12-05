// Einmalige Umstellung einer laufenden Welt auf den Echtzeit-Kalender (Quartal 63 statt 21 Handelstage, Spieljahr 252
// statt 84). Gespielt wird seit 0.88 nur noch in Echtzeit; eine Welt aus dem Hybrid- (oder Turbo-)Betrieb wird beim
// ersten Start umgestellt. Der Spielstand merkt sich danach seinen Zeitmodus (core.timeMode), die Umstellung läuft also
// genau einmal.
//
// Grundsatz: Laufende Fristen, die in Quartalen oder Spieljahren vereinbart sind, werden um den Faktor k gestreckt
// (Restlaufzeit × k), damit sie im neuen Kalender gleich weit reichen. Fristen in Handelstagen (Krisenfristen, Haltefristen,
// Handelsfenster, Investorentag, Hebelprodukte) bleiben, ebenso alles, was in echter Zeit läuft (Saisonende, Battles,
// Turniere, Abstimmungen). Die laufende Saison endet wie angekündigt; erst die nächste dauert 91 Tage.
import { DEV_CLOCK, TIME_MIGRATION, TIME_PRESETS } from '../settings.js';

/** Zeitmodus eines alten Spielstands ohne Vermerk: aus dem Abstand der letzten Quartalsberichte (Median über alle Werte) */
export function inferMode(g) {
  const gaps = [];
  const all = [...g.stocks.values(), ...(g.firm?.shadows?.() ?? [])];
  for (const s of all) {
    // nur eigene Berichte (Tag > 0): Die Vorgeschichte trägt Tag 0, und der erste Bericht liegt gestaffelt im ersten Quartal
    const q = (s.fund?.quarters ?? []).filter((x) => x.day > 0);
    if (q.length >= 2) gaps.push(q.at(-1).day - q.at(-2).day);
  }
  if (gaps.length < 3) return null;
  gaps.sort((a, b) => a - b);
  const med = gaps[Math.floor(gaps.length / 2)];
  // nächstgelegenes Quartal der Presets
  let best = null, dist = Infinity;
  for (const [m, p] of Object.entries(TIME_PRESETS)) { const d = Math.abs(p.quarterDays - med); if (d < dist) { dist = d; best = m; } }
  return dist <= 2 ? best : null;
}

/**
 * Stellt die Welt um, wenn ihr Zeitmodus nicht der eingestellte ist. saved: Zeitmodus aus dem Spielstand (core.timeMode).
 * Rückgabe: Protokoll der Umstellung oder null.
 */
export function migrateTime(g, saved) {
  const to = g.cfg.timeMode;
  // alte Spielstände ohne Vermerk: Zeitmodus der gespeicherten Einstellungen bzw. aus dem Abstand der Quartalsberichte
  // (nicht mit der Entwickler-Uhr: Testwelten ohne Vermerk sollen nicht umgestellt werden)
  const from = saved ?? TIME_MIGRATION.from ?? (DEV_CLOCK ? null : inferMode(g));
  if (!from || from === to || !TIME_PRESETS[from] || !TIME_PRESETS[to]) return null;
  const P0 = TIME_PRESETS[from], P1 = TIME_PRESETS[to];
  // Faktor für Quartale; Spieljahre strecken sich gleich (4 Quartale je Spieljahr in allen Presets)
  const kQ = P1.quarterDays / P0.quarterDays;
  const day = g.day;
  const stretch = (v, k) => (Number.isFinite(v) && v > day ? Math.round(day + (v - day) * k) : v);
  const back = (v, k) => (Number.isFinite(v) && v <= day ? Math.round(day - (day - v) * k) : v);
  const log = { from, to, day, stocks: 0, firms: 0, projects: 0, hedges: 0, bonds: 0 };

  // 1. Quartalszahlen: Restzeit bis zum nächsten Bericht strecken; der Beginn des laufenden Quartals rückt so zurück,
  //    dass der erreichte Anteil des Quartals gleich bleibt (aufgelaufene Dividende und Wachstum springen nicht)
  const funds = [...g.stocks.values(), ...(g.firm?.shadows?.() ?? [])].filter((s) => s.fund && !s.delisted);
  for (const s of funds) {
    const f = s.fund;
    if (Number.isFinite(f.nextEarningsDay) && f.nextEarningsDay > day) {
      f.nextEarningsDay = stretch(f.nextEarningsDay, kQ);
      if (Number.isFinite(f.divAccStart)) f.divAccStart = back(f.divAccStart, kQ);
      log.stocks++;
    }
  }
  // 2. Spielerfirmen: Absicherungen (Laufzeit in Quartalen), Firmenanleihen (Laufzeit in Spieljahren), Projekte
  for (const pf of g.firm?.list ?? []) {
    if (pf.status === 'closed') continue;
    log.firms++;
    for (const h of pf.hedges ?? []) { h.due = stretch(h.due, kQ); log.hedges++; }
    for (const b of pf.bonds ?? []) {
      if (b.status !== 'live') continue;
      b.matDay = stretch(b.matDay, kQ); b.issueDay = back(b.issueDay, kQ); b.lastCoupon = back(b.lastCoupon, kQ);
      log.bonds++;
    }
    // Projekte entscheiden ab jetzt an ihrem eigenen Tag (firmops.stageWindow): die laufende Stufe behält den angekündigten
    // Termin (den Quartalsbericht, jetzt gestreckt), die folgenden Stufen bekommen eigene Laufzeiten
    for (const x of pf.projects ?? []) { if (Number.isFinite(x.stageEnd) && x.stageEnd > day) x.stageEnd = stretch(x.stageEnd, kQ); log.projects++; }
  }
  // 3. Marktanleihen mit fester Fälligkeit: Fälligkeit, Ausgabetag und Kupontermine (Laufzeit in Spieljahren)
  for (const sl of g.mktBonds?.slots ?? []) {
    const s = g.stocks.get(sl.symbol);
    if (Number.isFinite(sl.pendingDay)) sl.pendingDay = stretch(sl.pendingDay, kQ);
    if (!s || s.delisted || !(sl.matDay > day)) continue;
    sl.matDay = stretch(sl.matDay, kQ); sl.issueDay = back(sl.issueDay, kQ);
    Object.assign(s, { matDay: sl.matDay, issueDay: sl.issueDay });
    if (s.asset && Number.isFinite(s.asset.couponStart)) s.asset.couponStart = back(s.asset.couponStart, kQ);
    try { s.maturity = g.mktBonds.T(s); } catch { /* egal */ }
    log.bonds++;
  }
  g.season.timeMigrated = { from, day, at: Date.now() };
  g.metaDirty = true;
  const text = `Welt auf Echtzeit umgestellt (vorher ${from}): Quartal ${P0.quarterDays} → ${P1.quarterDays} Handelstage, Spieljahr ${P0.daysPerYear} → ${P1.daysPerYear}. Gestreckt: ${log.stocks} Quartalstermine, ${log.hedges} Absicherungen, ${log.bonds} Anleihen; ${log.projects} Projekte entscheiden ab jetzt an eigenen Tagen. Die laufende Saison endet wie geplant, die nächste dauert ${P1.seasonDays} Tage.`;
  console.log(`[zeit] ${text}`);
  try { g.log?.('admin', text); } catch { /* ohne Protokoll */ }
  return { ...log, text };
}
