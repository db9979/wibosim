// Satzbausteine der Wiborien-Fassung, die für alle Unterthemen gelten: Folgen für die betroffenen Werte (zweiter Teil der
// Schlagzeile), Sätze über die betroffenen Werte (Meldungstext, Satz 3), Stimmen aus Wiborien (Schlagzeile mit Doppelpunkt,
// ohne Anführungszeichen und ohne echte Personen), Folgemeldungen, Sammelmeldungen, Lagemeldungen (Unglück, Krieg,
// Verbrechen im Ausland) und Rückfallbausteine für Meldungen ohne Unterthema (nur Branche oder nur Stimmung).
// gut/schlecht meint die Wirkung auf die betroffene Branche bzw. die Börsenstimmung.

/** Zweiter Teil einer Schlagzeile („Kern: Folge“, „Kern – Folge“, „Folge: Kern“) */
export const FOLGE = {
  gut: ['Rückenwind für {werte} in Wiborg', 'Rückenwind für {firma}', '{Wer} {ortDat} schöpfen Hoffnung', 'Gute Nachrichten für {firma}', '{Werte} an der Börse Wiborien gefragt',
    'Blick auf {firma}', 'Aufatmen {ortDat}', 'Lichtblick für {firma}', 'Anleger in Wiborg greifen bei {werteDat} zu', 'Hoffnung bei {firma}', 'Zuversicht {ortDat}',
    'Auftrieb für {werte}', 'Kauflaune bei {werteDat}', '{Firma} im Blick der Anleger'],
  schlecht: ['Gegenwind für {werte} in Wiborg', 'Gegenwind für {firma}', '{Wer} {ortDat} in Sorge', 'Dämpfer für {firma}', '{Werte} an der Börse Wiborien unter Druck',
    'Sorgen bei {firma}', 'Unruhe {ortDat}', 'Belastung für {firma}', 'Anleger in Wiborg trennen sich von {werteDat}', 'Sorgenfalten {ortDat}', 'Druck auf {werte}',
    'Verkaufsdruck bei {werteDat}', '{Firma} im Blick der Anleger', 'Vorsicht bei {werteDat}'],
};

/** Meldungstext, Satz 3: betroffene Werte (ohne und mit Firma) */
export const WERTE = {
  gut: ['An der Börse Wiborien dürften {werte} davon profitieren.', 'Händler in Wiborg rechnen mit Rückenwind für {werte}.', 'Im Blick stehen dabei Papiere wie {firma}.',
    'Profitieren könnten {werte} wie {firma}.', 'Anleger in Wiborg achten nun besonders auf {werte}.', 'Für {werte} wie {firma} ist das ein gutes Zeichen.',
    'Gefragt sein dürften vor allem {werte}.', 'Auch {firma} könnte davon profitieren.'],
  schlecht: ['An der Börse Wiborien dürften {werte} darunter leiden.', 'Händler in Wiborg rechnen mit Gegenwind für {werte}.', 'Unter Druck geraten könnten Papiere wie {firma}.',
    'Belastet werden dürften {werte} wie {firma}.', 'Anleger in Wiborg werden bei {werteDat} vorsichtiger.', 'Für {werte} wie {firma} ist das kein gutes Zeichen.',
    'Unter Druck stehen dürften vor allem {werte}.', 'Auch {firma} dürfte das zu spüren bekommen.'],
};

