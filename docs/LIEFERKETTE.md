# Lieferkette: Produkte, Einkauf, Lager und Logistik, Vertrieb, Rollen (Stufen 0–4)

Entwurf für eine neue Ebene der Spielerfirmen: Was eine Firma herstellt, woraus, bei wem sie einkauft, wo sie lagert,
wie die Ware zum Kunden kommt und wer im Gründerteam darüber entscheidet. Dazu eine vereinfachte Fassung für die
Computerfirmen (NPC) mit gemeinsamen Einkaufsindizes, die auch echte Lieferketten-Schlagzeilen aufnehmen.

Dieses Dokument ist die Vorlage für die Umsetzung. Jede Stufe ist so beschrieben, dass sie allein gebaut, getestet und
ausgeliefert werden kann; Abschnitt 9 sagt, was eine Stufe für die nächste vorbereiten muss. Alle Namen von Firmen,
Personen, Orten und Behörden sind frei erfunden. Zahlen sind Startwerte für die Messläufe (`scripts/firmsim.mjs`,
`scripts/balance*.mjs`), nicht endgültig; jede Zahl steht als Einstellung in `settings.js` (Abschnitt 10).

Inhalt

1. Leitplanken aus dem bestehenden Spiel
2. Gemeinsame Grundlagen aller Stufen (Zustand, Zufall, Einkaufsindizes, Entscheidungen, Abweichungsrechnung, Insider)
3. Stufe 0: Produkte mit Stückliste, Preisklasse, Absatz, Lagerart, Qualität und Nachfolger
4. Stufe 1: Einkauf
5. Stufe 2: Lager und Logistik, Kapitalbindung
6. Stufe 3: Vertrieb
7. Stufe 4: Rollen im Gründerteam, Handel zwischen Spielerfirmen
8. Computerfirmen: vereinfachte Lieferkette und echte Schlagzeilen
9. Zusammenspiel der Stufen
10. Einstellungen
11. Tests und Dauerlauf-Invarianten
12. Dateien
13. Risiken beim Ausbalancieren
14. Offene Fragen

---

## 1. Leitplanken aus dem bestehenden Spiel

Diese Regeln gelten für jede Stufe; Abweichungen sind Fehler.

| Regel | Woher | Folge für die Lieferkette |
|---|---|---|
| Wirkung nur über Firmenkasse (`firmops.book`), Gewinnniveau (`firmops.level`) und Neubewertung (`firmops.mut`), nie auf den Kurs | `firmops.js` Kopf, `firmrules.js` Kopf | Jede Buchung geht über `C.mut(F, pf, s, () => C.book(...)/C.level(...), why)` mit einer Ursache für die Gewinnbrücke (`firminfo.BRIDGE`) |
| Maßeinheit ist der Quartalsgewinn E (`C.qE(s)`) | `firmrules.js` Kopf | Alle Kosten und Wirkungen in Vielfachen von E bzw. als relative Änderung des Gewinnniveaus |
| Keine Drift | Test „Großkunden … keine Drift“ (`firmpaket1.test.js`), `npcproducts.js` (`zeroDown`) | Jede Zufallsmechanik hat unter der Standardpolitik (Autopilot) den Erwartungswert 0; Versicherungen kosten etwa, was sie im Mittel ersparen |
| Insiderinformation bis zur Ad-hoc-Meldung | `firmclients.insideShift`, `firmlabor.strike`, `firmgov.insidePending`, `firmmodel.INSIDE` | Wesentliche Ereignisse bei notierten Firmen ändern nur die wahre Erwartung (`f.gbias`) und legen `pf.inside` an |
| Asynchrones Spiel am Telefon | `firmclients.day` (Frist, sonst „halten“), `firmpaket1` „Mein Tag“ | Jede Entscheidung hat Frist und Vorgabe, ein bis zwei Fingertipps, Eintrag in „Mein Tag“ |
| Fester Zufall ohne `Math.random` | `npcproducts.js` (`hash32`, `hrand`, `dice`) | Alles Neue würfelt mit `hrand(seed, …)`; bestehende `Math.random`-Aufrufe bleiben in Zahl und Reihenfolge gleich |
| Einstellungen mit Schema | `settings.js` | Jede Zahl als `[Vorgabe, { group, label, unit, min, max }]` |
| Spielstände ziehen ohne Sprung nach | `firmdepth.migrate`, `firmesg.ensure` („Startwert = heutiges Ziel“) | Migration so, dass Gewinnniveau, Kasse und Bilanz beim Umstellen unverändert bleiben |
| Diagnose und Admin | `diagsections.js registerDiagnose`, `firm.js adminView` (`ctl: {...}`) | Neue Abschnitte und Spalten, Admin-Rücknahme wo sinnvoll |
| Dauerlauf | `scripts/soak.mjs`, `test/soak-run.js`, `invchecks.js CHECKS` | Neue Invarianten (Abschnitt 11.7) |
| Fairness zwischen Spielern | `firm.js` Kopf, `firmmarket.closeness`, `firmmarket.partner` (Lieferverträge ±2 %, Freunde/Clan nur Marktpreis, gleicher Anschluss verboten) | Kein Weg, über Lieferkette oder Handel Wert zwischen Mitspielern zu verschieben |

Bestehende Bausteine, an die angeschlossen wird (nicht neu erfinden):

- Produkte mit Lebenszyklus: `firmdepth.js` Abschnitt 5 (`launch`, `step`, `quarterProducts`, `migrate`), Regeln
  `firmrules.js` Abschnitt 9 (`PROD_PEAK`, `PROD_MAX = 4`, `PROD_MATURE`, `PROD_CARE`, `prodCurve`, `PHASES`).
- Energie und Dollar: `firmops.quarterEnergy`, `R.ENERGY`, `R.energyCost`, `R.COST_BASE = 3`; Absicherung
  `firmops.hedge`, `R.HEDGE`, `R.forward`, `R.HEDGE_FEE`; Preisschocks `firmrisk.js` (`SHOCK`, `openRisk`, `coverOf`).
- Rohstoffe am Markt: `assets.js` (`OEL`, `GAS`, `WEIZ`, `GOLD` mit `kind: 'commodity'`, `USD`), `assets.ext()`.
- Großkunden: `firmclients.js` (`CL`, `satTarget`, `keepP`, `newP`, `insideShift`, `seeded`, `clientName`).
- Krisen: `R.CRISES` (u. a. `lieferengpass`, `rueckruf`), `firmops.openCrisis`.
- Branchen-Lieferketten am Markt: `economy.SUPPLY`, `economy.cascade` (Kursebene, bleibt unverändert).
- Lieferverträge zwischen Spielerfirmen: `firmmarket.partner` (`kind: 'supply'`), `firmnet.js` (Lieferketten-Aufschlag,
  Ausfall bei Insolvenz, `netDefaultCapPct`).
- Standorte: `pf.sites`, `R.REGIONS`, `R.SITE_MAX = 3`, `R.SITE_RUN`; Karte `public/js/art/geodata.js` (`REGIONS`,
  `ORTE`), `geopaths.js` (`CITIES`), `roads.js`, `server/src/geo.js` (`geoView`: Wetter, Streiks).
- Wetter: `offtext/kontext.js wetter(y, m, d, region)` (fest je Tag und Region; `art`: u. a. `stuermisch`,
  `verschneit`, `frostig`, `gewittrig`, `neblig`, `regnerisch`).
- Streiks: `firmlabor.js` (eigene Firma), `population.js` (`strikes: [{sector, until, size}]`).
- Verantwortungs-Rating: `firmesg.target` (Teile Energie, Belegschaft, Krisen).
- Ausland: `firmabroad.js` (`COUNTRIES`, Wechselkurse, Zölle).
- Ausschreibungen und Staatsaufträge: `firmmarket.js` (`F.tenders`, `pf.contracts`).
- Schlüsselpersonen: `R.KEY_ROLES` (`technik`, `finanzen`, `vertrieb`), `firmdepth.makeCands`, `addKey`, `R.keySalary`.
- Budget: `firmplay.js` (`gate`, `spend`, `charge`, `BUDGET_KINDS`).
- Gewinnbrücke und Kassenbrücke: `firminfo.js` (`BRIDGE`, `track`, `cashView`), „Mein Tag“: `registerTodo`.
- KI-Texte mit Vorlage und Offline-Textmaschine: `firmai.js` (Grundsätze im Kopf), `offtext/`.
- Computerfirmen: `npcproducts.js` (Ereignisse, `addPolicyEffect`, `zeroDown`), `npcrss.js` (echte Schlagzeilen),
  `newsanalysis.js` (Thema `supply` von −1 bis 1).

---

## 2. Gemeinsame Grundlagen aller Stufen

### 2.1 Zustand

An der Firma ein Behälter `pf.sc` (für „supply chain“; im Code kurz, in der Oberfläche immer „Lieferkette“):

```js
pf.sc = {
  v: 1,                 // Stand des Zustands (Migrationen je Stufe erhöhen ihn)
  stage: 0,             // höchste aktive Stufe für diese Firma (Spielleitung kann Stufen global schalten)
  auto: { einkauf: 'vorschlag', logistik: 'vorschlag', vertrieb: 'vorschlag' },   // 'vorschlag' | 'ruhe' (Abschnitt 2.5)
  dec: [],              // offene Entscheidungen (Abschnitt 2.4)
  log: [],              // letzte 20 Ereignisse {day, area, kind, text, eff}
  ledger: { einkauf: 0, logistik: 0, vertrieb: 0 },   // Summe der Buchungen je Bereich (€ Firmenkapital), Prüfsumme
  hist: [],             // je Quartalsbericht: Abweichungsrechnung (Abschnitt 2.6), höchstens 8
  // Stufe 1: sup, stock, plan; Stufe 2: wh, net, fleet, otif; Stufe 3: pipe, chan, ar; Stufe 4: roles, b2b
};
```

Spielweiter Zustand in `F.sc` (gespeichert mit `meta:firm` wie `F.plus` und `F.net`): `{ seed, week: {pfId: n} }`.
Die Einkaufsindizes liegen außerhalb der Spielerfirmen in `g.scIndex` (eigener Meta-Schlüssel `meta:scIndex`),
weil Computerfirmen sie mitbenutzen (Abschnitt 2.3, 8).

### 2.2 Fester Zufall

`scRand(F, pf, ...teile) = hrand(F.sc.seed, pf.id, ...teile)` mit `hrand` aus `npcproducts.js`; Normalverteilung per
Box-Muller aus zwei `hrand`-Werten (`scNormal(key)`). Kein `Math.random`, kein `gauss()` aus `util.js`. Wo eine Stufe
einen bestehenden `Math.random`-Zug ersetzt (Abschnitt 6.9: Neukunden in `firmclients.quarter`), wird der alte Zug
trotzdem ausgeführt und verworfen, damit die Folge aller übrigen Zufallswerte gleich bleibt.

Schlüssel je Würfel: Tag, Firma, Bereich, Objekt, Zweck, z. B. `scRand(F, pf, 'sup', sup.id, g.day, 'teilausfall')`.
Damit ist jedes Ereignis wiederholbar (Tests, Admin-Nachstellung) und unabhängig von der Reihenfolge der Firmen.

### 2.3 Einkaufsindizes (`server/src/scindex.js`, Klasse `ScIndex`)

Ein Index je Vorproduktgruppe, gemeinsam für Spielerfirmen und Computerfirmen. Wert `x_i` ist die relative
Preisabweichung vom Bezugspreis (0 = üblich, +0,2 = 20 % teurer). Preise wirken **linear** in `x_i`, damit der
Erwartungswert der Kosten genau dem Bezugspreis entspricht (wie `R.energyCost`, das die Abweichung linear nimmt).

Täglich (vor dem Handel, nach `assets.step`):

```
own_i  ← own_i · a_i + s_i · z          a_i = 0,5^(1/Halbwertszeit_i),  s_i = σ_i · √(1 − a_i²),  z = scNormal(seed|i|Tag)
shk_i  ← shk_i · 0,5^(1/30) + Sprung    Sprung mit Wahrscheinlichkeit pAuf/qd bzw. pAb/qd (Tabelle), sonst 0
rss_i  ← rss_i · 0,5^(1/20) + Impuls − Grundton_i     (Abschnitt 8.3)
x_i    = clamp(own_i + shk_i + rss_i + Kopplung_i, −0,5, +0,8)
```

`σ_i` ist die Schwankung im Gleichgewicht. Sprünge sind so gewählt, dass `pAuf · Auf = pAb · Ab` (Mittel 0):
Engpässe kommen seltener, aber heftiger; Überangebote häufiger, aber milder.

| Index | Bezeichnung | Halbwertszeit (Handelstage) | σ | pAuf je Quartal | Auf | pAb je Quartal | Ab | Kopplung | gebucht über |
|---|---|---|---|---|---|---|---|---|---|
| `stahl` | Stahl und Metalle | 60 | 0,10 | 0,05 | +0,30 | 0,075 | −0,20 | – | Einkauf |
| `chips` | Halbleiter und Elektronik | 45 | 0,12 | 0,06 | +0,40 | 0,09 | −0,267 | – | Einkauf |
| `chemie` | Chemie und Kunststoffe | 45 | 0,10 | 0,05 | +0,30 | 0,075 | −0,20 | – | Einkauf |
| `zellen` | Batteriezellen | 60 | 0,12 | 0,06 | +0,35 | 0,09 | −0,233 | – | Einkauf |
| `teile` | Komponenten und Zukaufteile | 45 | 0,08 | 0,04 | +0,25 | 0,06 | −0,167 | 0,5 × `stahl` | Einkauf |
| `wirkstoff` | Wirkstoffe und Laborbedarf | 90 | 0,06 | 0,03 | +0,30 | 0,045 | −0,20 | – | Einkauf |
| `papier` | Papier und Verpackung | 60 | 0,08 | 0,04 | +0,20 | 0,06 | −0,133 | – | Einkauf |
| `bau` | Baustoffe | 90 | 0,06 | 0,03 | +0,20 | 0,045 | −0,133 | – | Einkauf |
| `lizenz` | Software, Lizenzen und Rechte | 120 | 0,03 | 0,02 | +0,15 | 0,03 | −0,10 | – | Einkauf |
| `rechen` | Rechenzentrum und Cloud | 90 | 0,05 | 0,03 | +0,20 | 0,045 | −0,133 | – | Einkauf |
| `netz` | Netzentgelte | – | – | – | – | – | – | Stufe je Saisonstart ±0–4 % (fest aus Hash), Mittel 0 | Einkauf |
| `fracht` | Frachtraten | 30 | 0,15 | 0,06 | +0,50 | 0,09 | −0,333 | – | Logistik (Stufe 2) |
| `agrar` | Agrarrohstoffe | – | – | – | – | – | – | = Weizen (`assets.ext().wheat`) | nur Anzeige: steckt schon in `SECTORS.consumer.wheat` |
| `strom`, `gas`, `oel` | Energie | – | – | – | – | – | – | `firmops.energyDev` | nur Anzeige: steckt schon in `quarterEnergy` |

**Kein Preis wird zweimal gebucht.** Vorprodukte, deren Preis schon heute über Energie (`quarterEnergy`,
`R.ENERGY`) oder über die Branchenempfindlichkeit der Fundamentaldaten (`SECTORS.oil/gas/wheat`) wirkt, stehen
in der Stückliste mit `via: 'energie'` bzw. `via: 'makro'`. Sie werden angezeigt (Stückliste, Einkaufsindex), ihre
Preisabweichung bucht die Lieferkette aber nicht. Ausfälle von Lieferanten betreffen sie trotzdem (Menge, nicht Preis).

Terminpreis eines Index für h Handelstage (für Rahmenverträge und Vorratskäufe, Abschnitt 4):
`scForward(i, h) = 1 + own_i · a_i^h + shk_i · 0,5^(h/30) + rss_i · 0,5^(h/20)` (linear, Kopplung entsprechend). Wie
`R.forward` bei der Absicherung: Der Terminpreis ist der erwartete Preis, es gibt keine sichere Wette.

Stufe 0 legt `ScIndex` an, lässt aber alle Indizes bei 0 (Einstellung `firmScPrices` aus); Stufe 1 schaltet sie ein.

### 2.4 Entscheidungen: ein Format für alle Bereiche

Alle Entscheidungen der Lieferkette haben dieselbe Form; das hält „Mein Tag“, Autopilot, Rollen (Stufe 4) und Tests
einheitlich.

```js
{ id, area: 'einkauf' | 'logistik' | 'vertrieb',
  kind,                    // z. B. 'vertragsende', 'ausfall', 'ersatz', 'unwetter', 'angebot', 'gegenangebot'
  ref,                     // Bezug: Lieferant, Lager, Anfrage …
  title, text,             // Vorlage sofort; KI-Text optional (Abschnitt 6.5)
  opts: [{ id, label, short, cost?, eff? }],   // 2–3 Möglichkeiten, Kosten in € (bereits gerechnet)
  rec,                     // Empfehlung des Autopiloten (Option-ID), in der Oberfläche vorausgewählt
  due,                     // Handelstag; ohne Entscheidung gilt rec
  day, by: null }          // by: Spieler-ID nach der Entscheidung (Stufe 4: Rollen), 'auto' bei Fristablauf
```

Spieler-Aktion `firmScDecide { id, opt }` (eine Aktion für alle Arten). Der Tagestakt (`firmsc.day`) setzt fällige
Entscheidungen mit `rec` um, schreibt `by: 'auto'` und eine Zeile ins Protokoll. Abgelaufene Entscheidungen der
Rivalen (`firmbot`) gehen sofort über den Autopiloten.

### 2.5 Autopilot und Überlastungsschutz

Je Bereich eine feste Regel (`scrules.js`, rein und getestet), die als Empfehlung `rec` und als Vorgabe nach Fristablauf
dient. Sie ist zugleich die **Bezugspolitik für die Drift-Tests**: Unter dem Autopiloten ist jede Abweichung im Mittel 0.

Modus je Bereich in `pf.sc.auto`:

- `vorschlag` (Standard): Entscheidungen erscheinen in „Mein Tag“ mit vorausgewählter Empfehlung; ein Tipp bestätigt,
  zwei Tipps wählen etwas anderes.
- `ruhe`: Der Autopilot entscheidet sofort; keine Einträge in „Mein Tag“, nur eine Wochenzusammenfassung
  (`F.tell`, „Lieferkette diese Woche: 3 Entscheidungen automatisch getroffen …“). Für Alleinspieler und Wenig-Spieler.

Überlastungsschutz: höchstens `firmScTodoMax` (3) Einträge der Lieferkette gleichzeitig in „Mein Tag“; je Firma höchstens
`firmScWeekMax` (4) neue sichtbare Entscheidungen je 5 Handelstage. Was darüber hinausgeht, entscheidet der Autopilot
sofort (Zusammenfassung). Ausfälle (dringend) haben Vorrang vor Verträgen, Verträge vor Angeboten.

### 2.6 Abweichungsrechnung: wie Zufall ohne Drift wirkt

Grundsatz: **Das Gewinnniveau trägt den Plan, die Kasse die Abweichung.** Das ist dieselbe Trennung wie bei Energie
(`quarterEnergy` bucht nur Abweichungen vom saisonüblichen Preis) und bei Computerfirmen (`npcproducts`: der innere Wert
preist den Erwartungswert ein, die Überraschung bewegt).

- **Plan** (im Gewinnniveau): Produktbeitrag nach Lebenszyklus zu Bezugspreisen, laufende Fixkosten von Entscheidungen
  (Lager, Fuhrpark, Bereichsleitungen) über `C.syncRun`-Muster, strukturelle Preisänderungen (anderer Lieferant, anderer
  Transportweg, andere Vertriebswege) als dauerhafte `C.level`-Schritte.
- **Erwartete Störungen sind schon im Plan.** Für jede Störungsart gibt es eine Planquote (z. B. Ausfallquote `ℓ`, erwarteter
  Forderungsausfall, erwartete Nacharbeit). Sie wird **nicht** vom Gewinnniveau abgezogen (keine Migration mit Sprung),
  sondern gilt als bereits enthalten: Das heutige Gewinnniveau enthält heute schon im Mittel Lieferprobleme
  (Krise `lieferengpass`, Insider-Art `lieferproblem`).
- **Buchung je Quartalsbericht** (nach den Zahlen, wie `quarterEnergy`): `Abweichung = Plan − Ist` je Posten, einzeln
  gedeckelt (Standard ±0,5 E je Bereich), über `C.mut(… C.book …, 'einkauf' | 'logistik' | 'vertrieb')`.
- Unter dem Autopiloten ist `E[Abweichung] = 0` je Posten (Kalibrierung über `firmsim`, Test Abschnitt 11.2).
- Entscheidungen, die Störungen verringern (Zweitlieferant, Rahmenvertrag, Sicherheitsbestand, Kreditversicherung),
  kosten eine Gebühr bzw. laufende Kosten in Höhe ihrer erwarteten Ersparnis (±20 %). Sie lohnen sich, wenn der Spieler
  mehr weiß als der Durchschnitt (angekündigter Streik, Unwetterwarnung, herabgestufter Lieferant, eigene Lage).

Die Abweichungsrechnung wird je Quartal in `pf.sc.hist` gespeichert und in der Gewinnbrücke gezeigt:

```js
{ r: pf.reports, day, E, plan: {einkauf, logistik, vertrieb}, ist: {...}, ab: {...}, capped: {...},
  posten: [{ k: 'preis' | 'ausfall' | 'nacharbeit' | 'fracht' | 'kapital' | 'menge' | 'rabatt' | 'ausfallForderung', area, plan, ist, ab }] }
```

### 2.7 Schwankungsbudget (wichtig für die Bewertung)

Mehr Schwankung im Gewinn senkt über `firmrisk.earnVol` und `f.riskLog` den Bewertungsmultiple – ohne Ausgleich
würden alle Spielerfirmen mit der Lieferkette systematisch niedriger bewertet (Drift im Kurs über die Bewertung). Daher:

- Die Abweichungen der Lieferkette ersetzen einen Teil des bestehenden Quartalsrauschens. In
  `fundamentals.drawQuarter` wird für Spielerfirmen mit aktiver Lieferkette die Streuung der Überraschung mit
  `√(1 − v_sc)` skaliert, `v_sc` = erwarteter Varianzanteil der Lieferkette am Quartalsgewinn (aus der Abweichungs-
  rechnung der letzten 8 Quartale, gedeckelt auf `firmScVarShare` = 0,35). Ohne Lieferkette bleibt alles wie bisher.
- Achtung Zufallsfolge: Die Skalierung ändert nur die Höhe des gezogenen Werts, nicht die Zahl der `gauss()`-Züge.
- Test: Bei Autopilot ist die Standardabweichung des Quartalsergebnisses mit und ohne Lieferkette innerhalb ±10 %.

### 2.8 Insiderinformation und Ad-hoc-Pflicht

Hilfsfunktion `scInside(F, pf, s, x, kind, text, why, { oneOff })` (neu in `server/src/firminside.js`; die heutige
`firmclients.insideShift` zieht dorthin um und bleibt als Weiterleitung erhalten):

- Wesentlich ist ein Ereignis, wenn seine erwartete Wirkung `|x| ≥ firmScAdhocK` (0,05 = 5 % eines Quartalsgewinns,
  passend zu `ADHOC_SIZE.leicht`) beträgt.
- Notiert, Insiderereignisse an (`firmInsideEvents`), mehr als 3 Handelstage vor den Zahlen: `f.gbias` wie in
  `firmlabor.strike` (nur die Wahrheit ändert sich), Eintrag `pf.inside` mit `kind` aus `firmmodel.INSIDE`
  (`lieferproblem` → Baustein `prognose_runter`; `grossauftrag`, `auftragsverlust` für den Vertrieb), `src: 'einkauf'`
  usw. Eigengeschäfte sind gesperrt, bis gemeldet ist; ein deutlich schlechteres Quartal ohne Warnung prüft
  `firmgov` wie heute (`LATE_WARN`).
