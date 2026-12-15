// Gebiet B – Parteien: grammatisches Geschlecht (Artikel) und eigene Rhetorik je Ausrichtung.
//
// Artikel: Die Parteinamen des Spiels sind meist feminin („die Grüne Allianz“), aber nicht alle („der Bürgerbund“).
// parteiNomen() leitet das Geschlecht aus dem Namen ab (Grundwort am Ende), Kurzformen übernehmen es vom Namen
// („der BB“, „die WVP“). Unbekannte Namen ohne erkennbares Grundwort gelten als feminin („die Partei …“).
//
// Rhetorik (Stil) je Ausrichtung – bewusst unterschiedlich:
//   buergerlich  Maß und Mitte, Verlässlichkeit, solide Finanzen, „die arbeitende Mitte“, Heimat und Fortschritt
//   sozial       Gerechtigkeit, Respekt vor Arbeit, „die Vielen statt der Wenigen“, Zusammenhalt, Tarif und Rente
//   gruen        Zukunft, Generationen, Mut, Klima als Chance, Erfindergeist, „Morgen beginnt heute“
//   heimat       bodenständig, „die kleinen Leute“, gesunder Menschenverstand, Region, bezahlbar, gegen „die in Wiborg“
//   liberal      Freiheit, Eigenverantwortung, Tempo, Innovation, Bürokratieabbau, „Zutrauen statt Bevormundung“
//   mitte        Ausgleich, Vernunft, Brücken bauen, pragmatisch
import { nomen } from '../../de.js';
import { NPC_PARTIES } from '../../../world.js';

/** Stil der Parteien des Spiels (Kürzel → Stil) */
export const PARTEI_STIL = { WVP: 'buergerlich', SUW: 'sozial', GA: 'gruen', BB: 'heimat', LMP: 'liberal' };
export const STILE = ['buergerlich', 'sozial', 'gruen', 'heimat', 'liberal', 'mitte'];

const MASK = /(?:bund|block|verband|kreis|rat|ring|zirkel|aufbruch|weg|pakt|club|klub|konvent)$/i;
const NEUT = /(?:bündnis|forum|netzwerk|zentrum|lager|kollektiv|komitee|projekt|team|programm|kartell)$/i;
const FEM = /(?:partei|union|allianz|bewegung|liste|front|initiative|mitte|stimme|alternative|vereinigung|gemeinschaft|plattform|wende|fraktion|sammlung)$/i;
const PLUR = /^(?:liberalen|grünen|sozialen|unabhängigen|freien|demokraten|piraten)$/i;

/** Geschlecht eines Parteinamens: 'm' | 'f' | 'n' | 'pl' – das erste erkannte Grundwort zählt („Bündnis Nordstern“ → n) */
export function parteiGenus(name) {
  const ws = String(name ?? '').trim().split(/[\s-]+/).filter(Boolean);
  for (const w of ws) {
    if (PLUR.test(w)) return 'pl';
    if (FEM.test(w)) return 'f';
    if (MASK.test(w)) return 'm';
    if (NEUT.test(w)) return 'n';
  }
  return 'f';
}
/**
 * Partei als Nomen mit Fällen. p: {name, short} oder Text (Kürzel bzw. Name). lang: vollen Namen statt Kürzel.
 * Kürzel der Spielparteien kennen ihren Namen aus world.js; sonst entscheidet der übergebene Name.
 */
export function parteiNomen(p, lang = false) {
  const obj = typeof p === 'object' && p ? p : { short: String(p ?? ''), name: null };
  const npc = NPC_PARTIES.find((x) => x.short === obj.short || x.name === obj.name || x.name === obj.short);
  const name = obj.name ?? npc?.name ?? obj.short;
  const g = parteiGenus(name);
  const kern = String(lang ? name : obj.short || name).replace(/^(?:die|der|das)\s+/i, '');
  if (g === 'pl') return nomen('pl', kern, { dat: kern });
  // Kurzformen und Namen bleiben im Genitiv ohne Endung („des BB“, „des Bürgerbunds“ wäre auch richtig – so ist es sicher)
  return nomen(g, kern, { gen: g === 'm' && lang ? `${kern}s` : kern });
}
/** Artikel im Nominativ („Der“/„Die“/„Das“) – für Satzanfänge in Vorlagen außerhalb der Textmaschine */
export const parteiArtikel = (name) => ({ m: 'der', f: 'die', n: 'das', pl: 'die' })[parteiGenus(name)];

