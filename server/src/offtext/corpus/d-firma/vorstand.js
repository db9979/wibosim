// Gebiet D – Vorstand und Kapitalmarkt der Spielerfirma: Vorstandsbrief zum Quartalsbericht (intern und öffentlich),
// (Gründer-Coach, Investorentag und Telefonkonferenz: kapital.js).
// Daten kommen aus firmai.js (Form siehe jeweils „Daten:“). Zahlen stehen schon formatiert
// in den Daten (Mio. €, €) – der Bestand rechnet nicht.
import { firmaN, branche, sektorName, sorgeN } from './branchen.js';
import { dice, firmName, firmaMitBranche, mio, sMio, quartal, vorQuartal, nichtNull, SEKTOREN } from './beispiele.js';
import { ADVICE } from './gemeinsam.js';

const facts = (d) => JSON.stringify(d);
/** „−1,2 Mio. €“ → −1.2 */
const mioZahl = (s) => Number(String(s).replace(/[−–]/g, '-').replace(/[^\d,+-]/g, '').replace(',', '.')) || 0;
/** Firmenbezug mit wechselnder Wendung: „die Kiesel Werke AG“, „die Firma“, „unser Haus“ (Wir-Form) */
const firmaWir = ['unser Haus', 'die Firma', 'unser Unternehmen', '{f|nom}'];

