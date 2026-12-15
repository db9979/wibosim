// Gemeinsamer Bestand: Lokalkolorit für Wiborien – Regionen (wie firmrules.js REGIONS, Orte aus namen.js), erfundene
// Redensarten, Personen für Straßenstimmen und vier erfundene Regionalzeitungen mit eigenem Ton. Alles frei erfunden:
// keine echten Mundarten, keine echten Zeitungen, keine Wetterdienste. Nur anhängen, nicht umsortieren.

/**
 * Regionen: name (Nominativ mit Artikel), dat (Dativ mit Artikel), klima (Wettertabelle in kontext.js), orte.
 * Schilfwangen am See liegt im Talheimer Mittelland.
 */
export const REGIONEN = {
  wiborg: { name: 'die Hauptstadtregion', dat: 'in der Hauptstadtregion', klima: 'mitte', orte: ['Wiborg', 'Fernstedt', 'Uferstedt', 'Lindenhall', 'Westerkamp'], viertel: true },
  nordhafen: { name: 'die Küste um Nordhafen', dat: 'an der Küste um Nordhafen', klima: 'kueste', orte: ['Nordhafen', 'Möwenhafen', 'Marschhaven', 'Salzkoog', 'Neustrand'] },
  talheim: { name: 'das Talheimer Mittelland', dat: 'im Talheimer Mittelland', klima: 'mitte', orte: ['Talheim', 'Schilfwangen am See', 'Brückstedt', 'Eschenried', 'Silberau', 'Weidenau am Fluss'] },
  kesselbach: { name: 'der Kesselbacher Industriegürtel', dat: 'im Kesselbacher Industriegürtel', klima: 'mitte', orte: ['Kesselbach', 'Kieselbach', 'Steinachen', 'Glockenstein', 'Mühlhagen'] },
  oberwald: { name: 'das Oberwälder Bergland', dat: 'im Oberwälder Bergland', klima: 'berg', orte: ['Oberwald', 'Bergwiesen', 'Tannwiesen', 'Falkenroda', 'Sankt Algis'] },
  rotenmoor: { name: 'die Rotenmoor-Ebene', dat: 'in der Rotenmoor-Ebene', klima: 'ebene', orte: ['Rotenmoor', 'Altmoor', 'Torfstedt', 'Borkenfeld', 'Sandhorst'] },
};
export const REGION_IDS = Object.keys(REGIONEN);
/** Region eines Ortes (sonst null) */
export const regionVon = (ort) => REGION_IDS.find((k) => REGIONEN[k].orte.includes(ort)) ?? null;

/** erfundene Redensarten je Region (ganze Sätze mit Schlusspunkt) */
export const SPRUECHE = {
  wiborg: ['In Wiborg hat jede Brücke zwei Meinungen.', 'Am Kanal wird mehr geredet als gerudert.', 'Wer am Schlossberg wohnt, sieht die Sorgen von oben.', 'Im Weberviertel zählt man Fäden, nicht Versprechen.'],
  nordhafen: ['Wenn die Möwen sitzen bleiben, bleibt auch der Kutter im Hafen.', 'Erst den Knoten prüfen, dann die Leine lösen.', 'Wer im Nebel rudert, zählt die Schläge.', 'Ein Kutter wird nicht schneller, wenn man ihn anbrüllt.'],
  talheim: ['In Talheim zählt man die Äpfel erst im Keller.', 'Wer den Pflug zweimal wendet, hat ein Beet zu viel.', 'Ein leerer Korb trägt sich leicht, satt macht er nicht.', 'Am See wird nichts überstürzt, nicht einmal das Wetter.'],
  kesselbach: ['Wo Funken fliegen, wird auch gearbeitet.', 'Feierabend ist erst, wenn die Sirene schweigt.', 'Ein Hammer ohne Stiel ist bloß ein Briefbeschwerer.', 'In Kesselbach misst man zweimal und flucht einmal.'],
  oberwald: ['Am Berg zahlt man jeden Schritt zweimal, hinauf und hinab.', 'Wer den Gipfel feiert, hat den Abstieg vergessen.', 'Schnee im Oktober, Brennholz im April.', 'Im Oberwald grüßt man erst, wenn man sicher steht.'],
  rotenmoor: ['Im Moor geht man langsam oder gar nicht.', 'Wo der Torf trägt, baut man das Haus.', 'Nebel in Rotenmoor ist auch eine Aussicht.', 'Wer im Moor rennt, kommt barfuß an.'],
};

/** Personen für Straßenstimmen: wer (Nominativ, ohne Artikel), w (weiblich), feld (passt zu: alltag, markt, politik) */
export const PASSANTEN = [
  { wer: 'eine Rentnerin', w: true, art: 'rente' }, { wer: 'ein Rentner', w: false, art: 'rente' },
  { wer: 'eine Studentin', w: true, art: 'jung' }, { wer: 'ein Student', w: false, art: 'jung' },
  { wer: 'ein Händler vom Wochenmarkt', w: false, art: 'handel' }, { wer: 'eine Marktfrau mit Gemüsestand', w: true, art: 'handel' },
  { wer: 'eine Passantin', w: true, art: 'alltag' }, { wer: 'ein Passant', w: false, art: 'alltag' },
  { wer: 'ein Taxifahrer', w: false, art: 'alltag' }, { wer: 'eine Bäckermeisterin', w: true, art: 'handel' },
  { wer: 'ein Hafenarbeiter', w: false, art: 'arbeit' }, { wer: 'eine Pflegekraft auf dem Heimweg', w: true, art: 'arbeit' },
  { wer: 'ein Schichtarbeiter', w: false, art: 'arbeit' }, { wer: 'eine Auszubildende', w: true, art: 'jung' },
];

/**
 * Regionalzeitungen (erfunden). nom/dat/gen mit Artikel; ton: spöttisch, bedächtig, kämpferisch, heimatverbunden.
 */
export const ZEITUNGEN = [
  { id: 'moewenpost', name: 'Nordhafener Möwenpost', nom: 'die Nordhafener Möwenpost', dat: 'der Nordhafener Möwenpost', im: 'in der Nordhafener Möwenpost', region: 'nordhafen', ton: 'spöttisch' },
  { id: 'aehrenblatt', name: 'Talheimer Ährenblatt', nom: 'das Talheimer Ährenblatt', dat: 'dem Talheimer Ährenblatt', im: 'im Talheimer Ährenblatt', region: 'talheim', ton: 'bedächtig' },
  { id: 'funkenflug', name: 'Kesselbacher Funkenflug', nom: 'der Kesselbacher Funkenflug', dat: 'dem Kesselbacher Funkenflug', im: 'im Kesselbacher Funkenflug', region: 'kesselbach', ton: 'kämpferisch' },
  { id: 'gipfelbote', name: 'Oberwälder Gipfelbote', nom: 'der Oberwälder Gipfelbote', dat: 'dem Oberwälder Gipfelboten', im: 'im Oberwälder Gipfelboten', region: 'oberwald', ton: 'heimatverbunden' },
];
