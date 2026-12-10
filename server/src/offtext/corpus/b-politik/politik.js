// Gebiet B – Politik: Ausschussbericht, Wahlprogramme, Wahlkampf, Koalitionsverhandlungen, Bürgerfragen, Briefing und
// Enthüllungen. Daten kommen aus polai.js (Form siehe jeweils „Daten:“). Die Gesetzesvorlagen selbst (polVorlage)
// erzeugt die Offline-Maschine nicht: ohne Sprachmodell gilt der feste Katalog aus world.js.
import { liste, pct, nachname } from '../../de.js';
import { dice, parteiBsp, TITEL, ministeriumBsp } from './beispiele.js';
import { STAEDTE, person } from '../gemeinsam/index.js';
import { NPC_PARTIES, SECTORS } from '../../../world.js';
const SEK = Object.values(SECTORS).map((s) => s.name);

/** wie MARKET_RE in polai.js: keine Aussagen über Kurse und Börse in politischen Texten */
const MARKET_RE = /\bkurs(?:e|en|ziel\w*|sturz|anstieg|rutsch|gewinn\w*|verlust\w*|explosion|rally)?\b|\baktien? (?:steig|fall|leg)|rally|kursrakete|einbrechen|durch die decke/i;
const factsAll = (d) => `${JSON.stringify(d)} 100 50`;
const quote = (xs) => liste((xs ?? []).map((x) => `„${x}“`));
const ACHSE = { markt: 'Markt und Wirtschaft', staat: 'Staat und Soziales', oeko: 'Ökologie' };

// Haltungssätze der Parteien je Achse und Richtung (Wir-Form), aus Bausteinen zusammengesetzt
const HALTUNG = {
  prog_markt_pos: [
    'Wir setzen auf [Wettbewerb|freie Unternehmen|Leistung], [weniger Bürokratie|schlanke Verfahren|einfache Regeln] und Betriebe, die [investieren|wachsen|einstellen] können.',
    '[Wer etwas schaffen will|Wer gründet und investiert|Wer Arbeitsplätze schafft], [soll dafür nicht bestraft werden|braucht Freiraum statt Formulare|verdient Rückenwind statt Auflagen].',
    '[Steuern runter, Tempo rauf|Weniger Vorschriften, mehr Freiheit|Mehr Markt, weniger Mangelverwaltung] – [so kommt Wiborien voran|davon profitieren am Ende alle|das ist unser Kompass].',
  ],
  prog_markt_neg: [
    'Die Wirtschaft muss den Menschen dienen – [faire Löhne|sichere Arbeitsplätze|gute Arbeitsbedingungen] gehen vor [schnellen Gewinnen|Renditen|Gewinnmaximierung].',
    '[Wer arbeitet|Wer jeden Tag zur Schicht geht|Wer den Laden am Laufen hält], [muss davon gut leben können|verdient Respekt und einen fairen Lohn|darf nicht der Verlierer sein].',
    '[Märkte brauchen Regeln|Freiheit braucht Grenzen|Wettbewerb braucht Fairness] – [dafür stehen wir ein|das sorgt für Gerechtigkeit|das schützt die Beschäftigten].',
  ],
  prog_staat_pos: [
    'Ein starker Staat sorgt für [gute Schulen|sichere Renten|lebendige Kommunen|verlässliche Kliniken] und [lässt niemanden zurück|hält das Land zusammen|investiert in die Zukunft].',
    '[Wir investieren|Wir stecken das Geld] in [Schienen, Schulen und Netze|Pflege, Bildung und Busse|Kitas, Kliniken und Kommunen] – [dort, wo der Markt nicht hinkommt|für das ganze Land|in Stadt und Dorf].',
    '[Zusammenhalt|Gerechtigkeit|Sicherheit im Alltag] ist [kein Luxus|unser Auftrag|die Grundlage für alles andere].',
  ],
  prog_staat_neg: [
    'Der Staat soll [schlank|bescheiden|effizient] sein und den Bürgern [mehr von ihrem Geld lassen|nicht ständig in die Tasche greifen|mehr Eigenverantwortung zutrauen].',
    '[Jeder Euro Steuergeld|Jede Abgabe|Jede neue Behörde] gehört auf den Prüfstand – [ohne Ausnahme|zuerst bei der Verwaltung|bevor neue Schulden kommen].',
    '[Weniger Staat|Weniger Bevormundung|Weniger Bürokratie] heißt [mehr Freiheit|mehr Tempo|mehr Verantwortung für jeden Einzelnen].',
  ],
  prog_oeko_pos: [
    'Klimaschutz ist für uns [Standortpolitik|Zukunftspolitik|Wirtschaftspolitik]: [saubere Energie|moderne Netze|neue Technik] [und|sowie] [sichere Jobs|bezahlbare Preise|starke Regionen].',
    '[Jedes Windrad|Jede Solaranlage|Jedes neue Stromnetz] macht Wiborien [unabhängiger|moderner|zukunftsfester] – [darauf setzen wir|dafür kämpfen wir|das bauen wir aus].',
    '[Unsere Kinder|Die nächste Generation|Die Jüngeren] sollen ein [lebenswertes|sauberes|starkes] Wiborien erben.',
  ],
  prog_oeko_neg: [
    '[Bezahlbare Energie geht|Sichere Arbeitsplätze gehen|Planbare Preise gehen] für uns vor [neuen Auflagen|teuren Verboten|immer neuen Abgaben].',
    'Klimaschutz [ja – aber mit Augenmaß|nur mit den Menschen, nicht gegen sie|darf Industrie und Pendler nicht überfordern].',
    '[Auf dem Land|In der Industrie|Im Handwerk] [hängt vieles am bezahlbaren Diesel|zählt jeder Cent bei der Energie|braucht man Lösungen statt Verbote].',
  ],
};

