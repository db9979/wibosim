// Bildmodell, Art „Firmenszenen“ (Schalter bildFirmSzenen, ohne Spielwirkung): Fotos aus den Spielerfirmen. Drei Sorten Kennung:
//   firmserie|<Kürzel>|<Stufe>|<Motiv>                eigene Serie der Firma: Halle/Büro, Team, Vorstand, Lager (imageserie.js)
//   firmprodukt|<Kürzel>|<Branche>.<Art>|<n>|<id>     je Produkt ein Bild nach der Produktart (imageserie.js)
//   firmszene|<Branche>|<Stufe>|<Motiv>|<Fassung>     gemeinsame Bilder je Branche und Stufe
// Gemeinsam bleiben Hauptversammlung, Spatenstich und Markteinführung (seltene Anlässe, sie wiederholen sich bei jeder Firma).
// Für die übrigen Motive bestellt das Spiel keine gemeinsamen mehr; vorhandene gelten weiter, bis das eigene Foto da ist. Beim
// Wechsel der Stufe gilt zuerst das eigene Foto der früheren Stufe, dann das gemeinsame.
// Fotos bleiben (kein Löschen nach 30 Tagen), Verworfene bleiben verworfen. Eigene Fotos gehen mit der Firma bzw. dem Produkt.
//
// Beschreibung nur aus festen Wörterbüchern: nie Firmenname, Kürzel, Beschreibung, Produkt- oder Projektname oder sonst ein
// Text der Spieler. Pressefoto bei Tageslicht ohne Wetter, mit Tiefe und vielen Details, natürliche erfundene Menschen, keine
// Schrift, keine Marke. Das Logo legt das Spiel als Ebene über das Bild.
//
// Wer zuerst: Halle aller Spielerfirmen, dann Produkte, Team, Vorstand, Lager, dann die gemeinsamen Motive. Vorrang
// „Firmenszenen“ (nach den Firmensitzen), aus dem ganzen Stundenbudget, aber höchstens bildFirmSzenenAnteil Prozent davon je
// Stunde (Standard 25 %); im Nachtlauf ohne diese Grenze (imagegen.js). Zuordnung Kennung → Datei im Speicher (aus genimages),
// GET /api/firmimg, Rundruf firmSceneImg.
import { SUFFIX, realHit, sceneOf as firstSentence } from './imageprompt.js';
import { geoFirms } from './geo.js';
import { SECTORS } from './world.js';
import { FIRM_STAGES } from '../public/js/art/v3/firma.js';
import { hashStr } from '../public/js/art/geodata.js';
import { SERIES, serieRef, serieParse, seriePrompt, serieTitle, prodRefs, prodParse, prodPrompt, prodLabel } from './imageserie.js';
import { QUEUE_MAX } from './imagegen.js';   // nur zur Laufzeit gelesen (gegenseitiger Import)

const HOUR = 3_600_000;
/** Pause nach Fehler oder Ablehnung durch das Prüfmodell (wie imagegen.js BACKFILL_RETRY_MS) */
const RETRY_MS = 6 * HOUR;
/** Fassungen je Branche, Stufe und Motiv */
export const FS_VARIANTS = 2;
/** Anteil des Stundenbudgets in Prozent (Standard der Einstellung bildFirmSzenenAnteil) */
export const FS_SHARE = 25;

/** Motive in der Reihenfolge des Bestellens: [Schlüssel, Bezeichnung] */
export const FS_MOTIFS = [
  ['halle', 'Produktion bzw. Büro'], ['vorstand', 'Vorstandssitzung'], ['belegschaft', 'Betriebsversammlung'], ['produkt', 'Produkt'],
  ['logistik', 'Lager und Logistik'], ['markteinfuehrung', 'Markteinführung'], ['spatenstich', 'Spatenstich'], ['hv', 'Hauptversammlung'],
];
const MOTIF_SET = new Set(FS_MOTIFS.map(([k]) => k));
export const FS_MOTIF_LABEL = Object.fromEntries(FS_MOTIFS);
const REF_RE = /^firmszene\|([a-z]+)\|([0-4])\|([a-z]+)\|([0-9])$/;

