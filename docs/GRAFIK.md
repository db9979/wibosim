# Grafik: Illustrations-Engine

Nachrichtenbilder, das Titelbild im Lesemodus, das Aufmacher-Bild im Morgenbriefing, die Schlagzeilen unter „Mein Tag“
und die Titelseite der Zeitung „Die Schlussglocke“ zeichnet eine eigene Illustrations-Engine im Client
(`server/public/js/art/`). Sie erzeugt SVG (alter Renderer inline, Stufe 3 als zwischengespeichertes Rasterbild), ganz ohne Bilddateien, Bibliotheken oder Netz, und zeigt nur
Wiborien: erfundene Orte, Institutionen und Fahnen, keine echten Firmen, Personen, Flaggen oder Hoheitszeichen.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `rng.js` | `hash(text)` (32 Bit) und `rng(seed)`: deterministischer Zufall (sfc32) mit `range`, `int`, `pick`, `chance`, `sign`, `weighted`, `shuffle`, `fork` |
| `color.js` | Farbhilfen `mix`, `lighten`, `darken`, `desat`, `lum`, `hsl` |
| `svg.js` | kleine SVG-Bausteine (`rect`, `path`, `poly`, `g`, `lin`/`rad` für Verläufe, `pattern`) |
| `palette.js` | 48 Paletten, `palette(seed)` |
| `parts/` | Teile-Bibliotheken: `sky` (Himmel, Sonne, Mond, Sterne, 4 Wolkenformen, Vögel, Regenbogen, Polarlicht), `land` (Hügelketten, Wasser, Böden, Silhouetten, 20 Hintergründe), `build` (Türme mit 7 Dachformen, Häuser, Hallen, Fenstermuster, Kuppeln, Tanks, Silos, Fahnen), `props` (Bäume in 6 Arten, Laternen, Bänke, Zäune, Strommasten, Windräder, Kioske, Bojen …), `vehicles` (Auto, Lkw, Bus, Tram, 3 Zugarten, Frachter, Fähre, Segelboot, Schlepper, Flugzeug, Traktor, Stapler, Bagger, Container), `people` (Silhouetten in 10 Haltungen, Menschenmengen), `weather` (Regen, Schnee, Nebelbänke, Blitz, Wind) |
| `parts/light.js` | Licht und Schatten: gemeinsam genutzte Verläufe (Fassadenlicht, Rundung, Glasspiegelung, weicher Schatten, Lichthof), Kantenlicht, Schlagschatten, Lichtkegel, Bildschirmfläche mit Lichtschein und Glanz |
| `parts/street.js` | Boden für Außenszenen nach Hintergrund (`GROUND`): Gehweg mit Fugen in Fluchtperspektive, Fahrbahn mit Bordstein, Mittellinie, Zebrastreifen und fahrenden Autos; Werkshof mit Schienen; Kai mit Pollern und Kranschienen; Feldweg mit Spurrillen und Zaunpfählen; Dünen mit Bohlenweg. Dazu `cityFar` (ferne Stadt je Hintergrund über `cityscape` aus `city.js`), `fogDepth` (Nebel in Staffeln mit Silhouettenreihen), `frame` (angeschnittene Laterne mit Stadtfahne oder Baum am Bildrand) |
| `parts/city.js` | Stadtsilhouetten `cityscape(c, stil, o)` in bis zu drei Staffeln (fern, Mitte, nah) mit Luftperspektive; Stile `banken`, `skyline`, `alt`, `hafen`, `see` mischen Glastürme mit Rücksprüngen, Bürobauten, Bandfassaden, Altbau, Giebelhäuser, Kirchtürme, Kuppeln, Hallen, Silos, Hotels und Kräne. Ferne und mittlere Staffel sind je ein Umrisspfad, der über `<use>` mit Tages- und Nachtfenstermuster gefüllt wird; die nahe Staffel hat Seitenflächen nach `c.lx`, Glasspiegelung, Dachaufbauten, unregelmäßig erleuchtete Fenster und rote Flugwarnlichter. Dazu `tvTower` (Fernsehturm von Wiborg als Wahrzeichen) und `crane`. Eigener Zufallszweig je Stadt, bei Stromausfall (`c.blackout`) dunkel |
| `parts/energy.js` | Energie-Kulissen: `solarPark` (Modulreihen in Fluchtperspektive mit Rahmen, Zellraster, Himmelsspiegelung und Glanzstreifen, Wartungsweg, Wechselrichterhaus, Zaun, Wiese, Schafe), `solarRoofs` (Häuser mit PV-Dächern und Speicher), `lattice` (Gittermast mit Traversen und Isolatoren), `powerLine` (Trasse mit durchhängenden Leiterseilen, bei Störung dunkle Stadt und Funken, beim Ausbau Autokran und Monteure), `substation` (Umspannwerk mit Transformatoren, Schaltfeldern, Sammelschienen, Brandwand und Zaun) |
| `parts/civic.js` | `justitia`, `courthouse` (Gerichtsgebäude mit Seitenflügeln und Waage im Giebel), `gasStorage` (Gasbehälter mit Füllstandsanzeige, Kugelbehälter, Rohrbrücke) |
| `parts/scenery.js` | große Außenkulissen: Containerbrücke (Portal, Ausleger mit Fachwerk, Laufkatze, nachts Lichter), Portalkran, Kaikante, Ladenfront (Schaufenster mit Ware, Markise, Schild, Licht am Abend), Tankstellendach, Pumpenbock-Silhouetten, Fackel, Konfetti |
| `parts/stage.js` | Bühne und Büro für die häufigsten Börsenmotive: Publikum von hinten, Rednerpult, Bühnenlicht, Diagrammraster, Kerzenchart mit Durchschnitt und Volumen, Münzstapel mit Rändelung, Monitore |
| `motifs/` | 16 Kategorien mit 143 parametrischen Hauptmotiven (je 8 in `a.js`–`d.js`, dazu 15 für häufige Nachrichtenthemen in `e.js`) |
| `scene.js` | Szenen-Komponist: `planScene` (billige Auswahl), `renderScene` (Zeichnen), `scene` (beides), `sceneLabel` |
| `newsmatch.js` | Bildbezug: Meldung → Thema → passende Motive, Hintergründe, Tageszeiten und Bildzeichen (siehe unten) |
| `cue.js` | Bildzeichen: Logo und Kürzel der Firma, Kursabzeichen mit Pfeil, Transparent mit Losung, Porträt, Produkte |
| `newsart.js` | Meldung → Szenenvorgabe (über `newsmatch.js`), Abstandsregeln gegen Wiederholung (`planFeed`) |
| `ill.js` | Einbindung in die Oberfläche: Platzhalter, Lazy-Rendering, LRU-Cache, Gedächtnis gegen Wiederholung |
| `index.js` | öffentliche Schnittstelle zum Wiederverwenden |

Ebenen einer Szene, von hinten nach vorn: Himmel nach Tageszeit (Verlauf mit Horizontleuchten, Sonne mit Hof und
Strahlenfächer, zweifarbige Wolken mit beleuchteten Kuppen), Hintergrund (Küste, Hügel, Skyline, Hafen,
Industrie, Felder, Gebirge, Fluss, Seewald, Altstadt, Vorstadt, Dünen, Weinberge, Bucht, Bankenviertel, Werft,
Steinbruch, Kanal, Promenade, Moor), Dunst über dem Horizont (Luftperspektive), Requisiten im Mittelgrund, Hauptmotiv mit weichem Schlagschatten
(auf nassem Boden stattdessen eine Spiegelung), Menschen, Vordergrund, Wetter, Licht und Farbstimmung (Lichthof der
Sonne, Schatten auf der sonnenabgewandten Seite, dunklerer Vordergrund, Vignette, feine Körnung).
Lichtrichtung ist `c.lx`: Fassaden, Säulen, Bäume, Wolken und Menschen bekommen auf dieser Seite Kantenlicht.
Gemeinsame Verläufe legt `once(c, name, …)` je Bild nur einmal an (Objektkoordinaten, beliebig oft verwendbar). Innenraum-Motive (Rednerpult, Labor, Parkett, Tresor …) bekommen eine Raumwand mit Fenstern statt einer
Landschaft. Tageszeiten: Morgenrot, Tag, Abenddämmerung, Nacht, grauer Himmel, Gewitter, Schnee, Nebel, Regen.
Bildausschnitte: weit, nah, Untersicht, Aufsicht.

Außenszenen sind dreistufig gestaffelt: ferne Silhouette im Dunst, Mittelgrund mit Gebäuden (Material als Muster:
Klinker, Beton, Naturstein, Wellblech, Rolltor; Erdgeschoss mit Läden, abends warmes Licht auf der Sonnenseite,
nachts erleuchtete Fenster und Lichtkegel), Vordergrund aus `street.js`. Motiv-Felder steuern das Umfeld:
`only` (erlaubte Hintergründe, z. B. Zentralbank nur in der Stadt, Förderfeld nur draußen; Liste in
`motifs/index.js`), `ground: false` (Motiv zeichnet Wasser, Gleise oder Fahrbahn selbst), `frame: false` (kein
Randobjekt), `reflect: false` (keine Spiegelung auf nassem Boden), `dark(plan)` (Stromausfall: Stadt im Hintergrund ohne Licht). Spiegelungen auf nassem Boden lassen Schrift weg. Menschenmengen (`throng`) stehen in Reihen: ferne
Kopfmasse, vereinfachte Figuren in Farbgruppen (Köpfe als runde Linienkappen), vorn ausgearbeitete Menschen.
Gleiche Verläufe und Muster legt `svg.js` je Bild nur einmal ab; Fenster und Figuren außerhalb des Bildes werden
nicht geschrieben. Wird ein Bild mit Stadt zu groß (über 34 KB bei Listenformat, über 61 KB im Großformat), zeichnet
`renderScene` es mit vereinfachter Stadt (`lite` 1: ohne nahe Staffel, `lite` 2: nur ferne Staffel) neu.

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

## Bildbezug (newsmatch.js)

Das Bild soll zeigen, worum es in der Meldung geht. `matchNews(meldung, { sector, name, cat })` wertet in dieser
Reihenfolge aus:

1. **Ereignisart** aus Kennung und Quelle (`earn-` Geschäftszahlen, `ipo-` Börsengang, `dd-` Directors' Dealings,
   `cb-` Zinsentscheid, `strike-` Streik, `flut-` Hochwasser … sowie Quellen wie „Zentralbank“ oder „Ratingagentur“).
2. **Schlagwörter** in Titel und Text: rund 70 Themen mit deutschen Wortstämmen und Gewichten (`=wort` ganzes Wort,
   `^stamm` Wortanfang, `stamm$` Wortende, `a_b` Wortfolge). Der Titel zählt dreifach, jedes Wort je Thema nur einmal.
   Firmenereignisse (Übernahme, Insolvenz, Rückruf …) wiegen mehr, wenn eine Firma handelt. Namen der Spielfirmen
   (`setFirmNames`) werden vorher entfernt, damit „Gipfelstürmer Outdoor“ nicht als Gipfeltreffen zählt.
3. **Branche** als Stütze und als Rückfall (Firmenmeldung ohne Stichwort: Sitz der Firma mit Logo).
4. **Stimmung und Richtung**: Licht und Tageszeit wie bisher; Wörter wie „steigt“, „senkt“, „herabgestuft“ bestimmen
   Pfeil, Balken und Kurven (rot bei schlechter, grün bei guter Nachricht).