- Einmalige Ereignisse (`oneOff: true`, z. B. zwei Wochen Produktionsausfall) dürfen nicht dauerhaft im Gewinnniveau
  bleiben. Nach dem Bericht hebt `firmsc.quarter` den Einmalanteil wieder auf (`C.level(s, 1/(1 + x) − 1)`, Protokoll
  `pf.sc.oneOff`). Test Abschnitt 11.4 prüft, dass das Gewinnniveau zwei Berichte später wieder dort liegt, wo es ohne
  das Ereignis läge (± Rundung).
- Was über `gbias` lief, wird in der Abweichungsrechnung des Quartals als „schon im Ergebnis“ markiert und nicht
  zusätzlich in der Kasse gebucht.
- Startups und unwesentliche Ereignisse: direkt in der Kasse (Abweichungsrechnung).
- Mitgründer sind Gründergruppe und damit schon heute an Handelsfenster und Sperren gebunden; Rollen (Stufe 4) gibt
  es nur für sie. Außenstehende sehen Lieferkettendaten nur öffentlich (Abschnitt 3.7, 4.10).

### 2.9 Ablauf im Takt

In `firm.js`:

- Tagestakt (bei `C.day`/`EXT.day` je Firma): `SC.day(F, pf)` – Fristen, tägliche Störungen (Lieferanten, Wetter,
  Streiks), Lagerbewegung, Anfragen.
- Spielweit (bei `P1.dayAll`): `SC.dayAll(F)` – Wochenzusammenfassung, Admin-Zähler. `g.scIndex.day()` läuft vor
  dem Firmentakt in der Vorbörse.
- Quartalsbericht (nach `D.quarter`, vor `P1.quarter`, damit die Großkunden die Lieferquote schon sehen):
  `SC.quarter(F, pf, s)` – Abweichungsrechnung, Plan nachführen, Einmalanteile zurücknehmen.
- `shiftDays(pf, d)` für alle Tagesangaben (Neuaufsetzen der Börse), `onClose` (Verträge mit anderen Spielerfirmen
  beenden).

### 2.10 Gewinnbrücke, Kassenbrücke, Budget

- `firminfo.BRIDGE` bekommt drei Schlüssel: `['einkauf', 'Einkauf und Lieferanten'], ['logistik', 'Lager, Logistik und Kapitalbindung'], ['vertrieb', 'Vertrieb, Rabatte und Zahlungsziele']` (vor `sonst`).
  Dieselben Bezeichnungen in `CASH_LBL`.
- `firmplay.BUDGET_KINDS` bekommt `einkauf: 'Einkauf (Lieferantenwechsel, Zweitlieferant)'` und
  `logistik: 'Lager und Logistik (Eröffnungen, Fuhrpark)'`. Einmalkosten von Entscheidungen ziehen aus dem
  Quartalsbudget (`P.gate`, `P.spend`, `P.charge`) wie Projekte und Standorte.

---

## 3. Stufe 0: Produkte mit Stückliste, Preisklasse, Absatz, Lagerart, Qualität und Nachfolger

**Stand: umgesetzt** (Schalter `firmScStage`, Vorgabe 0). Gebaut sind Abschnitt 3 und die Grundlagen aus Abschnitt 2, die
Stufe 0 braucht: `ScIndex` (flach, Dynamik vorhanden, aber aus, solange `firmScPrices` aus ist), `pf.sc` mit Protokoll,
leerer Abweichungsrechnung je Quartal, Entscheidungsformat mit Autopilot-Rahmen, Überlastschutz (Ruhe, Wochenhöchstzahl,
Rivalen), Mein-Tag-Eintrag, Brückenschlüssel `einkauf`/`logistik`/`vertrieb`, `firminside.js`, Diagnoseabschnitte,
Prüfregel „Lieferkette“ und die Einstellungsgruppe. Computerfirmen unverändert (3.9). Abweichungen von der Vorlage:

- `t` wird weiter direkt als `peak · w` gerechnet (bitgleich); die Stückrechnung zerlegt nur (`V · (P − k) = peak · E0`).
- Qualität: der Signalanteil ist zentriert (Mittel genau 60 bei Standardwahl); der Anspruchsabzug `min(6, 0,6 · (Anspruch − q))`
  gilt für alle Klassen und ist um seinen Erwartungswert je Klasse zentriert. Der Kundeneingang gewichtet die Produkte nach
  ihrem Beitrag `cur` statt nach Absatz; übernommene Altprodukte (`qOld`) zählen nicht, damit die Übernahme keine
  Zufriedenheit verschiebt.
- Telekom und Banken haben feste Stücklisten (Telekom mit vier Posten). Pharma lagert „verderblich“ ab 60 % Wirkstoffanteil;
  Technik klein „digital“, groß „normal“; Medien „digital“ außer bei Papier.
- Ein Nachfolger zählt bei der Marktsättigung der Markteinführung sein aktives Vorgängerprodukt nicht mit.
- Kundenübernahme im selben Maß wie der Verlust des Vorgängers: `t0 = firmScSuccCarry · (w − Rest) · peak_Vorgänger`
  (Anteil am heutigen Gewinnniveau, ohne Umrechnung über `E0`; sonst bekäme eine seit dem Start des Vorgängers
  geschrumpfte Firma mehr zurück, als sie aufgibt). Messung (Produktmodell, 24–80 Quartale, Start alle 3–4 Quartale):
  „immer Nachfolger“ liegt 0,1–0,9 % unter der Referenz ohne Nachfolger, also kein Pflichtzug.
- Preisklassen werden nur als eigene Schlüssel angenommen (`scrules.isCls`).
- Keine eigene Aktion `firmScProduct`: Preisklasse über Auswahl an der letzten Stufe und Relaunch (`firmProduct care cls`),
  Nachfolger über `firmProject start succOf`. Entscheidungsarten der Stufe 1 gibt es noch nicht; der Rahmen ist mit
  Testarten geprüft. `CASH_LBL` bleibt unverändert, da Stufe 0 keine Kasse bucht.
- Eigene Indexwerte werden täglich auf sechs Stellen gerundet.

### 3.1 Ziel

Produkte werden greifbar: woraus sie bestehen, was ein Stück kostet und bringt, wie viel sich verkauft und wie es
gelagert werden muss. Die Gewinnwirkung eines Produkts wird **Absatz × (Preis − Stückkosten)** statt eines festen
Prozentsatzes. Stufe 0 ändert das Spielverhalten bei Bezugspreisen nicht (gleiche Kurve, gleiches Gewinnniveau); sie
legt die Daten an, auf denen Stufe 1–3 rechnen, und bringt drei echte Entscheidungen: Preisklasse, Nachfolger,
Qualität über die Projektführung.

### 3.2 Branchenkatalog (`scrules.js SECTOR_SC`)

Alle 15 Branchen aus `world.js SECTORS`. „Kreislauf“: voll = Einkauf, Lager, Transport, Vertrieb; Lizenz = Vorleistungen
sind Lizenzen, Rechenzentren, Energie, kaum Logistik; Netz = Logistik ist das Netz (Strom, Wärme, Wasser, Telefon).

| Branche | Kreislauf | Vorprodukte (Index: Anteil an den Materialkosten) | Einheit klein / groß, Preis „mittel“ | Materialanteil an den Stückkosten `matK` | Logistikanteil an den Kosten `logK` | Lagerart (Standard) | Pipeline-Anteil `σ` (Stufe 3) | Tage Vorrat / Forderung / Verbindlichkeit (DIO/DSO/DPO) | Transport Standard |
|---|---|---|---|---|---|---|---|---|---|
| `industry` Industrie | voll | stahl .45, teile .30, chips .15, chemie .10 | Baugruppe 6.500 € / Maschine 85.000 € | 0,55 | 0,06 | sperrig | 0,35 | 75 / 55 / 40 | Schiene (wie die übrigen sperrigen Branchen) |
| `auto` Automobil | voll | teile .30, zellen .25, stahl .25, chips .20 | Umbausatz 4.500 € / Fahrzeug 34.000 € | 0,60 | 0,05 | sperrig | 0,20 | 45 / 30 / 45 | Schiene |
| `consumer` Konsum | voll | agrar* .40, papier .25, chemie .20, teile .15 | Packung 4,20 € / Packung 4,20 € | 0,50 | 0,08 | verderblich (mit agrar), sonst normal | 0,10 | 35 / 12 / 40 | Straße |
| `pharma` Pharma | voll | wirkstoff .55, chemie .25, papier .20 | Packung 38 € / Klinikpackung 380 € | 0,30 | 0,03 | verderblich (Kühlkette) oder normal | 0,20 | 120 / 60 / 50 | Straße (Luft gestrichen, siehe 5) |
| `materials` Chemie & Rohstoffe | voll | gas* .40, chemie .30, stahl .15, papier .15 | Tonne 1.150 € / Tonne 1.150 € | 0,65 | 0,08 | sperrig | 0,30 | 50 / 45 / 35 | Schiene, Schiff |
| `defense` Verteidigung | voll | stahl .35, chips .35, teile .30 | Modul 120.000 € / System 2,4 Mio. € | 0,45 | 0,03 | sperrig | 0,50 | 110 / 75 / 45 | Schiene |
| `health` Gesundheit | teilweise | wirkstoff .35, teile .25, chemie .20, rechen .20 | Behandlung 1.800 € / Gerät 24.000 € | 0,35 | 0,02 | normal (verderblich bei wirkstoff) | 0,15 | 20 / 40 / 35 | Straße |
| `tech` Technologie | Lizenz | lizenz .35, rechen .35, chips .30 | Lizenzjahr 900 € / Hardware 2.400 € | 0,25 | 0,01 | digital (Hardware: normal) | 0,30 | 5 / 50 / 30 | – (Paketdienst bei Hardware) |
| `banks` Banken | Lizenz | rechen .45, lizenz .40, strom* .15 | Kontojahr 120 € / Firmenkredit 9.000 € | 0,12 | 0 | digital | 0,20 | – (keine Vorräte) | – |
| `media` Medien | Lizenz | lizenz .50, rechen .30, papier .20 | Abojahr 96 € / Werbepaket 18.000 € | 0,40 | 0,02 | digital (Druck: normal) | 0,25 | 10 / 55 / 40 | Straße (Druck) |
| `telecom` Telekommunikation | Netz | chips .40, rechen .25, strom* .20, bau .15 | Anschlussjahr 420 € / Firmennetz 36.000 € | 0,35 | 0 | digital | 0,25 | 10 / 35 / 40 | Netz |
| `energy` Energie | Netz | oel*/gas* .60, netz .25, teile .15 | MWh 95 € / MWh 95 € | 0,55 | 0 (Netzentgelt über `netz`) | normal (Brennstofflager) | 0,25 | 20 / 35 / 30 | Netz |
| `utilities` Versorger | Netz | gas* .35, netz .30, bau .20, chemie .15 | Haushaltsjahr 1.100 € / Gewerbejahr 14.000 € | 0,45 | 0 | normal | 0,15 | 15 / 40 / 30 | Netz |
| `realestate` Immobilien | teilweise | bau .60, stahl .20, gas* .20 | Wohnungsjahr 11.000 € / Gewerbejahr 60.000 € | 0,30 | 0,01 | sperrig (Baumaterial) | 0,20 | 5 / 10 / 40 | Straße |
| `logistics` Logistik & Transport | eigene Leistung | oel* .50, teile .20, rechen .15, fracht .15 | Sendung 14 € / Ladung 1.400 € | 0,40 | – (die Firma ist selbst Spediteur) | digital (Dienstleistung) | 0,30 | 3 / 40 / 35 | eigener Fuhrpark |

`*` = `via: 'energie'` bzw. `via: 'makro'` (Abschnitt 2.3). „Einheit klein“ gilt für Firmen der Stufen Kleiner Mittelstand
(bis Paket 8 „Startup“, dann „Kleinbetrieb“) und Mittelstand (`firmgrowth.tierOf` < 2), „groß“ ab Konzern; so bleiben die Stückzahlen glaubwürdig (ein Startup verkauft
Umbausätze, kein ganzes Fahrzeug). Ein Produkt behält seine Einheit für die ganze Lebensdauer.

Stückliste eines Produkts: 2–3 Vorprodukte der Branche, fest aus `scRand(F, pf, 'bill', p.id)` gewählt (das Vorprodukt
mit dem größten Anteil immer, dann ein bis zwei weitere gewichtet nach Anteil), Anteile auf 1 normiert. Bei Banken und
Telekommunikation ist die Stückliste fest (alle Positionen), weil es nur drei bzw. vier gibt.

### 3.3 Preisklasse

| Klasse | Preis × | Stückmarge m = (P − k)/P | Konjunkturempfindlichkeit des Absatzes | Weitergabe von Kostensteigerungen π (Stufe 1) | Qualitätsanspruch |
|---|---|---|---|---|---|
| `guenstig` günstig | 0,75 | 0,14 | × 1,3 | 0,25 | ab 40 kein Abschlag |
| `mittel` mittel (Standard) | 1,00 | 0,20 | × 1,0 | 0,40 | ab 55 |
| `hochwertig` hochwertig | 1,50 | 0,28 | × 0,75 | 0,55 | ab 70; darunter Zufriedenheit der Großkunden −6 |

π wird mit `SECTORS[sector].pricing / 0,5` skaliert und auf 0,8 gedeckelt. Die Preisklasse ändert **nicht** den
geplanten Beitrag (der kommt aus dem Projektumfang), sondern seine Zusammensetzung aus Menge und Marge und damit das
Risiko: günstig = viel Menge, dünne Marge, stark von Vorproduktpreisen abhängig; hochwertig = wenig Menge, dicke Marge,
empfindlich bei Qualität. Kein Freifahrtschein: Der Erwartungswert ist in allen Klassen gleich.

Gewählt wird beim Markteintritt (Stufenentscheidung „Markteinführung“ in `firmops.stageChoice`, zusätzliches Feld
`cls`, Vorgabe aus dem Hebel `levers.price`: `masse` → `mittel`, `premium` → `hochwertig`; bewusst nie `guenstig`
als Vorgabe). Wechsel nur mit einem Relaunch (`product(op: 'care')` bekommt optional `cls`).

### 3.4 Datenmodell am Produkt

Zusätzliche Felder an `pf.products[]` (bestehende bleiben unverändert):

```js
{ ...,
  cls: 'mittel',                         // Preisklasse
  bill: [{ in: 'stahl', share: 0.6, via: null }, { in: 'teile', share: 0.4, via: null }],
  store: 'sperrig',                      // 'normal' | 'verderblich' | 'sperrig' | 'digital'
  q: 60,                                 // Qualität 0–100
  succ: null, pred: null,                // IDs von Nachfolger bzw. Vorgänger
  u: {                                   // Stückrechnung (alles in € Firmenkapital, fest ab Markteintritt)
    unit: 'Maschine', P: 85000,          // Einheit und Stückpreis
    k: 68000,                            // Stückkosten zum Bezugspreis (P · (1 − m))
    mat: 0.55,                           // Materialanteil an k
    E0: 2_100_000,                       // Bezugsgewinn (Quartalsgewinn ohne Produktwirkung beim Eintritt)
    Vpk: 7.7,                            // Absatz je Quartal in der vollen Reife
  },
  V: 0, DB: 0,                           // letzter Quartalsabsatz und Deckungsbeitrag (Anzeige)
}
```

### 3.5 Formeln

```
E0      = C.qE(s) / Π_j (1 + cur_j)                     Quartalsgewinn ohne die Wirkung der laufenden Produkte
m       = PREISKLASSE[cls].m
P       = EINHEIT[sector][klein|groß] · PREISKLASSE[cls].preis
k       = P · (1 − m)
Vpk     = peak · E0 / (P − k)                           so ergibt die Reife genau die bisherige Höchstwirkung
V(age)  = Vpk · w(age, care)                            w aus R.prodCurve (Anlauf 0,4/0,55, Wachstum 0,75/0,9/1, Reife 1, Rückgang)
DB      = V · (P − k_ref)                               Deckungsbeitrag zum Bezugspreis
t       = DB / E0  ( = peak · w )                       Zielwirkung aufs Gewinnniveau, nachgeführt mit firmdepth.step
```

`step` bleibt, was es ist: `C.level(s, (1 + t)/(1 + cur) − 1)`. Stufe 0 tauscht nur die Herleitung von `t`; bei
Bezugspreisen ist `t` gleich `peak · w` – deshalb ändert sich in Stufe 0 nichts an Kurve und Gewinnniveau. Ab Stufe 1
kommen Preisabweichungen als Kassenbuchung dazu (nicht über `t`), ab Stufe 3 Mengenabweichungen.

### 3.6 Qualität, Nachfolger, Lagerart

**Qualität** beim Markteintritt:

```
q = clamp(60 + 8 · Ø(Befund: stark +1, ordentlich 0, schwach −1)
             + 5 · (#„gründlich“ − #„zügig“)
             + 4 · (Budget hoch +1, normal 0, knapp −1)
             + 3 · (Stärke Technikvorstand − 2, wenn vorhanden, sonst 0)
             + scNormal(seed|q|p.id) · 4, 20, 95)
```

Mittel 60 bei Standardwahl. Wirkung in Stufe 0: Zielzufriedenheit der Großkunden (`firmclients.satTarget`, neuer
Eingang `quality`) `+0,15 · (q̄ − 60)` mit q̄ = nach Absatz gewichtetes Mittel der Produkte, gedeckelt ±6; der
Qualitätsanspruch der Preisklasse (Tabelle 3.3) zieht zusätzlich ab. Mittelwert 0, weil die Verteilung um 60 liegt und
„gründlich“ bzw. „hoch“ heute schon mehr kosten. Ab Stufe 1 senken Qualitätsmängel der Lieferanten `q`.

**Nachfolger**: Ein Projekt kann beim Start als Nachfolger eines Produkts in Reife (≤ 2 Quartale bis Rückgang) oder
Rückgang markiert werden (`project(op: 'start', succOf)`). Bei Markteintritt des Nachfolgers:

- Der Vorgänger fällt sofort auf seinen dauerhaften Rest (`PROD_RESIDUAL`) und wird mit „abgelöst durch …“
  ausgemustert (`retire`), statt Quartal für Quartal zu sinken.
- Der Nachfolger startet mit Kundenübernahme: zusätzlicher Absatz `firmScSuccCarry` (0,5) × (w_Vorgänger − Rest) ×
  Vpk_Vorgänger, der in vier Quartalen linear ausläuft; die Qualität erbt 30 % des Abstands zu 60.
- Rechnung im Mittel neutral: Der Spieler gibt die Hälfte des restlichen Rückgangs des Vorgängers auf und bekommt dafür
  einen früheren vollen Anlauf; das Timing ist die Fertigkeit. Messung im `firmsim` (Abschnitt 11.2).

**Lagerart** (`store`) bestimmt ab Stufe 1/2 Lagerkosten, Verderb und mögliche Transportwege:

| Lagerart | Lagerkosten je Quartal (Anteil am Bestandswert) | Verderb je Quartal | Transport | Hinweis |
|---|---|---|---|---|
| normal | 2 % | 0 | alle | |
| verderblich | 3 % (Kühllager 2,5 %) | 6 % (Kühllager 2 %) | Straße (Luft gestrichen, Abschnitt 5); Schiff nur mit Kühllager im Hafen | Sicherheitsbestand höchstens 10 Tage |
| sperrig | 3,5 % | 0 | Straße, Schiene, Schiff | Fracht teurer (Gewicht 1,8) |
| digital | 0 | 0 | keiner | kein Lager, keine Logistik; Vorräte 0 |

### 3.7 Oberfläche (Stufe 0)

- **Meine Firma → Geschäft → Produkte** (`public/js/firmctl.js`, Unterreiter `produkte`): je Produkt eine Karte mit
  Phase, Absatz je Quartal („1.240 Packungen“, Pfeil zur Vorquartal), Preis und Stückkosten, Deckungsbeitrag, Preisklasse
  (Kennzeichen), Qualität (Balken 0–100 mit Anspruch der Klasse als Strich), Lagerart (Symbol), aufklappbare Stückliste
  mit Indexnamen („über Energie abgerechnet“ bei `via`), Nachfolger bzw. Vorgänger.
- Markteinführung: Auswahl der Preisklasse (drei Knöpfe, Vorgabe vorausgewählt, je eine Zeile „mehr Menge, dünne Marge“
  usw.).
- Projektstart: Schalter „als Nachfolger von …“ (nur wenn ein Produkt infrage kommt).
- Öffentlich (Firmenporträt, `firmdepth.publicView`): Produktname, Phase, Preisklasse, Lagerart; keine Stückkosten,
  keine Qualität (Geschäftsgeheimnis).
- Hilfe (`helptext.js`, Eintrag `firmadepth` erweitern): Absatz, Stückkosten, Preisklasse, Nachfolger. Begriffe
  (`glossary.js`): **Stückliste** („Woraus ein Produkt besteht: zwei bis drei Vorprodukte mit ihrem Anteil an den
  Materialkosten.“), **Preisklasse** („günstig, mittel oder hochwertig: wie Menge und Marge verteilt sind – der
  erwartete Gewinn ist gleich, das Risiko nicht.“), **Deckungsbeitrag** („Absatz mal Preis minus Stückkosten: was ein
  Produkt zum Gewinn beiträgt.“), **Nachfolgeprodukt**.

### 3.8 Migration (Stufe 0)

In `firmdepth.ensure` nach `migrate` (und für neue Produkte in `launch`): `SC0.ensureProduct(F, pf, s, p)`:

1. `cls` aus `levers.price` (`masse` → `mittel`, `premium` → `hochwertig`), `bill` und `store` aus dem Katalog (fester
   Zufall), `q = 60`, `succ/pred = null`.
2. `E0 = C.qE(s) / Π_j (1 + cur_j)`, `Vpk = peak · E0 / (P − k)`; Einheit nach heutiger Stufe der Firma.
3. Kein `step`, kein `C.level`, kein `C.book`. Beim nächsten Bericht rechnet `quarterProducts` wie bisher
   `peak · w(age)` – also derselbe Schritt, den das alte Spiel auch gemacht hätte.
4. Übernommene alte Produkte (`migrated: true`, `cur = PROJ_GAIN`): gleich behandelt; sie folgen ohnehin schon der Kurve.

Test „Stufe 0 ohne Sprung“: Konsens, Kasse, Bilanz und `cur` je Produkt vor und nach `ensure` gleich; zwölf simulierte
Quartale mit und ohne Stufe 0 ergeben dieselbe Folge des Gewinnniveaus (auf 1e-9 genau), solange `firmScPrices` aus ist.

### 3.8a Startprodukte der Gründung

Neue Gründungen bringen 2–3 Produkte aus dem Stammgeschäft mit (`firmdepth.starters`, Regeln `firmrules.START_PROD`,
Einstellung `firmStartProducts`): Reife, Wachstum und ab zweifachem Mindestkapital (nicht Pharma) Anlauf; Umfang `klein`,
je eine Preisklasse (die zur Preispolitik passende zuerst), Qualität aus zwei gezogenen Befunden plus Rauschen wie bei einem
Standardprojekt (im Mittel ohne Wirkung auf die Zufriedenheit), Stückrechnung über `ensureProduct` wie oben. Fester Zufall
aus der Firmen-ID; kein `step`, kein `C.level`, kein `C.book` – Konsens, Kasse und Bilanz bleiben bitgleich.

Drift: Ihr ungepflegter Lebenszyklus ist eingeplant (`x.plan = {w0, r0}`, `x.off = peak · (w_Plan − w0)`, wirksam
`1 + cur − off`). Ohne Entscheidung bleibt das Gewinnniveau über alle Quartale gleich (Test: 20 Quartale, Abweichung < 1e-9;
ohne Plan-Kurve verlören die Produkte im Mittel 2,3–5,6 %). Relaunch und Preisklasse wirken gegenüber dem Plan; ein
Nachfolger oder die Höchstzahl mustert ein Startprodukt auf das Plan-Ende aus (kein Verlust, dafür keine Kundenübernahme).
Startprodukte zählen nicht zur Marktsättigung (`activeProducts`), nicht für Meilensteine und Patente. Stufe 1 sieht sie wie
jedes Produkt: Ihre Stückliste ist der Ansatzpunkt für Einkaufsentscheidungen ab dem ersten Tag.