// ---------------------------------------------------------------- Wörterbuch
// Je Branche: der übernommene Betrieb eines eingeführten kleinen Mittelständlers (Stufe 0, Schlüssel „garage“ aus der Zeit
// der Gründung in der Garage; älteres, gepflegtes Gebäude, gut ein Dutzend Beschäftigte), kleiner Betrieb (Stufe 1), Halle bzw. Etage ab Stufe 2 (mit Größenwort davor),
// Kleidung der Beschäftigten, Produkt (Studiofoto), Lager, Exponat der Markteinführung, Neubau beim Spatenstich, Blick aus
// dem Sitzungsraum. Alles fester englischer Text; Fenster nur, wo ein echter Raum welche hat.
export const FS_SECTOR = {
  tech: {
    garage: 'the electronics workshop and office floor of an established small company in an older two-storey commercial building: about a dozen employees of mixed age at soldering stations, test benches and desks with monitors, grey metal shelving with plain component drawers, somewhat dated office furniture and fluorescent ceiling lights',
    small: 'a small open-plan software office in an old brick building with large windows, eight developers at desks with two monitors each, plants, a sofa corner and a kitchenette',
    hall: 'open-plan software development floor with long rows of desks, developers working in small teams at large monitors, glass-walled meeting boxes, plants and acoustic panels, daylight from tall windows',
    wear: 'in casual clothes',
    product: 'a sleek unbranded aluminium laptop and a small electronic sensor module with a circuit board next to it',
    store: 'hardware warehouse with metal shelving full of plain cardboard boxes with electronic components, an employee scanning parcels at a packing table',
    launch: 'a sleek unbranded electronic device on a white pedestal',
    build: 'office and development building',
    view: 'overlooking the rooftops of the city',
  },
  energy: {
    garage: 'the workshop of an established small installer of solar and heating systems in an older industrial unit: about a dozen technicians in work jackets assembling inverter cabinets and testing solar panel modules at long workbenches, cable drums, racks of fittings and a service van at the open roller door',
    small: 'a small engineering office with a workshop next door, six engineers at desks and around a table with a turbine model, large windows',
    hall: 'control room of a power plant with a wide curved wall of screens showing abstract diagrams without numbers, operators at consoles, engineers in white hard hats walking through',
    wear: 'many in work jackets and hard hats',
    product: 'a single solar panel module and a compact battery storage unit in a plain grey housing',
    store: 'storage yard and hall with stacked wind turbine blades, cable drums and plain steel containers, a forklift and workers in high-visibility vests',
    launch: 'a scale model of a wind turbine and a solar panel module',
    build: 'power plant hall',
    view: 'overlooking a power plant site',
  },
  auto: {
    garage: 'the workshop of an established small vehicle engineering company in an older brick building: three car lifts with vehicles, about ten mechanics in overalls at work, a long workbench with tools on the wall, a parts counter and a glass-walled foreman office at the back',
    small: 'a small vehicle workshop with two car lifts, mechanics in overalls working on prototype vehicles, a parts shelf and a small office behind glass',
    hall: 'car assembly hall with a long production line, car bodies on overhead conveyors, orange industrial robots welding, workers in blue overalls fitting parts',
    wear: 'many in blue work overalls',
    product: 'a modern unbadged compact car in plain silver without any logo or number plate',
    store: 'parts warehouse with high-bay racks full of plain grey boxes, automated guided carts, workers in high-visibility vests',
    launch: 'a new unbadged car in plain silver on a turntable',
    build: 'vehicle assembly plant',
    view: 'overlooking the factory yard with parked new cars',
  },
  banks: {
    garage: 'the office of an established small private bank in an older town building: about a dozen staff at wooden desks with monitors, advisers talking to customers, filing cabinets, a counter behind a glass partition, dated but well-kept furniture',
    small: 'a small bank office with a few desks behind glass partitions, advisers talking to customers across desks, a waiting area with chairs',
    hall: 'bank trading and operations floor with rows of desks with several monitors each showing abstract charts without numbers, staff in business attire on phones and in discussion',
    wear: 'in business attire',
    product: 'a plain unbranded payment card and a small card payment terminal on a light stone desk',
    store: 'secure document archive and cash processing room without windows, rows of grey metal cabinets and sorting machines, two employees at work',
    launch: 'a large screen showing an abstract banking app interface without readable text',
    build: 'office building',
    view: 'overlooking the financial district',
  },
  pharma: {
    garage: 'the laboratory and production room of an established small pharmaceutical company in an older building: about ten staff in white lab coats at lab benches with pipettes and microscopes and at a small stainless steel mixing vessel, fume hoods and tiled walls',
    small: 'a small research laboratory with six scientists in white lab coats and safety glasses at benches, fume hoods and incubators',
    hall: 'pharmaceutical production cleanroom with stainless steel tablet presses and filling machines, staff in full white cleanroom suits, hoods and masks',
    wear: 'many in white lab coats',
    product: 'plain white pill blister packs, a small glass vial and an unlabelled white medicine box',
    store: 'temperature-controlled pharmaceutical warehouse with racks of plain white boxes on pallets, an employee in a white coat checking a pallet',
    launch: 'an oversized model of a medicine box without any print',
    build: 'laboratory and production building',
    view: 'overlooking a green campus',
  },
  health: {
    garage: 'the workshop of an established small medical technology company in an older commercial building: about a dozen technicians at clean workbenches assembling and testing devices, test equipment with plain screens, shelves of plain white boxes and fluorescent lights',
    small: 'a small medical technology workshop with six technicians assembling devices at clean workbenches, white walls, large windows',
    hall: 'medical device assembly hall with clean workbenches, technicians in white coats and hair nets assembling monitoring devices, testing stations',
    wear: 'many in white coats or medical scrubs',
    product: 'a modern unbranded patient monitoring device and a hospital infusion pump in plain white housings',
    store: 'medical supply warehouse with tall racks of plain white boxes, an employee with a hand scanner and a trolley',
    launch: 'a modern medical device in a plain white housing on a pedestal',
    build: 'clinic and technology building',
    view: 'overlooking a hospital campus',
  },
  consumer: {
    garage: 'the production hall of an established small household goods maker in an older brick building: about fifteen employees at a small filling and packing line and at long packing tables, pallets of plain cartons, a forklift and wooden shelves',
    small: 'a small shop and workshop with wooden shelves of plain packaged goods, three employees packing orders, large shop windows',
    hall: 'food and consumer goods packaging hall with conveyor belts, filling machines, workers in white hair nets and coats checking plain unlabelled packages',
    wear: 'many in work clothes and hair nets',
    product: 'a group of plain unlabelled glass jars, bottles and cardboard packages in soft natural colours',
    store: 'distribution warehouse with long rows of pallet racks full of plain unlabelled cartons, pickers with trolleys and a forklift',
    launch: 'a display of plain unlabelled product packages on a stage',
    build: 'production and distribution building',
    view: 'overlooking a busy loading yard',
  },
  industry: {
    garage: 'the machine shop of an established small engineering company in an older industrial hall: about fifteen machinists in grey work clothes at lathes and milling machines, an overhead crane, steel parts in wire crates, tools on pegboards and a foreman office behind glass',
    small: 'a small machine workshop with a few lathes and milling machines, five technicians in work clothes at work, steel parts in crates',
    hall: 'production hall with assembly lines for steel machine components, workers in grey work clothes and safety glasses, forklifts on marked aisles, daylight through a sawtooth roof',
    wear: 'many in grey work clothes',
    product: 'a precision machined steel gearbox assembly with polished surfaces',
    store: 'high-bay warehouse with pallets of machine parts, order pickers, a forklift and trucks at loading ramps behind open dock doors',
    launch: 'a large industrial machine on a stand under spotlights',
    build: 'factory hall',
    view: 'overlooking the factory yard',
  },
  defense: {
    garage: 'the workshop of an established small security electronics company in an older fenced industrial building: about a dozen engineers and technicians at workbenches with grey electronic assemblies, cable harnesses and test racks',
    small: 'a small engineering workshop with six engineers working on electronic assemblies and an unarmed surveillance drone',
    hall: 'assembly hall for radar and communication systems with engineers in work clothes at large grey equipment cabinets, cable harnesses and test benches',
    wear: 'many in work clothes',
    product: 'an unbranded radar antenna module and a ruggedised grey electronic case',
    store: 'secure warehouse with grey equipment crates on pallets, a fenced area and a forklift',
    launch: 'an unarmed surveillance drone on a stand',
    build: 'engineering and assembly building',
    view: 'overlooking a fenced site',
  },
  realestate: {
    garage: 'the office of an established small property management company on the ground floor of an older town building: about ten employees at desks with monitors and folders, architectural plans on a large table, a scale model of a residential block and filing shelves',
    small: 'a small real estate office with large windows, four employees at desks and a large architectural model on a table',
    hall: 'open-plan office of a property company with architects and project managers at desks, large architectural models of residential blocks on tables',
    wear: 'in business attire, some with hard hats under their arm',
    product: 'a detailed white architectural model of a modern residential block with balconies and trees',
    store: 'building materials depot with stacked bricks, timber and pallets under a large roof, a forklift',
    launch: 'a large white architectural model of a new residential quarter',
    build: 'residential and office building',
    view: 'overlooking a construction site in the city',
  },
  utilities: {
    garage: 'the depot workshop of an established small municipal utility: about a dozen technicians in high-visibility jackets at workbenches with valves, water meters and pipe fittings, racks of pipes and a service van at the open roller door',
    small: 'a small municipal utility workshop with technicians in high-visibility jackets, pipes, valves and a service van at the open door',
    hall: 'control room of a municipal utility with a large wall of screens showing abstract network diagrams without numbers, operators at desks',
    wear: 'many in high-visibility jackets',
    product: 'a modern unbranded smart water meter and a brass valve',
    store: 'utility depot with stacked pipes, cable drums, valves on shelves and service vans',
    launch: 'a modern heat pump unit in a plain housing on a stage',
    build: 'waterworks building',
    view: 'overlooking a waterworks site',
  },
  telecom: {
    garage: 'the office and workshop of an established small regional network operator in an older commercial building: about a dozen technicians and engineers at desks and at open equipment racks with cables and routers, shelves of plain boxes of network gear',
    small: 'a small network operations office with six engineers at screens and a glass-walled server corner',
    hall: 'network operations centre with a large wall of screens showing abstract network maps without text, engineers at curved desks with headsets',
    wear: 'some in technician jackets',
    product: 'an unbranded fibre optic router in a plain white housing and a coil of glowing fibre optic cable',
    store: 'warehouse with large cable drums, stacked network equipment boxes and technicians loading a service van',
    launch: 'an unbranded smartphone and a router on illuminated pedestals',
    build: 'data and network centre',
    view: 'overlooking a city with telecommunication masts',
  },
  logistics: {
    garage: 'the depot of an established small regional parcel service in an older warehouse: about fifteen employees sorting parcels on roller conveyors and shelves, roller cages and two plain white delivery vans at the open loading doors',
    small: 'a small depot with shelves of parcels, three employees sorting packages and two delivery vans at the open roller door',
    hall: 'parcel sorting centre with long conveyor belts and sorting machines, workers in high-visibility vests, roller cages and trucks at loading docks',
    wear: 'many in high-visibility vests',
    product: 'a stack of plain brown cardboard parcels and a plain white electric delivery van',
    store: 'distribution centre with high pallet racks, reach trucks, and a row of trucks at loading docks',
    launch: 'a plain white electric delivery truck without any lettering',
    build: 'logistics centre',
    view: 'overlooking a truck yard',
  },
  media: {
    garage: 'the studio floor of an established small video production company in an older office building: about ten staff in editing rooms and in a small studio with a camera on a tripod, soft lights and a plain backdrop, shelves of equipment cases',
    small: 'a small production office with editing suites, a camera, soft studio lights and five creatives working',
    hall: 'television studio and newsroom with cameras, studio lights, a plain set and editors at desks with monitors showing blurred footage',
    wear: 'in casual, creative clothes',
    product: 'a professional film camera and headphones on a plain grey studio surface',
    store: 'equipment store with shelves of camera cases, lights and cable boxes, a technician checking equipment',
    launch: 'a premiere stage with a large blank screen and studio lights',
    build: 'studio building',
    view: 'overlooking the city',
  },
  materials: {
    garage: 'the works of an established small chemical company in an older industrial building: about a dozen staff in protective clothing and safety glasses at a small laboratory bench and at stainless steel mixing tanks, drums on pallets and pipes along the walls',
    small: 'a small chemical laboratory and pilot workshop with five chemists in lab coats and safety glasses',
    hall: 'chemical plant interior with large stainless steel reactors, pipes and catwalks, operators in protective clothing and helmets',
    wear: 'many in protective clothing and helmets',
    product: 'samples of granulate, metal ingots and coloured polymer pellets in glass bowls',
    store: 'bulk material warehouse with big bags, steel drums on pallets and a forklift',
    launch: 'samples of new materials in glass cases on a stand',
    build: 'chemical plant',
    view: 'overlooking an industrial park',
  },
};
/** Größenwort der Halle ab Stufe 2 */
const HALL_SIZE = { 2: 'a medium-sized', 3: 'a large', 4: 'a vast, very long' };
const HALL_PEOPLE = { 2: 'dozens of people at work', 3: 'many people at work along the whole depth of the room', 4: 'hundreds of people at work far into the distance' };
/** Kamerastandpunkt je Fassung */
const CAM_EN = ['wide shot from eye level with deep perspective into the room', 'shot from a slightly elevated position across the room, diagonal perspective'];
const CAM_OUT = ['wide shot from eye level', 'shot from a slightly elevated position at an angle'];
const CAM_PROD = ['three-quarter view', 'side view with a slightly lower camera'];
const LIGHT_IN = 'inside a building, lit by daylight from windows and even ceiling lights';
const LIGHT_DARK = 'inside a windowless room, lit by even artificial ceiling lights';
const LIGHT_OUT = 'outdoors in natural daylight with soft shadows, dry ground';
const LIGHT_HALL = 'inside a large event hall with even artificial light and warm stage lighting';
export const FS_PEOPLE = 'All people are fictional anonymous persons of mixed age and appearance with natural faces, realistic hands and solid opaque bodies, natural poses, nobody looking into the camera.';
export const FS_PLAIN = 'Screens, papers, walls and clothing show no readable writing and no logos; lecterns, banners and signs are plain without any lettering.';
export const FS_DEPTH = 'Press photo with real depth: foreground, middle ground and background, many realistic details.';
const DEPTH_PROD = 'Sharp, finely detailed product photo with realistic materials, natural reflections and a soft shadow.';
export const FS_NEUTRAL = 'Press photo of a modern open-plan office with people working at desks, in natural daylight';
/** Räume ohne Fenster ab Stufe 2 (Leitwarte, Reinraum, Studio, Archiv): kein Tageslicht */
const DARK = new Set(['banks:logistik', 'pharma:halle', 'energy:halle', 'utilities:halle', 'telecom:halle', 'media:halle']);

