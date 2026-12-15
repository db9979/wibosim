// Prüfsatz für die Nachrichtenbewertung ohne Sprachmodell (Gebiet A, Zusatz): handgeschriebene, neutral formulierte
// Schlagzeilen mit erwarteter Einordnung. Firmen und Personen sind erfunden; Länder kommen vor, Institutionen heißen
// allgemein („Notenbank“, „Behörde“). Der Satz wird nicht ins Spiel geladen – nur gebiet-a-nachrichten.test.js und
// scripts/offtext-check.mjs-ähnliche Messungen lesen ihn.
//
// MELDUNGEN (newsanalysis.js analyze): [Schlagzeile, Stimmung, { r: Region, t: Thema mit Richtung, s: Branche }]
//   Stimmung: '+' positiv, '-' negativ, '0' neutral bzw. nicht relevant, '+?' nicht negativ, '-?' nicht positiv, null = egal
//   t: 'oil+' = Thema Ölpreis steigt, 'rates-' = Zinsen sinken …; r: inland | europa | usa | asien | welt
// FIRMEN (npcrss.js scoreHeadline): [Schlagzeile, Art oder null, Band, Richtung?]
//   Band: 's' sicher, 'u' nicht sicher (Art passt oder fehlt), 'n' keine Art bzw. Band „nein“

