// Bildbeschreibung (englisch) für das Bildmodell (imagegen.js) aus dem Szenenplan der Vektorbilder.
//
// Grundsatz: Die Beschreibung entsteht nur aus festen Wörterbüchern – Motiv, Umgebung, Tageszeit und Wetter, Bildausschnitt
// und Stimmung des Plans (public/js/art/scene.js planScene). Schlagzeile, Meldungstext, Quelle, Firmen- und Ortsnamen gehen
// nie in die Beschreibung, auch nicht die Wiborien-Fassung: Echte Meldungen stehen im Original nur im Admin-Protokoll
// (wibonews.js), und Namen würde das Modell als Schrift ins Bild setzen. Die fertige Beschreibung läuft zusätzlich durch die
// Prüfung auf Namen der echten Welt (kicheck.js REAL); bei einem Treffer gilt eine neutrale Ersatzbeschreibung.
import { planScene, TODS } from '../public/js/art/scene.js';
import { MOTIFS } from '../public/js/art/motifs/index.js';
import { newsSpec, articleSpec, frontSpecs } from '../public/js/art/newsart.js';
import { setFirmNames } from '../public/js/art/newsmatch.js';
import { newsCat } from '../public/js/newscat.js';
import { firmKind, firmTraits } from '../public/js/art/v3/firma.js';
import { REAL } from './kicheck.js';
import { REGIONS, regionOfHq, hashStr } from '../public/js/art/geodata.js';

/** fester Anhang jeder Beschreibung */
export const SUFFIX = 'Real documentary news photograph, indistinguishable from a real photo: natural daylight or available light, true-to-life colors and skin tones, real materials and textures, realistic proportions, slight film grain, '
  + 'natural depth of field, shot with a 35mm lens on a full-frame camera, candid moment. '
  + 'Physically plausible and spatially coherent: correct perspective and scale, one consistent light source with matching shadows, weather consistent across the whole scene, '
  + 'every object in its natural real-world place and context, realistic architecture, no impossible or merged structures, no floating objects, natural human anatomy. '
  + 'Not an illustration, not a painting, not a 3D render, not CGI, not a cartoon, not stylized. '
  + 'Fictional place in an invented country. No text, no letters, no numbers, no signage with writing, no empty sign panels, blank boards or placeholder rectangles, no logos, no brand names, no flags, no coats of arms, no recognizable real people, no celebrities, no watermark.';

/** Motive (Kategorie:Motiv) → Bildinhalt */
export const MOTIF_EN = {
  'energie:windpark': 'a wind farm with tall white turbines on open land',
  'energie:kraftwerk': 'a power station with large cooling towers releasing steam',
  'energie:pipeline': 'a long industrial pipeline raised on steel supports across the landscape',
  'energie:solar': 'a large solar park with long rows of photovoltaic panels',
  'energie:netz': 'high-voltage power lines on steel pylons stretching into the distance',
  'energie:gastanks': 'a gas storage facility with large spherical tanks',
  'energie:umspannwerk': 'an electrical substation with transformers and insulators',
  'energie:staudamm': 'a hydroelectric dam with water rushing from the spillway',
  'energie:dachsolar': 'a residential street of houses with solar panels on the roofs',
  'energie:oelpumpe': 'oil pumpjacks working on an oil field',
  'politik:parlament': 'a grand parliament building with a wide stone staircase and people on the forecourt',
  'politik:rednerpult': 'a lectern with several microphones in a formal hall, photographers in the foreground',
  'politik:wahlurne': 'a polling station with a transparent ballot box and voters in line',
  'politik:fahnen': 'a government building forecourt with a row of empty flagpoles',
  'politik:platz': 'a crowd of citizens gathered on a square in front of a government building',
  'politik:ministerium': 'a ministry building with a columned portico, officials walking up the steps',
  'politik:runde': 'a negotiation round of officials seated at a large round table in a meeting room',
  'politik:presse': 'a press conference with officials at a table facing journalists and cameras',
  'politik:plenarsaal': 'a semicircular parliament chamber with rows of seats and members of parliament',
  'politik:gericht': 'a courthouse with a classical facade and a statue of justice',
  'politik:jobboerse': 'a job center with a notice board and people waiting in line',
  'krise:unwetterfront': 'a dark storm front of clouds looming over a city skyline',
  'krise:schranke': 'a closed road barrier with a guard booth on an empty road',
  'krise:reede': 'cargo ships lying at anchor in the roadstead, waiting offshore',
  'krise:riss': 'a deep crack running through an empty asphalt square',
  'krise:warnlicht': 'flashing warning lights and barrier tape cordoning off a street',
  'krise:leerhafen': 'an idle container port with motionless cranes and few ships',
  'krise:waage': 'a large balance scale sculpture tipping to one side on a public square',
  'krise:zaun': 'a closed border crossing with a fence and an empty checkpoint',
  'technik:chip': 'a macro shot of a microchip with fine circuit traces on a circuit board',
  'technik:rechenzentrum': 'a data center with long aisles of server racks and blinking lights',
  'technik:roboter': 'industrial robot arms working on an assembly line',
  'technik:antennen': 'large satellite dishes at a ground station',
  'technik:funkmast': 'a tall telecommunications mast above rooftops',
  'technik:drohne': 'a delivery drone flying above a city street',
  'technik:labor': 'a research lab with scientists in front of computer screens',
  'technik:quanten': 'a quantum computer with a golden chandelier-like cryostat in a clean lab',
  'technik:kryptomuenze': 'a single shiny generic metal coin with an abstract circuit pattern, macro shot',
  'boerse:parkett': 'a busy stock exchange trading floor with traders, desks and walls of screens showing colorful abstract charts',
  'boerse:stier': 'a bronze bull sculpture in front of a stock exchange building',
  'boerse:baer': 'a bronze bear sculpture in front of a stock exchange building',
  'boerse:laufschrift': 'a stock exchange hall with a large glowing ticker board showing blurred abstract light patterns',
  'boerse:muenzen': 'stacks of generic coins on a desk, shallow depth of field',
  'boerse:bankfassade': 'the stately facade of a central bank with columns',
  'boerse:kerzen': 'a large wall screen with a candlestick chart in an office, people watching',
  'boerse:tresor': 'a heavy round bank vault door standing open',
  'boerse:glocke': 'a ceremony at a stock exchange with a brass bell and falling confetti',
  'boerse:zinsentscheid': 'central bank council members seated at a long table in a formal meeting room',
  'wetter:gewitter': 'a thunderstorm with lightning over farm fields',
  'wetter:duerre': 'cracked dry earth and a parched field in a drought',
  'wetter:hochwasser': 'a flooded residential street with water up to the doors',
  'wetter:hitze': 'a heat wave in a city, people seeking shade',
  'wetter:schneesturm': 'a snow-covered street with a snowplow at work',
  'wetter:regenbogen': 'a rainbow over the landscape after a shower',
  'wetter:windhose': 'strong gusts bending trees along an avenue',
  'wetter:wetterstation': 'a weather station with an anemometer and instruments',
  'handel:container': 'colorful stacks of plain shipping containers in a port',
  'handel:kran': 'a container crane loading a large cargo ship',
  'handel:lkw': 'a convoy of trucks on a motorway',
  'handel:gueterzug': 'a long freight train passing through the landscape',
  'handel:hafen': 'a cargo port with a tugboat guiding a freighter',
  'handel:lager': 'a large logistics warehouse with forklifts and high shelving',
  'handel:frachtflug': 'a cargo airplane taking off from a runway',
  'handel:zoll': 'a customs checkpoint at a border with trucks waiting',
  'gesundheit:klinik': 'a modern hospital building with an entrance plaza',
  'gesundheit:apotheke': 'a pharmacy storefront on a shopping street',
  'gesundheit:labor': 'a laboratory with glass flasks and researchers in lab coats',
  'gesundheit:mikroskop': 'a researcher looking into a microscope in a research lab',
  'gesundheit:kapseln': 'pharmaceutical capsules on a production line, close-up',
  'gesundheit:rettungswagen': 'an ambulance parked in front of an emergency room entrance',
  'gesundheit:dna': 'a DNA helix sculpture on a modern research campus',
  'gesundheit:pflegeheim': 'a care home with a garden and elderly residents',
  'konsum:ladenzeile': 'a row of small shops with awnings and shoppers',
  'konsum:markt': 'a busy weekly farmers market with stalls of produce',
  'konsum:tueten': 'shoppers carrying paper shopping bags on a pedestrian street',
  'konsum:kaufhaus': 'a large department store with shoppers at its entrance',
  'konsum:cafe': 'a cafe with a terrace full of guests',
  'konsum:pakete': 'a stack of parcels in front of a front door',
  'konsum:einkaufswagen': 'shopping carts in front of a supermarket entrance',
  'konsum:schaufenster': 'a shop window display with goods neatly arranged on shelves',
  'bau:rohbau': 'a building shell under construction with a tower crane',
  'bau:geruest': 'a building facade covered in scaffolding with workers',
  'bau:neubau': 'a new housing development with freshly built homes',
  'bau:bagger': 'an excavator digging in a construction pit',
  'bau:ziegel': 'pallets of bricks and a concrete mixer on a construction site',
  'bau:wohnblock': 'an apartment block with balconies',
  'bau:brueckenbau': 'a bridge under construction with cranes',
  'bau:makler': 'a detached house with a neat front garden on a quiet residential street',
  'agrar:weizen': 'a wheat field with a tractor working',
  'agrar:silos': 'tall grain silos next to farmland',
  'agrar:hof': 'a farm with a big barn and farmyard',
  'agrar:maehdrescher': 'a combine harvester harvesting grain',
  'agrar:weide': 'cows grazing on a green pasture',
  'agrar:gewaechshaus': 'rows of greenhouses with vegetables growing inside',
  'agrar:weinlese': 'workers harvesting grapes on a vineyard slope',
  'agrar:bewaesserung': 'irrigation sprinklers watering a field',
  'verkehr:autobahn': 'a motorway with traffic',
  'verkehr:viadukt': 'a passenger train crossing a stone viaduct',
  'verkehr:flughafen': 'an airport with a control tower and airplanes at the gates',
  'verkehr:tram': 'a tram in a busy city center street',
  'verkehr:bruecke': 'a bridge with commuter traffic',
  'verkehr:bahnhof': 'a large railway station hall with travelers and trains',
  'verkehr:ladesaeule': 'electric cars charging at charging stations',
  'verkehr:bushaltestelle': 'a city bus at a bus stop with passengers',
  'verkehr:tankstelle': 'a petrol station with cars refueling',
  'firmen:glasturm': 'a corporate headquarters in a modern glass tower',
  'firmen:werk': 'a factory with an administration building and workers at shift change',
  'firmen:bankturm': 'a tall bank headquarters tower',
  'firmen:campus': 'a modern corporate research campus with glass buildings and lawns',
  'firmen:handelshaus': 'the headquarters of a retail chain with a large entrance',
  'firmen:energiesitz': 'the headquarters of a utility company with wind turbines nearby',
  'firmen:medienhaus': 'a media company building with a large video wall showing abstract colors',
  'firmen:logistiksitz': 'the headquarters of a logistics company with trucks in the yard',
  'firmen:bilanz': 'a business presentation with an abstract bar chart on a projection screen, audience in the foreground',
  'firmen:fusion': 'two corporate office towers connected by a glass skybridge',
  'firmen:chefwechsel': 'a press conference with a newly appointed executive at a podium',
  'firmen:insolvenz': 'a closed factory gate locked with a padlock',
  'firmen:produkt': 'a product launch on a stage with spotlights and an audience',
  'firmen:rueckruf': 'products behind barrier tape with a warning triangle in a warehouse',
  'sport:pokal': 'a shiny trophy cup on a pedestal',
  'sport:arena': 'a sports arena under floodlights with spectators',
  'sport:podest': 'athletes on a winners podium',
  'sport:medaillen': 'medals on ribbons, close-up',
  'sport:anzeigetafel': 'a scoreboard in an arena glowing with abstract lights',
  'sport:festhalle': 'an award ceremony in a festive hall',
  'sport:ziel': 'runners crossing a finish line ribbon',
  'sport:wimpel': 'strings of plain colored pennants over a tournament ground',
  'proteste:demo': 'a demonstration with people waving plain coloured cloth flags and scarves',
  'proteste:zug': 'a protest march with a blank banner',
  'proteste:megafon': 'a woman speaking through a megaphone to a crowd',
  'proteste:streik': 'striking workers picketing in front of a factory gate',
  'proteste:sitzblockade': 'protesters in a sit-in on a square',
  'proteste:mahnwache': 'a quiet vigil with candles and flowers on a square',
  'proteste:fahnenmeer': 'a large crowd waving plain colored scarves',
  'proteste:parlamentsdemo': 'protesters waving plain coloured cloth flags in front of a parliament building',
  'generic:brunnen': 'a town square with a fountain and passers-by',
  'generic:zeitungsstapel': 'a newspaper kiosk with stacks of papers, headlines blurred and unreadable',
  'generic:funkturm': 'a television tower rising above a city',
  'generic:uhrturm': 'a town hall with a clock tower',
  'generic:park': 'a city park with benches and people strolling',
  'generic:globus': 'a large globe sculpture on a plaza',
  'generic:leuchtturm': 'a lighthouse at the end of a harbor pier',
  'generic:stadtbruecke': 'a stone bridge over a river in a city',
  // nur für Fotos (Thema der Meldung, fotoMotif): Motive, die keine Vektorszene haben
  'foto:buero': 'an open-plan office with employees working at desks with laptops',
  'foto:stellenabbau': 'office employees carrying cardboard boxes with their belongings out of a company building',
  'foto:cyber': 'IT security staff in a dim operations room watching many monitors with abstract warning graphics',
  'foto:autowerk': 'a car assembly line with car bodies and workers in a large factory hall',
  'foto:autohaus': 'a car dealership forecourt with rows of new cars for sale',
  'foto:ekauto': 'an electric car charging at a modern charging station',
  'foto:kaffee': 'coffee and cocoa beans being sorted on a large table in a roasting plant',
  'foto:ruestung': 'a defense industry factory hall with large grey vehicle hulls under construction',
  'foto:waehrung': 'banknotes and coins being counted by a cash-sorting machine in a bank',
  'foto:gold': 'stacked gold bars in a secure vault',
  'foto:immobilien': 'a row of residential houses with front gardens on a quiet street, a couple looking at one of the houses',
  'foto:supermarkt': 'shoppers comparing prices at a supermarket shelf',
  'foto:telekom': 'technicians installing fiber-optic cables in a street trench',
  'foto:software': 'software developers discussing code on large screens in a modern office',
  'foto:fabrik': 'workers operating machines in a large industrial production hall',
  'foto:bahn': 'a long freight train with containers passing a rail yard',
  'foto:reederei': 'a large container ship sailing on open sea',
  'foto:pharma': 'a pharmaceutical production line with workers in white protective suits',
  'foto:konferenz': 'business people listening to a presentation in a conference hall',
  'foto:handelskammer': 'business owners in conversation at a chamber of commerce reception',
};
const GENERIC = 'a town square with a fountain and passers-by';

