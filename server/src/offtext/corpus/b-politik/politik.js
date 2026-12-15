// Gebiet B – Politik: Ausschussbericht, Wahlprogramme, Wahlkampf, Koalitionsverhandlungen, Bürgerfragen, Briefing und
// Enthüllungen. Daten kommen aus polai.js (Form siehe jeweils „Daten:“). Koalitionsvertrag und Gesetzesvorschläge aus den
// Nachrichten (polVorlage): regierung.js.
//
// Bauweise (wie volk.js): jeder Satz hat mehrere Auswahlstellen; datenarme Teile (Haushalt, Inkrafttreten, Echo)
// hängen an datenreichen (Titel, Parteien, Orte, Namen). Parteien tragen ihren Artikel selbst (parteien.js) und
// sprechen mit eigener Rhetorik je Ausrichtung (Regeln wert_/wir_/hieb_/schlusswort_<stil>).
import { liste, pct, nachname, nomen, firma as firmaNomen, amtForm } from '../../de.js';
import { dice, TITEL, ministeriumBsp } from './beispiele.js';
import { STAEDTE, person, weiblichVon } from '../gemeinsam/index.js';
import { NPC_PARTIES, SECTORS, BILLS } from '../../../world.js';
import { GRUPPE_KURZ, GRUPPEN_IDS } from './figuren.js';
import { gruppeVar } from './volk.js';
import { parteiNomen, stilVon } from './parteien.js';
import { mitKontext } from '../../kontext.js';   // Kontext kx: Wahlwoche, Kalender, Rückbezüge, Parlamentskorrespondent

const SEK = Object.values(SECTORS).map((s) => s.name);
/** Stufe einer Vorlage als Ortsangabe (Briefing) */
const STUFE_WO = { 'Erste Lesung': 'in erster Lesung', Ausschuss: 'im Ausschuss', Abstimmung: 'vor der Abstimmung', 'Länderkammer': 'in der Länderkammer', Verfassungsgericht: 'vor dem Verfassungsgericht', 'Zweite Lesung': 'in zweiter Lesung' };
const VORLAGEN = BILLS.map((b) => b.title);

/** wie MARKET_RE in polai.js: keine Aussagen über Kurse und Börse in politischen Texten */
const MARKET_RE = /\bkurs(?:e|en|ziel\w*|sturz|anstieg|rutsch|gewinn\w*|verlust\w*|explosion|rally)?\b|\baktien? (?:steig|fall|leg)|rally|kursrakete|einbrechen|durch die decke/i;
const factsAll = (d) => `${JSON.stringify(d)} 100 50`;
const quote = (xs) => liste((xs ?? []).map((x) => `„${x}“`));

/** Liste von Nomen als ein Nomen (Fälle verbunden, Mehrzahl ab zwei) */
export function nListe(xs, und = 'und') {
  const a = (xs ?? []).filter(Boolean);
  if (!a.length) return null;
  if (a.length === 1) return a[0];
  const j = (c) => liste(a.map((x) => x[c]), und);
  return { kern: j('kern'), g: 'pl', pl: true, nom: j('nom'), gen: j('gen'), dat: j('dat'), akk: j('akk'), ohne: { nom: j('kern') }, ein: {} };
}
/** Bevölkerungsgruppe (Id, Kurzname wie population.js oder freier Name) als Nomen mit wechselnder Wendung */
const KURZ_ID = Object.fromEntries(Object.entries(GRUPPE_KURZ).map(([k, v]) => [v, k]));
export function gruppeNomen(h, x, key) {
  const id = GRUPPEN_IDS.includes(x) ? x : KURZ_ID[x] ?? null;
  return id ? gruppeVar(h, id, key) : nomen('pl', String(x ?? '').replace(/^(?:die|der|das)\s+/i, ''));
}
/** Parteien (Kürzel) als Nomen-Liste */
const pListe = (xs) => nListe((xs ?? []).map((s) => parteiNomen(s)));

// Haltungssätze der Parteien je Achse und Richtung (Wir-Form), aus Bausteinen zusammengesetzt
const HALTUNG = {
  prog_markt_pos: [
    'Wir setzen auf [Wettbewerb|freie Unternehmen|Leistung|Gründergeist], [weniger Bürokratie|schlanke Verfahren|einfache Regeln|schnelle Genehmigungen] und Betriebe, die [investieren|wachsen|einstellen|ausbilden] können[ – <hm_zus>|].',
    '[Wer etwas schaffen will|Wer gründet und investiert|Wer Arbeitsplätze schafft|Wer morgens das Licht im Betrieb anmacht], [soll dafür nicht bestraft werden|braucht Freiraum statt Formulare|verdient Rückenwind statt Auflagen|muss sich auf den Staat verlassen können] – [so kommt Wiborien voran|davon profitieren am Ende alle|das ist unser Kompass|so entsteht Wohlstand][, <hm_zus>|].',
    '[Steuern runter, Tempo rauf|Weniger Vorschriften, mehr Freiheit|Mehr Markt, weniger Mangelverwaltung|Genehmigungen in Wochen statt Jahren]: [darauf richten wir unsere Politik aus|das ist der Kern unseres Programms|daran lassen wir uns messen|so einfach ist unsere Rechnung][, <hm_zus>|].',
    '[Für den Mittelstand|Für Handwerk und Handel|Für Gründerinnen und Gründer|Für die Betriebe im ganzen Land] [wollen wir|schaffen wir|sorgen wir für] [verlässliche Regeln und niedrige Abgaben|weniger Papier und mehr Planbarkeit|Luft zum Atmen und Zeit fürs Geschäft|faire Steuern und schnelle Ämter][, <hm_zus>|].',
  ],
  prog_markt_neg: [
    'Die Wirtschaft muss den Menschen dienen – [faire Löhne|sichere Arbeitsplätze|gute Arbeitsbedingungen|starke Tarife] gehen [für uns|bei uns|immer] vor [schnellen Gewinnen|Renditen|Gewinnmaximierung|Dividenden für wenige][, <hm_zus>|].',
    '[Wer arbeitet|Wer jeden Tag zur Schicht geht|Wer den Laden am Laufen hält|Wer pflegt, fährt, baut und verkauft], [muss davon gut leben können|verdient Respekt und einen fairen Lohn|darf nicht der Verlierer sein|hat ein Recht auf Sicherheit] – [dafür stehen wir ein|das ist unser Maßstab|davon rücken wir nicht ab|das ist nicht verhandelbar][, <hm_zus>|].',
    '[Märkte brauchen Regeln|Freiheit braucht Grenzen|Wettbewerb braucht Fairness|Konzerne brauchen Aufsicht] – [das schützt die Beschäftigten|das sorgt für Gerechtigkeit|so bleibt der Wohlstand nicht bei wenigen hängen|sonst zahlen am Ende die Kleinen][, <hm_zus>|].',
    '[Leiharbeit ohne Ende|Dumpinglöhne|Werkschließungen über Nacht|Gewinne in Steueroasen] [wollen wir nicht hinnehmen|machen wir nicht mit|werden wir beenden|haben in Wiborien nichts verloren] – [wir setzen auf Tarifbindung und Mitbestimmung|wir stärken Betriebsräte und Gewerkschaften|wir sorgen für faire Regeln am Arbeitsplatz][, <hm_zus>|].',
  ],
  prog_staat_pos: [
    'Ein starker Staat sorgt für [gute Schulen|sichere Renten|lebendige Kommunen|verlässliche Kliniken] und [lässt niemanden zurück|hält das Land zusammen|investiert in die Zukunft|ist da, wenn man ihn braucht][ – <hm_zus>|].',
    '[Wir investieren|Wir stecken das Geld|Wir lenken die Mittel|Wir bündeln die Kräfte] in [Schienen, Schulen und Netze|Pflege, Bildung und Busse|Kitas, Kliniken und Kommunen|Wohnungen, Wärme und Wege] – [dort, wo der Markt nicht hinkommt|für das ganze Land|in Stadt und Dorf|für alle Generationen][, <hm_zus>|].',
    '[Zusammenhalt|Gerechtigkeit|Sicherheit im Alltag|Ein funktionierender Staat] ist [kein Luxus|unser Auftrag|die Grundlage für alles andere|keine Frage des Geldbeutels] – [deshalb investieren wir|deshalb sparen wir nicht an der falschen Stelle|deshalb stärken wir die öffentlichen Dienste|darum kümmern wir uns zuerst][, <hm_zus>|].',
    '[Wer krank ist|Wer alt wird|Wer seine Arbeit verliert|Wer Kinder großzieht], [soll sich auf den Staat verlassen können|darf nicht allein dastehen|bekommt bei uns Unterstützung statt Formulare] – [das ist für uns selbstverständlich|dafür treten wir an|so verstehen wir Politik][, <hm_zus>|].',
  ],
  prog_staat_neg: [
    'Der Staat soll [schlank|bescheiden|effizient|schnell] sein und den Bürgern [mehr von ihrem Geld lassen|nicht ständig in die Tasche greifen|mehr Eigenverantwortung zutrauen|weniger vorschreiben][ – <hm_zus>|].',
    '[Jeder Euro Steuergeld|Jede Abgabe|Jede neue Behörde|Jedes Förderprogramm] gehört auf den Prüfstand – [ohne Ausnahme|zuerst bei der Verwaltung|bevor neue Schulden kommen|jedes Jahr aufs Neue][, <hm_zus>|].',
    '[Weniger Staat|Weniger Bevormundung|Weniger Bürokratie|Weniger Umverteilung] heißt [mehr Freiheit|mehr Tempo|mehr Verantwortung für jeden Einzelnen|mehr Geld im eigenen Portemonnaie] – [das ist unsere Überzeugung|dafür werben wir|das trauen wir den Menschen zu|davon sind wir überzeugt][, <hm_zus>|].',
    '[Statt neuer Ämter|Statt immer neuer Zuschüsse|Statt Schulden auf Kosten der Kinder] [setzen wir auf|wollen wir|brauchen wir] [Vertrauen in die Bürger|eine Verwaltung, die schneller wird|einen Staat, der sich auf das Nötige beschränkt|niedrigere Steuern für alle][, <hm_zus>|].',
  ],
  prog_oeko_pos: [
    'Klimaschutz ist für uns [Standortpolitik|Zukunftspolitik|Wirtschaftspolitik|Heimatschutz]: [saubere Energie|moderne Netze|neue Technik|Wärme ohne Öl und Gas] [und|sowie] [sichere Jobs|bezahlbare Preise|starke Regionen|neue Ausbildungsplätze][, <hm_zus>|].',
    '[Jedes Windrad|Jede Solaranlage|Jedes neue Stromnetz|Jede Wärmepumpe] macht Wiborien [unabhängiger|moderner|zukunftsfester|ein Stück freier] – [darauf setzen wir|dafür kämpfen wir|das bauen wir aus|daran arbeiten wir jeden Tag][, <hm_zus>|].',
    '[Unsere Kinder|Die nächste Generation|Die Jüngeren|Alle, die nach uns kommen] sollen ein [lebenswertes|sauberes|starkes|gesundes] Wiborien erben – [das ist der Maßstab unserer Politik|dafür übernehmen wir Verantwortung|deshalb handeln wir jetzt|daran messen wir jedes Gesetz][, <hm_zus>|].',
    '[Bahn statt Stau|Sonne statt Öl|Sanieren statt Heizen für draußen|Busse auch auf dem Land] – [so wird Klimaschutz alltagstauglich|so sparen die Menschen Geld|so gelingt der Wandel|so wird aus Klimaschutz ein Gewinn für alle][, <hm_zus>|].',
  ],
  prog_oeko_neg: [
    '[Bezahlbare Energie geht|Sichere Arbeitsplätze gehen|Planbare Preise gehen|Die Industrie im Land geht] für uns vor [neuen Auflagen|teuren Verboten|immer neuen Abgaben|Klimazielen um jeden Preis][ – <hm_zus>|].',
    'Klimaschutz [ja – aber mit Augenmaß|nur mit den Menschen, nicht gegen sie|darf Industrie und Pendler nicht überfordern|braucht Vernunft statt Verbote] – [darauf achten wir bei jedem Gesetz|das versprechen wir|das ist unsere Linie|dafür stehen wir][, <hm_zus>|].',
    '[Auf dem Land|In der Industrie|Im Handwerk|In den Pendlerregionen] [hängt vieles am bezahlbaren Diesel|zählt jeder Cent bei der Energie|braucht man Lösungen statt Verbote|ist das Auto kein Luxus] – [das vergessen wir nicht|daran denken wir zuerst|das nehmen wir ernst|dafür setzen wir uns ein][, <hm_zus>|].',
    '[Kein Heizungszwang|Keine neuen Abgaben auf Sprit und Heizöl|Kein Verbot ohne Alternative|Keine Strompreise wie im Luxushotel] – [mit uns nicht|dafür sorgen wir|das garantieren wir|darauf geben wir unser Wort][, <hm_zus>|].',
  ],
  hm_zus: ['das sagen wir klar', 'ohne Wenn und Aber', 'und zwar ab dem ersten Tag', 'das ist unser Versprechen', 'darauf können Sie sich verlassen', 'auch wenn es unbequem ist', 'das ist versprochen', 'in Stadt und Land', 'gerade jetzt', 'mit aller Kraft'],
};

