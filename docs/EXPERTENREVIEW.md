# WiBoSim – Expertenreview & Handlungsplan

Stand: Dezember 2026, Code-Stand nach Phase 2 (Commit „Phase 2: …“).

Fünf fiktive Fachleute haben den Code unabhängig voneinander gelesen (nur lesend, mit einigen
Belegskripten) und danach ihre Befunde in einer moderierten Runde gegeneinander abgewogen.

| Rolle | Blickwinkel |
|---|---|
| 🎓 **Dr. Weber – Volkswirt** | Makromodell, Geldpolitik, Unternehmensbewertung, Zeitkompression |
| 🏛️ **Frau Albers – Politikerin** | Gesetzgebung, Abstimmungen, Lobbyismus, Neutralität |
| 🏦 **Herr Kranz – Banker/Händler** | Orderbuch, Market Making, Margin, Aufsicht, Exploits |
| 🎮 **Mia – Game-/UI-Designerin** | Onboarding, Core Loop, Retention, Mobile, Barrierefreiheit |
| 💻 **Jonas – Softwarearchitekt** | Korrektheit, Sicherheit, Performance auf dem Pi, Betrieb |

---

## 1. Kernaussage

> **Die Simulation ist eindrucksvoll – aber sie ist an mehreren Stellen ausrechenbar.**
> Wer den Code oder nur das Spiel genau beobachtet, findet nahezu risikolose Strategien
> (öffentlicher Fair Value, Dividenden-Capture, Abstimmen-und-Kaufen, veraltete MM-Quotes nach Zahlen,
> Short-Hebel über offene Orders). Gleichzeitig gibt es **einen Absturz-Bug durch eine einzige
> WebSocket-Nachricht** und ein Risiko, den Spielstand bei einem Stromausfall still zu überschreiben.
> Beides muss vor jedem „echten“ Spielbetrieb behoben werden.

---

## 2. Befunde der Experten (verdichtet)

### 🎓 Volkswirt
1. **Zeitskalen passen nicht zusammen.** 1 Handelstag = 15 Min. → eine 14-Tage-Saison sind ~1.344 Handelstage
   ≈ 5,3 Makrojahre, aber 168 Quartale (≈ 42 Bilanzjahre). Konsens wächst pro Quartal mit (1+g/4):
   QBIT (g = 25 %) vervielfacht den Gewinn je Aktie pro Saison um Größenordnungen. Die Zentralbank tagt ~63×/Makrojahr.
2. **Fair Value = garantiertes Kursziel.** `company()` liefert `fairValue`, und `tick()` zieht den Kurs mit
   Halbwertszeit 3 Tagen genau dorthin → „kaufe darunter, verkaufe darüber“ ist fast risikolos.
3. **News, Gesetze und Zinsschritte verpuffen.** Sie verschieben nur `s.fair`, nicht den Fundamentalwert →
   der Zug macht sie nach ~45 Min. zur Hälfte rückgängig. „Fade the news“ gewinnt systematisch.
4. **Dividenden-Capture ist gratis.** Der Abschlag am Ex-Tag wird vom Fundamentalzug wieder aufgeholt; zudem
   wird alle 2 echten Stunden eine Quartalsdividende gezahlt (Energie ≈ 200 % Rendite pro Saison).
5. Zinsbewertung uneinheitlich (pauschal −4 % je Prozentpunkt vs. sektorale Sprünge bei der Zentralbank).
6. Zentralbank deterministisch, ohne Zinsglättung, ohne Markterwartung, Nominal- statt Realzins.
7. Makro ohne Wirkung auf Firmen: Inflation/Arbeitslosigkeit verändern keine Gewinne, kein echter Konjunkturzyklus.
8. Nach Quartalszahlen doppelte Wirkung (Sprung + späterer Zug zum neuen Fundamentalwert) → planbarer Drift.

### 🏛️ Politikerin
1. **Ein einzelner Spieler entscheidet jede Abstimmung**, weil der Spieleranteil ein *Prozentsatz* (40 %) ist,
   egal ob 1 oder 100 Spieler abstimmen. Die Fraktionen sind Kulisse. Zweitkonten verstärken das.
2. **Abstimmen + Kaufen = sichere Wette.** Wirkung und Zwischenstand sind öffentlich, der Kurs springt erst bei Beschluss.
3. **Interessenkonflikte unsichtbar** – Abstimmen fürs eigene Depot ist legitim (Lobby), aber nicht transparent.
4. Umentscheiden bis zur letzten Sekunde, kein verdeckter Schluss.
5. Gesetz wirkt sofort, ohne Verfahren (Lesung, Länderkammer, Gericht, Inkrafttreten). Makroeffekt verpufft, Kurseffekt bleibt – inkonsistent.
6. Kleiner, leicht einseitiger Vorlagenpool (10 Vorlagen, 6 davon Förderprogramme); „Bundestag“ ist ein realer Institutionsname.
7. Zentralbank vorhersagbar; 8. kein Staatshaushalt/Schulden, keine Krisenereignisse; echte RSS-News laufen ungefiltert durch.

