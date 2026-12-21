// Gebiet D – Netzwerk, Chronik und Liga der Gründerinnen und Gründer: Protokoll des Wirtschaftsrats (firmnet.minutesTpl),
// Tipps im Mentoring (firmnet.tips), Saisonrückblick „Was aus deiner Firma wurde“ (firmlegacy.reviewTpl), Laudatio
// „Unternehmer des Jahres“ (firmleague.laudTemplate) und Ligakommentar zum Saisonende (firmleague.seasonEnd).
import { branche, sektorName, firmaN } from './branchen.js';
import { dice, firmName, firmaMitBranche, personName, spielerName, mio, SEKTOREN } from './beispiele.js';
import { ADVICE } from './gemeinsam.js';
import { mitKontext } from '../../kontext.js';   // Kontext kx (firmliga): Ligakommentatorin mit eigener Stimme

const q = (x) => (x ? `„${x}“` : '');
const facts = (d) => JSON.stringify(d);
const pctTxt = (x) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;
const MILES = ['Gründung', 'Erstes Produkt', 'Erste Dividende', 'Erster Staatsauftrag', 'Börsengang', 'Starke Marke', 'Krisenfest', 'Drei Produkte am Markt', 'Volle Führungsmannschaft', 'Erster Firmenkauf'];
const KRISEN = ['Produktrückruf', 'Datenleck', 'Streikdrohung', 'Großkunde springt ab', 'Abwerbung', 'Lieferengpass', 'Tarifrunde'];

