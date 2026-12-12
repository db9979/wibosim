// Gebiet A – Einordnung einer Meldung ohne Sprachmodell (newsanalysis.js analyze): ein Satz, der die Wirkung auf die
// Börse von Wiborien in Worte fasst – so wie das Modell sein Feld „reason“ füllt. Keine Zahlen, keine Firmennamen.
// Daten: { stimmung: 'gut'|'schlecht'|'neutral', thema: Schlüssel aus TOPICS oder '', richtung: 'auf'|'ab',
//          branche: Name der Branche oder '', sektor: Schlüssel der Branche oder '', fern: true, wenn die Wirkung in Wiborien abgeschwächt ankommt, region }
import { wuerfel } from './beispiele.js';
import { SECTORS } from '../../../world.js';

const THEMEN = ['oil', 'gas', 'rates', 'inflation', 'usd', 'gold', 'risk', 'tariffs', 'labor', 'growth', 'crypto', 'supply'];
const REGION_NAME = { usa: 'Übersee', asien: 'Asien', welt: 'dem Ausland', europa: 'dem Ausland', inland: 'dem Inland' };

// Branchen als Werte im Plural („die Rüstungswerte spüren das zuerst“) statt „die Branche Verteidigung“
export const WERTE = { tech: 'die Technologiewerte', energy: 'die Energiewerte', auto: 'die Autowerte', banks: 'die Bankwerte', pharma: 'die Pharmawerte',
  consumer: 'die Konsumwerte', industry: 'die Industriewerte', defense: 'die Rüstungswerte', realestate: 'die Immobilienwerte', utilities: 'die Versorger',
  telecom: 'die Telekommunikationswerte', logistics: 'die Logistikwerte', media: 'die Medienwerte', materials: 'die Chemie- und Rohstoffwerte',
  health: 'die Gesundheitswerte' };
const werteVon = (d) => WERTE[d.sektor] ?? WERTE[Object.keys(SECTORS).find((k) => SECTORS[k].name === d.branche)] ?? (d.branche ? `die Werte aus dem Bereich ${d.branche}` : '');

const T = (thema, richtung, t) => ({ if: `thema=="${thema}" & richtung=="${richtung}"`, t });

