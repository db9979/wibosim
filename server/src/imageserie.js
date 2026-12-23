// Bildserie je Spielerfirma und Produktbilder (Bildmodell, Art „Firmenszenen“, Dienst in imagefirm.js): feste Merkmale der
// Firma, Beschreibungen und das Wörterbuch der Produktarten.
//   firmserie|<Kürzel>|<Stufe 0–4>|<halle|belegschaft|vorstand|logistik>
//   firmprodukt|<Kürzel>|<Branche>.<Produktart>|<Fassung 0–5>|<Kennung des Produkts>
//
// Merkmale (firmLook): Baustoff, Firmenfarbe in Worten, Licht und Farbstimmung, Kamera. Sie kommen aus dem Kürzel (Startwert)
// und der Bildmarke und stehen in jeder Beschreibung der Firma, auch in der des Gebäudes (imageprompt.js hqPrompt).
//
// In die Beschreibung gelangt nur fester englischer Text aus Wörterbüchern: nie Firmenname, Kürzel, Produktname,
// Beschreibung oder sonst ein Text der Spieler, keine Marken, keine Flaggen, keine Schrift. Der Produktname wählt nur die
// Produktart (wie die Schlagzeile das Motiv einer Meldung).
import { SUFFIX, realHit, hqLook, hqPick } from './imageprompt.js';
import { FS_SECTOR, FS_MOTIF_LABEL, fsScene, FS_NEUTRAL } from './imagefirm.js';   // nur zur Laufzeit gelesen (gegenseitiger Import)
import { markColor } from '../public/js/logos.js';
import { hashStr } from '../public/js/art/geodata.js';

/** Motive der eigenen Serie (das Gebäude ist die Art „Firmensitze“) */
export const SERIES = ['halle', 'belegschaft', 'vorstand', 'logistik'];
export const LOOKS = 6;
const SERIES_RE = /^firmserie\|([A-Za-z0-9._-]{1,16})\|([0-4])\|([a-z]+)$/;
const PROD_RE = /^firmprodukt\|([A-Za-z0-9._-]{1,16})\|([a-z]+)\.([a-z]+)\|([0-5])\|([A-Za-z0-9_-]{1,24})$/;

// ---------------------------------------------------------------- Merkmale der Firma
/** Farbton → Farbe in Worten [bis Farbton, Wort] */
const HUES = [[14, 'brick red'], [34, 'burnt orange'], [54, 'amber'], [76, 'olive green'], [160, 'forest green'], [192, 'teal'], [212, 'steel blue'], [252, 'deep blue'], [290, 'violet'], [335, 'raspberry'], [361, 'brick red']];
/** Firmenfarbe (Farbe der Bildmarke, #rrggbb) in Worten */
export function colorWord(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex ?? ''));
  if (!m) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
  if (d < 0.1) return hi < 0.35 ? 'charcoal grey' : 'silver grey';
  const h = (60 * (hi === r ? (g - b) / d + 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4)) % 360;
  if ((h < 20 || h >= 335) && hi < 0.5) return 'burgundy';
  if (h >= 20 && h < 50 && hi < 0.55) return 'chestnut brown';
  return HUES.find(([t]) => h < t)[1];
}
/** Baustoff des Gebäudes → Innenwände */
function innerOf(m) {
  if (/brick|clinker/.test(m)) return `exposed ${m} walls`;
  if (/sandstone|limestone|stone/.test(m)) return 'walls faced with pale stone';
  if (/render/.test(m)) return `smooth plastered walls in ${/ochre/.test(m) ? 'ochre' : /grey/.test(m) ? 'light grey' : 'white'}`;
  if (/concrete/.test(m)) return 'bare board-marked concrete walls';
  if (/terracotta/.test(m)) return 'warm terracotta wall panels';
  if (/tiles/.test(m)) return 'white tiled walls';
  if (/slate/.test(m)) return 'dark grey slate wall panels';
  if (/timber|larch|wood/.test(m)) return 'light timber wall panelling';
  if (/metal|steel|aluminium/.test(m)) return 'metal wall panels and visible steel beams';
  return 'glass partitions with slim dark frames';
}
/** Licht drinnen und Farbstimmung (gehören zusammen) */
const LIGHTS = [
  ['bright neutral daylight falling in from the left', 'natural neutral colours'],
  ['soft diffused daylight falling in from the right', 'soft, slightly muted colours'],
  ['warm low sunlight falling in from the left', 'slightly warm colour tones'],
  ['clear cool daylight falling in from the right', 'slightly cool, clear colour tones'],
];
const CAMS = ['camera at eye level, slight diagonal from the left', 'camera at eye level, slight diagonal from the right', 'camera slightly above head height, looking along the depth of the scene', 'camera at chest height, close to the people in the foreground'];
/** feste Merkmale einer Firma → {brand, material, inner, light, tone, cam}; f: {sym, name, sector, stage, mark} */
export function firmLook(f = {}) {
  const h = hqLook(f.sym, f.sector, f.stage ?? 0), t = h.building;
  const material = h.material ?? (/red-brick|brick/.test(t) ? 'red brick' : /timber/.test(t) ? 'timber' : /concrete/.test(t) ? 'exposed concrete' : /stone/.test(t) ? 'pale stone' : /metal|steel/.test(t) ? 'silver metal panels' : /glass/.test(t) ? 'clear glass' : 'white render');
  let brand = null;
  try { brand = colorWord(markColor(f.sym, '', { mark: f.mark ?? null, sector: f.sector })); } catch { /* Farbe aus dem Startwert */ }
  const [light, tone] = hqPick(f.sym, 'serie-licht', LIGHTS);
  return { brand: brand ?? h.brand, material, inner: innerOf(material), light, tone, cam: hqPick(f.sym, 'serie-kamera', CAMS) };
}