/** Stil einer Partei: bekanntes Kürzel, sonst aus der stärksten Achse ({k, pos}) */
export function stilVon(short, achse = null) {
  if (PARTEI_STIL[short]) return PARTEI_STIL[short];
  if (!achse?.k) return 'mitte';
  const { k, pos } = achse;
  if (k === 'markt') return pos ? 'liberal' : 'sozial';
  if (k === 'staat') return pos ? 'sozial' : 'liberal';
  if (k === 'oeko') return pos ? 'gruen' : 'heimat';
  return 'mitte';
}
/** Stil aus den Haltungswerten {markt, staat, oeko} (−1…+1) */
export function stilAusHaltung(pos = {}) {
  const ax = Object.entries(pos).filter(([k]) => ['markt', 'staat', 'oeko'].includes(k)).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
  return ax && Math.abs(ax[1]) >= 0.15 ? stilVon(null, { k: ax[0], pos: ax[1] >= 0 }) : 'mitte';
}

// ====================================================================== Rhetorik je Stil (Regeln für das ganze Gebiet)
export const PARTEI_REGELN = {
  // Werte (Nomen ohne Artikel, Akkusativ-tauglich): „Wir stehen für …“
  wert_buergerlich: ['Maß und Mitte', 'Verlässlichkeit und Augenmaß', 'solide Finanzen und starke Familien', 'Ordnung, Leistung und Anstand', 'Heimat und Fortschritt', 'Sicherheit und Verantwortung', 'Stabilität statt Experimente'],
  wert_sozial: ['Gerechtigkeit und Respekt', 'gute Arbeit und sichere Renten', 'Zusammenhalt statt Ellenbogen', 'faire Löhne und starke Tarife', 'Solidarität zwischen Jung und Alt', 'Respekt vor jeder Arbeit', 'die Vielen statt die Wenigen'],
  wert_gruen: ['Mut zur Zukunft', 'Klimaschutz und Erfindergeist', 'saubere Energie und neue Arbeit', 'Verantwortung für die nächste Generation', 'eine lebenswerte Heimat für morgen', 'Wandel mit Plan', 'eine Wirtschaft, die nicht auf Kosten der Kinder lebt'],
  wert_heimat: ['gesunden Menschenverstand', 'die kleinen Leute', 'bezahlbares Leben in Stadt und Dorf', 'die Regionen statt der Hauptstadt', 'Bodenhaftung und Fleiß', 'das Wiborien, das morgens aufsteht', 'Ehrlichkeit statt Schaufensterpolitik'],
  wert_liberal: ['Freiheit und Eigenverantwortung', 'Tempo, Ideen und weniger Bürokratie', 'Zutrauen statt Bevormundung', 'Leistung, die sich lohnt', 'Innovation statt Verwaltung des Mangels', 'einen schlanken, schnellen Staat', 'Chancen statt Vorschriften'],
  wert_mitte: ['Ausgleich und Vernunft', 'Brücken statt Gräben', 'Lösungen statt Lagerdenken', 'den vernünftigen Weg', 'Sachpolitik ohne Scheuklappen', 'Kompromisse, die halten', 'Vernunft statt Lautstärke'],

  // Selbstbild (Hauptsatz ohne Punkt, Wir-Form)
  wir_buergerlich: ['wir halten Wort, auch wenn es unbequem wird', 'wir regieren nicht nach Stimmung, sondern nach Vernunft', 'wir wissen, dass jeder Euro erst verdient werden muss', 'wir verbinden Bewährtes mit Neuem', 'wir sind die Partei der arbeitenden Mitte'],
  wir_sozial: ['wir stehen an der Seite derer, die den Laden am Laufen halten', 'wir messen Politik daran, ob sie den Alltag leichter macht', 'wir lassen niemanden allein, der Hilfe braucht', 'wir kämpfen für die, die keine Lobby haben', 'wir wissen, wie sich Monatsende mit knappem Konto anfühlt'],
  wir_gruen: ['wir denken über die nächste Wahl hinaus', 'wir sehen im Klimaschutz die größte Chance des Jahrzehnts', 'wir trauen Wiborien mehr zu als nur Verwalten', 'wir bauen heute, was morgen trägt', 'wir verbinden Ökologie mit guter Arbeit'],
  wir_heimat: ['wir reden, wie die Leute reden', 'wir kommen aus den Dörfern und Kleinstädten und vergessen das nicht', 'wir fragen zuerst, was es die Menschen kostet', 'wir lassen uns nicht von Wiborg aus erklären, wie man lebt', 'wir sind die Stimme derer, die sonst überhört werden'],
  wir_liberal: ['wir trauen den Menschen mehr zu als dem Amt', 'wir wollen, dass Ideen schneller sind als Formulare', 'wir glauben an Leistung und an zweite Chancen', 'wir stehen für einen Staat, der dient statt zu gängeln', 'wir sehen in jedem Gründer eine Chance für das Land'],
  wir_mitte: ['wir hören allen Seiten zu, bevor wir entscheiden', 'wir suchen das Vernünftige, nicht das Laute', 'wir bauen Mehrheiten, statt Gräben zu ziehen', 'wir halten nichts von Parolen', 'wir bleiben sachlich, wenn andere schreien'],

  // Seitenhieb auf die anderen (Hauptsatz ohne Punkt)
  hieb_buergerlich: ['andere versprechen alles und bezahlen nichts', 'mit Experimenten auf Pump ist niemandem geholfen', 'wer jeden Tag eine neue Idee hat, hat am Ende keine', 'Schulden von heute sind die Steuern von morgen'],
  hieb_sozial: ['die anderen reden von Leistung und meinen ihre Spender', 'wer nur auf Renditen schaut, verliert die Menschen aus dem Blick', 'Steuergeschenke für Konzerne bezahlt am Ende die Kassiererin', 'der Markt hat noch keine Pflegekraft besser bezahlt'],
  hieb_gruen: ['wer heute bremst, zahlt morgen doppelt', 'die anderen verwalten den Stillstand und nennen es Vernunft', 'das Klima wartet nicht auf die nächste Kommission', 'billig von gestern wird teuer für morgen'],
  hieb_heimat: ['in Wiborg wird beschlossen, auf dem Land wird bezahlt', 'die da oben haben den Kontakt zur Wirklichkeit verloren', 'mit Verboten heizt keiner seine Wohnung', 'für Prestigeprojekte ist immer Geld da, für die Dorfschule nie'],
  hieb_liberal: ['noch eine Behörde hat noch nie einen Arbeitsplatz geschaffen', 'die anderen wollen umverteilen, was noch gar nicht erwirtschaftet ist', 'mit Formularen gewinnt man keinen Wettbewerb', 'wer alles regeln will, lähmt das Land'],
  hieb_mitte: ['die Lautesten haben selten die besten Lösungen', 'mit Lagerdenken wird keine Rechnung bezahlt', 'Schwarz-Weiß hilft keinem Betrieb und keiner Familie', 'Streit um des Streites willen bringt nichts'],

  // Schlussformel (ganzer Satz)
  schlusswort_buergerlich: [
    '[Mit Maß und Mitte|Mit Augenmaß und Ausdauer|Verlässlich und solide|Ohne Experimente] [bringen wir Wiborien voran|halten wir das Land in der Spur|sichern wir, was wir erreicht haben|machen wir das Land fit für morgen][ – <sw_zus>|].',
    '[Darauf|Auf unser Wort|Auf diese Linie|Auf uns] [können Sie sich verlassen|ist Verlass|können Sie bauen] – [heute wie morgen|in guten wie in schweren Zeiten|auch nach der Wahl|das war immer so][, <sw_zus>|].',
    '[Bewährtes bewahren, Neues wagen|Erst erwirtschaften, dann verteilen|Ordnung im Haushalt, Sicherheit im Alltag|Leistung anerkennen, Familien stärken] – [dafür stehen wir|so regieren wir|das ist unser Kompass|dafür bitten wir um Ihr Vertrauen].',
  ],
  schlusswort_sozial: [
    '[Gerechtigkeit|Respekt|Zusammenhalt|Gute Arbeit] [ist kein Luxus|gibt es nicht umsonst|fällt nicht vom Himmel|ist kein Almosen] – [dafür kämpfen wir|dafür stehen wir ein|darauf geben wir unser Wort|das ist unser Auftrag][, <sw_zus>|].',
    '[Für die Vielen, nicht für die Wenigen|Für alle, die jeden Tag anpacken|Für die Pflegerin, den Busfahrer und die Rentnerin|Für ein Land, in dem Arbeit wieder etwas wert ist] – [das ist unser Auftrag|so einfach ist das|dabei bleibt es|dafür treten wir an].',
    '[Wer arbeitet, verdient Respekt|Niemand wird zurückgelassen|Starke Schultern tragen mehr|Sicherheit ist ein Recht], [und dafür sorgen wir|und das setzen wir durch|und daran messen Sie uns|und das bleibt unser Versprechen][ – <sw_zus>|].',
  ],
  schlusswort_gruen: [
    '[Die Zukunft|Das Morgen|Die nächste Generation|Das Klima] [wartet nicht|fragt nicht nach Ausreden|verhandelt nicht] – [packen wir es an|fangen wir heute an|machen wir es möglich|handeln wir jetzt][, <sw_zus>|].',
    '[Mit Mut|Mit Erfindergeist|Mit Zuversicht|Mit einem klaren Plan] [wird aus Wandel eine Chance|wird Wiborien klimafest|bauen wir das Land von morgen|wird Klimaschutz zum Jobmotor][ – <sw_zus>|].',
    '[Saubere Energie|Gute Luft|Ein lebenswertes Land|Neue Arbeit in neuen Branchen] [für unsere Kinder|für alle Generationen|in Stadt und Dorf|für ganz Wiborien] – [dafür treten wir an|das ist unser Versprechen|daran arbeiten wir|das ist machbar].',
  ],
  schlusswort_heimat: [
    '[Bodenständig|Ehrlich|Bezahlbar|Heimatverbunden] – [so wollen die Leute leben|das ist unser Programm|mehr braucht es nicht|dafür stehen wir][, <sw_zus>|].',
    '[Wir vergessen nicht, woher wir kommen|Wir bleiben bei den Leuten|Wir hören auf die Dörfer und Kleinstädte|Wir lassen das Land nicht im Stich] – [versprochen|darauf haben Sie unser Wort|in Stadt und Dorf|heute und nach der Wahl].',
    '[Weniger Gerede in Wiborg|Mehr Verstand in der Politik|Bezahlbares Leben für alle|Respekt für die Regionen], [mehr Bus auf dem Land|weniger Vorschriften für den Alltag|ehrliche Preise für ehrliche Arbeit|faire Chancen für die Dörfer] – [das wollen wir|dafür kämpfen wir|so einfach ist das].',
  ],
  schlusswort_liberal: [
    '[Mehr Freiheit|Mehr Tempo|Mehr Zutrauen|Mehr Mut zum Neuen] – [dann kann Wiborien mehr|das ist unser Angebot|das ist der Weg nach vorn|so wird das Land wieder schnell][, <sw_zus>|].',
    '[Trauen wir dem Land etwas zu|Machen wir Platz für Ideen|Lassen wir die Leute machen|Räumen wir die Hindernisse weg] – [es lohnt sich|Wiborien ist bereit|jetzt|die Zeit ist reif][, <sw_zus>|].',
    '[Freiheit|Eigenverantwortung|Leistung|Innovation] [ist kein Risiko, sondern eine Chance|braucht Luft zum Atmen|verdient Rückenwind|beginnt mit weniger Vorschriften] – [dafür stehen wir|so einfach ist unsere Botschaft|das ist unser Kompass].',
  ],
  schlusswort_mitte: [
    '[Vernunft|Ausgleich|Sachlichkeit|Verlässlichkeit] [ist kein Kompromiss aus Schwäche|ist unsere Stärke|ist nicht langweilig, sondern nötig] – [dafür stehen wir|daran halten wir fest|das bieten wir an][, <sw_zus>|].',
    '[Brücken bauen statt Gräben ziehen|Lösungen statt Lautstärke|Zuhören statt Zuspitzen|Arbeiten statt Ankündigen] – [das braucht das Land|das ist unser Weg|so machen wir Politik|dafür bitten wir um Ihre Stimme][, <sw_zus>|].',
  ],
  sw_zus: ['versprochen', 'darauf können Sie zählen', 'gemeinsam mit Ihnen', 'Schritt für Schritt', 'ab dem ersten Tag', 'in ganz Wiborien', 'ohne Ausreden'],
};
