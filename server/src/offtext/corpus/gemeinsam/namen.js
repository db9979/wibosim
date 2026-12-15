// Gemeinsamer Bestand: fiktive Vornamen, Nachnamen und Orte in Wiborien. Alle Gebiete dürfen ihn nutzen und
// ergänzen (nur anhängen, nichts umsortieren – sonst ändern sich gespeicherte Auswahlen). Keine echten Personen;
// Orte sind erfunden (die alten Orte des Spiels sind dabei, damit bestehende Texte passen).

export const VORNAMEN_W = [
  'Marta', 'Henrike', 'Jana', 'Ilka', 'Sonja', 'Petra', 'Leonie', 'Nora', 'Gesa', 'Antje', 'Anna', 'Mira', 'Lena', 'Sofia', 'Ida',
  'Frieda', 'Greta', 'Wiebke', 'Thea', 'Carla', 'Hanna', 'Luise', 'Merle', 'Tabea', 'Elif', 'Amira', 'Katrin', 'Doris', 'Gudrun',
  'Renate', 'Hildegard', 'Ulrike', 'Bettina', 'Sabine', 'Annegret', 'Ronja', 'Pia', 'Jule', 'Svea', 'Kaja', 'Liv', 'Femke', 'Imke',
  'Rieke', 'Swantje', 'Brigitte', 'Edith', 'Irmgard', 'Margot', 'Vera', 'Agnes', 'Clara', 'Johanna', 'Selma', 'Ayla', 'Dilara', 'Zoe',
  'Malin', 'Linnea', 'Smilla', 'Nele', 'Lotte', 'Maren', 'Birte', 'Heike', 'Silke', 'Anke', 'Dagmar', 'Christa', 'Hedwig', 'Rosa',
  'Milena', 'Natalia', 'Olga', 'Zuzana', 'Ines', 'Esra', 'Aylin', 'Yara', 'Lea', 'Emma', 'Paula', 'Romy',
];
export const VORNAMEN_M = [
  'Jens', 'Bernhard', 'Tobias', 'Karl', 'Ole', 'Matthias', 'Arne', 'Lukas', 'Hauke', 'Volker', 'Jonas', 'Theo', 'Karim', 'Paul',
  'Malte', 'Emil', 'Yusuf', 'Henning', 'Detlef', 'Rainer', 'Gerd', 'Horst', 'Uwe', 'Lothar', 'Wilfried', 'Hartmut', 'Klaus', 'Dieter',
  'Finn', 'Jannik', 'Mats', 'Bjarne', 'Torben', 'Sönke', 'Fiete', 'Knut', 'Jörn', 'Frerk', 'Eike', 'Lasse', 'Nils', 'Piet', 'Mehmet',
  'Deniz', 'Can', 'Milan', 'Pavel', 'Tomasz', 'Luca', 'Elias', 'Anton', 'Moritz', 'Johann', 'Friedrich', 'Gustav', 'Albert', 'Werner',
  'Siegfried', 'Manfred', 'Herbert', 'Reinhold', 'Ludger', 'Bastian', 'Florian', 'Sven', 'Kai', 'Timo', 'Marco', 'Stefan', 'Ralf',
  'Thorsten', 'Dirk', 'Heiko', 'Holger', 'Benedikt', 'Leon', 'Noah', 'Ben', 'Levin', 'Jakob', 'Konrad',
];
export const NACHNAMEN = [
  'Haberland', 'Kerner', 'Wiesel', 'Brandtner', 'Overbeck', 'Sommerfeld', 'Rautenberg', 'Tessendorf', 'Amsel', 'Quast', 'Wendland',
  'Hollmann', 'Brenner', 'Okafor', 'Lindqvist', 'Novak', 'Seidel', 'Marquardt', 'Valente', 'Kowalski', 'Fischbach', 'Demir', 'Hollstein',
  'Petersen', 'Ahlers', 'Brockmann', 'Dierksen', 'Eggers', 'Feddersen', 'Gerdes', 'Harms', 'Iwersen', 'Jürgensen', 'Kracht', 'Lübbers',
  'Meinert', 'Nissen', 'Oltmanns', 'Poppinga', 'Rademacher', 'Schütt', 'Thießen', 'Ulrichs', 'Vosgerau', 'Wübbena', 'Zander', 'Asmussen',
  'Behrens', 'Claasen', 'Dreyer', 'Eilers', 'Frerichs', 'Gosch', 'Hinrichs', 'Janssen', 'Klaassen', 'Lorenzen', 'Mertens', 'Ohlsen',
  'Pahl', 'Reimers', 'Stührmann', 'Tamm', 'Uhlig', 'Vogt', 'Wittkamp', 'Ahrendt', 'Birkholz', 'Dammann', 'Engelke', 'Frenzel', 'Grützmacher',
  'Heitmann', 'Kahrs', 'Lüdemann', 'Möhle', 'Nordmann', 'Ostendorf', 'Plambeck', 'Ramke', 'Scharnhorst', 'Thormählen', 'Warncke', 'Ziegler',
  'Aksoy', 'Yıldız', 'Kaya', 'Şahin', 'Nowicki', 'Wójcik', 'Dvořák', 'Horvat', 'Rossi', 'Esposito', 'Mensah', 'Diallo', 'Nguyen', 'Haddad',
  'Kessler', 'Lindner', 'Moll', 'Pfeiffer', 'Rehberg', 'Sandkamp', 'Tiedemann', 'Unruh', 'Vollmer', 'Weidemann', 'Brakel', 'Dornbusch',
  'Fehrs', 'Grabowski', 'Hasselbring', 'Kranz', 'Leutner', 'Mahnke', 'Nöthen', 'Ottens', 'Riechers', 'Stoltenberg', 'Trautmann',
  'Wegener', 'Albers', 'Bödecker', 'Conrads', 'Düvel', 'Ehlers', 'Freese', 'Gröning', 'Hoppe', 'Ihlenfeld', 'Kuhlmann', 'Lammers',
  'Meyerdierks', 'Neumeister', 'Olthoff', 'Prigge', 'Rohlfs', 'Seemann', 'Tönjes', 'Wichmann', 'Zeller', 'Borchers', 'Fock', 'Kruse',
];

