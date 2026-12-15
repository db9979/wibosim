// Gebiet B – Regierung: Koalitionsvertrag (polKoalition.vertrag, polai.js coalitionDraft) und Gesetzesvorschläge aus den
// Nachrichten ohne Sprachmodell (polVorlage.entwurf, polai.js offlineDraft).
//
// Der Koalitionsvertrag hatte vorher genau einen Satzbau („Die … bilden die Regierung von Wiborien. „Titel“: Wir stärken …“).
// Jetzt: Auftakt mit Parteien und Sitzen, je Vorhaben ein Satz mit den Branchen, die gewinnen bzw. verlieren (aus der Wirkung
// der Vorlage), Haushalt (kostet, bringt, neutral), Regierungschef/in und ein Schluss im Stil der größten Partei.
//
// Der Gesetzesvorschlag (polVorlage) ist eine Entscheidung mit Spielwirkung. Die trifft polai.js offlineDraft nach festen
// Regeln (Stichwortgruppe der Meldung → Baustein, Branche aus der Nachrichtenbewertung, Stärke immer „klein“); die Wirkung
// kommt wie beim Sprachmodell nur aus dem geprüften Baustein (world.js BILL_TEMPLATES, gedeckelt in draftBill). Dieser
// Zweck formuliert nur Titel und Begründung – ohne die echte Schlagzeile zu zitieren (echte Namen und Länder bleiben draußen).
import { liste } from '../../de.js';
import { dice } from './beispiele.js';
import { NPC_PARTIES, SECTORS, BILLS, SECTOR_PHRASE } from '../../../world.js';
import { parteiNomen, stilVon } from './parteien.js';
import { person } from '../gemeinsam/index.js';

const factsAll = (d) => `${JSON.stringify(d)} 100 50`;
/** Parteien (Kürzel) als ein Nomen (Mehrzahl ab zwei) */
function pListe(xs) {
  const a = (xs ?? []).filter(Boolean).map((s) => parteiNomen(s));
  if (!a.length) return null;
  if (a.length === 1) return a[0];
  const j = (c) => liste(a.map((x) => x[c]));
  return { kern: j('kern'), g: 'pl', pl: true, nom: j('nom'), gen: j('gen'), dat: j('dat'), akk: j('akk'), ohne: { nom: j('kern') }, ein: {} };
}
/** Branchen als Betriebe: „die Betriebe der Branchen Energie und Industrie“ (immer Mehrzahl, sicher in allen Fällen) */
function betriebe(names) {
  const a = (names ?? []).filter(Boolean);
  if (!a.length) return null;
  const b = `${a.length > 1 ? 'Branchen' : 'Branche'} ${liste(a)}`;
  return { nom: `die Betriebe der ${b}`, dat: `den Betrieben der ${b}`, kurz: `die ${b}` };
}
/** Vorhaben für die Regeln: Titel, Gewinner, Verlierer */
function vorhaben(v) {
  if (!v?.titel) return null;
  const gw = betriebe(v.gewinner), vl = betriebe(v.verlierer);
  return { titel: v.titel, gw: !!gw, vl: !!vl, gwN: gw?.nom ?? '', gwD: gw?.dat ?? '', gwK: gw?.kurz ?? '', vlN: vl?.nom ?? '', vlD: vl?.dat ?? '', vlK: vl?.kurz ?? '' };
}

