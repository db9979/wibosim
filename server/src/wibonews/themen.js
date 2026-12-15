// Unterthemen der Wiborien-Fassung (wibonews.js): Erkennung aus der echten Schlagzeile – nur Eingabe, nie Ausgabe.
//
// Jede übertragene Meldung bekommt einen Fall {sub, dir, dom}: sub = Unterthema (Stahl, Streik, Anleiherenditen …),
// dir = 'up'|'down', dom = betroffene Branche als Unterthema (beim Streik etwa „luftfahrt“). Die Wörter der echten Welt
// (Firmen, Länder, Gewerkschaften) dienen nur der Zuordnung und erscheinen nie in einer Fassung.
//
// Arten von Unterthemen:
//   ereignis – Streik, Cyberangriff, Insolvenz, Übernahme, Wetterextrem, Stellenabbau, Geschäftszahlen: brauchen eine Branche (dom)
//   politik  – Notenbank-Personal und Ausblick, Staatshaushalt, Steuern, Wahlen mit Wirtschaftsbezug
//   markt    – Anleiherenditen, Wechselkurse, Börsenrekorde und Kursstürze
//   branche  – Stahl, Autos, Chips … (zugleich die möglichen dom)
//   makro    – Themen des Regelwerks (newsanalysis.js): Öl, Gas, Zinsen, Teuerung, Gold, Krisen, Zölle, Arbeitsmarkt, Konjunktur, Krypto, Lieferketten
// Richtung: mode 'gut' (up = gute Nachricht für die Branche) oder 'stand' (up = Preis, Rendite, Kurs, Steuer steigt).