Ergebnis: Thema und Motivfamilie, eine Liste passender Motive (`kategorie:motiv`, auch über Kategorien hinweg),
bevorzugte Hintergründe (Orte in Wiborien aus dem Text, je Firma fester Sitz, Thema) und Tageszeiten und das
Bildzeichen `cue`: `logo`/`ticker` (Logo der Firma aus `logos.js` mit Kürzel auf Fassade, Leinwand oder Schild),
`arrow`/`tag` (Kursabzeichen mit Pfeil, Kürzel, „WIBO-10“ oder „%“), `slogan` (Transparent mit fester Losung aus
`crowd.js`), `portrait` (Porträt aus `people.js`; dieselbe Person bekommt dasselbe Gesicht), `product` (Produktart
je Branche). Ins Bild kommen nur Kürzel fiktiver Firmen, feste Losungen und Zeichen – nie Text aus echten Schlagzeilen.

`planScene` nimmt dafür `motifs`, `bgs`, `tods`, `cue`, `topic`, `desc`. Ein Neuwurf der Abstandsregel bleibt in den
passenden Motiven und wechselt Hintergrund, Tageszeit, Ausschnitt und Palette. Nur wenn gar nichts passt, kommt ein
allgemeines Motiv (Rückfall). Die Bildbeschreibung nennt Thema, Motiv, Ort, Tageszeit und Bildzeichen, z. B.
„Illustration: Zinsentscheid – Fassade der Zentralbank im Bankenviertel von Wiborg, im Regen, Prozentzeichen mit
Pfeil nach unten“. Große Formate (Lesemodus, Titelseite) zeichnet `renderScene` in ihrer echten Größe: mehr Fenster, Menschen
mit Kragen, Händen und Schuhen, feinere Linien – gestochen scharf auch bei hoher Pixeldichte.

Auswertung: `node scripts/newsmatch-report.mjs [spielmeldungen.json] [--list]` (Prüfsatz `test/newsmatch-corpus.js`,
simulierte Meldungen, Feed-Schlagzeilen aus `scripts/newsstories.mjs`, optional Meldungen eines Spiellaufs).

## Einbindung im Client

`illHtml(plan)` aus `ill.js` liefert einen Platzhalter (`<span class="ill" role="img" aria-label="…">`); gezeichnet wird
erst, wenn er sichtbar wird (IntersectionObserver, 240 px Vorlauf, höchstens 8 ms je Frame). Fertige SVG-Texte liegen
in einem LRU-Cache (180 Einträge). Welche Variante eine Meldung bekommen hat, merkt sich der Browser (`wibo.artMemo`),
damit ein Bild beim Neuzeichnen gleich bleibt; die zuletzt gezeigten Kombinationen (`wibo.artRecent`) gehen in die
Abstandsregel ein. CSS-Klassen: `ill-*` (Bilder, Lesemodus, Briefing, Mein Tag) und `zt-*` (Titelseite der Zeitung).

## Budgets und Prüfungen

`server/src/newsmatch.test.js` prüft den Bildbezug (Prüfsatz ≥ 95 % passend, Rückfall < 5 %, Bildzeichen ohne fremden
Text, Abstandsregel innerhalb eines Themas, Größe: Liste < 36 KB, groß < 64 KB). `server/src/grafik.test.js` prüft
Determinismus, gültiges SVG, Größe (Listenbild < 36 KB, im Mittel < 24 KB; typisch 19 KB), Zeit, Vielfalt
(2000 Seeds je Kategorie, ≥ 97 % verschiedene Kombinationen aus Motiv, Hintergrund, Palette und Tageszeit),
Wahrnehmungs-Hash (16 × 16 Luminanz, < 2 % Beinahe-Dubletten) und die Abstandsregel über 200 Meldungen.
`scripts/smoke.mjs` prüft im Browser Nachrichtenbilder, Lesemodus und Titelseite auf Desktop und Handy. Die Budgets
oben gelten für den alten Renderer; für Stufe 3 siehe den nächsten Abschnitt.

## Stufe 3: Renderer „Illustration“ (art/v3/)

Seit Phase 1 der Stufe 3 zeichnet ein zweiter Renderer die meisten Nachrichtenbilder als Szene in echter Perspektive;
seit Phase 2 sind auch die häufigsten Hauptmotive echte 3D-Objekte.
Er nimmt **denselben Plan** wie der alte Renderer (`planScene`: Motiv, Hintergrund, Tageszeit mit Wetter, Stimmung,
Palette, Ausschnitt, Bildzeichen) und ist je Plan deterministisch; Listen- und Großbild entstehen aus demselben Plan.

| Datei | Inhalt |
|---|---|
| `v3/kit.js` | 3D-Grundlage (aus dem Prototyp): Projektion `c.p(X, Y, Z)` mit einem Horizont und einem Fluchtpunkt, Quader, Flächen, Licht `c.shade`, Luftperspektive `c.air`, Verläufe und Filter mit Präfix-Kennungen, Bodenprüfung `c.foot` / `c.checkFeet` |
| `v3/core.js` | Licht je Tageszeit (eine Sonnenrichtung, Farbe, Dunst, Schattenstärke, Verdeckung, Himmelslicht, Gegenlicht), Kamera je Ausschnitt, Himmel mit Dunst am Horizont und Streulicht der Sonne, Wolken mit Volumen (immer über den Dächern), Kontakt- und Schlagschatten mit Halbschatten, Verdeckung am Wandfuß (`aoFoot`), Licht einer Fläche (`faceLight`), Menschen, Bäume, Laternen, Bänke, Fahnen, Regen, Schnee, Bodennebel, Blitz, Nachbearbeitung |
| `v3/bauten.js` | Gebäude (Altbau, Büro, Glas, Bank, Haus, Halle, Speicher), Autos, ferne Stadt, Fernsehturm |
| `v3/stadt.js` | Kulissen skyline, bankenviertel, altstadt, vorstadt (Platz mit Fugen, Querstraße, Häuserzeilen) |
| `v3/wasser.js` | hafen, werft, kanal, bucht, promenade, fluss, kueste (Kai, Wasser mit senkrechter Spiegelung, Kräne, Schiffe) |
| `v3/land.js` | industrie, felder, huegel, moor, weinberge, duenen, steinbruch, berge, seewald |
| `v3/innen.js` | Innenraum für alle Motive mit `room` (Saal in Fluchtperspektive, Fenster mit Aussicht auf den Ort der Meldung, Wetter nur draußen) |
| `v3/bau3.js` | Bausteine der 3D-Motive: Quader mit Schatten, Fassadenraster, Glasfassade, Türen, Säulen, Treppen, Markisen, Zäune, Schranken, Einkaufswagen, Kisten, Feuertonne, Warndreieck, Absperrband, Lkw, Schrift auf Flächen |
| `v3/figur.js` | Menschen in 3D-Lage (stehend, von hinten, sitzend), Kleidung, Transparent mit zwei Trägern, Protestzug |
| `v3/motive.js` | 3D-Hauptmotive (Verzeichnis `V3M`): Bankfassade, Ministerium, Parlament, Firmenzentralen, Fusion mit Brücke, Werk/Werkstor (offen, Streik, Insolvenz, Rückruf), Kurstafel und Laufschrift, Supermarkt mit Einkaufswagen, Schaufenster, Redner mit Megafon, Protestzug, Jobbörse |
| `v3/moebel.js` | Innenräume mit Möbeln (`ROOM_M`): Bühne, Pult, Leinwand, Podiumstisch, Sitzreihen mit Mittelgang, Ratstisch, Plenarsaal, Handelssaal mit Arbeitsplätzen, Labor, Tresor |
| `v3/anlagen.js` | Motive mit eigenem Boden (`OWN_M`): Containerkran mit Frachter, Containerlager, Flughafen-Vorfeld, Autobahn, Umspannwerk, Staudamm, Hochwasser |
| `v3/werke.js` | Werks- und Logistikszenen (`WERKE_M`): Ölfeld mit Pferdekopfpumpen, Gaslager mit Kugeltanks, Zollkontrolle, Logistiklager mit Rampen und Stapler, Rechencontainer, Stromtrasse, Mobilfunkmast, Bodenstation, Wochenmarkt |
| `v3/wetter.js` | Himmels- und Wetterbilder als Szene (`WX_M`): Gewitter, Dürre, Hitze, Regenbogen, Windhose (Sturmböen), Unwetterfront, Drohne |
| `v3/orte.js` | Orte mit eigenem Boden (`ORTE_M`): Tankstelle (Dach mit Leuchten, Zapfsäulen, Preismast), Ladepark, Fahnenreihe vor der Staatskanzlei (nachts angestrahlt), Waage vor dem Justizgebäude, Gewächshaus mit Pflanzwagen, Werkszaun mit Lkw-Schlange, Schranke, Warnleuchte, Maklerbüro; Hilfen `quad`, `cylV`, `handAt`, `carRear`, `truckRear`, `cloth`, `flagPole`, `house`, `PLATZ` |
| `v3/fabrik.js` | Fertigungshalle (`FABRIK_M`, Industrieroboter): Schweißroboter mit Zwei-Gelenk-Arm und Funken, Karossen auf dem Förderband, Schutzzaun mit Gitter, Taktanzeige, Ingenieurin mit Tablet; Raumstil `werk` in `raum.js` |
| `v3/sport.js` | Sport (`SPORT_M`): Stadion mit Tribüne, Flutlicht und Bandenwerbung erfundener Sponsoren, Anzeigetafel, Pokalübergabe mit Konfetti, Siegerpodest, Zieleinlauf mit Zielbogen und Uhr, Vereinsfest mit Wimpeln; Vereine sind erfunden (Nordhafen, Seefeld, Kantenburg, Wiborg, Holmstedt, Altmarkt) |
| `v3/kueste.js` | Küste (`KUESTE_M`, Familie `wasser`): Reede (wartende Frachter weit draußen, Lotsenboot, Tonnen, Fernrohr am Kai), Leuchtturm auf der Mole (Steinschüttung, Gischt, nachts Lichtkegel), Bogenbrücke über den Fluss (Pfeiler, Fahrbahn mit Verkehr, Laternen) |
| `v3/saison.js` | Jahreszeiten auf dem Land (`SAISON_M`): Schneesturm (Räumfahrzeug mit schrägem Schild und Rundumleuchten, Schneestangen, Auto im Graben mit Warnblinker, Schneetreiben in Böen; Tageszeit immer Schnee oder Nacht), Weinlese (Rebzeilen quer zum Blick, Leserinnen in den Gassen, Kisten, Traktor mit Traubenwagen am Wirtschaftsweg) |
| `v3/material.js` | Materialbibliothek: Grundfarben (`MAT`, `mat()` nach Wetter), Oberflächen als SVG-Muster (Asphalt, Beton, Sichtbeton, Ziegel, Putz, Pflaster, Gras, Wasser, Holz, Stein, Schnee), Bodenbänder in Fluchtperspektive (`groundTex`), Flecken (`stains`), Fahrbahnverschleiß (`roadWear`), Nässeglanz (`wetSheen`), Glasfassade (`glassFace`), Metall mit Glanzkante (`metalStops`, `metalSphere`) |
| `v3/index.js` | Weiche `v3Supports(plan)`, `renderV3(plan, { detail, idp, label, fx, feet, dims, sizes })` |
| `v3/raster.js` | Rasterzwischenspeicher (siehe unten) |

