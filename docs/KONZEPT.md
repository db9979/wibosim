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
| **Parlament** | Alle 5 Min. eine Gesetzesvorlage. Fraktionen (60 %) und Spieler (40 %) stimmen ab, Annahme bewegt Sektoren und Makrodaten. | ✅ MVP |
| **Gebühren** | 0,05 % pro Ausführung (einstellbar) | ✅ MVP |
| Leerverkauf / Margin | Short-Selling mit Leihgebühr, Margin Call bei Unterdeckung | 🔜 Phase 2 |
| Unternehmenszahlen | Quartalsberichte (Umsatz, Gewinn, KGV), Dividenden, Analystenschätzungen, Gewinnwarnungen | 🔜 Phase 2 |
| Volatilitäts-Clustering | GARCH-artige Volatilität: Unruhe erzeugt weitere Unruhe, mit „fetten Rändern“ (seltene große Sprünge) | 🔜 Phase 2 |
| Händler-Archetypen | Momentum, Value, Panikverkäufer, Institutionelle mit großen Orders über den Tag verteilt | 🔜 Phase 2 |
| Kaskaden | Ereignisse wirken über Lieferketten weiter (Stahlstreik → Autobauer mit Verzögerung) | 🔜 Phase 3 |
| Circuit Breaker | Handelsunterbrechung bei ±10 % in kurzer Zeit (Volatilitätsunterbrechung wie Xetra) | 🔜 Phase 2 |
| Börsenaufsicht | Erkennt Wash-Trading und Absprachen zwischen Spielern (z. B. in Battles) und verhängt Strafen | 🔜 Phase 2 |
| Anleihen, ETFs, Optionen | weitere Anlageklassen | 💡 später |

## 3. Wiederspielbarkeit & Motivation

- **Saisons** (Standard 14 Tage): Am Ende wird die Top 10 in der **Ruhmeshalle** verewigt. Alle Depots werden auf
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
 Browser (Vanilla JS, Canvas-Chart)                    Raspberry Pi · Docker
 ┌──────────────────────────────┐   WebSocket /ws    ┌───────────────────────────────────────────┐
 │ Terminal · Orderbuch · Chart │◄──────────────────►│ Node.js 22 (ein Container)                │
 │ Parlament · Battles · Ränge  │   REST /api/*      │  ├ Matching-Engine (Orderbuch je Aktie)    │
 │ Admin-Menü (/admin)          │◄──────────────────►│  ├ Simulation (Tick 1 s): Bots, Makro, ZB  │
 └──────────────────────────────┘                    │  ├ Parlament, Battles, Saisons, Erfolge    │
                                                     │  ├ News: RSS-Abruf + Schlagwort-Analyse    │
                    RSS (tagesschau, DW …) ─────────►│  ├ Mailer (SMTP, im Admin konfigurierbar)  │
                    SMTP ◄───────────────────────────│  └ Persistenz: /data/state.json (Volume)   │
                                                     └───────────────────────────────────────────┘
```

**Warum so schlank?** Ein Raspberry Pi hat wenig RAM. Der Prototyp braucht ca. **90 MB**, hat keine Datenbank und
keinen Build-Schritt. Er baut direkt auf ARM64 (`node:22-alpine`).

**Skalierungspfad**, falls mehr Spieler kommen:
1. Persistenz nach **SQLite**, später PostgreSQL (Trade-Historie, Kurshistorie, Auswertungen)
2. **Redis** Pub/Sub, wenn mehrere Instanzen nötig sind
3. Matching-Engine als eigener Prozess (Worker Thread)

### Echtzeit-Protokoll (WebSocket)

| Client → Server | Server → Client |
|---|---|
| `auth`, `subscribe`, `order`, `cancel`, `vote`, `challenge`, `respond`, `battles` | `market` (jede Sekunde), `book` (Tiefe + Time & Sales des gewählten Werts), `portfolio`, `news`, `parliament`, `leaderboard` (alle 5 s), `fill`, `achievement`, `battle*`, `season`, `announcement` |

### Sicherheit
- Passwörter mit **scrypt** gehasht, Login mit Rate-Limit, Token pro Sitzung (beim Passwortwechsel neu)
- Alle Prüfungen (Kapital, Stückzahl, Limits ±20 %) laufen **serverseitig**
- Admin-Rechte: der **erste registrierte Spieler** oder `ADMIN_USER` aus der `.env`
- Für Zugriff aus dem Internet: einen Reverse Proxy mit HTTPS davorschalten (Caddy oder Traefik), siehe Roadmap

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
┌ Bundestag (Spiel) ──────────────────────────────────────────────────────────────────────────┐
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
| **2 – Tiefe** | Leerverkauf und Margin, Quartalszahlen und Dividenden, Volatilitäts-Clustering, Händler-Archetypen, Circuit Breaker, Börsenaufsicht, Unternehmensprofil, Battle-Modi mit eigenem Depot, mobiles Layout, Stop-Loss/Take-Profit-Orders, SQLite |
| **3 – Politik** | Parteien, Wahlen, Koalitionen, Lobbyregister, Spieler-Gesetzesvorlagen, Szenario-Saisons, Lieferketten-Kaskaden, Clans/Fonds |
| **4 – Betrieb** | HTTPS per Reverse Proxy, Backups des Volumes, GitHub Actions baut Multi-Arch-Images (`ghcr.io`), Watchtower-Update auf dem Pi, Prometheus-Metriken |

## 7. Abgrenzung zu „StockSim“ (Tschonsen/StockSim)

StockSim ist **proprietär lizenziert** („All Rights Reserved“). **Code, Texte, Event-Vorlagen und Daten dürfen nicht
übernommen werden.** Außerdem ist es ein Einzelspieler-Desktopspiel (C#/.NET + Electron, ML-Modelle), für einen Pi zu schwer
und nicht für Browser-Multiplayer gebaut.

**Allgemeine Spielideen** sind nicht geschützt. Diese setzen wir **eigenständig** um (siehe Roadmap Phase 2/3):
Volatilitäts-Clustering, Händler-Archetypen, Lieferketten-Kaskaden, Leerverkauf mit Margin Call, Circuit Breaker,
Dividenden und Börsenaufsicht.
