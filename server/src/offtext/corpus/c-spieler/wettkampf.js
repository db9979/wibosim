// Gebiet C – Wettkampf und Gemeinschaft (playerai.js): Live-Kommentar im Battle, Spielbericht nach Battle und Turnier,
// Quartals- bzw. Abschlussbrief des Fondsmanagers, Clan-Chronik, Laudatio in der Ruhmeshalle.
// Nur öffentliche Daten (Namen, Renditen, Verlauf); Zahlen fertig formatiert aus dem Modul. Keine Prognose, wer gewinnt,
// keine Empfehlung (forbid.js). Sportlicher Ton, aber ohne Spott über Unterlegene.
import { dice, FIRMEN, spieler, CLANS, TURNIERE, MODI, nf, sp } from './beispiele.js';
import { FORBID } from './forbid.js';
import { mitKontext } from '../../kontext.js';   // Kontext kx: Kommentator mit eigener Stimme (gemeinsam/stimmen.js)

const J = (x) => JSON.stringify(x);
const eu2 = (x) => `${nf(x, 2)} €`;
const RUNDEN = ['Runde 1', 'Runde 2', 'Viertelfinale', 'Halbfinale'];

// ==================================================================== Kommentator
const KOMMENTAR = {
  rahmen: [
    { if: 'turnier', t: ['im Turnier „{turnier}“', 'beim Turnier „{turnier}“', 'im Turnier „{turnier}“[?runde: ({runde})]', '[?runde:in der Begegnung der {runde} von „{turnier}“][?!runde:beim Turnier „{turnier}“]'] },
    { if: '!turnier', t: ['im Duell', 'im Battle', 'in diesem Battle', 'im Modus {modus}', 'im Battle „{modus}“'] },
  ],
  wende: ['Führungswechsel', 'Die Wende', 'Neue Spitze', 'Das Blatt wendet sich', 'Platztausch an der Spitze', 'Umschwung', 'Rollentausch'],
  zieht: ['zieht an {dahinter} vorbei', 'überholt {dahinter}', 'schiebt sich vor {dahinter}', 'verdrängt {dahinter} von der Spitze', 'übernimmt die Führung von {dahinter}', 'lässt {dahinter} hinter sich', 'setzt sich vor {dahinter}'],
  stand: ['{rVorn} gegen {rDahinter}', '{rVorn} zu {rDahinter}', '{rVorn} bei {vorn}, {rDahinter} bei {dahinter}', 'jetzt {rVorn} gegen {rDahinter}'],
  abst: ['{abstand} Prozentpunkte', 'ein Vorsprung von {abstand} Prozentpunkten', 'ein Polster von {abstand} Prozentpunkten', '{abstand} Prozentpunkte Luft'],
  offen: ['noch ist alles offen', 'die Uhr läuft weiter', 'das letzte Wort ist nicht gesprochen', 'die Antwort kann prompt kommen', 'jetzt ist {dahinter} gefordert', 'spannend bleibt es allemal', 'wer hält die Nerven?',
    // Stimme des Kommentators (Stilmarken, kontext.js): wird je nach Figur bevorzugt
    '@begeistert was für ein Krimi', '@begeistert da steht die Halle Kopf', '@begeistert genau dafür lieben wir diese Duelle',
    '@ironisch das Drehbuch liebt offenbar Wendungen', '@ironisch die Tabelle schaut ungläubig zu', '@ironisch wer hätte das beim Anpfiff gedacht',
    '@trocken der Abstand ist notiert, weiter geht es', '@skeptisch zu früh für Jubel'],
  wechsel: [
    '<wende> <rahmen>: {vorn} <zieht> – <stand>[, <offen>|].',
    '<wende>! {vorn} <zieht> <rahmen>, <stand>[ – <offen>|].',
    '{vorn} <zieht> <rahmen>: <abst>[ bei <stand>|][ – <offen>|].',
    '[Jetzt|Plötzlich|Auf einmal|Mit einem Schlag] liegt {vorn} <rahmen> vorn: <stand>, <abst>[ – <offen>|].',
    '[Was für eine Wendung|Da ist die Wende|Das ging schnell] <rahmen>: {dahinter} [verliert die Spitze an {vorn}|muss {vorn} vorbeilassen|wird von {vorn} abgefangen], <stand>.',
    // mit Kommentatorstimme und Marotte (höchstens eine je Text, Sperrzeit in kontext.js)
    { if: 'kx.autor', w: 2, t: ['<wende> <rahmen>: {vorn} <zieht>, <stand> – <offen>[?kx.marotte: – {kx.marotte}].', '{vorn} <zieht> <rahmen>, <stand>[?kx.marotte: – {kx.marotte}]; <offen>.'] },
  ],
  schlussWort: ['Schlussphase', 'Die letzten Minuten', 'Endspurt', 'Die Zielgerade', 'Die Schlussminuten', 'Letzte Runde'],
  schlussKlein: ['in der Schlussphase', 'in den letzten Minuten', 'im Endspurt', 'auf der Zielgeraden', 'in den Schlussminuten', 'kurz vor dem Schlusspfiff'],
  knappWort: ['Kopf an Kopf', 'hauchdünn', 'auf Messers Schneide', 'Haaresbreite', 'ganz eng'],
  trennt: ['Nur {abstand} Prozentpunkte trennen {a} und {b}', 'Zwischen {a} und {b} liegen nur {abstand} Prozentpunkte', '{abstand} Prozentpunkte – mehr trennt {a} und {b} nicht', 'Gerade einmal {abstand} Prozentpunkte zwischen {a} und {b}'],
  schluss: [
    { if: 'knapp', t: [
      '<schlussWort> <rahmen> – <knappWort>! <trennt>[, <offen>|].',
      '<schlussWort>, <knappWort>: <trennt> <rahmen>[ – <offen>|].',
      '<trennt> – <schlussKlein> <rahmen> ist es <knappWort>[; <offen>|].',
    ] },
    { if: '!knapp', t: [
      '<schlussWort> <rahmen>: {vorn} liegt {abstand} Prozentpunkte vor {dahinter} – [noch ist nichts entschieden|aber vorbei ist es erst mit dem Schlusspfiff|doch die Uhr tickt für beide|{dahinter} braucht jetzt einen großen Wurf].',
      '<schlussWort>! {vorn} [verteidigt|hält|verwaltet] <abst> gegen {dahinter}[ (<stand>)|][, <offen>|].',
      '[In der Schlussphase|Auf der Zielgeraden|Kurz vor Schluss] <rahmen> [führt|liegt vorn:] {vorn} mit <stand>[ – <offen>|; <offen>].',
      '{dahinter} [läuft {vorn} hinterher|jagt {vorn}|muss gegen {vorn} aufholen] – <schlussKlein> <rahmen>, <stand>[, <offen>|].',
    ] },
    { if: 'kx.autor', w: 2, t: ['<schlussWort> <rahmen>: {vorn} gegen {dahinter}, <stand> – <offen>[?kx.marotte: – {kx.marotte}].'] },
  ],
};