/** feste Fassung einer Firma (Kürzel) */
export const fsVariant = (sym) => (hashStr(`firmszene|${sym ?? ''}`) >>> 0) % FS_VARIANTS;
export const fsRef = (sector, stage, motif, v = 0) => `firmszene|${sector}|${Math.max(0, Math.min(4, Number(stage) | 0))}|${motif}|${Math.max(0, Math.min(FS_VARIANTS - 1, Number(v) | 0))}`;
/** Kennung zerlegen → {sector, stage, motif, v} oder null (nur bekannte Branche, Stufe, Motiv, Fassung) */
export function fsParse(ref) {
  const m = REF_RE.exec(String(ref ?? ''));
  if (!m || !FS_SECTOR[m[1]] || !MOTIF_SET.has(m[3]) || Number(m[4]) >= FS_VARIANTS) return null;
  return { sector: m[1], stage: Number(m[2]), motif: m[3], v: Number(m[4]) };
}
/** Titel in Worten (Galerie) */
export function fsTitle(ref) {
  const p = fsParse(ref);
  if (!p) return null;
  return `${FS_MOTIF_LABEL[p.motif]}: ${SECTORS[p.sector]?.name ?? p.sector}, Stufe ${p.stage + 1} (${FIRM_STAGES[p.stage]}), Fassung ${p.v + 1}`;
}

