// Gebiet A – Rubriken der Börsenzeitung „Die Schlussglocke“, die vorher nur feste Satzbauten hatten:
//   pressPaper.politik   „Aus dem Parlament“ / „Politik der Woche“ (press.js politicsSection): Beschlüsse mit Ja-Anteil,
//                        Stimmen der Spieler und Inkrafttreten, laufende Vorlagen mit Stufe, Regierung mit Sitzen,
//                        stärkste Opposition, Spieler im Kabinett, politische Meldungen
//   pressPaper.parkett   „Vom Parkett“ / „Spieler der Woche“ (press.js playersFacts, #playersWeek): Tages- bzw. Wochensieger,
//                        Spitze der Gesamtwertung (mit Wechsel), stärkster Clan, entschiedene Battles
//   pressPaper.turniere  „Turniere und Sonderereignisse“ (specialevents.js pressSection): entschiedene Sonderturniere,
//                        laufende Runde, Anmeldung, Saisonfinale-Woche und Podest der letzten Finalwoche
// Alles nur aus den Daten: Namen der Spieler, Parteien, Titel und Zahlen kommen fertig aus dem Modul; Zahlen werden hier nur
// im Zeitungsformat geschrieben (sp). Keine Empfehlung, keine Prognose.
import { sp, ap } from './bausteine.js';
import { wuerfel } from './beispiele.js';
import { liste, nomen } from '../../de.js';
import { NPC_PARTIES, BILLS } from '../../../world.js';
import { parteiNomen } from '../b-politik/parteien.js';
import { VORNAMEN_W, VORNAMEN_M, NACHNAMEN } from '../gemeinsam/namen.js';

const facts = (d, v) => `${JSON.stringify(d)} ${JSON.stringify(v)} 200 100 50`;
const quote = (xs) => liste((xs ?? []).filter(Boolean).map((x) => `„${x}“`));
/** Parteien als ein Nomen (Fälle verbunden; Mehrzahl ab zwei) */
function pListe(xs) {
  const a = (xs ?? []).filter(Boolean).map((p) => parteiNomen(p));
  if (!a.length) return null;
  if (a.length === 1) return a[0];
  const j = (c) => liste(a.map((x) => x[c]));
  return { kern: j('kern'), g: 'pl', pl: true, nom: j('nom'), gen: j('gen'), dat: j('dat'), akk: j('akk'), ohne: { nom: j('kern') }, ein: {} };
}
const TITEL = [...BILLS.map((b) => b.title), 'Gesetz zur Stärkung der Häfen', 'Reform der Netzentgelte', 'Förderprogramm für die Digitalwirtschaft', 'Sonderabgabe für Banken',
  'Strengere Regeln für Rechenzentren', 'Bürokratieentlastung für das Handwerk', 'Grüne Investitionsoffensive für die Industrie'];
const STUFEN = ['Erste Lesung', 'Ausschussberatung', 'Abstimmung im Parlament', 'Länderkammer', 'Verfassungsgericht'];
const AEMTER = ['Finanzministerium', 'Wirtschaftsministerium', 'Ministerium für Arbeit und Soziales', 'Umweltministerium', 'Gesundheitsministerium', 'Verkehrsministerium', 'Ministerium für Digitales'];
/** Spielernamen wie im Spiel (frei gewählt): Vornamen, Vornamen mit Zahl, Händlernamen */
const spieler = (d) => d.one([d.one(VORNAMEN_W), d.one(VORNAMEN_M), `${d.one(VORNAMEN_W)}${d.int(1, 99)}`, `${d.one(VORNAMEN_M)} ${d.one(NACHNAMEN)}`, `Händler${d.one(NACHNAMEN)}`, `${d.one(NACHNAMEN)}Invest`]);
const RIVALEN = ['Max', 'Doris', 'Nina', 'Kurt', 'Rita', 'Stefan', 'Viktor', 'Ingrid'];
const CLANS = ['Die Bullen von Wiborg', 'Nordhafen Kapital', 'Die Dividendenjäger', 'Team Leuchtturm', 'Die Eulen', 'Kontor Ost', 'Die Seitwärtsläufer', 'Hafenfüchse'];
const TURNIERE = ['Nebenwerte-Pokal', 'Ohne-Hebel-Cup', 'Branchen-Duell', 'Krypto-Nacht', 'Montags-Orakel', 'Wochenend-Depot-Cup', 'Herbstpokal', 'Großer Preis von Wiborg'];
const MODI = ['Nur Nebenwerte', 'Ohne Hebel', 'Branchen-Duell', 'Krypto', 'Montags-Tipp', 'Wochenend-Portfolio'];
/** Modus passend zum Turniernamen (der „Nebenwerte-Pokal“ läuft nicht im Modus „Krypto“); freie Namen nehmen irgendeinen Modus */
const MODUS_VON = { 'Nebenwerte-Pokal': 'Nur Nebenwerte', 'Ohne-Hebel-Cup': 'Ohne Hebel', 'Branchen-Duell': 'Branchen-Duell', 'Krypto-Nacht': 'Krypto', 'Montags-Orakel': 'Montags-Tipp', 'Wochenend-Depot-Cup': 'Wochenend-Portfolio' };
const modusVon = (d, t) => MODUS_VON[t] ?? d.one(MODI);

// ======================================================================== Politik
/** Ort des Scheiterns aus dem Grund der Chronik (politics.js #record) */
function scheitern(grund) {
  const g = String(grund ?? '');
  if (/Parlament/.test(g)) return 'parlament';
  if (/Länderkammer|Einspruch/.test(g)) return 'kammer';
  if (/verfassungswidrig|gericht/i.test(g)) return 'gericht';
  if (/gegenstandslos/.test(g)) return 'leer';
  return 'sonst';
}
/** Beschluss für die Regeln: Kennzeichen und fertige Teile */
function beschluss(b) {
  if (!b) return null;
  const ja = Number.isFinite(b.ja) ? Math.round(b.ja) : null;
  const st = Number(b.spielerStimmen) || 0, sj = Number(b.spielerJa) || 0;
  return { ...b, an: !!b.angenommen, ab: !b.angenommen, jaDa: ja != null && ja > 0 && ja < 100, ja, vg: !!b.vorlage, ik: Number.isFinite(b.inKraft), wo: b.angenommen ? null : scheitern(b.grund),
    sp: st >= 2, st, sj, sn: st - sj, sjEins: sj === 1, sjNull: sj === 0, sjMehr: sj > 1, spMehr: sj * 2 > st, spWeniger: sj * 2 < st };
}