### 3.9 Computerfirmen (Stufe 0)

Keine Änderung am Verhalten. `npcproducts.SECTOR_PRODUCTS` bleibt; die Stückliste der Branche (Tabelle 3.2) dient
Abschnitt 8 als Grundlage der Abhängigkeit von den Einkaufsindizes.

### 3.10 Admin und Diagnose (Stufe 0)

- `firmdepth.adminRow`: je Produkt `cls`, `q`, `store`, `V`, `DB`.
- `diagsections.js`: neuer Abschnitt `firmenLieferkette` (anonym wie `firmenPaket1`): Zahl der Produkte je Klasse, je
  Lagerart, mittlere Qualität, Nachfolger-Zahl, Summe DB / Summe E.
- Admin-Ansicht der Firma: Stückliste und Stückrechnung im Produktblock.

### 3.11 Dateien (Stufe 0)

Neu: `server/src/scrules.js` (Katalog, Preisklassen, Formeln, Autopilot-Regeln; rein), `server/src/scindex.js`
(Indizes, zunächst flach), `server/src/firmsc.js` (Zustand `pf.sc`, Takt, Entscheidungen, Abweichungsrechnung),
`server/src/firminside.js` (Insider-Hilfe), Tests `scrules.test.js`, `firmsc.test.js`.
Ändern: `firmdepth.js` (`ensure`, `launch`, `step`-Herleitung, `retire` mit Ablösung, `view`, `publicView`,
`adminRow`), `firmops.js` (`stageChoice`: `cls`; `startProject`: `succOf`; `product`-Relaunch: `cls`),
`firmrules.js` (`depthCatalog` um Klassen und Lagerarten), `firmclients.js` (`satTarget` Eingang `quality`),
`firm.js` (Takt, `shiftDays`, `adminView`), `firminfo.js` (`BRIDGE`, `CASH_LBL`), `settings.js`, `diagsections.js`,
`public/js/firmctl.js` (Produktkarten), `public/js/helptext.js`, `public/js/glossary.js`, `server/src/changelog.js`,
`docs/API.md` (neue Felder in der Firmenansicht).

---

## 4. Stufe 1: Einkauf

**Stand: umgesetzt** (`firmScStage` Vorgabe 1 im Betrieb, 0 im Testbetrieb, damit ältere Tests bitgleich bleiben;
`firmScPrices` an im Betrieb). Gebaut: Lieferanten und Migration (4.3), Preise, Plan und Abweichung (4.4), Liefertreue der
Computerfirmen aus öffentlichen Daten (4.5), Störungen mit Lückenschluss Bestand → Zweitlieferant → Spot → drosseln (4.6),
die vier Entscheidungsarten und die Einstellungen ohne Frist (4.7), Kalibrierung mit `scripts/scsim.mjs` (4.8), Materialteil
in `openRisk` (4.9), Insider und Porträt (4.10), Reiter **Geschäft → Einkauf**, Kachel „Lieferkette“, Mein Tag (4.11),
Admin-Zeile, Admin-Aktionen und Diagnose (4.12), Schwankungsbudget (2.7, `s.fund.scVar` dämpft das Quartalsrauschen in
`fundamentals.drawQuarter` um `√(1 − scVar)`), Prüfregel „Lieferkette“ erweitert (Anteile = 1, Bestand ≤ Ziel, eingestellte
Computerfirma nur mit Ausfall). Tests: `src/firmsc1.test.js` (11.2–11.5 im Kleinen, Balance über eine kurze Simulation).

**Messung** (`node scripts/scsim.mjs --worlds 6 --firms 45 --quarters 24 --seed 3`, echte Regeln aus `firmsc.js`, Krise
„Lieferengpass“ mit Branchenwahrscheinlichkeit, je Quartal in % des Quartalsgewinns E):

| Politik | Wirkung | gegen Autopilot | Streuung mit Krise | Kasse Quartal zu Quartal |
|---|---|---|---|---|
| Autopilot (Referenz) | +0,010 % ± 0,037 | – | 6,96 % | 1,87 % |
| nur Rahmenverträge | −0,055 % | −0,065 % | 6,83 % | 1,41 % |
| nur Spot | +0,062 % | +0,052 % | 7,00 % | 1,98 % |
| immer absichern (20 Tage, Zweitlieferant, Rahmen) | −0,447 % | −0,457 % | 6,44 % | 1,80 % |
| nie absichern (Spot, kein Bestand) | −0,064 % | −0,074 % | 8,08 % | 2,16 % |
| gierig (Rahmen nur bei Terminpreis 2 % unter üblich) | −0,142 % | −0,152 % | 7,91 % | 1,56 % |

Keine Politik schlägt den Autopiloten um mehr als 0,06 % je Quartal; Absicherung senkt die Streuung (Rahmen: Kasse von
Quartal zu Quartal 1,87 → 1,41 %; Bestand und Zweitlieferant: mit Krise 8,08 → 6,96 %). Gemessenes ℓ je Kreislauf
(Autopilot): voll 0,071 %, teilweise 0,064 %, Lizenz 0,087 %, Netz 0,111 %, eigen 0,151 % des Plan-DB – fest in
`scrules.PLAN_L` (0,075/0,06/0,09/0,12/0,14 %), Test prüft die Drift des Autopiloten (< 0,2 %).

Abweichungen von der Vorlage:

- Bedarf: Materialanteil mit `EXPO_K = 0,5` gewichtet (`need = 0,5 · matK · COST_BASE · E0` je Branchenstückliste, dazu die
  Produkte); mit vollem Anteil lag die Abweichung je Quartal über dem Schwankungsbudget.
- Aufschlag der Lieferanten flacher: `sur = 0,004 · (rel − 85)/13 + 0,007 · (qual − 72)/23 + 0,01 · (2u − 1)`
  (`scrules.SUR_K`). Mit 0,02 kosteten bessere Lieferanten rund dreimal mehr, als sie an Ausfällen ersparen; der Autopilot
  driftete beim Ersatz um −0,09 %.
- `plan.sur` wird nicht auf 0 verschoben, sondern beim Anlegen als Plan festgeschrieben; die Abweichung rechnet relativ dazu
  (gleiche Wirkung: kein Sprung).
- Planquoten `PLAN_L` gemessen statt der Startwerte (1,5/0,8/0,4 % waren rund zehnmal zu hoch).
- Rahmenpreis = mittlerer Terminpreis der Laufzeit (`ScIndex.avgForward`), Gebühr beim Abschluss aus der Kasse
  (Buchung über den Einkauf), Vorgabe `firmScFrameFee` 0,15 % statt 0,4 %: Mit 0,4 % kostete der Rahmen rund doppelt so viel,
  wie er an Vorrang und Glättung bringt (Messung „nur Rahmen“ −0,125 % gegen den Autopiloten). Der Plan schreibt die Gebühr
  der Standardverträge gut; beim Umstellen gelten laufende Standardverträge als bezahlt (`prepaid`), damit keine Gutschrift
  ohne Zahlung entsteht.
- Krise „Lieferengpass“: Kostenfaktor auf die Deckung der Standardverträge normiert (`plan.cover0`; Faktor 1 unter Standard)
  und `firmScCrisisCover` 0,25 statt 0,6 – mit 0,6 war Bestand rund fünfmal so viel wert, wie er kostet.
- Kein Rückruf und keine Qualitätsminderung nach Qualitätsmängeln (nur Nacharbeit); kein Hinweis „Rahmenvertrag prüfen“
  bei Preissprüngen; RSS-Impulse (Abschnitt 8) und der Materialteil auf der Seite „Absicherung“ folgen später.
- `RISKV.free` bleibt: `openRisk` bekommt nur den Unterschied zum Materialteil unter Standardverträgen (`pf.sc.risk.d`, nicht
  über 0), so bleiben Note und Multiple einer Firma mit Standardverträgen gleich.
- Kein Prüfzähler `npcTouch`: Der Einkauf liest Computerfirmen nur (Note, Streiks, Chronik, Fusionen) und schreibt nie.
- Laufzeiten und Bestände in echten Handelstagen (`RT_QD = 63`, Skalierung `dayScale`), damit Turbo- und Kurzquartale
  dieselben Anteile ergeben.
- Vorzeitiger Ausstieg aus einem laufenden Rahmenvertrag (auf Spot oder Lieferantenwechsel) kostet die Ablösung zum
  Marktwert: `max(0, Σ_i (lock_i − avgForward_i(Rest)) · need_i · ins_i · Rest/qd) · (1 − π)` aus der Kasse
  (`firmsc.frameExit`). Ohne sie lohnte die „Ratsche“ (bei fallenden Preisen aussteigen und neu festschreiben): Messung
  `scsim.mjs --policies auto,ratsche` vorher +0,47 % je Quartal gegen den Autopiloten bei geringerer Streuung, nachher
  −0,44 % (jede Neufestschreibung kostet die Gebühr, der Ausstieg nichts mehr ab).
- Einkaufsindizes ohne Trend (Prüfung 200 Welten × 500 Tage, Test in `firmsc1.test.js`): Mittel je Index zwischen
  −0,4 und +0,4 %, Schwankung wie σ plus Sprünge (Stahl 12,8 %, Fracht 21 %). Einzelne Läufe liegen über Monate bis zu
  ±25 % neben dem üblichen Preis (Halbwertszeit 45–120 Tage) – das ist Schwankung, keine Drift.
- Entscheidungen und Protokoll des Einkaufs stehen nur im Reiter Einkauf; der Reiter Produkte zeigt die übrigen und einen
  Hinweis mit Sprung zum Einkauf. Die Wochenzusammenfassung nennt den Reiter des Bereichs. Beträge im Kopf und beim Bedarf
  zusätzlich als Anteil am Quartalsgewinn.
- Admin-Aktionen heißen `firmScEvent` und `scIndexJump` (nur Schnittstelle, ohne Knopf und ohne `adminUndo`).
- Rivalen entscheiden sofort nach Empfehlung (wie Stufe 0). Störungen gibt es für alle Firmen, auch Rivalen, erst ab dem
  zweiten Bericht nach dem Anlegen (`scrules.FIRST_EVENT_R`).

### 4.1 Ziel

Jede Firma kauft ihre Vorprodukte bei drei bis fünf erfundenen oder börsennotierten Lieferanten ein – mit Preis,
Liefertreue, Qualität und Vertragsart. Preise folgen den Einkaufsindizes; Rahmenverträge sichern sie ab, Zweitlieferant
und Sicherheitsbestand sichern die Menge ab. Ausfälle, Preisschocks, Qualitätsmängel und Insolvenzen werden konkret –
mit Namen, Frist und Wahl.

### 4.2 Datenmodell

```js
pf.sc.sup = [{
  id, name,                       // erfunden (Namensbaukasten wie firmclients.clientName, eigene Liste SUP_KINDS) oder Name der Computerfirma
  npc: null | 'CHMX',             // notierte Computerfirma als Lieferant
  region: 'kesselbach',           // Sitz (Stufe 2: Transportweg)
  ins: { stahl: 0.7, teile: 1 },  // Anteil am Einkauf je Vorprodukt (je Vorprodukt über alle Lieferanten Summe 1)
  rel: 91,                        // Liefertreue 0–100 (erfundene: fest; Computerfirmen: aus öffentlichen Daten, 4.5)
  qual: 78,                       // Qualität 0–100
  sur: 0.012,                     // Auf- oder Abschlag auf den Indexpreis
  con: { kind: 'rahmen' | 'spot', lock: { stahl: 1.04 } | null, end: <Bericht>, fee: <€> },
  pay: 30,                        // Zahlungsziel an diesen Lieferanten (Stufe 2: Verbindlichkeiten)
  since, flags: { warn: false },  // warn: Lieferant in Schwierigkeiten (öffentlich)
  out: null | { f: 0.6, until: <Tag>, kind: 'teil' | 'total' | 'insolvenz' },   // laufende Störung
}];
pf.sc.stock = { stahl: { days: 10, tgt: 10 }, ... };   // Sicherheitsbestand je Vorprodukt in Tagen Bedarf
pf.sc.plan  = { need: { stahl: <€ je Quartal>, ... }, sur: { stahl: 0.004 }, l: <Planquote Ausfall>, rw: <Planquote Nacharbeit> };
```

### 4.3 Lieferanten anlegen (auch Migration)

`ensureSup(F, pf)` mit `scRand(F, pf, 'sup', …)`, also bei Migration und Neugründung gleich:

1. Bedarf je Vorprodukt: `need_i = Σ_p V_plan,p · k_p · mat_p · share_{p,i}` (€ je Quartal), Vorprodukte mit `via`
   eingeschlossen (Menge), ohne Produkte: Branchenstückliste mit dem Materialanteil `matK · COST_BASE · E` als Bedarf
   (das „Stammgeschäft“).
2. n = 3–5 Lieferanten. Jedes Vorprodukt bekommt einen Hauptlieferanten; Lieferanten dürfen mehrere Vorprodukte führen.
3. Computerfirma als Lieferant mit 40 % Chance, wenn es zum Vorprodukt einen passenden Kandidaten gibt (Tabelle), sie
   notiert und nicht eingestellt ist:

   | Index | Kandidaten (Computerfirmen) |
   |---|---|
   | stahl | STHL, BAUW |
   | chips | PLTN, SNSR, NVLT |
   | chemie | CHMX, LACK |
   | zellen | GRNH (Speicher), sonst erfunden |
   | teile | ZULF, VNTL, ROBO |
   | wirkstoff | VITA, ZLPF |
   | papier | SLBR (Glas und Verpackung), sonst erfunden |
   | bau | BAUW, KALI |
   | lizenz | QBIT, BSTX |
   | rechen | QBIT, WBTK, GLSF |
   | netz | STWK, WMNT |
   | fracht (Stufe 2) | FRHT, KRFT, LFTX, PKTB |
   | gas/oel/strom (via energie) | HLIO, NRDW, SOLR |

   Niemals die eigene Firma, nie eine Spielerfirma (die kommt erst mit Stufe 4 über einen Vertrag).
4. `rel` 70–98, `qual` 50–95, `sur = 0,02 · (rel − 85)/13 + 0,02 · (qual − 72)/23 + 0,01 · (2u − 1)`: besser ist teurer.
   Danach je Vorprodukt den mengengewichteten mittleren Aufschlag auf 0 verschieben (`plan.sur_i = 0`): Die Lieferanten
   beim Umstellen sind genau „der Plan“ – kein Sprung.
5. Vertragsart: Branchen mit `pricing ≥ 0,6` starten mit Rahmenvertrag (2 Quartale), die übrigen mit Spot; Laufzeiten
   gestaffelt (`end = reports + 1 + i mod 4`), damit nicht alles im selben Quartal ausläuft.
6. Sicherheitsbestand Standard: 10 Tage (verderblich 5, digital 0).

### 4.4 Preise und Abweichung Einkauf

Bezahlter Preis je Vorprodukt (relativ zum Bezugspreis 1):

```
c_i = Σ_s ins_{s,i} · (1 + sur_s) · ( con_s = rahmen ? lock_{s,i} : 1 + x_i )      x_i = 0 für via ≠ null
```

Abweichung je Quartal (Buchung nach dem Bericht, `why: 'einkauf'`):

```
A_preis = − Σ_i need_i · (c_i − (1 + plan.sur_i)) · (1 − π)              π: Weitergabe an die Kunden (Tabelle 3.3, mengengewichtet)
```

`c_i` ist das Mittel über die Handelstage des Quartals (täglich mitgeschrieben, Spot zum Tagespreis). Deckel
`±firmScBuyCapE` (0,5) · E. Erwartungswert 0, weil `E[x_i] = 0` und Rahmenpreise der Terminpreis sind.

Strukturelle Änderungen (Lieferantenwechsel, Anteil verschieben) ändern `plan.sur_i` und damit dauerhaft das
Gewinnniveau: `C.level(s, −Δsur · need_i · (1 − π) / E)` über `C.mut`, `why: 'einkauf'`.

**Rahmenvertrag**: Preis = `scForward(i, Laufzeit)` beim Abschluss, Gebühr `firmScFrameFee` (0,4 %) × Quartale ×
gedeckter Bedarf, sofort aus der Kasse (wie `R.HEDGE_FEE`); der Finanzvorstand senkt sie (`R.keyHedge`). Vorteile:
(a) kein Preisrisiko, (b) Vorrang bei Engpässen (4.6), (c) zählt als Absicherung in `firmrisk.openRisk` (Bonität und
Bewertung, 4.9). **Spot**: Tagespreis, keine Gebühr, bei Engpässen nachrangig.

**Vorratskauf** (Sicherheitsbestand erhöhen) kostet den Terminpreis für die mittlere Lagerdauer, nicht den Tagespreis:
Lieferanten verkaufen nicht unter dem erwarteten Preis. Spekulation auf Preise läuft nur über die Absicherung, nicht
über das Lager.

### 4.5 Liefertreue der Computerfirmen als Lieferanten

Nur aus öffentlichen Daten (kein Blick auf verdeckte Werte wie `f.pre` oder angekündigte, noch nicht veröffentlichte
Ereignisse):

```
rel = 92 − 2 · max(0, Note − 8) − (Streik in ihrer Branche laut population.strikes ? 10 : 0)
         − (Gewinnwarnung, Rückruf oder Panne in den Nachrichten der letzten 30 Handelstage ? 5 : 0)
```

`flags.warn` (öffentlich, „Lieferant in Schwierigkeiten“) ab Note B− (Kerbe ≥ 14) oder bei laufender Übernahme/Fusion.
Insolvenz bzw. Einstellung der Aktie (`credit.default`, `delist`) → sofort Totalausfall mit Ersatzentscheidung.

**Kein Rückweg in die Computerfirma:** Einkäufe der Spielerfirmen ändern nichts an Zahlen, Kurs oder Meldungen der
Computerfirma. Sonst könnte ein Spieler die Aktie seines Lieferanten über eigene Bestellungen treiben. Prüfzähler
`F.sc.npcTouch` muss 0 bleiben (Invariante 11.7).

### 4.6 Störungen und Ereignisse

Alle Würfel täglich je Lieferant mit `scRand`, Wahrscheinlichkeiten je Quartal geteilt durch `qd` (Handelstage je
Quartal).

| Ereignis | Wahrscheinlichkeit je Quartal | Wirkung | Entscheidung |
|---|---|---|---|
| Teilausfall (Verzug) | `(1 − rel/100) · 0,6` | liefert 50–80 % für 3–12 Handelstage | nein (Autopilot greift: Bestand, Zweitlieferant) – nur Meldung |
| Totalausfall (Brand, Maschinenschaden) | `firmScFailP` (0,02) × (warn ? 4 : 1) | liefert 0 % für 10–30 Handelstage | ja: `ausfall` |
| Qualitätsmangel | `(1 − qual/100) · 0,3` | Nacharbeit 0,02–0,08 E; Qualität der betroffenen Produkte −5; bei `hochwertig` oder q < 45 mit 30 % Krise `rueckruf` (bestehend) mit Lieferantenname | nein bzw. Krise |
| Insolvenz (erfundene) | `firmScInsolvP` (0,006) | Totalausfall ohne Ende | ja: `ersatz` |
| Sonderkondition | 0,05 | `sur` −3 Punkte für 2 Quartale | nein (gute Nachricht) |
| Preissprung, Preisrutsch | Index (Tabelle 2.3) | über `x_i` | nein; bei Sprung ≥ +0,25 Hinweis „Rahmenvertrag prüfen“ |

**Versorgung je Tag und Vorprodukt**: Lieferung `L_i = Σ_s need_i/qd · ins_{s,i} · f_s` (f = 1 ohne Störung). Lücken
schließen in dieser Reihenfolge: Sicherheitsbestand (Tage), Zweitlieferant (bis +50 % seiner üblichen Menge nach
2 Tagen, Preis +10 %), Spotmarkt (+30 %, bei Engpass im Index `x_i > 0,3` höchstens 50 % der Lücke; Rahmenkunden zuerst).
Verfügbarkeit je Produkt `a_p = min_{i ∈ bill(p)} Versorgung_i / Bedarf_i`; entgangener Deckungsbeitrag
`L_tag = Σ_p DB_plan,p / qd · (1 − a_p)`. Bestand füllt sich nach der Störung mit einem Drittel des Ziels je Tag wieder auf.

**Planquote**: `ℓ` = erwarteter entgangener Deckungsbeitrag unter dem Autopiloten (Startwert 1,5 % des geplanten DB bei
vollem Kreislauf, 0,8 % Netz, 0,4 % Lizenz; `firmsim` kalibriert je Branche und schreibt den gemessenen Wert in
`scrules.PLAN_L`). Buchung `A_ausfall = ℓ · DB_plan − L_quartal` (ohne Teile, die schon über `gbias` liefen, 2.8).
Ebenso Nacharbeit: `A_nach = rw · E − Nacharbeit_quartal` mit `rw` aus dem Mittel der Qualitätsmängel.

**Bestehende Zufallsereignisse, die sich überschneiden:**

- Krise `lieferengpass` (`R.CRISES`) bleibt in der Zufallsauswahl (`firmops.openCrisis`), wird aber konkret: Text nennt
  Hauptlieferant und Vorprodukt; die Kosten der Optionen sinken mit der Deckung `cover = min(1, Bestandstage/15 +
  Anteil Zweitlieferant)` um `cover · 60 %`. So bekommt Absicherung einen Wert gegen ein heute schon im Mittel teures
  Ereignis; die Gebühren der Absicherung sind darauf kalibriert (4.8).
- Insider-Art `lieferproblem` (`firmmodel.INSIDE`, `drawInside`) bleibt mit unverändertem Betrag `x` (Mittel aller
  Insider-Arten bleibt 0); mit Stufe 1 nennt der Text einen echten Lieferanten aus `pf.sc.sup`. Kein zusätzlicher Betrag.
- `firmrisk.shock` (Energie, Dollar) bleibt unverändert; Einkaufsindizes haben eigene Sprünge.

### 4.7 Entscheidungen (Frist und Vorgabe)

| Art | Wann | Möglichkeiten | Frist | Vorgabe (Autopilot) |
|---|---|---|---|---|
| `vertragsende` | Rahmenvertrag läuft mit dem Bericht aus | Verlängern (neuer Terminpreis, 2 oder 4 Quartale) · Auf Spot umstellen · Wechseln zu Angebot B (Name, Preis, Liefertreue, Qualität) | `firmScDays` (5) | Verlängern 2 Quartale, außer `rel < 80` und Angebot B hat `rel ≥ 85` → Wechseln |
| `ausfall` | Totalausfall | Zweitlieferant hochfahren (wenn vorhanden) · Teuer am Spotmarkt zukaufen (+30 %) · Produktion drosseln | `firmScEventDays` (2); bis dahin läuft die Vorgabe schon | die günstigste nach erwartetem Verlust: Spot, wenn Marge der betroffenen Produkte > 30 % Aufschlag × Materialanteil, sonst drosseln |
| `ersatz` | Insolvenz eines Lieferanten | Angebot A · Angebot B (je Preis, Liefertreue, Qualität, Region) | 3 | höchste Punktzahl `rel + 0,5 · qual − 300 · sur` |
| `warnung` | Lieferant bekommt `flags.warn` | Zweitlieferant aufnehmen (30 %) · Bestand auf 20 Tage · Nichts tun | 5 | Zweitlieferant, wenn der Lieferant > 40 % eines Vorprodukts liefert, sonst nichts |

Ohne Frist (Einstellungen auf der Seite Einkauf, ein Tipp je Zeile):

- Vertragsart je Lieferant (Rahmen 2/4 Quartale, Spot).
- Zweitlieferant je Vorprodukt (aus/an; Anteil 30 %; Einrichtung 0,02 E aus dem Budget `einkauf`; Preisaufschlag des
  Zweitlieferanten im Mittel +1,5 Punkte → strukturell über `plan.sur_i`).
