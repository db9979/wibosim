# WiBoSim – Schnittstellen (Stand Sprint A–E, Phase 3: Clans & Fonds, Turniere)

Alle Texte sind deutsch. Beträge in Euro, Prozentwerte als Zahl in Prozent (z. B. `returnPct: 3.2`), sofern nicht anders angegeben; Anteile (`marginUsage`, `util`, Gebühren) als Bruch (0–1). Zeitstempel in Millisekunden (Unix).

## REST

| Methode & Pfad | Auth | Body / Antwort |
|---|---|---|
| `POST /api/register` | – | `{name, password (≥ 8), email?}` → `{token, profile}` (5 je Stunde und IP) |
| `POST /api/login` | – | `{name, password}` → `{token, profile}`; Bremse je Name + Adresse ab dem 3. Fehlversuch (1 s, verdoppelt, höchstens 15 Min.); Sperre des Namens für alle erst bei ≥ 100 Fehlversuchen von ≥ 10 Adressen |
| `POST /api/logout` | Bearer | beendet die Sitzung |
| `PUT /api/me` | Bearer | `{email?, notify?: {battle, season, achievements, margin, morning, daily}, novice?, password?, oldPassword?, revokeKeys? (Standard true)}` → `{profile, token, revokedKeys?}` (neues `token` nur bei Passwortwechsel, alle anderen Sitzungen sind dann abgemeldet, MCP-Sitzungen beendet und – außer bei `revokeKeys: false` – alle MCP-Schlüssel widerrufen) |
| `GET /api/info` | – | `{sectors, achievements, battleModes, violations, motd, startCash, mailEnabled, fees: {taker, maker, fixed}}` |
| `GET /api/market` | – | Marktansicht (siehe `market`) |
| `GET /api/news`, `GET /api/events` | – | Listen |
| `POST /api/action/:name` | optional | jede WebSocket-Aktion (siehe unten) per REST, Body = Nachricht ohne `type` |
| `GET /api/health` | – | `{ok, lastTickAt, players, online, day, season, phase, timeMode}` – 503, wenn der Spieltakt hängt |
| `GET /metrics` | lokal / `OPS_TOKEN` | Prometheus-Text; nur aus dem Container (127.0.0.1 ohne `x-forwarded-for`) oder mit `x-ops-token` bzw. `Authorization: Bearer` = `OPS_TOKEN`, sonst 403 |
| `GET /api/players/online` | lokal / `OPS_TOKEN` | Namen der Spieler mit offener Verbindung (wie `/metrics` geschützt) |
| `GET /api/players/search?q=&for=` | angemeldet | Spielersuche bzw. Vorschläge für Namensfelder (siehe „Spielersuche und Vorschläge“) |
| `GET /api/admin/overview` | Admin | `{players[], online, season, day, phase, macro, cases[], symbols[], mailEnabled, sectors, uptime, memoryMb, backups[], comments[], tickMs}` |
| `GET /api/admin/settings` | Admin | `{values: {game, news, smtp}, schema: {section: {key: {group, label, unit, min, max, enum, type, secret, default}}}, calendar: {mode, label, daysPerYear, quarterDays, seasonDays, dev}}` – interne Zeitwerte (Zeitmodus, Tageslänge, Kalenderlängen) fehlen in `values` und `schema` und lassen sich per PUT nicht ändern (nur mit Entwickler-Uhr) |
| `PUT /api/admin/settings` | Admin | `{game?: {...}, news?: {...}, smtp?: {...}}` → wie GET + `changed: ['game.tickMs', …]`; Fehler als `{error}`. `news.feedRegions` (Typ `map`): `{Adresse: inland\|europa\|usa\|asien\|welt}`, Standardregion eigener Feeds; `feeds.catalog[].region` und `feeds.regions` im GET |
| `GET /api/admin/audit` | Admin | `[{ts, actor, action, detail}]` |
| `GET /api/admin/npcevents` | Admin | `{products: {pending[], history[], stats}, rss: {log: [{ts, day, headline, source, kind, label, sign, rule: {kind, sign, score, band, flags[]}, llm: null|{status, firmEvent?, kind?, sign?, confidence?, sector?, ms?}, decision: platziert|verworfen|wartet, sector?, sectorBy?, symbol?, firm?, placed, scale?, why}], stats: {seen, unsure, placed, skipped, llmAsked, llmYes, llmNo, llmNone}, days: [{day, kinds: {<art>: {seen, unsure, llm, placed}}}], perDay, on, kinds, flags, thresholds, llm: {on, verify, configured, available, perHour, remaining, pending}}}` – Produkte & Forschung der Computerfirmen und die Zuordnung echte Meldung → platziertes Ereignis (§ 43 BALANCING) |
| `POST /api/admin/action` | Admin | `{action, id?, value?}` → `{ok, detail}` (Aktionen siehe unten) |
| `GET /api/admin/evt` | Admin | Sonderereignisse: wie `evtView`, dazu `plan[]` (alle Einträge mit Status), `weekendKey`, `finaleStartAt`, `finaleActive`, `sizes`, `durations` |
| `POST /api/admin/testmail` | Admin | `{to?, kind?: 'morning'\|'daily'}` → `{ok, to, from}` oder `{ok:false, error, hint, detail}` (Verbindungs- und Anmeldeprüfung; `kind` schickt ein Beispiel-Briefing bzw. einen Beispiel-Tagesbericht) |

Authentifizierung: Header `Authorization: Bearer <token>`. Tokens gelten 30 Tage (gleitend).

**Admin-Aktionen:** `reset`, `ban`, `unban`, `admin` (value: bool), `cash` (value: Betrag, auch negativ), `clearCompliance`, `mute` (value: Minuten), `unmute`, `delete`, `deleteComment` (value: Kommentar-ID), `endSeason`, `centralBank` (Zinsentscheid jetzt), `nextBill` (Abstimmung jetzt beenden), `earnings` (value: Symbol, Zahlen zum nächsten Handelstag), `news` (value: `{title, sentiment −1…1, sectors[]}`), `broadcast` (value: Text), `backup`, `tournament` (value: `{op: 'create', name, size (4/8/16), mode, durationMin, signupEndsAt? (ms) | signupMin?}` → `{id}`, `{op: 'start', id}` (Anmeldung sofort schließen und starten), `{op: 'cancel', id, reason?}` (laufende Turnier-Battles werden annulliert)), `evt` (Sonderereignisse, value: `{op: 'plan', type ('smallcaps'|'nolever'|'sectorduel'), name?, size, durationMin, announceAt? (ms), signupEndsAt (ms), replaceWeekend?}`, `{op: 'unplan', id}`, `{op: 'weekendNow', type?}`, `{op: 'finaleStart'}`, `{op: 'finaleStop'}`). Am eigenen Konto sind `ban`, `delete`, `admin` gesperrt.

## WebSocket `/ws`

Nachrichten sind JSON-Objekte mit `type` (≤ 30 Zeichen) und optional `reqId` (Zahl oder Text ≤ 64 Zeichen). Max. 16 KB je Nachricht, Burst 40 / dauerhaft 15 Nachrichten je Sekunde und Verbindung, zusätzlich Burst 60 / dauerhaft 20 je Spieler über alle Verbindungen (auch REST); höchstens 10 gleichzeitige Verbindungen je Spieler. Antwort auf jede Anfrage: `{type: 'reply', reqId, ok, ...daten}` bzw. `{type:'reply', reqId, ok:false, error}`.
Schlüssel `__proto__`, `constructor` oder `prototype` (in jeder Tiefe) und mehr als 5 Ebenen Verschachtelung werden mit `Ungültige Anfrage` abgewiesen (REST: 400). Kommt eine verändernde Anfrage (alles außer reinen Abfragen) mit derselben `reqId` auf derselben Verbindung erneut an, wird die gespeicherte Antwort wiederholt und nicht erneut ausgeführt.

**Kein doppelter Auftrag (`clientId`):** Der Client erzeugt je Order eine eindeutige `clientId` (z. B. `crypto.randomUUID()`) und sendet sie mit `order`. Der Server merkt sich je Spieler die Antwort zu jeder erfolgreich platzierten `clientId` für 10 Minuten (höchstens die letzten 50, nur im Speicher). Kommt dieselbe `clientId` erneut an – auch über eine neue Verbindung, mit anderer `reqId` oder per `POST /api/action/order` –, wird **nicht** erneut platziert, sondern die gespeicherte Antwort mit `order.duplicate: true` zurückgegeben (Stand zum Zeitpunkt der ersten Platzierung; aktuelle Daten kommen über `portfolio`). Abgelehnte Orders werden nicht gemerkt und können mit derselben `clientId` erneut versucht werden. Der Web-Client verwendet die `clientId` einer Order wieder, wenn er sie nach Verbindungsabbruch oder Zeitüberschreitung unverändert noch einmal sendet.

### Client → Server

| type | Felder | Antwortdaten |
|---|---|---|
| `auth` | `token` | `{profile, portfolio, battlePortfolio, battle, parliament, battles, quests, inbox, todo}` (`todo` siehe „Mein Tag“) |
| `logout` | – | – |
| `subscribe` | `symbol` | `{symbol, candles, depth, tape}`; danach kommen `book`-Nachrichten für dieses Symbol. Kerzen `{t, o, h, l, c, v, m?}` – `m` nur an außerbörslichen Kerzen mit Abschluss im Abend-/Wochenendhandel: Mitte des Market Makers beim (letzten) Abschluss |
| `spectate` | `battleId` (oder null zum Beenden) | `{battle}`; danach `spectate`-Nachrichten (nur angemeldet) |
| `order` | `symbol, side ('buy'/'sell'), orderType ('limit','market','stop','stoplimit','takeprofit','trailing'), qty, price? (Limit, muss auf dem Kursraster liegen: unter 10 € Schritte von 0,001 €, 10 bis unter 50 € 0,005 €, ab 50 € 0,01 €; sonst Fehler „Limit passt nicht zum Kursraster: Schrittweite …“), trigger? (Stop/TP/Stop-Limit, wird aufs Raster gerundet), trailPct? (Trailing, in %), tif? ('day','gtc','gtd','ioc','fok'), expireAt? ('YYYY-MM-DD' bei gtd), peak? (Iceberg), bracket? {stopTrigger \| trailPct, tpTrigger}, oco? {trigger}, account? ('main'/'battle'/'fund'), clientId? (8–64 Zeichen `A–Z a–z 0–9 _ -`, siehe unten)` | `{order}` (bei erkannter Wiederholung mit `duplicate: true`) |
| `cancel` | `orderId` (Zahl oder `c…` für bedingte Orders) | – |
| `cancelAll` | `account?` ('main'/'battle'/'fund') | – |
| `portfolio` | – | `{portfolio, battlePortfolio, battle, fundPortfolio}` (`fundPortfolio` nur für Fondsmanager, sonst null) |
| `journal` | – | `{journal: {rows[], stats}}` |
| `seasonReview` | `season?` (ohne: laufende Saison) | `{review, current, seasons[{season, ts, returnPct, rank, of}]}` – Saisonrückblick: laufende Saison als Zwischenstand (`review.live`), frühere Saisons aus dem beim Saisonwechsel gespeicherten Snapshot. `review`: `{season, live, returnPct, indexName, indexPct, alpha, rank, of, percentile, bestRank, tier, newTier, leagueChange, series[{d, e, i, r}], best, worst, top, orders, fills, closed, winRate, fees, taxes, dividends, divCount, maxDrawdown, days, achievements[], titles[{id, title, text, icon}]}`; `best`/`worst`: `{kind: realized|open, symbol, name, side, qty, pnl, pct, ts}` |
| `formerList` | – | `{former[]}` – ehemalige (eingestellte) Firmen mit Grund, Datum, Abfindung, letztem Kurs, Verlauf |
| `chronicle` | `symbol, limit? (1–200, Standard 60)` | `{chronicle}` – Firmenchronik (Einträge `{kind, title, text, day, ts, data?}`, neueste zuerst) |
| `company` | `symbol` | `{company}` |
| `candles` | `symbol` | `{candles}` – wie bei `subscribe`: mindestens die letzten 500 Minutenkerzen, dazu alles seit der gezeigten Sitzung (Krypto: 24 Stunden), höchstens 1.500 |
| `chart` | `symbol, range ('1T'\|'1W'\|'1M'\|'1Q'\|'1J'\|'Max'), fine?` | `{chart}` – Kursverlauf für einen Zeitraum, siehe unten (nur lesend, ohne Anmeldung); `fine: true` (nur `1T`) liefert zusätzlich die 5-Sekunden-Kerzen; `warm: true` (1W bis 1J) zusätzlich `warm` – bis zu 150 Kerzen derselben Stufe vor dem Zeitraum als Vorlauf für RSI, MACD, Stochastik, ATR, die gleitenden Durchschnitte MA 20/MA 50 und die Bollinger-Bänder (der Browser rechnet über Vorlauf plus Zeitraum und zeichnet nur den Zeitraum; im 1T sind es die Minutenkerzen vor Handelsbeginn); `grid: true` zusätzlich `grid {d, live, ms, c}` – Kerzenraster der Trendlinien: `d` Zeitpunkte der gespeicherten Tageskerzen (höchstens die letzten 1.000; erster Wert absolut, danach Abstände in ms), `live` laufender Handelstag noch nicht gespeichert, `c` Minutenkerzen im Speicher als Läufe `[Start, Anzahl]` lückenloser Kerzen im Abstand `ms` (chartdraw.js `packGrid`/`unpackGrid`) |
| `mstats` | – | `{mstats: {day, from: {w, m, s}, rows: {SYM: [Bezug Woche, Bezug Monat, Bezug Saison, RSI 14]}, sp: {SYM: [24 Werte]}}}` – Kennzahlen der Handelsansichten Liste, Terminal und Heatmap (nur lesend, ohne Anmeldung): Bezugskurse für die Veränderung über 5 Handelstage, einen Spielmonat und die laufende Saison (`from`: ab welchem Handelstag; junges Spiel: erster vorhandener Tag), RSI über 14 Tagesschlüsse nach Wilder mit bis zu 150 Tagen Vorlauf, wie im Chart (`null` bei weniger Daten) und der Tagesverlauf verdichtet auf 24 Punkte in Basispunkten zum Vortagesschluss. Tagesbalken werden je Handelstag einmal gelesen, die Antwort höchstens alle 5 s neu gerechnet |
| `calendar` | – | `{calendar: {items[], day, reportingSeason, now}}` |
| `briefing` | – | `{briefing}` |
| `leaderboard` | – | `{leaderboard}` |
| `regulator` | – | `{cases[], violations}` |
| `parliament` | – | `{parliament}` |
| `vote` | `billId, yes` | `{parliament}` |
| `battles` | – | `{battles}` |
| `challenge` | `opponent (Name), durationMin, mode` | `{invite}` |
| `respond` | `inviteId, accept` | `{battles}` |
| `rematch` | `battleId` | `{battles}` |
| `queue` | `mode, durationMin, bot?` (bot: sofort gegen Index-Bot) | `{battles}` |
| `queueLeave` | – | `{battles}` |
| `liveBattles` | – | `{live[]}` |
| `quests` | – | `{quests}` |
| `league` | – | `{league}` |
| `inbox` | – | `{inbox: {items[], unread}}` |
| `read` | `ids` (Array) oder weglassen = alle | `{inbox}` |
| `profile` | `name` | `{profile}` (öffentlich) |
| `friends` / `follow` / `unfollow` | `name` (bei follow/unfollow) | `{friends[]}` |
| `comments` | `target` (`stock:NVLT`, `bill:<billId>` oder `clan:<clanId>` – Clan-Pinnwand nur für Mitglieder) | `{comments[]}` |
| `comment` | `target, text (≤ 280)` | `{comment}` |
| `clans` | `q?` (Suche nach Name/Kürzel) | `{clans: {ranking[], results[], maxMembers, minTrades}}` (Einträge wie leaderboard.clans) |
| `clan` | `clanId?` (ohne = eigener Clan) | `{clan}` (siehe **clan**) |
| `clanCreate` | `name (3–24), tag (2–4 Großbuchstaben, eindeutig), open (bool)` | `{clan}` |
| `clanJoin` | `clanId` (offener Clan oder vorliegende Einladung) | `{clan}` |
| `clanDecline` | `clanId` | `{clan}` |
| `clanLeave` | – | `{clan}` (Gründer geht → ältestes Mitglied übernimmt; letztes Mitglied → Clan wird aufgelöst, Fonds liquidiert) |
| `clanKick` | `name` (nur Gründer) | `{clan}` |
| `clanInvite` | `name` (nur Mitglieder; 7 Tage gültig) | `{clan}` |
| `clanSettings` | `open` (nur Gründer) | `{clan}` |
| `fundOpen` | – (nur Gründer; legt das Fondskonto `f:<clanId>` an) | `{clan}` |
| `fundInvest` | `amount` (€, aus dem Hauptdepot in den Fonds des eigenen Clans, zum Ausgabepreis: im Börsen- und Abendhandel der NAV, nachts/Vorbörse/Eröffnungsauktion zu den vorbörslichen Indikationen) | `{result: {units, nav, amount}, clan}` – `nav` = angewandter Ausgabepreis |
| `fundRedeem` | `clanId, units` oder `all: true` | `{result: {units, nav, amount}, clan}` (Rücknahmepreis wie bei `fundInvest`); Fehler, wenn das freie Fondsguthaben nicht reicht |
| `fundMandate` | `mandate` (`frei`, `dividende`, `wachstum`, `defensiv` = „Absicherung“; nur Clanleitung, nur solange keine anderen Anleger Anteile halten – sonst per `fundVoteStart`) | `{clan}`; neue Fondskäufe werden gegen Mandat und größte Einzelposition (`fundMaxPosPct`) geprüft |
| `fundAccess` | `access` (`leitung` oder `manager`), `managers[]` (Namen von Mitgliedern, höchstens `fundManagersMax`; nur Clanleitung) | `{clan}`; `clan.club.fund` enthält `mandate{kind, label, desc, maxPosPct}`, `mandates[]`, `access`, `managers[{name, lead}]`, `frontMin`, `perf{rate, cap, gain, fee, shares[{name, orders, share, fee, forfeited}]}`, `flags[{ts, season, name, symbol, side, ownQty, fundQty, mins}]`, `log[{ts, text}]` |
| `fundVoteStart` | `type` (`mandate` mit `mandate`, `trade` mit `symbol, side ('buy'/'sell'), pct` (1–100 % des Fondsvermögens), `manager` mit `candidate` (Name eines Mitglieds)), `clanId?` | `{vote: {id}, clan}`; Rechte: Mandat nur Clanleitung, große Order nur Fondsmanager, Misstrauensvotum ab `fundVoteMinStakePct` % der Anteile; je Art eine offene Abstimmung, danach `fundVoteCooldownH` Spielstunden Pause |
| `fundVote` | `voteId, choice ('yes'/'no'), clanId?` (nur Anleger, die beim Start Anteile hielten; änderbar bis zur Entscheidung) | `{vote: {id, status ('open'/'angenommen'/'abgelehnt'), result}, clan}`; `clan.club.fund.votes` = `{open[], past[], can{mandate, trade, manager} (null = darf starten, sonst Grund), types[{key, label, who}], candidates[], rules{tradePct, quorum, hours, coolH, minStake}, directMandate}`, je Abstimmung `{id, type, label, question, by, createdAt, endsAt, status, result, decidedAt, quorum, yes, no, voted (Anteil der stimmberechtigten Anteile), eligible, ballots, my, myWeight, canVote, params}`; `holdings[].votes` für Anleger ohne Mitgliedschaft |
| `tournaments` | – | `{tournaments}` (siehe **tournaments**) |
| `tourJoin` | `tournamentId` (bis Anmeldeschluss) | `{tournaments}` |
| `tourLeave` | `tournamentId` (bis Anmeldeschluss) | `{tournaments}` |
| `evtView` | – | `{evt}`: Sonderereignisse – `finale` (Saisonfinale-Woche: `season, active, startedAt, endsAt, minTrades, rows[{name, ret, trades, ok, rank, me}], me`), `finaleNext`, `weekend` (nächstes Wochenend-Sonderturnier), `planned[]`, `hall[]`, `types` |
| `me` | – | `{profile}` |
| `claimAdmin` | `code` | `{profile}` |

### Server → Client

| type | Inhalt |
|---|---|
| `hello` | `{market, news[], events[], parliament, leaderboard, motd, sectors, battleModes, achievements}` |
| `market` | jede Taktung: `{market}` – `market.indices[{id, name, value, change}]` (WIBO-10, WIBO-Mid, WIBO-Small, WIBO-All-Share), Ticker mit `seg` (large/mid/small) und `turnover` (bis 0.24: zusätzlich `trades[]`, ungenutzt) |
| `book` | `{symbol, depth: {bids[{price,qty,count}], asks[]}, tape[], candle, fc, indicative, status}` – `tape[]`: `{symbol, price, qty, side, ts, auction, evening}`, ohne Kennzeichen, ob ein Spieler beteiligt war (eigene Abschlüsse erkennt der Client über `myTrades`: gleiche `ts`, `price`, `qty`) – `fc`: laufende 5-Sekunden-Kerze `{t, o, h, l, c, v}` (oder `null`) |
| `px` | `{s, p}` – Zwischenkurs NUR für die Anzeige (Einstellung „Zwischenkurse für die Anzeige“, Standard alle 500 ms): nur an Clients im Vordergrund mit abonniertem Symbol `s`, nur bei Änderung, immer innerhalb von Geld/Brief. Kein Handelskurs – Orders, Stopps, Alarme, Hebelprodukte, Rangliste und Kerzen nutzen ihn nicht; der nächste echte Takt ersetzt ihn |
| `portfolio` | `{portfolio, battlePortfolio, battle, fundPortfolio}` bei Änderungen bzw. alle 3 Takte |
| `leaderboard` | alle 5 Takte |
| `phase` | `{phase}` (Phasenwechsel) |
| `news`, `event` | einzelne Meldung |
| `parliament` | `{parliament}` |
| `inbox` | `{item, unread}` – neue Benachrichtigung |
| `fill` | `{side, symbol, qty, price, account ('main'/'battle'/'fund'), realized, auction, maker, fee}` |
| `fund` | `{text}` – Ein- oder Auszahlung in den verwalteten Clan-Fonds (an den Fondsmanager) |
| `tournament` | `{text}` – neues Turnier angekündigt (an alle) |
| `evt` | `{what: 'special'\|'finale', …}` – Sonderturnier angekündigt bzw. Saisonfinale-Woche beginnt (an alle) |
| `dividend` | `{symbol, amount}` |
| `impact` | `{symbol, permPct}` – dauerhafter Teil des Kursimpulses eigener Aufträge in diesem Wert seit dem letzten Takt (ab 0,05 %, exchange.js `#permImpact`) |
| `condTriggered` | `{text, order?}` |
| `marginWarning` / `marginCall` | `{usage}` / `{text}` |
| `regulator` | `{case, text}` |
| `achievement` | `{achievement: {id, icon, title, desc}}` |
| `levelUp` | `{level}` |
| `quest` | `{quest}` – erledigt |
| `battleInvite`, `battleDeclined`, `battle`, `battleEnd`, `spectate` | Battle-Ereignisse |
| `comment`, `commentDeleted` | neue/gelöschte Kommentare (`clan:<id>` nur an Mitglieder) |
| `season`, `seasonRecap` | Saisonwechsel, persönlicher Rückblick `{recap}` |
| `announcement` | `{text}` |
| `kicked` | `{text}` – Verbindung wird getrennt (gesperrt/gelöscht) |
| `drawings` | `{symbol, drawings[]}` – neuer Stand der eigenen Chart-Zeichnungen, wenn ein Linienalarm ausgelöst hat (dazu kommt `alert` mit `line: true` und eine Benachrichtigung) |
| `error` | `{error}` (z. B. Ratenbegrenzung) |

## Datenstrukturen (Auszug)

**market**: `{day, phase ('closed'|'preopen'|'opening'|'continuous'|'closing'), label, endsAt, randomEnd, openAt, closeAt, nextPreOpen, date, timeMode (im Betrieb immer `realtime`), turbo (nur mit der internen schnellen Uhr `true`), timezone, serverTime, lastCloseAt, openedAt (außerbörslicher Bereich im Tageschart), index: {value, change, ind: {value, change}|null (vorbörsliche Indikation des WIBO-10)}, tickers[], macro, marketHaltLevel, season: {n, endsAt}, reportingSeason}`

**ticker**: `{symbol, name, sector, last, prevClose, open, change, high, low, volume, bid, ask, mcap, vol, pe, divYield, status ('continuous'|'vola'|'call'|'closed'), volaEndsAt, indicative: {price, volume, surplus}|null, htb, borrowRate, earningsIn, exDivIn, ind?, ah?, dayChange?}` – „Kein Kurs ohne Handel“ (`src/offex.js`): `last` ändert sich bei Börsenwerten nur mit echten Abschlüssen. `ind: {price, change}` (nur bei geschlossener Börse und in der Vorbörse, nicht Krypto): vorbörsliche Indikation, `change` in % gegenüber `last`. `ah: {venue ('evening'|'weekend'), price, close, change, ts}`: der letzte Kurs stammt aus dem Abend-/Wochenendhandel (außerbörslich, bis zur nächsten Eröffnung); dann bezieht sich `change` auf den offiziellen Schlusskurs `close`, `dayChange` ist die Veränderung des Handelstags (Schluss ggü. Vortag).

**macro**: `{rate, inflation, gdp, unemployment, consensus, surprise, releasedAt, sentiment, sectorMood, cb: {probs: {'-0.25': 0.2, '0': 0.7, …}, mean, day, hint}, cbAt, lastDecision, history[], targets}`

**portfolio**: `{accountId, kind ('main'|'battle'|'fund'), fundValue (nur main: Wert der Fondsanteile, in equity/returnPct enthalten), rules, cash, available, equity, startCash, returnPct, realized, fees, trades, dayPnL, dayPnLPct, longValue, shortValue, shortCapacity, marginUsage, locked, recalls[{symbol, targetShort, deadline}], borrowAccrued, positions[{symbol, qty, avgCost, last, value, pnl, pnlPct, dayChange, short, borrowRate, mark?, markKind?}], orders[{id, symbol, side, type, price, qty, filled, ts, status ('open'|'partial'|'queued'), tif, expireAt, peak, bracket}], cond[{id, symbol, side, type, label, qty, trigger, limit, trailPct, status ('conditional'|'pending'), oco, parent}], compliance, rank: {rank, of}|null, minTradesRanked, kaufkraft (nur main, siehe „Inflation und Kaufkraft“)}` – `equity`, `value`, `pnl`, `pnlPct`, `longValue` und `shortValue` rechnen mit dem Bewertungskurs (offex.js `markPrice`): im Abend-/Wochenendhandel die Mitte des Market Makers, danach bis zur Eröffnung der offizielle Schluss. Weicht er vom letzten Kurs `last` ab, tragen Positionen `mark` (Bewertungskurs) und `markKind` (`'mid'`|`'close'`). `available`, `shortCapacity` und `marginUsage` bleiben vorsichtig (Long zum kleineren, Short zum größeren von letztem Kurs und Bewertungskurs).

**profile (eigenes)**: `{id, name, email, notify, isAdmin, elo, battleStats, achievements[], allAchievements[], joined, seasonsPlayed, bestReturn, compliance, xp, level, tier, league, novice, unread, recap, mutedUntil, adminSetupOpen}`

**company**: Stammdaten, `last, prevClose, mcap, vol, growth, epsTTM, pe, sectorPe, payout, lastDividend, divYield, pendingDividend, exDivIn, consensus, earningsIn, quarters[], analysts {buy, hold, sell, target, low, high, ratings[]}, policy[], holders[], shortInterest, lending {pool, used, util, rate, hardToBorrow, recalled}, flowPrev {day, bots: {mm|noise|momentum|value|panic|inst: {name, desc, qty, pct}}, players}, status, volaEndsAt, indicative, lastAuction, news[], dailyBars[{day, ts, o, h, l, c, v}]` – **kein** Fundamentalwert.

**chart** (Zeitraumwahl im Kurschart): `{symbol, range, days, day, dated, candleMs, level, unit, from, to, wantFrom, partial, base, live, since?, bars[]}`
- `days`: Handelstage des Zeitraums – `1T` = 0 (heute), `1W` = 5, `1M` = `round(daysPerYear/12)` (mindestens 5), `1Q` = `quarterDays`, `1J` = `daysPerYear`, `Max` = `null` (alles). Echtzeit: 21/63/252 (interne Test-Uhren: Hybrid 7/21/84, Turbo 5/8/32).
- `level`: Aggregationsstufe der Balken – `minute` (Kerzen mit `t`), `day`, `week` (5 Handelstage), `month` (`round(daysPerYear/12)` Tage), `quarter`, `year`. Gewählt wird die feinste Stufe mit höchstens 150 Balken; `unit` = Handelstage je Balken (bei `minute`: Anzahl Grundkerzen à `candleMs` je Balken). Blockgrenzen hängen an der Tagesnummer (Tag 1–5, 6–10 …).
- `bars[]`: Tagesstufen `{day, dayTo?, ts, tsTo?, o, h, l, c, v, n?, live?, vPrev?}` (`ts` = Zeitpunkt des Handelsschlusses; zusammengefasste Balken von `day`/`ts` bis `dayTo`/`tsTo`), Minutenstufe `{t, o, h, l, c, v, day?}`. Ein noch laufender Handelstag erscheint als letzter Balken mit `live: true` (`vPrev` = Volumen des Blocks ohne den laufenden Tag); der Client schreibt ihn mit dem aktuellen Kurs fort.
- `from`/`to`: erster und letzter Handelstag mit Daten (`null` ohne Daten); `wantFrom`: gewünschter erster Tag (kann vor Tag 1 liegen); `partial: true`, wenn weniger Tage vorliegen als der Zeitraum umfasst („Daten seit Tag N“).
- `base`: Bezugskurs für die Veränderung im Zeitraum – Schluss des Handelstags vor `from`, sonst Eröffnung des ersten Balkens; bei `1T` der Vortagesschluss.
- `1T`: Minutenkerzen seit dem letzten Handelsschluss vor heute (`since`). `1W` nutzt Minutenkerzen (zusammengefasst auf ≤ 150), wenn die Intraday-Historie im Speicher (bis 1.800 Kerzen je Wert, `candlecap.js`) bis vor den Zeitraum zurückreicht – praktisch nur im Turbo-Modus –, sonst Tageskerzen.
- `dated`: `false` mit der internen schnellen Uhr (Tests; mehrere Handelstage je Kalendertag) – dann beschriftet der Client mit „T12“ statt mit dem Datum aus `ts`.
- Das 120-Tage-Limit von `company.dailyBars` gilt hier nicht.
- `1T` zusätzlich: `fineLevels` – feinere Kerzenlängen für den Zoom (ms, von grob nach fein; bei `candleMs` 60 000: 30 000, 15 000, 5 000; Turbo: 5 000). Mit `fine: true` außerdem `fine: {ms, t0, rows: [[k, o, h, l, c, v], …]}` – 5-Sekunden-Kerzen seit `since` aus dem Speicher des Servers (letzte Stunde Handel, nach einem Neustart leer), Zeit `t = t0 + k × ms`. Gröbere Stufen (15 s, 30 s) bildet der Client daraus.

**parliament**: `{id, bill {id, title, effects, macro, axis}, endsAt, secretFrom, secret, yes, no (null in der verdeckten Phase), voters, quorum, weight, baseline, probability, register[{name, pct, yes}], myVote, myConflict, myVoid, preVote, preVoteMin, sectors, source, inForceDays, laws[], history[]}` – `weight`: Gewicht der zählenden Spielerstimmen, stetig `playerWeight · n/(n+ref)` (`quorum` ist für das Parlament ohne Wirkung und bleibt nur aus Verträglichkeit); die Markterwartung (`probability`, `pParl`) folgt den Stimmen gebündelt, höchstens alle `polRepriceMin` Handelsminuten. `myVoid`: eigene Stimme ruht (Aufsicht: Handel vor der Stimme). `preVote` (nur persönlich): `{minutes, trades[] (Symbole), until?, yesRisk?, noRisk?}` – eigener Handel in betroffenen Werten der letzten `polPreVoteMin` Handelsminuten, mit dem eine Ja- bzw. Nein-Stimme jetzt ruhen würde.

**battles**: `{active, account, invites[], history[], queue, modes, durations}`

**quests**: `{daily[{id, kind, n, xp, text, progress, done}], weekly[...], xp, level, levelFrom, levelTo}`

**league**: `{tier, tierIndex, group, tiers[], size, rated, minTrades, promote, relegate, table[{pos, name, returnPct, trades, me, level, idle?}]}` – `size` = Mitglieder der Gruppe, `rated` = davon gewertet (mindestens `minTrades` Trades). Ungewertete stehen hinter den Gewerteten mit `pos: null, idle: true` und steigen weder auf noch ab

**leaderboard**: Saisonwertung nach latenter Steuer – `equity[].equity`, `returnPct` und `scorePct` rechnen mit
`game.rankEquity` (Depotwert minus `tax.latent`, Schwankungsabzug aus den Tagesschlüssen vor Steuer); `day[]`/`week[]`
mit dem Depotwert vor latenter Steuer. Die latente Steuer anderer Spieler wird nicht ausgeliefert.
`{season, minTrades, sharpeMin, clanRule{on, from, min}, equity[], unranked, day[], week[], sharpe[], real[], prices{seasonPct, cpi}, elo[], hallOfFame[], clans[{id, name, tag, members, ranked, open, returnPct, scorePct, nav, rank}], tournamentHall[] (wie tournaments.hall)}`
Jede Zeile der Spielerlisten trägt zusätzlich `realPct` (reale Rendite in %: `returnPct` nach latenter Steuer, abzüglich
des Preisanstiegs seit dem Start des Depots, kaufkraft.js). `real[]` ist dieselbe Auswahl wie `equity[]`, aber nach `realPct`
sortiert (höchstens 50) – nur eine Ansicht: `rank`, Liga und Karriere bleiben bei der nominalen Wertung, die Reihenfolge von
`equity[]` ändert sich nicht. `prices.seasonPct`: Preisanstieg seit Saisonstart in %, `prices.cpi`: Preisindex jetzt;
`season.cpiStart`: Preisindex zum Saisonstart.

**liveBattles.live[]**: zusätzlich `tournament` (Turniername oder null).

**fundPortfolio**: wie **portfolio** mit `kind: 'fund'`, dazu `nav, totalUnits, returnPct` (NAV-Rendite ggü. 100). Fondskonten: nur long (keine Leerverkäufe), kein Margin.

**clan**: `{club: {id, name, tag, open, founder, isFounder, member, createdAt, rank, returnPct, ranked, maxMembers, minTrades, members[{name, joinedAt, founder, returnPct, trades, ranked, level, online}], invites[{name, ts}] (nur Gründer), wall ('clan:<id>' für Mitglieder, sonst null), fund: null | {id, nav, tradeNav?, returnPct, totalUnits, equity, cash, free, openedAt, manager, isManager, trades, feeRate, feesPaid, maxInvest, minInvest, positions[{symbol, qty, avgCost, last, mark?, value, pnlPct, weight}] (value/pnlPct/weight zum Bewertungskurs `mark`, falls abweichend), holders[{name, units, value, share}], myUnits, myValue} (Nicht-Mitglieder ohne Anteile: nur {nav, returnPct, totalUnits, equity})} | null, invites[{clubId, name, tag, members, ts}], holdings[{clubId, name, tag, units, nav, tradeNav?, value, free, member}], fundValue}` – `tradeNav`: Ausgabe-/Rücknahmepreis, nur wenn er vom Anteilswert abweicht (nachts zu den Indikationen statt zu Schlusskursen) – mit `clanId` nur `{club}`.

**tournaments**: `{list[{id, name, size, mode, modeName, durationMin, auto, special, evt, signupEndsAt, status ('signup'|'running'|'done'|'cancelled'), createdAt, reason, players[{name, seed, elo}], count, joined, round, totalRounds, startedAt, endedAt, winnerName, runnerUpName, rounds[{name, matches[{aName, bName, aSeed, bSeed, status ('pending'|'running'|'done'), battleId, note, winnerName, me, aReturn?, bReturn?, endsAt?}]}]}], hall[{id, name, winner, runnerUp, players, modeName, endedAt, season}], sizes, modes, durations}`

**calendar.items**: `{ts, dayIn?, kind ('earnings'|'exdiv'|'macro'|'cb'|'bill'|'law'|'auction'|'season'), symbol?, title, detail?}`

