# Architektur: wo was hingehört

Kurzer Wegweiser für alle, die neue Funktionen einbauen. Er beschreibt die Aufteilung nach dem Umbau
(index.js, game.js, admin.js, app.js, style.css) und sagt, wo neue Dinge hingehören.

## Server (`server/src/`)

`index.js` ist nur noch der Einstieg. Er legt Spielstand, Spiel und Dienste in fester Reihenfolge an und
verdrahtet sie. `import './testinst.js'` muss der erste Import bleiben, weil die Test-Instanz ihre Daten
kopieren muss, bevor Einstellungen und Datenbank geladen werden. Die Teile reden über ein gemeinsames
Objekt `ctx` miteinander. Einige Felder setzen erst die Module selbst, zum Beispiel `ctx.mcp`, `ctx.ops`
und `ctx.bugs`. Diese Felder deshalb erst beim Aufruf lesen, nicht beim Anlegen.

| Ordner/Datei | Inhalt | Neues gehört hierher, wenn … |
|---|---|---|
| `server/hub.js` | Verbindungen, `send`, `broadcast`, `sendTo`, Kennzahlen | … eine neue Versandart gebraucht wird |
| `server/tick.js` | Spieltakt-Versand (Delta-Takt über `netdelta.js`), Orderbuch-Feeds, Rangliste, `portfolioMsg` | … etwas je Takt an Clients geht |
| `server/actions.js` | `ACTIONS` (alle Spieler-Aktionen für WebSocket, REST `/api/action/:name` und MCP), `READ_ONLY`, `MAINT_OK`, `runAction` | … eine neue Spieler-Aktion dazukommt (nur lesende zusätzlich in `READ_ONLY`) |
| `server/ws.js` | WebSocket: Anmeldung, Begrüßung, Wiederholungsschutz, Grenzen je Spieler | … sich am Protokoll etwas ändert |
| `server/security.js` | Anmeldung (`auth`, `admin`, `optAuth`), Ratenbegrenzung, `wrap`, `publicError` | … ein neuer Schutz gebraucht wird |
| `server/feeds.js` | Nachrichten (RSS, KI-Auswertung, simulierte Meldungen), Energie-Feed | … eine neue externe Datenquelle dazukommt |
| `server/lifecycle.js` | `every` (Intervalle), sauberes Beenden | – |
| `routes/base.js` | Express-Grundgerüst, Sicherheitskopfzeilen (CSP), statische Dateien (`finishApp`) | – (Reihenfolge der Middleware beachten) |
| `routes/*.js` | HTTP-Routen je Bereich: `ops` (Health/Metrics), `account`, `mcp`, `invites`, `admin`, `backups`, `bugs`, `opsdesk`, `diag` | … eine neue Route dazukommt: in die passende Datei; ein großer neuer Bereich bekommt eine eigene Datei mit `install…(app, ctx)` |

Die Reihenfolge der `install…`-Aufrufe in `index.js` ist die Reihenfolge der Express-Routen. Wer eine
Route verschiebt, prüft vorher, dass keine frühere Route denselben Pfad abfängt.

### Spiel (`game.js` und `server/src/game/`)

`Game` behält seine öffentliche Schnittstelle. Die großen Teile liegen als Funktionen mit dem Spiel `g`
als erstem Argument in `game/`. Die Methoden von `Game` leiten nur weiter, etwa
`flush(force) { return loadSave.flush(this, force); }`.

| Datei | Inhalt |
|---|---|
| `game.js` | Klasse `Game`: Zustand, Spieltakt `tick()`, Meldungen, Indizes, Weiterleitungen |
| `game/persist.js` | Laden (`load`), Speichern (`flush`), `metaSnapshot` (mit `core.timeMode`). Der Weltstand wird gedrosselt geschrieben; Geld zwischen Spieler und Weltstand (`game.js worldMoney`) sofort in derselben Transaktion. Ungültige Buchungen werden ausgesondert und gemeldet |
| `faults.js` | Fehler, die das Spiel nicht anhalten: abgesicherte Nebenmodule im Takt (`faults.run`), nicht endliche Zahlen, ausgesonderte Buchungen. Kernschritte (Tagesablauf, `econ.step`, `ex.tick`, Saisonende) melden weiter laut |
| `safefetch.js` | Abruf fremder Adressen mit eigener Weiterleitung: nie von außen ins private Netz (RSS) |
| `game/timemigrate.js` | einmalige Umstellung einer Hybrid- oder Turbo-Welt auf den Echtzeit-Kalender beim Laden (`migrateTime`, `inferMode`) |
| `game/day.js` | Handelstag: Phasen, `newDay`, Eröffnung, Tagesschluss, Saisonende, Konten zurücksetzen |
| `game/views.js` | Ansichten für Client und Admin (nur lesen): Profil, Depot, Markt, Firma, Termine, Briefing, Spielerliste |
| `game/admin.js` | `adminAction`: alle Admin-Aktionen des Spiels |
| `game/players.js` | Spieler anlegen und alte Spielerdaten nachziehen |
| `game/consts.js` | gemeinsame Konstanten (`DAY`, `OPEN_CALL_MS`) |

Neue Ansichten kommen nach `game/views.js`, neue Admin-Aktionen nach `game/admin.js`. Neue Spiel-Systeme
bekommen wie bisher ein eigenes Modul (z. B. `splits.js`) und werden in `Game` angelegt. Innerhalb von
`game/` öffentliche Methoden immer über `g.methode()` aufrufen, nicht direkt die Funktion. So greifen
Ersetzungen in Tests weiter.

### Einstellungen (`settings.js`)

Jede Einstellung steht in genau einem Schema (`game`, `news`, `smtp`, `energy`, `upkeep`) mit `group` und
`label`. Die Gruppe entscheidet, unter welcher Kategorie sie im Admin-Menü erscheint. Die Zuordnung steht in
`SET_CATS` in `public/js/adminsettings.js`. Gruppen, die dort fehlen, landen unter „Sonstiges“. Beim Laden
alter `settings.json` werden unbekannte Abschnitte und Schlüssel übergangen und ungültige Werte auf den
Standard gesetzt (Test: `settings-legacy.test.js`). Wer eine Einstellung entfernt, muss also nichts
migrieren.

**Zeit (seit 0.88):** Gespielt wird nur in Echtzeit (`PLAY_MODE`, `TIME_PRESETS.realtime`). Hybrid und Turbo bleiben als
interne Presets für Tests und Messläufe (schnelle Uhr, ältere Messreihen in `docs/BALANCING.md` 14–21); sie gelten nur mit
`DEV_CLOCK` (`NODE_ENV=test` oder `WIBO_DEV_CLOCK=1`). Schlüssel mit `internal: true` (Zeitmodus, Tageslänge, Spieljahr,
Quartal, Saison, Abendanteil der schnellen Uhr) fehlen ohne `DEV_CLOCK` in `publicSettings` und werden beim Laden und in
`updateSettings` übergangen. Eine `settings.json` mit anderem Zeitmodus stellt `settings.js` beim Start auf Echtzeit um
und merkt den alten Modus in `TIME_MIGRATION.from`; den Spielstand stellt danach `game/timemigrate.js` um (Restlaufzeiten
in Quartalen und Spieljahren ×3, Fristen in Handelstagen und echte Zeit bleiben, Saisonende bleibt).

## Client (`server/public/`)

- `app.js` ist der Start des Spiel-Clients: Navigation, Kopfzeile, Anmeldung und die Startreihenfolge.
  Die Reihenfolge der `init…`-Aufrufe nicht ändern.
- `js/appmessages.js` meldet die Handler für alle Server-Nachrichten an (`wireMessages`). Ein neuer
  Nachrichtentyp vom Server bekommt dort sein `on('typ', …)`.
- `js/admin.js` lädt und verdrahtet nur den Admin-Bereich. Jeder Bereich hat ein eigenes Modul:
  `adminoverview`, `adminsettings`, `adminplayers`, `admincontrol`, `adminmod`, `adminops`, `admindata`,
  `adminupd`, `adminevt` und `adminexp`. Gemeinsamer Zustand liegt in `adminbase.js` im Objekt `A`. Neu
  zeichnen geht über `render()` aus `adminbase.js`, damit Bereichsmodule nicht `admin.js` importieren.
- Wer eine exportierte Funktion eines anderen Moduls aufruft, muss sie importieren. Das prüft
  `client-imports.test.js`, denn sonst bricht die Seite erst im Browser ab.

## Stylesheet (`public/style.css`)

Es gibt eine einzige Datei, und ihre Reihenfolge ist die Kaskade. Oben steht ein kurzes
Inhaltsverzeichnis. Jüngere Abschnitte heißen `/* ---------- Bereich (Team …): … */`, und Admin-Abschnitte
tragen „Admin“ im Namen.

- Neue Regeln kommen in den passenden Abschnitt, sonst als neuer Abschnitt ans Ende.
- Einen Abschnitt nur verschieben, wenn keine überquerte Regel dieselben Elemente mit gleicher
  Spezifität trifft. Danach berechnete Stile und Screenshots vorher und nachher vergleichen.
- Einige Tests suchen feste Überschriften, zum Beispiel `/* ---------- Firmenporträt` und
  `/* ---------- Feinschliff 2: Prozent-Schnellwahl`. Diese Überschriften nicht umbenennen.

## Diagnose-Export (`diagnose.js`, `diagsections.js`, `diaglog.js`, `diagtargets.js`, `diagreport.js`, `invchecks.js`)

| Datei | Inhalt |
|---|---|
| `diagnose.js` | Register (`registerDiagnose`, `excludeDiagnose`), Anonymisierung (`Anon`, `scrub`), Export bauen, gzip |
| `diagsections.js` | alle Abschnitte des Exports und die ausdrücklichen Ausnahmen mit Begründung |
| `diaglog.js` | `g.diag`: laufende Zähler der Saison (Geldströme, Handel, Ablehnungen, Nachrichten, Feeds, Spieltakt, HTTP, Browser-Fehler), Tagesverlauf über 120 Handelstage; gespeichert gebündelt mit dem Spielstand |
| `diagtargets.js` | `BALANCE_TARGETS`: die einzige Quelle für Zielwerte und Ampelgrenzen |
| `diagreport.js` | Prüfbericht mit Ampel, Vergleich zweier Exporte, Kurzfassung (`scripts/diagnose.mjs`) |
| `invchecks.js` | Invarianten, gemeinsam für die Prüf-Simulation (`test/simkit.js`) und die Live-Prüfung im Export |
| `routes/diag.js` | `GET /api/admin/diagnose`, `POST /api/clienterr`, Antwortzeiten-Middleware |

