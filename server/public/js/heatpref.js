// Farbe der Kurskarten: Grün/Rot (Standard) oder Blau/Orange bei Rot-Grün-Schwäche. Eine Wahl für alle Karten
// (Handel › Heatmap, Handel › Klassisch › Karte, „Markt heute“), einzustellen unter Konto › Darstellung.
// Sie liegt bei den Handelsansichten des Spielers (tvcore.js, heat.cb): Wer früher in der Heatmap Blau/Orange gewählt
// hat, behält das und bekommt es jetzt überall. Bei jedem Wechsel feuert document das Ereignis „wibo:heat“.
import { S } from './state.js';
import { store } from './util.js';
import { readPrefs, writePrefs } from './tvcore.js';

const uid = () => S.profile?.id ?? 'gast';
export const heatCb = () => readPrefs(store, uid()).heat.cb;
export function setHeatCb(cb) {
  const p = readPrefs(store, uid());
  writePrefs(store, uid(), { ...p, heat: { ...p.heat, cb: !!cb } });
  document.dispatchEvent(new CustomEvent('wibo:heat', { detail: { cb: !!cb } }));
}

export const heatPrefHtml = () => `<div class="field heat-pref"><label for="sHeatCb">Farben der Kurskarten</label><select id="sHeatCb">
    <option value="rg"${heatCb() ? '' : ' selected'}>Grün für Plus, Rot für Minus</option><option value="bo"${heatCb() ? ' selected' : ''}>Blau für Plus, Orange für Minus</option></select>
  <small class="muted block">Gilt für alle Karten: Heatmap, Karte im Handel und „Markt heute“. Blau/Orange ist bei Rot-Grün-Schwäche besser zu unterscheiden.</small></div>`;
export function bindHeatPref(root) {
  root.querySelector('#sHeatCb')?.addEventListener('change', (e) => setHeatCb(e.target.value === 'bo'));
}