**briefing**: `{phase, phaseText, news[], today[], holdings[{symbol, qty, last, prevClose, indicative, change}], macro, parliament, index {value, change, ind}, indMoves[{symbol, name, last, ind, change}], reportingSeason}` – `holdings[].indicative`: vorbörsliche Indikation bzw. in der Eröffnungsauktion der indikative Auktionspreis; `indMoves`: bis zu 6 Aktien mit der größten Indikation (ab 0,3 %).

**recap**: `{season, returnPct, equity, rank, of, percentile, trades, bestTrade, worstTrade, winRate, sharpe, tier, newTier, leagueChange, xp, level}`


## Phase 3/4: Politik, Anlageklassen, Unternehmensereignisse, Szenarien

### Client → Server (zusätzlich)

| type | Felder | Antwortdaten |
|---|---|---|
| `government` | – | `{government}` |
| `partyFound` | `name (3–32), short (2–5 Großbuchstaben/Ziffern), pos? {markt, staat, oeko} (−1…1)` | `{government}` – kostet 5.000 € |
| `partyJoin` / `partyLeave` | `partyId` (bei join) | `{government}` |
| `electionVote` | `partyId` | `{government}` – nur in der Wahlsaison (`election.open`), bis zur Wahl änderbar |
| `noConfidenceVote` | `yes` | `{government}` |
| `lobby` | `partyId, amount (≥ 5.000), sector, direction ('plus'\|'minus')` | `{entry, government}` – öffentlicher Eintrag im Lobbyregister |
| `propose` | `template, sector` (Bausteine siehe `info.billTemplates`) | `{parliament}` – nur Parteimitglieder, eine offene Vorlage je Spieler |
| `cosign` | `id` (Vorlage; erneut = zurückziehen) | `{parliament}` |
| `withdrawBill` | `id` | `{parliament}` |
| `tender` | `symbol, qty` (0 = Andienung zurückziehen), `side?` (`'a'` Standard, `'b'` = beim Gegenbieter im Bieterkampf) | `{offer}` – Andienung aus dem Hauptdepot bei laufendem Übernahmeangebot; eine Andienung bei einem Bieter hebt die beim anderen auf |
| `campaignLaunch` | `symbol, demand ('umbau'\|'dividende'\|'vorstand'\|'verkauf'), clan?: boolean, reason?` | `{campaign}` – Aktionärskampagne starten (siehe Abschnitt „Aktionärskampagnen und Bieterkampf“) |
| `campaignPledge` | `id` oder `symbol`, `side ('pro'\|'contra'\|'none')` | `{campaign}` – einer Kampagne öffentlich anschließen, dagegenstellen oder die Zusage zurückziehen |
| `squeezeOut` | `symbol, ack` | Squeeze-out durch den Hauptaktionär nach einem Pflichtangebot; ohne `ack` Rückfrage `{needAck: 'squeeze', cost, price, …}`, mit `ack` `{ok, price, cost}`. Konditionen im Firmenabruf unter `stake.squeeze` |
| `curve` | – | `{curve}` |
| `company` | `symbol` | `{company}` – bei Anleihen/Rohstoffen/Devisen die Instrumentansicht (siehe unten) |

`order` funktioniert für alle Instrumente (Aktien, `WIB2`, `WIB10`, `OEL`, `GAS`, `GOLD`, `USD`); Leerverkauf ist überall möglich.
Wer ein Ministerium leitet, darf Aktien der zugeordneten Sektoren nur abbauen (Fehler „Interessenkonflikt“).

### Server → Client (zusätzlich)

| type | Inhalt |
|---|---|
| `government` | `{government}` – nach Umfragen, Wahl, Regierungsbildung, Misstrauensvotum |
| `parliament` | jetzt mit `pipeline[]` und `proposals[]` (siehe unten) |

`hello` enthält zusätzlich `government` und `assetClasses`, die `auth`-Antwort zusätzlich `government`.
`GET /api/info` liefert zusätzlich `assetClasses, scenarios, ministries[{id, name, sectors[]}], billTemplates {key: {label, title, axis, eff, cost, legal}}, sectorPhrase`. Titel einer Spielervorlage: `${billTemplates[t].title} ${sectorPhrase[sector]}`.

### Datenstrukturen

**ticker** (zusätzlich): `kind ('stock'|'bond'|'commodity'|'fx'), corp ('offer'|'trial'|null)`; für Anleihen `yield` (in %), `duration`, `exDivIn` = Handelstage bis zum Kupon, `divYield` = laufende Verzinsung (Kupon/Kurs); `sector` = `kind` bei Nicht-Aktien; `mcap`, `pe`, `earningsIn` sind bei Nicht-Aktien `null`.
Preiseinheiten: Anleihen in € je 100 € Nennwert, `OEL` je Barrel, `GAS` je MWh, `GOLD` je 10 g, `USD` je 100 $.

**market** (zusätzlich): `season.scenario {id, title, desc}`, `politics {coalition[] (Kürzel), rating, electionAt, noConfidence}`; `macro.indicators {pmi, climate, consensus, surprise, ts, history[]}`, `macro.curve` (siehe curve), `macro.gas` (siehe gas).

**curve**: `{points[{T (Jahre), y (%)}], y2, y10, spread, inverted, foreignRate, riskPremium, longNeutral}`

**gas** (Erdgas, `macro.gas` und `company.gas` bei `GAS`): `{storage (Füllstand 0…1), norm (üblicher Füllstand), gap, month (Spielmonat), heating (Heizsaison), filling (Speicher werden gefüllt), winterWeight, season (Saisonaufschlag, Anteil), storagePremium (Speicheraufschlag, Anteil), duty (Speicherpflicht gilt), brake (Gaspreisbremse gilt), history[{day, fill, norm}]}` – `macro.gas.history` die letzten 30, `company.gas.history` die letzten 60 Handelstage.

**company (Aktie, zusätzlich)**: `kind: 'stock', corporate {offer {target, targetName, bidder, bidderName, price, premium, probability, daysLeft, authority, tenderedTotal, myTender, role ('target'|'bidder')}|null, trial {drug, phase, daysLeft, probability, up, down}|null, control {by, floor, daysLeft}|null, history[]}, oilSens, gasSens, fxSens, ministry`

**company (Instrument)**: `{symbol, name, kind, kindName, desc, last, prevClose, vol, baseVol, info, curve (Anleihen), budget {debt, deficit, rating, riskPremium} (Anleihen), foreignRate (USD), rate, holders[], shortInterest, lending, flowPrev, status, volaEndsAt, indicative, lastAuction, news[], dailyBars[]}`;
`info` bei Anleihen `{kind, maturity, coupon, yield, current? (laufende Rendite in %, nur bei gleichbleibender Restlaufzeit), accrued, cleanPrice, duration, nextCouponIn}`, sonst `{kind, base, changeFromStart}`. `holders[].pct` ist bei Instrumenten `null`; es gibt keine Analysten-, Quartals- und Dividendenfelder.

**parliament** (neu aufgebaut): Felder der laufenden Abstimmung wie bisher (`id, bill, endsAt, secretFrom, secret, yes, no, voters, weight, register[{name, pct, mp, proposer, yes}], myVote, myConflict, probability, …` – `id: null`, wenn gerade keine Vorlage in der Abstimmung ist), dazu
`pipeline[{id, stage ('lesung'|'ausschuss'|'abstimmung'|'laenderkammer'|'gericht'), stageLabel, stageEndsAt, bill {id, title, effects, macro, axis, cost (% BIP p. a.), legal}, probability (Inkrafttreten), pParl, pChamber, pCourt, baseline, source ('agenda'|'player'|'news'|'catalog'), proposer, compromise, sectors}]`,
`proposals[{id, title, by, party, cosigners (ohne Antragsteller), needed (inkl. Antragsteller), byGov, ts, effects, cost, axis, mine, signed}]`, `templates`, `stages`, `laws[{title, inForceDay, cost}]`, `history[{title, passed, reason, share (null möglich), expected, source, proposer, playerVotes, playerYes, conflicts, ts}]`.
Hinweise: Ohne laufende Abstimmung ist `source` der Name des Parlaments, sonst der Herkunftsschlüssel der Vorlage. `mine`/`signed` und `myVote` stehen nur in persönlichen Antworten; Broadcasts enthalten sie nicht. `propose`, `cosign` und `withdrawBill` werden nicht an alle gesendet – Clients laden `parliament` bei Bedarf neu.

**government**: `{parties[{id, name, short, color, pos, npc, members, founder, memberNames, funds, onBallot, seats, projected, poll}], seatsTotal, threshold, minMembers, foundCost, lobbyMin, coalition {parties[], leader, head, formedAt, agenda[{id, title, done}], seats, midterm {season, done, total, tone ('streit'|'mittel'|'gut')}|null}|null, ministers[{id (Ressort), name (Person), sectors[], party (Kürzel), player}] (Ressortname über `info.ministries` per `id`), polls[{ts, day, institute, shares{partyId: Anteil}}], election {at, done, season (Wahlsaison), open (Stimmabgabe möglich: nur in der Wahlsaison), termSeasons (Saisons je Legislatur, 2), next {season, at} (nächste reguläre Wahl, nach der Auszählung die übernächste Wahlsaison), voters, myVote, weight}, lastResult {shares, seats, turnout}, chamber {pos}, budget {debt, deficit, structural, pending (beschlossene Gesetzeskosten im Aufbau, % BIP p. a.), cycS {cyc, un} (Konjunktur- und Arbeitsmarktkomponente, verzögert), rating, crisis, riskPremium, history[{day, debt, deficit, rp}]}, lobby[{ts, name, party, amount, sector, direction}], noConfidence {endsAt, alt[], voters, myVote}|null, history[], me {party, office {ministry, sectors}|null, mp}}` – `me`, `election.myVote` und `noConfidence.myVote` nur in persönlichen Antworten (Broadcast: `me: null`).

**briefing** (zusätzlich): `curve, assets[{symbol, name, kind, last, change, yield}], government {coalition, rating, election (Zeitpunkt oder null)}, scenario`.

**calendar.items.kind** (zusätzlich): `'corporate'` (Annahmefrist, Studienergebnis; mit `symbol`), `'election'`; Kuponzahlungen der Anleihen erscheinen als `'exdiv'`, der Gasspeicher-Bericht als `'macro'` mit `symbol: 'GAS'`.

**profile** (zusätzlich): `party, office`.

### Admin-Aktionen (zusätzlich)
`scenario` (value: Szenario-ID, sofort anwenden), `takeover` (value: `{target, bidder?}` oder Symbol), `capitalIncrease`, `buyback`, `trial` (value: Symbol), `oilShock` (value: −0,5…0,5, log. Größe), `gasEvent` (zufälliges fiktives Gasmarkt-Ereignis), `election` (Wahl sofort abhalten). `delist` (value: `{symbol, price?, reason?}` oder Symbol; Aktie von der Börse nehmen, Abfindung zum letzten Kurs bzw. Preis ≤ 3× letzter Kurs), `mark` (value: `{symbol, key}`; einem Börsenneuling eine andere freie Pool-Marke geben). `split` (value: `{symbol, ratio ('auto' | '4:1' | '1:10' …), mode ('now' | 'announce')}`; Aktiensplit bzw. Zusammenlegung). `spinoff` (value: `{symbol?, name?, ratio?, alpha?}` oder Symbol; Abspaltung ankündigen), `merger` (value: `{target?, buyer?}` oder Ziel-Symbol; Fusion per Aktientausch ankündigen). `story` (value: `{symbol}` oder Symbol; Firmengeschichte neu schreiben: sofort neue Vorlage, mit Sprachmodell danach neue KI-Fassung; auch für laufende Zeichnungen und angekündigte Abspaltungen).

### Einstellungen (zusätzlich)
`billCosigners` (Politik), `corporateEvents`, `scenario` (Gruppe „Wirtschaft & Szenarien“; `zufall` wählt bei Saisonstart zufällig).

## Nachrichten-Auswertung, Version und Updates

### REST (zusätzlich)

| Methode | Pfad | Antwort |
|---|---|---|
| GET | `/api/version` | `{version, commit, build (7 Zeichen oder 'dev'), builtAt, startedAt, test (Test-Instanz), label}` |
| GET | `/api/changelog` | `{version, changelog[{version, date, title, urgent?, items[{type ('neu'\|'besser'\|'fix'), text}]}]}` – neueste zuerst; `urgent: true` = dringende Version, wird ohne Update-Fenster eingespielt |
| POST | `/api/admin/newstest` | Body `{title, desc?, source?}` (`source`: Standardregion einer Quelle, inland\|europa\|usa\|asien\|welt) → `{rules, llm\|null, llmMs, llmError, status}` (Probeauswertung; Ergebnisse mit `region`, `regionBy` wort\|llm\|quelle\|standard, `home`) |
| POST | `/api/admin/updatecheck` | sofort auf GitHub nach einer neueren Version sehen → `update` (siehe unten) |
| GET | `/api/admin/marks` | Logo-Pool (Admin): `{day, lockDays, pool[{key, sector, status ('free'\|'used'\|'locked'), symbol, name, until, last, lastName}], firms[{symbol, name, sector, sectorName, mark, day}], sectors{Branche: {name, total, free}}}` |
| GET | `/api/admin/upkeep` | Datenpflege (Admin): Datenbank-/WAL-/Sicherungsgröße, größte Tabellen, letzter Lauf, Einstellungen |
| POST | `/api/admin/upkeep/run` | Wartung jetzt (Admin, Audit) → `{run, view}` |
| GET | `/api/admin/llm/status` | Sprachmodell-Baustein: `{configured, available, breaker {open, until, fails, opened, lastError}, queue, running, totals, purposes[]}` |
| POST | `/api/admin/llm/reset` | Sicherung des Sprachmodells zurücksetzen (Audit) → Status |
| POST | `/api/whatsnew` | angemeldet, Body `{local?}` (im Browser zuletzt gesehene Version) → `{show, reason?, since, current, versions[{version, date, title}], groups {neu[], besser[], fix[]} (je `{text, version}`, ohne Zeilen „Admin…“), total}`; merkt die aktuelle Version als gesehen (`whatsNewSeen` am Konto). Neue Spieler: `show: false` |
| GET | `/api/admin/upd` | Update-Fenster (Admin): `{running, pending {version, build, image, urgent[], urgentNow, since}\|null, plan {at, why}, poll, notice, force, rollback, window {from, to, quiet, immediate, urgent, noticeMin, healthSec, keep}, quietNow, online, backups[], log[]}` |
| POST | `/api/admin/upd/now` | „Jetzt einspielen“ (gilt 30 min, Audit `updNow`) → Ansicht |
| POST | `/api/admin/upd/rollback` | Body `{confirm: 'ZURÜCK', data: bool}` – Zurücksetzen anfordern (data: auch Spielstand von vor dem Update; Audit `updRollback`) → Ansicht |
| POST | `/api/admin/upd/cancel` | Anforderungen zurücknehmen → Ansicht |
| POST | `/api/ops/update-ok` | nur aus dem Container (127.0.0.1 ohne `x-forwarded-for`) oder mit Kopfzeile `x-ops-token` = `OPS_TOKEN`; Body `{pending: {build, image, version?, urgent[]}\|null}` → `{ok, rollback ('', 'code', 'data'), healthSec, keep, reason}` |
| POST | `/api/ops/prepare` | wie oben; Spielstand schreiben und Sicherung `wibosim-vor-update-….db` anlegen → `{backup}` |
| POST | `/api/ops/report` | wie oben; Body `{event: installed\|rollback\|restored\|failed\|info, text}` – Verlauf, bei Zurücksetzen Ausfall-Meldung |

`GET /api/info` und die `hello`-Nachricht enthalten zusätzlich `version`. Die Admin-Übersicht enthält
`version`, `update {latest, latestDate, latestMessage, available, checkedAt, error}` und
`newsAnalysis {mode ('regeln'|'llm'), model, llm {ok, failed, lastError, lastMs, lastAt}|null}`.

### Server → Client (zusätzlich)

| type | Inhalt |
|---|---|
| `restart` | `{reason: 'update'|'error'}` – der Server beendet sich gleich (Spielstand ist gespeichert). Danach neu verbinden; meldet `hello` einen anderen `version.build`, die Seite neu laden. |
| `updSoon` | `{at, text}` – geplantes Update (Hinweis an alle, einige Minuten vorher); `at: null` = zurückgenommen. Auch in `hello.updSoon`. |

### news (zusätzlich)
`analysis {by ('regeln'|'llm'), topics {oil, gas, rates, inflation, usd, gold, risk, tariffs, labor, growth, crypto} (je −1…1, + = steigt/mehr),
sectorImpact {Branche: −1…1}, strength (0…1), reasons[] (kurze Begründungen), followUp (dieselbe Geschichte schon gemeldet), relevant}`.
`affected` enthält jetzt auch `OEL`, `GAS`, `GOLD`, `USD`, `WIB2`, `WIB10`, wenn die Meldung sie bewegt hat.

### Einstellungen (zusätzlich)
Gruppe „KI-Auswertung“: `news.llmEnabled`, `news.llmUrl` (OpenAI-kompatibel, endet meist auf `/v1`), `news.llmModel`,
`news.llmKey` (geheim), `news.llmTimeoutSec`. Vorbelegung über `LLM_URL`, `LLM_MODEL`, `LLM_API_KEY`, `LLM_TIMEOUT_SEC`.

## Rivalen

- `GET /api/info` und die WebSocket-Begrüßung `hello` enthalten `rivals`: Namen der Rivalen (für das „KI“-Kennzeichen).
- Ranglisten-Zeilen von Rivalen tragen `bot: true`; spielen sie außer Konkurrenz (`game.rivalsInLeagues = false`), zusätzlich
  `outside: true` und `rank: null`. Zeilen von Menschen haben `rank` (1, 2, …). Liga-Tabellen enthalten Rivalen nur,
  wenn sie in den Ligen mitspielen (`bot: true`).
- `profile` liefert `rival: {char, title, desc, style, active}` oder `null`.
- `GET /api/admin/overview` enthält `rivals: {desired, humans, list[{name, char, title, active, equity, returnPct, trades, party, inBattle}], removed[]}`;
  Spieler in `players` haben ggf. `rival: {char, active}`.
- Admin-Aktion `rivalsRestore`: gelöschte Rivalen wieder zulassen. `admin`, `mute`, `unmute` sind für Rivalen nicht möglich.
- Anmelden mit dem Namen eines Rivalen schlägt immer fehl.
- Einstellungen (Gruppe „Rivalen“): `rivalsEnabled`, `rivalsTarget`, `rivalsMin`, `rivalsMax`, `rivalsInLeagues`, `rivalsPolitics`,
  `rivalsBattles`, `rivalsChat`, `rivalsActivity`. Vorbelegung: `RIVALS=off`, `RIVALS_TARGET`, `RIVALS_MIN`, `RIVALS_MAX`.
- Metrik `wibosim_rivals` (aktive Rivalen); `wibosim_players` zählt nur Menschen.
- Sprachmodell: Einstellungen `rivalsLlm`, `rivalsLlmPerHour` (`RIVALS_LLM_PER_HOUR`), `rivalsLlmViewMin` (`RIVALS_LLM_VIEW_MIN`).
  `profile.rival.view` = `{note, mood, at}` oder `null`. Admin: `rivals.list[].view` = `{note, mood, risk, sectors, assets, at}`,
  `rivals.mind` = `{on, reason, limit, used, stats{ok, failed, lastError, lastMs, lastAt}, log[{ts, name, kind, text}]}`.

## Mehr Aktien, WiboCoin und Börsengänge

- 23 feste Aktien; der Index WIBO-10 bleibt bei seinen zehn ursprünglichen Werten. Börsengänge kommen als weitere Aktien hinzu
  (`ticker.ipoDay` = Handelstag der Erstnotiz, sonst `null`).
- **WiboCoin** (`WIBC`, `kind: 'crypto'`): handelt rund um die Uhr (`ticker.allDay: true`, Status immer `continuous`/`vola`,
  keine Auktionen), keine Leerverkäufe (`ticker.noShort: true`, Order wird mit Fehlermeldung abgelehnt), weiterer Preiskorridor.
  Nachrichtenthema `crypto` (Krypto). Admin-Aktion `cryptoEvent`: zufälliges fiktives Krypto-Ereignis.
- Börsengänge:
  - `ipoList` → `{ipo: {pending[], history[], day}}`; `pending[]` = `{id, symbol, name, sector, sectorName, desc, hq, founded, employees,
    lo, hi, offered, totalShares, growth, payout, closeDay, status, source ('auto'|'admin'|'news'), news, subscribers, mine, cap?}`. `cap {pct, max, used, free}` (€): Obergrenze der eigenen
    Zeichnungen, `used` in anderen offenen Zeichnungen gebunden, `free` für diese.
  - `ipoSubscribe {id, qty}` → Zeichnung setzen/ändern (`qty: 0` zieht zurück). Reserviert `qty × hi` plus Gebühr als Kaufkraft
    (zählt in `reserved.cash`). Nur Hauptdepot. Alle offenen Zeichnungen einer Person zusammen höchstens `ipoMaxPct` (Vorgabe 10) %
    des Depotwerts, gerechnet zum Höchstpreis; ältere größere Zeichnungen bleiben, dürfen aber nicht wachsen.
  - Server → Client `ipo {ipo, listed?}` bei Ankündigung, Absage und Erstnotiz.
  - Admin-Aktion `ipo` mit `value: {sector?, name?}`.
  - Ablauf: Zeichnungsschluss in der Vorbörse von `closeDay`; Nachfrage unter 60 % des Angebots → Absage, sonst Preis in der Spanne
    nach Überzeichnung, Kleinanleger-Tranche 30 % anteilig, Erstnotiz in der Eröffnungsauktion desselben Tages.
  - Echte Meldungen mit „Börsengang“, „IPO“, „Börsendebüt“ … lösen höchstens alle 12 Stunden einen **fiktiven** Börsengang derselben Branche aus.
  - Einstellungen (Gruppe „Börsengänge“): `ipoEnabled` (`IPO=off`), `ipoEveryDays` (`IPO_EVERY_DAYS`), `ipoSignupDays`,
    `ipoMaxStocks` (`IPO_MAX_STOCKS`), `ipoMaxPct`, `ipoFromNews`. Zustand in `meta.ipo`.

## Feierabend: Abendhandel, Hauptversammlungen, Tippspiel, Plan, Analysen

- **Abend- und Wochenendhandel**: `market.after` = `'evening'|'weekend'|null`, `market.afterEndsAt`; `phaseView.label`
  „Abendhandel“/„Wochenendhandel“. Ticker zusätzlich `close` (Schlusskurs) und `eve` (`{bid, ask, mid, maxQty, venue}` oder `null`).
  Seit 0.90 folgt `last` nicht mehr der Quote: nur ein Abschluss setzt den Kurs (außerbörslich, Ticker `ah`); die Mitte der Quote
  ist die Indikation (`ind`). Index und Indizes rechnen mit dem Schlusskurs. Stops, Knock-outs, Margin-Prüfung und Kursalarme
  greifen bei Börsenwerten nur im Börsenhandel, also nach einer Lücke mit dem Eröffnungskurs: `condTriggered` trägt dann
  `gap {trig, open, pct}`, die Ausführung (`fill`) ebenso `gap`, `derivKO` ein `gap` (Prozent zur Schwelle); der Kursalarm meldet sich „zur Eröffnung“.
  - Order mit `venue: 'evening'` (nur `market`/`limit`) wird sofort gegen den Market Maker (`bot:mm`) ausgeführt; Menge ≤ `maxQty`,
    Limit muss den Quote treffen. Fill-Art `evening`.
  - Einstellungen (Gruppe „Abend & Wochenende“): `eveningTrading` (`EVENING=off`), `eveningEnd`, `weekendTrading`, `weekendStart`,
    `weekendEnd`, `turboEvening` (`TURBO_EVENING`), `eveningSpread`, `eveningMaxOrder`, `eveningVol`.
- **Hauptversammlungen**: `agmList` → `{agm: {open[], history[], advisor}}`; `agmVote {id, choices: {key: 'yes'|'no'|'abstain'}}`
  (nur Aktionäre, Hauptdepot). Server → Client `agm`. Admin-Aktion `agm` (`value`: Symbol). Einstellungen `agmEnabled`,
  `agmMaxOpen`, `agmFundWeight`, `agmSpecialDivPerYear` (Sonderdividende im Mittel so oft je Aktie und Spieljahr, auf die
  Saisonlänge umgerechnet; Betrag 0,5–1,5 % des Kurses; Standard 1). Punkt `key: 'auditor'` (Wahl des Abschlussprüfers,
  ohne Kurswirkung) füllt Tagesordnungen mit nur einem Punkt auf. Am Ex-Tag einer Sonderdividende sinkt auch der innere
  Wert um den Betrag (`s.fund.payLog`). Zustand `meta.agm`.
- **Dauerhafter Kursimpuls** (exchange.js `#permImpact`): Aggressor-Ausführungen von Spielern (alle Konten) verschieben
  den fairen Kurs um P(Q_neu) − P(Q_vorher) mit P(Q) = `impactPermShare` · `impactPerDepth` · min(x, √x), x = |Q| /
  Markttiefe, Q = Summe der Ausführungen derselben Person im Wert (klingt mit `impactMetaHalfLifeDays` ab); höchstens
  `impactPermMax` je Auftrag und `impactPermDayCap` je Wert und Tag; der abklingende Impuls (`s.imp`) bekommt nur den Rest
  (1 − `impactPermShare`). Bots unverändert. Ursache „Orderfluss: große Aufträge …“ in `causes`; Nachricht `impact`;
  `ex.metaActive(owner, symbol)` verlängert die Schutzfrist der Hebelprodukte. Schalter `playerPermImpact`.
- **Tippspiel**: `predictList` → `{predict: {open[], waiting[], done[], board[], me, season, history}}`; `predictTip {id, choice}`.
  Server → Client `predict` (neue Fragen), `predictResult {ok, pts, streak}`. Einstellung `predictEnabled`. Zustand `meta.predict`.
- **Plan & Watchlist**: `plan` → `{plan: {orders[], alerts[], watch[], events[], recap, clan}}`; `watch {symbol}` → `{watch[]}`
  (Umschalten); `alertAdd {symbol, price}` → `{alerts[]}`; `alertDel {id}` → `{alerts[]}`. `portfolio.watch[]` und
  `portfolio.alerts[]` (`{id, symbol, price, dir: 'above'|'below'}`). Server → Client `alert {symbol, price, target, dir}`.
  `recap` = Wochenrückblick `{pct, index, rank, of, best, worst, rivalsBeaten, rivals, topRival}`.
- **Analysen**: `analyses {symbol?}` → `{analyses: {list[], board[], days}}`; `analysisPost {symbol, dir: 'up'|'down', target?, text}`;
  `analysisLike {id}` (Umschalten). Server → Client `analysis {symbol, id, name}`. Admin-Aktion `deleteAnalysis` (`value`: id).
  Einstellungen `analysesEnabled`, `analysisDays`. Zustand `meta.analyses`.
- **Politik am Abend**: `polEveningVotes` – im Echtzeitbetrieb enden Abstimmungen um 20 Uhr Ortszeit. Wahlkampf am Wochenende
  und TV-Duell erzeugen Nachrichten (Quelle „Wahlkampf“) und Umfragen. `weekendCrypto`: Krypto-Ereignisse am Wochenende.

## Hilfe, Kursursachen und Fehlerberichte

- **Kursursachen**: `company` liefert zusätzlich `causes: [{day, items: [{label, pct, ts, n}]}]` – die größten Beiträge
  (Prozent) zur Veränderung des inneren Werts der letzten drei Handelstage, neueste zuerst. Labels z. B.
  „Nachricht: …“, „Quartalszahlen & Unternehmensdaten“, „Zinsentscheid der Zentralbank“, „Gesetz beschlossen: …“.
  Der Rest der Tagesveränderung ist Handel/Orderfluss. Zustand `meta.causes`.
- **Fehlerbericht** `POST /api/bugreport` (Anmeldung optional; 6/h je IP – geprüft vor dem Einlesen des Bodys – und 3/h je Spieler; Body angemeldet max. 4 MB, ohne Anmeldung max. 256 KB und ohne Screenshot; Ablage höchstens 50 MB bzw. 200 Berichte, davon höchstens 50 ohne Anmeldung – Berichte ohne Anmeldung verdrängen nie die angemeldeter Spieler; Mails an die Spielleitung höchstens 10/h, davon 2/h für Berichte ohne Anmeldung):
  `{kind: 'bug'|'ui'|'balance'|'idea', text (≥ 10 Zeichen), expected?, context?, trail?[], errors?[], screenshot?: 'data:image/jpeg;base64,…'}`
  → `{ok, id, mailed}`. Speichert in `DATA_DIR/bugreports/<datum-id>/` (report.json, screenshot) und mailt an
  Einstellung `bugTo` (`ADMIN_EMAIL`) bzw. alle Admins mit E-Mail-Adresse.
- **Admin**: `GET /api/admin/bugs` (Liste), `GET /api/admin/bugs/:id`, `GET /api/admin/bugs/:id/screenshot`,
  `POST /api/admin/bugs/:id/done` (`{done}`), `DELETE /api/admin/bugs/:id` (im Audit-Log).

## Diagnose-Export (`src/routes/diag.js`, `src/diagnose.js`, `src/diagsections.js`)

- `GET /api/admin/diagnose` (Admin; 4 je 10 Minuten; Audit-Log `diagnose` mit Format, Größe und Dauer) → anonymisierter
  Export als `application/gzip`, Dateiname `wibosim-diagnose-<version>-<datum>.json.gz`. Inhalt: JSON
  `{format: 'wibosim-diagnose', formatVersion: 1, erstellt, zeitraum, kurzbefund, abschnitte: {<name>: {label, ms}}, fehler: [{abschnitt, fehler}],
  ausgenommen: {<bereich>: <begründung>}, meta, einstellungen, invarianten, maerkte, …, ziele}`. Ein Abschnitt, der beim
  Erstellen scheitert, steht als `null` und mit Fehlermeldung in `fehler`; der Rest bleibt vollständig.
- `GET /api/admin/diagnose?format=kurz` → Prüfbericht als `text/plain` (höchstens 15 KB) zum Kopieren.
- Beide mit `?zeitraum=7|30|saison` (Standard `saison`): Zeitraum der Abschnitte mit Verlauf (`tagesreihen`, `verlauf`,
  `zeitreihen`, `geldstroeme.jeTag`). Oben im Export stehen `zeitraum` `{wahl, label, vonTag, bisTag}` und `kurzbefund`
  `{ampel, rot: [], gelb: []}` (Kennzahlen mit `seitTag`), siehe BETRIEB.md.
- `GET /api/admin/markthealth` (Admin) → Marktgesundheit (`src/markthealth.js`): `{tag, phase, aufbewahrt, aufzeichnungAb,
  ampelTage, klassen: [{k, label}], kennzahlen: [{key, label, einheit, wert, ampel: gruen|gelb|rot|offen, basis, grenzen: {gruen, gelb},
  reihe: [{tag, wert}], detail, erklaerung}], heute, tage: [...], grenzen: {sprung, abschlagSprung}}` – Kennzahlen `halts`,
  `marktweit`, `abstand`, `lager`, `spruenge`, `skew`, `ersatz`; auch im Export als Abschnitt `marktgesundheit`, siehe BETRIEB.md.
- `POST /api/clienterr` (Anmeldung optional; 30 je Stunde) `{msg, where}` → `{ok}`. Meldet Browser-Fehler
  (`window.onerror`, `unhandledrejection`) ohne Spieler-Kennung; `where` ohne Abfrageteil. Gezählt je Signatur
  (höchstens 60) im Abschnitt `betrieb.clientFehler`. Der Client meldet höchstens 5 Fehler je Seitenaufruf.
- Antwortzeiten: Eine Middleware vor allen Routen misst `/api/*` und `/mcp` je Routenmuster (ohne IDs) und zählt
  Statuscodes; Ausgabe unter `betrieb.httpAnfragen`.
- Auswertung: `node scripts/diagnose.mjs <export> [<neuerer export>] [--json]` (siehe BETRIEB.md, „Diagnose-Export“).

## Bot-Erkennung

- Bewertete Befehle (`WATCHED` in `botguard.js`): `order, cancel, cancelAll, tender, squeezeOut, ipoSubscribe, agmVote, predictTip, vote,
  electionVote, challenge, respond, rematch, queue, alertAdd, analysisPost, analysisLike, comment, follow, lobby`.
  Der offizielle Client hängt `hi` an (Anzahl echter Maus-/Tastatur-/Touch-Eingaben seit dem letzten solchen Befehl).
- Client → Server: `clientEnv {wd}` (nach `auth`; `wd` = `navigator.webdriver`) → `{check}`;
  `humanCheck {nonce, ms, trusted}` → `{check, passed}`.
- Bei Verdacht und Maßnahme „pruefen“ wird ein bewerteter Befehl abgelehnt: `reply {ok: false, error, humanCheck: nonce}`;
  zusätzlich Server → Client `humanCheck {nonce}` an alle Verbindungen des Spielers (`nonce: null` = erledigt).
  `auth`-Antwort enthält `humanCheck` (ausstehende Bestätigung oder `null`).
- Admin: `GET /api/admin/bots` → `{list[{id, name, score, level, signals[], ok, banned, online}], log[], signals, enabled, action, threshold}`;
  `POST /api/admin/bots/:id {action: 'botOk'|'botWatch'|'botReset'}` (im Audit-Log).
- Einstellungen (Gruppe „Bot-Erkennung“): `botDetect` (`BOT_DETECT=off`), `botAction` (`BOT_ACTION`: melden|pruefen|bremsen|pausieren),
  `botThreshold`, `botBurst`, `botPerMin`, `botSlowPerMin`. Zustand je Spieler in `player.bot` und `player.botOk`.

## KI-Agenten (MCP)

Endpunkt **`/mcp`** nach dem Model Context Protocol, Transport *Streamable HTTP* (JSON-RPC 2.0 per `POST`, Antworten
immer als `application/json`, kein SSE-Strom). Unterstützte Protokollversionen: `2025-11-25`, `2025-06-18`, `2025-03-26`,
`2024-11-05`. Implementiert in `server/src/mcp.js` (Transport, Sitzungen, Limits) und `server/src/mcptools.js` (Werkzeuge);
kein externes SDK.

**Zugang:** nur mit persönlichem Zugangsschlüssel `Authorization: Bearer wbs_…` (`wbs_` + 40 Zeichen base64url).
Normale Spiel-Sitzungstokens werden an `/mcp` **nicht** angenommen. Der Server speichert nur den SHA-256-Hash
(Tabelle `api_keys`), den Klartext sieht der Spieler genau einmal beim Erzeugen. Höchstens 5 aktive Schlüssel je Spieler.
Umfang `read` („Nur lesen“) oder `trade` („Lesen + Handeln“). Gesperrte Konten → 403.

| Methode & Pfad | Auth | Body / Antwort |
|---|---|---|
| `GET /api/keys` | Bearer (Sitzung) | `{enabled, trade, max, scopes, limits: {callsPerMin, ordersPerMin}, keys[{id, name, scope, scopeLabel, prefix, created, lastUsed, calls, orders}]}` – nie Hash oder Klartext |
| `POST /api/keys` | Bearer (Sitzung) | `{name (2–40), scope: 'read'\|'trade'}` → `{key, created, …wie GET}` – `key` ist der Klartext, nur in dieser Antwort |
| `DELETE /api/keys/:id` | Bearer (Sitzung) | widerruft sofort, beendet offene MCP-Sitzungen → wie GET |
| `GET /api/admin/keys` | Admin | `{enabled, trade, rateLimit, orderLimit, origins, list[{id, playerId, player, name, scope, created, lastUsed, calls, orders, banned, sessions, agent}]}` |
| `POST /api/admin/keys/:id/revoke` | Admin | widerruft, benachrichtigt den Spieler → `{ok}` |

**Ablauf:** `initialize` (ohne Sitzung) → Antwort-Header `Mcp-Session-Id`; danach jede Anfrage mit diesem Header
(fehlt → 400, unbekannt/abgelaufen → 404; Sitzungen verfallen nach 60 Min. ohne Aufruf, höchstens 10 je Schlüssel).
`MCP-Protocol-Version` wird geprüft, falls gesendet (unbekannt → 400). `notifications/initialized` und andere
Benachrichtigungen → 202 ohne Körper. `DELETE /mcp` mit Sitzungs-Header beendet die Sitzung (204). `GET /mcp` → 405
(kein Ereignisstrom). Batches (Array, höchstens 20 Nachrichten, ohne `initialize`) sind erlaubt.
Methoden: `initialize`, `ping`, `tools/list`, `tools/call`; alles andere → `-32601`.

