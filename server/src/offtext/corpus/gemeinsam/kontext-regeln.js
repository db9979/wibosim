// Gemeinsame Regeln für den Kontext (kx, offtext/kontext.js): Einstiege aus Kalender, Wetter und Stimmung, Serien,
// Rückbezüge auf frühere Ereignisse, laufende Fäden, Haltung und Bildwelt der Figuren, Straßenstimmen, Redensarten,
// Regionalzeitungen und der persönliche Bezug für den lesenden Spieler.
//
// Alle Regeln sind optional gedacht: die Gebiete rufen sie nur unter Bedingung auf ([?kx.auftakt:<kx_auftakt> ],
// [?kx.serie:<kx_serie> ] …). Jede Regel liefert ganze Sätze mit Schlusspunkt. Stilmarken (@skeptisch, @begeistert,
// @trocken, @ironisch, @kurz, @lang) gewichten Alternativen nach der Figur (kontext.js stilAlts). Keine Kursprognosen,
// keine Empfehlungen; Zahlen nur aus kx (Prozent im persönlichen Bezug).

const W = '{kx.wetter.adj|cap}er {kx.kal.wochentag}';               // „Verregneter Freitag“

export const KONTEXT_REGELN = {
  // ==================================================================== Einstieg (ganzer Satz)
  kx_auftakt: [
    { if: 'kx.kal.feiertag', w: 3, t: '<kx_a_feiertag>' },
    { if: 'kx.kal.vorFeiertag', w: 3, t: '<kx_a_vorfeiertag>' },
    { if: 'kx.kal.quartalsende', w: 3, t: '<kx_a_quartal>' },
    { if: 'kx.kal.monatsende & !kx.kal.quartalsende', w: 2, t: '<kx_a_monat>' },
    { if: 'kx.kal.jahresende', w: 2, t: '<kx_a_jahr>' },
    { if: 'kx.wahlwoche & !kx.f_brief', w: 3, t: '<kx_a_wahl>' },
    { if: 'kx.saisonende | kx.finale', w: 2, t: '<kx_a_saisonende>' },
    { if: 'kx.saisonstart', w: 2, t: '<kx_a_saisonstart>' },
    { if: 'kx.kal.montag | kx.kal.freitag', w: 1, t: '<kx_a_woche>' },
    { w: 4, t: '<kx_a_wetter>' },
  ],
  kx_wtag_wetter: [
    `${W} in {kx.wetter.ort}`, `${W} {kx.wetter.regionDat}`, 'Ein {kx.kal.wochentag} bei {kx.wetter.wort} in {kx.wetter.ort}',
    '{kx.kal.wochentag} in {kx.wetter.ort} bei {kx.wetter.wort}', 'Ein {kx.kal.wochentag} mit {kx.wetter.wort} {kx.wetter.regionDat}',
    '{kx.kal.jzAdj|cap}er {kx.kal.wochentag} in {kx.wetter.ort}',
  ],
  kx_stimmungswort: [
    { if: 'kx.st_euphorie', t: ['Hochstimmung', 'Feierlaune', 'beinahe Übermut', 'Euphorie'] },
    { if: 'kx.st_optimismus', t: ['Zuversicht', 'vorsichtiger Optimismus', 'gute Laune', 'freundliche Stimmung'] },
    { if: 'kx.st_unsicherheit', t: ['Unsicherheit', 'Nervosität', 'Zurückhaltung', 'eine gewisse Unruhe'] },
    { if: 'kx.st_panik', t: ['Hektik', 'blanke Nervosität', 'Fluchtstimmung', 'Alarmstimmung'] },
    { if: 'kx.st_flaute', t: ['Flaute', 'Langeweile', 'gähnende Ruhe', 'Stillstand'] },
  ],
  kx_a_wetter: [
    { if: 'kx.stimmung & kx.f_markt', t: ['<kx_wtag_wetter> – und auf dem Parkett [herrscht|regiert|spürt man] <kx_stimmungswort>.', '<kx_wtag_wetter>; [an der Börse|auf dem Parkett|unter den Händlern] [herrscht|regiert|überwiegt] <kx_stimmungswort>.'] },
    { if: 'kx.f_markt | kx.f_zins | kx.f_energie', t: ['<kx_wtag_wetter> – [der Blick geht trotzdem auf die Kurstafel|an der Börse zählen andere Wetterdaten|auf dem Parkett interessiert vor allem eine Tafel|die Händler schauen lieber auf ihre Bildschirme].', 'Bei {kx.wetter.wort} {kx.wetter.regionDat} [rechnet man an der Börse wie immer|bleibt der Blick auf den Kursen|wird auf dem Parkett gerechnet].'] },
    { if: 'kx.f_volk | kx.f_politik', t: ['<kx_wtag_wetter> – [die Menschen reden über die Lage im Land|an den Küchentischen geht es um Politik|auf den Straßen wird diskutiert|im Café nebenan ist die Politik Thema].', 'Bei {kx.wetter.wort} {kx.wetter.regionDat} [ist die Stimmung im Land Gesprächsthema|reden die Leute über die Regierung|wird auf dem Marktplatz über Politik gestritten].'] },
    { if: 'kx.f_brief', t: ['<kx_wtag_wetter> – [Zeit für einen Blick auf dein Depot|ein guter Moment für einen Rückblick|hier kommt deine Übersicht].', 'Bei {kx.wetter.wort} {kx.wetter.regionDat} [kommt hier deine Übersicht|liest sich ein Rückblick ganz gut|ist Zeit für deine Zahlen].'] },
    { if: 'kx.f_firma', t: ['<kx_wtag_wetter> – [in den Büros wird gearbeitet|die Werkhallen laufen|die Geschäfte gehen weiter].'] },
  ],
  kx_a_feiertag: [
    '{kx.kal.am|cap} [ist es ruhig in {kx.wetter.ort}|liegt Feiertagsruhe über {kx.wetter.ort}|gehen die Uhren in {kx.wetter.ort} langsamer][, draußen {kx.wetter.adj}es Wetter|].',
    '[Feiertag in Wiborien|Ein Feiertag im Kalender]: {kx.kal.am|cap} [bleiben viele zu Hause|zählt in {kx.wetter.ort} die Familie mehr als die Tagespolitik|hat {kx.wetter.ort} frei].',
  ],
  kx_a_vorfeiertag: [
    'Kurz vor {kx.kal.vor} [sind die Gedanken in {kx.wetter.ort} schon halb bei den freien Tagen|packen in {kx.wetter.ort} viele schon die Taschen|wird in {kx.wetter.ort} schon eingekauft].',
    '{kx.kal.wochentag} vor {kx.kal.vor}, bei {kx.wetter.wort} {kx.wetter.regionDat} – [die Feiertagsstimmung ist schon zu spüren|man merkt, dass freie Tage kommen].',
  ],
  kx_a_quartal: [
    'Zum Ende des {kx.kal.quartal} Quartals [wird überall Bilanz gezogen|rechnen viele ihre Bücher durch|schauen alle auf die Quartalszahlen][ – ein {kx.wetter.adj}er {kx.kal.wochentag} in {kx.wetter.ort}|].',
    'Quartalsende im {kx.kal.monat}: [Kassenwarte und Buchhalter haben Hochbetrieb|in den Büros wird gezählt und abgeglichen|die Bücher des {kx.kal.quartal} Quartals werden geschlossen][, auch in {kx.wetter.ort}|].',
  ],
  kx_a_monat: [
    'Der {kx.kal.monat} geht zu Ende, [und das Monatsende steht vor der Tür|und in {kx.wetter.ort} wird schon der nächste Monat geplant|ein {kx.wetter.adj}er {kx.kal.wochentag} zum Ausklang].',
    'Monatsende im {kx.kal.monat}: [Miete, Lohn und Kassensturz|Zeit für den Kassensturz|die Abrechnungen stapeln sich][ – auch in {kx.wetter.ort}|, bei {kx.wetter.wort} {kx.wetter.regionDat}].',
  ],
  kx_a_jahr: [
    'Das Jahr [neigt sich dem Ende zu|ist fast vorbei|biegt in die letzten Tage ein], und [in {kx.wetter.ort}|{kx.wetter.regionDat}] [zieht man schon Bilanz|wird zurückgeblickt|sind die Vorsätze fürs neue Jahr Thema].',
  ],
  kx_a_wahl: [
    '[Mitten in der Wahlwoche|Wenige Tage vor der Wahl|In der Woche vor der Wahl] [ist die Politik überall Thema|blickt das Land auf die Urnen|hängen in {kx.wetter.ort} die Plakate dicht an dicht][, auch bei {kx.wetter.wort}|].',
    'Wahlwoche in Wiborien: [in {kx.wetter.ort} wird an jedem Stand diskutiert|die Parteien werben bis zur letzten Minute|die Umfragen sind Tagesgespräch].',
  ],
  kx_a_saisonende: [
    '[Die Saison biegt auf die Zielgerade ein|Die Saison geht in die letzten Tage|Es ist Endspurt in der Saison][?kx.finale: – die Finalwoche läuft][, ein {kx.wetter.adj}er {kx.kal.wochentag}|].',
  ],
  kx_a_saisonstart: [
    '[Die neue Saison ist noch jung|Frische Saison, frische Depots|Die Saison hat gerade erst begonnen][, und in {kx.wetter.ort} beginnt sie bei {kx.wetter.wort}|; ein {kx.wetter.adj}er {kx.kal.wochentag}].',
  ],
  kx_a_woche: [
    { if: 'kx.kal.montag', t: ['[Wochenstart|Ein neuer Wochenbeginn|Montag] in {kx.wetter.ort}[, bei {kx.wetter.wort}|]: [die Woche beginnt, wie die letzte endete|alles auf Anfang|der Kalender ist noch leer].'] },
    { if: 'kx.kal.freitag', t: ['Freitag in {kx.wetter.ort}[, bei {kx.wetter.wort}|]: [das Wochenende ist in Sicht|die Woche wird abgerechnet|es geht auf den Feierabend zu].'] },
  ],

  // ==================================================================== Serie („dritter Tag in Folge“)
  kx_serie: [
    { if: 'kx.serie.auf', t: [
      '{kx.serie.name|cap} [legt|steigt] damit den {kx.serie.ord} Handelstag in Folge zu.',
      'Es ist der {kx.serie.ordN} Tag in Folge mit Plus für {kx.serie.akk}.',
      '[Schon|Bereits] den {kx.serie.ord} Tag hintereinander [geht es|ging es] für {kx.serie.akk} [aufwärts|nach oben].',
      '{kx.serie.name|cap} [schreibt|schafft] den {kx.serie.ord} Gewinntag in Folge[ – eine Serie, die auffällt|; die Serie hält|].',
    ] },
    { if: 'kx.serie.ab', t: [
      '{kx.serie.name|cap} [gibt|verliert] damit den {kx.serie.ord} Handelstag in Folge nach.',
      'Es ist der {kx.serie.ordN} Tag in Folge mit Minus für {kx.serie.akk}.',
      '[Schon|Bereits] den {kx.serie.ord} Tag hintereinander [geht es|ging es] für {kx.serie.akk} [abwärts|nach unten].',
      '{kx.serie.name|cap} [kommt|reiht] den {kx.serie.ord} Verlusttag in Folge[ – die Serie hält an|; ein Ende ist nicht in Sicht|].',
    ] },
  ],

  // ==================================================================== Rückbezug („wie schon nach der Zinsentscheidung vom Dienstag“)
  kx_bezug: [
    { if: 'kx.bezug.auf', w: 2, t: ['Wie schon nach {kx.bezug.dat} {kx.bezug.wann} geht es [aufwärts|nach oben|bergauf].', '[Ähnlich|Ganz ähnlich] wie nach {kx.bezug.dat} {kx.bezug.wann} [überwiegen die Käufer|ziehen die Kurse an|liegt das Plus vorn].'] },
    { if: 'kx.bezug.ab', w: 2, t: ['Wie schon nach {kx.bezug.dat} {kx.bezug.wann} geht es [abwärts|nach unten|bergab].', '[Ähnlich|Ganz ähnlich] wie nach {kx.bezug.dat} {kx.bezug.wann} [haben die Verkäufer das Sagen|geben die Kurse nach|liegt das Minus vorn].'] },
    { if: '!kx.bezug.pl', t: ['{kx.bezug.nom|cap} {kx.bezug.wann} [wirkt noch nach|ist noch nicht vergessen|bleibt Gesprächsthema|beschäftigt viele weiter].', 'Noch [wirkt|hallt] {kx.bezug.nom} {kx.bezug.wann} nach[?kx.f_markt: – nicht nur auf dem Parkett].', '[Im Hinterkopf bleibt|Präsent bleibt|Unvergessen ist] {kx.bezug.nom} {kx.bezug.wann}.'] },
    { if: 'kx.bezug.pl', t: ['{kx.bezug.nom|cap} {kx.bezug.wann} [wirken noch nach|sind noch nicht vergessen|bleiben Gesprächsthema|beschäftigen viele weiter].', 'Noch [wirken|hallen] {kx.bezug.nom} {kx.bezug.wann} nach[?kx.f_markt: – nicht nur auf dem Parkett].'] },
  ],
  // ==================================================================== Laufender Faden („geht in die zweite Woche“)
  kx_faden: [
    { if: 'kx.faden.woche', t: [
      '{kx.faden.nom|cap} geht in die {kx.faden.woche} Woche.',
      '{kx.faden.nom|cap} [dauert|zieht sich] inzwischen bis in die {kx.faden.woche} Woche[ – ein Ende ist nicht absehbar|; ausgestanden ist nichts|].',
      '[Schon die|Inzwischen die] {kx.faden.woche} Woche: {kx.faden.nom|cap} [bleibt auf der Tagesordnung|hält Wiborien in Atem|beschäftigt die Beteiligten weiter].',
    ] },
    { if: '!kx.faden.woche', t: [
      '{kx.faden.nom|cap} läuft {kx.faden.seit}[ – ausgestanden ist nichts|; ein Ergebnis steht noch aus|].',
      '[Noch offen|Weiter offen|Ungelöst] ist {kx.faden.nom}, [Thema {kx.faden.seit}|ein Dauerbrenner {kx.faden.seit}].',
    ] },
  ],

  // ==================================================================== Haltung und Bildwelt der Figur (Kommentare, Berichte)
  // Höchstens zwei Teile je Satz: Bild und Marotte oder Bild und Haltung – drei lose Teile („der Himmel ist blau – Vorräte
  // sind die halbe Ruhe; Gewissheiten sind Mangelware“) klingen nach Bausteinen. Kein „Bild des Tages“ (auch Wochentexte).
  kx_haltung: [
    '<kx_haltung_kern>: <kx_bild>[?kx.marotte: – {kx.marotte}].',
    '[Im Bild gesprochen|Mein Eindruck|Bildlich gesprochen]: <kx_bild>[?kx.marotte: – {kx.marotte}][?!kx.marotte:; <kx_haltung_nach>].',
  ],
  kx_haltung_kern: [
    '@skeptisch Ich bleibe skeptisch', '@skeptisch Mir ist das alles zu glatt', '@skeptisch Misstrauen schadet an solchen Tagen selten', '@skeptisch Ich traue dem Bild noch nicht',
    '@begeistert Was für ein Schauspiel', '@begeistert Man darf sich auf mehr freuen', '@begeistert Spannender kann ein Börsentag kaum sein', '@begeistert Das ist Börse, wie man sie liebt',
    '@trocken Nüchtern betrachtet', '@trocken Festzuhalten bleibt', '@trocken Kurz notiert', '@trocken Ohne Schnörkel gesagt',
    '@ironisch Wer hätte das gedacht', '@ironisch Welch eine Überraschung', '@ironisch Man gönnt sich ja sonst nichts', '@ironisch Die Börse liebt ihre kleinen Dramen',
  ],
  kx_haltung_nach: [
    '@skeptisch ich warte lieber ab, bevor ich mir ein Urteil erlaube', '@skeptisch der zweite Blick lohnt mehr als der erste', '@skeptisch Gewissheiten sind an der Börse Mangelware',
    '@begeistert genau dafür lohnt sich der Blick auf die Kurstafel', '@begeistert so macht Zuschauen Freude', '@begeistert mehr Bewegung kann man sich kaum wünschen',
    '@trocken mehr ist dazu nicht zu sagen', '@trocken der Rest steht in den Zahlen', '@trocken das genügt als Befund',
    '@ironisch das Publikum ist begeistert, die Kritik weniger', '@ironisch das Drehbuch schreibt sich offenbar selbst', '@ironisch die Pointe kommt sicher noch',
  ],
  kx_bild: [
    { if: 'kx.autor.bild=="buehne"', t: ['<kx_bild_buehne>'] }, { if: 'kx.autor.bild=="see"', t: ['<kx_bild_see>'] },
    { if: 'kx.autor.bild=="wetter"', t: ['<kx_bild_wetter>'] }, { if: 'kx.autor.bild=="sport"', t: ['<kx_bild_sport>'] },
    { if: 'kx.autor.bild=="uhrwerk"', t: ['<kx_bild_uhrwerk>'] }, { if: 'kx.autor.bild=="garten"', t: ['<kx_bild_garten>'] },
    { if: 'kx.autor.bild=="werkstatt"', t: ['<kx_bild_werkstatt>'] }, { if: 'kx.autor.bild=="schach"', t: ['<kx_bild_schach>'] },
    { if: '!kx.autor', t: ['die Lage spricht für sich'] },
  ],
  kx_bild_buehne: [
    { if: 'kx.ton_gut', t: ['das Parkett spielt eine Komödie mit Happy End', 'auf der Bühne stehen heute die Gewinner im Rampenlicht', 'das Publikum fordert schon die Zugabe'] },
    { if: 'kx.ton_schlecht', t: ['auf der Bühne wird ein Drama gegeben', 'das Parkett spielt heute Tragödie', 'im Saal hört man eher Seufzer als Applaus'] },
    { if: 'kx.ton_ruhig | !kx.ton', t: ['die Bühne bleibt fast leer', 'das Stück stockt im zweiten Akt', 'der Saal wartet auf den Auftritt'] },
  ],
  kx_bild_see: [
    { if: 'kx.ton_gut', t: ['der Wind steht günstig, die Segel sind voll', 'die Flut trägt fast alle Boote', 'die See ist glatt, der Kurs stimmt'] },
    { if: 'kx.ton_schlecht', t: ['die See ist kabbelig, an Deck wird es ungemütlich', 'der Wind hat gedreht, die Boote schaukeln', 'Sturmwarnung auf dem Parkett'] },
    { if: 'kx.ton_ruhig | !kx.ton', t: ['Flaute auf dem Wasser, die Segel hängen schlaff', 'die See liegt still wie ein Teich', 'kein Lüftchen bewegt die Boote'] },
  ],
  kx_bild_wetter: [
    { if: 'kx.ton_gut', t: ['der Himmel über dem Parkett ist blau', 'die Sonne scheint, doch Wolken ziehen immer irgendwann auf', 'das Hoch hält sich erstaunlich lange'] },
    { if: 'kx.ton_schlecht', t: ['über dem Parkett hängen dunkle Wolken', 'ein Tief zieht über die Kurstafel', 'Regen auf dem Parkett, und kein Schirm in Sicht'] },
    { if: 'kx.ton_ruhig | !kx.ton', t: ['das Wetter an der Börse ist grau und windstill', 'Nebel liegt über den Kursen', 'kein Hoch, kein Tief, nur Grau'] },
  ],
  kx_bild_sport: [
    { if: 'kx.ton_gut', t: ['die Kurse laufen wie im Endspurt', 'das ist ein Sieg mit Ansage', 'die Gewinner reißen die Arme hoch'] },
    { if: 'kx.ton_schlecht', t: ['das Feld kommt kaum aus den Startblöcken', 'mancher Favorit liegt am Boden', 'die Abwehr wackelt bedenklich'] },
    { if: 'kx.ton_ruhig | !kx.ton', t: ['das Spiel plätschert im Mittelfeld', 'Halbzeit ohne Tore', 'beide Seiten spielen auf Zeit'] },
  ],
  kx_bild_uhrwerk: [
    { if: 'kx.ton_gut', t: ['das Uhrwerk läuft geölt', 'die Zahnräder greifen sauber ineinander', 'jedes Rädchen dreht in die richtige Richtung'] },
    { if: 'kx.ton_schlecht', t: ['im Uhrwerk knirscht es hörbar', 'ein Zahnrad hakt und bremst das ganze Werk', 'die Unruh schlägt heute unruhig'] },
    { if: 'kx.ton_ruhig | !kx.ton', t: ['das Uhrwerk tickt leise vor sich hin', 'die Zeiger stehen fast still', 'das Pendel schwingt kaum'] },
  ],
  kx_bild_garten: [
    { if: 'kx.ton_gut', t: ['im Beet blüht, was im Frühjahr gesät wurde', 'die Ernte fällt reich aus', 'die Pflanzen schießen in die Höhe'] },
    { if: 'kx.ton_schlecht', t: ['der Hagel hat das Beet erwischt', 'die Ernte fällt mager aus', 'Schnecken im Salat, wohin man schaut'] },
    { if: 'kx.ton_ruhig | !kx.ton', t: ['im Garten wächst alles im eigenen Tempo', 'das Beet ruht, der Boden sammelt Kraft', 'gegossen ist, nun heißt es warten'] },
  ],
  kx_bild_werkstatt: [
    { if: 'kx.ton_gut', t: ['in der Werkstatt fliegen die Späne', 'die Maschinen laufen auf Hochtouren', 'jedes Werkstück passt auf Anhieb'] },
    { if: 'kx.ton_schlecht', t: ['in der Werkstatt klemmt die Säge', 'ein Werkstück nach dem anderen geht zu Bruch', 'die Werkbank wackelt'] },
    { if: 'kx.ton_ruhig | !kx.ton', t: ['die Werkstatt hat Pause', 'die Maschinen laufen im Leerlauf', 'das Werkzeug liegt ordentlich bereit'] },
  ],
  kx_bild_schach: [
    { if: 'kx.ton_gut', t: ['die Figuren stehen gut, der Angriff rollt', 'ein sauberer Zug folgt dem nächsten', 'das Brett gehört gerade den Mutigen'] },
    { if: 'kx.ton_schlecht', t: ['der König steht im Schach', 'auf dem Brett fallen die Figuren', 'jeder Zug scheint der falsche'] },
    { if: 'kx.ton_ruhig | !kx.ton', t: ['auf dem Brett wird lange gegrübelt', 'beide Seiten tauschen nur Bauern', 'die Partie steuert auf ein Remis zu'] },
  ],

  // ==================================================================== Lokales: Straßenstimmen, Redensarten, Regionalzeitungen
  kx_stimme: [
    '„<kx_stimme_kern>“, sagt {kx.lokal.stimme.wer} aus {kx.lokal.ort}.',
    '{kx.lokal.stimme.wer|cap} aus {kx.lokal.ort} [bringt es auf den Punkt|sagt es so|fasst es zusammen]: „<kx_stimme_kern>.“',
    '[Auf dem Marktplatz von {kx.lokal.ort}|Vor dem Bäcker in {kx.lokal.ort}|An der Haltestelle in {kx.lokal.ort}] meint {kx.lokal.stimme.wer}: „<kx_stimme_kern>.“',
  ],
  kx_stimme_kern: [
    { if: 'kx.laune=="sorge"', t: ['[Man überlegt zweimal, bevor man Geld ausgibt|Ich überlege dreimal, bevor ich etwas Größeres kaufe|Man dreht jeden Euro um][, so ist das gerade|, ehrlich gesagt|]', '[Die Stimmung|Die Laune] ist gedrückt, [das merkt man überall|ehrlich gesagt|da muss man nicht drumherum reden]', 'Ich hoffe, [die da oben wissen, was sie tun|die Politik weiß, was sie tut|das Parlament weiß, was es tut]', '[Sorgen macht man sich schon|Ganz wohl ist mir nicht], [wenn man die Nachrichten hört|bei allem, was man so liest]'] },
    { if: 'kx.laune=="gut"', t: ['[Es läuft|Es geht aufwärts], [das spürt man|man merkt es] [im Laden|an der Kasse|bei den Leuten]', 'Mir geht es [gut|ordentlich|ganz gut], [und den Nachbarn auch|da will ich nicht klagen|danke der Nachfrage]', '[So kann es weitergehen|Ich bin zufrieden], [sag ich mal|ganz ehrlich|wirklich]', '[Die Leute sind besser gelaunt|Man sieht mehr Lächeln] [als im Frühjahr|als noch vor ein paar Wochen|als sonst]'] },
    { if: 'kx.laune=="ruhig" | !kx.laune', t: ['Es [passiert|tut sich] [nicht viel|wenig], [und das ist auch mal gut so|man lebt so vor sich hin]', '[Alles wie immer|Nichts Neues], [ehrlich gesagt|würde ich sagen|wenn Sie mich fragen]', '[Ruhig ist es|Still ist es geworden], [aber wer weiß, wie lange|und keiner beschwert sich]'] },
  ],
  /** genau ein lokales Element (Stimme, Spruch oder Zeitung), wenn kx.lokal.eins */
  kx_lokal: [{ if: 'kx.lokal.stimme', t: '<kx_stimme>' }, { if: 'kx.lokal.spruch', t: '<kx_spruch>' }, { if: 'kx.lokal.zeitung', t: '<kx_zeitung>' }],
  kx_spruch: [
    '[Wie man {kx.lokal.regionDat} sagt|{kx.lokal.regionDat|cap} sagt man dazu|In {kx.lokal.ort} heißt es] [gern|dazu|seit jeher]: {kx.lokal.spruch}',
    '[Ein Spruch|Eine alte Redensart|Ein Satz, den man] aus {kx.lokal.ort} [passt dazu|trifft es|bringt es auf den Punkt]: {kx.lokal.spruch}',
  ],
  kx_zeitung: [
    '{kx.lokal.zeitung.nom|cap} [titelt|schreibt|meldet] dazu: „<kx_schlagzeile>“.',
    '{kx.lokal.zeitung.im|cap} liest man: „<kx_schlagzeile>“.',
    '[Die Regionalpresse ist sich nicht einig|Auch die Regionalblätter mischen mit]: {kx.lokal.zeitung.nom|cap} [titelt|schreibt] „<kx_schlagzeile>“.',
  ],
  kx_schlagzeile: [
    { if: 'kx.lokal.zeitung.t_moewenpost', t: ['[Wiborg|Das Parlament|Die Hauptstadt] [redet|streitet], Nordhafen [rechnet|arbeitet|lacht]', '[Viel Wind|Viel Gischt|Viel Getöse] um [wenig|nichts|kleine Fische]', 'Die Möwen [wissen mehr|kreischen lauter] als [die Minister|der Ausschuss|die Hauptstadt]'] },
    { if: 'kx.lokal.zeitung.t_aehrenblatt', t: ['[Abwarten|Ruhig bleiben|Erst einmal sehen], was [die Ernte|der Herbst|die Woche] bringt', 'Im Mittelland [geht man es gemächlich an|bleibt man gelassen|zählt man nach]', '[Geduld|Bedacht|Augenmaß] ist [gefragt|die Tugend der Stunde|gefordert]'] },
    { if: 'kx.lokal.zeitung.t_funkenflug', t: ['[Wer arbeitet|Die Schicht|Die Werkbank] [zahlt die Zeche|trägt die Last|hält das Land am Laufen]', '[Genug geredet|Schluss mit Ausreden|Jetzt sind Taten dran]: [Die Belegschaften|Die Werke|Die Kesselbacher] [fordern|verlangen|erwarten] [Antworten|Klarheit|mehr]', '[Funken|Ärger|Unmut] in den Werkhallen'] },
    { if: 'kx.lokal.zeitung.t_gipfelbote', t: ['[Unser Bergland|Das Oberwälder Land|Die Heimat] [hält zusammen|bleibt standhaft|lässt sich nicht beirren]', '[Was zählt|Worauf es ankommt], [entscheidet sich nicht in der Hauptstadt|steht nicht im Parlamentsprotokoll|weiß man am Berg]', '[Fest verwurzelt|Standfest|Mit beiden Beinen am Hang] durch [unruhige Zeiten|die Woche|den {kx.kal.jzWort}]'] },
  ],

  // ==================================================================== Persönlicher Bezug (nur eigene Daten, keine Empfehlung)
  kx_ich: ['[?kx.ich.pos:<kx_ich_pos> ][?kx.ich.watch:<kx_ich_watch> ][?kx.ich.vorMir:<kx_ich_vor> ][?kx.ich.clan:<kx_ich_clan>]'],
  /** genau ein persönlicher Fakt (kurze Texte) */
  kx_ich_eins: [{ if: 'kx.ich.pos', t: '<kx_ich_pos>' }, { if: 'kx.ich.watch & !kx.ich.pos', t: '<kx_ich_watch>' }, { if: 'kx.ich.vorMir & !kx.ich.pos & !kx.ich.watch', t: '<kx_ich_vor>' }, { if: 'kx.ich.clan & !kx.ich.pos & !kx.ich.watch & !kx.ich.vorMir', t: '<kx_ich_clan>' }],
  kx_ich_pos: [
    { if: 'kx.ich.pos.auf', t: ['[Dein Depotwert|Aus deinem Depot:] {kx.ich.pos.name} [legt heute zu|steht heute im Plus] ({kx.ich.pos.pct}).', '[Ein Blick in dein Depot|Kurz zu deinen Werten]: {kx.ich.pos.name} liegt heute bei {kx.ich.pos.pct}.', '[?kx.ich.pos.imText:Auch dein ][?!kx.ich.pos.imText:Dein ]Depotwert {kx.ich.pos.name} [legte heute zu|stieg heute] ({kx.ich.pos.pct}).'] },
    { if: 'kx.ich.pos.ab', t: ['[Dein Depotwert|Aus deinem Depot:] {kx.ich.pos.name} [gibt heute nach|steht heute im Minus] ({kx.ich.pos.pct}).', '[Ein Blick in dein Depot|Kurz zu deinen Werten]: {kx.ich.pos.name} liegt heute bei {kx.ich.pos.pct}.', '[?kx.ich.pos.imText:Auch dein ][?!kx.ich.pos.imText:Dein ]Depotwert {kx.ich.pos.name} [gab heute nach|fiel heute] ({kx.ich.pos.pct}).'] },
    { if: 'kx.ich.pos.flach', t: ['Dein Depotwert {kx.ich.pos.name} [bewegt sich heute kaum|tritt heute auf der Stelle] ({kx.ich.pos.pct}).'] },
  ],
  kx_ich_watch: [
    'Auf deiner Watchlist [bewegt sich|rührt sich] {kx.ich.watch.name} heute am stärksten ({kx.ich.watch.pct}).',
    '[Von deiner Watchlist|Unter deinen beobachteten Werten] fällt heute {kx.ich.watch.name} auf: {kx.ich.watch.pct}.',
  ],
  kx_ich_vor: [
    'In der öffentlichen Rangliste liegt {kx.ich.vorMir.name} [direkt vor dir|einen Platz vor dir].',
    '[Ein Platz vor dir|Direkt vor dir] steht in der Rangliste {kx.ich.vorMir.name}.',
  ],
  kx_ich_clan: [
    '[Viele Grüße|Grüße] auch an deinen Clan {kx.ich.clan.name}.',
    'Dein Clan {kx.ich.clan.name} [ist bei dir dabei|liest sicher gern mit|steht hinter dir].',
  ],
};