**Weiche.** `ill.js` nutzt Stufe 3, wenn `v3Supports(plan)` gilt und der Browser Canvas-Rasterung kann: Seitenverhältnis
16 : 9, Kulisse umgebaut (alle 20 Außenkulissen oben und Innenräume) und, bei Motiven mit eigener Umgebung
(`ground: false`), ein 3D-Motiv mit eigenem Boden in `V3M` (`own: true`). `V3_SKIP` ist seit Phase 2 leer; Himmels- und
Flugbilder sind Wetterszenen. Sonst zeichnet der alte Renderer wie bisher (Rückfall bleibt vollständig erhalten).
Anteil: 96,4 % der Prüfkorpora (325 von 337 Bildern, Phase 1: 85,8 %), 100 % der simulierten Meldungen
(Phase 1: 91,3 %), 96,9 % der Feed-Varianten.

**Hauptmotiv.** Steht das Motiv in `V3M`, baut es sich selbst in Metern auf (`place3`: Tiefe aus der Breite, damit es
einen festen Teil des Bildes füllt, Augenhöhe so, dass der Fuß an der vom Ausschnitt verlangten Stelle steht). Ein
Eintrag nennt `dims` (Breite, Höhe, Tiefe), `frac` (Bildanteil), `tf` (Fußlage je Ausschnitt), optional `fit`, `zMin`,
`zMax`, `eye` (Mindest-Augenhöhe, Innenräume), `center`, `own` (bringt eigenen Boden mit), `fam` (erzwingt eine
Kulissenfamilie: `stadt`, `wasser`, `land`, `innen`), `room`, `pre` (vor der Kulisse: Flächen freihalten) und `build` (liefert
Zeichenaufträge in der Tiefe, Boden-, Himmels- und Vordergrundebenen, Personenzahl und eine `keep`-Zone, in der die
Kulisse keine Menschen aufstellt). Über `pre` setzt ein Motiv `pl.band` (Tiefenband ohne Kulissenobjekte, z. B.
Vorfeld, Fahrbahnen), `pl.noPath` (kein Feldweg, kein Weidezaun), `pl.noFlags`, `pl.noPlaza` (keine Platzmöblierung) oder
`pl.dry` (keine grünen Bäume). Alle übrigen Motive bleiben die alten 2D-Motive (`legacyMotif()` in `scene.js`, ×4
skaliert, Tiefe aus der Größentabelle `HM`). Anteil der Bilder mit 3D-Hauptmotiv: 57,6 % der Prüfkorpora (Bauten
25,8 %, Innenräume 21,1 %, Anlagen 8,0 %, Wetter 2,7 %), 41,3 % der simulierten Meldungen, 65,3 % der Feed-Varianten.

**Physikregeln** (in Code und Prüfung): Bodenkontakt aller Dinge mit Kontaktschatten (jedes Objekt meldet seinen
Fußpunkt, `checkFeet` vergleicht mit der Oberfläche: Boden, Kai, Wasser, Innenraumboden); echte Größen (Mensch rund
1,75 m, Einkaufswagen rund 1 m, Tür rund 2,1 m, Auto rund 1,5 m; jedes Motiv meldet seine Maße mit `c.dim`, die
Größenprüfung `c.checkSizes` misst sie am Median der Menschen im Bild gegen die Tabelle `REAL` in `kit.js`); ein
Horizont, ein Fluchtpunkt; eine Lichtquelle, alle Schlagschatten aus derselben Richtung (bei bedecktem Himmel nur
Kontaktschatten); Spiegelungen nur auf Wasser und nassem Boden, senkrecht unter dem Objekt; eine Windrichtung für Regen,
Rauch, Fahnen und Windräder; Nebel liegt unten und staffelt die Tiefe in Schleiern; Wolken nie unter den Dächern; Kräne
mit Gegengewicht und senkrecht hängender Last, Rohrbrücken auf Stützen, Leitungen mit Durchhang; Lampen hängen an
Seilen, Transparente werden von zwei Menschen getragen, Fusionsringe gibt es nicht mehr (die Firmen sind mit einer
Brücke verbunden); Leinwände und Tafeln verdecken keine Fenster; Schiffe und Boote liegen nur auf Wasser (jedes meldet
seinen Grundriss mit `c.ship`, die Kulisse bzw. das Motiv sagt mit `c.water(X, Z)`, wo Wasser ist; ein Motiv mit
Frachter hält über `pl.basin` das Hafenbecken frei von Piers und Ufern); im Schnee sind Laubbäume kahl mit Schnee oben
auf den flachen Ästen, Nadelbäume (Wald-, Berg-, Hügel- und Moorland) tragen Schnee auf den Etagen, Lichtseite hell,
Schattenseite bläulich.

**Innenräume.** Die Kamera steht im Raum (Bildanteil `frac` 1,68, damit die Rückwand in 6 bis 9 m liegt, unabhängig von
der Brennweite) auf Augenhöhe einer stehenden Person (bei Aufsicht von der Galerie, 2,7 m). Leinwände haben echte Größen
(4 bis 7 m Breite) und bleiben unter der niedrigsten Decke; die vorderste Sitzreihe darf unten angeschnitten sein.

**Kein Bezug auf Echtes:** Firmenzeichen sind erfundene Formen (`brandOn`, `mark`), Schriften im Bild nur Gattungswörter
(MARKT, JOBBÖRSE, ZENTRALBANK, GESCHLOSSEN, WIBO-10) und Sprüche aus der eigenen Liste, nie Text aus Überschriften.

**Rasterzwischenspeicher.** Das SVG wird im Browser einmal gezeichnet, per Canvas gerastert (WebP, sonst JPEG, Qualität
0,86) und als Blob-URL in `<img class="ill-img">` gezeigt. Damit stehen keine Kennungen mehr im DOM (keine
Kollisionen), und beim Scrollen wird nur ein Bild verschoben. Aufträge laufen in Leerlaufzeit, pausieren während des
Scrollens (140 ms nach dem letzten Scroll-Ereignis) und Großbilder werden vorgezogen. LRU mit 28 MB bzw. 320 Einträgen,
verdrängte Blob-URLs werden freigegeben. Rastergröße nach angezeigter Breite (160-px-Schritte, Pixeldichte höchstens 2,
Liste bis 960 px, Großbild ab 480 CSS-Pixeln bis 1920 px). Zahlen stehen in `window.__wiboArt` (Aufträge, Treffer,
Zeichen-, Raster- und Kodierzeit). Die CSP erlaubt dafür `img-src blob:`.

**Wetter-Animation.** `renderV3(plan, { fx })` füllt dieselben Merkdaten wie der alte Renderer (Sonne, Wasser,
Pfützen, Rauch, Fenster, Warnlichter) und zusätzlich `rainDeg`/`snowDeg`, damit der animierte Regen genauso schräg fällt
wie der gezeichnete. Bei Gewitter zeichnet Stufe 3 immer einen Blitz hinter den Bauten und setzt den Merkpunkt `bolt`;
die Animation flackert dann nur den Lichtschein und zeichnet keinen zweiten Blitz. Innenräume melden `room: true`
(kein Wetter über dem Raum).

**Budgets.** Das SVG der Stufe 3 geht nicht über das Netz und steht nicht im DOM; es lebt nur, bis es gerastert ist.
Deshalb gelten größere Grenzen als für das Inline-SVG des alten Renderers (Liste < 36 KB, Mittel < 24 KB, groß < 64 KB,
die für den alten Renderer unverändert bleiben): Listenbild < 170 KB (Mittel < 80 KB, gzip < 52 KB), Großbild < 250 KB
(Mittel < 110 KB, gzip < 68 KB), Zeichenzeit im Median < 25 ms. Phase 2 hält die Budgets ohne Anpassung; gemessen über
die 325 Stufe-3-Bilder der Prüfkorpora: Liste Mittel 52 KB (höchstens 155 KB, gzip 13 KB), Großbild Mittel 83 KB
(höchstens 234 KB, gzip 23 KB), Median 1,9 bzw. 2,7 ms in Node. Dafür zeichnet das Listenbild Bäume immer in der
einfacheren Stufe, und Häuserzeilen, Bäume und Laternen ganz hinter einem hohen 3D-Motiv entfallen. Teurer im Browser ist das Kodieren des Rasterbilds (Median rund 50 ms auf dem Handy), das deshalb im
Leerlauf läuft. Im Rasterspeicher kostet ein Listenbild rund 15–40 KB. Handy-Messung (iPhone-13-Profil, CPU auf ein
Viertel gedrosselt, Meldungsliste in 40-px-Schritten gescrollt): Bildrate im Median 16,7 ms je Frame, 95 % unter
33 ms, kein Frame über 50 ms; Zeichnen 6–32 ms, Kodieren 25–50 ms je Bild, beides in Leerlaufzeit. Im Lesemodus bleibt
das Titelbild auch auf dem Handy in der großen Detailstufe (`data-v3-big`).

**Prüfungen.** `server/src/grafikv3.test.js`: Bodenkontakt über alle 21 Kulissen × 9 Tageszeiten (mit Regen, Gewitter,
Schnee, Nebel) × 3 Seeds × beide Detailstufen (0 Verstöße bei rund 30 000 Fußpunkten), Selbsttest (ein schwebendes und
ein versunkenes Ding werden erkannt, Spiegelbilder zählen nicht), Weiche, Bodenkontakt aller 3D-Motive (jedes Motiv
in `V3M` × 3 Tageszeiten × wechselnde Ausschnitte × beide Detailstufen, 0 Verstöße, gültiges SVG ohne doppelte
Kennungen und ohne Platzhalter „§“), Schiffsprüfung (alle Kulissen und alle 3D-Motive × alle Ausschnitte, jeder
Schiffsgrundriss ganz auf Wasser, mit Selbsttest), Größenprüfung (nichts ist relativ zu den Menschen übergroß, mit Selbsttest: ein
1,7 m hoher Einkaufswagen, eine 4 m hohe Tür, ein 0,9 m hohes Auto und ein 1 m hoher Wagen neben 3,5 m großen Menschen
werden gemeldet), Determinismus, gültiges SVG, eindeutige Kennungen mit Präfix ohne Verweise ins Leere, Budgets,
Merkdaten (Regenwinkel zum Wind, genau ein Blitz-Merkpunkt).
`scripts/smoke.mjs` akzeptiert neben Inline-SVG das fertig dekodierte Rasterbild (16 : 9, mindestens 160 px breit).
`scripts/artsheet.mjs <Ordner> [Anzahl] [--zwischen <public/js eines früheren Stands>]` legt Vergleichsbögen echter
Meldungen an (Großbild 1280 × 720, Listenbild 400 × 225), mit `--zwischen` dreispaltig: alter Renderer, früherer
Stand, jetzt. Pflichtmotive (Einkaufswagen, Protest, Fusion, Containerkran, Gewitter, Innenräume) kommen immer vor.

