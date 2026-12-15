// Namen aus Wiborien für die Wiborien-Fassung echter Meldungen (wibonews.js): Spielfirmen mit Kurznamen, Branchen als
// Handelnde, Institutionen und Orte. Alles fiktiv; jede Firma steht in world.js (COMPANIES), jeder Ort in geodata.js.
// Firmen erscheinen nur als Betroffene („Papiere von …“, „bei …“, „… im Blick“), nie als Handelnde einer erfundenen Tat.
import { COMPANIES } from '../world.js';
import { REGIONS as GEO, ORTE } from '../../public/js/art/geodata.js';

/** Kurzname je Spielfirma (Symbol → Name ohne Rechtsform); nur diese Firmen werden in Meldungen genannt */
export const FIRM_SHORT = {
  NVLT: 'Novalith', QBIT: 'Quantbit', HLIO: 'Helion Energie', VOLT: 'Voltwerk', RHBK: 'Uferbank', MEDX: 'Medexa', KRMA: 'Kaufrausch',
  STHL: 'Stahlhafen', AEGS: 'Aegis', GRNH: 'Grünhafen', PIXL: 'Pixelhain', SNSR: 'Sensorik Nordwerk', NRDW: 'Nordwind Offshore',
  RADL: 'Radler Mobility', ZULF: 'Kessler Zulieferwerke', HNSA: 'Hanse Versicherung', FNTX: 'Fintaxo', BIOV: 'Biovara', VITA: 'Vitalis',
  BRAU: 'Kronquell', BAUW: 'Baukraft', ORBT: 'Orbitum', WBTK: 'Weitblick Telekom', WOHN: 'Wohnwerk', STWK: 'Stadtwerke Verbund',
  FRHT: 'Frachtwerk', CHMX: 'Chemiepark Laugenhafen', HLWK: 'Heilwerk', AURM: 'Aurum Medien', FNMD: 'Feinmed', FLDK: 'Feldkraft',
  BSTX: 'Bastionix', WLLE: 'Wellenreich Funk', GLSF: 'Glasfaser Hügelland', QRTR: 'Quartierbau', HALW: 'Hallenwert', BRWK: 'Brunnwerk',
  WMNT: 'Wärmenetz Süd', KRFT: 'Kanalfracht', LFTX: 'Luftfracht Lerchwald', PKTB: 'Paketbote Wiborien', STRM: 'Streamwerk',
  ABST: 'Funkhaus Abendstern', VRLG: 'Verlagshaus Lindenblatt', LACK: 'Farbwerk Lackmann', KALI: 'Kalimont', SLBR: 'Glashütte Silberau',
  PFLG: 'Pflegewerk', OSTE: 'Osteon', ZLPF: 'Zellpfad', MOEB: 'Möbelwerk Tischlerau', GPFL: 'Gipfelstürmer', BDWF: 'Boddenwerft',
  NRLN: 'Nordring Ladenetz', MSBK: 'Mittelstandsbank Talheim', ROBO: 'Robotik Webersfeld', PLTN: 'Platinenbau Klöppelgrund',
  DIAG: 'Diagnostik Glanzburg', SOLR: 'Solarfeld Rotenmoor', VNTL: 'Ventilbau Oberwald',
};
const KNOWN = new Set(COMPANIES.map((c) => c.symbol));
for (const s of Object.keys(FIRM_SHORT)) if (!KNOWN.has(s)) throw new Error(`wibonews: Firma ${s} fehlt in world.js`);
export const SECTOR_OF_FIRM = Object.fromEntries(COMPANIES.map((c) => [c.symbol, c.sector]));

/**
 * Branchen der Spielwelt als Handelnde (Mehrzahl, ohne Artikel), ihre Aktien, die Branche mit Artikel (Nominativ und Dativ),
 * die Region in Wiborien, in der sie zu Hause ist (geodata.js), und die Firmen, die genannt werden dürfen.
 */
