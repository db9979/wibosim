// Gebiet D – Texte der Firma (Paket 4 „Firmentexte“, firmtexte.js): Brief an die Aktionäre (Geschäftsjahr),
// Quartalsausblick (Chancen und Risiken), Personalmeldungen, Krisenerklärungen, Produktstart, Fragen der Analysten mit
// Antworten des Vorstands, Rede zur Hauptversammlung. Ohne Spielwirkung.
//
// Begriffe wie in der Anzeige (firmzahl.js): „Umsatz laut Bericht“, „Ergebnis (berichtet)“, „bereinigt“,
// „Sondereffekte“, „Mitarbeitende“ (Stufe 4: aus der Buchhaltung). Alle Zahlen stehen schon formatiert in den Daten
// (Mio. €, Tsd. €, Prozent, Köpfe) – der Bestand rechnet nicht, er wählt nur Worte. Namen von Personen sind erfundene
// Figuren des Spiels; der Gründer (Spielername) kommt nie vor.
import { firmaN, branche, sektorName, sorgeN, REGION_ORT, beruf } from './branchen.js';
import { dice, firmaMitBranche, personName, mio, sMio, quartal, vorQuartal } from './beispiele.js';
import { ANALYSEHAEUSER } from './branchen.js';
import { ADVICE } from './gemeinsam.js';
import { fnv } from '../../engine.js';

const facts = (d) => JSON.stringify(d);
const de0 = (n) => Math.round(n).toLocaleString('de-DE');
const pct1 = (x) => x.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** wechselnde Wendung für die Firma in der Wir-Form */
const WIR = ['unser Haus', 'die Firma', 'unser Unternehmen', '{f|nom}'];   // als Regel <wir>

/**
 * Geschäft einer Firma bleibt dasselbe: Arbeitsort/Geschäftsbereich, Kundschaft, Stolz, Stoff, Markt und Leute werden je Firma
 * fest aus der Liste der Branche gewählt (Startwert: Firmenname) – eine Firma spricht nicht in einer Antwort vom
 * Rechenzentrum, in der nächsten von der Platinenfertigung und dann vom Entwicklerbüro. n Einträge je Firma (Stoff, Markt:
 * einer; Geschäftsbereich, Kundschaft, Stolz, Nutzen, Leute: zwei).
 */
export const FEST_N = { ort: 2, stoff: 1, markt: 1, kunden: 2, stolz: 2, nutzen: 2, leute: 2 };
export function festFuer(list, name, key, n = FEST_N[key] ?? 1) {
  const L = list ?? [];
  if (L.length <= n) return L;
  const s = fnv(`fest|${name}|${key}`);
  const a = s % L.length;
  const out = [L[a]];
  if (n > 1) out.push(L[(a + 1 + (Math.floor(s / L.length) % (L.length - 1))) % L.length]);
  return out;
}
/** Auswahl aus dem festen Teil der Branchenliste dieser Firma (siehe festFuer) */
const fp = (h, d, list, key) => h.pick(festFuer(list, d.firma ?? '', key), key);

/** Firmenname höchstens einmal je Text (Vorstand, Brief, Rede, Mitteilungen): def.einmal, umgesetzt in index.js (einmalNennen) */
const einmal = (d) => d?.firma;

// ==================================================================== Chancen und Risiken (Quartalsausblick)
/** Satzteile je Chance bzw. Risiko: {n} ist die Zahl aus den Daten (schon formatiert) */
const CHANCE = {
  projekte: ['{n} laufende Projekte, die auf den Markt zielen', 'die {n} Projekte in der Entwicklung', 'eine Pipeline mit {n} Projekten'],
  projekt1: ['das laufende Projekt in der Entwicklung', 'ein Projekt kurz vor dem nächsten Schritt', 'unser Projekt in der Pipeline'],
  anlauf: ['{n} Produkte im Anlauf, die erst noch ihre volle Wirkung entfalten', 'die {n} jungen Produkte, die gerade Kundschaft gewinnen', '{n} neue Produkte am Markt'],
  anlauf1: ['ein junges Produkt, das gerade Kundschaft gewinnt', 'das neue Produkt im Anlauf', 'ein Produkt, das erst noch wächst'],
  marke: ['eine starke Marke mit dem Wert {n}', 'das Ansehen der Marke (Wert {n})', 'die Marke, die mit {n} Punkten gut dasteht'],
  auftraege: ['{n} offene Ausschreibungen', 'die {n} Ausschreibungen, an denen wir teilnehmen können', 'neue Aufträge aus {n} Ausschreibungen'],
  kasse: ['eine Reserve aus Kasse und Kreditlinie von {n}', 'finanzieller Spielraum von {n}', 'die Liquiditätsreserve von {n}'],
  patente: ['{n} eigene Patente', 'unsere {n} Patente', 'Lizenzen aus {n} Patenten'],
};
const RISIKO = {
  knapp: ['eine knappe Liquidität (Reserve für etwa {n} Handelstage)', 'die dünne Reserve, die nur etwa {n} Handelstage trägt', 'Kasse und Kreditlinie, die nur noch für rund {n} Handelstage reichen'],
  luecke: ['die überzogene Kreditlinie (Lücke {n})', 'eine Liquiditätslücke von {n}', 'die Überziehung der Kreditlinie um {n}'],
  krise: ['die offene Krise „{n}“', 'die Krise „{n}“, über die der Vorstand noch entscheidet', 'die Folgen der Krise „{n}“'],
  tarif: ['die laufende Tarifrunde mit einer Forderung von {n} %', 'die Lohnforderung von {n} %', 'die Tarifverhandlung (Forderung {n} %)'],
  kunde: ['die Abhängigkeit vom größten Kunden ({n} % des Umsatzes)', 'ein Großkunde mit {n} % Anteil am Umsatz', 'das Klumpenrisiko bei einem Kunden mit {n} % des Umsatzes'],
  verschuldung: ['die Verschuldung beim {n}-fachen des operativen Ergebnisses', 'Nettoschulden in Höhe des {n}-fachen EBITDA', 'der Schuldenstand (das {n}-fache des EBITDA)'],
  rueckgang: ['{n} Produkte im Rückgang', 'die {n} älteren Produkte, deren Absatz sinkt', '{n} auslaufende Produkte'],
  rueckgang1: ['ein Produkt im Rückgang', 'das ältere Produkt, dessen Absatz sinkt', 'ein auslaufendes Produkt'],
  stimmung: ['die gedrückte Stimmung in der Belegschaft (Wert {n})', 'eine Belegschaft in schlechter Laune (Stimmung {n})', 'die Stimmung im Betrieb, die bei {n} Punkten liegt'],
};
const teile = (list, bank, h, key) => (list ?? []).filter((x) => bank[x.k]).slice(0, 3).map((x, i) => h.pick(bank[x.k], `${key}${i}`).replace('{n}', String(x.n ?? '')));

// ==================================================================== Analystenfragen: Themen
const THEMEN = ['zahlen', 'umsatz', 'sonder', 'verschuldung', 'personal'];

