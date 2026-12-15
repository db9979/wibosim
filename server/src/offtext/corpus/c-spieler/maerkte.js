// Gebiet C – Märkte: Marktbericht je Börsenphase (coach.js, Feld „markt“ der Tagesnotiz). Die Dokumente der Märkte
// (mktai.js) stehen in dokumente.js.
import { dice, FIRMEN, BRANCHEN } from './beispiele.js';
import { richtung } from './figuren.js';
import { MAERKTE_DOKS } from './dokumente.js';
import { mitKontext } from '../../kontext.js';   // Kontext kx: Einstieg, Serie, Rückbezug

const J = (x) => JSON.stringify(x);
import { FORBID, ADVICE_C, FORECAST_C } from './forbid.js';
export { ADVICE_C, FORECAST_C };

const PHASEN = ['eroeffnung', 'mittag', 'schluss', 'abend', 'wochenende'];

export const MAERKTE = {
  // ==================================================================== Marktbericht je Phase
  /**
   * Marktbericht zur Börsenphase (Tagesnotiz des Coaches). Daten: {phase: eroeffnung|mittag|schluss|abend|wochenende,
   * index: {name, wert, chg}, up, down (Zahl steigender/fallender Aktien), beste/schlechteste: {name, chg},
   * bTop/bFlop: {name, chg} (Branchen), rohstoffe: [{name, chg}], krypto: {name, chg}|null, leitzins: Zahl|null}
   */
  mktBericht: {
    label: 'Marktbericht je Börsenphase', llm: 'coach', len: [120, 1000],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars(d) {
      const i = d.index ?? { name: 'WIBO-10', wert: 10000, chg: 0 };
      const roh = [...(d.rohstoffe ?? [])].filter((x) => Number.isFinite(x?.chg)).sort((a, b) => Math.abs(b.chg) - Math.abs(a.chg));
      // Art des Rohstoffs: Energie (Öl, Gas), Agrar (Weizen) – die Folgen im Nachsatz passen dann zum Rohstoff
      const art = (n) => (/öl|gas|strom/i.test(n) ? { energie: true } : /weizen|getreide|mais/i.test(n) ? { agrar: true } : { sonst: true });
      const r0 = roh[0] ? { ...roh[0], ...richtung(roh[0].chg, 0.3, 2), ...art(roh[0].name) } : null;
      const r1 = roh[1] ? { ...roh[1], ...richtung(roh[1].chg, 0.3, 2) } : null;
      const ph = PHASEN.includes(d.phase) ? d.phase : 'schluss';
      return {
        idx: { ...i, ...richtung(i.chg, 0.15, 1.2) }, r0, r1, roh: !!r0, zwei: !!r1,
        kr: d.krypto && Number.isFinite(d.krypto.chg) ? { ...d.krypto, ...richtung(d.krypto.chg, 0.5, 4) } : null,
        breite: (d.up ?? 0) + (d.down ?? 0) > 0, mehrUp: (d.up ?? 0) > (d.down ?? 0), mehrDown: (d.down ?? 0) > (d.up ?? 0),
        best: d.beste && d.beste.chg > 0 ? d.beste : null, worst: d.schlechteste && d.schlechteste.chg < 0 ? d.schlechteste : null,
        // Branchen: „vorn“ nur mit Plus, „hinten“ nur mit Minus – sonst „hält sich am besten“ bzw. „bleibt zurück“
        bt: d.bTop && d.bFlop && d.bTop.name !== d.bFlop.name && d.bTop.chg > d.bFlop.chg ? { top: d.bTop, flop: d.bFlop, plus: d.bTop.chg > 0.05, minus: d.bFlop.chg < -0.05 } : null,
        zins: Number.isFinite(d.leitzins), [`ph_${ph}`]: true, zu: ph === 'abend' || ph === 'wochenende',
      };
    },
    rules: {
      text: [
        '<auftakt> [?breite:<breite>] [?best | worst:<werte>] [?bt:<branchen>] [?roh:<rohstoff>] [?kr:<krypto>] [?zins:<zins>]',
        '<auftakt> [?bt:<branchen>] [?best | worst:<werte>] [?breite:<breite>] [?kr:<krypto>] [?roh:<rohstoff>]',
        '<auftakt> [?best | worst:<werte>] [?roh:<rohstoff>] [?bt:<branchen>] [?zins:<zins>] [?kr:<krypto>]',
        // Kontext: Einstieg aus Kalender/Wetter/Stimmung, Serie („dritter Tag in Folge“), Rückbezug auf ein Ereignis
        { if: 'kx.serie | kx.bezug | kx.auftakt', w: 2, t: [
          '[?kx.auftakt:<kx_auftakt> ]<auftakt> [?kx.serie:<kx_serie> ][?kx.bezug & !kx.serie:<kx_bezug> ][?best | worst:<werte>] [?breite:<breite>] [?zins:<zins>]',
          '<auftakt> [?best | worst:<werte>] [?kx.serie:<kx_serie> ][?kx.bezug & !kx.serie:<kx_bezug> ][?bt:<branchen>] [?roh:<rohstoff>]',
        ] },
      ],
      phasewort: [
        { if: 'ph_eroeffnung', t: ['Zum Handelsstart', 'Kurz nach der Eröffnung', 'Mit der Eröffnungsauktion', 'In den ersten Handelsminuten', 'Gleich zu Beginn des Handels', 'Nach dem Startschuss'] },
        { if: 'ph_mittag', t: ['Zur Mittagszeit', 'Um die Mitte des Handelstags', 'Gegen Mittag', 'Zur Halbzeit des Handels', 'Am Mittag', 'In der Mittagspause des Parketts'] },
        { if: 'ph_schluss', t: ['Zum Handelsschluss', 'Mit der Schlussglocke', 'Am Ende des Handelstags', 'Nach der Schlussauktion', 'Zum Schluss', 'Bei Handelsende'] },
        { if: 'ph_abend', t: ['Im Abendhandel', 'Nach Börsenschluss', 'Am Abend', 'Außerbörslich am Abend', 'Nach der Schlussglocke', 'Zu später Stunde'] },
        { if: 'ph_wochenende', t: ['Am Wochenende', 'Zum Wochenausklang', 'Über das Wochenende', 'Im Wochenendhandel', 'An diesem Wochenende'] },
      ],
      punkte: ['{idx.wert|zahl:0} Punkte', '{idx.wert|zahl:0} Zähler'],
      punkteD: ['{idx.wert|zahl:0} Punkten', '{idx.wert|zahl:0} Zählern'],
      idxsatz: [
        { if: 'idx.up & idx.stark', t: ['[zieht der {idx.name} <deutlich> an|klettert der {idx.name} <deutlich>|springt der {idx.name} <deutlich> nach oben]: {idx.chg|signed:2} % auf <punkte>', '[steht|liegt|notiert] der {idx.name} <deutlich> im Plus ({idx.chg|signed:2} %, <punkte>)'] },
        { if: 'idx.up & !idx.stark', t: ['[legt|zieht] der {idx.name} <leicht> [zu|an], {idx.chg|signed:2} % auf <punkte>', '[notiert|steht|liegt] der {idx.name} [freundlich|etwas fester|leicht im Plus] bei {idx.wert|zahl:0} Punkten ({idx.chg|signed:2} %)'] },
        { if: 'idx.down & idx.stark', t: ['[rutscht|fällt|sackt] der {idx.name} <deutlich> ab: {idx.chg|signed:2} % auf <punkte>', '[steht|notiert|liegt] der {idx.name} <deutlich> im Minus ({idx.chg|signed:2} %, <punkte>)'] },
        { if: 'idx.down & !idx.stark', t: ['[gibt|bröckelt] der {idx.name} <leicht> [nach|ab], {idx.chg|signed:2} % auf <punkte>', '[notiert|steht|liegt] der {idx.name} [etwas schwächer|leicht im Minus|etwas leichter] bei {idx.wert|zahl:0} Punkten ({idx.chg|signed:2} %)'] },
        { if: 'idx.flat', t: ['[tritt|bewegt sich] der {idx.name} [auf der Stelle|kaum|seitwärts], <punkte> und {idx.chg|signed:2} %', '[pendelt|verharrt|schwankt] der {idx.name} [um|bei] {idx.wert|zahl:0} Punkten ({idx.chg|signed:2} %)'] },
      ],
      stimmung: [
        { if: 'idx.up', t: ['die Stimmung ist [freundlich|zuversichtlich|gut|aufgeräumt]', 'Käufer haben [die Oberhand|das Sagen|leicht die Nase vorn]', 'es überwiegen die Optimisten', 'der Markt wirkt [robust|gefestigt|entspannt]'] },
        { if: 'idx.down', t: ['die Stimmung ist [gedrückt|vorsichtig|angespannt|nervös]', 'Verkäufer geben den Ton an', 'es überwiegt die Vorsicht', 'der Markt wirkt [angeschlagen|unsicher|dünnhäutig]'] },
        { if: 'idx.flat', t: ['ohne klare Richtung', 'die Lager halten sich die Waage', 'Abwarten ist angesagt', 'der Markt sammelt sich'] },
      ],
      auftakt: [
        { if: '!zu', t: ['<phasewort> <idxsatz>[, <stimmung>|].', '<phasewort> <idxsatz>; <stimmung>.'] },
        { if: 'ph_eroeffnung', t: '[Die Eröffnungsauktion ist durch|Die ersten Kurse stehen|Der Handel läuft an|Das Parkett ist offen], [und|und gleich] [schon jetzt|zu Beginn|in den ersten Minuten] <idxsatz>.' },
        { if: 'zu', t: [
          '<phasewort> ruht der Leitindex: Der {idx.name} [blieb|schloss] bei {idx.wert|zahl:0} Punkten ({idx.chg|signed:2} % <gestern>), gehandelt wird [nur noch|jetzt] beim Market Maker[, <stimmung>|].',
          '<phasewort> zählt der Schlussstand: {idx.name} <punkte>, {idx.chg|signed:2} % <gestern>[; außerbörsliche Kurse ändern daran nichts|; der Abendhandel bewegt den Index nicht|; der Leitindex wird erst wieder zur Eröffnung berechnet].',
          '[Die Börse hat geschlossen|Das Parkett ist zu|Der reguläre Handel ruht], [der Leitindex|der {idx.name}] steht bei <punkteD> ({idx.chg|signed:2} % <gestern>)[, <stimmung>|].',
        ] },
      ],
      breite: [
        { if: 'mehrUp', t: ['[Auf breiter Front|In der Breite|Quer über den Kurszettel|Über alle Werte gesehen] überwiegen die Gewinner: {up} Aktien [im Plus|mit Aufschlägen|höher], {down} [im Minus|schwächer|mit Abschlägen][, <breitezus_up>|].', '[Auf dem Kurszettel|In der Breite|Insgesamt|Über alle Branchen] stehen {up} [Gewinner|Aktien im Plus|steigende Werte] {down} [Verlierern|fallenden Werten|Aktien im Minus] gegenüber: [ein freundliches Bild|die Breite stützt den Index|mehr Licht als Schatten|der Kurszettel ist überwiegend grün][, <breitezus_up>|].'] },
        { if: 'mehrDown', t: ['[In der Breite|Auf dem Kurszettel|Quer durch die Branchen|Über alle Werte gesehen] dominieren die Verlierer: {down} Aktien [im Minus|schwächer|mit Abschlägen], nur {up} [im Plus|höher|mit Aufschlägen][, <breitezus_down>|].', '[Auf dem Kurszettel|In der Breite|Unterm Strich|Insgesamt|Über alle Branchen] [zählen wir|stehen|sind es] {down} [fallende Werte|Aktien im Minus|Verlierer] gegen {up} [steigende|Gewinner|Aktien im Plus]: [die Breite ist schwach|das Bild ist eher trüb|der Kurszettel ist überwiegend rot|es fehlt an Kaufinteresse|die Abgaben sind breit gestreut][, <breitezus_down>|].'] },
        { if: '!mehrUp & !mehrDown', t: ['[Gewinner und Verlierer halten sich die Waage|Das Feld ist ausgeglichen|Die Breite ist neutral]: je {up} Aktien [im Plus und im Minus|auf beiden Seiten][, <breitezus_flat>|].'] },
      ],
      breitezus_up: ['getragen von vielen Branchen', 'nicht nur von wenigen Schwergewichten', 'ein Zeichen für breites Interesse', 'auch Nebenwerte machen mit'],
      breitezus_down: ['nur wenige Werte stemmen sich dagegen', 'auch solide Werte bleiben nicht verschont', 'die Abgaben ziehen sich durch viele Branchen', 'kaum eine Branche bleibt verschont'],
      breitezus_flat: ['ein typisches Bild für einen ruhigen Tag', 'ohne klare Tendenz', 'ein Markt im Wartemodus'],
      werte: [
        { if: 'best & worst', t: [
          '[Vorn im Kurszettel|An der Spitze|Ganz oben] [steht|liegt|findet sich] {best.name} ({best.chg|signed:1} %), [am Ende|ganz hinten|auf dem letzten Platz] {worst.name} ({worst.chg|signed:1} %).',
          '[Gefragt|Gesucht|Beliebt] ist <vorallem> {best.name} mit {best.chg|signed:1} %, [[abgegeben|gemieden] wird|unter Druck steht] {worst.name} ({worst.chg|signed:1} %).',
          'Die [größten|stärksten|auffälligsten] Ausschläge: {best.name} [mit|bei] {best.chg|signed:1} % [oben|nach oben], {worst.name} [mit|bei] {worst.chg|signed:1} % [unten|nach unten].',
          '{best.name} [führt die Gewinnerliste an|setzt sich an die Spitze|ist der Tagessieger] ({best.chg|signed:1} %), {worst.name} [trägt die rote Laterne|bildet das Schlusslicht|landet am Ende] ({worst.chg|signed:1} %).',
        ] },
        { if: 'best & !worst', t: ['[Größter Gewinner|Vorn|An der Spitze] ist {best.name} mit {best.chg|signed:1} %[; Verlierer gibt es kaum|; nennenswerte Verlierer fehlen|].', '{best.name} [führt die Gewinnerliste an|liegt vorn|zieht davon|setzt sich ab] ({best.chg|signed:1} %)[, <breitezus_up>|].'] },
        { if: '!best & worst', t: ['[Größter Verlierer|Am schwächsten|Schlusslicht] ist {worst.name} mit {worst.chg|signed:1} %[; Gewinner sind rar|].', '{worst.name} [steht am Ende|liegt hinten|ist das Schlusslicht|wird abgestraft] ({worst.chg|signed:1} %)[, <breitezus_down>|].'] },
      ],
      branchen: [
        { if: 'bt.plus & bt.minus', t: [
          '[Unter den Branchen|Bei den Branchen|Im Branchenvergleich|Nach Branchen] [liegt|steht] {bt.top.name} vorn ({bt.top.chg|signed:1} %), {bt.flop.name} [hinten|am Ende|zurück] ({bt.flop.chg|signed:1} %)[ – <branchenzus>|].',
          '[Stärkste|Beste|Führende] Branche ist {bt.top.name} mit {bt.top.chg|signed:1} %, [schwächste ist|am schwächsten zeigt sich|zurück bleibt] {bt.flop.name} mit {bt.flop.chg|signed:1} %[; <branchenzus>|].',
          'Im Branchenbild [ist {bt.top.name} gefragt|steht {bt.top.name} vorn|liegt {bt.top.name} obenauf] ({bt.top.chg|signed:1} %), {bt.flop.name} [gemieden|schwach|unter Druck] ({bt.flop.chg|signed:1} %)[ – <branchenzus>|].',
        ] },
        { if: '!bt.plus', t: [
          '[Keine Branche schafft es ins Plus|Im Plus liegt keine Branche|Unter den Branchen gibt es keinen Gewinner]: [Am besten hält sich|Noch am stabilsten ist|Am wenigsten verliert] {bt.top.name} ({bt.top.chg|signed:1} %), [am schwächsten ist|am meisten verliert|deutlich zurück liegt] {bt.flop.name} ({bt.flop.chg|signed:1} %).',
          '[Selbst die beste Branche|Auch die stärkste Branche] [kommt nicht ins Plus|bleibt ohne Gewinn]: {bt.top.name} mit {bt.top.chg|signed:1} %; {bt.flop.name} [trifft es am härtesten|ist am schwächsten] ({bt.flop.chg|signed:1} %).',
        ] },
        { if: 'bt.plus & !bt.minus', t: [
          '[Alle Branchen halten sich|Keine Branche rutscht nennenswert ins Minus|Die Branchen stehen geschlossen]: {bt.top.name} [führt|liegt vorn] mit {bt.top.chg|signed:1} %, [am wenigsten gewinnt|selbst das Schlusslicht|am Ende steht] {bt.flop.name} ({bt.flop.chg|signed:1} %).',
          '[Breite Zustimmung über die Branchen|Ein Tag ohne klare Verlierer bei den Branchen]: {bt.top.name} [mit|bei] {bt.top.chg|signed:1} % vorn, {bt.flop.name} [mit|bei] {bt.flop.chg|signed:1} % [hinten|am Ende|zuletzt][ – <branchenzus>|].',
        ] },
      ],
      branchenzus: ['ein Muster, das oft an Zinsen und Rohstoffen hängt', 'solche Unterschiede gleichen sich in einem gestreuten Depot aus', 'wer beide Branchen hält, merkt davon wenig', 'ein Blick auf die Gewichte im eigenen Depot lohnt', 'Branchen bewegen sich oft gemeinsam', 'das zeigt, wie wichtig Streuung ist'],
      rohwo: ['Bei den Rohstoffen', 'An den Rohstoffmärkten', 'Unter den Rohstoffen', 'Am Rohstoffmarkt', 'Im Rohstoffhandel'],
      roh2: ['{r1.name} [kommt auf|steht bei|liegt bei|bewegt sich um] {r1.chg|signed:1} %', 'daneben {r1.name} mit {r1.chg|signed:1} %', 'während {r1.name} [auf|bei] {r1.chg|signed:1} % [steht|kommt]'],
      rohstoff: [
        { if: 'r0.up', t: [
          '<rohwo> [zieht {r0.name} <deutlich> an|klettert {r0.name} <deutlich>] ({r0.chg|signed:1} %)[?zwei:, <roh2>].',
          '{r0.name} [verteuert sich|wird teurer|zieht an] um {r0.chg|abs|zahl:1} %[?zwei:, <roh2>][?!zwei:[; <rohzus_up>|]].',
          '<rohwo> fällt {r0.name} auf: [ein Plus von|ein Aufschlag von] {r0.chg|abs|zahl:1} %[?zwei:, <roh2>][?!zwei:[ – <rohzus_up>|]].',
        ] },
        { if: 'r0.down', t: [
          '<rohwo> [gibt|bröckelt] {r0.name} [spürbar|merklich|deutlich] ab ({r0.chg|signed:1} %)[?zwei:, <roh2>].',
          '{r0.name} [verbilligt sich|wird günstiger|gibt nach] um {r0.chg|abs|zahl:1} %[?zwei:, <roh2>][?!zwei:[; <rohzus_down>|]].',
          '<rohwo> fällt {r0.name} auf: [ein Minus von|ein Abschlag von] {r0.chg|abs|zahl:1} %[?zwei:, <roh2>][?!zwei:[ – <rohzus_down>|]].',
        ] },
        { if: 'r0.flat', t: ['[Die Rohstoffe|Rohstoffe] [bewegen sich kaum|treten auf der Stelle|bleiben ruhig|zeigen wenig Bewegung]: {r0.name} {r0.chg|signed:1} %[?zwei:, <roh2>][ – <rohzus_flat>|].'] },
      ],
      rohzus_up: [
        { if: 'r0.energie', t: ['das spüren energiehungrige Branchen', 'das bewegt Energie- und Chemiewerte', 'Industrie und Logistik zahlen mehr', 'Förderer und Händler profitieren eher'] },
        { if: 'r0.agrar', t: ['Mühlen und Lebensmittelhersteller zahlen mehr', 'für Landwirte eine gute Nachricht', 'das landet irgendwann im Brotpreis'] },
        { if: 'r0.sonst', t: ['Produzenten profitieren eher', 'wer einkauft, zahlt mehr'] },
      ],
      rohzus_down: [
        { if: 'r0.energie', t: ['das entlastet Verbraucher von Energie', 'Versorger und Industrie atmen auf', 'Fluglinien und Logistiker rechnen mit Entlastung', 'Förderer verdienen etwas weniger'] },
        { if: 'r0.agrar', t: ['Mühlen und Bäcker atmen auf', 'Landwirte bekommen weniger für die Ernte', 'gut für Lebensmittelhersteller'] },
        { if: 'r0.sonst', t: ['gut für alle, die Rohstoffe einkaufen', 'Produzenten verdienen etwas weniger'] },
      ],
      rohzus_flat: ['wenig Impulse von dieser Seite', 'kein Thema für den Gesamtmarkt', 'die Rohstoffe liefern keine Schlagzeilen'],
      krwer: ['Der {kr.name}', 'Der {kr.name}, rund um die Uhr gehandelt,', 'Der {kr.name}, der auch nachts handelt,', 'Der {kr.name}, der nie schließt,', 'Der {kr.name} als einziger Wert ohne Handelsschluss'],
      krypto: [
        { if: 'kr.up', t: ['<krwer> [steigt um {kr.chg|abs|zahl:1} %|legt um {kr.chg|abs|zahl:1} % zu|klettert um {kr.chg|abs|zahl:1} %][ – <kryptozus>|].', '[Krypto|Beim Krypto-Handel|Im Kryptohandel|Abseits der Aktien]: {kr.name} [mit|bei] {kr.chg|signed:1} % [<derzeit>|<heute>|seit dem Vorabend|auf Tagessicht], [<kryptozus>|ein Plus für Krypto-Besitzer|die Nachfrage zieht an].'] },
        { if: 'kr.down', t: ['<krwer> [fällt um {kr.chg|abs|zahl:1} %|gibt um {kr.chg|abs|zahl:1} % nach|rutscht um {kr.chg|abs|zahl:1} % ab][ – <kryptozus>|].', '[Krypto|Beim Krypto-Handel|Im Kryptohandel|Abseits der Aktien]: {kr.name} [mit|bei] {kr.chg|signed:1} % [<derzeit>|<heute>|seit dem Vorabend|auf Tagessicht], [<kryptozus>|ein Rücksetzer für Krypto-Besitzer|die Verkäufer sind am Zug].'] },
        { if: 'kr.flat', t: ['<krwer> [bleibt ruhig|bewegt sich kaum|tritt auf der Stelle] ({kr.chg|signed:1} %)[, <kryptozus>|].'] },
      ],
      kryptozus: ['wie so oft mit großen Ausschlägen', 'die Krypto-Grenze im Depot bleibt zu beachten', 'Schwankungen sind dort normal', 'ein Markt mit eigenem Rhythmus', 'kein Vergleich zur Ruhe am Aktienmarkt', 'auch außerhalb der Börsenzeiten'],
      zins: [
        'Der Leitzins der Zentralbank [liegt|steht|verharrt] [weiter|unverändert|derzeit] bei {leitzins|pct:2}[ – <zinszus>|].',
        '[Im Hintergrund|Als Rahmen|Zur Einordnung|Nicht vergessen]: Leitzins {leitzins|pct:2}[, <zinszus>|].',
        '[Die Zentralbank|Die Notenbank von Wiborien|Der Zentralbankrat] [hält|lässt] den Leitzins [<derzeit>|weiter|unverändert|bis auf Weiteres] [bei|auf] {leitzins|pct:2}[; <zinszus>|, <zinszus>].',
      ],
      zinszus: ['das prägt Banken, Immobilien und Anleihen', 'wichtig für hoch verschuldete Firmen', 'Anleihen reagieren darauf zuerst', 'Versorger und Immobilienwerte hängen daran', 'er bestimmt, was Bargeld und Anleihen bringen'],
    },
    beispiel: mitKontext('mktBericht', (i) => {
      const d = dice(i, 'mkb');
      const fs = d.some(FIRMEN, 2);
      const bs = d.some(BRANCHEN, 2);
      return {
        phase: d.one(PHASEN), index: { name: 'WIBO-10', wert: d.int(8500, 12500), chg: d.num(-2.5, 2.5, 2) }, up: d.int(0, 40), down: d.int(0, 40),
        beste: { name: fs[0].name, chg: d.num(0.2, 9) }, schlechteste: { name: fs[1].name, chg: -d.num(0.2, 9) },
        bTop: { name: bs[0].name, chg: d.num(-0.5, 3) }, bFlop: { name: bs[1].name, chg: d.num(-3, 0.4) },
        rohstoffe: d.some([{ name: 'Rohöl' }, { name: 'Erdgas' }, { name: 'Gold' }, { name: 'Weizen' }], d.int(0, 3)).map((x) => ({ ...x, chg: d.num(-4, 4) })),
        krypto: d.r() < 0.6 ? { name: 'WiboCoin', chg: d.num(-8, 8) } : null, leitzins: d.r() < 0.5 ? d.num(0.5, 6, 2) : null,
      };
    }),
  },
  ...MAERKTE_DOKS,
};