Zähler kommen über `g.diag?.…` an wenigen Stellen in die Spiellogik (Ausführung, Order-Aktionen, Nachrichten, Feeds,
Ereignisprotokoll, Handelsschluss). Sie sind immer optional verkettet, damit Tests ohne Diagnose-Protokoll laufen.

**Regel für neue Datenfelder:** Wer einen neuen gespeicherten Bereich anlegt (Feld im Meta-Schnappschuss, Tabelle,
Meta-Eintrag, Spielerfeld, Modul mit eigenem Zustand, Einstellungsgruppe), ergänzt einen Diagnose-Abschnitt in
`diagsections.js` (Eintrag in `covers`) **oder** nimmt ihn dort mit `excludeDiagnose(bereich, begründung)` aus.
`src/diagnose.test.js` sammelt die tatsächlichen Bereiche ein und schlägt bei einem nicht eingeordneten Bereich fehl.
Personenbezogenes (Namen, Kontakte, Texte von Spielern) wird ausgenommen oder nur über `anon.pid()` als Kürzel
ausgegeben; kommt dabei ein neues Feld mit Klartext dazu, wird der Anonymisierungs-Test in `diagnose.test.js` um einen
passenden Testwert erweitert.

## Prüfen nach Umbauten

- `npm test` muss vollständig grün sein, und die Zahl der Tests darf nicht sinken.
- `node scripts/smoke.mjs` startet einen Browser-Smoketest, mit `--shots ordner` auch mit Screenshots.
- `node scripts/loadtest.mjs` misst Taktzeit und Datenmenge je Client.

## Spielerfirmen (`firm.js`, `firmmodel.js`)

Schritt A der Spielerfirmen: Gründung, Startup-Phase, Börsengang über `ipo.js`, Vorstandssitzung je Quartal und die
Fairness-Regeln. `firmmodel.js` enthält nur Regeln und Zahlen (Hebel, Kosten, Wachstumsaufschläge, Prognose,
Glaubwürdigkeit) und hat keine Abhängigkeiten. `firm.js` (Klasse `Firms`, `g.firm`) hält den Zustand, rechnet den
Startup-Takt und bietet die Aktionen (`firmActions`) an.

- Ein Startup ist eine „Schattenaktie“: dieselbe Struktur wie eine notierte Aktie (`fundamentals.js`, `credit.js`),
  aber nicht in `g.stocks`. `g.firm.newDay()` (aus `day.js` nach `ipo.newDay`) rechnet ihre Quartale. Bei der Erstnotiz
  übergibt `ipo.#list` die Unternehmenszahlen (`fundForListing`) an `listStock`; danach ist die Firma eine normale Aktie
  mit `s.firm = <Firmen-ID>`.
- Wer `s.firm` sieht, behandelt die Aktie als Spielerfirma: `corporate.js` (keine Zufallsereignisse, Übernahme nur als
  Ziel), `merger.js` (nur als Ziel) und `spinoff.js` lassen sie aus, `agm.js` fragt `g.firm` nach Tagesordnung und Gewichten, `exchange.js` ruft `g.firm.checkOrder` (Insiderregel),
  `economy.js` meldet Zahlen und Dividenden an `g.firm`, `politics.js` trifft auch die Schattenaktien.
- Maßstab: Beteiligungswert = Anteile × Kurs (vor dem Börsengang Anteilswert je Aktie, `firmvalue.js`) ÷ `firmScale`. In `game.equity`
  zählt `g.firm.equityOf(pid)` = Wert minus Stand zum Saisonbeginn (`holder.base`, `rebase()` beim Saisonwechsel).
- Prognose: `fund.gbias` verschiebt nur den Konsens; das Ergebnis richtet sich nach der Wahrheit (`fundamentals.js`).
  `fund.credLog` ist der Glaubwürdigkeitsabschlag im inneren Wert. Der Ranglistenwert rechnet `gbias` heraus.

### Schritt B (`firmgov.js`, `firmbot.js`)

`firmgov.js` enthält die Abläufe von Schritt B als Funktionen mit `F` (der `Firms`-Instanz) als erstem Argument;
`firm.js` delegiert an sie und reicht über Brücken (`F.end`, `F.tell`, `F.logDecision`, `F.unitPrice`, `F.shiftBias`,
`F.capIncrease` …) nur die privaten Teile durch. Regeln und Zahlen stehen weiter in `firmmodel.js`.

| Thema | Umsetzung |
|---|---|
| Prognoseaufschlag | `fund.gbias` = Konsens ÷ Wahrheit − 1 setzt sich aus Prognose (`pf.guideB`) und Ad-hoc-Wirkung des Quartals (`pf.qAdj`) zusammen; `#setBias` rechnet beides zusammen, `afterReport` setzt beides zurück. `unitPrice` rechnet den Aufschlag aus dem Beteiligungswert heraus. |
| Ad-hoc-Meldungen | Nur Bausteine (`M.ADHOC`) und Größen (`M.ADHOC_SIZE`), kein Freitext. Wirkung = Größe × Vertrauen auf den Konsens, nie auf den Kurs. `G.onReport` prüft bei den Zahlen, ob die Meldungen gedeckt sind (`adhocCovered`); ungedeckte kosten Glaubwürdigkeit (`credPenalty`), mit Eigengeschäft im Fenster verhängt `G.supervise` ein Bußgeld der Börsenaufsicht. Insiderinformationen (`M.INSIDE`, `G.insiderDay`) verlangen eine Meldung, sonst ist das Handelsfenster zu. `fundamentals.js` gibt für `s.firm` keine automatische Gewinnwarnung aus. |
| Hauptversammlung | `agm.js` lässt Spielerfirmen zu; die Tagesordnung kommt aus `g.firm.agmItems` (Sonderdividende, Kapitalerhöhung, Split, Vergütung, Entlastung). `g.firm.agmWeights` gewichtet: Gründergruppe mit ihrem Anteil, bei Interessenkonflikt (Vergütung, Entlastung) stimmen die Gründer nicht mit. `g.firm.agmApply` setzt angenommene Punkte um; die Standardwirkungen aus `agm.js` entfallen (`it.firm`). |
| Lobby | `politics.lobby(p, id, dir)` trägt die Firma ins Lobbyregister ein (Kosten aus der Firmenkasse über `G.lobbyPay`, mit Skandalrisiko über `population.scandal`). Wirkung nur auf die eigene Aktie beim Inkrafttreten: `#enact` ruft `g.firm.lobbyEffect` (gedeckelt). An der Abstimmung ändert Lobbyarbeit nichts. |
| Übernahme, Fusion | `corporate.js #free` und `merger.js #busy` lassen Spielerfirmen nur als Ziel zu (`firmTakeovers`). Der Vorstand empfiehlt (`respond`), die Gründergruppe dient an oder nicht; `settleOffer`/`onTakeover` und `mergerVote`/`onDeal` beenden die Firma über `#close`. |
| Rückzug, Insolvenz, Spielleitung | Rückzug (`G.withdraw`, neuer Grund in `delist.js`) mit 10 % Aufschlag für den Streubesitz und 5 % Verfahrenskosten. `credit.default` liquidiert Spielerfirmen bei Note C immer. `adminClose` beendet auch notierte Firmen (Abfindung zum letzten Kurs). Alle Enden laufen über `Firms.#close(pf, reason, {pay, neutral, why})`. |
| Rangliste, Erfolge | `G.ranking` (Punkte aus `M.rankScore`), `G.seasonFame` beim Saisonwechsel in die Ruhmeshalle (`F.fame`). Erfolge `firm_listed`, `firm_dividend`, `firm_mid`, `firm_top` in `achievements.js` (Gruppe „Unternehmer“). |
| Analysten | `G.coverage` nach jeden Zahlen: Kursziele aus `M.analystView` (Fundamentaldaten, Glaubwürdigkeit, Rating). |
| Rivalen als Gründer | `firmbot.rivalDay` (aus `newDay`): gründet höchstens `firmRivalMax` Firmen (Chance `firmRivalChance` je Tag) und führt sie mit den Strategien aus `firmbot.STRATS` – dieselben Regeln nutzt `scripts/firmsim.mjs`. |
| Neuaufsetzen | `prehistory.carryFirms` übernimmt Firmen mit verschobenen Handelstagen und bewertet sie neu; mit `dissolveFirms` löst `dissolveAll` sie auf (Einlagen zurück). `afterRestart` schließt Firmen, deren Aktie fehlt. |

### Schritt C (`firmrules.js`, `firmops.js`, `firmmarket.js`)

`firmrules.js` enthält nur Regeln und Zahlen (Stufen, Krisen mit Optionen, Löhne, Regionen, Energiebedarf je Branche,
Terminpreise, Förderprogramme, Ausschreibungen, Anleihen, Partner, Marke). Maßeinheit ist der Quartalsgewinn `E` der Firma,
damit Entscheidungen für kleine und große Firmen gleich schwer wiegen. `firmops.js` (Projekte, Krisen, Personal, Standorte,
Energie und Absicherung, Marke, Investorentag) und `firmmarket.js` (Förderung, Ausschreibungen, Anleihen, Partner, Wettbewerb,
Aufsichtsrat, Finanzierung vor dem Börsengang) nehmen wie `firmgov.js` die `Firms`-Instanz als erstes Argument.

