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

- Spiel: **http://192.168.178.21:8080**
- Admin-Menü: **http://192.168.178.21:8080/admin**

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

Tests (Matching-Engine): `cd server && npm test`

## Konfiguration

Alle Werte lassen sich per `.env` (siehe [.env.example](.env.example)) **oder zur Laufzeit im Admin-Menü** ändern:
Spieltempo, Startkapital, Gebühren, Saisonlänge, News-Feeds und SMTP-Zugang für E-Mails.

## Projektstruktur

```
server/
  src/orderbook.js     Matching-Engine (Preis-Zeit-Priorität)
  src/game.js          Spiellogik: Bots, Konten, Battles, Saisons, Admin
  src/world.js         Unternehmen, Sektoren, Makroökonomie, Zentralbank, Gesetzesvorlagen
  src/news.js          RSS-Abruf + Stimmungs-/Sektoranalyse, simulierte Meldungen
  src/achievements.js  Erfolge
  src/settings.js      Laufzeit-Einstellungen (persistiert in /data/settings.json)
  src/mailer.js        E-Mail über SMTP
  src/index.js         HTTP/REST, WebSocket, Spieltakt, Persistenz
  public/              Browser-Client (index.html, app.js, admin.html)
docs/                  Konzept, Screenshots
Dockerfile, docker-compose.yml, scripts/deploy-pi.sh
```

Alle Unternehmen im Spiel sind frei erfunden. Kein echtes Geld, keine Anlageberatung.