/** Umgebung (Hintergrund des Plans) → Ort; ohne Ortsnamen */
export const BG_EN = {
  kueste: 'on a rugged northern coastline', huegel: 'in rolling hill country', skyline: 'in front of a modern city skyline',
  hafen: 'in a busy industrial harbor', industrie: 'in an industrial park', felder: 'in a wide plain of farm fields',
  berge: 'in front of a mountain range', fluss: 'by a broad river', seewald: 'by a lake surrounded by spruce forest',
  altstadt: 'in a historic old town with half-timbered houses', vorstadt: 'in a quiet suburb', duenen: 'among coastal sand dunes',
  weinberge: 'on terraced vineyard hills', bucht: 'on a bay with a long suspension bridge', bankenviertel: 'in a financial district with office towers',
  werft: 'at a shipyard', steinbruch: 'near a stone quarry', kanal: 'along a canal lined with old brick warehouses',
  promenade: 'on a lakeside promenade', moor: 'in a misty moorland',
};

/** Tageszeit und Wetter → Licht */
export const TOD_EN = {
  dawn: 'at dawn with soft pink morning light', day: 'in bright daylight', dusk: 'at dusk with warm orange evening light',
  night: 'at night with street lights and lit windows', overcast: 'under an overcast grey sky', storm: 'during a thunderstorm with dark clouds',
  snow: 'in falling snow', fog: 'in thick fog', rain: 'in the rain with wet reflective surfaces',
};
const TOD_ROOM = {
  dawn: 'early morning light through the windows', day: 'daylight through large windows', dusk: 'warm evening light through the windows',
  night: 'artificial lighting at night', overcast: 'diffuse grey light through the windows', storm: 'a dark stormy sky visible through the windows',
  snow: 'snow falling outside the windows', fog: 'fog outside the windows', rain: 'rain streaking down the windows',
};
const FRAME_EN = { wide: 'wide-angle shot', close: 'medium close shot', low: 'low-angle shot', high: 'high-angle shot from above' };
const moodEn = (m) => (m > 0.4 ? 'upbeat, optimistic atmosphere' : m > 0.15 ? 'calm, positive atmosphere' : m < -0.4 ? 'tense, somber atmosphere' : m < -0.15 ? 'subdued, serious atmosphere' : 'neutral documentary atmosphere');

/**
 * Wo ein Motiv physikalisch hingehört (die Vektorszene darf frei kombinieren, ein Foto nicht):
 * - VAULT: Innenraum ohne Fenster (Tresor, Rechenzentrum, Reinraum) – nur Kunstlicht, kein Wetter, keine Tageszeit
 * - ROOM: Innenraum mit Fenstern – Licht und Wetter nur durch die Fenster
 * - MACRO: Nahaufnahme eines Gegenstands – neutraler Hintergrund, keine Umgebung, kein Wetter
 * - sonst draußen: Umgebung des Plans nur, wenn sie zum Motiv passt (SETTING), sonst die natürliche Umgebung des Motivs
 */
const VAULT = new Set(['boerse:tresor', 'technik:rechenzentrum', 'technik:quanten', 'gesundheit:kapseln', 'technik:roboter', 'handel:lager', 'firmen:rueckruf']);
const ROOM = new Set(['politik:rednerpult', 'politik:runde', 'politik:presse', 'politik:plenarsaal', 'politik:wahlurne', 'politik:jobboerse', 'technik:labor',
  'boerse:parkett', 'boerse:kerzen', 'boerse:laufschrift', 'boerse:zinsentscheid', 'gesundheit:labor', 'gesundheit:mikroskop',
  'firmen:bilanz', 'firmen:chefwechsel', 'firmen:produkt', 'sport:festhalle', 'verkehr:bahnhof']);
