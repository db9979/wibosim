// Erfolge – sorgen für Langzeitmotivation über Saisons hinweg (bleiben beim Saison-Reset erhalten).
export const ACHIEVEMENTS = {
  first_trade:   { icon: 'target', title: 'Erster Trade',        desc: 'Führe deinen ersten Trade aus' },
  trades_100:    { icon: 'bolt', title: 'Daytrader',            desc: '100 Trades in einer Saison' },
  trades_1000:   { icon: 'chip', title: 'Hochfrequenz',         desc: '1.000 Trades in einer Saison' },
  diversified:   { icon: 'pie', title: 'Diversifiziert',       desc: 'Halte gleichzeitig Aktien aus 5 Sektoren' },
  return_10:     { icon: 'chart-up', title: 'Zweistellig',          desc: '+10 % Rendite in einer Saison' },
  return_50:     { icon: 'rocket', title: 'Raketenstart',         desc: '+50 % Rendite in einer Saison' },
  millionaire:   { icon: 'moneybag', title: 'Millionär',            desc: 'Depotwert über 1.000.000 €' },
  drawdown:      { icon: 'bandage', title: 'Lehrgeld',             desc: 'Erleide einen Drawdown von 25 %' },
  comeback:      { icon: 'refresh', title: 'Comeback',             desc: 'Nach −20 % wieder ins Plus' },
  voter:         { icon: 'ballot', title: 'Wähler',               desc: 'Stimme bei 10 Gesetzesvorlagen ab' },
  short_profit:  { icon: 'bear', title: 'Bär',                  desc: 'Schließe einen Leerverkauf mit Gewinn' },
  margin_call:   { icon: 'chart-down', title: 'Margin Call',          desc: 'Werde zwangsweise glattgestellt – passiert den Besten' },
  dividend_5:    { icon: 'euro', title: 'Dividendenjäger',      desc: 'Kassiere 5 Dividendenzahlungen' },
  risk_manager:  { icon: 'shield-check', title: 'Risikomanager',        desc: 'Ein Stop-Loss hat dich vor Schlimmerem bewahrt' },
  battle_win:    { icon: 'swords', title: 'Duellant',             desc: 'Gewinne ein Battle' },
  battle_10:     { icon: 'medal', title: 'Gladiator',            desc: 'Gewinne 10 Battles' },
  elo_1200:      { icon: 'crown', title: 'Meisterhändler',       desc: 'Erreiche 1200 Battle-Elo' },
  season_gold:   { icon: 'medal-1', title: 'Saisonsieger',         desc: 'Platz 1 am Saisonende' },
  season_silver: { icon: 'medal-2', title: 'Vizemeister',          desc: 'Platz 2 am Saisonende' },
  season_bronze: { icon: 'medal-3', title: 'Podium',               desc: 'Platz 3 am Saisonende' },
  tournament_win:{ icon: 'trophy', title: 'Turniersieger',        desc: 'Gewinne ein Turnier im K.-o.-System' },
  networker:     { icon: 'handshake', title: 'Netzwerker',           desc: 'Ein eingeladener Freund hat seinen ersten Handel gemacht' },
  networker_3:   { icon: 'network', title: 'Netzwerker II',        desc: 'Drei eingeladene Freunde handeln aktiv' },
  networker_10:  { icon: 'globe', title: 'Netzwerker III',       desc: 'Zehn eingeladene Freunde handeln aktiv' },
  lever_first:   { icon: 'bolt', title: 'Hebel angesetzt',      desc: 'Kaufe dein erstes Hebelprodukt (Optionsschein oder Turbo)' },
  lever_double:  { icon: 'chart-up', title: 'Verdoppelt',           desc: 'Verkaufe ein Hebelprodukt zum doppelten Einstandskurs oder mehr' },
  lever_ko:      { icon: 'flame', title: 'Ausgeknockt',          desc: 'Erlebe einen Knock-out – Hebel wirkt in beide Richtungen' },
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