/** Städte in Wiborien (die ersten acht sind die alten Orte des Spiels) */
export const STAEDTE = [
  'Wiborg', 'Nordhafen', 'Talheim', 'Brückstedt', 'Schilfwangen am See', 'Oberwald', 'Kesselbach', 'Rotenmoor',
  'Haselbrück', 'Möwenhafen', 'Fernstedt', 'Krähenfurt', 'Eschenried', 'Sankt Algis', 'Uferstedt', 'Roggenhall', 'Kieselbach',
  'Grauwerder', 'Silberau', 'Mühlhagen', 'Falkenroda', 'Tannwiesen', 'Westerkamp', 'Borkenfeld', 'Altmoor', 'Hollerbrunn',
  'Kranichsee', 'Steinachen', 'Wendelsfurt', 'Quellbrück', 'Neustrand', 'Ostergrund', 'Lindenhall', 'Rabensfeld', 'Sandhorst',
  'Eichental', 'Weidenau am Fluss', 'Glockenstein', 'Marschhaven', 'Bergwiesen', 'Torfstedt', 'Salzkoog',
];
/** Dörfer und Landgemeinden (für die Landbevölkerung) */
export const DOERFER = [
  'Kleinmoorbach', 'Hohenkuhlen', 'Sielwarden', 'Brachfelde', 'Ödenkamp', 'Ellernbrook', 'Heidwinkel', 'Pöhlitz', 'Gramsdorf am Bach',
  'Unterhaselach', 'Wiesenrode', 'Krummensiel', 'Lütjenmoor', 'Haferkamp', 'Eggenbüttel', 'Schmalenrade', 'Dornbüttel', 'Oberholte',
  'Rapsfelde', 'Grünkoog', 'Ahlenwarf', 'Sandbüttel', 'Steinfurth an der Aue', 'Moorhusen', 'Birkhorst', 'Frohnwiesen', 'Kuhlenbrook',
  'Ackerhusen', 'Weidenbüttel', 'Klattenhof',
];
/** Viertel der Hauptstadt Wiborg */
export const VIERTEL = ['Hafenviertel', 'Altstadt', 'Nordend', 'Kanalviertel', 'Brauereiviertel', 'Weberviertel', 'Bahnhofsviertel', 'Oberstadt', 'Schlossberg', 'Werftviertel'];
export const ORTE = [...STAEDTE, ...DOERFER];
