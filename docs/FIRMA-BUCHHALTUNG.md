# Umbau des Rechenmodells der Spielerfirmen: echte Buchhaltung

Stand: Plan, Umsetzung in Etappen ab 0.233.0. Gilt nur für Spielerfirmen (`s.firm`); Computerfirmen behalten ihr
Modell. Alle Beträge in Firmen-€ (Maßstab `pf.scale`, Standard 1 : 2.000 zum Depot-€).

Anlass: Prüfung aus Sicht von Wirtschaftsprüfer, Geschäftsmann, Geschäftsführer und Aktionär (Dezember 2026). Die
Firma rechnete rückwärts vom erwarteten Quartalsgewinn E; Umsatz, Kosten, Vorräte, Kasse und Schulden wurden per
Quote abgeleitet. Der Nutzer hat den vollen Umbau gewählt.

## 0. Kurzfassung

Ziel: Gewinn = Umsatz − Material − Löhne − Energie − Fracht/Lager − Sonstige − Abschreibungen − Zinsen − Steuern;
echte Bilanz aus Buchungen (Aktiva = Passiva); Kasse aus Zahlungen; Konsens aus einer Plan-GuV.

Drei Kunstgriffe halten die Leitplanken ein (Fairness, keine Drift, keine Sprünge, gleiche Zufallsfolge):
1. **Plan-GuV → Konsens.** `f.consensus = PlanNI_bereinigt / Aktien × (1 + gbias)`. Entscheidungen ändern Treiber, nie
   den Konsens direkt. Jede fremde Konsensänderung (Tagesrauschen, Gesetze, Rezession) übersetzt ein „Konsens-Absorber“
   in die Nachfrage d.
2. **Zufall bleibt, wird aber real gebucht.** `fundamentals.drawQuarter` zieht wie bisher. Die Überraschung wird im
   Abschluss als Mengenabweichung gebucht (mehr/weniger Absatz, Forderungen, Vorräte), so dass das bereinigte Ergebnis
   genau `eps0` trifft. `q.eps` bleibt das bereinigte Ergebnis (Serien, Konsens, Bewertung wie heute); neu ist `q.ni`,
   das berichtete Ergebnis mit allen Abweichungen und Einmaleffekten.
3. **Wertbrücke über die Netto-Finanzposition (NFP).** Einmalige Zahlungen ändern den Wert über die Kasse (1 : 1) statt
   über eine dauerhafte Konsensänderung (`firmops.js` `book`, Faktor `1 + real/Wert`).

## 1. Befund (Fundstellen)

| Befund | Fundstelle |
|---|---|
| Umsatz = E / Nettomarge; Produkte erklären nur peak·E (2–6 % des Umsatzes) | `margins.js:68-111`, `firmdepth.js:88-96, 281-287`, `firmdaily.js:190-206` |
| Kosten der GuV per Quote; Rest „Material, Belegschaft, Verwaltung“ als Saldo | `firmdaily.js:143-187` |
| Bilanz nur eq/debt/nd/cash; Kasse je Quartal per Formel, Nettoschulden laufen halb aufs Ziel levT×EBITDA | `credit.js:97-131, 326-355`, `firm.js:648-656` |
| Dividende mindert EK, nicht die Kasse | `credit.js:315, 353` |
| Zinsen und Abschreibungen nie im Gewinn; firmrisk bucht nur den Aufschlag unter BBB | `credit.js:327-329`, `firmrisk.js:173-186` |
| `C.book`: Kosten über `onPayout`, Erträge über `onCapitalIncrease`, notiert zusätzlich Konsens × (1 + real/Wert) | `firmops.js:84-91` |
| `C.level`: laufende Kosten (Werbung, Standorte, Lager, Gehälter) als Anteil an E | `firmops.js:93-111`, `firmlog.js:284-298`, `firmdepth.js:407-475` |
| „Viel Kredit“: +2,5 % Wachstum pauschal | `firmmodel.js:39-46, 98-102` |
| Firmenanleihen: Firma erhält keinen Erlös, bucht nur Kupon − Kreditzins | `firmmarket.js:228-239, 276-296` |
| Langzeitprojekt über Kredit: Aufwand gegen EK, keine Anlage | `firmgrowth.js:262-271` |
| Vorstandsvergütung als Ausschüttung | `firmgov.js:325` |
| Deckel ±0,5 E je Lieferketten-Bereich, Überhang nie gebucht | `firmsc.js:1002`, `firmlog.js:617`, `firmsales.js:456` |
| Materialbedarf am Gewinn (EXPO_K · matK · COST_BASE · E) statt am Umsatz | `firmsc.js:412-431`, `firmrules.js:304` |
| Umlaufvermögen aus Tagen × abgeleitetem Umsatz, nur Delta bewegt Nettoschulden | `scrules.js:615-626`, `firmlog.js:365-392, 563-579`, `credit.js:385-398` |
| Startkasse 60 % der Einlage, Rest unsichtbar; Beschäftigte = Umsatz/250 000 | `firm.js:76, 463, 478` |
| Start-EPS aus Nennwert/KGV | `fundamentals.js:292-315`, `firm.js:445-470` |
| Konsens ändert sich täglich direkt (Rauschen, Gesetze, rwLog) | `fundamentals.js:490-507` |

