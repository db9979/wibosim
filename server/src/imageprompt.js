// Bildbeschreibung (englisch) für das Bildmodell (imagegen.js) aus dem Szenenplan der Vektorbilder.
//
// Grundsatz: Die Beschreibung entsteht nur aus festen Wörterbüchern – Motiv, Umgebung, Tageszeit und Wetter, Bildausschnitt
// und Stimmung des Plans (public/js/art/scene.js planScene). Schlagzeile, Meldungstext, Quelle, Firmen- und Ortsnamen gehen
// nie in die Beschreibung, auch nicht die Wiborien-Fassung: Echte Meldungen stehen im Original nur im Admin-Protokoll
// (wibonews.js), und Namen würde das Modell als Schrift ins Bild setzen. Die fertige Beschreibung läuft zusätzlich durch die
// Prüfung auf Namen der echten Welt (kicheck.js REAL); bei einem Treffer gilt eine neutrale Ersatzbeschreibung.
import { planScene, TODS } from '../public/js/art/scene.js';
import { newsSpec, articleSpec, frontSpecs } from '../public/js/art/newsart.js';
import { setFirmNames } from '../public/js/art/newsmatch.js';
import { newsCat } from '../public/js/newscat.js';
import { REAL } from './kicheck.js';

/** fester Anhang jeder Beschreibung */
export const SUFFIX = 'Real documentary news photograph, indistinguishable from a real photo: natural daylight or available light, true-to-life colors and skin tones, real materials and textures, realistic proportions, slight film grain, '
  + 'natural depth of field, shot with a 35mm lens on a full-frame camera, candid moment, lively scene with ordinary anonymous people in motion. Not an illustration, not a painting, not a 3D render, not CGI, not a cartoon, not stylized. '
  + 'Fictional place in an invented country. No text, no letters, no numbers, no signage with writing, no logos, no brand names, no flags, no coats of arms, no recognizable real people, no celebrities, no watermark.';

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
  'konsum:kaufhaus': 'a department store lit up in the evening with shoppers',
  'konsum:cafe': 'a cafe with a terrace full of guests',
  'konsum:pakete': 'a stack of parcels in front of a front door',
  'konsum:einkaufswagen': 'shopping carts in front of a supermarket entrance',
  'konsum:schaufenster': 'a shop window display with goods and blank price tags',
  'bau:rohbau': 'a building shell under construction with a tower crane',
  'bau:geruest': 'a building facade covered in scaffolding with workers',
  'bau:neubau': 'a new housing development with freshly built homes',
  'bau:bagger': 'an excavator digging in a construction pit',
  'bau:ziegel': 'pallets of bricks and a concrete mixer on a construction site',
  'bau:wohnblock': 'an apartment block with balconies',
  'bau:brueckenbau': 'a bridge under construction with cranes',
  'bau:makler': 'a detached house with a blank for-sale sign in the front garden',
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
  'proteste:demo': 'a demonstration with people holding blank placards',
  'proteste:zug': 'a protest march with a blank banner',
  'proteste:megafon': 'a woman speaking through a megaphone to a crowd',
  'proteste:streik': 'striking workers picketing in front of a factory gate',
  'proteste:sitzblockade': 'protesters in a sit-in on a square',
  'proteste:mahnwache': 'a vigil with candles at dusk',
  'proteste:fahnenmeer': 'a large crowd waving plain colored scarves',
  'proteste:parlamentsdemo': 'protesters with blank placards in front of a parliament building',
  'generic:brunnen': 'a town square with a fountain and passers-by',
  'generic:zeitungsstapel': 'a newspaper kiosk with stacks of papers, headlines blurred and unreadable',
  'generic:funkturm': 'a television tower rising above a city',
  'generic:uhrturm': 'a town hall with a clock tower',
  'generic:park': 'a city park with benches and people strolling',
  'generic:globus': 'a large globe sculpture on a plaza',
  'generic:leuchtturm': 'a lighthouse at the end of a harbor pier',
  'generic:stadtbruecke': 'a stone bridge over a river in a city',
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

/** Innenraum-Motive (ohne Umgebung) */
const ROOM = new Set(['politik:rednerpult', 'politik:runde', 'politik:presse', 'politik:plenarsaal', 'technik:chip', 'technik:labor', 'technik:quanten',
  'boerse:parkett', 'boerse:kerzen', 'boerse:tresor', 'boerse:zinsentscheid', 'gesundheit:labor', 'gesundheit:mikroskop', 'gesundheit:kapseln',
  'firmen:bilanz', 'firmen:chefwechsel', 'firmen:produkt', 'sport:medaillen', 'sport:festhalle']);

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
  const tod = TODS[plan?.tod] ? plan.tod : 'day';
  const room = ROOM.has(ref);
  const where = room ? `indoors, ${TOD_ROOM[tod]}` : `${BG_EN[plan?.bg] ?? 'in a small city'}, ${TOD_EN[tod]}`;
  const vary = variant > 0 ? ` Alternative composition number ${variant + 1}, different camera position.` : '';
  let prompt = `Press photo of ${what}, ${where}, ${FRAME_EN[plan?.framing] ?? FRAME_EN.wide}, ${moodEn(Number(plan?.mood) || 0)}.${vary} ${SUFFIX}`;
  let neutral = false;
  if (realHit(prompt)) { prompt = `${NEUTRAL}${vary} ${SUFFIX}`; neutral = true; }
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
  return planScene({ ...spec, variant: 0, w: 320, h: 180 });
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
    return { key: sp.key, a: sp.a, plan };
  });
}
