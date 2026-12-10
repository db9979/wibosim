// Gebiet B – Bühne Politik: Reden im Parlament, Regierungserklärung, Wahlaufrufe, Misstrauensvotum und Erwiderung.
// Daten kommen aus stagepolitics.js / stage.js / polai.js (Form siehe jeweils „Daten:“). Reden in Ich- bzw. Wir-Form.
import { liste, pct } from '../../de.js';
import { dice, TITEL } from './beispiele.js';
import { NPC_PARTIES, SECTORS } from '../../../world.js';

const SEK = Object.values(SECTORS).map((s) => s.name);
const factsAll = (d) => `${JSON.stringify(d)} 100 50`;
const quote = (xs) => liste((xs ?? []).map((x) => `„${x}“`));

const ACHSE_PRO = {
  achse_pro_markt: ['Wer Wachstum will, muss Unternehmen [Luft zum Atmen|Freiraum|Planungssicherheit] lassen.', 'Wiborien braucht [weniger Bremsen und mehr Tempo|weniger Formulare und mehr Mut|weniger Verbote und mehr Ideen].', '[Freie Märkte|Starke Betriebe|Mutige Unternehmen] schaffen Arbeitsplätze – [nicht Formulare|nicht Behörden|nicht Sonntagsreden].'],
  achse_pro_staat: ['Ein starker Staat [lässt niemanden zurück|hält das Land zusammen|ist für alle da].', 'Gute Politik investiert dort, wo der Markt [allein nicht hinkommt|versagt|nicht hinschaut].', 'Wir übernehmen Verantwortung für [das ganze Land|Stadt und Dorf|Jung und Alt].'],
  achse_pro_oeko: ['Klimaschutz ist [die Wirtschaftspolitik der Zukunft|Standortpolitik|Zukunftssicherung].', 'Wer heute in [saubere Technik|erneuerbare Energie|moderne Netze] investiert, gewinnt morgen.', '[Unsere Kinder|Die nächste Generation] sollen ein lebenswertes Wiborien erben.'],
};
const ACHSE_CON = {
  achse_con_markt: ['Diese Vorlage hilft wenigen und belastet viele.', 'Der Markt regelt nicht alles – [schon gar nicht gerecht|und erst recht nicht fair].', 'Deregulierung um jeden Preis ist [kein Konzept|keine Politik|ein Irrweg].'],
  achse_con_staat: ['Noch mehr Staat macht Wiborien nicht reicher, nur langsamer.', 'Wieder einmal soll der Staat es richten – [auf Kosten der Steuerzahler|mit dem Geld anderer Leute].', 'Gut gemeint ist noch lange nicht gut gemacht.'],
  achse_con_oeko: ['Klimaschutz ja – aber nicht mit dem Holzhammer.', 'Diese Vorlage gefährdet Arbeitsplätze in [der Industrie|Handwerk und Industrie|den Regionen].', 'Wer die Wirtschaft überfordert, hilft am Ende auch dem Klima nicht.'],
};