// ==================================================================== Spielbericht Battle
const BERICHT = {
  text: [
    { if: 'unentschieden', t: ['<remis>[?verlauf: <verlaufsatz>]'] },
    { if: '!unentschieden', t: ['<sieg>[?verlauf: <verlaufsatz>][?vorsprung: <vorsprungsatz>]', '<sieg>[?verlauf: <verlaufsatz2>]'] },
  ],
  // im Nominativ; die Sätze fordern den Fall an (<battlewort:akk>) – früher zwei Regeln je Fall
  battlewort: [
    { if: 'turnier', t: ['die Partie im Turnier „{turnier}“', 'das Duell beim Turnier „{turnier}“', '[?runde:die Begegnung der {runde} von „{turnier}“][?!runde:die Begegnung beim Turnier „{turnier}“]'] },
    { if: '!turnier', t: ['das Battle ({modus})', 'das Duell im Modus {modus}', 'das Battle „{modus}“', 'der Vergleich im Modus {modus}'] },
  ],
  gewinnt: ['gewinnt', 'entscheidet', 'holt sich', 'sichert sich', 'für sich entscheidet'],
  sieg: [
    '{sieger} gewinnt <battlewort:akk> gegen {verlierer}: {rSieger} zu {rVerlierer}.',
    '{sieger} [entscheidet|holt sich|sichert sich] <battlewort:akk> mit {rSieger} zu {rVerlierer}[ gegen {verlierer}|; {verlierer} hat das Nachsehen].',
    '[Sieg für {sieger}|{sieger} jubelt|Der Punkt geht an {sieger}]: <battlewort> endet {rSieger} zu {rVerlierer}[, {verlierer} unterliegt|, {verlierer} muss gratulieren| gegen {verlierer}].',
    '[Am Ende|Nach dem Schlusspfiff|Unterm Strich] [hat|behält] {sieger} die Nase vorn und gewinnt <battlewort:akk> gegen {verlierer} – {rSieger} zu {rVerlierer}.',
  ],
  remis: [
    'Unentschieden [im Battle ({modus})|im Duell ({modus})|<battlewortRemis>]: {a} {rA}, {b} {rB}[ – keiner kann sich absetzen| – ein Punkt für beide|].',
    '[Keine Entscheidung|Kein Sieger|Remis] [zwischen {a} und {b}|bei {a} gegen {b}]: {rA} gegen {rB}[ im Modus {modus}|][, die Waage bleibt im Gleichgewicht|].',
  ],
  battlewortRemis: [{ if: 'turnier', t: ['beim Turnier „{turnier}“'] }, { if: '!turnier', t: ['im Modus {modus}', 'im Battle „{modus}“'] }],
  verlaufsatz: [
    { if: 'wechsel1 & !unentschieden', t: ['[Die Führung wechselte einmal|Einmal ging die Führung hin und her|Ein Führungswechsel prägte das Duell][, bis {sieger} [sie endgültig übernahm|vorn blieb|sich durchsetzte]|; danach blieb {sieger} vorn|; {verlierer} [kam nicht mehr zurück|lief danach hinterher]].'] },
    { if: 'wechsel1 & unentschieden', t: ['[Einmal wechselte die Führung zwischen {a} und {b}|Ein einziger Führungswechsel], [am Ende stand es trotzdem gleich|doch keiner setzte sich ab].'] },
    { if: 'wechselN & !unentschieden', t: ['[Die Führung wechselte {wechsel}-mal|{wechsel} Führungswechsel sah das Duell|Ganze {wechsel} Mal ging die Spitze hin und her|{wechsel}-mal tauschten {sieger} und {verlierer} die Plätze][ – ein Krimi, bis {sieger} [sich durchsetzte|den Deckel draufmachte|vorn blieb]|, ehe {sieger} [sich durchsetzte|die Nerven behielt|das bessere Ende hatte]|; {verlierer} [war immer wieder dran|gab nie auf|konnte die Führung nicht halten]].'] },
    { if: 'wechselN & unentschieden', t: ['[Die Führung wechselte {wechsel}-mal|{wechsel}-mal tauschten {a} und {b} die Plätze][ – am Ende wollte keiner nachgeben|, und doch reichte es für keinen zum Sieg].'] },
    { if: 'keinWechsel & !unentschieden', t: ['{sieger} [gab die Führung nie ab|lag von Anfang bis Ende vorn|führte vom Start weg|ließ {verlierer} nie vorbei][ – ein Start-Ziel-Sieg|; {verlierer} kam nie ganz heran|].'] },
    { if: 'keinWechsel & unentschieden', t: ['[Keiner konnte sich absetzen|Beide lagen die ganze Zeit eng beieinander|Ein Duell auf Augenhöhe von Anfang an][, bis zum Schluss|; am Ende blieb es dabei|].'] },
  ],
  verlaufsatz2: [
    { if: 'wechsel1', t: ['Nach einem Führungswechsel [setzte sich {sieger} durch|blieb {sieger} vorn|behielt {sieger} die Oberhand][?vorsprung:, der größte Vorsprung lag bei {vorsprung.pp} Prozentpunkten für {vorsprung.wer}].'] },
    { if: 'wechselN', t: ['Nach {wechsel} Führungswechseln [setzte sich {sieger} durch|hatte {sieger} das bessere Ende|behielt {sieger} die Nerven][?vorsprung:; zwischenzeitlich lag {vorsprung.wer} {vorsprung.pp} Prozentpunkte vorn].'] },
    { if: 'keinWechsel', t: ['{sieger} [führte von Beginn an|lag durchgehend vorn|gab die Spitze nie her][?vorsprung: und baute den Vorsprung zwischendurch auf {vorsprung.pp} Prozentpunkte aus][?!vorsprung:, {verlierer} blieb in Lauerstellung].'] },
  ],
  vorsprungsatz: ['[Größter Vorsprung|Den größten Abstand|Das größte Polster] [im Verlauf|zwischendurch|unterwegs]: {vorsprung.pp} Prozentpunkte für {vorsprung.wer}[ – <vZus>|].'],
  vZus: ['mehr Luft hatte niemand', 'dann wurde es wieder enger', 'danach schmolz er', 'ein Zwischenstand, der lange hielt'],
};

