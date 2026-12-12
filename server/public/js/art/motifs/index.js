// Verzeichnis der Motivsätze je Kategorie.
import { energie, politik, krise, technik } from './a.js';
import { boerse, wetter, handel, gesundheit } from './b.js';
import { konsum, bau, agrar, verkehr } from './c.js';
import { firmen, sport, proteste, generic } from './d.js';
import { firmenX, boerseX, energieX, technikX, politikX, verkehrX } from './e.js';

// Zusatzmotive (e.js) hinten anhängen: bestehende Motive behalten ihre Lage
export const MOTIFS = {
  energie: [...energie, ...energieX], politik: [...politik, ...politikX], krise, technik: [...technik, ...technikX], boerse: [...boerse, ...boerseX], wetter, handel, gesundheit,
  konsum, bau, agrar, verkehr: [...verkehr, ...verkehrX], firmen: [...firmen, ...firmenX], sport, proteste, generic,
};
export const CATEGORIES = Object.keys(MOTIFS);
export const CAT_LABEL = {
  energie: 'Energie', politik: 'Politik', krise: 'Krise und Konflikt', technik: 'Technik', boerse: 'Börse und Finanzen', wetter: 'Wetter und Klima',
  handel: 'Handel und Logistik', gesundheit: 'Gesundheit', konsum: 'Konsum', bau: 'Bau und Immobilien', agrar: 'Agrar', verkehr: 'Verkehr',
  firmen: 'Unternehmen', sport: 'Sport und Turniere', proteste: 'Proteste', generic: 'Allgemein',
};

// Umfeld: Gebäude der Stadt stehen nur in städtischen Hintergründen (die Zentralbank nicht im Hafen, die Jobbörse
// nicht auf der Wiese), Werke und Förderfelder draußen. Motive, die selbst Wasser, Gleise oder Fahrbahn bis zum
// Bildrand zeichnen, bekommen keinen zusätzlichen Boden aus street.js.
const CITY = ['skyline', 'altstadt', 'vorstadt', 'bankenviertel', 'kanal', 'promenade', 'fluss'];
const DOWNTOWN = ['bankenviertel', 'skyline', 'altstadt', 'kanal', 'promenade'];
const OUTSKIRTS = ['industrie', 'vorstadt', 'fluss', 'felder', 'huegel'];
const ONLY = {
  'boerse:bankfassade': DOWNTOWN, 'boerse:zinsentscheid': DOWNTOWN, 'boerse:glocke': DOWNTOWN, 'boerse:laufschrift': CITY,
  'firmen:glasturm': CITY, 'firmen:bankturm': DOWNTOWN, 'firmen:medienhaus': CITY, 'firmen:handelshaus': CITY, 'firmen:fusion': CITY,
  'firmen:werk': OUTSKIRTS, 'firmen:insolvenz': OUTSKIRTS, 'firmen:rueckruf': ['industrie', 'vorstadt', 'fluss'], 'firmen:logistiksitz': ['industrie', 'vorstadt', 'hafen', 'felder'],
  'konsum:schaufenster': CITY, 'konsum:ladenzeile': CITY, 'konsum:kaufhaus': CITY, 'konsum:cafe': [...CITY, 'bucht'],
  'politik:jobboerse': CITY, 'politik:platz': DOWNTOWN, 'politik:parlament': [...DOWNTOWN, 'fluss', 'bucht'], 'politik:ministerium': DOWNTOWN,
  'proteste:parlamentsdemo': [...DOWNTOWN, 'fluss', 'bucht'], 'proteste:zug': [...CITY, 'industrie', 'bucht'], 'proteste:demo': [...CITY, 'industrie', 'werft', 'bucht'], 'proteste:megafon': [...CITY, 'industrie', 'werft', 'hafen'],
  'proteste:streik': ['industrie', 'werft', 'hafen', 'vorstadt', 'kanal', 'felder'], 'verkehr:tankstelle': ['vorstadt', 'industrie', 'felder', 'huegel', 'fluss'],
  'handel:container': ['hafen', 'werft', 'industrie', 'kanal', 'bucht'], 'handel:kran': ['hafen', 'werft', 'kanal', 'bucht', 'kueste'], 'handel:hafen': ['hafen', 'werft', 'bucht', 'kueste', 'promenade'],
  'wetter:gewitter': ['felder', 'huegel', 'fluss', 'moor', 'seewald', 'berge', 'weinberge', 'kueste', 'duenen', 'vorstadt', 'steinbruch'], 'wetter:duerre': ['felder', 'huegel', 'steinbruch', 'duenen', 'moor', 'weinberge', 'berge', 'fluss', 'kueste', 'vorstadt'],
  'wetter:schneesturm': ['vorstadt', 'felder', 'huegel', 'berge', 'seewald', 'altstadt', 'fluss', 'industrie', 'moor', 'weinberge'],
  'wetter:wetterstation': ['felder', 'huegel', 'berge', 'kueste', 'moor', 'seewald', 'duenen', 'fluss', 'weinberge', 'steinbruch'],
  'energie:dachsolar': ['vorstadt', 'huegel', 'felder', 'fluss', 'altstadt'], 'energie:solar': ['felder', 'huegel', 'moor', 'duenen', 'fluss', 'weinberge', 'steinbruch', 'kueste', 'vorstadt', 'industrie'],
  'energie:umspannwerk': ['felder', 'huegel', 'industrie', 'vorstadt', 'fluss', 'moor'], 'energie:netz': ['felder', 'huegel', 'industrie', 'vorstadt', 'fluss', 'moor', 'berge', 'weinberge', 'seewald', 'steinbruch'],
  'energie:oelpumpe': ['felder', 'duenen', 'moor', 'steinbruch', 'kueste', 'huegel'],
};
const NO_GROUND = ['handel:kran', 'handel:hafen', 'handel:lkw', 'handel:gueterzug', 'handel:frachtflug', 'generic:leuchtturm', 'generic:stadtbruecke', 'energie:staudamm', 'energie:solar', 'energie:umspannwerk', 'krise:reede', 'krise:leerhafen', 'wetter:hochwasser', 'wetter:schneesturm', 'verkehr:autobahn', 'verkehr:viadukt', 'verkehr:bruecke', 'verkehr:flughafen', 'verkehr:tram', 'verkehr:bahnhof', 'agrar:weizen', 'agrar:weinlese', 'agrar:bewaesserung'];
for (const [ref, bgs] of Object.entries(ONLY)) { const [c, k] = ref.split(':'), m = MOTIFS[c]?.find((x) => x.k === k); if (m) m.only = bgs; }
for (const ref of NO_GROUND) { const [c, k] = ref.split(':'), m = MOTIFS[c]?.find((x) => x.k === k); if (m) m.ground = false; }
