// Firmensitze in Wiborien (gemeinsam für Server und Browser, ohne DOM): jede Stadt, die als Sitz einer Firma vorkommt,
// mit ihrer Region (Schlüssel wie geodata.js REGIONS und firmrules.js REGIONS). Die Sitze der Computerfirmen
// (world.js), die zusätzlichen Gründersitze für Spielerfirmen und Börsenneulinge sowie die Auswahl beim Gründen
// (firm.js HQS) stammen alle aus dieser Liste. Alles frei erfunden; die Lage passt zur Wirtschaft der Region
// (Häfen und Werften an der Küste, Stahl und Chemie im Industriegürtel, Holz und Feinmechanik im Bergland).

/** Sitz → Region */
export const SITZE = {
  // Hauptstadtregion Wiborg: Banken, Technologie, Medien, Telekom, Immobilien
  'Hallerbrück': 'wiborg', 'Münzenau': 'wiborg', 'Funkenried': 'wiborg', 'Kristallbrunn': 'wiborg', 'Turmhausen': 'wiborg',
  'Ziegelwerden': 'wiborg', 'Lerchwald': 'wiborg', 'Löwenhall': 'wiborg', 'Hellried': 'wiborg', 'Glanzburg': 'wiborg',
  'Kalmhagen': 'wiborg', 'Parkstedt': 'wiborg',
  // Nordhafen (Küste): Hafen, Werften, Logistik, Versicherer, Windkraft vor der Küste
  'Ankerstedt': 'nordhafen', 'Gezeitenkoog': 'nordhafen', 'Sternmünde': 'nordhafen', 'Seewindhaven': 'nordhafen',
  'Boddenwiek': 'nordhafen', 'Kutterbrück': 'nordhafen',
  // Kesselbacher Industriegürtel: Stahl, Chemie, Maschinen- und Fahrzeugbau
  'Schleusenhafen': 'kesselbach', 'Eisenwangen': 'kesselbach', 'Zechenfeld': 'kesselbach', 'Laugenhafen': 'kesselbach',
  'Färberbrück': 'kesselbach', 'Kugelmühl': 'kesselbach', 'Schachtenau': 'kesselbach', 'Webersfeld': 'kesselbach',
  // Talheimer Mittelland: Mittelstand, Lebensmittel, Gesundheit, Obst- und Weinbau
  'Talheim': 'talheim', 'Salbeihain': 'talheim', 'Knotenstedt': 'talheim', 'Mittelweiden': 'talheim', 'Linsenbrück': 'talheim',
  'Rebenhalde': 'talheim', 'Spatzenau': 'talheim', 'Hopfenbrück': 'talheim', 'Lesehain': 'talheim', 'Ruhwiesen': 'talheim',
  'Trichterburg': 'talheim', 'Traubenwang': 'talheim', 'Blütenroda': 'talheim', 'Kelterhain': 'talheim',
  // Oberwälder Bergland: Wasser, Holz, Feinmechanik, Tourismus
  'Klöppelgrund': 'oberwald', 'Quellenstein': 'oberwald', 'Hügelfurt': 'oberwald', 'Nadelwang': 'oberwald', 'Tischlerau': 'oberwald',
  'Almbrück': 'oberwald', 'Hahnenbrunn': 'oberwald', 'Domhausen': 'oberwald',
  // Rotenmoor-Ebene: Landwirtschaft, Solarparks, Speicher
  'Ährenstedt': 'rotenmoor', 'Sonnwiesen': 'rotenmoor', 'Kornhagen': 'rotenmoor', 'Krähenmoor': 'rotenmoor', 'Sandquell': 'rotenmoor',
};

/**
 * Sitze für Börsenneulinge (ipo.js) und für Firmengeschichten ohne eigenen Sitz (story.js): je ein Ort aus allen
 * Regionen, feste Reihenfolge (Zufallsauswahl über den Index).
 */
export const NEULING_SITZE = ['Mittelweiden', 'Kutterbrück', 'Parkstedt', 'Traubenwang', 'Domhausen', 'Seewindhaven', 'Kornhagen',
  'Blütenroda', 'Kalmhagen', 'Krähenmoor', 'Kelterhain', 'Sandquell'];

/** alle Sitze, alphabetisch (Auswahl beim Gründen) */
export const SITZ_LISTE = Object.keys(SITZE).sort((a, b) => a.localeCompare(b, 'de'));

/** Region eines Sitzes (sonst null) */
export const regionOfSitz = (name) => (Object.hasOwn(SITZE, String(name ?? '')) ? SITZE[name] : null);