**Werkzeuge** (Namen englisch, Beschreibungen und Ausgaben deutsch; Ergebnis als `content[{type:'text'}]` plus kompaktes
`structuredContent`):

| Werkzeug | Umfang | Zweck |
|---|---|---|
| `market_overview` | read | Phase, Handelstag, Saison, Indizes, Konjunktur, Zinsen, größte Bewegungen |
| `list_instruments` | read | Wertpapiere, filterbar nach Art, Branche, Segment, Suchtext |
| `get_quote` | read | Kurs, Geld/Brief, Tagesspanne, Handelsart (fortlaufend/Auktion), außerbörslicher Kurs (`offExchange`) und vorbörsliche Indikation (`indication`) |
| `get_company` | read | Kennzahlen, Dividende, Termine, Fonds-/ETF-Daten |
| `list_bonds` | read | Unternehmensanleihen: Rating, Kupon, Rendite, Risikoaufschlag, Fälligkeit, letzte Emissionen/Ausfälle |
| `get_chart` | read | Kursverlauf (verdichtet) |
| `get_news` | read | Nachrichten, optional je Symbol |
| `get_portfolio` | read | Bargeld, Positionen, Margin, Steuer, Depotwert |
| `list_orders` | read | offene Orders |
| `get_leaderboard` | read | Rangliste |
| `get_calendar` | read | Termine (Zahlen, Hauptversammlungen, Zinsentscheide, Wahlen) |
| `get_budget` | read | Staatshaushalt: Schulden, Defizit, Rating, Einnahmen nach Art und Ausgaben nach Bereich (Mrd. € und % des BIP), Vorjahr, Abgeltungsteuer der Spieler |
| `get_profile` | read | eigenes Profil, Liga, Saison, Karriererang und Karrierepunkte (`career`) |
| `get_career` | read | `{name?, seasons?}` Karriere über alle Saisons: Punkte gesamt, Karriererang, Archiv je Saison mit Trophäe, Bausteine der letzten Saison, Ø-Perzentil, Jahreswertung, Platz in der ewigen Rangliste, Zwischenstand; mit `name` nur öffentliche Angaben |
| `get_company_portrait` | read | Firmenporträt (auch nicht mehr notierte Firmen): Quartale, Kursvergleich, Aktionäre, Chronik, Wettbewerber, Fazit ohne Empfehlung |
| `place_order` | trade | `{symbol, side: buy\|sell\|short\|cover, type, qty, limit?, trigger?, trail_pct?, tif?, expire_date?, account?, venue?, ack?, client_id?}` |
| `cancel_order` | trade | `{order_id}` |

`place_order` läuft über dieselbe Aktions-Pipeline wie WebSocket und REST (`order` → `Game.placeOrder`): Wartung,
Sperre, Handelszeiten, Limitspanne, Margin, Steuer, Börsenaufsicht und `clientId`-Dublettenschutz gelten unverändert.
Braucht eine Order eine Bestätigung (`needAck`), kommt ein Fehler mit Hinweis, sie mit `ack: true` zu wiederholen.
Wiederholt ein Client dieselbe JSON-RPC-`id` in derselben Sitzung für ein Handelswerkzeug, kommt die frühere Antwort
zurück (keine Doppel-Order).

**Fehler:** Spielfehler und ungültige Argumente als Werkzeug-Ergebnis mit `isError: true` und deutscher Meldung.
Protokollfehler als JSON-RPC: `-32700` (kein gültiges JSON / Körper zu groß), `-32600`, `-32601`, `-32602` (unbekanntes
Werkzeug), `-32603` (intern, ohne Details), `-32001` (Zugang: HTTP 401 mit `WWW-Authenticate: Bearer`, 403 gesperrt),
`-32002` (HTTP 429 mit `Retry-After`). Nie Stacktraces.

**Limits:** `mcpRateLimit` Aufrufe je Schlüssel und Minute (Standard 60; jede Nachricht eines Batches zählt),
`mcpOrderLimit` Orders/Streichungen je Schlüssel und Minute (Standard 10), zusätzlich 600 Anfragen je IP und Minute,
Körper höchstens 64 KB (413 → `-32700`).

**Herkunft (Origin) und CORS:** Schickt ein Client einen `Origin`-Header, muss dieser in `mcpOrigins` stehen, sonst 403 –
Schutz gegen DNS-Rebinding und fremde Webseiten. Programme und Kommandozeile (Claude Code, Node, curl) senden keinen
Origin und sind nicht betroffen. Nur für eingetragene Origins sendet `/mcp` CORS-Header
(`Access-Control-Allow-Origin`, erlaubt u. a. `Authorization, Content-Type, Mcp-Session-Id, MCP-Protocol-Version`;
sichtbar: `Mcp-Session-Id`). Standard: leer. Die CSP der Spielseiten bleibt unverändert.

**Fairness / Bot-Erkennung:** MCP-Aufrufe sind erklärte Automatisierung. Sie bekommen in der Bot-Erkennung keine
Punkte und keine Menschen-Bestätigung (die wäre für einen Agenten unlösbar), werden aber getrennt gezählt
(`agent`-Zähler je Spieler). Nur die Maßnahme „pausieren“ eines bereits verdächtigen Spielers blockiert auch MCP.
Wer in der laufenden Saison per MCP handelt oder einen aktiven Handelsschlüssel benutzt hat, bekommt in Rangliste
und Liga `agent: true` (Kennzeichen „Agent“).

**Audit-Log:** `mcpKeyCreate`, `mcpKeyRevoke` (mit `byAdmin` beim Widerruf durch die Spielleitung), `mcpOrder` und
`mcpCancel` für jede Order bzw. Streichung über MCP (mit Ergebnis oder Fehlermeldung).

**Einstellungen** (Gruppe „KI-Agenten (MCP)“, im Admin-Menü unter „Aufsicht & Sicherheit“): `mcpEnabled` (`MCP=off`;
aus → `/mcp` antwortet 404), `mcpTrade` (`MCP_TRADE=off`; aus → Handelswerkzeuge abgelehnt, nur Lese-Schlüssel erzeugbar),
`mcpRateLimit` (`MCP_RATE_LIMIT`), `mcpOrderLimit` (`MCP_ORDER_LIMIT`), `mcpOrigins` (`MCP_ORIGINS`, kommagetrennt).

## Bevölkerung

- Client → Server `population` → `{population}`; Server → Client `population {population}` (täglich und nach Einschätzungen des Sprachmodells).
- **population**: `{on, groups[{id, name, icon, share, desc, mood (0–100), trend, reasons[{label, amt}]}], climate (Index, 100 = neutral),
  climateHist[{day, v}], events[{id, day, ts, kind: 'protest'|'strike'|'strikeEnd'|'concession'|'boom', group, sector?, title}],
  strikes[{sector, name, until}], lastLaw {title, day, groups{arbeit, rente, unter, jung, land: −0,35…+0,35}, reason, by: 'regeln'|'llm', voices[{group, who, text}]},
  preview {title, groups} (laufende Abstimmung), llm}`.
- Nachrichten mit Quelle „Bürgerstimmen“ bzw. „Wiborien Aktuell“ (ohne Nachrichtenwirkung; Streiks und Konsumklima wirken direkt,
  Ursachen „Konsumklima …“, „Streik: …“ in `company.causes`).
- Einstellungen (Gruppe „Bevölkerung“): `popEnabled` (`POPULATION=off`), `popStrength`, `popProtests`, `popLlm`, `popLlmPerHour` (`POP_LLM_PER_HOUR`).
  Zustand `meta.pop`.
- Ab 0.54: KI-Texte zur Bevölkerung (`popvoice.js`): Stimmungsbericht der Woche, Bürgerstimmen zu Konjunktur-Ereignissen, ausformulierte Proteste/Streiks, Umfrage-Kommentar vor Wahlen – nur Text, Zahlen bleiben regelbasiert.
- Client → Server `popAsk {template, sector?}` („Frag das Volk“, nur Parteimitglieder, 1× je Handelstag, kostet `popAskCost`) → Ergebnis mit Wirkung je Gruppe, Bürgerstimmen und Text; `popAskLast` → `{popAsk}` (letztes eigenes Ergebnis). Der Modell-Hinweis wird als `popAsk`-Nachricht nachgereicht.
- Einstellungen (Gruppe „KI-Funktionen“): `popWeekReport*`, `popVoicesEvents*`, `popProtestLlm*`, `popPollNotes*`, `popAskEnabled/Llm/PerHour/Cost`.

## Mein Tag

Zentrale Übersicht über alles, was für einen Spieler ansteht (Modul `server/src/todo.js`, Client `public/js/today.js`).

- Client → Server (WebSocket bzw. `POST /api/action/<type>`):
  - `todo` → `{todo}` (nur lesend)
  - `todoHide {id}` → `{todo}` – Eintrag „für heute ausblenden“; gilt bis zum nächsten Handelstag (`player.todoHide = {day, ids[]}`)
  - `todoUnhide` → `{todo}` – alle Ausblendungen des Tages aufheben
  - `todoClaim {id}` → `{todo, claimed: {id, n?, xp?}}` – „Abholen“ quittiert erledigte Aufgaben (`quests`), neue Erfolge (`achievements`),
    Saison- (`recap`) und Wochenrückblick (`weekRecap`). Erfahrungspunkte werden wie bisher beim Erledigen gutgeschrieben; Abholen
    entfernt nur den Eintrag (`quest.claimed`, `player.achNew`, `player.recapSeen`, `player.weekRecapSeen`).
- Server → Client: `todo {todo}` – nur wenn sich der Stand des Spielers geändert hat (Vergleich je Spieler). Geprüft werden Spieler
  nach einer eigenen Aktion, einer Benachrichtigung oder einer Depotänderung im nächsten Takt, alle übrigen angemeldeten Spieler
  etwa alle fünf Takte (Fristen, neue Abstimmungen, Einladungen).
- **todo**: `{items[], total, groups{urgent, today, claim, watch, start}, views{<view>: n}, hidden, day, labels{group: Text}}`.
  `total` und `views` zählen nur `urgent`, `today` und `claim` (Zähler „N zu tun“ im Kopf und an den Menüpunkten).
- **item**: `{id, group, area, icon, title, detail, deadline? (ms), count?, claim?, btn?, target: {view?, tab?, symbol?, stab?, anchor?, act?}}`.
  Gruppen in dieser Reihenfolge: `urgent` (Sofort handeln), `today` (Heute fällig), `claim` (Abholen), `watch` (Im Blick behalten),
  `start` (Erste Schritte); innerhalb einer Gruppe nach Frist. `target.act`: `recap` (Saisonrückblick öffnen) oder `tutorial`.
- Bereiche (`area`): `margin` (Auslastung ≥ 80 %, gesperrtes Depot), `recalls` (Rückruf einer Wertpapierleihe), `takeover`
  (Übernahmeangebot für gehaltene Aktien, noch nicht angedient), `parliament` (Abstimmung, Misstrauensvotum, Wahl im Wahlkampf),
  `agm` (Hauptversammlung gehaltener Aktien), `ipo` (Zeichnungsfrist; letzter Tag = heute fällig), `predict` (offene Tipps),
  `battles` (Einladungen), `tournaments` (Anmeldung, Schluss innerhalb von zwei Tagen), `clans` (Einladungen), `quests`,
  `achievements`, `recap`, `holdings` (Quartalszahlen heute/zum nächsten Handelstag, Ex-Dividende zum nächsten Handelstag),
  `alerts` (heute ausgelöste Kursalarme, `player.alertHits`), `orders` (Orders, die zum Handelsschluss verfallen), `strikes`
  (Streik in der Branche gehaltener Aktien), `start` (Einsteigertipps, früher die Leiste „Nächster Schritt“).
- Neue Bereiche: `registerTodo(name, (g, player, ctx) => items[])` in `todo.js`; `ctx = {now, wall, closeAt, dayLen, dayStart(k)}`.
- Morgenbriefing per E-Mail: Block „Heute für dich zu tun“ (`list` mit `icon`, `dot` = Gruppenfarbe, `meta` = Gruppe und Frist),
  höchstens 8 Einträge, gleiche Reihenfolge (`reports.todoBlock`).

## Freunde einladen

- `GET /e/:code` → 302 auf `/?einladung=CODE` (der Client merkt sich den Code in `localStorage` `wibo.einladung` und öffnet die Willkommenskarte).
- `GET /api/invite/:code` (30/min je IP) → `{ok, kind: 'player'|'code', inviter (Name oder null), inviteOnly, registrationOpen}` bzw. `{ok: false, error, …}`. Der Einrichtungscode des ersten Admins wird hier nie als gültig gemeldet (gilt aber bei der Registrierung).
  Der Einrichtungscode gilt ebenfalls als gültiger Code (`kind: 'code'`).
- `POST /api/register` nimmt zusätzlich `invite` (Code, Groß-/Kleinschreibung egal) und liefert `invite {ok, kind: 'player'|'code'|'setup', inviter?, admin?}`.
  Bei „nur mit Einladung“ ohne gültigen Code: Fehler. Spieler-Einladung: gegenseitig befreundet, Benachrichtigung an beide, Battle-Vorschlag
  (Benachrichtigung mit `action {challenge}`).
- `GET /api/invites` (angemeldet) → `{enabled, code, link, mail {enabled, limit, left}, counts {sent, registered, active}, xp {inviter, invitee},
  list[{id, ts, channel: 'mail'|'link', hint (maskierte Adresse), status: 'verschickt'|'registriert'|'aktiv', name, regTs, activeTs}]}`.
- `POST /api/invites/mail {to, message?}` (20/h je IP) → `{ok, text, invites}`. Grenzen: `inviteDailyLimit` je Spieler und 24 h, eine Einladung je Adresse und Woche,
  Nachricht höchstens 300 Zeichen. Bereits registrierte oder abgemeldete Adressen bekommen keine Mail – die Antwort ist trotzdem dieselbe.
  Gespeichert wird nur ein HMAC der Adresse (Schlüssel `DATA_DIR/invite.key` oder `INVITE_SECRET`) und eine Kurzform für die eigene Liste.
- `GET /einladung/abmelden?t=…` (Bestätigungsseite) und `POST /einladung/abmelden` (auch One-Click per `List-Unsubscribe-Post`): signiertes Token, sperrt die Adresse dauerhaft.
- Belohnung beim ersten Handel des Eingeladenen (`player.inviteActiveAt`): XP für beide und Erfolg „Netzwerker“ (Stufen 1/3/10) – nicht bei gleicher IP bei der
  Registrierung oder gesperrten Konten, je Konto nur einmal (`player.inviteRewarded`).
- `/api/info` enthält `invites {enabled, inviteOnly, registrationOpen, setupOpen}`; `/api/admin/overview` enthält `invites` (Statistik).
- Admin: `GET /api/admin/invites` → `{stats {mails, mailRequests, registered, viaPlayers, viaCodes, active, rewarded, optouts, enabled, inviteOnly, dailyLimit},
  codes[{code, note, max, uses, revoked, created, by, players[Namen], state: 'aktiv'|'aufgebraucht'|'widerrufen'}]}`; `POST /api/admin/invites {op: 'create', uses, note}` bzw. `{op: 'revoke', code}` (im Audit-Log).
- Einstellungen (Gruppe „Spieler & Saison“): `invitesEnabled` (`INVITES=off`), `inviteOnly` (`INVITE_ONLY=true`), `inviteDailyLimit` (`INVITE_DAILY_LIMIT`, Standard 5).

## Aktienuniversum, Segmente und Indizes (ab 0.25)

- Marktdaten (`market`): `indices[{id, name, value, change}]` für `WIBO10`, `WIBOMID`, `WIBOSMALL`, `WIBOALL` (change in %).
  Jeder Aktien-Ticker trägt `seg` (`large` | `mid` | `small`) und `turnover` (Tagesumsatz in €). Die Liste `trades` wird nicht
  mehr mitgeschickt (der Client hat sie nie genutzt).
- `GET /api/index/:id` bzw. WebSocket `{type: 'indexDetail', id}` → `{index: {id, name, desc, value, change, members[{symbol, name, weight}],
  hist[{day, v}], nextReviewIn, changes[{day, up[], down[]}]}}` (`nextReviewIn` in Handelstagen, beim WIBO-10 `null`).
- `GET /api/info` enthält `segments {large|mid|small: {name, index, short}}` und `indexDefs[{id, name, seg, cap, base, desc}]`.
- `company` (Unternehmensprofil) enthält `seg`, `liq` (Liquidität, 1 = Standard; Small Caps 0,45–0,6) und
  `indexWeights[{id, name, weight}]`.
- Einstellung `ipoMaxStocks` (Höchstzahl Aktien inkl. Börsengänge): Standard 72, höchstens 100.

## Börse neu aufsetzen und Sicherungen (Admin)

- `GET /api/admin/prehistory` → `{state: 'idle'|'running'|'ready'|'applying'|'error', progress {done, total, date}, mood, moods {id: {title, desc}},
  plan {days, from, to}, result {preview {series[{id, name, points[[ts, wert]]}], events[{ts, kind, text}], stats {…}, phases[]}, retro[], days,
  startDate, endDate, seed, ms} | null, confirmText, maintenance, lastApplied}` – der Admin fragt während der Simulation sekündlich ab. Wartung gilt nur während der Übernahme (state applying).
- `POST /api/admin/prehistory {op: 'start', confirm: 'NEU AUFSETZEN', mood}` startet (bzw. würfelt neu), `{op: 'discard'}` verwirft,
  `{op: 'apply', confirm: 'NEU AUFSETZEN'}` übernimmt (Antwort zusätzlich `applied {backup, season, days, …}`). Ohne Bestätigungstext: Fehler 400.
  Audit-Log: `prehistoryStart`, `prehistoryDiscard`, `prehistoryApply`.
- Wartung: WebSocket `{type: 'maintenance', maintenance: {text, since} | null}`, `hello.maintenance`. Solange sie gilt, lehnt der Server alle
  ändernden Aktionen (Orders, Hebelprodukte, Abstimmungen …) mit dem Wartungstext ab; lesende Aktionen gehen weiter.
- Nach dem Übernehmen bzw. Wiederherstellen: `{type: 'reload', reason: 'prehistory'|'restore', text}` – der Client lädt die Seite neu.
- `GET /api/admin/backups` → `[{name, size, ts}]`; `GET /api/admin/backups/:name` lädt eine Sicherung herunter (nur Namen aus der Liste);
  `POST /api/admin/backups/restore {name, confirm: 'WIEDERHERSTELLEN'}` → `{before, restored}` (sichert vorher den aktuellen Stand).

### KI-Leitstand (Admin, `opsdesk.js`)

Zentrale Sprachmodell-Anbindung (`llmhub.js`) und Admin-Helfer. Ohne Sprachmodell, bei ausgelöster Sicherung, vollem
Budget oder Ausfall kommen Zusammenfassung und Entwürfe sofort als Vorlage aus den Kennzahlen (`by: 'vorlage'`).
Ist ein Modell verfügbar, wird der Text asynchron angefragt und ersetzt (`by: 'ki'`, solange offen `pending: true`);
der Client fragt per `GET /api/admin/ops` nach. Entwürfe werden nie automatisch verschickt.

| Methode | Pfad | Antwort |
|---|---|---|
| GET | `/api/admin/llm/status` | `status` = `{configured, available, breaker {open, until, fails, opened, lastError}, queue, running, totals {ok, failed, dropped, rejected, cached}, purposes[{name, label, perHour, used, ok, failed, fallback, lastMs, lastAt}]}` |
| POST | `/api/admin/llm/reset` | Sicherung zurücksetzen (Audit `llmReset`) → `status` |
| POST | `/api/admin/llm/test` | Verbindungstest direkt am Modell (an Warteschlange und Sicherung vorbei, ein Test gleichzeitig, Audit `llmTest`) → `{ok, configured, ms, reply?, json?, error?, model, saved, status}`; ohne eingerichtetes Modell `{ok: false, configured: false, error}` |
| GET | `/api/admin/ops` | `{summary, drafts[], kinds {wartung, saison, markt, neuerung, frei}, pending, llm {summary, drafts, auto, perHour}, status, model}`; ohne erstellte Zusammenfassung ist `summary` eine Vorschau (`preview: true`, ohne Modell) |
| POST | `/api/admin/ops/summary` | Tageszusammenfassung neu erstellen → wie `GET /api/admin/ops` |
| POST | `/api/admin/ops/draft` | Body `{kind, note? (≤ 200 Zeichen)}` → wie `GET /api/admin/ops` + `draft`; unbekannter `kind` → 400 |
| DELETE | `/api/admin/ops/draft/:id` | Entwurf verwerfen → wie `GET /api/admin/ops` |
| POST | `/api/admin/llm/probe` | Probelauf: Body `{purpose}` (Name aus `status.purposes`) → eine Beispielanfrage dieses Zwecks direkt ans Modell (am Budget, an Warteschlange und Sicherung vorbei, ohne Statistik, ein Probelauf gleichzeitig, Audit `llmProbe`) → `{purpose, label, source ('beispiel' = aus aktuellen Spieldaten \| 'letzte' = letzte echte Anfrage), template, prompt {system, user}, configured, kind ('ok'\|'abgelehnt'\|'unbrauchbar'\|'ausfall'\|'ohne'), ok, raw, parsed, text, reason, error, ms, at, styled, status}`; läuft schon einer: `{busy: true, error}`; unbekannter Zweck → 400. Ohne Modell kommen Vorlage und Prompt zurück (`kind: 'ohne'`). |

- Ablehnungsstatistik: `status.purposes[].rejects` = `[{kind ('abgelehnt' = Prüfung verworfen \| 'unbrauchbar' = Antwort ohne verwertbares JSON \| 'ausfall' = keine Antwort), reason (Kategorie), n, example (letztes Detail, z. B. die verworfene Zahl), at}]`, häufigste zuerst, höchstens 12 je Zweck (seit Serverstart). `status.purposes[].probe`: Probelauf möglich.
  Prüfungen begründen eine Ablehnung über den optionalen zweiten Parameter `validate(obj, why)` → `why('Kategorie: Detail')`.
- `GET /api/admin/ops` enthält zusätzlich `style` = `{funcs[{fn, label, keys {tone, len, hint}, tone, len, hint}], tones, lengths, hintMax, round {key, value, min, max}}` – Ton und Länge je KI-Funktion (Einstellungsgruppe „KI-Stil“, `kistyle.js`), gespeichert über `PUT /api/admin/settings {game: {...}}`.
  Standard (Ton „Wie vorgesehen“, Länge „Mittel“, kein Stilwunsch) lässt den Prompt unverändert; der Stilwunsch (≤ 300 Zeichen) wird als solcher gekennzeichnet. `kiPressRundung` (%, 0–10, Standard 2): gerundete Zahlen in Zeitung und Firmenmeldungen sind erlaubt, wenn sie eine Zahl der Fakten korrekt runden und höchstens so weit abweichen.
- Gemeinsame Prüfung der KI-Texte (`kicheck.js`, `kiIssue(text, o)` → Grund oder `null`, `kiValidate(o, next)` für `validate`): Bühne, Zeitung und Firmenmeldungen, Spielerfirmen, Politik, Märkte, Bevölkerung, Spieler-Texte, Firmenporträt, Firmengeschichte, Rückkehr-Begrüßung, Coach (Tagesnotiz, Depotfragen) und Rivalen-Sprüche nutzen dieselben Muster:
  immer Links, Selbstauskunft („als KI“, „ich bin ein Sprachmodell“), Emoji und ausgeschriebene Zahlen („drei Komma eins“, „null vier sieben acht“, „drei Prozent“, „Minus drei“, „zehn Euro“, „siebenundvierzig“ – nicht „zwei bis drei“, „eins zu eins“, „ein paar“, „einen“); je Modul echte Börsen/Indizes/Notenbanken, Länder/Städte/Institutionen, Firmen/Marken und Parteien (Namen aus Wiborien wie „Weitblick Telekom AG“ sind ausgenommen), Anlageempfehlungen und die Zahlenprüfung gegen die Daten (Rundungstoleranz `kiPressRundung` wie in der Zeitung).
  Modulregeln (z. B. Kursprognosen in den Märkten, Beleidigungen in der Politik) kommen dazu. Gründe in der Ablehnungsstatistik: „verbotenes Wort: …“, „fremder Name: …“, „Zahl als Wort: …“, „Zahl nicht in den Daten: …“, „Zahl im Text: keine Zahlen erlaubt“. Systemprompts mit Zahlen verlangen Ziffern wie in den Daten.
  Zahlenabgleich nach Wert: derselbe Wert in anderer Schreibweise ist immer gedeckt („15 €“ bei 15,00 €, „1234,5“ bei 1.234,50, „1,05“ bei der JSON-Zahl 1.05); mit Toleranz zusätzlich korrekt gerundete Zahlen mit Nachkommastelle und mindestens zwei signifikanten Stellen bis 5 % („1,1“ bei 1,05 – nicht „1,2“). Der verneinte Hinweis „keine Anlageempfehlung“ zählt nicht als Empfehlung. Firmennamen dürfen ohne Rechtsform stehen (`nameIn`).
- Zweiter Versuch (`llmhub.js`): Verwirft die Prüfung eine Antwort, fragt der Hub einmal neu – mit der abgelehnten Antwort und dem Grund als Hinweis (`retryHint`); die neue Antwort durchläuft dieselbe Prüfung und zählt aufs Stundenbudget. Hintergrundtexte (Vorrang niedrig) nur, solange höchstens `llmRetryQueueMax` Anfragen warten. Einstellungen `settings.news.llmRetry` (Standard an), `llmRetryQueueMax` (Standard 2); je Anfrage `o.retry === false`. Statistik: `status.purposes[].retried`, `rescued` (davon übernommen), `status.totals.retried`, `rescued`.
- Form statt Inhalt: `askText` nimmt den Text auch unter anderem Feldnamen („Text“, „antwort“, einziges Textfeld); `extractJson` repariert Komma am Ende, rohe Zeilenumbrüche in Zeichenketten, typografische Anführungszeichen als JSON-Zeichen und ungeschützte Anführungszeichen in einem einzelnen Textfeld. Messung: `node scripts/llmquote.mjs` (siehe BETRIEB.md).
- Zusammenfassung und Entwürfe (Meta-Eintrag `kiOps`) sowie Coach-Tagesnotizen, Stopp-Erklärungen und die letzten Antworten (`kiCoach`) überstehen einen Neustart; offene Modellanfragen gelten danach als beendet (Vorlage bleibt). Aufgeräumt wird beim Speichern und Laden (Entwürfe nach 14, Zusammenfassung nach 7, Notizen nach 4, Antworten nach 7, Stopps nach 14 Tagen).

- `summary`: `{id, by, pending, at, doneAt?, day, auto, title, text, points[{tone ('ok'|'info'|'warn'|'alert'), area, text}]}`.
  Die Hinweise (`points`) sind immer regelbasiert (Spieler, Bot-Verdacht, Fehlerberichte, Börsenaufsicht, Markt,
  Wirtschaft, Technik, Sprachmodell); das Modell formuliert nur `text`.
- `drafts[]`: `{id, kind, kindLabel, note, text (≤ 300 Zeichen), by, pending, at}` – höchstens 8, neueste zuerst; senden
  über die Admin-Aktion `broadcast`.
- Nach Handelsschluss wird die Zusammenfassung automatisch vorbereitet (höchstens alle 10 Minuten, Vorrang „niedrig“).
- Einstellungen (Gruppe „KI-Funktionen“): `opsSummaryLlm`, `opsAutoSummary`, `opsDraftLlm`, `opsLlmPerHour`
  (Budget je Zweck und Stunde, 0 = nur Vorlagen; Vorbelegung `OPS_LLM_PER_HOUR`). Zwecke: `opsSummary`, `opsDraft`.
- Die Admin-Übersicht enthält zusätzlich `newsAnalysis.hub` (= `status`).

### Text-Werkstatt der Offline-Texte (Admin, `src/routes/werkstatt.js`)

Alle Routen verlangen einen Admin (sonst 401/403); Fehler kommen als 400 mit deutscher Meldung. Regeltexte höchstens
600 Zeichen, nur geparst (nie ausgeführt). Ausführlich: docs/OFFLINE-TEXTE.md, Abschnitt 11.

| Methode | Pfad | Antwort |
|---|---|---|
| GET | `/api/admin/werkstatt` | `{zwecke[{id, gebiet, label, ki, eigene, kandidaten, aus, bewertet, proben, varianz}], varianz {laeuft, fortschritt, at, beispiele}, einstellungen {schatten, lernen, spieler, nurOffline}, summen}` |
| GET | `/api/admin/werkstatt/zweck/:id` | Einzelansicht: `{regeln[{name, varianten[{key ('Zweck/Regel~Prüfsumme'), i, text, eigen, aus, hoch, runter, faktor}]}], weitere, eigene, kandidaten, lernen, proben, varianz, daten, lernbarStelle}` |
| POST | `/api/admin/werkstatt/zweck/:id/vorschau` | Body `{n? (1–10), t?, regel?}` → `{texte[{text, titel}], baustein {regel, proben[{text, pruefung}]} \| null, quelle ('aktuell'\|'beispiel')}`; speichert nichts |
| POST | `/api/admin/werkstatt/variante` | Body `{zweck, regel, t, w? (0,1–5)}` → `{eigen, detail}`; Syntax-, Längen-, Regel- und Prüffehler → 400 (Audit `werkVariante`) |
| DELETE | `/api/admin/werkstatt/variante/:vid` | eigenen Baustein entfernen → `{detail}` |
| POST | `/api/admin/werkstatt/kandidat/:kid` | Body `{aktion: 'frei'\|'weg', regel?, t?}` → `{kand, eigen?, detail}` (Audit `werkFreigabe`/`werkVerworfen`) |
| POST | `/api/admin/werkstatt/aus` | Body `{key: 'Zweck/Regel~Prüfsumme', aus}` → `{key, aus}`; ein alter Schlüssel `Zweck/Stelle#i` wird auf die stabile Kennung umgestellt |
| POST | `/api/admin/werkstatt/bewertung` | Body `{text, gut}` → Admin-Stimme (zählt dreifach), eine je Text |
| POST | `/api/admin/werkstatt/varianz` | Body `{zwecke?, beispiele? (20–500)}` → `{laeuft, gesamt}`; Messung im Worker, eine gleichzeitig |
| GET | `/api/admin/werkstatt/auswertung?tage=7` | Auswertung der echten Texte: `{tage, bisTag, modus, schatten, summen, zwecke[{art, zweck, ki, texte, saetze, neueSaetze, eroeffnungWdh, pruefFehler, ausfall, vorlageNotfall}], abgelehnt, ohneOffline}` |
| GET | `/api/admin/werkstatt/export` | `{format: 'wibosim-offtext-werkstatt', formatVersion (2), erstellt, bausteine, aus, bewertungen}`; Import liest auch Version 1 (alte Index-Schlüssel werden umgestellt) |
| POST | `/api/admin/werkstatt/import` | Body `{daten, ersetzen?}` (bis 1 MB) → `{neu, uebersprungen, fehler[], uebersicht}` |
| POST | `/api/texte/bewertung` | Spieler (angemeldet): Body `{id?, text, gut}` → `{ok, varianten}`; `id` = Kennung aus `offId` (sonst wird der Text gesucht); eine Stimme je Text, 20 je Stunde; abgeschaltet über `offRatePlayers` |

- `GET /api/info` enthält `offRate` (Bewertung durch Spieler an/aus).
- Bewertbare Texte: In den Antworten der Aktionen `coach`, `coachAsk`, `coachHelp`, `coachResult`, `tradeJournal`, `paper`,
  `npcPress`, `briefing`, `parliament`, `government`, `population` und `inbox` (nur Wochenbriefe) sowie in den Pushes
  `parliament`/`government` tragen Objekte mit einem Offline-Text das Feld `offId: {text?, paras?, markt?, explain?}` –
  je Textfeld die Kennung für `/api/texte/bewertung`. Nur angemeldet, nur bei eingeschalteter `offRatePlayers`, nie an
  Modelltexten (`by: 'ki'`).
- Einstellungen (Gruppe „KI-Auswertung“): `offShadow` (Offline-Schattenmodus, Standard aus), `offLearn` (Lernen aus
  Modelltexten, Standard an), `offRatePlayers` (Standard an).

## Steuer, ETFs und Beteiligungen

- `portfolio.tax`: `{on, enabled, nextSeason, rate, fullRate, allowance, stock, other, paid, withheld, refunded,
  allowanceLeft, allowanceUsed, stockLossPot, generalLossPot, taxable, latent}` bzw. `{on: false, exempt: 'battle'|'fund'}`.
  `latent`: Steuer bei Glattstellung zum Bewertungskurs (Aktien, Anleihen, ETFs, Hebelprodukte zum Geldkurs, Clan-Fondsanteile
  gegen Einstand) mit Töpfen und Freibetrag; negativ = Erstattung. Grundlage der Saisonwertung (`game.rankEquity`, auch
  klassische Battles im Hauptdepot); `seasonRecap.recap` trägt dazu `grossEquity` und `latentTax`, der Saisonrückblick
  `latentTax` und `returnAfterTaxPct`.
- `portfolio.kaufkraft` (kaufkraft.js, nur Hauptdepot, sonst nicht vorhanden): `{cpi, cpiStart, priceChangePct, realReturnPct,
  inflationPct, cashLossStart, cashLossYear, yearBasis ('hist'|'rate'), yearPriceChangePct, cashDays, cashDaysHint}`.
  `cpi`: Preisindex der Welt (`macro.cpi`, wächst je Handelstag um (1 + Inflation)^(1/`daysPerYear`); ältere Welten
  beginnen bei der Migration mit 1), `cpiStart`: Index beim Start des Depots (Saisonstart, Einstieg, Zurücksetzen; Feld
  `player.cpiStart`). `priceChangePct`: Preisanstieg seit Start in %; `realReturnPct` = ((1 + `returnPct`/100) ÷ (`cpi` ÷
  `cpiStart`) − 1) × 100. `cashLossStart`/`cashLossYear` (€): Kaufkraftverlust des heutigen Bargelds gegenüber dem
  Preisniveau beim Start bzw. vor einem Spieljahr (`yearBasis: 'hist'`, aus `macro.cpiHist`); ohne vollen Jahresverlauf
  mit der veröffentlichten Inflationsrate hochgerechnet (`'rate'`). Negativ bei Deflation, 0 ohne Guthaben (ein Minus
  zählt nicht). `cashDays`: Handelsschlüsse in Folge mit mindestens 50 % Bargeld (`player.cashDays`); ab `cashDaysHint`
  zeigt der Coach den Hinweis `kaufkraft` statt `bargeld`. MCP `get_portfolio` liefert `data.kaufkraft`, `get_leaderboard`
  je Eintrag `realPct`.
- `portfolio.interest` (interest.js, Hauptdepot und Clan-Fonds): `{on, policyRate, creditRate, rebateRate, debitRate (Anteil
  p. a.), creditBase, rebateBase, debitBase (€), accrued, accruedDebit (abgegrenzt, noch nicht gebucht), earned, paid
  (gebucht in der Saison), bookDays, perYear}` bzw. `{on: false, exempt: 'battle'}`. Guthabenzins = max(0, Leitzins −
  `cashRateSpread`) auf Bargeld ohne Leerverkaufserlöse, Zinsgutschrift auf Leerverkaufserlöse = max(0, Leitzins −
  `shortRebateSpread`), Sollzins = Leitzins + `debitRateSpread` auf ein negatives freies Guthaben. Abgrenzung je Takt nach
  Kalenderzeit, Buchung alle `interestBookDays` Handelstage zum Schluss und zum Saisonende. Journal: `kind: 'interest'`
  (`side: 'interest'`, `realized` > 0, Kapitalertrag mit Abgeltungsteuer) bzw. `kind: 'debitInterest'` (`side:
  'debitInterest'`, `realized` < 0, nicht abziehbar); `price` = Satz p. a. Einstellungen (Gruppe „Zinsen“):
  `interestEnabled`, `cashRateSpread` (0,75 Pp.), `shortRebateSpread` (0,25 Pp.), `debitRateSpread` (4 Pp.),
  `interestBookDays` (5).
- `fill` und `dividend` (Server → Client) tragen `tax` (Einbehalt > 0, Erstattung < 0). Journal: `kind: 'tax'`,
  `side: 'tax' | 'taxrefund'`, `realized` = Wirkung aufs Geld.