const POLITIK = {
  text: [
    { if: 'b0', t: [
      '<b_eins> [?b1:<b_zwei>] [?lf:<lauf>] [?pers:<personal>] [?koa:<regierung>]',
      '<b_eins> [?lf:<lauf>] [?b1:<b_zwei>] [?koa:<regierung>] [?pers:<personal>]',
      '<b_eins> [?b1:<b_zwei>] [?koa & !pers:<regierung>][?pers:<regpers>] [?lf:<lauf>]',
    ] },
    { if: '!b0 & m0', t: [
      '<meldung> [?lf:<lauf>] [?pers:<personal>] [?koa:<regierung>]',
      '<meldung> [?koa & !pers:<regierung>][?pers:<regpers>] [?lf:<lauf>]',
    ] },
    { if: '!b0 & !m0 & lf', t: [
      '<lauf_eins> [?pers:<personal>] [?koa:<regierung>]',
      '<lauf_eins> [?koa & !pers:<regierung>][?pers:<regpers>]',
    ] },
    { if: '!b0 & !m0 & !lf', t: ['<pers_eins> [?koa:<regierung>]', '[?koa:<regierung>] <pers_eins>'] },
  ],
  zeit: [{ if: 'woche', t: ['in dieser Woche', 'im Lauf der Woche', 'in den vergangenen Tagen', 'diese Woche'] }, { if: '!woche', t: ['an diesem Tag', 'heute', 'im Lauf des Tages', 'zum Ende des Handelstags'] }],
  plenum: ['das Parlament', 'das Parlament von Wiborien', 'das Plenum', 'die Volksvertretung', 'das Hohe Haus'],

  // ---- Beschluss (b0 bzw. b1 über <b_satz@…>)
  b_eins: ['<b_satz@b0>'],
  b_zwei: [
    '[Daneben|Außerdem|Ebenfalls|Zudem] [stand|kam] „{b1.titel}“ zur Entscheidung: [?b1.an:[beschlossen|angenommen|durchgekommen]][?b1.ab:[gescheitert|abgelehnt|durchgefallen]][?b1.jaDa: mit {b1.ja} % Ja-Stimmen][?b1.vg:, eingebracht von {b1.vorlage}].',
    '[Ein zweiter Beschluss|Eine weitere Entscheidung|Auch] betraf „{b1.titel}“[?b1.vg: von {b1.vorlage}] – [?b1.an:[die Vorlage kam durch|sie wurde angenommen|sie hat es geschafft]][?b1.ab:[sie scheiterte|sie fiel durch|daraus wird vorerst nichts]][?b1.jaDa: ({b1.ja} % Ja)].',
    '[?b1.an:„{b1.titel}“ [ist ebenfalls beschlossen|hat ebenfalls die Hürde genommen|kam ebenfalls durch]][?b1.ab:„{b1.titel}“ [scheiterte dagegen|fiel dagegen durch|kam dagegen nicht durch]][?b1.jaDa:, bei {b1.ja} % Zustimmung][?b1.vg:; die Vorlage stammte von {b1.vorlage}].',
  ],
  b_satz: [
    { if: 'x.an', t: [
      '<plenum_cap> hat „{x.titel}“ <zeit> [beschlossen|verabschiedet|angenommen|auf den Weg gebracht][?x.jaDa: – mit {x.ja} % Ja-Stimmen| – bei {x.ja} % Zustimmung][?x.vg:; eingebracht hatte die Vorlage {x.vorlage}|, eine Vorlage von {x.vorlage}].<b_nach>',
      '[Beschlossen|Durch|Angenommen|Verabschiedet]: „{x.titel}“[?x.vg: (eingebracht von {x.vorlage})][?x.jaDa:, [mit|bei] {x.ja} % [Ja-Stimmen|Zustimmung]|].<b_nach>',
      '[Grünes Licht für|Eine Mehrheit für|Zustimmung zu|Der Weg ist frei für] „{x.titel}“: <plenum> [stimmte zu|gab die Vorlage frei|sagte Ja][?x.jaDa:, {x.ja} % der Stimmen waren dafür][?x.vg:; die Vorlage kam von {x.vorlage}].<b_nach>',
      '[Mit|Bei] [?x.jaDa:{x.ja} % Ja-Stimmen][?!x.jaDa:klarer Mehrheit] [ist|wurde] „{x.titel}“ [beschlossen|angenommen|verabschiedet][?x.vg: – eingebracht von {x.vorlage}].<b_nach>',
      '[?x.vg:{x.vorlage} [hat sich durchgesetzt|kann einen Erfolg verbuchen|bekommt eine Mehrheit]: ][?!x.vg:[Ein Gesetz mehr|Ein Beschluss|Eine Mehrheit] <zeit>: ]„{x.titel}“ [ist beschlossen|kam durch|ist verabschiedet][?x.jaDa: ({x.ja} % Ja)].<b_nach>',
    ] },
    { if: 'x.ab', t: [
      '[Gescheitert|Durchgefallen|Abgelehnt|Aus und vorbei]: „{x.titel}“[?x.vg: (eingebracht von {x.vorlage})] <b_wo>.<b_spieler>',
      '„{x.titel}“[?x.vg: von {x.vorlage}] [ist gescheitert|kommt nicht|fiel durch|bleibt Entwurf] – <b_wo>.<b_spieler>',
      '[Keine Mehrheit für|Ein Rückschlag für|Das Aus für|Endstation für] „{x.titel}“: <b_wo2>[?x.vg:; eingebracht hatte die Vorlage {x.vorlage}].<b_spieler>',
      '[?x.vg:{x.vorlage} [muss eine Niederlage einstecken|scheitert mit der eigenen Vorlage|bekommt keine Mehrheit]: ][?!x.vg:[Kein Gesetz|Kein Erfolg|Eine Niederlage] <zeit>: ]„{x.titel}“ <b_wo>.<b_spieler>',
    ] },
  ],
  b_wo: [
    { if: 'x.wo=="parlament"', t: ['[scheiterte|fiel durch|blieb ohne Mehrheit] im Parlament[?x.jaDa: mit nur {x.ja} % Ja-Stimmen| – nur {x.ja} % stimmten dafür]', 'die Abgeordneten [lehnten ab|stimmten dagegen|verweigerten die Mehrheit][?x.jaDa: ({x.ja} % Ja)]'] },
    { if: 'x.wo=="kammer"', t: ['[an der Länderkammer gescheitert|von der Länderkammer gestoppt|am Einspruch der Länderkammer hängen geblieben]', 'die Länderkammer [legte Einspruch ein|stoppte die Vorlage|sagte Nein]'] },
    { if: 'x.wo=="gericht"', t: ['vom Verfassungsgericht [gekippt|gestoppt|für verfassungswidrig erklärt]', 'das Verfassungsgericht [erklärte die Vorlage für verfassungswidrig|kippte das Vorhaben|zog die Notbremse]'] },
    { if: 'x.wo=="leer"', t: ['[gegenstandslos geworden|ohne Wirkung erledigt|überholt], weil ein gleichartiges Gesetz [schon gilt|bereits gilt] oder das alte nicht mehr gilt'] },
    { if: 'x.wo=="sonst"', t: ['[im Verfahren hängen geblieben|nicht über die Ziellinie gekommen|im Verfahren gescheitert]'] },
  ],
  b_wo2: [
    { if: 'x.wo=="parlament"', t: ['[die Mehrheit im Parlament fehlte|im Plenum reichte es nicht|die Abgeordneten sagten Nein][?x.jaDa:, nur {x.ja} % stimmten zu]'] },
    { if: 'x.wo=="kammer"', t: ['[die Länderkammer legte Einspruch ein|die Länderkammer stoppte das Vorhaben|in der Länderkammer war Schluss]'] },
    { if: 'x.wo=="gericht"', t: ['[das Verfassungsgericht kippte es|das Verfassungsgericht sah einen Verstoß gegen die Verfassung]', '[die Richter des Verfassungsgerichts stoppten das Gesetz|das Verfassungsgericht stoppte das Gesetz]'] },
    { if: 'x.wo=="leer"', t: ['[ein gleichartiges Gesetz gilt bereits, oder das alte gilt nicht mehr|die Vorlage ist gegenstandslos geworden|die Vorlage hat sich durch die geltende Rechtslage erledigt]'] },
    { if: 'x.wo=="sonst"', t: ['[es kam nicht über die Ziellinie|das Verfahren endete ohne Gesetz]'] },
  ],
  // Nachsatz zum angenommenen Beschluss: Inkrafttreten, Stimmen der Spieler
  b_nach: [
    { w: 2, t: '[?x.ik: <b_kraft>][?x.sp: <b_spieler1>]' },
    '[?x.sp: <b_spieler1>][?x.ik & !x.sp: <b_kraft>]',
  ],
  b_kraft: [
    '[In Kraft tritt|Gelten soll|Wirksam wird] [das Gesetz|die neue Regel|der Beschluss|die Neuregelung] ab Handelstag {x.inKraft}[ – <kraft_zus>|].',
    'Ab Handelstag {x.inKraft} [gilt|greift] [das Gesetz|die neue Regel|der Beschluss|die Neuregelung][, <kraft_zus>|].',
    '[Der Stichtag|Das Datum des Inkrafttretens|Der Termin für die neue Regel|Der Starttermin des Gesetzes|Der Stichtag für die Neuregelung]: Handelstag {x.inKraft}[, <kraft_zus>|].',
    '[Bis|Bis zum] Handelstag {x.inKraft} [bleibt Zeit|haben die Betroffenen Zeit|läuft die Übergangsfrist], dann [gilt|greift] [das Gesetz|die neue Regel|der Beschluss|die Neuregelung][ – <kraft_zus>|].',
  ],
  kraft_zus: ['dann zeigt sich die Wirkung in den Bilanzen', 'die betroffenen Branchen stellen sich schon darauf ein', 'für Anleger ein Termin zum Merken', 'danach zählen die Zahlen der Firmen', 'die Verbände haben schon reagiert', 'Details regelt eine Verordnung', 'die Ämter bereiten die Umsetzung vor', 'ein Termin, den die betroffenen Firmen kennen'],
  b_spieler1: [
    { if: 'x.sjMehr', t: ['[Von den Spielern|Unter den Spielern|Auf dem Parkett] [stimmten|votierten] {x.sj} von {x.st} [dafür|mit Ja|für die Vorlage|für das Gesetz|für den Entwurf][?x.spWeniger: – <sp_gegen>|][?x.spMehr: – <sp_mit>|].',
      '{x.sj} der {x.st} [abstimmenden|beteiligten] Spieler [waren dafür|sagten Ja zur Vorlage|stimmten dem Gesetz zu|unterstützten die Vorlage][?x.spWeniger:, <sp_gegen>|][?x.spMehr:, <sp_mit>|].'] },
    { if: 'x.sjEins', t: '[Von den Spielern|Unter den Spielern|Auf dem Parkett] [stimmte|votierte] nur einer von {x.st} [dafür|für die Vorlage] – <sp_gegen>.' },
    { if: 'x.sjNull', t: 'Keiner der {x.st} [abstimmenden|beteiligten] Spieler [war dafür|sagte Ja zur Vorlage] – <sp_gegen>.' },
    '[Bei den Spielern|Unter den Spielern|In der Abstimmung der Spieler] [fiel das Votum|stand es|endete es] {x.sj} zu {x.sn}[?x.spMehr: – <sp_mit>][?x.spWeniger: – <sp_gegen>].',
  ],
  sp_mit: ['auch sie wollten das Gesetz', 'Parkett und Plenum waren sich einig', 'die Spieler zogen mit', 'eine klare Mehrheit auch hier', 'das Parkett stand hinter der Vorlage'],
  sp_gegen: ['die Mehrheit der Spieler sah es anders', 'das Parkett war skeptischer als das Plenum', 'viele Spieler hätten lieber Nein gesagt', 'auf dem Parkett überwog die Skepsis', 'die Spieler waren mehrheitlich dagegen'],
  b_spieler: [{ w: 2, t: '' }, { if: 'x.sp & x.sjMehr', t: [' [Von den Spielern|Unter den Spielern|Auf dem Parkett] [stimmten|votierten] {x.sj} von {x.st} [für die Vorlage|dafür|mit Ja|für den Entwurf][ – vergeblich| – genützt hat es nichts|].', ' {x.sj} der {x.st} [abstimmenden|beteiligten] Spieler [hatten für die Vorlage gestimmt|waren dafür|hatten Ja gesagt][?x.spMehr: – vergeblich|].'] },
    { if: 'x.sp & x.sjEins', t: ' [Von den Spielern|Unter den Spielern] [stimmte|votierte] nur einer von {x.st} für die Vorlage.' },
    { if: 'x.sp & x.sjNull', t: ' Keiner der {x.st} [abstimmenden|beteiligten] Spieler war dafür.' }],

  // ---- Meldung aus dem Parlament (Titel aus den Daten, wörtlich)
  meldung: [
    '[Aus dem Parlament|Aus dem Plenarsaal|Von der Regierungsbank|Aus den Fraktionen] [meldet die Agentur|kommt die Nachricht|heißt es]: „{m0}“[?m1: – dazu „{m1}“].',
    '[Politisch bestimmend war|Im Mittelpunkt stand|Für Gesprächsstoff sorgte|Den Ton gab an] <zeit> die Meldung „{m0}“[?m1:; außerdem: „{m1}“].',
    '„{m0}“ – [so lautet die wichtigste politische Nachricht|das ist die politische Schlagzeile|darüber reden die Fraktionen] <zeit>[?m1:, gefolgt von „{m1}“].',
    '[Aus der Hauptstadt|Aus Wiborg|Aus dem Regierungsviertel] [kommt|meldet sich] <zeit> [vor allem eine Nachricht|eine Schlagzeile]: „{m0}“[?m1:; daneben „{m1}“].',
  ],

  // ---- Laufende Vorlagen
  lf_eins: [{ if: 'lf1', t: ['„{lf0.titel}“ ({lf0.stufe}) und „{lf1.titel}“ ({lf1.stufe})'] }, { if: '!lf1', t: ['„{lf0.titel}“ ({lf0.stufe})'] }],
  lf_wer: [{ if: 'lf0.vorlage', t: ['[eingebracht von {lf0.vorlage}|eine Vorlage von {lf0.vorlage}|auf Antrag von {lf0.vorlage}]'] }],
  lauf: [
    '[In Arbeit|Noch im Verfahren|Auf dem Weg|Auf der Tagesordnung] [{sind}|{stehen}] <lf_list>.',
    '[Weiter beraten {werden}|Noch offen {sind}|Im Verfahren {stecken}|Auf dem Tisch {liegen}] <lf_list>[ – <lauf_zus>|].',
    '[Was noch kommt|Was noch ansteht|Als Nächstes]: <lf_list>[; <lauf_zus>|].',
    { if: '!lf1', t: ['„{lf0.titel}“[?lf0.vorlage: von {lf0.vorlage}] [steckt|ist|befindet sich] [noch|derzeit|weiterhin] in der Phase {lf0.stufe}[ – <lauf_zus>|].'] },
  ],
  lf_list: [{ if: 'lf1', t: ['„{lf0.titel}“ ({lf0.stufe}[?lf0.vorlage:, von {lf0.vorlage}]) und „{lf1.titel}“ ({lf1.stufe}[?lf1.vorlage:, von {lf1.vorlage}])'] }, { if: '!lf1', t: ['„{lf0.titel}“ ({lf0.stufe}[?lf0.vorlage:, von {lf0.vorlage}])'] }],
  lauf_zus: ['der Ausgang ist offen', 'Mehrheiten sind noch nicht sicher', 'die Fraktionen ringen um Details', 'die Lobby schaut genau hin', 'die Abstimmung folgt später', 'die Betroffenen verfolgen es aufmerksam'],
  lauf_eins: [
    '[Beschlüsse gab es <zeit> keine|Entschieden wurde <zeit> nichts|Ohne Beschluss blieb es <zeit>], [doch|aber] im Verfahren [{sind}|{stehen}] <lf_list>.',
    '[Noch kein Beschluss, aber Bewegung|Kein Beschluss, aber Arbeit im Hintergrund|Viel Beratung, kein Beschluss]: [im Verfahren|in Arbeit|auf dem Weg] [{sind}|{stehen}] <lf_list>.',
    '<plenum_cap> [arbeitet|berät] <zeit> an <lf_list>[ – <lauf_zus>|].',
  ],
  plenum_cap: ['Das Parlament', 'Das Parlament von Wiborien', 'Das Plenum', 'Die Volksvertretung', 'Das Hohe Haus'],

  // ---- Personal: Regierungschef, Spieler im Kabinett
  min_list: ['{minListe}'],
  personal: [
    { if: 'chef & min', t: [
      '[Die Regierung führt|An der Spitze der Regierung steht] {chef}; [im Kabinett {sitzen}|am Kabinettstisch {sitzen}|{posten}] [als Spieler|aus den Reihen der Spieler] <min_list>.',
      '[Aus den Reihen der Spieler|Vom Parkett ins Kabinett]: <min_list>[; die Regierung führt {chef}| – an der Spitze steht {chef}].',
    ] },
    { if: 'chef & !min', t: [
      '[Die Regierung führt|An der Spitze der Regierung steht|Das Kabinett leitet] {chef}[ – <chef_zus>|].',
      '{chef} [führt die Regierung|leitet das Kabinett|steht an der Spitze der Regierung][, <chef_zus>|].',
    ] },
    { if: '!chef & min', t: [
      '[Spieler im Kabinett|Aus den Reihen der Spieler im Kabinett|Am Kabinettstisch, vom Parkett]: <min_list>.',
      '[Im Kabinett {sitzen}|{posten|cap}] [als Spieler|aus den Reihen der Spieler] <min_list>[ – <min_zus>|].',
    ] },
  ],
  chef_zus: ['die Opposition schaut genau hin', 'gewählt mit den Stimmen der Koalition', 'das Interessenregister ist öffentlich', 'mit Amt und Verantwortung für das ganze Land'],
  min_zus: ['ihre Interessen stehen im Register', 'das Interessenregister ist öffentlich', 'Amt und Depot liegen dicht beieinander'],
  pers_eins: [
    { if: 'chef & min', t: ['[Ohne Beschluss|Ohne neue Vorlage|Ohne Abstimmung] blieb es <zeit> im Parlament; [die Regierung führt|an der Spitze steht] {chef}, [im Kabinett {sitzen}|{posten}] <min_list>.'] },
    { if: 'chef & !min', t: ['[Ohne Beschluss|Ohne neue Vorlage|Ohne Abstimmung] blieb es <zeit> im Parlament; [die Regierung führt|an der Spitze steht|das Kabinett leitet] {chef}[ – <chef_zus>|].'] },
    { if: '!chef & min', t: ['[Ohne Beschluss|Ohne neue Vorlage|Ohne Abstimmung] blieb es <zeit> im Parlament; [im Kabinett {sitzen}|{posten}] als Spieler <min_list>.'] },
  ],

  // ---- Regierung: Parteien, Sitze, Opposition
  regierung: [
    { if: 'koa2', t: [
      '[Die Regierung aus|Die Koalition aus|Das Bündnis aus] {kl|dat} [stützt sich auf|verfügt über|zählt] {sitzeReg} von {gesamt} Sitzen[?op:; <oppo>|].',
      '[Regiert wird von {kl|dat}|Die Mehrheit stellen {kl|nom}|An der Regierung sind {kl|nom}], die zusammen {sitzeReg} von {gesamt} Sitzen [halten|haben][?op: – <oppo>|].',
      '{sitzeReg} von {gesamt} Sitzen [halten|haben|stellen] {kl|nom} [gemeinsam|zusammen][?op:; <oppo>|].',
    ] },
    { if: 'koa1', t: [
      '{kl|nom|cap} regiert allein und [hält|hat|stellt] {sitzeReg} von {gesamt} Sitzen[?op:; <oppo>|].',
      '[Allein an der Regierung ist|Ohne Koalitionspartner regiert|Ganz ohne Partner regiert|Allein regiert] {kl|nom} mit {sitzeReg} von {gesamt} Sitzen[?op: – <oppo>|].',
    ] },
    { if: 'koaOhne', t: [
      '[Die Regierung stellen|Regierungsparteien sind|An der Regierung sind] {kl|nom}[?op:; <oppo>|].',
      '{kl|nom|cap} [bilden|stellen] die Regierung[?op: – <oppo>|].',
    ] },
  ],
  oppo: [
    '[stärkste Kraft der Opposition|größte Oppositionspartei|Oppositionsführerin] ist {op|nom} mit {opSitze} Sitzen',
    '{op|nom} [führt die Opposition|ist stärkste Oppositionskraft|hält dagegen] ({opSitze} Sitze)',
    '[auf der Oppositionsbank|in der Opposition] [sitzt|hält] {op|nom} [mit|mit immerhin] {opSitze} Sitzen [die meisten Mandate|vorn|an erster Stelle]',
  ],
  // Regierung und Personal in einem Satz (kürzer)
  regpers: [
    { if: 'koa2 & chef', t: ['[Die Regierung aus|Das Bündnis aus|Die Koalition aus] {kl|dat} ({sitzeReg} von {gesamt} Sitzen) führt {chef}[?min:; Spieler im Kabinett: <min_list>].'] },
    { if: 'koa1 & chef', t: ['[Die Alleinregierung|Die Regierung] {kl|gen} ({sitzeReg} von {gesamt} Sitzen) führt {chef}[?min:; Spieler im Kabinett: <min_list>].'] },
    { if: 'koaOhne & chef', t: ['Die Regierung aus {kl|dat} führt {chef}[?min:; Spieler im Kabinett: <min_list>].'] },
    { if: 'koa & !chef', t: ['[Regierungsparteien|An der Regierung|Die Regierung stellen]: {kl|nom}[?sitzeDa: mit {sitzeReg} von {gesamt} Sitzen][?min:; als Spieler im Kabinett {sitzen} <min_list>].'] },
    { if: '!koa', t: ['<personal>'] },
  ],
};