## 2. Grundsätze

- **Eine Wahrheit:** Hauptbuch `pf.acc` mit doppelter Buchführung. `f.bs` wird für Spielerfirmen nur noch aus dem
  Hauptbuch gespiegelt (Rating, Kennzahlen, Anzeige, Kreditauflagen lesen weiter `f.bs`/`metrics`).
- **Zwei Ebenen:** Treiber `pf.acc.drv` (Nachfrage d, Mengen, Preise, Mitarbeitende, Lohn, Anlagen, Fixkosten in €,
  Schulden) und Plan-GuV = f(Treiber) → Konsens. Ist-Buchungen täglich, Abschluss je Quartal.
- **Leitplanken (LIEFERKETTE §1):** nichts wirkt direkt auf den Kurs (nur über Konsens, Wachstum, Note, NFP, immer in
  `econ.revalue`); kein neues `Math.random`, Zahl und Reihenfolge der bestehenden Zufallszüge unverändert (neues Würfeln
  nur `scRand`); Autopilot = Bezugspolitik, Erwartungswert jeder Abweichung 0; Varianz von `q.eps` unverändert;
  Migration ohne Sprung; Computerfirmen unberührt (geteilte Dateien `fundamentals.js`, `credit.js`, `economy.js`,
  `margins.js` nur mit zusätzlichen Zweigen `if (s.firm && f.bs?.accV)` bzw. optionalen Rückrufen).

## 3. Kontenmodell, Buchung, Abschluss

### 3.1 Kontenrahmen (`server/src/accrules.js`, rein)

| Gruppe | Konto | Bedeutung |
|---|---|---|
| Aktiva | `AV_SACH` | Sachanlagen (Werk, Standorte, Lager, Fuhrpark, Langzeitprojekte), Anlagenspiegel |
| | `AV_IMM` | Geschäftswert aus Zukäufen, gekaufte Patente |
| | `UV_VOR` | Vorräte |
| | `UV_FORD` | Forderungen aus Lieferungen und Leistungen |
| | `UV_SONST` | Sonstige (Steuererstattung, Vorauszahlungen, Factoring-Einbehalt) |
| | `KASSE` | Bank und Kasse |
| Passiva | `EK_GEZ` | Gezeichnetes Kapital (Aktien × 1 €) |
| | `EK_KRL` | Kapitalrücklage |
| | `EK_GRL` | Gewinnrücklagen |
| | `EK_ERG` | Ergebnis laufendes Quartal |
| | `EK_EIG` | eigene Anteile (negativ) |
| | `EK_MIN` | Anteile anderer Gesellschafter (Teilbörsengang Tochter) |
| | `RST` | Rückstellungen |
| | `FK_BANK` | Bankkredite |
| | `FK_RCF` | Kreditlinie (Liquiditätsausgleich) |
| | `FK_ANL` | Firmenanleihen |
| | `FK_INV` | Investitionskredite |
| | `VB_LUL` | Verbindlichkeiten aus Lieferungen und Leistungen |
| | `VB_SONST` | Löhne, Steuern, erklärte Dividende, Kupons |
| Erträge | `ERL.<linie>` | Umsatzerlöse je Linie (`base` = Stammgeschäft, Produkte, `staat`, `ausland.<land>`, `b2b`) |
| | `SBE` | sonstige betriebliche Erträge |
| | `FIN_E` | Zinserträge, Gewinne aus Absicherungen |
| Aufwand | `MAT` | Material |
| | `PERS` | Personal (Löhne, Führungskräfte, Vorstand, Abfindungen, Recruiting) |
| | `ENER` | Energie |
| | `LOG` | Fracht, Lager, Verderb, Spediteur |
| | `FUE` | Forschung und Entwicklung |
| | `MKT` | Werbung, Vertrieb, Relaunch |
| | `STO` | Standorte |
| | `SBA` | sonstige (Verwaltung, IT, Gebühren, Strafen, Forderungsausfall) |
| | `KAL` | „Übrige Betriebskosten“ (sichtbar, in €, gleicht die Eröffnung auf E ab) |
| | `AFA` | Abschreibungen |
| | `FIN_A` | Zinsaufwand |
| | `STEU` | Ertragsteuern (25 % `credit.TAX`, Verlustvortrag) |