- Ticker mit `kind: 'etf'`: zusätzlich `nav, premium, ter, divYield, exDivIn`, außerhalb der Börsenzeit `inav` (indikativer NAV: Korb zu Abendquote bzw. vorbörslicher Indikation der Bestandteile; nur wenn er vom NAV zu Schlusskursen abweicht – der faire Kurs des ETF folgt ihm). `company` für ETFs: `etf {issuer, index,
  indexName, sectors[], nav, navPrev, premium, ter, accrued, lastDist, distYield, nextDistIn, distribution, dists[],
  members[{symbol, name, sector, units, weight, change}], sectorWeights[], sinceStart {day, etf, index}, nextReviewIn}`.
- `company` für Aktien: `structure {shares, major[{name, rival, pct, qty, fundPct, level}], majorPct, playersPct,
  freeFloat, thresholds, offerAt, control}` und `stake {qty, pct, level, next, nextQty, offerQty, shares, offer, enabled,
  mandatoryOn}` (eigener Anteil).
- `order`: Erreicht die Order 30 %, antwortet der Server mit `needAck: 'offer'`; erneut senden mit `ackOffer: true`.
  Ohne ausreichend freies Geld für das Pflichtangebot: Fehler „Finanzierung fehlt“.
- `corporate.offer` bei Pflichtangeboten: `mandatory: true, bidderName, basis {maxPaid, vwap, pct}, mine`, `bidder: null`.
- Einstellungen: `taxEnabled`, `taxRate`, `taxAllowance` (Gruppe Steuern), `holdingsEnabled`, `mandatoryOffer`
  (Gruppe Beteiligungen).

## Energiedaten

- `GET /api/energy` (öffentlich): `{on, active, strength, index, pressure, z, labels, weights, power{load, price, ren, mix, days, dates, until}, gas{now, normal, dev, kw, weeks, …}, storage{now, ref, dev, refLabel, date}, effects[{sector, name, pct}], goals[…], gasPct, hist[{ts, index}], fetchedAt}` – `effects` ist eingepreist, `goals` das Ziel, dem sich die Wirkung nähert.
- `GET /api/admin/energy` (Admin): `{energy: …wie oben + zRaw, top, lastNews, feed: {running, lastRun, lastOk, nextAt, requests, error, fromCache, agsi, sources{smard|gas|storage: {name, ok, at, okAt, error}}}}`.
- `POST /api/admin/energy/fetch` (Admin): sofort abrufen (höchstens einmal je Minute, nicht bei abgeschalteten Energiedaten); Antwort wie oben.
- Einstellungen: Bereich `energy` (Gruppe „Energiedaten“): `enabled`, `strength` (`leicht|spuerbar|stark`), `intervalMin`, `historyYears`, `power`, `gas`, `storage`, `news`, `newsGapHours`.

## Börsencoach und Hilfe-Chat (KI-Funktionen)

Beide antworten sofort mit einer Vorlage (`by: 'vorlage'`). Ist ein Sprachmodell eingerichtet, frei und im Budget,
steht in der Antwort `pending: true`; der Modelltext kommt danach als Nachricht `coachAnswer` (`by: 'ki'`). Scheitert
das Modell, kommt dieselbe Nachricht mit `pending: false` und der Vorlage. Das Modell formuliert nur, alle Zahlen
stammen aus dem Spiel. Alle Aktionen nur angemeldet, über WebSocket oder `POST /api/action/<name>`.

- `coach` (nur lesend): `{coach: {enabled, helpEnabled, day, llm, note {at, day, text, by, pending}, tips[{id, level:
  warn|hint|good, topic, title, text, symbol?}], quota {left, perHour, ok, llm}, answers[]}}`. Die Tagesnotiz gilt bis
  zum nächsten Handelsschluss; zum Handelsschluss wird sie für aktive Spieler vorab erzeugt.
- `coachAsk` `{q}` oder `{tip}`: Frage zum eigenen Depot bzw. „Erklären“ zu einem Hinweis →
  `{answer {id, kind: 'coach', q, text, by, pending, tip, limited?}, quota}`.
- `coachHelp` `{q}`: Frage zum Spiel, beantwortet aus Handbuch, Glossar und Bereichshilfen (Stichwortsuche) →
  `{answer {id, kind: 'help', q, text, items[{title, kind, text, ref {term|help|book}}], by, pending, limited?}, quota}`.
- `coachResult` `{id}` (nur lesend): gespeicherte Antwort nachladen (`{answer}` oder `{answer: null}`).
- Server → Client: `coachAnswer {answer}` (ersetzt die Antwort mit gleicher `id`), `coachNote {note}` (neue Tagesnotiz).
- `limited: true`: Fragenkontingent des Spielers für das Modell aufgebraucht, Antwort aus der Vorlage.
- Einstellungen (Gruppe „KI-Funktionen“): `coachEnabled`, `coachLlm`, `coachLlmPerHour`, `coachHelpEnabled`,
  `coachHelpLlm`, `coachHelpLlmPerHour`, `coachAskPerPlayer`. Zwecke im KI-Status: `coach`, `coachHilfe`.
## Presse: Firmenmeldungen und Börsenzeitung

- Firmenmeldungen: Zu Unternehmensmeldungen (Zahlen, Gewinnwarnung, Rating, Kapitalmaßnahmen, Fusion, Abspaltung, Split,
  Rückzug, Pflichtangebot, Börsengang) formuliert das Sprachmodell nachträglich einen kurzen Meldungstext. Die Meldung erhält
  dann `press {text, by: 'ki'}`; ohne Modell bleibt es beim Titel (Vorlage). Server → Client: `newsText {id, press}`.
- Börsenzeitung „Die Schlussglocke“: Nach jedem Handelsschluss erscheint eine Ausgabe (sofort aus Spieldaten; das Modell
  ersetzt Aufmacher, Marktbericht, Politik und Kommentar, sobald geprüfte Texte da sind). Jede Zahl im Modelltext muss in
  den Spieldaten vorkommen, sonst bleibt die Vorlage.
- Ausgaben nach Kalender (Zeitzone `timezone`, im Turbo keine): **Wochenendausgabe** samstags (Wochenrückblick: Indizes im
  Wochenvergleich, Gewinner/Verlierer und Branchen der Woche, Meldungen seit dem Freitagsschluss, Wochenendhandel, Spieler der
  Woche mit Battles/Turnieren, Politik der Woche, Termine der kommenden Woche, Wochenkommentar), **Sonntagsausgabe** (Termine der
  Woche aus dem Ereigniskalender, Erwartung für Montag mit vorbörslicher Indikation, Rohstoffen und WiboCoin, Hintergrund im
  Wochenwechsel: Firmenporträt, Branchenblick oder Rivalen-Interview), **Feiertagsausgabe** an börsenfreien Werktagen (Rückblick
  auf den letzten Handelstag, Meldungen seither, nächster Handelstag) und **Morgenausgabe** an Handelstagen in der Vorbörse
  (Meldungen der Nacht, vorbörsliche Indikationen, Termine des Tages). Jede Art erscheint je Kalendertag höchstens einmal (Zustand
  `press.sched` im Meta-Stand, übersteht Neustarts); eine Ausgabe, die mehr als 4 Stunden überfällig ist, entfällt.
  Wochenbasis des Rückblicks: Vortagesschlusskurse beim ersten Handelsschluss der Woche (`press.wk`).
- Client → Server: `paper` (`id?`) → `{paper: {name, claim, enabled, issue, archive[{id, nr, day, date, kind, edition, season, ts, headline, by}]}}`.
  Ohne `id` die neueste Ausgabe (gibt es noch keine, entsteht eine Vorabausgabe aus dem aktuellen Stand).
  `issue` (alle Arten): `{id, nr, day, date (Kalendertag YYYY-MM-DD, Turbo T…), season, ts, kind: abend|vorab|wochenende|sonntag|feiertag|morgen,
  edition ("Abendausgabe" …), claim?, name, by: ki|vorlage, index {value, change}, indexLabel?, lead {kicker, title, text, by, symbol?}, comment? …}`.
  Abend/Vorab (`id` = `<Saison>-<Handelstag>`): `breadth {up, down, flat}, market {title, text, by}, movers {up[], down[]} ({symbol, name, last, change}),
  sectors[{name, change}], briefs[{symbol, title, id, s}], politics {title, text, by}, comment {title, text, by},
  macro {rate, inflation, gdp, unemployment} | null`.
  Nach Kalender (`id` = `<Saison>-<Art>-<Datum>`): Textteile `week`, `review`, `night`, `monday`, `weekend`, `players`, `events`,
  `politics`, `next`, `feature {kicker, title, text, by, symbol?}` (je nach Art), dazu `indices[{id, name, value, change}]`,
  `movers` mit `moversLabel {title, up, down, col, price}`, `sectorList[{name, change}]`, `briefs[{symbol?, title, id, s}]`,
  `assets[{symbol, name, last, change, kind}]`, `agenda {title, items[{ts, when, kind, title, detail, n?}]}`, `holiday` (Feiertag).
  Ältere gespeicherte Ausgaben ohne `kind`/`date` werden beim Laden als Abendausgabe mit dem Kalendertag ihres `ts` übernommen.
- Server → Client: `paper {id, nr, day, kind, edition, headline, update?}` – neue Ausgabe bzw. Modelltexte nachgereicht.
- Abo je Spieler: `notifyPrefs.paper {abend, wochenende, sonntag, feiertag, morgen}` (Vorgabe: alle an außer `morgen`) – steuert
  Hinweise (Kategorie „Zeitung“) und den Mailversand (zusätzlich zu `notify.paper`); gelesen werden können alle Ausgaben im Archiv.
  Gespeichert über `PUT /api/me` (`{notifyPrefs}`).
- Einstellungen (Bereich `game`, Gruppe „KI-Funktionen“): `pressNewsLlm`, `pressNewsPerHour`, `pressPaper` (Hauptschalter),
  `pressPaperAbend`, `pressPaperWochenende` + `pressPaperWochenendeAt` (10:00), `pressPaperSonntag` + `pressPaperSonntagAt` (18:00),
  `pressPaperFeiertag` + `pressPaperFeiertagAt` (10:00), `pressPaperMorgen` + `pressPaperMorgenMin` (30 min vor der Eröffnung,
  frühestens zur Vorbörse), `pressPaperLlm`, `pressPaperPerHour`, `pressPaperKeep` (Archiv: Ausgaben der letzten so vielen
  Kalendertage, Standard 8, höchstens 3 je Tag), `pressPaperMailWaitSec`.
- **Firmen der Woche** (`kind: firmen`, `src/firmweek.js`): Wochenzeitung sonntags um `pressPaperFirmenAt` (11:00, im Turbo
  keine), Schalter `pressPaperFirmen`. Bis zu 6 Geschichten aus den Unternehmen der Woche (Vorstandswechsel, Wende, Abstieg,
  Lebenszyklus, Strategie, Umbau-Fortschritt, Aktivisten, Prognose angehoben/gesenkt, Produkttermine, Übernahmen), je Firma eine,
  dazu Zeugnisse (beste/schwächste Vorstandsnote). Felder: `lead`, `comment`, `storyKeys` (`s1`…`s6`), je Geschichte
  `{key, symbol, name, sector, topic, topicLabel, title, text, by, pol, weekChange, cont {weeks, prevTitle, since} | null}`,
  `follow[{symbol, name, title, text}]` („Was wurde aus …?“ – Geschichten der Vorwoche ohne neues Ereignis), `grades[{symbol, name, grade, label, ceo}]`,
  `week`, `index`, `indexLabel`. Geschichtsfäden über Wochen (`cont`, „Fortsetzung von letzter Woche“) stehen im Meta-Stand unter
  `press.fw {key, threads, prev}`. Das Sprachmodell schreibt Aufmacher, Geschichten und Kommentar mit derselben Prüfung wie die
  übrigen Ausgaben (Zahlen aus den Fakten, keine anderen Firmennamen); ohne Modell bleibt die Vorlage.
  Abo: `notifyPrefs.paper.firmen` (Vorgabe an).

## Erlebnis: Während du weg warst, Leserbriefe, Saisonziele

- „Während du weg warst“ (`away.js`): Beim Schließen der letzten Verbindung merkt sich der Server Depotwert, Rang und gehaltene
  Werte. Damit ein Absturz nichts verliert, schreibt der Server etwa alle 300 Takte für verbundene Spieler einen Zwischenstand
  (Spielerfeld `awayLive`); fehlt beim Start ein Abschied, wird er daraus rekonstruiert (`awaySnap.restored = true`).
  Client → Server nach der Anmeldung: `away` → `{away: null | {since, at, hours, depot {before, now, diff, pct} | {seasonChanged, now},
  rank {before, now, of}, orders {filled, buys, sells, realized, list[], stops, stopList[], expired}, dividends {n, sum},
  corp[{id, symbol, kind, title, ts, s}], laws[{title, ts}], social {dms, inbox, invites}, papers[{id, nr, day, headline}],
  line {text, by: ki|vorlage}, empty}}` (nur nach mindestens `expAwayHours` Abwesenheit). `awayAck` bestätigt (danach `null`).
  Server → Client: `awayLine {line, at}` – Einleitungssatz des Sprachmodells nachgereicht.
- Leserbriefe (`letters.js`): `letterSend` (`text`, 15–400 Zeichen, einer je Spieler und Kalendertag, keine Links/Beleidigungen)
  → `{letter, letters}`; `letterMine` → `{letters: {enabled, max, canSend, list[{id, text, ts, status: new|ok|no|printed, refNr, printedIn}]}}`.
  In der Zeitung: `issue.letters[{id, name, text}] | null`.
- Admin: `GET /api/admin/letters` → `{enabled, perIssue, open[], done[], approved, llm}`; `POST /api/admin/letters/:id`
  (`{action: ok|no|new}`); `POST /api/admin/letters/suggest` → Vorauswahl (`sugg {why, by}` je Brief, `suggestedBy: ki|vorlage`) –
  nur ein Vorschlag, entschieden wird per `:id`.
- Saisonziele (`seasongoals.js`): `goals` → `{goals: {enabled, season, seasonDay, pickDays, canPick, max, xp, minTrades, list[], picked[],
  progress[{id, title, icon, desc, state: ok|open|failed, value, pct}], done}}`; `goalsPick` (`ids[]`, bis Tag `expGoalsPickDays`).
  Ziele: `index`, `drawdown`, `sectors`, `nolever`, `hitrate`. Saisonrückblick: `review.goals {final, list[], hits}`.
  Abzeichen `goal_first`, `goal_double`, `goal_five`; „Mein Tag“: `target.act = 'seasonGoals'`.
- Einstellungen (Bereich `game`): `expAway`, `expAwayHours`, `expLetters`, `expLetterMax`, `expLettersPerIssue`, `expGoals`,
  `expGoalsPickDays`, `expGoalsMax`, `expGoalXp`; KI-Funktionen: `expAwayLlm`, `expLettersLlm`, `expLlmPerHour`.

## Stufen, Kursalarme in Prozent und weitere Befehle

- Stufen (`unlocks.js`, Tabelle `public/js/unlocks.js`): `unlView` → `{unl}`; `unlOptOut {confirm: true}` → `{unl}` (alles sofort frei,
  nicht umkehrbar). `profile.unl = {on, all, legacy, optOut, allOpen, level, xp, levelXp, nextXp, trades, days,
  features[{id, req {level, trades, days, onb}, open, at, miss {level?, trades?, days?}}], next}`. Gesperrte Befehle antworten mit
  einer deutschen Fehlermeldung („… wird ab Stufe X freigeschaltet …“). Server → Client: `unlock {ids[], unl}`.
  Navigation: Bereiche mit `navLock` (Battles, Clans) tragen ein Schloss „ab Stufe X“, solange die Funktion gesperrt ist.
- Aufgaben (`quests`): Einträge können `feat` tragen (benötigte Funktion). Gestufte Spieler bekommen keine Aufgaben gesperrter
  Funktionen; vergebene ohne Fortschritt werden einmal je Tag durch freie ersetzt, begonnene bleiben gültig. `text` ist bei
  gestuften Spielern ggf. die vereinfachte Fassung (z. B. Stopp-Aufgabe nur mit Stop-Loss).
- Kursalarme: `alertAdd {symbol, price?, note?, mode?: price|cost|day, pct?, dir?: above|below|both}` – `cost` = ±`pct` % gegenüber dem
  Einstand (nur mit Position, einmalig), `day` = Tagesbewegung über `pct` % (höchstens einmal je Handelstag), `pct` 0,5–50.
  `alertEdit {id, price?, note?, pct?, dir?}` → `{alerts[]}`. Server → Client: `alert {symbol, price, target, dir, mode?, pct?, pdir?, move?, note?}`
  (`pdir` = Richtung der Marke, `move` = Bewegung in %).
- Kurschart: `myTrades {symbol}` → `{trades}` – eigene Käufe und Verkäufe des Werts in der laufenden Saison („Meine Trades“).
- Chart-Zeichnungen (chartdrawings.js, Tabelle `chart_drawings`, je Spieler und Wert eine Zeile): `drawings {symbol}` → `{symbol, drawings[]}`; `drawingsSave {symbol, drawings[]}` → `{symbol, drawings[]}` ersetzt die Liste des Werts (leere Liste löscht sie). Eine Zeichnung: `{id (4–12 Zeichen a–z/0–9), k: 'trend'|'hline'|'rect'|'fib', a: {t, p}, b?: {t, p}, c?: Farbindex 0–4, x?: 'c'|'d' (nur Trendlinien: Kerzenraster der Ansicht, in der sie gesetzt wurde – Minuten- bzw. Tageskerzen), u?: 2–1440 (nur bei `x: 'c'`: Minutenkerzen je Balken der Ansicht), al?: {dir: 'up'|'down', st: 'armed'|'fired', at?, px?}}` – Punkte als Zeit (ms) und Preis. Grenzen (chartdraw.js): höchstens 30 Zeichnungen je Wert, Zeichnungen bei höchstens 40 Werten, höchstens 10 scharfe Linienalarme (nur `hline` und `trend`) über alle Werte. Den Alarmzustand führt der Server: ein ausgelöster Alarm bleibt ausgelöst, bis Lage oder Richtung der Linie sich ändern oder der Client `al.arm: true` schickt („Neu scharf“). Geprüft wird alle zwei Takte im fortlaufenden Handel und einmal zur Eröffnung (Kurslücke); ausgelöst wird nur beim Kreuzen (vorher auf der anderen Seite), einmalig. Trendlinien werden wie im Chart gerade über die Kerzenpositionen verlängert (Raster `x`: `'c'` Minutenkerzen des Speichers, mit `u` (2–1440) in feste Zeitblöcke von `u` Kerzenlängen gebündelt wie in 1W bzw. im gebündelten 1T; `'d'` Tageskerzen samt laufendem Tag mit festem Zeitpunkt „letzter Schluss + mittlerer Tagesabstand“; ohne `x` Minutenkerzen, wenn sie bis zum ersten Anker zurückreichen, sonst Tageskerzen) – Nächte und Wochenenden ohne Kerzen zählen nicht mit. Geprüft wird der Linienkurs der Kerze, in der „jetzt“ liegt (`'c'`: Minutenkerze ab ihrem Beginn, in einer Lücke die nächste; `'d'`: der laufende Handelstag), chartdraw.js `trendLevel`. Andere Ansichten zeichnen die Linie mit denselben Regeln über ihre eigenen Kerzen (`trendPath`, Raster aus `chart` mit `grid: true`), sodass Linie und Alarm überall übereinstimmen. Bei Splits und Kapitalmaßnahmen werden die Preise umgerechnet, beim Löschen des Spielers die Zeilen entfernt.
- Einstieg und Journal: `onbSkip` → `{onb}`; `tradeJournal` → `{tradeJournal}`. Darin `interest` (Guthabenzins minus Sollzins) und
  `total` (Erträge gesamt der Saison, gleich `realized` im Depotkopf); `total − net − dividends − interest` ist der Rest
  (Bußgelder, Spenden, Anteile). Das eigene Profil nennt mit `rmPaired`, ob ein reMarkable gekoppelt ist.
- Indizes und Kalender: `indexDetail {id}` → `{index}`; `dayDates` → `{days}` (Handelstag → Datum).
- Hebelprodukte: `derivs {symbol}` → `{derivs}` (mit `spot` und `spotSrc`: `'last'` im Börsenhandel und nachts, `'evening'` im Abend-/Wochenendhandel – dann bepreist der Emittent an der Mitte des Market Makers im Basiswert, beim WIBO-10 am Stand aus diesen Mitten; Produkte ebenso mit `spotSrc`, fällige mit `settleRef{kind ('vwap' = Durchschnittskurs | 'close'), min, close}`); `derivKO` trägt `venue: 'evening'` bei einem Knock-out an der Abendmitte, `derivExpiry` `ref, refKind, guarded?` (Durchschnittskurs bzw. Schutz nach eigenem Handel); `derivQuote {id}` → `{deriv}` (Optionsscheine und Turbos mit `event{add, pct, items[{kind, label, at, day, jumpPct, detail?}]}` – Ereignisaufschlag vor Terminen, bei Optionsscheinen zusätzlich `sigmaBase`, bei Turbos `askOnly: true`; `sigma` eines Optionsscheins ist die implizite Vola seines Basispreises mit Put-Skew – tiefere Basispreise höher, BALANCING.md 59.7); `derivOrder {id, side, qty, account?, limit?, ack?, clientId?}` → `{order}`.
- Direktnachrichten: `dmList` → `{dms}`; `dmThread {with}` → `{thread}`; `dmSend {to, text}` → `{…, dms}`;
  `dmAct {with, op: read|unread|star|unstar|archive|unarchive|delete}`, `dmBlock {with}`, `dmUnblock {with}`,
  `dmPolicy {policy: all|friends|none}` → `{dms}`; `dmReport {id, reason?}`.
- Posteingang: `inboxAct {ids[], op: read|unread|star|unstar|archive|unarchive|delete}` → `{inbox {items, unread}, n}`.
- Gemeinsamer Anschluss: `ipShare` → `{ipShare {on, shared, state: offen|wartet|liegtvor|frei, until, request, rejectedAt, reasons}}` (nie Namen
  oder Anzahl anderer Konten); `ipShareRequest {reason: familie|wg|schule|arbeit|sonst, text?}` und `ipShareWithdraw` → `{ipShare}`.
  Admin: `POST /api/admin/multi/allow {key, until: saison|30d|immer}` bzw. `{group, label, until}`, `POST /api/admin/multi/reject {key, why}`,
  `POST /api/admin/multi/revoke {key}` bzw. `{group}` – jeweils → Ansicht wie `GET /api/admin/multi`.

## Firmenporträt

Eine ausführliche, druckbare Seite je Aktie mit fünf Reitern (`src/portrait.js`, Client `public/js/portrait.js`, Bausteine
`public/js/firmpublic.js`). Nur lesen, auch ohne Anmeldung.

- `portrait {symbol}` (nur lesend, WebSocket oder `POST /api/action/portrait`) → `{portrait}` mit
  `symbol, day, generatedAt, dated, head {symbol, name, sector, sectorName, desc, founded, hq, employees, ipo {day, price}|null,
  index, indexId, seg, indices[], last, prevClose, change, shares, mcap, rating, outlook, listed, delisted {day, ts, reason, reasonText,
  price, byName, …}|null}`, `kpi {epsTTM, pe, sectorPe, revenueTTM (Mio. €), netIncomeTTM, margin, growth, payout, lastDividend,
  divYield, netDebt, lev, icr, eqRatio, pb, roe, nextEarningsIn, …}`, `quarters[{label, day, revenue, netIncome, margin, eps, est,
  surprise, pe, div (rechnerisch), debt, netDebt, lev, rating}]` (älteste zuerst, höchstens 12), `years[]` (je vier Quartale),
  `price {series [[Tag, Schluss]], index [[Tag, Stand]], sector [[Tag, Start = 100]], year {high, low}, season {high, low}, vola,
  volaNow, cmp[{key: m|q|s|y, label, days, stock, index, sector}] (Prozent), indexName, sectorCount}`, `owners {top[], major[],
  freeFloat, playersPct, thresholds[], shortQty, shortPct, lending {pool, used, util, rate, hardToBorrow}}|null` (null, wenn nicht
  mehr notiert), `chronicle {items, total}`, `agm[{endsAt, voters, results[{title, ok, share}]}]`, `agmOpen[]`, `bonds[{symbol,
  name, coupon, last, yield, matDay, matIn, status, fixed}]`, `split`, `corporate {offer}`, `news[]` (wichtigste nach Stärke),
  `sectorNews[]`, `analyses[]` (öffentliche Analysen der Spieler), `env {rate, inflation, gdp, sens {rate, gdp, oil, gas, fx},
  policy[], outlook, energy, ministry}`, `peers[]` und `self` (Branchenvergleich), `fazit {text, by: ki|vorlage, pending}|null`,
  `npcPress[]` (Ad-hoc- und Pressemitteilungen der Firma im Wortlaut, neueste zuerst; siehe „Mitteilungen der Firmen“).
- Das Paket wird je Symbol, Handelstag und Zeitfenster (`prtCacheSec`) zwischengespeichert. Das Fazit kommt sofort als Vorlage;
  ist ein Modell eingerichtet, steht `pending: true` und der Client fragt nach einigen Sekunden erneut. Modell-Fazits werden je
  Firma und Handelstag gespeichert und streng geprüft: keine Kauf-/Verkaufsempfehlung, kein Kursziel, nur Zahlen aus den Daten.
- Teilbare Adresse: `GET /firma/:symbol` leitet auf `/#firma/SYMBOL` um; der Client öffnet dort das Porträt.
- Einstellungen (Gruppe „KI-Funktionen“): `prtFazit` (Fazit zeigen), `prtFazitLlm`, `prtFazitPerHour`, `prtCacheSec`. Zweck im
  KI-Status: `prtFazit`. MCP: Werkzeug `get_company_portrait`.

## Spielerfirmen

Spieler gründen eigene Firmen, führen sie als Vorstand und bringen sie an die Börse (`src/firm.js`, Regeln in `src/firmmodel.js`,
Client `public/js/firm.js`, Ansicht „Meine Firma“ = `#gruender`).

- Aktionen (WebSocket, `POST /api/action/:name`):
  - `firmView` (nur lesend) → `{firm}` mit `day, enabled, rules {minLevel, minCapital, maxCapitalPct, scale, maxPerSeason, seasonUsed,
    maxActive, active, ipoMinQuarters, ipoMinRevenue, lockDays, windowDays, dealMaxPct, maxStakePct, minJoin, quarterDays}, catalog
    {price[], invest[], focus[], debt[], guidance[], capital[], payouts[]}, canFound[] (Gründe, leer = möglich), maxCapital, level,
    sectors[{id, name, freeMarks[], neighbors[]}], hqs[], legalForms[], invites[], firms[] (alle aktiven), firm` (eigene Firma oder
    `null`: Steckbrief, Inhaber, Hebel, Vorstand, Quartale, Bilanz, Bewertung, Börsengang-Prüfung, Handelsfenster, Glaubwürdigkeit,
    Beschlüsse, Eigengeschäfte).
  - `firmInfo {symbol}` (nur lesend) → `{firmInfo}`: öffentliche Angaben (Gründer, Gründergruppe, Haltefrist, Strategie,
    Glaubwürdigkeit, Eigengeschäfte, Beschlüsse).
  - `firmFound {name, legal, sector, hq, desc, mark?, capital, levers {price, invest, focus, debt}}` → `{firm}`.
  - `firmInvite {name}` (nur Gründer, nur Freunde oder Clan-Mitglieder, vor dem Börsengang), `firmJoin {id, amount}`,
    `firmDecline {id}` → `{firm}`.
  - `firmDecide {price?, invest?, focus?, debt?, payout?, guidance?, capital? ('keine'|'rueckkauf'|'kapitalerhoehung'), expand?}`
    → `{firm}`; einmal je Quartal nach den Zahlen; `payout`, `guidance` und `capital` erst nach dem Börsengang.
  - `firmIpo {float (0,25–0,5), payout}` → `{firm}`; startet eine Zeichnung über `ipo.announceFirm` (`pending[].source: 'firm'`,
    `pending[].firm {id, founder, float, facts}`).
  - `firmDeal {side: 'buy'|'sell', qty}` → `{firm}`; Eigengeschäft über das Gründerregister (Handelsfenster, Deckel, öffentlich).
  - `firmDissolve {confirm: true}` → `{firm}`; nur vor dem Börsengang.
- Gründer und Mitgründer können die eigene Aktie nicht über `order` handeln und nicht beim eigenen Börsengang zeichnen
  (Fehlermeldung „Insiderregel …“).
- Zusätzliche Felder: `ticker.founder` (Name des Gründers bei notierten Spielerfirmen), `company.firm` (wie `firmInfo`),
  `portrait.head.founder`, `portfolio.firmValue` (Beitrag der Gründerbeteiligung zum Depotwert: Wert minus Stand zum Saisonbeginn).
- Buchungen: `kind: 'firm'` mit `side` `found|join|stakeSell|stakeBuy|payout` und Betrag mit Vorzeichen in `cash`; Dividenden auf
  die Beteiligung als `kind: 'dividend'` mit `firm: true`.
- Posteingang: Meldungsart `firm` (Kategorie „Firmenmeldungen“), `action.view: 'gruender'`.
- Admin: `GET /api/admin/firms` → Übersicht `{enabled, seasonUsed, maxPerSeason, maxActive, firms[], log[], day}`; Admin-Aktion
  `firmClose` mit `value: {id}` (Startups und notierte Firmen). Spieler löschen löst die Firma eines Gründers vor dem Börsengang auf.
- MCP: Werkzeuge `list_player_firms {symbol?}` (mit Ad-hoc-Meldungen, Hinweisen der Aufsicht, Lobbyregister, Hauptversammlung,
  Analysten und Rang) und `player_firm_ranking` (Unternehmer der Saison, Ruhmeshalle), beide nur lesen.
- Einstellungen (Gruppe „Spielerfirmen“): `firmEnabled` (`FIRMS=off`), Mindeststufe über `unlFirmLvl` (Stufen, Vorgabe 8), dazu `unlFirmTrades` und `unlFirmDays` (je 10), `firmMarketValue` (Anteilswert vor dem Börsengang marktnah statt Buchwert), `firmListedKdPp` (Zinsvorteil notierter Firmen), `firmMinCapital`, `firmMaxCapitalPct`,
  `firmScale`, `firmMaxPerSeason`, `firmMaxActive`, `firmIpoMinQuarters`, `firmIpoMinRevenue`, `firmLockupDays` (0 = eine Saison),
  `firmWindowDays`, `firmDealMaxPct`, `firmMaxStakePct`, `firmMinJoin`, `firmCofounderMax`; Schritt B: `firmPayMax`,
  `firmInsideEvents`, `firmTakeovers`, `firmInsolvency`, `firmLobbyEnabled`, `firmLobbyScandal`, `firmRivalMax`, `firmRivalChance`.

### Spielerfirmen, Schritt B (`src/firmgov.js`, `src/firmbot.js`)

- `firmAdhoc {kind, size}` → `{firm}`: Ad-hoc-Meldung nur aus Bausteinen (`kind`: `grossauftrag|produkt|kooperation|prognose_hoch|
  prognose_runter|warnung`, `size`: `leicht|deutlich|stark`), höchstens zwei je Quartal. Verschiebt den Konsens um Größe × Vertrauen;
  die nächsten Zahlen prüfen die Deckung (`firm.adhoc[].status`: `open|covered|uncovered`).
- `firmAgm {dividend?, capital?, split?, pay?, convene?}` → `{firm}`: Anträge für die Hauptversammlung (Werte aus
  `catalog.agmDiv/agmCap/agmSplits`, Vergütung bis `firm.gov.payCap`), `convene: true` beruft sofort ein.
- `firmOffer {rec?: 'annehmen'|'ablehnen', tender?: boolean}` → `{firm}`: Empfehlung des Vorstands zu einem Übernahmeangebot bzw. einer
  Fusion; `tender` dient die eigenen Anteile an (nur Übernahmeangebot).
- `firmWithdraw {confirm: true}` → `{firm}`: Rückzug von der Börse (Grund `withdrawal` in `delist.js`).
- `firmLobby {id, dir: 1|-1}` → `{firm}`: Lobbyarbeit zu einer Vorlage im Parlament (`parliament.lobbyReg[]`, `pipeline[].lobby`).
- `firmRanking` (nur lesend) → `{firmRanking: {day, season, rows[], fame[], firms[], league}}` (`firms[]` = alle aktiven Spielerfirmen wie in
  `firmView`; Client: Aufgaben & Ligen → „Unternehmer“). `league` (`firmleague.js`): Unternehmer-Liga `{year, from, to, done, rows[]
  {rank, name, firm, pts, live, total, seasons}, live{Symbol: Punkte}, hall[] {year, top[], laud{text, by}}, pts, claim{on, pct, days,
  prem, mine, against}}` – `mine`/`against` nur für den angemeldeten Spieler (eigener Vorkaufsvorsprung bzw. gegen die eigene Firma).
- `firmLeague {op: 'bid', prem}` (Übernahmeangebot der eigenen notierten Firma mit Vorkaufsvorsprung, Aufschlag in %) bzw.
  `{op: 'defend', kind: 'kapital'|'ritter'}` (Abwehr des Gründers) → `{firmRanking}`.
- `firmView {lite?, rev?}`: Mit `lite: true` ohne Kataloge (`catalog`, `ctlCatalog`, `hqs`, `legalForms`; mit eigener Firma auch
  ohne `sectors`) und mit Prüfsumme `rev`; stimmt `rev` mit dem übergebenen überein, kommt nur `{same: true, rev}`. Alle
  Firmenaktionen nehmen `lite: true` an und antworten dann ebenso schlank.
- `firmCatalog` (nur lesend) → `{firmCatalog: {rev, catalog, ctlCatalog, hqs, legalForms, sectors}}` – einmal je Sitzung laden
  (Client: `localStorage` `wibo.firmCatalog`).
- `firmFound` nimmt zusätzlich `region` (Hauptstandort, Schlüssel aus `ctlCatalog`-Regionen); `legal` nur `AG` oder `SE`.
- Startprodukte: Jede neue Gründung bringt 2–3 Produkte aus dem Stammgeschäft mit (`firmStartProducts`, Standard 3: drei ab
  `rules.startCap3` Einlage, Pharma und darunter zwei; 0 oder 1 schaltet ab). Sie stehen normal in `firm.depth.products[]` mit
  `start: true`; ihr ungepflegter Lebenszyklus ist im Gewinnniveau eingeplant (Konsens bei der Gründung unverändert).
  `firmView.rules` trägt dazu `startProducts` und `startCap3`. Bestehende Firmen bekommen keine Startprodukte.
- Startbonus: Das erste Projekt einer neuen Gründung trägt `fast` (Faktor auf die Laufzeit je Stufe,
  `depthCatalog.firstProjT` = 0,75) in `firm.ctl.projects[]`; Kosten und Chancen wie sonst.
- Push `{type: 'firmRev'}` an alle Inhaber nach jedem Firmentag – der Client lädt dann (schlank, mit `rev`) nach.
- `firm.info` (eigene Firma) zusätzlich: `todo[] {id, level: warn|hint|idea, title, text, due, area, founder}` („Jetzt
  entscheiden“), `recent[] {day, title, text, tone: good|bad|info, area}` („Zuletzt passiert“, höchstens 12), `cash {from, to, op,
  rows[{key, label, v}], rest}` (Geldfluss seit dem letzten Bericht). `info.reports[]` haben `bk`/`prevBk` (Sondereffekte) und
  `cash`. `quarters[]` liefern `op` (operativ), `sp` (Sondereffekte) und `profit = op + sp`, festgeschrieben beim Bericht.
- Bereiche in der Adresse: `#gruender/<bereich>[/<unterbereich>]` mit `uebersicht, vorstand/{sitzung, aufsicht}, geschaeft/{produkte,
  kunden, einkauf, lage}, personal/{belegschaft, fuehrung}, finanzen/{kasse, ergebnis}, berichte/{quartale, wachstum}`; ältere
  Adressen (`vorstand/hv`, `finanzen/bilanz` …) leiten auf Seite und Abschnitt (`ALIAS` in `firmareas.js`). Benachrichtigungen (`action: {view: 'gruender', area}`) und Web-Push öffnen den Bereich.
- `firm` (eigene Firma) zusätzlich: `adhoc[], notices[], lobby[], scandals, reputation, refused, payTotal, lastAgm, coverage, rank, tsr,
  rival, lobbyBills[]` und `gov` (nur notiert, vertraulich): `adhocLeft, adhocOpen, inside[], proj, agmPlan, payCap, agmOpen, agmHeld,
  agmEnabled, offer, withdraw, lobbyCost`. `firmInfo`/`company.firm` enthalten den öffentlichen Teil.