export const MELDUNGEN = [
  // Öl und Gas
  ['Ölpreis steigt nach Förderkürzung der Exportländer', '-', { t: 'oil+', s: 'energy' }],
  ['Ölpreis fällt auf Jahrestief', '+', { t: 'oil-' }],
  ['Rohöl verbilligt sich deutlich', '+', { t: 'oil-' }],
  ['Gaspreis klettert auf Rekordhoch', '-', { t: 'gas+' }],
  ['Gasspeicher zu Beginn des Winters randvoll', '+', { t: 'gas-' }],
  ['Gaspreis gibt nach – Speicher füllen sich', '+', { t: 'gas-' }],
  ['Kein Gasmangel in Sicht: Versorger geben Entwarnung', '+', { t: 'gas-' }],
  ['Pipelinestörung treibt Erdgas nach oben', '-', { t: 'gas+' }],
  ['Flüssiggas-Lieferungen aus Katar nehmen zu', '+', { t: 'gas-', r: 'welt' }],
  ['Heizkosten sinken spürbar', '+', { t: 'gas-' }],
  ['Energiepreise ziehen wieder an', '-'],
  ['Ölförderung in der Nordsee steigt', '+', { t: 'oil-' }],
  ['Spritpreise fallen vor den Ferien', '+', { t: 'oil-' }],
  ['Gasversorgung gesichert: Speicherfüllstand steigt weiter', '+', { t: 'gas-' }],
  ['Gaslieferungen über Ostsee-Pipeline gestoppt', '-', { t: 'gas+' }],
  ['Gasnotstand ausgerufen', '-', { t: 'gas+' }],
  ['Regierung schließt Gasrationierung aus', '+?'],
  ['Gerüchte über Gaslieferstopp halten Markt in Atem', '-', { t: 'gas+' }],
  ['Norwegen erhöht Gasexporte nach Europa', '+', { t: 'gas-', r: 'europa' }],
  ['Chemiekonzern drosselt Produktion wegen hoher Gaspreise', '-', { s: 'materials' }],
  ['Ölembargo aufgehoben', '+', { t: 'oil-' }],
  ['Ölpreis steigt weiter – kein Ende in Sicht', '-', { t: 'oil+' }],
  ['Gasknappheit droht im Februar', '-', { t: 'gas+' }],
  ['Ölpreis gibt kräftig nach', '+', { t: 'oil-' }],
  ['Raffinerieausfall verteuert Heizöl', '-', { t: 'oil+' }],
  // Zinsen und Inflation
  ['Notenbank senkt Leitzins überraschend', '+', { t: 'rates-' }],
  ['Zentralbank erhöht Zinsen um einen halben Punkt', '-', { t: 'rates+' }],
  ['Notenbankchefin schließt weitere Zinserhöhungen aus', '+', { t: 'rates-' }],
  ['Bauzinsen steigen auf höchsten Stand seit Jahren', '-', { t: 'rates+', s: 'realestate' }],
  ['Renditen von Staatsanleihen fallen', '+', { t: 'rates-' }],
  ['Keine Zinssenkung vor dem Sommer', '-', { t: 'rates+' }],
  ['US-Notenbank strafft Geldpolitik', null, { r: 'usa', t: 'rates+' }],
  ['Notenbank in Japan hebt Zinsen an', '-?', { r: 'asien' }],
  ['Spekulationen über Zinssenkung beflügeln Börsen', '+'],
  ['Notenbank dementiert Bericht über baldige Zinserhöhung', '+?'],
  ['Notenbank: Zinserhöhung ist vom Tisch', '+', { t: 'rates-' }],
  ['Analysten rechnen nicht mit Zinssenkung', '-'],
  ['Inflation sinkt auf zwei Prozent', '+', { t: 'inflation-' }],
  ['Teuerung zieht kräftig an', '-', { t: 'inflation+' }],
  ['Verbraucherpreise steigen langsamer als erwartet', '+', { t: 'inflation-' }],
  ['Lebensmittelpreise ziehen wieder an', '-', { t: 'inflation+' }],
  ['Inflation bleibt hartnäckig hoch', '-', { t: 'inflation+' }],
  ['Rekordernte drückt Weizenpreise', '+', { t: 'inflation-' }],
  ['Inflation steigt nicht so stark wie befürchtet', '+'],
  ['Eurozone: Inflation steigt wieder', '-', { r: 'europa', t: 'inflation+' }],
  ['Argentinien: Inflation sinkt deutlich', '+', { r: 'welt' }],
  ['Brasilien senkt Leitzins', '+', { r: 'welt', t: 'rates-' }],
  ['Kanadas Notenbank senkt Zinsen', '+', { r: 'welt' }],
  ['Zinssenkung rückt näher', '+', { t: 'rates-' }],
  ['Notenbank hält Leitzins unverändert', '0'],
  // Dollar und Gold
  ['Dollar legt zum Euro deutlich zu', '0', { t: 'usd+' }],
  ['Goldpreis erreicht neues Rekordhoch', '0', { t: 'gold+' }],
  ['Euro wertet gegenüber dem Dollar ab', '0', { t: 'usd+' }],
  ['Goldpreis fällt nach Rekordlauf', '0', { t: 'gold-' }],
  // Krisen
  ['Waffenruhe im Grenzkonflikt hält', '+', { t: 'risk-' }],
  ['Konflikt eskaliert: Raketenangriffe auf Hafenstadt', '-', { t: 'risk+' }],
  ['Friedensgespräche gescheitert', '-', { t: 'risk+' }],
  ['Spannungen zwischen China und Taiwan nehmen zu', '-', { r: 'asien', t: 'risk+' }],
  ['Deeskalation im Nahen Osten beruhigt Anleger', '+', { r: 'welt', t: 'risk-' }],
  ['Putschversuch in Westafrika', '-', { r: 'welt', t: 'risk+' }],
  ['Militärs dementieren Truppenaufmarsch an der Grenze', '+?'],
  ['Kein Krieg in Sicht: Diplomaten sehen Entspannung', '+?'],
  ['Cyberangriff legt Netz eines Versorgers lahm', '-'],
  ['Keine Waffenruhe: Kämpfe gehen weiter', '-', { t: 'risk+' }],
  ['Gefahr eines Krieges gebannt', '+', { t: 'risk-' }],
  // Handel
  ['USA verhängen neue Zölle auf europäische Autos', '-', { r: 'europa', t: 'tariffs+', s: 'auto' }],
  ['Handelsabkommen mit Kanada unterzeichnet', '+', { t: 'tariffs-' }],
  ['Zollstreit beigelegt', '+', { t: 'tariffs-' }],
  ['Zollpause verlängert', '+', { t: 'tariffs-' }],
  ['China kündigt Exportverbot für seltene Erden an', '-', { r: 'asien', t: 'tariffs+' }],
  ['Gerüchte über neue Strafzölle erweisen sich als falsch', '+?'],
  ['USA setzen Zölle auf Stahl aus', '+', { r: 'usa', t: 'tariffs-' }],
  ['USA und China einigen sich im Handelsstreit', '+', { r: 'welt', t: 'tariffs-' }],
  ['Mexiko verhängt Zölle auf Stahlimporte', '-', { r: 'welt', t: 'tariffs+' }],
  ['Keine Einigung im Zollstreit', '-', { t: 'tariffs+' }],
  // Konjunktur und Arbeitsmarkt
  ['Wirtschaft wächst stärker als erwartet', '+', { t: 'growth+' }],
  ['Bruttoinlandsprodukt schrumpft zum zweiten Mal', '-', { t: 'growth-' }],
  ['Rezession abgewendet', '+'],
  ['Arbeitslosigkeit steigt auf höchsten Stand seit Jahren', '-', { t: 'labor-' }],
  ['Arbeitslosenquote sinkt überraschend', '+', { t: 'labor+' }],
  ['Geschäftsklima hellt sich auf', '+', { t: 'growth+' }],
  ['Auftragseingang der Industrie bricht ein', '-', { t: 'growth-', s: 'industry' }],
  ['Exporte legen kräftig zu', '+', { t: 'growth+' }],
  ['Einkaufsmanagerindex fällt unter Wachstumsschwelle', '-'],
  ['Konsumlaune trübt sich ein', '-', { t: 'growth-', s: 'consumer' }],
  ['Keine Rezession: Ökonomen heben Prognosen an', '+'],
  ['Aufschwung gerät ins Stocken', '-'],
  ['Kurzarbeit nimmt wieder zu', '-', { t: 'labor-' }],
  ['Beschäftigung erreicht Rekordhoch', '+', { t: 'labor+' }],
  ['Chinas Wirtschaft wächst langsamer', '-', { r: 'asien', t: 'growth-' }],
  ['US-Arbeitsmarkt schafft mehr Stellen als erwartet', '+', { r: 'usa', t: 'labor+' }],
  ['Indiens Konjunktur zieht an', '+', { r: 'asien', t: 'growth+' }],
  ['Frankreich: Industrieproduktion sinkt', '-', { r: 'europa', t: 'growth-' }],
  ['Japans Exporte steigen kräftig', '+', { r: 'asien' }],
  ['Wiborien: Arbeitslosigkeit auf Tiefstand', '+', { r: 'inland', t: 'labor+' }],
  ['Weltwirtschaft verliert an Schwung', '-', { r: 'welt' }],
  ['Südkorea meldet Exportrekord', '+', { r: 'asien' }],
  ['Polen: Wirtschaft wächst kräftig', '+', { r: 'europa' }],
  ['Großbritannien rutscht in die Rezession', '-', { r: 'europa' }],
  ['Australien: Arbeitsmarkt kühlt ab', '-', { r: 'welt', t: 'labor-' }],
  ['Konjunktur in Österreich erholt sich', '+', { r: 'europa' }],
  ['Regierung in Wiborien beschließt Entlastungspaket', '+', { r: 'inland' }],
  ['Geschäftsklima auf Tiefstand', '-', { t: 'growth-' }],
  ['Kein Aufschwung in Sicht', '-'],
  // Lieferketten
  ['Lieferengpässe bei Chips lösen sich auf', '+', { t: 'supply-' }],
  ['Frachtraten steigen drastisch', '-', { t: 'supply+', s: 'logistics' }],
  ['Hafenstreik legt Containerverkehr lahm', '-', { t: 'supply+' }],
  ['Suezkanal wieder frei – Schiffe passieren', '+', { t: 'supply-' }],
  ['Containerstau vor den Häfen löst sich auf', '+', { t: 'supply-' }],
  // Firmen und Branchen
  ['Autobauer meldet Rekordabsatz', '+', { s: 'auto' }],
  ['Chiphersteller hebt Prognose an', '+', { s: 'tech' }],
  ['Pharmakonzern erhält Zulassung für neues Medikament', '+', { s: 'pharma' }],
  ['Versicherer warnt vor Milliardenschäden durch Unwetter', '-', { s: 'banks' }],
  ['Einzelhändler meldet Insolvenz an', '-', { s: 'consumer' }],
  ['Stahlkonzern streicht 3000 Stellen', '-', { s: 'industry' }],
  ['Rüstungskonzern erhält Großauftrag', '+', { s: 'defense' }],
  ['Reederei verfehlt Gewinnziel', '-', { s: 'logistics' }],
  ['Bank senkt Gewinnprognose', '-', { s: 'banks' }],
  ['Telekomanbieter baut Glasfasernetz massiv aus', '+', { s: 'telecom' }],
  ['Medienhaus kämpft mit sinkenden Werbeeinnahmen', '-', { s: 'media' }],
  ['Stadtwerke senken Strompreise', '+', { s: 'utilities' }],
  ['Logistiker meldet Gewinnsprung', '+', { s: 'logistics' }],
  ['Klinikbetreiber rutscht in die Verlustzone', '-', { s: 'health' }],
  ['Softwarehaus dementiert Gewinnwarnung', '+?', { s: 'tech' }],
  ['Kein Stellenabbau bei Autozulieferer', '+', { s: 'auto' }],
  ['Hersteller ruft 200.000 Fahrzeuge zurück', '-', { s: 'auto' }],
  ['Pharmafirma scheitert mit Studie zu Krebsmedikament', '-', { s: 'pharma' }],
  ['Biotech-Firma erzielt Durchbruch bei Impfstoff', '+', { s: 'pharma' }],
  ['Bericht über Werksschließung dementiert', '+?'],
  ['Insolvenzgerüchte um Modekette zerstreut', '+?', { s: 'consumer' }],
  ['Streik bei der Bahn abgesagt', '+?'],
  ['Insider: Autobauer erwägt Stellenabbau', '-', { s: 'auto' }],
  ['Krise abgewendet: Bank erhält frisches Kapital', '+', { s: 'banks' }],
  ['Keine Einigung im Tarifstreit – Streiks drohen', '-'],
  ['Konzern verzichtet auf Werksschließung', '+?'],
  ['Taiwans Chipindustrie meldet Rekordumsatz', '+', { r: 'asien', s: 'tech' }],
  ['Singapur: Hafen meldet Rekordumschlag', '+', { r: 'asien' }],
  ['Immobilienpreise fallen weiter', null, { s: 'realestate' }],
  ['Indonesien: Vulkanausbruch legt Flughäfen lahm', null, { r: 'asien' }],
  ['Vietnam lockt Fabriken mit Steuervorteilen', null, { r: 'asien' }],
  ['Schweiz: Franken wertet kräftig auf', null, { r: 'europa' }],
  ['Maschinenbauer kämpft mit Auftragsflaute', '-', { s: 'industry' }],
  ['Solarfirma meldet Umsatzrekord', '+', { s: 'energy' }],
  // ohne Börsenbezug
  ['Stadtfest lockt Tausende Besucher an', '0'],
  ['Neues Museum für Landesgeschichte eröffnet', '0'],
  ['Fußballverein gewinnt Pokalfinale', '0'],
  ['Wetter: Sonniges Wochenende erwartet', '0'],
  ['Zoo freut sich über Nachwuchs bei den Pandas', '0'],
  ['Autorin liest aus neuem Roman', '0'],
  ['Orchester startet Tournee durch den Norden', '0'],
  ['Bürgermeisterin weiht neue Brücke ein', '0'],
  ['Schulen erhalten neue Tablets', '0'],
  ['Chor feiert hundertjähriges Bestehen', '0'],
];

