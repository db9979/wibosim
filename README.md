# WiBoSim – Wirtschafts- & Börsensimulation

Ein Multiplayer-Browserspiel: alle Spieler handeln an **einer gemeinsamen Börse mit echtem Orderbuch**.
Kurse entstehen aus Angebot und Nachfrage und werden von **echten Wirtschaftsnachrichten (RSS)**, einer
**Zentralbank** und **Gesetzen, über die die Spieler abstimmen**, bewegt.

![Handelsterminal](docs/screenshots/terminal.png)

**Features (MVP):** Orderbuch mit Preis-Zeit-Priorität · Limit-/Market-Orders · Market-Maker- und Noise-Trader-Bots ·
10 fiktive Aktiengesellschaften in 8 Sektoren · Index WIBO-10 · Leitzins/Inflation/BIP/Arbeitslosigkeit ·
Zentralbank (Taylor-Regel) · echte RSS-Nachrichten mit Stimmungsanalyse · Parlament mit Abstimmungen ·
Saisons und Ruhmeshalle · Ranglisten · Spieler-Battles mit Elo · 16 Erfolge · E-Mail-Benachrichtigungen ·
Admin-Menü · Docker (amd64 und arm64/Raspberry Pi)

**Phase 2:** Leerverkauf und Margin (Margin Call, Leihgebühr) · Stop/Stop-Limit/Take-Profit/Trailing-Stop ·
Quartalszahlen, Dividenden, Analysten, Gewinnwarnungen · GARCH-Volatilität mit fetten Rändern ·
Händler-Archetypen (Market Maker, Privatanleger, Trendfolger, Value, Panik/FOMO, Institutionelle) ·
Circuit Breaker (Einzelwert und Gesamtmarkt) · Börsenaufsicht mit Verwarnungen und Bußgeldern ·
Unternehmensprofil · Battle-Modi (Hauptdepot, Arena mit eigenem Depot, Nur Long, 3 Aktien) ·
Trading-Journal (SQLite) · mobiles Layout

👉 Expertenreview mit Handlungsempfehlungen: **[docs/EXPERTENREVIEW.md](docs/EXPERTENREVIEW.md)**

👉 Ausführliches Konzept, Mockups und Roadmap: **[docs/KONZEPT.md](docs/KONZEPT.md)**

## Installation auf dem Raspberry Pi (Docker)

Voraussetzung: Raspberry Pi 4/5 mit **64-bit** Raspberry Pi OS.

```bash
git clone https://github.com/db9979/wibosim.git ~/wibosim
```

```bash
cd ~/wibosim && ./scripts/deploy-pi.sh
```

Das Skript installiert Docker bei Bedarf, legt eine `.env` an und startet den Container. Danach:

- Spiel: **http://192.168.178.21:8086**
- Admin-Menü: **http://192.168.178.21:8086/admin**

> ⚠️ Der **erste registrierte Spieler wird Admin**. Registriere dich also direkt nach dem Start selbst,
> oder setze `ADMIN_USER=deinname` in der `.env`.

Update auf eine neue Version: `./scripts/deploy-pi.sh` erneut ausführen.
Der Spielstand liegt im Docker-Volume `wibosim-data` und bleibt erhalten.

Nützliche Befehle:

```bash
docker compose logs -f
```

```bash
docker compose restart
```

## Lokale Entwicklung (ohne Docker)

```bash
cd server && npm install && npm run dev
```

Tests (Matching-Engine, Margin, Orders, Dividenden, Battles, Aufsicht, Circuit Breaker): `cd server && npm test`

## Konfiguration

Alle Werte lassen sich per `.env` (siehe [.env.example](.env.example)) **oder zur Laufzeit im Admin-Menü** ändern:
Spieltempo, Startkapital, Gebühren, Saisonlänge, News-Feeds, SMTP-Zugang für E-Mails sowie (Phase 2)
Leerverkauf/Margin, Leihgebühr, Quartalslänge, Circuit-Breaker-Schwellen, Battle-Startkapital und Börsenaufsicht.

## Projektstruktur

```
server/
  src/orderbook.js     Matching-Engine (Preis-Zeit-Priorität)
  src/game.js          Spiellogik: Bots, Konten, Battles, Saisons, Admin
  src/world.js         Unternehmen, Sektoren, Makroökonomie, Zentralbank, Gesetzesvorlagen
  src/news.js          RSS-Abruf + Stimmungs-/Sektoranalyse, simulierte Meldungen
  src/accounts.js      Kontoführung: Long/Short, Durchschnittskurs, Margin
  src/bots.js          Händler-Archetypen
  src/fundamentals.js  Quartalszahlen, Dividenden, Analysten, Fundamentalwert
  src/regulator.js     Börsenaufsicht
  src/db.js            SQLite (Trading-Journal, Tageskerzen)
  src/achievements.js  Erfolge
  src/settings.js      Laufzeit-Einstellungen (persistiert in /data/settings.json)
  src/mailer.js        E-Mail über SMTP
  src/index.js         HTTP/REST, WebSocket, Spieltakt, Persistenz
  public/              Browser-Client (index.html, app.js, admin.html)
docs/                  Konzept, Screenshots
Dockerfile, docker-compose.yml, scripts/deploy-pi.sh
```

Alle Unternehmen im Spiel sind frei erfunden. Kein echtes Geld, keine Anlageberatung.
