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
| stage.js / stagepolitics.js | stagePolitics | Reden, Regierungserklärung, Wahlaufrufe, Misstrauensvotum/Erwiderung | 2–6 Sätze | Vorlage, Haltung, Wirtschaft, Haushalt | je 3 Sätze zur Auswahl | `stagePolitics.rede`, `.erklaerung`, `.wahlaufruf`, `.misstrauen`, `.erwiderung` |
| letters.js | expLetters | Vorauswahl Leserbriefe: Begründung | Stichwort | Bewertung nach Regeln | 2 feste Stichworte | `expLetters.grund` |

`polVorlage` bleibt ohne Offline-Gegenstück: ein Gesetzentwurf hat Spielwirkung (Branchen, Makro, Kosten). Ohne Modell
kommen Vorlagen aus dem geprüften Katalog in world.js; eine zufällig zusammengesetzte Vorlage wäre nicht balanciert.

### Gebiete A, C, D (noch nicht umgestellt)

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

## 8. Stand Gebiet C (Spieler, Coach, Märkte)

Korpus in `server/src/offtext/corpus/c-spieler/` (eigene Hilfsdateien dort: `figuren.js` Bausteine, `beispiele.js`
Beispieldaten, `forbid.js` Muster gegen Empfehlungen/Prognosen, `hilfe.js` Suche des Hilfe-Chats). Bestand: 14
Offline-Zwecke, 228 Regeln, rund 1150 Alternativen mit rund 1390 Auswahlteilen, gut 9000 Wörter.

| Offline-Zweck | Modell-Zweck | Modul | Einsatz |
|---|---|---|---|
| `mktBericht` | coach | coach.js | Marktbericht je Börsenphase (Eröffnung, Mittag, Schluss, Abendhandel, Wochenende): Leitindex, Breite, Gewinner/Verlierer, Branchen, Rohstoffe, WiboCoin, Leitzins; Feld `markt` der Tagesnotiz |
| `coach.notiz` | coach | coach.js | Tagesnotiz in vier Tonlagen (aufmunternd, nüchtern, warnend, lobend) |
| `coachHilfe.antwort` / `.keinTreffer` | coachHilfe | coach.js | Hilfe-Chat ohne Modell (siehe unten) |
| `mktZentralbank`, `mktProtokoll`, `mktTelefonkonferenz`, `mktAnalysten`, `mktHauptversammlung`, `mktKonzern`, `mktRohstoffe`, `mktAufsicht` | gleichnamig | mktai.js | ein Absatz je offenem Abschnitt der Vorlage (`#offline`); feste Abschnitte (Abstimmungsergebnis) bleiben |
| `journal.erklaerung` | coach | tradejournal.js | Erklärung der Trade-Auswertung (`explain`, gleiche Auswertung → gleicher Text); Muster-Hinweise und Schlusssatz hängt das Modul an |
| `firmpresseentwurf.bausteine` | firmpresseentwurf | firminfo.js | Formulierungshilfe für Pressemitteilungen ohne Modell: Anlass aus den Stichworten (Produkt, Team, Standort, Partner, Auszeichnung, Veranstaltung, Nachhaltigkeit, Forschung), Firmenname/Branche/Sitz; geprüft mit `checkPress`; auch Rückfall, wenn das Modell keinen gültigen Entwurf liefert |

**Hilfe-Chat ohne Modell** (`hilfe.js`): BM25 über Glossar (TERMS), Bereichshilfen (CARD_HELP) und Handbuch
(MANUAL-Abschnitte); Normalisierung Kleinbuchstaben, Umlaute (ä→a, ß→ss), Füllwörter, einfache Stämme, Bindestrich-
Begriffe auch zusammengeschrieben; Synonyme (Short/Leerverkauf, KO/Knock-out/Turbo, Stopp/Stop-Loss, Kosten/Gebühr,
HV, IPO/Börsengang, Level/Stufe, Duell/Battle, Bitcoin/Krypto, Tagebuch/Journal …). Antwort: 2–4 passende Sätze der
besten Stelle (lange Sätze am Komma gekürzt), Verweis auf die Hilfeseite und verwandte Stellen, bei passendem Thema
ein Satz zum Spielstand (Margin-Auslastung und Kaufkraft, offene/bedingte Orders, Stufe und XP, Depot). Schwellen in
`hilfeTrifft`: passt nichts, ehrliche Absage („nichts Passendes“) mit den nächstliegenden Themen. Trefferquote mit 68
typischen Fragen (`corpus/c-spieler/hilfe-fragen.js`): 68/68 unter den ersten drei Quellen, 60/68 als bester Treffer;
Fragen ohne Spielbezug („Wie koche ich Nudeln?“, „Wie wird das Wetter morgen?“) werden abgelehnt.

Varianz (500 Texte, Beispieldaten aus `beispiel()`; die alten Vorlagen hatten je Fall genau eine Fassung):

| Zweck | nachher | Zweck | nachher |
|---|---|---|---|
| mktBericht | 92,2 % | firmpresseentwurf.bausteine | 95,4 % |
| mktProtokoll | 88,3 % (300: 93,3 %) | mktAnalysten | 88,3 % (300: 94,3 %) |
| mktZentralbank | 74,6 % | mktHauptversammlung | 76,4 % |
| mktKonzern | 76,2 % | mktAufsicht | 74,6 % |
| mktRohstoffe | 73,3 % | mktTelefonkonferenz | 68,5 % |
| coach.notiz | 75,9 % | journal.erklaerung | 75,9 % |
| coachHilfe.antwort | 77,1 % | coachHilfe.keinTreffer | 70,0 % |

Alle Zwecke: 0 Wiederholungen in Folge, 0 Prüfungsfehler; `coachHilfe.antwort` scheitert bei wenigen Hilfetexten an der
Prüfung (Zahlwörter, Klammern im Auszug) – dann nimmt coach.js die schlichte Form „Dazu steht in der Hilfe …“.
`gebiet-c.test.js` prüft je Zweck die Untergrenze des erreichten Stands (Zielwert 90 % für mktBericht, mktProtokoll,
mktAnalysten, Pressemitteilung). Nacharbeit: die übrigen Dokumente brauchen mehr Auswahlstellen je Satz, vor allem kurze
Einzelsätze (Fragen, Schlusssätze) an den Vorsatz hängen (Muster: `mktBericht`).

**Noch nicht umgestellt** (Rückfall wie bisher die festen Vorlagen der Module): away.js (`expAway`), playerai.js
(`sp*`; `spMeldungscheck` bleibt ohne Offline-Text, er prüft nur), portrait.js (`prtFazit`), stage.js
(`stageReview`, `stageInterview`), rivalmind.js/rivals.js (Lagebild, Kommentare), watchalerts.js (ohne Modell).
Stubs dafür: `erlebnis.js`, `wettkampf.js`, `rivalen.js`.

Fallstrick der Regel-Syntax: In `[?…:…]` verneint ein führendes `!` die ganze Bedingung (`[?!a & b:…]` heißt
`!(a & b)`); für „nicht a und nicht b“ `[?!a | b:…]` schreiben, für „b und nicht a“ `[?b & !a:…]`.

