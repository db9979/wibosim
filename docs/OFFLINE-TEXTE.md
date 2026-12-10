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
8. [Stand Gebiet A (Presse & Firmen-Nachrichten)](#8-stand-gebiet-a-presse--firmen-nachrichten)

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
| stage.js / stagepolitics.js | stagePolitics | Reden, Regierungserklärung, Wahlaufrufe, Misstrauensvotum/Erwiderung | 2–6 Sätze | Vorlage, Haltung, Wirtschaft, Haushalt | je 3 Sätze zur Auswahl | `stagePolitics.rede`, `.erklaerung`, `.wahlaufruf`, `.misstrauen`, `.erwiderung` |
| letters.js | expLetters | Vorauswahl Leserbriefe: Begründung | Stichwort | Bewertung nach Regeln | 2 feste Stichworte | `expLetters.grund` |

`polVorlage` bleibt ohne Offline-Gegenstück: ein Gesetzentwurf hat Spielwirkung (Branchen, Makro, Kosten). Ohne Modell
kommen Vorlagen aus dem geprüften Katalog in world.js; eine zufällig zusammengesetzte Vorlage wäre nicht balanciert.

### Gebiete A, C, D (noch nicht umgestellt)

Rückfall heute jeweils: feste Vorlage aus den Spieldaten im Modul (meist ein Satzbau je Text, teils mit kleiner Auswahl);
Umfang und Varianten beim Umstellen mit dem Prüfwerkzeug messen (Abschnitt 5, „vorher“-Messung wie in Abschnitt 7).

| Gebiet | Modul | Modell-Zweck(e) | Zweck |
|---|---|---|---|
| A | press.js, firmpress.js, firmweek.js, analystreact.js, npcrss.js, npccall.js, npcshort.js, npcreview.js, story.js, newsanalysis.js | – | **umgestellt**, siehe Abschnitt 8 |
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
    a-presse/    Gebiet A: bausteine.js, zeitung.js, firmen.js, konferenz.js, woche.js, geschichte.js, analyse.js, beispiele.js,
                 schlagzeilen.js (Prüfsatz der Nachrichtenbewertung, nur Tests)
    b-politik/   Gebiet B: figuren.js, volk.js, politik.js, buehne.js, briefe.js, beispiele.js
    c-spieler/   Gebiet C (leer)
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

## 7. Stand Gebiet B (Politik & Volk)

Bestand: 29 Offline-Zwecke, 314 Regeln, rund 1150 Alternativen mit rund 1460 Auswahlteilen im Satz, gut 11 000 Wörter;
Namen: 83 weibliche und 81 männliche Vornamen, 145 Nachnamen, 42 Städte, 30 Dörfer, 10 Viertel von Wiborg (alle erfunden).

Varianz (Anteil verschiedener Sätze, Beispieldaten aus `beispiel()`, alte Vorlagen mit denselben Daten gemessen):

| Zweck | vorher (alte Vorlage, 300 Texte) | nachher (500 Texte) | in Folge vorher → nachher |
|---|---|---|---|
| popWeek | 12,4 % | 93,4 % | 249 → 0 |
| popReport.absatz | 25,0 % | 93,6 % | 1952 → 0 |
| popVoices.stimme | (3–4 Zitate je Fall) | 95,0 % | → 0 |
| bevoelkerung.stimme | (Math.random) | 93,6 % | → 0 |
| popProtest.meldung | 22,0 % | 96,0 % | 143 → 0 |
| popProtest.ausgang | 9,7 % | 100 % | 20 → 0 |
| popPolls | 27,6 % | 93,0 % | 67 → 0 |
| popAsk | 44,7 % | 92,1 % | 305 → 0 |

Die Politik- und Bühnenzwecke (`pol*`, `stagePolitics.*`, `expLetters.grund`) sind umgestellt, gültig (0 Ausfälle,
0 Prüfungsfehler, 0 Wiederholungen in Folge bei 40 Texten im Test) und abwechslungsreicher als die alten Vorlagen,
erreichen das Varianzziel aber **noch nicht** (300 Texte: polAusschuss 70 %, polEnthuellung 40–42 %, polProgramm 53 %,
stagePolitics.rede 30 %, Koalitions-Kurztexte und Misstrauensvotum/Erwiderung deutlich darunter). Diese Texte erscheinen
im Spiel selten (einmal je Vorlage, Wahl oder Koalition), brauchen aber für das Ziel noch mehr Auswahlstellen je Satz
(Muster: `volk.js`). Der Test `gebiet-b.test.js` prüft das Varianzziel daher bisher nur für die Volk-Zwecke (Liste
`VARIANZ`); neue Zwecke kommen dort hinzu, sobald sie das Ziel erreichen.

---

## 8. Stand Gebiet A (Presse & Firmen-Nachrichten)

Bestand: 25 Offline-Zwecke, 180 Regeln (dazu 30 gemeinsame Regeln des Gebiets in `bausteine.js`), gut 1000 Alternativen
mit rund 3800 Auswahlstellen, rund 17 000 Wörter. Firmen kommen aus `world.js`, Analysehäuser, Leerverkäufer, Vorstände
und Produkte sind erfunden. Jedes Modul nimmt zuerst den Offline-Text und prüft ihn mit seiner bisherigen Prüfung
(`validate`/`check` des Modell-Zwecks); nur wenn das scheitert, erscheint die alte Vorlage.

| Modul | Offline-Zweck(e) | Einsatz |
|---|---|---|
| press.js | pressNews | Meldungstext ohne Modell (auch bei Absage, leerer Antwort oder Fehler), `by: 'vorlage'` |
| press.js („Die Schlussglocke“) | pressPaper.aufmacher, .aufmacherFirma, .markt, .kommentar, .wochenkommentar, .woche, .sonntag, .feiertag, .morgen, .ruhig | Aufmacher, Markt, Kommentar, Wochenend-, Sonntags-, Feiertags- und Morgenausgabe, ruhiger Politikteil |
| firmpress.js | firmPress.pm, firmPress.adhoc | Pressemitteilung (vier Absätze) und Ad-hoc-Meldung |
| firmpress.js (analystreact.js) | analystReact | Reaktion der Analysehäuser |
| npcshort.js | npcShort.studie | Leerverkäufer-Studie |
| npcrss.js | npcRss.warnung | Schlagzeile zum gesenkten Ausblick |
| npccall.js | npcCall.eroeffnung, .frage, .antwort | Telefonkonferenz (Vorlage bleibt als Rückfall im Datensatz) |
| npcreview.js | npcReview | Vorstandszeugnis zum Saisonende |
| firmweek.js | firmWeek.geschichte, .aufmacher, .kommentar | Wochenzeitung „Firmen der Woche“ |
| story.js | story.gruendung | Gründungsgeschichte |
| newsanalysis.js | newsAnalyse.einordnung | ein Satz zur Wirkung auf Wiborien als erster Grund der Regel-Auswertung (wie das Feld `reason` des Modells) |

Varianz (Anteil verschiedener Sätze, Beispieldaten aus `beispiel()`; „vorher“ = erste Messung mit dem alten Satzbau):

| Zweck | vorher | nachher (500 Texte) |
|---|---|---|
| pressNews | 83,2 % | 93,8 % |
| pressPaper.aufmacher | 50,2 % | 95,5 % |
| pressPaper.aufmacherFirma | 39,9 % | 90,3 % |
| pressPaper.markt | 33,2 % | 99,6 % |
| pressPaper.kommentar | 7,8 % | 94,4 % |
| pressPaper.wochenkommentar | 4,5 % | 91,0 % |
| pressPaper.woche | 43,7 % | 95,6 % |
| pressPaper.sonntag | 6,4 % | 92,1 % |
| pressPaper.feiertag | 46,5 % | 96,3 % |
| pressPaper.morgen | 29,4 % | 98,3 % |
| pressPaper.ruhig | 10,3 % | 100 % |
| firmWeek.geschichte | 83,4 % | 95,1 % |
| firmWeek.aufmacher | 37,1 % | 100 % |
| firmWeek.kommentar | 64,7 % | 93,1 % |
| story.gruendung | 56,8 % | 91,9 % |
| firmPress.pm / .adhoc | feste Vorlage (ein Satzbau) | 94,6 % / 91,3 % |
| analystReact | feste Vorlage | 95,9 % |
| npcShort.studie | feste Vorlage | 97,0 % |
| npcRss.warnung | feste Vorlage | 99,2 % |
| npcCall.eroeffnung / .frage / .antwort | feste Vorlagen | 95,4 % / 99,0 % / 91,2 % |
| npcReview | feste Vorlage | 93,4 % |
| newsAnalyse.einordnung | (nur Fundstellen) | 99,8 % |

Alle Zwecke: 0 Ausfälle, 0 Prüfungsfehler, 0 Sätze in zwei Texten hintereinander. Test: `gebiet-a.test.js` (alle Zwecke
gültig bei 40 Texten, Varianzziel bei 300 Texten für alle A-Zwecke, Pflichten: vier Absätze der Pressemitteilung,
Haus/Einstufung/Kursziel in der Analystenreaktion, keine Kursaussagen des Vorstands in der Telefonkonferenz, Note und
Notenwort im Zeugnis, Einordnung ohne Ziffern und höchstens 120 Zeichen).

### Nachrichtenbewertung ohne Sprachmodell

Prüfsatz `corpus/a-presse/schlagzeilen.js`: 153 handgeschriebene Meldungen (erwartete Stimmung, Region, Thema mit
Richtung, Branche) für `newsanalysis.js` und 54 Firmenmeldungen (erwartete Art, Band, Richtung) für `npcrss.js`, dazu
ein Kontrollsatz (25 + 10), der erst nach den Regeländerungen geschrieben und nicht zum Abstimmen benutzt wurde.
Firmen, Personen und Institutionen sind erfunden bzw. allgemein benannt („Notenbank“).

| Satz | vorher | nachher |
|---|---|---|
| Prüfsatz Meldungen (153) | 79,1 % (Stimmung 80,4 %, Region 88,2 %, Thema 84,1 %) | 100 % |
| Prüfsatz Firmenmeldungen (54) | 87,0 % | 100 % |
| Prüfsatz gesamt (207) | 81,2 % | 100 % |
| Kontrollsatz (35) | 74,3 % | 80,0 % |

Neue Regeln: Dementi und Ausschluss kehren um („dementiert Bericht über Zinserhöhung“, „schließt Zinserhöhungen aus“,
„verzichtet auf Werksschließung“, „ist vom Tisch“, „Gerüchte zerstreut“, „abgesagt“); Verneinung vor „mit“ („rechnen
nicht mit Zinssenkung“); aufgehobene Störungen bei Öl und Gas („Ölembargo aufgehoben“); gestoppte Lieferungen als
Angebotsausfall („Gaslieferungen gestoppt“), Gasexporte, Gasrationierung; „steigen langsamer“, „kühlt ab“, „Tiefstand“,
„wieder frei“, „hoch“; Spannungen als Krisenthema; neue Stellen; Rekordmeldungen und Ausbau als Stimmungswörter; ein
Richtungswort eines Themas zählt nicht zusätzlich gegenläufig als Stimmungswort („Wirtschaft wächst langsamer“);
weitere Länder Asiens und „…afrika“. Firmenmeldungen: Verneinung direkt vor dem Treffer („Kein Rückruf“), Dementi als
eigener Abzug, stärkerer Abzug beim Rückbezug („Nach der Gewinnwarnung …“), allgemeiner „Chefwechsel“ bei Notenbank,
Politik oder Sport kein Firmenchef, Studienergebnisse kein Produktstart. Der Test in `gebiet-a.test.js` verlangt im
Prüfsatz mindestens 97 % (Meldungen) bzw. 95 % (Firmen) und im Kontrollsatz mindestens 75 %.