- Sicherheitsbestand je Vorprodukt (0 / 5 / 10 / 20 Tage, verderblich höchstens 10). Kosten: Lagerkosten nach Lagerart
  (3.6) auf den Bestandswert, ab Stufe 2 zusätzlich Kapitalbindung (5.6). Vorher (nur Stufe 1) eine Pauschale
  `firmScHoldK` (1,25 % je Quartal) für die Finanzierung.

### 4.8 Ohne Drift: Kalibrierung der Absicherung

- `E[A_preis] = 0`, `E[A_ausfall] = 0`, `E[A_nach] = 0` unter dem Autopiloten (Test 11.2, je Branche).
- Rahmenvertrag: erwarteter Nutzen = Vorrang bei Engpass (weniger Ausfall) + Bonität/Bewertung; Gebühr so gewählt, dass
  der Nutzen ohne Bonitätseffekt 80–100 % der Gebühr deckt.
- Zweitlieferant und Sicherheitsbestand: Kosten (Aufschlag, Lagerkosten, Kapital) ≈ erwartete Ersparnis bei Ausfällen und
  bei der Krise `lieferengpass` (±20 %).
- Wer jede Absicherung nimmt, darf im Mittel höchstens 1 % Gewinnniveau verlieren; wer keine nimmt, höchstens 1 % gewinnen
  (aber mit doppelter Streuung). Gemessen mit `firmsim` über 3.000 Läufe × 24 Quartale.

### 4.9 Bonität, Bewertung, Absicherung

`firmrisk.openRisk` bekommt einen Teil „Material“: `Σ_i (need_i / (COST_BASE · E)) · σ_i · (1 − Rahmenanteil_i)` für
Vorprodukte ohne `via`. Dieser Teil geht wie die offenen Energierisiken in `b.riskAdj` (Note) und `f.riskLog` (Multiple);
Rahmenverträge senken ihn. Die bestehende Absicherung (`firmops.hedge`) bleibt für Strom, Gas, Öl und Dollar; die Seite
„Absicherung“ zeigt künftig beide Arten: „Energie: 60 % abgesichert · Material: 45 % über Rahmenverträge“.

Damit sich die Bewertung nicht verschiebt: `RISKV.free` (heute 0,08) steigt um den mittleren Materialteil einer Firma
unter Standardverträgen, sodass eine Firma mit Standardverträgen dieselbe Note und denselben Multiple hat wie heute.

### 4.10 Insider und Öffentlichkeit

- Totalausfall, Insolvenz eines Hauptlieferanten, Rückruf nach Qualitätsmangel: wesentlich ab `|x| ≥ firmScAdhocK`
  → `scInside(…, 'lieferproblem', oneOff: true)`. Der Spieler sieht: „Insiderinformation – bis zur Ad-hoc-Meldung
  (‚Prognosesenkung‘) sind Eigengeschäfte gesperrt“.
- Öffentlich (Firmenporträt, `publicView`): Namen der Hauptlieferanten und ihre Anteile (wie Großkunden im
  Geschäftsbericht), Warnhinweis bei Computerfirmen in Schwierigkeiten (ist ohnehin öffentlich). Laufende Störungen erst
  nach Meldung bzw. Zahlen.
- Nachrichten bei notierten Firmen nur für Meldungen nach der Ad-hoc bzw. nach den Zahlen (wie `firmclients.publicView`).

### 4.11 Oberfläche (Stufe 1)

- **Meine Firma → Geschäft → Einkauf** (neuer Unterreiter `einkauf` in `SUBS.geschaeft`):
  - Kopf: Ampel „Versorgung“ (grün: alles geliefert; gelb: Störung, gedeckt; rot: Produktion gedrosselt), Kosten des
    Quartals gegenüber Plan („+1,2 Mio. € über Plan, davon Stahl +0,9“).
  - Karte je Vorprodukt: Indexkurve 60 Tage (Sparkline), Bedarf je Quartal, Lieferanten mit Anteil, Vertragsart und Ende,
    Bestand in Tagen (Balken mit Ziel), Schalter Zweitlieferant.
  - Karte je Lieferant: Name (bei Computerfirmen mit Kürzel und Link zur Aktie), Region, Liefertreue, Qualität,
    Auf-/Abschlag, Vertrag, Warnhinweis.
  - Offene Entscheidungen oben, mit vorausgewählter Empfehlung und Frist („bis Handelstag 412 – sonst: Verlängern“).
- **Mein Tag** (`registerTodo('firmsc', …)`): `ausfall` → Gruppe `urgent`; `vertragsende`, `ersatz` → `today`;
  `warnung`, „Bestand knapp“ (< 3 Tage) → `watch`. Ziel `{ view: 'gruender', area: 'geschaeft/einkauf' }`.
  `firminfo.todo` (Bereichszähler) entsprechend.
- **Übersicht** der Firma: Kachel „Lieferkette“ (Ampel, höchstens drei offene Punkte).
- **Gewinnbrücke** im Quartalsbericht: Zeile „Einkauf und Lieferanten“ mit Unterzeilen Preis, Ausfälle, Nacharbeit.
- Hilfe (`helptext.js`, neuer Eintrag `firmaeinkauf`), Begriffe: **Einkaufsindex**, **Rahmenvertrag**, **Spotpreis**,
  **Terminpreis** (vorhanden: auf Material erweitern), **Zweitlieferant**, **Sicherheitsbestand**, **Liefertreue**.
  Kerntext „Wirkung“: „Preise der Vorprodukte schwanken um ihren üblichen Wert. Was über dem Plan liegt, kostet Kasse,
  was darunter liegt, bringt Kasse – im Mittel gleicht sich das aus. Absicherung kostet etwa so viel, wie sie im Mittel
  erspart; sie lohnt sich, wenn ihr mehr wisst als der Durchschnitt.“

### 4.12 Admin und Diagnose (Stufe 1)

- Admin-Zeile: Lieferantenzahl, Anteil Rahmen, Anteil Computerfirmen, laufende Störungen, Bestandstage Ø, Summe
  `ledger.einkauf`.
- Admin-Aktionen (nur Testbetrieb und Spielleitung, `adminUndo`-fähig): Störung auslösen (`firmScAdminEvent {firm, sup,
  kind}`), Indexsprung setzen (`scIndexAdmin {i, jump}`).
- Diagnose `firmenLieferkette`: Ereignisse je Art, Planquote vs. Ist je Branche, Mittel der Abweichungen / E (Soll nahe 0),
  Anteil Entscheidungen durch Spieler vs. Autopilot, verpasste Fristen.
- Diagnose `scIndex` (`covers: ['meta:scIndex', 'modul:scIndex']`): Indexwerte, Sprünge, RSS-Impulse, Grundton.

### 4.13 Einstellungen, Migration, Tests, Dateien (Stufe 1)

Einstellungen: Abschnitt 10, Gruppe „Spielerfirmen: Lieferkette“. Migration: 4.3 (Lieferanten so, dass `plan.sur = 0`),
`pf.sc.v` 1 → 2; Firmen ohne Produkte bekommen das Stammgeschäft als Bedarf. Tests: 11.2–11.5. Kein neues Modul: Die Logik
steht in `firmsc.js` (Abschnitt Einkauf), reine Regeln in `scrules.js`. Ändern: `scindex.js` (Indizes an), `firmrisk.js` (`openRisk`, `RISKV.free`), `firmops.js`
(`openCrisis`: Text und Kostenfaktor `lieferengpass`), `firmmodel.js`/`firmgov.js` (Text `lieferproblem`),
`firmplay.js` (`BUDGET_KINDS`), `firmbot.js` (Rivalen: Autopilot), `public/js/firmctl.js` (Reiter Einkauf),
`public/js/firmsc.js` (neu: Darstellung), `diagsections.js`, `settings.js`.

---

## 5. Stufe 2: Lager und Logistik, Kapitalbindung

**Stand: umgesetzt** (`firmScStage` Vorgabe 2 im Betrieb, 0 im Testbetrieb). Gebaut in `server/src/firmlog.js` (meldet sich
über `firmsc.registerStage` und `registerKind` an, `firmsc.js` bleibt frei von Einzelheiten): Migration ohne Sprung (5.3,
`pf.sc.v` 3 = `firmlog.LOG_V`; `firmsc.SC_V` bleibt 2, damit die Tests der Stufe 1 gelten), Werk und weitere Lager (5.4,
ab Mittelstand), Wege je Strom mit Fracht, Lieferzeit, Lieferquote (5.5), Wetter und Streiks mit Entscheidungen
`unwetter`, `streik`, `spedersatz`, `spedwarn` (5.6), Spediteur oder eigener Fuhrpark (5.7), Transport-CO₂ im
Verantwortungs-Rating (5.8, Teil `transport` in `firmesg.target`), Umlaufvermögen `bs.wc` mit `credit.onWorkingCapital`
(5.9), Wirkung der Lieferquote auf die Zufriedenheit (`firmclients.satTarget` Eingang `otif`), Zahlungsziele 30/60/90,
Insider bei Spediteur-Insolvenz und Lagerbrand (5.11), Reiter **Geschäft → Lager & Logistik** mit kleiner Karte (Werk,
Lager, Ströme), Kachel „Logistik“, Karte **Kapitalbindung** im Bereich Geld, öffentliche Lager in der Karte (`geo.js`
`wh[]`, Lageplan im Porträt, Kartentitel), Mein Tag („Lager voll“ unter `watch`, Unwetter/Streik unter `today`, Deckel
`firmScTodoMax` gemeinsam), Hilfe `firmalogistik` und Begriffe, Admin-Aktion `firmScLogEvent` (`streik`, `spedinsolvenz`,
`brand`), Diagnose (Abschnitt „logistik“ in `firmenLieferkette`), Prüfregel „Lieferkette“ erweitert (Werkslager, Lieferquote
0–100, `wc` endlich und ≥ 0, Kasse und Schulden ≥ 0), Dauerlauf mit Stufe 2. Tests: `src/firmlog.test.js`.

Noch nicht gebaut (bewusst zurückgestellt): Analystenthemen `kapitalbindung`/`lieferkette` in der Telefonkonferenz, Satz in
der Börsenzeitung, Coach-Hinweise und Gründe in `quarterGrade` (5.10); eigene Kartenebene „Meine Lieferkette“ in der großen
Karte (stattdessen kleine Karte im Reiter); Diesel des Fuhrparks über `quarterEnergy` (stattdessen Ölanteil
`FLEET.oil` im Tagespreis der Fracht); eigene Logistikfirmen als Spediteure anderer Spielerfirmen (Stufe 4).

Abweichungen von der Vorlage:

- Entfernungen aus einer festen Tabelle (`scrules.KM`, Ausland über `ABROAD_KM`) statt aus Kartenkoordinaten; Schiene und
  Schiff zahlen festen Vor- und Nachlauf (`MODES.fix`), lohnen sich also erst auf langen Wegen. Nur der Anteil
  `LOG_EXPO = 0,5` der Fracht und der Ware unterwegs wirkt (wie `EXPO_K` im Einkauf; mit vollem Anteil lag die Abweichung
  über dem Schwankungsbudget).
- Kapitalbindung: Grundwert `NWC0` wird mit dem heutigen Umsatz neu gerechnet; in die Nettoschulden geht nur `delta`
  (Bestand über dem üblichen, Ware unterwegs, Zahlungsziele) – der Autopilot bindet also nichts. Kapitalkosten auf den
  Mittelwert über das Quartal (`lacc.wcInv`, `lacc.wcAp`), nicht auf den Stichtag: Bestand vor dem Bericht absenken bringt
  nichts (Messung „spam“). In die Bilanz geht der höhere Wert aus Stichtag und Quartalsmittel (`lacc.wcSum`): Bestand kurz
  vor dem Bericht abbauen senkt weder Nettoschulden noch Verschuldung (Kreditauflagen); echter Abbau zeigt sich nach einem
  vollen Quartal (Test „Stichtag“). Satz `(kd + firmScWcSpread) / 4`. Frei gewordenes Kapital (`delta < 0`) senkt die
  Nettoschulden, zählt in `credit.metrics.lev` aber nicht (kein Umgehen von Kreditauflagen); `onEarnings` steuert die
  Bilanz ohne `delta`, damit es nicht „wegfinanziert“ wird.
- Migration: Entscheidungen von vor der Umstellung (z. B. 20 Tage Bestand aus Stufe 1) stecken schon in den Zahlen;
  `lplan.wc0` hält sie als Bezug fest, damit `delta` bei 0 beginnt (kein Sprung der Nettoschulden).
- Lagerkosten ab Stufe 2 ohne Finanzierungspauschale: `holdRateWh = Satz der Lagerart − HOLD_WC (0,5 Punkte)`, weil die
  Kapitalbindung die Finanzierung trägt (rund 1,75 % je Quartal statt 1,25 %); Summe wie in Stufe 1.
- Zahlungsziele: Preisaufschlag 0,6 bzw. 1,2 Punkte (statt 0,5/1,2) auf dieselbe Basis wie die Kapitalbindung (bepreiste
  Vorprodukte nach Weitergabe π). Mit der ganzen Materialbasis als Verbindlichkeit lag „90 Tage überall“ bei +0,38 % je
  Quartal über dem Autopiloten, jetzt bei +0,05 %.
- Erwartete Störungen und Bezug der Lieferquote: aus einem fest gerechneten Jahr Wetter (`expectOf`, 364 Tage, Streikquote
  `STRIKE.p`) statt aus Simulation; Wetter am Eingang zählt nicht (Bestand puffert). Unwetter-Entscheidungen nur, wenn
  eine Zusage verfehlt würde oder verderbliche Ware betroffen ist (Anteil ≥ 20 %), höchstens alle fünf Tage sichtbar.
- Netzausfall: Entschädigung je Sturmtag im Mittel 0,2 % von E (× Anteil der betroffenen Standorte, fest ±50 %) statt
  1–3 % je Ereignis.
- Spediteurverträge verlängern sich selbst (keine Entscheidung „Vertragsende“); erfundene Spediteure im Mittel
  Zuverlässigkeit 92 (`CARRIER_REL` 86–98) wie der Branchenbezug, sonst driftete die Lieferquote des Autopiloten.
- Lager nur für Branchen mit eigenen Transporten; Sicherheitsbestand 30/40 Tage nur mit Kapazität (`stockCap`).
- Luftfracht gestrichen (`MODES.luft.off`, `modeOk` lehnt ab, alte Stände fahren als Straße): Ins Ausland braucht die
  Straße ab Wiborg 1,7 Tage, Luft 1,5 Tage – bei vierfachen Kosten. Gemessen kostete „Luft, wo möglich“ 0,9 % E je Quartal
  (Konsum über 10 %) für +0,04 Punkte Lieferquote; als Standard der Pharma (Ausland) lag „Straße statt Luft“ bei +2,25 % je
  Quartal ohne Verlust an Lieferquote. Pharma fährt jetzt Straße. Eine Nische (Streik, Schnee, enge Zusage) trug die Kosten
  nicht annähernd, deshalb kein Krisenwerkzeug „Luft“, sondern Ersatzspediteur und Umleiten.
- Industrie fährt als sperrige Branche Schiene wie Automobil, Chemie und Verteidigung (vorher Straße: „billig“ brachte der
  Industrie +0,78 % je Quartal bei −4,3 Punkten Lieferquote, jetzt +0,07 %).
- Messung mit Krise „Lieferengpass“ wie in Stufe 1 (Wahrscheinlichkeit je Branche, Kosten der besten Möglichkeit × (Faktor
  − 1)): Ohne sie fehlte der Nutzen des Sicherheitsbestands, „schlank“ lag scheinbar +0,24 % über dem Autopiloten.
- Geldwert der Zufriedenheit (`scrules.SAT_E`, `scripts/satvalue.mjs` mit den Regeln aus `firmclients.js`): ein Punkt im
  Ziel ändert über Verlängerung, Kündigung und Neukunden das Gewinnniveau eingeschwungen um rund 0,11 % (im Mittel der
  ersten 16 Quartale 0,08 %); „netto“ in der Messung rechnet die Zufriedenheit damit in Geld um.
- Register der Stufen und Entscheidungsarten in `scstages.js` (ohne Importe), damit sich `firmlog.js` über den Importkreis
  (`firmsc → firmops → … → firm.js → firmlog`) anmelden kann, bevor `firmsc.js` ausgewertet ist.

**Messung** (`node scripts/scsim.mjs --stage 2 --worlds 4 --firms 30 --quarters 16 --seed 1|2|3`, echte Regeln aus
`firmlog.js` und `firmsc.js`, Wetter fest je Tag und Region, Streiks fest gewürfelt, Krise „Lieferengpass“ wie in Stufe 1; je
Quartal in % von E, Mittel der drei Läufe, „Zufriedenheit“ = Wirkung der Lieferquote in Punkten, „netto“ = Geld plus
Zufriedenheit × `SAT_E` (0,11 % je Punkt), „Umwelt“ = Teil Transport im Verantwortungs-Rating):

| Politik | gegen Autopilot | netto | Lieferquote | Zufriedenheit | Umwelt | Kapitalbindung |
|---|---|---|---|---|---|---|
| Autopilot (Referenz, Gewinn −0,12 bis +0,07 %, Index-Rauschen) | – | – | 95,3 % | −0,04 | 0 | 0 |
| schlank (kein Sicherheitsbestand) | −0,01 % | −0,01 % | 95,3 % | −0,04 | 0 | −6,4 % E |
| Vorrat (40 Tage, weiteres Lager) | −1,25 % | −1,25 % | 95,3 % | −0,04 | 0 | +15,7 % E |
| eigenes Lager am Standort | −0,65 % | −0,65 % | 95,3 % | −0,04 | 0 | 0 |
| Kontraktlager in anderer Region | −0,78 % | −0,78 % | 95,3 % | −0,04 | 0 | 0 |
| billig (Schiene/Schiff, wo möglich) | +0,01 % | −0,11 % | 91,3 % | −1,12 | 0 | +1,0 % E |
| Straße überall | −0,20 % | −0,16 % | 96,5 % | +0,28 | −1,6 | −2,6 % E |
| eigener Fuhrpark | −0,54 % | −0,49 % | 96,6 % | +0,42 | −1,5 | 0 |
| Verteilzentrum | −1,27 % | −1,26 % | 95,6 % | +0,06 | 0 | −2,6 % E |
| Zahlungsziel 90 Tage überall | +0,05 % | +0,05 % | 95,3 % | −0,04 | 0 | −16,6 % E |
| gierig (billig + schlank + 90 Tage) | +0,04 % | −0,08 % | 91,3 % | −1,12 | 0 | −22,1 % E |
| Hin und Her (Wege täglich, Bestand vor dem Stichtag runter) | −0,55 % | −0,54 % | 95,4 % | −0,02 | −0,5 | +5,2 % E |

Lesart: Keine Politik schlägt den Autopiloten um mehr als 0,05 % je Quartal in Geld; billige Wege tauschen Fracht gegen
Lieferquote und Zufriedenheit der Großkunden und liegen netto darunter. Ohne Sicherheitsbestand spart man Lager und Kapital
(+0,16 % und +0,11 %), zahlt aber mehr bei Ausfällen und in der Krise „Lieferengpass“ (−0,25 %); in Stufe 1 allein −0,08 %.
Je Branche bleiben Ausreißer bis rund ±0,3 % (z. B. „gierig“ Gesundheit +0,36 %, Automobil −0,29 %). Lager, Fuhrpark und
Verteilzentrum sind Anschaffungen, die sich erst über viele Quartale (Fuhrpark bei hohem Frachtanteil nach rund
25 Quartalen) oder in Krisen rechnen. Hin und Her und Stichtagsspiele verlieren. Streuung des Autopiloten 1,55–1,88 %,
„schlank“ 1,59–1,93 %. Der Autopilot selbst driftet in Störungen, Verderb und Kapital um weniger als 0,02 % je Quartal.

### 5.1 Ziel

Die Ware muss vom Lieferanten ins Werk und vom Werk zum Kunden: über Lager und Verteilzentren auf der Karte von
Wiborien, per Straße, Schiene oder Schiff (Luft gestrichen, siehe oben). Wetter, Streiks und Engpässe bei Spediteuren stören; die
Lieferquote bestimmt die Zufriedenheit der Großkunden. Dazu kommt das Umlaufvermögen in die Bilanz: Vorräte,
Forderungen, Verbindlichkeiten und die Kapitalumschlagsdauer (Cash Conversion Cycle).

### 5.2 Netz auf der Karte

Knoten sind die sechs Regionen (`geodata.REGIONS`), Ort ist jeweils die Hauptstadt der Region (`geopaths.CITIES`);
Ausland über die Grenzübergänge (`roads.js EXITS`) und den Seehafen. Entfernungen in km berechnet `scrules.dist(a, b)`
aus den Kartenkoordinaten (Faktor so, dass Wiborg–Nordhafen 180 km ergibt). Rückfalltabelle, falls die Koordinaten
fehlen:

| km | wiborg | nordhafen | talheim | kesselbach | oberwald | rotenmoor |
|---|---|---|---|---|---|---|
| wiborg | – | 180 | 140 | 160 | 210 | 190 |
| nordhafen | | – | 300 | 220 | 330 | 260 |
| talheim | | | – | 150 | 260 | 230 |
| kesselbach | | | | – | 280 | 300 |
| oberwald | | | | | – | 170 |

Transportwege (`scrules.MODES`):

| Weg | Kosten je Einheit und km (Straße = 1) | km je Tag | Umschlag (Tage) | Zuverlässigkeit (Lieferquote Basis) | CO₂ je Einheit und km | Verfügbar |
|---|---|---|---|---|---|---|
| Straße | 1,00 | 500 | 0,5 | 96 % | 1,00 | überall |
| Schiene | 0,65 | 300 | 1 | 92 % | 0,25 | Hauptstrecken: wiborg, nordhafen, kesselbach, talheim, rotenmoor; Oberwald über die Bergstrecke (Kosten 0,8) |
| Schiff | 0,45 | 250 | 2 | 88 % | 0,15 | Seehafen Nordhafen (Region mit `klima: 'kueste'`), Binnenhäfen Kesselbach (Kanal) und Talheim (Fluss und See); Ausland nur über Nordhafen |
| Luft | 4,00 | 1 Tag gesamt | 0,5 | 97 % | 6,00 | gestrichen (siehe „Abweichungen“ oben); war: nur Ausland, normal/verderblich |
| Netz | – | – | – | 99 % | – | Energie, Versorger, Telekommunikation: keine Fahrten; Störungen sind Netzausfälle |

Die Annahmen zu Strecken und Häfen prüft der Umsetzer gegen `geopaths.js` (Küste, See, Flüsse) und `roads.js`; die
Tabelle ist so gewählt, dass sie zu den Ortsnamen passt (Kanalfracht, Binnenschiff, Weidenau am Fluss, Schilfwangen am See).

Nachfrage je Region (`scrules.DEMAND[sector]`): aus der Bevölkerungsmischung `REGIONS[k].mix` für Endkundenbranchen
(consumer, pharma, health, telecom, media, banks, utilities, realestate), aus `PULL` (Branchenballung) für Industrie,
Auto, Chemie, Verteidigung, Logistik; Auslandsanteil aus `R.ENERGY[sector].usd` plus erschlossene Auslandsmärkte
(`firmabroad`).

### 5.3 Datenmodell

```js
pf.sc.wh = [{ id, kind: 'werk' | 'lager' | 'kuehl' | 'halle' | 'verteil' | 'hafen', region, cap: <Tage Durchsatz>, own: true, day }];
pf.sc.net = { mode: { in: 'strasse', out: 'strasse', export: 'schiff' }, carrier: { id, name, npc: 'FRHT' | null, sur, end } | null };
pf.sc.fleet = null | { day, size: 1 };          // eigener Fuhrpark
pf.sc.otif = { q: 95.2, ref: 94.0, hist: [] };  // Lieferquote (pünktlich und vollständig), Bezugswert der Branche
// Bilanz (credit.js, nur Spielerfirmen ohne Bank): s.fund.bs.wc = { inv, ar, ap, base, delta }
```