| Thema | Umsetzung |
|---|---|
| Wirkung | Alles läuft über `book` (Firmenkasse, über `credit.onPayout`/`onCapitalIncrease`), `level` (Gewinnniveau = Konsens) und `pf.cg` / `siteG` (Wachstum in `#growth`). Bei notierten Firmen umschließt `mut` die Änderung mit `economy.revalue`, außer während des eigenen Quartalsberichts (`F.inRep`). Kein direkter Kurseingriff. |
| Takt | `firmops.day` je Firma in `newDay` (Fristen, Krisenauslosung im Krisentakt `crisisPeriod` = höchstens 42 Handelstage, Investorentag, Projektstufen: `stageWindow`, `decideDue` am eigenen Entscheidungstag, `midReports` zur Halbzeit), `firmmarket.dayAll` (Ausschreibungen, Kupons, Fälligkeiten, Aufsichtsrat), `quarter` beider Module am Ende von `#afterReport` (Streik, Absicherungen, Förderauflagen, Staatsaufträge, Lieferverträge, Ausschüttung vor dem Börsengang). Bewerber und Abwerben laufen im Firmenmonat (`firmrules.monthKey`, ein Drittel Quartal). |
| Staat | Förderungen belasten den Haushalt (`gov.applyCost(…, 'subs')`), Streiks gehen als Impuls an `population.firmStrike`. Ausschreibungen sind öffentlich; Lobbyarbeit zur Branche führt mit 30 % zum Ausschluss durch die Vergabekammer. |
| Anleihen | Symbol `KÜRZEL-ANL`, Kurs aus `fixedDirty` plus Aufschlag der Note. Bestände zählen über `bondHolders`/`bondValue` in `equityOf`; Saisonende rechnet sie zum Geldkurs ab (`bondsSeasonEnd` in `closeSeasonAccounts`), ein Firmenende über `onClose` mit Erlösquote. |
| Partner und Kollusionsschutz | Joint Venture und Liefervertrag brauchen die Annahme der anderen Firma. Gleicher Anschluss (`sharedIp`, außer die Spielleitung hat den Anschluss freigegeben – `multiacct.js` `ipCleared`): abgelehnt und Befund `multiaccount` für die Spielleitung; Freunde/Clan: Lieferpreis nur zum Marktpreis. Lieferverträge nur zwischen verschiedenen Branchen, Volumen gedeckelt. |
| Aufsichtsrat | Die drei größten Mitspieler-Aktionäre über `firmBoardMinValue` (`boardMembers`). `boardGate` hält Großprojekt, Anleihe, Joint Venture und neuen Standort an, bis die Mehrheit entscheidet oder die Frist abläuft (`boardCheck`, dann `F.boardExec`). |
| Finanzierung vor dem Börsengang | `preDividend` setzt `pf.levers.payout` (senkt das Wachstum über `boostOf`), `quarterPreDiv` zahlt beim Bericht mit Gewinn anteilig an alle Inhaber (Steuer über `recordFill` `dividend`). `topUp` gibt neue Aktien zum Buchwert aus (depotneutral). Sperren: `pf.lastPreDiv`, `pf.lastTopUp`, `pf.topUps`. |
| Client | `public/js/firmctl.js`: Reiter und Kacheln in „Meine Firma“, öffentlicher Teil im Unternehmensreiter (`publicCtlHtml`), Anleihen-Dialog. Formulare haben feste IDs, damit `render()` während der Eingabe nicht neu zeichnet. |

### Tiefe (`firmdepth.js`, `firmbuy.js`, Regeln in `firmrules.js` Abschnitt 9)

`firmdepth.js` führt Produkte, Marktanteil, Schlüsselpersonen und Meilensteine, `firmbuy.js` den Kauf kleiner Firmen. Beide
nehmen die `Firms`-Instanz als erstes Argument und wirken nur über `firmops.book`/`level`/`mut`.

| Thema | Umsetzung |
|---|---|
| Produkte | `firmops.launch` ruft `D.launch` statt des früheren einmaligen Sprungs plus `pf.cg`: Das Produkt (`pf.products[]`, höchstens `PROD_MAX`) trägt seine Höchstwirkung `peak` (relativ zum Gewinnniveau) und die aktuelle Wirkung `cur`; `quarterProducts` führt `cur` mit jedem Bericht der Kurve `prodCurve(age, care)` nach (Faktor `(1+peak·w)/(1+cur)` auf das Niveau). Relaunch (`product`) bucht Kosten und verlängert die Reife. Alte Spielstände: `ensure` legt Produkte aus `projDone` („erfolgreich eingeführt“) mit der damaligen Wirkung an. |
| Marktanteil | `shareRows(sector)`: Jahresumsatz = Konsens × Aktien × 4 ÷ Marge (`margins.baseMargin`) für Computerfirmen, notierte Spielerfirmen und Startups (Schattenaktien); Spielerfirmen gewichtet mit `salesWeight` (Preisstrategie, Marke, Vertriebsleitung, Preiskampf). Verlauf `pf.shareHist` je Bericht. `firmmarket.competition` nutzt dieselbe Rechnung. |
| Schlüsselpersonen | `pf.keys[]` (Rolle, Stärke, Jahresgehalt `salEur` nach Umsatzklasse – Paket 5, `KEY_BANDS` – und daraus beim Einstellen `sal` als Anteil am Quartalsgewinn, Loyalität, Vorsitz `chair`). Einstellen: Antrittsgeld und Personalberater über `book`, Netto-Wirkung (Rolleneffekt minus Gehalt) über `level`, gespeichert als `applied` und beim Ausscheiden zurückgerechnet. Technik → `stageP(bonus)`, Finanzen → Kupon/Absicherungsgebühr (`keyCoupon`, `keyHedge`), Vertrieb → Markenziel und Absatzgewicht; alle mit der wirksamen Stärke `keyPow` (Stärke × Schwerpunkt). Bewerber: `firmdepth.makeCands` (je Rolle `firmKeyCands`, fester Zufall je Firma und Monat, `pf.cands = {r, v: 2, n, list}`; alte Listen ohne `v` werden mit `keepOld` übernommen), Schwerpunkte `KEY_TRAITS`, Wechselbereitschaft `KEY_WB` (verdeckt bis `op: 'talk'`), Loyalitätsverschiebung `loyB`, Krisenfaktor `keyCrisis`. Antrittsgeld und Gespräch laufen über `firmplay.gate/spend/charge` (Posten `personal`). Abwerben: Frist `KEY_POACH.days`, Ablöse ≤ gezahltes Antrittsgeld (Firma zu Firma), gleicher Anschluss → Befund `multiaccount`. Computerfirmen werben quartalsweise nach Loyalität ab. |
| Meilensteine | `checkMiles` (täglich und nach jedem Bericht) setzt `pf.miles[id]`, meldet über `F.tell`, Chronik und Entscheidungsprotokoll; `firmgov.ranking` addiert `milePoints` (≤ 25) über `firmmodel.rankScore`. Der Client feiert neue Meilensteine einmal (`localStorage` je Firma). |
| Firmenkauf | Startup: `pf.buy` (Käufer) und `q.buyIn` (Ziel) → Annahme → Prüffrist `firmBuyReviewDays` → `execStartup` (Zusammenlegung, `F.end(q, 'uebernahme', {pay})`). Computerfirma: Angebot in `corporate.offers` mit `firmBuy`; `corporate.#settleOffer` fragt `firm.buySettle` (Finanzierung, Annahmechance) und ruft bei Erfolg `firm.buyDone` (Zusammenlegung, dann `delist` zum Angebotspreis). `integrate`: Kaufpreis über `credit.onAcquisition`, Bilanz und Gewinn des Ziels, danach Wert der Käuferin = vorher + fairer Wert − Kaufpreis (Korrektur über `level`), Integrationskosten, Synergien über `pf.integ` in zwei Quartalen; Standorte, Produkte und freie Schlüsselstellen gehen über. |
| Takt | `D.quarter`/`BUY.quarter` am Ende von `#afterReport`, `D.dayAll`/`BUY.dayAll` in `newDay`, `onClose` in `#close`, `shiftDays` beim Neuaufsetzen. |
| Client | `public/js/firmdepth.js`: Reiter „Produkte“ (Produkte, Marktanteil mit `charts.lineChart`) und „Zukäufe“, Karte Schlüsselpersonen im Reiter „Personal & Standorte“, Marktanteil im Reiter „Marke“, Kacheln und Meilensteine auf der Übersicht, öffentlicher Teil im Porträt (`firmDepthSecHtml`). Andockstellen in `firmctl.js` (`TABS`, `tabHtml`, `tilesHtml`) und `firm.js` (`render`). |
| Rivalen und Simulation | `firmbot.js` (`STRATS_C`) führt Rivalen-Firmen und die Strategien der Simulation, auch die Missbrauchsversuche. Kaufangebote an eine Rivalen-Firma nimmt sie erst ab ihrem Mindestaufschlag `askPremium` an (10–50 % über dem fairen Wert: mehr bei Wachstum, Produkten und weit fortgeschrittenen Projekten, weniger bei Verlust oder schwacher Bonität, plus fester Eigenart je Firma). Bewerber und Abwerben im Firmenmonat (`firmrules.monthKey`). |

Prüfen: `src/firm.test.js`, `src/firmgov.test.js`, `src/firmctl.test.js` und die Mehrjahres-Simulation `node scripts/firmsim.mjs` (Ergebnisse in `docs/BALANCING.md`).

### Überblick und Kommunikation (`firminfo.js`, `public/js/firminfo.js`)

Terminkalender „Als Nächstes“, Gründer-Coach, Zwischenstand, Gewinnbrücke und Pressemitteilungen. Andockpunkte: `firmops.mut`
und die `C.mut`-Aufrufe in `firmmarket.js` geben eine Ursache mit (`why`), `firm.js` ruft `reportStart`/`reportEnd` in
`#afterReport`, `day` in `newDay` und hängt `view`/`publicView` an Firmenansicht und `publicInfo`.

| Thema | Umsetzung |
|---|---|
| Gewinnbrücke | `track` misst je `mut` die Buchung (`pf.ctlBook.real`) und die Änderung des erwarteten Gewinns (Konsens ohne `gbias` × Aktien) und schreibt sie der Ursache gut. Buchungen zählen zum Quartal, dessen Bericht sie abschließt; Niveauänderungen zum nächsten Bericht. `computeBridge` stellt Grundgeschäft als Rest der operativen Veränderung dar und legt Rundung auf „Sonstiges/Rundung“, damit die Summe exakt stimmt. Öffentlich nur zwei Teile (`bridgePublic`). |
| Zwischenstand | `snapshot` etwa nach jedem Drittel des Quartals (`pf.monthly`, zwölf Einträge) aus bekanntem Konsens bzw. eigener Prognose und `pf.proj` – keine zusätzlichen Insiderinfos. |
| Termine und Benachrichtigung | `calendar` sammelt Fristen aus `ctl`, Förderung, Absicherungen, Anleihen, Hauptversammlung und Handelsfenster; `day` schickt einmalig `firmdue` (Merker `pf.dueSent`), `registerTodo('firmdue')` speist „Mein Tag“. |
| Coach | Feste Regeln (`coach`) mit Stufen `warn`/`hint`/`good` und `explain` aus den eigenen Zahlen; die KI formuliert höchstens den Satz (`firmai.coach`). |
| Pressemitteilungen | `press` prüft mit `checkFirmText` und `DESC_FIGURE_RE`, Abstand `firmPressDays`, `g.addNews(…, false)` mit `sentiment: 0` (Nachrichten-ID `pm-…`, daher keine KI-Auswertung) und Chronik `kind: 'press'`. Moderation über `pressAdmin` (löschen samt Nachricht und Chronik, Meldungen verwerfen, Firma sperren). |
| Client | `public/js/firminfo.js`: Kacheln auf der Übersicht, Reiter „Berichte“ (SVG-Wasserfall), Formular im Reiter „Marke“ (feste IDs `#firmPressForm`, `#fprTitle`, `#fprText`), öffentlicher Teil im Unternehmensreiter; Admin-Kachel in `admincontrol.js`. |

Prüfen: `src/firminfo.test.js`.

