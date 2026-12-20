// Gebiet C – „Warum bewegt sich der Markt heute?“ für Spielerinnen und Spieler (marketwhy.js, Karte auf „Mein Tag“ und im Handel).
// Erklärt die Indexbewegung in einfachen Worten: welche Firmen den WIBO-10 bewegen, welcher Anlass dahintersteht und
// was davon Handel ohne Anlass ist. Lehrreich, ohne Empfehlung und ohne Prognose; Konten oder Namen anderer kommen nie vor.
import { dice, FIRMEN } from './beispiele.js';
import { FORBID } from './forbid.js';
import { marktVars, marktBeispiel, zitateMarkt } from '../d-firma/marktanalyse.js';

const J = (x) => JSON.stringify(x);

const RULES = {
  text: [
    '<lage> <grund> <lehre>[?unruhig: <phase>]',
    '<lage> <grund> <lehre> <hinweis>',
    '<frage> <lage> <grund> <lehre>',
  ],
  phase: [
    { if: 'w0', t: ['[Gerade ist der Markt unruhiger als sonst|Die letzten zwei Wochen waren besonders bewegt|Der Markt schwankt seit einigen Tagen stärker]; [dann fallen auch Ausschläge wie bei {w0.name} größer aus|in solchen Phasen sind größere Tagesbewegungen normal, auch bei {w0.name}].'] },
    { if: '!w0', t: ['Gerade ist der Markt unruhiger als sonst, größere Tagesbewegungen im {ix} sind dann normal.'] },
  ],
  frage: [
    { if: 'w0', t: [
      '[Warum|Weshalb|Wieso] bewegt sich der {ix} heute, und welche Rolle spielt {w0.name}?',
      'Was hat {w0.name} mit der Bewegung im {ix} zu tun?',
      '[Woher kommt die Bewegung im {ix}|Was treibt den {ix} an diesem Tag], und warum steht {w0.name} [im Mittelpunkt|ganz vorn]?',
      '[Wie kommt die Bewegung im {ix} zustande|Was bewegt den {ix} heute|Wer bewegt den {ix} heute], und welche Rolle spielt {w0.name}?',
      '[Kurz gefragt|Die Frage des Tages|Die Frage von heute]: Was [treibt|bewegt] den {ix}, und wie viel davon kommt von {w0.name}?',
      '[Steckt|Liegt] hinter der Bewegung im {ix} [vor allem|zuerst] {w0.name}?',
    ] },
    { if: '!w0', t: ['Warum bewegt sich der {ix} heute so wenig?', '[Was ist heute los im {ix}|Was passiert heute im {ix}]?'] },
  ],
  bewegung: [
    { if: 'hoch', t: ['[steigt|klettert] um {idxAbs}', 'gewinnt {idxAbs}', 'liegt {idxAbs} im Plus', 'steht {idxAbs} höher als zum letzten Schluss', 'zieht um {idxAbs} an'] },
    { if: 'runter', t: ['[fällt|sinkt] um {idxAbs}', 'verliert {idxAbs}', 'liegt {idxAbs} im Minus', 'steht {idxAbs} tiefer als zum letzten Schluss', 'gibt um {idxAbs} nach'] },
    { if: 'flach', t: ['tritt auf der Stelle', 'bewegt sich kaum', 'kommt kaum vom Fleck'] },
  ],
  lage: [
    { if: 'w0', t: [
      '[Der {ix}|Wiboriens Leitindex {ix}|Der Börsenindex {ix}] <bewegung>[ und steht bei {idx} Punkten|], [am stärksten bewegt ihn|den größten Anteil daran hat|vorne dabei ist] {w0.name} ({w0.ch}).',
      '[Heute|An diesem Handelstag|Im Moment] zeigt der {ix} {idxCh}, und {w0.name} ({w0.ch}) [trägt am meisten dazu bei|bewegt ihn am stärksten|gibt den Ton an].',
      '{w0.name} [ist heute der wichtigste Einzelwert im {ix}|prägt heute den {ix}|bewegt den {ix} heute am stärksten], denn {w0.ch} bei dieser Firma [ergeben|bedeuten] {w0.pp} im Index.',
      '[Mit {idxCh}|Bei {idxCh}] [steht|liegt] der {ix}[ {phaseTxt}|] bei {idx} Punkten[?zwei:, getragen vor allem von {w0.name} und {w1.name}][?!zwei:, getragen vor allem von {w0.name}].',
      '[Ein Blick auf den {ix}|Der Leitindex {ix} im Überblick] zeigt {idxCh}[ {phaseTxt}|], und {w0.name} [liefert mit {w0.ppd} den größten Beitrag|steuert {w0.pp} bei|ist mit {w0.ch} der stärkste Einfluss].',
      '[Bei|Für] {w0.name} [geht es heute um|stehen heute] {w0.ch}[ – das bewegt den {ix} am stärksten| – kein Wert bewegt den {ix} heute mehr]; [insgesamt zeigt der Index|insgesamt steht der {ix} bei|der {ix} kommt auf] {idxCh}.',
      '{idxCh} [im {ix}|beim {ix}|für den {ix}][ {phaseTxt}|] – [am meisten dazu beigetragen hat|den größten Anteil daran hat|am stärksten wirkt dabei] {w0.name} ({w0.ch}).',
      '[Am stärksten|Am deutlichsten|Am meisten] bewegt [heute|gerade|im Moment] {w0.name} ({w0.ch}) den {ix}, der [insgesamt|unterm Strich] {idxCh} zeigt.',
      '[Den Ton im {ix} gibt heute {w0.name} an|Im {ix} gibt heute {w0.name} den Ton an|Tonangebend im {ix} ist heute {w0.name}]: {w0.ch} bei [der Firma|diesem Wert] [ergeben|bedeuten] {w0.pp} im Index, der {ix} [steht bei|zeigt] {idxCh}.',
      '[Wer wissen will, warum der {ix} {idxCh} zeigt|Wer verstehen will, warum der {ix} {idxCh} zeigt|Wer die {idxCh} im {ix} verstehen will], [schaut zuerst auf|beginnt am besten bei] {w0.name} ({w0.ch})[ – dort liegt der größte Beitrag|, dem stärksten Einzelwert|].',
    ] },
    { if: '!w0', t: [
      '[Der {ix}|Wiboriens Leitindex {ix}|Der Börsenindex {ix}] <bewegung> und steht bei {idx} Punkten.',
      '[Mit|Bei] {idxCh} [steht|liegt] der {ix}[ {phaseTxt}|] bei {idx} Punkten.',
      '[Heute|An diesem Handelstag|Im Moment] [zeigt|meldet] der {ix} {idxCh} und steht bei {idx} Punkten.',
      '{idx} Punkte und {idxCh} – so steht der {ix}[ {phaseTxt}|].',
      '[Ein Blick auf den {ix}|Der Leitindex {ix} im Überblick] zeigt {idxCh} bei {idx} Punkten.',
    ] },
  ],
  grund: [
    { if: 'A_rot & r0', t: [
      '[Auffällig ist|Ins Auge fällt|Bemerkenswert ist] {r0.name} mit {r0.ch}, [ohne dass eine Meldung oder neue Zahlen vorliegen|obwohl kein Ereignis erfasst ist|ganz ohne erkennbaren Anlass][?zweiRot:, ähnlich {r1.name} ({r1.ch})].',
      '{r0.name} [bewegt sich um|kommt auf] {r0.ch}, [aber in den Kursursachen steht kein Anlass|doch die Kursursachen nennen kein Ereignis|und dafür gibt es keine erfasste Ursache][?zweiRot:; bei {r1.name} ({r1.ch}) ist es ähnlich].',
    ] },
    { if: '!A_rot & grundWirkt', t: [
      '[Den größten Anlass {g|num:liefert:liefern}|Hauptgrund {g|num:ist:sind}|Am meisten {g|num:bewirkt:bewirken}|Als wichtigster Anlass {g|num:zählt:zählen}] {g.nom} ({grundPp} im Index)[?zwei:, danach folgt {w1.name} mit {w1.ch}].',
      '[Dahinter {g|num:steckt:stecken} vor allem|Ausgelöst {g|num:hat:haben} das vor allem|Als wichtigster Auslöser {g|num:gilt:gelten}] {g.nom}[ mit {grundPpd}|]; [insgesamt|zusammen] erklären Ereignisse {erklaert} der Bewegung[?zwei: im {ix}].',
      '[Laut den Kursursachen|In den Kursursachen der Firmen|Nach den Kursursachen] {g|num:steht:stehen} {g.nom} [vorn|an erster Stelle|ganz oben], [erklärt sind damit|insgesamt erklärt sind] {erklaert} der Bewegung.',
      '{g.nom|cap} {g|num:erklärt:erklären} {grundPp} der Indexbewegung[?zwei:, unter den Firmen folgt {w1.name} ({w1.ch})][?!zwei:, der Rest kommt aus dem Handel].',
    ] },
    { if: '!A_rot & !grundWirkt', t: [
      '[Meldungen oder neue Zahlen gibt es kaum|Ein klarer Anlass fehlt|Die Kursursachen nennen kaum Ereignisse], [die Bewegung kommt vor allem aus dem Handel|fast alles sind Orders ohne Nachricht|den Großteil machen Aufträge ohne Anlass][?zwei: bei {w0.name} und {w1.name}][?!zwei: im {ix}].',
      '[Nur {erklaert} der Bewegung erklären Ereignisse|Erklärt sind nur {erklaert} der Bewegung|Gerade {erklaert} gehen auf Ereignisse zurück], [der Rest von {handelPpd} kommt aus dem Handel|den Rest von {handelPpd} tragen Orders ohne Anlass][?zwei:; auch {w1.name} ({w1.ch}) spielt mit].',
    ] },
  ],
  // ------------------------------------------------------------------ Lernsatz je Muster (kein Rat, keine Prognose)
  lehre: [
    { if: 'H_ohneEreignis', t: [
      'Kurse können sich auch ohne Nachricht bewegen, [etwa wenn viele Orders gleichzeitig kommen|zum Beispiel durch große Orders|wenn sich Angebot und Nachfrage plötzlich verschieben]; die Börsenaufsicht schaut bei {r0.name} [genauer hin|noch einmal hin].',
      '[Ein solcher Sprung ohne Anlass ist ungewöhnlich|Ohne Anlass ist so ein Ausschlag selten|Nicht jede Bewegung hat einen Grund in den Nachrichten], [wie es bei {r0.name} dazu kam, wird gerade geprüft|bei {r0.name} lohnt deshalb ein Blick auf den Kursverlauf|den Fall {r0.name} prüft die Börsenaufsicht].',
    ] },
    { if: 'H_ueberreaktion', t: [
      '[Anleger reagieren manchmal stärker als der Anlass selbst|Der Handel legt oft noch etwas drauf|Auf eine Nachricht folgt nicht selten eine Übertreibung]; hier [kommen|legen Käufer und Verkäufer] noch {handelPp} [aus dem Handel dazu|obendrauf][?w0:, gut sichtbar bei {w0.name}].',
      '[Hier sieht man eine typische Überreaktion|Das sieht nach einer Überreaktion aus|So etwas nennt man eine Überreaktion]: Der Anlass bringt {grundPp}, der Handel legt {handelPp} [dazu|obendrauf][?w0:, [etwa|besonders] bei {w0.name}][?!w0: im {ix}].',
    ] },
    { if: 'H_szenario', t: [
      'Im Hintergrund läuft [gerade|heute] das Szenario[?szen: „{szenario}“], [das den Markt bewusst in eine Richtung schiebt|eine Wendung im Drehbuch des Spiels|eine Geschichte, die den Markt über Tage prägt][?w0:, und {w0.name} spürt das am deutlichsten].',
      '[Szenarien sind Wendungen der Spielwelt|Ein Szenario verändert die Spielwelt über mehrere Tage|Szenarien bringen Bewegung in die Spielwelt][?szen:, gerade läuft „{szenario}“][?!szen: und laufen auch heute][?w0:; wie stark {w0.name} betroffen ist, zeigen die Kursursachen][?!w0:; wer betroffen ist, zeigen die Kursursachen].',
    ] },
    { if: 'H_zentralbank', t: [
      'Zinsen verändern, was künftige Gewinne heute wert sind[?w0:, deshalb reagiert {w0.name} so deutlich][?!w0:, deshalb reagiert der ganze {ix}].',
      '[Ein Zinsentscheid wirkt auf fast alle Firmen zugleich|Der Leitzins der Zentralbank betrifft den ganzen Markt|Wenn die Zentralbank die Zinsen ändert, spürt das der ganze Markt][?w0:, {w0.name} besonders stark].',
    ] },
    { if: 'H_nachrichten | H_politik | H_konjunktur | H_rohstoffe | H_sonstige', t: [
      '[Meldungen ändern die Erwartung an eine Firma|Nachrichten verschieben den inneren Wert einer Firma|Ein Ereignis kann den inneren Wert einer Firma verändern], und der Kurs folgt [dieser Einschätzung|dem neuen Wert][?w0:, so wie heute bei {w0.name}][?!w0: im {ix}].',
      '[Wie stark ein Ereignis wirkt|Welche Firma wie stark betroffen ist|Was genau dahintersteckt], steht in den Kursursachen der einzelnen Firmen[?w0:, zum Beispiel bei {w0.name}].',
    ] },
    { if: 'H_unternehmen', t: [
      '[Quartalszahlen zeigen, wie gut eine Firma wirklich läuft|Firmenmeldungen verändern den inneren Wert einer Aktie|Neue Unternehmenszahlen ändern den Blick auf eine Firma][?w0:, deshalb bewegt sich {w0.name} heute so][?!w0:, deshalb bewegt sich der {ix} heute so].',
      '[In der Berichtszeit bewegen sich einzelne Firmen oft stärker als der Markt|Zahlen der Firmen sind ein häufiger Grund für Kursbewegungen|Unternehmensdaten sind einer der wichtigsten Kurstreiber][?w0:, heute vor allem {w0.name}].',
    ] },
    { if: 'H_orderfluss', t: [
      'Wenn viele gleichzeitig ordern, bewegt sich ein Kurs auch ohne Nachricht[?w0:, das sieht man heute bei {w0.name}][?!w0:, das sieht man heute im {ix}]; [das nennt man Orderfluss|Fachleute sprechen dann von Orderfluss|so wirkt Orderfluss].',
      '[Nicht jede Bewegung braucht eine Nachricht|Auch ohne Meldung können Kurse wandern|Kurse bewegen sich manchmal einfach durch Angebot und Nachfrage][?w0:, bei {w0.name} gut zu sehen]; oft gleicht sich so etwas [später wieder aus|mit der Zeit aus|wieder aus, aber nicht immer].',
    ] },
    { if: 'H_einzelwert', t: [
      'Der {ix} ist nach Größe gewichtet, große Firmen wie {w0.name} bewegen ihn [deshalb stärker als kleine|mehr als andere|besonders deutlich].',
      '[Mehr als die Hälfte der Indexbewegung kommt von|Den Großteil der Bewegung liefert|Fast allein bewegt den Index] {w0.name}[, der übrige Markt ist ruhiger|; das ist kein breiter Trend|, die anderen Werte bewegen sich wenig].',
    ] },
    { if: 'H_gegenlaeufig', t: [
      '[Spannend|Interessant|Bemerkenswert] ist, dass {g.nom} eigentlich in die andere Richtung {g|num:zieht:ziehen}, der Handel sich aber durchsetzt[?w0:, etwa bei {w0.name}][?!w0: im {ix}].',
      'Anlass und Kurs laufen heute auseinander[?w0:, auch bei {w0.name}][?!w0: im {ix}]; [das kommt vor, wenn viele Anleger anders denken|das passiert, wenn der Handel stärker ist als die Nachricht|manchmal überwiegen eben Käufe und Verkäufe ohne neue Nachricht].',
    ] },
    { if: 'H_marktschwung', t: [
      '[Heute bewegen sich fast alle Aktien gemeinsam|Der ganze Markt zieht heute in eine Richtung|Heute schwingt der ganze Markt mit] ({marktPp} im {ix}), auch ohne eine bestimmte Nachricht[?w0:; {w0.name} macht das mit].',
      'Aktien hängen zum Teil von der Stimmung am ganzen Markt ab, konjunkturempfindliche Firmen stärker als etwa Versorger[?w0:, das sieht man heute an {w0.name}][?!w0:, das sieht man heute am {ix}].',
    ] },
    { if: 'H_branche', t: [
      'Heute bewegt sich die Branche {brancheName} fast geschlossen ({branchePp} im {ix})[?w0:, {w0.name} ist ein gutes Beispiel]; Firmen einer Branche hängen oft von denselben Einflüssen ab.',
      '[Firmen einer Branche laufen oft gemeinsam|Branchen bewegen sich häufig als Block|Innerhalb einer Branche gibt es viel Gleichlauf], heute deutlich bei {brancheName}[?w0:, etwa bei {w0.name}].',
    ] },
    { if: 'H_seitwaerts', t: [
      '[Ruhige Tage gehören zur Börse dazu|Nicht jeder Tag bringt große Ausschläge|Seitwärtstage sind ganz normal][?w0:, selbst {w0.name} bewegt den {ix} nur wenig][?!w0: im {ix}].',
      '[Kleine Bewegungen entstehen oft einfach durch Angebot und Nachfrage|An ruhigen Tagen wirkt vor allem der normale Handel|Ohne große Meldung pendelt der Markt meist nur leicht][?w0:, auch bei {w0.name}].',
    ] },
  ],
  hinweis: [
    { if: 'w0', t: [
      '[Mehr zu {w0.name}|Die Einzelheiten zu {w0.name}|Den genauen Anlass bei {w0.name}] [findest du|liest du nach] in den Kursursachen[ der Firma|], [genau wie bei jeder anderen Aktie im {ix}|die es für jede Aktie einzeln gibt].',
      '[Tippe auf {w0.name}|Ein Tipp auf {w0.name} genügt|Öffne {w0.name} im Handel], dann [siehst du|zeigt die Firmenansicht] [jede einzelne Ursache dieser Aktie|alle erfassten Ursachen von {w0.name}|die Ursachen dieser Aktie im Detail].',
      '[Was Orderfluss und innerer Wert bedeuten|Wie ein Leitindex gewichtet ist|Was hinter Begriffen wie Orderfluss steckt], [erklärt das Glossar|steht im Glossar][, am Beispiel von {w0.name} lässt es sich gut nachvollziehen|; {w0.name} ist heute ein gutes Beispiel dafür].',
    ] },
  ],
};

