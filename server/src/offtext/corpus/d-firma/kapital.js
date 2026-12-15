// Gebiet D – Gründer-Coach, Investorentag (Antworten, Aktionärsbrief, Bericht der Börsenzeitung) und Fragen der
// Analysten in der Telefonkonferenz. Daten aus firmai.js (Coach, Antworten), firmops.js (Investorentag) und firmcall.js.
import { firmaN, branche, sektorName, sorgeN, ANALYSEHAEUSER } from './branchen.js';
import { dice, firmName, firmaMitBranche, personName, quartal, SEKTOREN } from './beispiele.js';
import { ADVICE } from './gemeinsam.js';

const facts = (d) => JSON.stringify(d);
/** Fragen, auf die „große Chancen“ nicht passen */
const HEIKEL = /Rüge|Streik|Entlassung|abgebrochen|gesunken|wechselt|Schulden|dauert|so wenig|Großkunden/i;
const PROJ = ['Novachip', 'Glutspeicher', 'Pfeilantrieb', 'Stahlroboter', 'Funktarif', 'Frachtroute', 'Pulsgerät', 'Quartiersiedlung', 'Harzbeschichtung', 'Lumensensor', 'Windspeicher', 'Kettenlager', 'Echoformat', 'Vitaldiagnostik', 'Faserantenne', 'Schildradar'];