Migration: ein Werkslager (`werk`) am Hauptstandort, Kapazität 20 Tage, ohne Kosten (steckt in den Startzahlen),
Transportwege nach Branchenstandard (Tabelle 3.2), Spediteur erfunden (`npc: null`) bzw. eigener Fuhrpark bei
Logistikfirmen. `otif.ref` = Lieferquote des Standardnetzes (gerechnet, nicht gewürfelt).

### 5.4 Lager und Verteilzentren

| Art | Eröffnung (E, aus Budget `logistik`) | laufend (Gewinnniveau, `syncRun`-Schlüssel `lager`) | Wirkung |
|---|---|---|---|
| Lager | 0,15 | 0,0015 | +20 Tage Kapazität |
| Kühllager | 0,25 | 0,0025 | verderblich: Verderb 6 % → 2 %, Lagerkosten 3 → 2,5 % |
| Halle (Freilager) | 0,15 | 0,0015 | sperrig: Lagerkosten 3,5 → 2,5 % |
| Verteilzentrum | 0,30 | 0,0030 | Lieferzeit in die Region und Nachbarregionen −1 Tag, Fracht der letzten Meile −15 %, Online-Vertrieb (Stufe 3) |
| Hafenlager | 0,25 | 0,0025 | nur Nordhafen: Schiff für Ausland ohne Umschlagtag; Kühlversion für verderblich |

Höchstens `firmScWhMax` (3) zusätzliche Lager. Schließen: Abschreibung des Rests (wie `R.SITE_CLOSE` anteilig 0,05 E).
Ein Lager in einer Region ohne eigenen Standort ist erlaubt (Kontraktlager), kostet aber +20 %.

### 5.5 Fracht, Lieferzeit, Lieferquote

**Frachtkosten** je Quartal (Plan zum Bezugsindex, Ist mit `x_fracht`):

```
Fr = Σ_Ströme Menge_m · Gewicht(store) · km · Kosten(Weg) · (1 + x_fracht) · (1 + sur_Spediteur)       eigener Fuhrpark: (1 − 0,20) und kein x_fracht, dafür Öl über Energie
```

Normiert so, dass beim Branchenstandard `Fr_plan = logK · COST_BASE · E`. Ströme: Lieferant → Werk (Region des
Lieferanten), Werk → Lager/Verteilzentrum → Nachfrageregionen (nach `DEMAND`), Werk/Hafen → Ausland.
Gewicht: normal 1, verderblich 1,2 (Kühlung), sperrig 1,8, digital 0.

**Lieferzeit** = Umschlag + km/Tagesleistung (+ Störungen). Zusage je Branche (Tage): consumer 2, pharma 2, health 2,
media 2, tech 3, auto 5, industry 10, materials 7, defense 20, realestate 10.

**Lieferquote (OTIF)** je Quartal = Anteil der Liefertage, an denen Zusage und Menge eingehalten wurden; aus den
täglichen Störungen (Wetter, Streik, Spediteur, Lieferausfälle aus Stufe 1, Lagerbestand) und der Zuverlässigkeit des
Wegs. Wirkung auf die Großkunden: neuer Eingang in `firmclients.satTarget`: `+0,4 · (OTIF − otif.ref)`, gedeckelt ±8.
Mittelwert 0, weil `otif.ref` die erwartete Lieferquote des eigenen Netzes unter dem Autopiloten ist; ein besseres Netz
hebt `otif.ref` nicht mit (sonst wäre Logistik wirkungslos) – aber nur bis zum Branchenbestwert, darüber zählt es nicht.

**Strukturelle Entscheidungen** (Wegwahl, Lager, Fuhrpark, Spediteur) ändern Plan-Fracht und damit dauerhaft das
Gewinnniveau (`C.level`), zusätzlich Lieferzeit, Lieferquote, Vorräte unterwegs (langsame Wege binden Kapital) und
Emissionen. Die Tabellenwerte sind so gewählt, dass beim Branchenstandard die Summe aus Fracht, Kapitalbindung und
erwarteten Störungen für alle sinnvollen Wege innerhalb ±1 % des Gewinnniveaus liegt; die beste Wahl hängt am Produkt
(verderblich: schnell; sperrig: Schiene/Schiff) und an der Lage der Lager.

### 5.6 Störungen und Ereignisse

| Ursache | Quelle | Wirkung | Entscheidung |
|---|---|---|---|
| Sturm an der Küste | `wetter(…, 'nordhafen').art === 'stuermisch'` | Schiff ab/an Nordhafen +2 Tage | `unwetter` (Vortag, aus der Vorhersage für morgen): Umleiten auf Straße (+20 % Fracht für die Menge) · Abwarten |
| Schnee, Frost | `verschneit`, `frostig` | Straße +1 Tag (Oberwald +2), Schiene +0,5 | wie oben |
| Gewitter, Nebel | `gewittrig`, `neblig` | Schiene +0,5 bzw. Schiff +1 | keine |
| Netzausfall | `stuermisch`/`gewittrig` in einer Region mit eigenem Netz (Netzbranchen) | Lieferquote −, Entschädigung 0,01–0,03 E | keine |
| Streik im Transportgewerbe | `population.strikes` mit `sector: 'logistics'` | Spediteur: +2 Tage, −20 % Kapazität für die Dauer | `streik`: Eigener Fuhrpark (falls vorhanden) übernimmt · Ersatzspediteur +25 % · Abwarten |
| Streik in der eigenen Firma | `firmlabor.strike` | eigener Fuhrpark und Lager stehen | keine (läuft über die Tarifrunde) |
| Spediteur in Schwierigkeiten | Computerfirma als Spediteur: Note ≥ B−, Gewinnwarnung | Zuverlässigkeit −5 | `warnung` wie Stufe 1 |
| Spediteur insolvent | `credit.default`/`delist` | Notspediteur +25 % bis zum Ersatz | `ersatz` |
| Hafenstreik, Containerstau (echte Meldungen) | RSS-Thema `supply` mit Hafen-/Frachtwörtern (8.3) | Sprung im Index `fracht`, Schiff +1–3 Tage | keine |

Wetter ist fest je Tag und Region und damit für alle gleich vorhersehbar: Wer die Warnung in „Mein Tag“ (Gruppe
`watch`, „Morgen Sturm an der Küste – Schiffsladungen umleiten?“) beachtet, spart; ohne Entscheidung gilt „Abwarten“
(Autopilot leitet nur um, wenn verderbliche Ware betroffen ist).

Planquote der Logistik: erwartete Mehrfracht und Verspätungskosten unter dem Autopiloten (`firmsim`, je Branche und
Netz). Buchung `A_fracht = Fr_plan − Fr_ist` und `A_stoer = Plan − Ist`, `why: 'logistik'`, Deckel ±0,5 E.

### 5.7 Eigener Fuhrpark oder Kontraktlogistik

- **Eigener Fuhrpark**: Anschaffung 0,30 E (Budget), laufend 0,003 (Gewinnniveau), Fracht −20 %, Zuverlässigkeit +2,
  keine Abhängigkeit vom Spediteur. Dafür: Diesel über Energie (der Anteil `oel` in `R.ENERGY[sector]` steigt um
  `logK · 0,4`), Streiks der eigenen Belegschaft treffen auch die Logistik, Emissionen zählen voll ins
  Verantwortungs-Rating. Bei Branchenstandard gleiche Gesamtkosten wie Kontraktlogistik (±10 %).
- **Kontraktlogistik**: Spediteur aus einer Liste: notierte Logistikfirmen (FRHT Straße und Schiene, KRFT Binnenschiff,
  LFTX Luftfracht, PKTB Paketdienst für Online) oder erfundene; Preis über `x_fracht` und Aufschlag, Laufzeit 2 oder 4
  Quartale (Vertragsende wie Stufe 1). Zuverlässigkeit bei Computerfirmen aus öffentlichen Daten (4.5). Aufträge der
  Spielerfirmen ändern nichts an der Computerfirma (4.5).
- Ab Stufe 4 kann eine Spielerfirma der Branche Logistik Spediteur einer anderen Spielerfirma werden (7.7).

### 5.8 Emissionen und Verantwortungs-Rating

Emissionen je Quartal = Σ Ströme Menge · Gewicht · km · CO₂(Weg) (+ eigener Fuhrpark). Intensität = Emissionen ÷ Umsatz,
verglichen mit dem Branchenbezug beim Standardnetz. `firmesg.target`, Teil „Energie und Umbau“, bekommt
`−6 · (Intensität/Bezug − 1)`, gedeckelt ±6 – Mittel 0 beim Standardnetz. Schiene und Schiff verbessern das Rating
leicht, Luftfracht verschlechtert es. Anzeige im Reiter Verantwortung als neue Zeile „Transport“.

### 5.9 Umlaufvermögen in der Bilanz

Neu in `credit.js` für Spielerfirmen (`s.firm`, nicht `bs.bank`):

```
Umsatz_Q = Umsatz je Quartal (firmdepth.revenue(s) / 4)      Kosten_Q = Umsatz_Q − E
Vorräte      INV = Kosten_Q · DIO / 90       DIO = Grundwert der Branche + Δ(Sicherheitsbestand) + Δ(Lager) + Tage unterwegs
Forderungen  AR  = Umsatz_Q · DSO / 90       DSO = Grundwert + Δ(Zahlungsziele, Stufe 3) − Factoring
Verbindl.    AP  = Kosten_Q · matK · DPO / 90  DPO = Grundwert + Δ(eigene Zahlungsziele an Lieferanten)
NWC = INV + AR − AP        Kapitalumschlagsdauer (CCC) = DIO + DSO − DPO (Tage)
```

- `bs.wc = { inv, ar, ap, base: NWC0, delta: NWC − NWC0 }`. `NWC0` = Wert bei der Umstellung nach Branchengrundwerten
  (Tabelle 3.2): Er steckt schon in den Nettoschulden. Nur die Änderung bewegt Geld:
  `onWorkingCapital(s, dNWC)`: `b.nd += dNWC`, `b.wc.delta += dNWC`, `b.cash`/`b.debt` wie in `onBuyback` nachführen,
  Eigenkapital unverändert.
- `onEarnings` (Spielerfirmen): Die Zielverschuldung wirkt auf `nd − wc.delta`, nicht auf `nd`; sonst würde die
  Kapitalbindung binnen zweier Berichte „wegfinanziert“ und bliebe folgenlos.
- Kapitalkosten je Quartal: `(b.kd + firmScWcSpread) / 4 · wc.delta`, gebucht nach dem Bericht (`why: 'logistik'` für
  Vorräte, `'vertrieb'` für Forderungen, `'einkauf'` für Verbindlichkeiten). Negativ, wenn Kapital frei wird. Mittel 0
  beim Standard, weil `delta = 0`.
- Mehr gebundenes Kapital erhöht die Nettoschulden und damit Verschuldung (`metrics.lev`), Note und Kreditauflagen
  (`firmrisk.covenant`) – gewollt.
- Eigene Zahlungsziele an Lieferanten (`sup.pay` 30/60/90): Preisaufschlag +0,5 bzw. +1,2 Punkte (entgangenes Skonto),
  Liefertreue −2 bzw. −5.
- Banken (`bs.bank`): kein Umlaufvermögen in diesem Sinn; Abschnitt entfällt.
- `balanceSnap` (Spielerfirmen) bekommt `inv`, `ar`, `ap`, `ccc`; Firmenporträt und Bilanzansicht zeigen sie.

### 5.10 Analysten

- Telefonkonferenz (`firmcall`, Themenliste): neues Thema `kapitalbindung`, wenn CCC binnen vier Quartalen um ≥ 15 Tage
  gestiegen ist oder ≥ 30 Tage über dem Branchengrundwert liegt; Thema `lieferkette`, wenn die Lieferquote < 90 % oder ein
  Ausfall im Quartal war. Antworten wie bisher offen/vorsichtig/ausweichend.
- Börsenzeitung (Quartalsartikel, Vorlage und `firmai.paper`): ein Satz zu Vorräten und Kapitalbindung, wenn auffällig.
- Gründer-Coach (`firminfo.coach`): Hinweise „Vorräte binden 2,1 Mio. € mehr als üblich“, „Lieferquote unter 90 % –
  Großkunden werden unzufrieden“.
- Quartalsnote (`firmplay.quarterGrade`): Grund „Kapitalbindung gesenkt“ bzw. „Lieferprobleme“ (±0,5 Punkte).

### 5.11 Insider (Stufe 2)

Logistikstörungen sind meist kurz und unwesentlich (Kasse). Wesentlich (`scInside`, `oneOff`) nur bei Insolvenz des
Spediteurs mit Ausfall ≥ `firmScAdhocK` oder Totalausfall des einzigen Lagers (Brand, 0,005 je Quartal, nur mit
`firmScWhFire` an).

### 5.12 Oberfläche (Stufe 2)

- **Meine Firma → Geschäft → Lager & Logistik** (Unterreiter `logistik`): Karte von Wiborien (vorhandene Kartenteile
  `public/js/art/map.js`) mit Werk, Lagern, Lieferantenorten, Hauptströmen (Linienstärke nach Menge, Farbe nach Weg),
  Wettersymbolen und Streiks. Darunter: Lieferquote (Zahl, Ziel, Verlauf), Frachtkosten gegenüber Plan, Transportwege
  (drei Zeilen Eingang/Ausgang/Ausland, je ein Auswahlfeld), Spediteur bzw. Fuhrpark, Lager (Liste, Knopf „Lager
  eröffnen“ mit Region und Art).
- **Meine Firma → Geld**: Karte „Kapitalbindung“: Vorräte, Forderungen, Verbindlichkeiten, CCC (Tage) mit Branchen-
  vergleich und Verlauf; Zinskosten der Kapitalbindung.
- **Karte von Wiborien** (öffentlich, `geo.js`): Ebene „Meine Lieferkette“ nur für die eigene Gründergruppe.
- Mein Tag: `unwetter`, `streik` → `today`; „Lager voll“ → `watch`.
- Hilfe `firmalogistik`, Begriffe: **Lieferquote**, **Verteilzentrum**, **Kontraktlogistik**, **Kapitalbindung**,
  **Kapitalumschlagsdauer (CCC)**, **Vorratsreichweite (DIO)**, **Forderungslaufzeit (DSO)**, **Zahlungsziel (DPO)**.

### 5.13 Computerfirmen (Stufe 2)

Logistikfirmen unter den Computerfirmen bekommen keine Spielerdaten. Der Index `fracht` wirkt über Abschnitt 8 auf
Computerfirmen mit hohem Logistikanteil (Konsum, Chemie) und – mit umgekehrtem Vorzeichen – auf die Logistikfirmen selbst
(teure Fracht = höhere Erlöse).

### 5.14 Einstellungen, Migration, Tests, Dateien (Stufe 2)

Migration 5.3 (Werkslager, Standardnetz, `NWC0` aus Grundwerten, `delta = 0`), `pf.sc.v` 2 → 3. Neu:
`server/src/firmlog.js` (Lager, Netz, Fracht, Lieferquote, Störungen), `firmlog.test.js`. Ändern: `credit.js`
(`wc`, `onWorkingCapital`, `onEarnings`, `balanceSnap`, `companyView`), `firmclients.js` (`satTarget` Eingang `otif`),
`firmesg.js` (`target`: Transport), `firmops.js` (`runTarget`/`syncRun`: Schlüssel `lager`; `quarterEnergy`: Diesel
des Fuhrparks), `firmcall`/`firmpaket1.js` (Themen), `firminfo.js` (Coach), `firmplay.js` (`quarterGrade`),
`scrules.js` (`MODES`, `DEMAND`, `dist`), `geo.js` (eigene Ebene), `public/js/firmctl.js`, `public/js/firmsc.js`,
`public/js/map.js` bzw. Kartenmodul.

---

## 6. Stufe 3: Vertrieb

**Stand: umgesetzt** (`firmScStage` im Betrieb inzwischen 4, 0 im Testbetrieb). Gebaut in `server/src/firmsales.js` (Spielseite,
meldet sich über `scstages.registerStage`/`registerKind` an) und `server/src/salesrules.js` (reine Regeln): Migration ohne
Sprung (`pf.sc.v` 4 = `salesrules.SALES_V`; leere Pipeline, Wege nach Branchenstandard, keine Absicherung, Forderungs-
unterschied 0), Anfragen über das Quartal mit festem Zufall (6.3), Angebote mit Expresslieferung, Gegenangebot mit
Kundenbrief, Würfel `scRand('deal', id, Runde)` (6.4, 6.5), Vertriebswege mit Passung (6.6), Forderungen mit Bonität,
Ausfall, Kreditversicherung und Factoring, Kundeninsolvenz eines Großkunden als Insider (6.7), Konjunktur über die
Branchenstimmung, Preiskampf verschiebt den Rabattbedarf, Großkunden über die Pipeline (6.9, `firmclients.setPipe`,
`addClient` mit festem Zufall), Forderungen in `bs.wc.ar` (Haken `dAr` in `firmlog.wcNow`, mit Stichtag/Quartalsmittel wie
Stufe 2), Schwankungsbudget gemeinsam mit Einkauf und Logistik, Reiter **Geschäft → Vertrieb** (Trichter, Angebote,
Ergebnisse, Wege, Forderungen), Kachel „Vertrieb“, Mein Tag (`angebot`, `gegenangebot` → `today`, „Forderungen überfällig“
unter `watch`, Deckel `firmScTodoMax` gemeinsam), Hilfe `firmavertrieb` und sechs Begriffe, Aktion `firmScSales`,
Admin-Aktion `firmScSalesEvent` (`anfrage`, `grosskunde`, `ausfall`), Diagnose (Abschnitt „vertrieb“), Prüfregel
„Lieferkette“ (Pipeline, Forderungen, Wege, Absicherung), Dauerlauf mit Stufe 3, Messlauf `scripts/scsim.mjs --stage 3`.
Tests: `src/firmsales.test.js`.

Noch nicht gebaut (bewusst zurückgestellt): Ausschreibungen und Staatsaufträge als Abschluss (bleiben wie bisher in
`firmmarket.js`); Computerfirmen als Kunden mit echter Note (Bonität A/B/C fest gewürfelt); `offtext`-Gebiet „Vertrieb“ und
das Nachformulieren durch das Sprachmodell (`firmAiDeal`) – die Kundenbriefe kommen aus festen Vorlagen in `firmsales.js`;
Hebel „Vertriebswege“ in der Vorstandssitzung; Aufteilung der Wirkung des Vertriebsvorstands (`keyLevel` bleibt).

Abweichungen von der Vorlage:

- Abschlusschance: βd je Preisklasse (günstig 0,28, mittel 0,2, hochwertig 0,14 je Punkt) und βt 0,3 je 30 Tage statt
  0,35/0,6; Qualitätsgewicht βq je Klasse (hochwertig doppelt). Damit ist bei mittlerer Lage in jeder Klasse „Standard“
  die Empfehlung, „Hart“ trägt erst mit starker Marke, Zufriedenheit oder Qualität. Gegenangebot nur, wenn das Angebot
  hinter dem Bedarf zurückblieb und höchstens 3 Punkte und 30 Tage fehlen. Abschlussquote unter dem Autopiloten rund 73 %
  (statt p̄ = 0,5); die Größe einer Anfrage ist darauf normiert.
- Plan: je Anfrage beim Eingang die Erwartung unter der Empfehlung (über alle Bedarfe, inklusive Gegenangebot), nicht eine
  Planmenge `PV` je Quartal. Abweichung bei Erledigung jeder Anfrage in vier Posten (`menge`, `rabatt`, `forderungen`,
  `ausfall`), gedeckelt ±`firmScBuyCapE` · E. Die Empfehlung ist das Angebot mit dem höchsten erwarteten Wert (Deckungs-
  beitrag, Rabatt, Express, Ausfall und Kapitalkosten des Zahlungsziels, Wert eines möglichen Großkunden = Anteil ×
  `firmClientLossK` × 8 Quartale × E) – kein festes Angebot schlägt sie im Mittel.
- Pipeline-Deckungsbeitrag `K_PIPE (0,1) · σ_Branche · E`; die Preisklasse ändert Zahl und Größe der Anfragen (günstig
  viele kleine, hochwertig wenige große), Rabattempfindlichkeit und Konjunkturempfindlichkeit (1,3 / 1 / 0,75).
- Vertriebswege firmenweit (nicht je Produkt), Änderung im Reiter Vertrieb statt in der Vorstandssitzung; gilt ab dem
  nächsten Bericht (Hin-und-her-Schalten bringt nichts, Messung „wege“). Wirkung über `C.level` = `K_PIPE · σ · (Wert der
  Mischung − Wert der Ausgangsmischung)`, je Quartal nachgeführt; Marge je Weg gemessen (Händler 0,95, online 1,08 mit
  Retouren und Paketfracht, Ausland 0,97).
- Forderungen: Ausfall je Abschluss täglich (pd je Quartal ÷ Handelstage), dazu ein Bestand „Stammgeschäft im Risiko“
  (`POOL_K` = 10 % der üblichen Forderungen, 50 Schuldner) statt eines pauschalen Postens. Kreditversicherung 0,45 % und
  Factoring 2 % + Zinsanteil je Quartal (statt 0,25 % / 1,2 %): mit der Vorlage wäre Factoring über die ersparten
  Kapitalkosten im Mittel klar besser als der Autopilot gewesen. Absicherung gilt ab dem nächsten Bericht, wirkt über
  `C.level` (Gebühr gegen erwarteten Ausfall und Zinsersparnis) und senkt die Streuung; Factoring setzt die Forderungen
  im Risiko zu 75 % frei (`dAr`).
- Neukunden: `firmclients.quarter` zieht weiter `Math.random()` (gleiche Zufallsfolge) und gibt den Zug an die Pipeline;
  eine Anfrage „möglicher Großkunde“ entsteht mit `min(1, newP / p̄)` (p̄ = gleitende Abschlussquote dieser Anfragen), die
  erwartete Zahl neuer Großkunden bleibt `newP`. Zufriedenheit bestehender Großkunden: gewonnen +6 · (1 − p̄), verloren
  −6 · p̄ (abgelehnt −2 mehr) – im Mittel 0 unter dem Autopiloten.
- Höchstens `firmScDealMax` Vertriebsentscheidungen gleichzeitig offen (Schalter `auto` in `addDecision`); der Vertriebs-
  vorstand zeigt eine verrauschte Einschätzung des Bedarfs (Streuung 4 Punkte ÷ (1 + Stärke)), entscheidet aber nicht.

Messung (`node scripts/scsim.mjs --stage 3 --worlds 3 --firms 30 --quarters 12 --seed 1|2|3`; Wirkung des Vertriebs je Firma
und Quartal in % von E gegenüber dem Autopiloten: Kasse, Wege und Absicherung, Wert neuer Großkunden; „netto“ rechnet die
Zufriedenheit der Großkunden mit `SAT_E` um; Seeds 1 / 2 / 3):