const MACRO = new Set(['technik:chip', 'technik:kryptomuenze', 'boerse:muenzen', 'sport:medaillen', 'sport:pokal']);
/** draußen ohne Menschen (leere Szenen) */
const EMPTY = new Set(['krise:schranke', 'krise:riss', 'krise:leerhafen', 'krise:zaun', 'firmen:insolvenz', 'politik:fahnen', 'energie:umspannwerk', 'energie:gastanks']);
/** Gruppen passender Umgebungen */
const BG_WATER = ['kueste', 'hafen', 'bucht', 'werft'];
const BG_RIVER = ['fluss', 'kanal', 'bucht', 'hafen', 'promenade', 'seewald'];
const BG_CITY = ['skyline', 'altstadt', 'bankenviertel', 'vorstadt', 'kanal', 'promenade', 'fluss', 'bucht'];
const BG_DOWNTOWN = ['skyline', 'bankenviertel', 'altstadt'];
const BG_LAND = ['huegel', 'felder', 'berge', 'seewald', 'moor', 'fluss', 'weinberge', 'kueste', 'duenen'];
const BG_FARM = ['huegel', 'felder', 'fluss', 'weinberge', 'berge', 'seewald'];
const BG_INDUSTRY = ['industrie', 'hafen', 'werft', 'kanal', 'steinbruch', 'felder', 'vorstadt'];
/** Motiv → [passende Umgebungen, natürliche Umgebung, wenn die des Plans nicht passt] */
const SETTING = {
  'krise:reede': [BG_WATER, 'offshore near a coastline'], 'krise:leerhafen': [BG_WATER, 'in a container port by the sea'],
  'handel:container': [[...BG_WATER, 'industrie', 'kanal'], 'in a container port'], 'handel:kran': [BG_WATER, 'in a seaport'],
  'handel:hafen': [BG_WATER, 'in a seaport'], 'generic:leuchtturm': [['kueste', 'hafen', 'bucht', 'duenen'], 'on a rocky coast'],
  'energie:staudamm': [['berge', 'huegel', 'seewald', 'fluss'], 'in a mountain valley'], 'energie:windpark': [[...BG_LAND, 'industrie'], 'on open farmland'],
  'energie:solar': [BG_LAND, 'on open land'], 'energie:oelpumpe': [['felder', 'huegel', 'duenen', 'moor', 'industrie'], 'on flat open land'],
  'energie:pipeline': [BG_LAND, 'across open land'], 'energie:netz': [BG_LAND, 'across open countryside'], 'energie:kraftwerk': [[...BG_INDUSTRY, 'fluss'], 'in an industrial area by a river'],
  'energie:gastanks': [BG_INDUSTRY, 'in an industrial area'], 'energie:umspannwerk': [[...BG_INDUSTRY, ...BG_LAND], 'on the edge of a town'],
  'energie:dachsolar': [['vorstadt', 'huegel', 'altstadt'], 'in a suburb'],
  'agrar:weizen': [BG_FARM, 'in open farmland'], 'agrar:silos': [BG_FARM, 'in open farmland'], 'agrar:hof': [BG_FARM, 'in the countryside'],
  'agrar:maehdrescher': [BG_FARM, 'in open farmland'], 'agrar:weide': [[...BG_FARM, 'moor', 'kueste'], 'in green countryside'],
  'agrar:gewaechshaus': [BG_FARM, 'in flat farmland'], 'agrar:weinlese': [['weinberge', 'huegel', 'fluss'], 'on sunny vineyard hills'], 'agrar:bewaesserung': [BG_FARM, 'in open farmland'],
  'wetter:gewitter': [BG_FARM, 'over open farmland'], 'wetter:duerre': [['felder', 'huegel', 'weinberge', 'duenen'], 'in open farmland'],
  'wetter:hochwasser': [[...BG_CITY, 'fluss'], 'in a riverside town'], 'wetter:hitze': [BG_CITY, 'in a city'], 'wetter:schneesturm': [[...BG_CITY, 'berge'], 'in a town'],
  'handel:gueterzug': [[...BG_LAND, 'industrie'], 'through open countryside'], 'handel:lkw': [[...BG_LAND, 'industrie'], 'on a motorway through the countryside'],
  'handel:frachtflug': [['felder', 'industrie', 'huegel'], 'at a cargo airport'], 'verkehr:flughafen': [['felder', 'industrie', 'huegel', 'vorstadt'], 'on the outskirts of a city'],
  'verkehr:autobahn': [[...BG_LAND, 'industrie', 'vorstadt'], 'through the countryside'], 'verkehr:viadukt': [['huegel', 'berge', 'fluss', 'seewald'], 'over a river valley'],
  'handel:zoll': [['felder', 'huegel', 'berge', 'industrie'], 'at a land border'], 'krise:zaun': [['felder', 'huegel', 'berge', 'seewald'], 'at a land border'],
  'verkehr:tram': [BG_DOWNTOWN, 'in a city center'], 'verkehr:bushaltestelle': [BG_CITY, 'in a city street'], 'verkehr:bruecke': [BG_RIVER, 'over a river in a city'],
  'generic:stadtbruecke': [BG_RIVER, 'over a river in a city'], 'bau:brueckenbau': [[...BG_RIVER, 'huegel'], 'over a river'],
  'konsum:ladenzeile': [BG_CITY, 'in a town center'], 'konsum:markt': [BG_CITY, 'on a town square'], 'konsum:tueten': [BG_CITY, 'in a pedestrian zone'],
  'konsum:kaufhaus': [BG_CITY, 'in a city center'], 'konsum:cafe': [BG_CITY, 'in a town center'], 'konsum:schaufenster': [BG_CITY, 'in a shopping street'],
  'konsum:einkaufswagen': [[...BG_CITY, 'industrie'], 'on the edge of a town'], 'konsum:pakete': [['vorstadt', 'altstadt'], 'in a residential street'],
  'gesundheit:apotheke': [BG_CITY, 'in a shopping street'], 'boerse:bankfassade': [BG_DOWNTOWN, 'in a city center'], 'boerse:stier': [BG_DOWNTOWN, 'in a financial district'],
  'boerse:baer': [BG_DOWNTOWN, 'in a financial district'], 'firmen:glasturm': [['skyline', 'bankenviertel', 'bucht', 'fluss'], 'in a business district'],
  'firmen:bankturm': [['skyline', 'bankenviertel'], 'in a financial district'], 'politik:parlament': [BG_DOWNTOWN, 'in a capital city'],
  'politik:platz': [BG_DOWNTOWN, 'in a capital city'], 'politik:ministerium': [BG_DOWNTOWN, 'in a capital city'], 'politik:gericht': [BG_DOWNTOWN, 'in a city center'],
  'proteste:parlamentsdemo': [BG_DOWNTOWN, 'in a capital city'], 'generic:uhrturm': [['altstadt', 'kanal', 'fluss'], 'in a historic town'],
  'generic:brunnen': [['altstadt', 'kanal', 'skyline', 'vorstadt', 'promenade'], 'in a town'], 'generic:funkturm': [BG_CITY, 'above a city'],
  'firmen:werk': [BG_INDUSTRY, 'in an industrial area'], 'firmen:logistiksitz': [BG_INDUSTRY, 'in an industrial area'], 'firmen:insolvenz': [BG_INDUSTRY, 'in an industrial area'],
  'proteste:streik': [BG_INDUSTRY, 'in an industrial area'], 'bau:bagger': [[...BG_CITY, 'industrie', 'vorstadt', 'steinbruch'], 'in a town'],
};
/** Tageszeiten, die ein Motiv verträgt (sonst die erste) – Ernte nicht im Schnee, Hitze nicht im Regen */
const TOD_OK = {
  'wetter:hitze': ['day', 'dusk'], 'wetter:duerre': ['day', 'dusk'], 'wetter:regenbogen': ['day', 'dusk'], 'wetter:gewitter': ['storm'],
  'wetter:schneesturm': ['snow'], 'wetter:hochwasser': ['rain', 'overcast', 'day'], 'wetter:windhose': ['storm', 'overcast'],
  'agrar:weizen': ['day', 'dusk', 'dawn', 'overcast'], 'agrar:maehdrescher': ['day', 'dusk'], 'agrar:weinlese': ['day', 'dusk', 'overcast'],
  'agrar:bewaesserung': ['day', 'dusk', 'dawn'], 'agrar:weide': ['day', 'dawn', 'dusk', 'overcast', 'fog', 'rain'], 'konsum:cafe': ['day', 'dusk'],
  'konsum:markt': ['day', 'overcast', 'dawn'], 'konsum:kaufhaus': ['day', 'overcast'], 'proteste:mahnwache': ['day', 'overcast'], 'energie:solar': ['day', 'dawn', 'dusk', 'overcast'],
  'energie:dachsolar': ['day', 'dawn', 'dusk', 'overcast'], 'sport:ziel': ['day', 'overcast', 'dawn', 'dusk'], 'bau:rohbau': ['day', 'dawn', 'dusk', 'overcast', 'fog', 'rain', 'snow'],
};
/** Tageszeit des Plans → Tageszeit des Fotos (nur Tageslicht) */
export const PHOTO_DAY = { dawn: 'day', dusk: 'day', night: 'day' };
/** Wörter einer Beschreibung, die auf ein dunkles Foto deuten (ältere Fotos: imagegen.js holt sie neu) */
export const DARK_RE = /\b(at night|night sky|at dusk|at dawn|evening light|morning light|street lights|artificial lighting at night)\b/i;
/** Menschen nur, wo sie hingehören */
const PEOPLE = 'Only ordinary anonymous people where they would naturally be, doing what they would really do there.';
const NOBODY = 'No people in the scene.';

// Fotos zusätzlicher Motive: wo sie hingehören
for (const k of ['foto:buero', 'foto:cyber', 'foto:autowerk', 'foto:kaffee', 'foto:ruestung', 'foto:waehrung', 'foto:supermarkt', 'foto:software', 'foto:fabrik', 'foto:pharma', 'foto:konferenz', 'foto:handelskammer']) ROOM.add(k);
VAULT.add('foto:gold');
Object.assign(SETTING, {
  'foto:stellenabbau': [BG_DOWNTOWN, 'in a business district'], 'foto:autohaus': [[...BG_CITY, 'industrie'], 'on the edge of a town'],
  'foto:ekauto': [[...BG_CITY, 'vorstadt'], 'in a city street'], 'foto:immobilien': [['vorstadt', 'altstadt', 'huegel'], 'in a suburb'],
  'foto:telekom': [BG_CITY, 'in a city street'], 'foto:bahn': [['felder', 'huegel', 'fluss', 'industrie', 'vorstadt'], 'at a rail yard'], 'foto:reederei': [['kueste', 'bucht'], 'on the open sea'],
});

/**
 * Thema der Meldung → Motiv des Fotos. Gesucht wird in der Schlagzeile und im Meldungstext des Spiels (Wiborien-Fassung,
 * nie im Feedtext); die erste passende Regel gilt, spezielle Themen stehen vor allgemeinen. Ohne Treffer bleibt das Motiv
 * der gezeichneten Szene. In die Beschreibung gelangt nur der feste englische Text des Motivs.
 */
