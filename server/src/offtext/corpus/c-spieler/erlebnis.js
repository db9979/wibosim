// Gebiet C – Erlebnis: persönliche Texte für eine Spielerin oder einen Spieler (nur die eigenen Daten).
//   expAway        Rückkehr-Zusammenfassung „Während du weg warst“ (away.js, Einleitungssatz)
//   spWochenbrief  „Dein Depot diese Woche“ (playerai.js weekLetter)
//   spUrkunde      Urkunde für einen seltenen Erfolg (playerai.js certificate)
//   spBeispiel.*   „Erklär’s mir an einem Beispiel“: Begriff an der Spielsituation (playerai.js example)
//   stageReview    Saisonrückblick als Erzähltext (stage.js attachStory, Kennzahlen aus seasonreview.js)
// Alle Zahlen kommen fertig formatiert aus dem Modul (Zahlenprüfung: nur Zahlen aus den Daten). Keine Empfehlung, kein
// Blick auf künftige Kurse (forbid.js). Kurze Einzelsätze hängen an datenreichen Sätzen (Wiederholungsschutz).
import { dice, FIRMEN, spieler, nf, sp, seur } from './beispiele.js';
import { mitKontext } from '../../kontext.js';   // Kontext kx (persönlicher Bezug, Kalender)
import { FORBID } from './forbid.js';

const J = (x) => JSON.stringify(x);
const eurT = (x) => `${Math.round(x).toLocaleString('de-DE')} €`;

// ==================================================================== Rückkehr
const AWAY = {
  text: [
    { if: 'zweiter', t: ['<s1> <s2>'] },
    { if: '!zweiter', t: ['<s1>'] },
    // Kontext: ein persönlicher Fakt (eigener Depotwert, Watchlist, Rangliste, Clan)
    { if: 'kx.ich & zweiter', w: 2, t: ['<s1> <kx_ich_eins>', '<s1> <s2> <kx_ich_eins>'] },
    { if: 'kx.ich & !zweiter', w: 2, t: ['<s1> <kx_ich_eins>'] },
  ],
  gruss: ['Willkommen zurück', 'Schön, dass du wieder da bist', 'Da bist du ja wieder', 'Hallo und willkommen zurück', 'Willkommen zurück an der Börse von Wiborien', 'Gut, dich wiederzusehen', 'Zurück auf dem Parkett', 'Willkommen zurück im Spiel'],
  trenn: [' – ', ': ', '! '],   // kein Komma: dahinter folgt ein ganzer Satz
  zeitraum: [
    'in den {dauerD} deiner Abwesenheit', 'in den {dauerD}, die du weg warst,', 'seit deinem letzten Besuch vor {dauerD}', 'während der {dauerD} ohne dich',
    'in den vergangenen {dauerD}', 'binnen {dauerD}', 'in den {dauerD} deiner Pause', 'in den {dauerD} seit deinem Abschied',
  ],
  zeitraumGross: [
    'In den {dauerD} deiner Abwesenheit', 'In den {dauerD}, die du weg warst,', 'Seit deinem letzten Besuch vor {dauerD}', 'Während der {dauerD} ohne dich',
    'In den vergangenen {dauerD}', 'Binnen {dauerD}', 'In den {dauerD} deiner Pause', 'Du warst {dauerA} weg, und in dieser Zeit',
  ],
  einstieg: ['<gruss><trenn><zeitraum>', '<zeitraumGross>'],
  zugelegt: ['zugelegt', 'an Wert gewonnen', 'gut zugelegt', 'Boden gutgemacht', 'etwas gewonnen', 'im Wert zugelegt'],
  nachgegeben: ['nachgegeben', 'an Wert verloren', 'etwas verloren', 'Federn gelassen', 'etwas eingebüßt', 'im Wert nachgegeben'],
  zahlen: ['{depot.pctT} ({depot.diffT})', '{depot.diffT} oder {depot.pctT}', '{depot.pctT}, das sind {depot.diffT}', '{depot.pctT} beziehungsweise {depot.diffT}'],
  stand: ['jetzt steht es bei {depot.nowT}', 'der Depotwert liegt nun bei {depot.nowT}', 'macht zusammen {depot.nowT}', 'Stand jetzt: {depot.nowT}', 'insgesamt sind es {depot.nowT}', 'es kommt nun auf {depot.nowT}'],
  ruhigWort: ['kaum bewegt', 'fast nicht verändert', 'nur wenig bewegt', 'so gut wie nicht bewegt', 'kaum verändert', 'praktisch auf der Stelle getreten'],
  ruhigZus: ['viel verpasst hast du an der Front nicht', 'die Märkte waren gnädig mit dir', 'ein ruhiger Zeitraum für dein Depot', 'Ruhe im Depot', 'keine bösen Überraschungen also', 'alles beim Alten also'],
  saison: ['hat eine neue Saison begonnen', 'ist eine neue Saison gestartet', 'wurde die neue Saison eröffnet', 'begann eine neue Saison'],
  saisonZus: ['alle starten wieder mit dem Startkapital', 'das Startkapital steht wieder für alle bereit', 'alle Depots wurden auf das Startkapital zurückgesetzt', 'jedes Depot beginnt wieder beim Startkapital', 'die Rangliste ist wieder ganz offen'],
  s1: [
    { if: 'saisonNeu', t: ['<einstieg> <saison>[ – <saisonZus>|; <saisonZus>|, und <saisonZus>].'] },
    { if: 'up', t: ['<einstieg> hat dein Depot <zugelegt>: <zahlen>[, <stand>|; <stand>|].', '<einstieg> ist dein Depot [gewachsen|im Plus gelandet|nach oben gegangen|freundlich gelaufen] – <zahlen>[, <stand>|].'] },
    { if: 'down', t: ['<einstieg> hat dein Depot <nachgegeben>: <zahlen>[, <stand>|; <stand>|].', '<einstieg> ist dein Depot [geschrumpft|ins Minus gerutscht|nach unten gegangen|schwächer gelaufen] – <zahlen>[, <stand>|].'] },
    { if: 'flat', t: ['<einstieg> hat sich dein Depot <ruhigWort> ({depot.pctT})[, <ruhigZus>|; <ruhigZus>].', '<einstieg> blieb dein Depot [nahezu|fast|praktisch] [unverändert|stabil|auf Kurs] bei {depot.nowT} ({depot.pctT})[ – <ruhigZus>|].'] },
    { if: 'nix', t: ['<gruss> nach {dauerD}[ – <ruhigZus>|; schauen wir, was sich getan hat|, hier ist der Überblick|]!'] },
  ],
  // ---- zweiter Satz: Rang und Ereignisse
  rauf: ['nach oben', 'aufwärts', 'voran', 'ein gutes Stück nach vorn'],
  runter: ['zurück', 'nach hinten', 'abwärts', 'ein Stück zurück'],
  rangsatz: [
    { if: 'besser', t: ['in der Rangliste ging es von Platz {rang.vorher} auf Platz {rang.jetzt} <rauf>', 'in der Rangliste [bist du von Platz {rang.vorher} auf Platz {rang.jetzt} geklettert|hast du dich von Platz {rang.vorher} auf Platz {rang.jetzt} verbessert|ging es für dich von Platz {rang.vorher} auf Platz {rang.jetzt} nach vorn]', 'der Rang hat sich verbessert: Platz {rang.jetzt}[ von {rang.von}|] statt Platz {rang.vorher}', 'statt auf Platz {rang.vorher} [stehst du jetzt|findest du dich jetzt] auf Platz {rang.jetzt}[ von {rang.von}|]'] },
    { if: 'schlechter', t: ['in der Rangliste ging es von Platz {rang.vorher} auf Platz {rang.jetzt} <runter>', 'in der Rangliste bist du von Platz {rang.vorher} auf Platz {rang.jetzt} [zurückgefallen|abgerutscht|zurückgerutscht]', 'der Rang hat gelitten: Platz {rang.jetzt}[ von {rang.von}|] statt Platz {rang.vorher}', 'statt auf Platz {rang.vorher} [stehst du jetzt|findest du dich jetzt] auf Platz {rang.jetzt}[ von {rang.von}|]'] },
  ],
  verbinder: ['; außerdem gab es ', '; dazu kamen ', '. Außerdem gab es ', ', und es gab ', '; daneben gab es ', '. Ebenfalls neu: '],
  hlAuftakt: ['In der Zwischenzeit gab es ', 'Neu für dich: ', 'Inzwischen gab es ', 'Unterdessen gab es ', 'Im Überblick: ', 'Seit deinem letzten Besuch gab es ', 'Seit dem letzten Besuch findest du ', 'Zusammengefasst gab es '],
  liste: ['[~&[?h_stopps:<i_stopps>]|[?h_orders:<i_orders>]|[?h_div:<i_div>]|[?h_meld:<i_meld>]|[?h_verf:<i_verf>]|[?h_gesetz:<i_gesetz>]|[?h_zeitung:<i_zeitung>]|[?h_post:<i_post>]|[?h_einl:<i_einl>]]'],
  i_orders: ['[?o1:eine ausgeführte Order][?!o1:{orders} ausgeführte Orders]', '[?o1:eine [erledigte|abgewickelte] Order][?!o1:{orders} [erledigte|abgewickelte] Orders]', '[?o1:eine Ausführung im Journal][?!o1:{orders} Ausführungen im Journal]'],
  i_stopps: ['[?s1:eine ausgelöste Stopp-Order][?!s1:{stopps} ausgelöste Stopp-Orders]', '[?s1:eine gezogene Verlustbremse][?!s1:{stopps} gezogene Verlustbremsen]', '[?s1:eine Stopp-Auslösung][?!s1:{stopps} Stopp-Auslösungen]'],
  i_verf: ['[?v1:eine verfallene Order][?!v1:{verfallen} verfallene Orders]', '[?v1:eine abgelaufene Order][?!v1:{verfallen} abgelaufene Orders]', '[?v1:eine ohne Ausführung verfallene Order][?!v1:{verfallen} ohne Ausführung verfallene Orders]'],
  i_div: ['[?d1:eine Dividendenzahlung][?!d1:{dividenden.n} Dividendenzahlungen] über {dividenden.sumT}', '{dividenden.sumT} an [?d1:Ausschüttung][?!d1:Ausschüttungen]', '[?d1:eine Gutschrift][?!d1:{dividenden.n} Gutschriften] aus Dividenden ({dividenden.sumT})'],
  i_meld: ['[?m1:eine wichtige Meldung][?!m1:{meldungen} wichtige Meldungen] zu deinen Werten', '[?m1:eine Firmenmeldung][?!m1:{meldungen} Firmenmeldungen] zu Werten in deinem Depot', '[?m1:eine Nachricht][?!m1:{meldungen} Nachrichten] aus deinen Firmen'],
  i_gesetz: ['[?g1:ein beschlossenes Gesetz][?!g1:{gesetze} beschlossene Gesetze]', '[?g1:ein neues Gesetz][?!g1:{gesetze} neue Gesetze] aus dem Parlament', '[?g1:eine verabschiedete Vorlage][?!g1:{gesetze} verabschiedete Vorlagen]'],
  i_zeitung: ['[?z1:eine neue Ausgabe][?!z1:{zeitungen} neue Ausgaben] der Börsenzeitung', '[?z1:eine verpasste Zeitungsausgabe][?!z1:{zeitungen} verpasste Zeitungsausgaben]', '[?z1:eine frische Börsenzeitung][?!z1:{zeitungen} frische Börsenzeitungen]'],
  i_post: ['[?n1:eine ungelesene Nachricht][?!n1:{nachrichten} ungelesene Nachrichten]', '[?n1:eine neue Nachricht][?!n1:{nachrichten} neue Nachrichten] im Posteingang', '[?n1:ein ungelesener Eintrag][?!n1:{nachrichten} ungelesene Einträge] im Posteingang'],
  i_einl: ['[?e1:eine offene Einladung][?!e1:{einladungen} offene Einladungen]', '[?e1:eine Einladung][?!e1:{einladungen} Einladungen] zu Clan oder Battle', '[?e1:eine wartende Einladung][?!e1:{einladungen} wartende Einladungen]'],
  s2: [
    { if: 'rangW & hl', t: ['[In der Rangliste|Beim Rang] <rangsatzKurz><verbinder><liste>.', '<rangsatzG><verbinder><liste>.'] },
    { if: 'rangW & !hl', t: ['<rangsatzG>[, <rangZus>|; <rangZus>|].'] },
    { if: '!rangW & hl', t: ['<hlAuftakt><liste>[, <hlZus>|; <hlZus>|].'] },
  ],
  rangsatzG: ['<rangsatz>'],
  rangsatzKurz: [{ if: 'besser', t: ['ging es von Platz {rang.vorher} auf Platz {rang.jetzt} <rauf>', 'stehst du jetzt auf Platz {rang.jetzt} statt {rang.vorher}'] }, { if: 'schlechter', t: ['ging es von Platz {rang.vorher} auf Platz {rang.jetzt} <runter>', 'stehst du jetzt auf Platz {rang.jetzt} statt {rang.vorher}'] }],
  rangZus: ['sonst blieb es ruhig', 'ansonsten nichts Aufregendes', 'mehr ist nicht passiert', 'sonst gibt es nichts Neues', 'der Rest ist schnell erzählt'],
  hlZus: ['die Einzelheiten stehen unten', 'alles Weitere siehst du in der Übersicht', 'die Liste darunter zeigt die Einzelheiten', 'mehr dazu in der Zusammenfassung', 'die Details folgen in der Übersicht'],
};

