// Selbst formulierte Beispiel-Schlagzeilen (keine echten Artikeltexte) für das Wirkungsbudget:
// Jede Geschichte erscheint in mehreren Formulierungen, so wie verschiedene Redaktionen sie melden würden.
// Gute und schlechte Geschichten stehen paarweise, damit die Messung keine Dauerdrift enthält.
// Verwendet von scripts/newsload.mjs und src/newsbudget.test.js.
const H = 3_600_000, DAY = 24 * H;

export const STORIES = [
  // Notenbanken
  { id: 'fed-cut', variants: ['US-Notenbank senkt den Leitzins um einen Viertelpunkt', 'Fed senkt Zinsen erstmals seit Monaten', 'Zinssenkung in den USA: Fed lockert die Geldpolitik', 'Fed-Entscheid: Leitzins sinkt um 0,25 Prozentpunkte', 'Amerikanische Notenbank senkt Leitzins – Börsen erleichtert'] },
  { id: 'fed-hike', variants: ['US-Notenbank erhöht den Leitzins überraschend', 'Fed hebt Zinsen erneut an', 'Zinserhöhung in den USA: Fed strafft die Geldpolitik', 'Fed-Entscheid: Leitzins steigt um 0,25 Prozentpunkte', 'Amerikanische Notenbank erhöht Leitzins – Anleger nervös'] },
  { id: 'ezb-cut', variants: ['EZB senkt den Leitzins', 'Europäische Zentralbank senkt Zinsen im Euroraum', 'Zinssenkung: EZB lockert ihre Geldpolitik', 'EZB-Rat beschließt Zinssenkung um 0,25 Punkte'] },
  { id: 'ezb-hike', variants: ['EZB erhöht den Leitzins', 'Europäische Zentralbank hebt Zinsen im Euroraum an', 'Zinserhöhung: EZB strafft ihre Geldpolitik', 'EZB-Rat beschließt Zinserhöhung um 0,25 Punkte'] },
  // Zölle und Handel
  { id: 'tariff-up', variants: ['USA verhängen neue Zölle auf Waren aus China', 'Handelsstreit verschärft sich: Washington erhöht Strafzölle', 'Neue US-Zölle gegen China – Peking kündigt Gegenmaßnahmen an', 'Zollstreit zwischen USA und China eskaliert'] },
  { id: 'tariff-down', variants: ['USA und China einigen sich im Zollstreit', 'Handelsstreit beigelegt: Washington senkt Zölle auf Waren aus China', 'Einigung im Handelskonflikt – Zölle fallen weg', 'Zollsenkung: USA und China schließen Handelsabkommen'] },
  // Öl
  { id: 'opec-cut', variants: ['Opec kürzt die Fördermenge – Ölpreis steigt', 'Ölpreis springt nach Förderkürzung der Opec', 'Opec+ drosselt Förderung deutlich', 'Förderkürzung: Rohöl so teuer wie seit Monaten nicht'] },
  { id: 'opec-more', variants: ['Opec weitet die Fördermenge aus – Ölpreis fällt', 'Ölpreis sinkt nach Förderausweitung der Opec', 'Opec+ erhöht die Förderung deutlich', 'Rohöl verbilligt sich nach Opec-Beschluss'] },
  // Krieg und Frieden
  { id: 'war', variants: ['Konflikt im Nahen Osten eskaliert – Anleger suchen sichere Häfen', 'Luftangriffe im Nahen Osten: Ölpreis und Gold steigen', 'Eskalation im Nahen Osten belastet die Börsen', 'Neue Kämpfe im Nahen Osten – Angst vor Flächenbrand'] },
  { id: 'peace', variants: ['Waffenruhe im Nahen Osten vereinbart', 'Waffenstillstand im Nahen Osten – Börsen erleichtert', 'Friedensabkommen im Nahen Osten unterzeichnet', 'Deeskalation im Nahen Osten: Ölpreis gibt nach'] },
  // Konjunktur
  { id: 'us-jobs-good', variants: ['US-Arbeitsmarkt überrascht positiv: Arbeitslosigkeit sinkt', 'Starker Jobbericht aus den USA', 'USA: Arbeitslosenquote fällt unerwartet', 'US-Wirtschaft schafft deutlich mehr Stellen als erwartet'] },
  { id: 'us-jobs-bad', variants: ['US-Arbeitsmarkt enttäuscht: Arbeitslosigkeit steigt', 'Schwacher Jobbericht aus den USA', 'USA: Arbeitslosenquote steigt unerwartet', 'US-Wirtschaft schafft deutlich weniger Stellen als erwartet'] },
  { id: 'china-weak', variants: ['Chinas Wirtschaft wächst so langsam wie seit Jahren nicht', 'China: Konjunktur schwächelt, Exporte brechen ein', 'Wachstum in China enttäuscht', 'Chinesische Industrieproduktion schrumpft überraschend'] },
  { id: 'china-strong', variants: ['Chinas Wirtschaft wächst stärker als erwartet', 'China: Konjunktur zieht an, Exporte legen kräftig zu', 'Wachstum in China übertrifft Erwartungen', 'Chinesische Industrieproduktion wächst überraschend stark'] },
  { id: 'ifo-down', variants: ['Ifo-Geschäftsklima trübt sich ein', 'Stimmung in der deutschen Wirtschaft verschlechtert sich', 'Ifo-Index fällt den dritten Monat in Folge', 'Unternehmen pessimistischer: Geschäftsklima sinkt'] },
  { id: 'ifo-up', variants: ['Ifo-Geschäftsklima hellt sich auf', 'Stimmung in der deutschen Wirtschaft verbessert sich', 'Ifo-Index steigt den dritten Monat in Folge', 'Unternehmen zuversichtlicher: Geschäftsklima steigt'] },
  // Inflation
  { id: 'infl-up', variants: ['Inflation steigt wieder auf über drei Prozent', 'Verbraucherpreise ziehen kräftig an', 'Teuerung im Euroraum beschleunigt sich', 'Inflationsrate klettert unerwartet'] },
  { id: 'infl-down', variants: ['Inflation sinkt auf unter zwei Prozent', 'Verbraucherpreise steigen kaum noch', 'Teuerung im Euroraum lässt nach: Inflationsrate fällt', 'Inflationsrate sinkt unerwartet deutlich'] },
  // Lieferketten, Halbleiter
  { id: 'supply-bad', variants: ['Angriffe im Roten Meer: Reedereien meiden den Suezkanal', 'Lieferketten gestört – Frachtraten steigen kräftig', 'Containerstau in Asiens Häfen verschärft Lieferengpässe', 'Seeweg blockiert: Lieferengpässe bei Industrie und Handel'] },
  { id: 'supply-good', variants: ['Lieferketten entspannen sich deutlich', 'Frachtraten fallen auf Vorjahresniveau', 'Lieferengpässe lösen sich auf – Industrie atmet auf', 'Containerstau in Asiens Häfen löst sich auf'] },
  { id: 'chips-ban', variants: ['USA verschärfen Exportkontrollen für Halbleiter', 'Neue Exportbeschränkungen für Chips nach China', 'Chip-Exportverbot trifft Halbleiterkonzerne', 'Washington weitet Exportkontrollen für KI-Chips aus'] },
  { id: 'chips-ok', variants: ['USA lockern Exportkontrollen für Halbleiter', 'Exportbeschränkungen für Chips nach China gelockert', 'Halbleiterkonzerne dürfen wieder nach China liefern', 'Washington hebt Exportverbot für einige KI-Chips auf'] },
  // Rohstoffe, Ernte
  { id: 'wheat-up', variants: ['Dürre lässt Weizenpreis steigen', 'Missernte in Osteuropa: Getreidepreise ziehen an', 'Weizen so teuer wie seit zwei Jahren nicht', 'Unwetter vernichten Ernte – Nahrungsmittelpreise steigen'] },
  { id: 'wheat-down', variants: ['Rekordernte drückt den Weizenpreis', 'Gute Ernte in Osteuropa: Getreidepreise fallen', 'Weizen so billig wie seit zwei Jahren nicht', 'Nahrungsmittelpreise sinken nach guter Ernte'] },
];

