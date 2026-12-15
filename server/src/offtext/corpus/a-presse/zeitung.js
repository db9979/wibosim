// Gebiet A – Zeitung: Meldungstexte zu Unternehmensmeldungen (press.js onNews) und die regelbasierten Teile der
// Börsenzeitung „Die Schlussglocke“ (Abend-, Wochenend-, Sonntags-, Feiertags- und Morgenausgabe).
// Zahlen kommen fertig gerundet aus press.js; hier werden sie nur im Zeitungsformat geschrieben (sp, pk, e2).
import { firmaVars, sp, ap, pk, e2 } from './bausteine.js';
import { wuerfel, firmaBsp } from './beispiele.js';
import { COMPANIES, SECTORS } from '../../../world.js';
import { mitKontext } from '../../kontext.js';   // Kontext kx: Figur, Stimmung, Serien, Rückbezüge (gemeinsam/kontext-regeln.js)
import { reiheBeispiel } from '../gemeinsam/index.js';
import { reihenFakten, rang } from '../../de.js';

/** Gibt die Zeitreihe des WIBO-10 etwas Erzählbares her (Hoch/Tief, Serie, bester Tag seit …)? */
const wiboFakt = (d) => {
  if (!d.reihen?.wibo) return false;
  const f = reihenFakten(d.reihen.wibo);
  return !!(f.allzeitHoch || f.hochTage >= 5 || f.tiefTage >= 5 || Math.abs(f.serie) >= 3 || f.bestSeit >= 10 || f.schlechtSeit >= 10 || (f.abstandRekord <= -4 && f.hochTage < 5 && f.n >= 20));
};

/** Zeitreihe des WIBO-10 aus dem Spielstand (indices.js, Schlusskurse der Vortage) plus heutiger Stand – für v.fakten.wibo */
const wiboReihe = (g, d) => {
  const h = g.indices?.st?.hist?.WIBO10 ?? [];
  const cur = Number(d.wibo?.value);
  if (!Number.isFinite(cur) || h.length < 3) return null;
  return { wibo: [...h.filter(([day]) => day < g.day).slice(-60).map((x) => x[1]), cur] };
};

const facts = (d, v) => `${JSON.stringify(d)} ${JSON.stringify(v.fx ?? {})} WIBO-10`;
const SEK = Object.keys(SECTORS);
const sekName = (k) => SECTORS[k]?.name ?? k;
/** Stimmung des Tages aus der Indexveränderung */
const laune = (c) => (c >= 1.5 ? 'stark' : c >= 0.3 ? 'fest' : c <= -1.5 ? 'schwach' : c <= -0.3 ? 'leicht' : 'ruhig');
const mover = (d) => ({ name: d.one(COMPANIES).name, change: d.num(0.3, 9) });

// Daten der Firmenmeldung je Art (Kennung der Meldung in press.js CORP_ID)
const ARTEN = ['zahlen', 'warnung', 'rating', 'ausfall', 'rueckzug', 'fusion', 'abspaltung', 'split', 'pflicht', 'notiz', 'firma'];

/** gemeinsame Variablen der Marktberichte (Index, Breite) */
const marktVars = (d) => {
  const c = Number(d.wibo?.change) || 0;
  const up = d.breite?.up ?? 0, down = d.breite?.down ?? 0;
  const mehrUp = up > down * 1.5, mehrDown = down > up * 1.5;
  return { l: laune(c), auf: c > 0, breiteDa: !!d.breite, wiboFakt: wiboFakt(d), mehrUp, mehrDown, anteilUp: up + down ? up / (up + down) : 0,
    // „auf breiter Front“ nur, wenn die Marktbreite mitspielt (oder unbekannt ist); Branchenlob nur ab ±1 %
    breitUp: !d.breite || mehrUp, breitDown: !d.breite || mehrDown,
    bestStark: (Number(d.best?.change) || 0) >= 1, worstStark: (Number(d.worst?.change) || 0) <= -1,
    breiteWort: up + down >= 8 && up / (up + down) >= 0.08 && up / (up + down) <= 0.95,   // „fast alles der Werte“ vermeiden
    fx: { w: pk(d.wibo?.value), c: sp(c), a: ap(c), bc: d.best ? sp(d.best.change) : '', wc: d.worst ? sp(d.worst.change) : '' } };
};
const aenderung = (d) => d.one([d.num(-3.5, -1.5), d.num(-1.4, -0.3), d.num(-0.29, 0.29), d.num(0.3, 1.4), d.num(1.5, 3.5)]);
// Index und Marktbreite als Satzbausteine; werden in mehrere Zwecke eingemischt
const MARKT = {
  // höchstens ein Gedankenstrich je Satz: <idx> kann selbst einen enthalten, daher hier Semikolon, Komma oder neuer Satz
  idx_breite: ['<idx>; <breite>.', '<idx>. <breite>.', '<idx>, <breite_und>.', { if: 'breiteWort', t: '<idx>; <breite_anteil>.' }],
  idx: [
    'Der [Leitindex WIBO-10|WIBO-10|Leitindex] [schloss|beendete den Handel|ging aus dem Handel|verabschiedete sich] [bei|mit] {fx.w} Punkten ({fx.c})',
    '[Zum Handelsschluss|Am Abend|Nach dem Schlussgong|Zum Feierabend|Bei Handelsende] [stand|notierte|lag] der WIBO-10 bei {fx.w} Punkten, <wort>',
    '[Unterm Strich|Am Ende|Zum Schluss] {fx.c} – [so lautet die Tagesbilanz|das ist die Bilanz des Tages|so viel bewegte sich|das war das Ergebnis] [für den Leitindex|beim WIBO-10], der bei {fx.w} Punkten [schloss|aus dem Handel ging|endete]',
    { if: 'l=="stark"', t: ['[Mit Schwung|Kräftig|Mit Macht] [ging es nach oben|kletterte der WIBO-10|zog der Leitindex an|stieg der WIBO-10]: {fx.c} auf {fx.w} Punkte', { if: 'breitUp', t: 'Auf breiter Front [ging es nach oben|kletterte der WIBO-10|zog der Leitindex an]: {fx.c} auf {fx.w} Punkte' }, '[Der WIBO-10 erlebte einen starken Tag und schloss|Ein kräftiger Tag für den WIBO-10: Er schloss|Ein Tag nach dem Geschmack der Käufer: Der WIBO-10 endete] bei {fx.w} Punkten ({fx.c})'] },
    { if: 'l=="fest"', t: ['[Freundlich|Leicht aufwärts|Mit leichtem Rückenwind] [ging es für den WIBO-10|lief der Tag für den Leitindex]: {fx.c} auf {fx.w} Punkte', 'Der WIBO-10 [legte zu|gewann etwas|arbeitete sich nach oben] und [schloss|endete] bei {fx.w} Punkten ({fx.c})'] },
    { if: 'l=="schwach"', t: ['[Kräftig|Deutlich|Mit Wucht] [ging es abwärts|rutschte der WIBO-10 ab|gab der Leitindex nach|fiel der WIBO-10]: {fx.c} auf {fx.w} Punkte', { if: 'breitDown', t: 'Auf breiter Front [ging es abwärts|gab der Leitindex nach|fiel der WIBO-10]: {fx.c} auf {fx.w} Punkte' }, '[Ein schwerer Tag für den WIBO-10: Er schloss|Der WIBO-10 erlebte einen Rückschlag und endete|Ein Tag zum Vergessen für den Leitindex: Er schloss] bei {fx.w} Punkten ({fx.c})'] },
    { if: 'l=="leicht"', t: ['[Etwas leichter|Leicht abwärts|Mit leichtem Gegenwind] [ging es für den WIBO-10|lief der Tag für den Leitindex]: {fx.c} auf {fx.w} Punkte', 'Der WIBO-10 [gab etwas nach|verlor leicht|bröckelte ab] und [schloss|endete] bei {fx.w} Punkten ({fx.c})'] },
    { if: 'l=="ruhig"', t: ['[Kaum Bewegung|Wenig Ausschlag|Stillstand|Ruhe] beim WIBO-10, der [bei {fx.w} Punkten|mit {fx.w} Punkten] [schloss|endete|aus dem Handel ging] ({fx.c})', 'Der WIBO-10 [trat auf der Stelle|kam kaum vom Fleck|pendelte um den Vortagesschluss|bewegte sich kaum] und [schloss|endete] bei {fx.w} Punkten ({fx.c})'] },
  ],
  idx_kurz: [
    'der WIBO-10 [schloss|endete] [derweil|unterdessen|zugleich] bei {fx.w} Punkten ({fx.c})',
    'der WIBO-10 ging [derweil|unterdessen] mit {fx.w} Punkten aus dem Handel ({fx.c})',
    '[der Gesamtmarkt|der Leitindex] [landete|stand] [am Ende|zum Schluss|bei Handelsschluss] bei {fx.w} Punkten ({fx.c})',
    '[der Gesamtmarkt|der Leitindex] kam [am Ende|zum Schluss|bei Handelsschluss] auf {fx.w} Punkte ({fx.c})',
  ],
  wort: [{ if: 'auf', t: ['ein Plus von {fx.a}', 'ein Gewinn von {fx.a}', 'ein Zuwachs von {fx.a}'] }, { if: '!auf', t: ['eine Veränderung von {fx.c}', 'ein Saldo von {fx.c}', 'unter dem Strich {fx.c}'] }],
  breite: [
    'im Plus [schlossen|standen|landeten] {breite.up} [Werte|Titel|Aktien], im Minus {breite.down}',
    { if: 'mehrUp', t: ['[die Käufer waren klar in der Überzahl|das Bild war freundlich|die Stimmung war gut] [mit {breite.up} Werten im Plus gegen {breite.down} im Minus|mit {breite.up} Gewinnern gegen {breite.down} Verlierer|mit {breite.up} steigenden gegen {breite.down} fallende Titel]', 'die Gewinner dominierten: {breite.up} Werte im Plus, {breite.down} im Minus', 'auf {breite.down} [Verlierer|fallende Werte|Titel im Minus] kamen {breite.up} [Gewinner|steigende Werte|Titel im Plus]'] },
    { if: 'mehrDown', t: ['[die Verkäufer waren klar in der Überzahl|das Bild war trüb|die Stimmung war gedrückt] [mit {breite.down} Werten im Minus gegen {breite.up} im Plus|mit {breite.down} Verlierern gegen {breite.up} Gewinner|mit {breite.down} fallenden gegen {breite.up} steigende Titel]', 'die Verlierer dominierten: {breite.down} Werte im Minus, {breite.up} im Plus', 'auf {breite.up} [Gewinner|steigende Werte|Titel im Plus] kamen {breite.down} [Verlierer|fallende Werte|Titel im Minus]'] },
    { if: '!mehrUp & !mehrDown', t: ['[Gewinner und Verlierer hielten sich ungefähr die Waage|das Feld war geteilt|das Bild war gemischt] mit {breite.up} [Werten im Plus und {breite.down} im Minus|Gewinnern und {breite.down} Verlierern]', 'kein Lager setzte sich durch: {breite.up} Werte im Plus, {breite.down} im Minus'] },
  ],
  // Zahlen erzählen: Anteil der Gewinner in Worten (de.js anteilWort), im Wechsel mit den genauen Zahlen
  breite_anteil: [
    // Verb nach dem Anteil: „ein Drittel … legte zu“, aber „zwei Drittel … legten zu“ (de.js Filter anteilnum)
    '[{anteilUp|anteil} der Werte|{anteilUp|anteil} aller Titel] [{anteilUp|anteilnum:schloss:schlossen} im Plus|{anteilUp|anteilnum:legte:legten} zu|{anteilUp|anteilnum:ging:gingen} mit Gewinn aus dem Handel] ({breite.up} Gewinner, {breite.down} Verlierer)',
    '[unter den Aktien|auf dem Kurszettel] [{anteilUp|anteilnum:stand:standen}|{anteilUp|anteilnum:lag:lagen}] {anteilUp|anteil} im Plus – [{breite.up} Gewinner gegen {breite.down} Verlierer|{breite.up} steigende gegen {breite.down} fallende Werte]',
  ],
  // Einordnung aus der Zeitreihe (v.fakten.wibo): Hoch/Tief seit …, Serie, bester Tag seit …, Abstand zum Höchststand
  fakt_vor: [{ w: 3, t: '' }, 'Zur Einordnung:', 'Ein Blick auf die Reihe zeigt:', 'Im Rückblick:', 'Bemerkenswert:', 'Für die Statistik:', 'Nebenbei:', 'Auffällig:', 'Wer zurückblättert, sieht:'],
  wibo_fakt: [{ if: 'wiboFakt', t: '<fakt_vor> <wibo_fakt1>' }],
  wibo_fakt1: [
    { if: 'fakten.wibo.allzeitHoch', t: ['[Damit steht der WIBO-10 so hoch wie nie in den vorliegenden Daten|Es ist der höchste Stand der ganzen Reihe|Ein neuer Höchststand für den Leitindex].'] },
    { if: 'fakten.wibo.hochTage>=5 & !fakten.wibo.allzeitHoch', t: ['[Höher stand der Leitindex zuletzt vor {fakten.wibo.hochTage|tage}|Es ist der höchste Stand seit {fakten.wibo.hochTage|tage}|So hoch war der WIBO-10 seit {fakten.wibo.hochTage|tage} nicht mehr].'] },
    { if: 'fakten.wibo.tiefTage>=5', t: ['[Tiefer stand der Leitindex zuletzt vor {fakten.wibo.tiefTage|tage}|Es ist der tiefste Stand seit {fakten.wibo.tiefTage|tage}|So niedrig war der WIBO-10 seit {fakten.wibo.tiefTage|tage} nicht mehr].'] },
    { if: 'fakten.wibo.serie>=3', t: ['[Damit legt der Index zum {fakten.wibo.serie|ordnung} Mal in Folge zu|Es ist der {fakten.wibo.serie|ordnom} Gewinntag in Folge|Die Serie hält: der {fakten.wibo.serie|ordnom} Anstieg hintereinander].'] },
    { if: 'fakten.wibo.serie<=-3', t: ['[Damit gibt der Index zum {fakten.wibo.serie|abs|ordnung} Mal in Folge nach|Es ist der {fakten.wibo.serie|abs|ordnom} Verlusttag in Folge|Die Durststrecke dauert an: der {fakten.wibo.serie|abs|ordnom} Rückgang hintereinander].'] },
    { if: 'fakten.wibo.bestSeit>=10', t: ['[Einen stärkeren Tag gab es zuletzt vor {fakten.wibo.bestSeit|tage}|Der beste Handelstag seit {fakten.wibo.bestSeit|tage}].'] },
    { if: 'fakten.wibo.schlechtSeit>=10', t: ['[Einen schwächeren Tag gab es zuletzt vor {fakten.wibo.schlechtSeit|tage}|Der schwächste Handelstag seit {fakten.wibo.schlechtSeit|tage}].'] },
    { if: 'fakten.wibo.abstandRekord<=-4 & fakten.wibo.hochTage<5 & fakten.wibo.n>=20', t: ['[Bis zum Höchststand der letzten Wochen fehlen {fakten.wibo.abstandRekord|abs|rund:%}|Vom Hoch der letzten Wochen ist der Index {fakten.wibo.abstandRekord|abs|rund:%} entfernt].'] },
  ],
  breite_und: [
    '[wobei|während] {breite.up} [Werte|Titel|Aktien] [stiegen|zulegten|im Plus schlossen] und {breite.down} [fielen|nachgaben|im Minus schlossen]',
    '[und dabei|und unterm Strich|und insgesamt] [standen|zählte man] [{breite.up} Gewinner gegen {breite.down} Verlierer|{breite.up} steigende gegen {breite.down} fallende Werte|{breite.up} Gewinner neben {breite.down} Verlierern]',
  ],
};