export const FOTO_RULES = [
  [/cyber|hacker|angriff aus dem netz|datenleck|schadsoftware|it-sicherheit/, 'foto:cyber'],
  [/stellenabbau|stellen ab|entlass|kündigungswelle|jobabbau|streicht .*stellen/, 'foto:stellenabbau'],
  [/elektroauto|e-auto|ladesäule|ladestation|elektromobil/, 'foto:ekauto'],
  [/autobauer|autoindustrie|autowerk|autokonzern|fahrzeugbau|zulieferer/, 'foto:autowerk'],
  [/autos|automarkt|neuwagen|autohändler|autohäuser|pkw/, 'foto:autohaus'],
  [/halbleiter|chip/, 'technik:chip'],
  [/rechenzentr|cloud|künstliche intelligenz|\bki\b/, 'technik:rechenzentrum'],
  [/software|digitalbranche|technologiekonzern|technologiewerte|it-branche|tech-branche/, 'foto:software'],
  [/telekom|mobilfunk|glasfaser|breitband|netzausbau/, 'foto:telekom'],
  [/kakao|kaffee/, 'foto:kaffee'],
  [/rüstung|verteidigung/, 'foto:ruestung'],
  [/goldpreis|\bgold\b|sichere häfen|sicheren hafen/, 'foto:gold'],
  [/solar|photovoltaik/, 'energie:solar'],
  [/windkraft|windpark|windräder|windenergie/, 'energie:windpark'],
  [/ölpreis|\böl\b|rohöl|ölförder|förderkartell|petrolia/, 'energie:oelpumpe'],
  [/gaspreis|erdgas|gasspeicher|flüssiggas/, 'energie:gastanks'],
  [/strompreis|stromnetz|stromversorg|versorger|versorgungswirtschaft|energieversorg/, 'energie:netz'],
  [/fluggesellschaft|luftfahrt|flughafen|airline|flugverkehr/, 'verkehr:flughafen'],
  [/bahnlogistik|güterverkehr auf der schiene|bahn\b|eisenbahn|güterzug/, 'foto:bahn'],
  [/reeder|frachtraten|containerschiff|seefracht/, 'foto:reederei'],
  [/spediteur|lastwagen|lkw|logistikwerte|logistik/, 'handel:lkw'],
  [/hafen|nordhafen|umschlag/, 'handel:kran'],
  [/zoll|handelsstreit|handelskrieg|handelskonflikt|strafzöll/, 'handel:container'],
  [/export|ausfuhr/, 'handel:container'],
  [/zinsentscheid|leitzins|zentralbank|währungshüter|notenbank|zinserhöhung|zinssenkung|drehen an der zinsschraube/, 'boerse:zinsentscheid'],
  [/anleihe|rendite|verlangen mehr zinsen|staatsschulden/, 'firmen:bankturm'],
  [/währung(?!sraum|shüter)|devisen|wechselkurs/, 'foto:waehrung'],
  [/faule kredite|banken|bankensektor|kreditinstitut/, 'boerse:bankfassade'],
  [/hauspreise|immobilien|wohnungsmarkt|mieten|baugenehmigung/, 'foto:immobilien'],
  [/bauwirtschaft|baubranche|baustelle|wohnungsbau/, 'bau:rohbau'],
  [/inflation|teuerung|preise steigen|verbraucherpreise|immer teurer/, 'foto:supermarkt'],
  [/einzelhandel|innenstädte|kauflaune|konsum|verbraucher|kunden kaufen/, 'konsum:ladenzeile'],
  [/arbeitsmarkt|arbeitslos|jobmotor|beschäftigung/, 'politik:jobboerse'],
  [/insolvenz|pleite/, 'firmen:insolvenz'],
  [/gerettet|rettung|gläubiger/, 'politik:runde'],
  [/pharma|medikament|arznei|impfstoff/, 'foto:pharma'],
  [/krankenhaus|klinik|gesundheitswesen/, 'gesundheit:klinik'],
  [/ernte|landwirt|getreide|weizen/, 'agrar:weizen'],
  [/industrie|produktion|fabrik|werke|betriebe/, 'foto:fabrik'],
  [/handelskammer|unternehmerverband|wirtschaftsrat/, 'foto:handelskammer'],
  [/streik|gewerkschaft/, 'proteste:streik'],
  [/wahl|parlament|regierung|minister/, 'politik:parlament'],
];

/** Motiv des Fotos zum Thema der Meldung (title, text: Spieltexte) oder null */
export function fotoMotif(title, text = '') {
  const head = String(title ?? '').toLowerCase();
  // zuerst in der Schlagzeile: sie sagt, worum es geht
  for (const [re, m] of FOTO_RULES) if (re.test(head)) return m;
  // Marktbericht (Index, Börse, Kurse): das Motiv der Szene bleibt, der Text zählt dann oft nur Branchen auf
  if (MARKET_HEAD.test(head)) return null;
  // sonst nur der erste Satz des Textes (weiter hinten stehen Nebenthemen)
  const first = `${head} ${firstSentence(text).toLowerCase()}`;
  for (const [re, m] of FOTO_RULES) if (re.test(first)) return m;
  return null;
}
/** Schlagzeile eines Marktberichts (Leitindex, Börse, Kurse, Handelstag) */
const MARKET_HEAD = /wibo-\d|leitindex|\bindex|indizes|börse|\bkurse?\b|kursrutsch|kurssturz|punkte|handelstag|parkett|marktbericht|\bdax|gewinner und verlierer|anleger|\bmärkte\b|\bmarkt\b/;
/** erster Satz eines Textes (höchstens 240 Zeichen) */
function firstSentence(text) {
  const s = String(text ?? '').trim();
  const m = /^.{20,}?[.!?](?=\s|$)/s.exec(s);
  return (m ? m[0] : s).slice(0, 240);
}

/** deutsche Bildunterschrift der Fotos, die keine Vektorszene haben (fotoMotif) */
const FOTO_DE = {
  'foto:buero': 'Großraumbüro mit Beschäftigten an ihren Schreibtischen',
  'foto:stellenabbau': 'Beschäftigte tragen Kartons mit ihren Sachen aus dem Bürogebäude',
  'foto:cyber': 'Leitstand der IT-Sicherheit mit vielen Bildschirmen',
  'foto:autowerk': 'Montageband mit Karosserien in einer Autofabrik',
  'foto:autohaus': 'Autohaus mit Reihen von Neuwagen',
  'foto:ekauto': 'Elektroauto an einer Ladesäule',
  'foto:kaffee': 'Kaffee- und Kakaobohnen in einer Rösterei',
  'foto:ruestung': 'Werkhalle der Rüstungsindustrie mit grauen Fahrzeugwannen',
  'foto:waehrung': 'Zählmaschine für Banknoten und Münzen in einer Bank',
  'foto:gold': 'Goldbarren im Tresor',
  'foto:immobilien': 'Wohnhäuser mit Maklerschild im Vorgarten',
  'foto:supermarkt': 'Kundschaft vergleicht Preise am Supermarktregal',
  'foto:telekom': 'Techniker verlegen Glasfaserkabel',
  'foto:software': 'Softwareentwickler besprechen Code an großen Bildschirmen',
  'foto:fabrik': 'Produktionshalle mit Maschinen',
  'foto:bahn': 'Güterzug mit Containern am Rangierbahnhof',
  'foto:reederei': 'Containerschiff auf hoher See',
  'foto:pharma': 'Pharma-Produktion mit Beschäftigten in Schutzanzügen',
  'foto:konferenz': 'Fachpublikum bei einem Vortrag im Konferenzsaal',
  'foto:handelskammer': 'Empfang der Handelskammer',
};
/**
 * Bildunterschrift zum Foto eines Plans: was das Foto zeigt (Motiv nach fitPlan), ohne Ort und Tageszeit, die das
 * Bildmodell frei gestaltet → Text oder null
 */
export function photoCap(plan) {
  const ref = `${plan?.cat}:${plan?.motif}`;
  if (FOTO_DE[ref]) return FOTO_DE[ref];
  const m = MOTIFS[plan?.cat]?.find?.((x) => x.k === plan?.motif);
  const topic = plan?.desc && m?.label && !m.label.startsWith(plan.desc) ? `${plan.desc} – ` : '';
  return m?.label ? `${topic}${m.label}` : null;
}
/** Plan mit dem Motiv zum Thema der Meldung (Umgebung, Tageszeit und Stimmung bleiben) */
export function fitPlan(plan, title, text = '') {
  const m = fotoMotif(title, text);
  if (!m || !MOTIF_EN[m]) return plan;
  const [cat, motif] = m.split(':');
  return { ...plan, cat, motif };
}

/** Treffer der Prüfung auf Namen der echten Welt (kicheck.js) oder null */
export function realHit(s) {
  for (const re of REAL) { re.lastIndex = 0; const m = re.exec(String(s ?? '')); if (m) return m[0]; }
  return null;
}

/** neutrale Ersatzbeschreibung (ohne Bezug zur Meldung) */
export const NEUTRAL = `Press photo of ${GENERIC} in a small invented city in daylight, wide-angle shot, neutral documentary atmosphere.`;

/**
 * Beschreibung zu einem Szenenplan. variant > 0: andere Bildaufteilung (zweiter Versuch nach einer Ablehnung).
 * → {prompt, motif, tod, neutral}
 */