- Buchungen: Vorstandsvergütung `kind: 'firm', side: 'pay'`; Bußgeld der Börsenaufsicht `kind: 'fine'`.
- Firmenende `firm.ended.reason`: `aufgeloest|insolvenz|delisted|admin|uebernahme|fusion|rueckzug|neustart`.
- Admin: `firmClose` beendet auch notierte Firmen (Börsenrückzug zum letzten Kurs, Auszahlung des Beteiligungswerts);
  `POST /api/admin/prehistory {op: 'apply', confirm, dissolveFirms?}` – ohne `dissolveFirms` werden Spielerfirmen übernommen und
  neu bewertet.

### Spielerfirmen, Schritt C (`src/firmops.js`, `src/firmmarket.js`, Regeln `src/firmrules.js`)

Alle Aktionen über `POST /api/action` (bzw. WebSocket), nur der Gründer, Antwort `{firm}` (eigene Firma), sofern nicht anders
angegeben. Kosten und Erträge sind in Quartalsgewinnen der Firma bemessen und wirken nur über die Unternehmenszahlen.

- `firmProject {op: 'start'|'budget'|'accel'|'stop', size?: 'klein'|'mittel'|'gross', budget?: 'knapp'|'normal'|'hoch', id?}`:
  Produktprojekte (Stufen `std`: Forschung, Test, Markteinführung; Pharma: Phase I–III), höchstens `firmProjMax` gleichzeitig.
  Großprojekte brauchen bei notierten Firmen den Aufsichtsrat. Lieferkette Stufe 0: `succOf?` (Produkt-ID aus
  `firm.depth.succCands`) macht das Projekt zum Nachfolger eines eigenen Produkts (Erfahrungsübertrag, das alte Produkt geht bei
  der Markteinführung in den Auslauf); `firmStageOpt` nimmt an der letzten Stufe zusätzlich `cls?: 'guenstig'|'mittel'|'hochwertig'`
  (Preisklasse, Vorschlag in `pick.cls`).
- `firmCrisis {option}`: Antwort auf die laufende Krise (`firm.ctl.crisis.options[]`); ohne Antwort bis zur Frist gilt die
  Option mit `worst: true`.
- `firmStaff {wage: 'niedrig'|'markt'|'hoch'}` (einmal je Quartal), `firmSite {open?: region, close?: region}`,
  `firmHedge {inst: 'strom'|'gas'|'oel'|'usd', side: 'long'|'short', frac, quarters (1–4)}` (Nennwert höchstens
  `firmHedgeMaxK` × Bezugsgröße), `firmBrand {ads: 'keins'|'wenig'|'viel'}`.
- `firmIday {tone: 'nuechtern'|'zuversichtlich'|'selbstkritisch'}` (nur notiert, einmal je Saison), `firmQuestion {symbol, text}`
  (jeder Aktionär; Antwort `{firmInfo}`), `firmAnswer {id, text}`. Freitexte laufen durch den Namens-/Textfilter.
- `firmSubsidy {id: 'forschung'|'struktur'|'ausbildung'|'effizienz'}`: Förderprogramm (Auflage je Quartal geprüft, sonst
  110 % Rückforderung; Karenzzeit nach Lobbyarbeit).
- `firmBid {id, bid: 'knapp'|'mittel'|'hoch'}`: Angebot auf eine offene Ausschreibung der eigenen Branche.
- `firmBond {op: 'issue', face, term}` (Gründer) bzw. `{op: 'buy'|'sell', id, face}` (jeder Spieler, Antwort `{firmBonds}`):
  Firmenanleihen, Buchungen `kind: 'firmbond'` (Kauf/Verkauf, Symbol `KÜRZEL-ANL`), `coupon`, `default`.
- `firmPartner {op: 'propose', kind: 'jv'|'supply', to, share?, size?, role?, price?, quarters?, vol?}`, `{op: 'accept'|'decline', id}`,
  `{op: 'pricewar'}`, `{op: 'end', id}` (Vertragsstrafe), `{op: 'vote', symbol, yes}` (Mitglied des Aufsichtsrats, Antwort `{firmInfo}`).
- Investitionsbudget je Quartal (`firmplay.js`): `firmProject {op: 'start'|'accel'|'budget', …, over?}` (Start, Beschleunigen, höheres Projektbudget), `firmSite {open, over?}`,
  `firmPartner {op: 'pricewar', over?}` und die Produktpflege (`firmProduct`, `over?`) prüfen den Rahmen. Reicht er nicht,
  antwortet der Server mit dem Fehler „Quartalsbudget reicht nicht: frei …, nötig …. Überziehen kostet … Aufschlag …“; mit
  `over: true` wird die Aktion ausgeführt und der Aufschlag (25 % des überzogenen Teils) gebucht.
- `firm.play` (nur eigene Firma, `null` ohne Steuerung): `cycle {start, end, day, phase, boardOpen, step, phases[{id, label, day,
  done, grade?}], marks[{day, kind: 'project'|'crisis'|'agm'|'z', label, area}]}`, `budget {limit, used, free, over, fee, set,
  invest, items[{k, label, v}], E, feeK, factors, costs {site, pricewar, project}, prev}`, `steps {list[{id, t, why, done, area}],
  done, n}` (bis zum dritten Bericht, sonst `null`), `grades[{report, label, day, grade, pts, reasons[{t, v}]}]`,
  `cred {v, label, hist[{day, label, v, missed}], misses}` (nur notiert).
- `firmInfo`/`company.firm` zusätzlich: `head {symbol, sector, sectorName, mark, hq, desc, founded, employees, reports, listed,
  rating, outlook, revenue, equity (nur Startup), last, change, mcap (nur notiert), quarters[{label, revenue, op?, eps?,
  surprise?}], nextReportIn, ipo}` und `play {grades[{label, grade, reasons[]}], cred}`; `rank` mit `of`, `gap` und
  `ahead {name, founder}`. Budget, Kasse, Insider und Spielschleife sind nicht enthalten.
- `firmPreDiv {rate: 0|0.25|0.5}` und `firmTopUp {amount}`: Finanzierung vor dem Börsengang (siehe unten).
- `firmRes {share: 0.25|0.5|0.75|1}`: Vorstandsbeschluss, die Reserve aus dem Börsengang (`acc.liq.p6.res`) ganz oder
  teilweise freizugeben (nur Gründer, notierte Firma mit Buchhaltung Stufe 5 und Paket 6; nicht umkehrbar). Ansicht
  `acc.liq.p6.rel {sum, log[{day, x, left}]}`, `relShares`, `canRel`; dazu `acc.wm` (Werthaltigkeitstest des Firmenwerts:
  `gw, last, sum, hist[], mat, lossQ, drop, n`). docs/FIRMA-BUCHHALTUNG.md Abschnitt 22.
- Nur lesend: `firmBonds` → `{firmBonds[]}` (alle Anleihen im Handel mit Geld/Brief, Rendite, `mine`), `firmTenders` →
  `{firmTenders: {open[], done[]}}`.
- `firm` (eigene Firma) zusätzlich: `ctlOn`, `ctl` (Projekte, Krise, Personal, Standorte, Energie, Absicherungen, Marke,
  Investorentag; aus `firmops.view`), `mkt` (Förderung, Staatsaufträge, Anleihen, Partner, Wettbewerb, Aufsichtsrat; aus
  `firmmarket.view`) und `fin` (nur Startup: `on, rate, rates, rateSet, why, hold, paidOut, topUpMin, topUpMax, topUpDone,
  topUpBlocked, lastTopUp, bps`). `firmView` liefert zusätzlich `ctlCatalog` (Auswahllisten). `firmInfo`/`company.firm` enthalten
  `ctl` (öffentlicher Teil: Projekte, öffentliche Krisen, Stimmung, Standorte, Marke, Förderung, Staatsaufträge, Lieferverträge,
  Aufsichtsrat mit offenem Antrag, Anleihen, Investorentag).
- Finanzierung vor dem Börsengang: `firmPreDiv` setzt die Ausschüttungsquote (einmal je Quartal, höchstens `firmPreDivMax`);
  ausgezahlt wird beim nächsten Quartalsbericht mit Gewinn, anteilig an alle Inhaber als `kind: 'dividend', firm: true` (mit
  Abgeltungsteuer). `firmTopUp` (Gründer und Mitgründer) bucht `kind: 'firm', side: 'join'` und gibt neue Aktien zum Anteilswert je
  Aktie aus; einmal je Quartal, mindestens `firmTopUpMin`, Summe der Einlagen höchstens `firmMaxCapitalPct` des Depotwerts,
  nicht im Quartal einer Ausschüttung; danach ruht die Ausschüttung `firmPreDivHoldQ` Quartalsberichte.
- Admin: Aktionen `firmCrisis {value: {id, kind?}}` (Krise sofort auslösen) und `firmTender {value: {sector?}}` (Ausschreibung
  sofort); `GET /api/admin/firms` liefert zusätzlich `ctlOn`, `tenders`, `crisisKinds` und je Firma `ctl` (Kennzahlen).
- MCP: `list_player_firms` enthält die öffentlichen Schritt-C-Angaben, neues Werkzeug `player_firm_market` (offene und vergebene
  Ausschreibungen, Firmenanleihen im Handel), nur lesen.
- Einstellungen: Gruppe „Spielerfirmen: Steuerung“ (`firmCtlEnabled`, `firmProjMax`, `firmCrisisRate`, `firmCrisisDays`,
  `firmHedgeMaxK`, `firmSubsidies`, `firmSubsidyMax`, `firmSubsidyPerSeason`, `firmTenders`, `firmTenderEvery`, `firmBonds`,
  `firmBondMaxPct`, `firmPartners`, `firmBoardMinValue`, `firmInvestorDay`, `firmCtlLlm`) und „Spielerfirmen: Finanzierung“
  (`firmPreFinance`, `firmPreDivMax`, `firmPreDivHoldQ`, `firmTopUpMin`), beide in der Kategorie „Unternehmen“.

### Spielerfirmen, Einfluss und Netzwerk (`src/firmnet.js`)

- `firmNet` (nur lesen) → `{firmNet: {on, size, season, council: {season, from, members[{name, firm, symbol, rank,
  sectorName, proposal {title, day, state}?, me}], minutes {text, ki, add[]}} | null, mine {canPropose, sector, sectorName}?,
  templates[], sectors[], history[], edges[{from, fromSym, to, toSym, fromSector, toSector, chain, left}]}}`. Dasselbe ohne
  `edges` steht in `firmRanking.council`.
- `firmCouncilPropose {template, sector}` (Mitglied des Wirtschaftsrats, einmal je Saison) → `{firmNet}`: legt über
  `politics.propose(p, …, {council: true})` eine Vorlage ohne Parteibuch und Mitzeichner an (`proposals[].council`).
  Fördernde Bausteine für die eigene Branche: Fehler „Interessenkonflikt“.
- `firmMentor {op: 'ask', to}` (Gründer eines Startups, `to` = Kürzel der Mentorfirma), `{op: 'accept'|'decline', id}`
  (Mentor), `{op: 'withdraw', id}`, `{op: 'end', id}` → `{firm}`. `firm.net` der eigenen Firma: `council`, `mentor {max,
  canMentor, why, mentees[], reqsIn[], reqOut, mentor {name, firm, tips[], reports}, candidates[], done[]}`, `supply {rows[{id,
  partner, role, left, chain, chainW, beyondSeason}], bonus, max, revPct, hit, hitCap}`. `firmInfo.net`: `supply[]`, `mentor`,
  `mentees[]`, `council`. `profile.net`: `{council, mentees, mentorIpos}` oder `null`.
- Quartalszahlen des Lieferanten: `quarters[].netRev` (Umsatz aus Lieferungen entlang einer Lieferkette, in `revenue` enthalten).
- Einstellungen: Gruppe „Spielerfirmen: Einfluss & Netzwerk“ (`firmNet`, `netCouncil`, `netCouncilSize`, `netAiCouncil`,
  `netAiPerHour`, `netMentor`, `netMentorMax`, `netMentorCareer`, `netMentorCareerMax`, `netMentorMultiScore`,
  `netSupplyChain`, `netSupplyChainK`, `netSupplyBonusMax`, `netSupplyRevPct`, `netDefaultHitQ`, `netDefaultCapPct`).

### Spielerfirmen, Tiefe (`src/firmdepth.js`, `src/firmbuy.js`, Regeln `src/firmrules.js` Abschnitt 9)

Aktionen wie oben über `POST /api/action` (bzw. WebSocket), nur der Gründer, Antwort `{firm}`.

- `firmProduct {op: 'care', id, cls?}`: Relaunch eines Produkts in Reife oder Rückgang (Kosten aus der Firmenkasse, höchstens
  zweimal je Produkt, einmal je Quartal). `cls` wechselt dabei die Preisklasse (Lieferkette Stufe 0).
- Lieferkette (`src/firmsc.js`, Regeln `src/scrules.js`, Index `src/scindex.js`, Stufe 0): Produkte in `firm.depth.products[]`
  tragen zusätzlich `cls`, `clsLabel`, `bill [{id, label, share}]` (Stückliste), `store`, `unit`, `volume`, `db` (Deckungsbeitrag
  je Stück), `q` (Qualität 0–100), `pred`/`succ`/`predName`. `firm.depth.sc` zeigt Stufe, Autopilot je Bereich, offene
  Entscheidungen (`dec[] {id, kind, area, text, opts[], due}`) und das Protokoll. `firmScDecide {id, opt}` beantwortet eine
  Entscheidung, `firmScAuto {area, mode}` stellt den Autopiloten eines Bereichs (`einkauf`, `logistik`, `vertrieb`;
  Modi aus dem Katalog `sc`). `scIndexView` (jeder Spieler) → `{scIndex}`: Einkaufsindizes (in Stufe 0 alle bei 0, solange
  `firmScPrices` aus ist).
- Lieferkette Stufe 1, Einkauf (`firmScStage` ≥ 1): `firm.depth.sc.buy` mit `amp` (`gruen`|`gelb`|`rot`), `ampText`,
  `dev {ab, posten[{k: 'preis'|'ausfall'|'nacharbeit'|'lager'|'gebuehr', area, plan, ist, ab, paid?}]}` (Abweichung des laufenden Quartals, positiv =
  unter Plan), `E`, `inputs[] {id, label, via, need, x, hist[], sups[{id, name, share, frame, out}], stock {days, tgt, max, std},
  second, avail, mode}`, `sups[] {id, name, npc, region, regionLabel, rel, qual, sur, ins[{in, label, share}], w, con {kind, end,
  left, fee}, warn, spec, out {kind, label, f, until, left}, offers[{id, name, npc, rel, qual, sur, short}]}`, `plan`, `ledger`,
  `risk {m, d}`, `opts {stock, frameFee, setup, holdRate, spotPrem, store, storeLabel}`. Entscheidungsarten `ausfall`, `ersatz`,
  `vertragsende`, `warnung` (Bereich `einkauf`) laufen über `firmScDecide`.
  `firmScSupplier {op, ...}` (nur der Gründer): `{op: 'contract', sup, kind: 'rahmen'|'spot', q: 2|4}`,
  `{op: 'second', in, on, over?}` (Einrichtung aus dem Quartalsbudget), `{op: 'stock', in, days: 0|5|10|20}` (höchstens nach
  Lagerart), `{op: 'switch', sup, offer, over?}` (Angebot aus `sups[].offers`, Kosten aus dem Quartalsbudget). Öffentlich:
  `firm.depth.suppliers[] {name, npc, share, warn}` (drei größte Lieferanten) im Firmenporträt.
- Lieferkette Stufe 2, Lager und Logistik (`firmScStage` ≥ 2, `src/firmlog.js`): `firm.depth.sc.lg` mit `flows` (Branche mit
  eigenen Transporten), `werk`, `store`, `storeLabel`, `promise` (zugesagte Lieferzeit in Tagen), `otif {q, ref, now, exp, best,
  hist[{r, q, ref}], sat}` (Lieferquote in %, Branchenbezug, laufendes Quartal, Wirkung auf die Zufriedenheit in Punkten),
  `dev {ab, posten[{k: 'fracht'|'stoerung'|'verderb'|'kapital', area, plan, ist, ab}]}`, `E`, `plan {fr, stoer, verderb, ratio, co2,
  esg}`, `modes[] {leg: 'in'|'out'|'export', label, mode, std, lead, w, opts[]}`, `flowsMap[] {leg, a, b, w, mode}`, `carrier {id,
  name, npc, rel, sur, warn, out, offers[{id, name, npc, rel, sur, short}]}` oder `fleet {day, std}`, `wh[] {id, kind, label, region,
  regionLabel, cap, own}`, `cap`, `stockMax`, `whOpts[] {kind, label, note, open, run, region}`, `tierOk`, `whMax`, `fleetCost`,
  `setup`, `sites[]`, `regions[]`, `wx {region: {today, tomorrow}}`, `strike {until}`, `wc {inv, ar, ap, nwc, delta, dio, dso, dpo,
  ccc, ref {dio, dso, dpo, ccc}, kc, costQ, hist[]}`, `pay[] {id, name, pay}`, `payOpts`, `ledger`. Entscheidungsarten `unwetter`,
  `streik`, `spedersatz`, `spedwarn` (Bereich `logistik`) laufen über `firmScDecide`. `buy.opts.stock` umfasst mit Lagerkapazität
  auch 30 und 40 Tage.
  `firmScLogistics {op, ...}` (nur der Gründer): `{op: 'mode', leg, mode: 'strasse'|'schiene'|'schiff'|'luft'}` (nur Wege aus
  `modes[].opts`), `{op: 'carrier', offer, over?}` (Wechsel, Kosten aus dem Quartalsbudget), `{op: 'fleet', on, over?}` (eigener
  Fuhrpark ab Mittelstand), `{op: 'wh', kind: 'lager'|'kuehl'|'halle'|'verteil'|'hafen', region, over?}` (ab Mittelstand, höchstens
  `firmScWhMax` zusätzliche), `{op: 'whClose', id}`, `{op: 'pay', sup, days: 30|60|90}` (Zahlungsziel an einen Lieferanten).
  Bilanz (`credit.companyView`, `balanceSnap`): `wc {inv, ar, ap, base, delta, ccc, dio, dso, dpo, ref, hist}` – Vorräte,
  Forderungen, Verbindlichkeiten, Kapitalbindungsdauer; `delta` (Kapitalbindung gegenüber der Branche) steckt in den
  Nettoschulden. Öffentlich: die Aktion `geo` (Karte) trägt bei Spielerfirmen `wh[] {kind, region}` (Werk und Lager, ohne Verträge).
- Lieferkette Stufe 3, Vertrieb (`firmScStage` ≥ 3, `src/firmsales.js`, Regeln `src/salesrules.js`): `firm.depth.sc.sl` mit
  `pipe[] {id, name, src: 'kunde'|'neu'|'ausland'|'haendler'|'gk', srcLabel, prod, cls, chan, chanLabel, qty, unit, R, rating
  (nur bestehende Großkunden), stage: 'anfrage'|'angebot'|'verhandlung', due, left, p, plan, gk, offer {id, d, t, fast}, counter
  {d, t}, vp {d, t}, decId}` (der Bedarf der Kundschaft bleibt verdeckt; `counter` erst im Gegenangebot, `vp` nur mit
  Vertriebsvorstand), `done[] {id, name, prod, src, chan, out: 'abschluss'|'verloren'|'abgelehnt', R, offer, by, terms {d, t,
  fast}, db, plan}`, `funnel {anfragen, angebote, abschluesse, verloren, umsatz, db}`, `prev` (Trichter des letzten Quartals),
  `leadsQ`, `pdb` (Pipeline-Deckungsbeitrag im Plan je Quartal), `E`, `dev {ab, posten[{k: 'menge'|'rabatt'|'forderungen'|
  'ausfall', area: 'vertrieb', plan, ist, ab}]}`, `chan[] {id: 'direkt'|'haendler'|'online'|'export', label, note, lv (0–3),
  next, std, share, dso, ok, val, fit}`, `chanLvl`, `dso`, `ar {mode: 'keine'|'versicherung'|'factoring', label, next, lvl, open,
  n, late, pool, items[{name, amt, t, rating, due}], fee {versicherung, factoring}, pd60, modes}`, `cyc` (Branchenstimmung gegen
  ihr Mittel), `war` (Preiskampf: −2/0/+2 Punkte Rabattbedarf), `fastOk`, `vp`, `dealMax`, `dealDays`, `ledger`, `ev`.
  Entscheidungsarten `angebot` (Möglichkeiten `standard`, `entgegen`, `hart`, mit Expresslieferung zusätzlich `standard_x`,
  `entgegen_x`, `hart_x`; je Möglichkeit `short`, `p`, `ev`) und `gegenangebot` (`annehmen`, `mitte`, `ablehnen`) im Bereich
  `vertrieb` laufen über `firmScDecide`; höchstens `firmScDealMax` gleichzeitig offen, Frist `firmScDealDays`.
  `firmScSales {op, ...}` (nur der Gründer): `{op: 'chan', mix: {direkt, haendler, online, export}}` (Stufe 0–3 je Weg, nur
  erlaubte Wege, mindestens einer > 0) und `{op: 'ar', mode: 'keine'|'versicherung'|'factoring'}` – beide gelten ab dem
  nächsten Quartalsbericht (bis dahin änderbar). Bilanz: `bs.wc.ar` enthält ab Stufe 3 die Forderungen über dem Grundwert
  (Wege, Zahlungsziele, Factoring); `hist[].funnel` im Verlauf der Lieferkette.
- Lieferkette Stufe 4, Zuständigkeiten und Handel (`firmScStage` ≥ 4, `src/firmroles.js`, `src/firmb2b.js`): Ab Stufe 4 gilt bei
  `firmScSupplier`, `firmScLogistics`, `firmScSales`, `firmScDecide` und `firmScAuto` statt „nur der Gründer“: der Gründer oder der
  für den Bereich zuständige Mitgründer (Server prüft mit `F.areaFirm(p, area)`; sonst Fehler „Das darf nur der Gründer
  (Vorstand) oder wer für … zuständig ist“). `firm.depth.sc.mine[]` nennt die Bereiche, in denen der Betrachter entscheiden darf
  (Gründer: alle). `firm.depth.sc.roles {areas[{id: 'einkauf'|'logistik'|'vertrieb', label, pid, name, since, missed, n, mode,
  deputy, open}], cofounders[{pid, name, areas[]}], founder, canAssign, me, max, warn, missMax}`.
  `firmRole {op: 'assign', role, pid}` (nur der Gründer, nur an einen Mitgründer dieser Firma, höchstens zwei Bereiche je
  Person) und `{op: 'release', role}` (Gründer oder der Zuständige selbst). Entscheidungen tragen `by` = Spieler-ID; nach
  `firmScRoleMissMax` verpassten Fristen in Folge wird der Bereich frei.
  `firm.depth.sc.b2b {tierOk, minTier, sell[{id, label}], buy[{id, label}], can {liefert, einkauf, logistik}, contracts[{id, role:
  'liefert'|'bezieht', kind: 'ware'|'fracht', in, inLabel, partner, share, price, left, q, V, quote, fee, pen}], inbox[{id, from,
  role, in, inLabel, share, price, quarters, due}], out[], done[{id, partner, role, in, day, end, why, fee, pen}], partners[{symbol,
  name, sector, near, sell[], canBuy[]}], limits {max, share, volE, pen}, prices, quarters, shares}`.
  `firmScB2b {op: 'propose', to, role: 'liefert'|'bezieht', in, share: 0.1|0.2|0.3, price: -0.02|0|0.02, quarters: 2|4|6}`
  (`to` = Kürzel oder Name; Lieferantenseite über den Bereich Vertrieb, Abnehmerseite über Einkauf, bei `in: 'fracht'` über
  Logistik), `{op: 'accept'|'decline', id}` (die andere Firma, gleiche Bereichsregel), `{op: 'end', id}` (vorzeitig; Ablöse ein
  Quartal Aufschlag an die Seite, die den Vorteil verliert, danach zwei Quartale Pause für das Paar). Abgelehnt werden u. a.:
  gleicher Eigentümer, gleiche Branche, Konten vom selben Anschluss (Befund `multiaccount` an die Börsenaufsicht), Auf- oder
  Abschlag zwischen Freunden oder Clan-Mitgliedern, Gegenrichtung und Ringe über dieselbe Ware, mehr als `firmScB2bShare` eines
  Vorprodukts, mehr als zwei Verträge je Firma, Firmenstufe unter `firmScB2bMinTier`, offene Insiderinformation einer
  notierten Firma. Abrechnung mit dem Quartalsbericht: Posten `{k: 'b2b', area, fee, pen, extra}` in `hist[].posten`.
- Admin (Testbetrieb und Spielleitung): `firmScB2bEnd {value: <Vertrags-ID>}` beendet einen Liefervertrag zwischen Spielerfirmen
  ohne Ablöse (Stufe 4); Admin-Zeile `sc.roles`, `sc.b2b`, Diagnose `firmenLieferkette` mit `rollen` und `handel`.
  `firmScEvent {value: {id, sup?, kind: 'teil'|'total'|'insolvenz'|'mangel'}}` löst eine
  Störung bei einem Lieferanten aus; `firmScLogEvent {value: {id, kind: 'streik'|'spedinsolvenz'|'brand'}}` eine Störung der
  Logistik (Stufe 2); `firmScSalesEvent {value: {id, kind: 'anfrage'|'grosskunde'|'ausfall'}}` eine Anfrage, die Anfrage eines
  möglichen Großkunden oder den Ausfall der ältesten offenen Forderung (Stufe 3); `scIndexJump {value: {i, jump}}` setzt einen Sprung im Einkaufsindex `i`. Alle ohne Knopf in der
  Oberfläche (nur über die Admin-Schnittstelle).
- `firmKey {op: 'hire', id, over?}` (Bewerbung aus `firm.depth.cands`: je Rolle `depth.candsN` Personen mit `trait {id, label, pro, con}`,
  `fee`, `hunter`, `upfront`, `salary` (je Quartal), `salYear`, `net`, `pow`, `hired`, `talked`, `wb`/`wbLabel` erst nach dem
  Gespräch; Paket 5: Jahresgehalt in Euro nach Umsatzklasse `depth.band {label, lo, hi, rev, chairK, hunterK}`; Antrittsgeld
  und Personalberater ziehen aus dem Quartalsbudget, `over: true` überzieht mit Aufschlag), `{op: 'talk', id}` (Gespräch:
  kostenlos, eines je Firmenmonat (`depth.talksLeft`), deckt die Wechselbereitschaft auf), `{op: 'chair', id}` (Sprecher/in
  des Vorstands setzen bzw. abgeben, Gehalt +30 %), `{op: 'fire', id}` (Abfindung: ein halbes Jahresgehalt), `{op: 'poach', to, role}`
  (Abwerbeangebot an eine Person einer anderen Spielerfirma, `to` = Kürzel oder Name, einmal je Quartal; gleicher Anschluss
  verboten), `{op: 'counter'|'release', id}` (Antwort auf ein Abwerbeangebot an die eigene Person).
- `firmBuy {op: 'offer', target, prem}` (nur notierte Firmen; `target` = Kürzel eines Startups oder einer kleinen
  Computerfirma, `prem` 0–0,5 in Zehnerschritten), `{op: 'cancel'}`; `{op: 'accept'|'decline'}` beantwortet als Gründer eines
  Startups ein eingehendes Angebot. Computerfirmen: Das Angebot steht in `corporate.offers` mit `firmBuy: <Firmen-ID>`
  (Andienen wie bei jedem Übernahmeangebot); bei Erfolg nimmt die Börse die Aktie zum Angebotspreis vom Markt
  (`delist`, Grund `takeover`). Startups: nach Annahme und Prüffrist endet das Startup mit `ended.reason: 'uebernahme'`, die
  Inhaber erhalten Bargeld (`kind: 'firm', side: 'payout'`).
- `firm` (eigene Firma) zusätzlich: `depth` (`products[]` mit `phase`, `phaseLabel`, `cur`, `peak`, `careCost`, `canCare`;
  `prodOld[]`, `share {now, rank, n, rev, total, hist[], delta, top[]}`, `keysOn`, `poachOn`, `keys[]` mit `poach`, `cands[]`,
  `poachTargets[]`, `poachOut`, `miles[]`, `milePts`) und `buy` (`on, listed, perSeason, used, maxMcap, maxPct, maxLev, rating,
  pending, inbound, done[], integ, targets[]` mit `quotes[] {prem, price, total, ok, why, p}`). `firmInfo`/`company.firm` und
  `portrait.firmDepth` enthalten den öffentlichen Teil (`products[] {name, phase}`, `share`, `keys[]`, `miles[]`, `milePts`,
  `buy {pending, done[]}`).
- Paket 5: `firmPersonal {op: 'plan', plan: 'schlank'|'bedarf'|'puffer', over?}` (Personalplan, Abfindung bzw. Einarbeitung aus
  dem Quartalsbudget) und `{op: 'train', train: 'keine'|'basis'|'stark'}` (Weiterbildung, laufend je Quartal), je einmal je
  Quartal; Ansicht `firm.plus.hr {plan, train, N, est, lohnQ, util, mb, plans[], trains[], log[]}`. `firmGo {cat:
  'krise'|'anlass'|'projekt'|'tarif', style: 'vorsichtig'|'ausgewogen'|'mutig'|''}` (Geschäftsordnung; Ansicht `firm.go`).
  `firm.ar {rows[] {name, side, human, chair, pay}, mb, eurYear, paid, band}` (Aufsichtsrat ab der Gründung),
  `firm.agmYear {fy, held}` (Hauptversammlung einmal je Geschäftsjahr). Einstellungen `firmPersonal`, `firmBoardNpc`,
  `firmGo`, `firmAgmYearly`.
- Rangliste: `firmRanking.rows[].parts.miles` (Meilensteinpunkte, höchstens 25) zählt in `score` mit.
- Admin: Aktion `firmBuyStop {value: {id}}` (laufenden Kauf der Firma stoppen), `firmUndo` zusätzlich mit `kind: 'key'`
  (Einstellung einer Schlüsselperson zurücknehmen, Antrittsgeld zurück); `GET /api/admin/firms` liefert `buys[]` und je Firma
  `ctl.depth` (Produkte, Schlüsselpersonen, Meilensteine, Marktanteil).
- MCP: Werkzeug `player_firm_depth {symbol}` (Produkte mit Phase, Marktanteil mit Verlauf und größten Anbietern, Führung,
  Meilensteine, Zukäufe), nur lesen.
- Einstellungen: Gruppe „Spielerfirmen: Tiefe“ (Kategorie „Unternehmen“): `firmKeyPeople`, `firmKeyPoach`, `firmBuy`,
  `firmBuyMaxMcap` (Mio. €), `firmBuyMaxPct`, `firmBuyMaxLev`, `firmBuyPerSeason`, `firmBuyReviewDays`.
### Spielerfirmen: Termine, Coach, Gewinnbrücke, Zwischenstand, Pressemitteilungen (`src/firminfo.js`)

- `firm.info` (eigene Firma, Gründergruppe) = `{cal[], coach[], monthly, bridge[], press, day}`:
  - `cal[]`: `{day, in, kind, title, detail, level: 'warn'|'hint'|null}` nach Tagen sortiert (Krisenfrist, Quartalszahlen, Förderauflage,
    Absicherung, Ausschreibung, Aufsichtsrat, Anleihe, Liefervertrag, Investorentag, Hauptversammlung, Handelsfenster, Zeichnung).
  - `coach[]`: `{id, level: 'warn'|'hint'|'good', title, text, explain[]}`, wichtigste zuerst (der Client zeigt höchstens vier).
  - `monthly`: `{list[], step, next, insider}`; Einträge `{day, kind: 'z'|'q', report, revenue, revQ, E, proj, cash, eq, mood, brand,
    projCost, projects}` (`z` = Zwischenstand etwa nach jedem Drittel des Quartals, `q` = Quartalszahlen). Rechnet nur mit dem
    bekannten Konsens bzw. der eigenen Prognose, nicht mit der späteren Überraschung.
  - `bridge[]` (neueste zuerst, höchstens vier): `{label, prevLabel, day, from, to, op, special, prevOp, prevSpecial, rows[]}` mit
    `rows[] = {k, label, v}` (`k`: `markt, projekte, energie, absicherung, personal, standorte, krisen, marke, foerderung, staat,
    preiskampf, partner, zinsen, sonst`). Ergebnis = operativer Gewinn + Sondereffekte; `from + Σ v = to` exakt in €.
  - `press`: `{list[], why, every, title: [min, max], text: [min, max], lock}`.
- `firmInfo`/`company.firm` zusätzlich `info = {bridge, press[]}`: `bridge` nur notierte Firmen und grob (`rows` Grundgeschäft und
  Sondereffekte), `press[]` die letzten sechs (`mine`: selbst gemeldet).
- `firmView.firm.daily` (Tageszahlen, nur Gründergruppe; `null` ohne Aufzeichnung): `{day, kind, kindLabel, sectorName, today, quarter,
  prev, ratios, bench, hist[], dec[], closes[], hints[], insider}`. `today = {d, u, o, b, res, rev {rows[], of[]}, costs {bank, total,
  opex, ebitda, lines[]}, k[], cash, fresh}` (€: `u` Umsatz, `o` operatives Ergebnis, `b` Buchungen des Tages, `res = o + b`; `costs.lines[]`
  `{k, label, v}` mit `k`: `energie, forschung, wachstum, werbung, standorte, personal, betrieb, abschreibung, zinsen, steuern`,
  Summe = `u − o`; `rev.rows` Summe = `u`, `rev.of` überschneidende „davon“-Angaben). `quarter = {label, n, per, left, u, o, b, plan
  {u, o, uToDate, oToDate}, cons, proj {u, o, b, res, known, energy}, partial}`; `prev = {label, u, o, sp, days, perDay {u, o}}`;
  `ratios`/`bench` je Umsatz-€ (`net, ebitda, opex, zins, da`; `bench.n` Zahl der Computerfirmen der Branche); `hist[] = {d, u, o, b,
  fin, rep}` (letzte 30 Handelstage, `fin` = festgestellt, `rep` = Quartalsbericht); `dec[] = {d, text}` Beschlüsse im Zeitraum;
  `closes[] = {r, label, day, n, days, full, u, o, sp, du, dop}`; `hints[] = {k, lvl: warn|hint|idea, title, text, area, gain}` (`gain`
  € je Quartal oder `null`). Die Tage eines festgestellten Quartals (`full`) ergeben zusammen exakt Umsatz (`revenue` × 1 Mio.),
  operatives Ergebnis (`op`) und Sondereffekte (`sp`) des Berichts. `firmInfo`/`company.firm` enthalten keine Tageszahlen.
- `firmPress {title, text}` → `{firm}`: Pressemitteilung (Titel 5–80, Text 20–280 Zeichen, Prüfung wie Firmenbeschreibung, dazu keine
  Kennzahlen, Prognosen oder Empfehlungen), höchstens eine je `firmPressDays` Handelstage. Erscheint als Nachricht
  (`source: 'Pressemitteilung'`, `sentiment: 0`, `press: {text, by: 'firma'}`, ohne Kurswirkung) und bei notierten Firmen in der
  Chronik (`kind: 'press'`).
- `firmPressReport {symbol | firm, id}` → `{ok}`: Mitspieler meldet eine Pressemitteilung (einmal je Spieler, nicht die eigene Firma).
- Benachrichtigung `kind: 'firmdue'` (Kategorie „Fristen deiner Firma“, abschaltbar): einmalig einen Tag vor einer Krisenfrist,
  bei verletzter Förderauflage und bei fälliger Absicherung. „Mein Tag“ zeigt dieselben Fristen (`firmdue`).
- Admin: Aktion `firmPress {value: {op: 'delete'|'dismiss'|'lock'|'unlock', id, pm?}}` (`id` = Firma, `pm` = Pressemitteilung);
  `GET /api/admin/firms` liefert `press = {list[], locked[], firms[]}` (gemeldete zuerst).
- MCP: `list_player_firms` nennt die letzten Pressemitteilungen und die grobe Gewinnbrücke.
- Einstellungen: Gruppe „Spielerfirmen: Kommunikation“ (`firmPress`, `firmPressDays`) in der Kategorie „Unternehmen“.
### Spielerfirmen: Projekt-Zeitleiste und KI-Texte (`src/firmops.js` `timeline`, `src/firmai.js`)