Jede Buchungszeile trägt `why` (Schlüssel aus `firminfo.BRIDGE`), `kind ∈ {op, einmal, fin, kapital}` und eine
Kapitalflussklasse (`lfd`, `inv`, `fin`). Gewinnbrücke, Kassenbrücke und Tageszahlen entstehen aus dem Journal.

### 3.2 Zustand

```js
pf.acc = {
  v: ACC_V, bal: { KONTO: € }, anl: [{ id, what, ref, cost, book, life, start, why }],
  drv: { d, lines: { base: { Q, P, kmat, kvar, cls }, <pid>: {...} }, staff: { N, wage }, fix: { STO, SBA, MKT, FUE, KAL },
         days: { dio, dso, dpo }, cap: { Qmax, util }, tax: { lossCf }, treas: { minCash, levT, rcfMax } },
  plan: { gv, ni, niAdj, at }, nfpRef, q: { from, rows: { 'KONTO|why|kind': € }, n }, recent: [...40], hist: [...12],
};
f.bs.accV = ACC_V;
```
Kein unbegrenztes Journal (Spielstandgröße).

### 3.3 Buchungsfunktion (`server/src/firmacc.js`)

`post(F, pf, s, { why, kind, text, lines: [[konto, €], ...], at })`: prüft endliche Beträge, Σ = 0 (1e-6), bekannte
Konten und `why`; schreibt Salden, verdichtetes Journal, Tageseintrag, Kassen- und Gewinnbrücke; ändert nie
`f.consensus`. Hilfen `cash`, `accrue`, `capex`, `dispose`, `provision`/`release`. `C.book` wird dünne Hülle (typisierte
Buchung mit Steuer-Hochrechnung), `C.level` ab E3 Hülle auf den Übergangsposten, ab E4 durch Treiber ersetzt.

### 3.4 Tagestakt und Abschluss

Tagestakt (nach `DL.day`): Planflüsse 1/qd (Umsatz an Forderungen, Einkauf an Verbindlichkeiten/Vorräte, Verbrauch an
Material, Löhne, Fixkosten, Energie zum Tagespreis); Bestandsabbau über DSO/DPO; Treasury (Kasse < minCash → Linie
ziehen; Überschuss → Linie zurückzahlen).

Abschluss je Quartal (Rückruf `opts.firmClose` aus `fundamentals.dailyFundamentals`): Markt-Residuum als
Mengenabweichung; Abgrenzungen (AfA, Zinsen auf mittlere Schulden, Verderb, Ausfall, Rückstellungen); Steuern mit
Verlustvortrag; `niAdj` und `ni`; GuV-Konten → `EK_ERG` → `EK_GRL`; Dividende erklärt (`EK_GRL` an `VB_SONST`), Zahlung am
Ex-Tag; Berichte (GuV, Bilanz, Kapitalfluss direkt und indirekt); Spiegel nach `f.bs` (`credit.syncFromLedger`).

### 3.5 Invarianten (Test und Soak)

`|ΣAktiva − ΣPassiva| < 1 €`; Σ Journal = 0; EK = Summe der EK-Konten; `f.bs` = Spiegel; Kapitalfluss direkt = indirekt =
ΔKasse; Kasse ≥ 0, `FK_RCF ≤ rcfMax`; nach `syncPlan` Konsens = Plan-GuV (1e-6); Anlagen-Buchwerte ≥ 0.

## 4. Kopplung an Konsens, Zufall, Bewertung, Note