// ==================================================================== Spielbericht Turnier
const TURNIER = {
  text: ['<t1>[?weg: <t2>]', '<t1>[?weg: <t2>][?50: <t3>]'],
  gewinnt: ['gewinnt', 'holt sich', 'sichert sich', 'erobert', 'triumphiert beim'],
  t1: [
    '{sieger} [gewinnt|holt sich|sichert sich] „{turnier}“ ({modus}, {spieler} Spieler)[?finale: und schlägt im Finale {finale.gegner}[?finale.ergebnis: mit {finale.ergebnis}][?!finale.ergebnis: kampflos]].',
    '[Turniersieg für {sieger}|{sieger} ist Turniersieger|Der Pokal geht an {sieger}]: „{turnier}“ ({modus}, {spieler} Spieler) endet [?finale:mit einem Finalsieg über {finale.gegner}[?finale.ergebnis: ({finale.ergebnis})][?!finale.ergebnis: (kampflos)]][?!finale:mit dem Titel für {sieger}].',
    '[Im Finale von|Im Endspiel von|Ganz am Ende von] „{turnier}“ [setzt sich|behauptet sich|bleibt] {sieger}[?finale: gegen {finale.gegner}] [durch|vorn|oben][?finale.ergebnis: – {finale.ergebnis}][?finale & !finale.ergebnis: – kampflos] ({modus}, {spieler} Spieler).',
  ],
  t2: [
    '[Auf dem Weg dorthin|Zuvor|Davor|Auf dem Weg ins Finale] [blieben|scheiterten|mussten sich geschlagen geben] {wegT}.',
    '[Vor dem Finale scheiterten an {sieger}|Zuvor räumte {sieger} aus dem Weg:|Auf dem Weg von {sieger} blieben auf der Strecke:] {wegT}.',
    '{sieger} [hatte zuvor {wegT} aus dem Weg geräumt|hatte vorher {wegT} hinter sich gelassen|besiegte unterwegs {wegT}|schaltete zuvor {wegT} aus].',
  ],
  t3: ['[Ein verdienter Titel|Ein Turnier mit Ansage|Eine runde Sache|Ein Sieg mit Ansage] – [die Ruhmeshalle hat einen neuen Eintrag|der Name {sieger} steht jetzt in der Ruhmeshalle|Glückwunsch an {sieger}|{finalist} darf trotzdem stolz sein].'],
};