### 🏦 Banker
1. **Latenz-Arbitrage:** Nach Zahlen/News ändert sich `fair` *nach* `runBots`; die MM-Quotes stehen eine Sekunde
   lang zum alten Preis → ein Skript räumt das Buch risikolos ab (bis zu ±20 % Sprung).
2. **Short-Limit ignoriert offene Sell-Orders** → beliebig hoher Hebel (Jonas hat 3,6 Mio. € Short bei 100 k€ Eigenkapital belegt).
3. **Asymmetrischer Market Impact:** Nur Spieler-Trades verschieben `fair`, pro Teil-Fill. Pump-&-Dump gegen
   Trendfolger und Panik-Bots ist möglich.
4. **Öffentliches Orakel:** Fair Value plus Flow je Bot-Typ (inkl. Institutionelle-TWAP) → Front-Running.
5. MM quotet jede Sekunde neu und verliert immer die Zeitpriorität; alle anderen Bots handeln nur Market ohne Preisschutz.
6. **Circuit Breaker greift erst nach dem Ausreißer** und eröffnet ohne Auktion („wer zuerst kommt“).
7. Zwangsglattstellung als ungeschützter Market-Sweep (Cash darf negativ werden); Leihgebühr nur als Stichtag;
   keine Leihverfügbarkeit, kein Squeeze.
8. Aufsicht: False Positives (Referenz ist das *verborgene* fair), leichte Umgehung (Schwellen knapp unterschreiten),
   Spoofing-Regel trifft nur ehrliche Stornos; kein Rate-Limit gegen Quote-Stuffing.
9. Dividende setzt `last` ohne Trade herab → löst Stops aus; ruhende Orders werden nicht angepasst.
10. Gebühren ohne Mindestentgelt/Maker-Taker → Spread-Abschöpfen vor dem MM lohnt.

### 🎮 Game-/UI-Designerin
1. **Kein Onboarding, keine Erklärungen** (KGV, Margin, Leerverkauf) – Neulinge steigen nach ~5 Min. aus.
2. Wenig „Juice“ bei Fills; **„Verkaufen/Eindecken“ im Depot ohne Rückfrage** (ganze Position, Market).
3. Mobil: Toasts verdecken das Ticket, Unternehmen-Tab läuft über, 9 Tabs in einer Scroll-Leiste.
4. **Rangliste belohnt Nichtstun** (0 Trades auf Platz 1), eigener Rang außerhalb Top 50 unsichtbar, Späteinsteiger chancenlos.
5. Battles: Gegnername muss bekannt sein, kein Matchmaking/Revanche/Zuschauen, Watchlist im „3 Aktien“-Modus ungefiltert.
6. Informationshierarchie: Makro-Kopfzeile so laut wie das eigene Depot; kryptische Badges.
7. Barrierefreiheit: nur Rot/Grün, `outline:none`, keine ARIA-Rollen, Ticker ignoriert `prefers-reduced-motion`.
8. Benachrichtigungen: Einladungen verfallen nach 10 Min., kein persönlicher Posteingang.
9. Kaum Soziales (Profile, Freunde, Kommentare, Clans). 10. Admin: generische Bestätigungen, Rohwerte ohne Einheiten.

### 💻 Softwarearchitekt
1. **Kritisch: Absturz durch WS-Nachricht `null`** (`index.js`, `reply()` liest `m.reqId`) – verifiziert.
2. **Kritisch: defekte `state.json` wird still durch leeren Spielstand überschrieben** (Stromausfall/SD-Karte).
3. Margin-Umgehung über offene Orders (s. Banker 2) – verifiziert.
4. Order-Flood: keine Obergrenze für Buch-Orders, kein WS-Rate-Limit; 50.000 Orders → 48 ms pro `portfolio()`-Aufruf.
5. Neustart inkonsistent: Buch-Orders, Halt-Queues, Einladungen, `dayStartedAt` werden nicht gespeichert;
   SQLite-Journal und 30-s-Snapshot können auseinanderlaufen.
6. Gesperrte Spieler handeln per offenem WebSocket weiter; Löschen lässt Battle-Depots/Orders stehen.
7. Auth: wer zuerst registriert (bzw. den ADMIN_USER-Namen belegt), wird Admin; Tokens laufen nie ab, liegen im Klartext; kein HTTPS.
8. WebSocket ohne `maxPayload` (100 MiB Default bei 384 MB Limit), ohne Heartbeat, Challenge-Spam → Mail-Bombing.
9. `scryptSync` blockiert den Event-Loop; Rate-Limit-Map wächst unbegrenzt.
10. Admin-Einstellungen ohne Wertebereiche (`tickMs = 0` → NaN-Preise im Spielstand).
11. Tick-Fan-out: Markt wird pro Client neu serialisiert; ~1,5 MB/s bei 200 Spielern.
12. Kleineres: Float-Geld, `javascript:`-Links aus RSS, SMTP-Passwort im Klartext, Healthcheck erkennt hängenden Tick nicht.

---

## 3. Die Diskussion

**Moderation:** *Fünf Gutachten, über 50 Punkte. Wo seid ihr euch einig, wo nicht?*