export const FIRMEN = [
  ['Maschinenbauer Kessler senkt Jahresprognose', 'warning', 's', -1],
  ['Halvor Pharma kappt Umsatzziel nach schwachem Quartal', 'warning', 's', -1],
  ['Gewinnwarnung bei Ostwerk Chemie', 'warning', 's', -1],
  ['Versicherer Eibenhof kassiert Gewinnziel', 'warning', 's', -1],
  ['Regierung senkt Wachstumsprognose', null, 'n'],
  ['Institut kappt Konjunkturprognose für das Jahr', null, 'n'],
  ['Keine Gewinnwarnung trotz schwacher Nachfrage', null, 'n'],
  ['Software-Anbieter Klarsicht hebt Jahresprognose an', null, 'n'],
  ['Was Anleger zur Gewinnwarnung wissen sollten', 'warning', 'u'],
  ['Nach der Gewinnwarnung: Aktie von Ferrmann erholt sich', 'warning', 'u'],
  ['Softwarehaus Brakel dementiert Gewinnwarnung', null, 'n'],
  ['Autobauer Brennwald ruft 80.000 Fahrzeuge zurück', 'recall', 's', -1],
  ['Rückruf: Käsehersteller Almtal warnt vor Keimen', 'recall', 's', -1],
  ['Land ruft Botschafter zurück', null, 'n'],
  ['Kein Rückruf: Hersteller gibt Entwarnung für Bremsen', null, 'n'],
  ['Vorstandschef von Lindqvist Logistik tritt zurück', 'ceo', 's'],
  ['Konzernchefin von Sarnau Energie verlässt das Unternehmen', 'ceo', 's'],
  ['Neuer Vorstandschef bei Eibenhof Versicherung', 'ceo', 's'],
  ['Ministerin tritt zurück', null, 'n'],
  ['Trainer muss gehen', null, 'n'],
  ['Chefwechsel bei der Notenbank', 'ceo', 'u'],
  ['Gerüchte: Vorstandschefin von Arvena vor dem Abgang', 'ceo', 'u'],
  ['Konzernchef von Tellmark dementiert Rücktritt', null, 'n'],
  ['Halbleiterkonzern Veltrup übernimmt Rivalen für 2 Milliarden', 'acquisition', 's'],
  ['Mittelständler Hornbach & Sohn kauft Konkurrenten aus Dänemark', 'acquisition', 's'],
  ['Insider: Handelskette erwägt Übernahme von Rivalen', 'acquisition', 'u'],
  ['Übernahmegerüchte um Brauerei Selm dementiert', null, 'n'],
  ['Staat übernimmt Kosten für Bahnausbau', null, 'n'],
  ['Partei übernimmt Vorsitz im Ausschuss', null, 'n'],
  ['Gericht stoppt Übernahme von Kabelnetzbetreiber', 'acquisition', 'u'],
  ['Könnte Brennwald bald Zukäufe planen?', 'acquisition', 'u'],
  ['Stahlhersteller Grauberg streicht 1.200 Stellen', 'strategy', 's', -1],
  ['Sparprogramm bei Modekonzern Aldren', 'strategy', 's', -1],
  ['Bank Hollmer streicht Filialen und 800 Jobs', 'strategy', 's', -1],
  ['Chemiekonzern Ostwerk kündigt Restrukturierung an', 'strategy', 's', -1],
  ['Konzern dementiert Pläne für Stellenabbau', null, 'n'],
  ['Kein Stellenabbau bei Autozulieferer Ringel', null, 'n'],
  ['Werft Nordkap erhält Großauftrag über zwölf Fähren', 'contract', 's', 1],
  ['Rüstungsfirma Tellmark gewinnt Milliardenauftrag', 'contract', 's', 1],
  ['Zulieferer Ringel verliert wichtigen Großkunden', 'contract', 's', -1],
  ['Bauunternehmen Kranz erhält Zuschlag für Brückenbau', 'contract', 's', 1],
  ['Reederei Nordkap bestellt sechs Containerschiffe bei Werft', 'contract', 'u'],
  ['Pharmafirma Quellstein erhält Zulassung für Migränemittel', 'approval', 's', 1],
  ['Behörde verweigert Zulassung für Diabetesmittel von Arvena', 'approval', 's', -1],
  ['Medikament gegen Asthma von Quellstein zugelassen', 'approval', 's', 1],
  ['Elektronikhersteller Veltrup bringt neues Smartphone auf den Markt', 'product', 's', 1],
  ['Spielwarenhersteller Pirnau präsentiert neue Konsole', 'product', 's', 1],
  ['Minister stellt neue Strategie vor', null, 'n'],
  ['Konzern legt Quartalszahlen vor', null, 'n'],
  ['Stadtwerke schließen Freibad im Winter', null, 'n'],
  ['Fußballklub verpflichtet neuen Trainer', null, 'n'],
  ['Film über Gründerfamilie startet im Kino', null, 'n'],
  ['Pharmariese Halvor stellt Studienergebnisse vor', null, 'n'],
  ['Prognose bestätigt: Versandhändler hält an Zielen fest', null, 'n'],
];