// ==================================================================== Fondsbrief
const FONDS = {
  text: ['<f1> <f2> <f3> <f4>', '<f1> <f2> <f3>[ <f4>|]'],
  anrede: ['Liebe Anlegerinnen und Anleger', 'Liebe Anteilseignerinnen und Anteilseigner', 'Liebe Mitglieder und Anleger', 'Liebe Anlegerinnen und Anleger des {fonds}', 'Liebe Freundinnen und Freunde von {clan}'],
  f1: [
    { if: 'abschluss', t: ['<anrede>, zum Saisonende wird unser Fonds [aufgelöst und ausgezahlt|geschlossen und an euch ausgezahlt|abgewickelt – jeder Anteil wird ausgezahlt][ – hier ist mein Abschlussbrief|; Zeit für einen letzten Brief|].', '<anrede>, [das ist der letzte Brief dieser Saison|die Saison ist vorbei|der Schlussgong ist verklungen]: Der {fonds} wird [aufgelöst|abgewickelt|geschlossen] und an euch ausgezahlt.'] },
    { if: '!abschluss', t: ['<anrede>, [hier ist mein|anbei mein|wie versprochen mein|pünktlich kommt mein] {anlass} [für den {fonds}|aus dem Clan {clan}|zum {fonds}|an alle bei {clan}].', '<anrede>, [es ist wieder so weit|ein Quartal ist um|Zeit für den Rückblick|wieder liegt ein Quartal hinter uns|die Bücher sind aufgeschlagen]: Hier kommt der {anlass} [des {fonds}|für {clan}|aus dem Fondsdepot von {clan}].'] },
  ],
  f2: [
    '{seitAuflage} seit Auflage[?seitLetztemBrief:, {seitLetztemBrief} seit dem letzten Brief]: [So steht der {fonds} da|Das ist der Stand im {fonds}|So sieht die Bilanz von {clan} aus], [ein Anteil ist {anteilswert} wert|bei einem Anteilswert von {anteilswert}][?plus: – <plusZus>][?!plus: – <minusZus>].',
    '[Zum Stand|Zu den Zahlen|Kurz zur Lage]: [Mit {anteilswert} je Anteil|Bei {anteilswert} je Anteil] [liegt|steht] der {fonds} {seitAuflage} seit Auflage[?seitLetztemBrief: ({seitLetztemBrief} seit dem letzten Brief)][?plus: – <plusZus>][?!plus: – <minusZus>].',
    '[Der Anteilswert[ des {fonds}|] steht bei {anteilswert}|Ein Anteil[ am {fonds}| von {clan}|] ist {anteilswert} wert|Der Wert je Anteil liegt[ für {clan}|] bei {anteilswert}], {seitAuflage} seit Auflage[?seitLetztemBrief: und {seitLetztemBrief} seit dem letzten Brief][?plus: – <plusZus>][?!plus: – <minusZus>].',
    '[Seit Auflage|Seit dem Start|Seit der ersten Einlage] [steht|liegt|notiert] der [Fonds|{fonds}|Clan-Fonds von {clan}] bei {seitAuflage}[?seitLetztemBrief:, seit dem letzten Brief bei {seitLetztemBrief}]; [ein Anteil kostet|der Anteilswert beträgt] {anteilswert}[?plus:, <plusZus>][?!plus:, <minusZus>].',
  ],
  plusZus: ['dafür danke ich für euer Vertrauen', 'ein Ergebnis, mit dem wir leben können', 'die Richtung stimmt bisher', 'das freut mich für alle Anteilseigner', 'ein Stand, auf den {clan} stolz sein darf', 'bisher geht die Rechnung auf', 'kein Grund zum Übermut, aber ein Grund zur Freude', 'das Team im Clan hat gut gearbeitet', 'ein ordentliches Zwischenergebnis', 'das ist mehr, als ich zum Start erwartet hatte'],
  minusZus: ['das gefällt mir nicht, und ich sage es offen', 'kein Ergebnis zum Feiern', 'ich stehe dafür gerade', 'auch das gehört zur ehrlichen Bilanz', 'das ärgert mich selbst am meisten', 'schönreden werde ich das nicht', 'die Verantwortung dafür trage ich', 'ein Rückschlag, den ich offen benenne', 'hier gibt es nichts zu beschönigen', 'das tut weh, gehört aber dazu'],
  f3: [
    { if: 'pos', t: [
      '[Gewichtet nach Anteil [?pos1:führt][?!pos1:führen]|Vorn im Depot [?pos1:steht][?!pos1:stehen]|Das meiste Geld steckt in] {posT}; [{barreserve} liegen als Reserve bereit|{barreserve} halten wir in bar|die Barreserve: {barreserve}].',
      '[?pos1:[Unser Schwergewicht ist|Der wichtigste Wert im Depot ist|Zum Fundament des {fonds} gehört]][?!pos1:[Unsere Schwergewichte sind|Die wichtigsten Werte im Depot sind|Zum Fundament des {fonds} gehören]] {posT}[, dazu kommen {barreserve} in bar| – plus {barreserve} Barreserve].',
      '[?pos1:[Größte Position|Die größte Position|Am stärksten gewichtet] ist][?!pos1:[Größte Positionen|Die größten Positionen|Am stärksten gewichtet] sind] {posT}; [als Barreserve liegen {barreserve} bereit|in bar halten wir {barreserve}|die Barreserve beträgt {barreserve}].',
      '[?pos1:[Im Fonds liegt vor allem|Den Kern des Fonds bildet|Schwerpunkt ist]][?!pos1:[Im Fonds liegen vor allem|Den Kern des Fonds bilden|Schwerpunkte sind]] {posT}, [dazu {barreserve} Barreserve|ergänzt um {barreserve} in bar|und {barreserve} sind Bargeld].',
    ] },
    { if: '!pos', t: [
      '[Der {fonds} hält derzeit nur Bargeld|Im Moment ist der {fonds} komplett in bar|Wir halten im {fonds} gerade ausschließlich Bargeld|Aktien hat der {fonds} gerade keine] ({barreserve} Barreserve)[ – <barZus>|; <barZus>].',
      '[Unser Depot|Das Fondsdepot von {clan}|Das Depot des {fonds}] [ist leer geräumt|besteht gerade nur aus Bargeld|enthält derzeit keine Aktien]: {barreserve} Barreserve[ – <barZus>|].',
    ] },
  ],
  barZus: ['das gibt Spielraum', 'Ruhe im Depot', 'abwarten ist auch eine Entscheidung', 'die Kasse ist voll'],
  f4: [
    '[Bisher|Seit Auflage|Bis heute] [gab es im {fonds}|liefen im {fonds}|zählt der {fonds}|verbuchte der {fonds}] {geschaefte} Geschäfte, [die Verwaltungsgebühren summieren sich auf {gebuehrenBisher}|an Verwaltungsgebühren fielen {gebuehrenBisher} an|die Kosten betragen zusammen {gebuehrenBisher}|{gebuehrenBisher} gingen an Verwaltungsgebühren ab][?anleger:[ bei {anleger} Beteiligten|, verteilt auf {anleger} Anlegerinnen und Anleger|]]<schluss>',
    '[Zur Transparenz|Offen gesagt|Der Vollständigkeit halber|Für die Bücher|Damit nichts im Dunkeln bleibt] [beim {fonds}|aus dem Clan {clan}|für den {fonds}]: {geschaefte} Geschäfte [und|bei] {gebuehrenBisher} Verwaltungsgebühren[?anleger:[, {anleger} Anlegerinnen und Anleger| für {anleger} Beteiligte]]<schluss>',
    '[Ein Blick auf die Kosten|Und die Kosten|Zu den Gebühren]: [{gebuehrenBisher} Verwaltungsgebühren bei {geschaefte} Geschäften|{geschaefte} Geschäfte haben {gebuehrenBisher} Verwaltungsgebühren gekostet|bei {geschaefte} Geschäften kamen {gebuehrenBisher} an Gebühren zusammen] [im {fonds}|für {clan}|seit Auflage]<schluss>',
  ],
  schluss: [{ if: 'manager', t: ['. <gruss>, {manager}.', '. <gruss>, {manager} ({clan}).', '. <gruss> – {manager}.'] }, { if: '!manager', t: ['.', '. <gruss>, euer Fondsmanagement.'] }],
  gruss: ['Herzliche Grüße', 'Mit Gruß aus dem Clan', 'Viele Grüße aus dem Fondsdepot', 'Bleibt dabei', 'Wir lesen uns', 'Mit Dank und Gruß', 'Euer Vertrauen ist mir wichtig – bis bald', 'Gute Geschäfte euch allen', 'Auf eine starke nächste Runde', 'Bis zum nächsten Brief', 'Auf ein Wiedersehen im Clan', 'Danke fürs Mitmachen', 'Mit sportlichem Gruß', 'Danke für euer Vertrauen'],
};