export const KAPITAL = {
  // ==================================================================== Gründer-Coach: ein Satz je Hinweis
  /** Daten: {id, level: warn|hint|good, title, text, branche?} – id wie firminfo.coach (crisis, strike, mood, cash, proj-x, hedge-gas …) */
  firmcoach: {
    label: 'Gründer-Coach: formulierter Hinweis', len: [40, 260],
    check: { noDigits: true, forbid: ADVICE },
    vars(d, h) {
      const id = String(d.id ?? '');
      const art = id.replace(/-.*$/, '');
      const thema = String(d.title ?? '').replace(/^Projekt [^:]+: /, '').replace(/\d[\d.,]*\s*%?/g, '').replace(/\s+/g, ' ').trim();
      const proj = /^Projekt ([^:]+)/.exec(d.title ?? '')?.[1]?.replace(/ gescheitert$/, '') ?? null;
      const known = ['crisis', 'strike', 'mood', 'moodok', 'subsidy', 'subsidyok', 'cash', 'projev', 'proj', 'bet', 'hedge', 'window', 'brand', 'failed', 'rebuke', 'cred', 'board', 'open', 'calm'];
      const b = branche(d.branche);
      return { art: known.includes(art) ? art : 'sonst', thema, proj, warn: d.level === 'warn', good: d.level === 'good', ort: h.pick(b.ort, 'ort') };
    },
    rules: {
      text: ['<auftakt> <kern_{art}><nachsatz>.', '<kern_{art}><nachsatz>.'],
      auftakt: [{ w: 2, t: '' }, { if: 'warn', t: ['Achtung:', 'Wichtig:', 'Bitte nicht liegen lassen:', 'Das drängt:', 'Dringend:', 'Hier brennt es:'] }, { if: 'good', t: ['Gute Nachricht:', 'Schön zu sehen:', 'Das läuft:', 'Lob vorweg:', 'Erfreulich:', 'Weiter so:'] }, { if: '!warn & !good', t: ['Ein Hinweis:', 'Kleiner Tipp:', 'Zum Überlegen:', 'Mein Rat:', 'Unter uns:', 'Ein Gedanke:'] }],
      nachsatz: [{ w: 3, t: '' }, '; die Zahlen dazu stehen unter „Erklären“', '; Einzelheiten unter „Erklären“', '; ich behalte das im Auge', '; frag ruhig nach, wenn etwas unklar ist', '; das lohnt einen zweiten Blick', '; am besten mit dem ganzen Vorstand besprechen'],
      jetzt: ['heute noch', 'am besten gleich', 'bevor die Frist abläuft', 'noch vor dem Abend', 'in Ruhe, aber bald', 'ohne lange zu zögern'],
      kern_crisis: [
        'Die Krise wartet auf eine Entscheidung – [wäge die Optionen ab|vergleiche Sofortkosten und Folgekosten|schau dir die drei Wege genau an|hol dir kurz die Zahlen vor Augen] und entscheide <jetzt>, sonst gilt [die schlechteste Reaktion|automatisch die teuerste Antwort]',
        '[Lass die Krise nicht laufen|Eine offene Krise wird teurer, wenn sie liegen bleibt|Eine Krise löst sich selten von allein]: [unter „Erklären“ stehen die Kosten jeder Option|die Folgekosten stehen unter „Erklären“|vergleiche, was jede Antwort kostet] – entscheide <jetzt>',
        '[Ohne deine Entscheidung|Wenn niemand entscheidet|Verstreicht die Frist] greift automatisch die [schlechteste|teuerste|riskanteste] Option – [triff die Wahl|entscheide dich|leg dich fest] <jetzt>',
      ],
      kern_strike: [
        'Die Belegschaft {ort} ist [kurz vor dem Streik|sehr unzufrieden|am Limit|kaum noch zu halten] – [ein besserer Lohn|eine Lohnerhöhung|ein deutliches Signal an die Belegschaft] wäre [jetzt|gerade] der wirksamste Schritt',
        '[Streikgefahr|Es droht ein Streik|Der Betrieb steht vor dem Ausstand]: [hebe den Lohn an|prüfe das Lohnniveau|nimm die Stimmung ernst|sprich mit dem Betriebsrat], [bevor der nächste Quartalsbericht kommt|ehe es teuer wird|solange noch Zeit ist]',
        '[Die Stimmung im Betrieb|Die Laune der Belegschaft|Die Stimmung {ort}] ist [im Keller|zu tief|gefährlich niedrig] – [ein Gespräch mit dem Betriebsrat und mehr Lohn|mehr Lohn|ein faires Angebot] [kann|könnte] einen Streik [verhindern|abwenden]',
      ],
      kern_mood: [
        '[Die Stimmung bröckelt|Die Belegschaft wird unzufriedener|Die Laune im Betrieb sinkt|Die Leute {ort} werden unruhig] – [prüfe Lohn und Ausrichtung|schau dir das Lohnniveau an|denk über den Sparkurs nach], [bevor es kritisch wird|solange es noch billig ist|ehe ein Streik droht]',
        '[Noch ist es kein Problem|Noch ist Zeit|Noch bleibt alles ruhig], aber die Stimmung [läuft nach unten|sinkt weiter|kippt langsam] – [ein Blick auf den Lohn lohnt sich|kleine Korrekturen beim Lohn helfen früh|rechtzeitig gegensteuern ist billiger]',
      ],
      kern_moodok: [
        '[Die Belegschaft ist zufrieden|Die Stimmung im Betrieb ist gut|Das Team zieht mit|Die Leute {ort} sind gut gelaunt] – [das hilft auch den Projekten|halte den Kurs|das ist Rückenwind für die nächste Stufe|das zahlt sich bei jeder Projektstufe aus]',
        '[Gute Stimmung|Zufriedene Leute|Ein motiviertes Team] [erhöhen|steigern|verbessern] die Erfolgschance der Projekte – [genau so weitermachen|das zahlt sich aus|weiter so|pass auf, dass es so bleibt]',
      ],
      kern_subsidy: [
        'Die Förderauflage ist [gerade nicht erfüllt|in Gefahr|verletzt] – [stell das bis zum nächsten Bericht richtig|prüfe die Bedingung|ändere den Kurs rechtzeitig], sonst fordert das Ministerium [mehr zurück, als es gegeben hat|die Förderung mit Aufschlag zurück]',
        '[Pass auf die Förderung auf|Die Förderung hängt am seidenen Faden|Die Förderung steht auf dem Spiel]: [erfülle die Auflage vor dem nächsten Bericht|bring die Auflage vor dem Bericht in Ordnung|prüf, welche Bedingung gerade fehlt], [sonst wird es teuer|sonst ist das Geld weg und mehr]',
      ],
      kern_subsidyok: [
        'Die Förderauflage ist erfüllt – [behalte sie im Blick|bleib einfach dabei|achte darauf, dass das so bleibt], [bis die Laufzeit vorbei ist|auch bei den nächsten Entscheidungen|vor allem bei Absicherung und Sparkurs]',
        '[Alles im Lot bei der Förderung|Die Förderung läuft sauber|Bei der Förderung passt alles] – [nur nicht vergessen|denk bei jeder Entscheidung|achte in jeder Vorstandssitzung] an die Auflage',
      ],
      kern_cash: [
        'Die Kasse wird knapp für die nächsten Projektstufen – [senke ein Budget|brich ein schwaches Projekt ab|schieß Kapital nach|verschiebe eine Stufe], [bevor die Schulden steigen|ehe die Bonität leidet|solange du noch die Wahl hast]',
        '[Vor der nächsten Projektstufe|Bis zum nächsten Bericht|Für die anstehenden Stufen] reicht das Geld [knapp nicht|womöglich nicht|wohl nicht ganz] – [plane jetzt|entscheide früh|leg fest], [woher es kommen soll|was Vorrang hat|welches Projekt warten kann]',
      ],
      kern_projev: [
        'Ein neues Projekt bringt bei der jetzigen Bewertung kaum mehr, als es kostet – [warte lieber|setz lieber auf die laufenden Projekte|überleg dir einen kleineren Umfang|spar das Geld für später]',
        '[Ein weiteres Projekt|Ein Projekt mehr|Noch ein Vorhaben] lohnt sich [gerade|derzeit|im Moment] kaum – [konzentrier dich auf das, was schon läuft|stärke lieber die laufenden Vorhaben|spar dir den Start für später]',
      ],
      kern_proj: [
        { if: 'proj', t: [
          'Die laufende Stufe von {proj} ist riskant – [mehr Budget|bessere Stimmung|weniger Tempo|ein großzügigerer Rahmen] [erhöht|verbessert] die Chance[, Beschleunigen senkt sie|]',
          '{proj} steht auf der Kippe: [mehr Budget und eine zufriedene Belegschaft|ein großzügigeres Budget|Geduld statt Beschleunigung] [helfen|hilft] der Stufe am meisten',
          '[Bei {proj}|Für {proj}] wird es [eng|knapp|spannend] – [mit mehr Budget|mit einer zufriedenen Belegschaft|ohne Beschleunigung] [steigen die Chancen|wird die Stufe wahrscheinlicher]',
        ] },
        { if: '!proj', t: ['Eine Projektstufe ist riskant – [mehr Budget|bessere Stimmung] [verbessert|erhöht] die Chance'] },
      ],
      kern_bet: [
        'Die Absicherung ist größer als der Bedarf – [reduziere sie auf das, was ihr wirklich braucht|was darüber liegt, ist eine Wette|nimm den Überhang zurück], [sonst wird aus Versicherung Spekulation|das kann die Förderauflage verletzen|bevor der Preis dreht]',
        '[Mehr abgesichert als gebraucht|Zu viel Absicherung|Ein Überhang bei der Absicherung] ist eine Wette auf den Preis – [fahr sie auf den Bedarf zurück|prüf den Umfang|reduzier sie bald]',
      ],
      kern_hedge: [
        '{thema} – [eine Absicherung für einen Teil des Bedarfs|ein Terminkauf für einen Teil der Menge] [kann|könnte] Schwankungen dämpfen, ist aber [eine Versicherung, kein sicherer Gewinn|kein Geschäft, nur Schutz]',
        '[Der Preis liegt hoch|Es ist gerade teuer|Die Energie kostet gerade viel] und kaum etwas ist abgesichert – [überleg, einen Teil zu sichern|eine teilweise Absicherung wäre eine Überlegung|prüfe eine Absicherung für einen Teil]',
      ],
      kern_window: [
        'Das Handelsfenster schließt bald – [wer Eigengeschäfte plant, sollte sie jetzt erledigen|danach gilt die Sperre bis zu den nächsten Zahlen|plane Eigengeschäfte jetzt], [die Vorstandssitzung schließt es sofort|später ist es zu spät|danach heißt es warten]',
        '[Letzte Gelegenheit|Bald ist Schluss|Nicht mehr lange] für Eigengeschäfte in diesem Quartal – [danach ist bis zu den Zahlen gesperrt|die Vorstandssitzung schließt das Fenster sofort|dann ruht der Handel für den Vorstand]',
      ],
      kern_brand: [
        'Der Markenwert sinkt – [mehr Werbung|ein höheres Werbebudget|eine kleine Kampagne] [hält ihn oben|bremst den Rückgang|stoppt das Abrutschen], [gerade wenn eure Kundschaft auf Marken achtet|vor allem in einer verbrauchernahen Branche|wenn es das Budget hergibt]',
        '[Ohne mehr Werbung|Wenn nichts passiert|Bleibt alles, wie es ist], [fällt die Marke weiter|verliert die Marke an Wert|rutscht der Markenwert ab] – [prüfe das Werbebudget|wäge Kosten und Wirkung ab|entscheide, was sie euch wert ist]',
      ],
      kern_failed: [
        '{proj|cap} ist gescheitert – [das ist bitter, belastet aber nur dieses Quartal|die Abschreibung ist ein Sondereffekt|abgeschrieben ist abgeschrieben]; beim nächsten Projekt [helfen mehr Budget und gute Stimmung|lohnt ein großzügigeres Budget|zählt eine zufriedene Belegschaft]',
        '[Abhaken und weitermachen|Kopf hoch|Nicht entmutigen lassen]: das Aus für {proj} belastet nur dieses Quartal – [plane das nächste Projekt mit mehr Budget|setz beim nächsten auf eine zufriedene Belegschaft|lern daraus für die nächste Stufe]',
      ],
      kern_rebuke: [
        'Die Börsenaufsicht hat gerügt – [halte dich bei Mitteilungen und Eigengeschäften genau an die Regeln|noch eine Rüge kostet Glaubwürdigkeit|nimm das ernst, sonst wackelt die Entlastung]',
        '[Nach der Rüge|Mit der Rüge im Rücken|Nach dem Hinweis der Aufsicht] gilt: [jede Meldung genau prüfen|lieber einmal mehr nachdenken|kein Risiko bei Eigengeschäften], bevor etwas rausgeht',
      ],
      kern_cred: [
        'Die Glaubwürdigkeit ist angekratzt – [eine realistische Prognose in der Vorstandssitzung|ein vorsichtiger Ausblick|eine nüchterne Ansage] lässt den Abschlag [langsam abklingen|nach und nach verschwinden]',
        '[Verfehlte Prognosen|Zu optimistische Ansagen|Gebrochene Versprechen] kosten Vertrauen – [setz beim nächsten Mal auf eine nüchterne Prognose|lieber untertreiben als verfehlen|halte die Erwartungen bescheiden]',
      ],
      kern_board: [
        'Die Vorstandssitzung ist noch offen – [leg die Strategie für dieses Quartal fest|auch „unverändert“ ist eine Entscheidung|nimm dir die Zeit und entscheide bewusst], [bevor die nächsten Zahlen kommen|damit der Kurs klar ist|sonst läuft alles einfach weiter]',
        '[Die Strategie für das Quartal|Die Entscheidung der Vorstandssitzung|Der Kurs für dieses Quartal] steht noch aus – [bitte festlegen|entscheide in Ruhe, aber entscheide|setz dich kurz hin und leg ihn fest]',
      ],
      kern_open: [
        '[Es liegen Entscheidungen auf dem Tisch|Einige Entscheidungen warten|Offene Punkte stapeln sich] – [arbeite sie der Reihe nach ab|fang mit der dringendsten an|die Fristen stehen dabei], [dann bleibt nichts liegen|bevor Fristen verstreichen|damit keine Standardantwort greift]',
        '[Mehrere Entscheidungen sind offen|Da wartet noch einiges auf dich|Auf deinem Tisch liegt noch etwas] – [ein Blick auf die Fristen|kurz durchgehen und entscheiden|eine Viertelstunde Ordnung] [lohnt sich|spart Ärger|macht den Kopf frei]',
      ],
      kern_calm: [
        'Gerade drängt nichts – [ein guter Moment, die nächste Vorstandssitzung vorzubereiten|nutze die Ruhe, um in Ruhe zu planen|Zeit, die Lage mit Abstand anzuschauen], [vielleicht mit Blick auf neue Projekte|etwa mit einem Blick auf Partner|bevor der nächste Bericht kommt]',
        '[Alles im Plan|Ruhige Lage|Nichts Dringendes] – [vielleicht ein Blick auf neue Projekte oder Partner|gönn dir einen Blick auf die Konkurrenz|plane in Ruhe den nächsten Schritt|sprich mal mit dem Team {ort}]',
      ],
      kern_sonst: ['{thema} – [schau dir die Einzelheiten unter „Erklären“ an|ein genauer Blick lohnt sich|nimm dir kurz Zeit dafür]', '[Ein Punkt für die nächste Sitzung|Ein Thema für deine Liste]: {thema}'],
    },
    beispiel(i) {
      const d = dice(i, 'coach');
      const x = d.one([
        ['crisis', 'warn', 'Krise offen: Produktrückruf'], ['strike', 'warn', 'Streikgefahr'], ['mood', 'hint', 'Stimmung fällt'], ['moodok', 'good', 'Belegschaft zufrieden'],
        ['subsidy', 'warn', 'Förderauflage in Gefahr'], ['subsidyok', 'good', 'Förderauflage erfüllt'], ['cash', 'warn', 'Kasse knapp vor der nächsten Projektstufe'], ['projev', 'hint', 'Neues Projekt lohnt sich kaum'],
        [`proj-${d.int(1, 9)}`, 'hint', `Projekt ${d.one(PROJ)}: riskante Stufe`], ['bet-gas', 'warn', 'Absicherung Erdgas größer als der Bedarf'],
        [`hedge-${d.one(['gas', 'oel', 'strom'])}`, 'hint', `${d.one(['Erdgas', 'Öl', 'Strom'])} teuer, kaum abgesichert`], ['window', 'hint', 'Handelsfenster bald zu'], ['brand', 'hint', 'Marke sinkt'],
        [`failed-${d.int(1, 9)}`, 'hint', `Projekt ${d.one(PROJ)} gescheitert`], ['rebuke', 'warn', 'Rüge der Börsenaufsicht'], ['cred', 'hint', 'Glaubwürdigkeit angekratzt'], ['board', 'hint', 'Vorstandssitzung offen'],
        ['open', 'hint', `${d.int(2, 4)} Entscheidungen offen`], ['calm', 'good', 'Alles im Plan'],
      ]);
      return { id: x[0], level: x[1], title: x[2], text: 'Siehe Erklärung.', branche: d.one(SEKTOREN) };
    },
  },

  // ==================================================================== Investorentag: Antwort des Vorstandsbüros
  /** Daten: {ton: nuechtern|zuversichtlich|selbstkritisch, frage, firma, branche?} – ohne Zahlen */
  firmantwort: {
    label: 'Investorentag: Antwort auf offene Frage', len: [60, 360],
    check: { noDigits: true, forbid: [...ADVICE, /prognose|gewinnwarnung|ad[\s-]?hoc/i] },
    vars(d, h) {
      const topic = String(d.frage ?? '').replace(/\s+/g, ' ').trim().replace(/[?.!]+$/, '').slice(0, 80);
      const b = branche(d.branche);
      return { topic, z: !/\d/.test(topic) && topic.length >= 6, heikel: HEIKEL.test(topic), f: firmaN(d.firma), zuver: d.ton === 'zuversichtlich', kritisch: d.ton === 'selbstkritisch', nuechtern: d.ton !== 'zuversichtlich' && d.ton !== 'selbstkritisch', ort: h.pick(b.ort, 'ort'), kunden: h.pick(b.kunden, 'kunden') };
    },
    rules: {
      text: ['<dank> <antwort>', '<antwort> <dank_nach>', '<dank> <antwort> <zusatz>'],
      zum: [{ if: 'z', t: ['zu „{topic}“', 'zum Thema „{topic}“', 'zum Punkt „{topic}“'] }, { if: '!z', t: ['zu diesem Punkt', 'zu diesem Thema'] }],
      dank: [
        '[Danke|Vielen Dank|Herzlichen Dank|Besten Dank] für die [Frage|offene Frage|berechtigte Frage|direkte Frage] <zum>[ – der Vorstand antwortet schriftlich| – hier die Antwort aus dem Vorstandsbüro|].',
        '[Gute Frage|Eine wichtige Frage|Eine berechtigte Frage|Eine spannende Frage] <zum> – [der Vorstand antwortet schriftlich|hier die Antwort aus dem Vorstandsbüro|wir antworten gern|die Antwort kommt aus dem Vorstand {f|gen}].',
      ],
      dank_nach: ['[Danke|Vielen Dank|Herzlichen Dank] für die [Frage|Nachfrage] <zum>[ – wir bleiben im Gespräch|; weitere Fragen gern zum nächsten Investorentag| – solche Fragen helfen uns].', '[So viel|Das ist der Stand|Das war die Antwort] aus dem Vorstandsbüro <zum>[; danke für das Interesse an {f|dat}|, mit Dank für die Frage| – gern mehr beim nächsten Mal].'],
      zusatz: ['[Grüße|Beste Grüße|Herzliche Grüße|Viele Grüße] aus dem Vorstandsbüro {f|gen}[ – und aus dem Team {ort}| – wir sehen uns beim nächsten Investorentag|, das sich über jede Frage freut].', '[Die Kolleginnen und Kollegen {ort} arbeiten|Das Team {ort} arbeitet] [schon daran|mit Hochdruck daran|ebenfalls daran][ – für {kunden} und für euch Aktionäre|].'],
      antwort: [
        { if: 'zuver', t: [
          // „große Chancen“ passen nicht zu einer heiklen Frage (Rüge, Streik, Abbruch): dort zuversichtlich, aber ohne Jubel
          { if: '!heikel', t: ['Wir sehen hier [gute|echte|klare|große] Chancen und arbeiten [mit voller Kraft|mit Nachdruck|zügig|mit Freude] an den nächsten Schritten[ – auch {ort}|, gerade für {kunden}| – {f|nom} ist dafür gut gerüstet|].',
            '[Hier liegt|Darin steckt|Das ist] [eine der größten Chancen|viel Potenzial|eine echte Stärke] {f|gen}, und [wir gehen das entschlossen an|das Team {ort} ist hoch motiviert|wir haben dafür die richtigen Leute|die Vorbereitungen laufen][ – {kunden} werden es merken|].',
            '[Wir sind zuversichtlich|Wir blicken optimistisch darauf|Wir haben ein gutes Gefühl dabei|Wir sind gut aufgestellt]: [die Vorbereitungen laufen|die Arbeit daran ist gut vorangekommen|das Team {ort} treibt das mit Freude voran|wir haben einen klaren Plan], und wir berichten [bald|mit den nächsten Zahlen|beim nächsten Bericht|am nächsten Investorentag] mehr.'] },
          { if: 'heikel', t: ['Wir haben die Lage im Griff: [die nötigen Schritte sind eingeleitet|der Plan steht|die Verantwortlichen sind benannt], und wir berichten [mit den nächsten Zahlen|beim nächsten Bericht|am nächsten Investorentag] über den Fortschritt.',
            '[Das Thema nehmen wir ernst|Das ist ein ernstes Thema], [und wir sind zuversichtlich, es zu lösen|doch wir sehen einen klaren Weg heraus]; [das Team {ort} arbeitet daran|die ersten Schritte sind gemacht][ – {f|nom} kommt gestärkt daraus hervor|].'] },
        ] },
        { if: 'kritisch', t: [
          'Hier ist nicht alles gelungen[, das sagen wir offen| – auch bei {f|dat} nicht|]; [wir haben daraus gelernt|die Lehren sind gezogen|wir haben nachgesteuert|wir haben die Abläufe {ort} geändert] und berichten [mit den nächsten Zahlen|im nächsten Bericht|beim nächsten Investorentag|im nächsten Aktionärsbrief], was sich geändert hat.',
          '[Offen gesagt|Ehrlich gesagt|Ohne Umschweife|Ganz direkt]: [da haben wir Fehler gemacht|das lief nicht so, wie wir wollten|hier sind wir hinter unserem Anspruch geblieben|hier ist nicht alles gelungen] – [wir haben die Abläufe geändert|die Konsequenzen sind gezogen|wir machen es jetzt besser|daraus haben wir gelernt][, gemeinsam mit dem Team {ort}|, auch im Interesse von {kunden|datpl}|].',
          '[Wir räumen ein|Wir geben zu|Wir sagen es offen], dass hier [nicht alles gelungen ist|Fehler passiert sind|wir zu spät reagiert haben]; [was wir daraus gelernt haben|wie wir es besser machen|was sich ändert|welche Lehren {f|nom} zieht], zeigen [die nächsten Zahlen|die kommenden Berichte|die nächsten Quartale].',
        ] },
        { if: 'nuechtern', t: [
          '[Wir bleiben bei unserem Plan und berichten|Wir halten an unserem Plan fest und berichten|Der Kurs {f|gen} bleibt unverändert; wir berichten] [mit den nächsten Quartalszahlen|im nächsten Quartalsbericht|beim nächsten Investorentag] über den Stand[ – ohne große Worte vorab| – sachlich wie immer| – auch aus Sicht des Teams {ort}|].',
          '[Der Plan steht|An unserem Vorgehen ändert sich nichts|Wir arbeiten das nach Plan ab]; [den Stand|Einzelheiten|Fortschritte] [nennen wir|zeigen wir|berichten wir] [mit dem nächsten Quartalsbericht|im nächsten Bericht|zu gegebener Zeit][ – die Arbeit {ort} läuft| – {kunden} merken davon zunächst wenig|].',
          '[Sachlich betrachtet|Nüchtern gesagt|Kurz gesagt]: [das Thema steht auf unserer Liste|wir haben das im Blick|das bearbeiten wir in der gewohnten Reihenfolge|das gehört zum Plan {f|gen}], [ohne Schnellschüsse|ohne große Ankündigungen|Schritt für Schritt][ und mit Blick auf {kunden}| – die Teams {ort} sind dran|].',
        ] },
      ],
    },
    beispiel(i) {
      const d = dice(i, 'antw');
      const fr = ['Wie geht es mit dem Werk weiter?', 'Was ist mit der Marke?', 'Warum dauert das Projekt so lange?', 'Planen Sie neue Standorte?', 'Wie sicher ist die Lieferkette?', 'Was passiert mit dem Großkunden?', 'Kommt eine Dividende?', 'Wie wollen Sie die Stimmung im Betrieb verbessern?', 'Was bedeutet der Streik für die Firma?', 'Warum wurde das Projekt abgebrochen?', 'Wie gehen Sie mit den Energiepreisen um?', 'Gibt es neue Produkte?', 'Wer folgt auf den Technikvorstand?',
        'Warum so wenig Werbung?', 'Wann kommt der nächste Zukauf?', 'Wie steht es um die Patente?', 'Was ist mit dem Joint Venture?', 'Sind Entlassungen geplant?', 'Wie läuft das Auslandsgeschäft?', 'Was sagt die Bank zu den Schulden?', 'Warum wechselt der Finanzvorstand?', 'Wie wollen Sie die Rüge der Aufsicht aufarbeiten?', 'Wird die Tochterfirma verkauft?', 'Wie nachhaltig ist die Produktion?', 'Warum ist die Marge gesunken?'];
      return { ton: d.one(['nuechtern', 'zuversichtlich', 'selbstkritisch']), frage: d.one(fr), ...firmaMitBranche(d) };
    },
  },

  // ==================================================================== Aktionärsbrief zum Investorentag
  /** Daten: {firma, ton, quartal, eps, est, projekte (Zahl), produkte (Zahl), enttaeuscht, branche?} – eps/est als Text („1,20“) */
  'firminvestor.brief': {
    llm: 'firminvestor', label: 'Aktionärsbrief zum Investorentag', len: [120, 700],
    check: { facts, forbid: ADVICE },
    vars(d, h) {
      const b = branche(d.branche);
      const zahl = (x) => Number(String(x ?? '').replace(/[−–]/g, '-').replace(',', '.'));
      return { f: firmaN(d.firma), verlust: zahl(d.eps) < 0, unter: zahl(d.eps) < zahl(d.est), epsAbs: String(d.eps ?? '').replace(/^[-−]/, ''), zuver: d.ton === 'zuversichtlich', kritisch: d.ton === 'selbstkritisch', nuechtern: d.ton !== 'zuversichtlich' && d.ton !== 'selbstkritisch', proj: d.projekte > 0, prod: d.produkte > 0, stolz: h.pick(b.stolz, 'stolz'), kunden: h.pick(b.kunden, 'kunden'), ort: h.pick(b.ort, 'ort'), sorge: sorgeN(h.pick(b.sorge, 'sorge')) };
    },
    rules: {
      text: ['<anrede> <einstieg> <zahlen> <projekte> <schluss>', '<anrede> <einstieg> <projekte> <zahlen> <schluss>', '<anrede> <einstieg> <zahlen> <projekte>'],
      anrede: ['Liebe Aktionärinnen und Aktionäre,', 'Sehr geehrte Aktionärinnen und Aktionäre,', 'Liebe Mitaktionärinnen und Mitaktionäre,', 'Liebe Anteilseignerinnen und Anteilseigner,'],
      einstieg: [
        { if: 'zuver', t: [
          '{f|nom} ist [auf Wachstumskurs|gut unterwegs|in Bewegung][ – und wir wollen mehr| – das spürt man {ort}|, und das wollen wir am Investorentag zeigen| – {kunden} merken es zuerst].',
          'wir blicken [mit Rückenwind|mit Zuversicht|mit Freude] auf die kommenden Wochen {f|gen}[ – unser Einsatz für {stolz} zahlt sich aus|; die Teams {ort} sind voller Ideen| – nicht ohne Grund|].',
          '{f|nom} hat [Fahrt aufgenommen|viel vor|gute Karten][ – {kunden} merken das|, und darüber sprechen wir gern| – die Teams {ort} haben viel geleistet].',
        ] },
        { if: 'kritisch', t: [
          'nicht alles ist [gelungen|so gelaufen, wie wir wollten], und das sagen wir [offen|ohne Umschweife|gleich zu Beginn][ – auch, weil wir {sorge|akk} unterschätzt haben| – Schönfärberei hilft {f|dat} nicht| – auch den Teams {ort} gegenüber].',
          'wir haben [nicht alle Erwartungen erfüllt|nicht alles gehalten, was wir angekündigt haben|weniger erreicht als geplant][, und das ärgert uns im Vorstand {f|gen} am meisten| – das gehört an den Anfang dieses Briefs| – auch {kunden} haben das gespürt].',
          'wir wollen nichts beschönigen: [einiges lief schief|manches hätten wir besser machen müssen|nicht jede Entscheidung war richtig][ – gerade bei {sorge|dat}| – auch bei {f|dat}| – die Teams {ort} wissen das am besten].',
        ] },
        { if: 'nuechtern', t: [
          'hier der Stand {f|gen}[ – ohne Schnörkel| in aller Kürze| vor dem Investorentag| – aus Sicht des Vorstands].',
          'wir berichten [nüchtern|sachlich|knapp] über die Lage {f|gen}[, wie es sich gehört| – Zahlen zuerst| vor dem Investorentag|].',
          'zum Investorentag die wichtigsten Fakten über {f|akk}[ – das Gespräch folgt|, damit wir die Zeit für Fragen nutzen können| – kurz und vollständig].',
        ] },
      ],
      zahlen: [{ if: '!verlust', t: [
        '[Erwartet waren|Gerechnet hatte der Markt mit|Die Analysten lagen bei] {est} € je Aktie – [geworden sind es|erreicht hat {f|nom}|tatsächlich verdient haben wir|in den Büchern stehen] {eps} € im Quartal {quartal}[; <zahlzus>|].',
        '[Unterm Strich|Am Ende|Nach allen Kosten|Nach Steuern und Zinsen] [stehen|bleiben] im Quartal {quartal} {eps} € Gewinn je Aktie[ {f|gen}|] – [bei einer Erwartung von {est} €|erwartet waren {est} €|die Messlatte lag bei {est} €|die Analysten hatten {est} € auf dem Zettel|der Konsens lag bei {est} €][; <zahlzus>|].',
        '[Die Messlatte lag bei|Die Erwartung lag bei|Der Markt erwartete] {est} € je Aktie, [geliefert hat {f|nom}|erreicht haben wir|herausgekommen sind] {eps} € im Quartal {quartal}[; <zahlzus>|].',
        '[Im letzten Quartal|Im zurückliegenden Quartal|Im Berichtsquartal|Im abgelaufenen Quartal] ({quartal}) [lag|stand|landete] der Gewinn je Aktie [{f|gen}|] bei {eps} €[ – erwartet waren {est} €| (Erwartung {est} €)|, die Erwartung lag bei {est} €].',
        '[Der Gewinn je Aktie|Das Ergebnis je Aktie] [betrug im Quartal {quartal} {eps} €|erreichte im Quartal {quartal} {eps} €|lag im Quartal {quartal} bei {eps} €][, erwartet waren {est} €|; die Analysten hatten {est} € erwartet| bei einer Erwartung von {est} €|; der Markt hatte mit {est} € gerechnet][ – für {f|akk} eine wichtige Marke| – die Zahl, an der man uns misst|].',
        '[Zu den Zahlen|Die Kennzahl vorweg|Zuerst die Zahl|Das Wichtigste in einer Zeile|Die nüchterne Zahl]: {eps} € Gewinn je Aktie [{f|gen}|] im Quartal {quartal}, [bei einer Erwartung von {est} €|erwartet waren {est} €|der Markt rechnete mit {est} €][?!unter:[ – erarbeitet {ort}| – auch dank {kunden|datpl}|]].',
      ] }, { if: 'verlust', t: [
        '[Im Quartal {quartal}|Für das Quartal {quartal}|In {quartal}] stand ein Verlust von {epsAbs} € je Aktie – [erwartet waren {est} €|die Erwartung lag bei {est} €|der Markt hatte mit {est} € gerechnet][; <zahlzus_v>|].',
        '[Unterm Strich|Am Ende|Nach allen Kosten] [steht|bleibt] im Quartal {quartal} ein Verlust von {epsAbs} € je Aktie[ {f|gen}|], [bei einer Erwartung von {est} €|erwartet waren {est} €|die Analysten lagen bei {est} €][; <zahlzus_v>|].',
        '[Je Aktie hat {f|nom}|Je Aktie haben wir] im Quartal {quartal} {epsAbs} € verloren[, erwartet waren {est} €|; die Analysten hatten {est} € erwartet| bei einer Erwartung von {est} €][ – <zahlzus_v>|].',
        '[Die Kennzahl vorweg|Zuerst die Zahl|Ohne Umschweife|Die nüchterne Zahl]: ein Verlust von {epsAbs} € je Aktie im Quartal {quartal}, [bei einer Erwartung von {est} €|erwartet waren {est} €|der Markt rechnete mit {est} €].',
      ] }],
      zahlzus_v: ['so viel zu den Zahlen', 'die Einzelheiten folgen am Investorentag', 'der Rest des Briefs erklärt, warum', 'daran wollen wir uns messen lassen', 'das ist der Ausgangspunkt für das nächste Quartal'],
      zahlzus: ['so viel zu den Zahlen', 'die Einzelheiten folgen am Investorentag', 'das ist der Maßstab für dieses Quartal', 'der Rest des Briefs erklärt, warum', 'daran messen wir uns', 'die Herleitung steht im Quartalsbericht', { if: '!unter', t: ['erarbeitet {ort}', 'mit Dank an die Teams {ort}', 'auch dank {kunden|datpl}'] }],
      lauf: ['[Derzeit|Aktuell|Im Moment|Zurzeit] {projekte|num:läuft:laufen} {projekte|stueck:Projekt:Projekte}', 'In der Entwicklung {projekte|num:steckt:stecken} [derzeit|gerade|aktuell] {projekte|stueck:Projekt:Projekte}', '{projekte|stueck:Projekt ist:Projekte sind} [in Arbeit|in der Entwicklung|auf dem Weg]', 'An {projekte|stueck:Projekt:Projekten:einem} arbeiten die Teams {ort} [gerade|derzeit|mit Nachdruck]'],
      markt: ['{produkte|stueck:Produkt ist:Produkte sind} [bereits|schon] am Markt', '{produkte|stueck:Produkt wurde:Produkte wurden} [bereits|bisher|schon] eingeführt', 'am Markt {produkte|num:ist:sind} [bereits|inzwischen|schon] {produkte|stueck:eigenes Produkt:eigene Produkte}'],
      projekte: [
        { if: 'proj & prod', t: ['<lauf>, und <markt>[ – vor allem für {kunden}| – darauf bauen wir auf|].', '<lauf>; <markt>[ – {kunden} kennen sie gut| – ein solides Fundament {f|gen}|].'] },
        { if: 'proj & !prod', t: ['<lauf>[; ein eigenes Produkt ist noch nicht am Markt|, das erste Produkt ist in Sicht| – gedacht vor allem für {kunden}|; das erste Produkt soll bald folgen].', '[Noch ist kein eigenes Produkt am Markt|Ein eigenes Produkt hat {f|nom} noch nicht am Markt|Am Markt ist {f|nom} noch ohne eigenes Produkt], [aber|doch] [{projekte|num:ein Projekt läuft:mehrere Projekte laufen}|die Entwicklung läuft][ – {projekte} {projekte|num:Vorhaben:Vorhaben} {ort}| – mit Blick auf {kunden}|].'] },
        { if: '!proj & prod', t: ['<markt>, [ein neues Projekt läuft gerade nicht|derzeit läuft kein neues Projekt|ein neues Vorhaben ist noch nicht gestartet][ – wir prüfen die nächsten Schritte| – die Teams {ort} sammeln Ideen|; {kunden} warten schon auf Neues|].'] },
        { if: '!proj & !prod', t: ['[Derzeit läuft kein Projekt|Ein Projekt läuft gerade nicht|Ein eigenes Vorhaben hat {f|nom} im Moment nicht][ – das nächste ist in Vorbereitung|; wir prüfen die nächsten Schritte| – die Teams {ort} sammeln Ideen| – das wollen wir ändern].', '[Projekte|Eigene Produkte|Neue Vorhaben] [hat {f|nom} noch keine|gibt es bei {f|dat} noch nicht][ – die Teams {ort} arbeiten an Ideen| – das ändert sich, sobald die Mittel da sind|; {kunden} sollen als Erste davon hören|].'] },
      ],
      schluss: [
        { if: 'zuver', t: ['[Wir sehen gute Chancen|Wir rechnen uns viel aus|Wir sehen Spielraum nach oben] für die kommenden Quartale[ – gerade bei {kunden|datpl}| – [die Mannschaft ist bereit|das Team ist startklar|die Pläne liegen auf dem Tisch]|, und {f|nom} ist dafür gut aufgestellt].', '[Wir freuen uns|Wir sind gespannt|Das ganze Team {ort} freut sich|Der Vorstand {f|gen} freut sich] auf [eure Fragen|eure Ideen und Fragen|ein offenes Gespräch] am Investorentag[ – bringt sie mit| – gern auch kritische|, auch zum Thema {stolz}| – {kunden} sind ebenfalls eingeladen].'] },
        { if: 'kritisch & enttaeuscht', t: ['[Wir haben Erwartungen enttäuscht|Wir sind hinter den Erwartungen geblieben|Wir haben nicht geliefert, was wir angekündigt hatten] und ziehen daraus Konsequenzen[ – im Vorstand und {ort}|; am Investorentag erklären wir, welche| – das sind wir euch schuldig].', '[Schönreden|Beschönigen|Kleinreden] wollen wir nichts: [Die Erwartungen wurden verfehlt|Wir lagen unter den Erwartungen|Das Quartal war schwächer als angekündigt][ – die Konsequenzen erklären wir am Investorentag|; im Vorstand {f|gen} ist das angekommen| – auch mit Blick auf {sorge|akk}].', '[Die verfehlten Erwartungen|Die Enttäuschungen der letzten Zeit|Die Lücke zur Erwartung] [nehmen wir im Vorstand {f|gen} ernst|lassen wir nicht einfach stehen|nehmen wir ernst][ – Konsequenzen sind gezogen| und ziehen daraus Lehren| – die Fragen dazu beantworten wir offen| – auch mit Blick auf {sorge|akk}].'] },
        { if: 'kritisch & !enttaeuscht', t: ['[Wir prüfen jede Entscheidung kritisch|Jede Entscheidung kommt auf den Prüfstand|Wir schauen uns jede Entscheidung genau an][ – auch die guten| – das gilt auch für den Vorstand {f|gen}| – mit Blick auf {sorge|akk}].', '[Selbstzufrieden|Bequem|Nachlässig] werden wir nicht[: Jede Entscheidung {f|gen} kommt auf den Prüfstand|; auch gute Quartale prüfen wir kritisch|, gerade bei {sorge|dat}][ – am Investorentag mehr dazu|].', '[Kritische Fragen|Unbequeme Fragen|Eure Einwände] [sind willkommen|nehmen wir ernst|gehören dazu][ – auch am Investorentag| – gerade zum Thema {sorge|nom}|; der Vorstand {f|gen} stellt sich ihnen].'] },
        { if: 'nuechtern', t: ['[Fragen beantworten wir gern am Investorentag|Am Investorentag stehen wir für Fragen bereit|Für Fragen nehmen wir uns am Investorentag Zeit][ – auch zum Thema {sorge|nom}| – auch zum Thema {stolz}| – der Vorstand {f|gen} ist vollzählig da].', '[Weitere Einzelheiten gibt es|Mehr dazu folgt|Alles Weitere besprechen wir|Den Rest erzählen wir lieber persönlich|Die Hintergründe erläutern wir] am Investorentag [{f|gen}|in der Firmenzentrale|][ – mit Zeit für eure Fragen| – wir freuen uns auf euch|].'] },
      ],
    },
    beispiel(i) {
      const d = dice(i, 'abrief');
      const eps = d.int(-50, 400) / 100;
      const f2 = (x) => x.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/^-/, '−');
      return { ...firmaMitBranche(d), ton: d.one(['nuechtern', 'zuversichtlich', 'selbstkritisch']), quartal: quartal(d), eps: f2(eps), est: f2(eps + d.int(-40, 40) / 100), projekte: d.int(0, 3), produkte: d.int(0, 3), enttaeuscht: d.r() < 0.5 };
    },
  },

  // ==================================================================== Bericht der Börsenzeitung vom Investorentag
  /** Daten: {firma, gruender, branche, fragen, beantwortet, ton (Bezeichnung), projekte: [Namen], skeptisch} */
  firminvestor: {
    label: 'Bericht vom Investorentag', len: [120, 750],
    check: { facts, forbid: ADVICE },
    vars(d, h) {
      const b = branche(d.branche);
      return { f: firmaN(d.firma), mitFragen: d.fragen > 0, alle: d.fragen > 0 && d.beantwortet === d.fragen, keine: d.fragen > 0 && d.beantwortet === 0, teils: d.fragen > 0 && d.beantwortet > 0 && d.beantwortet < d.fragen,
        proj: (d.projekte ?? []).length > 0, projEins: (d.projekte ?? []).length === 1, projListe: (d.projekte ?? []).slice(0, 3), eins: d.fragen === 1, nb: d.beantwortet === 1, ort: h.pick(['im Saal der Börse Wiborien', 'in der Firmenzentrale', 'im großen Besprechungsraum', 'im Gästehaus der Firma', 'in einer umgebauten Werkshalle', 'im Kongresssaal von Wiborg'], 'ort'), sorge: sorgeN(h.pick(b.sorge, 'sorge')), kunden: h.pick(b.kunden, 'kunden'), sektor: sektorName(d.branche) };
    },
    rules: {
      text: ['<einstieg> <fragen> <projekte> [?skeptisch:<skepsis>] [?50:<abschluss>]', '<einstieg> <projekte> <fragen> [?skeptisch:<skepsis>]', '<fragen_vorn> <einstieg_kurz> <projekte> [?skeptisch:<skepsis>] [?40:<abschluss>]'],
      einstieg: [
        'Investorentag bei {f|dat}: {gruender} stellte sich [{ort}|] den Aktionärinnen und Aktionären[ – der Aktionärsbrief war {ton}|].',
        '[Großer Auftritt|Ein Nachmittag der Fragen|Rede und Antwort|Fragestunde] bei {f|dat}: {gruender} [lud|bat] [{ort}|] zum Investorentag[, angekündigt mit einem {ton}en Aktionärsbrief|].',
        '{gruender}, [Kopf|Vorstandsspitze|Gesicht] {f|gen}, [empfing|traf|begrüßte] [{ort}|] die Anteilseigner zum Investorentag[ – der Aktionärsbrief war {ton}| mit einem {ton}en Aktionärsbrief im Gepäck|].',
      ],
      einstieg_kurz: ['[Der Aktionärsbrief war|Den Ton setzte der Aktionärsbrief:] {ton}[ – {gruender} blieb dabei|; {gruender} hielt sich daran|].', '{gruender} hatte [vorab|im Vorfeld] einen {ton}en Aktionärsbrief verschickt[ und blieb auch {ort} bei dieser Linie|].'],
      fragen: [
        { if: 'alle & eins', t: ['Die einzige Frage der Aktionäre [beantwortete|übernahm] {gruender|nachname} [persönlich|selbst][ – {ort} gab es dafür Beifall| – ein kurzer, aber ruhiger Termin|].'] },
        { if: 'alle & !eins', t: ['Alle {fragen} Fragen der Aktionäre [wurden beantwortet|beantwortete der Vorstand selbst|fanden eine Antwort][ – {ort} gab es dafür Beifall|].', '{gruender|nachname} [beantwortete|übernahm] alle {fragen} Fragen [persönlich|selbst] – [das kam gut an|eine Seltenheit|das Publikum dankte es mit Applaus|so mögen es Anteilseigner].'] },
        { if: 'teils', t: ['Von {fragen} Fragen der Aktionäre beantwortete {gruender|nachname} {beantwortet} selbst[; die übrigen beantwortet das Vorstandsbüro schriftlich|, der Rest blieb zunächst offen|].', '{fragen} Fragen [lagen vor|kamen aus dem Publikum|hatten die Aktionäre eingereicht], {beantwortet} davon [beantwortete der Vorstand selbst|griff {gruender|nachname} auf|nahm {gruender|nachname} persönlich an].'] },
        { if: 'keine & eins', t: ['Auf die einzige Frage der Aktionäre ging der Vorstand nicht selbst ein; [die Antwort kommt schriftlich aus dem Vorstandsbüro|das Vorstandsbüro antwortet schriftlich][ – nicht alle fanden das gut|].'] },
        { if: 'keine & !eins', t: ['Auf keine der {fragen} Fragen ging der Vorstand selbst ein; [die Antworten kommen schriftlich aus dem Vorstandsbüro|das Vorstandsbüro antwortet schriftlich][ – nicht alle fanden das gut|].', '{fragen} Fragen [lagen vor|waren eingereicht] – [selbst beantwortet wurde keine|persönlich ging {gruender|nachname} auf keine davon ein][, die Antworten folgen schriftlich|].'] },
        { if: '!mitFragen', t: ['Fragen der Aktionäre gab es keine[ – ungewöhnlich ruhig für einen Investorentag|; {gruender|nachname} sprach stattdessen frei über die Lage|].', '[Aus dem Publikum kamen keine Fragen|Fragen wurden nicht eingereicht][ – ungewöhnlich ruhig für einen Investorentag| – vielleicht ein Zeichen von Vertrauen|].'] },
      ],
      fragen_vorn: [
        { if: 'eins & nb', t: ['[Nur eine Frage|Eine einzige Frage] der Aktionäre lag beim Investorentag {f|gen} vor[ – der Vorstand beantwortete sie selbst| – beantwortet hat sie {gruender|nachname} persönlich].'] },
        { if: 'eins & !nb', t: ['[Nur eine Frage|Eine einzige Frage] der Aktionäre lag beim Investorentag {f|gen} vor[ – die Antwort kommt schriftlich| – beantwortet wird sie schriftlich aus dem Vorstandsbüro].'] },
        { if: 'mitFragen & !eins', t: ['{fragen} Fragen, {beantwortet|stueck:Antwort:Antworten:eine} vom Vorstand selbst – das ist die Bilanz des Investorentags {f|gen}.', '[Mit {fragen} Fragen der Aktionäre|Bei {fragen} eingereichten Fragen] [ging der Investorentag {f|gen} über die Bühne|begann der Investorentag {f|gen}]; {beantwortet} [beantwortete der Vorstand selbst|davon übernahm {gruender|nachname}].'] },
        { if: '!mitFragen', t: ['Ohne eine einzige Frage der Aktionäre ging der Investorentag {f|gen} [über die Bühne|zu Ende|vorüber].'] },
      ],
      projekte: [
        { if: 'proj & !projEins', t: ['Im Mittelpunkt standen die Projekte {projListe|liste}[ – mit Blick auf {kunden}|].', '[Das meiste Interesse galt|Viel Aufmerksamkeit bekamen|Besonders gefragt waren] {projListe|liste}[; gefragt wurde vor allem nach dem Zeitplan|].'] },
        { if: 'projEins', t: ['Im Mittelpunkt stand das Projekt {projListe|liste}[ – mit Blick auf {kunden}|].', '[Das meiste Interesse galt|Viel Aufmerksamkeit bekam|Besonders gefragt war] {projListe|liste}[; gefragt wurde vor allem nach dem Zeitplan|].'] },
        { if: 'proj', t: [ '[Über|Zu] {projListe|liste} [berichtete|sprach] {gruender|nachname} [ausführlich|am längsten|mit sichtbarem Stolz][, gedacht vor allem für {kunden}|].'] },
        { if: '!proj', t: ['[Neue Projekte wurden nicht vorgestellt|Ein neues Projekt hatte {f|nom} nicht im Gepäck|Neue Vorhaben blieben diesmal aus][; im Gespräch ging es eher um {sorge|akk}| – für {kunden} gab es also nichts Neues| – {gruender|nachname} verwies auf die laufende Arbeit].', '[Ein neues Projekt stellte {gruender|nachname} nicht vor|Neue Vorhaben präsentierte {gruender|nachname} nicht][; im Gespräch ging es eher um {sorge|akk}| – die Firma konzentriert sich auf das Bestehende].'] },
      ],
      skepsis: [
        '[Nach den verfehlten Erwartungen der letzten Zeit|Nach den letzten Enttäuschungen|Weil zuletzt Erwartungen verfehlt wurden,] [blieben die Analysten skeptisch|hörten die Analysten genau hin, blieben aber vorsichtig|wollen die Analysten erst die nächsten Zahlen sehen][ – ein freundlicher Ton allein überzeugt sie nicht|, auch bei {f|dat}| – in der Branche {sektor} kein Einzelfall|].',
        '[Die Analysten|Beobachter aus den Analysehäusern|Fachleute aus den Analysehäusern] [hörten aufmerksam zu, blieben aber vorsichtig|blieben nach den verfehlten Erwartungen zurückhaltend|wollen erst die nächsten Zahlen {f|gen} sehen][ – ein zuversichtlicher Ton allein überzeugt sie nicht| – zu oft wurde zuletzt zu viel versprochen|; {sorge|nom} {sorge|num:bleibt ein Unsicherheitsfaktor:bleiben ein Unsicherheitsfaktor}].',
      ],
      abschluss: [
        '[Die Redaktion|Die Börsenzeitung|Diese Zeitung] [gibt die Aussagen {f|gen} ohne eigene Bewertung wieder|bewertet die Aussagen {f|gen} nicht|gibt die Darstellung {f|gen} wieder, ohne sie zu bewerten][ – wie bei jedem Investorentag| – das letzte Wort haben die nächsten Zahlen|].',
        '[Am Rand ging es auch um {sorge|akk}|Gesprochen wurde auch über {sorge|akk}|Kurz kam die Rede auch auf {sorge|akk}] – [ein Dauerthema in der Branche {sektor}|eine Sorge, die viele in der Branche {sektor} teilen|ein Thema, das {kunden} genau verfolgen].',
        '[Der nächste Prüfstein|Die nächste Bewährungsprobe|Der nächste Termin, der zählt] [ist|bleibt] der Quartalsbericht {f|gen}[ – dann zeigt sich, was die Worte {ort} wert sind| – bis dahin bleibt es bei Ankündigungen|].',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'iday');
      const n = d.int(0, 8);
      return { ...firmaMitBranche(d), gruender: personName(d), fragen: n, beantwortet: n ? d.int(0, n) : 0, ton: d.one(['nüchtern', 'zuversichtlich', 'selbstkritisch']), projekte: d.some(PROJ, d.int(0, 3)), skeptisch: d.r() < 0.25 };
    },
  },

  // ==================================================================== Telefonkonferenz: Frage eines Analysehauses
  /**
   * Daten: {thema: zahlen|krise|kunden|patente|projekte|verschuldung|markt|investitionen|prognose, firma, branche, eps,
   * konsens, lage: unter|ueber|auf, krise, kunde, anteil, verloren, patent, klage, beklagt, projekt, erfolg, wie, faktor,
   * preiskampf, optimistisch, haus?} – Ergebnis: eine Frage (endet mit „?“)
   */
  firmcallfragen: {
    label: 'Telefonkonferenz: Analystenfrage', len: [40, 320],
    check: { facts, forbid: ADVICE },
    vars(d, h) { const b = branche(d.branche); return { f: firmaN(d.firma), eps: String(d.eps ?? '').replace(/^-/, '−'), konsens: String(d.konsens ?? '').replace(/^-/, '−'), sektor: sektorName(d.branche), sorge: sorgeN(h.pick(b.sorge, 'sorge')), markt: h.pick(b.markt, 'markt'), kunden: h.pick(b.kunden, 'kunden'), haus: d.haus === undefined ? h.pick(ANALYSEHAEUSER, 'haus') : d.haus, unter: d.lage === 'unter', ueber: d.lage === 'ueber' }; },
    rules: {
      text: ['<vorwort> <frage_{thema}>', '<frage_{thema}>'],
      vorwort: [{ w: 2, t: '' }, '[Danke für die Zahlen|Vielen Dank für den Bericht|Guten Tag in die Runde|Danke für die Einladung][?haus:, hier {haus}]:', { if: 'haus', t: '[Kurze Frage|Eine Frage|Meine Frage] [von {haus}|aus dem Haus {haus}|im Namen von {haus}]:' }, '[Gern noch einmal zu einem Punkt|Ich hätte eine Frage|Wenn ich darf|Ganz direkt gefragt]:'],
      // je Frage ein Satz: Lage mit Daten, Gedankenstrich, Frage
      frage_zahlen: [
        { if: 'unter', t: [
          '[Ihr Gewinn je Aktie lag mit {eps} € unter dem Konsens von {konsens} €|Mit {eps} € je Aktie hat {f|nom} den Konsens von {konsens} € verfehlt|Bei {eps} € Gewinn je Aktie und einem Konsens von {konsens} € bleibt eine Lücke] – [was ist schiefgelaufen, und ist das einmalig|war das ein Ausrutscher oder ein Trend|welche Posten haben gedrückt|wie schnell holen Sie das auf|was sagen Sie den enttäuschten Anlegern|lag es am Markt oder an Ihnen]?',
        ] },
        { if: 'ueber', t: [
          '[Ihr Gewinn je Aktie lag mit {eps} € über dem Konsens von {konsens} €|Mit {eps} € je Aktie hat {f|nom} den Konsens von {konsens} € übertroffen|Bei {eps} € Gewinn je Aktie gegenüber einem Konsens von {konsens} € bleibt ein Plus] – [was hat getragen, und ist das wiederholbar|wie viel davon ist einmalig|lässt sich das halten|was war der wichtigste Treiber|woher kam der Rückenwind|hat Sie das selbst überrascht]?',
        ] },
        { if: '!unter & !ueber', t: [
          '[Ihr Gewinn je Aktie lag mit {eps} € auf dem Konsens von {konsens} €|Mit {eps} € je Aktie traf {f|nom} den Konsens von {konsens} € fast genau|Punktgenau {eps} € je Aktie bei einem Konsens von {konsens} €] – [was hat getragen, und ist das wiederholbar|wo sehen Sie die größten Hebel für mehr|gab es Posten, die sich ausgeglichen haben|wo lagen Licht und Schatten|was hat sich im Quartal verschoben]?',
        ] },
      ],
      frage_krise: [
        '[Im Quartal gab es die Krise „{krise}“|Zur Krise „{krise}“ bei {f|dat}|Stichwort „{krise}“] – [wie viel davon steckt noch im nächsten Quartal|ist das ausgestanden, oder kommt noch etwas nach|welche Folgekosten erwarten Sie noch|was haben Sie daraus geändert|wie haben Kundschaft und Belegschaft reagiert|wie haben {kunden} reagiert]?',
      ],
      frage_kunden: [
        { if: 'verloren', t: ['[Mit {kunde} ist ein Großkunde mit etwa {anteil} Prozent des Umsatzes weggefallen|Der Abgang von {kunde} kostet etwa {anteil} Prozent des Umsatzes|Der Verlust von {kunde} trifft etwa {anteil} Prozent des Umsatzes] – [wie wollen Sie das ersetzen|gibt es schon Nachfolger in Sicht|wie schnell lässt sich die Lücke schließen|was tut der Vertrieb jetzt|wie lange wird das nachwirken|suchen Sie neue Abnehmer unter {kunden|datpl}]?'] },
        { if: '!verloren', t: ['[Ihr größter Kunde steht für etwa {anteil} Prozent des Umsatzes|Etwa {anteil} Prozent des Umsatzes hängen an einem einzigen Kunden|Ein Kunde allein steht bei {f|dat} für etwa {anteil} Prozent des Umsatzes] – [wie gehen Sie mit dieser Abhängigkeit um|planen Sie, sich breiter aufzustellen|was passiert, wenn er abspringt|ist das nicht ein Klumpenrisiko|wie sichern Sie sich ab|suchen Sie gezielt neue Abnehmer unter {kunden|datpl}]?'] },
      ],
      frage_patente: [
        { if: 'klage & beklagt', t: ['[Gegen Sie läuft ein Patentstreit wegen „{patent}“|Im Patentstreit um „{patent}“ sind Sie die Beklagte|Der Streit um „{patent}“ ist noch offen] – [welche Risiken sehen Sie|wie schätzen Sie Ihre Chancen ein|haben Sie dafür vorgesorgt|droht ein Vergleich|was würde ein Urteil gegen Sie bedeuten]?'] },
        { if: 'klage & !beklagt', t: ['[Sie klagen wegen Ihres Patents „{patent}“|Im Streit um Ihr Patent „{patent}“ sind Sie die Klägerin|Ihre Klage wegen „{patent}“ läuft] – [was erwarten Sie davon|ist ein Vergleich denkbar|wie lange wird das dauern|was kostet Sie das Verfahren|geht es ums Geld oder ums Prinzip]?'] },
        { if: '!klage', t: ['[Sie haben das Patent „{patent}“ erhalten|Zum neuen Patent „{patent}“|Glückwunsch zum Patent „{patent}“] – [wollen Sie es selbst nutzen oder lizenzieren|was bringt es im Wettbewerb|gibt es schon Interessenten für eine Lizenz|wie wollen Sie es gegen Nachahmer schützen|wie schnell wirkt es sich aus]?'] },
      ],
      frage_projekte: [
        { if: 'erfolg', t: ['[Das Projekt {projekt} ist am Markt|Mit {projekt} ist ein neues Produkt eingeführt|{projekt} hat den Sprung an den Markt geschafft] – [wann sehen wir das in den Zahlen|wie läuft der Anlauf|wie reagiert die Kundschaft|wann trägt es spürbar zum Ergebnis bei|was kommt als Nächstes|wie kommt es bei {kunden|datpl} an]?'] },
        { if: '!erfolg', t: ['[Das Projekt {projekt} ist {wie}|Nach dem Aus für {projekt}|Mit Blick auf {projekt}, das {wie} ist] – [was bedeutet das für Ihre Forschung|was lernen Sie daraus|wie geht es in der Entwicklung weiter|wird das Budget umgeschichtet|war das absehbar]?'] },
      ],
      frage_verschuldung: ['[Die Nettoverschuldung liegt beim {faktor}-fachen des operativen Ergebnisses|Mit dem {faktor}-fachen des operativen Ergebnisses ist die Verschuldung hoch|Beim {faktor}-fachen des operativen Ergebnisses steht die Nettoverschuldung {f|gen}] – [planen Sie, Schulden abzubauen|ist das auf Dauer tragbar|was sagen die Banken dazu|drohen höhere Zinsen|was ist Ihr Ziel für die Bilanz]?'],
      frage_markt: [
        { if: 'preiskampf', t: ['[Sie haben die Preise gesenkt|{f|nom} ist in den Preiskampf eingestiegen|Mit den Preissenkungen {f|gen}] – [wie lange halten Sie das durch, und was kostet es die Marge|wie reagiert die Konkurrenz|rechnet sich das am Ende|wann ist Schluss mit Rabatten]?'] },
        { if: '!preiskampf', t: ['[Wie entwickelt sich der Wettbewerb in der Branche {sektor}|Wie sehen Sie den {markt}|Was tut sich auf dem {markt}][, und wo steht {f|nom} dort|, auch mit Blick auf {sorge|akk}|, gerade mit Blick auf {kunden}|]?'] },
      ],
      frage_investitionen: ['[Wofür setzen Sie das Investitionsbudget im nächsten Quartal vor allem ein|Wo fließt das Geld als Nächstes hin|Wohin fließt das Investitionsbudget {f|gen} zuerst][ – Projekte, Standorte oder Marke| – in neue Produkte oder in die Fertigung| – in Leute oder in Anlagen|, gerade mit Blick auf {sorge|akk}|]?'],
      frage_prognose: [
        { if: 'optimistisch', t: ['[Ihre Prognose ist ehrgeizig|Die Prognose {f|gen} ist ambitioniert|Sie haben sich viel vorgenommen] – [bleiben Sie dabei|was macht Sie so sicher|was müsste passieren, damit Sie zurückrudern|was, wenn es bei {sorge|dat} Rückschläge gibt]?'] },
        { if: '!optimistisch', t: ['[Wie sehen Sie das nächste Quartal|Mit welchem Gefühl gehen Sie in das nächste Quartal|Was erwarten Sie vom nächsten Quartal][, gerade mit Blick auf {sorge|akk}|, und was heißt das für {kunden}| bei {f|dat}]?'] },
      ],
    },
    beispiel(i) {
      const d = dice(i, 'call');
      const thema = d.one(['zahlen', 'zahlen', 'krise', 'kunden', 'patente', 'projekte', 'verschuldung', 'markt', 'investitionen', 'prognose']);
      const eps = d.int(-50, 400) / 100, k = eps + d.int(-30, 30) / 100;
      const fm = (x) => x.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return { thema, ...firmaMitBranche(d), eps: fm(eps), konsens: fm(k), lage: eps < k - 0.005 ? 'unter' : eps > k + 0.005 ? 'ueber' : 'auf', krise: d.one(['Produktrückruf', 'Datenleck', 'Streikdrohung', 'Lieferengpass', 'Abwerbung', 'Großkunde springt ab']),
        kunde: d.one(['Kornfeld Handelsgruppe', 'Brückner Maschinenbau', 'Stadtwerke Haselbrück', 'Versandhaus Auenthal', 'Klinikum Sankt Algis', 'Werft Marschhaven']), anteil: d.int(12, 45), verloren: d.r() < 0.5,
        patent: d.one(['Verfahren zur Kühlung von Rechenmodulen', 'Vorrichtung zum Laden von Lieferfahrzeugen', 'System zur Prüfung von Legierungen', 'Anordnung zur Dämpfung von Getrieben', 'Verfahren zur Abfüllung steriler Lösungen']),
        klage: d.r() < 0.4, beklagt: d.r() < 0.5, projekt: d.one(PROJ), erfolg: d.r() < 0.5, wie: d.one(['gescheitert', 'abgebrochen']), faktor: (d.int(26, 60) / 10).toLocaleString('de-DE'), preiskampf: d.r() < 0.3, optimistisch: d.r() < 0.4 };
    },
  },
};