**Kranz (Banker):** Weber und ich haben unabhängig dasselbe gefunden: Der Kurs ist im Kern ein exogener Prozess,
und wir *zeigen* den Spielern das Ziel. `fairValue` im Unternehmensprofil ist ein Orakel. Das muss als Erstes weg.

**Weber (Volkswirt):** Einverstanden – aber nur ausblenden reicht nicht. Solange der Kurs mit 3 Tagen Halbwertszeit
zum Fundamentalwert zurückläuft und News nur `fair` verschieben, rechnet ein guter Spieler den Wert aus den
Analystenzielen nach. Wir brauchen **dauerhafte** Effekte: Gesetze und Zinsen ändern Konsens, Wachstum oder Marge,
nicht nur die Stimmung. Und einen unbeobachtbaren, langsam abklingenden Fehlbewertungsfaktor.

**Mia (Design):** Vorsicht. Wenn der Kurs gar nicht mehr nachvollziehbar ist, fühlt sich das für Neulinge wie
Roulette an. Die Spieler müssen *verstehen*, warum ein Kurs fällt. Ich will Ursachen sichtbar – nur nicht das Ergebnis.

**Weber:** Das ist kein Widerspruch. Zeigen wir die Ursachen – „Zahlen +8 % über Konsens“, „Zinserwartung −25 Bp. zu 70 %“ –
und eine *Spanne* der Analystenziele. Den exakten Wert kennt niemand, wie im echten Leben.

**Albers (Politik):** Dasselbe Problem habe ich im Parlament. Heute stimmt einer ab, kauft den Sektor, und der Kurs
springt erst beim Beschluss. Ich schlage vor: Der Markt preist laufend die **Annahmewahrscheinlichkeit** ein;
beim Beschluss wirkt nur noch die Überraschung.

**Weber:** Das ist dasselbe Modul wie für die Zentralbank. Ein gemeinsamer **Erwartungsmechanismus** – Wahrscheinlichkeit
× Effekt wird vorab eingepreist, die Entscheidung bewegt nur die Abweichung – löst drei Exploits auf einmal:
Abstimmungen, Zinsentscheide und Quartalszahlen.

**Kranz:** Und es entschärft meine Latenz-Arbitrage. Trotzdem: Bei echten Sprüngen müssen die MM-Quotes **vor**
der Veröffentlichung gelöscht werden, und bei Ad-hoc-Meldungen gehört eine Kursaussetzung mit Auktion hin.
Unser Circuit Breaker prüft erst *nach* dem Trade – das ist rückwärts.

**Jonas (Architekt):** Bevor wir über Auktionen reden: Ich kann den Server heute mit *einer* Nachricht abschießen,
und ein Stromausfall auf dem Pi kann den kompletten Spielstand löschen. Das sind Stunden Arbeit, aber sie kommen zuerst.
Genauso die Short-Margin-Lücke – die haben Kranz und ich beide gefunden, ich habe 3,6 Mio. € Short bei 100 k€
Eigenkapital nachgestellt.

**Kranz:** Volle Zustimmung, das ist ein Fix in `#checkRisk` und `canFill`.

**Albers:** Zur Abstimmung noch: Ein Quorum und eine Gewichtung mit der Wurzel der Beteiligung sind schnell gebaut.
Ohne das ist jeder Ausbau der Politik nur eine Einladung an Zweitkonten.

**Jonas:** Zweitkonten betreffen auch die Aufsicht und die Battles. Wir brauchen eine einfache Multi-Account-Heuristik
und Registrierungs-Limits – das hängt mit meinem Rate-Limit-Punkt zusammen.

**Mia:** Und die Rangliste! Platz 1 hat null Trades. Das ist das Erste, was ein neuer Spieler sieht, und es sagt ihm:
„Handeln lohnt sich nicht.“ Mindestaktivität, eigener Rang immer sichtbar, und mittelfristig **Ligen** pro Saison,
damit Späteinsteiger ein erreichbares Ziel haben.

**Weber:** Dazu passt meine Zeitskala. Wenn wir Quartale an die Saison koppeln – sagen wir 4–6 Quartale pro Saison
statt 168 – dann werden Quartalszahlen wieder **Events**, auf die man hinfiebert, und die Dividenden-Exzesse verschwinden.

**Mia:** Das gefällt mir als Designerin sehr: „Berichtssaison“ als wiederkehrender Höhepunkt mit Countdown.

**Kranz:** Einen Konflikt sehe ich bei der Aufsicht. Albers will Interessenkonflikte im Parlament sanktionieren, ich
will die Aufsicht entschärfen, weil sie heute ehrliche Trades nach News bestraft. Beides geht nur, wenn die Referenz
das **öffentliche Mid** ist und die Regeln in Euro und relativ zum Tagesvolumen formuliert sind.

**Albers:** Einverstanden. Ich will auch keine Strafe fürs Abstimmen – nur Transparenz (Interessenerklärung) und eine
Sperrfrist für Handel im betroffenen Sektor kurz vor Schluss.

**Moderation:** *Und die großen Ausbauten – Parteien, Anleihen, Auktionen, Clans?*