const VERTRAG = {
  text: [
    '<auftakt> <alle_vh> <haushalt> [?chef:<chef_satz>] [?50:<schluss>]',
    '<auftakt> [?chef:<chef_satz>] <alle_vh> <haushalt> [?40:<schluss>]',
    '<auftakt> <alle_vh> [?chef:<chef_satz>] <haushalt>',
  ],
  auftakt: [
    { if: 'koal', t: [
      '{pn|nom|cap} bilden [die Regierung von Wiborien|die neue Regierung|gemeinsam die Regierung][?sitze: – mit {sitze} von {gesamt} Sitzen im Rücken|].',
      'Wir, {pn|nom}, [übernehmen gemeinsam Verantwortung für Wiborien|regieren Wiborien gemeinsam|bilden ein Bündnis für die nächsten Jahre][?sitze:; {sitze} von {gesamt} Sitzen [tragen diese Regierung|geben uns den Auftrag]|].',
      '[Dieser Vertrag ist die Grundlage|Mit diesem Vertrag schaffen wir die Grundlage|Dieses Papier ist das Fundament] für die Regierung aus {pn|dat}[?sitze: ({sitze} von {gesamt} Sitzen)|].',
      '[Nach langen Verhandlungen|Nach intensiven Gesprächen|Nach zähem Ringen] [steht|gilt] das Bündnis aus {pn|dat}[?sitze: – {sitze} von {gesamt} Sitzen stehen hinter ihm|]: Wir regieren Wiborien gemeinsam.',
    ] },
    { if: '!koal', t: [
      '{pn|nom|cap} bildet [die Regierung von Wiborien|allein die Regierung|die neue Regierung|eine Alleinregierung][?sitze: – mit {sitze} von {gesamt} Sitzen[ im Rücken| im Parlament|]| und steht damit allein in der Verantwortung| und braucht dafür keinen Partner].',
      'Wir, {pn|nom}, regieren [allein|aus eigener Kraft|ohne Partner][?sitze: – {sitze} von {gesamt} Sitzen geben uns den Auftrag| und übernehmen damit [volle|die ganze|ungeteilte] Verantwortung[ für Wiborien| für das ganze Land| für jede Entscheidung|]].',
      '[Ohne Koalitionspartner|Ganz ohne Partner|Aus eigener Kraft] [regiert|führt] {pn|nom} [Wiborien|das Land|die Regierungsgeschäfte][?sitze: – {sitze} von {gesamt} Sitzen machen es möglich|; [Kompromisse mit Partnern|Verhandlungen mit Partnern|Zugeständnisse an Partner] braucht es nicht].',
      '[Dieses Programm ist|Diese Vereinbarung ist|Dieser Plan ist|Dieses Papier ist] [die Grundlage|der Fahrplan|das Arbeitsprogramm] der Alleinregierung {pn|gen}[?sitze: ({sitze} von {gesamt} Sitzen)|][ für die kommenden Jahre| bis zur nächsten Wahl|].',
      '[Die Wählerinnen und Wähler haben|Das Wahlergebnis hat|Die Wahl hat] {pn|dat} [einen klaren Auftrag gegeben|die Mehrheit anvertraut|das Vertrauen ausgesprochen][?sitze: – {sitze} von {gesamt} Sitzen|]: Wir regieren [allein|ohne Partner|aus eigener Kraft].',
    ] },
  ],
  alle_vh: [{ if: 'v0', t: ['<vh@v0>[?v1: <vh@v1>][?v2: <vh@v2>][?v3: <vh@v3>]'] }, { if: '!v0', t: ['<ohne_vh>'] }],
  ohne_vh: [
    '[Neue Gesetze|Große Vorhaben|Neue Großprojekte] [stehen nicht im Vordergrund|sind zunächst nicht geplant|haben jetzt keinen Vorrang]: Wir [verwalten solide|sorgen für Ruhe und Verlässlichkeit|bringen erst einmal Ordnung in die Abläufe][ – <ohne_zus>|].',
    '[Statt neuer Baustellen|Statt großer Würfe|Statt vieler neuer Gesetze] [setzen wir auf|versprechen wir|stehen wir für] [Stabilität|Verlässlichkeit|solides Regieren|Ruhe im Haushalt][, <ohne_zus>|].',
  ],
  ohne_zus: ['das ist unser Versprechen', 'daran lassen wir uns messen', 'neue Vorhaben folgen, wenn die Lage es erlaubt', 'Wiborien braucht jetzt Ruhe'],
  vh: [
    { if: 'x.gw', t: [
      '„{x.titel}“: Wir [stärken|unterstützen|entlasten|fördern] {x.gwN}[?x.vl:, auch wenn {x.vlN} das [spüren werden|merken werden|nicht begrüßen]|; {x.vlN} [tragen einen Teil der Last|müssen sich umstellen]|][ – <vh_zeit>|].',
      '[Noch in diesem Jahr|Gleich zu Beginn|Als eines der ersten Vorhaben|Zügig] [geben wir|verschaffen wir|sichern wir] mit „{x.titel}“ {x.gwD} [Rückenwind|neue Luft|Planungssicherheit|bessere Bedingungen][?x.vl: – {x.vlN} [müssen sich umstellen|tragen einen Teil der Last|werden das spüren]|].',
      'Mit „{x.titel}“ [geben wir|verschaffen wir|sichern wir] {x.gwD} [Rückenwind|neue Luft|Planungssicherheit|bessere Bedingungen][?x.vl: – {x.vlN} [müssen sich umstellen|tragen einen Teil der Last|werden das spüren]|][, <vh_zus>|].',
      '[Wir setzen „{x.titel}“ <vh_zeit2> um|Wir bringen „{x.titel}“ <vh_zeit2> auf den Weg|Wir bringen „{x.titel}“ <vh_zeit2> durch das Parlament]; [davon profitieren|gewinnen werden|Rückenwind bekommen|aufatmen können] {x.gwN}[?x.vl:, [mehr leisten müssen|Zugeständnisse machen müssen|belastet werden] {x.vlN}|].',
      '[Ganz oben steht|Fest vereinbart ist|Wir beschließen|Zum Programm gehört] „{x.titel}“ – [gut für|ein Gewinn für|eine Stütze für|ein Signal an] {x.gwK}[?x.vl:, [eine Belastung für|eine Zumutung für|eine Umstellung für] {x.vlK}|][; <vh_zus>|].',
    ] },
    { if: '!x.gw & x.vl', t: [
      '„{x.titel}“: Wir setzen klare Regeln, auch wenn {x.vlN} das [spüren werden|merken werden|nicht begrüßen][ – <vh_zeit>|].',
      'Mit „{x.titel}“ [ziehen wir klare Grenzen|schaffen wir Ordnung|setzen wir Regeln durch] – {x.vlN} [müssen sich darauf einstellen|tragen die Last|werden das merken][, <vh_zus>|].',
      '[Wir setzen „{x.titel}“ <vh_zeit2> um|Wir bringen „{x.titel}“ <vh_zeit2> auf den Weg]; [verzichten müssen|umstellen müssen sich|mehr beitragen müssen] {x.vlN}.',
      '[Fest vereinbart ist|Zum Programm gehört|Wir beschließen] „{x.titel}“ – [eine Belastung für|eine Umstellung für|eine klare Ansage an] {x.vlK}[, <vh_zus>|].',
    ] },
    { if: '!x.gw & !x.vl', t: [
      '„{x.titel}“: Wir setzen klare Regeln[ – <regel_zus>|].',
      '[Wir setzen „{x.titel}“ <vh_zeit2> um|Wir bringen „{x.titel}“ <vh_zeit2> auf den Weg|Wir bringen „{x.titel}“ <vh_zeit2> durch das Parlament][, <regel_zus>|].',
      '[Fest vereinbart ist|Ebenfalls im Vertrag:|Dazu kommt] „{x.titel}“[ – <regel_zus>|].',
    ] },
  ],
  vh_zeit: ['noch in diesem Jahr', 'gleich zu Beginn', 'als eines der ersten Vorhaben', 'zügig', 'ohne Aufschub', 'in der ersten Hälfte der Amtszeit'],
  vh_zeit2: ['noch in diesem Jahr', 'gleich zu Beginn', 'zügig', 'ohne Aufschub', 'Schritt für Schritt', 'in der ersten Hälfte der Amtszeit'],
  vh_zus: [{ if: 'koal', t: 'darauf haben sich alle Partner verständigt' }, { if: '!koal', t: 'darauf hat sich die Fraktion festgelegt' }, 'das war uns besonders wichtig', 'darüber wurde lange verhandelt', 'das ist ein Kernanliegen', 'der Entwurf folgt rasch', 'die Ministerien legen bald Eckpunkte vor'],
  regel_zus: ['für ganz Wiborien', 'ohne neue Lasten für einzelne Branchen', 'das schafft Klarheit', 'das sind wir dem Land schuldig'],
  haushalt: [
    { if: 'kosten=="mehr"', t: [
      '[Die Vorhaben kosten Geld – wir finanzieren sie|Unsere Vorhaben kosten Geld – wir finanzieren sie|Das Programm kostet Geld – wir finanzieren es|Das kostet Geld – wir finanzieren es] [mit Augenmaß|solide|ohne neue Löcher im Haushalt|Schritt für Schritt|über mehrere Jahre] und [behalten die Schuldenregeln im Blick|halten die Schuldenregeln ein|prüfen jede Ausgabe|legen jedes Jahr Rechenschaft ab|sparen an anderer Stelle].',
      '[Das alles ist nicht umsonst|Billig wird das nicht|Wir wissen, dass das Geld kostet|Wir machen uns nichts vor – das kostet]: [Wir behalten die Schuldenregeln im Blick|Jede Ausgabe kommt auf den Prüfstand|Wir finanzieren solide|Wir setzen klare Prioritäten][ – <hh_zus>|, <hh_zus>].',
      '[Für die Finanzierung|Beim Geld|Für den Haushalt|Bei den Kosten] [gilt|versprechen wir|halten wir fest|bleibt es dabei]: [mit Augenmaß|nichts auf Pump, was sich nicht rechnet|Investitionen ja, Verschwendung nein|erst prüfen, dann ausgeben][; <hh_zus>| – <hh_zus>].',
      '[Mehr Ausgaben|Höhere Ausgaben|Zusätzliche Ausgaben] [nehmen wir bewusst in Kauf|sind der Preis dieser Vorhaben|gehören zur Wahrheit dazu], [doch|aber] [der Haushalt bleibt solide|wir sparen an anderer Stelle|die Schuldenregeln gelten weiter|jeder Euro wird geprüft].',
    ] },
    { if: 'kosten=="weniger"', t: [
      '[Die Vorhaben bringen|Unser Programm bringt|Unterm Strich bringen die Vorhaben] dem Staat [zusätzliche Einnahmen|mehr Geld|Spielraum im Haushalt], [die wir in die Zukunft des Landes stecken|das wir in Schulen und Netze stecken|mit dem wir Schulden abbauen|den wir für Investitionen nutzen].',
      '[Unterm Strich|Am Ende|Für den Haushalt] [nimmt der Staat mehr ein|bleibt mehr Geld in der Staatskasse|entsteht Spielraum] – [den nutzen wir für die Zukunft des Landes|das Geld fließt in Schulen, Netze und Sicherheit|wir bauen damit Schulden ab|wir sichern damit die Investitionen von morgen][, <hh_zus>|].',
      '[Die Mehreinnahmen|Das zusätzliche Geld|Die neuen Einnahmen] [stecken wir|investieren wir|verwenden wir] [in die Zukunft Wiboriens|in Bildung und Infrastruktur|in den Abbau der Schulden|in Schulen, Netze und Sicherheit][ – <hh_zus>|; <hh_zus>].',
      '[Die Staatskasse|Der Haushalt|Der Finanzminister] [profitiert|kann aufatmen|bekommt Luft]: [Die Vorhaben bringen mehr ein, als sie kosten|Unterm Strich bleibt ein Plus|Die Einnahmen steigen][, <hh_zus>| – <hh_zus>].',
    ] },
    { if: 'kosten=="neutral"', t: [
      '[Unterm Strich|Am Ende|Alles in allem] [belasten die Vorhaben den Haushalt kaum|bleibt der Haushalt im Lot|kostet das Programm den Staat wenig][ – <hh_zus>|, <hh_zus>|].',
      '[Für den Haushalt|Finanziell|Beim Geld] [bleibt die Rechnung ausgeglichen|ändert sich wenig|sind die Vorhaben nahezu neutral][ – <hh_zus>|; <hh_zus>].',
      '[Neue Schulden braucht es dafür nicht|Der Haushalt bleibt im Lot|Die Staatskasse wird kaum belastet|Große Summen sind dafür nicht nötig][; <hh_zus>| – <hh_zus>].',
      '[Viel Geld|Neues Geld|Zusätzliches Geld] [braucht dieses Programm nicht|kosten diese Vorhaben kaum|ist dafür kaum nötig] – [Ordnung und Regeln sind günstiger als Subventionen|wir setzen auf Regeln statt auf Geld|das schont den Haushalt].',
    ] },
  ],
  hh_zus: ['das sind wir den kommenden Generationen schuldig', 'der Finanzminister hat das letzte Wort', 'die Schuldenregeln gelten weiter', 'so bleibt Wiborien kreditwürdig', 'jede Ausgabe muss sich rechnen', { if: 'zwei', t: 'darauf achten beide Seiten' }, { if: '!zwei', t: 'darauf achtet das ganze Kabinett' }, 'das haben wir fest vereinbart', 'der Haushalt wird jedes Jahr überprüft', 'Solidität ist kein Selbstzweck, sondern Vorsorge'],
  chef_satz: [
    '{chef} [führt|leitet] [unsere Regierung|das Kabinett|die neue Regierung][ – <chef_zus>|].',
    '[An der Spitze des Kabinetts steht|Die Führung der Regierung übernimmt|Das Kabinett leitet] {chef}[, <chef_zus>|].',
    '[Die Regierungsführung liegt bei|Unsere Regierung wird geführt von] {chef}[ – <chef_zus>|].',
  ],
  chef_zus: [{ if: 'koal', t: ['mit voller Rückendeckung der Fraktionen', 'so haben es die Partner vereinbart'] }, { if: '!koal', t: ['mit voller Rückendeckung der Fraktion', 'so hat es die Partei beschlossen'] }, 'die Wahl im Parlament gilt als Formsache', 'gestützt auf eine klare Mehrheit'],
  schluss: [
    '[Unser Kompass|Unser Maßstab|Was uns leitet|Unsere Richtschnur][ für die kommenden Jahre| in dieser Regierung|]: <wert_{stil}>.',
    '[Daran wollen wir uns messen lassen|Darauf können sich die Menschen verlassen|Dafür stehen wir ein|Dafür arbeiten wir jeden Tag] – für <wert_{stil}>.',
    '[In einem Satz|Kurz gesagt|Auf den Punkt gebracht]: [Wir stehen für|Diese Regierung steht für|Dieser Vertrag steht für] <wert_{stil}>.',
  ],
};