**Runde 2 (Grafik):** Alle bisher flachen 2D-Motive sind echte 3D-Szenen (orte.js, fabrik.js, sport.js), die Motive
des ganz alten Renderers (Reede, Schneesturm, Weinlese, Brücke, Leuchtturm) laufen in Stufe 3 (kueste.js, saison.js).
Als echte Szenen bereits früher neu (werke.js, szenen.js): Ölfeld, Gaslager, Zoll, Logistiklager, Rechencontainer
(Kryptowährung), Stromtrasse, Mobilfunkmast, Bodenstation (Antennen), Wochenmarkt, Börsengang (Glocke), Bankfiliale
mit Geldautomat (Münzen).

**Offen:** Die Reede in Nacht und Nahaufnahme liegt nahe am Großbild-Budget; der Mittelwert der Großbilder hat nach
„Menschen glaubwürdiger“ nur noch etwa 0,4 KB Luft (Festhalle mit Publikum ist das schwerste Innenraum-Motiv). (Seit
„Licht wie im Foto“ behoben: Fertigungshalle nachts zu dunkel, Inschriften von Staatskanzlei und Landgericht nachts
schwach lesbar, Preismast der Tankstelle bei enger Bildwahl abgeschnitten; seit „Menschen glaubwürdiger“: flache
Porträts auf Leinwänden und im Fernsehen, Medaillen und Festhalle ohne eigene Szene.)

### Menschen glaubwürdiger (koerper.js, kopf.js, pfad.js, ehrung.js)

- **Proportionen:** Kopf (Schädel) 13,3 % der Körpergröße, also etwa 7,5 Kopfhöhen; Scheitel genau auf Körperhöhe.
  Hände etwa 1/10 der Körpergröße mit Daumen (ab 240 px), Schuhe mit Kappe, Sohle und Glanz (ab 300 px). Test
  `grafikqual` „Proportionen“.
- **Haltung:** Stehende ohne vorgegebene Haltung bekommen aus dem Figurenschlüssel (`restPose(figKey(…).var)`)
  hängende Hände, beide oder eine Hand in der Hosentasche, vorn gefaltete Hände oder eine Hand an der Hüfte; dazu
  Standbein (Kontrapost: Hüfte und Schulter gegeneinander geneigt) und leichte Kopfneigung. Verschränkte Arme stecken
  die Hände unter den Oberarm (`hold: 'tuck'`); von hinten hängen die Oberarme seitlich am Rücken, die Ellbogen in
  Taillenhöhe etwas abgespreizt, die Unterarme gehen verkürzt nach vorn. Allgemein gilt von hinten: Hände vor dem Körper
  (Ebene `back`) sind verdeckt (`POSE` setzt `tuck`), keine Hand schaut seitlich hervor; gefaltete Hände enden unter der
  Jacke. Gruppen im Vordergrund (`foreGroup`, Stimmung „reden“) wenden sich
  einander zu. Test „Haltungen“.
- **Kleidung:** Falten am Schritt, am Knie, über dem Schuh, in der Armbeuge und am Rumpf (ab 200 px, feinere ab
  280 px) als kurze relative Bögen; Stofflicht auf der Lichtseite. Umriss der Arme außen über `paint-order="stroke"`.
- **Köpfe (kopf.js):** Ein Kopf ist eine Gruppe mit Hautfarbe (`fill`) und Haarfarbe (`color`) und Verweisen auf
  farblose Vorlagen in den defs: Haar hinten, Gesicht, Bart, Haar. Gleiche Teile (Ansicht, Drehstufe, Detailstufe)
  teilen sich die Vorlage über alle Figuren des Bildes; Licht von links spiegelt den Kopf. Detailstufen nach Radius:
  unter 3,5 px kein Gesicht, bis 6 px Augen, Brauen und Mund, ab 6 px schattiert (Augenhöhlen, Nasenrücken mit
  Schattenseite, Lippen, Kinnschatten), ab 16 px zusätzlich Augenweiß mit Iris und Glanz, Wangen, Nasenflügel.
  Haar mit Volumen (Verlauf) und Strähnenlicht, ab 9 px zwei dunkle Strähnenlinien. Gesichter bleiben neutral und
  erfunden; Hauttöne, Alter (graues Haar, Falten) und Frisuren wie bisher gemischt.
- **Porträts:** Leinwand der Führungswechsel-Szene (`moebel.js`, Inhalt `portrait`) und Nachrichtensprecherin im
  Fernseher (`handel.js`, `tv`) sind Brustbilder `bust3` im selben Kopfstil (Sakko, Hemd, Krawatte aus dem Schlüssel)
  vor Studiohintergrund. Im Fernsehbild sitzt die Sprecherin wie in der Sendung: links, Augen auf etwa einem Drittel der
  Höhe, Kopf gut ein Drittel hoch, Schultern unter der Bauchbinde (vorher Kopf ein Viertel, zu tief).
- **Bewegungsunschärfe:** Gehende Figuren melden Schwungfuß und Hand (`c.moves`: x, y, Radius, Weg), nur wenn
  `renderV3` mit `foto` läuft (`info.moves`, höchstens 48). `foto.js` verwischt die 24 größten Stellen auf der
  Leinwand (vier versetzte Kopien, weiche runde Maske). Das SVG selbst und der E-Ink-Weg bleiben scharf.
- **Kürzere Pfade (pfad.js):** `relPath` schreibt jeden Befehl absolut oder relativ, je nachdem was kürzer ist, auf
  dem Raster 0,1; relative Eingaben werden vom genauen Punkt aus gelesen, Rundungen summieren sich nicht. Angewendet
  auf Körper und Kopf-Vorlagen. `kit.svg()` kürzt zusätzlich Deckkraft (`.5` statt `0.5`), `offset="0"` und
  Leerzeichen vor Minuszeichen in Pfaden. Test „relPath“.
- **Siegerehrung (ehrung.js):** `sport:medaillen` – drei Sportlerinnen mit Medaillen vor einer Pressewand mit
  erfundenen Sponsoren (Nordkamm, Veltra, Holm Getränke, Seefeld, Kanten Energie, Osthafen Bank, Wibo Mobil,
  Lindqvist), Blitzlicht auf der Wand. `sport:festhalle` – Bühne (0,8 m) mit Banner in Vereinsfarben, Mannschaft mit
  Pokal (Kapitänin in der Mitte), Wimpelkette, Aufsteller, Bühnenlicht, Konfetti, eine Reihe Publikum von hinten
  (vereinfachte Figuren, damit das Bild im Budget bleibt). Neue Motive stehen in `V3M` ganz hinten, damit die
  Reihenfolge älterer Motive (Testpläne nach Index) gleich bleibt. Test „Siegerehrung“ (Füße auf Boden bzw. Bühne).

### Foto-Nachbearbeitung (art/v3/foto.js)

Ziel ist der Eindruck eines Pressefotos, ohne das Zeichensystem zu wechseln: Das fertige Stufe-3-SVG wird beim Rastern
(raster.js) einmal in ein Canvas gezeichnet und dort wie ein Foto entwickelt. Das Ergebnis (WebP, sonst JPEG) liegt
als Blob-URL im Zwischenspeicher von raster.js je Meldungsschlüssel und Detailstufe; gerechnet wird also einmal je Bild.
Großbild höchstens 1280 × 720 (breitere Bestellungen werden darauf begrenzt), Listenbild höchstens 640 × 360.

Schritte (alles Zeichenoperationen des Canvas; nur der Lichterauszug liest ein Achtel-Bild aus):
1. **Tiefenunschärfe** (nur Großbild): `renderV3(p, { foto: {} })` liefert zusätzlich `foto.near`, den Umriss von
   allem bis kurz hinter das Hauptmotiv (`cut = Zf + max(Tiefe, 6 m) + Zf / 2`; Bodenebene, Himmel, ferne Kulisse
   und Nebelschleier gehören nicht dazu) als SVG mit weißen Flächen ohne Verläufe und Filter, dazu Schärfeebene `Zf`
   (Tiefe des Hauptmotivs), Horizont, Brennweite und Augenhöhe. Das Nahe bleibt scharf; der Rest wird weichgezeichnet,
   je Bildzeile gewichtet nach dem Zerstreuungskreis des Bodens in dieser Tiefe (~ |1 − Zf / Z|, über dem Horizont
   voll, vor der Schärfeebene gedämpft). Der weiche Hintergrund entsteht ohne das Nahe (Löcher mit der Umgebung
   gefüllt), damit kein Farbsaum um Menschen und Motiv entsteht; der Umriss ist um ein Pixel erweitert.
2. **Randunschärfe** des Objektivs zu den Ecken hin (in derselben weichen Ebene).
3. **Glanz** um helle Lichter (Fenster, Lampen, Scheinwerfer) nachts, in der Dämmerung und bei Regen/Gewitter:
   Lichterauszug in Achtelgröße, zwei Weiten, „Aufhellen“.
4. **Tonwerte**: Kontrast in den Mitten („weiches Licht“ des Bildes über sich selbst), angehobenes Schwarz, weichere
   Lichter (Weißpunkt) und Vignette in einem Verlauf.
5. **Filmkorn**: Kachel 192 × 192 aus dem Meldungsschlüssel (`grainTile`, deterministisch), überlagert, versetzt.

Vignette und Korn des SVG entfallen mit der Nachbearbeitung (`postLayer`, `c.foto`); das spart beim Rastern des
Großbilds den teuren Rauschfilter. Ohne `o.foto` ist das SVG Byte für Byte wie vorher.

**Stellschrauben** (`FOTO` in foto.js): `dofK` (Unschärfe in Pixeln bei 1280 Breite = dofK / Zf, Vorgabe 46),
`dofMax` (6 px), `dofMin` (0,9 px; darunter keine Tiefenunschärfe, z. B. weite Totale), `dofNear` (Vordergrund 0,45),
`contrast` (0,3), `lift` (Schwarz 0,022), `white` (Weiß 248), `desat` (Sättigung zurück, 0 = aus; kostet einen
Durchgang), `vig` (0,22, nachts × 1,3), `grain` (0,045, nachts × 1,25, Liste × 0,6), `edge` (Randunschärfe 0,6),
`bloomNight` (0,8), `bloomDusk` (0,4), `bloomThr` (0,62), `bigMax`/`listMax`, `budgetMs` (650). Innenräume bekommen
80 %, Nebel 60 % der Tiefenunschärfe.

**Fallback:** ohne Canvas/OffscreenCanvas, nach drei Fehlern (`fotoStats.fail`), wenn ein Bild zweimal hintereinander
länger als `budgetMs` (oder einmal länger als das Dreifache) braucht, oder mit `localStorage.wiboFoto = '0'` zeigt das
Spiel das einfach gerasterte SVG wie bisher (`fotoStats.off` nennt den Grund). Der E-Ink-Infomonitor rastert auf dem
Server mit resvg und ruft `renderV3` ohne `foto` auf: unverändert. Wetteranimation und Overlays liegen weiter über dem
`<img>` (Merkdaten aus `drawV3`).

**Messung** (Playwright, Chromium ohne GPU, CPU 4× gedrosselt, 10 Prüfszenen): Nachbearbeitung im Großbild auf dem Handy
(800 × 450, so groß bestellt ein Telefon mit Pixeldichte 2 das Lesemodus-Bild) im Median etwa 140 ms (Umriss-SVG etwa
50 ms, Canvas etwa 90 ms), Listenbild etwa 10 ms; Großbild 1280 × 720 etwa 270 ms. Weil das SVG-Korn entfällt, ist der
ganze Weg (Zeichnen, Rastern, Nachbearbeiten, Kodieren) kaum langsamer als vorher. Mit Grafikkarte (echtes Handy) sind
die Canvas-Schritte deutlich billiger. Werte stehen im Browser unter `window.__wiboArt.foto`.