**Jonas:** Erst die Fundamente: Persistenz in SQLite mit Transaktion pro Fill, `game.js` aufteilen, Rate-Limits, TLS.
Sonst bauen wir Parteien auf Sand.

**Weber:** Danach haben Anleihen und eine Zinskurve den höchsten Spielwert: Absicherung, inverse Kurve als Rezessionssignal.

**Mia:** Und tägliche Aufträge als Tutorial-Ersatz. Die sind billig und tragen Onboarding *und* Retention.

---

### Einigkeit / Dissens

| Thema | Ergebnis |
|---|---|
| Absturz- und Datenverlust-Bugs zuerst | ✅ einstimmig |
| Fair Value nicht mehr anzeigen, nur Analystenspanne | ✅ einstimmig (Mia: Ursachen weiter erklären) |
| Gemeinsamer Erwartungsmechanismus (Abstimmung, Zentralbank, Zahlen) | ✅ einstimmig, Kernprojekt |
| Zeitskala: Quartal an Saison koppeln | ✅ einstimmig |
| Aufsicht: schärfer (Politik) vs. entschärfen (Banker) | ⚖️ Kompromiss: öffentliches Mid als Referenz, Euro-/ADV-Schwellen, nur Transparenz + Sperrfrist im Parlament |
| Kurs „unberechenbarer“ machen vs. Verständlichkeit | ⚖️ Kompromiss: Ursachen sichtbar, Zielwert verborgen, Erklär-Tooltips |
| Parteien/Wahlen jetzt vs. später | ⏳ später – erst Fundamente (Jonas) und Quorum (Albers) |

---

## 4. Handlungsplan

Aufwand: **S** = Stunden, **M** = 1–3 Tage, **L** = > 1 Woche.

### ✅ Sprint A – „Sicher & fair“ (sofort, ~1 Woche)
Ziel: kein Absturz, kein Datenverlust, keine Gratisgewinne.

| # | Maßnahme | Quelle | Aufwand |
|---|---|---|---|
| A1 | WS-Handler härten: `null`/Nicht-Objekte verwerfen, `maxPayload` 16 KB, Heartbeat, `uncaughtException` → speichern & beenden | Architekt | S |
| A2 | `state.json`: bei Parse-Fehler **nicht** überschreiben, `.bak` laden, rotierende Backups, `fsync` vor `rename` | Architekt | S |
| A3 | Short-Margin: offene Short-Orders in `reserved()`/`#checkRisk` einrechnen, Margin-Prüfung in `canFill` | Banker, Architekt | S |
| A4 | Gesperrte Spieler im WS-Pfad abweisen, Sockets schließen; Löschen/Sperren räumt Battles und Orders auf | Architekt | S |
| A5 | Rate-Limits: Orders/Cancels pro Socket (Token-Bucket), max. 100 offene Orders pro Konto, Einladungen/Minute | Architekt, Banker | S |
| A6 | `fairValue` aus dem Unternehmensprofil entfernen → Spanne der Analystenziele; Bot-Flow nur T+1 aggregiert | Volkswirt, Banker | S |
| A7 | MM-Quotes sofort löschen, wenn `fair` > 0,5 % springt (Zahlen, News, Zinsen, Gesetze) | Banker | S |
| A8 | Dividende: Fundamentalwert um den Betrag senken, Trigger von Stops anpassen, ruhende Orders löschen | Volkswirt, Banker | S |
| A9 | Parlament: Quorum + Spielergewicht `0,4·min(1, √n/√N)`; letzte 60 s verdeckt | Politik | S |
| A10 | Admin-Einstellungen mit min/max validieren; Admin-Bootstrap per einmaligem Setup-Token | Architekt | S |
| A11 | Rangliste: Mindestaktivität für Wertung, eigener Rang immer sichtbar | Design | S |
| A12 | Quick-Wins UI: Bestätigung beim Verkaufen/Eindecken aus dem Depot, Toasts mobil oben & max. 1, Fokusringe, ▲▼ zusätzlich zu Rot/Grün | Design | S |
| A13 | RSS-Links nur http/https, CSP-Header; Healthcheck meldet hängenden Tick | Architekt | S |

### ✅ Sprint R – „Echtzeit & Ruhe“ (direkt nach Sprint A, Details in Abschnitt 6)

| # | Maßnahme | Aufwand |
|---|---|---|
| R1 | Börsenkalender: Handelszeiten Mo–Fr 09:00–17:30 (Europe/Berlin), Feiertage, Wochenende geschlossen; `timeMode` = `realtime` / `turbo` im Admin | M |
| R2 | Alle Zeitgrößen aus **einer** Uhr ableiten: dt pro Tick = Tick / Handelszeit (8,5 h), 252 Handelstage/Jahr, Leihgebühr und Makro auf echte Kalendertage | M |
| R3 | Nachbörse: News über Nacht sammeln → **Eröffnungsauktion** mit indikativem Preis (Kurslücken), keine Bot-Trades außerhalb der Handelszeit | M |
| R4 | Gestauchter Ereigniskalender: Berichtssaison monatlich (gestaffelt), Makrodaten wöchentlich, Zentralbank alle 2 Wochen, 1 Gesetz pro Tag mit 24-h-Abstimmung | M |
| R5 | Offline-Spielbarkeit: Orders gültig bis Widerruf/Datum, serverseitige Stops, Margin-Prüfung zur Eröffnung, Tages-/Wochenbericht per E-Mail, Benachrichtigungen | M |
| R6 | Saisons 4 Wochen (Option: Quartal), Battles 1 Tag bis 1 Woche, Wochen-Ligen | S |
| R7 | Pi-Schonung: Tick 2–5 s während der Handelszeit, nachts nur Uhr; Snapshot alle 5 Min. + bei Fills | S |