export const POLITIK = {
  // ==================================================================== Ausschussbericht „Was ändert sich für wen?“
  /**
   * Daten: {titel, kompromiss, gewinner[{name, staerke}], verlierer[{name, staerke}], gp[Gruppen], gn[Gruppen],
   * kosten: Anteil am BIP (+ kostet, − bringt), rechtlich: bool, tage}. Gruppen: Id oder Kurzname wie population.js.
   */
  polAusschuss: {
    label: 'Ausschussbericht', len: [120, 900],
    check: { facts: (d, v) => `${factsAll(d)} ${v.kpct}`, forbid: [MARKET_RE] },
    vars(d, h) {
      const fmt = (xs) => liste((xs ?? []).map((x) => `${x.name} (${x.staerke})`));
      const k = Number(d.kosten) || 0;
      return { win: d.gewinner?.length ? fmt(d.gewinner) : null, lose: d.verlierer?.length ? fmt(d.verlierer) : null, keine: !d.gewinner?.length && !d.verlierer?.length,
        gpn: nListe((d.gp ?? []).map((x, i) => gruppeNomen(h, x, `ap${i}`))), gnn: nListe((d.gn ?? []).map((x, i) => gruppeNomen(h, x, `an${i}`))),
        kpct: pct(Math.abs(k), 2), kostet: k > 0, bringt: k < 0 };
    },
    rules: {
      text: [
        '<auftakt> [?win:<win>] [?lose:<lose>] [?keine:<keine>] [?gpn:<gp>] [?gnn:<gn>] <geld>',
        '<auftakt> [?gpn:<gp>] [?gnn:<gn>] [?win:<win>] [?lose:<lose>] [?keine:<keine>] <geld>',
        '<auftakt> [?win:<win>] [?lose:<lose>] [?keine:<keine>] <geld> [?gpn:<gp>] [?gnn:<gn>]',
      ],
      komp: [' – er bezieht sich auf die abgeschwächte Kompromissfassung', ' – geprüft wurde die entschärfte Kompromissfassung', ', und zwar in der abgeschwächten Kompromissfassung', ' – Grundlage ist die Kompromissfassung, die einige Härten abmildert'],
      aus_wer: ['der Fachausschuss', 'der zuständige Ausschuss', 'der federführende Ausschuss', 'der Fachausschuss des Parlaments', 'der Ausschuss des Parlaments'],
      aus_zeit: ['Nach mehreren Sitzungen', 'Nach Anhörungen von Verbänden und Fachleuten', 'Nach zähen Beratungen', 'Nach langer Prüfung', 'Rechtzeitig vor der Abstimmung', 'Nach einer Woche voller Anhörungen', 'Nach nächtelangen Beratungen'],
      auftakt: [
        '<aus_zeit> legt <aus_wer> [seinen Bericht|seine Folgenabschätzung|seine Bewertung|seinen Prüfbericht] zu „{titel}“ vor[?kompromiss:<komp>].',
        '[Folgenbericht zu|Auf dem Prüfstand:|Was ändert sich durch|Wer gewinnt, wer verliert bei] „{titel}“ – [der Fachausschuss|der zuständige Ausschuss|der federführende Ausschuss] hat [nachgerechnet|die Vorlage durchleuchtet|die Folgen abgeschätzt|Verbände und Fachleute angehört] und [legt seinen Bericht vor|kommt zu einem klaren Ergebnis|liefert eine nüchterne Bilanz|zeichnet ein gemischtes Bild][?kompromiss:<komp>].',
        '[Der Bericht|Die Folgenabschätzung|Das Papier|Die Bewertung] [des Fachausschusses|des zuständigen Ausschusses|aus dem Ausschuss] zu „{titel}“ [liegt vor|ist fertig|wurde an die Fraktionen verteilt|ist seit heute öffentlich][, <aus_zus>|][?kompromiss:<komp>].',
        '[Bevor das Plenum über „{titel}“ abstimmt,|Ehe das Parlament über „{titel}“ entscheidet,|Bevor die Fraktionen über „{titel}“ abstimmen,|Noch vor der Abstimmung über „{titel}“] hat <aus_wer> [die Folgen auf den Tisch gelegt|nachgerechnet, wen es trifft|die Vorlage Punkt für Punkt geprüft|seine Bewertung vorgelegt][?kompromiss:<komp>].',
      ],
      aus_zus: ['pünktlich vor der Abstimmung', 'nach zähen Beratungen', 'nach mehreren Anhörungen', 'nach langer Prüfung', 'gerade noch rechtzeitig', 'mit einigen Tagen Verspätung'],
      win_was: ['vor allem über neue Aufträge', 'dank höherer Nachfrage', 'wenn die Regeln wie geplant kommen', 'zumindest in den ersten Jahren', 'so die Einschätzung der Fachleute', 'wenn auch mit Unterschieden im Einzelnen', 'auch durch bessere Planbarkeit'],
      win: [
        '[Mehr verdienen {gewinner|num:dürfte:dürften}|Profitieren {gewinner|num:dürfte:dürften}|Zu den Gewinnern {gewinner|num:zählt:zählen} voraussichtlich|Auf mehr Geschäft hoffen {gewinner|num:darf:dürfen}|Am meisten Rückenwind {gewinner|num:bekommt:bekommen}] [laut Bericht|nach Einschätzung des Ausschusses|den Fachleuten zufolge|unterm Strich] {win}.',
        '[Bessere Geschäfte|Rückenwind|Mehr Umsatz|Zusätzliche Aufträge] [erwartet der Ausschuss|sieht der Bericht|erwarten die Fachleute|stellt der Bericht in Aussicht] für {win}[ – <win_was>|].',
        '[Auf der Gewinnerseite|Ganz vorn|Unter den Profiteuren] [sieht|nennt|verortet] [der Bericht|der Ausschuss|das Papier] {win}[ – <win_was>|].',
      ],
      lose_was: ['vor allem über höhere Kosten', 'durch neue Pflichten', 'wenn die Regeln wie geplant kommen', 'zumindest am Anfang', 'so die Warnung der Verbände', 'wenn auch nicht dramatisch', 'weil Margen schrumpfen'],
      lose: [
        '[Belastet {verlierer|num:wird:werden}|Draufzahlen {verlierer|num:muss:müssen}|Weniger verdienen {verlierer|num:dürfte:dürften}|Mit Einbußen rechnen {verlierer|num:muss:müssen}|Unter Druck {verlierer|num:gerät:geraten}] [laut Bericht|nach Einschätzung des Ausschusses|den Fachleuten zufolge|unterm Strich] {lose}.',
        '[Einbußen|Belastungen|Gegenwind|Mehrkosten] [erwartet der Ausschuss|sieht der Bericht|erwarten die Fachleute|kündigt der Bericht an] für {lose}[ – <lose_was>|].',
        '[Auf der Verliererseite|Unter den Leidtragenden|Bei den Belasteten] [sieht|nennt|führt] [der Bericht|der Ausschuss|das Papier] {lose}[ – <lose_was>|].',
      ],
      keine: [
        '[Direkte Folgen für einzelne Branchen|Spürbare Folgen für bestimmte Branchen|Klare Gewinner oder Verlierer unter den Branchen|Nennenswerte Effekte für einzelne Wirtschaftszweige] [sieht der Ausschuss nicht|erwartet der Bericht nicht|nennt der Bericht nicht|kann der Ausschuss nicht erkennen] – <keine_was>.',
        '[Für die Wirtschaft|Für die Betriebe|Für die Branchen|Für Industrie und Handel] [ändert sich|bewegt sich] laut [Bericht|Ausschuss|Folgenabschätzung] [wenig|kaum etwas|nicht viel]; <keine_was>.',
      ],
      keine_was: ['die Wirkung verteilt sich breit', 'es geht eher um Regeln als um Geld', 'die Wirtschaft insgesamt bleibt weitgehend unberührt', 'die Folgen treffen vor allem den Alltag', 'betroffen sind eher Verbraucher als Betriebe', 'Unternehmen müssen sich kaum umstellen',
        'die Fachleute sprechen von einem Gesetz mit leiser Wirkung', 'entscheidend ist, wie die Ämter es umsetzen', 'manche Verbände sehen das anders'],
      gp: [
        'Im Alltag [profitieren|gewinnen] [vor allem|in erster Linie|besonders|am ehesten] {gpn|nom}[ – <gp_was>|].',
        '[Für {gpn|akk}|Bei {gpn|dat}] [dürfte sich der Alltag verbessern|wäre das eine spürbare Entlastung|bringt die Vorlage Vorteile|könnte am Monatsende mehr übrig bleiben][ – <gp_was>|].',
        '[Gewinner im Alltag|Im Alltag vorn|Die Nutznießer im Alltag] {gpn|num:ist:sind} [laut Bericht|nach Einschätzung des Ausschusses|den Fachleuten zufolge] {gpn|nom}[ – <gp_was>|].',
        '[Spürbar entlastet|Besser gestellt|Unterstützt] {gpn|num:wird:werden} [nach dem Bericht|laut Ausschuss|unterm Strich] {gpn|nom}[ – <gp_was>|].',
      ],
      gp_was: ['das betont der Bericht ausdrücklich', 'zumindest auf dem Papier', 'vor allem auf längere Sicht', 'etwa durch niedrigere Kosten', 'spürbar im Geldbeutel', 'wenn auch nicht sofort', 'so die Einschätzung der Fachleute', 'wie die Verbände bestätigen'],
      gn: [
        'Mehr zahlen oder verzichten [müssen|dürften] [vor allem|in erster Linie|im Alltag|am Ende] {gnn|nom}[ – <gn_was>|].',
        '[Belastet|Zur Kasse gebeten|Stärker gefordert] [werden|würden] im Alltag [vor allem|besonders|zuerst] {gnn|nom}[ – <gn_was>|].',
        '[Nachteile|Mehrkosten|Belastungen|Einschränkungen] [kommen auf {gnn|akk} zu|drohen {gnn|dat}|sieht der Bericht für {gnn|akk}][ – <gn_was>|].',
        '[Den Preis zahlen|Die Rechnung begleichen|Das Nachsehen haben] [laut Bericht|nach Einschätzung des Ausschusses|unterm Strich] {gnn|nom}[ – <gn_was>|].',
      ],
      gn_was: ['so steht es im Bericht', 'auch wenn die Mehrheit das bestreitet', 'die Verbände sind alarmiert', 'das dürfte für Unmut sorgen', 'darauf weist der Bericht ausdrücklich hin', 'wenn auch in Grenzen', 'zumindest in den ersten Jahren', 'ein Ausgleich ist nicht vorgesehen'],

      // Haushalt und Inkrafttreten in einem Satz (beides datenarm)
      geld: ['<haushalt>; <kraft>.', '<haushalt> – <kraft>.', '<haushalt>. <kraft_satz>'],
      haushalt: [
        { if: 'kostet', t: ['[Den Staat kostet das|Die Staatskasse belastet das mit|Der Etat trägt dafür] [jährlich|pro Jahr|Jahr für Jahr] {kpct} des BIP[, <hh_was2>|]', 'Für den Haushalt bedeutet das Mehrausgaben von {kpct} des BIP [im Jahr|pro Jahr][, <hh_was2>|]', '[Die Kosten|Den Aufwand|Die Mehrausgaben] [beziffert der Ausschuss|schätzt der Bericht|veranschlagen die Fachleute|taxieren die Haushälter] auf {kpct} des BIP [im Jahr|pro Jahr|jährlich][, <hh_was2>|]'] },
        { if: 'bringt', t: ['[Der Staat nimmt dadurch|Die Staatskasse gewinnt dadurch|Für den Haushalt springen dabei|Dem Etat bringt das] [jährlich|pro Jahr|Jahr für Jahr] {kpct} des BIP [zusätzlich ein|hinzu|heraus|an Einnahmen][, <hh_was2>|]', '[Die Mehreinnahmen|Den Ertrag für den Staat|Das Plus im Etat] [beziffert der Ausschuss|schätzt der Bericht|veranschlagen die Fachleute] auf {kpct} des BIP [im Jahr|pro Jahr|jährlich][, <hh_was2>|]'] },
        { if: '!kostet & !bringt', t: ['[Für den Haushalt|Für die Staatskasse|Für den Finanzminister|Für den Etat] ist die Vorlage [neutral|ohne Folgen|ein Nullsummenspiel|kostenneutral][, <hh_was2>|]', '[Mehrkosten|Zusätzliche Ausgaben|Neue Löcher im Etat|Mindereinnahmen] [entstehen dem Staat nicht|sieht der Bericht nicht|erwartet der Ausschuss nicht|weist die Rechnung nicht aus][, <hh_was2>|]'] },
      ],
      hh_was2: ['wie der Bericht festhält', 'so die Rechnung des Ausschusses', 'gerechnet über die ersten Jahre', 'nach vorsichtiger Schätzung', 'ohne Gegenfinanzierung', 'nach den Zahlen der Verwaltung', 'nach Abzug aller Nebeneffekte'],
      recht: ['[rechtlich|juristisch|verfassungsrechtlich] [ist die Vorlage umstritten|gibt es Bedenken|steht sie auf wackligen Beinen|bleiben Fragen offen], [eine Klage vor dem Verfassungsgericht ist möglich|das Verfassungsgericht könnte angerufen werden|eine Klage ist nicht ausgeschlossen|Fachleute rechnen mit einer Klage]'],
      kraft: ['<kr_a> <kr_b>[, <kr_c>|][?rechtlich: – <recht>]', '<kr_b2> <kr_a2>[?rechtlich:, doch <recht>]'],
      kraft_satz: ['<kr_a_gross> <kr_b>[?rechtlich:; <recht>][, <kr_c>|].', '<kr_b2_gross> <kr_a2>[?rechtlich: – <recht>].'],
      kr_a: ['beschlossen träte das Gesetz', 'nach einem Beschluss träte das Gesetz', 'im Fall der Zustimmung träte die Regelung', 'kommt die Mehrheit zustande, träte das Gesetz', 'passiert die Vorlage das Parlament, träte sie', 'wird die Vorlage angenommen, träte sie'],
      kr_a_gross: ['Beschlossen träte das Gesetz', 'Nach einem Beschluss träte das Gesetz', 'Im Fall der Zustimmung träte die Regelung', 'Kommt die Mehrheit zustande, träte das Gesetz', 'Passiert die Vorlage das Parlament, träte sie', 'Wird die Vorlage angenommen, träte sie'],
      kr_b: ['{tage|menge:Handelstag:Handelstage} nach der Verkündung in Kraft', 'erst {tage|menge:Handelstag:Handelstage} nach der Verkündung in Kraft', 'schon {tage|menge:Handelstag:Handelstage} nach der Verkündung in Kraft', 'bereits {tage|menge:Handelstag:Handelstage} nach Verkündung in Kraft'],
      kr_b2: ['{tage|menge:Handelstag:Handelstage} nach der Verkündung', 'bereits {tage|menge:Handelstag:Handelstage} nach der Verkündung', 'schon {tage|menge:Handelstag:Handelstage} nach Verkündung'],
      kr_b2_gross: ['{tage|menge:Handelstag:Handelstage} nach der Verkündung', 'Bereits {tage|menge:Handelstag:Handelstage} nach der Verkündung', 'Schon {tage|menge:Handelstag:Handelstage} nach Verkündung'],
      kr_a2: ['würde das Gesetz laut Bericht gelten', 'würde die Regelung laut Ausschuss greifen', 'gälte das Gesetz nach einem Beschluss', 'würde die Vorlage bei Zustimmung wirksam', 'wären die neuen Regeln in Kraft'],
      kr_c: ['so sieht es das Verfahren vor', 'eine Übergangsfrist gibt es nicht', 'Betriebe und Haushalte müssten sich rasch darauf einstellen', 'vorausgesetzt, die Länderkammer spielt mit', 'sofern kein Gericht dazwischenkommt', 'wie bei Gesetzen dieser Art üblich', 'ohne lange Übergangszeit'],
    },
    beispiel: (i) => {
      const d = dice(i, 'aus');
      const st = () => d.one(['leicht', 'spürbar', 'deutlich']);
      const secs = d.some(SEK, 4);
      const gs = d.some(Object.values(GRUPPE_KURZ), d.int(0, 3));
      const np = d.int(0, gs.length);
      return { titel: d.one(VORLAGEN), kompromiss: d.r() < 0.3, gewinner: secs.slice(0, d.int(0, 2)).map((s) => ({ name: s, staerke: st() })), verlierer: secs.slice(2, 2 + d.int(0, 2)).map((s) => ({ name: s, staerke: st() })),
        gp: gs.slice(0, np), gn: gs.slice(np), kosten: d.one([0, 0.15, 0.4, -0.2, 0.08, 0.5, -0.3]), rechtlich: d.r() < 0.25, tage: d.int(2, 3) };
    },
  },

  // ==================================================================== Kurzprogramm einer Partei (Wir-Form)
  /** Daten: {name, short, achsen[{k: 'markt'|'staat'|'oeko', pos: bool}], kern[Titel]} */
  polProgramm: {
    label: 'Kurzprogramm einer Partei', len: [100, 700],
    check: { facts: factsAll, forbid: [MARKET_RE] },
    vars(d) {
      const [a1, a2] = d.achsen ?? [];
      const id = (a) => (a ? `${a.k}_${a.pos ? 'pos' : 'neg'}` : null);
      const pn = parteiNomen({ name: d.name, short: d.short });
      return { a1: id(a1), a2: id(a2), kernl: d.kern?.length ? quote(d.kern) : null, nk: (d.kern ?? []).length, pn, pl: parteiNomen({ name: d.name, short: d.short }, true), stil: stilVon(d.short, a1), inP: `${{ m: 'im', n: 'im', f: 'in der', pl: 'in den' }[pn.g]} ${pn.kern}` };
    },
    rules: {
      text: [
        '<intro> [?a1:<prog_{a1}>] [?a2:<prog_{a2}>] [?!a1:<mitte>] [?kernl:<kern>] <schluss>',
        '<intro> [?kernl:<kern>] [?a1:<prog_{a1}>] [?a2:<prog_{a2}>] [?!a1:<mitte>] [?50:<schluss>]',
        '<intro> [?a1:<prog_{a1}>] [?kernl:<kern>] [?a2:<prog_{a2}>] [?!a1:<mitte>] [?60:<schluss>]',
      ],
      wiborien: [
        { if: 'a1=="oeko_pos"', t: ['sauber und modern', 'klimafest und modern', 'grün und erfinderisch', 'mutig und klimafest', 'unabhängig von Öl und Gas'] },
        { if: 'a1=="markt_pos"', t: ['wirtschaftlich stark', 'dynamisch und erfolgreich', 'mutig und wettbewerbsfähig', 'schnell und erfinderisch', 'frei und leistungsstark'] },
        { if: 'a1=="staat_pos"', t: ['gerecht und sicher', 'solidarisch und verlässlich', 'sozial und gerecht', 'menschlich und stark', 'gerecht für Jung und Alt'] },
        { if: 'a1=="markt_neg"', t: ['gerecht und fair', 'fair zu denen, die arbeiten', 'sozial und anständig', 'menschlich statt kalt'] },
        { if: 'a1=="staat_neg"', t: ['frei und schlank regiert', 'unbürokratisch und frei', 'sparsam und modern', 'frei von Bevormundung'] },
        { if: 'a1=="oeko_neg"', t: ['bodenständig und bezahlbar', 'vernünftig und bezahlbar', 'fleißig und bezahlbar', 'ehrlich und bezahlbar'] },
        { if: '!a1', t: ['vernünftig und ausgewogen', 'fair und verlässlich', 'sachlich und zuverlässig', 'zusammen stärker'] },
      ],
      intro: [
        '{pn|nom|cap} tritt an für ein Wiborien, das <wiborien> ist[ – <wir_{stil}>|].',
        '[Unser Ziel|Unser Versprechen|Wofür wir stehen|Unser Kompass]: ein Wiborien, das <wiborien> ist – [dafür tritt {pn|nom} an|dafür kämpft {pn|nom}|das ist der Auftrag {pn|gen}|dafür wirbt {pn|nom} um Ihre Stimme].',
        'Wir {inP} ({pl|kern}) wollen ein Wiborien, das <wiborien> ist, [denn|und] <wir_{stil}>.',
        '[Wir stehen für|{pn|nom|cap} steht für|Wir werben für|Wir kämpfen für] <wert_{stil}> – [für ein Wiborien, das <wiborien> ist|und für ein Land, das <wiborien> ist|damit Wiborien <wiborien> wird].',
        '[Warum|Wofür] {pn|nom} antritt, ist schnell gesagt: <wir_{stil}> – [und wir wollen ein Wiborien, das <wiborien> ist|für ein Wiborien, das <wiborien> ist].',
      ],
      mitte: [
        'Wir stehen für [Ausgleich statt Lagerdenken|die Mitte statt Extreme|Vernunft statt Parolen|Lösungen statt Schlagzeilen|Sachpolitik statt Schaukämpfe|Zuhören statt Zuspitzen] – [das ist unsere Stärke|das braucht das Land|daran halten wir fest|das unterscheidet uns|darauf können Sie bauen|das ist unser Markenzeichen][, <hm_zus>|].',
        '[Kompromiss ist für uns keine Schwäche|Wir verbinden statt zu spalten|Wir hören zu, bevor wir entscheiden|Wir fragen nach Lösungen, nicht nach Lagern] – [deshalb suchen wir Mehrheiten in der Mitte|deshalb arbeiten wir mit allen, die vernünftig sind|so kommt das Land voran|so entstehen Gesetze, die halten][, denn <hieb_mitte>|, und das bleibt so|, auch wenn andere lauter sind|].',
      ],
      kern: [
        '[Unsere Kernvorhaben|Unsere wichtigsten Projekte|Was wir zuerst anpacken|Ganz oben auf unserer Liste|Unsere Prüfsteine|Womit wir anfangen]: {kernl}[ – <kern_zus>|].',
        '[Konkret heißt das|Dafür stehen|Was das konkret bedeutet|Daran lassen wir uns messen|Auf dem Zettel stehen|Für die nächsten Jahre heißt das]: {kernl}[, <kern_zus>|].',
        '[Im Parlament|In der nächsten Legislatur|Nach der Wahl|Vom ersten Tag an|Mit Ihrer Stimme|In jeder Abstimmung] [setzen wir uns ein für|treiben wir voran|kämpfen wir für|stehen wir für] {kernl}[ – <kern_zus>|].',
        '{kernl} – [das sind|so heißen|das bleiben] [unsere wichtigsten Vorhaben|die Projekte, mit denen wir antreten|unsere ersten Schritte|die Prüfsteine unserer Arbeit][, <kern_zus>|].',
      ],
      kern_zus: ['das ist unser Fahrplan', 'damit fangen wir an', 'daran lassen wir uns messen', 'Schritt für Schritt', 'ohne Ausreden', 'und zwar zügig', 'mit klarer Finanzierung', 'gemeinsam mit den Betroffenen'],
      schluss: [
        '<schlusswort_{stil}>',
        '[Darum|Deshalb|Dafür] [bitten wir um Ihr Vertrauen|werben wir um Ihre Stimme|treten wir an|machen wir Politik]: für <wert_{stil}>.',
        '[Denn|Klar ist:|Eines ist sicher:|Und ehrlich gesagt:] <hieb_{stil}> – [wir machen es anders|bei uns nicht|mit uns gibt es das nicht|das ändern wir].',
      ],
      ...HALTUNG,
    },
    beispiel: (i) => {
      const d = dice(i, 'prog');
      if (d.r() < 0.45) {
        // Partei des Spiels: Achsen aus der Haltung, Kernvorhaben fest wie im Spiel
        const p = d.one(NPC_PARTIES);
        const ax = Object.entries(p.pos).filter(([, v]) => Math.abs(v) >= 0.15).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 2).map(([k, v]) => ({ k, pos: v >= 0 }));
        return { name: p.name, short: p.short, achsen: ax, kern: VORLAGEN.slice(NPC_PARTIES.indexOf(p) * 3, NPC_PARTIES.indexOf(p) * 3 + 3) };
      }
      const [name, short] = d.one(SPIELER_PARTEIEN);
      const ax = d.some(['markt', 'staat', 'oeko'], d.int(0, 2)).map((k) => ({ k, pos: d.r() < 0.5 }));
      return { name, short, achsen: ax, kern: d.some(VORLAGEN, d.int(0, 3)) };
    },
  },

  // ==================================================================== Wahlkampf
  /** Daten: {name, rolle, short, ort, thema (Akkusativ, z. B. „den Haushalt“), haltung (Satz der Partei)} – muss den Nachnamen enthalten */
  'polWahlkampf.kundgebung': {
    llm: 'polWahlkampf', label: 'Wahlkampf: Kundgebung', len: [100, 480],
    check: { facts: factsAll, forbid: [MARKET_RE] },
    vars(d) { return { nn: nachname(d.name), rolle: amtForm(d.rolle, weiblichVon(d.name)), satz: String(d.haltung ?? '').replace(/[.!?]$/, ''), pn: parteiNomen(d.short), stil: stilVon(d.short) }; },
    rules: {
      text: ['<szene> <rede> <echo>', '<szene> <echo> <rede>', '<szene> <rede> <stimmung> <echo>'],
      ort_wo: ['Auf dem Marktplatz von {ort}', 'Vor dem Rathaus von {ort}', 'In einer vollen Halle in {ort}', 'Unter freiem Himmel in {ort}', 'Im Festzelt von {ort}', 'Am Hafen von {ort}', 'Auf dem Kirchplatz von {ort}', 'In der Stadthalle von {ort}'],
      publikum: ['vor vollen Reihen', 'vor Hunderten Zuhörern', 'vor einer großen Menge', 'vor gut gelaunten Anhängern', 'vor einem gemischten Publikum', 'vor Fahnen und Plakaten', 'vor Schaulustigen und Stammwählern'],
      szene: [
        '<ort_wo> sprach {name}, {rolle}, <publikum> über {thema}.',
        '[Wahlkampfauftritt in|Heimspiel in|Großer Auftritt in|Kundgebung in] {ort}: {name}, {rolle}, [machte {thema} zum Hauptthema|stellte {thema} in den Mittelpunkt|machte {thema} zur Kernfrage des Abends|rückte {thema} ganz nach vorn] – <publikum>.',
        '[Am Wochenende|An diesem Samstag|Zum Wochenende|Am Freitagabend] [führte der Wahlkampf|verschlug es|zog es] {name}, {rolle}, nach {ort} – [es ging vor allem um|im Mittelpunkt stand der Streit um|das große Thema war der Streit um|fast alles drehte sich um] {thema}.',
        '[Mit Blasmusik|Mit Applaus|Mit Sprechchören|Mit Fähnchen] [empfingen|begrüßten] [die Anhänger|die Zuhörer|Hunderte Menschen] in {ort} {name}, {rolle}; [im Mittelpunkt|ganz oben auf der Tagesordnung|im Zentrum der Rede] stand [der Streit um {thema}|die Debatte um {thema}|der Kampf um {thema}].',
      ],
      rede: [
        '„{satz}“, rief {nn} [unter Applaus|in die Menge|gegen den Wind|unter Jubel].',
        '„{satz}“ – [für diesen Satz gab es|dafür erntete {nn}|da gab es] [lauten Beifall|stehende Ovationen|viel Applaus|Pfiffe der Gegner und Jubel der Anhänger].',
        '{nn} [wurde deutlich|legte nach|fand klare Worte|hob die Stimme]: „{satz}.“',
        '[Den lautesten Beifall|Den meisten Applaus|Die größte Zustimmung] [bekam|erntete] {nn} für [den Satz|die Ansage|das Versprechen]: „{satz}.“',
      ],
      stimmung: [
        '[Zwischenrufe|Ein paar Pfiffe|Einzelne Buhrufe|Gegendemonstranten am Rand] [gingen im Jubel unter|störten kaum|blieben die Ausnahme] – [die Stimmung in {ort} war|der Abend in {ort} blieb|der Platz in {ort} wirkte] [aufgeräumt|kämpferisch|ausgelassen|konzentriert].',
        '[Danach|Im Anschluss|Zum Schluss] [schüttelte {nn} noch lange Hände|nahm sich {nn} Zeit für Fotos und Fragen|blieb {nn} noch für Gespräche am Rand] – [viele wollten über {thema} reden|die Anhänger waren sichtlich zufrieden|in {ort} kam die Botschaft an|<wir_{stil}>, hieß es auf den Plakaten].',
      ],
      echo: [
        '[Die Umfrageinstitute|Die Meinungsforscher|Beobachter|Die Institute] sehen [nach dem Auftritt in {ort}|danach|nach diesem Wochenende] [Rückenwind|leichten Aufwind|etwas Schwung] für {pn|akk}[ – <echo_zus>|].',
        '[Nach dem Auftritt|Am Abend|Noch in der Nacht|Am Sonntag] [sprachen Beobachter von einem gelungenen Tag für {pn|akk}|meldeten die Institute leichten Rückenwind für {pn|akk}|zog {pn|nom} eine zufriedene Bilanz] – [{ort} war|der Abstecher nach {ort} war|die Station in {ort} war] [ein Erfolg|ein Heimspiel|gut gewählt|ein Volltreffer].',
        'Für {pn|akk} [war es ein guter Tag|zahlt sich der Auftritt in {ort} offenbar aus|lief es in {ort} nach Plan|war {ort} eine gute Bühne] – [die Umfragen ziehen an|die Stimmung im Lager ist gut|die Wahlkampfzentrale ist zufrieden|<echo_zus>].',
        '[Im Lager|In der Zentrale|Bei den Wahlkämpfern] {pn|gen} [war man hinterher zufrieden|herrschte danach gute Laune|sprach man von einem starken Auftritt]; [in {ort}|vor Ort|auf dem Platz] [war die Stimmung eindeutig|wurde {nn} gefeiert|blieben viele bis zum Schluss].',
      ],
      echo_zus: ['die Konkurrenz muss nachlegen', 'der Abstand zu den anderen schmilzt', 'das Thema verfängt', 'die eigenen Leute sind motiviert', 'die Plakatkleber haben wieder Lust', 'die Botschaft kam an'],
    },
    beispiel: (i) => wkBsp(i),
  },
  /** Daten wie Kundgebung – Patzer im Sonntagsinterview */
  'polWahlkampf.patzer': {
    llm: 'polWahlkampf', label: 'Wahlkampf: Patzer', len: [100, 480],
    check: { facts: factsAll, forbid: [MARKET_RE] },
    vars(d) { return { nn: nachname(d.name), rolle: amtForm(d.rolle, weiblichVon(d.name)), pn: parteiNomen(d.short) }; },
    rules: {
      text: ['<patzer> <folge>', '<patzer> <nachspiel> <folge>', '<patzer> <folge> <nachspiel>'],
      medium: ['im Sonntagsinterview', 'vor laufender Kamera', 'in der Fragerunde des Lokalradios', 'im Sommerinterview', 'beim Bürgergespräch in {ort}', 'im Podcast-Interview', 'bei einer Pressekonferenz in {ort}'],
      patzer: [
        '[Im Sonntagsinterview|Vor laufender Kamera|Im Sommerinterview|Beim Bürgergespräch in {ort}] geriet {name}, {rolle}, ins Schlingern, als es um {thema} ging, und [musste eine Aussage später korrigieren|verwechselte Zahlen und Zuständigkeiten|widersprach dem eigenen Programm|blieb eine klare Antwort schuldig].',
        '[Schwacher Auftritt|Ein Patzer zur Unzeit|Ungemütliche Minuten|Ein Abend zum Vergessen] für {name}, {rolle}: Als es <medium> um {thema} ging, [verhedderte sich {nn} in den Zahlen|kam {nn} bei den Details ins Stocken|verhaspelte sich {nn}|wich {nn} jeder Nachfrage aus].',
        'Ausgerechnet [als es um {thema} ging|in der Debatte um {thema}|beim Streit um {thema}] fehlten {name}, {rolle}, <medium> die Antworten[ – <patzer_zus>|].',
        '<medium_gross> ließ sich {name}, {rolle}, in der Debatte um {thema} [auf eine Zahl festnageln, die sich als falsch herausstellte|zu einem Versprechen hinreißen, das nicht zum eigenen Programm passt|zu einer flapsigen Bemerkung verleiten, die prompt nach hinten losging|zu einer gewagten Prognose verleiten, die noch am Abend die Runde machte|zu einem schiefen Vergleich hinreißen, der prompt nach hinten losging|auf ein Datum festlegen, das niemand halten kann].',
      ],
      medium_gross: ['Im Sonntagsinterview', 'Vor laufender Kamera', 'In der Fragerunde des Lokalradios', 'Im Sommerinterview', 'Beim Bürgergespräch in {ort}', 'Im Podcast-Interview', 'Bei einer Pressekonferenz in {ort}'],
      patzer_zus: ['das Publikum lachte', 'die Moderatorin hakte nach', 'der Ausschnitt machte schnell die Runde', 'die Pressestelle wirkte überrascht', 'die Gegner rieben sich die Hände', 'ein Mitschnitt kursierte noch am Abend'],
      nachspiel: [
        '[Am Abend|Wenig später|Noch am selben Tag|Am Montag] [musste|ließ] {nn} [eine Klarstellung nachschieben|eine Korrektur verbreiten|über die Pressestelle nachbessern|eine Entschuldigung veröffentlichen][, <nach_zus>|].',
        '[Die Wahlkampfzentrale|Das Team von {nn}|Die Parteispitze {pn|gen}] [sprach von einem Missverständnis|versuchte zu beschwichtigen|bemühte sich um Schadensbegrenzung|räumte den Fehler ein] – [das Thema bleibe Chefsache|in {ort} sei es nicht so gemeint gewesen|man werde das Programm noch einmal erklären|Fehler passierten jedem].',
      ],
      nach_zus: ['viel zu spät, sagen Kritiker', 'doch der Schaden war da', 'ohne dass es viel half', 'kleinlaut und knapp', 'mit einem gequälten Lächeln'],
      folge: [
        '[Die Konkurrenz|Der politische Gegner|Die Opposition|Die Gegenseite] [nutzte den Patzer sofort|griff das dankbar auf|spottete noch am Abend|stürzte sich auf den Fehler] – {pn|nom} [ist in der Defensive|muss Schadensbegrenzung betreiben|muss nun aufholen|steht unter Druck][, <folge_zus>|].',
        'Für {pn|akk} [kommt das zur Unzeit|ist das ein Rückschlag|ist das ärgerlich|ist das mehr als ein Ausrutscher] – [ausgerechnet in der Debatte um {thema}|gerade im Streit um {thema}|so kurz vor der Wahl|mitten in der heißen Phase]; [die Umfragen geben nach|die Konkurrenz legt zu|die eigenen Leute sind verunsichert|das Thema dürfte bleiben].',
        '[In den sozialen Netzwerken|Auf den Marktplätzen|In den Fraktionen|In der Wahlkampfzentrale] [macht der Ausschnitt die Runde|wird über den Auftritt gespottet|ist der Ärger groß|herrscht Katerstimmung] – {pn|nom} [muss nun in die Offensive kommen|braucht dringend gute Nachrichten|hofft auf einen schnellen Themenwechsel|kämpft um Glaubwürdigkeit].',
      ],
      folge_zus: ['die Umfragen geben nach', 'die Konkurrenz legt zu', 'die Stimmung im Lager ist gedrückt', 'der Wahlkampfplan gerät durcheinander', 'die Pressestelle hat viel zu tun'],
    },
    beispiel: (i) => wkBsp(i),
  },
  /** Daten: {sieger, verlierer} (Kürzel) – letzte Zeile des TV-Duells (Moderation) */
  'polWahlkampf.fazit': {
    llm: 'polWahlkampf', label: 'TV-Duell: Fazit der Moderation', len: [40, 240],
    check: { facts: factsAll },
    vars(d) { return { s: parteiNomen(d.sieger), l: parteiNomen(d.verlierer) }; },
    rules: {
      text: [
        '[Die Blitzumfrage nach der Sendung|Die erste Blitzumfrage|Die Umfrage direkt nach dem Duell|Die schnelle Zuschauerbefragung] sieht {s|akk} [vorn|klar vorn|knapp vorn|als Gewinner] – {l|nom} <defensiv>.',
        '[Nach der Sendung|In der Blitzumfrage|Bei den Zuschauern|Im ersten Stimmungsbild] [liegt {s|nom} [knapp|klar|deutlich|überraschend] vorn|hat {s|nom} [knapp|klar|deutlich|überraschend] die Nase vorn]; {l|nom} <defensiv2>.',
        '[Das Publikum sieht|Die Mehrheit der Zuschauer sieht|Das Studiopublikum sah|Die befragten Zuschauer sehen] {s|akk} als [Sieger|Gewinner|klaren Punktsieger|knappen Punktsieger] des Abends – {l|nom} <defensiv>.',
        '[Punktsieg|Ein klarer Abend|Ein guter Abend|Ein Achtungserfolg] für {s|akk}: [Laut Blitzumfrage|Nach dem ersten Stimmungsbild|Nach Ansicht der Zuschauer] [überzeugte|punktete] {s|nom} [mit klaren Antworten|bei den Kernthemen|vor allem in der Schlussrunde|mit ruhigem Auftreten]; {l|nom} <defensiv>.',
      ],
      defensiv: ['wirkte in der Defensive', 'kam selten aus der Defensive', 'fand kaum ins Duell', 'blieb blass', 'musste sich oft rechtfertigen', 'wirkte angespannt', 'kam schwer in Fahrt', 'verzettelte sich in Details', 'ließ Chancen liegen'],
      defensiv2: ['kam selten aus der Defensive', 'fand kaum ins Duell', 'blieb an diesem Abend blass', 'musste sich oft rechtfertigen', 'wirkte über weite Strecken angespannt', 'kam erst zum Schluss in Fahrt', 'konnte die Zuschauer nicht überzeugen', 'hat einiges aufzuholen'],
    },
    beispiel: (i) => { const d = dice(i, 'tv'); const [a, b] = d.some(NPC_PARTIES, 2); return { sieger: a.short, verlierer: b.short }; },
  },

  // ==================================================================== Koalitionsverhandlungen (Chronik)
  /** Daten: {parteien[Kürzel], sitze, gesamt, grund?} */
  'polKoalition.sondierung': {
    llm: 'polKoalition', label: 'Koalition: Sondierung', len: [60, 420],
    check: { facts: factsAll },
    vars(d) { const n = d.parteien ?? []; return { allein: n.length < 2, pn: pListe(n), p0: parteiNomen(n[0] ?? ''), drei: n.length > 2 }; },
    rules: {
      text: ['[?grund:{grund}: ]<start> <mehrheit>', '[?grund:{grund}: ]<start> <mehrheit> [?40:<klima>]'],
      ort: ['im Gästehaus des Parlaments', 'hinter verschlossenen Türen', 'in einem Hotel am Stadtrand von Wiborg', 'im Fraktionssaal', 'in kleiner Runde', 'bis tief in die Nacht', 'bei Kaffee und belegten Brötchen', 'unter strenger Verschwiegenheit'],
      start: [
        { if: '!allein', t: [
          '{pn|nom|cap} sondieren <ort> eine gemeinsame Regierung[ – <start_zus>|].',
          '[Erste Gespräche|Vertrauliche Gespräche|Sondierungen|Vorgespräche] zwischen {pn|dat} [haben begonnen|laufen|sind angelaufen|finden <ort> statt]: Es geht um [eine gemeinsame Regierung|ein Bündnis für die nächsten Jahre|die Frage, ob es zusammen reicht|ein mögliches Regierungsprogramm].',
          '{pn|nom|cap} [loten <ort> aus|prüfen <ort>|klopfen <ort> ab], ob es für eine gemeinsame Regierung [reicht|trägt|genügend Gemeinsamkeiten gibt][ – <start_zus>|].',
          '[Die Unterhändler|Die Spitzen|Die Verhandlungsteams|Die Fraktionschefs] {pn|gen} [treffen sich|kommen zusammen|sitzen] <ort>, um eine Regierung [auszuloten|vorzubereiten|zu schmieden][ – <start_zus>|].',
        ] },
        { if: 'allein', t: [
          '{p0|nom|cap} [bereitet eine Alleinregierung vor|stellt das eigene Regierungsteam zusammen|plant ohne Partner|sortiert die Ministerien] – [Gespräche mit anderen Fraktionen braucht es nicht|Partner sind nicht nötig|die Sitze reichen allein|ein Bündnis ist überflüssig].',
          '[Ohne Partner|Allein|Aus eigener Kraft] [will|kann] {p0|nom} regieren und [bereitet <ort> die Regierungsbildung vor|stellt <ort> das Kabinett zusammen|berät <ort> über die Ministerposten].',
        ] },
      ],
      start_zus: ['die Stimmung gilt als konstruktiv', 'erste Ergebnisse soll es bald geben', { if: '!drei', t: 'beide Seiten geben sich zuversichtlich' }, { if: 'drei', t: 'alle drei Seiten geben sich zuversichtlich' }, 'Details dringen kaum nach außen', 'die Basis schaut genau hin', 'Termine sind für die ganze Woche angesetzt'],
      mehrheit: [
        { if: '!allein', t: [
          '[Zusammen|Gemeinsam|Rechnerisch] kommen sie auf {sitze} von {gesamt} Sitzen – [genug für eine Mehrheit|eine solide Mehrheit|ein ausreichendes Polster|mehr als die Hälfte][, <mh_zus>|].',
          'Mit {sitze} von {gesamt} Sitzen [hätten|haben] {pn|nom} [eine Mehrheit|eine tragfähige Mehrheit|eine arbeitsfähige Mehrheit|die nötigen Stimmen][ – <mh_zus>|].',
          '{sitze} von {gesamt} Sitzen [bringen|brächten] {pn|nom} [zusammen|gemeinsam] auf die Waage – [das reicht für eine Regierung|eine Mehrheit ist damit sicher|die Rechnung geht auf|<mh_zus>].',
        ] },
        { if: 'allein', t: [
          '[{p0|nom|cap} kommt allein auf|Allein stellt {p0|nom}|Die Fraktion {p0|gen} zählt] {sitze} von {gesamt} Sitzen – [genug für eine Mehrheit|eine eigene Mehrheit|mehr als die Hälfte][, <mh_zus>|].',
          '{sitze} von {gesamt} Sitzen [reichen|genügen] {p0|dat} [für eine eigene Mehrheit|für die Regierung ohne Partner|für eine Alleinregierung|zum Regieren ohne Koalition][ – <mh_zus>|].',
          '[Mit|Dank] {sitze} von {gesamt} Sitzen [hat|besitzt] {p0|nom} [die absolute Mehrheit|eine eigene Mehrheit|genug Stimmen für sich allein] – [Koalitionsgespräche erübrigen sich|ein Partner wird nicht gebraucht|<mh_zus>|die Opposition kann nur zuschauen].',
        ] },
      ],
      mh_zus: ['wenn alle Abgeordneten mitziehen', 'knapp, aber ausreichend', 'mit etwas Spielraum', 'sofern die Fraktionsdisziplin hält', 'auch für schwierige Abstimmungen', 'ein komfortables Polster'],
      klima: [
        '[Beobachter|Kenner der Fraktionen|Hauptstadtjournalisten] [rechnen mit|sprechen von] [zähen Verhandlungen|einer schnellen Einigung|langen Nächten|schwierigen Gesprächen über Geld] – [der Zeitplan ist ehrgeizig|Fristen gibt es keine|bis zur Regierungserklärung dürfte es dauern|die Basis will mitreden].',
      ],
    },
    beispiel: (i) => { const d = dice(i, 'sond'); const ps = d.some(NPC_PARTIES, d.int(1, 3)).map((p) => p.short); return { parteien: ps, sitze: d.int(101, 140), gesamt: 200, grund: d.r() < 0.3 ? d.one(['Nach der Wahl', 'Nach dem Misstrauensvotum', 'Nach dem Bruch der Koalition']) : null }; },
  },
  /** Daten: {achse, hi, lo, wantHi, wantLo, hart?: Titel} */
  'polKoalition.streit': {
    llm: 'polKoalition', label: 'Koalition: Streitpunkte', len: [60, 420],
    check: { facts: factsAll },
    vars(d) { return { h: parteiNomen(d.hi), l: parteiNomen(d.lo) }; },
    rules: {
      text: ['<streit> [?hart:<hart>]', '<streit> [?hart:<hart>][?!hart:<ausgang>]'],
      streit: [
        '[Gestritten wurde vor allem über|Am meisten Zeit kostete|Der größte Brocken war|Zur Belastungsprobe wurde] {achse}: {h|nom|cap} [drängt auf|verlangt|pocht auf|will] {wantHi}, {l|nom} [hält {wantLo} dagegen|setzt auf {wantLo}|besteht auf {wantLo}|fordert {wantLo}].',
        '[Knackpunkt|Größter Streitpunkt|Der dickste Brocken|Der härteste Punkt] [bleibt|ist|war] {achse}: [Während {h|nom} {wantHi} will, pocht {l|nom} auf {wantLo}|{h|nom|cap} will {wantHi}, {l|nom} {wantLo}|{wantHi|cap} fordert {h|nom}, {wantLo} {l|nom}][ – <streit_zus>|].',
        'Bei {achse} [liegen|lagen] die Partner [weit auseinander|über Kreuz|lange im Clinch|meilenweit auseinander]: {wantHi|cap} [fordert|verlangt|will] {h|nom}, {wantLo} [{l|nom}|setzt {l|nom} dagegen|hält {l|nom} für wichtiger][ – <streit_zus>|].',
        '[Bis tief in die Nacht|Stundenlang|Über mehrere Runden|Mit Unterbrechungen] [rangen {h|nom} und {l|nom} um|stritten {h|nom} und {l|nom} über|verhandelten {h|nom} und {l|nom} über] {achse} – [die einen wollen {wantHi}, die anderen {wantLo}|{wantHi} gegen {wantLo}, so lautete die Frontlinie].',
      ],
      streit_zus: ['ein Kompromiss zeichnete sich erst spät ab', 'Vermittler aus beiden Fraktionen waren gefragt', 'zwischendurch stand alles auf der Kippe', 'am Ende half nur ein Formelkompromiss', 'die Basis beider Parteien schaute genau hin', 'beide Seiten mussten Federn lassen'],
      hart: [
        '[Am schwierigsten|Am zähesten|Am heikelsten|Am umstrittensten] war „{hart}“[ – <hart_zus>|].',
        '[Besonders umstritten war|Am längsten verhandelt wurde über|Bis zuletzt strittig blieb|Am meisten Nerven gekostet hat] „{hart}“[ – <hart_zus>|].',
        '„{hart}“ [kostete die meisten Nerven|blieb bis zuletzt offen|stand mehrmals auf der Kippe|wurde zur Machtprobe][ – <hart_zus>|].',
        'Ein [Dauerbrenner|Zankapfel|Stolperstein] war „{hart}“: {h|nom|cap} und {l|nom} [fanden erst spät zueinander|einigten sich auf eine abgeschwächte Fassung|vertagten Details in eine Arbeitsgruppe|rangen um jedes Wort].',
      ],
      hart_zus: ['am Ende gab es eine abgeschwächte Fassung', 'die Details soll eine Arbeitsgruppe klären', 'beide Seiten sprechen von einem fairen Ergebnis', 'die Formulierung im Vertrag ist bewusst vage', 'erst ein Gespräch der Parteispitzen löste den Knoten'],
      ausgang: ['[Am Ende|Schließlich|Nach vielen Stunden|Kurz vor Mitternacht] [fanden die Partner einen Kompromiss|einigte man sich auf eine Formel|stand eine gemeinsame Linie|lag ein tragfähiges Papier auf dem Tisch] – [beide Seiten können damit leben|ganz zufrieden ist niemand|die Details folgen später|mit Zugeständnissen auf beiden Seiten].'],
    },
    beispiel: (i) => { const d = dice(i, 'str'); const [a, b] = d.some(NPC_PARTIES, 2); const ax = d.one(Object.keys(ACHSE_WUNSCH)); return { achse: ACHSE_LABEL[ax], hi: a.short, lo: b.short, wantHi: ACHSE_WUNSCH[ax][0], wantLo: ACHSE_WUNSCH[ax][1], hart: d.r() < 0.6 ? d.one(VORLAGEN) : null }; },
  },
  /** Daten: {verteilung[{n, short}]} */
  'polKoalition.ressorts': {
    llm: 'polKoalition', label: 'Koalition: Ressorts', len: [40, 320],
    check: { facts: factsAll },
    vars(d) {
      const v = d.verteilung ?? [];
      const top = [...v].sort((a, b) => b.n - a.n)[0];
      return { vl: liste(v.map((x) => `${x.n} für ${parteiNomen(x.short).akk}`)), gross: top ? parteiNomen(top.short) : null, mehr: v.length > 1 && v.filter((x) => x.n === top.n).length === 1, drei: v.length > 2 };
    },
    rules: {
      text: [
        '[Bei den Ministerien|Bei der Verteilung der Ressorts|Beim Ringen um die Ministerposten|Bei den Kabinettsposten] [einigten sich die Partner|verständigten sich die Partner|fanden die Verhandler eine Lösung] [nach Sitzen|nach Fraktionsstärke|im Verhältnis der Sitze|nach dem üblichen Schlüssel]: {vl}[ – <res_zus>|].',
        '[Die Ressorts sind verteilt|Die Ministerien sind vergeben|Das Kabinett steht|Die Posten sind vergeben] – [nach Sitzen|nach Stärke der Fraktionen|gemäß dem Wahlergebnis|nach zähem Feilschen]: {vl}[, <res_zus2>|].',
        '[Nach Fraktionsstärke|Gemäß den Sitzen|Wie bei Koalitionen üblich|Ohne großen Streit] [verteilen die Partner die Ministerien|teilen die Partner die Ministerien unter sich auf|vergeben die Partner die Ministerien]: {vl}[ – <res_zus>|].',
        '[?mehr:{gross|nom|cap} [besetzt|bekommt|erhält] als [stärkere|größere] Kraft die meisten Ressorts; ][?!mehr:[Die Ressorts sind verteilt|Die Posten sind vergeben|Das Kabinett steht]; ]<schluessel>',
      ],
      schluessel: ['[der Schlüssel lautet|die Aufteilung lautet|gerechnet nach Sitzen heißt das|die Rechnung geht so]: {vl}[ – <res_zus>|].'],
      res_zus: ['das Finanzressort war bis zuletzt umkämpft', 'Überraschungen blieben aus', 'die Namen sollen bald folgen', { if: '!drei', t: 'beide Seiten zeigen sich zufrieden' }, { if: 'drei', t: 'alle Partner zeigen sich zufrieden' }, 'über einzelne Zuschnitte wurde lange gerungen', 'die Basis muss noch zustimmen'],
      res_zus2: ['wie es der Stärke im Parlament entspricht', 'ohne große Überraschung', 'nach langem Feilschen', 'mit einem Ressort mehr als erwartet für die Kleineren', 'wie vorab durchgesickert war', 'so das Ergebnis der letzten Runde'],
    },
    beispiel: (i) => { const d = dice(i, 'res'); return { verteilung: d.some(NPC_PARTIES, d.int(2, 3)).map((p) => ({ n: d.int(1, 5), short: p.short })) }; },
  },
  /** Daten: {partei} */
  'polKoalition.allein': {
    llm: 'polKoalition', label: 'Koalition: Alleinregierung', len: [40, 320],
    vars(d) { return { pn: parteiNomen(d.partei), stil: stilVon(d.partei) }; },
    rules: {
      text: [
        '{pn|nom|cap} regiert allein – [Streitpunkte|Konflikte|Differenzen|Meinungsverschiedenheiten] [mussten nur innerhalb der eigenen Reihen geklärt werden|wurden in der eigenen Fraktion ausgetragen|blieben eine Familienangelegenheit|klärte die Parteispitze intern][, <al_zus>|].',
        '[Ohne Partner|Allein an der Regierung|Mit eigener Mehrheit|Ohne Koalitionsvertrag] [muss|kann] {pn|nom} [nur sich selbst überzeugen|keine Kompromisse schließen|das eigene Programm umsetzen|auf Verhandlungsnächte verzichten] – [gestritten wurde allenfalls intern|die Linie gibt die Parteispitze vor|<al_zus>|der Fraktionsvorstand hat das letzte Wort].',
        '[Statt Kompromissen|Statt Koalitionsrunden|Statt langer Nächte] [gilt|zählt|steht] [das Wahlprogramm|das eigene Programm|die eigene Linie] {pn|gen} – [das Versprechen lautet: Politik für <wert_{stil}>|man wirbt mit dem Einsatz für <wert_{stil}>|die Parteispitze verspricht Politik für <wert_{stil}>][; <al_zus>|].',
      ],
      al_zus: ['die Fraktion soll eng eingebunden werden', 'Kritiker warnen vor zu viel Macht in einer Hand', 'die Opposition kündigt harte Arbeit an', 'intern gab es dennoch Flügelkämpfe', 'der Zeitplan ist entsprechend ehrgeizig', 'die Erwartungen der Wähler sind hoch', 'Ausreden gibt es keine mehr'],
    },
    beispiel: (i) => ({ partei: dice(i, 'al').one(NPC_PARTIES).short }),
  },
  /** Daten: {vorhaben[Titel], chef} */
  'polKoalition.einigung': {
    llm: 'polKoalition', label: 'Koalition: Einigung', len: [40, 480],
    check: { facts: factsAll },
    vars(d) {
      const w = weiblichVon(d.chef);
      // Amt nach dem Geschlecht der Figur; unbekannt (Spielername): Sätze ohne Amtsbezeichnung
      return { vl: d.vorhaben?.length ? quote(d.vorhaben) : null, nv: (d.vorhaben ?? []).length, amt: w == null ? null : w ? 'Regierungschefin' : 'Regierungschef' };
    },
    rules: {
      text: ['<inhalt> <chef>', '<chef> <inhalt>'],
      inhalt: [
        { if: 'vl', t: [
          '[Im Vertrag|Im Koalitionsvertrag|Auf den Seiten des Vertrags] {vorhaben|num:steht:stehen} [vor allem|unter anderem|ganz oben|als Kern] {vl}[ – <ein_zus>|].',
          '[Vereinbart {vorhaben|num:ist:sind}|Auf der Liste {vorhaben|num:steht:stehen}|Fest verabredet {vorhaben|num:ist:sind}|Beschlossene Sache {vorhaben|num:ist:sind}] {vl}[ – <ein_zus>|].',
          '[Der Vertrag nennt|Das Papier nennt|Die Partner nehmen sich vor|Die neue Regierung will umsetzen]: {vl}[ – <ein_zus>|].',
        ] },
        { if: '!vl', t: [
          '[Der Vertrag|Das Papier|Der Koalitionsvertrag|Die Vereinbarung] [setzt auf|steht für|verspricht] [Verwalten statt neuer Vorhaben|Stabilität statt großer Würfe|Ruhe statt neuer Baustellen|solide Arbeit statt Schlagzeilen|Ordnung im Haushalt statt neuer Gesetze][ – <ein_zus2>|].',
          '[Große Vorhaben|Neue Projekte|Neue Gesetze|Große Reformen] [enthält der Vertrag nicht|sind nicht geplant|sucht man im Vertrag vergeblich] – [Verwalten steht im Vordergrund|Stabilität geht vor|erst einmal soll Ruhe einkehren|der Haushalt hat Vorrang][, <ein_zus2>|].',
        ] },
      ],
      ein_zus: ['die Finanzierung soll ein eigener Anhang regeln', 'Zeitpläne nennt der Vertrag nicht', 'die Reihenfolge ist noch offen', 'alle Partner können Erfolge vorweisen', 'die Basis muss noch zustimmen', 'Kritiker vermissen große Würfe'],
      ein_zus2: ['so die Unterhändler', 'Kritiker sprechen von Stillstand', 'die Opposition spottet bereits', 'die Wirtschaft begrüßt die Ruhe', 'zumindest für das erste Jahr', 'die Verbände reagieren gemischt', 'große Pläne sollen später folgen'],
      chef: [
        '[Die Regierung führt künftig|An der Spitze der Regierung steht|Das Kabinett leitet künftig|Die Regierungsführung übernimmt] {chef}[ – <chef_zus>|].',
        { if: 'amt', t: '[{amt} wird|Ins Amt der Regierungsspitze rückt|Neue Nummer eins im Kabinett wird] {chef}[ – <chef_zus>|].' },
        '{chef} [soll die Regierung führen|übernimmt die Regierungsführung|steht künftig an der Spitze des Kabinetts][, <chef_zus2>|].',
        { if: 'amt', t: '{chef} [wird {amt}|soll {amt} werden|wird zur neuen Regierungsspitze gewählt][, <chef_zus2>|].' },
        '[Die Wahl im Parlament gilt als Formsache|Die Abstimmung im Parlament steht noch aus|Die Vereidigung folgt in Kürze]: {chef} [soll die Regierung führen|wird an der Spitze des Kabinetts stehen|soll das Kabinett leiten].',
      ],
      chef_zus: ['die Wahl im Parlament gilt als Formsache', 'die Vereidigung folgt in Kürze', 'unumstritten ist die Personalie nicht', 'die Fraktionen haben bereits zugestimmt', 'eine Überraschung ist das nicht'],
      chef_zus2: ['so die Einigung der Parteispitzen', 'wie seit Tagen erwartet', 'ein Zeichen der Kontinuität', 'nach langem Ringen um die Spitze', 'mit breiter Rückendeckung'],
    },
    beispiel: (i) => { const d = dice(i, 'ein'); const p = person({ pick: (l) => d.one(l), chance: (x) => d.r() < x }, 'chef'); return { vorhaben: d.some(VORLAGEN, d.int(0, 3)), chef: p.name }; },
  },

  // ==================================================================== Bürgerfragen
  /**
   * Daten: {thema: haushalt|arbeit|energie|pflege|netz|sicherheit|preise|vorlage, titel? (bei vorlage)} – Lebenslage und
   * eine Frage mit „?“ (Alltagssprache, ohne Namen)
   */
  'polBuergerfrage.frage': {
    llm: 'polBuergerfrage', label: 'Bürgerfrage', len: [25, 260],
    vars(d) { return { th: ['haushalt', 'arbeit', 'energie', 'pflege', 'netz', 'sicherheit', 'preise', 'vorlage'].includes(d.thema) ? d.thema : 'preise', mitTitel: !!d.titel }; },
    rules: {
      text: ['<lage_{th}> <frage_{th}>', '<lage_{th}> <frage_{th}>', '<frage_{th}>'],
      kopf: ['Meine Frage an Sie:', 'Deshalb frage ich Sie:', 'Ganz direkt gefragt:', 'Ich möchte von Ihnen wissen:', 'Darum meine Frage:', 'Also frage ich:', 'Mich würde interessieren:'],
      seit: ['Seit Monaten', 'Seit dem Winter', 'Seit dem Frühjahr', 'Inzwischen', 'Schon wieder', 'Seit Jahren'],

      lage_haushalt: [
        '[Ich bin Rentnerin|Ich bin Rentner|Ich bin Witwe|Ich lebe von einer kleinen Rente|Ich habe ein Leben lang eingezahlt] und lese [ständig|jeden Tag|überall|in jeder Zeitung] [vom Haushaltsloch|von Sparplänen|von Kürzungen|von neuen Schulden][, das macht mir Sorgen|, das beunruhigt mich|, und mir wird mulmig|].',
        '[Als Selbstständige|Als Handwerksmeister|Als Mutter von Schulkindern|Als Erzieherin|Als Beamter im Ruhestand] [frage ich mich|wüsste ich gern|will ich verstehen], [wer die Lücke im Haushalt am Ende bezahlt|wo der Staat sparen will|warum immer erst bei den Kleinen gekürzt wird|wie das mit den Schulden weitergehen soll].',
      ],
      frage_haushalt: [
        '<kopf> [Wird bei meiner Rente gespart|Wird bei Schulen und Kitas gekürzt|Kommen neue Steuern auf uns zu|Zahlen am Ende wieder die Kleinen], wenn der Haushalt [nicht reicht|knapp wird|in Schieflage gerät|aus dem Ruder läuft]?',
        'Wie wollen Sie den Haushalt [in Ordnung bringen|sanieren|wieder ins Lot bringen|stabil halten], ohne [bei der Rente zu kürzen|die Steuern zu erhöhen|neue Schulden zu machen|bei den Schwächsten zu sparen] – [und wo genau setzen Sie an|und was heißt das für Leute wie mich|und wann sagen Sie das ehrlich]?',
        '<kopf> [Wo genau|An welcher Stelle|In welchen Bereichen|Bei wem] wollen Sie sparen, [wenn das Geld nicht reicht|damit der Haushalt wieder stimmt|bevor neue Schulden kommen|ohne dass es die Falschen trifft]?',
      ],
      lage_arbeit: [
        '[In unserem Betrieb|Bei uns im Werk|In meiner Abteilung|Auf unserer Baustelle|Bei uns im Lager] wird [seit Wochen|inzwischen offen|hinter vorgehaltener Hand|jeden Tag] über [Kurzarbeit|Entlassungen|eine Schließung|eine Verlagerung] geredet[, und die Stimmung ist mies|, und keiner weiß, wie es weitergeht|, und viele haben Angst|].',
        '[Mein Sohn|Meine Tochter|Mein Neffe|Meine Nachbarin] sucht <seit_klein> [einen Ausbildungsplatz|eine feste Stelle|eine Arbeit in der Region|einen Job nach dem Studium] und [bekommt nur Absagen|hört gar nichts|denkt schon ans Wegziehen|verliert langsam den Mut].',
      ],
      seit_klein: ['seit Monaten', 'seit dem Winter', 'seit dem Frühjahr', 'inzwischen', 'schon wieder', 'seit Jahren'],
      frage_arbeit: [
        '<kopf> Was tun Sie [konkret|ganz praktisch|in den nächsten Monaten|jetzt], damit [die Jobs bei uns bleiben|die Betriebe in der Region überleben|junge Leute hier eine Zukunft haben|niemand ins Bodenlose fällt]?',
        'Wie wollen Sie [verhindern|dafür sorgen], dass [noch mehr Betriebe schließen|die Arbeitsplätze in der Region bleiben|Ausbildung wieder attraktiv wird|Kurzarbeit nicht zur Dauerlösung wird] – [und was davon merken wir bald|und wann sehen wir davon etwas|und was sagen Sie den Betroffenen]?',
        '<kopf> [Welche Hilfe gibt es|Was haben Sie vor|Welchen Plan haben Sie] für [Betriebe in der Krise|Beschäftigte in Kurzarbeit|junge Leute ohne Ausbildungsplatz|Familien, deren Ernährer arbeitslos wird]?',
      ],
      lage_energie: [
        '[Ich heize mit Öl|Wir wohnen in einem alten Haus|Ich habe eine kleine Bäckerei|Wir sind eine Familie mit kleinen Kindern|Ich bin Pendlerin auf dem Land|Ich bin Student in einer kalten Altbauwohnung] und [die letzte Abrechnung|die Nachzahlung|der neue Abschlag|die Stromrechnung] hat mich [erschreckt|umgehauen|schlaflos gemacht|wütend gemacht].',
        '<seit> [frisst die Heizung|fressen Strom und Gas|frisst der Tank|fressen die Energiekosten] [einen großen Teil|einen immer größeren Teil|fast die Hälfte|ein ganzes Stück] [unseres Einkommens|meiner Rente|unseres Umsatzes|meines Lohns][, und ich weiß nicht weiter|, und es wird nicht besser|, und Rücklagen haben wir keine|].',
      ],
      frage_energie: [
        '<kopf> Wann kommt eine [echte|spürbare|gezielte|schnelle] Entlastung für [Haushalte wie unseren|kleine Betriebe|Menschen auf dem Land|Leute mit wenig Geld] – [und wie sieht sie aus|und wer bekommt sie|noch vor dem Winter|und reicht sie dann auch]?',
        'Wie sollen [kleine Betriebe|Familien wie unsere|Rentner mit Ölheizung|Pendler ohne Bus] die Energiepreise [noch stemmen|auf Dauer bezahlen|durch den Winter bringen] – und was [tun Sie|unternimmt die Regierung|plant das Parlament] [dagegen|konkret|als Nächstes]?',
        '<kopf> Was [tun Sie|unternehmen Sie|planen Sie], damit [Heizen|Strom|Tanken|Energie] [wieder bezahlbar wird|nicht zum Luxus wird|auch für Leute mit kleinem Einkommen bezahlbar bleibt|uns nicht ruiniert]?',
      ],
      lage_pflege: [
        '[Meine Mutter|Mein Vater|Meine Schwiegermutter|Mein Mann] wartet <seit_klein> [auf einen Pflegeplatz|auf einen Termin beim Facharzt|auf einen ambulanten Pflegedienst|auf eine Reha], und [wir sind am Ende unserer Kräfte|ich pflege nebenher und arbeite voll|niemand fühlt sich zuständig|die Wartelisten sind endlos].',
        '[Ich bin Pflegekraft|Ich arbeite in einer Klinik|Ich bin Altenpflegerin|Ich arbeite im Rettungsdienst] und [auf unserer Station fehlt Personal an allen Ecken|wir sind dauerhaft unterbesetzt|Überstunden sind normal geworden|viele Kolleginnen hören auf].',
      ],
      frage_pflege: [
        '<kopf> Was [ändern Sie|tun Sie|unternehmen Sie] [konkret|ganz praktisch|als Erstes], damit [Pflegebedürftige nicht monatelang warten|Pflegekräfte bleiben|Angehörige entlastet werden|Termine wieder schneller frei werden]?',
        'Warum [dauert es so lange|ist es so schwer|ist es fast unmöglich], [einen Arzttermin|einen Pflegeplatz|einen Pflegedienst|eine Reha] zu bekommen – und [was tun Sie dagegen|wann ändert sich das|wer ist dafür eigentlich zuständig]?',
        '<kopf> [Wie wollen Sie|Wann werden Sie|Mit welchem Plan wollen Sie] [Pflege und Kliniken|die Pflege zu Hause|die Krankenhäuser auf dem Land|die Arbeit in der Pflege] [besser ausstatten|endlich stärken|attraktiver machen|vor dem Kollaps bewahren]?',
      ],
      lage_netz: [
        '[Bei uns im Dorf|In unserer Siedlung|Auf unserem Hof|In meinem Ortsteil] bricht [das Netz|das Internet|der Mobilfunk|die Verbindung] [ständig|mehrmals am Tag|bei jedem Videoanruf|abends regelmäßig] ab[, und Homeoffice ist kaum möglich|, und die Kinder können keine Hausaufgaben hochladen|, und mein Betrieb verliert Aufträge|].',
        '[Ich arbeite von zu Hause|Ich betreue meine Kinder beim Onlineunterricht|Ich verkaufe meine Waren im Internet|Ich bin Landärztin mit Videosprechstunde] und [warte <seit_klein> auf Glasfaser|lebe mit einer Leitung wie vor Jahrzehnten|stehe zum Telefonieren im Garten|fahre zum Hochladen in die Kreisstadt].',
      ],
      frage_netz: [
        '<kopf> [Wann kommt [der Ausbau|endlich Glasfaser|schnelles Internet|ein stabiles Mobilfunknetz]|Wann genau kommt [der Ausbau|Glasfaser|schnelles Internet]|Wer kümmert sich um [den Ausbau|Glasfaser|schnelles Internet|ein stabiles Mobilfunknetz]|Wer bezahlt [den Ausbau|die Glasfaser|die Funkmasten]] [auch in unserem Dorf|bei uns auf dem Land|in Orten wie unserem|auch in den letzten Ecken]?',
        'Was tun Sie, damit [der Mobilfunk|das schnelle Internet|Glasfaser|ein stabiles Netz] [auch in den Dörfern ankommt|nicht an der Stadtgrenze aufhört|nicht noch Jahre auf sich warten lässt] – [und wann merken wir das|und wer ist dafür zuständig|und warum dauert das so lange]?',
        '<kopf> [Wie viele Jahre|Wie lange] sollen [wir|Orte wie unserer|Familien auf dem Land|kleine Betriebe] noch [auf schnelles Internet warten|mit Funklöchern leben|im digitalen Abseits stehen]?',
      ],
      lage_sicherheit: [
        '[Ich lese|Man hört|Überall steht|In den Nachrichten heißt es], dass [für Verteidigung|für Sicherheit|für die Armee|für den Verteidigungsetat] [immer mehr Geld|sehr viel Geld|viel mehr Geld als früher|zusätzliches Geld] [ausgegeben wird|fließen soll|bereitsteht][, während bei uns die Schule verfällt|, während die Bushaltestelle seit Jahren kaputt ist|, und ich will verstehen, wofür|].',
        '[Als Steuerzahler|Als Mutter eines Soldaten|Als Unternehmerin|Als ehemaliger Polizist] [will ich wissen|interessiert mich|frage ich mich], [ob das Geld für Sicherheit gut angelegt ist|wer über diese Ausgaben wacht|was wir für unser Geld bekommen|ob das wirklich nötig ist].',
      ],
      frage_sicherheit: [
        '<kopf> Wofür wird das Geld im Verteidigungsetat [konkret|genau|tatsächlich|eigentlich] ausgegeben, und [wer kontrolliert das|wie verhindern Sie Verschwendung|was bringt es uns im Alltag|warum ist es so viel]?',
        'Können Sie erklären, [wofür|wie sinnvoll|nach welchen Kriterien|wie sparsam] das Geld [für Sicherheit|im Verteidigungsetat|für die Armee] ausgegeben wird – [und wer prüft das|und was davon bei uns ankommt|ohne Fachchinesisch]?',
        '<kopf> Wie stellen Sie sicher, dass [der Verteidigungsetat|das Geld für Sicherheit|jeder Euro für die Armee] [nicht verschwendet wird|sinnvoll ausgegeben wird|nicht in Prestigeprojekten versickert|auch wirklich Sicherheit bringt]?',
      ],
      lage_preise: [
        '[An der Supermarktkasse|Beim Bäcker|Beim Wocheneinkauf|Auf dem Wochenmarkt|In der Apotheke] wird mir [jedes Mal anders|regelmäßig schlecht|inzwischen angst und bange|ganz anders], [weil alles teurer wird|weil ich vieles zurücklegen muss|weil das Geld nicht mehr reicht|seit Butter und Brot so teuer sind].',
        '[Ich bin alleinerziehend|Ich bin Rentnerin|Ich bin Azubi|Ich bin Kassiererin|Ich bin Paketbote] und [rechne jeden Einkauf durch|komme am Monatsende kaum noch hin|habe auf vieles verzichtet|kaufe nur noch im Angebot].',
      ],
      frage_preise: [
        '<kopf> [Was tut die Regierung|Was tun Sie|Was unternimmt das Parlament|Welche Pläne gibt es] für [die Verbraucher|normale Familien|Leute mit kleinem Einkommen|Rentner und Alleinerziehende], damit das Leben [wieder bezahlbar wird|nicht noch teurer wird|planbar bleibt]?',
        'Wie wollen Sie [die Preise in den Griff bekommen|die Teuerung bremsen|uns beim Einkauf entlasten|verhindern, dass alles noch teurer wird] – [und wann merken wir davon etwas|und was davon kommt bei uns an|und reicht das überhaupt]?',
        '<kopf> [Warum|Wieso] [steigen die Preise immer weiter|wird alles teurer, nur die Löhne nicht|bleibt am Monatsende nichts übrig], und [was tun Sie dagegen|wann hört das auf|wer hilft uns jetzt]?',
      ],
      lage_vorlage: [
        { if: 'mitTitel', t: ['[Ich habe|Ich habe in den letzten Tagen|Ich habe abends|Ich habe am Küchentisch] [viel|einiges|lange|in der Zeitung] über „{titel}“ gelesen[ und verstehe nicht alles|, aber die Folgen sind mir unklar| und bin hin- und hergerissen|, und die Meinungen gehen weit auseinander].', '[In meinem Betrieb|In meinem Verein|In unserer Familie|Unter meinen Nachbarn] [wird|gibt es] [heftig|viel|seit Tagen] [über „{titel}“ diskutiert|Streit über „{titel}“|Gerede über „{titel}“][, und jeder sagt etwas anderes|, und ich will es genau wissen|].'] },
        { if: '!mitTitel', t: ['[Ich verfolge|Wir verfolgen|Ich lese] [die Debatte im Parlament|die Abstimmungen|die Arbeit im Parlament] [genau|mit Interesse|seit Wochen][, aber vieles bleibt unklar|, und ich habe Fragen|].'] },
      ],
      frage_vorlage: [
        { if: 'mitTitel', t: [
          '<kopf> Wie [stimmen Sie bei „{titel}“ ab|werden Sie bei „{titel}“ abstimmen|wollen Sie bei „{titel}“ abstimmen|entscheiden Sie sich bei „{titel}“] – und [warum|mit welcher Begründung|was spricht aus Ihrer Sicht dafür oder dagegen]?',
          'Was bedeutet „{titel}“ [für Leute wie mich|für meine Familie|für meinen Betrieb|für unsere Region], und [wie stimmen Sie ab|wofür stimmen Sie|wie entscheiden Sie sich]?',
          '<kopf> [Wem nützt|Wen trifft|Was ändert] „{titel}“ [im Alltag|konkret|am Ende] – und [stimmen Sie dafür oder dagegen|wie werden Sie abstimmen|warum sollte ich das gut finden]?',
        ] },
        { if: '!mitTitel', t: ['<kopf> Wie stimmen Sie bei der aktuellen Vorlage ab – und [warum|mit welcher Begründung|was spricht dafür oder dagegen]?', 'Was bedeutet die aktuelle Vorlage [für Leute wie mich|für meine Familie|für unsere Region], und [wie stimmen Sie ab|wofür stimmen Sie]?'] },
      ],
    },
    beispiel: (i) => { const d = dice(i, 'bf'); return { thema: d.one(['haushalt', 'arbeit', 'energie', 'pflege', 'netz', 'sicherheit', 'preise', 'vorlage']), titel: d.one(VORLAGEN) }; },
  },
  /** Daten: {name, thema: Label} – Antwort des Büros, beginnt mit „Das Büro von …“, ohne Ziffern */
  'polBuergerfrage.buero': {
    llm: 'polBuergerfrage', label: 'Bürgerfrage: Antwort des Büros', len: [60, 320],
    check: { noDigits: true },
    vars(d) { return { nn: nachname(d.name) }; },
    rules: {
      text: ['Das Büro von {name} <teilt> <ernst> <noch>', 'Das Büro von {name} <teilt> <ernst> <zusatz> <noch>'],
      zusatz: ['[Gerade bei diesem Thema|Bei einer solchen Frage|Hier] [gebe es|brauche es] keine [schnellen|einfachen|billigen] Antworten[, räumt das Büro ein|, heißt es|].', '[Viele|Zahlreiche|Etliche] Zuschriften [zum selben Thema|in dieser Sache|mit ähnlichen Fragen] [hätten das Büro|hätten das Team von {nn}] [erreicht|in den letzten Wochen erreicht|zuletzt erreicht][; man sammle sie|, jede werde gelesen|].', 'Im [zuständigen|federführenden] Ausschuss [stehe das Thema|sei die Frage] [bereits auf der Liste|ohnehin auf der Tagesordnung|schon länger auf dem Plan][, versichert das Büro|].', 'Wichtig sei, [dass Betroffene sich melden|dass solche Fragen gestellt werden|dass das Parlament davon erfährt][ – nur so komme Bewegung in die Sache| – das helfe bei den Beratungen|, betont das Team von {nn}].', '[Auch andere Abgeordnete|Auch Kolleginnen und Kollegen aus anderen Fraktionen|Selbst die Fachpolitiker] [kennten die Sorge bereits|hätten das Anliegen längst auf dem Schirm|beschäftigten sich mit der Frage][; man spreche miteinander|, heißt es|].', 'Jede Zuschrift werde [gelesen|beantwortet|ernst genommen], [versichert das Büro|heißt es weiter|so das Team][ – auch wenn es manchmal dauere|, notfalls in mehreren Schritten|].', 'Zuständig seien [mehrere Stellen|verschiedene Ausschüsse|Bund und Länder gemeinsam]; [das mache es nicht einfacher|das brauche Abstimmung|das koste Zeit][, räumt das Büro ein|].'],
      teilt: ['teilt mit:', 'erklärt:', 'antwortet:', 'lässt wissen:', 'schreibt:', 'teilt schriftlich mit:'],
      ernst: [
        'Man nehme die [Sorgen|Fragen|Hinweise|Anliegen] [um|rund um] {thema} [ernst|sehr ernst|aufmerksam zur Kenntnis] und arbeite [an Lösungen im laufenden Verfahren|an Verbesserungen|mit den zuständigen Stellen an Antworten|an einer tragfähigen Lösung].',
        'Die Fragen rund um {thema} [seien berechtigt|würden sorgfältig geprüft|kämen bei vielen Menschen auf|würden im Büro gesammelt]; [man arbeite an Lösungen|das Thema stehe auf der Tagesordnung|der zuständige Ausschuss sei eingebunden|man stehe dazu mit den Fachleuten in Kontakt].',
        '[Um {thema} kümmere sich das Büro [intensiv|schon seit Längerem|derzeit besonders]|Das Thema stehe [ganz oben auf der Liste des Büros|weit oben auf der Tagesordnung der Fraktion|schon länger auf dem Plan]|Mit {thema|dat} befasse sich [das Büro|auch die Fraktion] [intensiv|schon seit Längerem|derzeit besonders]]; [man bitte um Geduld|Ergebnisse folgten im laufenden Verfahren|einfache Antworten gebe es leider nicht|man prüfe alle Vorschläge].',
        '[Für die Frage|Für den Hinweis|Für die offenen Worte] rund um {thema} [danke man ausdrücklich|bedanke man sich|sei man dankbar]; [solche Rückmeldungen flössen in die Beratungen ein|das Anliegen werde weitergegeben|man nehme es in die nächste Sitzung mit|gerade solche Fragen seien wichtig].',
      ],
      noch: [
        'Sobald es Neues [gebe|zu berichten gebe|aus den Beratungen gebe], [melde sich|antworte|äußere sich] {nn} [persönlich|selbst|ausführlich][, so das Büro| – versprochen|].',
        'In der nächsten [Bürgersprechstunde|Sprechstunde im Wahlkreis|Sitzungspause] [stehe|sei] {nn} [für Fragen bereit|ansprechbar|persönlich da][; Termine vergebe das Büro|, heißt es weiter|].',
        'Persönlich wolle {nn} [nach der Sitzungswoche|in Kürze|nach den Beratungen|so bald wie möglich] [antworten|Stellung nehmen|darauf eingehen][, sobald die Fakten auf dem Tisch lägen|, ohne etwas zu versprechen, was nicht zu halten sei|].',
        'Mehr dazu [folge|komme|werde nachgereicht] [nach den Beratungen|in Kürze|zur nächsten Sitzungswoche|nach der Ausschusssitzung], [so das Büro|heißt es|schreibt das Team von {nn}|so die Mitarbeiter].',
        'Um [etwas|ein wenig] Geduld [bitte|ersuche] [das Team von {nn}|das Büro][, die Sache sei {nn} wichtig|, man bleibe dran|, Antworten folgten|].',
        '{nn} [werde sich|wolle sich] [nach der Sitzungswoche|in Kürze|so bald wie möglich|zu einem späteren Zeitpunkt] [persönlich|selbst|ausführlich] [dazu äußern|zurückmelden|melden].',
        '[Eine ausführliche|Eine persönliche|Eine genauere|Eine schriftliche] [Stellungnahme|Antwort|Rückmeldung] von {nn} [folge|werde nachgereicht|komme|stehe noch aus][, sobald die Beratungen abgeschlossen seien|, sobald es Neues gebe|]. ',
        '[Weitere Informationen|Eine persönliche Antwort|Einzelheiten] [gebe es|komme|liefere {nn}] [in Kürze|zu einem späteren Zeitpunkt|nach den Beratungen|in der nächsten Bürgersprechstunde][, so das Büro|, heißt es|].',
        '[Bis dahin|Bis zur nächsten Sitzungswoche|Vorerst] [bitte|verweise] [das Büro|das Team von {nn}] [um Verständnis|auf die Bürgersprechstunde|auf die laufenden Beratungen|um etwas Geduld][; {nn} sei die Sache wichtig|; {nn} habe das Anliegen auf dem Tisch|].',
      ],
    },
    beispiel: (i) => { const d = dice(i, 'bb'); const p = person({ pick: (l) => d.one(l), chance: (x) => d.r() < x }, 'mp'); return { name: p.name, thema: d.one(['den Haushalt', 'Arbeitsplätze', 'die Energiepreise', 'Pflege und Gesundheit', 'schnelles Internet', 'Sicherheit', 'die Preise im Alltag']) }; },
  },

  // ==================================================================== Morgenbriefing: Woche im Parlament
  /** Daten: {items[{titel, stufe, abstimmung, branchen[]}]} */
  polBriefing: {
    label: 'Politisches Briefing', len: [60, 720],
    check: { facts: factsAll, forbid: [MARKET_RE] },
    vars(d) {
      // Stufe als Ortsangabe („im Ausschuss“); gleiche Stufe wie die Vorlage davor → „ebenfalls …“ statt doppelter Angabe
      const it = (d.items ?? []).map((x, k, all) => ({ ...x, bl: x.branchen?.length ? liste(x.branchen) : null, wo: STUFE_WO[x.stufe] ?? `in der Stufe ${x.stufe}`,
        gleich: k > 0 && all[k - 1].stufe === x.stufe && !x.abstimmung }))
        .map((x) => ({ ...x, neu: !x.abstimmung && !x.gleich }));
      return { i1: it[0] ?? null, i2: it[1] ?? null, i3: it[2] ?? null, i4: it[3] ?? null, n: it.length, eins: it.length === 1, viele: it.length >= 3 };
    },
    rules: {
      text: [
        '<auftakt> <item@i1>[?i2: <item@i2>][?i3: <item@i3>][?i4: <item@i4>] <offen>', '<auftakt> <item@i1>[?i2: <item@i2>][?i3: <item@i3>][?i4: <item@i4>] <offen>',
        // Kontext: Einstieg (Wahlwoche, Kalender, Wetter), Rückbezug auf Wahl/Gesetz/Krise, laufender Faden, Haltung des Korrespondenten
        { if: 'kx.auftakt | kx.bezug | kx.faden', w: 2, t: [
          '[?kx.auftakt:<kx_auftakt> ]<auftakt> <item@i1>[?i2: <item@i2>][?i3: <item@i3>] [?kx.bezug:<kx_bezug> ]<offen>',
          '<auftakt> <item@i1>[?i2: <item@i2>][?i3: <item@i3>][?i4: <item@i4>] [?kx.faden:<kx_faden> ][?kx.bezug & !kx.faden:<kx_bezug> ]<offen>',
        ] },
        { if: 'kx.autor & !viele', t: '<auftakt> <item@i1>[?i2: <item@i2>] <offen> <kx_pol_haltung>' },
      ],
      // Haltung des Korrespondenten (Stilmarken, ohne Marktbezug)
      kx_pol_haltung: [
        '@ironisch [Man darf gespannt sein, wer am Ende wieder alles schon vorher gewusst hat|Im Plenarsaal wird man wieder sehr grundsätzlich werden|Die Fraktionen haben ihre Reden sicher schon geprobt][?kx.marotte: – {kx.marotte}].',
        '@trocken [Termine stehen, Ergebnisse nicht|Mehr ist zur Woche nicht zu sagen|Der Kalender ist voll, die Mehrheiten sind es nicht][?kx.marotte: – {kx.marotte}].',
        '@skeptisch [Ob die Fraktionen so geschlossen sind, wie sie tun, wird sich zeigen|Große Ankündigungen gab es schon viele][?kx.marotte: – {kx.marotte}].',
        '@begeistert [Es wird eine lebhafte Woche im Parlament|Für Freunde der Debatte ist das eine gute Woche][?kx.marotte: – {kx.marotte}].',
      ],
      auftakt: ['Diese Woche im Parlament:', 'Was im Parlament ansteht:', 'Die politische Woche im Überblick:', 'Auf der Tagesordnung des Parlaments:', 'Der Wochenplan des Parlaments:', 'Was die Abgeordneten diese Woche beschäftigt:', 'Im Plenum und in den Ausschüssen:',
        'Der Blick ins Parlament für diese Woche:', 'Neues aus dem Plenarsaal:', 'Was die Fraktionen gerade umtreibt:', 'Für die Sitzungswoche notiert:', 'Aus den Ausschüssen und dem Plenum:',
        'Wichtig für die kommenden Tage:', 'Die Gesetzgebung dieser Tage:', 'Unser politischer Wochenzettel:', 'Wer die Politik verfolgt, sollte wissen:', 'Was in Wiborg verhandelt wird:',
        'Auf dem Tisch der Abgeordneten:', 'Kompakt aus dem Parlament:', 'Vor den Sitzungstagen ein Überblick:', 'Politik zum Mitnehmen:'],
      // Branchen mit Numerus: „die Branche Energie“ bzw. „die Branchen Energie und Konsum“, Verb passend dazu
      item: [
        '[?x.abstimmung:[Die Abstimmung über|Die Entscheidung über|Die Schlussabstimmung zu] „{x.titel}“ steht an][?x.gleich:Ebenfalls {x.wo}: „{x.titel}“][?x.neu:„{x.titel}“ [liegt|steckt] [derzeit|gerade|noch] {x.wo}][?x.bl: – [betroffen sein {x.branchen|num:könnte:könnten}|im Blick {x.branchen|num:ist:sind}] <brw@x>].',
        '[?x.abstimmung:[Zur Abstimmung steht|Abgestimmt wird über|Zur Entscheidung kommt] „{x.titel}“][?x.gleich:„{x.titel}“ liegt ebenfalls {x.wo}][?x.neu:{x.wo|cap} [liegt|befindet sich] [derzeit|gerade|inzwischen] „{x.titel}“][?x.bl: – [im Blick|betroffen] [{x.branchen|num:ist:sind}|{x.branchen|num:wäre:wären}] <brw@x>].',
        '[?x.abstimmung:„{x.titel}“ [kommt zur Abstimmung|steht zur Entscheidung an|geht in die Schlussabstimmung]][?x.gleich:Auch „{x.titel}“ ist {x.wo} angekommen][?x.neu:„{x.titel}“ [ist in der Stufe|steckt in der Stufe|befindet sich in der Stufe] {x.stufe}][?x.bl:; [im Blick {x.branchen|num:ist:sind}|betroffen {x.branchen|num:wäre:wären}|aufhorchen {x.branchen|num:dürfte:dürften}] <brw@x>].',
      ],
      brw: [{ if: 'x.branchen.length>1', t: 'die Branchen {x.bl}' }, { if: 'x.branchen.length<2', t: ['die Branche {x.bl}', 'vor allem die Branche {x.bl}'] }],
      offen_a: [
        { if: '!eins', t: ['Ob die Vorlagen am Ende in Kraft treten', 'Wie die Abstimmungen ausgehen', 'Welche Vorlage durchkommt', 'Was davon Gesetz wird'] },
        { if: 'eins', t: ['Ob die Vorlage am Ende in Kraft tritt', 'Wie die Abstimmung ausgeht', 'Ob die Vorlage durchkommt', 'Was davon Gesetz wird'] },
        'Wie die Länderkammer entscheidet', 'Wie die Mehrheiten am Ende aussehen', 'Ob alle Termine halten', 'Was nach den Ausschussberatungen übrig bleibt'],
      offen_b: ['ist offen', 'entscheidet sich erst im Verfahren', 'bleibt abzuwarten', 'steht noch nicht fest', 'ist längst nicht ausgemacht', 'lässt sich noch nicht sagen', 'wird sich zeigen'],
      offen_c: ['Mehrheiten können sich verschieben', 'die Fraktionen beraten noch', 'Änderungen sind noch möglich', 'in den Ausschüssen wird weiter verhandelt', 'auch Kompromissfassungen sind denkbar', 'die Lobbyverbände machen mobil', 'einzelne Abgeordnete zögern noch', 'die Regierung wirbt um Stimmen', 'die Opposition kündigt Widerstand an'],
      offen: [
        '<offen_a>, <offen_b> – <offen_c>.',
        '<offen_a>, <offen_b>; [zudem gilt:|außerdem:|dazu kommt:|und] <offen_c>.',
        '[Für die Woche gilt|Unterm Strich gilt|Wie immer gilt|Vorsicht ist geboten]: <offen_a_klein>, <offen_b>, [denn|und] <offen_c>.',
      ],
      offen_a_klein: [
        { if: '!eins', t: ['ob die Vorlagen am Ende in Kraft treten', 'wie die Abstimmungen ausgehen', 'welche Vorlage durchkommt', 'was davon Gesetz wird'] },
        { if: 'eins', t: ['ob die Vorlage am Ende in Kraft tritt', 'wie die Abstimmung ausgeht', 'ob die Vorlage durchkommt', 'was davon Gesetz wird'] },
        'wie die Länderkammer entscheidet', 'wie die Mehrheiten am Ende aussehen', 'ob alle Termine halten', 'was nach den Ausschussberatungen übrig bleibt'],
    },
    beispiel: mitKontext('polBriefing', (i) => { const d = dice(i, 'br'); return { items: d.some(VORLAGEN, d.int(1, 4)).map((t) => { const st = d.one(['Erste Lesung', 'Ausschuss', 'Abstimmung', 'Länderkammer', 'Verfassungsgericht']); return { titel: t, stufe: st, abstimmung: st === 'Abstimmung', branchen: d.some(SEK, d.int(0, 2)) }; }) }; }),
  },

  // ==================================================================== Enthüllungen
  /**
   * Daten: {firma, gruender?, branche?, vorlage}. Die Art des Vorwurfs (Skandaltyp) wählt der Bestand: Druck auf
   * Abgeordnete, Formulierungshilfe, verschwiegene Treffen, Einladungen und Reisen, bezahlte Studien, Beraterposten.
   * Alles bleibt bei Recherchen und Vorwürfen – kein Urteil, keine Zahlen.
   */
  'polEnthuellung.lobby': {
    llm: 'polEnthuellung', label: 'Enthüllung: Lobby-Skandal', len: [160, 720],
    check: { facts: factsAll, forbid: [MARKET_RE] },
    vars(d, h) { return { typ: h.pick(['druck', 'feder', 'treffen', 'reisen', 'studie', 'berater'], 'lobbytyp'), fn: firmaNomen(d.firma) }; },
    rules: {
      text: ['<auftakt> <vorwurf_{typ}> <beleg> [?gruender:<gruender>][?!gruender:<firmenseite>] <folgen>', '<auftakt> [?gruender:<gruender>][?!gruender:<firmenseite>] <vorwurf_{typ}> <folgen>', '<auftakt> <vorwurf_{typ}> <beleg> <folgen>'],
      quelle: ['Nach Recherchen der Börsenzeitung', 'Wie die Börsenzeitung erfahren hat,', 'Laut Unterlagen der Börsenzeitung', 'Nach Informationen der Börsenzeitung', 'Wie Recherchen der Börsenzeitung zeigen,'],
      auftakt: [
        '<quelle> hat {fn|nom}[?branche: (Branche {branche})] im Ringen um „{vorlage}“ [mehr getan, als im Lobbyregister steht|kräftiger mitgemischt als bekannt|mehr Einfluss genommen als gemeldet|weit mehr unternommen als offiziell angegeben].',
        '[Die Börsenzeitung deckt auf|Recherchen der Börsenzeitung zeigen|Was die Börsenzeitung herausgefunden hat|Neue Unterlagen zeigen]: {fn|nom}[?branche: aus der Branche {branche}] hat beim Gesetz „{vorlage}“ [kräftiger mitgemischt als bekannt|mehr Einfluss genommen als gemeldet|hinter den Kulissen kräftig gezogen|sich nicht an die Spielregeln gehalten].',
        '[Schwere Vorwürfe gegen|Ärger für|Unangenehme Fragen an|Neue Vorwürfe gegen] {fn|akk}[?branche: aus der Branche {branche}]: <quelle_klein> [hat das Unternehmen|hat die Firma] [bei „{vorlage}“|im Verfahren um „{vorlage}“|rund um „{vorlage}“] [weit mehr Einfluss genommen als gemeldet|die Regeln des Lobbyregisters gedehnt|kräftig hinter den Kulissen gearbeitet].',
      ],
      quelle_klein: ['nach Recherchen der Börsenzeitung', 'wie die Börsenzeitung erfahren hat,', 'laut Unterlagen der Börsenzeitung', 'nach Informationen der Börsenzeitung'],
      vorwurf_druck: [
        '[Vertreter der Firma|Lobbyisten des Unternehmens|Abgesandte der Firma|Mitarbeiter der Konzernrepräsentanz] sollen [Abgeordnete|Mitglieder des Fachausschusses|Fraktionsreferenten|Berichterstatter mehrerer Fraktionen] [wiederholt|immer wieder|über Wochen|bis in die Abendstunden] [bedrängt|unter Druck gesetzt|mit Anrufen und Nachrichten überzogen|zu Änderungen gedrängt] haben[, <vw_zus>|].',
        '[Mehrere Abgeordnete berichten|Aus Fraktionskreisen heißt es|Ein Ausschussmitglied schildert|Parlamentarier mehrerer Fraktionen erzählen], Vertreter der Firma hätten [immer wieder|mit großem Nachdruck|bis kurz vor der Sitzung|auch am Wochenende] [Druck gemacht|Termine erzwungen|auf Änderungen gedrängt|mit dem Abbau von Arbeitsplätzen gedroht][, <vw_zus>|].',
      ],
      vorwurf_feder: [
        '[Ganze Passagen|Mehrere Absätze|Zentrale Formulierungen|Einzelne Paragrafen] des Entwurfs [stammen offenbar|kommen nach den Unterlagen|sollen fast wörtlich] aus [einem Papier der Firma|der Rechtsabteilung des Unternehmens|einem Positionspapier des Konzerns|Vorschlägen der Firmenlobby][ – <vw_zus>|].',
        '[Ein Abgleich der Texte zeigt|Ein Vergleich der Fassungen zeigt|Die Dokumente legen nahe], dass [Formulierungshilfen der Firma|Textbausteine aus dem Unternehmen|Änderungswünsche des Konzerns] [nahezu unverändert|Wort für Wort|in großen Teilen] in [den Gesetzentwurf|die Ausschussfassung|die Begründung der Vorlage] [übernommen wurden|gewandert sind|eingeflossen sind][, <vw_zus>|].',
      ],
      vorwurf_treffen: [
        '[Mehrere Treffen|Etliche Gespräche|Vertrauliche Abendessen|Termine in Hinterzimmern] mit [Abgeordneten|Ministerialbeamten|Fraktionsspitzen|Mitgliedern des Fachausschusses] [tauchen im Lobbyregister nicht auf|wurden nie gemeldet|fehlen in den offiziellen Kalendern|blieben bisher verborgen][, <vw_zus>|].',
        '[Kalenderauszüge|Interne Terminlisten|Gesprächsnotizen|Reisekostenbelege] [zeigen|belegen|deuten darauf hin], dass sich [Vertreter der Firma|die Firmenspitze|Lobbyisten des Unternehmens] [regelmäßig|mehrfach|kurz vor wichtigen Sitzungen|abseits des Parlaments] mit [Entscheidern|Berichterstattern|Ministerialbeamten|Abgeordneten] trafen[ – <vw_zus>|].',
      ],
      vorwurf_reisen: [
        '[Abgeordnete|Mitarbeiter von Abgeordneten|Ausschussmitglieder|Fachreferenten] sollen [auf Kosten der Firma|mit Unterstützung des Unternehmens|als Gäste des Konzerns] [zu Werksbesichtigungen gereist|in teure Hotels eingeladen worden|zu Abendveranstaltungen gebeten worden|auf Fachreisen gewesen] sein[, <vw_zus>|].',
        '[Großzügige Einladungen|Bezahlte Reisen|Exklusive Abendempfänge|Kostenlose Tickets für Großveranstaltungen] [für Parlamentarier|für Fraktionsmitarbeiter|für Mitglieder des Ausschusses] [tauchen in den Unterlagen auf|sind belegt|wurden nicht gemeldet][ – <vw_zus>|].',
      ],
      vorwurf_studie: [
        '[Eine viel zitierte Studie|Ein Gutachten, auf das sich Befürworter berufen|Eine angeblich unabhängige Untersuchung|Ein Positionspapier eines Instituts] soll [von der Firma bezahlt worden sein|im Auftrag des Unternehmens entstanden sein|vom Konzern mitfinanziert worden sein][, ohne dass das offengelegt wurde|, was nirgends erwähnt wird|].',
        '[Die Zahlen|Die Argumente|Die Prognosen], mit denen [im Ausschuss|im Plenum|in den Fraktionen] für die Vorlage geworben wurde, [stammen offenbar|kommen nach den Unterlagen] aus [einer Auftragsstudie der Firma|einem vom Unternehmen bezahlten Gutachten|einem Institut, das eng mit dem Konzern verbunden ist][ – <vw_zus>|].',
      ],
      vorwurf_berater: [
        '[Ein früherer Mitarbeiter eines Ministeriums|Eine ehemalige Fraktionsreferentin|Ein früherer Büroleiter eines Abgeordneten|Eine Beraterin aus dem Umfeld des Ausschusses] soll [parallel|gleichzeitig|schon während der Beratungen] [einen gut bezahlten Beratervertrag mit der Firma|einen Posten im Unternehmen|einen Vertrag als Berater] [gehabt|in Aussicht gehabt|unterschrieben] haben[, <vw_zus>|].',
        '[Der Seitenwechsel|Die Doppelrolle|Die enge Verbindung] [eines früheren Ministerialbeamten|einer ehemaligen Mitarbeiterin des Parlaments|eines Fraktionsberaters] [wirft Fragen auf|sorgt für Unruhe|beschäftigt die Fraktionen]: [inzwischen besteht ein Beratervertrag mit der Firma|der Wechsel zur Firma ist längst vollzogen|die Firma zahlt inzwischen ein Honorar][ – <vw_zus>|].',
      ],
      vw_zus: ['so die Unterlagen', 'wie Beteiligte bestätigen', 'das Lobbyregister schweigt dazu', 'gemeldet wurde davon nichts', 'die Firma bestreitet das', 'Belege liegen der Redaktion vor', 'mehrere Quellen bestätigen das unabhängig voneinander'],
      beleg: [
        '[Die Unterlagen|Die Dokumente|Die Belege|Die Recherchen] [stammen nach Angaben der Redaktion aus|beruhen auf|stammen aus] [internen E-Mails|Gesprächen mit Beteiligten|Kalenderauszügen und Notizen|Hinweisen aus mehreren Fraktionen]; [die Redaktion hat sie geprüft|eine Bestätigung von offizieller Seite steht aus|mehrere Quellen bestätigen das Bild|vollständig sind sie nicht].',
        '[Im Parlament|In den Fraktionen|Im Fachausschuss|In der Länderkammer] [sorgt der Fall {fn|gen} für Unruhe|ist der Ärger über {fn|akk} groß|werden erste Fragen an {fn|akk} gestellt|wird über Konsequenzen für {fn|akk} beraten] – [die Opposition will den Fall prüfen lassen|einzelne Abgeordnete fordern Aufklärung|von einem Untersuchungsausschuss ist die Rede|das Lobbyregister soll nachgeschärft werden|die Regierung kündigt eine Prüfung an].',
      ],
      gruender: [
        '[Aus dem Umfeld von|Von] {gruender}, [an der Spitze|in der Führung|Gründungsfigur] {fn|gen}, [kam bislang keine Stellungnahme|war zunächst nichts zu hören|hieß es nur, man prüfe die Vorwürfe|kam der Hinweis auf legitime Interessenvertretung][ – <gr_zus>|].',
        '[Die Firmenspitze um|Die Führung um|Das Team um] {gruender} [ließ eine Anfrage unbeantwortet|wollte sich zunächst nicht äußern|sprach von legitimer Interessenvertretung|wies die Vorwürfe zurück][, <gr_zus>|].',
      ],
      gr_zus: ['eine Stellungnahme soll folgen', 'Fragen der Redaktion blieben offen', 'man halte sich an alle Regeln, hieß es knapp', 'im Unternehmen herrscht Funkstille', 'Anwälte prüfen den Fall'],
      firmenseite: [
        '[Ein Sprecher|Eine Sprecherin|Die Pressestelle|Die Unternehmensführung] {fn|gen} [wies die Vorwürfe zurück|sprach von legitimer Interessenvertretung|wollte sich nicht äußern|kündigte eine interne Prüfung an][ – <gr_zus>|].',
        '[Bei|Von] {fn|dat} [hieß es auf Anfrage|war nur zu hören|kam die knappe Antwort], man [halte sich an alle Regeln|vertrete legitime Interessen|prüfe die Vorwürfe|äußere sich nicht zu Einzelheiten][, <gr_zus>|].',
      ],
      folgen: [
        '[Die Folgen sind schon spürbar|Der Schaden ist da|Die Folgen zeigen sich bereits|Die Wirkung ließ nicht lange auf sich warten]: [Das Ansehen {fn|gen} hat gelitten|Die Glaubwürdigkeit {fn|gen} ist beschädigt|Der Ruf {fn|gen} ist angekratzt], [und in der Bevölkerung wächst der Unmut|in der Öffentlichkeit rumort es|Verbraucherschützer sind empört|Kunden fragen nach].',
        '[Für {fn|akk}|Für das Unternehmen|Für die Firma] [ist das ein Imageschaden|kommt das zur Unzeit|wird das unangenehm|ist das mehr als ein Ärgernis] – [in der Bevölkerung wächst der Unmut über Lobbyarbeit|die Stimmung im Land ist gereizt|das Vertrauen ist erst einmal weg|viele fühlen sich bestätigt][, und um „{vorlage}“ wird es nun noch lauter|, und die Debatte über „{vorlage}“ bekommt eine neue Note|].',
        '[Unabhängig vom Ausgang|Wie auch immer die Prüfung ausgeht|Was immer davon am Ende bleibt]: [Das Ansehen {fn|gen} hat Kratzer bekommen|Der Ruf {fn|gen} ist beschädigt|{fn|nom|cap} steht im Licht der Öffentlichkeit], [und die Stimmung gegen Lobbyarbeit wächst|und die Bevölkerung reagiert verärgert|und das Thema Lobbyregister ist zurück].',
      ],
    },
    beispiel: (i) => { const d = dice(i, 'lob'); const p = person({ pick: (l) => d.one(l), chance: (x) => d.r() < x }, 'gr'); return { firma: d.one(FIRMEN_BSP), gruender: d.r() < 0.5 ? p.name : null, branche: d.r() < 0.7 ? d.one(SEK) : null, vorlage: d.one(VORLAGEN) }; },
  },
  /** Daten: {name, partei, betrag (Text „… €“), branche, richtung, amt?} */
  'polEnthuellung.spende': {
    llm: 'polEnthuellung', label: 'Enthüllung: auffällige Spende', len: [120, 560],
    check: { facts: factsAll, forbid: [MARKET_RE] },
    vars(d) { return { pn: parteiNomen(d.partei), nn: nachname(d.name) }; },
    rules: {
      text: ['<auftakt> <amt_oder_nicht> <schluss>', '<auftakt> <amt_oder_nicht> <reaktion> <schluss>', '<auftakt> <reaktion> <amt_oder_nicht> <schluss>'],
      auftakt: [
        '[Die Börsenzeitung hat das Lobbyregister ausgewertet|Ein Blick ins Lobbyregister lohnt sich|Die Börsenzeitung hat die Spendenliste durchgesehen|Das Lobbyregister verrät Interessantes]: {name} [spendete|überwies|gab] {betrag} an {pn|akk} – mit erklärtem Interesse an der Branche {branche} ({richtung}).',
        '[Ein Blick ins Lobbyregister|Eine Auswertung des Lobbyregisters|Die jüngste Spendenliste|Das öffentliche Spendenregister] [zeigt|bringt ans Licht|offenbart]: {name} hat {betrag} an {pn|akk} [gespendet|überwiesen]; das erklärte Interesse gilt der Branche {branche} ({richtung}).',
        '{betrag} [für|an] {pn|akk}: [So viel|Diese Summe|Diesen Betrag] [hat|überwies] {name} [laut Lobbyregister|nach den Einträgen im Lobbyregister|ausweislich des Registers] [gespendet|überwiesen|beigesteuert] – [erklärtes Interesse|Ziel laut Eintrag|als Anliegen angegeben]: die Branche {branche} ({richtung}).',
        '{name} [hat|hat jüngst] {betrag} an {pn|akk} [gespendet|überwiesen] – [so steht es im Lobbyregister|das weist das Spendenregister aus|nachzulesen im Lobbyregister]; als Interesse ist die Branche {branche} angegeben ({richtung}).',
        'Wer im Lobbyregister blättert, stößt auf einen Eintrag von {name}: {betrag} an {pn|akk}, erklärtes Interesse an der Branche {branche} ({richtung}).',
        '[Eine Großspende|Eine auffällige Spende|Viel Geld] für {pn|akk}: {name} [überwies|gab] {betrag} – [mit erklärtem Interesse|mit Blick] auf die Branche {branche} ({richtung}).',
        'Im Spendenregister [taucht ein neuer Eintrag auf|taucht ein auffälliger Eintrag auf|steht ein neuer Eintrag|steht ein auffälliger Eintrag]: {name} [unterstützt|bedenkt] {pn|akk} mit {betrag}; das Interesse gilt der Branche {branche} ({richtung}).',
        '[Recherchen der Börsenzeitung|Unterlagen aus dem Lobbyregister|Neue Registereinträge] zeigen: {pn|nom|cap} [erhielt|bekam] von {name} {betrag} – erklärtes Interesse: die Branche {branche} ({richtung}).',
        '[Nachzulesen|Öffentlich einsehbar] ist es im Lobbyregister: {betrag} von {name} an {pn|akk}, [verbunden mit|mit] dem erklärten Interesse an der Branche {branche} ({richtung}).',
      ],
      amt_oder_nicht: [
        { if: 'amt', t: [
          '[Pikant|Brisant|Heikel|Bemerkenswert]: {name} leitet selbst das {amt}, das für [diese Branche|die Branche {branche}|genau diesen Bereich] zuständig ist[ – <amt_zus>|].',
          '[Brisant|Heikel|Delikat|Pikant] ist das, weil {nn} das {amt} führt – [zuständig für genau diese Branche|also das Haus, das über die Branche {branche} wacht|ausgerechnet das Ressort für diesen Bereich][; <amt_zus>|].',
        ] },
        { if: '!amt', t: [
          '[Spenden dieser Größe|Beträge in dieser Höhe|Zuwendungen dieser Art|Solche Summen] sind [zulässig|erlaubt|rechtlich in Ordnung], [aber selten|aber auffällig|kommen aber nicht alle Tage vor|fallen aber auf][ – zumal {nn} [die Branche {branche} ausdrücklich nennt|aus der Branche {branche} kommt|Interessen der Branche {branche} vertritt]|].',
          'Gegen Regeln verstößt {nn} damit nicht – [die Spende ist gemeldet|alles ist eingetragen], [doch die Höhe fällt auf|aber solche Beträge sind selten][, zumal das Interesse an der Branche {branche} offen genannt wird|].',
          'Erlaubt ist das[, solange es gemeldet wird|], [doch|aber] [ein schiefes Bild|ein Beigeschmack] bleibt[ – {nn} nennt die Branche {branche} ausdrücklich als Anliegen|].',
          '[Verboten|Unzulässig|Rechtswidrig] ist das nicht – [aber ungewöhnlich hoch|doch selten in dieser Höhe|aber ein deutliches Signal|aber für {pn|akk} eine der größten Einzelspenden][, und das Interesse an der Branche {branche} ist dokumentiert|; {nn} macht aus dem Interesse an der Branche {branche} keinen Hehl|].',
        ] },
      ],
      amt_zus: ['Fragen nach einem Interessenkonflikt liegen auf der Hand', 'die Opposition verlangt Aufklärung', 'das Ministerium verweist auf die Regeln', 'Transparenzinitiativen sind alarmiert'],
      reaktion: [
        '[Bei {pn|dat}|In der Zentrale {pn|gen}|In der Fraktion {pn|gen}|Im Vorstand {pn|gen}] [verweist man darauf|heißt es|betont man], [alles sei ordnungsgemäß gemeldet|Spenden hätten keinen Einfluss auf Entscheidungen|man nehme Spenden nur offen an|die Regeln seien eingehalten][; {nn} selbst äußerte sich nicht|; {nn} war für eine Stellungnahme nicht zu erreichen|].',
        '[Transparenzinitiativen|Die Opposition|Abgeordnete anderer Fraktionen|Verbände für saubere Politik] [sehen das kritisch|wollen genauer hinschauen|fordern strengere Regeln|sprechen von einem schiefen Bild] – [gerade wenn es um die Branche {branche} geht|weil {pn|nom} in dieser Frage mitentscheidet|auch wenn alles gemeldet ist].',
      ],
      schluss: [
        '[Weitere Folgen|Rechtliche Folgen|Konsequenzen|Sanktionen] hat die Spende [an {pn|akk}|von {nn}|für {pn|akk}] [nicht|keine|vorerst nicht]; [Fragen bleiben trotzdem|die Debatte dürfte trotzdem weitergehen|das Register erfüllt hier seinen Zweck|öffentlich ist sie nun allemal|ein Beigeschmack bleibt].',
        '[Die Spende ist zulässig und öffentlich eingetragen|Eingetragen und erlaubt ist die Zahlung|Formal ist alles in Ordnung|Rechtlich gibt es nichts zu beanstanden] – [weitere Folgen hat sie nicht|Konsequenzen drohen nicht|mehr als ein schiefes Bild bleibt nicht|ein Nachspiel ist nicht zu erwarten], [weder für {pn|akk} noch für {nn}|auch nicht für {pn|akk}|für {nn} ebenso wenig wie für {pn|akk}|so {pn|nom} auf Nachfrage].',
        '[Für {pn|akk}|Für {nn}|Für beide Seiten] [bleibt die Sache ohne Folgen|hat die Zahlung kein Nachspiel|endet die Geschichte hier] – [die Spende ist zulässig und gemeldet|alles ist ordnungsgemäß eingetragen|das Register weist sie offen aus], [doch die Frage nach dem Einfluss der Branche {branche} bleibt|nur die Optik ist schief|aber Kritiker bleiben skeptisch|und doch wird darüber geredet].',
      ],
    },
    beispiel: (i) => { const d = dice(i, 'sp'); const p = person({ pick: (l) => d.one(l), chance: (x) => d.r() < x }, 'sp'); return { name: p.name, partei: d.one(NPC_PARTIES).short, betrag: `${d.int(25, 90) * 10_000} €`.replace(/\B(?=(\d{3})+(?!\d))/g, '.'), branche: d.one(SEK), richtung: d.one(['Förderung', 'Entlastung']), amt: d.r() < 0.3 ? ministeriumBsp(d) : null }; },
  },
};