export const VORSTAND = {
  // ==================================================================== Vorstandsbrief (Gründergruppe)
  /**
   * Daten: {firma, branche, quartal, vorquartal, trend: 'stieg'|'sank'|'gleich', von, bis, operativ, operativVor,
   * einmalig: [{was, betrag}] (fehlt bei älteren Brücken), entfallen: [{was, betrag, belastung}],
   * veraenderung: [{was, betrag}] (ältere Brücken ohne Einzelposten)}
   */
  firmbrief: {
    label: 'Vorstandsbrief zum Quartalsbericht', len: [120, 1000],
    check: { facts, forbid: ADVICE },
    vars(d, h) {
      const b = branche(d.branche);
      const ein = (d.einmalig ?? []).slice(0, 3);
      return {
        f: firmaN(d.firma), stolz: h.pick(b.stolz, 'stolz'), ort: h.pick(b.ort, 'ort'), kunden: h.pick(b.kunden, 'kunden'), sorge: sorgeN(h.pick(b.sorge, 'sorge')), sektor: sektorName(d.branche),
        hatEin: ein.length > 0, ein0: ein[0] ?? null, einRest: ein.slice(1).map((x) => `${x.was} (${x.betrag})`), einListe: ein.map((x) => `${x.was} (${x.betrag})`), mehrEin: ein.length > 1,
        mitBk: Array.isArray(d.einmalig), hatAlt: !Array.isArray(d.einmalig) && (d.veraenderung ?? []).length > 0, keinAlt: !Array.isArray(d.einmalig) && !(d.veraenderung ?? []).length,
        altListe: (d.veraenderung ?? []).slice(0, 3).map((x) => `${x.was} (${x.betrag})`),
        entfMehr: (d.entfallen ?? []).length > 1, entf: (d.entfallen ?? []).slice(0, 2).map((x) => `${x.belastung ? 'die Belastung' : 'der Ertrag'} im Posten ${x.was} (${x.betrag})`), hatEntf: (d.entfallen ?? []).length > 0,
        stieg: d.trend === 'stieg', sank: d.trend === 'sank', gleich: d.trend === 'gleich', hatOp: !!d.operativ, hatOpVor: !!(d.operativ && d.operativVor && d.vorquartal), opSchwach: !!(d.operativ && d.operativVor && mioZahl(d.operativ) < mioZahl(d.operativVor)),
        vq: d.vorquartal ?? 'dem Vorquartal', vqQ: d.vorquartal ? `dem Quartal ${d.vorquartal}` : 'dem Vorquartal', vqVon: d.vorquartal ? `vom Quartal ${d.vorquartal}` : 'vom Vorquartal', vqZu: d.vorquartal ? `zum Quartal ${d.vorquartal}` : 'zum Vorquartal', vqIm: d.vorquartal ? `im Quartal ${d.vorquartal}` : 'im Vorquartal',
      };
    },
    rules: {
      text: [
        '<auftakt> <ergebnis> [?hatOp:<op>] <sonder> [?hatEntf:<entf>] [?50:<schluss>]',
        '<ergebnis> [?hatOp:<op>] <sonder> [?hatEntf:<entf>] <schluss>',
        '<auftakt> <sonder_vorn> <ergebnis> [?hatOp:<op>] [?hatEntf:<entf>]',
        '<ergebnis> <sonder> [?hatEntf:<entf>] [?hatOp:<op>] [?60:<schluss>]',
      ],
      wir: firmaWir,
      auftakt: [
        '[Hier|Anbei|Vorab] [kommt|folgt|steht] [unser|der] [Bericht|Brief|kurze Bericht|Quartalsbrief] [an die Gründergruppe|für euch in der Gründergruppe|an alle in der Gründergruppe] zum Quartal {quartal}[ – geschrieben, solange die Zahlen frisch sind| – wie immer ohne Schönfärberei| – kurz und ohne Umschweife|].',
        '[Das Quartal {quartal} ist abgeschlossen|Die Zahlen für {quartal} liegen vor|Der Quartalsbericht {quartal} ist veröffentlicht|{quartal} ist Geschichte] – [hier die Einordnung des Vorstands|hier unsere Sicht darauf|hier das Wichtigste aus Sicht des Vorstands|Zeit für einen ehrlichen Blick auf die Zahlen|so sehen wir es im Vorstand][ {f|gen}|].',
        '[Liebe|Werte|Hallo] [Gründergruppe|Gründerinnen und Gründer] [{f|gen}|]: [Wir fassen das Quartal {quartal} kurz zusammen|Der Vorstand berichtet über das Quartal {quartal}|Hier ist der Rückblick des Vorstands auf {quartal}|Das Quartal {quartal} in wenigen Sätzen|so lief das Quartal {quartal}|ein kurzer Bericht zum Quartal {quartal}].',
        '[Bevor wir in die nächste Vorstandssitzung gehen|Kurz nach Veröffentlichung der Zahlen|Noch am Tag des Berichts|Mit etwas Abstand zum Bericht] [fassen wir|schildern wir|ordnen wir] das Quartal {quartal} [für die Gründergruppe|für euch|im Kreis der Gründer] [zusammen|ein][ – wie es sich für <wir> gehört|].',
      ],
      wie: ['aus operativem Geschäft und Sondereffekten', 'einschließlich der Sondereffekte', 'mit allen Sondereffekten', 'operativ und mit Sondereffekten gerechnet', 'samt Sondereffekten'],
      erg_nach: [{ w: 1, t: '' }, { if: 'stieg', t: [' – ein Schritt nach vorn', ' – darauf lässt sich aufbauen', ', und darüber freuen wir uns', ' – nicht spektakulär, aber solide', ' – ein gutes Signal für die Belegschaft {ort}'] }, { if: 'sank', t: [' – nicht die Richtung, die wir wollen', ' – das beschönigen wir nicht', ', das sagen wir offen', ' – ein Dämpfer, den wir ernst nehmen', ' – zum Teil hausgemacht, zum Teil Markt'] }, { if: 'gleich', t: [' – Stillstand auf solidem Niveau', ' – kein Grund zur Sorge, aber auch keiner zum Jubeln', ' – Ruhe vor den nächsten Schritten', ' – ein Quartal zum Durchatmen'] }],
      ergebnis: [
        { if: 'stieg', t: [
          'Das Ergebnis {f|gen} [stieg|kletterte|wuchs] im Quartal {quartal} <wie> von {von} auf {bis}<erg_nach>.',
          '[Im Quartal {quartal}|In {quartal}|Für das Quartal {quartal}] [steigerten wir|verbesserten wir|hoben wir|steigerte <wir>] das Ergebnis <wie> von {von} auf {bis}<erg_nach>.',
          'Unter dem Strich [steht|bleibt] [für {quartal}|im Quartal {quartal}|für das Quartal {quartal}] ein Ergebnis von {bis} <wie> – nach {von} [im Quartal davor|im Vorquartal|zuvor][, also ein Plus|, ein ordentlicher Fortschritt|, mehr als zuletzt|].',
          '[Von {von} auf {bis}|Auf {bis} nach {von}]: So [entwickelte sich|veränderte sich|verbesserte sich] das Ergebnis <wie> im Quartal {quartal}<erg_nach>.',
        ] },
        { if: 'sank', t: [
          'Das Ergebnis {f|gen} [sank|fiel|schrumpfte] im Quartal {quartal} <wie> von {von} auf {bis}<erg_nach>.',
          'Im Quartal {quartal} [mussten wir einen Rückgang hinnehmen|lief es schwächer als zuvor|ging das Ergebnis zurück|lief nicht alles rund]: <wie> von {von} auf {bis}<erg_nach>.',
          'Unter dem Strich [steht|bleibt] [für {quartal}|im Quartal {quartal}|für das Quartal {quartal}] ein Ergebnis von {bis} <wie> – nach {von} [im Quartal davor|im Vorquartal|zuvor][, also ein Rückschritt|, das ist weniger als erhofft|, und das beschönigen wir nicht|].',
          '[Von {von} auf {bis}|Auf {bis} nach {von}|Erst {von}, jetzt {bis}]: So [entwickelte sich|veränderte sich] das Ergebnis <wie> im Quartal {quartal}<erg_nach>.',
        ] },
        { if: 'gleich', t: [
          'Das Ergebnis {f|gen} blieb im Quartal {quartal} <wie> mit {bis} [nahezu|fast|praktisch] [unverändert|auf dem Stand des Vorquartals|stabil]<erg_nach>.',
          'Im Quartal {quartal} [hielten wir|hielt die Firma|hielt <wir>] das Ergebnis <wie> [bei|auf] {bis}<erg_nach>.',
          '[Viel Bewegung gab es nicht|Ruhig verlief|Unspektakulär verlief|Ohne große Ausschläge verlief] [im Quartal {quartal}|das Quartal {quartal}]: [Das Ergebnis <wie> liegt bei {bis}|Mit {bis} <wie> steht das Ergebnis fast wie zuvor]<erg_nach>.',
        ] },
      ],
      op_auf: ['Operativ', 'Im operativen Geschäft', 'Ohne Sondereffekte gerechnet', 'Aus dem Tagesgeschäft heraus', 'Im laufenden Betrieb', 'Rein operativ'],
      op_verb: ['verdienten wir', 'erwirtschaftete die Firma', 'kamen wir auf', 'erzielte <wir>', 'blieben'],
      // lobende Nachsätze nur, wenn das operative Ergebnis nicht unter dem Vorquartal liegt
      op_nach: [{ w: 1, t: '' }, ' – das Fundament {f|gen}', ' – ein Wert, der die Arbeit {ort} widerspiegelt', ' – das ist die Basis, auf der wir aufbauen', '; das ist der Kern unseres Geschäfts', ' – diese Zahl zählt für uns am meisten', ', ganz ohne Sondereffekte gerechnet',
        { if: '!opSchwach', t: [' – solide Arbeit {ort}', ', und darauf sind die Teams {ort} stolz', '; {kunden} sind dafür der wichtigste Grund', ' – getragen von den Teams {ort}', '; das zeigt, was im Kern steckt', ' – und das trotz {sorge|gen}', ', vor allem dank der Arbeit für {kunden}'] },
        { if: 'opSchwach', t: [' – weniger als zuletzt, und das nehmen wir ernst', '; hier wollen wir wieder zulegen', ' – auch wegen {sorge|gen}', '; der Rückgang hat mit {sorge|dat} zu tun', ' – das reicht uns nicht', '; daran arbeiten die Teams {ort} bereits', ' – ein Dämpfer, den wir aufholen wollen'] }],
      op: [
        { if: 'hatOpVor', t: [
          '<op_auf> <op_verb> {operativ} ({vorquartal}: {operativVor})<op_nach>.',
          '[Aus dem laufenden Geschäft|Aus dem Kerngeschäft|Aus dem Tagesgeschäft|Aus dem Betrieb selbst] [kamen|stammen|flossen] {operativ}, nach {operativVor} im Quartal {vorquartal}<op_nach>.', 'Im Quartal {vorquartal} waren es {operativVor}, jetzt [bringt|liefert] [das Grundgeschäft|das laufende Geschäft|der Betrieb] {operativ}<op_nach>.',
          '[Das operative Geschäft|Unser Grundgeschäft|Das Geschäft ohne Sondereffekte] [lieferte|brachte|erwirtschaftete] {operativ}[, im Quartal {vorquartal} waren es {operativVor}|; zum Vergleich: {vorquartal} brachte {operativVor}| gegenüber {operativVor} im Quartal {vorquartal}]<op_nach>.',
        ] },
        { if: '!hatOpVor', t: [
          '<op_auf> <op_verb> {operativ}<op_nach>.',
          '[Aus dem laufenden Geschäft|Aus dem Kerngeschäft|Aus dem Tagesgeschäft] [kamen|stammen|flossen] {operativ}<op_nach>.',
        ] },
      ],
      sonder: [
        { if: 'hatEin', t: [
          '[Einmalig wirkten [in diesem Quartal|im Quartal {quartal}|diesmal]|Einmalig kamen [in diesem Quartal|im Quartal {quartal}|diesmal] hinzu|Einmalig schlugen [in diesem Quartal|im Quartal {quartal}|diesmal] zu Buche]: {einListe|liste}[ – das wiederholt sich so nicht automatisch|; diese Posten gehören allein zu diesem Quartal|].',
          '[Bei den Sondereffekten|Unter den Einmaleffekten|Bei den einmaligen Posten] [fällt der Posten {ein0.was} mit {ein0.betrag} am stärksten ins Gewicht|sticht der Posten {ein0.was} mit {ein0.betrag} heraus|fällt der Posten {ein0.was} mit {ein0.betrag} besonders auf][?mehrEin:; dazu kommen {einRest|liste}].',
          '[Als Einmaleffekte verbuchen wir|Einmalig verbuchten wir|Zu den Sondereffekten zählen] {einListe|liste}[ – das wiederholt sich so nicht automatisch|; sie gehören allein zu diesem Quartal|, und das trennen wir bewusst vom Tagesgeschäft|].',
        ] },
        { if: 'hatAlt', t: [
          'Gegenüber {vq} [veränderten|bewegten|verschoben] [vor allem|in erster Linie|hauptsächlich] {altListe|liste} das Ergebnis[ – der Rest ist Grundgeschäft|; alles andere war kaum der Rede wert|].',
          '[Den Unterschied {vqZu} erklären [vor allem|hauptsächlich] {altListe|liste}|Den Abstand {vqZu} machen [vor allem|hauptsächlich] {altListe|liste} aus].',
        ] },
        { if: '!hatEin & mitBk', t: [
          '[Nennenswerte Sondereffekte|Größere Einmaleffekte|Einmalige Posten von Gewicht|Sonderposten] gab es [diesmal|in diesem Quartal|in den letzten Wochen|im Quartal {quartal}] [keine|nicht][ – das Ergebnis kommt aus dem laufenden Geschäft|; die Zahlen sind also sauber vergleichbar| – das macht den Vergleich leicht|].',
          '[Ohne nennenswerte Einmaleffekte|Frei von größeren Sondereffekten|Ganz ohne große Einmalposten] [lässt sich|kann man] das Quartal {quartal} [gut|sauber|ehrlich] mit {vqQ} vergleichen[ – was ihr seht, ist das Geschäft selbst| – das Ergebnis {f|gen} kommt aus dem Betrieb| – das ist die Arbeit {ort}|].',
        ] },
        { if: 'keinAlt', t: [
          '[Keine einzelne Ursache|Kein einzelner Posten|Kein bestimmter Faktor|Keine Einzelposition] hat das Ergebnis [im Quartal {quartal}|diesmal|] [spürbar|merklich|deutlich] verändert[ – es ist die Summe vieler kleiner Bewegungen|; das Grundgeschäft gab den Takt vor| – viele kleine Posten heben sich gegenseitig auf|].',
          'Zwischen {vqQ} und jetzt liegen [viele kleine Posten|eine Reihe kleiner Bewegungen|lauter kleine Verschiebungen][, keiner davon sticht heraus| – ein großer Treiber fehlt|].',
        ] },
      ],
      sonder_vorn: [
        { if: 'hatEin', t: [
          '[Zuerst|Vorweg|Erst] die Einmaleffekte [des Quartals {quartal}|dieses Quartals|]: {einListe|liste}.',
          '[Vorab das Außergewöhnliche|Zuerst zum Außergewöhnlichen|Erst einmal die Sonderposten]: {einListe|liste}[ – diese Posten gehören allein zu diesem Quartal|, sauber getrennt vom Tagesgeschäft|].',
        ] },
        { if: '!hatEin', t: [
          'Einmaleffekte [spielten im Quartal {quartal} keine große Rolle|fielen im Quartal {quartal} kaum ins Gewicht|gab es im Quartal {quartal} praktisch keine][, deshalb geht es gleich ums Geschäft|; wir können also direkt zum Geschäft kommen| – entsprechend klar ist das Bild|].',
          '[Vorweg|Zuerst|Gleich zu Beginn]: [Größere Einmaleffekte gab es keine|Sondereffekte spielten kaum eine Rolle|Das Quartal [{quartal} |]kam ohne große Sonderposten aus|Im Quartal {quartal} gab es keine großen Sonderposten][ – was folgt, ist reines Geschäft| – die Zahlen sprechen also für sich|, und das macht die Sache übersichtlich].',
        ] },
      ],
      entf: [
        { if: '!entfMehr', t: ['Gegenüber {vqQ} [entfiel|entfällt jetzt|fehlt nun] {entf|liste}[ – ein Einmaleffekt, der nicht wiederkommt|; das war nie Teil des Tagesgeschäfts|].',
          '[Nicht mehr dabei ist|Weggefallen ist|Diesmal fehlt] {entf|liste} – [das war ein Einmaleffekt {vqIm}|ein Posten, der nur {vqZu} gehörte|das gehörte {vqZu}, nicht zu diesem].'] },
        { if: 'entfMehr', t: ['Gegenüber {vqQ} [entfielen|entfallen jetzt|fehlen nun] {entf|liste}[ – Einmaleffekte, die nicht wiederkommen|; das war nie Teil des Tagesgeschäfts|].',
          '[Nicht mehr dabei sind|Weggefallen sind|Diesmal fehlen] {entf|liste} – [das waren Einmaleffekte {vqIm}|Posten, die nur {vqZu} gehörten|das gehörte {vqZu}, nicht zu diesem].'] },
      ],
      schluss: [
        'Den [ganzen|genauen|vollständigen] Weg {vqVon} zum Quartal {quartal} zeigt die Gewinnbrücke [{f|gen}|im Firmenporträt|in der Unternehmensansicht][ – ein Blick lohnt sich| – mit jedem Posten einzeln|].',
        '[Wir setzen weiter auf|Wir bleiben bei unserer Linie und setzen auf|Unser Anspruch bleibt:] {stolz}[ – darauf bauen wir die nächsten Entscheidungen auf|, gerade in der Branche {sektor}| – das schätzen auch {kunden}|].',
        '[Danke an das Team {ort}|Ein ausdrücklicher Dank geht an das Team {ort}|Unser Dank gilt dem Team {ort}][ – ohne diese Arbeit stünde hier eine andere Zahl| für ein Quartal mit viel Einsatz|; auf euch ist Verlass].',
        '[[Die Einzelheiten|Alle Posten im Detail|Die Zahlen im Einzelnen] [stehen|finden sich]|Jeder Posten [steht|findet sich]] in der Gewinnbrücke[ zum Quartal {quartal}|] [{f|gen}|im Firmenporträt|der Quartalsansicht][; Fragen nehmen wir gern in der nächsten Vorstandssitzung auf|, über die wir in der nächsten Vorstandssitzung sprechen| – wer mitreden will, schaut dort zuerst].',
        '[Im Blick behalten wir {sorge|akk}|Wachsam bleiben wir bei {sorge|dat}|Ein Auge haben wir weiter auf {sorge|akk}|Nicht aus dem Blick verlieren wir {sorge|akk}][ – dazu mehr in der nächsten Sitzung| – das Thema kommt auf die Tagesordnung|].',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'brief');
      const from = d.int(-800, 4000) * 1000, to = from + d.int(-1200, 1500) * 1000;
      const trend = to > from * 1.005 + 1 ? 'stieg' : to < from * 0.995 - 1 ? 'sank' : 'gleich';
      const was = ['Projekte', 'Krisen', 'Förderung', 'Marke und Werbung', 'Standorte', 'Patente und Lizenzen', 'Zukäufe', 'Absicherungen', 'Löhne und Personal', 'Großkunden', 'Tochterfirmen', 'Zinsen und Anleihen'];
      const bk = d.r() < 0.85, q = quartal(d);
      const ein = bk ? d.some(was, d.int(0, 3)).map((w) => ({ was: w, betrag: sMio(nichtNull(d.int(-900, 600) * 1000)) })) : undefined;
      return {
        ...firmaMitBranche(d), quartal: q, vorquartal: d.r() < 0.9 ? vorQuartal(q) : null, trend, von: mio(from), bis: mio(to),
        operativ: d.r() < 0.9 ? mio(d.int(100, 3000) * 1000) : null, operativVor: mio(d.int(100, 3000) * 1000),
        einmalig: ein, entfallen: bk && d.r() < 0.4 ? d.some(was, d.int(1, 2)).map((w) => ({ was: w, betrag: sMio(nichtNull(d.int(-500, 500) * 1000)), belastung: d.r() < 0.5 })) : [],
        veraenderung: bk ? [] : d.some(was, d.int(0, 3)).map((w) => ({ was: w, betrag: sMio(nichtNull(d.int(-500, 500) * 1000)) })),
      };
    },
  },

  // ==================================================================== Vorstandsbrief (öffentlich, notierte Firmen)
  /** Daten: {firma, branche, quartal, trend, von, bis, grund (Beitrag Grundgeschäft, mit Vorzeichen), sonder (mit Vorzeichen), sonderKaum} */
  'firmbrief.oeffentlich': {
    llm: 'firmbrief', label: 'Vorstandsbrief (öffentlich)', len: [100, 800],
    check: { facts, forbid: ADVICE },
    vars(d, h) { const b = branche(d.branche); return { f: firmaN(d.firma), grundNull: /^[+−-]?0 Mio/.test(String(d.grund ?? '')), sonderKaum: !!d.sonderKaum || /^[+−±-]?0(?:,0+)? Mio/.test(String(d.sonder ?? '')), stieg: d.trend === 'stieg', sank: d.trend === 'sank', gleich: d.trend === 'gleich', stolz: h.pick(b.stolz, 'stolz'), kunden: h.pick(b.kunden, 'kunden'), sorge: sorgeN(h.pick(b.sorge, 'sorge')), sektor: sektorName(d.branche) }; },
    rules: {
      text: [
        '<anrede> <ergebnis> <teile> [?60:<schluss>]',
        '<ergebnis> <teile> <schluss>',
        '<anrede> <ergebnis> <teile>',
      ],
      anrede: [
        '[Liebe Aktionärinnen und Aktionäre|Sehr geehrte Aktionärinnen und Aktionäre|An unsere Aktionärinnen und Aktionäre|Liebe Anteilseignerinnen und Anteilseigner]: [hier der Brief des Vorstands zum Quartal {quartal}|wir berichten über das Quartal {quartal}|so lief das Quartal {quartal}|das Quartal {quartal} in Kürze|ein Rückblick auf das Quartal {quartal}][ bei {f|dat}| – geschrieben vom Vorstand {f|gen}| in der Branche {sektor}].',
        '[Quartalsbrief|Post vom Vorstand|Bericht des Vorstands] {f|gen} zum Quartal {quartal}[ – für alle Aktionärinnen und Aktionäre| – kurz und offen|].',
        '[Was im Quartal {quartal} bei {f|dat} geschah|Wie das Quartal {quartal} bei {f|dat} lief], [fasst der Vorstand hier zusammen|berichtet der Vorstand hier|steht in diesem Brief].',
        '[Für alle, die an {f|dat} beteiligt sind|An alle Anteilseigner {f|gen}]: [der Quartalsbrief|der Bericht des Vorstands] zum Quartal {quartal}.',
        '[Der Vorstand {f|gen} berichtet|Der Vorstand {f|gen} meldet sich|Aus dem Vorstand {f|gen} kommt der Quartalsbrief|Hier kommt der Quartalsbrief {f|gen}] [zum Quartal {quartal}|für {quartal}][ an die Aktionärinnen und Aktionäre| an alle, die an der Firma beteiligt sind| an die Anteilseigner|].',
      ],
      ergebnis: [
        { if: 'stieg', t: ['[Aufwärts|Nach oben] ging es im Quartal {quartal}: [Von {von} auf {bis}|Auf {bis}, nach {von},] [stieg|wuchs] das Ergebnis {f|gen}[ – darüber freuen wir uns|].', '{bis} statt {von}: [So viel|Das] hat {f|nom} im Quartal {quartal} [als Ergebnis ausgewiesen|erwirtschaftet][ – ein Fortschritt|].', 'Ein besseres Quartal für {f|akk}: Das Ergebnis [verbesserte sich|stieg] von {von} auf {bis}[ – aus eigener Kraft|].', 'Das Quartalsergebnis {f|gen} [stieg|verbesserte sich|wuchs|kletterte] [im Quartal {quartal}|] von {von} auf {bis}[ – ein Fortschritt| – darüber freuen wir uns|].', '[Mit {bis} nach {von}|Von {von} auf {bis}] [hat sich|hat sich im Quartal {quartal}] das Ergebnis {f|gen} [verbessert|erhöht|nach oben bewegt][, und zwar aus eigener Kraft| – ein gutes Quartal|].'] },
        { if: 'sank', t: ['[Abwärts|Nach unten] ging es im Quartal {quartal}: Das Ergebnis {f|gen} [sank|fiel] von {von} auf {bis}[ – das beschönigen wir nicht|].', '{bis} nach {von}: [Das ist|So lautet] das Ergebnis {f|gen} für das Quartal {quartal}[ – ein Dämpfer, den wir offen erklären|].', 'Kein leichtes Quartal für {f|akk}: Das Ergebnis [verringerte sich|ging zurück] von {von} auf {bis}[ – wir erklären, warum|].', 'Das Quartalsergebnis {f|gen} [sank|verringerte sich|schrumpfte|fiel] [im Quartal {quartal}|] von {von} auf {bis}[ – das beschönigen wir nicht| – ein Dämpfer|].', '[Mit {bis} nach {von}|Von {von} auf {bis}] [hat sich|hat sich im Quartal {quartal}] das Ergebnis {f|gen} [verringert|abgeschwächt|nach unten bewegt][ – wir erklären, warum|; die Gründe nennen wir offen|].'] },
        { if: 'gleich', t: ['Ein ruhiges Quartal für {f|akk}: Das Ergebnis lag mit {bis} [nahezu|fast] auf dem Niveau des Vorquartals ({von}).', 'Im Quartal {quartal} hielt {f|nom} das Ergebnis [stabil|nahezu konstant] bei {bis}[, nach {von} zuvor|].', 'Das Quartalsergebnis {f|gen} blieb im Quartal {quartal} mit {bis} [nahezu|fast|praktisch] unverändert[ – ein ruhiges Quartal| – Stabilität auf solidem Niveau|].', '[Kaum verändert|Stabil|Fast auf Vorquartalsniveau|Ohne große Ausschläge] zeigt sich das Ergebnis {f|gen}: {bis} im Quartal {quartal}[, nach {von} zuvor|].'] },
      ],
      gr: [
        { if: '!grundNull', t: [
          '[das Grundgeschäft|das laufende Geschäft|das Tagesgeschäft {f|gen}|der Betrieb selbst] [trug|steuerte] {grund} zur Veränderung bei',
          '[aus dem Grundgeschäft|vom laufenden Geschäft|aus Markt und Grundgeschäft|aus dem Betrieb {f|gen}] [kamen|stammen|ergaben sich] {grund} der Veränderung',
          '[der Beitrag des Grundgeschäfts|der Anteil von Markt und Grundgeschäft|der Anteil des Tagesgeschäfts] [lag bei {grund}|betrug {grund}|belief sich auf {grund}|machte {grund} aus]',
          '[Markt und Grundgeschäft|Nachfrage und Betrieb] [bewegten|veränderten|verschoben] das Ergebnis um {grund}', 'das Geschäft mit {kunden|datpl} [bewegte|veränderte|verschob] das Ergebnis um {grund}',
        ] },
        { if: 'grundNull', t: ['das Grundgeschäft veränderte das Ergebnis [kaum|so gut wie nicht]', 'aus dem Grundgeschäft kam [kaum eine|praktisch keine] Veränderung'] },
      ],
      sp: [
        { if: 'sonderKaum', t: ['Sondereffekte [spielten kaum eine Rolle|fielen kaum ins Gewicht|waren diesmal unbedeutend|blieben eine Randnotiz]', '[einmalige Entscheidungen des Vorstands|Sondereffekte aus der Steuerung|Einmalposten] [bewegten|veränderten|beeinflussten] das Ergebnis [kaum|nur am Rand|so gut wie nicht]'] },
        { if: '!sonderKaum', t: ['[Sondereffekte aus Entscheidungen des Vorstands|einmalige Posten aus Vorstandsbeschlüssen|Sonderposten der Steuerung] [machten {sonder} aus|ergaben {sonder}|summierten sich auf {sonder}]', '[einmalige Entscheidungen des Vorstands|die Sondereffekte der Steuerung|Einmalposten aus Vorstandsentscheidungen|Beschlüsse des Vorstands {f|gen}] [schlugen mit {sonder} zu Buche|summierten sich auf {sonder}|wirkten mit {sonder}|veränderten das Ergebnis um {sonder}]'] },
      ],
      teile: [
        '<gr>; <sp>.',
        '<gr>, und <sp>.',
        '<sp>; dazu: <gr>.',
        '[Zur Zusammensetzung|Die Teile im Einzelnen|Woher die Veränderung kommt]: <gr>, <sp>.',
        '<gr>. <sp>[ – das ist die Aufteilung, wie sie im Firmenporträt steht|, so die Rechnung des Vorstands|].',
      ],
      schluss: [
        '[Den Weg vom Vorquartal|Jeden einzelnen Posten|Den Weg vom Vorquartal zum Quartal {quartal}] [zeigt|enthält] die Gewinnbrücke [{f|gen}|im Firmenporträt|in der Unternehmensansicht][ – mit allen Posten im Überblick| – nachprüfbar für alle Aktionäre|].',
        '[Wie sich das Ergebnis zusammensetzt,|Die Zusammensetzung der Veränderung|Den genauen Weg vom Vorquartal] [zeigt|erklärt] die Gewinnbrücke [im Firmenporträt|in der Unternehmensansicht][ – ein Blick dorthin lohnt sich|, für alle, die es genau wissen wollen|].',
        '[Wir setzen weiter auf|Wir stehen weiter für|Unser Augenmerk richtet sich weiter auf] {stolz}[ – das ist unser Beitrag in der Branche {sektor}| – im Sinne von {kunden|datpl} und Aktionären|].',
        '[Wachsam bleiben wir bei {sorge|dat}|Im Blick behalten wir {sorge|akk}|Aufmerksam verfolgen wir {sorge|akk}][ – darüber berichten wir beim nächsten Mal| – mehr dazu am nächsten Investorentag|].',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'pub');
      const from = d.int(-500, 5000) * 1000, to = from + d.int(-1500, 1500) * 1000;
      const sp = d.r() < 0.3 ? 0 : d.int(-800, 800) * 1000;
      return { ...firmaMitBranche(d), quartal: quartal(d), trend: to > from * 1.005 + 1 ? 'stieg' : to < from * 0.995 - 1 ? 'sank' : 'gleich', von: mio(from), bis: mio(to), grund: sMio(to - from - sp), sonder: sMio(sp), sonderKaum: Math.abs(sp) < 1000 };
    },
  },
};