/** Titel je Baustein (Stichwort am Anfang, Branche als „für …“ aus world.js SECTOR_PHRASE) */
const TITEL = {
  foerder: ['Förderprogramm', 'Hilfsprogramm', 'Gezielte Förderung', 'Investitionshilfe', 'Neues Förderprogramm', 'Stützungsprogramm'],
  steuer: ['Steuererleichterungen', 'Steuerentlastung', 'Niedrigere Abgaben', 'Steuerliche Entlastung', 'Steuerbonus'],
  dereg: ['Bürokratieentlastung', 'Schnellere Genehmigungen', 'Weniger Auflagen', 'Bürokratieabbau', 'Einfachere Verfahren'],
  abgabe: ['Sonderabgabe', 'Solidarabgabe', 'Krisenabgabe', 'Befristete Sonderabgabe'],
  regul: ['Strengere Regeln', 'Schärfere Aufsicht', 'Neue Auflagen', 'Strengere Regulierung', 'Mehr Kontrolle'],
  klima: ['Klimaschutzauflagen', 'Strengere Klimaregeln', 'Emissionsauflagen', 'Klimapflichten'],
  gruen: ['Grüne Investitionsoffensive', 'Klimainvestitionen', 'Zukunftsprogramm Klimaschutz', 'Investitionsoffensive Klimaschutz'],
};

