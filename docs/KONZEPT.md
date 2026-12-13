# WiBoSim – Konzept & Plan

**Wi**rtschafts- und **Bö**rsen-**Sim**ulation: ein Multiplayer-Browserspiel, in dem Spieler an einer
realistisch funktionierenden Börse handeln, während Politik, Zentralbank und echte Nachrichten den Markt bewegen.

---

## 1. Spielidee in einem Satz

> Alle Spieler handeln an **derselben Börse mit echtem Orderbuch**. Kurse entstehen nur durch Angebot und Nachfrage,
> also durch Spieler und KI-Händler, und werden von **echten Wirtschaftsnachrichten**, **Zentralbankentscheidungen** und
> **Gesetzen, über die die Spieler selbst abstimmen**, angetrieben.

## 2. Was es „echt“ wirken lässt

| Mechanik | Umsetzung | Status |
|---|---|---|
| **Orderbuch** | Preis-Zeit-Priorität wie Xetra, Limit-/Market-Orders, Teilausführungen, Storno, Self-Trade-Prevention | ✅ MVP |
| **Preisbildung** | Kurs = letzter Trade. Market-Maker stellen Quotes um einen *fairen Wert*, Noise-Trader sorgen für Umsatz. Große Spielerorders laufen durchs Buch (Slippage) und verschieben den fairen Wert. | ✅ MVP |
| **Fairer Wert** | Geometrische Brownsche Bewegung je Aktie + Sektorstimmung + Konjunktur (BIP-Sensitivität) | ✅ MVP |
| **Makroökonomie** | Leitzins, Inflation, BIP-Wachstum, Arbeitslosigkeit mit Mean Reversion und Wechselwirkungen | ✅ MVP |
| **Zentralbank** | Taylor-Regel: reagiert auf Inflation und Wachstum. Zinsschritte wirken je Sektor unterschiedlich (Banken profitieren, Tech leidet). | ✅ MVP |
| **Echte Nachrichten** | RSS (tagesschau.de, DW, frei konfigurierbar) → Schlagwort-Analyse → Sektor und Stimmung → Kursimpuls | ✅ MVP |
| **Parlament** | Gesetzgebungsverfahren in mehreren Stufen; Fraktionen nach Sitzen und Spieler (gewichtet) stimmen ab, der Markt preist die Wahrscheinlichkeit des Inkrafttretens ein | ✅ Phase 3 |
| Parteien & Wahlen | NPC-Parteien, Umfragen, Wahl zur Mitte jeder zweiten Saison (Legislatur zwei Saisons, Halbzeitbilanz dazwischen), Koalition, Ministerien, Spielerparteien, Lobbyregister, Misstrauensvotum | ✅ Phase 3 |
| Staatshaushalt | Schulden, Defizit, Rating, Risikoaufschlag auf Anleihen und Bewertungen | ✅ Phase 3 |
| **Gebühren** | 0,05 % pro Ausführung (einstellbar) | ✅ MVP |
| Leerverkauf / Margin | Short-Selling mit Leihgebühr (3 % p. a.), Initial Margin 50 %, Maintenance 30 %, Zwangsglattstellung | ✅ Phase 2 |
| Unternehmenszahlen | Quartalsberichte (Umsatz, Gewinn, KGV), Dividenden, Analystenschätzungen, Gewinnwarnungen | ✅ Phase 2 |
| Volatilitäts-Clustering | GARCH-artige Volatilität: Unruhe erzeugt weitere Unruhe, mit „fetten Rändern“ (seltene große Sprünge) | ✅ Phase 2 |
| Händler-Archetypen | Momentum, Value, Panikverkäufer, Institutionelle mit großen Orders über den Tag verteilt | ✅ Phase 2 |
| Kaskaden | Ereignisse wirken über Lieferketten weiter (Stahlstreik → Autobauer mit Verzögerung) | ✅ Phase 3 |
| Circuit Breaker | Handelsunterbrechung bei ±6 % in 2 Min. (60 s Pause), marktweit bei −7 %/−13 % im Index | ✅ Phase 2 |
| Börsenaufsicht | Erkennt Wash-Trading und Absprachen zwischen Spielern (z. B. in Battles) und verhängt Strafen (Off-Market, Pairing, Battle-Absprachen, Spoofing) | ✅ Phase 2 |
| Anleihen, Rohstoffe, Devisen | Staatsanleihen 2/10 J. mit Zinskurve, Öl, Gold, US-Dollar | ✅ Phase 4 |
| Unternehmensereignisse | Kapitalerhöhung, Rückkauf, Übernahme mit Andienung, Studienergebnisse | ✅ Phase 4 |
| ETFs, Optionen | weitere Anlageklassen | 💡 später |

