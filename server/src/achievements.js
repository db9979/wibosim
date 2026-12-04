// Erfolge – sorgen für Langzeitmotivation über Saisons hinweg (bleiben beim Saison-Reset erhalten).
export const ACHIEVEMENTS = {
  first_trade:   { icon: '🎯', title: 'Erster Trade',        desc: 'Führe deinen ersten Trade aus' },
  trades_100:    { icon: '⚡', title: 'Daytrader',            desc: '100 Trades in einer Saison' },
  trades_1000:   { icon: '🤖', title: 'Hochfrequenz',         desc: '1.000 Trades in einer Saison' },
  diversified:   { icon: '🧺', title: 'Diversifiziert',       desc: 'Halte gleichzeitig Aktien aus 5 Sektoren' },
  return_10:     { icon: '📈', title: 'Zweistellig',          desc: '+10 % Rendite in einer Saison' },
  return_50:     { icon: '🚀', title: 'Raketenstart',         desc: '+50 % Rendite in einer Saison' },
  millionaire:   { icon: '💰', title: 'Millionär',            desc: 'Depotwert über 1.000.000 €' },
  drawdown:      { icon: '🩹', title: 'Lehrgeld',             desc: 'Erleide einen Drawdown von 25 %' },
  comeback:      { icon: '🔄', title: 'Comeback',             desc: 'Nach −20 % wieder ins Plus' },
  voter:         { icon: '🗳️', title: 'Wähler',               desc: 'Stimme bei 10 Gesetzesvorlagen ab' },
  short_profit:  { icon: '🐻', title: 'Bär',                  desc: 'Schließe einen Leerverkauf mit Gewinn' },
  margin_call:   { icon: '📉', title: 'Margin Call',          desc: 'Werde zwangsweise glattgestellt – passiert den Besten' },
  dividend_5:    { icon: '💶', title: 'Dividendenjäger',      desc: 'Kassiere 5 Dividendenzahlungen' },
  risk_manager:  { icon: '🛡️', title: 'Risikomanager',        desc: 'Ein Stop-Loss hat dich vor Schlimmerem bewahrt' },
  battle_win:    { icon: '⚔️', title: 'Duellant',             desc: 'Gewinne ein Battle' },
  battle_10:     { icon: '🏅', title: 'Gladiator',            desc: 'Gewinne 10 Battles' },
  elo_1200:      { icon: '👑', title: 'Meisterhändler',       desc: 'Erreiche 1200 Battle-Elo' },
  season_gold:   { icon: '🥇', title: 'Saisonsieger',         desc: 'Platz 1 am Saisonende' },
  season_silver: { icon: '🥈', title: 'Vizemeister',          desc: 'Platz 2 am Saisonende' },
  season_bronze: { icon: '🥉', title: 'Podium',               desc: 'Platz 3 am Saisonende' },
  tournament_win:{ icon: '🏆', title: 'Turniersieger',        desc: 'Gewinne ein Turnier im K.-o.-System' },
  networker:     { icon: '🤝', title: 'Netzwerker',           desc: 'Ein eingeladener Freund hat seinen ersten Handel gemacht' },
  networker_3:   { icon: '🕸️', title: 'Netzwerker II',        desc: 'Drei eingeladene Freunde handeln aktiv' },
  networker_10:  { icon: '🌐', title: 'Netzwerker III',       desc: 'Zehn eingeladene Freunde handeln aktiv' },
  lever_first:   { icon: '🎚️', title: 'Hebel angesetzt',      desc: 'Kaufe dein erstes Hebelprodukt (Optionsschein oder Turbo)' },
  lever_double:  { icon: '✌️', title: 'Verdoppelt',           desc: 'Verkaufe ein Hebelprodukt zum doppelten Einstandskurs oder mehr' },
  lever_ko:      { icon: '💥', title: 'Ausgeknockt',          desc: 'Erlebe einen Knock-out – Hebel wirkt in beide Richtungen' },
};

import { SECTOR_OF } from './world.js';

/** Liefert IDs der Erfolge, die jetzt erfüllt sind (Engine filtert bereits freigeschaltete). */
export function checkAchievements(p, equity, startCash) {
  const out = [];
  const ret = equity / startCash - 1;
  if (p.trades >= 1) out.push('first_trade');
  if (p.trades >= 100) out.push('trades_100');
  if (p.trades >= 1000) out.push('trades_1000');
  const sectors = new Set(Object.keys(p.positions).filter((s) => p.positions[s].qty > 0).map((s) => SECTOR_OF[s]));
  if (sectors.size >= 5) out.push('diversified');
  if (ret >= 0.10) out.push('return_10');
  if (ret >= 0.50) out.push('return_50');
  if (equity >= 1_000_000) out.push('millionaire');
  if (p.peakEquity && equity <= p.peakEquity * 0.75) out.push('drawdown');
  if (ret <= -0.20) p.wasDown20 = true;
  if (p.wasDown20 && ret > 0) out.push('comeback');
  if ((p.votes ?? 0) >= 10) out.push('voter');
  return out;
}