export function promptFor(plan, { variant = 0 } = {}) {
  const ref = `${plan?.cat}:${plan?.motif}`;
  const what = MOTIF_EN[ref] ?? GENERIC;
  const ok = TOD_OK[ref];
  let tod = TODS[plan?.tod] ? plan.tod : 'day';
  if (ok && !ok.includes(tod)) tod = ok[0];
  // Fotos immer bei Tageslicht (seit 0.219: Nachtfotos waren zu dunkel): Morgen, Abend und Nacht werden Tag. Die Zeichnung
  // behält ihre Tageszeit; gtod des Fotos ist danach nie eine Nacht.
  tod = PHOTO_DAY[tod] ?? tod;
  // tod geht als gtod an die Meldung: Danach legt das Spiel die bewegte Wetterebene über das Foto. Drinnen und bei
  // Nahaufnahmen darf es darüber nicht regnen oder schneien – dort bleibt eine Tageszeit ohne Wetter.
  const dry = (t) => (TODS[t]?.wx ? (t === 'snow' || t === 'fog' ? 'overcast' : t === 'storm' || t === 'rain' ? 'overcast' : 'day') : t);
  let where, people = PEOPLE, frame = FRAME_EN[plan?.framing] ?? FRAME_EN.wide;
  if (MACRO.has(ref)) { where = 'on a plain neutral background, soft even light'; people = ''; frame = 'macro close-up'; tod = 'day'; }
  else if (VAULT.has(ref)) { where = 'inside a windowless room, lit only by artificial interior lighting, no windows and no daylight'; tod = 'day'; }
  else if (ROOM.has(ref)) { where = `inside a building, ${TOD_ROOM[tod]}`; tod = dry(tod); }
  else {
    const set = SETTING[ref];
    const bg = plan?.bg;
    const place = set && !set[0].includes(bg) ? set[1] : BG_EN[bg] ?? set?.[1] ?? 'in a small city';
    where = `outdoors ${place}, ${TOD_EN[tod]}`;
    if (EMPTY.has(ref)) people = NOBODY;
  }
  const vary = variant > 0 ? ` Alternative composition number ${variant + 1}, different camera position.` : '';
  let prompt = `Press photo of ${what}, ${where}, ${frame}, ${moodEn(Number(plan?.mood) || 0)}.${vary}${people ? ` ${people}` : ''} ${SUFFIX}`;
  let neutral = false;
  if (realHit(prompt)) { prompt = `${NEUTRAL}${vary} ${PEOPLE} ${SUFFIX}`; neutral = true; }
  return { prompt, motif: ref, tod, neutral };
}

/**
 * Szenenplan zu einer Meldung wie im Spiel (newsart.js newsSpec, Variante 0). stocks: Map Symbol → Wert (Branche, Name).
 * Nur Rubrik, Kennung, Titel der Spielmeldung, Symbol und Stimmung zählen für die Wahl des Motivs – in die Beschreibung
 * gelangt davon kein Wort.
 */
export function newsPlanFor(n, stocks = null) {
  syncNames(stocks);
  const st = n?.symbol && typeof stocks?.get === 'function' ? stocks.get(n.symbol) : null;
  let spec;
  try { spec = newsSpec(n, { sector: st?.sector, name: st?.name, cat: newsCat(n) }); } catch { spec = { seed: String(n?.id ?? ''), category: 'generic', mood: 0 }; }
  return fitPlan(planScene({ ...spec, variant: 0, w: 320, h: 180 }), n?.title, n?.press?.text ?? '');
}

/** Teil der Beschreibung, der die Szene festlegt (erster Satz: Motiv, Ort, Licht, Ausschnitt, Stimmung) – ohne Bildaufteilung */
export const sceneOf = (prompt) => String(prompt ?? '').split('.')[0];

// Firmennamen an den Bildbezug geben (Wörter im Namen zählen nicht als Thema) – wie im Spiel (ill.js) und am E-Ink (sceneart.js)
let namesSig = '';
function syncNames(stocks) {
  if (typeof stocks?.values !== 'function') return;
  const list = [];
  for (const s of stocks.values()) if (s && (s.kind === 'stock' || !s.kind) && s.name) list.push(s.name);
  const sig = `${list.length}|${list[0] ?? ''}|${list.at(-1) ?? ''}`;
  if (sig !== namesSig) { namesSig = sig; setFirmNames(list); }
}

/**
 * Bilder der Titelseite einer Ausgabe der Schlussglocke wie im Spiel (press.js frontHtml: frontSpecs, articlePlan mit
 * Startwert „<Ausgabe>|lead“ bzw. „<Ausgabe>|<Rubrik>“). → [{key, a (Artikel), plan}]. Kicker, Überschrift und Text wählen nur
 * das Motiv; in die Beschreibung gelangt davon kein Wort.
 */
export function paperPlans(issue, stocks = null) {
  syncNames(stocks);
  return frontSpecs(issue).filter((sp) => sp.a?.title).map((sp) => {
    const st = sp.a.symbol && typeof stocks?.get === 'function' ? stocks.get(sp.a.symbol) : null;
    let plan;
    try { plan = planScene({ ...articleSpec(sp.a, { seed: sp.seed, category: sp.category, mood: sp.mood, sector: st?.sector, name: st?.name }), w: 320, h: 180 }); }
    catch { plan = planScene({ seed: sp.seed, category: sp.category ?? 'generic', mood: sp.mood, w: 320, h: 180 }); }
    return { key: sp.key, a: sp.a, plan: fitPlan(plan, sp.a.title, sp.a.text ?? '') };
  });
}

// ---------------------------------------------------------------- Firmensitze (Stufe 3)
// Foto des Firmensitzes (nur bei Tag): Bauform nach Stufe und Branche wie in der Zeichnung (public/js/art/v3/firma.js firmKind), Firmenfarbe
// wie traits. Jede Firma bekommt aus ihrem Startwert ein eigenes Gebäude: Baustil aus einem Wörterbuch je Bauform (nach
// Branche gewichtet), Höhe, Fassadenmaterial und -farbe, Fenster, Dach, Eingang, Vordergrund, Umgebung und Kamerastandpunkt
// als eigene Merkmale; Branchendetail aus einem festen Wörterbuch. Immer Tageslicht, nie Wetter. Zustand: normal, Krise (Gerüst, dunkle Fenster,
// leerer Vorplatz) oder Baustelle (Turmdrehkran neben dem Haus). Kein Name, kein Kürzel, keine Region: Das Firmenschild
// ist eine leere Tafel in der Firmenfarbe.

/** Firmenfarbe (traits.band) → Worte */
const BAND_EN = { '#2f5d8a': 'deep blue', '#b8413c': 'brick red', '#2e7d4f': 'forest green', '#c98a2b': 'amber', '#5a4b8a': 'violet' };
/** Fassadenmaterial mit Farbe je Gruppe (masonry: Stein, Putz, Ziegel; light: Holz, Metall; glass: Glas) */
export const HQ_MATERIAL_EN = {
  masonry: ['red brick', 'dark brown clinker brick', 'pale yellow brick', 'warm sandstone', 'pale limestone', 'white render', 'light grey render', 'ochre render',
    'board-marked exposed concrete', 'terracotta panels', 'white glazed ceramic tiles', 'dark grey slate panels'],
  light: ['vertical larch timber cladding', 'anthracite metal panels', 'weathered rust-brown steel panels', 'silver corrugated aluminium', 'white metal panels', 'dark-stained timber boards'],
  glass: ['clear glass', 'blue-green tinted glass', 'bronze tinted glass', 'smoky grey glass', 'glass with white ceramic fritting'],
};
/** Fensterbild je Materialgruppe */
const HQ_WINDOWS_EN = {
  masonry: ['tall narrow windows in a regular grid', 'long horizontal ribbon windows', 'deep-set square windows', 'large windows with slim dark frames', 'arched windows on the ground floor and square windows above'],
  light: ['long horizontal ribbon windows', 'large square windows with slim dark frames', 'staggered windows of different sizes'],
  glass: ['floor-to-ceiling glazing with slim mullions', 'glazing with horizontal white sunshade louvres', 'glazing with vertical aluminium fins'],
};
/** Dachform (niedrige Bauten) bzw. Turmkrone */
const HQ_ROOF_EN = {
  low: ['a flat roof with a roof terrace', 'a planted green roof', 'a dark slate mansard roof', 'a shallow pitched zinc roof', 'a flat roof with a slim overhanging edge'],
  tower: ['a flat crown hiding the roof plant', 'a slanted glass crown', 'a crown of open steel framing', 'a stepped crown'],
};
/** Eingang */
const HQ_ENTRY_EN = ['a glazed revolving door under a cantilevered canopy', 'a recessed double-height glass entrance', 'a wide flight of stone steps with a ramp', 'an entrance under a steel-and-glass canopy',
  'an arched entrance doorway', 'an entrance porch with timber posts', 'an entrance set back behind a row of slim columns'];
/** Höhe je Bauform */
const HQ_HEIGHT_EN = {
  klein: ['two-storey', 'three-storey', 'three-storey'], buero: ['four-storey', 'five-storey', 'six-storey', 'seven-storey', 'eight-storey'], werk: ['three-storey', 'four-storey'],
  turm: ['about twenty storeys', 'about twenty-eight storeys', 'about thirty-five storeys', 'about forty-five storeys'], campus: ['two-storey', 'three-storey', 'four-storey'],
};
/**
 * Baustil je Bauform (firmKind): t mit {h} = Höhe; mat: Materialgruppe (null = steht im Stil); win: Fensterbild, wenn mat null ist
 * (ohne: Fenster stehen im Stil); roof: false = Dach steht im Stil;
 * water: steht am Wasser (Vordergrund Kai), hill: am Hang; prefer: Branchen, für die der Stil doppelt zählt
 */
