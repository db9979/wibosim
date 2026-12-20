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
9. [Stand Gebiet D (Spielerfirma & Admin)](#9-stand-gebiet-d-spielerfirma--admin)
10. [Stand Gebiet A (Presse & Firmen-Nachrichten)](#10-stand-gebiet-a-presse--firmen-nachrichten)
11. [Werkstatt, Lernen, Bewertung, Schattenmodus](#11-werkstatt-lernen-bewertung-schattenmodus)
12. [Kontext: Gedächtnis, Figuren, Stimmung, Lokales](#12-kontext-gedächtnis-figuren-stimmung-lokales)
13. [Grammatik und Zahlen](#13-grammatik-und-zahlen)
14. [Satzbau und Gedächtnis je Spieler](#14-satzbau-und-gedächtnis-je-spieler)
15. [Durchsicht von Hand (Dezember 2026)](#15-durchsicht-von-hand-dezember-2026)

---

## 1. Bestandsaufnahme: alle Textzwecke

Gebiete: **A** Presse & Firmen-Nachrichten · **B** Politik & Volk · **C** Spieler, Coach, Erlebnis, Märkte, Rivalen ·
**D** Spielerfirma & Admin. Spalte „Rückfall heute“ beschreibt, was ohne Modell erscheint (vor der Umstellung).
Zwecke mit Punkt (`popReport.absatz`) sind Offline-Zwecke unterhalb eines Modell-Zwecks (Budget/Statistik laufen über
den Teil vor dem Punkt).

### Gebiet B – Politik & Volk (umgestellt, 31 Offline-Zwecke für 16 Modell-Zwecke)

| Modul | Modell-Zweck | Zweck | Textart / Länge | Daten | Rückfall heute (vor Umstellung) | Offline-Zweck(e) |
|---|---|---|---|---|---|---|
| popvoice.js | popWeek | Stimmungsbericht der Woche | Bericht, 3–5 Sätze | Stimmung/Veränderung/Gründe je Gruppe, Inflation, Arbeitslosigkeit, Konsumklima, Haushaltskrise | `weekTemplate`: 1 Satzbau, 5 Sätze fest | `popWeek` |
| popvoice.js | popReport | Reportage „Stimmung in Wiborien“ | 5 Absätze, je 2–4 Sätze | wie oben + erfundene Person je Gruppe | `reportageTemplate`: 1 Satzbau je Absatz | `popReport.absatz` |
| popvoice.js | popVoices | Bürgerstimmen zu Anlässen (Inflation, Jobs, Haushalt, Energie, Protest) | 2 Zitate mit Rolle und Ort | Anlass, Gruppen | je Gruppe/Anlass 3–4 feste Zitate | `popVoices.stimme` |
| population.js | bevoelkerung | Bürgerstimmen zu Gesetzen | 2 Zitate | Gesetz, Wirkung je Gruppe | `VOICES` pos/neg, Auswahl mit Math.random | `bevoelkerung.stimme` |
| popvoice.js | popProtest | Protest-/Streikmeldung, Ausgang | Meldung 4–5 Sätze; Ausgang 1–2 Sätze | Gruppe, Ort, Verband, Forderungen, Branche, Anlass | `protestDetails` (1 Satzbau), `protestOutcomeTpl` (1 Satz je Art) | `popProtest.meldung`, `popProtest.ausgang` |
| popvoice.js | popPolls | Umfrage-Kommentar im Wahlkampf | 3–6 Sätze | Umfrage, Regierungslager, Wählerwanderung | `pollTemplate`: 1 Satzbau | `popPolls` |
| popvoice.js | popAsk | „Frag das Volk“ | Einschätzung 3–5 Sätze + 2 Stimmen | Entwurf, Wirkung je Gruppe | `askTemplate`: 1 Satzbau | `popAsk`, `bevoelkerung.stimme` |
| polai.js | polVorlage | Gesetzesvorschlag aus einer echten Meldung | JSON-Entwurf (Baustein, Branche, Stärke) + Titel + Begründung 1–2 Sätze | Schlagzeile | kein Vorschlag ohne Modell | `polVorlage.entwurf` (Entscheidung: feste Regeln in polai.js `offlineDraftPlan`, s. u.) |
| polai.js | polAusschuss | Ausschussbericht „Was ändert sich für wen?“ | 4–7 Sätze | Branchenwirkung, Gruppen, Haushalt, Recht | `committeeTpl`: 1 Satzbau | `polAusschuss` |
| polai.js | polProgramm | Kurzprogramm der Parteien, Vorschlag für Spielerparteien | 3–5 Sätze, Wir-Form | Haltung auf 3 Achsen, Kernvorhaben | `programTpl`: 1–2 Sätze je Achse | `polProgramm` |
| polai.js | polWahlkampf | TV-Duell (Fazit), Kundgebung, Patzer | 1–3 Sätze | Kandidat, Ort, Thema, Haltung | je 1 Satzbau | `polWahlkampf.fazit`, `.kundgebung`, `.patzer` |
| polai.js | polKoalition | Chronik der Koalitionsverhandlungen | je Schritt 1–2 Sätze | Parteien, Sitze, Streitachse, Ressorts, Vorhaben | je Schritt 1 Satzbau; Vertrag: 1 Satzbau | `polKoalition.sondierung`, `.streit`, `.ressorts`, `.allein`, `.einigung`, `.vertrag` (Koalitionsvertrag) |
| polai.js | polBuergerfrage | Bürgerfrage, Antwort des Büros | Frage 1–2 Sätze; Antwort 2 Sätze ohne Ziffern | Thema, Amt, Name | 1 Frage je Thema, 1 Antwort | `polBuergerfrage.frage`, `.buero` |
| polai.js | polBriefing | Morgenbriefing Parlament | 2–5 Sätze | Vorlagen, Stufe, Branchen | 1 Satzbau | `polBriefing` |
| polai.js | polEnthuellung | Lobby-Skandal, auffällige Spende | 3–4 Sätze | Firma, Vorlage, Spender, Betrag, Amt | je 1 Satzbau | `polEnthuellung.lobby`, `.spende` |
| stage.js / stagepolitics.js | stagePolitics | Reden, Regierungserklärung, Wahlaufrufe, Misstrauensvotum/Erwiderung | 2–6 Sätze | Vorlage, Haltung, Partei der Sprecherin, Wirtschaft, Haushalt, Regierung/Opposition | je 3 Sätze zur Auswahl | `stagePolitics.rede`, `.erklaerung`, `.wahlaufruf`, `.misstrauen`, `.erwiderung` |
| letters.js | expLetters | Vorauswahl Leserbriefe: Begründung | Stichwort | Bewertung nach Regeln, Art der Zuschrift, Themen | 2 feste Stichworte | `expLetters.grund` |

`polVorlage` hat Spielwirkung (Branchen, Makro, Kosten) – darum entscheidet ohne Modell kein Zufall, sondern feste Regeln
(polai.js `offlineDraftPlan`, `DRAFT_RULES`): Stichwortgruppe der Schlagzeile → Baustein (Vorrang: Skandal/Aufsicht →
`regul`, Stellenabbau/Insolvenz → `foerder`, Rekordgewinn → `abgabe`, Klima/Unwetter → `klima`, Solar/Wind/Wasserstoff →
`gruen`, Bürokratie/Genehmigung → `dereg`, Energie- und Lohnkosten → `steuer`), Branche aus der Nachrichtenbewertung
(`analyze`), Stärke immer „klein“. Ohne Stichwort oder ohne Branche: kein Vorschlag. Die Wirkung kommt wie beim Modell
nur aus dem geprüften Baustein (world.js `BILL_TEMPLATES`, gedeckelt in `draftBill`); dieselbe Ratenbegrenzung
(`polAiBillHours`), dieselbe Obergrenze offener Entwürfe und `validateDraft`. `polVorlage.entwurf` schreibt Titel
(Stichwort des Bausteins + Branche, z. B. „Schärfere Aufsicht für Banken“) und Begründung in eigenen Worten (Anlass als
Thema, nie die echte Schlagzeile, keine Ziffern). Der Entwurf trägt `by: 'offline'`, die Vorlage `ki: false` (kein
KI-Abzeichen, die Begründung erscheint trotzdem unter „Warum jetzt?“). Mit Modell bleibt alles wie bisher (`by: 'ki'`).

### Gesamtbestand: jede Stelle, an der ein Text vom Sprachmodell kommt (Stand Version 0.191, 15.12.2026)

Gesucht wurde nach allen Aufrufen der Anbindung (`llm.ask`, `askText`, `chat`, `analyze`, Hüllen wie `A.ask` in
firmai.js) und allen angemeldeten Modell-Zwecken (`llm.purpose`). **Ergebnis: Jeder Modell-Zweck hat einen Offline-Weg
über die Textmaschine** – keine Stelle fällt mehr auf einen kargen Platzhalter zurück. Die alte Vorlage im Modul bleibt
nur als Notfall, falls ein Offline-Text ausnahmsweise jede Prüfung reißt (Werkstatt-Auswertung „Ausfälle“, im Langlauf 0).
Sonderfälle ohne Textmaschine: `wiboNews` (echte Meldungen nach Wiborien übertragen) hat eigene Satzbausteine mit eigenem
Gedächtnis (wibonews/compose.js, memory.js); die Nachrichtenbewertung (`news.js` `analyze`) arbeitet ohne Modell
regelbasiert (`newsanalysis.js`, Einordnung über `newsAnalyse.einordnung`).

Spalte „Qualität“: kleinster und größter Anteil verschiedener Sätze über die Offline-Zwecke des Modell-Zwecks und die
höchste Eröffnungs-Wiederholung, je 500 Beispiele (`node scripts/offtext-check.mjs --beispiele 500`; Ziel ≥ 90 % bzw.
≤ 30 %). Alle 161 Offline-Zwecke erreichen die Ziele (0 Ausfälle, 0 Prüfungsfehler, 0 Grammatik-Treffer, 0 Wiederholungen
in Folge).

| Bereich | Modell-Zweck | Zweck | Modul | Offline-Weg | Qualität (500 Beispiele) |
|---|---|---|---|---|---|
| A · Presse & Firmen-Nachrichten | `analystReact` | Analystenreaktionen (Firmen) | firmpress.js | ja: `analystReact` | 95.8–95.8 % versch., Eröffnung ≤ 4 % |
| A · Presse & Firmen-Nachrichten | `firmPress` | Pressemitteilungen (Firmen) | firmpress.js | ja: `firmPress.pm`, `firmPress.adhoc` | 90.4–94.3 % versch., Eröffnung ≤ 16 % |
| A · Presse & Firmen-Nachrichten | `npcCall` | Telefonkonferenz (Firmen) | npccall.js | ja: `npcCall.eroeffnung`, `npcCall.frage`, `npcCall.antwort` | 91.4–96.6 % versch., Eröffnung ≤ 10 % |
| A · Presse & Firmen-Nachrichten | `npcReview` | Vorstandszeugnisse (Firmen) | npcreview.js | ja: `npcReview` | 93.3–93.3 % versch., Eröffnung ≤ 0 % |
| A · Presse & Firmen-Nachrichten | `npcRssCheck` | Firmenmeldungen: Prüfung echter Schlagzeilen | npcrss.js | ja: `npcRssCheck.gegenprobe` | 92.8–92.8 % versch., Eröffnung ≤ 4 % |
| A · Presse & Firmen-Nachrichten | `npcShort` | Leerverkäufer-Studien (Firmen) | npcshort.js | ja: `npcShort.studie` | 96.5–96.5 % versch., Eröffnung ≤ 20 % |
| A · Presse & Firmen-Nachrichten | `pressNews` | Firmenmeldungen (Presse) | press.js | ja: `pressNews` | 93.5–93.5 % versch., Eröffnung ≤ 6 % |
| A · Presse & Firmen-Nachrichten | `pressPaper` | Börsenzeitung (Presse) | press.js, specialevents.js | ja: `pressPaper.aufmacher`, `pressPaper.aufmacherFirma`, `pressPaper.markt` … (16) | 90.2–100.0 % versch., Eröffnung ≤ 19 % |
| A · Presse & Firmen-Nachrichten | `story` | Firmengeschichten | story.js | ja: `story.gruendung` | 93.2–93.2 % versch., Eröffnung ≤ 1 % |
| A · Presse & Firmen-Nachrichten | `wiboNews` | Echte Meldungen auf Wiborien übertragen | wibonews.js | ja, eigene Satzbausteine (wibonews/compose.js, eigenes Gedächtnis) | regelbasiert, eigenes Satzgedächtnis |
| B · Politik & Volk | `bevoelkerung` | Bevölkerung (Gesetzesreaktionen) | population.js, popvoice.js | ja: `bevoelkerung.stimme` | 93.6–93.6 % versch., Eröffnung ≤ 1 % |
| B · Politik & Volk | `expLetters` | Leserbriefe: Vorauswahl (Erlebnis) | letters.js | ja: `expLetters.grund` | 99.8–99.8 % versch., Eröffnung ≤ 0 % |
| B · Politik & Volk | `polAusschuss` | Politik: Ausschussbericht | polai.js | ja: `polAusschuss` | 96.5–96.5 % versch., Eröffnung ≤ 1 % |
| B · Politik & Volk | `polBriefing` | Politik: Politische Lage im Morgenbriefing | polai.js | ja: `polBriefing` | 96.2–96.2 % versch., Eröffnung ≤ 0 % |
| B · Politik & Volk | `polBuergerfrage` | Politik: Bürgerfragen an Amtsträger | polai.js | ja: `polBuergerfrage.frage`, `polBuergerfrage.buero` | 91.1–95.8 % versch., Eröffnung ≤ 1 %, feste Anrede vom Ziel ausgenommen |
| B · Politik & Volk | `polEnthuellung` | Politik: Enthüllungen der Börsenzeitung | polai.js | ja: `polEnthuellung.lobby`, `polEnthuellung.spende` | 93.4–93.7 % versch., Eröffnung ≤ 12 % |
| B · Politik & Volk | `polKoalition` | Politik: Koalitionsverhandlungen und Koalitionsvertrag | polai.js | ja: `polKoalition.sondierung`, `polKoalition.streit`, `polKoalition.ressorts` … (6) | 92.1–100.0 % versch., Eröffnung ≤ 22 % |
| B · Politik & Volk | `polProgramm` | Politik: Wahlprogramme | polai.js | ja: `polProgramm` | 93.0–93.0 % versch., Eröffnung ≤ 2 % |
| B · Politik & Volk | `polVorlage` | Politik: Vorlagen aus den Nachrichten | polai.js | ja: `polVorlage.entwurf` | 91.3–91.3 % versch., Eröffnung ≤ 1 % |
| B · Politik & Volk | `polWahlkampf` | Politik: TV-Duell und Wahlkampf-Szenen | polai.js | ja: `polWahlkampf.kundgebung`, `polWahlkampf.patzer`, `polWahlkampf.fazit` | 95.2–100.0 % versch., Eröffnung ≤ 13 % |
| B · Politik & Volk | `popAsk` | Bevölkerung: Frag das Volk | popvoice.js | ja: `popAsk` | 91.8–91.8 % versch., Eröffnung ≤ 2 % |
| B · Politik & Volk | `popPolls` | Bevölkerung: Umfrage-Kommentar im Wahlkampf | popvoice.js | ja: `popPolls` | 93.5–93.5 % versch., Eröffnung ≤ 3 % |
| B · Politik & Volk | `popProtest` | Bevölkerung: Protest- und Streikmeldungen | popvoice.js | ja: `popProtest.meldung`, `popProtest.ausgang` | 97.7–100.0 % versch., Eröffnung ≤ 13 % |
| B · Politik & Volk | `popReport` | Bevölkerung: Reportage „Stimmung in Wiborien“ | popvoice.js | ja: `popReport.absatz` | 93.2–93.2 % versch., Eröffnung ≤ 0 % |
| B · Politik & Volk | `popVoices` | Bevölkerung: Bürgerstimmen zur Konjunktur | popvoice.js | ja: `popVoices.stimme` | 94.8–94.8 % versch., Eröffnung ≤ 2 % |
| B · Politik & Volk | `popWeek` | Bevölkerung: Stimmungsbericht der Woche | popvoice.js | ja: `popWeek` | 92.6–92.6 % versch., Eröffnung ≤ 11 % |
| B · Politik & Volk | `stagePolitics` | Politik-Texte (Reden, Erklärungen, Wahlkampf) | stage.js, stagepolitics.js, polai.js | ja: `stagePolitics.rede`, `stagePolitics.erklaerung`, `stagePolitics.wahlaufruf` … (5) | 91.3–94.9 % versch., Eröffnung ≤ 16 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `coach` | Börsencoach | coach.js, tradejournal.js | ja: `mktBericht`, `coach.notiz`, `journal.erklaerung` … (40) | 90.1–98.7 % versch., Eröffnung ≤ 3 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `coachHilfe` | Hilfe-Chat | coach.js | ja: `coachHilfe.antwort`, `coachHilfe.keinTreffer` | 92.5–100.0 % versch., Eröffnung ≤ 3 %, feste Anrede vom Ziel ausgenommen |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `expAway` | Rückkehr-Zusammenfassung (Erlebnis) | away.js | ja: `expAway` | 94.5–94.5 % versch., Eröffnung ≤ 1 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `firmpresseentwurf` | Spielerfirmen: Entwurf für Pressemitteilungen | firminfo.js | ja: `firmpresseentwurf.bausteine` | 95.6–95.6 % versch., Eröffnung ≤ 15 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `marktWarum` | Spieler: Warum bewegt sich der Markt? | marketwhy.js | ja: `marktWarum` | 92.7–92.7 % versch., Eröffnung ≤ 13 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `mktAnalysten` | Märkte: Analystenkommentare | mktai.js | ja: `mktAnalysten` | 99.7–99.7 % versch., Eröffnung ≤ 21 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `mktAufsicht` | Märkte: Bescheide der Börsenaufsicht | mktai.js | ja: `mktAufsicht` | 96.0–96.0 % versch., Eröffnung ≤ 10 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `mktHauptversammlung` | Märkte: Hauptversammlungen | mktai.js | ja: `mktHauptversammlung` | 93.6–93.6 % versch., Eröffnung ≤ 0 %, feste Anrede vom Ziel ausgenommen |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `mktKonzern` | Märkte: Konzernereignisse | mktai.js | ja: `mktKonzern` | 99.8–99.8 % versch., Eröffnung ≤ 0 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `mktProtokoll` | Märkte: Protokoll der Zinssitzung | mktai.js | ja: `mktProtokoll` | 94.1–94.1 % versch., Eröffnung ≤ 2 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `mktRohstoffe` | Märkte: Rohstoff- und Energiebericht | mktai.js | ja: `mktRohstoffe` | 90.5–90.5 % versch., Eröffnung ≤ 0 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `mktTelefonkonferenz` | Märkte: Telefonkonferenz zu Quartalszahlen | mktai.js | ja: `mktTelefonkonferenz` | 91.6–91.6 % versch., Eröffnung ≤ 7 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `mktZentralbank` | Märkte: Pressekonferenz der Zentralbank | mktai.js | ja: `mktZentralbank` | 91.7–91.7 % versch., Eröffnung ≤ 0 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `prtFazit` | Firmenporträt: Analystenfazit | portrait.js | ja: `prtFazit` | 90.7–90.7 % versch., Eröffnung ≤ 7 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `rivalen` | Rivalen (Lagebild, Notizen) | rivalmind.js, rivals.js | ja: `rivalen.lagebild`, `rivalen.abstimmung` | 93.9–95.9 % versch., Eröffnung ≤ 2 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `spBeispiel` | Spieler: Glossar-Beispiel aus der Spielsituation | playerai.js | ja: `spBeispiel.lage` | 96.9–96.9 % versch., Eröffnung ≤ 0 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `spClanchronik` | Spieler: Clan-Chronik | playerai.js | ja: `spClanchronik` | 92.3–92.3 % versch., Eröffnung ≤ 4 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `spFondsbrief` | Spieler: Quartalsbrief des Fondsmanagers | playerai.js | ja: `spFondsbrief` | 92.8–92.8 % versch., Eröffnung ≤ 0 %, feste Anrede vom Ziel ausgenommen |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `spKommentator` | Spieler: Kommentator bei Battles und Turnieren | playerai.js | ja: `spKommentator.wechsel`, `spKommentator.schluss` | 99.0–99.4 % versch., Eröffnung ≤ 3 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `spLaudatio` | Spieler: Laudatio in der Ruhmeshalle | playerai.js | ja: `spLaudatio.saison`, `spLaudatio.jahr` | 97.4–99.2 % versch., Eröffnung ≤ 14 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `spMeldungscheck` | Spieler: Vorprüfung gemeldeter Nachrichten | playerai.js | ja: `spMeldungscheck` | 96.1–96.1 % versch., Eröffnung ≤ 0 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `spSpielbericht` | Spieler: Spielbericht nach Battle und Turnier | playerai.js | ja: `spSpielbericht.battle`, `spSpielbericht.turnier` | 98.7–99.5 % versch., Eröffnung ≤ 10 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `spUrkunde` | Spieler: Urkunde für seltene Erfolge | playerai.js | ja: `spUrkunde` | 91.5–91.5 % versch., Eröffnung ≤ 4 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `spWochenbrief` | Spieler: Wochenbrief „Dein Depot diese Woche“ | playerai.js | ja: `spWochenbrief` | 94.2–94.2 % versch., Eröffnung ≤ 4 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `stageInterview` | Rivalen-Interviews | stage.js | ja: `stageInterview.frage`, `stageInterview.antwort` | 100.0–100.0 % versch., Eröffnung ≤ 9 % |
| C · Spieler, Coach, Erlebnis, Märkte, Rivalen | `stageReview` | Saisonrückblick (Erzähltext) | stage.js, seasonreview.js | ja: `stageReview` | 93.9–93.9 % versch., Eröffnung ≤ 1 % |
| D · Spielerfirma & Admin | `firmantwort` | Spielerfirmen: Antworten am Investorentag | firmai.js | ja: `firmantwort` | 94.9–94.9 % versch., Eröffnung ≤ 12 % |
| D · Spielerfirma & Admin | `firmbrief` | Spielerfirmen: Vorstandsbrief | firmai.js | ja: `firmbrief`, `firmbrief.oeffentlich` | 91.3–94.8 % versch., Eröffnung ≤ 11 % |
| D · Spielerfirma & Admin | `firmcallfragen` | Spielerfirmen: Fragen der Telefonkonferenz | firmcall.js | ja: `firmcallfragen` | 95.0–95.0 % versch., Eröffnung ≤ 2 % |
| D · Spielerfirma & Admin | `firmcoach` | Spielerfirmen: Gründer-Coach | firmai.js | ja: `firmcoach` | 100.0–100.0 % versch., Eröffnung ≤ 2 % |
| D · Spielerfirma & Admin | `firmgewerkschaft` | Spielerfirmen: Erklärung der Gewerkschaft | firmai.js | ja: `firmgewerkschaft` | 95.3–95.3 % versch., Eröffnung ≤ 2 % |
| D · Spielerfirma & Admin | `firminvestor` | Spielerfirmen: Investorentag | firmops.js | ja: `firminvestor.brief`, `firminvestor` | 90.4–92.2 % versch., Eröffnung ≤ 16 %, feste Anrede vom Ziel ausgenommen |
| D · Spielerfirma & Admin | `firmkrise` | Spielerfirmen: Krisenlage | firmai.js | ja: `firmkrise` | 92.6–92.6 % versch., Eröffnung ≤ 3 % |
| D · Spielerfirma & Admin | `firmaktionaersbrief` | Spielerfirmen: Brief an die Aktionäre (Geschäftsjahr) | firmtexte.js | ja: `firmaktionaersbrief` | 96.4 % versch. (Paket 4) |
| D · Spielerfirma & Admin | `firmausblick` | Spielerfirmen: Quartalsausblick (Chancen und Risiken) | firmtexte.js | ja: `firmausblick` | 97.7 % versch. (Paket 4) |
| D · Spielerfirma & Admin | `firmpersonalmeldung` | Spielerfirmen: Personalmeldungen | firmtexte.js | ja: `firmpersonalmeldung` | 98.8 % versch. (Paket 4) |
| D · Spielerfirma & Admin | `firmkrisenerklaerung` | Spielerfirmen: Krisenerklärung des Vorstands | firmtexte.js | ja: `firmkrisenerklaerung` | 97.4 % versch. (Paket 4) |
| D · Spielerfirma & Admin | `firmproduktstart` | Spielerfirmen: Pressetext zur Markteinführung | firmtexte.js | ja: `firmproduktstart` | 97.3 % versch. (Paket 4) |
| D · Spielerfirma & Admin | `firmanalystenfragen` | Spielerfirmen: Fragen und Antworten der Telefonkonferenz | firmtexte.js | ja: `firmanalystenfragen`, `firmanalystenfragen.antwort` | 94.2–99.7 % versch. (Paket 4) |
| D · Spielerfirma & Admin | `firmhvrede` | Spielerfirmen: Rede zur Hauptversammlung | firmtexte.js | ja: `firmhvrede` | 92.4 % versch. (Paket 4) |
| D · Spielerfirma & Admin | `firmlebenslauf` | Spielerfirmen: Lebensläufe | firmai.js | ja: `firmlebenslauf` | 99.3–99.3 % versch., Eröffnung ≤ 1 % |
| D · Spielerfirma & Admin | `firmliga` | Spielerfirmen: Laudatio Unternehmer des Jahres | firmleague.js | ja: `firmliga`, `firmliga.saison` | 94.5–97.3 % versch., Eröffnung ≤ 21 % |
| D · Spielerfirma & Admin | `firmpatentname` | Spielerfirmen: Patentnamen | firmip.js | ja: `firmpatentname` | 98.2–98.2 % versch., Eröffnung ≤ 1 % |
| D · Spielerfirma & Admin | `firmpressecheck` | Spielerfirmen: Vorprüfung Pressemitteilungen | firmai.js | ja: `firmpressecheck.befund` | 100.0–100.0 % versch., Eröffnung ≤ 1 % |
| D · Spielerfirma & Admin | `firmproduktname` | Spielerfirmen: Produktnamen | firmai.js | ja: `firmproduktname` | 100.0–100.0 % versch., Eröffnung ≤ 3 % |
| D · Spielerfirma & Admin | `firmprojekt` | Spielerfirmen: Projekte | firmops.js | ja: `firmprojekt` | 100.0–100.0 % versch., Eröffnung ≤ 13 % |
| D · Spielerfirma & Admin | `firmrueckblick` | Spielerfirmen: Saisonrückblick „Was aus deiner Firma wurde“ | firmlegacy.js | ja: `firmrueckblick` | 91.6–91.6 % versch., Eröffnung ≤ 4 % |
| D · Spielerfirma & Admin | `firmzeitung` | Spielerfirmen: Börsenzeitung | firmai.js | ja: `firmzeitung` | 90.5–90.5 % versch., Eröffnung ≤ 0 % |
| D · Spielerfirma & Admin | `marktAnalyse` | Admin: Marktanalyse (Einschätzung) | marketwhy.js | ja: `marktAnalyse` | 97.1–97.1 % versch., Eröffnung ≤ 0 % |
| D · Spielerfirma & Admin | `opsDraft` | Admin: Ankündigungsentwürfe | opsdesk.js | ja: `opsDraft` | 94.5–94.5 % versch., Eröffnung ≤ 0 % |
| D · Spielerfirma & Admin | `opsSummary` | Admin: Tageszusammenfassung | opsdesk.js | ja: `opsSummary` | 94.6–94.6 % versch., Eröffnung ≤ 3 % |
| D · Spielerfirma & Admin | `wirtschaftsrat` | Wirtschaftsrat: Sitzungsprotokoll | firmnet.js | ja: `wirtschaftsrat` | 96.3–96.3 % versch., Eröffnung ≤ 7 % |

Offline-Zwecke ohne eigenen Modell-Zweck (Texte, die nie ein Modell schreibt, aber aus demselben Bestand kommen): npcRss, newsAnalyse, rivalSay, watchProdukt, watchAktivist, firmanlass, firmmentor.

---

## 2. Aufbau der Maschine

```
server/src/offtext/
  index.js       Register, OffText (render, stats, diag, snapshot), offRender(g, zweck, daten, ctx)
  engine.js      Parser, Session (Auswahl, Bedingungen, Eröffnungs-Malus), Gedächtnis (Memory, PlayerMemory), Ähnlichkeit
  de.js          deutsche Hilfen: Zahlen, erzählte Zahlen, Zeitreihen-Fakten, Nomen mit Kasus, Beugung (beuge), Listen, Feinschliff
  check.js       Qualitätsprüfung (offene Platzhalter, doppelte Wörter, Zeichensetzung, Grammatik, kicheck, textcheck)
  struktur.js    Satzbau-Maße (Eröffnung, Satzanfänge, Rhythmus, Nähe) und ihre Zielwerte
  corpus/
    index.js     sammelt die Gebiete (jedes registriert sich in seiner eigenen Datei)
    gemeinsam/   Namen, Orte, gemeinsame Regeln (person(), zudem, tageszeitwort …)
    a-presse/    Gebiet A: bausteine.js, zeitung.js, firmen.js, konferenz.js, woche.js, geschichte.js, analyse.js, beispiele.js,
                 schlagzeilen.js (Prüfsatz der Nachrichtenbewertung, nur Tests)
    b-politik/   Gebiet B: figuren.js, volk.js, politik.js, parteien.js, buehne.js, briefe.js, beispiele.js
    c-spieler/   Gebiet C: coach.js, maerkte.js, dokumente.js, presse.js, tagebuch.js, hilfe.js, hilfe-fragen.js, figuren.js, forbid.js, beispiele.js,
                 erlebnis.js, wettkampf.js, rivalen.js, portraet.js, wache.js, marktwarum.js
    d-firma/     Gebiet D: Spielerfirma (Vorstand, Investoren, Presse, Liga, Anlässe) und Leitstand des Admins
server/scripts/offtext-check.mjs   Prüfwerkzeug
```

**Schnittstelle.** `offRender(g, 'zweck', daten, { key })` liefert `{ text, title?, …felder, by: 'offline' }` oder `null`
(dann alte Vorlage). `g.offtext` ist die Instanz mit Spielstand-Gedächtnis; ohne Spiel (Tests, reine Funktionen) nimmt
`offRender(null, …)` eine gemeinsame Instanz ohne Speicherung.

**Determinismus.** Kein `Math.random`. Startwert = FNV-Hash aus Zweck, `key` (sonst den Daten), Spieltag und dem Zähler
des Zwecks; daraus ein Mulberry32-Generator. Gleicher Spielstand + gleiche Daten = gleicher Text.

**Wiederholungsschutz.** Das Gedächtnis (`Memory`) merkt sich
- je Auswahlstelle die zuletzt gewählten Alternativen (Stelle = Zweck/Regel/Position im Quelltext, stabil über Neustarts) – sie werden gemieden, bis alles durch ist;
- je Zweck die letzten 48 Sätze (12 Spieltage) und die Prüfsummen der letzten 400 Sätze;
- je Zweck die Eröffnungen (erste drei Wörter, Platzhalter aufgelöst) der letzten 10 Texte (Abschnitt 14);
- bei persönlichen Texten (`ctx.player`) je Spieler die gelesenen Sätze und Eröffnungen (Abschnitt 14).

Jeder Text bekommt bis zu 8 Versuche; gewertet wird `exakte Wiederholung × 10 + vom Spieler schon gelesen × 4 + ältere
Wiederholung × 2 + Ähnlichkeit über 0,82 (Trigramm-Jaccard) × 5 + wiederholte Eröffnung × 0,5`; der beste Versuch
gewinnt, ein Versuch ohne Treffer sofort, ab dem zweiten Versuch einer mit Wertung unter 1 (eine wiederholte Eröffnung
kostet also höchstens einen zusätzlichen Versuch).
Speichergrenzen: höchstens 8000 Auswahlstellen, Satzlisten je Zweck begrenzt. Das Gedächtnis liegt im Spielstand
(`meta.offtext`, game/persist.js) und übersteht Neustarts.

**Qualität.** Jeder Text läuft durch `check.js`: Länge (`len`), keine offenen Platzhalter (`{ } < > [ ]`, `undefined`,
`NaN`), keine doppelten Wörter, saubere Zeichensetzung, `kiIssue` aus kicheck.js (keine echten Firmen/Personen/Parteien,
keine Zahlwörter wie „drei Prozent“, keine englischen Wörter), `languageIssueDeep`, `textSlip`; dazu je Zweck
`check.facts` (Zahlen nur aus den Daten), `check.forbid` (z. B. keine Kursaussagen in Politiktexten), `check.noDigits`,
`check.zitat(daten)` (Liste wörtlich übernommener Texte aus den Daten – Meldungstitel, Erfolgsbeschreibung, Konzernmeldung –,
die für die Wortprüfung ausgeblendet werden: „hebt Kursziel“ oder „Kaufe dein erstes Hebelprodukt“ im Zitat ist kein
verbotenes Wort des Bestands). Ein Versuch mit Befund wird verworfen. Versucht ein Aufrufer es nach einem Fehlschlag mit
anderen Daten noch einmal (z. B. ohne Meldung), gibt er dem ersten Versuch `ctx.vorversuch: true` mit: die Werkstatt zählt
erst das Scheitern des letzten Versuchs als Ausfall. Neu gerenderte Texte mit gleichem `ctx.seed` (Coach-Tipp mit neuen
Zahlen) zählen in der Auswertung nur einmal.
`def.einmal(daten)` (Firmentexte, Gebiet D) nennt den Firmennamen nur einmal, danach „die Firma“, „die Gesellschaft“, „das
Unternehmen“ bzw. im Mund des Vorstands (`einmalWir`) auch „unser Haus“; lange Texte (`einmalAbstand`) einmal je so viele
Sätze. Geschäftsbereich und Kundschaft wählt firmtexte.js je Firma fest (`festFuer`, Startwert Firmenname).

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
| `<regel:akk>` · `:dat` · `:gen` · `:nom` | Regel einsetzen und die führende Nominalgruppe beugen (Abschnitt 13): Regel im Nominativ schreiben, Fall am Einsatzort verlangen |
| `{pfad}` · `{pfad\|filter:arg}` | Platzhalter mit Filtern (verkettbar) |
| `[a\|b\|c]` | Auswahl im Satz (mit Gedächtnis je Stelle) |
| `[?text]` · `[?30:text]` | optional (50 % bzw. 30 %) |
| `[?flag:text]` · `[?!flag:text]` · `[?a & !b:text]` | nur wenn Bedingung (nicht) erfüllt |
| `[~a\|b\|c]` | alle Teile in gemischter Reihenfolge |
| `[~&a\|b\|c]` | gemischt als Aufzählung: „b, a und c“ |
| `\[` | wörtliches Zeichen |

Bedingungen: `flag`, `!flag`, `a & b`, `a \| b`, Vergleiche `x>=3`, `x<0`, Gleichheit `art=="einigung"`. Immer gesetzt:
`stunde`, `tageszeit` und das Flag `morgens`/`mittags`/`nachmittags`/`abends`/`nachts` (aus `ctx.now`, Zeitzone des Spiels).

**Filter** (de.js): `nom gen dat akk` (Nomen mit Kasusformen; bei Text mit Artikel am Anfang wird gebeugt: `{gruppe|dat}`
mit „die jungen Anleger“ → „den jungen Anlegern“, Abschnitt 13), `kern`, `ein` (unbestimmt), `ohne` (ohne Artikel),
`num:einzahl:mehrzahl` (Verb nach Nomen/Liste/Zahl), `pron`, `cap`, `lc1`, `lower`, `upper`, `zahl[:d]`, `ganz`, `pct[:d]`,
`eur`, `signed[:d]` (mit echtem Minus „−“), `abs`, `pkt`, `pkte`, `tage` (Handelstage), `menge:ein:mehr`, `stufe`,
`liste`, `oder`, `vorname`, `nachname`, `sgen` (Genitiv-s), `ohnepunkt`, `zitat`; erzählte Zahlen `anteil` (0,19 → „knapp
ein Fünftel“), `faktor[:so hoch]` (2,1 → „gut doppelt so hoch“), `rund[:%]` (2,87 → „knapp 3 %“), `ordnung` (3 → „dritten“), `ordnom` (3 → „dritte“, nach „der“);
Mengen mit ausgeschriebener Eins `stueck:ein:mehr[:eins]` (1 → „eine Warnung“, „einem Wechsel“; 3 → „3 Warnungen“),
Dativ Mehrzahl `datpl` („mit {kunden\|datpl}“ → „mit Vereinen“, „bei jungen Familien“).

**Zeitreihen** (Abschnitt 13): `daten.reihen = { name: [Werte, älteste zuerst] }` (oder `def.reihen(g, daten)` im Zweck,
von `offRender` aufgerufen) ergibt `{fakten.name.hochTage}`, `{fakten.name.serie}` usw. – nutzbar in Bedingungen
(`[?fakten.wibo.hochTage>=10:…]`, `{ if: 'fakten.wibo.serie<=-3', … }`). Die Fakten gelten bei der Zahlenprüfung als bekannt.

**Persönliche Texte**: `render(id, daten, { player: spielerId })` bzw. `offRender(g, id, daten, { player })` schaltet das
Gedächtnis je Spieler zu (Abschnitt 14).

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
node scripts/offtext-check.mjs --md /tmp/beispiele.md                # Messwerte und je Zweck 6 Beispieltexte als Markdown
```

`--md datei` schreibt je Gebiet eine Übersichtstabelle (verschiedene Sätze, Eröffnung wiederholt, Satzanfänge, Ausfälle,
Prüfung, Grammatik, Länge, Ziel erreicht) und je Zweck die häufigsten Sätze und Beispieltexte (`--zeigen n`, Standard 6).
Das ist die Lesefassung für die Durchsicht von Hand: Zahlen allein zeigen nicht, ob ein Text nach Bausteinen klingt.

Ausgabe je Zweck: Anteil verschiedener Sätze (normalisiert: klein, Zahlen → `#`, nur Sätze ab 12 Zeichen), Zahl der
Sätze, Wiederholungen in Folge (derselbe Satz in zwei aufeinanderfolgenden Texten), Ausfälle (kein gültiger Text),
Prüfungsfehler, Länge min/mittel/max, verworfene Versuche mit Grund, die häufigsten Sätze.

Dazu je Zweck eine Zeile **Satzbau** (struktur.js) und die Zahl der **Grammatik**-Treffer (check.js, mit Beispielen);
am Ende Mittelwerte je Gebiet, die Liste der Zwecke, die ein Satzbau-Ziel verfehlen, und die Rechenzeit
(`Zeit: … s für … Texte (… ms je Text)`).

**Zielwerte**: ≥ 90 % verschiedene Sätze bei 500 Beispielen, 0 Wiederholungen in Folge, 0 Ausfälle, 0 Prüfungsfehler,
**Eröffnung wiederholt ≤ 30 %**, **neue Satzanfänge ≥ 40 %** (Abschnitt 14). `--streng` beendet mit Fehlercode, wenn ein
Ziel verfehlt ist.

Zusätzlich gilt als verfehlt:
- **Stilmarke im Text** (`@ironisch`, `@kurz` … wörtlich in einem erzeugten Text; `check.js stilMarke`, auch
  `textIssue` lehnt solche Texte ab) und **Stilmarke mitten im Satz** – eine Marke, die nicht am Anfang einer
  Alternative steht (`[@ironisch a|b]`), wirkt nicht und bliebe als Text stehen (`stilMarkenImSatz(id)`, prüft die
  Regeln des Zwecks, seines Gebiets und die gemeinsamen Regeln).
- **Kontext ohne Beispiel**: Ein Zweck nutzt `kx` (steht in `KONTEXT_ZWECKE` oder seine Regeln nennen `kx`), aber
  keines seiner ersten 20 Beispiele bringt Kontext mit – dann prüft das Werkzeug die Kontext-Alternativen nie
  (`kontextOhneBeispiel(id)`). Abhilfe: Beispiel mit `mitKontext(id, fn)` umhüllen. Die Tests der Gebiete (`gebiet-<x>.test.js`) prüfen dieselben Ziele mit 300 bzw. 500 Beispielen.

---

## 6. Admin: Schalter „nur Offline-Texte“, Diagnose

- **Einstellungen → KI-Auswertung → „Sprachmodell aus – nur Offline-Texte“** (`settings.news.llmOffline`): LlmHub stellt
  keine Anfragen mehr (`available` = falsch, `ask`/`askText`/`analyze` liefern sofort `null`, Rückfälle werden gezählt).
  Alle umgestellten Texte kommen aus dem Bestand, die übrigen aus ihren Vorlagen.
- **Leitstand (Admin, KI)**: Hinweis oben, wenn der Schalter an ist; je Modell-Zweck „N offline“ und die
  Wiederholungsquote der Offline-Texte.
- **Diagnose `ki`**: `nurOffline`, je Zweck `offline: {texte, wiederholt, quote, fehlschlag}` und `offlineTexte` (je
  Offline-Zweck mit den häufigsten Prüfgründen); dazu `ersatzJeBereich`: je Gebiet (A–D, „ohne Offline-Bestand“)
  Rückfälle und Fehler des Modells (`ersatz`) gegen Modelltexte (`modell`) seit dem Start und `anteilErsatz`.
- **Text-Werkstatt → Auswertung** (Diagnose `offlineWerkstatt.auswertung.gebiete`): Tabelle „Ersatztexte je Bereich“ –
  je Gebiet die tatsächlich ausgelieferten Offline-Texte gegen die Modelltexte der letzten Tage und der Anteil der
  Ersatztexte. Zuordnung: `gebietVon(zweck)` in `offtext/index.js` (Offline-Zweck → Gebiet; Modell-Zweck → Gebiet seines
  ersten Offline-Zwecks), Summen über `jeGebiet(rows)`.

---

## 7. Stand Gebiet B (Politik & Volk) – abgeschlossen

Alle 31 Offline-Zwecke erreichen die Zielwerte (≥ 90 % verschiedene Sätze bei 500 Beispielen, 0 Wiederholungen in Folge,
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
| polKoalition.vertrag | 1 Satzbau (Auftakt, je Vorhaben „Wir stärken …“, Haushalt) | – | 92,0 % | 0 |
| polVorlage.entwurf | kein Vorschlag ohne Modell | – | 91,3 % | 0 |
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
| `spMeldungscheck` | spMeldungscheck | playerai.js | Hinweis der Vorprüfung gemeldeter Nachrichten in der Moderation (Befund aus `msgScan`, siehe unten) |
| `marktWarum` | marktWarum | marketwhy.js `#texts` (Daten aus `textData(a, 'spieler')`) | „Warum bewegt sich der Markt heute?“: Indexbewegung, Hauptgrund, Lernsatz je Muster (`hyp`), ohne Konten, Rat oder Prognose (Vorlage `corpus/c-spieler/marktwarum.js`, Variablen aus `d-firma/marktanalyse.js` `marktVars`) |
| `stageReview` | stageReview | stage.js (`reviewStoryData` aus stagereview.js) | Rückblick der Bühne |
| `stageInterview.frage` / `.antwort` | stageInterview | stage.js | Interviewfrage der Zeitung, Antwort der Figur je Charakter (ohne Empfehlung) |
| `rivalen.kommentar`, `rivalen.spruch`, `rivalen.vorlage` | rivalen | rivals.js | Handelsnotiz einer Rivalin (ein Satz, ohne Empfehlung), Spruch nach dem Battle, Begründung der Mitzeichnung einer Vorlage |
| `rivalen.lagebild` | rivalen | rivalmind.js (`lageDaten`, `lagebild`) | Lagebild einer Figur aus der öffentlichen Lage: Leitindex, beste/schwächste Branche, Leitzins, Inflation gegen Ziel, Wachstum, Arbeitslosigkeit, größte Bewegung einer Anlage, Meldung, Vorlage mit Chance, eigenes Depot (Zahl der Positionen, größte mit Anteil) |
| `rivalen.abstimmung` | rivalen | rivalmind.js (`voteData`, `voteReason`), rivals.js | Begründung der Stimme: Titel und Ja/Nein, Grund Depot (Branche, Betrag, Gewinnwirkung) oder Haltung (Achse Markt/Staat/Öko), dazu Kosten für den Haushalt, rechtliches Risiko, Chance auf Annahme, eigene Partei |
| `prtFazit` | prtFazit | portrait.js | Porträt-Fazit aus Kennzahlen (KGV gegen Branche, Wachstum, Marge, Rating, Ausblick, Hebel, Quartal, Dividende, Risiko); endet mit „keine Anlageberatung“, wird zusätzlich gegen `ADVICE_RE` geprüft |
| `watch.produkt`, `watch.aktivist` | – (ohne Modell) | watchalerts.js | Wachhinweis zu Produktereignissen und zu einem aktivistischen Investor |

**Hilfe-Chat ohne Modell** (`hilfe.js`): BM25 über Glossar (TERMS, mit Kurztext), Bereichshilfen (CARD_HELP) und
Handbuch (MANUAL-Abschnitte); Normalisierung Kleinbuchstaben, Umlaute (ä→a, ß→ss), Füllwörter, einfache Stämme
(zweimal gekürzt, damit Einzahl und Mehrzahl zusammenfallen: „Turnier“/„Turniere“), Bindestrich-Begriffe auch
zusammengeschrieben; zusammengesetzte Wörter, die in der Hilfe nicht vorkommen, werden in zwei bekannte Teile zerlegt
(„Bevölkerungsstimmung“, „Weizenpreis“, „Saisonthemen“), zusammengesetzte Glossartitel zählen auch für ihre Teile
(„Firma verkaufen“ → Firmenverkauf); Synonyme (Short/Leerverkauf, KO/Knock-out/Turbo, Stopp/Stop-Loss, Kosten/Gebühr,
HV, IPO/Börsengang, Spin-off/Abspaltung, Reverse Split/Zusammenlegung, Herabstufung/Rating, Level/Stufe,
Duell/Battle, Bitcoin/Krypto, Tagebuch/Journal, Halte-/Zinskosten → Finanzierungskosten …). Ein Titelwort in der
Frage hebt die Stelle leicht an.

Seit der Überarbeitung zusätzlich:
- **Lange Handbuchabschnitte werden geteilt**: Hat ein Abschnitt mindestens sechs Begriffserklärungen und mehr als 2000
  Zeichen (Infomonitor „Seiten“, Hebelprodukte …), bekommt jede Erklärung eine eigene Stelle mit dem Titel
  `Abschnitt: Überschrift: Begriff` („Infomonitor (E-Ink): Seiten: Zeitung lesen“); der Abschnitt selbst behält Überschrift,
  Fließtext und die Namen der Begriffe. Die Teilstellen zählen etwas weniger (× 0,8), damit eine passende ganze Stelle
  vorgeht. So verliert ein langer Abschnitt nicht mehr wegen seiner Länge gegen kurze.
- **Wendungen** (`WENDUNG` in hilfe.js): feste Redewendungen, die mehrere Wörter brauchen, zeigen auf einen Titel –
  „Turbo über Nacht/halten/täglich“ → Finanzierungskosten, „Schwelle wandert“ → Finanzierungskosten, „bei fallenden
  Kursen“ → Leerverkauf/Put, „zwangsweise verkauft“ → Nachschuss/Margin, „erste Aktie“ → erste Order, „Gesetz durchs
  Parlament“ → Weg eines Gesetzes, „Firmware aufspielen“, „Infomonitor nachts“ → Nachtruhe, „wie oft aktualisiert“,
  „innerer Wert eines Optionsscheins“, „Optionsschein vor Quartalszahlen“ → Ereignisaufschlag. Sie wirken wie ein
  starkes Titelwort (Gewicht 0,95), nicht als Zwang.
- Gewichtung: die Titelwörter eines Glossarbegriffs (bzw. der letzte Titelteil einer Teilstelle) heben die Stelle, wenn
  die Frage sie ganz enthält (× 1,8 über eine Wendung, × 1,5 über Synonyme, solange kein anderer voller Titel in der
  Frage steht); der zuerst genannte volle Titel in der Frage zählt × 1,45. Neue Füllwörter („zwischen“, „angezeigt“ …),
  „Zeitung/Zeitungen“ als fester Stamm.
- Das Glossar (`public/js/helptext.js`) erklärt Turbo, Innerer Wert (Optionsschein) und Finanzierungskosten in Sätzen
  statt Formeln (abgeglichen mit `derivatives.js`: Long-Schwelle steigt täglich um Leitzins plus 3 Prozentpunkte, auf
  die Handelstage des Jahres verteilt; Short-Schwelle sinkt um 3 Prozentpunkte minus Leitzins, ab 3 % Leitzins bleibt sie
  stehen; Briefkurs eines Optionsscheins nie unter dem inneren Wert). `gebiet-c.test.js` prüft, dass in diesen Texten
  keine Formel mehr steht.

Antwort: 2–4
passende Sätze der besten Stelle (lange Sätze am Komma gekürzt; Sätze, die schon allein die Prüfung reißen – echte
Produktnamen in Anleitungen, Formeln –, bleiben weg, solange genug andere übrig sind), Verweis auf die Hilfeseite und
verwandte Stellen, bei passendem Thema ein Satz zum Spielstand (Margin-Auslastung und Kaufkraft, offene/bedingte
Orders, Stufe und XP, Depot). Schwellen in `hilfeTrifft`: passt nichts, ehrliche Absage („nichts Passendes“) mit den
nächstliegenden Themen. Trefferquote mit 252 typischen Fragen aus allen Bereichen (Handeln, Instrumente,
Kapitalmaßnahmen, Wirtschaft und Politik, Spielerfirma, Wettbewerb, Soziales, Werkzeuge und Infomonitor, dazu
umgangssprachliche Fragen und 19 Fragen zu den Seiten des Infomonitors und zu Hebelprodukten;
`corpus/c-spieler/hilfe-fragen.js`): **252/252 (100 %) unter den ersten drei Quellen, 252/252 (100 %) als bester
Treffer** (Test: ≥ 99 % bzw. ≥ 97 %). Davor 252/252 und 247/252 (98,0 %); zum Vergleich der Stand davor mit der alten
Liste (233 Fragen) 231/233 (99,1 %) und 216/233 (92,7 %), mit der neuen Liste 245/252 (97,2 %) und 226/252 (89,7 %).
Die letzten fünf Ausreißer (nur unter den ersten drei) – „Wird meine Dividende versteuert?“, „Wie finanziere ich meine
Firma vor dem Börsengang?“, „Wie installiere ich die App auf dem iPhone?“, „Wie bekomme ich die Rangliste auf den
Infomonitor?“, „Darf ich Hebelprodukte im Clan-Fonds kaufen?“ – löst die zweite Runde mit allgemeinen Regeln:
- **Titel deckt mehrere Fragewörter**: Je weiteres Wort der Frage, das (wörtlich oder als Synonym) im Titel einer Stelle
  steht, zählt sie doppelt (`TITEL_DECKT`; Wörter mit Bindestrich wie „Clan-Fonds“ zählen einmal). Die genauere Stelle
  („Hebelprodukte: …: Battles und Clan-Fonds“, „Finanzierung vor dem Börsengang“) schlägt den einzelnen Begriff.
- **Synonyme mit Bindestrich zählen als Ganzes**: „App“ → „Home-Bildschirm-App“ trifft nicht mehr zusätzlich „home“ und
  „bildschirm“ einzeln (vorher sammelte ein Synonym drei Treffer). Ebenso „Dividende“ → „Ex-Tag“.
- **Eigener Synonym-Eintrag geht vor Präfix**: „Rangliste“ hat einen eigenen Eintrag und läuft nicht mehr zusätzlich über
  „Rang“ → Karriererang.
- **Wendung vor wörtlichem Titel**: Trägt eine Wendung die Frage, bekommt ihr Titel den Vorrang des ersten Titels (× 1,45),
  nicht der wörtlich genannte Begriff. Neue Wendung Steuer („versteuert“, „besteuert“, „steuerfrei“, „Steuern zahlen“)
  → Steuer/Abgeltungsteuer. Neues Synonym „installieren“ ↔ „hinzufügen“/„einrichten“.
Festgehalten in `gebiet-c.test.js` mit eigenen Umformulierungen („Muss ich Kursgewinne versteuern?“, „Darf ich
Hebelprodukte im Battle kaufen?“, „Kann ich die App auf Android installieren?“, „Zeigt der Infomonitor die Rangliste?“).

**Auszüge aus Listen und Tabellen**: Handbuchabschnitte mit Liste oder Tabelle wurden vorher zu einem langen „Satz“
ohne Satzende zusammengezogen; ein einzelner Listenpunkt mit Quellenangabe (echte Namen der Datenquellen) riss so den
ganzen Auszug. Jetzt wird jeder Listenpunkt und jede Tabellenzeile ein eigener Satz („Zeile: Wert.“; eine Kopfzelle mit
„…“ leitet ihre Spalte ein: „seit Kauf: meldet sich, wenn der Kurs …“), die Kopfzeile zählt nur als Kurztext. Der Auszug
lässt die Quellenzeilen aus. Text: „Datenquellen der Energielage“ hat einen Satz ohne Namen dazu bekommen (welche Strom-
und Gasdaten zugrunde liegen), „Kursalarme in Prozent“ sagt „zwei Alarme in Prozent“ statt „zwei Prozent-Alarme“
(die Prüfung las das als Zahl in Worten). Damit besteht der Auszug **jeder** Hilfestelle (512) die Prüfung allein;
`gebiet-c.test.js` prüft das für alle Stellen, coach.js braucht die schlichte Form nur noch als Rückfall.
19 Fragen ohne Spielbezug (`HILFE_FREMD`) werden weiter abgelehnt. Neue Glossarbegriffe der ersten Runde: Aktiensplit, Zusammenlegung, Fusion, Erfolge, Posteingang,
Direktnachricht, Fehler melden (Beispiele für `HILFE_FREMD`: „Wie koche ich Nudeln?“, „Wie viele Beine hat eine
Spinne?“).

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
`mktProtokoll` an einer Zeichensetzung. `coachHilfe.antwort`: Sätze, die schon allein die Prüfung reißen (echte
Produktnamen in der Kalender-Anleitung, Quellenangaben, Formeln), lässt der Auszug aus; reißt ein Auszug trotzdem,
überspringt ihn das Beispiel, und coach.js nimmt die schlichte Form „Dazu steht in der Hilfe …“ (derzeit bei keiner Stelle).

`gebiet-c.test.js` prüft für alle Zwecke des Gebiets den Zielwert 90 % (300 Beispiele), dazu Pflichtangaben der neuen
Zwecke (Namen, Ränge, Firma, Investor …), keine Empfehlung/Prognose (`forbid.js`) bei Figuren und Porträt, „keine
Anlageberatung“ im Porträt-Fazit und einen einzelnen Satz bei `rivalen.kommentar`.

**Rivalen ohne Sprachmodell** (`rivalen.lagebild`, `rivalen.abstimmung`): Jede der acht Figuren hat eigene Kernsätze
je Lage (ruhig, aufwärts, abwärts; mit und ohne Konjunkturdaten) und eigene Anhänge – Max jagt Tempo, Doris rechnet,
Nina liest Meldungen, Kurt bleibt bei Dividenden, Rita schaut auf Makro, Stefan hält an Positionen fest, Viktor geht
gegen die Herde, Ingrid sieht das große Bild. Das Lagebild entsteht je Figur höchstens einmal im Intervall
(`rivalsLlmViewMin`, im Turbo ein Viertel) und liegt in `mem.offView`; Profil und Leitstand zeigen es mit `by: 'vorlage'`,
solange kein Modell-Lagebild da ist. Die Handelsregeln nutzen weiter nur das Modell-Lagebild (`view()`). Die
Abstimmungsbegründung kommt ohne Modell oder ohne Budget aus dem Bestand und erscheint (gedrosselt wie Modelltexte) als
Debattenbeitrag; die feste Vorlage `voteTemplate` („Ja zu „…“ – gut für mein Depot.“) bleibt der letzte Rückfall.
Beide Zwecke reichen ihre Daten ans Modell weiter (`werkText`, Abschnitt 11). Die Verbotsmuster (`forbid.js`) prüfen bei
`rivalen.vorlage`/`.lagebild`/`.abstimmung` alles außer wörtlichen Zitaten in „…“ – Titel wie „Strategische Ölreserve
aufstocken“ sind keine Empfehlung der Figur (`OhneZitat` in rivalen.js); Meldungen mit englischem Dezimalpunkt
(„62.0 %“) zitiert das Lagebild nicht. Varianz (500 Beispiele):
`rivalen.lagebild` 94,5 %, `rivalen.abstimmung` 95,9 %, 0 in Folge, 0 Ausfälle.

**Vorprüfung gemeldeter Nachrichten** (`spMeldungscheck`, `corpus/c-spieler/meldung.js`): Die Einschätzung kommt aus
der festen Musterprüfung `msgScan(text, grund, verlauf)` in playerai.js (Drohung/Druck → Belästigung, sonst
Schimpfwort → anstößig, sonst Link, Lockwort, Wiederholung früherer Nachrichten oder Zeichenkette → Spam, sonst
„ohne festen Befund“ – nie „unbedenklich“). Der Offline-Text formuliert nur diesen Befund: Hauptbefund mit Zählungen,
Nebenbefunde (Großschreibung, Links neben Schimpfwörtern …), Grund des Meldenden (eigene Wörter: „Bedrohung oder
Nachstellen“, „Beleidigung“, „Werbung oder Betrug“) passend, abweichend, sonstig oder fehlend, Verlauf. Er nennt
genau die Einordnung der Prüfung und keine andere (Test in gebiet-c.test.js und playerai.test.js), zitiert nichts
aus der Nachricht. `reportCheck` legt den Hinweis sofort an (`by: 'offline'`, Abzeichen „Regel“ in der Moderation);
das Sprachmodell ersetzt ihn (`by: 'ki'`). Abgeschaltet (`paiMsgCheck`): kein Hinweis. Varianz (500 Beispiele):
96 %, 0 in Folge, 0 Ausfälle, Eröffnung 0 %, Satzanfänge 96 %. Inzwischen hat jeder Modell-Zweck des Spiels einen
Offline-Text (auch `firmpressecheck`, `npcRssCheck` und `polVorlage`, s. Abschnitte 7, 9, 10); die Werkstatt-Auswertung
listet unter `ohneOffline` nur noch Zwecke, die ein künftiges Modul neu anmeldet (Test in werkstatt.test.js).

Der Stimmrechtsberater heißt jetzt durchgehend „Brennecke & Oltrup“
(frei erfunden).

Regel-Syntax: In `[?…:…]` gilt ein führendes `!` wie in `{ if: … }` nur dem ersten Glied (`[?!a & !b:…]` heißt „nicht a
und nicht b“, `[?!a & b:…]` „b und nicht a“). Bis zum Lektorat (Abschnitt 13) verneinte es die ganze Bedingung; die
Stelle „im Mittelfeld“ im Handelstagebuch erschien deshalb auch bei schwacher Quote.

Fallstrick: `[?flag:a|b]` ist kein Wenn-Sonst, sondern eine optionale Auswahl zwischen a und b (nur wenn flag gilt).
Für Wenn-Sonst `[?flag:a][?!flag:b]` schreiben.

### Börsencoach ohne Sprachmodell: freie Fragen und „Erklären“

Ohne Sprachmodell (oder bei Ausfall/Kontingent) beantwortet `coach.js` freie Fragen und die Erklärungen der Hinweise
aus Offline-Zwecken; die alten festen Texte bleiben letzter Rückfall.

**Freie Fragen** – `coachFrage.<thema>` (22 Themen) und `coachFrage.allgemein`: stopp, gebuehren, hebel, short, margin,
klumpen, leistung, bargeld, dividende, steuer, fonds, firma, krypto, abendhandel, battle, rangliste, order, kurs,
watchlist, anleihe, hv, stufe. Fragen zum Handelsjournal gehen wie bisher an die Journal-Auswertung.

- Erkennung in `corpus/c-spieler/coachthemen.js`: Umlaute werden gefaltet (ä→ae, ß→ss, auch „gebuhren“), je Thema
  starke Muster (Synonyme, Umgangssprache) und schwache (zählen nur ohne starkes Thema), Tippfehler über
  Editierabstand ≤ 1–2 je Schlüsselwort; höchstens zwei Themen je Frage, beide werden beantwortet.
  `regelFrage()` erkennt reine Regelfragen („Was ist ein ETF?“) – die Antwort verweist dann zusätzlich auf den
  Hilfe-Chat. Prüfliste: `coach-fragen.js` (68 umgangssprachliche Fragen mit Tippfehlern, Trefferquote 68/68).
- Daten liefert `Coach.#frageDaten()` ausschließlich aus dem Spielstand (Depotübersicht, Kursursachen, Battle,
  Turniere, Spielerfirma, Steuer, Krypto-Grenze, HV, Stufe …); fehlt etwas (kein ETF, kein Wert erkennbar), fällt
  das Thema weg. Passt ein aktueller Hinweis zum Thema, hängt dessen Erklärung an.

**Erklären** – `coachTipp.<art>` für 14 Hinweisarten: start, stopp, klumpen, branche, wenige, hebel, short, gebuehren,
absicherung, verlust, trefferquote, gut, bargeld, ok. Liefert Titel, `kurz` (Kartentext) und die Erklärung mit
mehreren Blickwinkeln (Mechanik, Rechenbeispiel mit den Zahlen des Spielers, nächster Prüfschritt). Die Fakten
kommen unverändert aus `tips()` (Feld `off`); Startwert `Spieler|Spieltag|Hinweis`, `memo:false`, Zwischenspeicher
im Coach – dieselbe Karte flackert also nicht und ändert sich erst am nächsten Spieltag.

Prüfwerkzeug: Für `coachFrage.*`/`coachTipp.*` zählt **Anfang** (Anteil der Texte, deren erste drei
Wörter schon in einem der zehn vorigen Texte am Anfang standen; Ziel ≤ 30 %). Das ist dasselbe Maß wie „Eröffnung
wiederholt“ aus struktur.js (Abschnitt 14), das inzwischen für alle Zwecke gilt; `checkPurpose()` liefert es als
`r.anfang` und `r.struktur.eroeffnung`. Stand bei 500 Beispielen:
verschieden 90,6–98,3 % (Fragen) und 90,4–96,0 % (Hinweise), in Folge 0, Ausfall 0, Prüfung 0, Anfang 9–15 %
(Fragen) bzw. 0 % (Hinweise, eigene Eröffnungen). Tests: `src/offtext/coachfrage.test.js` (Erkennung, Varianz,
Anfang, keine Empfehlung/Prognose) und `src/coachoffline.test.js` (Zahlen des Spielers in Antworten, stabile Hinweise).

---

## 9. Stand Gebiet D (Spielerfirma & Admin)

Umgestellt: 24 Offline-Zwecke für 20 Modell-Zwecke, Bestand in `server/src/offtext/corpus/d-firma/` (angemeldet in
`index.js`). Den Entwurf der Pressemitteilung (`firmpresseentwurf`) übernimmt Gebiet C.

| Datei | Offline-Zweck(e) | eingesetzt in (Modul → Stelle) |
|---|---|---|
| vorstand.js | `firmbrief`, `firmbrief.oeffentlich` | firmai.js `letter` (Vorstandsbrief intern/öffentlich, nennt immer das Quartal) |
| kapital.js | `firmcoach` | firmai.js `coach` (Satz je Hinweis, Zwischenspeicher `pf.coachAi` mit `by: 'offline'`, Client-Feld `aiBy`) |
| kapital.js | `firmantwort`, `firminvestor.brief`, `firminvestor` | firmai.js `idayAnswers`; firmops.js `letterText` (Aktionärsbrief), `holdIday` (Bericht der Börsenzeitung) |
| kapital.js | `firmcallfragen` | firmcall.js `quarter` → `offQuestion` (Analystenfrage, endet mit „?“) |
| betrieb.js | `firmkrise`, `firmprojekt`, `firmproduktname`, `firmpatentname` | firmai.js `crisis`, `product`; firmops.js `describe`; firmip.js `grant` (Titel je Firma eindeutig, sonst neuer Schlüssel) |
| firmtexte.js | `firmaktionaersbrief`, `firmausblick`, `firmpersonalmeldung`, `firmkrisenerklaerung`, `firmproduktstart`, `firmanalystenfragen`, `firmanalystenfragen.antwort`, `firmhvrede` | firmtexte.js (Paket 4, ohne Spielwirkung) `quarter` (Ausblick, Brief mit Q4, Telefonkonferenz, Personal), `day` (Vorstand, Tarif, Liquidität), `crisis`, `launch`, `hvSpeech` |
| betrieb.js | `firmanlass`, `firmanlass.folge` | firmanlass.js `open` (Lage, nennt den Namen), `quarter` (Folge der Entscheidung) |
| personal.js | `firmlebenslauf`, `firmgewerkschaft` | firmai.js `cvs` (Name, keine Ziffern), `union` |
| zeitung.js | `firmzeitung` | firmai.js `paper` (alle Arten; auch für Meldungen, die das Modul schon angelegt hat) |
| netz.js | `wirtschaftsrat`, `firmmentor.tipp`, `firmrueckblick`, `firmliga`, `firmliga.saison` | firmnet.js `onSeason` (alle Mitglieder genannt), `tips`; firmlegacy.js `orderReview`; firmleague.js `#yearEnd`, `seasonEnd` |
| leitstand.js | `opsSummary`, `opsDraft` | opsdesk.js `summaryTemplate`, `draftTemplate` |
| marktanalyse.js | `marktAnalyse` | marketwhy.js `#texts` (Daten aus `textData(a, 'admin')`): Ampel, Hauptgrund, stärkste Beiträge, Vermutung nur aus den Fakten (`hyp`), Konzentration nur als Anteil ohne Kontonamen |
| pruefung.js | `firmpressecheck.befund` | firmai.js `pressCheck` (Begründung der Musterprüfung `pressScan`, sofort, `by: 'offline'`) |
| branchen.js | – | Branchen-Eigenheiten: je Branche Produkte (94), Nutzen (64), Kundschaft (74), Orte (60), Sorgen (45), Stolz (45), dazu Berufe, Großkunden, Lieferanten, Märkte; Banken, Beratungen, Analysehäuser, Regionen |

**Bestand:** 274 Regeln, rund 920 Alternativen mit gut 4000 Auswahlteilen, etwa 25 700 Wörter in 1950 Zeilen; alle
Firmen, Personen und Institutionen erfunden. Stimmen: Vorstand (Wir-Form, nüchtern/zuversichtlich/selbstkritisch),
Redaktion der Börsenzeitung, Gewerkschaftssprecherin, Analysehäuser, Gründer-Coach (Du-Form), Geschäftsstelle des
Wirtschaftsrats, Leitstand (knapp, mit nächstem Schritt im Admin-Bereich), Spielleitung (Durchsagen, „ihr“).

**Varianz** (Anteil verschiedener Sätze, 500 Texte je Zweck aus `beispiel()`; „vorher“ = alte Vorlage mit denselben
Daten und derselben Messung). In allen Zwecken: 0 Wiederholungen in Folge, 0 Ausfälle, 0 Prüfungsfehler.

| Zweck | vorher | nachher | | Zweck | vorher | nachher |
|---|---|---|---|---|---|---|
| firmbrief | – ¹ | 90,7 % | | firmanlass | 50,7 % | 95,6 % |
| firmbrief.oeffentlich | – ¹ | 94,3 % | | firmanlass.folge | 0,6 % | 99,8 % |
| firmcoach | 0,2 % | 100 % | | firmlebenslauf | 54,5 % | 99,5 % |
| firmantwort | 5,3 % | 96,2 % | | firmgewerkschaft | 47,3 % | 94,8 % |
| firminvestor.brief | 16,3 % | 90,1 % | | firmzeitung | 58,4 % | 91,7 % |
| firminvestor | 45,9 % | 92,5 % | | wirtschaftsrat | 28,6 % | 92,2 % |
| firmcallfragen | – ¹ | 95,8 % | | firmmentor.tipp | 31,2 % | 93,4 % |
| firmkrise | 10,5 % | 93,6 % | | firmrueckblick | – ¹ | 92,6 % |
| firmprojekt | 12,0 % ² | 100 % | | firmliga | 51,5 % | 93,3 % |
| firmproduktname | 100 % ³ | 100 % | | firmliga.saison | 39,1 % | 96,0 % |
| firmpatentname | 33,6 % | 98,4 % | | opsSummary | 23,6 % | 94,2 % |
| | | | | opsDraft | 16,4 % | 95,9 % |

¹ Die alte Vorlage rechnet mit Rohzahlen der Brücke bzw. des Eintrags, die Beispieldaten sind schon formatiert – nicht
vergleichbar gemessen; Aufbau vorher: ein Satzbau je Absatz. ² Vorher nur die Statuszeile „Name: Stufe gestartet“.
³ Ein Satz je Produkt mit dem Produktnamen – verschieden nur durch den Namen, der Satzbau war immer derselbe.

**Admin-Tageszusammenfassung** (`opsSummary`, ohne Modell): Die Kennzahlen sammelt `collectFacts` (neu: Handel des
Tages aus `g.diag.day`, Nachrichten-Feeds aus `g.diag.feedStats`, Infomonitore aus `g.eink.diag()`, Browser- und
Serverfehler aus der Diagnose, Zahl der Offline-Texte). `summaryPoints` entscheidet weiter allein, was Warnung ist
(Ampel, Schlüssel je Bereich); die Reihenfolge ist Alarm vor Achtung, bei gleicher Stufe Betrieb vor Spielern vor
Markt. Der Text hat feste Absätze: Lage in einem Satz → alle Warnungen mit nächstem Schritt → Spieler & Handel →
Markt & Wirtschaft → Technik, KI, Feeds und Infomonitore; was oben als Warnung steht, kommt unten nicht noch einmal. Der
Titel bleibt die feste Zeile aus `summaryTemplate` („N Punkte brauchen Aufmerksamkeit: Bereiche“). Die Vorschau (noch keine Zusammenfassung erstellt)
rendert ohne Gedächtnis mit festem Startwert je Tag, damit sie beim Nachfragen des Clients nicht flackert. Der Client
zeigt die Absätze (`.ops-sum-text` mit `white-space: pre-line`). Beispiel:

> **4 Punkte brauchen Aufmerksamkeit: Bot-Erkennung, Fehlerberichte, Feeds, Wirtschaft**
>
> Handelstag 12, Saison 3 – nach Handelsschluss: Es gibt 4 Warnungen, die wichtigsten betreffen die Bot-Erkennung und
> die Fehlerberichte.
>
> Verdacht auf Skripthandel bei Skripto (80 Punkte); im Admin-Bereich unter Bot-Erkennung prüfen und erst dann
> entscheiden. Offen ist 1 Fehlerbericht – 1 kam in den letzten 24 Stunden dazu (Fehler); unter Fehlerberichte nach
> Dubletten schauen. Die Feeds stocken: 1 von 2 Feeds liefert seit mehreren Abrufen nichts; bitte die Feed-Adressen
> prüfen. Wirtschaft mit Warnzeichen: der Leitstand sieht eine Inflation von 7,1 %; dazu Leitzins 2,50 % und
> Arbeitslosigkeit 5,2 % – eine Durchsage zur Lage könnte helfen.
>
> Spielerseite: Aktiv seit gestern: 3 von 3, 1 gerade online, 1 Neuanmeldung; heute 87 Ausführungen von Spielern,
> zusammen 1,3 Mio. € von 6,6 Mio. € am ganzen Markt; die Börsenaufsicht zählt 1 Fall in 24 Stunden, Bußgelder 500 €.
>
> Markt und Wirtschaft: Gefragt ist Alpha Werke (+10,0 %), am meisten verliert Beta Bau (−5,0 %) – der Leitindex hält
> 10.250 Punkte (+1,2 %).
>
> Betrieb: Spieltakt im Mittel 14,2 ms, 180 MB belegt – kein Grund zur Sorge; ohne Sprachmodell – die Offline-
> Textmaschine schreibt alle Texte; bei den Infomonitoren: 2 von 3 waren in 24 Stunden aktiv – Akkuprognose im Mittel
> 41 Tage; 1 Browserfehler in 24 Stunden und 2 Serverantworten mit Fehlercode in der Saison, nichts Dramatisches.

**Durchsagen** (`opsDraft`): Anlass (Wartung, Saisonende, Marktlage, Neuerung, freier Hinweis) und Stichpunkte der
Spielleitung; die Stichpunkte stehen wörtlich im Text (sonst Notvorlage), Saisonende nennt „Saison N endet“, die
Marktlage den stärksten und schwächsten Wert und „nur im Spiel“, höchstens 300 Zeichen.

**Vorprüfung der Pressemitteilungen** (`firmpressecheck`): Die harten Regeln (Kennzahlen, „Prognose“, „Kursziel“, echte
Namen, Links, Länge) prüft `checkPress` schon beim Schreiben. Danach legt `pressCheck` sofort einen Hinweis der
Musterprüfung an (firmai.js `pressScan`, `PRESS_SCAN`): dieselben Kennwörter wie beim Modell, Vorrang kursaussage
(Aktie/Kurs, Ansprache von Anlegern, Empfehlungsformeln, Wertsteigerung/Rendite) vor prognose (Gewinn/Umsatz „wird/soll“,
„im nächsten Jahr“, Wachstumsversprechen) vor unpassend (Werbesprache, durchgehende Großschreibung, gehäufte Zeichen,
Wortwiederholungen, kaum Wörter), sonst ok. `firmpressecheck.befund` schreibt die Begründung in einem Satz: nennt die
Firma, genau diese Einschätzung und die gefundenen Merkmale als feste Beschreibung – nie Wörter aus der Mitteilung.
`x.ai = {flag, label, why, by: 'offline'}`, in der Moderation mit Abzeichen „Regel“ (nur ein Hinweis, keine Sperre);
Hinweis an die Spielleitung bei allem außer ok. Mit Modell ersetzt dessen Einschätzung den Hinweis (`by: 'ki'`), eine
zweite Admin-Notiz nur, wenn sich die Einschätzung ändert. Varianz (500 Beispiele): 100 %, Eröffnung 1 %.

**Tests:** `server/src/offtext/gebiet-d.test.js` – alle D-Zwecke gültig (40 Texte), Varianzziel für alle 24 Zwecke
(500 Texte), Pflichten (Rückruf nennt den Fehler, Werdegang mit Namen ohne Ziffern, Produktname, Frage mit „?“,
Patenttitel, Quartal im Brief, alle Ratsmitglieder, Durchsagen, Vorprüfung: Muster → Kennwort, Begründung nennt
genau die Einschätzung) und die Tageszusammenfassung mit Kennzahlen,
Reihenfolge und Absätzen. Prüfwerkzeug: `node scripts/offtext-check.mjs --gebiet d`.

## 10. Stand Gebiet A (Presse & Firmen-Nachrichten)

Bestand: 29 Offline-Zwecke, 180 Regeln (dazu 30 gemeinsame Regeln des Gebiets in `bausteine.js`), gut 1000 Alternativen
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
| press.js `politicsSection` | pressPaper.politik | „Aus dem Parlament“ / „Politik der Woche“: Beschlüsse mit Ja-Anteil, Ort des Scheiterns, Stimmen der Spieler, Inkrafttreten; laufende Vorlagen mit Stufe; Koalition mit Sitzen, Regierungschef/in, stärkste Opposition; Spieler im Kabinett; politische Meldungen |
| press.js `playersFacts`, `#playersWeek` | pressPaper.parkett | „Vom Parkett“ / „Spieler der Woche“: Tages-/Wochensieger mit Rivalen-Kennzeichen, Spitze der Gesamtwertung (mit Wechsel), stärkster Clan, entschiedene Battles |
| specialevents.js `pressSection` | pressPaper.turniere | „Turniere und Sonderereignisse“: Sieger der Sonderturniere, laufende Runde, Anmeldung mit belegten Plätzen, Saisonfinale-Woche, Podest der Finalwoche |
| npcrss.js `offlineVerdict` | npcRssCheck.gegenprobe | Gegenprobe einer echten Schlagzeile ohne Modell (s. u.) |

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
| pressPaper.politik | feste Vorlage (ein Satzbau) | 93,9 % |
| pressPaper.parkett | feste Vorlage (ein Satzbau) | 97,2 % |
| pressPaper.turniere | feste Vorlage (ein Satzbau je Teil) | 97,0 % |
| npcRssCheck.gegenprobe | (keine Begründung ohne Modell) | 91,2 % |

Alle Zwecke: 0 Ausfälle, 0 Prüfungsfehler, 0 Sätze in zwei Texten hintereinander. Test: `gebiet-a.test.js` (alle Zwecke
gültig bei 40 Texten, Varianzziel bei 300 Texten für alle A-Zwecke, Pflichten: vier Absätze der Pressemitteilung,
Haus/Einstufung/Kursziel in der Analystenreaktion, keine Kursaussagen des Vorstands in der Telefonkonferenz, Note und
Notenwort im Zeugnis, Einordnung ohne Ziffern und höchstens 120 Zeichen).

Die drei Rubriken nehmen den Offline-Text, wenn er die Prüfung besteht, sonst die alte Vorlage; der Politikteil versucht
es zuerst mit, dann ohne politische Meldungen. Die Daten hängen nicht aufzählbar am Abschnitt (`off`), damit die
Werkstatt Modell- und Offline-Fassung vergleichen kann. Zahlen nur aus den Daten (Prüfung `facts`), keine Empfehlung.

### Gegenprobe der Firmenmeldungen ohne Sprachmodell (`npcRssCheck`)

Die zweite Stufe von npcrss.js fragt das Modell, ob eine echte Schlagzeile ein konkretes Ereignis bei einem einzelnen
Unternehmen meldet. Ohne Modell antwortet `offlineVerdict` in derselben Form `{firmEvent, kind, sign, confidence,
sector}` aus den Regeln der ersten Stufe (Firmenereignis nur bei sicherem Treffer, Sicherheit = Regelwert, Branche aus
der Meldung, sonst Gattungswort) und `npcRssCheck.gegenprobe` begründet das auf Deutsch: Art, Trefferwert in %,
Firmenhinweis, Abzüge (Vermutung, Dementi, Zitat …), Richtung, Branche und Folge („reicht auch ohne Modell“ bzw.
„ohne Modell zählen nur sichere Treffer“). Jeder Protokolleintrag trägt sie als `gegenprobe` (`by: 'offline'`), dem
Modell dient sie als Vorlage zum Vergleich. Die Entscheidung ändert sie bewusst nicht: Sie hat dasselbe Wissen wie die
erste Stufe – unsichere Treffer werden ohne Modell weiter verworfen.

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

---

## 11. Werkstatt, Lernen, Bewertung, Schattenmodus

Die **Text-Werkstatt** (Admin → „Text-Werkstatt“, `server/src/offtext/werkstatt.js`, Routen `src/routes/werkstatt.js`,
Oberfläche `public/js/adminwerk.js`) ist die Qualitätsschleife des Offline-Bestands: Bausteine ergänzen, aus
Modelltexten lernen, Varianten bewerten oder abschalten und offline gegen Sprachmodell vergleichen.

**Stabile Kennungen der Varianten.** Bewertungen und Abschaltungen hängen nicht mehr an der Position einer
Alternative, sondern an einer Prüfsumme ihres Quelltexts: `Zweck/Regel~Prüfsumme` (FNV-Prüfsumme, Basis 36, gebildet
aus dem Regelnamen, dem Pfad der umschließenden Alternativen und dem Text der Alternative; bei Alternativen im Satz
`[a|b]` zusätzlich deren Position in der Alternative). Wird im Korpus eine Alternative eingefügt, gelöscht oder
umgestellt, behalten alle anderen ihre Kennung und ihre Bewertung; nur die geänderte Alternative bekommt eine neue.
Die Maschine (`engine.js`: `variantKey`, `altHash`, `inlineHash`) übergibt die Kennung an `tune()` und in die Spur. Der
alte Schlüssel `Zweck/Stelle#i` bleibt als Rückfall: `tune()` fragt zuerst die Kennung, dann den Index-Schlüssel.

**Umstellung.** Ein Spielstand ohne `v: 2` im Meta-Eintrag `offwerk` wird beim Laden einmal umgestellt: jeder alte
Schlüssel in Bewertungen und Abschaltungen wird über den aktuellen Korpus (`migrateKey`: Regel-Alternativen, verschachtelte
Alternativen, Alternativen im Satz) auf die stabile Kennung abgebildet; Stimmen für dieselbe Kennung werden addiert.
Schlüssel, die sich nicht mehr finden lassen (Regel gelöscht), bleiben als Index-Schlüssel stehen und wirken weiter.
Das Ergebnis steht in `werkstatt.migriert` (`{umgestellt, rueckfall}`); danach wird mit `v: 2` gespeichert.

**Wo die Änderungen liegen.** Nichts davon ändert den Repo-Korpus. Eigene und freigegebene Bausteine, Abschaltungen,
Bewertungen, Lern-Vorschläge, Schattenpaare und die Auswertung liegen im Spielstand (Meta-Eintrag `offwerk`) und
überstehen Neustarts. „Export (JSON)“ liefert `{format: 'wibosim-offtext-werkstatt', formatVersion: 2, bausteine
[{zweck, regel, t, w, quelle}], aus [Kennung], bewertungen {Kennung: [hoch, runter]}}`; „Import …“ liest so eine Datei
(auch Version 1 mit alten Index-Schlüsseln, die beim Einlesen umgestellt werden) wieder ein (ergänzen oder ersetzen; jeder Baustein wird wie beim Anlegen geprüft, ungültige werden mit Grund
übersprungen). Gute Bausteine wandern so später von Hand in den Korpus.

### Haken in der Maschine

- `OffText.werk` (bzw. `setWerk()` für die gemeinsame Instanz und den Worker) ist optional. Die Maschine fragt:
  `rules(id, name, base)` – Alternativen einer Regel plus freigegebene Bausteine (angehängt, die Indizes des Korpus
  bleiben gleich); `tune(stelle, i)` – Gewichtsfaktor je Alternative (Session-Option `tune`, engine.js); `anhang(id,
  def)` – Wahrscheinlichkeit, mit der `<lernbar>` an den Text gehängt wird; `observe(…)` nach jedem Text.
- **Spur**: Jedes Ergebnis von `render()` trägt die gewählten Alternativen als nicht aufzählbares Feld `spur`
  (stabile Kennungen wie `popWeek/text~1x9k2a`, ohne optionale Teile). Es landet nie beim Client; die Werkstatt merkt
  sich die Spur je Text (und je Satz) im Speicher (höchstens 6000 Einträge) – darüber finden Bewertungen ihre Varianten.
  Die **letzten 300 Spuren** speichert sie kompakt im Meta-Eintrag (`sp: {k: [Kennungen], e: [[Texthash, Zeit,
  [Index in k], [Satzhashes]]]}`, höchstens 4000 verschiedene Kennungen), damit Texte, die vor einem Neustart
  ausgeliefert wurden (Zeitung, Wochenbrief), danach noch bewertbar sind. Ältere fallen nach dem Prinzip „zuletzt
  benutzt“ heraus.
- **Stelle `<lernbar>`**: Leere Regel, die jeder Zweck nutzen darf. Hat ein Zweck freigegebene Lern-Bausteine und keine
  eigene Stelle `<lernbar>` im Korpus, hängt die Maschine sie mit 35 % als Schlusssatz an (`[?35:<lernbar>]`). Die
  Prüfung des ganzen Textes gilt wie immer (Länge, Zahlen, Namen) – sonst nimmt die Maschine einen anderen Versuch.
- Sprachmodell (`llmhub.js`): Beim Stellen einer Textanfrage sucht `askText` die Daten des passenden Offline-Texts in
  dieser Reihenfolge: (1) ausdrücklich mitgegeben (`askText(…, {off: {id, data, v}})`), (2) über die Vorlage
  `o.template` – ist sie ein Offline-Text, findet die Werkstatt dessen Daten (`offFor(text)`, die letzten 600 Texte, Leerraum
  vereinheitlicht; ist die Vorlage zusammengesetzt – mehrere Antworten, „Name: Beschreibung“, Absätze mit Zusatz –, gilt
  der jüngste Offline-Text ab 40 Zeichen, der in ihr steht); das passt auch, wenn die Anfrage erst später aus einer
  Warteschlange läuft oder der Text aus einem Zwischenspeicher kommt, (3) nur ohne Vorlage: `offCtx(purpose)`, der
  Offline-Text, der gerade eben (≤ 3 s) für denselben Modell-Zweck entstand. Eine Vorlage, die kein Offline-Text ist,
  bekommt keine geratenen Daten (offCtx paarte sonst einen anderen Text desselben Zwecks, etwa den Marktbericht mit
  der Tagesnotiz); `off: false` sagt ausdrücklich „kein Offline-Text“. Beides steht im Schattenmodus als „feste
  Vorlage: dieser Teil hat keinen Offline-Text“, nicht als „keine Daten“. `onText(purpose, text, info)` bekommt jeden geprüften Modelltext. JSON-Anfragen (`ask`/`chat`) nehmen teil,
  wenn der Aufrufer `werkText: {off, text: (antwort) => Text}` mitgibt (Rivalen: Notiz des Lagebilds, Begründung der
  Abstimmung, nur wenn das Modell gleich entscheidet wie die Regel).
- **Ausdrücklich mitgegeben** wird `off` dort, wo der Offline-Text nur beim Ausfall des Modells entsteht oder lange vor
  der Anfrage: `pressNews` (press.js `onNews`, Daten aus `#newsData`), Zeitungsteile (`#improve`: Vorlage je Teil, der
  Marktbericht trägt seine Daten nicht aufzählbar als `market.off`), `npcReview` (Warteschlange, npcreview.js),
  `prtFazit` (Fazit aus dem Zwischenspeicher, portrait.js), `rivalen.lagebild`/`rivalen.abstimmung` (rivalmind.js).
  Dazu überall dort, wo die Vorlage kein reiner Offline-Text ist (feste Vorlage als Rückfall, gekürzt, zusammengesetzt)
  oder die Anfrage später läuft: alle Texte aus playerai.js (`order({off})`, auch `spMeldungscheck` mit dem Befund
  von `msgScan`), Tagesnotiz und Antworten des Coaches (`coach.notiz`, `coachFrage.*`, „Erklären“ über die nicht
  aufzählbare Kennung `off` des Hinweises), alle Texte aus firmai.js (`order({off})`: Vorstandsbrief, Gründer-Coach,
  Börsenzeitung, Gewerkschaft, Antworten am Investorentag, Werdegänge, Krise, Produkt, Entwurf der Pressemitteilung),
  firmops.js (Projekt, Investorentag), firmcall.js, firmip.js, firmlegacy.js, firmleague.js, firmnet.js, opsdesk.js,
  away.js, npcshort.js, npccall.js (Daten der ersten Antwort), firmpress.js (Mitteilung, Analystenreaktion), stage.js
  (Interview, Saisonrückblick – auch nach einem Neustart), popvoice.js (Stimmungsbericht, Reportage). Messung im
  Zeitraffer (Prüf-Simulation, 25 Tage, Schattenmodus): keine Anfrage mehr ohne Daten; ohne Offline-Text bleiben die
  festen Teile der Zeitung (Politik, Vom Parkett, Turniere) und der Koalitionsvertrag.
  Kein Modul rendert dafür einen zusätzlichen Offline-Text; der Schattenmodus rendert wie immer einmal zum Vergleich und
  reichert rohe Daten dabei an wie `offRender` (`offDaten`: Zeitreihen, Kontext).

### Lernen aus Modelltexten (Einstellung `offLearn`, Standard an)

Besteht ein Modelltext die Prüfung des Moduls und gibt es passende Offline-Daten, zerlegt `lernen.js` ihn in Sätze:

1. Jeder Satz wird zuerst geprüft (check.js `textIssue`, Beratungsverbot aus `corpus/c-spieler/forbid.js`, verbotene
   Muster des Zwecks, echte Namen). Treffer → verworfen.
2. Werte der Variablen des Zwecks werden durch Platzhalter ersetzt: Texte (Namen, Firmen, formatierte Zahlen wie
   „2,3 %“, Nomen in allen vier Fällen → `{best.g|dat}`), Zahlen in allen Schreibweisen (`{x}`, `{x|pct}`, `{x|eur}`,
   `{x|signed}`, `{x|ganz}` …). Längste Treffer zuerst; vor Zahlen darf kein Vorzeichen stehen.
3. Bleibt danach ein konkreter Fakt stehen, fällt der Satz weg: eine Ziffer, ein Zitat oder Titel in Anführungszeichen,
   ein Firmen- oder Parteiname aus dem Spiel, ein Kürzel in Großbuchstaben bzw. eine Rechtsform, ein Vor-, Nach- oder
   Ortsname aus dem gemeinsamen Bestand, „Herr/Frau X“ oder zwei großgeschriebene Wörter hintereinander mitten im Satz.
4. Gegenprobe: Der Baustein muss mit denselben Daten genau den Satz ergeben.

Ergebnis: Vorschläge `{zweck, regel ('lernbar' je Satz, 'text' für den ganzen Text, wenn jeder Satz übertragbar war),
t, b (Herkunft), at, d, n (wie oft gesehen)}`; Dubletten zählen hoch. Höchstens 40 offene Vorschläge je Zweck und 800
insgesamt (die seltensten und ältesten fallen zuerst). **Nichts geht automatisch live**: Freigeben (auch nach
Bearbeiten im Formular) oder Verwerfen in der Werkstatt. Grenze: Aussagen, die nur bei bestimmten Daten stimmen
(„während der Staat in der Haushaltskrise steckt“), erkennt das Lernen nicht als Fakt – vor der Freigabe lesen und bei
Bedarf mit `[?krise:…]` absichern.

### Eigene Varianten, Prüfung, Abschalten

- Formular je Zweck: Regel (`text` = ganzer Text, `lernbar`, oder eine Regel des Zwecks bzw. Gebiets), Regeltext in
  derselben Syntax wie der Korpus (höchstens 600 Zeichen), Gewicht 0,1–5. Der Text wird nur geparst (engine.js), nie
  ausgeführt; Syntaxfehler kommen mit Stelle zurück.
- **Vorschau** (nichts wird gespeichert): der Baustein allein mit den aktuellen Daten (letzter echter Text des Zwecks,
  sonst Beispieldaten), jeweils mit Prüfergebnis, und ganze Texte, in denen die Regel nur diesen Baustein hat.
- Speichern und Freigeben verlangen, dass der Baustein allein die Prüfung des Zwecks besteht (dazu immer das
  Beratungsverbot). Grenzen: 400 Bausteine, 60 je Zweck.
- **Abschalten** einzelner Varianten (Regel-Alternativen und Alternativen im Satz) über ihre Kennung
  `Zweck/Regel~Prüfsumme` (ein alter Schlüssel `Zweck/Regel#i` wird umgestellt):
  Gewicht 0. Sind alle Alternativen einer Stelle abgeschaltet, gilt keine Abschaltung (der Text bleibt möglich).

### Bewertungen

- Admin (Vorschau) und – abschaltbar über `offRatePlayers` (Standard an) – Spieler bewerten Texte ohne Sprachmodell mit
  Daumen hoch/runter (`public/js/textrate.js`, klein rechts unter dem Text, nur angemeldet, nur bei eingeschalteter
  Bewertung und nie bei Modelltexten). Orte: Zeitung (Aufmacher, Artikel, Marktseite, Kommentare, Firmen der Woche,
  Feuilleton, Pressemeldungen der Nachrichten), Pressemitteilungen und Ad-hoc-Meldungen der Firmen, Coach (Tagesnotiz,
  Marktbericht, Antworten des Hilfe-Chats, Antworten auf Fragen und „Erklären“), Wochenbrief im Posteingang,
  Erklärung im Trade-Tagebuch, Stimmungsbericht der Woche, Lagebild und Reden im Parlament bzw. auf der Bühne.
- **Markierung bei der Auslieferung**: `werkstatt.markiereFuer(obj, {filter})` hängt in `server/actions.js` (Aktionen
  `coach`, `coachAsk`, `coachHelp`, `coachResult`, `tradeJournal`, `paper`, `npcPress`, `briefing`, `parliament`,
  `government`, `population`, `inbox` nur für Wochenbriefe) und in den Pushes von polai.js/government.js an jedes Objekt
  mit Offline-Text ein Feld `offId: {text|paras|markt|explain: Kennung}` – den Hash des Textes, unter dem die Spur liegt.
  Das geschieht als Kopie (der Spielstand bleibt unverändert), nur für angemeldete Spieler und nicht bei
  `offRatePlayers: false`; Modelltexte (`by: 'ki'`, `ki: true`) bekommen keine Kennung. Der Client zeigt die Daumen nur,
  wo `offId` gesetzt ist, und schickt `{id, text, gut}`; die Stimme sucht zuerst die Spur zur Kennung, dann wie bisher
  zum Text.
- Eine Stimme je Text und Person; Spieler höchstens 20 Bewertungen je Stunde; Admin-Stimmen zählen dreifach.
- **Handy**: Auf Touch-Geräten und schmalen Bildschirmen (`pointer: coarse` oder ≤ 760 px) sind die Daumen 36 × 36 px
  groß, mit Abstand zum Text und deutlicher sichtbar (kein Hover). Meldet der Server „schon bewertet“ (anderes Gerät,
  frühere Sitzung), blendet der Client die Daumen aus („Schon bewertet“) statt einer Fehlermeldung.
  `scripts/smoke.mjs` prüft auf Desktop und iPhone-Größe: Daumen sichtbar, nicht verdeckt, über keinem Text, am Handy
  ≥ 32 px; je Gerät wird ein anderer Text mit echtem Klick bzw. Tippen bewertet (Antwort von `POST /api/texte/bewertung`).
- Jede Stimme gilt für alle Varianten der Spur. Faktor `(hoch + 3) / (runter + 3)`, begrenzt auf 0,3 … 1,6: schlecht
  bewertete Varianten kommen seltener, gut bewertete etwas öfter, ganz weg nur durch Abschalten.

### Varianz je Zweck

„Varianz aller Zwecke messen“ startet einen Worker (`werkstatt-worker.js`, `messung.js`), der jeden Zweck mit den
Beispieldaten und denselben Bausteinen, Bewertungen und Abschaltungen wie im Spiel rendert (50/200/500 Texte) und je
Zweck meldet: verschiedene Sätze, Satzanfänge wiederholt (gleiche ersten drei Wörter wie in einem der zehn Texte
davor), Wiederholungen in Folge, Ausfälle, Prüffehler, Länge. Der Server blockiert dabei nicht; immer nur eine Messung.

### Schattenmodus und Auswertung

- **Offline-Schattenmodus** (`offShadow`, Standard aus): Liefert das Sprachmodell einen Text, erzeugt die Werkstatt mit
  denselben Daten den passenden Offline-Text (ohne Gedächtnis, ohne Wirkung aufs Spiel) und legt beide als Paar ab:
  Ringpuffer mit 8 Paaren je Modell-Zweck, höchstens 80 Zwecke. Gibt es kein Gegenstück, steht der Grund dabei („kein
  Offline-Zweck für diese Funktion“, „feste Vorlage“, „keine Daten“, „Offline-Text abgelehnt“). Die Werkstatt zeigt die Paare je Zweck.
- **Auswertung der echten Texte** (letzte 7 Tage, je Tag gezählt): je Zweck getrennt nach Sprachmodell und offline –
  Texte, Anteil neuer Sätze, wiederholte Satzanfänge, Prüffehler (Modelltexte gegen `textIssue`), Ausfälle (Offline-Text
  abgelehnt → das Modul nahm die feste Vorlage als letzten Notfall), dazu die Funktionen des Sprachmodells ohne
  Offline-Text mit ihren Rückfällen. Im Modus „Nur Offline-Texte“ laufen dieselben Zahlen über die tatsächlich
  erzeugten Offline-Texte.
- Diagnose-Export: Abschnitt `offlineWerkstatt` (Zählungen, Auswertung, Schattenpaare gekürzt, Zwecke unter dem
  Varianzziel).

Tests: `src/offtext/werkstatt.test.js` (Lernen, Freigabe/Abschalten, Persistenz, Export/Import, Bewertungen,
Schattenmodus – auch aus echten Modulen: Meldungstext, Zeitung, Rivalen-Lagebild –, Auswertung, Worker; stabile
Kennungen beim Einfügen einer Alternative, einmalige Umstellung alter Schlüssel, Spuren über einen Neustart, Markierung)
und `src/werkroutes.test.js` (Routen nur für Admins, Eingabeprüfung,
Spielerbewertung).

## 12. Kontext: Gedächtnis, Figuren, Stimmung, Lokales

Texte sollen wissen, was vorher war, wer schreibt, wie die Lage ist und wo es spielt. Alles steckt in neuen Dateien;
die Maschine selbst (`engine.js`, `de.js`, `check.js`) braucht dafür nichts Eigenes. Die Spiellogik wird nur beobachtet, nie verändert.

| Datei | Inhalt |
|---|---|
| `server/src/offtext/kontext.js` | Gedächtnis, Kalender, Wetter, Stimmung, Figurenwahl, Stilgewichte, Aufbau von `kx` |
| `corpus/gemeinsam/stimmen.js` | 18 Figuren mit Stilprofil und Marotten |
| `corpus/gemeinsam/lokal.js` | Regionen und Orte, Sprüche, Passanten, Regionalzeitungen |
| `corpus/gemeinsam/kontext-regeln.js` | gemeinsame Regeln `kx_*` (Einstiege, Serien, Rückbezüge, Fäden, Haltung, Lokales, persönlicher Bezug) |
| `server/src/offtext/kontext.test.js` | Tests |

**Einhängen.** `offRender()` (index.js) ergänzt für Zwecke aus `KONTEXT_ZWECKE` die Daten um `kx`, wenn die Daten
keinen mitbringen. `OffText.render()` wählt die Marotte der Figur (mit Sperrzeit), gewichtet Stilmarken nach der Figur
und liefert `autor` (Byline) als Metadatum. Der Tagesabschluss (`game/day.js`, vor `dayClose`) ruft
`g.offtext.kontext.tagesschluss(g)` – in `try/catch`, damit ein Fehler nie den Handelstag stört.

**Zwecke mit Kontext** (`KONTEXT_ZWECKE`): `pressPaper.kommentar`, `pressPaper.wochenkommentar`, `pressPaper.markt`,
`pressNews`, `mktBericht`, `mktZentralbank`, `mktRohstoffe`, `popWeek`, `popProtest.meldung`, `polBriefing`,
`spKommentator.wechsel/.schluss`, `firmliga`, `firmzeitung`, `spWochenbrief`, `expAway`, `spUrkunde`. Je Zweck:
`ressort` (welche Figuren schreiben), `feld` (Art der Einstiege), `thema` (Ereignisarten für Rückbezüge), `lokal`, `ich`.
Ein Zweck nutzt den Kontext nur über **zusätzliche** Alternativen mit Bedingungen (`[?kx.serie:…]`, `{t, if: 'kx.bezug'}`);
die alten Alternativen bleiben, ohne `kx` ist alles wie vorher.

### Gedächtnis (`Gedaechtnis`, im Spielstand unter `offtext.kontext`)

- `scan(g)`: liest neue Einträge aus `g.events` und `g.news` (nur fiktive) und erkennt per Muster (`erkenne()`):
  Zinsentscheid (hoch/runter/pause), Übernahme (Start/Ende), Skandal, Wahl, Gesetz, Haushalt (Start/Ende),
  Misstrauensvotum, Streik (Start/Ende), Insolvenz, Börsengang, Energieschock, Konjunkturdaten. Doppelte Meldungen
  desselben Tages (Protokoll und Nachricht) zählen einmal.
- `tagesschluss(g)`: Leitindex (Wert, Veränderung, Marktbreite) und Serien je Wert (`s:SYM`), Branche (`b:sektor`) und
  Index (`i`): Zahl der Tage in Folge mit gleicher Richtung.
- `faeden()`: offene Geschichten (Start ohne Ende) mit Zahl der Meldungen – daraus „Die Übernahmeschlacht um X geht
  in die zweite Woche“.
- Grenzen (`GED`): höchstens 160 Ereignisse, 45 Tage; 30 Indextage; Serien verfallen nach 20 Tagen; der Schnappschuss
  bleibt unter 24 000 Byte (erst fallen die ältesten Ereignisse, dann die Serien der Einzelwerte). Ein alter Spielstand
  ohne `kontext` startet leer.

Aus dem Gedächtnis entstehen in `kx`: `serie` (`tage`, `ord` „dritten“, `ordN` „dritte“, `auf/ab`, nur wenn die heutige
Richtung passt), `bezug` (früheres Ereignis mit `dat` „nach der Zinsanhebung“, `wann` „vom Dienstag“, `gleich` = Markt
reagierte damals in dieselbe Richtung) und `faden` (`nom`, `woche`, `seit`). Jede Angabe kommt nur mit einer
Wahrscheinlichkeitsschwelle, damit nicht jeder Text darauf zurückgreift. Bei `pressNews`/`firmzeitung` gibt es
Rückbezüge nur zur genannten Firma.

### Figuren (`corpus/gemeinsam/stimmen.js`)

Jede Figur hat Ressorts, Haltung (`skeptisch`, `begeistert`, `trocken`, `ironisch`), Satzlänge (`kurz`, `lang`),
Bildfeld (`see`, `garten`, `sport`, `buehne`, `uhrwerk`, `schach`, `wetter`, `werkstatt`), Byline und 3–4 Marotten.
Die Figur eines Ressorts wechselt je Spieltag (`autorFuer`). Stilmarken an Alternativen: `'@skeptisch Text'` oder
`{t, stil: 'ironisch'}` – passt die Marke zur Figur, zählt die Alternative vierfach, fremde Haltung ein Fünftel, fremde
Satzlänge die Hälfte; ohne Figur zählt alles gleich (`stilAlts`). Marotten (`{kx.marotte}`) stehen höchstens einmal
im Text und dürfen bei derselben Figur erst nach `MAROTTE_PAUSE` (6) weiteren Texten wiederkommen.

| Figur | Rolle | Haltung / Satz | Byline |
|---|---|---|---|
| Henrike Valborn | Kolumnistin | ironisch / lang | Henrike Valborn, Kolumne „Logenplatz“ |
| Ottokar Brühwiese | Kommentator | skeptisch / lang | Ottokar Brühwiese, Kommentar |
| Edda Kornblum | Kolumnistin | trocken / kurz | Edda Kornblum, Kolumne „Kassensturz“ |
| Bastian Querfurth | Analyst | skeptisch / kurz | Bastian Querfurth, Analyse |
| Jule Sprengelkamp | Marktreporterin | begeistert / kurz | Jule Sprengelkamp, vom Parkett |
| Fiete Ankerholt | Marktreporter | trocken / kurz | Fiete Ankerholt, Marktbericht |
| Selma Grauwinkel | Analystin | trocken / lang | Selma Grauwinkel, Analyse |
| Ilka Zinngraf | Notenbank-Beobachterin | ironisch / lang | Ilka Zinngraf, Notenbank-Beobachterin |
| Lorenz Eichhaber | Notenbank-Reporter | trocken / kurz | Lorenz Eichhaber, Zentralbank |
| Konrad Haubentaler | Parlamentskorrespondent | ironisch / lang | Konrad Haubentaler, aus dem Parlament |
| Merle Austerfeld | Politikreporterin | trocken / kurz | Merle Austerfeld, Politik |
| Hauke Brinkhege | Lokalreporter | begeistert / kurz | Hauke Brinkhege, Lokales |
| Gesa Möwenstedt | Lokalreporterin | ironisch / lang | Gesa Möwenstedt, Lokales |
| Rudi Prasselmann | Battle-Kommentator | begeistert / kurz | Rudi Prasselmann, live |
| Nele Funkenberg | Ligakommentatorin | ironisch / lang | Nele Funkenberg, Ligabericht |
| Ansgar Torfmöller | Rohstoffreporter | skeptisch / lang | Ansgar Torfmöller, Rohstoffe |
| Wiebke Sandkuhl | Firmenreporterin | begeistert / kurz | Wiebke Sandkuhl, Firmen |
| Jasper Kniephoff | Wirtschaftsredakteur | skeptisch / lang | Jasper Kniephoff, Wirtschaft |

Die Presseansicht zeigt beim Kommentar der Redaktion die Byline klein unter dem Text (`comment.autor`).

### Stimmung und Kalender

- `stimmungAus(reihe, heute)`: `euphorie`, `optimismus`, `unsicherheit`, `panik`, `flaute` aus Trend, Schwankung und
  Breite der letzten Indextage. In `kx`: `stimmung`, `st_<name>`, dazu `ton` (`gut`/`schlecht`/`ruhig`, aus der heutigen
  Veränderung, sonst aus der Stimmung).
- `kalender(now, tz)`: Wochentag, Tageszeit, Jahreszeit, Monat, Quartal, Monats-/Quartals-/Jahresende, Feiertage
  Wiboriens (feste Tage und Ostern aus dem Code), Vortag eines Feiertags. Dazu aus dem Spiel: Saisonstart, -ende,
  Finale, Wahlwoche.
- `wetter(j, m, t, region)`: erfundenes Wetter je Tag und Region, deterministisch (fnv-Saat), gewichtet nach Jahreszeit
  und Klima der Region (Küste windiger, Bergland schneereicher, Ebene nebliger), mit 40 % Beständigkeit vom Vortag;
  Temperatur passend (Schnee/Frost unter null, Hitze ab 28 Grad, kein Schnee im Sommer, keine Hitze im Winter).
- Einstiege (`kx_auftakt`) kommen sparsam: nur hinter einer Schwelle und nur als eine von mehreren Alternativen.

### Lokales (`corpus/gemeinsam/lokal.js`)

Sechs Regionen (Wiborg, Nordhafen, Talheim mit Schilfwangen am See, Kesselbach, Oberwald, Rotenmoor) mit Orten, Klima und je
vier erfundenen Sprüchen; 14 Passanten-Typen, deren Satz zur Stimmung passt; vier Regionalzeitungen:
**Nordhafener Möwenpost** (spöttisch), **Talheimer Ährenblatt** (bedächtig), **Kesselbacher Funkenflug** (kämpferisch),
**Oberwälder Gipfelbote** (heimatverbunden) – mit Schlagzeilen im Ton der Zeitung. Genutzt in `popWeek`,
`popProtest.meldung` und `firmzeitung`; je Text höchstens ein lokales Element (`kx_lokal`).

### Persönlicher Bezug (`ichFakten`)

Nur für Texte, die genau ein Spieler liest (`spWochenbrief`, `expAway`, `spUrkunde`); der Aufrufer gibt `player: p.id`
im ctx mit (playerai.js, away.js; `ctx.spieler` gilt gleichwertig, `offRender` setzt beide – dieselbe Id speist auch das
Gedächtnis je Spieler, Abschnitt 14). Fakten: eigene Position (bevorzugt eine im Text genannte, Tagesveränderung),
Watchlist (größte Bewegung ab 0,5 %), Clan, wer in der öffentlichen Rangliste direkt davor liegt (nur der Name).
Höchstens zwei Fakten, nur wahre Werte aus dem Spiel, keine Depotdaten anderer Spieler, keine Ratschläge
(`corpus/c-spieler/forbid.js` gilt wie für alle Texte von Gebiet C).

### Beispiele und Prüfung

`beispielKontext(i, id, data)` baut ein künstliches Gedächtnis (Indexreihe, Ereignisse, Serien, persönliche Fakten) mit
wechselnder Lage; die Beispiele der Zwecke sind mit `mitKontext(id, fn)` umhüllt, damit das Prüfwerkzeug auch die
Kontext-Alternativen trifft (das Prüfwerkzeug meldet Zwecke, bei denen das fehlt – Abschnitt 5; zuletzt nachgezogen:
`firmliga` mit eigenen Ligaberichts-Sätzen je Figur, `kx_liga`). Zielwerte wie in Abschnitt 5 (≥ 90 % verschiedene Sätze, 0 in Folge, 0 Ausfälle,
0 Prüffehler).

### Eine neue Regel mit Kontext anlegen

1. Zweck in `KONTEXT_ZWECKE` eintragen (Ressort, Feld, Themen).
2. Im Gebiet eine zusätzliche Alternative mit Bedingung schreiben, z. B.
   `{ t: '<kx_auftakt> {text}', if: 'kx.auftakt' }` oder `'… [?kx.serie:<kx_serie>]'`.
3. Beispiel mit `mitKontext('zweck', (i) => …)` umhüllen und `node scripts/offtext-check.mjs --zweck zweck` laufen lassen.

---

## 13. Grammatik und Zahlen

### Beugung nach Fall

Regeln und Daten werden im **Nominativ** geschrieben; den Fall verlangt die Stelle, an der sie eingesetzt werden:

```js
battlewort: ['das Duell', 'der Vergleich im Modus {modus}', 'die Partie'],
satz: ['{sieger} gewinnt <battlewort:akk>.', 'Nach <battlewort:dat> …', 'Wegen <battlewort:gen> …', '<battlewort> endet.'],
'Reden Sie mit {gn|dat}'          // gn = 'die Grünen Wiboriens' → „mit den Grünen Wiboriens“
```

`beuge(text, kasus)` (de.js) beugt die **führende Nominalgruppe**: Begleiter (der/die/das, ein/kein, mein/unser/ihr …,
dieser/jener/jeder …), Adjektive (stark/schwach/gemischt) und das Nomen (Genitiv-s/-es, Dativ-Plural-n, schwache
Maskulina „den Kunden“, „des Namens“). Der Rest („im Modus Scalping“, „von Wiborien“) bleibt. Das Genus kommt aus dem
Begleiter, sonst aus einem kleinen Lexikon und den Grundwörtern/Endungen (`genus()`, dieselben Regeln wie `parteiArtikel`
in b-politik/parteien.js); Firmennamen mit Rechtsform (AG, SE, GmbH, Holding, Gruppe …) gelten als feminin und bleiben
ungebeugt („der Nordlicht Werke AG“). Text ohne Begleiter am Anfang (Namen, „Hafenkapital“) und Zweifelsfälle bleiben
unverändert – das ist der abwärtskompatible Fall: alle bestehenden `{x|dat}` mit Objekten (`{nom, dat, …}`) wirken wie
bisher, Text-Werte ohne Artikel ebenso.

Doppelte Hilfsregeln je Fall (früher `battlewort`/`battlewortNom`, `ereg_dat`) sind damit überflüssig und entfernt.

### Grammatik-Prüfung

`grammarIssue(text)` (check.js) erkennt die typischen Fehler der Bausteine und verwirft den Versuch (`Grammatik (…)`):
Artikel im falschen Fall nach Präpositionen mit Dativ („mit die“, „von das“, „bei einen“) oder Akkusativ („für der“,
„gegen dem“, „ohne einer“), ein Satz, der mit „Den …“ beginnt und dessen Verb ein Subjekt verlangt („Den Vergleich …
endet“), und doppelte Artikel ohne Komma (nach Komma ist „die die“ ein Relativsatz und erlaubt). Das Prüfwerkzeug zählt
die Treffer je Zweck und zeigt Beispiele.

### Lektorat (Gebiete B und C)

Gebiete oder Zwecke mit `lesen: true` (B und C) durchlaufen nach dem Feinschliff drei Schliffe aus de.js und eine
zusätzliche Prüfung aus check.js:

- `minusSchliff`: Bindestrich vor Zahlen wird zum Minuszeichen („Wachstum von -1,4 %“ → „−1,4 %“), Aktenzeichen bleiben.
- `doppelpunktSchliff`: höchstens ein Doppelpunkt je Satz (Zitate ausgenommen); weitere werden zum Gedankenstrich, ein
  folgendes Funktionswort beginnt klein.
- `strichSchliff`: höchstens ein Gedankenstrich je Satzteil; weitere werden zu Komma, Semikolon oder „–,“.
- `leseIssue(text)` (check.js, über `textIssue(…, { lesen })`): verwirft Schrägstrich-Formen („Spitzenkandidat/in“),
  „Koalition aus der XY“ mit einer Partei, Mehrzahl bei einer Partei („Parteien der Regierung (BB)“), „Branchen X“ ohne
  zweite Branche, „verlief … ab“, doppelte Angaben („Stufe X. X:“), „Den … stehe“, mehrere Gedankenstriche je Satzteil,
  mehrere Doppelpunkte je Satz, fehlendes Leerzeichen nach Satzende, Klammer in der Klammer, fehlenden Dativ nach
  Präposition („bei 11.666 Zähler“), „verlor −8 %“ und „beide Seiten“ bei mehr als zwei Parteien.

Ämter mit Schrägstrich löst `amtForm(text, w)` (de.js) nach dem Geschlecht auf; `weiblichVon(name)`
(corpus/gemeinsam) bestimmt es aus dem Vornamen, unbekannt ergibt eine neutrale Fassung („Regierungsspitze“). Der
Filter `num` zählt Listen jetzt richtig (ein Eintrag Einzahl, mehrere Mehrzahl). Tests: src/offtext/lektorat.test.js.

**Lesefehler** (`lesefehler(text)` in check.js, Lektorat der Gebiete A und D): Texte, die formal gültig sind, aber
beim Lesen stolpern lassen. Geprüft werden Schrägstrich-Formen („Chef/in“), Bindestrich als Minus („-0,20 €“), „±0 Mio.“,
Eins mit Mehrzahl („1 Warnungen“, „sind 1 Spieler“, „1 Spieler sind“), „0 Fehlerarten“ statt „keine“, Dativ Mehrzahl ohne
-n („mit 3 Vereine“), „zu der/zu dem“ statt „zur/zum“, schiefe Fügungen („betrug bei“, „kostet … zu Buche“, „lag … aus“),
eine Wortfolge ab sechs Wörtern doppelt im selben Text (`wortfolgeDoppelt`) und zwei Gedankenstriche im selben Satzteil
(`strichDoppelt`; ein Einschub „und – … –“ ist erlaubt). Die Gebiets-Tests A und D verlangen null Treffer in je 40
Beispielen pro Zweck; Textprüfung und andere Gebiete bleiben unberührt.

### Zahlen erzählen

| Hilfe (de.js) | Beispiel |
|---|---|
| `anteilWort(x)` / `{x\|anteil}` | 0,19 → „knapp ein Fünftel“, 0,34 → „etwa ein Drittel“, 0,55 → „gut die Hälfte“ |
| `faktorWort(r, 'so hoch')` / `{r\|faktor:so hoch}` | 2,1 → „gut doppelt so hoch“, 0,5 → „etwa halb so hoch“, 1,33 → „etwa ein Drittel mehr“, 0,33 → „nur etwa ein Drittel so hoch“ |
| `ungefaehr(x, '%')` / `{x\|rund:%}` | 2,87 → „knapp 3 %“, 3,02 → „rund 3 %“, 1.234 → „gut 1.200“ |
| `ordnung(n)` / `{n\|ordnung}` | 3 → „dritten“ („zum dritten Mal in Folge“), 15 → „15.“ |
| `{n\|ordnom}` | 3 → „dritte“ („Es ist der dritte Verlusttag in Folge“) |
| `reihenFakten(reihe, aktuell?, {periode})` | `{n, hochTage, tiefTage, rekordTage, allzeitHoch, allzeitTief, serie, abstandRekord, vergleichVorperiode, bestSeit, schlechtSeit}` |
| `rang(wert, werte)` | `{rang, von}` (1 = größter) |

Zahlen bleiben Ziffern (kicheck.js verbietet Zahlwörter wie „drei Prozent“); erzählt wird die Größenordnung. Die
abgeleiteten Zahlen einer Session (aus `anteil`, `faktor`, `rund`, `ordnung`) und die Fakten der Reihen gelten bei der
Zahlenprüfung als bekannt. Die Texte mischen: genaue Zahl im einen Satz, erzählte Einordnung im nächsten.

**Eingesetzt** in: `pressPaper.aufmacher`/`pressPaper.markt` (WIBO-10-Reihe: höchster/tiefster Stand seit N Tagen,
Serie, bester Tag seit, Abstand zum Rekord; Marktbreite als „gut die Hälfte der Werte“), `mktRohstoffe` (Reihen je
Rohstoff aus den Kerzen: „so teuer wie seit 12 Handelstagen nicht“, Serien), `mktZentralbank` (Inflationsreihe:
„höher lag die Inflation seit N Veröffentlichungen nicht“, „zum dritten Mal in Folge“, Inflation im Verhältnis zum
Ziel „gut doppelt so hoch“), `popWeek` (Stimmungsreihe je Gruppe: „so gut gelaunt wie seit N Wochen nicht“).
Die Reihen liefert der Zweck selbst über `reihen(g, daten)` aus dem Spielstand; ohne Spielstand (`offRender(null, …)`)
fehlen sie, und die Sätze entfallen. Wer ohne Gedächtnis rendern muss, aber einen Spielstand hat, reichert die Daten
vorher mit `offDaten(g, id, daten, {kx: false})` an – so der Marktbericht der Zeitung (press.js `offMarketPart`): fest
je Ausgabe, aber mit WIBO-10-Reihe. Nur die Reparatur alter Ausgaben (kirepair.js) rendert weiter ohne Reihe.

**Rang** (`rang`): `pressPaper.aufmacherFirma` bekommt die Tagesveränderungen der Branche (`sektor`) und aller Aktien
(`markt`) und ordnet die Firma ein – „stärkster Wert der Branche“, „Schlusslicht unter allen 28 Aktien“, „In der Branche
Konsum reichte das für Platz 3 von 6“, „Unter allen 31 Aktien bedeutete das Rang 2“. Die Zahlen stehen in `fx` und
bestehen damit die Zahlenprüfung. Test: `press.test.js` spielt einige Handelstage und findet Serien- und Rangangaben
mit den richtigen Zahlen in den Zeitungstexten.

---

## 14. Satzbau und Gedächtnis je Spieler

### Satzbau-Maße (struktur.js)

| Maß | Bedeutung | Ziel |
|---|---|---|
| Eröffnung wiederholt | Anteil der Texte, deren erste drei Wörter (normalisiert, Zahlen → `#`) in einem der 10 vorigen Texte vorkamen | ≤ 30 % |
| Satzanfänge neu | Anteil der Sätze, deren erste drei Wörter weder vorher im selben Text noch in den 10 vorigen Texten vorkamen | ≥ 40 % |
| Satzanfänge gesamt | verschiedene Satzanfänge / alle Sätze über alle Beispiele (nur Anzeige) | – |
| Streuung | mittlerer Variationskoeffizient der Satzlängen (Texte ab drei Sätzen) | Anzeige |
| Gleichtakt | Anteil der Dreiergruppen aufeinanderfolgender Sätze mit fast gleicher Länge (± 15 %) | Anzeige |
| Wortnähe | Anteil der Texte mit demselben Inhaltswort (ab 5 Buchstaben, kein Füllwort) innerhalb von 8 Wörtern | Anzeige |
| Anfang doppelt | Anteil der Texte mit zwei Sätzen, die mit denselben zwei Wörtern beginnen | Anzeige |

**Warum „neu im Fenster“ statt „verschieden insgesamt“ (Begründung der Änderung):** der Anteil verschiedener
Satzanfänge über alle Beispiele sinkt mit der Zahl der Beispiele zwangsläufig (bei 500 Texten zu je 5 Sätzen wiederholt
sich jeder feste Satzbau dutzendfach, auch wenn ihn niemand je hintereinander liest) und bestraft datenreiche Sätze, die
stets mit „Die Inflation liegt …“ beginnen müssen. Leser sehen etwa die letzten zehn Texte eines Zwecks; gemessen wird
deshalb, wie oft ein Satzanfang innerhalb dieses Fensters neu ist. Der Gesamtwert wird weiter angezeigt.

**Ausnahmen vom Eröffnungs-Ziel** (`EROEFFNUNG_FREI`, alle übrigen Ziele gelten): förmliche Briefe und Reden mit Anrede
(`spFondsbrief`, `firminvestor.brief`, `mktHauptversammlung`), die Bürgerbüro-Antwort `polBuergerfrage.buero` (beginnt laut
Spielregel mit „Das Büro von …“) und `coachHilfe.keinTreffer` (Korpus corpus/c-spieler/coach.js wird getrennt gepflegt).

### Eröffnungs-Malus in der Maschine

Die Session verfolgt beim Rendern des Haupttextes den bisher erzeugten Anfang. Solange die ersten drei Wörter noch nicht
feststehen, schaut sie bei jeder Auswahl in die Alternativen hinein (wörtlicher Text und Platzhalter aufgelöst, ohne
Nebenwirkungen) und multipliziert das Gewicht einer Alternative mit 0,05, wenn deren Eröffnung zu den letzten 10
Eröffnungen des Zwecks (bei persönlichen Texten auch des Spielers) gehört. Das wirkt allgemein, ohne Änderung am Bestand;
der Bestand braucht nur genug verschiedene Einstiege (Faustregel: mindestens 12 Eröffnungen je Zweck, auch Sätze, die
mit dem Objekt, einer Zahl, einer Zeitangabe oder einem Zitat beginnen).

### Gedächtnis je Spieler

Texte, die ein Spieler selbst liest (Handelstagebuch, Wochenbrief und Urkunden der Spieler-KI, Abwesenheitsbericht,
Saisonrückblick, Firmenchronik und Saisonrückblick der Firma, Liga-Laudatio), rufen `render` mit `ctx.player` auf.
`PlayerMemory` (engine.js) hält je Spieler einen Ringpuffer aus Prüfsummen (FNV) der gelesenen Sätze (höchstens 200) und
der Eröffnungen (höchstens 40), zweckübergreifend; höchstens 600 Spieler, wer am längsten nichts gelesen hat, fällt
zuerst heraus. Gespeichert wird kompakt (base36, kommagetrennt) unter `pl` im Stand von `OffText.snapshot()` und damit in
`meta.offtext` des Spielstands; beim Löschen eines Kontos entfernt `privacy.js` (`scrubAfterDelete`) den Eintrag über
`g.offtext.forgetPlayer(id)`. Bei der Auswahl zählt ein schon gelesener Satz 4 Strafpunkte, eine schon gelesene
Eröffnung geht in den Eröffnungs-Malus ein.

---

## 15. Durchsicht von Hand (Dezember 2026)

Live lag der Anteil der Ersatztexte zuletzt bei etwa der Hälfte aller Texte – die Offline-Texte prägen das Spiel also
stark. Die Messwerte erreichten schon alle Ziele; gelesen (je Zweck die Beispiele aus `--md`) fielen aber Stellen auf,
die nach Bausteinen klingen oder inhaltlich nicht stimmen. Behoben, nach Wirkung geordnet:

**Kern und Märkte**
- Marktbericht (`mktBericht`): „Beste Branche ist … mit ±0 %“ bzw. „Konsum vorn (−0,1 %)“ – vorn steht eine Branche nur
  mit Plus, sonst „Keine Branche schafft es ins Plus: Am besten hält sich …“; dazu „Alle Branchen halten sich“. Der
  Nachsatz zum Rohstoff passt zur Art (Energie, Agrar, sonstige) und steht nur, wenn ein einziger Rohstoff genannt ist
  (vorher „Gold fällt – Versorger und Industrie atmen auf“).
- Rohstoffbericht (`mktRohstoffe`): Den Überblick führt der stärkste Rohstoff an, der WiboCoin nur ohne Rohstoffkurse
  (vorher „Beim Blick auf die Rohstoffe fällt sofort WiboCoin auf“). Der Spitzenreiter erscheint weiter unten nicht noch
  einmal mit denselben Zahlen, sondern mit den Folgen für die Abnehmer (`topnach`). Verb und Zeitangabe kommen zusammen
  (`notiert_zuletzt`): kein „schloss zum Schluss“, „endete am Ende“ mehr.
- Analystenkommentar (`mktAnalysten`): Freundliche Branchenstimmung wird bei einer Heraufstufung als Rückenwind erzählt,
  nicht als „Risiko“ („Unsicher bleibt die Branche Automobil, deren Stimmung gerade freundlich ist“).
- Zentralbank (`mktZentralbank`): „der Rat entscheiden“ → Verb stimmt mit dem Subjekt überein.
- Gemeinsame Haltung der Kolumnisten (`kx_haltung`): höchstens zwei Teile je Satz (Bild und Marotte oder Bild und
  Haltung), kein „Bild des Tages“ in Wochenberichten.

**Politik und Volk**
- Stimmungsbericht (`popWeek`, Hintergrund): Aufzählungen in einer Bauart (`hg_liste`, alle mit Artikel oder alle ohne);
  vorher „die Inflation bei …, die Arbeitslosigkeit bei … und Konsumklima bei …“.
- Protestmeldung: „Auf den Zufahrtsstraßen … rollten Traktorkolonnen über die Zufahrtsstraßen“, „standen die Bänder
  still“ in Branchen ohne Fließband, „Ganz oben auf der Liste …: Man will … durchsetzen“ (wurde zu einem halben Satz).
- Bürgerstimme: „nicht so schnell als die Preise“ → „wie“.

**Spieler und Coach**
- Nachsätze der Coach-Antworten (`coachfrage.js` `schmuck`): Füllsel wie „und zwar für jedes Depot“, „gerechnet für dein
  Depot“, „gemessen an deinen eigenen Zahlen“, „so ist es im Spiel eingebaut“, „mit den Zahlen von heute“ (an
  vergangenen Ereignissen) ersetzt; „Die allgemeine Erklärung erklärt dir …“ behoben. Die Varianz tragen stattdessen
  neue inhaltliche Sätze (`coachTipp.start`: Streuung, Limit, Gebühren, Rangliste; `coachTipp.trefferquote`: Hoffnung beim
  Halten von Verlierern, zwei Stellschrauben, vorab gesetzter Stopp).
- Hilfe-Chat (`coachHilfe.antwort`): Die Beispiele wählen die Hilfestellen aus einer vorab geprüften Liste; der Satz
  „Wirkung im Spiel: nur Prestige“ steht in mehreren Hilfetexten und kam so zweimal hintereinander (Ziel „in Folge 0“).

**Firma**
- „Im Team im Lager“ (Ort mit Präposition hinter „Im Team“) → „Bei den Kollegen im Lager“.

Neu für die Messung: `offtext-check.mjs --md` (Abschnitt 5) und „Ersatztexte je Bereich“ in Diagnose und Werkstatt
(Abschnitt 6).

