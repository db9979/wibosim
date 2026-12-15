// Gebiet B – Bühne Politik: Reden im Parlament, Regierungserklärung, Wahlaufrufe, Misstrauensvotum und Erwiderung.
// Daten kommen aus stagepolitics.js / stage.js / polai.js (Form siehe jeweils „Daten:“). Reden in Ich- bzw. Wir-Form.
//
// Aufbau einer Rede: Anrede (im ersten Satz, damit sie kein eigener, sich wiederholender Satz wird) → These →
// Belege (Gewinner, Verlierer, Kosten, Recht) → Angriff bzw. Angebot → Schluss. Die Partei der Rednerin bzw. des
// Redners bestimmt die Rhetorik (parteien.js: wert_/wir_/hieb_/schlusswort_<stil>).
import { liste, pct } from '../../de.js';
import { dice } from './beispiele.js';
import { NPC_PARTIES, SECTORS, BILLS } from '../../../world.js';
import { GRUPPE_KURZ } from './figuren.js';
import { parteiNomen, stilVon } from './parteien.js';
import { nListe, gruppeNomen, SPIELER_PARTEIEN } from './politik.js';

const SEK = Object.values(SECTORS).map((s) => s.name);
const VORLAGEN = BILLS.map((b) => b.title);
const factsAll = (d) => `${JSON.stringify(d)} 100 50`;
const quote = (xs) => liste((xs ?? []).map((x) => `„${x}“`));
const pListe = (xs) => nListe((xs ?? []).map((s) => parteiNomen(s)));
const ACHSEN = ['markt', 'staat', 'oeko'];
/** stärkste Achse einer Partei des Spiels: {k, pos} */
const achseVon = (p) => { const [k, v] = Object.entries(p.pos).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0]; return { k, pos: v >= 0 }; };

const ANREDE = {
  anrede: ['Frau Präsidentin, meine Damen und Herren', 'Herr Präsident, liebe Kolleginnen und Kollegen', 'Meine Damen und Herren', 'Liebe Kolleginnen und Kollegen', 'Frau Präsidentin, verehrte Abgeordnete', 'Herr Präsident, meine Damen und Herren', 'Verehrte Kolleginnen und Kollegen'],
};

const ACHSE_PRO = {
  achse_pro_markt: [
    'Wer Wachstum will, muss Unternehmen [Luft zum Atmen|Freiraum|Planungssicherheit|Vertrauen] [lassen|geben|schenken][ – <wir_{stil}>|, <rede_zus>| – <achs_zus>|].',
    'Wiborien braucht [weniger Bremsen und mehr Tempo|weniger Formulare und mehr Mut|weniger Verbote und mehr Ideen|weniger Bedenken und mehr Aufbruch] – [genau dafür steht diese Vorlage|das ist der Kern dieser Vorlage|und diese Vorlage liefert das|und hier fangen wir damit an][, <rede_zus>| – <wir_{stil}>| – <achs_zus>|].',
    '[Freie Märkte|Starke Betriebe|Mutige Unternehmen|Gründerinnen und Gründer] schaffen Arbeitsplätze – [nicht Formulare|nicht Behörden|nicht Sonntagsreden|nicht Kommissionen], [und genau das unterstützen wir hier|und deshalb ist diese Vorlage richtig|das wissen alle in diesem Haus|daran sollten wir uns erinnern].',
    '[Jeder Betrieb, der investiert|Jede Firma, die einstellt|Jeder Handwerksmeister, der ausbildet|Jede Gründerin, die etwas wagt], [braucht verlässliche Regeln|verdient unsere Unterstützung|stärkt das ganze Land] – [diese Vorlage hilft dabei|das setzen wir heute um|darum geht es heute][, <rede_zus>| – <wir_{stil}>| – <achs_zus>|].',
  ],
  achse_pro_staat: [
    'Ein starker Staat [lässt niemanden zurück|hält das Land zusammen|ist für alle da|schützt die Schwächeren] – [und genau das leistet diese Vorlage|das ist der Gedanke hinter dieser Vorlage|daran messen wir dieses Gesetz|das ist unser Anspruch][, <rede_zus>| – <wir_{stil}>| – <achs_zus>|].',
    'Gute Politik investiert dort, wo der Markt [allein nicht hinkommt|versagt|nicht hinschaut|keine Rendite sieht][ – <wir_{stil}>|, <rede_zus>| – <achs_zus>|].',
    'Wir übernehmen Verantwortung für [das ganze Land|Stadt und Dorf|Jung und Alt|die, die sich nicht selbst helfen können] – [das ist kein Luxus, das ist unsere Pflicht|nicht irgendwann, sondern jetzt|und diese Vorlage ist ein Teil davon|und das hat seinen Preis][, <rede_zus>| – <wir_{stil}>| – <achs_zus>|].',
    '[Schulen, Kliniken und Busse|Pflege, Bildung und Wohnen|Renten, Kitas und Kommunen|Sicherheit im Alltag] [gibt es nicht zum Nulltarif|sind keine Nebensache|entscheiden über das Vertrauen in diesen Staat] – [darum geht es hier|deshalb handeln wir|und deshalb ist diese Vorlage richtig].',
  ],
  achse_pro_oeko: [
    'Klimaschutz ist [die Wirtschaftspolitik der Zukunft|Standortpolitik|Zukunftssicherung|Heimatschutz im besten Sinn][ – <wir_{stil}>|, <rede_zus>| – <achs_zus>|].',
    'Wer heute in [saubere Technik|erneuerbare Energie|moderne Netze|Wärme ohne Öl und Gas] investiert, [gewinnt morgen|spart übermorgen|sichert die Arbeit von morgen|macht das Land unabhängig] – [genau das tun wir hier|diese Vorlage ist ein Schritt dahin|darauf setzt diese Vorlage][, <rede_zus>| – <wir_{stil}>| – <achs_zus>|].',
    '[Unsere Kinder|Die nächste Generation|Alle, die nach uns kommen|Die Jüngeren auf der Tribüne] sollen ein [lebenswertes|sauberes|starkes|sicheres] Wiborien erben – [das ist der Maßstab|dafür stimmen wir|daran messen wir uns|darum geht es][, <rede_zus>| – <wir_{stil}>| – <achs_zus>|].',
    '[Jedes Jahr Abwarten|Jeder verschobene Beschluss|Jede vertane Chance] [kostet uns später doppelt|macht den Umbau teurer|schadet Klima und Wirtschaft zugleich] – [deshalb handeln wir jetzt|deshalb diese Vorlage|darum heute dieser Schritt].',
  ],
};
const ACHSE_CON = {
  achse_con_markt: [
    'Diese Vorlage [hilft wenigen und belastet viele|nützt den Starken und vergisst die Schwachen|ist ein Geschenk an die Falschen|schreibt Gewinne über Menschen][ – <wir_{stil}>|, <rede_zus>| – <achs_zus>|].',
    'Der Markt regelt nicht alles – [schon gar nicht gerecht|und erst recht nicht fair|und nie von allein zum Wohl aller|das sollten wir hier wissen][, <rede_zus>| – <wir_{stil}>| – <achs_zus>|].',
    'Deregulierung um jeden Preis ist [kein Konzept|keine Politik|ein Irrweg|ein teures Experiment] – [das haben wir oft genug gesehen|die Rechnung kommt später|und diese Vorlage ist genau das|das sagen wir klar][, <rede_zus>| – <wir_{stil}>| – <achs_zus>|].',
    '[Wer Schutzregeln abbaut|Wer Löhne unter Druck setzt|Wer nur auf Gewinne schaut], [spart an der falschen Stelle|verliert die Menschen|riskiert den sozialen Frieden] – [und genau das droht hier|das machen wir nicht mit|darauf läuft diese Vorlage hinaus].',
  ],
  achse_con_staat: [
    'Noch mehr Staat macht Wiborien [nicht reicher, nur langsamer|nicht gerechter, nur teurer|nicht besser, nur bürokratischer][ – <wir_{stil}>|, <rede_zus>| – <achs_zus>|].',
    'Wieder einmal soll der Staat es richten – [auf Kosten der Steuerzahler|mit dem Geld anderer Leute|mit neuen Ämtern und Formularen|ohne zu sagen, wer bezahlt][, <rede_zus>| – <wir_{stil}>| – <achs_zus>|].',
    'Gut gemeint ist [noch lange nicht gut gemacht|nicht dasselbe wie gut gemacht|kein Ersatz für eine solide Rechnung] – [das zeigt diese Vorlage|das gilt hier ganz besonders|und das ist hier das Problem][, <rede_zus>| – <wir_{stil}>| – <achs_zus>|].',
    '[Jede neue Behörde|Jedes neue Förderprogramm|Jede neue Zuständigkeit] [kostet Geld und Zeit|bindet Personal|verlangsamt das Land] – [und diese Vorlage schafft gleich mehrere davon|das blendet die Vorlage aus|davon steht in der Begründung nichts].',
  ],
  achse_con_oeko: [
    'Klimaschutz ja – aber [nicht mit dem Holzhammer|nicht gegen die Menschen|nicht auf Kosten der Arbeitsplätze|nicht mit Verboten ohne Alternativen][ – <wir_{stil}>|, <rede_zus>| – <achs_zus>|].',
    'Diese Vorlage gefährdet Arbeitsplätze in [der Industrie|Handwerk und Industrie|den Regionen|den Pendlerregionen] – [das sagen uns die Betriebe|das bestreitet nicht einmal die Regierung|das nehmen wir nicht hin|und das ist kein Detail][, <rede_zus>| – <wir_{stil}>| – <achs_zus>|].',
    'Wer die Wirtschaft überfordert, [hilft am Ende auch dem Klima nicht|verlagert Emissionen ins Ausland|verliert die Menschen für den Klimaschutz|riskiert Wohlstand und Akzeptanz] – [genau das passiert hier|das ist die Schwäche dieser Vorlage|daran scheitert diese Vorlage][, <rede_zus>| – <wir_{stil}>| – <achs_zus>|].',
    '[Heizen|Tanken|Strom] darf [kein Luxus werden|nicht zur Existenzfrage werden|nicht nur etwas für Gutverdiener sein] – [diese Vorlage verliert das aus dem Blick|daran denkt diese Vorlage zu wenig|und genau das droht mit diesem Gesetz].',
  ],
};