export const POLITIK = {
  // ==================================================================== Ausschussbericht „Was ändert sich für wen?“
  /**
   * Daten: {titel, kompromiss, gewinner[{name, staerke}], verlierer[{name, staerke}], gp[Gruppen], gn[Gruppen],
   * kosten: Anteil am BIP (+ kostet, − bringt), rechtlich: bool, tage}
   */
  polAusschuss: {
    label: 'Ausschussbericht', len: [120, 900],
    check: { facts: (d, v) => `${factsAll(d)} ${v.kpct}`, forbid: [MARKET_RE] },
    vars(d) {
      const fmt = (xs) => liste((xs ?? []).map((x) => `${x.name} (${x.staerke})`));
      const k = Number(d.kosten) || 0;
      return { win: d.gewinner?.length ? fmt(d.gewinner) : null, lose: d.verlierer?.length ? fmt(d.verlierer) : null, keine: !d.gewinner?.length && !d.verlierer?.length,
        gpl: d.gp?.length ? liste(d.gp) : null, gnl: d.gn?.length ? liste(d.gn) : null, kpct: pct(Math.abs(k), 2), kostet: k > 0, bringt: k < 0 };
    },
    rules: {
      text: [
        '<auftakt> [?win:<win>] [?lose:<lose>] [?keine:<keine>] [?gpl:<gp>] [?gnl:<gn>] <haushalt> <kraft>',
        '<auftakt> [?gpl:<gp>] [?gnl:<gn>] [?win:<win>] [?lose:<lose>] [?keine:<keine>] <haushalt> <kraft>',
      ],
      auftakt: [
        'Der [Fachausschuss|Ausschuss] legt seinen Bericht zu „{titel}“ vor[?kompromiss: – in einer abgeschwächten Kompromissfassung].',
        '[Nach mehreren Sitzungen|Nach Anhörungen und Beratungen|Nach zähen Beratungen] [liegt der Ausschussbericht zu „{titel}“ vor|ist der Ausschussbericht zu „{titel}“ fertig][?kompromiss: – er bezieht sich auf die abgeschwächte Kompromissfassung].',
        '„{titel}“: [Was ändert sich für wen?|Wer gewinnt, wer verliert?|Die Folgen im Überblick] [Der Ausschuss|Der Fachausschuss] hat [nachgerechnet|die Vorlage geprüft|seine Einschätzung vorgelegt][?kompromiss: – auf Grundlage der Kompromissfassung].',
      ],
      gn_was: ['so steht es im Bericht', 'auch wenn die Mehrheit das bestreitet', 'die Verbände sind alarmiert', 'das dürfte für Unmut sorgen', 'darauf weist der Bericht ausdrücklich hin', 'wenn auch in Grenzen', 'zumindest in den ersten Jahren'],
      win: ['[Mehr verdienen dürften|Profitieren dürften|Zu den Gewinnern zählen voraussichtlich] {win}.', '[Bessere Geschäfte|Rückenwind|Mehr Umsatz] [erwartet der Ausschuss|sieht der Bericht] für {win}.'],
      lose: ['[Belastet werden|Draufzahlen müssen|Weniger verdienen dürften] {lose}.', '[Einbußen|Belastungen|Gegenwind] [erwartet der Ausschuss|sieht der Bericht] für {lose}.'],
      keine: ['[Direkte Folgen für einzelne Branchen|Spürbare Folgen für bestimmte Branchen|Gewinner oder Verlierer unter den Branchen] [sieht der Ausschuss nicht|erwartet der Bericht nicht|nennt der Bericht nicht] – <keine_was>.'],
      keine_was: ['die Wirkung verteilt sich breit', 'es geht eher um Regeln als um Geld', 'die Wirtschaft insgesamt bleibt weitgehend unberührt', 'die Folgen treffen vor allem den Alltag', 'betroffen sind eher Verbraucher als Betriebe', 'Unternehmen müssen sich kaum umstellen'],
      gp: ['Im Alltag profitieren [vor allem|in erster Linie|besonders] {gpl}[ – <gp_was>|].', '[Für|Bei] {gpl} [dürfte sich der Alltag verbessern|wäre das eine Entlastung|bringt die Vorlage Vorteile][ – <gp_was>|].', '[Gewinner im Alltag|Im Alltag vorn] sind laut Bericht {gpl}.'],
      gp_was: ['das betont der Bericht ausdrücklich', 'zumindest auf dem Papier', 'vor allem auf längere Sicht', 'etwa durch niedrigere Kosten', 'spürbar im Geldbeutel', 'wenn auch nicht sofort', 'so die Einschätzung der Fachleute'],
      gn: ['Mehr zahlen oder verzichten müssen [vor allem|in erster Linie|im Alltag] {gnl}[ – <gn_was>|].', '[Belastet|Zur Kasse gebeten] werden im Alltag [vor allem|besonders|zuerst] {gnl}[ – <gn_was>|].', '[Nachteile|Mehrkosten|Belastungen] [kommen auf {gnl} zu|drohen {gnl}][ – <gn_was>|].'],
      haushalt: [
        { if: 'kostet', t: ['[Den Staat kostet das|Die Staatskasse belastet das mit|Für den Haushalt bedeutet das Mehrausgaben von] jährlich {kpct} des BIP<hh_zus>.', 'Die Kosten [beziffert der Ausschuss|schätzt der Bericht|veranschlagen die Fachleute] auf {kpct} des BIP im Jahr<hh_zus>.'] },
        { if: 'bringt', t: ['[Der Staat nimmt dadurch|Die Staatskasse gewinnt dadurch|Für den Haushalt springen dabei] jährlich {kpct} des BIP [zusätzlich ein|hinzu|heraus]<hh_zus>.'] },
        { if: '!kostet & !bringt', t: ['[Für den Haushalt|Für die Staatskasse|Für den Finanzminister] ist die Vorlage [neutral|ohne Folgen|ein Nullsummenspiel]<hh_zus>.', '[Mehrkosten|Zusätzliche Ausgaben|Neue Löcher im Etat] [entstehen dem Staat nicht|sieht der Bericht nicht|erwartet der Ausschuss nicht]<hh_zus>.'] },
      ],
      hh_zus: [' – <hh_was>', '; <hh_was>', ', <hh_was2>'],
      hh_was2: ['wie der Bericht festhält', 'so die Rechnung des Ausschusses', 'gerechnet über die ersten Jahre', 'nach vorsichtiger Schätzung', 'ohne Gegenfinanzierung'],
      hh_was: ['darüber dürfte im Plenum gestritten werden', 'die Opposition hat dazu Fragen angekündigt', 'das Finanzministerium hat die Zahl bestätigt', 'eine Gegenfinanzierung nennt der Bericht nicht', 'die Rechnung gilt für die ersten Jahre', 'Fachleute halten die Schätzung für vorsichtig'],
      recht: ['[rechtlich|juristisch|verfassungsrechtlich] [ist die Vorlage allerdings umstritten|gibt es allerdings Bedenken|steht sie auf wackligen Beinen], [eine Klage vor dem Verfassungsgericht ist möglich|das Verfassungsgericht könnte angerufen werden|eine Klage ist nicht ausgeschlossen]'],
      kraft: ['<kr_a> <kr_b>[?rechtlich: – <recht>], <kr_c>.', '<kr_b2>, <kr_a2>[?rechtlich:; <recht>] – <kr_c>.'],
      kr_a: ['Beschlossen träte das Gesetz', 'Nach einem Beschluss träte das Gesetz', 'Im Fall der Zustimmung träte die Regelung', 'Kommt die Mehrheit zustande, träte das Gesetz', 'Passiert die Vorlage das Parlament, träte sie'],
      kr_b: ['{tage|menge:Handelstag:Handelstage} nach der Verkündung in Kraft', 'erst {tage|menge:Handelstag:Handelstage} nach der Verkündung in Kraft', 'schon {tage|menge:Handelstag:Handelstage} nach der Verkündung in Kraft'],
      kr_b2: ['{tage|menge:Handelstag:Handelstage} nach der Verkündung', 'Bereits {tage|menge:Handelstag:Handelstage} nach der Verkündung', 'Schon {tage|menge:Handelstag:Handelstage} nach der Verkündung'],
      kr_a2: ['so der Bericht, würde das Gesetz gelten', 'würde die Regelung laut Ausschuss greifen', 'gälte das Gesetz nach einem Beschluss', 'würde die Vorlage bei Zustimmung wirksam'],
      kr_c: ['so sieht es das Verfahren vor', 'eine Übergangsfrist gibt es nicht', 'Betriebe und Haushalte müssten sich rasch darauf einstellen', 'vorausgesetzt, die Länderkammer spielt mit', 'sofern kein Gericht dazwischenkommt', 'wie bei Gesetzen dieser Art üblich'],
    },
    beispiel: (i) => {
      const d = dice(i, 'aus');
      const st = () => d.one(['leicht', 'spürbar', 'deutlich']);
      const secs = d.some(SEK, 4);
      return { titel: d.one(TITEL), kompromiss: d.r() < 0.3, gewinner: secs.slice(0, d.int(0, 2)).map((s) => ({ name: s, staerke: st() })), verlierer: secs.slice(2, 2 + d.int(0, 2)).map((s) => ({ name: s, staerke: st() })),
        gp: d.some(['Rentnerinnen und Rentner', 'Beschäftigte', 'junge Leute', 'die Landbevölkerung'], d.int(0, 2)), gn: d.some(['Selbstständige und Unternehmen', 'Pendler'], d.int(0, 1)),
        kosten: d.one([0, 0.15, 0.4, -0.2, 0.08]), rechtlich: d.r() < 0.25, tage: d.int(2, 3) };
    },
  },

  // ==================================================================== Kurzprogramm einer Partei (Wir-Form)
  /** Daten: {name, short, achsen[{k: 'markt'|'staat'|'oeko', pos: bool}], kern[Titel]} */
  polProgramm: {
    label: 'Kurzprogramm einer Partei', len: [100, 700],
    check: { facts: factsAll, forbid: [MARKET_RE] },
    vars(d) {
      const [a1, a2] = d.achsen ?? [];
      const id = (a) => (a ? `${a.k}_${a.pos ? 'pos' : 'neg'}` : null);
      return { a1: id(a1), a2: id(a2), kernl: d.kern?.length ? quote(d.kern) : null };
    },
    rules: {
      text: [
        '<intro> [?a1:<prog_{a1}>] [?a2:<prog_{a2}>] [?!a1:<mitte>] [?kernl:<kern>] [?40:<schluss>]',
        '<intro> [?kernl:<kern>] [?a1:<prog_{a1}>] [?a2:<prog_{a2}>] [?!a1:<mitte>] [?30:<schluss>]',
      ],
      wiborien: [
        { if: 'a1=="oeko_pos"', t: ['sauber und modern', 'klimafest und modern', 'grün und erfinderisch'] },
        { if: 'a1=="markt_pos"', t: ['wirtschaftlich stark', 'dynamisch und erfolgreich', 'mutig und wettbewerbsfähig'] },
        { if: 'a1=="staat_pos"', t: ['gerecht und sicher', 'solidarisch und verlässlich', 'sozial und gerecht'] },
        { if: '!a1 | a1=="oeko_neg" | a1=="markt_neg" | a1=="staat_neg"', t: ['bodenständig und bezahlbar', 'vernünftig und bezahlbar', 'fleißig und frei'] },
      ],
      intro: [
        'Die {short} tritt an für ein Wiborien, das <wiborien> ist.',
        '[Unser Ziel|Unser Versprechen|Wofür wir stehen]: ein Wiborien, das <wiborien> ist – dafür tritt die {short} an.',
        'Wir in der {short} ({name}) wollen ein Wiborien, das <wiborien> ist.',
      ],
      mitte: ['Wir stehen für [Ausgleich statt Lagerdenken|die Mitte statt Extreme|Vernunft statt Parolen].', '[Kompromiss ist für uns keine Schwäche|Wir verbinden statt zu spalten] – [das ist unsere Stärke|das braucht das Land].'],
      kern: ['Unsere Kernvorhaben: {kernl}.', '[Ganz oben auf unserer Liste|Was wir zuerst anpacken|Unsere wichtigsten Vorhaben]: {kernl}.', '[Konkret heißt das|Dafür stehen] {kernl}.'],
      schluss: ['[Am Wahltag zählt jede Stimme|Packen wir es gemeinsam an|Wiborien kann mehr].', '[Dafür bitten wir um Ihr Vertrauen|Machen Sie mit|Darauf können Sie sich verlassen].'],
      ...HALTUNG,
    },
    beispiel: (i) => {
      const d = dice(i, 'prog');
      const p = d.one(NPC_PARTIES);
      const ax = d.some(['markt', 'staat', 'oeko'], d.int(0, 2)).map((k) => ({ k, pos: d.r() < 0.5 }));
      return { name: p.name, short: p.short, achsen: ax, kern: d.some(TITEL, d.int(0, 3)) };
    },
  },

  // ==================================================================== Wahlkampf
  /** Daten: {name, rolle, short, ort, thema, haltung (Satz der Partei)} – muss den Nachnamen enthalten */
  'polWahlkampf.kundgebung': {
    llm: 'polWahlkampf', label: 'Wahlkampf: Kundgebung', len: [100, 480],
    check: { facts: factsAll, forbid: [MARKET_RE] },
    vars(d) { return { nn: nachname(d.name), satz: String(d.haltung ?? '').replace(/[.!?]$/, '') }; },
    rules: {
      text: ['<szene> <rede> <echo>', '<szene> <echo> <rede>'],
      szene: [
        '[Auf dem Marktplatz von|Vor dem Rathaus von|In einer vollen Halle in|Unter freiem Himmel in] {ort} sprach {name}, {rolle}, [vor vollen Reihen|vor Hunderten Zuhörern|vor einer großen Menge] über {thema}.',
        '[Wahlkampfauftritt in|Heimspiel in|Großer Auftritt in] {ort}: {name}, {rolle}, [machte|stellte] {thema} [zum Hauptthema|in den Mittelpunkt].',
      ],
      rede: ['„{satz}“, rief {nn} unter Applaus.', '„{satz}“ – [für diesen Satz gab es|dafür erntete {nn}] [lauten Beifall|stehende Ovationen|viel Applaus].', '{nn} [wurde deutlich|legte nach|fand klare Worte]: „{satz}.“'],
      echo: ['Die Umfrageinstitute sehen danach Rückenwind für die {short}.', '[Nach dem Auftritt|Am Abend] [sprachen Beobachter von einem gelungenen Tag für die {short}|meldeten die Institute leichten Rückenwind für die {short}].', 'Für die {short} [war es ein guter Tag|zahlt sich der Auftritt offenbar aus] – [die Umfragen ziehen an|die Stimmung im Lager ist gut].'],
    },
    beispiel: (i) => wkBsp(i),
  },
  /** Daten wie Kundgebung – Patzer im Sonntagsinterview */
  'polWahlkampf.patzer': {
    llm: 'polWahlkampf', label: 'Wahlkampf: Patzer', len: [100, 480],
    check: { facts: factsAll, forbid: [MARKET_RE] },
    vars(d) { return { nn: nachname(d.name) }; },
    rules: {
      text: ['<patzer> <folge>', '<patzer> <nachspiel> <folge>'],
      patzer: [
        'Im Sonntagsinterview geriet {name}, {rolle}, ins Schlingern, als es um {thema} ging, und musste eine Aussage später korrigieren.',
        '[Schwacher Auftritt|Ein Patzer zur Unzeit|Ungemütliche Minuten] für {name}, {rolle}: Als es um {thema} ging, [verhedderte sich {nn} in den Zahlen|kam {nn} bei den Details ins Stocken|verhaspelte sich {nn}].',
        'Ausgerechnet [als es um {thema} ging|in der Debatte um {thema}] fehlten {name}, {rolle}, [im Sonntagsinterview|vor laufender Kamera] die Antworten.',
      ],
      nachspiel: ['[Am Abend|Wenig später|Noch am selben Tag] [musste|ließ] {nn} [eine Klarstellung nachschieben|eine Korrektur verbreiten|über die Pressestelle nachbessern].'],
      folge: ['Die Konkurrenz nutzte den Patzer sofort – die {short} ist in der Defensive.', '[Die politischen Gegner|Die anderen Parteien] [griffen das dankbar auf|spotteten noch am Abend]; die {short} muss nun [Schadensbegrenzung betreiben|in die Offensive kommen|aufholen].', 'Für die {short} [kommt das zur Unzeit|ist das ein Rückschlag] – [die Umfragen geben nach|die Konkurrenz legt zu].'],
    },
    beispiel: (i) => wkBsp(i),
  },
  /** Daten: {sieger, verlierer} (Kürzel) – letzte Zeile des TV-Duells (Moderation) */
  'polWahlkampf.fazit': {
    llm: 'polWahlkampf', label: 'TV-Duell: Fazit der Moderation', len: [40, 240],
    check: { facts: factsAll },
    rules: {
      text: [
        'Die Blitzumfrage nach der Sendung sieht {sieger} vorn – {verlierer} wirkte in der Defensive.',
        '[Nach der Sendung|In der Blitzumfrage] [liegt|hat] {sieger} [knapp|klar|deutlich] [vorn|die Nase vorn]; {verlierer} [kam selten aus der Defensive|fand kaum ins Duell|blieb blass].',
        '[Das Publikum|Die Zuschauer] [sahen|sehen] {sieger} als [Sieger|Gewinner] des Abends – {verlierer} [musste sich oft rechtfertigen|wirkte angespannt|kam schwer in Fahrt].',
      ],
    },
    beispiel: (i) => { const d = dice(i, 'tv'); const [a, b] = d.some(NPC_PARTIES, 2); return { sieger: a.short, verlierer: b.short }; },
  },

  // ==================================================================== Koalitionsverhandlungen (Chronik)
  /** Daten: {parteien[Kürzel], sitze, gesamt, grund?} */
  'polKoalition.sondierung': {
    llm: 'polKoalition', label: 'Koalition: Sondierung', len: [60, 420],
    check: { facts: factsAll },
    vars(d) { const n = d.parteien ?? []; return { allein: n.length < 2, pl: liste(n), p0: n[0] }; },
    rules: {
      text: ['[?grund:{grund}: ]<start> <mehrheit>'],
      start: [
        { if: '!allein', t: ['Die {pl} sondieren eine gemeinsame Regierung.', '[Erste Gespräche|Vertrauliche Gespräche|Sondierungen] zwischen {pl} [haben begonnen|laufen]: Es geht um eine gemeinsame Regierung.', '{pl} [loten aus|prüfen], ob es für eine gemeinsame Regierung reicht.'] },
        { if: 'allein', t: ['Die {p0} bereitet eine Alleinregierung vor.', 'Die {p0} [will allein regieren|braucht keinen Partner] und [bereitet die Regierungsbildung vor|stellt ihr Team zusammen].'] },
      ],
      mehrheit: [
        { if: '!allein', t: ['Zusammen kommen sie auf {sitze} von {gesamt} Sitzen – genug für eine Mehrheit.', 'Mit {sitze} von {gesamt} Sitzen [hätten|haben] sie [eine Mehrheit|eine tragfähige Mehrheit].'] },
        { if: 'allein', t: ['Sie kommt allein auf {sitze} von {gesamt} Sitzen – genug für eine Mehrheit.', '{sitze} von {gesamt} Sitzen reichen [für eine eigene Mehrheit|für die Regierung ohne Partner].'] },
      ],
    },
    beispiel: (i) => { const d = dice(i, 'sond'); const ps = d.some(NPC_PARTIES, d.int(1, 3)).map((p) => p.short); return { parteien: ps, sitze: d.int(101, 140), gesamt: 200, grund: d.r() < 0.3 ? 'Nach der Wahl' : null }; },
  },
  /** Daten: {achse, hi, lo, wantHi, wantLo, hart?: Titel} */
  'polKoalition.streit': {
    llm: 'polKoalition', label: 'Koalition: Streitpunkte', len: [60, 420],
    check: { facts: factsAll },
    rules: {
      text: ['<streit> [?hart:<hart>]'],
      streit: [
        'Gestritten wurde vor allem über {achse}: Die {hi} drängt auf {wantHi}, die {lo} hält mit {wantLo} dagegen.',
        '[Knackpunkt|Größter Streitpunkt|Am härtesten gerungen wurde um] {achse}: [Während die {hi} {wantHi} will, pocht die {lo} auf {wantLo}|Die {hi} will {wantHi}, die {lo} {wantLo}].',
        'Bei {achse} [liegen|lagen] die Partner [weit auseinander|über Kreuz]: {wantHi} [fordert die {hi}|verlangt die {hi}], {wantLo} [die {lo}|setzt die {lo} dagegen].',
      ],
      hart: ['Am schwierigsten war „{hart}“.', '[Besonders umstritten|Am längsten verhandelt] war „{hart}“.', '„{hart}“ [kostete die meisten Nerven|blieb bis zuletzt offen].'],
    },
    beispiel: (i) => { const d = dice(i, 'str'); const [a, b] = d.some(NPC_PARTIES, 2); return { achse: d.one(['Markt & Wirtschaft', 'Staat & Soziales', 'Ökologie']), hi: a.short, lo: b.short, wantHi: 'Entlastungen für Unternehmen', wantLo: 'mehr Schutz für Beschäftigte', hart: d.r() < 0.6 ? d.one(TITEL) : null }; },
  },
  /** Daten: {verteilung[{n, short}]} */
  'polKoalition.ressorts': {
    llm: 'polKoalition', label: 'Koalition: Ressorts', len: [40, 320],
    check: { facts: factsAll },
    vars(d) { return { vl: liste((d.verteilung ?? []).map((x) => `${x.n} für die ${x.short}`)) }; },
    rules: { text: ['Bei den Ministerien einigten sich die Partner nach Sitzen: {vl}.', '[Die Ressorts sind verteilt|Die Ministerien sind vergeben] – [nach Sitzen|nach Stärke der Fraktionen]: {vl}.', '[Nach Fraktionsstärke|Gemäß den Sitzen] [verteilen|teilen] die Partner die Ministerien [auf|unter sich auf]: {vl}.'] },
    beispiel: (i) => { const d = dice(i, 'res'); return { verteilung: d.some(NPC_PARTIES, 2).map((p) => ({ n: d.int(1, 5), short: p.short })) }; },
  },
  /** Daten: {partei} */
  'polKoalition.allein': {
    llm: 'polKoalition', label: 'Koalition: Alleinregierung', len: [40, 320],
    rules: { text: ['Die {partei} regiert allein – Streitpunkte mussten nur innerhalb der eigenen Reihen geklärt werden.', '[Ohne Partner|Allein an der Regierung] [muss|kann] die {partei} [nur sich selbst überzeugen|keine Kompromisse schließen] – [gestritten wurde allenfalls intern|die Linie gibt die Parteispitze vor].'] },
    beispiel: (i) => ({ partei: dice(i, 'al').one(NPC_PARTIES).short }),
  },
  /** Daten: {vorhaben[Titel], chef} */
  'polKoalition.einigung': {
    llm: 'polKoalition', label: 'Koalition: Einigung', len: [40, 480],
    check: { facts: factsAll },
    vars(d) { return { vl: d.vorhaben?.length ? quote(d.vorhaben) : null }; },
    rules: {
      text: ['<inhalt> <chef>', '<chef> <inhalt>'],
      inhalt: [{ if: 'vl', t: ['Im Vertrag {vorhaben|num:steht:stehen} {vl}.', '[Vereinbart {vorhaben|num:ist:sind}|Auf der Liste {vorhaben|num:steht:stehen}] {vl}.', 'Der Vertrag nennt {vl}.'] }, { if: '!vl', t: ['Der Vertrag setzt auf Verwalten statt neuer Vorhaben.', '[Große Vorhaben|Neue Projekte] [enthält der Vertrag nicht|sind nicht geplant] – [Verwalten steht im Vordergrund|Stabilität geht vor].'] }],
      chef: ['Regierungschef/in wird {chef}.', '[An der Spitze der Regierung steht|Die Regierung führt] {chef}.'],
    },
    beispiel: (i) => { const d = dice(i, 'ein'); const p = person({ pick: (l) => d.one(l), chance: (x) => d.r() < x }, 'chef'); return { vorhaben: d.some(TITEL, d.int(0, 3)), chef: p.name }; },
  },

  // ==================================================================== Bürgerfragen
  /** Daten: {thema: haushalt|arbeit|energie|pflege|netz|sicherheit|preise|vorlage, titel? (bei vorlage)} – eine Frage mit „?“ */
  'polBuergerfrage.frage': {
    llm: 'polBuergerfrage', label: 'Bürgerfrage', len: [25, 260],
    rules: {
      text: ['<frage_{thema}>'],
      frage_haushalt: ['Wird bei meiner Rente gespart, wenn der Haushalt nicht reicht?', '[Ich lese ständig vom Haushaltsloch|Überall heißt es, der Haushalt reiche nicht]. [Wo genau wollen Sie sparen|Wer muss am Ende dafür bezahlen]?', 'Wie wollen Sie den Haushalt in Ordnung bringen, ohne [bei der Rente zu kürzen|die Steuern zu erhöhen|neue Schulden zu machen]?'],
      frage_arbeit: ['In unserem Betrieb wird über Kurzarbeit geredet. Was tun Sie, damit die Jobs bleiben?', '[Mein Sohn sucht seit Monaten einen Ausbildungsplatz|In unserer Firma geht die Angst um]. Was tun Sie für [Ausbildung und Arbeitsplätze|sichere Jobs] in der Region?', 'Wie wollen Sie [verhindern|dafür sorgen], dass [noch mehr Betriebe schließen|die Arbeitsplätze bei uns bleiben]?'],
      frage_energie: ['Heizen wird für uns auf dem Land immer teurer. Wie wollen Sie uns entlasten?', '[Die Stromrechnung|Die Gasrechnung|Die Heizkostenabrechnung] hat mich [erschreckt|umgehauen]. [Was tun Sie gegen die hohen Energiepreise|Wann kommt eine Entlastung]?', 'Wie sollen [kleine Betriebe|Familien wie unsere] die Energiepreise noch stemmen – und was tun Sie dagegen?'],
      frage_pflege: ['Meine Mutter wartet seit Wochen auf einen Pflegeplatz. Was ändern Sie daran?', '[In unserer Klinik fehlt Personal an allen Ecken|Die Pflegekräfte bei uns sind am Limit]. Was tun Sie für Pflege und Gesundheit?', 'Warum [dauert es so lange|ist es so schwer], einen Arzttermin oder einen Pflegeplatz zu bekommen?'],
      frage_netz: ['Bei uns im Dorf bricht das Netz ständig ab. Wann kommt der Ausbau?', '[Homeoffice|Online-Unterricht] ist bei uns kaum möglich, weil das Internet so langsam ist. Wann kommt endlich Glasfaser?', 'Was tun Sie, damit [der Mobilfunk|das schnelle Internet] auch in den Dörfern ankommt?'],
      frage_sicherheit: ['Wofür wird das Geld im Verteidigungsetat konkret ausgegeben?', 'Können Sie erklären, [wofür|wie sinnvoll] das Geld [für Sicherheit|im Verteidigungsetat] ausgegeben wird?', 'Wie stellen Sie sicher, dass der Verteidigungsetat [nicht verschwendet wird|sinnvoll ausgegeben wird]?'],
      frage_preise: ['Der Wocheneinkauf wird immer teurer. Was tut die Regierung für die Verbraucher?', '[An der Supermarktkasse|Beim Bäcker|Beim Wocheneinkauf] wird mir jedes Mal anders. Wie wollen Sie die Preise in den Griff bekommen?', 'Was [unternehmen|tun] Sie, damit das Leben für normale Familien [wieder bezahlbar wird|nicht noch teurer wird]?'],
      frage_vorlage: ['Wie stimmen Sie bei „{titel}“ ab – und warum?', 'Wie [werden|wollen] Sie über „{titel}“ abstimmen, und [was spricht aus Ihrer Sicht dafür oder dagegen|wie begründen Sie das]?', 'Was bedeutet „{titel}“ für Leute wie mich, und wie stimmen Sie ab?'],
    },
    beispiel: (i) => { const d = dice(i, 'bf'); return { thema: d.one(['haushalt', 'arbeit', 'energie', 'pflege', 'netz', 'sicherheit', 'preise', 'vorlage']), titel: d.one(TITEL) }; },
  },
  /** Daten: {name, thema: Label} – Antwort des Büros, beginnt mit „Das Büro von …“, ohne Ziffern */
  'polBuergerfrage.buero': {
    llm: 'polBuergerfrage', label: 'Bürgerfrage: Antwort des Büros', len: [60, 320],
    check: { noDigits: true },
    rules: {
      text: ['Das Büro von {name} <teilt> <ernst> <noch>'],
      teilt: ['teilt mit:', 'erklärt:', 'antwortet:', 'lässt wissen:'],
      ernst: ['Man nehme die Sorgen um {thema} ernst und arbeite an Lösungen im laufenden Verfahren.', 'Die Fragen zu {thema} [seien berechtigt|würden sorgfältig geprüft]; [man arbeite an Lösungen|das Thema stehe auf der Tagesordnung].', '{thema|cap} [beschäftige|stehe] [das Büro|die Arbeit im Parlament] [intensiv|ganz oben auf der Liste]; [man bitte um Geduld|Ergebnisse folgten im laufenden Verfahren].'],
      noch: ['Eine persönliche Antwort steht noch aus.', '[Eine ausführliche|Eine persönliche] Stellungnahme [folge|werde nachgereicht].', '[Weitere Informationen|Eine persönliche Antwort] [gebe es|komme] [in Kürze|zu einem späteren Zeitpunkt].'],
    },
    beispiel: (i) => { const d = dice(i, 'bb'); const p = person({ pick: (l) => d.one(l), chance: (x) => d.r() < x }, 'mp'); return { name: p.name, thema: d.one(['den Haushalt', 'Arbeitsplätze', 'die Energiepreise', 'Pflege und Gesundheit', 'schnelles Internet', 'Sicherheit', 'die Preise im Alltag']) }; },
  },

  // ==================================================================== Morgenbriefing: Woche im Parlament
  /** Daten: {items[{titel, stufe, abstimmung, branchen[]}]} */
  polBriefing: {
    label: 'Politisches Briefing', len: [60, 720],
    check: { facts: factsAll, forbid: [MARKET_RE] },
    vars(d, h) {
      const it = (d.items ?? []).map((x) => ({ ...x, bl: x.branchen?.length ? liste(x.branchen) : null }));
      return { i1: it[0] ?? null, i2: it[1] ?? null, i3: it[2] ?? null, i4: it[3] ?? null };
    },
    rules: {
      text: ['<auftakt> <item@i1>[?i2: <item@i2>][?i3: <item@i3>][?i4: <item@i4>] <offen>'],
      auftakt: ['Diese Woche im Parlament:', 'Was im Parlament ansteht:', 'Die politische Woche im Überblick:', 'Auf der Tagesordnung des Parlaments:'],
      item: [
        '[?x.abstimmung:Abstimmung über „{x.titel}“][?!x.abstimmung:{x.stufe}: „{x.titel}“][?x.bl: – betroffen sein könnten die Branchen {x.bl}].',
        '[?x.abstimmung:[Zur Abstimmung steht|Abgestimmt wird über|Entscheidung über] „{x.titel}“][?!x.abstimmung:[Stand|Verfahrensstand|Stufe] bei „{x.titel}“: {x.stufe}][?x.bl: – [im Blick|betroffen] [sind|wären] die Branchen {x.bl}].',
        '[?x.abstimmung:„{x.titel}“ kommt zur Abstimmung][?!x.abstimmung:„{x.titel}“ ist in der Stufe {x.stufe}][?x.bl:; im Blick sind die Branchen {x.bl}].',
      ],
      offen: ['[Ob die Vorlagen am Ende in Kraft treten|Was davon Gesetz wird|Wie die Abstimmungen ausgehen|Welche Vorlage durchkommt|Wie die Länderkammer entscheidet], [ist offen|entscheidet sich erst im Verfahren|bleibt abzuwarten|steht noch nicht fest] – [Mehrheiten können sich verschieben|die Fraktionen beraten noch|Änderungen sind noch möglich|in den Ausschüssen wird weiter verhandelt|auch Kompromissfassungen sind denkbar|die Lobbyverbände machen mobil].'],
    },
    beispiel: (i) => { const d = dice(i, 'br'); return { items: d.some(TITEL, d.int(1, 4)).map((t) => { const st = d.one(['Erste Lesung', 'Ausschuss', 'Abstimmung', 'Länderkammer', 'Verfassungsgericht']); return { titel: t, stufe: st, abstimmung: st === 'Abstimmung', branchen: d.some(SEK, d.int(0, 2)) }; }) }; },
  },

  // ==================================================================== Enthüllungen
  /** Daten: {firma, gruender?, branche?, vorlage} */
  'polEnthuellung.lobby': {
    llm: 'polEnthuellung', label: 'Enthüllung: Lobby-Skandal', len: [160, 720],
    check: { facts: factsAll, forbid: [MARKET_RE] },
    rules: {
      text: ['<auftakt> <vorwurf> [?gruender:<gruender>] <folgen>', '<auftakt> [?gruender:<gruender>] <vorwurf> <folgen>'],
      auftakt: [
        'Nach Recherchen der Börsenzeitung hat {firma}[?branche: (Branche {branche})] im Ringen um „{vorlage}“ mehr getan, als im Lobbyregister steht.',
        '[Die Börsenzeitung deckt auf|Recherchen der Börsenzeitung zeigen|Was die Börsenzeitung herausgefunden hat]: {firma}[?branche: aus der Branche {branche}] hat beim Gesetz „{vorlage}“ [kräftiger mitgemischt als bekannt|mehr Einfluss genommen als gemeldet].',
      ],
      vorwurf: ['Vertreter der Firma sollen Abgeordnete wiederholt und mit Nachdruck bedrängt haben.', '[Mehrere Abgeordnete berichten|Aus Fraktionskreisen heißt es], Vertreter der Firma hätten [immer wieder|mit großem Nachdruck] [Druck gemacht|Termine erzwungen|auf Änderungen gedrängt].'],
      gruender: ['[Gründer|Firmenchef] {gruender} äußerte sich bislang nicht.', '{gruender} [ließ eine Anfrage unbeantwortet|wollte sich zunächst nicht äußern].'],
      folgen: ['Die Folgen sind schon spürbar: Das Ansehen der Firma hat gelitten, und in der Bevölkerung wächst der Unmut.', '[Der Schaden ist da|Die Folgen zeigen sich bereits]: [Das Ansehen der Firma ist beschädigt|Die Glaubwürdigkeit hat gelitten], [und der Unmut in der Bevölkerung wächst|in der Öffentlichkeit rumort es].'],
    },
    beispiel: (i) => { const d = dice(i, 'lob'); const p = person({ pick: (l) => d.one(l), chance: (x) => d.r() < x }, 'gr'); return { firma: d.one(['Nordlicht Werke AG', 'Fjordtal Energie AG', 'Brückhagen Logistik GmbH', 'Seewind Pharma SE']), gruender: d.r() < 0.5 ? p.name : null, branche: d.r() < 0.7 ? d.one(SEK) : null, vorlage: d.one(TITEL) }; },
  },
  /** Daten: {name, partei, betrag (Text „… €“), branche, richtung, amt?} */
  'polEnthuellung.spende': {
    llm: 'polEnthuellung', label: 'Enthüllung: auffällige Spende', len: [120, 560],
    check: { facts: factsAll, forbid: [MARKET_RE] },
    rules: {
      text: ['<auftakt> <amt_oder_nicht> <schluss>'],
      auftakt: [
        'Die Börsenzeitung hat das Lobbyregister ausgewertet: {name} spendete {betrag} an die {partei} – mit erklärtem Interesse an der Branche {branche} ({richtung}).',
        '[Ein Blick ins Lobbyregister|Eine Auswertung des Lobbyregisters] [zeigt|bringt ans Licht]: {name} [hat|überwies] {betrag} an die {partei} [gespendet|]. Das erklärte Interesse gilt der Branche {branche} ({richtung}).',
      ],
      amt_oder_nicht: [{ if: 'amt', t: ['Pikant: {name} leitet selbst das {amt}, das für diese Branche zuständig ist.', '[Brisant|Heikel] ist das, weil {name} das {amt} führt – zuständig für genau diese Branche.'] },
        { if: '!amt', t: ['Spenden dieser Größe sind zulässig, aber selten.', '[Verboten|Unzulässig] ist das nicht – [aber ungewöhnlich hoch|doch selten in dieser Höhe].'] }],
      schluss: ['Weitere Folgen hat die Spende nicht.', '[Rechtliche Folgen|Konsequenzen] hat die Spende [nicht|keine]; [Fragen bleiben trotzdem|die Debatte dürfte trotzdem weitergehen].'],
    },
    beispiel: (i) => { const d = dice(i, 'sp'); const p = person({ pick: (l) => d.one(l), chance: (x) => d.r() < x }, 'sp'); return { name: p.name, partei: d.one(NPC_PARTIES).short, betrag: `${d.int(25, 90) * 10_000} €`.replace(/\B(?=(\d{3})+(?!\d))/g, '.'), branche: d.one(SEK), richtung: d.one(['Förderung', 'Entlastung']), amt: d.r() < 0.3 ? ministeriumBsp(d) : null }; },
  },
};

function wkBsp(i) {
  const d = dice(i, 'wk');
  const p = d.one(NPC_PARTIES);
  const sp = person({ pick: (l) => d.one(l), chance: (x) => d.r() < x }, 'wk');
  return { name: sp.name, rolle: `Spitzenkandidat/in der ${p.short}`, short: p.short, ort: d.one(STAEDTE), thema: d.one(['die Arbeitslosigkeit', 'die Energiepreise', 'den Haushalt', 'die Preise', 'das Wachstum']),
    haltung: d.one(['Bezahlbare Energie statt teurer Auflagen – das ist unser Versprechen.', 'Wer seine Arbeit verliert, braucht Halt.', 'Solide Finanzen zuerst.', 'Das Wachstum von morgen ist grün.']) };
}
export { parteiBsp };