### ✅ Sprint B – „Realistische Ökonomie“ (2–3 Wochen)
Ziel: Kurse bewegen sich aus nachvollziehbaren, aber nicht ausrechenbaren Gründen.

| # | Maßnahme | Quelle | Aufwand |
|---|---|---|---|
| B1 | **Einheitliche Zeitbasis = Echtzeit-Modus** (siehe Abschnitt 6, Sprint R); zusätzlich Wachstums-Fade g → g* | Volkswirt | M |
| B2 | **Erwartungsmodul:** Wahrscheinlichkeit × Effekt wird vorab eingepreist (Abstimmung, Zinsentscheid, Zahlen); Ereignis bewegt nur die Überraschung | Volkswirt, Politik, Banker | M |
| B3 | Dauerhafte Wirkungen: Gesetze/Zinsen ändern Konsens, Wachstum oder Marge (gestaffelt nach Inkrafttreten); News bleiben temporär | Volkswirt | M |
| B4 | Bewertung nach Gordon-Logik mit sektoralem Zinsbeta; ersetzt Ad-hoc-Sprünge der Zentralbank | Volkswirt | M |
| B5 | Fehlbewertungsfaktor (Ornstein-Uhlenbeck) + langsamerer Zug zum Fundamentalwert (Wochen statt 3 Tage) | Volkswirt, Banker | S |
| B6 | Symmetrischer Market Impact (Kyle-λ je Order, abklingend, auch Bot-Flow) | Banker | M |
| B7 | Zentralbank: Zinsglättung, Rat aus Falken/Tauben (Rauschen), Forward Guidance, Realzins in den Makrogleichungen | Volkswirt, Politik | S |
| B8 | Makro → Firmen: Inflation und BIP-Lücke wirken auf EPS (Preissetzungsmacht vs. Kostenanteil), Regime Expansion/Rezession | Volkswirt | M |
| B9 | Interessenerklärung im Parlament (Markierung bei großem Sektor-Exposure), Verstoß `political_frontrun` | Politik | M |
| B10 | Aufsicht neu kalibrieren: Referenz = öffentliches Mid, Schwellen in € und relativ zum Tagesvolumen, Paar-Vermögensverschiebung pro Tag | Banker | M |

### ✅ Sprint C – „Echte Börse“ (3–4 Wochen)

| # | Maßnahme | Quelle | Aufwand |
|---|---|---|---|
| C1 | **Volatilitätsunterbrechung nach Xetra-Vorbild:** statischer und dynamischer Korridor *vor* der Ausführung, Auktion mit indikativem Preis, zufälligem Ende | Banker | M |
| C2 | Eröffnungs- und Schlussauktion je Handelstag; Schlusskurs als Referenz für Rangliste und Margin | Banker | L |
| C3 | Zwangsglattstellung nur bis Margin + Puffer per IOC-Limit; negatives Eigenkapital → Sperre/Nachschuss; Leihgebühr pro Tick | Banker | M |
| C4 | Leihpool je Aktie (Free Float), auslastungsabhängiger Zins, Recalls → echte Short-Squeezes | Banker | M |
| C5 | Bot-Ökologie: MM quotet nur bei Preisänderung neu, Bots nutzen marketable Limits, MM erkennt toxischen Flow | Banker | M |
| C6 | Ordertypen: IOC/FOK, tagesgültig, OCO/Bracket, Iceberg | Banker | M |
| C7 | Gebühren: Fix + Prozent, Maker-Rabatt, Entgelt für übermäßige Stornos | Banker | S |

### ✅ Sprint D – „Spielerlebnis & Retention“ (parallel zu B/C)

| # | Maßnahme | Quelle | Aufwand |
|---|---|---|---|
| D1 | **Onboarding:** 3-Schritt-Tutorial mit Coachmarks, Glossar-Tooltips (ⓘ), Einsteiger-Modus mit freischaltbaren Ordertypen | Design | M |
| D2 | **Tägliche/wöchentliche Aufträge** (XP/Kosmetik, nie Spielgeld) – dienen auch als Tutorial | Design | M |
| D3 | **Ligen** mit Auf-/Abstieg pro Saison (Gruppen à ~30), dauerhafter Spielerlevel | Design | L |
| D4 | Battles: Schnell-Battle per Elo-Warteschlange (Bot als Ersatz), Revanche, Live-Kurve, Zuschauen, Ticket automatisch auf Battle-Depot | Design | M |
| D5 | Persönlicher Posteingang (Glocke), Browser-Benachrichtigungen, Einladungen 24 h gültig | Design | M |
| D6 | Mobile: feste Kauf-/Verkaufsleiste, 4 Navigationspunkte, umbrechende Grids | Design | S |
| D7 | Spielerprofile, Freunde, Kommentare je Aktie/Gesetz | Design | L |
| D8 | „Berichtssaison“ als Event mit Countdown, Saisonrückblick als teilbare Karte | Design, Volkswirt | S |
| D9 | Admin-UX: konkrete Bestätigungen (Namen eintippen), Einstellungen gruppiert mit Einheiten, Audit-Log | Design | S |