/** Satz des Motivs (ohne Kamera, Licht, Menschen) → {what, where, cam, people}; dark: Raum ohne Fenster */
export function fsScene(p) {
  const s = sceneOf(p);
  return s && { ...s, dark: s.where === LIGHT_DARK };
}
function sceneOf(p) {
  const S = FS_SECTOR[p.sector], st = p.stage, big = st >= 2;
  const inside = big && DARK.has(`${p.sector}:${p.motif}`) ? LIGHT_DARK : LIGHT_IN;
  const crowd = (n) => `${n} employees, ${S.wear},`;
  const place0 = S.garage.split(':')[0], place1 = S.small.split(' with ')[0];
  switch (p.motif) {
    case 'halle':
      return { what: st === 0 ? S.garage : st === 1 ? S.small : `${HALL_SIZE[st]} ${S.hall}, ${HALL_PEOPLE[st]}`, where: inside, cam: CAM_EN, people: true };
    case 'produkt': {
      const how = ['a well-proven, somewhat old-fashioned version of', 'the first small production series of', 'the current product range:', 'a refined premium version of', 'the full flagship product family, several variants of'][st];
      return { what: `${how} ${S.product}`, where: 'studio product photo on a plain light grey background, soft even studio light, gentle reflection on the surface', cam: CAM_PROD, people: false };
    }
    case 'belegschaft': {
      const what = [
        `a staff meeting of about twenty employees, ${S.wear}, standing between the workplaces in ${place0}, the new managing director speaking with open hands, some people with coffee cups`,
        `a team meeting of about fifteen employees, ${S.wear}, in ${place1}, some sitting on desks, one person speaking with open hands`,
        `a staff meeting of ${crowd('about eighty')} in a company canteen, seated at long tables, a manager speaking at a plain lectern`,
        `a works meeting of ${crowd('about three hundred')} in a large canteen hall, rows of chairs, a speaker at a plain lectern on a low stage, people listening attentively`,
        `a works assembly of ${crowd('over a thousand')} in a production hall cleared for the event, long rows of chairs, a low stage with a plain lectern and two large blank screens`,
      ][st];
      return { what, where: inside, cam: CAM_EN, people: true };
    }
    case 'vorstand': {
      const what = [
        `the new managing director, the long-serving works manager and an adviser holding a meeting at a simple table in a small office in ${place0}, folders, paper documents and a laptop`,
        `a management meeting of four people in a small meeting room with a glass wall looking into ${place1}, laptops, printed papers and coffee cups`,
        `an executive board meeting of five people in business attire at a long table in a meeting room with a glass wall ${S.view}, documents and laptops`,
        `a supervisory board meeting of twelve people in business attire at a long oval table in a wood-panelled boardroom ${S.view}, water glasses, folders and microphones`,
        `a supervisory board meeting of sixteen people in business attire at a large square conference table in a modern boardroom on a high floor ${S.view}, folders, water glasses and microphones`,
      ][st];
      return { what, where: inside, cam: CAM_EN, people: true };
    }
    case 'hv': {
      const what = [
        'a small shareholders meeting of about twenty people in a rented hotel function room, rows of chairs, the management at a table at the front',
        'a shareholders meeting of about sixty people in a hotel conference room, rows of chairs, the board at a table on a low podium',
        'an annual general meeting with about three hundred shareholders in a congress hall, rows of chairs, the board at a long table on a podium, a large screen showing an abstract bar chart without numbers',
        'an annual general meeting with about eight hundred shareholders in a large congress hall, the board and supervisory board at long tables on a stage, a shareholder speaking at a plain microphone stand in the aisle',
        'an annual general meeting with about two thousand shareholders in a vast convention centre hall, a wide stage with the board at long tables, two large screens showing abstract charts without numbers, camera crews at the side',
      ][st];
      return { what: `${what}, ${S.launch} on display beside the podium`, where: st >= 2 ? LIGHT_HALL : inside, cam: CAM_EN, people: true };
    }
    case 'spatenstich': {
      const what = st <= 1
        ? `a small groundbreaking ceremony for a ${st === 0 ? 'small extension of the existing' : 'new small'} ${S.build} on a plot at the edge of a town: ${st === 0 ? 'the managing director, the works manager and a local official' : 'four people'} in white hard hats with spades in a row, a small excavator and a few guests`
        : `a groundbreaking ceremony for a ${st === 4 ? 'very large new ' : st === 3 ? 'large new ' : 'new '}${S.build}: six people in white hard hats lifting earth with shiny spades in a row, a tower crane and excavators behind, guests and press photographers in the background`;
      return { what, where: LIGHT_OUT, cam: CAM_OUT, people: true };
    }
    case 'markteinfuehrung': {
      const who = ['a small stand at a local trade show with about a dozen visitors', 'a stand at a regional trade fair with about forty visitors', 'a trade fair booth with about a hundred visitors',
        'a large launch event in a hall with several hundred guests', 'a large launch event in a convention hall with about a thousand guests and camera crews'][st];
      return { what: `a product launch: ${S.launch} under spotlights, ${who} watching and taking photos with their phones`, where: 'inside an exhibition hall with even artificial light', cam: CAM_EN, people: true };
    }
    case 'logistik': {
      const what = st === 0 ? `the small storeroom of ${place0}: shelves with plain cardboard boxes, two employees picking an order beside a hand pallet truck`
        : `${st === 1 ? 'a small' : HALL_SIZE[st]} ${S.store}`;
      return { what, where: inside, cam: CAM_EN, people: true };
    }
    default: return null;
  }
}

