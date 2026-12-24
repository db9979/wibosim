// Gebiet C – Börsencoach: Antworten auf freie Fragen zum eigenen Depot (ohne Sprachmodell), ein Zweck je Thema
// (coachFrage.<thema>) und coachFrage.allgemein für Fragen ohne erkanntes Thema. Die Themenerkennung steht in
// coachthemen.js, die Zahlen kommen fertig formatiert aus coach.js (#frageDaten) – hier wird nur formuliert.
//
// Aufbau je Antwort: Auftakt (allgemein oder zum Thema) und erster Satz mit den eigenen Zahlen, ein bis drei Sätze zur
// Lage (Reihenfolge gemischt), ein nächster Schritt zum Nachsehen, bei reinen Regelfragen ein Verweis auf den
// Hilfe-Chat. Keine Kauf- oder Verkaufsempfehlung, keine Kursprognose (forbid.js), alle Zahlen aus den Daten.
import { dice, FIRMEN, BRANCHEN, nf, sp, eur, seur } from './beispiele.js';
import { FORBID } from './forbid.js';

const J = (x) => JSON.stringify(x);
const pT = (x, d = 1) => `${nf(x, d)} %`;

/** Bausteine aller Fragen (je Zweck eigene Auswahlstellen mit Gedächtnis) */
export const FR = {
  auftakt: [{ t: '<anfG>', w: 3 }, { t: '<anfT>', w: 2 }],
  anfG: [
    'Ein Blick in dein Depot zeigt:', 'Hier die Lage in deinem Depot:', 'Kurz zu deiner Frage:', 'Gute Frage, zuerst die Zahlen:',
    'So sieht es bei dir aus:', 'Laut deiner Depotübersicht gilt:', 'Ich habe nachgesehen:', 'Schauen wir auf deine Zahlen:',
    'Der aktuelle Stand bei dir:', 'Mit deinen eigenen Zahlen erklärt:', 'Konkret für dein Depot:', 'Zur Einordnung erst die Fakten:',
    'Auf dein Spieldepot bezogen:', 'Aus deinen Depotdaten:', 'Die Antwort steckt in deinen Zahlen:', 'Was dein Depot dazu verrät:',
    'Erst einmal das Wichtigste:', 'Ganz konkret bei dir:', 'Mein Blick auf dein Konto:', 'Im Spiel sieht es bei dir so aus:',
    'Nach deinem heutigen Stand:', 'Das sagen deine Zahlen:', 'Passend zur Frage dein Stand:', 'Für dich persönlich heißt das:',
  ],
  stand: ['', '', ', Stand jetzt', ' – Stand heute', ', nach aktuellem Stand', ', laut Depotübersicht', ', so der Stand im Spiel'],
  pruefe: [
    'Als Nächstes lohnt ein Blick darauf,', 'Ein sinnvoller nächster Schritt: Schau nach,', 'Prüf als Nächstes in Ruhe,', 'Was du jetzt prüfen kannst:',
    'Mein Vorschlag zum Nachsehen:', 'Schau dir in der Depotansicht an,', 'Ein Punkt für deine Liste:', 'Klär für dich,',
    'Interessant wäre als Nächstes,', 'Lohnend ist ein kurzer Check,', 'Frag dich beim nächsten Blick ins Depot,', 'Behalte im Auge,',
  ],
  wann: ['', '', '', ' – am besten noch heute', ' – in Ruhe und ohne Druck', ', sobald du wieder ins Depot schaust', ' – ein Blick genügt meist', ' – gern vor dem nächsten Handelstag', ', bevor du die nächste Order aufgibst', ' – das dauert nur eine Minute', ', ganz ohne Eile', ' – bei der nächsten Gelegenheit'],
  schritt: [{ t: '<pruefe> <pT><wann>.', w: 2 }, '<pT> – [[das wäre|das ist] [ein guter nächster Prüfpunkt|ein lohnender Blick|der nächste Schritt|eine offene Frage]|[das wäre|das ist|so lautet] mein Vorschlag zum Nachsehen|[das wäre|das ist] ein Punkt zum Nachsehen][ für die nächsten Tage| für heute| vor der nächsten Order| bei nächster Gelegenheit| für die kommende Woche|].'],
  hilfe: [
    '[Die Regeln dahinter|Wie das grundsätzlich funktioniert|Das Allgemeine dazu|Begriffe und Regeln dazu|Das Grundsätzliche zu „{stichwort}“] [erklärt dir|beschreibt dir|zeigt dir] der Hilfe-Chat [ausführlicher|genauer|Schritt für Schritt|mit Beispielen|im Detail][ – frag dort einfach nach „{stichwort}“|; dort hilft das Stichwort „{stichwort}“|].',
    '[Für die reine Regelfrage|Für die allgemeine Regel|Für Begriffe und Regeln|Für die Theorie dahinter] ist der Hilfe-Chat [die bessere Adresse|der richtige Ort|zuständig|die erste Wahl][ – er erklärt „{stichwort}“ [mit Handbuch und Glossar|samt Beispiel|ausführlich|in wenigen Sätzen]|: [dort steht|dort findest du|dort gibt es] „{stichwort}“ [mit allen Regeln|ausführlich|samt Beispiel|aus Handbuch und Glossar]].',
    '[Frag|Probier es|Schau] [gern |am besten |]im Hilfe-Chat [nach „{stichwort}“|mit dem Stichwort „{stichwort}“|unter „{stichwort}“] – [dort stehen die Regeln|dort steht die Erklärung|der antwortet aus Handbuch und Glossar|da gibt es die ganze Erklärung][ ohne Bezug auf dein Depot| ganz allgemein| für alle Spieler gleich|].',
  ],
  tail: ['<schritt>[?regelfrage: <hilfe>]'],
  vor: ['Übrigens: ', 'Zur Einordnung: ', 'Wichtig dabei: ', 'Nebenbei bemerkt: ', 'Gut zu wissen: ', 'Ergänzend: ', 'Hintergrund: ', 'Kurz erklärt: ', 'Für den Überblick: ', 'Zum Verständnis: ', 'Am Rande: ', 'Noch ein Punkt: ', 'Dazu passend: ', 'Außerdem gilt: ',
    'Nicht vergessen: ', 'Ein Detail dazu: ', 'Fürs Gesamtbild: ', 'Ein zweiter Punkt: ', 'Auch das zählt: ', 'Wissenswert: '],
  // Nachsätze: Komma-Fassungen (nachFk/nachMk) für Sätze, die schon einen Gedankenstrich tragen; Daten-Nachsätze
  // (nachF) nur an Sätzen mit eigenen Zahlen, Regel-Nachsätze (nachM) nur solche, die etwas über die Regel aussagen
  nachF: ['<nachFk>', '<nachFk>', ' – Stand heute', ' – so zeigt es dein Depot', ' – das ist dein Stand von heute', ' – nachgerechnet mit deinen Daten', ' – so steht es in deiner Übersicht', ' – so weist es die Übersicht aus', ' – so sieht es gerade aus', ' – Momentaufnahme von heute'],
  nachFk: [', Stand jetzt', ', nach aktuellem Stand', ', laut Depotübersicht', ', so der Stand im Spiel', ', wie die Depotansicht zeigt', ', laut deinen Zahlen', ', so zeigt es die Übersicht', ', so wie es gerade aussieht', ', wie die Übersicht zeigt', ', so steht es in der Übersicht'],
  nachM: ['<nachMk>', '<nachMk>', ' – so regelt es das Spiel', ' – das gilt für alle Spieler gleich', ' – das Handbuch erklärt es genauer', ' – so steht es in den Regeln', ' – eine feste Spielregel', ' – so funktioniert der Handel hier'],
  // allgemeine Ratschläge ohne eigene Zahlen und ohne Spielregel: Nachsätze, die für jeden solchen Rat stimmen
  nachA: ['<nachAk>', '<nachAk>', ' – für Anfänger wie Profis', ' – im Kleinen wie im Großen', ' – auch das gehört zum Handwerk', ' – das lohnt sich zu wissen', ' – ein Punkt, den viele übersehen', ' – gerade am Anfang'],
  nachAk: [', im Kleinen wie im Großen', ', für Anfänger wie für Profis', ', gut zu wissen', ', das wird oft unterschätzt', ', das lohnt sich zu merken', ', auch wenn es schlicht klingt', ', das merkt man spätestens beim ersten Rückschlag', ', so einfach das klingt', ', das vergisst man leicht'],
  nachMk: [', so steht es auch im Handbuch', ', so sehen es die Regeln vor', ', das gilt für alle gleich', ', so legen es die Spielregeln fest', ', so funktioniert der Handel hier', ', das Handbuch beschreibt es genauer'],
};

/** Satzregeln (Namen sX…) mit Auftakt-Wörtern und Nachsätzen anreichern: mehr Fassungen je Satz, gleiche Aussage */
const MECH = /Mech|Allg|Typen|Regel|Kosten|Modell|Einordnung/;
export function schmuck(rules, erste) {
  const out = { ...rules };
  const wrap = (t, name) => {
    if (typeof t !== 'string') return t?.t ? { ...t, t: Array.isArray(t.t) ? t.t.map((x) => wrap(x, name)) : wrap(t.t, name) } : t;
    let x = t;
    const mech = MECH.test(name);
    // Daten-Nachsatz nur, wenn der Satz eigene Zahlen nennt, sonst ein allgemeiner; Komma-Fassung, wenn schon ein Gedankenstrich drinsteht
    if (!x.includes('<stand>') && /\.$/.test(x)) {
      const art = mech ? 'nachM' : /\{/.test(x) ? 'nachF' : 'nachA';
      x = `${x.slice(0, -1)}[?45:<${art}${/ – /.test(x) ? 'k' : ''}>].`;
    }
    if (!erste.includes(name) && !/[\]}]:|: /.test(x.slice(0, 70))) x = `[?40:<vor>]${x}`;
    return x;
  };
  for (const [name, alts] of Object.entries(rules)) if (/^s[A-Z]|^mech$/.test(name)) out[name] = alts.map((a) => wrap(a, name));
  return out;
}

/** Regeln direkt nach dem Auftakt („Zu deinen Stopps: <sHat>“): ohne zusätzliche Einleitung, sonst stünden zwei Doppelpunkte hintereinander */
function ersteRegeln(text) {
  const out = new Set();
  for (const t of text ?? []) {
    const m = /<auftakt>\s*((?:\[\?!?[\w.]+:<\w+>\]|<\w+>)+)/.exec(typeof t === 'string' ? t : t.t ?? '');
    if (m) for (const r of m[1].matchAll(/<(\w+)>/g)) out.add(r[1]);
  }
  return [...out];
}

/** Zweck anlegen: gemeinsame Bausteine, Prüfung (Zahlen aus den Daten, keine Empfehlung), Beispieldaten */
function frage(id, o) {
  return [`coachFrage.${id}`, {
    label: `Börsencoach: Frage – ${o.label}`, llm: 'coach', len: o.len ?? [80, 1000],
    check: { facts: (d) => `${J(d)} WIBO-10`, forbid: FORBID },
    vars: (d) => ({ stichwort: o.stichwort, ...(o.vars ? o.vars(d) : {}) }),
    rules: { ...FR, ...schmuck(o.rules, [...(o.erste ?? ['sStand', 'sHat', 'sKein']), ...ersteRegeln(o.rules.text)]) },
    beispiel: (i) => { const d = dice(i, `frage-${id}`); return { regelfrage: d.r() < 0.25, ...o.beispiel(d, i) }; },
  }];
}

