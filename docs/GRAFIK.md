# Grafik: Illustrations-Engine

Nachrichtenbilder, das Titelbild im Lesemodus, das Aufmacher-Bild im Morgenbriefing, die Schlagzeilen unter „Mein Tag“
und die Titelseite der Zeitung „Die Schlussglocke“ zeichnet eine eigene Illustrations-Engine im Client
(`server/public/js/art/`). Sie erzeugt Inline-SVG, ganz ohne Bilddateien, Bibliotheken oder Netz, und zeigt nur
Wiborien: erfundene Orte, Institutionen und Fahnen, keine echten Firmen, Personen, Flaggen oder Hoheitszeichen.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `rng.js` | `hash(text)` (32 Bit) und `rng(seed)`: deterministischer Zufall (sfc32) mit `range`, `int`, `pick`, `chance`, `sign`, `weighted`, `shuffle`, `fork` |
| `color.js` | Farbhilfen `mix`, `lighten`, `darken`, `desat`, `lum`, `hsl` |
| `svg.js` | kleine SVG-Bausteine (`rect`, `path`, `poly`, `g`, `lin`/`rad` für Verläufe, `pattern`) |
| `palette.js` | 48 Paletten, `palette(seed)` |
| `parts/` | Teile-Bibliotheken: `sky` (Himmel, Sonne, Mond, Sterne, 4 Wolkenformen, Vögel, Regenbogen, Polarlicht), `land` (Hügelketten, Wasser, Böden, Silhouetten, 20 Hintergründe), `build` (Türme mit 7 Dachformen, Häuser, Hallen, Fenstermuster, Kuppeln, Tanks, Silos, Fahnen), `props` (Bäume in 6 Arten, Laternen, Bänke, Zäune, Strommasten, Windräder, Kioske, Bojen …), `vehicles` (Auto, Lkw, Bus, Tram, 3 Zugarten, Frachter, Fähre, Segelboot, Schlepper, Flugzeug, Traktor, Stapler, Bagger, Container), `people` (Silhouetten in 10 Haltungen, Menschenmengen), `weather` (Regen, Schnee, Nebelbänke, Blitz, Wind) |
| `motifs/` | 16 Kategorien mit je 8 parametrischen Hauptmotiven (128 Motive) |
| `scene.js` | Szenen-Komponist: `planScene` (billige Auswahl), `renderScene` (Zeichnen), `scene` (beides), `sceneLabel` |
| `newsart.js` | Meldung → Kategorie, Stimmung → Laune, Abstandsregeln gegen Wiederholung (`planFeed`) |
| `ill.js` | Einbindung in die Oberfläche: Platzhalter, Lazy-Rendering, LRU-Cache, Gedächtnis gegen Wiederholung |
| `index.js` | öffentliche Schnittstelle zum Wiederverwenden |

Ebenen einer Szene, von hinten nach vorn: Himmel nach Tageszeit, Hintergrund (Küste, Hügel, Skyline, Hafen,
Industrie, Felder, Gebirge, Fluss, Seewald, Altstadt, Vorstadt, Dünen, Weinberge, Bucht, Bankenviertel, Werft,
Steinbruch, Kanal, Promenade, Moor), Requisiten im Mittelgrund, Hauptmotiv, Menschen, Vordergrund, Wetter, Farbstimmung
mit Vignette. Innenraum-Motive (Rednerpult, Labor, Parkett, Tresor …) bekommen eine Raumwand mit Fenstern statt einer
Landschaft. Tageszeiten: Morgenrot, Tag, Abenddämmerung, Nacht, grauer Himmel, Gewitter, Schnee, Nebel, Regen.
Bildausschnitte: weit, nah, Untersicht, Aufsicht.

## Schnittstelle

```js
import { scene, planScene, renderScene, palette, rng, parts, CATEGORIES } from './art/index.js';

// fertiges SVG (Zeichenkette), deterministisch
const svg = scene({ seed: 'meldung-42', category: 'energie', mood: -0.5, w: 320, h: 180 });

// erst planen (sehr billig), dann zeichnen
const plan = planScene({ seed: 'x', category: 'sport', mood: 0.6 });   // { motif, bg, pal, tod, framing, … }
const svg2 = renderScene(plan, { label: 'Illustration: Siegerpodest' });
```

Optionen von `scene`/`planScene`: `seed` (Text oder Zahl), `category` (eine von `CATEGORIES`: energie, politik,
krise, technik, boerse, wetter, handel, gesundheit, konsum, bau, agrar, verkehr, firmen, sport, proteste, generic),
`mood` (−1 … 1; positiv heller und wärmer, negativ dunkler und stürmischer), `w`/`h` (Pixel des viewBox),
`variant` (Neuwurf), feste Wahl über `motif`, `bg`, `pal`, `tod`, `framing`, Vorlieben über `prefer: [motive]`.
`renderScene(plan, { label })`: `label` als deutscher `aria-label`; `label: false` macht das SVG `aria-hidden`.

`parts.sky`, `parts.land`, `parts.build`, `parts.props`, `parts.vehicles`, `parts.people`, `parts.weather` sind die
Teile-Bibliotheken. Jede Funktion bekommt einen Zeichen-Kontext `c` (`{ r, W, H, hz, P, defs, k, … }`, wie ihn
`renderScene` anlegt) und liefert SVG-Text. `palette(seed)` liefert eine Palette (`a1 a2 a3 far mid ground lt dk`),
`rng(seed)` den Zufallsgenerator.

Für Nachrichten: `newsSpec(meldung)` → `{ seed, category, mood }`, `planFeed(meldungen, { memo, window })` plant eine
ganze Liste so, dass sich benachbarte Bilder weder Motiv mit Hintergrund oder Palette noch Hintergrund mit Palette
teilen (bei Kollision Neuwurf mit `variant + 1`).

## Einbindung im Client

`illHtml(plan)` aus `ill.js` liefert einen Platzhalter (`<span class="ill" role="img" aria-label="…">`); gezeichnet wird
erst, wenn er sichtbar wird (IntersectionObserver, 240 px Vorlauf, höchstens 8 ms je Frame). Fertige SVG-Texte liegen
in einem LRU-Cache (180 Einträge). Welche Variante eine Meldung bekommen hat, merkt sich der Browser (`wibo.artMemo`),
damit ein Bild beim Neuzeichnen gleich bleibt; die zuletzt gezeigten Kombinationen (`wibo.artRecent`) gehen in die
Abstandsregel ein. CSS-Klassen: `ill-*` (Bilder, Lesemodus, Briefing, Mein Tag) und `zt-*` (Titelseite der Zeitung).

## Budgets und Prüfungen

`server/src/grafik.test.js` prüft Determinismus, gültiges SVG, Größe (< 25 KB je Bild), Zeit, Vielfalt
(2000 Seeds je Kategorie, ≥ 97 % verschiedene Kombinationen aus Motiv, Hintergrund, Palette und Tageszeit),
Wahrnehmungs-Hash (16 × 16 Luminanz, < 2 % Beinahe-Dubletten) und die Abstandsregel über 200 Meldungen.
`scripts/smoke.mjs` prüft im Browser Nachrichtenbilder, Lesemodus und Titelseite auf Desktop und Handy.