/** Stimmen aus Wiborien: wer spricht (je Branche bzw. Unterthema), Namen ohne Artikel vor dem Doppelpunkt */
export const SPRECHER = {
  tech: ['Branchenkenner in Wiborg', 'Analysten in Wiborg', 'Handelskammer Wiborg'],
  energy: ['Fachleute in Nordhafen', 'Analysten in Wiborg', 'Ministerium für Energie und Klima'],
  auto: ['Zulieferer in Kesselbach', 'Analysten in Wiborg', 'Mittelstandsforum Wiborien', 'Handelskammer Wiborg'],
  banks: ['Analysten in Wiborg', 'Händler in Wiborg', 'Finanzaufsicht WiBaFin'],
  pharma: ['Branchenkenner in Talheim', 'Analysten in Wiborg', 'Gesundheitsministerium'],
  consumer: ['Händler in Talheim', 'Handelskammer Wiborg', 'Mittelstandsforum Wiborien', 'Ministerium für Verbraucherschutz'],
  industry: ['Institut für Wirtschaftsforschung Wiborien', 'Verband der Einkaufsmanager', 'Handelskammer Wiborg', 'Mittelstandsforum Wiborien', 'Betriebe in Kesselbach'],
  defense: ['Analysten in Wiborg', 'Verteidigungsministerium', 'Fachleute in Nordhafen'],
  realestate: ['Bauherren in Wiborien', 'Analysten in Wiborg', 'Handelskammer Wiborg'],
  utilities: ['Stadtwerke in Oberwald', 'Ministerium für Energie und Klima', 'Analysten in Wiborg'],
  telecom: ['Analysten in Wiborg', 'Digitalministerium', 'Branchenkenner in Wiborg'],
  logistics: ['Hafenverband Nordhafen', 'Spediteure in Nordhafen', 'Handelskammer Wiborg', 'Analysten in Wiborg'],
  media: ['Branchenkenner in Wiborg', 'Analysten in Wiborg'],
  materials: ['Betriebe in Kesselbach', 'Analysten in Wiborg', 'Verband der Einkaufsmanager'],
  chemie: ['Betriebe in Kesselbach', 'Analysten in Wiborg', 'Handelskammer Wiborg'],
  versicherung: ['Analysten in Wiborg', 'Finanzaufsicht WiBaFin'],
  health: ['Klinikbetreiber in Talheim', 'Gesundheitsministerium', 'Analysten in Wiborg'],
  // Unterthemen mit eigener Stimme
  streik: ['Gewerkschaftsbund Wiborien', 'Arbeitgeber in Wiborien', 'Handelskammer Wiborg'],
  jobs: ['Gewerkschaftsbund Wiborien', 'Institut für Wirtschaftsforschung Wiborien', 'Handelskammer Wiborg'],
  agrar: ['Landvolkverband Wiborien', 'Landwirte in Rotenmoor'],
  lebensmittel: ['Landvolkverband Wiborien', 'Ministerium für Verbraucherschutz', 'Händler in Talheim', 'Seniorenverband Wiborien'],
  strom: ['Stadtwerke in Oberwald', 'Ministerium für Energie und Klima', 'Seniorenverband Wiborien'],
  inflation: ['Institut für Wirtschaftsforschung Wiborien', 'Seniorenverband Wiborien', 'Händler in Wiborg', 'Statistikamt'],
  rates: ['Händler in Wiborg', 'Institut für Wirtschaftsforschung Wiborien', 'Bauherren in Wiborien'],
  notenbank: ['Händler in Wiborg', 'Institut für Wirtschaftsforschung Wiborien', 'Analysten in Wiborg'],
  anleihen: ['Händler in Wiborg', 'Analysten in Wiborg'],
  haushalt: ['Wirtschaftsrat von Wiborien', 'Institut für Wirtschaftsforschung Wiborien', 'Handelskammer Wiborg'],
  steuern: ['Mittelstandsforum Wiborien', 'Wirtschaftsrat von Wiborien', 'Handelskammer Wiborg'],
  wahl: ['Analysten in Wiborg', 'Wirtschaftsrat von Wiborien', 'Händler in Wiborg'],
  boerse: ['Händler in Wiborg', 'Analysten in Wiborg', 'Börse Wiborien'],
  waehrung: ['Exporteure in Kesselbach', 'Händler in Wiborg', 'Handelskammer Wiborg'],
  tariffs: ['Handelskammer Wiborg', 'Exporteure in Kesselbach', 'Mittelstandsforum Wiborien', 'Wirtschaftsministerium'],
  growth: ['Institut für Wirtschaftsforschung Wiborien', 'Verband der Einkaufsmanager', 'Handelskammer Wiborg'],
  labor: ['Institut für Wirtschaftsforschung Wiborien', 'Gewerkschaftsbund Wiborien', 'Handelskammer Wiborg'],
  oil: ['Spediteure in Nordhafen', 'Analysten in Wiborg', 'Hafenverband Nordhafen'],
  gas: ['Stadtwerke in Oberwald', 'Betriebe in Kesselbach', 'Ministerium für Energie und Klima'],
  supply: ['Verband der Einkaufsmanager', 'Betriebe in Kesselbach', 'Hafenverband Nordhafen'],
  cyber: ['Finanzaufsicht WiBaFin', 'Digitalministerium', 'Branchenkenner in Wiborg'],
  crypto: ['Händler in Wiborg', 'Finanzaufsicht WiBaFin'],
  gold: ['Händler in Wiborg', 'Analysten in Wiborg'],
  risk: ['Händler in Wiborg', 'Analysten in Wiborg', 'Wirtschaftsrat von Wiborien'],
  allgemein: ['Analysten in Wiborg', 'Händler in Wiborg', 'Institut für Wirtschaftsforschung Wiborien', 'Handelskammer Wiborg'],
};