// ==================================================================== Wochenbrief
const WOCHE = {
  text: [
    '<w1> <w2>[?zeigGeb:<gebAnhang>]. <w4>[?muster:<w5>].',
    '<w1> <w2>. <w4>[?zeigGeb:<gebAnhang2>][?muster:<w5>].',
    // Kontext: Einstieg aus Kalender/Wetter, persönlicher Bezug (eigene Werte, Watchlist, Clan, öffentliche Rangliste)
    { if: 'kx.ich | kx.auftakt', w: 2, t: ['[?kx.auftakt:<kx_auftakt> ]<w1> <w2>. <w4>.[?kx.ich: <kx_ich_eins>]', '<w1> <w2>[?zeigGeb:<gebAnhang>].[?kx.ich: <kx_ich>] <w4>[?muster:<w5>].'] },
  ],
  deineWoche: ['Deine Woche', 'Die Woche in Zahlen', 'Dein Wochenstand', 'Rückblick auf deine Woche', 'Deine Handelswoche', 'Die Bilanz der Woche', 'Dein Depot in dieser Woche', 'Kurz zur Woche'],
  rendite: [
    { if: 'plus', t: ['dein Depot [legte|kam auf|schaffte] {wocheRendite}[ zu|]', 'ein Wochenergebnis von {wocheRendite}', '{wocheRendite} für dein Depot', 'dein Depot [steht|liegt] bei {wocheRendite} auf Wochensicht'] },
    { if: '!plus', t: ['dein Depot [kam auf|landete bei|stand bei] {wocheRendite}', 'ein Wochenergebnis von {wocheRendite}', '{wocheRendite} für dein Depot', 'dein Depot [steht|liegt] bei {wocheRendite} auf Wochensicht'] },
  ],
  vergleich: [
    { if: 'idx & vorn', t: ['der WIBO-10 schaffte {wibo10Woche}[, du lagst also vorn|, du warst besser als der Markt|]', 'mehr als der WIBO-10 mit {wibo10Woche}', 'besser als der Leitindex ({wibo10Woche})', 'der Leitindex kam nur auf {wibo10Woche}'] },
    { if: 'idx & !vorn', t: ['der WIBO-10 kam auf {wibo10Woche}[, der Markt war diesmal vorn|]', 'weniger als der WIBO-10 mit {wibo10Woche}', 'der Leitindex schaffte {wibo10Woche}', 'zum Vergleich: WIBO-10 {wibo10Woche}'] },
  ],
  platzT: ['Platz {platz}', 'Rang {platz}', 'aktuell Platz {platz}', 'in der Rangliste Platz {platz}'],
  w1: [
    '<deineWoche>: <rendite>[?idx: – <vergleich>][?platz:, <platzT>].',
    '<deineWoche>: <rendite>[?platz: und <platzT>][?idx:; <vergleich>].',
    '[?platz:<platzT> – ][?!platz:<deineWoche>: ]<rendite>[?idx:, <vergleich>].',
  ],
  gut: ['Gut lief', 'Am besten lief', 'Dein bester Abschluss war', 'Vorn lag', 'Gefreut hat dich sicher', 'Ein Lichtblick war', 'Den meisten Gewinn brachte'],
  schlecht: ['weniger gut', 'weniger erfreulich', 'am wenigsten gut', 'eher mau', 'teurer'],
  w2: [
    { if: 'best & worst', t: [
      '<gut> {besterTrade.wert} ({besterTrade.ergebnis}), <schlecht> [lief|war] {schlechtesterTrade.wert} ({schlechtesterTrade.ergebnis})[; <tradeZus>|]',
      '{besterTrade.wert} [brachte|lieferte|steuerte] {besterTrade.ergebnis} [bei|zum Ergebnis bei], {schlechtesterTrade.wert} [kostete|schlug mit|verbuchte] {schlechtesterTrade.ergebnis}[ zu Buche|][ – <tradeZus>|]',
      '[Licht und Schatten|Zwei Seiten|Ein gemischtes Bild]: {besterTrade.wert} mit {besterTrade.ergebnis}, {schlechtesterTrade.wert} mit {schlechtesterTrade.ergebnis}[ – <tradeZus>|]',
    ] },
    { if: 'best & !worst', t: ['<gut> {besterTrade.wert} ({besterTrade.ergebnis})[, einen echten Fehlgriff gab es nicht|, Verlierer blieben aus|; <tradeZus>|]', '{besterTrade.wert} [brachte|lieferte] {besterTrade.ergebnis}[ – ohne nennenswerten Verlierer daneben| – ein sauberer Abschluss|]'] },
    { if: '!best & worst', t: ['[Weniger gut lief|Am teuersten war|Ins Minus ging] {schlechtesterTrade.wert} ({schlechtesterTrade.ergebnis})[; <tradeZus>|]', '{schlechtesterTrade.wert} [kostete|brachte] {schlechtesterTrade.ergebnis}[ – auch das gehört dazu| – ein Abschluss zum Nachdenken|]'] },
    { if: '!best & !worst & closed', t: ['[Geschlossen hast du|Abgeschlossen wurden|Beendet hast du] {geschlosseneTrades} [?einTrade:Position][?!einTrade:Positionen], realisiert sind {realisiert}[ – <tradeZus>|]'] },
    { if: '!best & !worst & !closed', t: ['[Diese Woche hast du keine Position geschlossen|Geschlossen hast du diese Woche nichts|Abgeschlossene Trades gab es diese Woche nicht|Kein Trade wurde diese Woche beendet][, deine Positionen laufen weiter|; offene Positionen zählen erst beim Schließen|, realisiert ist also nichts|]'] },
  ],
  tradeZus: ['{gewinner} Gewinner und {verlierer} Verlierer insgesamt', 'insgesamt {geschlosseneTrades} geschlossene Trades', 'realisiert sind zusammen {realisiert}', 'unterm Strich {realisiert} realisiert', 'die Trefferquote liegt bei {trefferquote}'],
  gebWort: ['Gebühren', 'An Gebühren', 'Für Gebühren', 'Die Gebühren'],
  gebAnhang: [
    '; [an Gebühren fielen {gebuehren} bei {ausfuehrungen} Ausführungen an|für {ausfuehrungen} Ausführungen gingen {gebuehren} an Gebühren weg|die Gebühren summierten sich auf {gebuehren} ({ausfuehrungen} Ausführungen)|{ausfuehrungen} Ausführungen kosteten zusammen {gebuehren}][?anteil: – [das sind|das entspricht|immerhin] {gebuehrenAnteilAmBruttogewinn} des Bruttogewinns][?!anteil:[, <gebZus>|]]',
    ', [dazu kamen|dabei fielen|nebenbei kosteten dich] {gebuehren} Gebühren für {ausfuehrungen} Ausführungen[?anteil: ({gebuehrenAnteilAmBruttogewinn} des Bruttogewinns)][?!anteil:[ – <gebZus>|]]',
  ],
  gebAnhang2: [
    '; [an Gebühren zahltest du {gebuehren}|die Gebühren lagen bei {gebuehren}|Gebühren: {gebuehren}] [für|aus] {ausfuehrungen} Ausführungen[?anteil:, [also|das sind] {gebuehrenAnteilAmBruttogewinn} des Bruttogewinns]',
    ' – [und|dazu] {gebuehren} Gebühren [aus|für|bei] {ausfuehrungen} Ausführungen[?anteil: ({gebuehrenAnteilAmBruttogewinn} des Bruttogewinns)][?!anteil:[, <gebZus>|]]',
  ],
  gebZus: ['jede Ausführung kostet etwas', 'kleine Orders treiben diesen Wert', 'ein Posten, den man leicht übersieht', 'auch das gehört zur Bilanz', 'ein fester Posten jeder Order', 'Kleinvieh macht auch Mist'],
  risiko: ['Zum Risiko', 'Beim Risiko', 'Risiko', 'Ein Blick aufs Risiko', 'Zur Verteilung', 'Zur Lage im Depot'],
  rPos: ['größte Position ist {groesstePosition.wert} mit {groesstePosition.anteil} des Depots', '{groesstePosition.wert} macht {groesstePosition.anteil} des Depots aus', 'am schwersten wiegt {groesstePosition.wert} ({groesstePosition.anteil})', '{groesstePosition.wert} ist mit {groesstePosition.anteil} die größte Position'],
  rShort: ['Leerverkäufe machen {leerverkaufAnteil} des Depots aus (Margin-Auslastung {marginAuslastung})', 'leerverkauft sind {leerverkaufAnteil} des Depots bei {marginAuslastung} Margin-Auslastung', 'auf Leerverkäufe entfallen {leerverkaufAnteil}, die Margin-Auslastung liegt bei {marginAuslastung}'],
  rBar: ['Barreserve {barreserve}', 'als Bargeld liegen {barreserve} bereit', 'die Barreserve beträgt {barreserve}', '{barreserve} sind Bargeld', 'in bar hältst du {barreserve}'],
  w4: [
    '<risiko>: [?gp:<rPos>, ][?short:<rShort>, ]<rBar>',
    '<risiko>: [?gp:<rPos>; ][?short:<rShort>; ]<rBar>[ – <barZus>|]',
    '[?gp:<rPos>][?!gp:<rBar>][?short:, dazu: <rShort>][?gp:, <rBar>][ – <barZus>|]',
  ],
  barZus: ['so sieht die Verteilung aus', 'das ist der Stand zum Wochenende', 'so verteilt sich dein Kapital', 'so viel Polster ist da', 'das zeigt, wie viel Spielraum bleibt'],
  w5: ['; [auffällig im Handelstagebuch|aufgefallen ist|bemerkenswert|notiert hat das Tagebuch]: {musterT}[ – <musterZus>|]', '. [Auffällig|Aufgefallen ist|Bemerkenswert|Notiert hat das Tagebuch|Im Handelstagebuch steht]: {musterT}[ – <musterZus>|]'],
  musterZus: ['die Erklärung steht im Handelstagebuch', 'mehr dazu im Tagebuch', 'ein Blick ins Tagebuch lohnt', 'das Tagebuch erklärt das Muster'],
};

