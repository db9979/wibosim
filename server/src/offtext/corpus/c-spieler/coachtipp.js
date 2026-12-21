// Gebiet C – Börsencoach: Hinweise der Risikoübersicht (coachTipp.<art>) mit Titel, Kurztext (Feld kurz) und
// „Erklären“ (text). Je Art mehrere wirklich verschiedene Erklärungen: der Mechanismus dahinter, ein kurzes Rechenbeispiel
// mit den eigenen Zahlen, eine Faustregel zum Vergleich – und immer ein konkreter nächster Schritt zum Nachsehen.
// Die Fakten (Zahlen, Schwellen, Regeln) kommen fertig aus coach.js (tips) und bleiben in jeder Fassung gleich.
//
// coach.js rendert mit festem Startwert je Spieler, Tag und Hinweis (ctx.seed, ohne Gedächtnis): Beim Neuladen bleibt
// der Text stehen, am nächsten Tag oder bei anderen Zahlen darf er wechseln.
import { dice, FIRMEN, BRANCHEN, nf, sp, eur, seur } from './beispiele.js';
import { FORBID } from './forbid.js';
import { FR, schmuck } from './coachfrage.js';

const J = (x) => JSON.stringify(x);
const pT = (x, d = 1) => `${nf(x, d)} %`;

/** Bausteine aller Erklärungen */
const TB = {
  anfE: [
    'Worum es geht:', 'Der Hintergrund:', 'Was dahintersteckt:', 'Die Zahlen zuerst:', 'Der Reihe nach:', 'Schritt für Schritt:',
    'Genauer betrachtet:', 'Im Detail:', 'Zum Hinweis selbst:', 'Die Erklärung:', 'Damit du es einordnen kannst:', 'Ganz konkret:',
    'Zuerst die Fakten:', 'Aus deinem Depot:', 'So kommt der Hinweis zustande:', 'Warum ich darauf hinweise:', 'Mein Blick auf die Zahlen:',
    'Einmal ausführlich:', 'Die Lage in Zahlen:', 'Was ich sehe:',
    // zusammengesetzte Einstiege: viele verschiedene erste Wörter, damit Hinweise vieler Spieler nicht gleich beginnen
    '[Knapp|Nüchtern|Sachlich|Ganz kurz|In aller Kürze] [eingeordnet|zusammengefasst|gesagt|erklärt]:',
    '[Vorweg|Zunächst|Als Erstes|Zu Beginn] [die Lage|der Befund|das Wesentliche|die Ausgangslage|der Stand|die nackten Zahlen]:',
    '[Laut|Nach] [deiner Depotübersicht|deinen Depotdaten|der Depotansicht|deinem heutigen Stand]:',
    '[Heute|Diesmal|Gerade|Aktuell|Im Moment] [fällt auf|sticht heraus|zeigt sich|ist wichtig]:',
    '[Der Anlass|Der Grund] [für diesen Hinweis|für den Hinweis|für meine Nachricht]:',
    '[In Kürze|Knapp|Kurz] [zum Hintergrund|zur Lage|zu den Zahlen|zum Anlass]:',
    '[Was mir auffällt|Was mir aufgefallen ist|Was die Übersicht zeigt|Was deine Zahlen zeigen|Worauf ich hinaus will|Was dahinter steht]:',
    '[Mit|Anhand] [deinen eigenen Zahlen|deiner Übersicht|deiner Depotansicht|deiner Bilanz] [erklärt|gezeigt|nachgerechnet]:',
    '[Offen gesagt|Ehrlich gesagt|Unterm Strich|Auf den Punkt gebracht|Im Klartext|Ohne Umschweife]:',
    '[Ein Blick|Mein Blick|Der genaue Blick] [auf die Übersicht|in dein Depot|auf deine Zahlen|in die Depotansicht]:',
  ],
  // Einstieg der Erklärung: mit Auftakt (anfE) oder gleich mit dem ersten Satz – beides fest je Spieler, Tag und Hinweis
  einE: [{ t: '<anfE> <sEin>', w: 3 }, { t: '<sEin>', w: 2 }],
  schrittE: [{ t: '<pruefe> <pT><wann>.', w: 2 }, '<pT> – [[das wäre|das ist] [ein guter nächster Prüfpunkt|ein lohnender Blick|der nächste Schritt|eine offene Frage]|[das wäre|das ist|so lautet] mein Vorschlag zum Nachsehen|[das wäre|das ist] ein Punkt zum Nachsehen][ für die nächsten Tage| für heute| vor der nächsten Order| bei nächster Gelegenheit| für die kommende Woche|].'],
};

/** Erklärungen sind länger als Antworten: Einleitungen und Nachsätze etwas häufiger als bei coachFrage */
const dichter = (rules) => Object.fromEntries(Object.entries(rules).map(([k, alts]) => [k, Array.isArray(alts)
  ? alts.map((t) => (typeof t === 'string' ? t.replace('[?45:<', '[?60:<').replace('[?40:<vor>]', '[?50:<vor>]') : t)) : alts]));

/**
 * Hinweisart anlegen. o.rules: titel, kurz, sEin (erster Satz), weitere Satzregeln s…, pT (nächster Schritt);
 * o.text: Aufbau der Erklärung (Standard: Einstieg, zwei Blickwinkel, Schritt).
 */
function tipp(id, o) {
  return [`coachTipp.${id}`, {
    label: `Börsencoach: Hinweis – ${o.label}`, llm: 'coach', len: o.len ?? [120, 1400], felder: ['kurz'], titleMax: 120, fieldMax: { kurz: 320 },
    check: { facts: (d) => `${J(d)} WIBO-10`, forbid: FORBID },
    vars: o.vars ?? (() => ({})),
    rules: { ...FR, ...TB, ...dichter(schmuck({ ...o.rules, text: o.rules.text.map((t) => t.replace('<anfE> <sEin>', '<einE>')) }, ['sEin'])) },
    beispiel: (i) => o.beispiel(dice(i, `tipp-${id}`), i),
  }];
}