### Ansicht „Meine Firma“: Cockpit und Bereiche (`public/js/firm.js`, `firmfmt.js`, `firmleague.js`)

| Thema | Umsetzung |
|---|---|
| Aufbau | Klebender Firmenkopf (`#firmTop`) mit Bereichsleiste (`firmctl.AREAS`, Unterbereiche `SUBS.geschaeft`, alte Reiter-Schlüssel als `ALIAS`). Die Namenszeile rollt mit weg, im Cockpit steht der Name auf dem Kopfbild. Übersicht = Cockpit (`firmcockpit.js`): `heroHtml` (Bild des Firmensitzes aus `karte.hqFigHtml({hero})` mit vier Kennzahlen), `decideHtml` („Jetzt entscheiden“), `flowHtml` (Satz, Umsatz und Ergebnis je Quartal), Quartalsleiste (`firmloop.loopHtml`), `recentHtml`/`nextHtml` aus `info.recent`/`info.cal`, Kacheln eingeklappt. |
| Entscheidungen | `firmchoice.js`: ein Baustein `choiceHtml` (Karten mit Chance, Ertrag, Kosten, Risiko; Empfehlung, höchste Chance und höchster Ertrag vorn, Rest aufklappbar) für Vorstandsanlass, Anfragen, Einkauf, Logistik, Großkunden, Krise, Bank, Liquidität und Projektstufen; je Quelle ein Umsetzer (`anlassChoice`, `scChoice` …), die Klicks laufen über die bisherigen `data-act`. `decisions(f)` reiht alle offenen Entscheidungen nach Dringlichkeit. Eine Empfehlung zeigt der Baustein nur, wenn der Server eine nennt (`rec`). |
| Übriges | Rangliste und Firmenliste liegen in Aufgaben & Ligen → „Unternehmer“ (`firmleague.js`). |
| Seiten | Hinter dem Cockpit zwölf Seiten (`firmareas.SUBS`), gebaut in `firmpages.js` (`pageHtml(pfad, f, v, C)`): Kopf `firmfold.lead` (Satz mit Zahl, Diagramm, eine Aktion), offene Entscheidung, `dueGroup` („Jetzt zu tun“, alles mit Frist), dann Gruppen von Klappen (`fold(schluessel, karte, {st, alert})`, Sprungziel `fsec-<schluessel>`). Die Kartenmodule liefern nur Inhalt. Alte Adressen stehen in `ALIAS` und nennen Seite und Abschnitt (`geld` → `finanzen/kasse`, `strategie/tarif` → `personal/belegschaft#tarif`); `jumpAnchor` klappt den Abschnitt auf (`util.openTo`) und rollt hin, beim ersten Laden erst, wenn die Firma da ist. Ältere Abschnitte dieses Dokuments nennen noch die damaligen Reiter. |
| Adresse | `goArea` schreibt `#gruender/<bereich>` per `pushState`; `app.js` liest den Bereich beim Start und bei `popstate`, `pwacore.navTarget`, `inbox`, `today` und `webpush.pushUrl` geben ihn weiter. |
| Neuzeichnen | `patch(el, html, {morph: true})` mit stabilen Karten-IDs (`firmfmt.card(id, …)`); getippte Werte bleiben stehen. Formulare mit `data-draft` sichern Eingaben in `sessionStorage` (`wibo.firmDraft.<id>`), `formDone` löscht den Entwurf nach Erfolg. |
| Laden | Eine Anfrage gleichzeitig (`load`), schlank mit `rev`; Kataloge einmal über `firmCatalog`. Anstoß durch den Push `firmRev` (Server `Firms.pushRev` nach `newDay`), eine neue oberste Posteingangsmeldung oder höchstens alle 60 s als Rückfall – nicht mehr bei jeder Posteingangsänderung. |
| Zahlen | `firmfmt.js`: `mio` (Firmenmaßstab, Mio./Tsd. €), `dep` (Depot-€), `help` („?“ zum Aufklappen). Server: `quarterOp` und `freezeQuarters` schreiben operativen Gewinn und Sondereffekte je Quartal fest (`q.op`, `q.sp`), damit spätere Kapitalmaßnahmen alte Quartale nicht verändern; `cashNote` merkt Buchungen für den Geldfluss der Kasse (`cashFlowEnd`, Rest = Verschuldungsziel). |
| Aktionen | Tabellen `CLICK`/`SUBMIT` in `firm.js`; Rückfragen nennen Betrag und Folge, Knöpfe sagen, was passiert („Projekt abbrechen“ / „Weiterlaufen lassen“). |

Prüfen: `src/firmux.test.js`.

### Spieltiefe: Quartal, Budget, Note, Kapitalmarkt (`firmplay.js`, `public/js/firmloop.js`, `public/js/firmpub.js`)

`firmplay.js` bündelt die Spielschleife eines Quartals. Wie die übrigen Firmen-Module bekommt jede Funktion `F` (die
`Firms`-Instanz) als erstes Argument; Beträge stehen in Quartalsgewinnen `E = firmops.qE(s)`.

| Thema | Umsetzung |
|---|---|
| Budget-Rahmen | `budgetLimit({E, cash, invest})` = (E + min(E, 1 % der Kasse)) × Faktor des Hebels „Investieren“ (`BUDGET.invest`: 0,6 / 1 / 1,5), bei Verlust 0. `budget(F, pf, s)` legt `pf.budget = {q, from, limit, used, over, fee, items}` je Quartal an (Wechsel bei `pf.reports`, das alte Quartal bleibt als `pf.budgetPrev`); `rebudget` nach `decide`. |
| Ausgaben | `gate(F, pf, s, real, {over})` prüft vor der Aktion (Fehler „Quartalsbudget reicht nicht …“ ohne `over`), `spend(…, kind)` bucht (`projekte`, `standorte`, `marke`, `preiskampf`, `produkte`), `charge` zieht den Aufschlag (`BUDGET.overFee` 25 % auf den überzogenen Teil, Brückenposten `zinsen`), kostet notiert 2 Punkte Ansehen und schreibt einen öffentlichen Beschluss (`kind: 'budget'`). Andockstellen: `firmops` (Projektstart, Stufen, Beschleunigen, Standort, Werbung je Quartal), `firmmarket` (Preiskampf), `firmdepth` (Produktpflege). Laufende Kosten (Projektstufen, Werbung) zählen, sperren aber nie. |
| Quartalsnote | `quarterGrade(facts)` ist eine reine Regel (Punkte → A … D, Gründe nach Gewicht). `reportEnd` (aus `Firms.#afterReport` nach `firminfo.reportEnd`) sammelt die Ereignisse seit `pf.qFrom` (Überraschung, operatives Ergebnis aus der Brücke, Krisen, Projekte, Ad-hoc, Aufsicht, Budget), schreibt `pf.grades` (8) und `pf.gradeSum`, bei notierten Firmen `pf.credHist` (12). Die Meldung „Quartalszahlen“ nennt die Note. |
| Glaubwürdigkeit | `credScore(trust, credLog)` 0–100 aus den bestehenden Feldern (`firmmodel.updateCredibility`), Verlauf je Bericht in `pf.credHist`. |
| Spielschleife | `cycle` leitet die Phase aus dem Spielstand ab (Vorstandssitzung offen → „Bilanz“ am Berichtstag bzw. „Vorstandssitzung“; danach „Initiativen“ bis zum ersten Zwischenstand, dann „Zwischenstand“) und legt Marken auf dieselbe Zeitachse: Projektstufen (`stageEnd`), Krisenfrist, Hauptversammlung (`agmDue`), Zwischenstände. |
| Erste Schritte | `steps` (bis zum dritten Bericht, dann `null`): sieben Haken aus dem Spielstand, je mit kurzem Warum und Bereich. |
| Ansichten | `view` → `firmView.firm.play {cycle, budget, steps, grades, cred}` (nur eigene Firma). `publicView` → `firmInfo.play {grades, cred}` (Note mit drei Gründen, Glaubwürdigkeit nur notiert). `Firms.#publicHead` liefert `firmInfo.head` (Stammdaten; Startups nur Umsatz je Quartal und Eigenkapital, notiert zusätzlich Kurs, Börsenwert, operatives Ergebnis, EPS, Überraschung). Budget, Kasse, Insider, Hochrechnung, Spielschleife und erste Schritte bleiben intern (Test `firmplay.test.js`). |
| Rangliste | `Firms.#govPublic` ergänzt `rank.of`, `rank.gap` (Punkte bis zum Platz davor) und `rank.ahead`. |
| Client | `public/js/firmloop.js`: Karten `#firmLoop` (Phasenleiste und Zeitachse), `#firmBudget` (Balken, Posten), `#firmSteps`, `#firmGrade` und die Hebel-Vorschau `#ffLever` in Schritt 2 der Gründung. `firm.js`: Bereich „Kapitalmarkt“ (nur notiert: `#firmMarketGlance`, `#firmCred`, Ad-hoc, Eigengeschäfte, Hauptversammlung, Analysten), `run` fragt bei „Quartalsbudget reicht nicht“ nach und wiederholt die Aktion mit `{over: true}`; Bestätigungen nennen, was verbucht wurde und was im Budget frei bleibt. `public/js/firmpub.js`: öffentliche Ansicht (`firmPubHtml`) in der Unternehmensansicht (`trade.js firmHtml`) und als Dialog (`openFirmPub`, `data-act="firmPub"`) aus Rangliste und Teaser. Meilensteine feiert `firmdepth.celebrateMiles` als Hinweis mit leichtem Funkenregen (ohne Bewegung bei `prefers-reduced-motion`). |
| Simulation | `firmbot.js` Strategie `budgetbrecher` (alles gleichzeitig, immer mit `over`), `scripts/firmsim.mjs` Block „Budget und Quartalsnote je Firma“. |

Prüfen: `src/firmplay.test.js`.

### Paket 1: Patente, Großkunden, Aktionärsanträge, Telefonkonferenz (`firmpaket1.js`, `public/js/firmpaket1.js`)

`firmpaket1.js` ist die Nabe für vier Module. Jedes bekommt wie die übrigen Firmenmodule `F` als erstes Argument:

- `firmip.js`: Patente, Lizenzen, Verkauf, Patentstreit.
- `firmclients.js`: Großkunden.
- `firmactivist.js`: Aktionärsanträge.
- `firmcall.js`: Telefonkonferenz.

Gespeichert wird am Firmenzustand: `pf.ip`, `pf.clients`, `pf.act`, `pf.call` und `pf.p1risk`. Der Diagnose-Export deckt
diese Felder über `meta:firm` ab; `diagsections.js` registriert dazu `firmenPaket1`.

