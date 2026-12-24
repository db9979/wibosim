// Szenenbilder vorausberechnen (sceneart.js): jede Minute aus routes/eink.js. Für jeden Spieler mit gekoppeltem Gerät (in
// den letzten 2 Tagen gemeldet) und eingeschalteter Seite „Zeitung lesen“, „Börsennachrichten“, „Bilder des Tages“ oder „Chefbüro“ baut
// es die Seitenmodelle mit ctx.warm – die bestellen fehlende Bilder mit niedriger Priorität, ohne etwas zu zeichnen. Nur wenn
// sich die Lage geändert hat (neue Ausgabe, neue Meldungen, andere Seiten), sonst kostet es nichts. Gezeichnet wird danach im
// Kindprozess, nacheinander – meist ist das Bild fertig, bevor das Gerät das nächste Mal fragt.
import { withNotes } from './pages.js';
import { LESE_PAGES } from './lesepages.js';
import { subCount, subModel } from './subpages.js';
import { optOf } from './devices.js';
import { sceneArtOn } from './sceneart.js';

const SEEN_MS = 2 * 86_400_000;
const last = new Map();   // Spieler → Kennzeichen der zuletzt vorausberechneten Lage

/** Vorausberechnen; liefert die Zahl der Spieler, für die Modelle gebaut wurden */
export function warmScenes(g, devices, now = Date.now()) {
  if (!sceneArtOn() || !devices?.byId) return 0;
  const issue = (g.press?.issues ?? [])[0];
  const news = g.news?.[0];
  const base = `${issue?.id ?? ''}|${issue?.nr ?? ''}|${news?.id ?? ''}|${news?.ts ?? ''}|${Math.floor(now / 300_000)}`;
  let n = 0;
  for (const d of devices.byId.values()) {
    if (d.revoked || !d.player || !(now - (d.lastSeen ?? 0) < SEEN_MS)) continue;
    const p = g.players?.get(d.player);
    if (!p) continue;
    const pages = devices.prefs(p).pages.filter((id) => id === 'zeitung' || id === 'boersennews' || id === 'bilder' || id === 'chef');
    if (!pages.length) continue;
    const gray = optOf(d).gray !== false;
    const sig = `${base}|${pages.join(',')}|${gray ? 'g' : 'b'}|${JSON.stringify(p.eink?.view ?? {})}`;
    const key = `${p.id}|${d.id}`;
    if (last.get(key) === sig) continue;
    last.set(key, sig);
    if (last.size > 2000) last.delete(last.keys().next().value);
    const ctx = { now, gray, warm: true, index: 1, count: 1 };
    for (const id of pages) {
      try {
        if (id === 'zeitung' || id === 'bilder') LESE_PAGES[id].model(g, p, now, ctx);
        if (id === 'bilder' && optOf(d).slide) LESE_PAGES[id].model(g, p, now, { ...ctx, slide: true });
        if (id === 'chef') withNotes(g, p, id, ctx);
        if (id === 'boersennews') {
          const m = withNotes(g, p, id, ctx);
          for (let k = 1; k <= subCount(p, m); k++) subModel(g, p, m, k, ctx);
        }
      } catch (e) { console.warn('[szenenbild] Vorausberechnen:', e.message); }
    }
    n++;
  }
  return n;
}