- **Plan-GuV:** `PlanNI_adj = (Σ Q·P − Σ Q·kvar − PERS − ENER − LOG − FIX − AFA_plan − Zins_plan) · (1 − TAX)`; `syncPlan`
  setzt den Konsens. Prognose, Ad-hoc, Insider bleiben über `gbias`. `pf.tmpF` wird Einmalaufwand. Unter dem Autopiloten
  folgen Personal, Verwaltung und Kapazität dem Absatz (NI ∝ d wie heute E).
- **Markt-Residuum:** Im Quartalszweig bleibt alles bis `eps0` gleich. Für Spielerfirmen mit `accV` wird
  `r = pre.surprise` als Mengenabweichung im Stammgeschäft gebucht; `q.eps = eps0`, neu `q.ni`, `q.epsRep`, `q.revenue`
  (echter Umsatz). Den neuen Konsens übersetzt der Rückruf in d.
- **Konsens-Absorber:** täglich nach `dailyFundamentals`; Abweichung Konsens vs. Plan wird in d gelöst
  (`NI = d·A − B`), Rest in `KAL`.
- **Wertbrücke NFP:** `nfpRef` bewegt sich nur mit Planflüssen; Wert der Aktie (nur `s.firm && accV`) erhält den
  Summanden `(NFP − nfpRef) / Aktien`. Einmalaufwand X ⇒ Wert −X, ohne dauerhafte Konsensänderung.
- **credit.js:** neu `syncFromLedger(s)`; `onEarnings` für Spielerfirmen nur Spiegel, Zins-Refinanzierung,
  `updatePbRef`; Zielverschuldungs- und Kassenformel entfällt; `onCapitalIncrease/onBuyback/onPayout/onAcquisition/
  onWorkingCapital` leiten für Spielerfirmen an `g.firm.acc.fromCredit` weiter. Treasury mit echter Kreditaufnahme und
  Tilgung.

## 5. Bottom-up-Formeln

- **Umsatz:** Linien `U_l = Q_l · P_l`. Stammgeschäft als echte Produktlinie (Einheit und Preis aus
  `scrules.SECTOR_SC`, Preisklasse aus Hebel), `Q_base = d · Q0 · brandK · cyc`. Produkte über Stückrechnung und
  Produktkurve; Großkunden als Anteil der Linien, Rabatt als Preisminderung; Ausland je Land mit Kurs und Zoll.
- **Material:** `MAT = Σ Q · kmat · (1 + x_i)` (Stückliste × Index), Einkaufsbedarf am Umsatz (ersetzt `COST_BASE`).
- **Löhne:** `PERS = N · w · Regionsfaktor · (1 + Tarif) / 4 + Führungskräfte + Vorstand`; N folgt dem Absatz unter dem
  Autopiloten; Streik = entgangene Menge.
- **Energie:** täglich zum Preis, Absicherung als Gebühr und Abrechnung.
- **Fracht und Lager:** aus `firmlog` in €; Lager/Fuhrpark als Capex.
- **Bestände aus Bewegungen:** Forderungen, Verbindlichkeiten, Vorräte; DSO aus Vertrieb, DPO aus Lieferanten;
  Factoring und Kreditversicherung auf den echten Bestand.
- **AfA** linear je Anlage; **Zinsen** auf Salden je Kreditkonto; **Steuern** 25 % mit Verlustvortrag.

## 6. Kalibrierung (Eröffnung auf heutigen Konsens)

1. `U = E_true / m`; 2. `EBT = E_true/(1−TAX)`, `EBIT = EBT + Zins`; 3. AfA = heutiger `daRate`-Wert; 4. `C' = U − EBIT − AFA`;
5. Anteile Material (`matK`), Energie (`need`), Logistik (`logK`), Personal (`persK`, Tabelle), Rest `KAL` ≥ 8 % C';
6. `N = PERS·4 / (w·Regionsfaktor)`; 7. `Q_base = (U − U_Produkte) / P_base`; 8. Fixkosten; 9. Probe Plan = E (1e-9).

Startwerte (Einstellungsgruppe „Spielerfirmen: Buchhaltung“, zu messen):

