// Gebiet D – Betrieb der Spielerfirma: Krisenlage (firmai.crisisTpl), Projektbeschreibung (firmops.describe),
// Produktbeschreibung beim Markteintritt (firmai.productTpl), Patenttitel (firmip.patentName), Vorstandsanlässe
// (firmanlass.js: Anlass und Folge der Entscheidung). Daten siehe jeweils „Daten:“; alle Namen erfunden.
import { firmaN, branche, sektorName, N, REGION_ORT, beruf, relPron } from './branchen.js';
import { dice, firmName, firmaMitBranche, personName, mio, SEKTOREN } from './beispiele.js';
import { ADVICE } from './gemeinsam.js';

/**
 * Produktart zum Produktnamen: die Art der Branche, deren Ende der Name trägt (mindestens fünf Buchstaben, z. B.
 * „Stahlgetriebe“ ergibt n:Getriebe, „Stahlroboter“ ergibt m:Industrieroboter); sonst neutral n:Produkt.
 */
export function prodArt(name, list = []) {
  const n = String(name ?? '').toLowerCase();
  let best = null, bl = 0;
  for (const e of list) {
    const w = String(e).slice(String(e).indexOf(':') + 1).split('|')[0].toLowerCase();
    for (let k = w.length; k >= 5 && k > bl; k--) if (n.endsWith(w.slice(-k))) { best = e; bl = k; break; }
  }
  return best ?? 'n:Produkt';
}

const facts = (d) => JSON.stringify(d);
const PROJ = ['Nordlicht', 'Glutspeicher', 'Pfeilantrieb', 'Stahlroboter', 'Funktarif', 'Frachtroute', 'Pulsgerät', 'Quartiersiedlung', 'Harzbeschichtung', 'Lumensensor', 'Windspeicher', 'Kettenlager', 'Echoformat', 'Vitaldiagnostik', 'Faserantenne', 'Schildradar', 'Kranich', 'Bernstein', 'Seeadler', 'Morgenrot'];
const REGIONEN = Object.keys(REGION_ORT);

/** Patenttitel: Zweck je Branche (nach „Verfahren/Vorrichtung/System/Anordnung“) und Zusätze */
const PATENT = {
  tech: ['zur verlustarmen Datenübertragung', 'für selbstlernende Sensornetze', 'zur Verschlüsselung kleiner Funkmodule', 'zur Kühlung dichter Rechenzentren', 'für fehlertolerante Speicherchips', 'zur Fernwartung vernetzter Geräte', 'zur Erkennung von Störungen in Messdaten'],
  pharma: ['zur stabilen Lagerung eines Wirkstoffs', 'zur schonenden Herstellung von Impfstoffen', 'für eine verzögerte Wirkstofffreisetzung', 'zum Nachweis seltener Erreger', 'zur Reinigung von Proteinlösungen', 'zur Dosierung flüssiger Arzneien'],
  health: ['zur Messung von Vitalwerten am Handgelenk', 'für sterile Einwegsysteme', 'zur Auswertung von Bildaufnahmen', 'zur Erinnerung an Medikamente', 'zur Lagerung von Blutproben', 'für die Überwachung von Pflegebetten'],
  energy: ['zur Speicherung von Wärme im Erdreich', 'für verlustarme Hochspannungsleitungen', 'zur Steuerung kleiner Windanlagen', 'zur Reinigung von Solarmodulen', 'zur Vorhersage des Strombedarfs', 'für schwimmende Solarfelder'],
  utilities: ['zur Ortung von Leckagen im Netz', 'für intelligente Stromzähler', 'zur Aufbereitung von Grauwasser', 'zur Spülung alter Rohrleitungen', 'zur Steuerung von Wärmenetzen', 'für die Fernablesung von Wasserzählern'],
  auto: ['für leichte Batteriegehäuse', 'zur Rückgewinnung von Bremsenergie', 'für vorausschauende Fahrwerke', 'zur Kühlung von Antriebsbatterien', 'für schnelles Laden von Lieferfahrzeugen', 'zur Dämpfung von Fahrgeräuschen'],
  consumer: ['für wiederverschließbare Verpackungen', 'zur Frischhaltung von Lebensmitteln', 'für langlebige Haushaltsgeräte', 'zur Portionierung von Getränkepulver', 'für nachfüllbare Pflegeprodukte', 'zur Kennzeichnung von Mehrwegbehältern'],
  industry: ['zur Senkung des Energiebedarfs in der Fertigung', 'für verschleißarme Getriebe', 'zur Prüfung von Schweißnähten', 'zur Kalibrierung von Industrierobotern', 'für leise Druckluftanlagen', 'zur Schmierung schnell laufender Lager'],
  materials: ['für langlebige Verbundwerkstoffe', 'zur Rückgewinnung seltener Metalle', 'für lösemittelfreie Beschichtungen', 'zur Härtung von Leichtmetallen', 'zur Herstellung von Granulat aus Altkunststoff', 'für hitzebeständige Klebstoffe'],
  logistics: ['zur Steuerung von Lieferketten', 'für automatische Lagerregale', 'zur Bündelung kleiner Sendungen', 'zur Überwachung von Kühlketten', 'zur Planung von Lieferrouten', 'für das Beladen von Wechselbrücken'],
  telecom: ['für störungsarme Funkzellen', 'zur Bündelung von Glasfaserleitungen', 'für sparsame Sendemasten', 'zur Ortung von Leitungsschäden', 'zur Verteilung von Datenverkehr in Spitzenzeiten', 'für wetterfeste Antennengehäuse'],
  media: ['zur Kompression bewegter Bilder', 'für lernende Programmvorschläge', 'zur Echtzeit-Untertitelung', 'zur Verteilung von Hörbüchern', 'zur Aufnahme von Ton im Freien', 'zur Bearbeitung von Filmmaterial'],
  defense: ['für robuste Funkgeräte', 'zur Ortung kleiner Flugkörper', 'für geschützte Fahrzeugkabinen', 'zur Tarnung von Radaranlagen', 'zur Verschlüsselung von Lagebildern'],
  realestate: ['für vorgefertigte Holzbauteile', 'zur Dämmung alter Fassaden', 'zur Belüftung von Wohnquartieren', 'für schnell montierbare Treppenhäuser', 'zur Messung der Raumfeuchte'],
  banks: ['zur Prüfung von Zahlungsströmen', 'für sichere Anmeldeverfahren', 'zur Erkennung ungewöhnlicher Überweisungen', 'zur Bewertung kleiner Firmenkredite', 'für fälschungssichere Bezahlkarten'],
};
const PAT_ZUSATZ = ['mit geringem Energiebedarf', 'für den Dauerbetrieb', 'in rauer Umgebung', 'mit austauschbaren Modulen', 'bei wechselnder Last', 'mit selbsttätiger Prüfung', 'für kleine Stückzahlen', 'unter beengten Platzverhältnissen', 'mit verringertem Materialeinsatz', 'bei niedrigen Temperaturen'];

