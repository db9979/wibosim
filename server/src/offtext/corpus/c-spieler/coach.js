// Gebiet C – Börsencoach: Tagesnotiz in vier Tonlagen und die Rahmentexte des Hilfe-Chats (Antwort aus den Hilfetexten,
// ehrliche Absage mit nächstliegenden Themen). Die Fakten (Zahlen, Hinweise, Auszüge) kommen fertig aus coach.js.
//
// Tonlagen der Tagesnotiz (ton): aufmunternd (Verluste, Einsteiger), nuechtern (Normalfall), warnend (wichtiger
// Warnhinweis), lobend (gute Bilanz ohne Warnung).
import { dice, FIRMEN } from './beispiele.js';
import { hilfeIndex, auszug } from './hilfe.js';
import { textIssue } from '../../check.js';
import { amtForm } from '../../de.js';
/** Hilfestellen für die Beispiele des Hilfe-Chats (ohne Auszüge, die schon allein die Prüfung reißen) */
let HILFE_OK = null;

const J = (x) => JSON.stringify(x);
const eurT = (x) => `${Math.round(x).toLocaleString('de-DE')} €`;
const pT = (x, d = 1) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })} %`;

const NOTIZ = {
  // ---- Einstieg je Tonlage
  hallo: [
    { if: 'ton_aufmunternd', t: ['Kopf hoch', 'Nicht entmutigen lassen', 'Durchatmen', 'Ruhig bleiben', 'Schritt für Schritt', 'Kein Grund zur Eile'] },
    { if: 'ton_nuechtern', t: ['Kurzer Überblick', 'Der Stand der Dinge', 'Zur Lage', 'Ein nüchterner Blick', 'Kurz zusammengefasst', 'Die Zahlen des Tages'] },
    { if: 'ton_warnend', t: ['Achtung', 'Bitte genau hinsehen', 'Ein ernstes Wort', 'Vorsicht', 'Hier ist Wachsamkeit gefragt', 'Kurz innehalten'] },
    { if: 'ton_lobend', t: ['Stark', 'Gute Arbeit', 'Respekt', 'Das läuft', 'Saubere Bilanz', 'Weiter so'] },
  ],
  tagwort: ['Handelstag {tag}', 'Tag {tag} der Saison', 'Am Handelstag {tag}', 'Stand Handelstag {tag}'],
  steht: ['steht bei', 'liegt bei', 'kommt auf', 'beträgt', 'summiert sich auf'],
  depot: ['Dein Depot', 'Dein Depotwert', 'Dein Gesamtwert', 'Dein Vermögen im Spiel'],
  seit: ['seit Saisonstart', 'seit Beginn der Saison', 'in dieser Saison', 'auf Saisonsicht'],
  heutewort: ['heute', 'im heutigen Handel', 'an diesem Tag', 'seit dem letzten Schluss'],
  satz1: [
    '<hallo>: <tagwort> – <depot> <steht> {equityT} ({retT} <seit>, <heutewort> {heuteT}).',
    '<tagwort>, <hallo2>: <depot> <steht> {equityT}, das sind {retT} <seit> und {heuteT} <heutewort>.',
    '<hallo> – <depot> <steht> {equityT}: {retT} <seit>, <heutewort> {heuteT} (<tagwort2>).',
  ],
  groesste: ['Größte Position ist', 'Am schwersten wiegt', 'Den größten Anteil hat', 'Vorn im Depot steht', 'Das größte Gewicht trägt'],
  satz2: ['<groesste> {top.name} mit {top.anteilT}[ des Depots| deines Depots|].', '{top.name} macht {top.anteilT} [deines Depots|des Depots|deines Vermögens] aus[, die größte Position|, mehr als jede andere Position|].', '[Mit|Bei] {top.anteilT} [ist|bleibt] {top.name} [deine größte Position|das Schwergewicht im Depot|dein größter Einzelwert][ – gut zu wissen, falls dort etwas passiert|].'],
  // ---- Hinweis je Tonlage
  hinweis: [
    { if: 'hinweis', t: ['<hw_{ton}>: {hinweis}[ – <hz_{ton}>|].', '<hw_{ton}> – {hinweis}[; <hz_{ton}>|].', '{hinweis}: <hk_{ton}>[, <hz_{ton}>|].'] },
    { if: '!hinweis', t: ['<nix>[, <nixZus>|][; <schluss_{ton}>|].', '<nix>[ – <schluss_{ton}>|][, <nixZus>|].'] },
  ],
  hw_warnend: ['Dringend im Blick behalten', 'Bitte zuerst ansehen', 'Das hat Vorrang', 'Darum solltest du dich kümmern', 'Der wichtigste Warnhinweis', 'Mein dringendster Hinweis', 'Das größte Risiko gerade', 'Bevor du weiterhandelst', 'Oben auf der Liste'],
  hw_aufmunternd: ['Ein kleiner nächster Schritt', 'Ein guter Ansatzpunkt', 'Ein Punkt zum Anfangen', 'Was jetzt hilft', 'Ohne Hektik, nur ein Punkt', 'Statt alles auf einmal zu ändern, ein Punkt', 'Für den Anfang reicht ein Thema', 'Ein Schritt, der sich lohnt', 'Ganz in Ruhe angehen'],
  hw_nuechtern: ['Im Blick behalten', 'Zum Beobachten', 'Ein Punkt für morgen', 'Notiert', 'Der wichtigste Hinweis', 'Was mir auffällt', 'Mein Hinweis für heute', 'Auf meiner Liste', 'Einziger offener Punkt'],
  hw_lobend: ['Trotzdem im Blick behalten', 'Nicht vergessen', 'Ein kleiner Punkt bleibt', 'Damit es so bleibt', 'Für die nächsten Tage', 'Als Feinschliff', 'Bei aller Freude', 'Eine Kleinigkeit noch', 'Fürs Protokoll'],
  hk_warnend: ['darum geht es heute zuerst', 'das verdient deine volle Aufmerksamkeit', 'hier ist das Risiko am größten', 'das solltest du nicht liegen lassen', 'das ist mein dringendster Punkt'],
  hk_aufmunternd: ['ein guter Punkt zum Anfangen', 'damit fängst du am besten an', 'ein überschaubarer nächster Schritt', 'das lässt sich in Ruhe angehen', 'ein Thema, das sich lohnt'],
  hk_nuechtern: ['das behalte ich im Blick', 'der wichtigste Punkt heute', 'das steht auf meiner Liste', 'mehr fällt mir gerade nicht auf', 'ein Punkt zum Beobachten'],
  hk_lobend: ['der einzige Haken an einer guten Bilanz', 'ein Feinschliff für die nächsten Tage', 'das bleibt trotzdem zu tun', 'eine Kleinigkeit neben dem Lob', 'damit es so weiterläuft'],
  hz_warnend: ['schau dir die Erklärung an', 'lies die Erklärung dazu', 'ein Klick auf „Erklären“ hilft', 'die Risikoübersicht zeigt die Details', 'je früher, desto besser', 'prüf das am besten noch heute'],
  hz_aufmunternd: ['der Rest kann warten', 'mehr braucht es heute nicht', 'die Erklärung hilft beim Einordnen', 'jeder kleine Schritt zählt', 'so wächst die Routine', 'ganz ohne Druck'],
  hz_nuechtern: ['die Erklärung zeigt die Einzelheiten', 'mehr ist heute nicht zu tun', 'ein Blick in die Risikoübersicht reicht', 'sonst wirkt das Depot geordnet', 'die Details stehen unter „Erklären“', 'mehr nicht'],
  hz_lobend: ['dann bleibt die Bilanz sauber', 'sonst läuft alles rund', 'mehr gibt es nicht zu bemängeln', 'der Rest ist im grünen Bereich', 'die Erklärung zeigt die Details', 'dann passt alles'],
  nix: ['Auffällige Risiken sehe ich gerade nicht', 'Ernste Risiken fallen mir gerade nicht auf', 'Im Moment sehe ich nichts Auffälliges', 'Aktuell gibt es keinen Warnhinweis', 'Die Risikoübersicht ist heute leer', 'Mir fällt heute kein Warnsignal auf', 'Es gibt heute keinen Punkt, der drängt', 'Gerade steht kein Hinweis auf meiner Liste', 'Kein Warnhinweis für heute', 'Nichts, was ich heute anmahnen müsste'],
  nixZus: ['weder bei der Streuung noch bei den Stopps', 'auch die Gebühren halten sich im Rahmen', 'die Gewichte im Depot passen', 'auch beim Hebel ist alles ruhig', 'die Streuung sieht ordentlich aus', 'die Positionen sind vernünftig verteilt', 'auch bei Margin und Krediten nicht'],
  schluss_aufmunternd: ['Verluste gehören zum Lernen dazu', 'jeder Profi hat so angefangen', 'morgen ist ein neuer Handelstag', 'Geduld zahlt sich aus', 'ein schwacher Tag ist noch keine schwache Saison', 'aus ruhigen Tagen lernt man am meisten', 'Schritt für Schritt geht es voran'],
  schluss_nuechtern: ['der Plan kann bleiben', 'Routine reicht heute', 'die Streuung passt', 'kein Handlungsbedarf', 'ein ruhiger Blick genügt', 'alles im Rahmen', 'der Kurs stimmt'],
  schluss_warnend: ['bleib trotzdem aufmerksam', 'prüf trotzdem deine Stopps', 'Vorsicht schadet nie', 'wachsam bleiben lohnt sich trotzdem', 'ein zweiter Blick schadet nicht'],
  schluss_lobend: ['genieß den Lauf', 'die Bilanz spricht für dich', 'so darf es weitergehen', 'bleib bei deiner Linie', 'die Arbeit zahlt sich aus', 'das ist ein sauberes Depot', 'weiter mit ruhiger Hand'],
  // ---- leeres Depot
  leer: [
    '<hallo>: <tagwort> – dein Depot besteht aus {cashT} Bargeld[, noch ohne Positionen|, investiert ist noch nichts|, alles liegt noch auf dem Konto]; <leerTipp>[, <leerZus>|].',
    '<tagwort>: {cashT} Bargeld, [noch keine Aktien|keine offenen Positionen|nichts investiert|noch kein einziger Wert im Depot] – <hallo2>; <leerTipp>[, <leerZus>|].',
    '<hallo>: [mit|bei] {cashT} Bargeld und [noch keiner Position|leerem Depot|noch leerer Positionsliste] [an|zum Stand von] <tagwort2> [lohnt ein ruhiger Start|bleibt Zeit für einen ruhigen Anfang] – <leerTipp>[, <leerZus>|].',
  ],
  leerTipp: ['ein guter Anfang ist eine kleine erste Order', 'ein sinnvoller erster Schritt wäre eine kleine Position, um das Orderticket kennenzulernen', 'mein Vorschlag ist ein Blick auf Gebühren und Orderticket', 'für einen Einstieg ohne Druck reicht erst einmal eine Watchlist mit ein paar Firmen', 'fang klein an, damit Gebühren nicht zu sehr ins Gewicht fallen', 'lies vorher das Kapitel zum Handeln im Handbuch', 'leg dir eine Watchlist mit drei, vier Firmen an', 'probier eine Limit-Order, dann bestimmst du den Preis', 'schau dir zuerst die Branchenübersicht an', 'ein Blick in den Ereigniskalender zeigt, was ansteht'],
  leerZus: ['gern mit Limit', 'ganz ohne Eile', 'bevor größere Beträge fließen', 'Zeit hast du genug', 'die Saison ist lang', 'so lernst du die Abläufe kennen', 'Fehler sind am Anfang billig'],
  text: [
    { if: 'leer', t: '<leer>[?hinweis: <hinweis>]' },
    { if: '!leer', t: ['<satz1>[?top: <satz2>] <hinweis>', '<satz1> <hinweis>[?top: <satz2>]'] },
  ],
};

export const COACH = {
  /**
   * Tagesnotiz des Coaches. Daten: {tag, ton, leer, cashT, equityT, retT, heuteT, top: {name, anteilT}|null,
   * hinweis: Titel des wichtigsten Hinweises|null}
   */
  'coach.notiz': {
    label: 'Börsencoach: Tagesnotiz', llm: 'coach', len: [60, 600],
    check: { facts: (d) => J(d) },
    vars: (d) => ({ [`ton_${d.ton}`]: true, top: d.top ?? null, hinweis: d.hinweis ?? null, ton: d.ton }),
    rules: {
      ...NOTIZ,
      hallo2: [{ if: 'ton_aufmunternd', t: ['kein Grund zur Sorge', 'ganz ruhig', 'nicht entmutigen lassen'] }, { if: 'ton_nuechtern', t: ['kurz zur Lage', 'der Überblick', 'die Zahlen'] }, { if: 'ton_warnend', t: ['bitte genau hinsehen', 'Vorsicht', 'ein ernstes Wort'] }, { if: 'ton_lobend', t: ['starke Leistung', 'gute Arbeit', 'Respekt'] }],
      tagwort2: ['Handelstag {tag}', 'Tag {tag} der Saison'],
    },
    beispiel(i) {
      const d = dice(i, 'notiz');
      const leer = d.r() < 0.2; const ret = d.num(-15, 20); const f = d.one(FIRMEN);
      const ton = leer ? 'aufmunternd' : d.one(['aufmunternd', 'nuechtern', 'warnend', 'lobend']);
      return { tag: d.int(1, 200), ton, leer, cashT: eurT(d.int(1000, 50000)), equityT: eurT(d.int(30000, 250000)), retT: pT(ret), heuteT: pT(d.num(-4, 4)),
        top: d.r() < 0.8 ? { name: f.name, anteilT: `${d.int(8, 70)} %` } : null,
        hinweis: d.r() < 0.75 ? d.one([`Klumpenrisiko bei ${f.name}`, 'Hebelprodukte im Depot', 'Viele kleine Orders kosten Gebühren', 'Kein Stopp für große Positionen', 'Leerverkauf mit hoher Margin-Auslastung', `Branche ${f.branche} übergewichtet`]) : null };
    },
  },

  /**
   * Hilfe-Chat: Antwort aus den Hilfetexten. Daten: {titel, link, kern (2–4 Sätze aus der Hilfe), weitere: [Titel],
   * zustand: {art: margin|orders|stufe|depot, …}|null}
   */
  'coachHilfe.antwort': {
    label: 'Hilfe-Chat: Antwort aus der Hilfe', llm: 'coachHilfe', len: [60, 1100],
    check: { facts: (d) => J(d) },
    vars: (d) => ({ kern: amtForm(d.kern), z: d.zustand ?? null, [`z_${d.zustand?.art ?? 'nix'}`]: true, mehr: (d.weitere ?? []).length > 0, w1: d.weitere?.[0] ?? '', w2: d.weitere?.[1] ?? null }),
    rules: {
      text: ['<einstieg>\n\n{kern}[?z:\n\n<zustand>]\n\n<verweis>'],
      einstieg: [
        '[Dazu steht in der Hilfe des Spiels|Die Spielhilfe sagt dazu|Kurz erklärt aus der Hilfe|Aus dem Handbuch und dem Glossar|Das Wichtigste dazu aus der Hilfe] unter „{titel}“:',
        '[Zu deiner Frage passt am besten|Am besten passt|Die passende Stelle in der Hilfe ist] „{titel}“, [das Wichtigste daraus|kurz zusammengefasst|in wenigen Sätzen|hier der Kern]:',
        '[Gute Frage|Das kommt oft|Das lässt sich klären|Das fragen viele|Dafür gibt es eine klare Antwort] – [die Hilfe erklärt es unter|nachzulesen unter|die Antwort steht unter|ausführlich steht es unter] „{titel}“:',
        '[Unter|Im Abschnitt|Beim Stichwort] „{titel}“ [erklärt die Spielhilfe|steht in der Hilfe|beschreibt das Spiel] [Folgendes|das Wesentliche|genau das]:',
      ],
      // Der Spielstand richtet sich nach der Frage, nicht nach dem gefundenen Hilfe-Abschnitt: kein Bezug auf {titel}
      zbezug: ['Passend zu deiner Frage', 'Zu deiner Frage dein eigener Stand', 'Mit Blick auf dein Konto', 'Dein eigener Stand dazu', 'Für dich konkret', 'Bei dir sieht das so aus', 'Zur Einordnung dein Stand', 'Was das bei dir betrifft'],
      zustand: [
        { if: 'z_margin', t: ['<zbezug>: [in deinem Depot|bei dir|für dein Depot] [liegt|steht] die Margin-Auslastung [gerade|aktuell|derzeit] bei {zustand.auslastungT}[?zustand.kaufkraftT:, die Kaufkraft bei {zustand.kaufkraftT}].', '<zbezug>: Margin-Auslastung {zustand.auslastungT}[?zustand.kaufkraftT:, Kaufkraft {zustand.kaufkraftT}][ – je höher die Auslastung, desto näher rückt ein Nachschuss|].'] },
        { if: 'z_orders', t: ['<zbezug>: [bei dir|in deinem Depot|aktuell] [sind|liegen] {zustand.offen} {zustand.offen|num:offene Order:offene Orders} und {zustand.bedingt} {zustand.bedingt|num:bedingte Order:bedingte Orders} (Stopps und ähnliche) [im Buch|aktiv|hinterlegt].', '<zbezug>: {zustand.offen} offene und {zustand.bedingt} bedingte Orders[ – sie findest du unter „Offene Orders“| – die Liste steht unter „Offene Orders“|].'] },
        { if: 'z_stufe', t: ['<zbezug>: [du bist|du stehst] [gerade|derzeit|aktuell] auf Stufe {zustand.stufe}[?zustand.xpT: mit {zustand.xpT}].', '<zbezug>: Stufe {zustand.stufe}[?zustand.xpT:, {zustand.xpT} gesammelt].'] },
        { if: 'z_depot', t: ['<zbezug>: [dein Depot|dein Hauptdepot] [steht|liegt] [gerade|derzeit|aktuell] bei {zustand.equityT}, davon {zustand.cashT} Bargeld[?zustand.posN:, verteilt auf {zustand.posN} {zustand.posN|num:Position:Positionen}].', '<zbezug>: {zustand.equityT} Depotwert, {zustand.cashT} Bargeld[?zustand.posN:, {zustand.posN} {zustand.posN|num:Position:Positionen}].'] },
      ],
      verweis: [
        '[Mehr zu „{titel}“|Ausführlich zu „{titel}“|Die ganze Erklärung zu „{titel}“|Weiterlesen zu „{titel}“]: {link}[?mehr:; [verwandt ist auch|siehe auch|passend dazu] „{w1}“[?w2: und „{w2}“]].',
        '[Den vollständigen Text zu „{titel}“ findest du unter|Nachzulesen ist „{titel}“ unter|Die Quelle für „{titel}“ ist] {link}[?mehr:; [ebenfalls hilfreich|auch interessant|verwandt] [?w2:sind „{w1}“ und „{w2}“][?!w2:ist „{w1}“]].',
        '[Wer tiefer einsteigen will|Für alles Weitere|Wenn du mehr wissen willst]: {link}, dort steht „{titel}“ [vollständig|ausführlich|mit allen Einzelheiten][?mehr:; [siehe auch|verwandt ist] „{w1}“[?w2: und „{w2}“]].',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'hilfe');
      const T = [['Stop-Loss', 'Ein Stop-Loss ruht unsichtbar, bis der Kurs den Auslösekurs erreicht. Dann wird eine Market-Order ausgelöst.'], ['Leerverkauf', 'Beim Leerverkauf verkaufst du Aktien, die du dir leihst. Fällt der Kurs, kaufst du günstiger zurück.'], ['Battle', 'In einem Battle trittst du mit einem eigenen Depot gegen einen anderen Spieler an. Es zählt die Rendite.'], ['Dividende', 'Firmen schütten einen Teil des Gewinns aus. Am Ex-Tag sinkt der Kurs um die Dividende.']];
      // Auszüge, die schon allein eine Prüfung reißen (echte Namen in Abo-Anleitungen, Formeln), fallen im Spiel auf die
      // feste Vorlage zurück; sie sagen über den Korpus nichts aus und werden hier übersprungen (einmal vorab gefiltert,
      // damit zwei Beispiele hintereinander nie auf dieselbe Stelle rutschen)
      const docs = (HILFE_OK ??= hilfeIndex().docs.filter((x) => !textIssue(auszug(x.title, x), { max: 900 })));
      const doc = docs[(i * 6007) % docs.length];
      const [titel, kern] = i % 10 !== 9 ? [doc.title, auszug(doc.title, doc)] : T[Math.floor(i / 10) % T.length];
      const art = d.one(['margin', 'orders', 'stufe', 'depot', null, null]);
      const z = art === 'margin' ? { art, auslastungT: `${d.int(0, 90)} %`, kaufkraftT: eurT(d.int(0, 80000)) } : art === 'orders' ? { art, offen: d.int(0, 6), bedingt: d.int(0, 4) } : art === 'stufe' ? { art, stufe: d.int(1, 40), xpT: `${d.int(100, 90000).toLocaleString('de-DE')} XP` } : art === 'depot' ? { art, equityT: eurT(d.int(20000, 200000)), cashT: eurT(d.int(0, 50000)), posN: d.int(0, 12) } : null;
      return { titel, link: d.one([`Glossar: ${titel}`, 'Handbuch, Kapitel „Handeln“']), kern, weitere: d.some(['Limit', 'Margin', 'Trailing-Stop', 'Ex-Tag', 'Elo'], d.int(0, 2)), zustand: z };
    },
  },

  /** Hilfe-Chat: nichts Passendes gefunden. Daten: {themen: [Titel]} – Text enthält immer „nichts Passendes“ */
  'coachHilfe.keinTreffer': {
    label: 'Hilfe-Chat: ehrliche Absage', llm: 'coachHilfe', len: [60, 500],
    check: { facts: (d) => J(d) },
    vars: (d) => ({ themen: (d.themen ?? []).map((t) => `„${t}“`) }),
    rules: {
      wo: ['in Handbuch und Glossar', 'in der Hilfe des Spiels', 'in der Spielhilfe', 'in Glossar, Handbuch und Bereichshilfen', 'in den Hilfetexten', 'in allen Hilfetexten', 'im Glossar und im Handbuch', 'in den Erklärungen des Spiels'],
      leider: ['Leider habe ich', 'Ehrlich gesagt habe ich', 'Ich habe', 'Offen gesagt habe ich', 'Bedauerlich, aber ich habe', 'Trotz Suche habe ich', 'Diesmal habe ich'],
      raten: ['und raten möchte ich nicht', 'und erfinden will ich nichts', 'und ausdenken möchte ich mir nichts', 'und Vermutungen helfen dir nicht', 'und spekulieren will ich nicht', 'und eine geratene Antwort wäre schlechter als keine', 'und ich bleibe lieber bei dem, was dort steht'],
      naechst: ['am nächsten liegen vielleicht', 'möglicherweise hilft dir', 'nah dran sind', 'vielleicht meinst du', 'eventuell passt', 'verwandt klingen', 'in die Richtung gehen', 'einen Versuch wert sind'],
      nochmal: ['frag gern mit einem dieser Begriffe noch einmal', 'formuliere die Frage gern mit einem Begriff aus dem Spiel', 'ein Begriff aus dem Spiel in der Frage hilft der Suche', 'schau sonst ins Handbuch', 'das Handbuch hat ein Inhaltsverzeichnis', 'ein Stichwort aus dem Glossar trifft meist besser', 'kürzere Fragen finden oft mehr'],
      text: [
        '<leider> dazu <wo> nichts Passendes gefunden, <raten>; <naechst> {themen|oder} – <nochmal>.',
        'Dazu steht <wo> nichts Passendes, <raten>; <naechst> {themen|oder}[ – <nochmal>|, <nochmal>].',
        '[Zu dieser Frage|Hierzu|Dafür] finde ich <wo> nichts Passendes – <naechst> {themen|oder}[; <nochmal>|].',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'kein');
      return { themen: d.some(['Stop-Loss', 'Leerverkauf', 'Gebühren beim Handeln', 'Hauptversammlung', 'Battle', 'Margin', 'Dividende', 'Saison', 'Elo', 'Abendhandel'], 3) };
    },
  },
};