const liste = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} und ${a.at(-1)}`);

const ARTEN = [
  // ---------------------------------------------------------------- ausgelöster Stopp
  tipp('stopp', {
    label: 'ausgelöster Stopp', len: [120, 1700],
    vars: (d) => ({ ab: d.seite === 'sell' }),
    rules: {
      titel: ['{label} {symbol} hat ausgelöst', '{symbol}: {label} hat ausgelöst', 'Ausgelöst: {label} auf {symbol}', '{label} auf {symbol} ausgelöst'],
      kurz: ['[Der Kurs hat deinen Auslöser erreicht|Dein Auslöser wurde erreicht|Der Auslöser hat gegriffen]: {triggerT} ({fromPrevT} zum Vortagesschluss). {fill}', '[Bei|Mit] {triggerT} [hat dein Auslöser gegriffen|war die Schwelle erreicht|hat der Stopp ausgelöst] – {fromPrevT} zum Vortagesschluss. {fill}'],
      text: ['<anfE> <sEin>\n\n[~<sTag>|<sGrund>]\n\n<sMechMarket> [~<sMechPreis>|<sMechLimit>]\n\n[?tight:<sEng> <sEngRegel>\n\n][?back:<sZurueck> <sMechPreisStopp>\n\n]<schrittE>'],
      sEin: [
        'Dein {label} auf {nameT} war so eingestellt: [?ab:Abgabe][?!ab:Erwerb] von {qtyT} Stück, [sobald|wenn] der Kurs [?ab:auf oder unter][?!ab:auf oder über] {triggerT} [geht|kommt|steht][?trailT: ({trailT})|].',
        '[Eingestellt war|Hinterlegt war|Die Vorgabe lautete]: [?ab:Abgabe][?!ab:Erwerb] von {qtyT} Stück {symbol}, [sobald|wenn] der Kurs [?ab:auf oder unter][?!ab:auf oder über] {triggerT} [geht|kommt|steht][?trailT: ({trailT})|] – so [lautete dein {label}|sah dein {label} aus|war dein {label} eingestellt].',
        '[Für|Bei] {nameT} [lag|wartete|stand] ein {label} über {qtyT} Stück mit Auslöser {triggerT}[?trailT: ({trailT})|][ – und genau dieser Preis wurde erreicht|; dieser Preis ist erreicht worden|].',
        '[Gegriffen hat|Ausgelöst hat|Angesprungen ist] dein {label} auf {nameT}[?trailT: ({trailT})|] – [?ab:{qtyT} Stück sollten abgegeben werden][?!ab:{qtyT} Stück sollten gekauft werden], sobald der Kurs [?ab:auf oder unter][?!ab:auf oder über] {triggerT} geht.',
        '[Sobald|Wenn] {symbol} [?ab:auf oder unter][?!ab:auf oder über] {triggerT} [geht|kommt], [?ab:gibt][?!ab:erwirbt] dein {label} {qtyT} Stück[?ab: ab][?trailT: ({trailT})|] – [und genau das ist jetzt passiert|und diese Schwelle ist erreicht|und so ist es gekommen].',
        'Wie eingestellt, hat dein {label} auf {nameT} [ausgelöst|gegriffen] – [?ab:Abgabe][?!ab:Erwerb] von {qtyT} Stück ab {triggerT}[?trailT: ({trailT})|].',
      ],
      sTag: [
        '[Am Tag des Auslösens|An diesem Handelstag|Zum Zeitpunkt des Auslösens] [hatte {symbol}|zeigte {symbol}] [eine Bewegung von|eine Veränderung von] {fromPrevT}[ gegenüber dem Vortag| zum Vortagesschluss| verglichen mit {prevCloseT}].',
        '[Gegenüber dem Vortagesschluss|Verglichen mit dem Schlusskurs des Vortags|Vom Vortagesschluss aus] ({prevCloseT}) [stand der Kurs bei|lag die Bewegung bei|ging es um] {fromPrevT}[?tiefT:[, das Tagestief lag bei {tiefT}|; tiefster Kurs des Tages: {tiefT}|, im Tief bis {tiefT}]|].',
        '[Der Kurs lag|Am Tag des Auslösens lag der Kurs|An diesem Tag stand {symbol}] {fromPrevT} [gegenüber dem|unter dem|verglichen mit dem] Vortagesschluss von {prevCloseT}[?tiefT:[, das Tagestief bei {tiefT}| – zwischenzeitlich bis {tiefT}]|].',
        '[Die Tagesbewegung|Die Bewegung an diesem Tag|Der Tagesverlauf von {symbol}]: {fromPrevT} [zum|gegenüber dem|seit dem] Vortagesschluss ({prevCloseT})[?tiefT:[, Tagestief {tiefT}|, unten bei {tiefT}]|].',
      ],
      sGrund: [
        { if: 'cause', t: [
          '[Größter erkennbarer Treiber an diesem Tag|Den stärksten Anstoß gab an diesem Tag|Erkennbar bewegt hat den Kurs vor allem|Am meisten bewegt hat]: [das Thema |der Punkt |]{cause.label} ({cause.pctT}).',
          '[Die Kurschronik nennt als wichtigste Ursache|Ganz oben in der Ursachenliste steht|Als wichtigsten Grund führt die Chronik] [das Thema |]{cause.label}[ mit einem Anteil von {cause.pctT}| ({cause.pctT})|][ für diesen Tag| an diesem Tag|].',
        ] },
        { if: '!cause', t: [
          '[Einen einzelnen Auslöser wie eine Meldung gab es nicht|Eine besondere Meldung gab es nicht|Ein einzelnes Ereignis steckte nicht dahinter] – [es war der normale Handel und Orderfluss|Angebot und Nachfrage haben den Kurs bewegt|das war gewöhnlicher Handel][ an diesem Tag| im Orderbuch|].',
          '[Die Chronik nennt|Die Kurschronik zeigt|In der Ursachenliste steht] [keine einzelne Meldung|keinen besonderen Anlass|kein bestimmtes Ereignis][ – der Kurs hat sich im gewöhnlichen Handel bewegt|; es war schlicht Orderfluss|, also normales Auf und Ab].',
        ] },
      ],
      sMechMarket: [
        '[Aus deinem Stopp|Aus der wartenden Order|Aus dem {label}] [wurde im Moment des Auslösens|wurde beim Erreichen von {triggerT}|ist mit dem Auslöser] eine Market-Order[ – sie fragt nicht nach dem Preis| – und die nimmt den nächsten Preis|, die sofort ausgeführt werden will].',
        '[Der Auslöser|Die Schwelle von {triggerT}|Dein Auslösepreis] [ist kein garantierter Preis|ist kein Mindestpreis|legt nur den Startpunkt fest]: [er macht aus dem Stopp eine Market-Order|ab da handelt eine Market-Order|ab dort übernimmt eine Market-Order][ – mehr nicht| – der Preis ergibt sich im Buch|].',
        '[Zur Mechanik|Technisch gesehen|Entscheidend|Der Kern]: Ein Stop-Loss wird beim Erreichen des Auslösers zur Market-Order[ und geht sofort ins Orderbuch| und handelt sofort|].',
        '[Beim Auslösen|Im Moment des Auslösens|Sobald der Auslöser erreicht ist] [entsteht aus dem Stopp eine Market-Order|wird der Stopp zur Market-Order|geht eine Market-Order ins Buch][ – ganz automatisch|, ohne weiteres Zutun|].',
        '[Ein Stopp ist|Technisch ist ein Stopp|Im Kern ist ein Stopp] [eine schlafende Market-Order|eine wartende Market-Order|eine Market-Order auf Abruf]: [sie wird erst beim Auslöser aktiv|erst der Auslöser weckt sie|der Auslöser schaltet sie scharf].',
      ],
      sMechPreis: [
        '[Ausgeführt wird zum nächsten verfügbaren Preis|Sie handelt zum nächsten Preis im Orderbuch|Es zählt der nächste Preis im Buch][?slipT:, hier {slipT} vom Auslöser entfernt|][ – bei dünnem Buch auch schlechter als der Auslöser|; in hektischen Momenten auch unter dem Auslöser|].',
        '[Der Ausführungspreis|Der tatsächliche Preis|Der Preis, den du am Ende bekommst,] [kann vom Auslöser abweichen|muss nicht dem Auslöser entsprechen|liegt nicht immer beim Auslöser][?slipT: – hier {slipT}|][, vor allem bei schnellen Bewegungen|, gerade wenn das Buch dünn ist|].',
        '[Bei schnellen Bewegungen|In dünnen Orderbüchern|Wenn viele gleichzeitig handeln] [liegt die Ausführung|landet die Order] [auch mal|gelegentlich|manchmal] [schlechter als der Auslöser|unter dem Auslöser|ein Stück neben dem Auslöser][?slipT: ({slipT})|].',
      ],
      sMechLimit: [
        '[Ein Stop-Limit setzt eine Untergrenze|Mit einem Stop-Limit legst du einen Mindestpreis fest|Das Stop-Limit ist die Variante mit Mindestpreis][, kann dafür aber unausgeführt bleiben| – ohne Garantie auf Ausführung|; dann kann die Order allerdings offen bleiben].',
        '[Wer einen Mindestpreis braucht|Wer mehr auf den Preis als auf die Ausführung achtet|Wer nicht zu jedem Preis handeln will], [nimmt ein Stop-Limit|wählt ein Stop-Limit|greift zum Stop-Limit][ und riskiert, dass es liegen bleibt| – das bleibt aber womöglich offen|; das kann allerdings unausgeführt bleiben].',
        '[Die Alternative|Die Gegenvariante|Das Gegenstück] [ist|heißt] das Stop-Limit: [Mindestpreis ja, Ausführung nicht sicher|es handelt nur bis zu deinem Limit|es schützt den Preis, nicht die Ausführung][ – ein echter Zielkonflikt| – beides zugleich gibt es nicht|].',
      ],
      sEng: [
        'Dein Auslöser lag nur [etwa|rund|ungefähr] {distT} vom Vortagesschluss entfernt[; diese Aktie schwankt an einem normalen Tag um rund {dailyT}| – an einem normalen Tag schwankt {symbol} um rund {dailyT}|, bei einer üblichen Tagesschwankung von {dailyT}].',
        '[Der Abstand|Der Puffer|Der Weg] [zwischen Vortagesschluss und Auslöser|vom Vortagesschluss bis zum Auslöser] [betrug nur|war nur|lag bei nur] {distT}[, während {symbol} an normalen Tagen um {dailyT} schwankt| – die übliche Tagesschwankung liegt bei {dailyT}|; normal sind für diese Aktie etwa {dailyT} am Tag].',
      ],
      sEngRegel: [
        '[Je enger der Stopp|Je näher der Auslöser am Kurs|Je weniger Abstand], [desto öfter löst er aus|desto häufiger greift er|umso eher reicht ein Zucken][ – auch ohne echte Trendwende| – selbst an ruhigen Tagen|; das kostet jedes Mal Gebühren|].',
        '[So eng gesetzt, reicht schon normales Auf und Ab zum Auslösen|Ein so enger Stopp wird schon von gewöhnlichem Rauschen ausgelöst|Bei so wenig Abstand genügt gewöhnliches Rauschen][; bewährt hat sich oft ein Abstand vom Ein- bis Zweifachen der üblichen Tagesschwankung| – viele wählen mindestens das Ein- bis Zweifache der Tagesschwankung|].',
        '[Viele Spieler setzen|Im Spiel bewährt sich oft|Eine verbreitete Faustregel nennt] [mindestens das Ein- bis Zweifache der üblichen Tagesschwankung als Abstand|einen Abstand von ein bis zwei normalen Tagesschwankungen|etwas mehr Luft als eine normale Tagesschwankung][ – sonst löst schon Rauschen aus|, damit gewöhnliches Rauschen nicht auslöst|].',
      ],
      sZurueck: [
        '[Heute|Inzwischen|Mittlerweile] [notiert|steht|liegt] {symbol} [wieder |]bei {nowT}[ – {backT} gegenüber dem Auslöser|, also {backT} vom Auslöser entfernt| ({backT} zum Auslöser)][ – ärgerlich, aber kein Fehler des Stopps| – das kommt bei Stopps vor|].',
        '[Der Kurs steht inzwischen bei|Inzwischen notiert {symbol} bei|Aktuell liegt der Kurs bei] {nowT} und hat sich vom Auslöser wieder [?ab:erholt][?!ab:entfernt] ({backT}).',
        '[Seit dem Auslösen|Nach dem Auslösen|Seitdem] [ist der Kurs|hat sich {symbol}] [?ab:wieder auf {nowT} gestiegen][?!ab:wieder auf {nowT} gefallen] – [ein Abstand von|also|das sind] {backT} zum Auslöser.',
      ],
      sMechPreisStopp: [
        '[Das ist der Preis eines Stopps|So arbeitet ein Stopp|Das gehört zum Stopp dazu]: [Er schützt vor großen Verlusten, nimmt dich aber manchmal kurz vor einer Erholung aus dem Markt|er begrenzt große Verluste und kostet dafür gelegentlich eine Erholung|er sichert nach unten ab und verpasst dafür manchmal den Rückweg].',
        '[Ein Stopp unterscheidet nicht|Ein Stopp weiß nicht|Ein Auslöser kann nicht erkennen], ob [ein Rücksetzer kurz ist oder länger dauert|eine Bewegung vorübergehend ist|der Kurs gleich zurückkommt][ – das ist sein eingebauter Preis| – dafür schützt er zuverlässig vor großen Verlusten|].',
      ],
      pT: [
        'wie groß die übliche Tagesschwankung von {symbol} [ist|gerade ist|im Schnitt ist]',
        'ob ein [neuer|anderer] Stopp auf {symbol} [mit mehr Abstand|außerhalb der Tagesschwankung|als Trailing-Stop] [besser passt|sinnvoll wäre]',
        'was die Chronik von {symbol} zum Tag des Auslösens [zeigt|meldet|festhält]',
        'wie die Ausführung im Orderbuch [gelaufen ist|aussah] – [Stückzahl|Preis] und Zeitpunkt',
      ],
    },
    beispiel(d) {
      const f = d.one(FIRMEN); const ab = d.r() < 0.85; const trig = d.num(5, 300, 2); const fp = d.num(-9, -0.3); const c = d.r() < 0.5;
      return { label: d.one(['Stop-Loss', 'Trailing-Stop', 'Stop-Limit']), symbol: f.symbol, nameT: `${f.name} (${f.symbol})`, seite: ab ? 'sell' : 'buy', qtyT: String(d.int(5, 900)), triggerT: `${nf(trig, 2)} €`,
        trailT: d.r() < 0.3 ? `Trailing-Abstand ${pT(d.num(2, 12))} zum Höchststand ${nf(trig * 1.08, 2)} €` : null, fromPrevT: sp(fp), prevCloseT: `${nf(trig / (1 + fp / 100), 2)} €`, tiefT: d.r() < 0.7 ? `${nf(trig * 0.98, 2)} €` : null,
        cause: c ? { label: d.one(['Quartalszahlen', 'Leitzinsentscheidung', 'Ölpreis', 'Analystenstudie', 'Parlamentsbeschluss zum Bauetat']), pctT: sp(d.num(-6, -0.2)) } : null,
        slipT: d.r() < 0.4 ? sp(d.num(-2, -0.1)) : null, tight: d.r() < 0.4, distT: pT(Math.abs(fp)), dailyT: pT(d.num(1, 4)), back: d.r() < 0.35, nowT: `${nf(trig * 1.05, 2)} €`, backT: sp(d.num(2.1, 9)),
        fill: d.one(['Ausgeführt wurden alle 40 Stück zum nächsten verfügbaren Preis.', 'Ausgeführt wurde zum nächsten verfügbaren Preis.', 'Die Order liegt noch im Orderbuch und wartet auf Ausführung.']) };
    },
  }),

  // ---------------------------------------------------------------- leeres Depot
  tipp('start', {
    label: 'leeres Depot',
    rules: {
      titel: ['Noch keine Positionen', 'Dein Depot ist noch leer', 'Noch nichts investiert', 'Alles noch in Bargeld'],
      kurz: ['Ein guter Anfang im Spiel: [drei bis fünf Werte aus verschiedenen Branchen|ein paar Werte aus unterschiedlichen Branchen], jeweils mit überschaubarem Anteil, und ein Stop-Loss für den Fall, dass es schiefgeht.', '[Für den Anfang bewährt sich ein Depot mit|Viele starten mit|Ein ruhiger Start gelingt mit] [einer Handvoll Werte|drei bis fünf Werten] aus verschiedenen Branchen, [kleinen Anteilen|überschaubaren Anteilen] und einem Stop-Loss als Absicherung.'],
      text: ['<anfE> <sEin>\n\n[~<sStreu>|<sMechLimit>|<sKosten>]\n\n<sRegelRang> <schrittE>'],
      sEin: [
        'Dein Depot besteht gerade nur aus Bargeld ({cashT})[ – noch keine einzige Position| – investiert ist noch nichts|, Positionen gibt es keine].',
        '[Noch liegt alles als Bargeld auf dem Konto|Investiert hast du noch nichts|Positionen gibt es noch keine]: {cashT}[ warten auf den ersten Einsatz| stehen bereit| sind frei].',
        '[Auf deinem Konto|In deinem Depot|Bei dir] [liegen|stehen] {cashT} [als reines Bargeld|komplett in bar|ohne jede Position][ – der Start ist noch offen|; die erste Order steht noch aus|].',
        '[Bisher|Bis jetzt|Bis heute] [hast du noch keine Aktie gekauft|steckt noch kein Euro in einer Position|ist noch nichts investiert] – [deine|die] {cashT} [liegen als Bargeld bereit|sind noch frei|warten auf dem Konto].',
        '{cashT} Bargeld und [keine einzige Position|noch keine Aktie|noch kein Wertpapier] – so [sieht dein Depot gerade aus|steht dein Depot im Moment|beginnt dein Spiel].',
        '[Ganz am Anfang|Noch am Start] steht dein Depot[ mit {cashT} in bar| – {cashT} in bar, noch keine Position|: {cashT} Bargeld, sonst nichts].',
      ],
      sStreu: [
        '[Ein Depot aus einer einzigen Firma|Ein Depot mit nur einem Wert|Ein einzelner Wert] [hängt an jeder Meldung dieser Firma|schwankt mit jeder Nachricht voll mit|steht und fällt mit einer Firma][ – mehrere Branchen verteilen dieses Risiko| – mit mehreren Branchen verteilt es sich|; Streuung nimmt dem die Wucht].',
        '[Streue über mehrere Branchen|Verteile dein Geld auf mehrere Branchen|Mehrere Branchen im Depot helfen], damit [eine schlechte Meldung nicht dein ganzes Depot trifft|eine einzelne Nachricht nicht alles mitreißt|ein Rückschlag bei einer Firma verkraftbar bleibt].',
        '[Parlamentsbeschlüsse|Gesetze und Zinsen|Rohstoffpreise und Gesetze] [treffen oft eine ganze Branche|wirken meist branchenweise|bewegen ganze Branchen auf einmal][ – darum lohnt es sich, mehrere Branchen zu mischen|; mehrere Branchen im Depot dämpfen das|, deshalb hilft eine Mischung].',
        '[Drei bis fünf Werte|Eine Handvoll Werte|Einige Werte] aus [verschiedenen|unterschiedlichen] Branchen [schwanken zusammen ruhiger|machen den Verlauf gleichmäßiger|fangen einzelne Ausreißer besser ab] als [ein einzelner großer Wert|eine einzige Position|ein Depot mit nur einer Firma].',
        '[Wer nur auf eine Firma setzt|Mit nur einer Aktie im Depot|Setzt du alles auf einen Wert], [entscheidet eine einzige Meldung über deine Saison|spürst du jede Gewinnwarnung voll|gibt es keinen Ausgleich, wenn es dort hakt]; [zwei, drei weitere Branchen|ein paar Werte aus anderen Branchen|eine zweite und dritte Branche] [federn das ab|bringen Ruhe hinein|verteilen das Risiko].',
        '[Branchen reagieren unterschiedlich|Nicht jede Branche läuft im Gleichschritt|Versorger und Technik bewegen sich selten gleich]: [steigen die Zinsen, leiden andere Werte als bei teurem Öl|was der einen schadet, lässt die andere kalt|ein Gesetz trifft selten alle auf einmal] – [genau davon lebt ein gemischtes Depot|darum zahlt sich eine Mischung aus|deshalb lohnt der Blick über die eigene Lieblingsbranche hinaus].',
      ],
      sMechLimit: [
        '[Mit einem Limit|Per Limit|Über ein Limit] [bestimmst du den Höchstpreis selbst|legst du fest, was du höchstens zahlst|setzt du dir eine Preisgrenze][ – die Order wartet dann, bis jemand zu diesem Preis handelt| – passt niemand, bleibt sie im Buch liegen|; dafür ist die Ausführung nicht garantiert].',
        '[Eine Order mit Limit knapp über dem Briefkurs|Ein Limit knapp über dem Briefkurs|Ein Limit statt Market] [schützt davor, zu viel zu zahlen|verhindert einen zu hohen Preis|bewahrt dich vor teuren Ausreißern][ – gerade in dünnen Orderbüchern|; Market-Orders nehmen jeden Preis|].',
        '[Market-Orders nehmen jeden Preis im Buch|Eine Market-Order handelt zu jedem Preis|Ohne Limit zählt der nächste Preis im Buch], [ein Limit dagegen setzt eine Obergrenze|mit Limit bestimmst du die Grenze selbst|ein Limit begrenzt den Preis][ – nützlich in dünnen Orderbüchern|, was bei wenig Umsatz hilft|].',
        '[Bei wenig gehandelten Werten|In ruhigen Orderbüchern|Wenn kaum Umsatz da ist] [kann eine Market-Order teuer werden|liegt der nächste Verkaufspreis manchmal weit weg|springt der Preis schnell] – [ein Limit hält das im Rahmen|mit Limit bleibt der Preis in deiner Hand|ein Limit zieht hier eine klare Grenze].',
        '[Vor der ersten Order|Beim ersten Kauf|Für den Anfang] [lohnt ein Blick auf Geld- und Briefkurs|hilft der Blick ins Orderbuch|zeigt das Orderbuch, was gerade angeboten wird]; [ein Limit in der Nähe des Briefkurses|ein Limit knapp darüber|eine Preisgrenze nahe am Angebot] [wird meist schnell ausgeführt|kommt in der Regel zügig zum Zug|führt fast immer zum Ziel].',
      ],
      sKosten: [
        '[Eine Beispielrechnung|Zum Vergleich|Rechne kurz nach]: [bei einer kleinen Order wiegt {fixT} schwer, bei einer großen kaum|{fixT} sind bei kleinen Orders viel, bei großen wenig|je größer die Order, desto weniger zählt das Fixentgelt von {fixT}][ – der Satz von {rateT} kommt jeweils dazu| – dazu jeweils {rateT} vom Wert|].',
        '[Gebühren|Ordergebühren|Die Kosten je Order] [setzen sich aus|bestehen aus|ergeben sich aus] [zwei Teilen|einem festen und einem variablen Teil] zusammen: {fixT} [Fixentgelt|fest|als Sockel] und {rateT} [vom Orderwert|vom Wert|auf den Betrag][ – wer viele Mini-Orders aufgibt, zahlt den Sockel jedes Mal| – das Fixentgelt fällt bei jeder Order neu an|].',
        '[Klein anfangen ist erlaubt|Kleine Orders sind möglich|Auch kleine Beträge gehen], [aber das Fixentgelt von {fixT} bleibt gleich|doch {fixT} Fixentgelt kostet jede Order|nur fallen auch dann {fixT} Fixentgelt an][ – plus {rateT} vom Wert| und dazu {rateT}|; dazu kommen {rateT}].',
        '[Bedenke die Gebühren|Denk an die Gebühren|Zu den Kosten]: {fixT} Fixentgelt je Order plus {rateT}[ – sehr kleine Orders lohnen sich deshalb kaum|; bei kleinen Orders frisst das Fixentgelt viel|].',
        '[Jede Order kostet|Pro Order fallen an|Fällig werden je Auftrag] {fixT} Fixentgelt [plus|und dazu|zuzüglich] {rateT} vom Wert[ – darum lohnen sich sehr kleine Orders kaum|; viele Mini-Orders werden so teuer|].',
        '[Das Fixentgelt von {fixT}|Die festen {fixT} je Order|Der Sockel von {fixT} pro Auftrag] [fällt bei kleinen Orders stark ins Gewicht|wiegt bei kleinen Beträgen schwer|macht Mini-Orders teuer][; dazu kommen {rateT} vom Wert| – plus {rateT} vom Orderwert|].',
        '[Zur Größenordnung|Zum Gefühl für die Kosten|Einmal grob überschlagen]: [Bei einer kleinen Order|Bei einem bescheidenen Orderwert|Bei einem kleinen Auftrag] [machen {fixT} Fixentgelt schnell ein ganzes Prozent aus|frisst das Fixentgelt von {fixT} einen spürbaren Teil|ist das Fixentgelt von {fixT} kein Kleingeld mehr][ – bei größeren Orders fällt es kaum auf| – dazu kommen {rateT} vom Wert|].',
        '[Lieber wenige, gut überlegte Orders|Besser einige größere Orders] als [viele kleine|ständig neue Mini-Orders]: [das Fixentgelt von {fixT} fällt jedes Mal an|jede Order kostet {fixT} plus {rateT}|{fixT} je Auftrag summieren sich schnell].',
      ],
      sRegelRang: [
        '[Zählen|Gewertet werden|In die Wertung kommen] [für die Rangliste|in der Saisontabelle|in der Tabelle] [erst Spieler mit|nur Depots mit|Spieler ab] {minT} Trades[ – Zeit genug für einen ruhigen Start| – bis dahin kannst du in Ruhe anfangen|; bis dahin läuft nichts weg|].',
        '[Für die Rangliste brauchst du mindestens|In die Rangliste kommst du ab|Gewertet wirst du ab] {minT} Trades[ in der Saison| pro Saison|].',
        '[Ab {minT} Trades|Nach {minT} Trades|Mit {minT} Trades] [erscheinst du in der Rangliste|wirst du in der Rangliste gewertet|zählst du in der Tabelle][ – vorher bleibst du außen vor|; bis dahin läufst du außer Wertung|].',
        '[Die Rangliste|Die Saisonwertung|Die Tabelle] [zählt dich erst|wertet dich erst|führt dich erst] ab {minT} Trades[ – dein Start ist also offen|; bis dahin ist Zeit zum Ausprobieren|].',
        '[Keine Eile mit der Rangliste|Die Tabelle läuft dir nicht weg|Für die Wertung hast du Zeit]: [sie berücksichtigt dich nach|gezählt wirst du nach|sichtbar wirst du dort nach] {minT} [abgeschlossenen |]Trades[ – vorher kannst du in Ruhe üben|; bis dahin zählt jeder Versuch nur für dich|].',
      ],
      pT: [
        'welche Branchen [dich interessieren|du kennst|dir vertraut sind] und welche Firmen dort [notiert sind|gehandelt werden|zu finden sind]',
        'wie das Orderticket Limit, Market und Stop-Loss [anbietet|darstellt|unterscheidet]',
        'wie groß eine Order sein müsste, damit {fixT} Fixentgelt [kaum ins Gewicht fallen|nicht weh tun|zur Nebensache werden]',
        'was der Ereigniskalender für die [nächsten Tage|kommende Woche|nächste Zeit] [ankündigt|zeigt|bereithält]',
        'welche [drei bis fünf|vier oder fünf|paar] Firmen aus [verschiedenen|unterschiedlichen] Branchen dich [ansprechen|interessieren|neugierig machen][ – erst einmal auf der Watchlist| – zunächst nur zum Beobachten|]',
        'wie das Orderbuch bei [ein paar|einigen|deinen ersten] Wunschwerten [aussieht|gerade aussieht|beschaffen ist]',
      ],
    },
    beispiel(d) { return { cashT: eur(d.int(20000, 150000)), fixT: '4,90 €', rateT: '0,25 %', minT: String(d.one([3, 5, 10])) }; },
  }),

  // ---------------------------------------------------------------- Klumpen
  tipp('klumpen', {
    label: 'Klumpenrisiko',
    rules: {
      titel: ['Klumpenrisiko: {symbol} ist {anteilT} deines Depots', '{symbol} macht {anteilT} deines Depots aus', 'Klumpen im Depot: {symbol} mit {anteilT}', 'Großer Einzelwert: {symbol} ({anteilT})'],
      kurz: ['Fällt {name} um 10 %, verliert dein ganzes Depot rund {depotT}. Eine einzelne schlechte Meldung wiegt so sehr schwer.', '[Ein Minus von 10 %|10 % Kursverlust] bei {name} [kostet|bedeutet für] dein ganzes Depot rund {depotT} – [eine einzelne Meldung wiegt so sehr schwer|eine schlechte Nachricht trifft dich so hart].'],
      text: ['<anfE> <sEin>\n\n[~<sRechnung>|<sRegel>]\n\n<sStopp> <schrittE>'],
      sEin: [
        '{nameT} macht mit {wertT} [etwa|rund|gut] {anteilT} deines Depotwerts ({equityT}) aus[ – mehr als jede andere Position|].',
        '[Von deinen|Bei deinen|Gemessen an deinen] {equityT} Depotwert [entfallen|stecken|liegen] {wertT} in {nameT} – [etwa|rund|gut] {anteilT}.',
        '[Deine größte Position|Der schwerste Wert in deinem Depot|Ganz oben in deinem Depot] ist {nameT}: {wertT} [von|bei] {equityT}, [also|das sind|macht] {anteilT}.',
        '[Rund|Etwa|Gut] {anteilT} deines Depots [stecken|liegen] in {nameT} – {wertT} von {equityT}.',
        '[Auffällig|Unübersehbar|Besonders] groß ist der Anteil von {nameT}[ in deinem Depot|] – {wertT} [von|bei] {equityT}, [also|das sind] {anteilT}.',
        '{wertT} von {equityT} [stecken|liegen] [allein|ganz allein] in {nameT} – [etwa|rund|gut] {anteilT}.',
        '[Ein großer Teil|Ein schwerer Brocken|Ein dickes Stück] deines Depots [hängt an|steckt in|liegt bei] {nameT} – {wertT} von {equityT}, also {anteilT}.',
      ],
      sRechnung: [
        '[Ein Kursrutsch von 10 %|Ein Minus von 10 %|10 % Kursverlust] [kostet dich dann|bedeutet dann|wären dann] rund {zehnT}, also {depotT} deines gesamten Depots.',
        '[Rechne es durch|Ein Beispiel|Zur Größenordnung]: [Rutscht|Fällt|Verliert] {symbol} um 10 %, [fehlen dir|verlierst du|gehen] rund {zehnT} – {depotT} [deines Gesamtwerts|vom ganzen Depot|deines Depots].',
        '[Bei|Schon bei] 10 % Minus in {symbol} [sind|wären] [rund|etwa] {zehnT} weg[ – das sind {depotT} deines Depots|, {depotT} vom Ganzen|; dein Depot gibt damit {depotT} nach].',
      ],
      sRegel: [
        '[Viele Spieler begrenzen|Manche Spieler halten|Eine verbreitete Faustregel begrenzt] eine einzelne Position auf etwa {grenzeT}[ des Depots| vom Depotwert|].',
        '[Als grobe Orientierung|Zum Vergleich|Als Faustregel] [gilt|nennen viele] {grenzeT} je Einzelwert[ – du liegst mit {anteilT} deutlich darüber|; {anteilT} liegt klar darüber|].',
        '[Mit {anteilT}|Bei {anteilT}] [geht {symbol} weit über|überschreitet {symbol} deutlich|sprengt {symbol}] [die oft genannten {grenzeT}|die übliche Faustregel von {grenzeT}|den verbreiteten Rahmen von {grenzeT}].',
      ],
      sStopp: [
        '[Ein Stop-Loss kann den möglichen Verlust deckeln|Ein Stop-Loss deckelt den möglichen Verlust zusätzlich|Auch ein Stop-Loss begrenzt das Risiko][ einer so großen Position| bei {symbol}|].',
        '[Wer die Position behalten will|Wer bei {symbol} bleiben möchte|Soll {symbol} so groß bleiben], [deckelt den Verlust mit einem Stop-Loss|setzt oft einen Stop-Loss als Grenze|begrenzt das Risiko mit einem Stop-Loss].',
        '[Ob groß oder klein|Egal wie groß|Bei viel Gewicht]: [ein Stop-Loss auf {symbol}|eine Schutzorder auf {symbol}|ein Stopp für {symbol}] [zieht eine klare Verlustgrenze|legt fest, wie viel höchstens verloren geht|setzt dem Verlust eine Grenze].',
      ],
      pT: [
        'wie stark {symbol} an einem normalen Tag [schwankt|ausschlägt]',
        'welche Termine bei {name} anstehen – [Quartalszahlen, Hauptversammlung oder Ex-Tag|Zahlen, Hauptversammlung, Ex-Tag]',
        'ob {symbol} einen Stop-Loss hat und wie weit er entfernt liegt',
        'wie sich dein Depot an den schwächsten Tagen von {symbol} bewegt hat',
      ],
    },
    beispiel(d) {
      const f = d.one(FIRMEN); const a = d.int(25, 80); const eq = d.int(30000, 250000);
      return { name: f.name, symbol: f.symbol, nameT: `${f.name} (${f.symbol})`, anteilT: `${a} %`, wertT: eur(eq * a / 100), equityT: eur(eq), zehnT: eur(eq * a / 1000), depotT: pT(a / 10), grenzeT: '10 bis 20 %' };
    },
  }),

  // ---------------------------------------------------------------- Branche
  tipp('branche', {
    label: 'Branchenkonzentration',
    rules: {
      titel: ['In einer Branche: {anteilT} deines Depots ({branche})', 'Branche {branche}: {anteilT} deines Depots', 'Viel Gewicht auf {branche} ({anteilT})', '{branche} trägt {anteilT} deines Depots'],
      kurz: ['Gesetze, Zinsen oder Rohstoffpreise treffen eine Branche oft gemeinsam – mehrere Werte derselben Branche streuen das Risiko kaum.', '[Mehrere Werte einer Branche|Werte derselben Branche] [streuen das Risiko kaum|schwanken oft gemeinsam] – Gesetze, Zinsen und Rohstoffpreise treffen sie [oft zusammen|meist gleichzeitig].'],
      text: ['<anfE> <sEin>\n\n[~<sWarum>|<sAusgleich>]\n\n<schrittE>'],
      sEin: [
        'Deine Werte aus der Branche {branche} ({symboleT}) machen zusammen [etwa|rund|gut] {anteilT} deines Depots aus.',
        '[Zusammen|Gemeinsam|Addiert] [kommen|bringen es] {symboleT} aus der Branche {branche} auf [etwa|rund|gut] {anteilT} deines Depots.',
        '[Die Branche {branche}|{branche} als Branche|Eine einzige Branche, {branche},] [stellt|trägt|macht] mit {symboleT} [etwa|rund|gut] {anteilT} deines Depots[ aus|].',
        '[Rund|Etwa|Gut] {anteilT} deines Depots [stecken in der Branche|hängen an der Branche|liegen in der Branche] {branche} – [verteilt auf|mit] {symboleT}.',
        '[Klarer Schwerpunkt deines Depots|Der Schwerpunkt deines Depots] ist die Branche {branche} – {symboleT} [kommen|bringen es] zusammen auf [etwa|rund|gut] {anteilT}.',
        '[Ein einziges Branchenthema|Eine Branche] [prägt|bestimmt|dominiert] dein Depot – {branche} mit {symboleT}, zusammen [etwa|rund|gut] {anteilT}.',
      ],
      sWarum: [
        '[Im Spiel bewegen|Hier bewegen|In Wiborien bewegen] [Parlamentsbeschlüsse, Zentralbank und Rohstoffpreise|Gesetze, Leitzins und Energiepreise|Parlament, Zentralbank und Ölpreis] [ganze Branchen auf einmal|oft eine ganze Branche gemeinsam|meist alle Werte einer Branche zugleich].',
        '[[Was eine Firma der Branche {branche} trifft|Was eine Firma aus {branche} trifft], [trifft oft auch die anderen|bewegt meist alle Werte der Branche|zieht die übrigen Werte mit]|[Eine Nachricht für die Branche {branche}|Ein Beschluss gegen die Branche {branche}] [trifft oft alle Werte zugleich|bewegt meist alle Werte der Branche|zieht die übrigen Werte mit]][ – bei dir also {symboleT} zugleich|; das betrifft bei dir {symboleT}|].',
        '[Mehrere Werte derselben Branche|{symboleT} als Werte einer Branche|Branchengleiche Werte wie {symboleT}] [streuen das Risiko kaum|laufen oft im Gleichschritt|schwanken häufig gemeinsam][ – sie hängen an denselben Nachrichten|, weil dieselben Themen sie bewegen|].',
      ],
      sAusgleich: [
        '[Werte aus Branchen, die anders reagieren,|Branchen mit anderem Verhalten|Werte mit anderen Treibern] [gleichen solche Schwankungen eher aus|dämpfen solche Ausschläge|fangen das eher ab][ – etwa Versorger oder Pharma neben Technologie|, zum Beispiel Versorger neben Industrie|].',
        '[Ausgleich schaffen|Gegengewicht bieten|Ruhe bringen] [eher|oft|meist] Branchen, die anders reagieren[ – etwa Versorger oder Pharma neben Technologie|, zum Beispiel Versorger neben Industrie|].',
        '[Ein Zinsschritt|Ein höherer Ölpreis|Ein neues Gesetz] [trifft|bewegt|belastet] [nicht jede Branche gleich|die Branchen sehr verschieden|längst nicht alle Branchen gleich][ – genau das macht eine Mischung wertvoll| – darin liegt der Nutzen einer Mischung|].',
      ],
      pT: [
        'welche Meldungen die Branche {branche} zuletzt bewegt haben',
        'welche Gesetzesvorhaben im Parlament die Branche {branche} betreffen',
        'wie gleichlaufend sich {symboleT} in den letzten Wochen bewegt haben',
        'welche Branchen in deinem Depot bisher fehlen',
      ],
    },
    beispiel(d) {
      const b = d.one(BRANCHEN); const f = d.some(FIRMEN, d.int(2, 3));
      return { branche: b.name, anteilT: `${d.int(45, 95)} %`, symboleT: liste(f.map((x) => x.symbol)) };
    },
  }),

  // ---------------------------------------------------------------- wenige Positionen
  tipp('wenige', {
    label: 'wenige Positionen',
    vars: (d) => ({ eine: d.n === 1 }),
    rules: {
      titel: ['Nur {nT}', 'Erst {nT} im Depot', 'Wenig Streuung: {nT}', 'Dein Depot hat {nT}'],
      kurz: ['Mit wenigen Werten hängt dein Ergebnis stark von einzelnen Meldungen ab. Mehr Werte aus verschiedenen Branchen glätten den Verlauf.', '[Bei so wenigen Werten|Mit {nT}] [entscheidet jede einzelne Meldung viel|hängt viel an einzelnen Nachrichten] – [mehr Werte aus verschiedenen Branchen glätten den Verlauf|Streuung über Branchen macht den Verlauf ruhiger].'],
      text: ['<anfE> <sEin>\n\n[~<sVergleich>|<sKosten>]\n\n<schrittE>'],
      sEin: [
        '[In deinem Depot liegt|Dein Depot besteht aus|Investiert bist du in] {nT}[?n1: ({n1})|][ – jede Meldung zu [?eine:diesem Wert][?!eine:diesen Werten] schlägt voll durch|].',
        '[Mit|Bei] {nT}[?n1: ({n1})|] [hängt dein Ergebnis|steht und fällt dein Depot|entscheidet sich dein Depotverlauf] [[?eine:an einer einzigen Firma][?!eine:an sehr wenigen Firmen]|an einzelnen Meldungen|an wenigen Nachrichten].',
        '[Dein ganzes Depot ruht|Dein Ergebnis ruht|Alles ruht] [auf|bei] {nT}[?n1: ({n1})|][ – viel Gewicht auf wenig Schultern|; eine Meldung reicht für große Ausschläge|].',
        '[Überschaubar|Schmal|Sehr schmal] ist dein Depot aufgestellt – {nT}[?n1: ({n1})|][, mehr nicht| und sonst nichts|].',
        '[Eine sehr kleine Auswahl|Eine schmale Auswahl|Eine knappe Auswahl] [trägt|bestimmt] dein ganzes Depot – {nT}[?n1: ({n1})|].',
        '[Gerade einmal|Nur|Lediglich] {nT}[?n1: ({n1})|] – so [schmal|knapp|übersichtlich] ist dein Depot [gestreut|aufgestellt|besetzt].',
      ],
      sVergleich: [
        '[Drei bis acht Werte|Eine Handvoll Werte|Fünf oder sechs Werte] aus [unterschiedlichen|verschiedenen] Branchen [schwanken|bewegen sich] [im Spiel |]deutlich ruhiger als [ein oder zwei|einzelne] Werte[ – das zeigt jede Saison| – Ausreißer gleichen sich aus|; die Ausschläge heben sich teils auf|].',
        '[Jeder weitere Wert aus einer anderen Branche|Jede zusätzliche Branche|Ein Wert mit anderem Treiber] [nimmt dem Einzelrisiko etwas Gewicht|verteilt das Risiko auf mehr Schultern|macht dein Ergebnis unabhängiger von einer Meldung][ – das ist der Kern der Streuung| – so funktioniert Streuung|].',
        '[Das muss nicht zulasten der Rendite gehen|Auf Rendite verzichtest du dabei nicht zwingend|Streuung kostet nicht automatisch Rendite|Mehr Werte bedeuten nicht weniger Chancen]: [Streuung glättet vor allem den Verlauf|Streuung nimmt vor allem Ausreißer heraus|der Weg wird nur ruhiger|einzelne Rückschläge wiegen weniger][ – gerade in hektischen Wochen| – das merkt man an schwachen Tagen|, und das ist im Spiel viel wert|].',
        '[Bricht ein einzelner Wert ein|Stürzt eine Firma ab|Fällt ein Wert kräftig|Trifft eine schlechte Meldung einen Wert], [trifft das ein Depot mit fünf Werten nur noch zu einem Bruchteil|spürt ein Depot mit fünf gleich großen Werten davon nur etwa ein Fünftel|ist das bei fünf Werten nur ein kleiner Teil des Depots|bleibt der Schaden bei fünf Werten überschaubar][ – bei {nT} dagegen voll| – bei dir dagegen fast vollständig|; bei {nT} schlägt er durch|].',
      ],
      sKosten: [
        '[Allerdings|Andererseits|Aber Vorsicht|Die Kehrseite|Zur Balance]: [Jede weitere Order kostet Gebühren|Jede neue Position kostet Ordergebühren|Jede zusätzliche Order hat ihr Fixentgelt|Auch Streuung hat ihren Preis an Gebühren][ – sehr viele kleine Positionen lohnen sich darum auch nicht|; viele Mini-Positionen rechnen sich nicht|, weshalb wenige gut gewählte Werte reichen| – das Maß macht es|].',
        '[Zu viele Kleinstpositionen|Sehr viele kleine Positionen|Ein Dutzend Mini-Positionen] [sind auch kein Ziel|bringen dagegen wenig|lohnen sich nicht][ – jede kostet beim Handeln Gebühren| – das Fixentgelt frisst sie auf|, weil jede Order Gebühren kostet].',
      ],
      pT: [
        'welche Branchen in deinem Depot [noch fehlen|bisher gar nicht vorkommen|unterrepräsentiert sind]',
        'wie stark dein Depotwert an den letzten [Handelstagen|fünf Handelstagen|Tagen] [geschwankt hat|ausgeschlagen ist|nach oben und unten gezuckt hat]',
        'welche Firmen aus anderen Branchen du schon auf der Watchlist [hast|führst|beobachtest]',
        'wie groß eine weitere Position sein müsste, damit [sich das Fixentgelt lohnt|die Gebühren nicht ins Gewicht fallen|sie im Depot zählt]',
        'welche Meldungen [diese Woche|in den nächsten Tagen|demnächst] deine {nT} betreffen',
      ],
    },
    beispiel(d) { const n = d.int(1, 2); const f = d.some(FIRMEN, n); return { n, nT: `${n} ${n === 1 ? 'Position' : 'Positionen'}`, n1: liste(f.map((x) => x.symbol)) }; },
  }),

  // ---------------------------------------------------------------- Hebel
  tipp('hebel', {
    label: 'Hebelprodukte',
    rules: {
      titel: [{ if: 'koT', t: ['Knock-out nah: {koNamesT}', 'Knock-out-Schwelle nah: {koNamesT}', 'Achtung Knock-out: {koNamesT}'] }, { if: '!koT', t: ['Hebelprodukte: {anteilT} des Depots', 'In Hebelprodukten: {anteilT} des Depots', 'Hebel im Depot: {anteilT}'] }],
      kurz: [{ if: 'koT', t: ['Der Basiswert ist weniger als 5 % von der Knock-out-Schwelle entfernt. Wird sie berührt, verfällt der Turbo fast wertlos.', 'Weniger als 5 % fehlen bis zur Knock-out-Schwelle – [wird sie berührt|berührt der Basiswert sie], verfällt der Turbo fast wertlos.'] },
        { if: '!koT', t: ['Hebel bis etwa {levT}: Eine Bewegung des Basiswerts um 1 % verändert den Schein um rund {lev1T}[?expT:; einige Scheine laufen in wenigen Tagen aus|].', '[Mit Hebel bis etwa|Bei Hebel bis] {levT} [wird aus 1 % im Basiswert|macht 1 % Bewegung im Basiswert] rund {lev1T} am Schein[?expT: – und einige Scheine laufen bald aus|].'] }],
      text: ['<anfE> <sEin>\n\n[~<sMechHebel>|<sRechnung>]\n\n[?koT:<sKo> ][?expT:<sExp> ]<sRegel> <schrittE>'],
      sEin: [
        'Du hältst {nT} im Wert von {wertT} ({anteilT} deines Depots)[ – mit Hebel bis etwa {levT}|, der größte Hebel liegt bei etwa {levT}|].',
        '[In deinem Depot liegen|Bei dir stecken|Du besitzt] {nT}, zusammen {wertT}[ – {anteilT} deines Depots| oder {anteilT} des Depotwerts|, also {anteilT}].',
        '[{anteilT} deines Depots|Ein Anteil von {anteilT}|{wertT} deines Depots] [steckt|liegt|ruht] in {nT}[ – das ist der Hebelteil deines Depots|, Wert zusammen {wertT}|].',
        '[Hebelprodukte|Gehebelte Papiere|Produkte mit Hebel] machen bei dir {anteilT} des Depots aus[ – {nT} im Wert von {wertT}|; Wert zusammen {wertT}].',
        '[Ins Gewicht fallen|Deutlich sichtbar sind|Nicht zu übersehen sind] bei dir die Hebelpapiere – {nT} [mit|im Wert von] {wertT}, [also|das sind] {anteilT} des Depots.',
        'Ein Teil deines Depots arbeitet mit Hebel – {wertT}, [also|das sind] {anteilT}[, verteilt auf {nT}|].',
        '[Gehebelt|Mit Hebel unterwegs|Über Hebelpapiere angelegt] [sind|ist] bei dir {wertT} – [{anteilT} des Depots|ein Anteil von {anteilT}][ in {nT}|].',
        '[Turbos und Optionsscheine|Scheine mit Hebel|Hebelscheine] [nehmen|belegen|füllen] {anteilT} deines Depots ein[ – {nT}, zusammen {wertT}|, insgesamt {wertT}|].',
        '[Rund|Etwa|Gut] {wertT} [hast du in|stecken bei dir in|liegen bei dir in] {nT}[, das entspricht {anteilT} des Depots| – {anteilT} deines Depotwerts].',
        '[Schaue ich auf|Mit Blick auf|Betrachtet man] deine Hebelpapiere: {nT}, [Wert zusammen|zusammen] {wertT}[, {anteilT} des Depots| – {anteilT} deines Depots].',
      ],
      sMechHebel: [
        '[Bei einem Hebelschein|Bei Turbos und Optionsscheinen|Bei Hebelprodukten] [bewegt sich der Schein stärker als der Basiswert|schlägt der Schein stärker aus als die Aktie darunter|zählt jeder Prozentpunkt des Basiswerts mehrfach][ – das ist ihr Zweck und ihr Risiko| – Chance und Risiko zugleich|; genau dafür sind sie gebaut|].',
        '[Der Hebel arbeitet|Ein Hebel wirkt|Hebelwirkung gilt] [symmetrisch|in beide Richtungen|ohne Vorliebe für eine Richtung]: [was nach oben verdoppelt, verdoppelt auch nach unten|ein Plus wird so groß wie ein Minus|Gewinne und Verluste wachsen gleich schnell][ – das wird gern übersehen| – das vergisst man in guten Tagen leicht|; das gilt für jeden Schein|].',
        '[Hebel heißt|Hebel bedeutet|Das Prinzip|Kurz gesagt]: [Kleine Bewegungen des Basiswerts wirken vervielfacht|der Schein bewegt sich ein Vielfaches des Basiswerts|eine kleine Bewegung unten wird oben groß|aus kleinen Kursschritten werden große] – [in beide Richtungen|nach oben wie nach unten|für Gewinne wie für Verluste][, bei dir bis etwa Hebel {levT}| – bei dir bis Hebel {levT}|].',
        '[Ein Hebelprodukt|Ein Hebelschein|Jeder Turbo und Optionsschein] [verstärkt die Bewegung des Basiswerts|vervielfacht, was der Basiswert macht|übersetzt kleine Kursschritte in große][ – im Guten wie im Schlechten|; das gilt in beide Richtungen|].',
      ],
      sRechnung: [
        '[Andersherum gerechnet|Umgekehrt|Zur anderen Seite]: [steigt der Basiswert um 3 %|bei 3 % Plus im Basiswert|legt der Basiswert 3 % zu], [gewinnt der Schein bei Hebel {levT} rund {bspT}|bringt das bei Hebel {levT} rund {bspT} am Schein|sind es bei Hebel {levT} rund {bspT} mehr][ – der Hebel kennt keine Lieblingsrichtung| – symmetrisch in beide Richtungen|].',
        '[Ein kleiner Rücksetzer|Ein ganz normaler Tag mit 3 % Minus|Schon 3 % Rückgang] [im Basiswert|beim Basiswert|unten beim Basiswert] [reicht bei Hebel {levT} für|bedeutet bei Hebel {levT}|wird bei Hebel {levT} zu] [rund {bspT} Verlust am Schein|ein Minus von rund {bspT} beim Schein|etwa {bspT} weniger Scheinwert][ – an einem einzigen Tag| – ganz ohne besondere Meldung|].',
        '[Ein Rechenbeispiel|Mal durchgerechnet|Zur Größenordnung] mit Hebel {levT}: [3 % Minus im Basiswert werden zu rund {bspT} am Schein|fällt der Basiswert um 3 %, kostet das rund {bspT} des Scheinwerts|3 % Rückgang im Basiswert bedeuten rund {bspT} weniger am Schein].',
        '[Bei Hebel {levT}|Mit Hebel {levT}|Bei einem Hebel von {levT}] [kosten 3 % Minus im Basiswert rund {bspT}|macht ein Rücksetzer von 3 % rund {bspT} aus|bedeuten 3 % Rückgang schon rund {bspT}][ am Schein| beim Scheinwert|].',
      ],
      sKo: [
        '[Die Knock-out-Schwelle|Die Schwelle eines Turbos|Die KO-Grenze] [ist eine harte Linie|wirkt wie ein Schalter|kennt kein Zurück]: [einmal berührt, ist der Turbo beendet|wird sie berührt, endet der Schein|ein Berühren genügt][ – auch wenn der Kurs danach zurückkommt| – selbst bei einer schnellen Erholung|].',
        '[Bei {koT}|Für {koT}|Im Fall {koT}] [ist die Knock-out-Schwelle nah|liegt die Knock-out-Schwelle dicht am Kurs|fehlt nicht mehr viel bis zur Knock-out-Schwelle].',
        '[Turbos werden beim Berühren der Schwelle sofort beendet|Berührt der Basiswert die Schwelle, endet der Turbo sofort|Ein Turbo endet beim ersten Berühren der Schwelle] – [der Einsatz ist dann nahezu verloren|vom Einsatz bleibt dann kaum etwas|fast der ganze Einsatz ist dann weg].',
      ],
      sExp: [
        '[Kurz vor dem Ende|Zum Laufzeitende hin|In den letzten Tagen] [schmilzt der Zeitwert von Optionsscheinen immer schneller|verlieren Optionsscheine immer schneller an Zeitwert|beschleunigt sich der Zeitwertverlust]: {expT} {expN|num:endet:enden} in höchstens drei Handelstagen.',
      ],
      sRegel: [
        '[Ein Totalverlust eines Scheins|Ein Knock-out|Ein wertlos verfallener Schein] [sollte das Depot nicht aus der Bahn werfen|darf das Depot nicht kippen|sollte verkraftbar bleiben][ – darum halten viele den Hebelanteil bei {quoteT}| – deshalb begrenzen viele auf {quoteT}|; mit {quoteT} bleibt er das].',
        '[Wer Hebel einsetzt|Wer mit Hebeln arbeitet|Wer Turbos und Optionsscheine nutzt], [hält den Anteil meist klein|begrenzt ihn oft auf {quoteT} des Depots|bleibt häufig bei {quoteT}][ – so bleibt ein Totalverlust verkraftbar| – ein Ausfall trifft dann nicht das ganze Depot|; dann kostet ein Knock-out nicht die Saison|].',
        '[Viele Spieler setzen nur einen kleinen Teil des Depots in Hebelprodukte|Die meisten halten Hebelprodukte klein|Hebelprodukte bekommen bei vielen nur eine Nebenrolle], [etwa {quoteT}|rund {quoteT} des Depots|meist {quoteT}][ – du liegst bei {anteilT}| – bei dir sind es {anteilT}|; zum Vergleich: deine {anteilT}|].',
        '[Als Orientierung|Zum Vergleich|Eine verbreitete Faustregel]: [{quoteT} des Depots in Hebelprodukten|Hebelprodukte bei etwa {quoteT} des Depots|höchstens {quoteT} für Hebel] – [mehr nehmen die wenigsten|darüber wird es schnell unruhig|darüber wird das Depot sehr nervös].',
      ],
      pT: [
        'wie weit deine Turbos [von der Knock-out-Schwelle|von ihrer Schwelle|vom Knock-out] entfernt sind[ – in Prozent des Basiswerts| – gemessen an der Tagesschwankung|]',
        'wie viele Handelstage deine Scheine noch laufen[ und was das für den Zeitwert heißt| – gerade bei Optionsscheinen|]',
        'welcher deiner Scheine [den größten Hebel hat|am stärksten reagiert|das meiste Risiko trägt][ – und wie groß er im Depot ist|, gemessen an seinem Anteil|]',
        'wie sich der Basiswert deines größten Scheins an einem [normalen|gewöhnlichen|ruhigen] Tag bewegt',
        'was ein [schwacher|ganz normaler|schlechter] Tag im Basiswert [für deine {nT} bedeuten würde|bei deinen {nT} auslösen würde|für den Wert von {wertT} hieße]',
        'ob der Hebelanteil von {anteilT} [zu deinem Plan passt|so groß bleiben soll|zu deiner Saison passt]',
      ],
    },
    beispiel(d) {
      const n = d.int(1, 4); const lev = d.num(2, 15, 1); const f = d.some(FIRMEN, 2); const ko = d.r() < 0.4; const ex = d.r() < 0.3;
      return { nT: `${n} Hebelprodukt${n === 1 ? '' : 'e'}`, wertT: eur(d.int(500, 40000)), anteilT: pT(d.num(2, 45, 0), 0), levT: nf(lev, 1), lev1T: pT(lev, 0), bspT: pT(lev * 3, 0), quoteT: '5 bis 10 %',
        koT: ko ? `Turbo ${f[0].symbol} (Abstand ${pT(d.num(0.5, 4.9))})` : null, koNamesT: `Turbo ${f[0].symbol}`, expT: ex ? `Optionsschein ${f[1].symbol}` : null, expN: 1 };
    },
  }),

  // ---------------------------------------------------------------- Leerverkauf
  tipp('short', {
    label: 'Leerverkauf und Margin',
    rules: {
      titel: [{ if: 'recallsT', t: ['Rückruf: {recallsT}', 'Leihgeber rufen zurück: {recallsT}', 'Rückruf bei {recallsT}'] }, { if: '!recallsT', t: ['Leerverkauf: Margin-Auslastung {auslastungT}', 'Margin-Auslastung {auslastungT}', 'Shorts mit {auslastungT} Auslastung'] }],
      kurz: [{ if: 'recallsT', t: ['Leihgeber fordern Aktien zurück – reduziere die Short-Position rechtzeitig, sonst wird zwangsweise eingedeckt.', 'Die Leihgeber wollen ihre Aktien zurück: [ohne rechtzeitige Reduzierung|wird die Short-Position nicht verkleinert, dann] wird zwangsweise eingedeckt.'] },
        { if: '!recallsT', t: ['Short-Positionen verlieren, wenn der Kurs steigt – theoretisch unbegrenzt. Ab {zwangT} Auslastung droht die Zwangsglattstellung.', '[Steigt der Kurs|Zieht der Kurs an], verliert eine Short-Position – [theoretisch unbegrenzt|ohne Obergrenze]; ab {zwangT} Auslastung droht die Zwangsglattstellung.'] }],
      text: ['<anfE> <sEin>\n\n<sAuslastung> [~<sMechAnstieg>|<sMechGrenze>]\n\n[?recallsT:<sRueckruf> ]<sKosten> <schrittE>'],
      sEin: [
        { if: 'shortsT', t: ['[Short-Positionen|Deine Shorts|Leerverkauft]: {shortsT}.', '[Leerverkauft hast du|Short bist du in|Deine Short-Positionen sind] {shortsT}.', '[Geliehen und abgegeben hast du|Auf fallende Kurse gesetzt hast du bei|Offen short stehst du in] {shortsT}.'] },
        { if: '!shortsT', t: ['[Eine Short-Position hast du gerade nicht|Leerverkauft hast du im Moment nichts|Shorts hast du derzeit keine], [doch deine Margin ist stark genutzt|aber deine Margin-Auslastung ist hoch|die Margin ist trotzdem deutlich ausgelastet].'] },
        { if: 'shortsT', t: ['[Auf fallende Kurse|Auf sinkende Kurse] [setzt du gerade|setzt du im Moment|setzt du derzeit] mit {shortsT}.', '[Derzeit|Im Moment|Aktuell] [laufen|bestehen] bei dir Leerverkäufe in {shortsT}.', '{shortsT} – [so sehen|das sind] deine [offenen Leerverkäufe|Short-Positionen][ im Moment| derzeit|].'] },
        { if: '!shortsT', t: ['[Auch ohne Short-Position|Ganz ohne Leerverkauf|Ohne offene Shorts] [ist deine Margin stark genutzt|ist deine Margin-Auslastung hoch|bleibt die Margin deutlich ausgelastet].', '[Deine Margin|Die Margin in deinem Depot|Dein Margin-Rahmen] ist [stark|deutlich|spürbar] [genutzt|ausgelastet] – [obwohl gerade keine Short-Position offen ist|auch ohne offene Short-Position|ganz ohne Leerverkauf].'] },
      ],
      sAuslastung: [
        '[Die Kennzahl, auf die es ankommt|Die wichtigste Zahl bei Shorts|Die Zahl für deinen Puffer], [ist die Margin-Auslastung|heißt Margin-Auslastung|ist deine Auslastung]: [bei dir {auslastungT}|aktuell {auslastungT}|gerade {auslastungT}][ – Warnstufe {kritT}| bei einer Warnstufe von {kritT}|].',
        '[Deine Margin-Auslastung liegt bei|Die Margin-Auslastung steht bei|Ausgelastet ist deine Margin zu] {auslastungT}[ – das ist der Wert, auf den es ankommt| – die wichtigste Zahl hier|].',
        '[Mit|Bei] {auslastungT} Margin-Auslastung [ist der Puffer begrenzt|bleibt wenig Luft|ist Vorsicht angebracht|wird der Spielraum kleiner][ – steigende Kurse fressen ihn weiter auf| – und der Puffer schrumpft bei jedem Anstieg|; jeder Kursanstieg zählt|].',
        '[Deine Margin|Dein Margin-Konto|Das Sicherheitspolster] [ist|steht] [zu {auslastungT} ausgelastet|bei {auslastungT} Auslastung|bei {auslastungT}][ – bis zur Warnstufe {kritT} bleibt also nur der Rest| – gemessen an der Warnstufe {kritT}| – die Warnstufe liegt bei {kritT}].',
        '[Von deiner Margin|Vom Sicherheitspolster|Von deinem Spielraum] [sind|ist] {auslastungT} [belegt|genutzt|in Gebrauch][ – der Rest ist dein Puffer|; der Rest bleibt als Polster|].',
      ],
      sMechAnstieg: [
        '[Anders als bei normalen Positionen|Im Unterschied zu gewöhnlichen Aktien|Gegenüber einer normalen Position] [liegt das Risiko bei Shorts oben|droht bei Shorts die Gefahr nach oben|ist bei Shorts der Anstieg das Problem][ – ein Kurs kann sich vervielfachen| – Kurse haben nach oben keine Grenze|; nach unten ist irgendwann Schluss, nach oben nicht].',
        '[Steigen die leerverkauften Aktien|Steigt der Kurs der geliehenen Aktien|Zieht eine geshortete Aktie an], [wächst die Position und mit ihr die Auslastung|steigt auch die Auslastung|treibt das die Auslastung hoch][ – ganz ohne dein Zutun|, auch ohne neue Order|].',
        '[Eine Short-Position verliert|Ein Short verliert|Bei Shorts wächst der Verlust], [wenn der Kurs steigt|sobald die Aktie zulegt|mit jedem Kursanstieg][ – theoretisch unbegrenzt| – nach oben gibt es keine Grenze|, und zwar ohne Obergrenze].',
      ],
      sMechGrenze: [
        '[Zwei Marken|Zwei Schwellen|Zwei Zahlen] [zählen hier|sind wichtig|solltest du kennen]: [{kritT} als Warnstufe und {zwangT} als Zwangseindeckung|{kritT} – ab da wird es kritisch – und {zwangT} – ab da wird eingedeckt|bei {kritT} die Warnung, bei {zwangT} das Eindecken][ durch das System| ohne Rückfrage|].',
        '[Erreicht die Auslastung {zwangT}|Steigt die Auslastung auf {zwangT}|Liegt die Auslastung bei {zwangT}], [deckt das Spiel zwangsweise ein|wird der Short automatisch geschlossen|greift die Zwangseindeckung][ – zum dann gültigen Kurs| – egal, wie der Kurs gerade steht|]; [schon ab {kritT}|vorher, ab {kritT},|ab {kritT}] [wird es kritisch|gilt die Warnstufe|leuchtet die Warnung].',
        '[Die Schwellen|Die Grenzen|Die Marken] [im Spiel|für alle Spieler|im Margin-Konto]: {kritT} [ist kritisch|gilt als kritisch|als Warnstufe], {zwangT} [löst die Zwangseindeckung aus|heißt Zwangseindeckung|bedeutet Zwangsglattstellung].',
      ],
      sRueckruf: [
        '[Bei {recallsT} fordern Leihgeber Aktien zurück|Für {recallsT} gibt es einen Rückruf der Leihgeber|Die Leihgeber von {recallsT} wollen ihre Aktien zurück][ – ohne rechtzeitige Reduzierung wird zwangsweise eingedeckt|; reduzierst du nicht rechtzeitig, wird zwangsweise eingedeckt].',
      ],
      sKosten: [
        '[Je länger ein Short offen bleibt|Mit jedem Tag im Short|Über Wochen gehalten], [desto mehr Leihzins sammelt sich an|umso mehr Leihzins läuft auf|wächst die Summe des Leihzinses][ – der Kurs muss das erst einmal hergeben| – auch das muss ein Short erst verdienen|].',
        '[Dazu kommt der Leihzins|Außerdem kostet die Leihe|Nicht vergessen: der Leihzins|Im Hintergrund läuft der Leihzins] – er [fällt [jeden Tag|täglich|Tag für Tag] an|wird [jeden Tag|täglich|Tag für Tag] berechnet|läuft [jeden Tag|täglich|Tag für Tag] weiter][, solange der Short offen ist| bis zur Eindeckung|, auch an ruhigen Tagen|].',
        '[Ein Kauf-Stopp über dem aktuellen Kurs|Ein Stop-Buy oberhalb des Kurses|Eine Stopp-Order über dem Kurs] [begrenzt den Verlust einer Short-Position|setzt dem Verlust eines Shorts eine Grenze|deckelt das Risiko nach oben][ – das Gegenstück zum Stop-Loss| – er deckt automatisch ein|, ehe die Margin es erzwingt|].',
        '[Die Leihe kostet|Für die geliehenen Aktien zahlst du|Jeder Short kostet] [Tag für Tag|laufend|täglich] Leihzins[ – Zeit ist bei Shorts also nicht neutral| – das summiert sich bei langer Haltedauer|].',
      ],
      pT: [
        'wie weit ein Kauf-Stopp über deinen Shorts liegen könnte',
        'wie viel Kursanstieg deine Margin bis zur Warnstufe [noch verkraftet|aushält|noch abfedert]',
        'welche deiner Shorts [den größten Anteil an der Auslastung hat|am meisten Margin bindet|das Polster am stärksten belastet]',
        'wie viel Puffer bis {kritT} Auslastung bleibt',
        'wie hoch der Leihzins deiner Shorts im Jahr ist',
        'ob für deine Shorts Rückrufe angekündigt sind',
      ],
    },
    beispiel(d) {
      const f = d.some(FIRMEN, 2); const sh = d.r() < 0.85;
      return { shortsT: sh ? liste(f.map((x) => `${x.symbol} (${eur(d.int(1000, 30000))}, Leihzins ${pT(d.num(0.5, 9))} pro Jahr)`)) : null, auslastungT: `${d.int(30, 99)} %`, kritT: '80 %', zwangT: '100 %', recallsT: sh && d.r() < 0.25 ? f[0].symbol : null };
    },
  }),

  // ---------------------------------------------------------------- Gebühren
  tipp('gebuehren', {
    label: 'Gebühren',
    vars: (d) => ({ klein: !!d.klein }),
    rules: {
      titel: ['Gebühren: {feesT} bei {tradesT} Trades', '{feesT} Gebühren bei {tradesT} Trades', 'Ordergebühren: {feesT}', 'Gebühren summieren sich: {feesT}'],
      kurz: [{ if: 'klein', t: ['Deine Orders sind im Schnitt nur etwa {avgT} groß – das Fixentgelt von {fixT} frisst da schon {fixAnteilT}.', '[Im Schnitt|Durchschnittlich] {avgT} je Order: [Da frisst|Davon nimmt] das Fixentgelt von {fixT} schon {fixAnteilT}.'] },
        { if: '!klein', t: ['Die Gebühren entsprechen {feeShareT} deines Startkapitals[?gewinnT: und {gewinnT} deiner realisierten Gewinne|].', '[Gemessen am Startkapital|Bezogen auf dein Startkapital] [haben die Gebühren {feeShareT} gekostet|gingen {feeShareT} an Gebühren][?gewinnT:, dazu {gewinnT} deiner realisierten Gewinne|].'] }],
      text: ['<anfE> <sEin>\n\n[?klein:<sKlein> ]<sMechModell>\n\n[~<sSenken>|<sSpread>] <schrittE>'],
      sEin: [
        '[Deine Gebührenrechnung|Die Gebührenbilanz|Dein Kostenkonto] [steht bei|zeigt|weist aus:] {feesT}[ für {tradesT} Trades| aus {tradesT} Trades| nach {tradesT} Trades][?avgT:[ – im Schnitt {avgT} je Order|, Ordergröße im Mittel {avgT}]|].',
        'Bisher hast du {feesT} Gebühren bei {tradesT} Trades bezahlt[?avgT:[, eine Order war im Schnitt {avgT} groß|; im Mittel {avgT} je Order]|].',
        '[In dieser Saison|Seit Saisonstart|Bis heute] [kamen|summierten sich|liefen] {feesT} Gebühren [bei|aus] {tradesT} Trades [zusammen|auf][?avgT:; [im Schnitt|durchschnittlich] war eine Order {avgT} groß|].',
        '[{tradesT} Trades|Deine {tradesT} Trades|Die bisher {tradesT} Trades] [haben dich {feesT} an Gebühren gekostet|kosteten dich {feesT} an Gebühren|schlugen mit {feesT} an Ordergebühren zu Buche][?avgT:[ bei rund {avgT} je Order|, im Schnitt {avgT} pro Order]|].',
        '[An Ordergebühren|Allein an Gebühren] hast du bisher {feesT} gezahlt – [bei|für] {tradesT} Trades[?avgT:, im Schnitt {avgT} je Order|].',
        '[Gebühren von {feesT}|Kosten von {feesT}] [haben sich|sind] [bei|über] {tradesT} Trades [angesammelt|aufgelaufen|zusammengekommen][?avgT: – eine Order war im Schnitt {avgT} groß|].',
        '[Zusammengezählt|Unterm Strich|Addiert] [ergeben|machen] deine {tradesT} Trades {feesT} an Gebühren[?avgT:[ – im Schnitt {avgT} je Order|, bei rund {avgT} pro Order]|].',
        '[Jeder Trade kostet|Jede Order kostet|Kein Auftrag ist] [etwas|Geld|umsonst][ – bei dir|; bei dir|: bei dir] [sind es bisher|summiert sich das auf|kommen so] {feesT} [für|aus|bei] {tradesT} Trades[?avgT: (im Schnitt {avgT} je Order)|].',
        '{feesT} – [so viel|diese Summe|das] [hast du bisher an Gebühren gezahlt|ging bisher an Gebühren|haben dich die Gebühren bisher gekostet][, verteilt auf {tradesT} Trades| bei {tradesT} Trades].',
        '[Wer viel handelt, zahlt viel|Häufiges Handeln hat seinen Preis|Viele Orders, viele Gebühren]: [bei dir|in deinem Fall] {feesT} für {tradesT} Trades[?avgT:, im Schnitt {avgT} je Order|].',
      ],
      sKlein: [
        '[Bei rund {avgT} je Order|Mit {avgT} pro Order|Bei Orders um {avgT}] [frisst das Fixentgelt allein schon {fixAnteilT}|macht das Fixentgelt schon {fixAnteilT} aus|kostet allein der Sockel {fixAnteilT}][ – bevor sich der Kurs überhaupt bewegt hat| – das muss der Kurs erst einmal wieder hereinholen|].',
      ],
      sMechModell: [
        '[Bei jeder Order|Für jeden Auftrag|Pro Ausführung] [fällt zuerst das Fixentgelt von {fixT} an|stehen zuerst {fixT} Fixentgelt|kommen fest {fixT} zusammen][, dazu {takerT} bei sofortiger Ausführung oder {makerT} als ruhende Limit-Order|; hinzu kommen {takerT} (Taker) oder {makerT} (Maker)].',
        '[Die Rechnung|Das Gebührenmodell|Die Kostenstruktur] im Spiel: {fixT} [je Order|pro Auftrag|als Sockel] und [dazu|zusätzlich] [{takerT} für sofort handelnde Orders (Taker) oder {makerT} für ruhende Limit-Orders (Maker)|{makerT} für Orders, die im Buch ruhen (Maker), sonst {takerT} (Taker)].',
        '[Zwei Teile|Zwei Bausteine|Zwei Posten] [machen die Gebühr aus|ergeben jede Gebühr|stecken in jeder Abrechnung]: [das feste Entgelt von {fixT}|der Sockel von {fixT}|{fixT} fest] und [ein Anteil vom Wert|ein prozentualer Teil|ein Satz vom Orderwert] – {takerT}[ beim sofortigen Handeln|, wenn die Order sofort handelt|], {makerT}[ für ruhende Limits|, wenn sie im Buch wartet|].',
        '[Wer sofort handelt|Eine Order, die sofort ausgeführt wird|Market-Orders und sofort passende Limits] [zahlt|kostet|kosten] {takerT} [plus|und|neben] {fixT}[; wer im Buch wartet, nur {makerT}| – ruhende Orders kommen mit {makerT} davon|, ruhende Limits nur {makerT}].',
      ],
      sSenken: [
        '[Wer seltener handelt|Wer weniger umschichtet|Wer Positionen länger hält], [zahlt das Fixentgelt seltener|spart jedes Mal {fixT}|lässt weniger Geld bei den Gebühren][ – oft der einfachste Hebel bei den Kosten| – das summiert sich über die Saison|].',
        '[Eine ruhende Limit-Order|Ein Limit, das im Buch wartet,|Eine Maker-Order] [kostet nur {makerT} statt {takerT}|spart den Unterschied von {takerT} zu {makerT}|ist mit {makerT} günstiger als sofortiges Handeln mit {takerT}][ – dafür musst du auf die Ausführung warten| – Geduld wird hier belohnt|].',
        '[Bei doppelter Ordergröße|Wer die Ordergröße verdoppelt|Mit halb so vielen, doppelt so großen Orders] [halbiert sich der Anteil des Fixentgelts|zahlt das Fixentgelt nur noch halb so viel pro Euro|fällt der feste Sockel nur noch halb so stark ins Gewicht][ – der Prozentteil bleibt gleich| – am Satz von {takerT} ändert das nichts|].',
        '[Weniger, dafür größere Orders|Seltener und dafür größer handeln|Größere, seltenere Orders] [senken die Kosten|drücken das Fixentgelt pro Euro|machen jeden Euro Gebühr günstiger][ deutlich| spürbar|].',
        '[Limit-Orders statt Market-Orders|Ruhende Limit-Orders statt sofortiger Ausführung|Limits, die im Buch warten,] [sparen den Unterschied zwischen {takerT} und {makerT}|bringen {makerT} statt {takerT}|zahlen nur {makerT} statt {takerT}][ je Order| vom Wert|].',
      ],
      sSpread: [
        '[Der Spread|Die Spanne zwischen Geld und Brief|Der Abstand zwischen Geld- und Briefkurs] [ist ein versteckter Kostenpunkt|taucht in keiner Abrechnung auf|kostet bei jedem Wechsel mit][ – bei häufigem Handeln summiert er sich| – vor allem bei häufigem Umschichten| – je öfter du handelst, desto mehr].',
        '[Häufiges Hin und Her|Jedes schnelle Rein und Raus|Ständiges Umschichten] [kostet außerdem jedes Mal den Spread|bezahlt zusätzlich die Spanne zwischen Geld und Brief|kostet neben Gebühren auch den Spread][ – der steht in keiner Gebührenzeile| – unsichtbar, aber spürbar|].',
        '[Neben den Gebühren|Zusätzlich zu den Gebühren|Unabhängig vom Tarif] [kostet jeder Wechsel den Spread|zahlst du bei jedem Wechsel die Geld-Brief-Spanne|geht beim Umschichten der Spread verloren][ – je öfter, desto mehr| – bei vielen Trades summiert sich das|].',
      ],
      pT: [
        'welche deiner Orders am kleinsten waren[ und was sie gekostet haben| – und wie viel Fixentgelt darauf fiel|]',
        'wie oft du dieselbe Position innerhalb [weniger Tage|einer Woche|kurzer Zeit] [gedreht|gewechselt|hin und her bewegt] hast',
        'ob deine nächste Order als Limit im Buch ruhen kann ({makerT} statt {takerT})',
        'wie groß der Spread bei deinen [meistgehandelten|liebsten|häufigsten] Werten [ist|ausfällt]',
        'wie viel von {feesT} [auf sehr kleine Orders entfiel|aus dem Fixentgelt stammt|auf schnelle Wechsel zurückgeht]',
        'welche Trades im Handelstagebuch [nach Abzug der Gebühren|netto|nach Kosten] [kaum etwas gebracht haben|im Minus landeten|gerade so aufgingen]',
      ],
    },
    beispiel(d) {
      const t = d.int(4, 90); const avg = d.int(200, 9000); const klein = avg < 1500;
      return { feesT: eur(t * d.num(4, 12)), tradesT: String(t), avgT: d.r() < 0.9 || klein ? eur(avg) : null, klein, fixT: '4,90 €', takerT: '0,25 %', makerT: '0,10 %', fixAnteilT: pT(4.9 / avg * 100, 2), feeShareT: pT(d.num(0.5, 4, 2), 2), gewinnT: d.r() < 0.5 ? `${d.int(30, 90)} %` : null };
    },
  }),

  // ---------------------------------------------------------------- große Positionen ohne Stopp
  tipp('absicherung', {
    label: 'große Positionen ohne Stopp',
    vars: (d) => ({ eine: d.n === 1 }),
    rules: {
      titel: ['Ohne Stopp: {symboleT}', 'Kein Stopp bei {symboleT}', 'Ungeschützt: {symboleT}', 'Ohne Absicherung: {symboleT}'],
      kurz: ['Große Positionen ohne Stop-Loss: Ein Kurssturz über Nacht oder nach einer Meldung trifft dich voll.', '[Ein Kurssturz über Nacht|Eine schlechte Meldung|Ein Einbruch nach einer Nachricht] trifft [große Positionen ohne Stop-Loss|ungeschützte große Positionen] voll.'],
      text: ['<anfE> <sEin>\n\n[~<sMechWie>|<sAbstand>|<sMechTrail>] <schrittE>'],
      sEin: [
        '{ohneT} {n|num:hat:haben} keinen Stop-Loss und keinen Trailing-Stop.',
        '[Weder Stop-Loss noch Trailing-Stop|Keine Schutzorder|Keinen Stopp] {n|num:hat:haben} [bei dir|derzeit|im Moment]: {ohneT}.',
        '[Ohne jede Schutzorder|Ganz ohne Stopp|Ungeschützt] [{n|num:steht:stehen}|{n|num:läuft:laufen}] [bei dir|derzeit|im Moment] {ohneT}[ im Depot|].',
        '[Kein Stop-Loss, kein Trailing-Stop|Ohne Stop-Loss und ohne Trailing-Stop|Keinerlei Stopp] – so {n|num:steht:stehen} {ohneT} [in deinem Depot|bei dir].',
        '[Für|Bei] {ohneT} [fehlt eine Schutzorder|ist keine Schutzorder hinterlegt|liegt kein Stopp bereit].',
        '[Noch nicht abgesichert|Bisher ungeschützt|Noch ohne Stopp] {n|num:ist:sind} {ohneT}.',
      ],
      sMechWie: [
        '[Ein Stopp|Ein Stop-Loss] [gibt die Position automatisch ab|handelt von selbst|wird von allein aktiv], [sobald|wenn] der Kurs [unter deinen Auslöser fällt|deinen Auslöser unterschreitet][ – auch nachts oder während du offline bist|, ohne dass du zusehen musst|].',
        '[Der Vorteil eines Stopps|Was ein Stopp leistet|Der Sinn eines Stopps]: [er handelt, auch wenn du nicht online bist|er greift, während du schläfst|er reagiert ohne dich][ – gerade bei Meldungen über Nacht| – etwa bei einer Nachricht zur Unzeit|].',
      ],
      sAbstand: [
        '[Zu eng gesetzt|Zu nah am Kurs|Innerhalb der normalen Tagesschwankung] löst ein Stopp [ständig|ständig und unnötig|schon bei gewöhnlichem Rauschen] aus[ – etwas Abstand hilft|; Abstand zur Tagesschwankung schützt davor|].',
        '[Sinnvoll ist ein Auslöser|Ein guter Auslöser liegt|Viele setzen den Auslöser] [außerhalb der normalen Tagesschwankung|ein Stück unter dem üblichen Tagestief|mit etwas Luft zum Kurs][ – sonst löst schon Rauschen aus|, damit nicht jeder kleine Rücksetzer auslöst|].',
      ],
      sMechTrail: [
        '[Ein Trailing-Stop|Die nachziehende Variante|Der Trailing-Stop] [zieht bei steigenden Kursen automatisch nach|wandert mit steigenden Kursen mit|folgt dem Kurs nach oben][ und sichert so erreichte Gewinne|, der Abstand bleibt gleich|].',
        '[Mit einem Trailing-Stop|Per Trailing-Stop|Als Trailing-Stop gesetzt] [wandert die Grenze mit dem Höchstkurs|steigt der Auslöser mit|folgt die Absicherung dem Kurs][ – fällt der Kurs, bleibt die Grenze stehen| – nach unten bewegt sich die Grenze nie|].',
      ],
      pT: [
        'wie stark {erstT} an einem normalen Tag schwankt',
        'wo ein Auslöser für {erstT} außerhalb der Tagesschwankung läge',
        'ob für {erstT} ein Trailing-Stop besser passt als ein fester Stopp',
        'welche Meldungen bei {erstT} in nächster Zeit anstehen',
      ],
    },
    beispiel(d) {
      const f = d.some(FIRMEN, d.int(1, 3));
      return { n: f.length, ohneT: liste(f.map((x) => `${x.name} (${x.symbol}, ${d.int(15, 60)} % des Depots)`)), symboleT: f.map((x) => x.symbol).join(', '), erstT: f[0].symbol };
    },
  }),

  // ---------------------------------------------------------------- großer Buchverlust
  tipp('verlust', {
    label: 'großer Buchverlust',
    rules: {
      titel: ['{symbol} liegt {pnlPctT} im Minus', '{symbol}: {pnlPctT} seit dem Einstand', 'Buchverlust bei {symbol}: {pnlPctT}', '{symbol} steht {pnlPctT} unter Einstand'],
      kurz: ['Frage dich ehrlich: Würdest du den Wert heute zu diesem Kurs neu wählen? Wenn nein, hält dich vielleicht nur der Einstandspreis fest.', '[Eine ehrliche Frage|Die entscheidende Frage]: Würdest du den Wert zu diesem Kurs neu [wählen|ins Depot nehmen]? [Wenn nein, hält dich vielleicht nur der Einstandspreis fest.|Falls nicht, bindet dich womöglich nur der Einstand.]'],
      text: ['<anfE> <sEin>\n\n[~<sEinstand>|<sFrage>]\n\n<sPruef> <schrittE>'],
      sEin: [
        '{nameT}: {qtyT} Stück, Einstand {avgT}, jetzt {lastT} – {pnlT} Buchverlust.',
        '[Bei|Für] {nameT} [hältst du|stehen bei dir] {qtyT} Stück[, Einstand|; Einstand] {avgT}[, aktuell|, jetzt|, heute] {lastT} – [das sind|macht|ergibt] {pnlT} Buchverlust.',
        '[Dein Einstand bei {nameT}|Der Einstandspreis von {nameT}|Bei {nameT} der Einstand]: {avgT}[; heute|, aktuell|, jetzt] {lastT}[ – bei {qtyT} Stück sind das {pnlT}| – macht auf {qtyT} Stück {pnlT}].',
        '[Im Minus|Unter Wasser|Deutlich im Minus] [liegt|steht|notiert] {nameT} – Einstand {avgT}, jetzt {lastT}, [auf|bei] {qtyT} Stück {pnlT}.',
        '{pnlPctT} [seit dem Kauf|gegenüber deinem Einstand|zum Einstandspreis] – so steht es um {nameT}[ ({qtyT} Stück, {pnlT})| mit {qtyT} Stück und {pnlT}].',
        '[Einen Buchverlust von {pnlT}|Ein Minus von {pnlT}] [zeigt|meldet] dein Depot bei {nameT} – {qtyT} Stück, Einstand {avgT}, [jetzt|aktuell|heute] {lastT}.',
      ],
      sEinstand: [
        '[Der Einstandspreis|Dein Einstand|Der alte Preis] [spielt für die weitere Entwicklung keine Rolle|hat auf den weiteren Verlauf keinen Einfluss|ist für die Zukunft der Aktie ohne Bedeutung][ – der Markt kennt ihn nicht|; dem Kurs ist er gleichgültig|].',
        '[Viele halten Verlierer|Oft bleibt man bei Verlierern|Man klammert sich gern an Verlierer], [nur um den Einstand wiederzusehen|weil der Einstand als Ziel im Kopf steckt|bis der alte Preis zurück ist][ – ein bekannter Denkfehler| – der Kurs weiß davon aber nichts|].',
      ],
      sFrage: [
        '[Die nüchterne Frage|Die Kernfrage|Ein Prüfstein]: [Würdest du den Wert heute zu {lastT} neu wählen|Passt {symbol} zu {lastT} noch in dein Depot|Hättest du {symbol} zu {lastT} heute im Depot][| – unabhängig vom Einstand| – ganz ohne Blick auf {avgT}]?',
        '[Stell dir vor, du hättest {symbol} gar nicht|Angenommen, {symbol} läge nicht in deinem Depot|Denk dir die Position bei {symbol} einmal weg]: [Würdest du den Wert heute zu {lastT} noch einmal wählen|Wäre dir {symbol} heute {lastT} wert|Hätte {symbol} zu {lastT} einen Platz in deinem Depot]?',
      ],
      sPruef: [
        '[Die Firmenseite zeigt|Ein Blick auf die Firmenseite klärt|Die Kennzahlen zeigen], ob [Gewinn, Rating oder Branchenlage schlechter geworden sind|sich Gewinn, Rating oder Branche verschlechtert haben|sich an Gewinn, Rating oder Branche etwas geändert hat][ oder ob es eine vorübergehende Schwäche ist| oder ob es nur ein Rücksetzer war|].',
        '[Beides kommt im Spiel vor|Im Spiel gibt es beides|Beides ist möglich]: [dauerhafte Schwäche und vorübergehende Delle|echte Probleme und kurze Rücksetzer|bleibende Einbrüche und schnelle Erholungen][ – maßgeblich ist die Lage, nicht der Einstand| – entscheidend ist die Lage der Firma|].',
      ],
      pT: [
        'wie sich Gewinn und Rating von {symbol} zuletzt entwickelt haben',
        'was die Chronik von {symbol} über die letzten Wochen [zeigt|berichtet]',
        'ob die ganze Branche von {symbol} [ähnlich gelitten hat|ähnlich gefallen ist]',
        'welche Termine bei {symbol} als Nächstes anstehen',
      ],
    },
    beispiel(d) {
      const f = d.one(FIRMEN); const a = d.num(5, 300, 2); const p = d.num(-60, -15); const q = d.int(5, 900);
      return { symbol: f.symbol, nameT: `${f.name} (${f.symbol})`, pnlPctT: sp(p, 0), qtyT: String(q), avgT: `${nf(a, 2)} €`, lastT: `${nf(a * (1 + p / 100), 2)} €`, pnlT: seur(q * a * p / 100) };
    },
  }),

  // ---------------------------------------------------------------- Verluste größer als Gewinne
  tipp('trefferquote', {
    label: 'Verluste größer als Gewinne',
    // traegt: Die Trefferquote gleicht die größeren Verluste (noch) aus – dann kein „reicht auf Dauer nicht“
    vars: (d) => {
      const z = (t) => Number(String(t ?? '').replace(/[^\d,]/g, '').replace(',', '.'));
      const w = z(d.winT) / 100, ratio = z(d.avgLossT) / Math.max(1e-9, z(d.avgWinT));
      return { traegt: w > 0 && ratio > 0 && w * 1 - (1 - w) * ratio >= 0 };
    },
    rules: {
      titel: ['Verluste größer als Gewinne', 'Verluste wiegen schwerer als Gewinne', 'Verlierer größer als Gewinner', 'Schieflage zwischen Gewinn und Verlust'],
      kurz: [
        { if: '!traegt', t: ['Ein Verlust kostet dich im Schnitt {avgLossT}, ein Gewinn bringt {avgWinT}. Mit Trefferquote {winT} reicht das auf Dauer nicht.', '[Im Schnitt|Durchschnittlich] {avgLossT} Verlust gegen {avgWinT} Gewinn – [bei einer Trefferquote von {winT} reicht das auf Dauer nicht|mit {winT} Treffern geht diese Rechnung auf Dauer nicht auf].'] },
        { if: 'traegt', t: ['Ein Verlust kostet dich im Schnitt {avgLossT}, ein Gewinn bringt {avgWinT}. Noch gleicht deine Trefferquote von {winT} das aus – sinkt sie, kippt die Rechnung.', '[Im Schnitt|Durchschnittlich] {avgLossT} Verlust gegen {avgWinT} Gewinn: [Deine Trefferquote von {winT} fängt das noch auf|Mit {winT} Treffern geht die Rechnung gerade noch auf], [viel Spielraum bleibt aber nicht|doch ein Puffer ist das nicht].'] },
      ],
      text: ['<anfE> <sEin>\n\n<sSchnitt> [~<sMuster>|<sStopp>] <schrittE>'],
      sEin: [
        '[Von|Unter] {closedT} geschlossenen Trades waren {winT} im Plus[ – die Trefferquote| – das ist deine Trefferquote|; so weit die Quote|].',
        '[Aus|Aus insgesamt] {closedT} [abgeschlossenen|geschlossenen|beendeten] Trades [endeten|lagen|waren] {winT} im Plus[ – für sich genommen kein schlechter Wert|; die Quote allein sagt aber wenig|].',
        '[Deine Trefferquote|Die Quote deiner Gewinner|Der Anteil deiner Gewinner] [liegt bei|beträgt|steht bei] {winT}[ aus {closedT} geschlossenen Trades|, gemessen an {closedT} Trades|].',
        '{winT} [deiner|der] {closedT} geschlossenen Trades [endeten|lagen] im Plus[; die Quote allein sagt aber wenig| – für sich genommen kein schlechter Wert|].',
        '[Mit Gewinn beendet|Im Plus geschlossen|Mit Gewinn abgeschlossen] [hast du|wurden] {winT} deiner {closedT} Trades.',
        '[Ausgewertet habe ich|Nachgezählt habe ich|Ausgewertet sind] {closedT} geschlossene Trades[ – davon {winT} im Plus|; {winT} davon endeten im Plus].',
      ],
      sSchnitt: [
        '[Im Schnitt brachte ein Gewinner {avgWinT}, ein Verlierer kostete {avgLossT}|Gewinner brachten im Mittel {avgWinT}, Verlierer kosteten {avgLossT}|Durchschnittlicher Gewinn {avgWinT}, durchschnittlicher Verlust {avgLossT}][ – das Verhältnis ist das Problem| – da liegt der Haken|; genau hier hakt es|, und darin steckt die Schieflage|].',
        '[Auf der Habenseite|Bei den Gewinnern|Auf der Plusseite] [stehen|stehen im Mittel|stehen durchschnittlich] {avgWinT}[ je Trade| pro Trade|], [auf der Sollseite|bei den Verlierern|auf der Minusseite] [aber|dagegen|hingegen] {avgLossT}.',
        '[Rechne einmal|Stell dir vor|Ein Gedankenspiel]: [ein Gewinner und ein Verlierer|je ein Treffer und ein Fehlschlag|ein Plus-Trade und ein Minus-Trade] [ergeben zusammen|bringen zusammen|ergeben] {avgWinT} [minus|abzüglich|weniger] {avgLossT}[ – also ein Minus| – unterm Strich negativ|].',
        '[Ein typischer Verlust|Ein Verlierer] [kostet dich|schlägt bei dir mit] {avgLossT}[ zu Buche|], [ein typischer Gewinn|ein Gewinner] [bringt nur|bringt|liefert] {avgWinT}.',
        '[Deine Verlierer|Die Verlustgeschäfte|Die Fehlschläge] [wiegen schwerer als die Gewinner|sind größer als die Treffer|fallen deutlich größer aus]: [{avgLossT} gegen {avgWinT} im Mittel|im Schnitt {avgLossT} Minus, aber nur {avgWinT} Plus|{avgLossT} auf der einen, {avgWinT} auf der anderen Seite][ – so frisst ein Fehlschlag mehr als einen Treffer| – ein einziger Fehlschlag macht mehrere Treffer zunichte|].',
        '[Unterm Strich zählt nicht nur, wie oft du richtig liegst|Die Trefferquote ist nur die halbe Wahrheit|Wie oft du gewinnst, ist nur ein Teil der Rechnung], [sondern auch, wie viel|denn entscheidend ist auch, wie viel] [ein Treffer bringt und ein Fehlschlag kostet|ein Gewinner einbringt und ein Verlierer kostet]: [bei dir {avgWinT} gegen {avgLossT}|in deinem Fall {avgWinT} zu {avgLossT}].',
      ],
      sMuster: [
        { if: 'traegt', t: '[Noch trägt das|Noch geht die Rechnung auf], weil {winT} deiner Trades im Plus enden[ – lässt die Quote nach, kippt das Verhältnis|; schon ein paar Fehlschläge mehr drehen das Bild|].' },
        { if: '!traegt', t: '[Damit sich das trägt,|Damit die Rechnung aufgeht,|Für eine ausgeglichene Bilanz] [bräuchte es deutlich mehr Treffer als {winT}|wäre eine weit höhere Quote als {winT} nötig|müsste die Quote klar über {winT} liegen][ – oder kleinere Verluste| – oder eben kleinere Verlierer|, alternativ kleinere Verluste|].' },
        '[Ein verbreitetes Muster|Viele kennen das|Ein typisches Bild]: [Gewinne früh mitnehmen, Verluste laufen lassen|beim Plus schnell raus, beim Minus abwarten|Gewinner kurz, Verlierer lang halten] – [dann braucht es eine sehr hohe Trefferquote|so muss die Trefferquote sehr hoch sein|das trägt nur mit sehr vielen Treffern].',
        '[Rechnerisch|Mathematisch|Unterm Strich] [muss|müsste] [die Trefferquote|der Anteil der Gewinner|die Quote] [umso höher sein|deutlich steigen], je [größer die Verluste im Vergleich zu den Gewinnen sind|schwerer die Verlierer wiegen|kleiner die Gewinner ausfallen].',
        '[Oft steckt Hoffnung dahinter|Häufig ist es Hoffnung|Meist ist es das Warten auf die Erholung]: [ein Verlierer bleibt im Depot, bis er sich erholt hat|man hält am Minus fest, bis es wieder passt|der Verkauf im Minus fühlt sich wie ein Eingeständnis an] – [und wird dabei größer|und wächst dabei weiter|und kostet so am Ende mehr].',
        '[Die Rechnung lässt sich von zwei Seiten verbessern|Es gibt zwei Stellschrauben|Zwei Wege führen aus der Schieflage]: [kleinere Verlierer oder größere Gewinner|Verluste früher begrenzen oder Gewinner länger halten|ein enger Stopp oder mehr Geduld beim Plus][ – beides wirkt| – am besten beides|].',
      ],
      sStopp: [
        '[Von Anfang an|Gleich bei der Order|Schon beim Öffnen einer Position|Direkt zum Start eines Trades] [begrenzt ein Stop-Loss den Verlust|zieht ein Stop-Loss eine Verlustgrenze|legt ein Stop-Loss fest, wie viel höchstens verloren geht][ – bevor die Hoffnung mitentscheidet| – dann entscheidet nicht das Bauchgefühl|; so werden Verlierer nicht zu groß|].',
        '[Ein Trailing-Stop|Ein nachziehender Stopp|Die Trailing-Variante] [lässt Gewinne laufen|gibt Gewinnern Raum|hält Gewinner länger im Depot][ und sichert trotzdem ab| und schützt zugleich nach unten|].',
        '[Mit einem Stopp, den du vorher festlegst,|Mit einer Verlustgrenze, die schon vor der Order steht,|Mit einem vorab gesetzten Stopp] [fällt die Entscheidung nicht erst im Moment|musst du im Minus nicht mehr grübeln|entfällt das Hadern bei fallenden Kursen][ – der Schlusspunkt ist dann schon gesetzt| – das hält Verlierer klein|].',
      ],
      pT: [
        'wie lange du Verlierer im Vergleich zu Gewinnern hältst – [das Handelstagebuch zeigt es|das Tagebuch verrät es|dein Handelstagebuch hält es fest]',
        'bei welchen Trades der Verlust am größten war und [warum|was damals der Anlass war|wie es dazu kam]',
        'ob deine größten Verluste einen Stopp hatten[ – und wo er lag| oder ungeschützt liefen|]',
        'wann du Gewinner [zuletzt|bisher meist|in der Regel] geschlossen hast – [früh oder spät|nach wenigen Prozent oder mehr|nach kurzer oder langer Zeit]',
        'wie sich deine [drei|fünf] größten Verlierer [entwickelt haben|zusammensetzen] – [Branche, Größe, Anlass|Haltedauer und Anlass|Größe und Haltedauer]',
      ],
    },
    beispiel(d) { const w = d.int(50, 3000); return { closedT: String(d.int(5, 90)), winT: `${d.int(20, 80)} %`, avgWinT: eur(w), avgLossT: eur(w * d.num(1.2, 4, 2)) }; },
  }),

  // ---------------------------------------------------------------- gute Bilanz
  tipp('gut', {
    label: 'gute Bilanz',
    rules: {
      titel: ['Gute Bilanz deiner Trades', 'Starke Bilanz bei deinen Trades', 'Deine Trades laufen gut', 'Gewinne klar größer als Verluste'],
      kurz: ['Profit-Faktor {pfT}: Deine Gewinne sind deutlich größer als deine Verluste. Bleib bei deinem Vorgehen.', '[Mit einem Profit-Faktor von|Bei Profit-Faktor] {pfT} [übertreffen deine Gewinne die Verluste deutlich|sind deine Gewinne klar größer als die Verluste] – [bleib bei deinem Vorgehen|dein Vorgehen trägt].'],
      text: ['<anfE> <sEin>\n\n<sFaktor> [~<sMechBedeutung>|<sAcht>] <schrittE>'],
      sEin: [
        '[Von|Unter] {closedT} geschlossenen Trades waren {winT} im Plus[ – ordentlich| – eine solide Quote|].',
        '[Aus|Aus insgesamt] {closedT} [abgeschlossenen|geschlossenen|beendeten] Trades [endeten|lagen|waren] {winT} im Plus.',
        '[Deine Trefferquote|Die Quote deiner Gewinner|Der Anteil deiner Gewinner] [liegt bei|beträgt|steht bei] {winT}[ aus {closedT} geschlossenen Trades|, gemessen an {closedT} Trades|].',
        '{winT} [deiner|der] {closedT} geschlossenen Trades [endeten|lagen] im Plus[ – ordentlich|].',
        '[Mit Gewinn beendet|Im Plus geschlossen|Mit Gewinn abgeschlossen] [hast du|wurden] {winT} deiner {closedT} Trades.',
        '[Ausgewertet habe ich|Nachgezählt habe ich|Ausgewertet sind] {closedT} geschlossene Trades[ – davon {winT} im Plus|; {winT} davon endeten im Plus].',
        '[Über alle geschlossenen Trades|Bei allen abgeschlossenen Trades|Quer über deine Trades] liegt die Trefferquote bei {winT}[ ({closedT} Trades)| – gezählt sind {closedT} Trades].',
      ],
      sFaktor: [
        '[Die Summe der Gewinne ist|Deine Gewinne sind zusammen|Addiert sind deine Gewinne|Alle Gewinne zusammen sind] {pfT}-mal so groß wie [die Summe der Verluste|deine Verluste|das, was die Verlierer gekostet haben][ – ein klares Bild| – eindeutig|; das spricht für sich|].',
        '[Auf jeden Euro Verlust|Für jeden verlorenen Euro|Pro Euro Minus] [kommen bei dir|stehen bei dir|verbuchst du] {pfT} € Gewinn[ – das ist der Profit-Faktor| – so rechnet der Profit-Faktor|; genau das misst der Profit-Faktor|].',
        '[Der Profit-Faktor|Dein Profit-Faktor|Das Verhältnis von Gewinnen zu Verlusten] [liegt bei|beträgt|steht bei] {pfT}[ – auf jeden Euro Verlust kommen also {pfT} € Gewinn| – Gewinne schlagen Verluste klar|].',
      ],
      sMechBedeutung: [
        '[Ein Profit-Faktor über 1|Jeder Profit-Faktor über 1|Schon ein Wert über 1] [heißt|bedeutet|zeigt]: [unterm Strich wird verdient|die Gewinne überwiegen|die Bilanz ist positiv][ – {pfT} ist ein deutlicher Wert| – {pfT} liegt klar darüber|].',
        '[Unter 1|Ein Wert unter 1|Ein Profit-Faktor unter 1] [hieße|bedeutete|stünde für] [Verluste über Gewinnen|ein Minus unterm Strich|eine negative Bilanz][ – mit {pfT} bist du weit davon entfernt| – {pfT} ist das Gegenteil davon|; davon bist du mit {pfT} weit weg].',
      ],
      sAcht: [
        '[Damit es so bleibt,|Damit einzelne Fehlschläge das nicht kippen,|Zum Halten der Bilanz|Für die nächsten Wochen] [helfen Streuung und niedrige Gebühren|zählen weiter Streuung und Gebühren|bleiben Streuung und Gebühren wichtig|tragen Streuung und maßvolle Kosten][ – auch gute Phasen enden einmal| – Erfolg schützt nicht vor Rückschlägen|; Glück und Können sind schwer zu trennen|].',
        '[Gute Phasen|Starke Wochen|Erfolgsserien] [verleiten leicht zu größeren Positionen|machen leicht übermütig|laden zu mehr Risiko ein][ – die Positionsgröße im Blick zu behalten, schützt das Erreichte| – maßvolle Größen sichern die Bilanz|; dabei zählt Maß halten|].',
        '[Ein einzelner großer Fehlschlag|Ein schwerer Verlierer|Ein Ausreißer nach unten] [kann eine gute Bilanz schnell drücken|frisst viele kleine Gewinne|kippt schnell das Verhältnis][ – Stopps und Streuung schützen davor| – deshalb bleiben Stopps wichtig|].',
      ],
      pT: [
        'welche Trades den größten Beitrag zu deiner Bilanz geleistet haben[ – und warum| und was sie gemeinsam haben|]',
        'ob einzelne große Gewinner die Bilanz tragen[ oder viele kleine| oder die Breite|]',
        'wie sich deine Gebühren zur Summe der Gewinne verhalten',
        'wie groß deine Positionen [zuletzt|in den letzten Wochen|seit dem Saisonstart] [geworden sind|gewachsen sind|im Vergleich zum Depot sind]',
        'ob [jede|jede größere|deine größte] Position [einen Stopp hat|abgesichert ist|eine Verlustgrenze hat]',
      ],
    },
    beispiel(d) { return { pfT: nf(d.num(1.5, 4, 2), 2), closedT: String(d.int(5, 90)), winT: `${d.int(35, 85)} %` }; },
  }),

  // ---------------------------------------------------------------- viel Bargeld
  tipp('bargeld', {
    label: 'viel Bargeld',
    rules: {
      titel: ['Bargeld: {anteilT} deines Depots', 'Viel Bargeld: {anteilT}', 'Bargeldquote {anteilT}', 'Bargeld bei {anteilT} des Depots'],
      kurz: ['Bargeld schwankt nicht, bringt aber nur den Guthabenzins. Wer den WIBO-10 schlagen will, muss einen Teil investieren.', '[Bargeld ist ruhig|Bargeld schwankt nicht], [bringt aber nur den Guthabenzins|bringt nur wenig Zins] – [wer den WIBO-10 schlagen will, muss einen Teil investieren|den WIBO-10 schlägt man nur mit investiertem Geld].'],
      text: ['<anfE> <sEin>\n\n[~<sMarkt>|<sRendite>|<sMittel>] <schrittE>'],
      sEin: [
        '[Mit|Bei] {anteilT} Bargeldquote [ist dein Depot|steht dein Depot|bist du] [fast ganz an der Seitenlinie|überwiegend in bar|weitgehend nicht investiert]: {cashT} [von|bei] {equityT}[ Depotwert|].',
        'Du hältst {cashT} Bargeld bei {equityT} Depotwert[ – {anteilT}|, also {anteilT}|].',
        '[Von|Bei] {equityT} Depotwert [liegen|sind|stecken] {cashT} [als Bargeld auf dem Konto|in Bargeld|unangelegt] – [etwa|rund|gut] {anteilT}.',
        '[Deine Bargeldquote|Der Bargeldanteil|Dein Cash-Anteil] [liegt bei|beträgt|steht bei] {anteilT}: {cashT} [von|bei] {equityT}[ Depotwert|].',
        '[Größtenteils|Überwiegend|Zum großen Teil] [in bar|als Bargeld] [liegt|steckt] dein Depot – {cashT} von {equityT}, [also|das sind] {anteilT}.',
        '[Ganze |Volle |]{anteilT} deines Depotwerts [liegen in bar|sind Bargeld] – {cashT} von {equityT}.',
      ],
      sMarkt: [
        '[Ob das gut oder schlecht ist|Ob sich das auszahlt|Wie gut das funktioniert], [hängt allein vom Markt ab|entscheidet der Markt|zeigt erst der Markt][: fällt er, liegst du vorn, steigt er, bleibst du zurück| – in fallenden Phasen hilft es, in steigenden bremst es].',
        '[So viel Bargeld ist vorsichtig|Das ist eine vorsichtige Aufstellung|Eine vorsichtige Wahl]: [in schwachen Märkten hilft es, in starken bleibt man hinter dem Index zurück|bei fallenden Kursen schützt es, bei steigenden fehlt die Teilnahme|fällt der Markt, ist es ein Vorteil – steigt er, ein Nachteil gegenüber dem Index].',
        '[Bargeld wirkt wie ein Puffer|Bargeld ist ein Polster|Viel Bargeld ist wie eine Bremse] – [es dämpft Verluste und Gewinne gleichermaßen|es nimmt Schwung nach unten und nach oben|es macht das Depot ruhiger, aber auch langsamer][ gegenüber dem WIBO-10| im Vergleich zum Index|].',
      ],
      sRendite: [
        '[Bargeld|Das Geld auf dem Konto|Der Kontostand] [verliert nichts|bleibt unverändert|ist sicher], [verdient aber auch nichts|bringt aber auch keinen Ertrag|wächst aber auch nicht][ – im Rennen gegen den WIBO-10 zählt das| – gegen den WIBO-10 ein Nachteil, sobald der Markt steigt|].',
        '[Den WIBO-10 schlagen|Mit dem Index mithalten|Am Index dranbleiben] [lässt sich nur mit investiertem Geld|geht nur mit Geld im Markt|klappt nur, wenn Geld arbeitet][ – Bargeld bleibt auf dem Konto stehen| – auf dem Konto passiert nichts|; das Konto selbst bringt im Spiel nichts].',
        '[Bargeld schwankt nicht|Bargeld ist stabil|Auf dem Konto bewegt sich nichts], [bringt aber nur den Guthabenzins|verdient nur den Guthabenzins|bringt nur wenig Zins][ – den WIBO-10 schlägt man so kaum| – gegen den WIBO-10 ist das ein Handicap|].',
      ],
      sMittel: [
        '[Wer weniger Schwankung will, aber mehr Ertrag als das Konto,|Wer zwischen Konto und Aktie sucht,|Wer eine ruhige Mitte sucht,] [findet|hat|nutzt oft] [Anleihen und breit gestreute Fonds|Anleihen oder Indexfonds|Anleihen und breite Fonds][ im Spiel| an der Börse von Wiborien|].',
        '[Zwischen Bargeld und Einzelaktien|Zwischen ganz sicher und ganz riskant|Zwischen Konto und Aktie] [gibt es Abstufungen|liegen Zwischenstufen|ist Platz]: [Anleihen oder Indexfonds zum Beispiel|etwa Anleihen und Fonds|Anleihen, Fonds und breite Indexwerte][ – mit weniger Schwankung als Einzelwerte| – ruhiger als einzelne Firmen|].',
        '[Als Mittelweg gelten|Einen Mittelweg bieten|Dazwischen liegen] [Anleihen oder breit gestreute Werte|Anleihen und breit gestreute Fonds|Anleihen und Indexfonds][ – weniger Schwankung als Einzelaktien|, ruhiger als einzelne Aktien|].',
      ],
      pT: [
        'wie dein Depot im Vergleich zum WIBO-10 seit [Saisonstart|Beginn der Saison|dem Start] dasteht',
        'wie viel Bargeld du als Reserve für [Gebühren und schwache Tage|Gelegenheiten und Gebühren|ruhige Nerven] behalten [willst|möchtest]',
        'ob offene Orders einen Teil des Bargelds [binden|reservieren|blockieren]',
        'welche Anleihen oder Fonds [im Spiel|an der Börse|in der Übersicht] [gehandelt werden|notiert sind|zu finden sind] und wie sie schwanken',
        'was dein Bargeld seit [Saisonstart|einigen Wochen|dem Start] gegenüber dem WIBO-10 [gekostet|ausgemacht] hätte',
      ],
    },
    beispiel(d) { const a = d.int(70, 100); const eq = d.int(30000, 250000); return { anteilT: `${a} %`, cashT: eur(eq * a / 100), equityT: eur(eq) }; },
  }),

  // ---------------------------------------------------------------- lange überwiegend Bargeld bei steigenden Preisen (kaufkraft.js)
  tipp('kaufkraft', {
    label: 'Kaufkraft des Bargelds', len: [120, 1500],
    vars: (d) => ({ zins: !!d.zinsT, deckt: !!d.zinsT && d.deckt === true }),
    rules: {
      titel: [
        'Seit {tageT} überwiegend Bargeld', '[Schon seit|Seit] {tageT} [größtenteils|vor allem|überwiegend] in bar', 'Bargeld und Teuerung: rund {verlustT} im Spieljahr',
        'Kaufkraft: {anteilT} deines Depots in bar', '{anteilT} Bargeld bei {inflT} Inflation', 'Die Teuerung nagt am Bargeld',
      ],
      kurz: [
        'Bargeld schwankt nicht, verliert bei {inflT} Inflation aber still an Kaufkraft: auf ein Spieljahr gerechnet rund {verlustT}.',
        '[Bei|Mit] {inflT} Inflation [kostet|nimmt] dein Bargeld [auf ein Spieljahr gerechnet|übers Spieljahr|im Spieljahr] rund {verlustT} an Kaufkraft[ – leise, aber stetig| – ohne dass der Kontostand sinkt|].',
        '[Der Kontostand bleibt gleich|Auf dem Konto ändert sich nichts], die Kaufkraft [sinkt|schrumpft] [trotzdem|dennoch]: [bei|mit] {inflT} Inflation [rund|etwa] {verlustT} [je Spieljahr|im Spieljahr].',
        '{anteilT} deines Depots [liegen in bar|sind Bargeld] – bei {inflT} Inflation kostet das [rund|etwa] {verlustT} Kaufkraft [im Spieljahr|je Spieljahr][, still und ohne Kursschwankung|].',
      ],
      text: [
        '<anfE> <sEin>\n\n[~<sTeuer>|<sStill>] [?zins:<sZins> ]<schrittE>',
        '<anfE> <sEin>\n\n<sTeuer> [?zins:<sZins>\n\n][?!zins:<sStill>\n\n]<sMittel> <schrittE>',
        '<anfE> <sEin> <sKeinFehler>\n\n<sTeuer> [?zins:<sZins> ]<schrittE>',
      ],
      sEin: [
        '[Du hältst|Auf deinem Konto liegen|Dein Depot führt] {cashT} Bargeld bei {equityT} Depotwert ({anteilT})[, und das seit {schluesseT}| – so schon seit {tageT}|; gezählt habe ich {schluesseT} in dieser Lage].',
        '[Seit|Schon seit|Bereits seit] {tageT} [liegt|steckt|ruht] [der größte Teil|das meiste|der Löwenanteil] deines Depots [in bar|auf dem Konto|als Bargeld]: {cashT} von {equityT}[, also {anteilT}| – {anteilT}| ({anteilT})].',
        '[Von|Bei] {equityT} Depotwert [sind|liegen|stecken] {cashT} [Bargeld|in bar|auf dem Konto] – {anteilT}[, seit {schluesseT} in dieser Höhe| und das seit {tageT}|; so geht das seit {tageT}].',
        '{anteilT} deines Depotwerts [sind Bargeld|liegen auf dem Konto|ruhen in bar|stecken in bar]: {cashT} von {equityT}[, gezählt über {schluesseT}| – so seit {schluesseT}|; das zeigt sich seit {tageT}].',
        '[Dein Bargeld macht|Der Kontostand macht|Das Konto macht] {cashT} von {equityT} Depotwert aus – [{anteilT}, und das schon seit {tageT}|seit {schluesseT} rund {anteilT}|{anteilT} über {schluesseT} hinweg].',
        '[Gezählt|Nachgezählt|Mitgezählt] habe ich {schluesseT} [mit überwiegend Bargeld|mit viel Bargeld|in bar|mit hoher Bargeldquote]: [zurzeit|aktuell|heute|derzeit] {cashT} von {equityT} ({anteilT}).',
        '[Überwiegend|Größtenteils|Zum großen Teil] [Bargeld|in bar] – so [sieht|präsentiert sich] dein Depot [seit|nun schon seit|bereits seit] {tageT}[, heute mit {cashT} von {equityT}|: {cashT} bei {equityT} Depotwert| ({cashT} von {equityT})].',
      ],
      sKeinFehler: [
        '[Das ist kein Fehler|Falsch ist das nicht|Ein Fehler ist das nicht|Verkehrt ist das nicht]: [Bargeld ist sicher vor Kursschwankungen|auf dem Konto schwankt nichts|Kursstürze treffen Bargeld nicht|ein Börsenrutsch lässt das Konto kalt][ – das hat seinen Wert| – das beruhigt|].',
        '[Vorsichtig ist das allemal|Ruhig ist das auf jeden Fall|Sicher vor Kursschwankungen ist es|Gegen Kursstürze schützt das] – [nur eben nicht vor der Teuerung|die Teuerung allerdings trifft auch Bargeld|vor steigenden Preisen schützt es aber nicht|gegen steigende Preise hilft es aber nicht].',
        '[Bargeld hat seinen Platz|Eine Reserve ist sinnvoll|Ein Polster schadet nicht][ im Depot| in jedem Depot|] – [die Frage ist nur, wie groß sie sein muss|entscheidend ist die Größe|es kommt auf die Menge an][ und wie lange|, gerade über lange Zeit|].',
      ],
      sTeuer: [
        '[Die Preise steigen aber|Nur steigen die Preise|Zugleich ziehen die Preise an|Die Preise bleiben aber nicht stehen]: seit deinem Start um {preisT}, und [auf ein Spieljahr|übers Spieljahr|im Spieljahr gerechnet] [kostet die Teuerung dein Bargeld|nimmt die Teuerung deinem Bargeld|zehrt die Teuerung an deinem Bargeld:] rund {verlustT} Kaufkraft.',
        '[Mit|Bei] {inflT} Inflation [verliert|büßt] [dein Bargeld|dein Kontostand|das Geld auf dem Konto|deine Reserve] [auf ein Spieljahr gerechnet|übers Spieljahr|im Spieljahr] rund {verlustT} an Kaufkraft ein[, obwohl die Zahl auf dem Konto gleich bleibt| – sichtbar wird das nirgends|].',
        '[Rechne|Gerechnet|Hochgerechnet] auf ein Spieljahr: {inflT} Inflation [machen|ergeben|bedeuten] bei {cashT} [rund|etwa|ungefähr] {verlustT} weniger Kaufkraft[ – ohne dass ein Cent vom Konto geht|; auf dem Konto sieht man davon nichts| – leise, aber stetig|].',
        '[Seit deinem Start|Seit Saisonbeginn für dich|Seit du dabei bist|Seit deinem Einstieg ins Spiel] [sind die Preise um {preisT} gestiegen|haben sich die Preise um {preisT} verändert|liegt die Teuerung bei {preisT}][ – im Jahr gerechnet kostet das dein Bargeld rund {verlustT}|; aufs Spieljahr sind das rund {verlustT} Kaufkraft| – bei {cashT} auf dem Konto rund {verlustT} im Spieljahr].',
        '[Was die Teuerung ausmacht|Was die Inflation bewirkt|Der Effekt der Teuerung|Die Rechnung dazu]: [bei|mit] {inflT} [im Jahr|jährlich|pro Jahr] [schrumpft|sinkt|schmilzt] die Kaufkraft von {cashT} [um rund|um etwa|um gut] {verlustT}[ je Spieljahr| im Spieljahr|].',
      ],
      sStill: [
        '[Das passiert leise|Das geschieht unauffällig|Man merkt es kaum|Das fällt im Alltag kaum auf]: [der Kontostand bleibt stehen, nur bekommt man dafür weniger|die Zahl bleibt gleich, die Preise laufen davon|auf dem Konto bewegt sich nichts, in den Läden schon|der Betrag bleibt, sein Wert nicht].',
        '[Anders als ein Kursrutsch|Anders als bei Aktien|Anders als ein schlechter Börsentag|Anders als ein Verlusttrade] [zeigt sich dieser Verlust nicht im Depot|taucht dieser Verlust in keiner Liste auf|sieht man diesen Verlust nicht auf dem Konto|meldet sich dieser Verlust nirgends][ – er steckt in den Preisen| – er steckt in dem, was man sich dafür leisten kann|; er zeigt sich erst beim Einkauf|].',
        '[Inflation ist ein stiller Verlust|Die Teuerung arbeitet still|Kaufkraftverlust kommt ohne Meldung|Die Teuerung schickt keine Warnung][: kein roter Tag im Depot, und trotzdem weniger wert| – kein Minus auf dem Konto, aber weniger dahinter|; man sieht ihn erst im Rückblick|].',
      ],
      sZins: [
        { if: 'deckt', t: [
          '[Der Guthabenzins bringt dagegen etwa {zinsT} im Jahr|Dagegen steht der Guthabenzins mit etwa {zinsT} im Jahr|Auf der anderen Seite zahlt der Guthabenzins rund {zinsT} im Jahr] und gleicht die Teuerung [derzeit|im Moment|zurzeit] aus.',
          '[Den Ausgleich bringt der Guthabenzins|Ausgleich schafft der Guthabenzins]: [etwa|rund] {zinsT} im Jahr [decken|reichen für] [den Kaufkraftverlust derzeit|die Teuerung im Moment|den Verlust zurzeit][ vollständig| ganz|].',
        ] },
        { if: '!deckt', t: [
          '[Der Guthabenzins bringt dagegen etwa {zinsT} im Jahr|Dagegen steht der Guthabenzins mit etwa {zinsT} im Jahr|Der Guthabenzins bringt rund {zinsT} im Jahr][ – das mildert die Teuerung, gleicht sie aber nicht aus|; das fängt nur einen Teil davon auf|].',
          '[Ein Teil kommt über den Guthabenzins zurück|Etwas fängt der Guthabenzins auf|Der Guthabenzins dämpft das]: [etwa|rund] {zinsT} im Jahr[, weniger als die Teuerung kostet| – nicht genug für einen vollen Ausgleich|].',
        ] },
      ],
      sMittel: [
        '[Anleihen und breit gestreute ETFs|Anleihen oder breit gestreute Fonds|Anleihen und Indexfonds] [sind|gelten als|bieten] [ein ruhiger Mittelweg|eine ruhige Mitte|einen ruhigeren Weg] zwischen Konto und Einzelaktie[ – sie schwanken weniger als einzelne Firmen| – mit weniger Ausschlag als Einzelwerte|].',
        '[Zwischen Konto und Einzelaktie|Zwischen ganz sicher und ganz riskant|Zwischen Bargeld und Einzelwerten] [liegen Abstufungen|gibt es Zwischenstufen|ist Platz]: [etwa Anleihen und breit gestreute ETFs|Anleihen oder Indexfonds zum Beispiel|Anleihen, Fonds und breite Indexwerte][ mit weniger Schwankung als Einzelwerte| – ruhiger als einzelne Firmen|].',
        '[Wer weniger Schwankung will als bei Einzelaktien|Wer zwischen Konto und Aktie sucht|Wer es ruhig mag, aber nicht ganz ohne Ertrag], [findet|hat] [Anleihen und breit gestreute Fonds|Anleihen oder ETFs|Anleihen und Indexfonds][ im Spiel| an der Börse von Wiborien|].',
      ],
      pT: [
        'was die Karte „Inflation & Kaufkraft“ im Depot [zu deinem Bargeld|über deine Kaufkraft|zu Preisindex und realer Rendite] zeigt',
        'wie hoch deine reale Rendite [nach Abzug der Teuerung|im Vergleich zur gewöhnlichen|in der Karte „Inflation & Kaufkraft“] ausfällt',
        'welche Anleihen oder ETFs [im Spiel|an der Börse|in der Übersicht] [notiert sind|zu finden sind|gehandelt werden] und wie stark sie schwanken',
        'wie viel Bargeld du als Reserve [behalten willst|wirklich brauchst|für Gebühren und Gelegenheiten halten möchtest]',
        'wie sich der Preisindex [seit deinem Start|in den letzten Wochen|in dieser Saison] [entwickelt hat|verändert hat][ – er steht in der Karte „Inflation & Kaufkraft“|]',
      ],
    },
    beispiel(d) {
      const eq = d.int(30000, 250000), a = d.int(70, 100), cash = eq * a / 100, infl = d.num(1, 6, 1), loss = cash * infl / 100;
      const tage = d.int(8, 60), z = d.r() < 0.5 ? cash * d.num(0.005, 0.05, 3) : 0;
      return {
        tageT: `${tage} Handelstagen`, schluesseT: `${tage} Handelsschlüssen`, inflT: pT(infl), verlustT: eur(loss), cashT: eur(cash), equityT: eur(eq), anteilT: `${a} %`,
        preisT: sp(d.num(0.2, 8, 2), 2), ...(z >= 1 ? { zinsT: eur(z), deckt: z >= loss } : {}),
      };
    },
  }),

  // ---------------------------------------------------------------- nichts Auffälliges
  tipp('ok', {
    label: 'nichts Auffälliges',
    rules: {
      titel: ['Nichts Auffälliges', 'Keine Auffälligkeiten', 'Alles im Rahmen', 'Kein Warnsignal'],
      kurz: ['Dein Depot ist gestreut, Gebühren und Risiken halten sich im Rahmen. Weiter so.', '[Gestreut, mit maßvollen Gebühren und Risiken|Streuung, Gebühren und Risiken im Rahmen] – [weiter so|so darf es bleiben].'],
      text: ['<anfE> <sEin>\n\n[~<sGeprueft>|<sBeobachten>] <schrittE>'],
      sEin: [
        '[Geprüft habe ich|Durchgesehen habe ich|Angeschaut habe ich] [~&Klumpenrisiko|Branchen|Gebühren|Hebelprodukte|Leerverkäufe|Stopps|Trefferquote] – [nirgends schlägt etwas aus|ohne Befund|alles im Rahmen][?nPosT: bei {nPosT} und {equityT} Depotwert|].',
        '[Bei|In deinem Depot mit|Mit] [?nPosT:{nPosT} und ]{equityT} Depotwert [finde ich|zeigt sich|sehe ich] [nichts Auffälliges|kein Warnsignal|keinen Grund zur Sorge][ in [~&Streuung|Gebühren|Hebel|Stopps]|].',
        '[Alles im Rahmen|Kein Warnsignal|Nichts Auffälliges] – [so lautet mein Befund|das ist das Ergebnis meiner Prüfung][?nPosT: für {nPosT} und {equityT} Depotwert][?!nPosT: bei {equityT} Depotwert].',
        '[Klumpenrisiko, Branchen, Gebühren, Hebel und Stopps|Streuung, Kosten, Hebel und Stopps|Branchen, Gebühren und Absicherung] [sind|wirken] [unauffällig|im grünen Bereich|ohne Befund][?nPosT: – bei {nPosT} und {equityT} Depotwert|].',
        '[Ausgewogen|Unauffällig|Ruhig] [wirkt|ist] dein Depot[?nPosT: mit {nPosT} und {equityT}][?!nPosT: mit {equityT}][ – kein Punkt der Prüfung schlägt aus| – ich finde nichts, was hervorsticht|].',
      ],
      sGeprueft: [
        '[Kein Wert wiegt zu schwer|Keine Position dominiert|Kein Einzelwert sticht heraus], [die Gebühren sind maßvoll|die Kosten bleiben im Rahmen|die Gebühren fallen nicht aus dem Rahmen], [Hebel und Margin sind unauffällig|Hebel und Leerverkauf machen keinen Druck|Margin und Hebel bleiben ruhig].',
        '[Die Gewichte sind ausgewogen verteilt|Das Depot ruht auf mehreren Beinen|Die Last verteilt sich auf mehrere Werte][, und|;] [an den Kosten gibt es nichts auszusetzen|die Gebühren halten sich in Grenzen|bei den Gebühren sehe ich kein Problem][ – auch Hebel und Kredit spielen keine große Rolle|; auch Hebel und Kredit bleiben im grünen Bereich|].',
      ],
      sBeobachten: [
        '[Im Blick behalten solltest du|Aufmerksam verfolgen kannst du|Beobachten solltest du vor allem] [große Meldungen, Quartalszahlen und Parlamentsbeschlüsse|Quartalszahlen, Gesetze und große Meldungen|Zinsentscheide, Quartalszahlen und Gesetze] [zu deinen Branchen|für deine Branchen|rund um deine Werte].',
        '[Ruhige Phasen sind eine gute Gelegenheit|Gerade wenn alles passt, lohnt es sich|Ohne Warnsignal bleibt Zeit], [die Termine deiner Firmen vorzumerken|den Kalender deiner Werte durchzusehen|die nächsten Quartalszahlen vorzumerken][ – Überraschungen kommen selten angekündigt|, bevor die nächste Meldung kommt|].',
      ],
      pT: [
        'welche Quartalszahlen bei deinen Werten als Nächstes [anstehen|kommen|fällig sind]',
        'welche Gesetzesvorhaben deine Branchen [betreffen|berühren|beschäftigen]',
        'wie sich dein Depot im Vergleich zum WIBO-10 [entwickelt|schlägt|hält]',
        'ob deine Stopps [noch zum aktuellen Kurs passen|nach den letzten Bewegungen noch sinnvoll liegen|mit dem Kurs mitgewachsen sind]',
        'welche Ex-Tage und Hauptversammlungen [demnächst|in den nächsten Wochen|bald] [anstehen|kommen]',
      ],
    },
    beispiel(d) { const n = d.int(3, 14); return { nPosT: d.r() < 0.8 ? `${n} Positionen` : null, equityT: eur(d.int(30000, 250000)) }; },
  }),
];

export const COACH_TIPP = Object.fromEntries(ARTEN);
/** Hinweisarten mit eigenem Zweck */
export const TIPP_ARTEN = ARTEN.map(([id]) => id.split('.')[1]);