// ---------------------------------------------------------------- Bildserie
const DETAIL = {
  halle: ['In the foreground two colleagues discuss a workpiece or a plan', 'In the foreground an experienced employee shows a trainee how something is done', 'In the foreground one employee works with full concentration while others pass behind', 'In the foreground three colleagues solve a problem together'],
  belegschaft: ['One person tells a story with lively gestures, the others smile', 'Two colleagues clap each other on the shoulder, others chat in pairs', 'An older and a younger colleague laugh together in the middle of the group', 'Some lean against a table, others arrive with coffee cups'],
  vorstand: ['One person explains something with open hands, the others listen', 'Two people lean over printed plans, the others think it over', 'One person stands by the window and turns to the others', 'A lively discussion, one person takes notes by hand'],
  logistik: ['In the foreground two employees check a delivery', 'In the foreground an employee pushes a loaded trolley', 'In the foreground an employee lifts a box from a shelf while a colleague ticks it off', 'In the foreground a forklift is being guided in by a colleague'],
};
/** Ausschnitt: hält Mitte und Rand so, dass flache und hohe Zuschnitte gelingen und das Logo des Spiels unten links nichts verdeckt */
const COMPOSE = 'Composition: the main subject sits in the middle of the frame with space around it, and the lower left corner stays calm, without faces or important details.';
// kürzer als bei den gemeinsamen Bildern: Die Beschreibung trägt zusätzlich die Merkmale der Firma, der gemeinsame Schluss
// (SUFFIX) schließt Schrift, Marken und Flaggen ohnehin aus
const PEOPLE = 'All people are fictional, of mixed age and appearance, with natural faces, realistic hands and solid opaque bodies, nobody looking into the camera.';
const PLAIN = 'Screens, papers, packaging and clothing are plain, without writing or logos.';
const DEPTH = 'Real depth with foreground, middle ground and background, many realistic details.';
const SIZE = ['', '', 'a medium-sized', 'a large', 'a vast'];
const an = (s) => s.replace(/\ba (?=[aeio])/g, 'an ');
/** Bildinhalt „Team“: Menschen an ihrem Arbeitsplatz statt einer Versammlung im Saal */
function teamOf(S, st, dark) {
  if (dark) return `${['about a dozen', 'eight', 'about fifteen', 'about twenty', 'about thirty'][st]} employees of all ages, ${S.wear}, standing together during a short break in a bright entrance hall with a glass wall towards the ${S.hall.split(',')[0].split(' with ')[0]}`;
  if (st <= 1) return `${st ? 'eight' : 'about a dozen'} employees of all ages, ${S.wear}, standing together between the workplaces in ${st ? S.small.split(' with ')[0] : S.garage.split(':')[0]} during a short break`;
  return `about ${st === 2 ? 'fifteen' : st === 3 ? 'twenty' : 'thirty'} employees of all ages, ${S.wear}, standing together during a short break in ${SIZE[st]} ${S.hall.split(',')[0]}, more people at work far behind`;
}
export const serieRef = (sym, stage, motif) => `firmserie|${sym}|${Math.max(0, Math.min(4, Number(stage) | 0))}|${motif}`;
export function serieParse(ref) {
  const m = SERIES_RE.exec(String(ref ?? ''));
  return m && SERIES.includes(m[3]) ? { sym: m[1], stage: Number(m[2]), motif: m[3] } : null;
}
const vary = (variant) => (variant > 0 ? ` Alternative composition number ${variant + 1}, different camera position.` : '');
/** fertige Beschreibung; Treffer auf einen echten Namen (kann nicht vorkommen): neutrale Ersatzbeschreibung */
function done(prompt, variant) {
  if (!realHit(prompt)) return { prompt, tod: 'day', neutral: false };
  return { prompt: `${FS_NEUTRAL}.${vary(variant)} ${PEOPLE} ${PLAIN} ${SUFFIX}`, tod: 'day', neutral: true };
}
/** Beschreibung eines Fotos der Serie; f: Firma {sym, sector, mark}, ref: Kennung → {prompt, tod, neutral} oder null */
export function seriePrompt(ref, f, { variant = 0 } = {}) {
  const p = serieParse(ref), S = FS_SECTOR[f?.sector];
  if (!p || !S || f.sym !== p.sym) return null;
  const L = firmLook({ ...f, stage: p.stage });
  const base = fsScene({ sector: f.sector, stage: p.stage, motif: p.motif, v: 0 });
  // Baustoff und Wände kommen von der Firma, nicht aus dem gemeinsamen Satz
  const what = (p.motif === 'belegschaft' ? teamOf(S, p.stage, fsScene({ sector: f.sector, stage: p.stage, motif: 'halle', v: 0 }).dark) : base.what)
    .replace(/ in an? (?:old|older|converted) (?:brick|town) building/, '').replace('a wood-panelled boardroom', 'a large boardroom');
  const dark = base.dark && p.motif !== 'vorstand';   // Räume ohne Fenster (Reinraum, Leitwarte): kein Tageslicht, keine Ziegelwand
  const desk = p.motif === 'vorstand' || /business|casual/.test(S.wear);
  const where = dark ? 'inside a windowless room with smooth light walls, lit by even artificial ceiling lights' : `inside a building with ${L.inner}, ${L.light}`;
  return done(an(`Press photo of ${what}, ${where}, ${L.brand} accents on ${desk ? 'chairs, doors and folders' : 'work clothes, doors and equipment'}, ${L.cam}. ${hqPick(p.sym, `serie-${p.motif}`, DETAIL[p.motif])}.${vary(variant)} ${COMPOSE} ${DEPTH} The photo has ${L.tone}. ${PEOPLE} ${PLAIN} ${SUFFIX}`), variant);
}

