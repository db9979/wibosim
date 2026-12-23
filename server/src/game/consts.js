// Gemeinsame Konstanten des Spielkerns (game.js und src/game/*.js)
export const DAY = 86_400_000;
/** Saisonlänge in ms: Echtzeit seasonDays Kalendertage, Turbo seasonDays Handelstage (je dayMs) –
 *  sonst wären es bei 15-Minuten-Tagen und 14 „Tagen“ rund 1.344 Handelstage (42 Spieljahre) */
export const seasonMs = (cfg) => (cfg.timeMode === 'turbo' ? Math.max(1, cfg.seasonDays) * Math.max(60_000, cfg.dayMs) : cfg.seasonDays * DAY);
/** Handelstage einer Saison (g.day zählt Handelstage): Zeitraffer seasonDays; Echtzeit seasonDays Kalendertage mit 252
 *  Handelstagen je 365 Kalendertage – 91 Kalendertage sind 63 Handelstage */
export const seasonTradingDays = (cfg) => {
  const n = Number(cfg?.seasonDays) || 0;
  return Math.max(0, Math.round(cfg?.timeMode === 'turbo' ? n : (n * 252) / 365));
};
export const OPEN_CALL_MS = 10 * 60_000;      // Aufrufphase der Eröffnungsauktion (Echtzeit)