const ENTWURF = {
  titel: Object.entries(TITEL).map(([k, a]) => ({ if: `baustein=="${k}"`, t: a.map((x) => `${x} {phrase}`) })),
  text: ['<anlass> <massnahme> [?50:<folge>]', '<anlass_massnahme> [?60:<folge>]'],
  wiborien: ['Wiborien', 'unser Land', 'die Wirtschaft in Wiborien', 'die Politik in Wiborien'],
  anlass: [
    '[Die Nachrichten über|Die Meldungen über|Die jüngsten Berichte über|Die Schlagzeilen über] {thema} [zeigen|machen deutlich|lassen erkennen], dass <wiborien> [handeln muss|nicht abwarten sollte|vorbereitet sein muss|jetzt eine Antwort braucht].',
    '[Die aktuelle Debatte über|Die Diskussion über|Der Streit über] {thema} [zeigt|macht deutlich|lässt erkennen], dass <wiborien> [handeln muss|nicht abwarten sollte|vorbereitet sein muss|jetzt eine Antwort braucht].',
    'Was die Nachrichten über {thema} [zeigen|berichten], [darf <wiborien> nicht kaltlassen|verlangt eine Antwort aus dem Parlament|ist ein Warnsignal auch für <wiborien>].',
    '[Die Lage rund um|Der Blick auf|Die Entwicklung rund um] {thema} [verlangt eine Antwort aus dem Parlament|ist ein Warnsignal auch für <wiborien>|duldet kein langes Abwarten].',
    '[Über {thema} wird gerade viel berichtet|Über {thema} berichten die Nachrichten ausführlich|Die Schlagzeilen drehen sich um {thema}] – <wiborien> [sollte vorbereitet sein|braucht eine eigene Antwort|darf nicht zuschauen].',
  ],
  massnahme: [
    { if: 'baustein=="foerder"', t: ['[Ein befristetes Programm|Ein gezieltes Programm|Eine Förderung|Ein Hilfspaket] soll die Betriebe {phrase} [stützen|über die schwierige Zeit bringen|stabilisieren] und [Arbeitsplätze sichern|Entlassungen verhindern|Investitionen halten].', '[Staatliche Hilfen|Fördermittel|Zuschüsse] {phrase} sollen [Investitionen sichern|Jobs halten|den Betrieben Luft verschaffen][ und <wirkung>|, <dauer>|].'] },
    { if: 'baustein=="steuer"', t: ['[Niedrigere Steuern|Steuerliche Entlastungen|Geringere Abgaben] {phrase} sollen [die Kosten dämpfen|Investitionen anregen|die Betriebe entlasten][ und <wirkung>|, <dauer>|].', '[Eine Steuerentlastung|Ein Steuerbonus] {phrase} soll [Luft für Investitionen schaffen|den Kostendruck mildern].'] },
    { if: 'baustein=="dereg"', t: ['[Schnellere Verfahren|Weniger Formulare|Kürzere Genehmigungszeiten] {phrase} sollen [Investitionen beschleunigen|Kosten sparen|Projekte schneller möglich machen][ und <wirkung>|, <dauer>|].', '[Ein Abbau unnötiger Auflagen|Eine Entlastung von Bürokratie] {phrase} soll [Zeit und Geld sparen|neue Projekte beschleunigen].'] },
    { if: 'baustein=="abgabe"', t: ['[Eine befristete Sonderabgabe|Eine Solidarabgabe] {phrase} soll [außergewöhnliche Gewinne abschöpfen|einen Beitrag zum Gemeinwohl sichern|die Staatskasse entlasten].', '[Wer gerade glänzend verdient|Wer ungewöhnlich gut verdient], soll [einen Teil abgeben|mehr beitragen] – mit einer Sonderabgabe {phrase}.'] },
    { if: 'baustein=="regul"', t: ['[Strengere Regeln|Klare Auflagen|Verbindliche Standards] {phrase} sollen [Missstände verhindern|Verbraucher schützen|Vertrauen zurückbringen][, <dauer>|].', '[Mehr Kontrolle|Neue Prüfpflichten|Regelmäßige Prüfungen] {phrase} sollen [Lücken schließen|Missbrauch verhindern|schwarze Schafe aufspüren][, <dauer>| – <regel_ziel>].'] },
    { if: 'baustein=="klima"', t: ['[Klare Klimaauflagen|Strengere Umweltregeln|Verbindliche Klimapflichten] {phrase} sollen [Schäden begrenzen|Emissionen senken|vorsorgen, bevor es teuer wird][, <dauer>|].', '[Feste Grenzwerte|Verbindliche Ziele|Klare Fristen] {phrase} sollen [den Ausstoß senken|die Umwelt schützen|Planungssicherheit schaffen][ – <regel_ziel>|].'] },
    { if: 'baustein=="gruen"', t: ['[Gezielte Investitionen|Staatliche Mittel|Öffentliche Gelder] {phrase} sollen [saubere Technik voranbringen|den Umbau beschleunigen|neue Arbeitsplätze schaffen][ und <wirkung>|, <dauer>|].', '[Mit öffentlichem Geld|Mit einer grünen Offensive] {phrase} soll [der klimafreundliche Umbau|die saubere Produktion] schneller vorankommen.'] },
  ],
  anlass_massnahme: [
    '[Wegen der Nachrichten über|Mit Blick auf|Angesichts der Berichte über|Nach den Meldungen über] {thema} [schlagen wir vor|liegt jetzt ein Vorschlag auf dem Tisch|bringt die Fraktion ein|fordert der Entwurf]: <massnahme_kurz> {phrase}[, <dauer>| – <ziel2>|].',
    '[Unser Vorschlag|Der Entwurf sieht vor|Der Kern des Vorschlags]: <massnahme_kurz> {phrase} – [die Antwort auf|eine Reaktion auf|unsere Antwort auf|das Gegenmittel gegen] {thema}[, <dauer>|].',
  ],
  massnahme_kurz: [
    { if: 'baustein=="foerder"', t: ['[ein Förderprogramm|gezielte Hilfen|staatliche Zuschüsse]'] },
    { if: 'baustein=="steuer"', t: ['[spürbare Steuerentlastungen|niedrigere Abgaben|ein Steuerbonus]'] },
    { if: 'baustein=="dereg"', t: ['[schnellere Genehmigungen|weniger Bürokratie|einfachere Verfahren]'] },
    { if: 'baustein=="abgabe"', t: ['[eine Sonderabgabe|eine Solidarabgabe|eine Abgabe auf Sondergewinne]'] },
    { if: 'baustein=="regul"', t: ['[strengere Regeln|eine schärfere Aufsicht|neue Prüfpflichten]'] },
    { if: 'baustein=="klima"', t: ['[verbindliche Klimaauflagen|strengere Umweltregeln|feste Grenzwerte]'] },
    { if: 'baustein=="gruen"', t: ['[eine grüne Investitionsoffensive|gezielte Klimainvestitionen|ein Zukunftsprogramm]'] },
  ],
  folge: [
    { if: 'kosten=="kostet"', t: [
      '[Das kostet den Staat Geld|Das belastet den Haushalt|Das Programm hat seinen Preis|Das bindet Mittel im Haushalt], [ist aber gut angelegt|zahlt sich aber aus|lohnt sich aber auf Dauer|ist aber billiger als Abwarten][ – <ziel2>|].',
      '[Billig ist das nicht|Umsonst gibt es das nicht|Ganz ohne Kosten geht es nicht|Natürlich kostet das Geld|Die Rechnung zahlt der Haushalt], [doch Abwarten wäre teurer|aber Nichtstun käme teurer|aber jeder Euro bleibt im Land|doch die Mittel sind befristet|aber das Geld ist gut investiert|doch die Ausgaben sind vorab beziffert|aber jede Ausgabe wird offengelegt].',
      '[Die Mittel|Die Gelder|Die Zuschüsse] [sollen befristet fließen|werden jährlich überprüft|kommen aus dem laufenden Haushalt|gehen nur an Betriebe mit klarem Plan][, damit <ziel>| – <ziel2>].',
    ] },
    { if: 'kosten=="bringt"', t: [
      '[Dem Staat bringt das|Für die Staatskasse bedeutet das|Unterm Strich bringt das] [zusätzliche Einnahmen|mehr Geld in der Kasse|ein Plus][, <einnahmen_zus>| – <einnahmen_zus>].',
      '[Die Einnahmen|Das zusätzliche Geld|Die Mittel] [sollen|können] [in Schulen und Netze fließen|Schulden abbauen|den Haushalt stärken|Entlastungen an anderer Stelle bezahlen].',
      '[Die Abgabe|Die Regel|Die Sonderlast] [ist befristet|wird jährlich überprüft|trifft nur Ausnahmegewinne][ – <einnahmen_zus>|, <einnahmen_zus>].',
    ] },
    { if: 'kosten=="neutral"', t: [
      '[Das belastet den Haushalt kaum|Die Staatskasse wird dafür kaum belastet|Für den Haushalt ist das nahezu neutral|Im Haushalt fällt das kaum ins Gewicht] – [es geht um Regeln, nicht um Subventionen|entscheidend sind klare Vorgaben|wichtig ist der Wille, es umzusetzen|gebraucht werden vor allem klare Zuständigkeiten|<ziel2>].',
      '[Geld kostet das kaum|Neue Schulden braucht es dafür nicht|Große Summen sind dafür nicht nötig|Teuer wird das nicht], [es geht um Regeln, nicht um Subventionen|entscheidend sind klare Vorgaben|wichtig ist der Wille, es umzusetzen|gefragt ist vor allem die Verwaltung].',
      '[Der Aufwand|Der Verwaltungsaufwand|Die Umsetzung] [bleibt überschaubar|ist gering|hält sich in Grenzen][ – <ziel2>|, die Wirkung dagegen ist spürbar|, der Nutzen dagegen ist groß].',
    ] },
  ],
  wirkung: ['Wiborien wettbewerbsfähig halten', 'die Region stärken', 'Vertrauen schaffen', 'den Standort sichern'],
  dauer: ['zunächst befristet', 'befristet auf wenige Jahre', 'mit einer Überprüfung nach zwei Jahren', 'so schnell wie möglich'],
  regel_ziel: ['zum Schutz der Kundschaft', 'damit sich so etwas nicht wiederholt', 'für fairen Wettbewerb', 'im Interesse aller'],
  ziel2: ['entscheidend ist die schnelle Wirkung', 'das Ziel ist Verlässlichkeit für die Betriebe', 'Wiborien soll nicht ins Hintertreffen geraten', 'die Betriebe brauchen Planungssicherheit', 'gemessen wird am Ergebnis'],
  ziel: ['damit Wiborien nicht ins Hintertreffen gerät', 'damit die Betriebe planen können', 'damit Arbeitsplätze sicher bleiben', 'damit das Land vorbereitet ist', 'so lautet das Ziel des Entwurfs', 'damit die Maßnahme schnell wirkt'],
  einnahmen_zus: ['ohne die breite Masse zu belasten', 'die Last tragen die Starken', 'das Geld bleibt im Land', 'gerecht verteilt'],
};