// Kontrollsatz: nach den Regeländerungen geschrieben und nicht zum Abstimmen der Regeln benutzt (Maß für neue Schlagzeilen)
export const KONTROLLE = [
  ['Ölpreis zieht nach Lagerdaten an', '-', { t: 'oil+' }],
  ['Erdgas so billig wie seit Monaten nicht', '+'],
  ['Gasspeicher leeren sich schneller als geplant', '-', { t: 'gas+' }],
  ['Notenbank signalisiert Zinssenkung im Herbst', '+', { t: 'rates-' }],
  ['Zentralbank dementiert Pläne für Zinserhöhung', '+?'],
  ['Inflation fällt überraschend deutlich', '+', { t: 'inflation-' }],
  ['Preise für Lebensmittel steigen weiter', '-'],
  ['Waffenstillstand gebrochen – Kämpfe flammen auf', '-', { t: 'risk+' }],
  ['Grenzstreit zwischen Nachbarländern beigelegt', '+'],
  ['Regierung kündigt Strafzölle auf Stahlimporte an', '-', { t: 'tariffs+' }],
  ['Neues Freihandelsabkommen mit Asien in Kraft', '+', { t: 'tariffs-' }],
  ['Wirtschaft schrumpft im dritten Quartal', '-', { t: 'growth-' }],
  ['Exporte brechen ein', '-', { t: 'growth-' }],
  ['Zahl der Arbeitslosen sinkt', '+'],
  ['Industrie meldet volle Auftragsbücher', '+'],
  ['Thailand: Wirtschaft wächst kräftig', '+', { r: 'asien' }],
  ['Spanien senkt Steuern auf Energie', '+', { r: 'europa' }],
  ['Frachtkosten sinken deutlich', '+', { t: 'supply-' }],
  ['Chipmangel bremst Autobauer aus', '-', { s: 'auto' }],
  ['Versicherer meldet Rekordgewinn', '+', { s: 'banks' }],
  ['Modekette schließt fünfzig Filialen', '-'],
  ['Brauerei verzichtet auf Preiserhöhung', '+?'],
  ['Kein Streik: Tarifparteien einigen sich', '+'],
  ['Ministerin weist Berichte über Gasmangel zurück', '+?'],
  ['Konzertsaal öffnet nach Umbau wieder', '0'],
];
export const KONTROLLE_FIRMEN = [
  ['Gartenmöbelhersteller Linde & Kamp senkt Umsatzprognose', 'warning', 's', -1],
  ['Kaffeeröster Brunholt ruft Bohnenpackungen zurück', 'recall', 's', -1],
  ['Chefin von Werft Nordkap tritt überraschend zurück', 'ceo', 's'],
  ['Zementhersteller Grauberg schluckt Konkurrenten aus Polen', 'acquisition', 's'],
  ['Kein Verkauf: Familie behält Brauerei Selm', null, 'n'],
  ['Bahntechnikfirma Ostrail erhält Großauftrag für Züge', 'contract', 's', 1],
  ['Behörde lässt Schmerzmittel von Arvena zu', 'approval', 'u'],
  ['Reisekonzern Sonnwend streicht 400 Stellen', 'strategy', 's', -1],
  ['Fußballverein trennt sich von Sportchef', null, 'n'],
  ['Konzern Tellmark dementiert Verkauf der Sparte', null, 'n'],
];