/** Aussagen der Stimmen (ohne Anführungszeichen, ohne erfundene Zahlen); mit {wer}/{werte} nur bei Branchenmeldungen */
export const AUSSAGE = {
  gut: ['Das ist ein gutes Signal', 'Rückenwind kommt zur rechten Zeit', 'Die Aussichten hellen sich auf', 'Wir sehen Grund zur Zuversicht', 'f:Davon kann auch Wiborien profitieren',
    'Das Schlimmste könnte vorbei sein', 'Die Richtung stimmt', 'Ein Lichtblick nach schwierigen Monaten', 'Das macht Mut für die kommenden Monate'],
  schlecht: ['f:Das wird auch Wiborien zu spüren bekommen', 'Die Lage bleibt angespannt', 'Wir rechnen mit schwierigen Monaten', 'Das ist ein Warnsignal',
    'Die Sorgen wachsen', 'Gute Nachrichten sehen anders aus', 'Jetzt ist Vorsicht angesagt', 'Das kommt zur Unzeit', 'Die Unsicherheit nimmt zu'],
  gutBranche: ['Gute Zeiten für {werte}', 'Die {wer} können aufatmen', 'Das stärkt die {wer} in Wiborien'],
  schlechtBranche: ['Die {wer} müssen sich warm anziehen', 'Schwere Zeiten für {werte}', 'Für die {wer} wird es eng'],
};

/** Folgemeldung (dieselbe Lage wie in den Stunden zuvor): Vorsatz der Schlagzeile und Satz im Meldungstext */
export const FORT = {
  gut: { k: ['Weiterer Lichtblick', 'Erneut gute Nachrichten', 'Die nächste gute Nachricht', 'Neuer Schub', 'Die gute Serie hält an', 'Weiter Grund zur Zuversicht', 'Noch mehr Rückenwind',
    'Die Serie hält an'],
    t: ['Damit setzt sich eine Entwicklung fort, die sich schon in den vergangenen Stunden abgezeichnet hatte.', 'Es ist bereits die zweite gute Nachricht dieser Art in kurzer Zeit.',
      'Schon zuvor hatte es ähnliche Signale gegeben.', 'Die Meldung bestätigt einen Trend, der sich zuletzt immer deutlicher zeigte.',
      'Beobachter sehen darin eine Bestätigung früherer Signale.'] },
  schlecht: { k: ['Nächster Dämpfer', 'Erneut schlechte Nachrichten', 'Weiterer Rückschlag', 'Neue Sorgen', 'Die Serie reißt nicht ab', 'Es wird nicht besser',
    'Abermals Gegenwind', 'Keine Entwarnung'],
    t: ['Damit setzt sich eine Entwicklung fort, die sich schon in den vergangenen Stunden abgezeichnet hatte.', 'Es ist bereits die zweite schlechte Nachricht dieser Art in kurzer Zeit.',
      'Schon zuvor hatte es ähnliche Meldungen gegeben.', 'Die Meldung bestätigt einen Trend, der sich zuletzt immer deutlicher zeigte.',
      'Beobachter sehen darin eine Bestätigung früherer Warnsignale.'] },
};

/** Sammelmeldung: ein weiterer Bericht zur selben Lage wird der früheren Meldung angehängt (ein Satz) */
export const NACHTRAG = ['Inzwischen bestätigen weitere Berichte diese Entwicklung.', 'Weitere Meldungen aus dem Ausland weisen in dieselbe Richtung.',
  'Auch andere Berichte zeichnen inzwischen dieses Bild.', 'Neue Berichte bestätigen die Entwicklung.'];

/**
 * Lagemeldungen (Unglück, Krieg, Verbrechen im Ausland): nie Ort, Zahl oder Beteiligte, immer „im Ausland“. {L} = Lage-Wort.
 * Je Thema: Schlagzeilen up/down; Texte (t) als zweiter Satz.
 */