| Politik | ggü. Autopilot | netto | Abschlussquote | Streuung Kasse | Neukunden je Jahr | Zufriedenheit |
|---|---|---|---|---|---|---|
| auto | 0 | 0 | 73,0 / 73,2 / 73,7 % | 1,08 / 1,15 / 1,07 % | 0,60 | 0 |
| rabatt (immer entgegenkommend) | −0,49 / −0,68 / −0,64 % | −0,52 / −0,77 / −0,69 % | 71 % | 1,03–1,09 % | 0,59 | −0,2 bis −0,8 P. |
| hart (immer hart, Gegenangebote ablehnen) | −2,70 / −2,81 / −2,72 % | −4,25 / −4,45 / −4,33 % | 32 % | 1,25–1,35 % | 0,42 | −14 bis −15 P. |
| gierig (höchster angezeigter Wert) | −0,13 / −0,21 / −0,14 % | −0,12 / −0,21 / −0,14 % | 73 % | 1,06–1,11 % | 0,59 | 0 |
| express, annehmen | −0,00 / +0,01 / +0,01 % | +0,00 / +0,01 / +0,02 % | 73 % | wie auto | 0,60 | 0 |
| premium (alles hochwertig) | −0,36 / +0,19 / +0,17 % | −0,39 / +0,13 / +0,12 % | 74 % | 1,11–1,13 % | 0,60 | −0,4 P. |
| günstig (alles günstig) | +0,02 / +0,17 / +0,06 % | +0,08 / +0,18 / +0,08 % | 70–71 % | 1,05–1,13 % | 0,60 | +0,3 P. |
| online, wege (täglich umschalten) | −0,01 / −0,01 / −0,00 % | −0,05 / −0,03 / −0,02 % | 73 % | wie auto | 0,60 | −0,2 P. |
| versich | −0,04 / −0,03 / +0,03 % | −0,04 / −0,04 / +0,03 % | 73 % | 0,89–0,94 % | 0,60 | 0 |
| factoring, stichtag | −0,11 / −0,10 / −0,04 % | −0,11 / −0,11 / −0,03 % | 73 % | 0,89–0,93 % | 0,60 | 0 |

Keine Politik liegt über ~0,2 % je Quartal vor dem Autopiloten; die Schwankung bei „premium“ und „günstig“ kommt aus
den fest gewürfelten Anteilen neuer Großkunden (andere Anfrage-Kennungen), nicht aus der Klasse. Die Preisklasse ist im
Vertrieb ein Tausch aus Menge (Abschlussquote, Zahl der Anfragen), Marge je Anfrage und Risiko (Konjunktur, Streuung),
kein Gewinnhebel. Expresslieferung ist im Messlauf selten möglich (ohne Verteilzentrum und mit Standardbestand).
„stichtag“ (Factoring nur über den Bericht) ist gleich „factoring“: Umstellungen gelten erst ab dem nächsten Bericht.

### 6.1 Ziel

Aufträge fallen nicht mehr nur vom Himmel: Anfragen kommen herein, die Firma macht ein Angebot mit Rabatt, Zahlungsziel
und Liefertermin, der Kunde verhandelt kurz, dann wird abgeschlossen oder nicht. Dazu Vertriebswege (direkt, Händler,
online, Ausland) und das Risiko, dass Kunden nicht zahlen.

### 6.2 Datenmodell

```js
pf.sc.pipe = [{ id, src: 'kunde' | 'neu' | 'ausland' | 'haendler', client: <id Großkunde> | null, name,
  prod: <Produkt-ID>, chan: 'direkt' | 'haendler' | 'online' | 'export',
  qty: <Stück>, price: <Listenpreis>, rating: 'A' | 'B' | 'C',     // Bonität des Kunden (verdeckt bei Neukunden: nur „unbekannt“)
  need: { d: 0.05, t: 60 },                                       // verdeckt: Rabatt und Zahlungsziel, die der Kunde braucht
  stage: 'anfrage' | 'angebot' | 'verhandlung' | 'abschluss' | 'verloren',
  offer: { d, t, fast } | null, round: 0, due, day, decId }];
pf.sc.chan = { <Produkt-ID>: { direkt: .5, haendler: .3, online: .1, export: .1 } };
pf.sc.ar = { mode: 'keine' | 'versicherung' | 'factoring', open: [{ client, amount, due, rating }] };
```

### 6.3 Anfragen

- Je Quartal `n = round(firmScLeadsQ (4) · (1 + 0,5 · (Marke − 50)/50))` Anfragen, über das Quartal verteilt
  (fester Zufall). Herkunft: 40 % bestehende Großkunden (Ausbau), 35 % Neukunden, 15 % Ausland (nur mit erschlossenem
  Land), 10 % Händler-Listungen (Konsum, Pharma, Medien).
- Geplante Pipeline-Menge je Quartal `PV = σ_Branche · Σ_p V_plan,p` (Tabelle 3.2). Gesamtmenge der Anfragen `PV / p̄`
  mit `p̄ = 0,5`: Unter dem Autopiloten wird im Mittel genau `PV` abgeschlossen – das ist der Plan.
- Größe einer Anfrage: `PV/(p̄ · n) · u` mit `u` gleichverteilt 0,5–1,5, auf die Summe normiert.
- Was die Pipeline nicht abdeckt (`1 − σ`), läuft wie bisher als Stammgeschäft (Großkundenverträge, laufender Absatz).

### 6.4 Angebot und Abschluss

Abschlusswahrscheinlichkeit:

```
p = Logistik( βd · (d − need.d)·100 + βt · (t − need.t)/30 + βq · (q − 60)/20 + βs · (Zufriedenheit − 65)/20
             + βb · (Marke − 50)/50 + βk · Wegpassung + βv · Stärke Vertriebsvorstand + βf · fast )
βd = 0,35 je Prozentpunkt, βt = 0,6 je 30 Tage, βq = 0,4, βs = 0,3, βb = 0,2, βk = 0,2, βv = 0,1, βf = 0,3 (nur wenn die Zusage einzuhalten ist)
```

`need.d` ∈ {0, 3, 5, 8, 12} %, `need.t` ∈ {30, 60, 90} Tage (fest je Anfrage; Mittel 5 % und 60 Tage). Ohne Vorteile
ist p = 0,5 bei genau passendem Angebot.

Wirtschaft eines Abschlusses: Menge × Preis × (1 − d) mit Stückkosten wie geplant; `fast` (Expresslieferung) kostet
Fracht +30 % für die Menge und verlangt Bestand bzw. Verteilzentrum (Stufe 2). Zahlungsziel t erhöht die Forderungen
(6.7).

Abweichung Vertrieb je Quartal (`why: 'vertrieb'`): `A_menge = (V_ab − PV) · (P − k)` und `A_rabatt = −(d − 0,05) · P ·
V_ab`; Mittel 0 unter dem Autopiloten (Rabatt 5 %, Ziel 60 Tage), weil der Plan genau diese Politik enthält.

### 6.5 Verhandlung (kurz, höchstens zwei Runden)

1. **Angebot** (Entscheidung `angebot`, Frist `firmScDealDays` = 2): drei vorbereitete Angebote – „Standard“ (5 %,
   60 Tage), „Entgegenkommend“ (8 %, 90 Tage), „Hart“ (2 %, 30 Tage); dazu Schalter Expresslieferung, wenn möglich.
   Die Oberfläche zeigt je Angebot die geschätzte Chance (aus bekannten Werten; `need` bleibt verdeckt, die Schätzung
   nimmt das Mittel) und den Deckungsbeitrag. Vorgabe: Standard.
2. Würfel `scRand(F, pf, 'deal', lead.id, round)`: Abschluss mit p. Sonst, wenn der Abstand klein ist
   (`need.d ≤ d + 4` und `need.t ≤ t + 30`), **Gegenangebot** des Kunden mit genau seinem Bedarf (gerundet).
3. **Gegenangebot** (Entscheidung `gegenangebot`, Frist 2): Annehmen (sicherer Abschluss) · In der Mitte treffen (Chance
   0,6) · Ablehnen. Vorgabe des Autopiloten: Annehmen, wenn der Deckungsbeitrag danach ≥ 60 % des Standards ist, sonst
   in der Mitte treffen.
4. Sonst verloren; Großkunde: Zufriedenheit −3 (bei Ablehnung durch uns −5), gewonnen +3.

Texte: Kundenbrief und Gegenangebot sofort aus der Offline-Textmaschine (`offtext`, neues Gebiet „Vertrieb“: Anfrage,
Gegenangebot, Zusage, Absage; Fakten: Kundenname, Produkt, Menge, Rabatt, Zahlungsziel). Optional formuliert das
Sprachmodell nach (`firmai.js` Punkt 9 „Verhandlung“, Einstellung `firmAiDeal`, Zweck mit Stundenlimit): nur der
Wortlaut, keine neuen Zahlen (`kicheck.factsCheck`), nie die Entscheidung, nie echte Firmen oder Personen. Ohne Modell
läuft alles identisch.

Kein „Ausprobieren“: Der Würfel hängt an Anfrage und Runde, eine Entscheidung ist endgültig (keine Rücknahme durch
Spieler; Admin-Rücknahme bleibt).

### 6.6 Vertriebswege

| Weg | Marge × | Forderungslaufzeit (Tage) | Logistik | Besonderheit |
|---|---|---|---|---|
| direkt | 1,00 | 60 | Werk/Lager → Kunde | Großkunden, Ausschreibungen |
| Händler | 0,90 | 30 | gebündelt an den Händler (Fracht −20 %) | ruhiger Absatz (Mengenstreuung × 0,7) |
| online | 0,95 | 3 | Paketdienst an Endkunden (Fracht +40 %, Verteilzentrum nötig für Zusage 2 Tage) | Retouren 5–15 % (Kosten 0,3 × Stückpreis), nur Endkundenbranchen |
| Ausland | 0,92 | 75 | über Hafen bzw. Grenzübergang | nur erschlossene Länder (`firmabroad`), Wechselkurs und Zölle wie dort |

Mischung je Produkt in drei Stufen je Weg (wenig/mittel/viel) in der **Vorstandssitzung** (bestehende Quartals-
entscheidung, zusätzlicher Hebel „Vertriebswege“; ein Tipp, Vorgabe unverändert). Strukturelle Wirkung (Marge,
Fracht, Kapitalbindung) über `C.level` beim Wechsel; bei Branchenstandard gleich; passende Mischung (z. B. online bei
starker Marke im Konsum) bringt höchstens +1 %.

### 6.7 Forderungen und Ausfallrisiko

- Forderungen entstehen mit jedem Abschluss (`Betrag · t/90` im Mittel über das Quartal) und fließen in `bs.wc.ar`.
- Ausfallwahrscheinlichkeit je Quartal und offener Forderung: `pd(t) · Bonitätsfaktor` mit `pd(30) = 0,4 %`,
  `pd(60) = 0,8 %`, `pd(90) = 1,5 %`; Faktor A 0,5 · B 1 · C 2,5; Computerfirmen als Kunden mit echter Note; Staat 0.
  Verlust 60 % der Forderung. Planquote = erwarteter Verlust beim Standard (60 Tage, B); Buchung
  `A_ford = Plan − Ist`.
- Kreditversicherung: 0,25 % der Forderungen je Quartal, deckt 80 % der Verluste. Factoring: 1,2 % je Quartal, Forderungen
  gehen sofort in die Kasse (DSO −45, keine Ausfälle). Beide liegen leicht über dem erwarteten Verlust; Factoring
  verbessert dafür Kapitalbindung und Verschuldung. Einstellung je Firma (ein Tipp), keine Frist.
- Kundeninsolvenz eines Großkunden mit offener Forderung ≥ `firmScAdhocK · E` → `scInside(…, 'auftragsverlust')`.

### 6.8 Insider (Stufe 3)

Wesentlicher Abschluss oder Verlust: Abweichung gegen den Plan `x = (gewonnen ? 1 − p̄ : −p̄) · DB_Anfrage / E`; ab
`|x| ≥ firmScAdhocK` → `scInside` mit `grossauftrag` bzw. `auftragsverlust` (nicht `oneOff`, wenn Laufzeit > 1 Quartal).
Im Mittel 0 per Bauart.

### 6.9 Zusammenspiel mit Bestehendem

- **Großkunden** (`firmclients.js`): Vertragsverlängerung bleibt wie heute (halten/Rabatt/Zusatzleistung). Neu: Gewonnene
  Neukunden-Anfragen werden Großkunden (`win`), statt des Zufallszugs `Math.random() < p` in `firmclients.quarter`. Damit
  die Zufallsfolge gleich bleibt, wird der alte Zug weiter ausgeführt und verworfen; die erwartete Zahl neuer Großkunden
  je Quartal bleibt `newP` (Kalibrierung: Anteil `neu` an den Anfragen × p̄ = `newP`). Zufriedenheit bekommt Lieferquote
  (Stufe 2) und Qualität (Stufe 0) als Eingänge.
- **Ausschreibungen und Staatsaufträge** (`firmmarket.js`): unverändert; gewonnene Aufträge zählen als Abschluss mit
  Zahlungsziel 90 Tage, Bonität Staat (kein Ausfall), Menge außerhalb von `PV`.
- **Vertriebsvorstand** (`KEY_ROLES.vertrieb`): Wirkung bisher `keyLevel 0,002 × Stärke`, Markenhub, Neukundenchance.
  Mit Stufe 3 aufgeteilt, gleicher Erwartungswert: `keyLevel` 0,001 × Stärke plus `βv` in der Abschlusschance; der
  Vertriebsvorstand entscheidet als Autopilot besser (nutzt eine verrauschte Schätzung von `need` statt des Mittels).
  Test: Erwartungswert der Person vorher = nachher (±10 %).
- **Preiskampf** (`firmmarket` `pricewar`): senkt für 2 Quartale `need.d` der Anfragen in der Branche um 2 Punkte für
  den Angreifer und hebt sie um 2 für die anderen.

### 6.10 Oberfläche (Stufe 3)

- **Meine Firma → Geschäft → Vertrieb** (Unterreiter `vertrieb`, ersetzt nicht „Großkunden“): Trichter Anfrage →
  Angebot → Abschluss mit Zahlen des Quartals, Liste offener Anfragen (Kunde, Produkt, Menge, Frist, Chance), je Anfrage
  drei Angebotsknöpfe; Gegenangebote mit Kundenbrief; Vertriebswege je Produkt (Anzeige, Änderung in der
  Vorstandssitzung); Forderungen (offen, überfällig, Absicherung).
- Mein Tag: `angebot`, `gegenangebot` → `today`; höchstens zwei Vertriebsentscheidungen gleichzeitig sichtbar, die übrigen
  entscheidet der Autopilot (2.5).
- Hilfe `firmavertrieb`, Begriffe: **Anfrage**, **Gegenangebot**, **Vertriebsweg**, **Forderungsausfall**, **Factoring**,
  **Kreditversicherung**.

### 6.11 Computerfirmen (Stufe 3)

Keine Pipeline. Bestehende Ereignisse `win`/`loss` in `npcproducts.js` bleiben.

### 6.12 Einstellungen, Migration, Tests, Dateien (Stufe 3)

Migration: leere Pipeline, Vertriebswege nach Branchenstandard, `ar.mode = 'keine'`, `ar.open` aus `NWC0`-Forderungen
pauschal (ein Posten, Bonität B), `pf.sc.v` 3 → 4. Neu: `server/src/firmsales.js`, `firmsales.test.js`,
`offtext`-Gebiet Vertrieb (`docs/OFFLINE-TEXTE.md` ergänzen). Ändern: `firmclients.js` (Neukunden über die Pipeline),
`firmrules.js` (`keyLevel` Vertrieb), `firm.js` (Vorstandssitzung: Hebel Vertriebswege), `firmmodel.js` (Hebelliste),
`firmai.js` (Punkt 9), `settings.js`, `public/js/firmctl.js`, `public/js/firmsc.js`.

---

## 7. Stufe 4: Rollen im Gründerteam, Handel zwischen Spielerfirmen

**Stand: umgesetzt** (`firmScStage` Vorgabe 4 im Betrieb, 0 im Testbetrieb). Gebaut in `server/src/firmroles.js`
(Zuständigkeiten) und `server/src/firmb2b.js` (Handel zwischen Spielerfirmen, Logistikfirmen als Spediteur), beide melden
sich über `scstages.registerStage` an (neue Haken `resolved` nach jeder Entscheidung und `b2bIn` im Einkaufstakt).
Berechtigung `firmsc.areaFirm(F, p, area)` (Methode `F.areaFirm`) statt `founderFirm` für alle Aktionen der Lieferkette
(Einkauf, Logistik, Vertrieb, Entscheidungen, Autopilot): Gründer immer, Mitgründer nur im zugewiesenen Bereich, sonst
Fehler. Migration ohne Sprung (`pf.sc.v` 4 → 5 = `firmroles.ROLES_V`, `pf.roles` mit drei leeren Bereichen; Zahlen
unverändert). Aktionen `firmRole` und `firmScB2b`, Admin-Aktion `firmScB2bEnd`, Admin-Zeile (Zuständige, Verträge),
Diagnose (`rollen`, `handel`), Prüfregeln „Lieferkette“ (Zuständige beteiligt, höchstens zwei Bereiche; Verträge zwischen
aktiven Firmen, Anteil und Aufschlag im Rahmen, keine Gegenrichtung), Mein Tag (Einträge eines Bereichs beim Zuständigen,
beim Gründer als `watch` „… entscheidet“; „Zuständigkeit zurücknehmen?“ ab drei verpassten Fristen; Vorschläge anderer
Firmen unter `today`), Karte **Personal → Führung, Abschnitt „Zuständigkeiten“**, Karte **Geschäft → Lage & Partner → Handel mit Spielerfirmen**, Kachel
„Handel“, Bereichsseiten mit „Zuständig: …“ und Knöpfen nach Bereichsrecht, Hilfe `firmarollen`, Begriffe
**Zuständigkeit**, **Liefervertrag**, **Kreisgeschäft**, Einstellungsgruppe „Spielerfirmen: Rollen und Handel“, Messlauf
`scripts/scsim.mjs --stage 4`. Tests: `src/firmroles.test.js`.

Rückstufung sauber: Unter Stufe 4 ruhen die Zuständigkeiten (`areaPid` liefert null, alles wieder beim Gründer; beim
Wiedereinschalten gelten sie wieder), alle Lieferverträge enden ohne Ablöse, der Spediteur-Anteil im Logistiknetz wird
strukturell zurückgenommen, offene Abrechnungen bucht jede Firma mit ihrem nächsten Bericht. Mitbehoben (offener Punkt aus
Stufe 3): Bei 3 → 2 führt `firmsales.salesOff` die Pegel `chan.lvl` und `ar.lvl` per `C.level` auf neutral zurück, leert
Pipeline und Forderungsposten und setzt den Trichter zurück.

Noch nicht gebaut (bewusst zurückgestellt): angestellte Bereichsleitungen Einkauf und Logistik (7.2, 7.3: `KEY_ROLES`,
`KEY_AREA_MAX`, getrennte Bewerberfolgen) – damit entfällt auch die Stellvertretung mit eigener Entscheidung; der
vorhandene Vertriebsvorstand wird nur als „Stellvertretung“ angezeigt, bei verpasster Frist entscheidet wie bisher der
Autopilot. Karriere-Baustein „Bereichsleitung“ (`career.js`). Ersatzentscheidung bei Insolvenz einer liefernden
Spielerfirma (der Vertrag endet, der Anteil fällt an die eigenen Lieferanten zurück). Freie Kapazität der Logistikfirma
aus ihrem Plan (7.7).

Abweichungen von der Vorlage:

- Handel als eigenes Modul mit eigenem Vertragstyp (`F.sc.b2b`, gespeichert mit `meta:firm`), nicht als Ausbau von
  `firmmarket.partner`: Die bestehenden Lieferverträge (Effizienzbonus) bleiben unverändert; `PARTNER_MAX` (2) gilt für
  die Verträge der Lieferkette getrennt.
- Preis als Überlagerung: Der Abnehmer zahlt weiter seinen üblichen Einkaufspreis (Index, Plan in `C.level`); zwischen den
  Firmen fließt nur der Auf- oder Abschlag (`R.SUPPLY_PRICE` −2/0/+2 %) auf das Vertragsvolumen – Nullsumme, mit dem
  Quartalsbericht in die Kasse (Posten `b2b`). Volumen = Anteil × Bedarf, höchstens `firmScB2bVolE` (8 %) × E der
  kleineren Firma, geteilt durch die Zahl der Verträge der beteiligten Firma mit den meisten Verträgen (alle Verträge
  einer Firma zusammen ≤ 8 % von E; Vorteil aus dem Band ≤ 0,16 % von E je Quartal).
- Lieferfähigkeit: Im Einkaufstakt ersetzt der Vertragsanteil φ die eigene Versorgung durch die Verfügbarkeit des
  Lieferanten vom Vortag (schwächstes eigenes Vorprodukt ohne die von Spielerfirmen bezogenen – höchstens eine Stufe).
  Vertragsstrafe `firmScB2bPen` (5 %) der fehlenden Menge, gedeckelt mit `netDefaultCapPct` des Eigenkapitals je Quartal.
- Spediteur (7.7): Anteil φ der Transporte mit der Lieferquote der Logistikfirma als Zuverlässigkeit (60–98), strukturell
  über `firmlog.setB2bCarrier` (wie ein Spediteurwechsel); fällt sie aus, fährt ein Ersatzspediteur zum Spotaufschlag. Für
  die Logistikfirma zählt der Vertrag als Abschluss (`sales.ev.b2b`), ohne eigenen Deckungsbeitrag.
- Zusätzliche Sperren: höchstens 30 % eines Vorprodukts insgesamt von Spielerfirmen, keine Gegenrichtung zwischen zwei
  Firmen (gleich welche Ware) und keine Ringe über dieselbe Ware, nach jedem Vertragsende zwei Quartale Pause für das Paar,
  vorzeitiges Ende kostet ein Quartal Aufschlag an die benachteiligte Seite, keine neuen Verträge bei unveröffentlichter
  Insiderinformation einer notierten Firma, Handel erst ab `firmScB2bMinTier` (Mittelstand). Beide Seiten stimmen zu;
  vorschlagen und annehmen darf auf Lieferantenseite der Vertrieb, auf Abnehmerseite der Einkauf (Fracht: Logistik) – oder
  der Gründer.
- Zuständigkeit: verpasste Fristen in Folge (`missed`, jede eigene Entscheidung setzt zurück) – ab 3 „Zurücknehmen?“ beim
  Gründer, ab `firmScRoleMissMax` (6) frei. Die Ruhestellung des Autopiloten zählt nicht als verpasst. Greift der Gründer in
  einem vergebenen Bereich selbst ein, wird der Zuständige benachrichtigt.

Messung (`node scripts/scsim.mjs --stage 4 --worlds 3 --firms 30 --quarters 12 --qd 21 --seed 1|2|3`; je Firma Wirkung der
ganzen Lieferkette – Änderung des Gewinnniveaus und alle Kassenbuchungen je Quartal in % von E – gegen dieselbe Firma unter
dem Autopiloten mit gleichem Seed; Lieferanten = Firmen, die überwiegend liefern; Seeds 1 / 2 / 3):

| Politik | alle Firmen | Lieferanten | Abnehmer | beste Firma | Lieferquote Abnehmer |
|---|---|---|---|---|---|
| auto (kein Handel) | 0 | 0 | 0 | 0 | 0 |
| fair (Index ±0 %, 30 %) | +0,008 / +0,004 / +0,008 % | +0,006 / +0,002 / +0,000 % | +0,009 / +0,006 / +0,014 % | +0,07 % | 0 |
| rand (+2 %, Lieferant gewinnt) | +0,008 / +0,004 / +0,008 % | +0,108 / +0,103 / +0,102 % | −0,074 / −0,077 / −0,069 % | +0,17 % | 0 |
| abschlag (−2 %) | +0,008 / +0,004 / +0,008 % | −0,096 / −0,100 / −0,101 % | +0,093 / +0,089 / +0,097 % | +0,23 % | 0 |
| spediteur (Logistikfirma, Index) | 0 | 0 | 0 | 0 | +0,55 / +0,41 / +0,35 P. |
| kreis (Gegenrichtung, Ring) | wie fair: alle Kreisversuche gesperrt | | | | |
| freunde (+2 % unter Freunden) | wie fair: alle +2-%-Versuche gesperrt (Börsenaufsicht), danach Index | | | | |