const SIGN = { '+': (s) => s > 0.03, '-': (s) => s < -0.03, '0': (s) => Math.abs(s) <= 0.03, '+?': (s) => s >= -0.03, '-?': (s) => s <= 0.03 };

/**
 * Übereinstimmung messen. analyze = newsanalysis.analyze, score = npcrss.scoreHeadline.
 * → { meldungen: { n, ok, quote, felder: {stimmung, region, thema, branche} }, firmen: { n, ok, quote }, gesamt, fehler: [...] }
 */
export function pruefe({ analyze, score, meldungen = MELDUNGEN, firmen = FIRMEN }) {
  const fehler = [];
  const felder = { stimmung: [0, 0], region: [0, 0], thema: [0, 0], branche: [0, 0] };
  const zaehle = (k, ok) => { felder[k][0] += ok ? 1 : 0; felder[k][1]++; return ok; };
  let okM = 0;
  for (const [titel, st, x = {}] of meldungen) {
    const r = analyze(titel);
    const s = r.relevant === false ? 0 : r.sentiment;
    const teil = [];
    if (st !== null && !zaehle('stimmung', SIGN[st](s))) teil.push(`Stimmung ${s} statt ${st}`);
    if (x.r && !zaehle('region', r.region === x.r)) teil.push(`Region ${r.region} statt ${x.r}`);
    if (x.t) {
      const k = x.t.slice(0, -1), d = x.t.endsWith('+') ? 1 : -1;
      if (!zaehle('thema', Math.sign(r.topics?.[k] ?? 0) === d)) teil.push(`Thema ${JSON.stringify(r.topics)} statt ${x.t}`);
    }
    if (x.s && !zaehle('branche', (r.sectors ?? []).includes(x.s))) teil.push(`Branche ${(r.sectors ?? []).join(',') || '–'} statt ${x.s}`);
    if (teil.length) fehler.push(`${titel}: ${teil.join('; ')}`); else okM++;
  }
  let okF = 0;
  for (const [titel, kind, band, sign] of firmen) {
    const c = score(titel);
    let ok;
    if (band === 's') ok = c.kind === kind && c.band === 'sicher' && (sign === undefined || c.sign === sign);
    else if (band === 'u') ok = c.band !== 'sicher' && (c.kind === null || c.kind === kind);
    else ok = c.kind === null || c.band === 'nein';
    if (ok) okF++; else fehler.push(`${titel}: ${c.kind ?? '–'} ${c.band} ${c.score} (${c.flags.join(',')}) statt ${kind ?? '–'} ${band}`);
  }
  const q = (a, b) => (b ? Math.round((a / b) * 1000) / 1000 : 1);
  return {
    meldungen: { n: meldungen.length, ok: okM, quote: q(okM, meldungen.length), felder: Object.fromEntries(Object.entries(felder).map(([k, [a, b]]) => [k, q(a, b)])) },
    firmen: { n: firmen.length, ok: okF, quote: q(okF, firmen.length) },
    gesamt: q(okM + okF, meldungen.length + firmen.length),
    fehler,
  };
}