| Andockstelle | Aufruf |
|---|---|
| `firm.js newDay` | `P1.dayAll`: Fristen, Erteilung, Urteile, Haltefristen, Stichtag, Standardantworten, Abschlag nach `stock.fund.credLog` |
| `firm.js #afterReport` | `P1.quarter` nach `P.reportEnd`: Gebühren, Laufzeiten, Kunden, neue Fragen, Auflösung des alten Gesprächs |
| `firm.js onEarnings` | `P1.coverage` nach den Analysten: Hinweise zu Klumpenrisiko und Streuung |
| `firm.js #shiftDays`, `#close` | `P1.shiftDays`, `P1.onClose`: Lizenzen enden, Klagen werden eingestellt |
| `firm.js agmItems/agmWeights/agmApply/agmPlan` | Aktionärsanträge auf der Tagesordnung; Stimmen zum Stichtag (`fw.record`); Konfliktanträge (`it.against`) |
| `agm.js #close` | Gewichte vor der Zählung, Bestand zum Stichtag deckelt die Spielerstimmen |
| `firmplay.js gate` | Einschränkung nach Misstrauen (`pf.act.restrict`) |
| `firmbot.js` | `P1.bot` für Rivalen; Strategien `patentklaeger`, `kundenpfleger`, `ausweicher` (`scripts/firmsim.mjs`) |
| `mktai.js firmCall` | Protokoll als Marktdokument (alle Teile fest, kein KI-Kurs) |
| `firmai.js extend/ask` | Patentnamen (`firmAiPatent`) und Fragen (`firmAiCall`), mit Vorlage als Rückfall |

Die Aktionen laufen über `firmActions`: `firmPatent`, `firmClient`, `firmActivist`, `firmActStatement`, `firmCallAnswer`.

Ansichten:

- `firmView.firm.p1`: eigene Firma, mit Angeboten, Verlängerungen, Fragen und Prognosen.
- `firmInfo.p1`: öffentliche Ansicht. Kundenverluste bleiben verborgen, solange sie Insiderinformation sind. Antragsrecht
  und Begründung gelten für den Betrachter.

Client: `public/js/firmpaket1.js` mit den Bereichen „Geschäft → Patente/Großkunden“, den Karten „Telefonkonferenz“ und
„Aktionärsanträge“ unter „Kapitalmarkt“ und dem öffentlichen Teil in `firmpub.js`.

Prüfen: `src/firmpaket1.test.js`.

### Strategie: Verantwortung, Töchter, Ausland, Tarif (`firmplus.js` und Teilmodule, `public/js/firmplus.js`)

`firmplus.js` ist der einzige Einhängepunkt für `firm.js` und die übrigen Firmen-Module; die Regeln stehen in vier
Teilmodulen, gemeinsame Helfer (Budget-Posten, Ausgabe über `firmplay.gate/spend/charge`, fester Zufall) in
`firmstrat.js`. Alle Wirkungen laufen über `firmops.book` (Kasse), `firmops.level` (Gewinnniveau) und `firmops.mut` –
nie direkt auf den Kurs. Beträge in Quartalsgewinnen `E`; Ausgaben ziehen aus dem Quartalsbudget (Posten
`verantwortung`, `ausland`, `toechter`, lazy in `P.BUDGET_KINDS` eingetragen, damit Ringimporte keine TDZ treffen).

| Modul | Zustand | Kern |
|---|---|---|
| `firmesg.js` Verantwortungs-Rating | `pf.esg {score, green, pen, cred, hist, pay, claim, …}`, `F.plus.green {hold, log}` | Ziel = 50 + Energie + Belegschaft + Strafpunkte; Annäherung je Bericht mit `firmEsgSpeed`. Umbau → `pay` (Gewinnniveau nach `payQ` Quartalen). Bericht offensiv → `claim`; Aufdeckung bei Krise/Prüfung. Boykott über `pf.tmpF` und `pop.scandal(…, 'Boykott')`. Grünfonds über `startInstitutional` (Orderbuch, Deckel `firmEsgFundCap`). Neue Krisen `R.CRISES.umwelt/unfall`. Wirkung auf Förderung (`firmmarket` über `subsidyK`) und Bewerber (`firmdepth.cands` über `adjustCands`). |
| `firmsubs.js` Töchter | `pf.subs[] {share, status, budgetPct, pay, listed}`, `pf.subsLog` | Kauf mit `asSub` (`firmbuy.integrate`) → `adopt`: Anteil = E der Tochter / E Konzern, übrige Segmente skaliert. Segmente summieren sich exakt zum Konzern (`segments`). Ausstieg: `sell` (Kasse +, Niveau −Anteil), `spinoff` (`spinoff.announce` mit `noFair`, danach `onSpinoff`: Gründergruppe bekommt Tochteraktien ins Depot), `carve` (`ipo.announce` mit `terms` und `carve`; `carveFund` skaliert den Fonds, `onCarveListed` zieht den Minderheitenanteil ab), `sellstake` (min(Kurs, innerer Wert) × 0,97). |
| `firmabroad.js` Ausland | `pf.abroad {markets, left, log, enterQ}`, `F.plus.fx {rate, hist}`, `F.plus.tariffs` | Vier fiktive Nachbarländer (`COUNTRIES`). Wechselkurse als Ornstein-Uhlenbeck-Prozess mit eigenem, je Handelstag festem Zufall (`seeded('ausland:<Tag>')`, zieht nichts aus `Math.random` – Vorher-Nachher-Tests bleiben gleich). Eintritt → Anlauf über drei Berichte (Niveau-Stufen), Wechselkurs-Ergebnis je Bericht (außer abgesichert), Zölle senken die Wirkung. |
| `firmlabor.js` Tarifrunde | `pf.labor {next, round, trust, turnover, hist, last, strikes}` | Einmal im Jahr (`next`), Forderung aus Inflation, Bevölkerungsstimmung (Beschäftigte), Gewinntrend, Betriebsstimmung. Abschluss → `level` (nur der Teil über der Inflation). Streik: `gbias` und Insider-Eintrag `lieferproblem` (Ad-hoc-Pflicht ab `firmLaborAdhoc`), Projektverzug über `pf.fx`. Ersetzt die alte Tarifkrise (`firmops` öffnet sie nur noch mit `firmLabor: false`). |
| `firmlabor.js` Personalplan (Paket 5) | `pf.hr {plan, train, planR, trainR, trainPaid, mb, log}` | Personalplan schlank/Bedarf/Puffer (`HR_PLAN`): Lohnwirkung über `level` (Ursache `personal`), Abfindung bzw. Einarbeitung über `book`, Stimmung und Fluktuation; Weiterbildung (`HR_TRAIN`) als laufender Posten je Quartal, wirkt auf Fluktuation, Stimmung und `stageP`. Mitbestimmung `mbOf(N)` aus dem Hauptbuch. |
| `firmgov.js` Aufsichtsrat, Geschäftsordnung (Paket 5) | `pf.ar {eur, paid, since, migr, mb}`, `pf.go {krise, anlass, projekt, tarif}`, `pf.goLog` | Drei Mitglieder der Firma ab der Gründung (feste Namen je Firma), Vergütung `AR_PAY` als Abschlag aufs Gewinnniveau; menschliche Aktionäre übernehmen Sitze (`firmmarket.boardMembers`), Belegschaft ab 500/2.000 Beschäftigten. Geschäftsordnung: Vorgabe bei verpasster Frist in `firmops.settleCrisis`, Projektstufen, `firmanlass.settle`, Tarifrunde; Einträge mit `go: true` zählen nicht in der Quartalsnote. Hauptversammlung einmal je Geschäftsjahr (`pf.agmFy`, `firm.agmReady`). |
| `firmgrowth.js` Wachstum über Saisons | `pf.growth {tier, since, long, done, k, g, cand, focus, themeK}`, `F.plus.growth {theme, next, reviews}` | Langzeitprojekte (Fortschritt je Bericht, Verzögerung mit `seeded`, Wirkung erst in `onSeason` vor `rebase`), Stufen nach Umsatz/Wert/Dauer, Indexüberprüfung zum Saisonwechsel (`swapW10`: Basis verkettet wie `indices.onDelist`, ETFs über `etfs.onDelist` umgeschichtet, Nachkauf als `startInstitutional`), Saisonthema (Ankündigung im Tagestakt, `macro.sectorMood` bis Deckel, Rückenwind `level`). Einhängepunkte: `firm.js` (Tag, Quartal, `onSeason`, `#growth`, Ansichten, `firmGrowth`), `firmops.js` (Projektplatz, `ctl.long`), `firmabroad.grant`, `game/views.js` (Kopfzeile, Termine). |

Einhängepunkte (alle mit „[Paket Strategie]“ markiert): `firm.js` (Schnappschuss `plus`, `shiftDays`, Tag, Quartal,
Schließen, Ansichten, Aktionen `firmEsg/firmAbroad/firmSubs/firmLabor`, Brücken für `spinoff.js`/`ipo.js`),
`firmbuy.js` (`asSub`), `firmops.js` (alte Tarifkrise), `firmmarket.js` (Förderfaktor), `firmdepth.js`
(Bewerberliste), `population.js` (`scandal`-Titel), `spinoff.js`/`ipo.js` (Brücken), `firminfo.js` (Kalender,
Entscheidungen, Gewinnbrücke, Bereiche `strategie/*`), `firmai.js` (Gewerkschaft, Zeitungsarten), `firmbot.js`
(Strategien `gruenbauer`, `greenwash`, `auslandzocker`, `holding`, `tarifhart`; alle Bots nutzen die Funktionen
zurückhaltend), `settings.js` (Gruppe „Spielerfirmen: Strategie“). Diagnose: alles liegt im Firmen-Schnappschuss
(`pf.*` und `F.plus`) und ist damit über den Bereich `meta:firm` abgedeckt. Alte Spielstände: `ensure` legt fehlende
Felder an (Rating startet beim Ziel, Tarifrunde verteilt über das nächste Jahr).

Client: `public/js/firmplus.js` – Bereich „Strategie“ in Meine Firma (Unterreiter Verantwortung, Tarifrunde, Ausland,
Töchter), Kacheln im Cockpit, Abschnitt „Verantwortung und Strategie“ im öffentlichen Porträt (`firmpub.js`),
Kästchen „als Tochter führen“ im Kaufformular (`firmdepth.js`). Prüfen: `src/firmplus.test.js`.

### Projekt-Zeitleiste und KI-Texte (`firmops.timeline`, `firmai.js`)

