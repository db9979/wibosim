// Gebiet A – Telefonkonferenz zu den Quartalszahlen (npccall.js) und Vorstandszeugnis zum Saisonende (npcreview.js).
// Konferenz: Eröffnung des Vorstands, Fragen der Analysten, Antworten nach Thema und Ton (offen, ausweichend, vorsichtig,
// souverän). Zahlen nur aus den Fakten F (callFacts), nie Aussagen zum Aktienkurs oder zu Kurszielen.
// Zeugnis: Note mit Wort, Kennzahlen der Saison, Hinweis auf kurze Amtszeit.
import { wuerfel, firmaBsp, vorstandBsp, HAEUSER, SHORT_HAEUSER, PRODUKTE } from './beispiele.js';
import { firmaVars } from './bausteine.js';
import { SECTORS } from '../../../world.js';

const facts = (d) => JSON.stringify(d);
const KURS = [/aktienkurs/i, /kursziel/i, /börsenkurs/i];
const TOENE = ['offen', 'ausweichend', 'vorsichtig', 'souveraen'];
const THEMEN = ['quartal', 'prognose', 'schulden', 'produkte', 'strategie', 'umbau', 'dividende', 'short', 'allgemein'];
const nf = (x, d = 2) => Number(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

/** Fakten einer Konferenz für die Beispiele (Form wie callFacts) */
function callBsp(d) {
  const f = firmaBsp(d);
  const eps = d.num(-0.5, 4), est = d.num(0.2, 4);
  const su = (eps - est) / Math.max(0.1, Math.abs(est)) * 100;
  const F = { firma: f.name, kuerzel: f.symbol, branche: f.branche, quartal: `Q${d.int(1, 4)}/${d.int(1, 9)}`, gewinnJeAktie: `${nf(eps)} €`, erwartung: `${nf(est)} €`,
    abweichung: `${su >= 0 ? '+' : '−'}${nf(Math.abs(su), 1)} %`, ausblickQuartal: d.one(['angehoben', 'gesenkt', 'bestätigt']), dividende: d.chance(0.6) ? `${nf(d.num(0.1, 2))} €` : 'keine' };
  if (d.chance(0.7)) { F.prognoseVon = `${nf(d.num(0.5, 2))} €`; F.prognoseBis = `${nf(d.num(2, 5))} €`; F.prognoseJahr = String(d.int(1, 9)); F.prognoseStatus = d.one(['bestätigt', 'angehoben', 'gesenkt']); }
  if (d.chance(0.7)) F.bonitaet = d.one(['AA', 'A', 'BBB', 'BB', 'B']);
  if (d.chance(0.6)) F.verschuldung = `${nf(d.num(0.5, 5), 1)}-fach`;
  if (d.chance(0.8)) { F.strategie = d.one(['Wachstum', 'Sparprogramm', 'Umbau', 'Zukäufe', 'Konzentration']); F.lebenszyklus = d.one(['Aufbau', 'Wachstum', 'Reife', 'Niedergang', 'Erneuerung']); }
  if (d.chance(0.4)) { F.umbauStand = d.one(['angekündigt', 'Programm gestartet', 'Zwischenstand']); if (d.chance(0.5)) F.umbauZwischenstand = d.one(['im Plan', 'hinter Plan', 'gemischt']); }
  if (d.chance(0.5)) { F.produkt = d.one(PRODUKTE); F.produktTermin = d.one(['Markteinführung', 'Zulassungsentscheidung', 'Vertragsentscheidung']); F.produktInTagen = String(d.int(1, 30)); }
  if (d.chance(0.25)) { F.leerverkaeufer = d.one(SHORT_HAEUSER); F.vorwurf = d.one(['zu viele Schulden', 'schwaches Produktgeschäft', 'Zweifel an der Bilanz']); }
  return F;
}
/** Variablen aus den Fakten */
function callVars(F = {}) {
  return { ...firmaVars(F.firma), F, minus: String(F.abweichung ?? '').startsWith('−'), prog: !!F.prognoseVon, gesenkt: F.prognoseStatus === 'gesenkt', angehoben: F.prognoseStatus === 'angehoben',
    bon: !!F.bonitaet, lev: !!F.verschuldung, prod: !!F.produkt, strat: !!F.strategie, umb: !!F.umbauStand, zw: !!F.umbauZwischenstand, div: !!F.dividende && F.dividende !== 'keine',
    sr: !!F.leerverkaeufer, ...epsVars(F) };
}
/** Gewinn je Aktie mit echtem Minuszeichen; bei Verlust den Betrag ohne Vorzeichen; Abweichung ohne Vorzeichen */
function epsVars(F) {
  const g = String(F.gewinnJeAktie ?? '');
  const verlust = /^[-−]/.test(g) && !/^[-−]0,00/.test(g);
  const bon = String(F.bonitaet ?? '');
  return { eps: g.replace(/^-/, '−'), epsAbs: g.replace(/^[-−]/, ''), verlust, abwAbs: String(F.abweichung ?? '').replace(/^[+−-]/, ''),
    bonGut: /^(AAA|AA|A|BBB)$/.test(bon), bonSchwach: !!bon && !/^(AAA|AA|A|BBB)$/.test(bon) };
}

// ---------------------------------------------------------------- Antworten: je Thema Kernsatz, je Ton Färbung
const ANTWORT = {
  text: ['<bezug><kern> <nach>', '<auftakt> <kern> <nach>'],
  bezug: ['[Was {k} angeht|Für {k} gilt|Mit Blick auf {k}|Bei {k} ist es so|Für uns bei {k} heißt das]: ', '[Was {k} angeht|Für {k} gilt|Mit Blick auf {k}|Bei {k} ist es so|Für uns bei {k} heißt das]: '],
  auftakt: [
    { if: 'ton=="souveraen"', t: ['[Danke|Vielen Dank] für die Frage zu {k}[, die greife ich gern auf|, gern|].', 'Gute Frage[, und eine, die ich für {k} gern beantworte|, da kann ich Sie für {k} beruhigen].'] },
    { if: 'ton=="vorsichtig"', t: ['[Danke für die Frage zu {k}|Eine berechtigte Frage zu {k}]; ich will [mich vorsichtig ausdrücken|nicht mehr versprechen, als wir halten können|ehrlich bleiben].'] },
    { if: 'ton=="ausweichend"', t: ['[Ich verstehe, worauf Sie bei {k} hinauswollen|Danke, das ist ein Punkt, der viele bei {k} beschäftigt|Ich weiß, dass das Thema viele Aktionäre von {k} interessiert], [aber erlauben Sie mir eine Einordnung|doch ich bitte um etwas Geduld|nur lassen Sie mich das sortieren].'] },
    { if: 'ton=="offen"', t: ['[Ich will da gar nicht drum herumreden|Ich sage es Ihnen offen|Da mache ich Ihnen nichts vor], [und das gilt für ganz {k}|auch wenn es für {k} unbequem ist|denn bei {k} reden wir Klartext].'] },
  ],
  kern: [
    // ---- Quartal
    { if: 'topic=="quartal" & ton=="ausweichend"', t: ['[Ein einzelnes Quartal sagt wenig|Ein Quartal ist eine Momentaufnahme|Drei Monate sind kein Trend]; [wir schauen auf das ganze Jahr|entscheidend ist das Geschäftsjahr|uns interessiert der längere Weg], und da sehen wir uns [auf Kurs|im Plan|gut unterwegs].', '[Das Quartal war von Sondereffekten geprägt|Im Quartal kam einiges zusammen|Einige Belastungen waren einmalig] – [entscheidend ist, wie wir das Geschäftsjahr abschließen|messen Sie uns am ganzen Jahr|das Jahr ist noch lang].'] },
    { if: 'topic=="quartal" & ton=="offen"', t: ['Wir haben die Erwartung von {F.erwartung} verfehlt, und [wir beschönigen das nicht|das gefällt uns nicht|da gibt es nichts zu deuteln].', 'Mit {eps} je Aktie [liegen wir klar unter der|bleiben wir unter der|verfehlen wir die] Erwartung von {F.erwartung}[, das ist nicht gut genug|, und das ärgert uns].'] },
    { if: 'topic=="quartal" & ton=="vorsichtig"', t: ['Mit {eps} je Aktie liegen wir [?minus:unter][?!minus:über] der Erwartung von {F.erwartung}; [wir wollen erst wieder Vertrauen aufbauen|wir bauen Vertrauen Schritt für Schritt auf|wir lassen lieber Zahlen sprechen].', '[Das Ergebnis|Der Gewinn] von {eps} je Aktie [ist ein Anfang|ist ein erster Schritt|zeigt, woran wir arbeiten] – [mehr will ich heute nicht versprechen|wir bleiben bescheiden|Versprechen machen wir erst wieder, wenn sie belastbar sind].'] },
    { if: 'topic=="quartal" & ton=="souveraen"', t: ['Das Kerngeschäft lief [?minus:stabil][?!minus:besser als geplant]: {eps} je Aktie bei einer Erwartung von {F.erwartung}.', '[Wir haben geliefert|Das Quartal war solide|Wir sind zufrieden]: {eps} je Aktie, [{F.abweichung} gegenüber der Erwartung|bei einer Erwartung von {F.erwartung}].'] },
    // ---- Prognose
    { if: 'topic=="prognose" & !prog', t: ['Eine Prognose für das ganze Jahr [nennen wir mit den nächsten Zahlen|geben wir erst ab, wenn sie belastbar ist|folgt mit dem nächsten Bericht].'] },
    { if: 'topic=="prognose" & prog & ton=="ausweichend"', t: ['Die Spanne von {F.prognoseVon} bis {F.prognoseBis} ist unser Rahmen; [wir kommentieren sie nicht zwischen den Quartalen|daran arbeiten wir|mehr gibt es dazu heute nicht zu sagen].', 'Wir haben [eine Spanne genannt|unseren Rahmen genannt], [und an der arbeiten wir|und dabei bleibt es vorerst] – [Zwischenstände kommentieren wir nicht|alles Weitere mit den nächsten Zahlen].'] },
    { if: 'topic=="prognose" & prog & ton=="offen"', t: ['Die Prognose von {F.prognoseVon} bis {F.prognoseBis} [?gesenkt:ist gesenkt worden, weil das nötig war][?!gesenkt:ist ehrgeizig]; [wir sagen lieber früh, wenn es nicht reicht|wir melden uns, sobald sich etwas ändert|Überraschungen wollen wir vermeiden].'] },
    { if: 'topic=="prognose" & prog & ton=="vorsichtig"', t: ['Wir bleiben bei {F.prognoseVon} bis {F.prognoseBis}; [uns ist bewusst, dass der Markt uns daran messen wird|wir wissen, dass wir daran gemessen werden|das ist unser Maßstab].'] },
    { if: 'topic=="prognose" & prog & ton=="souveraen"', t: ['Wir [?angehoben:haben die Prognose angehoben und ]sehen uns gut im Rahmen von {F.prognoseVon} bis {F.prognoseBis} für das Geschäftsjahr {F.prognoseJahr}.', '[Die Spanne|Unser Ziel] von {F.prognoseVon} bis {F.prognoseBis} [steht|ist gut erreichbar|halten wir für realistisch], [das Geschäft gibt das her|die Auftragslage stützt das|wir haben Reserven eingeplant].'] },
    // ---- Schulden
    { if: 'topic=="schulden" & ton=="ausweichend"', t: ['[Unsere Finanzierung steht|Die Finanzierung ist gesichert]; [wir sehen keinen Anlass, darüber heute zu spekulieren|wir sprechen regelmäßig mit unseren Banken|mehr dazu sagen wir nicht].'] },
    { if: 'topic=="schulden" & ton=="offen"', t: ['[?bonSchwach:Mit einer Bonität von {F.bonitaet} können wir nicht zufrieden sein;][?bonGut:Die Bonität von {F.bonitaet} ist kein Ruhekissen;][?!bon:Mit unserer Verschuldung können wir nicht zufrieden sein;] [Schulden abbauen hat Vorrang vor allem anderen|jeder freie Euro geht in die Tilgung|wir bauen die Verschuldung konsequent ab].'] },
    { if: 'topic=="schulden" & ton=="vorsichtig"', t: ['[?bonGut:Die Bonität von {F.bonitaet} ist solide][?bonSchwach:Mit einer Bonität von {F.bonitaet} haben wir noch Arbeit vor uns][?!bon:Unsere Bilanz ist solide]; [wir halten die Verschuldung im Blick|wir behalten die Verschuldung genau im Auge][?lev: (sie liegt beim {F.verschuldung}en des operativen Ergebnisses)] und versprechen nichts, was wir nicht halten können.'] },
    { if: 'topic=="schulden" & ton=="souveraen"', t: ['[?bonGut:Mit {F.bonitaet} steht unsere Bilanz gut da][?bonSchwach:Die Note {F.bonitaet} bildet unsere Lage nur unvollständig ab][?!bon:Unsere Bilanz steht gut da]; [die Verschuldung ist kein Thema, das uns nachts wach hält|wir haben finanziell Spielraum|die Finanzierung ist kein Engpass].'] },
    // ---- Produkte
    { if: 'topic=="produkte" & prod & ton=="ausweichend"', t: ['Zu „{F.produkt}“ sagen wir vor dem Termin nichts, was über unsere Mitteilungen hinausgeht.', '[Bei „{F.produkt}“|Zu „{F.produkt}“] [bitte ich um Verständnis|bitte ich um Geduld]: [vor der {F.produktTermin} äußern wir uns nicht|wir warten die {F.produktTermin} ab].'] },
    { if: 'topic=="produkte" & prod & ton!="ausweichend"', t: ['„{F.produkt}“ ist gut vorbereitet; [?vorsicht:den Termin in {F.produktInTagen} Handelstagen nehmen wir ernst][?!vorsicht:den Termin in {F.produktInTagen} Handelstagen sehen wir gelassen].', 'Für die {F.produktTermin} von „{F.produkt}“ in {F.produktInTagen} Handelstagen [sind wir gerüstet|haben wir alles getan, was wir tun können|liegt alles im Plan].'] },
    { if: 'topic=="produkte" & !prod', t: ['[Unsere Entwicklung arbeitet an mehreren Themen|Wir haben einiges in der Entwicklung|In der Entwicklung tut sich einiges]; [angekündigt wird, wenn es spruchreif ist|sobald ein Termin feststeht, hören Sie von uns|vorher nennen wir keine Namen].'] },
    // ---- Strategie
    { if: 'topic=="strategie" & ton=="ausweichend"', t: ['Unsere Strategie [?strat:„{F.strategie}“ ][?!strat:der Konzentration ]ist die richtige Antwort auf die Lage; [wir konzentrieren uns auf das Wesentliche|wir bleiben bei unserer Linie|Änderungen stehen nicht an].'] },
    { if: 'topic=="strategie" & ton=="offen" & strat', t: ['Wir sind in der Phase „{F.lebenszyklus}“, das sehen wir nüchtern; mit „{F.strategie}“ wollen wir das Geschäft [auf eine tragfähige Grundlage stellen|wieder in Ordnung bringen|neu aufstellen].'] },
    { if: 'topic=="strategie" & ton!="ausweichend" & strat', t: ['„{F.strategie}“ passt zur Phase „{F.lebenszyklus}“; [wir bleiben auf Kurs|wir sehen keinen Grund zum Umsteuern|das ist der richtige Weg für uns].'] },
    { if: 'topic=="strategie" & ton!="ausweichend" & !strat', t: ['Unsere Strategie passt zur Phase, in der wir stehen; [wir bleiben auf Kurs|wir prüfen sie regelmäßig|Änderungen sind nicht geplant].'] },
    // ---- Umbau
    { if: 'topic=="umbau" & !umb', t: ['Ein Umbau steht bei uns nicht an; [wir arbeiten an unserer Strategie weiter|wir konzentrieren uns auf das laufende Geschäft|dafür sehen wir keinen Anlass].'] },
    { if: 'topic=="umbau" & umb & ton=="ausweichend"', t: ['Der Umbau braucht Zeit; [wir berichten über die Fortschritte, wenn sie sich in den Zahlen zeigen|Zwischenstände kommentieren wir nicht|Sie hören davon mit den nächsten Zahlen].'] },
    { if: 'topic=="umbau" & umb & ton=="offen"', t: ['Stand heute: {F.umbauStand}[?zw:, Zwischenstand {F.umbauZwischenstand}]; [wir sind nicht so weit, wie wir sein wollten|da müssen wir nachlegen|das reicht uns noch nicht].'] },
    { if: 'topic=="umbau" & umb & ton!="offen" & ton!="ausweichend"', t: ['Stand heute: {F.umbauStand}[?zw:, Zwischenstand {F.umbauZwischenstand}]; [wir sind im Plan|es geht voran|die Richtung stimmt].'] },
    // ---- Dividende
    { if: 'topic=="dividende" & !div', t: ['[?ausw:Über die Ausschüttung entscheiden wir, wenn die Zeit dafür reif ist][?!ausw:Zuerst muss das Geschäft wieder Geld verdienen, danach reden wir über die Dividende].'] },
    { if: 'topic=="dividende" & div & ton=="vorsichtig"', t: ['Wir schütten {F.dividende} je Aktie aus; [eine Zusage für die nächsten Quartale geben wir nicht|weiter will ich mich nicht festlegen|alles Weitere hängt am Geschäft].'] },
    { if: 'topic=="dividende" & div & ton!="vorsichtig"', t: ['Wir schütten {F.dividende} je Aktie aus und [halten an unserer Ausschüttungspolitik fest|wollen das verlässlich fortsetzen|sehen darin ein Zeichen der Stärke].'] },
    // ---- Leerverkäufer
    { if: 'topic=="short" & sr & ton=="offen"', t: ['Wir haben die Studie von {F.leerverkaeufer} genau gelesen; die nächsten Zahlen werden zeigen, wer recht hat – [dazu sagen wir heute nicht mehr|mehr gibt es nicht zu sagen].'] },
    { if: 'topic=="short" & sr & ton!="offen"', t: ['Die Vorwürfe von {F.leerverkaeufer} weisen wir zurück; [ein Haus, das auf fallende Kurse setzt, hat eigene Interessen|wir lassen unsere Zahlen sprechen|dazu haben wir alles gesagt].'] },
    { if: 'topic=="short" & !sr', t: ['[Eine Studie zu {k} liegt uns nicht vor|Von einer Studie zu {k} ist uns nichts bekannt]; [wir konzentrieren uns auf unser Geschäft|wir kommentieren keine Gerüchte|Kritik nehmen wir ernst, Gerüchte nicht].'] },
    // ---- allgemein
    { if: 'topic=="allgemein"', t: ['[?ausw:Dazu sagt {k} heute nichts über die Mitteilungen hinaus][?!ausw:Darüber berichtet {k} mit den nächsten Zahlen ausführlicher]; [das bitte ich zu respektieren|wir halten Sie auf dem Laufenden|bis dahin bitte ich um Geduld].'] },
  ],
  nach: [
    { if: 'ton=="souveraen"', t: ['[Bei {k}|Hier bei {k}] [sind wir gut aufgestellt|arbeiten alle mit voller Kraft daran|haben wir die Lage im Griff].', '[Das Team von {k}|Die Mannschaft von {k}] [hat da sehr gute Arbeit geleistet|zieht mit|ist darauf gut vorbereitet].'] },
    { if: 'ton=="vorsichtig"', t: ['[Bei {k}|Hier bei {k}] [gehen wir Schritt für Schritt vor|wollen wir uns das Vertrauen erst wieder verdienen|versprechen wir lieber zu wenig als zu viel].', '[Das Vertrauen in {k}|Das Zutrauen zu {k}] [wollen wir uns zurückverdienen|bauen wir mit Zahlen auf, nicht mit Worten].'] },
    { if: 'ton=="ausweichend"', t: ['[Mehr zu {k}|Weitere Einzelheiten zu {k}|Alles Weitere zu {k}] [gibt es mit den nächsten Zahlen|folgt zu gegebener Zeit].', 'Bei {k} [lassen wir uns nicht treiben|arbeiten wir in Ruhe weiter|kommentieren wir keine Zwischenstände].'] },
    { if: 'ton=="offen"', t: ['[Bei {k}|Hier bei {k}] [arbeiten wir jeden Posten durch|messen wir uns am nächsten Quartal|wissen wir, was zu tun ist].', '[Für {k}|Für uns bei {k}] [zählt jetzt jede Woche|gilt: erst liefern, dann reden|ist das ein Weckruf].'] },
  ],
};

// ---------------------------------------------------------------- Zweck-Definitionen
export const KONFERENZ = {
  // ==================================================================== Eröffnung
  /** Daten: {F (callFacts)} – Begrüßung, Quartalsergebnis, Ausblick */
  'npcCall.eroeffnung': {
    llm: 'npcCall', label: 'Telefonkonferenz: Eröffnung', len: [100, 520],
    check: { facts, forbid: KURS },
    vars: (d) => callVars(d.F),
    rules: {
      text: ['<gruss> <zahl> <ausblick>', '<gruss> <zahl_ausblick>'],
      gruss: ['Willkommen bei {k}[ – schön, dass Sie dabei sind|, und danke fürs Zuhören|]: Heute [geht es um|sprechen wir über] das Quartal {F.quartal}.', 'Danke, dass Sie [sich heute zuschalten|heute dabei sind|zuhören] – [wir beginnen mit den Zahlen von {k}|wir haben bei {k} einiges zu berichten|der Vorstand von {k} freut sich auf Ihre Fragen].', 'Es ist so weit: [Die Zahlen von {k} für das Quartal {F.quartal} liegen vor|Das Quartal {F.quartal} bei {k} steht zur Besprechung][, und wir freuen uns auf Ihre Fragen|].', '[Zuerst die Zahlen, dann Ihre Fragen|Erst die Zahlen, danach die Fragerunde]: So [halten wir es|machen wir es] auch heute bei {k}.', 'Wir starten pünktlich – [herzlich willkommen|willkommen] [zur Konferenz von {k}|bei {k}] [zum Quartal {F.quartal}|zu den Quartalszahlen].', 'Bevor wir zu Ihren Fragen kommen, [ein Überblick|die wichtigsten Zahlen] von {k} [zum Quartal {F.quartal}|für die vergangenen drei Monate].', '[Meine Damen und Herren|Liebe Zuhörerinnen und Zuhörer], [willkommen|danke fürs Einwählen] bei {k}.', 'Die Leitungen sind offen, [also los|beginnen wir]: [Willkommen|Herzlich willkommen] bei {k}.', '[Guten Tag|Guten Morgen|Herzlich willkommen|Einen schönen guten Tag] [und vielen Dank|und danke], dass Sie [bei der Konferenz von {k} dabei sind|sich für {k} Zeit nehmen|heute bei {k} zugeschaltet sind|uns bei {k} zuhören].', '[Ich begrüße Sie herzlich|Willkommen|Ich heiße Sie willkommen|Schön, dass Sie dabei sind,] zur [Telefonkonferenz|Konferenz|Fragerunde] von {k} [zum Quartal {F.quartal}|zu den Zahlen für {F.quartal}|über das Quartal {F.quartal}][ – mit mir am Tisch sitzt die Finanzabteilung|, wir haben einiges zu besprechen|].'],
      zahl: [{ if: '!verlust', t: ['Je Aktie hat {k} {eps} verdient, [erwartet waren|die Erwartung lag bei] {F.erwartung}<wertung>.', '{eps} je Aktie [stehen|standen] [im Quartal {F.quartal}|für das Quartal {F.quartal}] zu Buche, bei einer Erwartung von {F.erwartung}<wertung>.', 'Zum Ergebnis: {k} hat [im Quartal {F.quartal}|in den vergangenen drei Monaten] {eps} je Aktie verdient, erwartet waren {F.erwartung}<wertung>.', 'Im Quartal {F.quartal} hat {k} je Aktie {eps} verdient, bei einer Erwartung von {F.erwartung}<wertung>.', '[Der Gewinn je Aktie von {k}|Das Ergebnis je Aktie von {k}] lag [im Quartal {F.quartal}|in den vergangenen drei Monaten] bei {eps}[; erwartet waren|, die Erwartung lag bei] {F.erwartung}<wertung>.', '{k} hat {eps} je Aktie verdient, erwartet waren {F.erwartung} – [?minus:das ist weniger, als wir uns vorgenommen hatten][?!minus:damit sind wir zufrieden].'] }, { if: 'verlust', t: ['Je Aktie hat {k} einen Verlust von {epsAbs} geschrieben, [erwartet waren|die Erwartung lag bei] {F.erwartung}<wertung>.', '[Im Quartal {F.quartal}|In den vergangenen drei Monaten] stand bei {k} ein Verlust von {epsAbs} je Aktie, bei einer Erwartung von {F.erwartung}<wertung>.', 'Zum Ergebnis: {k} hat [im Quartal {F.quartal}|in den vergangenen drei Monaten] je Aktie {epsAbs} verloren, erwartet waren {F.erwartung}<wertung>.', '[Das Ergebnis je Aktie von {k}|Der Gewinn je Aktie von {k}] lag [im Quartal {F.quartal}|in den vergangenen drei Monaten] bei {eps}[; erwartet waren|, die Erwartung lag bei] {F.erwartung}<wertung>.'] }],
      wertung: [{ if: 'minus', t: ['', ' – [weniger, als wir uns vorgenommen hatten|nicht das, was wir wollten|da gibt es nichts zu beschönigen]', ', [und das ärgert uns|und daran arbeiten wir|was wir nicht schönreden]'] }, { if: '!minus', t: ['', ' – [ein ordentliches Ergebnis|damit können wir arbeiten|das Kerngeschäft trägt]', ', [und darauf sind wir stolz|und das ist kein Zufall|was das Team verdient hat]'] }],
      ausblick: ['Was das nächste Quartal angeht, [hat {k} den Ausblick|haben wir bei {k} den Ausblick|ist der Ausblick von {k}] {F.ausblickQuartal}[ – dazu gleich mehr| – Einzelheiten in der Fragerunde| – die Gründe erläutern wir gern|].', '[Zum Ausblick von {k}|Beim Ausblick von {k}|Für den Ausblick von {k}] [gilt|heißt es]: [für das kommende Quartal|für die nächsten drei Monate] {F.ausblickQuartal}[ – mehr dazu in der Fragerunde| – wir erklären gleich, warum|].', 'Den Ausblick von {k} für das kommende Quartal haben wir {F.ausblickQuartal}[, und das aus gutem Grund| – dazu gleich mehr|].', '[Für das nächste Quartal|Mit Blick auf das nächste Quartal] [hat {k} den Ausblick {F.ausblickQuartal}|ist der Ausblick von {k} {F.ausblickQuartal}][; Einzelheiten folgen in der Fragerunde|].'],
      zahl_ausblick: ['[Im Quartal {F.quartal}|In den vergangenen drei Monaten] hat {k} [?!verlust:{eps} je Aktie verdient][?verlust:je Aktie {epsAbs} verloren], bei einer Erwartung von {F.erwartung}<wertung>; den Ausblick [für das kommende Quartal|für die nächsten drei Monate] haben wir {F.ausblickQuartal}.'],
    },
    beispiel(i) { const d = wuerfel(i, 'cop'); return { F: callBsp(d) }; },
  },

  // ==================================================================== Frage eines Analysten
  /** Daten: {topic, F} – Frage ohne Anrede des Namens (der Name steht in der Abschrift davor) */
  'npcCall.frage': {
    llm: 'npcCall', label: 'Telefonkonferenz: Frage eines Analysten', len: [30, 300],
    check: { facts, forbid: KURS },
    vars: (d) => ({ ...callVars(d.F), topic: THEMEN.includes(d.topic) ? d.topic : 'allgemein' }),
    rules: {
      text: ['<anrede>: <frage>', '<anrede>: <frage>', '<frage>', '<frage> <nachsatz>'],
      anrede: ['[Eine Frage|Meine Frage|Eine Nachfrage|Kurz nachgefragt] [an den Vorstand von {k}|an {k}|zu {k}|an die Führung von {k}]', '[Danke|Vielen Dank|Guten Tag] [an das Team von {k}|an den Vorstand von {k}|an die Führung von {k}], [eine Frage|meine Frage|eine Nachfrage]',
        'Ich bleibe [bei einem Punkt, der|bei einer Sache, die|bei einem Thema, das] mich [beschäftigt|umtreibt]', 'Von meiner Seite [nur eine Frage|eine Nachfrage|ein Punkt]', 'Kurz und direkt', 'Wenn ich [einhaken|nachhaken|direkt fragen] darf', 'Ich möchte [auf einen Punkt|auf ein Thema] zurückkommen', 'Gleich zur Sache', 'Zunächst [vielen Dank für die Zahlen|danke für die Einordnung]', 'Hier [die Frage|meine Frage] aus [unserem Haus|dem Analystenteam]', 'Ohne Umschweife', 'Eine Sache [interessiert|beschäftigt] uns besonders'],
      nachsatz: ['Danke.', 'Vielen Dank.', 'Danke im Voraus.', 'Mehr wollte ich nicht wissen.', 'Danke für die Offenheit.'],
      frage: [
        { if: 'topic=="quartal" & minus', t: ['Sie haben die Erwartung von {F.erwartung} verfehlt[ – woran lag das|. Woran lag das|; was war der Hauptgrund]?', 'Mit {eps} je Aktie [bleiben Sie unter der Erwartung von {F.erwartung}|verfehlen Sie die Erwartung von {F.erwartung}]: [Was ist schiefgelaufen|Wo hakt es|Was sind die Gründe]?'] },
        { if: 'topic=="quartal" & !minus', t: ['Sie lagen {abwAbs} über der Erwartung von {F.erwartung}[ – wie viel davon ist wiederholbar|. Wie viel davon ist wiederholbar|; war das ein Sondereffekt]?', '{eps} je Aktie bei einer Erwartung von {F.erwartung}: [Was hat den Ausschlag gegeben|Wie nachhaltig ist das|Bleibt es dabei]?'] },
        { if: 'topic=="prognose" & prog', t: ['Sie nennen für das Geschäftsjahr {F.prognoseJahr} einen Gewinn je Aktie von {F.prognoseVon} bis {F.prognoseBis}[ – wie belastbar ist diese Spanne|. Wie belastbar ist diese Spanne|; wo sehen Sie die Risiken]?', 'Die Spanne von {F.prognoseVon} bis {F.prognoseBis}: [Am oberen oder am unteren Ende|Was müsste passieren, damit Sie sie verfehlen|Was steckt an Puffer darin]?'] },
        { if: 'topic=="prognose" & !prog', t: ['[Wie belastbar ist Ihre Jahresprognose|Wann nennen Sie eine Prognose für das Jahr|Was dürfen wir für das Geschäftsjahr erwarten]?'] },
        { if: 'topic=="schulden" & bon', t: ['Ihre Bonität liegt bei {F.bonitaet}[?lev:, die Nettoverschuldung beim {F.verschuldung}en des operativen Ergebnisses][ – wann sinken die Schulden|. Wann sinken die Schulden|; wie wollen Sie das ändern]?'] },
        { if: 'topic=="schulden" & !bon', t: ['[Wie wollen Sie die Verschuldung in den Griff bekommen|Wie sieht Ihr Plan für die Schulden aus|Wann soll die Verschuldung sinken]?'] },
        { if: 'topic=="produkte" & prod', t: ['Für „{F.produkt}“ steht in {F.produktInTagen} Handelstagen die {F.produktTermin} an[ – wie gut sind Sie vorbereitet|. Wie gut sind Sie vorbereitet|; was passiert, wenn es nicht klappt]?'] },
        { if: 'topic=="produkte" & !prod', t: ['[Was kommt als Nächstes aus Ihrer Produktentwicklung|Wann hören wir von neuen Produkten|Was steckt in Ihrer Pipeline]?'] },
        { if: 'topic=="strategie" & strat', t: ['Sie setzen auf „{F.strategie}“, die Firma steht in der Phase „{F.lebenszyklus}“[ – passt das zusammen|. Passt das zusammen|; ist das noch die richtige Antwort]?'] },
        { if: 'topic=="strategie" & !strat', t: ['[Passt Ihre Strategie noch zur Lage der Firma|Wohin soll die Reise strategisch gehen|Brauchen Sie eine neue Strategie]?'] },
        { if: 'topic=="umbau"', t: ['[Wo steht der Umbau|Wann zahlt sich der Umbau aus|Wie weit ist der Umbau|Liegt der Umbau im Plan], [nachdem es zuletzt|wo es doch zuletzt] „[?umb:{F.umbauStand}][?!umb:angekündigt]“ hieß?'] },
        { if: 'topic=="dividende" & div', t: ['Bleibt es bei einer Ausschüttung von {F.dividende} je Aktie?', '[Ist die Ausschüttung von {F.dividende} je Aktie sicher|Wie geht es mit der Dividende von {F.dividende} je Aktie weiter]?'] },
        { if: 'topic=="dividende" & !div', t: ['[Wann kehren Sie zur Dividende zurück|Wann dürfen die Aktionäre wieder mit einer Ausschüttung rechnen|Gibt es Pläne für eine Dividende]?'] },
        { if: 'topic=="short" & sr', t: ['{F.leerverkaeufer} wirft Ihnen {F.vorwurf} vor[ – was entgegnen Sie|. Was entgegnen Sie|; wie antworten Sie darauf]?'] },
        { if: 'topic=="short" & !sr', t: ['[Wie gehen Sie mit Kritik am Geschäftsmodell um|Was sagen Sie Kritikern Ihres Kurses]?'] },
        { if: 'topic=="allgemein"', t: ['[Was ist Ihnen in diesem Quartal am wichtigsten|Was steht für Sie im Vordergrund|Worauf sollen wir in den nächsten Monaten achten]?'] },
      ],
    },
    beispiel(i) { const d = wuerfel(i, 'cfr'); return { topic: d.one(THEMEN), F: callBsp(d) }; },
  },

  // ==================================================================== Antwort des Vorstands
  /** Daten: {topic, ton (offen|ausweichend|vorsichtig|souveraen), F} – keine Aussage zum Kurs, Zahlen nur aus F */
  'npcCall.antwort': {
    llm: 'npcCall', label: 'Telefonkonferenz: Antwort des Vorstands', len: [40, 600],
    check: { facts, forbid: KURS },
    vars: (d) => {
      const ton = TOENE.includes(d.ton) ? d.ton : 'souveraen';
      return { ...callVars(d.F), topic: THEMEN.includes(d.topic) ? d.topic : 'allgemein', ton, ausw: ton === 'ausweichend', vorsicht: ton === 'vorsichtig' };
    },
    rules: ANTWORT,
    beispiel(i) { const d = wuerfel(i, 'can'); return { topic: d.one(THEMEN), ton: d.one(TOENE), F: callBsp(d) }; },
  },

  // ==================================================================== Vorstandszeugnis
  /**
   * Daten: npcreview compute() – {name, sector, ceo, ceoSince, partial, grade, gradeLabel, tsr, sectorTsr, peers, surprise, ratingFrom, ratingTo,
   *   notch, umbau ('ok'|'fail'|'laeuft'|null), phase {from, to}|null}. Ausgabe: zwei bis drei Absätze.
   */
  npcReview: {
    llm: 'npcReview', label: 'Vorstandszeugnis', len: [120, 900],
    check: { facts: (d, v) => `${JSON.stringify(d)} ${JSON.stringify(v.fx)}` },
    vars(d) {
      const f1 = (x) => nf(x, 1);
      const sp = (x) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${f1(Math.abs(x * 100))} %`;
      const tsrDa = Number.isFinite(d.tsr), diff = tsrDa ? d.tsr - (d.sectorTsr ?? 0) : 0;
      const g = Number(d.grade) || 3;
      return { ...firmaVars(d.name), branche: SECTORS[d.sector]?.name ?? 'Branche', chef: d.ceo ?? null, g, gut: g <= 2, mittel: g === 3 || g === 4, schlecht: g >= 5,
        tsrDa, gleich: Math.abs(diff) < 0.0005, mehr: diff > 0, suDa: Number.isFinite(d.surprise), ueber: (d.surprise ?? 0) >= 0, bon: !!(d.ratingFrom && d.ratingTo),
        bonPlus: d.notch > 0, bonMinus: d.notch < 0, um: d.umbau ?? '', erneuerung: d.phase?.to === 'erneuerung', niedergang: d.phase?.to === 'niedergang',
        fx: { tsr: tsrDa ? sp(d.tsr) : '', diff: `${f1(Math.abs(diff * 100))} Prozentpunkte`, su: `${f1(Math.abs((d.surprise ?? 0) * 100))} %`, seit: String(d.ceoSince ?? '') } };
    },
    rules: {
      text: ['<p1>\n\n<p2>[?partial:\n\n<p3>]'],
      p1: [
        'Note {grade} ({gradeLabel}) für <wen:akk>. <urteil>',
        '<urteil> [Das ergibt die|Dafür gibt es die|Unterm Strich steht die|Im Zeugnis steht die] Note {grade} ({gradeLabel}) für <wen:akk>.',
        '[Das Zeugnis|Das Urteil der Redaktion|Die Saisonnote|Die Bewertung zum Saisonende] für <wen:akk>: Note {grade} ({gradeLabel}). <urteil>',
        '<wen> [bekommt|erhält] [in diesem Zeugnis|zum Saisonende|für die Saison|von der Redaktion] die Note {grade} ({gradeLabel}). <urteil>',
        'Für <wen:akk> gibt es [diesmal|in dieser Saison|zum Saisonende|im Vorstandszeugnis] die Note {grade} ({gradeLabel}). <urteil>',
        'Mit der Note {grade} ({gradeLabel}) [geht|startet] <wen> aus dieser Saison[ in die nächste|]. <urteil>',
        '[Zeugnistag bei|Saisonbilanz für|Abrechnung bei|Bilanz der Spitze von] {name}: Note {grade} ({gradeLabel})[?chef: für {chef}]. <urteil>',
        'Urteil „{gradeLabel}“: [So lautet|Das ist] die Note {grade} für <wen:akk>. <urteil>',
      ],
      wen: [{ if: 'chef', t: ['{chef} (Vorstandsvorsitz von {name})', '{chef} an der Spitze von {name}'] }, { if: '!chef', t: ['der Vorstand von {name}', 'die Führung von {name}', 'das Spitzenteam von {name}'] }],
      urteil: [
        { if: 'gut', t: ['[Eine Saison, mit der die Aktionäre von {k} zufrieden sein können|Der Vorstand von {k} hat geliefert|Eine starke Bilanz für {k}|Ein Jahr, das {k} vorangebracht hat] – [die Kennzahlen sprechen eine klare Sprache|das zeigt sich in fast allen Werten|wenige Firmen der Branche {branche} schneiden besser ab].'] },
        { if: 'mittel', t: ['[Licht und Schatten bei {k}|Eine gemischte Saison für {k}|Bei {k} halten sich Gelungenes und Verpasstes die Waage] – [einiges lief gut, anderes nicht|ein Zeugnis mit Luft nach oben|für eine bessere Note fehlte der Schwung].'] },
        { if: 'schlecht', t: ['[Eine Saison zum Vergessen für {k}|Der Vorstand von {k} hat enttäuscht|Für {k} war es ein schwaches Jahr] – [die Kennzahlen lassen kaum einen anderen Schluss zu|Fortschritte sind kaum zu erkennen|die Aktionäre haben mehr erwartet].'] },
      ],
      p2: ['[?tsrDa:<rendite> ]<su>[?bon: <bonsatz>][?um: <umsatz>][?erneuerung: <phase>][?niedergang: <phase>]'],
      rendite: [
        { if: 'gleich', t: ['[Die Aktie von {k}|Das Papier von {k}|Der Titel von {k}] brachte den Aktionären [in der Saison|in dieser Saison|über die Saison] {fx.tsr} einschließlich Dividenden – so viel wie [?peers:die Branche {branche}][?!peers:der Markt]<wt>.', '[Mit|Bei] {fx.tsr} einschließlich Dividenden [lag die Aktie von {k} gleichauf mit|hielt die Aktie von {k} Schritt mit] [?peers:der Branche {branche}][?!peers:dem Markt].'] },
        { if: '!gleich & mehr', t: ['[Die Aktie von {k}|Das Papier von {k}|Der Titel von {k}] brachte den Aktionären [in der Saison|in dieser Saison|über die Saison] {fx.tsr} einschließlich Dividenden, {fx.diff} mehr als [?peers:die Branche {branche}][?!peers:der Markt]<wt>.', '[Mit|Bei] {fx.tsr} einschließlich Dividenden schlug die Aktie von {k} [?peers:die Branche {branche}][?!peers:den Markt] um {fx.diff}<wt>.'] },
        { if: '!gleich & !mehr', t: ['[Die Aktie von {k}|Das Papier von {k}|Der Titel von {k}] brachte den Aktionären [in der Saison|in dieser Saison|über die Saison] {fx.tsr} einschließlich Dividenden, {fx.diff} weniger als [?peers:die Branche {branche}][?!peers:der Markt]<wt>.', '[Mit|Bei] {fx.tsr} einschließlich Dividenden blieb die Aktie von {k} {fx.diff} hinter [?peers:der Branche {branche}][?!peers:dem Markt] zurück<wt>.'] },
      ],
      wt: [{ if: 'mehr & !gleich', t: ['', ', ein klarer Pluspunkt', ' – das spricht für die Arbeit an der Spitze', ', was sich sehen lassen kann'] }, { if: '!mehr & !gleich', t: ['', ', ein deutlicher Makel', ' – das spricht gegen die Arbeit an der Spitze', ', was die Bilanz trübt'] }, { if: 'gleich', t: ['', ', also Durchschnitt', ' – weder Glanz noch Makel'] }],
      ws: [{ if: 'ueber', t: ['', ', die Planung war also eher vorsichtig', ' – ein Zeichen verlässlicher Arbeit', ', was Vertrauen schafft'] }, { if: '!ueber', t: ['', ', die Planung war also zu ehrgeizig', ' – ein Zeichen, dass es im Geschäft hakt', ', was Vertrauen kostet'] }],
      su: [
        { if: 'suDa', t: ['Die Quartalszahlen [von {k}|bei {k}] lagen [im Schnitt|durchschnittlich] {fx.su} [?ueber:über][?!ueber:unter] den Erwartungen[ der Analysten|]<ws>.', '[Im Schnitt|Durchschnittlich] [?ueber:übertrafen][?!ueber:verfehlten] die Quartalszahlen [von {k}|bei {k}] die Erwartungen[ der Analysten|] um {fx.su}<ws>.'] },
        { if: '!suDa', t: ['In der Saison gab es [von {k}|bei {k}] keine Quartalszahlen.', '[Quartalszahlen von {k} lagen in der Saison nicht vor|Quartalszahlen gab es bei {k} in dieser Saison nicht].'] },
      ],
      bonsatz: [
        { if: 'bonPlus', t: ['Die Bonität von {k} stieg von {ratingFrom} auf {ratingTo}[, ein Pluspunkt| – das senkt die Finanzierungskosten|].', 'Die Ratingagentur hob die Note [von {k}|für {k}] von {ratingFrom} auf {ratingTo}[, ein Pluspunkt| – das senkt die Finanzierungskosten|].', '[Beim Rating|Bei der Kreditwürdigkeit|An der Bonitätsfront] ging es aufwärts: {ratingFrom} [wurde zu|verbesserte sich auf] {ratingTo}[ – günstigeres Geld für {k}|].', '[Erfreulich|Gut für die Finanzierung|Ein Lichtblick]: {k} [verbesserte sich|kletterte] beim Rating von {ratingFrom} auf {ratingTo}.'] },
        { if: 'bonMinus', t: ['Die Bonität von {k} fiel von {ratingFrom} auf {ratingTo}[, ein Minuspunkt| – das verteuert die Finanzierung|].', 'Die Ratingagentur senkte die Note [von {k}|für {k}] von {ratingFrom} auf {ratingTo}[, ein Minuspunkt| – das verteuert die Finanzierung|].', '[Beim Rating|Bei der Kreditwürdigkeit|An der Bonitätsfront] ging es abwärts: {ratingFrom} [wurde zu|rutschte auf] {ratingTo}[ – teureres Geld für {k}|].', '[Unerfreulich|Schlecht für die Finanzierung|Ein Rückschlag]: {k} [verschlechterte sich|rutschte] beim Rating von {ratingFrom} auf {ratingTo}.'] },
        { if: '!bonPlus & !bonMinus', t: ['Die Bonität von {k} blieb bei {ratingTo}[, hier gab es keine Bewegung|].', 'An der Bonität von {k} ({ratingTo}) änderte sich [nichts|in der Saison nichts].', '[Beim Rating|Bei der Kreditwürdigkeit|In der Bonitätsfrage] blieb alles beim Alten: {ratingTo}[ für {k}|].', '{ratingTo} [lautete das Rating von {k} zu Beginn und auch am Ende der Saison|stand für {k} am Anfang wie am Ende der Saison].'] },
      ],
      umsatz: [
        { if: 'um=="ok"', t: ['Der Umbau [von {k}|bei {k}] [zahlt sich aus|hat sich gelohnt|zeigt Wirkung][, das spricht für den Vorstand|].', '[Gelungen ist auch|Aufgegangen ist|Ein Erfolg war] der Umbau[ von {k}| bei {k}][ – die Neuordnung trägt Früchte|].', '[Was den Umbau angeht|Beim Umbau|Zum Umbau]: [Er wirkt|Die Rechnung geht auf|Das Ziel ist erreicht][, und das spricht für den Vorstand|].'] },
        { if: 'um=="fail"', t: ['Der Umbau [von {k}|bei {k}] [hat die Ziele verfehlt|blieb hinter den Zielen zurück|hat nicht gebracht, was er sollte][, das wiegt schwer|].', '[Gescheitert ist dagegen|Verfehlt hat sein Ziel|Nicht aufgegangen ist] der Umbau[ von {k}| bei {k}][ – ein schwerer Makel|].', '[Was den Umbau angeht|Beim Umbau|Zum Umbau]: [Die Ziele sind verfehlt|Die Rechnung ging nicht auf|Das Vorhaben ist gescheitert][, und das wiegt schwer|].'] },
        { if: 'um=="laeuft"', t: ['Der Umbau [von {k}|bei {k}] läuft noch, das Ergebnis steht aus.', 'Ob sich der laufende Umbau [von {k}|bei {k}] auszahlt, [ist noch offen|zeigt sich erst später].', '[Noch nicht abgeschlossen ist|Noch im Gang ist|Weiter offen ist] der Umbau[ von {k}| bei {k}][ – das Urteil darüber folgt später|].'] },
      ],
      phase: [
        { if: 'erneuerung', t: ['{k} hat den Niedergang hinter sich gelassen und erneuert sich.', '{k} [hat die Wende geschafft|ist aus dem Niedergang heraus] und [erneuert sich|stellt sich neu auf].'] },
        { if: 'niedergang', t: ['{k} ist in eine Phase des Niedergangs gerutscht.', '{k} [ist in den Niedergang gerutscht|steckt nun im Niedergang].'] },
      ],
      p3: ['[?chef:{chef}][?!chef:Der Vorstand von {k}] ist erst seit Handelstag {fx.seit} im Amt – [das Zeugnis gilt für eine kurze Amtszeit|vieles davon geht noch auf die Zeit davor zurück|ein abschließendes Urteil wäre verfrüht].'],
    },
    beispiel(i) {
      const d = wuerfel(i, 'rev');
      const f = firmaBsp(d);
      const v = d.chance(0.85) ? vorstandBsp(d) : null;
      const R = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B'];
      const r0 = d.int(0, 5), r1 = Math.max(0, Math.min(5, r0 + d.int(-1, 1)));
      const tsr = d.chance(0.9) ? d.num(-0.5, 0.8, 4) : null, sectorTsr = d.num(-0.3, 0.4, 4), surprise = d.chance(0.85) ? d.num(-0.08, 0.08, 4) : null;
      const ratingFrom = d.chance(0.8) ? R[r0] : null, notch = ratingFrom ? r0 - r1 : 0, umbau = d.one([null, null, 'ok', 'fail', 'laeuft']);
      // Note aus den Kennzahlen, damit Urteil und Zahlen zusammenpassen
      const score = (tsr == null ? 0 : (tsr - sectorTsr) * 4) + (surprise ?? 0) * 15 + notch * 0.5 + (umbau === 'ok' ? 0.5 : umbau === 'fail' ? -0.5 : 0);
      const grade = Math.max(1, Math.min(6, Math.round(3.5 - score)));
      return { name: f.name, sector: f.sector, ceo: v?.name ?? null, ceoSince: d.int(5, 200), partial: d.chance(0.2), grade, gradeLabel: { 1: 'sehr gut', 2: 'gut', 3: 'befriedigend', 4: 'ausreichend', 5: 'mangelhaft', 6: 'ungenügend' }[grade],
        tsr, sectorTsr, peers: d.int(0, 5), surprise, ratingFrom, ratingTo: R[r1], notch, umbau, phase: d.chance(0.25) ? { from: 'reife', to: d.one(['erneuerung', 'niedergang']) } : null };
    },
  },
};