| Branche | persK | Lohn je MA und Jahr | Branche | persK | Lohn |
|---|---|---|---|---|---|
| industry | 0,26 | 68 000 € | media | 0,30 | 70 000 € |
| auto | 0,16 | 78 000 € | telecom | 0,18 | 72 000 € |
| consumer | 0,14 | 50 000 € | energy | 0,08 | 80 000 € |
| pharma | 0,24 | 85 000 € | utilities | 0,12 | 70 000 € |
| materials | 0,12 | 75 000 € | realestate | 0,10 | 60 000 € |
| defense | 0,28 | 80 000 € | logistics | 0,32 | 52 000 € |
| health | 0,45 | 58 000 € | banks | vereinfachte Bankbilanz | 90 000 € |
| tech | 0,40 | 95 000 € | | | |

Steuer-Hochrechnung: Heutige Kosten in E-Vielfachen waren Nettowirkungen; in der GuV werden sie vor Steuern gebucht
(`c·E/(1−TAX)`), damit Wirkung und Balance gleich bleiben.

## 7. Hebel und Entscheidungen

| Hebel / Ereignis | Künftig |
|---|---|
| Preis Masse/Premium | Preisklasse des Stammgeschäfts (P, Q, Material); Umbau `einmal` an `SBA` |
| Investieren | F&E-Budget in € (`fix.FUE`) |
| Ausrichtung | Wachstum: Vertrieb/Personal; Effizienz: Verwaltung −x %, Abbau mit Abfindung |
| Verschuldung | Treasury: Laufzeitkredit bis Ziel; Kredit finanziert Kapazität (Capex, AfA, Zinsen); Wachstum an Investition gebunden (E5) |
| Dividende | erklärt im Abschluss, Zahlung am Ex-Tag aus der Kasse |
| Kapitalerhöhung / Rückkauf | Kasse ↔ `EK_GEZ`/`EK_KRL` bzw. `EK_EIG` |
| Projekte | `FUE` `einmal` in €; Markteinführung = neue Linie |
| Produkte, Relaunch | Menge folgt der Kurve; Relaunch `MKT`/`FUE` `einmal` |
| Langzeitprojekte | Capex bzw. `FK_INV`; laufende Kosten in € |
| Schlüsselpersonen | `PERS` laufend in €, Antrittsgeld `einmal` |
| Werbung, Marke | `fix.MKT` in €; Marke → Mengenfaktor |
| Standorte | Capex, `STO` laufend, Regionsfaktoren; Schließen: Restbuchwert + Abfindung |
| Lohn, Tarif, Streik | Lohn w; Streik = entgangene Menge; Recruiting `PERS` |
| Krisen, Anlässe | Sofortkosten `einmal`; Rückruf/Rechtsstreit als Rückstellung |
| Energie, Absicherung, Preisschocks | täglich `ENER`; Gebühr `SBA`, Abrechnung `FIN_E/FIN_A` |
| Zinsaufschlag, Auflagen, Bank | voller Zins in `FIN_A`; Waiver-Gebühr; Kündigung = Rückzahlung |
| Förderung | `SBE` `einmal`; Rückforderung `SBA` |
| Staatsaufträge | Linie `staat` mit Umsatz und Kosten |
| Firmenanleihen | Ausgabe Kasse an `FK_ANL`; Kupon voll `FIN_A`; Rückzahlung aus der Kasse |
| Partner, Lieferverträge, Preiskampf | Effizienz als kvar; Aufschlag als Preis; Preiskampf als Erlösminderung |
| Patente | Nutzung kmat −x %; Lizenz `SBA`/`SBE`; Kauf `AV_IMM` |
| Großkunden | Anteil an Linien; Rabatt = Preis; Verlust = Menge |
| Ausland, Töchter, Zukauf | Linien/Segmente; Geschäftswert linear 40 Quartale; FX in `FIN_*` |
| Lieferkette 1–4 | Ist-Kosten ohne Deckel in MAT/LOG/MKT/SBA; Bestände echt; B2B: Umsatz beim Lieferanten, Material beim Abnehmer |
| HV, Vergütung, Lobby | Dividende wie oben; Vergütung `PERS`; Lobby `SBA` |
| Gesetze, Rezession, Rauschen | Konsens-Absorber → d |
| Insolvenz | Überschuldung; ab E5 auch Zahlungsunfähigkeit |

## 8. Migration