export const BETRIEB = {
  // ==================================================================== Krisenlage
  /** Daten: {kind: rueckruf|datenleck|streik|grosskunde|abwerbung|lieferengpass|tarif, firma, branche, region} – ohne Zahlen */
  firmkrise: {
    label: 'Krise: konkrete Lage', len: [60, 420],
    check: { noDigits: true, forbid: ADVICE },
    vars(d, h) {
      const b = branche(d.branche);
      const known = ['rueckruf', 'datenleck', 'streik', 'grosskunde', 'abwerbung', 'lieferengpass', 'tarif'];
      return { k: known.includes(d.kind) ? d.kind : 'sonst', f: firmaN(d.firma), prod: N(h.pick(b.prod, 'prod')), kunde: h.pick(b.kunde, 'kunde'), lieferant: h.pick(b.lieferant, 'lief'), stoff: h.pick(b.stoff, 'stoff'),
        ort: h.pick(b.ort, 'ort'), kunden: h.pick(b.kunden, 'kunden'), wer: beruf(h.pick(b.leute, 'leute')), wo: REGION_ORT[d.region] ?? null, hatWo: !!REGION_ORT[d.region], sektor: sektorName(d.branche) };
    },
    rules: {
      text: ['<lage_{k}> <folge_{k}>', '<lage_{k}> <folge_{k}> [?hatWo:<standort>]', '<lage_{k}> [?hatWo:<standort>]'],
      standort: [
        '[Betroffen ist zuerst der Hauptsitz|Zuerst spürt es der Hauptsitz|Am härtesten trifft es den Hauptsitz|Am stärksten trifft es den Hauptsitz] {f|gen} {wo}[ – dort sitzen die meisten Leute {f|gen}|; dort laufen gerade die Telefone heiß|].',
        '[Im Mittelpunkt steht der Hauptsitz|Brennpunkt ist der Stammsitz|Am angespanntesten ist die Lage am Stammsitz|Unter Druck steht vor allem der Hauptsitz] {wo}[ – für die Branche {sektor} kommt das zur Unzeit| – dort beginnt die Aufarbeitung|].',
      ],
      lage_rueckruf: [
        '[In einer Lieferung|In einer Charge|In der jüngsten Serie] {prod|gen} ist ein Fehler aufgetaucht[ – entdeckt {ort}| – zuerst bemerkt von {kunde}|]; [Kunden melden Mängel|erste Beschwerden liegen vor|{kunde} hat die Ware bereits gesperrt].',
        '[Ein Fehler in der Fertigung|Ein Fehler im Material|Ein Fehler in der Endkontrolle|Ein Fehler in der Montage] [bei {prod|dat}|in der neuesten Lieferung {prod|gen}] [ist aufgeflogen|beschäftigt den Vorstand|sorgt für Ärger]: [{kunde} meldet Mängel|mehrere Abnehmer melden Mängel|Prüfer {ort} bestätigen die Beschwerden].',
        '[Ausgerechnet|Ärgerlich:] {prod|nom} [zeigt|weist] einen Fehler [auf|], [den die Kundschaft zuerst bemerkt hat|der bei {kunde} aufgefallen ist|den {wer.ein} {ort} gemeldet hat][; die Rückmeldungen häufen sich|; der Rückruf steht im Raum|].',
      ],
      folge_rueckruf: [
        '[Unter {kunden} wächst die Unruhe|{kunden|cap} fragen nach Ersatz|Der Kundendienst kommt kaum hinterher], [und die Fachpresse fragt bereits nach|während {ort} nach der Ursache gesucht wird|und intern läuft die Fehlersuche].',
        '[Wie weit der Fehler reicht|Welche Lieferungen betroffen sind|Ob weitere Serien betroffen sind], [ist noch offen|klärt gerade die Qualitätssicherung|prüft ein Team {ort}][ – der Vorstand muss entscheiden, wie offen er damit umgeht|].',
      ],
      lage_datenleck: [
        '[Unbekannte haben|Angreifer haben|Ein Einbruch ins Firmennetz hat] [Kundendaten|Daten von {kunden|datpl}|Bestelldaten und Anschriften] [aus einem Firmensystem abgegriffen|erbeutet|offengelegt][ – entdeckt hat es {wer.ein}| – gemerkt hat es zuerst das Team {ort}|].',
        '[Ein Datenleck|Ein Sicherheitsvorfall|Ein Angriff auf die Firmenrechner] trifft {f|akk}: [Daten von Kunden|Daten von {kunden|datpl}|vertrauliche Kundendaten] [sind abgeflossen|liegen offen|wurden kopiert][, darunter auch Unterlagen von {kunde}|].',
      ],
      folge_datenleck: [
        '[Noch ist unklar|Bisher weiß niemand genau|Die Fachleute prüfen noch], [wie viele Datensätze betroffen sind|wer hinter dem Angriff steckt|wie lange die Lücke offen war][ – {kunde} verlangt bereits Auskunft| – die Datenschutzaufsicht ist informiert|].',
        '[Die Rechner {ort} sind vorsorglich vom Netz|Die Technik {f|gen} arbeitet die Nacht durch|Einige Systeme {ort} stehen still|Das Netz {f|gen} ist teilweise abgeschaltet], [und {kunden} warten auf eine Erklärung|während die ersten Anfragen der Presse eintreffen|und {kunde} will wissen, was mit den eigenen Daten ist].',
      ],
      lage_streik: [
        '[Die Belegschaft {ort} droht mit Streik und fordert|Die Leute {ort} drohen mit Streik und verlangen|Die Beschäftigten {f|gen} drohen mit Streik und fordern] mehr Lohn[ – der Betriebsrat hat die Forderung schriftlich übergeben| – die Gewerkschaft steht hinter ihnen|].',
        '[Streikdrohung|Es brodelt|Arbeitskampf in Sicht] bei {f|dat}: [die Belegschaft|das Team {ort}|die Gewerkschaft] [fordert|verlangt] mehr Lohn[, und {wer.ein} spricht für viele: „So geht es nicht weiter“|, und die ersten Plakate hängen schon|].',
      ],
      folge_streik: [
        '[Bleibt eine Antwort aus|Kommt kein Angebot|Rührt sich der Vorstand nicht], [stehen die Bänder still|ruht die Arbeit {ort}|warten {kunden} vergeblich auf Lieferungen][ – {kunde} hat schon nachgefragt|].',
        '[Die Geduld der Belegschaft ist aufgebraucht|Die Stimmung {ort} ist am Tiefpunkt|Die Geduld der Leute ist dünn|Die Laune {ort} ist im Keller][, und {kunden} fragen schon, ob Lieferungen ausfallen|; der Betriebsrat erwartet ein Angebot|].',
      ],
      lage_grosskunde: [
        '{kunde}, [einer der wichtigsten Kunden|ein Großkunde|der größte Abnehmer] {f|gen}, kündigt den Rahmenvertrag zum Quartalsende[ – überraschend für den Vertrieb| – der Brief kam ohne Vorwarnung|].',
        '[Der Großkunde {kunde}|Mit {kunde} ein wichtiger Abnehmer] [springt ab|will nicht mehr|zieht sich zurück]: [der Rahmenvertrag ist zum Quartalsende gekündigt|ab dem nächsten Quartal bestellt er woanders][ – ein harter Schlag für den Vertrieb|].',
      ],
      folge_grosskunde: [
        '[Im Vertrieb|In der Verkaufsabteilung|Bei den Kollegen {ort}] [ist die Enttäuschung groß|wird nach Gründen gesucht|rechnet man bereits nach][ – gefragt wird, ob ein Wettbewerber billiger geliefert hat|; ein Gespräch auf Vorstandsebene steht noch aus|].',
        '[Ob sich {kunde} noch umstimmen lässt|Ob ein Angebot den Kunden hält|Ob andere Abnehmer nachziehen], [ist offen|muss der Vorstand jetzt klären|wird sich in den nächsten Tagen zeigen][ – {kunden} beobachten das genau|].',
      ],
      lage_abwerbung: [
        '[Ein Wettbewerber|Die Konkurrenz|Ein Rivale aus der Branche {sektor}] [wirbt|lockt] die Leiterin der Entwicklung {f|gen} und ihr Team ab[ – mit einem Angebot, das deutlich über dem Lohn {f|gen} liegt| – die Kündigungen liegen schon auf dem Tisch|].',
        '[Abwerbung bei {f|dat}|Ein Angriff auf das Team {f|gen}|Unruhe in der Entwicklung {f|gen}]: [die Leiterin der Entwicklung|die Chefin der Entwicklung] [soll samt Team|will mit ihrem Team] zu einem Wettbewerber [wechseln|gehen][; {wer.ein} aus dem Team hat es dem Vorstand gesteckt| – {ort} herrscht Aufregung| – mitten in einer wichtigen Projektphase].',
      ],
      folge_abwerbung: [
        '[Ohne dieses Team|Fehlt dieses Wissen,|Gehen diese Leute,] [geraten laufende Projekte ins Stocken|wird die nächste Projektstufe schwerer|bleibt viel Arbeit {ort} liegen][ – und {kunden} merken es irgendwann|].',
        '[Noch ist nichts unterschrieben|Noch kann der Vorstand {f|gen} reagieren|Noch zögern einige Kollegen {ort}], [aber die Frist ist kurz|doch das Angebot steht|und die Konkurrenz wartet nicht][ – {wer.ein} hofft auf ein Gegenangebot| – die Projekte für {kunden} hängen daran|].',
      ],
      lage_lieferengpass: [
        '{lieferant} kann [wichtige Teile|{stoff}|die bestellten Mengen {stoff}] nicht rechtzeitig liefern[ – die Lager {ort} leeren sich| – ein Ersatz ist auf die Schnelle nicht zu finden|].',
        '[Lieferengpass|Es hakt in der Lieferkette|Nachschub fehlt]: [ein Zulieferer|der Lieferant {lieferant}] [bleibt|hängt] mit {stoff} [zurück|im Rückstand][, und ohne diese Teile steht die Fertigung|, und {kunden} warten auf ihre Bestellungen|].',
      ],
      folge_lieferengpass: [
        '[In der Fertigung|In der Planung|Im Einkauf] [wird umdisponiert|rechnet man mit Verzögerungen|sucht man fieberhaft Ersatz][ – {kunde} hat bereits nach dem Liefertermin gefragt| – das Team {ort} arbeitet mit dem, was da ist|].',
        '[Wie lange der Engpass dauert|Wann wieder geliefert wird|Ob ein zweiter Lieferant einspringen kann], [weiß gerade niemand|ist offen|klärt der Einkauf][; bis dahin zählt jedes Teil|].',
      ],
      lage_tarif: [
        'Die jährliche Tarifrunde [steht an|beginnt|ist eröffnet]: [die Gewerkschaft legt ihre Forderung vor|der Betriebsrat bringt die Forderung der Gewerkschaft mit|die Gewerkschaft hat ihre Liste übergeben][ – {wer.ein} {ort} sagt, die Leute erwarten ein faires Angebot|].',
        '[Tarifrunde|Verhandlungen über den Lohn|Lohnrunde] bei {f|dat}: die Gewerkschaft [fordert mehr Lohn|hat ihre Forderung auf den Tisch gelegt][ und verweist auf die Preise im Land| und erwartet ein ernsthaftes Angebot|].',
      ],
      folge_tarif: [
        '[Wie der Vorstand antwortet,|Das erste Angebot des Vorstands|Die Antwort {f|gen}] [entscheidet über die Stimmung im Betrieb|wird {ort} genau beobachtet|bestimmt, ob es ruhig bleibt][ – auch {kunden} schauen hin|].',
      ],
      lage_sonst: ['Eine Krise trifft {f|akk}[ – zuerst spürbar {ort}|].', '[Unruhige Lage|Ärger im Betrieb] bei {f|dat}: [das Kerngeschäft ist betroffen|der Betrieb {ort} gerät aus dem Takt].'],
      folge_sonst: ['[Der Vorstand muss entscheiden|Eine Entscheidung ist nötig][, bevor sich die Lage verschärft|, und zwar bald].'],
    },
    beispiel(i) {
      const d = dice(i, 'krise');
      return { kind: d.one(['rueckruf', 'datenleck', 'streik', 'grosskunde', 'abwerbung', 'lieferengpass', 'tarif']), ...firmaMitBranche(d), region: d.r() < 0.85 ? d.one(REGIONEN) : null };
    },
  },

  // ==================================================================== Projekt: Kurzbeschreibung beim Start
  /** Daten: {firma, branche, projekt, umfang: klein|mittel|groß} – ein Satz, was das Produkt kann */
  firmprojekt: {
    label: 'Projekt: Kurzbeschreibung', len: [30, 220],
    check: { noDigits: true, forbid: ADVICE },
    vars(d, h) {
      const b = branche(d.branche);
      const prod = N(h.pick(b.prod, 'prod'));
      return { prod, rel: relPron(prod), nutzen: h.pick(b.nutzen, 'nutzen'), kunden: h.pick(b.kunden, 'kunden'), ort: h.pick(b.ort, 'ort'), gross: d.umfang === 'groß' || d.umfang === 'gross', klein: d.umfang === 'klein' };
    },
    rules: {
      text: [
        '{projekt} [wird|soll] {prod|ein:nom} für {kunden} [werden|sein]; {prod|pron} {nutzen}.',
        '[Hinter|Unter dem Namen] {projekt} [steckt|entsteht] {prod|ein:nom} – {prod|pron} {nutzen}[. Gedacht ist {prod|pron} für {kunden}|].',
        '{projekt}: {prod|ein:nom} [für {kunden}|aus der Entwicklung {ort}] – {prod|pron} {nutzen}.',
        '[Das Ziel von|Mit] {projekt}[ ist|:] {prod|ein:nom}[ (<umfang>)|] – {prod|pron} {nutzen}.',
      ],
      umfang: [{ if: 'gross', t: ['ein großer Wurf über mehrere Stufen', 'ehrgeizig und aufwendig'] }, { if: 'klein', t: ['bewusst klein gehalten', 'ein schlanker Versuch'] }, { if: '!gross & !klein', t: ['solide geplant', 'im üblichen Rahmen'] }],
    },
    beispiel(i) { const d = dice(i, 'proj'); return { ...firmaMitBranche(d), projekt: d.one(PROJ), umfang: d.one(['klein', 'mittel', 'groß']) }; },
  },

  // ==================================================================== Produkt: Beschreibung beim Markteintritt
  /** Daten: {name (Produktname), firma, branche, gross} – ein Satz, enthält den Namen, ohne Zahlen */
  firmproduktname: {
    label: 'Produkt: Kurzbeschreibung beim Markteintritt', len: [40, 260],
    check: { noDigits: true, forbid: ADVICE },
    vars(d, h) {
      const b = branche(d.branche);
      // Produktart passend zum Namen („Stahlgetriebe“ ergibt ein Getriebe), sonst neutral – nie eine andere Art als der Name
      const prod = N(prodArt(d.name, b.prod));
      return { f: firmaN(d.firma), prod, rel: relPron(prod), nutzen: h.pick(b.nutzen, 'nutzen'), kunden: h.pick(b.kunden, 'kunden'), ort: h.pick(b.ort, 'ort'), stolz: h.pick(b.stolz, 'stolz'), sektor: sektorName(d.branche) };
    },
    rules: {
      text: [
        '{name} ist [das neue Produkt|die jüngste Entwicklung|der neueste Wurf] {f|gen}: {prod|ein:nom} für {kunden} – {prod|pron} {nutzen}.',
        '[Neu am Markt|Ab sofort erhältlich|Jetzt im Verkauf]: {name}, {prod|ein:nom} {f|gen} [für {kunden}|aus der Entwicklung {ort}|] – {prod|pron} {nutzen}.',
        'Mit {name} [bringt|stellt] {f|nom} {prod|ein:akk} [für {kunden}|] [auf den Markt|vor] – {prod|pron} {nutzen}.',
        '{name} [richtet sich an|ist gedacht für|zielt auf] {kunden}: {prod|ein:nom} {f|gen} – {prod|pron} {nutzen}.',
      ],
      gross: [{ if: 'gross', t: ['ein großer Wurf aus mehreren Entwicklungsstufen', 'das Ergebnis eines langen Projekts'] }, { if: '!gross', t: ['entwickelt {ort}', 'gebaut für {kunden}'] }],
    },
    beispiel(i) { const d = dice(i, 'prod'); return { name: d.one([`Projekt ${d.one(PROJ)}`, d.one(PROJ), `${d.one(PROJ)} Plus`, `${d.one(['Blau', 'Klar', 'Fein', 'Stark'])}${d.one(['werk', 'linie', 'form', 'blick'])}`]), ...firmaMitBranche(d), gross: d.r() < 0.3 }; },
  },

  // ==================================================================== Patenttitel
  /** Daten: {branche, produkt?} – Titel wie beim Patentamt, beginnt mit Verfahren/Vorrichtung/System/Anordnung */
  firmpatentname: {
    label: 'Patent: Titel', len: [12, 90],
    check: { noDigits: true, forbid: ADVICE },
    vars(d, h) { return { zweck: h.pick(PATENT[d.branche] ?? PATENT.industry, 'zweck'), zusatz: h.pick(PAT_ZUSATZ, 'zusatz') }; },
    rules: {
      text: [{ w: 2, t: '<kopf> {zweck}' }, '<kopf> {zweck} {zusatz}'],
      kopf: ['Verfahren', 'Vorrichtung', 'System', 'Anordnung'],
    },
    beispiel(i) { const d = dice(i, 'pat'); return { branche: d.one(SEKTOREN), produkt: d.one(PROJ) }; },
  },

  // ==================================================================== Vorstandsanlass
  /** Daten: {kind: lieferant|rabatt|kraft|gelegenheit|eilauftrag, name, firma, branche} */
  firmanlass: {
    label: 'Vorstandsanlass: Lage', len: [60, 380],
    check: { noDigits: true, forbid: ADVICE },
    vars(d, h) {
      const b = branche(d.branche);
      return { k: ['lieferant', 'rabatt', 'kraft', 'gelegenheit', 'eilauftrag'].includes(d.kind) ? d.kind : 'sonst', f: firmaN(d.firma), stoff: h.pick(b.stoff, 'stoff'), ort: h.pick(b.ort, 'ort'), prod: N(h.pick(b.prod, 'prod')), kunden: h.pick(b.kunden, 'kunden'), wer: beruf(h.pick(b.leute, 'leute')) };
    },
    rules: {
      text: ['<lage_{k}> <zusatz_{k}>', '<lage_{k}>'],
      lage_lieferant: [
        '{name}, ein wichtiger Zulieferer für {stoff}, [steckt in Zahlungsnot|ist knapp bei Kasse|kämpft mit leeren Konten] und bittet um Vorkasse für die nächsten Lieferungen.',
        '[Hilferuf aus der Lieferkette|Ein Zulieferer wankt|Sorgen beim Einkauf]: {name} [braucht Vorkasse|bittet um Geld im Voraus|kann nur noch gegen Vorkasse liefern] – [ohne die {stoff} von dort|ohne diese Lieferungen] stockt die Fertigung {ort}.',
      ],
      zusatz_lieferant: ['[Fällt {name} aus|Geht {name} pleite|Bricht dieser Lieferant weg], [stockt die Fertigung|fehlen Teile {ort}|wird es eng für {kunden}][ – ein Ersatz wäre teurer| – und das mitten im Quartal|].', '[Der Einkauf {f|gen} rät zur Vorsicht|Im Einkauf ist man gespalten|{wer.ein|cap} aus dem Einkauf warnt][, denn ein Wechsel weg von {name} kostet Zeit|, ein schneller Ersatz für {stoff} ist nicht in Sicht| – {name} war bisher verlässlich].'],
      lage_rabatt: [
        '{name} droht, zur Konkurrenz zu gehen, wenn {f|nom} die Preise [für {prod|akk}|] nicht senkt.',
        '[Harte Verhandlung|Preisdruck|Ein Großkunde wird ungeduldig]: {name} [verlangt einen Rabatt|will weniger zahlen|fordert Nachlass][ auf {prod|akk}|] und [droht mit dem Wechsel zur Konkurrenz|deutet an, sonst woanders zu bestellen].',
      ],
      zusatz_rabatt: ['[Im Vertrieb glaubt man an einen Bluff|Ob {name} blufft, weiß niemand|Der Vertrieb {f|gen} ist unsicher, wie ernst es gemeint ist][ – aber {name} ist ein dicker Brocken|; die Marge würde es spüren| – die Verhandlung läuft seit Tagen].', '[Andere Abnehmer|Auch {kunden}|Die übrigen Kunden {f|gen}] [würden einen Rabatt für {name} mitbekommen|schauen genau hin, was {name} herausholt][ – ein Nachlass spricht sich herum| – und könnten nachziehen|].'],
      lage_kraft: [
        '{name}, [eine der erfahrensten Kräfte|eine tragende Stütze|eine der wichtigsten Kräfte] {ort}, hat ein Angebot der Konkurrenz und will kündigen.',
        '[Kündigung in Sicht|Ein Abschied droht|Unruhe im Team]: {name} [hat ein Angebot von der Konkurrenz|wird von einem Wettbewerber umworben] und [denkt ans Gehen|will die Firma verlassen][ – mit viel Wissen über {prod|akk}|].',
      ],
      zusatz_kraft: ['[Fehlt dieses Wissen|Geht {name}|Ohne diese Erfahrung], [verzögert sich die Arbeit|stockt die Entwicklung|wird es {ort} eng][ – das Team hofft auf ein Signal des Vorstands| – {prod|nom} hängt stark daran|].', '[Bei den Kollegen {ort}|Unter den Kolleginnen und Kollegen von {name}|In der Belegschaft {f|gen}] [wird genau beobachtet|schaut man gespannt darauf|fragt man sich], wie der Vorstand [reagiert|antwortet|sich entscheidet].'],
      lage_gelegenheit: [
        '{name} [gibt|verkauft|räumt] eine Fertigungslinie [samt Restbeständen|mit Lagerbestand|samt Werkzeugen] [ab|], [schnell und unter Preis|günstig und sofort|eilig und billig], aber ohne Gewähr[ – passend für {prod|akk}| – {wer.ein} hat das Angebot entdeckt|].',
        '[Eine Gelegenheit|Ein Schnäppchen mit Haken|Ein Angebot, das nicht lange gilt]: {name} [verkauft|räumt] eine Fertigungslinie [samt Restbeständen|mit allem Zubehör][ – unter Preis, aber ohne Gewähr| zu einem auffallend niedrigen Preis, ohne Gewähr].',
      ],
      zusatz_gelegenheit: ['[Läuft die Linie|Funktioniert die Anlage von {name}|Passt die Technik] {ort}, [lohnt es sich deutlich|hätte {f|nom} günstig mehr Kapazität][ – sonst ist das Geld weg| – sonst bleibt nur Schrott|].', '[Prüfen lässt sich wenig|Für eine gründliche Prüfung fehlt die Zeit|Die Unterlagen von {name} sind dünn][; der Verkäufer will bis heute Abend eine Antwort| – {wer.ein} aus der Technik ist skeptisch|, und andere Interessenten stehen bereit].'],
      lage_eilauftrag: [
        '{name} bietet einen lukrativen Eilauftrag – mit Vertragsstrafe, wenn {f|nom} nicht rechtzeitig liefert.',
        '[Ein Eilauftrag|Ein großer Auftrag mit kurzer Frist|Viel Geschäft in wenig Zeit]: {name} [will {prod|akk} schnell haben|braucht dringend Ware|bestellt kurzfristig] und [verlangt eine Vertragsstrafe bei Verspätung|setzt eine Strafe für jede Verspätung an].',
      ],
      zusatz_eilauftrag: ['[Die Leute {ort} müssten Überstunden machen|Ohne Leiharbeit wird es knapp|Die Fertigung {f|gen} ist ohnehin gut ausgelastet][ – {wer.ein} aus der Fertigung warnt vor zu viel Druck| – und {name} besteht auf dem Termin|].', '[Wird es knapp|Hakt es irgendwo|Kommt etwas dazwischen], [wird die Strafe von {name} fällig|kostet der Auftrag mehr, als er bringt|ist der Ärger mit {name} groß][ – ein Risiko für den Ruf bei {kunden|datpl}|].'],
      lage_sonst: ['{name} legt dem Vorstand {f|gen} eine Entscheidung vor[, die bis heute Abend fallen muss|].'],
      zusatz_sonst: ['[Bis heute Abend|Bis zum Abend] muss eine Antwort her.'],
    },
    beispiel(i) {
      const d = dice(i, 'anlass');
      const kind = d.one(['lieferant', 'rabatt', 'kraft', 'gelegenheit', 'eilauftrag']);
      const name = kind === 'kraft' ? personName(d) : d.one(kind === 'lieferant' || kind === 'gelegenheit' ? ['Gerlach Präzisionsteile', 'Morhaus Chemie', 'Steinbach Gießerei', 'Lindqvist Elektronik', 'Hollmann Verpackungen', 'Ostwind Metallbau'] : ['Nordhafen Handelshaus', 'Brenner & Lahm Logistik', 'Kessler Baumärkte', 'Auenthal Versand', 'Valmora Kliniken', 'Feldberg Lebensmittel']);
      return { kind, name, ...firmaMitBranche(d) };
    },
  },

  /** Daten: {label (gewählte Antwort), betrag (Text, z. B. „0,4 Mio. €“), gut, schlecht, level (Text, z. B. „+0,2 %“)} */
  'firmanlass.folge': {
    llm: 'firmanlass', label: 'Vorstandsanlass: Folge der Entscheidung', len: [30, 260],
    check: { facts, forbid: ADVICE },
    rules: {
      text: [{ if: 'gut', t: '<gut>' }, { if: 'schlecht', t: '<schlecht>' }, { if: '!gut & !schlecht', t: '<level>' }],
      gut: [
        '[Es hat sich gelohnt|Die Rechnung ist aufgegangen|Gut entschieden|Volltreffer|Der Mut hat sich bezahlt gemacht]: „{label}“ [spült {betrag} in die Firmenkasse|bringt {betrag} als Ertrag|liefert {betrag} für die Firmenkasse][ – der Vorstand darf zufrieden sein| – abgerechnet mit dem Quartalsbericht| – ein Lob an alle, die mitgezogen haben|].',
        '„{label}“ [zahlt sich aus|war die richtige Wahl|hat sich ausgezahlt|erweist sich als kluger Zug]: {betrag} [fließen|gehen|kommen] [in die Firmenkasse|auf das Firmenkonto][, verbucht mit dem Quartalsbericht| – mehr, als mancher erwartet hatte| – so darf es weitergehen|].',
      ],
      schlecht: [
        '[Es ist schiefgegangen|Die Wette ging nicht auf|Diesmal lag der Vorstand daneben|Pech gehabt|Das ging daneben]: „{label}“ [kostet {betrag}|belastet die Kasse mit {betrag}|schlägt mit {betrag} zu Buche][ – abgerechnet mit dem Quartalsbericht| – eine Lehre für das nächste Mal| – ärgerlich, aber verkraftbar|].',
        '„{label}“ [hat sich nicht ausgezahlt|ging schief|war ein Fehlgriff|hat nicht funktioniert]: {betrag} [Kosten stehen im Quartalsbericht|belasten das Ergebnis|fehlen jetzt in der Kasse][ – der Vorstand nimmt es sportlich| – beim nächsten Anlass gilt mehr Vorsicht|].',
      ],
      level: [
        '„{label}“ [wirkt nach|hat Folgen|zeigt Wirkung|bleibt nicht ohne Spuren]: das Gewinnniveau ändert sich um {level}[ – dauerhaft| – und zwar auf Dauer| – sichtbar in den nächsten Quartalen|].',
        '[Die Folge von|Spät, aber spürbar:|Nachwirkung von|Abgerechnet:] „{label}“ verschiebt das Gewinnniveau um {level}[ – dauerhaft| – das bleibt|].',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'folge');
      const r = d.r();
      return { label: d.one(['Vorkasse leisten', 'Hart bleiben', 'Befördern und Verantwortung geben', 'Ziehen lassen', 'Nur die Restbestände', 'Die ganze Linie', 'Annehmen, mit Überstunden', 'Annehmen, mit Leiharbeit', 'Abwarten']), betrag: mio(d.int(20, 900) * 1000), gut: r < 0.45, schlecht: r >= 0.45 && r < 0.85, level: `${d.r() < 0.5 ? '+' : '−'}${(d.int(1, 9) / 10).toLocaleString('de-DE')} %` };
    },
  },
};