## 3. Wiederspielbarkeit & Motivation

- **Saisons** (drei Monate, 91 Kalendertage; seit 0.88 wird nur noch in Echtzeit gespielt): Am Ende wird die Top 10 in der **Ruhmeshalle** verewigt. Alle Depots werden auf
  100.000 € zurückgesetzt, Elo und Erfolge bleiben. ✅
- **Ranglisten**: Saison (Depotwert), Battle-Elo, Ruhmeshalle. ✅ Geplant: Wochen- und Tagesrangliste, Liga-System
  (Bronze → Diamant), Sektor-Spezialisten.
- **Spieler-Battles** ✅: Herausforderung per Name, Dauer 5 Min. bis 24 Std. Gewertet wird die prozentuale
  Depotentwicklung ab Start, der Sieger gewinnt Elo (K = 32).
  Geplant: **Battle-Modi** mit eigenem Mini-Depot (gleiches Startkapital, nur eine Branche, nur Long, nur Short),
  Turniere im K.-o.-System und 2-gegen-2.
- **Erfolge** ✅: 16 Stück (Erster Trade, Daytrader, Diversifiziert, Millionär, Comeback, Gladiator, Saisonsieger …).
- **Szenario-Saisons** (geplant): Saisons mit Thema, z. B. „Zinswende“, „Energiekrise“, „KI-Blase“, „Finanzkrise“.
  Der Server spielt dabei eine vorbereitete Ereigniskette ab.
- **Politik-Karriere** (geplant): Spieler gründen Parteien, gehen Koalitionen ein, betreiben Lobbyarbeit mit Spielgeld
  (transparent im Lobbyregister) und stellen Gesetzesvorlagen.
- **Clans / Fonds** (geplant): Spieler legen gemeinsam einen Fonds auf, andere können Anteile kaufen.

## 4. Architektur

```
 Browser (Vanilla JS, Canvas-Chart)                    Raspberry Pi · Docker (optional Caddy für HTTPS)
 ┌──────────────────────────────┐   WebSocket /ws    ┌────────────────────────────────────────────────────┐
 │ Terminal · Orderbuch · Chart │◄──────────────────►│ Node.js 22 (ein Container)                         │
 │ Depot · Kalender · Briefing  │   REST /api/*      │  ├ Spieluhr & Börsenkalender (Echtzeit)             │
 │ Parlament · Battles · Ligen  │◄──────────────────►│  ├ Börse: Orderbücher, Auktionen, Korridore,        │
 │ Posteingang · Profile        │                    │  │  bedingte Orders, Margin, Wertpapierleihe        │
 │ Admin-Menü (/admin)          │                    │  ├ Ökonomie: Makro, Zentralbankrat, Zahlen, Bewertung│
 └──────────────────────────────┘                    │  ├ Politik, Aufsicht, Battles, Fortschritt, Soziales│
                    RSS (tagesschau, DW …) ─────────►│  ├ News: RSS-Abruf + Schlagwort-Analyse             │
                    SMTP ◄───────────────────────────│  ├ Mailer (Benachrichtigungen, Berichte)            │
                                                     │  └ SQLite /data/wibosim.db – eine Transaktion/Takt  │
                                                     └────────────────────────────────────────────────────┘
```