`firmops.timeline` rechnet die Zeitleiste eines Projekts nur aus vorhandenen Daten: `project.stageStart` und
`project.stageEnd` (Zeitfenster der laufenden Stufe; ältere Stände migriert `ensure`). Nur `firmops.stageWindow` setzt
`stageEnd`: seit 0.88 eine eigene Laufzeit je Stufe (`endBy: 'tage'`, `firmrules.stageDays` aus Umfang, Budget, Branche und
Zufall); beim fremd geführten Joint Venture das Fenster des Partners (`syncJv`), bei älteren Ständen (`endBy: 'bericht'`) der
angekündigte Berichtstag, danach eigene Laufzeiten. Entschieden wird täglich in `decideDue` (die Gewinnwirkung kommt
weiter verzögert über die Zahlen); Zeitleiste und Kalender (`firminfo.calendar`) lesen die Felder. Dazu kommen `project.paid[stufe]` (bezahlte Kosten je Stufe) und die Stufenchancen aus `firmrules.js`.
Der erwartete Markteintritt ist der Entscheidungstag der letzten Stufe (laufende Stufe plus mittlere Laufzeiten der offenen). Abgeschlossene Projekte (`projDone`) behalten
Stufe und Produkt-ID.

`firmai.js` bündelt alle KI-Texte der Spielerfirmen. Jeder Punkt hat einen eigenen Zweck im `LlmHub` (Stundenlimit
`firmAiPerHour`), eine Vorlage als Rückfall und speichert das Ergebnis am Zustand; die Anfrage läuft asynchron
(`order`: keine doppelten Anfragen, nach einem Fehlschlag 30 Minuten Pause je Text). `validate` verwirft Texte mit Zahlen,
die nicht in den übergebenen Fakten stehen (`newNumber`), und mit echten Marken oder Anlageempfehlungen. Kein KI-Text wirkt
auf Kurs, Konsens oder Spielwerte; Artikel der Börsenzeitung haben `sentiment: 0` und laufen über `g.addNews(…, false)`.

| Punkt | Zweck | Andockpunkt | Ergebnis |
|---|---|---|---|
| Vorstandsbrief | `firmbrief` | `firminfo.reportEnd` | `bridge[].letter`, öffentlich `pubLetter` nur aus der groben Brücke |
| Gründer-Coach | `firmcoach` | `firminfo.view` | `coach[].ai`, Cache `pf.coachAi` (Schlüssel aus Hinweis und Inhalt) |
| Börsenzeitung | `firmzeitung` | Zukauf, Meilenstein, Abwerbung, Börsengang, Pressemitteilung | Nachricht `firmz-…` mit `press` |
| Investorentag | `firmantwort` | `firmops.holdIday` | `questions[].auto` für unbeantwortete Fragen |
| Lebensläufe | `firmlebenslauf` | `firmdepth.cands` | `cands[].cv`, ein Aufruf je Liste (`Name: Werdegang`, `firmai.splitCvs`), wird an die Schlüsselperson weitergegeben |
| Krisenlage | `firmkrise` | `firmops.openCrisis` | `crisis.story` |
| Produktname | `firmproduktname` | `firmdepth.launch` | `product.name/desc`; Umbenennen über `firmProduct rename` |
| Vorprüfung Presse | `firmpressecheck` | `firminfo.press` | `press.ai` als Hinweis in der Moderation, nie Sperre |

Ohne Modell oder bei abgeschaltetem Punkt (Gruppe „Spielerfirmen: KI-Texte“) bleibt die Vorlage. Prüfen: `src/firmai.test.js`.

Projektnamen vergibt `firmops.projectNameFor` innerhalb der Firma eindeutig (bei Joint Ventures in beiden Firmen);
`firmai.nameTaken` prüft auch KI-Produktnamen und das Umbenennen.

Gehälter (`firmdepth.payView`, `candMoney`): Gehalt je Quartal = Gehaltsanteil × Gewinnniveau (`qE`), im Quartalstakt
(`quarterKeys`) als `paidSal` mitgeschrieben; Bewerber netto = Wirkung aufs Gewinnniveau minus Gehalt, genau wie `addKey`
bucht. Die Belegschaft hat keine eigene Lohnsumme im Modell; gezeigt wird die Wirkung des Lohnniveaus gegenüber Tarif.
Prüfen: `src/firm.test.js`, `src/firmgov.test.js` und die Mehrjahres-Simulation `node scripts/firmsim.mjs` (Ergebnisse in `docs/BALANCING.md`).

## Eigene Bilder (`images.js`, `routes/images.js`, `public/js/imgupload.js`)

Spieler laden ein Profilbild hoch, Gründer ein Firmenlogo. Der Browser schneidet zu und kodiert neu (`imgupload.js`), der
Server prüft die Datei selbst (`inspectImage`) und speichert sie in der Tabelle `images` (mit den Bytes, also in jeder
Sicherung). Ausgeliefert wird nur über `/img/<sha256>.<endung>`.

- Anzeige: `avatar()` (`avatar.js`) und `logo()`/`markSvg()` (`logos.js`) sehen zuerst in die Zuordnung, die der Server mit
  `hello.imgs` bzw. dem Rundruf `imgs` schickt (`setAvatarImages`, `setLogoImages`); fehlt ein Eintrag, bleibt es beim
  erzeugten Bild. Neue Stellen mit Avataren oder Logos nutzen deshalb immer diese beiden Funktionen.
- Firmenlogos hängen an der Firma (`target` = Firmen-ID), nicht am Spieler. `firm.js` (Client) bindet nur drei Bausteine aus
  `imgupload.js` ein (`foundLogoHtml`, `uploadFoundLogo`, `firmLogoCtlHtml`).
- Moderation im Admin-Bereich „Moderation & Aufsicht“ → Karte „Bilder“ (`adminimg.js`). Datenexport und Kontolöschung
  (`privacy.js`) nehmen die Bilder mit; `images.cleanup()` räumt stündlich abgelehnte (nach 30 Tagen), verwaiste und
  Logos beendeter Firmen auf.
- Prüfen: `src/images.test.js`, `src/imgroutes.test.js`, Anzeige in `src/avatar.test.js`.

## Karriere über alle Saisons (`career.js`, `public/js/career.js`)

`Career` (`g.career`, in `persist.load` nach `g.exp` angelegt) hält Jahresmeister und den Saisonende-Hinweis; die Karriere
selbst liegt am Spieler (`p.career = {points, best, seasons[], adj[], yearWins[], bs0, style}`). Rivalen haben keine Karriere.

| Thema | Umsetzung |
|---|---|
| Punkte | `seasonPoints(x, careerWeights(cfg))` ist rein und testbar: Bausteine mit Begründung, Gewichte in Prozent, Deckel je Saison. `trophyOf` wählt die Trophäe. |
| Saisonende | `closeSeasonAccounts` ruft `g.career.seasonEnd(recaps, reviewRows)` nach `progress.seasonEnd` (Liga-Platz in der Gruppe steht dann in `rc.leaguePos/leagueN/tierIndex`), Saisonzielen und Rückblick-Snapshots, vor dem Zurücksetzen und vor `firm.onSeason` (Unternehmer-Rangliste der alten Saison). Battle-Siege der Saison = `battleStats.w − career.bs0.w`, Turniersiege aus `tour.hall`, Meilensteine aus `pf.miles[].season`. Die Snapshots bekommen `data.career` und werden erneut gespeichert. |
| Jahreswertung | `YEAR_SEASONS = 4`; nach Saison 4, 8, … `#yearEnd` → `hall`, `career.yearWins`, Meldung. |
| Migration | `migrateAll()` beim Laden: gespeicherte Rückblicke (`season_reviews`), sonst `p.recap`, übrige Saisons pauschal (Einträge mit `est`). |
| Saisonwechsel erklären | `dayClose` (aus `day.js`) schickt einmal je Saison den Hinweis `seasonChangeText`, „Mein Tag“ über `registerTodo('career')`; die Saisonende-Meldung nennt Karrierepunkte und ggf. „Deine Firma und deine Gründerbeteiligung bleiben“. |
| Kosmetik | Rahmen und Titel (`setStyle`), Rundruf `frames`; `avatar()` zeichnet den Rahmen (`setAvatarFrames`). |
| Abgrenzung | Level (`progress.js`, XP) = Aktivität und Freischaltungen; Karriererang = Leistung über Saisons, nur Kosmetik. |
| Client | `public/js/career.js`: Reiter „Karriere“ in Fortschritt, Ranglisten „Alle Saisons“/„Jahr“, Jahresmeister in der Ruhmeshalle, Abschnitt im Spielerprofil und im Saisonrückblick; Admin-Dialog „Karriere“ in `adminplayers.js`. |

Prüfen: `src/career.test.js`.

### Unternehmer-Liga und Vorkaufsvorsprung (`firmleague.js`)

`FirmLeague` (`g.firm.league`, Zustand in `meta:firm.league`): Ligapunkte je Saison in `firm.onSeason` (vor `rebase`, Platz in der
Unternehmer-Rangliste plus Meilensteine), nach Saison 4, 8, … Unternehmer des Jahres (`hall`, Laudatio über `llmhub` mit
`kiValidate`, Vorlage als Rückfall) und `career.grantEntrepreneur` → `p.career.entWins`, Rahmen/Titel `unternehmer` (nur Kosmetik).
Vorkaufsvorsprung: Depots (auch Aktien von Spielerfirmen) werden zum Saisonende ausgebucht, das Gründerregister bleibt. Deshalb
speichert `capture()` (aus `closeSeasonAccounts`, vor dem Zurücksetzen) nur den Anspruch `{pct, firm, sharesAt}`; `activate()` gibt
ihm in der neuen Saison eine Frist (`firmClaim*`), `reserved(sym)` sperrt das Ziel in `corporate.js`/`merger.js`, `bid` legt ein
gewöhnliches Übernahmeangebot (`corp.offers`, Abwicklung `firmgov.js`) mit niedrigem Mindestaufschlag an, `defend` bietet
Kapitalerhöhung und weißen Ritter. Prüfen: `src/firmleague.test.js`.

## Politik: KI-Texte (`polai.js`, `public/js/polai.js`)

`polai.js` (Instanz `g.pol.ai`, gespeichert in `pol.snapshot().ai`) bündelt die erzählenden Texte rund um Parlament und
Regierung nach dem Muster von `firmai.js`: je Punkt ein eigener Zweck im `LlmHub` (Stundenlimit `polAiPerHour`), eine
Einstellung zum Abschalten (Gruppe „Politik: KI-Texte“), sofort eine Vorlage aus den Spieldaten, das Modell ersetzt sie
später (`order`: keine doppelten Anfragen, 30 Minuten Pause nach einem Versuch). `textIssue` verwirft neue Zahlen
(`newNumber`), echte Parteien/Institutionen (`REAL_POL`), Marken und Orte (`STORY_*`), Anlageempfehlungen, Links und
Beleidigungen; die Namen der erfundenen Parteien sind erlaubt. Texte von Spielern stehen nur als Daten im Prompt.

