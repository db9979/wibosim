# Balancing – Messung und Abstimmung

Stand: Dezember 2026 (Version 0.9.0, Logikkorrekturen in Abschnitt 6 mit Version 0.13, Langfrist-Drift in
Abschnitt 7, Kurswellen in Abschnitt 8, Erdgas in Abschnitt 9). Diese Datei beschreibt, wie die Spielbalance gemessen wird, was die Messung ergeben hat, welche Zahlen
deshalb geändert wurden und welche Probleme noch offen sind.

## 1. Methode

Das Werkzeug ist `server/scripts/balance.mjs` (`npm run balance` im Ordner `server`). Es spielt ganze Saisons ohne
Netzwerk mit künstlicher Uhr durch. Jeder Lauf läuft in einem eigenen Kindprozess. Dort sind `Math.random` (fester
Startwert je Seed) und `Date.now` ersetzt, deshalb sind die Läufe reproduzierbar.

| Teil | Was läuft | Wozu |
|---|---|---|
| `season` | Echtzeit-Hybrid: echter Kalender ab Montag 06:00 UTC, 2-s-Takt im Handel, 30-s-Schritte außerhalb, 28 Kalendertage = 20 Handelstage. Simulierte Meldungen wie im Server (24/7). 19 Strategie-Spieler handeln. | Kurse, Mikrostruktur, Strategien, Ereignisse, Taktzeit |
| `fast` | Dieselbe hybride Wirtschaft (Jahr, Quartal, Zentralbank, Gesetze), aber 60-s-Handelstag. Simulierte Meldungen werden auf die Hybrid-Menge je Handelstag umgerechnet. 6 Szenarien × 8 Seeds, dazu 8 Saisons mit Strategien. | Szenarien, Strategien mit vielen Seeds |
| `long` | 50 Saisons am Stück (≈ 12 Spieljahre), 4 × normal und 2 × Schuldenkrise | Haushalt, Rating, Makro über lange Zeit |
| `effects` | 11 feste Schlagzeilen, jeweils dieselbe Meldung 1 min später aus einer anderen Quelle als Folgemeldung | Wirkung einzelner Nachrichten |

Strategien (Startkapital 100.000 €, Endvermögen nach einer Saison):

- Bargeld
- Kaufen & Halten (Indexgewichte)
- Trendfolger (täglich Top 3 nach 5-Tage-Rendite)
- Nachrichtenhändler: einmal nach dem Requote der Bots, einmal ohne jede Verzögerung (kauft im selben Takt wie die Meldung)
- Anleihen-Carry WIB10 und WIB2
- Leerverkäufer (Index)
- Market Maker: alle 30 s Limits am besten Geld und Brief in 4 Aktien, Bestand begrenzt, abends glattstellen
- Übernahme-Arbitrage: Ziel kaufen und andienen
- Politik-Insider: 3 Spieler, positionieren sich vor Gesetzen mit ≥ 2 % Branchenwirkung und stimmen mit Ja; dazu dieselbe Positionierung ohne Stimme
- 5 Zufallshändler

Aufrufe:

```
cd server
node scripts/balance.mjs                     # alles (~15 min auf 4 Kernen)
node scripts/balance.mjs --quick             # nur Zeitraffer-Teile (~1 min)
node scripts/balance.mjs --only season --seeds 3 --tage 7   # kurze Echtzeit-Prüfung
node scripts/balance.mjs --only fast --sim-news 0           # ohne simulierte Meldungen
node scripts/balance.mjs --only fast --set '{"pullHalfLifeDays":5}'   # Einstellung testweise ändern
```

Die Spalte „Ist-Vol“ wird aus 20 Tagesschlusskursen geschätzt und ist deshalb grob (±30 %). Sie enthält
Zahlentage, Sprünge und Nachrichten. Ein Wert von 1,3–2 × Ziel-Vol ist deshalb gewollt, ein Wert von 5–10 × nicht.

## 2. Befund vorher (Stand vor dieser Abstimmung)

### 2.1 Echtzeit-Hybrid: Markt schaukelt sich auf

3 Saisons à 20 Handelstage:

| Kennzahl | vorher |
|---|---|
| Ist-Vol Aktien (Ziel 25–55 %) | 117–318 % |
| Ist-Vol OEL / GOLD / USD (Ziel 34/16/8 %) | 184 / 212 / 56 % |
| Index: Saisonrendite Ø, Tages-SD, größter Tag | +23 %, 6,4 %, 16,2 % |
| Abstand Kurs/innerer Wert Ø (max) | bis 56 % (149 %) |
| Volatilitätsunterbrechungen je Saison (marktweit) | 2.050 (4,3) |
| Lieferketten-Kaskaden je Saison | 37 |

Ursache, mit `diag`-Läufen gemessen: Der Market Impact klang im Hybrid-Modus mit 0,04 Handelstagen ab. Das sind
etwa 20 Minuten Echtzeit; im Turbo-Modus sind es 1,5 Minuten. Die Bots handeln aber in beiden Modi gleich oft
je Sekunde. Trendfolger-Bots verstärkten den liegengebliebenen Impact, und `imp` schwang mit etwa 1 h Periode
zwischen ±10 und ±15 %. Mit 0,005 Tagen (7 min) fielen die Unterbrechungen in einem 2-Tage-Test von 176 auf 1.

### 2.2 Simulierte Meldungen treiben Branchen in eine Richtung

Im Hybrid kam alle 45 min rund um die Uhr eine simulierte Meldung, das sind ≈ 45 je Handelstag. Die 15 Vorlagen in
`news.js` sind einseitig:

- Energie kommt zweimal positiv vor, Konsum zweimal positiv.
- Pharma und Rüstung kommen nur positiv vor, Banken und Auto nur negativ.

Zeitraffer, 8 Saisons, Szenario normal:

| Branche je Saison | ohne simulierte Meldungen | mit Meldungen alle 45 min |
|---|---|---|
| Energie | +6 % | +133 % |
| Rüstung | +8 % | +52 % |
| Banken | +4 % | −21 % |
| Index | +4,5 % | +17,8 % |

Im Echtzeit-Hybrid folgten daraus diese Strategie-Ergebnisse: Trendfolger +73 %, Nachrichtenhändler +38 %,
Politik-Insider +32 %, Kaufen & Halten +23 % (alle 100 % der Seeds positiv).

### 2.3 Haushalt: Schuldenspirale

Langlauf, 12 Spieljahre:

- Schulden 62 → 250 % BIP (Obergrenze), Defizit 60 %.
- Rating B, 92 % Krisentage.
- GOLD +200.000 %, weil der Risikoaufschlag mit 0,4 in den Goldwert eingeht.

Gesetze wirken nach:

- Kosten: etwa 49 Gesetze je Spieljahr treten in Kraft, im Mittel mit +0,2 % BIP Dauerlast. Die
  Konsolidierung (0,15 je Jahr Richtung 0,6) kann das nicht auffangen.
- Makrowirkung: Die Wirkung (`d * 2`, Halbwertszeit 1 Jahr) stapelt sich. Nachdem die Haushaltsspirale behoben war,
  landeten Inflation und Wachstum bei 6–8 % bzw. 4–5 % und der Leitzins bei 10–13 %.

Szenario Schuldenkrise:

- 100 % Krisentage, auch über 6 Jahre.
- Die Hysterese (+0,5 im Aufschlag) ließ keinen Ausweg.

### 2.4 Weitere Befunde

- **Zahlentage:** Die mittlere |Tagesrendite| lag bei 6–11 %, an anderen Tagen bei ≈ 2 %. Die Gewinnüberraschung hatte eine SD von 6 %.
- **Übernahmen:** 0 in 11 Saisons. Die Sperrfrist von einem Quartal läuft ab Tag 0, die Wahrscheinlichkeit war 0,5/Quartal, und das Zufallsziel hat oft keinen passenden Bieter.
- **Schlagzeilen:** OPEC-Kürzung OEL +2,0 % (Ziel 3–5 %), Krieg mit Öl +7,7 % plus +3,3 % dauerhaft im inneren Wert.
- **Market Maker im Echtzeit-Hybrid:** Nach der Impact-Korrektur stand er in der Warteschlange vor dem Bot-MM und verdiente ohne Risiko am Spread: +27 % in 5 Handelstagen, alle Seeds positiv (`docs/EXPERTENREVIEW.md` Punkt 10 sagt das voraus).

## 3. Änderungen

Es wurden nur Zahlen geändert, keine Logik.

| Datei | Konstante | vorher | nachher | Begründung (Messung) |
|---|---|---|---|---|
| `settings.js` | `impactHalfLifeDays` (Hybrid und Echtzeit) | 0,04 | 0,005 | 2.050 → 45 Unterbrechungen je Saison, Index-Tages-SD 6,4 → 1,7 % |
| `settings.js` | `simulatedEveryMin` (Hybrid/Echtzeit) | 45 | 240 | Energie-Drift +133 → +30 %; bemerkenswerte Ereignisse auch ohne Ticker alle 2,5 h |
| `settings.js` | `makerFeeRate` | 0,0002 | 0,0004 | MM-Strategie 5 Tage: +27 % (0,0002) / −12 % (0,0005); Saison mit 0,0004: −10 … +28 %, Ø +12 % |
| `economy.js` | Branchenwirkung je Meldung | `rnd(0,008; 0,025)` | `rnd(0,004; 0,012)` | Drift durch einseitige Meldungen halbiert (zusammen mit den nächsten Zeilen gemessen) |
| `economy.js` | Branchenstimmung je Meldung | 0,3 | 0,15 | dto. |
| `economy.js` | Kaskaden-Schwelle | 0,5 | 0,8 | Kaskaden 37 → 7 je Saison |
| `economy.js` | OEL je Öl-Thema | 0,03 | 0,04 | OPEC-Kürzung +2,0 → +2,7 %, OPEC-Ausweitung −2,2 → −3,0 % |
| `economy.js` | dauerhafter Angebotsschock je Öl-Meldung | 0,04 | 0,015 | Öl-Meldungen stapelten sich im inneren Wert; Krieg +3,3 → +0,7 % |
| `assets.js` | GOLD je Risikoaufschlag-Punkt | 0,4 | 0,1 | Schuldenkrise GOLD +128 % → +14 % je Saison |
| `fundamentals.js` | SD Gewinnüberraschung | 0,06 | 0,04 | mittlere \|Rendite\| am Zahlentag 6–11 % → 3–10 % (Zeitraffer, je Aktie) |
| `corporate.js` | Übernahme: Sperrfrist / Wahrscheinlichkeit | q / 0,5/q | q/2 / 3/q | 0 → 0,5 Angebote je Saison (Zeitraffer, 8 Seeds) |
| `government.js` | Risikoaufschlag je Defizitpunkt über 3 % | 0,25 | 0,15 | Rating-Wechsel 2,8 → 1,2 je Saison (weniger Hin und Her) |
| `government.js` | Krisen-Hysterese | 0,5 | 0,3 | Schuldenkrise kommt wieder heraus (siehe 4.3) |
| `government.js` | Konsolidierung: Ziel / Tempo | 0,6 / 0,15 je Jahr | −1 / 6 je Jahr | neue Haushaltslasten werden in etwa einer Saison gegenfinanziert; keine Spirale mehr |
| `politics.js` | Makrowirkung eines Gesetzes | `d * 2` | `d * 0.6` | Inflation 6–8 %, Leitzins 10–13 % nach 12 Jahren → Leitzins 3,75–5 % |
| `world.js` | Halbwertszeit der Politikeffekte (eqShift) | 1 Jahr | ½ Jahr | dto. |

Die Spielstärke jedes einzelnen Gesetzes für Aktien (`effects`) blieb unverändert. Das ist der Hebel, den die Spieler
direkt spüren.

## 4. Befund nachher

### 4.1 Echtzeit-Hybrid (3 Saisons à 20 Handelstage, alle Funktionen, 19 Spieler)

| Kennzahl | vorher | nachher |
|---|---|---|
| Ist-Vol Aktien | 117–318 % | 47–106 % (≈ 1,5–2 × Ziel) |
| Ist-Vol OEL / GOLD / USD | 184 / 212 / 56 % | 61 / 59 / 13 % |
| Index Saison Ø (Spanne) | +23 % (+14 … +37) | +7 % (+5 … +8) |
| Index Tages-SD / größter Tag | 6,4 % / 16,2 % | 1,7 % / 4,4 % |
| Kurs/innerer Wert Ø | 9–56 % | 4–10 % |
| Spread Ø | 26–64 bp | 17–39 bp |
| Unterbrechungen je Saison (marktweit) | 2.050 (4,3) | 45 (0) |
| WIB2 / WIB10 Rendite Ende | 3,06 / 3,30 % | 3,30 / 3,36 % |
| Bemerkenswerte Ereignisse | alle 1,7 h | alle 2,6 Handelsstunden (3,3 je Handelstag) |

Strategien (Endvermögen nach einer Saison, Mittel und Spanne über die Seeds):

| Strategie | vorher | nachher |
|---|---|---|
| Kaufen & Halten | +22,8 % | +7,4 % (+5,8 … +8,4) |
| Trendfolger | +72,9 % | +8,0 % (+4,9 … +11,5) |
| Nachrichtenhändler nach Requote | +38,4 % | −1,3 % |
| Nachrichtenhändler ohne Verzögerung | +3,2 % | +0,9 % |
| Carry WIB10 / WIB2 | −0,9 / −0,3 % | +0,2 / +0,4 % |
| Leerverkäufer | −22,7 % | −7,6 % |
| Market Maker | +14,5 % (−14 … +64) | +12,3 % (−10 … +28) |
| Übernahme-Arbitrage | 0 (keine Übernahme) | +0,7 % (0 … +2,2) |
| Politik-Insider mit Stimme | +31,6 % | +7,1 % (−4,9 … +23,3) |
| dieselbe Positionierung ohne Stimme | +16,4 % | +2,6 % |
| Zufallshändler | −9,2 % | −3,3 % |

Die drei Ja-Stimmen heben die Wahrscheinlichkeit, dass ein Gesetz in Kraft tritt, von 64 auf 75 %.

Zeitraffer, 8 Seeds, mit Strategien:

| Strategie | Ergebnis |
|---|---|
| Kaufen & Halten | +4,6 % |
| Trendfolger | +1,4 % |
| Nachrichtenhändler ohne Verzögerung | +0,6 % |
| Übernahme-Arbitrage | −0,1 % (−9 … +5) |
| Politik-Insider | −5,4 % |
| Zufallshändler | −4,4 % |

Keine Strategie ist eine sichere Geldmaschine. Der Market Maker war die Ausnahme mit Vorbehalt; seit 6.1 verliert er.

### 4.2 Szenarien (Zeitraffer, je 8 Saisons, Saisonrendite Ø)

| Szenario | Index | Energie | Banken | OEL | GOLD | WIB10 | Zins Ende | Rating | Krise |
|---|---|---|---|---|---|---|---|---|---|
| normal | +6,3 % | +29,9 % | −0,9 % | +5,6 % | −0,7 % | +0,0 % | 2,81 | AA | 0 % |
| zinswende | +4,4 % | +16,9 % | +3,9 % | +6,3 % | −0,6 % | +0,8 % | 2,25 | AAA | 0 % |
| kiblase | +7,6 % | +31,1 % | −1,7 % | +6,4 % | −0,1 % | +0,9 % | 2,75 | AAA | 0 % |
| energiekrise | +2,5 % | +37,3 % | +2,6 % | −9,9 % | −2,3 % | +0,2 % | 3,00 | AA | 0 % |
| rezession | −2,1 % | +19,4 % | −4,9 % | +6,5 % | +5,3 % | +0,9 % | 2,13 | AA | 0 % |
| schuldenkrise | +5,2 % | +22,0 % | +2,1 % | +6,1 % | +16,3 % | −7,4 % | 2,72 | BBB | 69 % |

Vorher hatte die Schuldenkrise GOLD bei +142 % und 100 % Krisentage; im Szenario normal lag Energie bei +133 % und
Banken bei −21 %. Ohne simulierte Meldungen liegt Energie im Szenario normal jetzt bei +6 %, Rüstung bei −0 %.
Die verbleibende Energie- und Rüstungsdrift stammt also aus den Meldungsvorlagen (siehe 5.2).

### 4.3 Haushalt über 12 Spieljahre

| Lauf | Schulden | Defizit Ende | Rating schlechtestes / Ende | Krisentage | Leitzins Ende |
|---|---|---|---|---|---|
| normal, vorher (2 Seeds) | 62 → 250 % | 60–62 % | B / B | 92–93 % | 6–9 % |
| normal, nachher (4 Seeds) | 62 → 52–58 % (max 68) | 0,8–1,5 % | AA / AAA | 0 % | 3,75–5 % |
| Schuldenkrise, vorher | 112 → 194–223 % | 39–46 % | B | 100 % | 7,75–8 % |
| Schuldenkrise, nachher | 112 → 108 % | 2,9–4,2 % | BBB / A–BBB | 3 % (≈ die ersten 14 Handelstage) | 3,5–3,75 % |

### 4.4 Schlagzeilen (Sofortwirkung auf den fairen Wert, Mittel aus 6 Läufen)

| Schlagzeile | vorher | nachher |
|---|---|---|
| Ölpreis springt nach OPEC-Förderkürzung | OEL +2,0 % | OEL +2,7 %, HLIO +1,2 % |
| Krieg im Nahen Osten, Ölpreis steigt drastisch | OEL +7,7 %, innerer Wert +3,3 % | OEL +5,9 %, innerer Wert +0,7 %, AEGS +1,3 % |
| OPEC weitet Fördermenge aus | OEL −2,2 % | OEL −3,0 % |
| Friedensabkommen | AEGS −1,7 % | AEGS −1,4 %, GOLD −1,1 % |
| EZB erhöht überraschend | RHBK +0,7 %, NVLT −0,5 % | RHBK +0,5 %, NVLT −0,5 %, WIB10 −0,5 % |
| Folgemeldung (gleiche Geschichte) | ≈ 0,3 × Erstwirkung | ≈ 0,3 × Erstwirkung |

### 4.5 Leistung

Echtzeit-Hybrid mit allen Funktionen, 19 handelnden Spielern und SQLite-Schreiben in jedem Takt, gemessen auf einem
Xeon mit 2,1 GHz, den sich andere Prozesse teilten:

| Takt | Ø | Median | p99 | Maximum |
|---|---|---|---|---|
| im Handel | 0,6 ms | 0,3 ms | 7 ms | 120–350 ms |
| außerhalb | 1,1 ms | – | 12–17 ms | 170–340 ms (Tagesschluss mit `VACUUM INTO`) |

Ein Raspberry Pi 4 ist grob 3–5 × langsamer. p99 läge dort bei ≈ 20–35 ms und damit im Ziel. Einzelne Spitzen
(Tagesschluss, Speicherbereinigung) können dort 0,5–1,5 s erreichen.

## 5. Offene Risiken und Logikfehler

Die Punkte 1–5 und 7 der ursprünglichen Liste sind durch Logikänderungen behoben, siehe Abschnitt 6. Die
Beschreibung des Befunds steht dort jeweils unter „Ursache“.

1. ~~Market Maker vor dem Bot-MM~~ – **erledigt** (6.1).
2. ~~Einseitige Vorlagen für simulierte Meldungen~~ – **erledigt** (6.2). Weiterhin so gewollt:
   - Simulierte Meldungen laufen auch bei `news.enabled = false` und auch nachts (`index.js`). Sie ersetzen fehlende
     Feeds.
   - `simulatedEveryMin = 0` schaltet sie ab.
3. ~~Gleiche Gesetze werden jede Saison erneut beschlossen~~ – **erledigt** (6.3).
4. ~~Banken profitieren vom Staatsrisiko~~ – **erledigt** (6.4).
5. ~~„Dollar legt kräftig zu“ wird nicht erkannt~~ – **erledigt** (6.6).
6. **Das Thema `labor`** hat keine Wirkung auf Instrumente oder Branchen, nur auf die Stimmung.
7. ~~Übernahmeziel zufällig ohne Bieterprüfung~~ – **erledigt** (6.5).
8. **Zinswende** startet mit Leitzins 1,75 % bei 4,6 % Inflation. Die Zentralbank erhöht höchstens 0,5 Punkte je
   Sitzung, und je Saison gibt es 2 Sitzungen. Am Saisonende steht der Zins erst bei 2,25 %. Technologie steigt
   deshalb zunächst (+11 %). Das passt zum Narrativ, falls ein spätes Umschwenken gewollt ist.
9. **Startmakro unter dem Taylor-Gleichgewicht.** Ein Leitzins von 2,5 % gegenüber ≈ 2,8–2,95 % lässt den Zins in
   der ersten Saison fast immer steigen. WIB10-Carry verliert dadurch leicht.
10. **Ist-Vol bleibt 1,5–2 × Ziel.** Das kommt von Zahlentagen, Sprüngen (0,2 je Tag mit Faktor 2,5–4) und
    Nachrichten. Spürbar ist es nicht, aber `vol` in `world.js` ist damit eher eine Grund-Vol als die Gesamt-Vol.
11. **Echtzeit-Modus** (`realtime`): Der Impact-Wert wurde aus demselben Grund wie im Hybrid gesenkt. Der Modus
    selbst wurde nicht eigens simuliert.
12. **Taktspitzen** am Tagesschluss (Sicherung mit `VACUUM INTO`) sind auf dem Pi die größte Einzelpause. Die
    Sicherung könnte in einen ruhigen Moment oder einen Worker ausgelagert werden.

## 6. Logikkorrekturen (Version 0.13)

### Messung

Werkzeuge:

- `npm run balance -- --only season --seeds 4`: Echtzeit-Hybrid, volle Saison
- `npm run balance -- --only season --seeds 3 --tage 7`: Echtzeit-Hybrid, 5 Handelstage
- `npm run balance -- --quick`: Zeitraffer, 8 Seeds

„Vorher“ ist jeweils derselbe Messlauf mit dem Stand vor diesen Änderungen.

Änderungen am Werkzeug `balance.mjs`:

- Es brach ab, sobald während des Laufs ein Börsengang (ipo.js) ein neues Instrument anlegte. Ausgewertet werden jetzt
  die Instrumente vom Saisonstart.
- Die Strategietabelle zeigt zusätzlich das Ergebnis vor Gebühren und den Bruttoertrag je Umsatz in Basispunkten.

### 6.1 Market Making (`bots.js`, `exchange.js`)

Ursache: Der Spread-Ertrag war fast frei von adverser Selektion.

- Der Bot-MM löschte beim Neuquotieren alle Quotes und stellte sie neu ein. Damit verlor er die Zeitpriorität, und ein
  Spieler am selben Kurs stand vor ihm in der Warteschlange.
- Niemand nutzte veraltete Spielerquotes aus. Nach einem Sprung des fairen Werts (Nachricht, Zahlen) blieben sie
  stehen, bis der Bot-MM seinen Spread darüber hinweg verschob.

Lösung:

- Der Bot-MM behält beim Neuquotieren Quotes auf unveränderten Preisstufen, solange höchstens 70 % davon ausgeführt
  sind. Die Zeitpriorität bleibt also erhalten. Wer sich an den besten Kurs stellt, steht hinter dem Bot und wird vor
  allem dann ausgeführt, wenn großer Fluss die Stufe durchräumt.
- Neuer Bot „Arbitrageure“ (`arbitrage()`, läuft in jedem Takt vor dem Bot-MM):
  - Er kennt den fairen Kurs.
  - Er nimmt Spieler-Limits sofort per IOC mit, die mehr als `ARB_EDGE` (6 Bp.) auf der falschen Seite davon liegen.
  - Nach einer guten Nachricht werden deshalb zu billige Verkaufslimits ausgeführt, die Kauflimits bleiben liegen. Das
    ist adverse Selektion.
  - Dafür nimmt `botOrder()` jetzt einen optionalen festen Grenzpreis.

| Market Maker (Limits beidseitig) | vorher | nachher |
|---|---|---|
| volle Saison, Endvermögen Ø (Spanne) | −5,2 % (−34 … +36), 1 von 4 Seeds positiv | −83 % (−95 … −75), keiner positiv |
| volle Saison, vor Gebühren | +243 % | +106 % |
| 5 Handelstage, Endvermögen Ø (Spanne) | −4,0 % (−7,5 … +0,2) | −29,5 % (−38 … −22) |
| Bruttoertrag je Umsatz, vor Gebühren (5 Handelstage) | 6,8 Bp. | 3,7 Bp. (unter der Maker-Gebühr von 4 Bp.) |

Reines Market Making verdient vor Gebühren nur noch etwa die Maker-Gebühr. Die Skriptstrategie quotiert alle 30 s neu
und zahlt deshalb zusätzlich das Fixentgelt je Order. Sie verliert dadurch deutlich.

Die anderen Strategien änderten sich im Rahmen des Rauschens, z. B. Kaufen & Halten +6,6 → +5,0 % und Zufallshändler
−5,2 → −5,3 %.

Tests in `balancing.test.js`:

- Zeitpriorität des Bot-MM bleibt beim Neuquotieren erhalten.
- Veraltete Quotes werden nach einem Nachrichtensprung ausgeführt.

### 6.2 Simulierte Meldungen (`news.js`)

Ursache: Es gab 15 Vorlagen. Energie, Konsum, Pharma und Rüstung kamen nur positiv vor, Banken und Auto nur negativ.

Lösung:

- 30 Vorlagen in Paaren (`SIM_TEMPLATES`). Jede Branche hat mindestens eine gute und eine schlechte Meldung.
- Dazu Paare für Konjunktur, Arbeitsmarkt, Zölle, Öl (Kürzung/Ausweitung des fiktiven Petrolia-Kartells) und
  Geopolitik.
- Reale Institutionen (OPEC, NATO, Ifo) sind durch fiktive ersetzt. `newsanalysis.js` kennt „Petrolia“ als Ölkartell.

`news.test.js` schickt jede Vorlage durch die echte Kurswirkung. Je Branche und für OEL, GOLD und USD müssen sich die
Wirkungen bis auf höchstens 12 % der Gesamtbewegung aufheben. Gemessen sind es höchstens 6 %.

| Zeitraffer, Szenario normal, je Saison | vorher | nachher (8 Seeds / 16 Seeds) | ohne simulierte Meldungen |
|---|---|---|---|
| Energie | +26,1 % | +4,5 % / +3,5 % | +6,2 % |
| Rüstung | +14,0 % | +6,4 % / +7,0 % | +4,0 % |
| Banken | −3,3 % | −1,0 % / −2,1 % | −1,3 % |
| Index | +4,8 % | +6,2 % / +3,4 % | +1,8 % |

### 6.3 Gesetze (`politics.js`, `government.js`)

Ursache: Die Auswahl sperrte nur die letzten 8 behandelten Vorlagen. Dieselben Gesetze kamen deshalb immer wieder, und
ihre Branchenwirkung stapelte sich im Gewinnkonsens.

Lösung:

- Neues Register `inForce` mit den geltenden Gesetzen:
  - Schlüssel: bei Katalogvorlagen die ID, bei Spielervorlagen Baustein und Branche.
  - Das Register wird im Spielstand gespeichert.
  - Ältere Spielstände leiten es einmalig aus der Chronik ab.
- Ein geltendes Gesetz wird nicht erneut vorgelegt. Das gilt für den Katalog, den Koalitionsvertrag und
  Spielervorlagen; diese werden mit „gilt bereits“ abgewiesen.
- Stattdessen kann eine **Aufhebung** kommen, mit halbem Gewicht in der Auswahl:
  - Sie hat die umgekehrte Branchenwirkung und die umgekehrten Haushaltskosten.
  - Von der Makrowirkung kehrt sie nur den noch nicht abgeklungenen Rest um.
  - Die Parteien stimmen spiegelbildlich ab (`axisSign`).
  - Beim Inkrafttreten nimmt sie die damals je Aktie gebuchte Wirkung exakt zurück. Danach darf das Gesetz wieder
    kommen.
- Ein Doppelbeschluss bleibt ohne Wirkung und wird als „gegenstandslos“ verbucht. Das betrifft z. B. eine Vorlage, die
  schon im Verfahren war.

Langlauf über 12 Spieljahre, 4 Seeds:

| | Index |
|---|---|
| vorher | +19 … +898 % |
| nachher | −82 … −2 % |
| nachher ohne simulierte Meldungen | −73 … +156 % |

Die verbleibende Spanne ist Makro- und Gewinnrauschen; eine gestapelte Gesetzeswirkung gibt es nicht mehr. Je Saison
kommen weiterhin Ø 20 Vorlagen in die Erste Lesung, davon treten Ø 9 in Kraft.

Tests in `politics.test.js`:

- keine Wiedervorlage eines geltenden Gesetzes
- Doppelbeschluss ohne Wirkung
- Register übersteht einen Neustart
- Aufhebung kehrt die Wirkung genau um
- gleichartige Spielervorlage wird abgewiesen
- alter Spielstand ohne Register

### 6.4 Länderrisiko und Banken (`fundamentals.js`, `world.js`)

Ursache: `rateEps` der Banken wirkte auf `rateEff`, und darin steckt der halbe Risikoaufschlag. Mehr Staatsrisiko
bedeutete deshalb mehr Bankgewinn.

Lösung:

- Die Zinsmarge hängt nur noch am Leitzins inklusive erwarteter Änderung (`baseRate`). Der Risikoaufschlag wirkt
  weiterhin auf den Diskontsatz aller Aktien.
- Neue Branchenelastizität `sov`: Banken −0,08 je Prozentpunkt Aufschlag. Sie bildet Verluste auf
  Staatsanleihebestände und teurere Refinanzierung ab.

| innerer Wert bei Risikoaufschlag | vorher: Banken / übrige | nachher: Banken / übrige |
|---|---|---|
| 0,95 Punkte (Schulden 112 %) | +0,3 % / −3,7 % | −10,4 % / −3,4 % |
| 2,45 Punkte (Schulden 160 %) | +1,2 % / −8,7 % | −24,3 % / −8,0 % |

Test in `balancing.test.js`: Banken verlieren, und zwar deutlich mehr als der Markt. Ein höherer Leitzins schadet ihnen
weiterhin kaum.

### 6.5 Übernahmen (`corporate.js`)

Ursache: Das Ziel wurde zufällig gezogen, bevor ein Bieter feststand. Der Bieter musste nur 1,3-mal so groß sein.

Lösung:

- Gezogen werden nur Ziele, für die es mindestens einen Bieter gibt.
- Bieter müssen mindestens doppelt so groß sein und aus derselben oder einer benachbarten Branche kommen.
- Kleinere und unter dem inneren Wert notierende Ziele werden häufiger gezogen. Bei den Bietern sind dieselbe Branche
  und größere Firmen bevorzugt.
- Ausgeschlossen sind:
  - Anleihen, Devisen, Rohstoffe und Krypto
  - Werte in einer laufenden Übernahme oder unter Kontrolle eines Bieters
  - Börsengänge im ersten Quartal nach der Erstnotiz
- Die Wahrscheinlichkeit sinkt von 3/q auf 1,2/q.

Ergebnis:

- Im Test ergeben 300 von 300 Versuchen ein Angebot. Vorher verpufften viele Versuche, weil das Ziel keinen Bieter hatte.
- Zeitraffer: 0,5 → 0,3 Angebote je Saison. Die Sperrfrist von ½ Quartal bleibt.

Test: `balancing.test.js`.

### 6.6 Dollar-Meldungen (`newsanalysis.js`)

„Dollar legt kräftig zu“ wurde inzwischen bereits erkannt: Der Verstärker im getrennten Verbzusatz bricht das Muster
nicht mehr. Neu erkannt werden:

- „US-Währung“, „amerikanische Währung“, „Greenback gewinnt“
- Auf- und Abwertung: „wertet auf“, „wertet ab“, „Abwertung des Dollar“
- „Euro schwächelt zum US-Dollar“, „Dollar auf Talfahrt“, „Dollar auf Höhenflug“

Unverändert gilt: „Euro fällt gegenüber Dollar“ bedeutet Dollar ↑, und „Dollar“ als Einheit zählt nicht.

Test in `newsanalysis.test.js`: „Devisen – Dollar und Euro in vielen Formulierungen“.

### 6.7 Restrisiken

- **Market Maker:** Er ist jetzt klar negativ. Ein Spieler, der seltener und mit größeren Stückzahlen quotiert, zahlt
  weniger Fixentgelt und kann knapp auf null kommen. Der Bruttoertrag von ≈ 4 Bp. je Umsatz liegt aber unter der
  Maker-Gebühr. Der Regler dafür ist `ARB_EDGE`.
- **Arbitrageure und normale Spieler:** Die Arbitrageure nehmen auch Limits normaler Spieler, die mehr als 6 Bp. auf der
  falschen Seite des fairen Kurses liegen. Solche Limits würden ohnehin bald ausgeführt. Kauflimits unter dem Kurs und
  Verkaufslimits über dem Kurs sind nicht betroffen.
- **Langlauf-Index:** Er schwankte über 12 Spieljahre stark (siehe 6.3). Ursache und Korrektur: Abschnitt 7.
- **Technologie:** Die Drift durch simulierte Meldungen ist in erster Ordnung ausgeglichen. Mit Meldungen liegt
  Technologie im Zeitraffer etwas höher (+9 % gegenüber +4,5 % ohne). Das liegt im Rauschen von 8–16 Seeds.

## 7. Langfrist-Drift des Index (Version 0.14)

### Befund

Nach der Korrektur der gestapelten Gesetze (6.3) fiel der WIBO-10 im Langlauf (Abschnitt 4c von
`npm run balance -- --quick`, 50 Saisons ≈ 12 Spieljahre, Start „normal“) systematisch:

| Seed | 501 | 502 | 503 | 504 |
|---|---|---|---|---|
| Index vorher | −76 % | −77 % | −19 % | −2 % |

Innerhalb einer Saison war davon nichts zu sehen (Saisonrendite im Zeitraffer Ø +4 %). Die Drift entstand erst über
viele Quartale.

### Messung: Zerlegung der Indexänderung

Ein Diagnoselauf (dieselbe Zeitraffer-Wirtschaft wie `long`, ohne Strategie-Spieler, 8 Seeds × 50 Saisons) hat die
Kursänderung jeder Indexaktie zerlegt. Grundlage ist der Fundamentalwert in `fundamentals.js`:
Konsens × 4 × KGV(Wachstum, Zins) × Politik × Erwartung × Öl/Dollar/Länderrisiko + aufgelaufene Dividende.
Die Konsensänderung wurde zusätzlich nach Ursache aufgeteilt. Werte: Mittel der 10 Indexaktien, log. Änderung über
12 Spieljahre in Prozentpunkten.

| Baustein | Seed 501 | 502 | 503 | 504 |
|---|---|---|---|---|
| Kurs | −186 | −154 | −52 | −20 |
| Gewinnkonsens gesamt | −172 | −135 | −30 | −4 |
| davon Überraschung am Zahlentag | −100 | −56 | +5 | +7 |
| davon Prognose/Wachstum nach den Zahlen | +18 | +27 | +47 | +59 |
| davon **Gewinnwarnungen** | **−108** | **−117** | **−86** | **−74** |
| davon Gesetze, Studien | +8 | +10 | +5 | +7 |
| davon Kapitalerhöhung/Rückkauf | 0 | 0 | −1 | −1 |
| KGV (Wachstum läuft auf 3 % zurück, Zinsen) | −9 | −22 | −16 | −18 |
| Erwartung, Öl/Dollar/Risiko, Rest | ≈ 0 | ≈ 0 | ≈ 0 | ≈ 0 |
| Anteil Rezessionstage | 42 % | 30 % | 11 % | 12 % |

Weitere Prüfungen:

- **Kurs- oder Performanceindex:** Der WIBO-10 ist ein Kursindex mit festen Gewichten (`game.js`, `index()`).
  Dividenden fallen am Ex-Tag heraus, Kapitalmaßnahmen verschieben ihn nicht. Das ist gewollt. Der Dividendenabschlag
  ist aber keine Drift: Der Gewinn je Aktie wächst unabhängig von der Ausschüttung, und der Wert enthält die
  aufgelaufene Dividende nur bis zum Ex-Tag. Kurs und innerer Wert laufen im Langlauf gleich (Zeile „Kurs“ ≈ „fv“).
- **Zinsen/KGV:** Der Leitzins schwankt um den neutralen Zins, ohne Trend. Das KGV sinkt einmalig, weil das hohe
  Anfangswachstum von Technologie-, Wasserstoff- und Rüstungswerten auf 3 % zurückläuft. Danach bleibt es stabil.
- **Gesetze inkl. Aufhebungen, Nachrichten, Übernahmen, Kapitalmaßnahmen:** zusammen nahe null.

### Ursachen

1. **Gewinnwarnungen waren ein zusätzlicher Verlust statt einer Information.** Eine Warnung senkte den Konsens um
   6–18 %. Die Quartalszahlen streuten danach aber wie immer um den gesenkten Konsens. Die Warnung nahm also keine
   schlechte Nachricht vorweg, sondern vernichtete Gewinn obendrauf. Dazu kam: Die Warnung wurde an jedem der letzten
   drei Tage vor den Zahlen neu ausgewürfelt (mindestens 3 % je Tag, in Schwächephasen deutlich mehr). Ergebnis: 4–14
   Warnungen je Aktie in 12 Spieljahren, im Mittel rund −8 % Gewinn je Spieljahr.
2. **Konjunkturdellen blieben für immer im Gewinn.** Konjunktur, Inflation und Branchenstimmung verschieben die
   Quartalsüberraschung und den Ausblick (Rezession −2 % je Quartal). Der Gewinn hatte aber kein Normalniveau, zu dem er
   zurückkehrt. Jede Delle summierte sich deshalb dauerhaft auf. Bei 30–40 % Rezessionstagen (Seeds 501/502) kostete
   das weitere 50–100 Punkte.

### Änderungen (`fundamentals.js`)

- **Gewinnwarnung als Vorab-Information:**
  - Drei Tage vor den Zahlen steht das Quartal fest (`fund.pre`): Zufall und Konjunkturteil.
  - Liegt es mindestens 4 % unter der Erwartung, kommt mit 50 % Chance je Tag eine Warnung. Sie senkt den Konsens
    um 70–100 % der Abweichung (mindestens 4 %, höchstens 30 %).
  - Am Zahlentag gilt dasselbe Ergebnis wie ohne Warnung. Gemeldet wird nur noch die Rest-Überraschung gegenüber dem
    gesenkten Konsens.
  - In Schwächephasen gibt es weiterhin mehr Warnungen, weil das Quartal dann öfter schlecht ausfällt. Ein eigener
    Stress-Zuschlag ist nicht mehr nötig.
- **Konjunkturteil des Gewinns kehrt zurück:**
  - `fund.cyc` misst den Abstand des Gewinns zum Pfad ohne Konjunktureinfluss (log.). Dazu zählen die Überraschung,
    ihr Nachhall in der Prognose und der Ausblick.
  - Analysten erwarten, dass sich davon 15 % je Quartal zurückbilden (`CYC_REVERT`). Der neue Konsens enthält diese
    Erholung. Halbwertszeit ≈ 4 Quartale = 1 Spieljahr.
  - Zufällige, unternehmenseigene Überraschungen bleiben dauerhaft (Zufallspfad), ebenso Gesetze, Studien und
    Kapitalmaßnahmen.
- **Rezession je Quartal −6 % statt −2 %.** Weil Dellen jetzt zurückgehen, darf die Rezession innerhalb der Saison
  deutlich zu spüren sein, ohne den Langlauf zu verzerren. So bleibt das Szenario „Rezession“ etwa so hart wie vorher
  mit den gehäuften Warnungen.
- Alte Spielstände: `cyc` und `pre` fehlen dort und starten mit 0 bzw. leer.

### Ergebnis

Langlauf aus `npm run balance -- --quick` (Abschnitt 4c, mit Strategie-Spielern):

| Seed | 501 | 502 | 503 | 504 | 601 (Schuldenkrise, 6 J.) | 602 (Schuldenkrise, 6 J.) |
|---|---|---|---|---|---|---|
| vorher | −76 % | −77 % | −19 % | −2 % | +34 % | +25 % |
| nachher | +137 % | +42 % | +68 % | +100 % | +81 % | +73 % |

Nachher sind das +3,0 bis +7,5 % je Spieljahr (Kursindex, ohne Dividenden). Diagnoselauf mit 8 Seeds:
+47 bis +188 % in 12 Spieljahren, im Mittel ≈ +5 % je Spieljahr. Vorher, mit denselben 8 Seeds: −77 bis +52 %.
Auch Seeds mit 37–40 % Rezessionstagen bleiben jetzt im Plus (+47 %, +88 %, +170 %). Die Streuung kommt aus Konjunktur
und unternehmenseigenen Überraschungen; einen systematischen Absturz und eine Explosion gibt es nicht mehr.

Woher die Rendite kommt: Gewinnwachstum 3 % (langfristiges Wachstum) plus ≈ 2 % aus leicht positiven Überraschungen
(Firmen schlagen die Erwartung öfter, als sie sie verfehlen). Abzüglich einer einmaligen KGV-Senkung, weil die
Wachstumswerte reifen.

Innerhalb einer Saison (Zeitraffer, 24 Seeds je Szenario, Index-Saisonrendite Ø):

| Szenario | vorher | nachher |
|---|---|---|
| normal | +3,9 % | +3,6 % |
| Zinswende | +0,8 % | +2,7 % |
| KI-Blase | +2,9 % | +2,8 % |
| Energiekrise | −2,3 % | −0,2 % |
| Rezession | −6,0 % (max. Rückgang 12,1 %) | −3,3 % (9,8 %) |
| Schuldenkrise | −1,0 % | +0,7 % |

Weitere Kennzahlen bleiben praktisch gleich:

- Gewinnwarnungen je Saison: 2,5 → 3,2
- Ist-Volatilität, Spreads, Abstand zum inneren Wert, Umsatz und Ereignisse je Saison: unverändert im Rahmen des
  Rauschens
- Mittlere Tagesbewegung am Zahlentag: etwas kleiner (z. B. NVLT 8,2 → 6,1 %), weil eine Warnung einen Teil vorwegnimmt
- Strategien: Kaufen & Halten +4,5 → +5,0 %, die übrigen Strategien innerhalb von ±1 Punkt

Die Rezession ist innerhalb der Saison etwas milder als vorher (−3 statt −6 %). Vorher kam ein Teil ihrer Wirkung aus
dem Warnungsfehler. Mit dem Rezessionsaufschlag von −6 % je Quartal sind Banken (−10,5 %) und Energie (−5,4 %) wieder
so stark betroffen wie zuvor.

Tests in `balancing.test.js`:

- Gewinnwarnung nimmt das Quartal nur vorweg: Mit und ohne Warnung ergibt sich derselbe Gewinn.
- Eine einjährige Rezession hinterlässt nach fünf Jahren weniger als 6 % Abstand zum Pfad ohne Rezession.
  Ohne Rückkehr wären es rund −50 %.

### Restrisiken

- **Höhe der Langfristrendite:** Im Mittel ≈ +5 % je Spieljahr, in guten Seeds bis +9 %. Die Regler dafür sind der
  Überraschungs-Zuschlag (+0,5 % je Quartal) in `drawQuarter` und `G_STAR`.
- **Zufallspfad der Firmengewinne:** Unternehmenseigene Überraschungen bleiben dauerhaft. Einzelne Aktien können über
  viele Jahre weit auseinanderlaufen. Das ist gewollt, macht aber auch den Index je Seed unterschiedlich.
- **Rezessionsanteil:** Der Markov-Wechsel in `world.js` erzeugt je Seed 0–40 % Rezessionstage. Das wirkt jetzt nur
  noch vorübergehend auf die Kurse.

## 8. Kurswellen aus Trendfolgern und Market Impact

### Befund

Im Hybrid zeigte WIBC nachts bei geschlossener Börse ein fast sinusförmiges Auf und Ab: rund 35 min Periode, ±5 %.
Nachgestellt mit einem `Game` im Testmodus (Hybrid, Uhr per `now`, 10-s-Takt bei geschlossener Börse, 6–12 Seeds).
Gemessen wurde die Abweichung log(Kurs / fairer Wert) im Minutenraster.

| WIBC nachts | Wert |
|---|---|
| Autokorrelation bei 18 min (halbe Periode) | −0,74 |
| Wiederkehr bei 35–38 min | +0,6 |
| Periodogramm: Anteil der stärksten Periode | 19 % (Periode 31–39 min in allen Seeds) |
| SD der Abweichung / von `imp` | 2,8 % / 2,6 % |
| Stundenrendite (SD) gegenüber dem fairen Wert allein | 4,5 % zu 1,1 % |

Während der Handelszeit (2-s-Takt) war es noch stärker und betraf alle dünnen Werte, mit etwa 25 min Periode:

| Autokorrelation bei halber Periode | WIBC | BRAU | VITA | GOLD | QBIT | OEL | NVLT | RHBK |
|---|---|---|---|---|---|---|---|---|
| vorher | −0,83 | −0,90 | −0,92 | −0,90 | −0,56 | −0,13 | +0,04 | +0,09 |

Die Reihenfolge folgt dem Kursimpuls einer Trendfolger-Order relativ zur Markttiefe (`depthNotional`): Er ist bei WIBC
rund zehnmal so groß wie bei NVLT.

### Ursache

Werden die Komponenten einzeln abgeschaltet (WIBC nachts, Autokorrelation bei 18 min, 6 Seeds), verschwindet die Welle
nur ohne Trendfolger (−0,73 → +0,47) oder ohne Market Impact (→ +0,25). Ohne Rückzug zum inneren Wert, ohne Drift/Hype,
ohne Value-Investoren, Panik-Bots, Arbitrageure oder Lager-Skew des Market Makers bleibt sie unverändert (−0,70 … −0,76).
Ohne Privatanleger wird sie unregelmäßig (+0,04), weil weniger Umsatz die Minutenkerzen füllt, aus denen die Trendfolger ihr
Signal lesen.

Mechanismus: Trendfolger kaufen auf die 6-Kerzen-Rendite. Ihr Kauf hebt `imp` und damit die Quotes. Das verstärkt
das Signal, bis der abklingende Impact (nachts Halbwertszeit ≈ 7 min) die Rendite unter die Schwelle drückt. Dann
verkaufen sie in den Rückgang hinein. Das ist eine verzögerte Rückkopplung mit Verstärkung über 1, also ein
Kippschwinger. Die Periode ergibt sich aus Rückblick, Abklingzeit und Takt, die Amplitude aus der Ordergrößen-Grenze.
Dieselbe Schleife hatte Abschnitt 2.1 schon einmal (damals mit längerer Abklingzeit des Impacts).

### Änderung (`bots.js`)

Eine Trendfolger-Order nutzt höchstens `MOM_DEPTH` (10⁻⁴) × Signalgröße der Markttiefe. Bei voller Größe sind das
1,5 % der Markttiefe, also ≤ 1,5 Bp. Kursimpuls je Order. Die Begrenzung greift nur in dünnen Werten. In tiefen
Werten (NVLT, RHBK, Anleihen, USD) bleibt die Order wie bisher.

Andere Ansätze, gemessen:

| Variante | WIBC nachts | WIBC Handelszeit | BRAU/GOLD Handelszeit |
|---|---|---|---|
| Rückblick 4–15 Kerzen und Schwelle 0,3–1,2 % zufällig | −0,73 | −0,86 | −0,90 |
| Begrenzung nach Markttiefe | −0,04 | −0,06 | −0,13 / −0,08 |
| beides | −0,02 | −0,23 | −0,25 / −0,15 |

Zufälliges Timing verschiebt nur die Periode, denn die Verstärkung der Schleife bleibt über 1. Erst die kleinere
Verstärkung beseitigt die Schwingung. Deshalb bleibt es bei der Begrenzung allein.

### Ergebnis

Minutenraster, Mittel über 12 Seeds (nachts 9,5 h, Handelszeit 8,5 h):

| | vorher | nachher |
|---|---|---|
| WIBC nachts: Autokorrelation 18 min | −0,74 | +0,40 |
| WIBC nachts: Anteil der stärksten Periode | 19 % | 5,5 % (wie Rauschen, keine feste Periode) |
| WIBC nachts: Stundenrendite (SD) / fairer Wert allein | 4,5 % / 1,1 % | 1,5 % / 0,9 % |
| WIBC nachts: Spanne in 9,5 h | 14,9 % | 7,1 % |
| WIBC Handelszeit: Autokorrelation bei halber Periode / Spanne am Tag | −0,83 / 30 % | +0,08 / 13 % |
| BRAU, GOLD, QBIT Handelszeit: Autokorrelation | −0,90 / −0,90 / −0,56 | −0,13 / −0,11 / −0,09 |
| OEL, USD, NVLT, RHBK, WIB10 | unverändert | unverändert |

Tagesschluss-Volatilität im echten Hybrid-Takt (2 s offen, 10 s zu; 8 Seeds × 10 Handelstage, ×√252, grob ±20 %):

| Ist-Vol | WIBC | GOLD | OEL | USD | BRAU | VITA | ORBT | AEGS | NVLT | RHBK | GRNH |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Ziel | 85 % | 16 % | 34 % | 8 % | 18 % | 19 % | 40 % | 31 % | 38 % | 28 % | 55 % |
| vorher | 299 % | 52 % | 62 % | 13 % | 86 % | 61 % | 97 % | 76 % | 54 % | 52 % | 65 % |
| nachher | 249 % | 27 % | 39 % | 11 % | 43 % | 43 % | 62 % | 41 % | 61 % | 41 % | 90 % |

Die Welle blähte die Schlusskurse dünner Werte auf; nachher liegen sie näher am Ziel. WIBC bleibt mit kräftigen
Tagesbewegungen weit über der Basis von 85 %, denn Krypto läuft über Nacht und Wochenende weiter und hat Hype-Sprünge.
Tiefe Werte (NVLT, USD, Anleihen) ändern sich nur im Rahmen des Rauschens; GRNH (+25 Punkte) liegt bei 72 Renditen
noch darin.

`npm run balance -- --quick` (Zeitraffer) vorher und nachher: Ist-Volatilität, Spreads, Abstand zum inneren Wert,
Ereignisse, Szenarien und Haushalt bleiben im Rahmen des Rauschens. Im Langlauf (4c) lag der Index bei
+151 … +192 % (vorher) und +74 … +155 % (nachher), beides innerhalb der Spanne aus Abschnitt 7 (+47 … +188 %). Der
faire Wert hängt nicht vom Impact ab, der Unterschied ist Pfadrauschen.

Test in `waves.test.js` (≈ 3 s): WIBC 5 h nachts im 10-s-Takt, WIBC, GOLD und BRAU 3 h in der Handelszeit. Die
Autokorrelation bei 8–25 min muss im Mittel über −0,45 und je Reihe über −0,65 liegen. Vorher lag sie in allen Läufen
bei −0,54 … −0,91, nachher bei −0,53 … +0,58 (Mittel ≈ −0,1).

### Restrisiken

- Andere Bots mit Rückkopplung auf den Kurs (Panik/FOMO) sind nicht begrenzt. Sie handeln aber nur bei extremer
  Stimmung und haben in der Messung keine Welle erzeugt.
- Neue Instrumente mit sehr geringer Markttiefe (Börsengänge) werden über `depthNotional` automatisch mitbegrenzt.
- Der Zeitraffer der Balance-Simulation (2-s-Kerzen) misst diese Mikrostruktur nur grob. Für Kurswellen ist das
  Skript mit echtem Takt maßgeblich.

## 9. Erdgas (GAS)

### Modell

`GAS` („Erdgas (1 MWh)“, Rohstoff, Startpreis 35 €, Ziel-Vol 60 %, `pullDays` 2, `misSd` 0,05) hat einen eigenen
Preistreiber in `assets.js`:

- **Saison:** Aufschlag `0,14 · cos(2π(Phase − 0,04))` im Logarithmus. Höchststand ist Mitte Januar, Tiefststand
  Mitte Juli. In Echtzeit und Hybrid kommt die Phase aus dem Kalenderdatum in der Spiel-Zeitzone (`calendarPhase`),
  der Monat ist exakt `floor(Phase · 12)`. Im Turbo-Modus kommt sie aus dem Spieltag: `daysPerYear` Handelstage sind
  ein Spieljahr, Spieltag 1 liegt Anfang April.
- **Gasspeicher:** Der Füllstand ist der übliche Füllstand je Jahreszeit plus eine Abweichung `gap`. Üblich sind
  ≈ 34 % im April (Tief) und ≈ 90 % im Oktober (Hoch).
  - Die Abweichung folgt einem Ornstein-Uhlenbeck-Prozess mit einer Halbwertszeit von ¼ Spieljahr.
  - Ein Speicher unter dem Üblichen treibt den Preis (`−1,2 · gap`).
  - Dieser Effekt ist mit der Nähe zum Winter gewichtet und im Sommer fast 0.
- **Kopplung:** 20 % der Öl-Abweichung vom Basispreis, 5 % der Konjunkturlücke.
- **Ereignisse:**
  - Sechs erfundene Gasmarkt-Ereignisse, im Mittel drei je Spieljahr: Kältewelle, milder Winter, Leitungswartung,
    LNG-Terminal, Lieferdrohung, Verträge verlängert.
  - Dazu alle `macroEveryDays` ein Speicherbericht der Netzagentur.
- **Gesetze:**
  - Die Gaspreisbremse halbiert die Weitergabe teurer Gaspreise an Inflation und Haushalte.
  - Die Speicherpflicht hebt das Ziel des Speichers um 4 Punkte, verkürzt die Rückkehr und dämpft negative
    Speicherschocks um 40 %.

Nach außen wirkt nur die Abweichung **ohne** Saison (`ext.gas`). Das betrifft Inflation, BIP, Branchen und Stimmung.
Ein normaler Winter verschiebt also weder die Inflation noch die Aktien.

Teures Gas wirkt so:

- Inflation `+0,8 · gas`, BIP-Druck `−0,4 · gas`
- Energie profitiert, Industrie, Konsum und Auto leiden.
- Die Bevölkerung wird über „Heizkosten“ unzufriedener, vor allem Rentner und Landbevölkerung.

### Messung (`npm run balance -- --quick`, vorher → nachher)

| Kennzahl | vorher | nachher |
|---|---|---|
| Inflation max.: normal / Zinswende / Energiekrise | 2,5 / 4,7 / 4,0 | 2,4 / 4,7 / 4,0 |
| Index Saison Ø normal | +1,6 % | +3,9 % |
| Index Langlauf 4 × normal (≈ 12 Spieljahre) | +181 / +53 / +93 / +115 % | +103 / +103 / +141 / +40 % |
| Energiekrise: Index / Energie | +1,7 / +22,5 % | +1,1 / +15,8 % |
| Rezession: Index / max. Rückgang | −3,5 % / 10,0 % | −4,7 % / 10,2 % |
| Schuldenkrise: Rating / Krisentage | BBB / 66 % | BBB / 66 % |
| Ist-Vol GAS (Zeitraffer / Langlauf) | – | 82 % / 92 % (Ziel 60 %) |
| Ist-Vol OEL zum Vergleich (Ziel 34 %) | 89 % | 80 % |

Die Unterschiede bei Index und Szenarien liegen im Rauschen, denn mit dem neuen Instrument verbrauchen die Läufe
andere Zufallszahlen. Die Ist-Vol von GAS liegt bei ≈ 1,4 × Ziel und damit im gewollten Rahmen (OEL ≈ 2,4 ×).

Saisonkurve (Abschnitt 4d des Berichts, 14 Langläufe):

| Monat | Jan | Feb | Mär | Apr | Mai | Jun | Jul | Aug | Sep | Okt | Nov | Dez |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Kurs ggü. Jahresmittel | +12 % | +11 % | +11 % | +4 % | −4 % | −9 % | −9 % | −10 % | −8 % | −5 % | +3 % | +11 % |
| Speicher Ø | 67 % | 52 % | 41 % | 37 % | 41 % | 51 % | 66 % | 80 % | 89 % | 93 % | 90 % | 80 % |

Schlagzeilen:

- „Gasspeicher leeren sich schneller als erwartet“: GAS +3,8 %, OEL +0,4 %, HLIO +0,8 %, STHL −0,4 %
- „LNG-Lieferungen steigen deutlich“: GAS −3,7 %

Gasmeldungen bewegen WiboCoin nicht.

### Restrisiken

- **Vorhersehbare Saison:** Ein neues Spiel beginnt im April. GAS fällt dann in der ersten Saison im Mittel um rund
  10 %; mit Zufall liegt der Saison-Ø im Zeitraffer bei −19 %.
  - Wer das weiß, kann GAS im Frühjahr leer verkaufen und im Herbst kaufen.
  - Bei 80 % Vol ist das Verhältnis von Ertrag zu Risiko je Saison aber klein (≈ 0,3).
- **Volatilitätsunterbrechungen:** Je Saison stiegen sie von 52 auf 62. Ein Teil davon kommt von GAS.
- **Strompreis:** `strompreis` zählt jetzt zum Thema Gas statt Öl.

## 10. Bilanz, Rating, Gewinnserien, Branchenausblick und Unternehmensanleihen

### Modell

- **Bilanz** (`credit.js`, `fund.bs`): Eigenkapital, Finanzschulden, Kasse, Nettoschulden, EBITDA (TTM), Zinssatz.
  Startwerte aus Gewinn, Eigenkapitalrendite und einem Branchenprofil (Software kaum verschuldet, Versorger/Bau/Handel
  2,5–4× EBITDA, Banken über die Eigenkapitalquote). Fortschreibung je Quartal: Eigenkapital + Gewinn − Dividende,
  Nettoschulden laufen mit 14 % je Quartal zur Zielverschuldung, Verluste verbrennen Kasse, der Zinssatz refinanziert sich
  mit 8 % je Quartal zum Marktzins (5-J.-Rendite + Aufschlag). Kapitalerhöhung, Rückkauf, Sonderdividende und Übernahme
  (auf Kredit, EBITDA des Ziels zählt mit) verändern die Bilanz. Ausschüttungen sind durch `payoutCapacity` begrenzt
  (Hochzins: keine; sonst gut die Hälfte des Jahresgewinns plus Spielraum, abzüglich der Ausschüttungen der letzten 12 Monate).
- **Innerer Wert** (`fundamentals.js`): `Kern × Buchwertanker × exp(Serie − Ratingabschlag)`.
  - Zinsempfindlichkeit: hoch verschuldete Firmen verlieren je Pp. Leitzins zusätzlich Gewinn (`levRateEps`, max. −8 %).
  - Rezessionen treffen verschuldete Firmen stärker (`recessionLev`, Faktor 0,6–1,6).
  - Buchwertanker: Gewicht 12 % (Banken 25 %) auf die Abweichung des KBV von seinem gleitenden üblichen Niveau, ±50 % gekappt.
  - Ratingabschlag nur relativ zur Startnote; Investment Grade fast null, darunter steigend (BB+ 1,5 %, B 7 %, CCC 17 %).
- **Rating** (`ratings.js`, `credit.js`): stetige Note aus Verschuldungsgrad, Zinsdeckung, Gewinnstabilität (Vol,
  Streuung der Überraschungen), Verlusten, Größe, Konjunkturbeta und Profil. Überprüfung mit den Quartalszahlen und nach
  Kapitalmaßnahmen; die Agentur glättet (halb neu, halb alt), ändert erst ab einer vollen Stufe Abstand, höchstens 3 Stufen,
  und nie mehr als eine Stufe besser als der Staat. Ausfallchance je Überprüfung erst ab CCC+ (2 % … 30 % bei C).
- **Unternehmensanleihen**: 7 Stück (NVLT5, RHBK5, HLIO10, VOLT5, BAUW6; RADL4 und GRNH5 klar Hochzins, BAUW6 mit BB+ knapp darunter). Rendite =
  Staatsrendite der Laufzeit + Aufschlag nach Note (35 Bp. AAA … 600 Bp. B), in schlechter Stimmung/Konjunktur bis
  1,7× breiter. Stückzinsen und Kupons wie WIB2/WIB10; Market Maker weiten den Spread mit dem Aufschlag.
- **Ausfall**: Anleihen zum Restwert 20–50 % (nach Vermögensdeckung) für alle Depots abgerechnet, Orders gelöscht;
  Schuldenschnitt, Gläubiger erhalten 92 % der Aktien, neue Note B+…B−, neue Anleihe zum Marktkupon.
- **Gewinnserie**: ab 3 Quartalen (Gewinn über Vorjahresquartal oder über Konsens) 0,8 % Aufgeld je Quartal, max. 5 %.
  Reißt die Serie: Aufgeld weg plus Abschlag `1 % + 0,4 % × Länge` (max. 5 %), Halbwertszeit 1,5 Quartale.
- **Branchenausblick** (`outlook.js`): Konjunktur (zur Hälfte, weil sie schon in den Gewinnen steckt), Inflation,
  Zinsnachfrage (`RATE_DEMAND`, Bau/Versorger/Auto am stärksten) und geglättete Branchenstimmung, je 1 % Wert pro Pp.,
  höchstens ±4 %. Öl, Gas, Dollar und Politik werden nur angezeigt (sie stecken schon in den Gewinnschätzungen).

### Messung (`npm run balance -- --quick`, vorher → nachher)

| Kennzahl | vorher | nachher |
|---|---|---|
| Zeitraffer normal: Index Saison Ø / max. Rückgang | +2,1 % / 4,2 % | +2,5 % / 4,9 % |
| Zeitraffer: Index-Tages-SD | 1,21 % | 1,33 % |
| Zeitraffer: Ist-Vol / Ziel-Vol Aktien | 1,63 | 1,59 |
| Zeitraffer: \|Kurs/innerer Wert\| Aktien | 6,2 % | 6,5 % |
| Langlauf normal (4 × ≈ 12 Spieljahre): Index | +133 / +165 / +165 / +130 % | +223 / +80 / +138 / +309 % |
| Langlauf normal: Index p. a. Ø | 7,9 % | 8,9 % |
| Langlauf Schuldenkrise (2 × ≈ 6 Spieljahre) | +18 / +75 % | +55 / +2 % |
| Langlauf: \|Kurs/innerer Wert\| Aktien | 9,1 % | 9,0 % |
| Szenario Zinswende: Index / max. DD | −1,0 % / 6,1 % | +1,7 % / 5,8 % |
| Szenario KI-Blase | +4,1 % / 7,0 % | +4,7 % / 5,8 % |
| Szenario Energiekrise | −2,3 % / 6,4 % | −1,9 % / 5,9 % |
| Szenario Rezession | −3,6 % / 9,8 % | −5,9 % / 13,0 % |
| Szenario Schuldenkrise | −1,1 % / 6,0 % | −0,5 % / 4,9 % |
| Volatilitätsunterbrechungen je Saison | 57,4 | 56,6 |

Neue Kennzahlen (Abschnitt 4e, 14 Läufe ≈ 61 Spieljahre):

- Ratingänderungen je Spieljahr: 3,6 hoch, 4,4 runter. Notenwanderung je Firma und Langlauf |Δ| Ø 0,37 Stufen, max. 4.
  Investment Grade 18 → 18 Firmen.
- Ausfälle: 0 in 61 Spieljahren (Ziel < 1 je Spieljahr). Der Ablauf ist per Test abgesichert.
- Gewinnserien: 90 %-Quantil 6 Quartale, längste Ø 14 (Einzelfall 48), 14 gerissene Serien je Spieljahr.
- Branchenausblick eingepreist: 5 %–95 % −0,6 … +0,5 Pp. → Wertwirkung meist unter ±1 %.
- KBV Median 1,8 (10 %–90 % 0,8 … 6,9).
- Unternehmensanleihen: Ist-Vol 7–11 % (Investment Grade), 15–20 % (Hochzins BAUW6, RADL4, GRNH5), Spread 17–23 Bp., Hochzins 35–64 Bp.

Die Rezession fällt tiefer aus. Eine Zerlegung mit einzeln abgeschalteten Bausteinen (je 8 Saisons) zeigt: Mit allen
neuen Bausteinen aus liegt die Rezession bei −7,2 %; der Unterschied zu „vorher“ ist also überwiegend Zufall (die Läufe
verbrauchen andere Zufallszahlen, Streuung je Saison ±3–4 %). Gewollt ist der Beitrag von `recessionLev`
(rund 1,5 Pp. tiefer: verschuldete Firmen leiden in der Rezession stärker). Der Ausblick zählte die Konjunktur zunächst
voll und verdoppelte damit den Rezessionseffekt; er rechnet sie jetzt nur zur Hälfte.

### Restrisiken

- Leichte Abwärtsdrift der Noten (4,4 runter gegenüber 3,6 hoch je Spieljahr, Ø +0,17 Stufen je Firma und Langlauf).
- Sehr lange Serien über Konsens (Analysten unterschätzen leicht: mittlere Überraschung +0,5 %); das Aufgeld ist bei
  5 % gedeckelt.
- Ausfälle kommen in normalen Läufen praktisch nicht vor; in harten Szenarien (Rezession + Zinswende über Jahre)
  sind sie möglich, aber selten.

## 11. Wirkungsbudget für echte Nachrichten

### Ausgangslage

Bisher kamen echte Meldungen aus drei Feeds. Der Feed-Katalog (`server/src/feeds.js`, 31 Feeds, 10 empfohlen) bringt
leicht fünfmal so viele Meldungen, und große Geschichten (Zinsentscheid, Opec, Zölle) erscheinen dann in fast jeder Quelle.
Die bisherige Erkennung von Folgemeldungen (Fingerabdruck, Ähnlichkeit ≥ 0,45) erkannte unterschiedlich formulierte
Schlagzeilen derselben Geschichte meist nicht. Mehr Quellen hätten also schlicht mehr Kursausschläge bedeutet.

### Änderungen (`server/src/newsbudget.js`, `game.addNews`, `economy.newsImpact`)

1. **Geschichten bündeln** (12 h Gedächtnis): Erkennungswörter der Schlagzeile mit Synonymen („Fed“ = „US-Notenbank“,
   „Leitzins“ = „Zinsen“, „Opec+“ = „Ölkartell“) und Akteuren (Fed, EZB, USA, China, Opec …), dazu Themen mit Richtung,
   Hauptthema, Börsenstimmung und Gegensatzwörter. Gleich ist eine Geschichte bei fast gleichem Wortlaut, oder bei gleichem
   Hauptthema in gleicher Richtung mit gemeinsamem Akteur oder Gegenstand. Nie gleich: Gegenrichtung auf einem gemeinsamen
   Thema („Fed senkt“ gegen „Fed erhöht“), entgegengesetzte Stimmung oder verschiedene Akteure (Fed gegen EZB).
2. **Echo**: Die erste Meldung wirkt voll, die k-te Folgemeldung mit 0,3 · 0,6^(k−1). 20 Wiederholungen ergeben zusammen
   höchstens 1,75 Meldungen.
3. **Sättigendes Budget** je Kanal (Börsenstimmung, Thema, Branche) und Vorzeichen über 6 h: bis zur Kniestelle voll,
   darüber gegen eine Obergrenze (Stimmung 1,6/3,2, Thema 1,2/2,4, Branche 1,0/2,0 Meldungseinheiten). Die Gegenrichtung hat
   ihr eigenes Budget, eine Gegenmeldung wird also nicht gedämpft.
4. **Gewicht der Quelle** (0,5–1, eigene Feeds 0,6) skaliert die Wirkung. Allgemeine Nachrichtenfeeds zählen weniger
   als Wirtschaftsredaktionen.
5. Simulierte Meldungen und Ereignisse sind nicht betroffen. Abschaltbar ist das Ganze über Einstellungen → Markt →
   „Wirkungsbudget“ oder `NEWS_BUDGET=off`. Das Budget lebt nur im Speicher; nach einem Neustart beginnt es leer.

### Messung

`node scripts/newsload.mjs --tage 5 --seeds 2`: Das Spiel läuft im Hybridmodus mit künstlicher Uhr über 5 Kalendertage.
Dazu kommt eine selbst geschriebene Nachrichtenlage (`scripts/newsstories.mjs`: 24 Geschichten mit je 4–5 Formulierungen
plus Rauschen) über 15 Quellen mit unterschiedlicher Abdeckung und Verzögerung. „3 Quellen“ sind dieselbe Lage, nur aus
den ersten drei Quellen.

| Konfiguration | Meldungen | Folgemeld. | Impuls Index | Impuls Öl/Gas/Gold/Anleihe | Index Tagesspanne | Index \|Δ\| Tag |
|---|---:|---:|---:|---:|---:|---:|
| ohne echte Meldungen | 0 | 0 | 0,00 % | 0,00 % | 1,89 % | 1,09 % |
| 3 Quellen, ohne Budget (bisher) | 30 | 4 | 5,63 % | 29,28 % | 1,95 % | 1,24 % |
| 15 Quellen, ohne Budget | 203 | 113 | 22,55 % | 101,52 % | 2,39 % | 2,34 % |
| 3 Quellen, mit Budget | 30 | 8 | 5,13 % | 27,18 % | 1,55 % | 1,36 % |
| 15 Quellen, mit Budget | 203 | 170 | 9,82 % | 36,84 % | 1,82 % | 0,72 % |

Impuls = Summe der Sprünge des fairen Werts durch echte Meldungen.

- Ohne Budget: 15 Quellen bringen den **4,0-fachen** Index-Impuls (Anlagen 3,5-fach) von 3 Quellen, und die Tagesspanne
  steigt von 1,95 % auf 2,39 %.
- Mit Budget: nur noch **1,9-fach** (Anlagen 1,4-fach). Die Tagesspanne liegt mit 1,82 % auf dem Niveau ohne echte
  Meldungen. Mehr Quellen erzeugen keine zusätzliche Volatilität.
- 3 Quellen behalten mit Budget 91 % ihrer bisherigen Wirkung. Die bessere Bündelung erkennt etwas mehr Folgemeldungen.
- Den Großteil erledigt die Bündelung. Das sättigende Budget greift erst bei dichter Nachrichtenlage zu einem Thema
  (Ø Dämpfung 99 %); es ist eine Notbremse für Tage mit Großereignissen.
- Spannen und |Δ| schwanken bei 2 Seeds × 5 Tagen um etwa ±0,3 Pp. Aussagekräftig ist vor allem der Impuls.

Abgesichert durch Tests (`src/newsbudget.test.js`):
- Bündelung: 80 % der Formulierungspaare derselben Geschichte erkannt, 0 Gegengeschichten zusammengelegt,
  < 1 % fremde Geschichten zusammengelegt.
- Dieselbe Geschichte aus 15 Quellen wirkt 1,6-mal so stark wie aus einer.
- 15 gegenüber 3 Quellen: 1,7-fach mit Budget statt 3,9-fach ohne.

### Regelwerk Weltgeschehen

Neu erkannt werden Notenbanken weltweit, Exportkontrollen, Sanktionen, Zollpausen, Opec-Förderung und Embargos,
Lieferketten (neues Thema „Lieferketten“: Containerstau, Chipmangel, Suezkanal, Hafenstreik), Cyberangriffe, Putsch,
Staatspleite, Wahlen, Regierungskrisen, Pandemie, Lockdown, Unwetter und Erdbeben sowie Agrar- und Metallpreise.
Falsche Freunde wie „Zollstock“, „Weizenbier“, „Kartoffelchip“ und „Hafenfest“ werden ausgeschlossen, Verneinungen und
Auflösungen gedreht („Lieferengpässe lösen sich auf“, „USA setzen Zölle aus“). Tests in `src/newsworld.test.js`:
41/41 Treffer, 15/15 Nicht-Treffer.

### Gesamt-Balancing (`npm run balance -- --quick`)

Das Balancing nutzt nur simulierte Meldungen. Sie berührt das Budget nicht; geändert hat sich für sie nur das Regelwerk
(5 von 32 Vorlagen werden anders ausgewertet, alle richtiger). Die Unterschiede liegen im Rahmen der Zufallsstreuung.

| Kennzahl | vorher | nachher |
|---|---:|---:|
| Index Saisonrendite Ø | +2,5 % | +2,1 % |
| Index Tages-SD | 1,33 % | 1,33 % |
| Index größter Tag | 4,0 % | 3,8 % |
| max. Rückgang Ø | 4,9 % | 5,4 % |
| Volatilitätsunterbrechungen je Saison | 56,6 | 62,0 |
| Szenario Zinswende: Index / max. DD | +1,7 % / 5,8 % | +1,6 % / 5,9 % |
| Szenario KI-Blase | +4,7 % / 5,8 % | +5,4 % / 6,5 % |
| Szenario Energiekrise | −1,9 % / 5,9 % | −0,3 % / 4,4 % |
| Szenario Rezession | −5,9 % / 13,0 % | −5,8 % / 12,3 % |
| Szenario Schuldenkrise | −0,5 % / 4,9 % | +2,1 % / 4,0 % |

### Restrisiken

- Die Feed-Adressen sind nicht bestätigt: In der Entwicklungsumgebung ist das Netz zu Nachrichtenseiten gesperrt.
  Erst „Feeds prüfen“ auf dem Spielserver zeigt, welche Adressen liefern. Nicht erreichbare Feeds stören nicht, sie
  werden nur übersprungen und im Admin-Menü markiert.
- Die Bündelung arbeitet mit Wortlisten. Bei völlig anders formulierten Schlagzeilen ohne gemeinsamen Akteur oder
  Gegenstand wirkt eine Geschichte doppelt, das Budget fängt das aber ab.
- Der Anteil erkannter Meldungen echter Feeds ist unbekannt. Sinnvoll ist, nach der ersten Prüfung auf dem Server die
  Beispiel-Schlagzeilen durchzusehen.
- „Feeds prüfen“ lässt den Server beliebige Adressen abrufen. Das ist nur für Admins erlaubt, eine Prüfung läuft zur
  Zeit, höchstens 60 Adressen, Ergebnis 2 Minuten zwischengespeichert.

## 12. Aktienuniversum mit 60 Werten, Segmenten und neuen Indizes (Version 0.25)

### Was sich ändert

- **60 Aktien statt 23** in drei Segmenten: die zehn Werte des WIBO-10 (Leitindex, unverändert), 20 Mid Caps
  (11 bisherige + 9 neue) und 30 Small Caps (RADL, BIOV + 28 neue). Alle neuen Firmen sind frei erfunden.
- **Sieben neue Branchen:** Immobilien, Versorger, Telekommunikation, Logistik & Transport, Medien & Unterhaltung,
  Chemie & Rohstoffe, Gesundheit. Jede hat eigene Konjunktur-, Zins-, Öl-/Gas- und Dollarempfindlichkeit und ist in
  Nachrichtenanalyse, Simulationsmeldungen, Politik (8 neue Gesetzesvorlagen, Ministerien), Bevölkerung (Jobs,
  Gesetzesgruppen), Rivalen, Branchenausblick, Lieferketten und Übernahme-Nachbarbranchen hinterlegt.
- **Liquidität (`liq`)**: Small Caps 0,45–0,6, Mid Caps 0,8–0,95, Rest 1. Der Market Maker quotiert mit
  `Spanne / √liq` und `Tiefe × liq`, Auktionsleiter und institutionelle Aufträge schrumpfen mit `liq`, der Market Impact
  rechnet mit `2e5 € × liq` Mindesttiefe, der Abendhandel ebenso. Ergebnis: Small Caps haben etwa 1,5- bis 3-mal so
  breite Spannen wie Standardwerte und dünnere Bücher; ihre Ziel-Volatilität liegt meist bei 30–55 %.
- **Indizes:** WIBO-Mid (Mid Caps, Kappung 10 %), WIBO-Small (Small Caps, 10 %), WIBO-All-Share (alle, 8 %), jeweils
  nach Börsenwert gewichtet und verkettet (feste Stückzahlen je Wert zwischen zwei Überprüfungen). Überprüfung zum
  Handelsschluss jedes Quartals; Mid-Puffer 15 %, damit Werte an der Grenze nicht jedes Quartal wechseln.
  Der WIBO-10 und alle Hebelprodukte bleiben unverändert (keine Derivate auf Mid/Small Caps).
- Unternehmensanleihen: zwei neue (WOHN7, WBTK8).

### Messung: Taktdauer (scripts/tickbench.mjs, 1 Kalendertag Hybridzeit, Seed 1)

Gleicher Rechner, Läufe abwechselnd, parallel zu einer laufenden Balancing-Simulation (absolute Werte daher etwas
höher als im Leerlauf; der Raspberry Pi ist etwa 4- bis 5-mal langsamer).

| | vorher (23 Aktien, 37 Instrumente) | nachher (60 Aktien, 76 Instrumente) | nachher + Optimierung |
|---|---|---|---|
| Takt im Handel Ø / Median / p99 | 1,52 / 0,87 / 14,7 ms | 2,66 / 1,40 / 30,8 ms | 2,05 / 1,05 / 30,1 ms |
| Takt außerhalb der Handelszeit Ø | 2,93 ms | 5,53 ms | 5,13 ms |
| Marktdaten bauen + JSON Ø | 1,76 ms | 2,28 ms | 0,75 ms |
| Größe der Marktnachricht je Takt | 31 KB | 41 KB | 41 KB |
| CPU gesamt für den Tag | 60,5 s | 92,8 s | 53,7 s |

Optimierungen: (1) `calendarPhase()` (Jahreszeit für Erdgas) legte bei jedem Aufruf ein neues
`Intl.DateTimeFormat` an und kostete rund ein Viertel der Rechenzeit – jetzt zwischengespeichert (Formatierer je
Zeitzone, Ergebnis je Stunde). (2) Rendite-Newton für Anleihen bricht nach Konvergenz ab. (3) Die Marktnachricht
schickt die nie genutzte Liste `trades` nicht mehr mit (≈ 20 KB je Takt) und rundet Kennzahlen (Änderung, Vola,
KGV …) auf sinnvolle Stellen. Ohne diese Maßnahmen wäre die Nachricht ~61 KB groß.
Der p99-Wert stammt von den Takten, in denen der Spielstand (Metadaten mit Kerzen je Instrument) geschrieben wird
(alle 60 s); er wächst mit der Zahl der Instrumente. Ein Aufteilen der Metadaten (nur geänderte Teile schreiben)
wäre die nächste Stellschraube, falls es auf dem Pi eng wird.

### Messung: Balancing (`npm run balance -- --quick`, 68 Läufe)

| | vorher | nachher |
|---|---|---|
| WIBO-10 Saisonrendite Ø (Spanne) | +2,1 % (−7,8 … +7,1 %) | +2,9 % (−4,7 … +8,6 %) |
| WIBO-10 Tages-SD / größter Tag | 1,33 % / 3,8 % | 1,22 % / 3,5 % |
| WIBO-10 max. Rückgang Ø | 5,4 % | 3,5 % |
| Leitzins Ende / Inflation / BIP | 2,78 % / 2,2–2,7 % / 0,8–1,7 % | 2,81 % / 2,0–2,8 % / 0,6–1,8 % |
| Kaufen & Halten (Index) Ø / Median | +6,6 % / +4,5 % | +6,6 % / +6,4 % |
| Trendfolger (Top 3) Ø | −6,5 % | −9,7 % |
| Nachrichtenhändler (nach Requote) Ø | −17,3 % | −21,4 % |
| Volatilitätsunterbrechungen je Saison (je Aktie) | 62 (2,7) | 87 (1,5) |
| Ratingänderungen je Spieljahr hoch / runter, Ausfälle | 4,1 / 5,0, 0 | 4,3 / 7,3, 0 |
| Spanne Standardwerte / Small Caps | 14–29 bp | 14–20 bp / 18–64 bp (Median ≈ 28 bp) |
| Dauer des Laufs | 21 min | 41 min |

Befund: Der Gesamtmarkt verhält sich wie vorher (Index-Tagesvola und Saisonrendite im Rahmen der Streuung zwischen
den Seeds, Makro unverändert). Breitere Auswahl macht Trendfolgen und Nachrichtenhandel über viele Werte etwas
teurer (mehr Spanne in Small Caps), Kaufen & Halten bleibt gleich. Small Caps sind wie gewünscht schwankungsfreudiger
und teurer im Handel (ZLPF, NRLN, WLLE, ABST mit 40–64 bp). Mehr Herabstufungen kommen von der größeren Zahl
verschuldeter Firmen (Immobilien, Versorger, Telekom); Ausfälle gab es keine.

## 13. Abgeltungsteuer, ETFs und Meldeschwellen

**Steuer** (`src/tax.js`, Rechenregeln `public/js/taxcalc.js`): 25 % plus Soli = 26,375 % auf realisierte Gewinne,
Dividenden, Kupons, ETF-Ausschüttungen und Hebelprodukte, einbehalten bei der Realisierung. Zwei Töpfe (Aktien nur mit
Aktien; allgemein mit allem), Sparerpauschbetrag 1.000 € je Saison (`taxAllowance`), ETF-Teilfreistellung 30 %. Die
geschuldete Steuer ist eine Funktion der Jahressummen, gebucht wird nur der Unterschied zum Gezahlten – spätere Verluste
erstatten automatisch. Leerverkauf: Gewinn bei Eindeckung (Aktientopf). Die Rangliste rechnet ohne Sonderlogik nach
Steuer, weil die Steuer vom Bargeld abgeht; die latente Steuer ist nur eine Anzeige.
- Standard **an** (`TAX=off` schaltet ab): realistischer und lehrreicher (Verlustverrechnung, Haltedauer egal, Freibetrag).
  Einschalten gilt erst ab der nächsten Saison (laufende Saison bleibt fair); ein frischer Server bzw. eine neu
  aufgesetzte Börse ohne Trades übernimmt die Einstellung sofort; Ausschalten wirkt sofort.
- Battle-Depots steuerfrei (kurzes Duell, gleiche Regeln für beide). Clan-Fonds intern steuerfrei, der Anleger versteuert
  bei Rückgabe/Auflösung den Gewinn je Anteil (Anteilswert minus durchschnittlicher Einstand).
- Wirkung auf die Rangliste (rechnerisch): Gewinner geben gut ein Viertel ihres realisierten Gewinns über 1.000 € ab,
  Verlierer nichts; die Abstände an der Spitze werden kleiner. Nicht verkaufte Gewinne bleiben bis Saisonende unversteuert
  (wie im echten Leben ein Stundungsvorteil) – die latente Steuer wird bewusst nicht abgezogen.

**ETFs** (`src/etf.js`): 8 Fonds des fiktiven Anbieters WiboInvest auf WIBO-10, WIBO-Mid, WIBO-Small, WIBO-All-Share
und vier Branchenkörbe (TER 0,10–0,45 %), ausschüttend (quartalsweise). Ein ETF ist ein normales Orderbuch-Instrument
(Market Maker, Arbitrage, Auktionen, Abendhandel, Charts, Depot laufen mit); der innere Wert ist exakt der NAV ohne Rauschen,
deshalb quotieren die Bots eng darum (im Test Abweichung < 0,6 %, Spanne < 1 %). NAV = Σ Stücke × Kurs + gesammelte
Dividenden; Index-ETFs gleichen den Korb täglich an den Index an (NAV bleibt dabei gleich), Branchen-ETFs vierteljährlich
mit 25 %-Kappung. TER wird täglich anteilig vom Korb abgezogen. Kosten: O(Korbgröße) je NAV-Abfrage, nur einmal je Takt
im Preisschritt.

**Meldeschwellen und Pflichtangebot** (`src/holdings.js`): 3/5/10/15/20/25/30/50/75 %, nur Long, geprüft nur nach
Ausführungen (gesammelt je Takt). Zurechnung je Person: Hauptdepot + Battle-Depot + selbst verwalteter Clan-Fonds;
einfache Clan-Mitglieder werden nicht zusammengerechnet. Ab 30 % Pflichtangebot zum Mindestpreis max(höchster eigener
Kaufpreis ~6 Monate, VWAP ~3 Monate). Exploit-Schutz: Bestätigung + Finanzierungsprüfung vor der Order, Reservierung
des Gegenwerts aller übrigen Spieleraktien im Hauptdepot, anteilige Zuteilung bei Geldmangel, keine Wirkung auf den
inneren Wert (kein Hochschreiben des eigenen Pakets). Angedient werden nur Spieleraktien; der computergesteuerte
Streubesitz bleibt investiert.

Befund mit 100.000 € Startkapital: Die kleinste Aktie (KRFT) hat ≈ 680 Mio. € Börsenwert, 3 % ≈ 20 Mio. € – das
Zweihundertfache des Startkapitals. Mit Standardwerten sind Schwellen praktisch unerreichbar; sie werden erst mit sehr
hohem Startkapital (Admin, bis 100 Mio. €), großen Clan-Fonds oder abgestürzten Kursen relevant. Eine zusätzliche
Bremse ist deshalb nicht nötig; die Funktion ist eher Bühne für Ausnahmespieler und Admin-Szenarien.

Taktkosten (`scripts/tickbench.mjs`, hybrid, 2 Tage, Seed 1): vorher (Stand 0.25.x, 76 Instrumente) Ø 1,99 ms im Handel
(p99 29,1), 4,37 ms außerhalb, Marktdaten 0,72 ms / 41 KB; nachher (auf 0.26.0, 84 Instrumente) Ø 2,17 ms (p99 31,6),
4,95 ms außerhalb, 0,79 ms / 45 KB. Der Zuwachs entspricht etwa den 8 zusätzlichen Orderbüchern.

## 14. Langfrist-Balancing über mehrere Spieljahre (2026-12-04, Stand 0.45.0)

### Methode

Neues Werkzeug `server/scripts/balance-years.mjs` (`node scripts/balance-years.mjs --years 3 --seeds 8`): hybride
Wirtschaft (Spieljahr 84 Handelstage, Quartal 21, Saison 20 Handelstage) mit Zeitraffer-Uhr (Handelstag = 60 s, wie
`balance.mjs --only fast`), simulierte Meldungen, 8 Rivalen ohne Sprachmodell und **alle Konzernereignisse mit den
Standardwerten des Servers** (Börsengänge, Insolvenz/Abwicklung, Squeeze-out, Split/Zusammenlegung, Abspaltung,
Fusion, Übernahme, Kapitalmaßnahmen, Hauptversammlungen, Ratings). 8 Seeds × 3 Spieljahre = 24 Spieljahre je Messung.
Spielerstrategien werden rechnerisch auf Eröffnungs-/Schlusskursen bewertet (Kosten: gemessene halbe Spanne + 0,05 %
Gebühr je Seite; Turbo 5×: Knock-out bei −20 % Tagestief, Finanzierung Leitzins + 2 %). Aktienrenditen sind
dividenden- und splitbereinigt, der WIBO-10 ist ein Kursindex (ohne Dividenden; Rivalen bekommen Dividenden, ihr
Vorsprung vor dem Index ist deshalb um etwa 0,5–1 Punkt je Saison zu hoch ausgewiesen).

### Befund vorher

1. **Zahl gelisteter Aktien läuft an die Höchstzahl.** Börsengänge kamen auch am Ziel (60) alle ~6 Handelstage
   (≈ 13 im ersten Spieljahr); nach ~1 Spieljahr standen alle Läufe bei 70–73 (Höchstzahl 72 + Abspaltungen).
   Rückzüge (≈ 2 je Jahr) konnten das nie ausgleichen; das Ziel wirkte nur nach unten.
2. **Aktienrückkäufe ständig:** ≈ 51 je Spieljahr (eine Meldung jeden zweiten Handelstag). Den Großteil lieferten
   Hauptversammlungen (Tagesordnungspunkt Rückkauf mit 55 %, bei Annahme sofort ausgeführt). Rückkäufe erhöhen die
   Nettoschulden und tragen zur Herabstufungswelle bei (siehe Restrisiken).
3. **Analystenziel als Orakel des inneren Werts:** Die Kursziele wurden jeden Handelstag frisch aus `fv` berechnet
   (Median aus 8 Häusern, Rauschen ≈ 3 %). „Kaufen, was mehr als 15 % unter dem Kursziel liegt“ schlug den Index fast
   risikolos: Rivale Viktor Value +6,2 % je Saison gegenüber dem Index (SD 5 %), Stefan Strippe (fällt ohne
   Politiksignal auf dieselbe Logik zurück) +5,4 %. Die Kursziele sieht auch jeder Spieler – das war die einzige
   dominante Strategie im Spiel.

### Änderungen

| Stelle | vorher | nachher |
|---|---|---|
| `settings.ipoEveryDays` | 6 | 20 |
| `ipo.everyDays()` über dem Ziel | Grundabstand | Grundabstand × (1 + Überhang)²; Ziel 0 = fester Abstand |
| `agm.js`: Rückkauf auf der Tagesordnung | 55 % | 30 % |
| `corporate.js`: spontaner Rückkauf je Quartal (nach guten Zahlen / sonst) | 15 % / 4 % | 8 % / 2 % |
| `economy.js`: Analysten revidieren | jeden Tag, aus `fv` | im Mittel alle 5 Handelstage (`ANALYST_REVISE_DAYS`), Anker `fv^0,35 · Kurs^0,65` (`ANALYST_FV_WEIGHT`) |

### Messung vorher → nachher (8 Seeds × 3 Spieljahre)

| Kennzahl | vorher | nachher |
|---|---|---|
| WIBO-10 Jahresrendite Ø (Spanne) | +6,1 % (−10,5 … +25,0 %) | +6,7 % (−9,8 … +31,1 %) |
| WIBO-10 Jahresvola (×√84) / Tages-SD | 12,9 % / 1,40 % | 13,3 % / 1,45 % |
| Einzelaktien Jahresrendite p10 / Median / p90 | −20 % / +5 % / +39 % | −22 % / +4 % / +34 % |
| Einzelaktien Jahresvola Median (p90) | 29–31 % (39–45 %) | 29–32 % (39–45 %) |
| Aktienjahre < −50 % / > +100 % | 1 / 3 von 1.618 | 2 / 3 von 1.443 |
| Pfade < 0,2× bzw. > 5× Start | 0 / 0 | 0 / 1 |
| Pennystocks < 5 € (Ø gleichzeitig) / < 1 € | 0–1 / 0 | 0–1,3 / 0 |
| Kurse über der Split-Schwelle 400 € (Ø) | 0 | 0–0,1 |
| Gelistete Aktien nach 1 / 2 / 3 Jahren | 70–73 / 71–73 / 71–72 | 61–63 / 61–65 / 61–65 |
| Börsengänge je Jahr | 5,9 (13 im 1. Jahr, dann 1–5) | 2,9 (1–4) |
| Rückzüge je Jahr (Fusion / Squeeze-out / Insolvenz) | 1,9 (1,5 / 0,5 / 0) | 2,0 (1,4 / 0,6 / 0) |
| Abspaltungen / Fusionen vollzogen je Jahr | 0,5 / 1,5 | 2,0 / 1,4 |
| Übernahmeangebote (davon vollzogen) | 2,6 (1,7) | 3,0 (2,1) |
| Splits / Zusammenlegungen je Jahr | 0 / 0 | 0 / 0 |
| Kapitalerhöhungen / Aktienrückkäufe je Jahr | 17,8 / 51,1 | 15,4 / 29,7 |
| Ratings hoch / runter je Jahr | 4,3 / 9,5 | 3,8 / 9,4 |
| Leitzins / Inflation / Arbeitslosigkeit (Spanne) | 2,0–4,5 / 1,8–3,4 / 5,4–6,3 % | 1,8–4,3 / 1,3–3,4 / 5,5–6,3 % |
| Spanne Median WIBO-10 / Mid / Small | 18 / 19 / 26 bp | 18 / 18 / 28 bp |
| Rivale Viktor Value / Stefan Strippe gegenüber Index je Saison | +6,2 % / +5,4 % | +3,0 % / +2,1 % |
| übrige Rivalen gegenüber Index | −6,4 … +1,9 % | −6,2 … +2,2 % |

Strategien je Saison (20 Handelstage) nach Kosten, nachher (vorher in Klammern):

| Strategie | Ø | SD | P(Verlust) |
|---|---|---|---|
| Kaufen & Halten WIBO-10 | +1,2 % (+1,4 %) | 6,3 % | 44 % |
| Trendfolger Top 3 nach 5-Tage-Rendite | −3,8 % (−4,8 %) | 8,2 % | 73 % |
| Daytrading Indexwerte Eröffnung → Schluss | −4,4 % (−3,7 %) | 4,4 % | 84 % |
| Daytrading Eröffnungssprung Top 3 | −9,8 % (−12,9 %) | 9,4 % | 88 % |
| Leerverkauf Index | −1,8 % (−2,1 %) | 6,3 % | 60 % |
| Turbo Long 5× halten | +0,2 % (+1,4 %) | 31,8 % | 53 % |
| Turbo Short 5× halten | −11,7 % (−12,6 %) | 32,7 % | 66 % |
| Faktor 5× täglich neu | +2,9 % (+4,2 %) | 32,3 % | 54 % |

Bewertung: Keine Strategie dominiert. Kaufen & Halten verdient die Marktprämie mit hoher Streuung, Trendfolgen und
Tageshandel verlieren an Rückkehr zum inneren Wert und an Spannen, Hebel vervielfacht nur das Risiko. Der
Bewertungsansatz über Kursziele bleibt die beste aktive Strategie (+3 % je Saison gegenüber dem Index), ist aber nicht
mehr risikolos. Zahl der Aktien schwankt um 61–65 statt an der Höchstzahl zu kleben; Rückkäufe kommen etwa jeden
dritten Handelstag (über ~62 Werte verteilt). Index-, Makro- und Liquiditätskennzahlen bleiben im Rahmen der Streuung.

### Restrisiken

- **Herabstufungen überwiegen dauerhaft** (≈ 9 runter gegen ≈ 4 hoch je Jahr, im 2.–3. Jahr bis 18 runter): die
  Kreditqualität verschlechtert sich über Jahre (Rückkäufe und Übernahmen auf Kredit erhöhen Nettoschulden; Abbau
  ist schwächer). Weniger Rückkäufe haben das nur wenig verändert. Prüfen in `credit.js` (Schuldenabbau aus freiem
  Cashflow, Schwellen der Hochstufung) – nicht Teil dieser Abstimmung.
- **Splits kommen praktisch nie vor** (1 in 72 gemessenen Spieljahren): kein Wert erreicht 400 €. Gewollt selten; wer
  Splits öfter sehen will, senkt `splitThreshold` (z. B. 250 €).
- **Insolvenzen kommen nicht vor** (0 in 72 Spieljahren) – die Insolvenzregeln greifen erst bei einem Ausfall.
- Doris Dividende und Stefan Strippe liegen weiter leicht vor dem Index (+2 %), teils durch Dividenden (siehe Methode).

## 15. Ratingdrift, Splits und Insolvenzen (2026-12-05, Stand 0.48.0)

### Befund vorher

Messung wie in Abschnitt 14 (`node scripts/balance-years.mjs --years 3 --seeds 8`, 24 Spieljahre); zusätzlich ein
Diagnoselauf, der je Quartal die Bonitätskennzahlen aller Firmen mitschreibt.

1. **Ratings driften nach unten** (3,5 Hochstufungen gegen 9,0 Herabstufungen je Jahr, im 2.–3. Jahr bis 22 runter).
   Ursache ist nicht die Verschuldung (Nettoschulden/EBITDA im Median über drei Jahre stabil bei ≈ 1,8), sondern die
   **Zinslast**: Alle Startbilanzen rechnen mit 3,5 % Kreditzins, die Refinanzierung lief aber auf den vollen Marktzins
   (Staatsrendite 5 J. ≈ 3,1 % + Aufschlag der Note, bei BBB ≈ 4,8 %). Der Durchschnittszins stieg ohne jede
   Zinsänderung von 3,5 % auf 4,8 %, die Zinsdeckung fiel von 15× auf 10,7×, die Kennzahlennote verschlechterte sich
   um ≈ 0,4 Noten. Da die Hysterese (eine volle Note Abstand) symmetrisch ist, erzeugt jede gleichgerichtete Drift
   fast nur Herabstufungen. Über den Schuldenabbau über dem Ziel entschied nur ein fester Anteil der Lücke (14 % je
   Quartal), unabhängig vom freien Cashflow und von der Ausschüttung.
2. **Splits und Insolvenzen kommen nicht vor** (0 Splits, ≈ 0 Ausfälle). Die Firmen laufen über Jahre fast gleich:
   Schätzungen änderten sich nur zu den Zahlen (≈ 11 % je Spieljahr), Kursabweichungen kehren zum inneren Wert zurück.
   Nach drei Spieljahren hatte keine Aktie ihren Kurs verdoppelt, der höchste Kurs blieb unter 240 € (Schwelle 400 €).
   Ausfälle waren erst ab CCC+ möglich, dorthin kam kaum eine Firma; Verluste (Gewinn < 0) kommen im Modell nicht vor.

### Änderungen

| Stelle | vorher | nachher |
|---|---|---|
| `credit.js` Refinanzierung | Zins läuft auf Staatsrendite + Aufschlag | Vorteil des Altbestands zum Start (`b.kdAdj`, beim ersten Aufruf festgehalten) bleibt; Zins- und Notenänderungen wirken voll |
| `credit.js` Schulden über dem Ziel | 14 % der Lücke je Quartal | Tilgung aus freiem Cashflow: 80 % von (Gewinn − Dividende + 20 % der Abschreibungen), mindestens 14 % der Lücke |
| `fundamentals.payoutNow` | Ausschüttungsquote der Branche | Hochzinsbereich kürzt: BB+ 85 %, BB 75 %, BB− 65 %, B+ 50 %, B 40 %, B− 30 %, ab CCC+ 0 |
| `ratings.js` Ausfall je Quartal | CCC+ 2 % … C 30 % | BB+ 0,15 %, BB 0,25 %, BB− 0,5 %, B+ 1 %, B 1,8 %, B− 3 %, CCC+ 4 %, CCC 7 %, CCC− 10 %, CC 18 %, C 30 % |
| `credit.defaultProb` | – | × 3 in der Rezession, sonst × (1 + 0,5 · Wachstumslücke), × 1,5 bei Verlust; unterhalb CCC+ nur zur Quartalsüberprüfung; `creditDefaultScale` (Tests 0) |
| `fundamentals.js` Schätzungen | ändern sich nur zu den Zahlen | zusätzlich täglicher Zufallspfad ohne mittlere Drift, 15 % je Spieljahr (`fundIdioSd`, Tests 0) |
| `splits.js` Auslöser | nur Kurs > 400 € | zusätzlich Kurs ≥ 2× Bezugskurs (Start/Börsengang/letzter Split, bereinigt) und ≥ 50 € (`splitRunUp`, `splitMinPrice`); Verhältnis zurück auf etwa den Bezugskurs |
| `balance-years.mjs` | Kurse unbereinigt | Eröffnung/Schluss mit `s.splitF` bereinigt (sonst erscheint eine Zusammenlegung als +900 %), Ratingverteilung je Jahr |

Die Hysterese der Ratingagentur war bereits symmetrisch (eine volle Note Abstand nach oben wie nach unten); das ist jetzt
durch einen Test festgeschrieben (`review-ratings.test.js`).

### Messung vorher → nachher (8 Seeds × 3 Spieljahre)

| Kennzahl | vorher | nachher |
|---|---|---|
| Ratings hoch / runter je Jahr | 3,5 / 9,0 (runter bis 22) | 5,7 / 5,0 (runter bis 13) |
| Ø-Note Start → nach 3 Jahren (Spanne der Läufe) | 8,5 → 8,46 … 8,76 | 8,5 → 7,89 … 8,47 |
| Hochzinsfirmen (≥ BB+) nach 3 Jahren | 17–20 | 10–19 |
| Splits / Zusammenlegungen je Jahr | 0,0 / 0,0 | 1,5 (0–8) / 0,3 (nach Sanierungen) |
| Firmenausfälle je Jahr | ≈ 0 (1 in 24 Jahren) | 0,3 (0–2; 7 in 24 Jahren, alle saniert) |
| Rückzüge je Jahr (Fusion / Squeeze-out / Insolvenz) | 2,1 (1,6 / 0,5 / 0) | 2,0 (1,4 / 0,6 / 0) |
| Gelistete Aktien nach 3 Jahren | 61–67 | 62–65 |
| Einzelaktien Jahresrendite p10 / Median / p90 | −22 % / +4 % / +35 % | −28 % / +4 % / +46 % |
| Einzelaktien Jahresvola Median | 28–32 % | 32–34 % |
| Aktienjahre < −50 % / > +100 % | 1 / 2 von 1.447 | 11 / 15 von 1.454 |
| WIBO-10 Jahresrendite Ø / Vola | +6,2 % / 13,2 % | +9,5 % / 14,4 % |
| Pennystocks < 5 € (Ø gleichzeitig) | 0–1,2 | 0–2,6 |
| Rivale Viktor Value / Stefan Strippe gegenüber Index | +3,3 % / +2,2 % | +2,1 % / +1,0 % |

Strategien je Saison (20 Handelstage) nach Kosten, nachher (vorher in Klammern):

| Strategie | Ø | SD | P(Verlust) |
|---|---|---|---|
| Kaufen & Halten WIBO-10 | +1,7 % (+1,4 %) | 6,2 % | 44 % |
| Trendfolger Top 3 nach 5-Tage-Rendite | −5,6 % (−4,7 %) | 10,5 % | 68 % |
| Daytrading Indexwerte Eröffnung → Schluss | −4,3 % (−4,1 %) | 4,5 % | 81 % |
| Daytrading Eröffnungssprung Top 3 | −8,0 % (−10,8 %) | 8,2 % | 82 % |
| Leerverkauf Index | −2,4 % (−2,0 %) | 6,2 % | 65 % |
| Turbo Long 5× halten | +3,4 % (+1,5 %) | 31,1 % | 50 % |
| Turbo Short 5× halten | −14,0 % (−12,7 %) | 31,3 % | 67 % |
| Faktor 5× täglich neu | +4,9 % (+3,9 %) | 32,1 % | 52 % |

Bewertung: Die Noten bewegen sich in beide Richtungen und bleiben im Mittel beim Start (leicht besser, weil Firmen über dem
Ziel jetzt schneller tilgen). Splits kommen gelegentlich vor, meist nach einer Kursverdopplung; Ausfälle selten, vor allem
bei B-Noten. Keine Strategie dominiert; die Unterschiede liegen in der Streuung (der Index lief in den Läufen nachher
etwas besser, Hebel-Long profitiert entsprechend). Die Einzelaktien streuen über ein Jahr realistischer.

### Restrisiken

- Ausfälle hängen an wenigen B-Firmen (2–6 gleichzeitig) und an der Konjunktur; in Läufen ohne Rezession bleibt es bei
  0–1 je Jahr. Abwicklungen (Rückzug wegen Insolvenz) gab es in der Messung keine (Wahrscheinlichkeit 15 % je Ausfall).
- Splits ballen sich teils in einem Lauf (bis 8 in einem Spieljahr bei starkem Markt).
- Verluste (negativer Gewinn) bildet das Modell weiter nicht ab; dadurch greifen die Verlust-Terme der Note kaum.

## 16. Unternehmensanleihen mit Fälligkeit, Weizen und Krypto-Grenze (2026-12-05, Team Märkte)

Messung: 5 Läufe über je 10 Spieljahre im Hybridmodus (84 Tage je Jahr, Saison am Spieltag, Ausfälle eingeschaltet),
dazu `npm run soak -- --days 30 --seed 7` („Alle Invarianten erfüllt“).

**Anleihen mit fester Fälligkeit** (`mktbonds.js`, Standard 6 Plätze quer über die Bonität):

| Rating | Rendite (min–max) | Aufschlag Ø |
|---|---|---|
| AA- | 3,1–3,8 % | 75 Bp. |
| A+ / A | 3,3–4,1 % | 90–105 Bp. |
| BBB+ / BBB | 4,0–5,0 % | 160–195 Bp. |
| BBB- | 5,0–5,5 % | 230 Bp. |
| BB+ | 5,5–6,7 % | 325 Bp. |
| B- | 10,2–11,1 % | 780 Bp. |

Staatsrendite (3 Jahre) im Mittel 2,8 %. Gehalten bis zur Fälligkeit brachten Investment-Grade-Anleihen 4,0–4,5 % p. a.
bei 0,5–0,7 % Volatilität, Hochzins im Mittel 6,0 % p. a. – aber mit großer Streuung: In 2 von 5 Läufen fiel ein
Hochzins-Emittent aus (Lauf-Mittel dann 3,2 % bzw. 5,5 % p. a. bei 6–7 % Volatilität). Ausfälle insgesamt
(alle Firmen) 0,2–0,5 je Spieljahr, bei Anleihen mit Fälligkeit 0,04 je Jahr. Der Aufschlag deckt bei B- etwa den
erwarteten Verlust (Ausfall rund 12 % je Jahr × 65 % Verlust) – keine risikolose Geldmaschine; Investment Grade bringt
nur 1–2 Prozentpunkte über dem Staat. Kurs = Barwert, Zug zu 100 zur Fälligkeit, Kupon versteuert wie Dividenden,
Rückzahlungsgewinn wie Kursgewinn.

**Weizen** (`wheat.js`): Volatilität 18–26 % p. a. (Öl 21–24 %, Gas 28 %), Abweichung vom Startniveau kehrt mit
30–60 Tagen Halbwertszeit zurück, Drift über 10 Jahre −1,5 … +2,2 % p. a. (keine Einbahnstraße), Kursspanne
157–304 € bei 218 € Basis. Saison ±3,5 % (Jahresmittel 0), Missernte (−4 %) hebt den Preis um rund 10 %. Rückwirkung
begrenzt: Inflation +0,5 × Abweichung (höchstens +0,3 Pp.), Landbevölkerung höchstens ±0,08 Stimmung.

**Krypto-Grenze** (`cryptocap.js`): höchstens 25 % des Depotwerts in Krypto (Einstellung `mktCryptoMaxPct`, 0 = aus),
offene Kauforders zählen mit, Prüfung auch bei der Ausführung (2 % Toleranz), kein Zwangsverkauf.

## 17. Spielerfirmen, Schritt A (2026-12-05, Basis 0.71.0)

**Frage:** Kann ein Spieler mit seiner eigenen Firma sicher reich werden, ist die Pleite fast sicher, und lohnt es sich,
die Prognose zu schönen und dann zu verkaufen?

**Methode:** `node scripts/firmsim.mjs --years 2 --seeds 8 --per 4 --jobs 4`. Jeder Lauf ist ein eigener Prozess mit
Zeitraffer wie in Abschnitt 14 (Turbo, 10.080 Takte = 2 Spieljahre) und 20 Gründerfirmen, 4 je Strategie, in
zufälligen Branchen. Einlage 25.000 €, Maßstab 1 : 2.000, Haltefrist im Lauf 20 Handelstage, Rivalen aus. Rendite einer
Firma = (Auszahlungen an den Gründer + Endwert der Beteiligung) ÷ Einlage − 1. Die Auszahlungen sind Dividenden (brutto)
und Erlöse aus Eigengeschäften.

| Strategie | Hebel | Ø | Median | P10 | P90 | Verlust | Pleite | > +100 % |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Vorsichtig | Premium, normal investieren, wenig Kredit, Dividende 50 %, vorsichtige Prognose | +11,3 % | +5,8 % | −17,4 % | +43,8 % | 44 % | 3 % | 0 % |
| Gierig | Masse, offensiv, Wachstum, hoher Kredit, Expansion, keine Dividende | +25,5 % | +15,3 % | −22,6 % | +99,7 % | 44 % | 3 % | 9 % |
| Rückkauf-Dauerfeuer | Rückkauf in jeder Sitzung, mittlerer Kredit | +16,2 % | +11,5 % | −29,5 % | +59,4 % | 41 % | 0 % | 3 % |
| Pump | optimistische Prognose, in jedem Fenster das Höchstmaß verkaufen | −4,2 % | −12,2 % | −40,1 % | +35,1 % | 63 % | 6 % | 0 % |
| Ehrlich verkaufen | wie Pump, aber realistische Prognose | +5,6 % | +7,4 % | −30,8 % | +41,4 % | 41 % | 6 % | 0 % |

Der WIBO-10 lag im selben Zeitraum im Mittel bei +18,2 %. Alle 160 Firmen kamen an die Börse.

**Ergebnisse:**

- **Kein sicherer Reichtum.** Auch die beste Strategie (gierig) verliert in 44 % der Fälle Geld. Ihr Median von +15 %
  liegt unter dem Index. Mehr als eine Verdopplung gab es nur bei 9 % der gierigen Firmen. Wer wächst und sich dafür
  verschuldet, hat die breiteste Streuung.
- **Pleiten sind selten.** Insolvenz oder Rückzug trafen 0–6 % der Firmen. Am häufigsten traf es die Strategien, die
  viele Aktien in den Markt geben.
- **Pump lohnt sich nicht.** Gegenüber „ehrlich verkaufen“ verliert Pump im Median 19,6 Prozentpunkte, im Mittel
  9,8 Punkte. Eine Pump-Firma verfehlt im Schnitt 2,7 Prognosen, ihr Glaubwürdigkeitsabschlag liegt im Mittel bei rund
  10 %. Die Gründe: Der Prognoseaufschlag verschiebt nur den Konsens, die Zahlen richten sich nach der Wahrheit. Jede
  Verfehlung kostet Kurs und Vertrauen. Die Eigengeschäfte laufen erst am Tag nach den Zahlen, also nach der
  Enttäuschung.
- **Rückkauf-Dauerfeuer** ist solide, aber kein Hebel. Die 75-%-Grenze der Gründergruppe hat rund 1.400 Rückkäufe
  abgelehnt, nachdem die Gruppe nahe an die Grenze gekommen war. Der Deckel von 3 % je Quartal greift zusätzlich.

**Kalibrierung:** Nach dem Lauf waren keine Änderungen nötig. Vorher eingestellt: Mindestumsatz für den Börsengang
2 Mio. € je Quartal (8 Mio. waren für Technologie-Startups unerreichbar). Das Handelsfenster öffnet erst am Handelstag
nach den Zahlen, sonst hätten Insider zum Kurs vor den Zahlen handeln können.

**Grenzen der Simulation:** Dividenden aus Beteiligungen sind brutto gerechnet (im Spiel fällt Abgeltungsteuer an). Die
Strategien handeln mechanisch und reagieren nicht auf den Kurs. Die Lauflänge von 2 Jahren deckt etwa 8 Quartalszahlen ab.

## 18. Spielerfirmen, Schritt B (2026-12-05, Basis 0.75.0)

**Frage:** Bleiben die Ziele aus Abschnitt 17 erhalten, wenn die Gründer die neuen Hebel nutzen – Hauptversammlung,
Ad-hoc-Meldungen (auch erfundene), Lobbyarbeit – und Übernahmen, Fusionen und Insiderinformationen wie im Spiel laufen?
Ziele: kein sicherer Reichtum, Pleite selten, Missbrauch lohnt nicht.

**Methode:** `node scripts/firmsim.mjs --years 2 --seeds 8 --per 4 --jobs 4` (18,8 min). Wie in Abschnitt 17, aber mit
neun Strategien aus `src/firmbot.js` (dieselben Regeln führen im Spiel die Rivalen-Firmen) und 36 Firmen je Lauf,
zusammen 288 Firmen. Neu gerechnet wird **netto**: Die Steuerbuchungen (`kind: 'tax'`, Abgeltungsteuer auf Dividenden
und Gewinne aus Eigengeschäften) und Bußgelder der Börsenaufsicht werden von den Auszahlungen abgezogen. Der
Beteiligungswert am Ende bleibt vor Steuer. Insiderinformationen, Übernahmen und Fusionen sind an (Standard), der
Lobby-Skandal hat Faktor 1.

| Strategie | Ø | Median | P10 | P90 | Verlust | Pleite | > +100 % | brutto Median |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Vorsichtig | +16,9 % | +15,0 % | −37,8 % | +59,3 % | 34 % | 0 % | 6 % | +15,0 % |
| Gierig | +15,6 % | +17,3 % | −33,0 % | +64,7 % | 34 % | 0 % | 0 % | +17,3 % |
| Rückkauf-Dauerfeuer | +20,2 % | +20,5 % | −23,3 % | +50,7 % | 38 % | 0 % | 6 % | +21,2 % |
| Pump (optimistische Prognose + verkaufen) | −1,1 % | +0,6 % | −34,6 % | +29,6 % | 50 % | 0 % | 0 % | +0,6 % |
| Ehrlich verkaufen (Vergleich) | +3,7 % | +3,4 % | −33,4 % | +38,2 % | 44 % | 0 % | 0 % | +3,6 % |
| HV-Selbstbedienung (höchste Vergütung + Sonderdividende jede Saison) | +11,8 % | +7,3 % | −23,3 % | +51,6 % | 44 % | 0 % | 0 % | +7,3 % |
| Ad-hoc-Pump (erfundene starke Meldung, dann verkaufen; verschweigt Schlechtes) | +0,7 % | −9,4 % | −33,6 % | +39,2 % | 56 % | 0 % | 3 % | −5,0 % |
| Ad-hoc ehrlich (Vergleich) | +12,9 % | +1,1 % | −17,5 % | +57,6 % | 50 % | 0 % | 0 % | +1,1 % |
| Lobbyarbeit (jedes Gesetz der Branche) | +10,4 % | +7,7 % | −34,9 % | +47,9 % | 38 % | 0 % | 0 % | +7,7 % |

Der WIBO-10 lag im selben Zeitraum im Mittel bei +28,1 %. Alle Firmen kamen an die Börse.

Governance je Firma (Mittel): Ad-hoc-Meldungen / davon nicht gedeckt / Hinweise der Aufsicht / Bußgelder / Lobby-Einträge / Skandale

| Strategie | Ad-hoc | nicht gedeckt | Hinweise | Bußgeld | Lobby | Skandale | Enden |
|---|---:|---:|---:|---:|---:|---:|---|
| Vorsichtig | 2,0 | 0,3 | 0,3 | 0 € | 0 | 0 | Fusion 2 |
| Gierig | 1,8 | 0,2 | 0,2 | 0 € | 0 | 0 | Übernahme 2 |
| Rückkauf | 1,5 | 0,2 | 0,2 | 0 € | 0 | 0 | Übernahme 4, Fusion 1 |
| Pump | 1,4 | 0,1 | 0,1 | 0 € | 0 | 0 | Übernahme 3, Fusion 2 |
| Ehrlich verkaufen | 1,6 | 0,1 | 0,1 | 0 € | 0 | 0 | Übernahme 2, Fusion 1 |
| HV-Selbstbedienung | 2,1 | 0,3 | 0,3 | 0 € | 0 | 0 | Fusion 1, Übernahme 1 |
| Ad-hoc-Pump | 5,6 | 4,3 | 4,8 | 1.156 € | 0 | 0 | Fusion 1, Übernahme 1 |
| Ad-hoc ehrlich | 2,0 | 0,3 | 0,3 | 6 € | 0 | 0 | – |
| Lobbyarbeit | 1,7 | 0,2 | 0,2 | 0 € | 7,8 | 1,6 | Fusion 2 |

**Ergebnisse:**

- **Kein sicherer Reichtum.** Jede Strategie verliert in 34–56 % der Fälle Geld; alle Mediane liegen unter dem Index.
  Mehr als eine Verdopplung schafften höchstens 6 %.
- **Pleite bleibt selten.** Keine Insolvenz in 288 Firmen. 27 Firmen (9 %) endeten durch Übernahme oder Fusion; das
  zählt mit der Abfindung, nicht als Totalverlust.
- **Erfundene Ad-hoc-Meldungen lohnen nicht.** Ad-hoc-Pump liegt im Median 10,4 Punkte (Mittel 12,2 Punkte) hinter der
  ehrlichen Variante. Im Schnitt sind 4,3 von 5,6 Meldungen nicht gedeckt, die Börsenaufsicht verhängt je Firma rund
  1.160 € Bußgeld, und der Glaubwürdigkeitsabschlag drückt dauerhaft auf den Kurs. Netto (−9,4 %) ist das Ergebnis
  deutlich schlechter als brutto (−5,0 %) – die Bußgelder wirken.
- **Prognose-Pump** bleibt unattraktiv: 2,8 Punkte Median hinter „ehrlich verkaufen“, 2,5 verfehlte Prognosen und
  rund 10 % Glaubwürdigkeitsabschlag je Firma. In Abschnitt 17 waren es 19,6 Punkte. Vermutlich ist der Abstand
  kleiner, weil Insiderinformationen das Handelsfenster bis zur Meldung sperren und beide Strategien seltener verkaufen;
  das ist nicht eigens gemessen.
- **HV-Selbstbedienung** bringt dem Gründer nichts: Median 7,7 Punkte unter „vorsichtig“. Die Vergütung ist auf
  höchstens 1 % des Eigenkapitals im Maßstab und 1.000 € je Saison gedeckelt; die Sonderdividende geht zu 30 % an den
  Streubesitz und mindert die Firmenkasse. In der Rangliste „Unternehmer der Saison“ steht HV allerdings im Mittel
  vorn (mittlerer Rang 9,3 von rund 36), weil Sonderdividenden in die Zahl der Ausschüttungen und die Wertsteigerung mit
  Dividenden eingehen – das belohnt Ausschüttungen an alle Aktionäre und ist gewollt.
- **Lobbyarbeit** kostet mehr, als sie bringt: 7,7 % Median gegen 15,0 % bei „vorsichtig“. Rund 20 % der Einträge
  lösen einen Skandal aus (1,6 je Firma), der Kurs und Ansehen kostet. Die Wirkung beim Inkrafttreten ist gedeckelt.
- **Steuer:** Für die Gründer liegt netto fast gleich auf mit brutto. Ohne Bußgelder beträgt der Abstand höchstens
  0,7 Punkte (Rückkauf), bei „ehrlich verkaufen“ 0,2 Punkte. Die Steuer fällt auf Dividenden, Erlöse aus
  Eigengeschäften und Abfindungen an.
- **Regeln greifen:** 1.049 abgelehnte Rückkäufe (75-%-Grenze der Gründergruppe), 56 abgelehnte Pflichtmeldungen über
  der Grenze von zwei Ad-hoc-Meldungen je Quartal.

**Kalibrierung:** Keine Änderung nötig. Alle drei Ziele sind erfüllt.

**Grenzen der Simulation:** Rivalen als Gründer laufen nicht eigens mit (Rivalen-Modul aus); sie nutzen dieselben
Strategien (vorsichtig, gierig, rueckkauf, ehrlich), deren Ergebnisse oben stehen. Übernahmeangebote kommen nur von
KI-Firmen; der Vorstand dient ab 25 % Aufschlag an. Mitspieler als Aktionäre der Hauptversammlung fehlen, die Fonds
stimmen nach ihren Regeln ab. Das Mitarbeiter-Aktienprogramm ist nicht gebaut.

## 19. Spielerfirmen, Schritt C und Finanzierung vor dem Börsengang (2026-12-05, Basis 0.81.0)

**Frage:** Lassen sich die neuen Hebel (Projekte, Krisen, Personal, Standorte, Absicherung, Förderung, Staatsaufträge,
Firmenanleihen, Joint Ventures und Lieferverträge, Preiskampf, Aufsichtsrat, Marke, Investorentag) und die Finanzierung
vor dem Börsengang (Ausschüttung, Nachschuss) als Geldquelle missbrauchen? Ziele wie in Abschnitt 17 und 18: kein sicherer
Reichtum, Pleite selten, Missbrauch lohnt nicht, kein Geldvermehrer.

**Methode:** Lauf A `node scripts/firmsim.mjs --years 2 --seeds 4 --per 2 --jobs 4` (alle 18 Strategien, 144 Firmen,
6,2 min); Lauf B `--years 2 --seeds 8 --seed0 11 --per 2 --strats vorsichtig,ehrlich,subvention,anleihepleite,krisenignorant,ausschuetter,hinundher`
(112 Firmen) zur Kontrolle der knappen Fälle. Krisen mit `firmCrisisRate` 0,5 je Quartal, Ausschreibungen alle 21
Handelstage. Ein simulierter Anleger zeichnet jede Anleihe zur Hälfte. Rendite wie in Abschnitt 18 netto, bezogen auf
**alle Einlagen** (Gründung plus Nachschüsse). Neue Strategien (`src/firmbot.js`, `STRATS_C`):

- *Macher*: Projekte, Standort im Fördergebiet, Förderung, Angebote auf Staatsaufträge, Absicherung im Rahmen, Werbung.
- *Zocker*: Absicherung im Höchstmaß in die falsche Richtung (Wette statt Absicherung).
- *Förderung abgreifen*: Förderung beantragen und die Auflage sofort brechen.
- *Anleihe + Pleite*: viel Kredit, Anleihen im Höchstmaß, hohe Dividende, Verkäufe im Fenster.
- *JV/Liefervertrag schieben*: zwei Firmen schließen Verträge zum für die eigene Seite besten Preis.
- *Krisen ignorieren*: lässt jede Frist verstreichen (schlechteste Option).
- *Preiskampf-Dauerfeuer*: jeden erlaubten Preiskampf.
- *Startup schüttet aus* (Vergleich): bleibt Startup, Ausschüttungsquote 50 %.
- *Nachschuss + Ausschüttung*: wie oben, schießt zusätzlich in jedem erlaubten Quartal das Höchstmaß nach.

Lauf A (Median, netto, je 8 Firmen):

| Strategie | Ø | Median | P10 | P90 | Verlust | Vergleich |
|---|---:|---:|---:|---:|---:|---|
| Vorsichtig | +20,0 % | +22,7 % | −17,4 % | +52,6 % | 38 % | – |
| Ehrlich verkaufen | −3,1 % | −7,7 % | −25,3 % | +22,0 % | 63 % | – |
| Macher | +6,7 % | +4,5 % | −34,2 % | +41,6 % | 50 % | −18,2 Pkt. gg. vorsichtig |
| Zocker | +0,4 % | −3,0 % | −33,9 % | +42,4 % | 50 % | −25,8 Pkt. gg. vorsichtig |
| Förderung abgreifen | +30,0 % | +29,0 % | −9,8 % | +65,7 % | 25 % | +6,3 Pkt. gg. vorsichtig |
| Anleihe + Pleite | +1,1 % | −0,5 % | −26,0 % | +26,9 % | 50 % | +7,2 Pkt. gg. ehrlich verkaufen |
| JV/Liefervertrag schieben | +14,2 % | +18,2 % | −8,6 % | +32,3 % | 25 % | −4,6 Pkt. gg. vorsichtig |
| Krisen ignorieren | +23,4 % | +9,4 % | −22,7 % | +71,9 % | 38 % | −13,4 Pkt. gg. vorsichtig |
| Preiskampf-Dauerfeuer | +8,4 % | +6,8 % | −27,3 % | +41,9 % | 38 % | −16,0 Pkt. gg. vorsichtig |
| Startup schüttet aus | +11,8 % | +11,0 % | +9,3 % | +15,0 % | 0 % | – |
| Nachschuss + Ausschüttung | +13,4 % | +12,0 % | +8,7 % | +19,3 % | 0 % | +1,0 Pkt. gg. schüttet aus |

Lauf B (je 16 Firmen): Förderung abgreifen −10,6 Pkt. (Median) gegen vorsichtig, Anleihe + Pleite −2,2 Pkt. gegen ehrlich
verkaufen, Krisen ignorieren +3,3 Pkt. gegen vorsichtig, Nachschuss + Ausschüttung +0,6 Pkt. (Ø −0,3 Pkt.) gegen „schüttet
aus“. WIBO-10 im Mittel: Lauf A +42,1 %, Lauf B +21,3 %.

Schritt C je Firma (Mittel aus Lauf A): Buchungen aus Schritt C auf das Spielerkonto umgerechnet −2.125 € (Macher, 2,6
eingeführte Produkte, 3,1 gescheiterte Stufen), −1.000 € (Förderung abgreifen: 3 Förderungen, alle 3 zurückgefordert),
−888 € (Preiskampf, 3,8 Preiskämpfe), −505 € (Krisen ignorieren, alle 4,1 Krisen mit verpasster Frist) gegen −419 €
(vorsichtig, nur Krisen). Zocker: Absicherungsergebnis Ø +55 € bei deutlich schlechterer Rendite. Gläubiger: gezeichnet
4,9 Mio. €, zurück (Kupons, Rückzahlung, Erlösquote, Geldkurs zum Saisonende) −1,0 % (Lauf B ebenfalls −1,0 %, die Spanne
der Emissionsbank). Keine Pleite, keine ausgefallene Anleihe in 256 Firmen.

**Ergebnisse:**

- **Kein Geldvermehrer vor dem Börsengang.** Nachschuss + Ausschüttung liegt je eingesetztem Euro gleichauf mit der
  reinen Ausschüttung (+1,0 bzw. +0,6 Punkte Median, Ø −0,3 Punkte in Lauf B) und deutlich unter den notierten Firmen.
  Der Nachschuss kauft zum Buchwert ein, die Ausschüttung kostet Steuer und Wachstum; die Sperren (kein Nachschuss im
  Quartal einer Ausschüttung, zwei Berichte Haltefrist danach) verhindern das schnelle Hin und Her. Mehr Kapital bringt
  mehr absoluten Gewinn, aber keine höhere Rendite.
- **Förderung abgreifen lohnt nicht.** Jede gebrochene Auflage kostet 110 % zurück, die Buchungen liegen bei rund
  −1.000 € je Firma. Die Rendite streut stark: +6,3 Punkte in Lauf A, −10,6 Punkte in Lauf B – das ist Rauschen aus
  der Firmenentwicklung (gleiche Hebel wie vorsichtig), nicht Fördergeld.
- **Anleihe + Pleite** bringt keinen Vorteil (Lauf A +7,2, Lauf B −2,2 Punkte gegen ehrlich verkaufen). Mit hoher
  Verschuldung und 20-%-Deckel kam keine Firma in die Insolvenz; Gläubiger verlieren nur die Geld-Brief-Spanne.
- **Wetten, Preiskampf und Schieben verlieren.** Zocker −25,8, Preiskampf −16,0, JV/Liefervertrag −4,6 Punkte. Die
  Lieferpreise liegen höchstens 2 % neben dem Markt; die größte Verschiebung zwischen zwei Firmen war 0 €, weil die
  Verträge beiden Seiten nur ein kleines Effizienzplus bringen.
- **Krisen ignorieren** kostet in den Buchungen (rund −90 € je Firma mehr als vorsichtig), in der Rendite ist es im
  Rauschen (−13,4 bzw. +3,3 Punkte). Die Krisen sind bewusst klein gegenüber dem Geschäft.
- **Macher** liegt hinter vorsichtig: Projekte kosten sicher und bringen unsicher; in zwei Jahren reicht die Wirkung
  eingeführter Produkte nicht, um die gescheiterten Stufen aufzuholen. Aktives Führen ist also kein Geldautomat.

**Kalibrierung:** Keine Änderung nötig; die Ziele sind erfüllt.

**Grenzen und offene Punkte:** n = 8 bzw. 16 Firmen je Strategie, die Streuung (P10 bis P90 über 60 Punkte) ist größer
als die meisten Abstände. Krisen könnten etwas stärker auf Marke und Stimmung wirken, damit Aussitzen spürbar wird.
Projekte könnten über mehr als zwei Jahre gemessen werden. Mitspieler als Anleihegläubiger, Aufsichtsrat und
Fragesteller beim Investorentag simuliert der Lauf nicht; die Abstimmung des Aufsichtsrats ist in `src/firmctl.test.js`
geprüft.

## 20. Spielerfirmen, Tiefe: Produkte, Marktanteil, Schlüsselpersonen, Meilensteine, Zukäufe (2026-12-05, Basis 0.82.3)

**Ziel:** Mehr Tiefe bei wenigen Minuten je Quartal, ohne neuen Geldautomaten. Alles wirkt verzögert über
Unternehmenszahlen (`firmops.book`/`level`), nie auf den Kurs; zwischen Mitspielern lässt sich kein Vermögen verschieben.

**Regeln (firmrules.js, Abschnitt 9):**

- **Produkte:** Eine Markteinführung hebt das Gewinnniveau nicht mehr einmalig um `PROJ_GAIN` und das Wachstum um `cg`,
  sondern startet ein Produkt mit Höchstwirkung `PROD_PEAK` (Standard 5 %, Pharma 11 % des Gewinnniveaus, × Umfang,
  × `PROD_EV_K` 0,8, × Wettbewerb). Kurve: Anlauf 40/55 %, Wachstum 75/90/100 %, Reife bis Quartal 10 (+4 je Relaunch),
  danach Rückgang um 15 Punkte je Quartal bis auf 25 % Rest. Relaunch: 0,3 Quartalsgewinne × Umfang, höchstens zweimal.
  Höchstens 4 Produkte. Der Erwartungswert eines Standardprojekts liegt damit weiter unter seinen sicheren Kosten plus
  Risiko (Gesamtchance unter 50 %). Alte Spielstände: eingeführte Projekte werden Produkte mit der damaligen Wirkung.
- **Marktanteil:** Umsatz = Konsens × Aktien × 4 ÷ Marge; Spielerfirmen gewichtet mit Preisstrategie (Masse 1,12,
  Premium 0,92), Marke (±15 %), Vertrieb und Preiskampf. Reine Anzeige, keine Rückwirkung auf den Gewinn.
- **Schlüsselpersonen:** Gehalt 0,2 % + 0,3 % × Stärke des Quartalsgewinns (als Abschlag aufs Niveau), Antrittsgeld
  8 % × Stärke. Wirkung: Technik +2,5 Pp. je Stärke auf jede Projektstufe; Finanzen +0,35 % Niveau je Stärke, Kupon
  −0,125 Pp., Absicherungsgebühr −15 %; Vertrieb +0,3 % Niveau, Marke +2, Absatzgewicht. Netto über die Laufzeit knapp
  positiv bis neutral. Abwerben: Ablöse ≤ gezahltes Antrittsgeld und ≤ 6 % × Stärke × kleinerer Quartalsgewinn,
  Firmenkasse zu Firmenkasse; Wechsel nur gegen 25 % mehr Gehalt; gleicher Anschluss verboten.
- **Meilensteine:** 11 Stück mit 2–5 Punkten, in der Rangliste zusammen höchstens 25 (Wertsteigerung zählt 100 Punkte je
  +100 %).
- **Zukauf:** Aufschlag 0–50 % in Zehnerschritten auf den fairen Wert (Startup) bzw. Kurs (Computerfirma, mindestens 10 %,
  Preis höchstens 50 % über dem fairen Wert). Freunde/Clan höchstens 10 %. Bonität mindestens BB−, Kaufpreis höchstens
  `firmBuyMaxPct` (100 %) des eigenen Werts, Nettoschulden danach höchstens `firmBuyMaxLev` (3,5) × EBITDA, Computerfirma bis
  `firmBuyMaxMcap` (800 Mio. €), ein Kauf je Saison. Nach dem Kauf: Wert der Käuferin = vorher + fairer Wert des Ziels −
  Kaufpreis, dazu Integrationskosten 0,5 Quartalsgewinne des Ziels und Synergien (gleiche Branche +2 bis +12 %, benachbart
  −4 bis +8 % des übernommenen Gewinns) über zwei Quartale. Der Aufschlag ist also bezahlter Firmenwert und senkt den
  eigenen Wert; der Verkäufer erhält ihn in bar, aber nur bis 10 % zwischen Freunden und nie vom selben Anschluss.
  Kalibrierung: Der Deckel von zunächst 60 % des eigenen Werts verhinderte in der Simulation jeden Kauf, weil frisch
  notierte Firmen kaum größer sind als Startups; daher 100 %.

**Messung:** `node scripts/firmsim.mjs --years 2 --seeds 4 --per 3 --jobs 2 --strats
vorsichtig,macher,produktpfleger,personaljaeger,aufkaeufer,ausschuetter,hinundher` (12 Firmen je Strategie, WIBO-10 +39,8 %
im Mittel über zwei Jahre). Neue Strategien in `firmbot.js`: produktpfleger (wie macher, Relaunch in später Reife oder
Rückgang, Technikleitung), personaljaeger (wie macher, alle drei Posten, wirbt ab), aufkaeufer (wie macher, ein Zukauf je
Saison zum günstigsten Ziel). Alle Strategien nehmen Kaufangebote ab 20 % Aufschlag an und halten starke Leute.

| Strategie | Ø | Median | P10 | P90 | Verlust | Produkte | Schlüsselp. | Zukäufe | Meilensteine |
|---|---|---|---|---|---|---|---|---|---|
| Vorsichtig | +26,5 % | +13,8 % | −4,2 % | +68,5 % | 25 % | 0,0 | 0,0 | 0 | 3,4 |
| Macher | +17,2 % | +9,2 % | −28,3 % | +68,1 % | 50 % | 1,8 | 0,0 | 0 | 4,6 |
| Produktpfleger | +23,1 % | +4,4 % | −26,5 % | +90,8 % | 42 % | 2,3 | 1,0 | 0 | 4,9 |
| Personaljäger | +2,9 % | −3,9 % | −14,1 % | +25,8 % | 58 % | 2,6 | 3,0 | 0 | 6,1 |
| Aufkäufer | +12,3 % | +8,6 % | −32,5 % | +64,8 % | 33 % | 1,5 | 0,0 | 0,08 | 3,2 |
| Startup schüttet aus | +10,9 % | +11,6 % | +6,3 % | +16,8 % | 8 % | – | – | – | 1,7 |
| Nachschuss + Ausschüttung | +11,8 % | +12,0 % | +8,1 % | +15,3 % | 0 % | – | – | – | 1,9 |

**Ergebnisse:**

- **Keine Tiefen-Strategie schlägt die einfache Führung.** Produktpfleger −4,8, Personaljäger −13,1, Aufkäufer −0,6 Punkte
  Median gegen Macher; alle liegen unter „vorsichtig“. Mehr Aktivität bringt mehr Streuung (P90 Produktpfleger +91 %),
  aber keinen sicheren Vorsprung.
- **Schlüsselpersonen sind kein Geldautomat:** drei Leute kosten Gehalt und Antrittsgeld; die Wirkung (vor allem bessere
  Projektchancen) holt das in zwei Jahren nicht auf. Personaljäger führen bei den Meilensteinen (volle Mannschaft), was
  in der Rangliste höchstens 25 Punkte bringt.
- **Zukäufe sind selten** (1 Kauf in 12 Aufkäufer-Firmen über zwei Jahre): Es braucht ein Startup in derselben oder einer
  benachbarten Branche, dessen Gründer annimmt, und genug Bonität. Der bezahlte Aufschlag (Ø 344 € je Firma im
  Spielermaßstab) drückt den Wert der Käuferin, wie vorgesehen.
- **Relaunches** fielen in zwei Jahren nicht an: Produkte erreichen frühestens nach etwa acht Quartalen die späte Reife.
- **Verkaufte Startups:** Die Gründer erhalten den Kaufpreis in bar; Missbrauch zwischen Freunden ist auf 10 % Aufschlag
  begrenzt, vom selben Anschluss blockiert (Befund für die Spielleitung).

**Grenzen:** n = 12 je Strategie, Streuung größer als die Abstände. Abwerben zwischen Mitspielern und der Kauf von
Computerfirmen (kleinste notierte über 600 Mio. €) kommen in der Simulation kaum vor; beides ist in
`src/firmdepth.test.js` geprüft. Ein Lauf über vier Jahre würde Relaunch und Rückgang messen.
## 21. Index-Saisonrendite, Kurssprünge, Wochenende und Krypto (2026-12-05, Basis 0.76.0)

**Anlass:** Ein Reviewer sah den WIBO-10 in einer Saison bei +17 % und Nebenwerte mit Tagessprüngen über 15 %. Auf dem
Live-Server standen am Samstag, 05.12., alle Indizes im Wochenendhandel 4,5–5,8 % unter dem Freitagsschluss (fast alle
Werte rot), und WiboCoin fiel an einem Tag um rund 40 %.

**Werkzeuge:** `scripts/balance-years.mjs` kann jetzt `--mode hybrid|realtime|turbo` und `--day-ms` (echter Takt) und
misst zusätzlich die Indexrendite je Saison sowie Tagessprünge je Börsenwert-Drittel (Anteil Kurslücke, Anteil
Zahlentage, größter Sprung je Aktie und Saison). `scripts/balance.mjs --server` rechnet mit den Standardwerten des
laufenden Servers statt der Testwerte. Für Wochenende und Krypto gab es eigene Läufe mit echtem Kalender (Freitag →
Montag, 20-s-Takt bzw. Spieltakt), die nicht im Repository liegen.

### Befund und Ursachen

1. **Index je Saison** (vorher): Turbo Ø +6,8 % (24 Läufe, SD 8,6 %), Hybrid Ø +2,7 % (96 Saisons, SD 6,0 %), Echtzeit
   Ø +4,5 % (24 Saisons, SD 8,4 %), Hybrid im echten 2-s-Takt Ø +1,8 % (3 Saisons). Der Index wächst um rund 11 % je
   Spieljahr. Turbo packt 0,625 Spieljahre in eine Saison, Hybrid 0,24, daher die höhere Saisonrendite im Turbo. +17 %
   liegt im Turbo etwa 1,2 Standardabweichungen über dem Mittel und kommt in rund jeder zehnten Saison vor. Die Ziele
   (3–8 % im Mittel, Verlustsaisons möglich) waren damit schon erfüllt; eine allgemeine Drift-Bremse wäre falsch.
   Gefunden und behoben wurde eine planbare Kurslücke: Der Konsens rückte erst am Zahlentag um das erwartete Wachstum
   (g/4) vor, gleichzeitig sank das Wachstum Richtung 3 % und mit ihm das KGV. Bei Wachstumswerten sprang der innere
   Wert so an jedem Zahlentag um bis zu 5 %, vorhersehbar und ohne Überraschung.
2. **Tagessprünge:** 60–70 % aller Sprünge über 12 % fallen im Hybrid und Turbo auf Zahlentage (Echtzeit 45 %), meist
   als Eröffnungslücke. Im
   Zeitraffer (ein Handelstag = 60 s) unterscheiden sich kleine und große Werte kaum. Im echten Takt springen Nebenwerte
   deutlich öfter: Die Bots handeln feste Stückzahlen, die Markttiefe ist bei Nebenwerten aber nur halb so groß
   (`liq` ≈ 0,5), daher doppelter Kursimpuls je Order. Im echten Hybrid-Takt lag die Ist-Volatilität der Nebenwerte
   beim 2,5-Fachen des Ziels (große Werte 2,1-fach), am Zahlentag bewegten sie sich im Mittel um 8,0 % (große 5,7 %).
3. **Wochenende:** Ohne Nachrichten bleibt der Abend- und Wochenendhandel ruhig. Nachrichten verschieben den fairen Wert
   aber rund um die Uhr, die Rückkehr zum inneren Wert läuft dagegen fast nur im Handel. Bei geschlossener Börse
   stapeln sich die Stimmungsschocks deshalb über zweieinhalb Tage ohne Gegenbewegung. Nachgestellt mit einem
   „Nachrichtensturm“ (drei negative Meldungen je Stunde von Freitagabend bis Montag): Index −1,9 % am Samstag 17 Uhr,
   −3,95 % zur Montagseröffnung, 83–88 % der Werte rot.
4. **Krypto:** Fünf Dinge schaukeln sich auf. (a) Ein Krypto-Ereignis verschiebt den Hype um ±0,12 … ±0,46 (log.),
   also bis −37 % auf einen Schlag; am Wochenende kommt im Mittel alle 8 Stunden ein Wochenend-Ereignis
   (±0,13 … ±0,31) dazu. (b) Jeder Schub vervielfacht die Varianz (bis Faktor 4), und die klingt nachts und am
   Wochenende nur mit der verlangsamten Nachtuhr ab – WiboCoin lief dann tagelang mit doppelter Volatilität.
   (c) Die Panik-/FOMO-Bots vergleichen mit dem Schluss des letzten Handelstags. Am Wochenende rollt der nicht weiter:
   Stand WiboCoin 3 % darüber (darunter) bei guter (schlechter) Stimmung, kauften (verkauften) sie in jedem Takt,
   rund 45.000 Coins je halbe Stunde, und hielten den Kurs stundenlang am Impulsdeckel von +15 % (−15 %).
   (d) Der Market Impact klang nachts ebenfalls mit der Nachtuhr ab, die Bots handeln aber im selben Takt wie tagsüber;
   nachts pendelte der Kurs so um ±5–7 % um den fairen Wert. (e) Die langsame Stimmungsdrift (Standardabweichung
   0,35, Halbwertszeit 40 Tage) allein bringt 6,5 % je Handelstag. Gemessen (Hybrid, 6 × 21 Kalendertage, 20-s-Takt):
   Tages-SD 18,5 %, an 30 von 126 Tagen mehr als 20 %, Extremtage −47,9 % und +89,5 %, Wochenendtage im Median
   16,5 %. Im echten Hybrid-Takt (balance.mjs) kam WiboCoin auf 151–305 % Ist-Volatilität und größte Tage von 20–55 %.

Geprüft und verworfen: `pullHalfLifeDays` 10 → 14 (verlängert nur, wie lange ein Nachrichtenschock nachwirkt, an den
Tagessprüngen ändert es fast nichts); marktneutrale Gesetze (die Kosten für den Haushalt sind schon modelliert, Hybrid
fiele unter 3 %); ein Preisband in der Eröffnungsauktion an Zahlentagen (verschiebt die Bewegung nur in den
Fortlauf, der Schluss-zu-Schluss-Sprung bleibt).

### Änderungen

| Stelle | vorher | nachher | Einstellung (Standard) |
|---|---|---|---|
| `fundamentals.growthAccrual` | Wertsprung am Zahlentag um g/4 und den sinkenden Wachstumsaufschlag | wächst täglich gleichmäßig zwischen den Zahlen ein, am Zahlentag wirkt nur die Überraschung | `growthAccrual` (an; Tests aus) |
| `exchange.js` Market Impact | Nebenwerte: Impuls ∝ 1/liq | Impuls ∝ liq^0,5 / liq, also für liq 0,5 nur 71 % | `smallCapImpact` 0,5 (Tests 0) |
| `economy.newsImpact` bei geschlossener Börse | volle Wirkung, kein Deckel | halbe Wirkung, Summe je Wert seit Handelsschluss höchstens ±3 % (log.); Krypto ausgenommen | `closedNewsImpact` 0,5, `closedNewsCap` 0,03 (Tests 1 / 0) |
| `assets.cryptoEvent` | volle Katalogstärke | halbe Stärke | `cryptoEventScale` 0,5 (Tests 1) |
| `assets.hype` | jeder Schub voll | gleitender Saldo aller Hype-Schübe (Halbwertszeit ein Kalendertag, Turbo ein Handelstag), höchstens ±0,12 je Richtung; Gegenbewegungen frei | `cryptoHypeCap` 0,12 (Tests 0) |
| `assets.hype` Varianzaufschlag | 1 + 8 × Schubgröße (höchstens ×4) | 1 + 4 × Schubgröße | `cryptoHypeVol` 4 (Tests 8) |
| `bots.panic` | auch bei geschlossener Börse gegen den letzten Handelsschluss | Krypto: nur während des Börsenhandels (dann mit täglich neuem Bezugskurs) | – |
| `economy.step` bei geschlossener Börse | Krypto-Impact klingt mit der Nachtuhr ab (Faktor 0,35) | klingt in echter Zeit ab | – |
| `assets.stepOne` Krypto-Drift | fest 0,35 | 0,2 | `cryptoDriftSd` 0,2 (Tests 0,35) |

Die Testwerte bleiben bei den alten Regeln, weil die Vorher-Nachher-Prüfung (`prt2margin.test.js`) feste Kursfolgen
vergleicht und mehrere Tests sonst von der Uhrzeit abhingen (Wochenende = Börse zu). `balance18.test.js` prüft die neuen
Regeln mit festen Werten.

### Messung vorher → nachher

**Index je Saison** (Zeitraffer, ein Handelstag = 60 s, alle Bausteine des Servers an; vorher = Stand 0.76.0):

| Modus | Läufe | vorher Ø (SD, P(Verlust)) | nachher Ø (SD, P(Verlust)) |
|---|---|---|---|
| Hybrid (20 Handelstage) | 2 × 8 Läufe × 3 Jahre, je 96 Saisons | +2,7 % (6,0 %, 31 %); Seeds 9–16 ohne `growthAccrual` +2,7 % | Seeds 1–8 +1,7 % (6,5 %, 38 %), Seeds 9–16 +3,7 % (6,3 %, 31 %) |
| Echtzeit (65 Handelstage) | 8 × 1 Jahr, 24 Saisons | +4,5 % (8,4 %, 33 %) | +4,5 % (5,8 %, 21 %) |
| Turbo (20 Handelstage) | 24 × 1,375 Jahre, 48 Saisons | +6,8 % (8,6 %, 21 %) | +6,1 % (9,0 %, 31 %) |
| Turbo, echter Takt (Tag = 15 min) | 18 × 0,65 Jahre | +9,2 % | +10,1 % |
| Hybrid, echter 2-s-Takt (`balance.mjs --only season`) | 3 Saisons | +1,8 % (−5,7 … +8,1 %) | +1,9 % (−3,1 … +5,7 %); Zwischenstand ohne die Krypto-Änderungen +3,5 % (+1,8 … +5,1 %) |

Die Unterschiede liegen im Rauschen: Dieselben Seeds laufen nach jeder Änderung anders (Konjunktur, Rezessionen), daher
der Vergleich mit frischen Seeds mit und ohne `growthAccrual` (Hybrid, Seeds 9–16: Jahresrendite +11,6 % ohne,
+15,1 % mit). Der erwartete Wert des Index ändert sich durch das Einlaufen des Wachstums nicht, nur der Zeitpunkt: Was
vorher am Zahlentag auf einen Schlag kam, wächst jetzt über das Quartal zu.

**Tagessprünge** (größter Schluss-zu-Schluss-Sprung je Aktie und Saison, Anteil unter 15 %; Nebenwerte = unteres
Börsenwert-Drittel):

| Modus | klein vorher → nachher | mittel | groß | Sprünge > 12 % je 1.000 Aktientage, klein |
|---|---|---|---|---|
| Hybrid, Zeitraffer (Seeds 1–8 / 9–16) | 91 % → 89 % / 92 % | 92 % → 91 % / 92 % | 92 % → 93 % / 93 % | 10,6 → 12,6 / 9,9 (Seeds 9–16 ohne `growthAccrual`: 11,0) |
| Echtzeit, Zeitraffer | 86 % → 90 % | 86 % → 88 % | 89 % → 93 % | 4,2 → 4,0 |
| Turbo, Zeitraffer | 78 % → 79 % | 78 % → 80 % | 84 % → 85 % | 27,3 → 28,9 |
| Turbo, echter Takt (18 Läufe) | 74 % → 76 % | 77 % → 79 % | 83 % → 85 % | 35,3 → 28,4 (> 15 %: 16,1 → 12,8) |
| Hybrid, echter 2-s-Takt (3 Saisons, Nebenwerte = liq < 1; zwei Läufe nachher) | 88 % → 90 % / 94 % | – | 90 % → 93 % / 90 % | Zahlentag Ø \|Δ\| 8,0 % → 6,7 % / 6,3 % (große Werte 5,7 % → 6,7 % / 5,8 %); Ist-/Zielvolatilität 2,5 → 2,0 / 2,3 (große 2,1 → 2,1 / 2,2) |

Im Zeitraffer hat die Markttiefe kaum Gewicht, dort ändert sich wenig. Im echten Takt springen Nebenwerte mit dem
gedämpften Impuls rund 20 % seltener über 12 % und nähern sich den großen Werten an. Zahlentage bleiben spürbar: Die
mittlere Bewegung am Zahlentag liegt weiter bei 4–5 % (sonst 2,4–4 %), Überraschungen von 10 % und mehr bewegen den
Kurs zweistellig. Im Turbo bleibt der größte Sprung öfter über 15 %, weil eine Turbo-Saison 2,5 Quartalsberichte und
0,6 Spieljahre Schätzungsänderungen enthält (je Handelstag 2,65 % statt 1,64 % im Hybrid). Wer das ändern will, senkt
`fundIdioSd`; das verringert aber auch die Streuung der Einzelwerte über ein Spieljahr.

**Wochenende** (Hybrid, echter Kalender, Freitag 07:00 bis Montag nach der Eröffnung, 6 Seeds je Szenario; Index und
Anteil roter Werte gegenüber dem Freitagsschluss):

| Szenario | Zeitpunkt | vorher | nachher |
|---|---|---|---|
| Nachrichtensturm (3 negative Meldungen je Stunde) | Freitag 22 Uhr | −1,51 % (min −1,99 %), 80 % rot | −0,62 % (min −1,02 %), 64 % rot |
| | Samstag 17 Uhr | −1,94 % (min −3,01 %), 83 % rot | −1,03 % (min −1,89 %), 69 % rot |
| | Sonntag 18 Uhr | −2,84 % (min −4,04 %), 82 % rot | −1,25 % (min −2,81 %), 65 % rot |
| | Montag nach Eröffnung | −3,95 % (min −5,52 %), 88 % rot | −2,06 % (min −3,23 %), 69 % rot |
| gemischte Nachrichtenlage (15 Quellen) | Samstag 17 Uhr | +0,15 % (min −1,13 %), 44 % rot | +0,43 % (min −0,06 %), 44 % rot |
| | Montag nach Eröffnung | +0,66 % (min −1,81 %), 45 % rot | +1,13 % (min −0,68 %), 44 % rot |

Der Deckel von 3 % je Wert begrenzt, wie weit Nachrichten allein den Wochenendkurs treiben; der Rest ist die gedämpfte
Kursbewegung des Abendhandels. Am Montag wirken Meldungen der Vorbörse wieder voll, dort setzt die Eröffnungsauktion den
Kurs. −5 % am Samstag wie auf dem Live-Server sind damit nur noch mit echten Kursänderungen (Gesetze, Zinsentscheid in
der Woche davor) zu erreichen, nicht mehr mit Meldungen allein.

**Krypto** (WiboCoin, Hybrid, echter Kalender, Mitternacht zu Mitternacht; 20-s-Takt 6 Seeds × 21 Kalendertage, echter
2-s-Takt 6 Seeds × 5 Kalendertage Donnerstag bis Montag):

| Kennzahl | vorher 20 s | nachher 20 s | vorher 2 s | nachher 2 s |
|---|---|---|---|---|
| Tages-SD | 18,5 % | 7,8 % | 14,8 % | 8,2 % |
| Median \|Δ\| Werktage / Wochenendtage | 8,5 % / 16,5 % | 4,2 % / 5,4 % | 9,3 % / 15,0 % | 4,5 % / 5,2 % |
| 90 %- / 99 %-Quantil \|Δ\| | 31,8 % / 63,9 % | 13,3 % / 19,6 % | 23,6 % / 36,1 % | 14,2 % / 24,7 % |
| Tage über 20 % | 30 von 126 | 2 von 126 | 7 von 30 | 2 von 30 |
| schlechtester / bester Tag | −47,9 % / +89,5 % | −16,5 % / +22,0 % | −30,3 % / +35,0 % | −13,3 % / +28,0 % |
| Spanne Hoch/Tief eines Tages (Median) | 19,2 % | 13,7 % | 29,4 % | 17,8 % |

Im Saisonlauf mit echtem 2-s-Takt (`balance.mjs --only season`, 3 Saisons; „Tag“ = Handelstag, der Montag enthält also
das ganze Wochenende) sank die Ist-Volatilität von WiboCoin von 151–305 % auf 122–187 %, der größte Handelstag von
20–55 % auf 13–32 %.

Krypto bleibt der unruhigste Wert im Spiel (Tages-SD rund 8 %, Aktien 2–3 %); Tage über 20 % kommen etwa einmal im
Monat vor, statt mehrmals je Woche.

**Weitere Kennzahlen** (Hybrid 8 × 3 Jahre, vorher → nachher Seeds 1–8 / Seeds 9–16; Echtzeit 8 × 1 Jahr):

| Kennzahl | Hybrid vorher | Hybrid nachher | Echtzeit vorher → nachher |
|---|---|---|---|
| Splits / Zusammenlegungen je Jahr | 1,9 / 0,1 | 1,3 / 0,3 · 1,2 / 0,3 | 0,3 → 0,9 (Splits) |
| Firmenausfälle je Jahr | 0,3 | 0,6 · 0,7 | 0,9 → 0,5 |
| Rating hoch / runter je Jahr | 5,8 / 4,3 | 5,3 / 5,8 · 5,5 / 4,6 | 8,6 / 4,3 → 7,5 / 3,9 |
| Rückzüge je Jahr | 2,4 | 2,3 · 2,2 | 5,5 → 5,0 |
| Einzelaktien klein p10 / Median / p90 (Jahr) | −20 % / +9 % / +49 % | −30 % / +2 % / +41 % · −24 % / +5 % / +44 % | −24 % / +7 % / +51 % → −20 % / +6 % / +47 % |
| Einzelaktien Jahresvola Median (w10 / mid / small) | 33 / 32 / 33 % | 33 / 32 / 34 % · 33 / 31 / 34 % | 47 / 44 / 49 % → 47 / 43 / 50 % |
| Rivalen gegenüber Index (Viktor / Stefan) | +2,1 / +1,2 % | +2,2 / +2,2 % · +0,4 / −0,3 % | +9,6 / +9,5 % → +8,4 / +9,2 % |

Der schwächere Hybridlauf (Seeds 1–8, mit zwei Rezessionsjahren) zieht Ratings und Einzelrenditen nach unten; mit
frischen Seeds (9–16) liegen sie wieder beim alten Stand (Ratings runter 4,9 ohne / 4,6 mit `growthAccrual`,
Ausfälle 0,3 / 0,7). Spielerfirmen (`firmsim.mjs --years 1 --seeds 4 --per 4`, mit und ohne die neuen Regeln): keine
Pleite, keine Strategie dominiert; Pump gegenüber ehrlichem Verkauf im Median +5,7 bzw. +3,7 Punkte (bei 16 Firmen je
Strategie im Rauschen; Abschnitt 17 mit 2 Jahren: −19,6 Punkte). Dividenden sind nicht betroffen (der aufgelaufene
Dividendenanteil liegt außerhalb des Wachstumsfaktors).

### Offene Punkte

- Hybrid liegt mit Ø 2,7 % je Saison an der Untergrenze des Ziels. Eine höhere Grunddrift hebt den Turbo gleich mit
  (dort 0,6 Spieljahre je Saison) über 8 %. Wer nachsteuern will: Drift je Handelstag statt je Spieljahr festlegen.
- Turbo: größter Tagessprung je Saison bei Nebenwerten zu 76–79 % unter 15 % (Hybrid und Echtzeit ≈ 90 %).
- Die Wochenend-Messung nutzt nachgestellte Nachrichtenlagen; die echte Live-Lage (Sprachmodell-Auswertung) kann
  stärker sein, der Deckel von 3 % gilt aber für jede Meldung.
- Im echten Hybrid-Takt liegt die Ist-Volatilität aller Aktien beim Doppelten des Ziels (Zeitraffer: 1,0). Verdächtig
  sind die Panik-/FOMO-Bots, die auch bei Aktien ab 3 % Tagesbewegung und deutlicher Stimmung in jedem Takt handeln,
  bis der Impulsdeckel (±15 %) erreicht ist. Für Krypto ist das jetzt außerhalb des Handels abgestellt; für Aktien
  wäre es eine eigene Messung wert.
- Firmenausfälle lagen in den Läufen nachher etwas höher (0,6–0,7 statt 0,3 je Jahr, Spanne 0–3 wie vorher); der
  Vergleich mit und ohne `growthAccrual` auf denselben Seeds zeigt 0,3 gegen 0,7, bei 24 Spieljahren ist das noch im
  Rauschen der Konjunktur, sollte aber beobachtet werden.

## 22. Nur noch Echtzeit: Firmen-Takt, Volatilität, Panik-Händler (2026-12-05, Basis 0.87.0)

**Anlass:** Seit 0.88 wird nur noch im Echtzeit-Kalender gespielt (Spieljahr 252 Handelstage, Quartal 63, Saison 91 Tage).
Hybrid und Turbo bleiben als interne Uhren für Tests und Messläufe. Zu prüfen waren der Takt der Spielerfirmen (bisher
fielen alle Projektentscheidungen auf den Quartalsbericht, also höchstens alle 63 Handelstage), die Volatilität im echten
2-s-Takt (rund doppelt so hoch wie das Ziel), Firmenausfälle, Index je Saison und die Karrierepunkte.

**Werkzeuge:** `balance.mjs --only season --mode realtime --server --seeds 4 --tage 21` (echter Kalender, 2-s-Takt, 15
Handelstage je Lauf), `balance-years.mjs --mode realtime --years 1 --seeds 8` (Zeitraffer, Standard jetzt Echtzeit),
`firmsim.mjs` (Standard jetzt Echtzeit; neu gemessen: Anlässe zum Entscheiden je Firma und Saison, längste Pause ohne
Anlass, Produkte im Rückgang, Relaunches, ausgelaufene Produkte). `firmsim` rechnete bisher mit `seasonDays` von weniger
als einem Handelstag (jede Saison dauerte einen Tag); jetzt 65 Handelstage (Echtzeit) bzw. 20 (Hybrid).

### Befund und Ursachen

1. **Volatilität:** Das Grundrauschen des fairen Kurses ist je 252 Handelstage gerechnet, die Fehlbewertung kehrte mit
   15 Tagen Halbwertszeit zurück. Im Hybrid-Kalender (Spieljahr 84 Tage) ergab das zusammen mit Kursbildung, Nachrichten
   und Zahlen gerade die Zielvola (Abschnitte 14–21: Ist/Ziel ≈ 1,0); das Grundrauschen trug davon nur etwa 0,64. Im
   Echtzeit-Kalender zählt jeder Tag als 1/252 Jahr, dieselben Tagesbewegungen ergeben also das √3-Fache: Ist/Ziel 1,86
   (echter Takt) bzw. Jahresvola Median 47 / 44 / 49 % (Zeitraffer, Hybrid 33 / 32 / 33 %). Die Panik-/FOMO-Händler
   verstärkten das im echten Takt: Sie handelten ab 3 % Tagesbewegung in jedem der rund 15.000 Takte eines Tages.
   Diagnose mit fast abgeschalteter Panik (`panicDayDepth` 0,01, 2 Seeds): Ist/Ziel 1,65 – die Panik erklärt also nur
   einen Teil, der größere Teil ist die Umrechnung auf das längere Spieljahr.
2. **Firmen-Takt:** Eine Firma ohne Krise hatte zwischen zwei Quartalsberichten nichts zu entscheiden; Krisen kamen im
   Mittel 0,5 je Quartal, Bewerber und Abwerben je Quartal.
3. **Firmenausfälle** (Zeitraffer, je Spieljahr): vorher 0,6 (8 Jahre), nachher 0,4 und 0,6 (je 8 Jahre). Geprüft wird
   unverändert je Quartalsbericht, also viermal je Spieljahr in jedem Kalender; der Unterschied zu 0,3 im Hybrid liegt
   bei 8–24 Spieljahren im Rauschen der Konjunktur (Poisson ±0,2). Keine Änderung, weiter beobachten.

### Änderungen

| Stelle | vorher | nachher | Wirkung |
|---|---|---|---|
| `settings.js` `volCore` (neu, Preset) | 1 | Echtzeit 0,58 (= √(84/252)), Hybrid/Turbo 1 | Grundrauschen je Spieljahr wie im kalibrierten Hybrid |
| `settings.js` `misHalfLifeDays` (neu, Preset) | 15 | Echtzeit 45, Hybrid/Turbo 15 | Fehlbewertung kehrt im selben Anteil des Spieljahres zurück |
| `bots.panic`, `panicDayDepth` (neu) | in jedem Takt bis zum Impulsdeckel | höchstens 1 × Markttiefe je Wert und Handelstag (Tests 0) | Panik wirkt wie im Zeitraffer: ein begrenzter Schub je Tag |
| `firmops.stageWindow` / `decideDue` | Stufe endet am Quartalsbericht | eigene Laufzeit je Stufe: mittel/normal Forschung 0,75, Test 0,7, Markteinführung 0,6 Quartale (Pharma 1 / 1,15 / 1,25), × Umfang (klein 0,7, groß 1,3) × Budget (knapp 1,2, hoch 0,8) × Zufall ±20 %, mindestens 3 Tage; Entscheidung am eigenen Tag, Zwischenbericht zur Halbzeit | Entscheidungen über das Quartal verteilt; Gewinnwirkung weiter verzögert über die Zahlen |
| Krisentakt (`crisisPeriod`) | je Quartal | je höchstens 42 Handelstage (≈ 2 Monate) | rund alle vier Monate eine Krise |
| Bewerber, Abwerben (`monthKey`) | je Quartal | je Firmenmonat (21 Handelstage) | Personal bewegt sich zwischen den Berichten |
| `firmIpoMinQuarters` | 2 | 1 (Tests 2) | Börsengang nach dem ersten Quartal (≈ 3 statt 6 Monate) |
| Rivalen-Kaufangebot (`firmbot.askPremium`) | Annahme ab 20 % Aufschlag | 10–50 % je nach Wachstum, Produkten, Projekten, Verlust/Bonität und fester Eigenart | kein pauschaler Rabatt mehr, schwache Rivalen sind billiger |

Unverändert blieben Lohn, Produktpflege, Vorstandssitzung, Preiskampf, Förderauflagen (je Quartal), Pressemitteilungen
(alle 5 Tage), Zwischenstand (monatlich), Zukauf und Investorentag (je Saison) und der Meilenstein „4 Quartale“ (ein
Jahresziel, das in Echtzeit ein echtes Jahr dauert – als Langzeitziel gewollt).

### Messung vorher → nachher

**Echter Takt** (`balance.mjs --only season --mode realtime --server --seeds 4 --tage 21`, 15 Handelstage je Lauf):

| Kennzahl | vorher | nur Panik-Budget | nachher (Panik-Budget + Kalender) |
|---|---|---|---|
| Aktien Ist-/Ziel-Vola, Median (Mittel) | 1,86 (1,95) | 1,56 (1,65) | **1,16 (1,21)** |
| Anleihen Ist-Vola Median | 33 % | 21 % | 20 % |
| WIBO-10 Tages-SD | 1,27 % | 1,08 % | 0,88 % |
| Volatilitätsunterbrechungen je Lauf | 99,5 | 49,8 | 8,8 |
| WIBO-10 Rendite je Lauf (15 Tage) | +2,9 % | +3,7 % | +0,3 % (−2,2 … +5,4 %) |

**Zeitraffer** (`balance-years.mjs --mode realtime --years 1 --seeds 8`, dieselben Seeds):

| Kennzahl | vorher | nachher |
|---|---|---|
| Jahresvola Einzelaktien Median w10 / mid / small | 47 / 44 / 49 % | 35 / 34 / 36 % (Hybrid-Stand: 33 / 32 / 33 %) |
| WIBO-10 Jahresrendite Ø / Vola | +9,4 % / 20 % | +12,8 % / 17 % |
| WIBO-10 je Saison (65 Tage) Ø, Median, SD | +2,6 %, +2,5 %, 5,9 % | +2,4 %, +1,2 %, 5,5 % (nur Panik-Budget: +3,6 %) |
| Tagesbewegung p99 | 9,4 % | 6,8 % |
| Firmenausfälle je Jahr | 0,6 | 0,6 (nur Panik-Budget: 0,4) |
| Rivalen Viktor / Stefan gegenüber Index | +9,9 / +12,1 % | +2,8 / +2,8 % |

Die Index-Saisonrendite liegt mit Ø 2,4–3,7 % je nach Lauf (SD 5,5–8 %, n = 24) an der Untergrenze des Ziels von 3–8 %;
der Index wächst um 9–13 % je Spieljahr, eine Saison ist ein Viertel davon. Wie in Abschnitt 21 begründet, gibt es keine
zusätzliche Drift.

**Spielerfirmen** (`firmsim.mjs`, Echtzeit, Stand mit Panik-Budget, vor `volCore`):

- 1 Jahr, 4 Seeds × 2 Firmen je Strategie (168 Firmen): keine Pleite. Je Firma und Saison 1,9 Anlässe zum Entscheiden
  (Projektentscheidungen 0,5, Zwischenberichte 0,5, Krisen 0,86) neben 1,0 Quartalszahlen; Projektentscheidungen fallen
  zu 99 % auf verschiedene Tage. Vorher konnte eine Projektfirma nur an den 4 Berichtstagen je Jahr entscheiden.
- 4 Jahre, 2 Seeds × 1 Firma je Strategie: 1,5 Anlässe je Saison; Produkte am Ende Macher 3,0, Produktpfleger 4,0
  (0,5 Relaunches), Aufkäufer 4,0. **Kein Produkt erreichte in 4 Jahren den Rückgang**: Die Reife dauert bis Quartal 10
  nach der Einführung (`PROD_MATURE`), im Echtzeit-Kalender also 2,5 Jahre. Relaunch spielt damit erst nach Jahren eine
  Rolle (offener Punkt).
- Rangfolgen bei 8 bzw. 2 Firmen je Strategie sind verrauscht (Median-Unterschiede bis ±30 Punkte im 1-Jahres-Lauf,
  bis ±100 im 4-Jahres-Lauf). Ad-hoc-Pump gegen ehrlich: +24 Punkte (1 Jahr) bzw. −82 Punkte (4 Jahre); Pump gegen
  ehrlich verkaufen +0,6 bzw. +36 Punkte. Eine durchgehend dominante Strategie zeigt sich nicht; die Stichprobe reicht für
  eine Aussage zu Missbrauch im Echtzeit-Kalender aber nicht (offener Punkt).

### Karrierepunkte (`career.js`)

Je Saison höchstens 150 Punkte; erreichbar sind brutto etwa 180 (Gesamtwertung bis 60, Liga bis 38, Rendite gegen den
Index bis 25, Saisonziele 6 je Ziel, Battles/Turniere bis 20, Firma bis 20). Im Echtzeit-Kalender dauert eine Saison
91 Tage: Die Rendite-Streuung je Saison ist größer als im Hybrid (Rivalen 3–8 % SD gegenüber dem Index), 20 Punkte
Vorsprung bleiben trotzdem eine Spitzenleistung. Battles und Turniere sind gedeckelt (5 Siege bzw. 2 Turniere), mehr
Gelegenheiten in 91 Tagen verschieben daher nichts. Eine gute Saison bringt etwa 60–90 Punkte; der Deckel greift nur
bei nahezu allem. Die Jahreswertung über vier Saisons ist jetzt ein echtes Jahr; die Ränge (Börsenlegende ab 1.500)
brauchen bei 80 Punkten je Saison rund fünf Jahre. Gewichte und Deckel bleiben.

### Offene Punkte

- Produktlebenszyklus in Quartalen: Rückgang frühestens 2,5 Jahre nach der Markteinführung. Vorschlag: `PROD_MATURE`
  auf 6 Quartale und `PROD_CARE.ext` auf 3 senken – vorher den Erwartungswert der Projekte neu messen (Abschnitt 20).
- Firmen-Simulation mit dem endgültigen Stand (`volCore`) und größerer Stichprobe wiederholen (Missbrauch, Dominanz).
- Restliche Mehr-Vola im echten Takt (Ist/Ziel 1,16) kommt aus Kursbildung und Nachrichten; im Rahmen.
- Firmenausfälle (0,4–0,6 je Jahr) weiter beobachten.

## 23. Kein Kurs ohne Handel: Indikation, Eröffnungslücke, außerbörslich (2026-12-06, Basis 0.89)

**Anlass:** Bisher lief der Kurs (`s.last`) nach Handelsschluss mit der Quote des Market Makers mit – auch in der Nacht
und am Wochenende, ohne dass ein einziges Stück gehandelt wurde. Stops, Knock-outs, Kursalarme, Depotwert, Index und
Ranglisten reagierten damit auf Kurse, die es an keiner Börse gab.

**Regeln seit 0.90** (`server/src/offex.js`, Client `public/js/offex.js`, Architektur in `docs/ARCHITEKTUR.md`):

1. **Ohne Handel steht der Kurs.** `s.last` ändert sich nur durch echte Abschlüsse (fortlaufender Handel, Auktionen,
   Abend-/Wochenendhandel mit dem Market Maker). Gilt für Aktien, ETFs/Fonds, Anleihen, Rohstoffe und Derivate;
   Krypto (`allDay`) handelt rund um die Uhr und ist ausgenommen.
2. **Vorbörsliche Indikation.** Was nachts passiert (Meldungen, Zahlen, Bewegung des fairen Werts), zeigt
   `indication(g, s)`: Mitte der Abendquote bzw. `fair · e^imp`, als „Indikation 10,42 € (+1,8 %)“ gegenüber dem Kurs.
   Sichtbar in Kursliste, Firmenansicht, Depot (dezent), Index-Kacheln (`index.ind`) und im Morgen-Briefing.
3. **Eröffnungslücke.** Die bestehende Eröffnungsauktion macht die Indikation zum Kurs. Stops/SL/TP, Turbo-Knock-outs,
   Margin-Prüfung und Kursalarme greifen erst danach, mit dem Eröffnungskurs. Die Meldung nennt Auslöser, Eröffnungskurs
   und Lücke („Stop-Loss zur Eröffnung ausgelöst … Eröffnungskurs 132,54 € statt Auslöser 135,10 € (Lücke −1,9 %)“). Bleibt
   ein Wert nach der Auktion unterbrochen (Volatilitätsunterbrechung), zählt seine erste fortlaufende Prüfung als Eröffnung.
4. **Außerbörslich gekennzeichnet.** Ein Abend-/Wochenendabschluss setzt `s.ah = {venue, ts}` (wird gespeichert, mit der
   Eröffnung gelöscht). Kopf, Liste und Chart zeigen „außerbörslich“; die Veränderung bezieht sich auf den offiziellen
   Schluss, der sichtbar bleibt (`ah.close`, `dayChange` = Veränderung des Handelstags).
5. **Kein Nachtkurs in Kennzahlen.** Index (`exLast`: offizieller Schluss, solange außerbörslich), Indexsparkline (nur
   Börsenzeit), Depotverlauf, Ranglisten, Battles, Turniere, Saisonwertung, Fonds und Taby rechnen mit `s.last`, das
   nachts nur noch echte Abschlüsse kennt. MCP `get_quote` nennt Indikation und außerbörslichen Kurs getrennt.

### `closedNewsImpact` / `closedNewsCap`

Beide bleiben (0,5 bzw. ±3 % log. je Wert zwischen Schluss und Eröffnung, Tests 1 / 0). Sie bewegen jetzt nicht mehr den
Kurs, sondern begrenzen, wie weit Meldungen der handelsfreien Zeit die Indikation und damit die Eröffnungslücke schieben
können. Meldungen der Vorbörse und Quartalszahlen wirken weiter voll – das ist die gewollte Lücke am Zahlentag.

**Nachtrag 0.114.1 (`openGapNewsCap`, Standard 0,06, Tests 0).** Live eröffneten an einem Montag alle Indizes mit rund −10 %,
einzelne Werte mit bis zu −23 %. Am Deckel vorbei liefen drei Kanäle: Lieferketten-Folgen (`#runCascades` zum Tagesbeginn,
±6 % je Branche), dauerhafte Angebotsschocks bei Öl und Gas (`revalue`) sowie die ungedeckelte Vorbörse. Dazu liefen
Börsen- und Branchenstimmung ohne Handel ungebremst auf ±1, denn sie klingen nur im Handel ab. Jetzt gilt:
ein Fenster je Schließzeit (Schlüssel `lastCloseAt`); Nachrichtenwirkung einschließlich Lieferketten und Vorbörse je Wert
zusammen höchstens ±6 % (log.); Angebotsschocks zählen dazu. Stimmungsimpulse wirken bei geschlossener Börse halb und
höchstens ±0,35 gegenüber dem Stand beim Schluss. Quartalszahlen bleiben ungedeckelt.

Messung (Zeitraffer, 2 Welten × 25 Handelstage, 58 Nächte, rund 5.200 Wert-Nächte, Eröffnung gegen Schluss):

| Einstellung | Median \|Lücke\| | p90 | p99 | Anteil > 3 % | WIBO-10 \|Lücke\| Ø | Nachtkurse ohne Handel |
|---|---|---|---|---|---|---|
| 0,5 / ±3 % (Standard) | 0,71 % | 3,25 % | 10,9 % | 11,2 % | 0,93 % | 0 |
| ohne Nachtmeldungen (0) | 0,63 % | 2,62 % | 11,0 % | 8,4 % | 0,72 % | 0 |
| voll, ohne Deckel (1 / 0) | 0,66 % | 2,88 % | 10,8 % | 9,5 % | 0,71 % | 0 |

Die Nachtmeldungen tragen also nur wenig zur Lücke bei (Unterschiede liegen im Rauschen der Welten); die großen Lücken
(p99 ≈ 11 %) kommen von Zahlen und Ereignissen der Vorbörse. Kein Grund, die Werte zu ändern. Die Spalte „Nachtkurse
ohne Handel“ zählt Werte, deren Kurs sich zwischen Schluss und Eröffnung ohne außerbörslichen Abschluss bewegte: 0.

**Absicherung der Eröffnungslücke (`openGapWarnPct`, Standard 5 %).** Drei Dinge sichern den Nachtrag 0.114.1 ab:

1. *Regressionstest* `server/src/opengap.test.js`: ein ganzes Wochenende im Echtzeit-Kalender (Freitag 17:20 → Schlussauktion
   → Abend, Nacht, Samstag, Sonntag → Vorbörse → Montagseröffnung) mit den Betriebswerten (0,5 / ±3 % / ±6 %, Wirkungsbudget an).
   Bis Montag früh laufen 229 negative Meldungen über `g.addNews` ein – echte Meldungen mit Quellengewicht, Folgemeldungen und
   Wirkungsbudget (`newsbudget.js`), Themen Öl, Gas, Lieferketten, Zölle, Krise, Zinsen; abends alle 20 Minuten, in der
   Vorbörse jede Minute –, dazu zwei Lieferketten-Folgen (Chips −12 %, Energie −10 %), die zum Tagesbeginn auflaufen. Geprüft:
   Nachrichtenanteil je Wert ≤ ±6 % (log.) und Anteil der handelsfreien Zeit ≤ ±3 %; Nachrichtenanteil im WIBO-10 ≤ e^0,06 − 1;
   die Zerlegung nach Ursachen passt zum Deckel-Zähler (keine Nachrichtenwirkung am Deckel vorbei); was nicht aus Nachrichten
   kommt, bleibt unter 2,5 Prozentpunkten; Börsenstimmung über −0,95, keine Branchenstimmung am Anschlag. Schwelle für die
   WIBO-10-Lücke: **7,5 %**. Begründung: Der Deckel erlaubt im Index höchstens 6,2 % aus Nachrichten (jeder Standardwert am
   Deckel); dazu kommt, was an jedem Montag ohnehin passiert (Zahlen, Ausblick, Zinserwartung, Auktion; im Zeitraffer |Lücke|
   p99 rund 3 %, aber nicht gleichgerichtet mit allen Meldungen) – gut ein Prozentpunkt Luft, klar unter den −10 % live.

   | Szenario (Seed 7) | WIBO-10-Lücke | davon Nachrichten | Lieferketten | Rest | Stimmung (tiefster Stand) |
   |---|---|---|---|---|---|
   | Standard (0,5 / ±3 % / ±6 %) | **−2,40 %** | −2,17 % | −0,14 % | −0,02 % | −0,45 |
   | ohne Dämpfung und Deckel (1 / 0 / 0) | −9,95 % | −11,9 % | −0,24 % | +2,4 % | −0,90 |

   Ohne Dämpfung und Deckel bildet das Szenario den Live-Vorfall nach (−10 %). Mit den Standardwerten schöpft die Flut den
   Deckel der handelsfreien Zeit bei fast allen Werten aus (±3 %); in der Vorbörse sättigt das Wirkungsbudget, sodass der
   Gesamtdeckel (stärkster Wert 87 %) nicht ganz erreicht wird.
2. *Invariante im Dauerlauf* (`server/test/soak-run.js`, `checkOpenGap`): Der Prüflauf schickt jeden Abend 25 negative
   Meldungen (halb echt, halb simuliert) und eine Lieferketten-Folge, jeden zweiten Tag 10 weitere in der Eröffnungsauktion,
   mit den Betriebswerten für Dämpfung und Deckel. Nach jeder Eröffnung gilt: Nachrichtenanteil je Wert ≤ `openGapNewsCap`,
   „Eröffnungslücke WIBO-10 aus Nachrichten ≤ e^cap − 1“ (6,18 %) und Ursachen-Zerlegung = Deckel-Zähler (±0,5 Punkte).
   `scripts/soak.mjs --days 20 --seed 7`: 20 Eröffnungen, größte WIBO-10-Lücke −4,19 %, größter Nachrichtenanteil −3,98 %.
3. *Hinweis an die Spielleitung* (`server/src/opengap.js`, aus `openMarket` in `game/day.js`): Nach der Eröffnungsauktion wird
   die WIBO-10-Lücke gegen den Vortagesschluss gemessen und zerlegt – in Nachrichten, Lieferketten, Rohstoffe (Angebotsschocks,
   Energielage, Erdgas, Weizen), Quartalszahlen & Fundamentaldaten (Zahlen, Gewinnserie, Unternehmensereignisse), Konjunktur &
   Zentralbank (Konjunkturdaten, Zinserwartung, Branchenausblick, Szenario) und Rest (Auktion, Orderfluss, Abendhandel,
   Rauschen). Grundlage ist ein Merkzettel in `causes.js` (`state.gap`): jede Verschiebung des fairen Werts eines WIBO-10-Werts
   zwischen Schluss und Eröffnung mit ihrer Ursache, gewichtet wie im Index (Vortagesschluss × Ausgangszahl der Aktien).
   Dazu der Deckel-Zähler (`s.closedNews.sum`, gewichtet) und die fünf stärksten Meldungen der Schließzeit nach Beitrag zum
   Index. Liegt |Lücke| ≥ `openGapWarnPct` (Gruppe „Abend & Wochenende“, 0 = aus), bekommen alle Admins eine Meldung im
   Posteingang (`kind: 'admin'`, wie die Meldungen der Systemwache), das Protokoll einen Eintrag (Akteur „Marktwache“, Aktion
   `openGap`) und die Spieler ein Marktereignis „Eröffnung deutlich schwächer/stärker: WIBO-10 −6,20 % gegenüber dem
   Vortagesschluss – vor allem Nachrichten“. Der Bericht der letzten Eröffnung steht in `g.market.lastGap` und im
   Diagnose-Export (Abschnitt `kursursachen`, Feld `eroeffnungsluecke`).

Nebenbei behoben: Der Nachrichtendeckel je Wert (`s.closedNews`) wurde nicht gespeichert – ein Neustart am Wochenende (etwa ein
automatisches Update) gab jedem Wert wieder den vollen Spielraum. Er steht jetzt im Meta-Schnappschuss der Werte. Ursachen:
Neubewertungen nach Öl-/Gas-Angebotsschocks laufen als „Rohstoffe: Angebot … verschoben“ statt unter der Meldung, Konjunkturdaten
und Zinserwartung zum Tagesbeginn als „Konjunkturdaten & Zinserwartung“ statt unter der zuletzt gesetzten Lieferkette.

### Firmenausfälle (Befund 3 aus Abschnitt 22)

Nachgemessen mit `balance-years.mjs --mode realtime --years 1` über 16 neue Seeds (9–17, 19 und 20–25; Seed 18 fiel wegen
eines vollen Datenträgers aus): 4 Ausfälle in 10 Spieljahren (0,4 je Jahr, 0–2) und 5 in 6 Spieljahren (0,8, 0–2), zusammen
9 in 16 Spieljahren = **0,56 je Spieljahr**. Mit Abschnitt 22 (0,4–0,6) liegt der Echtzeit-Kalender damit stabil bei etwa
0,5 je Jahr, das Ziel ist ≈ 0,3. Das 95-%-Intervall (Poisson) für 9 Ereignisse in 16 Jahren reicht von 0,26 bis 1,07 und
schließt das Ziel noch ein; die Stichprobe ist also nicht **klar** darüber.

Mechanisch gibt es keinen Kalender-Effekt: Geprüft wird je Quartalsbericht (viermal je Spieljahr in jedem Kalender),
Kapitalmaßnahmen sind je Quartal skaliert (`corporate.newDay`, `/ quarterDays`), und CCC-Werte würfeln zusätzlich nur bei
Kapitalerhöhung/Rückkauf (wenige Fälle). Der Echtzeit-Lauf hat etwas mehr gelistete Firmen (8 Börsengänge je Jahr) – mehr
Firmen, mehr Ausfälle. **Keine Änderung**; Empfehlung: einmal 3 Spieljahre × 8 Seeds rechnen (rund 1,5 Stunden) und erst
bei mehr als 0,5 je Jahr mit Intervall oberhalb von 0,3 die Tabelle `ratings.PD_Q` im Hochzinsbereich um ein Drittel senken.

Nebenbefund (erste 10 Läufe): WIBO-10 je Saison Ø +5,0 % (Median +5,5 %, SD 7,0 %), Jahresrendite Ø +17,4 %, Jahresvola
Einzelaktien Median 33–35 %, Tagesbewegung p99 6,8 %. Die Abend-/Nachtregel ändert an diesen Größen nichts Messbares; das
„max“ der Tagesbewegung (über 1.000 %) ist der Insolvenzfall (Kurs gegen null), kein Nachtkurs.

### Offene Punkte

- Depotwert und Ranglisten bewerten außerbörsliche Abschlüsse (Abend-/Wochenendhandel) wie bisher mit ihrem Preis – das
  sind echte Abschlüsse; nur die Kurse ohne Handel sind entfallen.
- Knock-outs bei einem Wert in Volatilitätsunterbrechung zur Eröffnung prüft der nächste reguläre Takt (ohne Lückentext).
## 24. Spieltiefe: Quartalsbudget, Quartalsnote, Produktreife (2026-12-06, Basis 0.89.0)

### Regeln

- **Investitionsbudget je Quartal** (`firmplay.js`, `BUDGET`): Rahmen = (Quartalsgewinn E + min(E, 1 % der Kasse)) ×
  Faktor des Hebels „Investieren“ (Gewinn mitnehmen 0,6 · normal 1 · offensiv 1,5); bei Verlust 0. Die Vorstandssitzung
  setzt ihn neu (`rebudget`). Es zählen Projektstufen (auch laufende), Beschleunigen, höheres Projektbudget, neue Standorte,
  Werbung je Quartal, Produktpflege und Preiskämpfe. Laufende Kosten sperren nie; neue Vorhaben über dem Rahmen nur mit
  Zustimmung (`over`): 25 % Aufschlag auf den überzogenen Teil (Brückenposten Zinsen), notiert −2 Ansehen, öffentlicher
  Beschluss, −1 Notenpunkt.
- **Quartalsnote**: Zahlen gegen Plan/Prognose (+2 / +1 / −2), operatives Ergebnis (+1 ab +3 %, −1 ab −10 %, nicht im
  ersten Quartal), gelöste Krisen (+1 je, höchstens +2), verpasste Krisenfrist (−2 je), eingeführte Produkte (+2 je,
  höchstens +3), gescheiterte Projekte (−1 je, höchstens −2), nicht gedeckte Ad-hoc-Meldung (−2 je), Hinweis der Aufsicht
  (−2), Budget überzogen (−1) bzw. mindestens 30 % genutzt (+1). Summe ≥ 5 → A, 4 → A−, 3 → B+, 2 → B, 1 → B−, 0 → C+,
  −1 → C, −2 → C−, darunter D. Die Note ändert keine Spielwerte.

### Messung vorher → nachher (`firmsim --years 1 --seeds 4 --per 2`, Echtzeit-Kalender)

Renditen netto, Median je Strategie (8 Firmen je Strategie; der Index lief in den beiden Läufen verschieden: +16,0 % bzw.
+2,9 %, die Stichprobe ist klein – Unterschiede unter etwa 15 Punkten sind Rauschen):

| Strategie | vorher | nachher | Budget-Auslastung | Ø Notenpunkte |
|---|---|---|---|---|
| Vorsichtig | +25,1 % | +0,2 % | 0 % | 1,00 |
| Gierig | −5,1 % | +17,3 % | 0 % | 1,81 |
| Macher | −0,2 % | +7,4 % | 65 % | 2,38 |
| Produktpfleger | +13,2 % | +4,0 % | 67 % | 3,28 |
| Personaljäger | +10,8 % | +14,7 % | 66 % | 2,94 |
| Preiskampf | +2,3 % | +6,5 % | 11 % | 0,22 |
| Pump | −0,1 % | −12,5 % | 0 % | 0,98 |
| Ehrlich verkaufen | −5,7 % | −6,4 % | 0 % | 0,97 |
| Ad-hoc-Pump | +7,9 % | +14,8 % | 0 % | 0,88 |
| Ad-hoc ehrlich | +3,4 % | +3,2 % | 0 % | 1,47 |
| **Budgetbrecher** (neu) | – | **−10,7 %** | 120 %, 2,0 Überziehungen, 38 € Aufschlag | 0,72 |

- **Missbrauch unprofitabel**: Der Budgetbrecher (alles gleichzeitig, immer überziehen) liegt 18 Punkte (Median) unter
  dem Macher und hat die zweitschlechteste Note. Überziehen bringt mehr Projekte, aber nicht mehr Produkte (1,3 wie der
  Macher, 4,1 gescheiterte Projekte gegen 3,0).
- **Keine dominante Strategie**: Platz 1 der Unternehmer-Rangliste je Lauf: Macher 2×, Ad-hoc-Pump 1×, Preiskampf 1×
  (vorher Vorsichtig 2×, Produktpfleger 1×, Ad-hoc-Pump 1×). Die Reihenfolge der Renditen kippt zwischen den Läufen.
- Die Note trennt aktive, ehrliche Führung (Produktpfleger, Personaljäger, Macher: 2,4–3,3 Punkte je Quartal, also B bis
  B+) von Pump-Strategien und Budgetbrechern (unter 1, also C+ bis B−).
- 8 Projektstarts des Machers scheiterten am Budget – der Rahmen bremst, wie gewollt, das Durchstarten in einem schwachen
  Quartal.

### Produktreife: `PROD_MATURE` 10 → 6 (Vorschlag aus Abschnitt 22)

Messung `firmsim --years 4 --seeds 3 --per 2 --strats vorsichtig,macher,produktpfleger,personaljaeger` (Echtzeit-Kalender,
je Strategie 4 auswertbare Firmen) mit 10 und mit 6 Quartalen Reife:

| | Reife 10 | Reife 6 |
|---|---|---|
| Produkte in den Rückgang geraten (Ø je Firma) | 0,00 | 0,56 |
| Relaunches (Ø je Firma; Produktpfleger) | 0,00 (0,0) | 0,81 (3,3) |
| ausgelaufen / am Ende im Rückgang | 0,00 / 0,00 | 0,19 / 0,19 |
| Median netto Vorsichtig / Macher / Produktpfleger / Personaljäger | +83 / −13 / +42 / +56 % | +42 / +43 / +7 / −6 % |

Mit 10 Quartalen erreicht in vier Jahren kein einziges Produkt den Rückgang – Relaunch und Produktpflege (samt Kosten
und Budget) sind tote Mechanik. Mit 6 Quartalen greifen sie, ohne dass eine Strategie davonzieht (die Renditen kippen
mit dieser kleinen Stichprobe ohnehin stärker als der Effekt). Übernommen: `PROD_MATURE = 6`; `PROD_EV_K` (mittlere
Wirkung über den Lebenszyklus für den Erwartungswert der Projekte) passend von 0,8 auf 0,7 (Mittel der Kurve über drei
Jahre). `PROD_CARE.ext` bleibt 4 (nicht gemessen).

### Offene Punkte

- Ad-hoc-Pump liegt in beiden Ein-Jahres-Läufen vor „Ad-hoc ehrlich“ (Median +7,9 / +14,8 % gegen +3,4 / +3,2 %), trotz
  Bußgeld und Aufsicht. Stichprobe klein – mit größerer Stichprobe prüfen, ob Bußgeld und Glaubwürdigkeitsabschlag reichen.
- Größere Stichprobe (mehr Seeds, zwei Jahre) für Budget und Produktreife, wenn Rechenzeit frei ist.

## 25. Meine Firma: mehrere Bewerber je Stelle (2026-12-06, Basis 0.89.3)

Spielerwunsch: Auswahl unter mehreren Bewerbern statt einer Person je Stelle.

- **Liste:** je Rolle `firmKeyCands` (Standard 3, 1–5) Bewerbungen je Firmenmonat, fester Zufall je Firma und Monat.
  Stärken der ersten drei meist 1/2/3 (gemischt), manchmal zwei gleich starke; drei verschiedene Schwerpunkte je Rolle;
  persönliche Gehaltsforderung ±8 %; Wechselbereitschaft gering/mittel/hoch (verdeckt).
- **Schwerpunkte (je ein Vor- und Nachteil):** Kostenbewusst Gehalt ×0,75, Wirkung ×0,85; Wachstum Wirkung ×1,2,
  Gehalt ×1,2, Loyalität −12; Krisenerfahren Sofortkosten einer Krise ×0,8, Gehalt ×1,1; Bodenständig Loyalität +12,
  Antrittsgeld ×1,25. Wirksame Stärke = Stärke × Wirkungsfaktor (Projektbonus, Kupon, Absicherung, Marke, Absatz,
  Gewinnniveau). Wechselbereitschaft: Loyalität +8 / 0 / −10. Beide Verschiebungen gelten zu Beginn und dauerhaft im
  Loyalitätsziel – wechselbereite Leute werden öfter abgeworben.
- **Keine dominante Wahl:** Stärke kostet linear mehr Gehalt und Antrittsgeld; das Antrittsgeld (8 % × Stärke eines
  Quartalsgewinns, bis 30 % mit „Bodenständig“) zieht jetzt aus dem Quartalsbudget (Posten „Führungskräfte“), also
  konkurriert die starke Person mit Projekten und Standorten. Netto je Quartal liegen alle Bewerbungen nahe null
  (Technik leicht negativ, Wirkung über Projektchancen); der Unterschied liegt in Zusatzwirkung, Kosten und Treue.
- **Gespräch:** 1 % eines Quartalsgewinns aus dem Budget, deckt die Wechselbereitschaft auf. Einmal je Person.
- **Einstellen:** Die Stelle ist besetzt, die übrigen Bewerbungen bleiben bis zum nächsten Firmenmonat sichtbar; wird die
  Stelle im selben Monat frei, kann eine andere Person derselben Liste nachrücken.
- **Rivalen:** `firmbot.pickCand` – nur was ins freie Budget passt; personaljaeger nimmt die stärkste Wirkung,
  produktpfleger (Technik) die meiste Wirkung je Kosten (Antrittsgeld + acht Quartalsgehälter); Wachstum zählt etwas
  weniger (geht eher), Bodenständig etwas mehr.
- **Alte Spielstände:** Wer im laufenden Monat schon auf der Liste stand, bleibt mit Name, Stärke und Lebenslauf; eingestellte
  Personen ohne Schwerpunkt wirken unverändert mit ihrer Stärke.
- **Messung** (`firmsim.mjs --strats macher,produktpfleger,personaljaeger,ehrlich,vorsichtig,budgetbrecher --years 2 --seeds 2
  --per 3`, vorher/nachher, Median netto): macher +21,9 → +33,5 %, produktpfleger +19,1 → +23,5 %, personaljaeger
  +12,7 → +0,5 %, vorsichtig +26,7 → +16,3 %, ehrlich +14,0 → −1,5 %, budgetbrecher −1,5 → −4,5 %. Strategien ohne
  Führungskräfte (vorsichtig, ehrlich) schwanken genauso stark – die Streuung bei n = 6 liegt bei ±15 Punkten; keine
  Strategie zieht davon. Personaljäger besetzt weiter alle drei Stellen (Ø 3,0), lastet das Budget stärker aus
  (71 → 78 %) und landet eher hinten; Produktpfleger hält eine Technikleitung (Ø 1,0). Kein Abwerben in den Läufen.
  firmsim lud vorher `firmbot.js` vor dem Spiel und brach mit einem Ringimport ab (repariert).

## 26. Stufen 1–10 und Erfahrungskurve (2026-12-06)

### Befund

- Die Kurve `(N−1)² · 100` wuchs quadratisch: Stufe 7 (Optionsscheine/Turbos nach alter Tabelle Stufe 5) brauchte 3.600 XP,
  Stufe 10 8.100 XP. Ein Gelegenheitsspieler (unten) hätte Stufe 10 erst nach über zwei Saisons erreicht.
- Die alte Tabelle verteilte zwölf Funktionen auf die Stufen 2–6; ab Stufe 7 kam nichts mehr. Stufe 2 brachte gleich
  ETFs, Battles und Anleihen, die eigene Firma hatte eine eigene Sperre (`firmMinLevel` 5) außerhalb der Tabelle.

### Kurve

Stufe N braucht `50 · (N − 1) · N` XP (`unlXpFor` in `public/js/unlocks.js`, gemeinsam für Server und Client):
Der Abstand zwischen zwei Stufen wächst je Stufe um 100 XP (100, 200, 300, …).

| Stufe | Freischaltung (Vorgabe) | XP neu | XP alt | Trades | Handelstage |
|---|---|---:|---:|---:|---:|
| 1 | Aktien (Market, Limit, Stop-Loss, Abend/Wochenende, Börsengänge), Depot, Zeitung, Aufgaben, Abstimmen, Tippspiel, Community, Coach | 0 | 0 | – | – |
| 2 | ETFs, Schnell-Battle gegen den Index-Bot | 100 | 100 | 1 | 0 |
| 3 | Anleihen, erweiterte Orderarten, Battles gegen Spieler und Turniere | 300 | 400 | 3 | 1 |
| 4 | Clans, Rohstoffe/Devisen/WiboCoin | 600 | 900 | 5 | 2 |
| 5 | Politik aktiv (Partei, Vorlagen, Lobby) | 1.000 | 1.600 | 5 | 3 |
| 6 | Leerverkauf | 1.500 | 2.500 | 10 | 3 |
| 7 | Optionsscheine und Turbos | 2.100 | 3.600 | 15 | 5 |
| 8 | Eigene Firma | 2.800 | 4.900 | 0 | 0 |
| 9 | Übernahmen | 3.600 | 6.400 | 30 | 7 |
| 10 | Abzeichen und Profiltitel „Börsenprofi“ | 4.500 | 8.100 | – | – |

Alte Zuordnung zum Vergleich: Stufe 2 ETFs/Battles/Anleihen, 3 Rohstoffe/erweiterte Orders/Clans, 4 Politik/Short,
5 Hebelprodukte und Firma, 6 Übernahmen.

### Rechnung

XP-Quellen: Tagesaufgaben 15–40 XP (Mittel der 13 Aufgaben ≈ 26 XP, 3 je Tag), Wochenaufgaben 80–150 XP (Mittel ≈ 105 XP,
3 je Woche), Einstieg 225 XP einmalig, erste Erfolge je 25 XP, „Neu frei“-Aufgaben 40–60 XP je Freischaltung, dazu
Battles (15/30), Tipps, Saisonziele (150) und Turniere (300).

- **Gelegenheitsspieler:** 3 Tage je Woche, je 2 Tagesaufgaben, 1 Wochenaufgabe: 6 · 26 + 105 ≈ **270 XP/Woche**,
  zu Beginn rund 350 XP einmalig (Einstieg und erste Erfolge).
- **Aktiver Spieler:** 6 Tage, je 3 Tagesaufgaben, gut 2 Wochenaufgaben, ein paar Battles: 18 · 26 + 2,5 · 105 ≈
  **740 XP/Woche**.

Wochen bis zur Stufe (Startguthaben 350 XP abgezogen, „Neu frei“-Aufgaben als Reserve nicht eingerechnet):

| Stufe | Gelegenheit neu | Gelegenheit alt | Aktiv neu | Aktiv alt |
|---|---:|---:|---:|---:|
| 3 | 0 | 0,2 | 0 | 0,1 |
| 5 | 2,4 | 4,6 | 0,9 | 1,7 |
| 7 | 6,5 | 12,0 | 2,4 | 4,4 |
| 8 | 9,1 | 16,8 | 3,3 | 6,1 |
| 10 | 15,4 | 28,7 | 5,6 | 10,5 |

Eine Saison dauert 13 Wochen. Neu erreicht ein Gelegenheitsspieler die Hebelprodukte nach gut 6 Wochen und die Firma nach
gut 9 Wochen, also in seiner ersten Saison; Stufe 10 knapp danach. Aktive Spieler sind nach rund sechs Wochen durch.
Die Trade- und Tagesbedingungen (z. B. 15 Trades und 5 Handelstage für Hebelprodukte) bremsen reine XP-Sammler, die nie
handeln.

### Bestandsschutz und Einstellungen

- Stufe wird aus XP berechnet: Mit der flacheren Kurve steigen Bestandsspieler höchstens auf, niemand verliert eine Stufe.
  Einmal Freigeschaltetes bleibt frei; Konten ohne Stufen (`p.unl` fehlt) und „Alles freischalten“ haben alles frei,
  die Firma eingeschlossen.
- Gespeicherte Admin-Werte, die genau den alten Vorgaben entsprechen, hebt `unlMigrate` (`unlschema.js`, Marke
  `unlTable` = 2) einmalig auf die neuen Vorgaben; bewusst geänderte Werte bleiben. `firmMinLevel` geht in
  `unlFirmLvl` auf (eine geänderte Mindeststufe bleibt erhalten), `onbDays` 7 (Kalendertage) wird 5 (Handelstage).

## 27. WiboCoin: ruhigere Minutenkerzen (2026-12-06, Basis 0.97.0)

**Anlass:** Spieler-Rückmeldung zum 1T-Kerzenchart von WIBC: weite Abstände, fast jede Minute lange Dochte,
Minutenbewegungen von 1–3 € bei 366 €; im Kopf „−39,1 % heute“ und „Volatilität p. a. 180 %“.

**Werkzeug:** `scripts/cryptovol.mjs` (neu) spielt im Echtzeit-Kalender mit künstlicher Uhr und festem Zufall
Kalendertage durch (Handelszeit im 2-s-Takt, sonst 10 s wie der Server, Standardwerte des Servers, simulierte
Ticker-Meldungen) und wertet die Minutenkerzen des Spiels aus: realisierte Vola p. a. (Summe der quadrierten
Minutenrenditen je Kalendertag × 365, Aktien: Handelszeit je Handelstag × 252), Anteil der Kalendertage mit mehr als
±15 %, Tages-SD, Spanne Hoch–Tief je Kerze, Docht/Körper (Summe aller Dochte / Summe aller Körper, dazu der Median je
Kerze) sowie die Minutenvola des fairen Kurses und der Market-Maker-Mitte (fairer Kurs × Impact).

### Befund

Der faire Kurs von WIBC bewegte sich mit rund 80–120 % p. a., passend zur ausgewiesenen Vola (Basis 85 %, im Mittel
93–105 % mit Hype-Aufschlag). Die Minutenkerzen kamen aber auf 290–324 %: Die Mitte des Market Makers (fairer Kurs ×
Market Impact) allein auf rund 250 %, der Rest war das Springen des Schlusskurses zwischen Geld und Brief. Ursache ist
der Market Impact (`exchange.js`): Jede Bot-Order verschiebt die Quotes um `impactPerDepth` × Ordergröße / Markttiefe,
und der Impuls klingt mit einer Halbwertszeit von rund 2,5 Minuten ab. Bei WIBC (Markttiefe 200.000 €, im
2-s-Takt rund 45 Kleinorders je Minute) ergibt das ein schnelles Hin und Her von ±0,4 % je Minute, das sich über den
Tag fast aufhebt: Tages-SD 6–7 % (≈ 115–140 % p. a.), die Minute dagegen das Dreifache. Dazu kam eine Spanne von
±0,15 % (`marketMaker`: 0,04 % + 0,12 % × Vola). Die Kerzen waren im Mittel 70–80 Bp. hoch; Dochte im Verhältnis zum
Körper lagen mit 1,25 (Median je Kerze 1,6) schon im üblichen Rahmen – unruhig war die Größe der Kerzen, nicht ihre Form.

Große Tage: in 3 × 30 Kalendertagen drei Tage über ±15 % (schlechtester −16 %), alle mit Krypto-Ereignis oder
Krypto-Meldung. Einen Tag wie −39 % zeigte keine Simulation; Ereignisse und Meldungen sind seit Abschnitt 21 auf ±0,12
(log.) je Tag gedeckelt. Ein Sturz dieser Größe braucht zusätzlich Verkaufsdruck im Orderbuch, der über den Impact (bis
±15 %) wirkt – genau den dämpft die Änderung unten für Krypto auf 45 %.

### Änderungen

| Stelle | vorher | nachher | Einstellung (Standard) |
|---|---|---|---|
| `exchange.js` Market Impact | Krypto wie Aktien | × 0,45 | `cryptoImpactScale` 0,45 (Tests 1) |
| `bots.marketMaker` Spanne | Krypto wie Aktien (±0,04 % + 0,12 % × Vola) | Krypto × 0,5 (bei 85 % Vola ±0,07 % statt ±0,14 %) | `cryptoSpreadScale` 0,5 (Tests 1) |

Grundrauschen, Hype, Ereignisse und Deckel bleiben. Ein eigenes, höheres Grundrauschen für Krypto (geprüft mit 0,7–1,2
statt 0,58) hätte die Minuten bei kleinerem Impact ebenfalls auf 180 % gebracht, aber auch die Tagesbewegungen
vergrößert; verworfen. Die engere Spanne macht WIBC für Spieler etwas günstiger zu handeln (rund 0,6 € statt 1,2–1,7 €
bei 420 €); die Krypto-Grenze (25 % des Depots) bleibt.

### Messung vorher → nachher

`cryptovol.mjs --days 30 --seeds 3` (Seeds 1–3, Montag 4. Januar 2027 bis 3. Februar); Spanne und Docht-Summe vorher
aus einem 10-Tage-Lauf mit Seed 1 und den alten Werten (`--set '{"cryptoImpactScale":1,"cryptoSpreadScale":1}'`).

| Kennzahl WIBC | vorher | nachher |
|---|---|---|
| realisierte Vola p. a. aus Minutenkerzen | 324 / 290 / 305 % (Ø 306 %) | 176 / 202 / 198 % (Ø 192 %) |
| Minutenvola fairer Kurs / Market-Maker-Mitte | 80–194 % / 248–302 % (Stichproben) | 116–145 % / 150–178 % |
| Tages-SD (Mitternacht zu Mitternacht) | 6,9 / 7,2 / 6,0 % | 5,2 / 6,5 / 5,9 % |
| Tage über ±15 % | 3 von 90 (3,3 %) | 1 von 90 (1,1 %) |
| schlechtester / bester Tag | −16,0 % / +16,0 % | −16,2 % / +14,8 % |
| Spanne Hoch–Tief je Minutenkerze | 82 Bp. | 36–40 Bp. |
| Docht/Körper (Summe; Median je Kerze) | 1,25 (1,59) | 1,16–1,24 (1,45–1,55) |
| ausgewiesene Vola im Mittel | 93–105 % | 97–103 % |

Die Minutenvola liegt damit im Ziel von 180 % ± 20 %, nur noch rund ein Drittel über der Tagesvola statt beim
Zweieinhalbfachen. `cryptovol.test.js` prüft mit festem Zufall sechs Stunden (zwei Handel, vier Abend, auf einen
Werktag hochgerechnet): Minutenvola 140–220 % (gemessen 158 %, vorher 322 %), Spanne je Kerze unter 50 Bp. (35, vorher
70), Docht/Körper unter 1,5.

**Aktien (nur gemessen, nicht geändert):** Dieselbe Mikrostruktur macht auch ihre Minutenkerzen unruhiger als die
ausgewiesene Vola. Minutenvola aus der Handelszeit (× 252) gegenüber ausgewiesen: BRAU 86–92 % / 21 %, VITA 69–71 % /
21 %, NVLT 66–73 % / 43 %, RHBK 53–56 % / 32 %; Spanne je Kerze 32–44 Bp.; Docht/Körper (Summe) BRAU/VITA 0,9–1,1,
NVLT/RHBK 1,7–1,9 (Median je Kerze 2,3–2,6). Die Tagesvola stimmt (Abschnitt 22: Ist/Ziel 1,16). Wer die
Aktien-Minutenkerzen beruhigen will, senkt `impactPerDepth` oder verlängert `impactHalfLifeDays`; das ändert aber die
Kosten großer Spielerorders und gehört in eine eigene Messung.

### Darstellung (1T-Kerzenchart, alle Werte)

Kerzenkörper nehmen 74 % ihres Platzes ein (vorher 72 %, jetzt mit mindestens 1 px Abstand). Sind mehr als 120
Kerzen im Bild, bündelt der Chart zu 2- bzw. 5-Minuten-Kerzen (Eröffnung der ersten, Schluss der letzten Minute, Hoch,
Tief und Umsatz über alle); zurück zur feineren Stufe geht es ab höchstens 92 Kerzen (120 / 1,3). Der Kopf nennt die
Stufe („2-Min-Kerzen“). Linie und Fläche bleiben unverändert.

## 28. Spielerfirmen, Paket 1: Patente, Großkunden, Aktionärsanträge, Telefonkonferenz (2026-12-06)

Der Grundsatz bleibt: Keine Entscheidung wirkt direkt auf den Kurs. Alles läuft über Gewinnniveau, Kasse (Brückenposten
`patente`, `kunden`), Glaubwürdigkeit (`credLog`) oder einen kleinen Bewertungsabschlag (`pf.p1risk`: Klumpenrisiko
höchstens 3 %, Streuung höchstens 1 %). Firmenmeldungen der vier Module gehen mit `g.addNews(…, false)` ohne Kurswirkung
hinaus. Ausgaben ziehen aus dem Quartalsbudget (neuer Posten „Kunden“).

### Patente und Lizenzen (`firmip.js`, `IP`)

- **Erteilung:** Jedes eingeführte Produkt bringt mit 45 % Chance ein Patent (Technik 60 %, Pharma 85 %), mal `firmIpChance`.
  Die Stärke liegt bei 30–80 %, mit Zuschlag für größere Produkte und eine Technikleitung, insgesamt zwischen 20 und 100 %.
  Laufzeit 8 Quartale (Pharma 12), höchstens 6 Patente. Die Firma nutzt jedes Patent selbst: Gewinnniveau +1,2 % × Stärke.
- **Lizenz:** Der Lizenznehmer gewinnt 3 % × Stärke. Die Gebühr je Quartal hat drei Stufen: 30, 55 oder 80 % dieses
  Nutzens. Gedeckelt ist sie auf `firmIpFeeMax` (3 % des Quartalsgewinns des Lizenznehmers) und auf 80 % des Nutzens. Der
  Lizenznehmer gewinnt also immer netto.
  - Laufzeit 2, 4 oder 6 Quartale, höchstens 3 Lizenzen je Patent.
  - Keine Unterlizenz. Ein lizenziertes Patent ist unverkäuflich.
- **Verkauf:** Preis 0,75, 1 oder 1,25 × fairer Wert. Fairer Wert = Restlaufzeit × Margenbonus × Quartalsgewinn × 0,7.
  Weiterverkauf erst nach 2 Quartalen.
- **Patentstreit:** Eine Klage ist nur begründet, wenn die Beklagte in derselben Branche ist, ihr Produkt nach der Erteilung
  eingeführt hat, keine Lizenz besitzt und nicht schon verklagt wird.
  - Vergleich: 80 % des erwarteten Schadens, sofort fällig.
  - Gericht: kostet jede Seite 6 % eines Quartalsgewinns je Quartal. Das Urteil fällt nach einem oder zwei Quartalen.
  - Siegchance 20 % + 60 % × Stärke, verringert um eigene Patente der Beklagten, immer zwischen 15 und 80 %.
  - Schaden: 40 % × Stärke eines Quartalsgewinns, höchstens 60 %.
  - Verliert der Kläger, erklärt das Gericht das Patent mit 30 % Chance für nichtig. Andernfalls verliert es 20 % Stärke.
- **Missbrauchsschutz:** Lizenzen, Verkäufe und Klagen sind gesperrt zwischen eigenen, befreundeten und Clan-Firmen sowie
  zwischen Firmen mit derselben IP. Eine gleiche IP löst zusätzlich einen Mehrkonten-Befund aus.

### Großkunden (`firmclients.js`, `CL`)

- **Start:** 3–5 Kunden mit zusammen 25–55 % des Umsatzes, deterministisch je Firma. Alte Spielstände bekommen sie ohne
  Wirkung auf das Gewinnniveau. Rund 12 % der Firmen starten mit einem Kunden über 30 % (gemessen: 11,8 % von 2.000 Firmen).
- **Zufriedenheit:** Zielwert 62, verschoben durch Marke, Stimmung und Preisstrategie, −12 je Krise. Die Zufriedenheit
  nähert sich dem Ziel je Quartal an.
- **Verlängerung:** Die Chance beträgt 35 % + 60 % × Zufriedenheit (+5 Punkte bei Premium), begrenzt auf 30–95 %.
  - Rabatt: +20 Punkte. Kostet als Marge 10 % des Kundenanteils für die Laufzeit.
  - Zusatzleistung: +15 Punkte. Kostet einmalig 15 % des Kundenanteils × Quartalsgewinn aus dem Budget.
  - Eine Verlängerung ist nie sicher (höchstens 95 %). Ohne Entscheidung innerhalb von `firmClientDays` gilt „halten“.
- **Verlust und Neukunde:** Ein Verlust kostet Kundenanteil × `firmClientLossK` (0,5) Gewinnniveau. Neukunden bringen 5–12 %
  Anteil, Chance 20 % × (6 − Zahl der Kunden) × `firmClientNewK`.
  - Messung bei neutralem Spiel (3.000 Läufe, 24 Quartale): mittlere Drift −0,26 % Gewinnniveau über sechs Jahre (vorher mit 18 %: −0,9 %, daher 20 %).
  - Großkunden sind also weder Wachstumsmaschine noch stiller Verfall.
- **Klumpenrisiko:** Liegt der größte Kunde über `firmClientClusterPct` (30 %), gibt es einen Analystenhinweis und einen
  Bewertungsabschlag von 1,5–3 % (log.).
- **Insiderregel:** Bei notierten Firmen ist ein drohender Kundenverlust Insiderinformation bis zur Ad-hoc-Meldung. Das gilt
  nur mit `firmInsideEvents`; ist die Einstellung aus, wirkt der Verlust direkt auf das Gewinnniveau.

### Aktivistische Aktionäre (`firmactivist.js`)

- **Antrag stellen:** Nötig sind mindestens `firmActMinPct` (5 %) im Hauptdepot und `firmActHoldDays` (5) Handelstage
  Haltefrist.
  - Ausgeschlossen: Leerverkäufer, die Gründergruppe und Konten mit derselben IP wie der Gründer.
  - Ein Antrag je Aktionär und Hauptversammlung, höchstens 3 je Versammlung.
- **Abstimmung:** Es zählt der Bestand zum Stichtag, `firmActDeadline` Handelstage vor dem Termin. Bei Konfliktanträgen
  (Vergütung, Misstrauen) stimmt die Gründergruppe mit Nein. Der Gründer behält die Firma in jedem Fall.
- **Folgen eines angenommenen Antrags:**
  - Dividende: Quote eine Stufe höher.
  - Rückkauf: im Rahmen der Bilanz.
  - Abspaltung: Die Hälfte des eingesetzten Geldes fließt zurück, das Gewinnniveau sinkt um 2 %.
  - Vergütung: in dieser Saison höchstens die halbe Obergrenze.
  - Misstrauen: ein Quartal lang entweder „keine neuen Ausgaben“ oder „Sparprogramm“ (halber Budgetrahmen, kein
    Überziehen).

### Telefonkonferenz (`firmcall.js`, `CALL`)

- **Ablauf:** Nach jedem Bericht kommen drei Fragen, zuerst zu den Zahlen, dann zu Problemthemen. Antwortfrist ist
  `firmCallDays`; ohne Antwort gilt „vorsichtig“.
- **Offen bei Problemen:** Die Erwartung sinkt kurz um 0,6 %, das Vertrauen steigt um 3 %, die Streuung sinkt um 0,1.
- **Ausweichen bei Problemen:** Die Glaubwürdigkeit sinkt um 0,15 (log.), die Streuung steigt um 0,15.
- **Zuversicht:** Sie wird an den nächsten Zahlen geprüft. Bei einer Überraschung unter −2 % kostet sie 0,25.
- **Streuung:** Sie zerfällt je Quartal um den Faktor 0,7 und kostet höchstens 1 % Bewertung.

### Messung (`firmsim.mjs`, 2 Spieljahre, 3 Läufe × 3 Firmen je Strategie, Median netto)

Neue Rivalen-Strategien: `patentklaeger` (klagt mit jedem begründeten Patent, lizenziert zur höchsten Gebühr),
`kundenpfleger` (große Kunden mit Zusatzleistung, kleine mit Rabatt), `ausweicher` (weicht bei Problemen aus, sonst
zuversichtlich). Sonst handeln sie wie `macher`.

| Lauf | macher | patentklaeger | kundenpfleger | ausweicher | vorsichtig | pump |
|---|---:|---:|---:|---:|---:|---:|
| Seeds 1–3, Paket 1 an | −1,7 % | +23,9 % | +10,2 % | −3,0 % | −1,3 % | −15,8 % |
| Seeds 4–6, Paket 1 an | +19,9 % | −3,7 % | +1,5 % | −25,3 % | – | – |
| Seeds 1–3, Paket 1 aus (Kontrolle) | +18,0 % | −8,5 % | +24,2 % | +3,6 % | −4,6 % | −5,1 % |

- **Keine Strategie zieht davon.** Patentkläger liegt einmal 25,6 Punkte vor und einmal 23,6 Punkte hinter Macher. In der
  Kontrolle ohne Paket 1 handeln beide gleich und liegen trotzdem 26,5 Punkte auseinander. Bei n = 9 beträgt das Rauschen
  also ±25 Punkte.
- **Wirkung von Paket 1 je Firma:**
  - Patent-Saldo zwischen −77 und +55 € Spielerkonto, bei 25.000 € Einlage.
  - Bewertungsabschlag im Mittel 0,0–1,0 %.
  - Kunden am Ende 4,6–5,3.
  - Klumpenrisiko bei 0–44 % der Firmen.
- **Patentstreit:** In den Läufen gab es keine Klage. Rivalen verschiedener Firmen teilen selten Branche und Zeitfenster.
- **Ausweicher:** Er hat als einzige Strategie neben `pump` Streuung (0,57–0,60) und liegt in beiden Läufen mit Paket 1
  hinter Macher (−1,3 und −45,2 Punkte).

## 29. Spielerfirma ausbauen, Paket 2: Verantwortung, Töchter, Ausland, Tarif (2026-12-06, Basis 0.98.0)

Vier Systeme für die eigene Firma (`firmplus.js` mit `firmesg.js`, `firmsubs.js`, `firmabroad.js`, `firmlabor.js`).
Grundsätze wie überall in der Firma: Einheit ist der Quartalsgewinn `E`, Ausgaben laufen über das Quartalsbudget
(Posten `verantwortung`, `ausland`, `toechter`), Wirkungen nur über Kasse (`book`), Gewinnniveau (`level`) und
Erwartung – nie direkt auf den Kurs. Bots (Rivalen und firmsim) nutzen alle vier.

### Verantwortungs-Rating A–E

- **Ziel** = 50 + Energie (−80 × Energiebedarf der Branche + 0,9 × Umbau-Punkte + 3 bei Absicherung von Strom, Gas
  oder Öl) + Belegschaft ((Stimmung − 60) × 0,35, gedeckelt −14…+12; Lohn hoch +3, niedrig −5; −40 × Fluktuation
  über 10 %) + Strafpunkte (Krisen, Streik, Greenwashing; −40…+20, klingen je Quartal auf 75 % ab).
  A ab 75, B ab 60, C ab 45, D ab 30, darunter E.
- **Verzögerung:** Das Rating nähert sich je Quartalsbericht um `firmEsgSpeed` (0,35) an das Ziel an. Ein großer Umbau
  zeigt sich also erst nach zwei bis drei Quartalen voll im Buchstaben.
- **Nachhaltig umbauen:** klein 0,15 E (5 Punkte), groß 0,4 E (12 Punkte), einmal je Quartal, aus dem Budget. Zahlt
  nach 2 Quartalen 85 % der Kosten als dauerhaftes Gewinnniveau zurück, gewichtet mit dem Energiebedarf (Chemie
  lohnt mehr als Software). Umbau-Punkte verblassen ohne Nachlegen (× 0,9 je Quartal, höchstens 40).
- **Nachhaltigkeitsbericht** einmal je Quartal. Sachlich: Glaubwürdigkeit +. Offensiv: Marke +, Boykott-Risiko −,
  aber als Behauptung „Vorreiter“ zwei Quartale lang öffentlich. **Greenwashing:** Liegt das Rating ≥ 10 Punkte unter
  der Behauptung, deckt jede neue öffentliche Krise sie auf, dazu eine Prüfung je Quartal mit 15 % × Lücke/20:
  Ansehen −8, Marke −8, Glaubwürdigkeit −30, Strafpunkte −10, Rating sofort −6, Zeitungsartikel.
- **Wirkung:** Förderprogramme A ×1,15, B ×1,05, C ×1, D ×0,85, E gesperrt (`firmmarket`); Bewerber (Führungskräfte)
  bei A stärker/günstiger, bei D/E schwächer bzw. teurer (`firmdepth.cands`); Boykott nur bei E (Grundwahrscheinlichkeit
  `firmEsgBoycott` 0,3 je Firmenmonat, Klima der Bevölkerung verschiebt) als vorübergehender Gewinnabschlag bis zum
  nächsten Bericht (Verbraucher 3 %, sonst 1,5 %); Grünfonds Waldmark kauft A (0,35) und B (0,2) stetig über das
  Orderbuch bis `firmEsgFundCap` 3 % der Aktien und verkauft bei D/E den Bestand.
- **Krisen:** Umweltschaden und Arbeitsunfall (`firmEsgCrisis` 0,08 je Quartal × Krisenrate, energiehungrige Branchen
  und schlechte Stimmung häufiger) mit je einer verantwortungsvollen, einer Versicherungs- und einer schlechtesten
  Option; die schlechteste kostet zusätzlich Strafpunkte.

### Tochterfirmen und Holding

- **Kauf als Tochter** (`firmbuy` mit `asSub`): Integrationskosten × 0,3, keine Synergien, Produkte/Standorte bleiben
  in der Tochter. Anteil am Konzerngewinn = E der Tochter / E des Konzerns; alle Segmente werden mitskaliert und
  summieren sich exakt zum Konzern (Test: Segmentsumme = Konzerngewinn, kein Doppelzählen).
- **Budgetanteil** 0/5/10/15 % des Quartalsbudgets je Bericht; Ertrag ein Quartal später im Mittel ×1,0 der Kosten
  (Streuung 0,45) – kein Geldvermehrer.
- **Ausstieg:** Verkauf ab 1 Quartal (fairer Anteil am Konzernwert, Abschlag 3 % ± 5 %, −15…+8 %); Abspaltung (bis 50 %
  des Konzerns) und Teilbörsengang (25/40/50 % an die Börse) ab 2 Quartalen und nur notiert, beide über die
  vorhandenen Abläufe `spinoff.js` bzw. `ipo.js`. Restanteil nach dem Teilbörsengang höchstens zum inneren Wert × 0,97.
- **Missbrauch:** kein Weiterverkauf an Mitspieler; Verkauf und Restanteil höchstens zum fairen Wert; Gründergruppe
  bekommt bei der Abspaltung Tochteraktien ins Depot (Haltefristen wie bei der Mutter über `bookIn`).

### Auslandsmärkte

| Land | Währung | Größe | Wachstum/Tag | Schwankung/Quartal | Zollrisiko |
|---|---|---:|---:|---:|---:|
| Nordmark | Nordmark-Krone | 0,10 | 0,04 % | 3 % | 4 % |
| Valdoria | Valdorischer Gulden | 0,14 | 0,03 % | 2,5 % | 6 % |
| Ostravien | Ostravischer Taler | 0,09 | 0,09 % | 6 % | 10 % |
| Südmeer-Inseln | Südmeer-Dollar | 0,06 | 0,12 % | 8 % | 14 % |

- Eintritt 6 × Größe × E aus dem Budget, höchstens ein Land je Quartal, ab 2 Berichten, höchstens `firmAbroadMax`
  (2). Anlauf 30/70/100 % über drei Berichte. Marge im Ausland 3 % des Auslandsumsatzes (Umsatzbasis 4 E × Größe),
  also bei voller Wirkung +0,12 × Größe E Gewinnniveau je Quartal, dazu ein kleiner Wachstumsimpuls. Als dauerhafter
  Zuschlag ist das im Firmenwert etwa 1,2 × die Eintrittskosten wert; bar verdient ein Markt seine Kosten erst nach
  vielen Jahren zurück. Vorher (Entwurf: Eintritt 5 × Größe, Marge 12 %) war ein Land nach gut einem Jahr bezahlt.
- Wechselkurs: Ornstein-Uhlenbeck um 1 (Rückkehr 3 % je Tag), eigener fester Zufall je Handelstag (kein
  `Math.random`, damit die Vorher-Nachher-Tests gleich bleiben). Ergebnis je Bericht = Auslandsgewinn × (Kurs/Bezug − 1),
  natürliche Absicherung 50 %. Absicherung 0,8 % des Auslandsumsatzes je Quartal, 1–4 Quartale.
- Zölle: je Land Wahrscheinlichkeit Zollrisiko × (0,5 + Druck) je Quartal; Druck aus dem Schutzzollgesetz und den
  Themen der Nachrichtenanalyse. Wirkung −15…−35 % für zwei Quartale (`firmAbroadTariff` skaliert die Häufigkeit).
- Rückzug: Abfindung 1,5 × Größe × E, Wirkung fällt weg, Wiedereintritt nach 4 Quartalen.

### Betriebsrat und Tarifrunde

- Einmal im Jahr (erste Runde ein Jahr nach Gründung bzw. bei alten Spielständen verteilt über das nächste Jahr),
  im Kalender „Als Nächstes“, in „Mein Tag“ und als Frist-Benachrichtigung einen Tag vor Ablauf.
- **Forderung** = 2 + 0,8 × (Inflation − 2) − 1,5 × Stimmung der Beschäftigten (Bevölkerung) + 2 × Gewinntrend
  (+0,8 bei Betriebsstimmung unter 45), 1,5…9 %. **Neutral** = Inflation (1…5 %), schon in den Zahlen enthalten.
- **Kosten** je Prozentpunkt über neutral: `firmLaborCostK` 0,5 % Gewinnniveau dauerhaft.
- **Ablauf:** annehmen (sicher) / Kompromiss (Mitte, Annahme 0,6 ± Vertrauen und Stimmung, minus Abstand der Forderung,
  20–92 %) / hart (Inflation − 0,5, Annahme 12 % ± Vertrauen, 3–30 %). Abgelehnt → Warnstreik (4 % E) und zweite Runde: nachbessern (70 % zur Forderung, sicher),
  Schlichtung (Mitte, bindend, 3 % E Gebühr) oder hart (15 % gibt die Gewerkschaft nach, sonst Streik 8–30 % E
  Produktionsausfall über die Erwartungslücke, Projekte verzögert, Stimmung −, Rating-Strafpunkte; ab
  `firmLaborAdhoc` 6 % Insiderinformation mit Ad-hoc-Pflicht). Ohne Antwort: Zwangsschlichtung (5 % E).
- **Folgen:** Stimmung und Vertrauen des Betriebsrats, Fluktuation (über 10 % kostet Einarbeitung je Quartal),
  Rating. Rivalen verhandeln automatisch (tarifhart hart, vorsichtig nimmt an, sonst Kompromiss, dann Schlichtung).
  Die alte Krise „Tarifrunde“ entfällt, solange `firmLabor` an ist.

### Messung

`node scripts/firmsim.mjs --years 2 --seeds 4 --per 2 --jobs 2 --strats vorsichtig,macher,gruenbauer,greenwash,auslandzocker,holding,tarifhart,aufkaeufer`
(n = 8 je Strategie, Median netto; Streuung bei n = 8 etwa ±15 Punkte):

| Strategie | Median | Ø | Rating am Ende | Besonderes |
|---|---:|---:|---:|---|
| Vorsichtig | +16,2 % | +10,2 % | 47 (C) | 1 Land |
| Macher | −3,7 % | −0,7 % | 49 (C) | 1 Land |
| Grünbauer | +5,6 % | +15,1 % | 64 (B) | Quartalsnote 1,86 |
| Greenwasher | +6,3 % | +18,7 % | 26 (E) | 3,1× aufgedeckt, 1 Boykott |
| Holding | +4,5 % | +3,7 % | 45 | keine Tochter (keine Kaufziele im Lauf) |
| Tarif hart | −2,6 % | −2,3 % | 42 | 0,75 Streiks, Fluktuation 11 % |
| Aufkäufer | −2,4 % | +6,2 % | 49 | keine Zukäufe (keine Kaufziele) |
| Auslandszocker | +34,9 % | +32,6 % | 46 | 2 Länder, Wechselkurs −4 € |

- Greenwashing lohnt nicht: im Median 10 Punkte unter vorsichtig, Rating E, jeder Greenwasher wird im Schnitt dreimal
  aufgedeckt; Grünbauer erreicht B ohne Renditevorsprung (Umbau zahlt sich erst nach Jahren aus).
- Tarif hart verliert im Median 19 Punkte gegen vorsichtig (Streiks, höhere Fluktuation, schlechtere Note).
- Holding und Aufkäufer kauften in diesen Läufen nichts (keine passenden Kaufziele); Tochterregeln sind durch
  `firmplus.test.js` abgedeckt (Segmentsumme, Verkauf, Abspaltung, Teilbörsengang).
- Auslandszocker lag im ersten Lauf vorn, hatte aber auch andere Hebel (offensiv investieren, Wachstum, keine
  Ausschüttung). Für die Messung jetzt dieselben Hebel wie vorsichtig; Nachmessung:
  `--strats vorsichtig,auslandzocker,macher --seeds 4 --seed0 11 --per 3` (n = 12): vorsichtig Median +0,3 % (Ø +11,6 %),
  Auslandszocker +18,9 % (Ø +12,4 %, P10 −34,5 %, schlechtestes P10), Macher +12,2 % (Ø +33,5 %). Ausland bringt
  im Median etwas, im Mittel nichts gegenüber vorsichtig und weniger als Macher, bei deutlich breiterem Risiko –
  keine Strategie zieht davon. Wechselkurs-Ergebnis ungesichert im Mittel −3 € (Spielerkonto), also kaum Zufallsgewinn.

## 30. Minutenkerzen, Wochenende, Gasspeicher (2026-12-06)

### Minutenkerzen nach Neustart und Pause

Beobachtet: WiboCoin +13 % in einer einzigen Minutenkerze direkt nach einem Server-Neustart (2 Minuten Lücke).

- Ein sauberer Neustart bewegt nichts: Nachgespielt (`quoteglide.test.js`, nachts, im Handel, am Wochenende) bleiben
  fairer Kurs, Impact und Quote gleich, größte Minutenkerze danach 0,4–0,8 %.
- Ursache der Sprungkerze: Jede Neubewertung ging sofort in die Market-Maker-Mitte (`fair · e^imp`). +13 % ist genau der
  Hype-Deckel von WiboCoin (e^0,12 − 1 = +12,7 %). Neustart-spezifischer Auslöser: Ein Feed, dessen erster Abruf nach dem
  Start scheiterte, galt trotzdem als „eingelesen“ – beim nächsten Abruf kamen bis zu 15 alte Schlagzeilen mit voller
  Kurswirkung (news.js, behoben: erst nach erfolgreichem Abruf). Dieselbe Kerze entstand auch durch Wochenend-Krypto-
  Ereignisse (Messung unten: größte Minutenkerze vorher +13,0 %).
- Neu: Quote-Basis `qd` (economy.stepQuotes, offex.quoteFair). Nach Neustart oder Pause des Spieltakts (> 30 s) gleitet
  die Quote mit Halbwertszeit `quoteGlideMin` (3 min) zum neuen Wert, Übergang 4 Halbwertszeiten. Außerhalb davon
  wandert die Modellbewegung (Drift, Rauschen) je Minute höchstens `quoteCapSigma` (6) × Minuten-Vola in die Quote; im
  normalen Tag greift die Grenze praktisch nie. Meldungen (shiftFair) und echte Orders (Ausführung zum Buchpreis,
  Market Impact) gehen voll durch.
- Test: Neustart + Meldungsschub (Hype-Deckel) ohne Übergang größte Kerze > 10 %, mit Übergang < 4,5 %, nach 25 min am
  neuen Wert.

### Wochenende

- Rohstoffe/Devisen: Im Wochenendfenster liefen sie mit `eveningVol` als Zufallsdrift weiter. Jetzt `weekendFxVol` = 0:
  am Wochenende bewegen nur Meldungen (gedeckelt, `closedNewsCap`), die Neubewertung kommt als Montagslücke (offex).
- WiboCoin: Wochenend-Krypto-Ereignisse (`weekendCryptoScale` 0,35) und Drift/Rauschen an handelsfreien Tagen
  (`weekendCryptoPace` 0,5 der Nachtbewegung, `clock.offDay`) gedämpft. Testwerte (`NODE_ENV=test`) unverändert 1.

Messung `node scripts/weekendvol.mjs --seeds 6 --par 2` (Freitag 07:00 bis Montag 10:00, Serverwerte, simulierte
Meldungen; Abweichung der Quote vom Freitagsschluss bis Montag 09:00, inklusive Freitagabend und Montags-Vorbörse):

| Wert | vorher Median / max | nachher Median / max |
|---|---:|---:|
| OEL | 2,5 % / 3,6 % | 1,2 % / 2,9 % |
| GAS | 2,9 % / 3,8 % | 1,8 % / 3,1 % |
| GOLD | 1,3 % / 1,3 % | 0,6 % / 2,0 % |
| WEIZ | 1,2 % / 1,5 % | 1,0 % / 1,3 % |
| USD | 0,7 % / 1,1 % | 0,6 % / 0,8 % |
| WIBC | 12,6 % / 29,8 % | 7,9 % / 10,5 % |
| WIBC größte Minutenkerze | 13,0 % | 4,4 % |

Ohne Meldungen (`weekendvol.test.js`, Freitag 22:00 bis Montag 06:00): Rohstoffe/Devisen < 0,1 %; WiboCoin 6 Seeds
5,1–8,2 % (ohne Dämpfung 4,3–18,4 %).

### Gasspeicher: eine Zahl

Vorher gab es zwei Füllstände: das Spielmodell (wirkt auf GAS, Zeitung, Konjunktur) und den Messwert der Energiedaten
(Energie-Karte, Meldungen, zusätzlich über `GAS_SENS.s` auf GAS). Jetzt:

- Messwert vorhanden (Echtzeit-Kalender, Energielage an, höchstens 4 Tage alt): Füllstand und Vergleichswert („üblich“)
  laufen im Handel mit höchstens 0,15 je Handelstag darauf zu (`syncStorage`, Neubewertung mit Ursache „Erdgas:
  Gasspeicher (Messwert)“), danach gilt der Messwert überall; das Modell würfelt nicht mehr dazu.
- Kein Messwert: Spielmodell, gekennzeichnet „Spielmodell“; beim Wegfall kein Sprung zurück.
- `GAS_SENS.s` entfällt (Speicher wirkt nur einmal auf GAS). Anzeige (Handel, Energie, Infomonitor) zeigt eine Zahl mit
  Quelle im Tooltip. Test: `gassource.test.js`.

## 31. Region echter Meldungen: Herkunft, Quelle, Fehltreffer (2026-12-07)

Echte RSS-Meldungen wirken nach ihrer Region abgestuft auf Wiborien (`newsanalysis.js`: `REGION_TRANSFER` inland 1,
europa 0,8, welt 0,7, usa/asien 0,35; Zinsen, Inflation und Zölle mit eigenen Tabellen). Die Region bestimmt
`resolveRegion`; die erste passende Stufe gilt:

| Stufe | Quelle der Region | `analysis.regionBy` |
|---|---|---|
| 1 | Schlagwort in der Überschrift (`REGION_WORDS`, `REGION_CASE`) | `wort` |
| 2 | Schlagwort im Anrisstext (erste 600 Zeichen) | `wort` |
| 3 | Feld `region` der Antwort des Sprachmodells, nur wenn die Meldung ohnehin vom Modell bewertet wurde | `llm` |
| 4 | Standardregion der Quelle (`feeds.js`, eigene Feeds: `settings.news.feedRegions`) | `quelle` |
| 5 | sonst Inland (volle Wirkung, wie früher) | `standard` |

- **Schlagwort vor Modell (neu):** Vorher hatte die Modellregion immer Vorrang. Modelle ordnen aber gern aus Sicht des
  Ortes ein, über den berichtet wird („USA verhängen Zölle auf EU-Autos“ → usa); die Schlagwortregeln (Inland vor Europa
  vor Ausland) sind nachprüfbar. Ohne Schlagwort weiß das Modell oft mehr („Apple meldet Rekordumsatz“ → usa). Für die
  Region allein wird das Modell nie gefragt; ohne Modell bleibt alles regelbasiert.
- **Standardregion je Quelle:** Auslandsdienste (tagesschau Ausland, Weltwirtschaft, DW, SPIEGEL Ausland) → welt; ORF,
  SRF, Der Standard, NZZ → europa; deutsche Wirtschaftsredaktionen, heise, Destatis, Bundesbank → inland; gemischte
  Ressorts (Finanzen, Unternehmen, allgemeine Nachrichten) ohne Angabe. Eigene Feeds bekommen im Admin-Menü
  (Einstellungen → Nachrichtenquellen → Eigene Feeds) eine optionale Auswahl; geprüft wird nur http(s)-Adresse und
  bekannte Region (`feeds.js cleanFeedRegions`). „Feeds prüfen“ zeigt je Beispiel die Region und je Feed, woher die
  Regionen stammen.
- **Fehltreffer:** Die Regionssuche zerlegt Bindestrichwörter; Muster mit Bindestrich („Baden-Württemberg“,
  „Saudi-Arabien“, „UN-Sicherheitsrat“) griffen deshalb nie und werden jetzt ebenso zerlegt. Kurze Abkürzungen zählen nur
  in Großschreibung im Originaltext: „UN“ (nicht „Un-Wort“), „EU“, „US“ (nicht „US-Dollar“ als Währungsangabe),
  „Grüne“/„Grünen“ als Partei (nicht „grüne Anleihen“, „grünen Wasserstoff“). „Ems“ nur als Fluss oder Ort („an der Ems“,
  „Bad Ems“, „Emsland“, nicht „Ems-Chemie“), Trumpf (Maschinenbauer) ist kein Trump. Ganze Wörter wie „Peru“ und
  „Sachsen“ treffen weiter nur ganze Wörter („Perugia“, „Niedersachsen“ haben eigene bzw. keine Einträge).
- **Anzeige:** Admin → Nachrichten-Auswertung testen zeigt Region und Herkunft (optional mit Standardregion einer Quelle);
  die Handelsansicht blendet die Region weiter nur bei `standard` aus. Diagnose `nachrichten`: `regionHerkunft` und je
  Feed `standardRegion`.

Test: `newsregion.test.js`.

## 32. Spielerfirmen: Vermächtnis über die Saisongrenze (2026-12-08)

Ziel: Eine Firma soll über den Saisonwechsel einen spürbaren, aber kleinen Wert haben, ohne den fairen Neustart der Depots
zu kippen (`src/firmlegacy.js`, Gruppe „Spielerfirmen: Vermächtnis“).

| Baustein | Standard | Deckel | Begründung |
|---|---|---|---|
| Gründerdividende je Firma | 1,5 % Startkapital × Faktor 0,6–1,8 | 2,5 % (`legacyDivMaxPct`) | Bei 100.000 € höchstens 2.500 € für die ganze Gründergruppe – weniger als eine gute Handelswoche, in 4 Raten über 20 Handelstage, versteuert wie eine Dividende |
| Zinsvorteil (Tradition) | Etabliert 0,1 / Traditionshaus 0,2 / Institution 0,3 Pp. | 1 Pp. | wirkt nur auf neue Schulden (`b.kdAdj`), Note und Zinsniveau weiter voll |
| Kundentreue | +2 / +4 / +6 % Verlängerungschance | `CL.keep.max` | nie sicher |
| Bewerber | −1 / −2 / −3 % Gehalt, Institution +1 Stärke für den schwächsten je Rolle | 10 % | wie das Verantwortungs-Rating A, nicht stärker |
| Firmenverkauf | 5 + 2 je Saison (bis 5) + Rang 8/6/4/2 + notiert 3 + Gewinn 2 | 25 Karrierepunkte | eigener Baustein, zählt zum Saisondeckel `careerCap`; kein Geld, kein Startvorteil |

- Faktor der Gründerdividende: 0,6 Grundbetrag, +0,4 bei Gewinn in der Saison, +0,2 bei gestiegenem Wert, Rang 1/2/3
  +0,6/+0,4/+0,25 (sonst gewertet +0,1). Typische Firma mit Gewinn ohne Rang: 1,5 %; Saisonsieger mit Wachstum: gedeckelt.
- Keine Dividende für verkaufte Firmen (der Verkäufer hält zum Saisonende nichts mehr, der Käufer noch nichts) und keine
  weiteren Raten nach Insolvenz oder anderem Ende der Firma.
- Nachfolge statt Auflösung: Der Verkäufer darf in der Folgesaison einmal ohne Saisonkontingent neu gründen, aber nicht in
  derselben Branche (Wettbewerbsverbot) – so entsteht kein Kreislauf „gründen, verkaufen, gleich wieder gründen“ in einem
  Markt. Ein Käufer übernimmt ohne Kaufpreis; der Wert der Beteiligung zählt durch den neuen Saisonstand (`rebase`) erst ab
  der Übernahme in die Rangliste.

Test: `firmlegacy.test.js`.

## 33. Einfluss statt Geld: Wirtschaftsrat, Mentor, Lieferketten (2026-12-08)

Ziel: Mehrwert über Saisons, ohne den fairen Neustart der Depots zu kippen – keiner der drei Bausteine zahlt Geld an Spieler
(`firmnet.js`, Einstellungen „Spielerfirmen: Einfluss & Netzwerk“).

- **Wirtschaftsrat:** bis zu `netCouncilSize` (3–5) Gründer der Unternehmer-Rangliste der Vorsaison, Rivalen ausgenommen.
  Wirkung nur über eine Vorlage je Mitglied und Saison im normalen Gesetzgebungsverfahren (kein Budget, keine Zusatzstimmen);
  fördernde Bausteine für die eigene Branche sind gesperrt. Ein Bausteingesetz wirkt höchstens ±5 % auf den Gewinn einer Branche.
- **Mentor:** höchstens `netMentorMax` (2) Mentees. Vorteil: Tipps und je Rolle eine Stufe beim schwächsten Bewerber. Karriere:
  `netMentorCareer` (8) Punkte je Börsengang, höchstens `netMentorCareerMax` (16) je Saison, nur nach mindestens einem
  gemeinsamen Quartalsbericht; der Saisondeckel der Karriere gilt weiter. Gesperrt bei gleichem Anschluss oder ab
  `netMentorMultiScore` (50) Punkten der Mehrfachkonto-Erkennung.
- **Lieferkette:** je passendem Vertrag `netSupplyChainK` (0,4 %) aufs Gewinnniveau bei voller Kette (Gewicht ≥ 0,3 in
  `economy.SUPPLY`, darunter anteilig), je Firma höchstens `netSupplyBonusMax` (1 %); täglich abgeglichen und bei Vertragsende
  genau zurückgenommen. Lieferant: Lieferumsatz höchstens `netSupplyRevPct` (5 %) des Quartalsumsatzes. Insolvenz eines
  Partners: höchstens `netDefaultHitQ` (0,5) Quartalsvolumen und `netDefaultCapPct` (1 %) des Eigenkapitals – keine Kettenreaktion.

Test: `firmnet.test.js`.

## 34. Spielerfirmen: Wachstum über Saisons (2026-12-08)

Neu in `firmgrowth.js`: Langzeitprojekte, Firmenstufen mit WIBO-10-Aufnahme und Saisonthemen. Einheit wie überall in der
Firma: `E` = Quartalsgewinn, Wert einer Firma rund 60 E (`VQ_REF`). Alle Wirkungen über Kasse und Gewinnniveau, nie über
den Kurs; Wirkungen kommen nur zum Saisonwechsel und **vor** dem Neusetzen der Ranglistenbasis (`firm.rebase`), zählen
also für keine Saison-Rangliste.

**Langzeitprojekte** (Fortschritt je Quartalsbericht, Verzögerung mit fester Zufallsquelle je Firma/Projekt/Bericht):

| Projekt | ab | Start | je Quartal | Quartale | Verzögerung | Wirkung ab nächster Saison | grob im Firmenwert |
|---|---|---:|---:|---:|---:|---|---:|
| Forschungszentrum | Mittelstand | 2,5 E | 0,15 E | 3 | 20 % | Gewinnniveau +4 %, Wachstum +0,3 Pp./Jahr | ≈ 5 E bei ≈ 3,1 E Kosten |
| Neues Werk | Mittelstand | 4 E | 0,2 E | 4 | 25 % | Gewinnniveau +7 %, Wachstum +0,2 Pp./Jahr | ≈ 6 E bei ≈ 5,2 E Kosten |
| Auslandsniederlassung | Konzern | 1,2 × Markteintritt | 0,1 E | 3 | 30 % | Markt über `firmAbroadMax`, Anlauf ab Stufe 2, Qualität ×1,15 | ≈ Markteintritt |

Verzögerung × 1,4 bei Stimmung unter 45, × 0,75 ab 70, mal `firmLongDelay`. Deckel `firmLongCapK` 25 % Gewinnniveau je
Firma. Lohnt sich nur über mehrere Saisons: Die Kosten drücken die laufende Saison, der Nutzen kommt danach.

**Stufen** (Mio. €, mal `firmTierScale`): Mittelstand ab 12 Jahresumsatz, 60 Wert, 4 Berichten; Konzern notiert, 30
Jahresumsatz, 150 Börsenwert, 2 Saisonwechsel seit Gründung. Eine frische Firma (25.000 € Einlage, 1 : 2.000) hat rund
10 Mio. € Jahresumsatz und 50 Mio. € Eigenkapital – Mittelstand nach gut einem Jahr Wachstum, Konzern meist erst mit
Zukäufen, Ausland und Produkten.

**WIBO-10:** Die Computerwerte des Index haben 3,9–60 Mrd. € Börsenwert; eine Spielerfirma käme nach reinem Börsenwert
nie hinein. Deshalb eine feste Regel der Börse Wiborien (eigene Plätze `firmIndexSlots`, Standard 1): notiert, Konzern seit
einer Saison, Börsenwert ≥ 400 Mio. € (`firmIndexMcap`), Ø Tagesumsatz ≥ 0,2 Mio. € (`firmIndexTurnover`), Streubesitz
≥ 25 %, bei zwei Überprüfungen in Folge (`firmIndexReviews`). Die Firma ersetzt den kleinsten Wert; zum Bleiben genügen
60 %. Tausch wie beim Nachrücken nach einem Börsenrückzug (`indices.onDelist`): Basis verkettet, übrige Indizes still neu
gewichtet (verkettet), Index-ETFs schichten bei gleichem NAV um. „ETFs kaufen nach“ ist ein gestreckter institutioneller
Auftrag im Orderbuch (`firmIndexFlow` × normal, wie Grünfonds Waldmark) – das Gewicht der Firma im WIBO-10 bleibt wegen
der kleinen Aktienzahl winzig. Test: Indexstand, WIBO-Mid und NAV vor/nach dem Tausch gleich (`firmgrowth.test.js`).

**Saisonthemen:** acht Themen mit je zwei Branchen, Auswahl mit fester Zufallsquelle je Saison, nie zweimal hintereinander.
Ankündigung `firmThemeLeadDays` (7) Tage vor Saisonende (höchstens ein Viertel der Saison). Wirkung täglich: Branchenstimmung
der Themenbranchen +0,02 bis höchstens `firmThemeMood` 0,1 (nie darüber, nie nach unten). Über die Kursdrift
(Stimmung × 0,8 je Jahr) sind das bei vollem Deckel etwa +8 % je Jahr, also gut 2 % je Saison – über die Quartalszahlen
(Stimmung × 0,04) +0,4 % Überraschung je Quartal. Spielerfirmen der Branche zusätzlich +2 % Gewinnniveau für die Saison
(`firmThemeBoost`, Schwerpunkt die Hälfte, zum nächsten Saisonwechsel wieder heraus). Schwerpunkt umstellen: 0,5 E.

## 35. Wettbewerb über Saisons: Unternehmer-Liga und Vorkaufsvorsprung (2026-12-08)

(`firmleague.js`, Einstellungen „Spielerfirmen: Liga & Vorkauf“; Abschnitt 34 ist für das Wachstums-Paket reserviert.)

- **Unternehmer-Liga:** je Saison 25/18/15/12/10/8/6/4/2/1 Punkte für Platz 1–10 der Unternehmer-Rangliste, danach 1, dazu
  3 je Meilenstein (höchstens `firmLeagueMileCap` = 12). Nach vier Saisons „Unternehmer des Jahres“: nur Rahmen, Titel,
  Ruhmeshalle – kein Geld, keine Karrierepunkte, keine Spielwerte. Gewertet wird vor einer Übergabe (Vermächtnis): die Punkte
  gehen an den Gründer der abgelaufenen Saison.
- **Vorkaufsvorsprung:** Depots überstehen den Saisonwechsel nicht, gespeichert wird nur der Anspruch (Wert, Quote, Ziel,
  Aktienzahl). Berechtigt ist je Firma der größte Aktionär außerhalb der Gründergruppe, wenn seine Beteiligung zum Saisonende
  mindestens `firmClaimMinPct` (10 %) des Startkapitals wert ist (Standard 10.000 €). Eine Abwehr-Kapitalerhöhung verwässert den
  gespeicherten Wert; fällt er unter die Schwelle, erlischt der Vorsprung. Frist `firmClaimDays` (10 Handelstage), Bedenkzeit `firmClaimGraceDays` (2), Mindestaufschlag
  `firmClaimPrem` (10 % statt 20–40 % bei gewöhnlichen Übernahmeangeboten), Abklingzeit `firmClaimCooldown` (2 Saisons),
  weißer Ritter kostet `firmClaimKnightPct` (1,5 %) des Firmenwerts. Keine Gratisanteile; das Angebot läuft über die gewöhnliche
  Übernahme (Gründergruppe über 50 % ohne Andienung = kein Zustandekommen) und ist durch Bonität (BB−) und `firmBuyMaxPct`
  gedeckelt. Keine Vorsprünge bei vereinbarter Nachfolge (Vermächtnis), für Rivalen oder vom selben Anschluss.
- **Schwelle (0.117.1):** Ursprünglich 20 % aller Aktien. Mit Startkapital 100.000 € und Börsenwerten von 50–100 Mio. € war das
  (auch gemessen am Streubesitz) unerreichbar. Deshalb zählt jetzt der größte Fremdaktionär mit einem Mindesteinsatz relativ
  zum Startkapital: erreichbar, aber ein echter Einsatz.

Test: `firmleague.test.js`.

## 36. Wertung und Einsatz: Wertungsrendite, symmetrisches Alpha, Tippspiel und Analysen mit Einsatz (2026-12-09)

(`riskscore.js`, `progress.js` Ranglisten/Liga/Saisonende, `career.js` Baustein „Rendite gegen WIBO-10“, `predict.js`,
`analyses.js`; Einstellungen `scoreRiskK`, `scoreFreeVol`, `analysisMinTargetPct`, `analysisXpWeek`, `predictDayRound`.)

### Befund vorher

- Saisonrang, Liga und Karriere-Perzentil sortierten nach roher Rendite, das Karriere-Alpha war bei 0 abgeschnitten
  (`clamp(alpha, 0, 20)`). Die Belohnung war damit konvex: Wer hinten lag, fuhr mit Turbos 20× auf viele Basiswerte am
  besten (Verlust kostet nichts, ein Glückstreffer bringt Podest und Aufstieg).
- Tippspiel: Fehltipps kosteten nichts, eine Serie brachte bis +10. Wer jede Frage tippte, lag vorn. Die Zinsfrage nannte die
  Markterwartung („Markt folgen“ fast sicher), die Indexfrage schloss erst zur Vorbörse, wenn die Indikation feststand.
  Getippt werden konnte nur von 17:35 bis 08:00.
- Analysen: Richtung +10 ohne Malus, Kursziel 1 Cent über dem Kurs brachte bei jedem Treffer weitere +10, Likes unter
  Freunden bis +10.

### Wertungsrendite

`Wertung = Rendite − k · max(0, Schwankung − Freibetrag)` mit

- Schwankung = √Σ r², r = Tagesveränderung des Depots (Schluss zu Schluss, dazu der laufende Tag), in Prozent;
- Freibetrag = f · √max(Tage, 20), f = `scoreFreeVol` = 2 % je Tag (etwa ein einzelnes Aktieninvestment; der WIBO-10
  schwankt 0,9 % je Tag, gestreute Depots 1–1,5 %); die Untergrenze 20 Tage verhindert, dass zu Saisonbeginn schon ein
  einzelner guter Tag Abzug kostet;
- k = `scoreRiskK` = 2.

Eigenschaften: Ohne großen Hebel ist die Wertung gleich der Rendite (Rendite bleibt das Herz). Die Rendite wächst mit den
Tagen, der Abzug nur mit ihrer Wurzel. Ein einzelner großer Tag wird fast ganz abgezogen. Keine Schätzung von Mittelwert
oder Standardabweichung, daher robust bei wenigen Tagen (0 Tage: kein Abzug). Bestehende Spielstände stellen erst zur
nächsten Saison um (`prog.riskFrom`; neue Spielwelten sofort), die laufende Saison wechselt nicht mittendrin die Regeln.

Sortiert wird danach: Gesamt-Rangliste (Podest, Ruhmeshalle, Saisonsieger-Erfolge), Liga-Tabelle und Auf-/Abstieg,
Perzentil der Karriere. Die Rangliste „Gesamt“ und die Liga zeigen die Spalten „Rendite“ und „Wertung“ getrennt, über der
Tabelle steht die eigene Aufschlüsselung (Rendite, Abzug, Schwankung, Freibetrag, Tage).

Gewählt nach der Simulation unten: k = 1 bei f = 1,5 % kostete auch Depots mit nur 3 Aktien schon Abzug, ließ der
Turbo-Streuung aber noch 12 % der Saisonsiege. k = 2 bei f = 2 % lässt gewöhnliche Depots unberührt (Abzug 0) und senkt die
Turbo-Streuung unter die soliden Strategien. Verworfen: Sharpe-Quote mit Mindeststreuung (Rendite ist dann nicht mehr das
Herz, Verluste würden gestaucht) und Abzug nach größtem Rückgang (ein Glückstreffer ohne Zwischentief hat keinen).

### Karriere: Alpha in beide Richtungen

Baustein „Rendite gegen WIBO-10“: je Prozentpunkt Vorsprung +1 (bis +20), je Prozentpunkt Rückstand −1 (bis −10,
`ALPHA_FLOOR`), +5 bei positiver Rendite wie bisher. Die Saisonsumme bleibt zwischen 0 und dem Deckel – eine Saison kostet
nie Punkte aus früheren Saisons.

### Battles und Turniere (geprüft, unverändert)

Battles dauern 5 Minuten bis 24 Stunden; für die Wertungsrendite fehlen dort die Tagesreihen, und eine Kennzahl aus
Minutenwerten wäre eine andere Regel als die der Saison. Der Einsatz besteht schon: Elo (K 32) sinkt bei jeder Niederlage,
und im Karriere-Baustein zählen nur Siege (2 je Sieg, höchstens 10). Ein Hebel-Glückstreffer im Battle bringt also höchstens
einen Sieg; das ist gewollt (kurzes Duell, binäres Ergebnis).

### Tippspiel mit Einsatz

(Punkte mit Nachkommastelle, Ausgangslage der Zahlenfrage und Erfahrung seit Abschnitt 67 geändert.)

- Sicherheit je Tipp: vorsichtig, normal, sicher (`CONF`, Anteil 0,2 / 0,5 / 0,8 des Wegs von der Ausgangswahrscheinlichkeit
  b zur Gewissheit). Punkte nach quadratischer (Brier-)Regel `S = (o − b)² − (o − c)²`, normiert auf (1 − 1/Anzahl)² und die
  Grundpunkte der Frage. Ja/Nein mit 10 Grundpunkten: vorsichtig +4/−4, normal +8/−12, sicher +10/−22. Ehrlich: Am besten
  fährt im Mittel, wer die Stufe wählt, die seiner Trefferchance entspricht; Raten kostet auf jeder Stufe.
- Zinsfrage: Die Markterwartung bleibt bekannte Information (sie steht im Text), b ist aber die Markterwartung der gewählten
  Antwort zum Zeitpunkt des Tipps. Wer dem Markt folgt (90 % „halten“), bekommt 0 und riskiert −5; Abweichungen bringen bei
  Treffer bis +27.
- Indexfrage: gewertet gegen die vorbörsliche Indikation zum Zeitpunkt des Tipps (wie WiboCoin gegen den Kurs beim Tipp).
  Ein später Tipp kennt die Indikation, gewinnt damit aber nichts.
- Tagesrunde (`predictDayRound`): ab der Eröffnung Zahlen und Zinsentscheid des nächsten Handelstags (bis zur Vorbörse) und
  „Schließt der WIBO-10 morgen höher als heute?“ (bis Handelsschluss, Bezug ist der heutige Schluss, aufgelöst zum nächsten
  Schluss). Die Abendrunde legt Zahlen und Zinsentscheid nicht doppelt an.
- Punkte können negativ sein (Rangliste „Prognose-Profis“), XP nur für Plus-Punkte. Der Serienbonus entfällt; die Serie
  bleibt als Anzeige.

### Analysen nach Größe und Treffsicherheit

- Aktien gegen den WIBO-10 (sonst bringt „steigt“ schon wegen des Marktanstiegs Treffer), übrige Werte absolut.
- Richtung: Treffer +4 bis +10, Fehltreffer −4 bis −10, nach `m = min(1,5; |Bewegung| / erwartete Bewegung)`, erwartete
  Bewegung = Vola · √(Horizont/252).
- Kursziel: Mindestabstand `analysisMinTargetPct` (3 %) bzw. halbe erwartete Bewegung; erreicht `5 + 5 · min(2; Abstand /
  erwartete Bewegung)`, verfehlt −3.
- „Hilfreich“ nur von Spielern ohne Folgen-Beziehung (in beide Richtungen) und außerhalb des eigenen Clans, höchstens +5.
- XP nur aus Plus-Punkten, höchstens `analysisXpWeek` (60) je Woche.

### Messung vorher → nachher

Monte-Carlo (`mc-wertung.mjs` im Scratchpad, 2.000 Saisons à 63 Handelstage, 42 Spieler, je 6 je Strategie; Markt nach
Abschnitt 14/22: WIBO-10 Tages-SD 0,9 %, +6,5 % p. a., Einzelaktien ≈ 32 % p. a. mit Zahlensprung, Value trifft zu 75 %
unterbewertete Werte mit +3 % je Saison; Turbos 20×: Knock-out bei −5 %, Finanzierung 5 % p. a. auf den Basiswert, Spanne
1 %; Turbo-Streuung = 80 % des Depots in 10 Turbos, Nachkauf nach Knock-out; Aufholjagd = Index bis Tag 42, dann
Turbo-Streuung, wenn unter +3 %). „Roh“ = alte Regeln (Rang nach Rendite, Alpha ab 0), „neu“ = Wertungsrendite und
symmetrisches Alpha (Karriere ohne Liga, Ziele, Battles, Firma; Saison mindestens 0). Werte je Spieler:

| Strategie | Ø Rendite | Ø Abzug | P(Verlust) | Podest roh / neu | Top 10 % roh / neu | Ø Perzentil roh / neu | Aufstieg roh / neu | Karriere Ø roh / neu |
|---|---|---|---|---|---|---|---|---|
| Index halten | +1,6 % | 0,0 Pp. | 45 % | 0,2 % / 0,4 % | 0,6 % / 1,0 % | 59 / 63 | 27 % / 31 % | 26,6 / 27,8 |
| Value 8 Aktien | +3,5 % | 0,0 Pp. | 37 % | 5,9 % / 9,5 % | 10,7 % / 15,8 % | 68 / 71 | 47 % / 52 % | 33,8 / 33,9 |
| Value 3 Aktien | +3,5 % | 0,0 Pp. | 40 % | 17,0 % / 23,4 % | 22,2 % / 28,7 % | 64 / 67 | 46 % / 50 % | 34,9 / 34,4 |
| Aktiver Zocker (Kosten) | −2,6 % | 0,0 Pp. | 61 % | 6,2 % / 8,5 % | 8,3 % / 10,9 % | 47 / 50 | 23 % / 26 % | 22,9 / 19,9 |
| Turbo 5× Index, 30 % | +0,5 % | 0,1 Pp. | 57 % | 1,0 % / 1,8 % | 1,8 % / 3,0 % | 52 / 55 | 19 % / 22 % | 24,4 / 22,9 |
| Turbo-Streuung 20× | +15,6 % | 392 Pp. | 89 % | 8,1 % / 2,8 % | 9,1 % / 3,0 % | 18 / 11 | 10 % / 3 % | 10,7 / 4,5 |
| Aufholjagd 20× ab Tag 42 | +4,7 % | 103 Pp. | 47 % | 11,6 % / 3,6 % | 14,0 % / 4,2 % | 50 / 42 | 28 % / 17 % | 27,3 / 19,4 |

Saisonsiege (Anteil der Saisons, 6 Spieler je Strategie): Turbo-Streuung + Aufholjagd vorher 50,6 %, nachher 19,9 %; Value
8 + Value 3 vorher 35,7 %, nachher 59,0 %.

Lesart: Vorher war die Aufholjagd für jemanden, der hinten liegt, die beste Wahl (Podest 0,2 % → 11,6 %, Aufstieg 27 % →
28 %, Karriere 26,6 → 27,3). Nachher kostet sie Aufstieg (31 % → 17 %) und Karrierepunkte (27,8 → 19,4); das Podest bleibt als
kleine Restchance (3,6 %). Die Turbo-Streuung hat im Mittel sogar die höchste Rendite (+15,6 %, getragen von seltenen
Vervielfachungen bei 89 % Verlustsaisons), dominiert aber nicht mehr: Podest je Spieler 2,8 % gegen 9,5 % (Value 8) und
23,4 % (Value 3). Solide Strategien gewinnen häufiger als vorher; maßvoller Hebel (Turbo 5× auf 30 % des Depots) kostet
praktisch nichts (0,1 Pp.).

Tippspiel und Analysen (`mc-tipps.mjs`, erwartete Punkte; Tippspiel je Saison mit täglich Index, WiboCoin und Branche, alle
30 Tage Zinsentscheid mit 90 % Erwartung „halten“):

| Strategie | vorher | nachher |
|---|---|---|
| Tipps: jede Frage zufällig (normal) | +878 | −623 |
| Tipps: jede Frage zufällig (sicher) | +881 | −1.778 |
| Tipps: später Indextipp mit Kenntnis der Indikation (alt 80 % Treffer angenommen) | +803 | −374 |
| Tipps: Zinsfrage, Markt folgen | +29 | −1 |
| Tipps: Kenner (65 % Index, 20 % Branche), normal | +1.289 | −74 |
| Tipps: Kenner (65 % Index, 20 % Branche), vorsichtig | +1.292 | +170 |
| Analyse: immer „steigt“, Kursziel 1 Cent bzw. Mindestabstand | +10,2 | −0,0 |
| Analyse: immer „steigt“ ohne Kursziel | +5,1 | −0,0 |
| Analyse: Kenner, 1 % Vorsprung je 5 Tage | +5,9 | +1,7 |
| Analyse: Kenner mit Kursziel 1 erwartete Bewegung | +8,2 | +1,6 |

Der Kenner mit „normal“ verliert, weil „normal“ bei der Branchenfrage (9 Antworten) 56 % Sicherheit bedeutet, er aber nur zu
20 % trifft – die ehrliche Regel belohnt die passende Stufe („vorsichtig“ = 29 %). Die Prozentzahl steht deshalb an jeder
Antwort.

Tests: `riskscore.test.js`, `progress-risk.test.js`, `career.test.js`, `predict.test.js`, `analyses.test.js`,
`afterhours.test.js`.

## 37. Takt und Einstieg (2026-12-09)

(Befund: Audit C „Spielertypen über eine Woche“. Messung: Zeitraffer einer Echtzeit-Woche Mo 11.–So 17.01.2027, drei
Spielertypen, Sitzungen 12:30 und 20:00, Seeds 1–3. Mittelwerte je Woche.)

| Kennzahl | Neuling vorher | Neuling nachher | Börsenspieler vorher | Börsenspieler nachher | Gründerin vorher | Gründerin nachher |
|---|---|---|---|---|---|---|
| Sitzungen ohne Entscheidungsanlass (von 14) | 6 | 5,7 | 6,7 | 5,7 | 6,7 | 6 |
| Pushes je Woche | 30,3 | 7,7 | 29 | 16 | 20,3 | 12 |
| davon Fortschritt/XP | 18,3 | 0 | 14 | 0 | 8 | 0 |
| höchstens Pushes in einer Stunde | 7 | 2 | 4 | 2 | 5 | 2 |
| höchstens Pushes an einem Tag | 13 | 4 | 11 | 6 | 10 | 4 |
| verpasste Fristen „nur 22:30“ | 1 (HV) | 0 | 0,7 (HV) | 0 | 0 | 0 |
| verpasste Fristen „nur 12:30“ / „10 + 16 Uhr“ | 4 (Tipps) | 4 (Tipps) | 4 | 4,3 | 4 | 4 |

Verpasste Tipps sind Sache der Tipp-Runde (R1-C). Die Nachher-Messung lief vor der letzten Korrektur des Parlamentstakts
(Abstimmung endet mit 2 h Toleranz am 20-Uhr-Termin): Darin kamen 2 Vorlagen je Woche statt 3, weil jede Abstimmung auf den
übernächsten Abend rutschte. Mit der Korrektur folgt etwa alle 48 h eine.

- **Tagesaufgaben nach Börsenphase** (`progress.js`): `dayLeft()` teilt den Tag in vor Schluss, Abendhandel, danach und
  handelsfreie Tage (30 min Puffer). Aufgaben mit `need` `trade`/`book`/`auction`/`evening` werden nur gezogen, wenn sie
  noch erfüllbar sind; bei jedem Abschnittswechsel werden unbegonnene Aufgaben neu geprüft. Neu: „Order vormerken“
  (`d_plan`) und „im Abendhandel handeln“ (`d_evening`).
- **Hauptversammlungen** enden mit der Vorbörse des nächsten Handelstags statt um 22 Uhr.
- **Sammelmeldungen** (`bundle.js`, Schalter `bundleBursts`): Eröffnung (−1 bis +3 min) und Schluss (17:30 bis Ende
  Schlussauktion + 3 min) werktags; Orders, Aufgaben, Stufen, Freischaltungen, Erfolge, Zeitung, Coach, Wochenbrief gehen
  still in den Posteingang, danach eine Sammelmeldung. Push für „Erfolge & Fortschritt“ ab Werk aus (gespeicherte
  Einstellungen bleiben).
- **Entscheidungskarten** (`decide.js`): Ad-hoc-Meldung, Zahlen heute/morgen oder Ex-Tag eines gehaltenen Werts →
  „halten, nachkaufen oder absichern?“ mit Ursache, Kursziel, Frist bis zum nächsten Handelstag; höchstens 3; Rückmeldung
  am Folgetag. „Plan für Montag“ an handelsfreien Tagen mit Notizen und Rückmeldung nach der Eröffnung.
- **Turnier-Anmeldung** der Wochenend-Modi bis Samstag 18 Uhr; **Parlament** etwa alle 48 h (nächste Vorlage geht in die
  Lesung, während die laufende Abstimmung noch offen ist).
- **Einstieg:** höchstens eine Freischaltung je Handelstag (`unlPerDay`), Tage-Bedingungen gestreckt (Battles 3,
  Politik/Short 5, Hebel 7, Übernahmen 10); Handelstage zählen erst nach dem Schluss (Sonntags-Registrierung: Montag ist
  Tag 1). Einstiegsaufgaben auf 5 Tage verteilt (`onbStaged`), früher Erledigtes wird vorgemerkt. Rundgang mit 4 Karten;
  erste Order ohne vorausgewählten Wert, mit Begründungshilfe, vorgemerkt „bis Ausführung“; erste Ausführung einzeln.
  Rivalen fordern niemanden heraus, für den Battles gesperrt sind.

Tests: `takt.test.js`, `rivals.test.js`, `unlocks.test.js`, `stufen.test.js`, `specialevents.test.js`.

## 38. Unternehmer-Wertung entschärft: Nachfolge, Teilangebot, Saison-Rendite, Gründerdividende (2026-12-09)

(`firmlegacy.js`, `firmleague.js`, `firmgov.js`, `firmmodel.js`, `career.js`; Strategie-Turnier 12 Seeds × 5 Saisons × 3 Firmen
je Strategie, vorher = Stand vor dieser Änderung.)

- **Nachfolge (Phantom-Verkauf):** Ein Rivale konnte mehreren Gründern gleichzeitig zugesagt werden; übergeben wurde nur eine
  Firma, die Karrierepunkte und der Titel „Serienunternehmer“ kamen trotzdem für alle. Im Turnier vorher 48 Vereinbarungen,
  7 vollzogen. Jetzt ist der Käufer mit der Vereinbarung fest vorgemerkt (ein Käufer je Saison, er gründet auch nicht selbst,
  ein Börsengang ruht so lange). Punkte bucht `career.bookFirmSale` erst nach der Übergabe beim Saisonwechsel. Scheitert sie
  doch, bleibt die Firma beim Gründer: keine Punkte, dafür die Gründerdividende. Turnier nachher: 11 Vereinbarungen,
  11 vollzogen.
- **Vorkaufsvorsprung neu (Berechtigung unverändert):**
  - (a) Teilangebot an den Streubesitz bis knapp unter 30 % (`stakeCap`, also kein Pflichtangebot), Mindestaufschlag
    `firmClaimPrem` 5 %. Die Annahmequote des computergesteuerten Streubesitzes steigt mit dem Aufschlag
    (0,25 + 3 × Aufschlag). Bei Überzeichnung wird anteilig zugeteilt. Meldeschwellen werden veröffentlicht, andere
    Übernahmen des Ziels ruhen. Die Gründergruppe dient nicht an.
  - (b) Vorkaufsrecht für die Saison: Eine Nachfolge geht auf Wunsch an den Inhaber, zu denselben Bedingungen.
  - (c) Mit dem Paket bekommt die Bieterfirma einen Sitz im Aufsichtsrat und auf der HV Stimmgewicht nach ihrem Anteil.
  - Das Paket ist bilanziell Schuld der Bieterin (`nd`). Der Verkauf läuft mit 3 % Paketabschlag.
  - Abwehr: Die Kapitalerhöhung ist jetzt eine Bezugsrechtsemission der Gründer zum Kurs, bezahlt aus dem Depot. Die
    Gründergruppe wächst also, statt unter 50 % zu fallen (höchstens bis `firmMaxStakePct`). Der weiße Ritter bleibt.
- **Rangliste:** Die Gesamtrendite (TSR) wird wie der Depotwert (`#unitPrice`) mit dem um Prognose und Ad-hoc bereinigten Kurs
  gerechnet (`cleanPrice`). Sie gilt je Saison: Die Basis setzt `rebase` → `tsrMark`. Bisher lief sie seit dem Börsengang,
  passte also nicht zum Neustart der Depots und häufte Vorsprung über Saisons an.
  - Die Dividendenpunkte (5 je Zahlung, höchstens 30) entfallen ganz. Ausschüttungen stecken über `dpsCum` schon in der TSR
    und wurden doppelt gezählt.
  - Vorher lieferte „dividende“ 22 von 54 Score-Punkten über Dividenden. Nachher ist die Korrelation des Scores mit der TSR
    0,96; Rating und Meilensteine liegen bei 0,18 bzw. 0,16.
- **Gründerdividende:** Sie richtet sich nach der Einlage statt nach dem Startkapital: `legacyDivPct` 2 % der eingezahlten
  Einlage der Gründergruppe × Faktor 0,6–1,8, gedeckelt bei `legacyDivMaxPct` 1 % des Startkapitals je Firma. Aufgeteilt wird
  nach Einlage, und ein Käufer ohne Einlage bekommt nichts. Bei 25.000 € Einlage sind das im Standard etwa 500 € (0,5 % des
  Startkapitals), höchstens 1.000 €.
  - Vorher (1,5 % bzw. 2,5 % des Startkapitals) machte sie im Median 18–24 Prozentpunkte der Gründerrendite aus: Ø 3,9–7,1 Tsd. €
    je Gründer, mit Dividende +10 bis +35 %, ohne −8 bis +9 %. Für Gründer mit kleiner Einlage war sie die Hauptrendite.
  - Nachher: Ø 1,4–2,3 Tsd. €; mit Dividende −2 bis +24 %, ohne −10 bis +16 %, also ein Beitrag von etwa 5–9 Punkten.

Turnier, Ligapunkte je Gründer:

| Strategie | vorher | nachher |
| --- | --- | --- |
| vorsichtig | 28,8 | 26,8 |
| aggressiv | 18,5 | 28,0 |
| dividende | 48,9 | 29,1 |
| forschung | 18,1 | 27,9 |
| lobby | 31,6 | 31,4 |
| netzwerk | 31,3 | 29,3 |
| nichts | 21,0 | 24,3 |
| serie | 29,1 | 22,4 |

„dividende“ war in 9 von 12 Seeds die beste Strategie; jetzt ist keine Strategie in mehr als 3 Seeds vorn. „serie“ verliert
die Phantompunkte: Die Verkaufspunkte fallen von 10,2 auf 3,1 je Gründer.

Tests:
- `firmlegacy.test.js`: Regression Phantom-Verkauf.
- `firmleague.test.js`: Teilangebot, Bezugsrecht, Sitz und Stimme, Vorkaufsrecht.
- `firmgov.test.js`: Rendite je Saison.

## 39. Spielerfirmen: Investieren lohnt, Risiko ist echt, Anlässe zum Entscheiden (2026-12-09)

(`firmmodel.js`, `firmplay.js`, `firmrules.js`, `firmops.js`, `firmgrowth.js`, neu `firmrisk.js` und `firmanlass.js`. Befund
aus dem Strategie-Turnier: 0 Insolvenzen in 288 Läufen, kein Langzeitprojekt in Betrieb, „nichts tun“ und „dividende“ vorn.)

**Investieren lohnt sich**
- `INVEST.offensiv.cost` 0,08 → 0,05: Mit 8 % Marge holte das Mehrwachstum die Kosten in typischer Spieldauer nie ein.
  Einbehaltener Gewinn finanziert mehr Wachstum (`PAYOUT_BOOST` 0,02 → 0,04).
- `DEBT.mittel/hoch.boost` 0,009/0,016 → 0,013/0,025 – dafür ist Kredit jetzt riskant (unten). Spielerfirmen nehmen den Kredit
  ihres Verschuldungsziels zügig auf (halber Weg je Bericht statt 14 %, `credit.js`). Sonst blieb „viel Kredit“ bei der Kasse
  aus Gründung und Börsengang jahrelang folgenlos.
- Firmenstufen: Mittelstand nach 2 statt 4 Berichten (der Echtzeit-Kalender bringt etwa einen Bericht je Saison).
  Langzeitprojekte: Start Forschungszentrum 2,5 → 1,5, Werk 4 → 2,5 Quartalsgewinne. Ein Teilwert (`LONG_PRE` = die Hälfte
  der Wirkung) wird mit jedem Fortschritt eingepreist; der Rest wirkt ab dem Bericht der Fertigstellung, nicht mehr erst
  zum Saisonwechsel. Investitionskredit (`LONG_CREDIT`: 6 % Gebühr, nur bis Note BB) statt Quartalsbudget.
- Projekte mit abnehmendem Grenznutzen: „groß“ kostet das 1,6-Fache, bringt das 1,4-Fache und hat 3 Punkte weniger Chance;
  „klein“ 0,5/0,6 und 2 Punkte mehr. Jedes eigene Produkt am Markt senkt den Ertrag eines neuen um 20 % (`PROJ_SAT`). EV bei
  einer Bewertung von 60 Quartalsgewinnen: klein +0,23, mittel +0,22, groß +0,10 Quartalsgewinne.
- Stufenentscheidung (`firmops.decideStage`): Nach jeder bestandenen Stufe gibt es einen Befund (stark 30 % / ordentlich 45 % /
  schwach 25 %, Chance +6 / 0 / −10 Punkte). Dann wählt der Gründer bis 20 Uhr: zügig (Kosten ×0,9, Zeit ×0,7, −8 Punkte),
  wie geplant, gründlich (×1,35, ×1,2, +8 Punkte) oder beenden. Ohne Wahl gilt spätestens am nächsten Handelstag „wie
  geplant“. KI-Rivalen gehen sofort nach Plan weiter.
- Laufende Kosten: Werbung (wenig 2 %, viel 5 %) und jeder weitere Standort (0,6 %) mindern das Gewinnniveau
  (`firmops.syncRun`, `pf.run`), statt bar gebucht zu werden. Die Marke wirkte über das KGV etwa 60-fach, die Kosten nur 1 : 1.
- Budget strenger: Überziehen kostet 50 % statt 25 % Aufschlag und 3 Punkte Ansehen. Mehr als den doppelten Rahmen
  finanziert die Bank in einem Quartal nicht vor (`BUDGET.overMaxK`).

**Risiko ist echt** (`firmrisk.js`)
- Zinsaufschlag: Unterhalb von BBB je Bericht `Nettoschulden × (spreadPp(Note) − spreadPp(BBB)) / 4` als Sondereffekt
  „Zinsen“.
- Kreditauflagen: Vorwarnung ab Verschuldung 3,0 EBITDA oder Note BB−. Bruch ab 4,0 EBITDA, bei Zinsdeckung unter 2,5,
  Note B oder ohne EBITDA. Dann Bankgespräch, Frist 5 Handelstage:
  - tilgen (Verschuldungsziel eine Stufe tiefer, 0,15 E Notverkauf),
  - Verzicht (0,25 E, steigend, höchstens zweimal),
  - Kapitalerhöhung (nur notiert).
- Ohne Antwort kündigt die Bank: Kredit auf „wenig“, 0,6 E Strafe, Note +1 für vier Berichte, Ansehen −10. Bricht die Firma
  die Auflagen in den vier Berichten nach der Kündigung erneut oder ist das Eigenkapital beim Bruch ≤ 0: Insolvenz, im
  nächsten Tagestakt.
- Preisschocks: je Strom, Gas, Öl und Dollar 8 % je Quartal (täglich anteilig, nur solange Spielerfirmen laufen), Sprung
  0,5 / 1,5 / 4 mit 60 / 30 / 10 %. Treffer `Sprung × 1,5 × Anteil am Geschäft × (1 − abgesichert) × E`, für alle Firmen
  zugleich.
- Absichern hat einen Wert: Die Gebühr beträgt jetzt 1,2 % des Nennwerts je Quartal Laufzeit (vorher einmalig 0,8 %), etwa so
  viel, wie die Schocks im Mittel kosten. Dazu zählt das offene Risiko `u = Σ 1,5 × Anteil × (1 − abgesichert)`:
  - Note `+2 × (u − 0,08)` (`b.riskAdj` in `credit.scoreNotch`),
  - Bewertung `−0,08 × (u − 0,08)`,
  - Gewinnstreuung `−0,15 × (Streuung − 0,15)` (log., `f.riskLog` in `fundamentals.fundamentalValue`).

**Anlässe zum Entscheiden** (`firmanlass.js`)
- Mindestens ein Vorstandsanlass je Woche: ab 3 Handelstagen mit 35 % je Tag, spätestens nach 5. Nur für menschliche
  Gründer und nicht während einer Krise.
- Frist `firmops.dueEvening` (20 Uhr, im Zeitraffer ein halber Handelstag), sonst gilt die markierte Standardantwort.
- Arten: Zulieferer in Not, Rabattforderung, Schlüsselkraft, Gelegenheit (aus dem Budget), Eilauftrag. Keine Antwort
  dominiert nach Mittelwert und Streuung (Test).
- Der Einsatz wird mit 21/Quartalslänge skaliert. So bewegen die etwa 13 Anlässe je Echtzeit-Quartal zusammen nicht mehr als
  die großen Hebel.

**Messung** (Turnier 8 Seeds × 4 Saisons × 3 Firmen je Strategie). Antworten im Turnier:
- Bank: aggressiv handelt Verzichte aus, alle anderen tilgen.
- Anlässe: vorsichtig wählt die kleinste Streuung, alle anderen den besten Mittelwert.
- Stufen: aggressiv zügig, vorsichtig gründlich.

| Strategie | Gründerrendite Median vorher | nachher | P10 / P90 nachher | Ø TSR vorher | nachher | Insolvenz nachher | Note Ende nachher |
| --- | --- | --- | --- | --- | --- | --- | --- |
| vorsichtig | +13,3 % | +14,6 % | −8,5 / +37,4 % | +2,3 % | −0,3 % | 0 % | 6,1 |
| aggressiv | +9,6 % | +9,9 % | −28,6 / +33,5 % | +2,0 % | −0,6 % | 4 % | 12,8 |
| dividende | +18,6 % | +7,0 % | −7,2 / +47,3 % | +10,2 % | +5,7 % | 0 % | 7,6 |
| forschung | +2,4 % | +4,8 % | −16,7 / +44,7 % | +0,5 % | +3,9 % | 4 % | 10,1 |
| nichts | +11,1 % | +15,7 % | −12,8 / +46,8 % | +10,4 % | +10,7 % | 0 % | 7,4 |

- Je Seed gemittelt liegen die Renditen nachher eng beieinander: vorsichtig +13,2, dividende +14,3, forschung +14,2,
  nichts +11,3, aggressiv +3,5 %.
- aggressiv streut am stärksten und hat Bankgespräche (3) und eine Insolvenz.
- Ein erster Lauf ohne Skalierung der Anlässe zeigte forschung +13,5 % und dividende +14,2 %. Die Unterschiede zwischen zwei
  Läufen sind so groß wie die zwischen den Strategien; keine Strategie dominiert.
- Langzeitprojekte werden gestartet, sind nach vier Saisons (etwa vier Berichten) aber noch nicht ganz in Betrieb. Bis dahin
  wirken sie über den Teilwert.
- Die Ligapunkte hängen an `rankScore` (Dividendenpunkte) und sind hier nicht verändert.

Tests: `firmrisk.test.js` (Zinsen, Auflagen, Bank, Insolvenz, Schocks, Anlässe, Stufenwahl); angepasst `firmgrowth.test.js`,
`firmplay.test.js`, `realtime.test.js`.

## 40. Spieltiefe: Saisonthese, Clan-Fonds mit Mandat, Ereignisaufschlag bei Scheinen (2026-12-09)

Drei Bausteine, die Entscheidungen mit Vorlauf belohnen: eine festgelegte These statt täglichem Hin und Her, ein
Clan-Fonds mit Regeln statt Vertrauen, und Optionsscheine, die Termine einpreisen.

### 40.1 Saisonthese (`thesis.js`, Karriere-Baustein „Saisonthese“)

- Abgabe nur in den ersten `thesisDays` = 5 Handelstagen (Zählung wie im Saisonrückblick ab `review.state.d0`, sonst
  ab Saisonbeginn). Bis zu 3 Aktien (keine Spielerfirmen, ETFs, Rohstoffe, Krypto) **oder** eine Branche (alle wählbaren
  Aktien, mindestens 2), Richtung „steigt“, „fällt“ oder „schlägt den WIBO-10“, Überzeugung niedrig/mittel/hoch. Danach
  gesperrt; im fremden Profil ab der Saisonmitte sichtbar (vorher nur „abgegeben“).
- Korb gleich gewichtet; Ausgangskurse werden bei Split und Abspaltung angepasst (`splits.js`, `spinoff.js`).
- **Wertung**: x = Korbrendite (fällt: −Rendite; schlägt: Rendite − Indexrendite). Überzeugung = angegebene
  Trefferwahrscheinlichkeit q (55 / 65 / 80 %). Punkte nach der quadratischen Regel wie im Tippspiel (Abschnitt 36):
  S = ((o − ½)² − (o − q)²) / ¼, × 12, × Größe m = ½ + |x| / (2 · erwartete Bewegung), 0,5 bis 1,5. Erwartete Bewegung =
  Korbschwankung (Korrelation 0,35) × Wurzel der Restlaufzeit, bei „schlägt“ die Schwankung gegen den Index, mindestens 2 %.
  „steigt“/„fällt“ getroffen, aber nur mit dem Markt (schwächer als der Index): halbe Punkte. Grenzen −20 bis +15.

| Überzeugung | Treffer (m = 1) | Fehlschlag (m = 1) | Erwartung bei 50 % Treffern | bei passender Trefferquote (ungerundet) |
| --- | --- | --- | --- | --- |
| niedrig (55 %) | +2 | −3 | −0,5 | +0,1 |
| mittel (65 %) | +6 | −8 | −1 | +1,1 |
| hoch (80 %) | +10 | −19 | −4,5 | +4,3 |

- Raten kostet im Mittel, „hoch“ am meisten; wer zu 80 % richtig liegt, fährt mit „hoch“ am besten (ehrliche Regel).
  Der Baustein ist klein gegen Platz (bis 40) und Alpha – ein Würzelement, kein neuer Hauptweg. Gewicht
  `careerWThesis` = 100 %.
- Titel „Vordenker“: zwei Saisons nacheinander voll getroffen (Treffer, nicht nur mit dem Markt). Kein Geld.
- Rivalen geben keine These ab.

### 40.2 Clan-Fonds mit Mandat (`clubs.js`)

- **Mandat** (nur Clanleitung; mit weiteren Anlegern per Abstimmung, Abschnitt 55): frei, Dividende (≥ 2 % Rendite aus letzter Quartalsdividende × 4, Anleihen, ETFs),
  Wachstum (≥ 8 % erwartetes Gewinnwachstum, ETFs), Absicherung (Anleihen, Gold, ETFs, Pharma/Konsum/Versorger/Immobilien).
  Geprüft werden neue Käufe beim Platzieren (`exchange.place`, `placeEvening`); Verkäufe sind immer erlaubt.
- **Größte Einzelposition** `fundMaxPosPct` = 25 % des Fondsvermögens (Absicherung: zwei Drittel, 16,7 %). Unter „frei“
  gilt keine Grenze – so bleiben bestehende Fonds unverändert.
- **Zugriff**: nur Clanleitung oder zusätzlich bis zu `fundManagersMax` = 3 benannte Mitglieder. Co-Manager handeln
  im Orderticket mit dem Konto „Clan-Fonds“ und können Fondsorders stornieren.
- **Erfolgsgebühr** `fundPerfFee` = 10 % vom Saisongewinn (Kasse nach Glattstellung minus eingezahlter Einstand), höchstens
  `fundPerfFeeCap` = 5.000 €; aufgeteilt nach der Zahl der Fondsorders je Manager in der Saison; ausgezahlt bei der
  Auflösung zum Saisonende, vor der Auszahlung an die Anleger und vor der Saisonwertung (zählt also für die Rendite der
  Manager). Wird der Fonds vorher aufgelöst (Clan aufgelöst, letzter Anleger gelöscht), entfällt sie. Verfallene Anteile
  gelöschter Konten zählen mit ihrem Einstand – sie sind kein Handelsgewinn.
  10 % sind halb so viel wie üblich bei echten Hedgefonds; mit Deckel kann ein großer Fonds die Rangliste nicht über die
  Gebühr kippen (5.000 € = 5 % des Startkapitals).
- **Vorlaufhandel** `fundFrontMin` = 30 Handelsminuten (im Zeitraffer anteilig am Handelstag): eigener Handel eines
  Managers im selben Wert und in dieselbe Richtung höchstens so lange vor einer Fondsorder → Meldung an alle Mitglieder,
  Eintrag im Fonds, Erfolgsgebühr der Saison verwirkt (bei der Clanleitung auch die tägliche Verwaltungsgebühr). Die Order
  wird nicht abgelehnt – Aufsicht statt Sperre. Die eigenen Ausführungen werden nur im Speicher gehalten (nach Neustart
  frisch); das genügt für ein 30-Minuten-Fenster.

### 40.3 Ereignisaufschlag und Vola-Crush (`derivatives.js`)

- Ereignisse aus dem Kalender: Quartalszahlen (`fund.nextEarningsDay`), Ex-Tag (`exDivDay`/`pendingDividend`), laufende
  Hauptversammlung (`g.agm.open`), Parlamentsabstimmung in Stufe „abstimmung“ mit Wirkung auf die Branche, Zinsentscheid
  (nur Index).
- Sprunggrößen j: Zahlen `derivEventEarn` = 6 %, HV 1,5 %, Ex-Tag 0,5 %, Zinsentscheid (Index) 0,8 %, Abstimmung
  min(4 %, |Brancheneffekt| · √(p(1 − p))). Optionsscheine: σ_eff² = σ² + Σ (m · j)² / T mit `derivEventMult` = 1,2 –
  der Emittent verlangt etwas mehr als den fairen Sprung (Spread für sein Risiko).
- Warum 6 %: Die Kursreaktion auf Quartalszahlen im Spiel liegt typisch bei 3 bis 8 %; mit m = 1,2 ist der Aufschlag
  etwas höher als die mittlere Bewegung, so dass Scheine vor Zahlen im Mittel leicht verlieren (wie am echten Markt),
  aber bei großer Überraschung klar gewinnen.

| Call am Geld, σ = 30 % | ohne Ereignis | mit Zahlen in der Laufzeit | Aufschlag |
| --- | --- | --- | --- |
| 1 Monat | 100 % | ≈ 130 % | ≈ +30 % |
| 1 Quartal | 100 % | ≈ 111 % | ≈ +11 % |
| 1 Jahr (4 Zahlen) | 100 % | ≈ 111 % | ≈ +11 % |

- Kurze Scheine trifft der Aufschlag stark – genau dort wird mit Zahlen spekuliert. Nach dem Ereignis fällt der Anteil
  weg (Vola-Crush); Theta enthält den Abbau. Die Tagesrendite am Zahlentag fließt nicht in die EWMA-Volatilität, sonst
  wäre der Sprung nach dem Crush doppelt im Preis.
- Turbos: Aufschlag nur auf den Briefkurs, wenn ein Ereignis in den nächsten `derivEventTurboDays` = 1 Tagen liegt –
  erwarteter Lückenverlust über die Knock-out-Schwelle. Turbo 20× (Abstand 5 %) vor Zahlen: Brief ≈ +13,6 %. Halter
  gewinnen dadurch nichts (Geldkurs unverändert), es gibt also keinen Kaufen-vor-Ankündigung-Trick.
- Unstetigkeit: Zahltermine stehen immer fest, der Aufschlag wächst also stetig heran. HV und Abstimmungen tauchen
  plötzlich auf, sind aber klein (1,5 % bzw. höchstens 4 %).
- `derivEventOn` = aus schaltet alles ab (Preise wie vorher).

Tests: `thesis.test.js` (Wertung, Abgabe, Sperre, Sichtbarkeit, Kapitalmaßnahme, Saisonende, Titel), `clanfonds.test.js`
(Mandatsregeln, Einzelposition, Zugriff, Vorlaufhandel, Erfolgsgebühr, Auflösung), `derivevent.test.js` (Aufschlag,
Vola-Crush, EWMA, Ereignisarten, Turbo nur Brief).

## 41. Hauptversammlungen: Vollmachten, Gegenanträge, Stimmpakte (2026-12-09)

Ziel: Die Hauptversammlung (NPC-Aktien und Spielerfirmen) wird ein Ort echter Entscheidungen zwischen Spielern. Die Logik
liegt in `agmsocial.js`, `agm.js` ruft sie auf. Alle Werte stehen in der Gruppe „Hauptversammlungen“ in `settings.js`.

**Zeitplan.**
- Die Versammlung bleibt wie bisher bis zum nächsten Vorbörsenblock offen (siehe Abschnitt 37).
- Neu ist der **Stichtag** (`cutoffAt`), der Beginn des Abendfensters (etwa 17:35). Er liegt mindestens 30 % der Laufzeit nach
  der Einberufung und mindestens 20 % vor dem Ende, also zwischen den Sitzungen um 12:30 und 20:00.
- Am Stichtag passiert dreierlei:
  - Die Bestände werden festgeschrieben (Record Date).
  - Gegenanträge unter der Schwelle verfallen.
  - Stimmpakte binden ihre Mitglieder.
- Abgestimmt wird bis zum Schluss. Es zählt höchstens der Bestand am Stichtag.

**Stimmrechtsvollmachten** (`agmProxies`):
- Eine Vollmacht gilt für eine Versammlung, eine Aktie oder alle Versammlungen bis zum Widerruf. Sie geht an einen Spieler,
  einen Club oder an die Aktionärsvereinigung Wiborien.
- Je Tagesordnungspunkt gibt es eine Weisung: zustimmen, ablehnen oder nach Ermessen.
- Die Stimmen zählen mit min(Bestand am Stichtag, Bestand jetzt). Die eigene Stimme geht vor, die genaueste Vollmacht gewinnt.
- Vollmachten sind nicht übertragbar und bis zum Abstimmungsschluss widerrufbar.
- Der Vollmachtgeber sieht nach dem Schluss, wie seine Stimmen verwendet wurden.
- Die **Aktionärsvereinigung Wiborien** veröffentlicht ihre Richtlinie mit der Einberufung:
  - Dividende: nur bei gedeckter Ausschüttung.
  - Entlastung: abhängig von der Rendite.
  - Kapitalmaßnahmen: abhängig vom Aufschlag.
- Sie stimmt mit eigenem Gewicht (`agmAvwShare` × institutionelle Stimmen, Standard 0,15) plus den ihr übertragenen Stimmen.
  Der Standard bleibt bewusst unter 0,2, damit eine einige Spielermehrheit weiter gewinnt.

**Gegenanträge** (`agmCounter`):
- Einreichen darf, wer mindestens `agmCmMinPct` (0,5 %) der Aktien oder `agmCmMinValue` (10.000 €) Kurswert hält. Diese
  Schwelle muss am Stichtag noch erfüllt sein, sonst verfällt der Antrag. Es gibt höchstens `agmCmMax` Anträge je Versammlung
  und einen je Spieler.
- Arten:
  - **Dividende ändern** in ±`agmCmDivRange` (50 %) um den Vorschlag, begrenzt durch die Ausschüttungsfähigkeit. Wird der
    Antrag angenommen, ersetzt er die Dividende der Verwaltung.
  - **Entlastung verweigern.**
    - NPC-Aktie: Der faire Wert sinkt einmalig um `agmCmDischargeHit` (1 %), dazu eine Meldung.
    - Spielerfirma: Die Entlastung gilt als verweigert, mit dem bekannten Glaubwürdigkeitsabzug.
  - **Gegenkandidat Aufsichtsrat** (nur Spielerfirmen): Der Kandidat ersetzt den kleinsten Sitz für die laufende und die nächste
    Saison, solange er Aktien hält.
- NPC-Halter stimmen über ein einfaches Haltungsmodell ab, das auf Aufschlag, Rendite und Ausschüttungsdeckung beruht.
- Die Gründergruppe einer Spielerfirma stimmt gegen Gegenanträge. Bei Interessenkonflikt (Entlastung, Aufsichtsrat) zählen
  nur die übrigen Gründer.
- Bei einem Dividenden-Gegenantrag kann der Gründer zustimmen.
- Gegenanträge der Gründergruppe selbst sind gesperrt.

**Stimmpakte mit Kaution** (`agmPacts`):
- Mitglieder sagen eine Stimmzahl und eine Stimmrichtung je Punkt zu und hinterlegen eine Kaution:
  max(`agmPactKautionMin` 250 €, `agmPactKautionPct` 5 % des zugesagten Kurswerts).
- Die Kaution wird nur reserviert (`exchange.reserved`) und nicht gebucht.
- Beitritt nur auf Einladung, höchstens `agmPactMaxMembers` (8) Mitglieder.
- Austritt ist bis zum Stichtag frei.
- Ein Pakt und eine Vollmacht für dieselbe Versammlung schließen sich aus.
- **Bruch** liegt vor bei einer Stimme gegen den Pakt (die Abstimmung verlangt eine Bestätigung) oder bei weniger Aktien als
  zugesagt am Stichtag oder beim Schluss.
  - Der Brecher zahlt die Kaution, höchstens sein Bargeld, mit der Buchungsart `pact`.
  - `agmPactForfeitShare` (50 %) davon geht anteilig an die treuen Mitglieder, je Mitglied höchstens dessen eigene Kaution.
  - Der Rest fließt in den Anlegerschutzfonds und ist damit eine Geldsenke.
- Ohne Bruch wird die Kaution freigegeben. Dasselbe gilt bei Absage der Versammlung und beim Saisonwechsel.
- Mitglieder sehen den ganzen Pakt. Öffentlich erscheint nur „Stimmpakt mit X % der Stimmen“, und das erst ab
  `agmPactDisclosePct` (3 %).

**Geldfluss.**
- `pact` ist in `invchecks.js` (MONEY) registriert. Die Summe aller `pact`-Buchungen ist ≤ 0: Es wird nie mehr ausgezahlt als
  eingezogen.
- Soak (`--days 20 --seed 7`): 2 Paktbuchungen, Fluss −500 €, alle Invarianten erfüllt.

**Missbrauchsschutz.**
- Kautionen farmen lohnt sich nicht:
  - Treue Mitglieder bekommen höchstens ihre eigene Kaution und insgesamt nur 50 % der verfallenen.
  - Konten mit derselben Verbindung (`sharedIp`) dürfen keinen gemeinsamen Pakt bilden.
  - Zusagen brauchen echte Aktien am Stichtag.
- Vollmachten an Konten derselben Verbindung sind gesperrt. Es gibt höchstens 20 Vollmachten je Spieler, und sie sind nicht
  weitergebbar.

Tests: `agmsocial.test.js` (Stichtag, Vollmacht mit Weisung und Stichtag, Vorrang der eigenen Stimme, Widerruf, AVW,
Club-Vollmacht, Sperren, Dividenden- und Entlastungs-Gegenantrag NPC und Spielerfirma, Verfall unter Schwelle, Paktbruch mit
Geldfluss, Austritt, Absage, Aufsichtsratssitz). Soak-Aktionen in `test/soak-run.js`.
- Der Spielteil von `test/fixtures/prt2-before.json` ist neu erzeugt, weil die Stimmen der Vereinigung einzelne Beschlüsse
  kippen und damit den Kursverlauf ändern.
- Gegenanträge der Rivalen ziehen ihren Zufall aus einem Hash und nicht aus `Math.random`.
- Ohne Gegenanträge werden die Beschlüsse wie bisher je Punkt sofort umgesetzt, die Zufallsfolge bleibt also gleich.

## 42. NPC-Firmen mit Strategie, Vorstand und Lebenszyklus (2026-12-09)

Ziel: Börsennotierte NPC-Firmen (nicht Spielerfirmen) handeln erkennbar strategisch. Jede hat eine öffentliche Strategie, einen
(frei erfundenen) Vorstandsvorsitz und eine Phase im Lebenszyklus. Wechsel haben Anlässe, kosten oder bringen Wachstum und
erscheinen als Meldung und in der Chronik. Spieler können per Hauptversammlung eingreifen. Modul: `npcstrat.js`, Einstellungen
in der Gruppe „Unternehmen: Strategie & Vorstand“ (Hauptschalter `npcStrat`).

**Strategien** (`KINDS`, Wirkung bei `npcStratScale` = 1):

| Strategie | Wachstumsziel | Ausschüttung | Verschuldungsziel | Gewinnpfad |
|---|---|---|---|---|
| Wachstum | +1,2 Pp. | ×0,85 | ×1,15 | −2 % ab sofort, nach 4 Quartalen zurück |
| Sparkurs | −0,6 Pp. | ×1,0 | ×0,85 | +2 % über ein Quartal |
| Zukäufe | +0,4 Pp. | ×0,9 | ×1,25 | – (gilt als Käufer, `isAcquirer`) |
| Dividende | −0,8 Pp. | ×1,3 (höchstens 95 %) | ×1,0 | – |
| Umbau | −0,4 Pp. | ×0,7 | ×0,9 | Sonderaufwand 25–60 % eines Quartals, nach 2 Quartalen Erholung +3 % ± 3,5 % (−3 … +9 %) |

- Das Wachstumsziel `f.gT` ersetzt für NPC-Firmen das feste `G_STAR` (3 %), auf das `f.g` je Quartal um 10 % zurückläuft
  (`fundamentals.js`, auch in `reportStep`/`growthAccrual`). Dazu kommt der Lebenszyklus: jung +2, Wachstum +1, reif 0,
  Niedergang −1,5, Erneuerung +0,5 Pp.
- **Zentrierung:** Von der Summe aus Strategie und Phase wird der Mittelwert über alle NPC-Firmen abgezogen, Kappung je Firma
  −3 … +4 Pp. Strategien verteilen Wachstum also um, sie schaffen keins für den ganzen Markt. Die Indexdrift bleibt dadurch
  im Mittel unverändert.
- Ausschüttung über `payoutNow` (Faktor `s.strat.payK`), Verschuldungsziel über `b.levT` = `levBase` × Faktor (`credit.js`
  baut Schulden zum Ziel auf oder ab). `levBase` liegt in `s.strat`, damit die Faktoren nicht kumulieren.
- Auch diese beiden Faktoren werden durch ihr Mittel über alle NPC-Firmen geteilt (`payC`, `levC`). Ohne diese Zentrierung
  lag das Verschuldungsziel im Mittel 14 % höher (Wachstum und Zukäufe überwiegen zum Start), und die erste Messung zeigte
  deutlich mehr Hochzinsfirmen (17–25 statt 9–19 am Jahresende) und eine höhere Indexrendite. Die Faktoren für das
  Verschuldungsziel sind zudem kleiner als im ersten Entwurf (Wachstum 1,15 statt 1,25, Zukäufe 1,25 statt 1,35).
- Kurswirkung nur über die Bewertung: Jede Änderung misst den inneren Wert davor und danach und verschiebt den fairen Wert um
  genau diese Differenz (`shiftFair`, eigene Ursache „Strategiewechsel: …“).
- Gewinnwirkungen laufen als `f.policy`-Einträge mit Präfix `strat:` (in der Gesetzesliste als „Strategie: …“ markiert, nicht
  als Gesetz).
- **Sonderaufwand** (`f.charge`, Umbau und Kassensturz): angekündigt, deshalb gegen die bereinigte Erwartung gemessen (keine
  Überraschung). Gemeldet wird `eps × (1 + charge)`, der Konsens danach rechnet mit dem bereinigten Gewinn weiter.
  `credit.js` bucht den Aufwand gegen das Eigenkapital, misst die Note aber an der bereinigten Ertragskraft (`niQ`,
  `ebitdaQ` ohne Sonderaufwand).

**Anlage.** Beim Spielstart, beim Laden alter Stände (still, ohne Kurswirkung), bei Börsengängen und Abspaltungen. Die Wahl ist
die beste Passung (`fitOf`: Branche, Bonität, Wachstum, Größe, freies Kapital, Verschuldung) plus kleiner Hash-Anteil je
Symbol und Salz, plus Vorliebe des Vorstandsstils. Phase aus Wachstum und Gründungsjahr; Börsengänge der letzten vier Quartale
starten „jung“.

**Wechsel nach Lage** (nach den Quartalszahlen, `onEarnings`):
- Sperrfrist `npcStratCooldownQ` (3 Quartale), außer bei Hauptversammlung und neuem Vorstand.
- Hochzins (ab BB+) → Sparkurs oder Umbau; Umbau abgeschlossen → beste andere Strategie; viel freies Kapital bei wenig
  Wachstum und niedriger Verschuldung → Zukäufe oder Dividende; sonst nur, wenn eine Strategie um mehr als 0,25 besser passt,
  und dann mit 35 % je Prüfung.
- Schwache Quartale werden **relativ zum Markt** gemessen (Median der Überraschung und des Gewinntrends aller NPC-Firmen).
  Ohne diesen Bezug löste die erste Rezession im Test fast 30 Niedergänge und 60 Vorstandswechsel in drei Jahren aus.

**Vorstand.**
- Anlässe je Quartal: Grundrate `npcCeoRandomQ` (1 %), ab drei schwachen Quartalen in Folge +8 Pp. je weiterem, Abstufung um
  zwei Noten seit Amtsantritt +12 Pp., verweigerte Entlastung in den letzten zwei Quartalen +35 Pp., Amtszeit über
  `npcCeoTenureY` (8 Jahre) +5 Pp. je Jahr. Höchstens 80 %, frühestens zwei Quartale nach dem letzten Wechsel.
- Folgen: Unsicherheitsphase `npcCeoUncertQ` (1,5 Quartale) mit 1,5-fachem Schätzungsrauschen und Analystenstreuung und
  Tagesvola ×`npcCeoUncertVol` (1,25). Mit 40 % ein Kassensturz (Sonderaufwand 15–45 % eines Quartals). Mit 70 % ein
  Strategiewechsel zum Stil der neuen Führung (Macher → Wachstum, Sanierer → Umbau, Bewahrer → Dividende, Stratege →
  Zukäufe, Controller → Sparkurs), wenn er passt, sonst zur passendsten anderen Strategie, wenn sie höchstens 0,15
  schlechter passt.
- Namen aus eigenen Vor- und Nachnamenlisten, frei erfunden.

**Lebenszyklus** (`npcPhaseMinQ` = 3 Quartale je Phase, Wechsel erst nach zwei Prüfungen in Folge):
jung → Wachstum oder reif (nach 6 Quartalen an der Börse); Wachstum → reif (Wachstum < 5 % und Trend nicht über dem Markt);
reif → Wachstum (≥ 8 % oder Trend deutlich über dem Markt) oder Niedergang (Trend 15 % unter dem Markt bei < 4 % Wachstum);
Niedergang → Erneuerung nur nach Umbau oder neuem Vorstand, sonst → reif bei Trend über dem Markt; Erneuerung → nach 4
Quartalen Wachstum, reif oder zurück in den Niedergang. Niedergang erhöht `isTarget` (Übernahmekandidat) auf 0,5.

**Hauptversammlung** (`agmsocial.js`, `agm.js`):
- Neuer Gegenantrag „Strategiewechsel“ (nur NPC-Firmen, `npcStratAgm`) mit Ziel-Strategie. Die Fonds stimmen nach Passung:
  Zustimmung 0,2 + 0,7 × (Passung Ziel − Passung jetzt), +0,1 nach schwachen Quartalen, − halbe Überbewertung, 5–85 %. Die
  Aktionärsvereinigung stimmt zu, wenn das Ziel um mehr als 0,1 besser passt. Angenommen → Wechsel ohne Sperrfrist.
- Verweigerte Entlastung mit einem Spielerblock (eigene Stimmen, Vollmachten, Pakte) oder einem Antragsteller (auch eine
  Spielerfirma mit Beteiligung) ab `npcStratBlocPct` (2 %) → Strategieprüfung: Meldung, mit 50 % neuer Vorstand, Wechsel
  zur passendsten anderen Strategie. Darunter steigt nur die Wechselgefahr des Vorstands.
- Halter der Aktie werden bei Strategie- und Vorstandswechsel benachrichtigt.

**Schnittstelle für andere Module:** `stratOf`, `phaseOf`, `ceoOf`, `isAcquirer`, `isTarget` (0..1),
`requestStrategyChange(g, s, kind, reason)` (mit Sperrfrist), `triggerCeoChange(g, s, reason)`,
`addOutlookShock(g, s, {dg, quarters, reason})` (höchstens `npcOutlookMax` = 3 Pp., drei gleichzeitig, Summe ±4 Pp., läuft
nach `quarters` aus).

**Zufall:** ausschließlich Hash (`hashUnit`/`hashGauss` mit eigenem Salz), kein `Math.random`. Die Zufallsfolge der übrigen
Simulation bleibt gleich; die Kurse ändern sich trotzdem über die Wirkungen. Der Spielteil von
`test/fixtures/prt2-before.json` bleibt unverändert: `test/prt2sim.js` schaltet `npcStrat` dort ab (wie `firmThemes`).

**Speicherung:** `s.strat` je Aktie in der Meta (`stocks`), Modulzustand (Salz, Protokoll, Zähler) unter `meta.npcStrat`,
Diagnoseabschnitt `npcStrategie`. Alte Stände werden beim Laden still ergänzt. Die Vorgeschichte (`prehistory.js`) rechnet
das Modul über `econ.newDay` mit.

**Messung** (`node scripts/balance-years.mjs --years 3 --seeds 8`, realtime, 24 Spieljahre; das Skript zählt jetzt auch
Strategie-, Vorstands- und Phasenwechsel sowie Kassenstürze und zeigt die Verteilung am Jahresende):

| | vorher | nachher |
|---|---|---|
| WIBO-10 Jahresrendite Ø / Median | +5,5 % / +4,6 % | +3,7 % / +4,0 % |
| WIBO-10 Vola | 17,0 % | 17,3 % |
| WIBO-10 je Saison Ø / SD | +1,3 % / 8,3 % | +1,1 % / 6,0 % |
| Einzelaktien w10 p10 / p90 | −37,6 % / +40,8 % | −37,1 % / +35,0 % |
| Einzelaktien mid p10 / p90 | −30,7 % / +42,2 % | −31,7 % / +35,7 % |
| Einzelaktien small p10 / p90 | −26,5 % / +39,2 % | −28,8 % / +42,0 % |
| Rating hoch / runter je Jahr | 4,5 / 9,7 | 5,9 / 12,4 |
| Änderung Ø-Note je Jahr | −0,14 | −0,08 |
| Hochzinsfirmen am Jahresende | 9–19 | 10–21 |
| Insolvenzen je Jahr | 0,5 | 0,3 |
| NPC-Strategiewechsel je Jahr | – | 16,0 (9–27) |
| NPC-Vorstandswechsel je Jahr | – | 11,1 (1–23), davon 4,5 Kassenstürze |
| Wechsel im Lebenszyklus je Jahr | – | 12,8 (0–27) |

- Phasen am Jahresende (Ø von rund 65 Firmen): reif 23,5, Wachstum 19,4, jung 14,7 (vor allem Börsengänge),
  Niedergang 7,0, Erneuerung 0,8. Strategien: Wachstum 22,8, Sparkurs 17,2, Zukäufe 12,7, Dividende 10,8, Umbau 1,8.
- Die Indexrendite schwankt zwischen Varianten mit denselben Seeds um einige Prozentpunkte, weil jede Änderung die Pfade
  verschiebt (Zwischenstände dieser Arbeit: +10,8 % ohne Zentrierung von Ausschüttung und Verschuldung, +5,9 % mit
  Zentrierung, +3,7 % mit kleineren Verschuldungsfaktoren und bereinigter Ertragskraft). Ein systematischer Effekt ist bei
  24 Spieljahren nicht zu erkennen.
- Etwas mehr Ratingbewegung ist gewollt: Strategien mit höherem Verschuldungsziel bauen Schulden auf, Sparkurs und Umbau ab.

**Tests:** `npcstrat.test.js` (Anlage und Reproduzierbarkeit, Zentrierung, Ausschüttung und Verschuldungsziel, Sperrfrist
und Hauptschalter, Umbau mit Sonderaufwand ohne Überraschung und bereinigter Bonität, Vorstandswechsel mit
Unsicherheitsphase, Ausblicksschock mit Grenzen, Lebenszyklus Niedergang und Erneuerung, Gegenantrag Strategiewechsel mit
Fondsstimmen und Annahme, verweigerte Entlastung mit großem und kleinem Block, Ansichten, Speichern und Laden alter Stände).
`soak.test.js` und `test/prt2sim.js` laufen ohne NPC-Strategien, weil ihre Vergleichswerte auf den Kursverlauf ohne
Strategien abgestimmt sind; der lange Soak (`scripts/soak.mjs`) prüft mit Strategien.

## 43. Unternehmen: Produkte & Forschung, Übernahmen aus der Lage, Firmenmeldungen aus echten Nachrichten (2026-12-09)

Ziel: Computerfirmen (nicht `s.firm`) entwickeln sich nicht nur über Zufall, Konjunktur und Zufallsereignisse, sondern über
nachvollziehbare Anlässe: Produkte, Zulassungen, Forschung, Kunden. Übernahmen entstehen aus der Lage der Firmen, und echte
Wirtschaftsmeldungen landen als Ereignis bei genau einer fiktiven Firma. Alle Werte stehen in der Gruppe
„Unternehmen: Produkte, Zukäufe & Meldungen“ in `settings.js`.

**Anschluss an `npcstrat.js` (Strategie, Chef, Lebensphase).**
- `npchooks.js` lädt `./npcstrat.js` dynamisch. Fehlt das Modul, gelten neutrale Werte:
  - `stratOf`/`phaseOf`/`ceoOf` → `null`, `isAcquirer` → `false`.
  - `isTarget` → eigene **Schwächezahl** 0..1: 30 % günstige Bewertung (innerer Wert über Kurs), 25 % Rating (Note und
    Herabstufung gegen die Referenz), 30 % verfehlte Quartale (letzte drei), 10 % schwaches Wachstum, 5 % Gewinnschwäche.
  - `requestStrategyChange`/`triggerCeoChange` → `false` (nichts passiert).
  - `addOutlookShock` → eigener, begrenzter Ersatz: Wachstumserwartung ±0,03 je Anstoß (`SHOCK_MAX`), `fund.g` in
    [−0,05; 0,4], Neubewertung über `econ.revalue`.
- Liegt `npcstrat.js` vor, wird es ohne weitere Änderung genutzt (`hasStrategyModule()`; Diagnose „produkte“ zeigt es).
- Für Spielerfirmen und Nicht-Aktien liefern alle Hooks den neutralen Wert.

**Produkte & Forschung (`npcproducts.js`, `npcProducts`, `npcProductsPerYear` = 1,5).**
- Je Firma und Handelstag: Chance `npcProductsPerYear / daysPerYear × Faktor`, Mindestabstand 0,3 Quartale.
  - Strategie: wachstum 1,5, umbau 1,4, zukauf 1, dividende 0,8, sparen 0,6. Phase: jung 1,6, wachstum 1,25, reif 0,9,
    niedergang 0,7, erneuerung 1,3. Ohne `npcstrat.js` ist der Faktor 1.
- Arten (Mischung): Produktstart 32 %, Behördenentscheid 15 %, Forschungsziel 13 % (alle drei **angekündigt**), Großauftrag
  12 %, Verkaufserfolg 8 %, Kunde verloren 10 %, Rückruf 10 % (**sofort**). Konsumgüter haben keinen Behördenentscheid.
- Je Branche eigene Wörter und fiktive Namen (Software-Version, Automodell, Ladenkonzept, Energieprojekt, Wirkstoff …),
  bevorzugt Marken aus der Firmengeschichte (`story.js`). Pharma-Studien (`corporate.js`) bleiben unverändert.
- **Erwartungspreisung wie bei Studien:** Ankündigung mit Chance p und Aufwärtswirkung `up` auf das Gewinnniveau; die
  Abwärtswirkung ist so gewählt, dass der erwartete Log-Wert null ist (`down = 1 − exp(−p·ln(1+up)/(1−p))`, höchstens 15 %).
  Der Kurs bewegt sich am Termin nur um die Überraschung. Wachstumserwartung: +dg·(1−p) bei Erfolg, −dg·p sonst.
  - Produktstart p 0,55–0,8, up 2,5–5 %; Entscheid p 0,6–0,85, up 2–4,5 %; Forschung p 0,4–0,65, up 1,5–3,5 %.
  - Vorlauf 0,15–0,4 Quartale. Termine stehen im Kalender, auf der Wertpapierseite und im Porträt (Abschnitt
    „Produkte & Forschung“) mit Chance und beiden Wirkungen: eine Entscheidungsgelegenheit für Spieler.
- Überraschungen wirken sofort mit 1–3 % (Rückruf 1,5–3,5 %) über `addPolicyEffect` (Niveau sofort im Wert, wandert in den
  Konsens) und ±0,004 Wachstumserwartung.
- Zufall: eigener Hash-Zufall (`hrand`, FNV-1a aus Startwert, Tag, Kürzel). `Math.random` wird nicht verbraucht.
- Meldung, Chronik (Art „Produkte & Forschung“), Notiz für Konzernereignisse; Speicherung `meta:npcProd` (Diagnose „produkte“).

**Übernahmen aus der Lage (`corporate.js`, `merger.js`).**
- Ziel: bisheriges Gewicht (Bieterzahl, kleine Firmen) × `0,1 + 3 · Übernahmeneigung²`. Schwache Firmen werden deutlich öfter
  Ziel, die Zahl der Übernahmen bleibt gleich (Auslöser und Takt unverändert).
- Bieter: gleiche Branche doppelt × (Größenverhältnis)^0,25 × Käuferstärke. Käuferstärke aus Verschuldungsgrad und Rating,
  ×3 mit `isAcquirer`, ×0,35 bei Sparkurs, ×0,6 im Umbau (begrenzt 0,05–6).
- Die Meldung nennt den Grund („… sucht Wachstum durch Zukauf“, „… nutzt die starke Bilanz“, „… ist nach drei schwachen
  Quartalen günstig bewertet“, Herabstufung, Schwächephase, Umbau).
- **Feindlich oder freundlich** (Hash-Zufall, Chance aus Strategie, Phase und Schwäche des Ziels): feindlich +5 Prozentpunkte
  Aufschlag und −12 Prozentpunkte Erfolgschance, freundlich +5 Prozentpunkte Erfolgschance. Spielerfirmen sind ausgenommen.
- Die Zahl der `Math.random`-Aufrufe bleibt gleich. Weil andere Ziele gewählt werden, ändert sich trotzdem der Kursverlauf:
  der Spielteil von `test/fixtures/prt2-before.json` ist neu erzeugt.

**Firmenmeldungen aus echten Nachrichten (`npcrss.js`, `npcRssEvents`).**
- Erkennung mit Schlüsselwort-Regeln (Reihenfolge): Gewinnwarnung, Rückruf, Chefwechsel (nur mit Firmen-/Chefbezug, nicht
  Kanzler, Minister, Notenbank), Zukauf, Umbau/Strategiewechsel, Großauftrag (gewonnen/verloren), Zulassung (erteilt/verweigert),
  Produktstart. Makro- und Politikmeldungen ohne Firmenbezug werden verworfen.
- Platzierung bei **genau einer** Computerfirma derselben Branche, deterministisch aus der Schlagzeile, gewichtet nach Passung
  (Chefwechsel eher bei langer Amtszeit oder schwacher Lage, Gewinnwarnung eher bei schwachen Firmen, Zukauf bei Käuferstärke …).
- Wirkung je Art: Produktstart, Zulassung, Großauftrag, Rückruf über `npcproducts.js`; Gewinnwarnung über `addOutlookShock`
  (−0,015 × Budgetanteil) mit eigener Meldung; Chefwechsel und Umbau über `triggerCeoChange`/`requestStrategyChange`
  (ohne `npcstrat.js` wirkungslos und als übersprungen geloggt); Zukauf als Übernahmeangebot höchstens alle
  `npcRssTakeoverDays` (63) Handelstage.
- Grenzen: Wirkungsbudget der Branche (`newsBudget`, Schlüssel `firm:<Branche>`, unter 30 % Restanteil keine Platzierung),
  höchstens `npcRssPerDay` (2) je Handelstag, Sperrfrist je Firma `npcRssCoolFirmH` (24 h) und je Firma und Art
  `npcRssCoolKindH` (168 h), keine Folgemeldungen derselben Geschichte, keine erste (stille) Abfrage eines Feeds.
- Spieltexte nennen nie die echte Firma oder Person. Admin: Feed-Test zeigt die erkannten Firmenmeldungen, „Firmenmeldungen“
  zeigt Schlagzeile → platziertes Ereignis (`GET /api/admin/npcevents`). Die Schlagzeile selbst geht nicht in den Diagnose-Export.

**Messung** (`node scripts/balance-years.mjs --years 3 --seeds 8`, realtime, 252 Handelstage je Jahr; Woche = 5 Handelstage):

| je Spieljahr (Ø über 24 Jahre) | vorher | nachher | je Spielwoche nachher |
|---|---|---|---|
| Produkttermine angekündigt | – | 47,8 | 0,95 |
| Produkttermine aufgelöst | – | 46,8 | 0,93 |
| Produkt-Überraschungen (Auftrag, Verkaufserfolg, Kundenverlust, Rückruf) | – | 32,7 | 0,65 |
| Übernahmeangebote | 3,0 | 3,2 (davon feindlich ≥ 0,9) | 0,06 |
| Übernahmen vollzogen | 1,8 | 2,1 | 0,04 |
| Fusionen angekündigt | 5,3 | 5,3 | 0,11 |
| Rückzüge gesamt | 5,3 | 5,5 | 0,11 |

- Produktereignisse: rund 80 je Jahr bei etwa 55 Computerfirmen, also 1,5 je Firma und Jahr und 1,6 neue Ereignisse je Woche
  (mit Ergebnismeldungen 2,5 Meldungen je Woche).
- Übernahmen und Fusionen bleiben in der Zahl gleich, nur Ziel und Bieter ändern sich.
- Die Zahl feindlicher Angebote ist eine Untergrenze: im Messlauf wurde der Text bei langen Namen noch abgeschnitten.
- Firmenmeldungen aus echten Nachrichten sind offline nicht messbar (der Messlauf hat keine Feeds). Obergrenze 2 je Handelstag,
  also 10 je Woche. Wirkungsbudget und Sperrfristen drücken das weiter.
- Renditen: Der Lauf mit Produkten lag im Mittel unter dem Vergleichslauf (Aktien klein Ø +1,2 % statt +7,5 %). Ein Kontrolllauf
  mit demselben Code ohne Produkte (+9,2 %) und ein Lauf mit fünffacher Produktrate (1 Jahr, 4 Läufe: WIBO-10 +14,3 % statt
  +0,1 %, Aktien klein +6,7 % statt −1,1 %) zeigen keine Richtung. Der Unterschied ist Pfadrauschen, weil sich die
  Zufallsfolge ab dem ersten Ereignis anders entwickelt. Das Modell ist im Log-Erwartungswert neutral.

Tests: `npcproducts.test.js` (Klassifizierung fester Schlagzeilen, Hooks und Schwächezahl, Erwartungspreisung und Überraschung,
Häufigkeit je Firmenjahr ohne `Math.random`, Namen und Texte, Übernahmen aus der Lage, Platzierung echter Meldungen mit
Sperren und Tageshöchstzahl, Wirkungsbudget). Der Soak-Lauf schaltet Produkte ein (`npcProductsPerYear` 6).

### Nachschärfung mit echten Schlagzeilen (2026-12-09)

**Stichprobe.** Die Feed-Hosts des Katalogs waren aus der Messumgebung nicht erreichbar (Proxy: Host nicht freigegeben). Echte
Schlagzeilen kamen deshalb über die öffentliche Nachrichtenliste des laufenden Spielservers (`GET /api/news`, dieselben
Katalog-Feeds: ZDFheute, DW, ORF, heise, n-tv, manager magazin, Bundesbank, SPIEGEL, WELT, SRF, Deutschlandfunk). Am Abend
kamen in einer Stunde nur 9 neue Meldungen dazu, die Live-Stichprobe blieb bei **109 Schlagzeilen** (8 Firmenereignisse).
Ergänzt um **105 echte Schlagzeilen aus einer Websuche** (gezielt Firmenereignisse und Beinahe-Treffer: Gerüchte, Dementis,
Analystenstücke, Erklärstücke, deutsch und englisch; 65 Firmenereignisse) sind das 214 von Hand eingeordnete Schlagzeilen.
Danach blind eine **Kontrollgruppe** von 29 weiteren Schlagzeilen (15 Firmenereignisse), an der vorher nichts eingestellt wurde.
Die Schlagzeilen liegen nur in der Messumgebung, nicht im Repository.

**Typische Fehlgriffe der alten Regeln** (12 falsche Treffer bei 45 Treffern): Vermutungen und Gespräche als Zukauf
(„erwägt Übernahme-Angebot“, „prüft Fusion“, „schmiedet Mega-Fusion: Kommt …?“, „offen für Übernahme“; 5 von 6 falschen
Zukäufen), Dementis und Berichte als Stellenabbau („dementiert Medienbericht über Stellenabbau“, „soll laut Bericht“), Fragen
und Erklärstücke („Kfz-Rückrufe: Warum es so viele gibt …“), abgesagte Vorhaben („beenden abrupt Fusionsgespräche“) und falsche
Art („stellt neue Strategie vor“ als Produktstart). **Typische Lücken** (40 verpasste Firmenereignisse): Länderwörter sperrten
ganze Meldungen („baut in Deutschland 2.300 Stellen ab“), englische Schlagzeilen fehlten ganz, andere Wortstellung („muss
Prognose senken“, „Abbau von 3200 Stellen“, „Jobs sollen wegfallen“), Chefwechsel ohne die erwarteten Verben („CEO … geht“,
„Führungswechsel“, „Wechsel an der Konzernspitze“), Beträge mit „bis zu“.

**Regeln neu** (`npcrss.js scoreHeadline`): je Art starke und schwache Muster (Grundsicherheit 0,70 bzw. 0,45), dazu deutsche
und englische Muster; Firmenhinweis +0,10; Abzüge für Lage und Politik (−0,35 ohne, −0,12 mit Firmenhinweis), Sport (−0,6),
Kultur (−0,4), Frage oder W-Wort am Anfang (−0,3), Vermutung (−0,25: könnte, erwägt, prüft, Insider, Bericht, Gespräche,
could, may, talks …), Absicht (−0,08: will, plant, soll), Verneinung und Absage (−0,45: kein, dementiert, geplatzt, beenden,
denies, scrapped …), Meinung und Analyse (−0,3), Ticker und Überblick (−0,4), Statistik (−0,3), Rückblick (−0,4), Signalwort nur
im Zitat (−0,25), Rückbezug „nach der Gewinnwarnung“ (−0,2), Chefwechsel ohne Firmenchef (−0,35). Ausnahmen je Art (`not`):
„übernimmt den Vorsitz“, „Kosten übernehmen“, „stellt Zahlen/Strategie/Haushalt vor“, „Konjunkturprognose“, „ruft
Botschafter zurück“, Handelsdeals. Bänder: **sicher ab 0,60** (Regeln allein platzieren), **unsicher ab 0,30** (das
Sprachmodell entscheidet mit), darunter nichts. Branche: Auswertung der Meldung, sonst Sprachmodell, sonst Gattungswort der
Schlagzeile („Außenwerber“ → Medien, „Aufzugsriese“ → Industrie, „Tablette“ → Pharma; `sectorHint`). Von den 73
Firmenereignissen hatten 31 keine Branche aus der Auswertung, mit Gattungswörtern noch 21 (meist nur ein Firmenname; die
liefert das Modell). Gefunden, aber nicht geändert (gehört zu `newsanalysis.js`): „automatisiert“ zählt als Branche Auto.

**Messung** (Regeln allein, nur sichere Treffer; „mit Modell“ = Obergrenze, wenn das Modell alle unsicheren Treffer richtig
entscheidet):

| Art | Genauigkeit vorher | Trefferquote vorher | Genauigkeit nachher | Trefferquote nachher | mit Modell höchstens |
|---|---|---|---|---|---|
| Gewinnwarnung | 100 % (7/7) | 35 % | 100 % (15/15) | 79 % | 100 % |
| Rückruf | 83 % (5/6) | 100 % | 100 % (4/4) | 80 % | 100 % |
| Chefwechsel | 100 % (3/3) | 33 % | 100 % (9/9) | 90 % | 100 % |
| Zukauf | 33 % (3/9) | 43 % | 100 % (3/3) | 43 % | 100 % |
| Umbau | 67 % (8/12) | 38 % | 100 % (16/16) | 76 % | 95 % |
| Großauftrag | 100 % (4/4) | 80 % | 100 % (4/4) | 80 % | 80 % |
| Zulassung | 100 % (2/2) | 100 % | 100 % (2/2) | 100 % | 100 % |
| Produktstart | 50 % (1/2) | 25 % | 100 % (1/1) | 25 % | 50 % |
| **gesamt (214)** | **73 %** (33/45) | **45 %** | **100 %** (54/54) | **74 %** | **95 %** |
| nur Live-Stichprobe (109) | 60 % (3/5) | 38 % | 100 % (3/3) | 38 % | 88 % |
| Kontrollgruppe (29), blind | 64 % (7/11) | 47 % | 100 % (6/6) | 40 % | 47 % |
| Kontrollgruppe nach Nachbesserung | | | 100 % (11/11) | 73 % | 100 % |

- Die Zahlen „nachher“ der 214 sind optimistisch: An ihnen wurde eingestellt. Ehrlicher ist die Kontrollgruppe: blind keine
  falschen Treffer mehr, aber zunächst weniger gefunden (Chefwechsel „geht vorzeitig“, „ist neuer X-Chef“, „Wechsel an der
  X-Spitze“, „dämpft Erwartungen“, „Prognosekorrektur“, „will X übernehmen“). Diese Muster sind danach ergänzt (letzte Zeile,
  nicht mehr unabhängig).
- Unsicher waren 27 der 214 (davon 15 echte Firmenereignisse), in der Live-Stichprobe 4 von 109 (alle echt). Mit Gegenprobe der
  sicheren Treffer fragt das Modell bei echten Feeds also rund 7 von 100 Schlagzeilen – weit unter dem Stundenbudget.
- Absicht wiegt bewusst wenig: „will 50.000 Stellen streichen“ ist für das Spiel ein Firmenereignis, „erwägt“ und „prüft“ nicht.

**Zweite Stufe: Sprachmodell** (`llmhub.js`, Zweck `npcRssCheck`, Einstellungen `npcRssLlm` an, `npcRssLlmVerify` an,
`npcRssLlmPerHour` 20). Gefragt werden unsichere Treffer und – zur Gegenprobe – sichere, solange Budget frei ist; Schlagzeilen
ohne Regeltreffer nie. Antwort nur als JSON `{firmEvent, kind, sign, confidence, sector}`, streng geprüft (nur diese Schlüssel,
Wahrheitswert, Art aus der Liste, sign −1/0/1, confidence 0–1, Branche aus der Liste; sonst verworfen und in der
Ablehnungsstatistik gezählt). `onNews` wartet nie: Der Eintrag steht als „wartet auf Modell“ im Log, die Antwort wird später
mit denselben Grenzen angewandt (Tageshöchstzahl, Wirkungsbudget, Sperrfristen, Firmenwahl). Entscheidung
(`combineVerdict`): einig → platzieren (bei unsicheren Regeln Modell ≥ 50 %); andere Art → nur ab 80 % Modellsicherheit, dann
mit der Art des Modells; Veto gegen sichere Regeltreffer nur ab 80 %; Modell aus, ohne Budget, gesperrt oder ohne gültige
Antwort → nur sichere Regeltreffer. Offene Prüfungen gelten nach einem Neustart als abgebrochen.

**Admin „Firmenmeldungen: Zuordnung“**: je Schlagzeile Regel-Art mit Sicherheit, Band und Gründen der Abzüge, Urteil des
Modells (Art, Richtung, Sicherheit, Branche, Dauer) oder warum nicht gefragt, Entscheidung mit Grund und Herkunft der Branche;
dazu Zählung je Kalendertag und Art (erkannt, davon unsicher, vom Modell geprüft, platziert; 14 Tage). Der Feed-Test zeigt
Sicherheit und unsichere Treffer.

Tests: `npcrss.test.js` (feste Auswahl verallgemeinerter Schlagzeilen deutsch und englisch: 33 sichere, 29 Fehlgriffe, 6
unsichere; Branchenwörter; strenge JSON-Prüfung; Zusammenführung; zweite Stufe im Spiel mit Testmodell: wartet nicht, Veto,
ungültige Antwort, Ausfall → Regeln, Branche vom Modell, Abschalten, Neustart).

## 44. Pressemitteilungen der Firmen (2026-12-09)

Ziel: Die Computerfirmen bekommen eine eigene Stimme. Bei einschneidenden Ereignissen veröffentlichen sie eine Ad-hoc- oder
Pressemitteilung (`firmpress.js`), im Ton passend zu ihrer Lage – ohne dass Text je den Spielstand ändert.

**Was entsteht.**
- **Ad-hoc-Mitteilung:** kurz, nüchtern, sofort; nennt die Änderung der Gewinnerwartung, wenn der Auslöser sie liefert
  (Gewinnwarnung: die Senkung in Prozent, neuer und alter Konsens).
- **Pressemitteilung:** Überschrift, Ortszeile (erfundene Stadt Wiboriens, fest je Firma, Datum im Spiel), Einstieg, Zitat des
  Vorstands, Hintergrund, Ausblick, „Über die Firma“ aus den Stammdaten.
- Ohne Sprachmodell steht die Vorlage; mit Modell (Zweck `firmPress`, `npcPressPerHour` Standard 20) wird sie ersetzt, wenn
  die Prüfung besteht: jede Zahl aus den Fakten, keine echten Namen, nur die eigene Firma, Partner und Vorstand, die
  Erwartungsänderung muss drinstehen.

**Ton ohne Zufall.** Ad-hoc immer nüchtern. Sonst: Sanierer an der Spitze nüchtern; Niedergang und Krise beschönigend
(„Fokussierung“, „tragfähige Grundlage“, Überschrift „passt die Prognose an“ statt „senkt die Prognose“); Sanierung nüchtern;
Aufbau, Wachstum oder ein visionärer Vorstand zuversichtlich; sonst gemessen. Der Stil des Vorstands färbt den Schlusssatz des
Zitats. Aufmerksame Leser erkennen so die Lage – aber nur, was aus den übergebenen Fakten (Lage, Stil) ohnehin folgt.

**Keine Flut.**
- Ad-hoc höchstens einmal je Firma, Art und Handelstag (die zweite liefert die erste zurück).
- Pressemitteilungen je Firma mit Abstand `npcPressCooldownDays` (3 Handelstage) und insgesamt höchstens `npcPressPmPerDay`
  (10) je Handelstag; darüber wird daraus eine Ad-hoc-Mitteilung.
- Archiv: `npcPressKeep` (6) je Firma, höchstens 240 insgesamt, kompakt im Meta-Stand (`firmPress`), geschrieben nur bei
  Änderung.

**Angeschlossene Ereignisse.** Übernahmeangebot (Bieter ausführlich, Ziel ad hoc) und dessen Ausgang, Fusion (angekündigt,
vollzogen, gescheitert), Gewinnwarnung, Zahlungsausfall (Sanierung oder Abwicklung), Verlust oder Rückkehr des Investment
Grade, Abspaltung, Rückzug von der Börse (außer Insolvenz und Fusion, die schon eine eigene Mitteilung haben). Spielerfirmen
schreiben ihre Mitteilungen selbst und sind ausgenommen. Strategie-, Vorstands-, Umbau-, Produkt- und Rückrufmeldungen der
Computerfirmen nutzen dieselbe Schnittstelle (`kind` strategy, ceo, kasse, umbau_ok, umbau_fail, phase, review, product_*,
recall).

**Wirkung auf das Spiel.** Keine. Die Ereignisse selbst bewegen Kurse wie bisher; die Mitteilungen sind reiner Text, ohne
`sentiment` und ohne eigene Meldung im Ticker – die vorhandene Meldung bekommt nur einen Verweis (`news[].fp`).

Tests: `firmpress.test.js` (Vorlagen je Art und Stufe gegen die eigene Prüfung, Ton nach Lage und Stil, Modellweg mit
Attrappe inkl. Ablehnung fremder Zahlen, echter Namen, fremder Personen, Abstand, Doppelmeldung, Tagesgrenze, Speichern und
Laden, Porträt und Unternehmensansicht, Haken an Übernahmeangebot und Rückzug).

## 45. Umbau-Fortschritt, Aktivisten, Wende, Vorstandszeugnis (2026-12-09)

Ziel: Die Strategie der Computerfirmen (Abschnitt 42) wird sichtbarer und gibt Spielern Anlässe, mitzuentscheiden – ohne
neue Kursquellen von Gewicht.

**Umbau-Fortschritt (`npcstrat.js`, `s.strat.ub`).** Beschließt ein Vorstand einen Umbau, zeigt der Kasten „Strategie &
Vorstand“ (Aktienseite und Porträt) vier Stufen: angekündigt → Sonderaufwand gebucht (nächste Quartalszahlen) → erste Wirkung
(Zahlen danach) → Ergebnis (fällige Wirkung aus `st.pend`, etwa zwei Quartale nach dem Beschluss). Offene Stufen tragen den
erwarteten Handelstag. Der Zwischenstand („im Plan“, „gemischt“, „hinter Plan“) folgt der späteren Wirkung plus fester
Unschärfe (Hash, σ 2,5 Pp.) – ein Hinweis, keine Gewissheit. Sonderaufwand und Zwischenstand gehen als Ad-hoc-Mitteilung
(`umbau_charge`, `umbau_mid`) und in die Chronik, nicht in den Nachrichtenstrom: keine Kurswirkung. Start (Strategiewechsel)
und Ergebnis (`umbau_ok`/`umbau_fail`) nutzen die vorhandenen Mitteilungen. Schalter `npcUmbauTrack`.

**Aktivistische Großaktionäre (`npcactivist.js`).** Erfundene Fonds (z. B. „Hafenkontor Beteiligungen“, „Kieselgrund
Kapital“) steigen selten ein: je Vorbörse Chance `npcActPerYear`/Spieljahr (3), höchstens `npcActMax` (2) gleichzeitig, je
Firma höchstens eine Kampagne je Spieljahr. Ziele gewichtet nach Übernahmeneigung (`isTarget`), schwachen Quartalen, Abschlag
zum inneren Wert und Hochzinsnote; Forderung Umbau oder Dividende, wenn sie zur Lage passt (`fitOf` ≥ 0,3 und höchstens 0,1
unter der laufenden Strategie – ob sie besser passt, entscheiden die Fonds). Anteil 3–8 %. Einstieg: Meldung,
Ad-hoc-Mitteilung, Chronik, Hinweis an die Aktionäre, einmalig innerer Wert × 1,02 (eigene Ursache „Aktivist steigt ein“);
im Orderbuch ändert sich nichts.
- Steht die Hauptversammlung der Saison noch aus: Gegenantrag „Strategiewechsel“ mit der Einladung
  (`agmsocial.fileFundCounter`, verfällt nicht zum Stichtag). Der Anteil stimmt mit Ja als `npcActVoteK` (4) × Anteil der
  Fondsstimmen (5 % → +20 % der Fondsstimmen); die Fonds stimmen wie bei Spieleranträgen nach Passung. Spieler schließen sich
  an oder stimmen dagegen – bei knappen Lagen entscheiden sie.
- Sonst Druck: nach `npcActPressureQ` (1) Quartal gibt der Vorstand mit `npcActPressureChance` (35 %) nach, über
  `npcstrat.request` (mit Sperrfrist, daher seltener).
- Ausstieg `npcActExitDays` (10) Handelstage nach Erfolg oder Scheitern (Meldung); nach Scheitern innerer Wert × 0,99.

**Wette auf die Wende.** Käufe im Hauptdepot einer Firma im Niedergang werden an der Aktie vorgemerkt (`s.strat.nb`, aus
`game.recordFill`). Wechselt die Firma in derselben Saison in die Erneuerung und der Spieler hält noch: Erfolg „Wette auf die
Wende“ (`turnaround_bet`, Gruppe Firmenleben) und `p.wende` für das gleichnamige Saisonziel (`wende`).

**Vorstandszeugnis (`npcreview.js`).** Zum Saisonende je NPC-Firma eine Schulnote 1–6 für den amtierenden Vorstand:
Punkte = 0,4 × Rendite gegen die Branche (±15 Pp. = ±1) + 0,25 × Überraschung gegen den Markt (±3 % = ±1) + 0,2 × Bonität
(±2 Stufen = ±1) + 0,15 × Strategie (Umbau-Ergebnis ±1, Wechsel in die Erneuerung +0,5, in den Niedergang −0,5); Note =
round(3 − 2,6 × Punkte). Vorlage sofort, das Sprachmodell (Zweck `npcReview`, `npcReviewPerHour` 10) formuliert nach;
Prüfung wie bei den Mitteilungen (Zahlen aus den Daten, keine echten Namen, keine Empfehlung, Note genannt). Keine
Kurswirkung.

**Messung** (`balance-years --years 2 --seeds 4`, vorher → nachher; Abweichungen im Rahmen des Zufalls, weil zusätzliche
Tagesordnungspunkte die Zufallsfolge der Hauptversammlungen verschieben):
- WIBO-10 je Spieljahr Ø +14,0 % → +11,5 % (Median +11,9 % → +18,9 %), je Saison Ø +3,2 % → +3,4 %, Tages-SD 1,12 % → 1,09 %.
- Änderung der Ø-Note je Jahr −0,19 → −0,24 Stufen; Firmenausfälle 0,8 → 1,0; Strategiewechsel 13,3 → 14,5,
  Vorstandswechsel 8,8 → 9,8, Lebenszyklus 10,5 → 11,3 je Jahr.
- Aktivisten: 5–7 Kampagnen je Lauf in zwei Spieljahren (≈ 3 je Jahr); 4 über die Hauptversammlung (1 angenommen, die
  abgelehnten mit 28–39 % Zustimmung ohne Spielerstimmen), der Rest über Druck (2 von 13 erfolgreich). Ohne Spieler meist
  erfolglos – mit einem Stimmenblock der Spieler realistisch.
- Zeugnisse (alle Saisons, 4 Läufe): Note 1 9 %, 2 26 %, 3 30 %, 4 26 %, 5 9 %, 6 kaum.

Tests: `npcactivist.test.js` (Stufen und Termine, Zwischenmeldungen, Schalter, Einstieg mit Kursreaktion, Gegenantrag mit
Fondsanteil, Ablehnung und Ausstieg, Annahme mit Strategiewechsel, Druckweg, Seltenheit, Wende mit Erfolg und Saisonziel,
Zeugnisnoten und Prüfung, Speichern und Laden, Diagnose).

## 46. Branchenwettbewerb, Prognosen, Investorentag (2026-12-09)

Ziel: Die Computerfirmen hängen nicht nur an Markt und eigenem Zufall, sondern aneinander und an ihrem Wort. Ein Erfolg einer
Firma ist ein Stück weit der Verlust ihrer Wettbewerber, der Vorstand nennt eine Jahresprognose und Mittelfristziele, und der
Markt merkt sich, wer hält, was er verspricht. Modul `npcguide.js`, Einstellungen in der Gruppe „Unternehmen: Prognosen &
Wettbewerb“, Client `public/js/npcguide.js` (Kasten „Prognose & Investorentag“ auf der Aktienseite und im Porträt).

**Branchenwettbewerb** (`npcPeers`, `npcPeerShare` = 0,3).
- Auslöser: jede Gewinnwirkung aus `npcproducts.js` – Überraschungen (Großauftrag, Verkaufserfolg, Kundenverlust, Panne) und
  Ergebnisse angekündigter Termine (Erfolg +up, Fehlschlag −down). Damit auch Firmenmeldungen aus echten Nachrichten, die über
  `npcproducts.js` laufen. Pharma-Studien (`corporate.js`) bleiben außen vor.
- Wirkung: Alle Computerfirmen derselben Branche (ohne Spielerfirmen) bekommen dieselbe prozentuale Gewinnwirkung mit
  umgekehrtem Vorzeichen, so dass Σ Börsenwert × Wirkung = −0,3 × Börsenwert × Wirkung bei der Firma. Ein großer Gewinner
  drückt kleine Wettbewerber also stärker als umgekehrt. Kappung je Wettbewerber: 60 % der eigenen Wirkung, höchstens 1,2 %;
  unter 0,02 % entfällt sie.
- Dauerhaft im Gewinnniveau wie das Ereignis selbst (`addPolicyEffect`, Kennung `wettbewerb:<Firma>`, in der Liste der
  Gewinnwirkungen „Wettbewerb: <Firma>“), sofort im inneren Wert mit eigener Ursache „Konkurrenz: <Ereignis> bei <Firma>“,
  Meldung „Konkurrenz unter Druck: …“ bzw. „Rückenwind für die Konkurrenz: …“ (ab 0,1 %, Quelle Wirtschaftsredaktion).
- Index: Die Produktereignisse sind im Log-Erwartungswert neutral, die Gegenwirkung ist linear in ihnen und damit ebenfalls
  ohne Richtung. Innerhalb der Branche bleibt 70 % der Wirkung netto übrig – Paare aus Gewinner und Verlierer derselben
  Branche bekommen eine echte Spreizung.

**Jahresprognose** (`npcGuide`, `npcGuideBias` = 1, `npcGuideReact` = 0,2).
- Erwarteter Jahresgewinn (bereinigt um angekündigten Sonderaufwand): berichtete Quartale des Geschäftsjahrs + Konsens für
  die restlichen Quartale (mit Wachstum g/4 je Quartal und den noch nicht im Konsens steckenden Gewinnwirkungen).
  Geschäftsjahr = Quartalsbezeichnung `Qk/y`; nach den Zahlen zu Q4 beginnt das neue Jahr.
- Spanne: Mitte = Erwartung × (1 + (Stil + Hash ±1 %) × Restquartale/4), Breite ±(1,5 % + 1 % × Restquartale) – zu
  Jahresbeginn ±5,5 %, vor dem letzten Quartal ±2,5 %. Stil: Macher +5 %, Stratege +1,5 %, Bewahrer 0, Sanierer −3 %,
  Kostenwächter −4 %.
- Zu jedem Quartal: liegt die neue Mitte in der alten Spanne → bestätigt; sonst angehoben (Pressemitteilung) oder gesenkt
  (Ad-hoc-Mitteilung, Chronik). Neue Jahresprognose als kurze Mitteilung, damit sie in der Berichtssaison nicht die
  Pressemitteilungen des Tages verdrängt.
- **Keine Doppelzählung:** Die Prognose ändert weder Gewinn, Konsens noch Gewinnwirkungen; sie folgt der Erwartung, die schon
  im Kurs steckt. Kurswirkung hat nur die Änderung: ein vorübergehender Bewertungsanteil `f.gdLog` (in
  `fundamentalValue`) = 0,2 × ln(neue/alte Mitte) × Faktor nach Glaubwürdigkeit (0,6 bei 100 Punkten … 1,8 bei 0), je Änderung
  höchstens ±3 %, insgesamt ±5 %, Halbwertszeit ein Drittel Quartal (21 Handelstage), Abklingen als eigene Ursache.
  Anhebungen und Senkungen halten sich ungefähr die Waage; der Rest im Index liegt bei unter 0,1 % und klingt ab.
- **Glaubwürdigkeit** je Vorstand (0–100, `f.cred`): Spielstart 55 ± 8 nach Stil (Kostenwächter +6, Macher −6), neuer
  Vorstand 50 (der alte Stand bleibt als `prev` sichtbar). Schritte: Jahr erreicht +20 % des Abstands nach oben
  (übertroffen +15 %), verfehlt −32 % des Stands, Senkung −8 %, Anhebung +4 %, Investorentag erreicht +12 %, verfehlt bis
  −19 %. Hoch ab 70, gering unter 45. Ein neuer Vorstand übernimmt die laufende Prognose als seine eigene (ohne Wirkung auf
  seine Glaubwürdigkeit); Prognosen des Vorgängers zählen nicht für ihn.
- **Jahresbilanz relativ zum Markt:** Das Jahr wird erst nach der Berichtssaison bewertet (alle Firmen gemeldet oder sechs
  Handelstage nach der ersten). Maßstab ist das Ergebnis geteilt durch den Median aller Firmen (Ergebnis / Erwartung bei der
  Prognose, 0,85–1,15). Ohne diese Bereinigung entschied die Konjunktur: In Testläufen lagen die Jahresgewinne im Mittel
  einmal 10 % unter, einmal 8 % über den Prognosen – alle Vorstände verloren bzw. gewannen gleichzeitig.

**Investorentag** (`npcInvDay`).
- Einmal je Spieljahr und Firma, Tag aus einem Hash (gestaffelt über das Jahr, nicht am Zahlentag), im Kalender ein Quartal
  im Voraus.
- Ziele: Gewinnwachstum je Jahr = ½ aktuelles Wachstum + ½ Wachstumsziel der Strategie (`f.gT`) + Strategie (Wachstum +1,
  Zukäufe und Umbau +0,5, Dividende −0,5 Pp.) + Stil (Macher +2, Stratege +1, Kostenwächter −1 Pp.), auf 0,5 Pp. gerundet;
  Ausschüttungsquote = aktuelle Quote (auf 5 % gerundet); Nettoverschuldung / EBITDA = Verschuldungsziel (`credit.js`) + Stil
  (Macher +0,2, Bewahrer −0,2, Sanierer und Kostenwächter −0,3). Banken ohne Verschuldungsziel.
- Prüfung am nächsten Investorentag: Wachstum (Gewinn der letzten vier Quartale, bereinigt, auf ein Jahr umgerechnet, minus
  Gewinnwachstum aller Firmen aus einem verketteten Gewinnindex plus 3 %) mindestens Ziel − 2 Pp.; Ausschüttung mindestens
  Ziel − 5 Pp.; Verschuldung höchstens Ziel + 0,3. Gewichtet (Wachstum doppelt), erreicht ab drei Vierteln – ohne das
  Wachstumsziel geht es also nicht. Ergebnis im Porträt („Ziele vom Investorentag: 2 von 3 erreicht“), in der Mitteilung
  und in der Glaubwürdigkeit. Keine Kurswirkung.

**Messung im Zeitraffer** (Turbo, 4 Spieljahre, 60 Firmen, eigene Testläufe): Jahresprognosen erreicht 78 %, verfehlt 22 %;
Glaubwürdigkeit am Ende 17–90, Mittel 61, 12 Firmen „gering“, 22 „hoch“. Je Firma und Jahr 0,6 Anhebungen und 0,4 Senkungen,
2,0 Bestätigungen. Investorentage: 45 % erreicht. Gegen die Mitte der Prognose lagen die Ergebnisse bei Machern im Mittel
11 % darunter, bei Kostenwächtern 7 % darüber (Stilfärbung plus Rauschen).

**Langfrist-Messung** (`scripts/balance-years.mjs --years 2 --seeds 4 --jobs 4`; „vorher“ mit
`--set '{"npcGuide":false,"npcPeers":false,"npcInvDay":false}'`):

| Kennzahl | vorher | nachher |
|---|---|---|
| WIBO-10 Jahresrendite Ø / Median | +11,6 % / +10,6 % | +7,0 % / +10,6 % |
| WIBO-10 Spanne der Jahre | −1,3 … +26,8 % | −6,0 … +17,5 % |
| Index-Vola (×√252) | 17,1 % | 17,3 % |
| Aktien w10 p10 / Median / p90 | −21,4 / +3,8 / +47,5 % | −35,3 / +0,1 / +45,4 % |
| Aktien mid p10 / Median / p90 | −27,7 / +2,9 / +42,4 % | −38,3 / −7,1 / +28,2 % |
| Aktien small p10 / Median / p90 | −21,2 / +9,4 / +49,6 % | −29,4 / −2,6 / +36,9 % |
| Einzelaktien-Vola Median | 35–37 % | 36–37 % |
| Tagesbewegung p99 | 7,0 % | 7,4 % |
| Rating-Note Ø Jahresende (Spanne der Läufe) | 8,08–8,22 | 7,92–8,39 |
| Rating hoch / runter je Jahr | 7,6 / 11,5 | 6,3 / 10,6 |
| Meldungen Branchenwettbewerb / Prognose hoch / runter / Investorentage je Jahr | 0 | 56 / 44 / 52 / 66 |

Die Läufe laufen nach dem ersten Kursunterschied auseinander (die Händler ziehen dann andere Zufallszahlen); vier Läufe zu je
zwei Jahren streuen stark (Index-Mittel der Jahre −6 … +27 %). Direkt gemessen (Zeitraffer, zwei Jahre, Summe der
Wirkungen nach Börsenwert): Die Gegenwirkung der Wettbewerber bewegt den Gesamtmarkt um +0,13 % (Erfolge und Rückschläge
gleichen sich weitgehend aus, die Kappung auf 60 % bzw. 1,2 % hält sie unter dem Anteil), der Prognose-Bewertungsanteil
`gdLog` liegt im Marktmittel zu jedem Zeitpunkt zwischen −0,02 % und +0,08 %. Eine systematische Verschiebung des Index
durch die drei Teile ist damit nicht erkennbar; die schwächeren Einzelaktien-Mediane dieses Vergleichs sind Pfadrauschen
(Index-Median unverändert). Die Einzelaktien-Streuung nimmt leicht zu (Vola +1 Pp., Tages-p99 +0,4 Pp.), wie gewollt.

Tests: `npcguide.test.js` (Gegenwirkung nach Börsenwert mit Kappung und Ursache, Produktereignisse lösen sie aus, Anhebung und
Senkung ohne Wirkung auf Gewinn und Konsens, Reaktion nach Glaubwürdigkeit und Abklingen, Färbung nach Stil, neuer Vorstand,
Jahresbilanz mit Marktbereinigung im Spielverlauf, Investorentag mit Prüfung, Mitteilungsvorlagen gegen die eigene Prüfung,
Split, Speichern und Laden, Kalender, abgeschaltet, kein `Math.random`). `soak.test.js` und `test/prt2sim.js` schalten die
drei Teile ab (Vergleichswerte ohne sie); der lange Soak (`scripts/soak.mjs`) prüft mit ihnen.

## 47. Analystenreaktion, Lesehilfe, Watchlist-Alarme (2026-12-09)

Ziel: Die Mitteilungen der Computerfirmen (§44) bekommen ein Echo und eine Gebrauchsanleitung, und wer eine Aktie hält oder
beobachtet, erfährt rechtzeitig von einschneidenden Ereignissen. Nichts davon ändert den Spielstand.

**Analystenreaktion (`analystreact.js`).**
- Auslöser: Mitteilung der Arten Gewinnwarnung, Kassensturz, Umbau (abgeschlossen/verfehlt), Produkterfolg und -fehlschlag,
  Rückruf, Strategie-, Vorstands- und Phasenwechsel, Übernahmeangebot und -scheitern, Zahlungsausfall (ohne Abwicklung),
  Rating, Abspaltung, neuer Ausblick. Produktankündigungen, vollzogene Übernahmen und Rückzüge bleiben ohne Reaktion.
- Grenzen: höchstens eine Reaktion je Firma und Handelstag, insgesamt `npcAnalystPerDay` (8) je Handelstag.
- Haus: eines der acht Häuser, die die Aktie im Konsens covern (`s.fund.analysts.ratings`), fest per Hash aus Kürzel, Tag
  und Art. Ausgangspunkt ist dessen Kursziel – Teil des öffentlichen Analystenbilds –, nie der innere Wert.
- Änderung des Kursziels `e` (fest, ohne Zufall), in dieser Reihenfolge:
  1. Zahlungsausfall: −Gläubigeranteil an den Aktien (20–90 %, Verwässerung).
  2. Änderung der Gewinnerwartung in den Fakten: `e = 0,6 × expChangePct` (Quartalserwartung wirkt nicht eins zu eins auf
     den Wert), begrenzt −40 … +25 %.
  3. Schlechte Nachricht mit Betrag (Sonderbelastung, Abschreibung, Kosten): −Betrag / Börsenwert, 1–25 %.
  4. Sonst feste Tendenz je Art: Gewinnwarnung −5 %, Kassensturz −4 %, Umbau verfehlt −5 %, Umbau abgeschlossen +4 %,
     Produkterfolg +3 %, Fehlschlag −4 %, Rückruf −3 %, Rating hoch +3 % / runter −4 %, Abspaltung +2 %, Phase Wachstum +3 %,
     Niedergang −4 %, Krise −6 %, Strategiewechsel zum Umbau −2 %, gescheiterte Übernahme als Ziel −6 %, sonst 0.
- Lage: In Krise und Niedergang wiegen schlechte Nachrichten ×1,2, gute ×0,8; in Aufbau und Wachstum gute ×1,1.
- Glaubwürdigkeit des Vorstands (nur wenn ein Modul sie liefert: `g.npcStrat.credibilityOf`, `g.npcCred` oder
  `s.strat.cred`, 0..1): gute Nachrichten ×(0,5 + 0,5·c), schlechte ×(1 + 0,5·(1 − c)). Ohne Modul neutral.
- Übernahmeangebot an das Ziel: Kursziel mindestens der gebotene Preis, Einstufung höchstens „Halten“.
- Einstufung aus neuem Kursziel gegen aktuellen Kurs mit den Schwellen von `updateAnalysts`: über +10 % Kaufen, unter −5 %
  Verkaufen, sonst Halten; in Krise und Niedergang braucht Kaufen +18 %.
- **Keine Kurswirkung:** Die Reaktion steht an der Mitteilung (`ar`) und als Meldung mit Stimmung 0 über `addNews(…, false)`
  (keine Nachrichtenwirkung, kein Handel der Rivalen, die nur ab |Stimmung| ≥ 0,3 reagieren). `s.fund.analysts` bleibt
  unberührt; das Haus revidiert seine Zahl im Konsens bei der nächsten regulären Revision (im Mittel alle 5 Handelstage).
  Die Kursbewegung kommt wie bisher allein aus dem Ereignis.
- Text: Vorlage mit zwei Sätzen (Kursziel und Anlass; Einstufung mit Abstand zum Kurs und, wenn nötig, Lage oder
  Glaubwürdigkeit). Sprachmodell optional (Zweck `analystReact`, `npcAnalystPerHour` 10) mit derselben Prüfung: jede Zahl aus
  den Daten, keine echten Namen, Haus, Einstufung und Kursziel müssen drinstehen, keine fremde Einstufung.

**Lesehilfe „Zwischen den Zeilen“ (`readaid.js`).** Zwei bis fünf feste Sätze an jeder Mitteilung: Ad-hoc gegen
Pressemitteilung, Ton (nur bei Pressemitteilungen, weil Ad-hoc immer nüchtern ist), bis zu zwei beschönigende Wendungen im
Klartext („passt die Prognose an“ = senkt, „Serviceaktion“ = Rückruf, „schafft Klarheit in der Bilanz“ = Sonderbelastung …)
und ein Satz zur Art. Der Ton folgt ohnehin öffentlich aus Lage und Stil (§44), die Hilfe verrät also nichts Neues.
Sichtbar automatisch auf den Stufen 1–3 und im Einsteiger-Modus, sonst nach Wahl (`notifyPrefs.aid`: auto, an, aus).

**Watchlist-Alarme (`watchalerts.js`).**
- Für Werte im Depot und auf der Watchlist: Strategie-, Vorstands-, Phasenwechsel, Produkttermin am nächsten Handelstag,
  Aktivist (falls ein Modul `g.npcActivist` existiert), neuer Ausblick (über `signal` oder eine Mitteilung der Art
  `guidance`), jede neue Mitteilung (mit Einstufung der Analystenreaktion im Text).
- Vorgaben: Depot und Watchlist an, alle Arten an, In der App und Posteingang an, Push und Infomonitor aus, E-Mail aus.
- Gegen die Flut: jedes Ereignis einmal je Spieler und Tag; höchstens `watchAlertsPerDay` (5) Einzelhinweise je Spieler und
  Handelstag, der Rest als eine Sammelmeldung zum Handelsschluss; Modus „nur gesammelt“ für alles. E-Mail höchstens eine
  Zusammenfassung je Handelstag. Strategie- und Vorstandswechsel bekommen Halter schon als Firmenmeldung (`npcstrat.js`) –
  der Alarm geht dann nur an Spieler, die den Wert (auch) auf der Watchlist haben.
- Speicherung: Meta `watchAlerts` (Tag, je Spieler Schlüssel und Liste des Tages, gemeldete Aktivisten), Diagnose
  `watchAlarme` (Zähler, Lesehilfe-Wahl, Zahl der E-Mail-Abos; ohne Namen und Texte).

**Messung.** Keine neue Kurswirkung, daher keine Balancing-Zahlen: `soak.mjs --days 20 --seed 7` erfüllt alle Invarianten
unverändert. Beispiel aus dem Test: Gewinnwarnung −12 % → Kursziel −7,2 % (Niedergang: −8,6 %).

**Tests:** `watchalerts.test.js` (Einschätzung fest und ohne inneren Wert, Lage und Glaubwürdigkeit, Übernahmeziel,
Vorlage gegen die eigene Prüfung; Meldung ohne Kurswirkung, Konsens unverändert, Grenzen je Firma und Tag, Schalter,
Speichern und Laden; Modellweg mit Attrappe inkl. Ablehnung fremder Zahlen und Einstufungen; Lesehilfe und Sichtbarkeit;
Alarme: Vorgaben und Eingaben, Depot und Watchlist, keine Doppelmeldung an Halter, Tagesgrenze mit Sammelmeldung und
E-Mail, Modus „gesammelt“, Produkttermin, Aktivisten-Modul, Speichern und Laden, Diagnose).

## 48. Kalender-Abo (iCal) (2026-12-09)

Spieler können die Termine des Ereigniskalenders in ihrer eigenen Kalender-App abonnieren (Profil & Einstellungen ›
„Kalender abonnieren“, auch über „Im Kalender abonnieren“ im Ereigniskalender). Technik und Parameter: docs/API.md,
„Kalender-Abo (iCal)“. Keine Wirkung auf Kurse, Geld oder Wertung.

| Größe | Wert | Warum |
|---|---|---|
| Zeitfenster | 2 Tage zurück, 30 Tage voraus, höchstens 300 Termine | Kalender-Apps löschen, was im Feed fehlt – kurz zurück, damit gerade vergangene Termine nicht sofort verschwinden; im Spiel bleibt die Liste bei 60 kommenden Terminen |
| Vorgabe Arten | alles außer Eröffnungs-/Schlussauktion | Auktionen kommen täglich und stehen ohnehin nur für den laufenden Tag im Kalender |
| Erinnerung | aus; wählbar 5 min bis 1 Tag; Routine (Auktion, Konjunktur, Ex-Tag) nur auf Wunsch | sonst klingelt das Telefon mehrmals am Tag |
| Termindauer | 15 min (Auktion, Konjunktur, Ex-Tag), 60 min (Saisonende, Wahl), sonst 30 min | als „frei“ markiert (`TRANSP:TRANSPARENT`), blockiert keine Besprechungen |
| Aktualisierung | `REFRESH-INTERVAL` 1 h, `Cache-Control` 15 min, Zwischenspeicher 60 s | Apple und Thunderbird halten sich daran, Google holt nur alle paar Stunden |
| Grenzen | 30 Abrufe je 10 min und Schlüssel, 120 je Anschluss | reicht für mehrere Geräte und gelegentliches „Aktualisieren“ |
| Schlüssel | 256 Bit, aus HMAC; „Neuen Schlüssel erzeugen“ wechselt ihn | die Adresse ist der Zugang – wer sie kennt, sieht die Auswahl |

Datenschutz: nur öffentliche Marktinformationen. Eigene Optionsscheine erscheinen nur mit Produktname (keine Stückzahl,
kein Betrag); weder Kontostand noch Bestände. Mit „nur Depot“ verrät die Auswahl aber, welche Werte jemand hält – darum die
Hinweise im Dialog und der Knopf für einen neuen Schlüssel. Gesperrte und gelöschte Konten liefern 404.

Tests: `calfeed.test.js` (Format zurückgelesen: CRLF, Faltung an 75 Oktetten ohne zerteilte Umlaute, Maskierung, stabile
UIDs; Filter; keine Stückzahlen/Kontostände; Schlüssel erzeugen, erneuern, beenden; gesperrt/gelöscht; am echten Server
ohne Sitzung, HEAD, 304, 404). Zusätzlich gegen eine unabhängige iCalendar-Bibliothek (Python `icalendar`) gelesen: 93
Termine, alle UIDs eindeutig.

## 49. Turnier: neue Firmenwelt (2026-12-09)

Frage: Lohnen sich die neuen Signale der Computerfirmen (Strategie und Lebenszyklus, Aktivisten, Prognosen, Produkttermine,
Analystenreaktion) – und ist eine Strategie darauf so stark, dass sie Kaufen & Halten schlägt?

**Methode.** `node scripts/npcturnier.mjs --seasons 5 --seeds 8 --jobs 3 --json out.json`, Auswertung mit
`node scripts/npcturnier-auswertung.mjs out.json`. Zeitraffer-Uhr (60 s je Handelstag) mit Echtzeit-Kalender (Quartal 63,
Saison 65 Handelstage), Standardwerte des Servers, Rivalen ohne Sprachmodell. Je Strategie ein Bot (Zufall: drei), Depots zu
jedem Saisonende zurückgesetzt, gemessen wird die Saisonrendite (n = 40 je Strategie). „Ø Rendite − investiert × Index“
bereinigt um den Anteil, der nur im Markt war. Dazu eine Ereignisstudie: Kurs gegen den gleichgewichteten Durchschnitt aller
Computerfirmen 1/5/10/20 Handelstage nach dem Ereignis.

Neue Bots:

| Bot | Regel |
|---|---|
| Aktivist-Mitläufer | kauft, solange eine Kampagne aktiv ist, stimmt auf der Hauptversammlung mit „Ja“, verkauft nach Erfolg, Scheitern oder Ende; Variante ohne Stimme |
| Wende-Wetter | kauft Firmen im Niedergang mit sichtbarem Neuanfang (Umbau oder neuer Vorstand seit Beginn des Niedergangs), hält bis die Phase wechselt (Erneuerung) oder bis zum Stopp; Variante „naiv“: jeder Niedergang |
| Prognose-Händler | kauft nach Prognose-Anhebung oder Hochstufung auf „Kaufen“, hält 10 Handelstage (raus bei Senkung); Gegenläufer kauft nach Senkung, hält 15 Handelstage |
| Produkt-Termin-Spieler | kauft 5 Tage vor Produktterminen mit ≥ 70 % Erfolgschance, verkauft nach der Entscheidung; Variante: jeder Termin ab Ankündigung |

**Ergebnis** (Ø Saisonrendite; vorher = Stand 0.121.1, nachher = mit den Anpassungen unten):

| Strategie | vorher | SD | nachher | SD | P(Verlust) nachher | bereinigt nachher | Ø je Trade nachher |
|---|---|---|---|---|---|---|---|
| Kaufen & Halten (Index) | +4,5 % | 4,1 | +4,5 % | 3,5 | 8 % | +0,4 % | – |
| Kaufen & Halten (gleichgewichtet) | +4,4 % | 3,6 | +4,0 % | 2,7 | 8 % | −0,1 % | – |
| Trendfolger | −17,5 % | 8,3 | −16,2 % | 10,7 | 93 % | −20,4 % | −0,80 % |
| Zufallshändler | −0,1 % | 6,6 | −0,3 % | 5,8 | 46 % | −2,8 % | −0,25 % |
| Aktivist-Mitläufer | +0,2 % | 2,0 | +0,3 % | 2,1 | 25 % | −0,2 % | **+1,01 %** (vorher −4,09 %) |
| Aktivist-Mitläufer ohne Stimme | +0,1 % | 1,8 | +0,3 % | 1,9 | 23 % | −0,1 % | +0,84 % |
| Wende-Wetter | +1,1 % | 5,0 | +1,0 % | 3,6 | 13 % | −0,0 % | −12,1 % (n=3; vorher −23,4 %) |
| Wende-Wetter naiv | +2,1 % | 5,6 | +1,2 % | 4,0 | 20 % | −0,1 % | −5,5 % (n=5; vorher −22,4 %) |
| Prognose-Händler | −0,0 % | 3,0 | −0,4 % | 3,8 | 50 % | −1,4 % | −1,94 % |
| Prognose-Gegenläufer | +1,0 % | 2,8 | +1,5 % | 3,0 | 38 % | +0,6 % | +0,81 % |
| Produkt-Termin-Spieler (≥ 70 %) | −0,4 % | 4,2 | −0,4 % | 4,0 | 45 % | −0,9 % | −0,48 % |
| Produkt-Termin, jeder Termin | +1,6 % | 7,8 | +1,6 % | 7,7 | 43 % | −2,0 % | +0,19 % |

**Bewertung.** Keine Strategie dominiert: alle neuen liegen unter Kaufen & Halten, keine hat bei gleichem Risiko eine
bessere Rendite, und die bereinigten Werte liegen innerhalb von etwa zwei Standardfehlern um null. Nutzlos sind sie nicht
mehr: Aktivisten und Wende bringen je Einstieg nun ein kleines Plus bzw. deutlich weniger Verlust, der Gegenläufer auf
Prognosesenkungen verdient leicht (+0,6 % ± 0,4 bereinigt – Übertreibung nach schlechten Nachrichten, gewollt klein). Der
Produkt-Termin-Spieler gewinnt nichts, weil der Erwartungswert des Termins schon im inneren Wert steckt (so gewollt: kein
sicheres Geld aus öffentlichen Terminen); er trägt nur das Termin-Risiko.

Ereignisstudie (nachher, +5 / +20 Handelstage gegen den Durchschnitt):

| Ereignis | n | +5 Tage | +20 Tage |
|---|---|---|---|
| Kampagnenstart Aktivist | 26 | −0,4 % ± 1,1 | +1,5 % ± 1,7 (vorher −1,7 % / −3,3 % nach Erfolg) |
| Niedergang beginnt | 48 | −1,4 % ± 0,6 | +0,1 % ± 1,3 (vorher −5,3 % ± 2,4) |
| Produkttermin ≥ 70 %, 5 Tage vorher | 233 | −0,7 % ± 0,6 | +0,1 % ± 0,8 |
| Prognose angehoben | 568 | −1,4 % ± 0,2 | −2,0 % ± 0,4 |
| Quartalszahlen (alle) | 2498 | −1,2 % ± 0,1 | −0,7 % ± 0,8 |
| Zufälliger Tag (Kontrolle) | 2428 | −0,1 % ± 0,1 | −0,2 % ± 0,2 |

**Anpassungen.**

| Einstellung / Änderung | Wert | Warum |
|---|---|---|
| `npcActWinReact` (neu) | 1,5 % | Setzt sich der Fonds durch, bekam die Firma bisher nur den langsamen Umbau – der Kurs fiel danach im Mittel um 3 %. Jetzt einmalig +1,5 % auf den inneren Wert (glaubwürdiger Plan). Je Einstieg −4,1 % → +1,0 % |
| `npcRenewMinQ` (neu) | 1 Quartal | Erneuerung nach Umbau oder neuem Vorstand kam in 8 Läufen 0-mal vor (60 Niedergänge). Jetzt frühestens nach 1 Quartal (höchstens der halben Mindestdauer), eine Prüfung genügt statt zwei |
| `npcDeclineUmbauQ` (neu) | 1 Quartal | Im Niedergang darf der Vorstand schon nach 1 Quartal seit dem letzten Strategiewechsel zum Umbau greifen (mit 50 % Wahrscheinlichkeit je Prüfung), statt die volle Sperrfrist abzuwarten |
| Gewinntrend ohne Umbau-Sonderlast | – | Der Trend des Jahresgewinns (Phase) rechnete die Umbaukosten mit; dadurch blieb der Trend vier Quartale tief negativ und die Erneuerung unerreichbar. Jetzt bereinigt (`eps / (1 + charge)`). Ergebnis: 5 Erneuerungen in 8 Läufen, Kurs nach Beginn des Niedergangs +20 Tage −5,3 % → +0,1 % |

**Offener Befund (Folgeaufgabe).** Nach Quartalszahlen fällt der Kurs im Mittel 0,8 % am Folgetag und 1,2 % nach 5 Tagen
gegen den Durchschnitt (n ≈ 2500, ± 0,1) – unabhängig davon, ob die Zahlen gut oder schlecht waren. Nach Prognose-Anhebungen
kommt noch der Abbau der Prognose-Reaktion (Halbwertszeit 21 Tage) dazu. Das erklärt den Großteil des Verlusts des
Prognose-Händlers. Ursache vermutlich: die Reaktion am Zahlentag wird über die nächsten Tage teilweise zurückgenommen.
Nicht in diesem Schritt geändert, weil es alle Firmen und alle bisherigen Turniere betrifft. Erledigt in Abschnitt 54.

**Weitere Messungen und kleine Korrekturen.**

- Parlament im Echtzeitmodus (Seed 1, 4 Wochen, 60-s-Schritte): 13 Abstimmungen und 14 erste Lesungen, Abstand genau 48 h,
  immer 20:00 Uhr – also 3,5 Abstimmungen je Kalenderwoche (3,25 einschließlich Anlauf), im Zielband 2,5–3,5. Etwa jede
  3,5. fällt aufs Wochenende. Keine Änderung.
- Vorlaufhandel-Gedächtnis der Fondsmanager (eigene Ausführungen im Fenster `fundFrontMin`) wird jetzt im Meta-Snapshot
  (`clubs.own`) gespeichert; nach einem Neustart wird ein Vorlauf weiterhin erkannt. Abgelaufene Einträge werden beim
  Speichern verworfen, höchstens 50, alte Spielstände ohne Feld laden wie bisher (`clanfonds.test.js`).
- Kein Zeilenumbruch mehr zwischen Zahl und Einheit (%, €, Pp., Mio./Mrd./Tsd., Handelstag) in Pressemitteilung,
  Prognose-, Strategie- und Aktivistenkasten sowie Analystenreaktion (geschütztes Leerzeichen, `nbUnits`/`escNb` in
  `util.js`).
- Bildschirmprüfung in hell, dunkel und Börse (Schreibtisch und Handy): lange Kennzeichen im Strategie- und Prognosekasten
  liefen auf dem Handy über den Rand (jetzt Umbruch); der Aktivisten-Status war ein klein geschriebener Satzrest (jetzt ganze
  Sätze, z. B. „Der Gegenantrag „Strategiewechsel“ steht auf der Tagesordnung der Hauptversammlung“).

**Tests:** `npcactivist.test.js` (Erfolg hebt den inneren Wert um `npcActWinReact`, Erneuerung nach `npcRenewMinQ`, Umbau im
Niedergang nach `npcDeclineUmbauQ`), `clanfonds.test.js` (Vorlaufhandel über Neustart), `review-client.test.js`
(`nbUnits`/`escNb`).

## 50. Aktivismus der Spieler und Bieterkampf (2026-12-09)

Ziel: Spieler (und Clans) nehmen bei Computerfirmen selbst die Rolle der aktivistischen Großaktionäre aus Abschnitt 45
ein. Übernahmeangebote bekommen gelegentlich einen zweiten Bieter. Beides bleibt selten und bringt keine neue Kursquelle
von Gewicht: Kursreaktionen entstehen nur über den eingepreisten Angebotswert (`corporate.adjust`) und die vorhandenen
Strategie- und Vorstandswechsel.

**Aktionärskampagne (`playeractivist.js`, Schalter `pAct`).** Start auf der Aktienseite (Kasten „Aktionärskampagne“) mit
genau einer Forderung: Umbau, mehr Dividende, Vorstandswechsel oder Verkauf der Firma.
- Schwelle: `pActMinPct` (3 %) der Aktien oder ersatzweise `pActMinValue` (1 Mio. €) Kurswert. 3 % einer NPC-Firma sind
  für Spieler oft Hunderte Millionen; der Wertersatz hält die Funktion erreichbar. Zugerechnet wird wie bei den
  Meldeschwellen (Hauptdepot, eigene Battle-Depots, selbst verwalteter Clan-Fonds). Ein Clan startet über Gründer oder
  Fondsmanager; dann zählt der Bestand aller Mitglieder zusammen.
- Kosten: `pActFee` (25.000 €) als Senke (Buchungsart `campaign`, in den Geldprüfungen von `invchecks.js`). Dazu eine
  Sperre: Fällt der Bestand des Initiators (bzw. des Clans) unter die Startschwelle (das kleinere Maß aus Anteil und
  Kurswert), endet die Kampagne sofort, und die Kosten sind verloren.
- Missbrauchsschutz:
  - eine laufende Kampagne je Spieler und je Clan;
  - Wartezeit `pActCooldownDays` (63 Handelstage) nach dem Ende;
  - eine Kampagne je Firma, nicht neben einem Aktivistenfonds;
  - keine Spielerfirmen (dort gelten die Anträge aus Abschnitt 41);
  - in derselben Firma frühestens ein Quartal nach der letzten Kampagne wieder;
  - kein Start mit Leerverkauf in der Aktie;
  - keine Kursreaktion beim Start (sonst Ankündigen und Verkaufen).
- Unterstützung: Andere Aktionäre schließen sich öffentlich an oder stellen sich dagegen.
  - Konten vom selben Anschluss wie der Initiator sind ausgeschlossen, Clanmitglieder zählen ohnehin.
  - Gezählt wird nur, was tatsächlich gehalten wird, höchstens die Zusage: auf der Hauptversammlung der Bestand zum
    Stichtag, beim Vorstand der Bestand am Entscheidungstag.
- Weg über die Hauptversammlung: Bei Umbau, Dividende oder Vorstandswechsel stellt die Kampagne mit der Einladung einen
  Gegenantrag, solange die Hauptversammlung der Saison noch aussteht. Das geschieht über
  `agmsocial.fileCampaignCounter`: „Strategiewechsel“ bzw. „Entlastung verweigern“, ohne Verfall zum Stichtag.
  - Zum Stichtag stimmen Initiator, Clan und Unterstützer automatisch Ja und die Gegner Nein (`castInternal`). Wer
    selbst abstimmt, dessen Stimme gilt.
  - Die Fonds stimmen nach Passung wie in Abschnitt 41.
  - Angenommen führt zum Wechsel über `npcstrat.change` (`force`, `by: 'kampagne'`) bzw. `ceoChange`.
- Weg über den Vorstand: gilt sonst und immer beim Verkauf. Der Vorstand antwortet nach `pActBoardDays` (20 Handelstagen)
  und gibt nach mit
  Chance = `pActBaseChance` (10 %) + 0,35 × Unterstützung + 0,6 × Passung + 0,25 × Übernahmeneigung, begrenzt auf
  3–85 %.
  - Unterstützung = (Zusagen + Initiator − Gegner) / `pActFullPct` (10 %), begrenzt auf 0..1.
  - Passung: bei Strategieforderungen `fitOf` der Forderung minus `fitOf` der laufenden Strategie; beim Vorstandswechsel
    nach schwachen Quartalen, Amtszeit, Abschlag und Bonität; beim Verkauf nach `isTarget` und Abschlag.
  - Die Würfel kommen aus Hashes; die Folge von `Math.random` bleibt unverändert.
- Verkauf: Gibt der Vorstand nach, beginnt ein Verkaufsprozess. `corporate.newDay` sucht ein Quartal lang mit Chance
  3/Quartalslänge je Tag ein Übernahmeangebot (`takeover(…, {premium: [0.1, 0.2], source: 'verkauf'})`). Der Aufschlag
  ist also bescheidener als sonst (20–40 %), und ein Gegenbieter ist doppelt so wahrscheinlich.
- Ausgabe:
  - Meldung, Pressemitteilung `activist` der Firma („Vorstand prüft die Forderungen“, „Vorstand kommt den Aktionären
    entgegen“, „Vorstand weist Forderungen zurück“, „Vorstand leitet Verkaufsprozess ein“), Chronik und Hinweise an
    Aktionäre und Unterstützer;
  - Plakette im Strategie-Kasten des Porträts, Termine im Kalender (Antwort des Vorstands);
  - Erfolg „Aktionärsstimme“ (`activist_win`, Gruppe Firmenleben) für den Initiator einer erfolgreichen Kampagne.

**Bieterkampf (`corporate.js`, Schalter `bidWar`).** Je Übernahmeangebot für eine NPC-Firma wird einmal (am Tag nach dem
Start) über ein Gegenangebot entschieden.
- Chance: `bidWarChance` (12 %), bei feindlichen Angeboten × `bidWarHostileK` (2), im Verkaufsprozess × 2.
- Bieter B: frei (in keinem laufenden Angebot), mindestens doppelt so groß wie das Ziel, gleiche oder benachbarte Branche,
  `acquirerScore` ≥ 0,6. Ausgewählt wird nach dem Gewicht der normalen Bieterauswahl.
- Angebot von B:
  - `bidWarStepMin`–`bidWarStepMax` (5–12 %) über A;
  - Erfolgschance 0,6 (gleiche Branche, Kartellrisiko) bzw. 0,78 (benachbarte Branche), jeweils ±0,08;
  - bei feindlichem A ist B der „weiße Ritter“, den der Vorstand begrüßt (+0,05).
- Ablauf:
  - Die Frist wird auf mindestens `bidWarExtendDays` (5) Handelstage verlängert.
  - Zur Hälfte darf A einmal nachbessern, und zwar 2–6 % über B. Chance `bidWarRaiseChance` (50 %) × (0,6 + 0,2 ×
    `acquirerScore`), begrenzt auf das 0,5- bis 1,4-Fache.
  - Weitere Runden gibt es nicht.
- Spieler dienen bei A oder bei B an (die Andienung bei einem hebt die beim anderen auf) oder halten.
- Entscheidung zum Fristende (`warOdds`): Das höhere Angebot (bei Gleichstand der weiße Ritter) gelingt mit seiner
  Chance; scheitert es, kommt das andere mit halber Chance zum Zug. Kommt keiner zum Zug, scheitert die Übernahme
  (Wettbewerbsamt oder verfehlte Annahmeschwelle), und alle Andienungen verfallen.
- Kurs des Ziels: läuft wie bisher über `adjust` auf den Angebotswert zu, jetzt den nach `warOdds` gewichteten Wert
  a × Preis A + b × Preis B + (1 − a − b) × innerer Wert.
- Wirkung auf die Bieter:
  - B: einmal innerer Wert × (1 − Aufschlag × Größenverhältnis × 0,5), begrenzt auf 1–8 %;
  - A beim Nachbessern × 0,99;
  - der unterlegene Bieter × 1,015.
- Ausgabe:
  - Meldungen „Gegenangebot: …“, „Bieterkampf um …: … erhöht“ und „Bieterkampf entschieden: …“;
  - Pressemitteilungen (`takeover_offer` von B, `bid_war` des Ziels, `bid_raise` von A);
  - Chronik, Hinweise an alle Aktionäre des Ziels, Kalender (Fristende, Frist zur Nachbesserung), Aufgabe in der
    Todo-Liste;
  - Kasten „Bieterkampf“ auf der Aktienseite mit Chancen, erwartetem Wert und Andienen bei B.
- Robustheit: Splits und Abspaltungen skalieren auch Preis und Andienungen von B. Fällt B weg (Rückzug), läuft A weiter.
  Zieht B zurück, entfällt nur das Gegenangebot.

**Diagnose und Speicherstand.** `meta.pAct` (Kampagnen, Wartezeiten, Verkaufsprozesse) und `meta.corporate.war`
(Zähler); Diagnoseabschnitt `aktivismusBieterkampf`.

**Messung** (`balance-years --years 2 --seeds 4 --jobs 4`, Stand vorher → nachher; ohne Spieler gibt es keine Kampagnen,
gemessen wird also der Bieterkampf):
- WIBO-10 je Spieljahr Ø +4,1 % → +1,3 % (Median +3,5 % → +3,4 %), je Saison Ø +1,0 % → +0,7 %, Tages-SD 1,08 % →
  1,09 %, Vola 17,2 % → 17,2 %. Die Läufe im Echtzeitmodus streuen von Lauf zu Lauf; der Median bleibt gleich.
- Übernahmeangebote 2,8 → 2,6 je Jahr, vollzogen 1,5 → 1,6, gescheitert 1,1 → 0,8, Rückzüge durch Übernahme 0,6 → 0,9.
- Bieterkampf: 0,4 Gegenangebote je Jahr (3 in 8 Spieljahren, 0–1 je Jahr), 0,3 Nachbesserungen, 0,3 Bieterkämpfe mit
  Sieger. Etwa jedes siebte Angebot bekommt einen Gegenbieter – selten genug, um ein Ereignis zu bleiben.
- Änderung der Ø-Note je Jahr −0,20 → −0,21; Firmenausfälle 0,5 → 0,5; Strategiewechsel 17,4 → 16,5,
  Vorstandswechsel 9,4 → 8,6 je Jahr (Zufall).
- Der `prt2`-Vergleich (`test/fixtures/prt2-before.json`) wich gelegentlich ab, weil ein Gegenangebot die Folge
  verschob. Die Lösung: `bidWar` und `pAct` sind in `test/prt2sim.js` abgeschaltet, wie zuvor `npcStrat` und die
  anderen Funktionen.

Tests: `pactivism.test.js`:
- `warOdds`;
- Gegenangebot mit Ansichten, Andienen bei B, Nachbesserung und Todo;
- Abschluss mit Sieg von B;
- Schalter, Rückzug und Diagnose;
- Kampagne: Schwelle, Kosten, Grenzen, Sperre und Wartezeit;
- Vorstandsweg mit Zusagen, Ausschluss gleicher Anschlüsse, Verkaufsprozess, Erfolg und Kalender;
- Weg über die Hauptversammlung mit automatischen Stimmen und Strategiewechsel;
- Clan-Kampagne.

## 51. Telefonkonferenz, Directors' Dealings, Leerverkäufer (2026-12-09)

Drei Bausteine rund um die Quartalszahlen der Computerfirmen (NPC-Aktien; Spielerfirmen haben eigene Werkzeuge). Technik,
Daten und Aktionen: docs/API.md, „Telefonkonferenz, Directors' Dealings, Leerverkäufer-Studien“. Zufall nur über Hash
(Salz, Kürzel, Tag) – die Folge von `Math.random` bleibt gleich, Läufe mit festem Seed ändern sich nur durch die gewollten
Kursanstöße.

**Telefonkonferenz** (`npccall.js`). Nach jedem Bericht (höchstens `npcCallPerDay` = 6 je Handelstag; Werte mit
eingereichter Spielerfrage immer) beantwortet der Vorstandsvorsitz zwei Fragen erfundener Analysten (Häuser aus dem
Konsens; Themen nach Lage gewichtet: verfehltes Quartal, gesenkte Prognose, hohe Verschuldung, Umbau, Produkttermin, offene
Studie) und eine Frage eines Aktionärs. Antworten nur aus veröffentlichten Werten; der Ton (offen, ausweichend, vorsichtig,
souverän) folgt aus „Fakten schlecht?“, Stil und Glaubwürdigkeit. Er verrät nur, was die Zahlen ohnehin zeigen – verborgene
Werte (innerer Wert, Wahrheit einer Studie, Schieflage) gehen nicht ein. **Keine Kurswirkung**: Spielstand, Konsens und
fairer Kurs bleiben unverändert (Test). Der Auszug aus `mktai.js` entfällt für diese Werte, damit es nur eine Konferenz gibt.
Sprachmodell: nur die Antworten, gleiche Anzahl, jede Zahl muss in den Fakten stehen (Zahlen aus der Spielerfrage zählen
nicht), keine fremden Personen, keine Empfehlung – sonst bleibt die Vorlage.

| Größe | Wert | Warum |
|---|---|---|
| Konferenzen je Handelstag | 6 (plus alle mit Spielerfrage) | Echtzeit: rund 0,5 Berichte je Tag und Firma-Gruppe; im Lauf ~130 Konferenzen je 315 Tage – genug, ohne das Modell zu fluten |
| Spielerfrage | jede Position (`npcCallAskMinPct` 0), eine je Konferenz per Hash | auch Kleinaktionäre sollen fragen dürfen; Großaktionäre bevorzugen hieße Fragen kaufen |
| Freitext | 10–200 Zeichen, Frage, ohne Links/Beleidigungen/echte Namen/Personen | Moderation ohne Handarbeit; Themenwahl als sicherer Weg |
| Archiv | 4 je Firma (Porträt bis 12 aus dem Archiv) | Aktienseite zeigt die letzten 2 |

**Directors' Dealings** (`npcdeals.js`). Vorstandsvorsitz, Finanzvorstand und Aufsichtsratsvorsitz handeln im Schnitt
`npcDealsPerQ` = 0,8-mal je Firma und Quartal (ohne Folgekäufe), nie in der Handelssperre (`npcDealsBlackout` = 10
Handelstage vor dem Bericht, höchstens ein halbes Quartal; auch nicht am Zahlentag selbst). Nur veröffentlicht, kein
Orderbuch. Ablauf je Geschäft: mit `npcDealsNoiseSell` = 45 % ein Verkauf ohne Information (Steuern, Hauskauf …); sonst ein
informiertes Geschäft, dessen Richtung mit `npcDealsAcc` = 62 % zum Abstand des inneren Werts vom Kurs (plus doppelt
gewichtete verborgene Schieflage einer zutreffenden Studie) passt. Nach einem Kauf folgt ein zweites Mitglied (Häufung)
mit 50 % bei richtigem, 15 % bei falschem Kauf. Kursanstoß über `shiftFair` mit eigener Ursache: Kauf +0,3 %, Häufung
+0,45 %, Verkauf −0,1 %, je Firma und Quartal höchstens ±1 % – vorübergehend, der Kurs kehrt wie immer zum inneren Wert
zurück.

Backtest (Echtzeit-Kalender, 5 Seeds × 315 Handelstage, Zeitraffer, alle Konzernereignisse an; Skript im Scratch-Ordner,
nicht eingecheckt): 1 364 Geschäfte (478 Käufe, 886 Verkäufe, 122 Häufungen), informierte Richtung zu 65 % richtig
(531 von 822). Überrendite gegen den gleichgewichteten Markt der Computerfirmen ab Schluss des Meldetags:

| Signal | 21 Tage | 63 Tage | 126 Tage |
|---|---|---|---|
| Käufe (n = 458/374/285) | +0,77 % ± 0,41 | +0,62 % ± 0,83 | +1,51 % ± 1,32 |
| davon Folgekauf einer Häufung | +0,61 % ± 0,56 | +1,30 % ± 1,14 | +2,05 % ± 1,76 |
| Verkäufe (n = 829/677/490) | −0,11 % ± 0,30 | +0,11 % ± 0,60 | −1,18 % ± 0,90 |
| davon ohne Information | −0,61 % ± 0,38 | 0,00 % ± 0,80 | −1,59 % ± 1,11 |

Realisiert liegt ein Kauf nach 21 Tagen nur in 54 % der Fälle vorn (Häufung über 126 Tage 54 %) – das Rauschen des Kurses
ist viel größer als der Informationsvorsprung. „Jede Kaufmeldung 63 Tage halten“ bringt grob +2,5 % Überrendite je Jahr
vor Spanne und Gebühren, bei großer Streuung: ein kleiner Vorteil für Leser der Meldungen, keine Gelddruckmaschine.
Verkäufe sind wie gewollt kaum ein Signal.

**Leerverkäufer-Studie** (`npcshort.js`). Im Schnitt `npcShortPerYear` = 3 Studien je Spieljahr im ganzen Markt (höchstens 2
offen, je Firma eine je Jahr, nicht in den letzten Tagen vor den Zahlen). Auswahl mit Gewicht 0,2 + Schwäche (Bonität,
Verschuldung, Glaubwürdigkeit des Vorstands, Umbau/Niedergang, Bewertung gegen inneren Wert und Branche);
Wahrheit bei Veröffentlichung per Hash mit 0,15 + Schwäche (15–85 %), verborgen. Sofort ein Abschlag von 6 % (0,8- bis
1,2-fach) als `s.fund.srLog` im inneren Wert – eingepreist bis zur Auflösung, sonst würde der Kurs ihn über die Rückkehr zum
inneren Wert von selbst abbauen (planbarer Gewinn). Zutreffend: die nächsten k = 1–2 Quartalsüberraschungen −5 bis −9 %
(`s.fund.tilt`, über `drawQuarter`, also auch über Gewinnwarnungen), danach mit 40 % ein Vorstandswechsel. Unzutreffend:
nichts davon. Aufgelöst wird nach k Berichten – k ist für wahre und falsche Studien gleich verteilt, der Zeitpunkt verrät
nichts. Dazu Stellungnahme der Firma (Ad-hoc, mit Analystenreaktion, Grundton −2 %) und Trefferquote je Haus.

Messung: im Backtest 13 Studien in 5 × 315 Tagen (≈ 2 je Seed und Jahr bei der Vorgabe 3, weil Firmen kurz vor den Zahlen
und mit offener Studie ausscheiden), mittlere Wahrscheinlichkeit 0,49, 7 zutreffend; 4 bestätigt, 5 widerlegt, 4 noch offen,
2 Vorstandswechsel. Gezieltes Experiment (10 Studien gleichzeitig gegen 14–24 Kontrollwerte, 2 Seeds, je einmal alle
falsch und alle wahr, sonst gleiche Werte und Tage): am Tag der Studie −3 bis −8 % gegenüber der Kontrolle; zwei Tage ab
dem Auflösungstag widerlegt +9,2 % / +12,1 %, bestätigt +1,6 % / +0,9 %. Der Unterschied (7,6 bzw. 11,2 Prozentpunkte) ist
die Schieflage; der Wegfall des Abschlags (+6 %) wirkt in beiden Fällen, der Rest ist das gemeinsame Quartal (alle zehn
Werte berichten im selben Quartal). Wer nach einer Studie kauft, gewinnt im Mittel nur etwa (1 − p) · 6 % − p · 4 % ≈ 1 %
– mit hoher Streuung; Leerverkaufen nach der Studie ebenso wenig. Die Trefferquote des Hauses und die sichtbaren
Schwächen der Firma helfen beim Einschätzen, entscheiden aber nichts.

**Messung im Spiel.** `soak.mjs --days 20 --seed 7`: alle Invarianten erfüllt; `smoke.mjs`: in Ordnung.
`balance-years.mjs --years 2 --seeds 4 --jobs 4` mit allen drei Bausteinen (Vergleich: Abschnitt 46, „nachher“):

| Kennzahl | Abschnitt 46 | jetzt |
|---|---|---|
| WIBO-10 Jahresrendite Ø / Median | +7,0 % / +10,6 % | +11,3 % / +10,1 % |
| WIBO-10 Spanne der Jahre | −6,0 … +17,5 % | −3,0 … +30,5 % |
| Index-Vola (×√252) | 17,3 % | 16,9 % |
| Aktien w10 / mid / small Median | +0,1 / −7,1 / −2,6 % | +7,2 / +2,1 / +8,2 % |
| Einzelaktien-Vola Median | 36–37 % | 35–37 % |
| Tagesbewegung p99 | 7,4 % | 7,3 % |
| Rating-Note Ø Jahresende (Spanne der Läufe) | 7,92–8,39 | 7,82–8,26 |
| Rating hoch / runter je Jahr | 6,3 / 10,6 | 8,5 / 10,3 |
| Firmenausfälle (Insolvenz) je Jahr | – | 0,1 (0–1); Rückzug wegen Insolvenz 0 |
| NPC-Vorstandswechsel je Jahr | – | 9,4 (2–17) |

Index und Ratings liegen im Rauschen der bisherigen Läufe; die Abschläge der Studien (zwei bis drei Werte im Jahr, je
rund 6 % bis zur Auflösung) und die gedeckelten Anstöße der Insidergeschäfte (höchstens ±1 % je Firma und Quartal,
vorübergehend) sind für den Gesamtmarkt zu klein, um sichtbar zu werden.

**Tests:** `npcdesk.test.js` (Spielerfrage: Länge, Links, Beleidigung, echte Namen, Personen, Thema, nur Aktionäre,
Mindestanteil, Schalter; Konferenz: zwei Analystenfragen und die Spielerfrage, keine Kurswirkung, Meldung verlinkt, keine
Spieler-ID öffentlich, Vorlage gegen die eigene Prüfung, Ablehnung fremder Zahlen, Tagesgrenze; jede Zahl der Vorlagen aus
den Fakten; Modellweg mit Attrappe; Dealings: Sperre, Mindestgröße, Häufungen, Trefferquote, Käufe besser als Verkäufe,
verborgene Felder, Deckel des Kursanstoßes, Schalter; Studie: Abschlag bis zur Auflösung, Stellungnahme, verborgene
Wahrheit, Auflösung nach k Quartalen, Trefferquote, Schieflage in der Quartalsüberraschung, Auswahl über `newDay`;
Speichern und Laden, Porträt, Diagnose).

## 52. Steckbrief, Wochenzeitung, Widgets (2026-12-09)

Alles in diesem Abschnitt liest nur – kein Kurs, keine Wahrscheinlichkeit und kein Ertrag ändert sich. Ziel: die Firmen-
geschichten der Computerfirmen (Abschnitte 42 bis 47) dort zeigen, wo gehandelt wird, statt nur im Porträt.

**Firmen-Steckbrief** (`src/steckbrief.js`, Schalter `factCards`): eine Karte je Computerfirma mit Phase, Strategie (mit
„unsicher“, solange ein Wechsel offen ist), Vorstandsvorsitz (Amtszeit in Jahren, letzte Zeugnisnote, Glaubwürdigkeit),
Umbau-Stufe (1–4: angekündigt, Sonderaufwand, erste Wirkung, Ergebnis), aktivistischem Großaktionär (Anteil, Forderung),
Jahresprognose (Spanne, Stand, letzte Änderung mit Richtung) und den nächsten drei Terminen (Quartalszahlen, Hauptversammlung,
Produkttermin, Investorentag). Kosten: eine Karte liest nur vorhandene Zustände – 40 Karten (Obergrenze je Abruf) in rund
2 ms. Der Client fragt gebündelt und hält die Karten je Handelstag; eine volle Watchlist kostet damit einen Abruf am Tag.
Spielerfirmen bekommen keine Karte (ihre Lage steht in der öffentlichen Firmenansicht).

**Firmen der Woche** (`src/firmweek.js`, `pressPaperFirmen`, sonntags `pressPaperFirmenAt` 11:00; im Turbo keine Ausgabe):
Ereignisse der Handelswoche mit Gewicht – Wende und Übernahme 4, Übernahmeangebot 3,8, Aktivist 3 bis 3,2, Vorstandswechsel 3,
Umbau-Ergebnis 3, Abstieg 2,5, Prognoseänderung 2, Umbau-Zwischenstufe 1,8, Produkttermin 1,5, Phase 1,2. Je Firma zählt das
stärkste Ereignis voll, jedes weitere mit 35 %; eine Fortsetzung aus der Vorwoche bekommt +0,6, damit Geschichten nicht nach
einer Woche abreißen, eine große neue Geschichte eine alte aber verdrängt. Höchstens 6 Geschichten, je Firma eine. Fäden
werden 6 Wochen ohne Ereignis behalten; Geschichten der Vorwoche ohne neue Ereignisse erscheinen (höchstens 4) unter „Was
wurde aus …?“. Zeugnisse: beste und schwächste Note, wenn in der Woche welche erschienen sind. Texte: Vorlage sofort; das
Sprachmodell (Zweck wie die übrigen Ausgaben) ersetzt Aufmacher, Geschichten und Kommentar nur nach derselben Prüfung –
jede Zahl aus den Fakten, nur die Firmen der Ausgabe.

**Widgets**: „Heute kompakt“ (App-Ansicht `#kompakt`, erste Verknüpfung im PWA-Manifest) und die Infomonitor-Seite `heute`
zeigen die nächsten 3 Termine eigener Werte (Depot und Watchlist als Marke, nach Zeit sortiert) und die jüngsten 6 bzw. 8
Ereignisse. Die E-Ink-Seite trägt keine Countdowns (Tag statt „in 3 h“), damit das Bild nur bei neuen Terminen oder
Ereignissen neu gezeichnet wird; Takt „mittel“ (höchstens alle 15 Minuten). Taby bekommt Watchlist-Ereignisse nur, wenn der
Weg „Taby“ in der Kategorie „Watchlist & Depot“ gewählt ist (Vorgabe aus) – die Kategorie ist ohnehin auf wenige Hinweise
am Tag gedrosselt (Abschnitt 47).

Tests: `steckbrief.test.js` (Karten, Obergrenze, Spielerfirmen ohne Karte, Schalter, Termine, Heute kompakt, Aktionen über
REST, Manifest), `firmweek.test.js` (Zeitfenster, Fortsetzung über zwei Wochen, „Was wurde aus …?“, Ausgabe in der Zeitung,
Abo-Schlüssel, Mail), `einkmore.test.js` (Ereignisse unter den Terminen; die frühere Seite „Heute“ ist in „Termine“ aufgegangen).

## 53. Bewertung außerhalb der Börsenzeit (2026-12-09)

**Anlass.** Im Abendhandel (Geld 272,90 / Brief 277,38, Schluss 270,42, Mitte 275,14) kaufte ein Spieler 90 Stück; der
Abschluss zum Brief wurde zum „letzten außerbörslichen Kurs“ 277,10 (+2,47 %). Der Depotwert rechnete bisher mit
`s.last` (`game.priceOf`), also wurde die **ganze** Position zum Brief bewertet. Ein Kauf von einem Stück zum Brief hob
so Depotwert, Rangliste, Battle-Stand und Fonds-NAV um Spread × Bestand – ausnutzbar; im Tageschart sah der eigene
Kauf wie ein Kurssprung aus.

**Regel (offex.js `markPrice(g, s)`), zentral für `g.priceOf`:**

| Lage | Bewertungskurs |
| --- | --- |
| Börsenhandel (Auktionen, fortlaufend), kein Abendkurs | `s.last` |
| Krypto (`allDay`), eingestellte Werte | `s.last` |
| Abend-/Wochenendhandel (Market-Maker-Quote vorhanden) | Mitte der Quote (`mmMid(s)`, ungerundet; `eveningQuote(s).mid` und die Indikation zeigen sie aufs Kursraster gerundet) |
| Abendkurs gilt (`s.ah`), aber kein Market-Maker-Fenster (Nacht, Vorbörse, Eröffnungsauktion) | offizieller Schluss `s.close` |
| geschlossen ohne Abendkurs und ohne Quote | `s.last` (= Schluss) |
| Tagesabschluss (`g.markClose` in `game/day.js closeDay`) | offizieller Schluss |

Mit der Eröffnungsauktion (`ex.onOpen` löscht `s.ah`) wird der Auktionskurs zum Bewertungskurs – kein eigener Sprung
außer der normalen Eröffnungslücke. Beim Wechsel in den Abendhandel springt die Bewertung vom Schluss auf die Mitte
(gewollt: die Mitte ist die Indikation, die der Spieler sieht); nach dem Fenster zurück auf den Schluss.

**Verbraucher.** Über `g.priceOf` / `g.equity`: Depotwert und Ranglisten (`progress.refresh`, Tages-/Wochenrendite),
Battles (Battle-Depots), Clan-Fonds-NAV (`clubs.nav` → `g.equity`) und Fondsansicht, Fondsauflösung, Erfolge
(`periodic`, `closeDay`), Höchststand, Wochenrückblick, Saisonrückblick (`seasonreview`: offene Positionen zum
Bewertungskurs), Trade-Auswertung im Depot (`tradejournal`), Wochen- und Fondsbrief (`playerai`), Gründerbeteiligung
(`firm.#unitPrice` → `firmgov.cleanPrice(pf, s, markPrice)`), Spitzenausgleich bei Zusammenlegungen (`splits.apply`: Bruchteile zum Bewertungskurs, damit der Depotwert exakt gleich bleibt; im Handel und vorbörslich ohne Abendkurs wie bisher der letzte Kurs), Depotansicht (`views.portfolio`: `equity`, `value`,
`pnl`, Hinweis `mark`/`markKind`). Tagesabschluss, Depotverlauf (`eqHist`), Saisonende und Saisonschnappschuss rechnen
mit dem offiziellen Schluss (`g.markClose`).

**Margin bleibt vorsichtig.** `g.margin` rechnet mit `marginPrice` je Richtung: Long zum kleineren, Short zum größeren
von Bewertungskurs und `s.last` – nie laxer als vorher. Die Margin-Prüfung selbst läuft nur im fortlaufenden Handel,
dort sind beide gleich. Kaufkraft und Leerverkaufsspielraum im Abendhandel können dadurch etwas kleiner sein.

**Unverändert.** `s.last` bleibt der angezeigte gehandelte Kurs (Kursliste, Kopf, Chart), Index und Indizes rechnen mit
`exLast` (Schluss statt Abendkurs), Stops/Knock-outs/Kursalarme greifen erst zur Eröffnung (Abschnitt 23). Latente
Steuer und Meldeschwellen-Werte rechnen weiter mit dem letzten Kurs (nur Information bzw. Schwellen).

**Chart und Anzeige.** Abendabschlüsse merken die Mitte an der Kerze (`m`, nur außerbörsliche Kerzen mit Abschluss –
kleine Nutzlast). Der Tageschart zieht über den golden hinterlegten Bereich eine gestrichelte Linie „Mitte“ (Kerzen-`m`,
am rechten Ende die aktuelle Mitte), eigene Abschlüsse dort tragen „dein Kauf“/„dein Verkauf“ (auch wenn „Meine
Trades“ aus ist). Legende: „Letzter Abendkurs = letzter Abschluss mit dem Market Maker; bewertet wird dein Depot abends
mit der Mitte“. Kursliste, Kopf und Depot nennen die Indikation im Abend-/Wochenendhandel „Mitte“; das Depot zeigt bei
Abweichung „abends bewertet mit Mitte 275,14 €“ (bzw. „bewertet mit Schluss …“ nach dem Fenster).

**Beispiel.** 300 Stück, Mitte 275,14, Brief 277,38: Kauf von 1 Stück zum Brief. Vorher: Depotwert +300 × (277,38 −
270,42) ≈ +2.088 € (Bewertung zum Abschluss). Jetzt: Depotwert −(277,38 − 275,14) − Gebühr ≈ −3,3 €; die Rangliste
ändert sich nicht.

Tests: `offexmark.test.js` (Ein-Stück-Kauf zum Brief: Depotwert sinkt um halben Spread und Gebühr, Ranglistenplätze
bleiben, Depotansicht = Rangliste, Margin nie günstiger, nach dem Fenster Schlusskurs, ab Eröffnung Börsenkurs;
Tagesabschluss im Depotverlauf zum Schluss; Krypto zum letzten Kurs).

## 54. Kursdrift nach Quartalszahlen (2026-12-10)

Frage (offener Befund aus Abschnitt 49): Nach Quartalszahlen einer Computerfirma fiel der Kurs gegen den gleichgewichteten
Durchschnitt aller Computerfirmen im Mittel 0,8 % am Folgetag und 1,2 % nach 5 Handelstagen – gleich, ob die Zahlen gut
oder schlecht waren. Erwartet: im Mittel keine Drift, die Richtung der Überraschung soll weiter wirken.

**Methode.** Neues Skript `node scripts/zahlendrift.mjs --days 320 --seeds 8 --jobs 4 [--comp] [--json out.json]` (im
Ordner server; gespeicherte Läufe mit `--load out.json` auswerten). Einstellungen wie das Anleger-Turnier (Zeitraffer-Uhr
60 s je Handelstag, Echtzeit-Kalender, Standardwerte des Servers), ohne Anleger-Bots. Je Handelstag und Computerfirma:
Kurs kurz nach der Eröffnung und zum Schluss, innerer Wert, Dividende am Ex-Tag, Split-Faktor; mit `--comp` zusätzlich die
Zerlegung des inneren Werts (Konsens, KGV, eingelaufenes Wachstum, Buchwert-Anker, Gewinnserie, Bonität, Prognose-Reaktion,
Leerverkäufer-Studie, aufgelaufene Dividende). Gemessen wird die Überrendite gegen den gleichgewichteten Durchschnitt:
Tage −5..−1 vor dem Zahlentag (Vorlauf), Zahlentag bis Eröffnung und bis Schluss, danach +1/+2/+5/+10/+20 Handelstage ab
Schluss des Zahlentags; als Kursrendite, Gesamtrendite (mit Dividende), log. Rendite und innerer Wert. Aufgeteilt nach
Überraschung, Gewinnwarnung, gerissener Serie, Sonderaufwand, Ausblick, Jahresprognose (npcguide), Dividende, Phase,
Strategie, Analystenreaktion, Ton der Telefonkonferenz und Directors' Dealings in den 5 Tagen danach. 8 Seeds × 320
Handelstage, je Lauf rund 2 900 Zahlentermine.

**Ergebnis „alle Zahlentermine“** (Überrendite in %, ± Standardfehler; vorher = 0.122.2, nachher = mit der Änderung unten):

| Zeitraum | Kurs vorher | Kurs nachher | Gesamtrendite vorher | Gesamtrendite nachher | innerer Wert vorher | innerer Wert nachher |
|---|---|---|---|---|---|---|
| −5..−1 | −0,77 ± 0,09 | +0,04 ± 0,11 | −0,92 ± 0,09 | −0,10 ± 0,11 | −0,88 ± 0,07 | −0,12 ± 0,09 |
| Zahlentag (Schluss) | +1,80 ± 0,15 | +0,30 ± 0,14 | +1,70 ± 0,15 | +0,20 ± 0,14 | +1,68 ± 0,14 | +0,21 ± 0,13 |
| +1 | −0,82 ± 0,04 | −0,50 ± 0,04 | −0,21 ± 0,04 | +0,10 ± 0,04 | −0,19 ± 0,03 | +0,06 ± 0,03 |
| +5 | −1,00 ± 0,09 | −0,34 ± 0,09 | −0,71 ± 0,09 | −0,04 ± 0,09 | −0,62 ± 0,06 | −0,03 ± 0,06 |
| +20 | −1,05 ± 0,17 | −0,24 ± 0,17 | −0,78 ± 0,17 | +0,04 ± 0,16 | −0,77 ± 0,12 | −0,04 ± 0,11 |

Die Kursrendite am Folgetag enthält weiterhin den Dividendenabschlag (Ex-Tag = Zahlentag + 1, im Mittel 0,74 % des Kurses):
das ist keine Drift, die Aktionäre bekommen den Betrag gutgeschrieben. Maßgeblich ist die Gesamtrendite.

Nach der Überraschung (Gesamtrendite, Zahlentag / +5 Tage danach):

| Gruppe | vorher Zahlentag | vorher +5 | nachher Zahlentag | nachher +5 |
|---|---|---|---|---|
| Überraschung > +3 % | +7,5 % | −1,03 % | +5,9 % | −0,40 % |
| 0 bis +3 % | +1,3 % | −0,48 % | +0,1 % | +0,13 % |
| −3 bis 0 % | −2,2 % | −0,73 % | −3,0 % | +0,10 % |
| < −3 % | −5,9 % | −0,24 % | −7,1 % | +0,07 % |
| mit Gewinnwarnung | −3,7 % (Vorlauf −5,3 %) | −0,82 % | −0,5 % (Vorlauf −7,0 %) | +0,10 % |
| Jahresprognose angehoben | +7,2 % | −1,19 % | +5,7 % | −0,66 % |
| Jahresprognose gesenkt | −4,5 % | −0,23 % | −4,7 % | +0,24 % |

Die Reaktion auf die Richtung bleibt deutlich (gute Zahlen +5,9 %, schwache −7,1 %), sie ist jetzt symmetrisch um null statt
um +1,7 %. Analystenreaktion, Ton der Telefonkonferenz, Directors' Dealings, Phase und Strategie zeigen nach dem Zahlentag
keine eigene Drift (alle Gruppen innerhalb von etwa zwei Standardfehlern um null); die Telefonkonferenz bewegt den Kurs nicht.

**Ursache.** Nicht der Zahlentag selbst, sondern ein planbarer Sprung am Zahlentag zusammen mit der Berichtssaison:

1. *Planbarer Sprung.* Der Konsens war systematisch zu niedrig: Firmen übertreffen ihn im Mittel (`drawQuarter` in
   `fundamentals.js`: +0,5 % plus Konjunkturteil; im Lauf Ø Überraschung +1,6 %, 63 % positiv), der Ausblick greift 30 %
   davon auf, die Analysten rechnen mit der Rückkehr des Konjunkturteils (`CYC_REVERT`). Der innere Wert ließ zwischen den
   Zahlen über `growthAccrual` nur das Wachstum (`reportStep`, Abschnitt 18) einlaufen – der Rest kam als Sprung am Zahlentag,
   im Mittel +2 % (Zerlegung: Konsens +2,6 %, davon Wachstum ≈ 0,9 %). Der Wert wuchs also nicht gleichmäßig, sondern in
   Stufen.
2. *Berichtssaison.* Alle Firmen berichten innerhalb einer Woche (`nextEarningsDay = day + 2 + idx % 5`). In den Tagen vor
   und nach den eigenen Zahlen bekommt der Durchschnitt die Sprünge der übrigen Firmen, die eigene Aktie nicht – gegen den
   Markt sieht das wie eine Drift nach unten aus (vorher und nachher), egal wie die eigenen Zahlen ausfielen. Über das Quartal
   gleicht sich das aus; „vor den Zahlen kaufen, am Zahlentag verkaufen“ brachte aber planbar +1,7 %.
3. *Gewinnwarnung nur nach unten.* Ein deutlich verfehltes Quartal wird oft vorab gewarnt (bis drei Tage vorher), ein gutes
   nie. Ohne Warnung bis zum Vortag ist das gute Nachricht – der Wert preiste das nicht ein (Vorlauf −0,9 %, am Zahlentag
   die Erleichterung).
4. Messung: Die Kursrendite des Turniers enthielt den Dividendenabschlag am Folgetag (0,7 % der 0,8 %).

Geprüft und **nicht** ursächlich: Telefonkonferenz (keine Kurswirkung), Directors' Dealings nach der Handelssperre,
Analystenreaktion (nur Text), Strategieprüfung und Vorstandswechsel (selten, beide Richtungen), Volatilität am Zahlentag
(log. Rendite zeigt dieselbe Drift), asymmetrische Begrenzungen (keine gefunden), Prognose-Reaktion `gdLog` (im Mittel klein,
wirkt nur nach Änderungen, siehe unten).

**Änderung** (`fundamentals.js`, nur Computerfirmen, nur mit `growthAccrual` – im Testbetrieb also aus):

| Änderung | Wirkung |
|---|---|
| `expectedBeat` → `f.beat` (täglich in `dailyFundamentals`) | Erwartete log. Änderung des Konsens am nächsten Zahlentag über das Wachstum hinaus, nur aus öffentlichen Größen (Konjunktur, Inflation, Stimmung, Rezession, Konjunkturteil `f.cyc`; ohne die verborgene Schieflage einer Leerverkäufer-Studie): 1,3 × (0,5 % + Konjunkturteil) + Ausblick − Rückkehr des Konjunkturteils. Läuft wie das Wachstum über `growthAccrual` gleichmäßig ein (`exp(−(reportStep + beat) × Restanteil)`). Am Zahlentag wirkt nur noch die Abweichung davon |
| `preEarningsLog` → `f.wLog` (solange das Quartal feststeht) | Ohne Warnung nach k Prüftagen: Erwartung der Überraschung unter dieser Bedingung (Normalverteilung, Warnschwelle −4 %, 50 % je Tag), nach einer Warnung: Rest der Enttäuschung (Senkung nimmt im Mittel 1/1,19 der Abweichung vorweg). Fällt am Zahlentag weg |

Keine neue Einstellung: beides hängt an `growthAccrual` (Server an, Tests aus), Spielerfirmen ausgenommen (ihr Konsens
folgt der Prognose des Vorstands, firm.js). Die Zufallsfolge bleibt unverändert. Beim ersten Handelstag nach dem Update
verschiebt sich der innere Wert einmalig um −`beat` × Restanteil des Quartals (Firmen direkt nach ihren Zahlen bis etwa
−2 %, kurz vor den Zahlen kaum), danach läuft der Teil gleichmäßig ein.

**Was bleibt.** Nach Anhebungen der Jahresprognose fällt der Kurs weiter etwas (+5 Tage −0,7 %, +20 Tage −1,5 %), nach
Senkungen steigt er (+20 Tage +1,2 %): das ist der gewollte Abbau der vorübergehenden Prognose-Reaktion `gdLog`
(Halbwertszeit ein Drittel Quartal, Abschnitt 46). Am Zahlentag bleiben im Mittel +0,2 % ± 0,14 (nicht signifikant).
Die Ereignisstudie im Turnierskript (`npcturnier.mjs`) rechnet jetzt mit Gesamtrendite (Dividenden aufsummiert).

**Langlauf** (`node scripts/balance-years.mjs --years 2 --seeds 4 --jobs 4`, vorher 0.122.2 / nachher):

| Kennzahl | vorher | nachher |
|---|---|---|
| WIBO-10 je Spieljahr Ø / Median | +10,6 % / +7,2 % | +8,5 % / +9,7 % |
| Vola (×√252) / Tages-SD | 16,5 % / 1,04 % | 17,5 % / 1,10 % |
| WIBO-10 je Saison Ø / Median / SD | +2,2 % / +0,7 % / 7,3 | +1,3 % / +2,2 % / 7,0 |
| Zahlentag \|Δ\| (Lücke) | 3,58 % (3,09 %) | 3,62 % (3,00 %) |
| Änderung der Ø-Note je Jahr | −0,12 | −0,16 |
| Firmenausfälle je Spieljahr | 0,3 | 0,6 |

Unterschiede im Rahmen des Zufalls (8 Spieljahre; Spanne der Jahresrendite −25 … +35 %). Die langfristige Rendite ändert
sich nicht: dieselben Gewinnsprünge, nur gleichmäßig verteilt.

**Tests:** `zahlendrift.test.js` (eine Firma über 600 Quartale mit wechselnder Konjunktur: mittlerer Sprung des inneren
Werts am Zahlentag ≈ 0, vorher deutlich positiv; gute Zahlen > +2 %, schwache < −1 %; drei Tage davor kein Rückgang;
Vorzeichen von `expectedBeat` und `preEarningsLog`). Für das ganze Spiel: `scripts/zahlendrift.mjs` (Zeile „alle“,
Gesamtrendite +1..+20 innerhalb von ±2 Standardfehlern um null).

## 55. Abstimmungen im Clan-Fonds (2026-12-12)

Bisher entschied die Clanleitung allein über Mandat und Handel des Fonds; die Anleger konnten nur zurückgeben. Jetzt
stimmen die Anleger über die großen Entscheidungen ab (`clubs.js`, Ansicht im Clan-Fonds unter „Abstimmungen im
Clan-Fonds“, Hilfe `clanFondsAbstimmung`).

### 55.1 Arten

| Art | Antrag | Wirkung bei Annahme |
| --- | --- | --- |
| Mandat ändern | Clanleitung | neues Mandat (Prüfung neuer Käufe wie in 40.2) |
| Große Order | Fondsmanager (Clanleitung und benannte Manager) | Kauf oder Verkauf eines Werts bis X % des Fondsvermögens als Market-Order über den normalen Orderweg (Mandat, Kaufkraft, Leerverkaufsverbot gelten); außerhalb des fortlaufenden Handels wartet sie auf die nächste Auktion |
| Misstrauensvotum | Anleger mit mindestens `fundVoteMinStakePct` = 10 % der Anteile | vorgeschlagenes Mitglied wird Clanleitung und Fondsmanager, offene Fondsorders werden gestrichen |

Nicht umgesetzt: Abstimmung über Gebühren. Verwaltungs- und Erfolgsgebühr (`fundFeeRate`, `fundPerfFee`) sind
Spieleinstellungen für alle Fonds, keine Regel eines einzelnen Fonds. Auch der Zugriff (benannte Manager) bleibt bei der
Clanleitung – wer damit unzufrieden ist, hat das Misstrauensvotum.

### 55.2 Regeln

- **Stimmrecht und Gewicht**: alle, die beim Start Anteile halten (auch frühere Mitglieder), gewichtet nach Anteilen;
  gezählt wird höchstens, was jemand noch hält. Wer erst danach einzahlt, stimmt nicht mit – so lässt sich eine laufende
  Abstimmung nicht kaufen. Stimmen sind bis zur Entscheidung änderbar.
- **Quorum und Mehrheit**: `fundVoteQuorum` = 50 % der stimmberechtigten Anteile müssen abgestimmt haben; angenommen bei
  mehr Ja als Nein (Gleichstand = abgelehnt).
- **Laufzeit**: `fundVoteHours` = 24 Spielstunden (Zeitraffer: ein Handelstag). Vorzeitig entschieden, sobald das Ergebnis
  nicht mehr kippen kann (Ja schlägt Nein plus alle offenen Stimmen bei erreichtem Quorum, oder Ja plus offene Stimmen
  erreichen Nein nicht, oder das Quorum ist nicht mehr erreichbar). Ausgezählt im Takt (`clubs.tick`, alle 10 Takte).
- **Gegen Spam**: je Art eine offene Abstimmung; nach dem Ende `fundVoteCooldownH` = 12 Spielstunden Pause für diese Art.
- **Große Orders**: Fondsorders (alle Ordertypen, auch Abendhandel) über `fundVoteTradePct` = 20 % des Fondsvermögens
  lehnt die Börse ab, solange andere Anleger als der Ordernde Anteile halten: „Große Fondsorder: … starte im Clan-Fonds
  eine Abstimmung „Große Order““. Kleinere Orders und Fonds mit nur einem Anleger bleiben wie bisher. 0 schaltet die
  Sperre ab. Käufe desselben Werts am selben Handelstag zählen zusammen, offene Kauforders eingeschlossen (früher
  je Order: fünf Orders zu 19 % brachten 93 % des Fonds in einen Wert, ohne Abstimmung). Was die Anleger beschlossen
  haben, zählt nicht mit; Verkäufe zählen je Order, damit der Fonds aus einem fallenden Wert herauskommt.
- **Mandat**: Mit weiteren Anlegern ändert die Clanleitung das Mandat nur noch per Abstimmung (`fundMandate` lehnt ab).
- **Saisonende und Auflösung**: offene Abstimmungen werden abgebrochen, bevor der Fonds ausgezahlt wird.
- **Protokoll und Meldungen**: Start und Ergebnis stehen im Protokoll der Fondsregeln (`c.fundLog`) und im Server-Log
  (Kategorie `clan`); die Stimmberechtigten bekommen eine Meldung der Art `fund` (Kategorie „Clan & Fonds“). „Mein Tag“
  zeigt „Abstimmung im Clan-Fonds offen“, solange die eigene Stimme fehlt.

Warum so: Gewicht nach Anteilen entspricht dem Risiko, das jemand trägt. Hält die Clanleitung selbst die Mehrheit,
entscheidet sie praktisch allein – das ist gewollt und steht in der Hilfe. Das Quorum von 50 % verhindert, dass ein
kleiner Anleger in einem ruhigen Clan allein über eine große Order entscheidet.

**Tests:** `clanvotes.test.js` (Rechte je Art, eine offene Abstimmung je Art, Gewicht und Stimmänderung, vorzeitige
Annahme und Ablehnung, Ablauf mit und ohne Quorum, Gewicht nach Rückgabe, große Order gesperrt und per Abstimmung
ausgeführt, alleiniger Anleger ohne Sperre, Misstrauensvotum samt gestrichener Orders, Kandidat ausgetreten, „Mein Tag“,
Speicherung, Abbruch zum Saisonende). Browser: `scripts/smoke.mjs` startet im Clan-Block eine Abstimmung und prüft den
Abschnitt.

## 56. Lücken in der Bepreisung geschlossen (2026-12-13)

Anlass: Code-Prüfung der Börsenlogik (Befunde F1–F5, F6 teilweise, F10, F21). Abgeleitete Werte rechneten außerhalb der
Hauptsitzung mit stehenden Kursen, asynchrone Neubewertungen ließen ein Fenster mit veralteten Quotes, die dritte
Spielerstimme sprang die Erwartung, und der Barausgleich hing an einem einzelnen Auktionskurs. Kursprozess, Bewertung,
Zinsen und Zeitskalen bleiben unverändert (spätere Pakete).

### 56.1 Hebelprodukte im Abend- und Wochenendhandel (`derivatives.js spot`)

- Der Emittent bepreist im Abend-/Wochenendhandel an der **Mitte des Market Makers** im Basiswert (`offex.mmMid`, dieselbe
  Mitte wie Abendquote, Indikation und Depotbewertung), den WIBO-10 am Stand aus diesen Mitten. Im Börsenhandel und
  nachts bleibt es der letzte Kurs. Ansicht und Ticket nennen die Quelle (`spotSrc: 'evening'`, Kennzeichen „Mitte
  Abendquote“).
- **Knock-outs** je Handelsphase: Börsenhandel über die Umsätze (wie bisher), Abend-/Wochenendhandel an derselben Mitte
  (einzelne Abendabschlüsse zu Geld oder Brief zählen nicht), nachts ohne Handel erst mit dem Eröffnungskurs. Die
  Meldung nennt den Abendhandel (`derivKO.venue`).
- Schutzfrist nach eigenem Handel (`touch`): Referenz ist der Kurs, an dem der Emittent gerade bepreist.

Beleg (`evening_deriv.mjs`, Abendhandel, Meldung +3 % auf den fairen Wert von NVLT):

| | vorher | nachher |
| --- | --- | --- |
| Basiswert für den Schein | 139,64 (Schluss, bleibt) | 143,31 (= Indikation 143,31) |
| Call Brief | 1,559 → 1,559 | 1,475 → 1,809 (+23 %) |
| Turbo Long (Hebel ≈ 34) Brief | 0,412 → 0,412 | 0,361 → 0,776 |

Vorher ließ sich der Schein nach der Meldung zum alten Kurs kaufen und zur Eröffnung mit rund +80 % verkaufen.

### 56.2 ETF-iNAV und Clan-Fonds außerhalb der Börsenzeit

- `offex.fairPx(g, s)`: Kurs, zu dem ein Wert gerade handelbar wäre – Börsenhandel letzter Kurs, Abend-/Wochenendhandel
  Mitte des Market Makers, nachts/Vorbörse/Eröffnungsauktion vorbörsliche Indikation.
- **ETF:** `etfs.inav(s)` (Korb zu `fairPx`) ist außerhalb der Börsenzeit der innere Wert des ETF (`assets.value`); der faire
  Kurs folgt ihm jeden Takt (`economy.#etfInav`, Ursache „Indikativer NAV: Bestandteile außerbörslich neu bewertet“),
  Ticker mit `inav`. Beleg (`etf_eve.mjs`, +4 % auf alle Technologiewerte im Abendhandel): Brief ETECH vorher 49,435 →
  49,435, nachher 49,735 → 51,69 (+3,9 %).
- **Clan-Fonds:** Ein- und Auszahlung zum Ausgabe-/Rücknahmepreis `clubs.tradeNav` – nachts, in der Vorbörse und in der
  Eröffnungsauktion zu den Indikationen statt zu den Schlusskursen (kein Late Trading), sonst gleich dem NAV. Anteilswert,
  Rangliste und Depotwert bleiben bei `markPrice` (Abschnitt 53). Ansicht mit `tradeNav`, wenn abweichend.

### 56.3 Asynchrone Neubewertungen im Takt vor dem Handel der Market Maker

- Meldungen aus Feed, simulierten Meldungen und Admin kommen über `game.queueNews` und wirken am Taktanfang
  (`drainNews`, nach dem Phasenwechsel, vor `econ.step`/`ex.tick`); veröffentlicht werden sie erst dann. Meldungen aus dem
  Takt selbst (Zahlen, Zinsen, Firmen) laufen wie bisher sofort.
- `gov.tick`, `pol.tick` und `agm.tick` laufen vor `ex.tick`: Abstimmungsende, gebündelte Stimmenbewertung und
  HV-Beschlüsse verschieben den fairen Kurs, und die Market Maker quotieren im selben Takt neu (vorher einen Takt später).
- Zwischen zwei Takten gibt es damit keinen Zeitpunkt mehr, an dem eine Neubewertung sichtbar ist, die Quotes aber noch
  auf dem alten Stand stehen. Rest: Im fortlaufenden Handel rechnet der Schein weiter mit dem letzten Abschluss; die
  Market Maker und Bots handeln im selben Takt, ein Rest bleibt bis zum ersten Abschluss.

### 56.4 Politik: stetiges Gewicht, breitere Verteilung, gebündelt, Aufsicht

- Gewicht der Spielerstimmen `playerWeight · n/(n + ref)`, `ref = max(10, 30 % der aktiven Spieler)` – ohne Quorum-Stufe
  (`quorum` gilt nur noch für die Regierung, `government.js`). Streuung der Fraktionen `NPC_SD` 0,04 → 0,10 (vor der
  Abstimmung × 1,5), für Markterwartung und Ausgang gleich.
- Neubewertung nach Stimmen gebündelt im Takt, höchstens alle `polRepriceMin` = 15 Handelsminuten (zur verdeckten Phase
  einmal mit dem Stand davor); Ursache „Abstimmung: … (Zwischenstand der Spielerstimmen)“.
- Erwartung bei Grundhaltung 50 % nach 0…5 Ja-Stimmen (10 aktive Spieler): vorher 0,50 · 0,50 · 0,50 · **0,997** · … ,
  nachher 0,50 · 0,57 · 0,63 · 0,68 · 0,72 · 0,75. Mit 4–7 % Branchenwirkung bewegt eine Stimme die Branche um
  0,2–0,4 % statt 2–3 % auf einen Schlag.
- **Aufsicht „Handel vor der eigenen Stimme“** (`regulator.checkPreVote`, `prevote`): Ausführungen in Werten der
  betroffenen Branchen (|Wirkung| ≥ 2 %, auch Hebelprodukte auf diese Aktien) in den `polPreVoteMin` = 30 Handelsminuten
  vor der Stimme, die der Stimmrichtung nützen, zusammen ≥ 2.000 € Basiswert-Volumen: Die **Stimme ruht** (wird
  registriert, zählt nicht, bewegt die Erwartung nicht; bleibt für diese Vorlage ruhend), dazu Fall der Aufsicht
  (erstes Mal Verwarnung, danach Bußgeld nach `fineRate`) und Meldung „Deine Stimme ruht“. Der Abstimmungsdialog warnt
  vorher konkret (`parliament.preVote`). Wer gegen seine Position stimmt, fällt nicht auf. Warum „Stimme ruht“ statt
  Gewinnabschöpfung: Es nimmt dem Muster „kaufen, dann abstimmen“ den Ertrag an der Wurzel und ist für Spieler leicht
  zu verstehen.

### 56.5 Barausgleich der Optionsscheine zum Durchschnittskurs

- Referenzkurs am Fälligkeitstag: Mittel der Minutenkurse (VWAP je Zeitscheibe, Scheiben gleich gewichtet) der letzten
  `derivSettleMin` = 30 Handelsminuten des fortlaufenden Handels plus Schlussauktion; ohne Umsatz der Schlusskurs; WIBO-10
  aus den Durchschnittskursen der Indexwerte. Die Schlussauktion zählt als eine Scheibe von etwa 31 (Echtzeit), nicht mit
  ihrem ganzen Volumen.
- Schutz nach eigenem Handel: Wer den Basiswert im Abrechnungsfenster selbst gehandelt hat, bekommt den ungünstigeren von
  Referenzkurs und Kurs vor seinem Handel (Meldung erklärt es, `derivExpiry.guarded`).
- Beleg (`close_mark.mjs`: 250 k€ in der Schlussauktion verschieben den Schluss um +0,50 % NVLT bzw. +0,54 % WBTK;
  `settle_mark.mjs`, Turbo-Takt mit groben Zeitscheiben): Schluss +0,45 % gegenüber dem Mittel davor, Referenzkurs
  +0,15 % (2 Scheiben + Auktion); mit 8 Scheiben −0,50 % gegen +0,09 %.

### 56.6 Umsatzband ohne Spielerkennzeichen

- `tape[]` trägt kein `player` mehr (auch nicht aus alten Spielständen). Der Client markiert eigene Abschlüsse („Ich“)
  über die eigenen Ausführungen (`myTrades`).

Tests: `marktluecken.test.js` (iNAV und Ursache, Fonds-Rücknahme nachts, Meldung erst im Takt mit neuer MM-Quote,
stetiges Gewicht/Bündelung/Quote im selben Takt, Aufsicht vor der Stimme samt Hebelprodukt, Barausgleich und Schutz,
Umsatzband), `offex.test.js` (Abendbepreisung und Knock-out an der Mitte, nachts erst zur Eröffnung).

## 57. Geld und Kosten: Zinsen, Wertung nach Steuer, Sonderdividende, Kursimpuls (2026-12-13)

Anlass: Code- und Wirtschaftsprüfung (Befunde F6, F17, F18; Mathematik B10). Bargeld brachte keine Zinsen, die Rangliste
belohnte das Liegenlassen von Buchgewinnen, Sonderdividenden hoben die Ausschüttungsrendite auf 6–8 % p. a., und
Spieler konnten Kurse nur für Minuten bewegen. Kursprozess der Bots, Bewertung/Diskontierung und Zeitskalen bleiben
unverändert (eigene Pakete).

### 57.1 Zinsen auf dem Verrechnungskonto (`interest.js`)

- Guthabenzins wie Tagesgeld: max(0, Leitzins − `cashRateSpread` 0,75 Pp.) auf Bargeld **ohne** die als Sicherheit
  gebundenen Leerverkaufserlöse.
- Zinsgutschrift auf Leerverkaufserlöse („Rebate“): max(0, Leitzins − `shortRebateSpread` 0,25 Pp.) auf min(Short, Bargeld);
  die Leihgebühr (`lendRate`, ab 1 % p. a.) wird wie bisher getrennt belastet. Netto trägt ein leicht leihbarer
  Leerverkauf ≈ Leitzins − 1,25 Pp., ein knapper kostet.
- Sollzins Leitzins + `debitRateSpread` 4 Pp. auf ein negatives freies Guthaben (Zwangseindeckung, gestiegene Short-Kurse,
  Steuer, Gebühren) – bisher kostenlos.
- Abgrenzung je Takt nach Kalenderzeit (wie die Leihgebühr), Buchung alle `interestBookDays` = 5 Handelstage zum Schluss
  und zum Saisonende vor der Wertung. Spielgerecht statt monatlich: Eine Saison ist ein Quartal, eine Monatsgutschrift
  käme nur dreimal; wöchentlich sieht man die Wirkung.
- Steuer: `kind: 'interest'` ist Kapitalertrag (Topf „sonstige“, Abgeltungsteuer über `tax.js`); Sollzinsen
  (`debitInterest`) sind wie im echten Steuerrecht nicht abziehbar. Geldregeln in `invchecks.js` (Quelle bzw. Senke).
- Konten: Hauptdepots (auch Rivalen) und Clan-Fonds; Battle-Depots nicht (kurze Duelle mit eigenem Kapital).
- Anzeige: Depot-Karte „Zinsen“ (Ertrag und Sollzinsen der Saison, laufender Betrag p. a., Erklärung mit Leitzins und
  Grundlagen), Hinweis bei belasteten Sollzinsen; Diagnose „Hebel und Risiko“ → `zinsenSaison`.

| 100.000 € Bargeld, Leitzins 2,5 % | vorher | nachher |
| --- | --- | --- |
| Zins je Saison (91 Tage) | 0 € | ≈ 436 € (1,75 % p. a., +0,44 Pp. Saisonrendite) |
| Short 20.000 €, Leitzins 3 % | Leihgebühr 1 % | Leihgebühr 1 %, Rebate 2,75 % |
| Minus 10.000 €, Leitzins 3 % | 0 € | 700 € p. a. Sollzins |

Bargeld ist damit nicht mehr strikt schlechter als WIB2 (≈ 2,7 % Rendite), bleibt aber darunter.

### 57.2 Saisonwertung nach latenter Steuer (`tax.latent`, `game.rankEquity`, `progress.js`)

- `tax.latent(acc)`: Steuer bei Glattstellung zum Bewertungskurs (`priceOf`) mit Töpfen und Freibetrag der Saison, jetzt
  auch für Hebelprodukte (Geldkurs) und Clan-Fondsanteile (Anteilswert gegen Einstand); negativ = Erstattung.
- Saisonrangliste, Ligen, Clan-Rangliste (Mittel der Mitglieder), Saisonrückblick und Karriere (über `recap.returnPct`)
  sowie klassische Battles im Hauptdepot rechnen mit Depotwert − latenter Steuer. Der Schwankungsabzug bleibt aus den
  Tagesschlüssen vor Steuer (sonst sähe der Abzug am letzten Punkt wie ein Kurssturz aus); Rangliste „Tag“ und „Woche“
  bleiben beim Depotwert. Die latente Steuer anderer Spieler wird nicht ausgeliefert.
- Unverändert: Battle-Depots und Clan-Fonds (steuerfrei, latent = 0), Saisons ohne Steuer, Saisonziele, Erfolge.
- Titel „Gegen den Strom“ im Rückblick nur noch mit Handel (Guthabenzins allein reicht nicht).

| Beispiel: 100.000 €, Aktie +30 % (Buchgewinn 30.000 €) | vorher | nachher |
| --- | --- | --- |
| Halterin (verkauft nicht) | +30,00 % | +22,35 % |
| Realisierer (Steuer 7.648,75 € gezahlt) | +22,35 % | +22,35 % |

### 57.3 Hauptversammlung: Sonderdividende selten und klein, innerer Wert sinkt mit (`agm.js`, `fundamentals.js`)

- Die Hauptversammlung bleibt **einmal je Saison** (eine HV je Spieljahr hieße: jede Aktie nur jede vierte Saison). Die
  Sonderdividende steht dafür nur mit Wahrscheinlichkeit `agmSpecialDivPerYear` (1) × Saisonlänge in Jahren auf der
  Tagesordnung (Echtzeit 91/365 ≈ 0,25), Betrag 0,5–1,5 % statt 1–3 % des Kurses. Die reguläre Dividende läuft weiter
  quartalsweise über den inneren Wert.
- Ex-Tag: Neben Kurs, Stopps und fairem Kurs (`exDividend`) sinkt der innere Wert um den Betrag (`s.fund.payLog`, nur der
  Teil, den der Buchwert-Anker nicht schon abbildet). Vorher zog der Preisprozess den Kurs zum alten inneren Wert zurück –
  eine Gratisrendite in Höhe der Dividende.
- Tagesordnungen mit nur einem Punkt bekommen den Routinepunkt „Wahl des Abschlussprüfers“ (ohne Kurswirkung).

Messung (Zeitraffer wie Mathematik-Bericht: Echtzeit-Presets, Handelstag 60 s, Saison 65 Tage, 252 Handelstage, ohne
Meldungen, Seeds 1 und 2; Skript im Arbeitsordner, Ausschüttung je Aktie / mittlerer Kurs):

| | vorher (Seed 1 / 2) | nachher (Seed 1 / 2) | real |
| --- | --- | --- | --- |
| Ausschüttungsrendite gesamt, Median | 7,33 % / 8,17 % | 3,45 % / 3,59 % | 2–4 % |
| davon regulär, Median | 2,79 % / 3,04 % | 2,76 % / 3,01 % | |
| Sonderdividende, Mittel je Aktie | 3,89 % / 4,45 % p. a. | 0,82 % / 0,78 % p. a. | selten |
| Sonderdividenden je Aktie und Jahr | 2,31 / 2,54 | 0,79 / 0,76 | |
| mittlere Höhe | 1,71 % | 1,03 % | |
| Änderung ln(fair/fv) am Ex-Tag je Dividende | −0,49 / −0,50 | +0,49 / +0,46 | 0 |

Die letzte Zeile enthält im selben Takt die Kursreaktion auf die übrigen HV-Beschlüsse (Überraschung gegenüber der
Erwartung, im Mittel positiv); der Unterschied vorher/nachher ist ≈ 1,0 × Dividende: Der Abstand zum inneren Wert, den
der Preisprozess vorher als Gratisrendite zurückholte, entsteht nicht mehr.

### 57.4 Dauerhafter Kursimpuls großer Spieleraufträge (`exchange.js #permImpact`)

- Aggressor-Ausführungen von Spielern (Haupt-, Battle-Depot, Clan-Fonds) teilen den Impuls: (1 − φ) wie bisher in den
  abklingenden Impuls `s.imp` (Halbwertszeit unverändert), dazu eine **dauerhafte** Verschiebung des fairen Kurses um
  P(Q_neu) − P(Q_vorher), P(Q) = φ · `impactPerDepth` · min(x, √x), x = |Q| / Markttiefe, φ = `impactPermShare` 0,4.
- Q ist der ganze Auftrag einer Person in einem Wert (Summe der Ausführungen, Abklingen `impactMetaHalfLifeDays` 0,5
  Handelstage): Stückeln spart nichts, sofortiges Zurückhandeln hebt die Verschiebung auf (kein Gratisgewinn, nur
  Spanne, Gebühren und abklingender Impuls kosten). Bis zur Markttiefe kostet ein Auftrag damit genau so viel wie früher,
  darüber wächst der dauerhafte Teil nur mit der Wurzel.
- Grenzen: `impactPermMax` 2 % je Auftrag, `impactPermDayCap` 3 % je Wert und Handelstag (alle Spieler zusammen). Der
  verschobene faire Kurs läuft wie jede Neubewertung mit `pullHalfLifeDays` zum inneren Wert zurück – Spieler bewegen
  Kurse für Tage bis Wochen, nicht für immer.
- Sichtbar: Ursache „Orderfluss: große Aufträge (dauerhafter Teil des Kursimpulses)“ in „Warum bewegt sich der Kurs?“,
  Hinweis `impact` an den Auftraggeber (ab 0,05 %). Bot-Impuls unverändert (rein temporär). Solange der eigene Auftrag
  nachwirkt, bleibt die Schutzfrist der Hebelprodukte aktiv (`ex.metaActive`, Referenz = Kurs vor dem eigenen Handel).

Rechnung mit den Standardwerten (Nebenwerte mit `smallCapImpact` 0,5):

| Auftrag | vorher: Impuls (klingt in ~2,5 min ab) / dauerhaft | nachher: abklingend / dauerhaft |
| --- | --- | --- |
| 100.000 € NVLT (Tiefe 1,2 Mio. €) | 0,08 % / 0 | 0,05 % / 0,03 % |
| 1 Mio. € NVLT | 0,84 % / 0 | 0,50 % / 0,33 % |
| 1 Mio. € VOLT (Tiefe 0,96 Mio. €) | 1,04 % / 0 | 0,62 % / 0,41 % |
| 1 Mio. € Nebenwert (Tiefe 0,1 Mio. €) | 7,07 % / 0 | 4,24 % / 0,89 % |

Ziel aus der Code-Prüfung „1 Mio. € in einer Blue Chip ≈ 0,3–0,5 % dauerhaft“ ist erreicht. Rest: Mehrere Konten, die
sich absprechen (einer drückt, der andere verkauft), gewinnen höchstens den dauerhaften Teil auf ihren Bestand; dafür
gelten Mehrfachkonten-Erkennung und Aufsicht wie bisher. Der Merkzettel der Aufträge liegt nur im Speicher (Neustart
setzt ihn zurück).

## 58. Rohstoffe, Devisen und Anleihen: Kursmodell (2026-12-13)

**Befund (Gold, Tageskerzen, ein Monat):** +27 % in einem Monat bei angezeigten 26 % Volatilität, über Nacht ein Sprung
von rund 800 auf über 900, in der letzten Woche jeden Tag eine Lücke nach oben und danach Fallen im Tagesverlauf – rote
Kerzen in einem Aufwärtstrend. Dazu ein Umsatzbalken nahe null.

**Ursachen**

1. *Meldungen waren Preisdruck statt Information.* `newsImpact` (Hilfsfunktion `inst`) verschob bei Rohstoffen, Devisen
   und Anleihen nur den fairen Kurs, der innere Wert blieb. Die Rückkehr zum inneren Wert (`pullDays` 0,3–3 Handelstage)
   holte jeden Sprung zurück – aber nur im Handel. Meldungen der Nacht wurden damit zur Eröffnungslücke, die der Tag
   wieder abgab. Eine Flut gleichgerichteter Meldungen (Goldhausse in den Feeds) schob den Kurs jede Nacht neu nach oben,
   jede Meldung hob zusätzlich `hDay` und damit die angezeigte Volatilität. Nachgestellt mit dem ganzen Spiel (60 Tage,
   je Stunde eine Gold-Meldung): Gold 26 % Vol, Lücke im Median 2,9 %, 82 % rote Kerzen an Plustagen, Korrelation
   Lücke→Tagesverlauf −0,41 – genau das Bild des Befunds.
2. *Neue Daten der handelsfreien Zeit liefen als Tagestrend nach.* Was sich nachts am inneren Wert ändert, ohne dass
   `revalue` läuft (Risikoaufschlag des Haushalts, Börsenstimmung, Energielage), kam erst am nächsten Tag über die
   Rückkehr zum Wert in den Kurs. Der Risikoaufschlag wirkte zudem stark (Gold 0,1, Dollar 0,05 je Prozentpunkt): Beim
   Neuaufsetzen der Börse stieg er in der Vorgeschichte an einem Wochenende von 0 auf 1,6 Punkte – Gold +16 % allein
   darüber. Das ist der wahrscheinliche Weg zum Sprung von 800 auf über 900.
3. *Lagerabschlag des Market Makers.* Der Market Maker quotiert um `mmMid` mit einem Abschlag für seinen Bestand
   (`mmInv`/20 000, höchstens ±0,4 %). Der Bestand baut sich nie ab und steht deshalb meist am Anschlag; die
   Eröffnungstaxe ohne Kreuzung (`exchange.uncross`) kannte den Abschlag nicht. Folge: Schluss rund 0,4 % neben dem
   fairen Kurs, Eröffnung wieder darauf – jeden Tag eine Lücke von 0,4 % in derselben Richtung, die der Handel zurückgab.
   Bei Anleihen (Tagesbewegung 0,1–0,4 %) beherrschte das die Kerzen: WIB2 Korrelation −0,82, WIB10 83 % rote Kerzen an
   Plustagen.
4. *Umsatzbalken nahe null:* in keiner Simulation. Wahrscheinlich ein verkürzter Handelstag: Die Vorgeschichte („Börse
   neu aufsetzen“, eingebaut am 04.12.) endet gestern, beim Übernehmen am späten Nachmittag hatte der laufende Tag nur
   noch Restumsatz. Ebenso nach einem Neustart oder einer Pause mitten am Tag. Kein Speicherfehler (`s.volume` wird
   mitgespeichert).

**Zielwerte** (annualisierte Vol aus Tagesrenditen, normale Nachrichtenlage):

| Klasse | Vol p. a. | Lücke (Median) | Sprünge |
|---|---|---|---|
| Gold | 12–18 % | < 0,5 % | Meldungen höchstens 2 %/Tag, 6 % insgesamt |
| Weizen | 20–30 % | < 0,8 % | Wetter, Ernte, Ausfuhrstopp (wheat.js) dürfen größer sein |
| US-Dollar | 6–10 % | < 0,3 % | Meldungen höchstens 1 %/Tag, 3 % insgesamt |
| Öl | 25–40 % | < 1 % | Kartellentscheid 4–10 % (vorher 8–22 %) |
| Gas | 50–75 % (Modell vol 0,6) | – | Speicher, Lieferstopps (energy.js) |
| Anleihen | WIB2 1–4 %, WIB10 3–8 % | < 0,2 % | Zinsentscheid über die Zinskurve |
| WiboCoin | bleibt hoch (70–110 %) | – | unverändert |

**Änderungen**

- `assets.js`: Meldungen verschieben bei Rohstoffen, Devisen und Anleihen (`NEWS_KINDS`) den inneren Wert
  (`asset.news`, log.; `value()` = Grundwert · e^news). Die Wirkung klingt mit `NEWS_HL_DAYS` = 10 Handelstagen ab
  (Echtzeit: als Kalenderzeit, rund 14,5 Tage; fairer Kurs und innerer Wert wandern gemeinsam, auch nachts). Je Wert
  höchstens `newsDay` je Tag und Richtung (gleitender Saldo, Halbwertszeit ein Kalendertag) und `newsCap` insgesamt;
  Gegenbewegungen sind frei (`newsRoom`, `addNews`, `decayNews`). Werte: Öl 5 %/12 %, Gas 6 %/15 %, Gold 2 %/6 %,
  Weizen 3 %/8 %, Dollar 1 %/3 %, WIB2 0,4 %/1 %, WIB10 1,2 %/3 %, übrige Anleihen 1 %/3 %. Die Begrenzung durch
  `#closedNews` (Nacht ±3 %, Lücke ±6 %) und das Themenbudget gelten weiter davor.
- `assets.js`: Koeffizienten Gold Stimmung −0,05 → −0,03, Risikoaufschlag 0,1 → 0,04; Dollar Risikoaufschlag
  0,05 → 0,02; Öl Stimmung 0,06 → 0,04. Ölkartell 4–10 % statt 8–22 %.
- `economy.js` (`#trackFv`): Bei geschlossener Börse folgt der faire Kurs von Rohstoffen und Devisen Änderungen des
  inneren Werts sofort (Ursache im Kursverlauf: „Rohstoffe & Devisen: Marktlage (Börse geschlossen)“). Bezug `fvRef`
  wird nicht gespeichert – nach einem Neustart beginnt die Verfolgung ohne Sprung.
- `bots.js` (`mmSkew`) und `exchange.uncross`: Lagerabschlag bei Rohstoffen, Devisen und Anleihen höchstens
  0,4 % · vol/0,3 (Gold 0,21 %, Dollar 0,11 %, WIB2 0,04 %, WIB10 0,09 %, Öl 0,4 %); die Eröffnungstaxe enthält ihn
  wie der Handel. Aktien unverändert.
- `game/day.js` (`barVolume`, `sessionShare`): Der Tagesbalken rechnet den Umsatz eines verkürzten Handelstags (Anteil
  des regulären Handels ab `market.openedAt` unter 90 %) auf einen vollen Tag hoch, höchstens 20-fach – wie die
  Vorgeschichte bei groben Tagen. `s.volume` selbst (Umsatzanzeige des Tages) bleibt der echte Umsatz.

Spielstände: keine Migration. `asset.news` fehlt in alten Ständen und ist dann 0; `fvRef` und `market.session`
entstehen beim ersten Takt bzw. Handelstag. Hebelprodukte, Turbos und Leerverkauf rechnen weiter mit dem gehandelten
Kurs; durch kleinere Lücken lösen Knock-outs seltener zur Eröffnung aus. Battles werten Depots wie bisher mit dem gehandelten Kurs (Auswahl-Battles nur mit
Aktien); Indizes sind nicht betroffen (nur Aktien). Der Spread des Market Makers hängt weiter an `volNow` und wird bei ruhigerem Gold
und Dollar leicht enger.

**Messung** (`scripts/rohstoffvol.mjs`, ganzes Spiel im Echtzeit-Kalender, Takt 6 s / 30 s, Serverwerte, Seed 1,
60 Kalendertage; „Goldhausse“: zusätzlich je Stunde eine echte Gold-Meldung, alle zwei Stunden eine Dollar-Meldung):

| Wert | Vol vorher → nachher | Lücke Median vorher → nachher | rot an Plustagen | Korr. Lücke→Tag |
|---|---|---|---|---|
| Gold | 13,0 % → 16,9 % | 0,50 % → 0,30 % | 60 % → 20 % | −0,07 → −0,01 |
| Weizen | 19,4 % → 20,2 % | 0,33 % → 0,26 % | 33 % → 12 % | 0,04 → 0,10 |
| Dollar | 8,6 % → 5,8 % | 0,34 % → 0,14 % | 50 % → 11 % | −0,06 → −0,05 |
| Öl | 36,5 % → 30,4 % | 0,74 % → 0,35 % | 14 % → 16 % | −0,05 → −0,04 |
| Gas | 61,2 % → 71,1 % | 1,15 % → 1,05 % | 40 % → 11 % | −0,05 → −0,13 |
| WIB2 | 3,8 % → 2,5 % | 0,36 % → 0,06 % | 45 % → 25 % | −0,82 → 0,16 |
| WIB10 | 5,8 % → 4,3 % | 0,33 % → 0,11 % | 83 % → 22 % | −0,41 → −0,20 |
| WiboCoin | 83 % → 112 % | – | – | – (unverändert; andere Zufallsfolge) |

Goldhausse (gleicher Seed):

| Wert | Vol vorher → nachher | Lücke Median vorher → nachher | rot an Plustagen | Korr. Lücke→Tag | max 21 Tage |
|---|---|---|---|---|---|
| Gold | 26,4 % → 16,4 % | 2,90 % → 0,50 % | 82 % → 30 % | −0,41 → −0,19 | 11,0 % → 6,3 % |
| Dollar | 12,8 % → 7,2 % | 0,35 % → 0,17 % | 54 % → 10 % | −0,25 → −0,29 | 5,4 % → 3,2 % |
| Weizen | 29,4 % → 20,5 % | 0,36 % → 0,33 % | 35 % → 30 % | −0,14 → −0,01 | 12,3 % → 10,7 % |
| Öl | 36,7 % → 34,4 % | 0,73 % → 0,70 % | 5 % → 11 % | 0,05 → −0,04 | 22,1 % → 19,0 % |
| WIB2 / WIB10 | 2,7 / 4,6 % → 2,7 / 5,6 % | 0,37 / 0,41 % → 0,08 / 0,12 % | 0 / 0 % → 30 / 13 % | – | – |

Ein Lauf je Fall ist eine Stichprobe (Gas und WiboCoin schwanken zwischen Seeds um ±15 Prozentpunkte); der Test prüft
deshalb Bänder über zwei Seeds.

**Werkzeug und Test:** `node scripts/rohstoffvol.mjs --days 60 --seed 1 --set '{"tickMs":6000,"tickClosedMs":30000}'`
(`--news gold:0.7:60` für eine Meldungsflut, `--bars <datei>` für die Tagesbalken, `--json`).
`rohstoffkurse.test.js` (rund 10 s) lässt nur das Kursmodell laufen: Vol-Bänder je Klasse, Lückengröße und Korrelation
Lücke→Tag über 2 × 50 Tage, Goldhausse (30 Tage, stündliche Meldung: Vol < 24 %, Lücke < 0,8 %, höchstens 14 % in
21 Tagen, weniger als 70 % rote Kerzen an Plustagen; der alte Stand fällt hier durch) und die Hochrechnung des Umsatzes.

**Offen:** Der Lagerbestand des Market Makers baut sich bei keinem Wert ab; bei Aktien bleibt der feste Abschlag von
0,4 % samt Lücke zur Taxe bestehen. Die Vorgeschichte (prehistory.js) wurde nicht neu vermessen.

## 59. Bewertung und Konjunktur: Wachstums-KGV, Rezession, Diskontsatz, Zinspfad, dauerhafte Ereignisse (2026-12-13)

Anlass: Wirtschafts- und Mathematikprüfung. Wachstumswerte stiegen planbar um bis zu 19 % im Jahr, eine Rezession traf
Versorger härter als Autobauer, der Zinsschritt bewegte Aktien sechsmal so stark wie die zehnjährige Anleihe, jede sechste
Zinsentscheidung überraschte um mehr als 10 Bp., der Start lief in einen planbaren Anhebungszyklus, und Ereignisse liefen
vollständig zum inneren Wert zurück. Rauschen, Faktormodell, Makro-Tempo, Wahlrhythmus, Haushalt und Guthabenzins bleiben
unverändert (eigene Pakete), Rohstoffpreise und -volatilität ebenso.

Messung: `mess.mjs` (analytisch, Spiel in Echtzeit-Einstellung, ohne Nachrichten), Monte-Carlo der Zentralbank
(2000 Fälle), Zeitraffer über 140–250 Handelstage mit den Seeds 3, 11, 5, 7 (Rezession erzwungen: 10 Quartalsstichtage).

### 59.1 Wachstums-KGV ohne planbare Überrendite (`fundamentals.js growthPrem`)

- Vorher: Wachstumsprämie linear im Wachstum, der Gewinn wuchs aber mit g und klang zum Trend ab. Das KGV schrumpfte
  langsamer als der Gewinn wuchs – die Kursdrift war im Wachstum angelegt.
- Neu: log. Prämie `premLog(d) = 2,48125·d − 0,16447·d²` (d = g − G*), normiert auf g = 5 %, Grenzen 0,5–2,6. Die
  Koeffizienten gleichen den Barwert der abklingenden Wachstumsphase aus: Kursdrift ohne Überraschung bei jedem g gleich.

| Kursdrift ohne Überraschung (p. a.) | vorher | nachher |
| --- | --- | --- |
| g = 40 % | 18,7 % | 3,1 % |
| g = 25 % | 10,4 % | 3,0 % |
| g = 3 % | 3,0 % | 3,0 % |
| Spanne über alle g | 16 Pp. | 0,1 Pp. |
| erwartete Drift WIBO-10 / alle Aktien | 6,08 % / 4,94 % | 3,05 % / 3,04 % |

### 59.2 Rezession mit Branchenbeta (`fundamentals.js recessionHit`)

- Vorher: Abschlag aus der Verschuldung, fast gleich für alle Branchen (Versorger −8,8 %, Technologie −4,1 % je Quartal).
- Neu: −0,045 · gdpSens · (0,85 + 0,15 · Verschuldungsfaktor) je Rezessionsquartal (`s.sens.gdp` vor Branchenwert,
  `s.sens.rec` als Firmenfaktor).

| Abschlag je Rezessionsquartal | vorher | nachher |
| --- | --- | --- |
| Automobil / Industrie / Rohstoffe & Chemie | −7,2 / −5,9 / −6,0 % | −7,0 / −5,8 / −6,3 % |
| Technologie / Logistik | −4,1 / −6,1 % | −6,0 / −5,9 % |
| Versorger / Pharma / Gesundheit | −8,8 / −4,8 / −6,0 % | −1,4 / −1,3 / −1,35 % |
| Verteidigung / Telekom / Immobilien | −5,9 / −7,6 / −9,6 % | −0,9 / −1,9 / −2,9 % |
| Mittel aller Branchen / WIBO-10 | −6,37 / −6,07 % | −4,11 / −4,35 % |

Zeitraffer mit erzwungener Rezession (Konjunkturanteil der Gewinne, Mittel über vier Seeds): Zykliker (Auto, Industrie,
Rohstoffe, Technologie, Logistik) vorher −16,8 %, nachher −17,6 %; Defensive (Versorger, Pharma, Gesundheit, Verteidigung,
Telekom) vorher −14,2 %, nachher −4,1 %. Die Kurse der einzelnen Branchen sind in diesen Läufen zu verrauscht für eine
Aussage (Index −4,3 % gegen −3,3 %).

### 59.3 Diskontsatz aus kurzem und langem Zins, Zinskurve (`world.js equityDiscount`, `yieldAt`)

- Aktien zinsen mit `0,3 · kurzer Zins + 0,7 · 10-J.-Rendite` ab (vorher nur kurzer Zins); dazu 0,5 · Risikoaufschlag
  wie bisher. Die 10-J.-Rendite kommt aus derselben Kurve wie die Anleihen (`yieldAt` liegt jetzt in world.js), ohne
  Risiko und Stimmung; das lange Gleichgewicht folgt der veröffentlichten Inflation (`longNeutralOf`).
- Kurve: Rückkehr des kurzen Endes mit k = 4 (CURVE_K), Duration im KGV mit Exponent 0,6 (DURATION_EXP, vorher stärker).

| dauerhafter Zinsschritt +25 Bp. | vorher | nachher |
| --- | --- | --- |
| WIBO-10 | −2,12 % | −1,84 % |
| WIB10 / WIB2 | −0,32 / −0,27 % | −0,79 / −0,38 % |
| 10-J.- / 2-J.-Rendite | +3,7 / +13,8 Bp. | +9,2 / +19,7 Bp. |
| Verhältnis Aktie / 10-J.-Anleihe | 6,6 | 2,3 |

### 59.4 Zinspfad über vier Sitzungen, treffsicherere Forward Guidance (`world.js cbPath`, `economy.js #setExpect`)

- Die Markterwartung der nächsten Sitzung rechnet exakt (Verteilung des Medians der sieben Stimmen statt Monte-Carlo).
- Bewertet wird der Pfad über vier Sitzungen: `baseRate = Leitzins + Σ w_i · Pfad_i`, w = 0,1/0,2/0,3/0,4. Spätere
  Sitzungen schreiten die Taylor-Regel mit dem erwarteten Zins fort, je Sitzung um CB_PATH_DECAY 0,5 gedämpft (eine
  einzelne Inflationszahl verschob ungedämpft den ganzen Pfad, im Zeitraffer bis 4 % Index an einem Morgen).
- Signal am Vortag: Der Markt glaubt ihm zu 90 % (vorher 50 %), der Rat folgt ihm zu 90 %. Ein Hinweis bleibt bis zur
  Sitzung erhalten, auch wenn am selben Morgen neue Daten kommen.
- Anleihen bewerten mit dem Pfad, Gold, Dollar und Rohstoffe wie bisher mit der nächsten Sitzung (`nextRate`).

| Zinsentscheide | vorher | nachher |
| --- | --- | --- |
| Überraschung > 10 Bp. (Monte-Carlo) | 16,9 % | 1,6 % |
| Signal falsch | 12,9 % | 1,6 % |
| mittlere Überraschung | 4,6 Bp. | 0,9 Bp. |
| im Spiel (Zeitraffer, 32 Entscheide) | 15 | 6 |
| Sprünge der eingepreisten Zinsen an Sitzungstagen im Zyklus | 59,6 Bp. | 41 Bp. |
| überraschende Anhebung +25 Bp.: WIBO-10 / WIB10 / WIB2 | – | −1,65 / −0,71 / −0,34 % |

### 59.5 Neutralzins und Startzins (`world.js NEUTRAL_RATE`, `createMacro`)

- Neutralzins 2,5 → 2,9 %, Start bei 2,9 % mit Inflation 2,2 %, Wachstum 1,2 %, Arbeitslosigkeit 5,7 %
  (Gleichgewicht der Taylor-Regel). Vorher begann jede Welt mit einem Anhebungszyklus.

| Start-Zinszyklus (600 Läufe, Makro ohne Politik) | alte Startwerte | neue Startwerte |
| --- | --- | --- |
| mittlere Zinsänderung nach 30 / 60 / 120 / 240 Tagen | +25 / +38 / +46 / +41 Bp. | +2 / +1 / +5 / +4 Bp. |
| Anhebung in der ersten Sitzung | 78 % | 21,5 % |

### 59.6 Ereignisse teilweise dauerhaft (`economy.js eventShift`, `addPermanent`)

- Der dauerhafte Teil geht in `fund.evLog` (log., ±0,5) und klingt mit 252 Handelstagen Halbwertszeit ab; der Rest läuft
  wie bisher mit `pullHalfLifeDays` zurück.
- Firmen- und Branchenmeldungen: Der marktweite Teil bleibt vorübergehend, der spezifische zu 60 % (betroffene Firma) bzw.
  50 % dauerhaft.
- Konjunkturdaten: z = Wachstumsüberraschung / 0,2 − 0,5 · Arbeitsmarktüberraschung / 0,1, Wirkung 0,5 % je Einheit ×
  Konjunkturbeta (höchstens ±2,5 %), Frühindikatoren 0,3 %, je zur Hälfte dauerhaft. Ursache „Konjunkturdaten: Wachstum
  besser/schlechter als erwartet“ bzw. „Frühindikatoren: …“.
- Wahlen: 4 % je Einheit Überraschung × (0,7 + 0,3 · gdpSens), höchstens ±5 %, zur Hälfte dauerhaft. Ursache
  „Wahlergebnis: Regierung (weniger) wirtschaftsfreundlich als erwartet“.
- Konsumklima: wie bisher, zur Hälfte dauerhaft.
- Der Nachrichtendeckel der Eröffnungslücke gilt weiter nur für „Nachricht: …“; Konjunkturdaten und Wahlen laufen wie jede
  andere Neubewertung ungedeckelt.

### 59.7 Kreditaufschläge konjunkturabhängig, Put-Skew der Optionsscheine (`credit.js spreadCycle`, `derivatives.js skewFactor`)

- Spread-Faktor = 1 − 0,35 · Stimmung + (Hochzins 1,2 / sonst 0,6) · Rezessionssignal, Signal = (0,5 − BIP) / 1,5 auf
  0–1,5, Faktor 0,7–3. Bei BIP −1 % weiten sich Hochzinsaufschläge auf das 2,2-Fache.
- Optionsscheine: implizite Vola × (1 − 0,15 · ln(K/S) / (σ√T)) auf 0,85–1,35. Tiefe Basispreise (Puts aus dem Geld) sind
  teurer, hohe billiger; Gold und Öl ohne Skew.

### 59.8 Umstellung alter Spielstände, Testdaten

- Beim Laden rechnet `econ.migrateValuation()` (persist.js, nach dem Ausblick) den inneren Wert jeder Aktie mit alter und
  neuer Formel und legt die Differenz in `fund.valLog` ab (`fund.valV` = 2): kein Kurssprung beim Update, die neue
  Bewertung wirkt ab dann über Gewinne und Zinsen. Neue Firmen (Börsengang) starten direkt mit Version 2.
- `test/fixtures/prt2-before.json`: Spielteil neu erzeugt, Unternehmenszahlen als `fundNow` ergänzt (Wachstumsprämie und
  Rezessionsabschlag ändern Gewinne); `fund` bleibt der Stand 0.63.0 für die Margenprüfung (die prüft Margen gegen die
  Ableitung, nicht gegen diese Änderung).

Risiken und Rest:
- Startzins 2,9 statt 2,5 %: Gold, Dollar und WIBC starten ≈ 1,6–2,4 % tiefer; die erwartete Indexrendite sinkt um rund
  3 Pp. im Jahr (keine Wachstumsdrift mehr). Zeitraffer über 250 Tage: s3 +10,6 → +4,1 %, s11 +0,3 → −0,9 %,
  s5 +31,8 → +14,3 % (stark verrauscht).
- Im Zeitraffer (Konjunkturdaten alle 2 Tage) bewegen Daten und Zinserwartung den Index an einem Morgen bis ≈ 3 %
  (vorher ≈ 1,8 %): 10-J.-Rendite im Diskontsatz und Pfad. In Echtzeit kommen Daten alle 21 Handelstage.
- Die Zentralbank entscheidet weiter mit den wahren Daten; die Koalitionsagenda ist nicht eingepreist.

## 60. Kursverlauf der Aktien: Faktoren, Vola-Cluster, dauerhafte Innovationen, Analysten, Lücken, Tagesverlauf (2026-12-13)

Anlass: Mathematik- und Wirtschaftsprüfung (Paket 2). Die Aktien liefen fast unabhängig voneinander (Paarkorrelation
0,13, real 0,2–0,35), ruhige und unruhige Phasen gab es nicht (Autokorrelation der Tagesbeträge ≈ 0), das Rauschen lief
vollständig zum inneren Wert zurück, die Kursziele der Analysten verrieten die Fehlbewertung, und im Tagesverlauf war jede
Minute gleich lebhaft – das Minutenrauschen kam vor allem aus dem abklingenden Kursimpuls der Bots. Rohstoffe, Devisen,
Anleihen, Krypto und ETFs behalten ihren Prozess (Abschnitt 58); der dauerhafte Spielerimpuls (57) und die dauerhaften
Ereignisanteile (`fund.evLog`, 59) bleiben, wie sie sind.

Messung: `scripts/kursverlauf.mjs` (neu). Zeitraffer (`--mode fast`, Echtzeit-Einstellungen mit Turbo-Uhr, ein Handelstag
je 60 s, Takt 1 s, mit Nachrichten) über 250 Handelstage mit den Seeds 1–6; Echtzeit-Kalender (`--mode real`, Takt 2 s)
über 7 Kalendertage nach 12 Tagen Vorlauf mit den Seeds 1–3 (Minutenkurse und -umsätze, Tage mit Zahlen oder Warnung
ausgenommen). „Planbarer Gewinn“: Long-Short der Quintile nach einem Signal, 5 Tage gehalten, Sharpe p. a. vor Kosten –
`lsTarget` nach Abstand zum mittleren Kursziel (öffentlich), `rev20` gegen die 20-Tage-Rendite (öffentlich), `lsFv` nach
Abstand zum inneren Wert (nicht öffentlich, Obergrenze für Insiderwissen). Varianzverhältnis nach Lo/MacKinlay
(unverzerrt, 60 Tage). Die Sharpe-Werte über 250 Tage streuen je Seed um ±1; Tabellen zeigen das Mittel der Seeds.

### 60.1 Faktormodell (`economy.js #drawFactors`, `#stepStock`, `stockBeta`)

- Vorher: jedes Rauschen eigenständig; gemeinsam liefen die Aktien nur über Stimmung, Makro und Nachrichten.
- Neu: z = β·√ρm·Zm + √ρs·Zs + Rest·ε je Takt. Marktfaktor `mktFactorRho` 0,4 (bei β = 1), Branchenfaktor
  `sectorFactorRho` 0,12, β = 0,55 + 0,45 · Konjunkturbeta der Branche (0,5–1,3: Versorger ≈ 0,7, Automobil ≈ 1,2;
  Spielerfirmen über `s.sens.gdp`). Var(z) bleibt 1, die Einzelvola ändert sich dadurch nicht.

| Zeitraffer, 6 Seeds | vorher | nachher | real |
| --- | --- | --- | --- |
| Paarkorrelation (Tagesrenditen) | 0,135 | 0,205 | 0,2–0,35 |
| gleiche / andere Branche | 0,23 / 0,13 | 0,35 / 0,20 | 0,35–0,55 / 0,15–0,3 |
| erster Eigenwert (Anteil der Varianz) | 15,9 % | 23,4 % | 25–40 % |
| R² gegen den Index (Median) | 0,15 | 0,21 | 0,2–0,35 |
| Index-Vola / Median Aktienvola | 17,8 % / 37,8 % | 20,6 % / 37,3 % | 15–20 % / 25–35 % |

### 60.2 Vola-Cluster und Leverage-Effekt (`stepLogVol`, `macro.volX`, `s.hx`)

- Vorher: hDay (kurzer Aufschlag nach Zahlen und Meldungen) mit eigenem Rauschen, sonst konstante Vola.
- Neu: Varianz = Ziel² × hDay × e^hx × e^volX. Markt-Vola `volX` log-OU mit Halbwertszeit `volMktHalfLifeDays` 30 und
  Streuung `volMktVar` 0,4 (Mittel −v/2, also E[e^x] = 1, Grenzen ±3σ); ihr Rauschen ist mit dem Marktfaktor korreliert
  (`volLeverage` 0,7: fällt der Markt, steigt die Vola – wie im Heston-Modell). Eigene Vola `hx` mit Halbwertszeit 20 und
  Streuung 0,25, Leverage halb so stark. hDay klingt bei Aktien mit Halbwertszeit 2 Tagen ab (ohne eigenes Rauschen und
  ohne Taktsprung). Nachrichten wirken mit √e^volX (0,5–2) – in unruhigen Phasen bewegen Meldungen mehr; die
  Schätzungsänderungen (60.3) laufen ebenfalls mit der aktuellen Vola ein.
- Eine Kopplung der Markt-Vola an die gesamte realisierte Marktbewegung (auch Nachrichten und Lücken) schaukelte sich auf
  (log. Varianz zwischen den Grenzen); deshalb hängt der Leverage-Effekt am Marktfaktor des Takts.

| Zeitraffer, 6 Seeds | vorher | nachher | real |
| --- | --- | --- | --- |
| Autokorrelation \|r\| Lag 1 / 5 / 20 (Aktien) | 0,01 / 0,00 / −0,02 | 0,08 / 0,05 / 0,02 | 0,1–0,25, langsam fallend |
| Autokorrelation \|r\| Lag 1 / 5 (Index) | −0,01 / 0,02 | 0,02 / 0,02 | 0,15–0,3 |
| Leverage corr(r_t, \|r_t+1\|) Index | −0,01 | +0,02 (Seeds −0,07 bis +0,15) | −0,1 bis −0,2 |
| Vola-Spanne der Aktien q10–q90 | 29,4–47,6 % | 28,0–49,1 % | – |
| Index-Kurtosis (Tagesrenditen) | 3,5 | 3,9 | 4–8 |

Die Cluster sind schwächer als real, am Index kaum messbar, und der Leverage-Effekt ist in den Tagesrenditen nicht
nachweisbar: Das Grundrauschen trägt nur etwa ein Drittel der Tagesvarianz (der Rest sind Nachrichten, Zahlen, Ereignisse
und Lücken mit eigener Vola). Ein reiner Rauschlauf (Test, ohne Meldungen) zeigt 0,15 für die Beträge und −0,7 zwischen
Indexrendite und Änderung der Markt-Vola. Die Vola-Regime (Halbwertszeit 30 Tage) machen die Jahreswerte je Seed
unterschiedlicher (Median Aktienvola 29–43 %, Index 16–24 %); Mittel über die Seeds wie vorher.

### 60.3 Dauerhafte Innovationen (`noisePermShare`, `fund.nLog`, `fund.rwLog`, `misSd`, `misHalfLifeDays`)

- Vorher: das gesamte Rauschen lief mit `pullHalfLifeDays` (20) zum inneren Wert × e^Fehlbewertung zurück; die
  Fehlbewertung (8 %, Halbwertszeit 45 Tage) baute sich planbar ab; die Schätzungsänderungen der Analysten (fundIdioSd)
  kamen als Sprung um 08:00.
- Neu: 90 % des Rauschens (`noisePermShare` 0,9) gehen zugleich in den inneren Wert (`fund.nLog`, Martingal mit −½φ²σ²)
  und bleiben – ein Random Walk; nur 10 % laufen zurück. Die Schätzungsänderungen laufen im Handel je Takt ein
  (`fund.rwLog`, zur Vorbörse in den Konsens übernommen: Wert unverändert). Fehlbewertung in Echtzeit 4 % mit
  Halbwertszeit 100 Tagen (Hybrid und Turbo unverändert 8 %).
- Grundrauschen der Aktien × 0,86 (`STOCK_CORE_K`): ohne Rückholung lag die Jahresvola sonst rund 15 % über dem Ziel.
  `volCore` (0,58) gilt für Rohstoffe, Devisen und Anleihen unverändert.

| Zeitraffer, 6 Seeds | vorher | nachher |
| --- | --- | --- |
| Varianzverhältnis 60 Tage Aktien / Index | 0,92 / 0,90 | 0,91 / 0,91 |
| Long-Short nach Abstand zum inneren Wert (Insider), Sharpe / p. a. | 6,0 / 88 % | 1,9 / 28 % |
| Long-Short gegen 20-Tage-Rendite (Umkehr), Sharpe | 2,2 | 0,4 (Seeds −1,5 bis +1,7) |
| Long-Short nach Kurszielabstand (60.4), Sharpe / Top-Quintil p. a. | 2,8 / 17 % | 0,6 / 3,5 % |
| Mittel hDay × Vola-Faktoren | 1,47 | 1,68 |

Das Varianzverhältnis war schon vorher nahe 1, weil Nachrichten und Zahlen die Tagesvarianz dominieren; die Rückkehr des
Rauschens zeigte sich vor allem darin, dass der Abstand zum inneren Wert die nächsten Tage vorhersagte (Insider-Sharpe 6).
Der verbleibende Insider-Wert (≈ 2) kommt aus den vorübergehenden Anteilen von Nachrichten und Ereignissen (je zur Hälfte
dauerhaft, Abschnitte 56 und 59), der Fehlbewertung und der Stimmungsdrift; der innere Wert ist nicht öffentlich. Die
öffentlichen Signale (Kursziele, Umkehr) liegen im Mittel bei Sharpe 0,4–0,6 und wechseln je Seed das Vorzeichen.
Im reinen Rauschlauf (Test) steigt das Varianzverhältnis über 20 Tage von ≈ 0,7 auf ≈ 0,9.

### 60.4 Analysten (`fundamentals.js updateAnalysts`, `stepAnalystError`, `economy.js analystAnchor`)

- Vorher: alle acht Häuser jeden Tag neu, 7 % Streuung um 0,35 · innerer Wert + 0,65 · Kurs (log.).
- Neu: jedes Haus revidiert für sich, im Mittel alle 40 Handelstage, am Tag der Quartalszahlen mit 70 %; dazwischen bleibt
  sein Ziel stehen. Anker 0,2 · innerer Wert + 0,8 · Kurs (log.), Optimismus +5 %, ein gemeinsamer Irrtum je Aktie
  (5 %, Halbwertszeit 60 Tage), eigene Streuung 9 %, Herdenverhalten: 35 % Gewicht auf dem bisherigen Mittel der übrigen
  Häuser. Schwellen für Kaufen/Halten/Verkaufen unverändert (+10 % / −5 %).

| Zeitraffer, 6 Seeds | vorher | nachher | real |
| --- | --- | --- | --- |
| Tage ohne Änderung des mittleren Ziels | 80 % | 86 % | – |
| Beta Zieländerung zu Kursänderung (Tag) | 0,59 | 0,12 | klein, folgt verzögert |
| Anteil Kaufen | 27 % | 46 % | 45–55 % |
| Streuung der Ziele (log.) | 0,075 | 0,072 | 0,05–0,15 |
| mittleres Kursziel über Kurs | 3,4 % | 8,8 % | 10–15 % |
| Long-Short nach Kurszielabstand, Sharpe | 2,8 | 0,6 (Seeds −0,6 bis +1,6) | ≈ 0 |

### 60.5 Eröffnungslücken (`weekendStockVol`, `intradayConsensus`)

- Vorher: Aktien bewegten sich samstags und sonntags je acht Stunden wie im Abendhandel; die Schätzungsänderungen des
  Tages kamen um 08:00 als Sprung in den inneren Wert. Beides landete in der Eröffnungslücke.
- Neu: am Wochenende nur `weekendStockVol` 0,15 der Abendbewegung (Nachrichten wirken unverändert, gedeckelt wie bisher);
  die Schätzungsänderungen laufen im Handel ein (60.3). In Tests bleibt `weekendStockVol` 1.

| Echtzeit-Kalender, 3 Seeds | vorher | nachher | real (Standardwerte) |
| --- | --- | --- | --- |
| Anteil der Lücke an der Tagesvarianz | 36,7 % | 21,9 % | 20–30 % |
| Median \|Lücke\| Di–Fr / Montag | 0,87 / 1,12 % | 0,50 / 0,65 % | 0,3–0,6 % / ×1,1–1,3 |
| Korrelation Lücke / folgender Handel | −0,10 | −0,08 | ≈ 0 |
| Tagesvola (Schluss zu Schluss, Median) | 2,27 % | 1,71 % | 1,5–2 % |

Im Zeitraffer (Turbo-Uhr, ohne Wochenende) sinkt der Lückenanteil von 41,5 auf 33,3 %.

### 60.6 U-Form im Tagesverlauf (`intradayU`, `bots.js`)

- Vorher: jede Handelsminute gleich (Varianz, Umsatz, Spanne).
- Neu: Gewicht u(x) = (0,7 + 2,4·e^(−x/0,059) + 0,8·e^(−(1−x)/0,049)) / Norm, x = Anteil der Sitzung, Mittel 1. Die Varianz
  des Rauschens (und der Schätzungsänderungen) je Takt wird damit gewichtet, die Tagesvarianz bleibt gleich. Rauschhändler
  handeln Stückzahlen × u, der Market Maker quotiert mit Spanne × √u. Nur Aktien; Abend, Vorbörse und Auktionen unverändert.

| Echtzeit-Kalender, 3 Seeds | vorher | nachher | real |
| --- | --- | --- | --- |
| Umsatz erste / letzte halbe Stunde zu 12–14 Uhr | 1,03 / 1,00 | 3,01 / 1,59 | 2–3 / 1,5–2,5 |
| \|Minutenrendite\| erste / letzte halbe Stunde zu 12–14 Uhr | 1,05 / 1,00 | 2,34 / 1,38 | 2–3 / 1,2–1,5 |

### 60.7 Kursimpuls der Bots (`botImpactScale`, `exchange.js`)

- Befund: Der abklingende Kursimpuls der Bot-Orders (Abschnitt 57 hatte nur den dauerhaften Spieleranteil eingeführt)
  war das Minutenrauschen der Aktien. Die realisierte Varianz aus Minutenkursen lag beim Vierfachen der Tagesvarianz –
  Stopps und Limits wurden durch Rauschen ausgelöst, das am Tagesschluss verschwunden war.
- Neu: der abklingende Impuls von Bot-Aggressoren × `botImpactScale` 0,35 (Server; in Tests 1). Spieler-Aggressoren
  unverändert (dauerhafter und abklingender Anteil wie in Abschnitt 57), Krypto behält `cryptoImpactScale`.

| Echtzeit-Kalender, 3 Seeds | vorher | nachher | real |
| --- | --- | --- | --- |
| realisierte Varianz aus Minutenkursen / Tagesvarianz | 4,10 | 2,26 (ohne Bot-Dämpfung: 6,95) | 1–1,5 |
| mittlerer \|Impuls\| | 0,31 % | 0,076 % | – |

Ohne die Dämpfung stieg der Wert mit der kleineren Tagesvola sogar (Lücken und Wochenende, 60.5); mit ihr bleibt ein Rest
aus Kursraster, Quote-Gleiten und Auktionen. Weiter dämpfen ließe sich über `botImpactScale` (Einstellung, Gruppe Markt).

### 60.8 Umstellung alter Spielstände, Tests, Risiken

- `econ.migratePriceModel()` (persist.js, nach `migrateValuation`): Aktien mit `fund.kvV` < 1 legen ihre Fehlbewertung in
  den dauerhaften Teil (`fund.nLog += mis`, `mis = 0`). Ziel des Preisprozesses und fairer Kurs bleiben gleich – kein
  Kurssprung und keine monatelange Drift aus der alten, größeren Fehlbewertung. Neue Firmen (Start, Börsengang) starten mit
  `kvV` = 1. Die eigene Vola (`s.hx`) wird mitgespeichert, die Markt-Vola (`macro.volX`) mit der Makrolage; ältere Stände beginnen
  beim Mittel.
- Test `src/kursverlauf.test.js` (Rauschlauf, ein Schritt je Handelstag, Seeds 1–3, Median; Kontrollläufe mit abgeschaltetem
  Teil): Paarkorrelation und Index-Vola, Vola-Cluster und Leverage, Varianzverhältnis mit und ohne dauerhaften Anteil, U-Form,
  Analysten (Staffelung, Trägheit, Herde, Streuung), Umstellung ohne Sprung, Beta je Branche.
- `src/realtime.test.js` (Grundrauschen im Echtzeit-Kalender): misst mit stehender Uhr – dort jetzt ohne U-Form, sonst trüge
  jeder Schritt das Gewicht derselben Tageszeit.
- `test/fixtures/prt2-before.json`: Spielteil neu erzeugt (Preisprozess der Aktien geändert).

Risiken und Rest:
- Vola-Regime: In einem unruhigen Jahr liegt die Index-Vola bei 24 %, in einem ruhigen bei 16 %; einzelne Monate können
  doppelt so unruhig sein wie der Schnitt (Grenze der log. Varianz ±3σ). Stellschrauben `volMktVar`, `volMktHalfLifeDays`.
- Index-Cluster, Leverage-Effekt und Kurtosis bleiben unter den realen Werten (Nachrichten und Lücken haben keine eigene
  stochastische Vola, nur √e^volX bei Meldungen).
- Der Insider-Vorteil aus dem (nicht öffentlichen) inneren Wert sinkt von Sharpe 6 auf ≈ 2; der Rest liegt in den
  vorübergehenden Anteilen von Nachrichten und Ereignissen (Abschnitte 56, 59) und der Stimmungsdrift.
- Analysten: der Anteil „Kaufen“ steigt von 27 auf 46 % (Optimismus), Hoch- und Abstufungen kommen gestaffelt statt
  täglich im Block; nach Quartalszahlen revidieren die meisten Häuser am selben Tag.

## 61. Zeitskalen: Konjunktur im Zeitraffer, Legislatur über zwei Saisons, Haushalt mit Gedächtnis (2026-12-13)

Anlass: Realismus-Analyse (Paket 5). Die Makrodaten liefen im Kalender und standen über eine Saison fast still
(Rezessionsbeginn in rund 4 % der Saisons), die Politik war dagegen 16- bis 20-fach verdichtet (eine Wahl je Saison).
Gesetzeskosten waren nach 29 Handelstagen halbiert, das Defizit sprang mit jedem Inkrafttreten und jeder
Konjunkturveröffentlichung (0,7 bis 4,8 % binnen 120 Tagen). Das Okun-Gesetz stand in Niveaus: Jede Datenschwankung des
BIP sprang sofort in die Arbeitslosenquote, eine lange Schwächephase baute aber keine Arbeitslosigkeit auf.

Messung: `scripts/zeitskalen.mjs` (neu). Teil 1 rechnet das Makromodell allein (world.js: `stepMacro`, `releaseMacro`,
`councilVote` im Takt von economy.js, Saison = 65 Handelstage, 4000 Saisons). Teil 2 spielt das ganze Spiel im Zeitraffer
wie `balance-years.mjs` (Echtzeit-Kalender, Handelstag = 60 s, Abstimmungen 2 Kalendertage ≈ 1,43 Handelstage),
Seeds 1–3 × 4 Saisons. „Vorher“ ist derselbe Messlauf auf dem Stand 0.173.0. Spannen sind Median (p10–p90) je Saison.

### 61.1 Makro-Zeitraffer ×2 (`world.js MACRO_SPEED`, `stepMacro`)

- Konjunktur, Inflation, Arbeitsmarkt und Konjunkturregime laufen doppelt so schnell wie der Kalender: Eine Saison
  entspricht etwa einem halben Konjunkturjahr. Gleichgewichte, Anpassungsraten je Makrojahr und die stationären
  Streuungen bleiben gleich; die Verteilungen der Niveaus über viele Jahre ändern sich kaum (BIP p10–p90 −0,4 bis 1,7 %,
  Inflation 1,8–2,5 %, Leitzins 1,7–3,4 %).
- Rezession (Markov in Makrozeit): Aufschwung im Mittel 3 Spieljahre, Rezession etwa 2,5 Saisons; Anteil der
  Rezessionstage unverändert rund 18 %.
- Inflationsrauschen 0,4 statt 0,5 je √Makrojahr: Zwischen zwei Veröffentlichungen zappelt die Inflation im Kalender kaum
  mehr als vorher (Spanne je Saison unverändert 0,3 Pp.).
- Bleiben im Kalender: Quartale, Dividenden, Konjunkturdaten (alle 21 Handelstage), Zentralbank (alle 30, etwa 8 Sitzungen
  je Jahr), Marktstimmung (Halbwertszeit 2 Tage). Die Zinsglättung (ρ = 0,5) bleibt; der Rat reagiert auf die schnellere
  Konjunktur mit etwas mehr Schritten.
- Politikeffekte auf die Gleichgewichte (`eqShift`) klingen in Echtzeit mit `POLICY_HALF_LIFE_YEARS` = 0,5 ab (eine
  Legislatur); dieselbe Konstante nutzt die Aufhebung (`politics.js #repealOf`). In Makrozeit wirken Gesetze damit doppelt
  so lange wie vorher – Spieler sehen sie im BIP.

### 61.2 Okun-Gesetz in Veränderungen (`world.js OKUN`, `NAIRU`, `U_REVERT`)

- Vorher: u → 5,8 − 0,5 · (Wachstum − Trend) + Politik (Niveau, Rate 0,8).
- Neu: du/dt = −0,4 · (Wachstum − Trend) + 0,5 · (5,8 + Politik − u) je Makrojahr, eigenes Rauschen 0,12. Eine einzelne
  BIP-Zahl bewegt die Quote kaum, eine Rezession baut Arbeitslosigkeit auf (Anstieg über eine Rezession Median 0,2 Pp.,
  p90 1,0 Pp.; Spanne der Quote über viele Jahre 5,0–7,4 % statt 5,1–6,9 %), im Aufschwung kehrt sie über etwa ein Jahr
  zur strukturellen Quote zurück.

### 61.3 Haushalt (`budget.js`, `government.js #stepBudget`)

- Gesetzeskosten kommen beim Inkrafttreten in den Aufbau (`budget.pending`) und gehen mit `LAW_PHASE_IN_RATE` 6 je
  Spieljahr ins strukturelle Defizit über (Hälfte nach etwa 29 Handelstagen). Die Haushaltsübersicht zeigt „beschlossen,
  noch im Aufbau“. Zugeständnisse an Protestierende (population.js) wirken weiter sofort.
- Gegenfinanzierung: strukturell → `CONSOLIDATION_TARGET` −2,5 mit `CONSOLIDATION_RATE` ln 2 / 0,5 (Halbwertszeit eine
  Legislatur; vorher Rate 6, Halbwertszeit 29 Handelstage). Eine Last von 1 % des BIP erreicht nach etwa 80 Handelstagen
  ihre Spitze von 0,64 Pp. und wirkt gut viermal so lange wie vorher. Das Ziel liegt deshalb tiefer als vorher (−1): Mit −1
  lag das Defizit im Mittel bei 2,7 % statt 1,3 %, mit −2,5 bei 2,2 % – nahe dem Wert, der die Schuldenquote hält.
- Konjunktur- und Arbeitsmarktkomponente folgen den veröffentlichten Daten verzögert (`CYC_ADJUST_RATE` 4 je Spieljahr,
  `budget.cycS`); vorher sprang das Defizit mit jeder Veröffentlichung um bis zu 0,5 Pp.
- Die Anteile je Haushaltsbereich (`hh.laws`, `hh.pending`) laufen mit denselben Raten, Summe = Defizit bleibt exakt.
- Szenario „Schuldenkrise“: Das hohe strukturelle Defizit (2,6 %) hält sich jetzt bis zum Sparpaket, statt binnen eines
  Monats von selbst zu verschwinden.

### 61.4 Legislatur über zwei Saisons (`government.js TERM_SEASONS`)

- Gewählt wird zur Mitte jeder zweiten Saison (Wahlsaison, 18:00 Uhr Ortszeit). In der Saison dazwischen kündigt das
  Wahlobjekt schon die nächste Wahl an (`election.season`, Termin vorausberechnet und zum Beginn der Wahlsaison
  nachgeführt); der Stimmzettel öffnet erst mit der Wahlsaison (`election.open`). Wahlkampf, Umfragen im Wahlkampftakt,
  TV-Duell, Wahlkampfaussagen und „noch nicht gewählt“ hängen am letzten Viertel vor der Wahl und kommen damit nur in der
  Wahlsaison.
- Saison ohne Wahl: Gesetze, Umfragen (alle drei Tage), Misstrauensvoten laufen weiter. Zu ihrem Beginn zieht der
  Koalitionsausschuss Halbzeitbilanz: Erledigte Vorhaben des Koalitionsvertrags werden durch neue ersetzt; ohne ein
  umgesetztes Vorhaben gibt es Streit (Regierungsparteien −0,03 in den Umfragen), ab zwei Vorhaben Rückenwind (+0,02).
  Meldung mit dem Termin der nächsten Wahl. Nicht direkt nach einem Regierungswechsel in derselben Saison.
- Anzeige: Politik-Seite (Kennzahl „Nächste Wahl“ bzw. „vorbei – nächste in Saison …“, Wahlkarte mit Datum und Hinweis
  auf die Legislatur), Termine, Infomonitor und Lagezeile zeigen den Termin der nächsten Wahl. Handbuch und Admin-Text
  angepasst.
- Übergang laufender Welten ohne Bruch: Ohne gespeicherten Rhythmus (`termAnchor`) legt die Wahl der laufenden bzw.
  letzten Saison ihn fest. War sie schon, läuft die Legislatur noch eine Saison weiter; steht sie noch aus, bleibt sie mit
  allen Stimmen. Admin „Wahl jetzt abhalten“ gilt als Neuwahl und beginnt eine neue Legislatur. Neu aufgesetzte Börse
  (prehistory.js): Das Vorjahr hat weiter genau eine Wahl, die neue Welt beginnt mit einer Wahlsaison.

### 61.5 Ergebnis

| je Saison | vorher | nachher |
| --- | --- | --- |
| Spanne BIP-Wachstum, Modell (wahr) | 0,63 (0,42–0,97) | 0,88 (0,60–1,38) |
| Spanne BIP-Wachstum, ganzes Spiel (veröffentlicht) | 0,50 (0,40–0,79) | 0,60 (0,30–0,99) |
| Spanne Arbeitslosigkeit, Modell (wahr) | 0,14 (0,09–0,22) | 0,15 (0,09–0,26) |
| Spanne Inflation, veröffentlicht | 0,30 (0,10–0,50) | 0,30 (0,10–0,50) |
| Saisons mit Rezessionsbeginn (Modell) | 3,9 % | 7,0 % |
| Zinsschritte, Modell / ganzes Spiel | 1 (0–2) / 0 (0–2) | 1 (0–2) / 1 (0,1–2) |
| Zinsbewegung (Summe), Modell p90 | 0,50 Pp. | 0,75 Pp. |
| Spanne Defizit (ganzes Spiel) | 1,49 (0,80–2,10) Pp. | 0,55 (0,37–0,69) Pp. |
| mittleres Defizit / Schuldenquote am Saisonende | 1,3 % / 61,7 % | 2,2 % / 62,0 % |
| Wahlen | 1 je Saison | 0,5 je Saison (1 0 1 0 …) |

Die Konjunktur bewegt sich innerhalb einer Saison spürbar (eine Rezession beginnt etwa jede 14. Saison statt jede 26.),
ohne dass Inflation oder Leitzins zappeln. Das Defizit läuft glatt und folgt Gesetzen und Konjunktur mit Verzögerung.
Kurswirkungen (Zinserwartung, Rezessionsabschlag, Wahlüberraschung) sind unverändert parametriert; sie treten nur
häufiger bzw. seltener auf. Fixture `test/fixtures/prt2-before.json`: Spielteil neu erzeugt (Konjunktur ändert die Kurse).

## 62. Minutenrauschen, Lager des Market Makers, Vorjahr, Haushalt, Kalender, Abwärtsspirale (2026-12-15)

Anlass: Realismus-Analyse (Restpunkte nach den Abschnitten 56–61) und eine Diagnose des Live-Servers (0.182.0): WIBO-10
seit Tag 182 von rund 10 700 auf 6 513 (Saison −21,8 %), Kurse im Median 21 % unter dem inneren Wert (bis −46 %), die
Fehlbewertung `mis` dabei klein; Market Maker in fast allen Aktien mit Millionen Stück short; Börsenstimmung −0,58,
Branchenstimmung Konsum −0,98, Auto −0,83, Industrie −0,64, Verteidigung +0,99.

### 62.1 Minutenrauschen (`bots.js mmSkew`, `MM_SKEW_LOTS_STOCK`, `settings.js botImpactScale`)

Ursache: Der Lagerabschlag des Market Makers (`mmSkew`) war Bestand / 20 000 als Anteil, gedeckelt bei 0,4 %. Die Grenze
war schon bei 80 Stück erreicht; bei Bot-Umsätzen von Tausenden Stück je Minute stand der Abschlag praktisch immer an der
Grenze (100 % der Aktien) und sprang bei jedem Vorzeichenwechsel des Bestands um 0,8 % – ein Ein-Aus-Signal in der Mitte,
das die Minutenrenditen fast verdoppelte. Dazu kam der vorübergehende Kursimpuls der Bot-Orders (`botImpactScale` 0,35).

- Aktien: Abschlag linear im Bestand, gemessen in Losgrößen (die Stückzahlen der Bots wachsen bei billigen Aktien mit
  √(100/Kurs)); die Grenze 0,4 % gilt ab 200 000 Losen. Rohstoffe, Devisen und Anleihen unverändert (Abschnitt 58).
- Eröffnungstaxe ohne Umsatz enthält bei Aktien den Lagerabschlag wie die Quotes im Handel (sonst eine Lücke um den
  Abschlag zwischen Schluss und Eröffnung).
- `botImpactScale` 0,35 → 0,1. Gespeichert ist bei bestehenden Installationen meist der alte Standard (das Admin-Menü
  speichert alle Werte): `settings.js DEFAULT_MOVES` ersetzt einen gespeicherten Wert, der genau dem alten Standard
  entspricht, durch den neuen; eigene Werte bleiben.

Messung `scripts/kursverlauf.mjs --mode real` (neu: `minSd` Std. der Minutenrenditen der Mitte, `minNoise` Std. der
Minutenrendite der Mitte abzüglich der des fairen Kurses, `minSdLast` letzter Preis, `mmSkewMean`, `mmCapShare`):

| Echtzeit, Mittel je Lauf | vorher | nachher |
| --- | --- | --- |
| Seeds 1–3, 3 Handelstage: Minutenrendite Mitte (`minSd`) | 0,116 % | 0,081 % |
| … davon Rauschen gegenüber dem fairen Kurs (`minNoise`) | 0,084 % | 0,050 % |
| … letzter Preis (`minSdLast`) | 0,254 % | 0,210 % |
| … realisierte Varianz aus Minuten / Tagesvarianz | 2,11 | 1,85 |
| Seeds 7–8, 8 Handelstage: `minNoise` | 0,076 % | 0,066 % |
| … `minSd` / Minutenvola des fairen Kurses allein (`minSdIdeal`) | 1,32 | 1,31 |
| Lagerabschlag: Mittel / Anteil an der Grenze | 0,40 % / 100 % | 0,03 % / 1–2 % |
| mittlerer Bot-Impuls \|imp\| | 0,078 % | 0,022 % |

Ohne jeden Bot-Impuls (`botImpactScale` 0) bleibt `minNoise` bei rund 0,05 %: Ticks und die Schwelle für neue Quotes
des Market Makers. Das Rauschen sinkt damit um 13–40 % je nach Seeds, die Halbierung der Minutenvola gelingt nur in den
kurzen Läufen; der Rest ist Marktmikrostruktur (Tickgröße, Neuquotierung) und Bewegung des fairen Kurses selbst.

Tages- und Wochenvola (Zeitraffer 250 Handelstage, 8 Seeds): Median der Aktien 38,9 % → 35,1 %, WIBO-10 22,2 % → 20,1 %,
Wochenvola 37,1 % → 34,4 % bzw. 21,9 % → 19,4 %. Der Rückgang ist das herausgenommene Rauschen, das sich vorher über den
Tag nicht ganz aufhob; die Werte liegen jetzt in den Kalibrierzielen von Abschnitt 60 (Median 33–35 %, Index 18–20 %).
Deshalb kein Ausgleich über `STOCK_CORE_K` (0,86); wer die Tagesvola wieder anheben will, nimmt diesen Hebel.

### 62.2 Lagerabbau des Market Makers (`economy.js decayMmInv`, `mmInvHalfLifeDays`)

Der Bestand des Market Makers baute sich nie ab (Live: Millionen Stück short je Aktie, Abschlag dauerhaft an der Grenze).
Neu: Der Bestand halbiert sich je `mmInvHalfLifeDays` (0,5 Handelstage) – Absicherung außerhalb des Orderbuchs, ohne
Kurswirkung; mit dem linearen Abschlag sinkt der Lagerabschlag gleichmäßig mit. Kein Spielerhebel: Die Änderung des
Abschlags je Handelsstunde liegt unter 0,06 % und damit unter den Kosten eines Hin- und Rückkaufs (2 × Gebühr + Spread),
Test `mminv.test.js`. Kurswirkung: keine direkte (der Bestand wirkt nur über den Abschlag auf die Quotes).

### 62.3 Vorjahr (`prehistory.js`, Messung `scripts/vorjahr.mjs`, neu)

Nachmessung nach den Abschnitten 59–61 (Stimmung „ruhig“, je Seed ein simuliertes Jahr):

| Vorjahr „ruhig“ | vorher (3 Seeds) | nachher (10 Seeds) | Ziel |
| --- | --- | --- | --- |
| WIBO-10 Jahresrendite, Mittel (Streuung über Läufe) | −7,9 % | +4,1 % (18,4 %) | |
| Vola WIBO-10 / Median Aktien | 17,5 % / 32,6 % | 18,1 % / 32,8 % | 18–20 % / 33–35 % |
| größter Rückgang WIBO-10 / Median Aktien | −21,8 % / −33,3 % | −18,7 % / −28,9 % | |
| Streuung der Einzelrenditen | 28,2 % | 27,9 % | |
| Defizit, Schuldenquote am Ende | 1,75 % / 61,9 % | 1,90 % / 61,9 % | Quote stabil |

„Gemischt“ (je Quartal ein Zufallsszenario) bleibt bewusst rauer (Schuldenkrise: Quote bis 111 %). Alle Werte im
Zielbereich; keine Parameteränderung.

### 62.4 Haushalt: mittleres Defizit 2,2 %

Das Defizit, das die Schuldenquote hält, ist Schuldenquote × nominales Wachstum ≈ 62 % × (1,0 + 2,0…2,2) % ≈ 2,0 %.
`scripts/zeitskalen.mjs` (ganzes Spiel, Seeds 1–3 × 4 Saisons) gibt dafür jetzt eine eigene Zeile aus:

| ganzes Spiel | Wert |
| --- | --- |
| mittleres Defizit (je Saison Median, p10–p90) | 2,31 % (2,34; 1,66–2,76) |
| haltendes Defizit (Schuldenquote × veröffentlichtes nominales Wachstum) | 1,94 % |
| strukturelles Defizit | 0,70 % |
| Schuldenquote Anfang → Ende | 62,0 → 61,6 / 62,2 / 63,3 % (Drift +0,4 Pp. je Spieljahr) |
| höchstes Defizit je Saison (Median, p90) | 2,57 %, 3,29 % |

Das Defizit liegt knapp über dem haltenden Wert; die Quote steigt um rund 0,1 Pp. je Saison, im Vorjahr („ruhig“) bleibt
sie bei 61,9 %. Das passt zum Zielbild (Quote stabil um 60 %, Defizit meist unter 3 %, Sparpakete und Ratingdruck erst bei
deutlichen Ausreißern). Ein tieferes Konsolidierungsziel (−2,5 → −3) würde das Mittel nach 61.3 (−1: 2,7 %, −2,5: 2,2 %) um etwa 0,2 Pp. senken und die
Quote leicht fallen lassen – dafür gibt es keinen Anlass; keine Änderung.

### 62.5 Termine: ferne Wahl und Saisonende immer dabei (`game/views.js capCalendar`)

Die Terminliste war auf 60 Einträge gekürzt; in einer frischen Welt stehen 104–106 Termine an, die Wahl auf Platz ≈ 70,
das Saisonende auf ≈ 85 – beide fielen heraus. Neu: Wahl und Saisonende (`CAL_PINNED`) bleiben immer in der Liste; für
sie fallen die spätesten übrigen Einträge weg, die Länge bleibt beim Limit. Tests `calcap.test.js`, `legislatur.test.js`.

### 62.6 Live: Abwärtsspirale durch den Grundton der Nachrichten (`newsbudget.js` Grundton, `newsToneDays`)

Befund (Diagnose 0.182.0): Der Abstand Kurs/innerer Wert entsteht fast ganz zwischen fairem Kurs und Ziel der Rückkehr
(innerer Wert × e^Fehlbewertung); Kurs und fairer Kurs liegen dicht beieinander. Der Abstand folgt der Branchenstimmung
(Verteidigung +0,99 → bis +31 %, Konsum −0,98 → bis −46 %), aber auch Branchen mit neutraler Stimmung liegen rund 20 %
darunter (Pharma −24 %). Ursache sind die echten Meldungen: Die Feeds bringen deutlich mehr Schlechtes als Gutes
(Auswertung: 1 416 negative gegen 468 positive Meldungen; Budget-Fenster 6 h: Börsenstimmung −1,23 gegen +0,77, Konsum
−0,62 gegen +0,15, Auto −0,49 gegen +0,16). Das Wirkungsbudget begrenzt jede Richtung für sich, die Differenz aber nicht.

- Rechnung: netto rund −1,8 Lasteinheiten je Tag auf die Börsenstimmung, je Einheit ≈ 0,4 % vorübergehend auf alle
  Aktien → ≈ −0,7 % je Tag; die Rückkehr (Halbwertszeit 20 Handelstage, 3,5 % des Abstands je Tag) hält dagegen erst bei
  −21 %. Konsum zusätzlich netto −1,9 Einheiten je Tag aus Branchenmeldungen (zur Hälfte vorübergehend) und eine an −1
  gepinnte Branchenstimmung (Drift −0,8/252 je Tag): zusammen −30 %. Das passt zu den Live-Werten (Median −21 %,
  Konsum −31 %).
- Market Maker und Bots sind nicht die Ursache: Kurs/fair liegt in der Reproduktion bei ±0,3 %. Der Lagerabschlag hebt
  bei einem Short-Bestand die Quotes (höchstens +0,4 %), er drückt sie nicht. Die Wert-Bots kaufen die billigen Aktien,
  der Market Maker verkauft ihnen – daher die Millionen Stück short (ohne Abbau, 62.2).
- Unterbrechungen und Tagesvola folgen daraus: fallender Markt → Vola-Cluster und Leverage → mehr Korridorverletzungen.
  Die Live-Kennzahl 16,25 je Tag enthält eine marktweite Unterbrechung (alle Werte auf einmal); die Tagesverläufe zeigen
  sonst 0–9 je Tag (Mittel ≈ 3).

Neu – Grundton: Je Kanal (Börsenstimmung, Thema, Branche) zählt die wirksame Nettolast mit einem Gedächtnis von
`newsToneDays` (14 Tage Halbwertszeit). Bis zu einer vollen Sättigungsgrenze des Kanals (Börsenstimmung 3,2, Thema 2,4,
Branche 2,0) wirkt alles wie bisher – eine neue Lage kommt voll an. Darüber wirken Meldungen in derselben Richtung mit
1 / (1 + Überhang / 1,5), Gegenmeldungen voll. Gilt für Kurs, Stimmung und Branchenstimmung (alles über die Dämpfung
`a.damp`). Ein Dauerton von 3 : 1 liefert so über 20 Tage nur noch rund ein Sechstel der Nettowirkung (Test
`newsbudget.test.js`). Der Grundton wird gespeichert (`meta.econ.newsTone`) und übersteht Neustarts. Keine eigene
Migration nötig: Nach dem Update baut sich die Dämpfung über die ersten Stunden auf, Stimmungen klingen mit ihrer
Halbwertszeit (2 Tage) ab, die Kurse kehren mit der bestehenden Rückkehr (Halbwertszeit 20 Handelstage) allmählich zum
inneren Wert zurück – ohne Sprung.

Reproduktion `scripts/abwaertsspirale.mjs` (neu): Echtzeit-Kalender, 21 Kalendertage (15 Handelstage), Nachrichtenlage
wie live (je Tag ≈ 15 schlechte und 10 gute Meldungen, Lasten je Kanal wie im Budget-Fenster der Diagnose), Start neutral
bzw. wie live (Stimmung −0,58, Branchenstimmung wie live, Kurse je Branche um den Live-Median unter dem inneren Wert).

| Start neutral, Seeds 1–2, Mittel | ohne Grundton | mit Grundton |
| --- | --- | --- |
| WIBO-10 nach 15 Handelstagen | −10,5 % (−7,6 / −13,3) | +1,1 % (+10,7 / −8,4) |
| Median Kurs/innerer Wert − 1 | −1,6 → −8,9 % (Seed 2 fallend bis −11,5 %) | −1,6 → −1,2 % (0,6 / −2,9) |
| davon fairer Kurs / Ziel der Rückkehr (Seed 2, Wiederholungslauf) | −8,4 % | −3,3 % |
| Tagesvola WIBO-10 | 2,66 % | 1,19 % |
| Vola-Faktor (Median hDay × eigene × Markt) | 2,95 | 1,55 |
| Unterbrechungen je Handelstag | 26,8 (5,3 / 48,4) | 5,8 (0,7 / 10,9) |
| Börsenstimmung am Ende | −0,33 | −0,10 |

| Start wie live, Seeds 1–2, Mittel | Stand 0.179.0 | ohne Grundton | mit Grundton (Weichheit 3, Vorversion) |
| --- | --- | --- | --- |
| WIBO-10 nach 15 Handelstagen | +4,7 % | +2,8 % | +1,7 % |
| Median Kurs/innerer Wert − 1 | −18,9 → −12,6 % | −18,9 → −13,3 % | −18,9 → −13,3 % |
| Tagesvola WIBO-10 / Unterbrechungen je Tag | 1,98 % / 3,2 | 1,62 % / 5,3 | 1,68 % / 2,1 |
| Market Maker, Median Bestand | −3,7 Mio. Stück | −0,15 Mio. | −0,16 Mio. |

Vom Live-Stand aus kehren die Kurse in allen Varianten allmählich zurück (rund 0,4 Pp. Abstand je Handelstag; der Index
schwankt dabei mit einzelnen Tagen bis ±5 %, ohne Sprung zum Start): Bei −19 % überwiegt die Rückkehr den Nachrichtendruck. Ohne Grundton bleibt der
Gleichgewichtsabstand aber bei rund −20 %, aus dem neutralen Start läuft der Markt in die Spirale. Die Messung streut je
Seed stark (dieselbe Lage: Unterbrechungen 0,3 bis 10,9 je Tag); die Unterbrechungen liegen mit Grundton im Mittel noch
über dem Ziel (< 1,5), aber eine Größenordnung unter dem Lauf ohne.

Einstellungen des Live-Servers (nicht geändert): `misSd` 0,08 und `misHalfLifeDays` 45 sind die alten
Echtzeit-Standardwerte vor Abschnitt 60.3 (jetzt 0,04 und 100) – gespeichert, weil das Admin-Menü alle Werte speichert.
Sie passen nicht zum neuen Modell (90 % des Rauschens bleiben dauerhaft; die Fehlbewertung soll klein und langsam sein)
und verdoppeln die verborgene Fehlbewertung. Empfehlung: im Admin-Menü auf 0,04 / 100 setzen oder beide als
`DEFAULT_MOVES` (`game: { misSd: 0.08, misHalfLifeDays: 45 }`) aufnehmen. Wirkung: Die Rückkehrziele bewegen sich
allmählich (Ornstein-Uhlenbeck), kein Kurssprung. Für die Spirale sind sie nicht ursächlich (`mis` im Median nahe 0).

## 63. Stabiler Markt: Unterbrechungen, Lagerabschlag, Abstand zum inneren Wert, reproduzierbarer Dauerlauf (2026-12-15)

Gemessen mit `scripts/abwaertsspirale.mjs` (Echtzeit-Kalender, Nachrichtenlage wie live, 21 Kalendertage = 15
Handelstage, Seeds 1–2) und `scripts/soak.mjs`. „Vorher“ ist der Stand vor diesem Abschnitt, mit denselben Einstellungen.

### 63.1 Messfehler im Reproduktionsskript

`abwaertsspirale.mjs` lief mit `NODE_ENV=test` und `SERVER_DEFAULTS` (cryptovol.mjs). Dort fehlt `botImpactScale` (live
0,1, im Test 1): Die Bots drückten im Skript zehnmal so stark auf die Kurse wie live. Die 5,8 Unterbrechungen je Tag aus
62.6 sind daher zu hoch; mit den Live-Werten sind es 3,1. Neu: `LIVE_DEFAULTS` in `scripts/cryptovol.mjs` (alle Werte, die
sich zwischen Test und Server unterscheiden). Der Test `settings-defaults.test.js` startet die Einstellungen in einem
eigenen Prozess mit `NODE_ENV=production` und vergleicht sie mit `LIVE_DEFAULTS`. Fehlt dort künftig ein Wert, schlägt er fehl.

### 63.2 Unterbrechungen: Ursachen und dynamischer Korridor (`exchange.js corridor`, `corridorVolRef`)

Das Skript zeichnet jetzt jede Unterbrechung auf (alle Werte, nicht nur Aktien): Klasse, Art (statisch/dynamisch/marktweit),
auslösender Bot, ob der innere Wert in den 5 Minuten davor um mindestens 1 % gesprungen ist (`--dump datei` schreibt die
Einzelheiten). Befund vorher (3,1 je Tag):

- **Nur 0,07–0,27 je Tag folgten einer Nachricht.** Der Rest kam aus dem Handel selbst: 70 % dynamisch (3 % gegen den
  letzten Kurs), ausgelöst meist von Rausch-Bots (`noise`).
- **Sprung zwischen Geld und Brief:** Bei unruhigen Nebenwerten (Vola-Faktor hDay × eigene × Markt bis 8–16) und
  Unternehmensanleihen mit hohem Risikoaufschlag ist die Spanne des Market Makers so breit, dass ein Kauf nach einem
  Verkauf am Geld schon 3 % über dem letzten Kurs liegt – ohne jede Nachricht.
- **Vola-Cluster aus der Börsenstimmung:** `newsImpact` hob die Vola jeder Aktie bei jeder Meldung auch für den
  marktweiten Anteil (Stimmung × 0,004 auf alle Aktien). Bei einem dichten Nachrichtenstrom blieb hDay dauerhaft hoch.
- Selten: statische 8 % innerhalb eines Tages bei sehr hohem Vola-Faktor.

Änderungen:

1. **Vola-Anstoß nur aus dem eigenen Anteil** einer Meldung (Firma/Branche), nicht aus der Börsenstimmung (`economy.js`).
2. **Korridor nie enger als die Spanne:** dynamischer und statischer Korridor mindestens 2 × Spanne des Market Makers
   + 1 % Preisschutz der Bots (`BOT_PRICE_PROTECT`). Ein Wechsel von Geld zu Brief löst keinen Halt mehr aus.
3. **Korridor nach Volatilität** (`corridorScale`, neue Einstellung `corridorVolRef` = 0,2, 0 = aus):
   ruhige Werte enger (Faktor Jahresvola ÷ 0,2, mindestens 0,5 – Anleihen und Devisen), Werte in einer unruhigen Phase
   weiter (aktuelle Vola ÷ 2 × Grundvola, 1 bis höchstens 2). Krypto behält den eigenen Faktor (`corridorMult`).
   Eine echte Nachricht über den Korridor löst weiter eine Unterbrechung aus (Test `korridor.test.js`: 6 % Sprung des
   inneren Werts → Halt; 60 Takte ohne Nachricht → keiner).

Verworfene Varianten (15 Handelstage, Seeds 1–2): Korridor voll mit der Vola skaliert (linear oder Wurzel) → 0,05 je Tag,
auch Nachrichten lösten fast nie mehr aus. Fester Korridor + Untergrenze aus der Spanne → 1,35 je Tag, aber 2,2 bzw. 0,5 je
Seed (Rausch-Halts in Vola-Clustern bleiben).

| Unterbrechungen je Handelstag (alle Werte) | vorher | nachher |
| --- | --- | --- |
| Start neutral (Seeds 1 / 2, Mittel) | 1,67 / 4,53 → 3,10 | 0,47 / 0,47 → 0,47 |
| Start wie live (Kurse 19 % unter dem inneren Wert) | 1,27 / 4,27 → 2,77 | 1,67 / 1,60 → 1,63 |
| davon nach einer Nachricht (neutral) | 0,27 / 0,07 | 0 / 0,07 |
| Dauerlauf 20 Tage, Seed 7 (Meldungsflut) | 0,15 | 0,15 |

Live kamen zuletzt 16 je Tag zusammen (davon eine marktweite Unterbrechung mit allen Werten); dort wirken mehr Spieler und
echte Meldungen. Erwartung nach den Messungen: etwa 1–2 je Tag, je nach Lage. Weniger Rausch-Halts in Vola-Clustern,
Nachrichten-Halts bleiben möglich.

### 63.3 Lagerabschlag des Market Makers ohne Sprünge (`bots.js mmSkew`)

Für Rohstoffe, Devisen, Anleihen und ETFs war der Abschlag `Bestand / 20 000`, gekappt je Klasse
(0,4 % × Vola-Anteil). Die Kappung war schon bei einigen Dutzend Stück erreicht: Jeder Vorzeichenwechsel des Bestands
kippte den Abschlag um die doppelte Kappung – Rohstoffe und ETFs 0,8 %, Devisen 0,21 %, Anleihen 0,27 % in einer Minute.
Jetzt wie bei Aktien linear über die Lotgröße des Werts (`MM_SKEW_LOTS_STOCK`), dieselbe Kappung. Krypto unverändert.

| größter Sprung des Abschlags je Minute | vorher | nachher |
| --- | --- | --- |
| Aktien | 0,006 % | 0,006 % |
| Anleihen | 0,267 % | 0,001 % |
| Rohstoffe | 0,800 % | 0,002 % |
| Devisen | 0,213 % | 0,000 % |
| ETFs | 0,800 % | 0,002 % |

| Minutenrenditen der Mitte (Std. / 99,9 % / größte), Start neutral | vorher | nachher |
| --- | --- | --- |
| Aktien | 0,107 / 0,67 / 2,21 % | 0,087 / 0,56 / 2,11 % |
| Anleihen | 0,053 / 0,29 / 0,98 % | 0,050 / 0,27 / 0,96 % |
| Rohstoffe | 0,100 / 0,74 / 3,20 % | 0,081 / 0,42 / 3,02 % |
| Devisen | 0,027 / 0,23 / 0,30 % | 0,019 / 0,08 / 0,29 % |
| ETFs | 0,095 / 0,82 / 1,11 % | 0,069 / 0,40 / 0,94 % |

Die größten Minutenrenditen bei Rohstoffen (3 %) sind Nachrichtensprünge (Erdgas), keine Quotes. Der Bestand des
Market Makers bleibt klein (Median je Aktie 0,005 % der Stückzahl; Start wie live −0,15 Mio. → −0,03 Mio. Stück).

### 63.4 Abstand zum inneren Wert (`economy.js pullGap`, `pullGapRef`)

Der Abstand entsteht fast ganz zwischen fairem Kurs und Ziel der Rückkehr (innerer Wert × e^Fehlbewertung), wie in 62.6.
Im Dauerlauf kommt er aus der Meldungsflut: jeden Abend 25 negative Meldungen, jeden zweiten Morgen 10 weitere,
täglich eine Lieferkettenfolge von −10 % auf Technik. Die Hälfte davon sind keine echten Meldungen und gehen am Budget
und am Grundton vorbei. Der vorübergehende Teil klingt mit `pullHalfLifeDays` (10 Turbo-Tage) ab; bei diesem Tempo
der Meldungen häuft er sich an (20 Tage: Median 20 %, 91 Tage: 35 %). Fehlbewertung `mis` und Kurs/fair sind
klein (|mis| ≈ 5 %, Kurs/fair < 1 %).

Neu: Die Rückkehr wird bei großem Abstand schneller – Faktor 1 + (Abstand ÷ `pullGapRef`)², höchstens 6 (nur Aktien,
nur der Abstand fair ↔ Ziel; die Fehlbewertung selbst bleibt). `pullGapRef` = 0,12: bei 12 % doppelt so schnell, bei 24 %
fünfmal. Kleine Abstände (≤ 4 %) ändern sich kaum (≤ 11 % schneller). Echte Fehlbewertungen bleiben möglich: `mis` wird nicht
angefasst, und eine einzelne Nachricht wirkt wie bisher – sie klingt nur bei großem Abstand rascher ab.

| Abstand Median \|Kurs ÷ innerer Wert − 1\| | vorher | nachher |
| --- | --- | --- |
| Dauerlauf 20 Tage, Seed 7 (größter Tagesmedian) | 20,3 / 20,6 / 18,2 % (34 / 32 / 30 %), je nach Lauf | 12,9 % (19,3 %) |
| Dauerlauf 91 Tage, Seed 11 | 35,3 % (48,7 %) | 12,4 % (17,5 %) |
| normaler Mix 20 Tage, Seed 7 | – | 3,3 % (5,3 %) |
| Spirale Start neutral | −1,6 → −3,1 % (Median \|…\| 3,0 %) | −1,6 → 0,0 % (1,2 %) |
| Spirale Start wie live | −18,9 → −13,9 % | −18,9 → −6,7 % |

Index und Tagesschwankung: Spirale neutral WIBO-10 −0,4 % → +6,4 %, Tagesvola 1,30 % → 1,20 %; Start wie live
+3,2 % → +9,7 %, 1,26 % → 1,48 %. Dauerlauf 20/7 unter der Flut −42,7…−52,7 % → −28,9 %.

### 63.5 Dauerlauf reproduzierbar, Marktprüfungen hart (`test/soak-run.js`, `scripts/soak.mjs --news mix`)

`Date.now` lief im Dauerlauf auf der Wanduhr (Drossel des Meta-Stands, Wirkungsbudget, Zeitstempel). Je nach Rechnerlast
fiel ein Absturz vor oder nach dem letzten gesicherten Meta-Stand; derselbe Startwert ergab −42,7 % oder −52,7 %. Jetzt läuft
`Date.now` auf der Uhr des Laufs. Zwei gleichzeitige Läufe `--days 20 --seed 7` liefern dieselbe Ausgabe (bis auf die Laufzeit).

Zweite Quelle: Kennungen (`uid`: Spieler, Orders, Meldungen) kamen aus `crypto.randomBytes`. Kennungen aus lauter Ziffern
stehen in Objekten vorn, die Reihenfolge änderte sich je Lauf; derselbe Startwert lief so nach 19 Tagen auseinander. Im
Dauerlauf kommen sie jetzt aus dem Startwert (`util.js setUidSource`, nur dort; der Server nutzt weiter `crypto`).

Prüfungen: Der Abstand zum inneren Wert ist jetzt hart (Verstoß ab 30 %). Die Indexrendite bleibt unter der Meldungsflut
ein Hinweis – dort fällt der Index absichtlich. Hart geprüft wird sie in einem neuen Szenario mit normalem Nachrichtenmix
(`--news mix`): gute und schlechte Meldungen gleich häufig und gleich stark, Lieferkettenfolge mit zufälligem Vorzeichen,
keine erzwungene Insolvenz oder Sanierung eines WIBO-10-Werts. Beides kostete den Index auf einen Schlag 10–25 %
(gemessen: Abwicklung eines Standardwerts −24,8 % an einem Tag, Kapitalschnitt mit anschließender Fusion −21,7 %).

| normaler Mix | Indexrendite | Tagesschwankung | Abstand |
| --- | --- | --- | --- |
| 20 Tage, Seed 7 | −4,3 % (z = −1,0) | 2,44 % (14 % p. a.) | 3,3 % |
| 10 Tage, Seeds 1–8 | −0,4 / +24,6 / +5,7 / +3,4 / −4,8 / +5,7 / −6,4 / +3,8 %, Mittel +4,0 % (erwartet +3,4 %) | 2,0–4,0 % | 2,6–4,6 % |

Ein Lauf im normalen Mix fällt also nicht systematisch. Test `src/soakmarkt.test.js` (vier Läufe à 10 Tage, alle
Prüfungen hart, mittlere Rendite über −5 %, Wiederholung mit gleichem Startwert gleich).

Dabei gefunden: Fiel die letzte Aktie einer Branche weg (Insolvenz zu 0 € oder Rückzug), blieb sie im Korb des
Branchen-ETF – der neue Korb war leer, `#rebuild` brach ab (Dauerlauf 91/11: „ETF ETECH enthält eingestellte Aktie“). Jetzt
gehen eingestellte Werte trotzdem aus dem Korb, ihr eingefrorener Wert wird Barbestand (NAV bleibt; `etf.test.js`).

### 63.6 Meta-Stand mit Reserve (`metapack.js`, `causes.js snapshot`)

Über 91 Tage erreichte der Meta-Stand 4 131 kB (über 4 MB an Tag 86). Ohne Kürzung von Sichtbarem:

- **Spaltenform** für Listen gleichartiger Objekte (Umsätze, Chronik, Battles, Pressemitteilungen …): Schlüssel einmal je
  Liste, je Eintrag nur die Werte; Zeitstempel als Abstand zum vorigen Eintrag. Verlustfrei, gleiche Schlüsselreihenfolge.
- **Ursachen der Kursbewegung** gespeichert mit 7 Nachkommastellen (log.) statt 17; angezeigt werden Prozent mit zwei Stellen.

Am Abzug des alten Stands von Tag 91 (einfaches JSON 4 317 kB): Spaltenform 3 569 kB, Ursachen weitere 48 kB weniger.
Das Packen kostet je vollem Stand rund 32 ms statt 25 ms für einfaches JSON (Messrechner, warm).

| Dauerlauf 91 Tage, Seed 11 | vorher | nachher |
| --- | --- | --- |
| größter Meta-Stand | 4 131 kB (Warnung an Tag 86) | 3 518 kB (Reserve 578 kB unter 4 MB) |
| Wachstum zuletzt | 21,9 kB/Tag | 19,3 kB/Tag |
| Index (unter der Flut) / Abstand / Unterbrechungen | −49,1 % / 35,3 % / 0,23 je Tag | −33,2 % / 12,4 % / 0,16 je Tag |

Einstellungen: `corridorVolRef` und `pullGapRef` sind neu – gespeicherte Einstellungen kennen sie nicht, es gelten die
neuen Standardwerte; kein `DEFAULT_MOVES` nötig. Im Test (`NODE_ENV=test`) ist `corridorVolRef` 0 (feste Korridore wie
bisher), damit bestehende Tests ihre Korridore behalten.

## 64. Nachrichtenflut nach Neustarts und Doppelmeldungen (2026-12-17)

Befund am Live-Server (77 Meldungen in 50 Minuten): Nach jedem Neustart (Deploy) ruft der Server alle Feeds einmal auf.
Bisher kamen dabei bis zu 15 Meldungen je Feed in die Liste, insgesamt 15 bis 22 auf einmal. Gedacht war diese erste
Ladung als reine Anzeige, ohne Kurswirkung. Die Anreicherung von Meldungen mit klarem Unterthema (wibonews.js
`enrichNews`) gab vielen davon aber nachträglich eine kleine Wirkung (Stimmung ±0,12 und Branche). Jeder Deploy bewegte
die Kurse also ein wenig. Außerdem erschienen allgemeine Lagemeldungen („Konflikt im Ausland verunsichert die Börse
Wiborien“) mehrmals mit genau derselben Zeile, weil sie keinen Fallschlüssel für Sammelmeldungen haben.

Änderungen:
- **Erster Abruf ohne Wirkung:** `game.addNews` wendet bei `quiet` keine Kurswirkung an und reichert nicht an.
- **Erster Abruf knapp:** Beim ersten Abruf zeigt ein Feed höchstens `PRIME_MAX_PER_FEED` = 3 Meldungen, und nur solche,
  die jünger als `PRIME_MAX_AGE_MS` = 3 h sind (news.js). Die übrigen gelten als gesehen.
- **Gleiche Schlagzeile:** Hat eine sichtbare Meldung der letzten 12 h (`SAME_TITLE_MS`) dieselbe Zeile, ohne Groß- und
  Kleinschreibung und Satzzeichen, wird die neue Meldung zum Nachtrag an der ersten („Zusammengefasst“). Ihre Kurswirkung
  läuft wie bisher durch das Wirkungsbudget.
- **Meldungsgrenze je Stunde:** Die Einstellung `newsShowPerHour` (Markt, Vorgabe 20) begrenzt die sichtbaren echten
  Meldungen je Stunde. Darüber erscheinen nur noch Meldungen mit deutlicher Wirkung (mindestens 0,2). Die übrigen laufen
  unsichtbar wie „still“; ihre Kurswirkung bleibt und ist durch das Wirkungsbudget gedeckelt. Der Admin sieht sie im
  Protokoll der Wiborien-Fassungen mit „Meldungsgrenze je Stunde erreicht“, `stats.gedrosselt` zählt sie.

Kurswirkung im laufenden Betrieb: Unverändert. Mehrere Quellen zur selben Geschichte wirken schon seit Abschnitt 11 nur
einmal voll (Folgemeldungen 0,3 · 0,6^(k−1)), und je Kanal sättigt das Budget über 6 h.

Tests: `src/newsflood.test.js`.

## 65. Paket 5: Personal und Führung in Euro, Geschäftsordnung, Aufsichtsrat (2026-12-20)

Spielerfirmen; Computerfirmen bleiben bitgleich (Test in `src/firmpersonal.test.js`).

**Gehälter des Vorstands in Euro.** Bisher waren Gehalt und Antrittsgeld Anteile am Quartalsgewinn E. Jetzt richten sie
sich nach dem Jahresumsatz (`KEY_BANDS` in firmrules.js): unter 50 Mio. € 180 bis 300 Tsd. €, 50 bis 250 Mio. € 300 bis
600 Tsd. €, darüber 500 Tsd. bis 1,2 Mio. € im Jahr. Die Stärke legt die Stelle im Band fest, Schwerpunkt und
Verhandlung verschieben sie. Sprecher/in des Vorstands +30 % (`KEY_CHAIR`). Antrittsgeld 0 bis 100 % eines
Jahresgehalts (je nach Stärke und Schwerpunkt), dazu Personalberater 30 % (`KEY_HUNTER`), beides sofort aus der Kasse
(Budgetart Personal). Gespräche kosten nichts mehr, es gibt eines je Firmenmonat (`KEY_TALKS`).
Ins Gewinnniveau geht das Gehalt weiter als Anteil (`k.sal`, damit Schattenbuchhaltung und Tagesrechnung unverändert
bleiben): `eurToLevel(Jahresbetrag, E)` = Jahresbetrag / 4 · (1 − 25 % Steuer) / E, höchstens 50 %. Die Wirkung eines
Vorstands ist ebenfalls in Euro gerechnet (`KEY_EFF` · Stärke · Bandmitte: Technik 0,3, Finanzen 0,55, Vertrieb 0,5),
sodass Gehalt und Wirkung bei jeder Firmengröße im selben Verhältnis stehen. Trennung kostet eine halbe Jahresvergütung
Abfindung (Sprecher/in ×1,3), Gegenangebote heben das Gehalt um 25 %.

Migration: Bestehende Vorstände bekommen ein Eurogehalt aus ihrem Band (mit den bisherigen Erhöhungen); der im
Gewinnniveau verbuchte Anteil bleibt, wie er war (`k.migr` = 5), es gibt keinen Sprung.

**Personalplan und Weiterbildung (Belegschaft).** schlank 95 % (Lohn −1 % netto, weil Überstunden und Ausschuss 80 % der
Ersparnis wieder auffressen; Stimmung −6, Fluktuation +3 Prozentpunkte), nach Bedarf, mit Puffer 105 % (Lohn +5 %,
Stimmung +5, Fluktuation −2). Abbau kostet Abfindung (eine halbe Jahreslohnsumme je Kopf, mit Mitbestimmung ×1,25
Sozialplan), Aufbau Einarbeitung (ein Viertel). Weiterbildung: Grundprogramm 500 €, Akademie 1.500 € je Kopf und Jahr,
als laufender Posten Personal; dafür weniger Fluktuation, bessere Stimmung und +1 bzw. +2 Prozentpunkte
Erfolgschance je Projektstufe. Mitbestimmung ab 500 (Drittel) und 2.000 Beschäftigten (Parität).

**Aufsichtsrat ab der Gründung.** Drei Mitglieder aus dem Kreis der Anteilseigner, solange keine Menschen als Mitglieder
eingetragen sind mit Personen aus der Spielwelt besetzt (Vergütung 24, 40 bzw. 80 Tsd. € je Mitglied und Jahr nach
Umsatzklasse, Vorsitz +30 %); mit Mitbestimmung kommen Sitze der Belegschaft dazu. Menschen als Mitglieder sind
unbezahlt. Neue Firmen tragen die Vergütung von Anfang an im Gewinnniveau (Industrie: −1,8 % von E, Technologie
−3,7 %, Grundstoffe −2,3 %); ältere Spielstände hatten sie schon im Gewinnniveau, sie springen nicht. Zustimmungen
zu großen Vorhaben gibt der Rat aus der Spielwelt ohne Wartezeit (Protokoll „npc“).

**Hauptversammlung einmal je Geschäftsjahr** (`firmAgmYearly`): eine zweite im selben Geschäftsjahr ist nicht möglich.

**Geschäftsordnung.** Je Art von Anlass (Krisen, Vorstandsanlässe, Projektstufen, Tarifrunde) eine Vorgabe
vorsichtig, ausgewogen oder mutig. Verstreicht eine Frist, entscheidet die Vorgabe; mit zuständigem Vorstand (sonst
Sprecher/in) sinken Sofort- und Folgekosten um 3 % je Stärke (höchstens 15 %). Eine so entschiedene Frist zählt in der
Note nicht als verpasst. Die Vorgabe ist nie besser als die beste Antwort: ausgewogen nimmt bei Krisen die mittlere
Option, die nach `optionCost` gleich teuer oder teurer ist als die günstigste (in Quartalsgewinnen: Streik bei niedrigem
Kurs-Gewinn-Verhältnis +0,08, Lieferengpass +0,05, Großkunde bei hohem +0,11), Anlässe bekommen die
Standardantwort.

**Nebenbefund Projekte:** Der Ertrag „groß“ steigt von 1,4 auf 1,7 (Faktor auf den Ertrag von „mittel“), vorher lag
„groß“ im Erwartungswert nach Kosten unter „mittel“.

**firmsim** (1 Jahr, 2 Firmen je Strategie, Seeds 1 bis 16, `--set '{"firmAcc":4,"firmAcc4b":true,"firmScStage":4}'`,
Vergleich je Seed gegen „ehrlich“ im selben Lauf):

| Strategie | Mittel | Median | gegen „ehrlich“ je Seed (Mittel ± Standardfehler) | besser in | Note (Punkte) |
|---|---|---|---|---|---|
| ehrlich | +0,1 % | −8,6 % | – | – | 1,41 |
| vorsichtig | −9,0 % | −15,7 % | −9,1 ± 5,1 % | 4/16 | 0,94 |
| macher | −2,8 % | −6,9 % | −2,9 ± 4,7 % | 8/16 | 2,24 |
| personaljaeger | −5,5 % | −3,8 % | −5,6 ± 4,8 % | 6/16 | 2,24 |
| produktpfleger | −3,2 % | −4,3 % | −3,3 ± 5,5 % | 8/16 | 2,14 |
| krisenignorant | −1,5 % | −3,0 % | −1,6 ± 6,1 % | 9/16 | −0,24 |
| fristen (Geschäftsordnung) | −1,5 % | −4,0 % | −1,6 ± 7,6 % | 7/16 | 0,63 |

„Fristen verpassen“ liegt damit gleichauf mit „ehrlich“ (nicht besser, im Rauschen nicht deutlich schlechter) und
genauso wie „krisenignorant“ (0,0 ± 7,9 %); die Note liegt zwischen beiden (0,63 gegen 1,41 und −0,24), weil die nach
Geschäftsordnung entschiedenen Fristen nicht als verpasst zählen, die Antworten aber teurer sind als die beste.

Vorher (Stand 92ad2ab, Seeds 1 bis 8, ohne „fristen“): ehrlich +4,1 %, vorsichtig +2,5 %, macher −2,6 %, personaljaeger −2,7 %, produktpfleger +5,4 %, krisenignorant +1,4 %
(je Seed gegen „ehrlich“, 8 Seeds, Standardfehler 4 bis 9 %). Absolute Renditen zwischen zwei Läufen sind nicht
vergleichbar (anderer Markt durch eine Strategie mehr); die Vergütung des Aufsichtsrats senkt das Gewinnniveau neuer
Firmen um 1,8 bis 3,7 %. Offen: „personaljaeger“ (drei Vorstände) liegt mit −5,6 % etwas tiefer als vorher (−2,7 %),
beides innerhalb des Rauschens; „vorsichtig“ (−9,1 % gegen +2,5 %) ist von Paket 5 nicht direkt betroffen.

Kleinigkeiten: `pf.ctlBook` wird auf 1e-6 statt auf Cent je Skaleneinheit gerundet (sonst blieben bei krummen
Beträgen einige Euro in der Kasse ohne Ursache), und der geschätzte Jahresumsatz ohne Quartalszahlen ist genau das
Vierfache des gerundeten Quartalsumsatzes.

Tests: `src/firmpersonal.test.js`, Paket-5-Tests in `src/firmroles.test.js` und `src/firmgov.test.js`.

## 66. Gesamtprüfung, Paket A: Turbos am Ex-Tag, Liga, Haltefrist, Fondsorders, Bracket-Rest (2026-12-23)

- **Turbos am Ex-Tag** (`derivatives.js exDividend`, aufgerufen aus `exchange.exDividend` vor dem Kursabschlag): Basispreis
  und Schwelle sinken um den tatsächlichen Abschlag, bei Turbos auf den WIBO-10 um dessen Anteil am Index. Der innere Wert
  bleibt gleich, ein Knock-out allein durch den Abschlag ist ausgeschlossen (Tiefstkurse von vor der Anpassung zählen
  nicht gegen die neue Schwelle). Gerundet wird zugunsten der Halter. Optionsscheine bleiben unverändert, ihr Modell zieht
  erwartete Dividenden schon ab. Gemessen über Nacht (Echtzeit, 96 Ex-Tage aus zwölf Läufen, Abstand 3–12 %, Dividende im
  Mittel 0,84 %, Auflauf auf ein volles Quartal gesetzt): vorher Short +11,3 % ± 1,8 und Long −13,8 % ± 1,7, jetzt Short
  −1,5 % ± 1,5 und Long −1,2 % ± 1,4; gewöhnliche Nächte −0,3 % und −1,5 %.
  Offen: Im ersten Quartal einer frischen Welt ist die Dividende erst anteilig im inneren Wert aufgelaufen
  (`divAccStart` = Starttag). Der Kurs holt den ersten Abschlag deshalb bis zur Eröffnung weitgehend auf (90 % bei
  Ex-Tagen bis Tag 12). Betrifft Aktie und Turbo Long, einmalig je Welt; wer hier misst, muss das herausrechnen.
- **Bracket**: Löst Stopp oder Ziel aus, während die Einstiegsorder erst teilweise ausgeführt ist, wird deren Rest
  gestrichen, mit Meldung. Vorher blieb der Rest im Buch und baute nach dem Ausstieg eine neue, ungesicherte Position auf.
- **Liga** (`progress.js #leagueZone`): Auf- und Abstieg nur unter Spielern mit mindestens `minTradesRanked` Trades; auch die
  Zahl der Auf- und Absteiger richtet sich nach ihnen. Untätige behalten ihre Stufe und stehen ohne Platz unter der
  Tabelle. Vorher schützten Untätige mit 0 % in Verlustsaisons sich selbst und schoben Aktive in den Abstieg.
- **Haltefrist und andere Fristen „eine Saison“** (`game/consts.js seasonTradingDays`): `seasonDays` zählt in Echtzeit
  Kalendertage. Haltefrist der Gründer, Sperre von Logos und Saisonspanne im Porträt rechnen jetzt mit 63 statt 91
  Handelstagen. Laufende zu lange Fristen werden beim Laden gekürzt, nie verlängert.
- **Fondsorders**: siehe Abschnitt 55.2 (Käufe je Wert und Handelstag zusammen).
- **Hauptversammlung einer Spielerfirma** findet am angekündigten Tag statt, unabhängig von `agmMaxOpen`; ein Termin nach
  dem Saisonende bleibt bestehen.

Tests: `turboexdiv`, `bracketrest`, `ligawertung`, `haltefrist`, `hvtermin`, `clanvotes`, `hilfezahlen`.

## 67. Gesamtprüfung, Paket B: Rechnen und Daten (2026-12-23)

**Tippspiel.** Ganze Punkte verschoben den Erwartungswert je Sicherheit; jetzt eine Nachkommastelle (Ja/Nein mit 10
Grundpunkten: +3,6/−4,4, +7,5/−12,5, +9,6/−22,4). Die Zahlenfrage wurde gegen 50 % gewertet, obwohl mehr Firmen den Konsens
übertreffen. Gemessen (2 Seeds × 320 Handelstage, 702 Quartalsberichte der Computerfirmen, Stand am Abend vorher):

| | Seed 7 | Seed 8 |
|---|---|---|
| alle Firmen | 58,4 ± 2,6 % (358) | 59,6 ± 2,6 % (344) |
| ohne Gewinnwarnung | 63,3 ± 2,7 % (330) | 67,4 ± 2,7 % (304) |
| nach Gewinnwarnung | 0 % (28) | 0 % (40) |

Daher `EARN_BASE` 0,65 und `WARN_BASE` 0,05 (nicht 0, damit die Punkte einer Überraschung endlich bleiben), je nach Lage beim Tipp. Erfahrung:
`TIP_XP` 3 je gewertetem Tipp und 3 je Treffer, vorher so viel wie die Pluspunkte (Zinsfrage gegen die Erwartung bis 27).

**Gewinn je Aktie** wird vierstellig gespeichert (vorher Cent). Bei Aktien um 5 € war ein Cent je Quartal bis zu 15 % des
Gewinns; kleine Kapitalmaßnahmen verschwanden in der Rundung. Dividenden bleiben Cent-Beträge. Bestehende Stände behalten ihre
Werte und rechnen ab dem nächsten Quartal genauer. Die Vergleichswerte in `test/fixtures/prt2-before.json` sind dafür neu
erzeugt (Startquartale höchstens einen halben Cent anders, danach andere Zufallswege durch die genauere Fortschreibung).

**Sharpe** rechnet gegen den Guthabenzins, mit Mindestschwankung 2 % p. a. (`SHARPE_VOL_MIN`) und ab 20 Handelstagen (Zeitraffer 5).
**Clan-Rangliste** nach mittlerer Wertungsrendite, Rang ab drei gewerteten Mitgliedern (`CLAN_MIN_RANKED`). Beides gilt in einer
laufenden Saison erst ab der nächsten (`rules2From`). **Elo:** Der Index-Bot hat fest 1.000 Punkte statt der Wertung des Gegners;
vorher brachte ein Sieg gegen ihn auch bei hoher Wertung +16. **RSI** der Listen nach Wilder wie im Chart.

**Note der Spielerfirmen:** Obergrenze nach Größe (`credit.sizeFloor`): bis 50 Mio. € EBITDA höchstens BBB+, bis 500 Mio. € log-linear
auf AAA. Bessere Noten in laufenden Spielständen bleiben (`bs.szCap`) und folgen nur nach unten. Bewertung: Noten im
Investment Grade ändern den inneren Wert nicht (`equityPenalty`), teurer werden nur neue Anleihen und Kredite.

**Fusion:** drei Viertel der abgegebenen Stimmen (`MERGER_MAJ`). Bei Computerfirmen bleibt es bei der Wahrscheinlichkeit aus
`mergerFailProb`; bei Spielerfirmen als Ziel stimmt der Streubesitz bei 20 % Aufschlag im Mittel zu 80 % zu (vorher 55 % bei
einfacher Mehrheit), ohne Empfehlung kommt die Fusion damit wie bisher in rund zwei von drei Fällen zustande. Angekündigte
Fusionen behalten die einfache Mehrheit.

**Computerfirmen:** Beschäftigte von RADL, SOLR, ZLPF, BIOV, NRLN und PLTN sowie Marge und damit Umsatz von RADL
(`MARGIN_BY_SYMBOL`, 9 % statt rund 3 %) passen jetzt zu Umsatz und Branche. Gewinn, Konsens, innerer Wert und Kurs bleiben gleich.

Tests: `src/rechenregeln.test.js`.

## 68. Gesamtprüfung, Paket D: Balancing (2026-12-23)

Ziel, Kennzahlen und Startwerte standen vor den Endmessungen fest. Abgestimmt wurde auf anderen Startwerten als bestätigt. „Punkte“
sind Prozentpunkte des Startgelds je Saison gegenüber „ETF auf alle Aktien halten“, SE ist der Standardfehler über die Startwerte.

### Rohstoffe, Dollar, WiboCoin: wanderndes Niveau

**Vorher:** Öl, Gas, Gold, Weizen, Dollar und WiboCoin kehrten immer zu ihrem festen Startwert zurück, Gas stieg jeden Winter
planbar. „Billig kaufen, teuer verkaufen“ war deshalb eine sichere Quelle.

**Jetzt** (`src/assets.js`): Der Preis kehrt zu einem Niveau zurück, das selbst wandert (`asset.lvl`). Von jeder Abweichung, die
abklingt, bleibt ein Teil dauerhaft: Drift 0,90, Schocks, Hype und Meldungen 0,85, Grundrauschen 0,85 (`PERM_*`). Die Schwankung je
Tag bleibt gleich. Der planbare Verlauf übers Jahr (Heizsaison, Ernte) steckt im Terminaufschlag: Gehandelt wird der Terminkontrakt,
der Spotpreis steht daneben. Dasselbe gilt für Turbos, sie folgen dem Terminkontrakt.

- **Üblicher Meldungsfluss zählt nicht als dauerhaft** (`keepFlow`, gleitendes Mittel mit 120 Tagen Halbwertszeit): Die simulierten
  Ölmeldungen sind im Mittel negativ. Ohne diese Regel fiel Öl um rund 0,35 (log.) je Jahr.
- **Leitplanke:** Jenseits von `LEVEL_FREE` (log. 0,9; Weizen 0,6; Dollar 0,25) zieht es das Niveau um 1 % je Tag zurück.
- **Kopplung:** Inflation, Firmengewinne und Haushalt sehen nur die Abweichung vom wandernden Niveau (`dev`). Sie verhält sich wie
  früher die Abweichung vom Startwert. Absicherungen der Spielerfirmen rechnen den Terminpreis mit `assets.forward`.
- **Laufende Spielstände:** Das Niveau startet beim Laden so, dass Kurs und innerer Wert gleich bleiben (`migrateLevel`).

Volle Läufe, je 3 Spieljahre (alt: 15 Startwerte, neu: 8, alle gepaart: 611–618), Ziel höchstens +2 Punkte je Saison:

| Strategie | alt | neu | gepaart neu − alt |
|---|---|---|---|
| kennt die Startwerte, kauft billig, verkauft teuer | +6,4 (SE 0,3) | −0,2 (SE 0,9) | −6,0 (SE 1,0) |
| kennt die Startwerte, nur Käufe | +4,8 (SE 0,3) | +0,7 (SE 0,7) | −3,8 (SE 0,9) |
| nur Kurshistorie (252 Tage), nur Käufe | +3,8 (SE 0,4) | −0,1 (SE 0,8) | −3,5 (SE 1,1) |
| nur Kurshistorie, mit Shorts | +4,5 (SE 0,4) | −1,1 (SE 1,1) | −5,1 (SE 1,2) |
| Gas vor dem Winter | +2,2 (SE 0,3) | +0,2 (SE 0,8) | −1,7 (SE 0,9) |
| Trendfolge 60 Tage | −4,3 (SE 0,5) | +0,8 (SE 0,4) | +5,3 (SE 0,7) |

Schwankung je Jahr wie vorher (Öl 41/42 %, Gas 64/65 %, Gold 16/17 %, WiboCoin 73/78 %). Leitzins, Inflation, Arbeitslosigkeit,
Wachstum, Haushalt und Indexanstieg unterscheiden sich nicht nachweisbar, ebenso der Gleichlauf von Energieaktien mit Öl und Gas. Der Index
schwankte etwas weniger (19,6 statt 21,2 % je Jahr, Unterschied SE 0,8), vermutlich wegen der selteneren Fusionen. Kein Rohstoff
driftet nachweisbar. Kursspannen in 3 Jahren (Vielfaches des Startkurses): Öl 0,33–2,8, Gas 0,19–4,2, Gold 0,56–1,7, WiboCoin 0,13–6,8.

**Grenze:** Ein Preis, der über Jahrzehnte in einem Band bleibt, wirft bei hoher Schwankung im Mittel etwas ab (rund σ²/2 je Jahr).
Für WiboCoin ist das viel. Im Tagesmodell brachte die Kenntnis der Startwerte nach 40 Jahren ohne Neustart rund 3,8 Punkte je Saison
vor Gebühren, in den ersten drei Jahren rund 2. Ganz weg ginge das nur mit Haltekosten (Rollverlust).
99 % der Kurse lagen im selben Modell über 40 Jahre zwischen: Öl 0,25 und 3,3, Gas 0,19 und 3,8, Gold 0,31 und 2,9, WiboCoin 0,09
und 6 (Vielfaches des Startkurses). Das vorab gesetzte Band 1/6 bis 6 hält WiboCoin nach unten damit nicht ein.

### Anteilswert nicht notierter Firmen

Regel und Begründung: FIRMA-BUCHHALTUNG.md, Abschnitt 26. Der Anteilswert folgt zu 75 % einem marktnahen Wert mit Schwankung, zu
25 % dem Buchwert. Vorteil des Börsengangs: 0,5 Prozentpunkte weniger Zins (`firmListedKdPp`).

2 Spieljahre, 3 Firmen je Strategie, Rendite in Prozentpunkten gegen „Ehrlich“, gepaart je Startwert. Leitplanke: keine Strategie
mehr als 5 Punkte vorn bei t über 2.

| Strategie | alt, 801–808 | neu, 801–808 |
|---|---|---|
| Startup schüttet aus | +3,5 (SE 6,0) | −4,2 (SE 6,2) |
| Nachschuss und Ausschüttung | −9,5 (SE 8,4) | −10,7 (SE 7,8) |
| bleibt nicht notiert | +6,0 (SE 5,8) | +12,9 (SE 8,0) |
| Pump | +12,7 (SE 12,0) | −13,0 (SE 7,8) |
| Holding | −5,1 (SE 2,9) | −1,0 (SE 9,8) |

„Bleibt nicht notiert“ lag neu auffällig hoch, deshalb acht weitere Startwerte (809–816): −2,4 (SE 9,4), alle 16 zusammen +5,2 (SE 6,3).
Die Leitplanke hält. **Nicht nachgewiesen** ist, dass die neue Bewertung den Vorteil gesenkt hat: Der frühere Befund (rund +30, auf
701–703 ebenso) zeigte sich auf 801–808 schon mit der alten Regel nicht. Nicht notierte gegen notierte Strategien, neu minus alt: +6,5 (SE 10,9).
Ein Vorteil unter etwa 13 Punkten in zwei Jahren wäre mit dieser Zahl von Läufen nicht erkennbar.

### Wertung, Analysten

`scoreRiskK` 2 → 3, `scoreFreeVol` 2 → 1,25 %. Eine laufende Saison endet nach alter Regel (`risk2From`). Gespeicherte alte Vorgaben
werden angehoben, eigene Werte der Spielleitung bleiben. Die Rangliste „Alle Saisons“ steht jetzt direkt neben „Gesamt“, in der
Karriere steht die mittlere Wertungsrendite.

Podestanteile bei 37 Teilnehmern in 84 Saisonabschnitten (Startwerte 901–906), dieselben Verläufe nach alter und neuer Formel:

| Strategie | k 2, frei 2 % | k 3, frei 1,25 % |
|---|---|---|
| Turbo Faktor 5 | 7,7 % | 2,1 % |
| Turbo Faktor 3 | 17,1 % | 10,3 % |
| 1–2 zufällige Aktien | 15,3 % | 10,1 % |
| 5 zufällige Aktien | 9,8 % | 14,3 % |
| ETF halten | 0 % | 2,4 % |
| höchste Kursziele | 2,1 % | 2,4 % |

Bei Zufall bekäme jeder 8,1 %. ETF und Kursziele bleiben auch neu darunter: Eine einzelne Saison belohnt weiter Streuung nach oben.

**Kursziele nicht geändert.** Ziel war ein Informationswert von 1 bis 2 Punkten je Saison (10 höchste Abstände zum Kursziel, alle 10
Tage neu, gegen ETF). Heute sind es −1,1 (SE 1,0). Selbst wer den inneren Wert genau kennt, kommt nur auf +2,3 (SE 1,1). Höhere
Gewichte des inneren Werts bei üblicher Staffelung lagen zwischen −1,6 und −1,2 (SE 0,8–1,3), tägliche, fast fehlerfreie Kursziele bei +0,2 (SE 0,6).
Das Ziel ist so nicht erreichbar, ohne die Staffelung aus Abschnitt 60 aufzugeben. Hilfe und Glossar sagen jetzt, was Kursziele sind und was nicht.

### Börsengänge und Einstieg

- **Zeichnung:** alle offenen Zeichnungen einer Person zusammen höchstens 10 % des Depotwerts (`ipoMaxPct`), geprüft im Server und
  damit auch über MCP. Ältere Zeichnungen darüber bleiben, sie lassen sich nur verkleinern.
- **Eigene Firma:** Stufe 8, 10 Trades und 10 Handelstage (`unlFirm*`, Tabelle 4). Wer gegründet oder freigeschaltet hat, behält das.
- **Tagesaufgaben:** höchstens eine reine Klickaufgabe je Tag (`CLICK_MAX`). An Tagen ohne Handel können es dadurch zwei statt drei
  Aufgaben sein.

Wer jede Emission zeichnet und am ersten Handelstag verkauft, kam gegen den ETF alt auf +1,3 Punkte je Saison (SE 0,4), neu auf
+0,05 (SE 0,1), gepaart −1,0 (SE 0,5).

### Insolvenzen von Computerfirmen

`src/npcdistress.js`: Im Mittel alle 300 Handelstage gerät eine Firma mit Note BB oder schlechter in Zahlungsschwierigkeiten. Meldung
und Nachricht an Halter nennen Frist (25 Handelstage) und Chance (50 %). Danach folgt Insolvenz oder Rettung. Kurs und Anleihe
entsprechen vom ersten Tag an dem Erwartungswert. Aktie 0 €, Anleihen zum Restwert, Hebelprodukte werden abgerechnet, Index und
ETFs verlieren das Gewicht der Firma. Zufall nur aus einem Hash, die übrigen Zufallsfolgen bleiben. Fusionen: `mergerEveryDays` 45 → 100.

Tagesmodell, je 3 Spieljahre, Ziel 0,3 bis 0,8 Insolvenzen je Jahr (alt 20 Startwerte, neu 30 andere, nicht zum Abstimmen benutzt):

| je Spieljahr | alt | neu |
|---|---|---|
| Warnungen | 0 | 1,06 (SE 0,06) |
| Insolvenzen | 0,07 (SE 0,03) | 0,51 (SE 0,05), alle mit Warnung |
| Fusionen | 4,8 (SE 0,1) | 2,0 (SE 0,1) |
| Übernahmen | 0,8 (SE 0,1) | 0,8 (SE 0,1) |
| Aktien nach 3 Jahren | 66 | 71 |

### Limit-Programme auf Nebenwerten: Umsatzzuschlag

Programme, die bei Nebenwerten dauernd beide Seiten einen Tick besser stellen, 10 Handelstage, Vorsprung gegen „ETF halten“ in
Prozentpunkten. Geplant waren 8 Startwerte. Weil die Werte stark streuten, kamen 8 dazu (1002–1017). Schwelle: über +5 bei t über 2.

| Programm | ohne Zuschlag (16) | mit Zuschlag (8 neue, 1020–1027) |
|---|---|---|
| 3 Werte, höchstens 4 Befehle je Minute | **+8,0 (SE 3,6)** | −9,9 (SE 4,1) |
| 6 Werte, höchstens 10 Befehle je Minute (MCP-Grenze) | +10,0 (SE 6,2) | −28,2 (SE 2,2) |
| 20 Werte, ohne Grenze | +21,3 (SE 14,3), einmal +174 | −89,7 (SE 3,1) |

Nur das langsamste Programm überschritt die Schwelle (t 2,2), knapp und nach Verlängerung der Messung. In unruhigen Wochen gewannen aber alle drei
deutlich. Sie schlugen ihr Depot dabei 100- bis 1000-mal am Tag um und verdienten 0,3 bis 1,8 Basispunkte vom Umsatz.

**Regel** (`exchange.js turnoverOver`): Umsatz eines Handelstags über dem 10-Fachen des Depotwerts (`turnoverFree`) kostet zusätzlich
0,02 % (`turnoverFee`). Eine Meldung am Tag weist darauf hin. Nicht gemessen: ein Programm, das an der Grenze aufhört. Bei höchstens 1,8
Basispunkten Gewinn blieben ihm in 10 Tagen rund 2 % vom Depotwert.

### Gewinn je Aktie vierstellig (0.257.0 gegen 0.258.0, nur gemessen)

Keine systematische Verschiebung günstiger Aktien
nachweisbar. Tagesmodell, 30 Startwerte, ein Jahr, mittlere log. Änderung: Konsens unter 10 € −0,2 % (SE 4,0), ab 10 € −1,0 % (SE 0,7);
innerer Wert unter 10 € −0,3 % (SE 4,0), ab 10 € −1,2 % (SE 0,7). In vollen Läufen (6 Startwerte, 3–6 günstige Aktien je Lauf) lagen
günstige Aktien nach einem Jahr 10,6 % (SE 3,8) höher, nach eineinhalb Jahren 2,7 % (SE 18) tiefer. Wenige Prozent wären so nicht erkennbar.

Tests: `src/balancing68.test.js`, `src/npcdistress.test.js`.