Kein Paar gewinnt zusammen etwas: „rand“ und „abschlag“ haben dieselbe Summe wie „fair“ – der Aufschlag (0,12 % von E je
Firma und Quartal) wandert nur von einer Seite zur anderen. Der Bandrand bringt der begünstigten Seite rund 0,1 % je
Quartal, höchstens 0,16 % (Volumendeckel) – im Rahmen von 0,1–0,2 %, und nur, wenn eine fremde Firma zustimmt, die dabei
genauso viel verliert. Der kleine Vorteil der Abnehmer unter „fair“ (+0,01 % im Mittel, einzelne Firmen bis 0,07 %) ist
Streuung der Ausfälle: Ein zweiter, unabhängiger Lieferant für 30 % mildert Engpässe wie ein Zweitlieferant. Der
Spediteur ändert nur die Lieferquote (+0,4 Punkte, über die Zufriedenheit der Großkunden rund +0,02 % je Quartal mit
`SAT_E`). Kreisgeschäfte und Gewinnverschiebung unter Freunden scheitern an den Prüfungen; zwei eigene Firmen gibt es
nicht (ein Spieler ist an höchstens einer Firma beteiligt), Verträge zwischen Konten vom selben Anschluss meldet die
Prüfung an die Börsenaufsicht.

### 7.1 Ziel

Mitgründer bekommen echte Aufgaben: Einkauf, Vertrieb, Logistik (später Produktion). Jede Rolle hat genau eine
Zuständigkeit: eine angestellte Führungskraft (entscheidet passiv nach Regeln) oder einen Mitgründer (entscheidet
selbst). Später handeln Spielerfirmen untereinander – ohne Wert verschieben zu können.

### 7.2 Datenmodell

```js
R.KEY_ROLES += {
  einkauf:  { label: 'Einkauf',  title: 'Leitung Einkauf',  short: 'bessere Konditionen und Lieferanten', area: 'einkauf' },
  logistik: { label: 'Logistik', title: 'Leitung Logistik', short: 'pünktlichere und günstigere Lieferungen', area: 'logistik' },
  // produktion (später): Qualität, Ausschuss, Kapazität
};
R.KEY_ROLES.vertrieb.area = 'vertrieb';
pf.roles = { einkauf: { pid: null, since: null, missed: 0 }, logistik: {...}, vertrieb: {...} };
```

- `KEY_MAX` (3) gilt weiter für Technik, Finanzen, Vertrieb (Vorstand); Einkauf und Logistik sind Bereichsleitungen mit
  eigener Grenze `KEY_AREA_MAX = 2`. Meilenstein `team` bleibt bei Technik, Finanzen, Vertrieb.
- **Bewerberlisten nicht verschieben:** `firmdepth.makeCands` läuft über `Object.keys(R.KEY_ROLES)` mit einer
  gemeinsamen Zufallsfolge. Neue Rollen bekommen eine eigene Folge (`seeded(\`${pfId}:${key}:wahl:${role}\`)`), die
  Schleife für die alten drei bleibt bitgleich – sonst änderten sich Namen und Stärken aller laufenden Bewerber.
  Test: Bewerber der alten Rollen vorher = nachher.

### 7.3 Führungskraft (passiv)

Wie bisher eingestellt (Bewerber, Antrittsgeld, Gehalt als Abschlag aufs Gewinnniveau, Loyalität, Abwerbung). Gehalt der
Bereichsleitungen `0,7 · R.keySalary(Stärke)`. Wirkung je Stärke (1–3):

| Rolle | Wirkung | Wie sie entscheidet |
|---|---|---|
| Einkauf | Rahmenpreise −0,5 Punkte × Stärke; Liefertreue neuer Lieferanten +2 × Stärke | Autopilot mit verrauschter Kenntnis des nächsten Indexsprungs (Treffer 50 % + 10 % × Stärke) |
| Logistik | Lieferquote +1,5 × Stärke; Fracht −1 % × Stärke | Autopilot, leitet bei Wetterwarnungen immer um, wenn es sich lohnt |
| Vertrieb | wie 6.9 | Autopilot mit verrauschter Schätzung von `need` |

Kalibrierung wie BALANCING 36 beim Vertriebsvorstand: erwarteter Nutzen ≈ Gehalt × 1,0–1,1 bei mittlerer Stärke.

### 7.4 Mitgründer als Zuständige

- Zuweisen (`firmRole { op: 'assign', role, pid }`): nur der Gründer, nur an Mitgründer (`holders[pid].role ===
  'cofounder'`), höchstens zwei Bereiche je Mitgründer; Startup und notiert. Freigeben: `op: 'release'`. Der zugewiesene
  Mitgründer wird benachrichtigt (`g.notify`).
- Berechtigung: Neue Prüfung `F.areaFirm(p, area)` statt `F.founderFirm(p)` für alle Aktionen der Lieferkette:
  erlaubt für Gründer und für den Zuständigen des Bereichs. Der Gründer kann jederzeit selbst entscheiden (Vorstand);
  der Zuständige wird dann informiert.
- Ist neben dem Mitgründer eine Führungskraft im Bereich, bleibt sie als Stellvertretung: Ihre passive Wirkung gilt
  weiter, bei verpasster Frist entscheidet sie (statt des einfachen Autopiloten).
- Mein Tag: Einträge des Bereichs gehen an den Zuständigen (`registerTodo` filtert nach `pf.roles[area].pid`); der
  Gründer sieht sie nur als `watch` („Ines entscheidet bis morgen über den Rahmenvertrag mit …“).
- Untätigkeit: Jede verpasste Frist zählt `missed` hoch (erfolgreiche Entscheidung setzt zurück). Ab 3 bekommt der
  Gründer einen Eintrag „Rolle zurücknehmen?“ (ein Tipp); ab 6 wird die Rolle automatisch frei.
- Steigt ein Mitgründer aus oder verkauft alles, wird seine Rolle frei.
- Insider: Mitgründer sind Gründergruppe – Handelsfenster, Deckel und Sperren bei offener Insiderinformation gelten
  heute schon. Rollen an Außenstehende gibt es nicht. Ein Spieler ist höchstens an einer Firma beteiligt
  (`firmOf`), Eigengeschäfte zwischen „seinen“ Firmen sind damit ausgeschlossen.
- Karriere (`career.js`): Baustein „Bereichsleitung“ (gedeckelt) für Mitgründer mit mindestens 10 eigenen
  Entscheidungen in einer Saison und höchstens 2 verpassten Fristen.

### 7.5 Oberfläche (Stufe 4)

- **Meine Firma → Team**: Karte „Zuständigkeiten“: drei Zeilen (Einkauf, Logistik, Vertrieb) mit Zuständigem (Mitgründer,
  Führungskraft, Autopilot), Knopf „Mitgründer zuweisen“ (Auswahl aus den Mitgründern), Bewerber für Bereichsleitungen
  wie bei den Schlüsselpersonen.
- Bereichsseiten zeigen oben „Zuständig: Ines (Mitgründerin) · Stellvertretung: Leitung Einkauf Lea Brenhagen“.
- Hilfe `firmarollen`, Begriffe: **Bereichsleitung**, **Zuständigkeit**.

### 7.6 Handel zwischen Spielerfirmen (B2B)

Ausbau der bestehenden Lieferverträge (`firmmarket.partner`, `kind: 'supply'`; `firmnet.js` Lieferketten-Aufschlag):

- Eine Spielerfirma kann Lieferant eines Vorprodukts (Index passt zu ihrer Branche: z. B. Chemie → `chemie`,
  Technik → `chips`/`lizenz`, Logistik → `fracht`) oder Spediteur einer anderen Spielerfirma werden. Im
  Lieferantenmodell ist sie ein Eintrag `{ kind: 'firm', firm: <pfId> }`.
- **Preis immer Index**: Indexpreis × (1 + Aufschlag) mit Aufschlag aus `R.SUPPLY_PRICE` (−2/0/+2 %); Freunde und
  Clan nur 0 % (`closeness.near`); gleicher Anschluss verboten (`closeness.ip`, Befund an die Börsenaufsicht wie
  heute). Kein Festpreis über dem Index – damit lässt sich kein Wert verschieben.
- Grenzen: höchstens `R.PARTNER_MAX` (2) Verträge je Firma; je Vorprodukt höchstens 30 % des Bedarfs; Volumen höchstens
  `R.SUPPLY_VOL` × E der kleineren Firma; nicht in derselben Branche (wie heute); keine Kreise (A beliefert B, B
  beliefert A mit demselben Vorprodukt).
- **Lieferfähigkeit echt, aber ohne Ketten**: Liefertreue und Qualität kommen aus dem Zustand der liefernden Firma
  (ihre eigene Verfügbarkeit `a_p`). Ein Ausfall wirkt höchstens eine Stufe weit: Was eine Firma wegen eines
  B2B-Ausfalls nicht liefern kann, zählt bei ihren eigenen B2B-Kunden nicht noch einmal. Vertragsstrafe 5 % der
  fehlenden Menge an den Abnehmer, gedeckelt mit `netDefaultCapPct` des Eigenkapitals (wie `firmnet`).
- Insolvenz der liefernden Spielerfirma: Ausfall wie bei einer Computerfirma (Ersatzentscheidung), Schaden gedeckelt.
- Rangliste: Vertragsstrafen und Aufschläge sind die einzigen Geldflüsse zwischen Firmen und so klein, dass sie die
  Wertung nicht verschieben können (Test 11.6).

### 7.7 Spielerfirmen der Logistik als Spediteur

Eine Logistik-Spielerfirma mit freier Kapazität (aus ihrem eigenen Plan: `Vpk` ihrer Transportprodukte) kann im Reiter
„Partner“ Spediteur anbieten. Preis = Index `fracht` ± 2 %. Ihre Lieferquote ist ihre eigene (Wetter, Streiks, Fuhrpark).
Für die Logistikfirma zählt der Vertrag als Abschluss im Vertrieb (Stufe 3, Weg „direkt“).

### 7.8 Einstellungen, Migration, Tests, Dateien (Stufe 4)

Migration: `pf.roles` leer (alle Autopilot bzw. vorhandener Vertriebsvorstand), `pf.sc.v` 4 → 5. Neu:
`server/src/firmroles.js`, `firmroles.test.js`. Ändern: `firmrules.js` (`KEY_ROLES`, `KEY_AREA_MAX`),
`firmdepth.js` (`makeCands` getrennte Folgen, `key`), `firm.js` (`areaFirm`, Aktion `firmRole`, Ausstieg),
`firmmarket.js` (`partner` mit Vorprodukt und Spediteur), `firmnet.js` (Ausfall), `career.js`, `todo`-Filter,
`public/js/firmctl.js` (Team), `settings.js`, `docs/API.md`.

---

## 8. Computerfirmen: vereinfachte Lieferkette und echte Schlagzeilen

### 8.1 Ziel

Die Computerfirmen spüren dieselben Einkaufsindizes, aber ohne Lieferanten, Lager und Entscheidungen: als seltene,
gut lesbare Meldungen mit kleiner, im Mittel neutraler Wirkung. Beispiel: „Batteriezellen knapp: Engpass trifft drei
Autohersteller“. Echte Lieferketten-Schlagzeilen bewegen die Indizes.

### 8.2 Ablauf (`server/src/npcsupply.js`, Klasse `NpcSupply`, Meta `meta:npcSupply`)

- Abhängigkeit einer Computerfirma vom Index i: `w_{s,i} = Branchenanteil_i (Tabelle 3.2, ohne via) · (0,6 + 0,8 ·
  hrand(seed, s.symbol, i))` – fest je Aktie.
- Profiteure: Hersteller des Vorprodukts (Tabelle in 4.3, z. B. chips: PLTN, SNSR, NVLT; stahl: STHL; chemie: CHMX,
  LACK; fracht: FRHT, KRFT, LFTX, PKTB).
- Täglich nach `scIndex.day`: Überschreitet `|x_i|` eine Schwelle (0,15 bzw. 0,30) in Richtung weg von 0 und ist die
  Sperrfrist des Index (10 Handelstage) vorbei, entsteht ein Ereignis:
  - Betroffene Nutzer: die drei Computerfirmen mit der größten Abhängigkeit (ohne Spielerfirmen, ohne eingestellte und
    gerade übernommene Aktien, wie `npcproducts.eligible`).
  - Wirkung je Nutzer `eff = −κ · w_{s,i} · Δx` (κ = `npcSupplyK` 0,06), Hersteller `+κ_h · Δx` (κ_h 0,04), je gedeckelt
    ±1,5 % bzw. ±1 %, über `g.econ.revalue(() => addPolicyEffect(s, eff, g.day, qd, 'lieferkette-' + i))` wie
    `npcproducts.#surprise`, dazu `bumpVol` klein. Kein `economy.cascade` (die Kursebene der Branchen bleibt, wie sie ist).
  - Meldung aus Vorlagen (Quelle „Rohstoffmärkte“), Chronik der betroffenen Firmen, bei |eff| ≥ 1 % Unternehmensmitteilung
    (`firmPress.release`, `level: 'adhoc'` bei negativer Wirkung).
- Vorlagen (`scrules.NPC_TPL`), je Index Gut im Nominativ/Dativ und Branche im Plural:
  - Engpass: „{Gut} knapp: Engpass trifft {n} {Branche}“ · „Lieferengpass bei {Gut}: {Firma1}, {Firma2} und {Firma3}
    drosseln die Produktion“.
  - Entspannung: „{Gut} wieder reichlich: Preise fallen, {Branche} atmen auf“ · „Überangebot bei {Gut} entlastet {n}
    {Branche}“.
  - Hersteller: „{Firma} profitiert von knappen {Gut}“ bzw. „Preisdruck bei {Gut} belastet {Firma}“.
- Ohne Drift: `x_i` ist symmetrisch (2.3), die Wirkung linear in `Δx`; ein Ereignis beim Hochlaufen hat ein Gegenstück
  beim Zurücklaufen (Schwelle in beide Richtungen, Rückkehr unter die halbe Schwelle löst „Entspannung“ mit
  umgekehrtem Vorzeichen aus). Test: Summe aller Wirkungen über 10.000 simulierte Indexpfade, Mittel |·| < 0,05 %.
- Häufigkeit: höchstens `npcSupplyPerWeek` (2) Ereignisse spielweit je 5 Handelstage; Admin-Schalter `npcSupply`.

### 8.3 Echte Schlagzeilen (`npcrss.js`/`news.js`)

- Quelle: Auswertung jeder Meldung (`newsanalysis`, Thema `supply` von −1 bis 1, bei Lieferketten-Wörtern wie
  Lieferengpass, Chipmangel, Containerstau, Hafenstreik, Frachtraten). Ab `|supply| ≥ 0,35` und `relevant`:
- Zuordnung zum Index über Schlüsselwörter (`scrules.RSS_MAP`): Chip, Halbleiter → chips; Batterie, Zelle, Lithium →
  zellen; Stahl, Aluminium, Kupfer, Metall → stahl; Container, Fracht, Hafen, Reederei, Kanal, Seeweg → fracht; Chemie,
  Kunststoff → chemie; Medikament, Wirkstoff, Arznei → wirkstoff; Papier, Verpackung, Karton → papier; Zement, Baustoff,
  Holz → bau; Cloud, Rechenzentrum → rechen; Weizen, Getreide, Dünger → nur Anzeige (agrar); sonst über die Branchen der
  Auswertung (wichtigstes Vorprodukt der Branche).
- Impuls `firmScRssK (0,04) · supply · Stärke`, je Index und Tag höchstens 0,06, gemeinsam gedeckelt über einen eigenen
  Kanal `lieferkette` im Wirkungsbudget (`newsbudget.js`), Folgemeldungen derselben Geschichte zählen nicht
  (wie `npcrss`).
- **Grundton** (wie `newsbudget` Grundton, BALANCING 62.6): Echte Meldungen berichten häufiger über Engpässe als über
  Entspannung. `Grundton_i` = gleitendes Mittel der Impulse der letzten 60 Handelstage ÷ 60, täglich abgezogen – so
  verschiebt ein dauerhafter Überhang an schlechten Meldungen den Index nicht dauerhaft.
- Im Spiel erscheint nie die echte Schlagzeile, sondern eine Vorlage ohne echte Firmen, Personen oder Orte („Berichte
  über Engpässe bei Halbleitern – Einkaufsindex Chips steigt“). Die Zuordnung Schlagzeile → Impuls sieht nur die
  Spielleitung (Admin-Protokoll wie `npcrss`).
- Sprachmodell: nicht nötig (Regeln reichen); unsichere Fälle verwirft die Regel.

### 8.4 Oberfläche

- Neue kleine Tafel „Einkaufsindizes“ (Markt → Rohstoffe und im Morgen-Briefing): Indexstand in % gegenüber üblich,
  Pfeil, Sparkline; Meldungen der Lieferkette mit Index-Verweis.
- Firmenporträt der Computerfirma: Zeile „Abhängig von: Batteriezellen (hoch), Chips (mittel)“.
- Hilfe `lieferketten` (Markt-Kapitel), Begriff **Einkaufsindex**.

### 8.5 Admin, Diagnose, Tests, Dateien

- Diagnose `npcSupply`: Ereignisse je Index, Summe der Wirkungen (Soll nahe 0), RSS-Impulse mit Grundton, gesperrte
  Ereignisse (Sperrfrist, Budget). Admin-Ansicht: Indexkurven, letzte Ereignisse, Schlagzeilen-Zuordnung.
- Neu: `server/src/npcsupply.js`, `npcsupply.test.js`. Ändern: `news.js`/`npcrss.js` (Weitergabe `supply`),
  `newsbudget.js` (Kanal), `game.js` (Modul anlegen, Meta laden/speichern, Takt), `diagsections.js`, `metapack.js`
  (Größenbudget der neuen Meta-Schlüssel), `public/js` Markttafel.

---

## 9. Zusammenspiel der Stufen

| Stufe | bereitet vor für die nächste |
|---|---|
| 0 | `pf.sc` mit Version und Migrationsgerüst; `scRand`; `ScIndex` (flach); Stückliste mit Index-IDs und `via`; Stückrechnung `u` (Bedarf je Vorprodukt ist daraus ableitbar); Lagerart; Entscheidungsformat 2.4, Autopilot-Rahmen, „Mein Tag“-Anbieter, Überlastungsschutz; Abweichungsrechnung (leer); Brückenschlüssel; `firminside.js`; Diagnose-Abschnitt; Einstellungsgruppe |
| 1 | Lieferanten mit **Region** (Stufe 2: Eingangsströme); Bestand je Vorprodukt in Tagen (Stufe 2: Vorräte, Lager); Zahlungsziel an Lieferanten `sup.pay` (Stufe 2: Verbindlichkeiten); Störungs-Rahmen und Planquoten (Stufe 2/3 nutzen ihn); `area` an jeder Entscheidung (Stufe 4) |
| 2 | Lieferquote und Lieferzeit (Stufe 3: Expresszusage, Zufriedenheit); `bs.wc` mit `ar` (Stufe 3: Forderungen); Verteilzentren (Stufe 3: online); Spediteur als Vertragsobjekt mit `kind` (Stufe 4: Spielerfirma als Spediteur) |
| 3 | Vertriebsentscheidungen mit `area: 'vertrieb'`; Kunden als Objekte mit Bonität (Stufe 4: B2B-Abnehmer); `KEY_ROLES.vertrieb.area` |
| 4 | Lieferanten- und Spediteursplätze vom Typ `firm` |

Reihenfolge der Auslieferung: Jede Stufe hinter einem eigenen Schalter (`firmScStage` 0–4, Abschnitt 10), Standard der
bereits ausgelieferten Stufe. Jede Stufe bekommt eine neue Version mit Eintrag in `server/src/changelog.js` und
Hochzählen in `server/package.json` und `package-lock.json` (Features → Minor), dazu `docs/API.md` und einen
Abschnitt in `docs/BALANCING.md` mit den Messläufen.

Abhängigkeit von anderen Schaltern: Stufe 1–4 nur mit `firmCtlEnabled`; Stufe 3 nutzt `firmClients` (ohne: keine
Ausbau-Anfragen); Ausland nur mit `firmAbroad`; Rollen nur mit `firmKeyPeople`.

Freischaltung nach Firmenstufe (`firmgrowth.TIERS`, Empfehlung): Einkauf und Vertrieb ab Kleiner Mittelstand (mit Autopilot im
Vorschlagsmodus), eigene Lager, Verteilzentren und Fuhrpark ab Mittelstand, Handel zwischen Spielerfirmen ab Mittelstand.

---

## 10. Einstellungen

Alle in `settings.js`, Form `name: [Vorgabe, { group, label, unit, min, max }]`. Gruppen: „Spielerfirmen: Lieferkette“
(G1), „Spielerfirmen: Vertrieb“ (G2), „Spielerfirmen: Rollen“ (G3), „Unternehmen: Lieferketten der Computerfirmen“ (G4),
„Spielerfirmen: KI-Texte“ (G5).

