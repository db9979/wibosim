// Öffentliche Schnittstelle der Illustrationen (siehe docs/GRAFIK.md):
//   scene({ seed, category, mood, w, h, … }) → SVG-Zeichenkette
//   planScene / renderScene / sceneLabel     → Plan getrennt vom Zeichnen (z. B. Beschreibung vorab)
//   palette(seed), PALETTES, rng(seed), hash(s)
//   parts.sky | land | build | props | vehicles | people | weather → einzelne Bauteile
//   newsSpec / newsCategory / planFeed        → Bilder zu Meldungen mit Abstand zu den Nachbarn
import * as sky from './parts/sky.js';
import * as land from './parts/land.js';
import * as build from './parts/build.js';
import * as props from './parts/props.js';
import * as vehicles from './parts/vehicles.js';
import * as people from './parts/people.js';
import * as weather from './parts/weather.js';

export { scene, planScene, renderScene, sceneLabel, TODS, TOD_KEYS, CATEGORIES, CAT_LABEL } from './scene.js';
export { palette, PALETTES } from './palette.js';
export { rng, hash } from './rng.js';
export { mix, lighten, darken, desat } from './color.js';
export { MOTIFS } from './motifs/index.js';
export { BACKGROUNDS, BG_LABEL } from './parts/land.js';
export { newsSpec, newsCategory, planFeed, planWithDistance, comboOf, clash } from './newsart.js';
export const parts = { sky, land, build, props, vehicles, people, weather };