// ======================================================================== Vom Parkett
const PARKETT = {
  text: [
    { if: 'tag & !doppel', t: [
      '<sieg> <spitze> [?clan:<clan_satz>] [?bat:<bat_satz>]',
      '<sieg> [?clan:<clan_satz>] <spitze> [?bat:<bat_satz>]',
      '<spitze> <sieg> [?clan:<clan_satz>] [?bat:<bat_satz>]',
    ] },
    { if: 'tag & doppel', t: ['<doppelt> [?clan:<clan_satz>] [?bat:<bat_satz>]', '<doppelt> [?bat:<bat_satz>] [?clan:<clan_satz>]'] },
    { if: '!tag', t: ['<leer_spitze> [?clan:<clan_satz>] [?bat:<bat_satz>]', '<leer_spitze> [?bat:<bat_satz>] [?clan:<clan_satz>]'] },
  ],
  zeit: [{ if: 'woche', t: ['in dieser Woche', 'über die Woche', 'auf Wochensicht', 'in den letzten Handelstagen'] }, { if: '!woche', t: ['an diesem Tag', 'heute', 'im Tagesverlauf', 'bis zum Schluss'] }],
  sieger_wort: [{ if: 'woche', t: ['Spieler der Woche', 'Wochensieger', 'Bester der Woche', 'Gewinner der Woche'] }, { if: '!woche', t: ['Tagessieger', 'Bester des Tages', 'Gewinner des Tages', 'Spitzenreiter des Tages'] }],
  verfolger: [{ if: 's2', t: ['{s1k} und {s2k}'] }, { if: '!s2', t: ['{s1k}'] }],
  sieg: [
    '[<sieger_wort> auf dem Parkett ist|<sieger_wort> ist|Ganz vorn lag <zeit>] {s0n} mit {s0p}[?s1:, vor <verfolger>].',
    '{s0n} [legte <zeit> am stärksten zu|hatte <zeit> die Nase vorn|war <zeit> nicht zu schlagen]: {s0p} [im Depot|auf dem Konto|für das Depot][?s1:; dahinter <verfolger>].',
    '[Mit {s0p}|Dank {s0p} Plus] [sicherte sich|holte sich|eroberte] {s0n} [den ersten Platz|Rang eins|die Spitze] <zeit>[?s1: – <verfolger_satz>].',
    '[Den besten Lauf|Das stärkste Plus|Die beste Bilanz] <zeit> [hatte|schaffte|erzielte] {s0k}[?s1:, gefolgt von <verfolger>].',
    '[Auf Platz eins|Ganz oben|An erster Stelle] <zeit>: {s0n} mit {s0p}[?s1:; es {folgen} <verfolger>].',
  ],
  verfolger_satz: [{ if: 's2', t: ['[es folgen|dahinter landen|auf den Plätzen folgen] <verfolger>', '<verfolger> [folgen|kommen dahinter|landen auf den Plätzen]'] }, { if: '!s2', t: ['[es folgt|dahinter landet|auf Platz zwei folgt] <verfolger>', '<verfolger> [folgt|kommt dahinter|landet auf Platz zwei]'] }],
  spitze: [
    { if: 'neu', t: [
      '[Neu an der Spitze der Gesamtwertung steht|Einen Wechsel an der Spitze der Gesamtwertung gibt es: Vorn steht nun|Die Gesamtwertung hat eine neue Nummer eins:] {topn} mit {topp} seit Saisonstart.',
      '{topn} [übernimmt|erobert|holt sich] [die Spitze der Gesamtwertung|Platz eins der Gesamtwertung|die Führung in der Gesamtwertung] ({topp} seit Saisonstart)[ – <neu_zus>|].',
      '[Wechsel an der Spitze|Neue Führung in der Gesamtwertung|Ein neuer Spitzenreiter]: {topn} liegt mit {topp} seit Saisonstart [jetzt|nun|erstmals] vorn[, <neu_zus>|].',
    ] },
    { if: '!neu', t: [
      '[An der Spitze der Gesamtwertung steht|Die Gesamtwertung führt|Vorn in der Gesamtwertung liegt] [weiter|unverändert|nach wie vor|weiterhin] {topn} mit {topp} seit Saisonstart.',
      '{topn} [verteidigt|behauptet|hält] [die Spitze der Gesamtwertung|Platz eins der Gesamtwertung|die Führung] – {topp} seit Saisonstart[, <alt_zus>|].',
      '[In der Gesamtwertung bleibt alles beim Alten|Keine Änderung an der Spitze der Gesamtwertung|Die Spitze der Gesamtwertung bleibt fest in einer Hand]: {topn} [führt|liegt vorn] mit {topp} seit Saisonstart.',
      '[Seit Saisonstart|Auf die ganze Saison gerechnet] [liegt|steht] {topn} [vorn|an der Spitze der Gesamtwertung|auf Platz eins] ({topp})[ – <alt_zus>|].',
    ] },
  ],
  neu_zus: ['der Vorgänger muss sich hinten anstellen', 'die Verfolger haben jetzt ein neues Ziel', 'ein Wechsel, den das Parkett aufmerksam verfolgt', 'die Saison ist noch lang'],
  alt_zus: ['die Verfolger kommen nicht heran', 'der Abstand bleibt das Ziel der anderen', 'die Konkurrenz muss weiter aufholen', 'eine Führung mit Ausdauer'],
  doppelt: [
    '{s0n} [ist|war] [<zeit>|] doppelt vorn: <sieger_wort> mit {s0p} und [Spitze der Gesamtwertung|Platz eins der Gesamtwertung] mit {topp} seit Saisonstart[?neu: – neu an der Spitze|].',
    '[Ein starker Auftritt von|Alles läuft für|Doppelter Erfolg für] {s0n}: {s0p} <zeit>[?s1: vor <verfolger>], [dazu|und dazu|außerdem] [?neu:neu ][Platz eins der Gesamtwertung|die Spitze der Gesamtwertung] ({topp} seit Saisonstart).',
    '{s0k} [legte <zeit> am stärksten zu|war <zeit> nicht zu schlagen] und [?neu:[übernimmt damit|erobert damit] die Spitze der Gesamtwertung][?!neu:[bleibt damit|hält sich damit] an der Spitze der Gesamtwertung] – {topp} seit Saisonstart.',
  ],
  leer_spitze: [
    '[Ein Tag ohne Gewinner auf dem Parkett|Kein Spieler konnte sein Depot <zeit> steigern|Kein Plus <zeit> in den Depots der Spieler|Grüne Zahlen suchte man <zeit> vergeblich]; <spitze_kurz>.',
    '[Auf dem Parkett gab es <zeit> keinen Gewinner|<zeit_cap> blieb jedes Depot ohne Plus|Niemand kam <zeit> ins Plus] – <spitze_kurz>.',
  ],
  zeit_cap: [{ if: 'woche', t: ['In dieser Woche', 'Über die Woche'] }, { if: '!woche', t: ['An diesem Tag', 'Heute'] }],
  spitze_kurz: [
    { if: 'neu', t: ['neu an der Spitze der Gesamtwertung steht {topn} ({topp} seit Saisonstart)', '{topn} übernimmt trotzdem die Spitze der Gesamtwertung ({topp} seit Saisonstart)'] },
    { if: '!neu', t: ['[an der Spitze der Gesamtwertung bleibt|vorn in der Gesamtwertung liegt weiter|die Gesamtwertung führt weiter] {topn} mit {topp} seit Saisonstart', '{topn} [hält|behauptet] die Spitze der Gesamtwertung ({topp} seit Saisonstart)'] },
  ],
  clan_satz: [
    '[Stärkster Clan ist|Unter den Clans führt|Bester Clan bleibt|Bei den Clans liegt vorn|An der Spitze der Clanwertung steht] „{clan.name}“ ({clanp} im Schnitt)[ – <clan_zus>|].',
    '[Bei den Clans|In der Clanwertung|Unter den Teams|Im Vergleich der Clans] [hat|behält] „{clan.name}“ [die Nase vorn|den ersten Platz|die Führung] – {clanp} im Schnitt[, <clan_zus>|].',
    '„{clan.name}“ [ist|bleibt] [der stärkste Clan|die Nummer eins der Clans|Spitzenreiter unter den Clans] [mit|bei] {clanp} im Schnitt[; <clan_zus>|].',
    '[Mit|Bei] {clanp} im Schnitt [führt „{clan.name}“ die Clanwertung an|liegt „{clan.name}“ vorn unter den Clans|steht „{clan.name}“ an der Spitze der Clans][ – <clan_zus>|].',
  ],
  clan_zus: ['die Mitglieder ziehen an einem Strang', 'die anderen Clans müssen nachlegen', 'der Abstand zu den Verfolgern ist überschaubar', 'die Verfolger lauern',
    { if: 'clanPlus', t: ['gemeinsam handelt es sich offenbar besser', 'die Clankasse dürfte zufrieden sein', 'die Mitglieder teilen sich den Erfolg', 'ein Erfolg mit vielen Händen'] },
    { if: '!clanPlus', t: ['im Minus, aber noch vor allen anderen', 'ein schwacher Trost für die Mitglieder'] }],
  bat_satz: [
    { if: 'bat1', t: [
      '[Ein Battle wurde|Ein Duell wurde] <zeit> entschieden[?batWer:, [zuletzt gewann|den Sieg holte|siegreich war] {bat.zuletzt}].',
      '[Im Battle-Bereich|Bei den Battles|In den Duellen] [fiel|ging] <zeit> eine Entscheidung[?batWer: – zugunsten von {bat.zuletzt}].',
    ] },
    { if: '!bat1', t: [
      '{bat.n} Battles [wurden|sind] <zeit> entschieden[?batWer:, [zuletzt gewann|den letzten Sieg holte|zuletzt siegreich war] {bat.zuletzt}].',
      '[Bei den Battles|In den Duellen|Im Battle-Bereich] [fielen|gab es] <zeit> {bat.n} Entscheidungen[?batWer:; [zuletzt hatte {bat.zuletzt} die Nase vorn|den letzten Sieg holte {bat.zuletzt}]].',
      '{bat.n} [Duelle|Battles] [gingen|liefen] <zeit> zu Ende[?batWer: – [das letzte gewann|zuletzt siegte|den Schlusspunkt setzte] {bat.zuletzt}].',
    ] },
  ],
};