export const LAGE_WORT = { unglueck: ['Unglück', 'Schweres Unglück', 'Katastrophe'], krieg: ['Konflikt', 'Gewalt', 'Zuspitzung'], verbrechen: ['Kriminalfall', 'Verbrechen'] };
export const LAGE = {
  oil: { up: ['{L} im Ausland treibt den Ölpreis', '{L} im Ausland: Ölpreis zieht an', 'Ölpreis steigt nach {lDat} im Ausland', '{L} im Ausland: Tanken in Wiborien wird teurer'],
    down: ['Ölpreis gibt nach: Lage im Ausland beruhigt sich', 'Entspannung im Ausland drückt den Ölpreis', 'Ruhe im Ausland: Rohöl wird billiger',
      'Ölpreis fällt, die Lage im Ausland entspannt sich'],
    t: { up: ['Händler fürchten Störungen bei der Versorgung mit Rohöl.', 'Für Autofahrer und Spediteure in Wiborien könnte das teuer werden.'], down: ['Die Sorge um die Versorgung mit Rohöl lässt nach.'] } },
  gas: { up: ['{L} im Ausland treibt den Gaspreis', '{L} im Ausland: Erdgas wird teurer', 'Gaspreis steigt nach {lDat} im Ausland'],
    down: ['Gaspreis gibt nach: Lage im Ausland beruhigt sich', 'Entspannung im Ausland drückt den Gaspreis', 'Ruhe im Ausland: Erdgas wird billiger'],
    t: { up: ['Händler fürchten Engpässe bei der Gasversorgung.', 'Für Stadtwerke und Chemiewerke in Wiborien steigen damit die Kosten.'], down: ['Die Sorge um die Gasversorgung lässt nach.'] } },
  supply: { up: ['{L} im Ausland stört die Lieferketten', '{L} im Ausland: Fabriken in Kesselbach warten auf Teile', 'Lieferwege gestört nach {lDat} im Ausland'],
    down: ['Lieferketten laufen wieder: Lage im Ausland beruhigt sich', 'Entspannung im Ausland: Lieferwege wieder frei', 'Ruhe im Ausland hilft den Lieferketten'],
    t: { up: ['Wichtige Lieferwege sind unterbrochen, Waren kommen verspätet an.', 'Für Wiboriens Industrie könnte das Engpässe bedeuten.'], down: ['Die Lieferwege sind wieder frei.'] } },
  risk: { up: ['{L} im Ausland: Anleger in Wiborien suchen sichere Häfen', '{L} im Ausland verunsichert die Börse Wiborien', 'Nervosität nach {lDat} im Ausland',
    '{L} im Ausland: Rüstungswerte gefragt'],
    down: ['Entspannung im Ausland: Anleger in Wiborien greifen wieder zu', 'Lage im Ausland beruhigt sich – Wiborgs Börse atmet auf',
      'Hoffnung auf Ruhe im Ausland: Erleichterung an der Börse Wiborien', 'Aufatmen in Wiborg: Lage im Ausland entspannt sich', 'Entspannung im Ausland – Rüstungswerte geben nach',
      'Ruhe im Ausland lässt Anleger in Wiborg aufatmen', 'Weniger Sorgen um das Ausland: Kauflaune in Wiborg'],
    t: { up: ['An den Finanzmärkten wächst die Unsicherheit, Anleger suchen sichere Anlagen.', 'Rüstungswerte sind in solchen Lagen gefragt, der Gesamtmarkt leidet.'],
      down: ['An den Finanzmärkten kehrt etwas Ruhe ein.'] } },
  gold: { up: ['{L} im Ausland: Anleger flüchten ins Gold', 'Gold gefragt nach {lDat} im Ausland', '{L} im Ausland treibt den Goldpreis'],
    down: ['Lage im Ausland beruhigt sich – Gold verliert an Glanz', 'Entspannung im Ausland drückt den Goldpreis'],
    t: { up: ['Verunsicherte Anleger suchen Schutz im Gold.'], down: ['Anleger trennen sich wieder von Gold.'] } },
  sector: { up: ['{L} im Ausland: {werte} an der Börse Wiborien gefragt'], down: ['{L} im Ausland belastet {werte}', '{L} im Ausland: {werte} an der Börse Wiborien unter Druck',
    '{Werte} unter Druck nach {lDat} im Ausland'],
    t: { up: ['An der Börse Wiborien rücken {werte} in den Blick.'], down: ['An der Börse Wiborien geraten {werte} unter Druck.'] } },
  mood: { up: ['Lage im Ausland beruhigt sich – Anleger in Wiborg atmen auf', 'Entspannung im Ausland hellt die Stimmung in Wiborg auf',
    'Erleichterung in Wiborg: Lage im Ausland entspannt sich', 'Ruhe im Ausland gibt der Börse Wiborien Auftrieb'],
    down: ['{L} im Ausland drückt die Stimmung an der Börse Wiborien', '{L} im Ausland: Anleger in Wiborg werden vorsichtig', 'Gedrückte Stimmung nach {lDat} im Ausland'],
    t: { up: ['Die Anleger in Wiborg fassen wieder Mut.'], down: ['Die Anleger in Wiborg werden vorsichtiger.'] } },
};
/** Lagemeldung, Satz 1 je Art (allgemein, ohne Ort und Beteiligte) */
export const LAGE_TEXT = {
  unglueck: ['Im Ausland hat sich ein schweres Unglück ereignet.', 'Ein Unglück im Ausland beschäftigt die Finanzmärkte.', 'Aus dem Ausland wird ein schweres Unglück gemeldet.'],
  krieg: ['Im Ausland spitzt sich ein Konflikt zu.', 'Ein Konflikt im Ausland beunruhigt die Finanzmärkte.', 'Aus dem Ausland werden neue Kämpfe gemeldet.'],
  verbrechen: ['Ein Kriminalfall im Ausland sorgt für Aufsehen.', 'Im Ausland beschäftigt ein Kriminalfall die Behörden.'],
};
export const LAGE_DAT = { Unglück: 'dem Unglück', 'Schweres Unglück': 'dem schweren Unglück', Katastrophe: 'der Katastrophe', Konflikt: 'dem Konflikt', Gewalt: 'der Gewalt',
  Zuspitzung: 'der Zuspitzung', Kriminalfall: 'dem Kriminalfall', Verbrechen: 'dem Verbrechen' };