// ==================================================================== Urkunde
const URKUNDE = {
  text: ['<u1> <u2>', '<u1> <u2>[ <u3>|]', '<u1> <u2> <u3>', { if: 'kx.ich.clan | kx.ich.vorMir', w: 1.5, t: '<u1> <u2> <kx_urkunde>' }],
  // Kontext: Clan bzw. öffentliche Rangliste (nur eigene, wahre Angaben)
  kx_urkunde: [
    { if: 'kx.ich.clan', t: ['Auch dein Clan {kx.ich.clan.name} darf [stolz sein|sich mitfreuen].', 'Glückwünsche gehen auch an deinen Clan {kx.ich.clan.name}.', 'Für deinen Clan {kx.ich.clan.name} [ist das ein schöner Tag|zählt dieser Erfolg mit].'] },
    { if: 'kx.ich.vorMir & !kx.ich.clan', t: ['In der Rangliste steht {kx.ich.vorMir.name} [gerade|im Moment] direkt vor dir.', 'Direkt vor dir in der Rangliste: {kx.ich.vorMir.name}.'] },
  ],
  kopf: ['Urkunde für {name}', 'Hiermit wird {name} geehrt', 'Diese Urkunde gehört {name}', 'Ausgestellt für {name}', 'Zur Erinnerung für {name}', 'Ehrenurkunde für {name}'],
  am: ['Am {datum}', 'An diesem {datum}', 'Am {datum} in Saison {saison}', 'Am {datum}, Saison {saison},'],
  errungen: ['hast du den Erfolg „{erfolg}“ errungen', 'hast du „{erfolg}“ geschafft', 'ist dir „{erfolg}“ gelungen', 'hast du dir „{erfolg}“ verdient', 'hast du den Erfolg „{erfolg}“ freigespielt'],
  u1: [
    '<kopf>: <am> <errungen>[ – {beschr}|: {beschr}].',
    '<kopf>. <am> <errungen>, [und zwar so|nämlich|genauer gesagt]: {beschr}.',
    '<am> <errungen> – {beschr}[, und dafür gibt es diese Urkunde|; diese Urkunde hält es fest|; dafür steht diese Urkunde].',
  ],
  u2: [
    { if: 'erster', t: [
      '[Du bist die oder der Erste in Wiborien mit „{erfolg}“|Als Erste oder Erster in Wiborien trägst du „{erfolg}“|Niemand in Wiborien hatte „{erfolg}“ vor dir|Vor dir hat in Wiborien noch niemand „{erfolg}“ geschafft][ – unter {spieler} Spielerinnen und Spielern|, von {spieler} im Spiel|, und das bei {spieler} Mitspielenden|][<feier>|].',
      '[Unter {spieler} Spielerinnen und Spielern|Von {spieler} Mitspielenden|In einem Feld von {spieler} Spielern|Aus {spieler} Depots in Wiborien] [bist du die oder der Erste mit „{erfolg}“|hat „{erfolg}“ vor dir niemand geschafft|stehst du als Erste oder Erster mit „{erfolg}“ in der Liste][<feier>|].',
    ] },
    { if: '!erster', t: [
      '[„{erfolg}“ ist erst {inhaber} von {spieler} Spielerinnen und Spielern gelungen|Nur {inhaber} von {spieler} haben „{erfolg}“|Gerade einmal {inhaber} von {spieler} Mitspielenden teilen „{erfolg}“|Den Erfolg „{erfolg}“ besitzen erst {inhaber} von {spieler} Spielern][<selten>|].',
      '[Selten|Eine Rarität|Ein kleiner Kreis|Ein exklusiver Kreis]: [nur|erst|gerade] {inhaber} von {spieler} [Spielerinnen und Spielern|Mitspielenden|Spielern] [haben „{erfolg}“ geschafft|tragen „{erfolg}“|teilen „{erfolg}“][<selten>|].',
    ] },
  ],
  feier: [' – ein Eintrag für die Geschichtsbücher von Wiborien', ', eine echte Premiere', '; Glückwunsch, {vorname}', ' – das bleibt', ', das schafft man nur einmal', ' – herzlichen Glückwunsch, {vorname}'],
  selten: [' – ein seltenes Stück', ', du gehörst zu einem kleinen Kreis', '; ein Platz in einem exklusiven Club', ', und du bist dabei, {vorname}', ' – Glückwunsch, {vorname}', ', ein Erfolg mit Seltenheitswert'],
  u3: ['[Herzlichen Glückwunsch|Gratulation|Glückwunsch von der Börse Wiborien|Die Börse von Wiborien gratuliert|Das Parkett gratuliert] zu „{erfolg}“[, {vorname}|] – [diese Urkunde liegt dauerhaft unter „Erfolge“|die Urkunde bleibt in deiner Sammlung|die Urkunde findest du jederzeit unter „Erfolge“|die Urkunde bleibt in deiner Sammlung, auch über die Saison hinaus].'],
};