### ✅ Sprint E – „Fundament für Phase 3“ (vor Parteien/Wahlen)

| # | Maßnahme | Quelle | Aufwand |
|---|---|---|---|
| E1 | **SQLite als einzige Wahrheit** für Spieler, Positionen, Orders, Sessions; eine Transaktion pro Fill; nächtliches Backup | Architekt | L |
| E2 | `game.js` aufteilen (Risk/Accounts, Battles, Season, Regulator, Simulation) mit Event-Bus | Architekt | M |
| E3 | Sessions mit gehashtem Token + Ablauf, asynchrones `scrypt`, Caddy als TLS-Reverse-Proxy | Architekt | M |
| E4 | Tick-Fan-out: einmal serialisieren, Dirty-Flags/Deltas, Maps für Token/ID | Architekt | M |
| E5 | `// @ts-check` + Tests für Neustart, Saisonwechsel, Battle-Ende, Löschen/Sperren, WS-Fuzzing | Architekt | M |
| E6 | CI: GitHub Actions baut getaggte arm64-Images (ghcr.io), Rollback auf dem Pi, `/metrics` | Architekt | M |

### Phase 3 – Politik & neue Anlageklassen (danach)
- **Politik-Schicht:** Legislatur = Saison mit Wahl zur Hälfte, 4–5 fiktive NPC-Parteien mit Programmachsen,
  Spieler treten bei oder gründen Parteien, Koalitionsvertrag, Ämter mit **Handelsbeschränkungen** im betroffenen Sektor,
  Lobbyregister ab 5.000 €, Länderkammer und Verfassungsgericht als Gegengewichte.
- **Gesetzgebungsverfahren:** Lesung → Ausschuss → Beschluss → Länderkammer → Inkrafttreten mit Verzögerung; Vorlagen mit
  ideologischer Achse, Haushaltskosten und Kompromissvarianten; fiktive Organe statt „Bundestag“.
- **Staatshaushalt & Krisen:** Schuldenstand, Risikoaufschläge, Misstrauensvotum; echte News nur thematisch auf Vorlagen gemappt.
- **Anleihen & Zinskurve** (2/10 Jahre), **Rohstoffe & Wechselkurs** (Öl, EUR/USD), **Frühindikatoren** (PMI/ifo-artig),
  **Unternehmensereignisse** (Kapitalerhöhung, Rückkauf, Übernahme, Studienergebnisse).
- **Turniere** mit Zuschauern, **Szenario-Saisons** („Zinswende“, „KI-Blase“), Clans/Fonds.

---

## 5. Top 10 nach Wirkung / Aufwand

1. A1 WS-Absturz beheben
2. A2 Spielstand vor Überschreiben schützen
3. A3 Short-Margin-Lücke schließen
4. A6 `fairValue` verbergen
5. A7 MM-Quotes bei Sprüngen löschen
6. A9 Quorum im Parlament
7. A8 Dividenden korrekt verbuchen
8. R1–R4 Echtzeit-Modus mit Handelszeiten und Eröffnungsauktion
9. B2 Erwartungsmodul
10. D1/D2 Onboarding + tägliche Aufträge

---

## 6. Ergänzung: Echtzeit-Modus („in Ruhe spielen“)

**Wunsch:** Das Spiel soll in Echtzeit laufen, weil echte Nachrichten verwendet werden und man in Ruhe spielen möchte.

**Heute:** 1 Handelstag = 15 Minuten (`dayMs`), Quartal = 8 Handelstage (2 Stunden), Zentralbank alle 4 Handelstage,
Gesetz alle 5 Minuten, kein Börsenkalender (24/7). Eine echte Meldung von 10 Uhr ist so nach wenigen Spiel-„Tagen“
längst „Geschichte“ – News und Spielzeit passen nicht zusammen. Genau das kritisierte auch der Volkswirt (Zeitskalen).

### Nachgereichte Diskussion

**Weber (Volkswirt):** Echtzeit löst mein größtes Problem – eine einzige Uhr. Aber 1:1 ist zu langsam für Fundamentaldaten:
Echte Quartalszahlen alle drei Monate und Inflation einmal im Monat würden eine Saison langweilig machen. Ich empfehle
einen **Hybrid**: Kurse, Handelszeiten und News in Echtzeit, aber ein *gestauchter Ereigniskalender*.

**Kranz (Banker):** Dann brauchen wir echte Handelszeiten. Nachts gesammelte News führen morgens zu einer
**Eröffnungsauktion** mit Kurslücke – das ist das realistischste Erlebnis überhaupt, und es macht meinen
Auktions-Vorschlag (C1/C2) zur Pflicht. Wichtig: Die Volatilität muss auf 8,5 Handelsstunden skaliert werden,
sonst ist der Intraday-Verlauf zu ruhig oder zu wild.