export const BUEHNE = {
  // ==================================================================== Rede und Gegenrede im Parlament
  /**
   * Daten: {seite: 'pro'|'contra', titel, aufhebung, achse: markt|staat|oeko, gewinner[], verlierer[], kosten (Anteil BIP),
   * rechtlich: bool, support?: 0…1 (nur weitere Fraktionen; bestimmt den Einstieg)}
   */
  'stagePolitics.rede': {
    llm: 'stagePolitics', label: 'Parlamentsrede zu einer Vorlage', len: [60, 700],
    check: { facts: (d, v) => `${factsAll(d)} ${v.kpct}` },
    vars(d) {
      const k = Number(d.kosten) || 0;
      return { pro: d.seite === 'pro', ach: ['markt', 'staat', 'oeko'].includes(d.achse) ? d.achse : 'staat', win: d.gewinner?.length ? liste(d.gewinner) : null, lose: d.verlierer?.length ? liste(d.verlierer) : null,
        kpct: pct(Math.abs(k), 2), kostet: k > 0, bringt: k < 0, weitere: Number.isFinite(d.support), stark: Number(d.support) >= 0.75, halb: Number(d.support) >= 0.25 };
    },
    rules: {
      text: [{ if: 'pro', t: ['<einstieg_pro> <achse_pro_{ach}> [?win:<gewinner>] [?kostet:<kosten_pro>][?bringt:<bringt_pro>] <ende_pro>', '<einstieg_pro> [?win:<gewinner>] <achse_pro_{ach}> [?kostet:<kosten_pro>][?bringt:<bringt_pro>] <ende_pro>'] },
        { if: '!pro', t: ['<einstieg_con> <achse_con_{ach}> [?lose:<verlierer>][?!lose:[?win:<nurwenige>]] [?kostet:<kosten_con>] [?rechtlich:<recht>] <ende_con>', '<einstieg_con> [?lose:<verlierer>][?!lose:[?win:<nurwenige>]] <achse_con_{ach}> [?kostet:<kosten_con>] [?rechtlich:<recht>] <ende_con>'] }],
      einstieg_pro: [
        { if: 'weitere & stark', t: ['Wir tragen diese Vorlage aus voller Überzeugung mit.', 'Meine Fraktion steht [geschlossen|ohne Wenn und Aber] hinter dieser Vorlage.'] },
        { if: 'weitere & !stark', t: ['Wir stimmen zu – auch wenn uns nicht jedes Detail gefällt.', '[Mit Bauchschmerzen|Nach langer Abwägung], aber aus Überzeugung: Wir stimmen zu.'] },
        { if: '!weitere & aufhebung', t: ['Dieses Gesetz hat seinen Zweck nicht erfüllt – die {titel} ist der ehrliche Schritt.', '[Manchmal|Gelegentlich] ist der mutigste Schritt der Rückzug: die {titel}.'] },
        { if: '!weitere & !aufhebung', t: ['„{titel}“ ist überfällig.', '[Lange genug|Viel zu lange] haben wir über „{titel}“ geredet – jetzt wird entschieden.', '„{titel}“ – [darauf haben viele Menschen im Land gewartet|das ist eine Vorlage, die wirkt|das ist gute Politik].'] },
      ],
      einstieg_con: [
        { if: 'weitere & halb', t: ['Im Grundsatz verstehen wir das Anliegen, aber so geht es nicht.', 'Das Ziel teilen wir – [den Weg nicht|die Umsetzung nicht|diese Vorlage nicht].'] },
        { if: 'weitere & !halb', t: ['Diese Vorlage lehnen wir entschieden ab.', 'Meine Fraktion [sagt klar Nein|lehnt das ab, ohne Wenn und Aber].'] },
        { if: '!weitere', t: ['[Meine Damen und Herren|Liebe Kolleginnen und Kollegen], „{titel}“ ist [der falsche Weg|nicht zu Ende gedacht|ein Fehler].', '„{titel}“ [klingt gut|verspricht viel] – [hält aber nicht, was es verspricht|und hilft doch kaum jemandem].'] },
      ],
      gewinner: ['Gewinnen werden vor allem {win}.', '[Profitieren|Den Nutzen haben] [werden|wird] vor allem {win}.', '[Für|Bei] {win} [wird das spürbar|bringt das neuen Schwung].'],
      kosten_pro: ['Die Kosten von {kpct} des BIP im Jahr sind gut angelegtes Geld.', '{kpct} des BIP im Jahr – [das ist eine Investition, keine Ausgabe|das ist es uns wert|jeder Cent davon lohnt sich].'],
      bringt_pro: ['Und ganz nebenbei entlastet die Vorlage den Haushalt.', '[Obendrein|Ganz nebenbei] [bringt das dem Staat Geld|hilft das der Staatskasse].'],
      verlierer: ['Die Rechnung zahlen {lose}.', '[Bezahlen|Ausbaden] [müssen|werden] das {lose}.', '[Verlierer|Die Leidtragenden] sind {lose}.'],
      nurwenige: ['Profitieren würden nur {win} – [wo bleibt der Rest des Landes|und alle anderen gehen leer aus].'],
      kosten_con: ['Und wer bezahlt {kpct} des BIP – Jahr für Jahr?', '{kpct} des BIP jedes Jahr – [das ist kein Pappenstiel|das zahlen am Ende die Steuerzahler|und niemand sagt, woher das Geld kommt].'],
      recht: ['Verfassungsrechtlich steht die Vorlage zudem auf wackligen Beinen.', '[Und|Zudem] [ist das rechtlich höchst umstritten|dürfte das Verfassungsgericht das genau prüfen].'],
      ende_pro: ['Ich bitte um Ihre Zustimmung.', 'Stimmen Sie mit Ja.', 'Lassen Sie uns das jetzt beschließen.', '[Geben Sie sich einen Ruck|Machen Sie mit] – stimmen Sie zu.'],
      ende_con: ['Wir stimmen dagegen.', 'Meine Fraktion lehnt das ab.', 'So nicht – wir sagen Nein.', '[Deshalb|Darum] [sagen wir Nein|stimmen wir dagegen].'],
      ...ACHSE_PRO, ...ACHSE_CON,
    },
    beispiel: (i) => {
      const d = dice(i, 'rede');
      const s = d.some(SEK, 4);
      return { seite: d.one(['pro', 'contra']), titel: d.one(TITEL), aufhebung: d.r() < 0.1, achse: d.one(['markt', 'staat', 'oeko']), gewinner: s.slice(0, d.int(0, 2)), verlierer: s.slice(2, 2 + d.int(0, 2)),
        kosten: d.one([0, 0.2, 0.45, -0.1]), rechtlich: d.r() < 0.2, support: d.r() < 0.4 ? d.int(0, 100) / 100 : undefined };
    },
  },

  // ==================================================================== Regierungserklärung
  /** Daten: {parteien[Kürzel], achse, vorhaben[Titel], schulden?: % des BIP, rating?} */
  'stagePolitics.erklaerung': {
    llm: 'stagePolitics', label: 'Regierungserklärung', len: [60, 700],
    check: { facts: (d, v) => `${factsAll(d)} ${v.spct}` },
    vars(d) { const n = d.parteien ?? []; return { koal: n.length > 1, pl: liste(n), p0: n[0], ach: ['markt', 'staat', 'oeko'].includes(d.achse) ? d.achse : 'staat', vl: d.vorhaben?.length ? quote(d.vorhaben) : null, spct: pct(d.schulden ?? 0, 0), hatSchulden: Number.isFinite(d.schulden) }; },
    rules: {
      text: ['<wer> <linie_{ach}> [?vl:<vorhaben>] [?hatSchulden:<haushalt>] <schluss>'],
      wer: [{ if: 'koal', t: ['Die Koalition aus {pl} übernimmt Verantwortung für Wiborien.', '{pl} [regieren ab heute gemeinsam|bilden gemeinsam die Regierung] – [wir wissen um die Verantwortung|wir nehmen den Auftrag an].'] },
        { if: '!koal', t: ['Die Regierung der {p0} übernimmt Verantwortung für Wiborien.', 'Die {p0} [regiert allein|trägt die Regierung allein] – [und nimmt den Auftrag an|und weiß um die Verantwortung].'] }],
      linie_markt: ['Wir entlasten Unternehmen und schaffen Raum für Investitionen.', 'Wir setzen auf [Wettbewerb und solide Finanzen|Leistung und Verlässlichkeit|Tempo und Freiraum].'],
      linie_staat: ['Wir stärken den sozialen Zusammenhalt und investieren in das ganze Land.', 'Niemand soll den Wandel allein schultern müssen.', 'Wir sorgen für [gute Schulen, sichere Renten und starke Kommunen|Sicherheit im Alltag].'],
      linie_oeko: ['Wir machen Wiborien zum Vorreiter beim Klimaschutz.', 'Saubere Energie wird zum Standortvorteil.', 'Wir [bauen die Netze aus|setzen auf saubere Energie] – [für Klima und Arbeitsplätze|für die nächste Generation].'],
      vorhaben: ['Unsere Vorhaben für diese Legislatur: {vl}.', '[Ganz oben auf unserer Liste stehen|Wir packen an] {vl}.'],
      haushalt: ['Dabei behalten wir den Haushalt im Blick: Die Schulden liegen bei {spct} des BIP[?rating:, die Bonität bei {rating}].', '[Solide Finanzen bleiben unser Maßstab|Wir wirtschaften mit Augenmaß] – die Schulden [liegen|stehen] bei {spct} des BIP[?rating:, die Bonität bei {rating}].'],
      schluss: ['An die Arbeit.', '[Packen wir es an|Gehen wir es an|Es gibt viel zu tun].', '[Wir bitten um Ihr Vertrauen|Messen Sie uns an unseren Taten].'],
    },
    beispiel: (i) => { const d = dice(i, 'erk'); return { parteien: d.some(NPC_PARTIES, d.int(1, 3)).map((p) => p.short), achse: d.one(['markt', 'staat', 'oeko']), vorhaben: d.some(TITEL, d.int(0, 3)), schulden: d.r() < 0.8 ? d.int(40, 95) : undefined, rating: d.r() < 0.5 ? d.one(['AA', 'A+', 'AAA']) : undefined }; },
  },

  // ==================================================================== Wahlaufruf (Spitzenkandidat)
  /** Daten: {short, achse, pos: bool, inflation?: Zahl, arbeitslosigkeit?: Zahl, flaute: bool} */
  'stagePolitics.wahlaufruf': {
    llm: 'stagePolitics', label: 'Wahlaufruf', len: [30, 400],
    check: { facts: (d, v) => `${factsAll(d)} ${v.ipct} ${v.apct}` },
    vars(d) { return { id: `${['markt', 'staat', 'oeko'].includes(d.achse) ? d.achse : 'staat'}_${d.pos === false ? 'neg' : 'pos'}`, ipct: pct(d.inflation ?? 0), apct: pct(d.arbeitslosigkeit ?? 0), hochI: Number(d.inflation) > 3, hochA: Number(d.arbeitslosigkeit) > 7 }; },
    rules: {
      text: ['<motto_{id}> [?hochI:<infl>][?!hochI:[?hochA:<arbl>][?!hochA:[?flaute:<flaute>]]] <wahltag>'],
      motto_markt_pos: ['Weniger Bürokratie, mehr Freiheit für alle, die etwas schaffen wollen.', 'Steuern runter, Tempo rauf – Wiborien kann mehr.', '[Leistung muss sich lohnen|Wer anpackt, verdient Rückenwind] – [dafür stehen wir|das ist unser Programm].'],
      motto_markt_neg: ['Schluss mit dem Ausverkauf: Die Wirtschaft muss den Menschen dienen.', 'Faire Löhne statt schneller Gewinne.', '[Arbeit verdient Respekt|Wer arbeitet, muss davon leben können] – [dafür kämpfen wir|das ist unser Versprechen].'],
      motto_staat_pos: ['Ein Staat, der hilft, wenn es darauf ankommt.', 'Gute Schulen, sichere Renten, starke Kommunen.', '[Zusammenhalt|Sicherheit im Alltag] ist [kein Luxus|unser Auftrag].'],
      motto_staat_neg: ['Weniger Staat, mehr Eigenverantwortung.', 'Jeder Euro Steuergeld gehört zuerst den Bürgern.', '[Schluss mit der Bevormundung|Mehr Freiheit, weniger Vorschriften] – [das ist unser Versprechen|dafür stehen wir].'],
      motto_oeko_pos: ['Klimaschutz mit Verstand – und mit Mut.', 'Saubere Energie aus Wiborien.', '[Jedes Windrad zählt|Die Zukunft ist sauber] – [und sie beginnt jetzt|wir bauen sie].'],
      motto_oeko_neg: ['Bezahlbare Energie statt teurer Verbote.', 'Arbeitsplätze zuerst – Klimaschutz mit Augenmaß.', '[Heizen muss bezahlbar bleiben|Pendler sind keine Klimasünder] – [darauf geben wir unser Wort|dafür stehen wir].'],
      infl: ['Bei {ipct} Inflation brauchen die Menschen jetzt Entlastung.', '{ipct} Inflation – [das spürt jede Familie an der Kasse|das muss runter, und zwar bald].'],
      arbl: ['{apct} Arbeitslosigkeit sind {apct} zu viel.', '[Bei|Mit] {apct} Arbeitslosigkeit [darf niemand die Hände in den Schoß legen|braucht das Land einen Neustart].'],
      flaute: ['Die Wirtschaft stottert – wir bringen sie wieder in Schwung.', '[Die Konjunktur lahmt|Das Wachstum fehlt] – [wir drehen das|wir machen Tempo].'],
      wahltag: ['Am Wahltag: {short}.', '[Darum|Deshalb] am Wahltag: {short}.', 'Ihre Stimme für die {short}.'],
    },
    beispiel: (i) => { const d = dice(i, 'wa'); return { short: d.one(NPC_PARTIES).short, achse: d.one(['markt', 'staat', 'oeko']), pos: d.r() < 0.5, inflation: d.int(10, 50) / 10, arbeitslosigkeit: d.int(40, 90) / 10, flaute: d.r() < 0.3 }; },
  },

  // ==================================================================== Misstrauensvotum und Erwiderung
  /** Daten: {zustimmung: % (ganze Zahl), gruppe?: Name, stimmung?: 0…100, arbeitslosigkeit?: Text „… %“, inflation?: Text, krise: bool, alternative[Kürzel]} */
  'stagePolitics.misstrauen': {
    llm: 'stagePolitics', label: 'Begründung eines Misstrauensvotums', len: [60, 560],
    check: { facts: factsAll },
    vars(d) { return { al: liste(d.alternative ?? []) }; },
    rules: {
      text: ['<vertrauen> [?gruppe:<gruppe>] [?arbeitslosigkeit:<arbl>][?!arbeitslosigkeit:[?inflation:<infl>]] [?krise:<krise>] <vorschlag>'],
      vertrauen: ['Diese Regierung hat das Vertrauen des Landes verloren: Nur noch {zustimmung} % würden die Koalition wählen.', '[Nur noch|Gerade einmal] {zustimmung} % [stehen hinter dieser Regierung|würden die Koalition wählen] – [das ist ein Misstrauensvotum des Landes|das sagt alles].'],
      gruppe: ['{gruppe} sind so unzufrieden wie lange nicht – die Stimmung liegt bei {stimmung} von 100.', '[Fragen Sie|Schauen Sie auf] {gruppe}: [Stimmung {stimmung} von 100|{stimmung} von 100 Punkten bei der Stimmung].'],
      arbl: ['Die Arbeitslosigkeit steht bei {arbeitslosigkeit}.', '{arbeitslosigkeit} Arbeitslosigkeit – [und die Regierung schaut zu|und nichts passiert].'],
      infl: ['Die Inflation liegt bei {inflation}.', '{inflation} Inflation – [das zahlen die Menschen jeden Tag|und die Regierung hat keine Antwort].'],
      krise: ['Und der Staat steckt in der Haushaltskrise.', '[Obendrein|Dazu] steckt der Staat in der Haushaltskrise.'],
      vorschlag: ['Wir schlagen eine neue Regierung aus {al} vor.', '[Es ist Zeit für einen Neuanfang|Das Land braucht einen Neustart]: eine Regierung aus {al}.'],
    },
    beispiel: (i) => { const d = dice(i, 'mv'); return { zustimmung: d.int(18, 39), gruppe: d.r() < 0.6 ? d.one(['Die Beschäftigten', 'Die Rentnerinnen und Rentner', 'Die jungen Leute']) : null, stimmung: d.int(20, 44), arbeitslosigkeit: d.r() < 0.4 ? `${d.int(66, 95) / 10} %`.replace('.', ',') : null, inflation: d.r() < 0.5 ? `${d.int(31, 60) / 10} %`.replace('.', ',') : null, krise: d.r() < 0.3, alternative: d.some(NPC_PARTIES, 2).map((p) => p.short) }; },
  },
  /** Daten: {umgesetzt, gesamt, wachstum?: Text „… %“ (nur wenn über Trend)} */
  'stagePolitics.erwiderung': {
    llm: 'stagePolitics', label: 'Erwiderung der Regierung', len: [60, 560],
    check: { facts: factsAll },
    rules: {
      text: ['<bilanz> [?wachstum:<wachstum>] <laehmt> <bitte>'],
      bilanz: ['Wir haben {umgesetzt} von {gesamt} Vorhaben des Koalitionsvertrags umgesetzt, und wir sind noch nicht fertig.', 'Von {gesamt} Vorhaben [haben wir {umgesetzt} umgesetzt|sind {umgesetzt} erledigt] – [und die Arbeit geht weiter|und wir haben noch viel vor].'],
      wachstum: ['Die Wirtschaft wächst um {wachstum}.', '[Und|Zudem] wächst die Wirtschaft um {wachstum} – [das ist kein Zufall|das ist auch unser Verdienst].'],
      laehmt: ['Ein Misstrauensvotum löst kein einziges Problem – es lähmt das Land.', '[Dieses Manöver|Ein Regierungswechsel mitten in der Legislatur] [lähmt das Land|bringt nur Stillstand] – [gelöst wird damit nichts|und hilft niemandem].'],
      bitte: ['Ich bitte das Parlament, diese Regierung weiterarbeiten zu lassen.', '[Lassen Sie uns weiterarbeiten|Geben Sie uns die Zeit, die Arbeit zu Ende zu bringen].'],
    },
    beispiel: (i) => { const d = dice(i, 'erw'); const g = d.int(3, 6); return { umgesetzt: d.int(0, g), gesamt: g, wachstum: d.r() < 0.5 ? `${d.int(16, 30) / 10} %`.replace('.', ',') : null }; },
  },
};