/** Rückfall: Branche ohne Unterthema (gut/schlecht für die Branche); k/w/b wie in den Branchenbausteinen */
export const BRANCHE_ALLG = {
  gut: {
    k: ['{Wer} {in} melden Rückenwind', 'Gute Nachrichten für {brancheAkk} {in}', 'Signal {in} beflügelt {werte}', '{In} läuft es für {brancheAkk}', 'Aufwind für {brancheAkk} {in}'],
    w: ['{In} gibt es gute Nachrichten für {brancheAkk}.', 'Die {wer} {in} blicken wieder zuversichtlicher nach vorn.', '{In} verbessern sich die Geschäfte {inBranche}.'],
    b: ['f:Auch Wiboriens {wer} dürften davon profitieren.', 'h:Für die {wer} {ortDat} ist das ein ermutigendes Zeichen.', 'Die Stimmung {inBranche} hellt sich auf.'],
  },
  schlecht: {
    k: ['{Wer} {in} unter Druck', 'Dämpfer für {brancheAkk} {in}', 'Signal {in} belastet {werte}', '{In} hakt es bei {brancheDat}', 'Gegenwind für {brancheAkk} {in}'],
    w: ['{In} gibt es schlechte Nachrichten für {brancheAkk}.', 'Die {wer} {in} blicken sorgenvoller nach vorn.', '{In} verschlechtern sich die Geschäfte {inBranche}.'],
    b: ['f:Auch Wiboriens {wer} dürften das zu spüren bekommen.', 'h:Für die {wer} {ortDat} ist das ein Warnsignal.', 'Die Stimmung {inBranche} trübt sich ein.'],
  },
};

/** Rückfall: nur Börsenstimmung */
export const STIMMUNG = {
  gut: {
    k: ['Gute Nachrichten für die Wirtschaft {in}', 'Zuversicht {in}: Anleger blicken nach vorn', 'Stimmung {in} hellt sich auf', 'Rückenwind {in} hebt die Laune der Anleger'],
    w: ['{In} gibt es gute Nachrichten für die Wirtschaft.', 'Die Stimmung {in} hat sich spürbar verbessert.'],
    b: ['Anleger in Wiborg schöpfen daraus Mut.', 'Die Börse Wiborien dürfte freundlich reagieren.', 'Das hebt die Stimmung auch in Wiborg.'],
    v: ['Händler in Wiborg rechnen mit steigenden Kursen auf breiter Front.'],
  },
  schlecht: {
    k: ['Dämpfer für die Wirtschaft {in}', 'Sorgenfalten {in}: Anleger werden vorsichtig', 'Stimmung {in} trübt sich ein', 'Gegenwind {in} drückt die Laune der Anleger'],
    w: ['{In} gibt es schlechte Nachrichten für die Wirtschaft.', 'Die Stimmung {in} hat sich spürbar verschlechtert.'],
    b: ['Anleger in Wiborg werden vorsichtiger.', 'Die Börse Wiborien dürfte verhalten reagieren.', 'Das drückt die Stimmung auch in Wiborg.'],
    v: ['Händler in Wiborg rechnen mit einem nervösen Handel.'],
  },
};