const W = (src) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${src})`, 'iu');
const E = '(?![\\p{L}])';   // Wortende

/**
 * Unterthemen. sek: Branche der Spielwelt (world.js SECTORS) · firmen: Spielfirmen, die genannt werden dürfen ·
 * akteur: [Einzahl, Geschlecht, Mehrzahl] für Ereignisse („ein großer Autobauer“) · reg: Region in Wiborien (geodata.js) ·
 * pol: Wirkung von „up“ auf die Börsenstimmung (+1/−1) · topic: Thema des Regelwerks für die Richtung (mit inv: umgekehrt)
 */
export const SUBS = {
  // ------------------------------------------------------------ Branchen
  stahl: { art: 'branche', label: 'Stahl', mode: 'gut', sek: 'industry', reg: 'kesselbach', firmen: ['STHL', 'BAUW'], akteur: ['Stahlkonzern', 'm', 'Stahlkonzerne'], pol: 1 },
  auto: { art: 'branche', label: 'Autos und E-Mobilität', mode: 'gut', sek: 'auto', reg: 'kesselbach', firmen: ['VOLT', 'ZULF', 'RADL', 'NRLN'], akteur: ['Autobauer', 'm', 'Autobauer'], pol: 1 },
  chips: { art: 'branche', label: 'Chips und Halbleiter', mode: 'gut', sek: 'tech', reg: 'wiborg', firmen: ['NVLT', 'SNSR'], akteur: ['Chiphersteller', 'm', 'Chiphersteller'], pol: 1 },
  software: { art: 'branche', label: 'Software und KI', mode: 'gut', sek: 'tech', reg: 'wiborg', firmen: ['QBIT', 'BSTX', 'PIXL', 'NVLT'], akteur: ['Softwarekonzern', 'm', 'Softwarekonzerne'], pol: 1 },
  telekom: { art: 'branche', label: 'Telekommunikation', mode: 'gut', sek: 'telecom', reg: 'wiborg', firmen: ['WBTK', 'WLLE', 'GLSF'], akteur: ['Netzbetreiber', 'm', 'Netzbetreiber'], pol: 1 },
  agrar: { art: 'branche', label: 'Agrar und Ernte', mode: 'gut', sek: 'materials', reg: 'rotenmoor', firmen: ['FLDK', 'KALI', 'BRAU'], akteur: ['Agrarkonzern', 'm', 'Agrarkonzerne'], pol: 1 },
  lebensmittel: { art: 'branche', label: 'Lebensmittelpreise', mode: 'stand', sek: 'consumer', reg: 'talheim', firmen: ['KRMA', 'BRAU'], akteur: ['Lebensmittelhersteller', 'm', 'Lebensmittelhersteller'], pol: -1, topic: 'inflation' },
  tourismus: { art: 'branche', label: 'Tourismus', mode: 'gut', sek: 'consumer', reg: 'oberwald', firmen: ['GPFL', 'KRMA', 'LFTX'], akteur: ['Reiseveranstalter', 'm', 'Reiseveranstalter'], pol: 1 },
  luftfahrt: { art: 'branche', label: 'Luftfahrt', mode: 'gut', sek: 'logistics', reg: 'wiborg', firmen: ['LFTX', 'ORBT'], akteur: ['Fluggesellschaft', 'f', 'Fluggesellschaften'], pol: 1, werte: 'Luftfahrtwerte' },
  schifffahrt: { art: 'branche', label: 'Schifffahrt und Häfen', mode: 'gut', sek: 'logistics', reg: 'nordhafen', firmen: ['FRHT', 'KRFT', 'BDWF'], akteur: ['Reederei', 'f', 'Reedereien'], pol: 1 },
  bahn: { art: 'branche', label: 'Bahn und Logistik', mode: 'gut', sek: 'logistics', reg: 'nordhafen', firmen: ['FRHT', 'PKTB', 'HALW', 'KRFT'], akteur: ['Logistikkonzern', 'm', 'Logistikkonzerne'], pol: 1 },
  bau: { art: 'branche', label: 'Immobilien und Bau', mode: 'gut', sek: 'realestate', reg: 'wiborg', firmen: ['WOHN', 'QRTR', 'BAUW', 'MOEB', 'HALW'], akteur: ['Immobilienkonzern', 'm', 'Immobilienkonzerne'], pol: 1 },
  banken: { art: 'branche', label: 'Banken und Kreditvergabe', mode: 'gut', sek: 'banks', reg: 'wiborg', firmen: ['RHBK', 'MSBK', 'FNTX'], akteur: ['Geldhaus', 'n', 'Geldhäuser'], pol: 1 },
  versicherung: { art: 'branche', label: 'Versicherungen', mode: 'gut', sek: 'banks', reg: 'wiborg', firmen: ['HNSA'], akteur: ['Versicherer', 'm', 'Versicherer'], pol: 1, wer: 'Versicherer', werte: 'Versicherungswerte' },
  ruestung: { art: 'branche', label: 'Rüstung', mode: 'gut', sek: 'defense', reg: 'nordhafen', firmen: ['AEGS', 'ORBT', 'BDWF'], akteur: ['Rüstungskonzern', 'm', 'Rüstungskonzerne'], pol: 0 },
  pharma: { art: 'branche', label: 'Pharma und Zulassungen', mode: 'gut', sek: 'pharma', reg: 'talheim', firmen: ['MEDX', 'BIOV', 'VITA', 'ZLPF'], akteur: ['Pharmakonzern', 'm', 'Pharmakonzerne'], pol: 1 },
  kliniken: { art: 'branche', label: 'Kliniken und Pflege', mode: 'gut', sek: 'health', reg: 'talheim', firmen: ['HLWK', 'PFLG', 'FNMD', 'OSTE'], akteur: ['Klinikbetreiber', 'm', 'Klinikbetreiber'], pol: 1 },
  chemie: { art: 'branche', label: 'Chemie', mode: 'gut', sek: 'materials', reg: 'kesselbach', firmen: ['CHMX', 'LACK', 'SLBR', 'FLDK'], akteur: ['Chemiekonzern', 'm', 'Chemiekonzerne'], pol: 1 },
  strom: { art: 'branche', label: 'Energie und Strompreis', mode: 'stand', sek: 'utilities', reg: 'oberwald', firmen: ['HLIO', 'STWK', 'WMNT'], akteur: ['Energieversorger', 'm', 'Energieversorger'], pol: -1 },
  erneuerbare: { art: 'branche', label: 'Erneuerbare Energien', mode: 'gut', sek: 'energy', reg: 'rotenmoor', firmen: ['NRDW', 'GRNH', 'HLIO'], akteur: ['Ökostromanbieter', 'm', 'Ökostromanbieter'], pol: 1 },
  rohstoffe: { art: 'branche', label: 'Rohstoffe und Metalle', mode: 'stand', sek: 'materials', reg: 'kesselbach', firmen: ['KALI', 'STHL', 'CHMX'], akteur: ['Bergbaukonzern', 'm', 'Bergbaukonzerne'], pol: -1 },
  handel: { art: 'branche', label: 'Einzelhandel und Konsum', mode: 'gut', sek: 'consumer', reg: 'talheim', firmen: ['KRMA', 'MOEB', 'GPFL', 'PKTB'], akteur: ['Handelskonzern', 'm', 'Handelskonzerne'], pol: 1 },
  medien: { art: 'branche', label: 'Medien', mode: 'gut', sek: 'media', reg: 'wiborg', firmen: ['AURM', 'STRM', 'ABST', 'VRLG'], akteur: ['Medienkonzern', 'm', 'Medienkonzerne'], pol: 1 },
  // ------------------------------------------------------------ Ereignisse (Branche aus dom)
  streik: { art: 'ereignis', label: 'Streiks und Tarifabschlüsse', mode: 'gut', pol: 1 },
  cyber: { art: 'ereignis', label: 'Cyberangriffe auf Firmen', mode: 'gut', pol: 1, firmen: ['BSTX'] },
  insolvenz: { art: 'ereignis', label: 'Insolvenzen', mode: 'gut', pol: 1 },
  fusion: { art: 'ereignis', label: 'Fusionen und Übernahmen', mode: 'gut', pol: 1 },
  wetter: { art: 'ereignis', label: 'Wetterextreme', mode: 'gut', pol: 1 },
  jobs: { art: 'ereignis', label: 'Stellenabbau und Werksschließungen', mode: 'gut', pol: 1 },
  bilanz: { art: 'ereignis', label: 'Geschäftszahlen und Prognosen', mode: 'gut', pol: 1 },
  // ------------------------------------------------------------ Politik
  notenbank: { art: 'politik', label: 'Notenbank-Personal und Ausblick', mode: 'stand', sek: 'banks', reg: 'wiborg', firmen: ['RHBK', 'MSBK', 'WOHN'], pol: -1, topic: 'rates' },
  haushalt: { art: 'politik', label: 'Staatshaushalt und Schulden', mode: 'gut', sek: 'industry', reg: 'wiborg', firmen: ['BAUW', 'AEGS', 'RHBK'], pol: 1 },
  steuern: { art: 'politik', label: 'Steuern', mode: 'stand', sek: 'consumer', reg: 'wiborg', firmen: ['KRMA', 'RHBK'], pol: -1 },
  wahl: { art: 'politik', label: 'Wahlen und Regierungsbildung', mode: 'gut', reg: 'wiborg', firmen: ['RHBK', 'HNSA'], pol: 1 },
  // ------------------------------------------------------------ Märkte
  anleihen: { art: 'markt', label: 'Anleiherenditen', mode: 'stand', sek: 'banks', reg: 'wiborg', firmen: ['RHBK', 'HNSA', 'MSBK', 'WOHN'], pol: -1, topic: 'rates' },
  waehrung: { art: 'markt', label: 'Wechselkurse', mode: 'stand', sek: 'industry', reg: 'kesselbach', firmen: ['VOLT', 'STHL', 'CHMX', 'ZULF'], pol: 1, topic: 'usd' },
  boerse: { art: 'markt', label: 'Börsenrekorde und Kursstürze', mode: 'stand', reg: 'wiborg', firmen: [], pol: 1 },
  // ------------------------------------------------------------ Themen des Regelwerks
  oil: { art: 'makro', label: 'Ölpreis', mode: 'stand', sek: 'energy', reg: 'nordhafen', firmen: ['HLIO', 'FRHT', 'LFTX'], pol: -1, topic: 'oil' },
  gas: { art: 'makro', label: 'Gaspreis', mode: 'stand', sek: 'utilities', reg: 'kesselbach', firmen: ['STWK', 'CHMX', 'WMNT', 'HLIO'], pol: -1, topic: 'gas' },
  rates: { art: 'makro', label: 'Zinsen', mode: 'stand', sek: 'banks', reg: 'wiborg', firmen: ['WOHN', 'QRTR', 'RHBK', 'MSBK'], pol: -1, topic: 'rates' },
  inflation: { art: 'makro', label: 'Teuerung', mode: 'stand', sek: 'consumer', reg: 'talheim', firmen: ['KRMA', 'BRAU'], pol: -1, topic: 'inflation' },
  usd: { art: 'makro', label: 'Dollar', mode: 'stand', sek: 'industry', reg: 'kesselbach', firmen: ['VOLT', 'STHL', 'CHMX'], pol: 1, topic: 'usd' },
  gold: { art: 'makro', label: 'Goldpreis', mode: 'stand', reg: 'wiborg', firmen: [], pol: -1, topic: 'gold' },
  risk: { art: 'makro', label: 'Krisen und Spannungen', mode: 'stand', sek: 'defense', reg: 'wiborg', firmen: ['AEGS'], pol: -1, topic: 'risk' },
  tariffs: { art: 'makro', label: 'Zölle und Handelsstreit', mode: 'stand', sek: 'industry', reg: 'kesselbach', firmen: ['VOLT', 'ZULF', 'STHL', 'CHMX'], pol: -1, topic: 'tariffs' },
  labor: { art: 'makro', label: 'Arbeitsmarkt', mode: 'gut', reg: 'wiborg', firmen: [], pol: 1, topic: 'labor' },
  growth: { art: 'makro', label: 'Konjunktur', mode: 'gut', sek: 'industry', reg: 'kesselbach', firmen: ['STHL', 'VOLT', 'FRHT'], pol: 1, topic: 'growth' },
  crypto: { art: 'makro', label: 'Kryptowährungen', mode: 'stand', reg: 'wiborg', firmen: ['FNTX'], pol: 1, topic: 'crypto' },
  supply: { art: 'makro', label: 'Lieferketten', mode: 'stand', sek: 'industry', reg: 'kesselbach', firmen: ['VOLT', 'ZULF', 'SNSR', 'FRHT'], pol: -1, topic: 'supply' },
};
export const SUB_IDS = Object.keys(SUBS);

// ------------------------------------------------------------ Wortmuster (klein geschrieben, Wortanfang)
// Reihenfolge innerhalb einer Art = Vorrang. Muster mit d (+1/−1) legen die Richtung fest, solange das Regelwerk schweigt.
const P = (src, d = 0) => ({ re: W(src), d });
export const PATTERNS = {
  // Ereignisse
  cyber: [P(`cyber|hacker|ransomware|erpressersoftware|schadsoftware|datenleck|datendiebstahl|it-(?:ausfall|panne|störung|angriff)|it-sicherheitsvorfall`, -1)],
  insolvenz: [P(`insolven|pleite|zahlungsunfähig|gläubigerschutz|chapter 11|konkurs|schutzschirm|sanierungsverfahren|insolvenzantrag|abgewickelt|abwicklung|liquidation`, -1), P(`rettung|gerettet|investor gefunden|retter`, 1)],
  streik: [P(`\\p{L}*streik|arbeitskampf|ausstand|urabstimmung|arbeitsniederlegung`, -1),
    P(`tarifeinigung|tarifabschluss|einigung im tarif|tarifkompromiss|schlichtung|lohnplus|lohnerhöhung`, 1),
    P(`tarifstreit|tarifkonflikt|tarifverhandlung|tarifrunde|lohnforderung|gewerkschaft|ig metall|verdi${E}|gdl${E}|tarif`)],
  fusion: [P(`übernahm|übernimmt|übernommen|übernehmen${E}|spaltet .{0,30}ab${E}|verkauft .{0,30}(?:sparte|geschäft|tochter|beteiligung|netz)|verkauf (?:der|von|des)|fusion|fusionier|zusammenschluss|milliardendeal|megadeal|kaufangebot|bieterkampf|bieterwettstreit|aufkauf|kauft .{0,30}(?:konkurrent|rivale|sparte|hersteller|konzern|tochter)|börsengang|börsendebüt|abspaltung|aufspaltung|spin-?off|beteiligung an|steigt bei .{0,25} ein`)],
  jobs: [P(`stellenabbau|jobabbau|personalabbau|arbeitsplatzabbau|stellenstreichung|streich\\p{L}* .{0,30}(?:stellen|jobs|arbeitsplätze)|entlassungen|entlässt|kündigungswelle|werksschließung|werkschließung|schließ\\p{L}* .{0,25}werk|standortschließung|kurzarbeit|sparprogramm|abbau von .{0,20}stellen|baut .{0,30}(?:stellen|jobs|arbeitsplätze) ab|(?:stellen|jobs|arbeitsplätze) .{0,40}streich`, -1),
    P(`neue (?:stellen|jobs|arbeitsplätze)|stellt .{0,25}ein${E}|schafft .{0,20}(?:stellen|jobs|arbeitsplätze)|neues werk|neue fabrik|eröffnet .{0,20}werk`, 1)],
  wetter: [P(`dürre|trockenheit|hitzewelle|hitze${E}|spätfrost|frost${E}|frostschäden|hagel|unwetter|starkregen|niedrigwasser|kältewelle|kälteeinbruch|extremwetter|wetterextrem|hurrikan|wirbelsturm|taifun|monsun|el niño|la niña|sturmflut`, -1),
    P(`ende der dürre|regen bringt|ergiebiger regen`, 1)],
  bilanz: [P(`gewinnwarnung|verfehlt .{0,20}(?:prognose|erwartung|ziel)|senkt .{0,20}(?:prognose|renditeziel|gewinnziel|margenziel|ziel)|kassiert .{0,20}prognose|rote zahlen|verlustzone|milliardenverlust`, -1),
    P(`schwarze zahlen|erstmals (?:einen )?gewinn|rekordgewinn|rekordumsatz|gewinnsprung|hebt .{0,20}prognose|übertrifft|übertreffen|erhöht .{0,20}prognose|rekordergebnis|rekordquartal`, 1),
    P(`renditeziel|gewinnziel|prognose|quartal|quartalszahlen|jahreszahlen|bilanz|gewinn|umsatz|ergebnis|erwartungen|ausblick|dividende|halbjahr|geschäftsjahr|absatz`)],
  // Politik
  notenbank: [P(`notenbankchef|notenbank-chef|zentralbankchef|zentralbank-chef|notenbankpräsident|zentralbankpräsident|chef der notenbank|chef der zentralbank|chefin der|(?:fed|ezb|notenbank|zentralbank)-?(?:chef|präsident|direktor|vize|rat${E}|ratsmitglied|protokoll|gouverneur)|notenbanker|währungshüter|geldpolitische[rn]? ausblick|nachfolger|nachfolgerin|nominiert|unabhängigkeit der`)],
  haushalt: [P(`haushalt${E}|haushalts\\p{L}+|staatshaushalt|bundeshaushalt|etat${E}|schuldenbremse|neuverschuldung|staatsschulden|schuldenberg|schuldenobergrenze|schuldenstreit|defizit|sparpaket|sparkurs|investitionsprogramm|investitionspaket|konjunkturpaket|entlastungspaket|subvention|förderprogramm|staatsausgaben|steuereinnahmen|steuerschätzung|kreditwürdigkeit|herabgestuft|hochgestuft|herabstufung|stuft .{0,30}(?:herab|hoch)${E}|bonitätsnote|staatspleite|sondervermögen|rettungspaket|hilfspaket`)],
  steuern: [P(`steuersenkung|steuerentlastung|steuer(?:n)? sinken|senkt .{0,20}steuer|steuererleichterung|steuerbonus|steuerrabatt`, -1),
    P(`steuererhöhung|übergewinnsteuer|digitalsteuer|neue steuer|erhöht .{0,20}steuer|reichensteuer|vermögensteuer`, 1),
    P(`mehrwertsteuer|unternehmensteuer|unternehmenssteuer|körperschaftsteuer|einkommensteuer|stromsteuer|steuerreform|steuerpläne|steuersätze|steuerlast|co2-(?:preis|abgabe|steuer)|steuer${E}|steuern${E}`)],
  wahl: [P(`regierung stürzt|regierungssturz|sturz der regierung|wahl${E}|wahlen${E}|wahlsieg|wahlausgang|wahlergebnis|regierungsbildung|koalitionsverhandlung|koalitionsgespräch|regierungskrise|neuwahl|misstrauensvotum|präsidentschaftswahl|parlamentswahl|stichwahl|regierungschef|premierminister|regierung zerbricht|koalitionsbruch|koalition zerbricht|shutdown|haushaltssperre|amtsantritt|vereidigt`)],
  // Märkte
  anleihen: [P(`anleihe|staatsanleihe|bundesanleihe|rendite(?!ziel)|renditen|bonds?${E}|treasur|anleihemarkt|anleihenmarkt|risikoaufschlag|zinsaufschlag|spread|anleihekäufe|bund-future`)],
  waehrung: [P(`wechselkurs|devisen|währung|abwertung|aufwertung|yen${E}|yuan|renminbi|pfund${E}|franken${E}|lira${E}|rubel|euro (?:fällt|steigt|legt|gibt|sinkt|schwächelt|klettert|auf|unter|über|rutscht)|eurokurs|dollar (?:fällt|steigt|legt|gibt|sinkt|schwächelt|klettert|auf|unter|rutscht)|dollarkurs`)],
  gas: [P(`(?:gasspeicher|speicher|gasversorgung)\\p{L}* .{0,30}(?:voll|gefüllt|randvoll)|(?:voll|gefüllt)\\p{L}* gasspeicher`, -1), P(`gasmangel|gasknappheit|gasnotstand`, 1)],
  boerse: [P(`kurssturz|kursrutsch|kurseinbruch|börsencrash|crash${E}|ausverkauf|börsenbeben|schwarzer (?:montag|freitag)`, -1),
    P(`rekordjagd|allzeithoch|börsenrally|rally${E}|rekordhoch|rekordstand`, 1),
    P(`dax${E}|mdax|dow jones|dow${E}|nasdaq|s&p|nikkei|hang seng|ftse|cac${E}|stoxx|leitindex|wall street|börse${E}|börsen${E}|aktienmarkt|aktienmärkte|aktienkurse|weltbörsen`)],
  // Branchen
  luftfahrt: [P(`luftfahrt|airline|fluggesellschaft|flughafen|flughäfen|flugverkehr|flugzeug|flugbegleiter|piloten|flüge${E}|flug(?:ausfälle|streik|plan|ticket|preise|gäste|reise|sicherheit)|kerosin|luftverkehr|ferienflieger|billigflieger`)],
  schifffahrt: [P(`reederei|schifffahrt|containerschiff|containerschiffe|frachter|frachtschiff|tanker|hafen${E}|häfen|hafens|hafenstreik|hafenarbeiter|containerhafen|seefracht|frachtrate|containerrate|werft|werften|suezkanal|panamakanal|seeweg|roten meer|rotes meer|containerverkehr|binnenschiff`)],
  bahn: [P(`bahn${E}|bahnstreik|bahnverkehr|güterverkehr|güterbahn|schienen|zugverkehr|züge${E}|lokführer|logistik|spedition|paketdienst|pakete${E}|paketzustell|lkw|lastwagen|maut|lieferdienst|kurierdienst|logistiker`)],
  ruestung: [P(`rüstung|aufrüstung|verteidigungsausgaben|verteidigungsetat|verteidigungshaushalt|wehretat|bundeswehr|nato${E}|panzer|munition|kampfjet|militärausgaben|waffensystem|luftabwehr|fregatte|waffenlieferung|wehrhaushalt|drohnenabwehr|verteidigungsindustrie`)],
  versicherung: [P(`versicher|rückversicher|versicherungsschäden|schadenbilanz|versicherte schäden|policen`)],
  banken: [P(`(?!datenbank|werkbank|weltbank|notenbank|zentralbank|nationalbank|anklagebank|sitzbank|parkbank|förderbank|entwicklungsbank)\\p{L}*bank${E}|(?!notenbanken|zentralbanken)\\p{L}*banken${E}|kreditvergabe|kredite${E}|kreditinstitut|sparkasse|geldhaus|geldhäuser|bankenaufsicht|bankensektor|einlagen${E}|fintech|zahlungsdienst|kreditausfälle|kreditnachfrage|hypothek`)],
  stahl: [P(`stahl|rohstahl|edelstahl|baustahl|grüner stahl|hochofen|hochöfen|walzwerk|stahlkocher|hüttenwerk|stahlwerk`)],
  auto: [P(`autobauer|autobranche|autoindustrie|autohersteller|autokonzern|automarkt|autoabsatz|autozulieferer|autowerk|automobil|autos${E}|auto${E}|pkw|e-auto|elektroauto|elektromobil|e-mobil|verbrenner|neuzulassung|zulassungszahlen|ladesäule|ladenetz|batteriezell|batteriefabrik|fahrzeugbau|fahrzeuge${E}|zulieferer|rückruf`)],
  chips: [P(`(?:ki-?|mikro|speicher|computer)?chip(?!s?\\s+und\\s+dip)|halbleiter|\\p{L}+halbleiter|prozessor|wafer|chipfabrik|chipwerk|chipindustrie|chipkrise|chipmangel`)],
  software: [P(`software|\\p{L}+software|ki${E}|ki-|künstliche[rn]? intelligenz|cloud|rechenzentr|chatbot|sprachmodell|digitalkonzern|techkonzern|tech-konzern|techriese|tech-riese|big tech|internetkonzern|onlineplattform|plattform|suchmaschine|app${E}|apps${E}|videospiel|games-?branche|spielebranche`)],
  telekom: [P(`telekom|mobilfunk|glasfaser|breitband|5g${E}|funknetz|netzausbau|handynetz|telefonanbieter|frequenz|festnetz|telefonnetz`)],
  kliniken: [P(`klinik|krankenhaus|krankenhäuser|pflegeheim|pflegekräfte|pflegebranche|pflege${E}|krankenkasse|gesundheitswesen|gesundheitssystem|arztpraxen|ärzte${E}|medizintechnik|fallpauschal`)],
  pharma: [P(`pharma|medikament|arznei|impfstoff|zulassung${E}|zulassung für|wirkstoff|krebsmittel|krebsmedikament|zulassungsstudie|studiendaten|klinische studie|biotech|abnehmspritze|abnehmmittel|generika|patentschutz|arzneimittelbehörde|zulassungsbehörde|fda${E}|ema${E}`)],
  chemie: [P(`chemie|chemikalie|kunststoff|chemiepark|pfas|grundstoff|spezialchemie|lacke${E}|dünger|düngemittel`)],
  erneuerbare: [P(`erneuerbar|solar|photovoltaik|windkraft|windenergie|windpark|offshore-?wind|windrad|windräder|wasserstoff|elektrolyse|wärmepumpe|energiewende|ökostrom|batteriespeicher|stromspeicher`)],
  strom: [P(`strompreisbremse|preisbremse|industriestrompreis|stromsteuer sinkt|senkt .{0,20}stromsteuer`, -1), P(`strompreis|strom${E}|stroms${E}|stromkosten|stromnetz|stromversorg|stromverbrauch|stromrechnung|stromtarif|stromanbieter|energiepreis|energiekosten|energieversorger|netzentgelt|netzgebühr|kraftwerk|atomkraft|kernkraft|akw|kohlekraft|kohleausstieg|stromausfall|blackout|versorger${E}|stadtwerke`)],
  rohstoffe: [P(`exportstopp für (?:seltene|metall|rohstoff|lithium|gallium|germanium|graphit)|exportverbot für (?:seltene|metall|rohstoff)|ausfuhrbeschränkung|verknapp|knappheit`, 1), P(`rohstoff|kupfer|aluminium|nickel|lithium|zink${E}|eisenerz|seltene erden|metallpreis|industriemetall|metalle${E}|bergbau|kobalt|platin|palladium|silberpreis|silber${E}|kohlepreis|kohle${E}|kali${E}`)],
  agrar: [P(`ernte|landwirt|bauern${E}|bauernproteste|agrar|getreide|weizen|mais${E}|raps${E}|sojabohne|soja${E}|missernte|rekordernte|schweinepest|vogelgrippe|tierseuche|milchbauern|weinlese|obsternte|saatgut|pflanzenschutz`)],
  lebensmittel: [P(`lebensmittel|nahrungsmittel|supermarktpreise|butterpreis|butter${E}|milchpreis|kaffeepreis|kakaopreis|kakao${E}|kaffee${E}|schokolade|olivenöl|brotpreis|eierpreis|eier${E}|fleischpreis|gemüsepreis|zuckerpreis|speiseöl|lebensmittelpreis`)],
  tourismus: [P(`tourismus|touris|urlaub|reisebranche|reiseveranstalter|reisebüro|hotel|übernachtung|kreuzfahrt|buchungen|reisewelle|sommerreise|reiselust|gastgewerbe|gastronomie`)],
  bau: [P(`immobilie|wohnungsbau|wohnungsmarkt|wohnungen${E}|baubranche|bauindustrie|bauwirtschaft|baugenehmigung|neubau|hauspreise|häuserpreise|mieten${E}|miete${E}|mietpreis|bauzinsen|baukonzern|bauträger|projektentwickler|eigenheim|büroimmobilie|bauaufträge|baustoff|zement|baugewerbe|baukosten`)],
  medien: [P(`werbemarkt|werbeeinnahmen|werbeflaute|medienkonzern|medienhaus|streaming|fernsehsender|verlag|zeitungsverlag|rundfunk|privatsender|kinos${E}|filmstudio`)],
  handel: [P(`einzelhandel|einzelhändler|händler${E}|konsumklima|konsum${E}|kauflaune|kaufzurückhaltung|verbraucherstimmung|weihnachtsgeschäft|onlinehandel|onlinehändler|modekette|modehändler|modekonzern|warenhaus|kaufhaus|discounter|supermarkt|black friday|innenstädte|sportartikel|möbelhändler|baumarkt|verbraucher${E}|handelsverband`)],
};

// Bekannte Großunternehmen → Unterthema (Branche) und Region – nur Eingabe, die Namen erscheinen nie in einer Fassung
const FIRMS = [
  ['basf|covestro|evonik|lanxess|wacker|ineos|linde|dow chemical|brenntag|symrise', 'chemie', 'inland'],
  ['lufthansa|eurowings|condor', 'luftfahrt', 'inland'], ['ryanair|easyjet|air france|klm|british airways|iag|sas${E}|wizz', 'luftfahrt', 'europa'],
  ['airbus', 'luftfahrt', 'europa'], ['boeing|united airlines|american airlines|delta air', 'luftfahrt', 'usa'],
  ['thyssenkrupp|thyssen|salzgitter|dillinger', 'stahl', 'inland'], ['arcelor|voestalpine|tata steel', 'stahl', 'europa'], ['us steel|nucor', 'stahl', 'usa'], ['nippon steel|baosteel|posco', 'stahl', 'asien'],
  ['volkswagen|vw${E}|bmw|mercedes|porsche|audi|opel|daimler truck|traton|continental|schaeffler|zf${E}|bosch|hella|mahle', 'auto', 'inland'],
  ['tesla|general motors|ford${E}|stellantis|rivian', 'auto', 'usa'], ['renault|volvo|ferrari|fiat|peugeot', 'auto', 'europa'],
  ['toyota|honda|nissan|hyundai|kia${E}|byd|nio${E}|geely|xpeng|catl', 'auto', 'asien'],
  ['nvidia|intel${E}|amd${E}|qualcomm|micron|broadcom|globalfoundries', 'chips', 'usa'], ['tsmc|samsung|sk hynix|foxconn', 'chips', 'asien'],
  ['infineon|asml|stmicro|aixtron|siltronic|elmos', 'chips', 'europa'],
  ['sap${E}|teamviewer|software ag|nemetschek|delivery hero|hellofresh|celonis|aleph alpha', 'software', 'inland'],
  ['microsoft|google|alphabet|meta${E}|facebook|apple|openai|oracle|salesforce|ibm${E}|amazon web services|aws|nvidia-chef|x\\.ai|xai${E}|anthropic|tiktok|bytedance|uber|airbnb', 'software', 'usa'], ['netflix', 'medien', 'usa'],
  ['alibaba|tencent|baidu|huawei|xiaomi|softbank|sony|nintendo', 'software', 'asien'], ['ubisoft', 'software', 'europa'], ['spotify', 'medien', 'europa'],
  ['deutsche telekom|telekom|vodafone|telefónica|telefonica|1&1|o2${E}|freenet|united internet', 'telekom', 'inland'], ['t-mobile|verizon|at&t', 'telekom', 'usa'],
  ['bayer|merck|biontech|curevac|boehringer|stada|evotec|sartorius|qiagen', 'pharma', 'inland'], ['novartis|roche|novo nordisk|sanofi|astrazeneca|gsk${E}', 'pharma', 'europa'],
  ['pfizer|moderna|eli lilly|lilly${E}|johnson & johnson|abbvie|biogen|gilead', 'pharma', 'usa'],
  ['fresenius|helios|asklepios|rhön|siemens healthineers|drägerwerk|dräger|carl zeiss meditec', 'kliniken', 'inland'],
  ['eon${E}|e\\.on|rwe${E}|uniper|enbw|steag|leag|vattenfall', 'strom', 'inland'], ['edf${E}|engie|enel|iberdrola', 'strom', 'europa'],
  ['vestas|nordex|siemens energy|siemens gamesa|ørsted|orsted|sma solar|meyer burger|enercon', 'erneuerbare', 'europa'], ['first solar|plug power|enphase', 'erneuerbare', 'usa'],
  ['deutsche bank|commerzbank|dekabank|helaba|apobank|n26|sparkassen', 'banken', 'inland'],
  ['ubs${E}|credit suisse|hsbc|barclays|bnp|unicredit|santander|ing${E}|société générale|deutsche börse', 'banken', 'europa'],
  ['jpmorgan|jp morgan|goldman sachs|morgan stanley|citigroup|citi${E}|wells fargo|bank of america|silicon valley bank|blackrock|paypal|visa${E}|mastercard', 'banken', 'usa'],
  ['allianz|munich re|münchener rück|hannover rück|talanx|ergo${E}|axa${E}|generali|zurich|swiss re', 'versicherung', 'inland'],
  ['rheinmetall|hensoldt|renk${E}|knds|tkms|kmw|diehl', 'ruestung', 'inland'], ['lockheed|raytheon|northrop|general dynamics|palantir', 'ruestung', 'usa'],
  ['bae systems|thales|leonardo|saab${E}|kongsberg', 'ruestung', 'europa'],
  ['hapag-lloyd|hapag', 'schifffahrt', 'inland'], ['maersk|mærsk|msc${E}|cma cgm', 'schifffahrt', 'europa'], ['cosco|evergreen', 'schifffahrt', 'asien'],
  ['deutsche bahn|db cargo|dhl|deutsche post|hermes|dpd|kühne|kuehne|sixt', 'bahn', 'inland'], ['ups${E}|fedex', 'bahn', 'usa'],
  ['vonovia|leg immobilien|aroundtown|tag immobilien|adler group|signa|hochtief|bilfinger|heidelberg materials|strabag', 'bau', 'inland'], ['evergrande|country garden|vanke', 'bau', 'asien'],
  ['zalando|h&m|inditex|zara|aldi|lidl|edeka|rewe|metro${E}|ceconomy|mediamarkt|galeria|kaufhof|douglas|otto${E}|primark|ikea|hornbach|obi${E}|kik${E}|tchibo|esprit|gerry weber|takko|depot${E}', 'handel', 'inland'],
  ['adidas|puma', 'handel', 'inland'], ['varta|northvolt', 'auto', 'europa'], ['mars|kellogg|kraft heinz|mondelez', 'lebensmittel', 'usa'], ['nike|walmart|amazon|target${E}|costco|starbucks|mcdonald', 'handel', 'usa'], ['shein|temu|alibaba-tochter', 'handel', 'asien'],
  ['nestlé|nestle|unilever|danone|dr\\. oetker|südzucker|tönnies|müller milch|lindt', 'lebensmittel', 'europa'],
  ['tui${E}|booking|expedia|carnival|aida|fti${E}|thomas cook', 'tourismus', 'europa'],
  ['prosiebensat|rtl${E}|bertelsmann|axel springer|disney|warner|paramount|sky${E}', 'medien', 'inland'],
  ['glencore|rio tinto|bhp${E}|vale${E}|anglo american|freeport|aurubis|k\\+s|codelco|norilsk|albemarle', 'rohstoffe', 'welt'],
  ['shell|bp${E}|exxon|chevron|totalenergies|aramco|equinor|eni${E}|omv${E}', 'oil', 'welt'], ['gazprom|novatek', 'gas', 'europa'],
  ['siemens${E}|trumpf|kion|gea${E}|krones|dürr|jungheinrich|knorr-bremse|heidelberger druck|voith', 'industrie', 'inland'],
].map(([src, sub, region]) => ({ re: W(`(?:${src.replaceAll('${E}', E)})s?${E}`), sub, region }));

/** Attenuatoren: Wachstum, das schwächer ausfällt als gedacht, ist eine schlechte Nachricht („wächst schwächer“) */
const SOFTER = W(`lehnt .{0,50}ab${E}|abgelehnt|verweigert|(?:wächst|wachsen|wuchs|steigt|steigen|legt|legen|zieht|ziehen)\\s+(?:\\p{L}+\\s+){0,3}?(?:schwächer|langsamer|weniger|kaum|nur noch|geringer)|`
  + `weniger als erwartet|schwächer als erwartet|langsamer als erwartet|geringer als erwartet|niedriger als erwartet|hinter den erwartungen|bleibt hinter|bleiben hinter|`
  + `verfehlt|verfehlen|enttäusch|schwächelt|schwächeln|lahmt|stottert|stagniert|stagnieren|flaut ab|flauen ab|kühlt ab|kühlen ab`);
const NEG = /(?:^|\s)(?:kein|keine|keinen|keiner|nicht|ohne|kaum)\s+(?:\p{L}+\s+)?$/iu;
const REV = W(`abgesagt|abgewendet|abgewandt|zerstreut|dementiert|dementieren|bestreitet|verzichtet|ausgesetzt|vom tisch|beigelegt|beendet|vorbei|gebannt|aufgehoben|abgeblasen`);

// Gute und schlechte Wörter für Branchenmeldungen ohne klare Auswertung („verkauft weniger Autos“, „gewinnt Kunden“)
const GOOD = W(`überholt|überholen|\\p{L}*plus${E}|zieh\\p{L}* .{0,20}an${E}|\\p{L}*ausbau|voran${E}|wie nie${E}|gewinn${E}|bestellt|bestellung|schwarze zahlen|mehr${E}|erhöht|erhöhen|aufgestockt|stockt .{0,20}auf${E}|beschließt|beschlossen|verabschiedet|gewinnt|gewinnen|zuwachs|plus${E}|rekord|boom|boomt|übertrifft|übertreffen|wächst|wachsen|erholt|erholung|steigert|aufwind|rückenwind|hebt|anheb|gefragt|großauftrag|milliardenauftrag|auftrag${E}|aufträge${E}|investiert|investitionen|stärker|beschleunigt|durchbruch|ausbau|baut .{0,20}aus|erhält|genehmigt|zugelassen|zulassung|einig|einigung|erfolg|optimis|zuversicht|klettert|legt zu|steigt|steigen|höher|sprung|hellt sich auf|füllen sich|gut gefüllt|voll${E}`);
const BAD = W(`höhere schäden|mehr schäden|schadenlast|großschäden|mehr kapital|kapitalanforderung|kapitalpuffer|muss${E}|müssen${E}|lehnt .{0,50}ab${E}|abgelehnt|ablehnung|stock(?:en|t)${E}|verzögert|verschiebt|verschoben|auf eis|leidet|leiden${E}|\\p{L}*flaute|\\p{L}*mangel|fehlen${E}|fehlt${E}|nervös|stürzt|sturz${E}|herab|\\p{L}*minus${E}|weniger${E}|verliert|verlieren|verlust|minus${E}|einbruch|bricht|brechen|eingebrochen|schrumpft|schrumpfen|sinkt|sinken|fällt|fallen|rückgang|streicht|streichen|kürzt|kürzen|warnt|warnung|schwach|schwäche|krise|flaute|abschwung|probleme|engpass|ausfall|ausfälle|gestoppt|stoppt|stopp${E}|scheitert|gescheitert|verbot|verbietet|untersagt|blockiert|sorge|sorgen${E}|angst|druck${E}|teurer|belastet|belasten|drosselt|drosseln|absatzflaute|rote zahlen|pleite|abbau|schließt|schließung|rückruf|ruft .{0,25}zurück|lahm|chaos|ausfall`);
// Richtung eines Standes (Preis, Rendite, Kurs, Steuer)
const LEVEL_UP = W(`gewinnt|steigt|steigen|stieg|gestiegen|anstieg|klettert|klettern|zieht .{0,20}an${E}|ziehen .{0,20}an${E}|legt .{0,20}zu${E}|legen .{0,20}zu${E}|höher|höchst|hoch${E}|rekordhoch|allzeithoch|rekord|teurer|verteuer|springt|sprung|schießt|erhöht|erhöhen|erhöhung|anheb|hebt|plus${E}|gewinne${E}|rally|aufwärts|aufwertung|wertet auf|erholt|fester${E}|stark${E}|stärker|steigend`);
const LEVEL_DOWN = W(`verliert|verlieren|leichter${E}|tiefer${E}|sinkt|sinken|sank|gesunken|fällt|fallen|fiel|gefallen|rutscht|rutschen|gibt .{0,20}nach|geben .{0,20}nach|nachgegeben|niedriger|tief${E}|tiefst|tiefstand|rekordtief|billiger|verbillig|bricht .{0,20}ein|brechen .{0,20}ein|einbruch|sturz|stürzt|crash|absturz|senkt|senken|senkung|gesenkt|kürzt|minus${E}|verluste${E}|verlust|abwärts|abwertung|wertet ab|schwächer|schwach|schwächelt|entlastung|entlastet|ausverkauf|talfahrt`);

const low = (s) => String(s ?? '').toLowerCase();

/** Treffer eines Unterthemas: erste Fundstelle (Index) und Richtung des Musters (unter Beachtung von Verneinung und Umkehr) */
function hitOf(sub, t) {
  for (const p of PATTERNS[sub] ?? []) {
    const m = p.re.exec(t);
    if (!m) continue;
    let d = p.d;
    if (d) {
      const before = t.slice(Math.max(0, m.index - 24), m.index);
      const after = t.slice(m.index + m[0].length, m.index + m[0].length + 40).split(/[:;–—]|\s-\s/)[0];
      if (NEG.test(before) || REV.test(after) || /dementier|bestreit|verzicht/.test(before)) d = -d;
    }
    return { sub, at: m.index, d, word: m[0] };
  }
  return null;
}

/** Unterthema der Wörter einer Firma der echten Welt (nur Zuordnung) */
export function firmCue(title) {
  const t = low(title);
  let best = null;
  for (const f of FIRMS) {
    const m = f.re.exec(t);
    if (m && (!best || m.index < best.at)) best = { sub: f.sub === 'industrie' ? null : f.sub, sector: f.sub === 'industrie' ? 'industry' : null, region: f.region, at: m.index };
  }
  return best;
}

const ARTS = { ereignis: ['cyber', 'insolvenz', 'streik', 'fusion', 'jobs', 'wetter', 'bilanz'], politik: ['notenbank', 'haushalt', 'steuern', 'wahl'],
  markt: ['anleihen', 'waehrung', 'gas', 'boerse'],
  branche: ['luftfahrt', 'schifffahrt', 'bahn', 'ruestung', 'versicherung', 'banken', 'stahl', 'auto', 'chips', 'software', 'telekom', 'kliniken', 'pharma', 'chemie',
    'erneuerbare', 'strom', 'rohstoffe', 'agrar', 'lebensmittel', 'tourismus', 'bau', 'medien', 'handel'] };
const OWN_PRICE = ['lebensmittel', 'strom', 'rohstoffe'];
const OWN_PRICE_WORD = { strom: W(`strom|energiepreis|energiekosten|netzentgelt|netzgebühr|preisbremse`), lebensmittel: W(`\\p{L}*preis|teurer|billiger|kosten`),
  rohstoffe: W(`\\p{L}*preis|teurer|billiger|knapp`) };
const TARIFF_WORD = W(`\\p{L}*zoll|\\p{L}*zölle|handelsstreit|handelskrieg|handelskonflikt|handelsabkommen|freihandel|einfuhr`);
const BOERSE_WORD = W(`dax${E}|mdax|dow jones|dow${E}|nasdaq|s&p|nikkei|hang seng|ftse|cac${E}|stoxx|leitindex|wall street|börse|aktienmarkt|aktienmärkte|aktienkurse|weltbörsen|index${E}`);
const CB_WORD = W(`leitzins|notenbank|zentralbank|nationalbank|ezb${E}|fed${E}|währungshüter|zinsentscheid|geldpolitik|bank of`);
const PRICE_WORD = W(`\\p{L}*preis|\\p{L}*kosten|\\p{L}*tarif|\\p{L}*entgelt|\\p{L}*gebühr|\\p{L}*rechnung|teurer|billiger|günstiger|verteuer|verbillig|\\p{L}*steuer|abgabe|knapp|exportstopp|exportverbot|ausfuhr`);
/** Branchen der Spielwelt ohne eigenes Unterthema */
const SECTOR_WORDS = [[W(`maschinenbau|anlagenbau|industriekonzern|industrieproduktion|elektroindustrie|metallindustrie|metallbranche|metall- und elektro`), 'industry']];
const ECON_CUE = W(`börse|anleger|märkte${E}|markt${E}|wirtschaft|haushalt|schulden|zinsen|rendite|anleihe|währung|euro${E}|dollar|steuer|investor|kurse|aktien|konjunktur|zölle|zoll|handel|unternehmen|firmen|reform|sparkurs|staatsfinanzen|ratingagentur|banken|ölpreis|inflation`);

/**
 * Unterthema einer Originalschlagzeile. a: Auswertung (Themen, Stimmung, Branchen, Branchenwirkung) oder null.
 * → {sub, dir: 'up'|'down'|null, dom (Branchen-Unterthema oder null), sector (Spielbranche oder null), region (Hinweis aus Firmennamen oder null),
 *    via: 'ereignis'|'politik'|'markt'|'branche'|'makro'|'firma', econ: Wirtschaftsbezug (für Politik), soft (Abschwächer gefunden)}
 */
export function detect(title, a = null) {
  const t = low(title);
  const hits = {};
  for (const subs of Object.values(ARTS)) for (const s of subs) { const h = hitOf(s, t); if (h) hits[s] = h; }
  const fc = firmCue(title);
  // Branche (dom): aus dem Firmennamen, sonst der früheste Treffer der Branchenmuster („Bahnstreik“, „Hafenstreik“)
  const doms = ARTS.branche.filter((s) => hits[s]).sort((x, y) => hits[x].at - hits[y].at);
  let dom = fc?.sub && SUBS[fc.sub]?.art === 'branche' ? fc.sub : null;
  if (!dom && doms.length) dom = doms[0];
  const econ = ECON_CUE.test(t);
  const soft = SOFTER.test(t);
  const topics = { ...(a?.topics ?? {}) };
  let top = Object.entries(topics).filter(([k, v]) => SUBS[k] && Math.abs(Number(v) || 0) >= 0.1).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))[0] ?? null;
  // Notenbank erhöht die Zinsen, der Dollar folgt: das Thema sind die Zinsen
  if (top?.[0] === 'usd' && Math.abs(Number(topics.rates) || 0) >= 0.15 && !hits.waehrung) top = ['rates', topics.rates];
  const sectorWord = SECTOR_WORDS.find(([re]) => re.test(t))?.[1] ?? null;
  const out = (sub, via) => ({ sub, via, dom: sub === dom ? (SUBS[sub].art === 'branche' ? sub : null) : dom, region: fc?.region ?? null, econ, soft, hit: hits[sub] ?? null,
    sector: SUBS[dom]?.sek ?? fc?.sector ?? sectorWord ?? null });
  // 1. Ereignisse (Streik, Cyberangriff, Insolvenz, Übernahme, Stellenabbau, Wetter, Geschäftszahlen)
  const named = !!(dom || fc || sectorWord);
  const ev = ARTS.ereignis.find((s) => hits[s] && !(s === 'bilanz' && !named) && !(s === 'jobs' && !named) && !(s === 'wetter' && !dom && !hits.wetter.d)
    && !(s === 'fusion' && !named && !econ));
  // Wetter ohne Branche: Ernte (Dürre, Frost, Hagel) oder Energie (Hitze, Kälte) oder Binnenschifffahrt (Niedrigwasser)
  if (ev === 'wetter' && !dom) {
    const w = hits.wetter.word;
    dom = /niedrigwasser/.test(w) ? 'schifffahrt' : /hitze|kälte/.test(w) ? 'strom' : 'agrar';
  }
  // Zinsen, Ölpreis & Co. mit deutlichem Ausschlag gehen schwachen Ereignissen (Zahlen, Übernahmen) vor – außer die Branche hat
  // eigene Preise („Strompreise sinken“), die Frachtraten sind gemeint oder von Zöllen ist gar nicht die Rede
  let strongMacro = top && Math.abs(top[1]) >= 0.3 && ['oil', 'gas', 'tariffs', 'supply', 'crypto', 'gold'].includes(top[0]);
  if (strongMacro && dom && ((OWN_PRICE.includes(dom) && ['gas', 'oil'].includes(top[0]) && OWN_PRICE_WORD[dom].test(t))
    || (top[0] === 'supply' && dom === 'schifffahrt') || (top[0] === 'tariffs' && !TARIFF_WORD.test(t)))) { strongMacro = false; top = null; }
  if (ev && !(strongMacro && ['bilanz', 'fusion', 'jobs'].includes(ev))) return finish(out(ev, 'ereignis'), title, a);
  if (strongMacro) return finish(out(top[0], 'makro'), title, a);
  // 2. Politik mit Wirtschaftsbezug (Wahlen nur mit Wirtschaftswort)
  const pol = ARTS.politik.find((s) => hits[s] && (s !== 'wahl' || econ));
  if (pol) return finish(out(pol, 'politik'), title, a);
  // 3. Märkte: Anleiherenditen, Wechselkurse (auch über das Thema Dollar), Börsenrekorde und -stürze (nur mit Börsenwort, wenn eine
  //    Branche genannt ist: „Kakaopreis auf Rekordhoch“ ist keine Börsenmeldung)
  if (hits.boerse && dom && !BOERSE_WORD.test(t)) delete hits.boerse;
  const mk = ARTS.markt.find((s) => hits[s]) ?? (top?.[0] === 'usd' ? 'waehrung' : null);
  if (mk && !(mk === 'boerse' && dom && !hits.boerse.d && !BOERSE_WORD.test(t))) return finish(out(mk, 'markt'), title, a);
  // 4. Branchen mit eigenen Preisen gehen dem allgemeinen Thema vor („Strompreise steigen“, „Lebensmittelpreise steigen“)
  if (dom && OWN_PRICE.includes(dom) && (!top || ['inflation', 'gas', 'oil'].includes(top[0]))) return finish(out(dom, 'branche'), title, a);
  // 5. Themen des Regelwerks – Konjunktur, Arbeitsmarkt, Krisen und Zinsen ohne Notenbank weichen einer genannten Branche
  const yieldDom = dom && top && (['growth', 'labor', 'risk'].includes(top[0]) || (top[0] === 'rates' && !CB_WORD.test(t)) || (top[0] === 'tariffs' && !TARIFF_WORD.test(t)));
  if (top && !yieldDom) return finish(out(top[0], 'makro'), title, a);
  // 6. Branche (Wortmuster oder Firmenname)
  if (dom) return finish(out(dom, fc?.sub === dom ? 'firma' : 'branche'), title, a);
  // 7. nur eine Branche der Spielwelt (Firmenname ohne Unterthema, „Maschinenbauer“): Richtung aus den Wortlisten
  const sector = fc?.sector ?? sectorWord ?? null;
  const r = { sub: null, via: sector ? 'sektor' : null, dom: null, region: fc?.region ?? null, econ, soft, hit: null, sector, dir: null };
  if (sector) r.dir = goodBad(t, soft, a, sector);
  return r;
}

/** Richtung aus Abschwächern, Auswertung und Wortlisten (gute Nachricht = up) */
function goodBad(t, soft, a, sector) {
  if (soft && !/rekord|übertr/.test(t)) return 'down';
  const si = Number(a?.sectorImpact?.[sector]);
  const v = Number.isFinite(si) && Math.abs(si) >= 0.1 ? si : Number(a?.sentiment) || 0;
  if (Math.abs(v) >= 0.15) return v > 0 ? 'up' : 'down';
  const g = GOOD.exec(t), b = BAD.exec(t);
  if (g && b) return g.index < b.index && !NEG.test(t.slice(0, g.index)) ? 'up' : 'down';
  if (g) return NEG.test(t.slice(Math.max(0, g.index - 24), g.index)) ? 'down' : 'up';
  if (b) return NEG.test(t.slice(Math.max(0, b.index - 24), b.index)) ? 'up' : 'down';
  if (Math.abs(v) >= 0.05) return v > 0 ? 'up' : 'down';
  return null;
}

/** Richtung ergänzen */
function finish(r, title, a) {
  r.dir = r.sub ? dirOf(r, title, a) : null;
  return r;
}

/**
 * Richtung eines Falls. Reihenfolge: Abschwächer bei Wachstum („wächst schwächer“) → Thema des Regelwerks (Stand-Themen) →
 * Stimmung bzw. Branchenwirkung des Regelwerks (Branchen und Ereignisse) → Richtung des Musters → eigene Wortlisten.
 */
export function dirOf(r, title, a) {
  const S = SUBS[r.sub];
  const t = low(title);
  const s = Number(a?.sentiment) || 0;
  const si = r.sector ? Number(a?.sectorImpact?.[r.sector]) : NaN;
  const topic = S.topic ? Number(a?.topics?.[S.topic]) || 0 : 0;
  const sign = (x) => (x > 0 ? 'up' : 'down');
  // Geplatzte oder untersagte Übernahmen und abgesagte Börsengänge: keine Fantasie, eher Enttäuschung
  if (r.sub === 'fusion' && /geplatzt|scheiter|abgesagt|abgeblasen|untersagt|verbiete|verboten|gestoppt|zurückgezogen|auf eis/.test(t)) return 'down';
  if (S.mode === 'stand') {
    // Notenbank: Warnung vor Zinssenkungen ist ein härterer Ton; Personal ohne Richtung bleibt ohne Richtung
    if (r.sub === 'notenbank' || r.sub === 'rates') {
      if (/warn\p{L}* vor .{0,40}(?:zinssenkung|lockerung)|gegen .{0,20}zinssenkung/u.test(t)) return 'up';
      if (/warn\p{L}* vor .{0,40}(?:zinserhöhung|straffung)|gegen .{0,20}zinserhöhung/u.test(t)) return 'down';
      if (r.sub === 'notenbank' && Math.abs(topic) < 0.1 && !r.hit?.d && !LEVEL_UP.test(t) && !LEVEL_DOWN.test(t) && !/zins/.test(t)) return null;
    }
    // Branchen mit eigenen Preisen: ohne Preiswort ist nicht der Preis gemeint („RWE baut Kohlekraftwerke ab“)
    if (OWN_PRICE.includes(r.sub) && !r.hit?.d && !PRICE_WORD.test(t)) return null;
    if (r.sub === 'waehrung') {
      // up = fremde Währungen stärker (Rückenwind für Exporteure): Dollar steigt, Euro fällt
      const eu = /euro (?:fällt|sinkt|gibt|rutscht|schwächelt|verliert|unter)|euro .{0,20}(?:tief|schwach)/.test(t) ? -1 : /euro (?:steigt|legt|klettert|über|gewinnt)|euro .{0,20}(?:hoch|stark)/.test(t) ? 1 : 0;
      if (eu) return eu < 0 ? 'up' : 'down';
      if (Math.abs(topic) >= 0.1) return sign(topic);
      if (LEVEL_UP.test(t) !== LEVEL_DOWN.test(t)) return LEVEL_UP.test(t) ? 'up' : 'down';
      return s >= 0 ? 'up' : 'down';
    }
    if (r.hit?.d) return r.hit.d > 0 ? 'up' : 'down';
    if (Math.abs(topic) >= 0.1) return sign(topic);
    const u = LEVEL_UP.exec(t), d = LEVEL_DOWN.exec(t);
    if (u && d) return u.index <= d.index ? (r.soft ? 'down' : 'up') : 'down';
    if (u) return r.soft && r.sub !== 'boerse' ? 'down' : 'up';
    if (d) return 'down';
    if (r.sub === 'boerse') return s >= 0 ? 'up' : 'down';
    // ohne Richtungswort: aus der Stimmung (bei Preisen gilt teurer = schlechter)
    return S.pol < 0 ? (s > 0 ? 'down' : 'up') : sign(s || 1);
  }
  // Kurse der Branche selbst („Rüstungsaktien fallen nach Friedensgesprächen“): die Kursrichtung zählt
  if (/aktien|papiere|kurse(?!\p{L})|werte(?!\p{L})/u.test(t)) {
    const u = LEVEL_UP.test(t), dn = LEVEL_DOWN.test(t);
    if (u !== dn) return u ? 'up' : 'down';
  }
  // Abschwächer: „Wirtschaft wächst schwächer“, „Umsatz steigt weniger als erwartet“, „verfehlt die Prognose“
  if (r.soft && !/rekord|übertr/.test(t)) return 'down';
  if (S.topic && Math.abs(topic) >= 0.1) return sign(topic);
  const v = Number.isFinite(si) && Math.abs(si) >= 0.1 ? si : s;
  if (Math.abs(v) >= 0.15) return sign(v);
  if (r.hit?.d) return r.hit.d > 0 ? 'up' : 'down';
  const g = GOOD.exec(t), b = BAD.exec(t);
  if (g && b) return g.index < b.index && !NEG.test(t.slice(0, g.index)) ? 'up' : 'down';
  if (g) return NEG.test(t.slice(Math.max(0, g.index - 24), g.index)) ? 'down' : 'up';
  if (b) return NEG.test(t.slice(Math.max(0, b.index - 24), b.index)) ? 'up' : 'down';
  if (Math.abs(v) >= 0.05) return sign(v);
  // Übernahmen, Börsengänge ohne Wertung: Fantasie für die Branche
  if (r.sub === 'fusion') return 'up';
  return null;
}