| Punkt | Zweck | Andockpunkt | Ergebnis |
|---|---|---|---|
| 1 Vorlagen aus den Nachrichten | `polVorlage` | `Politics.noteNews` (nur ohne Katalog-Treffer, höchstens alle `polAiBillHours`) | `ai.drafts` → `Politics.#pick` (Quelle „Nachrichten“); Wirkung nur aus `BILL_TEMPLATES`, Stärke klein/mittel, je Branche ≤ 5 % (`validateDraft`, `draftBill`) |
| 2 Debatte | `stagePolitics` | `stage.js` / `stagepolitics.billDebate` | `e.debate{pro, contra, more[]}`, Meldung `deb-<id>` (`stageDebateNews`) |
| 3 Ausschussbericht | `polAusschuss` | `Politics.#committee` | `e.report{text, by, groups}` |
| 4 Wahlprogramme | `polProgramm` | `newDay` (je Saison), Aktion `partyProgram` | `ai.programs`, Vorschlag `ai.suggest` |
| 5 TV-Duell, Wahlkampf | `polWahlkampf` | `government.#tvDuel`, `weekendCampaign` | `ai.scenes`, Text der Wahlkampf-Meldung |
| 6 Koalition | `polKoalition` | `government.#formGovernment` | `coalition.talks{steps, contract}`, Meldungen `koal-…` |
| 7 Regierungserklärung, Misstrauensvotum | `stagePolitics` | `stage.js`, `government.#maybeNoConfidence` | `coalition.declaration`, `noConf.motion/reply` |
| 8 Wochenreportage | `popWeek` | `popvoice.weekReport` | `week.reportage` (`popReportage`) |
| 9 Proteste und Streiks | `popProtest` | `popvoice.protestText`, `population.js` (Zugeständnis, Streikende) | Anlass im Text, `event.outcome` |
| 10 Bürgerfragen | `polBuergerfrage` | `newDay` → `questionsDay`, Aktion `citizenAnswer` | `ai.questions`, `p.civic{pts, season}` |
| 11 Politische Lage | `polBriefing` | `views.briefing` | `briefing.polBrief` |
| 12 Enthüllungen | `polEnthuellung` | `firmgov.scandal`, `government.lobbyDonate` | Meldungen der Börsenzeitung (`sentiment: 0`) |

Alles, was zählt, bleibt nach Regel: Wirkung von Vorlagen, Abstimmungen, Umfragewirkung von Duell und Wahlkampf, Folgen
eines Skandals, Bürgernähe (`goodAnswer`, gedeckelt mit `polAiCivicMax`). Der Client zeigt die Texte in
`public/js/polai.js` (Gesetzgebung, Parteien & Wahl, Morgenbriefing). Prüfen: `src/polai.test.js`.

## Märkte: KI-Texte (`mktai.js`, `public/js/mktai.js`)

`mktai.js` (Instanz `g.mktai`, gespeichert im Meta-Stand unter `mktai`) formuliert Texte rund um Zentralbank, Computerfirmen,
Rohstoffe und Börsenaufsicht nach dem Muster von `polai.js`: je Punkt ein Zweck im `LlmHub` (Stundenlimit `mktAiPerHour`),
eine Einstellung (Gruppe „Märkte: KI-Texte“), sofort eine Vorlage aus den Spieldaten. Jeder Text ist ein **Dokument**
`{id, kind, day, title, symbol, newsId, parts[{who, text, fixed?}], by, meta}`; das Modell bekommt die Vorlage abschnittsweise
und liefert `{teile: [...]}` mit genau so vielen Texten (`checkParts`: Länge, `newNumber` gegen die Fakten, verboten sind
`STORY_*`, `ADVICE_RE`, `REAL_MKT` (echte Notenbanken, Börsen, Indizes, Kryptowährungen), `FORECAST_RE` (Kursprognosen, „Kursziel“),
Links). Feste Abschnitte (`fixed`, z. B. das Abstimmungsergebnis) gehen nicht ans Modell. Neue Meldungen haben `sentiment: 0`
und laufen über `addNews(n, false)`; vorhandene Meldungen bekommen nur den Verweis `n.mkt` (Volltext per Aktion `mktDoc`).

| Punkt | Zweck | Andockpunkt | Ergebnis |
|---|---|---|---|
| 1a Pressekonferenz | `mktZentralbank` | `economy.#decide` → `cbDecision` | Dokument `cb` (Erklärung, drei Fragen), Text der Meldung `cb-…` |
| 1b Protokoll | `mktProtokoll` | `newDay`, fällig nach `mktAiMinutesDays` (vor der nächsten Sitzung) | Dokument `minutes`, Meldung `cbmin-…`; Hinweis nur qualitativ in Richtung der öffentlichen Markterwartung (`cbExpect.mean`) |
| 2 Telefonkonferenz | `mktTelefonkonferenz` | `economy.#runFundamentals` → `earnings` | Dokument `call` an der Meldung `earn-…`; nur `wanted()` (Leitindex, zehn größte, Depot/Beobachtungsliste), höchstens `mktAiCallPerDay` |
| 3 Analystenkommentar | `mktAnalysten` | `economy.newDay` (nach `updateAnalysts`) → `analysts` | Dokument `analyst` (größte Hoch-/Abstufung, Kursziel als Regelwert in `meta.target`), höchstens `mktAiAnalystPerDay` |
| 4 Hauptversammlung | `mktHauptversammlung` | `agm.#close` → `agm` | Dokument `agm` an `hv-r-…`; Ergebnis fest; Spielerfirmen ausgenommen |
| 5 Konzernereignis | `mktKonzern` | `corporate.takeover`, `merger.announce`/Vollzug, `spinoff.announce`, `splits.announce` → `corpEvent` | Dokument `corp` (Pressemitteilung, Einordnung der Börsenzeitung) |
| 6 Rohstoff- und Energiebericht | `mktRohstoffe` | `newDay` (`#notePrices`, alle `mktAiCommodDays`) → `commodWeek` | Dokument `commod`, Meldung `rohbericht-…`; Schlusskurse, WiboCoin rund um die Uhr, Strom aus `energy.publicView()` |
| 7 Bescheid WiBaFin | `mktAufsicht` | `newDay` → `bafinDay` (neue `g.cases` seit `caseTs`) | Dokument `bafin` mit Aktenzeichen `WBF MA/IN <Saison>-<Nr>`, Meldung `wibafin-…`; Name nur bei Bußgeld, keine Einzelheiten der Geschäfte, Mehrfachkonten und Battles ausgenommen |

Nachts steht der Kurs (`offex.js`): Fällt eine Telefonkonferenz oder ein Konzernereignis in die handelsfreie Zeit, setzt
`nightNote` einen festen Hinweis (`meta.note`) mit stehendem Kurs und vorbörslicher Indikation – das Modell schreibt nichts über
Kurse. Client: `public/js/mktai.js` (Karten, Dialog „Ganzen Text lesen“, Reiter Konjunktur & Zinsen, Energie und Börsenaufsicht
unter Nachrichten, „Stimmen zur Aktie“ in der Unternehmensansicht, Wochenbericht bei Öl, Gas, Weizen und WiboCoin).
Prüfen: `src/mktai.test.js`.
## Kein Kurs ohne Handel (`offex.js`, `public/js/offex.js`)

Börsenwerte (alles außer Krypto, `s.allDay`) bekommen einen neuen Kurs (`s.last`) nur durch einen echten Abschluss:
fortlaufender Handel, Auktion oder Abend-/Wochenendhandel mit dem Market Maker. Ohne Handel bleibt er stehen.

| Thema | Umsetzung |
|---|---|
| Kurs | `exchange.#eveningTick` setzt `s.last` nicht mehr auf die Quote; `placeEvening` lässt den Abschlusspreis stehen und setzt `s.ah = {venue, ts}` (außerbörslich bis zur nächsten Eröffnung, gelöscht in `closeDay` und `ex.onOpen`). Die Quote (`eveningQuote`) ist `fair · e^(imp + eveImp)`, also derselbe Kurs, den die Eröffnungsauktion ohne Orders hätte. |
| Indikation | `indication(g, s)`: bei `phase` `closed`/`preopen` die Mitte des Market Makers (Abend: Quote, sonst `fair · e^imp`), `change` gegenüber `s.last`. Ticker `ind`, Index `marketView.index.ind` (`indexIndication`), Briefing `index.ind` und `indMoves`, Morgenmail, MCP `get_quote`/Marktüberblick. Nachrichten der handelsfreien Zeit wirken über `economy.#closedNews` gedämpft und gedeckelt auf den fairen Wert, also auf die Indikation. |
| Eröffnung | Die Indikation wird über die vorhandene Eröffnungsauktion zum Kurs (`auctionLadder` um `fair · e^imp`, ohne Umsatz die Taxe). `game/day.js openMarket` ruft danach `ex.onOpen()` (Abendkurse erledigt, nächster Takt prüft bedingte Orders und Margin mit Eröffnungslücke – erst nachdem die Market Maker das Buch gefüllt haben; `ex.openPending` merkt sich die Werte, deren erste fortlaufende Prüfung noch aussteht, etwa nach einer Volatilitätsunterbrechung), `derivs.onOpen()` (Knock-outs nur gegen den Eröffnungskurs) und `after.onOpen()` (Kursalarme „zur Eröffnung“). |
| Nur im Börsenhandel | Stops/Take-Profit/Trailing (schon bisher nur `continuous`), Margin (dito), Knock-outs (`derivatives.#live`), Kursalarme (`afterhours.#checkAlerts`). Krypto unverändert rund um die Uhr. |
| Meldungen | `condTriggered.gap {trig, open, pct}` und Inbox-Hinweis, `fill.gap` (Ausführungsmeldung `public/js/fills.js`), `derivKO.gap`. |
| Außerbörslich | Ticker `ah {venue, price, close, change, ts}`; mit `ah` bezieht sich `change` auf den offiziellen Schluss, `dayChange` ist der Handelstag. `exLast(s)` (Schlusskurs statt Abendkurs) für `g.index()`, `indices.value`, `w10Sum`; der Tagesverlauf der Indizes läuft nur im Börsenhandel. |
| Client | `public/js/offex.js`: Kursliste (Indikation unter dem Namen, „außerb.“ in der Kurszelle), Kurskopf der Wertpapier-Seite (`pxSubHtml`), Hinweisband, Depot (`posTag`), WIBO-10-Kachel, Briefing und Plan (`info.js`), Tageschart: `CandleChart` Option `off {from, to}` hinterlegt den außerbörslichen Bereich (`market.lastCloseAt` bis `market.openedAt`). |