| Name | Vorgabe | Gruppe | Bezeichnung | Einheit | min–max |
|---|---|---|---|---|---|
| `firmScStage` | 0 (je Auslieferung höher) | G1 | Lieferkette der Spielerfirmen: höchste aktive Stufe (0 Produkte, 1 Einkauf, 2 Lager und Logistik, 3 Vertrieb, 4 Rollen) | Stufe | 0–4 |
| `firmScPrices` | true ab Stufe 1 | G1 | Einkaufsindizes bewegen sich (aus = alle Preise üblich) | – | – |
| `firmScSuccCarry` | 0,5 | G1 | Nachfolgeprodukt übernimmt so viel des restlichen Absatzes des Vorgängers | Anteil | 0–1 |
| `firmScQualityK` | 0,15 | G1 | Wirkung der Produktqualität auf die Zufriedenheit der Großkunden je Punkt über 60 | Punkte | 0–0,5 |
| `firmScDays` | 5 | G1 | Frist für Vertragsentscheidungen (sonst Empfehlung) | Handelstage | 1–20 |
| `firmScEventDays` | 2 | G1 | Frist bei Ausfällen und Unwetter (bis dahin gilt die Empfehlung) | Handelstage | 1–10 |
| `firmScTodoMax` | 3 | G1 | Höchstens so viele Einträge der Lieferkette gleichzeitig in „Mein Tag“ | Einträge | 1–10 |
| `firmScWeekMax` | 4 | G1 | Höchstens so viele neue sichtbare Entscheidungen je Firma und Woche (Rest: Autopilot) | Entscheidungen | 1–20 |
| `firmScAdhocK` | 0,05 | G1 | Ereignis gilt als Insiderinformation ab dieser Wirkung | Anteil am Quartalsgewinn | 0,01–0,3 |
| `firmScBuyCapE` | 0,5 | G1 | Abweichung je Bereich und Quartal höchstens | Quartalsgewinne | 0,1–2 |
| `firmScFrameFee` | 0,004 | G1 | Gebühr eines Rahmenvertrags je Quartal Laufzeit | Anteil am gedeckten Einkauf | 0–0,03 |
| `firmScFailP` | 0,02 | G1 | Totalausfall eines Lieferanten je Quartal (× 4 bei Warnhinweis) | je Quartal | 0–0,2 |
| `firmScInsolvP` | 0,006 | G1 | Insolvenz eines erfundenen Lieferanten je Quartal | je Quartal | 0–0,05 |
| `firmScPartialK` | 0,6 | G1 | Teilausfälle: Faktor auf (1 − Liefertreue) je Quartal | × | 0–2 |
| `firmScDefectK` | 0,3 | G1 | Qualitätsmängel: Faktor auf (1 − Qualität) je Quartal | × | 0–2 |
| `firmScNpcSupP` | 0,4 | G1 | Chance, dass ein Lieferant eine notierte Computerfirma ist | Anteil | 0–1 |
| `firmScHoldK` | 0,0125 | G1 | Finanzierungspauschale auf Sicherheitsbestände je Quartal (nur vor Stufe 2) | Anteil am Bestandswert | 0–0,05 |
| `firmScSpotPrem` | 0,3 | G1 | Aufschlag beim Notkauf am Spotmarkt | Anteil | 0–1 |
| `firmScCrisisCover` | 0,6 | G1 | Krise „Lieferengpass“: Kostenminderung bei voller Absicherung | Anteil | 0–1 |
| `firmScVarShare` | 0,35 | G1 | Schwankungsbudget: höchstens so viel der Quartalsstreuung ersetzt die Lieferkette | Anteil | 0–0,6 |
| `firmScRssK` | 0,04 | G1 | Wirkung echter Lieferketten-Meldungen auf die Einkaufsindizes | je Einheit Thema | 0–0,2 |
| `firmScRssDayCap` | 0,06 | G1 | Index-Impuls aus echten Meldungen je Tag höchstens | Indexpunkte | 0–0,2 |
| `firmScWhMax` | 3 | G1 | Zusätzliche Lager je Firma höchstens | Lager | 0–6 |
| `firmScWcSpread` | 0,02 | G1 | Aufschlag auf den Kreditzins für gebundenes Umlaufvermögen | p. a. | 0–0,1 |
| `firmScOtifK` | 0,4 | G1 | Wirkung der Lieferquote auf die Zufriedenheit je Prozentpunkt | Punkte | 0–1 |
| `firmScEsgK` | 6 | G1 | Transportemissionen im Verantwortungs-Rating höchstens | Punkte | 0–15 |
| `firmScFleetCost` | 0,3 | G1 | Eigener Fuhrpark: Anschaffung | Quartalsgewinne | 0–2 |
| `firmScWhFire` | false | G1 | Seltene Totalschäden an Lagern (Brand) | – | – |
| `firmScLeadsQ` | 4 | G2 | Anfragen je Quartal im Mittel (Marke verschiebt) | Anfragen | 0–12 |
| `firmScDealDays` | 2 | G2 | Frist für Angebote und Gegenangebote | Handelstage | 1–10 |
| `firmScDealMax` | 2 | G2 | Höchstens so viele Vertriebsentscheidungen gleichzeitig sichtbar | Entscheidungen | 1–6 |
| `firmScPd60` | 0,008 | G2 | Forderungsausfall je Quartal bei 60 Tagen Zahlungsziel und Bonität B | je Quartal | 0–0,05 |
| `firmScFactorFee` | 0,02 | G2 | Factoring: Grundgebühr je Quartal (dazu Zinsanteil über 5 %) | Anteil der Forderungen | 0–0,05 |
| `firmScInsureFee` | 0,0045 | G2 | Kreditversicherung: Gebühr je Quartal | Anteil der Forderungen | 0–0,02 |
| `firmScRoles` | true ab Stufe 4 | G3 | Mitgründer können Einkauf, Logistik oder Vertrieb verantworten | – | – |
| `firmScRoleMissMax` | 6 | G3 | Rolle wird frei nach so vielen verpassten Fristen in Folge | Fristen | 2–20 |
| `firmScB2b` | true (wirkt ab Stufe 4) | G3 | Spielerfirmen liefern einander Vorprodukte und Transporte (Indexpreis ±2 %) | – | – |
| `firmScB2bShare` | 0,3 | G3 | Anteil eines Vorprodukts, den Spielerfirmen zusammen höchstens liefern | Anteil | 0–1 |
| `firmScB2bVolE` | 0,08 | G3 | Volumen aller Lieferverträge einer Firma je Quartal höchstens (Quartalsgewinne der kleineren Firma) | × E | 0–1 |
| `firmScB2bPen` | 0,05 | G3 | Vertragsstrafe je fehlender Menge (gedeckelt mit `netDefaultCapPct` des Eigenkapitals) | Anteil | 0–0,5 |
| `firmScB2bMinTier` | 1 | G3 | Handel ab dieser Firmenstufe (0 Kleiner Mittelstand, 1 Mittelstand, 2 Konzern) | Stufe | 0–2 |
| `npcSupply` | true (Test: false) | G4 | Computerfirmen spüren Engpässe und Überangebote der Einkaufsindizes (Meldungen) | – | – |
| `npcSupplyK` | 0,06 | G4 | Wirkung auf betroffene Computerfirmen je Indexpunkt | × | 0–0,2 |
| `npcSupplyPerWeek` | 2 | G4 | Lieferketten-Meldungen der Computerfirmen je Woche höchstens | Meldungen | 0–10 |
| `npcSupplyCoolDays` | 10 | G4 | Sperrfrist je Index nach einer Meldung | Handelstage | 0–60 |
| `firmAiDeal` | true | G5 | Verhandlung: Kundenbrief und Gegenangebot vom Sprachmodell (Zahlen bleiben fest; sonst Vorlage) | – | – |

Tabellenwerte (Index-Parameter, Branchenkatalog, Preisklassen, Transportwege, Lagerarten) bleiben Konstanten in
`scrules.js`; die Einstellungen oben sind die Hebel für die Spielleitung. `settings-defaults.test.js` prüft die neuen
Einträge mit.

---

## 11. Tests und Dauerlauf-Invarianten

### 11.1 Reine Regeln (`scrules.test.js`)

- Katalog: alle 15 Branchen aus `SECTORS` haben Eintrag, Anteile je Branche summieren sich zu 1, jede Stückliste hat
  2–3 Positionen, Index-IDs existieren, `via` nur bei Energie/Weizen.
- Stückrechnung: `Vpk · (P − k) = peak · E0` für alle Klassen und Einheiten; `t(age) = peak · w(age)`.
- Indizes: Terminpreis = Mittel vieler simulierter Pfade (±1 %); `pAuf·Auf = pAb·Ab` je Index; `x` endlich und im Rahmen.
- Autopilot-Regeln: je Entscheidungsart Ergebnis für Grenzfälle.
- Abschlusschance: p = 0,5 bei passendem Angebot ohne Vorteile; monoton in Rabatt und Zahlungsziel.

### 11.2 Ohne Drift (`firmsc.test.js`, `firmlog.test.js`, `firmsales.test.js`, Muster `firmpaket1.test.js`)

Je Stufe und je Branchengruppe (voll, Lizenz, Netz) 3.000 Läufe × 24 Quartale mit dem Autopiloten:

- Mittel der Summe aller Abweichungen (Einkauf, Logistik, Vertrieb, Kapitalkosten) je Quartal |·| < 0,5 % von E.
- Mittel der Änderung des Gewinnniveaus aus der Lieferkette (ohne Produktkurve) |·| < 0,5 %.
- Politik „alles absichern“ bzw. „nichts absichern“: Mittel innerhalb ±1 % Gewinnniveau gegenüber Autopilot (4.8).
- Stufe 3: erwartete neue Großkunden je Quartal = `newP` (±5 %).
- Computerfirmen: Summe der Wirkungen über 10.000 Indexpfade |Mittel| < 0,05 %.
- Schwankungsbudget: Streuung des Quartalsergebnisses mit Lieferkette = ohne (±10 %), Bewertung (`riskLog`) einer
  Standardfirma unverändert (±0,005).

### 11.3 Migration ohne Sprung

- Je Stufe: Firma aus einem Spielstand der Vorstufe laden (`test/fixtures`), `ensure` ausführen: Konsens, Kasse,
  Eigenkapital, Nettoschulden, Note, `cur` je Produkt bitgleich; nach dem Laden ist der Zustand gleich (bestehende
  Prüfung „Zustand nach dem Laden weicht ab“).
- Stufe 0 mit `firmScPrices` aus: 12 Quartale identische Folge des Gewinnniveaus wie ohne Stufe 0.
- Stufe 1: mittlerer Aufschlag je Vorprodukt = 0 nach dem Anlegen.
- Stufe 2: `wc.delta = 0`, `nd` unverändert.
- Stufe 4: Bewerber der Rollen Technik, Finanzen, Vertrieb unverändert.

### 11.4 Insider und Ad-hoc

- Notierte Firma, Totalausfall mit |x| ≥ 5 %: `pf.inside` angelegt, Konsens unverändert, `gbias` verschoben,
  Eigengeschäft gesperrt bis zur Ad-hoc-Meldung, Kasse nicht zusätzlich belastet.
- Unter der Schwelle bzw. Startup: kein `pf.inside`, Buchung in der Kasse.
- Einmalereignis: Gewinnniveau zwei Berichte später wie ohne Ereignis (± Rundung).
- Vertrieb: großer Abschluss → `grossauftrag`, Verlust → `auftragsverlust`.

### 11.5 Fristen, Autopilot, Überlastung, Zufall

- Ohne Entscheidung gilt nach Ablauf `rec`, `by: 'auto'`; Ruhemodus: keine Einträge in „Mein Tag“.
- Nie mehr als `firmScTodoMax` Einträge, nie mehr als `firmScWeekMax` neue je Woche.
- Gleicher Seed → gleiche Ereignisse; `Math.random` wird in `firmsc`, `firmlog`, `firmsales`, `firmroles`,
  `scindex`, `npcsupply` nie aufgerufen (Test ersetzt `Math.random` durch eine werfende Funktion während des Takts);
  in `firmclients.quarter` bleibt die Zahl der `Math.random`-Züge gleich.
- `shiftDays` verschiebt alle Fristen und Tage.

### 11.6 Fairness

- B2B: Freunde/Clan nur 0 %; gleicher Anschluss abgelehnt (Befund); Kreis abgelehnt; Volumen- und Anteilsgrenzen.
- Geldflüsse zwischen zwei Spielerfirmen über 8 Quartale ≤ Deckel; Wertung der Rangliste ändert sich höchstens um
  den Deckel.
- Einkäufe bei Computerfirmen ändern deren Konsens nicht (`F.sc.npcTouch === 0`).
- Rollen: nur Mitgründer, höchstens zwei Bereiche, Außenstehende abgelehnt, Aktionen anderer Bereiche abgelehnt.

### 11.7 Dauerlauf (`test/soak-run.js`, `invchecks.js`)

Neue Prüfungen in `CHECKS` (laufen auch live, `runLiveChecks`):

1. **Lieferkette endlich**: alle Zahlen in `pf.sc` und `bs.wc` endlich (`finiteDeep`), Bestände ≥ 0, Bestandstage ≤ Ziel
   × 1,0001 + Kapazität.
2. **Anteile**: je Vorprodukt mit Bedarf summieren sich die Lieferantenanteile zu 1 (±1e-6); kein Lieferant verweist auf
   eine eingestellte Aktie ohne laufende Störung (Erweiterung der Prüfung „Keine Verweise auf eingestellte Aktien“).
3. **Umlaufvermögen**: `inv, ar, ap ≥ 0`; `delta = inv + ar − ap − base` (±1 €); `nd − delta` gleich dem Kern der
   Nettoschulden, den `onEarnings` steuert.
4. **Prüfsumme**: `pf.sc.ledger[bereich]` = Summe der Buchungen mit gleicher Ursache in der Gewinnbrücke (±1 €).
5. **Fristen**: keine offene Entscheidung mit `due < g.day − 1` (der Takt hat sie umgesetzt); Pipeline ohne Einträge
   älter als Frist + 1.
6. **Rollen**: jede `pf.roles[*].pid` ist Mitgründer dieser Firma; niemand hat Rollen in zwei Firmen.
7. **Indizes**: endlich, im Rahmen [−0,5; 0,8]; Grundton |Mittel 60 Tage| < 0,05.
8. **Kein Rückweg**: `F.sc.npcTouch === 0`.
9. **Hinweis (weich)**: Mittel aller Abweichungen ÷ E über den Lauf innerhalb ±2 % (Warnung, kein Verstoß) – fängt
   Kalibrierfehler früh.

`scripts/soak.mjs` braucht keine neuen Schalter; `--news mix` soll mit allen Stufen an ohne Verstöße laufen. Die
Größe der neuen Meta-Teile (`meta:scIndex`, `meta:npcSupply`, Zuwachs in `meta:firm`) erscheint in „Meta-Snapshot nach
Teilen“; Ziel: < 6 kB je Firma, < 20 kB für die Indizes.

### 11.8 Oberfläche

`firmux.test.js`/`ui-overflow.test.js`: neue Reiter auf schmalem Bildschirm ohne Überlauf; jede Entscheidung mit
höchstens zwei Tipps erreichbar; Hilfeeinträge und Begriffe vorhanden (`handbuch.test.js`).

---

## 12. Dateien

| Datei | neu/ändern | Stufe | Inhalt |
|---|---|---|---|
| `server/src/scrules.js` | neu | 0–4 | Katalog, Indexparameter, Preisklassen, Lagerarten, Transportwege, Nachfrage, Autopilot-Regeln, Formeln (rein) |
| `server/src/scindex.js` | neu | 0, 1, 8 | Einkaufsindizes, Terminpreis, RSS-Impulse, Grundton |
| `server/src/firmsc.js` | neu | 0–1 | Zustand, Takt, Entscheidungen, Abweichungsrechnung, Produkte, Einkauf, Ansichten |
| `server/src/firmlog.js` | neu | 2 | Lager, Netz, Fracht, Lieferquote, Störungen, Umlaufvermögen-Anbindung |
| `server/src/firmsales.js` | neu | 3 | Pipeline, Verhandlung, Vertriebswege, Forderungen |
| `server/src/firmroles.js` | neu | 4 | Zuständigkeiten, Berechtigung, B2B-Erweiterung |
| `server/src/firminside.js` | neu | 0 | gemeinsame Insider-Hilfe (aus `firmclients.insideShift`) |
| `server/src/npcsupply.js` | neu | 8 | Lieferkette der Computerfirmen |
| `public/js/firmsc.js` | neu | 0–4 | Reiter Produkte (Erweiterung), Einkauf, Lager & Logistik, Vertrieb, Zuständigkeiten |
| Tests `scrules`, `firmsc`, `firmlog`, `firmsales`, `firmroles`, `npcsupply` (`*.test.js`) | neu | je Stufe | Abschnitt 11 |
| `server/src/firmdepth.js` | ändern | 0, 4 | Produkte, Kandidaten |
| `server/src/firmrules.js` | ändern | 0, 3, 4 | Katalog-Anzeige, `keyLevel`, `KEY_ROLES` |
| `server/src/firmops.js` | ändern | 0–2 | Stufenwahl, Relaunch, Krise `lieferengpass`, `runTarget`, Diesel |
| `server/src/firmclients.js` | ändern | 0–3 | `satTarget` (Qualität, Lieferquote), Neukunden, `insideShift` weiterleiten |
| `server/src/firmrisk.js` | ändern | 1 | Materialrisiko, `RISKV.free` |
| `server/src/firmesg.js` | ändern | 2 | Transportemissionen |
| `server/src/credit.js` | ändern | 2 | Umlaufvermögen |
| `server/src/fundamentals.js` | ändern | 1 | Schwankungsbudget |
| `server/src/firmmodel.js`, `firmgov.js` | ändern | 1, 3 | Texte Insider, Hebel Vertriebswege |
| `server/src/firmplay.js` | ändern | 1, 2 | Budgetarten, Quartalsnote |
| `server/src/firminfo.js` | ändern | 0–3 | Brücken, Coach, Bereichszähler |
| `server/src/firmpaket1.js` (Telefonkonferenz) | ändern | 2 | Themen |
| `server/src/firmmarket.js`, `firmnet.js` | ändern | 4 | B2B, Spediteur |
| `server/src/firmbot.js` | ändern | 1–3 | Rivalen nutzen den Autopiloten |
| `server/src/firmai.js` | ändern | 3 | Punkt 9 Verhandlung |
| `server/src/offtext/` | ändern | 1–3, 8 | Gebiete Lieferkette und Vertrieb |
| `server/src/firm.js` | ändern | 0–4 | Takt, `shiftDays`, `onClose`, `adminView`, `areaFirm`, Aktionen |
| `server/src/news.js`, `npcrss.js`, `newsbudget.js` | ändern | 8 | Thema `supply` → Indizes, Kanal |
| `server/src/game.js`, `metapack.js` | ändern | 0, 8 | Module, Meta |
| `server/src/settings.js` | ändern | alle | Abschnitt 10 |
| `server/src/diagsections.js` | ändern | alle | `firmenLieferkette`, `scIndex`, `npcSupply` |
| `server/src/invchecks.js`, `server/test/soak-run.js` | ändern | alle | 11.7 |
| `server/src/geo.js`, `public/js/art/map.js` | ändern | 2 | Ebene „Meine Lieferkette“ |
| `public/js/firmctl.js`, `helptext.js`, `glossary.js` | ändern | alle | Reiter, Hilfe, Begriffe |
| `server/src/changelog.js`, `server/package.json`, `package-lock.json` | ändern | je Auslieferung | Version und Änderungen |
| `docs/API.md`, `docs/BALANCING.md`, `docs/OFFLINE-TEXTE.md` | ändern | je Stufe | Aktionen und Felder, Messläufe, Textgebiete |

Spieler-Aktionen (in `firm.js actions`, REST und MCP über `server/actions.js`): `firmScDecide {id, opt}`,
`firmScProduct {op: 'cls' | 'succ', id, ...}`, `firmScSupplier {op: 'contract' | 'second' | 'stock' | 'pay' | 'switch', ...}`,
`firmScLogistics {op: 'wh' | 'whClose' | 'mode' | 'carrier' | 'fleet', ...}`, `firmScSales {op: 'offer' | 'counter' | 'ar', ...}`,
`firmScAuto {area, mode}`, `firmRole {op, role, pid}`; lesend (`READ_ONLY`): `scIndexView`.

---

## 13. Risiken beim Ausbalancieren

1. **Doppelt gebucht.** Energie (`quarterEnergy`), Branchenempfindlichkeit (`SECTORS.oil/gas/wheat`), Krise
   `lieferengpass`, Insider `lieferproblem`, Neukunden (`newP`), Vertriebsvorstand (`keyLevel`), Preisschocks
   (`firmrisk.shock`). Gegenmittel: `via`, Konkretisierung statt Zusatzereignis, Umverteilung mit gleichem
   Erwartungswert, Tests mit „vorher = nachher“.
2. **Bewertung kippt über die Schwankung.** Mehr Zufall → `earnVol` → kleinerer Multiple für alle Spielerfirmen.
   Gegenmittel: Schwankungsbudget (2.7), `RISKV.free` anheben (4.9).
3. **Spekulation über Lager.** Mittelwert-Rückkehr der Indizes macht billiges Einlagern vorhersagbar profitabel.
   Gegenmittel: Vorratskauf zum Terminpreis (4.4).
4. **Kapitalbindung verpufft.** Die Zielverschuldung in `onEarnings` würde zusätzliche Nettoschulden wieder wegsteuern.
   Gegenmittel: Steuerung auf `nd − wc.delta` (5.9).
5. **Bilanzkosmetik vor den Zahlen.** Factoring, Zahlungsziele strecken, Lager leeren kurz vor dem Bericht.
   Gegenmittel: Änderungen an Factoring/Zahlungszielen wirken erst mit dem nächsten Quartal; CCC in der Telefonkonferenz
   als Mittel über das Quartal, nicht Stichtag.
6. **Kursbeeinflussung über Computerfirmen.** Bestellungen bei einer Computerfirma, deren Aktie man hält.
   Gegenmittel: kein Rückweg (4.5), Prüfzähler.
7. **Informationsvorsprung über Computerfirmen.** Lieferanten-Störungen dürfen keine verdeckten Daten der Computerfirma
   verraten. Gegenmittel: nur öffentliche Eingänge (4.5).
8. **Wertverschiebung zwischen Spielern.** B2B mit Fantasiepreisen, Vertragsstrafen als Geldtransfer.
   Gegenmittel: Indexpreis ±2 %, Freunde 0 %, Deckel, kein gleicher Anschluss (7.6).
9. **Überforderung am Telefon.** Zu viele Fristen in einer Woche. Gegenmittel: Vorschlagsmodus, Ruhemodus,
   Deckel je Woche, Bündelung (2.5); Messung in der Diagnose (Anteil verpasster Fristen; Ziel < 30 %).
10. **Autopilot zu gut oder zu schlecht.** Ist er besser als die meisten Spieler, lohnt Spielen nicht; ist er schlecht,
    bestraft er Abwesende. Ziel: Autopilot = Erwartungswert 0 (Bezug), gute Spieler +0,5–1,5 % Gewinnniveau, Führungskräfte
    dazwischen.
11. **Startups zu stark getroffen.** Kleine Firmen spüren Ausfälle relativ stärker (wenige Lieferanten). Gegenmittel:
    Deckel je Bereich in E, Startup-Mindestzahl 3 Lieferanten, erster Totalausfall frühestens nach zwei Berichten.
12. **Messbasis Hybrid/Turbo.** Die Wahrscheinlichkeiten sind je Quartal angegeben und über `qd` auf Tage umgelegt;
    in den internen Zeitraffern (21 bzw. 8 Handelstage je Quartal) bleibt die Häufigkeit je Quartal gleich.
13. **Meldungsflut.** Computerfirmen-Meldungen zusätzlich zu `npcproducts`. Gegenmittel: Wochendeckel, Sperrfrist,
    Wirkungsbudget-Kanal.

---

## 14. Offene Fragen

1. Soll Stufe 0 die Preisklasse auch nachträglich ohne Relaunch erlauben (z. B. einmal je Produkt), oder bleibt der
   Relaunch der einzige Weg?
2. Einheit klein/groß: reicht der Wechsel mit der Firmenstufe für neue Produkte, oder sollen laufende Produkte beim
   Aufstieg zum Konzern umgestellt werden (rein in der Anzeige)?
3. Rolle „Produktion“ (Qualität, Ausschuss, Kapazität) als Teil von Stufe 4 oder als eigene spätere Stufe?
4. Sollen Rahmenverträge für Material auch als handelbare Absicherung (wie `firmops.hedge`) angeboten werden, oder
   bleibt Material bewusst physisch (Lieferant) abgesichert?
5. Handel zwischen Spielerfirmen: nur Vorprodukte und Transport, oder auch Endprodukte (Händlerkanal einer anderen
   Spielerfirma)?
6. Echte Schlagzeilen: Sollen sie auch ohne passende Indexwörter über die Branche wirken, oder nur bei eindeutiger
   Zuordnung (weniger Treffer, weniger Fehlgriffe)?
7. Kartenebene: Darf die eigene Lieferkette auf der öffentlichen Karte für alle sichtbar sein (Werk und Lager als
   Gebäude), oder nur für die Gründergruppe?
8. Freischaltung nach Firmenstufe (Abschnitt 9): als Vorschlag übernehmen oder alles ab Gründung?
9. Abschnitt 4.6: Erstes Ausfallereignis für Startups frühestens nach zwei Berichten – auch für Rivalen?
10. Messwerte der Planquoten (`PLAN_L`) je Branche: einmal beim Bauen festschreiben oder bei jedem Start aus
    einer Kurzsimulation ableiten (genauer, aber langsamer)?

### Entscheidungen zu den offenen Fragen (vor Stufe 0 festgelegt)

Der Nutzer hat „0–4 durchziehen“ beauftragt; die offenen Punkte werden so entschieden (änderbar, falls er anders will):

1. Preisklasse nur über Relaunch bzw. Nachfolger – kein nachträglicher Wechsel (weniger Hebel, weniger Missbrauch).
2. Laufende Produkte werden beim Aufstieg nur in der Anzeige umgestellt, die Rechnung bleibt.
3. „Produktion“ wird keine eigene Rolle in Stufe 4; Qualität und Ausschuss bleiben bei Technik und Einkauf. Spätere Stufe möglich.
4. Material bleibt physisch über Lieferanten und Rahmenverträge abgesichert; die bestehende Finanz-Absicherung (`firmops.hedge`) bleibt wie sie ist.
5. Handel zwischen Spielerfirmen: nur Vorprodukte und Transport, keine Endprodukte.
6. Echte Schlagzeilen wirken nur bei eindeutiger Zuordnung zu einem Index.
7. Werk und Lager sind auf der öffentlichen Karte sichtbar (wie die Standorte heute); Verträge, Lieferanten und Bestände nur für die Gründergruppe.
8. Freischaltung nach Firmenstufe wie in Abschnitt 9 vorgeschlagen.
9. Ja, auch Rivalen: erstes Ausfallereignis frühestens nach zwei Berichten.
10. Planquoten werden beim Bauen per Messlauf festgeschrieben (Test prüft die Werte gegen eine Kurzsimulation).