export const MARKTWARUM = {
  // ==================================================================== Warum bewegt sich der Markt heute?
  /**
   * Daten (marketwhy.textData, Spieler): wie marktAnalyse, aber ohne Konzentration und Konten:
   * {tag, phase, ampel, gross, idx, idxCh, idxAbs, erklaert, erklaertWert, szenario, grundGruppe, grundMeldung, grundPp,
   * handelPp, werte: [{name, ch, pp}], rot: [{name, ch}], wert, hyp}
   */
  marktWarum: {
    label: 'Warum bewegt sich der Markt heute? (Erklärung für Spieler)', len: [80, 800],
    // Meldungstitel und Ursachen stehen wörtlich im Text („… hebt Kursziel …“, „Großaktionär kauft zu“): Wortlaut der Quelle,
    // keine Empfehlung des Bestands – sonst scheiterte jeder Versuch und der Text fiel auf die feste Vorlage zurück
    check: { facts: (d, v) => J({ ...d, ...(v ?? {}) }), forbid: FORBID, zitat: zitateMarkt },
    vars: (d) => marktVars(d),
    rules: RULES,
    beispiel(i) { const d = dice(i, 'mw'); return marktBeispiel(d, { admin: false, namen: () => d.one(FIRMEN).name }); },
  },
};
