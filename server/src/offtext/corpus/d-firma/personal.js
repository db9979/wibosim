// Gebiet D – Menschen in der Spielerfirma: Werdegänge der Bewerberinnen und Bewerber (firmai.cvTpl) und die Erklärung
// der Gewerkschaft zur Tarifrunde (firmai.unionTpl, firmlabor.js) mit Stimmen aus der Belegschaft.
import { firmaN, branche, sektorName, beruf, N } from './branchen.js';
import { dice, firmName, firmaMitBranche, personName, SEKTOREN } from './beispiele.js';
import { ADVICE } from './gemeinsam.js';

const facts = (d) => JSON.stringify(d);

export const PERSONAL = {
  // ==================================================================== Werdegang einer Bewerbung
  /** Daten: {name, past („aus dem Mittelstand“), str 1–3, role: technik|finanzen|vertrieb, trait?: sparsam|wachstum|krise|treu, branche} */
  firmlebenslauf: {
    label: 'Werdegang einer Bewerbung', len: [50, 320],
    check: { noDigits: true, forbid: ADVICE },
    vars(d, h) {
      const b = branche(d.branche);
      const role = ['technik', 'finanzen', 'vertrieb'].includes(d.role) ? d.role : 'technik';
      const str = Math.max(1, Math.min(3, Number(d.str) || 1));
      return { r: role, s3: str >= 3, s2: str === 2, s1: str <= 1, t: ['sparsam', 'wachstum', 'krise', 'treu'].includes(d.trait) ? d.trait : 'keiner',
        past: String(d.past || 'aus der Wirtschaft'), sektor: sektorName(d.branche), kunden: h.pick(b.kunden, 'kunden'), ort: h.pick(b.ort, 'ort'), stoff: h.pick(b.stoff, 'stoff'),
        frueher: N(h.pick(['m:Maschinenbauer aus dem Norden', 'm:Familienbetrieb im Mittelland', 'n:Handelshaus an der Küste', 'm:Versorger im Bergland', 'f:Werft in Nordhafen', 'm:Zulieferer im Industriegürtel', 'f:Genossenschaft auf dem Land', 'n:Labor in der Hauptstadtregion'], 'frueher')) };
    },
    rules: {
      text: ['{name} <herkunft> und <tat_{r}>. <bild> [?60:<zug_{t}>]', '{name} <herkunft> und <tat_{r}>. <zug_{t}> <bild>', '<vorweg> {name} <herkunft> und <tat_{r}>. <zug_{t}>'],
      herkunft: ['kommt {past}'],
      vorweg: [{ if: 's3', t: ['Ein bekannter Name in der Branche:', 'Eine starke Bewerbung:', 'Ein Profi mit Ruf:'] }, { if: 's2', t: ['Solide Erfahrung:', 'Eine erfahrene Kraft:', 'Bewährt im Alltag:'] }, { if: 's1', t: ['Eine Bewerbung mit Ehrgeiz:', 'Jung und hungrig:', 'Ein Talent auf dem Sprung:'] }],
      tat_technik: [
        { if: 's3', t: ['gilt als eine der gefragtesten Kräfte der Entwicklung im Land', 'hat mehrere Produkte bis zur Marktreife gebracht – zuletzt für {frueher|ein:akk}', 'hat bei {frueher|ein:dat} eine ganze Entwicklungsabteilung neu aufgebaut', 'hat Projekte durch alle Stufen geführt, auch die schwierigen'] },
        { if: 's2', t: ['hat Entwicklungsteams geführt, zuletzt bei {frueher|ein:dat}', 'hat Prüfstände und Labore {ort} geleitet', 'hat mehrere Projekte sicher durch die Testphase gebracht', 'kennt die Arbeit mit {stoff} aus dem Effeff'] },
        { if: 's1', t: ['hat bei {frueher|ein:dat} erste Projekte selbst verantwortet', 'hat sich in kurzer Zeit vom Labor in die Projektleitung gearbeitet', 'bringt frische Ideen aus der Forschung mit', 'hat ein kleines Entwicklungsteam aufgebaut'] },
      ],
      tat_finanzen: [
        { if: 's3', t: ['hat eine Sanierung erfolgreich durch die Bankgespräche geführt', 'hat Anleihen und Kredite für große Häuser verhandelt', 'ist bei den Banken des Landes für harte, aber faire Verhandlungen bekannt', 'hat bei {frueher|ein:dat} die Finanzierung komplett neu geordnet'] },
        { if: 's2', t: ['hat Anleihen und Kredite für größere Firmen verhandelt', 'hat bei {frueher|ein:dat} das Controlling aufgebaut', 'kennt Absicherungsgeschäfte aus der Praxis', 'hat die Zinslast eines Mittelständlers spürbar gesenkt'] },
        { if: 's1', t: ['hat die Bücher eines Familienbetriebs geordnet', 'hat bei {frueher|ein:dat} die Buchhaltung modernisiert', 'bringt einen scharfen Blick für Kosten mit', 'hat die Planung eines kleinen Betriebs auf neue Beine gestellt'] },
      ],
      tat_vertrieb: [
        { if: 's3', t: ['hat den Vertrieb eines Herstellers über ganz Wiborien ausgeweitet', 'hat eine bekannte Marke neu aufgestellt', 'kennt die Einkäufer bei {kunden|datpl} persönlich', 'hat bei {frueher|ein:dat} den Umsatz mit neuen Abnehmern aufgebaut'] },
        { if: 's2', t: ['hat ein regionales Händlernetz aufgebaut', 'hat bei {frueher|ein:dat} wichtige Großkunden gewonnen', 'hat Werbung und Verkauf unter einen Hut gebracht', 'kennt das Geschäft mit {kunden|datpl} aus eigener Erfahrung'] },
        { if: 's1', t: ['hat bei {frueher|ein:dat} den Außendienst aufgemischt', 'hat ein kleines Händlernetz angestoßen', 'bringt viel Gespür für Kundschaft mit', 'hat die ersten großen Abschlüsse bereits hinter sich'] },
      ],
      bild: [
        { if: 's3', t: ['[Für eine Firma der Branche {sektor}|Am Vorstandstisch einer Firma der Branche {sektor}|Für ein Haus wie dieses] [bedeutet das|wäre das] [ein Aushängeschild|eine Verstärkung mit Gewicht|ein Name mit Gewicht][ – {kunden} kennen ihn| – mit entsprechendem Preis|].', 'Wer {name|nachname} holt, holt [einen Namen, den {kunden} kennen|einen Ruf, der {ort} Türen öffnet|Erfahrung, die man nicht kaufen kann][ – mit entsprechendem Preis|].'] },
        { if: 's2', t: ['[Für eine Firma der Branche {sektor}|Am Vorstandstisch|Im Alltag einer Firma der Branche {sektor}] [bedeutet das|bringt {name|vorname}|steht das für] [solide Erfahrung|Verlässlichkeit ohne Überraschungen|ruhige Hand und gute Kontakte][ – das schätzt man auch {ort}|].', '[Keine Überraschungen, dafür Verlässlichkeit|Eine sichere Wahl|Erfahrung aus der Praxis] – [das schätzt man in der Branche {sektor}|so wird {name|nachname} beschrieben|das passt zu einem Haus mit {kunden|datpl} als Kundschaft].'] },
        { if: 's1', t: ['[Für eine Firma der Branche {sektor}|Am Vorstandstisch|Bei den Kollegen {ort}] [bedeutet das|bringt {name|vorname}] [frischen Ehrgeiz|neue Ideen|viel Tatendrang][ – der große Name fehlt noch| – noch ohne großen Ruf|].', '[Noch fehlt der große Name, aber der Wille ist da|Wer früh vertraut, bekommt Einsatz|Ein Talent, das wachsen will] – [in der Branche {sektor} nicht selten der Anfang einer Karriere|das gilt auch für {name|nachname}|bei {kunden|datpl} muss sich {name|vorname} erst einen Namen machen].'] },
      ],
      zug_sparsam: ['[{name|nachname} ist bekannt für|{name|vorname} steht für|{name|vorname} pflegt] einen sparsamen Stil[: lieber eine Ausgabe weniger als eine zu viel| – auch beim eigenen Gehalt| – beim letzten Arbeitgeber hieß das „jede Rechnung zweimal lesen“].', '[Kostenbewusst und genügsam|Sparsam bis ins Detail|Bescheiden im Auftreten] – [so beschreiben frühere Kolleginnen und Kollegen {name|vorname}|das sagen alle, die mit {name|nachname} gearbeitet haben|so kennt man {name|nachname} {ort}][, auch beim eigenen Gehalt|].'],
      zug_wachstum: ['{name|nachname} [will wachsen und schnell vorankommen|denkt in großen Schritten|will mehr bewegen als verwalten][ – das hat seinen Preis und kann zum nächsten Angebot locken| – und verlangt dafür ein großes Gehalt| – wer so tickt, schaut sich auch weiter um].', '[Ehrgeizig|Hungrig nach Wachstum|Ungeduldig im besten Sinn]: [{name|vorname} sucht die nächste Stufe|{name|nachname} will Zahlen sehen][ – teuer und nicht unbedingt für immer| – das Gehalt fällt entsprechend aus|].'],
      zug_krise: ['{name|nachname} hat [schon mehrere Krisen von innen erlebt|im alten Betrieb eine schwere Krise durchgestanden|Rückrufe und Streiks hautnah erlebt][ und behält auch dann die Ruhe, wenn es eng wird| – wenn es brennt, ist darauf Verlass|].', '[Krisenfest|Nervenstark|Ruhig unter Druck] – [so beschreibt man {name|vorname} im alten Betrieb|das ist der Ruf von {name|nachname}][; das spart in schweren Wochen Geld|; das kostet etwas mehr Gehalt|].'],
      zug_treu: ['{name|nachname} [ist bodenständig und treu|sucht eine Firma zum Bleiben|hält nichts von Sprungbrett-Posten][ – wer einmal unterschreibt, bleibt meist lange| – das Antrittsgeld ist dafür etwas höher|].', '[Bodenständig|Verlässlich|Heimatverbunden]: [{name|vorname} war viele Jahre beim selben Arbeitgeber|{name|nachname} wechselt selten][ und will wieder lange bleiben| – Treue hat bei dieser Bewerbung ihren Preis|].'],
      zug_keiner: [''],
    },
    beispiel(i) {
      const d = dice(i, 'cv');
      return { name: personName(d), past: d.one(['aus dem Mittelstand', 'aus einem Konzern', 'aus der Forschung', 'aus einem Startup', 'aus der Beratung', 'aus dem Ausland zurück', 'aus der Verwaltung']), str: d.int(1, 3), role: d.one(['technik', 'finanzen', 'vertrieb']), trait: d.r() < 0.85 ? d.one(['sparsam', 'wachstum', 'krise', 'treu']) : null, branche: d.one(SEKTOREN) };
    },
  },

  // ==================================================================== Gewerkschaft zur Tarifrunde
  /** Daten: {firma, branche, forderung („5,5“), inflation („3,1“), gruende: [Bezeichnungen ohne Prozentwert]} */
  firmgewerkschaft: {
    label: 'Tarifrunde: Erklärung der Gewerkschaft', len: [60, 420],
    check: { facts, forbid: ADVICE },
    vars(d, h) {
      const b = branche(d.branche);
      const gr = (d.gruende ?? []).map((x) => String(x).replace(/ [\d.,]+ %$/, '')).filter((x) => x && !/^basis$/i.test(x)).slice(0, 2);
      return { f: firmaN(d.firma), gr, hatGr: gr.length > 0, grEins: gr.length === 1, hatInfl: d.inflation != null && d.inflation !== '', wer: beruf(h.pick(b.leute, 'leute')), ort: h.pick(b.ort, 'ort'), sektor: sektorName(d.branche), kunden: h.pick(b.kunden, 'kunden'),
        sprecherin: h.pick(['Marlene Voss', 'Ute Brandhorst', 'Sabine Kerkhoff', 'Henrike Lammers', 'Doris Eickhoff', 'Katrin Möllenbeck', 'Heike Ostendorf'], 'sprecherin') };
    },
    rules: {
      text: ['<forderung> <grund> <stimme>', '<forderung> <stimme> <schluss>', '<forderung> <grund> <schluss>', '<stimme> <forderung> [?50:<schluss>]'],
      forderung: [
        'Die Gewerkschaft fordert für die Beschäftigten {f|gen} {forderung} % mehr Lohn[ – das hat {sprecherin}, Sprecherin der Gewerkschaft, dem Vorstand übergeben| – so steht es im Schreiben an den Vorstand|].',
        '[{forderung} % mehr Lohn|Ein Plus von {forderung} %|Lohnerhöhungen von {forderung} %] – [so lautet die Forderung der Gewerkschaft an {f|akk}|mit dieser Forderung geht die Gewerkschaft in die Tarifrunde {f|gen}|das verlangt die Gewerkschaft in den Verhandlungen mit {f|dat}][, überbracht von {sprecherin}|].',
        'In die Tarifrunde bei {f|dat} geht die Gewerkschaft mit einer klaren Zahl: {forderung} % mehr Lohn[ – überbracht von {sprecherin}|].',
        'Tarifrunde bei {f|dat}: [Die Gewerkschaft verlangt|Auf dem Tisch liegt die Forderung nach] {forderung} % mehr Lohn[ für alle Beschäftigten {ort}|].',
        '{sprecherin} hat dem Vorstand {f|gen} die Forderung der Gewerkschaft übergeben: {forderung} % mehr Lohn.',
        'Es geht um {forderung} % mehr Lohn: [Die Gewerkschaft eröffnet|So beginnt] die Tarifrunde bei {f|dat}[ – Sprecherin ist {sprecherin}|].',
        '[Mehr Geld für die Beschäftigten {f|gen}|Mehr Lohn bei {f|dat}]: Die Gewerkschaft [fordert|verlangt] {forderung} %[, vorgetragen von {sprecherin}|].',
        '[„Wir fordern {forderung} % mehr Lohn“, sagt {sprecherin} von der Gewerkschaft bei {f|dat}|Die Gewerkschaft legt die Latte bei {f|dat} auf {forderung} % mehr Lohn|Mit {forderung} % mehr Lohn als Forderung eröffnet die Gewerkschaft die Tarifrunde bei {f|dat}][ – für alle Beschäftigten {ort}|].',
      ],
      grund: [
        { if: 'hatGr', t: ['[Sie verweist auf|Begründet wird das mit|[?grEins:Als Grund][?!grEins:Als Gründe] nennt sie] {gr|liste}[ – auch mit Blick auf die Preise im Land|].', '[Die Gewerkschaft verweist auf|Als Begründung nennt die Gewerkschaft|Im Schreiben an den Vorstand [?grEins:steht als Grund:][?!grEins:stehen als Gründe:]] {gr|liste}[; die Leute {ort} spüren das jeden Tag| – mit Blick auf die Arbeit {ort}|].'] },
        { if: '!hatGr & hatInfl', t: ['[Bei einer Inflation von {inflation} %|Mit Blick auf {inflation} % Inflation|Weil die Preise um {inflation} % steigen] [sei das nur fair|gehe es um den Erhalt der Kaufkraft|bleibe sonst real weniger übrig].'] },
        { if: '!hatGr & !hatInfl', t: ['[Die Arbeit {ort} sei mehr wert geworden|Die Belegschaft habe viel geleistet|Die Firma stehe gut da], [das müsse sich im Lohn zeigen|und das gehöre in die Lohntüte].'] },
      ],
      stimme: [
        '[{wer.ein|cap} {ort}|{wer.ein|cap} aus der Belegschaft] [sagt|meint|bringt es auf den Punkt]: „[Wir halten den Laden am Laufen|Wir wollen nur, was fair ist|Die Preise steigen, unser Lohn nicht|Ohne uns läuft hier nichts] – [das muss sich lohnen|jetzt ist der Vorstand dran|das sehen auch die Kunden]“.',
        '„[Wir sind stolz auf unsere Arbeit|Wir haben das Quartal gestemmt|Wir stehen jeden Tag {ort}], [aber stolz macht nicht satt|aber davon zahlt niemand die Miete|und das soll sich im Lohn zeigen]“, sagt {wer.ein} aus der Belegschaft[ {f|gen}|].',
      ],
      schluss: [
        '[Der Betriebsrat {f|gen}|Die Gewerkschaft|Die Belegschaft {ort}] [erwartet|verlangt] ein ernsthaftes Angebot[ – und zwar bald| des Vorstands| noch in dieser Runde][, sagt {sprecherin}|].',
        '[Von einem Streik ist noch keine Rede|Noch setzt die Gewerkschaft auf Gespräche|Gespräche haben Vorrang] [bei {f|dat}|{ort}|], [aber die Geduld ist begrenzt|doch ein Angebot muss kommen|solange der Vorstand ein faires Angebot macht][ – so {sprecherin}|].',
        '[{kunden|cap} hoffen auf eine schnelle Einigung|In der Branche {sektor} schaut man genau auf diesen Abschluss|Ein Abschluss bei {f|dat} würde in der Branche {sektor} Beachtung finden][ – die Gewerkschaft will verhandeln| – {sprecherin} rechnet mit zähen Gesprächen|].',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'union');
      const f1 = (x) => x.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      const gr = d.some(['Inflation', 'Gewinn der Firma', 'Lohnniveau der Branche', 'Mehrarbeit im letzten Quartal', 'Fachkräftemangel', 'Stimmung im Betrieb'], d.int(0, 2));
      return { ...firmaMitBranche(d), forderung: f1(d.int(25, 90) / 10), inflation: d.r() < 0.8 ? f1(d.int(10, 60) / 10) : '', gruende: gr };
    },
  },
};
