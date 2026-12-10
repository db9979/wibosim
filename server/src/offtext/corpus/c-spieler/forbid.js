// Gebiet C – verbotene Muster für Markttexte: keine Empfehlungen, Kursziele, Kursprognosen (eigene Kopie der Muster aus
// portrait.js/mktai.js, damit der Korpus diese Module nicht laden muss).
export const ADVICE_C = /\b(kauf(en|t|e|empfehlung\w*|chance\w*|signal\w*|gelegenheit\w*)|zukauf\w*|nachkauf\w*|verkauf(en|t|e|sempfehlung\w*|ssignal\w*)|halteempfehlung\w*|kursziel\w*|zielkurs\w*|preisziel\w*|empfehl\w*|einsteig\w*|einstieg\w*|aussteig\w*|ausstieg\w*|aufstock\w*|zugreifen)\b/i;
export const FORECAST_C = /\b(aktie|kurs|preis|papier|wert)\w* (wird|werden|dürfte|dürften|sollte|sollten|könnte|könnten)\s+(\w+\s+){0,2}(steigen|fallen|zulegen|nachgeben|anziehen|sinken|klettern|einbrechen|explodieren)|kaufgelegenheit|einstiegschance|kurspotenzial|kurschance|\bkursziel/i;
export const FORBID = [ADVICE_C, FORECAST_C];