// ==================================================================== Saisonrückblick (Erzähltext)
const REVIEW = {
  text: [
    { if: 'ohneTrade', t: ['<r0> <r0b>'] },
    { if: '!ohneTrade', t: ['<r1>[?rank: <r2>][?best | worst: <r3>][?open: <r4>][?topZ: <r5>][?dd: <r6>][?r7allein: <r7allein>]'] },
  ],
  // ---- ohne Trade
  r0: [
    { if: 'live', t: ['[Saison {season} läuft|Die Saison {season} läuft|Saison {season} ist im Gang|In Saison {season} läuft der Handel][ seit {days} Handelstagen|] – und {name} [schaut bisher nur zu|sitzt noch auf der Tribüne|hat noch keinen Auftrag erteilt|wartet noch ab], während der {indexName} bei {indexT} steht.', '{name} [beobachtet|verfolgt|betrachtet] Saison {season} [bisher|noch|vorerst] von [der Tribüne|außen|der Seitenlinie]: kein Trade, der {indexName} [steht|liegt] bei {indexT}.',
      { t: '{name} hat in Saison {season} [noch keinen einzigen Trade gemacht|bisher keine Order aufgegeben|noch nichts gehandelt][ – der {indexName} steht derweil bei {indexT}|, während der {indexName} bei {indexT} steht].', w: 2 },
      '[Bisher|Bislang|Noch immer] [ohne Trade|ohne Order|ohne Auftrag]: {name} [wartet|bleibt] in Saison {season} [an der Seitenlinie|auf der Tribüne|in Lauerstellung], der {indexName} steht bei {indexT}.',
      '[Kein Trade, keine Order|Null Aufträge|Noch kein einziger Auftrag] – {name} hält sich in Saison {season} [bisher|noch] [zurück|bedeckt][, während der {indexName} bei {indexT} steht|; der {indexName} steht bei {indexT}].',
      '[Abwartend|Ganz ruhig|Mit viel Geduld] [geht|startet] {name} in Saison {season}: [noch kein Trade|bisher keine Order|kein einziger Auftrag], der {indexName} [steht|liegt] bei {indexT}.',
      '[Mitten in Saison {season}|Seit dem Start von Saison {season}|In Saison {season}] hat {name} [noch nichts gehandelt|noch keinen Trade gemacht|noch keine Order erteilt] – der {indexName} [steht|liegt] [bei|derweil bei] {indexT}.',
      '[Das Orderbuch|Das Handelsjournal|Die Orderliste] von {name} ist in Saison {season} [noch leer|bisher leer|noch unbeschrieben][, der {indexName} steht bei {indexT}|; der {indexName} liegt bei {indexT}].',
      { t: '{name} hat [den Auftakt|den Start|die bisherigen Handelstage] von Saison {season} [ohne Trade|ohne einen einzigen Auftrag|ganz ohne Order] [verstreichen lassen|vorbeiziehen lassen|laufen lassen][, der {indexName} steht derweil bei {indexT}|; der {indexName} liegt bei {indexT}].', w: 2 },
      '[Geduld|Zurückhaltung|Vorsicht] [prägt|bestimmt] die Saison {season} von {name}[ bisher|]: [kein Trade|keine Order|kein Auftrag], der {indexName} [steht|liegt] bei {indexT}.',
      '[Noch wartet|Weiter wartet|Unberührt wartet] das Startgeld von {name} in Saison {season} auf den ersten Einsatz[ – der {indexName} steht bei {indexT}|; der {indexName} liegt bei {indexT}].'] },
    { if: '!live', t: ['[Saison {season} hat {name}|Die ganze Saison {season} hat {name}|Saison {season} hat {name} komplett] von der Tribüne verfolgt: kein einziger Trade, während der {indexName} {indexT} schaffte.', '{name} [ließ|verbrachte] Saison {season} [ohne einen einzigen Trade|komplett an der Seitenlinie|ganz ohne Auftrag][ verstreichen|], [der {indexName} kam derweil auf {indexT}|während der {indexName} {indexT} schaffte].',
      { t: '{name} hat in Saison {season} [keinen einzigen Trade gemacht|keine Order aufgegeben|nichts gehandelt][ – der {indexName} schaffte derweil {indexT}|, während der {indexName} auf {indexT} kam].', w: 2 },
      '[Kein Trade, keine Order|Null Aufträge|Kein einziger Auftrag] – so verlief Saison {season} für {name}[; der {indexName} kam auf {indexT}|, der {indexName} schaffte {indexT}].',
      '[Ganz ohne Trade|Ohne eine einzige Order|Komplett ohne Auftrag] ging Saison {season} für {name} zu Ende[ – der {indexName} kam derweil auf {indexT}|, während der {indexName} {indexT} schaffte].',
      '[Das Orderbuch|Das Handelsjournal|Die Orderliste] von {name} blieb in Saison {season} leer[; der {indexName} kam auf {indexT}|, der {indexName} schaffte {indexT}].',
      '[Zuschauen statt handeln|Abwarten statt handeln|Beobachten statt mitmachen] – das war Saison {season} für {name}[, der {indexName} kam auf {indexT}|; der {indexName} schaffte {indexT}].'] },
  ],
  r0b: [
    { if: 'live', t: ['[Noch ist genug Zeit für den ersten Auftrag|Die erste Order kann jederzeit kommen|Der erste Schritt in die Saison ist noch offen][, {name}|][ – das Startkapital wartet|; das Orderticket ist geduldig|].'] },
    { if: '!live', t: ['[Die nächste Saison wartet|Bald beginnt die nächste Saison|Eine neue Saison steht an] – [mit frischem Startkapital|mit neuem Startgeld|und das Startkapital liegt bereit][ für {name}|, {name}|].'] },
  ],
  // ---- Ergebnis
  oeffner: [
    { if: 'r10', t: ['Was für eine Saison', 'Eine Saison zum Einrahmen', 'Das war ein Ausrufezeichen', 'Eine Saison wie aus dem Bilderbuch', 'Da wurde gejubelt', 'Hut ab', 'Applaus, bitte', 'Ganz stark', 'Eine Saison mit Glanz', 'Großes Kino', 'Starke Vorstellung', 'Grund zum Feiern', 'Eine Prachtsaison', 'Zweistellig im Plus', 'Sektlaune auf dem Parkett', 'So sieht Erfolg aus'] },
    { if: 'r0p', t: ['Eine solide Saison', 'Saison mit Plus', 'Unterm Strich ein Gewinn', 'Ein ordentlicher Auftritt', 'Kein Feuerwerk, aber ein Plus', 'Grün unter dem Strich', 'Leicht im Plus', 'Ein Plus ist ein Plus', 'Grüne Zahlen', 'Solide Arbeit', 'Ohne Glanz, aber mit Gewinn', 'Ein ruhiges Plus', 'Auf der Habenseite', 'Bescheiden, aber grün', 'Kleine Schritte nach vorn', 'Mit Gewinn unterwegs', 'Verlässlich im Plus'] },
    { if: 'rm', t: ['Eine zähe Saison', 'Nicht jede Saison ist ein Fest', 'Ein Lehrjahr mit kleinem Minus', 'Es lief nicht rund', 'Eine Saison mit Dellen', 'Etwas Sand im Getriebe', 'Leicht im Minus', 'Ein kleines Minus', 'Nicht ganz rund', 'Ein Dämpfer', 'Rote Zahlen, aber überschaubar', 'Ein holpriger Weg', 'Lehrgeld gezahlt', 'Durchwachsen', 'Mit angezogener Handbremse', 'Wenig Rückenwind', 'Ein mühsames Stück'] },
    { if: 'rmm', t: ['Eine Saison zum Vergessen', 'Harte Wochen an der Börse', 'Das tat weh', 'Ein bitteres Kapitel', 'Rote Zahlen, wohin man blickt', 'Eine Saison voller Gegenwind', 'Tief im Minus', 'Ein schwerer Gang', 'Kräftig Lehrgeld', 'Gegenwind von allen Seiten', 'Eine Saison mit Narben', 'Der Wurm war drin', 'Viel Rot im Depot', 'Zweistellig im Minus', 'Ein steiniger Weg', 'Schwere Kost'] },
  ],
  liegt: [{ if: 'live', t: ['liegt in Saison {season} bisher bei', 'steht in Saison {season} derzeit bei', 'kommt in Saison {season} bislang auf'] }, { if: '!live', t: ['beendet Saison {season} bei', 'schließt Saison {season} mit', 'beschließt Saison {season} mit'] }],
  alpha: [
    { if: 'even', t: ['fast genau wie der {indexName}', 'praktisch gleichauf mit dem {indexName}', 'Kopf an Kopf mit dem {indexName}'] },
    { if: 'beat', t: ['und damit {alphaT} Prozentpunkte vor dem {indexName}', '{alphaT} Prozentpunkte besser als der {indexName}', 'womit der {indexName} um {alphaT} Prozentpunkte geschlagen ist'] },
    { if: 'lag', t: ['{alphaT} Prozentpunkte hinter dem {indexName}', 'und damit {alphaT} Prozentpunkte schwächer als der {indexName}', 'der {indexName} lag {alphaT} Prozentpunkte davor'] },
  ],
  oeffnerZus: [
    { if: 'r10', t: ['[Was für eine Saison|Eine Saison zum Einrahmen|Ein echtes Ausrufezeichen] – [davon erzählt man noch lange|die Konkurrenz staunt|so kann es weitergehen|das Parkett zieht den Hut].'] },
    { if: 'r0p', t: ['[Kein Feuerwerk|Keine Sensation|Kein Paukenschlag], aber [ein ehrliches Plus|grüne Zahlen|ein Gewinn][ – solide Arbeit| – darauf lässt sich aufbauen|, und das zählt].'] },
    { if: 'rm', t: ['[Nicht jede Saison ist ein Fest|Es lief nicht rund|Etwas Sand im Getriebe] – [aus solchen Wochen lernt man am meisten|die nächste Runde kommt bestimmt|abhaken und weitermachen].'] },
    { if: 'rmm', t: ['[Das tat weh|Ein bitteres Kapitel|Harte Wochen] – [aber auch Profis kennen solche Phasen|die nächste Saison beginnt wieder beim Startkapital|Kopf hoch, das Startkapital kommt wieder].'] },
  ],
  r1: ['<oeffner>: {name} <liegt> {retT}, <alpha>.', '<oeffner> – {name} <liegt> {retT}[, <alpha>|; <alpha>].', { t: '{name} <liegt> {retT}[ – <alpha>|, <alpha>]. <oeffnerZus>', w: 2 },
    '[Der Kassensturz|Die Bilanz|Der Blick aufs Konto|Ein Blick auf die Zahlen] zeigt es: {name} <liegt> {retT}, <alpha>. <oeffnerZus>',
    '[Zum Ergebnis|Zu den Zahlen|Erst die Zahlen]: {name} <liegt> {retT}[ – <alpha>|, <alpha>]. <oeffnerZus>'],
  r2: [
    { if: 'live', t: ['[Aktuell reicht das für {name} zu|Das bedeutet für {name} derzeit|Das ergibt für {name} im Moment] Platz {rank} von {of}[?bessereZwischen: – zwischenzeitlich war es sogar Platz {bestRank}][?!bessereZwischen:[, mal sehen, was noch geht|, die Saison ist noch nicht vorbei|]][?titel | erfolge:<r7>].', '[In der Rangliste|Im Klassement|Auf der Tabelle] steht {name} [derzeit|aktuell|im Moment] auf Platz {rank} von {of}[?bessereZwischen:, der beste Zwischenstand war Platz {bestRank}][?titel | erfolge:<r7>].'] },
    { if: '!live', t: ['Am Ende steht {name} auf Platz {rank} von {of}[?bessereZwischen:, bester Zwischenstand war Platz {bestRank}][?liga: ({leagueChange})][?titel | erfolge:<r7>].', '[In der Schlusstabelle|Im Endklassement|In der Abschlusswertung] [landet|steht] {name} auf Platz {rank} von {of}[?bessereZwischen: – zwischendurch war sogar Platz {bestRank} drin][?liga:; Liga: {leagueChange}][?titel | erfolge:<r7>].'] },
  ],
  griff: ['Der beste Griff', 'Der Glücksgriff', 'Das Glanzstück', 'Der Treffer der Saison', 'Bester Trade'],
  fehlKlein: ['weniger glücklich lief', 'daneben ging', 'teuer wurde', 'ärgerlich war', 'danebengegriffen hat {name} bei'],
  fehl: ['Weniger glücklich lief', 'Daneben ging', 'Teuer wurde', 'Ärgerlich war', 'Danebengegriffen hat {name} bei'],
  r3: [
    '[?best:<griff>: {best.name} mit {best.pnlT} [?bestOffen:Buchgewinn][?!bestOffen:Gewinn][?best.pctT: ({best.pctT})]][?best & worst:; ][?worst:[?!best:<fehl> ][?best:<fehlKlein> ]{worst.name} mit {worst.pnlT} Verlust].',
    '[?best:{best.name} [brachte|lieferte|bescherte] {best.pnlT} [?bestOffen:Buchgewinn][?!bestOffen:Gewinn][?best.pctT: ({best.pctT})]][?best & worst:, ][?worst:[?best:{worst.name} dagegen kostete {worst.pnlT}][?!best:{worst.name} kostete {worst.pnlT}]].',
  ],
  r4: ['[Noch offen|Offen im Depot|Noch nicht realisiert] [ist|liegt|steht] {bestOpen.name} mit {bestOpen.pnlT} Buchgewinn[?bestOpen.pctT: ({bestOpen.pctT})][?live: – [realisiert ist das noch nicht|gezählt wird erst beim Verkauf|das ist noch kein Geld auf dem Konto]][?!live:, [zum Saisonende bewertet|mit dem Schlusskurs bewertet|in die Wertung eingeflossen]].'],
  r5: ['[Am häufigsten gehandelt|Der Liebling im Orderbuch|Meistgehandelt|Der Dauerbrenner]: {top.name} ({top.fills} Ausführungen)[ – <topZus>|].'],
  topZus: ['da kennt sich jemand aus', 'eine Lieblingsaktie also', 'Treue zahlt sich nicht immer aus, aber sie verbindet', 'das Orderbuch kennt den Namen'],
  r6: ['[Zwischendurch ging es für {name}|Unterwegs ging es für {name}|Mittendrin ging es für {name}|Auf dem Weg ging es für {name}] um {ddT} vom Höchststand abwärts – [die Nerven haben gehalten|ruhig geblieben, gut gemacht|aufgegeben wurde nicht|trotzdem reichte es fürs Plus|Respekt für die ruhige Hand].'],
  r7: [
    '[?titel:; [dazu der Titel|außerdem der Titel|obendrauf der Titel|verliehen wurde der Titel] „{titel}“][?titel & erfolge: und ][?erfolge & !titel:; dazu ][?erfolge:[?e1:ein neuer Erfolg][?!e1:{erfolge} neue Erfolge]]',
    '[?erfolge:, [?e1:ein neuer Erfolg][?!e1:{erfolge} neue Erfolge] [in der Sammlung|obendrauf|als Zugabe]][?titel:[?erfolge: und][?!erfolge:,] der Titel „{titel}“]',
  ],
  r7allein: ['[?titel:[Der Titel der Saison für {name}|Der Saisontitel von {name}|{name} trägt den Titel]: „{titel}“][?titel & erfolge:, dazu ][?erfolge & !titel:Für {name} gab es außerdem ][?erfolge:[?e1:ein neuer Erfolg][?!e1:{erfolge} neue Erfolge]].'],
};