export const BRANCHE = {
  tech: { wer: 'Technologiefirmen', werte: 'Technologiewerte', nom: 'die Technologiebranche', dat: 'der Technologiebranche', reg: 'wiborg', firmen: ['NVLT', 'QBIT', 'SNSR', 'PIXL', 'BSTX', 'PLTN'] },
  energy: { wer: 'Energieversorger', werte: 'Energiewerte', nom: 'die Energiewirtschaft', dat: 'der Energiewirtschaft', reg: 'nordhafen', firmen: ['HLIO', 'NRDW', 'GRNH', 'SOLR'] },
  auto: { wer: 'Autobauer', werte: 'Autowerte', nom: 'die Autoindustrie', dat: 'der Autoindustrie', reg: 'kesselbach', firmen: ['VOLT', 'ZULF', 'RADL', 'NRLN'] },
  banks: { wer: 'Banken', werte: 'Bankaktien', nom: 'die Finanzbranche', dat: 'der Finanzbranche', reg: 'wiborg', firmen: ['RHBK', 'MSBK', 'FNTX', 'HNSA'] },
  pharma: { wer: 'Pharmahersteller', werte: 'Pharmawerte', nom: 'die Pharmabranche', dat: 'der Pharmabranche', reg: 'talheim', firmen: ['MEDX', 'VITA', 'BIOV', 'ZLPF'] },
  consumer: { wer: 'Händler', werte: 'Konsumwerte', nom: 'der Handel', akk: 'den Handel', dat: 'dem Handel', reg: 'talheim', firmen: ['KRMA', 'BRAU', 'MOEB', 'GPFL'] },
  industry: { wer: 'Maschinenbauer', werte: 'Industriewerte', nom: 'die Industrie', dat: 'der Industrie', reg: 'kesselbach', firmen: ['STHL', 'BAUW', 'ROBO', 'VNTL'] },
  defense: { wer: 'Rüstungsfirmen', werte: 'Rüstungswerte', nom: 'die Rüstungsindustrie', dat: 'der Rüstungsindustrie', reg: 'nordhafen', firmen: ['AEGS', 'ORBT', 'BDWF'] },
  realestate: { wer: 'Wohnungsfirmen', werte: 'Immobilienwerte', nom: 'die Immobilienbranche', dat: 'der Immobilienbranche', reg: 'wiborg', firmen: ['WOHN', 'QRTR', 'HALW'] },
  utilities: { wer: 'Stadtwerke', werte: 'Versorgerwerte', nom: 'die Versorgungswirtschaft', dat: 'der Versorgungswirtschaft', reg: 'oberwald', firmen: ['STWK', 'WMNT', 'BRWK'] },
  telecom: { wer: 'Netzbetreiber', werte: 'Telekomwerte', nom: 'die Telekombranche', dat: 'der Telekombranche', reg: 'wiborg', firmen: ['WBTK', 'WLLE', 'GLSF'] },
  logistics: { wer: 'Spediteure', werte: 'Logistikwerte', nom: 'die Logistikbranche', dat: 'der Logistikbranche', reg: 'nordhafen', firmen: ['FRHT', 'PKTB', 'KRFT', 'LFTX'] },
  media: { wer: 'Medienhäuser', werte: 'Medienwerte', nom: 'die Medienbranche', dat: 'der Medienbranche', reg: 'wiborg', firmen: ['AURM', 'STRM', 'ABST', 'VRLG'] },
  materials: { wer: 'Chemiekonzerne', werte: 'Chemiewerte', nom: 'die Chemieindustrie', dat: 'der Chemieindustrie', reg: 'kesselbach', firmen: ['CHMX', 'LACK', 'FLDK', 'KALI', 'SLBR'] },
  health: { wer: 'Klinikbetreiber', werte: 'Gesundheitswerte', nom: 'das Gesundheitswesen', dat: 'dem Gesundheitswesen', reg: 'talheim', firmen: ['HLWK', 'PFLG', 'FNMD', 'OSTE', 'DIAG'] },
};

/**
 * Institutionen Wiboriens (fiktiv; die meisten kommen schon im Spiel vor: mktai.js, popvoice.js, economy.js, world.js MINISTRIES).
 * art: Artikel im Nominativ; Namen ohne Artikel stehen vor einem Doppelpunkt („Gewerkschaftsbund Wiborien: …“).
 */
export const INST = {
  zentralbank: { name: 'Zentralbank von Wiborien', art: 'die' },
  boerse: { name: 'Börse Wiborien', art: 'die' },
  aufsicht: { name: 'Finanzaufsicht WiBaFin', art: 'die' },
  statistik: { name: 'Statistikamt', art: 'das' },
  institut: { name: 'Institut für Wirtschaftsforschung Wiborien', art: 'das' },
  einkauf: { name: 'Verband der Einkaufsmanager', art: 'der' },
  gewerkschaft: { name: 'Gewerkschaftsbund Wiborien', art: 'der' },
  mittelstand: { name: 'Mittelstandsforum Wiborien', art: 'das' },
  landvolk: { name: 'Landvolkverband Wiborien', art: 'der' },
  senioren: { name: 'Seniorenverband Wiborien', art: 'der' },
  wirtschaftsrat: { name: 'Wirtschaftsrat von Wiborien', art: 'der' },
  kammer: { name: 'Handelskammer Wiborg', art: 'die' },
  hafen: { name: 'Hafenverband Nordhafen', art: 'der' },
  fin: { name: 'Finanzministerium', art: 'das' },
  wirt: { name: 'Wirtschaftsministerium', art: 'das' },
  energie: { name: 'Ministerium für Energie und Klima', art: 'das' },
  gesund: { name: 'Gesundheitsministerium', art: 'das' },
  digital: { name: 'Digitalministerium', art: 'das' },
  vert: { name: 'Verteidigungsministerium', art: 'das' },
  verbr: { name: 'Ministerium für Verbraucherschutz', art: 'das' },
  parlament: { name: 'Parlament', art: 'das' },
  regierung: { name: 'Regierung', art: 'die' },
};
const DAT = { der: 'dem', die: 'der', das: 'dem' };
export const instNom = (k) => `${INST[k].art} ${INST[k].name}`;
export const instDat = (k) => `${DAT[INST[k].art]} ${INST[k].name}`;

/** Region der Spielwelt → Hauptort, Orte, Dativwendung („im Kesselbacher Industriegürtel“), Adjektiv der Leute („Kesselbacher“) */
export const ORT = Object.fromEntries(Object.entries(GEO).map(([k, r]) => [k, { haupt: ORTE[k][0], orte: ORTE[k], dat: r.dat, short: r.short,
  adj: { wiborg: 'Wiborger', nordhafen: 'Nordhafener', talheim: 'Talheimer', kesselbach: 'Kesselbacher', oberwald: 'Oberwälder', rotenmoor: 'Rotenmoorer' }[k] }]));

/** Wortgruppen, die eine Fassung tragen darf (für die Positivliste) */
export function wiboNames() {
  return [
    ...Object.values(FIRM_SHORT), ...COMPANIES.map((c) => c.name),
    ...Object.values(INST).map((i) => i.name), ...Object.values(BRANCHE).flatMap((b) => [b.wer, b.werte, b.nom, b.dat]),
    ...Object.values(ORT).flatMap((o) => [o.haupt, o.dat, o.short, o.adj, ...o.orte]),
  ];
}