- `firm.ctl.projects[].stageStart` / `stageEnd`: Zeitfenster der laufenden Stufe (Handelstag Beginn bzw. Entscheidung).
  Zeitleiste und Kalender lesen nur diese Felder. Seit 0.88 hat jede Stufe eine eigene Laufzeit (`endBy: 'tage'`,
  `firmrules.stageDays`: Umfang, Budget, Branche – Pharma länger – und ±20 % Zufall, mindestens 3 Handelstage); beim fremd
  geführten Joint Venture gilt das Fenster des Partners. Ältere Stände (`endBy: 'bericht'`) behalten den angekündigten
  Termin. Berechnet in `firmops.stageWindow`, entschieden täglich in `firmops.decideDue`; `mid` = Zwischenbericht zur
  Halbzeit verschickt (einmal je Stufe).
- `firm.ctl.ctlCatalog` zusätzlich `stageQ` (mittlere Laufzeit je Stufe in Quartalen, `std`/`pharma`), `stageT`
  (Faktoren für Umfang und Budget) und `qd` (Handelstage je Quartal) – der Client zeigt damit die erwartete Laufzeit an.
- `firm.ctl.projects[].tl` (eigene Firma) = `{start, decide, total, left, label, byPartner, stages[], spentOld, entry}`:
  `start` = `stageStart` (ältere Stände beim Laden: Projektstart bzw. letzter Quartalsbericht), `decide` = `stageEnd`
  (`byPartner: true`: Entscheidung mit dem Termin des Partners), `total`/`left` = Handelstage gesamt bzw. noch, `label` = Quartal
  des Entscheidungstags („Q2/3“), `own: true` = eigener Termin (nicht der Quartalsbericht).
  `stages[] = {label, status: 'done'|'now'|'open', cost, paid, p, accel}` (`cost` bezahlt bzw. erwartet in €, `p` Erfolgschance,
  `null` = bestanden; `accel`: beschleunigt mitlaufende Stufe; `end`: erwarteter Entscheidungstag der Stufe). `entry = {n, day, label, p, quarters, steps}`: erwarteter
  Markteintritt, wenn alle Stufen gelingen (`p` = Produkt der Stufenchancen). `spentOld`: bisherige Kosten gesamt bei
  Projekten ohne Aufteilung je Stufe (`project.paid`).
- `firm.ctl.projDone[]` zusätzlich `{stages[], at, ok, product: {id, name} | null}` (`at` = Stufe, in der das Projekt endete).
- `firm.ctl.crisis.story = {text, by: 'ki'|'vorlage'}` (konkrete Lage; Optionen und Wirkung unverändert).
- `firm.info.coach[].ai` (optional): formulierter Satz zum Hinweis; die Vorlage bleibt in `text`.
- `firm.info.bridge[].letter = {text, by}` (Vorstandsbrief, Gründergruppe) und bei notierten Firmen `pubLetter`;
  `firmInfo.info.bridge.letter` = öffentliche Fassung (nur aus Grundgeschäft und Sondereffekten).
- `firm.depth.cands[].cv = {text, by}` (Werdegang), `keys[].cv`; `products[]` zusätzlich `desc`, `descBy`, `code` (Projektname,
  wenn der Marktname abweicht), `named` (vom Gründer umbenannt).
- `firmProduct {op: 'rename', id, name}` → `{firm}`: Produkt umbenennen (3–40 Zeichen, ohne Zahlen, Prüfung wie Firmentexte); der Name muss in der Firma frei sein (Produkte und Projekte).
- Projektnamen sind innerhalb der Firma eindeutig (laufende und frühere Projekte, Produkte; beim Joint Venture in beiden
  Firmen); ein KI-Produktname, der schon vergeben ist, wird verworfen.
- Gehälter (`firm.depth`): Beträge unter 1 Mio. € in € statt „0,0 Mio. €“. `keys[]` zusätzlich `paid` (Antrittsgeld plus
  gezahlte Gehälter), `paidSal`, `paidSince` (ab diesem Tag erfasst), `raises`, `raiseDay`, `net` (Wirkung minus Gehalt je
  Quartal in €). `cands[]` zusätzlich `gross` (Wirkung aufs Gewinnniveau je Quartal in €), `net` (abzüglich Gehalt),
  `payback` (Quartale, bis das Antrittsgeld herein ist, oder `null`), `extra` (Wirkung ohne €-Wert).
  `pay = {keys, E, shareE, lastE, lastLabel, shareLast, paid, staff: {wage, label, employees, extra, mood}, total}`:
  Führungsgehälter je Quartal, Anteil am Gewinnniveau bzw. am letzten Quartalsgewinn, Lohnniveau der Belegschaft gegenüber
  Tarif in € je Quartal (eine absolute Lohnsumme führt das Spiel nicht), `total` = Führung + Lohnniveau.
- Investorentag: `ctl.iday.questions[].auto = {text, by}` – Antwort des Vorstandsbüros auf Fragen, die der Gründer bis zum
  Investorentag nicht selbst beantwortet hat (zählt nicht als beantwortet).
- Börsenzeitung: Nachrichten `id: firmz-<Firma>-<Art>-…`, `source: 'Börsenzeitung'`, `sentiment: 0`, ohne Kurswirkung,
  `press: {text, by}` zu Meilenstein, Abwerbung, Börsengang und Pressemitteilung; beim Zukauf wird der vorhandene Artikel
  nachformuliert. Nachgereichte Texte kommen als `newsText {id, press}`.
- Admin: `GET /api/admin/firms` → `press.list[].ai = {flag: 'ok'|'kursaussage'|'prognose'|'unpassend', label, why, day}`
  (KI-Vorprüfung, nur Hinweis, nie Sperre; Hinweise ≠ ok stehen nach den gemeldeten oben).
- KI-Zwecke im Leitstand (eigenes Stundenlimit `firmAiPerHour`): `firmbrief`, `firmcoach`, `firmzeitung`, `firmantwort`,
  `firmlebenslauf`, `firmkrise`, `firmproduktname`, `firmpressecheck`. Ohne Modell gelten überall Vorlagen.
- Einstellungen: Gruppe „Spielerfirmen: KI-Texte“ (`firmAiPerHour`, `firmAiLetter`, `firmAiCoach`, `firmAiPaper`, `firmAiIday`,
  `firmAiCv`, `firmAiCrisis`, `firmAiProduct`, `firmAiPressCheck`) in der Kategorie „Unternehmen“.
### Spielerfirmen: Vermächtnis (`src/firmlegacy.js`, Client `public/js/firmlegacy.js`)

- `firmLegacy {op, id?, pid?}` → `{firm}` (Spieleransicht wie `firmView`). Gründer: `op: 'offer'` (Firma zum Saisonende
  anbieten), `'rival'` (Übergabe an einen KI-Rivalen ohne Firma vereinbaren), `'accept'` mit `pid` (Angebot annehmen),
  `'cancel'` (zurückziehen, bis zum Saisonende). Mitspieler: `'bid'`/`'unbid'` mit `id` (Firmen-ID). Nur im Verkaufsfenster
  (`legacySaleWindowDays` vor `season.endsAt`); übergeben wird beim Saisonwechsel (`firm.onSeason`).
- `firm.legacy` (eigene Firma): `trad {i, label, survived, season0, next, effects {kdPp, loyalPct, candPct, strong}}`,
  `chron[]` (neueste zuerst: `n, from {day, px, value}, to, listed, rank, of, best, worst, miles[], crises[], trad, end, sale,
  profit, div, review {text, by: 'vorlage'|'ki'}`), `cur`, `divs[]` (eigene Raten), `rules`, `est {div, pts, rank}`, `window {open,
  left, days}`, `sale {status: 'offen'|'vereinbart', buyer, rival}`, `bids[]` (nur Gründer), `rivalsFree`.
- `firmView.legacy` (Spieler): `offers[]` (Firmen zum Verkauf), `sales[]` (eigene Verkäufe), `serial`, `ban` (Wettbewerbsverbot
  in der Branche der verkauften Firma für die folgende Saison), `quotaFree` (erste Neugründung ohne Saisonkontingent).
- `firmInfo.legacy` (öffentlich): `trad`, `chron[]` (ohne Rückblick, nur öffentliche Krisen), `forSale {bids}`.
- Gründerdividende: Buchung `kind: 'dividend', side: 'div', firm: true, legacy: true` (Abgeltungsteuer wie jede Dividende);
  Posteingang `kind: 'firm'`. Karriere: Baustein `parts[].id = 'sale'` („Firmenverkauf“), `career.firmSales[]` am Spieler,
  Sondertitel `serie` („Serienunternehmer“), `career.publicView.firmSales` (Anzahl).
- KI-Zweck `firmrueckblick` (Stundenlimit `firmAiPerHour`, Schalter `legacyAiReview`), Prüfung `kiValidate` (nur Zahlen aus der
  Chronik). Bereich in der Adresse `#gruender/chronik`. Einstellungen: Gruppe „Spielerfirmen: Vermächtnis“ (`legacyOn`,
  `legacyKdPp`, `legacyLoyalPct`, `legacyCandPct`, `legacyDivOn`, `legacyDivPct`, `legacyDivMaxPct`, `legacyDivRates`,
  `legacyDivEvery`, `legacySaleOn`, `legacySaleWindowDays`, `legacySaleMaxPts`). Diagnose: Abschnitt `firmenVermaechtnis`.

### Spielerfirmen: Wachstum über Saisons (`src/firmgrowth.js`)

- `firmGrowth {op: 'start', kind: 'forschung'|'werk'|'ausland', country?, over?}` → `{firm}`: Langzeitprojekt starten (Kosten
  aus dem Quartalsbudget; `ausland` braucht `country` aus `firmabroad.COUNTRIES`). `{op: 'stop', id}`: laufendes Projekt
  abbrechen (Kosten verloren). `{op: 'focus', focus: <Nachbarbranche>|null, over?}`: Branchenschwerpunkt einmal je Saison
  umstellen (Kosten `firmFocusCost` × E). Kein Beschleunigen, kein Budget-Wechsel.
- `firm.growth = {on, tier, shown, label, tiers[], next: {label, checks[]}, revenue, value, seasons, long, kinds[],
  countries[], index: {member, cand, need, slots, checks[], stay, last, smallest}, theme: {now, next, announceAt, cap, boost,
  fitNow, fitNext, applied}, focus: {cur, curName, options[], cost, can}}`; `checks[] = {id, label, ok, have?, need?}`.
- `firm.ctl.long = {list[], max, done[], k, g, capK}` (Projekt-Zeitleiste): `list[] = {id, kind, name, country, prog, need,
  delays, spent, status: 'laeuft'|'fertig', steps[], eta, etaIn, run, p, live, effect}`; `firm.ctl.projMax` enthält ab Stufe
  Konzern einen Platz mehr.
- `firmInfo.growth = {tier, w10, fit, theme, focus, long[]}` (öffentlich, `fit` 1 = passt zum Saisonthema, 0,5 = über den
  Schwerpunkt).
- `market.season.theme = {now, next}` mit `{title, text, sectors[]}` (Kopfzeile, Termine); Kalender: Eintrag `kind: 'season'`
  zur Ankündigung bzw. zum Beginn des nächsten Themas. Meldungen der Börsenzeitung `thema-<Saison>`, `thema-ank-<Saison>`,
  der Börse Wiborien `w10-in-…`/`w10-out-…` (ohne Kurswirkung).
- Zustand: `pf.growth` (Stufe, Langzeitprojekte, Kandidatenzähler, Schwerpunkt, Rückenwind) und `F.plus.growth` (Thema,
  angekündigtes Thema, Indexüberprüfungen) im Firmen-Schnappschuss; Diagnose-Abschnitt `firmenWachstum`.
- Einstellungen: Gruppe „Spielerfirmen: Wachstum“ (`firmGrowth`, `firmLongMax`, `firmLongDelay`, `firmLongCapK`,
  `firmTierScale`, `firmIndexSlots`, `firmIndexMcap`, `firmIndexTurnover`, `firmIndexReviews`, `firmIndexFlow`, `firmThemes`,
  `firmThemeMood`, `firmThemeBoost`, `firmThemeLeadDays`, `firmFocusCost`).

## Eigene Bilder: Avatar und Firmenlogo (`src/images.js`, `src/routes/images.js`)