// ==================================================================== Glossar-Beispiel
const BEISPIEL = {
  text: [
    { if: 'a_spread', t: ['<sp1> <sp2>'] },
    { if: 'a_limit', t: ['<li1> <li2>'] },
    { if: 'a_orderbuch', t: ['<ob1> <ob2>'] },
    { if: 'a_kgv', t: ['<kg1> <kg2>'] },
    { if: 'a_dividende', t: ['<dv1> <dv2>'] },
    { if: 'a_shortOffen', t: ['<so1>'] },
    { if: 'a_shortNeu', t: ['<sn1> <sn2>'] },
    { if: 'a_kaufkraft', t: ['<kk1>'] },
    { if: 'a_elo', t: ['<el1>'] },
    { if: 'a_leitzins', t: ['<lz1>'] },
    { if: 'a_inflation', t: ['<in1>'] },
  ],
  gerade: ['gerade', 'in diesem Moment', 'jetzt', 'im Augenblick', 'derzeit', 'aktuell'],
  // ---- Spread
  sp1: [
    'Bei {aktie.name} liegt das beste Kaufgebot (Geld) <gerade> bei {aktie.geld}, das beste Verkaufsangebot (Brief) bei {aktie.brief}; der Spread beträgt {aktie.spread} oder {aktie.spreadProzent}.',
    'Schau auf {aktie.name}: Geld {aktie.geld}, Brief {aktie.brief} – die Lücke dazwischen, der Spread, beträgt <gerade> {aktie.spread} ({aktie.spreadProzent}).',
    'Im Orderbuch von {aktie.name} trennen <gerade> {aktie.spread} das beste Kaufgebot ({aktie.geld}) vom besten Verkaufsangebot ({aktie.brief}), das sind {aktie.spreadProzent}.',
    '{aktie.name} hat <gerade> einen Spread von {aktie.spread} ({aktie.spreadProzent}): Wer sofort will, zahlt den Brief zu {aktie.brief} und bekommt beim Abstoßen nur das Geld zu {aktie.geld}.',
  ],
  sp2: [
    '[Gehst du bei {aktie.name}|Steigst du bei {aktie.name}] [sofort rein und gleich wieder raus|in einem Atemzug rein und raus|ohne Pause rein und wieder raus], [verlierst du ungefähr {aktie.spread} je Aktie|bleiben ungefähr {aktie.spread} je Aktie auf der Strecke|kostet dich das ungefähr {aktie.spread} je Aktie][ – ganz ohne Kursbewegung|, als Preis der Eile|][?40:; <spZus>].',
    '[Der Spread ist also der Preis für sofortige Ausführung|Das ist der Preis der Ungeduld|Genau das kostet Sofortigkeit]: [hin und zurück kostet er dich bei {aktie.name} je Aktie {aktie.spread}|einmal rein, einmal raus heißt bei {aktie.name} {aktie.spread} weniger je Aktie|beim schnellen Hin und Her sind bei {aktie.name} {aktie.spread} je Aktie weg][?40:; <spZus>].',
  ],
  spZus: ['bei kleinen Werten fällt das stärker ins Gewicht', 'mit Limit-Orders lässt sich das abmildern', 'bei ruhigen Titeln ist die Lücke oft größer', 'je mehr Handel, desto enger meist der Spread', 'das gehört zu den versteckten Kosten'],
  // ---- Limit
  li1: ['Bei {aktie.name} steht der Brief <gerade> bei {aktie.brief}.', 'Der günstigste Anbieter von {aktie.name} verlangt <gerade> {aktie.brief} (Brief).', '{aktie.name} wird <gerade> ab {aktie.brief} angeboten, das ist der Brief.', 'Das günstigste Angebot für {aktie.name} liegt <gerade> bei {aktie.brief}.'],
  li2: [
    '[Setzt du dein Limit für {aktie.name} niedriger|Liegt dein Limit für {aktie.name} darunter|Bietest du für {aktie.name} weniger], [wartet die Order im Buch|bleibt die Order im Orderbuch liegen|parkt die Order im Buch], bis [jemand zu deinem Preis abgibt|ein Anbieter nachgibt|sich ein Gegenüber zu deinem Preis findet]; [ein Limit auf Höhe des Briefs oder darüber wird sofort ausgeführt|ein Limit von {aktie.brief} oder mehr geht sofort durch|mit {aktie.brief} oder mehr bist du sofort dabei].',
    '[Mit einem Limit|Per Limit-Order|Über ein Limit] bestimmst du bei {aktie.name} [den Höchstpreis|selbst, wie viel du höchstens zahlst|deine Preisgrenze]: [darunter heißt warten, auf {aktie.brief} oder mehr heißt sofort|unter {aktie.brief} wartest du, ab {aktie.brief} geht es sofort|liegt es unter {aktie.brief}, ruht die Order im Buch, sonst wird sie gleich ausgeführt][?40:, <liZus>].',
  ],
  liZus: ['Teilausführungen sind dabei möglich', 'die Order bleibt bis zum Ablauf gültig', 'bei Tagesorders verfällt sie zum Handelsschluss', 'so gibt es keine bösen Preisüberraschungen'],
  // ---- Orderbuch
  ob1: ['Im Orderbuch von {aktie.name} liegen <gerade> {aktie.st0} Stück zu {aktie.p0} und dahinter {aktie.st1} Stück zu {aktie.p1}.', 'Auf der Angebotsseite von {aktie.name} warten <gerade> {aktie.st0} Stück zu {aktie.p0}, eine Stufe dahinter {aktie.st1} Stück zu {aktie.p1}.', '{aktie.name} wird <gerade> mit {aktie.st0} Stück zu {aktie.p0} angeboten, danach folgen {aktie.st1} Stück zu {aktie.p1}.'],
  ob2: [
    '[Eine Market-Order über mehr als {aktie.st0} Stück wird für den Rest zu {aktie.p1} ausgeführt|Wer per Market-Order mehr als {aktie.st0} Stück will, zahlt für den Rest {aktie.p1}|Brauchst du per Market-Order mehr als {aktie.st0} Stück, geht der Rest zu {aktie.p1} über den Tisch][ – der Durchschnittspreis steigt|; die Order frisst sich durch die Stufen|, so arbeitet die Preis-Zeit-Priorität|].',
    '[So frisst sich eine große Market-Order bei {aktie.name} durch die Stufen|Bei {aktie.name} heißt das für eine große Market-Order|Eine große Market-Order bei {aktie.name} wandert deshalb nach oben]: [erst {aktie.p0}, dann {aktie.p1}|zuerst {aktie.st0} Stück zu {aktie.p0}, danach {aktie.p1}|nach {aktie.st0} Stück steigt der Preis auf {aktie.p1}][, und der Durchschnittspreis klettert|; ein Limit schützt davor|].',
  ],
  // ---- KGV
  kg1: ['{aktie.name} kostet {aktie.kurs} und hat in den letzten vier Quartalen {aktie.gewinnJeAktie} je Aktie verdient.', 'Bei {aktie.name} steht der Kurs bei {aktie.kurs}, der Gewinn der letzten vier Quartale bei {aktie.gewinnJeAktie} je Aktie.', 'Nimm {aktie.name}: Kurs {aktie.kurs}, Gewinn je Aktie über vier Quartale {aktie.gewinnJeAktie}.'],
  kg2: [
    '[Das KGV von {aktie.name} liegt also bei {aktie.kgv}|Teilst du den Kurs durch den Gewinn, kommst du bei {aktie.name} auf ein KGV von {aktie.kgv}|Für {aktie.name} ergibt sich ein KGV von {aktie.kgv}]: [Anleger zahlen <gerade> so viele Jahresgewinne für eine Aktie|so viele Jahresgewinne stecken im Preis|der Kurs ist das {aktie.kgv}-Fache des Jahresgewinns][?40:; <kgZus>].',
  ],
  kgZus: ['vergleichen lohnt sich nur innerhalb einer Branche', 'ein Verlustjahr macht das KGV unbrauchbar', 'im Porträt steht der Wert der Branche zum Vergleich', 'hohe Werte bedeuten hohe Erwartungen'],
  // ---- Dividende
  dv1: ['{aktie.name} hat zuletzt {aktie.dividendeJeQuartal} je Aktie und Quartal ausgeschüttet.', 'Bei {aktie.name} gab es zuletzt {aktie.dividendeJeQuartal} Dividende je Aktie für ein Quartal.', 'Die letzte Quartalsdividende von {aktie.name} betrug {aktie.dividendeJeQuartal} je Aktie.'],
  dv2: [
    '[Wer {aktie.name} vor dem Ex-Tag hält, bekommt diesen Betrag je Aktie gutgeschrieben|Hast du {aktie.name} vor dem Ex-Tag im Depot, landet der Betrag je Aktie auf dem Konto|Liegt {aktie.name} vor dem Ex-Tag bei dir, gibt es die Ausschüttung je Aktie aufs Konto][; am Ex-Tag sinkt der Kurs ungefähr um die Ausschüttung|, der Kurs gibt am Ex-Tag ungefähr um diesen Betrag nach|, und der Kurs fällt am Ex-Tag etwa um die Dividende|].',
  ],
  // ---- Leerverkauf
  so1: ['[Du hast <gerade> Leerverkäufe im Wert von {depot.leerverkaufWert} offen|In deinem Depot stehen <gerade> Leerverkäufe über {depot.leerverkaufWert}|Offen sind bei dir <gerade> Leerverkäufe im Wert von {depot.leerverkaufWert}][; deine Margin-Auslastung liegt bei {depot.marginAuslastung}|, die Margin-Auslastung beträgt {depot.marginAuslastung}| – bei einer Margin-Auslastung von {depot.marginAuslastung}] – [ab {schwelle} droht ein Margin Call|erreicht sie {schwelle}, kommt der Margin Call|bei {schwelle} wäre ein Margin Call fällig][, <soZus>|].'],
  soZus: ['steigende Kurse treiben die Auslastung nach oben', 'mehr Bargeld senkt sie', 'ein Stopp kann davor schützen', 'jeder Kurssprung nach oben zählt'],
  sn1: ['Verkaufst du {aktie.name} zum Kurs von {aktie.kurs} leer, musst du anfangs {initialMargin} des Positionswerts als Sicherheit hinterlegen.', 'Ein Leerverkauf von {aktie.name} bei {aktie.kurs} bindet zu Beginn {initialMargin} des Positionswerts als Sicherheit.', 'Bei {aktie.name} (Kurs {aktie.kurs}) verlangt ein Leerverkauf anfangs {initialMargin} des Positionswerts als Sicherheit.'],
  sn2: ['[Steigt der Kurs von {aktie.name}|Zieht {aktie.name} an|Klettert {aktie.name} über {aktie.kurs}], [wächst die Position – und mit ihr die gebundene Sicherheit|wird die Position größer und bindet mehr Sicherheit|steigt auch die gebundene Sicherheit][; fällt er, wird Sicherheit frei|, im umgekehrten Fall sinkt sie|].'],
  // ---- Kaufkraft
  kk1: [
    '[Deine Kaufkraft liegt <gerade> bei {depot.kaufkraft}|Als Kaufkraft stehen dir <gerade> {depot.kaufkraft} zur Verfügung|Kaufkraft heißt bei dir <gerade>: {depot.kaufkraft}|Mit deiner Kaufkraft von {depot.kaufkraft} kannst du <gerade> neue Positionen eröffnen] – [so viel Geld steht dir für neue Käufe bereit|das ist dein Spielraum für neue Orders|mehr lässt das Orderticket nicht zu|darüber hinaus lehnt das Orderticket ab]; [Erlöse aus Leerverkäufen zählen nicht dazu|gebundene Sicherheiten sind schon abgezogen|Sicherheiten für Leerverkäufe sind bereits herausgerechnet|Leerverkaufserlöse rechnet das Spiel nicht mit][, <kkZus>|].',
  ],
  kkZus: ['offene Kauforders reservieren einen Teil', 'Verkäufe erhöhen sie sofort', 'Dividenden kommen später dazu', 'Gebühren ziehen jede Order ein wenig ab'],
  // ---- Elo
  el1: [
    '[Deine Elo-Wertung liegt <gerade> bei {depot.elo}|Im Battle-Ranking stehst du <gerade> bei {depot.elo} Elo-Punkten|Deine Elo-Zahl beträgt <gerade> {depot.elo}|Mit {depot.elo} Elo-Punkten gehst du <gerade> in jedes Battle] – [gewinnst du gegen jemanden mit höherer Wertung, steigt deine Zahl stärker als bei einem Sieg gegen schwächere Gegner|ein Sieg gegen höher eingestufte Gegner bringt mehr Punkte als einer gegen schwächere|wie viel sich die Zahl ändert, hängt von der Wertung des Gegners ab|Überraschungssiege bringen am meisten, Pflichtsiege wenig][; <elZus>|, <elZus>|].',
  ],
  elZus: ['eine Niederlage gegen Schwächere kostet entsprechend mehr', 'ein Unentschieden verschiebt kaum etwas', 'die Zahl steht auch im Profil', 'Turniere zählen ebenfalls mit'],
  // ---- Leitzins
  lz1: [
    '[Der Leitzins der Zentralbank von Wiborien liegt <gerade> bei {wirtschaft.leitzins}, die Inflation bei {wirtschaft.inflation}|Die Zentralbank von Wiborien hält den Leitzins <gerade> bei {wirtschaft.leitzins}; die Inflation beträgt {wirtschaft.inflation}|Leitzins <gerade>: {wirtschaft.leitzins}, Inflation: {wirtschaft.inflation}|Bei {wirtschaft.inflation} Inflation steht der Leitzins <gerade> bei {wirtschaft.leitzins}] – [steigt der Leitzins, werden Kredite teurer|ein höherer Leitzins verteuert Kredite|zieht die Zentralbank den Zins an, wird Geld leihen teurer|jeder Zinsschritt verändert die Kosten für Kredite], [und das drückt vor allem auf hoch verschuldete Firmen|was hoch verschuldete Firmen zuerst spüren|und Firmen mit vielen Schulden trifft das am stärksten|und Banken, Immobilien und Versorger reagieren darauf besonders][; <lzZus>|].',
  ],
  lzZus: ['sinkt er, ist es umgekehrt', 'auch Anleihen reagieren darauf', 'Sparer bekommen dafür mehr Zinsen', 'die Pressekonferenz erklärt jede Entscheidung'],
  // ---- Inflation
  in1: [
    '[Die Inflation in Wiborien liegt <gerade> bei {wirtschaft.inflation}|Die Preise in Wiborien steigen <gerade> um {wirtschaft.inflation} im Jahr|Die Teuerung in Wiborien beträgt <gerade> {wirtschaft.inflation}|Mit {wirtschaft.inflation} wachsen die Preise in Wiborien <gerade>] – [ein Einkauf für {korb} kostet im nächsten Jahr ungefähr so viel mehr, wie die Prozentzahl angibt|ein Warenkorb für {korb} kostet nach einem Jahr ungefähr um diese Prozentzahl mehr|was heute {korb} kostet, ist in einem Jahr ungefähr um diesen Prozentsatz teurer|für {korb} bekommst du in einem Jahr entsprechend weniger][; <inZus>|, <inZus>|].',
  ],
  inZus: ['Bargeld verliert so still an Wert', 'die Zentralbank steuert mit dem Leitzins dagegen', 'ihr Ziel liegt meist deutlich darunter', 'Löhne und Mieten ziehen oft nach'],
};