// ---------------------------------------------------------------- Beispieldaten
/** erfundene Spielerparteien (Name, Kürzel) */
export const SPIELER_PARTEIEN = [['Küstenbund', 'KB'], ['Partei für Vernunft und Fortschritt', 'PVF'], ['Neue Mitte Wiborien', 'NMW'], ['Bündnis Nordstern', 'BNS'], ['Freie Bürgerliste', 'FBL'],
  ['Zukunftsforum', 'ZF'], ['Aufbruch Wiborien', 'AW'], ['Liste Gemeinsinn', 'LG'], ['Partei der Arbeit', 'PdA'], ['Heimatbund Ost', 'HBO'], ['Grünes Netzwerk', 'GN'], ['Union der Gründer', 'UdG']];
export const FIRMEN_BSP = ['Nordlicht Werke AG', 'Fjordtal Energie AG', 'Brückhagen Logistik GmbH', 'Seewind Pharma SE', 'Kesselbach Chemie AG', 'Möwenhafen Reederei', 'Talheim Bau GmbH', 'Silberau Medien AG',
  'Rotenmoor Stahl AG', 'Haselbrück Netze GmbH', 'Grauwerder Agrar AG', 'Sankt Algis Klinikgruppe'];
const ACHSE_LABEL = { markt: 'Markt & Wirtschaft', staat: 'Staat & Soziales', oeko: 'Ökologie' };
const ACHSE_WUNSCH = { markt: ['Entlastungen für Unternehmen', 'mehr Schutz für Beschäftigte'], staat: ['höhere Sozialausgaben', 'einen schlanken Staat'], oeko: ['schnelleren Klimaschutz', 'Rücksicht auf Industrie und Pendler'] };
const HALTUNG_BSP = ['Bezahlbare Energie statt teurer Auflagen – das ist unser Versprechen.', 'Wer seine Arbeit verliert, braucht Halt – und der Staat muss in Ausbildung investieren.', 'Solide Finanzen zuerst: Jeder Euro gehört auf den Prüfstand.',
  'Das Wachstum von morgen ist grün – wir setzen auf Zukunftstechnik.', 'Mehr Wettbewerb am Energiemarkt senkt die Preise schneller als jede Subvention.', 'Wir entlasten gezielt die, die jeden Euro umdrehen müssen.',
  'Kaputtsparen ist keine Lösung – wir investieren, wo es zählt.', 'Freie Unternehmen sind der Motor – wir lassen ihn wieder laufen.', 'Wir setzen auf den Mittelstand und die Regionen statt auf Großprojekte.'];
const THEMEN_BSP = [['die Arbeitslosigkeit', 0], ['die Energiepreise', 1], ['den Haushalt', 2], ['die Preise', 3], ['das Wachstum', 4]];

function wkBsp(i) {
  const d = dice(i, 'wk');
  const p = d.one(NPC_PARTIES);
  const sp = person({ pick: (l) => d.one(l), chance: (x) => d.r() < x }, 'wk');
  return { name: sp.name, rolle: `Spitzenkandidat/in der ${p.short}`, short: p.short, ort: d.one(STAEDTE), thema: d.one(THEMEN_BSP)[0], haltung: d.one(HALTUNG_BSP) };
}
export { TITEL };