**Grenzen:** Regen- und Schneestriche im weichen Hintergrund werden mit weichgezeichnet (die Wetteranimation darüber
bleibt scharf); Dinge vor der Schärfeebene bleiben scharf (kein Vordergrund-Bokeh), damit Gesichter lesbar bleiben;
das Ergebnis liegt nur im Speicher der Sitzung (nach dem Neuladen wird neu gerechnet).

### Licht wie im Foto (core.js)

Dritter Schritt Richtung Pressefoto (nach der Foto-Nachbearbeitung): Licht und Schatten verhalten sich wie im Foto,
ohne teure Filter. Alles hängt am Zeichenkontext, den `enrich` je Tageszeit setzt:

| Kennzahl | Bedeutung | Tag | Dämmerung | Nacht | bedeckt, Regen, Schnee, Nebel |
|---|---|---|---|---|---|
| `c.aoK` | Stärke der Umgebungsverdeckung | 0,9 | 0,9 | 0,8 | 1,15 |
| `c.skyK` | Himmelslicht oben auf senkrechten Flächen | 0,1 | 0,1 | 0 | 0,16 |
| `c.rimK` | Gegenlicht- bzw. Lichtkante (0,22 + 0,85 × Anteil der Sonne hinter der Szene) | ≈ 0,3 | ≈ 1 | 0,3 (Laternen) | 0 |
| `c.rimCol` | Farbe der Kante | Sonnenfarbe aufgehellt | warm | `#ffd9a0` | – |

- **Halbschatten.** Lange Schlagschatten (`castBox`) laufen vom Fuß (deckend) zur Spitze (42 %) aus; der Verlauf
  folgt der Schattenrichtung im Bild in 8 Stufen (gemeinsame Verläufe). Kronenschatten der Bäume haben einen weichen
  Rand. Die Schattenebene wird im Großbild mit einem Weichzeichner (2,6) gerastert, das Listenbild ohne Filter. Ein
  zweiter, gemischter Weichzeichner (feComposite) war teurer und bringt resvg (E-Ink) zum Absturz; ein Test verbietet ihn.
- **Umgebungsverdeckung.** `contact()` ist ein radialer Verlauf mit dunklem Kern und weitem Hof (vier Stufen,
  Deckkraft in Schritten von 0,04); `aoFoot()` legt einen nach vorn auslaufenden Streifen vor den Fuß von Gebäuden und
  hohen Quadern (Schattenebene); `faceLight()` dunkelt senkrechte Flächen, die auf dem Boden stehen, im untersten
  Meter ab (niedrige Stufen und Sockel nur schwach). Innenräume hatten Kantenschatten in allen Ecken schon vorher.
- **Himmelslicht von oben.** `faceLight()` hellt große senkrechte Flächen (Großbild ab 56 px, Liste ab 90 px hoch) oben
  mit dem Himmelston auf. Aufgerufen von `solid()` (bau3.js, abschaltbar mit `light: false`) und `building()`.
- **Gegenlicht-Kanten.** Gebäude: helle Oberkante und Kante zur Sonnenseite (nur Großbild, Flächen ab 110 px).
  Figuren (`koerper.js`): Bogen um Kopf und Schulter auf der Lichtseite (Kopfradius ab 4 px, Liste ab 6 px), die
  vorhandene Rumpfkante richtet sich nach `rimK`.
- **Himmel.** Dunst am Horizont steckt im Himmelsverlauf selbst (drei zusätzliche Stufen, heller und weniger
  gesättigt, nachts Streulicht der Stadt). Steht die Sonne im Bild: weiter Hof, flaches warmes Band am Horizont unter
  ihr, Glanz und Scheibe mit hellem Kern. Mond mit weitem Hof und angedeuteten Flecken.
- **Wolken mit Volumen** (`cloud3`): Schattenkörper, darüber kleinere, zur Licht- und Oberseite versetzte Ballen,
  helle Kuppen (in der Dämmerung warm), flache dunklere Unterseite; Großbild weich gezeichnet. Die geschlossene
  Wolkendecke hat dreistufige Bänder (helle Oberkante, dunklere Unterseite).
- **Innenräume im Kunstlicht.** Nachts, in der Dämmerung und bei Gewitter rechnet `innen.js` mit dem Licht der
  Deckenleuchten (Grundhelligkeit 0,7, warmes Licht von oben, warmgraue Schatten); die Aussicht im Fenster behält das
  Licht der Tageszeit. Gegenlicht innen höchstens 0,34.
- **Inschriften** am Säulenportal (Zentralbank, Staatskanzlei, Landgericht): nachts, in der Dämmerung und bei
  Gewitter strahlt ein Scheinwerfer das Gebälk an, die Buchstaben sind hell (Bronze) mit dunklem Schatten.
- **Preismast** der Tankstelle: wird bei enger Bildwahl kürzer (erst der Stiel, unter 6,2 m auch die Preistafel,
  mindestens 3,6 m), statt nach hinten unter das Dach zu rücken.

**Kosten** (Messung mit Playwright, Chromium ohne Grafikkarte, CPU 4× gedrosselt, 44 Pläne aus allen Kulissen und
Tageszeiten, Großbild 800 × 450 und Liste 400 × 225, Zeichnen + Rastern + Nachbearbeiten, je 88 Läufe abwechselnd vorher/nachher): Großbild Median 494 → 451 ms
(p90 705 → 658), Liste Median 146 → 143 ms (p90 227 → 211) – also nicht langsamer; die Streuung der Messung liegt
bei etwa ±10 %. Größen über die Prüfkorpora: Liste im Mittel 77,6 KB (vorher 72,6), Großbild 109,5 KB (vorher 105,8),
beide unter den Budgets. Der E-Ink-Weg (resvg, Listenbild ohne Foto) ist unverändert nutzbar.

**Prüfungen:** `grafikv3.test.js` (Kontakt-, Schlag- und Wandfußschatten, Licht einer Fläche, Kennzahlen je
Tageszeit, Himmel mit Dunst, Sonne, Mond und Wolkenunterseite, E-Ink-Listenbild ohne gemischten Weichzeichner),
`grafikqual.test.js` (Innenräume nachts mindestens 75 % der Tageshelligkeit, gerastert mit resvg; Inschriften nachts
hell mit Schatten, tagsüber dunkel; Preismast in allen Ausschnitten ganz im Bild).

### Oberflächen und Materialien (material.js)

Vierter Schritt Richtung Pressefoto: Flächen sind nicht mehr einfarbig, sondern haben die Oberfläche ihres Materials.
Ein Material ist eine **Grundfarbe** (`MAT`, über `mat(c, name, { up })` nach Wetter) plus eine **Struktur** als
SVG-Muster. Die Struktur ist eine Kachel in Metern aus Schwarz und Weiß mit geringer Deckkraft; sie liegt über der
beleuchteten Grundfarbe und passt deshalb zu jeder Farbe, jedem Licht und jeder Tageszeit.

| Material | Kachel | Inhalt |
|---|---|---|
| `asphalt` | 6 × 6 m | Splitt (Punkte), ausgebesserte Flicken mit Kante, Risse |
| `beton` | 8 × 8 m | Körnung, kleine Ölflecken, Risse |
| `sichtbeton` | 5 × 2,5 m | Schalungsfugen, Ankerlöcher, Tafeln in leicht verschiedenen Tönen, Wasserfahnen |
| `ziegel` | 1,5 × 0,48 m | Läuferverband, drei Brenntöne, helle Fugen |
| `putz` | 7 × 7 m | leichte Fleckigkeit (weiche Kapseln), Sand |
| `pflaster` | 5 × 5 m | Körnung, Kaugummiflecken |
| `gras` | 1,6 × 0,6 m | Halme (stehen, werden in der Tiefe nicht verkürzt) |
| `wasser` | 7,2 × 2,4 m | unregelmäßige Wellen, hell (Himmel) und dunkel |
| `holz`, `stein`, `schnee` | – | Maserung (Parkett), Steinplatten, Verwehungen mit Trittspuren |

- **Eine Kachel je Szene.** Die Kachel entsteht einmal je Szene und Material aus dem Szenen-Seed
  (`c.r.fork('mat' + name)`, deterministisch). Größen sind Verweise darauf (`<pattern href="#…" patternTransform>`) in
  Stufen von 2^(1/4); das kostet wenige Byte je Stufe. Körner sind Striche der Länge 0,1 mit runden Enden (Punkte),
  Flecken kurze dicke Striche (Kapseln).
- **Boden** (`groundTex`): in Tiefenbändern (Verhältnis 1,6) mit der Verkürzung der Fluchtperspektive; weiter hinten,
  wo das kleinste Merkmal unter 0,9 px fällt, bleibt die Fläche glatt (wie im Foto). Flecken (`stains`) sind in der
  Welt verteilt (keine sichtbare Wiederholung), weiche radiale Verläufe. Straßen bekommen Reifenspuren und
  Ölstreifen je Fahrspur (`roadWear`).
- **Eigene Böden der Motive** (seit 0.189): Tankstelle (Beton mit Ölflecken an den Zapfinseln), Ladesäulen,
  Grenzübergang und Kontrollpunkt (Asphalt) in orte.js; Stadion, Siegerpodest und Vereinsplatz (Rasen mit
  abgetretenen Stellen), Zieleinlauf (Asphalt) in sport.js; Vorfeld (Beton, Gummiabrieb, Ölflecken) und Autobahn
  (Asphalt, Reifenspuren) in anlagen.js; Ölpumpe und Kryptomine (Schotter), Gastanklager und Logistikhof (Beton),
  Zollstation (Asphalt) in werke.js. Im Schnee bleibt es bei der glatten Fläche.
- **Wände** (`texOn`, `texBig`): nur Flächen, die im Bild groß genug sind (Liste ab 9000 px², Großbild ab 4000 px²);
  Ziegel und Sichtbeton an der Fassadenecke ausgerichtet. Speicher → Ziegel, Büro → Sichtbeton oder Putz, Halle →
  Beton, Altbau → Putz, Stadthäuser teils Ziegel.
- **Glas** (`glassFace`): Grundglas, Himmel oben hell mit schrägem Lichtstreif, bei Tag unten das Gegenüber als
  dunkle Silhouette mit Fensterreihen, Scheiben in leicht verschiedener Helligkeit (Neigung) und Rahmen als Raster an
  der Fassade ausgerichtet; nachts erleuchtete Felder (`curtainLights`).
- **Wasser**: Fresnel-Verlauf (zum Horizont heller) plus Wellenkachel (statt 170 Einzellinien); nachts schwächer.
- **Metall** (`metalStops`, `metalSphere`): Zylinder mit schmaler Glanzkante, Kugeln mit Horizontband, Bodenreflex
  und Glanzpunkt (Tanks, Silos, Kugeltanks).