/** Beschreibung zu einer Kennung (variant > 0: zweiter Versuch, andere Bildaufteilung) → {prompt, tod: 'day', neutral} oder null */
export function fsPrompt(ref, { variant = 0 } = {}) {
  const p = fsParse(ref);
  if (!p) return null;
  const s = sceneOf(p);
  if (!s) return null;
  const vary = variant > 0 ? ` Alternative composition number ${variant + 1}, different camera position.` : '';
  const people = s.people ? ` ${FS_PEOPLE}` : ' No people in the photo.';
  let prompt = `Press photo of ${s.what}, ${s.where}, ${s.cam[p.v] ?? s.cam[0]}.${vary} ${s.people ? FS_DEPTH : DEPTH_PROD}${people} ${FS_PLAIN} ${SUFFIX}`;
  let neutral = false;
  if (realHit(prompt)) { prompt = `${FS_NEUTRAL}.${vary} ${FS_PEOPLE} ${FS_PLAIN} ${SUFFIX}`; neutral = true; }
  return { prompt, tod: 'day', neutral };
}
/** alle Kennungen (Tests, Prüfung des Wörterbuchs) */
export function allFsRefs() {
  const out = [];
  for (const sector of Object.keys(FS_SECTOR)) for (let st = 0; st <= 4; st++) for (const [m] of FS_MOTIFS) for (let v = 0; v < FS_VARIANTS; v++) out.push(fsRef(sector, st, m, v));
  return out;
}
/** Motive, die eine Firma zeigt (Hauptversammlung nur notiert) */
export const fsMotifsOf = (f) => FS_MOTIFS.map(([k]) => k).filter((k) => k !== 'hv' || f?.status === 'listed');