**Albers (Politikerin):** Für die Politik ist Echtzeit ideal. Eine Vorlage pro Tag, 24 Stunden Abstimmung, Wirkung
am nächsten Handelstag. Dann können auch Spieler mitreden, die nur abends Zeit haben. Echte politische Nachrichten
lassen sich thematisch passenden Vorlagen zuordnen.

**Mia (Design):** „In Ruhe spielen“ heißt: Ich darf nicht ständig online sein müssen. Also Orders gültig bis Widerruf,
Stops serverseitig, morgens eine Zusammenfassung („Was ist über Nacht passiert?“), abends ein Tagesbericht.
Battles über Tage statt Minuten. Und eine sichtbare Börsenuhr: „Börse öffnet in 2 h 14 min“.

**Jonas (Architekt):** Technisch gut machbar und gut für den Pi: Tick alle 2–5 s, nachts nur Uhr und News-Abruf,
seltener speichern. Voraussetzung: Orders und Zustand müssen Neustarts sauber überleben (A2, E1), weil das Spiel
nun wochenlang läuft. Den Turbo-Modus behalten wir für Tests und Events.

### Empfehlung: drei Zeitmodi (im Admin umschaltbar)

| Modus | Handelstag | Berichtssaison | Makrodaten | Zentralbank | Gesetze | Saison | Für wen |
|---|---|---|---|---|---|---|---|
| **Echtzeit-Hybrid** ⭐ | echter Börsentag Mo–Fr 09:00–17:30 | monatlich, Firmen gestaffelt über eine Woche | wöchentlich („Monatsdaten“) | alle 2 Wochen | 1 pro Tag, 24 h Abstimmung | 4 Wochen | Normalbetrieb, „in Ruhe“ |
| Echtzeit pur | echter Börsentag | echtes Quartal | monatlich | alle 6 Wochen | 2–3 pro Woche | 1 Quartal | Puristen |
| Turbo (heute) | 15 Min. | 8 Handelstage | laufend | alle 4 Tage | alle 5 Min. | 14 Tage | Tests, Events, LAN-Abend |

### Was sich konkret ändern muss
1. **Börsenkalender** (`calendar.js`): Handelszeiten, Wochenende, Feiertage (Europe/Berlin, Sommerzeit). Status „vorbörslich / offen / Auktion / nachbörslich / geschlossen“.
2. **Eine Uhr für alles:** `dtYears` aus Handelszeit statt `dayMs`; Leihgebühr pro Kalendertag; Makro-Mean-Reversion in echten Tagen.
3. **Außerhalb der Handelszeit:** keine Bots, Orders werden nur gesammelt; News und Gesetze verändern Erwartungen;
   **Eröffnungsauktion** um 09:00 bestimmt den Kurs (Kurslücken), Schlussauktion um 17:30 setzt den Referenzkurs.
4. **Ereigniskalender** sichtbar im Spiel: „Zahlen NVLT am Do“, „Zinsentscheid Mi 14:15“, „Abstimmung endet 20:00“.
5. **Offline-Komfort:** Gültigkeit „bis Widerruf / bis Datum“, Morgen-Briefing und Tagesbericht per E-Mail,
   Benachrichtigung bei Fills, Margin-Warnung, Battle-Einladung (24 h gültig).
6. **Wochenende:** Börse zu – Parlament, Ranglisten-Wochenwertung, Wochenrückblick; optional ein kleiner
   „Wochenend-Markt“ mit Krypto-artigem, fiktivem Asset für die, die spielen wollen.
7. **Ruhe statt Hektik:** Circuit Breaker auf Echtzeit-Werte (z. B. ±10 % in 5 Min., 5 Min. Auktion), weniger Toasts,
   Volatilität pro Handelstag realistisch (~1–2 % je Aktie).
8. **Pi-Betrieb:** Tick 2–5 s während der Handelszeit, nachts nur Uhr + RSS; Snapshot alle 5 Min. und nach Fills;
   tägliches Backup nach Börsenschluss.

**Reihenfolge:** Sprint A → **Sprint R** (Echtzeit) → B → C (Auktionen werden durch R1–R3 vorgezogen) → D/E parallel.

---

## 7. Umsetzungsstand (Dezember 2026)

Die Sprints **A, R, B, C, D und E sind umgesetzt** (Server komplett neu strukturiert, Client neu gebaut). Abweichungen und Hinweise:

| Punkt | Umsetzung |
|---|---|
| A2 Spielstand schützen | ersetzt durch E1: SQLite mit einer Transaktion pro Takt, Integritätsprüfung beim Start (defekte DB wird beiseitegelegt, letzte Sicherung geladen), tägliche Sicherung per `VACUUM INTO` (7 Generationen), alter `state.json` wird einmalig übernommen |
| A9 Verdeckte Phase | statt fester 60 s ein einstellbarer Anteil der Abstimmungszeit (Standard 10 %), passend zu 24-h-Abstimmungen im Echtzeit-Modus |
| A10 Admin-Bootstrap | Einrichtungscode im Server-Log (oder `ADMIN_SETUP_CODE`), Eingabe im Profil; „erster Spieler wird Admin“ und `ADMIN_USER` entfallen |
| R1 Zeitmodi | drei Modi: **Echtzeit-Hybrid** (Standard: echte Handelszeiten, verdichtete Wirtschaft), **Echtzeit pur**, **Turbo**; Vorbörse 08:00, Eröffnungsauktion bis ~09:00 (zufälliges Ende), Schlussauktion 17:30–17:35 |
| R5 Offline-Spiel | GTC (90 Tage) und GTD, serverseitige Stops/Trailing/OCO/Bracket, Morgenbriefing und Tagesbericht per E-Mail (Opt-in), Posteingang |
| B2 Erwartungsmodul | Abstimmungen (Wahrscheinlichkeit × Effekt), Zinsentscheide (Monte-Carlo-Erwartung aus veröffentlichten Daten, Forward Guidance am Vortag) und Zahlen (Konsens) sind eingepreist – Ereignisse bewegen nur die Überraschung |
| B5/B6 Preisprozess | Volatilität als relative Varianz im Log-Raum (Halbwertszeit 1 Handelstag, gedeckelt), Zinssensitivität ≈ 1,5–2 % je 25 Bp.; per `npm run sim` im Zeitraffer prüfbar |
| C2 Auktionen | ohne Umsatz gilt die Taxe (Mitte des Market Makers) als Eröffnungs-/Referenzkurs |
| E2 Aufteilung | Module mit klaren Zuständigkeiten (siehe [KONZEPT.md](KONZEPT.md#4-architektur)); statt eines Event-Busses rufen die Module den Spielkern direkt – für die Größe des Projekts ausreichend |
| E3 TLS | Caddy als optionales Compose-Profil `https` mit `tls internal` |
| E5 Typen & Tests | `@ts-check` im Kalender; 37 automatische Tests (Orderbuch, Auktionen, Kalender/Sommerzeit, Margin mit offenen Orders, Margin Call, Stops/OCO/Bracket, Dividende, Neustart mit Orders und Sitzungen, Anmeldung/Sperre, Admin-Einrichtung, Sperren/Löschen, Battles inkl. Bot, Aufsicht, Parlament, Saisonende, Aufgaben, Kalender, Kommentare, Gateway-Fuzzing, Origin, Ratenbegrenzung) |
| E6 CI/Betrieb | GitHub Actions: Tests + Multi-Arch-Image (`ghcr.io/db9979/wibosim`, Tags `latest` und `sha-…`), `scripts/rollback.sh` (Version oder Datenbanksicherung zurückspielen), `/metrics`, Gesundheitscheck mit Takt-Überwachung |

**Phase 3 und 4 sind ebenfalls umgesetzt** (Stand Dezember 2026):

| Punkt aus Abschnitt 4 | Umsetzung |
|---|---|
| Politik-Schicht | Legislatur = Saison, Wahl zur Saisonmitte; 5 fiktive NPC-Parteien mit drei Programmachsen (Markt, Staat, Ökologie); Spieler treten bei oder gründen Parteien (5.000 €, ab 3 Mitgliedern auf dem Wahlzettel); Koalition mit minimaler inhaltlicher Spannweite und Koalitionsvertrag; Ministerien nach D'Hondt – Spieler im Amt dürfen Aktien der Ressort-Branchen nur abbauen; Lobbyregister ab 5.000 €; Länderkammer und Verfassungsgericht als Gegengewichte; konstruktives Misstrauensvotum |
| Gesetzgebungsverfahren | Lesung → Ausschuss (35 % Kompromissfassung) → Abstimmung → Länderkammer → ggf. Normenkontrolle; Vorlagen mit Achse, Haushaltskosten und Rechtsrisiko; der Markt preist P(Parlament) × P(Länderkammer) × P(Gericht) ein; Spieler-Vorlagen aus Bausteinen (keine Freitexte) mit Mitzeichnern |
| Staatshaushalt & Krisen | Schuldenstand, Defizit (konjunkturabhängig, Zinslast aus der Zinskurve), Rating, Risikoaufschlag auf Anleihen, Aktienbewertung und Wachstum; Haushaltskrise senkt Zustimmung zur Regierung; echte Nachrichten bringen thematisch passende Vorlagen auf die Tagesordnung |
| Neue Anlageklassen | Anleihen 2/10 Jahre (konstante Laufzeit, vierteljährlicher Kupon), Rohöl, Gold, US-Dollar; Rückkopplung von Öl/Dollar auf Inflation, Wachstum und Branchengewinne |
| Frühindikatoren & Unternehmensereignisse | Einkaufsmanagerindex und Klimaindex mit Konsens; Kapitalerhöhung, Rückkauf, Übernahme mit Andienung und Wettbewerbsprüfung, Studienergebnisse |
| Turniere, Szenarien, Clans | K.-o.-Turniere mit Zuschauern; Szenario-Saisons (Zinswende, KI-Blase, Energiekrise, Rezession, Schuldenkrise); Clans mit Fonds |