// ---------------------------------------------------------------- Produktarten
/**
 * Je Branche die Produktarten in der Reihenfolge der Prüfung: Schlüssel → [Bezeichnung, Muster im Namen, drei Bilder]. Die
 * Namen im Spiel enden auf die Art („Stahlgetriebe“, „Glutspeicher“). Passt kein Muster, wählt die Kennung des Produkts
 * eine Art der Branche, die die Firma noch nicht zeigt.
 */
export const PRODUCTS = {
  tech: {
    sensor: ['Sensor', /sensor|messger|fühler/, ['a compact grey industrial sensor module on a test rig, the hands of an engineer connecting a cable to it, a bright electronics laboratory behind', 'rows of small round sensor housings on an assembly bench, a technician setting one into a tray with tweezers', 'a palm-sized wireless sensor fixed to a large pump, a maintenance worker with a plain tablet checking it']],
    chip: ['Chip', /chip|prozessor|rechen|speicher/, ['a shimmering silicon wafer held up by a technician in white cleanroom gloves and hood', 'a dark circuit board with one large processor in a test socket, an engineer leaning over it with a magnifier lamp', 'a tray of small black processors under a microscope, a laboratory worker looking through the eyepiece']],
    cloud: ['Rechenzentrum', /cloud|hosting|daten/, ['a long aisle of dark server cabinets with small glowing lights, a technician with a laptop trolley walking through', 'a technician pulling a server drawer out of an open cabinet, bundles of neatly laid cables beside it', 'two engineers in a glass-walled control area looking into a hall full of server cabinets']],
    software: ['Software', /plattform|software|oberfläche|werkzeug|app|system/, ['a planner using software on two large monitors that show plain coloured blocks and curves, a colleague pointing at the screen, a busy office behind', 'a warehouse worker holding a rugged tablet that shows a simple coloured layout, shelves behind', 'a developer team around a wide screen with an abstract coloured process diagram, one of them explaining it']],
  },
  energy: {
    waerme: ['Wärmespeicher', /glut.*speicher|wärme/, ['a tall insulated silver heat storage tank with thick pipes in a plant room, a technician turning a valve', 'two large cylindrical heat storage tanks outside a district heating plant, an engineer on the steel stairs beside them', 'a modern heat pump unit beside a family house, an installer kneeling in front of the open housing']],
    akku: ['Stromspeicher', /speicher|akku|batterie/, ['a row of white battery storage containers on a gravel yard, two technicians at an open door showing neat battery racks', 'a battery cabinet with open doors in a technical room, an electrician measuring at the terminals', 'a slim white home battery on the wall of a garage, an installer explaining it to a couple']],
    wind: ['Windkraft', /wind(?:.*kraftwerk|.*park|.*anlage)?/, ['white wind turbines on green hills, two technicians in harnesses walking towards the nearest tower', 'a huge wind turbine blade on a transporter in a yard, workers walking along it to show its size', 'a technician on top of an open wind turbine nacelle high above fields, tools at the belt']],
    welle: ['Wasserkraft', /welle.*kraftwerk|wasserkraft|strömung/, ['a small river power station with foaming water below the weir, an engineer on the railing', 'a large steel turbine wheel in a power station hall, two mechanics checking its blades', 'a yellow tidal power unit on a harbour quay, technicians preparing it for launching']],
    kraftwerk: ['Kraftwerk', /kraftwerk|anlage/, ['a compact modern power plant with a slim chimney and silver pipework, workers with helmets crossing the yard', 'a generator hall with a large grey turbine set, an operator walking along it with a torch', 'a small biogas plant with round green domes beside fields, a farmer talking to a technician']],
    netz: ['Netztechnik', /netz|modul|lade/, ['an open grey switchgear cabinet with neat copper bars and cables, an electrician with insulated gloves in front of it', 'a transformer being lowered by a crane at a substation, two workers guiding it by hand', 'a small compact inverter module on a laboratory bench, an engineer attaching measuring leads']],
  },
  auto: {
    antrieb: ['Elektroantrieb', /antrieb|motor/, ['a cut-away electric drive unit with visible copper windings on a workbench, a mechanic pointing into it', 'an electric motor hanging from a hoist above an open car body, two workers guiding it into place', 'electric drive units moving along an assembly line, a worker tightening a bolt with a power tool']],
    fahrwerk: ['Fahrwerk', /fahrwerk|dämpf|feder/, ['a complete car axle with springs and shock absorbers on a steel stand, an engineer crouching beside it', 'a raised car seen from below at wheel height with its suspension clearly visible, a mechanic with a lamp', 'a bare rolling car chassis with four wheels in a test hall, engineers around it']],
    laden: ['Ladesäule', /ladesäule|lade/, ['a slim modern charging station in a car park, a woman plugging a cable into a silver compact car', 'a row of charging stations with a canopy, several unbadged cars connected, drivers chatting', 'a technician at the open housing of a charging station in a workshop, cables and boards visible']],
    fahrzeug: ['Fahrzeug', /fahrzeug|transporter|rad|wagen/, ['a plain white electric delivery van without badges in front of a small bakery, the driver unloading crates', 'an unbadged silver compact car on a country road bend, seen from the front at an angle', 'a small unbadged electric transporter in a workshop bay, two mechanics finishing the doors']],
    elektronik: ['Fahrzeugelektronik', /assistenz|steuerung|batterie/, ['a battery housing for a car with open lid and neat rows of cells, a technician in insulating gloves', 'an engineer in the driver seat of a test car with small camera sensors on the windscreen', 'a control unit with thick cable harness on a test bench, an engineer watching a curve on a screen']],
  },
  banks: {
    kredit: ['Finanzierung', /kredit|darlehen|finanz/, ['a bank adviser and a young couple at a table with papers and a small house model, relieved smiles', 'a bank adviser walking through a workshop with the owner, both looking at a new machine', 'an adviser and a farmer shaking hands in front of a new barn']],
    zahlung: ['Zahlung', /zahl|karte|transfer/, ['a hand holding a plain unprinted payment card to a small card terminal in a flower shop, the florist smiling', 'a market stall customer paying with a phone at a small terminal, crates of fruit in front', 'a cafe guest paying with a plain card at the counter, the waiter holding the terminal']],
    konto: ['Konto', /konto|spar|brücke|taler/, ['a woman at a kitchen table doing her banking on a laptop, bills and a coffee cup beside her', 'a bank adviser explaining something on a plain tablet to an older man in a bright branch', 'a shop owner sorting coins and receipts at a desk with a laptop, the shop visible behind']],
  },
  pharma: {
    tablette: ['Tabletten', /tablett|schmerz|medikament|präparat/, ['white tablets running along a stainless steel filling line, an operator in white hood and mask watching', 'a hand taking a plain silver blister pack with white tablets from a pharmacy drawer, the pharmacist in a white coat', 'a glass bowl of white tablets on a laboratory bench, a scientist weighing samples']],
    ampulle: ['Injektion', /impf|ampull|spritz/, ['rows of small clear glass vials with metal caps on a filling line, a gloved hand picking one up', 'a doctor drawing clear liquid from a small vial into a syringe, a calm practice room', 'a scientist in a white coat holding a small vial against the light in a laboratory']],
    salbe: ['Salbe', /salbe|creme|gel/, ['plain white unprinted tubes of ointment on a packing line, an employee in a hair net sorting them', 'a nurse applying ointment from a plain white tube to the forearm of an older woman', 'a pharmacist stirring white ointment in a porcelain bowl']],
    kapsel: ['Kapseln', /kapsel/, ['two-coloured capsules falling into plain brown glass bottles on a filling machine, an operator behind glass', 'an open brown glass bottle with capsules on a bedside table, an older man reaching for a glass of water', 'a tray of capsules under a lamp, a laboratory worker sorting them with tweezers']],
  },
  consumer: {
    frisch: ['Lebensmittel', /(?:frisch|korb|feinkost).*|snack|gemüse/, ['an open plain cardboard box of fresh vegetables, bread and cheese on a wooden kitchen table, a family unpacking it', 'jars of colourful preserved vegetables without labels on a delicatessen counter, a shop assistant handing one over', 'an employee filling fresh salads into plain bowls in a bright kitchen']],
    getraenk: ['Getränke', /(?:sonne|getränk).*|saft|tee|kaffee/, ['bottles of orange juice without labels on a filling line, a worker checking the level', 'friends clinking glasses of juice at a garden table, unlabelled bottles in front', 'crates of unlabelled glass bottles in a drinks market, an employee stacking them']],
    haushalt: ['Haushalt', /(?:heim|haushalt|koch).*|geschirr|pfanne/, ['steel pots and pans on a kitchen stove, a man cooking, steam rising', 'a kettle and a set of plain ceramic dishes on an open shelf, a woman arranging them', 'an employee checking shining pans on a polishing machine in a factory']],
    pflege: ['Körperpflege', /pflege.*|seife|kosmetik/, ['plain amber glass bottles and bars of soap at a bathroom basin, hands lathering soap', 'an employee filling cream into plain white jars in a small clean workshop', 'plain pump bottles and folded towels on a wooden shelf in a shop, a customer smelling a sample']],
    marke: ['Sortiment', /marke|linie|box|serie/, ['a shelf in a small shop with plain unlabelled jars, tins and cardboard packs in soft natural colours, a customer choosing', 'an open plain gift box with jars and small packs on a counter, a shop assistant closing the ribbon', 'plain cartons of household goods on a packing table, two employees filling them']],
  },
  industry: {
    getriebe: ['Getriebe', /getriebe|zahn|kupplung/, ['a large steel gearbox with open cover and polished gear wheels on a workbench, a machinist checking a tooth with a gauge', 'one big bright gear wheel on a milling machine, coolant running, a machinist beside it', 'finished grey gearboxes in a row on wooden pallets, a worker closing the last cover']],
    roboter: ['Industrieroboter', /roboter|automat/, ['a tall articulated industrial robot arm lifting a metal part, an engineer with a control panel beside the safety fence', 'two robot arms welding a steel frame, sparks flying, a worker with a visor in the background', 'a small collaborative robot arm handing a part to a worker at a bench']],
    pumpe: ['Pumpe', /pumpe|kompressor|druckluft|ventil/, ['a heavy cast metal pump with flanges on a test stand, water pipes connected, a technician reading a gauge', 'a row of screw compressors in a machine room, a mechanic opening a cover', 'a pump impeller of bronze in the hands of a foundry worker']],
    foerder: ['Fördertechnik', /förder|band|hebel|kran/, ['a long conveyor belt carrying metal parts through a hall, workers on both sides', 'a lifting device with a heavy steel part hanging from it, a worker guiding it with one hand', 'mechanics assembling the rollers of a new conveyor line']],
    maschine: ['Werkzeugmaschine', /maschine|werkzeug|fräs|dreh/, ['a machining centre with its door open, a freshly milled aluminium part inside, a machinist reaching for it', 'a large lathe turning a long steel shaft, bright chips curling, a machinist watching closely', 'a new machine tool being lifted onto a truck in a factory yard']],
    anlage: ['Fertigungsanlage', /anlage|linie|werk/, ['a complete production line of linked steel machines in a bright hall, two engineers walking along it', 'a tall packaging plant with stainless steel hoppers, a fitter on a platform tightening pipes', 'engineers starting up a new plant at a control desk, the machines moving behind glass']],
  },
  defense: {
    radar: ['Radar', /radar|ortung|falke/, ['a rotating radar antenna on a flat roof under a wide sky, a technician checking its base', 'a large flat radar panel in an assembly hall, two engineers connecting cables at its back', 'a mobile radar mast on a trailer on a green field, two technicians at the open cabinet']],
    funk: ['Funktechnik', /funk|lagebild|kommunikation/, ['a rugged grey radio set with open lid on a workbench, an engineer soldering inside', 'rescue workers in plain jackets using rugged radio handsets on a hillside', 'a mobile communication cabin with a mast, a technician plugging in cables']],
    schutz: ['Schutzausrüstung', /schutz|schild|weste|helm/, ['plain grey protective helmets and vests on racks in a workshop, a seamstress checking a seam', 'a technician testing a clear protective visor on a dummy head in a laboratory', 'an unarmed grey protective vehicle without markings in a hall, mechanics at the open doors']],
    system: ['Überwachung', /system|wacht|überwach|drohne/, ['a mast with camera housings at a fenced site, a technician in a lift adjusting one', 'an unarmed grey survey drone on a stand, two engineers checking a rotor', 'a control desk with wide screens showing plain map shapes, two operators talking']],
  },
  realestate: {
    holz: ['Holzbau', /bauweise|holz|giebel|fertig/, ['a timber-frame house under construction, carpenters lifting a prefabricated wall into place with a crane', 'a finished house with larch facade and large windows, a family carrying boxes inside', 'a wall element of light timber on a table in a carpentry hall, two carpenters nailing it']],
    buero: ['Gewerbebau', /büro|gewerbe|hof/, ['a new office building with a glass entrance hall, people arriving with bags', 'a commercial courtyard with small workshops, a joiner loading a van', 'an empty bright office floor before handover, an architect and a builder with plans']],
    siedlung: ['Wohnquartier', /siedlung|quartier|wohn/, ['a new housing estate with four-storey houses, balconies with plants, children cycling on the path', 'a playground between new residential houses, parents on a bench', 'residents planting a shared garden in front of a new apartment building']],
  },
  utilities: {
    zaehler: ['Zähler', /zähler|mess/, ['a modern plain electricity meter in an open cabinet, an electrician fitting it with a screwdriver', 'a brass water meter on a cellar pipe, a technician tightening the coupling', 'a test bench with a row of plain meters, an employee checking the first one']],
    wasser: ['Wasser', /quelle|wasser|klär/, ['clear water in long filter basins of a waterworks, an employee taking a sample with a glass', 'a round sewage treatment basin with a slowly turning bridge, a worker on the walkway', 'a technician drinking a glass of water beside shining stainless steel pipes']],
    waerme: ['Wärmenetz', /wärme|heiz/, ['thick insulated district heating pipes in an open trench in a street, two welders at work', 'a boiler house with silver pipes and red pumps, an engineer on her round', 'a technician adjusting a heating station in the cellar of an apartment house']],
    leitwarte: ['Leitwarte', /leitwarte|netz|leitung/, ['a control room with a wide wall of screens showing plain network lines, two operators at the desk', 'workers laying plain coloured supply pipes in a street trench, a digger behind them', 'a technician high on a lattice mast working on a power line']],
  },
  telecom: {
    antenne: ['Antenne', /antenne|funk|sende/, ['white panel antennas on a rooftop mast, a technician with a harness tightening a bracket', 'an antenna element on a turntable in a room lined with blue foam pyramids, an engineer beside it', 'a slim new radio mast on a hill, two technicians at the cabinet below']],
    faser: ['Glasfaser', /faser|leitung|netz/, ['glowing ends of glass fibres in the hand of a technician, an open distribution box behind', 'a technician splicing fibre in a small van with an open side door', 'a large reel of orange cable at a street trench, two workers feeding it in']],
    router: ['Router', /router|gerät|welle/, ['a plain white router on a sideboard in a living room, a family with laptops on the sofa', 'rows of plain white routers on a test shelf with small green lights, a technician plugging in a cable', 'an installer handing a plain white router to a customer at the front door']],
    tarif: ['Mobilfunk', /tarif|mobil|festnetz/, ['a young woman laughing on a video call with her phone on a park bench', 'an adviser in a bright phone shop showing an unbranded phone to an older customer', 'commuters on a platform looking at their phones, a tram arriving behind']],
  },
  logistics: {
    drohne: ['Lieferdrohne', /drohne/, ['a white delivery drone with a small parcel hovering above a farmyard, a woman waiting for it', 'an engineer fixing a parcel box under a delivery drone in a workshop', 'three delivery drones on a landing pad beside a depot, a technician walking up']],
    hafen: ['Umschlag', /hafen.*|umschlag|container/, ['a container bridge crane lifting a plain blue container from a ship, a port worker in front', 'a reach stacker between rows of plain coloured containers, the driver waving to a colleague', 'port workers fixing containers on a railway wagon']],
    kuehl: ['Kühlkette', /(?:kühl|kette).*/, ['a cold store with frosty breath in the air, a worker in a thick jacket moving a pallet of plain boxes', 'the open back of a refrigerated truck with vegetable crates, the driver checking the temperature', 'an employee in gloves packing chilled boxes with ice packs']],
    lager: ['Lager', /lager|speicher|regal/, ['high pallet racks with a narrow aisle truck lifted to the top, a worker in the cab', 'an automatic small-parts store with trays gliding along rails, a technician behind the glass', 'a packing station with plain cartons, two employees taping parcels']],
    route: ['Transport', /route|fracht|paket|dienst/, ['a plain white truck on a mountain road with a wide valley behind', 'a parcel courier handing a plain brown parcel over at a front door, the van in the street', 'a planner and two drivers at a table with a road map in a depot, trucks behind the window']],
  },
  media: {
    serie: ['Filmproduktion', /serie|film|bühne/, ['a film set with actors in an old kitchen, camera operator and boom in front', 'a director and a camera operator looking at a small monitor between takes, a street set behind', 'an editor in a dark cutting room, two screens with a landscape scene']],
    app: ['Digitales Angebot', /app|spiel|plattform/, ['a young man on a tram watching a video on an unbranded tablet with headphones', 'two designers comparing colourful picture tiles on a phone and a large screen', 'friends on a sofa with game controllers, laughing at a screen outside the picture']],
    ton: ['Hörangebot', /echo|hör|ton|podcast/, ['two speakers with headphones at microphones in a small sound studio, foam on the walls', 'a sound engineer at a mixing desk, a speaker behind the glass', 'a woman with headphones cooking and listening']],
    druck: ['Magazin', /magazin|zeitung|heft/, ['large picture sheets without writing running through a printing press, a printer checking the colours', 'picture editors choosing landscape prints on a long table', 'a photographer setting up a still life with fruit under soft lamps']],
    format: ['Fernsehstudio', /format|kanal|show|sendung/, ['a talk show set with two guests and a host in armchairs, cameras in front', 'a studio with a plain curved backdrop, a presenter being prepared by a make-up artist', 'the control room of a television studio, a producer giving a hand signal']],
  },
  materials: {
    legierung: ['Legierung', /legierung|erz|metall|stahl/, ['glowing molten metal poured into moulds in a foundry, a worker in a silver heat suit', 'shiny metal ingots stacked on a pallet, a worker checking the surface', 'a metal sample in a testing machine, a laboratory worker watching through safety glasses']],
    schicht: ['Beschichtung', /beschichtung|lack|farbe|harz/, ['a steel panel being sprayed with a smooth coating by a painter in protective suit and mask', 'water drops rolling off a coated panel held by a laboratory worker', 'freshly coated metal parts hanging on a conveyor, a worker taking one off']],
    kleber: ['Klebstoff', /kleb|dicht/, ['a robot nozzle laying a thin line of adhesive on a glass pane, a technician watching', 'a laboratory worker pulling two glued plates apart in a test clamp', 'plain metal cans on a filling line, a worker closing the lids']],
    granulat: ['Granulat', /granulat|kunststoff|dünger|kristall/, ['a hand letting coloured plastic granulate run back into a big bag', 'granulate flowing from a silo pipe, a worker with ear protection beside it', 'bowls with granulate in different colours on a laboratory bench, two chemists comparing them']],
    werkstoff: ['Werkstoff', /werkstoff|faser|verbund/, ['black woven fibre mats being laid into a mould by two workers', 'a light honeycomb panel balanced on one finger by an engineer', 'large rolls of technical fabric in a hall, a worker checking the edge']],
  },
  health: {
    diagnose: ['Diagnostik', /diagnos|labor|bild/, ['a modern plain white scanner in a bright clinic room, an assistant talking to a patient', 'a laboratory analyser with small sample tubes, a technician loading a tray', 'a doctor and a patient looking at an ultrasound screen']],
    monitor: ['Messgerät', /gerät|blutdruck|puls|vital|herz/, ['a plain white blood pressure monitor on the arm of an older man, a nurse beside him', 'a patient monitor with simple coloured curves beside a hospital bed, a nurse adjusting it', 'technicians testing white medical devices on a long bench']],
    praxis: ['Praxisnetz', /praxis|netz|pflege|dienst/, ['the reception of a bright medical practice, an assistant greeting a mother with a child', 'a nurse visiting an older woman at home, both at the kitchen table', 'three doctors talking in the corridor of a modern practice']],
    reha: ['Reha', /reha|therap|klinik/, ['a physiotherapist helping a man to walk between parallel bars', 'a small exercise group with elastic bands in a bright therapy room', 'a therapist and a woman at a training bicycle by a window']],
  },
};
const PROD_CAMS = ['three-quarter view from the left', 'view from slightly above', 'low view close to the product', 'three-quarter view from the right', 'frontal view at eye level', 'view over the shoulder of one person'];