// ==================================================================== Clan-Chronik
const CHRONIK = {
  text: ['<c1>[?bester: <c2>][?tour | battle: <c3>][?fonds: <c4>]', '<c1>[?bester: <c2>][?fonds: <c4>][?tour | battle: <c3>]'],
  c1: [
    { if: 'platz', t: [
      '[Saison {saison}|Chronik der Saison {saison}|Saison {saison}, Kapitel {clan}]: {clan} [beendet die Saison auf|landet auf|schließt die Saison auf|beschließt die Saison auf|kommt ins Ziel auf] Platz {platz} der Clan-Rangliste [(Ø {schnittRendite})|mit Ø {schnittRendite}|bei einem Schnitt von {schnittRendite}][ mit {mitglieder} Mitgliedern|, {mitglieder} Mitglieder stark|].',
      'Saison {saison} [im Rückblick|in der Chronik|zu Protokoll|in Zahlen]: {clan} ({kuerzel}) [kommt|landet|steht am Ende] mit [Ø {schnittRendite}|einem Schnitt von {schnittRendite}] auf Platz {platz}[ der Clan-Rangliste|][, getragen von {mitglieder} Mitgliedern|, mit {mitglieder} Köpfen|].',
      'Platz {platz} der Clan-Rangliste: [So endet|Das ist die Bilanz] [Saison {saison}|die Saison {saison}] für {clan} ({kuerzel})[, Ø {schnittRendite}| mit einem Schnitt von {schnittRendite}][, {mitglieder} Mitglieder stark|].',
      '{clan} ({kuerzel}) [schließt|beendet|beschließt] Saison {saison} auf Platz {platz} der Clan-Rangliste[ – Ø {schnittRendite}| bei einem Schnitt von {schnittRendite}| mit {schnittRendite} im Schnitt][, mit {mitglieder} Mitgliedern|, {mitglieder} Köpfe stark|; <platzZus>|].',
      'Mit {mitglieder} Mitgliedern und [Ø {schnittRendite}|einem Schnitt von {schnittRendite}] [landet|kommt] {clan} in Saison {saison} auf Platz {platz} der Clan-Rangliste.',
      '[Für|Bei] {clan} ({kuerzel}) steht nach Saison {saison} Platz {platz} der Clan-Rangliste zu Buche[ (Ø {schnittRendite})|, im Schnitt {schnittRendite}| bei Ø {schnittRendite}][, getragen von {mitglieder} Mitgliedern|; <platzZus>|].',
      'Ein Schnitt von {schnittRendite}, Platz {platz} der Clan-Rangliste: [Das ist|So lautet] die Bilanz von {clan} in Saison {saison}[, {mitglieder} Mitglieder stark|].',
    ] },
    { if: '!platz', t: ['[Saison {saison}|Chronik der Saison {saison}|Saison {saison} bei {kuerzel}]: {clan} [spielt|bestreitet|absolviert] die Saison mit {mitglieder} Mitgliedern [ohne Wertung in der Clan-Rangliste|außerhalb der Clan-Wertung|ohne Platz in der Rangliste][ – <ohneZus>|; <ohneZus>].', 'Saison {saison} [im Rückblick|in der Chronik]: {clan} ({kuerzel}) [bleibt|steht] mit {mitglieder} Mitgliedern außerhalb der Clan-Wertung[; <ohneZus>|].', '{clan} ({kuerzel}) [bleibt|steht] in Saison {saison} ohne Platz in der Clan-Rangliste[ – <ohneZus>|]; {mitglieder} Mitglieder spielen mit.', 'Ohne Wertung in der Clan-Rangliste [beendet|absolviert] {clan} Saison {saison}[, {mitglieder} Mitglieder stark|][; <ohneZus>|].'] },
  ],
  platzZus: ['ein Ergebnis für die Clan-Chronik', 'die Konkurrenz hat es bemerkt', 'nächste Saison wird neu gemischt', 'das Clanheim feiert trotzdem', 'jedes Mitglied hat beigetragen', 'die Mitglieder wollen mehr'],
  ohneZus: ['dabei sein zählt auch', 'die Wertung kommt mit mehr Aktivität', 'ein Aufbaujahr', 'der Clan sammelt Erfahrung'],
  c2: ['[Bestes Mitglied|Stärkstes Mitglied|Vorn im Clan|Die Clan-Spitze]: {bester.name} mit {bester.rendite}[ – <besterZus>|].', '{bester.name} [führt die interne Wertung an|ist das beste Mitglied|liegt clanintern vorn] ({bester.rendite})[, <besterZus>|].'],
  besterZus: ['ein Vorbild für alle', 'der Clan zieht den Hut', 'Applaus aus den eigenen Reihen', 'ein starker Auftritt'],
  c3: [
    { if: 'tour & battle', t: [
      '{siegerT} [?tour1:[gewann|holte sich|sicherte sich] das Turnier „{tour0}“][?!tour1:[holte|sammelte|brachte] {turnierN} Turniersiege [für {clan}|nach Hause|ins Clanheim]], [und insgesamt|und zusammen|dazu] [gewannen die Mitglieder|stehen für {kuerzel}|verbuchte der Clan] {battleSiege} Battles[ zu Buche|].',
      '<battleSatz>; [dazu kommt|obendrauf gibt es|außerdem steht in der Chronik] [?tour1:der Sieg von {siegerT} beim Turnier „{tour0}“][?!tour1:{turnierN} Turniersiege durch {siegerT}].',
    ] },
    { if: 'tour & !battle', t: ['[Für {clan}|Für {kuerzel}|In der Chronik von {clan}] [?tour1:[zählt|glänzt|steht] der Sieg von {siegerT} beim Turnier „{tour0}“][?!tour1:[zählen|stehen] {turnierN} Turniersiege durch {siegerT}][ – <tourZus>|].'] },
    { if: 'battle & !tour', t: ['<battleSatz>[ – <battleZus>|].'] },
  ],
  battleSatz: ['[In der Bilanz von {clan}|Für {clan}|Bei {kuerzel}|Unter dem Banner von {clan}] [stehen|zählen|glänzen] {battleSiege} gewonnene Battles', '[Die Mitglieder von {clan}|Die {kuerzel}-Mitglieder|Die Leute von {clan}] [gewannen|entschieden|holten] {battleSiege} Battles [für sich|in dieser Saison|im Saisonverlauf]'],
  battleZus: ['Turniersiege blieben diesmal aus', 'ein Turniertitel fehlt noch', 'im Duell ist der Clan eine Größe', 'auf dem Parkett ist mit ihm zu rechnen'],
  tourZus: ['ein Glanzpunkt der Saison', 'eine Trophäe für die Vitrine', 'ein Kapitel für die Clan-Geschichte', 'Battles gewann der Clan diesmal nicht'],
  c4: ['[Der Clan-Fonds von {kuerzel} schloss bei|Der {clan}-Fonds beendete die Saison bei|Der Fonds von {clan} kam auf|Der Fonds des Clans {kuerzel} stand am Ende bei] {fonds} seit Auflage[ – <fondsZus>|].', '[Beim Fonds von {clan}|Im {kuerzel}-Fonds|Im Clan-Fonds von {clan}] [stehen|standen am Ende|stehen zum Schluss] {fonds} seit Auflage[, <fondsZus>|].'],
  fondsZus: ['Abrechnung folgt mit der Auszahlung', 'ausgezahlt wird zum Saisonende', 'ein Kapitel für sich', 'eine gemeinsame Bilanz'],
};