| Route | Zweck |
|---|---|
| `GET /img/<sha256>.<webp\|png\|jpg>` | Bild ausliefern: nur sichtbare (`ok`) und wartende (`pending`, Vorschau) Bilder. Fester `Content-Type`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`; sichtbare `Cache-Control: public, max-age=31536000, immutable` (Inhalt hängt am Hash), wartende `private, no-store`. |
| `GET /api/img/me` | eigener Stand `{enabled, banned, avatarReview, changeHours, maxKb, avatar: {ok, pending, rejected, nextAt}, logo: {…, firm}}` |
| `POST /api/img/avatar` · `POST /api/img/logo` | Rohdaten (`application/octet-stream`), höchstens 100 KB. Avatar genau 256×256, Logo 128×128 (nur Gründer). PNG, JPEG oder WebP. Ratenbegrenzung 12 je Stunde und Anschluss. |
| `DELETE /api/img/avatar` · `DELETE /api/img/logo` | eigenes Bild entfernen (zurück zum erzeugten Bild bzw. Pool-Logo) |
| `POST /api/img/report` | Avatar melden `{name, reason}` |
| `GET /api/admin/images?list=pending\|reported\|ok\|rejected` | Liste mit Vorschau, Zählern und gesperrten Spielern |
| `POST /api/admin/images/:id` | `{op: approve\|reject\|remove\|dismiss, reason}` (Grund bei reject/remove Pflicht) |
| `POST /api/admin/images-ban` | Upload-Sperre `{name, ban}` |

Prüfung am Server (`inspectImage`): Signatur, Aufbau (PNG: nur Bildblöcke, CRC, nichts hinter `IEND`; JPEG: keine Kommentare/EXIF/XMP, Ende `FFD9`;
WebP: RIFF-Länge = Dateilänge, keine Animation, keine Metadaten), Abmessungen aus dem Kopf, keine HTML-/SVG-Zeichenfolgen (Polyglot).

WebSocket: `hello.imgs` und Rundruf `{type: 'imgs', imgs: {av: {Spielername: Datei}, logo: {Symbol: Datei}}}`, sobald sich sichtbare Bilder ändern.
Einstellungen (Gruppe „Eigene Bilder“): `imgEnabled`, `imgAvatarReview`, `imgChangeHours`, `imgDailyMax`, `imgQueueMax`.

## Bildmodell: Fotos zu Meldungen, zur Zeitung, zu den Firmensitzen und zu den Orten (`src/imagegen.js`, `src/routes/imagegen.js`)

Ausführlich in [BILDMODELL.md](BILDMODELL.md). Ohne Bildmodell, bei Fehlern und nach dem Verwerfen zeigt das Spiel die gezeichneten Bilder.

| Route | Zweck |
|---|---|
| `GET /img/gen/<sha256>.jpg` | Foto ausliefern (960 × 540, Firmensitze und Firmenbilder bis 1600 × 900, JPEG). `?g=klein`: kleine Fassung 800 × 450, wenn es eine gibt, sonst das Foto selbst. Fester `Content-Type: image/jpeg`, `nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cache-Control: public, max-age=31536000, immutable`. Verworfene und gelöschte Bilder: 404. |
| `GET /api/admin/imagegen` | Admin: `{status, counts, overview, gallery}` – `overview`: je Bildart `{kind, label, on, total, withPhoto, missing, photos, made24, rejected7, failed7, discarded, topReject, topError, note}` (Abdeckung, neue Fotos der letzten 24 h, Ablehnungen und Fehler der letzten 7 Tage mit häufigstem Grund ohne Geheimnisse, von Hand verworfen, Stand in Worten); Zustand (an/aus, eingerichtet, Modellname, Größe, Arten, Prüfmodell, Warteschlange, Stundenbudget, Sicherung, Zahlen seit Start, letzter Fehler ohne Geheimnisse, `firmen: {total, withPhoto}`, `orte: {total, withPhoto}`, `szenen: {total, withPhoto}`, `motive: {total, withPhoto, current, currentWithPhoto}`, `night: {from, to, on, active, lastStart, lastAt, lastMade}` – Nachtlauf ohne Stundengrenze) und die letzten Bilder (`?kind=news|zeitung|firmen|orte|personen|szenen|motive` filtert) (Art, Meldung, Beschreibung, Status `ok`/`verworfen`/`fehler`, Prüfung `auto`/`admin`, Grund, Dauer). Nie der Schlüssel. |
| `GET /api/personimg` | Porträtfotos erfundener Figuren (Art „Personen“, ab 0.220.0), ohne Anmeldung: `{persons: {<Kennung>: {ernst, freundlich?, besorgt?}}}` – je Datei `<sha256>.jpg`, nur vorhandene Fotos (Kennung = `personId(Startwert)` aus `public/js/art/personphoto.js`, Prüfsumme des Startwerts des Porträts); `Cache-Control: no-cache` (ETag). Schalter `bildPersonen` aus: `{persons: {}}`. |
| `POST /api/admin/imagegen/test` | Admin: Testbild aus neutraler Beschreibung → `{ok, file, ms, error}` (auch bei ausgeschaltetem Bildmodell; zählt aufs Stundenbudget) |
| `POST /api/admin/imagegen/backfill` | Admin: Nachholen sofort – Meldungen, Zeitungsartikel, Firmensitze und Orte ohne Foto bestellen (aus dem Rest des Stundenbudgets, auch bei `bildNachholen` aus) → `{queued, open, firmen?, orte?, szenen?, motive?}` |
| `POST /api/admin/imagegen/:id` | Admin: `{op: 'reject', reason}` verwirft ein Bild (Meldung zeigt wieder das gezeichnete), `{op: 'regen'}` bestellt ein neues mit anderer Bildaufteilung |
| `GET /api/sceneimg` | Fotos der Szenen der Bevölkerung (Art „Szenen“, ab 0.221, `src/imagescene.js`): `{on, map: {<Kennung>: '<sha256>.jpg'}}` – nur vorhandene Fotos; `bildSzenen` aus: `{on: false, map: {}}`. Ohne Anmeldung, nie der Schlüssel. |
| `GET /api/motifimg` | Motivfotos (Art „Motive“, `src/imagemotif.js`): je Szenenmotiv ein Foto für Pressemitteilungen, Posteingang und Gesetzesvorlagen – `{on, map: {'<Kategorie>:<Motiv>': '<sha256>.jpg'}}`, nur vorhandene Fotos; `bildMotive` aus: `{on: false, map: {}}`. Ohne Anmeldung, nie der Schlüssel. |
| `GET /api/firmimg` | Bilder der Spielerfirmen (`src/imagefirm.js`, `src/imageserie.js`): `{on, model, hq, map: {<Kennung>: '<sha256>.jpg'}, w: {'<sha256>.jpg': <Breite>}}`. `on`: Schalter `bildFirmSzenen`, `model`: Bildmodell an und eingerichtet, `hq`: dazu die Firmensitze. Ohne `sym` nur gemeinsame Bilder (`firmszene|…`); mit `?sym=<Kürzel>` die der Firma und zusätzlich `scenes: {<Motiv>: [<Kennung>, …]}` (beste zuerst) und `products: {<Produkt>: {refs: [<Kennung>, …], label}}`. Schalter aus: `map` leer. Ohne Anmeldung, nie der Schlüssel. |

WebSocket: Rundruf `{type: 'newsImg', id, gimg, gtod}` sobald ein Foto zu einer Meldung fertig ist, `{type: 'newsImg', id, gimg: null}` nach dem Verwerfen.
Meldungen (`news`) tragen dann `gimg` (`<sha256>.jpg`) und `gtod` (Tageszeit/Wetter der Beschreibung, für die Wetterebene).
Zeitung (Art „Zeitung“, ab 0.214.0): Aufmacher und Nebengeschichten der Titelseite einer Ausgabe (Aktion `paper`: `issue.lead`, `issue.<Rubrik>`)
tragen ebenso `gimg`/`gtod`; Rundruf `{type: 'paperImg', id: <Ausgabe>, key: 'lead'|<Rubrik>, gimg, gtod}` bzw. `gimg: null` nach dem Verwerfen.
In der Galerie hat ein Zeitungsbild `kind: 'zeitung'`, `ref: '<Ausgabe>|<Teil>'`; „Verwerfen“ und „Neu erzeugen“ wirken wie bei Meldungen.
Firmensitze (Art „Firmensitze“, ab 0.217.0): Aktion `geo` liefert je Firma mit Foto `himg: {day, w?}` (`<sha256>.jpg` und Breite; Foto zum
aktuellen Zustand, bei Spielerfirmen ersatzweise das vorhandene in anderem Zustand; seit 0.219 nur bei Tag, nie `night`); Rundruf `{type: 'hqImg', sym, himg}` bei neuem Foto, Zustandswechsel oder
nach dem Verwerfen (dann `himg: {}`). Galerie: `kind: 'firmen'`, `ref: 'firma|<Kürzel>|<Stufe>|<normal|krise|bau>|day'`; alte
Zeilen mit `|night` sind außer Gebrauch (`inList: false`, Titel „… (Nachtfoto, nicht mehr im Spiel)“, „Neu erzeugen“ abgelehnt).
Fotos aller Arten seit 0.219 immer bei Tageslicht (`gtod` nie `night`, `dusk`, `dawn`).
Orte (Art „Orte“, ab 0.218.0): Aktion `geo` liefert `places: {regions: {<Region>: {landschaft?, ort?, wirtschaft?}}, towns: {<Stadt>: <sha256>.jpg}}`
– nur vorhandene Fotos, Städte nur, solange dort eine Firma ihren Sitz hat; bei ausgeschaltetem `bildOrte` leere Objekte. Rundruf
`{type: 'placeImg', region, view, file}` bzw. `{type: 'placeImg', town, file}` bei neuem Foto, `file: null` nach dem Verwerfen.
Galerie: `kind: 'orte'`, `ref: 'ort|region|<Region>|<landschaft|ort|wirtschaft>'` bzw. `'ort|stadt|<Stadt>'`.
Personen (Art „Personen“, ab 0.220.0): Rundruf `{type: 'personImg', id: <Kennung>, img: {ernst, freundlich?, besorgt?}}` bei neuem Foto,
`img: null`, wenn das ernste Foto verworfen ist (ein verworfener Ausdruck fehlt nur in `img`). Status: `personen: {total, withPhoto, edits}`
(`edits: false`, solange das Bildmodell keine Bilder bearbeiten kann); `backfill` meldet `personen?`. Galerie: `kind: 'personen'`,
`ref: 'person|<Startwert>|<ernst|freundlich|besorgt>'`, Titel mit Rolle und Name; „Neu erzeugen“ des ernsten Fotos leitet beide Ausdrücke neu ab.
Szenen (Art „Szenen“, ab 0.221): Kennung aus den Merkmalen der gezeichneten Szene (`public/js/art/scenespec.js`):
`'szene|protest|<platz|strasse|parlament|werk|land>|<Thema>|<arbeit|rente|unter|jung|land>|<klein|mittel|gross>|<fruehling|sommer|herbst|winter>'` bzw.
`'szene|alltag|<markt|cafe|park>|<Jahreszeit>|<1|2>'` bzw. (Kopfbild „Mein Tag“) `'szene|kopf|<stier|baer|glocke|laufschrift>|<bankenviertel|skyline|kanal|promenade|altstadt>'`. Rundruf `{type: 'sceneImg', ref, file}` bei neuem Foto, `file: null` nach dem Verwerfen.
Galerie: `kind: 'szenen'` mit deutschem Titel (Größe, Ort, Gruppe, Thema, Jahreszeit). `status.szenen: {total, withPhoto}`, `backfill` meldet `szenen?`.
Motive (Art „Motive“): Kennung `'motiv|<Kategorie>:<Motiv>'` – das Motiv des Plans, den das Spiel für die Pressemitteilung, die Meldung im Posteingang
bzw. die Vorlage zeichnet (`public/js/art/motifspec.js`, `ill.js` `articlePlan`); Beschreibung nur aus dem Motiv. Rundruf `{type: 'motifImg', key: '<Kategorie>:<Motiv>', file}`
bei neuem Foto, `file: null` nach dem Verwerfen. Galerie: `kind: 'motive'`, Titel „<Kategorie>: <Motiv>“; `backfill` meldet `motive?`.
Einstellungen (Abschnitt `news`, Gruppe „Bildmodell“): `bildOn`, `bildUrl`, `bildModel`, `bildKey` (geheim, maskiert), `bildSize`, `bildPerHour`,
`bildTimeoutSec`, `bildNachtVon`, `bildNachtBis` (Nachtlauf, Stunden in der Zeitzone des Spiels, gleich = aus), `bildNews`, `bildZeitung`, `bildSzenen` (Standard an: Szenen der Bevölkerung), `bildMotive` (Standard an: Motivfotos), `bildNachholen`, `bildFirmen`, `bildOrte` (Standard an: Ortsbilder), `bildPersonen` (Standard an: Porträtfotos), `bildCheckModel`, `bildCheckUrl`.
Umgebung als Startwerte: `IMAGE_LLM_URL`, `IMAGE_LLM_MODEL`, `IMAGE_LLM_KEY`.

## Spielersuche und Vorschläge (`src/playersearch.js`, `src/routes/players.js`)

`GET /api/players/search?q=&for=clan|battle|dm|friend|profile` – angemeldet (`Authorization: Bearer …`), `Cache-Control: private, no-store`.

- Mit `q` (2–20 Zeichen): Suche nach Anfang, Wortanfang (`_`, `-`, `.`, Leerzeichen trennen) oder Teil des Namens, Groß/Klein egal;
  sortiert nach Trefferart, wählbar, online, zuletzt aktiv. Ein Zeichen → 400 „Bitte mindestens 2 Zeichen eingeben“.
- Ohne `q`: Vorschläge zum Zweck – `clan`: aktive Spieler (14 Tage) ohne Clan, ähnliches Level, online, ohne offene Einladung
  des eigenen Clans; `battle`: Freunde, frühere Gegner, ähnliche Elo (±120), online; `dm`: Freunde, Clan-Mitglieder, letzte
  Kontakte – nur wer dich anschreiben lässt (Nachrichten-Freigabe); `friend`: Clan-Mitglieder, häufige Gegner, ähnliches
  Niveau (ohne die, denen du folgst); `profile`: Freunde und wer online ist.
- Nie enthalten: man selbst, gesperrte oder gelöschte Konten, Spieler, die man blockiert hat oder die einen blockiert haben;
  Rivalen nur bei `battle`, `friend`, `profile`.
- Antwort `{q, for, mode: 'search'|'suggest', players: [{name, level, tier, online, seen, clan, av, rival, reason, ok, note}]}`,
  höchstens 8 Einträge. `seen` grob: `online`, `heute`, `diese Woche`, `diesen Monat`, `länger her` (Rivalen `null`);
  `clan` = Kürzel; `av` = eigenes Bild vorhanden; `reason` z. B. „Freund“, „ohne Clan“, „ähnliches Niveau“, „früherer Gegner“;
  `ok: false` mit `note` (z. B. „schon in einem Clan“, „nimmt keine Nachrichten an“, „du folgst bereits“, „gerade im Battle“) –
  nur in Suchtreffern, Vorschläge sind immer wählbar. Keine E-Mail, keine Depots, keine genauen Zeiten.
- Grenzen: 90 Anfragen je Minute und Anschluss, je Spieler 40 je Minute und 400 je Stunde (429 „Zu viele Suchanfragen“).
  Zähler in `/metrics`: `wibosim_player_search_total{kind="search|suggest|throttled"}`.
- Client: `public/js/playerpick.js` (Combobox mit Listbox, `ppAttrs(zweck)` an jedem Namensfeld).

## Karriere über alle Saisons (`career.js`)

Nur Prestige: Karrierepunkte geben kein Startgeld und keine Spielwerte. Am Saisonende (nach Wertung und Rückblick-Snapshots,
vor dem Zurücksetzen der Depots) bekommt jeder Spieler, der gehandelt hat, einen Archiv-Eintrag mit Punkten je Baustein
(Gesamtwertung, Saison gewertet, Liga, Rendite gegen WIBO-10, Saisonziele, Battles & Turniere, Firma), gedeckelt je Saison.

### Client → Server

| Typ | Daten | Antwort |
|---|---|---|
| `career` | – | `{career}`: `{points, rank{i, title, min, next, progress}, ranks[], best, avgPct, seasons, legacy?, year{n, from, to, pts}, yearWins[], title, frame, archive[{n, pts, rank, of, percentile, tier, newTier, leagueChange, returnPct, indexPct, best, worst, firm, trophy{kind, metal, label}, est}], details{n: {parts[{id, label, pts, why}], raw, capped}}, adj[], cap, on, preview{season, pts, raw, cap, capped, parts}, firm, style{frame, title, frames[], titles[]}, seasonEnd{n, endsAt, hintDays}}` (nur lesen) |
| `careerBoard` | – | `{board}`: `{season, eternal[{rank, name, pts, title, seasons, best, avgPct, frame, yearWins}], year{year, from, to, done, rows[]}, hall[{year, from, to, top[]}], me{eternal, year}}` (nur lesen) |
| `thesisFile` | `{symbols[]}` (bis zu 3 Aktien) oder `{sector}`, dazu `dir` (`up`, `down`, `beat`) und `conv` (`niedrig`, `mittel`, `hoch`) | `{career}`; nur in den ersten `thesisDays` Handelstagen der Saison, danach gesperrt. `career.thesis`: `{window{on, open, dayIn, days, left}, public, publicFrom, cur{label, dir, conv, day, picks, sector, exp, base, live{ret, idxRet, hit, weak, pts, z}}, hist[], title, maxPicks, dirs, conv, sectors[]}`; im öffentlichen Profil `thesis{cur (erst ab Saisonmitte), hidden, hist, title}` |
| `careerStyle` | `{frame?, title?}` (`null` = zurücksetzen) | `{career}`; nur freigeschaltete Rahmen (`bronze`, `silber`, `gold`, `legende`, `sieger`, `meister`) und Titel (`r0`…`r8`, `sieger`, `meister`) |

`profile` (öffentliches Spielerprofil) enthält `career` (öffentlicher Teil ohne `details`), `me` enthält `career{points, title, rank}`,
`seasonReview` enthält `review.career` (gespeichert: Punkte der Saison; laufende Saison: Zwischenstand mit `live: true`),
`seasonRecap` enthält `recap.career{pts, total, title, rankUp}`. `leaderboard.yearHall` listet die Jahresmeister.

### Server → Client

`hello.frames` und Rundruf `{type: 'frames', frames: {Spielername: Rahmen}}`, sobald sich gewählte Rahmen ändern.

### Spielerfigur, Profilbanner und Vitrine (look.js)

Eigene Figur aus Bausteinen (Katalog in `public/js/art/look.js`): `skin`, `face`, `hair`, `hc`, `eyes`, `brows`, `beard`, `glasses`, `ear`,
`top`, `tc`, `ac`, `acc`, `mood`, `bg`, `banner`. Manche Teile sind erst ab einer Stufe oder mit einem Erfolg frei (der Server prüft beides).
Wer keine Figur gewählt hat, behält Initialen bzw. Profilbild.

| Typ | Daten | Antwort |
|---|---|---|
| `lookView` | – | `{look}`: `{look (gewählt oder null), suggest, level, showcase[], max, needs{Baustein: [{id, ok, need}]}}` (nur lesen) |
| `setLook` | `{look?, show?}` – `look`: Objekt mit Kennungen (fehlende Bausteine bleiben), `null` = zurück zu Initialen/Profilbild; `show`: bis zu 6 freigeschaltete Erfolgs-IDs für die Vitrine | `{look}` wie `lookView`; Fehler bei unbekannten oder gesperrten Teilen |

`hello.looks` ({Spielername: Code}) und Rundruf `{type: 'look', name, code}` (leerer Code = keine Figur). Der Code besteht aus den
Listenplätzen je Baustein (Basis 36, durch Punkte getrennt, `lookDecode`). `profile` enthält zusätzlich `look` (Code oder `null`),
`showcase[]` (Erfolgs-IDs der Vitrine) und `tierIndex` (Liga für den Liga-Rahmen).

### Admin

`GET /api/admin/career/:id` – Karriere eines Spielers mit Gewichten und allen Korrekturen. Korrektur: `POST /api/admin/action`
`{action: 'careerAdjust', id, value: {delta, why}}` (ganze Zahl ±1000, Grund ab 3 Zeichen, Audit-Protokoll, Spieler wird benachrichtigt).
Einstellungen (Gruppe „Karriere“): `careerOn`, `careerCap`, `careerWRank`, `careerWLeague`, `careerWAlpha`, `careerWGoals`,
`careerWBattle`, `careerWFirm`, `careerHintDays`.

## Politik: KI-Texte (`polai.js`)

Das Sprachmodell formuliert Texte rund um Parlament, Parteien und Regierung; die Regeln entscheiden alles, was zählt
(Abstimmungen, Umfragen, Kurse, Haushalt, Ansehen). Jeder Punkt hat einen eigenen Zweck mit Stundenlimit im KI-Leitstand
(`polVorlage`, `polAusschuss`, `polProgramm`, `polWahlkampf`, `polKoalition`, `polBuergerfrage`, `polBriefing`,
`polEnthuellung`) und steht ohne Modell sofort als Vorlage bereit. Texte tragen `by: 'vorlage' | 'ki'` (Programme von
Spielern: `'spieler'`). Reden (Debatte mit drei bis vier Fraktionen, Regierungserklärung, Misstrauensvotum) laufen weiter über
`stage.js` (Zweck `stagePolitics`), Wochenreportage und Protestausgang über `popvoice.js` (`popWeek`, `popProtest`).

### Client → Server

| Typ | Daten | Antwort |
|---|---|---|
| `partyProgram` | `{op: 'suggest'}` | `{suggestion{text, by, pending}}` – Vorschlag aus den Positionen der eigenen Spielerpartei; der Modelltext folgt als Nachricht `partyProgram` |
| `partyProgram` | `{op: 'save', text}` (40–700 Zeichen) | `{government, program{text, by}}` – nur Gründer/in; Textprüfung wie bei Firmentexten (keine Links, echten Parteien, Marken, Anlageempfehlungen) |
| `citizenAnswer` | `{id, text}` (30–600 Zeichen) | `{parliament, reward, good, civic}` – eine Antwort je Frage bis zur Frist; gute Antworten (Regel) geben einen Punkt Bürgernähe (+10 XP), höchstens `polAiCivicMax` je Saison |

### Server → Client

`{type: 'partyProgram', partyId, suggestion{text, by: 'ki', pending: false}}` – nachgereichter Programmvorschlag (nur an die anfragende Person).

### Datenstrukturen (zusätzlich)

- `parliament.pipeline[]` und die laufende Abstimmung: `reason` (Begründung einer Vorlage aus den Nachrichten), `ki` (Titel und
  Begründung vom Modell; Wirkung aus einem festen Baustein, Stärke klein/mittel, je Branche höchstens 5 %), `report{text, by}`
  (Ausschussbericht „Was ändert sich für wen?“), `debate{pro, contra, more[]}` (`more`: bis zu zwei weitere Fraktionen mit `side`).
- `parliament.ai`: `{scenes[{id, kind ('duel'|'rally'|'patzer'), title, day, topics[], winner?, lines[{who, party?, text}], by}],
  questions[{id, name, office, asker, text, by, day, due, answer, ansBy ('spieler'|'buero'), ansKi, good}], mine[] (offene eigene Fragen,
  nur persönlich), drafts[{title, reason, day}]}`.
- `government.parties[].program{text, by}`, `government.coalition.talks{steps[{title, text, by, newsId}], contract{text, by}}`,
  `government.noConfidence.motion` / `.reply` (Redebeiträge `{name, role, party, text, by}`), `government.me.civic` (Punkte
  Bürgernähe der Saison), `government.me.founder`.
- `briefing.polBrief`: `{items[{id, title, stage, stageLabel, endsAt, sectors[]}], text, by}` oder `null` – ohne Kursprognose.
- `population.week.reportage`: `{title: 'Stimmung in Wiborien', lines[{group, who, text}], by}`; `population.events[].outcome`:
  `{kind ('einigung'|'zugestaendnis'|'abgeebbt'), text, by, day}`.

### Einstellungen (Gruppe „Politik: KI-Texte“)

`polAiPerHour`, `polAiBill`, `polAiBillHours`, `polAiCommittee`, `polAiProgram`, `polAiCampaign`, `polAiCoalition`,
`polAiQuestions`, `polAiQuestionChance`, `polAiQuestionDays`, `polAiQuestionDue`, `polAiCivicMax`, `polAiBrief`, `polAiScandal`,
`polAiScandalMin`, `stageDebateNews`, `popReportage`; dazu (verschoben) `stagePoliticsLlm`, `stagePoliticsPerHour`.
## Märkte: KI-Texte (`mktai.js`)

Das Sprachmodell formuliert Texte rund um Zentralbank, Computerfirmen, Rohstoffe und Börsenaufsicht; Zahlen, Kursziele,
Abstimmungsergebnisse, Bußgelder und Kurse kommen aus den Regeln. Zwecke im KI-Leitstand: `mktZentralbank`, `mktProtokoll`,
`mktTelefonkonferenz`, `mktAnalysten`, `mktHauptversammlung`, `mktKonzern`, `mktRohstoffe`, `mktAufsicht`. Ohne Modell steht
überall sofort die Vorlage (`by: 'vorlage'`), sonst `by: 'ki'`.

### Client → Server

| Typ | Daten | Antwort |
|---|---|---|
| `mktDoc` | `{id}` | `{doc}` – ein Dokument (Volltext zu einer Meldung mit `mkt`) |
| `mktDocs` | `{kinds[] (cb, minutes, call, analyst, agm, corp, commod, bafin), max? (1–20, Standard 6)}` | `{docs[]}` – neueste zuerst |

### Server → Client

- `{type: 'newsMkt', id, mkt}` – eine schon verteilte Meldung bekommt den Verweis auf ein Dokument.
- `{type: 'newsText', id, press{text, by}, mkt?}` – wie bisher, bei Dokumenten mit Verweis.

### Datenstrukturen

- Dokument: `{id, kind, label, day, ts, title, symbol|null, newsId|null, parts[{who, text, fixed?}], by, meta}`. `meta` je Art:
  `cb`/`minutes` `{decision, expected, votes[], rate, inflation, gdp, unemployment}`; `call` `{quarter, eps, est, note?}`;
  `analyst` `{firm, from, to, target, up}` (Kursziel aus dem Bewertungsmodell); `agm` `{results[{title, ok, share}]}`;
  `corp` `{art, note?}`; `commod` `{items[{symbol, name, last, chg}], power{index, mood, price}|null}`; `bafin` `{az, kind, fine}`.
  `note`: fester Hinweis außerhalb der Handelszeit (stehender Kurs, vorbörsliche Indikation).
- Meldungen: `news[].mkt` (Dokument-ID); neue Meldungen `cbmin-…` (Quelle Zentralbank), `rohbericht-…` (Börsenzeitung),
  `wibafin-…` (Börsenaufsicht WiBaFin) – alle mit `sentiment: 0`, ohne Kurswirkung.
- `company.mktDocs[]` (Aktien: Telefonkonferenz, Analystenkommentare, Hauptversammlung, Konzernereignisse; Öl, Gas, Weizen,
  WiboCoin: letzter Rohstoffbericht).

### Einstellungen (Gruppe „Märkte: KI-Texte“)

`mktAiPerHour`, `mktAiCb`, `mktAiMinutes`, `mktAiMinutesDays`, `mktAiCall`, `mktAiCallPerDay`, `mktAiAnalyst`, `mktAiAnalystPerDay`,
`mktAiAgm`, `mktAiCorp`, `mktAiCommod`, `mktAiCommodDays`, `mktAiBafin`, `mktAiBafinPerDay`.

## Mitteilungen der Firmen (`firmpress.js`, Client `public/js/npcpress.js`)

Computerfirmen (NPC-Aktien, keine Spielerfirmen) veröffentlichen bei einschneidenden Ereignissen eigene Mitteilungen:
**Ad-hoc-Mitteilung** (`level: 'adhoc'`, kurz, nüchtern, nennt die Änderung der Gewinnerwartung, wenn sie in den Fakten
steht) oder **Pressemitteilung** (`level: 'pm'`: Überschrift, Ortszeile mit erfundener Stadt Wiboriens und Datum im Spiel,
Einstieg, Zitat des Vorstands, Hintergrund, Ausblick, „Über die Firma“). Die Vorlage steht sofort (`by: 'vorlage'`), das
Sprachmodell (Zweck `firmPress`, „Pressemitteilungen (Firmen)“) formuliert im Hintergrund nach (`by: 'ki'`). Jede Zahl im
Modelltext muss in den Fakten stehen; echte Firmen, Personen, Orte und Börsen, fremde Firmen und Personen außer Vorstand und
Partnern aus den Fakten führen zur Vorlage. Texte bewegen keine Kurse.

### Server-API (für Module)

`g.firmPress.release(stock | symbol, {kind, level?, facts?, newsId?, ceo?: {name, style, gender?}, phase?, strategy?})` →
öffentliche Mitteilung oder `null` (aus, Spielerfirma, unbekannte Aktie). Wirft nie. Ad-hoc einmal je Firma, Art und
Handelstag (sonst kommt die vorhandene zurück); `pm` mit Abstand je Firma (`npcPressCooldownDays`) und höchstens
`npcPressPmPerDay` je Handelstag, sonst wird daraus eine Ad-hoc-Mitteilung. `newsId` verknüpft die Mitteilung mit einer
Meldung (vorher oder nachher eingespielt): `news[].fp` (ID), `news[].fpLvl`.

- Arten (`kind`) und Fakten (`facts`, alle optional): `strategy {from, to, reason, expChangePct}`, `ceo {oldCeo, newCeo, reason}`,
  `kasse {amountMio, reason, expChangePct, eps}`, `umbau_ok {savingsMio, jobs}`, `umbau_fail {costMio, reason}`, `phase {from, to}`
  (Lage-Schlüssel), `review {result, votePct}`, `product_announce {product, launchDays, costMio}`, `product_ok {product, revenueMio}`,
  `product_fail {product, writeOffMio}`, `recall {product, units, costMio, reason}`, `takeover_offer {role: 'bidder'|'target',
  partner, price, premiumPct, days, ratio, mode, voteDay, endDay}`, `takeover_done {role, partner, price, ratio}`,
  `takeover_fail {role, partner, reason}`, `warning {expChangePct, eps, oldEps, daysToEarnings}`, `default {recoveryPct,
  creditorsPct, rating, liquidated, reason}`, `delist {reason, price}`, `spinoff {child, unit, ratio, sharePct, recordDay}`,
  `rating {up, ratingFrom, ratingTo, agency, reason}`, sonst `other {headline, summary}`. Überall möglich: `expChangePct`
  (Änderung der Gewinnerwartung in %, mit Vorzeichen), `eps`. Zahlen roh übergeben, formatiert wird hier.
- Jahresprognose und Investorentag (`npcguide.js`): `guidance {change: 'neu'|'angehoben'|'gesenkt', fiscalYear, guideLo,
  guideHi, oldLo, oldHi, expChangePct}` (Anhebung `pm`, Senkung und neue Prognose `adhoc`; Tendenz nach `change`), `investorday {growthTargetPct,
  payoutTargetPct, levTarget, prevResult}` (`pm`).
- `phase`: `start`, `wachstum`, `reife`, `niedergang`, `krise`, `sanierung` (auch englisch). `ceo.style`: `sanierer`,
  `visionaer`, `stratege`, `finanzer`, `patriarch`, `macher`. Ton (fest, ohne Zufall): Ad-hoc nüchtern; Sanierer nüchtern;
  Niedergang und Krise beschönigend; Sanierung nüchtern; Aufbau, Wachstum oder Visionär zuversichtlich; sonst gemessen.
  Ohne `ceo` gilt `s.ceo` bzw. `s.npc.ceo` (`g.firmPress.ceoOf` lässt sich ersetzen); ohne Vorstand kein Name im Zitat.
- Angeschlossen: Übernahmeangebot und Ausgang (`corporate.js`: Bieter `pm`, Ziel `adhoc`), Fusion angekündigt, vollzogen,
  gescheitert (`merger.js`), Gewinnwarnung (`economy.js`, `adhoc` mit Erwartungsänderung), Zahlungsausfall mit Sanierung oder
  Abwicklung (`credit.js`, `pm`), Verlust/Rückkehr des Investment Grade (`credit.js`, `adhoc`), Abspaltung angekündigt
  (`spinoff.js`, `pm`), Rückzug von der Börse außer Insolvenz und Fusion (`delist.js`, `adhoc`).

### Client → Server

| Typ | Daten | Antwort |
|---|---|---|
| `npcPress` | `{id}` | `{release}` – eine Mitteilung im Wortlaut |
| `npcPressList` | `{symbol}` | `{releases[]}` – Archiv der Firma, neueste zuerst |

### Server → Client

- `{type: 'npcPress', release}` – neue Mitteilung (ohne `about`).
- `{type: 'npcPressText', id, release}` – das Sprachmodell hat den Text nachgereicht.
- `{type: 'newsNpcPress', id, fp, lvl}` – eine schon verteilte Meldung bekommt den Verweis.

### Datenstrukturen

- Mitteilung: `{id, symbol, name, kind, kindLabel, level, levelLabel, day, date, ts, newsId|null, title, dateline, paras[], by,
  closing? (Ad-hoc: „Ende der Ad-hoc-Mitteilung“), about? (Pressemitteilung)}`.
- `company.npcPress[]` (auch eingestellte Aktien): Kurzliste `{id, kind, level, levelLabel, day, ts, title, by}`;
  `portrait.npcPress[]`: Mitteilungen im Wortlaut (Abschnitt „Mitteilungen“ im Firmenporträt).
- Meta-Stand `firmPress {items[]}`: kompakt (`sym`, `lvl`, `line`, `news`), je Firma `npcPressKeep`, insgesamt höchstens 240.

### Einstellungen (Gruppe „KI-Funktionen“)

`npcPress` (Hauptschalter), `npcPressLlm`, `npcPressPerHour`, `npcPressKeep`, `npcPressCooldownDays`, `npcPressPmPerDay`;
Ton, Länge und Stilwunsch unter „KI-Stil“ (`kiFirmPressTon`, `kiFirmPressLaenge`, `kiFirmPressHinweis`). Die Namen `firmPress*`
ohne Präfix gehören zu den Pressemitteilungen der Spielerfirmen.

## Analystenreaktion, Lesehilfe, Watchlist-Alarme (`analystreact.js`, `readaid.js`, `watchalerts.js`)

Hintergrund und Zahlen: `docs/BALANCING.md` §47.

### Analystenreaktion

Nach einer Mitteilung (`g.firmPress.release`) der Arten `warning`, `kasse`, `umbau_ok`, `umbau_fail`, `product_ok`,
`product_fail`, `recall`, `strategy`, `ceo`, `phase`, `takeover_offer`, `takeover_fail`, `default` (nicht bei Abwicklung),
`rating`, `spinoff`, `guidance` reagiert ein Analysehaus aus `s.fund.analysts.ratings` (Wahl per Hash aus Kürzel, Tag, Art).
Höchstens eine je Firma und Handelstag, insgesamt `npcAnalystPerDay`. Fest aus den Fakten; Glaubwürdigkeit des Vorstands
optional über `g.npcStrat.credibilityOf(s)`, `g.npcCred(s)` oder `s.strat.cred` (0..1).

- An der Mitteilung: `release.analyst {house, rating, prevRating, target, prevTarget, chgPct, viewPct, text, by, day}`
  (`rating`: `Kaufen`|`Halten`|`Verkaufen`; `chgPct` Kurszieländerung, `viewPct` Abstand Kursziel zum Kurs, beide in %).
- Meldung im Ticker: `news[]` mit `id: 'ar-<Mitteilungs-ID>'`, `source` = Analysehaus, `sentiment: 0`, ohne Kurswirkung
  (`addNews(…, false)`), `press {text, by}`, Verweis `fp`/`fpLvl` auf die Mitteilung, `analyst: true`.
- Sprachmodell: Zweck `analystReact` („Analystenreaktionen (Firmen)“), `npcAnalystPerHour`; danach `npcPressText` (Mitteilung)
  und `newsText` (Meldung).

### Lesehilfe „Zwischen den Zeilen“

- An jeder Mitteilung: `release.tone` (`nuechtern`|`euphemistisch`|`zuversichtlich`|`gemessen`) und `release.aid {tone, items[]}`
  (2–5 feste Sätze aus Stufe, Art, Ton und Wortlaut).
- Sichtbar laut `notifyPrefs.aid`: `auto` (Vorgabe: Stufe 1–3 oder Einsteiger-Modus), `on`, `off` – `aidOn(prefs, level, simple)`
  in `public/js/notifycore.js`. Gespeichert über `PUT /api/me` (`{notifyPrefs}`), einstellbar unter Profil & Einstellungen.

### Watchlist-Alarme

- Kategorie `watch` in `NOTIF_CATS` (Wege In der App, Posteingang, Push, Infomonitor; Vorgabe App und Posteingang an), Meldungsart
  `kind: 'watch'` mit `action {symbol}` (Sammelmeldung: `action {view: 'termine'}`).
- `notifyPrefs.watch {held, list, mode: 'live'|'daily', k: {strategy, ceo, phase, product, activist, guidance, press, call, dealings, shortreport}}` (Vorgabe
  alles an, `mode: 'live'`). `watchWants(prefs, kind, {held, list})`.
- E-Mail: `notify.watch` (Vorgabe aus) – eine Zusammenfassung je Handelstag zum Handelsschluss.
- Server-API: `g.watchAlerts.signal(symbol, kind, {title, text?, key?})` → Zahl der erreichten Spieler (jedes `key` einmal je
  Spieler und Handelstag); `onRelease(rec, stock)` (aus `firmpress.js`); `newDay()` (Produkttermine mit `day = heute + 1` aus
  `g.npcProd.pending`; Aktivisten aus `g.npcActivist.list()` bzw. `.stakes`: `{symbol, day, investor|name, stakePct|pct}`,
  falls ein solches Modul existiert); `onClose()` (Sammelmeldung, E-Mail).
- Meta-Stand `watchAlerts {day, per: {pid: {n, keys[], list[], done}}, seenAct[], stats}`; Diagnoseabschnitt `watchAlarme`.

### Einstellungen

Gruppe „KI-Funktionen“: `npcAnalystReact`, `npcAnalystLlm`, `npcAnalystPerHour` (10), `npcAnalystPerDay` (8). Gruppe
„Spieler & Saison“: `watchAlerts`, `watchAlertsPerDay` (5).

## Branchenwettbewerb, Jahresprognose, Investorentag (`npcguide.js`, Client `public/js/npcguide.js`)

Nur Computerfirmen (NPC-Aktien), BALANCING.md Abschnitt 46. Kein eigener Nachrichtentyp: die Daten stecken in der
Aktienansicht (`stock`) und im Firmenporträt.

- `stock.guidance` und `portrait.guidance` (oder `null`): `{guidance: {year, lo, hi, lo0, hi0, status: 'neu'|'bestätigt'|
  'angehoben'|'gesenkt', day, hist[] {day, lo, hi, status}}, cred: {ceo, score (0–100), label: 'hoch'|'mittel'|'gering',
  hits, misses, raises, cuts, invOk, invMiss, react (Faktor der Kursreaktion, 0,6–1,8), last[] {day, kind: 'jahr'|'anhebung'|
  'senkung'|'invday', ok, text}, prev: {ceo, score, hits, misses}|null}, investorDay: {next, daysLeft, held, ceo, targets:
  {growth, payout, lev|null}, result: {day, from, hit, n, own, ok, items[] {k: 'growth'|'payout'|'lev', label, target,
  actual, raw?, market?, ok, w}}|null}, lastYear: {year, act, lo0, hi0, ok, over, market, own}|null, react}`. Beträge je
  Aktie im aktuellen Aktienmaßstab (nach Splits umgerechnet), Quoten als Anteil (0,05 = 5 %).
- Kalender: `{kind: 'corporate', symbol, title: 'Investorentag: …', detail}` für Investorentage im nächsten Quartal.
- Meldungen (`news[]`): `guide-n-…` (neue Jahresprognose), `guide-u-…`/`guide-d-…` (angehoben/gesenkt), `invday-…`,
  `peer-…` (Wettbewerb, `affected` = Wettbewerber, Quelle „Wirtschaftsredaktion“). Ursachen der Kursbewegung:
  „Konkurrenz: … bei …“, „Jahresprognose angehoben/gesenkt“, „Prognose: Reaktion klingt ab“.
- Gewinnwirkungen der Wettbewerber stehen in `stock.policy[]` als „Wettbewerb: <Firma>“ (Kennung `wettbewerb:<Firma>`).
- Chronik-Arten `guidance` (Senkung, verfehltes Jahr) und `investorday`.
- Server-API: `g.npcGuide.peers(stock, eff, {label, name})` (Gegenwirkung bei den Wettbewerbern, `npcproducts.js` ruft es
  bei Überraschungen und Terminergebnissen), `onEarnings(stock, ev)` (aus `economy.js`), `investorDay(stock)`, `view(stock)`,
  `calendarItems(at)`, `diag()` (Diagnoseabschnitt `npcPrognose`).
- Speicherung: je Aktie in `s.fund` (`gd`, `gdLast`, `gdClose`, `cred`, `inv`, `gdLog`; Beträge × `s.splitF`), Modul unter
  `meta.npcGuide` (`{v, salt, log[], stats, pend[], mkt, mk: {idx[] {day, v}, last}}`).

### Einstellungen (Gruppe „Unternehmen: Prognosen & Wettbewerb“)

`npcPeers` (an), `npcPeerShare` (0,3), `npcGuide` (an), `npcGuideBias` (1), `npcGuideReact` (0,2), `npcInvDay` (an).

## Umbau-Fortschritt, Aktivisten, Wette auf die Wende, Vorstandszeugnis (`npcstrat.js`, `npcactivist.js`, `npcreview.js`)

Alles nur für Computerfirmen (NPC-Aktien). Anzeige im Kasten „Strategie & Vorstand“ (Aktienseite `company.strategy`,
Firmenporträt `strategy`, Client `public/js/npcstrat.js`); BALANCING.md Abschnitt 45.

### Datenstrukturen (zusätzlich in `strategy`, der Sicht aus `npcStrat.view`)

- `umbauTrack` oder `null`: `{stages: [{key: 'start'|'charge'|'mid'|'result', label, day|null, exp|null, done, note|null,
  skipped?}], current (erledigte Stufen), done, ok (Ergebnis positiv, sonst null)}`. Sichtbar, solange die Wirkung des Umbaus
  aussteht, und zwei Quartale nach dem Ergebnis. `exp` ist der erwartete Handelstag (aus `s.strat.ub`, abgeleitet aus
  `s.strat.pend` und `fund.nextEarningsDay`).
- `activist` oder `null`: `{fund, stakePct, demand ('umbau'|'dividende'), demandLabel, demandText, since, status
  ('aktiv'|'erfolg'|'gescheitert'|'abgebrochen'), statusText, route ('hv'|'druck'), agmFiled, endDay, exited}`.
- `review` oder `null`: `{season, day, grade (1–6), gradeLabel, ceo, partial, paras[], by ('vorlage'|'ki'), tsr, sectorTsr,
  surprise, ratingFrom, ratingTo, umbau, earlier: [{season, grade, ceo}]}`.
- Hauptversammlung (`agm` Ansicht): Gegenanträge eines Fonds tragen `fund: true, stakePct`; der Punkt zählt zusätzlich
  `it.fundShare × Fondsstimmen` als Ja.
- Spieler: `p.wende = {n (Saison), hits, syms[]}` – erwischte Wenden der Saison. Saisonziel `wende`, Erfolg `turnaround_bet`.

### Server-API (für Module)

- `g.npcAct.start(stock, 'umbau'|'dividende', {fund?, stake?})` → Kampagne oder `null`; `g.npcAct.onAgmAnnounced(m, s)` (aus
  `agm.announce`), `g.npcAct.view(symbol)`, `g.npcAct.candidates()`, `g.npcAct.diag()`.
- `agmsocial.fileFundCounter(agm, meeting, {name, target, stake, voteK, reason})` → Gegenantrag „Strategiewechsel“ ohne
  Spielerkonto (verfällt nicht zum Stichtag) oder `null`.
- `g.npcStrat.noteFill(fill)` (aus `game.recordFill`): Kauf im Niedergang vormerken (`s.strat.nb`).
- `g.npcRev.seasonEnd()` (aus `game/day.js endSeason`, vor dem Saisonwechsel) → Zeugnisse; `g.npcRev.view(symbol)`,
  `g.npcRev.compute()`, `g.npcRev.diag()`. Sprachmodell-Zweck `npcReview` („Vorstandszeugnisse (Firmen)“).
- Mitteilungen (`firmPress.release`, Stufe `adhoc`, Fakten `headline`, `summary`): `umbau_charge`, `umbau_mid`, `activist`
  (mit `partner`, `stakePct`), `activist_exit`.

### Einstellungen (Gruppe „Unternehmen: Strategie & Vorstand“)

`npcUmbauTrack`, `npcActivists`, `npcActPerYear` (3), `npcActMax` (2), `npcActStakeMin` (3 %), `npcActStakeMax` (8 %),
`npcActPriceReact` (2 %), `npcActVoteK` (4×), `npcActPressureQ` (1 Quartal), `npcActPressureChance` (35 %),
`npcActExitDays` (10), `npcReview`, `npcReviewLlm`, `npcReviewPerHour` (10).

### Diagnose

Abschnitt `npcAktivisten`: laufende und beendete Kampagnen, Zähler, Kandidaten; Zeugnisse mit Notenverteilung. Laufende
Umbauten und vorgemerkte Wende-Käufe stehen im Abschnitt `npcStrategie` (`umbauLaufend`, `wendeKaeufer`).

## Aktionärskampagnen und Bieterkampf (`playeractivist.js`, `corporate.js`, Client `public/js/pcampaign.js`)

Nur für Computerfirmen (NPC-Aktien mit Strategie); BALANCING.md Abschnitt 50.

### Befehle

- `campaignLaunch {symbol, demand, clan?, reason?}` → `{campaign}` (Sicht wie `company.corporate.campaign`). Voraussetzungen:
  Anteil ab `pActMinPct` % oder Kurswert ab `pActMinValue` € (Zurechnung wie bei den Meldeschwellen; mit `clan: true` die
  Bestände aller Clan-Mitglieder, starten dürfen Clanleitung und Fondsmanager), keine laufende eigene Kampagne bzw. des
  Clans, Wartezeit `pActCooldownDays`, keine Kampagne zur Firma (auch kein Aktivistenfonds), kein Leerverkauf, keine
  Spielerfirma. Bucht die Kampagnenkosten `pActFee` als Buchungsart `campaign` (`side: 'fee'`, Senke).
- `campaignPledge {id|symbol, side}` → `{campaign}`. Nicht für Initiatoren bzw. Clan-Mitglieder einer Clan-Kampagne, nicht
  für Konten vom selben Anschluss wie der Initiator; Zusage nur mit Aktien im Hauptdepot (gezählt höchstens der Bestand).
- `tender {symbol, qty, side?}`: siehe Tabelle oben.

### Datenstrukturen

- `company.corporate.campaign` oder `null` (nur NPC-Aktien mit Strategie): `{on, campaign|null, sale (Verkaufsprozess
  läuft), mine?, myPledge? ('pro'|'contra'|null), canPledge?, chance? (Weg Vorstand), lockQty? (nur Initiator), launch?
  {ok, why, clanOk, clanWhy, fee, minPct, minValue, lockQty, demands: [{k, label, text}]}}`.
- `campaign` (auch `strategy.campaign` im Kasten „Strategie & Vorstand“ und im Porträt): `{id, by, clan, demand,
  demandLabel, demandText, reason, since, status ('aktiv'|'erfolg'|'gescheitert'|'abgebrochen'), statusText, route
  ('hv'|'vorstand'), agmFiled, endDay, startPct, support {proPct, contraPct, score, n}, pledges: [{name, side}]}`.
- `company.corporate.offer` zusätzlich: `role` auch `'rival'` (die Aktie ist Gegenbieter), `raisedFrom`, `raisedDay`
  (nachgebessert), `rivalGone {bidder, why}` und `war` oder `null`: `{bidder, bidderName, price, premium, probability,
  knight (weißer Ritter), since, why, authority, tenderedTotal, myTender, oddsA, oddsB, oddsNone, lead ('a'|'b'), expected
  (nach Chancen gewichteter Wert), acceptA, acceptB (angedient im Verhältnis zum Spielerbestand), playersHeld, raiseOpen,
  raiseDay, raised, hints[]}`.
- Hauptversammlung: Gegenanträge einer Kampagne tragen `campaign` (Kampagnen-ID) und `pid` (Initiator); sie verfallen nicht
  zum Stichtag. Zum Stichtag tragen Initiatoren und Unterstützer ihre Stimme ein (`agm.castInternal`), sofern sie zum Punkt
  noch nicht selbst abgestimmt haben.
- Kalender: `Bieterkampf: Ende der Annahmefrist …` und `Bieterkampf: Frist zur Nachbesserung für …`.
- Mitteilungen (`firmPress.release`): `activist` (Stellungnahme zum Start und zum Ergebnis, Fakten `headline`, `summary`,
  `partner`), `bid_war` (Ziel, ad hoc), `takeover_offer` (Gegenbieter), `bid_raise` (Nachbesserung, ad hoc).
- Erfolg `activist_win` („Aktionärsstimme“, Gruppe Firmenleben).

### Server-API (für Module)

- `g.pAct.launch(p, o)`, `g.pAct.pledge(p, o)`, `g.pAct.whyNot(p, stock, {clan})`, `g.pAct.support(c)`, `g.pAct.chance(c, s)`,
  `g.pAct.view(symbol)`, `g.pAct.stockView(symbol, pid)`, `g.pAct.saleTargets()`, `g.pAct.onSaleOffer(symbol)`,
  `g.pAct.onAgmAnnounced(m, s)` (aus `agm.announce`), `g.pAct.onAgmCut(m)` (aus dem Stichtag), `g.pAct.noteFill(fill)` (aus
  `game.recordFill`: Sperre), `g.pAct.newDay()` (aus `economy.newDay`), `g.pAct.diag()`.
- `agmsocial.fileCampaignCounter(agm, m, {kind ('strategie'|'entlastung'), target, pid, name, campaign, reason})`,
  `agmsocial.dropCampaignCounter(agm, m, cmId)`.
- `g.corp.counterBid(offer, bidderSym?)` → `offer.rival` oder `null`, `g.corp.raise(offer)`, `g.corp.dropRival(offer, why)`,
  `g.corp.rivalCands(offer)`, `g.corp.inDeal(symbol)` (Ziel, Bieter oder Gegenbieter), `g.corp.tenderedOf(offer, pid)`,
  `g.corp.warDiag()`; `corporate.warOdds(offer)` → `{a, b, lead}`. `g.corp.takeover(target, bidder, {premium: [lo, hi],
  source})` – Aufschlagsspanne für den Verkaufsprozess.
- Angebot `o.rival = {bidder, price, premium, p, knight, sameSector, tenders, day, raiseDay, raiseDone?, accept, why}`;
  `o.raised = {from, day}`; nach dem Abschluss `o.war = {a, aPrice, b, bPrice, knight, raised, win, oddsA, oddsB}`.

### Einstellungen (Gruppe „Unternehmen: Aktivismus & Bieterkampf“)

`pAct` (an), `pActMinPct` (3 %), `pActMinValue` (1.000.000 €, 0 = nur Anteil), `pActFee` (25.000 €), `pActCooldownDays` (63),
`pActBoardDays` (20), `pActBaseChance` (10 %), `pActFullPct` (10 %), `bidWar` (an), `bidWarChance` (12 %), `bidWarHostileK`
(2×), `bidWarStepMin` (5 %), `bidWarStepMax` (12 %), `bidWarRaiseChance` (50 %), `bidWarExtendDays` (5).

### Diagnose

Abschnitt `aktivismusBieterkampf`: `kampagnen` (laufend, beendet, Zähler, Verkaufsprozesse) und `bieterkampf` (Zähler
`gegenangebote`, `nachbesserungen`, `siegA`, `siegB`, `ohne`; laufende Bieterkämpfe mit Chancen).

## Telefonkonferenz, Directors' Dealings, Leerverkäufer-Studien (`npccall.js`, `npcdeals.js`, `npcshort.js`, Client `public/js/npcdesk.js`)

Nur Computerfirmen (NPC-Aktien), BALANCING.md Abschnitt 51. Anzeige auf der Aktienseite (Reiter „Unternehmen“, unter
„Prognose & Investorentag“) und im Firmenporträt (Klappen „Telefonkonferenz zu den Zahlen“, „Directors' Dealings“,
„Leerverkäufer-Studien“).

### Client → Server

| Aktion | Daten | Antwort |
|---|---|---|
| `npcCall` | `{id}` | `{call}` – Abschrift einer Konferenz (nur lesend) |
| `npcDesk` | `{symbol}` | `{desk}` – wie `company.desk` (nur lesend) |
| `npcCallAsk` | `{symbol, topic?, text?, op?: 'withdraw'}` | `{calls}` – Frage einreichen (ersetzt die eigene) oder zurückziehen; neue Sicht `desk.calls` |

`npcCallAsk`: nur Aktionäre des Werts (ab `npcCallAskMinPct` % der Aktien), nicht gesperrte Konten. `topic` aus
`prognose|schulden|produkte|strategie|umbau|dividende` oder `text` (10–200 Zeichen, als Frage formuliert, ohne Links,
Beleidigungen, echte Firmen/Marken/Orte und Personennamen außer Firma und Vorstand; ein passendes Thema wird erkannt).

### Server → Client

- `{type: 'newsCall', id, call}` – die Zahlenmeldung `id` verweist jetzt auf die Konferenz `call` (`news.call`).
- `{type: 'npcCallText', id, call}` – das Sprachmodell hat die Antworten nachgereicht.
- Zusammenfassung einer Studie vom Sprachmodell: wie gewohnt `{type: 'newsText', id, press}`.

### Datenstrukturen

- `company.desk` und `portrait.desk` (oder `null` bei Spielerfirmen, Anleihen usw.): `{calls, deals, shorts[], houses}`.
- `calls`: `{on, list[] (Aktienseite die letzten 2, Porträt bis 12), ask: {can, why, minPct, nextDay, waiting, topics[] {k,
  label, q}, mine: {topic, topicLabel, text}|null, max}|null}`. Konferenz: `{id, symbol, name, day, ts, quarter, ceo, by
  ('vorlage'|'ki'), newsId, title, parts[] {role: 'intro'|'q'|'a', who, text, topic, topicLabel, tone ('offen'|
  'ausweichend'|'vorsichtig'|'souverän'), player}, askedBy}` (Name des Fragestellers, keine Spieler-ID).
- `deals`: `{on, rows[] {id, symbol, day, ts, who, role, side ('buy'|'sell'), qty, price, value, reason, cluster, newsId},
  blackoutDays, inBlackout, blackoutFrom, board[] {name, role}}`.
- `shorts[]`: `{id, symbol, name, house, kind ('bilanz'|'produkt'|'schulden'), kindLabel, day, ts, title, summary, by,
  points[] {k, label, text}, dropPct, status ('offen'|'bestaetigt'|'widerlegt'|'eingestellt'), resDay, newsId, replyId,
  recordAtPub, record {hits, misses, n, rate}, ceoOut?}`. Die Wahrheit steht nicht in der Sicht.
- `houses[]`: `{house, hits, misses, n, rate}` (nur wenn die Firma Studien hat).
- Meldungen (`news[]`, ohne Stimmung und Kurswirkung über `addNews`): `dd-…` (Feld `dd`, Quelle „Meldung nach
  Marktmissbrauchsrecht“), `sr-…` (Feld `sr`, Text in `press`), `srr-…` (Auflösung); die Zahlenmeldung `earn-…` trägt `call`.
- Ursachen der Kursbewegung: „Directors' Dealings: Insiderkauf|Häufung von Insiderkäufen|Insiderverkauf“, „Leerverkäufer-Studie:
  <Haus>“, „Leerverkäufer-Studie bestätigt|widerlegt: <Haus>“.
- Mitteilung (`firmPress.release`, Stufe `adhoc`): `shortreply` „Stellungnahme zur Leerverkäufer-Studie“ (Fakten `headline`,
  `summary`, `partner`) mit Analystenreaktion.
- Watchlist-Alarme: neue Arten `call`, `dealings`, `shortreport` in `notifyPrefs.watch.k` (Vorgabe an).
- Je Aktie in `s.fund`: `srLog` (Abschlag der offenen Studie im inneren Wert, Logarithmus), `tilt {v, q}` (Schieflage der
  nächsten `q` Quartalsüberraschungen, nur bei zutreffender Studie).
- Meta: `npcCall {calls[], asks {SYM: [{pid, name, topic, text, free, day}]}, cnt {day, n}, stats}`, `npcDeals {salt,
  list[] (mit verborgenem k), pend[], nudge {SYM: {q, sum}}, stats}`, `npcShort {salt, list[] (mit verborgenem x: truth,
  pTrue, w, log), houses {Haus: {hits, misses}}, stats}`.
- Server-API: `g.npcCall.onEarnings(stock, ev, news)` und `g.npcShort.onEarnings(stock)` (aus `economy.js`),
  `g.npcCall.takes(stock)` (dann entfällt der Konferenz-Auszug aus `mktai.js`), `g.npcDeals.newDay()`, `g.npcShort.newDay()`
  (aus `game/day.js`), `g.npcShort.publish(stock, {truth?, house?, kind?})`, `g.deskView(symbol, player?, {full})`.
- Sprachmodell-Zwecke: `npcCall` („Telefonkonferenz (Firmen)“, nur die Antworten, gleiche Zahl, keine fremden Zahlen) und
  `npcShort` („Leerverkäufer-Studien (Firmen)“).
- Diagnose: Abschnitt `npcKonferenzInsider` (Zähler, Trefferquote der informierten Geschäfte, offene Studien ohne Wahrheit).

### Einstellungen (Gruppe „Unternehmen: Konferenz, Insider & Leerverkäufer“)

`npcCall` (an), `npcCallPerDay` (6), `npcCallQuestions` (an), `npcCallAskMinPct` (0 %), `npcCallKeep` (4), `npcCallLlm` (an),
`npcCallPerHour` (10); `npcDeals` (an), `npcDealsPerQ` (0,8), `npcDealsBlackout` (10 Handelstage), `npcDealsAcc` (62 %),
`npcDealsNoiseSell` (45 %), `npcDealsNudge` (0,3 %), `npcDealsNudgeCap` (1 %); `npcShort` (an), `npcShortPerYear` (3),
`npcShortMax` (2), `npcShortDrop` (6 %), `npcShortCeo` (40 %), `npcShortLlm` (an), `npcShortPerHour` (6).

## Infomonitor (E-Ink) (`src/routes/eink.js`, `src/eink/`)

Ablauf, Bitformat und Firmware: `docs/INFOMONITOR.md`. Gerät-Antworten mit `Cache-Control: no-store` bzw. `no-cache`,
Fehler als `{error, code}`.

### Gerät (ohne Sitzung)

| Route | Zweck |
|---|---|
| `POST /api/device/pair/start` | `{model, fw}` → `{id, secret, code, expiresIn: 600, poll: 5}`. Höchstens 12 je Stunde und Anschluss. |
| `POST /api/device/pair/screen` | `{id, secret, fmt, rot}` → Einrichtungsbild (Code und QR-Code auf `<host>/?infomonitor=<code>`) |
| `POST /api/device/pair/poll` | `{id, secret}` → `{status: waiting\|paired\|expired\|unknown\|revoked\|paired-done}`; bei `paired` einmalig `{key, name, player}` (404 bei `unknown`, 410 bei `expired`) |
| `GET /api/device/frames?skip=&fmt=&rot=` | Sammelabruf (ab Firmware 1.3.2): alle sichtbaren Seiten außer `skip` in einer Antwort, je Seite bedingt. `fmt`: `bw` (Standard), `planes`, `gray2`. Kopf rein: `Authorization`, `X-Have` (`2="etag",3="etag"` – ETags der Kopien im Gerät). Antwort 200 `application/octet-stream`: je Seite eine Zeile `<seite> <200\|304> <länge> <etag> <seiten-id>\n` und danach `<länge>` Byte Bild (bei 304: 0). Kopf raus: `X-Pages`, `X-Page-Set`, `X-Parts`. Gilt wie `X-Prefetch` nicht als angezeigt, nie das Nachtbild. |
| `GET /api/device/frame?page=&fmt=&rot=` | `Authorization: Bearer wbd_…`. `fmt`: `planes` (Standard, 2 × 52.272 Byte), `bw` (52.272), `gray2` (104.544), `png`. `rot`: `cw` (Standard), `ccw`, `none`. Kopf rein: `If-None-Match`, `X-Battery` (%), `X-RSSI` (dBm), `X-Firmware`, `X-Wake` (ab Firmware 1.2.0: `timer` \| `button`), `X-Prefetch: 1` (ab 1.2.0: nur für den Flash-Zwischenspeicher, gilt nicht als angezeigt), ab 1.3.0 `X-Diag` (Kennwerte `k=v;…`), `X-Keys` (Tastendrücke mit Spannungen), `X-Rollback` (Version, von der das Gerät zurückgefallen ist). Kopf raus: `ETag`, `X-Refresh` (Sekunden), `X-Page`, `X-Pages`, `X-Page-Id` (`nacht` = Nachtbild), `X-Page-Set` (Kennung der Seitenauswahl samt Reihenfolge), `X-Home`, `X-Orient`, `X-Rest` (nur in der Nachtruhe: Sekunden bis zu ihrem Ende), `X-Firmware-Target` (fehlt nach misslungenem Update dieser Version), `X-Config` (Geräte-Einstellungen `pu=;pf=;ss=;bc=;g=`), `X-Note` (ID der Meldung im Band). Ab Firmware 1.3.2: Kopf rein `X-Acts` (Wirkung der Tastendrücke), `X-Refresh` je angezeigter Seite und am Netzteil (`pageSecs`), Zustandsfeld „Schläft · Einschaltknopf“ im Bild. Ab Firmware 1.4.4 in `X-Diag` zusätzlich `wn` (Nummer der Wachphase; der Server zählt damit Weckgründe aus `X-Wake` und `rr`) und nach einem misslungenen Update `of`/`oh`/`oe`/`ov` (Grund, HTTP-Status bzw. Ladestand, `Update.getError()`, Version; docs/INFOMONITOR.md). 304 bei gleichem ETag – oder bei nur unwesentlicher Änderung mit dem ETag des angezeigten Bilds (höchstens 30 Minuten im Handel, sonst 2 Stunden); 401 `unknown`/`revoked`, 403 `blocked`. |
| `POST /api/device/status` | `{battery, rssi, fw}` → `{ok, name, firmware}` |
| `GET /api/device/firmware` | OTA-Abbild (nur App) mit `X-Firmware-Version` und `X-Firmware-Sha256`; 404 ohne Firmware. Der Server merkt sich die Auslieferung und erwartet beim nächsten Abruf die neue Version. |
| `POST /api/device/report` | ab Firmware 1.3.0: Selbsttest-Bericht (JSON, feste Felder, SSID wird nur gehasht gespeichert) → `{ok, at}` |
| `POST /api/device/note/done` | ab Firmware 1.3.0: `{id}` Meldung im Band erledigt (auch im Posteingang gelesen) → `{ok, id, inbox}`; 404 `{code: "none"}` ohne offene Meldung |
| `POST /api/device/act` | ab Firmware 1.5.0: Aktion per Taste `{page, act, nonce}` – `page` Seitennummer (wie beim Blättern) oder Seiten-ID, `act` aus `X-Act` (`up`/`dn` Tagestipp im Morgen-Briefing, `yes`/`no`/`abs` Abstimmung auf `abstimmung`, `acc`/`dec` Battle-Einladung auf `einladung`, `nx`/`ok`/`sk` Tippspiel auf `tipps`, `fr`/`ok`/`vw`/`ab` vorbereitete Order auf `freigabe`), `nonce` die 12 Hex-Zeichen aus `X-Act`. → 200 `{ok: true, text}` (Bestätigung, steht 3 Minuten im Band der Seite); 409 `{code: "stale"}` (Bild veraltet, fremdes Gerät) bzw. `{code: "same"}` (schon so abgegeben), 410 `{code: "expired"}` (Frist vorbei), 400 `invalid`, 422 `refused` (Spiel lehnt ab), 429 `rate` (mehr als 8 in 10 Minuten je Gerät; Blättern `nx`/`sk`/`fr`/`ab` getrennt, 40 in 10 Minuten). Keine freie Ordereingabe: nur die zweistufige Freigabe einer im Spiel vorbereiteten Order (Sicherheitsband, Prüfungen wie `order`, Audit-Log). Frame-Abruf: Kopf rein `X-Cap: act` (oder `X-Firmware` ≥ 1.5.0) → Kopf raus `X-Act: <nonce>/<n>/<p>/<e>` (Tasten „Weiter“ 1 s, „Zurück“ 1 s, „Zurück“ 3 s; `-` = keine; auch bei 304). Sammelabruf `GET /api/device/frames?…&acts=1`: je Zeile zusätzlich `<unterseiten> <aktionen|->`. Ab 1.5.0 hängt außerdem die Flächenfüllung der Kursbilder am Format (Raster bei `bw`, Hellgrau bei `planes`/`gray2`, `docs/INFOMONITOR.md`). |
| Ab Firmware 1.6.0 | Kopf rein `X-Cap: act,rle,delta,clk`. Nur mit diesen Kennungen (sonst alles wie bisher): Format `bw` gepackt (`X-Enc: rle`, PackBits) oder als Differenz zur Kopie aus `If-None-Match` (`X-Enc: delta`, `X-Base: <etag>`; Kopf y0/n als u16 LE, dann PackBits von alt XOR neu über n Zeilen), dazu `X-Img-Crc` (CRC-32 wie zlib über die entpackte Ebene, 8 Hex-Ziffern). ETag gilt immer für das ungepackte Bild. Uhr-Felder `X-Field: k:x:y:w:h:s:f:t+…` (`wh` Wochentag und Uhrzeit, `t` = Zeitzonen-Versatz in s; `cd` Countdown, `t` = Ziel in s seit 1970; `ns` = kein Zustandsfeld; `-` = keine) und `X-Now` (Uhrzeit des Servers in s). Sammelabruf mit `z=1`: je Zeile zusätzlich `<enc|-> <crc|-> <felder|->`; Basis einer Differenz ist die Kopie aus `X-Have`. `X-Config` `pu=1` ab Werk (außer selbst ausgeschaltet), `X-Refresh` bei Akku unter 20 % ×2, unter 10 % ×4 (nicht am Netzteil, höchstens 4 h). `X-Diag` zusätzlich `wi` (0 DHCP, 1 gespeicherte Adresse, 2 Rückfall auf DHCP), `cl` (Kälte-Stufe), `zb` (Byte über die Leitung), `ze` (0 roh, 1 rle, 2 delta, 3 Differenz verworfen), `tk` (nachgezeichnete Uhr-Felder). `POST /api/device/keycal`: je Taste optional `pos` (`rl`, `rr`, `b1`…`b4`, Lage am Gehäuse) – Grundlage der Tastenschilder am Bildrand. Spieler: `PATCH /api/eink/devices/:id {keys: {pos: [...]}}` (Lage je Taste, `null` = unbekannt), `{opt: {labels: "aus"\|"aktionen"\|"wach"}}` (Tastenschilder). |
| Ab Firmware 1.8.0 | Kopf rein `X-Cap: …,ttl,p20` (bzw. `X-Firmware` ≥ 1.8.0). `p20`: Sammelabruf (`/frames`), Abruf mit Bild (`/bundle`, ab 1.7.0: angezeigte Seite als erste Zeile, Kopfzeilen wie `/frame`), `X-Have` und Unterseiten gelten für die Plätze 1…20 statt 1…12, bis zu 16 Unterseiten je Abruf. `ttl`: Kopf raus `X-Ttl` (Sekunden, so lange gilt die Kopie im Gerät ohne Nachfrage; 0 = nicht zwischenspeichern) und mit `z=1&ttl=1` je Zeile ein 11. Feld `<ttl\|->`. Unveränderte Seiten (ETag aus `X-Have`) kommen wie bisher nur als Zeile mit 304; der Server rastert sie nicht einmal. `X-Diag` zusätzlich `sk` (SD-Karte: 0 nicht eingebaut, 1 eingebunden, 2 Fehler, 3 pausiert, 4 nicht gebraucht), `sn` (Kopien auf der Karte), `sm` (ms zum Einbinden), `fk` (freier Flash in KiB), `cb`/`cw` (Byte und ms der letzten gepackten Kopie), `ol`/`on` (Seitenwechsel per Taste ohne bzw. mit WLAN). |

Grenzen: 120 Anfragen je 10 Minuten und Anschluss für Bilder, Status und OTA; 240 für Kopplungsabfragen. Alle anderen Pfade unter
`/api/device/` antworten 404.

### Spieler

| Route | Zweck |
|---|---|
| `GET /api/eink` | `{devices[{id, name, model, created, lastSeen, battery, rssi, fw, blocked, ready, fetches, orient, update, forecast{days, text}\|null}], max: 5, prefs{pages[], mode, home, night{from, to}\|null, nightKey}, pages[{id, title}], modes{}, homes{}, nights{}, firmware, view{qr, fill, range: tag\|woche\|monat, big: depot\|Kürzel, card: auto\|Kürzel}, viewChoices[{sym, name, held}], ranges{}, maxOn: 20, cachePages: 12, risk{ko, margin}, riskChoices{}}` |
| `PUT /api/eink/view` | `{qr?: boolean, fill?: boolean, range?: tag\|woche\|monat, big?: depot\|Kürzel, card?: auto\|Kürzel, font?: normal\|gross\|sehrgross, land?: aus\|links\|rechts, skip?: boolean}` – Anzeige: QR-Codes (Vorgabe an), Kursbilder der Seite „Kurse“, Wert der Großanzeige (gelistetes Kürzel, sonst 400), Firmen-Steckbrief (`auto` = reihum Depot und Merkliste, sonst ein gelistetes Kürzel), Schriftgröße (kleinste Schrift 17/20/24 px; groß und sehr groß mit weniger Zeilen und ohne Nebenspalten), Querformat für Depot im Detail, Kurse, Termine und Merkliste (Tasten links/rechts), leere Seiten überspringen (Vorgabe an); ungültige Werte 400. Jede Änderung macht die Bilder und ETags des Spielers ungültig. Antwort `{view, viewChoices, ranges, nightImages, fonts, lands}` (Auswahllisten Schlüssel → Text, auch in `GET /api/eink`) |
| `PUT /api/eink/prep` | `{symbol, side, qty, type: "limit"\|"market", price?, tif?: "day"\|"gtc"}` legt die Order für die Infomonitor-Seite „Order freigeben“ an (nur Hauptdepot, ohne Bracket/OCO/Iceberg; ersetzt eine frühere), `{ttl: 15\|60\|240\|1440}` setzt, wie lange sie gilt (Minuten); `DELETE /api/eink/prep` verwirft sie. Antwort `{prep{sym, side, qty, type, price, tif, at, until}\|null, prepTtl, prepTtls[], prepBand}`, auch in `GET /api/eink` |
| `PUT /api/eink/risk` | `{ko?: 1\|2\|3\|5\|8, margin?: 60\|70\|80\|90}` – Schwellen der Seite „Orders & Risiko“ (Vorgabe 3 % bzw. 80 %): Turbo näher an der Knock-out-Schwelle bzw. Margin-Auslastung ab diesem Wert lösen den Ereignis-Sprung auf die Seite aus (sonst 400); Antwort `{risk{ko, margin}, riskChoices{ko[], margin[]}}`, beides auch in `GET /api/eink` |
| `PUT /api/eink/prefs` | `{pages?: [IDs in Reihenfolge], mode?: boerse\|akku\|m15\|h1, home?: m10\|h1\|nie, night?: aus\|22-7\|23-6\|{from, to}, noteAuto?: boolean}` (`noteAuto`: eilige Meldungen einmal als Seite „Benachrichtigungen“ einschieben, ab Werk an; mindestens eine Seite, höchstens `maxOn` = 20 gleichzeitig – eine ältere, längere Auswahl lässt sich weiter ordnen und verkleinern; Nachtruhe in vollen Stunden 0–23, Beginn ≠ Ende; sonst 400) |
| `POST /api/eink/pair` | `{code}` – koppelt das Gerät mit diesem Code; 8 falsche Codes je 10 Minuten, höchstens 5 Geräte |
| `PATCH /api/eink/devices/:id` · `DELETE /api/eink/devices/:id` | umbenennen `{name}`, Ausrichtung `{orient}`, Geräte-Einstellungen `{opt: {partial, fullEvery, slide, slideMin, lowBatt, gray}}` (fehlende Felder bleiben, 400 bei ungültigen Werten), Update erneut freigeben `{otaRetry: true}` · abmelden (Schlüssel sofort ungültig). Die Geräteansicht in `GET /api/eink` enthält `opt` und `diag` (Kennwerte, Tastendrücke, letzte Berichte, Ereignisse, `ota`). Dazu `wake` (Weckgründe 24 h/7 Tage `{t, b, k, r, ac, tb}`, letzter Weckgrund mit `rrText`, `warn` „wacht am Akku nicht von selbst auf“, `updHint`) und `otaErr` (Grund des letzten misslungenen Updates, ab Firmware 1.4.4); beides auch in `GET /api/admin/eink`. |
| `GET /api/eink/preview/:page` · `GET /api/eink/preview-setup` | PNG-Vorschau (genau das Gerätebild); `:page` auch `nacht` (Nachtbild) |

### Admin und öffentlich

`GET /api/admin/eink` → `{devices[{…, player, notModified, errors}], pending, diag, firmware}`; `POST /api/admin/eink/:id`
`{op: block|unblock|revoke}` (Audit-Protokoll). `diag` enthält nur Zahlen (Geräte, aktive, Bilder, 304, davon unwesentliche Änderungen, Nachtbilder, Abrufe für den Zwischenspeicher `prefetches`, vorausgerenderte Seiten `prerenders`, Fehler, Renderzeit,
Renderzeit je Seite `renderPages` {id: {n, avgMs, maxMs}}, Firmwarestände, Spieler je Takt und Nachtruhe, Median der Akku-Prognosen) ohne Namen oder Schlüssel. Öffentlich: `GET /firmware/xteink-x3/manifest.json` und die darin genannten `.bin`,
`GET /vendor/esptool.js` (esptool-js aus `node_modules`, für den Web-Flasher).


## Kalender-Abo (iCal) (`src/calfeed.js`, `src/routes/calfeed.js`, Client `public/js/calsub.js`)

Nur lesbarer iCalendar-Feed (RFC 5545, kein CalDAV) mit den Terminen des Ereigniskalenders (`views.calendar`) für
Kalender-Apps (iPhone/iPad und Mac „Kalenderabonnement“, Google „Per URL“, Outlook „Aus dem Internet abonnieren“,
Thunderbird „Im Netzwerk“). Einstellung `calFeed` (Gruppe „Kalender-Abo“, Standard an; `CAL_FEED=off`).

### Feed (ohne Sitzung)

`GET /cal/<schlüssel>.ics` (auch `HEAD`) → `200 text/calendar; charset=utf-8`, `Cache-Control: private, max-age=900`,
`ETag` (304 bei passendem `If-None-Match`), `Last-Modified` (Viertelstunde der Erzeugung, = `DTSTAMP`). Unbekannter oder
kaputter Schlüssel, gesperrtes oder gelöschtes Konto, abgeschaltete Funktion: `404` mit `Nicht gefunden` (ohne Grund).
Grenzen: 120 Abrufe je 10 Minuten und Anschluss, 30 je 10 Minuten und Schlüssel (`429`, `Retry-After: 600`); die Antwort
wird je Spieler und Filter 60 Sekunden zwischengespeichert.

| Parameter | Bedeutung |
|---|---|
| `nur=depot,watchlist` | Termine mit Kürzel nur zu Werten im Depot (Haupt- und Battle-Depots, Basiswerte eigener Optionsscheine) bzw. auf der Watchlist; Termine ohne Kürzel (Zinsentscheid, Politik, Saison, Konjunktur) steuert nur `arten` |
| `arten=<gruppen>` | Kommaliste aus `zahlen` (earnings), `dividende` (exdiv), `hv` (agm), `unternehmen` (corporate, split, rating, ipo), `faellig` (expiry), `battle` (Wertung eigener laufender Battles, Ende nach der Battle-Uhr), `konjunktur` (macro), `zins` (cb), `politik` (bill, law, election), `saison` (season), `auktion` (auction), `sonstige` (neue Arten). Ohne Parameter: alle außer `auktion`; leer = keine |
| `alarm=<minuten>` | `VALARM` (`ACTION:DISPLAY`, `TRIGGER:-PT<n>M`) vor jedem Termin außer Routine (Auktion, Konjunktur, Ex-Tag); höchstens 2880 |
| `routine=1` | Erinnerung auch bei Routineterminen |

Inhalt: `X-WR-CALNAME:WiBoSim Termine`, `X-WR-TIMEZONE` (Einstellung `timezone`), `REFRESH-INTERVAL;VALUE=DURATION:PT1H`,
`X-PUBLISHED-TTL:PT1H`. Je Termin (2 Tage zurück bis 30 Tage voraus, höchstens 300) ein `VEVENT` mit `UID`
`<art>-<kürzel|alle>-<JJJJMMTT in Spielzeitzone>-<hash des Titels ohne Ziffern>@wibosim` (Aktualisierungen ersetzen den
Termin), `DTSTART`/`DTEND` in UTC (15 Minuten für Auktion, Konjunktur, Ex-Tag; 60 für Saisonende und Wahl; sonst 30),
`SUMMARY` `WiBoSim: <Titel>`, `DESCRIPTION` (Detail, Art, Link ins Spiel), `URL` (`/firma/<SYM>` für Aktien, `/#battles`
für Battles, sonst `/#termine`), `CATEGORIES:WiBoSim,<Art>`, `TRANSP:TRANSPARENT`. CRLF, Zeilen auf 75 Oktette gefaltet, TEXT maskiert.
Datenschutz: nur öffentliche Termine; eigene Optionsscheine nur mit Produktname (keine Stückzahl), keine Kontostände,
keine Bestände.