**Module** (`server/src`): `calendar.js` (Uhr & Phasen) · `orderbook.js` (Matching, Auktion) · `exchange.js` (Orderannahme,
Abrechnung, Auktionen, Volatilitätsunterbrechung, Margin, Leihe) · `economy.js` + `fundamentals.js` + `world.js` (Makro, Zentralbank,
Bewertung, Quartalszahlen, Lieferketten, Frühindikatoren) · `assets.js` (Anleihen, Zinskurve, Rohstoffe, Devisen) · `corporate.js` · `government.js` (Parteien, Wahlen, Koalition, Haushalt, Lobby) · `politics.js` (Gesetzgebungsverfahren) · `scenarios.js` · `clubs.js` · `tournaments.js` · `regulator.js` · `battles.js` · `progress.js` (Aufgaben, Ligen, Ranglisten) ·
`social.js` (Posteingang, Freunde, Kommentare) · `store.js` (SQLite) · `auth.js` (Sitzungen) · `game.js` (Kern, Handelstag, Ansichten) ·
`index.js` (Gateway).

**Warum so schlank?** Ein Raspberry Pi hat wenig RAM. Das Spiel braucht ca. **100 MB**, nutzt das in Node eingebaute
SQLite und hat keinen Build-Schritt. Ein Takt dauert unter 1 ms; außerhalb der Handelszeit tickt der Server nur alle 10 s.

**Skalierungspfad**, falls mehr Spieler kommen: PostgreSQL statt SQLite · Redis Pub/Sub für mehrere Instanzen ·
Matching-Engine als Worker Thread.

### Echtzeit-Protokoll (WebSocket)

Vollständige Beschreibung aller Nachrichten und Datenstrukturen: **[API.md](API.md)**.

### Sicherheit
- Passwörter mit **asynchronem scrypt**, Sitzungen als **gehashte Tokens mit Ablauf** (30 Tage gleitend), Sperre nach 10 Fehlversuchen
- Alle Prüfungen (Kaufkraft, Margin inkl. offener Orders, Leihpool, Limits ±20 %, max. 100 Orders) laufen **serverseitig**
- WebSocket: max. 16 KB je Nachricht, Typprüfung, Token-Bucket, Heartbeat, Origin-Prüfung; REST mit Ratenbegrenzung; CSP-Header
- Admin: per **Einrichtungscode** aus dem Server-Log (kein „erster Spieler wird Admin“ mehr); alle Admin-Aktionen im Audit-Log
- HTTPS im Heimnetz: Compose-Profil `https` mit Caddy (`tls internal`)

## 5. Mockups / Screens

Die Screens unten sind **echte Screenshots des lauffähigen Prototyps** (`docs/screenshots/`).

| Handelsterminal | Battles |
|---|---|
| ![Terminal](screenshots/terminal.png) | ![Battles](screenshots/battles.png) |
| **Rangliste & Ruhmeshalle** | **Erfolge** |
| ![Rangliste](screenshots/rangliste.png) | ![Erfolge](screenshots/erfolge.png) |
| **Nachrichten** | **Admin-Menü** |
| ![News](screenshots/news.png) | ![Admin](screenshots/admin.png) |

### Wireframes für die nächsten Ausbaustufen