// ==================================================================== Laudatio
const LAUD_S = {
  text: ['<l1> <l2>', '<l1> <l2> <l3>'],
  ehrt: ['Die Ruhmeshalle ehrt {sieger}', 'Ein Platz in der Ruhmeshalle für {sieger}', 'Die Börse von Wiborien verneigt sich vor {sieger}', 'Ehre, wem Ehre gebührt: {sieger}', 'Applaus für {sieger}'],
  l1: [
    '<ehrt>: Mit {rendite} gewinnt {sieger} die Saison {saison}[?zweiter: vor {zweiter.name} ({zweiter.rendite})[?dritter: und {dritter.name} ({dritter.rendite})]].',
    '<ehrt> – [Saisonsieg|Platz 1|den Titel] in Saison {saison} mit {rendite}[?zweiter:, vor {zweiter.name} ({zweiter.rendite})[?dritter: und {dritter.name} ({dritter.rendite})]].',
    '[Saison {saison} ist entschieden|Die Krone von Saison {saison} ist vergeben|Saison {saison} hat ihre Spitze]: {sieger} [gewinnt|holt den Titel|steht ganz oben] mit {rendite}[?zweiter:[, {zweiter.name} folgt mit {zweiter.rendite}|, dahinter {zweiter.name} ({zweiter.rendite})]].',
    '{sieger} [gewinnt|holt|entscheidet] Saison {saison} [mit {rendite}|für sich – {rendite} stehen zu Buche][?zweiter:[; {zweiter.name} folgt mit {zweiter.rendite}|, vor {zweiter.name} ({zweiter.rendite})]].',
    '{rendite} [reichen|genügen] {sieger} für den Sieg in Saison {saison}[?zweiter:[, {zweiter.name} kommt auf {zweiter.rendite}|; dahinter {zweiter.name} mit {zweiter.rendite}]].',
    'Mit {rendite} [an der Spitze|ganz vorn]: {sieger} [gewinnt|holt] Saison {saison}[?zweiter:, vor {zweiter.name} ({zweiter.rendite})[?dritter: und {dritter.name} ({dritter.rendite})]].',
    'Am Ende von Saison {saison} steht {sieger} ganz oben[ – mit {rendite}| ({rendite})][?zweiter:; {zweiter.name} folgt mit {zweiter.rendite}].',
    'Wer gewinnt Saison {saison}? {sieger}, mit {rendite}[?zweiter:[ – vor {zweiter.name} ({zweiter.rendite})|; {zweiter.name} wird Zweiter mit {zweiter.rendite}]].',
    'Der Saisonsieg in Saison {saison} gehört {sieger}[: {rendite}| mit {rendite}][?zweiter:, vor {zweiter.name} ({zweiter.rendite})].',
  ],
  l2: [
    { if: 'depots', t: ['Keines der {gewerteteDepots} gewerteten Depots [kam an das von {sieger} heran|lag vor dem von {sieger}][ – <lZus>|; <lZus>].', '[Am Ende|Zum Schluss] [stand|lag] {sieger} vor allen {gewerteteDepots} gewerteten Depots[ – <lZus>|; <lZus>].', '[Unter {gewerteteDepots} gewerteten Depots lag am Ende keines vor dem von {sieger}|Von {gewerteteDepots} gewerteten Depots war keines besser als das von {sieger}|{gewerteteDepots} Depots in der Wertung, und keines kam an {sieger} heran|{sieger} ließ {gewerteteDepots} gewertete Depots hinter sich][ – <lZus>|; <lZus>].'] },
    { if: '!depots', t: ['Das ganze Feld blieb hinter {sieger}[ – <lZus>|; <lZus>].', 'Kein anderes Depot [schnitt besser ab|hielt mit][ – <lZus>|; <lZus>].', '[Am Ende lag kein Depot vor dem von {sieger}|Kein Depot kam am Ende an {sieger} heran|Niemand war am Ende besser als {sieger}|{sieger} ließ am Ende das ganze Feld hinter sich][ – <lZus>|; <lZus>].'] },
  ],
  lZus: ['eine Leistung über die ganze Saison', 'Beständigkeit zahlt sich aus', 'ein verdienter Eintrag', 'Respekt vom ganzen Parkett', 'so sieht ein Saisonsieg aus', 'das Parkett applaudiert', 'ein Name für die Ehrentafel'],
  l3: ['<verfolger_cap> [verdient|verdienen] ebenfalls Applaus – [die nächste Saison wartet|zur nächsten Saison wird neu gemischt|bald startet die nächste Runde].', '[Ein Gruß geht an|Glückwunsch auch an|Anerkennung für] <verfolger> – [die nächste Saison wartet|zur nächsten Saison wird neu gemischt|die Jagd auf {sieger} beginnt von vorn|bald startet die nächste Runde].'],
  verfolger: [{ if: 'zweiter & dritter', t: ['{zweiter.name} und {dritter.name}', 'die Verfolger {zweiter.name} und {dritter.name}'] }, { if: 'zweiter & !dritter', t: ['{zweiter.name}', 'den ärgsten Verfolger {zweiter.name}'] }, { if: '!zweiter', t: ['alle, die mitgespielt haben', 'das ganze Feld'] }],
  verfolger_cap: [{ if: 'zweiter & dritter', t: ['Auch {zweiter.name} und {dritter.name}'] }, { if: 'zweiter & !dritter', t: ['Auch {zweiter.name}'] }, { if: '!zweiter', t: ['Auch alle anderen im Feld'] }],
};
const LAUD_J = {
  text: ['<j1> <j2>', '<j1> <j2>[ <j3>|]'],
  j1: [
    'Jahresmeister im Spieljahr {jahr}: {meister} sammelt {punkte} Karrierepunkte in den Saisons {von} bis {bis}[?zweiter: und verweist {zweiter.name} ({zweiter.punkte})[?dritter: sowie {dritter.name} ({dritter.punkte})] auf die Plätze].',
    '[Die Jahreskrone im Spieljahr {jahr}|Der Meistertitel des Spieljahres {jahr}|Der Titel für Spieljahr {jahr}] geht an {meister}: {punkte} Karrierepunkte aus den Saisons {von} bis {bis}[?zweiter:, vor {zweiter.name} ({zweiter.punkte})[?dritter: und {dritter.name} ({dritter.punkte})]].',
    '{meister} ist Jahresmeister im Spieljahr {jahr} – [mit|dank] {punkte} Karrierepunkten aus den Saisons {von} bis {bis}[?zweiter:; {zweiter.name} folgt mit {zweiter.punkte}[?dritter:, {dritter.name} mit {dritter.punkte}]].',
    '{punkte} Karrierepunkte aus den Saisons {von} bis {bis}: Damit [wird|ist] {meister} Jahresmeister im Spieljahr {jahr}[?zweiter:[, vor {zweiter.name} ({zweiter.punkte})|; {zweiter.name} folgt mit {zweiter.punkte}]].',
    'Im Spieljahr {jahr} [führt kein Weg an {meister} vorbei|ist {meister} nicht zu schlagen]: {punkte} Karrierepunkte aus den Saisons {von} bis {bis}[?zweiter:, {zweiter.name} folgt mit {zweiter.punkte}].',
    'Nach den Saisons {von} bis {bis} steht fest: {meister} ist Jahresmeister im Spieljahr {jahr}[ mit {punkte} Karrierepunkten| – {punkte} Karrierepunkte][?zweiter:; dahinter {zweiter.name} ({zweiter.punkte})].',
    'Ganz oben im Spieljahr {jahr} steht {meister} mit {punkte} Karrierepunkten aus den Saisons {von} bis {bis}[?zweiter:[ – vor {zweiter.name} ({zweiter.punkte})[?dritter: und {dritter.name} ({dritter.punkte})]|]].',
    'Glückwunsch an {meister}: [Der Titel|Die Jahreskrone] im Spieljahr {jahr} [ist verdient|geht an die richtige Adresse] – {punkte} Karrierepunkte aus den Saisons {von} bis {bis}.',
  ],
  j2: [
    '[Vier Saisons Beständigkeit|Beständigkeit über vier Saisons|Ein ganzes Spieljahr Konstanz|Vier Saisons ohne Durchhänger|Ausdauer über ein ganzes Spieljahr] – [dafür gibt es für {meister} den Meisterrahmen und einen Platz in der Ruhmeshalle|das belohnt die Ruhmeshalle bei {meister} mit dem Meisterrahmen|der Meisterrahmen für {meister} ist verdient|{meister} bekommt dafür den Meisterrahmen][; <jZus>|].',
    '{meister} [war|blieb|zeigte sich] [über vier Saisons|ein ganzes Spieljahr lang|Saison für Saison] [beständig|vorn dabei|in Form][ und trägt nun den Meisterrahmen| – die Ruhmeshalle hat einen neuen Eintrag| – der Meisterrahmen gehört verdient {meister}][; <jZus>|].',
  ],
  jZus: ['Respekt vom ganzen Parkett', 'so sieht Ausdauer aus', 'ein Titel, der Geduld verlangt', 'Glückwunsch aus ganz Wiborien', 'das Parkett zieht den Hut'],
  j3: ['[Glückwunsch auch an|Ein Gruß an|Anerkennung für] <verfolger> – [das nächste Jahr beginnt jetzt|die Karrierepunkte zählen wieder von vorn|Revanche gibt es im nächsten Spieljahr|die Jagd auf {meister} beginnt von vorn].'],
  verfolger: LAUD_S.verfolger,
};