export const BUEHNE = {
  // ==================================================================== Rede und Gegenrede im Parlament
  /**
   * Daten: {seite: 'pro'|'contra', titel, aufhebung, achse: markt|staat|oeko, gewinner[], verlierer[], kosten (Anteil BIP),
   * rechtlich: bool, support?: 0…1 (nur weitere Fraktionen; bestimmt den Einstieg), partei?: Kürzel der Rednerin bzw. des Redners}
   */
  'stagePolitics.rede': {
    llm: 'stagePolitics', label: 'Parlamentsrede zu einer Vorlage', len: [60, 700],
    check: { facts: (d, v) => `${factsAll(d)} ${v.kpct}` },
    vars(d, h) {
      const k = Number(d.kosten) || 0;
      // Branchen immer als Mehrzahl („die Betriebe aus …“), damit Verb und Subjekt stimmen
      const br = (xs) => (xs?.length ? `${h.pick(['die Betriebe', 'die Unternehmen', 'die Firmen'])} der ${xs.length > 1 ? 'Branchen' : 'Branche'} ${liste(xs)}` : null);
      return { pro: d.seite === 'pro', ach: ACHSEN.includes(d.achse) ? d.achse : 'staat', win: br(d.gewinner), lose: br(d.verlierer),
        kpct: pct(Math.abs(k), 2), kostet: k > 0, bringt: k < 0, weitere: Number.isFinite(d.support), stark: Number(d.support) >= 0.75, halb: Number(d.support) >= 0.25,
        stil: stilVon(d.partei), pn: d.partei ? parteiNomen(d.partei) : null };
    },
    rules: {
      text: [
        { if: 'pro', t: [
          '<einstieg_pro> <achse_pro_{ach}> [?win:<gewinner>] [?kostet:<kosten_pro>][?bringt:<bringt_pro>] <ende_pro>',
          '<einstieg_pro> [?win:<gewinner>] <achse_pro_{ach}> [?kostet:<kosten_pro>][?bringt:<bringt_pro>] <ende_pro>',
          '<einstieg_pro> <achse_pro_{ach}> [?win:<gewinner>] <angebot> <ende_pro>',
        ] },
        { if: '!pro', t: [
          '<einstieg_con> <achse_con_{ach}> [?lose:<verlierer>][?!lose:[?win:<nurwenige>]] [?kostet:<kosten_con>] [?rechtlich:<recht>] <ende_con>',
          '<einstieg_con> [?lose:<verlierer>][?!lose:[?win:<nurwenige>]] <achse_con_{ach}> [?kostet:<kosten_con>] [?rechtlich:<recht>] <ende_con>',
          '<einstieg_con> <achse_con_{ach}> [?lose:<verlierer>][?!lose:[?win:<nurwenige>]] <angriff> <ende_con>',
        ] },
      ],
      ...ANREDE,
      achs_zus: ['„{titel}“ zeigt das', 'das gilt für „{titel}“ ganz besonders', 'und darum geht es bei „{titel}“', 'das ist der Kern von „{titel}“', 'auch bei „{titel}“'],
      rede_zus: ['das sage ich in aller Klarheit', 'und das wissen Sie auch', 'das gehört zur Wahrheit dazu', 'da sollten wir ehrlich sein', 'das sage ich ganz offen'],
      // These: Anrede im selben Satz, Kleinbuchstabe am Anfang (der Feinschliff setzt den Satzanfang groß)
      einstieg_pro: [
        { if: 'weitere & stark', t: [
          '[<anrede>, |]wir tragen „{titel}“ [aus voller Überzeugung|ohne Wenn und Aber|mit großer Mehrheit in der Fraktion|gern und aus guten Gründen] mit[ – <wir_{stil}>|].',
          '[<anrede>, |]meine Fraktion steht [geschlossen|ohne Wenn und Aber|aus Überzeugung|mit ganzer Kraft] hinter „{titel}“ – [das sage ich gleich zu Beginn|und ich will begründen, warum|aus gutem Grund|und das hat Gründe].',
        ] },
        { if: 'weitere & !stark', t: [
          '[<anrede>, |]wir stimmen „{titel}“ zu – [auch wenn uns nicht jedes Detail gefällt|mit einigen Bauchschmerzen|nach langer Abwägung|weil das Ziel stimmt][, <rede_zus>|].',
          '[<anrede>, |][mit Bauchschmerzen|nach langer Abwägung|nicht euphorisch|nüchtern betrachtet], aber [aus Überzeugung|mit gutem Grund|im Interesse des Landes]: Wir stimmen „{titel}“ zu.',
        ] },
        { if: '!weitere & aufhebung', t: [
          '[<anrede>, |]dieses Gesetz hat seinen Zweck nicht erfüllt – [die „{titel}“ ist der ehrliche Schritt|„{titel}“ ist deshalb richtig|wer das ausspricht, handelt verantwortlich][, <rede_zus>|].',
          '[<anrede>, |][manchmal|gelegentlich|in der Politik] ist der mutigste Schritt der Rückzug: „{titel}“ [räumt einen Fehler ab|korrigiert, was nicht funktioniert hat|ist dieser Schritt].',
        ] },
        { if: '!weitere & !aufhebung', t: [
          '[<anrede>, |]„{titel}“ ist [überfällig|richtig|eine gute Nachricht für dieses Land|lange erwartet worden][ – <wir_{stil}>|, <rede_zus>|].',
          '[<anrede>, |][lange genug|viel zu lange|seit Monaten|schon zu oft] haben wir über „{titel}“ [geredet|gestritten|beraten] – [jetzt wird entschieden|heute ist der Tag der Entscheidung|jetzt ist Zeit zu handeln|jetzt muss etwas geschehen].',
          '[<anrede>, |]„{titel}“ – [darauf haben viele Menschen im Land gewartet|das ist eine Vorlage, die wirkt|das ist gute Politik|das ist ein Versprechen, das wir einlösen][, <rede_zus>|].',
        ] },
      ],
      einstieg_con: [
        { if: 'weitere & halb', t: [
          '[<anrede>, |]im Grundsatz verstehen wir das Anliegen von „{titel}“, [aber so geht es nicht|doch der Weg ist falsch|aber diese Fassung überzeugt nicht|aber die Umsetzung stimmt nicht][, <rede_zus>|].',
          '[<anrede>, |]das Ziel von „{titel}“ teilen wir – [den Weg nicht|die Umsetzung nicht|diese Fassung nicht|die Rechnung dahinter nicht][ – <wir_{stil}>|].',
        ] },
        { if: 'weitere & !halb', t: [
          '[<anrede>, |]„{titel}“ lehnen wir [entschieden|klar|aus guten Gründen|ohne Zögern] ab[ – <wir_{stil}>|, <rede_zus>|].',
          '[<anrede>, |]meine Fraktion [sagt klar Nein|lehnt das ab, ohne Wenn und Aber|wird nicht zustimmen|hält diese Vorlage für falsch]: „{titel}“ [ist der falsche Weg|führt in die Irre|löst kein einziges Problem|schafft mehr Probleme, als es löst].',
        ] },
        { if: '!weitere', t: [
          '[<anrede>, |]„{titel}“ ist [der falsche Weg|nicht zu Ende gedacht|ein Fehler|ein teurer Irrtum][ – <wir_{stil}>|, <rede_zus>|].',
          '[<anrede>, |]„{titel}“ [klingt gut|verspricht viel|wird schön verpackt|hat einen freundlichen Namen] – [hält aber nicht, was es verspricht|und hilft doch kaum jemandem|doch die Wirklichkeit sieht anders aus|aber der Teufel steckt im Detail].',
          '[<anrede>, |]was uns die Mehrheit mit „{titel}“ [vorlegt|zumutet|verkaufen will], [ist nicht durchdacht|geht an der Wirklichkeit vorbei|wird dem Land schaden|hält keiner Prüfung stand][, <rede_zus>|].',
        ] },
      ],
      gewinner: [
        '[Gewinnen werden|Profitieren werden|Den Nutzen haben|Rückenwind bekommen] [vor allem|zuerst|ganz konkret|ganz direkt] {win}[ – <gw_zus>|].',
        'Für {win} [wird das spürbar|bringt das neuen Schwung|öffnet das neue Chancen|entstehen neue Aufträge][ – <gw_zus>|].',
        '[Fragen Sie|Besuchen Sie] {win}: [Dort|Da] [wird diese Vorlage sofort wirken|wartet man genau darauf|entstehen neue Arbeitsplätze|wird man aufatmen].',
      ],
      gw_zus: ['und mit ihnen viele Beschäftigte', 'und das ist gut für das ganze Land', 'das bestätigt auch der Ausschuss', 'und zwar schon im ersten Jahr', 'das ist keine Theorie'],
      kosten_pro: [
        '[Die Kosten von|Die Ausgaben von|Die Mittel von] {kpct} des BIP im Jahr[ für „{titel}“|] [sind gut angelegtes Geld|sind eine Investition, keine Ausgabe|zahlen sich aus|sind vertretbar][ – <kp_zus>|].',
        '{kpct} des BIP im Jahr – [das ist eine Investition, keine Ausgabe|das ist es uns wert|jeder Cent davon lohnt sich|das ist gut angelegt], [denn <kp_grund>|weil <kp_grund2>|<kp_zus>].',
      ],
      kp_grund: ['Nichtstun wäre teurer', 'das Geld kommt mehrfach zurück', 'die Alternative ist Stillstand', 'wir sparen später an anderer Stelle', 'das stärkt die Einnahmen von morgen'],
      kp_grund2: ['Nichtstun teurer wäre', 'das Geld mehrfach zurückkommt', 'die Alternative Stillstand ist', 'wir später an anderer Stelle sparen'],
      kp_zus: ['das sagen auch die Fachleute', 'und es ist solide gegenfinanziert', 'das halten wir aus', 'und es kommt den Richtigen zugute', 'davon bin ich überzeugt'],
      bringt_pro: [
        '[Und ganz nebenbei|Obendrein|Zudem|Außerdem] [entlastet die Vorlage den Haushalt|bringt das dem Staat Geld|hilft das der Staatskasse|bessert das den Etat auf] – [{kpct} des BIP im Jahr|jährlich {kpct} des BIP|um {kpct} des BIP jedes Jahr][, <kp_zus>|].',
      ],
      angebot: [
        '[An die Opposition gerichtet|An die Kritiker gewandt|Allen Zweiflern sage ich|An die Zögernden im Haus]: [Arbeiten Sie mit|Reden Sie mit uns|Prüfen Sie die Vorlage noch einmal|Lassen Sie uns das gemeinsam machen] – [unsere Tür ist offen|Verbesserungen nehmen wir gern auf|es geht um das Land, nicht um Parteien|<wir_{stil}>].',
      ],
      verlierer: [
        '[Die Rechnung zahlen|Bezahlen müssen das|Ausbaden müssen das|Die Leidtragenden sind] [am Ende|wieder einmal|ganz konkret|vor allem] {lose}[ – <vl_zus>|].',
        '[Fragen Sie|Besuchen Sie] {lose}: [Dort|Da] [wird diese Vorlage teuer|zahlt man die Zeche|gehen schon jetzt die Alarmglocken an|versteht man die Welt nicht mehr].',
      ],
      vl_zus: ['und mit ihnen ihre Beschäftigten', 'das steht sogar im Ausschussbericht', 'und niemand sagt es laut', 'und am Ende die Kundinnen und Kunden', 'das ist die Wahrheit'],
      nurwenige: ['Profitieren würden nur {win} – [wo bleibt der Rest des Landes|und alle anderen gehen leer aus|das ist zu wenig für so viel Aufwand|der Rest schaut zu].', '[Am Ende|Unterm Strich|Wenn man ehrlich ist] [freuen sich nur|profitieren allein|gewinnen nur] {win} – [das ist keine Politik für alle|wo bleiben die anderen|und das soll die Mehrheit überzeugen].'],
      kosten_con: [
        'Wer die {kpct} des BIP für „{titel}“ [Jahr für Jahr|jedes Jahr aufs Neue|auf Dauer|dauerhaft] bezahlen soll, [darauf hat die Mehrheit keine Antwort|bleibt die Regierung schuldig|steht in keiner Begründung|verschweigt die Vorlage|weiß in diesem Haus niemand][, <rede_zus>|].',
        '{kpct} des BIP jedes Jahr für „{titel}“ – [das ist kein Pappenstiel|das zahlen am Ende die Steuerzahler|und niemand sagt, woher das Geld kommt|das ist Geld, das an anderer Stelle fehlt|das muss erst einmal erwirtschaftet werden][, <rede_zus>| – <wir_{stil}>|].',
        '[Die Rechnung|Das Preisschild|Die Kostenseite] von „{titel}“ [ist gewaltig|wird kleingeredet|fehlt in jeder Rede der Mehrheit]: {kpct} des BIP im Jahr[ – <rede_zus>|, <vl_zus>|].',
      ],
      recht: [
        '[Verfassungsrechtlich|Rechtlich|Juristisch] [steht die Vorlage zudem auf wackligen Beinen|ist das höchst umstritten|ist das mindestens fragwürdig] – [das Verfassungsgericht dürfte das genau prüfen|eine Klage ist absehbar|darauf haben Fachleute im Ausschuss hingewiesen|das wissen Sie selbst].',
        '[Und|Zudem|Hinzu kommt:] [das Verfassungsgericht dürfte das genau prüfen|eine Klage ist so gut wie sicher|die Fachleute im Ausschuss haben gewarnt] – [wer so Gesetze macht, riskiert eine Niederlage vor Gericht|sauber gearbeitet ist das nicht|das ist handwerklich schwach].',
      ],
      angriff: ['[Ich sage es ganz offen|Seien wir ehrlich|Machen wir uns nichts vor|Die Wahrheit ist]: <hieb_{stil}> – [und diese Vorlage ist der Beweis|und genau das sehen wir hier|so auch hier|das zeigt sich heute wieder].'],
      ende_pro: [
        '[Darum|Deshalb|Also] [bitte ich Sie|bitten wir Sie|werbe ich] [um Ihre Zustimmung|um ein klares Ja|um breite Zustimmung|um Ihre Stimme] – [für <wert_{stil}>|für „{titel}“|im Interesse des ganzen Landes|<sw_zus>].',
        '[Stimmen Sie|Votieren Sie|Entscheiden Sie sich] [heute|mit uns|mit Ja|aus Überzeugung] für „{titel}“[ – <ende_zus>|].',
        '<schlusswort_{stil}>',
      ],
      ende_zus: ['das Land wartet darauf', 'es lohnt sich', 'Sie werden es nicht bereuen', 'die Menschen draußen schauen zu', 'machen wir es jetzt'],
      ende_con: [
        '[Deshalb|Darum|Aus all diesen Gründen|Aus diesen Gründen] [sagen wir Nein zu „{titel}“|stimmen wir gegen „{titel}“|lehnt meine Fraktion „{titel}“ ab|wird es von uns zu „{titel}“ kein Ja geben] – [<wert_{stil}> sieht anders aus|so nicht|nicht mit uns|<rede_zus>].',
        '[So nicht|Nicht mit uns|Nein|Mit uns nicht]: [Wir stimmen gegen|Meine Fraktion stimmt gegen|Wir verweigern unsere Zustimmung zu] „{titel}“[ – <ende_zus2>|].',
        '[Ziehen Sie „{titel}“ zurück|Schicken Sie „{titel}“ zurück in den Ausschuss|Überarbeiten Sie „{titel}“ gründlich|Legen Sie „{titel}“ neu vor] – [in dieser Form stimmen wir nicht zu|bis dahin sagen wir Nein|so bekommt die Vorlage unsere Stimme nicht|<wert_{stil}> sieht anders aus|<rede_zus>].',
      ],
      ende_zus2: ['und wir werden das draußen erklären', 'aus Verantwortung für das Land', 'das sind wir den Menschen schuldig', 'mit gutem Gewissen', 'und zwar geschlossen'],
      ...ACHSE_PRO, ...ACHSE_CON,
    },
    beispiel: (i) => {
      const d = dice(i, 'rede');
      const s = d.some(SEK, 4);
      const b = d.one(BILLS);
      return { seite: d.one(['pro', 'contra']), titel: b.title, aufhebung: d.r() < 0.1, achse: b.axis, gewinner: s.slice(0, d.int(0, 2)), verlierer: s.slice(2, 2 + d.int(0, 2)),
        kosten: Number(b.cost) || 0, rechtlich: (b.legal ?? 0) >= 0.3, support: d.r() < 0.4 ? d.int(0, 100) / 100 : undefined, partei: d.one(NPC_PARTIES).short };
    },
  },

  // ==================================================================== Regierungserklärung
  /** Daten: {parteien[Kürzel] (führende Partei zuerst), achse, vorhaben[Titel], schulden?: % des BIP, rating?} */
  'stagePolitics.erklaerung': {
    llm: 'stagePolitics', label: 'Regierungserklärung', len: [60, 700],
    check: { facts: (d, v) => `${factsAll(d)} ${v.spct}` },
    vars(d) {
      const n = d.parteien ?? [];
      return { koal: n.length > 1, pn: pListe(n), p0: parteiNomen(n[0] ?? ''), ach: ACHSEN.includes(d.achse) ? d.achse : 'staat', vl: d.vorhaben?.length ? quote(d.vorhaben) : null,
        spct: pct(d.schulden ?? 0, 0), hatSchulden: Number.isFinite(d.schulden), stil: stilVon(n[0]) };
    },
    rules: {
      text: [
        '<wer> <linie_{ach}> [?vl:<vorhaben>] [?hatSchulden:<haushalt>] <schluss>',
        '<wer> [?vl:<vorhaben>] <linie_{ach}> [?hatSchulden:<haushalt>] <angebot_opp> <schluss>',
        '<wer> <linie_{ach}> [?hatSchulden:<haushalt>] [?vl:<vorhaben>] <schluss>',
      ],
      ...ANREDE,
      wer: [
        { if: 'koal', t: [
          '[<anrede>, |]die Koalition aus {pn|dat} übernimmt [Verantwortung für Wiborien|heute die Regierung|den Auftrag der Wählerinnen und Wähler|die Führung dieses Landes][ – <wer_zus>|].',
          '[<anrede>, |]{pn|nom} [regieren ab heute gemeinsam|bilden gemeinsam die Regierung|gehen diesen Weg zusammen|haben sich auf ein gemeinsames Programm verständigt] – [wir wissen um die Verantwortung|wir nehmen den Auftrag an|<wer_zus>|und wir haben viel vor].',
          '[<anrede>, |][unterschiedliche Parteien|wochenlange Verhandlungen|lange Nächte|harte Gespräche] [haben ein gemeinsames Ziel gefunden|liegen hinter uns|haben sich gelohnt]: {pn|nom} [stehen für|wollen|versprechen] [einen neuen Anfang|eine verlässliche Regierung|ein Land, das vorankommt|Stabilität und Aufbruch].',
        ] },
        { if: '!koal', t: [
          '[<anrede>, |]die Regierung {p0|gen} übernimmt [Verantwortung für Wiborien|heute die Führung des Landes|den klaren Auftrag der Wahl|ab heute allein die Verantwortung] – [<wer_zus>|<wir_{stil}>].',
          '[<anrede>, |]{p0|nom} [regiert allein|trägt die Regierung allein|hat einen klaren Auftrag|braucht keinen Partner] – [und nimmt den Auftrag an|und weiß um die Verantwortung|und wird jeden Tag dafür arbeiten|<wer_zus>].',
        ] },
      ],
      wer_zus: ['mit Demut und mit Tatkraft', 'und wir wissen, wie groß die Aufgabe ist', 'für alle Menschen in diesem Land', 'auch für die, die uns nicht gewählt haben', 'mit klarem Kompass'],
      linie_markt: [
        'Wir [entlasten Unternehmen|räumen Hindernisse aus dem Weg|beschleunigen Genehmigungen|senken Abgaben] und schaffen [Raum für Investitionen|Platz für neue Ideen|Luft für den Mittelstand|Tempo für neue Arbeitsplätze][ – <wir_{stil}>|, <lin_zus>| – dafür steht <wreg>].',
        'Wir setzen auf [Wettbewerb und solide Finanzen|Leistung und Verlässlichkeit|Tempo und Freiraum|Mut und unternehmerische Freiheit] – [denn Wohlstand muss erst erwirtschaftet werden|weil nur ein starker Standort Sozialstaat finanziert|so entstehen sichere Jobs|<lin_zus>|dafür steht <wreg>|<wir_{stil}>].',
        '[Jede Gründerin|Jeder Handwerksbetrieb|Jedes Werk im Land|Jeder Mittelständler] soll [spüren|merken|erleben], dass dieser Staat [hilft statt bremst|schneller wird|Vertrauen schenkt|zuhört][ – <wir_{stil}>|, <lin_zus>| – dafür steht <wreg>].',
      ],
      linie_staat: [
        'Wir [stärken den sozialen Zusammenhalt|investieren in das ganze Land|halten zusammen, was zusammengehört|sichern, was Menschen brauchen] – [in Schulen, Kliniken und Kommunen|von der Kita bis zur Rente|in Stadt und Dorf|vom ersten Tag an][, <lin_zus>|].',
        'Niemand soll den Wandel allein schultern müssen – [nicht in der Stadt und nicht auf dem Land|nicht die Pflegekraft und nicht der Handwerker|weder Jung noch Alt|nicht in Wiborg und nicht im Dorf], [<wir_{stil}>|<lin_zus>|dafür steht <wreg>].',
        'Wir sorgen für [gute Schulen, sichere Renten und starke Kommunen|Sicherheit im Alltag|bezahlbares Wohnen und gute Pflege|verlässliche Busse und Bahnen] – [das ist unser Versprechen|daran lassen wir uns messen|dafür setzen wir die Mittel ein|<lin_zus>|dafür steht <wreg>|<wir_{stil}>].',
      ],
      linie_oeko: [
        'Wir machen Wiborien zum [Vorreiter beim Klimaschutz|Land der sauberen Energie|Musterland für moderne Netze|Ort, an dem Zukunftstechnik entsteht][ – <wir_{stil}>|, <lin_zus>| – dafür steht <wreg>].',
        'Saubere Energie wird zum [Standortvorteil|Jobmotor|Markenzeichen Wiboriens|Schutzschild gegen teure Importe] – [darauf richten wir unsere Politik aus|das ist unser Plan|davon profitieren alle|<lin_zus>|dafür steht <wreg>|<wir_{stil}>].',
        'Wir [bauen die Netze aus|setzen auf saubere Energie|sanieren Schulen und Rathäuser|bringen die Wärmepumpe in die Breite] – [für Klima und Arbeitsplätze|für die nächste Generation|für niedrigere Rechnungen|für ein unabhängiges Land][ – <wir_{stil}>|, <lin_zus>| – dafür steht <wreg>].',
      ],
      wreg: [{ if: 'koal', t: ['diese Koalition', 'das Bündnis aus {pn|dat}', 'die Koalition aus {pn|dat}'] }, { if: '!koal', t: ['{p0|nom}', 'diese Regierung', 'die Regierung {p0|gen}'] }],
      lin_zus: ['das ist der Kern unseres Programms', 'und das ist erst der Anfang', 'in allen Landesteilen', 'und zwar zügig', 'ohne jemanden zu überfordern', 'mit klarem Zeitplan', 'Schritt für Schritt', 'gemeinsam mit Ländern und Kommunen'],
      vorhaben: [
        '[Unsere Vorhaben für diese Legislatur|Ganz oben auf unserer Liste|Was wir zuerst anpacken|Unser Arbeitsprogramm]: {vl}[ – <vh_zus>|].',
        '[Wir packen zuerst an|Als Erstes bringen wir auf den Weg|Zuerst setzen wir um|In den ersten Monaten {vorhaben|num:kommt:kommen}]: {vl}[, <vh_zus>|].',
      ],
      vh_zus: ['dafür steht diese Regierung', 'an diesen Vorhaben messen Sie uns', 'mit klarer Finanzierung', 'zügig und gründlich', 'das haben wir vereinbart'],
      regsub: [{ if: 'koal', t: ['die Koalition aus {pn|dat}', 'diese Koalition aus {pn|dat}', 'das Bündnis aus {pn|dat}'] }, { if: '!koal', t: ['{p0|nom}', 'die Regierung {p0|gen}', 'diese Regierung {p0|gen}'] }],
      haushalt: [
        '[Auch für|Gerade für|Für] <regsub:akk> gilt: [Solide Finanzen bleiben der Maßstab|Jeder Euro wird zweimal umgedreht|Ausgaben brauchen eine Deckung|Der Haushalt ist kein Selbstbedienungsladen|Wir wirtschaften mit Augenmaß] – die Schulden [liegen|stehen] bei {spct} des BIP[?rating:, die Bonität bei {rating}][, <hh_zus>|].',
        'Die Schulden [liegen|stehen] bei {spct} des BIP[?rating:, die Bonität bei {rating}], und <regsub> [wird daran nichts ändern, ohne gegenzufinanzieren|wird jede Ausgabe prüfen|macht keine Schulden ohne Plan|hält das Geld der Steuerzahler zusammen|setzt Prioritäten statt Gießkanne][ – <hh_zus>|].',
        '[Dabei behalten wir den Haushalt im Blick|Solide Finanzen bleiben unser Maßstab|Wir wirtschaften mit Augenmaß|Jeder Euro wird zweimal umgedreht|Wir verteilen nur, was da ist]: Die Schulden [liegen|stehen] bei {spct} des BIP[?rating:, die Bonität bei {rating}] – <wir_{stil}>.',
      ],
      hh_zus: ['und das soll so bleiben', 'neue Schulden nur mit klarem Plan', 'Prioritäten statt Gießkanne', 'kein Euro wird verschwendet', 'auch wenn es unbequem wird', 'mehr ist nicht drin', 'das ist unser Rahmen', 'daran halten wir uns'],
      angebot_opp: [
        '[An die Opposition|An alle Fraktionen|An die Kritiker im Haus] [gerichtet sage ich|gewandt sage ich|sage ich]: [Unsere Tür steht offen|Gute Ideen nehmen wir auf, egal von wem|Streiten Sie mit uns um die beste Lösung|Wir suchen die Zusammenarbeit] – [im Interesse des Landes|denn <hieb_mitte>|für die Menschen da draußen|<wir_{stil}>|<wir_mitte>].',
      ],
      schluss: [
        '<regsub> [bittet um Ihr Vertrauen|will sich an Taten messen lassen|geht an die Arbeit|wird jeden Tag dafür arbeiten|steht ab heute in der Pflicht] – [für ein Wiborien, das vorankommt|für alle im Land|<sw_zus>|gemeinsam mit Ihnen|für <wert_{stil}>].',
        '[Wir bitten um Ihr Vertrauen|Messen Sie uns an unseren Taten|Begleiten Sie uns kritisch|An die Arbeit|Packen wir es an] – [für <wert_{stil}>|<wir_{stil}>|<sw_zus>, für <wert_{stil}>].',
        '<schlusswort_{stil}>',
      ],
    },
    beispiel: (i) => {
      const d = dice(i, 'erk');
      const ps = d.some(NPC_PARTIES, d.int(1, 3));
      return { parteien: ps.map((p) => p.short), achse: achseVon(ps[0]).k, vorhaben: d.some(VORLAGEN, d.int(0, 3)), schulden: d.r() < 0.8 ? d.int(40, 95) : undefined, rating: d.r() < 0.5 ? d.one(['AA', 'A+', 'AAA']) : undefined };
    },
  },

  // ==================================================================== Wahlaufruf (Spitzenkandidat)
  /** Daten: {short, achse, pos: bool, inflation?: Zahl, arbeitslosigkeit?: Zahl, flaute: bool} */
  'stagePolitics.wahlaufruf': {
    llm: 'stagePolitics', label: 'Wahlaufruf', len: [30, 400],
    check: { facts: (d, v) => `${factsAll(d)} ${v.ipct} ${v.apct}` },
    vars(d) {
      const ach = ACHSEN.includes(d.achse) ? d.achse : 'staat';
      return { id: `${ach}_${d.pos === false ? 'neg' : 'pos'}`, ipct: pct(d.inflation ?? 0), apct: pct(d.arbeitslosigkeit ?? 0), hochI: Number(d.inflation) > 3, hochA: Number(d.arbeitslosigkeit) > 7,
        pn: parteiNomen(d.short), stil: stilVon(d.short, { k: ach, pos: d.pos !== false }) };
    },
    rules: {
      text: ['<motto_{id}> [?hochI:<infl>][?!hochI:[?hochA:<arbl>][?!hochA:[?flaute:<flaute>]]] <wahltag>', '<motto_{id}> <wahltag>'],
      motto_markt_pos: [
        '[Weniger Bürokratie|Weniger Vorschriften|Schnellere Ämter|Niedrigere Abgaben], mehr Freiheit für [alle, die etwas schaffen wollen|Betriebe und Gründer|jeden, der anpackt|Ideen und Investitionen][ – <wir_{stil}>|].',
        '[Steuern runter, Tempo rauf|Formulare runter, Investitionen rauf|Abgaben runter, Ideen rauf] – [Wiborien kann mehr|das Land ist bereit|so wird Wiborien wieder schnell|das ist unser Plan][, <mz>| – <wir_{stil}>|].',
        '[Leistung muss sich lohnen|Wer anpackt, verdient Rückenwind|Freiheit schafft Wohlstand|Gute Ideen brauchen Luft] – [dafür stehen wir|das ist unser Programm|daran lassen wir uns messen|dafür treten wir an][, <mz>| – <wir_{stil}>|].',
      ],
      motto_markt_neg: [
        'Schluss mit dem Ausverkauf: [Die Wirtschaft muss den Menschen dienen|Arbeit geht vor Rendite|Menschen gehen vor Märkte|Gute Löhne gehen vor Gewinnen][ – <wir_{stil}>|].',
        '[Faire Löhne statt schneller Gewinne|Sichere Jobs statt Leiharbeit|Tarife statt Dumping|Respekt statt Renditejagd] – [das ist unser Versprechen|dafür kämpfen wir|darauf geben wir unser Wort|dafür stehen wir ein][, <mz>| – <wir_{stil}>|].',
        '[Arbeit verdient Respekt|Wer arbeitet, muss davon leben können|Niemand darf für seinen Fleiß bestraft werden|Wohlstand gehört allen] – [dafür kämpfen wir|das ist unser Versprechen|daran messen Sie uns][, <mz>| – <wir_{stil}>|].',
      ],
      motto_staat_pos: [
        '[Ein Staat, der hilft, wenn es darauf ankommt|Ein Land, das zusammenhält|Ein Staat, der niemanden vergisst|Ein Land, in dem man sich aufeinander verlassen kann][ – <wir_{stil}>|, <mz>|].',
        '[Gute Schulen, sichere Renten, starke Kommunen|Gute Pflege, bezahlbare Wohnungen, verlässliche Busse|Kitas, Kliniken und Kommunen, die funktionieren] – [dafür treten wir an|das ist unser Programm|das versprechen wir|darum geht es am Wahltag][, <mz>| – <wir_{stil}>|].',
        '[Zusammenhalt|Sicherheit im Alltag|Gerechtigkeit|Ein starker Sozialstaat] ist [kein Luxus|unser Auftrag|die Grundlage von allem|nicht verhandelbar] – [dafür stehen wir|darauf können Sie zählen|das bleibt so][, <mz>| – <wir_{stil}>|].',
      ],
      motto_staat_neg: [
        '[Weniger Staat, mehr Eigenverantwortung|Weniger Ämter, mehr Freiheit|Weniger Vorschriften, mehr Vertrauen|Weniger Umverteilung, mehr Netto][ – <wir_{stil}>|, <mz>|].',
        '[Jeder Euro Steuergeld gehört zuerst den Bürgern|Ihr Geld gehört Ihnen, nicht dem Amt|Der Staat muss mit dem auskommen, was er hat] – [das ist unser Kompass|dafür treten wir an|daran halten wir uns][, <mz>| – <wir_{stil}>|].',
        '[Schluss mit der Bevormundung|Mehr Freiheit, weniger Vorschriften|Schluss mit dem Formularwahn|Vertrauen statt Kontrolle] – [das ist unser Versprechen|dafür stehen wir|darum geht es am Wahltag][, <mz>| – <wir_{stil}>|].',
      ],
      motto_oeko_pos: [
        '[Klimaschutz mit Verstand und mit Mut|Klimaschutz, der sich rechnet|Klimaschutz, der Arbeit schafft|Klimaschutz für alle, nicht nur für wenige][ – <wir_{stil}>|, <mz>|].',
        '[Saubere Energie aus Wiborien|Strom vom eigenen Dach|Wärme ohne Öl und Gas|Busse und Bahnen bis ins Dorf] – [das ist unser Plan|dafür treten wir an|damit fangen wir an|das ist machbar][, <mz>| – <wir_{stil}>|].',
        '[Jedes Windrad zählt|Die Zukunft ist sauber|Morgen beginnt heute|Unsere Kinder zählen auf uns] – [und sie beginnt jetzt|wir bauen sie|wir packen es an|das ist unser Versprechen][, <mz>| – <wir_{stil}>|].',
      ],
      motto_oeko_neg: [
        '[Bezahlbare Energie statt teurer Verbote|Vernunft statt Verbote|Augenmaß statt Ideologie|Lösungen statt Strafabgaben][ – <wir_{stil}>|, <mz>|].',
        '[Arbeitsplätze zuerst, Klimaschutz mit Augenmaß|Erst die Menschen, dann die Paragrafen|Industrie halten, Klima schützen, in dieser Reihenfolge] – [das ist unsere Linie|dafür stehen wir|das versprechen wir][, <mz>| – <wir_{stil}>|].',
        '[Heizen muss bezahlbar bleiben|Pendler sind keine Klimasünder|Das Auto auf dem Land ist kein Luxus|Diesel und Heizöl dürfen nicht unbezahlbar werden] – [darauf geben wir unser Wort|dafür stehen wir|dafür kämpfen wir][, <mz>| – <wir_{stil}>|].',
      ],
      mz: ['versprochen', 'ohne Wenn und Aber', 'Hand drauf', 'jetzt erst recht', 'darauf können Sie sich verlassen'],
      infl: [
        '[Bei|Mit] {ipct} Inflation [brauchen die Menschen jetzt Entlastung|zählt jeder Euro im Portemonnaie|darf niemand die Hände in den Schoß legen|ist Abwarten keine Option] – <lage_pz>.',
        '{ipct} Inflation – [das spürt jede Familie an der Kasse|das muss runter, und zwar bald|das frisst Löhne und Renten auf|das ist die Rechnung für zu viel Zögern], <lage_pz>.',
      ],
      lage_pz: ['{pn|nom} {pn|num:hat:haben} dafür einen Plan', '{pn|nom} {pn|num:handelt:handeln} sofort', 'darum geht es bei dieser Wahl', 'und {pn|nom} {pn|num:packt:packen} das an', '<wir_{stil}>', 'die anderen haben zu lange zugeschaut', 'mit {pn|dat} ändert sich das', 'und das hat für {pn|akk} Vorrang'],
      arbl: [
        '{apct} Arbeitslosigkeit sind {apct} zu viel – <lage_pz>.',
        '[Bei|Mit] {apct} Arbeitslosigkeit [darf niemand die Hände in den Schoß legen|braucht das Land einen Neustart|ist jeder verlorene Arbeitsplatz einer zu viel|zählt jede neue Stelle] – <lage_pz>.',
      ],
      flaute: [
        '[Die Wirtschaft stottert|Die Konjunktur lahmt|Das Wachstum fehlt|Das Land tritt auf der Stelle] – <lage_pz>.',
      ],
      wahltag: [
        '[Darum|Deshalb|Also|Am Ende zählt:] [am Wahltag|am Sonntag|bei der Wahl|in der Wahlkabine] [Ihre Stimme|jede Stimme|Ihr Kreuz|beide Kreuze] für {pn|akk} – für <wert_{stil}>.',
        '[Ihre Stimme|Jede Stimme|Ihr Kreuz] für {pn|akk} – [damit sich etwas bewegt|damit Wiborien vorankommt|für <wert_{stil}>]; <wir_{stil}>.',
        'Am Wahltag zählt: [Ihre Stimme für|Ihr Kreuz für|jede Stimme für] {pn|akk}[ – für <wert_{stil}>|, denn <wir_{stil}>].',
      ],
    },
    beispiel: (i) => {
      const d = dice(i, 'wa');
      let short, ax;
      if (d.r() < 0.75) { const p = d.one(NPC_PARTIES); short = p.short; ax = achseVon(p); } else { short = d.one(SPIELER_PARTEIEN)[1]; ax = { k: d.one(ACHSEN), pos: d.r() < 0.5 }; }
      return { short, achse: ax.k, pos: ax.pos, inflation: d.int(10, 50) / 10, arbeitslosigkeit: d.int(40, 90) / 10, flaute: d.r() < 0.3 };
    },
  },

  // ==================================================================== Misstrauensvotum und Erwiderung
  /**
   * Daten: {zustimmung: % (ganze Zahl), gruppe?: Id oder Kurzname, stimmung?: 0…100, arbeitslosigkeit?: Text „… %“,
   * inflation?: Text, krise: bool, alternative[Kürzel], regierung?[Kürzel], partei?: Kürzel der Rednerin bzw. des Redners}
   */
  'stagePolitics.misstrauen': {
    llm: 'stagePolitics', label: 'Begründung eines Misstrauensvotums', len: [60, 560],
    check: { facts: factsAll },
    vars(d, h) {
      return { nurKrise: !!d.krise && !d.arbeitslosigkeit && !d.inflation, al: pListe(d.alternative), rl: d.regierung?.length ? pListe(d.regierung) : null, rkoal: (d.regierung?.length ?? 0) > 1, r0: d.regierung?.length ? parteiNomen(d.regierung[0]) : null,
        akoal: (d.alternative?.length ?? 0) > 1, a0: d.alternative?.length ? parteiNomen(d.alternative[0]) : null, gn: d.gruppe ? gruppeNomen(h, d.gruppe, 'mv') : null, stil: stilVon(d.partei ?? d.alternative?.[0]) };
    },
    rules: {
      text: [
        '<vertrauen> [?gn:<gruppe>] [?arbeitslosigkeit:<arbl>][?!arbeitslosigkeit:[?inflation:<infl>]][?nurKrise:<krise_allein>] <vorschlag>',
        '<vertrauen> [?arbeitslosigkeit:<arbl>][?!arbeitslosigkeit:[?inflation:<infl>]][?nurKrise:<krise_allein>] <angriff> <vorschlag>',
        '<vertrauen> [?gn:<gruppe>][?!gn:<angriff>] <vorschlag>',
      ],
      ...ANREDE,
      // „Koalition aus …“ nur bei mehreren Parteien; eine Partei allein ist „die Regierung der …“
      regierung: [{ if: 'rkoal', t: ['die Regierung aus {rl|dat}', 'diese Koalition aus {rl|dat}', 'das Bündnis aus {rl|dat}'] }, { if: 'rl & !rkoal', t: ['die Regierung {r0|gen}', 'diese Regierung {r0|gen}', 'die Alleinregierung {r0|gen}'] }, { if: '!rl', t: ['diese Regierung', 'die amtierende Regierung', 'die Regierung'] }],
      vertrauen: [
        '[<anrede>, |]<regierung> hat das Vertrauen des Landes verloren: [Nur noch|Gerade einmal|Kaum noch] {zustimmung} % würden [sie|diese Regierung] [wählen|noch einmal wählen|unterstützen][ – <mv_zus>|].',
        '[<anrede>, |][nur noch|gerade einmal|kaum noch] {zustimmung} % [unterstützen|befürworten|stützen] <regierung> – [das ist ein Misstrauensvotum des ganzen Landes|das sagt alles|deutlicher geht es nicht|das kann niemand mehr schönreden|<mv_zus>].',
        '[<anrede>, |]wenn [nur noch|gerade einmal|kaum noch] {zustimmung} % <regierung> [unterstützen|wählen würden|noch stützen], [dann ist es Zeit für einen Wechsel|dann muss dieses Haus handeln|dann hat sie ihren Auftrag verloren|dann reden wir nicht mehr über eine Krise, sondern über das Ende].',
      ],
      mv_zus: ['und das zu Recht', 'die Menschen haben genug', 'das ist keine Momentaufnahme', 'die Wählerinnen und Wähler haben ihr Urteil gesprochen', 'das wissen Sie selbst'],
      gruppe: [
        '{gn|nom|cap} {gn|num:ist:sind} so unzufrieden wie lange nicht – [die Stimmung liegt bei {stimmung} von 100|{stimmung} von 100 Punkten, so die jüngste Auswertung|nur {stimmung} von 100 Punkten][ – <gr_zus>|].',
        '[Fragen Sie {gn|akk}|Schauen Sie auf {gn|akk}|Reden Sie mit {gn|dat}]: [Stimmung {stimmung} von 100|{stimmung} von 100 Punkten bei der Stimmung|gerade einmal {stimmung} von 100 Punkten] – [das ist das Zeugnis dieser Regierung|so sieht Vertrauensverlust aus|da hilft keine Pressekonferenz|<gr_zus>].',
        '[Bei {gn|dat}|Unter {gn|dat}] [liegt die Stimmung bei|ist die Stimmung auf|steht die Stimmung bei] {stimmung} von 100 [Punkten|] – [und die Regierung tut, als ginge sie das nichts an|und niemand auf der Regierungsbank reagiert|<gr_zus>|das ist ein Alarmsignal].',
      ],
      gr_zus: ['und das hat Gründe', 'die Regierung hat sie vergessen', 'das ist kein Zufall', 'sie fühlen sich im Stich gelassen', 'und das ändert sich nicht von allein'],
      krise: [' – und obendrein steckt der Staat in der Haushaltskrise', '; dazu kommt die Haushaltskrise', ', und der Haushalt steckt in der Krise', ' – während der Haushalt aus dem Ruder läuft'],
      arbl: [
        '[Die Arbeitslosigkeit steht bei|Die Arbeitslosenquote liegt bei|Arbeitslos sind] {arbeitslosigkeit}[?krise:<krise>] – <lage_reg>.',
        '{arbeitslosigkeit} Arbeitslosigkeit – <lage_reg>[?krise:<krise>].',
      ],
      infl: [
        '[Die Inflation liegt bei|Die Teuerung steht bei|Die Preise steigen um] {inflation}[?krise:<krise>] – <lage_reg>.',
        '{inflation} Inflation – [das zahlen die Menschen jeden Tag|das spürt jeder an der Kasse|Woche für Woche], [und|aber] <lage_reg>[?krise:<krise>].',
      ],
      lage_reg: ['<regierung> schaut zu', '<regierung> hat keine Antwort', '<regierung> verwaltet nur', '<regierung> streitet lieber', '<regierung> hat keinen Plan', 'von <regierung:dat> kommt nichts', '<regierung> redet die Lage schön'],
      lage_zus: ['und die Regierung hat keine Antwort', 'ohne dass jemand gegensteuert', 'das ist die Bilanz', 'und es wird nicht besser', 'Woche für Woche'],
      krise_allein: [
        '[Obendrein steckt der Staat|Dazu steckt der Staat|Und der Staat steckt|Zu allem Überfluss steckt der Staat] in der Haushaltskrise – [<regierung> hat die Kasse nicht im Griff|und keiner auf der Regierungsbank übernimmt Verantwortung|das ist das Ergebnis ihrer Politik|<lage_zus>].',
      ],
      angriff: ['[Ich sage es offen|Seien wir ehrlich|Die Wahrheit ist|Machen wir uns nichts vor]: <hieb_{stil}> – [und diese Regierung ist der Beweis|das sehen wir jeden Tag|das hat das Land jetzt lange genug ertragen|damit muss Schluss sein].'],
      vorschlag: [
        '[Wir schlagen <neu_reg> vor|Wir beantragen <neu_reg>|Wir bieten <neu_reg> an|Unser Vorschlag ist <neu_reg>][ – <vs_zus>|, für <wert_{stil}>|].',
        '[Es ist Zeit für einen Neuanfang|Das Land braucht einen Neustart|Wiborien verdient Besseres|Jetzt muss gehandelt werden]: <neu_reg>[ – <vs_zus>|].',
        '[Die Alternative steht bereit|Es gibt eine Mehrheit für den Wechsel|Wir sind bereit zu übernehmen]: {al|nom} [{al|num:will:wollen}|{al|num:wird:werden}|{al|num:kann:können}] [<gem_reg>|eine neue Regierung bilden|das Land wieder nach vorn bringen][ – für <wert_{stil}>|, <vs_zus>|].',
      ],
      neu_reg: [{ if: 'akoal', t: ['eine neue Regierung aus {al|dat}', 'eine Regierung aus {al|dat}'] }, { if: '!akoal', t: ['eine neue Regierung {a0|gen}', 'eine Regierung unter Führung {a0|gen}'] }],
      gem_reg: [{ if: 'akoal', t: 'gemeinsam regieren' }, { if: '!akoal', t: 'allein regieren' }],
      vs_zus: ['stimmen Sie heute für den Wechsel', 'mit einem klaren Programm', 'ab morgen', 'das Land wartet darauf', 'wir sind bereit'],
    },
    beispiel: (i) => {
      const d = dice(i, 'mv');
      const ps = d.some(NPC_PARTIES, 4).map((p) => p.short);
      return { zustimmung: d.int(18, 39), gruppe: d.r() < 0.6 ? d.one(Object.values(GRUPPE_KURZ)) : null, stimmung: d.int(20, 44), arbeitslosigkeit: d.r() < 0.4 ? `${d.int(66, 95) / 10} %`.replace('.', ',') : null,
        inflation: d.r() < 0.5 ? `${d.int(31, 60) / 10} %`.replace('.', ',') : null, krise: d.r() < 0.3, alternative: ps.slice(0, 2), regierung: ps.slice(2, 2 + d.int(1, 2)), partei: ps[0] };
    },
  },
  /**
   * Daten: {umgesetzt, gesamt, wachstum?: Text „… %“ (nur wenn über Trend), regierung?[Kürzel], opposition?[Kürzel]
   * (die Antragsteller), partei?: Kürzel der Rednerin bzw. des Redners}
   */
  'stagePolitics.erwiderung': {
    llm: 'stagePolitics', label: 'Erwiderung der Regierung', len: [60, 560],
    check: { facts: factsAll },
    vars(d) { return { rl: d.regierung?.length ? pListe(d.regierung) : null, rkoal: (d.regierung?.length ?? 0) > 1, r0: d.regierung?.length ? parteiNomen(d.regierung[0]) : null, ol: d.opposition?.length ? pListe(d.opposition) : null, stil: stilVon(d.partei ?? d.regierung?.[0]), keins: !Number(d.umgesetzt) }; },
    rules: {
      text: [
        '<bilanz> [?wachstum:<wachstum>] <laehmt> <bitte>',
        '<bilanz> <laehmt> [?wachstum:<wachstum>] <bitte>',
        '<bilanz> [?wachstum:<wachstum>][?!wachstum:<laehmt>] <angebot> <bitte>',
      ],
      ...ANREDE,
      bilanz: [
        { if: '!keins', t: [
          '[<anrede>, |]<ereg> hat {umgesetzt} von {gesamt} Vorhaben [?rkoal:[des Koalitionsvertrags|des Regierungsprogramms|aus dem Regierungsprogramm]][?!rkoal:[des Regierungsprogramms|aus dem Regierungsprogramm]] umgesetzt, [und wir sind noch nicht fertig|und die übrigen sind auf dem Weg|und jedes davon wirkt|und das in schwierigen Zeiten|<bil_zus>].',
          '[<anrede>, |]von {gesamt} Vorhaben [hat <ereg> {umgesetzt} umgesetzt|hat <ereg> {umgesetzt} erledigt|hat <ereg> {umgesetzt} geschafft] – [und die Arbeit geht weiter|und wir haben noch viel vor|und der Rest folgt|das ist eine Bilanz, die sich sehen lassen kann][, <bil_zus>|].',
          '[<anrede>, |][schauen Sie auf die Bilanz|reden wir über Fakten|lassen Sie uns nüchtern bleiben]: {umgesetzt} von {gesamt} Vorhaben [{umgesetzt|num:ist:sind} umgesetzt|{umgesetzt|num:ist:sind} Gesetz geworden|{umgesetzt|num:ist:sind} erledigt] – [<bil_zus>|und <ereg> arbeitet weiter|<wir_{stil}>|das verschweigt <oppo>].',
        ] },
        { if: 'keins', t: [
          '[<anrede>, |]von {gesamt} Vorhaben [ist noch keines abgeschlossen|steht noch keines im Gesetzblatt|ist noch keines fertig] – [aber alle sind auf dem Weg|aber die Arbeit läuft|aber gute Gesetze brauchen Zeit|doch das ist kein Grund für Chaos], [<bil_zus>|und <ereg> bleibt dran|<wir_{stil}>].',
          '[<anrede>, |]wir haben {gesamt} Vorhaben vereinbart, und [an allen wird gearbeitet|keines davon ist vergessen|alle liegen in den Ausschüssen] – [Gründlichkeit geht vor Tempo|wer jetzt abbricht, verliert alles|das braucht Zeit, nicht Neuwahlen|<bil_zus>].',
        ] },
      ],
      bil_zus: ['das ist mehr, als die Opposition behauptet', 'trotz aller Krisen', 'und jedes Vorhaben ist finanziert', 'Schritt für Schritt', 'das ist die Wahrheit'],
      wachstum: [
        '[Die Wirtschaft wächst um|Das Wachstum liegt bei|Die Wirtschaftsleistung legt zu um] {wachstum} – [das verschweigt <oppo>|davon redet <oppo> nicht|<wa_zus>, auch wenn <oppo> das nicht hören will|<wir_{stil}>].',
        '[Übrigens wächst die Wirtschaft um|Zudem wächst die Wirtschaft um|Und die Wirtschaft wächst um|Nebenbei: Die Wirtschaft wächst um] {wachstum} – [das ist kein Zufall|das ist auch unser Verdienst|das hat mit der Arbeit dieser Regierung zu tun], [<wa_zus>|<wir_{stil}>|und das weiß auch <oppo>].',
      ],
      wa_zus: ['mehr als im Durchschnitt der letzten Jahre', 'und die Betriebe stellen wieder ein', 'das sind Fakten, keine Parolen', 'das ist die beste Antwort auf diesen Antrag'],
      laehmt: [
        '[Ein Misstrauensvotum|Dieser Antrag|Dieses Manöver|Ein Regierungswechsel mitten in der Legislatur] [löst kein einziges Problem|lähmt das Land|bringt nur Stillstand|schafft keinen einzigen Arbeitsplatz] – [gelöst wird damit nichts|und hilft niemandem|und das wissen Sie|und das Land zahlt den Preis][?ol:, auch wenn {ol|nom} das anders {ol|num:darstellt:darstellen}].',
        'Was <antragsteller>, [ist kein Programm, sondern Taktik|bringt keine einzige Lösung|lähmt das Land für Monate|ist ein Sprung ins Ungewisse][ – <lae_zus>|].',
      ],
      antragsteller: [{ if: 'ol', t: ['{ol|nom} hier {ol|num:vorschlägt:vorschlagen}', '{ol|nom} hier {ol|num:beantragt:beantragen}', '{ol|nom} hier {ol|num:anbietet:anbieten}'] }, { if: '!ol', t: ['die Antragsteller hier vorschlagen', 'die Opposition hier beantragt'] }],
      ereg: [{ if: 'rkoal', t: ['die Regierung aus {rl|dat}', 'die Koalition aus {rl|dat}', 'das Bündnis aus {rl|dat}'] }, { if: 'rl & !rkoal', t: ['die Regierung {r0|gen}', 'diese Regierung {r0|gen}', 'die Alleinregierung {r0|gen}'] }, { if: '!rl', t: ['diese Regierung', 'die Regierung', 'die amtierende Regierung'] }],
      // Dativ über die Beugung: <ereg:dat> („der Regierung aus …“, „dem Bündnis aus …“, „dieser Regierung“)
      oppo: [{ if: 'ol', t: ['die Opposition aus {ol|dat}', 'die Opposition aus {ol|dat}', 'die Opposition'] }, { if: '!ol', t: ['die Opposition', 'die Opposition in diesem Haus'] }],
      oppo2: [{ if: 'ol', t: ['{ol|gen}', 'der Opposition', 'von {ol|dat}'] }, { if: '!ol', t: ['der Opposition', 'der Antragsteller'] }],
      lae_zus: ['das Land braucht Stabilität', 'und das in dieser Lage', 'die Menschen erwarten Arbeit, nicht Theater', 'mit uns nicht', 'das ist verantwortungslos'],
      angebot: ['[Ich sage es offen|Ehrlich gesagt|Das gehört zur Wahrheit]: <hieb_{stil}> – [das gilt auch für diesen Antrag|und dieser Antrag zeigt es|daran erinnert uns dieser Tag|und das sollte jeder hier bedenken].'],
      bitte: [
        '[Ich bitte das Parlament|Ich bitte dieses Haus|Wir bitten Sie], [<ereg> weiterarbeiten zu lassen|den Antrag <oppo2> abzulehnen|<ereg:dat> das Vertrauen zu erhalten|<ereg:dat> die Zeit zu geben, die Arbeit zu Ende zu bringen][ – für <wert_{stil}>| – im Interesse des ganzen Landes|].',
        '[Lassen Sie <ereg> weiterarbeiten|Geben Sie <ereg:dat> die Zeit, die Arbeit zu Ende zu bringen|Lehnen Sie den Antrag <oppo2> ab|Stimmen Sie gegen den Antrag <oppo2>] – [für <wert_{stil}>|das Land hat Besseres verdient als Stillstand|<sw_zus>|im Interesse des ganzen Landes].',
        '<schlusswort_{stil}>',
      ],
    },
    beispiel: (i) => {
      const d = dice(i, 'erw');
      const g = d.int(3, 6);
      const ps = d.some(NPC_PARTIES, 4).map((p) => p.short);
      return { umgesetzt: d.int(0, g), gesamt: g, wachstum: d.r() < 0.5 ? `${d.int(16, 30) / 10} %`.replace('.', ',') : null, regierung: ps.slice(0, d.int(1, 2)), opposition: ps.slice(2), partei: ps[0] };
    },
  },
};