export const FIRMTEXTE = {
  // ==================================================================== 1. Brief an die Aktionäre (Geschäftsjahr)
  /**
   * Daten: {firma, branche, jahr, notiert, quartale (1–4), umsatz, ergebnis (Betrag ohne Vorzeichen), verlust,
   * bereinigt (ohne Vorzeichen), bereinigtVerlust, sonder (mit Vorzeichen) | null, umsatzVor | null, umsatzPlus,
   * mitarbeiter („1.234“), standorte, produkte, koepfe, dividende („0,45 €“) | null}
   */
  firmaktionaersbrief: {
    einmal, einmalWir: true, einmalAbstand: 3,   // langer Text: voller Name höchstens einmal je drei Sätze
    label: 'Brief an die Aktionäre (Geschäftsjahr)', len: [260, 1400],
    check: { facts, forbid: ADVICE },
    vars(d, h) {
      const b = branche(d.branche);
      const q = Math.max(1, Math.min(4, Number(d.quartale) || 4));
      return {
        f: firmaN(d.firma), stolz: fp(h, d, b.stolz, 'stolz'), kunden: fp(h, d, b.kunden, 'kunden'), ort: fp(h, d, b.ort, 'ort'), sorge: sorgeN(h.pick(b.sorge, 'sorge')), sektor: sektorName(d.branche),
        notiert: !!d.notiert, voll: q === 4, teil: q < 4, q, verlust: !!d.verlust, gewinn: !d.verlust, bVerlust: !!d.bereinigtVerlust, bGewinn: !d.bereinigtVerlust,
        hatSonder: !!d.sonder, hatVor: !!d.umsatzVor, plus: !!d.umsatzPlus, minus: !d.umsatzPlus, hatDiv: !!d.dividende, hatProd: Number(d.produkte) > 0, hatKoepfe: Number(d.koepfe) > 0,
        standorte: Math.max(1, Number(d.standorte) || 1), produkte: Number(d.produkte) || 0, koepfe: Number(d.koepfe) || 0,
      };
    },
    rules: {
      text: [
        '<anrede> <jahr> <zusammen> [?hatVor:<vergleich>] <betrieb> [?hatDiv:<div>] <ausblick> <dank>',
        '<anrede> <jahr> <betrieb> <zusammen> [?hatDiv:<div>] <ausblick>',
        '<jahr> <zusammen> [?hatVor:<vergleich>] <betrieb> <ausblick> <dank>',
        '<anrede> <jahr> [?hatVor:<vergleich>] <zusammen> <betrieb> [?hatDiv:<div>] <dank>',
      ],
      leser: [{ if: 'notiert', t: ['Aktionärinnen und Aktionäre', 'Anteilseignerinnen und Anteilseigner'] }, { if: '!notiert', t: ['Mitgründerinnen und Mitgründer', 'Gründergruppe'] }],
      anrede: [
        { if: 'notiert', t: [
          '[Liebe|Sehr geehrte] Aktionärinnen und Aktionäre {f|gen}, [das Geschäftsjahr {jahr} liegt hinter uns|wir blicken auf das Geschäftsjahr {jahr} zurück|hier ist unser Bericht über das Geschäftsjahr {jahr}][ – Zeit für eine ehrliche Bilanz| – mit allen Zahlen, wie sie berichtet wurden|].',
          '[An alle, die an {f|dat} beteiligt sind|An unsere Anteilseignerinnen und Anteilseigner|An die Eigentümer {f|gen}]: [Das Geschäftsjahr {jahr} {f|gen} ist abgeschlossen|Der Vorstand legt Rechenschaft über das Geschäftsjahr {jahr} ab|So lief das Geschäftsjahr {jahr}].',
          '[Ein Jahr|Vier Quartale|Ein volles Geschäftsjahr|Das Jahr {jahr}] [in wenigen Absätzen|auf einer Seite|im Rückblick]: [Der Vorstand {f|gen} schreibt an seine Aktionärinnen und Aktionäre|So berichtet der Vorstand {f|gen} an die Aktionäre|Hier der Jahresbrief {f|gen}].',
        ] },
        { if: '!notiert', t: [
          '[Liebe|Werte] Mitgründerinnen und Mitgründer, [das Geschäftsjahr {jahr} {f|gen} ist abgeschlossen|hier kommt unser Rückblick auf das Geschäftsjahr {jahr}|wir ziehen Bilanz über das Geschäftsjahr {jahr} {f|gen}][ – noch ohne Börse, aber mit klaren Zahlen| – geschrieben für die Gründergruppe|].',
          '[An die Gründergruppe {f|gen}|An alle, die {f|akk} gegründet haben|Für euch in der Gründergruppe {f|gen}]: [So lief das Geschäftsjahr {jahr}|Das ist unser Jahresbrief zum Geschäftsjahr {jahr}|Das Geschäftsjahr {jahr} in Zahlen und Worten].',
          '[Ein Jahr|Das Geschäftsjahr {jahr}|Unser Jahr {jahr}] [im Rückblick|in wenigen Absätzen|kurz zusammengefasst]: [Der Vorstand {f|gen} berichtet an die Gründergruppe|So sieht der Vorstand {f|gen} das Jahr|Hier der Jahresbrief {f|gen} für die Gründergruppe].',
        ] },
      ],
      zeit: [{ if: 'voll', t: ['im Geschäftsjahr {jahr}', 'über das ganze Geschäftsjahr {jahr}', 'in den vier Quartalen des Jahres {jahr}'] }, { if: 'teil', t: ['in den ersten {q} Quartalen seit dem Start', 'im Geschäftsjahr {jahr} ({q} Quartale mit Bericht)', 'in den {q} berichteten Quartalen des Jahres {jahr}'] }],
      wir: WIR,
      erg: [{ if: 'gewinn', t: ['ein Ergebnis (berichtet) von {ergebnis}', 'ein berichtetes Ergebnis von {ergebnis}'] }, { if: 'verlust', t: ['ein Verlust (berichtet) von {ergebnis}', 'ein berichteter Verlust von {ergebnis}'] }],
      jahr: [
        '<zeit> [erzielte {f|nom} einen Umsatz laut Bericht von {umsatz}|kam {f|nom} auf einen Umsatz laut Bericht von {umsatz}]; [dabei blieb|am Ende stand|daraus wurde] <erg>.',
        '[Der Umsatz laut Bericht|Unser Umsatz laut Bericht|Der berichtete Umsatz {f|gen}] [summierte sich|belief sich|lag] <zeit> auf {umsatz}[ – getragen von {kunden|datpl}| – vor allem bei {kunden|datpl}|], und <erg> [steht in den Büchern|ist das Ergebnis des Jahres|bleibt unter dem Strich].',
        '{umsatz} Umsatz laut Bericht und <erg>: [Das ist die Bilanz|So sieht die Rechnung|Das sind die Eckdaten] {f|gen} <zeit>.',
        '[Unterm Strich|Im Ganzen|Zusammengerechnet] [hat|weist] {f|nom} <zeit> [einen Umsatz laut Bericht von {umsatz}|{umsatz} Umsatz laut Bericht] [erzielt|aus]; [daraus wurde|geblieben ist|übrig blieb] <erg>.',
      ],
      zusammen: [
        { if: 'bGewinn & hatSonder', t: [
          '[Bereinigt um Sondereffekte|Ohne Sondereffekte gerechnet|Aus dem laufenden Geschäft heraus] [verdiente <wir>|kamen wir auf|erwirtschafteten wir] {bereinigt}; die Sondereffekte [summierten sich auf|machten|betrugen] {sonder}[ – diesen Teil trennen wir bewusst vom Geschäft {ort}| – sie gehören nicht zum Kern {f|gen}| – mit dem Geschäft für {kunden|akk} haben sie wenig zu tun|].',
          '[Die Sondereffekte|Einmalige Posten|Die Einmaleffekte des Jahres] {f|gen} [machten zusammen {sonder} aus|summierten sich auf {sonder}|lagen bei {sonder}]; bereinigt [bleiben|standen|ergeben sich] {bereinigt}[ aus dem laufenden Betrieb| aus der Arbeit {ort}| aus dem Grundgeschäft in der Branche {sektor}].',
          '[Sondereffekte von {sonder}|Einmalige Posten in Höhe von {sonder}] [stecken im berichteten Ergebnis|sind darin enthalten|gehören zu dieser Zahl]; [das Grundgeschäft {ort}|das Geschäft mit {kunden|datpl}|der Betrieb {f|gen}] [brachte bereinigt {bereinigt}|steht bereinigt für {bereinigt}].',
        ] },
        { if: 'bGewinn & !hatSonder', t: [
          '[Sondereffekte spielten kaum eine Rolle|Nennenswerte Sondereffekte gab es nicht|Einmalige Posten fielen kaum ins Gewicht][ bei {f|dat}| im Jahr {jahr}|]: Bereinigt [steht|bleibt|ergibt sich] {bereinigt}[ – fast genau das berichtete Ergebnis| – das Jahr ist damit gut vergleichbar| – verdient {ort}| – verdient mit {kunden|datpl}].',
          'Bereinigt [lag|stand] das Ergebnis {f|gen} bei {bereinigt}[, und weil Sondereffekte kaum ins Gewicht fielen, ist das die Zahl, die zählt|; Sondereffekte spielten kaum eine Rolle|; das Geschäft mit {kunden|datpl} trug den größten Teil| – das ist die Arbeit {ort}].',
          '[Ohne große Einmalposten|Frei von nennenswerten Sondereffekten|Ganz ohne Sonderposten von Gewicht] [kam|steht] {f|nom} bereinigt auf {bereinigt}[ – {stolz} zahlt sich aus| – getragen von {kunden|datpl}| – verdient {ort}|].',
        ] },
        { if: 'bVerlust & hatSonder', t: [
          '[Auch bereinigt|Selbst ohne Sondereffekte|Aus dem laufenden Geschäft heraus] [blieb {f|dat} ein Verlust von {bereinigt}|stand bei {f|dat} ein Verlust von {bereinigt}|fehlten {f|dat} {bereinigt}]; die Sondereffekte [lagen bei|summierten sich auf] {sonder}[ – das beschönigen wir nicht| – auch wegen {sorge|gen}|].',
          '[Die Sondereffekte|Die einmaligen Posten] {f|gen} [machten {sonder} aus|summierten sich auf {sonder}], [und auch bereinigt|doch auch ohne sie] [steht ein Verlust von {bereinigt}|bleibt ein Verlust von {bereinigt}][ – daran arbeitet die Mannschaft| – {sorge|nom} {sorge|num:hat:haben} uns belastet|].',
        ] },
        { if: 'bVerlust & !hatSonder', t: [
          'Bereinigt [steht|bleibt] bei {f|dat} ein Verlust von {bereinigt}[; Sondereffekte spielten kaum eine Rolle| – das Grundgeschäft trägt sich noch nicht| – auch wegen {sorge|gen}| – {ort} muss mehr hängen bleiben].',
          '[Ohne nennenswerte Sondereffekte|Auch ohne einmalige Posten] [bleibt {f|dat} bereinigt ein Verlust von {bereinigt}|fehlen {f|dat} bereinigt {bereinigt}][ – das ist die ehrliche Zahl| – das Geschäft mit {kunden|datpl} reicht noch nicht| – {sorge|nom} {sorge|num:wiegt:wiegen} schwer|].',
        ] },
      ],
      vergleich: [
        { if: 'plus', t: ['[Im Jahr davor|Ein Jahr zuvor|Im Vorjahr] [standen bei {f|dat}|waren es bei {f|dat}] {umsatzVor} Umsatz laut Bericht[ – wir sind also gewachsen|; der Zuwachs kommt von {kunden|datpl}| – die Mannschaft hat zugelegt].', '[Gegenüber dem Vorjahr mit {umsatzVor}|Nach {umsatzVor} im Vorjahr] [ist der Umsatz laut Bericht {f|gen} gestiegen|hat {f|nom} beim Umsatz zugelegt][, und darauf ist die Belegschaft stolz| – {kunden} haben mehr abgenommen|].'] },
        { if: 'minus', t: ['[Im Jahr davor|Ein Jahr zuvor|Im Vorjahr] [standen bei {f|dat}|waren es bei {f|dat}] noch {umsatzVor} Umsatz laut Bericht[ – das Geschäft ist also geschrumpft|; auch wegen {sorge|gen}| – {kunden} haben weniger bestellt].', '[Gegenüber dem Vorjahr mit {umsatzVor}|Nach {umsatzVor} im Vorjahr] [ging der Umsatz laut Bericht {f|gen} zurück|hat {f|nom} beim Umsatz verloren][ – das nehmen wir ernst|; ein Grund {sorge|num:ist:sind} {sorge|nom}| – {kunden} hielten sich zurück].'] },
      ],
      betrieb: [
        '[Zum Jahresende|Heute|Am Ende des Jahres] [arbeiten|zählen wir] {mitarbeiter} Mitarbeitende [an {standorte|stueck:Standort:Standorten:einem}|bei {f|dat}][?hatProd:, und {produkte|stueck:Produkt:Produkte:ein} {produkte|num:steht:stehen} am Markt][ – viele davon {ort}|].',
        '{f|nom} [beschäftigt|zählt] {mitarbeiter} Mitarbeitende[ {ort} und in der Verwaltung|][?hatKoepfe:; im Vorstand {koepfe|num:arbeitet:arbeiten} {koepfe|stueck:Schlüsselperson:Schlüsselpersonen:eine} mit][?hatProd: – und {produkte|stueck:Produkt:Produkte:ein} {produkte|num:trägt:tragen} den Umsatz].',
        '[Die Belegschaft|Das Team|Die Mannschaft] {f|gen} [umfasst|zählt] {mitarbeiter} Menschen an {standorte|stueck:Standort:Standorten:einem}[; sie stehen für {stolz}| – ihnen gehört dieser Brief zur Hälfte| – sie arbeiten für {kunden|akk}].',
      ],
      div: [
        '[Für das Jahr|Für dieses Geschäftsjahr|Als Anteil am Ergebnis] [zahlte {f|nom}|schüttete {f|nom}] eine Dividende von {dividende} je Aktie [an Sie|an die Aktionäre|] [aus|][ – verdient {ort}| – aus dem Geschäft mit {kunden|datpl}|].',
        '[Die Ausschüttung|Die Dividende] {f|gen} [betrug|erreichte] [im Jahr {jahr}|über das Jahr] {dividende} je Aktie[ – so lassen wir Sie am Ergebnis teilhaben| – Ihr Anteil an der Arbeit {ort}| – auch ein Dank für Ihre Geduld|].',
        '{dividende} je Aktie [haben wir|hat {f|nom}] [ausgeschüttet|als Dividende gezahlt][ – Ihr Anteil am Erfolg| – das ist der Lohn für Ihre Treue|].',
      ],
      ausblick: [
        '[Für das neue Jahr|Für die kommenden Quartale|Nach vorn] [setzt {f|nom} weiter auf|konzentrieren wir uns auf|bleiben wir bei] {stolz}[ und auf die Arbeit für {kunden|akk}|, gerade in der Branche {sektor}| {ort}|]; [eine Prognose für den Kurs geben wir nicht|Versprechen zum Aktienkurs machen wir keine|Zahlen für das neue Jahr nennen wir erst mit den Berichten].',
        '[Wachsam bleiben wir bei {sorge|dat}|Im Blick behalten wir {sorge|akk}|Sorgen {sorge|num:macht:machen} uns {sorge|nom}][, doch <wir> ist [gut aufgestellt|vorbereitet|nicht unvorbereitet]|; dazu berichtet {f|nom} in jedem Quartal| – gerade für {kunden|akk} zählt das].',
        '[Was das neue Jahr {f|dat} bringt|Wie das Geschäft {f|gen} weiterläuft|Wohin die Reise {f|gen} geht], [zeigen die nächsten Quartalsberichte|berichten wir Quartal für Quartal|lesen Sie in unseren Berichten][ – mit derselben Offenheit wie hier|; Kursprognosen gehören nicht dazu| – die Teams {ort} sind bereit| – {stolz} bleibt dabei der Kern| – auch für {kunden|akk} ist das wichtig| – in der Branche {sektor} wie bisher|; Versprechen zum Kurs gehören nicht dazu, {stolz} schon].',
        '[Im neuen Geschäftsjahr|Ab dem nächsten Quartal|In den kommenden Monaten] [zählt für {f|akk} vor allem|steht bei {f|dat} im Mittelpunkt|bleibt für {f|akk} entscheidend] {stolz}[ – mit Blick auf {kunden|akk}| – auch {ort}|]; [den Kurs der Aktie kommentieren wir nicht|eine Kursprognose gehört nicht in diesen Brief|über den Aktienkurs sprechen wir nicht].',
        '[Unsere Aufgabe für das neue Jahr|Der Auftrag für die nächsten Quartale|Was jetzt zählt,] [ist klar|steht fest]: [{kunden} gut beliefern|das Geschäft {ort} stärken|in der Branche {sektor} bestehen][ und {sorge|akk} im Blick behalten| – Zahlen dazu folgen mit jedem Bericht|]; [Kursversprechen machen wir keine|Prognosen zum Kurs gibt es nicht].',
      ],
      dank: [
        '[Danke an alle {ort}|Unser Dank gilt allen {ort}|Ein Dank geht an die Teams {ort}][ und an Sie, die <leser>, für Ihr Vertrauen in {f|akk}| – ohne sie stünden hier andere Zahlen {f|gen}| – sie haben {f|akk} durch das Jahr getragen].',
        '[Wir danken {kunden|datpl} und allen Mitarbeitenden|Herzlichen Dank an {kunden|akk} und an alle Mitarbeitenden|Unser Dank gilt {kunden|datpl} und der Belegschaft] {f|gen}[ für ein Jahr mit viel Einsatz|; Sie, die <leser>, begleiten uns dabei| – auch {ort} wurde viel geleistet].',
        '[Zum Schluss ein Dank|Am Ende steht ein Dank|Bleibt ein Dank]: [an die Teams {ort}|an alle Mitarbeitenden|an die Belegschaft {f|gen}][ – und an {kunden|akk}, die uns die Treue gehalten haben| – und an Sie, die <leser>| – sie stehen für {stolz}| – {sorge} {sorge|num:hat:haben} ihnen viel abverlangt].',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'jahr');
      const um = d.int(20, 1800) * 1e5, erg = Math.round((um * d.int(-6, 12)) / 100 / 1e5) * 1e5 || 1e5, sp = d.r() < 0.3 ? 0 : Math.round((um * d.int(-3, 2)) / 100 / 1e5) * 1e5;
      const ber = erg - sp;
      return {
        ...firmaMitBranche(d), jahr: String(d.int(1, 6)), notiert: d.r() < 0.5, quartale: d.r() < 0.8 ? 4 : d.int(1, 3),
        umsatz: mio(um), ergebnis: mio(Math.abs(erg)), verlust: erg < 0, bereinigt: mio(Math.abs(ber)), bereinigtVerlust: ber < 0, sonder: sp ? sMio(sp) : null,
        ...(() => { const k = 0.7 + d.r() * 0.6; return d.r() < 0.6 ? { umsatzVor: mio(um * k), umsatzPlus: k < 1 } : { umsatzVor: null, umsatzPlus: false }; })(),
        mitarbeiter: de0(d.int(40, 4000)), standorte: d.int(1, 5), produkte: d.int(0, 5), koepfe: d.int(0, 3), dividende: d.r() < 0.4 ? `${(d.int(5, 250) / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 })} €` : null,
      };
    },
  },

  // ==================================================================== 2. Quartalsausblick (Chancen und Risiken)
  /**
   * Daten: {firma, branche, quartal, naechstes, umsatz, ergebnis (mit Vorzeichen), bereinigt (mit Vorzeichen),
   * sonder (mit Vorzeichen) | null, chancen: [{k, n}], risiken: [{k, n}]} – k siehe CHANCE/RISIKO oben
   */
  firmausblick: {
    einmal, einmalWir: true, einmalAbstand: 3,   // langer Text: voller Name höchstens einmal je drei Sätze
    label: 'Quartalsausblick: Chancen und Risiken', len: [180, 1000],
    check: { facts, forbid: ADVICE },
    vars(d, h) {
      const b = branche(d.branche);
      const ch = teile(d.chancen, CHANCE, h, 'ch'), ri = teile(d.risiken, RISIKO, h, 'ri');
      return { f: firmaN(d.firma), stolz: fp(h, d, b.stolz, 'stolz'), ch, ri, hatCh: ch.length > 0, keinCh: !ch.length, hatRi: ri.length > 0, keinRi: !ri.length, mehrRi: ri.length > 1, mehrCh: ch.length > 1, hatSonder: !!d.sonder,
        kunden: fp(h, d, b.kunden, 'kunden'), ort: fp(h, d, b.ort, 'ort'), sorge: sorgeN(h.pick(b.sorge, 'sorge')), sektor: sektorName(d.branche) };
    },
    rules: {
      text: [
        '<stand> <chancen> <risiken> <schluss>',
        '<stand> <risiken> <chancen> [?50:<schluss>]',
        '<auftakt> <stand> <chancen> <risiken>',
        '<auftakt> <stand> <risiken> <chancen> [?40:<schluss>]',
      ],
      auftakt: [
        '[Ausblick auf das Quartal {naechstes}|Vor dem Quartal {naechstes}|Mit Blick auf {naechstes}][ – vertraulich für die Gründergruppe| – nur für die Gründergruppe|]: [Was spricht für uns, was gegen uns?|Wo liegen Chancen, wo Risiken?|Hier die Lage, wie der Vorstand {f|gen} sie sieht].',
        '[Der Vorstand {f|gen} schaut nach vorn|Kurzer Lagebericht {f|gen}|Lage und Ausblick {f|gen}] [auf das Quartal {naechstes}|für {naechstes}|vor dem Quartal {naechstes}][, ohne Prognose für den Kurs|, nur aus den eigenen Zahlen|].',
        '[Bevor das Quartal {naechstes} beginnt, ordnet der Vorstand {f|gen} die Lage ein|Zum Start in das Quartal {naechstes} ordnet der Vorstand {f|gen} die Lage ein|Vor dem nächsten Bericht: eine kurze Einordnung des Vorstands {f|gen}|Vor dem Quartal {naechstes}: Chancen und Risiken {f|gen} im Überblick].',
      ],
      stand: [
        '[Im Quartal {quartal}|Für das Quartal {quartal}|Zuletzt, im Quartal {quartal},] [meldete {f|nom}|verbuchte {f|nom}] [einen Umsatz laut Bericht von {umsatz}|{umsatz} Umsatz laut Bericht] [und ein Ergebnis (berichtet) von {ergebnis}|bei einem berichteten Ergebnis von {ergebnis}][?hatSonder:; die Sondereffekte machten {sonder} aus][?!hatSonder:; bereinigt waren es {bereinigt}].',
        '[Ausgangslage {f|gen}|Der Stand {f|gen} nach {quartal}|Die Zahlen {f|gen} aus {quartal}|Wo {f|nom} nach {quartal} steht]: [Umsatz laut Bericht {umsatz}, Ergebnis (berichtet) {ergebnis}, bereinigt {bereinigt}|{umsatz} Umsatz laut Bericht und {ergebnis} Ergebnis (berichtet), bereinigt {bereinigt}][ – getragen von {kunden|datpl}| – erarbeitet {ort}|].',
        '{f|nom} [geht|startet] mit {umsatz} Umsatz laut Bericht [und|bei] {ergebnis} Ergebnis (berichtet) aus dem Quartal {quartal} [in das Quartal {naechstes}|in die nächsten Wochen|weiter][?hatSonder: – darin stecken {sonder} Sondereffekte][?!hatSonder: – bereinigt {bereinigt}].',
        '[Mit {ergebnis} Ergebnis (berichtet)|Mit einem berichteten Ergebnis von {ergebnis}] und {umsatz} Umsatz laut Bericht [schloss {f|nom} das Quartal {quartal} ab|beendete {f|nom} das Quartal {quartal}|ging das Quartal {quartal} bei {f|dat} zu Ende][?hatSonder:; Sondereffekte: {sonder}][?!hatSonder:; bereinigt: {bereinigt}].',
      ],
      chancen: [
        { if: 'hatCh & !mehrCh', t: [
          '[Für {f|akk} spricht|Rückenwind gibt {f|dat}|Zuversichtlich macht uns|Für uns spricht] {ch|liste}[ – gerade im Geschäft mit {kunden|datpl}| – das spüren auch die Teams {ort}|].',
          '[Auf der Habenseite {f|gen} steht|Positiv zu Buche schlägt bei {f|dat}|Eine Stärke {f|gen} ist] {ch|liste}[ – darauf bauen wir| – das kann tragen, ist aber kein Versprechen| – für {kunden|akk} ein gutes Zeichen|].',
        ] },
        { if: 'hatCh', t: [
          '[Rückenwind für {f|akk}|Wo {f|nom} ansetzen kann|Was Mut macht {ort}]: {ch|liste}[; daraus wollen wir im Quartal {naechstes} etwas machen| – in der Branche {sektor} keine Selbstverständlichkeit|].',
        ] },
        { if: 'mehrCh', t: [
          '[Für {f|akk} sprechen|Rückenwind geben {f|dat}|Zuversichtlich machen uns|Für uns sprechen] {ch|liste}[ – gerade im Geschäft mit {kunden|datpl}| – das spüren auch die Teams {ort}|].',
          '[Auf der Habenseite {f|gen} stehen|Positiv zu Buche schlagen bei {f|dat}|Stärken {f|gen} sind] {ch|liste}[ – darauf bauen wir| – das kann tragen, ist aber kein Versprechen| – für {kunden|akk} ein gutes Zeichen|].',
        ] },
        { if: 'keinCh', t: [
          '[Besondere Chancen über das Grundgeschäft hinaus sieht {f|nom} im Moment nicht|Neue Impulse fehlen {f|dat} derzeit|Rückenwind von außen ist für {f|akk} gerade nicht in Sicht][ – umso wichtiger sind neue Projekte {ort}| – das Geschäft mit {kunden|datpl} muss es tragen| – {stolz} bleibt der Kern].',
          '[Große Hebel nach oben|Zusätzliche Treiber|Neue Wachstumsquellen] [sind bei {f|dat} im Moment nicht in Sicht|fehlen {f|dat} derzeit|hat {f|nom} gerade keine][; wir setzen auf das laufende Geschäft {ort}|, deshalb lohnt der Blick auf neue Projekte|; {kunden} bleiben die wichtigste Stütze].',
        ] },
      ],
      risiken: [
        { if: 'hatRi & !mehrRi', t: [
          '[Sorgen macht {f|dat}|Gegen uns spricht|Bremsen kann {f|akk}|Zur Vorsicht mahnt bei {f|dat}] {ri|liste}[ – hier muss der Vorstand handeln| – das gehört auf die Tagesordnung der nächsten Sitzung| – {kunden} merken davon hoffentlich wenig|].',
          '[Auf der anderen Seite steht für {f|akk}|Dem gegenüber steht|Ein Risiko {f|gen} ist] {ri|liste}[ – hier muss der Vorstand handeln| – das gehört auf die Tagesordnung der nächsten Sitzung| – die Mannschaft ist vorgewarnt|].',
        ] },
        { if: 'hatRi', t: [
          '[Wo {f|dat} Gegenwind droht|Wo es für {f|akk} eng werden kann|Im Blick behalten muss {f|nom} dies]: {ri|liste}[; dazu gibt es in der nächsten Sitzung eine Entscheidung| – gerade in der Branche {sektor}|].',
        ] },
        { if: 'mehrRi', t: [
          '[Sorgen machen {f|dat}|Gegen uns sprechen|Bremsen können {f|akk}|Zur Vorsicht mahnen bei {f|dat}] {ri|liste}[ – hier muss der Vorstand handeln| – das gehört auf die Tagesordnung der nächsten Sitzung| – {kunden} merken davon hoffentlich wenig|].',
          '[Auf der anderen Seite stehen für {f|akk}|Dem gegenüber stehen|Risiken {f|gen} sind] {ri|liste}[ – hier muss der Vorstand handeln| – das gehört auf die Tagesordnung der nächsten Sitzung| – die Mannschaft ist vorgewarnt|].',
        ] },
        { if: 'keinRi', t: [
          '[Akute Risiken sieht {f|nom} derzeit keine|Ein akutes Risiko zeichnet sich derzeit nicht ab|Brennende Risiken gibt es aktuell keine][; im Auge behalten wir {sorge|akk}| – wachsam bleiben wir trotzdem bei {sorge|dat}| – {ort} läuft es rund].',
          '[Größere Risiken|Akute Gefahren|Brennende Themen] [zeichnen sich derzeit nicht ab|sind aktuell nicht absehbar|liegen derzeit nicht auf dem Tisch][ – {sorge|nom} {sorge|num:bleibt:bleiben} aber ein Thema für die Branche {sektor}| – {kunden} bleiben treu| – {ort} herrscht Ruhe].',
        ] },
      ],
      schluss: [
        '[Eine Prognose für den Kurs|Eine Aussage zum Aktienkurs|Ein Kursversprechen] [ist das nicht|leitet der Vorstand daraus nicht ab|gehört nicht in diesen Ausblick][ – es geht um die Lage des Betriebs {ort}| – es geht um das Geschäft mit {kunden|datpl}|].',
        '[Die Einzelheiten|Alle Zahlen dazu|Die Rechnung im Einzelnen] [stehen|finden sich] [im Bereich Finanzen|in den Berichten|im Cockpit] {f|gen}[ – dort lässt sich jede Zahl nachprüfen| – auch die Lage {ort}|].',
        '[Entscheiden muss der Vorstand|Die nächste Entscheidung {f|gen} fällt|Über die Schritte entscheidet der Vorstand] in der Sitzung [für {naechstes}|zum Quartal {naechstes}|vor dem nächsten Bericht][ – Vorschläge aus der Gründergruppe sind willkommen| – mit Blick auf {kunden|akk}|].',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'ausblick');
      const q = quartal(d), [n, y] = q.slice(1).split('/').map(Number);
      const um = d.int(50, 6000) * 1e4, erg = d.int(-200, 900) * 1e4, sp = d.r() < 0.4 ? 0 : d.int(-150, 100) * 1e4;
      const ch = d.some(['projekte', 'projekt1', 'anlauf', 'anlauf1', 'marke', 'auftraege', 'kasse', 'patente'], d.int(0, 3)).map((k) => ({ k, n: k === 'kasse' ? mio(d.int(5, 900) * 1e5) : k.endsWith('1') ? null : String(d.int(2, 70)) }));
      const ri = d.some(['knapp', 'luecke', 'krise', 'tarif', 'kunde', 'verschuldung', 'rueckgang', 'rueckgang1', 'stimmung'], d.int(0, 3)).map((k) => ({ k, n: k === 'luecke' ? mio(d.int(5, 300) * 1e5) : k === 'krise' ? d.one(['Produktrückruf', 'Datenleck', 'Streikdrohung', 'Lieferengpass']) : k === 'tarif' ? pct1(d.int(25, 80) / 10) : k === 'verschuldung' ? pct1(d.int(25, 60) / 10) : k.endsWith('1') ? null : String(d.int(2, 45)) }));
      return { ...firmaMitBranche(d), quartal: q, naechstes: n < 4 ? `Q${n + 1}/${y}` : `Q1/${y + 1}`, umsatz: mio(um), ergebnis: mio(erg), bereinigt: mio(erg - sp), sonder: sp ? sMio(sp) : null, chancen: ch, risiken: ri };
    },
  },

  // ==================================================================== 3. Personalmeldungen
  /**
   * Daten: {firma, branche, art: aufbau|abbau|zugang|abgang|tarif, mitarbeiter („1.234“), vorher, diff (ohne
   * Vorzeichen), name, rolle (Titel, z. B. „Finanzvorstand“), abschluss („3,2“), forderung („5,0“)}
   */
  firmpersonalmeldung: {
    einmal,
    label: 'Personalmeldung', len: [100, 600],
    check: { facts, forbid: ADVICE },
    vars(d, h) {
      const b = branche(d.branche);
      const art = ['aufbau', 'abbau', 'zugang', 'abgang', 'tarif'].includes(d.art) ? d.art : 'aufbau';
      return { a: art, voll: d.abschluss != null && d.abschluss === d.forderung, teil: !(d.abschluss != null && d.abschluss === d.forderung), f: firmaN(d.firma), ort: fp(h, d, b.ort, 'ort'), kunden: fp(h, d, b.kunden, 'kunden'), wer: beruf(fp(h, d, b.leute, 'leute')), sektor: sektorName(d.branche), stolz: fp(h, d, b.stolz, 'stolz'), sorge: sorgeN(h.pick(b.sorge, 'sorge')) };
    },
    rules: {
      text: ['<kopf_{a}> <mitte_{a}> [?60:<schluss_{a}>]', '<kopf_{a}> <schluss_{a}>', '<kopf_{a}> <mitte_{a}>'],
      kopf_aufbau: [
        '{f|nom} [stellt ein|wächst beim Personal|baut die Belegschaft aus]: [Die Zahl der Mitarbeitenden stieg|Die Belegschaft wuchs|Die Zahl der Beschäftigten kletterte] von {vorher} auf {mitarbeiter}.',
        '[Einstellungswelle|Mehr Personal|Neue Stellen] bei {f|dat}: {diff} [Menschen|Mitarbeitende|neue Kolleginnen und Kollegen] [kamen hinzu|fingen an|verstärken das Team], [jetzt sind es|insgesamt arbeiten nun|die Belegschaft zählt jetzt] {mitarbeiter}.',
        '[Von {vorher} auf {mitarbeiter} Mitarbeitende|Um {diff} auf {mitarbeiter} Köpfe] [ist die Belegschaft {f|gen} gewachsen|wuchs das Team {f|gen}|hat {f|nom} die Belegschaft aufgestockt].',
      ],
      mitte_aufbau: [
        '[Gesucht wurden vor allem Leute {ort}|Die meisten neuen Stellen {f|gen} entstanden {ort}|Verstärkung bekam {f|nom} vor allem {ort}][ – dort wächst die Arbeit für {kunden|akk}| – {wer.ein} gehört zu den Neuen| – das spüren {kunden} an kürzeren Lieferzeiten].',
        '[Der Grund ist|Hintergrund ist|Anlass ist] [mehr Arbeit für {kunden|akk}|die steigende Auslastung {ort}|das Wachstum im Geschäft mit {kunden|datpl}][; die Zahl kommt aus der Buchhaltung {f|gen}| – so plant es der Vorstand {f|gen}| – in der Branche {sektor} ein gutes Zeichen].',
      ],
      schluss_aufbau: [
        '[Der Betriebsrat {f|gen} begrüßt den Schritt|Die Belegschaft freut sich über Verstärkung|Im Betrieb {ort} kommt die Nachricht gut an][ – mehr Hände bedeuten weniger Überstunden| – die Einarbeitung läuft schon| – {wer.ein} lobt den Schritt].',
        '[Für die Branche {sektor}|In der Branche {sektor}] [ist das ein deutliches Zeichen|fällt dieser Aufbau auf|ist das kein Alltag][ – {f|nom} setzt auf {stolz}|].',
      ],
      kopf_abbau: [
        '{f|nom} [baut Stellen ab|verkleinert die Belegschaft|spart beim Personal]: [Die Zahl der Mitarbeitenden sank|Die Belegschaft schrumpfte|Die Zahl der Beschäftigten ging zurück] von {vorher} auf {mitarbeiter}.',
        '[Stellenabbau|Weniger Personal|Einschnitte beim Personal] bei {f|dat}: {diff} [Stellen fallen weg|Arbeitsplätze entfallen|Mitarbeitende weniger als zuvor], [es bleiben|die Belegschaft zählt nun|jetzt arbeiten noch] {mitarbeiter}.',
        '[Von {vorher} auf {mitarbeiter} Mitarbeitende|Um {diff} auf {mitarbeiter} Köpfe] [ist die Belegschaft {f|gen} geschrumpft|ging das Team {f|gen} zurück|hat {f|nom} die Belegschaft verkleinert].',
      ],
      mitte_abbau: [
        '[Betroffen ist vor allem die Arbeit {ort}|Am stärksten trifft es die Teams {ort}|Die meisten Stellen {f|gen} entfallen {ort}][ – weniger Aufträge von {kunden|datpl} sind ein Grund| – auch wegen {sorge|gen}| – {wer.ein} spricht von einem schweren Tag].',
        '[Hintergrund ist|Der Grund ist|Anlass ist] [die geringere Auslastung {ort}|ein schwächeres Geschäft mit {kunden|datpl}|die Lage in der Branche {sektor}][; die Zahl kommt aus der Buchhaltung {f|gen}| – so begründet es der Vorstand {f|gen}| – auch wegen {sorge|gen}].',
      ],
      schluss_abbau: [
        '[Der Betriebsrat {f|gen}|Die Belegschaft|Die Gewerkschaft bei {f|dat}] [verlangt faire Lösungen|schaut genau hin|fordert Gespräche][ – die Stimmung {ort} leidet| – Abfindungen sind Thema| – {wer.ein} fürchtet um die eigene Stelle].',
        '[Der Vorstand spricht von einem schmerzhaften Schritt|Leicht fällt dem Vorstand das nicht|Der Vorstand will die Lücke klein halten][ – jeder Abgang wird begleitet| – mit Gesprächen in allen Teams {ort}| – {kunden} sollen nichts davon merken].',
      ],
      kopf_zugang: [
        '{name} [wird|ist ab sofort] {rolle} [bei {f|dat}|{f|gen}][ – die Stelle war zuletzt offen|].',
        '[Neu im Vorstand|Verstärkung für den Vorstand|Neuer Kopf an der Spitze] {f|gen}: {name} [übernimmt|tritt an als|wird] {rolle}.',
        '[Personalie|Neu an Bord|Zuwachs im Vorstand] bei {f|dat}: [{name} kommt als {rolle}|als {rolle} beginnt {name}|{name} besetzt die Stelle {rolle}].',
      ],
      mitte_zugang: [
        '[Damit ist die Stelle bei {f|dat} wieder besetzt|Damit ist das Führungsteam wieder vollständiger|Die Lücke an der Spitze ist geschlossen][ – {name|nachname} kennt die Branche {sektor}| – die Teams {ort} freuen sich auf die Zusammenarbeit| – {kunden} bekommen einen neuen Ansprechpartner].',
        '[Die Hoffnung ist, dass {name|nachname}|Erwartet wird, dass {name|nachname}|Der Vorstand setzt darauf, dass {name|nachname}] [frischen Wind bringt|die Arbeit {ort} voranbringt|die Firma bei {kunden|datpl} stärkt].',
      ],
      schluss_zugang: [
        '[Den Werdegang von {name} zeigt der Bereich Personal|Mehr zu {name} steht unter Personal und Führung|Das Antrittsgeld für {name} trägt die Firmenkasse][ – Gehalt und Wirkung zeigt die Übersicht der Führung| – auch {ort} ist man gespannt|].',
        '[In der Belegschaft|Im Betrieb|Bei {kunden|datpl}] [kommt die Personalie gut an|wird der Wechsel aufmerksam verfolgt|ist {name|nachname} schon ein Begriff].',
      ],
      kopf_abgang: [
        '{name} [verlässt {f|akk}|scheidet bei {f|dat} aus] [und gibt die Aufgabe als {rolle} ab| – die Stelle {rolle} ist wieder frei].',
        '[Abschied im Vorstand|Wechsel an der Spitze|Lücke im Vorstand] {f|gen}: {name} [gibt den Posten als {rolle} auf|verlässt die Firma als {rolle}|geht als {rolle}].',
        '[Personalie|Ein Abgang|Abschied] bei {f|dat}: [{name} ist nicht mehr {rolle}|der Posten {rolle} ist frei, {name} geht|{rolle} {name} verlässt die Firma].',
      ],
      mitte_abgang: [
        '[Die Stelle {rolle} ist wieder ausgeschrieben|Neue Bewerbungen für die Stelle {rolle} kommen im nächsten Firmenmonat|Bis zur Nachfolge übernimmt der Vorstand {f|gen} die Aufgaben selbst][ – die Arbeit {ort} läuft weiter| – {kunden} werden informiert|].',
        '[Für die Teams {ort}|Für die Belegschaft|Für {kunden|akk}] [ändert sich zunächst wenig|ist der Abschied von {name} ein Einschnitt|heißt das: neue Ansprechpartner][; die Nachfolge ist offen| – {name|nachname} hinterlässt Spuren|].',
      ],
      schluss_abgang: [
        '[Der Vorstand dankt für die geleistete Arbeit|Ein Dank geht an {name}|Mit {name} geht Erfahrung][ – die Suche nach einer Nachfolge läuft| – {f|nom} schaut nach vorn|].',
        '[Ob {f|nom} die Lücke schnell schließt|Wer {name} als {rolle} nachfolgt|Wie schnell die Stelle {rolle} wieder besetzt ist], [ist offen|zeigt sich in den nächsten Wochen|entscheidet der Vorstand bald][ – die Arbeit {ort} geht weiter|].',
      ],
      kopf_tarif: [
        '{f|nom} und die Gewerkschaft [haben sich geeinigt|einigen sich|haben einen Tarifabschluss]: [Die Löhne steigen um {abschluss} %|{abschluss} % mehr Lohn für alle Beschäftigten|Ein Plus von {abschluss} % für die Belegschaft].',
        '[Tarifabschluss|Einigung in der Tarifrunde|Tarifeinigung] bei {f|dat}: [{abschluss} % mehr Lohn|die Löhne steigen um {abschluss} %][?teil:[ bei einer Forderung von {forderung} %| – gefordert waren {forderung} %]][?voll: – genau wie gefordert].',
        '[{abschluss} % mehr Lohn|Ein Lohnplus von {abschluss} %] [?teil:[statt der geforderten {forderung} %|nach einer Forderung von {forderung} %]][?voll:[in voller Höhe der Forderung|ohne Abstriche an der Forderung]]: [So endet die Tarifrunde bei {f|dat}|Das ist das Ergebnis der Tarifrunde {f|gen}|Darauf haben sich Vorstand und Gewerkschaft {f|gen} verständigt].',
      ],
      mitte_tarif: [
        { if: 'teil', t: ['[Die Gewerkschaft hatte {forderung} % verlangt|Gefordert waren {forderung} %|Die Forderung bei {f|dat} lag bei {forderung} %][ – der Abschluss liegt darunter| – beide Seiten gingen aufeinander zu| – {wer.ein} nennt das Ergebnis fair|].'] },
        { if: 'voll', t: ['[Der Vorstand hat die Forderung angenommen|Die Gewerkschaft bekommt bei {f|dat}, was sie verlangt hat|Ohne langes Ringen nahm {f|nom} die Forderung an][ – {wer.ein} spricht von einem guten Tag| – ein Streik {ort} ist damit vom Tisch|].'] },
        '[Für die Beschäftigten {ort}|Für {wer.ein} {ort}|Für die Belegschaft] [bedeutet das spürbar mehr Geld|zählt vor allem der Abschluss von {abschluss} %|ist das ein Ergebnis, mit dem man leben kann].',
      ],
      schluss_tarif: [
        '[Ein Streik ist bei {f|dat} damit vom Tisch|Damit ist Ruhe im Betrieb {f|gen}|Die Arbeit {ort} läuft ohne Unterbrechung weiter][ – die höheren Löhne stehen in der Zeile Personal der GuV| – {kunden} können aufatmen|].',
        '[In der Branche {sektor}|Bei anderen Firmen der Branche {sektor}] [schaut man genau auf diesen Abschluss|gilt der Abschluss als Maßstab|wird der Abschluss aufmerksam verfolgt].',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'personal');
      const art = d.one(['aufbau', 'abbau', 'zugang', 'abgang', 'tarif']);
      const vor = d.int(60, 3000), diff = Math.max(10, Math.round(vor * (0.08 + d.r() * 0.2)));
      const nach = art === 'abbau' ? vor - diff : vor + diff;
      return { ...firmaMitBranche(d), art, mitarbeiter: de0(nach), vorher: de0(vor), diff: de0(diff), name: personName(d), rolle: d.one(['Technikvorstand', 'Finanzvorstand', 'Vertriebsvorstand']), ...(() => { const ab = pct1(d.int(15, 55) / 10); return { abschluss: ab, forderung: d.r() < 0.2 ? ab : pct1(d.int(56, 90) / 10) }; })() };
    },
  },

  // ==================================================================== 4. Krisenerklärungen
  /**
   * Daten: {firma, branche, art: rueckruf|datenleck|streik|grosskunde|abwerbung|lieferengpass|tarif|liquiditaet,
   * titel, region (Schlüssel) | null, luecke („2,4 Mio. €“, nur Liquidität), frist (Handelstag, nur Liquidität)}
   */
  firmkrisenerklaerung: {
    einmal,
    label: 'Erklärung des Vorstands zu einer Krise', len: [120, 700],
    check: { facts, forbid: ADVICE },
    vars(d, h) {
      const b = branche(d.branche);
      const known = ['rueckruf', 'datenleck', 'streik', 'grosskunde', 'abwerbung', 'lieferengpass', 'tarif', 'liquiditaet'];
      return { k: known.includes(d.art) ? d.art : 'sonst', f: firmaN(d.firma), wo: REGION_ORT[d.region] ?? null, hatWo: !!REGION_ORT[d.region], kunden: fp(h, d, b.kunden, 'kunden'), ort: fp(h, d, b.ort, 'ort'), stoff: fp(h, d, b.stoff, 'stoff'), wer: beruf(fp(h, d, b.leute, 'leute')), sektor: sektorName(d.branche), titel: d.titel ?? 'Krise' };
    },
    rules: {
      text: ['<auftakt> <lage_{k}> <tun_{k}> <schluss>', '<lage_{k}> <tun_{k}> [?hatWo:<standort>] <schluss>', '<auftakt> <lage_{k}> <tun_{k}>', '<lage_{k}> [?hatWo:<standort>] <tun_{k}>'],
      auftakt: [
        '[Erklärung des Vorstands {f|gen}|Stellungnahme {f|gen}|Mitteilung des Vorstands {f|gen}] [zur Lage „{titel}“|zum Fall „{titel}“|zu „{titel}“].',
        '[In eigener Sache|Zur aktuellen Lage|Offen gesagt] [äußert sich der Vorstand {f|gen} zu „{titel}“|erklärt der Vorstand {f|gen} den Stand bei „{titel}“|nimmt der Vorstand {f|gen} Stellung zu „{titel}“].',
        '[Wir wollen offen informieren|Wir sagen, was wir wissen|Wir legen die Lage offen][ – Erklärung {f|gen} zu „{titel}“| – der Vorstand {f|gen} zum Stand bei „{titel}“|].',
      ],
      standort: [
        '[Betroffen ist vor allem der Standort|Im Mittelpunkt steht der Standort|Am stärksten trifft es den Standort] {wo}[ – dort ist {f|nom} mit eigenen Leuten vor Ort|; dort beginnt die Aufarbeitung für {kunden|akk}|].',
        '[Unsere Teams {wo}|Die Kolleginnen und Kollegen {wo}|Die Belegschaft {wo}] [arbeiten mit Hochdruck an der Lösung|sind informiert und eingebunden|stehen als Erste in der Verantwortung][ – auch {wer.ein} {ort}| – im Austausch mit {kunden|datpl}|].',
      ],
      lage_rueckruf: [
        '[In einer Lieferung|In einer Charge|In einer Serie] [von {f|dat}|aus der Fertigung {ort}|für {kunden|akk}] ist ein Fehler aufgetaucht, [{kunden} melden Mängel|erste Reklamationen liegen vor|{wer.ein} hat ihn zuerst bemerkt]; [das nehmen wir sehr ernst|wir bedauern das|dafür entschuldigen wir uns].',
        '[Wir haben einen Fehler in einer Lieferung festgestellt|Ein Fehler in einer Lieferung ist aufgefallen|Ein Qualitätsfehler hat {kunden|akk} erreicht][ – {kunden} haben ihn zuerst gemeldet| – entdeckt {ort}| – gemeldet von {wer.ein|dat}]; [die Sicherheit der Kundschaft {f|gen} hat Vorrang|wir bitten um Entschuldigung bei {kunden|datpl}].',
      ],
      tun_rueckruf: [
        '[Die betroffene Ware wird {ort} geprüft|Ein Team {ort} sucht die Ursache|Die Qualitätssicherung {f|gen} prüft jede Lieferung], und [über einen Rückruf oder einen gezielten Austausch entscheidet der Vorstand in den nächsten Tagen|der Vorstand entscheidet kurzfristig über Rückruf oder Austausch|{kunden} erfahren bald, wie es weitergeht].',
        '[{kunden} informieren wir direkt|Der Kundendienst {f|gen} ist verstärkt|Die Hotline {f|gen} ist besetzt][ – sobald feststeht, welche Lieferungen betroffen sind, meldet sich {f|nom}| – ob {f|nom} zurückruft oder austauscht, entscheidet der Vorstand kurzfristig| – {wer.ein} {ort} koordiniert die Prüfung].',
      ],
      lage_datenleck: [
        '[Unbekannte haben Kundendaten aus einem System {f|gen} abgegriffen|Bei einem Angriff auf die Systeme {f|gen} sind Kundendaten abgeflossen|{f|nom} ist Opfer eines Angriffs geworden, Daten von {kunden|datpl} sind betroffen]; [das bedauern wir sehr|das ist ernst|wir entschuldigen uns bei allen Betroffenen].',
        '[Ein Sicherheitsvorfall trifft {f|akk}|In den Systemen {f|gen} gab es einen Einbruch|Ein Datenleck ist {ort} entdeckt worden][ – gemerkt hat es {wer.ein} {ort}|]: [Daten von {kunden|datpl} sind abgeflossen|Kundendaten wurden kopiert].',
      ],
      tun_datenleck: [
        '[Die betroffenen Systeme {f|gen} sind vom Netz|Fachleute untersuchen den Angriff {ort}|Die Lücke ist gefunden und wird geschlossen], und [{f|nom} informiert alle Betroffenen, sobald es mehr gibt|der Vorstand entscheidet in Kürze, wie {kunden} entschädigt werden|die Aufsicht ist eingeschaltet].',
        '[{f|nom} arbeitet mit der Aufsicht zusammen|{f|nom} legt offen, was bekannt ist|Jedem Hinweis von {kunden|datpl} gehen wir nach][ – wie {f|nom} Betroffene informiert und entschädigt, entscheidet der Vorstand kurzfristig|; Betroffene hören direkt von {f|dat}| – {wer.ein} {ort} sammelt die Meldungen].',
      ],
      lage_streik: [
        '[Die Belegschaft {f|gen} droht mit Streik und fordert mehr Lohn|Der Betriebsrat {f|gen} hat eine Streikdrohung übergeben|Die Beschäftigten {ort} drohen mit Streik]; [wir nehmen das ernst|wir verstehen den Ärger|wir respektieren das Recht auf Arbeitskampf].',
        '[Im Betrieb {f|gen} brodelt es|Die Stimmung {ort} ist angespannt|Die Gespräche bei {f|dat} sind festgefahren]: [Die Belegschaft fordert mehr Lohn und droht mit Streik|{wer.ein|cap} spricht für viele, die mehr Lohn verlangen].',
      ],
      tun_streik: [
        '[Der Vorstand ist gesprächsbereit|Die Tür des Vorstands steht offen|{f|nom} sucht das Gespräch] und [legt in Kürze ein Angebot vor|will einen Streik vermeiden|setzt auf eine faire Lösung][ – {kunden} sollen ihre Lieferungen bekommen| – auch für die Teams {ort}|].',
        '[Der Vorstand entscheidet kurzfristig über ein Angebot|Ein Angebot an die Belegschaft {f|gen} ist in Arbeit|Verhandeln statt drohen, sagt der Vorstand][; Lieferungen an {kunden|akk} haben Vorrang| – {wer.ein} {ort} sitzt mit am Tisch|].',
      ],
      lage_grosskunde: [
        '[Ein wichtiger Kunde {f|gen} hat den Rahmenvertrag gekündigt|Ein Großkunde {f|gen} springt zum Quartalsende ab|Ein großer Abnehmer kündigt den Rahmenvertrag mit {f|dat}]; [das schmerzt|das trifft uns spürbar|das kam für uns überraschend].',
        '[{f|nom} verliert einen Großkunden|Ein Rahmenvertrag {f|gen} endet zum Quartalsende|Ein wichtiger Abnehmer {f|gen} geht][ – ein Teil des Geschäfts mit {kunden|datpl} fällt damit weg| – das spüren die Teams {ort}].',
      ],
      tun_grosskunde: [
        '[Der Vertrieb {f|gen} spricht mit dem Kunden über die Gründe|Der Vertrieb {f|gen} sucht Ersatz bei {kunden|datpl}|{f|nom} wirbt um neue Abnehmer][ – ob {f|nom} mit Rabatten hält oder neue Kunden sucht, entscheidet der Vorstand in Kürze| – die Entscheidung fällt in den nächsten Tagen| – die Arbeit {ort} läuft weiter].',
        '[Der Vorstand entscheidet kurzfristig, wie es weitergeht|Alle Wege, den Umsatz zu ersetzen, prüft {f|nom} jetzt|Neue Gespräche mit {kunden|datpl} laufen bereits][ – {wer.ein} {ort} hilft dabei| – auch {ort}|].',
      ],
      lage_abwerbung: [
        '[Ein Wettbewerber wirbt die Leitung der Entwicklung {f|gen} und ihr Team ab|Die Leiterin der Entwicklung {f|gen} erwägt mit ihrem Team den Wechsel zu einem Wettbewerber|Das Entwicklungsteam {f|gen} hat ein Angebot eines Wettbewerbers]; [das ist ein Vertrauensbeweis für die Leute und eine Gefahr für uns|wir wollen das Team halten].',
        '[Ein Wettbewerber greift nach der Entwicklung {f|gen}|Die besten Köpfe {f|gen} sind umworben|Ein Abwerbeversuch trifft die Entwicklung {ort}]: [Die Leiterin der Entwicklung und ihr Team haben ein Angebot|das Team der Entwicklung prüft einen Wechsel].',
      ],
      tun_abwerbung: [
        '[Der Vorstand spricht mit dem Team|Der Vorstand führt Gespräche {ort}|Ein Gegenangebot {f|gen} ist in Prüfung][ – ob {f|nom} hält, ersetzt oder gehen lässt, entscheidet der Vorstand in Kürze| – laufende Projekte für {kunden|akk} sollen nicht leiden|].',
        '[Die laufenden Projekte {f|gen} sind gesichert|Die Arbeit {ort} läuft weiter|Kein Projekt für {kunden|akk} steht still][; über ein Gegenangebot entscheidet der Vorstand kurzfristig| – {wer.ein} hält die Teams zusammen].',
      ],
      lage_lieferengpass: [
        '[Ein Zulieferer {f|gen} kann wichtige Teile nicht rechtzeitig liefern|Bei {stoff} gibt es einen Engpass|Ein Lieferant {f|gen} fällt bei {stoff} aus]; [das bremst die Fertigung {ort}|Lieferungen an {kunden|akk} können sich verzögern].',
        '[Die Lieferkette {f|gen} stockt|Vorprodukte fehlen {ort}|Ein Engpass bei {stoff} trifft {f|akk}]: [Ein Zulieferer kommt nicht nach|wichtige Teile kommen zu spät][ – das spüren die Teams {ort}| – {kunden} müssen warten|].',
      ],
      tun_lieferengpass: [
        '[Der Einkauf {f|gen} sucht Ersatz bei anderen Lieferanten für {stoff}|Der Einkauf {f|gen} prüft Ausweichquellen|{f|nom} verteilt die vorhandenen Teile nach Dringlichkeit][ – ob {f|nom} teurer einkauft oder Lieferungen streckt, entscheidet der Vorstand in Kürze| – {kunden} informiert {f|nom} direkt|].',
        '[Der Vorstand entscheidet kurzfristig über Ausweichlieferanten|{kunden} hält {f|nom} über Termine auf dem Laufenden|Lager und Einkauf {ort} arbeiten an einer Lösung][ – {wer.ein} prüft jeden Auftrag| – auch für {stoff}|].',
      ],
      lage_tarif: [
        '[Die jährliche Tarifrunde bei {f|dat} steht an|Die Gewerkschaft hat ihre Forderung an {f|akk} vorgelegt|Die Tarifverhandlungen {f|gen} beginnen]; [wir gehen offen in die Gespräche|wir wollen eine faire Einigung|die Belegschaft verdient ein ernsthaftes Angebot].',
        '[Tarifrunde bei {f|dat}|Die Lohnrunde {ort} beginnt|Die Gewerkschaft eröffnet die Tarifrunde bei {f|dat}]: [Die Forderung liegt auf dem Tisch|Wir haben die Forderung erhalten][ – {wer.ein} spricht für viele|].',
      ],
      tun_tarif: [
        '[Der Vorstand prüft die Forderung|Der Vorstand rechnet ein Angebot durch|{f|nom} bereitet ein Angebot vor][ und entscheidet in Kürze| – die Antwort kommt in den nächsten Tagen|]; [ein Streik {ort} soll vermieden werden|der Betrieb für {kunden|akk} läuft weiter].',
        '[{f|nom} verhandelt ernsthaft|Ein Angebot {f|gen} folgt in Kürze|{f|nom} sucht eine Einigung ohne Streik][ – die Lohnkosten sind ein großer Posten, die Leute {ort} sind wichtiger| – {kunden} sollen nichts davon merken].',
      ],
      lage_liquiditaet: [
        '[Die Kasse {f|gen} reicht derzeit nicht aus|Die Liquidität {f|gen} ist angespannt|Die Kreditlinie {f|gen} ist überzogen]: [Die Lücke beträgt {luecke}|Es fehlen {luecke}|Die Überziehung liegt bei {luecke}], und die Bank [duldet das bis Handelstag {frist}|gibt {f|dat} Zeit bis Handelstag {frist}].',
        '[Offen gesagt|Wir sagen es klar|Die Lage bei {f|dat} ist ernst]: Die Kreditlinie ist um {luecke} überzogen[, die Frist der Bank endet an Handelstag {frist}| – bis Handelstag {frist} muss die Lücke geschlossen sein].',
      ],
      tun_liquiditaet: [
        '[Der Vorstand spricht mit der Bank über eine Umschuldung|Der Vorstand prüft Umschuldung, Verkauf von Anlagen und frisches Kapital|Alle Wege, die Lücke zu schließen, prüft {f|nom} jetzt][ – die Entscheidung fällt vor Ablauf der Frist| – Löhne {ort} und Lieferanten haben Vorrang| – {kunden} werden weiter beliefert].',
        '[Bis zur Frist|Vor Handelstag {frist}|In den nächsten Tagen] [schließt {f|nom} die Lücke|entscheidet der Vorstand über Umschuldung oder neues Kapital|legt {f|nom} der Bank einen Plan vor][; die Gründergruppe wird laufend informiert| – die Arbeit {ort} läuft weiter|].',
      ],
      lage_sonst: ['[Eine Krise trifft {f|akk}|{f|nom} steht vor einer schwierigen Lage|Eine ernste Lage beschäftigt den Vorstand {f|gen}]; [wir nehmen das ernst|wir informieren offen][ – auch {kunden}|].'],
      tun_sonst: ['[Der Vorstand entscheidet in Kürze, wie es weitergeht|{f|nom} arbeitet an einer Lösung|Die Entscheidung {f|gen} fällt in den nächsten Tagen][ – {kunden} bleiben auf dem Laufenden| – die Teams {ort} sind eingebunden|].'],
      schluss: [
        '[Über weitere Schritte informiert {f|nom}, sobald es Neues gibt|Über jeden weiteren Schritt berichtet {f|nom}|Neue Erkenntnisse teilt {f|nom} sofort mit][ – offen und ohne Beschönigung| – das sind wir {kunden|dat} schuldig| – auch den Teams {ort}].',
        '[Eine Aussage zum Aktienkurs {f|gen}|Eine Prognose {f|gen}|Eine Einschätzung zum Kurs {f|gen}] [macht der Vorstand dazu nicht|gehört nicht in diese Erklärung][ – es geht um die Lage {ort}| – es zählt, was {f|nom} für {kunden|akk} tut|].',
        '[Fragen beantwortet der Vorstand|Für Rückfragen steht der Vorstand bereit|Ansprechpartner bei {f|dat} ist der Vorstand][ – {f|nom} versteckt sich nicht| – auch für die Presse| – auch für {kunden|akk}].',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'krisenerkl');
      const art = d.one(['rueckruf', 'datenleck', 'streik', 'grosskunde', 'abwerbung', 'lieferengpass', 'tarif', 'liquiditaet']);
      const T = { rueckruf: 'Produktrückruf', datenleck: 'Datenleck', streik: 'Streikdrohung', grosskunde: 'Großkunde springt ab', abwerbung: 'Abwerbung', lieferengpass: 'Lieferengpass', tarif: 'Tarifrunde', liquiditaet: 'Liquiditätslücke' };
      return { ...firmaMitBranche(d), art, titel: T[art], region: d.r() < 0.8 ? d.one(Object.keys(REGION_ORT)) : null, ...(art === 'liquiditaet' ? { luecke: mio(d.int(5, 400) * 1e5), frist: d.int(20, 400) } : {}) };
    },
  },

  // ==================================================================== 5. Produktstart
  /** Daten: {firma, branche, produkt, gross, klasse: einstieg|mitte|premium | null, nr (Zahl der Einführungen), aktiv (Produkte am Markt)} */
  firmproduktstart: {
    einmal,
    label: 'Pressetext zur Markteinführung', len: [120, 620],
    check: { facts, forbid: ADVICE },
    vars(d, h) {
      const b = branche(d.branche);
      const kl = ['einstieg', 'mitte', 'premium'].includes(d.klasse) ? d.klasse : 'keine';
      return { f: firmaN(d.firma), kl, gross: !!d.gross, klein: !d.gross, kunden: fp(h, d, b.kunden, 'kunden'), nutzen: fp(h, d, b.nutzen ?? ['erleichtert die tägliche Arbeit'], 'nutzen'), ort: fp(h, d, b.ort, 'ort'), stolz: fp(h, d, b.stolz, 'stolz'), markt: fp(h, d, b.markt ?? ['Markt'], 'markt'), sektor: sektorName(d.branche),
        erst: Number(d.nr) <= 1, nr: Math.max(1, Number(d.nr) || 1), mehr: Number(d.nr) > 1, aktiv: Math.max(1, Number(d.aktiv) || 1), viele: Number(d.aktiv) > 1 };
    },
    rules: {
      text: ['<kopf> <nutzen> <klasse_{kl}> [?50:<zahl>] <schluss>', '<kopf> <klasse_{kl}> <nutzen> <zahl>', '<kopf> <nutzen> <zahl> [?60:<schluss>]', '<kopf> <nutzen> <klasse_{kl}>'],
      kopf: [
        '{f|nom} [bringt {produkt} auf den Markt|führt {produkt} ein|startet den Verkauf von {produkt}][?gross: – ein großer Wurf aus mehreren Entwicklungsstufen].',
        '[Markteinführung|Neu am Markt|Produktstart] bei {f|dat}: {produkt} [ist ab sofort erhältlich|geht in den Verkauf|steht bereit][?gross: – das bisher größte Projekt der Firma|].',
        '[Ab sofort|Von heute an|Ab dieser Woche] [gibt es|liefert {f|nom}|verkauft {f|nom}] {produkt}[ für {kunden|akk}| auf dem {markt}|].',
        '[Aus dem Projekt wird ein Produkt|Die Entwicklung ist abgeschlossen|Nach der letzten Prüfung ist es so weit]: {f|nom} [stellt|präsentiert] {produkt} [vor|der Öffentlichkeit vor][?gross:, einen großen Wurf|].',
      ],
      nutzen: [
        '{produkt} {nutzen}[ – gedacht für {kunden|akk}| und richtet sich an {kunden|akk}|].',
        '[Für {kunden|akk}|Gerade für {kunden|akk}|Vor allem für {kunden|akk}] [ist das Neue gemacht|zählt dabei eines|ist der Nutzen klar]: {produkt} {nutzen}.',
        '[Was es kann|Der Kern|Worum es geht]: {produkt} {nutzen}[ – entwickelt {ort}| – gebaut mit Sinn für {stolz}|].',
      ],
      klasse_einstieg: ['[Preislich|Beim Preis|Im Preis] [zielt|richtet sich] {produkt} [auf das Einstiegssegment|auf Kundschaft, die genau rechnet|auf den breiten Markt][ – günstig, aber solide|].'],
      klasse_mitte: ['[Preislich|Beim Preis|Im Preis] [liegt|steht] {produkt} in der Mittelklasse[ – solide Qualität zu einem fairen Preis| – für den Alltag gemacht|].'],
      klasse_premium: ['[Preislich|Beim Preis|Im Preis] [zielt|richtet sich] {produkt} [auf das Spitzensegment|auf anspruchsvolle Kundschaft|nach oben][ – Qualität hat ihren Preis| – mit dem Anspruch auf {stolz}|].'],
      klasse_keine: ['[Gebaut|Entwickelt|Erdacht] [wurde|ist] {produkt} [mit Blick auf {stolz}|{ort}|für den Alltag von {kunden|datpl}][, wie es zur Branche {sektor} passt|].'],
      zahl: [
        { if: 'erst', t: ['[Es ist|Das ist] die erste Markteinführung {f|gen}[ – ein Meilenstein für das ganze Team| – entsprechend groß ist die Freude {ort}|].', '[Mit diesem Start|Mit {produkt}] hat {f|nom} [das erste eigene Produkt am Markt|zum ersten Mal ein eigenes Produkt im Verkauf][ – ein Tag zum Feiern {ort}|].'] },
        { if: 'mehr & viele', t: ['[Es ist die {nr|ordnom} Markteinführung|Das ist die {nr|ordnom} Einführung] {f|gen}; [jetzt stehen {aktiv} Produkte am Markt|am Markt sind nun {aktiv} Produkte der Firma][ – die Palette wächst|].', '[Damit|Mit diesem Start] [hat {f|nom} {aktiv} Produkte am Markt|stehen {aktiv} Produkte {f|gen} im Verkauf][ – es ist die {nr|ordnom} Einführung|].'] },
        { if: 'mehr & !viele', t: ['[Es ist die {nr|ordnom} Markteinführung|Das ist die {nr|ordnom} Einführung] {f|gen}[ – das neue Produkt übernimmt jetzt die Bühne| – mit der Erfahrung aus den früheren Starts|].'] },
      ],
      schluss: [
        '[Wie sich {produkt} schlägt|Was {produkt} bringt|Ob {produkt} überzeugt], [zeigen die nächsten Quartalsberichte|entscheiden {kunden}|wird sich im Absatz zeigen][ – eine Prognose geben wir nicht|].',
        '[Den Lebenszyklus|Anlauf, Reife und Pflege] [von {produkt}|des neuen Produkts] [verfolgt der Vorstand unter „Produkte & Projekte“|zeigt die Firma im Bereich Produkte][ – im Anlauf wirkt es erst teilweise|].',
        '[Die Teams {ort}|Das Projektteam|Die Entwicklung] [freuen sich auf die ersten Rückmeldungen|haben lange darauf hingearbeitet|sind stolz auf den Start][ – jetzt sind {kunden} am Zug|].',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'start');
      const PROD = ['Nordlicht', 'Glutspeicher', 'Pfeilantrieb', 'Lumensensor', 'Windspeicher', 'Kettenlager', 'Echoformat', 'Vitaldiagnostik', 'Faserantenne', 'Seeadler', 'Morgenrot', 'Heizfuchs', 'Wärmewächter', 'Taktgeber', 'Kranichzug'];
      const nr = d.int(1, 9);
      return { ...firmaMitBranche(d), produkt: d.one(PROD), gross: d.r() < 0.3, klasse: d.r() < 0.8 ? d.one(['einstieg', 'mitte', 'premium']) : null, nr, aktiv: Math.max(1, Math.min(nr, d.int(1, 5))) };
    },
  },

  // ==================================================================== 6. Fragen der Analysten (Vorbereitung der Telefonkonferenz)
  /**
   * Daten: {thema: zahlen|umsatz|sonder|verschuldung|personal, firma, branche, haus, quartal, eps („1,23“), konsens,
   * lage: ueber|unter|auf, umsatz, umsatzVor | null, umsatzPlus, bereinigt, ergebnis, sonder (mit Vorzeichen), faktor
   * („2,8“), mitarbeiter, vorher}. Text: eine Frage (endet mit „?“).
   */
  firmanalystenfragen: {
    label: 'Telefonkonferenz: Frage der Analysten (mit Zahlen)', len: [50, 320],
    check: { facts, forbid: ADVICE },
    vars(d) { return { t: THEMEN.includes(d.thema) ? d.thema : 'zahlen', f: firmaN(d.firma), hatHaus: !!d.haus, ueber: d.lage === 'ueber', unter: d.lage === 'unter', auf: d.lage === 'auf', hatVor: !!d.umsatzVor, plus: !!d.umsatzPlus, mehr: !!d.mehr }; },
    rules: {
      text: ['<vor> <frage_{t}>', '<frage_{t}>', '<vor> <frage_{t}>'],
      vor: [{ if: 'hatHaus', t: ['[Eine Frage von {haus}|{haus} fragt|Aus Sicht von {haus}|Für {haus} meldet sich die Analystin|{haus} hakt nach]:'] }, { if: '!hatHaus', t: ['[Eine Analystin fragt|Ein Analyst fragt|Aus dem Kreis der Analysten|Erste Wortmeldung]:'] }],
      frage_zahlen: [
        { if: 'unter', t: ['[Bereinigt|Je Aktie bereinigt] [lagen Sie|kamen Sie] mit {eps} € unter dem Konsens von {konsens} € – [was hat gefehlt|woran lag es|was ist im Quartal {quartal} schiefgelaufen], und ist das einmalig?', 'Der Gewinn je Aktie (bereinigt) von {eps} € blieb unter den erwarteten {konsens} € – [welcher Teil davon wiederholt sich|wo setzen Sie an|was ändern Sie]?'] },
        { if: 'ueber', t: ['[Bereinigt|Je Aktie bereinigt] [lagen Sie|kamen Sie] mit {eps} € über dem Konsens von {konsens} € – [was hat getragen|woher kam der Rückenwind|was lief im Quartal {quartal} besser als gedacht], und ist das wiederholbar?', 'Der Gewinn je Aktie (bereinigt) von {eps} € übertraf die erwarteten {konsens} € – [wie viel davon ist nachhaltig|was war der Treiber|bleibt das so]?'] },
        { if: 'auf', t: ['Mit {eps} € bereinigt je Aktie [trafen Sie den Konsens|lagen Sie genau auf dem Konsens|landeten Sie genau beim Konsens] von {konsens} € – [wo sehen Sie im nächsten Quartal Bewegung|was müsste passieren, damit Sie darüber liegen|wie stabil ist dieses Niveau]?'] },
      ],
      frage_umsatz: [
        { if: 'hatVor & plus', t: ['Der Umsatz laut Bericht stieg von {umsatzVor} auf {umsatz} – [woher kommt das Wachstum|welche Kunden stehen dahinter|wie viel davon kommt aus neuen Produkten]?', '[Sie melden|Im Bericht stehen] {umsatz} Umsatz nach {umsatzVor} im Vorquartal – [hält dieses Tempo|was treibt den Zuwachs|wie belastbar ist das]?'] },
        { if: 'hatVor & !plus', t: ['Der Umsatz laut Bericht sank von {umsatzVor} auf {umsatz} – [was ist weggebrochen|welche Kunden fehlen|wie wollen Sie das aufholen]?', '[Sie melden|Im Bericht stehen] nur noch {umsatz} Umsatz nach {umsatzVor} im Vorquartal – [ist das eine Delle oder ein Trend|wo setzen Sie an|was erwarten Sie von der Kundschaft]?'] },
        { if: '!hatVor', t: ['[Sie melden|Im Bericht stehen] {umsatz} Umsatz laut Bericht für {quartal} – [wie verteilt sich das auf Ihre Kunden|was trägt den Umsatz|wie abhängig sind Sie von einzelnen Abnehmern]?'] },
      ],
      frage_sonder: ['Das berichtete Ergebnis von {ergebnis} weicht vom bereinigten Ergebnis von {bereinigt} ab, die Sondereffekte betragen {sonder} – [was steckt dahinter|kommt davon noch etwas nach|wie sicher sind Sie, dass das einmalig ist]?', '[Zu den Sondereffekten|Eine Frage zu den Sondereffekten]: {sonder} zwischen bereinigt {bereinigt} und berichtet {ergebnis} – [welche Posten sind das|wiederholt sich das|was davon ist Kasse, was nur Buchung]?'],
      frage_verschuldung: ['Ihre Nettoverschuldung liegt beim {faktor}-fachen des operativen Ergebnisses – [planen Sie, Schulden abzubauen|wie viel Spielraum bleibt Ihnen|wie reagiert die Bank darauf]?', '[Zur Bilanz|Eine Frage zur Finanzierung]: Schulden beim {faktor}-fachen EBITDA – [wann wollen Sie das senken|reicht der Kreditrahmen|was bedeutet das für Investitionen]?'],
      frage_personal: [
        { if: 'mehr', t: ['Die Zahl der Mitarbeitenden stieg von {vorher} auf {mitarbeiter} – [rechnet sich das schon|wann zeigt sich das im Umsatz|wie teuer ist der Aufbau]?', '[Zum Personal|Eine Frage zur Belegschaft]: von {vorher} auf {mitarbeiter} Mitarbeitende – [wofür brauchen Sie die Leute|bleibt es dabei|wie steuern Sie die Lohnkosten]?'] },
        { if: '!mehr', t: ['Die Zahl der Mitarbeitenden sank von {vorher} auf {mitarbeiter} – [ist der Abbau abgeschlossen|was kostet er|leidet darunter die Lieferfähigkeit]?', '[Zum Personal|Eine Frage zur Belegschaft]: von {vorher} auf {mitarbeiter} Mitarbeitende – [war das geplant|wo fehlen jetzt Leute|kommen weitere Schritte]?'] },
      ],
    },
    beispiel(i) { return analystenBeispiel(i); },
  },
  /** Antwort des Vorstands auf eine Frage (dieselben Daten wie firmanalystenfragen) */
  'firmanalystenfragen.antwort': {
    einmal, einmalWir: true,
    llm: 'firmanalystenfragen', label: 'Telefonkonferenz: Antwort des Vorstands (mit Zahlen)', len: [50, 360],
    check: { facts, forbid: ADVICE },
    vars(d, h) { const b = branche(d.branche); return { t: THEMEN.includes(d.thema) ? d.thema : 'zahlen', f: firmaN(d.firma), ueber: d.lage === 'ueber', unter: d.lage === 'unter', auf: d.lage === 'auf', hatVor: !!d.umsatzVor, plus: !!d.umsatzPlus, mehr: !!d.mehr, kunden: fp(h, d, b.kunden, 'kunden'), ort: fp(h, d, b.ort, 'ort'), sorge: sorgeN(h.pick(b.sorge, 'sorge')) }; },
    rules: {
      text: ['<antw_{t}> [?50:<nach>]', '<antw_{t}> <nach>', '<antw_{t}>'],
      nach: [
        '[Eine Prognose für den Kurs {f|gen} gibt der Vorstand nicht|Zum Kurs {f|gen} äußert sich der Vorstand nicht|Kursaussagen macht {f|nom} keine][ – die Zahlen stehen im Bericht| – entscheidend ist das Grundgeschäft| – es zählt der Betrieb].',
        '[Die Einzelheiten stehen im Quartalsbericht {f|gen}|Alles Weitere zeigt der nächste Bericht {f|gen}|Mehr dazu legt {f|nom} mit den nächsten Zahlen vor][ – auch zu den Kunden| – samt dem Stand der Projekte|].',
        '[Für {kunden|akk} ändert sich dadurch nichts|Das Geschäft {ort} läuft weiter wie geplant|Im Blick behalten wir {sorge|akk}][ – Kursaussagen machen wir keine| – die Zahlen dazu folgen im nächsten Bericht|; mehr sagen wir zum Kurs nicht].',
      ],
      antw_zahlen: [
        { if: 'unter', t: [
          '[Mit {eps} € je Aktie bereinigt ist der Vorstand {f|gen} nicht zufrieden|{eps} € bereinigt je Aktie sind weniger als die {konsens} € im Konsens, das sagt {f|nom} offen]; [ein Teil kam aus {sorge|dat}|der Rückstand kommt aus dem Grundgeschäft {ort}|das Geschäft mit {kunden|datpl} blieb hinter dem Plan][, und daran arbeitet {f|nom}|].',
          '[Offen gesagt|Ehrlich gesagt|Ohne Umschweife]: [{eps} € gegen {konsens} € ist ein Rückstand für {f|akk}|mit {eps} € je Aktie hat {f|nom} den Konsens von {konsens} € verfehlt], [die Ursachen sind benannt|die Gegenmaßnahmen laufen {ort}|{kunden} haben weniger abgenommen als geplant].',
          '[Der Rückstand der {eps} € auf den Konsens von {konsens} €|Die Lücke zwischen {eps} € je Aktie und {konsens} €] [hat vor allem mit {sorge|dat} zu tun|kommt aus schwächeren Aufträgen von {kunden|datpl}|liegt am Grundgeschäft {ort}][ – {f|nom} steuert gegen| – das will {f|nom} im nächsten Quartal besser machen|].',
        ] },
        { if: 'ueber', t: [
          '[Mit {eps} € bereinigt je Aktie liegt {f|nom} über den {konsens} € im Konsens|{eps} € bereinigt sind mehr als die erwarteten {konsens} €]; [getragen hat vor allem das Geschäft mit {kunden|datpl}|der Rückenwind kam aus dem Betrieb {ort}][ – ob das so bleibt, verspricht {f|nom} nicht| – {sorge} bleibt trotzdem ein Thema|].',
          '[Der Vorstand {f|gen} freut sich über {eps} € je Aktie bereinigt|{eps} € bereinigt nach einem Konsens von {konsens} € sind für {f|akk} ordentlich], [das Grundgeschäft {ort} hat getragen|{kunden} haben mehr abgenommen][, {f|nom} bleibt trotzdem vorsichtig| – wachsam bleibt {f|nom} bei {sorge|dat}|].',
          '[Getragen haben die {eps} € je Aktie|Ermöglicht haben die {eps} € je Aktie bereinigt|Zum Plus der {eps} € gegenüber {konsens} € beigetragen haben] [vor allem {kunden}|die Teams {ort}|Aufträge von {kunden|datpl}][ – ob {f|nom} das wiederholt, zeigt das nächste Quartal| – mehr verspricht {f|nom} nicht|].',
        ] },
        { if: 'auf', t: [
          '[Mit {eps} € bereinigt liegt {f|nom} genau im Konsens von {konsens} €|{eps} € je Aktie bereinigt sind das, was der Konsens für {f|akk} erwartet hat]; [das Geschäft {ort} läuft planmäßig|Überraschungen bei {kunden|datpl} gab es keine][ – daran will {f|nom} anknüpfen|].',
          '[Planmäßig|Wie erwartet|Ohne Überraschung] [kam {f|nom} auf {eps} € je Aktie bereinigt|lieferte {f|nom} mit {eps} € die {konsens} € des Konsens][ – getragen von {kunden|datpl}| – das Grundgeschäft {ort} ist stabil|].',
        ] },
      ],
      antw_umsatz: [
        { if: 'hatVor & plus', t: [
          '[Der Zuwachs von {umsatzVor} auf {umsatz}|Das Plus auf {umsatz} Umsatz laut Bericht] [kommt vor allem aus dem Geschäft mit {kunden|datpl}|stammt aus mehr Aufträgen {ort}|ist ein Erfolg der Teams {f|gen}][; wie lange das trägt, zeigen die nächsten Quartale| – {f|nom} bleibt vorsichtig|].',
          '[{kunden} haben {f|dat} mehr abgenommen|Die Arbeit {ort} hat sich ausgezahlt|Neue Aufträge von {kunden|datpl} kamen hinzu]: [von {umsatzVor} auf {umsatz} Umsatz laut Bericht|{umsatz} nach {umsatzVor} im Vorquartal][ – das Tempo verspricht {f|nom} nicht|].',
        ] },
        { if: 'hatVor & !plus', t: [
          '[Der Rückgang von {umsatzVor} auf {umsatz}|Das Minus auf {umsatz} Umsatz laut Bericht] [kommt vor allem aus dem Geschäft mit {kunden|datpl}|hat mit {sorge|dat} zu tun|trifft vor allem die Teams {ort}][; {f|nom} arbeitet daran, das aufzuholen| – {f|nom} sieht darin eine Delle, keinen Trend|].',
          '[{kunden} haben bei {f|dat} weniger bestellt|Die Aufträge {ort} sind zurückgegangen|Gebremst {sorge|num:hat:haben} {f|akk} auch {sorge|nom}]: [von {umsatzVor} auf {umsatz} Umsatz laut Bericht|{umsatz} nach {umsatzVor} im Vorquartal][ – {f|nom} steuert gegen|].',
        ] },
        { if: '!hatVor', t: [
          '[Die {umsatz} Umsatz laut Bericht|Der Umsatz von {umsatz}] [kommen vor allem von {kunden|datpl}|verteilen sich bei {f|dat} auf mehrere Abnehmer|stammen zum großen Teil aus der Arbeit {ort}][; einzelne Kunden nennt {f|nom} nicht|].',
          '[Getragen wird der Umsatz von {umsatz}|Den Umsatz laut Bericht von {umsatz} tragen] [vor allem {kunden}|die Teams {ort}][ – eine Abhängigkeit von einzelnen Abnehmern sieht {f|nom} nicht| – Namen nennt {f|nom} keine|].',
        ] },
      ],
      antw_sonder: [
        '[Die Sondereffekte von {sonder}|Die Sondereffekte von {sonder} zwischen bereinigt {bereinigt} und berichtet {ergebnis}] [stammen aus Entscheidungen des Vorstands {f|gen}|sind einmalige Posten aus Projekten und Maßnahmen {f|gen}][ – sie gehören nicht zum Grundgeschäft {ort}|; im Geschäft mit {kunden|datpl} wiederholen sie sich nicht].',
        '[Bereinigt stehen bei {f|dat} {bereinigt}, berichtet {ergebnis}|Zwischen {bereinigt} bereinigt und {ergebnis} berichtet liegen bei {f|dat} {sonder}][ – das sind einmalige Posten| – den Weg zeigt die Gewinnbrücke im Firmenporträt| – das Grundgeschäft {ort} ist davon nicht berührt].',
        '[Einmalig sind die {sonder}|Mit dem Grundgeschäft haben die {sonder} nichts zu tun|Für {f|akk} sind die {sonder} Sondereffekte] – [das bereinigte Ergebnis von {bereinigt} zeigt die Lage {ort}|bereinigt bleiben {bereinigt}, berichtet {ergebnis}][, und das trägt das Geschäft mit {kunden|datpl}|].',
      ],
      antw_verschuldung: [
        '[Das {faktor}-fache des operativen Ergebnisses|Eine Verschuldung beim {faktor}-fachen EBITDA] [ist dem Vorstand {f|gen} bewusst|ist höher, als {f|nom} es will|steht bei {f|dat} oben auf der Liste][ – {f|nom} baut Schulden ab, sobald die Kasse es erlaubt| – die Bank kennt den Plan {f|gen}| – Investitionen {ort} prüft {f|nom} genau].',
        '[Schulden abbauen will {f|nom}|Den Faktor von {faktor} senkt {f|nom}|Der Kreditrahmen {f|gen} reicht] [Schritt für Schritt|aus dem laufenden Geschäft mit {kunden|datpl}|ohne den Betrieb {ort} zu bremsen][ – beim {faktor}-fachen EBITDA bleibt es nicht| – die Bank ist eingebunden|].',
      ],
      antw_personal: [
        { if: 'mehr', t: [
          '[{f|nom} hat von {vorher} auf {mitarbeiter} Mitarbeitende aufgestockt|Die {mitarbeiter} Mitarbeitenden braucht {f|nom}], [weil die Arbeit {ort} gewachsen ist|um {kunden|akk} zu beliefern][ – die Lohnkosten stehen in der Zeile Personal| – das rechnet sich mit den Aufträgen|].',
          '[Gebraucht werden die neuen Leute {ort}|Für {kunden|akk} braucht {f|nom} mehr Hände|Mehr Aufträge verlangen mehr Personal bei {f|dat}]: [von {vorher} auf {mitarbeiter} Mitarbeitende|{mitarbeiter} statt {vorher} Mitarbeitende][ – die Lohnkosten steuert {f|nom} eng|].',
        ] },
        { if: '!mehr', t: [
          '[{f|nom} ist von {vorher} auf {mitarbeiter} Mitarbeitende kleiner geworden|Der Schritt auf {mitarbeiter} Mitarbeitende war für {f|akk} nötig], [weil die Auslastung {ort} gesunken ist|wegen {sorge|gen}][ – die Lieferfähigkeit für {kunden|akk} bleibt| – weitere Schritte plant {f|nom} nicht|].',
          '[Schmerzhaft war der Abbau|Leicht gefallen ist {f|dat} das nicht|Nötig war der Schritt {ort}]: [von {vorher} auf {mitarbeiter} Mitarbeitende|{mitarbeiter} statt {vorher} Mitarbeitende][ – {kunden} beliefert {f|nom} weiter| – die Kosten stehen in der Zeile Personal|].',
        ] },
      ],
    },
    beispiel(i) { return analystenBeispiel(i); },
  },

  // ==================================================================== 7. Rede zur Hauptversammlung
  /**
   * Daten: {firma, branche, quartal (letzter Bericht), quartale (1–4), umsatz (Summe), ergebnis (ohne Vorzeichen),
   * verlust, bereinigt (mit Vorzeichen), mitarbeiter, punkte: [Titel der Tagesordnung], dividende („0,50 €“) | null}
   */
  firmhvrede: {
    einmal, einmalWir: true, einmalAbstand: 3,   // langer Text: voller Name höchstens einmal je drei Sätze
    label: 'Rede des Vorstands zur Hauptversammlung', len: [220, 1200],
    check: { facts, forbid: ADVICE },
    vars(d, h) {
      const b = branche(d.branche);
      const pk = (d.punkte ?? []).map(String).filter(Boolean).slice(0, 5);
      return { f: firmaN(d.firma), pk, hatPk: pk.length > 0, einPk: pk.length === 1, mehrPk: pk.length > 1, pkAkk: pk.length === 1 ? 'den Punkt' : 'die Punkte', pkZu: pk.length === 1 ? 'zum Punkt' : 'zu den Punkten', pkBei: pk.length === 1 ? 'beim Punkt' : 'bei den Punkten', voll: Number(d.quartale) >= 4, teil: Number(d.quartale) < 4, q: Math.max(1, Number(d.quartale) || 1), verlust: !!d.verlust, gewinn: !d.verlust, hatDiv: !!d.dividende,
        stolz: fp(h, d, b.stolz, 'stolz'), kunden: fp(h, d, b.kunden, 'kunden'), ort: fp(h, d, b.ort, 'ort'), sorge: sorgeN(h.pick(b.sorge, 'sorge')), sektor: sektorName(d.branche) };
    },
    rules: {
      text: [
        '<anrede> <zahlen> <leute> <tagesordnung> <schluss>',
        '<anrede> <leute> <zahlen> <tagesordnung> <schluss>',
        '<anrede> <zahlen> <tagesordnung> <leute>',
      ],
      wir: WIR,
      anrede: [
        '[Sehr geehrte|Liebe] Aktionärinnen und Aktionäre {f|gen}, [willkommen zur Hauptversammlung|ich begrüße Sie zur Hauptversammlung|schön, dass Sie gekommen sind][ – im Namen des ganzen Vorstands| – auch im Namen der Belegschaft {ort}|].',
        '[Meine Damen und Herren|Verehrte Anteilseignerinnen und Anteilseigner|Liebe Mitaktionärinnen und Mitaktionäre], [ich freue mich|der Vorstand {f|gen} freut sich], Sie [heute|zu dieser Hauptversammlung|hier] [zu begrüßen|willkommen zu heißen][ – {f|nom} legt Ihnen Rechenschaft ab|].',
        '[Willkommen|Herzlich willkommen|Guten Tag] [zur Hauptversammlung {f|gen}|bei {f|dat}], [liebe Aktionärinnen und Aktionäre|meine Damen und Herren][ – Sie sind die Eigentümer dieses Hauses, und Ihnen schulden wir Rechenschaft| – heute legen wir Rechenschaft ab|].',
        '{f|nom} [begrüßt Sie|heißt Sie willkommen] zur Hauptversammlung[, liebe Aktionärinnen und Aktionäre|, meine Damen und Herren][ – ich spreche für den ganzen Vorstand| – danke, dass Sie da sind|].',
        '[Es ist mir eine Freude|Es ist mir eine Ehre|Gern stehe ich heute vor Ihnen], [Sie als Eigentümer {f|gen} zu begrüßen|für den Vorstand {f|gen} zu sprechen][ – ein Jahr in der Branche {sektor} liegt hinter uns|].',
      ],
      zeit: [{ if: 'voll', t: ['in den letzten vier Quartalen', 'über die vier Quartale bis {quartal}', 'im Jahr bis zum Quartal {quartal}'] }, { if: 'teil', t: ['in den {q} Quartalen seit dem Börsengang', 'in den {q} Quartalen bis {quartal}', 'seit dem Börsengang, in {q} Quartalen mit Bericht'] }],
      zahlen: [
        { if: 'gewinn', t: [
          '{f|nom} hat <zeit> [einen Umsatz laut Bericht von {umsatz} erzielt|{umsatz} Umsatz laut Bericht erwirtschaftet]; das Ergebnis (berichtet) lag bei {ergebnis}, bereinigt bei {bereinigt}.',
          '[Die Zahlen {f|gen} sprechen eine klare Sprache|Zuerst die Zahlen {f|gen}|Lassen Sie mich mit den Zahlen {f|gen} beginnen]: {umsatz} Umsatz laut Bericht und {ergebnis} Ergebnis (berichtet) <zeit>[, bereinigt waren es {bereinigt}|; bereinigt um Sondereffekte {bereinigt}].',
          '[Mit {kunden|datpl}|Im Geschäft mit {kunden|datpl}|Getragen von {kunden|datpl}] [hat {f|nom}|erzielte {f|nom}] <zeit> {umsatz} Umsatz laut Bericht; [unter dem Strich|als Ergebnis (berichtet)] [stehen|bleiben] {ergebnis}, bereinigt {bereinigt}.',
        ] },
        { if: 'verlust', t: [
          '{f|nom} hat <zeit> [einen Umsatz laut Bericht von {umsatz} erzielt|{umsatz} Umsatz laut Bericht erwirtschaftet], [doch unter dem Strich steht ein Verlust (berichtet) von {ergebnis}|aber das berichtete Ergebnis ist ein Verlust von {ergebnis}]; bereinigt [waren es {bereinigt}|stehen {bereinigt}].',
          '[Ich will nichts beschönigen|Lassen Sie mich offen sein|Zuerst die Zahlen {f|gen}, auch die unbequemen]: {umsatz} Umsatz laut Bericht, aber ein Verlust (berichtet) von {ergebnis} <zeit>[; bereinigt {bereinigt}|, bereinigt {bereinigt}].',
          '[Belastet hat uns {sorge|nom}|Gegen {sorge|akk} kam {f|nom} nicht an|Schwer wog {sorge|nom}]: <zeit> {umsatz} Umsatz laut Bericht, aber ein Verlust (berichtet) von {ergebnis}[; bereinigt {bereinigt}|, bereinigt {bereinigt}].',
        ] },
      ],
      leute: [
        '[Hinter diesen Zahlen stehen|Möglich gemacht haben das|Das verdanken wir] {mitarbeiter} Mitarbeitende[ {ort}| an den Standorten {f|gen}|][ – ihnen gilt mein erster Dank| – sie stehen für {stolz}|].',
        '[Die Belegschaft {f|gen}|Das Team {f|gen}] [zählt {mitarbeiter} Menschen|umfasst {mitarbeiter} Köpfe laut Buchhaltung], die jeden Tag für {kunden|akk} arbeiten[ – {ort} wie in der Verwaltung|; dafür danke ich ihnen von Herzen|].',
        '[Ob {ort} oder in der Verwaltung|Jeden Tag {ort}|Für {kunden|akk}]: [{mitarbeiter} Mitarbeitende tragen {f|akk}|{mitarbeiter} Mitarbeitende geben jeden Tag ihr Bestes][ – mein Dank gilt jeder und jedem Einzelnen| – sie stehen für {stolz}|].',
        '[Mein Dank gilt|Ein großer Dank geht an|Danken möchte ich] den {mitarbeiter} Mitarbeitenden {f|gen}[ – besonders {ort}| – sie stehen für {stolz}|].',
      ],
      tagesordnung: [
        { if: 'hatPk', t: [
          '[Heute entscheiden Sie über {pkAkk}|Zur Abstimmung stellen wir heute {pkAkk}|Auf der Tagesordnung finden Sie {pkAkk}] {pk|liste}[?hatDiv:; die vorgeschlagene Sonderdividende beträgt {dividende} je Aktie][ – die Spitze {f|gen} wirbt um Ihre Zustimmung| – jede Stimme zählt, auch für die Teams {ort}| – es geht um die Zukunft {f|gen} in der Branche {sektor}| – auch die Teams {ort} schauen auf Ihr Votum| – für {kunden|akk} ändert das nichts an unserem Anspruch].',
          '[Ich bitte Sie um Ihr Votum {pkZu}|Ihre Stimme braucht {f|nom} für {pkAkk}|Um Ihre Zustimmung bitten wir {pkBei}] {pk|liste}[?hatDiv: (Sonderdividende {dividende} je Aktie)][; die Unterlagen {f|gen} liegen Ihnen vor| – {f|nom} legt alles offen| – damit {f|nom} bei {stolz} bleiben kann| – im Sinne von {kunden|datpl} und Belegschaft| – {sorge} gehört in die Aussprache].',
          '[Abgestimmt wird heute über {pkAkk}|Ihr Votum erbitten wir {pkZu}|Entscheiden werden Sie über {pkAkk}] {pk|liste}[?hatDiv: – vorgeschlagen ist eine Sonderdividende von {dividende} je Aktie][; der Aufsichtsrat {f|gen} unterstützt die Vorschläge| – das Geschäft {ort} geht derweil weiter| – {sorge} gehört zur Aussprache dazu| – {stolz} soll das Ergebnis bleiben].',
          '[Bevor Sie abstimmen|Vor der Abstimmung|Für die Abstimmung] [noch ein Wort zur Tagesordnung|ein Blick auf die Tagesordnung]: Es geht um {pkAkk} {pk|liste}[?hatDiv:, die Sonderdividende liegt bei {dividende} je Aktie][ – der Vorstand {f|gen} steht dahinter| – Fragen dazu beantworte ich gern| – im Interesse von {kunden|datpl} und Belegschaft| – mit Blick auf {sorge|akk}].',
        ] },
        { if: '!hatPk', t: ['[Die Tagesordnung {f|gen} ist kurz|Heute geht es vor allem um die Entlastung des Vorstands {f|gen}|Viel steht heute bei {f|dat} nicht zur Abstimmung][ – umso mehr Zeit für Ihre Fragen|].'] },
      ],
      schluss: [
        '[Für die Zukunft|Für die kommenden Quartale|Nach vorn] [setzt {f|nom} auf|bleibt {f|nom} bei|konzentriert sich {f|nom} auf] {stolz}[; wachsam bleiben wir bei {sorge|dat}| – eine Prognose für den Kurs gebe ich nicht|].',
        '[Ich danke Ihnen für Ihr Vertrauen|Danke, dass Sie {f|dat} die Treue halten|Ich danke Ihnen für Ihre Aufmerksamkeit|Danke, dass Sie heute gekommen sind] – [{stolz} bleibt unser Maßstab|im nächsten Jahr berichten wir wieder, auch über {sorge|akk}|für {kunden|akk} arbeiten wir weiter|in der Branche {sektor} bleiben wir wachsam]; [jetzt haben Sie das Wort|nun freue ich mich auf Ihre Fragen|ich beantworte gern Ihre Fragen].',
        '[Im Blick behält {f|nom} {sorge|akk}|Sorgen {sorge|num:macht:machen} uns {sorge|nom}|Eine Herausforderung {sorge|num:bleibt:bleiben} {sorge|nom}][, doch <wir> ist vorbereitet|; dazu berichten wir in jedem Quartal|] – [und nun freue ich mich auf Ihre Fragen|jetzt sind Sie am Wort].',
        '[{kunden} vertrauen {f|dat}|Auf {kunden|akk} richtet {f|nom} alles aus|Für {kunden|akk} arbeitet {f|nom} weiter][ – und Sie, liebe Aktionärinnen und Aktionäre, haben jetzt das Wort| – nun beantworte ich gern Ihre Fragen].',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'hvrede');
      const um = d.int(30, 2500) * 1e5, erg = d.int(-80, 400) * 1e5, ber = erg - d.int(-20, 20) * 1e5;
      const P = ['Sonderdividende', 'Kapitalerhöhung', 'Aktiensplit', 'Vergütung des Vorstands', 'Entlastung des Vorstands'];
      const pk = [...d.some(P.slice(0, 4), d.int(0, 2)), 'Entlastung des Vorstands'];
      return { ...firmaMitBranche(d), quartal: quartal(d), quartale: d.r() < 0.7 ? 4 : d.int(1, 3), umsatz: mio(um), ergebnis: mio(Math.abs(erg)), verlust: erg < 0, bereinigt: mio(ber), mitarbeiter: de0(d.int(40, 4000)), punkte: pk, dividende: pk.includes('Sonderdividende') ? `${(d.int(5, 300) / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 })} €` : null };
    },
  },
};