export const HQ_STYLES = {
  garage: [
    { t: 'a two-storey 1970s office and workshop building with a flat roof and long ribbon windows', mat: 'masonry', roof: false },
    { t: 'an older red-brick workshop building with tall steel-framed windows and a small two-storey office wing', mat: null, roof: false },
    { t: 'a single-storey 1980s commercial building with a low-pitched roof and a small office at the front', mat: 'masonry', roof: false },
    { t: 'a two-storey office house with a hipped roof in front of a low workshop hall', mat: 'masonry', roof: false },
    { t: 'a 1960s workshop building with a sawtooth roof and an adjoining small office block', mat: null, roof: false },
    { t: 'a modest two-storey commercial building clad in metal panels with a flat roof', mat: 'light', roof: false },
    { t: 'a former farm building converted decades ago into a small works, with a large tiled roof', mat: null, roof: false },
  ],
  klein: [
    { t: 'a {h} late-19th-century townhouse with ornate window surrounds, converted into offices', mat: 'masonry' },
    { t: 'a small {h} glass-and-timber pavilion office', mat: null, win: 'glass', roof: false },
    { t: 'a {h} former workshop with large steel-framed windows, converted into offices', mat: 'masonry' },
    { t: 'a {h} corner building with the office above a glazed ground floor', mat: 'masonry' },
    { t: 'a {h} villa with a small garden, converted into offices', mat: 'masonry' },
    { t: 'a narrow {h} modern infill building between older houses', mat: 'light' },
    { t: 'a {h} red-brick warehouse by the water, converted into offices', mat: null, win: 'masonry', water: true },
    { t: 'a {h} modular office building', mat: 'light' },
  ],
  buero: [
    { t: 'a {h} brick industrial loft building with large steel-framed windows', mat: null },
    { t: 'a {h} red-brick office building from around 1900 with a small clock tower whose plain dial has no numerals', mat: null, win: 'masonry', roof: false, prefer: ['banks', 'realestate', 'consumer'] },
    { t: 'a {h} brutalist office block of board-marked concrete with deep window recesses', mat: null },
    { t: 'a {h} office building with a gently curved facade', mat: 'glass' },
    { t: 'a long, low {h} timber-and-glass office building', mat: null, win: 'glass' },
    { t: 'a {h} former warehouse by the water, converted into offices', mat: 'masonry', water: true },
    { t: 'a {h} neoclassical stone building with columns at the entrance, like an old bank', mat: null, win: 'masonry', roof: false, prefer: ['banks', 'realestate'] },
    { t: 'a {h} white modernist cube resting on slender columns', mat: null, win: 'glass' },
    { t: 'a {h} terraced building with stepped roof terraces planted with shrubs', mat: 'masonry', roof: false, prefer: ['energy', 'health', 'pharma'] },
    { t: 'a {h} office building with a projecting upper floor', mat: 'light' },
    { t: 'a {h} L-shaped office building around a courtyard', mat: 'masonry' },
    { t: 'a {h} office building with a double-skin glass facade', mat: 'glass', prefer: ['tech', 'telecom', 'media'] },
  ],
  werk: [
    { t: 'a factory site with a steel-frame production hall with a sawtooth roof, a tall brick chimney and a {h} administration building', mat: 'masonry', roof: false },
    { t: 'a red-brick factory complex with tall arched windows, a brick chimney and a {h} administration wing', mat: null, roof: false },
    { t: 'a modern production hall clad in silver corrugated metal with a glazed {h} office block at its front', mat: null, roof: false },
    { t: 'a converted historic {h} mill building next to new production halls', mat: 'masonry', roof: false },
    { t: 'a long white high-bay warehouse hall with a {h} office head building', mat: 'light', roof: false },
    { t: 'several concrete production halls with barrel-vaulted roofs and a {h} administration building', mat: 'masonry', roof: false },
    { t: 'a factory with a row of tall grey silos beside a {h} administration building', mat: 'light', roof: false, prefer: ['materials', 'industry'] },
  ],
  turm: [
    { t: 'a glass tower of {h} with gently rounded corners', mat: 'glass' },
    { t: 'a round cylindrical tower of {h}', mat: 'glass' },
    { t: 'a stepped tower of {h} with setbacks and planted roof terraces', mat: 'masonry', roof: false },
    { t: 'a slender rectangular tower of {h} with vertical stone ribs and a columned entrance portico', mat: null, prefer: ['banks', 'realestate'] },
    { t: 'a tower of {h} with a crisscross steel lattice on its glass facade', mat: null },
    { t: 'a tower of {h} standing on a broad low podium building', mat: 'glass' },
    { t: 'a tower of {h} with horizontal white sunshade louvres on every floor', mat: null },
    { t: 'a brick-clad tower of {h} with deep-set windows', mat: null, prefer: ['banks', 'realestate', 'consumer'] },
    { t: 'a twisting tower of {h} whose floors turn slightly one above the other', mat: 'glass', prefer: ['tech', 'media', 'telecom'] },
  ],
  campus: [
    { t: 'a corporate campus of low {h} timber-and-glass buildings connected by covered walkways', mat: null },
    { t: 'a ring-shaped {h} building around a large green inner courtyard', mat: 'masonry' },
    { t: 'a group of {h} buildings with planted green roofs stepping down a gentle slope', mat: 'light', roof: false, hill: true },
    { t: 'a cluster of white cubic {h} buildings around a central square', mat: null, win: 'light' },
    { t: 'a converted factory campus of old brick halls and new {h} glass buildings', mat: null, roof: false },
    { t: 'a long curved {h} building with continuous glass facades along the shore', mat: null, water: true },
    { t: 'a campus of {h} buildings with dark timber facades among old trees', mat: null, win: 'light' },
  ],
};
/** Vordergrund (Umgebung direkt am Haus) je Bauform; bg: nur mit diesen Hintergründen (am Wasser, am Hang) */
const HQ_FORE_EN = {
  garage: [{ t: 'in a small business park at the edge of a town' }, { t: 'on a quiet commercial street with older workshops' }, { t: 'on the edge of a village with fields behind' }, { t: 'on a side street with parked cars' }],
  low: [{ t: 'seen across a tree-lined street' }, { t: 'with a parking lot in front' }, { t: 'on a quay by the water', bg: ['fluss', 'kanal', 'hafen', 'bucht'] }, { t: 'facing an open paved plaza' }, { t: 'on a gentle hillside', bg: ['huegel', 'weinberge', 'berge'] },
    { t: 'with a small park and benches in front' }, { t: 'at a busy crossroads with cyclists' }, { t: 'behind a low wall and a hedge' }],
  werk: [{ t: 'with a large industrial yard and parked trucks' }, { t: 'with a staff parking lot and a gatehouse' }, { t: 'beside a railway siding with freight wagons' }, { t: 'on a canal quay with a loading crane', bg: ['kanal', 'hafen'] }],
  turm: [{ t: 'rising from a wide paved plaza' }, { t: 'on a wide avenue with trees' }, { t: 'on a riverside quay', bg: ['fluss', 'bucht'] }, { t: 'beside a small city park' }, { t: 'next to a busy road junction' }],
  campus: [{ t: 'set among lawns and old trees' }, { t: 'on a gentle hillside', bg: ['huegel', 'weinberge', 'berge'] }, { t: 'by a lake shore', bg: ['seewald', 'promenade'] }, { t: 'beside a large staff parking lot screened by trees' }],
};
/** Hintergrund (Umgebung, BG_EN) je Bauform, wenn der Vordergrund keinen verlangt */
const HQ_BG = {
  garage: ['vorstadt', 'felder', 'huegel', 'weinberge', 'fluss'],
  klein: ['altstadt', 'vorstadt', 'kanal', 'fluss', 'promenade', 'huegel'],
  buero: ['skyline', 'vorstadt', 'bankenviertel', 'altstadt', 'huegel', 'felder', 'berge'],
  werk: ['industrie', 'hafen', 'felder', 'steinbruch', 'vorstadt', 'berge'],
  turm: ['skyline', 'bankenviertel', 'altstadt', 'berge'],
  campus: ['huegel', 'seewald', 'felder', 'weinberge', 'berge', 'kueste'],
};
/** Kamerastandpunkt */
const HQ_CAMERA_EN = {
  garage: ['view from the street across the yard', 'corner view from the pavement', 'slightly elevated view from across the street'],
  low: ['frontal architectural view from across the street', 'corner view showing two facades', 'slightly elevated view from a neighbouring building', 'street-level view from the pavement', 'angled view from the far side of the forecourt'],
  turm: ['low-angle view from the foot of the tower', 'corner view from across a wide street', 'elevated view from a neighbouring building showing the full height', 'distant view across open space showing the whole tower'],
};
/** Branche → Detail am Sitz (ab Stufe 2; kleinere Sitze ohne) */
export const HQ_SECTOR_EN = {
  tech: 'rooftop antennas and a row of cooling units on the roof',
  energy: 'solar panels on the roof and a few wind turbines far away on the horizon',
  utilities: 'a small fenced electrical substation beside the building',
  auto: 'rows of new cars parked in the yard and a short test track',
  banks: 'a dignified entrance with polished stone steps',
  pharma: 'a laboratory wing with exhaust stacks on the roof',
  health: 'a laboratory wing with white ventilation units on the roof',
  consumer: 'delivery vans at a loading bay and a showroom window on the ground floor',
  industry: 'stacked steel parts and a forklift in the yard',
  defense: 'a high security fence with a gatehouse around the site',
  realestate: 'carefully landscaped grounds with a fountain in the forecourt',
  telecom: 'a tall lattice telecommunications mast with antennas next to the building',
  logistics: 'loading docks with trucks and stacked plain shipping containers',
  media: 'a satellite dish on the roof and a glass-walled studio wing on the ground floor',
  materials: 'storage tanks and pipe bridges next to the building',
};
/** Licht des Fotos: immer Tag, kein Wetter (seit 0.219 keine Nachtfotos mehr: zu dunkel, und ein unabhängig erzeugtes
 * Nachtfoto zeigte ein anderes Gebäude als das Tagfoto) */
const HQ_LIGHT_EN = 'in natural daylight, soft shadows';
/** Zustand → Bild */
const HQ_STATE_EN = {
  normal: '',
  krise: 'The company is in crisis: scaffolding with grey safety netting covers part of the facade, many windows are dark, the forecourt is empty.',
  bau: 'Next to the building an extension is under construction: a tall tower crane, a concrete building shell with scaffolding and a construction fence.',
  bauKlein: 'Next to the buildings an extension is under construction: a small mobile crane, a concrete building shell and a construction fence.',
};
/** Zustand zu {crisis, build}: Krise geht vor Baustelle */
export const hqState = (f) => (f?.crisis ? 'krise' : f?.build ? 'bau' : 'normal');
/** Kennung (zugleich ref in genimages): firma|<Kürzel>|<Stufe>|<normal|krise|bau>|<day|night>; seit 0.219 nur noch day
 * (night nur bei alten Zeilen) */
export const hqRef = (f, tod) => `firma|${f?.sym ?? ''}|${Math.max(0, Math.min(4, Number(f?.stage) | 0))}|${hqState(f)}|${tod === 'night' ? 'night' : 'day'}`;
/** Kennung zerlegen → {sym, stage, state, tod} oder null */
export function hqParse(ref) {
  const m = /^firma\|(.+)\|([0-4])\|(normal|krise|bau)\|(day|night)$/.exec(String(ref ?? ''));
  return m ? { sym: m[1], stage: Number(m[2]), state: m[3], tod: m[4] } : null;
}