// Meldungen ohne Börsenbezug (füllen allgemeine Feeds)
export const NOISE = [
  'Neues Museum für Stadtgeschichte eröffnet', 'Fußball: Pokalfinale endet im Elfmeterschießen', 'Wetter: Sonniges Wochenende erwartet',
  'Schulen starten Leseförderprogramm', 'Zoo freut sich über Nachwuchs bei den Pinguinen', 'Festival lockt Tausende Besucher an',
  'Bahnhof wird barrierefrei umgebaut', 'Bürgermeisterwahl in der Kreisstadt', 'Neue Radwege in der Innenstadt freigegeben',
  'Forscher entdecken neue Käferart', 'Theater zeigt Klassiker in neuer Inszenierung', 'Marathon: Streckenrekord knapp verpasst',
];

// Quellen der Messung: die ersten drei entsprechen der bisherigen Standardauswahl.
// cover = Anteil der großen Geschichten, die die Quelle bringt; noise = Meldungen ohne Börsenbezug je Tag
export const SOURCES = [
  { name: 'tagesschau – Wirtschaft', weight: 1, cover: 0.6, noise: 2 },
  { name: 'tagesschau – Inland', weight: 0.6, cover: 0.15, noise: 10 },
  { name: 'DW – Wirtschaft', weight: 1, cover: 0.5, noise: 2 },
  { name: 'tagesschau – Ausland', weight: 0.8, cover: 0.3, noise: 8 },
  { name: 'Deutschlandfunk – Wirtschaft', weight: 1, cover: 0.5, noise: 2 },
  { name: 'ZDFheute – Nachrichten', weight: 0.7, cover: 0.3, noise: 12 },
  { name: 'ORF – Nachrichten', weight: 0.7, cover: 0.3, noise: 12 },
  { name: 'SRF – Wirtschaft', weight: 0.9, cover: 0.5, noise: 2 },
  { name: 'Handelsblatt – Schlagzeilen', weight: 0.9, cover: 0.8, noise: 3 },
  { name: 'n-tv – Wirtschaft', weight: 0.7, cover: 0.8, noise: 3 },
  { name: 'SPIEGEL – Wirtschaft', weight: 0.8, cover: 0.6, noise: 3 },
  { name: 'FAZ – Wirtschaft', weight: 0.9, cover: 0.6, noise: 3 },
  { name: 'WirtschaftsWoche – Schlagzeilen', weight: 0.8, cover: 0.6, noise: 3 },
  { name: 'NZZ – Wirtschaft', weight: 0.9, cover: 0.5, noise: 2 },
  { name: 'Der Standard – Wirtschaft', weight: 0.8, cover: 0.5, noise: 3 },
];

/** Nachrichtenlage: für alle 15 Quellen erzeugt (eigener Zufall, unabhängig vom Spiel) – Teilmengen sehen dieselben Meldungen */
export function schedule(seed, t0, days) {
  const r = mulberry32(seed * 31 + 7);
  const items = [];
  let id = 0;
  for (let d = 0; d < days; d++) {
    const pool = [...STORIES];
    for (let k = 0; k < 6; k++) {
      const st = pool.splice(Math.floor(r() * pool.length), 1)[0];
      const at = t0 + d * DAY + r() * DAY;
      SOURCES.forEach((s, si) => {
        const covered = r() < s.cover, delay = r() * 3 * H, v = Math.floor(r() * st.variants.length);
        if (covered) items.push({ ts: at + delay, src: si, title: st.variants[v], story: st.id, key: `n${id++}` });
      });
    }
    SOURCES.forEach((s, si) => {
      for (let k = 0; k < s.noise; k++) items.push({ ts: t0 + d * DAY + r() * DAY, src: si, title: NOISE[Math.floor(r() * NOISE.length)], story: null, key: `n${id++}` });
    });
  }
  return items.sort((a, b) => a.ts - b.ts);
}


function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
