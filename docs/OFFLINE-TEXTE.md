# Offline-Texte

WiBoSim formuliert viele Texte mit einem Sprachmodell (Zeitung, Bürgerstimmen, Reden, Coach …). Ohne Modell – oder
wenn es ausfällt, zu langsam ist oder sein Stundenbudget verbraucht hat – sprang bisher eine feste Vorlage ein: meist
ein einziger Satzbau je Text, der sich nach wenigen Tagen wiederholt. Die **Offline-Textmaschine** (`server/src/offtext/`)
ersetzt diese Vorlagen durch einen großen, regelbasierten Textbestand: deterministisch, mit Gedächtnis gegen
Wiederholungen und mit denselben Prüfungen wie die Modelltexte.

Die Reihenfolge ist überall gleich: **Offline-Text sofort** (statt der alten Vorlage) → das Modell darf ihn wie bisher
nachträglich ersetzen. Die alte Vorlage bleibt als Notfall, falls der Offline-Bestand ausnahmsweise nichts Gültiges
liefert. Der Client sieht weiter `by: 'vorlage'` bzw. `by: 'ki'`.

## Inhalt

1. [Bestandsaufnahme: alle Textzwecke](#1-bestandsaufnahme-alle-textzwecke)
2. [Aufbau der Maschine](#2-aufbau-der-maschine)
3. [Regel-Syntax](#3-regel-syntax)
4. [Ein Gebiet umstellen](#4-ein-gebiet-umstellen)
5. [Prüfwerkzeug und Zielwerte](#5-prüfwerkzeug-und-zielwerte)
6. [Admin: Schalter „nur Offline-Texte“, Diagnose](#6-admin-schalter-nur-offline-texte-diagnose)
7. [Stand Gebiet B (Politik & Volk)](#7-stand-gebiet-b-politik--volk)
8. [Stand Gebiet C (Spieler, Coach, Märkte)](#8-stand-gebiet-c-spieler-coach-märkte)

---

## 1. Bestandsaufnahme: alle Textzwecke

Gebiete: **A** Presse & Firmen-Nachrichten · **B** Politik & Volk · **C** Spieler, Coach, Erlebnis, Märkte, Rivalen ·
**D** Spielerfirma & Admin. Spalte „Rückfall heute“ beschreibt, was ohne Modell erscheint (vor der Umstellung).
Zwecke mit Punkt (`popReport.absatz`) sind Offline-Zwecke unterhalb eines Modell-Zwecks (Budget/Statistik laufen über
den Teil vor dem Punkt).

### Gebiet B – Politik & Volk (umgestellt, 29 Offline-Zwecke für 15 Modell-Zwecke)

| Modul | Modell-Zweck | Zweck | Textart / Länge | Daten | Rückfall heute (vor Umstellung) | Offline-Zweck(e) |
|---|---|---|---|---|---|---|
| popvoice.js | popWeek | Stimmungsbericht der Woche | Bericht, 3–5 Sätze | Stimmung/Veränderung/Gründe je Gruppe, Inflation, Arbeitslosigkeit, Konsumklima, Haushaltskrise | `weekTemplate`: 1 Satzbau, 5 Sätze fest | `popWeek` |
| popvoice.js | popReport | Reportage „Stimmung in Wiborien“ | 5 Absätze, je 2–4 Sätze | wie oben + erfundene Person je Gruppe | `reportageTemplate`: 1 Satzbau je Absatz | `popReport.absatz` |
| popvoice.js | popVoices | Bürgerstimmen zu Anlässen (Inflation, Jobs, Haushalt, Energie, Protest) | 2 Zitate mit Rolle und Ort | Anlass, Gruppen | je Gruppe/Anlass 3–4 feste Zitate | `popVoices.stimme` |
| population.js | bevoelkerung | Bürgerstimmen zu Gesetzen | 2 Zitate | Gesetz, Wirkung je Gruppe | `VOICES` pos/neg, Auswahl mit Math.random | `bevoelkerung.stimme` |
| popvoice.js | popProtest | Protest-/Streikmeldung, Ausgang | Meldung 4–5 Sätze; Ausgang 1–2 Sätze | Gruppe, Ort, Verband, Forderungen, Branche, Anlass | `protestDetails` (1 Satzbau), `protestOutcomeTpl` (1 Satz je Art) | `popProtest.meldung`, `popProtest.ausgang` |
| popvoice.js | popPolls | Umfrage-Kommentar im Wahlkampf | 3–6 Sätze | Umfrage, Regierungslager, Wählerwanderung | `pollTemplate`: 1 Satzbau | `popPolls` |
| popvoice.js | popAsk | „Frag das Volk“ | Einschätzung 3–5 Sätze + 2 Stimmen | Entwurf, Wirkung je Gruppe | `askTemplate`: 1 Satzbau | `popAsk`, `bevoelkerung.stimme` |
| polai.js | polVorlage | KI-Gesetzesvorlagen | JSON-Entwurf | Nachrichtenlage | kein Text – der feste Katalog (world.js) gilt | – (bewusst nicht offline, s. u.) |
| polai.js | polAusschuss | Ausschussbericht „Was ändert sich für wen?“ | 4–7 Sätze | Branchenwirkung, Gruppen, Haushalt, Recht | `committeeTpl`: 1 Satzbau | `polAusschuss` |
| polai.js | polProgramm | Kurzprogramm der Parteien, Vorschlag für Spielerparteien | 3–5 Sätze, Wir-Form | Haltung auf 3 Achsen, Kernvorhaben | `programTpl`: 1–2 Sätze je Achse | `polProgramm` |
| polai.js | polWahlkampf | TV-Duell (Fazit), Kundgebung, Patzer | 1–3 Sätze | Kandidat, Ort, Thema, Haltung | je 1 Satzbau | `polWahlkampf.fazit`, `.kundgebung`, `.patzer` |
| polai.js | polKoalition | Chronik der Koalitionsverhandlungen | je Schritt 1–2 Sätze | Parteien, Sitze, Streitachse, Ressorts, Vorhaben | je Schritt 1 Satzbau | `polKoalition.sondierung`, `.streit`, `.ressorts`, `.allein`, `.einigung` |
| polai.js | polBuergerfrage | Bürgerfrage, Antwort des Büros | Frage 1–2 Sätze; Antwort 2 Sätze ohne Ziffern | Thema, Amt, Name | 1 Frage je Thema, 1 Antwort | `polBuergerfrage.frage`, `.buero` |
| polai.js | polBriefing | Morgenbriefing Parlament | 2–5 Sätze | Vorlagen, Stufe, Branchen | 1 Satzbau | `polBriefing` |
| polai.js | polEnthuellung | Lobby-Skandal, auffällige Spende | 3–4 Sätze | Firma, Vorlage, Spender, Betrag, Amt | je 1 Satzbau | `polEnthuellung.lobby`, `.spende` |
| stage.js / stagepolitics.js | stagePolitics | Reden, Regierungserklärung, Wahlaufrufe, Misstrauensvotum/Erwiderung | 2–6 Sätze | Vorlage, Haltung, Partei der Sprecherin, Wirtschaft, Haushalt, Regierung/Opposition | je 3 Sätze zur Auswahl | `stagePolitics.rede`, `.erklaerung`, `.wahlaufruf`, `.misstrauen`, `.erwiderung` |
| letters.js | expLetters | Vorauswahl Leserbriefe: Begründung | Stichwort | Bewertung nach Regeln, Art der Zuschrift, Themen | 2 feste Stichworte | `expLetters.grund` |

`polVorlage` bleibt ohne Offline-Gegenstück: ein Gesetzentwurf hat Spielwirkung (Branchen, Makro, Kosten). Ohne Modell
kommen Vorlagen aus dem geprüften Katalog in world.js; eine zufällig zusammengesetzte Vorlage wäre nicht balanciert.

### Gebiete A, C, D (A und D noch nicht umgestellt; Stand C in Abschnitt 8)

Rückfall heute jeweils: feste Vorlage aus den Spieldaten im Modul (meist ein Satzbau je Text, teils mit kleiner Auswahl);
Umfang und Varianten beim Umstellen mit dem Prüfwerkzeug messen (Abschnitt 5, „vorher“-Messung wie in Abschnitt 7).

| Gebiet | Modul | Modell-Zweck(e) | Zweck |
|---|---|---|---|
| A | press.js | pressNews, pressPaper | Zeitungsmeldungen, Ausgaben der Börsenzeitung |
| A | firmpress.js, firmweek.js, analystreact.js | firmPress u. a. | Firmen-Pressemitteilungen, Wochenrückblick, Analystenreaktionen |
| A | npcrss.js, npccall.js, npcshort.js, npcreview.js | npcRssCheck, npcCall, npcShort, npcReview | NPC-Meldungen, Telefonkonferenzen, Leerverkäufer-Studien, Vorstandszeugnisse |
| A | story.js | story | Geschichten der Woche |
| C | coach.js | coach, coachHilfe | Coach-Hinweise, Hilfe |
| C | away.js | expAway | Rückkehr-Zusammenfassung |
| C | playerai.js | spBeispiel, spClanchronik, spFondsbrief, spKommentator, spLaudatio, spMeldungscheck, spSpielbericht, spUrkunde, spWochenbrief | Spielertexte |
| C | portrait.js | prtFazit | Porträt-Fazit |
| C | mktai.js | mktAnalysten, mktAufsicht, mktHauptversammlung, mktKonzern, mktProtokoll, mktRohstoffe, mktTelefonkonferenz, mktZentralbank | Marktkommentare |
| C | stage.js | stageReview, stageInterview | Rückblick, Interview |
| C | rivalmind.js | rivalen (Teile view, comment, politics) | Lagebild und Notizen der Rivalen |
| D | firmai.js | firmbrief, firmcoach, firmzeitung, firmantwort, firmlebenslauf, firmkrise, firmproduktname, firmpressecheck, firmpresseentwurf, firmgewerkschaft (auch genutzt von firmcall.js, firmip.js) | Spielerfirma |
| D | firmops.js, firmnet.js, firmlegacy.js, firmleague.js | firmprojekt, firminvestor, wirtschaftsrat, firmrueckblick, firmliga | Projekte, Investoren, Wirtschaftsrat, Rückblick, Liga |
| D | opsdesk.js | opsSummary, opsDraft | Admin-Leitstand |

Zählung: A 4 Modulgruppen (≈ 10 Zwecke), B 15 Modell-Zwecke (29 Offline-Zwecke), C ≈ 25 Zwecke, D ≈ 17 Zwecke.

---

## 2. Aufbau der Maschine

```
server/src/offtext/
  index.js       Register, OffText (render, stats, diag, snapshot), offRender(g, zweck, daten, ctx)
  engine.js      Parser, Session (Auswahl, Bedingungen), Gedächtnis (Memory), Ähnlichkeit, Satztrennung
  de.js          deutsche Hilfen: Zahlen, Prozent, Euro, Vorzeichen, Nomen mit Kasus, Listen, Feinschliff
  check.js       Qualitätsprüfung (offene Platzhalter, doppelte Wörter, Zeichensetzung, kicheck, textcheck)
  corpus/
    index.js     sammelt die Gebiete (jedes registriert sich in seiner eigenen Datei)
    gemeinsam/   Namen, Orte, gemeinsame Regeln (person(), zudem, tageszeitwort …)
    a-presse/    Gebiet A (leer, Vorlage für die Umstellung)
    b-politik/   Gebiet B: figuren.js, volk.js, politik.js, parteien.js, buehne.js, briefe.js, beispiele.js
    c-spieler/   Gebiet C (Spieler, Coach, Erlebnis, Märkte, Rivalen)
    d-firma/     Gebiet D (leer)
server/scripts/offtext-check.mjs   Prüfwerkzeug
```

**Schnittstelle.** `offRender(g, 'zweck', daten, { key })` liefert `{ text, title?, …felder, by: 'offline' }` oder `null`
(dann alte Vorlage). `g.offtext` ist die Instanz mit Spielstand-Gedächtnis; ohne Spiel (Tests, reine Funktionen) nimmt
`offRender(null, …)` eine gemeinsame Instanz ohne Speicherung.

**Determinismus.** Kein `Math.random`. Startwert = FNV-Hash aus Zweck, `key` (sonst den Daten), Spieltag und dem Zähler
des Zwecks; daraus ein Mulberry32-Generator. Gleicher Spielstand + gleiche Daten = gleicher Text.

**Wiederholungsschutz.** Das Gedächtnis (`Memory`) merkt sich
- je Auswahlstelle die zuletzt gewählten Alternativen (Stelle = Zweck/Regel/Position im Quelltext, stabil über Neustarts) – sie werden gemieden, bis alles durch ist;
- je Zweck die letzten 48 Sätze (12 Spieltage) und die Prüfsummen der letzten 400 Sätze.

Jeder Text bekommt bis zu 8 Versuche; gewertet wird `exakte Wiederholung × 10 + ältere Wiederholung × 2 +
Ähnlichkeit über 0,82 (Trigramm-Jaccard) × 5`; der beste Versuch gewinnt, ein Versuch ohne Treffer sofort.
Speichergrenzen: höchstens 8000 Auswahlstellen, Satzlisten je Zweck begrenzt. Das Gedächtnis liegt im Spielstand
(`meta.offtext`, game/persist.js) und übersteht Neustarts.

**Qualität.** Jeder Text läuft durch `check.js`: Länge (`len`), keine offenen Platzhalter (`{ } < > [ ]`, `undefined`,
`NaN`), keine doppelten Wörter, saubere Zeichensetzung, `kiIssue` aus kicheck.js (keine echten Firmen/Personen/Parteien,
keine Zahlwörter wie „drei Prozent“, keine englischen Wörter), `languageIssueDeep`, `textSlip`; dazu je Zweck
`check.facts` (Zahlen nur aus den Daten), `check.forbid` (z. B. keine Kursaussagen in Politiktexten), `check.noDigits`.
Ein Versuch mit Befund wird verworfen.

**Zählung.** `g.offtext.stats(modellZweck)` → `{ n, wiederholt, aehnlich, quote, fehlschlag, neuversuche }`,
`g.offtext.diag()` je Offline-Zweck mit Prüfgründen.

---

## 3. Regel-Syntax

Ein Zweck ist ein Objekt im Gebiet (`zwecke: { id: def }`), Regeln sind Listen von Alternativen:

```js
popWeek: {
  label: 'Stimmungsbericht der Woche', len: [120, 780],          // Pflicht: Länge in Zeichen
  llm: 'popWeek',                                                 // Modell-Zweck (Standard: Teil vor dem Punkt)
  vars(daten, h, ctx) { return { best: …, krise: !!daten.haushaltskrise }; },   // abgeleitete Variablen
  check: { facts: (d, v) => JSON.stringify(d), forbid: [RE], noDigits: false },
  felder: ['wer'], ausgabe: (v) => ({ who: … }), vorab: ['zitat'],
  rules: { text: ['<einstieg> <grund> [?krise:<krise>]'], einstieg: ['…', { if: 'krise', w: 2, t: '…' }] },
  beispiel: (i) => ({ … }),                                       // Beispieldaten für Prüfwerkzeug und Tests
}
```

| Schreibweise | Bedeutung |
|---|---|
| `'Text'` oder `{ t, w, if }` | Alternative; `w` Gewicht, `if` Bedingung, `t` darf selbst eine Liste sein |
| `<regel>` | Regel einsetzen (eigene Regeln, dann `regeln` des Gebiets, dann gemeinsame) |
| `<regel_{x.id}>` | Regelname mit Platzhalter (z. B. je Gruppe) |
| `<regel@pfad>` | Regel mit `x` = Wert unter `pfad` (z. B. ein Listeneintrag) |
| `{pfad}` · `{pfad\|filter:arg}` | Platzhalter mit Filtern (verkettbar) |
| `[a\|b\|c]` | Auswahl im Satz (mit Gedächtnis je Stelle) |
| `[?text]` · `[?30:text]` | optional (50 % bzw. 30 %) |
| `[?flag:text]` · `[?!flag:text]` · `[?a & !b:text]` | nur wenn Bedingung (nicht) erfüllt |
| `[~a\|b\|c]` | alle Teile in gemischter Reihenfolge |
| `[~&a\|b\|c]` | gemischt als Aufzählung: „b, a und c“ |
| `\[` | wörtliches Zeichen |

Bedingungen: `flag`, `!flag`, `a & b`, `a \| b`, Vergleiche `x>=3`, `x<0`, Gleichheit `art=="einigung"`. Immer gesetzt:
`stunde`, `tageszeit` und das Flag `morgens`/`mittags`/`nachmittags`/`abends`/`nachts` (aus `ctx.now`, Zeitzone des Spiels).

**Filter** (de.js): `nom gen dat akk` (Nomen mit Artikel), `kern`, `ein` (unbestimmt), `ohne` (ohne Artikel),
`num:einzahl:mehrzahl` (Verb nach Nomen/Liste/Zahl), `pron`, `cap`, `lc1`, `lower`, `upper`, `zahl[:d]`, `ganz`, `pct[:d]`,
`eur`, `signed[:d]` (mit echtem Minus „−“), `abs`, `pkt`, `pkte`, `tage` (Handelstage), `menge:ein:mehr`, `stufe`,
`liste`, `oder`, `vorname`, `nachname`, `sgen` (Genitiv-s), `ohnepunkt`, `zitat`.

**Nomen mit Kasus** statt Artikel im Text: `nomen('m', 'Gewerkschaftsbund Wiborien')` → `{nom: 'der …', dat: 'dem …', …}`;
`grundNomen()`/`GRUPPE_NAMEN` in figuren.js zeigen das Muster. Damit gibt es kein „bei die Beschäftigten“.

**Zahlen**: immer als Ziffern im Spielformat (de.js); Zahlwörter („drei Prozent“) verbietet die Prüfung.

**Feinschliff**: Leerzeichen, Satzzeichen, Großschreibung nach Satzende und am Anfang regelt `feinschliff()`. Satzanfänge
nach Doppelpunkt mit Zitat brauchen den Doppelpunkt im Auftakt (siehe `STIMMEN_RAHMEN` in volk.js).

---

## 4. Ein Gebiet umstellen

1. **Bestand anlegen** in `corpus/<gebiet>/` (Vorbild `b-politik/`): `index.js` exportiert
   `{ gebiet, name, zwecke, regeln }`; Zwecke in Themen-Dateien, gemeinsame Bausteine (Figuren, Orte, Floskeln) in eigener
   Datei. Nur fiktive Namen (Listen in `gemeinsam/namen.js` nutzen und erweitern), keine echten Firmen/Personen.
2. **Datenvertrag festlegen**: der Kommentar „Daten:“ über jedem Zweck beschreibt, was das Modul übergibt. Lieber
   Rohdaten übergeben und im Bestand formulieren (`vars`).
3. **`beispiel(i)`** schreiben – realistische, wechselnde Daten (`dice(i, salz)` aus beispiele.js); sie speisen Prüfwerkzeug
   und Tests.
4. **Modul umstellen**: dort, wo die alte Vorlage entsteht, `offRender(g, 'zweck', daten, { key })?.text ?? alteVorlage(…)`.
   Die Modellanfrage bleibt; ihr `template` ist jetzt der Offline-Text. Keine `Math.random`-Auswahl mehr.
5. **Prüfen** mit `node scripts/offtext-check.mjs --gebiet a --beispiele 500` und iterieren, bis die Zielwerte stehen.
6. **Tests**: `src/offtext/gebiet-<x>.test.js` nach dem Muster von `gebiet-b.test.js` (alle Zwecke gültig, Varianz mit fester
   Beispielmenge, Pflichten einzelner Zwecke). Feste Uhrzeiten (`Date.UTC(…)`).
7. Bestehende Tests des Moduls laufen lassen (Erwartungen an Inhalte, z. B. Namen von Verbänden, bleiben erfüllt).

**Varianz erreichen – Erfahrungswerte aus Gebiet B**
- Gezählt werden Sätze. Ein datenarmer Satz („Die Proteste ebbten ab.“) braucht einige tausend Kombinationen, sonst
  wiederholt er sich bei 500 Texten zwangsläufig. Darum: mehrere Auswahlstellen je Satz (Auftakt × Aussage × Nachsatz),
  `[~&…]`-Aufzählungen, optionale Einschübe.
- Datenarme Sätze an datenreiche hängen (Semikolon, Gedankenstrich) statt sie allein stehen zu lassen.
- Fragezeichen trennen Sätze: kurze Fragen („Woran liegt das?“) zählen als eigener, sich wiederholender Satz.
- Einzelne Wendungen nicht zu oft als Erste-Wahl-Gewicht setzen; das Gedächtnis verteilt ohnehin.

---

## 5. Prüfwerkzeug und Zielwerte

```
cd server
node scripts/offtext-check.mjs                       # alle Zwecke, 300 Beispiele
node scripts/offtext-check.mjs --gebiet b --beispiele 500
node scripts/offtext-check.mjs --zweck popWeek,popAsk --zeigen 5
OFFTEXT_TOP=20 node scripts/offtext-check.mjs --zweck polAusschuss   # die 20 häufigsten Sätze
```

Ausgabe je Zweck: Anteil verschiedener Sätze (normalisiert: klein, Zahlen → `#`, nur Sätze ab 12 Zeichen), Zahl der
Sätze, Wiederholungen in Folge (derselbe Satz in zwei aufeinanderfolgenden Texten), Ausfälle (kein gültiger Text),
Prüfungsfehler, Länge min/mittel/max, verworfene Versuche mit Grund, die häufigsten Sätze.

**Zielwerte**: ≥ 90 % verschiedene Sätze bei 500 Beispielen, 0 Wiederholungen in Folge, 0 Ausfälle, 0 Prüfungsfehler.
`--streng` beendet mit Fehlercode, wenn ein Ziel verfehlt ist.

---

## 6. Admin: Schalter „nur Offline-Texte“, Diagnose

- **Einstellungen → KI-Auswertung → „Sprachmodell aus – nur Offline-Texte“** (`settings.news.llmOffline`): LlmHub stellt
  keine Anfragen mehr (`available` = falsch, `ask`/`askText`/`analyze` liefern sofort `null`, Rückfälle werden gezählt).
  Alle umgestellten Texte kommen aus dem Bestand, die übrigen aus ihren Vorlagen.
- **Leitstand (Admin, KI)**: Hinweis oben, wenn der Schalter an ist; je Modell-Zweck „N offline“ und die
  Wiederholungsquote der Offline-Texte.
- **Diagnose `ki`**: `nurOffline`, je Zweck `offline: {texte, wiederholt, quote, fehlschlag}` und `offlineTexte` (je
  Offline-Zweck mit den häufigsten Prüfgründen).

---

## 7. Stand Gebiet B (Politik & Volk) – abgeschlossen

Alle 29 Offline-Zwecke erreichen die Zielwerte (≥ 90 % verschiedene Sätze bei 500 Beispielen, 0 Wiederholungen in Folge,
0 Ausfälle, 0 Prüfungsfehler). `gebiet-b.test.js` prüft das Varianzziel für **alle** B-Zwecke (300 Beispiele je Zweck,
fester Startwert).

Bestand: 29 Offline-Zwecke, 451 Regeln, 1916 Alternativen mit 5093 Auswahlteilen in `[a|b]`, gut 22 000 Wörter
(vorher, gleich gezählt: 313 Regeln, 1113 Alternativen, 2017 Auswahlteile, gut 11 000 Wörter);
Namen: 83 weibliche und 81 männliche Vornamen, 145 Nachnamen, 42 Städte, 30 Dörfer, 10 Viertel von Wiborg (alle erfunden).

Varianz (Anteil verschiedener Sätze, Beispieldaten aus `beispiel()`):

| Zweck | alte Vorlage (300 Texte) | erste Umstellung (500 Texte) | jetzt (500 Texte) | in Folge jetzt |
|---|---|---|---|---|
| popWeek | 12,4 % | 93,4 % | 93,4 % | 0 |
| popReport.absatz | 25,0 % | 93,6 % | 93,6 % | 0 |
| popVoices.stimme | (3–4 Zitate je Fall) | 95,0 % | 95,0 % | 0 |
| bevoelkerung.stimme | (Math.random) | 93,6 % | 93,6 % | 0 |
| popProtest.meldung | 22,0 % | 96,0 % | 96,0 % | 0 |
| popProtest.ausgang | 9,7 % | 100 % | 100 % | 0 |
| popPolls | 27,6 % | 93,0 % | 93,0 % | 0 |
| popAsk | 44,7 % | 92,1 % | 92,1 % | 0 |
| polAusschuss | 1 Satzbau | 58,0 % | 96,8 % | 0 |
| polProgramm | 1–2 Sätze je Achse | 40,1 % | 93,0 % | 0 |
| polWahlkampf.kundgebung | 1 Satzbau | 64,5 % | 97,3 % | 0 |
| polWahlkampf.patzer | 1 Satzbau | 63,0 % | 95,6 % | 0 |
| polWahlkampf.fazit | 1 Satzbau | 71,0 % | 100 % | 0 |
| polKoalition.sondierung | 1 Satzbau | 33,2 % | 93,0 % | 0 |
| polKoalition.streit | 1 Satzbau | 51,3 % | 94,7 % | 0 |
| polKoalition.ressorts | 1 Satzbau | 20,0 % | 100 % | 0 |
| polKoalition.allein | 1 Satzbau | 3,0 % | 99,0 % | 0 |
| polKoalition.einigung | 1 Satzbau | 78,1 % | 98,9 % | 0 |
| polBuergerfrage.frage | 1 Frage je Thema | 14,0 % | 96,3 % | 0 |
| polBuergerfrage.buero | 1 Antwort | 50,5 % | 97,8 % | 0 |
| polBriefing | 1 Satzbau | 72,3 % | 97,0 % | 0 |
| polEnthuellung.lobby | 1 Satzbau | 40,5 % | 93,2 % | 0 |
| polEnthuellung.spende | 1 Satzbau | 39,4 % | 91,8 % | 0 |
| stagePolitics.rede | 3 Sätze zur Auswahl | 24,0 % | 93,3 % | 0 |
| stagePolitics.erklaerung | 3 Sätze zur Auswahl | 20,3 % | 92,9 % | 0 |
| stagePolitics.wahlaufruf | 3 Sätze zur Auswahl | 3,8 % | 92,1 % | 0 |
| stagePolitics.misstrauen | 1 Satzbau | 4,5 % | 92,9 % | 0 |
| stagePolitics.erwiderung | 1 Satzbau | 0,7 % | 91,4 % | 0 |
| expLetters.grund | 2 Stichworte | 8,4 % | 100 % | 0 |

Was den Politik-Bestand trägt:
- **Parteien-Rhetorik** (`b-politik/parteien.js`): Stil je Partei (`WVP` bürgerlich, `SUW` sozial, `GA` grün, `BB` Heimat,
  `LMP` liberal; Spielerparteien aus ihrer stärksten Achse, sonst „Mitte“) mit eigenen Werten (`wert_<stil>`),
  Selbstbild (`wir_<stil>`), Seitenhieben (`hieb_<stil>`) und Schlussformeln (`schlusswort_<stil>`); dazu Genus und
  Artikel aus dem Parteinamen (`parteiArtikel('Bürgerbund')` → „der“), damit Parteien mit Artikel und im richtigen Kasus
  erscheinen. `programTpl` in polai.js nimmt den Artikel von dort („Der Bürgerbund (BB)“ statt „Die Bürgerbund“).
- **Reden** (`buehne.js`): Anrede im ersten Satz (kein eigener, sich wiederholender Satz) → These je Achse und Seite →
  Belege (Gewinner/Verlierer als „die Betriebe aus …“, Kosten mit Titel der Vorlage, Recht) → Angriff bzw. Angebot →
  Schluss im Parteistil. Regierungserklärung, Wahlaufruf, Misstrauensvotum und Erwiderung nennen Regierung und
  Opposition mit Namen, so dass Sätze mit Zahlen (Schulden, Inflation, Wachstum) nicht leer wiederkehren.
- **Politik** (`politik.js`): Ausschussberichte mit Gruppen als Nomen, Programme mit Kernvorhaben je Partei,
  Koalitionsschritte, Bürgerfragen aus Lebenslagen (Thema × Lage × Frage), Enthüllungen nach Skandalart (Druck,
  Formulierungshilfe, Treffen, Reisen, Studie, Berater).
- **Leserbriefe** (`briefe.js`): Art der Zuschrift (Frage, Empörung, eigene Zahlen, Erfahrung, Lob, sachlich – letters.js
  `letterKind`) und erkannte Themen (`letterTopics`) gehen in die Begründung ein.

Neue (optionale) Daten: `stagePolitics.rede.partei` (stagepolitics.js `offSpeech`, Kürzel der Rednerin bzw. des
Redners), `stagePolitics.misstrauen` / `.erwiderung` mit `regierung`, `opposition`/`alternative`, `partei`, `gruppe`
(polai.js `noConf` nutzt sie jetzt; vorher nur Vorlage), `expLetters.grund.themen` / `.typ`.

Muster für weitere Gebiete: Sätze, die nur Zahlen tragen („Die Inflation liegt bei 4 %.“), wiederholen sich in der
Messung trotz Auswahl, weil Zahlen nicht zählen. Solche Sätze mit wechselnden Daten (Parteien, Titel, Namen) oder einem
zweiten Baustein im selben Satz verbinden, statt sie allein stehen zu lassen.

## 8. Stand Gebiet C (Spieler, Coach, Märkte)

Korpus in `server/src/offtext/corpus/c-spieler/` (eigene Hilfsdateien dort: `figuren.js` Bausteine, `beispiele.js`
Beispieldaten, `forbid.js` Muster gegen Empfehlungen/Prognosen, `hilfe.js` Suche des Hilfe-Chats). Bestand: 35
Offline-Zwecke, rund 480 Regeln, rund 2440 Alternativen mit rund 2650 Auswahlteilen, gut 22000 Wörter.

Alle Module des Gebiets nutzen `offRender` nach dem Muster von coach.js/mktai.js: der Offline-Text steht sofort als
Vorlage, das Modell darf ihn ersetzen (gleicher Weg wie bisher), die festen Vorlagen der Module bleiben als letzter
Rückfall (Zweck aus, Korpus liefert nichts, Prüfung scheitert). Wo ein Modul denselben Text mehrfach anfragt
(Porträt-Fazit, Rückblick der Bühne), merkt es sich den Offline-Text je Schlüssel, damit er beim Neuladen gleich bleibt.

| Offline-Zweck | Modell-Zweck | Modul | Einsatz |
|---|---|---|---|
| `mktBericht` | coach | coach.js | Marktbericht je Börsenphase (Eröffnung, Mittag, Schluss, Abendhandel, Wochenende): Leitindex, Breite, Gewinner/Verlierer, Branchen, Rohstoffe, WiboCoin, Leitzins; Feld `markt` der Tagesnotiz |
| `coach.notiz` | coach | coach.js | Tagesnotiz in vier Tonlagen (aufmunternd, nüchtern, warnend, lobend) |
| `coachHilfe.antwort` / `.keinTreffer` | coachHilfe | coach.js | Hilfe-Chat ohne Modell (siehe unten) |
| `mktZentralbank`, `mktProtokoll`, `mktTelefonkonferenz`, `mktAnalysten`, `mktHauptversammlung`, `mktKonzern`, `mktRohstoffe`, `mktAufsicht` | gleichnamig | mktai.js | ein Absatz je offenem Abschnitt der Vorlage (`#offline`); feste Abschnitte (Abstimmungsergebnis) bleiben |
| `journal.erklaerung` | coach | tradejournal.js | Erklärung der Trade-Auswertung (`explain`, gleiche Auswertung → gleicher Text); Muster-Hinweise und Schlusssatz hängt das Modul an |
| `firmpresseentwurf.bausteine` | firmpresseentwurf | firminfo.js | Formulierungshilfe für Pressemitteilungen ohne Modell: Anlass aus den Stichworten (Produkt, Team, Standort, Partner, Auszeichnung, Veranstaltung, Nachhaltigkeit, Forschung), Firmenname/Branche/Sitz; geprüft mit `checkPress`; auch Rückfall, wenn das Modell keinen gültigen Entwurf liefert |
| `expAway` | expAway | away.js | Rückkehr-Zusammenfassung (`awayData`: Dauer, Depotveränderung, Rang, Orders, Stopps, Dividenden, Meldungen, Gesetze, Zeitungen, Nachrichten, Einladungen) |
| `spWochenbrief` | spWochenbrief | playerai.js | Wochenbrief des Coaches (`weekLetter`) |
| `spUrkunde` | spUrkunde | playerai.js | Urkundentext (`certificate`) |
| `spBeispiel.lage` | spBeispiel | playerai.js | Rechenbeispiel zur Lage eines Begriffs (`exampleOffline`, flacht Briefstufen ab) |
| `spKommentator.wechsel` / `.schluss` | spKommentator | playerai.js | Live-Kommentar im Battle: Führungswechsel, Schlusspfiff (`commentOffline`) |
| `spSpielbericht.battle` / `.turnier` | spSpielbericht | playerai.js | Spielbericht nach Battle bzw. Turnier |
| `spFondsbrief` | spFondsbrief | playerai.js | Brief an die Anteilseigner eines Clanfonds |
| `spClanchronik` | spClanchronik | playerai.js | Saisonchronik eines Clans |
| `spLaudatio.saison` / `.jahr` | spLaudatio | playerai.js | Laudatio auf Saison- bzw. Jahresmeister |
| `stageReview` | stageReview | stage.js (`reviewStoryData` aus stagereview.js) | Rückblick der Bühne |
| `stageInterview.frage` / `.antwort` | stageInterview | stage.js | Interviewfrage der Zeitung, Antwort der Figur je Charakter (ohne Empfehlung) |
| `rivalen.kommentar`, `rivalen.spruch`, `rivalen.vorlage` | rivalen | rivals.js | Handelsnotiz einer Rivalin (ein Satz, ohne Empfehlung), Spruch nach dem Battle, Begründung der Mitzeichnung einer Vorlage |
| `prtFazit` | prtFazit | portrait.js | Porträt-Fazit aus Kennzahlen (KGV gegen Branche, Wachstum, Marge, Rating, Ausblick, Hebel, Quartal, Dividende, Risiko); endet mit „keine Anlageberatung“, wird zusätzlich gegen `ADVICE_RE` geprüft |
| `watch.produkt`, `watch.aktivist` | – (ohne Modell) | watchalerts.js | Wachhinweis zu Produktereignissen und zu einem aktivistischen Investor |

**Hilfe-Chat ohne Modell** (`hilfe.js`): BM25 über Glossar (TERMS), Bereichshilfen (CARD_HELP) und Handbuch
(MANUAL-Abschnitte); Normalisierung Kleinbuchstaben, Umlaute (ä→a, ß→ss), Füllwörter, einfache Stämme, Bindestrich-
Begriffe auch zusammengeschrieben; Synonyme (Short/Leerverkauf, KO/Knock-out/Turbo, Stopp/Stop-Loss, Kosten/Gebühr,
HV, IPO/Börsengang, Level/Stufe, Duell/Battle, Bitcoin/Krypto, Tagebuch/Journal …). Antwort: 2–4 passende Sätze der
besten Stelle (lange Sätze am Komma gekürzt), Verweis auf die Hilfeseite und verwandte Stellen, bei passendem Thema
ein Satz zum Spielstand (Margin-Auslastung und Kaufkraft, offene/bedingte Orders, Stufe und XP, Depot). Schwellen in
`hilfeTrifft`: passt nichts, ehrliche Absage („nichts Passendes“) mit den nächstliegenden Themen. Trefferquote mit 68
typischen Fragen (`corpus/c-spieler/hilfe-fragen.js`): 68/68 unter den ersten drei Quellen, 60/68 als bester Treffer;
Fragen ohne Spielbezug („Wie koche ich Nudeln?“, „Wie wird das Wetter morgen?“) werden abgelehnt.

Varianz (500 Texte, Beispieldaten aus `beispiel()`; die alten Vorlagen hatten je Fall genau eine Fassung). Alle Zwecke
erreichen die Zielwerte: ≥ 90 % verschiedene Sätze, 0 Wiederholungen in Folge, 0 Ausfälle, 0 Prüfungsfehler.

| Zweck | vorher | nachher | Zweck | vorher | nachher |
|---|---|---|---|---|---|
| mktBericht | 92,2 % | 92,2 % | firmpresseentwurf.bausteine | 95,4 % | 95,4 % |
| mktProtokoll | 88,3 % | 95,2 % | mktAnalysten | 88,3 % | 98,5 % |
| mktZentralbank | 74,6 % | 96,0 % | mktHauptversammlung | 76,4 % | 92,8 % |
| mktKonzern | 76,2 % | 100,0 % | mktAufsicht | 74,6 % | 97,8 % |
| mktRohstoffe | 73,3 % | 92,1 % | mktTelefonkonferenz | 68,5 % | 96,1 % |
| coach.notiz | 75,9 % | 95,0 % | journal.erklaerung | 75,9 % | 93,8 % |
| coachHilfe.antwort | 77,1 % | 94,2 % | coachHilfe.keinTreffer | 70,0 % | 100,0 % |

Neue Zwecke (vorher feste Vorlage im Modul, je Fall eine Fassung):

| Zweck | nachher | Zweck | nachher |
|---|---|---|---|
| expAway | 96,9 % | spWochenbrief | 94,6 % |
| spUrkunde | 93,8 % | spBeispiel.lage | 96,9 % |
| stageReview | 94,4 % | spKommentator.wechsel | 99,2 % |
| spKommentator.schluss | 99,0 % | spSpielbericht.battle | 98,6 % |
| spSpielbericht.turnier | 99,6 % | spFondsbrief | 92,3 % |
| spClanchronik | 93,7 % | spLaudatio.saison | 99,4 % |
| spLaudatio.jahr | 99,9 % | stageInterview.frage | 100,0 % |
| stageInterview.antwort | 100,0 % | rivalen.kommentar | 99,8 % |
| rivalen.spruch | 95,6 % | rivalen.vorlage | 91,4 % |
| prtFazit | 91,7 % | watch.produkt | 99,0 % |
| watch.aktivist | 99,6 % |  |  |

Was die Varianz gebracht hat: kurze Einzelsätze (Fragen, Schlusssätze, „Ruhige Woche“) an den Vorsatz gehängt, Namen
und Daten (Firma, Thema, Aktenzeichen, Leitzins) in die Sätze gezogen, je Satz drei Bausteine mit 6–10 Fassungen statt
eines Satzes mit zwei Auswahlstellen. `journal.erklaerung` scheiterte vorher 351-mal an „das das“ (doppeltes Wort);
`mktProtokoll` an einer Zeichensetzung. `coachHilfe.antwort`: Auszüge, die schon allein die Prüfung reißen (echte
Produktnamen in der Kalender-Anleitung, Datenquellen, Formeln), überspringt das Beispiel; im Spiel nimmt coach.js dafür
weiterhin die schlichte Form „Dazu steht in der Hilfe …“.

`gebiet-c.test.js` prüft für alle Zwecke des Gebiets den Zielwert 90 % (300 Beispiele), dazu Pflichtangaben der neuen
Zwecke (Namen, Ränge, Firma, Investor …), keine Empfehlung/Prognose (`forbid.js`) bei Figuren und Porträt, „keine
Anlageberatung“ im Porträt-Fazit und einen einzelnen Satz bei `rivalen.kommentar`.

**Noch nicht umgestellt** (Rückfall wie bisher die festen Vorlagen der Module): `spMeldungscheck` (prüft nur, kein
Text); rivalmind.js: Lagebild der Rivalen und Begründung der Abstimmung (`decideVote`) – Zwecke `rivalen.lagebild` und
`rivalen.abstimmung` sind noch nicht angelegt. Offen außerdem: der Name des Stimmrechtsberaters „Glass & Lewitz“ in
agm.js, mktai.js und dokumente.js klingt an einen echten Anbieter an und sollte durch einen eindeutig erfundenen ersetzt werden.

Fallstrick der Regel-Syntax: In `[?…:…]` verneint ein führendes `!` die ganze Bedingung (`[?!a & b:…]` heißt
`!(a & b)`); für „nicht a und nicht b“ `[?!a | b:…]` schreiben, für „b und nicht a“ `[?b & !a:…]`.