// ======================================================================== Turniere und Sonderereignisse
const TURNIER = {
  text: [
    '<teil_sieg> <teil_lauf> <teil_anm> <teil_finale>',
    '<teil_finale> <teil_sieg> <teil_lauf> <teil_anm>',
    '<teil_lauf> <teil_sieg> <teil_anm> <teil_finale>',
  ],
  teil_sieg: [{ if: 'sieg0', t: ['<sieg_satz@sieg0>[?sieg1: <sieg_satz2@sieg1>]'] }, { if: '!sieg0', t: [''] }],
  teil_lauf: [{ if: 'lauf', t: ['<lauf_satz>'] }, { if: '!lauf', t: [''] }],
  teil_anm: [{ if: 'anm', t: ['<anm_satz>'] }, { if: '!anm', t: [''] }],
  teil_finale: [{ if: 'fin', t: ['<fin_satz>'] }, { if: 'finSieg & !fin', t: ['<finsieg_satz>'] }, { if: '!fin & !finSieg', t: [''] }],
  sieg_satz: [
    '[Das Sonderturnier|Der Wettbewerb|Das Turnier] „{x.turnier}“ ({x.modus}) ist entschieden: {x.name} [setzte sich[?x.zweiter: im Finale gegen {x.zweiter}] durch|gewann[?x.zweiter: das Finale gegen {x.zweiter}][?!x.zweiter: am Ende]|behielt[?x.zweiter: im Finale gegen {x.zweiter}] die Oberhand].',
    '{x.name} [gewinnt das Sonderturnier|holt sich den Sieg im Sonderturnier|entscheidet das Sonderturnier] „{x.turnier}“ ({x.modus})[?x.zweiter: – im Finale [hatte {x.zweiter} das Nachsehen|musste sich {x.zweiter} geschlagen geben|blieb {x.zweiter} nur Platz zwei]].',
    '[Sieg im Modus {x.modus}|Pokal vergeben|Entscheidung gefallen]: „{x.turnier}“ geht an {x.name}[?x.zweiter:, [Finalgegner|unterlegen im Finale|auf Platz zwei] war {x.zweiter}].',
    '[Am Ende jubelte|Den Pokal holte|Ganz oben stand] {x.name}: „{x.turnier}“ ({x.modus}) [ist vergeben|ist entschieden|ist vorbei][?x.zweiter:, im Finale [unterlag|verlor] {x.zweiter}].',
  ],
  sieg_satz2: [
    '[Auch|Ebenfalls entschieden:|Daneben] „{x.turnier}“ – [hier siegte|dort gewann|den Pokal holte] {x.name}[?x.zweiter: vor {x.zweiter}].',
    '[Im zweiten Sonderturnier|Im Wettbewerb] „{x.turnier}“ [lag|stand] {x.name} [am Ende vorn|ganz oben][?x.zweiter: vor {x.zweiter}].',
  ],
  runde_nom: ['{runde|nom}'],
  lauf_satz: [
    '[Im Sonderturnier|Im Turnier|Im Wettbewerb] „{lauf.turnier}“ ({lauf.modus}) läuft {runde|nom}[?offen: mit {lauf.offen} offenen Paarungen][?offen1: mit einer offenen Paarung].[?blurb: {lauf.blurb}]',
    '„{lauf.turnier}“ ({lauf.modus}) [ist|steckt] [mittendrin|jetzt|gerade] {rundeIm}[?offen:; {lauf.offen} Paarungen [stehen noch aus|sind noch offen|warten auf die Entscheidung]][?offen1:; eine Paarung ist noch offen].',
    '[Weiter geht es|Spannung herrscht|Es geht zur Sache] {rundeIm} [von|im Turnier] „{lauf.turnier}“[?teiln: mit {lauf.teilnehmer} Teilnehmern|][?offen: – {lauf.offen} Paarungen sind noch nicht entschieden][?offen1: – eine Paarung ist noch offen].',
  ],
  anm_satz: [
    '[Angekündigt|Neu im Kalender|Demnächst]: „{anm.turnier}“ ({anm.modus}) – {anm.belegt} von {anm.plaetze} Plätzen {anm.belegt|num:ist:sind} vergeben, die Anmeldung läuft unter „Battles“.',
    '[Für|Zum] „{anm.turnier}“ ({anm.modus}) [läuft die Anmeldung|kann man sich anmelden|sind die Listen offen]: {anm.belegt} von {anm.plaetze} Plätzen {anm.belegt|num:ist:sind} [belegt|schon weg|vergeben][?voll: – das Feld ist fast voll|][?leer: – es gibt noch reichlich Platz|].',
    '[Wer mitspielen will|Wer dabei sein will|Wer noch einsteigen will], findet unter „Battles“ [das nächste Sonderturnier|den nächsten Wettbewerb]: „{anm.turnier}“ ({anm.modus}), {anm.belegt} von {anm.plaetze} Plätzen [vergeben|belegt].',
  ],
  tage: [{ if: 'rest1', t: ['noch ein Tag'] }, { if: '!rest1', t: ['noch {fin.restTage} Tage'] }],
  fin_satz: [
    { if: 'finEins', t: [
      '[Saisonfinale-Woche|In der Finalwoche der Saison|Im Saisonfinale]: Vorn liegt {fin.erster.name} mit {f1p}[?finZwei:, dahinter {fin.zweiter.name} ({f2p})]; <tage> bis zum Saisonende.',
      '<tage> bis zum Saisonende – [in der Finalwoche|im Saisonfinale|in der Wertung der Finalwoche] [führt {fin.erster.name}|liegt {fin.erster.name} vorn|hat {fin.erster.name} die Nase vorn] ({f1p})[?finZwei:, {fin.zweiter.name} ({f2p}) folgt].',
      '[Die Finalwoche läuft|Das Saisonfinale läuft|Endspurt der Saison]: {fin.erster.name} [führt|liegt vorn] mit {f1p}[?finZwei: vor {fin.zweiter.name} ({f2p})], und [es bleibt|es sind] <tage> bis zum Schluss.',
    ] },
    { if: '!finEins', t: [
      '[Die Saisonfinale-Woche läuft|Das Saisonfinale läuft|Die Finalwoche hat begonnen|Die letzte Woche der Saison läuft] – [noch hat niemand genug Trades für die Wertung|in der Wertung steht noch niemand|für die Wertung fehlen allen noch Trades|die Wertung ist noch leer]; <tage> bis zum Saisonende[, <fin_zus>|].',
      '<tage> bis zum Saisonende, aber [noch niemand|bisher niemand|noch kein Spieler] [hat genug Trades für die Wertung der Finalwoche|steht in der Wertung der Finalwoche|erfüllt die Mindestzahl an Trades für die Finalwoche][ – <fin_zus>|].',
      '[Wer in der Finalwoche gewertet werden will|Für einen Platz in der Wertung der Finalwoche|Für die Wertung des Saisonfinales], [braucht genug Trades|muss handeln|muss die Mindestzahl an Trades schaffen] – [bisher schafft das niemand|bislang steht dort kein Name|noch ist die Liste leer]; <tage> bis zum Saisonende.',
    ] },
  ],
  fin_zus: ['die Uhr läuft', 'wer mitspielen will, muss handeln', 'das Podest ist noch frei', 'die Plätze auf dem Podest sind zu haben', 'noch ist alles offen'],
  finsieg_satz: [
    'Die Finalwoche der Saison {fs.saison} [gewann|entschied] {fs.erster.name} mit {fsp}[?fsWeitere:; [aufs Podest kamen außerdem|mit auf dem Podest standen|ebenfalls auf dem Podest:] {fsWeitere}].',
    '[Saisonfinale {fs.saison} entschieden|Die Saison {fs.saison} ist abgepfiffen|Das Finale der Saison {fs.saison} ist vorbei]: {fs.erster.name} [holt sich die Finalwoche|siegt in der Finalwoche|gewinnt die Finalwoche] mit {fsp}[?fsWeitere: vor {fsWeitere}].',
    '[Ganz oben auf dem Podest der Finalwoche der Saison {fs.saison}|Sieger der Finalwoche der Saison {fs.saison}]: {fs.erster.name} ({fsp})[?fsWeitere:, dahinter {fsWeitere}].',
  ],
};

