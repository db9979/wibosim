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
// Firmensitz im Firmenporträt (v3/sitz.js): kleine Bauten der ersten Firmenstufen, nie in Nachrichtenbildern (hidden:
// planScene wählt sie nur, wenn sie ausdrücklich verlangt werden); der alte Renderer zeichnet als Rückfall das Bürohaus
{
  const base = MOTIFS.firmen.find((x) => x.k === 'handelshaus');
  const SITZ_LAND = ['vorstadt', 'altstadt', 'huegel', 'felder', 'industrie', 'berge', 'seewald', 'moor'];
  // Garage und kleines Bürohaus stehen nur an Land (keine Kaimauer, kein Ufer)
  MOTIFS.firmen.push({ k: 'garage', hidden: true, only: SITZ_LAND, label: 'Firmensitz in einer Garage', f: base.f }, { k: 'kleinbuero', hidden: true, only: SITZ_LAND, label: 'Firmensitz in einem kleinen Bürohaus', f: base.f });
}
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
const FARM = ['felder', 'huegel', 'moor', 'weinberge', 'seewald', 'berge', 'fluss', 'kueste', 'vorstadt', 'duenen', 'steinbruch'];
const BUILD = ['vorstadt', 'skyline', 'altstadt', 'bankenviertel', 'fluss', 'kanal', 'promenade', 'industrie', 'hafen', 'huegel', 'seewald', 'felder'];
const SPORT = ['vorstadt', 'skyline', 'fluss', 'felder', 'huegel', 'promenade', 'altstadt', 'kanal', 'bankenviertel', 'berge', 'seewald', 'moor'];
const ONLY = {
  'boerse:bankfassade': DOWNTOWN, 'boerse:zinsentscheid': DOWNTOWN, 'boerse:glocke': DOWNTOWN, 'boerse:laufschrift': CITY,
  'firmen:glasturm': CITY, 'firmen:bankturm': DOWNTOWN, 'firmen:medienhaus': CITY, 'firmen:handelshaus': CITY, 'firmen:fusion': CITY,
  'firmen:werk': OUTSKIRTS, 'firmen:insolvenz': OUTSKIRTS, 'firmen:rueckruf': ['industrie', 'vorstadt', 'fluss'], 'firmen:logistiksitz': ['industrie', 'vorstadt', 'hafen', 'felder'],
  'konsum:schaufenster': CITY, 'konsum:ladenzeile': CITY, 'konsum:kaufhaus': CITY, 'konsum:cafe': [...CITY, 'bucht'],
  'politik:jobboerse': CITY, 'politik:platz': DOWNTOWN, 'politik:parlament': ['bankenviertel', 'skyline', 'altstadt', 'fluss', 'bucht', 'vorstadt'], 'politik:ministerium': DOWNTOWN,
  'proteste:parlamentsdemo': [...DOWNTOWN, 'fluss', 'bucht'], 'proteste:zug': [...CITY, 'industrie', 'bucht'], 'proteste:demo': [...CITY, 'industrie', 'werft', 'bucht'], 'proteste:megafon': [...CITY, 'industrie', 'werft', 'hafen'],
  'proteste:streik': ['industrie', 'werft', 'hafen', 'vorstadt', 'kanal', 'felder'], 'verkehr:tankstelle': ['vorstadt', 'industrie', 'felder', 'huegel', 'fluss'],
  'handel:container': ['hafen', 'werft', 'industrie', 'kanal', 'bucht'], 'handel:kran': ['hafen', 'werft', 'kanal', 'bucht', 'kueste'], 'handel:hafen': ['hafen', 'werft', 'bucht', 'kueste', 'promenade'],
  'wetter:gewitter': ['felder', 'huegel', 'fluss', 'moor', 'seewald', 'berge', 'weinberge', 'kueste', 'duenen', 'vorstadt', 'steinbruch'], 'wetter:duerre': ['felder', 'huegel', 'steinbruch', 'duenen', 'moor', 'weinberge', 'berge', 'fluss', 'kueste', 'vorstadt'],
  'wetter:schneesturm': ['felder', 'huegel', 'berge', 'seewald', 'moor', 'weinberge', 'industrie', 'steinbruch', 'duenen'],
  'wetter:wetterstation': ['felder', 'huegel', 'berge', 'kueste', 'moor', 'seewald', 'duenen', 'fluss', 'weinberge', 'steinbruch'],
  'energie:dachsolar': ['vorstadt', 'huegel', 'felder', 'fluss', 'altstadt', 'kanal', 'seewald', 'weinberge'], 'energie:solar': ['felder', 'huegel', 'moor', 'duenen', 'fluss', 'weinberge', 'steinbruch', 'kueste', 'vorstadt', 'industrie'],
  'energie:umspannwerk': ['felder', 'huegel', 'industrie', 'vorstadt', 'fluss', 'moor', 'berge', 'kueste', 'steinbruch'], 'energie:netz': ['felder', 'huegel', 'industrie', 'vorstadt', 'fluss', 'moor', 'berge', 'weinberge', 'seewald', 'steinbruch'],
  'energie:oelpumpe': ['felder', 'duenen', 'moor', 'steinbruch', 'kueste', 'huegel', 'berge', 'industrie'],
  // Realistische Umgebung je Motiv: Ernte und Vieh auf dem Land, Baustellen und Kliniken in der Stadt, Windräder
  // draußen, Lager und Zoll an Hafen und Gewerbegebiet (vorher konnte etwa eine Rekordernte in der Altstadt landen)
  ...Object.fromEntries(['agrar:silos', 'agrar:hof', 'agrar:maehdrescher', 'agrar:weide', 'agrar:gewaechshaus'].map((k) => [k, FARM])),
  'agrar:weizen': FARM, 'agrar:weinlese': ['weinberge', 'huegel', 'fluss', 'berge', 'seewald', 'felder', 'moor', 'kueste', 'steinbruch'], 'agrar:bewaesserung': ['felder', 'duenen', 'huegel', 'moor', 'weinberge', 'fluss', 'steinbruch'],
  ...Object.fromEntries(['bau:rohbau', 'bau:geruest', 'bau:neubau', 'bau:bagger', 'bau:ziegel', 'bau:wohnblock', 'bau:makler'].map((k) => [k, BUILD])),
  'bau:brueckenbau': ['fluss', 'kanal', 'bucht', 'berge', 'seewald'],
  'gesundheit:apotheke': CITY,
  // Krankenhausszenen (v3/szenen.js): ruhige Stadtteile, keine Hochhauskulisse (Bildgröße)
  ...Object.fromEntries(['gesundheit:klinik', 'gesundheit:pflegeheim', 'gesundheit:rettungswagen'].map((k) => [k, ['vorstadt', 'altstadt', 'kanal', 'fluss', 'promenade', 'huegel', 'seewald', 'industrie', 'felder', 'berge', 'kueste']])),
  'gesundheit:dna': [...CITY, 'industrie'],
  'technik:rechenzentrum': ['industrie', 'vorstadt', 'felder', 'huegel', 'fluss', 'moor', 'kueste', 'steinbruch', 'seewald'], 'technik:roboter': ['industrie', 'vorstadt', 'fluss', 'hafen', 'kanal', 'felder', 'steinbruch'], 'technik:drohne': ['felder', 'vorstadt', 'industrie', 'huegel', 'fluss', 'weinberge', 'moor', 'kueste', 'duenen'],
  'technik:antennen': ['felder', 'huegel', 'berge', 'moor', 'seewald', 'duenen', 'kueste', 'steinbruch'], 'technik:funkmast': ['felder', 'huegel', 'berge', 'moor', 'seewald', 'vorstadt', 'kueste', 'weinberge'], 'technik:kryptomuenze': [...CITY, 'industrie', 'hafen', 'huegel'],
  'politik:wahlurne': CITY, 'politik:fahnen': [...DOWNTOWN, 'fluss'], 'politik:gericht': [...DOWNTOWN, 'vorstadt', 'fluss'],
  'handel:lager': ['industrie', 'felder', 'vorstadt', 'hafen', 'fluss', 'huegel', 'kanal'], 'handel:zoll': ['hafen', 'industrie', 'werft', 'kanal', 'fluss', 'kueste', 'vorstadt'],
  'konsum:markt': [...CITY, 'hafen', 'huegel', 'kueste', 'weinberge'], 'konsum:tueten': [...CITY, 'hafen', 'huegel', 'kueste', 'weinberge'], 'konsum:pakete': [...CITY, 'industrie', 'huegel', 'felder', 'hafen'], 'konsum:einkaufswagen': ['vorstadt', 'industrie', 'fluss', 'skyline', 'felder', 'altstadt', 'kanal', 'huegel', 'promenade', 'hafen', 'kueste'],
  ...Object.fromEntries(['sport:arena', 'sport:anzeigetafel', 'sport:ziel', 'sport:wimpel', 'sport:podest', 'sport:pokal'].map((k) => [k, SPORT])),
  'generic:brunnen': [...DOWNTOWN, 'vorstadt', 'fluss', 'huegel'], 'generic:uhrturm': [...DOWNTOWN, 'vorstadt', 'fluss', 'huegel', 'seewald', 'weinberge'], 'generic:park': [...CITY, 'seewald', 'huegel', 'berge', 'kueste'], 'generic:globus': [...CITY, 'huegel', 'hafen'], 'generic:zeitungsstapel': [...CITY, 'huegel', 'hafen'], 'generic:funkturm': [...CITY, 'huegel', 'felder', 'berge', 'moor', 'seewald', 'kueste'],
  'verkehr:ladesaeule': ['vorstadt', 'skyline', 'altstadt', 'industrie', 'fluss', 'kanal', 'promenade', 'huegel', 'felder'], 'verkehr:bushaltestelle': CITY,
  'boerse:stier': [...DOWNTOWN, 'fluss', 'vorstadt'], 'boerse:baer': [...DOWNTOWN, 'fluss', 'vorstadt'], 'boerse:muenzen': [...DOWNTOWN, 'fluss', 'vorstadt'],
  'energie:windpark': ['felder', 'huegel', 'moor', 'duenen', 'kueste', 'berge', 'seewald', 'weinberge'], 'energie:kraftwerk': ['industrie', 'felder', 'fluss', 'huegel', 'kueste', 'moor', 'steinbruch'],
  'energie:pipeline': ['felder', 'moor', 'duenen', 'steinbruch', 'huegel', 'kueste', 'berge'], 'energie:gastanks': ['industrie', 'hafen', 'felder', 'fluss', 'kueste', 'huegel', 'vorstadt'],
  'handel:gueterzug': ['industrie', 'felder', 'huegel', 'moor', 'steinbruch', 'seewald', 'fluss', 'kueste', 'berge', 'duenen', 'weinberge', 'vorstadt'], 'verkehr:viadukt': ['huegel', 'berge', 'seewald', 'felder', 'moor', 'fluss', 'kueste', 'duenen', 'steinbruch'],
  'verkehr:bahnhof': ['skyline', 'altstadt', 'vorstadt', 'bankenviertel', 'kanal', 'promenade', 'fluss', 'hafen', 'huegel'], 'verkehr:tram': [...CITY, 'hafen', 'huegel'], 'handel:lkw': ['industrie', 'felder', 'huegel', 'moor', 'duenen', 'steinbruch', 'seewald', 'fluss', 'kueste', 'berge', 'vorstadt', 'weinberge'],
  'handel:frachtflug': ['industrie', 'felder', 'huegel', 'moor', 'seewald', 'kueste', 'duenen', 'steinbruch', 'fluss', 'vorstadt', 'berge'],
  // Wasserszenen (v3/kueste.js): Reede und Brücke brauchen offenes Wasser bzw. einen Fluss ohne Speicherufer
  'krise:reede': ['kueste', 'bucht', 'promenade'], 'generic:leuchtturm': ['kueste', 'bucht', 'promenade', 'hafen', 'werft'], 'verkehr:bruecke': ['fluss', 'bucht', 'promenade', 'kanal', 'hafen', 'kueste', 'werft'],
  'wetter:windhose': ['felder', 'huegel', 'moor', 'berge', 'duenen', 'kueste', 'weinberge', 'seewald', 'steinbruch', 'vorstadt', 'fluss', 'industrie'],
};
const NO_GROUND = ['handel:kran', 'handel:hafen', 'handel:lkw', 'handel:gueterzug', 'handel:frachtflug', 'generic:leuchtturm', 'generic:stadtbruecke', 'energie:staudamm', 'energie:solar', 'energie:umspannwerk', 'krise:reede', 'krise:leerhafen', 'wetter:hochwasser', 'wetter:schneesturm', 'verkehr:autobahn', 'verkehr:viadukt', 'verkehr:bruecke', 'verkehr:flughafen', 'verkehr:tram', 'verkehr:bahnhof', 'agrar:weizen', 'agrar:weinlese', 'agrar:bewaesserung'];
for (const [ref, bgs] of Object.entries(ONLY)) { const [c, k] = ref.split(':'), m = MOTIFS[c]?.find((x) => x.k === k); if (m) m.only = bgs; }
// Tageszeiten, die zum Motiv passen: geerntet wird bei trockenem Wetter, nicht im Schnee oder Gewitter
const TODS_OK = { 'agrar:weizen': ['dawn', 'day', 'dusk', 'overcast', 'day', 'night'], 'agrar:maehdrescher': ['dawn', 'day', 'dusk', 'overcast', 'day'] };
for (const [ref, tods] of Object.entries(TODS_OK)) { const [c, k] = ref.split(':'), m = MOTIFS[c]?.find((x) => x.k === k); if (m && !m.tods) m.tods = tods; }
// Windhose (v3/szenen.js): nur Unwetterlicht, keine Abendsonne neben dem Trichter
const TODS_SET = { 'wetter:windhose': ['overcast', 'overcast', 'day', 'storm', 'dusk', 'dawn', 'rain'], 'wetter:schneesturm': ['snow', 'snow', 'night', 'fog', 'overcast', 'dusk', 'dawn', 'day'] };
for (const [ref, tods] of Object.entries(TODS_SET)) { const [c, k] = ref.split(':'), m = MOTIFS[c]?.find((x) => x.k === k); if (m) m.tods = tods; }
for (const ref of NO_GROUND) { const [c, k] = ref.split(':'), m = MOTIFS[c]?.find((x) => x.k === k); if (m) m.ground = false; }