/** gemeinsame Motive, die das Spiel noch bestellt (die übrigen hat jede Firma selbst) */
export const FS_SHARED = ['markteinfuehrung', 'spatenstich', 'hv'];

// ---------------------------------------------------------------- Dienst
/** eigene Fotos einer früheren Stufe bleiben so lange, wenn das der heutigen schon da ist */
const OLD_STAGE_MS = 30 * 24 * HOUR;
export class FirmSceneImages {
  /** gen: ImageGen (imagegen.js) */
  constructor(gen) {
    this.gen = gen;
    this.map = null;   // Kennung → Datei (jüngstes gültiges Foto); null = noch nicht aus genimages gelesen
    this.wide = new Map();   // Datei → Breite (nur Fotos mit kleiner Fassung bzw. bekannter Breite)
  }
  get db() { return this.gen.db; }
  get g() { return this.gen.g; }
  on() { return !!this.gen.c.kinds.firmszenen; }
  /** Spielerfirmen (nicht geschlossen) mit Branche aus dem Wörterbuch: [{sym, name, sector, stage, status, mark, v, products}] */
  firms() {
    let list = [];
    try { list = geoFirms(this.g).filter((f) => f.player && FS_SECTOR[f.sector]); } catch (e) { console.warn('[bildmodell]', e.message); }
    const pf = new Map((this.g.firm?.list ?? []).map((x) => [x.symbol, x]));
    return list.map((f) => ({ sym: f.sym, name: f.name, sector: f.sector, stage: Math.max(0, Math.min(4, Number(f.stage) | 0)), status: f.status, mark: f.mark ?? null, v: fsVariant(f.sym), products: pf.get(f.sym)?.products ?? [] }));
  }
  #firm(sym) { return this.firms().find((f) => f.sym === sym) ?? null; }
  needed() { return this.on() && this.firms().length > 0; }