**Unternehmensprofil (Phase 2)**
```
┌ NVLT · Novalith Systems AG · Technologie ───────────────────────────────── 142,50 € +1,2 % ┐
│ [Chart 1T 1W 1M Saison]                       │ Kennzahlen      │ Nächster Quartalsbericht  │
│                                               │ KGV 24,1        │ in 2 Handelstagen         │
│                                               │ Div.-Rendite 1,1│ Konsens EPS 1,42 €        │
│                                               │ Marktkap. 59 Mrd│ Analysten: 6 Kauf / 2 Halt│
├───────────────────────────────────────────────┴─────────────────┴───────────────────────────┤
│ Quartalszahlen  Q1 ▇▇▇▇  Q2 ▇▇▇▇▇  Q3 ▇▇▇  Q4 ?     │ Nachrichten zu NVLT  │ Großaktionäre  │
│ Lieferkette: Lieferanten → STHL   Kunden → VOLT      │ …                    │ Spieler X 2,1 %│
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

**Politik & Wahlen (Phase 3)**
```
┌ Parlament von Wiborien ─────────────────────────────────────────────────────────────────────┐
│ Sitzverteilung  ◖████ Wirtschaftsliberale 31 % ███ Soziale Mitte 28 % ██ Grüne Zukunft 22 %…◗│
│ Nächste Wahl in 3 Tagen · Umfrage-Trend ↗                                                   │
├──────────────────────────────────┬──────────────────────────────────────────────────────────┤
│ Laufende Vorlagen                │ Deine Partei: „Marktfreunde“ (12 Mitglieder)             │
│ ▸ Schuldenbremse lockern  62 % ✓ │ Wahlprogramm: Steuersenkung · Digitalisierung            │
│ ▸ Strafzölle              41 % ✗ │ [Vorlage einbringen]  [Lobbyspende]  [Koalition anfragen]│
│ ▸ KI-Regulierung          50 % … │ Lobbyregister (öffentlich): Spieler Y → 20.000 €         │
└──────────────────────────────────┴──────────────────────────────────────────────────────────┘
```

**Mobil (Phase 2)**
```
┌───────────────────┐
│ WIBO-10 10.032 ▲  │
│ NVLT 142,50 +1,2% │
│ [ Chart        ]  │
│ Bid 142,48 Ask 142│
│ [KAUFEN][VERKAUF] │
├───────────────────┤
│ Depot│News│Battle │  ← untere Tab-Leiste
└───────────────────┘
```

## 6. Roadmap

| Phase | Inhalt |
|---|---|
| **1 – MVP** ✅ | Orderbuch, Bots, 10 fiktive AGs, Makro, Zentralbank, RSS-News, Parlament, Login, Depot, Saisons, Ranglisten, Battles, Erfolge, E-Mail, Admin-Menü, Docker für den Pi |
| **2 – Tiefe** ✅ | Leerverkauf und Margin, Quartalszahlen und Dividenden, Volatilitäts-Clustering, Händler-Archetypen, Circuit Breaker, Börsenaufsicht, Unternehmensprofil, Battle-Modi mit eigenem Depot, mobiles Layout, Stop-Loss/Take-Profit-Orders, SQLite |
| **2.5 – Expertenreview** ✅ | Sprints A, R, B, C, D, E aus [EXPERTENREVIEW.md](EXPERTENREVIEW.md): Echtzeit-Handelstag mit Auktionen, Erwartungsmodul, Xetra-artige Volatilitätsunterbrechung, Wertpapierleihe, neue Ordertypen, Aufgaben/Ligen/Posteingang/Profile/Kommentare, SQLite als einzige Wahrheit, gehärtetes Gateway, CI mit Multi-Arch-Images, Rollback, HTTPS-Profil, Metriken |
| **3 – Politik** ✅ | Fünf NPC-Parteien mit Programmachsen und Umfragen, Parlamentswahl zur Mitte jeder zweiten Saison (vorher jede Saison; Sainte-Laguë, 5-%-Hürde), Koalitionsbildung mit Koalitionsvertrag, Ministerien mit Handelsbeschränkung, Spielerparteien, Lobbyregister (ab 5.000 €), Spieler-Gesetzesvorlagen aus Bausteinen mit Mitzeichnern, Gesetzgebungsverfahren (Lesung → Ausschuss → Abstimmung → Länderkammer → Verfassungsgericht), Staatshaushalt mit Rating und Risikoaufschlag, Misstrauensvotum, echte Nachrichten setzen Themen, Szenario-Saisons, Lieferketten-Kaskaden, Clans mit Fonds, Turniere |
| **4 – Neue Anlageklassen** ✅ | Staatsanleihen 2/10 Jahre mit Zinskurve und Kupons, Rohöl, Gold, US-Dollar (Kopplung an Inflation, Wachstum und Branchengewinne), Frühindikatoren (Einkaufsmanagerindex, Klimaindex), Unternehmensereignisse (Kapitalerhöhung, Rückkauf, Übernahme mit Andienung, Studienergebnisse) |
| **Ideen danach** | Optionen/Optionsscheine, Unternehmensanleihen mit Ausfallrisiko, weitere Länder mit eigener Zentralbank, Parteitage und Spitzenkandidaturen, Saison-Turniere zwischen Clans |