const komBeispiel = (salt) => (i) => {
  const d = dice(i, salt);
  const [a, b] = [spieler(d), spieler(d)]; const ra = d.num(-6, 9, 2), rb = d.num(-6, 9, 2);
  const tour = d.r() < 0.3;
  const vA = ra >= rb;
  return { vorn: vA ? a : b, dahinter: vA ? b : a, rVorn: sp(Math.max(ra, rb), 2), rDahinter: sp(Math.min(ra, rb), 2), abstand: nf(Math.abs(ra - rb), 2), a, b, modus: d.one(MODI),
    turnier: tour ? d.one(TURNIERE) : null, runde: tour && d.r() < 0.7 ? d.one(RUNDEN) : null, knapp: Math.abs(ra - rb) < 0.5 };
};

export const WETTKAMPF = {
  /** Kommentator, Führungswechsel. Daten: {vorn, dahinter, rVorn, rDahinter, abstand („0,85“), a, b, modus, turnier, runde} */
  'spKommentator.wechsel': {
    label: 'Battle-Kommentar: Führungswechsel', llm: 'spKommentator', len: [30, 240],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => ({ turnier: d.turnier ?? null, runde: d.runde ?? null }),
    rules: { ...KOMMENTAR, text: ['<wechsel>'] },
    beispiel: mitKontext('spKommentator.wechsel', komBeispiel('kw')),
  },
  /** Kommentator, Schlussphase. Daten wie oben plus knapp (Abstand unter 0,5 Prozentpunkten) */
  'spKommentator.schluss': {
    label: 'Battle-Kommentar: Schlussphase', llm: 'spKommentator', len: [30, 240],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => ({ turnier: d.turnier ?? null, runde: d.runde ?? null, knapp: !!d.knapp }),
    rules: { ...KOMMENTAR, text: ['<schluss>'] },
    beispiel: mitKontext('spKommentator.schluss', komBeispiel('ks')),
  },
  /**
   * Spielbericht nach dem Battle. Daten: {modus, a, b, rA, rB, sieger, verlierer, rSieger, rVerlierer, unentschieden,
   * wechsel (Zahl), verlauf (genug Verlaufspunkte), vorsprung: {pp, wer}|null, turnier, runde}
   */
  'spSpielbericht.battle': {
    label: 'Spielbericht nach dem Battle', llm: 'spSpielbericht', len: [50, 480],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => ({ turnier: d.turnier ?? null, runde: d.runde ?? null, unentschieden: !!d.unentschieden, verlauf: !!d.verlauf, wechsel1: d.wechsel === 1, wechselN: d.wechsel > 1, keinWechsel: !d.wechsel, vorsprung: d.vorsprung ?? null }),
    rules: BERICHT,
    beispiel(i) {
      const d = dice(i, 'sb');
      const [a, b] = [spieler(d), spieler(d)]; const ra = d.num(-6, 9, 2), rb0 = d.num(-6, 9, 2); const remis = d.r() < 0.06; const rb = remis ? ra : rb0;   // Remis nur bei gleichem Ergebnis
      const aW = ra >= rb; const tour = d.r() < 0.3;
      return { modus: d.one(MODI), a, b, rA: sp(ra, 2), rB: sp(rb, 2), sieger: remis ? null : aW ? a : b, verlierer: remis ? null : aW ? b : a, rSieger: sp(Math.max(ra, rb), 2), rVerlierer: sp(Math.min(ra, rb), 2),
        unentschieden: remis, wechsel: d.int(0, 5), verlauf: d.r() < 0.9, vorsprung: d.r() < 0.7 ? { pp: nf(d.num(0.1, 6, 2), 2), wer: d.r() < 0.5 ? a : b } : null,
        turnier: tour ? d.one(TURNIERE) : null, runde: tour && d.r() < 0.7 ? d.one(RUNDEN) : null };
    },
  },
  /** Spielbericht des Turniers. Daten: {turnier, modus, spieler, sieger, finalist, finale: {gegner, ergebnis|null}|null, weg: [{gegner, runde}], wegT} */
  'spSpielbericht.turnier': {
    label: 'Spielbericht nach dem Turnier', llm: 'spSpielbericht', len: [50, 520],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => ({ finale: d.finale ?? null, weg: (d.weg ?? []).length > 0, wegT: d.wegT ?? '' }),
    rules: TURNIER,
    beispiel(i) {
      const d = dice(i, 'st');
      const names = Array.from({ length: 4 }, () => spieler(d)); const n = d.one([4, 8, 16]);
      const weg = names.slice(2, 2 + d.int(0, 2)).map((g, k) => ({ gegner: g, runde: RUNDEN[k + 2] ?? 'Runde 1' }));
      const kl = d.r() < 0.1;
      return { turnier: d.one(TURNIERE), modus: d.one(MODI), spieler: n, sieger: names[0], finalist: names[1], finale: { gegner: names[1], ergebnis: kl ? null : `${sp(d.num(-3, 8, 2), 2)} zu ${sp(d.num(-6, 3, 2), 2)}` },
        weg, wegT: weg.map((x) => `${x.gegner} (${x.runde})`).join(' und ') };
    },
  },
  /**
   * Fondsbrief (playerai.js fundFacts). Daten: {fonds, clan, manager, anlass, abschluss, anteilswert, seitAuflage,
   * seitLetztemBrief, groesstePositionen: [{wert, anteil, seitKauf}], posT, barreserve, geschaefte, gebuehrenBisher, anleger, plus}
   */
  spFondsbrief: {
    label: 'Brief des Fondsmanagers', llm: 'spFondsbrief', len: [100, 700],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => ({ abschluss: !!d.abschluss, pos: (d.groesstePositionen ?? []).length > 0, pos1: (d.groesstePositionen ?? []).length === 1, plus: d.plus !== false, seitLetztemBrief: d.seitLetztemBrief ?? null, manager: d.manager ?? null, anleger: d.anleger ?? null }),
    rules: FONDS,
    beispiel(i) {
      const d = dice(i, 'fb');
      const [c, tag] = d.one(CLANS); const ps = d.some(FIRMEN, d.int(0, 3)).map((f) => ({ wert: f.name, anteil: `${d.int(5, 40)} %`, seitKauf: sp(d.num(-20, 30)) }));
      const au = d.num(-15, 25, 2); const abschluss = d.r() < 0.2;
      return { fonds: `${c} Fonds`, clan: c, manager: d.r() < 0.85 ? spieler(d) : null, anlass: abschluss ? 'Abschlussbrief zum Saisonende' : `Quartalsbrief Q${d.int(1, 4)}/${d.int(1, 6)}`, abschluss,
        anteilswert: eu2(100 * (1 + au / 100)), seitAuflage: sp(au, 2), seitLetztemBrief: d.r() < 0.6 ? sp(d.num(-8, 8, 2), 2) : null,
        groesstePositionen: ps, posT: ps.map((x) => `${x.wert} (${x.anteil})`).join(ps.length > 2 ? ', ' : ' und ').replace(/, ([^,]*)$/, ' und $1'), barreserve: `${d.int(0, 100)} %`,
        geschaefte: d.int(0, 200), gebuehrenBisher: `${d.int(0, 900).toLocaleString('de-DE')} €`, anleger: d.int(1, 20), plus: au >= 0, tag };
    },
  },
  /**
   * Clan-Chronik (playerai.js chronicle). Daten: {saison, clan, kuerzel, mitglieder, platz, schnittRendite,
   * bestesMitglied: {name, rendite}, turniersiege: [{turnier, sieger}], siegerT, battleSiege, fonds}
   */
  spClanchronik: {
    label: 'Clan-Chronik', llm: 'spClanchronik', len: [50, 560],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => { const t = d.turniersiege ?? []; return { platz: d.platz ?? null, bester: d.bestesMitglied ?? null, tour: t.length > 0, tour1: t.length === 1, tour0: t[0]?.turnier ?? '', turnierN: t.length, battle: (d.battleSiege ?? 0) > 0, fonds: d.fonds ?? null }; },
    rules: CHRONIK,
    beispiel(i) {
      const d = dice(i, 'cc');
      const [c, tag] = d.one(CLANS); const m = d.int(2, 30); const ranked = d.r() < 0.8;
      const tours = d.r() < 0.4 ? Array.from({ length: d.int(1, 3) }, () => ({ turnier: d.one(TURNIERE), sieger: spieler(d) })) : [];
      return { saison: d.int(1, 40), clan: c, kuerzel: tag, mitglieder: m, platz: ranked ? `${d.int(1, 40)} von ${d.int(40, 90)}` : null, schnittRendite: ranked ? sp(d.num(-12, 20, 2), 2) : null,
        bestesMitglied: d.r() < 0.85 ? { name: spieler(d), rendite: sp(d.num(-5, 40, 2), 2) } : null, turniersiege: tours, siegerT: [...new Set(tours.map((x) => x.sieger))].join(' und '),
        battleSiege: d.r() < 0.6 ? d.int(1, 40) : 0, fonds: d.r() < 0.4 ? sp(d.num(-15, 25, 2), 2) : null };
    },
  },
  /** Laudatio Saisonsieg. Daten: {saison, sieger, rendite, zweiter: {name, rendite}|null, dritter|null, gewerteteDepots|null} */
  'spLaudatio.saison': {
    label: 'Laudatio Saisonsieg', llm: 'spLaudatio', len: [60, 520],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => ({ zweiter: d.zweiter ?? null, dritter: d.dritter ?? null, depots: !!d.gewerteteDepots }),
    rules: LAUD_S,
    beispiel(i) {
      const d = dice(i, 'ls');
      return { saison: d.int(1, 40), sieger: spieler(d), rendite: sp(d.num(5, 60, 2), 2), zweiter: d.r() < 0.9 ? { name: spieler(d), rendite: sp(d.num(2, 30, 2), 2) } : null,
        dritter: d.r() < 0.8 ? { name: spieler(d), rendite: sp(d.num(0, 20, 2), 2) } : null, gewerteteDepots: d.r() < 0.7 ? d.int(10, 400) : null };
    },
  },
  /** Laudatio Jahresmeister. Daten: {jahr, von, bis, meister, punkte, zweiter: {name, punkte}|null, dritter|null} */
  'spLaudatio.jahr': {
    label: 'Laudatio Jahresmeister', llm: 'spLaudatio', len: [60, 520],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => ({ zweiter: d.zweiter ?? null, dritter: d.dritter ?? null }),
    rules: LAUD_J,
    beispiel(i) {
      const d = dice(i, 'lj');
      const j = d.int(1, 10);
      return { jahr: j, von: (j - 1) * 4 + 1, bis: j * 4, meister: spieler(d), punkte: d.int(150, 600), zweiter: d.r() < 0.9 ? { name: spieler(d), punkte: d.int(80, 149) } : null, dritter: d.r() < 0.8 ? { name: spieler(d), punkte: d.int(20, 79) } : null };
    },
  },
};