export const ERLEBNIS = {
  /**
   * Rückkehr nach Abwesenheit (away.js). Daten: {dauerD: „3 Tagen“ (Dativ), dauerA: „3 Tage“, saisonNeu,
   * depot: {pctT, diffT, nowT, chg (Zahl)}|null, rang: {vorher, jetzt, von}|null, orders, stopps, verfallen,
   * dividenden: {n, sumT}|null, meldungen, gesetze, zeitungen, nachrichten, einladungen}
   */
  expAway: {
    label: 'Rückkehr-Zusammenfassung', llm: 'expAway', len: [30, 400],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars(d) {
      const dep = d.depot ?? null;
      const c = Number(dep?.chg) || 0;
      const r = d.rang;
      const besser = !!(r?.vorher && r?.jetzt && r.jetzt < r.vorher), schlechter = !!(r?.vorher && r?.jetzt && r.jetzt > r.vorher);
      const has = { stopps: d.stopps > 0, orders: d.orders > 0, div: (d.dividenden?.n ?? 0) > 0, meld: d.meldungen > 0, verf: d.verfallen > 0, gesetz: d.gesetze > 0, zeitung: d.zeitungen > 0, post: d.nachrichten > 0, einl: d.einladungen > 0 };
      const hl = Object.keys(has).filter((k) => has[k]).slice(0, 3);
      const v = {
        saisonNeu: !!d.saisonNeu, up: !d.saisonNeu && !!dep && c >= 0.05, down: !d.saisonNeu && !!dep && c <= -0.05, flat: !d.saisonNeu && !!dep && Math.abs(c) < 0.05,
        nix: !d.saisonNeu && !dep, besser, schlechter, rangW: besser || schlechter, hl: hl.length > 0,
        o1: d.orders === 1, s1: d.stopps === 1, v1: d.verfallen === 1, d1: d.dividenden?.n === 1, m1: d.meldungen === 1, g1: d.gesetze === 1, z1: d.zeitungen === 1, n1: d.nachrichten === 1, e1: d.einladungen === 1,
      };
      for (const k of hl) v[`h_${k}`] = true;
      v.zweiter = v.rangW || v.hl;
      return v;
    },
    rules: AWAY,
    beispiel: mitKontext('expAway', (i) => {
      const d = dice(i, 'away');
      const h = d.r() < 0.5 ? d.int(12, 47) : d.int(48, 400);
      const dauer = h >= 48 ? Math.floor(h / 24) : h;
      const unit = h >= 48 ? ['Tagen', 'Tage'] : ['Stunden', 'Stunden'];
      const neu = d.r() < 0.08; const chg = d.r() < 0.15 ? d.num(-0.04, 0.04, 2) : d.num(-9, 9, 2); const eq = d.int(20000, 300000);
      const before = d.int(1, 80); const now = Math.max(1, before + d.int(-15, 15));
      const n = (p, a, b) => (d.r() < p ? d.int(a, b) : 0);
      const dn = n(0.25, 1, 4);
      return {
        dauerD: `${dauer} ${unit[0]}`, dauerA: `${dauer} ${unit[1]}`, saisonNeu: neu,
        depot: neu ? null : d.r() < 0.92 ? { chg, pctT: sp(chg, 2), diffT: seur(eq * chg / 100), nowT: eurT(eq) } : null,
        rang: d.r() < 0.6 ? { vorher: before, jetzt: now, von: d.int(Math.max(now, before), 200) } : null,
        orders: n(0.5, 1, 12), stopps: n(0.25, 1, 3), verfallen: n(0.2, 1, 3), dividenden: dn ? { n: dn, sumT: eurT(d.int(5, 900)) } : null,
        meldungen: n(0.35, 1, 6), gesetze: n(0.3, 1, 4), zeitungen: n(0.4, 1, 5), nachrichten: n(0.3, 1, 9), einladungen: n(0.15, 1, 3),
      };
    }),
  },

  /**
   * Wochenbrief „Dein Depot diese Woche“ (playerai.js weekFacts). Daten wie weekFacts plus Merkmale plus (Rendite ≥ 0),
   * vorn (vor dem Leitindex).
   */
  spWochenbrief: {
    label: 'Wochenbrief „Dein Depot diese Woche“', llm: 'spWochenbrief', len: [100, 640],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => ({
      idx: !!d.wibo10Woche, platz: d.platz ?? null, best: d.besterTrade ?? null, worst: d.schlechtesterTrade ?? null, closed: (d.geschlosseneTrades ?? 0) > 0,
      einTrade: d.geschlosseneTrades === 1, zeigGeb: (d.ausfuehrungen ?? 0) > 0, anteil: !!d.gebuehrenAnteilAmBruttogewinn, gp: d.groesstePosition ?? null,
      short: !!d.leerverkaufAnteil, muster: (d.muster ?? []).length > 0, musterT: (d.muster ?? []).join(', '), plus: d.plus !== false, vorn: !!d.vorn,
    }),
    rules: WOCHE,
    beispiel: mitKontext('spWochenbrief', (i) => {
      const d = dice(i, 'woche');
      const r = d.num(-6, 6, 2), ix = d.num(-4, 4, 2); const [f1, f2, f3] = d.some(FIRMEN, 3);
      const closed = d.r() < 0.8 ? d.int(1, 20) : 0; const w = closed ? d.int(0, closed) : 0;
      return {
        wocheRendite: sp(r, 2), wibo10Woche: d.r() < 0.85 ? sp(ix, 2) : null, platz: d.r() < 0.7 ? `${d.int(1, 60)} von ${d.int(60, 240)}` : null,
        geschlosseneTrades: closed, gewinner: w, verlierer: closed - w, trefferquote: closed ? `${Math.round(w / closed * 100)} %` : null, realisiert: seur(d.int(-3000, 6000)),
        gebuehren: eurT(d.int(1, 400)), ausfuehrungen: d.r() < 0.9 ? d.int(1, 60) : 0, gebuehrenAnteilAmBruttogewinn: d.r() < 0.4 ? `${d.int(1, 60)} %` : null,
        besterTrade: closed && d.r() < 0.8 ? { wert: f1.name, ergebnis: seur(d.int(5, 4000)) } : null, schlechtesterTrade: closed && d.r() < 0.7 ? { wert: f2.name, ergebnis: seur(-d.int(5, 3000)) } : null,
        positionen: d.int(0, 12), groesstePosition: d.r() < 0.85 ? { wert: f3.name, anteil: `${d.int(5, 80)} %` } : null,
        leerverkaufAnteil: d.r() < 0.2 ? `${d.int(1, 40)} %` : null, marginAuslastung: `${d.int(1, 90)} %`, barreserve: `${d.int(0, 90)} %`,
        muster: d.r() < 0.35 ? d.some(['Übertraden', 'Gewinne zu früh mitgenommen', 'Verluste laufen lassen', 'Klumpenrisiko', 'Viele kleine Orders'], d.int(1, 2)) : [], plus: r >= 0, vorn: r > ix,
      };
    }),
  },

  /** Urkunde für einen seltenen Erfolg. Daten: {name, erfolg, beschreibung, datum, saison, inhaber, spieler, erster} */
  spUrkunde: {
    label: 'Urkunde für seltene Erfolge', llm: 'spUrkunde', len: [60, 520],
    // die Beschreibung des Erfolgs ist Spielregel („Kaufe dein erstes Hebelprodukt“), keine Empfehlung: wörtlich erlaubt
    check: { facts: (d) => J(d), forbid: FORBID, zitat: (d) => [d.beschreibung] },
    vars: (d) => ({ beschr: String(d.beschreibung ?? '').replace(/[.\s]+$/, '').replace(/^(Ein|Eine|Einen|Einem|Einer|Fünf|Hundert|Zehn)\b/u, (c) => c.toLowerCase()), vorname: String(d.name ?? '').split(/[\s_.]/)[0], erster: !!d.erster }),
    rules: URKUNDE,
    beispiel: mitKontext('spUrkunde', (i) => {
      const d = dice(i, 'urk');
      const E = [['Turniersieger', 'Ein Turnier gewonnen.'], ['Hundert Trades', 'Hundert Orders ausgeführt.'], ['Ruhige Hand', 'Eine Position über 60 Handelstage gehalten.'], ['Dividendensammler', 'Dividenden von über 1.000 € kassiert.'],
        ['Battle-Serie', 'Fünf Battles in Folge gewonnen.'], ['Saisonsieg', 'Eine Saison auf Platz 1 beendet.'], ['Krisenfest', 'Einen Börsencrash mit Plus überstanden.'], ['Leerverkaufsprofi', 'Einen Leerverkauf mit über 20 % Gewinn geschlossen.'], ['Gründer', 'Eine eigene Firma an die Börse gebracht.'], ['Parlamentarier', 'Ein Gesetz im Parlament durchgebracht.']];
      const [erfolg, beschreibung] = d.one(E);
      const sp2 = d.int(5, 400); const inh = d.r() < 0.4 ? 1 : d.int(2, Math.max(2, Math.floor(sp2 / 10)));
      return { name: spieler(d), erfolg, beschreibung, datum: `${d.int(1, 28)}. ${d.one(['Januar', 'März', 'April', 'Juni', 'August', 'Oktober', 'November'])} ${d.int(2025, 2027)}`, saison: d.int(1, 30), inhaber: inh, spieler: sp2, erster: inh === 1 };
    }),
  },

  /**
   * Glossar-Beispiel an der Spielsituation (playerai.js exampleFacts). Daten: {art: spread|limit|orderbuch|kgv|dividende|
   * shortOffen|shortNeu|kaufkraft|elo|leitzins|inflation, aktie: {name, kurs, geld, brief, spread, spreadProzent, st0, p0,
   * st1, p1, gewinnJeAktie, kgv, dividendeJeQuartal}, depot: {kaufkraft, leerverkaufWert, marginAuslastung, elo},
   * wirtschaft: {leitzins, inflation}, initialMargin}
   */
  'spBeispiel.lage': {
    label: 'Glossar: Beispiel aus der Spielsituation', llm: 'spBeispiel', len: [60, 600],
    check: { facts: (d) => J(d), forbid: [FORBID[1]] },
    vars: (d) => ({ [`a_${d.art}`]: true, schwelle: d.schwelle ?? '100 %', korb: d.korb ?? '100 €' }),
    rules: BEISPIEL,
    beispiel(i) {
      const d = dice(i, 'bsp');
      const f = d.one(FIRMEN); const k = d.num(5, 400, 2); const s = d.num(0.01, 0.6, 2);
      const eu2 = (x) => `${nf(x, 2)} €`;
      return {
        art: d.one(['spread', 'limit', 'orderbuch', 'kgv', 'dividende', 'shortOffen', 'shortNeu', 'kaufkraft', 'elo', 'leitzins', 'inflation']),
        aktie: { name: f.name, kurs: eu2(k), geld: eu2(k - s / 2), brief: eu2(k + s / 2), spread: eu2(s), spreadProzent: `${nf(s / k * 100, 2)} %`, st0: d.int(5, 900), p0: eu2(k + s / 2), st1: d.int(5, 900), p1: eu2(k + s), gewinnJeAktie: eu2(k / d.num(6, 30)), kgv: nf(d.num(6, 30), 1), dividendeJeQuartal: eu2(d.num(0.1, 3, 2)) },
        depot: { kaufkraft: eurT(d.int(0, 200000)), leerverkaufWert: eurT(d.int(1000, 90000)), marginAuslastung: `${d.int(1, 95)} %`, elo: d.int(700, 1900) },
        wirtschaft: { leitzins: `${nf(d.num(0.5, 6, 2), 2)} %`, inflation: `${nf(d.num(0, 8), 1)} %` }, initialMargin: '50 %', schwelle: '100 %', korb: '100 €',
      };
    },
  },

  /**
   * Saisonrückblick als Erzähltext (stage.js, Kennzahlen aus seasonreview.js build()). Daten: {name, season, live, days,
   * indexName, indexT, retT, alphaT, beat, even, rank, of, bestRank, leagueChange, best: {name, pnlT, pctT, offen}|null,
   * worst: {name, pnlT}|null, bestOpen: {name, pnlT, pctT}|null, top: {name, fills}|null, ddT|null, titel, erfolge, ohneTrade, ret}
   */
  stageReview: {
    label: 'Saisonrückblick (Erzähltext)', llm: 'stageReview', len: [80, 1000],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => ({
      ohneTrade: !!d.ohneTrade, live: !!d.live, rank: d.rank ?? null, bessereZwischen: !!(d.bestRank && d.rank && d.bestRank < d.rank), liga: !!d.leagueChange,
      best: d.best ?? null, worst: d.worst ?? null, bestOffen: !!d.best?.offen, open: d.bestOpen ?? null, topZ: !!(d.top && d.top.fills >= 3 && d.top.name !== d.best?.name),
      dd: !!d.ddT && d.ret > 0, titel: d.titel ?? null, erfolge: d.erfolge ?? 0, e1: d.erfolge === 1, r7allein: !d.rank && !!(d.titel || d.erfolge),
      r10: d.ret >= 10, r0p: d.ret >= 0 && d.ret < 10, rm: d.ret < 0 && d.ret > -10, rmm: d.ret <= -10, even: !!d.even, beat: !d.even && !!d.beat, lag: !d.even && !d.beat,
    }),
    rules: REVIEW,
    beispiel(i) {
      const d = dice(i, 'rev');
      const ret = d.num(-25, 35, 2), idx = d.num(-10, 15, 2), alpha = ret - idx; const [f1, f2, f3, f4] = d.some(FIRMEN, 4);
      const of = d.int(20, 300); const rank = d.r() < 0.85 ? d.int(1, of) : null;
      return {
        name: spieler(d), season: d.int(1, 40), live: d.r() < 0.4, days: d.int(5, 60), indexName: 'WIBO-10', indexT: sp(idx, 2), retT: sp(ret, 2), ret, alphaT: nf(Math.abs(alpha), 1), beat: alpha >= 0.05, even: Math.abs(alpha) < 0.05,
        rank, of, bestRank: rank && d.r() < 0.5 ? d.int(1, rank) : null, leagueChange: d.r() < 0.3 ? d.one(['Aufstieg in die Silberliga', 'Abstieg in die Bronzeliga', 'Aufstieg in die Goldliga', 'Klassenerhalt']) : null,
        best: d.r() < 0.85 ? { name: f1.name, pnlT: eurT(d.int(50, 20000)), pctT: d.r() < 0.8 ? sp(d.num(1, 120)) : null, offen: d.r() < 0.2 } : null,
        worst: d.r() < 0.75 ? { name: f2.name, pnlT: eurT(d.int(50, 15000)) } : null,
        bestOpen: d.r() < 0.35 ? { name: f3.name, pnlT: eurT(d.int(50, 9000)), pctT: d.r() < 0.7 ? sp(d.num(1, 60)) : null } : null,
        top: d.r() < 0.6 ? { name: f4.name, fills: d.int(2, 80) } : null, ddT: d.r() < 0.4 ? `${nf(d.num(10, 40), 1)} %` : null,
        titel: d.r() < 0.4 ? d.one(['Der Stratege', 'Dividendenkönigin', 'Turbo-Ritter', 'Ruhepol', 'Trendsurfer', 'Bärenbändiger']) : null, erfolge: d.r() < 0.5 ? d.int(1, 6) : 0,
        ohneTrade: d.r() < 0.08,
      };
    },
  },
};