/** Produktart zum Namen: Schlüssel oder null */
export function prodKindOf(sector, name) {
  const n = String(name ?? '').toLowerCase();
  if (!n) return null;
  // deutsche Zusammensetzungen: Der hintere Teil nennt die Art („Zahnroboter“ ist ein Roboter); bei Gleichstand zählt die Reihenfolge
  let best = null, end = 0;
  for (const [k, [, re]] of Object.entries(PRODUCTS[sector] ?? {})) for (const m of n.matchAll(new RegExp(re.source, 'g'))) if (m.index + m[0].length > end) { best = k; end = m.index + m[0].length; }
  return best;
}
export const prodRef = (sym, sector, kind, look, id) => `firmprodukt|${sym}|${sector}.${kind}|${look}|${id}`;
export function prodParse(ref) {
  const m = PROD_RE.exec(String(ref ?? ''));
  return m && PRODUCTS[m[2]] && Object.hasOwn(PRODUCTS[m[2]], m[3]) ? { sym: m[1], sector: m[2], kind: m[3], look: Number(m[4]), id: m[5] } : null;
}
export const prodLabel = (p) => PRODUCTS[p?.sector]?.[p?.kind]?.[0] ?? null;
/**
 * Bilder für die Produkte einer Firma: je Produkt eine Kennung, keine zwei mit derselben Art und Fassung. Art aus dem Namen
 * des Projekts, aus dem es kam (hat der Spieler selbst benannt: zuerst aus seinem Namen), sonst aus der Kennung. have:
 * vorhandene Kennungen (ihre Fassung bleibt, auch wenn ein älteres Produkt vom Markt geht). → [{id, ref}]
 */
