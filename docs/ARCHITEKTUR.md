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
| `routes/*.js` | HTTP-Routen je Bereich: `ops` (Health/Metrics), `account`, `mcp`, `invites`, `admin`, `backups`, `bugs`, `opsdesk` | … eine neue Route dazukommt: in die passende Datei; ein großer neuer Bereich bekommt eine eigene Datei mit `install…(app, ctx)` |

Die Reihenfolge der `install…`-Aufrufe in `index.js` ist die Reihenfolge der Express-Routen. Wer eine
Route verschiebt, prüft vorher, dass keine frühere Route denselben Pfad abfängt.

### Spiel (`game.js` und `server/src/game/`)

`Game` behält seine öffentliche Schnittstelle. Die großen Teile liegen als Funktionen mit dem Spiel `g`
als erstem Argument in `game/`. Die Methoden von `Game` leiten nur weiter, etwa
`flush(force) { return loadSave.flush(this, force); }`.

| Datei | Inhalt |
|---|---|
| `game.js` | Klasse `Game`: Zustand, Spieltakt `tick()`, Meldungen, Indizes, Weiterleitungen |
| `game/persist.js` | Laden (`load`), Speichern (`flush`), `metaSnapshot` |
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

## Prüfen nach Umbauten

- `npm test` muss vollständig grün sein, und die Zahl der Tests darf nicht sinken.
- `node scripts/smoke.mjs` startet einen Browser-Smoketest, mit `--shots ordner` auch mit Screenshots.
- `node scripts/loadtest.mjs` misst Taktzeit und Datenmenge je Client.
