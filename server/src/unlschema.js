// Stufen: Einstellungen für das Admin-Menü (Gruppe „Freischaltungen“, Präfix unl…). Eigene Datei ohne Spiel-Abhängigkeiten,
// damit settings.js sie laden kann, ohne einen Import-Kreis zu bilden. Die Tabelle steht in public/js/unlocks.js.
import { UNL_FEATURES, unlKey } from '../public/js/unlocks.js';

const G = 'Freischaltungen';
/**
 * Stand der Stufentabelle. 2 = Stufen 1–10 (Schnell-Battle, Firma, neue Reihenfolge, Agenten folgen den Stufen).
 * 3 = gestreckte Handelstage (Einstieg über etwa fünf Handelstage, dazu höchstens eine Freischaltung je Handelstag).
 * 4 = eigene Firma zusätzlich erst nach 10 Trades und 10 Handelstagen (docs/BALANCING.md 68).
 */
export const UNL_TABLE_VERSION = 4;

// Tests und Messläufe gründen Firmen ohne Vorlauf; geprüft wird die Bedingung in balancing68.test.js mit den echten Vorgaben
const TEST = process.env.NODE_ENV === 'test';
export function unlSchema() {
  const out = {
    unlAllOpen: [false, { group: G, label: 'Alles sofort freigeschaltet (für alle Spieler; aus = neue Konten starten gestuft, Bestandsspieler haben immer alles frei)' }],
    unlAgents:  [true, { group: G, label: 'Stufen auch für KI-Agenten und Handelsschlüssel (MCP) erzwingen – sie handeln im Namen ihres Spielers (aus = Agenten dürfen alles, was die Spielregeln erlauben)' }],
    unlTable:   [UNL_TABLE_VERSION, { group: G, label: 'Stand der Stufentabelle (intern)', internal: true, min: 1, max: 99 }],
    unlPerDay:  [1, { group: G, label: 'Höchstens so viele neue Funktionen je Handelstag (0 = ohne Grenze)', unit: 'Funktionen', min: 0, max: 20 }],
  };
  for (const f of UNL_FEATURES) {
    const name = f.short ?? f.title;
    out[unlKey(f.id, 'Lvl')] = [f.level, { group: G, label: `${name}: ab Stufe`, unit: 'Stufe', min: 1, max: 50 }];
    out[unlKey(f.id, 'Trades')] = [TEST && f.id === 'firm' ? 0 : f.trades, { group: G, label: `${name}: und mindestens so viele Trades`, unit: 'Trades', min: 0, max: 1000 }];
    out[unlKey(f.id, 'Days')] = [TEST && f.id === 'firm' ? 0 : f.days, { group: G, label: `${name}: und so viele Handelstage seit Beitritt`, unit: 'Tage', min: 0, max: 365 }];
  }
  return out;
}

/**
 * Vorgaben der Stufentabelle 1 (bis zur Umstellung auf Stufen 1–10). Gespeicherte Einstellungen werden komplett
 * geschrieben – ohne Umstellung blieben alte Vorgaben stehen. Nur Werte, die noch genau der alten Vorgabe entsprechen,
 * bekommen die neue; was die Spielleitung bewusst geändert hat, bleibt.
 */
const V1 = {
  unlAgents: false, onbDays: 7,
  unlEtfLvl: 2, unlEtfTrades: 1, unlEtfDays: 0,
  unlBattlesLvl: 2, unlBattlesTrades: 1, unlBattlesDays: 0,
  unlBondLvl: 2, unlBondTrades: 3, unlBondDays: 1,
  unlAdvordersLvl: 3, unlAdvordersTrades: 3, unlAdvordersDays: 1,
  unlCommodityLvl: 3, unlCommodityTrades: 5, unlCommodityDays: 2,
  unlClansLvl: 3, unlClansTrades: 5, unlClansDays: 2,
  unlShortLvl: 4, unlShortTrades: 10, unlShortDays: 3,
  unlPoliticsLvl: 4, unlPoliticsTrades: 5, unlPoliticsDays: 3,
  unlDerivsLvl: 5, unlDerivsTrades: 20, unlDerivsDays: 5,
  unlTakeoverLvl: 6, unlTakeoverTrades: 30, unlTakeoverDays: 7,
};

/** Vorgaben der Stufentabelle 2 für die Handelstage (vor dem Strecken auf etwa fünf Handelstage) */
const V2 = {
  unlBattlebotDays: 0, unlBondDays: 1, unlAdvordersDays: 1, unlBattlesDays: 1, unlClansDays: 2, unlCommodityDays: 2,
  unlPoliticsDays: 3, unlShortDays: 3, unlDerivsDays: 5, unlTakeoverDays: 7,
};

/** Vorgaben der Stufentabelle 3 für die eigene Firma */
const V3 = { unlFirmTrades: 0, unlFirmDays: 0 };

/**
 * Gespeicherte Spiel-Einstellungen auf die aktuelle Stufentabelle heben (rein, testbar; ändert `game`).
 * firmMinLevel (frühere eigene Firmen-Sperre) geht in unlFirmLvl auf – eine bewusst geänderte Mindeststufe bleibt.
 * @param {Record<string, any>} game gespeicherter Abschnitt „game“ @param {Record<string, any>} defaults neue Vorgaben
 * @returns {string[]} umgestellte Schlüssel
 */
export function unlMigrate(game, defaults) {
  const ver = Number(game?.unlTable) || 1;
  if (!game || ver >= UNL_TABLE_VERSION) return [];
  const out = [];
  const lift = (table) => {
    for (const [k, old] of Object.entries(table)) {
      if (k in game && game[k] === old && k in defaults && defaults[k] !== old) { game[k] = defaults[k]; if (!out.includes(k)) out.push(k); }
    }
  };
  if (ver < 2) lift(V1);
  if (ver < 3) lift(V2);
  if (ver < 4) lift(V3);
  if ('firmMinLevel' in game) {
    if (Number(game.firmMinLevel) !== 5 && !('unlFirmLvl' in game)) { game.unlFirmLvl = Number(game.firmMinLevel); out.push('unlFirmLvl'); }
    delete game.firmMinLevel;
  }
  game.unlTable = UNL_TABLE_VERSION;
  return out;
}