/** Zufallszahl zum Startwert der Firma und einem Merkmal (fest, gut gemischt) */
function hqHash(sym, what) {
  let h = hashStr(`hqfoto|${sym ?? ''}|${what}`);
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16;
  return h >>> 0;
}
export const hqPick = (sym, what, list) => list[hqHash(sym, what) % list.length];

/**
 * feste Merkmale des Firmensitzes in Worten – aus dem Startwert der Firma (Kürzel), der Bauform (Stufe, Branche) und der
 * Branche, gleich für normal, Krise und Baustelle: Baustil, Höhe, Fassadenmaterial und -farbe, Fenster, Dach, Eingang,
 * Vordergrund, Umgebung und Kamerastandpunkt. Material und Firmenfarbe hängen nur an der Firma (bleiben über alle Stufen).
 * → {kind, style, building, material, brand, bg, fore, where, camera}
 */
export function hqLook(sym, sector, stage) {
  const kind = firmKind({ stage, sector });
  const t = firmTraits(sym);
  const brand = BAND_EN[t.band] ?? 'deep blue';
  const pool = [];
  for (const s of HQ_STYLES[kind]) for (let i = 0; i < (s.prefer?.includes(sector) ? 2 : 1); i++) pool.push(s);
  const style = hqPick(sym, `stil|${kind}`, pool);
  const idx = HQ_STYLES[kind].indexOf(style);
  const h = HQ_HEIGHT_EN[kind] ? hqPick(sym, `hoehe|${kind}`, HQ_HEIGHT_EN[kind]) : '';
  const parts = [style.t.replace('{h}', h).replace(/\ba (?=[aeio])/g, 'an ')];
  const material = style.mat ? hqPick(sym, `material|${style.mat}`, HQ_MATERIAL_EN[style.mat]) : null;
  const detail = kind !== 'garage' && kind !== 'klein' ? HQ_SECTOR_EN[sector] ?? '' : '';
  if (kind !== 'garage') {
    const wg = style.mat ?? style.win, win = wg ? hqPick(sym, `fenster|${wg}`, HQ_WINDOWS_EN[wg].filter((x) => kind !== 'turm' || !/arched/.test(x))) : null;
    if (material || win) parts.push(material && win ? `with a facade of ${material} and ${win}` : material ? `with a facade of ${material}` : `with ${win}`);
    if (style.roof !== false) parts.push(kind === 'turm' ? `topped by ${hqPick(sym, 'krone', HQ_ROOF_EN.tower)}` : `under ${hqPick(sym, 'dach', HQ_ROOF_EN.low)}`);
    if (!/entrance/.test(detail) && !/entrance/.test(style.t)) parts.push(`entered through ${hqPick(sym, `eingang|${kind}`, kind === 'turm' ? HQ_ENTRY_EN.slice(0, 4) : HQ_ENTRY_EN)}`);
  } else {
    if (material) parts.push(`with walls of ${material}`);
    // Stufe 0 (Schlüssel „garage“): Betrieb eines eingeführten kleinen Mittelständlers, etwas in die Jahre gekommen
    const shed = hqPick(sym, 'werkstatt', ['a low workshop hall of corrugated metal', 'a small brick production hall', 'a single-storey workshop hall with skylights', 'a small storage and workshop hall']);
    const drive = hqPick(sym, 'zufahrt', ['an asphalt yard with a few staff cars and a delivery van', 'a paved yard with stacked pallets', 'a small yard with a company van and staff cars']);
    parts.push(`and beside it ${shed} whose wide roller door stands open, showing workbenches, machines and shelves inside, ${drive} in front; the premises look somewhat dated but well kept`);
  }
  if (detail) parts.push(`with ${detail}`);
  const fores = HQ_FORE_EN[kind === 'garage' || kind === 'werk' || kind === 'turm' || kind === 'campus' ? kind : 'low'];
  const fit = style.water ? fores.filter((x) => /quay|shore/.test(x.t)) : style.hill ? fores.filter((x) => /hillside/.test(x.t)) : fores;
  const fore = hqPick(sym, `vorn|${kind}`, fit.length ? fit : fores);
  const bg = hqPick(sym, `umgebung|${kind}`, fore.bg ?? HQ_BG[kind]);
  const camera = hqPick(sym, `kamera|${kind}`, HQ_CAMERA_EN[kind === 'garage' || kind === 'turm' ? kind : 'low']);
  return { kind, style: `${kind}:${idx}`, building: parts.join(', '), material, brand, bg, fore: fore.t, where: `${fore.t}, ${BG_EN[bg] ?? 'in a small city'}`, camera };
}

/** neutrale Ersatzbeschreibung eines Firmensitzes (ohne Bezug zur Firma) */
export const HQ_NEUTRAL = 'Press photo of the headquarters of a fictional company: a modern five-storey office building with a forecourt in a small invented city';

/**
 * Beschreibung des Firmensitz-Fotos (immer bei Tag). f: {sym, sector, stage, crisis, build, look}; look {brand, tone}: Farbe und
 * Farbstimmung der Bildserie einer Spielerfirma (imageserie.js firmLook), damit Gebäude und Innenbilder zusammenpassen; variant > 0: andere
 * Kameraposition (zweiter Versuch). → {prompt, ref, tod ('day'), state, kind, neutral}. Kürzel und Branche wählen nur
 * Merkmale; in die Beschreibung gelangt nur fester englischer Text. Der erste Satz (sceneOf) beschreibt das Gebäude: Passt er
 * bei einem gespeicherten Foto nicht mehr, holt imagegen.js das Foto neu.
 */
export function hqPrompt(f = {}, { variant = 0 } = {}) {
  const stage = Math.max(0, Math.min(4, Number(f.stage) | 0));
  const tod = 'day';
  const state = hqState(f);
  const look = hqLook(f.sym, f.sector, stage);
  const light = HQ_LIGHT_EN;
  const st = state === 'bau' && look.kind === 'garage' ? HQ_STATE_EN.bauKlein : HQ_STATE_EN[state];
  const sign = `Entrance canopy and a few facade details in ${f.look?.brand ?? look.brand}; no signs, plaques or empty panels anywhere on the building.${f.look?.tone ? ` The photo has ${f.look.tone}.` : ''}`;
  const people = state === 'krise' ? NOBODY : 'A few anonymous employees walking near the entrance.';
  const vary = variant > 0 ? ` Alternative composition number ${variant + 1}, different camera position.` : '';
  let prompt = `Press photo of the headquarters of a fictional company: ${look.building}, ${look.where}, ${light}, ${look.camera}.${st ? ` ${st}` : ''} ${sign} ${people}${vary} ${SUFFIX}`;
  let neutral = false;
  if (realHit(prompt)) { prompt = `${HQ_NEUTRAL}, ${light}, wide-angle architectural shot.${vary} ${PEOPLE} ${SUFFIX}`; neutral = true; }
  return { prompt, ref: hqRef({ ...f, stage }, tod), tod, state, kind: look.kind, neutral };
}

// ---------------------------------------------------------------- Orte (Stufe 4)
// Ortsbilder: je Region drei Tagesansichten (Landschaft, Hauptort, Wirtschaft) und je Firmensitz-Stadt ein Ortsbild. Nur
// fester englischer Text aus den Wörterbüchern unten: kein Name einer Region oder Stadt, keine Namen der echten Welt, nie
// Wetter, immer Tageslicht. Der Charakter einer Stadt kommt aus ihrer Region und aus Wortteilen ihres Namens (-hafen,
// -münde, -koog: Hafen; -wald, -grund: Bergdorf bzw. Waldort; -feld, -zeche, -schacht: Bergbau im Industriegürtel, sonst
// Felder); der Name selbst geht nie in die Beschreibung.

/** Ansichten einer Region (Reihenfolge wie im Spiel) */
export const ORT_VIEWS = ['landschaft', 'ort', 'wirtschaft'];
/** Region → Ansicht → Bildinhalt (passend zu geodata.js REGIONS: Klima und Wirtschaft) */
export const REGION_EN = {
  wiborg: {
    landschaft: 'a broad river winding through a green valley with parkland, tree-lined avenues and the low outskirts of a large capital city in the distance',
    ort: 'the historic centre of a capital city: a wide paved square framed by stately stone buildings with copper-green domes, a columned parliament building, a tram and pedestrians',
    wirtschaft: 'a government quarter next to a modern financial district: classical ministry buildings in front of glass office towers, people in business clothes crossing a wide plaza',
  },
  nordhafen: {
    landschaft: 'a flat northern coastline with a grassy dyke, salt marshes, a sandy beach, a red and white lighthouse and offshore wind turbines on the sea horizon',
    ort: 'a harbour town on a northern coast: brick houses with stepped gables along a quay, fishing cutters moored in the inner harbour, cobbled streets',
    wirtschaft: 'a large seaport with container gantry cranes, a shipyard with a ship hull in a dry dock, stacked plain shipping containers and offshore wind turbines in the distance',
  },
  talheim: {
    landschaft: 'gently rolling hills with orchards, vineyards on the slopes and a calm lake in the valley, small villages with church towers between the fields',
    ort: 'a prosperous small market town in hilly farmland: a cobbled market square with half-timbered houses, a stone fountain and cafes with tables outside',
    wirtschaft: 'terraced vineyards and long rows of fruit trees in orchards above a lake, with a fruit cooperative warehouse and a small food factory at the edge of a village',
  },
  kesselbach: {
    landschaft: 'an industrial river valley with low wooded hills, old spoil heaps overgrown with birch trees, a straight canal and a steel mine headframe',
    ort: 'a working-class industrial town: rows of red brick terraced houses, a tram line, corner shops and factory chimneys behind the rooftops',
    wirtschaft: 'a large steelworks with blast furnaces and cooling towers next to a chemical plant with pipe bridges and storage tanks, freight trains on the sidings',
  },
  oberwald: {
    landschaft: 'a high mountain landscape with dark spruce forests, alpine meadows, a deep green valley and rocky peaks',
    ort: 'a mountain village in a valley: wooden chalets with wide eaves and flower-decked balconies, a small white church with an onion dome, steep forested slopes all around',
    wirtschaft: 'a concrete hydroelectric dam holding back a reservoir in a forested mountain valley, with stacks of timber logs at a sawmill below the dam',
  },
  rotenmoor: {
    landschaft: 'a wide flat plain with peat moorland, birch trees, straight drainage ditches and endless grain fields reaching to the horizon',
    ort: 'a small rural market town on a flat plain: low brick houses, a tall grain silo, a church with a pointed spire and wide quiet streets',
    wirtschaft: 'large solar parks with long rows of photovoltaic panels beside golden grain fields, a biogas plant with green domes and a battery storage site of plain container units',
  },
};
/** Ansicht → Bildausschnitt und Menschen */
const VIEW_FRAME_EN = {
  landschaft: 'wide panoramic landscape photograph from a raised viewpoint',
  ort: 'wide-angle street-level photograph',
  wirtschaft: 'wide-angle aerial-style photograph from a raised viewpoint',
};
const VIEW_PEOPLE_EN = {
  landschaft: 'No people in the foreground.',
  ort: 'A few anonymous passers-by going about their day.',
  wirtschaft: 'Only a few distant anonymous workers, if any.',
};
/** Licht der Ortsbilder: immer Tag, nie Wetter */
const ORT_LIGHT_EN = 'in natural daylight, soft shadows';