### Spieler

| Route | Zweck |
|---|---|
| `GET /api/calfeed` | `{enabled, active, token\|null, created, used, groups{key: label}, defaults[], alarms[]}` – `token` nur für den Spieler selbst |
| `POST /api/calfeed` | Schlüssel erzeugen bzw. neu erzeugen (alte Adresse sofort ungültig) → wie `GET` |
| `DELETE /api/calfeed` | Abo beenden → wie `GET` |

**Schlüssel.** `wbc_` + 43 Zeichen base64url = HMAC-SHA256 über Spieler-ID und eine zufällige Kennung `p.calFeed.n` mit dem
Server-Geheimnis der Einladungen (`INVITE_SECRET` bzw. `DATA_DIR/invite.key`, nicht in der Datenbank). Gespeichert wird nur
`p.calFeed {n, created, used}`; der Klartext entsteht bei Bedarf neu, damit das Spiel die Adresse wieder anzeigen kann.
Kein Protokoll schreibt den Pfad (der Antwortzeit-Zähler erfasst nur `/api/` und `/mcp`); wer vor dem Spiel einen Proxy mit
Zugriffsprotokoll betreibt, sollte `/cal/` dort ausnehmen. Diagnose-Export: Abschnitt `kalenderAbo` nur mit Zahlen (aktive
Schlüssel, Abrufe 24 h/7 Tage, seit Start abgerufen, zwischengespeichert, gebremst, nicht gefunden). Audit: `calFeedCreate`,
`calFeedRenew`, `calFeedRevoke` (ohne Schlüssel).

## reMarkable (`src/remarkable/`, `src/routes/remarkable.js`, Client `public/js/remarkable.js`)

Morgenausgabe „Wiborischer Kurier“, Wochenplan und weitere Unterlagen (Abendbericht, Wochenbericht, Analystenmappe,
Börsenprospekt, HV-Einladung, Vorstandsmappe als PDF, Handbuch als EPUB) über die reMarkable-Cloud (rmapi, inoffizielle
Schnittstelle). Arten (`kind`): `kurier woche abend wochenbericht mappe prospekt hv vorstand handbuch`. Tagesgrenze:
Einstellung `remarkableDailyMax` (Standard 6, `REMARKABLE_DAILY_MAX`).
Aufbau, Datenschutz und Grenzen: `docs/REMARKABLE.md`. Einstellung `remarkable` (Gruppe „reMarkable“, Standard an;
`REMARKABLE=off`); nutzbar nur mit `WIBOSIM_SECRET_KEY` und rmapi (`RMAPI_BIN`).

| Route | Zweck |
|---|---|
| `GET /api/remarkable` | `{available, reason, paired, pairedAt, state: frei\|ok\|fehler\|abgelaufen, stateText, prefs, folder, keepMax, devices[{id, label}], last{<art>: schlüssel}, sent{kind, at, name, test}, lastError{kind, at, text}, pending[{kind, name, test, tries, at, running}], connectUrl, openTime, closeTime, tz, kinds[{id, label}], daily{used, max, adminMax}}` – nie Token oder Texte von rmapi |
| `POST /api/remarkable/pair` `{code}` | Einmalcode (8 Zeichen) gegen Geräte-Token tauschen; 5 Versuche je Stunde → wie `GET` |
| `DELETE /api/remarkable` | Entkoppeln: Token, Einstellungen, Aufträge gelöscht → wie `GET` |
| `PUT /api/remarkable/prefs` | `{kurier\|woche\|abend\|wochenbericht: {on, time: "HH:MM"}, mappe: {auto}, prospekt: {on}, hv: {on}, vorstand: {on, monthly}, dev: move\|pro\|rm2, handbuch: {format: pdf\|epub}, keep: 1…30, limit: 1…50\|null}` (Uhrzeit der Börse; `limit` höchstens die Grenze der Spielleitung, `null` = deren Wert) → wie `GET` |
| `POST /api/remarkable/test` | aktuelle Morgenausgabe sofort senden (höchstens 3 je Stunde, 1 je Minute; zählt nicht zur Tagesgrenze) → wie `GET` |
| `POST /api/remarkable/send` `{kind: mappe, symbol}` \| `{kind: handbuch}` | auf Knopfdruck senden → wie `GET`; `409` nicht gekoppelt/abgelaufen/schon unterwegs, `400` keine notierte Aktie bzw. andere Art, `429` Tagesgrenze erreicht |
| `POST /api/remarkable/preview` `{kind, dev?, symbol?, format?}` | `{url}`: einmalige Adresse `/rm/vorschau/<schlüssel>.pdf` (Handbuch: `.pdf` oder `.epub` nach `format` bzw. Einstellung `handbuch.format`), 2 Minuten gültig; `symbol` wählt die Aktie der Analystenmappe (sonst erster Depotwert); Prospekt/HV: erster laufender Börsengang bzw. erste offene Versammlung (eigene zuerst) |
| `GET /rm/vorschau/<schlüssel>.pdf\|.epub` | ohne Sitzung: PDF inline (`Content-Disposition: inline`, `no-store`, ohne Seiten-CSP) bzw. EPUB als Download (`application/epub+zip`), danach 404; 404 mit Hinweis, wenn es für die Art gerade keine Daten gibt; 10 Vorschauen je 10 Minuten und Spieler |
| `POST /api/remarkable/formular` `{kind: ordermappe\|zeichnung\|tippbogen\|stimmzettel\|tagebuch}` | Formular anlegen (Inhalt und Lage der Kästchen gespeichert) und senden; zählt zur Tagesgrenze → wie `GET /vorschlaege`; `409` nicht gekoppelt/abgelaufen/Tagebuch von heute schon da, `404` nichts zum Ausfüllen (z. B. kein Börsengang), `429` Tagesgrenze |
| `POST /api/remarkable/abholen` | ausgefüllte Formulare jetzt abholen (höchstens 6 je Stunde, 1 je Minute; zählt nicht zur Tagesgrenze) → wie `GET /vorschlaege` |
| `GET /api/remarkable/vorschlaege` | `{available, reason, paired, state, forms[{id, kind, title, name, created, expires, state: wartet\|offen\|verfallen\|fehler, sentAt, fetchedAt, missing, err, grid, alt, open}], proposals[{id, form, formKind, row, rev, type: order\|ipo\|tip\|agm, status: offen\|unklar\|bestaetigt\|verworfen\|verfallen, note, text, values, open[{field, label, cands[], why}], result, created, updated, decided, live{text, price, limit, cost, warn[], err}}], openCount, fetch{at, queued, next, last{at, added, changed, pages}}, diary, kinds[{id, label}], daily{used, max}, now}` |
| `POST /api/remarkable/vorschlaege/:id/ok` `{values?: {side?, qty?, limit?, valid?, choice?, conf?, "vote.<punkt>"?}}` | **einen** Vorschlag bestätigen – erst jetzt Order/Zeichnung/Tipp/Stimme; `values` füllt unklare Teile (nur erlaubte Werte) → `{ok, text, view}`; `400` Angabe fehlt/ungültig oder Spielregel verletzt (Vorschlag bleibt offen), `404` fremd/unbekannt, `409` schon entschieden oder verfallen. Audit `remarkableConfirm` |
| `POST /api/remarkable/vorschlaege/alle` | alle **klaren** offenen Vorschläge bestätigen, unklare bleiben → `{results[{id, ok, text}], view}`. Audit `remarkableConfirm` |
| `POST /api/remarkable/vorschlaege/:id/nein` | verwerfen → wie `GET /vorschlaege` |
| `GET /api/remarkable/tagebuch?q=JJJJ[-MM[-TT]]&n=1…60` | `{q, pages[{id, date, doc, page, label, svg, w, h, changed}]}` (neueste zuerst; anderes `q` wird ignoriert) |
| `GET /api/remarkable/tagebuch?woche=JJJJ-MM-TT` | Wochenansicht: `{week{from, to, kw, year, label}, today, pages[{… wie oben, day}], weeks[{from, kw, year, n}]}` – Seiten der Woche (Montag bis Sonntag) aufsteigend nach Tag, `weeks` alle Wochen mit Seiten; ungültiges Datum = aktuelle Woche |
| `GET /api/admin/remarkable` | nur Admin: `{enabled, secretReady, program, keyMatches, kopplungen, aktiv, abgelaufen, mitFehler, morgenausgabe, wochenplan, eingeschaltet{abend, wochenbericht, prospekt, hv, vorstand, mappeAuto}, tagesgrenze, geraete{}, warteschlange, laeuft, seitStart{versendet, jeArt{}, gedrosselt, satzMs, satzMaxMs, fehler, wiederholt, aufgegeben, abgelaufen, vorschau, aufrufe, aufraeumen, kopplungen, entkoppelt, fehlerArten{}}}` |

Tabelle `remarkable (player, data JSON, updated)`: `box` (verschlüsselte rmapi-Konfiguration, `secretbox.js`), `key`
(Fingerabdruck des Schlüssels), `pairedAt`, `state`, `prefs`, `last` (zuletzt zugestellte Ausgabe je Art), `sent`, `err`
(nur Art und Zeit), `n`, `daily {day, n}` (Tagesgrenze), `seen {art: [kennung]}` (bereits versandte Ereignisse). Diagnose-Export: Abschnitt `remarkable` (wie die Admin-Ansicht). Audit: `remarkablePair`,
`remarkableUnpair`. Posteingang: „reMarkable: Kopplung abgelaufen“ (Art `info`, einmal je Ablauf).
Rückkanal: Tabellen `rm_forms (id, player, data JSON, updated)` (Modell, Lage der Kästchen, Zustand, Kalibrierung,
Vorschläge; höchstens 40 je Spieler) und `rm_diary (id, player, date, data JSON, updated)` (SVG je Seite, höchstens 120
je Spieler); beide werden beim Entkoppeln und Löschen des Kontos geleert. Posteingang: „Vom reMarkable: n Vorschläge
zum Bestätigen“ und „reMarkable: <Formular> verfallen“ (Art `info`, `action.rmBack` → Knopf „Vom reMarkable öffnen“).
Admin-Ansicht zusätzlich `formulare{<zustand>: n}`, `vorschlaegeOffen` und in `seitStart` `abgeholt, heruntergeladen,
unveraendert, vorschlaege, bestaetigt, verworfen, verfallen, tagebuchSeiten, dokFehler`. Aufbau: `docs/REMARKABLE.md`
→ „Rückkanal“.

## Spieler: KI-Texte (`playerai.js`)

Texte rund um das Spiel der Spieler. Jeder Punkt hat einen eigenen Zweck mit Stundenlimit im KI-Leitstand (`spWochenbrief`,
`spKommentator`, `spSpielbericht`, `spFondsbrief`, `spClanchronik`, `spLaudatio`, `spUrkunde`, `spBeispiel`,
`spMeldungscheck`), steht ohne Modell sofort als Vorlage aus den Spieldaten bereit (`by: 'vorlage'`) und wird vom Modell
ersetzt (`by: 'ki'`), wenn dessen Text die Prüfung besteht: keine Zahl, die nicht in den Daten steht, keine Kauf- oder
Verkaufsempfehlung, keine Kursprognose, keine Links, keine echten Namen. Persönliche Texte (Wochenbrief, Urkunde,
Glossar-Beispiel) bekommen nur Daten der betroffenen Person und gehen nur an sie.

### Client → Server

| Typ | Daten | Antwort |
|---|---|---|
| `termExample` | `{term, symbol?}` | `{ex{key, term, symbol, text, by ('spiel'\|'vorlage'\|'ki'), pending, limited?}, quota{max, used, left}}` – Beispiel zu einem Glossarbegriff an der aktuellen Lage (geöffnete Aktie, eigenes Depot). Bei `pending` folgt der Modelltext als Nachricht `termExample`; formulierte Beispiele je Spieler und Handelstag höchstens `paiExamplePerDay`, gleiche Lage eine Stunde aus dem Zwischenspeicher (je Spieler). |
| `myCerts` | – | `{certs[]}` – eigene Urkunden (nur lesen) |

### Server → Client

- `{type: 'termExample', ex}` – nachgereichtes Glossar-Beispiel (gleiche `ex.key` wie in der Antwort; ohne Modelltext `pending: false` mit der Vorlage).
- `{type: 'certs', certs[]}` – Urkundentext vom Modell nachgereicht.
- `{type: 'battleText', id}` – Spielbericht eines beendeten Battles nachgereicht (Client lädt `battles` neu). Laufende Battles
  bekommen neue Kommentatorzeilen über `{type: 'battle', battle, update: true}`.
- `inbox`-Element mit `kind: 'weekletter'` („Dein Depot diese Woche“, Kategorie `weekletter` in den Hinweis-Einstellungen);
  der Modelltext ersetzt das Element mit derselben `id` (`ch.toast: false`).

### Datenstrukturen (zusätzlich)

- Battle: `comments[{id, t, kind ('wechsel'|'schluss'), text, by}]` (höchstens 8; Führungswechsel und Schlussphase, Abstand
  `paiCommentMin`, höchstens `paiCommentMax` je Battle; nicht bei Wochenend-Modi), `report{text, by}` nach dem Ende
  (auch in `battles.history[]`).
- Turnier: `report{text, by}` nach dem Finale (auch im Eintrag der Turnier-Ruhmeshalle).
- Clan (`clan`, `clans`-Detail): `chronicle[{season, text, by}]` (öffentlich, eine Zeile je Saison), `fundLetters[{id, fund, kind
  ('quartal'|'abschluss'), day, season, ts, title, text, by}]` – nur für Mitglieder und Anteilseigner, sonst `[]`.
- Ruhmeshalle: `leaderboard.hallOfFame[].laud{text, by}` (Saisonsieger), `leaderboard.yearHall[].laud{text, by}` (Jahresmeister).
- Urkunde: `{id, ach, title, icon, ts, day, season, holders, humans, text, by}` – bei einem seltenen Erfolg (mindestens fünf
  Spieler und Anteil höchstens `paiCertRarePct` % oder als Erste/r), dazu eine Benachrichtigung „Urkunde: …“.
- Admin: `GET /api/admin/dmreports` liefert je Meldung `ai{flag ('ok'|'anstoessig'|'spam'|'belaestigung'|'offen'), label, why, at, by}`
  oder `null` – nur ein Hinweis, es wird nie automatisch gesperrt oder gelöscht. Ohne Modell (oder bis es antwortet)
  kommt der Hinweis aus der festen Musterprüfung (`by: 'offline'`, `offen` = ohne festen Befund); `by: 'ki'` vom
  Sprachmodell; mit `paiMsgCheck` aus kein Hinweis.

### Einstellungen (Gruppe „Spieler: KI-Texte“)

`paiPerHour`, `paiWeek`, `paiComment`, `paiCommentMin`, `paiCommentMax`, `paiReport`, `paiFundLetter`, `paiClanChronicle`,
`paiLaud`, `paiCert`, `paiCertRarePct`, `paiExample`, `paiExamplePerDay`, `paiMsgCheck`.

## Firmen-Steckbrief und Heute kompakt (`src/steckbrief.js`, Client `public/js/steckbrief.js`, `public/js/kompakt.js`)

- `factCards` (`symbols[]`, höchstens 40; auch `symbol`) → `{facts: {day, on, cards[]}}` – nur lesen, sehr billig. Je Computerfirma
  (Spielerfirmen, Fonds und andere Anlageklassen fehlen) eine Karte `{symbol, name, sector, phase {key, label, since},
  strategy {key, label, since, uncertain}, ceo {name, since, years, grade {grade, label, season} | null, cred {score, label} | null},
  umbau {stage, of: 4, label, mid, done, ok, nextDay, start} | null, activist {fund, stakePct, demand, since, route, text} | null,
  guidance {year, lo, hi, status, day, change {day, dir, lo, hi, fromLo, fromHi} | null} | null, dates[{kind, label, day, dayIn, ts, when, ...}], day}`.
  `dates` sind die nächsten drei Termine (`earnings`, `agm`, `product`, `invday`). Schalter `factCards` (Gruppe „Unternehmen:
  Strategie & Vorstand“); aus → `on: false`, keine Karten. Der Client hält die Karten je Handelstag zwischengespeichert
  (`localStorage factCache`) und fragt gebündelt (40 ms) nach.
- `todayWidget` → `{widget: {day, when, held, watch, dates[{..., symbol, name, mark: Depot|Watchlist}], events[{symbol, kind, tag,
  title, day, ts, name, mark}]}}` – die nächsten 3 Termine eigener Werte (Depot und Watchlist, auch Dividende `exdiv`) und die
  jüngsten Firmenereignisse dieser Werte (Watchlist-Alarme des Tages, Mitteilungen der Firmen).
- Firmenporträt: `portrait.facts` = Karte wie oben (Klappe „Steckbrief“), `null` bei Spielerfirmen oder ohne Schalter.
- App: Ansicht `#kompakt` („Heute kompakt“, erste Verknüpfung im PWA-Manifest), Steckbrief in der Watchlist (aufklappbare Zeile),
  als Popover beim Überfahren von Kürzeln (Maus) bzw. als Blatt nach langem Tippen (Touch).
- Infomonitor: die Ereignisse eigener Werte stehen auf der Seite `termine` unter den Terminen (`src/eink/morepages.js`; die frühere
  Seite `heute` ist darin aufgegangen, gespeicherte Auswahlen zeigen dort `termine`), dazu `steckbrief`
  („Firmen-Steckbrief“, `src/eink/lesepages.js`: Kürzel aus `view.card` oder reihum Depot und Merkliste als Unterseiten).
- Taby: Watchlist-Ereignisse (`inbox`/`notice` mit `item.kind = 'watch'` und `ch.taby`) → Erinnerung `reminders_create`; Weg „Taby“ in der
  Kategorie „Watchlist & Depot: Firmenereignisse“ (Vorgabe aus), Schalter „Watchlist-Ereignisse“ in den Taby-Einstellungen.

## Balancing-Paket D (0.259)

- `company` für `GAS` und `WEIZ`: `spot {spot, seasonPct}` – Spotpreis mit planbarem Saisonanteil. Der Kurs selbst ist ein Terminkontrakt ohne diesen Anteil.
- `firm.mine.share {ps, close, book, market, total, w}` (nur vor dem Börsengang, Beträge in €): Anteilswert je Aktie, Auszahlung des eigenen
  Anteils bei Auflösung nach Kosten, Buchwert, Marktwert und Anteilswert aller Aktien, Gewicht des Buchwerts.
- `leaderboard.risk {on, from, k, free, next?}`: `next {from, k, free}`, solange die laufende Saison noch mit dem alten Schwankungsabzug zählt.
- `portfolio.scoreAvg {n, pct, plus}`: mittlere Wertungsrendite der letzten bis zu acht gewerteten Saisons und Zahl der Saisons vor dem Index.
- `company.credit.distress {day, due, left, p}`: Firma verhandelt mit ihren Gläubigern; Entscheidung an Handelstag `due`, Chance `p` auf eine Insolvenz.
  Meldungen `distress-…` und `distress-ok-…`. Einstellungen `npcDistress`, `npcDistressEveryDays`, `npcDistressDays`, `npcDistressFail`.
- `quests.daily` enthält höchstens eine reine Klickaufgabe (`d_company`, `d_paper`, `d_comment`, `d_alert`) und kann an Tagen ohne Handel aus zwei statt drei Aufgaben bestehen.