- **Wetter und Tageszeit.** Nass: Boden dunkler, in den Reifenspuren helle Wasserfilme, unter Laternen, Fenstern und
  Scheinwerfern senkrechte Lichtbahnen (`wetSheen`, nicht auf Wasser und nicht innen). Schnee: waagerechte Flächen
  weiß mit Verwehungen, Fahrspuren als dunkler Matsch, Wände behalten ihr Material. Nachts ist die Struktur auf 55 %
  gedämpft, bei bedecktem Himmel auf 85 %.
- **Keine Rauschfilter.** Der frühere feTurbulence-Filter auf Fassaden (`btex`) ist entfernt; kein feComposite
  (resvg im E-Ink-Weg). Zum Ausgleich der Größe sind Regen ein Muster (Kachel 427 × 360 statt Einzelstriche),
  Schneeflocken und Sterne Punktpfade, Fensterlichter der fernen Stadt kurze Striche.

**Kosten** (Messung wie oben, 4× gedrosselt, je 88 Läufe abwechselnd vorher/nachher, zwei Durchgänge bei
Rechnerlast um 5,5–6): Großbild Median 419 → 477 ms und 445 → 421 ms (Mittel +4 %), Liste 143 → 158 ms und
136 → 140 ms (Mittel +7 %); die Streuung liegt bei ±10 %. Größen: Liste im Mittel 78,4 KB (vorher 77,4), Großbild
108,9 KB (vorher 109,5), alle Höchstwerte und gzip-Größen unter den Budgets.

**Prüfungen:** `grafikv3.test.js` – Bodenstruktur als eine Kachel je Szene mit Verweisen (deterministisch, keine
Filter, nachts gedämpft), Wetter (nass dunkler mit Lichtbahn, Schnee nur auf waagerechten Flächen), E-Ink-Auftrag
(`runJob`) mit Asphalt, Ziegel, Glas und Wasser bei Tag, Regen, Schnee und Nacht ohne Rauschfilter.

## Qualitätsstandard

Maßstab ist ein gutes Pressefoto, nachgezeichnet: der Betrachter erkennt in einer Sekunde, *was* und *wo*. Jedes
neue oder überarbeitete Motiv erfüllt die Punkte unten; der Grafiker prüft sie an Renderings (Liste 400 × 225 und
Großansicht 1280 × 720, Tag und Nacht, mindestens drei Seeds, Menschen in 2-facher Vergrößerung), nicht am Code.

**Proportionen und Perspektive.** Alles in Metern in der gemeinsamen Kamera (`c.p`), keine Pixelmaße; Menschen 1,6–1,9 m,
Türen 2,1 m, Autos 1,5 m, Lkw 4 m, Container 2,6 m hoch (Größenprüfung `REAL` in kit.js). Fluchten laufen zum Horizont,
fernere Dinge werden kleiner und blasser (`c.air`). Kein Ding schwebt, keins versinkt: jedes meldet seinen Fußpunkt
(`c.foot`), die Prüfung meldet Abweichungen über 1 px. Wer nicht auf dem Boden steht (Fahrer, Monteur auf dem Mast),
meldet keinen eigenen Fußpunkt, das Fahrzeug meldet ihn.

**Licht und Schatten.** Eine Lichtquelle je Bild (`c.side`); Flächen über `c.shade`, Schlag- und Kontaktschatten über
`shadowBox`/`c.shadowOn` in die gemeinsame Richtung. Nachts werden alle Farben (auch Verläufe!) über `c.shade`
abgedunkelt; leuchten dürfen nur echte Lichtquellen (Fenster, Laternen, Bildschirme, Scheinwerfer, Warnleuchten).

**Materialien.** Erkennbar durch Form und Detail, nicht durch Beschriftung: Beton mit Fugen, Trapezblech mit Rippen,
Stahl mit Gurten und Streben, Glas mit Himmelsspiegelung, Holz mit Maserung. Rundungen (Tanks, Kugeln, Säulen) mit
Lichtverlauf zur Lichtseite.

**Menschen.** Nur das Gelenk-Skelett (`koerper.js` über `figur.standing`/`seatedBack`); keine Strichfiguren. Vollständige
Körper: Kopf, Rumpf, zwei Arme, zwei Beine, Füße auf dem Boden. Kleidung passt zur Szene (Warnweste und Helm auf
Baustelle und Werk, Uniform am Zoll, Anzug an der Börse, Kittel im Labor). Jede Person tut etwas, das zur Szene gehört
(prüfen, zeigen, telefonieren, tragen, jubeln), und ist dem Geschehen zugewandt; Gruppen reden miteinander. Figuren
sind nie halb durchsichtig: keine Deckkraft, kein Filter, keine Maske über einer Figur, auch nicht über eine
Animationsebene (Test `grafikqual`). Niemand steht so hinter einem Sockel, einer Wand oder einem Fahrzeug, dass der
Körper in der Hüfte abgeschnitten wirkt: lieber daneben stellen (Regel `keep`/`behind`, Prüfmodus `mark`).

**Belebtheit.** Mindestens drei Menschen in Außenszenen, in Arbeitsszenen Fahrzeuge und Werkzeug in Benutzung.
Bewegung entsteht durch Haltung (Schritt, Geste, Blick), nicht durch eingeblendete Kopien.

**Bildaufbau.** Vordergrund (Menschen am Bildrand, ganz im Bild), Mittelgrund (Hauptmotiv, groß und ganz sichtbar),
Hintergrund (passende Umgebung: Felder, Hafen, Altbauten). Das Hauptmotiv ist ohne Text erkennbar.

**Farbpalette.** Gedeckte, natürliche Töne; Signalfarben nur, wo sie in echt sind (Warnweste, Leitkegel, Schranke,
Kursband). Kein Neon ohne Lichtquelle.

**Verboten.** Schwebende Symbole und Karten (Pfeile, Prozentzeichen, Münzen, Funkwellen im Himmel), Riesenobjekte
ohne Maßstab, reale Firmen, Personen, Marken und Logos (nur fiktive Namen wie „Sparbank Wiborg“), echte Schlagzeilen
im Bild. Firmenlogos nur aus dem Bildzeichen (`p.cue`).

**Tag, Nacht, Wetter.** Jede Szene funktioniert bei Tag, Dämmerung, Nacht, Regen, Schnee und Nebel: nachts Fenster und
Lampen an, bei Regen Schirme, bei Schnee weiße Dächer (`solid(..., { snow: true })`).

### Prüfliste je Motiv

1. Motiv in einer Sekunde erkennbar (Liste 400 px), ohne Text?
2. Alles auf dem Boden, Größen stimmen im Vergleich zu Menschen?
3. Menschen vollständig, nicht durchsichtig, nicht abgeschnitten, mit passender Kleidung und Handlung?
4. Vorder-, Mittel- und Hintergrund vorhanden, nichts leer und nichts überladen?
5. Licht und Schatten aus einer Richtung, nachts nichts unbeleuchtet hell?
6. Keine schwebenden Symbole, keine echten Marken, keine echten Schlagzeilen?
7. Drei Seeds × Tag/Nacht × Liste/groß angesehen, 2-fach vergrößert auf Gesichter und Hände geschaut?
8. Tests: `grafikqual`, `grafikv3` (Fußpunkte, Größen, Budgets), `grafik`, `newsmatch`.

### Ursachen der „durchsichtigen Körper“ (0.167.0) und ihre Abhilfe

- Zwei `@keyframes wfx-walk` in style.css: die zweite Fassung (Ein- und Ausblenden) überschrieb den Schritt der Passanten
  im Bild; jetzt `wfx-stroll`, doppelte Namen prüft `grafikqual`.
- Die Animationsebene legte in Handelssaal und Labor eine gehende Figurenkopie über das Rasterbild, die ein- und
  ausgeblendet wurde und durch Tische lief; entfernt (`leben.js` ohne `of('walk')`).
- Kamerablitz und Gewitterblitz teilten sich `.wfx-fl`/`wfx-flash`; getrennt (`wfx-bl`).
- Passanten der Kulisse (`human()` in core.js) waren alte Strichfiguren; jetzt Skelettfiguren mit Schirm bei Regen.
- Menschen hinter dem Sockel der Börsenskulptur wurden in Hüfthöhe abgeschnitten; Platzierungsregeln und Test.
- Unscharfes Eckenlaub (`overhang`) wirkte wie ein Fleck vor Figuren; entfernt.
- Prüfmodus: `renderV3(p, { mark: [] })` umhüllt jede Figur mit `<g data-fig>` und meldet Figuren und Verdecker.

## Kurscharts und Depot

Kurschart im Handel (`candlechart.js`, Canvas): Linie, Fläche (Verlauf unter der Kurve bis in die Volumenzone) oder
Kerzen mit Volumenbalken, Zoom/Verschieben (`chartzoom.js`), Raster auf runden Werten mit Teilstrichen an Preis- und
Zeitachse. Das Fadenkreuz zeigt einen Tooltip mit Zeit, Kurs, Veränderung zum Vorbalken und seit Beginn des
Zeitraums (`opt.baseLabel`), am Handy per Tippen bzw. langem Drücken und Ziehen. Beim Wechsel des Zeitraums blendet das
alte Bild aus, die neue Kurve zeichnet sich von links ein (`FADE_MS`; bei „weniger Bewegung“ ohne Übergang).

Ereignismarker (`chartevents.js`, reine Funktionen): Quartalszahlen und Ex-Tag aus den Quartalen der Firma, Splits,
Dividendenänderungen und Firmenereignisse aus der Chronik, direkte Meldungen zur Firma und eigene Käufe/Verkäufe werden
den Balken zugeordnet (`chartEvents`) und in einer Leiste über der Zeitachse als Knöpfe (32 px, `aria-label`)
gezeichnet; nahe Marken bündelt `clusterMarks`. Antippen öffnet einen kurzen Hinweis (`.cc-evpop`, Escape schließt).
Das Firmenporträt nutzt dieselben Ereignisse im SVG-Kursverlauf (`portraitcore.js lineSvg` mit `events`, `cross`),
die Battle-Live-Kurve (`charts.js LineChart`) hat Verlaufsfläche und Fadenkreuz mit Abstand der Reihen.

Depot (`viz/depothead.js`, `viz/depotviz.js`, `viz/perf.js`): Verlauf gegen den WIBO-10 mit Zeiträumen (1W, 1M,
Saison) und Fläche, Ring nach Branche (Standard) oder Anlageklasse, Kacheln „Gewinner und Verlierer heute“, zählender
Depotwert und je Position eine Mini-Kurve der letzten zehn Tagesschlüsse (Aktion `sparks`, `src/sparks.js`).

## Politik und Battles