const SEK = Object.entries(SECTORS);
const THEMEN = { foerder: 'Stellenabbau und schwache Aufträge', steuer: 'hohe Energie- und Lohnpreise', dereg: 'langsame Genehmigungen', abgabe: 'Rekordgewinne in einzelnen Branchen', regul: 'Missstände und Skandale', klima: 'Umweltschäden und Wetterextreme', gruen: 'Pläne für mehr saubere Energie' };
const KOSTEN = { foerder: 'kostet', steuer: 'kostet', dereg: 'neutral', abgabe: 'bringt', regul: 'neutral', klima: 'neutral', gruen: 'kostet' };

export const REGIERUNG = {
  /** Daten: {parteien[Kürzel], sitze?, gesamt, vorhaben[{titel, gewinner[Branchen], verlierer[Branchen]}], kosten: 'mehr'|'weniger'|'neutral', chef?} */
  'polKoalition.vertrag': {
    llm: 'polKoalition', label: 'Koalition: Koalitionsvertrag', len: [120, 900],
    check: { facts: factsAll },
    vars(d) {
      const vs = (d.vorhaben ?? []).slice(0, 4).map(vorhaben).filter(Boolean);
      const ps = d.parteien ?? [];
      return { pn: pListe(ps), koal: ps.length > 1, zwei: ps.length === 2, stil: stilVon(ps[0]), v0: vs[0] ?? null, v1: vs[1] ?? null, v2: vs[2] ?? null, v3: vs[3] ?? null,
        kosten: ['mehr', 'weniger'].includes(d.kosten) ? d.kosten : 'neutral', sitze: Number(d.sitze) > 0 ? d.sitze : null, gesamt: d.gesamt ?? 200, chef: d.chef || null };
    },
    rules: VERTRAG,
    beispiel(i) {
      const d = dice(i, 'vertrag');
      const ps = d.some(NPC_PARTIES, d.int(1, 3)).map((p) => p.short);
      const bs = d.some(BILLS, d.int(0, 4));
      const sec = (b, sgn) => Object.entries(b.effects ?? {}).filter(([, v]) => Math.sign(v) === sgn).slice(0, 3).map(([k]) => SECTORS[k]?.name ?? k);
      const kost = bs.reduce((a, b) => a + (b.cost ?? 0), 0);
      const p = person({ pick: (l) => d.one(l), chance: (x) => d.r() < x }, 'chef');
      return { parteien: ps, sitze: d.r() < 0.85 ? d.int(101, 140) : null, gesamt: 200, vorhaben: bs.map((b) => ({ titel: b.title, gewinner: sec(b, 1), verlierer: sec(b, -1) })),
        kosten: kost > 0.05 ? 'mehr' : kost < -0.05 ? 'weniger' : 'neutral', chef: d.r() < 0.9 ? p.name : null };
    },
  },
  /** Daten: {baustein (BILL_TEMPLATES), branche (Schlüssel), phrase („für die Energiewirtschaft“), thema, kosten: 'kostet'|'bringt'|'neutral'} */
  'polVorlage.entwurf': {
    llm: 'polVorlage', label: 'Gesetzesvorschlag aus den Nachrichten (Titel, Begründung)', len: [60, 330], titleMax: 80,
    check: { facts: factsAll, noDigits: true },
    vars(d) { return { phrase: d.phrase ?? SECTOR_PHRASE[d.branche] ?? 'für die Wirtschaft', thema: d.thema ?? 'die aktuelle Lage' }; },
    rules: ENTWURF,
    beispiel(i) {
      const d = dice(i, 'vorlage');
      const b = d.one(Object.keys(TITEL));
      const [k] = d.one(SEK);
      return { baustein: b, branche: k, phrase: SECTOR_PHRASE[k], thema: THEMEN[b], kosten: KOSTEN[b] };
    },
  },
};