/** Spielername mit Kennzeichen „Rivale“ (Computerfigur) */
const wer = (r) => (r ? `${r.name}${r.rivale ? ' (Rivale)' : ''}` : '');
/** Name mit Prozentzahl in einer Klammer: „Rita (Rivale, +2,79 %)“ bzw. „Jule (+4,64 %)“ */
const werK = (r) => (r ? `${r.name} (${r.rivale ? 'Rivale, ' : ''}${sp(r.pct)})` : '');

export const RUBRIKEN = {
  /**
   * Daten: {woche, meldungen[Titel], beschluesse[{titel, angenommen, ja?, vorlage?, inKraft?, grund?, spielerJa?, spielerStimmen?}],
   *   laufend[{titel, stufe, vorlage?}], regierungschef?, minister[{name, amt}], koalition[{name, short, sitze?}],
   *   opposition?: {name, short, sitze}, gesamt (Sitze im Parlament)}
   */
  'pressPaper.politik': {
    llm: 'pressPaper', label: 'Zeitung: Politik (Parlament, Regierung)', len: [70, 700],
    check: { facts },
    vars(d) {
      const bs = (d.beschluesse ?? []).map(beschluss);
      const lf = (d.laufend ?? []).filter((x) => x?.titel);
      const min = (d.minister ?? []).filter((m) => m?.name);
      const ms = (d.meldungen ?? []).filter(Boolean);
      const koa = (d.koalition ?? []).filter((p) => p?.short || p?.name);
      const sitzeReg = koa.reduce((a, p) => a + (Number(p.sitze) || 0), 0);
      const sitzeDa = koa.length > 0 && koa.every((p) => Number(p.sitze) > 0);
      const op = d.opposition?.short || d.opposition?.name ? d.opposition : null;
      return {
        b0: bs[0] ?? null, b1: bs[1] ?? null, lf: !!lf[0], lf0: lf[0] ?? null, lf1: lf[1] ?? null,
        m0: ms[0] ?? null, m1: bs.length || lf.length > 1 ? null : ms[1] ?? null,
        chef: d.regierungschef || null, min: min.length > 0, minListe: liste(min.map((m) => `${m.name} (${m.amt})`)),
        // Verben nach der Zahl der Minister und der laufenden Vorlagen („sitzt Reinhold62“, „im Verfahren ist „X““)
        sitzen: min.length === 1 ? 'sitzt' : 'sitzen', posten: min.length === 1 ? 'einen Ministerposten hat' : 'Ministerposten haben',
        sind: lf[1] ? 'sind' : 'ist', stehen: lf[1] ? 'stehen' : 'steht', werden: lf[1] ? 'werden' : 'wird', stecken: lf[1] ? 'stecken' : 'steckt', liegen: lf[1] ? 'liegen' : 'liegt',
        pers: !!(d.regierungschef || min.length),
        koa: koa.length > 0, koa2: koa.length > 1 && sitzeDa, koa1: koa.length === 1 && sitzeDa, koaOhne: koa.length > 0 && !sitzeDa, kd: koa.length > 1,
        kl: pListe(koa), sitzeReg, sitzeDa, gesamt: Number(d.gesamt) || 200,
        op: op && Number(op.sitze) > 0 ? parteiNomen(op) : null, opSitze: Number(op?.sitze) || 0,
      };
    },
    rules: POLITIK,
    beispiel(i) {
      const d = wuerfel(i, 'pol');
      const name = () => d.one([`${d.one(VORNAMEN_W)} ${d.one(NACHNAMEN)}`, `${d.one(VORNAMEN_M)} ${d.one(NACHNAMEN)}`, d.one(VORNAMEN_W), `${d.one(VORNAMEN_M)}${d.int(1, 99)}`]);
      const ts = d.some(TITEL, 5);
      const grund = (an) => (an ? `in Kraft ab Handelstag ${d.int(5, 300)}` : d.one(['im Parlament abgelehnt', 'Einspruch der Länderkammer', 'vom Verfassungsgericht für verfassungswidrig erklärt', 'gegenstandslos – ein gleichartiges Gesetz gilt bereits']));
      const nb = d.one([0, 1, 1, 1, 2]);
      const beschluesse = Array.from({ length: nb }, (_, k) => {
        const an = d.chance(0.65);
        const g = grund(an);
        const st = d.chance(0.5) ? d.int(2, 40) : 0;
        return { titel: ts[k], angenommen: an, ...(an || /Parlament/.test(g) || d.chance(0.5) ? { ja: an ? d.int(51, 88) : d.int(18, 49) } : {}), ...(d.chance(0.35) ? { vorlage: name() } : {}),
          ...(an ? { inKraft: Number(/(\d+)/.exec(g)[1]) } : {}), grund: g, ...(st ? { spielerStimmen: st, spielerJa: d.int(0, st) } : {}) };
      });
      const laufend = Array.from({ length: d.one([0, 1, 1, 2]) }, (_, k) => ({ titel: ts[2 + k], stufe: d.one(STUFEN), ...(d.chance(0.25) ? { vorlage: name() } : {}) }));
      const ps = d.some(NPC_PARTIES, d.int(1, 3));
      const rest = NPC_PARTIES.filter((p) => !ps.includes(p));
      const mitSitzen = d.chance(0.85);
      const gesamtReg = d.int(101, 138);
      const anteile = ps.map(() => d.int(2, 6));
      const summe = anteile.reduce((x, y) => x + y, 0);
      const koalition = d.chance(0.9) ? ps.map((p, j) => ({ name: p.name, short: p.short, ...(mitSitzen ? { sitze: Math.max(12, Math.round(gesamtReg * anteile[j] / summe)) } : {}) })) : [];
      const o = d.one(rest);
      const meldungen = d.chance(0.4) ? d.some([`Parlament beschließt: ${ts[0]} (${d.int(51, 80)} % Ja)`, `Finanzministerium legt Haushaltsentwurf vor`, `Regierung kündigt Entlastungspaket an`,
        `Ratingagentur Meridian bestätigt die Note für Wiborien`, `Wahlkampf: Umfragen sehen knappes Rennen`, `Regierung beruft neuen Sonderbeauftragten für Energie`], d.int(1, 2)) : [];
      const out = { woche: d.chance(0.3), meldungen, beschluesse, laufend, regierungschef: d.chance(0.5) ? name() : null,
        minister: d.chance(0.4) ? d.some(AEMTER, d.int(1, 2)).map((amt) => ({ name: name(), amt })) : [], koalition,
        opposition: koalition.length && d.chance(0.6) ? { name: o.name, short: o.short, sitze: d.int(20, 60) } : null, gesamt: 200 };
      // ohne jeden Inhalt nimmt press.js den ruhigen Tag (pressPaper.ruhig)
      if (!beschluesse.length && !laufend.length && !meldungen.length && !out.regierungschef && !out.minister.length) out.laufend = [{ titel: ts[3], stufe: d.one(STUFEN) }];
      return out;
    },
  },

  /**
   * Daten: {woche, sieger[{name, rivale, pct}] (bis zu 3, nur mit Plus), spitze: {name, rivale, pct, neu}, clan?: {name, pct},
   *   battles?: {n, zuletzt?}}
   */
  'pressPaper.parkett': {
    llm: 'pressPaper', label: 'Zeitung: Vom Parkett (Spieler)', len: [60, 600],
    check: { facts },
    vars(d) {
      const s = (d.sieger ?? []).filter((x) => x?.name);
      const top = d.spitze ?? null;
      const bat = d.battles && Number(d.battles.n) > 0 ? d.battles : null;
      return {
        tag: s.length > 0, s1: !!s[1], s2: !!s[2], s0n: wer(s[0]), s0k: werK(s[0]), s1k: werK(s[1]), s2k: werK(s[2]), s0p: s[0] ? sp(s[0].pct) : '', s1n: wer(s[1]), s1p: s[1] ? sp(s[1].pct) : '', s2n: wer(s[2]), s2p: s[2] ? sp(s[2].pct) : '',
        topn: wer(top), topp: top ? sp(top.pct) : '', neu: !!top?.neu, doppel: !!(s[0] && top && s[0].name === top.name),
        clan: d.clan?.name ? d.clan : null, clanp: d.clan ? sp(d.clan.pct) : '', clanPlus: Number(d.clan?.pct) > 0, folgen: s[2] ? 'folgen' : 'folgt', bat, bat1: bat?.n === 1, batWer: !!bat?.zuletzt,
      };
    },
    rules: PARKETT,
    beispiel(i) {
      const d = wuerfel(i, 'park');
      const one = () => (d.chance(0.25) ? { name: d.one(RIVALEN), rivale: true } : { name: spieler(d), rivale: false });
      const ns = [one(), one(), one(), one()];
      const k = d.one([0, 1, 2, 3, 3]);
      const p0 = d.num(0.3, 9);
      const sieger = ns.slice(0, k).map((x, j) => ({ ...x, pct: Math.max(0.01, Math.round((p0 - j * d.num(0.05, 1.5)) * 100) / 100) }));
      const top = k && d.chance(0.3) ? ns[0] : ns[3];
      const woche = d.chance(0.35);
      return { woche, sieger, spitze: { ...top, pct: d.num(-8, 60), neu: d.chance(0.3) }, clan: d.chance(0.6) ? { name: d.one(CLANS), pct: d.num(-5, 25) } : null,
        battles: woche && d.chance(0.7) ? { n: d.int(1, 14), ...(d.chance(0.85) ? { zuletzt: spieler(d) } : {}) } : null };
    },
  },

  /**
   * Daten: {sieger[{turnier, modus, name, zweiter?}], laufend?: {turnier, modus, runde, offen, teilnehmer, blurb?},
   *   angekuendigt?: {turnier, modus, belegt, plaetze}, finale?: {erster?: {name, pct}, zweiter?: {name, pct}, restTage},
   *   finalSieger?: {saison, erster: {name, pct}, weitere[Namen]}}
   */
  'pressPaper.turniere': {
    llm: 'pressPaper', label: 'Zeitung: Turniere und Sonderereignisse', len: [50, 700],
    check: { facts },
    vars(d) {
      const s = (d.sieger ?? []).filter((x) => x?.turnier && x?.name);
      const l = d.laufend?.turnier ? d.laufend : null;
      const rf = /^Runde/.test(String(l?.runde ?? ''));
      const runde = l ? nomen(rf ? 'f' : 'n', String(l.runde || 'Runde')) : null;
      const a = d.angekuendigt?.turnier ? d.angekuendigt : null;
      const f = d.finale ?? null;
      const fs = d.finalSieger?.erster ? d.finalSieger : null;
      return {
        sieg0: s[0] ?? null, sieg1: s[1] ?? null, lauf: l, runde, rundeIm: l ? `${rf ? 'in der' : 'im'} ${l.runde || 'Runde'}` : '', offen: (l?.offen ?? 0) > 1, offen1: l?.offen === 1, teiln: (l?.teilnehmer ?? 0) > 1, blurb: !!l?.blurb,
        anm: a, voll: a ? a.belegt >= a.plaetze - 1 : false, leer: a ? a.belegt * 2 < a.plaetze : false,
        fin: f, finEins: !!f?.erster, finZwei: !!f?.zweiter, f1p: f?.erster ? sp(f.erster.pct) : '', f2p: f?.zweiter ? sp(f.zweiter.pct) : '',
        rest1: f?.restTage === 1,
        finSieg: fs, fs, fsp: fs ? sp(fs.erster.pct) : '', fsWeitere: fs?.weitere?.length ? liste(fs.weitere) : null,
      };
    },
    rules: TURNIER,
    beispiel(i) {
      const d = wuerfel(i, 'turn');
      const ts = d.some(TURNIERE, 3);
      const k = d.one([0, 0, 1, 1, 2]);
      const sieger = Array.from({ length: k }, (_, j) => ({ turnier: ts[j], modus: modusVon(d, ts[j]), name: spieler(d), ...(d.chance(0.8) ? { zweiter: spieler(d) } : {}) }));
      const lauf = d.chance(0.45) ? { turnier: ts[2], modus: modusVon(d, ts[2]), runde: d.one(['Finale', 'Halbfinale', 'Viertelfinale', 'Achtelfinale', 'Runde 1']), offen: d.int(0, 6), teilnehmer: d.one([4, 8, 16]),
        ...(d.chance(0.5) ? { blurb: d.one(['Gehandelt werden nur die kleinen Werte – hier zählt der Blick in die zweite Reihe.', 'Keine Turbos, keine Optionsscheine, keine Leerverkäufe – nur echte Aktien.', 'Jede Seite bekommt eine Branche zugelost – Branche gegen Branche.']) } : {}) } : null;
      const plaetze = d.one([4, 8, 16]);
      const anm = d.chance(0.45) ? (() => { const t = d.one(TURNIERE); return { turnier: t, modus: modusVon(d, t), belegt: d.int(0, plaetze), plaetze }; })() : null;
      const fin = d.chance(0.3) ? { ...(d.chance(0.85) ? { erster: { name: spieler(d), pct: d.num(-3, 25) } } : {}), restTage: d.int(1, 7) } : null;
      if (fin?.erster && d.chance(0.7)) fin.zweiter = { name: spieler(d), pct: Math.round((fin.erster.pct - d.num(0.1, 5)) * 100) / 100 };
      const fsg = !fin && d.chance(0.25) ? { saison: d.int(1, 12), erster: { name: spieler(d), pct: d.num(1, 40) }, weitere: Array.from({ length: d.int(0, 2) }, () => spieler(d)) } : null;
      const out = { sieger, laufend: lauf, angekuendigt: anm, finale: fin, finalSieger: fsg };
      // ohne Inhalt gibt es keinen Abschnitt (specialevents.js liefert dann null)
      if (!sieger.length && !lauf && !anm && !fin && !fsg) out.angekuendigt = { turnier: ts[0], modus: modusVon(d, ts[0]), belegt: d.int(0, 4), plaetze: 8 };
      return out;
    },
  },
};