export const NETZ = {
  // ==================================================================== Wirtschaftsrat: Protokoll der ersten Sitzung
  /** Daten: {saison, vorsaison, mitglieder: [{name, firma, platz, branche}]} – alle Mitglieder werden genannt */
  wirtschaftsrat: {
    label: 'Wirtschaftsrat: Sitzungsprotokoll', len: [120, 1200],
    check: { facts, forbid: ADVICE },
    vars(d, h) {
      const m = (d.mitglieder ?? []).map((x) => `${x.name} (${x.firma}, Platz ${x.platz} der Unternehmer-Rangliste)`);
      const kurz = (d.mitglieder ?? []).map((x) => `${x.name} (${x.firma})`);
      const br = [...new Set((d.mitglieder ?? []).map((x) => sektorName(x.branche)).filter(Boolean))];
      const ms = d.mitglieder ?? [];
      return { liste: m, kurzListe: kurz, n: m.length, eins: m.length === 1, branchen: br, mehrBr: br.length > 1, namen: ms.map((x) => x.name), ersteF: firmaN(ms[0]?.firma ?? ''), letzteF: firmaN(ms[ms.length - 1]?.firma ?? ''), erster: ms[0]?.name ?? '', letzter: ms[ms.length - 1]?.name ?? '', ersteFirma: ms[0]?.firma ?? '', letzteFirma: ms[ms.length - 1]?.firma ?? '',
        ort: h.pick(['im Sitzungssaal des Wirtschaftsministeriums', 'im alten Börsensaal von Wiborg', 'im Haus der Wirtschaft', 'im Konferenzraum der Handelskammer', 'im Ratssaal an der Hafenstraße'], 'ort'),
        thema: h.pick(['Lieferketten und Energiepreise', 'die Lage der Gründerfirmen und den Fachkräftemangel', 'die Arbeit des Parlaments und die Lieferketten', 'Exportregeln und die Finanzierung junger Firmen', 'Genehmigungen und die Lage der Gründerfirmen', 'die Zinsen und die Lieferketten'], 'thema') };
    },
    rules: {
      text: ['<eroeffnung> <mitglieder> <beratung> <recht> <grenzen>', '<eroeffnung> <mitglieder> <recht> <beratung> <grenzen>', '<eroeffnung_kurz> <mitglieder> <beratung> <recht_grenzen>'],
      eroeffnung: [
        '[Konstituierende Sitzung|Erste Sitzung|Auftaktsitzung] des Wirtschaftsrats von Wiborien zu Beginn der Saison {saison}[, {ort}|][ – die Aussprache eröffnet {erster}| – als Erste am Tisch: {erster}| – zuletzt traf {letzter} ein|].',
        '[Protokoll der|Niederschrift der|Aus dem Protokoll der] konstituierenden Sitzung des Wirtschaftsrats von Wiborien, Saison {saison}[ – zusammengetreten {ort}| – {ort}|][, Sitzungsleitung {erster}|, Protokoll gegengezeichnet von {letzter}|].',
        'Der Wirtschaftsrat von Wiborien ist zu Beginn der Saison {saison} [zusammengetreten|erstmals zusammengekommen|zu seiner ersten Sitzung erschienen][, {ort}|][ – auf Einladung von {erster}| – {erster} hatte eingeladen|].',
        'Neue Saison, neuer Rat: [Zu Beginn der Saison {saison}|Mit dem Start der Saison {saison}] trifft sich der Wirtschaftsrat von Wiborien {ort}[ – {erster} eröffnet| – zuletzt kommt {letzter}|, eingeladen hat {erster}].',
        '[Am Tisch|Versammelt] {ort}: Der Wirtschaftsrat von Wiborien [beginnt|eröffnet] die Saison {saison}[ – {erster} spricht zuerst| – {letzter} führt Protokoll|, Gastgeber ist {erster}].',
        '[Sitzungsbeginn|Punkt eins der Tagesordnung]: Der Wirtschaftsrat von Wiborien [konstituiert sich für die Saison {saison}|nimmt für die Saison {saison} seine Arbeit auf] {ort}[, die Leitung hat {erster}|; {letzter} ist zugeschaltet|, {erster} begrüßt die Runde].',
        '[Zum ersten Mal in der Saison {saison}|Erstmals in der Saison {saison}] [tagt|versammelt sich] der Wirtschaftsrat von Wiborien {ort}[, auf Einladung von {erster}| – {erster} eröffnet die Runde| – {letzter} bringt die Tagesordnung mit].',
        '{ort|cap} [kommt|tritt] der Wirtschaftsrat von Wiborien zur ersten Sitzung der Saison {saison} [zusammen|an][ – den Anfang macht {erster}| – {letzter} schließt die Runde| – {erster} hat eingeladen].',
        'Mit der Saison {saison} beginnt die Amtszeit des neuen Wirtschaftsrats von Wiborien[; die erste Sitzung findet {ort} statt|, die erste Sitzung leitet {erster}| – die Sitzordnung folgt der Rangliste].',
      ],
      eroeffnung_kurz: ['[Saison {saison}|Zu Beginn der Saison {saison}|Neue Saison, neuer Rat]: [Der Wirtschaftsrat von Wiborien hat sich {ort} konstituiert|Der neue Wirtschaftsrat von Wiborien tagt {ort} zum ersten Mal|{ort|cap} tritt der Wirtschaftsrat von Wiborien zusammen][ – den Vorsitz der ersten Runde übernimmt {erster}|, eröffnet von {erster}|].'],
      mitglieder: [
        { if: 'eins', t: ['Berufen ist {liste|liste}[ – nach dem Ergebnis der Saison {vorsaison}|].', '[In den Rat berufen wurde|Dem Rat gehört an:] {liste|liste}.'] },
        { if: '!eins', t: [
          'Berufen sind {liste|liste}[ – die Besten der Unternehmer-Rangliste aus Saison {vorsaison}|].',
          '[Dem Rat gehören an:|Am Tisch sitzen|Berufen wurden aus der Rangliste der Saison {vorsaison}] {liste|liste}.',
          '[Aus der Unternehmer-Rangliste der Saison {vorsaison}|Nach dem Ergebnis der Saison {vorsaison}] [wurden berufen|kommen in den Rat]: {liste|liste}.',
        ] },
      ],
      beratung: [
        'Über {thema} [spricht|berät] der Rat [zuerst|als Erstes][, {erster} eröffnet die Aussprache|, {letzter} schildert die Lage bei {letzteF|dat}|, {erster} berichtet aus der eigenen Firma].',
        '{thema|cap} – [das sind die ersten Themen|darum geht es zuerst|so lautet die Tagesordnung][, und {letzter} schildert die Lage bei {letzteF|dat}|, und {erster} hat Zahlen {ersteF|gen} dabei|, und alle Mitglieder kommen zu Wort].',
        'Der Rat berät über {thema}[ und – auf Wunsch von {erster} – über die Arbeit des Parlaments|; {erster} bringt Beispiele aus der eigenen Firma mit|; {letzter} schildert die Lage bei {letzteF|dat}].',
        '[Auf der Tagesordnung stehen|Beraten wird über|Erste Themen sind] {thema}[; {erster} eröffnet die Aussprache| – das Protokoll führt die Geschäftsstelle|].',
        '[Die Mitglieder sprechen über|Im Mittelpunkt der Aussprache stehen|Diskutiert werden] {thema}[?mehrBr:, aus Sicht der Branchen {branchen|liste}].',
      ],
      wer_recht: ['Wie {erster} zu Beginn festhielt', 'Auf Nachfrage von {letzter} bestätigte die Geschäftsstelle', 'Zur Erinnerung für alle, auch für {erster}', 'Wie die Geschäftsstelle auf Frage von {letzter} erläuterte', 'Festgehalten auf Wunsch von {erster}'],
      recht: [
        '<wer_recht>: [jedes Mitglied kann in dieser Saison einmal eine Vorlage direkt ins Parlament einbringen|einmal in dieser Saison darf jedes Mitglied eine Vorlage direkt ins Parlament einbringen|jedes Mitglied hat in dieser Saison ein Vorlagerecht für das Parlament][; über sie stimmen Parlament und Länderkammer wie über jede andere ab| – Parlament und Länderkammer entscheiden darüber wie über jede andere Vorlage|, abgestimmt wird wie bei jeder anderen Vorlage].',
        '[Auch für {letzter} gilt|[?!eins:Für {namen|liste} gilt gleichermaßen][?eins:Für {erster} gilt]|Wie für alle gilt auch für {erster}]: [eine Vorlage pro Saison direkt ins Parlament|einmal in der Saison eine Vorlage direkt ins Parlament][, über die Parlament und Länderkammer wie über jede andere abstimmen| – abgestimmt wird wie üblich in Parlament und Länderkammer].',
      ],
      grenzen: [
        '[{letzter} erinnerte daran|Die Geschäftsstelle erinnerte {erster} ausdrücklich daran|{erster} ließ festhalten|Unstrittig blieb, auch für {letzter}], dass Vorlagen zugunsten der eigenen Branche ausgeschlossen sind[ und der Rat kein eigenes Budget hat|; ein eigenes Budget hat der Rat nicht| – auch ohne eigenes Budget will der Rat Wirkung zeigen].',
        '[Ein eigenes Budget hat der Rat nicht|Über eigenes Geld verfügt der Rat nicht|Geld verteilt der Rat nicht][, wie {erster} betonte|, was {letzter} bedauerte| – darauf wies die Geschäftsstelle auf Nachfrage von {letzter} hin]; [Vorlagen zugunsten der eigenen Branche sind ausgeschlossen|wer eine Vorlage einbringt, darf damit nicht die eigene Branche begünstigen|die eigene Branche ist für Vorlagen tabu].',
      ],
      recht_grenzen: ['<wer_recht>: [jedes Mitglied kann in dieser Saison einmal eine Vorlage direkt ins Parlament einbringen|einmal in der Saison darf jedes Mitglied eine Vorlage direkt ins Parlament einbringen] – [nicht zugunsten der eigenen Branche|ausgenommen Vorlagen zugunsten der eigenen Branche]; [ein eigenes Budget hat der Rat nicht|über eigenes Geld verfügt der Rat nicht|Geld verteilt der Rat nicht].'],
    },
    beispiel(i) {
      const d = dice(i, 'rat');
      const n = d.int(1, 5);
      const s = d.int(2, 9);
      return { saison: s, vorsaison: s - 1, mitglieder: Array.from({ length: n }, (_, k) => ({ name: spielerName(d), ...firmaMitBranche(d), platz: k + 1 })) };
    },
  },

  // ==================================================================== Mentoring: Tipp aus dem Vergleich mit dem Mentor
  /**
   * Daten: {art: bonitaet|marge|invest|ipo|ipobereit, mentor (Name der Mentorfirma), ratingM, ratingE, debt, margeM, margeE,
   * preis, fokus, investM, investE, fehlt}
   */
  'firmmentor.tipp': {
    llm: 'firmmentor', label: 'Mentoring: Tipp', len: [30, 320],
    check: { facts, forbid: ADVICE },
    vars(d) { return { a: ['bonitaet', 'marge', 'invest', 'ipo', 'ipobereit'].includes(d.art) ? d.art : 'sonst', fehlt: String(d.fehlt ?? '').replace(/[.]$/, '') }; },
    rules: {
      text: ['<t_{a}>'],
      t_bonitaet: [
        'Bonität: {mentor} steht bei {ratingM}, ihr bei {ratingE}. [Weniger Verschuldung („{debt}“ wie bei {mentor})|Die Verschuldung „{debt}“ nach dem Vorbild von {mentor}|Ein Kurs wie bei {mentor} mit der Verschuldung „{debt}“] [verbessert die Note|würde die Note heben|bringt euch näher an {ratingM}].',
        '[Bei der Bonität|In Sachen Kreditwürdigkeit|Bei den Banken] [liegt {mentor} mit {ratingM} vorn|hat {mentor} mit {ratingM} die Nase vorn|steht {mentor} mit {ratingM} besser da] – ihr [steht bei|kommt auf|liegt bei] {ratingE}. [Der Mentor fährt die Verschuldung „{debt}“|Beim Mentor heißt die Verschuldung „{debt}“|{mentor} hält die Verschuldung bei „{debt}“][; das wäre auch für euch einen Versuch wert|; weniger Schulden heben die Note| – ein Hebel, den ihr selbst in der Hand habt].',
      ],
      t_marge: [
        'Marge: {mentor} verdiente zuletzt {margeM} vom Umsatz, ihr {margeE}. [Der Mentor setzt bei der Preisstrategie auf „{preis}“ und beim Schwerpunkt auf „{fokus}“|Das Rezept von {mentor}: Preisstrategie „{preis}“, Schwerpunkt „{fokus}“|Bei {mentor} heißt es „{preis}“ beim Preis und „{fokus}“ beim Schwerpunkt].',
        '[Bei der Marge|Beim Verdienst je Umsatz|Vom Umsatz bleibt] [liegt {mentor} mit {margeM} vor euch|hat {mentor} mit {margeM} Vorsprung|bei {mentor} mehr hängen: {margeM}] (ihr: {margeE}). [Ein Blick auf die Hebel lohnt|Das Rezept des Mentors|So macht es {mentor}]: Preisstrategie „{preis}“, Schwerpunkt „{fokus}“[ – vielleicht passt das auch zu euch|].',
      ],
      t_invest: [
        '[Investitionen|Beim Investieren|Investitionskurs]: [Der Mentor fährt|{mentor} fährt|{mentor} setzt auf] „{investM}“, ihr „{investE}“ – [wer an die Börse will, braucht Gewinn im letzten Quartal und genug Umsatz|für den Börsengang zählen Gewinn im letzten Quartal und genug Umsatz|vor dem Börsengang muss im letzten Quartal Gewinn stehen, dazu genug Umsatz].',
        '[Bei den Investitionen|Beim Investitionskurs|In der Frage, wie viel investiert wird,] [unterscheidet ihr euch|geht ihr einen anderen Weg|weicht ihr ab]: {mentor} [setzt auf|bleibt bei|wählt] „{investM}“, ihr auf „{investE}“. [Für den Börsengang zählen Gewinn im letzten Quartal und genug Umsatz|Wer an die Börse will, braucht im letzten Quartal Gewinn und ausreichend Umsatz|Bis zum Börsengang heißt das: Gewinn im letzten Quartal, dazu genug Umsatz][ – {mentor} weiß, wovon die Rede ist|].',
      ],
      t_ipo: [
        '[Bis zum Börsengang fehlt noch|Für den Börsengang fehlt noch|Vor dem Gang an die Börse fehlt noch]: {fehlt}[ – {mentor} hilft gern beim nächsten Schritt| – {mentor} kennt den Weg| – ein Punkt, den {mentor} schon hinter sich hat|].',
        '[Auf dem Weg zur Börse|Vor dem Börsengang|Bis zur Notierung] [steht noch ein Punkt aus|fehlt noch etwas|ist noch eine Hürde zu nehmen]: {fehlt}[ – {mentor} hilft gern beim nächsten Schritt| – {mentor} hat dazu schon Tipps parat| – gemeinsam mit {mentor} schaffbar].',
      ],
      t_ipobereit: [
        '[Alle Voraussetzungen für den Börsengang sind erfüllt|Ihr erfüllt alle Bedingungen für den Börsengang|Der Weg an die Börse ist frei] – [{mentor} rät|der Mentor ({mentor}) rät|aus Sicht von {mentor} gilt es jetzt], [das Zeitfenster bei guter Stimmung zu nutzen|auf einen ruhigen Markt zu achten|den Termin nicht zu lange hinauszuschieben|die Stimmung am Markt im Blick zu behalten].',
        '[Grünes Licht|Alles bereit|Startklar]: [die Voraussetzungen für den Börsengang sind erfüllt|ihr erfüllt alle Bedingungen für den Börsengang|nichts steht dem Börsengang mehr im Weg] – {mentor} [rät|empfiehlt aus eigener Erfahrung|gibt mit auf den Weg], [das Zeitfenster bei guter Stimmung zu nutzen|auf einen ruhigen Markt zu achten|den Moment gut zu wählen].',
      ],
      t_sonst: ['{mentor} [teilt gern Erfahrungen|steht für Fragen bereit] – [fragt einfach nach|ein Gespräch lohnt sich].'],
    },
    beispiel(i) {
      const d = dice(i, 'mentor');
      const R = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B'];
      const pc = (x) => `${x.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;
      return { art: d.one(['bonitaet', 'marge', 'invest', 'ipo', 'ipobereit']), mentor: firmName(d), ratingM: d.one(R.slice(0, 3)), ratingE: d.one(R.slice(3)), debt: d.one(['gering', 'mittel']), margeM: pc(d.int(80, 200) / 10), margeE: pc(d.int(10, 79) / 10),
        preis: d.one(['Premium', 'Markt', 'Kampfpreis']), fokus: d.one(['Qualität', 'Wachstum', 'Effizienz']), investM: d.one(['offensiv', 'ausgewogen']), investE: d.one(['vorsichtig', 'zurückhaltend']), fehlt: d.one(['Gewinn im letzten Quartal', 'genug Umsatz', 'zwei Quartalsberichte', 'eine Prüfung der Bücher']) };
    },
  },

  // ==================================================================== Saisonrückblick „Was aus deiner Firma wurde“
  /**
   * Daten: {firma, branche, saison, gruender, listed, von?, bis?, veraenderung? (Text), trend: hoch|runter|gleich, rang?, of?,
   * best?: {label, betrag}, worst?: {label, betrag}, miles: [Bezeichnungen], krisen: [Titel], ende? (Text), kaeufer?, verkaeufer?, tradition}
   */
  firmrueckblick: {
    label: 'Saisonrückblick der Firma', len: [80, 900],
    check: { facts, forbid: ADVICE },
    vars(d, h) {
      const b = branche(d.branche);
      const fn = d.firma ? (/\b(AG|SE)$/.test(d.firma) ? { nom: `die ${d.firma}`, gen: `der ${d.firma}`, dat: `der ${d.firma}` } : { nom: d.firma, gen: d.firma, dat: d.firma }) : { nom: 'die Firma', gen: 'der Firma', dat: 'der Firma' };
      return { fn, wert: d.listed ? 'Börsenwert' : 'Eigenkapital', derWert: d.listed ? 'der Börsenwert' : 'das Eigenkapital', gr: d.gruender ?? '', hatGr: !!d.gruender, ihren: d.listed ? 'ihren Börsenwert' : 'ihr Eigenkapital', hatVonBis: !!(d.von && d.bis && d.veraenderung), nurBis: !!(d.bis && !(d.von && d.veraenderung)), keinWert: !d.bis,
        hoch: d.trend === 'hoch', runter: d.trend === 'runter', gleich: d.trend === 'gleich', hatRang: !!d.rang, hatBest: !!d.best, hatWorst: !!(d.best && d.worst && d.best.label !== d.worst.label),
        // Bezeichnungen aus dem Spiel stehen in Anführungszeichen („Erstes Produkt“, „Etabliert“): sie sind Namen, keine Satzglieder
        miles3: (d.miles ?? []).slice(0, 3).map(q), milesEins: (d.miles ?? []).length === 1, hatMiles: (d.miles ?? []).length > 0, krisen2: (d.krisen ?? []).slice(0, 2).map(q), krisenEins: (d.krisen ?? []).length === 1, hatKrisen: (d.krisen ?? []).length > 0,
        verAbs: String(d.veraenderung ?? '').replace(/^[+−-]/, ''), tradQ: q(d.tradition ?? ''), hatEnde: !!d.ende, hatSale: !d.ende && !!d.kaeufer, weiter: !d.ende && !d.kaeufer,
        ort: h.pick(b.ort, 'ort'), kunden: h.pick(b.kunden, 'kunden'), sektor: sektorName(d.branche) };
    },
    rules: {
      text: ['<wert> [?hatRang:<rang>] [?hatBest:<quartale>] [?hatMiles:<miles>] [?hatKrisen:<krisen>] <schluss>', '<wert> [?hatMiles:<miles>] [?hatBest:<quartale>] [?hatRang:<rang>] [?hatKrisen:<krisen>] <schluss>'],
      wert: [
        { if: 'hatVonBis & gleich', t: ['In Saison {saison} hielt {fn.nom} {ihren} bei {bis}[ – Stabilität in bewegten Zeiten| – ein Jahr der Ruhe|].', '[Kaum Bewegung|Stabil] in Saison {saison}: {fn.nom} [hielt|bewahrte] {ihren} bei {bis}[ ({veraenderung})|].', 'Ruhiges Fahrwasser für {fn.nom}: {derWert} [lag am Ende der Saison {saison}|stand zum Schluss von Saison {saison}] bei {bis}[ ({veraenderung})|].', 'Wer auf Saison {saison} {fn.gen} zurückblickt, sieht vor allem Beständigkeit: {derWert} [blieb|hielt sich] bei {bis}.', 'Seitwärts ging es für {fn.nom} in Saison {saison}[ – {derWert} endete bei {bis}|; {derWert} schloss bei {bis}].'] },
        { if: 'hatVonBis & hoch', t: ['In Saison {saison} steigerte {fn.nom} {ihren} von {von} auf {bis} ({veraenderung})[ – ein gutes Jahr für die Teams {ort}|].', '[Von {von} auf {bis}|Ein Plus von {veraenderung}]: [So wuchs|So entwickelte sich] {derWert} {fn.gen} in Saison {saison}[ – getragen von der Arbeit {ort}|].', 'Saison {saison} war ein Jahr des Wachstums: {fn.nom} [steigerte|hob] {ihren} [um {verAbs} auf {bis}|von {von} auf {bis} ({veraenderung})].', 'Aufwärts für {fn.nom}: {derWert} [kletterte|wuchs] in Saison {saison} von {von} auf {bis}[ ({veraenderung})|].', 'Wer {fn.nom} zu Beginn von Saison {saison} kannte, sieht heute eine größere Firma: {derWert} [stieg|legte zu] von {von} auf {bis}.', 'Rückblickend ein starkes Jahr: [Um {veraenderung}|Von {von} auf {bis}] [wuchs|stieg] {derWert} {fn.gen} in Saison {saison}.', 'Gute Zahlen zum Abschluss von Saison {saison}: {derWert} {fn.gen} [liegt jetzt bei|erreichte] {bis}, nach {von} zu Beginn.'] },
        { if: 'hatVonBis & runter', t: ['In Saison {saison} verlor {fn.nom} [beim {wert}|an {wert}] – von {von} auf {bis} ({veraenderung})[; ein Jahr zum Lernen|].', '[Ein schwieriges Jahr|Gegenwind in Saison {saison}]: {derWert|cap} {fn.gen} [sank|ging zurück] von {von} auf {bis} ({veraenderung}).', 'Saison {saison} hat {fn.dat} [zugesetzt|einiges abverlangt]: {derWert} [fiel|sank] von {von} auf {bis}, also {veraenderung}.', 'Abwärts ging es für {fn.nom} in Saison {saison}: {derWert} [rutschte|sank] von {von} auf {bis}[ ({veraenderung})|].', 'Kein leichtes Jahr für {fn.nom}: [Am Ende von Saison {saison}|Zum Schluss der Saison {saison}] stand {derWert} bei {bis}, nach {von} zu Beginn.', 'Rückblickend war Saison {saison} eine Prüfung: {derWert} {fn.gen} [gab nach|schrumpfte] – {veraenderung} auf {bis}.', 'Wer {fn.nom} durch Saison {saison} begleitet hat, kennt die Zahl: {veraenderung}, von {von} auf {bis}.'] },
        { if: 'nurBis', t: ['{fn.nom|cap} beendet Saison {saison} mit einem {wert} von {bis}[ – Zeit für eine Bilanz|].', '[Zum Ende der Saison {saison}|Am Schluss von Saison {saison}] steht {fn.nom} bei einem {wert} von {bis}.', 'Bilanz nach Saison {saison}: {derWert} {fn.gen} [liegt|steht] bei {bis}.', 'Für {fn.nom} [endet|schließt] Saison {saison} mit einem {wert} von {bis}[ – Zeit für einen Blick zurück|].'] },
        { if: 'keinWert', t: ['Saison {saison} {fn.gen} ist abgeschlossen[ – ein Blick zurück|].', '[Ein Jahr|Eine Saison] im Leben {fn.gen} geht zu Ende: Saison {saison} ist abgeschlossen.', 'Rückblick auf Saison {saison}: Was hat {fn.nom} erlebt?', 'Für {fn.nom} geht Saison {saison} zu Ende[ – Zeit für einen Blick zurück|].'] },
      ],
      rang: ['Am Ende [reichte es für|bedeutete das] Platz {rang} von {of} [in der Unternehmer-Rangliste|unter den Gründerfirmen][ – {gr} kann darauf aufbauen|].', 'Unter {of} Gründerfirmen [landete|stand] {fn.nom} [am Ende|zuletzt] auf Platz {rang}[ – ein Ergebnis für die Chronik|].', '[In der Unternehmer-Rangliste|In der Rangliste der Gründerfirmen] [stand|landete] {fn.nom} auf Platz {rang} von {of}[ – {gr} kann darauf aufbauen| – ein Ergebnis für die Chronik| – nicht schlecht für die Branche {sektor}|].', '[In der Unternehmer-Rangliste|Unter allen Gründerfirmen|Im Vergleich der Gründerfirmen] [reichte es für|bedeutete das|stand am Ende] Platz {rang} von {of}[ für {fn.nom}| – {gr} wird das Ergebnis genau lesen|].', 'Platz {rang} von {of} in der Unternehmer-Rangliste[ – {gr} kann darauf aufbauen| – ein Ergebnis für die Chronik {fn.gen}| – so steht es in den Büchern der Liga].'],
      quartale: [
        { if: 'hatWorst', t: ['[Bestes Quartal war|Am besten lief|Spitzenquartal war] {best.label} mit {best.betrag}, [das schwächste|am schwächsten|das Schlusslicht] {worst.label} mit {worst.betrag}[ – die Teams {ort} kennen beide Seiten|].', '[Am stärksten lief|Den Höhepunkt brachte|Glanzlicht der Saison war] {best.label} mit {best.betrag}; [am schwächsten|den Tiefpunkt markierte|zum Vergessen war] {worst.label} mit {worst.betrag}[ – so ist das Geschäft mit {kunden|datpl}|].', 'Zwischen {best.betrag} im Quartal {best.label} und {worst.betrag} im Quartal {worst.label} [lag die Spanne der Saison {fn.gen}|schwankte das Ergebnis {fn.gen}|bewegte sich das Jahr {fn.gen}][ – ein Auf und Ab für die Teams {ort}|].'] },
        { if: '!hatWorst', t: ['Das Quartal {best.label} brachte {fn.dat} {best.betrag}[ – das Quartal, an das man sich {ort} erinnern wird|].', '[Im Quartal {best.label}|Für das Quartal {best.label}] standen bei {fn.dat} {best.betrag} zu Buche[ – das beste Quartal der Saison| – ein Lichtblick| – {gr} wird sich daran erinnern|].'] },
      ],
      miles: ['[?milesEins:Meilenstein][?!milesEins:Meilensteine] {fn.gen}: {miles3|liste}.', '[?milesEins:[In die Chronik geht|Festgehalten wird|Zu den Meilensteinen der Saison zählt]][?!milesEins:[In die Chronik gehen|Festgehalten werden|Zu den Meilensteinen der Saison zählen]] {miles3|liste}[ – {gr} hat es geschafft| – Abzeichen für das Firmenporträt|].', '[Erreicht hat {fn.nom}|Abgehakt wurden] {miles3|liste}[ – ein Grund zum Feiern {ort}| – für {kunden} sichtbar|].'],
      krisen: ['Überstanden hat {fn.nom} {krisen2|liste}[ – nicht ohne Narben| – und daraus gelernt|].', '[Schwere Stunden|Harte Wochen|Rückschläge] gab es auch: {krisen2|liste}[ – {fn.nom} hat sie überstanden|].', 'Auch {krisen2|liste} [?krisenEins:[gehört zur Saison|steht in der Chronik]][?!krisenEins:[gehören zur Saison|stehen in der Chronik]][ – die Firma hat es durchgestanden|].', '[Durchgestanden hat die Firma|Gemeistert hat die Firma|Nicht ohne Narben überstanden hat sie] {krisen2|liste}[ – {gr} wird sich daran erinnern| – die Teams {ort} haben es gestemmt|].'],
      schluss: [
        { if: 'hatEnde', t: ['[Die Geschichte {fn.gen} endete|Das Ende {fn.gen} kam]: {ende}[ – {gr} schließt das Kapitel| – die Chronik bleibt|].', '[Am Ende stand|Die Chronik {fn.gen} schließt mit|Den Schlusspunkt setzte] {ende}[ – ein Abschied nach Saison {saison}|].'] },
        { if: 'hatSale', t: ['Zum Saisonende übernahm {kaeufer} die Firma von {verkaeufer}; die Chronik geht beim neuen Eigentümer weiter.', '[Ein neues Kapitel|Übergabe]: Zum Saisonende übernahm {kaeufer} die Firma von {verkaeufer}[ – die Chronik läuft weiter|].'] },
        { if: 'weiter', t: ['{fn.nom|cap} geht als {tradQ} in die nächste Saison[ – {gr} hat schon Pläne| – die Chronik wird fortgeschrieben|].', '[In die nächste Saison startet sie als|Weiter geht es mit dem Rang] {tradQ}[ – {gr} bleibt am Steuer| – mit Blick auf {kunden}|].', 'Als {tradQ} [geht sie|startet sie] in die nächste Saison[ – {gruender} hat schon Pläne|].'] },
      ],
    },
    beispiel(i) {
      const d = dice(i, 'review');
      const listed = d.r() < 0.6;
      const from = d.int(5, 300) * 1e6, to = Math.max(1e6, from * (1 + d.int(-50, 80) / 100));
      const ch = to / from - 1;
      const saison = d.int(1, 9), q1 = d.int(1, 4), q2 = 1 + ((q1 + d.int(0, 2)) % 4);
      const qs = [`Q${q1}/${saison}`, `Q${q2}/${saison}`];
      const bestB = d.int(1, 40) * 1e5, worstB = Math.min(d.int(-30, 10) * 1e5, bestB - 1e5);
      const r = d.r();
      const of = d.int(5, 40);
      return {
        ...firmaMitBranche(d), saison, gruender: personName(d), listed, von: d.r() < 0.85 ? mio(from) : null, bis: mio(to), veraenderung: pctTxt(ch), trend: Math.abs(ch) < 0.005 ? 'gleich' : ch > 0 ? 'hoch' : 'runter',
        rang: d.r() < 0.8 ? d.int(1, of) : null, of, best: d.r() < 0.85 ? { label: qs[0], betrag: mio(bestB) } : null, worst: d.r() < 0.7 ? { label: qs[1], betrag: mio(worstB) } : null,
        miles: d.some(MILES, d.int(0, 3)), krisen: d.some(KRISEN, d.int(0, 2)), ende: r < 0.1 ? d.one(['Insolvenz nach drei Verlustquartalen', 'Auflösung durch den Gründer', 'Übernahme durch einen Wettbewerber']) : null,
        kaeufer: r >= 0.1 && r < 0.2 ? spielerName(d) : null, verkaeufer: personName(d), tradition: d.one(['im ersten Jahr', 'Etabliert', 'Traditionshaus', 'Institution']),
      };
    },
  },

  // ==================================================================== Liga: Laudatio „Unternehmer des Jahres“
  /** Daten: {year, from, to, top: [{name, firm, pts}]} – nennt den Sieger */
  firmliga: {
    label: 'Unternehmer-Liga: Laudatio', len: [80, 600],
    check: { facts, forbid: ADVICE },
    vars(d, h) {
      const [w, s2, s3] = d.top ?? [];
      const firmaArt = (n) => (/\b(AG|SE)$/.test(n ?? '') ? `die ${n}` : n ?? 'die Firma');
      return { w: w ?? { name: '', firm: '', pts: 0 }, s2: s2 ?? null, s3: s3 ?? null, hat2: !!s2, hat3: !!s3, wf: firmaArt(w?.firm), wfg: /\b(AG|SE)$/.test(w?.firm ?? '') ? `der ${w.firm}` : w?.firm ?? 'der Firma',
        bild: h.pick(['mit langem Atem', 'mit kühlem Kopf', 'mit viel Gespür für den Markt', 'mit Ausdauer und Glück', 'mit klarer Linie', 'mit Mut zum Risiko'], 'bild') };
    },
    rules: {
      text: ['<titel_satz> <weg> [?hat2:<verfolger>] <ehre>', '<titel_satz> [?hat2:<verfolger>] <weg> <ehre>', '<titel_satz> <weg> <ehre>',
        // Kontext: die Figur des Ligaberichts (kontext.js, Ressort liga) setzt einen Schlusssatz in ihrer Haltung
        { if: 'kx.autor', w: 2, t: ['<titel_satz> <weg> [?hat2:<verfolger>] <kx_liga>', '<titel_satz> [?hat2:<verfolger>] <ehre> <kx_liga>'] }],
      kx_liga: [
        '@ironisch [Die Konkurrenz darf sich das notieren|Die Liga hat Humor, aber ein gutes Gedächtnis|Bescheidenheit wird überschätzt, Ligapunkte nicht|Applaus gibt es gratis, Ligapunkte nicht|Wer nachrechnet, kommt auf dasselbe Ergebnis] – [{w.name} hat es vorgemacht|und {w.name} weiß das|so viel zur Theorie|das Publikum klatscht trotzdem|die Verfolger nehmen es sportlich][?kx.marotte:, {kx.marotte}].',
        '@begeistert [Was für ein Liga-Jahr|Ganz großes Kino in der Unternehmer-Liga|So sieht ein verdienter Titel aus|Davon wird man in der Liga noch lange reden|Mehr Ligagefühl geht kaum] – [Glückwunsch an {w.name}|Hut ab vor {w.name|dat}|{w.name} hat es sich verdient|die Ruhmeshalle freut sich|die Verfolger dürfen staunen][?kx.marotte:, {kx.marotte}]!',
        '@trocken [Die Punkte sprechen für sich|Mehr muss man dazu nicht sagen|Die Bücher der Liga sind geschlossen|Gezählt wird am Ende, und gezählt ist|Die Tabelle ist eindeutig] – [{w.pts} Punkte sind {w.pts} Punkte|Titel vergeben|nächstes Jahr wird neu gezählt|das Protokoll ist unterschrieben][?kx.marotte:, {kx.marotte}].',
        '@skeptisch [Ob der Titel hält, zeigt erst das nächste Liga-Jahr|Ein Titel ist eine Momentaufnahme, kein Abonnement|Die Verfolger werden im nächsten Jahr genauer rechnen|Auch ein Titel will verteidigt werden] – [{w.name} weiß das sicher selbst|die Liga fängt wieder von vorn an|das ist die Kehrseite des Ruhms][?kx.marotte:, {kx.marotte}].',
        '[Für den Ligabericht|Im Ligabericht|Zum Schluss des Ligaberichts] [notiert|hält] {kx.autor.name} [fest|dazu fest]: [ein verdienter Titel|ein Jahr mit klarer Spitze|ein Titel mit Ansage|eine Liga mit einem klaren Sieger|ein Sieger mit langem Atem][ für {w.name}| für {wf}|][?kx.marotte: – {kx.marotte}].',
      ],
      titel_satz: [
        'Unternehmer des Jahres {year}: {w.name} führt {wf} in den Saisons {from} bis {to} zu {w.pts} Ligapunkten.',
        '[Der Titel „Unternehmer des Jahres {year}“ geht an|Ausgezeichnet als Unternehmer des Jahres {year}:|Die Unternehmer-Liga ehrt als Unternehmer des Jahres {year}] {w.name}[ – mit {w.pts} Ligapunkten aus den Saisons {from} bis {to}|].',
        '{w.pts} Ligapunkte aus den Saisons {from} bis {to}: [Das reicht für|Damit holt] {w.name} [den Titel „Unternehmer des Jahres {year}“|die Krone der Unternehmer-Liga {year}].',
        '{w.name} ist Unternehmer des Jahres {year}: [{w.pts} Ligapunkte aus den Saisons {from} bis {to}|Platz eins nach den Saisons {from} bis {to} mit {w.pts} Ligapunkten].',
        'Glückwunsch an {w.name}: [Der Titel|Die Auszeichnung] „Unternehmer des Jahres {year}“ [ist verdient|geht an die richtige Adresse] – {w.pts} Ligapunkte in den Saisons {from} bis {to}.',
        'Die Krone der Unternehmer-Liga {year} trägt {w.name}[ – {w.pts} Ligapunkte in den Saisons {from} bis {to}| mit {w.pts} Ligapunkten aus vier Saisons].',
        'Nach vier Saisons steht fest: {w.name} ist Unternehmer des Jahres {year}[ ({w.pts} Ligapunkte)| mit {w.pts} Ligapunkten].',
        'Ganz oben in der Unternehmer-Liga {year} steht {w.name} mit {w.pts} Ligapunkten aus den Saisons {from} bis {to}.',
        'Vier Saisons, {w.pts} Ligapunkte, ein Titel: {w.name} wird Unternehmer des Jahres {year}.',
        'Spitzenreiter des Liga-Jahres {year} und damit Unternehmer des Jahres ist {w.name}[ mit {w.pts} Punkten|, {w.pts} Ligapunkte stehen zu Buche].',
        'Seit dem Ende der Saison {to} ist es amtlich: {w.name} holt mit {w.pts} Ligapunkten den Titel „Unternehmer des Jahres {year}“.',
      ],
      weg: [
        '[Mit {wf|dat}|An der Spitze {wfg}|Als Kopf {wfg}] hat {w.name} vier Saisons lang {bild} gewirtschaftet.',
        '[Der Weg dahin|Der Erfolg] [führte über {wf}|gelang mit {wf|dat}][, geführt {bild}|] – [vier Saisons Unternehmergeist|Saison für Saison ein Stück weiter|ein Jahr ohne Stillstand].',
        '{wf|cap} [war das Fundament|trug den Erfolg|stand im Mittelpunkt][, geführt {bild}| – geführt von {w.name} {bild}].',
      ],
      verfolger: [
        { if: 'hat3', t: ['Dahinter folgen {s2.name} ({s2.pts}) und {s3.name} ({s3.pts}).', '{w.name} lässt {s2.name} ({s2.pts}) sowie {s3.name} ({s3.pts}) hinter sich.', '[Auf den Plätzen|Knapp dahinter|Im Verfolgerfeld]: {s2.name} mit {s2.pts} und {s3.name} mit {s3.pts} Punkten.'] },
        { if: '!hat3', t: ['Dahinter folgt {s2.name} ({s2.pts}).', '{w.name} lässt {s2.name} ({s2.pts}) hinter sich.', '[Den zweiten Platz belegt|Zweiter wird] {s2.name} mit {s2.pts} Punkten.'] },
      ],
      ehre: [
        '[Vier Saisons Unternehmergeist|Ein ganzes Liga-Jahr Einsatz|Vier Saisons Arbeit für {wf}] – dafür [gibt es|bekommt {w.name}] den Unternehmerrahmen und einen Platz in der Ruhmeshalle[ des Jahres {year}|].',
        '[Der Lohn|Die Belohnung|Was {w.name} mitnimmt]: [der Unternehmerrahmen und ein Platz in der Ruhmeshalle|ein Platz in der Ruhmeshalle und der Unternehmerrahmen][ – nur Ehre, aber was für eine| – Ehre statt Geld| – für {wf} ein Ritterschlag].',
        'Den Unternehmerrahmen [nimmt {w.name} mit nach Hause|bekommt {w.name} obendrein|gibt es dazu], [ebenso einen Platz in der Ruhmeshalle|und die Ruhmeshalle hat einen neuen Eintrag].',
        'Neu in der Ruhmeshalle: {w.name}[ – samt Unternehmerrahmen| und der Unternehmerrahmen gleich dazu|].',
        '[In der Ruhmeshalle der Unternehmer-Liga|In der Ruhmeshalle|Auf der Ehrentafel des Jahres {year}] steht ab sofort der Name {w.name}[, dazu gibt es den Unternehmerrahmen|; der Unternehmerrahmen gehört dazu| – mit {wf|dat} als Firma dahinter].',
      ],
    },
    beispiel: mitKontext('firmliga', (i) => {
      const d = dice(i, 'laud');
      const y = d.int(1, 4), n = d.int(1, 3);
      const pts = [d.int(30, 60), d.int(18, 29), d.int(8, 17)];
      return { year: y, from: (y - 1) * 4 + 1, to: y * 4, top: Array.from({ length: n }, (_, k) => ({ name: spielerName(d), firm: firmName(d), pts: pts[k] })) };
    }),
  },

  // ==================================================================== Liga: Kommentar zu den Punkten einer Saison
  /** Daten: {firma, pts, saison, rang? (Platz in der Unternehmer-Rangliste), miles (Zahl), bis (letzte Saison des Liga-Jahres)} */
  'firmliga.saison': {
    llm: 'firmliga', label: 'Unternehmer-Liga: Punkte der Saison', len: [60, 320],
    check: { facts, forbid: ADVICE },
    vars(d) { return { f: firmaN(d.firma ?? ''), hatRang: !!d.rang, hatMiles: d.miles > 0, viele: d.pts >= 10 && !(d.rang > 10), noch: Number(d.saison) < Number(d.bis), letzte: Number(d.saison) >= Number(d.bis) }; },
    rules: {
      text: ['<grund>. <ausblick>', '<lob> <grund>. <ausblick>', '<grund>; <ausblick_klein>'],
      grund: [
        '{firma}: [?hatRang:Platz {rang} der Unternehmer-Rangliste][?!hatRang:nicht in der Rangliste][?hatMiles:, {miles} {miles|num:Meilenstein:Meilensteine}] – [das ergibt|macht|bringt] {pts} {pts|num:Ligapunkt:Ligapunkte} für Saison {saison}',
        '[Für Saison {saison}|In Saison {saison}|Nach Saison {saison}] [bekommt {f|nom}|holt {f|nom}|verbucht {f|nom}] {pts} {pts|num:Ligapunkt:Ligapunkte}[?hatRang: für Platz {rang} der Rangliste][?hatMiles: und {miles} {miles|num:Meilenstein:Meilensteine}]',
      ],
      lob: [{ if: 'viele', t: ['[Starke Saison|Glückwunsch|Ein Satz nach vorn|Das kann sich sehen lassen] für {f|akk}!'] }, { if: '!viele', t: ['[Jeder Punkt zählt|Punkte gesammelt|Ein Anfang|Weiter geht es] für {f|akk}.'] }],
      ausblick: [
        '[Nach Saison {bis}|Am Ende von Saison {bis}|Mit dem Abschluss von Saison {bis}] wird der Unternehmer des Jahres gekürt[ (nur Ehre, Rahmen und Titel)| (es geht um Ehre, Rahmen und Titel)|] – [{f|nom} ist im Rennen|{f|nom} sammelt weiter|für {f|akk} zählt jede Saison|{pts} {pts|num:Punkt:Punkte} hat {f|nom} schon].',
        '[Abgerechnet wird nach Saison {bis}|Nach Saison {bis} steht der Unternehmer des Jahres fest|Die Kür folgt nach Saison {bis}]: [es gibt nur Ehre, Rahmen und Titel|um Ehre, Rahmen und Titel geht es|zu gewinnen sind Ehre, Rahmen und Titel][ – die Liga bleibt spannend| – {pts} {pts|num:Punkt ist:Punkte sind} schon im Sack|].',
        { if: 'noch', t: '[Bis Saison {bis}|Bis zur Kür nach Saison {bis}|Bis zum Ende von Saison {bis}] [ist für {f|akk} noch alles drin|zählt jede Saison|kann {f|nom} weiter sammeln][; zu gewinnen gibt es Ehre, Rahmen und Titel| – am Ende wird der Unternehmer des Jahres gekürt|].' },
        { if: 'letzte', t: 'Nach dieser Saison wird der Unternehmer des Jahres gekürt[ – {f|nom} hat {pts} {pts|num:Punkt:Punkte} beigetragen| – die Rechnung ist bald gemacht|].' },
      ],
      ausblick_klein: ['[nach Saison {bis}|am Ende von Saison {bis}] wird der Unternehmer des Jahres gekürt[ – nur Ehre, Rahmen und Titel| – {f|nom} sammelt weiter|].', { if: 'noch', t: '[bis Saison {bis}|bis zur Kür nach Saison {bis}] [ist noch alles drin|zählt jede Saison][ – auch für {f|akk}|].' }],
    },
    beispiel(i) {
      const d = dice(i, 'liga'); const s = d.int(1, 12);
      // Punkte aus Platz und Meilensteinen (vorn gibt es mehr), damit Lob und Zahlen zusammenpassen
      const rang = d.r() < 0.8 ? d.int(1, 30) : null, miles = d.int(0, 4);
      return { firma: firmName(d), pts: Math.max(1, (rang ? Math.max(0, 16 - rang) : 0) + miles), saison: s, rang, miles, bis: Math.ceil(s / 4) * 4 };
    },
  },
};