export const ANALYSE = {
  'newsAnalyse.einordnung': {
    label: 'Nachrichten-Einordnung (Begründung der Bewertung)', len: [25, 120], tries: 16,   // kurzer Satz mit harter Obergrenze: mehr Versuche, wenn lange Teile zusammenkommen
    check: { facts: (d) => JSON.stringify(d) },
    vars: (d) => ({ wo: REGION_NAME[d.region] ?? 'dem Ausland', werte: werteVon(d) }),
    rules: {
      text: [
        { if: 'fern', t: ['<kern> – <fern>.', '<kern>, <fern2>.'] },
        { if: '!fern & branche', t: ['<kern>; <br>.', '<kern> – <br>.'] },
        { if: '!fern & !branche', t: ['<kern>.', '<kern>.', '<kern> – <mehr>.'] },
      ],
      kern: [
        T('oil', 'auf', ['[Teureres Öl|Ein steigender Ölpreis|Der höhere Ölpreis|Das knappere Öl] [belastet Verbraucher und Industrie|drückt auf die Margen vieler Firmen|verteuert Transport und Produktion|treibt die Kosten der Betriebe]']),
        T('oil', 'ab', ['[Billigeres Öl|Ein fallender Ölpreis|Der sinkende Ölpreis|Das günstigere Öl] [entlastet Verbraucher und Industrie|senkt die Kosten der Betriebe|hilft Fluglinien und Spediteuren|verbilligt Transport und Produktion]']),
        T('gas', 'auf', ['[Teureres Gas|Ein steigender Gaspreis|Knapperes Gas|Der höhere Gaspreis] [verteuert Heizen und Produktion|belastet energiehungrige Betriebe|trifft Chemie und Versorger|drückt auf die Kosten der Industrie]']),
        T('gas', 'ab', ['[Billigeres Gas|Ein fallender Gaspreis|Mehr Gas im Speicher|Der sinkende Gaspreis] [entlastet Haushalte und Industrie|senkt die Energiekosten der Betriebe|nimmt Druck von Chemie und Versorgern|macht den Winter planbarer]']),
        T('rates', 'auf', ['[Höhere Zinsen|Steigende Zinsen|Höhere Leitzinsen|Straffere Zinsen] [verteuern Kredite und Investitionen|bremsen Bau und Konsum|machen Anleihen attraktiver als Aktien|belasten hoch verschuldete Firmen]']),
        T('rates', 'ab', ['[Niedrigere Zinsen|Sinkende Zinsen|Günstigere Kredite|Niedrigere Leitzinsen] [erleichtern Investitionen|stützen Bau und Konsum|machen Aktien attraktiver|entlasten verschuldete Firmen]']),
        T('inflation', 'auf', ['[Höhere Teuerung|Eine steigende Inflation|Mehr Inflation|Der neue Preisschub] [frisst Kaufkraft|belastet die Kauflaune|nährt die Sorge vor höheren Zinsen|drückt auf die Realeinkommen]']),
        T('inflation', 'ab', ['[Nachlassende Teuerung|Eine sinkende Inflation|Weniger Inflation|Der schwächere Preisauftrieb] [stärkt die Kaufkraft|nährt die Hoffnung auf niedrigere Zinsen|entlastet die Haushalte|hellt die Kauflaune auf]']),
        T('usd', 'auf', ['[Ein stärkerer Dollar|Der festere Dollar|Die Stärke des Dollars] [hilft den Exporteuren|verteuert Rohstoffe in Euro|macht Waren aus Wiborien in Übersee günstiger|stützt die Gewinne im Auslandsgeschäft]']),
        T('usd', 'ab', ['[Ein schwächerer Dollar|Der weichere Dollar|Die Schwäche des Dollars] [verbilligt Rohstoffe|erschwert das Geschäft der Exporteure|verteuert Waren aus Wiborien in Übersee|schmälert die Gewinne im Auslandsgeschäft]']),
        T('gold', 'auf', ['[Gold ist gefragt|Anleger suchen sichere Häfen|Das Edelmetall glänzt], [ein Zeichen der Vorsicht|ein Hinweis auf Unsicherheit|für Aktien eher ein Warnsignal]']),
        T('gold', 'ab', ['[Gold verliert an Glanz|Sichere Häfen sind weniger gefragt|Das Edelmetall ist weniger gefragt], [ein Zeichen wachsender Zuversicht|Anleger trauen sich wieder mehr zu|die Vorsicht weicht]']),
        T('risk', 'auf', ['[Mehr Unsicherheit in der Welt|Die wachsende Krisengefahr|Die neue Unruhe|Die angespannte Lage] [macht Anleger vorsichtig|drückt auf die Stimmung|lässt Anleger Risiken meiden|treibt Geld in sichere Anlagen]']),
        T('risk', 'ab', ['[Weniger Krisengefahr|Die Entspannung der Lage|Die Beruhigung der Lage|Das Ende der Eskalation] [hellt die Stimmung auf|macht Anleger mutiger|nimmt Druck von den Märkten|lässt Anleger aufatmen]']),
        T('tariffs', 'auf', ['[Neue Handelshürden|Höhere Zölle|Strengere Handelsregeln|Neue Zollschranken] [treffen die Exportwirtschaft|belasten Industrie und Autobauer|kosten Absatz im Ausland|verunsichern die Exporteure]']),
        T('tariffs', 'ab', ['[Weniger Zölle|Offenere Märkte|Freiere Handelswege|Niedrigere Handelshürden] [helfen der Exportwirtschaft|stützen Industrie und Autobauer|öffnen neue Absatzmärkte|nehmen den Exporteuren eine Sorge]']),
        T('labor', 'auf', ['[Ein robuster Arbeitsmarkt|Mehr Beschäftigung|Die gute Lage am Arbeitsmarkt|Die stabile Beschäftigung] [stützt den Konsum|stärkt die Kaufkraft|spricht für eine stabile Nachfrage|gibt dem Handel Rückhalt]']),
        T('labor', 'ab', ['[Ein schwächerer Arbeitsmarkt|Weniger Beschäftigung|Die schlechtere Lage am Arbeitsmarkt|Die wachsende Arbeitslosigkeit] [dämpft den Konsum|kostet Kaufkraft|belastet die Nachfrage|trifft den Handel]']),
        T('growth', 'auf', ['[Eine bessere Konjunktur|Mehr Schwung in der Wirtschaft|Die anziehende Konjunktur|Das stärkere Wachstum] [stützt Umsätze und Gewinne|hilft den konjunkturabhängigen Werten|hebt die Erwartungen an die Firmen|gibt dem Markt Rückenwind]']),
        T('growth', 'ab', ['[Eine schwächere Konjunktur|Weniger Schwung in der Wirtschaft|Die nachlassende Konjunktur|Das schwächere Wachstum] [drückt auf Umsätze und Gewinne|trifft die konjunkturabhängigen Werte|dämpft die Erwartungen an die Firmen|nimmt dem Markt den Schwung]']),
        T('crypto', 'auf', ['[Kryptowährungen legen zu|Der Kryptomarkt zieht an|Digitale Münzen sind gefragt], [für Aktien zählt das kaum|Aktien bleiben davon unberührt|eine Nebenbühne der Börse]']),
        T('crypto', 'ab', ['[Kryptowährungen geben nach|Der Kryptomarkt fällt|Digitale Münzen verlieren], [für Aktien zählt das kaum|Aktien bleiben davon unberührt|eine Nebenbühne der Börse]']),
        T('supply', 'auf', ['[Gestörte Lieferketten|Engpässe bei Transport und Teilen|Höhere Frachtkosten|Neue Lieferprobleme] [bremsen die Produktion|verteuern Vorprodukte|kosten die Industrie Zeit und Geld|belasten Handel und Fertigung]']),
        T('supply', 'ab', ['[Entspannte Lieferketten|Freie Transportwege|Sinkende Frachtkosten|Weniger Lieferprobleme] [helfen der Produktion|verbilligen Vorprodukte|nehmen Druck von der Industrie|entlasten Handel und Fertigung]']),
        { if: '!thema & stimmung=="gut"', t: ['[Eine gute Nachricht|Rückenwind|Ein Lichtblick|Ein Pluspunkt] für [die Börse|Anleger|den Markt|die Kurse]', '[Die Meldung|Die Nachricht] [stützt die Stimmung|hellt die Stimmung auf|macht Anleger zuversichtlicher]'] },
        { if: '!thema & stimmung=="schlecht"', t: ['[Eine schlechte Nachricht|Gegenwind|Ein Dämpfer|Ein Minuspunkt] für [die Börse|Anleger|den Markt|die Kurse]', '[Die Meldung|Die Nachricht] [drückt auf die Stimmung|trübt die Stimmung|macht Anleger vorsichtiger]'] },
        { if: '!thema & stimmung=="neutral"', t: ['[Für die Börse|Für Anleger|Für den Markt] [bleibt die Wirkung gering|ändert sich wenig|ist das kaum von Belang]', '[Die Meldung|Die Nachricht] [bewegt die Kurse kaum|lässt den Markt weitgehend kalt|hat für Anleger wenig Gewicht]'] },
      ],
      fern: ['[in Wiborien kommt davon nur wenig an|für Wiborien wirkt das nur abgeschwächt|hierzulande ist die Wirkung gering|für Wiborien eher eine Randnotiz]'],
      fern2: ['doch die Wirkung auf Wiborien bleibt begrenzt', 'wobei in Wiborien nur ein Teil davon ankommt', { if: 'region!="inland" & region!="asien"', t: 'aber als Thema aus {wo} wirkt es hierzulande nur abgeschwächt' }],
      br: ['[besonders betroffen sind|im Blick stehen vor allem|am stärksten spüren das] {werte}', '{werte} [spüren das zuerst|sind am stärksten betroffen|stehen dabei im Mittelpunkt]'],
      mehr: ['[für alle Branchen|quer durch den Markt|auf breiter Front] [spürbar|zu merken|von Bedeutung]', '[ein Thema für den ganzen Markt|kein Thema einer einzelnen Branche]'],
    },
    beispiel(i) {
      const d = wuerfel(i, 'ana');
      const thema = d.chance(0.8) ? d.one(THEMEN) : '';
      const sec = d.chance(0.5) ? d.one(Object.keys(SECTORS)) : null;
      return { stimmung: d.one(['gut', 'schlecht', 'neutral']), thema, richtung: d.chance(0.5) ? 'auf' : 'ab', branche: sec ? SECTORS[sec].name : '', sektor: sec ?? '', fern: d.chance(0.3), region: d.one(['inland', 'europa', 'usa', 'asien', 'welt']) };
    },
  },
};