const firmen = (d, n) => d.some(FIRMEN, n);
const liste = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} und ${a.at(-1)}`);

// ================================================================ Themen
const THEMA = [
  // ---------------------------------------------------------------- Stopps
  frage('stopp', {
    label: 'Stopps und Absicherung', stichwort: 'Stop-Loss',
    vars: (d) => ({ hat: d.condN > 0, ohne: !!d.ohneT, gedeckt: !d.leer && !d.ohneT }),
    rules: {
      anfT: ['Zu deinen Stopps:', 'Stopps in deinem Depot:', 'Zum Thema Absicherung:', 'Deine Schutzorders im Überblick:', 'Was deine Stopps angeht:', 'Beim Thema Stop-Loss:', 'Zur Absicherung deiner Positionen:', 'Stop-Loss und Trailing-Stop bei dir:'],
      text: ['<auftakt> [?hat:<sHat>][?!hat:<sKein>] [~[?ohne:<sOhne>][?gedeckt: <sGedeckt>]|[?letzter:<sLetzter>]|<mech>] <tail>'],
      sHat: [
        '[Du hast|Bei dir liegen|Hinterlegt sind bei dir|Im System stehen für dich] {condT}<stand>: {stopsT}.',
        '[Im Hintergrund {condN|num:wacht:wachen}|Aktiv {condN|num:ist:sind}|Bereit {condN|num:liegt:liegen}] [bei dir|in deinem Depot|für dich] {condT}: {stopsT}[ – mehr nicht|, mehr sind es nicht|].',
      ],
      sKein: ['[Bedingte Orders hast du gerade keine|Im Moment ruht bei dir keine bedingte Order|Aktuell ist bei dir kein Stopp hinterlegt|Stopps sind in deinem Depot derzeit keine gesetzt|Eine Schutzorder gibt es bei dir im Moment nicht]<stand>[?!leer: – [jeder Kursrutsch trifft deine Positionen also ungebremst|fällt ein Wert, greift also nichts automatisch|ein Absturz würde also ohne Bremse durchschlagen]|].'],
      sOhne: [
        '[Ohne Stopp|Ohne Absicherung|Ungeschützt] {ohneN|num:ist:sind} [bei dir|in deinem Depot|derzeit] {ohneT}[ – {ohneN|num:eine Position mit mindestens:Positionen mit jeweils mindestens} {schwelleT} [deines Depots|des Depotwerts]|].',
        '{ohneT} {ohneN|num:hat:haben} [keinen Stopp|weder Stop-Loss noch Trailing-Stop|keine Schutzorder][ und {ohneN|num:macht mindestens:machen jeweils mindestens} {schwelleT} [deines Depots|deines Depotwerts] aus|]<stand>.',
      ],
      sGedeckt: ['[Alle größeren Positionen sind|Jede Position ab {schwelleT} ist|Deine großen Werte sind] [mit einem Stopp|durch einen Stopp|per Stop-Loss oder Trailing-Stop] [abgesichert|geschützt|gesichert][ – [gut so|ordentlich|das passt]|]<stand>.'],
      sLetzter: [
        '[Zuletzt|Kürzlich|Als Letztes] hat dein {letzter.label} auf {letzter.symbol} bei {letzter.triggerT} ausgelöst[ – die Einzelheiten stehen beim passenden Hinweis| – „Erklären“ am Hinweis zeigt den Ablauf|; der Hinweis dazu erklärt, was genau passiert ist|].',
        'Bei {letzter.symbol} hat [zuletzt|kürzlich|vor Kurzem] dein {letzter.label} [bei|mit dem Auslöser] {letzter.triggerT} [ausgelöst|gegriffen][, mehr dazu unter „Erklären“| – der Hinweis im Coach zeigt die Einzelheiten|].',
      ],
      mech: [
        'Ein Stop-Loss [ruht unsichtbar|wartet im Hintergrund|bleibt unsichtbar im System], bis der Kurs [den Auslöser|deinen Auslösekurs|die gesetzte Schwelle] erreicht; dann wird [daraus|aus ihm] eine Market-Order[, die zum nächsten Preis im Orderbuch ausgeführt wird|, ausgeführt zum nächsten verfügbaren Preis| – bei schnellen Bewegungen auch unter dem Auslöser].',
        '[Wichtig zu wissen|Gut zu wissen|Zur Mechanik]: [Erreicht|Berührt] der Kurs [den Auslöser|deine Schwelle|den Auslösekurs], wird [der Stopp|die Schutzorder|der Stop-Loss] zur Market-Order[ und handelt zum nächsten Preis im Buch| – der Ausführungskurs kann dann vom Auslöser abweichen|; wer einen Mindestpreis will, nimmt ein Stop-Limit].',
        '[Liegt|Sitzt|Steht] der Auslöser [innerhalb der normalen Tagesschwankung|zu nah am aktuellen Kurs|im Bereich des üblichen Auf und Ab], löst [er|der Stopp] [oft schon|schnell|manchmal schon] durch [gewöhnliches Rauschen|normale Schwankungen|den gewöhnlichen Handel] aus[ – ein Trailing-Stop zieht dagegen mit steigenden Kursen nach|; ein etwas größerer Abstand hilft dagegen|].',
      ],
      pT: [
        { if: 'ohne', t: ['ob {ohneT} einen Stopp {ohneN|num:braucht:brauchen}', 'wie weit ein sinnvoller Auslöser für {ohneT} vom aktuellen Kurs entfernt [läge|wäre]', 'wie stark {ohneT} an einem normalen Tag {ohneN|num:schwankt:schwanken}'] },
        { if: 'hat', t: ['ob die Abstände deiner Auslöser zur üblichen Tagesschwankung passen', 'ob deine Stopps nach den letzten Kursbewegungen noch [sinnvoll sitzen|zum Kurs passen]', 'welcher deiner Stopps dem Kurs am nächsten liegt', 'ob ein Trailing-Stop für [deine Gewinner|laufende Gewinne] besser passt'] },
        { if: 'top', t: ['wie stark {top.name} an einem normalen Tag schwankt', 'wo bei {top.symbol} ein Stopp mit genug Abstand zur Tagesschwankung läge'] },
        { if: 'leer', t: ['wie ein Stop-Loss im Orderticket angelegt wird', 'welche Schutzorders das Orderticket anbietet', 'wie ein Trailing-Stop im Orderticket eingestellt wird'] },
      ],
    },
    beispiel(d) {
      const leer = d.r() < 0.15; const f = firmen(d, 4); const n = leer ? 0 : d.int(0, 3);
      const stops = f.slice(0, n).map((x) => `${d.one(['Stop-Loss', 'Trailing-Stop', 'Stop-Limit'])} ${x.symbol} bei ${nf(d.num(5, 300, 2), 2)} €`);
      const ohne = leer ? [] : f.slice(n, n + d.int(0, 2)).map((x) => x.symbol);
      return { leer, condN: n, condT: `${n} bedingte Order${n === 1 ? '' : 's'}`, stopsT: n ? liste(stops) : null, ohneT: ohne.length ? liste(ohne) : null, ohneN: ohne.length, schwelleT: '15 %',
        letzter: !leer && d.r() < 0.3 ? { label: d.one(['Stop-Loss', 'Trailing-Stop']), symbol: f[3].symbol, triggerT: `${nf(d.num(5, 200, 2), 2)} €` } : null,
        top: leer ? null : { name: f[0].name, symbol: f[0].symbol } };
    },
  }),

  // ---------------------------------------------------------------- Gebühren
  frage('gebuehren', {
    label: 'Gebühren', stichwort: 'Gebühren',
    vars: (d) => ({ handel: d.trades > 0 }),
    rules: {
      anfT: ['Zu deinen Gebühren:', 'Gebühren in deinem Depot:', 'Beim Thema Kosten:', 'Was die Ordergebühren angeht:', 'Deine Handelskosten im Überblick:', 'Kosten pro Order bei dir:', 'Zum Thema Spesen und Entgelte:', 'Gebühren auf einen Blick:'],
      text: ['<auftakt> [?handel:<sHandel>][?!handel:<sNeu>] [~<sModell>|[?avgT:<sSchnitt>]|[?gewinnT:<sGewinn>]] <tail>'],
      sHandel: [
        '[Bisher hast du|In dieser Saison hast du|Seit Saisonstart hast du|Zusammengerechnet hast du] {feesT} Gebühren bei {tradesT} Trades [bezahlt|gezahlt|entrichtet]<stand>[ – das sind {anteilT} deines Startkapitals|, also {anteilT} vom Startkapital|].',
        '{tradesT} Trades, {feesT} Gebühren: [So sieht|So lautet|Das ist] [deine Kostenbilanz|deine bisherige Rechnung|dein Gebührenkonto] [in dieser Saison|seit Saisonstart|bis heute][, gemessen am Startkapital {anteilT}|].',
      ],
      sNeu: ['[Gehandelt hast du noch nicht|Bisher gab es bei dir noch keinen Trade|Noch hast du keine Order ausgeführt], [also sind auch noch keine Gebühren angefallen|daher hast du noch nichts an Gebühren bezahlt|Kosten hattest du deshalb noch keine|entsprechend ist dein Gebührenkonto noch leer]<stand>.'],
      sModell: [
        '[Jede Order kostet|Für jede Order zahlst du|Jeder Auftrag kostet] [im Spiel |]{fixT} Fixentgelt plus {takerT} vom Wert, wenn sie sofort handelt (Taker), oder {makerT}, wenn sie im Orderbuch ruht (Maker)[ – Limit-Orders sind also günstiger|; ruhende Limit-Orders sparen also|].',
        '[Das Gebührenmodell|Die Rechnung|Der Tarif im Spiel] [ist schlicht|ist einfach|hat zwei Teile]: {fixT} Fixentgelt je Order und dazu {takerT} (sofort ausgeführt) [bzw.|oder] {makerT} (ruhend im Buch)[, gerechnet vom Orderwert|].',
      ],
      sSchnitt: [
        '[Eine Order war bei dir im Schnitt|Deine Orders waren im Mittel|Durchschnittlich war eine Order bei dir|Im Mittel lag deine Ordergröße bei] [etwa |rund |]{avgT}[ groß|][?klein: – da [frisst|kostet|verschlingt] allein das Fixentgelt schon {fixAnteilT}][?!klein:, [das Fixentgelt|der feste Teil der Gebühr|die Grundgebühr je Order] fällt [da kaum ins Gewicht|dabei wenig auf|da nur gering aus|kaum auf]].',
        '[Bei|Mit] [durchschnittlich|im Schnitt] {avgT} je Order [macht|bedeutet|ergibt] das Fixentgelt [rund|etwa|ungefähr] {fixAnteilT} [des Orderwerts|jeder Order|vom Auftrag][?klein: – [sehr kleine Orders lohnen sich|kleine Aufträge rechnen sich] deshalb kaum|].',
      ],
      sGewinn: ['[Gemessen an|Im Vergleich zu|Verglichen mit] deinen realisierten Gewinnen [sind die Gebühren|machen die Kosten|entsprechen die Gebühren] {gewinnT}[ aus|][ – ein Teil des Erfolgs geht also an die Börse|, ein spürbarer Teil des Ertrags|].'],
      pT: [
        'ob [weniger, dafür größere Orders|seltenere, größere Aufträge|größere Ordergrößen] deine Kosten senken würden',
        'wie oft du [hin und her handelst|eine Position kurz nach dem Kauf wieder abgibst|innerhalb eines Tages umschichtest]',
        'ob deine Orders als Limit im Buch ruhen könnten (Maker {makerT} statt {takerT})',
        'wie viel Spread du bei [schnellen|kurzen|häufigen] Trades zusätzlich zahlst',
        { if: 'handel', t: ['wie sich die {feesT} auf deine {tradesT} Trades verteilen', 'welche deiner Orders am kleinsten waren'] },
      ],
    },
    beispiel(d) {
      const t = d.r() < 0.12 ? 0 : d.int(2, 80); const avg = d.int(300, 20000); const klein = avg < 1500;
      return { trades: t, tradesT: String(t), feesT: eur(t * d.num(3, 12)), anteilT: pT(d.num(0, 3, 2), 2), fixT: '4,90 €', takerT: '0,25 %', makerT: '0,10 %',
        avgT: t ? eur(avg) : null, klein, fixAnteilT: pT(4.9 / avg * 100, 2), gewinnT: t && d.r() < 0.5 ? pT(d.num(5, 80, 0), 0) : null };
    },
  }),

  // ---------------------------------------------------------------- Hebel
  frage('hebel', {
    label: 'Hebelprodukte', stichwort: 'Hebel',
    vars: (d) => ({ hat: d.n > 0 }),
    rules: {
      anfT: ['Zu deinen Hebelprodukten:', 'Hebel in deinem Depot:', 'Beim Thema Turbos und Optionsscheine:', 'Was deine Hebelpapiere angeht:', 'Zum Hebel bei dir:', 'Hebelprodukte im Überblick:', 'Turbos und Scheine bei dir:', 'Mit Blick auf deine Hebel:'],
      text: ['<auftakt> [?hat:<sHat>][?!hat:<sKein>] [~[?hat:<sRechnung>]|[?koT:<sKo>]|[?laufT:<sLauf>]|<sAllg>] <tail>'],
      sHat: [
        '[Du hältst|In deinem Depot liegen|Bei dir stecken] {nT} im Wert von {wertT}[, das sind {anteilT} deines Depots| – {anteilT} des Depotwerts|]<stand>.',
        '{nT}, zusammen {wertT}: [So viel Hebel|So groß ist der Hebelanteil|Das ist dein Hebelbestand] [hast du gerade|steckt derzeit|liegt aktuell] [im Depot|bei dir][, {anteilT} vom Ganzen|].',
      ],
      sKein: ['[Hebelprodukte hast du gerade keine|Im Moment liegt bei dir kein Turbo und kein Optionsschein|Aktuell hältst du keine Hebelpapiere|Dein Depot ist derzeit frei von Hebelprodukten]<stand>[ – dein Risiko hängt also nur an den Kursen selbst|, Schwankungen wirken bei dir also nicht vervielfacht|].'],
      sRechnung: [
        '[Bei|Mit] Hebel {levT} [kostet|bedeutet] ein Minus von 3 % im Basiswert [rund|etwa|ungefähr] {bspT} [des Scheinwerts|am Schein|im Wert des Papiers][ – und umgekehrt genauso|, in beide Richtungen|].',
        '[Zur Größenordnung|Ein Rechenbeispiel|Mal durchgerechnet|Ein kurzes Beispiel] mit [deinem höchsten Hebel|dem stärksten deiner Scheine|deinem größten Hebel] ({levT}): [3 % Bewegung im Basiswert|Ein Basiswert-Schritt von 3 %|3 % Kursänderung der Aktie dahinter] [wird so zu|ergibt|wirkt dann wie] [rund|etwa|gut] {bspT} am Schein[ – nach oben wie nach unten|, in jede Richtung|].',
      ],
      sKo: ['[Achtung|Wichtig|Kritisch]: Bei {koT} ist die Knock-out-Schwelle [nah|nicht mehr weit|in Reichweite][ – wird sie berührt, verfällt der Turbo fast wertlos|; ein Berühren beendet den Turbo sofort|].'],
      sLauf: ['[Bald laufen aus|Kurz vor dem Laufzeitende stehen|In wenigen Handelstagen enden]: {laufT}[ – Optionsscheine verlieren zum Ende hin immer schneller an Zeitwert|; der Zeitwert schmilzt zum Schluss besonders schnell|].'],
      sAllg: [
        '[Hebel heißt|Hebel bedeutet|Das Prinzip ist|Der Kern des Hebels ist] [im Spiel|bei diesen Papieren|ganz einfach|im Grunde]: [[Kleine Bewegungen des Basiswerts|Schon kleine Kursschritte|Wenige Prozent im Basiswert] wirken|Jede Bewegung der Aktie dahinter wirkt] [vervielfacht|um den Hebel verstärkt|um ein Vielfaches stärker] – [in beide Richtungen|nach oben wie nach unten|bei Gewinn wie Verlust|ob es gut oder schlecht läuft].',
        '[Viele Spieler|Manche Spieler|Erfahrene Spieler] [begrenzen|halten] Hebelprodukte [auf einen kleinen Teil des Depots|klein im Verhältnis zum Depot|bei einem kleinen Anteil][ – oft {quoteT}|, etwa {quoteT}|].',
      ],
      pT: [
        { if: 'hat', t: ['welcher deiner Scheine [am stärksten gehebelt ist|den größten Hebel hat|am empfindlichsten reagiert]', 'wie viel Abstand deine Turbos zur Knock-out-Schwelle haben', 'wie viele Handelstage deine Scheine noch laufen', 'ob {anteilT} Hebelanteil zu deiner Risikobereitschaft passt'] },
        { if: '!hat', t: ['wie Turbo und Optionsschein sich im Spiel unterscheiden', 'was Knock-out-Schwelle und Laufzeit bei einem Schein bedeuten', 'wie die Produktseite den Hebel eines Scheins anzeigt'] },
      ],
    },
    beispiel(d) {
      const n = d.r() < 0.2 ? 0 : d.int(1, 4); const lev = d.num(2, 15, 1); const f = firmen(d, 2);
      return { n, nT: `${n} Hebelprodukt${n === 1 ? '' : 'e'}`, wertT: eur(d.int(500, 40000)), anteilT: pT(d.num(1, 40, 0), 0), levT: nf(lev, 1), bspT: pT(lev * 3, 0), quoteT: '5 bis 10 %',
        koT: n && d.r() < 0.35 ? `Turbo ${f[0].symbol} (Abstand ${pT(d.num(0.5, 4.9))})` : null, laufT: n && d.r() < 0.3 ? `Optionsschein ${f[1].symbol}` : null };
    },
  }),

  // ---------------------------------------------------------------- Leerverkauf
  frage('short', {
    label: 'Leerverkauf', stichwort: 'Leerverkauf',
    vars: (d) => ({ hat: !!d.shortsT, hoch: d.usage >= 50 }),
    rules: {
      anfT: ['Zu deinen Leerverkäufen:', 'Short-Positionen bei dir:', 'Beim Thema Leerverkauf:', 'Was deine Shorts angeht:', 'Leerverkäufe im Überblick:', 'Zum Short-Geschäft bei dir:', 'Mit Blick auf deine Shorts:', 'Wetten auf fallende Kurse bei dir:'],
      text: ['<auftakt> [?hat:<sHat>][?!hat:<sKein>] [~<sMargin>|[?recallsT:<sRecall>]|[?leihT:<sLeih>]|<sAllg>] <tail>'],
      sHat: [
        '[Leerverkauft hast du|Short bist du in|Auf fallende Kurse setzt du bei] {shortsT}<stand>.',
        '{shortsT}: [Das sind|So lauten|Hier stehen] deine [Short-Positionen|Leerverkäufe|offenen Shorts][ im Moment| derzeit|].',
      ],
      sKein: ['[Short-Positionen hast du gerade keine|Leerverkauft hast du im Moment nichts|Aktuell läuft bei dir kein Leerverkauf|Offene Shorts gibt es in deinem Depot derzeit nicht]<stand>[ – Leihzins und Rückrufe betreffen dich also nicht|, Rückrufe der Leihgeber treffen dich also nicht|].'],
      sMargin: [
        '[Deine Margin-Auslastung|Die Auslastung deiner Margin|Dein Margin-Stand] [liegt bei|beträgt|steht bei] {auslastungT}[?hoch: – [das ist schon viel|ein hoher Wert|deutlich im oberen Bereich]][?!hoch:, [noch mit Luft|mit Spielraum|im ruhigen Bereich]]; ab {kritT} wird es kritisch, ab {zwangT} wird zwangsweise eingedeckt.',
        '[Ab|Spätestens ab] {zwangT} Margin-Auslastung wird [zwangsweise eingedeckt|die Position zwangsweise glattgestellt]; [bei dir sind es|du stehst bei|aktuell sind es] {auslastungT}[?hoch: – [nah dran|nicht mehr weit weg|der Abstand schrumpft]][?!hoch:, [also noch Abstand|genug Puffer|weit davon entfernt]].',
      ],
      sRecall: ['[Rückruf|Achtung, Rückruf|Wichtig]: Leihgeber fordern [Aktien von|Stücke bei|ihre Papiere bei] {recallsT} zurück[ – wer nicht rechtzeitig reduziert, wird zwangsweise eingedeckt|; ohne Reaktion folgt das Eindecken automatisch|].'],
      sLeih: ['[An Leihzins hast du bisher|Bislang hast du an Leihzins|Für die Leihe sind bei dir bisher] {leihT} [bezahlt|gezahlt|aufgelaufen][ – er läuft jeden Tag weiter|; der Zins fällt täglich an|].'],
      sAllg: [
        '[Eine Short-Position|Ein Leerverkauf|Jede Short-Position] verliert, wenn der Kurs steigt – [theoretisch unbegrenzt|ohne feste Obergrenze|im Extremfall sehr stark|und zwar ohne Deckel][; ein Kauf-Stopp über dem Kurs begrenzt das| – ein Stop-Buy über dem aktuellen Kurs setzt eine Grenze|; dagegen hilft ein Kauf-Stopp|].',
        '[Beim Leerverkauf leihst du dir Aktien und gibst sie|Ein Leerverkauf heißt: Aktien leihen und sie|Wer leerverkauft, leiht sich Aktien und gibt sie] [am Markt ab|ins Orderbuch|an andere weiter]; [fällt der Kurs|sinkt der Preis|geht es abwärts], [wird das Eindecken billiger|bleibt beim Zurückgeben ein Gewinn|kostet das Eindecken weniger] – [steigt er|zieht er an|geht es aufwärts], [wird es teurer|kostet es mehr|entsteht ein Verlust].',
      ],
      pT: [
        { if: 'hat', t: ['wie weit ein Kauf-Stopp über deinen Shorts liegen könnte', 'wie stark die Auslastung steigt, wenn {erstT} um ein paar Prozent zulegt', 'ob der Leihzins deine Short-Rechnung noch trägt', 'wie viel Puffer bis {kritT} Auslastung bleibt'] },
        { if: '!hat', t: ['welche Werte im Spiel überhaupt leerverkauft werden können', 'wie Leihzins und Margin im Orderticket angezeigt werden', 'wie viel Leerverkaufsspielraum dein Depot hätte'] },
      ],
    },
    beispiel(d) {
      const f = firmen(d, 2); const hat = d.r() < 0.75; const u = d.int(0, 95);
      return { shortsT: hat ? `${f[0].symbol} (${eur(d.int(1000, 30000))}, Leihzins ${pT(d.num(0.5, 9), 1)} pro Jahr)` : null, erstT: f[0].symbol, usage: u, auslastungT: `${u} %`, kritT: '80 %', zwangT: '100 %',
        recallsT: hat && d.r() < 0.25 ? f[0].symbol : null, leihT: hat && d.r() < 0.5 ? eur(d.int(5, 800)) : null };
    },
  }),

  // ---------------------------------------------------------------- Margin
  frage('margin', {
    label: 'Margin und Kaufkraft', stichwort: 'Margin',
    vars: (d) => ({ hoch: d.usage >= 50, nutzt: d.usage > 0 }),
    rules: {
      anfT: ['Zu deiner Margin:', 'Margin-Auslastung bei dir:', 'Beim Thema Kredit und Margin:', 'Was deine Margin angeht:', 'Margin und Kaufkraft im Überblick:', 'Zur Beleihung deines Depots:', 'Mit Blick auf deine Margin:', 'Deine Margin auf einen Blick:'],
      text: ['<auftakt> <sStand> [~<sKauf>|<sGrenze>|[?shortT:<sShort>]] <tail>'],
      sStand: [
        '[Deine Margin-Auslastung|Die Auslastung deiner Margin|Dein Margin-Stand] [liegt|steht][ gerade| derzeit|] bei {auslastungT}[?hoch: – [ein hoher Wert|schon deutlich|im oberen Bereich]][?!hoch:[?nutzt:, [noch mit Luft|mit Spielraum|im ruhigen Bereich]][?!nutzt: – [du nutzt also keinen Kredit|geliehen ist also nichts|Kredit nimmst du nicht in Anspruch]]].',
        '{auslastungT} Margin-Auslastung: [So viel|So weit|In diesem Maß] [nutzt du|beanspruchst du|beleihst du] [gerade|derzeit|aktuell] [dein Depot|deinen Kreditrahmen|die Beleihung][?hoch: – [nicht wenig|eine Menge|beachtlich]|].',
      ],
      sKauf: [
        '[Deine Kaufkraft|Dein Spielraum für neue Orders|Die verfügbare Kaufkraft|Dein Rahmen für Kauforders] [liegt bei|beträgt|steht bei] {kaufkraftT}[ – darin steckt auch Kredit| (inklusive Margin)|, Kredit eingerechnet|]<stand>.',
        '{kaufkraftT} [kannst du für neue Orders einsetzen|stehen dir als Kaufkraft zur Verfügung|sind als Kaufkraft frei][ – mit Kredit gerechnet|, Margin eingeschlossen|][; jeder Euro Kredit erhöht die Auslastung| – geliehenes Geld treibt die Auslastung|].',
      ],
      sGrenze: [
        '[Ab|Oberhalb von|Jenseits von] {kritT} Auslastung wird es [kritisch|eng|ungemütlich|heikel], ab {zwangT} [wird zwangsweise glattgestellt|stellt das Spiel Positionen zwangsweise glatt|droht die Zwangsglattstellung|greift die Zwangsglattstellung][ – fallende Kurse treiben die Auslastung nach oben|; Kursverluste erhöhen die Auslastung| – schon ein schwacher Tag kann sie anheben|; bei Shorts treiben steigende Kurse sie hoch|].',
        '[Zwei Marken sind wichtig|Zwei Schwellen zählen|Merk dir zwei Werte]: {kritT} [als Warnstufe|als kritische Grenze|für Vorsicht] und {zwangT} [als harte Grenze|für die Zwangsglattstellung|als Ende der Fahnenstange][ – dazwischen wird es eng|; darüber handelt das Spiel selbst| – dann schließt das Spiel Positionen].',
        '[Steigt|Wächst|Klettert] die Auslastung auf {zwangT}, [folgt die Zwangsglattstellung|wird zwangsweise eingedeckt bzw. abgegeben|greift die Zwangsglattstellung]; [schon ab|bereits ab|ab] {kritT} [lohnt Vorsicht|wird es kritisch|ist Vorsicht angebracht].',
      ],
      sShort: [
        '[Für Leerverkäufe bleiben dir|Zum Leerverkaufen hast du|Als Rahmen für Shorts stehen dir|Für Short-Positionen sind] [noch |][rund |]{shortT}[ frei| übrig|]<stand>.',
        '{shortT} [Spielraum für Leerverkäufe|Rahmen für Short-Positionen|Leerverkaufsrahmen] [hast du noch|stehen dir offen|bleiben dir][ – auch das hängt an deiner Margin|; er schrumpft mit steigender Auslastung|].',
      ],
      pT: [
        'wie sich die Auslastung bewegt, wenn [dein größter Wert|deine größte Position|ein großer Wert] einen schwachen Tag hat',
        'wie viel Puffer bis {kritT} Auslastung bleibt',
        'ob [deine Kaufkraft|deine {kaufkraftT} Kaufkraft] [auch Kredit enthält|teils geliehen ist]',
        { if: 'hoch', t: ['welche Position die Auslastung am stärksten treibt', 'wie die Auslastung ohne den Kreditanteil aussähe'] },
        { if: '!hoch', t: ['wie die Margin-Anzeige im Depot zu lesen ist', 'wie viel Kredit deine nächste Order beanspruchen würde'] },
      ],
    },
    beispiel(d) {
      const u = d.r() < 0.3 ? 0 : d.int(1, 95);
      return { usage: u, auslastungT: `${u} %`, kaufkraftT: eur(d.int(0, 120000)), kritT: '80 %', zwangT: '100 %', shortT: d.r() < 0.5 ? eur(d.int(0, 60000)) : null };
    },
  }),

  // ---------------------------------------------------------------- Klumpen und Streuung
  frage('klumpen', {
    label: 'Streuung und Klumpenrisiko', stichwort: 'Klumpenrisiko',
    vars: (d) => ({ gross: d.top && d.topPct >= 25, wenige: d.nPos > 0 && d.nPos <= 2, leer: d.nPos === 0 }),
    rules: {
      anfT: ['Zur Streuung deines Depots:', 'Klumpenrisiko bei dir:', 'Beim Thema Verteilung:', 'Was die Streuung angeht:', 'Deine Gewichte im Depot:', 'Zur Verteilung deiner Positionen:', 'Mit Blick auf die Streuung:', 'Dein Depot nach Gewichten:'],
      text: ['<auftakt> [?leer:<sLeer>][?!leer:<sTop>] [~[?gross:<sRechnung>]|[?branche:<sBranche>]|[?wenige:<sWenige>]|<sAllg>] <tail>'],
      sLeer: ['[Positionen hast du noch keine|Dein Depot ist noch leer|Investiert ist bei dir noch nichts], [also gibt es auch kein Klumpenrisiko|ein Klumpen kann also noch nicht entstehen|die Streuung ist daher noch offen]<stand>.'],
      sTop: [
        '[Deine größte Position ist|Am schwersten wiegt|Den größten Anteil hat] {top.name} ({top.symbol}) mit {top.anteilT} [deines Depots|des Depotwerts|von {equityT}]<stand>.',
        '{top.name} [macht|bringt es auf|steht für] {top.anteilT} [deines Depotwerts|deines Depots|vom Ganzen][ – [mehr als jede andere Position|der größte Einzelwert|das Schwergewicht]|]; [insgesamt|zusammen|im Depot] [hältst du|sind es] {nPosT}.',
      ],
      sRechnung: [
        '[Fällt|Verliert|Rutscht] {top.symbol} um 10 %, [verliert dein ganzes Depot|sinkt dein Depotwert|kostet das dein Depot] [rund|etwa|ungefähr] {top.zehnT}[, also {top.depotT} des Depots| – {top.depotT} vom Gesamtwert|].',
        '[Ein Rechenbeispiel|Zur Größenordnung|Mal durchgerechnet]: 10 % Minus bei {top.name} [wären|bedeuten|ergäben] [rund|etwa] {top.zehnT} weniger im Depot, [also|das sind] {top.depotT} [deines Gesamtwerts|vom Depot|des Depotwerts].',
      ],
      sBranche: [
        '[Nach Branchen|Bei den Branchen|Schaut man auf die Branchen,] [liegt|steckt|bündelt sich] [das meiste|der größte Teil|das größte Gewicht] in {branche.name}: {branche.anteilT} ({branche.symboleT})[ – Gesetze, Zinsen oder Rohstoffpreise treffen eine Branche oft gemeinsam|; Parlamentsbeschlüsse bewegen solche Werte oft zusammen|].',
        '{branche.anteilT} [deines Depots|des Depotwerts] [entfallen auf|stecken in|liegen in] der Branche {branche.name} ({branche.symboleT})[ – mehrere Werte einer Branche streuen das Risiko kaum|, und Werte derselben Branche schwanken oft gemeinsam|].',
      ],
      sWenige: ['[Mit nur|Bei nur|Mit gerade] {nPosT} [hängt dein Ergebnis stark von einzelnen Meldungen ab|entscheidet jede einzelne Meldung viel|wiegt jede Nachricht schwer][ – mehr Werte aus verschiedenen Branchen glätten den Verlauf|; Werte aus anderen Branchen gleichen Schwankungen eher aus|].'],
      sAllg: [
        '[Viele Spieler|Manche Spieler|Erfahrene Spieler] [begrenzen|halten] eine einzelne Position [auf etwa|bei rund|bei höchstens] {grenzeT}[ des Depots|][ – das ist eine Faustregel, keine Pflicht|, als grobe Faustregel|].',
        '[Streuung|Verteilung auf mehrere Werte|Breite im Depot] [wirkt|hilft|schützt] vor allem gegen [einzelne schlechte Meldungen|den Absturz eines einzelnen Werts|Überraschungen bei einer Firma][, nicht gegen einen fallenden Gesamtmarkt| – gegen einen schwachen Gesamtmarkt hilft sie wenig|].',
      ],
      pT: [
        { if: '!leer', t: ['wie stark {top.symbol} an einem normalen Tag schwankt', 'welche Branchen in deinem Depot bisher fehlen', 'wie sich dein Depot an einem schwachen Tag von {top.name} verhalten hätte'] },
        { if: 'branche', t: ['welche Meldungen die Branche {branche.name} zuletzt bewegt haben', 'ob ein Wert aus einer anders reagierenden Branche dein Depot ausgleichen würde'] },
        { if: 'leer', t: ['wie sich ein Depot aus mehreren Branchen zusammensetzen ließe', 'welche Branchen der Markt im Spiel anbietet'] },
      ],
    },
    beispiel(d) {
      const leer = d.r() < 0.1; const f = firmen(d, 3); const p = d.int(8, 75); const b = d.one(BRANCHEN); const n = leer ? 0 : d.int(1, 12);
      return { nPos: n, nPosT: `${n} Position${n === 1 ? '' : 'en'}`, equityT: eur(d.int(30000, 250000)), topPct: p, grenzeT: '10 bis 20 %',
        top: leer ? null : { name: f[0].name, symbol: f[0].symbol, anteilT: `${p} %`, zehnT: eur(d.int(100, 9000)), depotT: pT(p / 10) },
        branche: !leer && d.r() < 0.5 ? { name: b.name, anteilT: `${d.int(45, 90)} %`, symboleT: liste(f.slice(0, 2).map((x) => x.symbol)) } : null };
    },
  }),

  // ---------------------------------------------------------------- Leistung
  frage('leistung', {
    label: 'Rendite und Bilanz', stichwort: 'Rendite',
    vars: (d) => ({ plus: d.ret >= 0 }),
    rules: {
      anfT: ['Zu deiner Bilanz:', 'Deine Rendite im Überblick:', 'Beim Blick auf die Leistung:', 'Was dein Ergebnis angeht:', 'Zur Entwicklung deines Depots:', 'Deine Saisonbilanz:', 'Wie es läuft, in Zahlen:', 'Zur Performance bei dir:'],
      text: ['<auftakt> <sStand> [~<sReal>|[?best:<sBest>]|[?worst:<sWorst>]|[?quoteT:<sQuote>]] <tail>'],
      sStand: [
        '[Seit Saisonstart liegst du|In dieser Saison stehst du|Auf Saisonsicht liegst du] {retT}[?plus: im Plus][?!plus: im Minus] – [Depotwert|Gesamtwert|Stand] {equityT}, [heute|im heutigen Handel|seit dem letzten Schluss] {heuteT}.',
        '{equityT} [Depotwert|Gesamtwert] [und|bei] {retT} [seit Saisonstart|in dieser Saison|auf Saisonsicht]: [so stehst du da|das ist dein Stand|so sieht deine Bilanz aus][, heute {heuteT}|; der heutige Tag: {heuteT}|].',
      ],
      sReal: [
        '[Deine Erträge betragen|An Erträgen verbucht hast du|An Erträgen aus Handel, Dividenden und Zinsen stehen|Deine Erträge summieren sich auf] [in dieser Saison |bisher |seit Saisonstart |]{realT}[, an Gebühren {feesT} bezahlt|; die Gebühren lagen bei {feesT}| – abzüglich {feesT} Gebühren|, bei {feesT} Gebühren]<stand>.',
        '{realT} [Erträge|verbuchte Erträge|an Erträgen] und {feesT} [Gebühren|an Kosten|für Ordergebühren] [– so lautet|: das ist|ergeben] [die bisherige Rechnung|deine Bilanz aus Handel, Dividenden und Zinsen|der feste Teil deines Ergebnisses].',
      ],
      sBest: ['[Dein bester offener Posten|Am besten läuft|Vorn liegt] {best.name} mit {best.pnlT} ({best.pctT})[ – ein Buchgewinn, solange du hältst|; noch ist das ein Buchgewinn|].'],
      sWorst: ['[Am schwächsten läuft|Das Sorgenkind ist|Hinten liegt] {worst.name} mit {worst.pnlT} ({worst.pctT})[ – der Einstandspreis spielt für die weitere Entwicklung keine Rolle|; entscheidend ist die Lage, nicht der Einstand|].'],
      sQuote: ['[Von {closedT} geschlossenen Trades|Bei {closedT} abgeschlossenen Trades|Unter {closedT} beendeten Trades|Aus {closedT} glattgestellten Positionen] [waren|lagen|endeten|kamen] [genau |]{quoteT} im Plus[ – wichtiger ist, wie groß Gewinne gegen Verluste ausfallen|; die Quote allein sagt aber wenig|].'],
      pT: [
        'wie sich dein Depot im Vergleich zum WIBO-10 entwickelt hat',
        'welche Position den größten Teil [deines Ergebnisses|der Bewegung|deiner Rendite] ausmacht',
        'wie viel deiner Rendite [Gebühren|die Handelskosten] wieder [aufgezehrt haben|gekostet haben]',
        { if: 'worst', t: ['ob sich bei {worst.name} Gewinn, Rating oder Branchenlage verändert haben'] },
        { if: 'best', t: ['wodurch {best.name} zuletzt so gut gelaufen ist'] },
      ],
    },
    beispiel(d) {
      const f = firmen(d, 2); const r = d.num(-25, 30);
      return { ret: r, retT: sp(r), equityT: eur(d.int(30000, 250000)), heuteT: sp(d.num(-4, 4)), realT: seur(d.int(-8000, 15000)), feesT: eur(d.int(0, 2000)),
        best: d.r() < 0.6 ? { name: f[0].name, pnlT: seur(d.int(100, 8000)), pctT: sp(d.num(1, 60)) } : null,
        worst: d.r() < 0.6 ? { name: f[1].name, pnlT: seur(-d.int(100, 8000)), pctT: sp(-d.num(1, 60)) } : null,
        closedT: String(d.int(5, 80)), quoteT: d.r() < 0.5 ? `${d.int(20, 80)} %` : null };
    },
  }),

  // ---------------------------------------------------------------- Bargeld
  frage('bargeld', {
    label: 'Bargeld und Kaufkraft', stichwort: 'Kaufkraft',
    vars: (d) => ({ viel: d.pct >= 70, wenig: d.pct < 10, leer: d.nPos === 0 }),
    rules: {
      anfT: ['Zu deinem Bargeld:', 'Bargeld und Kaufkraft bei dir:', 'Beim Thema Liquidität:', 'Was dein freies Geld angeht:', 'Dein Kontostand im Überblick:', 'Zur Cash-Quote bei dir:', 'Mit Blick auf dein Bargeld:', 'Dein Bargeld auf einen Blick:'],
      text: ['<auftakt> <sStand> [~<sKauf>|[?reserviertT:<sRes>]|<sEinordnung>] <tail>'],
      sStand: [
        '[Du hältst|Auf deinem Konto liegen|Als Bargeld hast du] {cashT}[, das sind {anteilT} deines Depotwerts von {equityT}| – {anteilT} von {equityT} Depotwert|]<stand>.',
        '{anteilT} [deines Depots|deines Gesamtwerts|vom Depotwert] [sind Bargeld|liegen als Bargeld|stecken in Bargeld]: {cashT} [von|bei] {equityT}[?leer:, investiert ist noch nichts|].',
      ],
      sKauf: [
        '[Deine Kaufkraft liegt|Die Kaufkraft für neue Orders liegt|Dein Spielraum für Aufträge liegt|Deine verfügbare Kaufkraft steht] [gerade |derzeit |]bei {kaufkraftT}[ – darin steckt auch Margin|; das schließt den Kreditrahmen ein| – Kredit inklusive|]<stand>.',
        '{kaufkraftT} [Kaufkraft|Spielraum für neue Orders|verfügbares Geld für Aufträge] [hast du|stehen dir zur Verfügung|bleiben dir][ – mit Margin gerechnet|, den Kreditrahmen eingeschlossen|][ im Moment| derzeit|].',
      ],
      sRes: [
        '[Für offene Kauforders reserviert sind|Gebunden in offenen Orders sind|Vorgemerkt für wartende Aufträge sind|In offenen Kauforders stecken] [bei dir |gerade |]{reserviertT}[ – dieses Geld ist schon verplant|; das steht erst nach Ausführung oder Löschung wieder frei| – solange die Orders liegen, ist es gebunden|].',
        '{reserviertT} [sind|liegen] [für offene Kauforders|für wartende Aufträge|in offenen Orders] [reserviert|gebunden|vorgemerkt][ und stehen erst nach Ausführung oder Löschung wieder frei| – verplantes Geld|].',
      ],
      sEinordnung: [
        { if: 'viel', t: ['[Bargeld|Geld auf dem Konto|Ein hoher Bargeldanteil] [schwankt nicht|ist stabil|bleibt ruhig], bringt aber [nur den Guthabenzins|nur wenig Zins|kaum Ertrag][ – in fallenden Märkten ein Vorteil, in steigenden ein Nachteil gegenüber dem Index|; gegenüber dem WIBO-10 hängt das an der Marktrichtung|].'] },
        { if: 'wenig', t: ['[Viel Puffer bleibt|Viel Reserve bleibt|Viel Spielraum bleibt] [so|damit|dann] nicht[ – für Gelegenheiten oder Nachschüsse fehlt ein Polster|; Gebühren und Nachschüsse brauchen aber etwas Luft|].'] },
        { if: '!viel & !wenig', t: ['[Das ist eine|So ergibt sich eine|Das bedeutet eine|Daraus folgt eine] [mittlere|ausgewogene|gemischte|maßvolle] Aufteilung zwischen Bargeld und [Positionen|Wertpapieren|investiertem Geld][ – Schwankungen treffen nur den investierten Teil|; der Bargeldanteil dämpft Schwankungen| – ein Teil bleibt ruhig, der Rest arbeitet|].'] },
      ],
      pT: [
        'wie viel Bargeld du als [Puffer|Reserve|Polster] für [Gebühren und Nachschüsse|schwache Tage|neue Ideen] behalten willst',
        'wie sich dein Bargeldanteil seit [Saisonstart|letzter Woche|den letzten Handelstagen] verändert hat',
        'ob offene Orders Geld binden, das du [anders verplant hast|gar nicht mehr brauchst|vergessen hast]',
        'wie dein Depot im Vergleich zum WIBO-10 mit {anteilT} Bargeld abschneidet',
      ],
    },
    beispiel(d) {
      const p = d.int(0, 100); const n = p >= 98 ? 0 : d.int(1, 12);
      return { pct: p, anteilT: `${p} %`, cashT: eur(d.int(0, 200000)), equityT: eur(d.int(30000, 250000)), kaufkraftT: eur(d.int(0, 250000)), nPos: n, reserviertT: d.r() < 0.3 ? eur(d.int(100, 20000)) : null };
    },
  }),

  // ---------------------------------------------------------------- Dividende
  frage('dividende', {
    label: 'Dividenden', stichwort: 'Dividende',
    vars: (d) => ({ hat: d.divN > 0 }),
    rules: {
      anfT: ['Zu deinen Dividenden:', 'Dividenden in deinem Depot:', 'Beim Thema Ausschüttungen:', 'Was die Dividenden angeht:', 'Ausschüttungen bei dir:', 'Zur Dividende in deinem Depot:', 'Mit Blick auf Dividenden:', 'Deine Dividenden auf einen Blick:'],
      text: ['<auftakt> [?hat:<sHat>][?!hat:<sKein>] [~[?erhaltenT:<sErhalten>]|[?naechst:<sNaechst>]|<sMech>] <tail>'],
      sHat: [
        '[Dividende zahlen in deinem Depot|Ausschüttungen bekommst du von|Dividendenzahler bei dir sind] {divT}<stand>.',
        '{divT}: [Das sind|So heißen|Hier stehen] [deine Dividendenwerte|die Ausschüttungen in deinem Depot|deine Dividendenzahler][, Rendite jeweils auf den aktuellen Kurs gerechnet| – die Rendite bezieht sich auf den aktuellen Kurs|].',
      ],
      sKein: ['[Keine deiner Positionen zahlt derzeit Dividende|Dividenden bekommst du im Moment keine|In deinem Depot steckt aktuell kein Dividendenzahler]<stand>[?nPos: – deine Werte setzen eher auf Wachstum|][?!nPos: – Positionen hast du ja noch keine|].'],
      sErhalten: ['[In dieser Saison hast du|Seit Saisonstart sind dir|Bisher hast du] {erhaltenT} [an Dividenden erhalten|Dividende gutgeschrieben bekommen|aus Ausschüttungen eingenommen][ aus {erhaltenN} Zahlungen|, verteilt auf {erhaltenN} Buchungen|].'],
      sNaechst: ['[Als Nächstes|Demnächst|Der nächste Termin]: {naechst.name} hat [{naechst.tageT}|{naechst.tageT} seinen] Ex-Tag[ – an diesem Tag sinkt der Kurs um die Dividende|; dann wird der Kurs um den Betrag bereinigt|].'],
      sMech: [
        'Am Ex-Tag [sinkt der Kurs um die Dividende|fällt der Kurs rechnerisch um die Dividende|wird der Kurs um die Dividende bereinigt]; [unterm Strich|zusammengerechnet|in Summe] [bleibt dein Vermögen also gleich|ändert sich dein Vermögen dadurch nicht|ist die Ausschüttung also kein Geschenk][ – das Geld wandert nur vom Kurs aufs Konto|, nur liegt ein Teil jetzt als Bargeld vor|].',
        '[Wichtig zu wissen|Gut zu wissen|Zur Mechanik]: Am Ex-Tag [löscht das Spiel ruhende Orders auf den Wert|werden ruhende Orders auf den Wert gelöscht|verfallen ruhende Orders auf den Wert][, und Stopps werden um die Dividende angepasst| – Stopps rücken um die Dividende nach|; Stopps werden um den Betrag verschoben].',
        '[Leerverkäufer|Wer short ist,] [zahlen|zahlt] die Dividende[ an den Verleiher|]; [wer die Aktie hält|wer long ist|Halter], [bekommt sie|erhält sie] [aufs Konto|als Bargeld|gutgeschrieben][ – sofern die Steuer nichts einbehält|, abzüglich möglicher Steuer|].',
      ],
      pT: [
        { if: 'hat', t: ['wann {ersterT} den nächsten Ex-Tag hat', 'wie hoch die Dividendenrendite von {ersterT} im Vergleich zur Branche ist', 'ob die Dividende von {ersterT} zuletzt erhöht oder gesenkt wurde'] },
        { if: '!hat', t: ['welche Firmen im Spiel Dividende zahlen', 'wo die Firmenseite Dividende und Ex-Tag anzeigt', 'wie der Termine-Kalender Ex-Tage ankündigt'] },
      ],
    },
    beispiel(d) {
      const f = firmen(d, 3); const n = d.r() < 0.25 ? 0 : d.int(1, 3); const g = d.r() < 0.5;
      return { divN: n, nPos: n || d.int(0, 5), ersterT: f[0].name, divT: n ? liste(f.slice(0, n).map((x) => `${x.symbol} (${nf(d.num(0.1, 3, 2), 2)} € je Aktie, Rendite ${pT(d.num(0.5, 7), 1)})`)) : null,
        erhaltenT: g ? eur(d.int(20, 5000)) : null, erhaltenN: g ? d.int(1, 12) : null,
        naechst: n && d.r() < 0.5 ? { name: f[0].name, tageT: d.one(['in 2 Handelstagen', 'in 5 Handelstagen', 'morgen', 'in 11 Handelstagen']) } : null };
    },
  }),

  // ---------------------------------------------------------------- Steuer
  frage('steuer', {
    label: 'Steuer', stichwort: 'Abgeltungsteuer',
    vars: (d) => ({ an: !!d.on }),
    rules: {
      anfT: ['Zu deinen Steuern:', 'Steuer in deinem Depot:', 'Beim Thema Abgeltungsteuer:', 'Was die Steuer angeht:', 'Deine Steuerlage im Überblick:', 'Zum Freibetrag bei dir:', 'Mit Blick auf die Steuer:', 'Steuern auf einen Blick:'],
      text: ['<auftakt> [?an:<sAn>][?!an:<sAus>] [~[?an:<sFrei>]|[?an & verlTopfT:<sTopf>]|[?an & latentT:<sLatent>]|<sMech>] <tail>'],
      sAn: [
        '[Einbehalten wurden bei dir bisher|An Steuer hast du in dieser Saison|Die Bank hat dir bisher] {gezahltT} [an Steuer|einbehalten|abgezogen][?erstattetT:, erstattet {erstattetT}|]<stand>.',
        '{gezahltT} Steuer [bisher|in dieser Saison|seit Saisonstart][?erstattetT:, {erstattetT} zurück|]: [So steht|So lautet|Das ist] [dein Steuerkonto|deine Steuerbilanz|die Rechnung mit dem Fiskus von Wiborien][ bei einem Satz von {satzT}|, Satz {satzT}|].',
      ],
      sAus: ['[Die Steuer ist im Spiel gerade ausgeschaltet|Steuern fallen in dieser Saison nicht an|Eine Steuer wird derzeit nicht erhoben][?naechste: – sie gilt ab der nächsten Saison|][?!naechste:, Gewinne bleiben also unversteuert|].'],
      sFrei: ['[Von deinem Freibetrag ({freiT}) sind|Vom Freibetrag über {freiT} sind|Von {freiT} Freibetrag sind] [noch|aktuell|jetzt] {freiRestT} [frei|übrig|ungenutzt][ – bis dahin bleibt Ertrag steuerfrei|; erst danach wird einbehalten|].'],
      sTopf: [
        '[Im Verlusttopf liegen|In deinem Verlusttopf stehen|Als Verlust vorgemerkt sind|Zum Verrechnen bereit liegen] [bei dir |derzeit |]{verlTopfT}[ – spätere Gewinne werden damit zuerst verrechnet|; sie mindern künftige Steuer im selben Steuerjahr| – sie senken die Steuer auf künftige Gewinne|].',
        '{verlTopfT} [Verlust|an Verlusten] [stehen zum Verrechnen bereit|liegen im Verlusttopf|sind vorgemerkt][ – kommt ein Gewinn, wird zuerst damit verrechnet|; ein späterer Gewinn bleibt bis zu dieser Höhe steuerfrei|].',
      ],
      sLatent: ['[Auf deine offenen Buchgewinne|Auf die nicht realisierten Gewinne|Für noch offene Gewinne] [fielen beim Verkauf heute|würden bei Realisierung|kämen bei einer Glattstellung] [etwa|rund|ungefähr] {latentT} Steuer [an|hinzu|dazu][ – das ist nur ein Rechenwert|; noch ist nichts fällig|].'],
      sMech: [
        'Die Steuer [behält die Bank|zieht das Spiel] [direkt bei jeder Realisierung|sofort beim Gewinn|gleich bei der Ausführung] ein und [erstattet sie|gibt sie zurück], wenn [im selben Steuerjahr|in derselben Saison] [später Verluste entstehen|danach Verluste anfallen][ – ein Steuerjahr ist eine Saison|; das Steuerjahr entspricht der Saison|].',
        '[Battle-Depots|Depots in Battles|Duell-Depots] [sind steuerfrei|zahlen keine Steuer|bleiben ohne Steuer]; [versteuert wird|Steuer fällt an] nur im Hauptdepot[ – Clanfonds versteuern erst beim Anleger| und beim Anteilseigner eines Clanfonds|].',
      ],
      pT: [
        { if: 'an', t: ['wie viel Freibetrag nach deinem nächsten Gewinn noch übrig wäre', 'wie Gewinne und Verluste der Saison bei dir verrechnet wurden', 'wo das Depot den Steuerstand mit Freibetrag und Verlusttopf zeigt'] },
        { if: '!an', t: ['ab wann die Steuer im Spiel gelten würde', 'wo das Depot den Steuerstand anzeigt, sobald sie gilt'] },
        'wie [die Steuer|der Steuerabzug|die einbehaltene Steuer] im Orderticket vor einer [Glattstellung|Order|Realisierung] angezeigt wird',
        'wie viel [deiner Gewinne|deines Ertrags|deiner Rendite] nach Steuer übrig bleibt',
      ],
    },
    beispiel(d) {
      const on = d.r() < 0.8;
      return { on, naechste: !on && d.r() < 0.5, satzT: '25 %', freiT: eur(1000), freiRestT: eur(d.int(0, 1000)), gezahltT: eur(d.int(0, 6000)), erstattetT: d.r() < 0.4 ? eur(d.int(10, 2000)) : null,
        verlTopfT: d.r() < 0.4 ? eur(d.int(10, 9000)) : null, latentT: d.r() < 0.5 ? eur(d.int(10, 5000)) : null };
    },
  }),

  // ---------------------------------------------------------------- Fonds und ETF
  frage('fonds', {
    label: 'Fonds und ETF', stichwort: 'ETF',
    vars: (d) => ({ hatEtf: !!d.etfT, hatClan: !!d.clan, nichts: !d.etfT && !d.clan }),
    rules: {
      anfT: ['Zu deinen Fonds:', 'ETF und Fonds bei dir:', 'Beim Thema Indexfonds:', 'Was deine Fondsanteile angeht:', 'Fonds in deinem Depot:', 'Zu ETF und Clanfonds:', 'Mit Blick auf deine Fonds:', 'Deine Fonds auf einen Blick:'],
      text: ['<auftakt> [?hatEtf:<sEtf>][?hatClan: <sClan>][?nichts: <sNichts>] [~<sMech>|[?hatEtf:<sKosten>]] <tail>'],
      sEtf: [
        '[An Indexfonds hältst du|Als ETF liegen bei dir|In ETF steckst du mit] {etfT}<stand>.',
        '{etfT}: [Das sind|So heißen|Hier stehen] deine [ETF-Positionen|Indexfonds|Fondsanteile an der Börse][ – zusammen {etfAnteilT} deines Depots|, gemeinsam {etfAnteilT} vom Depotwert|].',
      ],
      sClan: ['[Im Fonds deines Clans|Am Clanfonds von|Über den Fonds von] {clan.name} [hältst du Anteile im Wert von|bist du beteiligt mit|besitzt du Anteile über] {clan.wertT}[ – sie zählen zu deinem Depotwert|; der Wert fließt in deinen Depotwert ein|].'],
      sNichts: ['[Fondsanteile hast du gerade keine|Einen ETF hältst du im Moment nicht|In deinem Depot steckt derzeit kein Fonds][, weder an der Börse noch im Clan| – weder Indexfonds noch Clanfonds|]<stand>.'],
      sMech: [
        'Ein ETF [bildet einen Index nach|enthält viele Aktien auf einmal|bündelt mehrere Werte] – [eine Order bringt|ein Anteil bringt|mit einem Auftrag bekommst du] [also gleich die ganze Streuung|so die Streuung des Index|mehrere Firmen auf einmal][, gegen eine laufende Gebühr (TER)|; dafür fällt eine jährliche Kostenquote an|].',
        '[Der Börsenkurs eines ETF|Der Preis eines Fondsanteils|Der Kurs am Markt] [kann leicht vom inneren Wert (NAV) abweichen|weicht manchmal etwas vom Anteilswert ab|liegt mal über, mal unter dem inneren Wert][ – Aufschlag oder Abschlag zeigt die Produktseite|; die Produktseite nennt den Unterschied|].',
        '[Dividenden der enthaltenen Aktien|Die Ausschüttungen der Fondswerte|Erträge der Aktien im ETF] [sammelt der Fonds|landen erst im Fonds] und [schüttet sie|zahlt sie] [gebündelt|zu festen Terminen|später] aus[ – auch dafür gibt es einen Ex-Tag|; der Termin steht auf der Produktseite|].',
      ],
      sKosten: ['[Die Kostenquote|Die TER|Die jährliche Kostenquote] [deines größten ETF|von {etf1}] [liegt bei|beträgt|steht bei] {terT} im Jahr[ – sie steckt im Kurs, nicht in einer eigenen Buchung|; sie wird laufend im Anteilswert verrechnet|].'],
      pT: [
        { if: 'hatEtf', t: ['wie stark {etf1} gerade vom inneren Wert abweicht', 'welche Firmen in {etf1} am schwersten wiegen', 'ob deine Einzelwerte sich mit dem Inhalt von {etf1} überschneiden'] },
        { if: 'hatClan', t: ['wie sich der Anteilswert des Clanfonds von {clan.name} zuletzt entwickelt hat', 'wie der Clanfonds von {clan.name} gerade verteilt ist'] },
        { if: 'nichts', t: ['welche ETF das Spiel anbietet und was sie enthalten', 'wie ein ETF auf der Produktseite beschrieben ist', 'ob dein Clan einen Fonds betreibt'] },
      ],
    },
    beispiel(d) {
      const e = d.r() < 0.6; const c = d.r() < 0.35;
      const etfs = d.some(['Wiborien Top 10 ETF (EW10)', 'Technologie-ETF (ETECH)', 'Gesamtmarkt-ETF (EWALL)', 'Versorger-ETF (EVERS)'], d.int(1, 2));
      return { etfT: e ? liste(etfs.map((x) => `${x}, ${eur(d.int(1000, 40000))}`)) : null, etf1: etfs[0].replace(/ \(.*\)$/, ''), etfAnteilT: `${d.int(2, 60)} %`, terT: pT(d.num(0.1, 0.6, 2), 2),
        clan: c ? { name: d.one(['Hafenbullen', 'Kursgold', 'Zinswerk', 'Möwenrunde']), wertT: eur(d.int(500, 30000)) } : null };
    },
  }),

  // ---------------------------------------------------------------- eigene Firma
  frage('firma', {
    label: 'eigene Firma', stichwort: 'Spielerfirma',
    vars: (d) => ({ hat: !!d.firma, notiert: d.firma?.status === 'listed', plus: (d.firma?.delta ?? 0) >= 0 }),
    rules: {
      anfT: ['Zu deiner Firma:', 'Deine Firma im Überblick:', 'Beim Thema eigene Firma:', 'Was deine Gründung angeht:', 'Zu deinem Unternehmen:', 'Deine Beteiligung auf einen Blick:', 'Mit Blick auf deine Firma:', 'Zur Spielerfirma bei dir:'],
      text: ['<auftakt> [?hat:<sHat>][?!hat:<sKein>] [~[?hat:<sWert>]|[?hat:<sStatus>]|<sMech>] <tail>'],
      sHat: [
        '[Du bist beteiligt an|Gegründet hast du|Deine Firma heißt] {firma.name} ({firma.symbol})[, Anteil {firma.anteilT}|; dein Anteil liegt bei {firma.anteilT}|]<stand>.',
        '{firma.name} ({firma.symbol}): [Das ist|So heißt|Hier steckt] [deine Firma|dein Unternehmen im Spiel|deine Gründung][, an der du {firma.anteilT} hältst| mit deinem Anteil von {firma.anteilT}|].',
      ],
      sKein: ['[Eine eigene Firma hast du im Moment nicht|Gegründet hast du bisher nichts|An einer Spielerfirma bist du derzeit nicht beteiligt]<stand>[ – die Gründung steht unter „Firma“| – der Bereich „Firma“ erklärt die Gründung|].'],
      sWert: ['[Deine Beteiligung|Dein Anteil|Dein Firmenanteil] [ist|steht bei|liegt bei] {firma.wertT}[ wert|]; [zum Depotwert trägt sie|für die Rangliste zählt|seit Saisonstart bringt sie] {firma.deltaT}[ bei|][?plus: – ein Plus seit Saisonbeginn|][?!plus: – ein Minus seit Saisonbeginn|].'],
      sStatus: [
        { if: 'notiert', t: ['[{firma.name} ist börsennotiert|Deine Firma notiert an der Börse|Die Aktie von {firma.name} wird gehandelt] – [für den Beteiligungswert zählt der Kurs|bewertet wird mit dem Kurs|der Kurs bestimmt deinen Anteil][ ohne Prognose-Aufschlag|, bereinigt um Prognosen|].'] },
        { if: '!notiert', t: ['[{firma.name} ist noch nicht an der Börse|Deine Firma notiert noch nicht|Vor dem Börsengang] [zählt der Anteilswert|bewertet das Spiel mit dem Anteilswert|gilt der Anteilswert je Aktie][ – zu drei Vierteln geschätzter Marktwert, zu einem Viertel Buchwert|, ein Mischwert aus Marktwert und Buchwert|].'] },
      ],
      sMech: [
        '[Als Gründer|Als Insider|Mit eigener Firma] [darfst du|kannst du] mit der eigenen Aktie nicht frei handeln[ – Insiderregeln gelten auch im Spiel|; es gilt eine Sperrfrist|].',
        '[Deine Firma|Eine Spielerfirma] [wächst über|lebt von|entwickelt sich durch] Entscheidungen zu [Personal, Produkten und Kapital|Mitarbeitern, Forschung und Finanzierung|Kunden, Standorten und Geld][ – der Leitstand zeigt die Lage|; die Firmenansicht zeigt alles Weitere|].',
      ],
      pT: [
        { if: 'hat', t: ['wie sich der Buchwert von {firma.name} im letzten Quartal verändert hat', 'welche Entscheidungen bei {firma.name} gerade offen sind', 'wie {firma.name} im Branchenvergleich dasteht'] },
        { if: '!hat', t: ['was eine Gründung im Spiel kostet und voraussetzt', 'wie andere Spielerfirmen in der Firmenliga dastehen'] },
      ],
    },
    beispiel(d) {
      const h = d.r() < 0.75; const dl = d.int(-9000, 15000);
      const nm = d.one(['Brückstedt Robotik AG', 'Talheimer Feinkost GmbH', 'Möwenhafen Logistik AG', 'Nordlicht Solar AG', 'Wiborger Spielwerk AG', 'Silberau Medizintechnik AG']);
      return { firma: h ? { name: nm, symbol: nm.slice(0, 4).toUpperCase(), status: d.r() < 0.5 ? 'listed' : 'startup', anteilT: `${d.int(10, 100)} %`, wertT: eur(d.int(1000, 90000)), delta: dl, deltaT: seur(dl) } : null };
    },
  }),

  // ---------------------------------------------------------------- Krypto
  frage('krypto', {
    label: 'Krypto', stichwort: 'WiboCoin',
    vars: (d) => ({ hat: !!d.pos, grenze: !!d.on }),
    rules: {
      anfT: ['Zu deinen Krypto-Werten:', 'WiboCoin in deinem Depot:', 'Beim Thema Krypto:', 'Was den WiboCoin angeht:', 'Krypto bei dir im Überblick:', 'Zur Krypto-Grenze bei dir:', 'Mit Blick auf Krypto:', 'Krypto auf einen Blick:'],
      text: ['<auftakt> [?hat:<sHat>][?!hat:<sKein>] [~[?grenze:<sGrenze>]|<sMech>|[?coinT:<sHeute>]] <tail>'],
      sHat: [
        '[Du hältst|In deinem Depot liegen|Bei dir stecken] {pos.wertT} in {pos.name}[, das sind {pos.anteilT} deines Depots| – {pos.anteilT} des Depotwerts|]<stand>.',
        '{pos.name} [macht|bringt es auf|steht für] {pos.anteilT} [deines Depots|deines Depotwerts|vom Ganzen][, also {pos.wertT}| mit {pos.wertT}|].',
      ],
      sKein: ['[Krypto hältst du gerade nicht|Einen WiboCoin hast du im Moment nicht|Im Depot steckt derzeit nichts aus dem Kryptomarkt]<stand>[ – Schwankungen dort betreffen dich also nicht|, die Kurssprünge dort lassen dein Depot kalt|].'],
      sGrenze: [
        '[Höchstens|Maximal|Nicht mehr als] {pctT} [deines Depotwerts|vom Depotwert|deines Vermögens] [dürfen in Krypto stecken|sind für Krypto erlaubt|darf Krypto ausmachen] – [bei dir sind das|für dich bedeutet das|das ergibt] {capT}[, genutzt {heldT}, frei {roomT}|; gehalten {heldT}, Spielraum {roomT}|].',
        '[Bis zur Krypto-Grenze bleiben dir|Spielraum für Krypto hast du noch|Frei für Krypto sind noch|Unter der Krypto-Grenze ist noch Platz für] {roomT} [von|bei einer Grenze von|innerhalb von] {capT} ({pctT} des Depotwerts)[ – darüber lehnt das Spiel Käufe ab|; mehr nimmt das Orderticket nicht an| – jenseits davon stoppt das Orderticket|].',
      ],
      sHeute: [
        '[Der WiboCoin|Der Coin|Der Kryptowert des Spiels] [steht heute bei|liegt heute bei|kommt heute auf|bewegt sich heute um] {coinT}[ gegenüber dem Vortag| seit gestern|][ – Kryptowerte schwanken deutlich stärker als Aktien|; Ausschläge von mehreren Prozent am Tag sind dort normal| – viel Bewegung für einen einzigen Tag|].',
        '{coinT} [heute|seit dem Vortag|im Tagesvergleich] [beim WiboCoin|für den WiboCoin|steht beim Coin][ – [für Krypto ein gewöhnlicher Tag|bei Krypto nichts Ungewöhnliches|typisch für diesen Markt]|].',
      ],
      sMech: [
        '[Krypto|Der WiboCoin|Der Kryptomarkt] [handelt im Spiel rund um die Uhr|ist auch abends und am Wochenende handelbar|kennt keinen Börsenschluss|schläft im Spiel nie][ – auch nachts kann sich der Kurs bewegen|; Bewegungen über Nacht sind daher häufig| – morgens sieht der Kurs oft anders aus als abends|], [anders als Aktien|im Gegensatz zu den Aktien|während Aktien Pausen haben].',
        'Den WiboCoin [kann man nicht leerverkaufen|kannst du nicht shorten|darf im Spiel niemand leerverkaufen][ – es gibt nur Long-Positionen|; nur eigene Bestände lassen sich handeln|], und [seine Schwankung|seine Volatilität|sein Auf und Ab] [übertrifft|übersteigt|überragt] [die von Aktien|die der meisten Aktien|die des Leitindex] [deutlich|um ein Vielfaches|bei Weitem].',
      ],
      pT: [
        { if: 'hat', t: ['wie stark {pos.name} an einem normalen Tag schwankt', 'wie nah dein Krypto-Anteil an der Grenze von {pctT} liegt', 'wie sich {pos.name} über das Wochenende bewegt hat'] },
        { if: '!hat', t: ['wie die Krypto-Grenze im Orderticket angezeigt wird', 'wie stark der WiboCoin im Vergleich zum WIBO-10 schwankt'] },
      ],
    },
    beispiel(d) {
      const h = d.r() < 0.6; const on = d.r() < 0.8;
      return { pos: h ? { name: 'WiboCoin', wertT: eur(d.int(200, 20000)), anteilT: `${d.int(1, 20)} %` } : null, on, pctT: `${d.int(10, 25)} %`, ...(() => { const cap = d.int(5000, 60000), held = h ? d.int(0, cap) : 0; return { capT: eur(cap), heldT: eur(held), roomT: eur(cap - held) }; })(), coinT: d.r() < 0.6 ? sp(d.num(-9, 9)) : null };
    },
  }),

  // ---------------------------------------------------------------- Abendhandel und Wochenende
  frage('abendhandel', {
    label: 'Abendhandel und Wochenende', stichwort: 'Abendhandel',
    vars: (d) => ({ jetztAbend: d.jetzt === 'evening', jetztWe: d.jetzt === 'weekend', zu: !d.jetzt }),
    rules: {
      anfT: ['Zum Abendhandel:', 'Handelszeiten im Spiel:', 'Beim Thema Wochenende:', 'Was den Handel nach Schluss angeht:', 'Abend- und Wochenendhandel:', 'Zur Frage, wann gehandelt wird:', 'Mit Blick auf die Handelszeiten:', 'Außerhalb der Börsenzeit:'],
      text: ['<auftakt> <sJetzt> [~<sRegel>|[?offenT:<sOffen>]|[?allDayT:<sAllDay>]|<sMech>] <tail>'],
      sJetzt: [
        { if: 'jetztAbend', t: ['[Gerade läuft|Jetzt läuft|Im Moment läuft] der Abendhandel[ – gehandelt wird mit dem Market Maker|; Preise stellt jetzt der Market Maker|]<stand>.'] },
        { if: 'jetztWe', t: ['[Gerade läuft|Jetzt läuft|Im Moment läuft] der Wochenendhandel[ – mit breiteren Spannen als unter der Woche|; die Spannen sind breiter als werktags|]<stand>.'] },
        { if: 'zu', t: ['[Im Moment|Gerade|Jetzt] [ist kein Handel möglich|ruht der Handel|läuft kein Handel] [außer bei Werten, die rund um die Uhr handeln|bis auf die Werte, die rund um die Uhr handeln|abgesehen von Krypto][; Orders warten bis zur nächsten Sitzung| – Orders liegen bis zur nächsten Sitzung bereit|].'] },
      ],
      sRegel: [
        '[Der Abendhandel ist|Auf diesem Server ist der Abendhandel|In den Einstellungen des Spiels ist der Abendhandel|Für dich ist der Abendhandel] [derzeit |gerade |]{abendT}[, der Wochenendhandel {wochenendeT}|; am Wochenende ist der Handel {wochenendeT}| und der Wochenendhandel {wochenendeT}][ – so hat es die Spielleitung eingestellt|; das legt die Spielleitung fest|].',
      ],
      sOffen: [
        '[Bei dir stehen|Im Buch liegen von dir|Auf Ausführung warten bei dir|Noch nicht erledigt sind bei dir] [gerade |derzeit |]{offenT}[ – sie handeln erst, wenn wieder ein Markt läuft| – ohne laufende Sitzung warten sie auf die nächste|; ausgeführt wird erst bei passendem Gegenüber|].',
        '{offenT} [liegen von dir im Buch|warten bei dir auf Ausführung|stehen bei dir noch aus][ – [abends|am Wochenende|außerhalb der Hauptsitzung] [handelt dafür der Market Maker|kann es anders laufen als tagsüber|gelten breitere Spannen]|].',
      ],
      sAllDay: [
        '[Rund um die Uhr handelbar ist bei dir|Ohne Börsenschluss handelt bei dir|Auch nachts bewegt sich bei dir|Ganz ohne Pause läuft bei dir] [vor allem |zum Beispiel |]{allDayT}[ – dort kann sich der Kurs jederzeit ändern|; Bewegungen über Nacht sind dort normal| – auch sonntags|].',
        '{allDayT} [kennt keinen Börsenschluss|handelt auch nachts und am Wochenende|läuft rund um die Uhr][ – [dein Depotwert|dein Gesamtwert|der Wert dieser Position] kann sich also [jederzeit|auch nachts|am Wochenende] bewegen|].',
      ],
      sMech: [
        '[Außerhalb der Hauptsitzung|Abends und am Wochenende|Nach Börsenschluss|Wenn die Hauptbörse ruht,] [stellt ein Market Maker die Preise|handelst du gegen einen Market Maker|kommen die Preise vom Market Maker|übernimmt ein Market Maker den Handel][ – mit breiteren Spannen als tagsüber|; die Spanne zwischen Geld und Brief ist dann größer| – das Orderbuch der Hauptsitzung ruht so lange|].',
        '[Der Depotwert|Die Bewertung im Depot|Rangliste und Depot] [nutzt abends|rechnen abends mit|zeigen abends] den Bewertungskurs[ des Market Makers|, die Mitte des Market Makers|][ – darum kann sich der Wert auch nach Schluss bewegen|; das erklärt Bewegungen nach Schluss|].',
      ],
      pT: [
        'wann [die nächste Sitzung|der nächste Handelstag|die Eröffnungsauktion] beginnt',
        'wie breit die Spanne zwischen Geld und Brief [abends|außerhalb der Hauptsitzung|gerade] ist',
        { if: 'offenT', t: ['ob deine offenen Orders auch in der nächsten Sitzung noch passen'] },
        { if: 'allDayT', t: ['wie stark sich {allDayT} über das Wochenende bewegt'] },
      ],
    },
    beispiel(d) {
      const j = d.one(['evening', 'weekend', null, null]);
      return { jetzt: j, abendT: d.one(['eingeschaltet', 'ausgeschaltet']), wochenendeT: d.one(['eingeschaltet', 'ausgeschaltet']), offenT: d.r() < 0.5 ? `${d.int(1, 6)} offene Orders` : null, allDayT: d.r() < 0.3 ? 'WiboCoin' : null };
    },
  }),

  // ---------------------------------------------------------------- Battles und Turniere
  frage('battle', {
    label: 'Battles und Turniere', stichwort: 'Battle',
    vars: (d) => ({ laeuft: !!d.aktiv, vorn: !!d.aktiv?.vorn, bilanz: d.spiele > 0 }),
    rules: {
      anfT: ['Zu deinen Battles:', 'Battles und Turniere bei dir:', 'Beim Thema Duelle:', 'Was deine Battles angeht:', 'Deine Duelle im Überblick:', 'Zum Wettkampf bei dir:', 'Mit Blick auf deine Battles:', 'Deine Battle-Bilanz:'],
      text: ['<auftakt> [?laeuft:<sLaeuft>][?!laeuft:<sKein>] [~[?bilanz:<sBilanz>]|<sElo>|[?turnier:<sTurnier>]|<sMech>] <tail>'],
      sLaeuft: [
        '[Gerade läuft|Aktiv ist|Im Gange ist] dein Battle gegen {aktiv.gegner}: [du|deine Seite] {aktiv.ichT}, [dein Gegenüber|{aktiv.gegner}|die andere Seite] {aktiv.erT}[?vorn: – [du führst|Vorsprung für dich|du liegst vorn]][?!vorn: – [du liegst hinten|{aktiv.gegner} führt|noch fehlt dir etwas]].',
        'Battle gegen {aktiv.gegner}: [{aktiv.ichT} für dich, {aktiv.erT} für die Gegenseite|du stehst bei {aktiv.ichT}, {aktiv.gegner} bei {aktiv.erT}][?vorn:[, also vorn|; das reicht im Moment|]][?!vorn:[, also hinten|; da fehlt noch etwas|]].',
      ],
      sKein: ['[Ein Battle läuft bei dir gerade nicht|Im Moment hast du kein laufendes Duell|Derzeit trittst du gegen niemanden an]<stand>[ – Herausforderungen startest du im Bereich „Battles“| – eine Partie lässt sich jederzeit starten|].'],
      sBilanz: ['[Deine Bilanz|Deine Battle-Bilanz|Dein Duell-Konto|Deine Bilanz in Duellen] [umfasst|lautet|kommt auf|zeigt] [bisher |insgesamt |]{siegeT} {siegeT|num:Sieg:Siege}, {niederlagenT} {niederlagenT|num:Niederlage:Niederlagen} und {remisT} Unentschieden[ – Rendite entscheidet, nicht die Depotgröße|; es zählt die Rendite, nicht der Betrag|].'],
      sElo: [
        '[Deine Elo-Zahl|Dein Elo-Wert|Deine Spielstärke nach Elo|Deine Wertungszahl für Duelle] [liegt bei|beträgt|steht bei] {eloT}[ – Siege gegen Stärkere bringen mehr|; ein Sieg gegen höhere Elo zählt mehr| – Niederlagen gegen Schwächere kosten mehr|; gegen Gleichstarke geht es um wenige Punkte|]<stand>.',
        '[Mit|Bei] {eloT} Elo [triffst du in der Arena meist auf|bekommst du Gegner|landest du bei Gegnern] [ähnlicher Stärke|deiner Klasse|auf Augenhöhe][ – die Warteschlange sucht passende Gegner| – so bleiben Duelle spannend|].',
      ],
      sTurnier: ['[Angemeldet bist du|Dabei bist du|Mitspielen wirst du] beim Turnier {turnier.name}[ ({turnier.statusT})|; Stand: {turnier.statusT}|][ – dort geht es im K.-o.-System weiter| – jede Runde ist ein eigenes Battle|].'],
      sMech: [
        'Im Battle [zählt die Rendite|entscheidet die Rendite|gewinnt die bessere Rendite], [nicht der Betrag|nicht die Depotgröße|unabhängig vom Startkapital][ – je nach Modus mit eigenem Depot|; in manchen Modi gibt es ein eigenes Battle-Depot|].',
        '[Battle-Depots|Depots für Duelle|Eigene Depots für ein Battle] [sind steuerfrei|zahlen keine Steuer|bleiben ohne Steuer] und [laufen getrennt vom Hauptdepot|bleiben vom Hauptdepot getrennt|haben mit dem Hauptdepot nichts zu tun][ – im Modus „Klassisch“ zählt dagegen dein Hauptdepot|; nur „Klassisch“ nutzt das Hauptdepot| – Ausnahme ist der Modus „Klassisch“|].',
        '[Elo|Die Elo-Zahl|Die Spielstärke nach Elo] [steigt|wächst] mit Siegen und [sinkt|fällt] mit Niederlagen[ – gegen stärkere Gegner gibt es mehr| – je stärker der Gegner, desto mehr zählt ein Sieg|; Unentschieden verschieben wenig|], [die Rangliste der Saison|deine Saisonwertung|dein Rang in der Saison] [bleibt davon unberührt|hängt daran nicht|ist davon getrennt].',
      ],
      pT: [
        { if: 'laeuft', t: ['wie viel Zeit im Battle gegen {aktiv.gegner} noch bleibt', 'welche Position im Duell gegen {aktiv.gegner} am meisten bewegt'] },
        'welcher Modus [zu deiner Spielweise passt|dir am meisten liegt|dir die besten Ergebnisse brachte]',
        'welche Gegner in deiner Elo-Nähe [gerade aktiv sind|in der Warteschlange stehen]',
        { if: 'turnier', t: ['wann beim Turnier {turnier.name} die nächste Runde beginnt'] },
      ],
    },
    beispiel(d) {
      const a = d.r() < 0.5; const ich = d.num(-8, 8); const er = d.num(-8, 8); const w = d.int(0, 30), l = d.int(0, 30), u = d.int(0, 6);
      return { aktiv: a ? { gegner: d.one(['Kursfuchs12', 'Lena Brückner', 'Hafenbulle7', 'Tickerkatze', 'Ole Wendt', 'Margenmeise3']), ichT: sp(ich), erT: sp(er), vorn: ich >= er } : null,
        spiele: w + l + u, siegeT: String(w), niederlagenT: String(l), remisT: String(u), eloT: String(d.int(800, 1900)),
        turnier: d.r() < 0.3 ? { name: d.one(['Herbstpokal', 'Wiborg-Cup', 'Hafenmeisterschaft', 'Winterpokal']), statusT: d.one(['Anmeldung offen', 'läuft', 'Runde 2']) } : null };
    },
  }),

  // ---------------------------------------------------------------- Rangliste
  frage('rangliste', {
    label: 'Rangliste und Liga', stichwort: 'Rangliste',
    vars: (d) => ({ hatRang: !!d.rang, fehlt: !!d.fehltT }),
    rules: {
      anfT: ['Zur Rangliste:', 'Dein Platz in der Rangliste:', 'Beim Thema Wertung:', 'Was deine Platzierung angeht:', 'Rangliste und Liga bei dir:', 'Zu deinem Rang:', 'Mit Blick auf die Tabelle:', 'Deine Platzierung auf einen Blick:'],
      text: ['<auftakt> [?hatRang:<sRang>][?!hatRang:<sOhne>] [~[?fehlt:<sFehlt>]|[?scoreT:<sScore>]|[?liga:<sLiga>]|<sMech>] <tail>'],
      sRang: [
        '[Du stehst auf Platz|Aktuell belegst du Platz|In der Rangliste bist du auf Platz] {rang.platzT} von {rang.vonT}<stand>.',
        'Platz {rang.platzT} von {rang.vonT}: [So stehst du|Das ist dein Rang|Da liegst du] [in der Rangliste|in der Saisonwertung|im Gesamtklassement][ gerade| derzeit|].',
      ],
      sOhne: ['[Einen Rang hast du noch nicht|In der Rangliste tauchst du noch nicht auf|Gewertet wirst du noch nicht]<stand>[ – dafür fehlen noch Trades|; erst ab einer Mindestzahl Trades zählst du|].'],
      sFehlt: ['[Für die Wertung brauchst du|Gewertet wirst du ab|Die Rangliste verlangt] {minT} Trades; [du hast|bei dir stehen|bisher sind es] {tradesT}[, es fehlen also {fehltT}| – noch {fehltT}|].'],
      sScore: [
        '[Deine Wertungsrendite [liegt bei|beträgt] [genau |]{scoreT}|Für die Rangliste zählt bei dir [eine Rendite von |][genau |]{scoreT}|Gewertet wird bei dir eine Rendite von [genau |]{scoreT}|In die Wertung geht bei dir [eine Rendite von |][genau |]{scoreT} ein][?abzugT: – [darin steckt ein Abzug von|abzüglich|nach einem Risikoabzug von] {abzugT} für [starke Schwankungen|große Ausschläge|ein unruhiges Depot]][?!abzugT:[, ohne Abzug für Schwankungen| – Schwankungen kosten dich nichts|; ein Risikoabzug fällt nicht an|]].',
        '[Mit|Bei] {scoreT} Wertungsrendite [rechnet die Rangliste|wirst du geführt|stehst du in der Tabelle][?abzugT:[, nach {abzugT} Abzug für Schwankungen| – {abzugT} gingen für Schwankungen ab]][?!abzugT:[, ohne Risikoabzug|, ganz ohne Abzug|]].',
      ],
      sLiga: ['[In deiner Liga|In der Liga|Ligatechnisch] [spielst du in|stehst du in|gehörst du zu] {liga}[ – oben winkt der Aufstieg, unten droht der Abstieg|; am Saisonende entscheidet die Tabelle über Auf- und Abstieg|].'],
      sMech: [
        '[Die Rangliste|Die Saisonwertung|Die Tabelle] [zählt die Wertungsrendite|wertet die Rendite mit Risikoabzug|rechnet mit einer Rendite], [die große Schwankungen etwas abwertet|bei der wilde Ausschläge Punkte kosten|die starke Schwankung bestraft|bei der ein unruhiges Depot Abzug bekommt][ – ruhige Gewinne zählen also mehr|; Glücksritter haben es dadurch schwerer|].',
        '[Bewertet wird|Die Rangliste rechnet|Gerechnet wird] mit dem [Bewertungskurs|Depotwert zum Bewertungskurs][ – abends ist das die Mitte des Market Makers| und abends mit der Mitte des Market Makers|], [Fondsanteile und Firmenbeteiligung zählen mit|inklusive Fonds und Firma|samt Fondsanteilen].',
      ],
      pT: [
        'wie groß der Abstand zu den [Plätzen vor dir|nächsten Rängen|Spielern direkt vor dir] ist',
        'welche Spieler [in deiner Nähe|um dich herum|direkt vor dir] [stehen|liegen]',
        'wie sich dein Rang [über die Woche|seit Saisonstart|in den letzten Tagen] entwickelt hat',
        'wie [die Wertungsrendite|der Risikoabzug|deine Wertung] in der Ranglistenansicht aufgeschlüsselt ist',
        { if: 'fehlt', t: ['wie du auf die fehlenden {fehltT} Trades kommst, ohne zu viele Gebühren zu zahlen'] },
        { if: 'abzugT', t: ['welche Positionen die Schwankung deines Depots [treiben|am stärksten antreiben|verursachen]', 'wie ein ruhigeres Depot den Abzug von {abzugT} verkleinern würde'] },
      ],
    },
    beispiel(d) {
      const r = d.r() < 0.75; const t = d.int(0, 40); const m = 5;
      return { rang: r ? { platzT: String(d.int(1, 400)), vonT: String(d.int(400, 900)) } : null, minT: String(m), tradesT: String(t), fehltT: t < m ? String(m - t) : null,
        scoreT: d.r() < 0.6 ? sp(d.num(-20, 30)) : null, abzugT: d.r() < 0.4 ? pT(d.num(0.1, 5), 1) : null, liga: d.r() < 0.6 ? d.one(['Bronze', 'Silber', 'Gold', 'Platin', 'Diamant']) : null };
    },
  }),

  // ---------------------------------------------------------------- Ordertypen
  frage('order', {
    label: 'Orders und Ordertypen', stichwort: 'Limit-Order',
    vars: (d) => ({ hat: d.offenN > 0 }),
    rules: {
      anfT: ['Zu deinen Orders:', 'Offene Orders bei dir:', 'Beim Thema Ordertypen:', 'Was deine Aufträge angeht:', 'Limit und Market bei dir:', 'Zum Orderbuch und deinen Aufträgen:', 'Mit Blick auf deine Orders:', 'Deine Aufträge auf einen Blick:'],
      text: ['<auftakt> [?hat:<sHat>][?!hat:<sKein>] [~<sTypen>|[?condN:<sCond>]|<sKosten>] <tail>'],
      sHat: [
        '[Bei dir stehen|Im Orderbuch liegen von dir|Auf Ausführung warten bei dir] {offenT}<stand>.',
        '{offenT}: [So viel|Das|Dies] [liegt gerade von dir im Buch|wartet bei dir auf Ausführung|ist bei dir noch offen][ – Limit-Orders ruhen, bis ein Gegenüber den Preis annimmt|; eine Limit-Order wartet auf ihren Preis|].',
      ],
      sKein: ['[Offene Orders hast du gerade keine|Im Orderbuch liegt von dir nichts|Es wartet bei dir kein Auftrag auf Ausführung]<stand>[ – alles, was du aufgegeben hast, ist erledigt|; deine Aufträge sind ausgeführt oder gelöscht|].'],
      sTypen: [
        'Eine Market-Order [handelt sofort|wird sofort ausgeführt|geht sofort durch] [zum besten verfügbaren Preis|zum nächsten Preis im Buch|zum aktuell besten Angebot], eine Limit-Order [nur zu deinem Preis oder besser|nur zum festgelegten Preis oder günstiger|erst zu deinem Wunschpreis][ – dafür kann sie liegen bleiben|; dafür ist die Ausführung nicht sicher| – sie wartet notfalls lange|].',
        '[Mit Limit|Per Limit-Order|Über ein Limit] [bestimmst du den Preis|legst du den Preis fest|setzt du die Grenze], [mit Market|per Market-Order|ohne Limit] [die Geschwindigkeit|die sofortige Ausführung|den schnellen Abschluss][ – bei dünnem Orderbuch kann Market teuer werden|; in dünnen Büchern kostet Market oft etwas|].',
        '[Teilausführungen|Teilweise ausgeführte Orders|Teilfüllungen] [kommen vor|sind möglich|passieren], wenn [nicht genug Gegenüber im Buch steht|das Orderbuch zu dünn ist|zu wenig Stücke zum Preis bereitstehen][ – der Rest wartet dann weiter|; der Rest bleibt offen|].',
      ],
      sCond: ['[Dazu {condN|num:kommt:kommen}|Zusätzlich hast du|Außerdem {condN|num:wacht:wachen} bei dir|Daneben {condN|num:ruht:ruhen}] [noch |]{condT}[ – sie liegen nicht im Buch, sondern warten auf ihren Auslöser|; diese ruhen unsichtbar bis zum Auslöser|].'],
      sKosten: [
        '[Sofort ausgeführte Orders|Taker-Orders|Orders, die sofort handeln,|Aufträge mit sofortiger Ausführung] kosten [im Spiel |]{takerT} vom Wert, [ruhende Limit-Orders|Maker-Orders|Orders im Buch|wartende Limit-Orders] [nur |]{makerT}[, dazu je Order {fixT} Fixentgelt| – plus {fixT} Fixentgelt je Order|; das Fixentgelt von {fixT} kommt immer dazu].',
        '[Beim Preis|Bei den Kosten|Gebührenseitig] [gewinnt|punktet|liegt vorn] die ruhende Limit-Order: {makerT} statt {takerT}[ für die sofortige Ausführung| bei Market|][, plus jeweils {fixT}| – das Fixentgelt von {fixT} zahlen beide|].',
      ],
      pT: [
        { if: 'hat', t: ['ob die Limits deiner offenen Orders noch zum aktuellen Kurs passen', 'wie lange deine offenen Orders noch gültig sind', 'wie weit {erstT} vom aktuellen Kurs entfernt liegt'] },
        'wie tief das Orderbuch bei [deinen Werten|deinen Positionen|deinem größten Wert] ist',
        'wie groß der Spread bei [deinen Werten|deinen Positionen|deinem größten Wert] gerade ist',
        'ob [eine Limit-Order|ein Limit knapp am Kurs|eine ruhende Order] bei deinem nächsten Auftrag Gebühren sparen würde',
        { if: '!hat', t: ['wie das Orderticket Limit, Market und Stopp anbietet'] },
      ],
    },
    beispiel(d) {
      const n = d.r() < 0.3 ? 0 : d.int(1, 5); const f = firmen(d, 2); const c = d.r() < 0.4 ? d.int(1, 3) : 0;
      return { offenN: n, offenT: n ? `${n} offene Order${n === 1 ? '' : 's'}` : null, erstT: `deine Limit-Order auf ${f[0].symbol} (${nf(d.num(5, 200, 2), 2)} €)`, condN: c, condT: `${c} bedingte Order${c === 1 ? '' : 's'}`,
        takerT: '0,25 %', makerT: '0,10 %', fixT: '4,90 €' };
    },
  }),

  // ---------------------------------------------------------------- Kursbewegung
  frage('kurs', {
    label: 'Warum bewegt sich mein Kurs', stichwort: 'Kursbewegung',
    vars: (d) => ({ up: d.chg > 0.15, down: d.chg < -0.15, flat: Math.abs(d.chg) <= 0.15, gruende: (d.ursachen ?? []).length > 0, zwei: (d.ursachen ?? []).length > 1, u1: d.ursachen?.[0] ?? null, u2: d.ursachen?.[1] ?? null }),
    rules: {
      anfT: ['Zur Kursbewegung:', 'Warum sich der Kurs bewegt:', 'Beim Blick auf den Kursverlauf:', 'Was hinter der Bewegung steckt:', 'Zur Bewegung von {name}:', 'Die Gründe für den Kurs:', 'Mit Blick auf {symbol}:', 'Der Kurs von {name} heute:'],
      text: ['<auftakt> <sStand> [~[?gruende:<sGrund>][?!gruende:<sKeinGrund>]|[?indexT:<sIndex>]|[?pos:<sPos>]] <tail>'],
      sStand: [
        { if: 'up', t: ['{name} ({symbol}) [liegt heute|steht heute|notiert heute] {chgAbsT} [im Plus|höher|über dem Vortag][?!frage: – [die größte Bewegung in deinem Depot|dein stärkster Wert heute|der auffälligste Wert bei dir]|]<stand>.', '[Heute|Im heutigen Handel|Seit dem letzten Schluss] [steht|notiert|liegt] {name} ({symbol}) bei {chgT}[?!frage:, stärker als jede andere Position bei dir|].'] },
        { if: 'down', t: ['{name} ({symbol}) [liegt heute|steht heute|notiert heute] {chgAbsT} [im Minus|tiefer|unter dem Vortag][?!frage: – [die größte Bewegung in deinem Depot|dein schwächster Wert heute|der auffälligste Wert bei dir]|]<stand>.', '[Heute|Im heutigen Handel|Seit dem letzten Schluss] [steht|notiert|liegt] {name} ({symbol}) bei {chgT}[?!frage:, schwächer als jede andere Position bei dir|].'] },
        { if: 'flat', t: ['{name} ({symbol}) [bewegt sich heute kaum|tritt heute fast auf der Stelle|liegt heute fast unverändert] ({chgT})<stand>.'] },
      ],
      sGrund: [
        '[Der größte erkennbare Treiber|Den stärksten Anstoß gab|Am meisten bewegt hat] [heute|an diesem Tag|im heutigen Handel]: {u1.label} ({u1.pctT})[?zwei:, [dazu|danach|außerdem] {u2.label} ({u2.pctT})|].',
        '[Hinter der Bewegung steckt vor allem|Die Hauptursache|Der wichtigste Grund|Den Ausschlag gab vor allem]: {u1.label} ({u1.pctT})[?zwei:; [ebenfalls wirkte|auch spielte mit|daneben zählte] {u2.label} ({u2.pctT})|][ – der Rest ist normaler Handel|; den Rest erklärt der Orderfluss|].',
      ],
      sKeinGrund: ['[Eine einzelne Meldung|Einen klaren Auslöser|Ein besonderes Ereignis] [gab es dafür nicht|finde ich heute nicht|sehe ich heute nicht] – [es war der normale Handel und Orderfluss|das ist gewöhnliches Auf und Ab|Angebot und Nachfrage haben den Kurs bewegt][ ohne besonderen Anlass|].'],
      sIndex: ['[Der WIBO-10|Der Leitindex|Der Gesamtmarkt|Zum Vergleich: Der WIBO-10] [liegt heute bei|steht heute bei|bewegt sich heute um|kommt heute auf] {indexT}[ – [so lässt sich einordnen|daran zeigt sich|ein Vergleich zeigt|so erkennst du], ob es [am Wert selbst|an der Firma|an {name}|an {symbol}] oder am [Markt|Gesamtmarkt] liegt|; [{name}|{symbol}] [bewegt sich also eigenständig|folgt also nicht einfach dem Markt|hat also eine eigene Geschichte], wenn die Zahlen deutlich abweichen].'],
      sPos: ['[Deine Position|Dein Bestand|Dein Posten] in {symbol} [liegt|steht|kommt] [insgesamt|seit dem Einstand|gegenüber dem Einstand] [bei|auf] {pos.pnlT}[ – eine Tagesbewegung sagt über den weiteren Verlauf wenig|; ein einzelner Tag ändert die Lage selten grundlegend|].'],
      pT: [
        'ob die Firmenseite von {name} [neue Meldungen|frische Nachrichten|aktuelle Termine] zeigt',
        'ob die ganze Branche von {name} [heute ähnlich läuft|mitzieht|ähnlich reagiert]',
        'welche Termine bei {name} [anstehen|in den nächsten Tagen kommen]',
        'wie die Chronik von {name} [die letzten Ereignisse|die jüngsten Meldungen] einordnet',
      ],
    },
    beispiel(d) {
      const f = d.one(FIRMEN); const c = d.num(-9, 9);
      const U = ['Quartalszahlen', 'Parlamentsbeschluss zur Energiewende', 'Leitzinsentscheidung', 'Analystenstudie', 'Hauptversammlung angekündigt (Erwartung eingepreist)', 'Ölpreis', 'Produktmeldung', 'Rating-Änderung'];
      const n = d.int(0, 2);
      return { name: f.name, symbol: f.symbol, chg: c, chgT: sp(c), chgAbsT: pT(Math.abs(c)), frage: d.r() < 0.4, ursachen: d.some(U, n).map((label) => ({ label, pctT: sp(d.num(-6, 6)) })),
        indexT: d.r() < 0.6 ? sp(d.num(-3, 3)) : null, pos: d.r() < 0.6 ? { pnlT: seur(d.int(-5000, 5000)) } : null };
    },
  }),

  // ---------------------------------------------------------------- Watchlist und Kursalarm
  frage('watchlist', {
    label: 'Watchlist und Kursalarm', stichwort: 'Watchlist',
    vars: (d) => ({ hatW: d.watchN > 0, hatA: d.alarmN > 0 }),
    rules: {
      anfT: ['Zu deiner Watchlist:', 'Watchlist und Alarme bei dir:', 'Beim Thema Kursalarm:', 'Was deine Beobachtungsliste angeht:', 'Deine Alarme im Überblick:', 'Zur Merkliste bei dir:', 'Mit Blick auf deine Watchlist:', 'Watchlist und Kursalarme auf einen Blick:'],
      text: ['<auftakt> [?hatW:<sWatch>][?!hatW:<sKeinW>] [~[?hatA:<sAlarm>][?!hatA:<sKeinA>]|<sMech>] <tail>'],
      sWatch: [
        '[Auf deiner Watchlist stehen|Du beobachtest|Deine Watchlist umfasst] {watchNT}[, darunter {watchT}| – etwa {watchT}|]<stand>.',
        '{watchT}[ und weitere|]: [Diese Werte|Das|Solche Werte] [stehen auf deiner Watchlist|beobachtest du|hast du dir gemerkt][, insgesamt {watchNT}|].',
      ],
      sKeinW: ['[Deine Watchlist ist leer|Auf der Watchlist steht bei dir noch nichts|Beobachtete Werte hast du noch keine]<stand>[ – ein Stern auf der Firmenseite nimmt einen Wert auf| – auf der Firmenseite kommt ein Wert mit einem Klick dazu|].'],
      sAlarm: [
        '[Aktiv sind|Gesetzt hast du|Es wachen|Eingerichtet sind] [bei dir |für dich |]{alarmNT}[?alarm:; [am nächsten dran ist|der nächste ist|am knappsten liegt] {alarm.symbol} bei {alarm.kursT} ({alarm.abstandT} [entfernt|Abstand|vom aktuellen Kurs])|][ – [ein Alarm meldet nur|er meldet sich nur|gehandelt wird dabei nichts]|].',
        '[Deine Kursalarme|Die Alarme|Deine Preisalarme|Gesetzte Alarme] [zählen|umfassen|sind es] {alarmNT}[?alarm:, [der nächste|der knappste|am nächsten] bei {alarm.symbol} ({alarm.kursT}, Abstand {alarm.abstandT})|][ – ein Alarm meldet nur, er handelt nicht|; ein Alarm löst keine Order aus| – anders als ein Stopp handelt er nicht|].',
      ],
      sKeinA: ['[Kursalarme hast du keine gesetzt|Einen Kursalarm gibt es bei dir nicht|Alarme sind bei dir derzeit keine aktiv|Gesetzte Kursalarme finde ich bei dir nicht][ – ein Alarm meldet sich, wenn ein Kurs eine Marke erreicht|; ein Alarm benachrichtigt dich beim Erreichen einer Marke| – auf der Firmenseite lässt sich einer anlegen|; einen Alarm legst du auf der Firmenseite an|][, auch für Werte der Watchlist|].'],
      sMech: [
        '[Ein Kursalarm|Ein Preisalarm|So ein Alarm] [meldet sich|benachrichtigt dich|gibt Bescheid|schlägt an], sobald der Kurs [deine Marke|den Alarmkurs|die gesetzte Schwelle] erreicht[ – er handelt aber nicht, anders als ein Stopp|; anders als ein Stopp löst er keine Order aus| – handeln musst du dann selbst|].',
        '[Alarme gibt es|Kursalarme lassen sich setzen|Möglich sind Alarme] [als festen Kurs oder in Prozent|zum festen Preis oder als Prozentbewegung|auf einen Preis oder auf eine Prozentschwelle][ – etwa seit dem Kauf oder für die Tagesbewegung| – seit Kauf oder auf Tagessicht|].',
      ],
      pT: [
        { if: 'hatW', t: ['ob die Werte auf deiner Watchlist noch zu deinen Ideen passen', 'welche Termine bei {watch1} anstehen', 'wie sich {watch1} seit der Aufnahme in die Watchlist bewegt hat'] },
        { if: 'hatA', t: ['ob die Alarmmarken nach den letzten Kursbewegungen noch sinnvoll sitzen'] },
        { if: '!hatW', t: ['welche Firmen dich so interessieren, dass sie auf die Watchlist gehören', 'wie die Watchlist-Alarme zu Firmenereignissen funktionieren'] },
      ],
    },
    beispiel(d) {
      const f = firmen(d, 3); const w = d.r() < 0.2 ? 0 : d.int(1, 25); const a = d.r() < 0.4 ? 0 : d.int(1, 8);
      return { watchN: w, watchNT: `${w} Wert${w === 1 ? '' : 'e'}`, watchT: liste(f.slice(0, Math.min(3, w || 1)).map((x) => x.symbol)), watch1: f[0].name,
        alarmN: a, alarmNT: `${a} Kursalarm${a === 1 ? '' : 'e'}`, alarm: a && d.r() < 0.7 ? { symbol: f[1].symbol, kursT: `${nf(d.num(5, 300, 2), 2)} €`, abstandT: pT(d.num(0.3, 20)) } : null };
    },
  }),

  // ---------------------------------------------------------------- Anleihen und Bonität
  frage('anleihe', {
    label: 'Anleihen und Bonität', stichwort: 'Anleihe',
    vars: (d) => ({ hat: !!d.bondT }),
    rules: {
      anfT: ['Zu deinen Anleihen:', 'Anleihen in deinem Depot:', 'Beim Thema Bonität:', 'Was Ratings und Anleihen angeht:', 'Deine Anleihen im Überblick:', 'Zur Bonität deiner Werte:', 'Mit Blick auf Anleihen:', 'Ratings und Anleihen bei dir:'],
      text: ['<auftakt> [?hat:<sHat>][?!hat:<sKein>] [~[?rating:<sRating>]|<sMech>] <tail>'],
      sHat: [
        '[An Anleihen hältst du|Als Anleihen liegen bei dir|Festverzinslich steckst du in] {bondT}<stand>.',
        '{bondT}: [Das sind|So heißen|Hier stehen] deine [Anleihen|festverzinslichen Papiere|Bonds][ – Kupons kommen zu festen Terminen| mit festen Kuponterminen|].',
      ],
      sKein: ['[Anleihen hältst du gerade keine|Festverzinsliches hast du im Moment nicht|In deinem Depot steckt derzeit keine Anleihe]<stand>[ – dein Depot hängt also an Aktien und Bargeld|, die Zinsseite fehlt bei dir|].'],
      sRating: [
        '[Das schwächste Rating in deinem Depot|Die niedrigste Bonitätsnote bei dir|Am schwächsten bewertet] [hat|trägt|bekommt] {rating.name} ({rating.symbol}) mit {rating.note}[ – je schlechter die Note, desto höher das Ausfallrisiko|; niedrige Noten bedeuten höhere Finanzierungskosten|].',
        '{rating.name} [steht bei|hat die Note|wird bewertet mit] {rating.note}[ – das schwächste Rating deiner Werte|, das niedrigste in deinem Depot|][; Herabstufungen kosten oft Kurs| – eine Herabstufung bewegt meist den Kurs|].',
      ],
      sMech: [
        '[Steigen die Zinsen|Zieht der Leitzins an|Klettern die Marktzinsen|Hebt die Zentralbank den Zins an], [fallen die Kurse laufender Anleihen|verlieren bestehende Anleihen an Wert|sinkt der Kurs älterer Anleihen|geben laufende Anleihen nach][ – je länger die Laufzeit, desto stärker|; lange Laufzeiten reagieren am stärksten|].',
        '[Eine Anleihe|Ein festverzinsliches Papier|Ein Bond] [zahlt|bringt|liefert] [regelmäßig einen Kupon|feste Zinsen|Zinsen zu festen Terminen] und am Ende [den Nennwert zurück|die Rückzahlung|das eingesetzte Kapital zurück][ – sofern der Schuldner nicht ausfällt|, solange der Herausgeber zahlen kann| – außer der Schuldner gerät in Not|].',
      ],
      pT: [
        { if: 'hat', t: ['wann {bond1} den nächsten Kupon zahlt', 'wie lange {bond1} noch läuft', 'wie empfindlich {bond1} auf Zinsänderungen reagiert'] },
        { if: 'rating', t: ['warum {rating.name} so bewertet ist und ob sich das zuletzt geändert hat'] },
        { if: '!hat', t: ['welche Anleihen der Markt im Spiel anbietet', 'wie die Produktseite Kupon, Rendite und Laufzeit zeigt'] },
      ],
    },
    beispiel(d) {
      const h = d.r() < 0.5; const f = d.one(FIRMEN); const b = d.one(['Wiborien-Anleihe 2 Jahre (WIB2)', 'Wiborien-Anleihe 10 Jahre (WIB10)', 'Wiborien-Anleihe 5 Jahre (WIB5)']);
      return { bondT: h ? `${b}, Kupon ${pT(d.num(1, 5, 2), 2)}, ${eur(d.int(1000, 50000))}` : null, bond1: b.replace(/ \(.*\)$/, ''),
        rating: d.r() < 0.6 ? { name: f.name, symbol: f.symbol, note: `„${d.one(['BBB-', 'BB+', 'BB', 'B', 'A-', 'CCC+'])}“` } : null };
    },
  }),

  // ---------------------------------------------------------------- Hauptversammlung
  frage('hv', {
    label: 'Hauptversammlung und Stimmrecht', stichwort: 'Hauptversammlung',
    vars: (d) => ({ hat: !!d.hv }),
    rules: {
      anfT: ['Zur Hauptversammlung:', 'Hauptversammlungen bei dir:', 'Beim Thema Stimmrecht:', 'Was die Abstimmungen angeht:', 'Deine Stimmrechte im Überblick:', 'Zu den Hauptversammlungen deiner Werte:', 'Mit Blick auf die HV:', 'Abstimmungen auf einen Blick:'],
      text: ['<auftakt> [?hat:<sHat>][?!hat:<sKein>] [~[?hat:<sStimme>]|<sMech>] <tail>'],
      sHat: [
        '[Offen ist|Gerade läuft|Angesetzt ist] die Hauptversammlung von {hv.name} ({hv.symbol})[ mit {hv.punkteT}|; auf der Tagesordnung: {hv.punkteT}|]<stand>.',
        '{hv.name} [lädt zur Hauptversammlung|hält Hauptversammlung|ruft die Aktionäre zusammen][ – Tagesordnung: {hv.punkteT}|: {hv.punkteT}|][?mehrT:; [dazu kommen|außerdem laufen|daneben gibt es] {mehrT}|].',
      ],
      sKein: ['[Bei deinen Werten läuft gerade keine Hauptversammlung|Eine offene Hauptversammlung betrifft dich im Moment nicht|Abstimmen kannst du derzeit nirgends]<stand>[ – Einladungen erscheinen im Kalender und in den Meldungen|; der Kalender kündigt die nächsten an|].'],
      sStimme: [
        { if: 'hv.abgestimmt', t: ['[Abgestimmt hast du schon|Deine Stimme ist schon abgegeben|Du hast bereits gestimmt|Deine Stimme liegt schon vor] [bei {hv.name}|zu {hv.symbol}|für diese Versammlung][ – mit {hv.stueckT}| für {hv.stueckT}|, gewichtet mit {hv.stueckT}][; bis zum Ende kannst du sie noch ändern| – Änderungen gehen bis {hv.bisT}|].'] },
        { if: '!hv.abgestimmt', t: ['[Abgestimmt hast du noch nicht|Deine Stimme fehlt noch|Noch hast du nicht gestimmt|Eine Stimme von dir liegt noch nicht vor] [bei {hv.name}|zu {hv.symbol}|für diese Versammlung] – [mit {hv.stueckT} hast du Stimmrecht|dein Stimmgewicht: {hv.stueckT}|{hv.stueckT} geben dir eine Stimme][ bis {hv.bisT}|, Frist {hv.bisT}|; abstimmen geht bis {hv.bisT}].'] },
      ],
      sMech: [
        '[Abstimmen darf|Stimmrecht hat|Eine Stimme bekommt|Mitreden darf], wer [am Stichtag Aktien hält|zum Stichtag im Aktienregister steht|zum Stichtag Stücke besitzt|beim Stichtag Aktionär ist][ – jede Aktie zählt einmal|; das Gewicht richtet sich nach der Stückzahl|].',
        '[Der Markt preist|Die Börse nimmt|Anleger preisen] die erwarteten Beschlüsse [schon mit der Einladung|bereits bei der Ankündigung|gleich bei der Einladung] [ein|vorweg][ – überraschende Ergebnisse bewegen den Kurs danach noch einmal|; Überraschungen wirken nach der Abstimmung|].',
        '[Die Leitlinie der Aktionärsvereinigung erscheint|Die Linie des Stimmrechtsberaters steht|Eine Leitlinie der Aktionärsvereinigung gibt es] [mit der Einladung|zu jedem Tagesordnungspunkt|gleich bei der Einladung][ – sie ist eine Orientierung, keine Pflicht|; folgen musst du ihr nicht| – du entscheidest trotzdem selbst|].',
      ],
      pT: [
        { if: 'hat', t: ['was die einzelnen Punkte der Tagesordnung von {hv.name} bedeuten', 'wie die Aktionärsvereinigung zu den Punkten bei {hv.name} steht', 'bis wann du bei {hv.name} abstimmen kannst'] },
        { if: '!hat', t: ['welche Hauptversammlungen der Kalender als Nächstes ankündigt', 'wo die Abstimmung im Bereich „Hauptversammlung“ zu finden ist'] },
      ],
    },
    beispiel(d) {
      const f = d.one(FIRMEN); const h = d.r() < 0.7;
      return { hv: h ? { name: f.name, symbol: f.symbol, punkteT: liste(d.some(['Dividende', 'Aktienrückkauf', 'Entlastung des Vorstands', 'Kapitalerhöhung', 'Wahl zum Aufsichtsrat'], d.int(1, 3))), stueckT: `${d.int(1, 5000)} Stück`, abgestimmt: d.r() < 0.4, bisT: d.one(['heute Abend', 'morgen früh', 'Handelsbeginn']) } : null,
        mehrT: h && d.r() < 0.3 ? `${d.int(2, 3)} weitere Versammlungen` : null };
    },
  }),

  // ---------------------------------------------------------------- Stufe, XP, Aufgaben
  frage('stufe', {
    label: 'Stufe, XP und Aufgaben', stichwort: 'Stufe',
    vars: (d) => ({ auf: !!d.aufgaben, alle: d.aufgaben && d.aufgaben.done >= d.aufgaben.n }),
    rules: {
      anfT: ['Zu deiner Stufe:', 'Stufe und XP bei dir:', 'Beim Thema Aufgaben:', 'Was deinen Fortschritt angeht:', 'Dein Fortschritt im Überblick:', 'Zu Erfahrungspunkten und Stufe:', 'Mit Blick auf deine Stufe:', 'Stufe und Aufgaben auf einen Blick:'],
      text: ['<auftakt> <sStufe> [~[?auf:<sAuf>]|<sMech>|[?nextT:<sNext>]] <tail>'],
      sStufe: [
        '[Du stehst auf Stufe|Aktuell bist du auf Stufe|Erreicht hast du Stufe|Dein Konto steht auf Stufe] {stufe} [mit|bei|und] {xpT}[ gesammelt| insgesamt|]<stand>.',
        'Stufe {stufe}, {xpT}: [So weit bist du|Das ist dein Stand|So sieht dein Fortschritt aus][ in dieser Saison| bisher| im Spiel|].',
      ],
      sNext: [
        '[Bis zur nächsten Stufe fehlen dir|Für Stufe {stufe2} brauchst du|Zur nächsten Stufe sind es|Bis Stufe {stufe2} bleiben] [noch |nur noch |]{nextT}[ – Aufgaben und Erfolge bringen XP|; Tagesaufgaben sind der schnellste Weg| – mit den Wochenaufgaben geht es schneller|; jede erledigte Aufgabe bringt dich näher|].',
        '{nextT} [noch|fehlen noch|trennen dich noch] [bis Stufe {stufe2}|von Stufe {stufe2}|bis zum nächsten Aufstieg][, dann [geht es weiter|kommt die nächste Freischaltung|ist Stufe {stufe2} erreicht]|][ – [ein überschaubarer Weg|machbar|gut erreichbar]|].',
      ],
      sAuf: [
        { if: 'alle', t: ['[Deine Tagesaufgaben sind erledigt|Alle Tagesaufgaben hast du geschafft|Die Aufgaben des Tages sind abgehakt|Für heute ist die Aufgabenliste leer] ({aufgaben.done} von {aufgaben.n})[ – morgen gibt es neue|; die nächsten kommen mit dem neuen Tag|].'] },
        { if: '!alle', t: ['[Von deinen Tagesaufgaben sind|Bei den Tagesaufgaben sind|Für heute sind] {aufgaben.done} von {aufgaben.n} [geschafft|erledigt|abgehakt][ – der Rest bringt noch XP|; die offenen bringen noch Punkte| – da ist noch etwas drin|].', '{aufgaben.done} von {aufgaben.n} [Tagesaufgaben|Aufgaben des Tages|heutigen Aufgaben] [hast du geschafft|sind erledigt|stehen auf erledigt|sind abgehakt][ – [die übrigen bringen noch XP|der Rest wartet noch|es bleibt also noch etwas zu tun|die offenen laufen bis Mitternacht]|].'] },
      ],
      sMech: [
        '[Mit jeder Stufe|Mit steigender Stufe|Je höher die Stufe,|Stufe für Stufe] [schaltet das Spiel weitere Funktionen frei|werden neue Bereiche freigeschaltet|kommen neue Werkzeuge dazu|öffnen sich weitere Bereiche][ – etwa Hebelprodukte oder Leerverkauf| – zum Beispiel Turbos und Leerverkauf| – darunter Margin und Optionsscheine|; Einsteiger sehen so erst die Grundlagen|].',
        '[XP|Erfahrungspunkte|Punkte für die Stufe] [gibt es|bekommst du|sammelst du|verdienst du] für [Aufgaben, Erfolge und regelmäßiges Spielen|erledigte Aufgaben und neue Erfolge|Tagesaufgaben, Wochenaufgaben und Erfolge][ – nicht für die Höhe der Rendite|; die Rendite selbst bringt keine XP|].',
      ],
      pT: [
        'welche Tages- und Wochenaufgaben [gerade offen sind|noch XP bringen|heute anstehen]',
        'welche Funktion mit Stufe {stufe2} [freigeschaltet wird|dazukommt|neu ist]',
        'welche Erfolge [dir noch fehlen|als Nächstes erreichbar sind|in deiner Nähe liegen]',
      ],
    },
    beispiel(d) {
      const s = d.int(1, 40); const a = d.r() < 0.7; const n = 3;
      return { stufe: s, stufe2: s + 1, xpT: `${d.int(50, 90000).toLocaleString('de-DE')} XP`, nextT: d.r() < 0.8 ? `${d.int(5, 4000).toLocaleString('de-DE')} XP` : null, aufgaben: a ? { done: d.int(0, n), n } : null };
    },
  }),

  // ---------------------------------------------------------------- ohne erkanntes Thema
  frage('allgemein', {
    label: 'allgemeine Frage', stichwort: 'Handbuch', len: [80, 1000],
    vars: (d) => ({ plus: d.ret >= 0, leer: d.nPos === 0 }),
    rules: {
      anfT: ['Zu deinem Depot allgemein:', 'Dein Depot im Überblick:', 'Ein allgemeiner Blick auf dein Depot:', 'Das Wichtigste aus deinem Depot:', 'Ohne ein genaues Thema erst der Überblick:', 'Zur Gesamtlage bei dir:', 'Ein Rundblick über dein Depot:', 'Dein Spielstand in Kürze:'],
      text: ['<auftakt> <sStand> [?tipp:<sTipp>][?tipp2: <sTipp2>][?!tipp:<sRuhig>] <sThemen>[?regelfrage: <hilfe>]'],
      sStand: [
        '[Dein Depot steht bei|Dein Depotwert liegt bei|Insgesamt kommst du auf] {equityT}, {retT} [seit Saisonstart|in dieser Saison|auf Saisonsicht][?leer:, noch ganz in Bargeld|][?!leer:, verteilt auf {nPosT}|]<stand>.',
        '{retT} [seit Saisonstart|in dieser Saison|auf Saisonsicht] bei {equityT} [Depotwert|Gesamtwert]: [So stehst du da|Das ist dein Stand|So sieht es aus][?!leer:[, mit {nPosT}| – {nPosT} im Depot|]|].',
      ],
      sTipp: ['[Am wichtigsten ist mir gerade|Ganz oben auf meiner Liste steht|Zuerst fällt mir auf]: {tipp.titel}[ – {tipp.kurz}|].'],
      sTipp2: ['[Dazu kommt|Außerdem|Als Zweites]: {tipp2}[ – die Erklärung dazu steht beim Hinweis|; „Erklären“ am Hinweis zeigt die Einzelheiten|].'],
      sRuhig: ['[Auffällige Risiken sehe ich gerade nicht|Ernste Warnsignale finde ich im Moment keine|Die Risikoübersicht ist heute leer|Einen dringenden Hinweis habe ich gerade nicht|Warnsignale zeigt dein Depot im Moment nicht][ – Streuung, Gebühren und Stopps sehen ordentlich aus|; weder Klumpen noch Hebel fallen auf| – Klumpen, Hebel und Margin sind im Rahmen|; Gebühren und Streuung passen|].'],
      sThemen: [
        '[Frag mich gern gezielt|Genauer werde ich, wenn du fragst|Konkreter antworte ich] [zu Themen wie|etwa zu|zum Beispiel zu] {themenT}[ – dann rechne ich mit deinen Zahlen|; dann nehme ich deine eigenen Zahlen|].',
        '[Am besten fragst du nach einem Thema|Mit einem Stichwort in der Frage antworte ich genauer|Ein Thema in der Frage hilft mir] – [zum Beispiel|etwa|etwa zu] {themenT}[; für Regeln und Begriffe gibt es den Hilfe-Chat| – Regeln erklärt der Hilfe-Chat|].',
      ],
    },
    beispiel(d) {
      const r = d.num(-20, 25); const n = d.r() < 0.15 ? 0 : d.int(1, 12); const t = d.r() < 0.7;
      const T = ['Klumpenrisiko bei NVLT', 'Ohne Stopp: HLIO, VOLT', 'Gebühren: 312 € bei 40 Trades', 'Hebelprodukte: 18 % des Depots', 'Nur 2 Positionen', '72 % deines Depots sind Bargeld'];
      return { ret: r, retT: sp(r), equityT: eur(d.int(30000, 250000)), nPos: n, nPosT: `${n} Position${n === 1 ? '' : 'en'}`,
        tipp: t ? { titel: d.one(T), kurz: d.one(['eine einzelne Meldung wiegt so schwer', 'ein Kurssturz trifft dich voll', 'kleine Orders kosten viel', 'kleine Bewegungen wirken vervielfacht']) } : null,
        tipp2: t && d.r() < 0.5 ? d.one(T) : null, themenT: liste(d.some(['Stopps', 'Gebühren', 'Dividenden', 'Steuer', 'Streuung', 'Rangliste', 'Battles', 'Margin', 'Krypto', 'Kursbewegungen'], 3).map((x) => `„${x}“`)) };
    },
  }),
];

export const COACH_FRAGE = Object.fromEntries(THEMA);
/** Themen mit eigenem Zweck (ohne „allgemein“) */
export const FRAGE_THEMEN = THEMA.map(([id]) => id.split('.')[1]).filter((x) => x !== 'allgemein');
