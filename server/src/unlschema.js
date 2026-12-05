// Stufen: Einstellungen für das Admin-Menü (Gruppe „Freischaltungen“, Präfix unl…). Eigene Datei ohne Spiel-Abhängigkeiten,
// damit settings.js sie laden kann, ohne einen Import-Kreis zu bilden. Die Tabelle steht in public/js/unlocks.js.
import { UNL_FEATURES, unlKey } from '../public/js/unlocks.js';

const G = 'Freischaltungen';

export function unlSchema() {
  const out = {
    unlAllOpen: [false, { group: G, label: 'Alles sofort freigeschaltet (für alle Spieler; aus = neue Konten starten gestuft, Bestandsspieler haben immer alles frei)' }],
    unlAgents:  [false, { group: G, label: 'Stufen auch für KI-Agenten (MCP) erzwingen (aus = Agenten dürfen alles, was die Spielregeln erlauben)' }],
  };
  for (const f of UNL_FEATURES) {
    const name = f.short ?? f.title;
    out[unlKey(f.id, 'Lvl')] = [f.level, { group: G, label: `${name}: ab Stufe`, unit: 'Stufe', min: 1, max: 50 }];
    out[unlKey(f.id, 'Trades')] = [f.trades, { group: G, label: `${name}: und mindestens so viele Trades`, unit: 'Trades', min: 0, max: 1000 }];
    out[unlKey(f.id, 'Days')] = [f.days, { group: G, label: `${name}: und so viele Handelstage seit Beitritt`, unit: 'Tage', min: 0, max: 365 }];
  }
  return out;
}