export const ZEITUNG = {
  // ==================================================================== Meldungstext zu einer Unternehmensmeldung
  /** Daten: {meldung, quelle, firma, kuerzel, sektor, branche, kurs (€), heute (% zum Vortag), tendenz (−1…1), art (ARTEN), beteiligt[]} */
  pressNews: {
    label: 'Meldungstext zur Unternehmensmeldung', len: [90, 430],
    check: { facts },
    vars(d) {
      const f = firmaVars(d.firma);
      const t = Number(d.tendenz) || 0, h = Number(d.heute) || 0;
      return { ...f, gut: t > 0.15, schlecht: t < -0.15, neutral: Math.abs(t) <= 0.15, plus: h > 0.05, minus: h < -0.05, flat: Math.abs(h) <= 0.05,
        deutlich: Math.abs(h) >= 1,   // „abgestraft“, „rutscht“, „greifen zu“ erst ab ±1 %
        stark: Math.abs(h) >= 3, art: ARTEN.includes(d.art) ? d.art : 'firma', sek: SECTORS[d.sektor] ? d.sektor : '', mit: (d.beteiligt ?? [])[0] ?? null,
        fx: { kurs: e2(d.kurs), heute: sp(h), ha: ap(h) } };
    },
    rules: {
      text: [
        '<was> <kurs> [?45:<dazu>]',
        '<was> <kurs>',
        '<kurs_vorn> <was>',
        '<was> [?55:<dazu>] <kurs>',
        // laufender Faden bzw. Rückbezug auf eine frühere Meldung zur Firma (kx)
        { if: 'kx.faden | kx.bezug', w: 2, t: ['<was> <kurs> [?kx.faden:<kx_faden>][?!kx.faden:<kx_bezug>]', '<was> [?kx.faden:<kx_faden>][?!kx.faden:<kx_bezug>] <kurs>'] },
      ],
      // ---- was ist passiert (nach Art und Tendenz)
      was: [
        { if: 'art=="zahlen" & gut', t: [
          '{k} [legt|präsentiert|liefert] [Zahlen vor, die sich sehen lassen können|ein Zahlenwerk über den Erwartungen|ein Quartal, das besser ausfällt als gedacht][ – <bz_{sek}>|].',
          '[Das Quartal|Das Zahlenwerk|Die Bilanz des Quartals] von {k} [fällt besser aus als erwartet|übertrifft die Vorhersagen|überrascht positiv]; [das Kerngeschäft trägt|die Kosten sind im Griff|die Nachfrage hält].',
          '[Gute Nachrichten|Erfreuliches|Rückenwind] aus der Branche {branche}: {k} [verdient mehr als erwartet|schlägt die Schätzungen|übertrifft den Konsens].',
        ] },
        { if: 'art=="zahlen" & schlecht', t: [
          '{k} [bleibt mit den Quartalszahlen hinter den Erwartungen zurück|enttäuscht mit dem Zahlenwerk|verfehlt die Schätzungen][ – <bz_{sek}>|].',
          '[Das Quartal|Das Zahlenwerk|Die Quartalsbilanz] von {k} [fällt schwächer aus als erhofft|bleibt unter den Vorhersagen|enttäuscht]; [die Kosten drücken|die Nachfrage lässt nach|das Kerngeschäft schwächelt].',
          '[Ernüchterung|Dämpfer|Schwache Zahlen] in der Branche {branche}: {k} [verdient weniger als erwartet|verfehlt den Konsens|bleibt unter den Schätzungen].',
        ] },
        { if: 'art=="zahlen" & neutral', t: [
          '{k} [legt Quartalszahlen ohne große Überraschung vor|liefert ein Quartal im Rahmen der Erwartungen|bleibt mit den Zahlen im erwarteten Korridor].',
          '[Kein Ausreißer|Keine Überraschung|Solide, aber unspektakulär]: {k} [trifft mit dem Quartal ungefähr die Schätzungen|legt Zahlen im Rahmen vor][ – <bz_{sek}>|].',
        ] },
        { if: 'art=="warnung"', t: [
          '{k} [nimmt die Erwartungen zurück|senkt den Ausblick|kassiert die Prognose] – [ein Eingeständnis, dass das laufende Quartal schwieriger wird als geplant|ein deutliches Signal, dass es im Geschäft hakt|ein Schritt, den der Vorstand lieber vermieden hätte].',
          '[Gewinnwarnung|Prognosesenkung|Rückzieher beim Ausblick] bei {k}: [das laufende Quartal läuft schlechter als geplant|der Vorstand rechnet mit weniger Gewinn|die bisherigen Ziele sind nicht mehr zu halten][ – <bz_{sek}>|].',
          '[Für die Aktionäre|Für Anleger|Für die Anteilseigner] von {k} ist es [eine unangenehme Nachricht|ein Rückschlag|keine gute Woche]: [Die Prognose sinkt|Der Ausblick wird gesenkt|Die Gewinnerwartung wird zurückgenommen].',
        ] },
        { if: 'art=="rating" & gut', t: [
          '[Bessere Note|Lob von der Ratingagentur|Aufwertung] für {k}: [die Bonität steigt|die Kreditwürdigkeit wird höher eingestuft|die Agentur traut der Firma mehr zu] – [Kredite und Anleihen werden damit günstiger|das senkt die Finanzierungskosten|ein Vertrauensbeweis für die Bilanz].',
          '{k} [wird von der Ratingagentur besser bewertet|bekommt eine bessere Bonitätsnote|steigt in der Gunst der Ratingagentur]; [die Finanzierung wird günstiger|die Zinslast dürfte sinken|die Bilanz gilt als solider].',
        ] },
        { if: 'art=="rating" & !gut', t: [
          '[Schlechtere Note|Abwertung|Dämpfer von der Ratingagentur] für {k}: [die Bonität sinkt|die Kreditwürdigkeit wird niedriger eingestuft|die Agentur sieht mehr Risiko] – [neue Schulden werden teurer|die Finanzierung wird anspruchsvoller|ein Warnsignal für die Bilanz].',
          '{k} [rutscht bei der Bonität ab|wird von der Ratingagentur schlechter bewertet|verliert an Kreditwürdigkeit]; [die Zinskosten dürften steigen|Kredite werden teurer|die Bilanz steht unter Beobachtung].',
        ] },
        { if: 'art=="ausfall"', t: [
          '{k} kann [die Zinsen auf die Anleihen nicht mehr bedienen|die Ansprüche der Gläubiger nicht mehr erfüllen] – [für Aktionäre und Gläubiger ein schwerer Schlag|das Ende einer langen Talfahrt|ein Einschnitt, der die Eigentümer verändert].',
          '[Zahlungsausfall|Schwarzer Tag|Finanzielle Notlage] bei {k}: [die Gläubiger übernehmen das Ruder|die bisherigen Aktionäre müssen bluten|die Finanzierung bricht weg].',
        ] },
        { if: 'art=="rueckzug"', t: [
          '{k} verabschiedet sich [vom Kurszettel|von der Börse Wiborien|aus dem Handel][ – <bz_{sek}>|].',
          '[Abschied vom Parkett|Letzter Handelstag in Sicht|Rückzug von der Börse]: Die Aktie von {k} [wird nicht mehr gehandelt|verschwindet vom Kurszettel|fällt aus dem Handel].',
        ] },
        { if: 'art=="fusion" & mit', t: [
          '{k} und {mit} [gehen zusammen|wollen gemeinsame Sache machen|planen den Zusammenschluss] – [die Aktionäre haben das letzte Wort|der Umtausch der Aktien ist bereits festgelegt|ein Schritt, der die Branche {branche} verändern kann].',
          '[Zusammenschluss|Fusionspläne|Bündnis] in der Branche {branche}: {k} und {mit} [verhandeln über eine Fusion|stellen die Weichen für eine gemeinsame Zukunft|wollen ihre Kräfte bündeln].',
        ] },
        { if: 'art=="fusion" & !mit', t: [
          '{k} [steht vor einem Zusammenschluss|ist Teil einer Fusion|bekommt einen neuen Partner] – [die Aktionäre haben das letzte Wort|der Umtausch der Aktien ist festgelegt|ein Schritt, der die Branche {branche} verändern kann].',
        ] },
        { if: 'art=="abspaltung"', t: [
          '{k} [trennt sich von einer Sparte|spaltet einen Geschäftsbereich ab|gibt einer Sparte die Eigenständigkeit] – [beide Teile sollen sich klarer ausrichten|die Aktionäre erhalten Anteile an der neuen Firma|der Konzern wird schlanker].',
          '[Abspaltung|Aufteilung|Neuordnung] bei {k}: [eine Sparte geht eigene Wege|der Konzern teilt sich|aus einem Unternehmen werden zwei].',
        ] },
        { if: 'art=="split"', t: [
          '{k} [teilt die Aktie|ändert die Zahl der Aktien|stellt die Stückelung um] – [am Wert des Depots ändert sich dadurch nichts|der Kurs je Aktie passt sich entsprechend an|eine rein technische Maßnahme].',
          '[Aktiensplit|Neue Stückelung|Kapitalmaßnahme] bei {k}: [die Zahl der Aktien ändert sich, der Wert der Beteiligung nicht|Anleger halten danach mehr oder weniger Stücke zum entsprechend angepassten Kurs].',
        ] },
        { if: 'art=="pflicht"', t: [
          '{k} [bekommt ein Pflichtangebot|steht vor einem Pflichtangebot|wird Ziel eines Pflichtangebots]: Wer [die Kontrolle übernimmt|die Schwelle überschreitet], muss [allen Aktionären ein Angebot machen|den übrigen Anteilseignern einen Ausstieg anbieten].',
          '[Pflichtangebot|Kontrollwechsel|Neuer Großaktionär] bei {k}: [die übrigen Aktionäre können ihre Anteile andienen|ein Angebot an alle Anteilseigner ist fällig].',
        ] },
        { if: 'art=="notiz"', t: [
          '[Erstnotiz|Börsendebüt|Premiere auf dem Parkett]: {k} [ist jetzt an der Börse Wiborien gelistet|wird erstmals gehandelt|feiert den ersten Handelstag][ – <bz_{sek}>|].',
          '{k} [gibt das Debüt an der Börse|steht zum ersten Mal auf dem Kurszettel|ist neu am Markt] – [ein neuer Name in der Branche {branche}|die Zeichner schauen gespannt auf den Kurs].',
        ] },
        { if: 'art=="firma" & gut', t: [
          '[Gute Nachricht|Erfreuliches|Rückenwind] von {k}: [Die Meldung stärkt das Geschäft in der Branche {branche}|das Unternehmen kommt einen Schritt voran|der Vorstand kann einen Erfolg vorweisen].',
          '{k} [meldet Fortschritte|kann einen Erfolg verbuchen|setzt ein positives Zeichen][ – <bz_{sek}>|].',
          '[Die jüngste Mitteilung|Die neue Meldung|Die Nachricht des Tages] von {k} [stimmt die Aktionäre freundlich|kommt bei Anlegern gut an|dürfte das Vertrauen stärken].',
        ] },
        { if: 'art=="firma" & schlecht', t: [
          '[Schlechte Nachricht|Ärger|Gegenwind] für {k}: [Die Meldung belastet das Geschäft in der Branche {branche}|das Unternehmen muss einen Rückschlag verkraften|der Vorstand steht unter Druck].',
          '{k} [muss einen Rückschlag melden|steckt einen Dämpfer ein|hat schlechte Nachrichten][ – <bz_{sek}>|].',
          '[Die jüngste Mitteilung|Die neue Meldung|Die Nachricht des Tages] von {k} [verunsichert die Aktionäre|kommt bei Anlegern schlecht an|dürfte Fragen aufwerfen].',
        ] },
        { if: 'art=="firma" & neutral', t: [
          '{k} [informiert über eine Entscheidung des Vorstands|meldet Neuigkeiten aus dem Unternehmen|gibt eine Mitteilung heraus][ – <bz_{sek}>|].',
          '[Neues|Eine Mitteilung|Post vom Vorstand] von {k}: [Die Meldung betrifft das Geschäft in der Branche {branche}|ob sie die Aktie bewegt, ist offen|der Markt muss sie erst einordnen].',
        ] },
      ],
      // ---- Kursreaktion
      kurs: [
        '[Die Aktie|Das Papier|Der Titel] [notiert [derzeit|zuletzt|aktuell|im Handel] bei|steht [derzeit|zuletzt|aktuell|am Nachmittag] bei|kostet [derzeit|zuletzt|aktuell|im Moment]] {fx.kurs}, <hz>.',
        { if: 'plus & deutlich', t: ['[Anleger|Käufer|Investoren] [greifen zu|reagieren erfreut|zeigen sich angetan]: [Die Aktie|Das Papier] [klettert auf|steigt auf|zieht an auf] {fx.kurs} ({fx.heute}).', '[An der Börse|Auf dem Parkett|Am Markt] [kommt das gut an|findet das Anklang|wird das honoriert]: [{fx.heute} auf {fx.kurs} für {k}|{k} [steht|notiert|landet] mit {fx.heute} bei {fx.kurs}|die Aktie von {k} [verändert sich um|bewegt sich um] {fx.heute} auf {fx.kurs}].'] },
        { if: 'plus & !deutlich', t: ['[Die Aktie|Das Papier] [legt leicht zu|gewinnt etwas|steigt leicht] auf {fx.kurs} ({fx.heute}).', '[An der Börse|Auf dem Parkett|Am Markt] [bleibt die Reaktion verhalten|reagiert man freundlich, aber ohne Eile]: {k} [steht|notiert] mit {fx.heute} bei {fx.kurs}.'] },
        { if: 'minus & deutlich', t: ['[Anleger|Verkäufer|Investoren] [ziehen sich zurück|reagieren verschnupft|trennen sich von Anteilen]: [Die Aktie|Das Papier] [fällt auf|rutscht auf|gibt nach auf] {fx.kurs} ({fx.heute}).', '[An der Börse|Auf dem Parkett|Am Markt] [kommt das schlecht an|herrscht Skepsis|wird das abgestraft]: [{fx.heute} auf {fx.kurs} für {k}|{k} [steht|notiert|landet] mit {fx.heute} bei {fx.kurs}|die Aktie von {k} [verändert sich um|bewegt sich um] {fx.heute} auf {fx.kurs}].'] },
        { if: 'minus & !deutlich', t: ['[Die Aktie|Das Papier] [gibt leicht nach|verliert etwas|bröckelt leicht ab] auf {fx.kurs} ({fx.heute}).', '[An der Börse|Auf dem Parkett|Am Markt] [bleibt die Reaktion verhalten|zeigt man sich leicht skeptisch]: {k} [steht|notiert] mit {fx.heute} bei {fx.kurs}.'] },
        { if: 'flat', t: ['[Die Aktie|Das Papier] [reagiert kaum|bleibt gelassen|zeigt sich unbeeindruckt] und [steht|notiert] bei {fx.kurs} ({fx.heute}).', '[An der Börse|Auf dem Parkett] [hält sich die Reaktion in Grenzen|bleibt es ruhig]: {k} [steht bei|notiert bei|kostet] {fx.kurs} ({fx.heute}).'] },
      ],
      kurs_vorn: [
        { if: 'plus', t: ['[Mit {fx.heute} auf {fx.kurs}|Ein Plus von {fx.ha} auf {fx.kurs}] [quittiert der Markt die Nachricht von {k}|ist die Antwort der Anleger auf die Meldung von {k}].'] },
        { if: 'minus', t: ['[Mit {fx.heute} auf {fx.kurs}|Ein Minus von {fx.ha} auf {fx.kurs}] [quittiert der Markt die Nachricht von {k}|ist die Antwort der Anleger auf die Meldung von {k}].'] },
        { if: 'flat', t: ['Kaum Bewegung bei {k} ({fx.kurs}, {fx.heute}) – [der Markt wartet ab|die Meldung war offenbar erwartet worden|Anleger lassen sich Zeit].'] },
      ],
      hz: [
        { if: 'plus', t: ['ein Plus von {fx.ha} zum Vortag', '{fx.heute} gegenüber dem Vortag', 'nach {fx.heute} im Tagesverlauf', '[das sind|macht] {fx.ha} mehr als am Vortag', 'nach einem Anstieg um {fx.ha}'] },
        { if: 'minus', t: ['ein Minus von {fx.ha} zum Vortag', '{fx.heute} gegenüber dem Vortag', 'nach {fx.heute} im Tagesverlauf', '[das sind|macht] {fx.ha} weniger als am Vortag', 'nach einem Rückgang um {fx.ha}'] },
        { if: 'flat', t: ['kaum verändert ({fx.heute})', 'fast unverändert zum Vortag ({fx.heute})', 'auf dem Niveau des Vortags ({fx.heute})'] },
      ],
      // ---- Einordnung
      dazu: [
        '<einordnung> [zählt|entscheidet|wiegt] [vor allem|am Ende|zuerst], [ob der Vorstand nachlegen kann|wie die nächsten Quartalszahlen ausfallen|ob die Nachricht im Geschäft ankommt].',
        '[Die nächsten Quartalszahlen werden|Die nächste Mitteilung wird|Die kommenden Wochen dürften|Das nächste Quartal wird|Erst die nächsten Zahlen werden] zeigen, [wie viel die Meldung wert ist|ob die Rechnung aufgeht|was davon bleibt|ob aus der Ankündigung Umsatz wird|ob der Markt richtig liegt].',
        { if: 'sek', t: ['{k} ist [in der Branche {branche}|im Feld {branche}] [tätig|zu Hause|aktiv] – <bz_{sek}>.', '[Zur Einordnung|Zum Hintergrund]: {k} [gehört zur Branche {branche}|arbeitet in der Branche {branche}] – <bz_{sek}>.'] },
        { if: 'stark', t: ['[So viel Bewegung|Ein solcher Ausschlag|Eine Bewegung dieser Größe] [ist bei {k} selten|sieht man bei {k} nicht jeden Tag|zeigt, wie überrascht der Markt ist].'] },
      ],
    },
    beispiel: mitKontext('pressNews', (i) => {
      const d = wuerfel(i, 'news');
      const f = firmaBsp(d);
      const art = d.one(ARTEN);
      return { meldung: `${f.name}: Meldung ${i}`, quelle: 'Unternehmensmeldung', firma: f.name, kuerzel: f.symbol, sektor: f.sector, branche: f.branche,
        kurs: d.num(4, 380), heute: d.num(-8, 8), tendenz: d.one([-0.6, -0.3, 0, 0.1, 0.3, 0.7]), art, beteiligt: art === 'fusion' && d.chance(0.7) ? [d.one(COMPANIES).name] : [] };
    }),
  },

  // ==================================================================== Aufmacher: Markt
  /** Daten: {wibo: {value, change}, breite: {up, down}, best: {name, change}|null, worst|null, thema: Schlagzeile|null} */
  'pressPaper.aufmacher': {
    llm: 'pressPaper', label: 'Zeitung: Aufmacher (Markt)', len: [80, 700], titleMax: 90,
    check: { facts },
    vars(d) { return { ...marktVars(d), sek: !!(d.best && d.worst && d.best.name !== d.worst.name), thema: d.thema ?? null }; },
    rules: {
      ...MARKT,
      titel: [
        // Schlagzeilen über die Marktbreite („auf breiter Front“, „Käufer geben den Ton an“) nur, wenn die Breite mitspielt
        { if: 'l=="stark"', t: ['Kursfeuerwerk an der Börse Wiborien', 'Kräftiger Schub für den WIBO-10', 'Ein Tag für die Optimisten', 'Der WIBO-10 hebt ab', { if: 'breitUp', t: ['Käufer geben den Ton an', 'Breite Kaufwelle auf dem Parkett', 'Grün, so weit das Auge reicht'] }] },
        { if: 'l=="schwach"', t: ['Schwarzer Tag für den WIBO-10', 'Ein Tag zum Vergessen', 'Der WIBO-10 rutscht kräftig ab', { if: 'breitDown', t: ['Ausverkauf an der Börse Wiborien', 'Verkäufer haben das Sagen', 'Rote Zahlen auf breiter Front', 'Rückzug auf breiter Front'] }] },
        { if: 'l=="ruhig"', t: ['Ruhiger Handelstag in Wiborien', 'Börse tritt auf der Stelle', 'Abwarten an der Börse', 'Wenig Bewegung auf dem Parkett', 'Seitwärts in den Feierabend', 'Ein Tag ohne Richtung', 'Die Börse hält den Atem an'] },
        { if: 'l=="fest"', t: ['WIBO-10 legt zu', 'Freundlicher Handel in Wiborien', 'Leichter Rückenwind für die Börse', { if: '!mehrDown', t: 'Die Käufer behalten die Oberhand' }, 'Ein freundlicher Tag auf dem Parkett', 'Kleine Schritte nach oben'] },
        { if: 'l=="leicht"', t: ['WIBO-10 gibt nach', 'Leichte Verluste in Wiborien', 'Die Börse tritt etwas kürzer', 'Gewinnmitnahmen drücken den WIBO-10', 'Ein Tag mit leichten Abgaben', 'Kleine Schritte nach unten'] },
      ],
      text: [
        '<idx_breite> [?60:<wibo_fakt>] [?sek:<branchen>] [?thema:<thema>]',
        '[?thema:<thema_vorn>] <idx_breite> [?50:<wibo_fakt>] [?sek:<branchen>]',
        { if: 'sek', t: '<idx_sek> <breite_satz> [?50:<wibo_fakt>] [?thema:<thema>]' },
      ],
      idx_sek: ['<idx>; [am besten lief es für|vorn lag|die Nase vorn hatte] {best.name} ({fx.bc}), [am schwächsten zeigte sich|hinten lag|das Nachsehen hatte] {worst.name} ({fx.wc}).'],
      breite_satz: ['<breite>.'],
      branchen: [
        '[Stärkste Branche war|Vorn lag|Am besten lief es für|Die stärkste Branche des Tages war] {best.name} ({fx.bc}), [am schwächsten zeigte sich|das Schlusslicht bildete|hinten lag|am Ende stand] {worst.name} ({fx.wc}).',
        // Verb und Ergänzung als Paar wählen: „hatte … die Nase vorn“, „lag … vorn“ (nicht „lag … die Nase vorn“)
        '[Unter den Branchen|Im Branchenvergleich|Bei den Branchen|Im Branchenbild] [hatte {best.name} ({fx.bc}) die Nase vorn, {worst.name} ({fx.wc}) das Nachsehen|lag {best.name} ({fx.bc}) vorn, {worst.name} ({fx.wc}) hinten|stand {best.name} ({fx.bc}) an der Spitze, {worst.name} ({fx.wc}) am Ende].',
        '{worst.name} ({fx.wc}) [blieb zurück|konnte nicht mithalten|fiel ab][?worstStark: und enttäuschte|], während {best.name} ({fx.bc}) [vorn lag|den Ton angab|[?bestStark:punktete|an der Spitze stand]|[?bestStark:glänzte|das Feld anführte]|[?bestStark:überzeugte|die Nase vorn hatte]].',
      ],
      thema: [
        '[Gesprächsthema des Tages|Das Thema auf dem Parkett|Für Gesprächsstoff sorgte|In aller Munde war|Viel Gesprächsstoff lieferte]: „{thema|ohnepunkt}“.',
        '[Viel diskutiert wurde|Im Mittelpunkt vieler Gespräche stand|Händler sprachen vor allem über|Auf dem Parkett drehte sich vieles um] die Meldung „{thema|ohnepunkt}“.',
      ],
      thema_vorn: ['„{thema|ohnepunkt}“ – [diese Meldung prägte den Tag|darüber sprach das Parkett|das war das Thema des Tages|damit begann das Gespräch auf dem Parkett].'],
    },
    reihen: wiboReihe,
    beispiel(i) {
      const d = wuerfel(i, 'auf');
      const [a, b] = d.some(SEK, 2);
      const w = { value: d.num(800, 2400), change: aenderung(d) };
      return { wibo: w, reihen: { wibo: reiheBeispiel(d.r, w.value, w.change, 40) }, breite: { up: d.int(3, 50), down: d.int(3, 50) }, best: { name: sekName(a), change: d.num(0, 3) }, worst: { name: sekName(b), change: d.num(-3, 0) },
        thema: d.chance(0.6) ? `${d.one(COMPANIES).name}: ${d.one(['Vorstand bestätigt die Jahresziele', 'Gewinn je Aktie über den Erwartungen', 'Prognose gesenkt', 'neuer Großauftrag', 'Wechsel an der Spitze', 'Rückruf angekündigt'])}` : null };
    },
  },

  // ==================================================================== Aufmacher: Firma im Mittelpunkt
  /** Daten: {firma, branche, kurs, change, gut (Meldung gut?), wibo: {value, change}} */
  'pressPaper.aufmacherFirma': {
    llm: 'pressPaper', label: 'Zeitung: Aufmacher (Firma)', len: [80, 700],
    check: { facts },
    vars(d) {
      const c = Number(d.change) || 0;
      // Rang der Aktie am Tag (de.js rang): in der eigenen Branche und unter allen Aktien – aus den Tagesveränderungen in d.sektor/d.markt
      const rs = Array.isArray(d.sektor) && d.sektor.length >= 3 ? rang(c, d.sektor) : null;
      const rsU = rs ? rang(c, d.sektor, false) : null;
      const rm = Array.isArray(d.markt) && d.markt.length >= 8 ? rang(c, d.markt) : null;
      const rmU = rm ? rang(c, d.markt, false) : null;
      const sTop = !!rs && rs.rang === 1 && c > 0, sEnde = !!rsU && rsU.rang === 1 && c < 0;
      const mTop = !!rm && rm.rang <= 3 && c > 0, mEnde = !!rmU && rmU.rang <= 3 && c < 0;
      const sMitte = !!rs && !sTop && !sEnde;
      return { ...firmaVars(d.firma), plus: c >= 0, deutlich: Math.abs(c) >= 1, ...marktVars({ wibo: d.wibo }), sTop, sEnde, sMitte, mTop, mEnde, rangDa: sTop || sEnde || mTop || mEnde || sMitte,
        mPlatz: mTop ? rm.rang : mEnde ? rmU.rang : 0,
        fx: { ...marktVars({ wibo: d.wibo }).fx, kurs: e2(d.kurs), fc: sp(c), rs: rs?.rang ?? '', vs: rs?.von ?? '', rm: rm?.rang ?? '', davor: rm ? rm.rang - 1 : '', vm: rm?.von ?? '', rmu: rmU?.rang ?? '' } };
    },
    rules: {
      ...MARKT,
      text: ['<mitte> <reakt> – <gesamt>.', '<mitte> <reakt>, <gesamt_nach>.',
        { if: 'rangDa', w: 3, t: ['<mitte> <rang_satz> <reakt> – <gesamt>.', '<mitte> <reakt>, <gesamt_nach>. <rang_satz>', '<mitte> <reakt>. <rang_satz> Zum Vergleich: <idx_kurz>.'] }],
      // Einordnung über den Rang des Tages (Branche oder Gesamtmarkt)
      rang_satz: [
        { if: 'sTop', t: [
          '[Kein anderer Wert der Branche {branche}|Keine andere Aktie aus der Branche {branche}|Niemand sonst in der Branche {branche}] [schnitt an diesem Tag besser ab|lief heute besser|hatte heute mehr zu bieten|kam heute an diese Entwicklung heran].',
          '[In der Branche {branche}|Branchenintern|Im Vergleich mit den {fx.vs} Werten der Branche {branche}] war das [der stärkste Wert des Tages|der Tagesbestwert|Platz 1|die Spitze].',
          '[Damit|So] [führte|lag] {k} [die Branche {branche}|das Feld der Branche {branche}|die {fx.vs} Werte der Branche {branche}] [an diesem Tag|am Abend|zum Handelsschluss] [an|vorn].',
        ] },
        { if: 'sEnde', t: [
          '[Kein anderer Wert der Branche {branche}|Keine andere Aktie aus der Branche {branche}|Niemand sonst in der Branche {branche}] [schnitt an diesem Tag schlechter ab|verlor heute mehr|erwischte einen schwächeren Tag].',
          '[In der Branche {branche}|Branchenintern|Im Vergleich mit den {fx.vs} Werten der Branche {branche}] war das [der schwächste Wert des Tages|das Tagesschlusslicht|der letzte Platz|das Ende der Liste].',
          '[Damit|So] [bildete|war] {k} [an diesem Tag|am Abend|zum Handelsschluss] das Schlusslicht [der Branche {branche}|unter den {fx.vs} Werten der Branche {branche}].',
        ] },
        { if: 'sMitte', t: [
          'In der Branche {branche} [reichte das für Platz {fx.rs} von {fx.vs}|bedeutete das Rang {fx.rs} unter {fx.vs} Werten|landete die Aktie damit auf Platz {fx.rs} von {fx.vs}|war das Platz {fx.rs} im Feld von {fx.vs} Werten].',
          '[Im Branchenvergleich|Unter den {fx.vs} Werten der Branche {branche}|Gemessen an der Branche {branche}] [bedeutete das Platz {fx.rs}|stand {k} damit auf Rang {fx.rs}|reichte es für Rang {fx.rs}][ von {fx.vs}|].',
        ] },
        { if: 'mTop & mPlatz==1', t: [
          '[Unter allen {fx.vm} Aktien|Auf dem ganzen Kurszettel mit {fx.vm} Aktien|Im gesamten Markt mit {fx.vm} Aktien] [legte keine stärker zu|gab es keinen besseren Wert|lief keine besser|war kein Wert stärker].',
          '[Damit war {k} der Tagessieger|Damit stand {k} an der Spitze|So wurde {k} zum besten Wert des Tages] [unter allen {fx.vm} Aktien|auf dem ganzen Kurszettel|im Gesamtmarkt mit {fx.vm} Werten].',
        ] },
        { if: 'mTop & mPlatz>1', t: [
          '[Unter allen {fx.vm} Aktien|Auf dem ganzen Kurszettel|Im Gesamtmarkt mit {fx.vm} Werten] [reichte das für Platz {fx.rm}|bedeutete das Rang {fx.rm}|landete {k} damit auf Platz {fx.rm}|gehörte {k} damit zur Spitzengruppe].',
        ] },
        { if: 'mTop & mPlatz>2', t: '[Nur|Bloß] {fx.davor} [Werte liefen|Aktien liefen|Titel schnitten] [an diesem Tag|heute] [besser|stärker] – [Platz {fx.rm} von {fx.vm}|Rang {fx.rm} unter {fx.vm} Aktien].' },
        { if: 'mEnde & mPlatz==1', t: [
          '[Unter allen {fx.vm} Aktien|Auf dem ganzen Kurszettel mit {fx.vm} Aktien|Im gesamten Markt mit {fx.vm} Aktien] [verlor keine stärker|gab es keinen schwächeren Wert|lief keine schlechter|war kein Wert schwächer].',
          '[Damit war {k} das Schlusslicht|Damit stand {k} ganz am Ende|So wurde {k} zum schwächsten Wert des Tages] [unter allen {fx.vm} Aktien|auf dem ganzen Kurszettel|im Gesamtmarkt mit {fx.vm} Werten].',
        ] },
        { if: 'mEnde & mPlatz>1', t: [
          '[Unter allen {fx.vm} Aktien|Auf dem ganzen Kurszettel|Im Gesamtmarkt mit {fx.vm} Werten] [gehörte {k} damit zu den drei schwächsten Werten|reichte es nur für Platz {fx.rm}|landete {k} ganz hinten, auf Platz {fx.rm}|blieb für {k} nur Rang {fx.rm}].',
        ] },
      ],
      mitte: [
        '{k} ({branche}) [stand im Mittelpunkt des Handelstags|war das Gesprächsthema des Tages|beherrschte die Gespräche auf dem Parkett|hielt das Parkett in Atem]: [Die Aktie|Das Papier|Der Titel] [schloss bei {fx.kurs}|beendete den Tag mit {fx.kurs}|ging mit {fx.kurs} aus dem Handel] ({fx.fc}).',
        '[Kein Wert|Keine Aktie] [wurde heute so viel besprochen|stand so im Rampenlicht|zog so viel Aufmerksamkeit auf sich] wie {k} aus der Branche {branche}; [Schlusskurs|Schluss] {fx.kurs}, {fx.fc}.',
        '[Den Tag prägte|Im Fokus stand|Alle Augen richteten sich auf] {k}: [Die Aktie aus der Branche {branche}|Das Papier aus der Branche {branche}] [beendete den Handel|ging aus dem Handel] bei {fx.kurs} ({fx.fc}).',
        'Mit {fx.fc} auf {fx.kurs} [endete der Tag für|ging aus dem Handel|schloss] {k} aus der Branche {branche}.',
      ],
      reakt: [
        // Adverb in der Verbklammer („griffen ohne Zögern zu“), keine angehängten Gedankenstriche (der Text setzt selbst einen)
        { if: 'gut & plus & deutlich', t: ['[Die Anleger griffen [ohne Zögern |prompt |]zu|Käufer nutzten [prompt |]die Gelegenheit|Die gute Nachricht kam [sichtbar |]an|Das Parkett belohnte die Meldung[ prompt|]|Der Markt honorierte die Nachricht[ prompt| sichtbar|]]', '[Auch in der Branche {branche}|Unter Händlern|Bei Fondsverwaltern] [kam die Meldung gut an|sprach man von einem gelungenen Tag|war die Freude groß]'] },
        { if: 'gut & plus & !deutlich', t: ['[Die gute Nachricht kam an, wenn auch ohne großen Sprung|Das Parkett nahm die Meldung freundlich auf|Der Markt honorierte die Nachricht nur verhalten]', '[Unter Händlern|Bei Fondsverwaltern] [nahm man die Meldung freundlich zur Kenntnis|blieb die Freude gedämpft]'] },
        { if: 'gut & !plus', t: ['[Für Kursgewinne reichte die gute Nachricht an diesem Tag nicht|Trotz guter Nachricht blieb der Kurs schwach|Die gute Meldung verpuffte am Markt|Gewinnmitnahmen überlagerten die Nachricht]', '[Offenbar hatten viele mehr erwartet|Der Markt blieb skeptisch|Händler sprachen von Enttäuschung auf hohem Niveau]'] },
        { if: '!gut & !plus', t: ['[Die Anleger zogen sich [prompt |]zurück|Die Verkäufer hatten das Sagen|Die schlechte Nachricht schlug [sichtbar |prompt |]durch|Das Parkett strafte die Meldung [ohne Zögern |prompt |]ab|Der Markt reagierte [prompt |]verschnupft]', '[Auch in der Branche {branche}|Unter Händlern|Bei Fondsverwaltern] [kam die Meldung schlecht an|war von einem gebrauchten Tag die Rede|herrschte Ernüchterung]'] },
        { if: '!gut & plus & !deutlich', t: ['[Die Aktie hielt sich trotz der schlechten Nachricht|Erstaunlich gelassen nahm der Markt die Meldung auf|Die Verkäufer hielten still|Der Kurs zeigte sich unbeeindruckt]', '[Offenbar war Schlimmeres befürchtet worden|Die Nachricht war wohl schon eingepreist]'] },
        { if: '!gut & plus & deutlich', t: ['[Erstaunlich: Die Aktie stieg trotz der schlechten Nachricht|Die Käufer ließen sich von der Meldung nicht abschrecken|Gegen die Nachricht zog der Kurs an]', '[Offenbar war Schlimmeres befürchtet worden|Die Nachricht war wohl schon eingepreist|Schnäppchenjäger griffen zu]'] },
      ],
      gesamt: [
        '[der Gesamtmarkt|der WIBO-10|der Leitindex] [schloss|endete] [derweil|unterdessen|zugleich|insgesamt] bei {fx.w} Punkten ({fx.c})',
        '[zum Vergleich|im Hintergrund|für den Gesamtmarkt]: WIBO-10 {fx.c} auf {fx.w} Punkte',
        '<idx_kurz>',
      ],
      gesamt_nach: ['während der WIBO-10 [bei {fx.w} Punkten|mit {fx.w} Punkten] [schloss|aus dem Handel ging|endete] ({fx.c})', 'der Leitindex [stand|notierte|lag] [am Abend|zum Schluss|bei Handelsschluss] bei {fx.w} Punkten ({fx.c})'],
    },
    beispiel(i) {
      const d = wuerfel(i, 'aff');
      const f = firmaBsp(d);
      const change = d.num(-9, 9);
      // Tagesveränderungen der Branche und aller Aktien (für den Rang), mal mit der Aktie vorn oder hinten, mal ohne Daten
      const lage = d.one(['top', 'ende', 'mitte', 'mitte', 'ohne']);
      const um = (n, lo, hi) => Array.from({ length: n }, () => d.num(lo, hi));
      const a = Math.abs(change);
      const rest = lage === 'top' ? um(d.int(3, 8), -a - 3, a - 0.1) : lage === 'ende' ? um(d.int(3, 8), -a + 0.1, a + 3) : um(d.int(3, 8), -9, 9);
      const sektor = lage === 'ohne' ? undefined : [change, ...rest];
      const markt = lage === 'ohne' ? undefined : [...sektor, ...(lage === 'top' ? um(d.int(12, 30), -9.5, Math.max(-9.4, change - 0.1)) : lage === 'ende' ? um(d.int(12, 30), Math.min(9.4, change + 0.1), 9.5) : um(d.int(12, 30), -9, 9))];
      return { firma: f.name, branche: f.branche, kurs: d.num(5, 300), change, gut: d.chance(0.5), wibo: { value: d.num(800, 2400), change: d.num(-2, 2) }, sektor, markt };
    },
  },

  // ==================================================================== Marktbericht
  /** Daten: {wibo: {value, change}, breite: {up, down}, up: {name, change}|null, down|null, zins: Leitzins in %|null} */
  'pressPaper.markt': {
    llm: 'pressPaper', label: 'Zeitung: Marktbericht', len: [70, 700],
    check: { facts },
    vars(d) {
      const m = marktVars(d);
      return { ...m, zinsDa: Number.isFinite(d.zins), fx: { ...m.fx, uc: d.up ? sp(d.up.change) : '', dc: d.down ? sp(d.down.change) : '', z: Number.isFinite(d.zins) ? ap(d.zins) : '' } };
    },
    rules: {
      ...MARKT,
      text: [
        { if: 'up & down', t: ['<idx_breite> [?50:<wibo_fakt>] <namen>[?zinsDa:<zins_anh>].', '<namen>[?zinsDa:<zins_anh>]. <idx_breite> [?50:<wibo_fakt>]'] },
        { if: 'up & !down', t: '<idx_breite> [?50:<wibo_fakt>] <spitze>[?zinsDa:<zins_anh>].' },
        { if: '!up & down', t: '<idx_breite> [?50:<wibo_fakt>] <ende>[?zinsDa:<zins_anh>].' },
        { if: '!up & !down', t: '<idx_breite> [?50:<wibo_fakt>] [?zinsDa:<zins_satz>]' },
        // Kontext: Einstieg (Kalender, Wetter, Stimmung), Serie, Rückbezug – optional, je höchstens einer
        { if: 'kx.auftakt & up & down', w: 1.5, t: '<kx_auftakt> <idx_breite> <namen>.' },
        { if: 'kx.serie & up & down', w: 2, t: ['<idx_breite> <kx_serie> <namen>.', '<namen>. <idx_breite> <kx_serie>'] },
        { if: 'kx.bezug & !kx.serie', w: 1.5, t: '<idx_breite> <kx_bezug>[?zinsDa: <zins_satz>]' },
        { if: 'kx.autor & up & down', w: 1, t: '<idx_breite> [?50:<wibo_fakt>] <namen>. <presse_haltung>' },
      ],
      namen: [
        '<spitze>. <ende>',
        '[Die Spanne reichte|Das Feld reichte|Die Tagesliste reichte] von {up.name} ({fx.uc}) bis {down.name} ({fx.dc})',
        'Vorn {up.name} ({fx.uc}), hinten {down.name} ({fx.dc}): [die Extreme des Tages|so weit lagen die Pole auseinander|das waren die Ausreißer]',
        '{down.name} ({fx.dc}) [bildete das Schlusslicht|stand am Ende der Liste|verlor am meisten], {up.name} ({fx.uc}) [führte die Gewinner an|lag vorn|war der gefragteste Titel]',
      ],
      spitze: ['[An der Spitze stand|Bester Wert war|Tagessieger war|Ganz vorn lag] {up.name} mit {fx.uc}', '{up.name} [führte die Gewinnerliste an|setzte sich an die Spitze|war der gefragteste Titel] ({fx.uc})'],
      ende: ['[Schlusslicht war|Am schwächsten zeigte sich|Ganz hinten lag|Größter Verlierer war] {down.name} mit {fx.dc}', '{down.name} [bildete das Schlusslicht|stand am Ende der Liste|verlor am meisten] ({fx.dc})'],
      zins_anh: ['; der Leitzins der Zentralbank liegt bei {fx.z}', '; [im Hintergrund|als Rahmen|unverändert] [gilt|steht] der Leitzins bei {fx.z}', ' – der Leitzins [liegt|steht] [weiterhin|derzeit|unverändert] bei {fx.z}'],
      zins_satz: ['Der Leitzins der Zentralbank liegt bei {fx.z}.', 'Die Zentralbank hält den Leitzins [derzeit|weiterhin|aktuell] bei {fx.z}.'],
    },
    reihen: wiboReihe,
    beispiel: mitKontext('pressPaper.markt', (i) => {
      const d = wuerfel(i, 'mkt');
      const [a, b] = d.some(COMPANIES, 2);
      const w = { value: d.num(800, 2400), change: aenderung(d) };
      return { wibo: w, reihen: d.chance(0.8) ? { wibo: reiheBeispiel(d.r, w.value, w.change, 40) } : undefined, breite: { up: d.int(2, 50), down: d.int(2, 50) }, up: { name: a.name, change: d.num(0.2, 12) },
        down: d.chance(0.9) ? { name: b.name, change: -d.num(0.2, 12) } : null, zins: d.chance(0.7) ? d.num(0.5, 6) : null };
    }),
  },

  // ==================================================================== Kommentar der Redaktion (Tag)
  /** Daten: {change: WIBO-10 in %} – Meinung der Redaktion, ohne Empfehlung für einzelne Werte */
  'pressPaper.kommentar': {
    llm: 'pressPaper', label: 'Zeitung: Kommentar', len: [120, 700], titleMax: 80,
    check: { facts },
    // still: „Stillstand“, „trat auf der Stelle“ nur bei weniger als 0,3 % (bis knapp 1 % ist der Tag ruhig, aber nicht still)
    vars(d) { const c = Number(d.change) || 0; return { mood: c >= 1 ? 'hoch' : c <= -1 ? 'tief' : 'ruhig', still: Math.abs(c) < 0.3, bildfremd: Math.abs(c) >= 0.5 && Math.abs(c) < 1, fx: { c: sp(c), a: ap(c) } }; },
    rules: {
      titel: [
        { if: 'mood=="hoch"', t: ['Nicht übermütig werden', 'Freude mit Maß', 'Gute Tage sind kein Versprechen', 'Der Rausch und der Morgen danach', 'Gewinne wollen verdient bleiben', 'Wer feiert, sollte rechnen', 'Grün ist keine Garantie', 'Vorsicht im Hochgefühl'] },
        { if: 'mood=="tief"', t: ['Kühlen Kopf bewahren', 'Kein Grund zur Panik', 'Ein schlechter Tag ist kein Urteil', 'Durchatmen statt verkaufen', 'Die Nerven behalten', 'Rote Tage gehören dazu', 'Ruhe ist ein guter Ratgeber', 'Nach dem Schreck'] },
        { if: 'mood=="ruhig"', t: ['Die Stunde der Geduldigen', 'Ruhe als Chance', 'Zeit für einen Blick ins Depot', 'Wenn nichts passiert, passiert viel', 'Lob der Langeweile', 'Stille Tage, kluge Fragen', 'Die Kunst des Abwartens', 'Ein Tag zum Nachrechnen'] },
      ],
      text: [
        '<k1> <k2>', '<k2> <k1>',
        // Kontext: Kolumnist mit eigener Haltung und Bildwelt, Einstieg aus Kalender/Wetter, Rückbezug, Serie
        { if: 'kx.autor', w: 2, t: ['<k1> <presse_haltung>', '[?kx.auftakt:<kx_auftakt> ]<k1> <presse_haltung>', '<k1> [?kx.bezug:<kx_bezug> ][?kx.serie & !kx.bezug:<kx_serie> ]<presse_haltung>'] },
        { if: 'kx.faden & !kx.autor', t: '<k1> <kx_faden> <k2>' },
      ],
      k1: ['[?50:[Zum Tag|Der Blick aufs Parkett|Kurz gesagt|Die Lage|Zur Börse|Am Abend|Der Tag in einem Satz]: ]<tag> – <mahnung>.', '<tag>; <mahnung>.'],
      k2: [
        { if: 'mood!="ruhig"', t: ['[Konkret|Deshalb|Darum|Ganz praktisch|Nüchtern betrachtet|Unser Rat|Die Lehre des Tages]: <rat>, <rat2>.', '<rat> – <rat2>, [so viel ist sicher|das gilt immer|auch wenn es banal klingt|wie die Erfahrung zeigt].'] },
        { if: 'mood=="ruhig"', t: ['[Zu prüfen wäre etwa|Eine gute Frage wäre|Man kann sich in Ruhe fragen|Es lohnt die Frage|Jetzt ist Zeit für die Frage|Wer mag, prüft heute], <rat> – <rat2>.'] },
      ],
      tag: [
        { if: 'mood=="hoch"', t: ['Ein Plus von {fx.a} beim WIBO-10 [fühlt sich gut an|hebt die Laune|macht Freude|lässt die Depots glänzen]', 'Ein Tagesplus von {fx.a} [sieht man beim WIBO-10 nicht oft|macht Lust auf mehr|ist ein Ergebnis zum Vorzeigen]','[Wer heute ins Depot schaut|Wer am Abend Bilanz zieht|Wer die Kurse liest], [sieht viel Grün|lächelt|ist zufrieden], [denn der WIBO-10 gewinnt {fx.a}|schließlich legt der WIBO-10 um {fx.a} zu|denn der WIBO-10 legt um {fx.a} zu]', 'Der WIBO-10 [springt|klettert|steigt] um {fx.a}, und [die Stimmung zieht mit|die Laune steigt mit|das Parkett feiert]'] },
        { if: 'mood=="tief"', t: ['Ein Minus von {fx.a} beim WIBO-10 [tut weh|schmerzt|verdirbt den Abend|hinterlässt Spuren]', 'Ein Tagesminus von {fx.a} [hinterlässt Spuren in vielen Depots|kostet Nerven|ist ein deutlicher Rückschlag]', '[Wer heute ins Depot schaut|Wer am Abend Bilanz zieht|Wer die Kurse liest], [sieht viel Rot|schluckt|ist ernüchtert], [denn der WIBO-10 verliert {fx.a}|schließlich verliert der WIBO-10 {fx.a}]', 'Der WIBO-10 [fällt|rutscht|sackt] um {fx.a}, und [die Stimmung sinkt mit|die Laune ist dahin|das Parkett ist verunsichert]'] },
        { if: 'mood=="ruhig" & still', t: ['Der WIBO-10 [bewegte sich kaum|kam kaum vom Fleck|trat auf der Stelle|pendelte um den Vortag] ({fx.c})', '[Kaum Ausschläge|Wenig Bewegung|Stillstand] beim WIBO-10 ({fx.c}), und [das Parkett gähnt|die Händler warten ab|keiner will sich festlegen]'] },
        { if: 'mood=="ruhig"', t: ['Mit {fx.c} [ging der WIBO-10 aus dem Handel, mehr Bewegung war nicht|beendete der WIBO-10 einen Tag ohne große Ausschläge|schloss der Leitindex, so ruhig kann die Börse sein]', '[Ein ruhiger Tag|Keine großen Ausschläge] beim WIBO-10 ({fx.c}), und [die Händler warten ab|keiner will sich festlegen]'] },
      ],
      mahnung: [
        { if: 'mood=="hoch"', t: ['doch wer jetzt alles auf eine Karte setzt, [vergisst, wie schnell sich die Stimmung in Wiborien drehen kann|unterschätzt, wie launisch der Markt sein kann|verwechselt Glück mit Können]', 'gerade nach solchen Tagen [steigt die Versuchung|wächst der Mut|wird man leichtsinnig], [zu viel zu riskieren|auf Kredit nachzulegen|die Vorsicht über Bord zu werfen]', '[aber|doch] [ein guter Tag|ein Plus dieser Größe] [ist noch kein Trend|macht noch keine gute Saison|sagt wenig über morgen]'] },
        { if: 'mood=="tief"', t: ['doch Panikverkäufe [machen aus Buchverlusten echte|sind selten eine gute Idee|helfen nur den Käufern von morgen]', 'gerade nach solchen Tagen [ist die Versuchung groß|liegt es nahe|drängt es viele], [alles hinzuwerfen|in Hektik zu verkaufen|dem Markt den Rücken zu kehren]', '[aber|doch] [ein schlechter Tag|ein Minus dieser Größe] [ist noch kein Absturz|entscheidet keine Saison|sagt wenig über morgen]'] },
        { if: 'mood=="ruhig"', t: ['solche Tage sind [ideal|wie gemacht|eine gute Gelegenheit], um das eigene Depot zu prüfen', 'gerade an ruhigen Tagen [lohnt sich der Blick auf das eigene Depot|bleibt Zeit für eine Bestandsaufnahme|kann man in Ruhe nachrechnen]', '[Ruhe|Stille] an der Börse ist [kein Stillstand im Depot|keine verlorene Zeit|eine Einladung zum Nachdenken]'] },
      ],
      rat: [
        { if: 'mood=="hoch"', t: ['Gewinne laufen lassen ist klug', 'wer gestreut hat, kann sich freuen', 'wer mit Plan handelt, genießt den Tag', 'ein Blick auf das Risiko schadet nicht', 'die Streuung im Auge behalten lohnt sich', 'ein Kassensturz im Depot ist jetzt sinnvoll'] },
        { if: 'mood=="tief"', t: ['wer gestreut hat und nicht auf Kredit spielt, kann solche Tage aussitzen', 'ein gut gemischtes Depot trägt durch solche Wochen', 'ein Plan hilft mehr als hektisches Handeln', 'eine klare Strategie ist an solchen Tagen mehr wert als jede Prognose', 'wer Reserven hat, muss heute nichts tun', 'Ruhe ist jetzt die beste Strategie'] },
        { if: 'mood=="ruhig"', t: ['wie viel an einem einzigen Wert hängt', 'wie hoch die Gebühren im Jahr sind', 'wie viel Kasse bereitliegt', 'ob die Mischung noch zum eigenen Plan passt', 'ob Risiko und Ziel noch übereinstimmen', 'welche Position man eigentlich nur aus Gewohnheit hält', 'ob die Verlustgrenzen noch stimmen'] },
      ],
      rat2: [
        { if: 'mood=="hoch"', t: ['[aber|doch] [ein Blick auf das eigene Risiko|ein kurzer Kassensturz|der Abgleich mit dem eigenen Plan] [lohnt sich auch an guten Tagen|schadet nicht|gehört dazu]','[doch|aber] [Übermut|Leichtsinn|Gier] [war noch nie ein guter Berater|kostet am Ende oft mehr, als er bringt|hat schon manches Depot geleert]', '[solange|wenn] [der nächste Rückschlag eingeplant ist|das Risiko im Rahmen bleibt|der Plan nicht über Bord geht]'] },
        { if: 'mood=="tief"', t: ['[und|denn] [morgen ist ein neuer Handelstag|die nächste Eröffnung kommt bestimmt|auch dieser Abend geht vorbei]', '[doch|aber] [Hektik|Angst|Panik] [war noch nie ein guter Berater|kostet am Ende oft mehr als der Kursrutsch|macht aus kleinen Fehlern große]', '[solange|wenn] [keine Wette auf Pump im Spiel ist|der Plan steht|die Reserven reichen]'] },
        { if: 'mood=="ruhig"', t: ['[wer das beantwortet, ist für den nächsten unruhigen Tag gerüstet|an ruhigen Tagen findet man die Antwort leichter|die Antwort kostet nur ein paar Minuten]', '[denn|und] [die nächste große Bewegung|der nächste unruhige Tag] kommt [bestimmt|früher oder später|ohne Vorwarnung]', '[besser jetzt nachdenken als später hektisch handeln|lieber heute prüfen als im nächsten Sturm|klüger jetzt als in der nächsten Hektik]'] },
      ],
    },
    beispiel: mitKontext('pressPaper.kommentar', (i) => { const d = wuerfel(i, 'kom'); return { change: d.one([d.num(-3, -1), d.num(-0.99, 0.99), d.num(1, 3)]) }; }),
  },

  // ==================================================================== Wochenkommentar
  /** Daten: {change: WIBO-10 in der Woche in %} */
  'pressPaper.wochenkommentar': {
    llm: 'pressPaper', label: 'Zeitung: Wochenkommentar', len: [120, 700], titleMax: 80,
    check: { facts },
    vars(d) { const c = Number(d.change) || 0; return { mood: c >= 2 ? 'hoch' : c <= -2 ? 'tief' : 'ruhig', wochentext: true, bildfremd: Math.abs(c) >= 0.5 && Math.abs(c) < 2, fx: { c: sp(c), a: ap(c) } }; },
    rules: {
      titel: [
        { if: 'mood=="hoch"', t: ['Eine gute Woche ist kein Versprechen', 'Wochenplus mit Nebenwirkungen', 'Die Woche der Optimisten', 'Freitagsfreude, Montagsfragen', 'Nach dem Lauf ist vor der Pause', 'Fünf gute Tage'] },
        { if: 'mood=="tief"', t: ['Eine schlechte Woche ist kein Urteil', 'Durchatmen am Wochenende', 'Die Woche, die man abhaken darf', 'Nach dem Sturm kommt der Montag', 'Rückschlag mit Lehrwert', 'Fünf schwere Tage'] },
        { if: 'mood=="ruhig"', t: ['Wochen ohne Richtung haben ihren Wert', 'Seitwärts ist auch eine Richtung', 'Die Woche der Geduldigen', 'Ruhige Woche, klare Gedanken', 'Wenig Bewegung, viel Zeit', 'Fünf Tage Atempause'] },
      ],
      text: [
        '<w1> <w2>', '<w2> <w1>',
        { if: 'kx.autor', w: 2, t: ['<w1> <presse_haltung>', '[?kx.auftakt:<kx_auftakt> ]<w1> <presse_haltung>', '<w1> [?kx.faden:<kx_faden> ]<presse_haltung>'] },
      ],
      w1: ['[?60:[Fünf Tage, eine Bilanz|Zur Woche|Der Blick zurück|Rückblick am Freitag|Zum Wochenschluss|Die Woche in einem Satz|Freitagabend in Wiborien]: ]<woche> – <wende>.', '<woche>; <wende>.'],
      w2: ['[Für das Wochenende heißt das|Was jetzt hilft|Unser Rat zum Wochenende|Ganz praktisch|Die Lehre der Woche|Was bleibt|Fürs Wochenende]: <tun>, <tun2>.', '<tun> – <tun2>, [so viel ist sicher|das gilt jede Woche|auch wenn es banal klingt|wie die Erfahrung zeigt|daran ändert auch diese Woche nichts].'],
      woche: [
        { if: 'mood=="hoch"', t: ['Ein Wochenplus von {fx.a} beim WIBO-10 [lädt zum Feiern ein|ist ein starkes Ergebnis|lässt sich sehen|tut den Depots gut]', 'Ein Plus von {fx.a} in fünf Handelstagen [ist eine Bilanz, mit der man gern ins Wochenende geht|hat vielen Depots gutgetan|macht Lust auf mehr]', 'Der WIBO-10 [beendet die Woche mit|schließt die Woche mit|verbucht] {fx.c}, und [die Stimmung ist bestens|das Parkett geht zufrieden ins Wochenende|die Optimisten fühlen sich bestätigt]'] },
        { if: 'mood=="tief"', t: ['Ein Wochenminus von {fx.a} beim WIBO-10 [schmerzt|hinterlässt Spuren|drückt auf die Stimmung|zehrt an den Nerven]', 'Ein Minus von {fx.a} in fünf Handelstagen [ist eine Bilanz, die man lieber vergisst|hat viele Depots belastet|zehrt an den Nerven]', 'Der WIBO-10 [beendet die Woche mit|schließt die Woche mit|verbucht] {fx.c}, und [die Stimmung ist gedrückt|das Parkett geht erschöpft ins Wochenende|die Skeptiker fühlen sich bestätigt]'] },
        { if: 'mood=="ruhig"', t: ['Der WIBO-10 kam in dieser Woche [kaum vom Fleck|nicht recht voran|kaum in Bewegung] ({fx.c})', 'Mit {fx.c} in fünf Handelstagen [war das eher Hin und Her als Fortschritt|blieb die Woche ohne klare Richtung|endet eine Woche zum Durchschnaufen]', 'Der WIBO-10 [beendet die Woche mit|schließt die Woche mit|verbucht] {fx.c}, und [keiner weiß so recht, wohin die Reise geht|das Parkett wartet auf neue Impulse|die Händler zucken mit den Schultern]'] },
      ],
      wende: [
        { if: 'mood=="hoch"', t: ['doch das Wochenende ist auch eine gute Gelegenheit, [Gewinne zu sichern und das Risiko zu prüfen|die eigene Mischung zu überdenken|einen Plan für schwächere Tage zu machen]', 'gerade nach starken Wochen [wächst die Versuchung|steigt die Lust], [nachzulegen, ohne nachzurechnen|zu viel auf einen Wert zu setzen|die Vorsicht zu vergessen]', '[aber|doch] [eine gute Woche|ein Wochenplus dieser Größe] [ist noch keine gute Saison|garantiert nichts für Montag|ist kein Freibrief]'] },
        { if: 'mood=="tief"', t: ['doch wer die freien Tage nutzt, um in Ruhe auf das Depot zu schauen, [entscheidet am Montag besser|trifft klarere Entscheidungen|vermeidet Schnellschüsse]', 'gerade nach schwachen Wochen [helfen zwei Tage ohne Handel|hilft die Pause], [Abstand zu gewinnen|die Lage nüchtern zu sortieren|die eigenen Regeln zu prüfen]', '[aber|doch] [eine schlechte Woche|ein Wochenminus dieser Größe] [entscheidet keine Saison|ist noch kein Absturz|ist kein Urteil über das Depot]'] },
        { if: 'mood=="ruhig"', t: ['doch ruhige Wochen sind die richtige Zeit, um [Strategie, Gebühren und Streuung zu prüfen|das Depot aufzuräumen|die eigenen Ziele neu zu sortieren]', 'gerade solche Wochen [sind keine verlorene Zeit|lassen Raum zum Nachdenken|laden zur Bestandsaufnahme ein]', '[aber|doch] [Seitwärtswochen|ruhige Phasen] [enden oft abrupt|halten selten lange|sind die Ruhe vor der nächsten Bewegung]'] },
      ],
      tun: [
        { if: 'mood=="hoch"', t: ['wer gestreut hat, kann die Woche genießen', 'ein Teilgewinn im Sack beruhigt', 'die Kasse aufzufüllen ist kein Fehler', 'ein Blick auf die Gewichte im Depot lohnt sich', 'die Stopps zu prüfen kostet nur Minuten'] },
        { if: 'mood=="tief"', t: ['wer gestreut hat, übersteht auch diese Woche', 'eine Liste der eigenen Fehler hilft mehr als Grübeln', 'die Reserven zu prüfen ist jetzt wichtig', 'ein klarer Plan für Montag beruhigt', 'Abstand zum Bildschirm tut gut'] },
        { if: 'mood=="ruhig"', t: ['wer die Gebühren prüft, spart bares Geld', 'ein Blick auf die Streuung lohnt sich', 'eine kleine Inventur im Depot schadet nie', 'die eigene Strategie aufzuschreiben hilft', 'Kasse für Gelegenheiten bereitzuhalten ist klug'] },
      ],
      tun2: [
        { if: 'mood=="hoch"', t: ['[denn|und] [gute Wochen|starke Läufe] [enden irgendwann|halten nicht ewig]', '[bevor|ehe] [der Markt wieder anders denkt|die nächste Delle kommt|die Stimmung kippt]', '[doch|aber] [Übermut|Gier] [ist ein schlechter Ratgeber|rächt sich meistens]'] },
        { if: 'mood=="tief"', t: ['[denn|und] [schwache Wochen|Rückschläge] [gehören zum Spiel|kommen und gehen]', '[bevor|ehe] [die Glocke wieder läutet|die neue Woche beginnt|der Trubel wieder losgeht]', '[doch|aber] [Hektik|Angst] [ist ein schlechter Ratgeber|kostet meist mehr als der Kursrutsch]'] },
        { if: 'mood=="ruhig"', t: ['[denn|und] [die nächste Woche|der Montag] [kann ganz anders aussehen|bringt vielleicht mehr Bewegung]', '[bevor|ehe] [die Kurse wieder Tempo aufnehmen|es wieder lebhafter wird|der nächste Ausschlag kommt]', '[doch|aber] [Langeweile|Ruhe] [ist kein Grund zur Untätigkeit|lässt sich gut nutzen]'] },
      ],
    },
    beispiel: mitKontext('pressPaper.wochenkommentar', (i) => { const d = wuerfel(i, 'wkom'); return { change: d.one([d.num(-5, -2), d.num(-1.99, 1.99), d.num(2, 5)]) }; }),
  },

  // ==================================================================== Wochenendausgabe: Aufmacher
  /** Daten: {wibo: {value, change}, woche: Wochenbasis vorhanden?, up: {name, change}|null, down|null, best: {name, change}|null} */
  'pressPaper.woche': {
    llm: 'pressPaper', label: 'Zeitung: Wochenrückblick (Aufmacher)', len: [70, 700], titleMax: 90,
    check: { facts },
    vars(d) {
      const c = Number(d.wibo?.change) || 0;
      return { mood: c >= 2 ? 'hoch' : c <= -2 ? 'tief' : 'ruhig', span: d.woche ? 'in dieser Woche' : 'am letzten Handelstag',
        fx: { w: pk(d.wibo?.value), c: sp(c), uc: d.up ? sp(d.up.change) : '', dc: d.down ? sp(d.down.change) : '', bc: d.best ? sp(d.best.change) : '' } };
    },
    rules: {
      titel: [
        { if: 'mood=="hoch"', t: ['Starke Woche für den WIBO-10', 'Gewinnwoche an der Börse Wiborien', 'Die Käufer hatten diese Woche das Sagen', 'Eine Woche zum Einrahmen', 'Fünf Tage Rückenwind'] },
        { if: 'mood=="tief"', t: ['Schwache Woche für den WIBO-10', 'Verlustwoche an der Börse Wiborien', 'Eine Woche zum Vergessen', 'Fünf Tage Gegenwind', 'Die Verkäufer hatten diese Woche das Sagen'] },
        { if: 'mood=="ruhig"', t: ['Seitwärtswoche an der Börse', 'Eine Woche ohne klare Richtung', 'Die Woche an der Börse Wiborien', 'Viel Hin und Her, wenig Ergebnis', 'Eine Woche des Abwartens'] },
      ],
      text: [
        { if: 'up', t: ['<idx>; <gew>. [?down & best:<verl>, <br>.] [?down & !best:<verl>.] [?best & !down:<br_satz>]', '<idx>; <gew>[?down:, <verl>]. [?best:<br_satz>]'] },
        { if: '!up', t: ['<idx>[?best:; <br>]. [?down:<verl>.]'] },
      ],
      idx: [
        '[Der Leitindex WIBO-10|Der WIBO-10|Das Börsenbarometer WIBO-10] [geht mit {fx.w} Punkten ins Wochenende|verabschiedet sich mit {fx.w} Punkten in die Pause|steht nach dieser Woche bei {fx.w} Punkten] ({fx.c} {span})',
        '[Bilanz der Woche|Wochenbilanz|Unterm Strich|Nach fünf Handelstagen]: [der WIBO-10|der Leitindex] [kommt auf {fx.w} Punkte|steht bei {fx.w} Punkten|notiert bei {fx.w} Punkten], {fx.c} {span}',
        'Mit {fx.c} {span} [geht der WIBO-10 ins Wochenende|verabschiedet sich der Leitindex ins Wochenende|endet die Börsenwoche] – [Stand|Schluss|Endstand]: {fx.w} Punkte',
        'Zum Wochenschluss {fx.w} Punkte: So [endet|beendet] der WIBO-10 die Woche, {fx.c} {span}',
        'Fünf Handelstage, [ein Ergebnis|eine Bilanz]: [Der WIBO-10|Der Leitindex] [schließt bei|steht bei] {fx.w} Punkten ({fx.c} {span})',
        '[Ins Wochenende|In die Pause] [geht|startet] der WIBO-10 mit {fx.w} Punkten, {fx.c} {span}',
        '[Zum Wochenschluss|Am Ende der Woche|Nach Börsenschluss am Freitag] [notiert|steht] der WIBO-10 bei {fx.w} Punkten ({fx.c} {span})',
        'Die Börsenwoche ist vorbei[, und|:] der WIBO-10 [steht bei {fx.w} Punkten|kommt auf {fx.w} Punkte], {fx.c} {span}',
        '[Wer auf die Woche zurückblickt, sieht|Ein Blick zurück auf die Woche zeigt|Der Rückblick auf die Woche zeigt] den WIBO-10 bei {fx.w} Punkten ({fx.c} {span})',
        'Für den WIBO-10 [stehen|bleiben] {span} {fx.c} zu Buche – [Stand|Schluss]: {fx.w} Punkte',
      ],
      gew: ['[Gewinner der Woche war|ganz vorn lag|die Woche gehörte|an der Spitze stand] {up.name} [mit {fx.uc}|({fx.uc})]', '{up.name} [war der Wert der Woche|setzte sich an die Spitze|lief allen davon] ({fx.uc})'],
      verl: ['[am meisten verlor|Schlusslicht war|das Nachsehen hatte] {down.name} ({fx.dc})', '{down.name} [erwischte eine schwache Woche|blieb weit zurück|landete am Ende der Liste] ({fx.dc})'],
      br: ['stärkste Branche war {best.name} ({fx.bc})', '[unter den Branchen|im Branchenvergleich] [lag {best.name} vorn|hatte {best.name} die Nase vorn] ({fx.bc})', '{best.name} ({fx.bc}) war [die Branche der Woche|der Branchensieger]'],
      br_satz: ['[Stärkste Branche|Branche der Woche|Bester Sektor|Vorn bei den Branchen]: {best.name} ({fx.bc}), [mit Abstand|knapp vor dem Rest|gefolgt vom breiten Mittelfeld|ein Lichtblick für viele Depots].', '[Unter den Branchen|Im Branchenvergleich] [lag {best.name} vorn|hatte {best.name} die Nase vorn] ({fx.bc}) – [ein Lichtblick für viele Depots|mit klarem Abstand|knapp vor dem Feld|getragen von wenigen großen Werten].'],
    },
    beispiel(i) {
      const d = wuerfel(i, 'woc');
      const [a, b] = d.some(COMPANIES, 2);
      return { wibo: { value: d.num(800, 2400), change: d.num(-6, 6) }, woche: d.chance(0.85), up: d.chance(0.95) ? { name: a.name, change: d.num(0.5, 20) } : null, down: d.chance(0.9) ? { name: b.name, change: -d.num(0.5, 20) } : null,
        best: d.chance(0.9) ? { name: sekName(d.one(SEK)), change: d.num(0, 6) } : null };
    },
  },

  // ==================================================================== Sonntagsausgabe: Aufmacher
  /** Daten: {termine: Zahl, quartal: Zahl der Firmen mit Zahlen, zins: {when: Wochentag, z. B. „Dienstag“}|null, ind: {value, change}|null, wibo: Schlussstand} */
  'pressPaper.sonntag': {
    llm: 'pressPaper', label: 'Zeitung: Sonntagsausgabe (Aufmacher)', len: [70, 700], titleMax: 90,
    check: { facts },
    vars(d) {
      return { zinsDa: !!d.zins, berichtssaison: (d.quartal ?? 0) >= 3, einQuartal: d.quartal === 1, mehrQuartal: (d.quartal ?? 0) > 1, keinQuartal: !(d.quartal > 0), indDa: !!d.ind,
        fx: { iv: d.ind ? pk(d.ind.value) : '', ic: d.ind ? sp(d.ind.change) : '', w: pk(d.wibo) } };
    },
    rules: {
      titel: [
        { if: 'zinsDa', t: ['Zinsentscheid prägt die neue Woche', 'Alle Augen auf die Zentralbank', 'Eine Woche im Zeichen des Leitzinses', 'Die Zentralbank gibt den Takt vor'] },
        { if: 'berichtssaison & !zinsDa', t: ['Berichtssaison: Viele Firmen legen Zahlen vor', 'Eine Woche voller Quartalszahlen', 'Die Bilanzen sind dran', 'Zahlenwoche an der Börse'] },
        { if: '!zinsDa & !berichtssaison', t: ['Die neue Woche im Blick', 'Was die Woche bringt', 'Vor dem Wochenstart', 'Der Kalender der Woche', 'Die Woche, die kommt'] },
      ],
      text: ['<s1> <s2>', '<s2> <s1>'],
      s1: [
        '<termine> – <quartal_oder>[?zinsDa:; <zins_kurz>].',
        '<termine>, <quartal_bei>[?zinsDa: – <zins_kurz>].',
      ],
      s2: ['<indik>, <ruhe>.', '<indik> – <ruhe>.', '<ruhe2>: <indik>.'],
      termine: [
        '[In der kommenden Woche|In der neuen Woche|Bis Freitag] [stehen|finden sich] {termine} [wichtige Termine|Termine von Gewicht|Pflichttermine für Anleger] im Kalender der Börse',
        '[Der Kalender|Der Börsenkalender|Die Agenda] der neuen Woche [nennt|verzeichnet|führt] {termine} [wichtige Termine|Termine von Gewicht|Daten, auf die es ankommt]',
        '[In den nächsten fünf Handelstagen|Bis zum nächsten Wochenende|In der neuen Börsenwoche] [warten {termine} Termine auf die Anleger|stehen {termine} wichtige Termine an|stehen {termine} Termine von Gewicht an]',
        '[Wer plant|Wer sich vorbereiten will|Wer die Woche im Blick haben will], [sollte sich|muss sich|kann sich] {termine} Termine [notieren|vormerken|merken]',
      ],
      quartal_bei: [
        { if: 'einQuartal', t: ['[darunter|dabei] [Quartalszahlen einer Firma|ein Zahlenbericht|die Bilanz eines Unternehmens]'] },
        { if: 'mehrQuartal', t: ['[darunter|dabei] [Quartalszahlen von {quartal} Firmen|die Zahlen von {quartal} Unternehmen|{quartal} Quartalsberichte]', 'zudem [öffnen {quartal} Unternehmen ihre Bücher|zeigen {quartal} Unternehmen ihre Zahlen]', 'und {quartal} Unternehmen [öffnen ihre Bücher|zeigen ihre Zahlen]'] },
        { if: 'keinQuartal', t: ['[Quartalszahlen sind aber nicht dabei|Zahlen legt aber keine Firma vor|die Berichtssaison macht aber Pause]'] },
      ],
      quartal_oder: [
        { if: 'einQuartal', t: '[eine Firma legt Quartalszahlen vor|ein Unternehmen öffnet die Bücher|nur ein Zahlenbericht steht an]' },
        { if: 'mehrQuartal', t: ['{quartal} Firmen legen Quartalszahlen vor', '[Berichtstag reiht sich an Berichtstag|die Zahlen kommen dicht an dicht|die Berichtssaison läuft], {quartal} Firmen [melden|liefern|zeigen] ihr Quartal'] },
        { if: 'keinQuartal', t: ['[Quartalszahlen stehen nicht an|keine Firma legt Zahlen vor|die Berichtssaison ruht]'] },
      ],
      zins_kurz: [
        '[am {zins.when}|am kommenden {zins.when}] [entscheidet die Zentralbank über den Leitzins|fällt der Zinsentscheid|tagt die Zentralbank]',
        '[der wichtigste Termin|der Termin, auf den alle schauen,|der Höhepunkt] ist der Zinsentscheid am {zins.when}',
      ],
      indik: [
        { if: 'indDa', t: ['vorbörslich wird der WIBO-10 bei {fx.iv} Punkten gesehen ({fx.ic})', '[die vorbörsliche Indikation|die erste Taxe|die Indikation vor der Eröffnung] [sieht|zeigt|taxiert] den WIBO-10 bei {fx.iv} Punkten ({fx.ic})', 'Händler [taxieren|sehen|erwarten] den WIBO-10 vorbörslich bei {fx.iv} Punkten ({fx.ic})'] },
        { if: '!indDa', t: ['der WIBO-10 schloss zuletzt bei {fx.w} Punkten', '[Ausgangspunkt|Startpunkt] [für die neue Woche|für Montag] ist der Schlussstand von {fx.w} Punkten beim WIBO-10', 'eine Indikation für den WIBO-10 gibt es noch nicht, zuletzt stand er bei {fx.w} Punkten'] },
      ],
      ruhe: [
        '[über das Wochenende|seit Freitag|seit dem letzten Handelstag] [ist es ruhig geblieben|gab es wenig Neues|hat sich wenig getan|blieben große Nachrichten aus]',
        '[das Parkett|die Börse|der Handel] [sammelt Kraft|wartet auf Montag|beginnt wieder|startet in eine neue Runde] [nach zwei ruhigen Tagen|nach dem Wochenende|nach der Pause]',
        '[die Anleger|die Fondsverwalter] [sortieren sich für|machen ihre Pläne für|rüsten sich für] [die kommenden Tage|den Wochenstart|die neue Runde|die nächsten fünf Handelstage]',
        '[die Anleger|die Fondsverwalter] stellen sich auf [die kommenden Tage|den Wochenstart|die neue Runde] ein',
      ],
      ruhe2: ['[Vor dem Wochenstart|Zum Start in die Woche|Vor der ersten Glocke|Für den Montag] [gilt|zählt|steht fest]', '[Der Blick auf den Montag|Die Lage vor der Eröffnung|Der Ausgangspunkt] [in Kürze|auf einen Blick|in einem Satz]'],
    },
    beispiel(i) {
      const d = wuerfel(i, 'son');
      return { termine: d.int(2, 12), quartal: d.int(0, 6), zins: d.chance(0.3) ? { when: d.one(['Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag']) } : null,
        ind: d.chance(0.6) ? { value: d.num(800, 2400), change: d.num(-1.5, 1.5) } : null, wibo: d.num(800, 2400) };
    },
  },

  // ==================================================================== Feiertagsausgabe: Aufmacher
  /** Daten: {name: Feiertag, wibo: {value, change}, weiter: {tag: Wochentag, z. B. „Dienstag“, zeit: „09:00“}|null} */
  'pressPaper.feiertag': {
    llm: 'pressPaper', label: 'Zeitung: Feiertagsausgabe (Aufmacher)', len: [60, 600], titleMax: 90,
    check: { facts },
    vars(d) {
      // Feiertage ohne Artikel („an Neujahr“, „zu Silvester“) und mit Artikel („am Karfreitag“, „nach dem Tag der Arbeit“)
      const n = String(d.name ?? '');
      const ohne = /^(?:Neujahr|Silvester|Heiligabend|Ostern|Pfingsten|Weihnachten)$/.test(n);
      return { fam: ohne ? `an ${n}` : `am ${n}`, fzum: ohne ? `zu ${n}` : `zum ${n}`, fnach: ohne ? `nach ${n}` : `nach dem ${n}`, fnom: ohne ? n : `der ${n}`,
        fx: { w: pk(d.wibo?.value), c: sp(d.wibo?.change ?? 0) } };
    },
    rules: {
      titel: ['{name}: Die Börse in Wiborien ruht', '{name}: Kein Handel in Wiborien', '{name} – das Parkett bleibt leer', 'Börsenfreier {name}', '{name}: Pause für die Börse'],
      text: ['<zu>. <letzt>[?weiter:; <weiter_kl>].', '<zu>; <letzt>[?weiter: – <weiter_kl>].', '[?weiter:<weiter>] <zu> – <letzt>.'],
      zu: [
        'Heute bleibt die Börse [geschlossen|zu|ohne Handel] ({name})',
        '[Wegen des Feiertags|{fam|cap}|Heute] [ruht der Handel an der Börse Wiborien|bleibt das Parkett leer|gibt es keine Kurse an der Börse Wiborien|läutet keine Glocke auf dem Parkett|ruht der Handel in Wiborien]',
        '[Kein Handel|Handelspause|Feiertagsruhe|Stille] [an der Börse Wiborien|auf dem Parkett|in den Handelssälen], [heute ist {name}|{fnom} ist börsenfrei|{fnom} gehört den Familien|{fzum} macht die Börse Pause]',
      ],
      letzt: [
        '[am letzten Handelstag|beim letzten Handel|vor der Pause] [schloss|endete] der WIBO-10 bei {fx.w} Punkten ({fx.c})',
        '[zuletzt|beim letzten Schluss|vor dem Feiertag] [stand|notierte|lag] der [WIBO-10|Leitindex] bei {fx.w} Punkten, {fx.c}',
        '[mit|bei] {fx.w} Punkten ({fx.c}) [verabschiedete sich der WIBO-10 in die Pause|ging der Leitindex in den Feiertag|schloss der WIBO-10 vor der Pause]',
      ],
      weiter_kl: ['[weiter geht es|wieder geöffnet wird|die Glocke läutet wieder|der Handel beginnt wieder|Orders werden wieder ausgeführt] [am {weiter.tag}|erst am {weiter.tag}|am kommenden {weiter.tag}] um {weiter.zeit} Uhr'],
      weiter: [
        '[{fnach|cap}|Nach der Feiertagsruhe|Nach der Pause|Wenn {fnom} vorbei ist] [geht es am {weiter.tag} um {weiter.zeit} Uhr weiter|läutet die Glocke am {weiter.tag} um {weiter.zeit} Uhr wieder|öffnet das Parkett am {weiter.tag} um {weiter.zeit} Uhr wieder|beginnt der Handel am {weiter.tag} um {weiter.zeit} Uhr].',
        '[Am {weiter.tag}|Erst am {weiter.tag}|Kommenden {weiter.tag}] um {weiter.zeit} Uhr [geht es weiter|läutet wieder die Glocke|öffnet das Parkett wieder|sind Orders wieder möglich] – [bis dahin|so lange] [bleibt es still|ruht der Handel|müssen Anleger warten|bleiben Aufträge liegen].',
      ],
    },
    beispiel(i) {
      const d = wuerfel(i, 'fei');
      return { name: d.one(['Neujahr', 'Tag der Arbeit', 'Heiligabend', 'Karfreitag', 'Ostermontag', 'Silvester']), wibo: { value: d.num(800, 2400), change: d.num(-2, 2) },
        weiter: d.chance(0.9) ? { tag: d.one(['Dienstag', 'Montag', 'Freitag', 'Donnerstag', 'Mittwoch']), zeit: '09:00' } : null };
    },
  },

  // ==================================================================== Morgenausgabe: Aufmacher
  /** Daten: {ind: {value, change}|null, wibo: Schlussstand, up: {name, change}|null, down|null, eroeffnung: 'HH:MM'|null} */
  'pressPaper.morgen': {
    llm: 'pressPaper', label: 'Zeitung: Morgenausgabe (Aufmacher)', len: [50, 600], titleMax: 90,
    check: { facts },
    vars(d) { return { indDa: !!d.ind, fx: { iv: d.ind ? pk(d.ind.value) : '', ic: d.ind ? sp(d.ind.change) : '', w: pk(d.wibo), uc: d.up ? sp(d.up.change) : '', dc: d.down ? sp(d.down.change) : '' } }; },
    rules: {
      titel: ['Ruhiger Start erwartet', 'Vor der Glocke: wenig Bewegung', 'Gelassener Morgen an der Börse', 'Stiller Auftakt in Sicht', 'Ein Morgen ohne Aufregung', 'Leise Töne vor der Eröffnung'],
      text: [
        { if: 'up & down', t: ['<ind>[?eroeffnung: – <eroeff>]; <upk>. <downk>.', '<ind>[?eroeffnung: – <eroeff>]; <upk>, <downk>.'] },
        { if: 'up & !down', t: ['<ind>[?eroeffnung: – <eroeff>]; <upk>.'] },
        { if: 'down & !up', t: ['<ind>[?eroeffnung: – <eroeff>]; <downk>.'] },
        { if: '!up & !down', t: ['<ind>[?eroeffnung: – <eroeff>]. <leer>.'] },
      ],
      ind: [
        { if: 'indDa', t: ['Die vorbörsliche Indikation sieht den WIBO-10 bei {fx.iv} Punkten ({fx.ic} zum Schluss)', '[Vor der Eröffnung|Vorbörslich|In der Vorbörse] [wird der WIBO-10 bei {fx.iv} Punkten gesehen|taxieren Händler den WIBO-10 auf {fx.iv} Punkte] ({fx.ic})', 'Die Indikation [zeigt|lautet auf|signalisiert] {fx.ic} für den WIBO-10, der damit bei {fx.iv} Punkten [stünde|läge]', 'Vor dem Start [sehen Händler|taxiert die Vorbörse] den WIBO-10 bei {fx.iv} Punkten, also {fx.ic} zum Schluss', '[Für den WIBO-10|Beim WIBO-10] [deutet die Vorbörse|zeigt die Indikation] auf {fx.iv} Punkte ({fx.ic} zum Schluss)', 'Händler [rechnen|erwarten] für den WIBO-10 [mit einem Start bei|einen Start bei|eine Eröffnung bei] {fx.iv} Punkten ({fx.ic})', '[Der Blick in die Vorbörse zeigt|Ein früher Blick auf die Kurse zeigt|Die ersten Taxen zeigen] den WIBO-10 bei {fx.iv} Punkten ({fx.ic})', 'Noch vor der Glocke steht die Indikation für den WIBO-10 bei {fx.iv} Punkten ({fx.ic})', '[Frühe Kurse|Erste Kurse] sehen den WIBO-10 bei {fx.iv} Punkten, {fx.ic} zum Schluss'] },
        { if: '!indDa', t: ['Der WIBO-10 schloss zuletzt bei {fx.w} Punkten', '[Ausgangspunkt|Startpunkt] des Tages ist der WIBO-10 bei {fx.w} Punkten', '[Noch gibt es keine Indikation|Eine Indikation liegt noch nicht vor], zuletzt stand der WIBO-10 bei {fx.w} Punkten', 'Zum letzten Schluss zeigte der WIBO-10 {fx.w} Punkte', 'Zuletzt [notierte|schloss] der WIBO-10 bei {fx.w} Punkten', 'Ohne Indikation [beginnt der Morgen|startet der Tag]; der WIBO-10 stand zuletzt bei {fx.w} Punkten'] },
      ],
      upk: ['vorbörslich gefragt ist {up.name} ({fx.uc})', '[früh gesucht|vor dem Start beliebt|mit Rückenwind unterwegs] ist {up.name} ({fx.uc})', '{up.name} [startet wohl mit Aufschlag|ist vorbörslich gesucht|zieht die ersten Käufer an] ({fx.uc})'],
      downk: ['unter Druck steht {down.name} ({fx.dc})', '[schwächer erwartet wird|mit Gegenwind unterwegs ist|vorbörslich abgegeben wird] {down.name} ({fx.dc})', '{down.name} [dürfte schwächer starten|wird vorbörslich niedriger getaxt|findet kaum Käufer] ({fx.dc})'],
      eroeff: ['die Eröffnungsauktion beginnt um {eroeffnung} Uhr', '[die Glocke läutet|der Handel beginnt|los geht es] um {eroeffnung} Uhr', '[um {eroeffnung} Uhr|ab {eroeffnung} Uhr] [beginnt die Eröffnungsauktion|wird es ernst|zählt es]'],
      leer: ['[Auffällige Einzelwerte|Große Ausreißer|Besondere Bewegungen] [gibt es|zeigt die Vorbörse|melden die Händler] [noch nicht|bislang keine|vorerst nicht]', '[Die Händler warten|Das Parkett wartet|Die Frühaufsteher hoffen|Die Händler setzen] [auf die ersten Meldungen des Tages|auf neue Impulse|auf die Eröffnung]'],
    },
    beispiel(i) {
      const d = wuerfel(i, 'mor');
      const [a, b] = d.some(COMPANIES, 2);
      return { ind: d.chance(0.7) ? { value: d.num(800, 2400), change: d.num(-1.5, 1.5) } : null, wibo: d.num(800, 2400), up: d.chance(0.7) ? { name: a.name, change: d.num(0.1, 5) } : null,
        down: d.chance(0.6) ? { name: b.name, change: -d.num(0.1, 5) } : null, eroeffnung: d.chance(0.9) ? '09:00' : null };
    },
  },

  // ==================================================================== Politik: ruhiger Tag bzw. ruhige Woche
  /** Daten: {woche: bool, koalition: [Parteinamen]} */
  'pressPaper.ruhig': {
    llm: 'pressPaper', label: 'Zeitung: ruhiger Tag im Parlament', len: [60, 500],
    check: { facts },
    vars(d) { return { koa: (d.koalition ?? []).length ? d.koalition.join(', ') : null, koaEins: (d.koalition ?? []).length === 1, zeit: d.woche ? 'in dieser Woche' : 'an diesem Tag' }; },
    rules: {
      text: ['<a> – <b>.', '<a>; <b>.', '<a>, <k>; <b>.'],
      a: [
        { if: 'woche', t: ['[Eine ruhige Woche|Eine Woche ohne Beschlüsse|Eine stille Woche] [im Parlament von Wiborien|unter der Kuppel des Parlaments|in den Fraktionen]'] },
        { if: '!woche', t: ['[Ein ruhiger Tag|Ein Tag ohne Beschlüsse|Ein stiller Tag] [im Parlament von Wiborien|unter der Kuppel des Parlaments|in den Fraktionen]'] },
        '[Keine neuen Beschlüsse|Nichts Neues|Kein Beschluss|Keine Abstimmung] [aus dem Parlament von Wiborien|aus dem Plenarsaal|von den Abgeordneten] {zeit}',
        '[Stille|Ruhe|Flaute] im Parlament, denn [die Abgeordneten|die Fraktionen] hatten [keine neuen Beschlüsse zu verkünden|nichts zu verabschieden|keine Abstimmung auf dem Plan]',
      ],
      // eine Regierungspartei oder mehrere (kein „die Regierungsparteien (WVP)“); kein zweites „keine neuen Beschlüsse zu verkünden“
      k: [{ if: 'koa & koaEins', t: ['[auch die Regierungspartei|selbst die Regierungspartei] ({koa}) [blieb still|meldete sich nicht zu Wort|hatte nichts Neues]', 'die Regierungspartei ({koa}) [hielt sich zurück|legte nichts Neues vor]'] },
        { if: 'koa & !koaEins', t: ['[auch die Regierungsparteien|selbst die Regierungsparteien] ({koa}) [blieben still|meldeten sich nicht zu Wort|hatten nichts Neues]', 'die Regierungsparteien ({koa}) [hielten sich zurück|legten nichts Neues vor]'] }, { if: '!koa', t: ['[die Fraktionen|die Parteien] [sortieren sich noch|beraten hinter verschlossenen Türen|warten auf neue Vorlagen]'] }],
      b: [
        'Anleger [richten den Blick wieder auf|schauen wieder auf|konzentrieren sich wieder auf] [die Unternehmen|die Firmen|die Zahlen der Firmen|die Bilanzen]',
        '[für die Börse|für Anleger|für das Parkett] [zählen damit wieder die Firmen|stehen die Unternehmen im Vordergrund|ist das eher eine gute Nachricht|bedeutet das: keine Überraschung aus der Politik]',
        '[die Aufmerksamkeit|der Blick des Marktes|das Interesse der Händler] [gilt wieder den Zahlen der Firmen|gilt wieder den Unternehmen|wandert wieder zu den Firmen|richtet sich auf die Firmenmeldungen]',
      ],
    },
    beispiel(i) { const d = wuerfel(i, 'ruh'); return { woche: d.chance(0.4), koalition: d.chance(0.7) ? d.some(['Wiborische Volkspartei', 'Grüne Allianz', 'Liberale Mitte', 'Soziale Union'], d.int(1, 2)) : [] }; },
  },
};
