// Gebiet C – Börsencoach: Tagesnotiz in vier Tonlagen und die Rahmentexte des Hilfe-Chats (Antwort aus den Hilfetexten,
// ehrliche Absage mit nächstliegenden Themen). Die Fakten (Zahlen, Hinweise, Auszüge) kommen fertig aus coach.js.
//
// Tonlagen der Tagesnotiz (ton): aufmunternd (Verluste, Einsteiger), nuechtern (Normalfall), warnend (wichtiger
// Warnhinweis), lobend (gute Bilanz ohne Warnung).
import { dice, FIRMEN } from './beispiele.js';
import { hilfeIndex, auszug } from './hilfe.js';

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
    '<hallo>. <depot> <steht> {equityT} – {retT} <seit>, <heutewort> {heuteT} (<tagwort2>).',
  ],
  groesste: ['Größte Position ist', 'Am schwersten wiegt', 'Den größten Anteil hat', 'Vorn im Depot steht', 'Das größte Gewicht trägt'],
  satz2: ['<groesste> {top.name} mit {top.anteilT}[ des Depots| deines Depots|].', '{top.name} macht {top.anteilT} [deines Depots|des Depots|deines Vermögens] aus[, die größte Position|, mehr als jede andere Position|].', '[Mit|Bei] {top.anteilT} [ist|bleibt] {top.name} [deine größte Position|das Schwergewicht im Depot|dein größter Einzelwert][ – gut zu wissen, falls dort etwas passiert|].'],
  // ---- Hinweis je Tonlage
  hinweis: [
    { if: 'ton_warnend & hinweis', t: ['[Dringend im Blick behalten|Bitte zuerst ansehen|Das hat Vorrang|Darum solltest du dich kümmern]: {hinweis}.', '[Der wichtigste Warnhinweis|Mein dringendster Hinweis|Das größte Risiko gerade]: {hinweis} – [schau dir die Erklärung an|lies die Erklärung dazu|ein Klick auf „Erklären“ hilft].'] },
    { if: 'ton_aufmunternd & hinweis', t: ['[Ein kleiner nächster Schritt|Ein guter Ansatzpunkt|Ein Punkt zum Anfangen|Was jetzt hilft]: {hinweis}.', '[Statt alles auf einmal zu ändern|Ohne Hektik], [nimm dir einen Punkt vor|fang mit einem Punkt an]: {hinweis}.'] },
    { if: 'ton_nuechtern & hinweis', t: ['[Im Blick behalten|Zum Beobachten|Ein Punkt für morgen|Notiert]: {hinweis}.', '[Der wichtigste Hinweis|Was mir auffällt|Mein Hinweis für heute]: {hinweis}.'] },
    { if: 'ton_lobend & hinweis', t: ['[Trotzdem im Blick behalten|Nicht vergessen|Ein kleiner Punkt bleibt]: {hinweis}.', '[Damit es so bleibt|Für die nächsten Tage|Als Feinschliff]: {hinweis}.'] },
    { if: '!hinweis', t: ['[Auffällige Risiken sehe ich gerade nicht|Ernste Risiken fallen mir gerade nicht auf|Im Moment sehe ich nichts Auffälliges|Aktuell gibt es keinen Warnhinweis][, <schluss_{ton}>|].'] },
  ],
  schluss_aufmunternd: ['Verluste gehören zum Lernen dazu', 'jeder Profi hat so angefangen', 'morgen ist ein neuer Handelstag', 'Geduld zahlt sich aus'],
  schluss_nuechtern: ['der Plan kann bleiben', 'Routine reicht heute', 'die Streuung passt', 'kein Handlungsbedarf'],
  schluss_warnend: ['bleib trotzdem aufmerksam', 'prüf trotzdem deine Stopps', 'Vorsicht schadet nie'],
  schluss_lobend: ['genieß den Lauf', 'die Bilanz spricht für dich', 'so darf es weitergehen', 'bleib bei deiner Linie'],
  // ---- leeres Depot
  leer: [
    '<hallo>: <tagwort> – dein Depot besteht aus {cashT} Bargeld[, noch ohne Positionen|, investiert ist noch nichts|]. [Ein guter Anfang|Ein sinnvoller erster Schritt|Mein Vorschlag|Ein Einstieg ohne Druck] [ist eine kleine erste Order|wäre eine kleine Position, um das Orderticket kennenzulernen|ist ein Blick auf Gebühren und Orderticket|ist eine Watchlist mit ein paar Firmen][, gern mit Limit|, ganz ohne Eile|, bevor größere Beträge fließen|].',
    '<tagwort>: {cashT} Bargeld, [noch keine Aktien|keine offenen Positionen|nichts investiert] – <hallo2>. [Fang klein an|Beginn mit einem kleinen Betrag|Starte überlegt], [damit Gebühren nicht zu sehr ins Gewicht fallen|und lies vorher das Kapitel zum Handeln|und leg dir eine Watchlist mit drei, vier Firmen an|und probier eine Limit-Order, dann bestimmst du den Preis].',
  ],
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
    vars: (d) => ({ z: d.zustand ?? null, [`z_${d.zustand?.art ?? 'nix'}`]: true, mehr: (d.weitere ?? []).length > 0, w1: d.weitere?.[0] ?? '', w2: d.weitere?.[1] ?? null }),
    rules: {
      text: ['<einstieg>\n\n{kern}[?z:\n\n<zustand>]\n\n<verweis>'],
      einstieg: [
        '[Dazu steht in der Hilfe des Spiels|Die Spielhilfe sagt dazu|Kurz erklärt aus der Hilfe|Aus dem Handbuch und dem Glossar|Das Wichtigste dazu aus der Hilfe] ({titel}):',
        '[Zu deiner Frage passt am besten|Am besten passt|Die passende Stelle in der Hilfe ist] „{titel}“. [Das Wichtigste daraus|Kurz zusammengefasst|In wenigen Sätzen]:',
        '[Gute Frage|Das kommt oft|Das lässt sich klären] – [die Hilfe erklärt es unter|nachzulesen unter|die Antwort steht unter] „{titel}“:',
      ],
      zustand: [
        { if: 'z_margin', t: ['[In deinem Depot|Bei dir|Für dein Depot] [liegt|steht] die Margin-Auslastung [gerade|aktuell|derzeit] bei {zustand.auslastungT}[?zustand.kaufkraftT:, die Kaufkraft bei {zustand.kaufkraftT}].', '[Zum Vergleich|Zur Einordnung|Dein Stand]: Margin-Auslastung {zustand.auslastungT}[?zustand.kaufkraftT:, Kaufkraft {zustand.kaufkraftT}][ – je höher die Auslastung, desto näher rückt ein Nachschuss|].'] },
        { if: 'z_orders', t: ['[Bei dir|In deinem Depot|Aktuell] [sind|liegen] {zustand.offen} offene Orders und {zustand.bedingt} bedingte Orders (Stopps und ähnliche) [im Buch|aktiv|hinterlegt].', '[Dein Stand|Zur Einordnung|Zum Vergleich]: {zustand.offen} offene und {zustand.bedingt} bedingte Orders[ – sie findest du unter „Offene Orders“| – die Liste steht unter „Offene Orders“|].'] },
        { if: 'z_stufe', t: ['[Du bist|Du stehst] [gerade|derzeit|aktuell] auf Stufe {zustand.stufe}[?zustand.xpT: mit {zustand.xpT}].', '[Dein Stand|Zur Einordnung|Zum Vergleich]: Stufe {zustand.stufe}[?zustand.xpT:, {zustand.xpT} gesammelt].'] },
        { if: 'z_depot', t: ['[Dein Depot|Dein Hauptdepot] [steht|liegt] [gerade|derzeit|aktuell] bei {zustand.equityT}, davon {zustand.cashT} Bargeld[?zustand.posN:, verteilt auf {zustand.posN} Positionen].', '[Dein Stand|Zur Einordnung|Zum Vergleich]: {zustand.equityT} Depotwert, {zustand.cashT} Bargeld[?zustand.posN:, {zustand.posN} Positionen].'] },
      ],
      verweis: [
        '[Mehr dazu|Ausführlich|Die ganze Erklärung|Weiterlesen]: {link}[?mehr:; [verwandt ist auch|siehe auch|passend dazu] „{w1}“[?w2: und „{w2}“]].',
        '[Die Quelle|Nachzulesen|Den vollständigen Text findest du] [steht|ist|unter]: {link}.[?mehr: [Ebenfalls hilfreich|Auch interessant|Verwandte Themen]: „{w1}“[?w2:, „{w2}“].]',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'hilfe');
      const T = [['Stop-Loss', 'Ein Stop-Loss ruht unsichtbar, bis der Kurs den Auslösekurs erreicht. Dann wird eine Market-Order ausgelöst.'], ['Leerverkauf', 'Beim Leerverkauf verkaufst du Aktien, die du dir leihst. Fällt der Kurs, kaufst du günstiger zurück.'], ['Battle', 'In einem Battle trittst du mit einem eigenen Depot gegen einen anderen Spieler an. Es zählt die Rendite.'], ['Dividende', 'Firmen schütten einen Teil des Gewinns aus. Am Ex-Tag sinkt der Kurs um die Dividende.']];
      const docs = hilfeIndex().docs; const doc = docs[(i * 7919) % docs.length];
      const [titel, kern] = d.r() < 0.9 ? [doc.title, auszug(doc.title, doc)] : d.one(T);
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
      wo: ['in Handbuch und Glossar', 'in der Hilfe des Spiels', 'in der Spielhilfe', 'in Glossar, Handbuch und Bereichshilfen', 'in den Hilfetexten'],
      leider: ['Leider habe ich', 'Ehrlich gesagt habe ich', 'Ich habe', 'Offen gesagt habe ich', 'Bedauerlich, aber ich habe'],
      raten: ['und raten möchte ich nicht', 'und erfinden will ich nichts', 'und ausdenken möchte ich mir nichts', 'und Vermutungen helfen dir nicht', 'und spekulieren will ich nicht'],
      naechst: ['am nächsten liegen vielleicht', 'möglicherweise hilft dir', 'nah dran sind', 'vielleicht meinst du', 'eventuell passt'],
      nochmal: ['frag gern mit einem dieser Begriffe noch einmal', 'formuliere die Frage gern mit einem Begriff aus dem Spiel', 'ein Begriff aus dem Spiel in der Frage hilft der Suche', 'schau sonst ins Handbuch', 'das Handbuch hat ein Inhaltsverzeichnis'],
      text: [
        '<leider> dazu <wo> nichts Passendes gefunden, <raten>; <naechst> {themen|oder} – <nochmal>.',
        'Dazu steht <wo> nichts Passendes, <raten>. [Aber|Doch|Allerdings] <naechst> {themen|oder}[ – <nochmal>|; <nochmal>].',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'kein');
      return { themen: d.some(['Stop-Loss', 'Leerverkauf', 'Gebühren beim Handeln', 'Hauptversammlung', 'Battle', 'Margin', 'Dividende', 'Saison', 'Elo', 'Abendhandel'], 3) };
    },
  },
};