  #load() {
    const m = new Map();
    this.wide.clear();
    for (const r of this.db.prepare("SELECT ref, sha256, w FROM genimages WHERE kind = 'firmszenen' AND status = 'ok' AND bytes IS NOT NULL ORDER BY id ASC").all()) {
      if (!fsParse(r.ref) && !serieParse(r.ref) && !prodParse(r.ref)) continue;
      m.set(r.ref, `${r.sha256}.jpg`);
      if (r.w) this.wide.set(`${r.sha256}.jpg`, Number(r.w));
    }
    return m;
  }
  #map() { this.map ??= this.#load(); return this.map; }
  #send(ref, file) { try { this.gen.broadcast({ type: 'firmSceneImg', ref, file, ...(file && this.wide.get(file) ? { w: this.wide.get(file) } : {}) }); } catch (e) { console.warn('[bildmodell]', e.message); } }
  /** Kennungen der Produktbilder einer Firma: [{id, ref}] */
  products(f) { return prodRefs(f, f.products, [...this.#map().keys()].filter((r) => r.startsWith(`firmprodukt|${f.sym}|`))); }

  /** Gewünschte Kennungen, wichtigste zuerst (je Motiv alle Firmen, damit keine lange wartet): [{ref, syms}] */
  wanted(firms = this.firms()) {
    const out = new Map();
    const add = (ref, sym) => { if (!out.has(ref)) out.set(ref, { ref, syms: [] }); out.get(ref).syms.push(sym); };
    const prods = firms.map((f) => this.products(f));
    for (const m of SERIES) {
      for (const f of firms) add(serieRef(f.sym, f.stage, m), f.sym);
      if (m !== 'halle') continue;
      for (let i = 0; prods.some((x) => x.length > i); i++) firms.forEach((f, j) => { if (prods[j][i]) add(prods[j][i].ref, f.sym); });
    }
    for (const m of FS_SHARED) for (const f of firms) if (fsMotifsOf(f).includes(m)) add(fsRef(f.sector, f.stage, m, f.v), f.sym);
    return [...out.values()];
  }
  /** Anfragen dieser Art in der letzten Stunde (gespeicherte Versuche, Warteschlange, laufender Auftrag) */
  usedHour() {
    const t = this.gen.now() - HOUR;
    let n = 0;
    try { n = Number(this.db.prepare("SELECT COUNT(*) AS n FROM genimages WHERE kind = 'firmszenen' AND created >= ?").get(t)?.n ?? 0); } catch { /* ohne Tabelle */ }
    n += this.gen.queue.filter((j) => j.kind === 'firmszenen').length;
    if (this.gen.running?.kind === 'firmszenen') n++;
    return n;
  }
  /** höchstens so viele Anfragen je Stunde (Anteil am Stundenbudget; im Nachtlauf ohne Grenze) */
  cap() {
    if (this.gen.nightActive()) return Infinity;
    const c = this.gen.c;
    return Math.max(1, Math.floor((c.perHour * c.firmShare) / 100));
  }

  /**
   * Abgleich (imagegen.js backfill): Zuordnung neu aus genimages, fehlende Fotos bestellen. pl: Plätze aus dem ganzen
   * Stundenbudget, höchstens bis zum Anteil (cap). Nicht neu: von der Spielleitung verworfene Fotos; nach Fehler oder
   * Ablehnung erst nach 6 Stunden. Ein Foto, dessen erster Satz nicht mehr zur heutigen Beschreibung passt, gilt als fehlend:
   * Es bleibt sichtbar, bis das neue da ist. Zuletzt kleine gemeinsame Fotos aus der Zeit vor der großen Fassung (w fehlt).
   * Ergebnis: {queued, open, total, withPhoto, refit?}
   */
  sync({ pl = 0 } = {}) {
    const out = { queued: 0, open: 0, total: 0, withPhoto: 0 };
    if (!this.on()) return out;
    const firms = this.firms();
    if (!firms.length) return out;
    const rows = new Map();
    for (const r of this.db.prepare("SELECT id, ref, status, checkedBy, reason, created, prompt, w, bytes IS NOT NULL AS has FROM genimages WHERE kind = 'firmszenen' ORDER BY id DESC").all()) {
      if (!rows.has(r.ref)) rows.set(r.ref, []);
      rows.get(r.ref).push(r);
    }
    const old = this.map;
    this.map = this.#load();
    const order = this.gen.active('firmszenen') && !this.gen.breakerOpen();
    const now = this.gen.now();
    let room = Math.min(pl, this.cap() - this.usedHour());
    const by = new Map(firms.map((f) => [f.sym, f])), small = [];
    const book = (ref) => {
      if (room <= 0 || this.gen.queue.length >= QUEUE_MAX) return false;   // Warteschlange voll: der Rest beim nächsten Abgleich
      if (!this.gen.enqueue({ kind: 'firmszenen', ref })) return false;
      out.queued++; room--;
      return true;
    };
    for (const w of this.wanted(firms)) {
      out.total++;
      const rs = rows.get(w.ref) ?? [];
      const want = firstSentence(this.describe(w.ref, 0, by.get(w.syms[0]))?.prompt);
      const cur = (r) => !r.prompt || firstSentence(r.prompt) === want;
      const last = rs[0];
      const miss = !!last && (last.status === 'fehler' || (last.status === 'verworfen' && last.checkedBy === 'auto')) && now - Number(last.created ?? 0) < RETRY_MS;
      const ok = rs.find((r) => r.status === 'ok' && r.has && cur(r));
      if (ok) { out.withPhoto++; if (ok.w == null && order && !miss && this.gen.bigOn()) small.push(w.ref); continue; }
      if (rs.some((r) => r.status === 'verworfen' && r.checkedBy === 'admin' && r.reason !== 'ersetzt' && cur(r))) continue;
      out.open++;
      if (order && !miss) book(w.ref);
    }
    for (const ref of small) if (book(ref)) out.refit = (out.refit ?? 0) + 1;
    if (old) for (const ref of new Set([...old.keys(), ...this.map.keys()])) if ((old.get(ref) ?? null) !== (this.map.get(ref) ?? null)) this.#send(ref, this.map.get(ref) ?? null);
    return out;
  }

  /**
   * Fotos für das Spiel (GET /api/firmimg): {on, model, hq, map: {Kennung: Datei}, w: {Datei: Breite}}; model: Bildmodell
   * an und eingerichtet, hq: dazu die Art „Firmensitze“ (das Spiel zeichnet dann keine Gebäude dieser Firmen). Mit sym zusätzlich scenes: {Motiv: [Kennungen, beste zuerst]} und products: {Produkt: {refs, label}};
   * die Karte enthält dann nur, was diese Firma zeigen kann. Schalter aus: leer.
   */
  view(sym = null) {
    const model = this.gen.active(), hq = this.gen.active('firmen');
    if (!this.on()) return { on: false, model, hq, map: {}, w: {}, ...(sym ? { scenes: {}, products: {} } : {}) };
    const all = this.#map(), out = { on: true, model, hq, map: {}, w: {} };
    const put = (ref) => { const f = all.get(ref); if (f) { out.map[ref] = f; if (this.wide.get(f)) out.w[f] = this.wide.get(f); } };
    if (!sym) { for (const ref of all.keys()) if (fsParse(ref)) put(ref); return out; }
    const f = this.#firm(sym);
    out.scenes = {}; out.products = {};
    if (!f) return out;
    for (const m of fsMotifsOf(f)) {
      const shared = fsRef(f.sector, f.stage, m, f.v);
      const near = [0, 1, 2, 3, 4].filter((st) => st !== f.stage).sort((a, b) => Math.abs(a - f.stage) - Math.abs(b - f.stage)).map((st) => serieRef(sym, st, m)).filter((r) => all.has(r));
      out.scenes[m] = SERIES.includes(m) ? [serieRef(sym, f.stage, m), ...near, shared] : [shared];
      out.scenes[m].forEach(put);
    }
    // umbenannt und dadurch andere Art: das bisherige Foto des Produkts gilt, bis das neue da ist
    for (const { id, ref } of this.products(f)) {
      const refs = [ref, ...[...all.keys()].filter((r) => r !== ref && r.startsWith(`firmprodukt|${sym}|`) && prodParse(r).id === id).reverse()];
      out.products[id] = { refs, label: prodLabel(prodParse(ref)) };
      refs.forEach(put);
    }
    return out;
  }
  /** Zählerzeile „Firmenszenen: n von m mit Foto“ */
  count() {
    if (!this.on()) return { total: 0, withPhoto: 0 };
    const m = this.#map(), w = this.wanted();
    return { total: w.length, withPhoto: w.filter((x) => m.has(x.ref)).length };
  }
  /** Beschreibung zum Auftrag (null: Kennung unbekannt oder Firma nicht mehr da) */
  describe(ref, variant = 0, firm = null) {
    if (fsParse(ref)) return fsPrompt(ref, { variant });
    const p = serieParse(ref) ?? prodParse(ref);
    const f = p && (firm?.sym === p.sym ? firm : this.#firm(p.sym));
    if (!f) return null;
    return p.motif ? seriePrompt(ref, f, { variant }) : prodPrompt(ref, f, { variant });
  }
  /** neues Foto: ein früheres derselben Kennung gilt als ersetzt; Zuordnung setzen, alle Browser benachrichtigen */
  attach(ref, file, id, w = null) {
    try { this.db.prepare("UPDATE genimages SET status = 'verworfen', checkedBy = 'admin', reason = 'ersetzt', bytes = NULL, thumb = NULL WHERE kind = 'firmszenen' AND ref = ? AND status = 'ok' AND id != ?").run(ref, id); } catch { /* egal */ }
    this.#map().set(ref, file);
    if (w) this.wide.set(file, w);
    this.#send(ref, file);
  }
  /** Foto verworfen: aus der Zuordnung nehmen, das Spiel zeigt das gemeinsame oder eine ruhige Fläche */
  detach(ref, file) {
    const m = this.#map();
    if (m.get(ref) !== file) return;
    m.delete(ref);
    this.#send(ref, null);
  }
  /** Galerie: Titel in Worten und ob das Foto gerade gilt */
  galleryItem(ref) {
    const p = serieParse(ref) ?? prodParse(ref), f = p && this.#firm(p.sym);
    const title = p ? f && (p.motif ? serieTitle(p, f.name) : `Produkt: ${f.name}, ${prodLabel(p)}`) : fsTitle(ref);
    return title ? { title, gimg: this.#map().get(ref) ?? null } : null;
  }
  /**
   * Pflege: eigene Fotos geschlossener Firmen und ausgemusterter Produkte löschen, dazu die einer früheren Stufe oder
   * Produktart, wenn das heutige seit 30 Tagen gilt → Zahl. Gemeinsame Fotos bleiben.
   */
  cleanup() {
    const firms = this.firms();
    if (!firms.length) return 0;   // ohne geladene Firmen (Start, Test) nichts löschen
    const by = new Map(firms.map((f) => [f.sym, f])), prods = new Map(), m = this.#map(), t = this.gen.now() - OLD_STAGE_MS;
    const del = this.db.prepare("DELETE FROM genimages WHERE kind = 'firmszenen' AND ref = ?");
    const since = this.db.prepare("SELECT MIN(created) AS t FROM genimages WHERE kind = 'firmszenen' AND ref = ? AND status = 'ok'");
    let n = 0;
    for (const { ref } of this.db.prepare("SELECT DISTINCT ref FROM genimages WHERE kind = 'firmszenen' AND (ref LIKE 'firmserie|%' OR ref LIKE 'firmprodukt|%')").all()) {
      const p = serieParse(ref) ?? prodParse(ref), f = p && by.get(p.sym);
      let gone = !f;
      const replaced = (cur) => cur !== ref && m.has(cur) && Number(since.get(cur)?.t ?? Infinity) < t;
      if (f && p.id) {
        if (!prods.has(f.sym)) prods.set(f.sym, new Map(this.products(f).map((x) => [x.id, x.ref])));
        const cur = prods.get(f.sym).get(p.id);
        gone = !cur || replaced(cur);
      } else if (f) gone = replaced(serieRef(f.sym, f.stage, p.motif));
      if (!gone) continue;
      n += Number(del.run(ref).changes);
      m.delete(ref);
    }
    return n;
  }
}