Einstellung `firmAcc` (0 aus, 1 Schatten, 2 Bilanz, 3 GuV/Konsens, 4 Euro-Treiber, 5 Investition/Liquidität);
Versionsfelder `pf.acc.v` und `f.bs.accV`. Beim Umstellen erst `firm.setupNow(pf)`, dann `ACC.open`. Eröffnungsbilanz:
Kasse = `bs.cash`; Umlaufvermögen aus `bs.wc`; Finanzschulden = `bs.debt` (laufende Anleihen nach `FK_ANL`, nie
gutgeschriebener Erlös als Kasse nachgetragen, NFP und EK unverändert); EK = `bs.eq` aufgeteilt; Sachanlagen als Saldo.
Kalibrierung auf `E_true`, `nfpRef` = heutige NFP, `d = 1`. Sprungprüfung je Firma (Wert, Buchwert je Aktie, Note,
Konsens, Kasse) mit Rückfall auf das alte Modell und Admin-Meldung. Rückweg bis E3 verlustfrei.

## 9. Etappen (je eine Version)

- **E0 – Rechenkern** (keine Spielwirkung): `accrules.js`, `firmacc.js`, Tests (Σ = 0, Aktiva = Passiva, Kapitalfluss,
  Steuern, Kalibrierung aller Branchen), Einstellung `firmAcc = 0`.
- **E1 – Schattenbuchhaltung:** Eröffnung für alle Firmen, parallele Buchungen über Hooks, Diagnose und Admin-Ansicht;
  keine Wirkung. Messung Schatten vs. heute.
- **E2 – Bilanz echt, Kasse aus Zahlungen:** `syncFromLedger`, Treasury, Anleihen mit Erlös, Capex statt Aufwand,
  Dividende aus der Kasse, Kassenbrücke aus dem Journal, Oberfläche Bilanz und Kapitalfluss. Messung Notenverteilung.
- **E3 – GuV echt, Konsens aus Plan-GuV:** Rückruf `firmClose`, Absorber, `q.ni`, Wertbrücke NFP, Zinsen/AfA/Steuern
  im Ergebnis, Tageszahlen echt. Messung Autopilot-Konsenspfad ±1 %, Streuung, Gründerrendite.
- **E4a – Euro-Treiber Kern:** Produktlinien inkl. Stammgeschäft, Material aus Stückliste, Personal, Energie, Fixkosten
  in €; Deckel entfällt.
- **E4b – Euro-Treiber Lieferkette und Pakete:** Bestände aus Bewegungen, Logistik, Vertrieb, B2B, Ausland, Töchter,
  Patente, Großkunden, Zukauf.
- **E5 – Investition, Kapazität, Liquidität, Aufräumen:** Wachstum an Investitionen, Zahlungsunfähigkeit, alte Pfade
  entfernen, Doku.

Messgrößen: Gründerrendite je Strategie (`firmsim`), Autopilot-Drift (`scsim`), Kursdrift (`soak`), Streuung `q.eps`,
Notenverteilung, Insolvenzen, Plausibilität der Quoten je Branche, Tagestakt-Zeit, Spielstandgröße.

## 10. Risiken

Doppelzählung von Preisen (Energie über Bewertung und Quartalsenergie); Bewertungsverschiebung durch die NFP-Brücke
(`nfpRef` = Startkasse); viele Module (> 100 Aufrufe von `C.book`/`C.level`); Zufallsfolge; Notendrift ohne
Zielverschuldung; echte Zahlungsunfähigkeit (erst E5); zwei Ergebnisse verständlich benennen; Spielerbanken.

## 11. Bewusst vereinfacht

Ein Steuersatz, keine latenten Steuern; Entwicklung nicht aktiviert; lineare AfA, kein Leasing; Absicherungen ohne
Marktwert; keine Pensionen, keine Umsatzsteuer; Personal als eine Gruppe; Kapazität als eine Zahl; Mengen in
Stückäquivalenten; Quartalsabschluss mit verdichteten Tagesbuchungen; Maßstab 1 : 2.000 als reine Umrechnung;
Spielerbanken mit vereinfachter Bankbilanz; Computerfirmen unverändert; Töchter als Segmente.

## 12. Entscheidungen (getroffen)

1. Wertbrücke über die NFP (statt Konsensformel).
2. Plan-Preise zu Bezugspreisen (stabil wie heute); Terminpreise höchstens in E5.
3. Steuer-Hochrechnung aller E-Kosten.
4. Fixkosten in € mit Kostenindex, nicht mit E mitwachsend (Drift wird gemessen).
5. Spielerbanken mit vereinfachter Bankbilanz.