| Datei | Inhalt |
| --- | --- |
| `art/partylogo.js` | Bildmarken der fünf fiktiven Parteien (WVP Brücke im Kreis, SUW verschlungene Ringe, GA Keimling, BB Giebelhaus im Sechseck, LMP steigende Winkel in der Raute) und erzeugte Marken für Spielerparteien (Grundform und Zierlinie aus dem Kürzel); `partyLogo(p, { size })` über ein Sprite, `partyLogoSvg` ohne DOM |
| `viz/hemicycle.js` | Halbrund mit einer kleinen Figur je Sitz (Hautton aus `people.js`, Schultern in Fraktions- bzw. Stimmfarbe), Bogen je Fraktion; beim Öffnen nehmen die Figuren der Reihe nach Platz |
| `viz/election.js` | Wahlabend: Säulen der Hochrechnung bzw. des Endergebnisses (bauen sich beim ersten Sichtbarwerden auf), Strich für die Vorwahl, Gewinne und Verluste in Prozentpunkten, Koalitionsrechner (Parteien antippen, Mehrheitslinie, Vorschläge für knappste Mehrheiten). Server: `government.prevResult` |
| `art/duel.js` | Duell in der Arena: Ränge mit Anhängern in den Farben beider Spieler (die führende Seite jubelt), Scheinwerfer, Bühne, Anzeigetafel mit dem Stand, Köpfe im Vordergrund |
| `art/podium.js` | Siegerehrung: Podest 2 – 1 – 3, Medaillen, die Turnierleitung reicht den Pokal (`trophy.js`); `podiumPlaces(t)` bestimmt die Plätze (3. = bessere Rendite der Halbfinal-Verlierer) |

Ergebnis-Bildschirm nach einem Battle (`battles.js`): Urteil mit Pokal, Rendite-Vergleich ab der Nulllinie, Vorsprung,
Elo-Änderung (`aElo`/`bElo` im Battle), XP, Modus, Dauer und eine kleine Kurve (`spark`, höchstens 40 Punkte, nur beim
jüngsten Battle im Verlauf). Bei „Animationen reduzieren“ stehen Säulen, Figuren, Fans und Pokal still.

## Logos, Spielerfiguren, Abzeichen und Pokale

- **Firmenlogos** (`public/js/logos.js`): Die Zuordnung Firma → Bildmarke und Farbe bleibt unverändert (`markSvg`, Pool in
  `logopool.js`). Neu ist nur die Platte: je Branche eine Stilfamilie (`logoFamily`: glas, metall, emaille, kraft) mit
  eigenem Verlauf, Glanz, Kontur und Eckenradius (`FAMILY_RX`). Bis 18 px zeichnet `logo()` eine flache Kleinfassung
  (Sprite-Symbol mit Endung `-s`, größere Bildmarke, kräftigere Kontur, ohne Filter). `logoBig()` liefert ein
  eigenständiges großes Logo, das Firmenporträt nutzt es in der Großansicht über dem Kopfbild des Firmensitzes
  (`art/hq.js`, über `hqFigHtml` aus `karte.js`).
- **Spielerfigur** (`public/js/art/look.js`, Zeichnung in `art/people.js`): Katalog `LOOK_SLOTS` mit Bausteinen (Haut,
  Gesicht, Frisur, Kleidung, Zubehör, Hintergrund, Profilbanner). Teile mit `need` sind ab einer Stufe (`{lv}`) oder mit
  einem Erfolg (`{ach: [...]}`) frei. Gespeichert wird nur ein Objekt aus Kennungen (`p.look`); der Server
  (`src/look.js`, Aktionen `lookView` und `setLook`) prüft gegen den Katalog und die Freischaltungen und ersetzt beim
  Lesen Teile, deren Bedingung nicht mehr erfüllt ist. Auf der Leitung reist die Figur als kurzer Code (`lookCode`).
  Ohne Figur bleibt alles wie bisher (Profilbild oder Initialen). Neue Frisuren stehen nicht in der Zufallswahl, damit
  erzeugte Porträts von Personen im Spiel gleich bleiben.
- **Liga-Rahmen und Banner**: `leagueFrameSvg(tier)` (Bronze bis Diamant) und `bannerSvg(id)` für den Kopf des Profils.
- **Abzeichen** (`art/badge.js`): Seltenheiten `RARITIES` Bronze, Silber, Gold, Platin (`achTier(id)`), Metallverlauf,
  Gravur, ab Gold Guilloche, bei Platin Sterne und Edelstein. Das SVG trägt `data-tier`.
- **Pokale** (`art/trophy.js`): `trophySvg(seed, {size, place, metal, plate, label})`, `metal` gold, silber, bronze,
  rosegold oder platin, `plate` ist eine kurze Gravur. Die bisherigen Aufrufe bleiben gültig.
- **Freischalt-Animation** (`fx/cheer.js`): liest die Seltenheit aus dem Abzeichen; Aufdrehen, Lichtstreif und bei Gold
  und Platin ein Strahlenkranz. Bei reduzierter Bewegung steht das Bild still.
- **Vitrine** (`public/js/lookui.js`): bis zu sechs gewählte Erfolge (`p.showcase`, sonst die seltensten) auf einem
  Glasboden im Profil, darunter Pokale für Saison- und Turniersiege.
## Symbole, Farben und Übergänge der Oberfläche

**Symbolsatz** (`server/public/js/icons.js`): eigene Strich-Symbole im 24er-Raster, Strich über `--icon-sw`
(Dunkel 1,65, Hell 1,75, weil helle Striche auf dunklem Grund kräftiger wirken), runde Enden, Ecken mit Radius
1,25–2,5, höchstens eine dezente Fläche (`f`) je Form mit `--icon-fill-o` (Dunkel 0,2, Hell 0,12). Farbe immer
`currentColor`; Pfade tragen keine eigenen Strichstärken oder Farben. API: `icon(name, {size, cls, label})`,
`hasIcon(name)`, `ICON_NAMES`; unbekannte Namen fallen auf `info` zurück. `NAV_ICONS` ordnet jeder Ansicht ihr
Symbol zu – die Leiste am Rechner (Symbol über der Beschriftung), die untere Leiste und die Kacheln unter „Mehr“
am Handy nutzen dieselben Formen; bunte Bild-Icons (`art.js`) stehen nur noch in Seitenköpfen und Feiern, nicht in
der Navigation. `src/grafikui.test.js` prüft, dass jeder feste Name im Client im Satz steht, die Bereiche der
Navigation unterscheidbare Formen haben und das statische HTML der unteren Leiste der Ausgabe von `icon()` gleicht.

**Gewinn und Verlust** (`style.css`, Anfang): `--gain`/`--loss` (Text, Linien), `--gain-soft`/`--loss-soft`
(Flächen), `--gain-fill`/`--loss-fill` (Flächen mit weißer Schrift), `--gain-line`/`--loss-line` (Ränder);
`--up`/`--down` und `--buy`/`--sell` verweisen darauf. Kursrichtungen tragen zusätzlich Pfeil und Vorzeichen
(`chg`, `chgEur`, `arrow` in `util.js`), damit sie auch ohne Rot-Grün-Sehen lesbar sind.

**Kontrast**: `node scripts/contrast.mjs` rechnet die wichtigsten Text- und Flächenpaare (Hell, Dunkel, Börse,
dazu die Verlaufsknöpfe des Börse-Looks) nach WCAG 2.x und endet mit Exit-Code 1 unter AA. Der Smoketest misst im
Browser die echten Farben in Kopf, Navigation und „Mehr“ im dunklen Standard-Look.

**Seitenwechsel** (`app.js`): Die neue Ansicht blendet in 0,18 s ein (`.view.v-in`, nur Deckkraft, ohne Layoutsprung
und ohne Warten). View Transitions wurden erprobt und wieder herausgenommen: Das Abbild der ganzen Seite kostete auf
schwachen Geräten spürbar Zeit und verzögerte Animationen danach. Bei „Bewegung reduzieren“ kein Übergang.

**Infomonitor-Vorschau im Vollbild** (`js/einkfs.js`): Knopf „Vollbild“ an der Vorschau (Reiter „Seiten“) und in der
Vergrößerung einer Seite. Fullscreen-API, wo der Browser Elemente ins Vollbild holen kann, sonst eine
fensterfüllende Ebene (z. B. iPhone). Blättern mit Pfeiltasten, Wischen oder Knöpfen; Esc schließt nur das Vollbild.
## Bewegtes Wetter

Das statische SVG bleibt unverändert (Bild-Hash und Größen-Budgets gelten weiter). Bewegung kommt aus einer eigenen,
abschaltbaren HTML-Ebene:

- `parts/weatherfx.js`: `fxHook()` merkt sich Ankerpunkte (Sonne, Wasser, Pfützen, Schornsteinrauch, Blitz, beleuchtete
  Fenster, Warnlichter), ohne Zufallszahlen zu verbrauchen. `renderScene(p, { fx })` füllt damit ein Metadaten-Objekt,
  `weatherFxHtml(meta, { level })` baut daraus `span.wfx[data-inj]` (Regen, Schnee, Wolken, Nebel, Blitz, Böen,
  Sonnenstrahlen, Hitzeflimmern, Wasserglitzern, Pfützenringe, Rauch, Fenster- und Warnlichter). Bäume, Fahnen und
  Banner werden nur in windigen Szenen in Gruppen mit den Klassen `ws`, `wsb`, `wf` und `wfb` gelegt, die per CSS wiegen.
- `fx/wxanim.js`: hängt die Ebene per IntersectionObserver nur an sichtbare Bilder. Stufe 2 (voll) gilt für Lesemodus,
  großes Bild und Zeitungsaufmacher, Stufe 1 (dezent) für Listen (höchstens drei Bilder gleichzeitig). Bei verstecktem Tab
  wird angehalten. `prefers-reduced-motion`, die Spieleinstellung „Bewegung reduzieren“ und die Profileinstellung
  „Wetter animieren“ (an, dezent, aus; Schlüssel `wibo.wxAnim`) schalten ab oder herunter.
- `art/mapwx.js`: Wetterebene der Karte (`.map-wxl`, 1000 × 760 Karteneinheiten) aus `weather[region]` des Servers mit
  Wolkenfeldern, Regen- und Schneegebieten, Gewitterzellen, Nebel an Küste und Fluss, Hitzeflimmern und Windlinien.
  `mapzoom.js` setzt Lage und Maßstab per transform und blendet die Ebene während Zoom und Verschieben kurz aus; der
  Knopf „Wetter“ schaltet sie ein und aus (`wibo.mapWx`).

Es werden nur `transform` und `opacity` animiert, keine Filter, keine `var()` in Keyframes.

## Bewegtbild

Das große Nachrichtenbild (Lesemodus, Aufmacher; Stufe 2 der Wetteranimation) wirkt wie ein Ausschnitt aus einer
Fernsehaufnahme. Listenbilder bleiben wie bisher dezent; bei „Animationen reduzieren“ (Spieleinstellung oder
`prefers-reduced-motion`), „Wetter animieren: aus/dezent“ und verstecktem Tab gibt es keine Ebene bzw. sie steht still –
es bleibt das heutige stehende Bild. Server, E-Ink-Infomonitor und Listen rufen `renderV3` ohne `film` auf: Byte für
Byte unverändert.

**Aufbau.** `renderV3(p, { detail: 'big', foto: {}, film: {} })` (art/v3/film.js) zeichnet das Grundbild **ohne** die
Akteure und liefert sie getrennt:
- `mover(c, spec, fn)` meldet einen Akteur an (Budget: `FILM.maxEl` = 25 bewegte Elemente samt Kamera, Handkamera,
  Belichtung und Korn; Höchstzahl je Art in `FILM.cap`). Ohne Film, im Spiegelbild oder ohne Budget zeichnet `fn` wie
  immer. Akteure: gehende Menschen (`paceFig`: eine im stehenden Bild gehende Figur geht im Film im Profil hin und her,
  mit Größe und Kleidung der stehenden Fassung; `crossers`: Passanten nah an der Kamera, die quer durchs ganze Bild
  gehen, nur wo ihr Tempo 0,95 bis 1,7 m/s zur Schleife passt), Stehende verlagern das Gewicht (`swayFig`, Wiegen um
  die Füße), Autos und Busse fahren durch (`driveBy`, Periode T/k), Fahnentücher wehen (`waveFlag`, 10 Posen einer Welle,
  Mast bleibt im Grundbild), Schiffe schaukeln (`rockShip`, Spiegelung bleibt), Kranseile und -lasten heben und senken
  sich (`hoist`). Rauch, Wasserglitzern, Fenster und Wetter kommen weiter aus weatherfx.js; diese Ebene fährt mit der
  Kamera mit (`.wmv-wx`).