Prüfen: `src/offex.test.js` (Nacht, Abendhandel, Stop und Knock-out/Kursalarm zur Eröffnung, Krypto).
## Infomonitor (E-Ink) (`eink/`, `routes/eink.js`, `public/js/infomonitor.js`, `firmware/xteink-x3/`)

Ein Xteink X3 mit eigener Firmware zeigt vier Seiten des Spielers (Markt & Depot, Meldungen & Termine, Meine Firma & Clan,
Aufgaben & Ligen). **Der Server rendert, das Gerät zeigt nur an.** Ausführlich: `docs/INFOMONITOR.md`.

| Baustein | Aufgabe |
|---|---|
| `eink/pages.js` | Datenmodell je Seite (`buildModel`, liest nur aus `game`) und SVG im Hochformat 528 × 792 (`pageSvg`, `setupSvg` mit QR-Code). Seiten-IDs: `markt`, `meldungen`, `firma`, `aufgaben`. |
| `eink/render.js` | SVG → Graustufen (resvg, mitgelieferte Inter-Schnitte in `eink/fonts/`, keine Systemschriften) → 4 Stufen; Ausgabe `gray2` (2 Bit gepackt, 104.544 Byte), `planes`/`bw` (gedrehte Bitebenen für den Controller) und PNG. |
| `eink/sceneart.js`, `eink/scenejob.js`, `eink/dither.js`, `eink/scenewarm.js` | Szenenbilder der Nachrichten auf dem Gerät: Pläne wie im Spiel (`art/v3`), Zeichnen im Kindprozess (resvg, SVG vorher bereinigt), Raster auf 4 Graustufen/schwarzweiß, Zwischenspeicher im Speicher und unter `DATA_DIR/eink-szenen/`, Vorausberechnung im Minutentakt. Siehe `docs/INFOMONITOR.md` „Szenenbilder“. |
| `eink/bildpages.js` | Seite „Bilder des Tages“ (`bilder`, hoch und quer, Diashow am Netzteil). |
| `eink/fontmetrics.js` | Textbreiten aus den OTF-Tabellen zum Kürzen und Umbrechen (kein Canvas nötig). |
| `eink/devices.js` | Kopplung (Code, Geheimnis, Lese-Schlüssel nur als Hash), Bild-Zwischenspeicher je Spieler/Seite (20 s, ETag = Hash des Datenmodells), Taktung `refreshSecs` nach Börsenzeit, Geräteliste, Sperren, Kennzahlen `diag()`. Tabelle `eink_devices`; Spieler-Einstellungen in `p.eink`. |
| `eink/firmware.js` | Firmware vom eigenen Server (`manifest.json` + Abbilder; Größe und Prüfsumme rechnet der Server nach). |
| `routes/eink.js` | Geräte-API `/api/device/*` (nur Lese-Schlüssel), Spieler-API `/api/eink*`, Admin `/api/admin/eink`, `/firmware/xteink-x3/*`, `/vendor/esptool.js`. |
| Client | `public/js/infomonitor.js` (Einstellungen › Infomonitor: Web-Flasher über Web Serial, Kopplung, Seiten, Vorschau), `public/js/admineink.js` (Admin → Protokoll & Sicherungen → Betrieb). Einstieg über `data-act="infomonitor"` (Kontomenü, Einstellungen) und `/?infomonitor=<code>` (QR-Code am Gerät). |

- Der Lese-Schlüssel (`wbd_…`) ist weder Sitzung noch MCP-Schlüssel: `auth`/`optAuth` kennen ihn nicht, die Geräte-API kennt
  nichts anderes. Neue Inhalte für das Gerät kommen nur über `buildModel` – keine Gerät-Endpunkte für Spielfunktionen.
- Datenschutz: `privacy.scrubDb` löscht die Geräte eines Kontos; Sicherungen enthalten die Tabelle (nach dem Wiederherstellen
  `devices.reload()`); offene Kopplungen liegen nur im Speicher. Ans Gerät geht nur der Spielername.
- `Permissions-Policy: serial=(self)` (`routes/base.js`) erlaubt den Web-Flasher nur auf der eigenen Seite.
- Prüfen: `src/eink.test.js`; Bilder ohne Gerät über die Vorschau im Dialog ansehen.
## Stufen, Aufgaben und geführter Einstieg (`unlocks.js`, `unlschema.js`, `progress.js`, `onboarding.js`)

| Teil | Wo und wie |
|---|---|
| Tabelle | `public/js/unlocks.js` (gemeinsam für Server und Client): `UNL_FREE` (Stufe 1), `UNL_FEATURES` (Stufen 2–9 mit Trades und Handelstagen), `UNL_FINAL` (Stufe 10), `unlXpFor` (Kurve), `unlStages(cfg)` (Leiter mit Admin-Schwellen). Admin-Schwellen `unl<Id>Lvl/Trades/Days` aus `unlschema.js`. |
| Sperre am Server | `Unlocks.check` im Gateway (`server/actions.js` → `runAction`) für Browser, Handelsschlüssel und MCP; gibt die genutzten Funktionen zurück (`prog.used` → „Neu frei“-Aufgaben). Erklärungen für Gegenüber ohne Freischaltung: Herausforderung (`battles`) und Clan-Einladung (`clans`). Firma: `firm.canFound` fragt `unl.lockOf(p, 'firm')`. |
| Einstellungen | `unlMigrate` hebt gespeicherte alte Vorgaben einmalig auf Tabelle 4 (Marke `unlTable`, nicht im Admin-Menü). |
| Stufenaufstieg | `Progress.addXp` → `unl.refresh(p, { withLevel })` → Nachricht `levelUp` mit `unlocked`, `names`, `next`, `final`; der Client zeigt eine Feier mit der Liste (`unlockui.levelUpCard`). Stufe 10: Erfolg `boersenprofi` und Titel (`career.grantProfi`). |
| Aufgaben | `QUESTS` mit `need` (Machbarkeit: `open`, `weekend`, `afterAny`, `held`, `tips`, `agm`, `bill`, `paper`, `cfg:<k>`), geprüft von `questOk(def, questEnv(p))`. Auswahl um 0 Uhr (`clock.localDay`); einmal je Tag (`q.chk`) ersetzt `questFair` unbegonnene, heute unmachbare oder gesperrte Aufgaben. Handelstag aus `isTradingDate` (Wochenende, Feiertage). `atClose`-Aufgaben (Wochenrendite) wertet `dayClose` nur zum letzten Handelsschluss der Woche. |
| Neu frei | `UNL_QUESTS` → `p.quests.fresh` (`u_<id>`), ohne Frist; Fortschritt über `use_<id>` aus dem Gateway. |
| Zählen | Trades je Order (`ord.meta.questCounted`), Stop nur als Verkauf einer gehaltenen Position, Limit im Abend-/Wochenendhandel zählt (`placeEvening`). |
| Einstieg | Frist in Handelstagen: `p.onb.day0` (Spieltag der Anmeldung, zählt nicht mit) plus `onbDays`; ältere Stände ohne `day0` laufen nach 7 Kalendertagen ab oder bekommen die Frist ab jetzt. Ersatzaufgabe (`alt`), wenn das Tippspiel abgeschaltet ist; mehrfach zu erledigende Aufgaben zählen in `p.onb.cnt`. |


## Spieler: KI-Texte (`playerai.js`, `public/js/playerai.js`)

`playerai.js` (Instanz `g.pai`, angelegt in `game/persist.js`, gespeichert in `metaSnapshot().pai`: Meldungshinweise und
Glossar-Kontingent) bündelt Texte rund um das Spiel der Spieler nach dem Muster von `firmai.js`/`polai.js`: je Punkt ein
eigener Zweck im `LlmHub` (Stundenlimit `paiPerHour`, 0 wenn abgeschaltet), ein Schalter in der Gruppe „Spieler: KI-Texte“,
sofort eine Vorlage aus den Spieldaten, das Modell ersetzt sie asynchron (`order`: keine doppelten Anfragen, 30 Minuten Pause
nach einem Versuch, `settle()` für Tests). Geprüft wird mit `polai.textIssue` (neue Zahlen, echte Namen, Links, Beleidigungen)
plus `ADVICE2_RE` (Kauf-/Verkaufsempfehlung, Kursprognose, Kursziel). Persönliche Texte bekommen nur die Daten der betroffenen
Person; Spielertexte (gemeldete Nachrichten) stehen nur als Daten im Prompt.

| Punkt | Zweck | Andockpunkt | Ergebnis |
|---|---|---|---|
| 8 Wochenbrief „Dein Depot diese Woche“ | `spWochenbrief` | `afterhours.#weekly` (nach dem Wochenrückblick) | `p.weekLetters` (≤ 6), Posteingang `kind: 'weekletter'`; ohne erlaubten Kanal keine Modellanfrage |
| 9 Kommentator | `spKommentator` | `battles.tick` → `battleTick` (Führungswechsel, letzte 15 %) | `bt.comments` (≤ 8), Push `battle` (`update`) |
| 9 Spielbericht | `spSpielbericht` | `bat.onEnd` → `battleReport`, `tournaments.#finish` → `tourReport` | `bt.report`, `t.report` (+ Turnier-Ruhmeshalle) |
| 10 Fondsbrief | `spFondsbrief` | `newDay` (alle `quarterDays`), `clubs.seasonEnd` (Abschluss) | `c.fundLetters` (≤ 6), Benachrichtigung an Anteilseigner |
| 10 Clan-Chronik | `spClanchronik` | `clubs.seasonEnd` | `c.chronicle` (eine Zeile je Saison, ≤ 12) |
| 11 Laudatio | `spLaudatio` | `progress.seasonEnd`, `career.#yearEnd` | `hallOfFame[].laud`, `career.hall[].laud` |
| 12 Urkunde | `spUrkunde` | `Game.unlock` → `certificate` (selten: ≥ 5 Spieler und Anteil ≤ `paiCertRarePct` % oder Erste/r) | `p.certs` (≤ 30), Aktion `myCerts` |
| 13 Glossar-Beispiel | `spBeispiel` | Aktion `termExample` | Antwort sofort (Spieldaten oder `TERMS[].example`), Modelltext als Nachricht `termExample`; `paiExamplePerDay` je Spieler, Zwischenspeicher je Spieler 1 h |
| 14 Meldungs-Hinweis | `spMeldungscheck` | `messages.report` → `reportCheck` | `hints[reportId]` → `adminReports[].ai`; nie Sperre; ohne Modell Hinweis der festen Musterprüfung (`msgScan`, `by: 'offline'`) |

Der Client zeigt die Texte über `public/js/playerai.js` (Battles, Turniere, Clans, Ruhmeshalle, Karriere, Erfolge, Glossar,
Admin-Moderation); CSS-Block „Spieler: KI-Texte (Team S)“. Prüfen: `src/playerai.test.js`.