/** Charakter einer Stadt → Bildinhalt (fest; ohne Namen) */
export const TOWN_EN = {
  seehafen: 'a small harbour town with brick houses with stepped gables along a quay, fishing boats and small cargo ships moored in the harbour basin',
  flusshafen: 'an inland harbour town on a wide canal, with barges moored at a quay, old brick warehouses and loading cranes',
  kueste: 'a small coastal town with brick houses behind a grassy dyke, a lighthouse and a long wooden pier',
  berg: ['a mountain village with wooden chalets on a green slope, a small church and spruce forest climbing the steep hillsides',
    'a small town in a narrow mountain valley with a fast clear stream, stone and timber houses and steep forested slopes behind'],
  wald: 'a quiet small town at the edge of a large mixed forest, with tidy houses, gardens and a forest road',
  zeche: 'a former coal mining town with rows of brick miners\' houses, a steel pit headframe and a spoil heap overgrown with birch trees',
  stahl: 'an industrial town with a steelworks at its edge, brick workers\' housing and tall chimneys',
  feld: ['a farming village among wide grain fields, with brick farmhouses, barns and a grain silo',
    'a small rural town on a flat plain with a farm machinery yard, a grain elevator and long straight country roads lined with poplars'],
  wein: 'a wine village with half-timbered houses at the foot of terraced vineyard slopes, wooden wine barrels in a courtyard',
  hopfen: 'a village surrounded by hop gardens with tall wire trellises, a brewery with a copper roof and half-timbered houses',
  obst: 'a village among orchards with rows of fruit trees, half-timbered farmhouses and a fruit stall by the road',
  bruecke: 'a small town on a river with an old arched stone bridge, houses lining both banks',
  quelle: 'a small spa town with a colonnaded spring pavilion, a landscaped park and elegant old villas',
  moor: 'a village on the edge of a moor with low brick farmhouses, birch trees and straight drainage ditches',
  sonne: 'a village with solar panels on many roofs amid meadows and grain fields',
  muehle: 'a small town with an old water mill and its wooden wheel on a stream, houses along the millpond',
  stein: 'a small town built of grey stone beneath rocky outcrops, with a quarry face in the distance',
  burg: 'a small town clustered beneath a medieval castle on a wooded hill',
  hauptstadt: ['a prosperous suburb of a capital city with elegant apartment buildings, tree-lined streets and a tram line',
    'a modern business district on the edge of a capital city with glass office buildings, a park and a light rail station',
    'a leafy residential town near a capital city with old villas, a small town hall square and a commuter rail station'],
  markt: ['a small market town with half-timbered houses around a cobbled square and orchards on the surrounding hills',
    'a tidy small town in rolling farmland with a church, a small food factory and fields reaching up to the houses',
    'a small town of the hill country with a clinic building, a market square with a fountain and gardens behind the houses'],
  industrie: 'an industrial town with brick factory buildings, workers\' housing and factory chimneys',
};
/** Wortteile des Stadtnamens → Charakter (spezielle zuerst); r: nur in diesen Regionen, alt: Charakter in den übrigen */
const TOWN_RULES = [
  { re: /hafen|haven|münde|koog|anker|kutter|wiek|siel/i, by: (k) => (k === 'nordhafen' ? 'seehafen' : 'flusshafen') },
  { re: /zeche|schacht/i, by: (k) => (k === 'kesselbach' ? 'zeche' : 'feld') },
  { re: /eisen|hütte|schlacke/i, by: () => 'stahl' },
  { re: /quell|brunn/i, by: () => 'quelle' },
  { re: /reben|traube|kelter|lese/i, by: () => 'wein' },
  { re: /hopfen/i, by: () => 'hopfen' },
  { re: /blüte|obst|kirsch/i, by: () => 'obst' },
  { re: /moor/i, by: () => 'moor' },
  { re: /sonn/i, by: () => 'sonne' },
  { re: /ähren|korn|feld/i, by: (k) => (k === 'kesselbach' ? 'zeche' : 'feld') },
  { re: /wald|grund|tann|nadel/i, by: (k) => (k === 'oberwald' ? 'berg' : 'wald') },
  { re: /mühl/i, by: () => 'muehle' },
  { re: /stein/i, by: () => 'stein' },
  { re: /burg/i, by: (k) => (k === 'wiborg' ? 'hauptstadt' : 'burg') },
  { re: /brück|furt/i, by: (k) => (k === 'oberwald' ? 'berg' : k === 'nordhafen' ? 'seehafen' : 'bruecke') },
];
/** Region → Umgebung der Stadt (passend zum Klima der Region, ohne Namen) */
export const TOWN_SETTING_EN = {
  wiborg: 'in the green lowland around a capital city', nordhafen: 'on a flat northern coast', talheim: 'in gentle hill country with orchards and a lake',
  kesselbach: 'in an industrial river valley', oberwald: 'in a mountain valley with spruce forests', rotenmoor: 'on a wide flat plain with fields and moorland',
};
/** Charakter, wenn kein Wortteil passt */
const TOWN_DEFAULT = { wiborg: 'hauptstadt', nordhafen: 'kueste', talheim: 'markt', kesselbach: 'industrie', oberwald: 'berg', rotenmoor: 'feld' };
/** Charakter einer Stadt aus Region und Namen (fest) */
export function townType(town, region = null) {
  const k = REGIONS[region] ? region : regionOfHq(town);
  const s = String(town ?? '');
  for (const r of TOWN_RULES) if (r.re.test(s)) return r.by(k);
  return TOWN_DEFAULT[k] ?? 'markt';
}
/** Bildinhalt zum Charakter; mehrere Fassungen je Charakter fest nach dem Namen verteilt (gleiche Stadt, gleiches Bild) */
export function townWhat(town, type) {
  const t = TOWN_EN[type] ?? TOWN_EN.markt;
  return Array.isArray(t) ? t[hashStr(town) % t.length] : t;
}

/** Kennungen (zugleich ref in genimages, Art „orte“) */
export const regionRef = (k, view) => `ort|region|${k}|${view}`;
export const townRef = (town) => `ort|stadt|${String(town ?? '')}`;
/** Kennung zerlegen → {type: 'region', region, view} | {type: 'town', town} | null */
export function placeParse(ref) {
  const s = String(ref ?? '');
  let m = /^ort\|region\|([a-z]+)\|(landschaft|ort|wirtschaft)$/.exec(s);
  if (m && REGIONS[m[1]]) return { type: 'region', region: m[1], view: m[2] };
  m = /^ort\|stadt\|(.+)$/.exec(s);
  return m ? { type: 'town', town: m[1] } : null;
}

/** neutrale Ersatzbeschreibung eines Ortsbilds */
export const ORT_NEUTRAL = 'Documentary photo of a small invented town with tidy houses, a church tower and green hills around it';
const ortVary = (variant) => (variant > 0 ? ` Alternative composition number ${variant + 1}, different camera position.` : '');

/**
 * Beschreibung eines Regionsfotos. k: Region (geodata.js REGIONS), view: landschaft|ort|wirtschaft; variant > 0: andere
 * Kameraposition. → {prompt, ref, tod: 'day', view, neutral}
 */
export function regionPrompt(k, view, { variant = 0 } = {}) {
  const v = ORT_VIEWS.includes(view) ? view : 'landschaft';
  const what = REGION_EN[k]?.[v] ?? REGION_EN.talheim[v];
  const vary = ortVary(variant);
  let prompt = `Documentary photo of ${what}, ${ORT_LIGHT_EN}, ${VIEW_FRAME_EN[v]}. ${VIEW_PEOPLE_EN[v]}${vary} ${SUFFIX}`;
  let neutral = false;
  if (realHit(prompt)) { prompt = `${ORT_NEUTRAL}, ${ORT_LIGHT_EN}, wide-angle shot.${vary} ${PEOPLE} ${SUFFIX}`; neutral = true; }
  return { prompt, ref: regionRef(k, v), tod: 'day', view: v, neutral };
}

/**
 * Beschreibung eines Ortsbilds einer Firmensitz-Stadt (places.js SITZE). Der Name wählt nur den Charakter, er steht nie
 * in der Beschreibung. → {prompt, ref, tod: 'day', type, neutral}
 */
export function townPrompt(town, { variant = 0, region = null } = {}) {
  const k = REGIONS[region] ? region : regionOfHq(town);
  const type = townType(town, k);
  const vary = ortVary(variant);
  let prompt = `Documentary photo of ${townWhat(town, type)}, ${TOWN_SETTING_EN[k] ?? 'in a small invented country'}, ${ORT_LIGHT_EN}, wide-angle photograph of the townscape. ${VIEW_PEOPLE_EN.ort}${vary} ${SUFFIX}`;
  let neutral = false;
  if (realHit(prompt)) { prompt = `${ORT_NEUTRAL}, ${ORT_LIGHT_EN}, wide-angle shot.${vary} ${PEOPLE} ${SUFFIX}`; neutral = true; }
  return { prompt, ref: townRef(town), tod: 'day', type, neutral };
}