- **Menschen auf Straße, Markt und Platz** (seit 0.189): Gehwege und Fußgängerflächen sind die Bahnen (`walk(X, Z)` der
  Kulisse bzw. des Motivs: stadt.js beide Gehwege ohne die Grundrisse der Seitenhäuser, szenen.js Gehwege der Straßen-
  und Ladenszenen; Motive mit eigenem Boden: der Streifen vor allem, was das Motiv aufstellt). Drei Arten, durchs Bild zu
  kommen: (1) `crossers` ganz quer, nah an der Kamera auch angeschnitten (Füße unter dem Bildrand); ist der Weg für eine
  Schleife zu kurz, geht die Person zügig durch und die Bahn bleibt danach leer (`walk`: Anteil der Schleife, Takt nahe
  1 s). (2) **Teilquerung** (`pass`, `passLane`): tritt hinter einem Verdecker hervor, geht ein Stück sichtbar und
  verschwindet hinter dem nächsten (Hauptmotiv, Seitenhäuser – `occluder(c, z, x0, x1, top, bot)` meldet sie vor dem
  Zeichnen an; die Seitenhäuser je Meter Tiefe bis zur Hauskante). Verdeckt darf der Weg aus einer Seitenstraße kommen;
  sichtbar muss er begehbar und eben sein. (3) **Radfahrer** (`cyclists`, `gang.js: rider`) auf den Fahrspuren, die die
  Kulisse in `c.film.roads` anmeldet: Profil mit Stadtrad (Schutzbleche, Korb) oder Sportrad (Helm, tiefer), Beine per
  Gelenkrechnung an den Pedalen, Kurbel dreht sich, 3 bis 8,5 m/s, Periode T/k; nur wenn die Spur zu mindestens 30 %
  frei liegt, nicht im Schnee. Bilanz (10 Seeds je Kategorie, Straßen-, Markt- und Platzszenen samt Stadtkulisse im
  Großbild): vorher 44 %, jetzt 79 % mit sichtbarer Menschenbewegung. (4) **Bahnen** (`film.js: strollers`) für
  Stadion und Baustelle, auch von hoch oben: Ordner in Warnjacke an der Bande, Betreuer auf dem Rasen, Passanten auf dem
  Gehweg vor dem Bauzaun, Arbeiter mit Helm zwischen Zaun und Rohbau. Jede Figur geht auf ihrer Tiefe hin und her
  (`paceMover` wie `paceFig`); der Weg ist in Schritten von 0,25 m begehbar, eben und frei von Hindernissen, die die
  Szene vorher mit `spot(c, X, Z, rx, rz)` anmeldet (Mischer, Container, Steine, Bagger, Zaun, Arbeiter, Spieler,
  Bühne, Bank, aufgestellte Menschen); die Stelle wird erst beim Zeichnen gesucht, wenn alle Hindernisse gemeldet sind.
  Das stehende Bild bleibt unverändert. Alle acht Stadion- und Baumotive zeigen damit Gehende (vorher 23 von 80 Seeds).
- **Gebärden** (`poseLoop`): Posen in fester Folge je Schlag (`anim.seq`, Sprung statt Gleiten, `step-end`). Die
  Rednerin am Podium der Pressekonferenz hebt und senkt die offene Hand (saal.js `SPEAK`), Fotografen nehmen die Kamera
  ab und wieder ans Auge (`FOTO`). Bei gesenkter Kamera (`koerper.js: camLow`) hält die Figur sie vor der Brust, der
  Körper meldet den Blitzkopf über `onFlash`; der Blitz (`flashAt`, Akteur `flash`, nur Deckkraft) sitzt dort und
  zündet nur mitten in ruhigen Schlägen mit der Kamera am Auge (der Blitz der Wetterebene entfällt im Film); Händler im Handelssaal
  telefonieren und reden dabei mit der freien Hand, geben Handzeichen (offene Hand, Faust, Zeigen) oder jubeln
  (handel.js `gestOf`); das Laufband der Kurse zieht durch (leben.js). Maße und Fußpunkte meldet nur die stehende Fassung.
- **Hafen:** der Frachter am Kai hebt sich kaum merklich (`moored`, 0,1 m, 0,05°, Periode etwa 6 s), am Bug kräuselt
  sich das Wasser (`ripple`, drei Posen eines Schaumstreifens), die Laufkatze der vorderen Containerbrücke fährt mit
  dem Container bis 16 m den Ausleger entlang und steht an beiden Enden (`trolley`, `lift` mit `dx` und `hold`); die
  zweite Brücke hebt und senkt weiter ihre Last (`hoist`).
- Gang (art/v3/gang.js): Profilfigur mit echtem Schrittzyklus (Ferse setzt auf, Fuß rollt ab, Schwungphase, Becken hebt
  sich in der Standphase, Arme gegengleich). Je Doppelschritt 12/16/20 Posen; die Figur rückt mit jeder Pose um genau
  Doppelschritt / Posen weiter (gestufte Bewegung `steps()`): der Fuß am Boden steht still. Nah an der Kamera
  (`profileKit`): Becken dreht mit (Hüfte je Bein vor und zurück), Schultern gegengleich, Unterarm schwingt nach, Kopf
  ruhiger als der Rumpf; Schuh mit Sohle, Absatz, Fersenkappe und Kappe, Hosensaum über dem Knöchel, Kniefalte; Haar als
  weiche Form mit Verlauf, Scheitel- und Schläfenlinie, Glanz und Strähnen (keine Kappe), Ohr vor dem Haar.
- **Verdeckung:** jede Stelle, an der ein Akteur gezeichnet worden wäre, trägt eine Marke; `filmSplit` merkt sich, was
  im selben Auftrag danach kommt (z. B. die Hauswand vor der Fahne). Akteure, zwischen denen nichts gezeichnet wird,
  bilden eine Staffel (höchstens `FILM.bands` = 5); über jeder Staffel liegt eine **Vorderplatte** – das entwickelte
  Grundbild, ausgeschnitten auf alles, was danach gezeichnet wird. Keine Masken auf Figuren, keine Löcher im Grundbild.
- **Look:** Atlas der Posen (SVG mit Zellen), Licht- und Farbstimmung (`postLayer`, je Mischmodus), Nebelschleier vor
  dem Akteur, Tonwerte und Vignette an seinem Platz im Bild; Tiefenunschärfe nach seiner Tiefe wie im Grundbild. Lange
  Schatten am Morgen und Abend laufen nach 1,5 Körperhöhen weich aus (Speicher).
- **Kamera:** langsame Fahrt (heranfahren oder schwenken und zurück, Maßstab 1,045 bis etwa 1,09); Reportage (Protest,
  Krise, Verkehr, Straße, Hafen, Werft, Altstadt …) aus der Hand mit weichem Zittern (8 Stützpunkte, Periode T/2),
  sonst vom Stativ ruhig; Belichtung atmet (schwarze Ebene, Deckkraft bis 0,055); Korn springt fünfmal je 0,5 s.

**Schleife:** T = 8 bis 12 s (Schritte von 0,5 s) aus dem Meldungsschlüssel (eigener Zufallszweig `|film`); alle
Perioden sind T/k, wer rechts hinausgeht, kommt links wieder herein (Start außerhalb des Bildes), Gehende wenden genau
zwischen zwei Doppelschritten. Gleiche Meldung → gleicher Film.

**Browser** (art/v3/filmraster.js, fx/wxanim.js): erst wenn ein großes Bild sich bewegen darf, wird filmraster.js
nachgeladen und der Film einmal je Meldung gerechnet (Grundbild über foto.js, Posenstreifen, Vorderplatten; in
Leerlaufschritten; höchstens zwei Filme gemerkt), dann als `span.wmv` über das `<img>` gelegt und eingeblendet. Animiert
werden nur `transform` und `opacity` (Keyframes inline je Bild, gezählt über „animation:“).

**Prüfungen:** src/grafikfilm.test.js (Determinismus, Perioden teilen T, ≤ 25 Elemente, keine Ebene bei reduzierter
Bewegung, kein Akteur doppelt, Vorderplatten über ihrer Staffel, gültiges SVG; Straßen-, Markt- und Platzszenen mit
Menschenbewegung, Teilquerung mit Schritten im Takt der Posen, Radfahrer, Gebärden in Pressekonferenz und Handelssaal,
Hafen mit Schiff, Bugwelle und Laufkatze).

**Fenster der Nachtebene** (weatherfx.js `winLit`): erleuchtete Fenster mit Licht von oben innen (Verlauf), oft
Vorhängen an den Seiten und einem dunklen Möbelstück im Raum, in Lichtfarben von Glühlampe bis kaltem Bildschirmlicht,
mit leichtem Schein (`box-shadow`). Nur zwei Fenster schalten, selten (Periode 45 bis 95 s), die übrigen leuchten still.
Dasselbe gilt im Grundbild (`core.js: litRooms`, genutzt von `windows`, `grid` und den Stadthäusern in szenen.js): nachts
je Raum eine Lichtfarbe (Glühlampe 60 %, warmweiß 26 %, kaltes Bildschirmlicht 14 %); ab etwa 7 px Fensterbreite hellere
Decke, dunkler Raum unten (Möbel, Brüstung) und meist Vorhänge an beiden Seiten. Eigener Zufallszweig je Fassade, der
Rest der Szene bleibt gleich; Großbild nachts etwa +10 bis 15 % Bytes, innerhalb der Budgets.

**Messung** (Playwright, Chromium ohne GPU, Telefon 390 px mit Pixeldichte 2, Raster 800 × 450, CPU 4× gedrosselt,
8 Prüfszenen): 60 Bilder/s in allen Szenen, keine langen Aufgaben während der Wiedergabe; laut Tracing kostet die
laufende Ebene den Hauptthread etwa 0,2 % (alle Animationen laufen im Compositor, kein Neuzeichnen). Einmaliges Bauen
des Films 0,6 bis 2 s (gedrosselt, in Leerlaufschritten; längster Schritt etwa 250 ms gedrosselt). 7 bis 16 bewegte
Elemente je Bild, Ebene 2 bis 5 KB HTML; Posenstreifen höchstens `FILM.strip` = 8192 px breit. Nachmessung mit Gebärden,
Teilquerungen, Radfahrern und Hafen (5 Prüfszenen, gleiche Bedingungen): weiterhin 60 Bilder/s, keine langen Aufgaben
während der Wiedergabe, Hauptthread 0,1 bis 0,2 %; Bauen 0,7 bis 1,9 s (vorher 0,7 bis 1,6 s; Nachtstraße mit 18
statt 10 Elementen 0,8 → 1,9 s), längster Schritt höchstens 400 ms gedrosselt wie vorher.