export function prodRefs(f, products, have = []) {
  const kinds = Object.keys(PRODUCTS[f.sector] ?? {});
  if (!kinds.length) return [];
  const list = (products ?? []).filter((x) => /^[A-Za-z0-9_-]{1,24}$/.test(String(x?.id ?? '')));
  const old = new Map();
  for (const r of have) { const p = prodParse(r); if (p && p.sym === f.sym) old.set(`${p.id}|${p.kind}`, p.look); }
  const own = list.map((x) => (x.named ? prodKindOf(f.sector, x.name) ?? prodKindOf(f.sector, x.code) : prodKindOf(f.sector, x.code) ?? prodKindOf(f.sector, x.name)));
  // ohne Hinweis im Namen: eine Art, die noch kein Foto dieses Produkts verwirft und die kein anderes Produkt zeigt
  const shown = new Set(own.filter(Boolean));
  list.forEach((x, i) => {
    if (own[i]) return;
    const kept = kinds.find((k) => old.has(`${x.id}|${k}`));
    const at = hashStr(`prodart|${x.id}`) >>> 0;
    own[i] = kept ?? kinds.map((_, j) => kinds[(at + j) % kinds.length]).find((k) => !shown.has(k)) ?? kinds[at % kinds.length];
    shown.add(own[i]);
  });
  const used = new Set(list.map((x, i) => (old.has(`${x.id}|${own[i]}`) ? `${own[i]}|${old.get(`${x.id}|${own[i]}`)}` : null)).filter(Boolean));
  return list.map((x, i) => {
    let look = old.get(`${x.id}|${own[i]}`);
    if (look === undefined) {
      const at = hashStr(`prodbild|${x.id}`) >>> 0;
      look = Array.from({ length: LOOKS }, (_, j) => (at + j) % LOOKS).find((k) => ![k, (k + 3) % LOOKS].some((y) => used.has(`${own[i]}|${y}`)))
        ?? Array.from({ length: LOOKS }, (_, j) => (at + j) % LOOKS).find((k) => !used.has(`${own[i]}|${k}`)) ?? at % LOOKS;
      used.add(`${own[i]}|${look}`);
    }
    return { id: x.id, ref: prodRef(f.sym, f.sector, own[i], look, x.id) };
  });
}
/** Beschreibung eines Produktbilds → {prompt, tod, neutral} oder null */
export function prodPrompt(ref, f, { variant = 0 } = {}) {
  const p = prodParse(ref);
  if (!p || f?.sym !== p.sym) return null;
  const L = firmLook(f), what = PRODUCTS[p.sector][p.kind][2][p.look % 3];
  return done(an(`Press photo of ${what}, ${PROD_CAMS[p.look]}, natural daylight, a few ${L.brand} details on equipment or clothing. The product or service is clearly the main subject, in sharp focus in the middle of the picture; people and surroundings stay slightly softer behind it.${vary(variant)} ${COMPOSE} ${DEPTH} The photo has ${L.tone}. ${PEOPLE} ${PLAIN} ${SUFFIX}`), variant);
}
export const serieTitle = (p, name) => `${p.motif === 'belegschaft' ? 'Team' : FS_MOTIF_LABEL[p.motif]}: ${name}, Stufe ${p.stage + 1}`;
