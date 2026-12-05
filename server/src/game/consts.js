// Gemeinsame Konstanten des Spielkerns (game.js und src/game/*.js)
export const DAY = 86_400_000;
/** Saisonlänge in ms: Echtzeit seasonDays Kalendertage, Turbo seasonDays Handelstage (je dayMs) –
 *  sonst wären es bei 15-Minuten-Tagen und 14 „Tagen“ rund 1.344 Handelstage (42 Spieljahre) */
export const seasonMs = (cfg) => (cfg.timeMode === 'turbo' ? Math.max(1, cfg.seasonDays) * Math.max(60_000, cfg.dayMs) : cfg.seasonDays * DAY);
export const OPEN_CALL_MS = 10 * 60_000;      // Aufrufphase der Eröffnungsauktion (Echtzeit)