/** Beispieldaten der Analystenfragen (Frage und Antwort) */
function analystenBeispiel(i) {
  const d = dice(i, 'analysten');
  const eps = d.int(-50, 400) / 100, kons = eps + d.int(-40, 40) / 100;
  const lage = eps > kons * 1.005 + 0.004 ? 'ueber' : eps < kons * 0.995 - 0.004 ? 'unter' : 'auf';
  const eur = (x) => x.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace('-', '−');
  const um = d.int(50, 6000) * 1e4, ber = d.int(-100, 900) * 1e4, sp = d.int(-150, 150) * 1e4 || 1e5;
  const vor = d.int(60, 3000), diff = Math.max(10, Math.round(vor * 0.1 * (1 + d.r())));
  const mehr = d.r() < 0.5;
  return {
    thema: d.one(THEMEN), ...firmaMitBranche(d), haus: d.r() < 0.7 ? d.one(ANALYSEHAEUSER) : '', quartal: quartal(d), eps: eur(eps), konsens: eur(kons), lage,
    umsatz: mio(um), ...(() => { const k = 0.7 + d.r() * 0.6; return d.r() < 0.7 ? { umsatzVor: mio(um * k), umsatzPlus: k < 1 } : { umsatzVor: null, umsatzPlus: false }; })(), bereinigt: mio(ber), ergebnis: mio(ber + sp), sonder: sMio(sp),
    faktor: pct1(d.int(21, 60) / 10), mitarbeiter: de0(mehr ? vor + diff : vor - diff), vorher: de0(vor), mehr,
  };
}
// Hilfen für Tests und die Vorlage im Modul
export { CHANCE, RISIKO, THEMEN };
