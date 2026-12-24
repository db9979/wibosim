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
  entfernen, Doku. Umgesetzt als Stufe 5 (Abschnitt 18), noch nicht Vorgabe im Betrieb.

Messgrößen: Gründerrendite je Strategie (`firmsim`), Autopilot-Drift (`scsim`), Kursdrift (`soak`), Streuung `q.eps`,
Notenverteilung, Insolvenzen, Plausibilität der Quoten je Branche, Tagestakt-Zeit, Spielstandgröße.

## 10. Risiken

Doppelzählung von Preisen (Energie über Bewertung und Quartalsenergie); Bewertungsverschiebung durch die NFP-Brücke
(`nfpRef` = Startkasse); viele Module (> 100 Aufrufe von `C.book`/`C.level`); Zufallsfolge; Notendrift ohne
Zielverschuldung; echte Zahlungsunfähigkeit (E5: mit Frist und Warnung, Abschnitt 18); Wachstum aus kreditfinanzierten Erweiterungen
begünstigt hohen Hebel (E5, Messung in Abschnitt 18); zwei Ergebnisse verständlich benennen; Spielerbanken.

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

## 13. Umsetzung E0/E1

### E0 – Rechenkern (keine Spielwirkung)

- `server/src/accrules.js` (rein): Kontenrahmen aus 3.1 mit Gruppe, Bilanzgruppe und Kapitalflussklasse; Ursachen
  (`WHY` = Schlüssel der Gewinnbrücke plus eigene); Aufwands- und Ertragskonto je Ursache; Branchentabelle aus 6
  (`BRANCH`, Faktoren `firmAccPersK`, `firmAccWageK`); `sectorParams` (Material-, Energie-, Logistikanteil, Stückpreis,
  Tage aus `scrules`/`firmrules`, Regionsfaktoren); `planGuv(drv)` als reine Funktion der Treiber; `calibrate` (Schritte
  1–9, Rundungsrest in KAL, Plan-NI = E auf 1e-9); `taxOf`/`ebtFor` (25 % mit Verlustvortrag und Umkehrung);
  `openingBalance` und `openingPlan` (Eröffnung aus heutigen Werten, Nutzungsdauer auf 12–80 Quartale begrenzt).
- `server/src/firmacc.js`: `post(acc, e)` mit Prüfungen (endlich, Σ = 0, bekannte Konten und Ursache, Art; Kasse braucht
  eine Klasse, die übrigen Zeilen müssen zu ihr gehören; Buchungen ohne Kasse je Klasse ausgeglichen; Abschluss nur
  GuV ↔ EK; Eröffnung nur ins leere Hauptbuch). Hilfen `cash`, `accrue`, `capex` (Anlagenspiegel, wahlweise über
  `FK_INV`), `depreciate`, `dispose`, `sellAv`, `provision`/`release`, `declareDividend`/`payDividend`, `treasury`.
  `closeQuarter`: Steuern mit Verlustvortrag, Berichte (GuV, Bilanz, Kapitalfluss direkt und indirekt, Brücken je
  Ursache), Ergebnisverwendung GuV → `EK_ERG` → `EK_GRL`. `check`: Invarianten aus 3.5. Journal verdichtet: Quartalszeilen
  je Konto|Ursache|Art, letzte 40 Buchungen, 12 Berichte, Anlagenspiegel höchstens 24 Posten.
- Vorzeichen: Salden „Soll positiv“ (Aktiva/Aufwand +, Passiva/Erträge −); `val()` rechnet in die übliche Darstellung um.
- Ergänzte Konten: `VB_DIV` (erklärte Dividende, Klasse Finanzierung – sonst wichen direkte und indirekte
  Kapitalflussrechnung bei der Dividende voneinander ab), `BK_KRED`/`BK_EINL` (vereinfachte Bankbilanz).
  Abschreibungen gehören in der indirekten Rechnung zu den Investitionen (sie mindern Anlagen); Abgangsergebnisse
  laufen über `AFA`, damit jede Buchung klassenrein bleibt.
- Einstellungen (Gruppe „Spielerfirmen: Buchhaltung“): `firmAcc` (0–5), `firmAccPersK`, `firmAccWageK`, `firmAccKalMin`.
- Tests: `accrules.test.js` (Kontenrahmen, Steuern, Plan-GuV, Kalibrierung 15 Branchen × 4 Verschuldungsprofile ×
  3 Kapitalgrößen × Gründung/eingeschwungen, Beispiel Industrie), `firmacc.test.js` (Prüfungen, 5 geseedete Folgen über
  je 8 Quartale: Σ = 0, Aktiva = Passiva, Kapitalfluss direkt = indirekt = ΔKasse, Steuern, Treasury, Anlagen).

Beispiel Industrie (Test „Beispiel Industrie nachgerechnet“): E = 1 Mio. €, Marge 8 % → Umsatz 12,5 Mio. €;
EBT 1,333 Mio., EBIT 1,433 Mio. (Zinsen 0,1 Mio.), AfA 0,4 Mio. → Kosten vor AfA 10,667 Mio. Anteile 0,55 + 0,10 + 0,06
+ 0,26 = 0,97 > 0,92, also je × 0,92/0,97; KAL genau 8 % = 0,853 Mio.; Personal 2,63 Mio. je Quartal → rund 155
Mitarbeitende bei 68.000 € Jahreslohn; 1.923 Baugruppen zu 6.500 €; Plan-NI = 1,000 Mio. €.

### E1 – Schattenbuchhaltung (keine Wirkung auf Kurs, Konsens, Kasse, Bilanz)

- Ab `firmAcc ≥ 1` (Vorgabe im Betrieb 1, in Tests 0) eröffnet `ACC.ensureAll` beim Laden, zu Beginn des Tageslaufs und
  bei der Gründung (nach `firm.setupNow`) ein Hauptbuch `pf.acc` je aktiver Firma: Kasse, Finanzschulden (laufende
  Anleihen nach `FK_ANL` umgegliedert), Umlaufvermögen (Lieferkette: `bs.wc`, sonst aus Tagen) und Eigenkapital
  (gezeichnetes Kapital 1 € je Aktie, Kapitalrücklage bis zu den Einlagen, Rest Gewinnrücklagen) wie heute, Sachanlagen
  als Saldo. Treiber kalibriert auf die wahre Erwartung (Konsens ohne Prognose-Aufschlag).
- Haken (nur Spielerfirmen, ziehen keinen Zufall, schreiben nur `pf.acc`): `credit.onEarnings` → Abschluss im Schatten;
  `onPayout` (Steuerung über `firmops.book` als Aufwand je Ursache, Vergütung als Personal, Lobby als sonstiger Aufwand,
  sonst Ausschüttung), `onCapitalIncrease` (Steuerung als Ertrag, sonst Einlage), `onBuyback` (eigene Anteile),
  `onWorkingCapital` (Bestände wie `bs.wc`, Geldteil über die Kasse, Basis gegen Sachanlagen umgegliedert),
  `onAcquisition` (Kaufpreis über Bankkredit, Geschäftswert 40 Quartale), Schuldenschnitt; `firminfo.track` setzt die
  Ursache und merkt Änderungen des Gewinnniveaus (nur gemerkt, keine Buchung); `firm.onDividend` zahlt die erklärte
  Dividende am Ex-Tag; Firmenanleihen buchen Erlös und Rückzahlung (heute ohne Erlös), Kupons über `book` als Zinsen.
- Abschluss im Schatten: Das Ergebnis des Quartals trifft genau heutigen Quartalsgewinn plus schon gebuchte Kosten und
  Erträge (Steuer über `ebtFor` mit Verlustvortrag), daher Eigenkapital des Hauptbuchs = `bs.eq` zu jedem Zeitpunkt. Die
  Zusammensetzung kommt aus der Plan-GuV (wahre Erwartung, echte Abschreibungen aus dem Anlagenspiegel, Zinsen auf die
  Finanzschulden des Hauptbuchs zum Schuldzins der Bilanz); die Überraschung als Mengenabweichung im Stammgeschäft
  (Deckungsbeitrag, höchstens −80 % Umsatz, Rest KAL). Ersatzinvestitionen = AfA × (1 + g/4); Umlaufvermögen aus Tagen
  ohne Lieferkette; Treasury: Mindestkasse 15 % des Quartalsumsatzes über die Kreditlinie (Rahmen max(Umsatz, 25 % EK),
  darüber Bankkredit), Überschuss tilgt die Linie. Das Verschuldungsziel (Hebel „Verschuldung“) bildet der Schatten
  bewusst nicht nach – das kommt mit der Treasury in E2.
- Diagnose: Abschnitt `firmenBuchhaltung` (Bilanz des Hauptbuchs, Abgleich, Befunde, Größe). Admin → Spielerfirmen:
  Tabelle „Schattenbuchhaltung“ (EK, Kasse, Schulden Schatten gegen heute mit Δ, Sachanlagen, Umlauf, Mitarbeitende,
  Prüfung). Soak: Prüfung „Schattenbuchhaltung der Spielerfirmen“ in `invchecks` (aktiv ab `firmAcc ≥ 1`; die
  Prüf-Simulation läuft mit `firmAcc: 1`).
- Tests `firmaccshadow.test.js`: zwei gleiche Läufe mit fester Zufallsfolge (zwei Startups, Förderung, Projekt,
  Nachschuss, Börsengang, Dividende, Anleihe, Rückkauf) mit `firmAcc` 0 und 1 – Kurs, innerer Wert und Fundamentaldaten
  aller Aktien (Computerfirmen eingeschlossen) und der Schattenaktien bitgleich; an jedem Tag Invarianten und EK = `bs.eq`;
  Eröffnung im laufenden Spiel ändert nichts außer `pf.acc`; Hauptbuch übersteht einen Neustart.
- `scripts/cryptovol.mjs`: `LIVE_DEFAULTS.firmAcc = 1` (Live-Vorgabe, von `settings-defaults.test.js` verlangt).

### Messung (scripts/accsim.mjs, Seed 7, 8 Firmen, 8 Quartale, Lieferkette Stufe 2, 2 notiert)

| Firma | Branche/Verschuldung | Kasse Schatten / heute | Schulden Schatten / heute | EK | Sachanlagen | Umlauf netto |
|---|---|---|---|---|---|---|
| KIES | industry/niedrig (notiert) | 61,3 / 5,2 | 0 / 15,1 | 83,9 | 0,0 | 23,1 |
| LIND | tech/schuldenfrei (notiert) | 153,0 / 12,0 | 0 / 1,1 | 200,8 | 42,4 | 6,0 |
| MOOR | consumer/mittel | 59,4 / 5,2 | 0 / 41,5 | 91,5 | 17,0 | 15,5 |
| TANN | energy/mittel | 128,1 / 10,1 | 0 / 87,5 | 191,7 | 48,0 | 16,9 |
| ULME | pharma/niedrig | 77,5 / 7,2 | 0 / 21,8 | 117,0 | 20,3 | 20,0 |
| ERLE | health/niedrig | 37,1 / 2,4 | 0 / 8,8 | 57,0 | 12,4 | 7,8 |

(Mio. Firmen-€ nach Quartal 8; SAND logistics/hoch und WEID materials/hoch gingen im heutigen Modell an Tag 57 bzw. 49 in die Insolvenz – mit heute 4,8 bzw. 6,7 Mio. Kasse und 64 Mio. Schulden, im Schatten mit 41,7 bzw. 49,2 Mio. Kasse ohne Schulden.)

- Eigenkapital: Schatten = heute auf den Cent (größte Abweichung 0,00 €), keine Befunde der Invarianten, keine Fehler.
- Kasse: Schatten im Mittel um 63 % des EK höher (59–70 %). Die heutige Kassenformel (`cashK × EBITDA`) setzt die
  Startkasse (60 % der Einlage) schon zum ersten Bericht auf rund 5–25 % des EK herab; das Geld verschwindet ohne
  Gegenbuchung.
- Schulden: heute im Mittel 24 % des EK mehr Finanzschulden (Verschuldungsziel läuft halb aufs Ziel), im Schatten keine.
- Nettofinanzposition: Schatten +69 % des EK, heute −18 %. „Übriges Vermögen“ (EK − Kasse + Schulden) heute 118 % des EK
  ohne Gegenstand; im Hauptbuch stehen dafür nur Sachanlagen + Umlauf von 32 %. Das ist das unsichtbare Anlagevermögen
  des heutigen Modells – rund 86 % des EK.
- Eröffnung: rohe Nutzungsdauer aus `daRate` 9–29 Quartale; drei von acht Firmen lagen unter 12 und wurden begrenzt.
  Bei Industrie mit Lieferkette frisst das Umlaufvermögen (Basis aus `firmlog`) die Sachanlagen auf (Saldo ≈ 0).
- Größe: Hauptbuch Ø 18,7 KB je Firma (höchstens 20,3 KB) nach 8 Quartalen, wächst nicht weiter (verdichtet).
- Tagestakt (accsim, 8 Firmen): 184 ms ohne, 191 ms mit Hauptbuch je Handelstag (+4 %, in der Messstreuung bei
  paralleler Last); `tickbench` ohne Spielerfirmen unverändert (Median 2,21 → 2,27 ms je Takt).

### Offene Punkte für E2

1. Treasury mit Verschuldungsziel: Laufzeitkredit bis `levT × EBITDA`, Tilgung, Kreditlinie mit Rahmen und Kosten;
   sonst bleibt der Hebel „Verschuldung“ ohne Bilanzwirkung, und die Note driftet (Risiko 10).
2. Startkasse: Mit `syncFromLedger` stünde die Firma mit 60–70 % des EK als Kasse da (heute 5–25 %). Bewertung (NFP-Brücke,
   `nfpRef` = Startkasse) und Note (Nettoschulden/EBITDA) müssen darauf kalibriert werden, sonst springen Wert und Note.
3. Sachanlagen der Gründung: `START_CASH` 0,6 lässt nur 40 % für Anlagen und Umlauf; mit Lieferkette bleibt bei Industrie
   kaum Anlagevermögen. Vorschlag: Gründungsinvestition als echte Capex-Buchung (Werk, Lager) statt Saldo.
4. Nutzungsdauer: `daRate` ergibt für Startups teils unter 12 Quartale; AfA-Plan aus Anlagenarten (Werk 80, Lager 40,
   Fuhrpark 24 Quartale) statt aus der Rate.
5. Ersatzinvestitionen und Umlauf aus Tagen sind Annahmen des Schattens; in E2 aus Entscheidungen (Standorte, Lager,
   Fuhrpark, Langzeitprojekte als Capex) und aus der Lieferkette.
6. Steuern des Vorquartals werden zum nächsten Abschluss gezahlt; Zinsen sofort. In E2 Zahlungstermine (Steuer
   vierteljährlich, Kupon am Kupontag) und Kassenbrücke aus dem Journal statt `cashNote`.
7. Insolvenzen: SAND und WEID (Verschuldung „hoch“) endeten im heutigen Modell, obwohl sie im Schatten viel Kasse hielten –
   ein Hinweis, wie stark die heutige Kassenformel Firmen mit hohem Verschuldungsziel schwächt; in E2 mitmessen.
8. Spielerbanken: vereinfachte Bankbilanz (Kundenkredite folgen der Bilanzsumme, Einlagen gleichen aus) ist nur ein
   Abbild; Zinsüberschuss und Eigenkapitalquote in E2 genauer.

## 14. Umsetzung E2 – Bilanz echt, Kasse aus Zahlungen

Ab `firmAcc ≥ 2` (Vorgabe im Betrieb 2, in Tests 0; `scripts/cryptovol.mjs` `LIVE_DEFAULTS.firmAcc = 2`) ist das Hauptbuch maßgeblich: Kasse, Finanzschulden,
Nettoschulden, Eigenkapital und Umlaufvermögen der Aktie (`s.fund.bs`) sind ein Spiegel von `pf.acc`
(`credit.syncFromLedger` → `firm.accSync` → `ACC.sync`). Die Formeln für Zielverschuldung und Kasse in `onEarnings`
laufen für diese Firmen nicht mehr. Computerfirmen und Spielerbanken (vereinfachte Bankbilanz) bleiben im alten Modell;
Computerfirmen sind bitgleich (Test in `credit.test.js`).

### Umstellung ohne Sprung

- Bestehende Firmen werden beim ersten Tageslauf mit Stufe 2 umgestellt (`ACC.activate`, Markierung `bs.accV`). Vorher und
  nachher werden innerer Wert (±1e-6), Konsens, Buchwert je Aktie und Notenpunktzahl (±1e-9) verglichen; weicht etwas
  ab, wird der alte Stand wiederhergestellt, die Firma bleibt im alten Modell (`acc.e2fail`) und der Admin bekommt eine
  Nachricht. Erfolgreiche Umstellungen meldet ebenfalls eine Admin-Nachricht (Kasse und Schulden alt → neu).
- Überleitung für die Note: `bs.br = {cash, debt}` = alter Wert − Hauptbuch zum Umstellungstag. Die Ratingagentur
  (Nettoschulden/EBITDA, Zinsdeckung, Verschuldungsgrad) rechnet mit `effNd`/`effDebt`/`effCash` = Hauptbuch +
  Überleitung (`fundamentals.js`). Die Überleitung bleibt fest; nur spätere Änderungen wirken. Neu gegründete Firmen
  haben keine Überleitung. Entscheidung: kein Abschmelzen in E2 – das hätte die Note ohne Anlass bewegt; das Abschmelzen
  kommt mit der echten GuV in E3.
- Überleitung für den Wert (NFP-Brücke): `post()` führt `acc.nfpRef` mit jeder Änderung der Nettofinanzposition mit,
  außer dem Teil, den die Bewertung schon über den Gewinn kennt (`valNfp`). `bs.nfpBr = NFP − nfpRef` geht je Aktie in
  `fundamentalValue` ein (nur Spielerfirmen mit `accV`). So wirken Zahlungen, die das alte Modell nicht kannte
  (Anleihekupon über dem Schuldzins, Kapitalbedarf von Investitionen), genau einmal und ohne Sprung.
- Rückweg (`firmAcc` < 2): `ACC.deactivate` schreibt den heutigen Spiegel ins alte Modell zurück (Überleitung
  eingerechnet); der Wert springt dabei um `nfpBr` je Aktie (dokumentiert, im Test geprüft).

### Treasury und Hebel „Verschuldung“

- Der Hebel nimmt echte Kredite auf (`ACC.onLever`): Laufzeitkredit `FK_BANK` halbwegs zum Ziel `levT × EBITDA`
  (wie bisher), Gegenwert ist eine Erweiterungsinvestition in Sachanlagen (40 Quartale AfA) oder Kasse. Senken des
  Hebels tilgt aus der Kasse, reicht sie nicht, werden bis zu 25 % der Sachanlagen zum Buchwert verkauft. Die
  Vorschau in der Vorstandssitzung zeigt Kredit, Zinsen, Schulden und Nettoschulden danach.
- Zum Abschluss folgt die Treasury dem Pfad des alten Modells (`pathNd`: halbwegs zum Ziel unter dem Ziel,
  Tilgung aus dem freien Mittelzufluss darüber, Verluste, Umlaufkern), ausgehend von den Nettoschulden zu Quartalsbeginn.
  `steer` investiert die Differenz (Kasse, darüber Bankkredit) oder verkauft Anlagen; Kasse über der Mindestkasse
  (15 % des Quartalsumsatzes) tilgt zuerst die Kreditlinie `FK_RCF`, dann `FK_BANK`. Entscheidung: Pfad nachbilden statt
  freier Kassenhaltung – sonst würden Note und Wert gegenüber Computerfirmen derselben Branche systematisch driften
  (Startkasse 60 % der Einlage gegen heute 5–25 % des EK). Folge: Das bisher „unsichtbare“ Anlagevermögen steht jetzt
  als Sachanlagen (accsim: rund 106 % des EK) in der Bilanz.
- Zinsen auf Bankkredite, Kreditlinie und Investitionskredite fallen im Abschluss an; Kupons der Anleihen am Kupontag.

### Gründung, Anlagen, Investitionen

- Gründungsinvestition (`accrules.foundingInvest`): von der Einlage C gehen `max(0,2·C, 0,4·C − Umlauf)` (höchstens
  0,8·C − Umlauf) als Capex in Anlagen, der Rest bleibt Kasse (mindestens 20 %). Aufteilung je Branche (`anlSplit`,
  z. B. Industrie Werk 55 %, Lager 25 %, Ausstattung 20 %), Nutzungsdauern aus Anlagenarten (`ANL_KINDS`: Werk und
  Standort 80, Lager, Projekt und Erweiterung 40, Fuhrpark und Ausstattung 24 Quartale) statt aus `daRate`. Damit
  frisst das Umlaufvermögen der Lieferkette die Anlagen nicht mehr auf.
- Als Capex statt Aufwand (`ACC.asCapex`): Standorte (`firmops.openSite`, Schließen = Abgang), eigene Lager und Fuhrpark
  (`firmlog`, Vertragslager bleiben Aufwand), Langzeitprojekte (`firmgrowth`, mit Kredit über `FK_INV`). Die Wirkung auf
  den Konsens über `book()` bleibt bis E3 wie heute (keine direkte Preiswirkung).
- Zukauf (`firmbuy`): Kaufpreis aus Kasse bzw. Kredit, Geschäftswert; Beteiligungen der Liga (`firmleague`) auf `AV_FIN`.
- Ersatzinvestitionen im Abschluss mit 24 Quartalen Nutzungsdauer.

### Anleihen, Dividende, Kasse

- Firmenanleihen: Erlös in die Kasse und nach `FK_ANL`, voller Kupon aus der Kasse (`ACC.onCoupon`), Rückzahlung aus der
  Kasse. Der bisherige Ausgleich der Zinsdifferenz über `book()` entfällt ab Stufe 2; der Aufschlag über dem Schuldzins
  wirkt über die NFP-Brücke auf den Wert.
- Dividende: erklärt → `VB_DIV` → am Ex-Tag aus der Kasse gezahlt; Vorabdividende und Ausschüttungsspielraum aus der
  echten Kasse (`effCash`).
- Kasse nie negativ: fehlt Geld, zieht die Firma die Kreditlinie (über den Rahmen hinaus Bankkredit). Insolvenz weiter
  über die bestehenden Regeln (Kreditauflagen, Note), jetzt mit echten Schulden.

### Anzeige

- Reiter „Geld“: Karte „Bilanz“ (Aktiva und Passiva mit Vorquartal und Veränderung, Anlagenspiegel) und Karte
  „Kapitalfluss“ (laufend, Investition, Finanzierung; laufendes Quartal und letztes Quartal nach Ursache), alle Beträge
  in €. „Kasse im Quartal“ (Kassenbrücke) kommt aus dem Journal (`firminfo.cashFlowEnd`): jede Zahlung nach Ursache,
  ohne Rest. Bilder: `/home/user/wibosim-bilder/bilanz/` (vor/nach, Desktop und Telefon).
- Soak: Prüfung „Buchhaltung der Spielerfirmen“ in `invchecks` verlangt ab Stufe 2 für jede aktive Firma (ohne Banken und
  Börsengang in Arbeit) ein Hauptbuch und `accV` oder eine dokumentierte Ausnahme (`e2fail`); `checkFirm` prüft zusätzlich
  den Spiegel (Kasse, Schulden, Nettoschulden, NFP-Brücke). Soak und Prüf-Simulation laufen mit `firmAcc: 2`.

### Tests

`firmacc2.test.js`: Umstellung ohne Sprung (Wert, Konsens, Buchwert, Note) und Rückweg; Computerfirmen bitgleich Stufe 0
gegen 2 mit Startups; Gründung auf Stufe 2 (Capex, Kasse, Aktiva = Passiva über viele Quartale, Kasse ≥ 0); Hebel
„Verschuldung“ hoch (Kredit, Investition) und niedrig (Tilgung, Verkauf); Anleihezyklus (Erlös, Kupons, Rückzahlung) und
Dividende aus der Kasse; Standort als Capex gegen Aufwand auf Stufe 1; hohe Verschuldung bis zur Insolvenz.
`credit.test.js`: Computerfirmen bitgleich mit Stufe 2.

### Messung E2

`scripts/accsim.mjs --quartale 12` (8 Firmen, Lieferkette Stufe 2, 2 notiert; Note / Gründerwert je Einlage / Kasse,
Schulden, Sachanlagen in Mio. € nach Quartal 12), Stufe 1 gegen Stufe 2:

| Firma | Verschuldung | Seed 7: Stufe 1 | Seed 7: Stufe 2 | Seed 11: Stufe 1 | Seed 11: Stufe 2 |
|---|---|---|---|---|---|
| KIES industry | niedrig | BB+ · 1,06 · 5,4/16,5/1,1 | BBB- · 1,06 · 1,6/13,8/78,2 | BBB- · 1,12 | BBB- · 1,14 |
| LIND tech | schuldenfrei | BBB · 1,30 · 11,8/1,1/42,6 | BBB · 1,30 · 10,7/0/190,2 | BBB · 1,02 | BBB · 1,02 |
| MOOR consumer | mittel | B+ · 1,21 | B+ · 1,20 | BB- · 1,19 | B+ · 1,19 |
| SAND logistics | hoch | Insolvenz (2 Auflagenbrüche) | Insolvenz (2) | Insolvenz (2) | Insolvenz (2) |
| TANN energy | mittel | BBB- · 1,30 | BBB- · 1,30 | BBB- · 1,34 | BBB- · 1,36 |
| ULME pharma | niedrig | BB+ · 1,27 | BBB- · 1,28 | BB+ · 1,20 | BBB- · 1,21 |
| WEID materials | hoch | Insolvenz (2) | Insolvenz (2) | Insolvenz (2) | Insolvenz (2) |
| ERLE health | niedrig | BBB+ · 1,19 | BBB+ · 1,19 | BBB+ · 1,17 | BBB+ · 1,16 |

- Notenverteilung: höchstens eine Stufe Unterschied (KIES, ULME, MOOR), Insolvenzen und Auflagenbrüche gleich (SAND, WEID
  mit Verschuldung „hoch“ an denselben Tagen), Gründerwert je Einlage ±0,02. Keine Befunde der Invarianten, keine Fehler
  in Haken, Kasse nie negativ. Sachanlagen im Mittel 106 % des EK (Stufe 1: das „unsichtbare“ Vermögen), Hauptbuch
  Ø 23 KB je Firma.
- `scripts/firmsim.mjs --years 1 --seeds 4 --per 2` (6 Strategien, je 8 Firmen), Median der Gründerrendite Stufe 1 /
  Stufe 2: Vorsichtig −7,2 / −1,0 %, Gierig +22,7 / +10,4 %, Anleihe + Pleite +18,3 / +7,9 %, Pump −3,4 / +25,0 %,
  Holding +18,3 / +8,6 %, Ehrlich verkaufen +9,2 / +31,6 %; keine Pleite; Note je Strategie gleich (Gierig 11,9 / 12,0
  Punkte). Gläubigerrendite −2,4 / −2,1 %. Auf Stufe 2 liegt keine Strategie über „Ehrlich verkaufen“; die Unterschiede
  zwischen den Stufen liegen in der Streuung (der Markt läuft nach den ersten abweichenden Kursen auseinander, WIBO-10
  +10,7 / +14,8 %). Ein Lauf mit allen 30 Strategien (2 Seeds, je 1 Firma) zeigte ebenfalls kein systematisches Muster
  (Mittel +6,8 / +12,5 %, Streuung der Differenz je Strategie 23 Prozentpunkte).
- Tagestakt accsim mit 8 Firmen bei paralleler Last 730–770 ms je Tag in beiden Stufen (kein messbarer Unterschied).

### Offene Punkte für E3

1. Gewinn und Verlust kommen weiter aus dem alten Quartalsgewinn (`q.eps`); das Hauptbuch verteilt ihn nur auf Konten.
   AfA der neuen Anlagen, Zinsen der echten Kredite und Kupons gehören in E3 in die Plan-GuV (Konsens aus Plan-GuV).
2. Die Treasury bildet den alten Schuldenpfad nach (`pathNd`). Mit echter GuV kann sie frei werden (Mindestkasse,
   Kreditlinie, Laufzeitkredit nach Verschuldungsziel), dann die Überleitung `bs.br` über einige Quartale abschmelzen.
3. Erweiterungsinvestitionen aus der Pfad-Nachbildung sind groß (Beispiel Industrie mit 60.000 € Einlage: 79 Mio. € oder rund 63 % des EK nach zwei Quartalen); in E4/E5 an
   Kapazität und Wachstum koppeln, sonst bleibt Kapital ohne Wirkung gebunden.
4. `book()` der Capex-Posten (Standorte, Lager, Fuhrpark, Projekte) wirkt noch als Aufwand auf den Konsens; in E3 nur
   noch über AfA.
5. Spielerbanken: eigene Bilanz bleibt im alten Modell (Zinsüberschuss, Eigenkapitalquote).
6. Abschalten auf Stufe < 2 springt um die NFP-Brücke; für den Betrieb nur als Notbremse.

## 15. Umsetzung E3 – GuV aus dem Hauptbuch, Konsens aus der Plan-GuV

Ab `firmAcc ≥ 3` (Vorgabe im Betrieb jetzt 3, in Tests 0; `scripts/cryptovol.mjs` `LIVE_DEFAULTS.firmAcc = 3`, Soak und
Prüf-Simulation mit 3) kommt die berichtete GuV aus dem Hauptbuch, und der Konsens ist das Planergebnis der Plan-GuV
(`acc.plan`, `R.planGuv`). Markierung je Firma: `acc.p3`. Computerfirmen und Spielerbanken bleiben unverändert;
Computerfirmen sind bitgleich Stufe 0 gegen 3 (Test).

### Konsens = Plan-GuV (Absorber)

- Ziel: Planergebnis = Konsens/(1+gbias) × Aktien, nach jedem Abgleich bis auf Rundung (`checkFirm`: |Lücke| ≤ 1e-6 des
  Planergebnisses, d ≥ 0,2). Der Abgleich `ACC.sync3` läuft täglich für alle aktiven Firmen am Ende von `firm.newDay`
  (`ACC.daily3`, nach allen Tagesläufen, damit spätere Konsensänderungen desselben Tages mitkommen) und nach jedem Abschluss.
- Reihenfolge im Abgleich:
  1. Treiber angleichen: Plan-AfA und Planzinsen werden auf die echten Werte gesetzt (`afaPlan`, `zinsPlan`: Bank,
     Kreditlinie, Investitionskredite, Anleihen zum Schuldzins). Was nicht aus einer Entscheidung stammt, gleicht die
     Grundmenge Q aus (`R.shiftCapacity`): Ersatzinvestitionen, Treasury, Hebel und Abschmelzen „verdienen ihre Kosten“
     und bewegen den Konsens nicht.
  2. Entscheidungen des Vorstands (Hebelstufen über `firminfo.track` → `onLevel` → `p3.lv`) gehen in die übrigen Kosten
     (`KAL`, Übergangsposten bis E4a).
  3. Die verbleibende Lücke zum Konsens ist äußere Erwartung (Nachfrage, Branche, Zufall des Konsensmodells) und geht in
     die Nachfrage d (`R.solveD`, das Grundergebnis ist linear in d). Unter d = 0,2 nimmt `KAL` den Rest.
- Die einzigen neuen Konsenswirkungen sind Ereignisse aus Entscheidungen (`planEvent`, die letzten acht in `p3.ev`):
  - Capex der Steuerung über `asCapex` (Standorte, eigene Lager, Fuhrpark, Langzeitprojekte) senkt den Konsens um
    ΔAfA (bei Kredit `FK_INV` zusätzlich Schuldzins × Betrag/4) × (1 − 25 %)/Aktien × (1 + gbias).
  - Abgang (Standort schließen) hebt ihn um die entfallende AfA.
  - `book()` wirkt auf Stufe 3 nicht mehr mit dem Faktor ×(1 + Betrag/Wert) auf den Konsens (offener Punkt 4 aus E2).
    Einmalposten der Steuerung buchen bei notierten Firmen mit `valNfp = ±Betrag`: Sie wirken einmal 1:1 über die
    NFP-Brücke auf den Wert, in der berichteten GuV als Einmaleffekt (mit Steuer), nicht auf den Konsens.
  - Kupons wie in E2: der Aufschlag über dem Schuldzins wirkt über die NFP-Brücke.

### Abschluss (`close3`)

- Zahlt Steuer und Dividende des Vorquartals; Zinsen und echte AfA werden gebucht. Laufende Posten, die im Quartal schon
  gebucht wurden (z. B. Kupons), zählen zum bereinigten Ergebnis, Einmalposten (`einmal`) zu den Einmaleffekten.
- Die operative Zusammensetzung (Umsatz, Material, Personal, Energie, Fracht, Werbung, übrige Kosten) kommt aus dem
  gespeicherten Plan; die Marktabweichung wird als Mengenabweichung gebucht, so dass das bereinigte Ergebnis genau
  `q.eps` × Aktien ist. `q.eps` bleibt das bereinigte Ergebnis (Konsens, Überraschung, Bewertung); neu ist `q.ni`
  (berichtetes Ergebnis nach Einmaleffekten und Steuern mit Verlustvortrag) und `q.epsRep` je Aktie, dazu `rep.adj`,
  `rep.once`, `rep.dev`, `rep.plan`. Splits, Kapitalmaßnahmen und Sanierung skalieren `epsRep` und `ni` mit.
- `q.revenue` bleibt bewusst der alte Umsatz: Wachstumsstufen und Schwellen des Börsengangs hängen daran.
- Ersatzinvestitionen = AfA × (1 + g/4), 24 Quartale; Umlaufvermögen aus Tagen wie in E2.

### Treasury frei, Überleitung abgeschmolzen (offener Punkt 2 aus E2)

- `treasury3` ersetzt die Nachbildung des alten Schuldenpfads: Liegen die Nettoschulden (mit Überleitung, ohne
  Umlaufänderung) unter `levT × EBITDA`, geht die Firma halbwegs zum Ziel (Investition über `steer`); sonst laufen nur
  die echten Zahlungen und die Kassenhaltung (Kasse über der Mindestkasse tilgt Kreditlinie, dann Bankkredit).
- `phaseBr` schmilzt `bs.br` über `BR_Q = 4` Quartale ab (Schritt 1/(4 − n + 1)): `br.debt` wird als Bankkredit bzw.
  Tilgung ins Hauptbuch übernommen, `br.cash` als Erweiterungsinvestition bzw. Anlagenverkauf (höchstens 25 % der
  Sachanlagen je Schritt). `br` sinkt genau um das Verwirklichte, `effNd`/`effDebt`/`effCash` bleiben stetig, die Note
  springt nicht. Nach 8 Schritten wird ein Rest gestrichen (Admin-Nachricht, `p3.brDrop`).

### Umstellung ohne Sprung

- `activate3` (beim Übergang auf Stufe ≥ 3 mit Hauptbuch) kalibriert den Plan mit echter AfA und echten Zinsen, löst d
  und prüft Wert (±1e-6), Konsens, Buchwert und Notenpunktzahl. Weicht etwas ab, bleibt die Firma auf Stufe 2
  (`acc.e3fail`, Admin-Nachricht). `deactivate3` (Stufe < 3) entfernt `p3` und ist sprungfrei; Stufe 2 übernimmt.
- Soak: `invchecks` verlangt ab Stufe 3 `p3` oder die dokumentierte Ausnahme `e3fail`.

### Anzeige

Reiter „Geld“: neue Karte „Gewinn- und Verlustrechnung“ vor der Bilanz, alle Beträge in €, Spalten Plan (laufendes
Quartal), letztes Quartal, Vorquartal; Zeilen Umsatz bis Quartalsergebnis, darunter Einmaleffekte, bereinigtes Ergebnis
und Gewinn je Aktie (bereinigt/berichtet); aufklappbar die Entscheidungen im Plan und der Stand der Überleitung. Auf dem
Telefon bleibt die Tabelle eine Tabelle (eigene Klasse `fg-t`, kein Querscrollen). Bilder:
`/home/user/wibosim-bilder/guv/` (vor/nach, Desktop und Telefon).

### Tests

`firmacc3.test.js`: Umstellung 2 → 3 ohne Sprung, Plan = Konsens täglich, Schritt des Abschmelzens stetig, Überleitung
nach 6 Quartalen ohne Rest weg, `q.ni` = berichtetes Ergebnis und bereinigtes = `q.eps` × Aktien, Rückweg 3 → 2 ohne
Sprung; Computerfirmen bitgleich Stufe 0 gegen 3; Standort eröffnen senkt den Konsens genau um die AfA-Wirkung,
Einmalaufwand lässt den Konsens stehen und wirkt über die NFP-Brücke, Ertrag umgekehrt, Schließen hebt den Konsens;
Rückfall mit `e3fail` und Admin-Nachricht; Absorber (äußere Änderung → d, Entscheidung → KAL, Hebel → Q).

### Messung E3

`scripts/accsim.mjs --quartale 12` (8 Firmen, Lieferkette Stufe 2, 2 notiert; Note · Gründerwert je Einlage nach
Quartal 12), Stufe 2 gegen Stufe 3, mit Entscheidungen der Simulation (neu: `--auto 1` ohne Entscheidungen,
`--von S --wechsel Q` stellt nach Quartal Q von Stufe S um):

| Firma | Verschuldung | Seed 7: Stufe 2 | Seed 7: Stufe 3 | Seed 11: Stufe 2 | Seed 11: Stufe 3 | Seed 7: 1 → 3 nach Q3 |
|---|---|---|---|---|---|---|
| KIES industry | niedrig | BBB- · 1,06 | BBB- · 1,06 | BBB- · 1,14 | BBB- · 1,14 | BBB- · 1,07 |
| LIND tech | schuldenfrei | BBB · 1,30 | BBB · 1,30 | BBB · 1,02 | BBB · 1,02 | BBB · 1,30 |
| MOOR consumer | mittel | B+ · 1,20 | BB- · 1,20 | B+ · 1,19 | BB- · 1,23 | B+ · 1,19 |
| SAND logistics | hoch | Insolvenz (2) | Insolvenz (2) | Insolvenz (2) | Insolvenz (2) | Insolvenz (2) |
| TANN energy | mittel | BBB- · 1,30 | BBB- · 1,29 | BBB- · 1,36 | BBB- · 1,35 | BBB- · 1,27 |
| ULME pharma | niedrig | BBB- · 1,28 | BBB- · 1,30 | BBB- · 1,21 | BBB- · 1,23 | BBB- · 1,25 |
| WEID materials | hoch | Insolvenz (2) | Insolvenz (2) | Insolvenz (2) | Insolvenz (2) | Insolvenz (2) |
| ERLE health | niedrig | BBB+ · 1,19 | BBB+ · 1,20 | BBB+ · 1,16 | BBB+ · 1,17 | BBB+ · 1,21 |

- Noten höchstens eine Stufe Unterschied, Insolvenzen an denselben Tagen, Gründerwert je Einlage ±0,04 (ohne
  Entscheidungen ±0,02). Summe des bereinigten Ergebnisses über 12 Quartale je Firma −12 % bis +17 %, Konsens am Ende
  bis ±36 %: Der Zufallspfad läuft nach den ersten abweichenden Noten, Ausschüttungen und Zinsen auseinander, ohne
  Richtung (Mittel der Abweichungen nahe null, Vorzeichen wechseln zwischen den Seeds).
- Umstellung von Stufe 1 (mit Überleitung) nach Quartal 3: Überleitung bei allen Firmen in 4–7 Schritten abgeschmolzen
  (über 4 nur, wenn die Grenze von 25 % der Sachanlagen griff), kein Rest gestrichen, keine Notensprünge.
- Berichtetes Ergebnis 3–12 % unter dem bereinigten (Stufe 3 von Beginn an): wiederkehrende `book()`-Posten der Simulation (Ausland,
  Personal, Partner, Energie, Tarif, Projekte) sind jetzt Einmaleffekte (offener Punkt 1).
- Keine Befunde der Invarianten, keine Fehler in Haken, Plan = Konsens an jedem Tag. Hauptbuch Ø 26 KB je Firma
  (Stufe 2: 23 KB), Tagestakt ohne Last 191 gegen 182 ms.
- `scripts/firmsim.mjs --years 1 --per 2`, Median der Gründerrendite Stufe 2 / Stufe 3:

| Strategie | 4 Seeds, 6 Strategien | 8 Seeds, 4 Strategien |
|---|---|---|
| Vorsichtig | +5,1 / −21,1 % | +6,0 / +1,4 % |
| Gierig (Wachstum, Schulden) | +17,1 / −8,9 % | – |
| Anleihe + Pleite | −0,5 / −10,6 % | – |
| Pump (optimistisch + verkaufen) | +7,7 / −14,7 % | −1,2 / +2,4 % |
| Holding (Töchter, Budgetanteil) | +3,1 / +22,6 % | +8,5 / +11,4 % |
| Ehrlich verkaufen (Vergleich) | −3,2 / +12,9 % | +0,3 / +8,0 % |

  Keine Pleite, Gläubigerrendite −2,5 / −2,0 %. Die Streuung zwischen den Läufen ist groß (dieselbe Stufe 2 ergab in E2
  für „Ehrlich verkaufen“ +31,6 %, hier −3,2 % und +0,3 %). Auf Stufe 3 liegen Vorsichtig, Gierig, Anleihe + Pleite und
  Pump unter „Ehrlich verkaufen“. Holding liegt auf beiden Stufen darüber (Stufe 2 +8,2, Stufe 3 +3,4 Prozentpunkte im
  Lauf mit 8 Seeds): Die Erträge der Töchter (`firmsubs.quarter`, `SUB.payMean`) sind schon vor E3 zu großzügig. Auf
  Stufe 3 kostet der Budgetanteil den Wert 1 : 1 über die NFP-Brücke statt über den Konsensfaktor; der Vorsprung wird
  dadurch kleiner, nicht größer (offener Punkt 8).

### Offene Punkte für E4a

1. Wiederkehrende `book()`-Posten (Ausland, Partner, Personal, Tarif, Energie) sind auf Stufe 3 Einmaleffekte und senken
   nur das berichtete Ergebnis. Sie gehören als laufende Kosten in die Plan-GuV (eigene Konten statt `KAL`).
2. Tageszahlen sind noch nicht echt: Umsatz und Kosten werden im Abschluss aus dem Plan zusammengesetzt, die
   Marktabweichung ist ein Mengenposten. E4a: Tagesbuchung von Umsatz und Material.
3. `q.revenue` ist weiter der alte Umsatz (Wachstumsstufen, Börsengang); umstellen, sobald der Umsatz aus Tageszahlen kommt.
4. `KAL` (übrige Kosten) nimmt Entscheidungen und den Rest unter d = 0,2 auf und kann negativ werden; mit den
   Hebeln als eigene Kostenarten in E4a auflösen.
5. Die Konsenswirkung eines Capex hängt nur an der AfA (Nutzungsdauer der Anlagenart); Investitionen mit langer
   Nutzungsdauer wirken schwach. Kopplung an Kapazität und Wachstum (E4/E5).
6. Spielerbanken bleiben im alten Modell.
7. Erweiterungsinvestitionen aus Treasury und Abschmelzen sind groß und erhöhen die Kapazität nur über den Ausgleich in Q.
8. Holding (Budgetanteil in Töchter) liegt in firmsim auf Stufe 2 und 3 über „Ehrlich verkaufen“; Ertrag der Töchter
   kalibrieren (unabhängig von der Buchhaltung).

## 16. Umsetzung E4a – Umsatz und Kosten als Euro-Treiber, täglich gebucht

Einstellung `firmAcc` 4 (Betrieb ab jetzt Stufe 4; Tests 0, `soak-run` und `cryptovol` 4). Firmen auf Stufe 3 ohne
Rückfall werden beim nächsten `ensureAll` umgestellt (`firmacc.activate4`); `firmAcc` < 4 nimmt die Tagesbuchungen des
laufenden Quartals zurück (`deactivate4`), die Firma läuft auf Stufe 3 weiter. Computerfirmen und Spielerbanken bleiben
unberührt.

### Treiber in Euro (`accrules.restructure4`, rein)

Der Umbau beim Umstellen hält das Plan-Ergebnis auf den Cent (Test):

1. **Personal folgt dem Absatz:** Die Lohnsumme der Eröffnung wird Lohn je Einheit der Linien (`kpers`); Beschäftigte
   werden aus dem Lohn je Einheit zurückgerechnet (Anzeige). Lohnrunden und Tarif (`personal`, `tarif`) skalieren den
   Lohn je Einheit.
2. **Führungskräfte** (Gehälter der Schlüsselpersonen, `pf.keys`) als eigener Personalposten `staff.keys`.
3. **Produkte als Linien:** Absatz × Stückpreis aus der Stückrechnung der Lieferkette (`p.V`, `p.u.P`, Deckungsbeitrag
   `p.DB`); variable Kosten je Einheit im Verhältnis der Grundlinie auf Material, Energie, Fracht und Lohn verteilt. Die
   Linien werden aus der Menge des Stammgeschäfts herausgelöst (höchstens 60 % seines Deckungsbeitrags, sonst mit Faktor
   `p4.prodK`) und an jedem Tag aus der Stückrechnung neu gesetzt (`setProdLines`).
4. **Kostenarten der Hebel** (`drv.lev`, € je Quartal vor Steuern, Konto über `levAcc`): Forschung (Hebel Investieren,
   FUE), Ausrichtung (Wachstum MKT, Sparprogramm als negative SBA), Umbau nach Strategiewechsel bis zum nächsten Bericht
   (SBA), Werbung (MKT), Standorte (STO), Führungskräfte (PERS) und je Ursache der Gewinnbrücke ihr Aufwandskonto.
   Startwerte aus den Anteilen am Gewinnniveau wie in den Tageszahlen (Anteil c kostet c/(1 − c) des Gewinns).
5. **„Übrige Betriebskosten“ (KAL) aufgelöst:** Der Rest wird Verwaltung (SBA), negative übrige Kosten gehen in die Menge.
   KAL bleibt nur als **Leerkosten**: Rest, wenn die Nachfrage unter d = 0,2 fiele (in allen Messläufen 0).
6. Fixkosten in Euro mit **Kostenindex** `drv.idx`: je Abschluss steigen Verwaltung, Standorte, Werbung, Forschung, die
   Kostenarten der Hebel und die Führungskräfte mit der Inflation (`costIdxStep`, 1/4 der Jahresrate, begrenzt −2 … 15 %).

### Abgleich (`sync4`, täglich und nach dem Abschluss)

Abschreibungen und Zinsen wie Stufe 3 (Kapazität). Entscheidungen über das Gewinnniveau (`firminfo.track` →
`onLevel`) landen nicht mehr in KAL, sondern in ihrer Kostenart (`p4.lv` je Schlüssel): Werbung und Standorte
(`syncRun` über `withLev`), Lohn je Einheit (`personal`, `tarif`), Energie je Einheit, Führung, Marke und Projekte und
die übrigen Ursachen mit Mengenwirkung (`LEV_TO_Q`) in die Menge, Produkte in die Produktlinien (was die neue
Stückrechnung nicht erklärt, gleicht die Menge aus), sonst als Kostenart nach `COST_ACCOUNT`. Vorstandsbeschlüsse, die
den Konsens direkt ändern (Investieren, Ausrichtung, Umbaukosten, Streik, Expansion; Rücknahme der Umbaukosten im
Bericht), meldet `firm.js` über `onBoard`. Eine Kostenart ohne Einsparkonto fällt nicht unter 0, der Rest geht in die
Menge. Der Rest der Konsensänderung (Markt) bleibt Nachfrage d (`solveD`). Danach Plan-Ergebnis = Konsens (Invariante).

### Tagesbuchung (`daily4`) und Abschluss (`close4`)

- Jeder Handelstag bucht 1/Tage des Quartals der Plan-GuV: Umsatz je Linie (`ERL.base`, `ERL.p_<Produkt>`) an
  **Forderungen des laufenden Quartals** (`UV_ABR`), Kosten je Konto an **Verbindlichkeiten des laufenden Quartals**
  (`VB_ABR`), Buchungsart `op`, Ursache `markt`, ohne Kasse und ohne Eintrag in der Liste der letzten Buchungen.
- **Bilanz der Aktie** (`mirror`): Eigenkapital = Hauptbuch − offenes Tagesergebnis (`clearNet`). Das noch nicht
  abgeschlossene Quartal wirkt so weder auf den Buchwert-Anker der Bewertung noch auf die Note – Wert- und Notenpfad
  sind die der Stufe 3. `check`/`checkFirm` vergleichen entsprechend; offene Tagesbuchungen ohne Stufe 4 sind ein Befund.
- Abschluss: Steuern und Dividende des Vorquartals, die Tage vor der Umstellung anteilig (`p4.part`), Abrechnung der
  Forderungen und Verbindlichkeiten über die Kasse (Zahlungen wie Stufe 3), echte Abschreibungen und Zinsen, dann das
  **Markt-Residuum** (Überraschung, Planänderungen im Quartal) als Mengenabweichung im Stammgeschäft zu dessen
  Stückwerten (höchstens −80 % seines Quartalsumsatzes, Rest Leerkosten). Das bereinigte Ergebnis trifft wie auf Stufe 3
  genau `q.eps × Aktien`; berichtet wird `q.ni`. Bericht mit `rep.erl` (Umsatz je Linie), `rep.abw`, `rep.dev`, `rep.s4`.

### Laufende Posten als Kostenarten (offener Punkt 1)

Wiederkehrende Buchungen der Steuerung laufen über `firmops.bookRun` (`firmacc.asRun`): Abweichungsrechnung Einkauf
(MAT), Logistik (LOG; Zahlungsziel MAT), Vertrieb (MKT bzw. Erlöse), Fluktuation (`tarif`, PERS), laufende Kosten der
Langzeitprojekte (FUE), Lieferverträge (MAT bzw. `ERL.b2b`), Zinsaufschlag der Bank (FIN_A), Wechselkurse (FIN_E/FIN_A)
und Energie. Auf Stufe 4 sind sie Buchungsart `abw` („laufende Abweichung vom Plan“) in ihrer Kostenart statt
Einmalposten in SBA. Sie wirken wie auf Stufe 3 über die Wertbrücke (notierte Firmen 1 : 1), zählen nicht zum
bereinigten Ergebnis (auch `close3` behandelt `abw` wie `einmal`) und ändern den Plan nicht. Entscheidung: Würde der
Plan sie vorwegnehmen, wären sie im Konsens doppelt (Konsens = Gewinnerwartung ohne Abweichungen); ihr Erwartungswert
ist bei den Abweichungsrechnungen 0.

**Energie zum Tagespreis:** Mehr- oder Minderkosten (`energyOutlook`) und Dollarwirkung werden auf Stufe 4 täglich
gebucht (1/Tage des Quartals); `quarterEnergy` bucht dann nichts mehr und zeigt nur die Summe des Quartals
(`pf.energyQ.daily`).

**Deckel entfällt:** `firmScBuyCapE` (±0,5 Quartalsgewinne je Bereich) begrenzt die Abweichungsrechnung von Einkauf,
Logistik und Vertrieb nur noch bis Stufe 3 (`firmops.scCap`); auf Stufe 4 sind die Abweichungen echte Kosten in Euro.

### Umsatz der Berichte (offener Punkt 3)

Gemessen, nicht umgestellt: Die Erlöse des Hauptbuchs stehen als `q.revLed` am Quartal. Sie liegen im ersten Quartal
bei 0,86–1,05 des bisherigen Umsatzes und nach acht Quartalen bei 1,1–1,6 (accsim Seed 7, Tabelle unten): Die Nachfrage
d trägt jeden Gewinnzuwachs gegen feste Kosten, und Erweiterungen erhöhen über die Kapazität die Menge, während der
alte Umsatz Gewinn/Marge bleibt. Mit diesen Erlösen erreichten Firmen die Stufen „Mittelstand“/„Konzern“ (12/30 Mio. €
Jahresumsatz) und die Umsatzschwelle des Börsengangs deutlich früher. Der Schalter `firmAccRevLedger` (Vorgabe aus)
stellt `q.revenue` auf die Erlöse um (alter Wert in `q.revOld`); vorher sind die Schwellen neu zu kalibrieren (E4b).
Die Tageszahlen nehmen auf Stufe 4 trotzdem die Erlöse des Hauptbuchs: Der Abschluss gleicht die Tage auf `rep.guv.ERL`
ab, nicht auf den gerundeten Umsatz des Berichts.

### Umstellung ohne Sprung

`activate4`: `sync3`, Umbau, `solveD`; Sprungprüfung wie Stufe 3 (innerer Wert ±1e-6, Konsens gleich, Buchwert je
Aktie, stetige Note) und Plan-Ergebnis = Konsens; offene Tagesbuchungen oder ein Umbau, der das Ergebnis verfehlt,
verhindern die Umstellung. Sonst bleibt die Firma auf Stufe 3 (`acc.e4fail`) mit Meldung „Buchhaltung Stufe 4: … bleibt
auf Stufe 3 (…)“; Erfolg meldet Linien und Quartalsumsatz. `invchecks` verlangt ab Stufe 4 `p4` oder `e4fail`.

### Anzeige

- Reiter Geld, **GuV**: Spalten Plan, „Gebucht“ (Tage bis heute, nur bis EBITDA – Abschreibungen, Zinsen und Steuern
  kommen mit dem Bericht) und letztes Quartal; Zeile „davon laufende Abweichungen vom Plan“; KAL heißt
  „Leerkosten (Auslastung unter Plan)“, SBA „Verwaltung und sonstige Aufwendungen“; „Umsatz nach Linien“ (gebucht, Plan,
  Vorquartal).
- Neue Karte **Euro-Treiber**: je Linie Menge × Stückpreis, Kosten je Einheit (Material, Energie, Fracht, Lohn),
  Deckungsbeitrag; Material nach Stückliste; Personal; Fixkosten je Quartal (Führungskräfte, Kostenarten der Hebel,
  Verwaltung, Leerkosten); Energie zum Tagespreis; Nachfrage und Kostenindex.
- **Tageszahlen**: Umsatz und operatives Ergebnis des Tages aus der Tagesbuchung (`firmdaily.fromLedger`), Umsatz nach
  Linien, Kosten nach Kostenart (Material, Personal, Energie, Fracht, Forschung, Werbung, Standorte, Verwaltung,
  Leerkosten, Abschreibungen, Zinsen, Steuern; Summe = Umsatz − operatives Ergebnis), Energie in der Hochrechnung nur
  für die restlichen Tage. „Wo gegensteuern?“ mit „Zum Hebel“ unverändert (Energiehinweis nennt die tägliche Buchung).
- Bilder vorher (main, Stufe 3) und nachher: `wibosim-bilder/e4a/` (Desktop 1280 px und iPhone 13, Faktor 2; am Handy
  einzelne Karten und Abschnitte; kein Querscrollen).

### Tests

`firmacc4.test.js`: Umbau rein (Ergebnis gleich, Produktlinie, Lohn je Einheit, Hebel); Umschalten 3 → 4 mitten im
Quartal ohne Sprung, Anteil der Tage vor der Umstellung, Tagesbuchung an Forderungen/Verbindlichkeiten, Tageszahlen aus
dem Hauptbuch (Summen exakt), vier Quartale mit Invarianten an jedem Tag (Plan = Konsens, Eigenkapital der Aktie ohne
offenes Tagesergebnis), Abschlüsse rechnen ab, bereinigt = `q.eps × Aktien`, Summe der Tage = Erlöse, Ansicht,
Rückweg 4 → 3 ohne Sprung; Computerfirmen bitgleich (Stufe 0 gegen 4); Werbung und Forschung als Kostenart, laufender
Posten als `abw` im Material (Konsens gleich, Wertbrücke −Betrag), Deckel entfällt, Schalter `firmAccRevLedger`;
Rückfall mit Meldung.

### Messung E4a

**accsim** (`node scripts/accsim.mjs --quarters 8 --seed 7 --sc 4 --acc 3` bzw. `--acc 4`; 8 Firmen, 8 Quartale à 8
Tage, 2 notiert): Stufe 3 und 4 haben dieselben Noten, Insolvenzen (SAND, WEID) und Gründerwerte (KIES 1,06, LIND 1,33,
MOOR 1,18, TANN 1,21, ULME 1,14, ERLE 1,12 – Wert- und Notenpfad unverändert), 0 Fehler in Haken, 0 Befunde der
Invarianten, Tagestakt 251 / 244 ms. Stufe 4:

| Firma | Linien | Nachfrage d | Plan-Umsatz (Mio. €/Q) | Umsatz Hauptbuch / alt (Q1 … Q8) | größte Mengenabw. | laufende Abw. (Mio. €) |
|-------|-------:|------------:|-----------------------:|----------------------------------|------------------:|-----------------------:|
| KIES  | 1 | 1,50 | 32,7 | 0,93 … 1,56 | 9 % | −0,2 |
| LIND  | 2 | 1,46 | 19,5 | 1,05 … 1,63 | 16 % | −0,1 |
| MOOR  | 1 | 1,31 | 77,7 | 0,86 … 1,28 | 3 % | −1,0 |
| SAND  | 2 | 1,15 | 55,7 | insolvent   | 9 % | −1,4 |
| TANN  | 2 | 1,25 | 70,1 | 0,96 … 1,52 | 6 % | −0,0 |
| ULME  | 1 | 1,26 | 13,6 | 0,98 … 1,51 | 10 % | −0,1 |
| WEID  | 4 | 1,16 | 43,2 | insolvent   | 9 % | −1,2 |
| ERLE  | 2 | 1,08 | 24,3 | 0,97 … 1,44 | 8 % | −0,1 |

Alle Firmen auf Stufe 4 (kein Rückfall), Leerkosten 0.

**firmsim** (`node scripts/firmsim.mjs --years 1 --per 2 --seeds 8 --seed0 1` und `--seed0 9`, je `--set
'{"firmAcc":3}'` bzw. 4; 16 Seeds, je Strategie 32 Firmen, keine Pleite). Rendite des Gründers, Median (Quartile):

| Strategie | Stufe 3 | Stufe 4 |
|-----------|--------:|--------:|
| Vorsichtig | +3,2 % (−8,7 / +17,4) | −8,2 % (−15,8 / +8,9) |
| Gierig | +19,4 % (+1,3 / +49,0) | +17,4 % (+4,3 / +37,5) |
| Anleihe+Pleite | −2,3 % (−7,7 / +19,5) | +7,2 % (−10,8 / +34,2) |
| Pump | +4,9 % (−16,6 / +24,8) | +1,9 % (−11,5 / +39,8) |
| Holding | +11,2 % (−7,7 / +28,0) | −1,5 % (−16,9 / +11,5) |
| Ehrlich verkaufen | +0,8 % (−17,7 / +15,9) | +1,5 % (−14,9 / +18,1) |

Lesart: Die Streuung je Seed (Quartilsabstand 25–45 Punkte) ist größer als jeder Unterschied zwischen den Stufen. Der
gepaarte Abstand „Anleihe+Pleite minus Ehrlich“ je Seed ist auf beiden Stufen gleich (Median +6,3 / +6,4 Punkte,
9 bzw. 10 von 16 Seeds positiv); in einem Jahr fällt keine Anleihe aus – Stufe 4 schafft keinen neuen Vorteil. Der
Vorsprung von „Gierig“ besteht schon auf Stufe 3 (E3-Messung) und ist auf Stufe 4 kleiner.

**Holding (offener Punkt 8):** Auf Stufe 4 liegt Holding im Median unter „Ehrlich verkaufen“ (−1,5 gegen +1,5 %,
Mittel 2,0 gegen 1,9 %). Die Holding-Strategie kauft in Ein-Jahres-Läufen keine einzige Tochter (`subsN` 0 in allen 64
Firmen beider Stufen); ihr Vorsprung auf Stufe 3 kommt nicht aus den Töchtern. `firmsubs.quarter` und `SUB.payMean`
bleiben daher unverändert – eine Kalibrierung ohne messbare Wirkung wäre geraten. Für E4b: mehrjährige Läufe, in denen
Töchter tatsächlich gekauft werden.

### Offene Punkte für E4b

1. **Umsatz der Berichte:** `firmAccRevLedger` einschalten, sobald die Firmenstufen (12/30 Mio. € Jahresumsatz), die
   Umsatzschwelle des Börsengangs und die Umsatzkennzahlen (Kurs-Umsatz, Leistungsprämien) auf die Erlöse des
   Hauptbuchs kalibriert sind; dazu das Wachstum der Erlöse über d begrenzen (Preis statt Menge, siehe 2).
2. **Nachfrage d als Absorber:** d trägt jede Gewinnänderung des Marktes über die Menge (d bis 1,5 nach acht
   Quartalen). Besser aufteilen in Preis- und Mengenwirkung (Preisindex der Branche) und Kapazitätsgrenze (Leerkosten
   und Überstunden statt unbegrenzter Menge).
3. **Holding und Töchter** (offener Punkt 8 aus E3): mit mehrjährigen Läufen kalibrieren (`firmsubs.quarter`,
   `SUB.payMean`), Töchter als eigene Linie oder Beteiligungsergebnis.
4. **Investitionen:** Erweiterungen erhöhen die Kapazität und damit die Menge sofort; Anlaufkurve und
   Auslastung pro Linie.
5. **Produkte:** Linien tragen oft nur einen kleinen Teil des Umsatzes; Absatz der Produkte aus Marktanteil und Preis
   statt aus der Stückrechnung der Lieferkette.
6. **Kostenindex gegen Preise:** Fixkosten steigen mit der Inflation, Stückpreise nicht – Preisanpassung der Linien
   (Hebel Preis) und Weitergabe an Kunden.
7. Spielerbanken weiter außerhalb (eigenes Buch); Computerfirmen unberührt.
8. Gierig führt auf beiden Stufen (vor E4a vorhanden); mit dem Umsatz aus dem Hauptbuch erneut messen.

## 17. Umsetzung E4b – Vorräte aus Bewegungen, Preis und Menge, Segmente

Schalter `firmAcc4b` (Vorgabe an, in Tests aus) wirkt nur zusammen mit `firmAcc ≥ 4`. Kennzeichen je Firma ist
`acc.p4.b`; ohne Schalter oder auf Stufe < 4 verhält sich alles wie E4a. Computerfirmen bleiben unberührt (Test:
bitgleich gegen Stufe 0).

### Vorräte aus Einkauf und Verbrauch (`postPlan4b`)

Auf Stufe 4 standen die Vorräte als Zielwert aus dem Umlaufmodell in der Bilanz (Abgleich in `wcSync`). Auf Stufe 4b
bucht jeder Handelstag:

- **Verbrauch:** Material des Tages (Linien × Stückliste) gegen `UV_VOR` statt gegen die Verbindlichkeit des Tages.
- **Einkauf:** `max(0, Verbrauch + (Ziel − Bestand) / INV_TAU)` mit `INV_TAU = 10` Handelstagen – Zugang an `UV_VOR`
  gegen die Verbindlichkeit des Quartals (`VB_ABR`), die der Abschluss über die Kasse abrechnet.
- **Ziel:** Vorräte aus dem Umlaufmodell (`wcSync` setzt `p4.b.invT`, statt `UV_VOR` direkt nachzuziehen) plus
  Veränderung des Sicherheitsbestands im Einkauf (Tage × Bedarf, Lieferkette Stufe ≥ 1); bei Umlauf „Tage“ der
  Tagesbestand des Umlaufmodells.
- Die Bestandsveränderung des laufenden Quartals (`p4.b.mv`) zählt wie das offene Tagesergebnis zu `clearNet`: Das
  Eigenkapital der Aktie, der innere Wert und die Note sehen den Lageraufbau nicht doppelt. Der Abschluss setzt `mv`
  auf 0, nachdem die Verbindlichkeit über die Kasse abgerechnet ist.
- Logistik und Vertrieb laufen weiter über die Kostenarten `LOG` und Werbung/Vertrieb der Tagesbuchung; Lieferungen an
  Partner (B2B, `firmb2b.bookNow`) buchen auf Stufe 4b als laufende Posten in ihre Kostenart (`ERL.b2b`, `LOG`, `MAT`)
  statt als Einmalbetrag.

`invchecks`: ab Stufe 4 mit `firmAcc4b` verlangt jede Firma mit `p4` auch `p4.b` oder `e4bfail`; `checkFirm` prüft
Bestand ≥ −1 €, endliche Bestandsveränderung und keine negative Menge einer Segmentlinie.

### Nachfrage als Preis und Menge (offener Punkt 2, `accrules.solveDP`, `revertD`)

Der Absorber teilt die Lücke zwischen Plan-GuV und Konsens: `PQ_SHARE = 0,5` über die Menge d, der Rest über den
Stückpreis der Grundlinie. Die Menge steigt nicht über die Auslastungsgrenze `D_CAP = 1,2`, der Preis bleibt im Band
`P_BAND = [0,6; 1,5] ×` Bezugspreis `Pref` (mindestens 2 % über den variablen Stückkosten); was beide nicht tragen,
nimmt wie bisher `solveD` (Menge, darunter Leerkosten). Je Abschluss wandert `D_REVERT = 25 %` von d − 1 bei gleichem
Ergebnis in den Preis: d driftet nicht mehr (accsim Seed 7 nach acht Quartalen d 1,00–1,03 statt 1,04–1,38; Seed 11
0,98–1,04 statt 1,03–1,27).

### Anlaufkurve (offener Punkt 4)

Positive Kostenänderungen aus Erweiterungen (Abschreibungen und Zinsen neuer Anlagen, die `sync4` bisher sofort als
Kapazität in die Menge legte) laufen auf Stufe 4b über `RAMP_Q = 4` Quartale je zu gleichen Teilen in die Kapazität
(`p4.b.ramp`, höchstens acht Tranchen). Bis dahin trägt der Absorber die Lücke über Preis und Menge – das Plan-Ergebnis
bleibt der Konsens, nur die Aufteilung in Menge, Preis und Kosten ist realistischer.

### Stückpreise mit dem Kostenindex (offener Punkt 6)

Zum Abschluss steigen auf Stufe 4b Stückpreise, Bezugspreis und Stückkosten aller Linien mit dem Kostenindex
(`indexUnits`), wie die Fixkosten schon auf Stufe 4: Die Inflation wird an die Kunden weitergegeben, statt die Marge
aufzuzehren und über d ausgeglichen zu werden.

### Segmente als eigene Linien (`SEG`, `segShift`, `setCarve`)

Ausland, Töchter, Zukäufe, Staatsaufträge und Großkunden ändern auf Stufe 4b nicht mehr die Menge des Stammgeschäfts,
sondern eine eigene Linie mit den Stückwerten des Stammgeschäfts (Menge folgt dem Deckungsbeitrag; fällt sie unter 0,
geht der Rest ins Stammgeschäft). Lieferungen an Partnerfirmen (`F.sc.b2b`, Volumen je Quartal) werden als Linie
„Lieferungen an Partner“ aus der Menge des Stammgeschäfts herausgelöst (kein Zusatzgeschäft, höchstens die Hälfte).
Patente senken auf Stufe 4b das Material je Einheit (wie Lohnrunden den Lohn je Einheit). Offener Punkt 5 (Absatz der
Produkte aus Marktanteil und Preis) ist nicht umgesetzt, siehe offene Punkte für E5.

### Umstellung ohne Sprung (`activate4b`, `deactivate4b`)

`activate4b`: `sync4`, Bezugspreis setzen, `p4.b` anlegen (Bestand = heutiges `UV_VOR`, Ziel = Bestand), erneut
`sync4`; Sprungprüfung wie Stufe 4 (innerer Wert, Konsens, Buchwert je Aktie, Note) und Plan-Ergebnis = Konsens. Schlägt
das fehl, wird der Stand vorher (Treiber, Plan, `p3`, `p4`) zurückgeschrieben, die Firma bleibt auf Stufe 4
(`acc.e4bfail`) mit Meldung „Buchhaltung Stufe 4b: … bleibt auf Stufe 4 (…)“; Erfolg meldet „… umgestellt – Vorräte
aus Einkauf und Verbrauch …“. `deactivate4b` (Schalter aus oder Rückweg auf Stufe ≤ 3) bucht die offene
Bestandsveränderung zurück, faltet Segmentlinien und offene Anlaufkurve in die Menge des Stammgeschäfts und löscht
`p4.b`. Umschalten mitten im Spiel (accsim `--b4wechsel 3`): alle acht Firmen umgestellt, größte Wertänderung 0 €.

### Anzeige

- Karte **Euro-Treiber** (Reiter Geld): Segmentlinien mit Namen („Großkunden“, „Ausland“ …); neuer Abschnitt
  **Vorräte** (Bestand heute, Zielbestand, eingekauft und verbraucht im Quartal, Reichweite in Tagen, aufklappbar die
  letzten Quartale) und **Preis und Menge im Stammgeschäft** (Stückpreis gegenüber Bezugspreis, Auslastung mit Grenze
  120 %, offene Anlaufkurve, Lieferungen an Partner). Ohne Stufe 4b bleibt die Zeile „Nachfrage … Kostenindex“.
- Reiter **Einkauf**: Zeile „Vorräte in der Bilanz“ (Bestand, Ziel, Reichweite, eingekauft und verbraucht im Quartal).
- Bilder vorher (main, Stufe 4) und nachher: `wibosim-bilder/e4b/` (Desktop 1280 px und 390 px, Faktor 2; einzelne
  Karten; kein Querscrollen).

### Tests

`firmacc4b.test.js`: Preis/Menge rein (Grenze, Band, Ergebnis genau, Rückführung ergebnisneutral); Segmente, Auslösen
der Partnerlinie, Index, `keepSeg` rein; Umschalten 4 → 4b mitten im Quartal ohne Sprung, Einkauf und Verbrauch an
`UV_VOR`, vier Quartale mit Invarianten, Ansicht, Rückweg 4b → 4 → 3 ohne Sprung; Computerfirmen bitgleich (Stufe 0
gegen 4b, Lieferkette Stufe 2); Ausland, Patente, Partnerlinie, `bookRun` nach `ERL.b2b`, Anlaufkurve über einen
Hebel; Rückfall mit Meldung.

### Messung E4b

**accsim** (`node scripts/accsim.mjs --quartale 8 --seed 7 --sc 4 --acc 4`, mit und ohne `--b4 1`; 8 Firmen, 8 Quartale
à 8 Tage): Stufe 4 und 4b haben dieselben Noten, Insolvenzen (SAND, WEID) und Gründerwerte (KIES 1,06, LIND 1,33, MOOR
1,18, TANN 1,21, ULME 1,14, ERLE 1,12), 0 Fehler in Haken, 0 Befunde der Invarianten, Tagestakt 219 / 210 ms. Alle
Firmen umgestellt (kein Rückfall); Vorräte am Ende nahe am Ziel (z. B. KIES 15,5 / 16,1, MOOR 22,1 / 20,8 Mio. €);
Segmente nur „Großkunden“ (0,2–1,2 Mio. €/Q); offene Anlaufkurve 0,4–2,0 Mio. €/Q.

| Firma | d Stufe 4 | d Stufe 4b | Preis / Bezug 4b | Umsatz Hauptbuch / alt, Mittel Stufe 4 | Stufe 4b (Q1 … Q8) |
|-------|----------:|-----------:|-----------------:|---------------------------------------:|--------------------|
| KIES  | 1,36 | 1,03 | 1,12 | 1,31 | 1,01 (0,93 … 1,01) |
| LIND  | 1,38 | 1,03 | 1,49 | 1,29 | 1,13 (1,05 … 1,33) |
| MOOR  | 1,09 | 1,00 | 1,03 | 1,04 | 0,98 (0,86 … 0,99) |
| TANN  | 1,14 | 1,02 | 1,09 | 1,28 | 1,17 (0,96 … 1,25) |
| ULME  | 1,20 | 1,03 | 1,24 | 1,38 | 1,28 (0,98 … 1,31) |
| ERLE  | 1,04 | 1,00 | 1,03 | 1,33 | 1,22 (0,97 … 1,28) |

Seed 11 (gleicher Aufbau): d Stufe 4 1,03–1,27, Stufe 4b 0,98–1,04; Umsatz Hauptbuch / alt im Mittel Stufe 4 1,11–1,72,
Stufe 4b 0,97–1,57 (LIND am Ende 1,8–2,1). Umschalten nach Quartal 3 (`--b4wechsel 3`): acht Firmen umgestellt,
größte Wertänderung 0 €, danach dieselben Noten und Gründerwerte.

**firmsim** (`node scripts/firmsim.mjs --years 1 --per 2 --seeds 16 --seed0 1 --strats
vorsichtig,gierig,anleihepleite,pump,holding,ehrlich --set '{"firmAcc":4,"firmScStage":4}'` bzw. zusätzlich
`"firmAcc4b":true`; je Strategie 32 Firmen). Achtung: firmsim ist je Seed nicht reproduzierbar (derselbe Seed mit einer
wirkungslosen Einstellung ergab WIBO-10 −4,0 gegen −20,3 %); die beiden Läufe hatten verschiedene Märkte (WIBO-10 im
Mittel +7,4 % gegen −0,9 %). Aussagekräftig ist deshalb nur der gepaarte Abstand innerhalb eines Laufs (gleicher Markt):

| Strategie | Median Stufe 4 | Median Stufe 4b | gepaart minus Ehrlich, Stufe 4 | Stufe 4b (Seeds positiv) |
|-----------|---------------:|----------------:|-------------------------------:|-------------------------:|
| Vorsichtig | −0,7 % | −10,1 % | −0,3 | −12,3 (6/16) |
| Gierig | +28,4 % | +12,3 % | +32,3 | +11,5 (10/16) |
| Anleihe+Pleite | +4,9 % | +6,0 % | +1,7 | +0,6 (8/16) |
| Pump | +0,8 % | +5,4 % | −1,9 | +2,3 (9/16) |
| Holding | +15,0 % | +3,0 % | +24,1 | +11,9 (9/16) |
| Ehrlich verkaufen | −4,5 % | +0,4 % | – | – |

Je eine Pleite (Gierig), 0 Fehler der Buchhaltung, Börsengang im Median an Tag 66 auf beiden Stufen; Nachfrage d am
Ende Median 1,27 (P90 1,56) auf Stufe 4, 1,12 (P90 1,20) auf Stufe 4b.

**Gierig und Anleihe+Pleite (offener Punkt 8):** Anleihe+Pleite liegt auf Stufe 4b gleichauf mit Ehrlich (+0,6 Punkte,
8 von 16 Seeds); in einem Jahr fällt keine Anleihe aus, der simulierte Gläubiger verliert −2,2 %. Gierig (Masse,
offensiv, Wachstum, Schulden hoch, Note im Mittel BB) führt weiter, aber nur noch in steigenden Märkten: Seeds mit
WIBO-10 > +5 % gepaart +27 Punkte, übrige Seeds −0,4 Punkte (Stufe 4: +51 / +27). Der Vorsprung ist also Hebel auf den
Markt (Korrelation mit der Indexrendite 0,34) samt höherem Risiko (Pleite, Verlust in 38 % der Fälle), kein
marktunabhängiger Vorteil mehr; den hatte Stufe 4 über die unbegrenzte Menge (Erweiterungen wirkten sofort voll, d
stieg bis 1,5). Mit Kapazitätsgrenze, Anlaufkurve und Preisanteil ist er weg. Holding kauft keine Tochter (siehe unten)
und ist damit „behalten, mittlere Schulden, keine Dividende“; ihr Abstand (+11,9 Punkte, 9 von 16) ist nicht
systematisch.

**Holding und Töchter (offener Punkt 3):** Die Holding kauft auch in Zwei-Jahres-Läufen (`--years 2 --per 3`, Seeds
5–6) keine Tochter. Die neue Auswertung der Kaufansicht in firmsim (alle 5 Handelstage, Zeile „Holding, Kaufansicht“)
zeigt den Grund: jedes Ziel scheitert am Kaufpreis gegenüber dem eigenen Wert (`firmBuyMaxPct` 100 %). Die kleinsten
Computerfirmen kosten 600–1.000 Mio. €, Spielerfirmen sind nach ein bis zwei Jahren 80–230 Mio. € wert; bleiben fremde
Spieler-Startups gleicher Größe, die mit Aufschlag ebenfalls zu teuer sind. Mit 400 % scheitert es weiter am Preis;
erst ohne Grenzen (`firmBuyMaxPct` 2000, `firmBuyMaxLev` 50) kaufen vier von sechs Holding-Firmen Töchter, drei davon gehen
an den Schulden pleite (Median −29 % gegen +11 % Ehrlich). Die Grenzen sind also die Bremse und keine Lücke;
`SUB.payMean` (1, im Mittel kostenneutral) bleibt, weil sich die Budgetrendite der Töchter ohne Käufe unter den
Regeln nicht messen lässt. Töchter sind auf Stufe 4b eine eigene Linie („Töchter“), Zukäufe ebenso („Zukäufe“).

**Umsatz der Berichte (offener Punkt 1):** `firmAccRevLedger` bleibt aus. Im ersten Jahr liegen die Erlöse des
Hauptbuchs auf Stufe 4b sogar unter dem bisherigen Umsatz (firmsim: Median 0,82, Quartile 0,70 / 0,96; Stufe 4: 0,99),
die Firmenstufen nach Umsatz ändern sich kaum (≥ 12 Mio. € Jahresumsatz 169 alt gegen 170 Hauptbuch, ≥ 30 Mio. €
138 / 135 von 171 Firmen), der Börsengang hängt nicht am Hauptbuch. Im zweiten Jahr steigt das Verhältnis aber auf
1,0–1,3 (Seed 7) bzw. 1,0–2,1 (Seed 11): Die Erlöse folgen auf Stufe 4b dem Kostenindex und dem Preisanteil, der alte
Umsatz (Gewinn / Marge) nicht. Ein fester Faktor auf die Schwellen passt nicht zu beiden Jahren; die Umstellung gehört
zu E5, wenn Wachstum aus Investitionen kommt und die Kennzahlen (Kurs-Umsatz, Leistungsprämien) mitziehen.

**soak** (`--days 20 --seed 7`): alle Invarianten erfüllt, Markt identisch mit main (WIBO-10 −28,9 % in beiden, unter
der Meldungsflut erwartet). **smoke**: alles in Ordnung.

### Offene Punkte für E5

1. **Umsatz der Berichte:** `firmAccRevLedger` mit Wachstum aus Investitionen und Kennzahlen gemeinsam umstellen
   (siehe oben); Schwellen dann am Verhältnis im zweiten und dritten Jahr kalibrieren.
2. **Holding:** Ziele, die eine Spielerfirma tatsächlich kaufen kann (kleine Computerfirmen, Beteiligungen statt
   Vollübernahme oder Kaufpreis gegen Wert plus Kreditrahmen), dann `SUB.payMean` mit mehrjährigen Läufen messen.
3. **Produkte (offener Punkt 5 aus E4a):** Absatz aus Marktanteil und Preis statt aus der Stückrechnung; Linien tragen
   weiter oft nur einen kleinen Teil des Umsatzes.
4. **Einkauf und Hauptbuch:** Der Bedarf je Vorprodukt im Einkauf (Lieferkette) und der Materialverbrauch des
   Hauptbuchs sind zwei Größen (z. B. 0,8 gegen 12 Mio. € je Quartal); Reichweite der Vorräte im Hauptbuch daher weit
   über dem Sicherheitsbestand in Tagen. Zusammenführen, wenn der Einkauf echte Mengen bucht.
5. **Forderungen und Liquidität:** Erlöse und Einkauf laufen weiter über die Quartalsabrechnung (`UV_ABR`/`VB_ABR`);
   echte Zahlungsziele und Zahlungsunfähigkeit mit E5.
6. **Gierig:** Hebel auf den Markt bleibt (siehe oben); mit E5 (Zinsen, Liquidität, Insolvenz aus der Kasse) erneut
   messen, ob das Risiko den Vorsprung in steigenden Märkten aufwiegt.
7. firmsim je Seed reproduzierbar machen (Zufall der Prozesse und Uhr), damit Stufen gepaart verglichen werden können.


## 18. Umsetzung E5 – Zahlungsziele, Liquidität, Wachstum aus Investitionen, Abschluss

Stufe 5 ist `firmAcc = 5` (einschaltbar; Vorgabe im Betrieb bleibt Stufe 4 mit 4b, siehe Messung E5) und schließt Stufe 4b immer ein (`on4b`). Kennzeichen je
Firma ist `acc.p5`; misslingt die Umstellung, bleibt die Firma auf Stufe 4b (`acc.e5fail`, Meldung an die
Spielleitung). Computerfirmen bleiben unberührt (Test: bitgleich gegen Stufe 0). Spielerbanken behalten die
vereinfachte Bankbilanz (Entscheidung 5 in Abschnitt 12): Sie haben keine Lieferkette, keine Vorräte und keine
Kreditlinie im Sinne einer Industriefirma; `switchStage` überspringt sie wie auf allen Stufen ab 2.

### Forderungen und Verbindlichkeiten mit Zahlungsziel (`postPlan5`)

Bis Stufe 4b liefen Umsatz und Kosten des Tages über die Quartalsabrechnung (`UV_ABR`/`VB_ABR`), die Kasse bewegte
sich erst mit dem Abschluss. Auf Stufe 5 bucht jeder Handelstag Rechnungen an echte Forderungen (`UV_FORD`) und
Verbindlichkeiten (`VB_LUL`), danach Zahlungen: Kundschaft und Firma zahlen so, dass beide Bestände in `PAY_TAU` = 10
Handelstagen ihren Zielbestand erreichen. Das Ziel setzt wie bisher das Umlaufmodell (Lieferkette bzw. Tage aus
`wcSync`), nur ohne eigene Buchung (`p5.T`). Die Kasse bewegt sich täglich; fehlt Geld, wird die Kreditlinie gezogen,
Eingänge führen eine Überziehung zuerst zurück (`cureGap`). Das offene Tagesergebnis führt `p5.open` (für das
Eigenkapital der Aktie wie auf Stufe 4, `clearNet`); der Abschluss setzt es zurück. Gemessen: Zahlungsziele der
Kundschaft 12–94 Tage, Lieferanten 22–96 Tage je nach Branche und Lieferkette (accsim, letzte Quartale).

### Liquidität und Zahlungsunfähigkeit (`liq5`, `liqOptions`, Aktion `firmLiq`)

Nach jeder Tagesbuchung prüft `liq5` die Lage: **gesichert**, **knapp** (Kasse und freie Kreditlinie decken weniger
als `LIQ.warnK` = ¼ der Kosten eines Quartals, etwa 16 Handelstage) oder **Lücke** (Kreditlinie über den Rahmen
`rcfMaxOf` hinaus gezogen). Ablauf:

1. *Knapp*: einmal je Quartal eine Nachricht an die Gründergruppe mit den Hebeln zum Gegensteuern, Hinweis in „Jetzt
   entscheiden“.
2. *Lücke*: Fall mit Frist `LIQ.grace` = 10 Handelstage, Nachricht (Posteingang), Eintrag im Entscheidungsprotokoll,
   rotes Banner in der Übersicht, Warnung in „Jetzt entscheiden“, Karte „Liquidität“ mit Antworten. Die Überziehung
   kostet `LIQ.pen` = 8 % p. a. (Zinsaufwand als laufende Abweichung, über die Wertbrücke wie ein Einmaleffekt).
3. Antworten (Gründer, jederzeit während der Frist): **umschulden** (Überziehung plus Gebühr 2 % als Laufzeitkredit;
   gesperrt bei Verschuldung über dem 4-Fachen des EBITDA oder Note B und schlechter wie die Kreditauflagen), **Anlagen
   verkaufen** (höchstens 25 % der Sachanlagen, 15 % Abschlag), an der Börse **Kapitalerhöhung**; vor dem Börsengang
   hilft der bestehende Nachschuss.
4. Fair: Ist die Lücke zur Frist mindestens halbiert, verlängert die Bank einmal um `LIQ.ext` = 5 Handelstage. Sonst
   handelt sie selbst: erst Umschuldung, dann Notverkauf. Bleibt danach eine Lücke, ist die Firma zahlungsunfähig
   (`F.liqInsolvent` über `firmrisk.insolventLater`: Insolvenz im nächsten Tagestakt mit dem bestehenden Ablauf).

Damit gibt es drei Wege in die Insolvenz: Kreditauflagen (firmrisk), aufgezehrtes Eigenkapital und – neu –
Zahlungsunfähigkeit, immer mit Vorwarnung. In den Messläufen kam keine Lücke ohne Eingriff vor: Firmen mit
Gewinn haben Reserve; die Lücke entsteht bei großen Zahlungen ohne Finanzierung (Tests erzwingen sie).

### Investition nach Kapazität, Wachstum aus Investitionen (`treasury5`, `close5`, `accrules.giOf`)

Stufe 4b kopierte den Pfad des Verschuldungsziels: `treasury3` investierte alles bis zu Nettoschulden von
`levT` × EBITDA in Sachanlagen, der Hebel „Verschuldung“ gab pauschal Wachstum (`DEBT.boost`). Auf Stufe 5:

- **Bedarf**: Sachanlagen wachsen mit dem Wachstum, das ohnehin im Plan steht (`g` ohne den Beitrag der
  Erweiterungen), dazu bei Auslastung deutlich über Plan `CAP_K` × (d − 1 − `CAP_D`) der Anlagen.
- **Erweiterung**: Der Hebel setzt ein Ziel für das *Erweiterungskapital* (`levT` × Jahres-EBITDA); die Lücke wird
  über `XS_TAU` = 4 Quartale gebaut. Das Erweiterungskapital verliert je Quartal 1/40.
- **Finanzierung**: den Bedarf bezahlt die Kasse (darüber Laufzeitkredit), die Erweiterung läuft als
  Investitionskredit (`FK_INV`, Zinsen im Plan) bis zum Kreditrahmen `levT` × EBITDA an Finanzschulden; ist er
  ausgeschöpft, wird die Erweiterung gekürzt; liegen die Schulden über dem Rahmen (EBITDA gesunken), tilgt freie
  Kasse Investitionskredite. Während einer Lücke wird nicht investiert.
- **Wachstum**: Ziel = `giOf`(Erweiterungskapital / Jahres-EBITDA), eine stückweise lineare Kurve genau durch die
  bisherigen Hebelpunkte (0,8 ergibt 0,4 %, 2 ergibt 1,3 %, 3,5 ergibt 2,5 %, höchstens 3 %); `p5.gI` wandert je
  Abschluss um ¼ zum Ziel. In `firm.#growth` ersetzt `gAdj` = `gI` − `DEBT.boost` den Aufschlag.

Beim Umstellen startet das Erweiterungskapital bei `levT` × EBITDA (so viel hat der alte Pfad investiert) und `gI`
beim Hebelwert: kein Sprung, und wer den Hebel hält und finanziert, behält sein Wachstum (kein Drift). Wachstum gibt
es aber nur für Gebautes: Fehlt Geld, sinkt es langsam; senkt die Bank den Hebel, schmilzt der Beitrag gebauter
Erweiterungen ab statt sofort zu fallen. Eine erste Fassung, die das Wachstum an Investition je Sachanlagen band,
gab allen Firmen 2–3 % (auch „Schuldenfrei“) und wurde verworfen (accsim). Eine zweite, die Erweiterungen aus der
freien Kasse bezahlte, machte Wachstum fast kostenlos: Kasse trägt keinen Zins und ändert über die Wertbrücke den Wert
nicht (operative Zahlungen verschieben `nfpRef`), während der alte Pfad Kredit mit Zinsen brauchte. In firmsim lagen
Gierig und Holding damit gepaart rund 16 Punkte über dem Mittel aus Ehrlich, Pump und Vorsichtig (Stufe 4b: +5 bzw.
+2); deshalb die Projektfinanzierung über Investitionskredite. Der Hebel wirkt beim Umlegen nicht mehr
sofort als Investition (`onLever` tilgt auf Stufe 5 nur, wenn die Schulden über dem neuen Rahmen liegen).
Finanzierung, Ziel und Wachstum der Erweiterungen sind seit Abschnitt 19 neu geregelt (freie Kasse zuerst, Ziel der
Nettoschulden, Wachstum nur aus getragenen Erweiterungen, Kreditrahmen der Bank mit Note nach der Erweiterung).

### Einkauf und Hauptbuch (offener Punkt 4)

Auf Stufe 5 ist der Bedarf je Vorprodukt für Sicherheitsbestand und Zielbestand der Materialverbrauch des Hauptbuchs,
nach den Anteilen der Lieferkette verteilt (`useOf`; `safetyVal` und damit der Zielbestand der Vorräte). Beim
Umstellen wird `sv0` so verschoben, dass der Zielbestand gleich bleibt. Der Einkauf zeigt je Vorprodukt den
Verbrauch laut Buchhaltung und davon den Teil, der dem Einkaufsindex ausgesetzt ist (der bisherige Bedarf der
Lieferkette, `EXPO_K` × Material); Sicherheitsbestand in Tagen bezieht sich damit auf dieselbe Größe wie Vorräte
und GuV.

### Holding (offener Punkt 2)

Auf Stufe 5 zählt beim Firmenkauf zur Preisgrenze (`firmBuyMaxPct` × eigener Wert) der Kreditrahmen der Käuferin
dazu (`creditRoom`: Verschuldungsziel, mindestens „mittel“, × Jahres-EBITDA minus heutige Nettoschulden;
`firmbuy.financeWhy`). Messung unten.

### Produkte aus Marktanteil und Preis (offener Punkt 3) – nicht umgesetzt

Der Absatz der Produktlinien kommt weiter aus der Stückrechnung der Lieferkette. Marktanteil und Preis würden einen
Markt je Produktklasse mit Wettbewerbern brauchen, den es für Spielerfirmen nicht gibt (Marktanteil ist heute eine
Kennzahl der Branche, kein Absatzmodell); das wäre ein eigenes Vorhaben mit eigener Messung. Die Linien tragen
weiter einen kleinen Teil des Umsatzes; Preis und Menge der Nachfrage wirken über das Stammgeschäft (Stufe 4b).

### Umsatz der Berichte (`firmAccRevLedger`, offener Punkt 1) – bleibt aus

**Seit 2026-12-23 mit Band:** Der Umsatz laut Bericht liegt höchstens 20 % neben den gebuchten Erlösen (`accrules.revBand`,
`REV_BAND`); liegt die Ableitung aus Gewinn und Marge weiter daneben, gilt die Grenze, der abgeleitete Wert steht in
`q.revOld`. Der Umsatz aus Lieferungen (`firmnet.quarter`) zählt innerhalb des Bands. Alte Quartale bleiben, wie sie sind;
erreichte Firmenstufen werden nicht zurückgenommen. accsim (Seed 7, Stufe 5, acht Firmen, zehn Quartale): Ohne Band lag
Hauptbuch zu Bericht zwischen 0,86 und 2,11, die Berichte waren also meist zu niedrig. Die folgende Begründung, warum der
Schalter für die volle Umstellung aus bleibt, gilt weiter.

Gemessen mit accsim (Seeds 7 und 11, zwölf Quartale, Stufe 5) liegt das Verhältnis Hauptbuch-Erlöse zu bisherigem
Umsatz im zweiten und dritten Jahr je Firma zwischen 0,64 und 1,19, in firmsim (16 Seeds, erstes Jahr) im Median bei
0,72 (Quartile 0,63 / 0,81; Stufe 4b 0,82). Firmenstufen und Börsengang ändern sich mit Stufe 5 nicht (Börsengang im
Median Tag 66 auf 4b und 5; Stufen nach Umsatz 9/170/13 gegen 9/171/12 Firmen). Ein gemeinsamer Faktor für die
Schwellen müsste je nach Branche und Jahr zwischen 0,6 und 1,2 liegen; die Umstellung würde Stufen, Prämien und
Kurs-Umsatz einzelner Firmen um bis zu ±40 % verschieben, ohne dass der Wert sich ändert. Der Schalter bleibt aus;
die Berichte nehmen weiter den Umsatz aus Gewinn und Marge, die Karte GuV zeigt die Erlöse des Hauptbuchs.

### Umstellung ohne Sprung (`activate5`, `deactivate5`)

`activate5` gliedert offene Posten der Quartalsabrechnung in Forderungen und Verbindlichkeiten um (ohne Zahlung),
setzt die Zielbestände auf die heutigen Bestände, übernimmt das offene Tagesergebnis in `p5.open`, startet `gI` und
Erweiterungskapital wie oben und verschiebt `sv0`. Sprungprüfung wie 4b (innerer Wert, Konsens, Buchwert je Aktie,
Note) plus „Wachstum unverändert“; sonst wird alles zurückgenommen (`e5fail`, Meldung). `deactivate5` (Einstellung
unter 5) bucht das offene Tagesergebnis zurück in die Quartalsabrechnung; Forderungen und Verbindlichkeiten bleiben
stehen und folgen wieder dem Umlaufmodell. Wert, Konsens und Note springen nicht; das Wachstum fällt mit dem
nächsten Neuberechnen auf den Hebelwert zurück (dokumentierte Ausnahme der Notbremse).

### Aufräumen

| Pfad | Stufe 5 | Bleibt, weil |
|------|---------|--------------|
| `UV_ABR`/`VB_ABR`, `postPlan4b`, `wcSync`-Buchung | für Spielerfirmen auf Stufe 5 unbenutzt | Rückfall `e5fail` und Notbremse `deactivate5` (Stufe 4b) |
| `treasury3` (Pfadkopie des Verschuldungsziels), `DEBT.boost` im Wachstum | ersetzt durch `treasury5`, `gI` | Stufe 4b; `DEBT.boost` ist Startwert und Kurvenpunkt |
| Schalter `firmAcc4b` | auf Stufe 5 ohne Wirkung (immer an) | Stufe 4 ohne 4b für die Spielleitung |
| Stufen 1–3 (Schatten, Überleitung, Plan-GuV) | Grundlage | Rückweg über die Einstellung; Spielerbanken (vereinfacht) |
| Computerfirmen | unverändert | bitgleich gegen Stufe 0 getestet |

Entfernt wird nichts, solange die Einstellung niedrigere Stufen anbietet: Der Rückweg ist die Notbremse bei Fehlern im
Betrieb. Wenn Stufe 5 eine Saison ohne Rückfall läuft, können `firmAcc` < 5 und mit ihnen die Pfade der Tabelle
entfallen; die Invariante „auf Stufe 5 umgestellt“ in `invchecks` macht Rückfälle sichtbar.

### Anzeige und Hilfe

Reiter „Geld“: neue Karte **Liquidität** zuerst (Lage, Kasse, Kreditlinie gezogen und Rahmen, Reserve und
Reichweite, Forderungen und Verbindlichkeiten mit Tagen, Zahlungen des Quartals, Bedarf, Erweiterung, Investition,
Erweiterungskapital und Wachstumsbeitrag, Fall mit Frist und Antworten, Protokoll). Übersicht: Banner
„Zahlungsunfähigkeit droht“ mit Sprung in den Reiter. „Jetzt entscheiden“: Warnung bzw. Hinweis. Einkauf: Verbrauch
laut Buchhaltung je Vorprodukt. Hilfe: Kartenhilfe „Meine Firma: Buchhaltung“ für Liquidität, GuV, Euro-Treiber,
Bilanz und Kapitalfluss; Begriffe Bilanz, Gewinn- und Verlustrechnung, Kapitalfluss, Vorräte, Zahlungsunfähigkeit,
Kreditlinie. Bilder vorher (Stufe 4b), nachher und mit Lücke: `wibosim-bilder/e5/`.

### Tests

`firmacc5.test.js`: Umschalten 4b auf 5 ohne Sprung (Wert, Konsens, Buchwert, Note, Wachstum, offenes Ergebnis,
Kasse, Zielbestand), tägliche Rechnungen und Zahlungen, vier Quartale mit Invarianten an jedem Tag (Hauptbuch, Plan =
Konsens, Eigenkapital, Vorzeichen, keine Quartalsabrechnung, Kasse ≥ 0), Abschlüsse mit Zahlungszielen und Investition,
Rückweg auf 4b und wieder 5; Computerfirmen bitgleich gegen Stufe 0; Lücke mit Warnung, Zins, Frist, Verlängerung und
Umschuldung durch den Gründer; Zahlungsunfähigkeit ohne Abhilfe nach der Frist (nicht vorher); Investition nach
Kapazität, Kreditrahmen, Rückfall mit Meldung; Kurve `giOf` durch die Hebelpunkte.

### Messung E5

**accsim** (`--acc 4` mit 4b gegen `--acc 5`, Seeds 7 und 11, zwölf Quartale, sechs Firmen je Hebel und Branche):
0 Befunde der Invarianten, 0 Fehler in den Rückrufen, alle Firmen auf Stufe 5 umgestellt (kein `e5fail`). Auf 4b
gehen die beiden Firmen mit hohem Hebel (Sand, Weide) in beiden Seeds pleite, auf Stufe 5 keine. Wachstumsbeitrag
`gI` nach drei Jahren: niedrig 0,33–0,38 %, mittel 1,15–1,42 %, hoch 2,14–2,29 %, schuldenfrei 0 – also die
bisherigen Hebelwerte, jetzt aber mit 16–29 Mio. € Investitionskredit bei „hoch“. Gründerwerte etwa wie 4b.
Zahlungsziele 12–94 Tage (Kundschaft), 22–96 Tage (Lieferanten). Tagestakt 253 ms (4b 356 ms; die Quartals-
abrechnung entfällt).

**firmsim** (16 Seeds, ein Jahr, zwei Firmen je Strategie und Seed; Stufe 4b und Stufe 5 als eigene Läufe). Die
Läufe sind je Seed reproduzierbar (zwei Läufe gleicher Einstellung bitgleich, Kennungen jetzt aus dem Seed), zwei
Stufen laufen aber auseinander (der Markt reagiert auf die Firmen), deshalb gepaart nur innerhalb eines Laufs:

| Strategie | Median 4b | Median 5 | gegen Ehrlich 4b (Seeds +) | gegen Ehrlich 5 (Seeds +) |
|-----------|----------:|---------:|----------------------------:|---------------------------:|
| Ehrlich | +7,0 % | +2,2 % | – | – |
| Gierig | +5,8 % | +12,3 % | −1,5 (7/16) | +16,0 (11/16) |
| Holding | +4,0 % | +11,5 % | −3,7 (7/16) | +14,6 (11/16) |
| Pump | +1,3 % | +2,7 % | −10,8 | +9,2 (9/16) |
| Anleihepleite | +6,4 % | +0,4 % | +0,5 | −10,9 (6/16) |
| Vorsichtig | +2,9 % | −11,9 % | −1,6 | −11,7 (5/16) |

Gegen das Mittel aus Ehrlich, Pump und Vorsichtig (gepaart je Seed, Mittel ± Standardfehler): Gierig +16,8 ± 6,1,
Holding +14,4 ± 5,4 Punkte auf Stufe 5, auf 4b +4,8 ± 9,6 bzw. +2,3 ± 6,0. Pleiten: 4b Gierig 2 von 32, Ehrlich 1;
Stufe 5 keine. Fehler der Buchhaltung 0 in beiden. Eine Vorfassung mit Erweiterungen aus der freien Kasse gab fast
dieselben Zahlen (+16,3 / +15,6); die Finanzierung über Investitionskredit ändert also wenig. Ursache: Gierig und
Holding fahren den Hebel „mittel“ bis „hoch“ und schütten nichts aus. Auf 4b steckte `treasury3` bei jeder Firma die
gesamte Kasse in Anlagen (auch bei Ehrlich und Vorsichtig, deren Wachstum dafür pauschal klein war); auf Stufe 5
bleibt bei niedrigem Hebel Kasse liegen, die keinen Zins trägt und den Wert nicht erhöht, während Erweiterungen mit
Kredit über die Kurve dauerhaft Wachstum bringen, dessen Wert den Zins übersteigt. „Vorsichtig“ verliert dadurch am
meisten.

**Holding** (Stufe 5, zwei Jahre, Seeds 5–6, je drei Firmen Holding, Ehrlich, Vorsichtig): Median Holding +25,1 %,
Ehrlich +30,2 %, Vorsichtig +15,1 %. Mit dem Kreditrahmen steigen die möglichen Käufe in der Kaufansicht (firmsim ein
Jahr: 15 auf 4b, 27 auf 5; Zweijahreslauf 9 von 600 Prüfungen), gekauft wurde keine Tochter (meist Preis gegen
eigenen Wert). `SUB.payMean` bleibt 1 (ohne Käufe nicht messbar).

**Entscheidung:** Stufe 5 ist fertig, getestet und für die Spielleitung einschaltbar, wird aber **nicht** Vorgabe im
Betrieb: Mit ihr schlagen Gierig und Holding das ehrliche Spiel im Mittel um rund 15 Punkte, das verletzt die
Leitplanke „keine Strategie besser als ehrliches Spiel“. Vorgabe bleibt `firmAcc` = 4 mit 4b (Einstellung, Messskript
`cryptovol.mjs` und soak unverändert). Wer Stufe 5 im Betrieb einschaltet, bekommt sie ohne Sprung (Rückfall je Firma
mit Meldung, Rückweg über die Einstellung).

**Prüfungen:** alle vier Testteile, smoke („alles in Ordnung“) und soak `--days 20 --seed 7` („Alle Invarianten
erfüllt.“, mit Vorgabe Stufe 4 wie main).

### Abschluss des Umbaus

Mit E5 ist die Buchhaltung der Spielerfirmen vollständig: Ein Hauptbuch mit doppelter Buchführung (E0/E1) liefert
Bilanz und Kasse (E2), die Plan-GuV ist der Konsens (E3), Umsatz und Kosten sind Treiber in Euro, täglich gebucht
(E4a), Vorräte entstehen aus Einkauf und Verbrauch, Nachfrage wirkt über Preis und Menge mit Kapazitätsgrenze,
Segmente sind eigene Linien (E4b), und auf Stufe 5 laufen Rechnungen über Forderungen und Verbindlichkeiten mit
Zahlungsziel, die Kasse bewegt sich täglich, Zahlungsunfähigkeit ist ein eigener, angekündigter Weg in die Insolvenz,
und Wachstum entsteht aus gebauten, bezahlten Erweiterungen statt aus einem Hebel. Jede Stufe ließ sich ohne Sprung
einschalten und zurücknehmen, Computerfirmen blieben bitgleich. Bis Stufe 4b wurde keine Strategie dadurch besser
als ehrliches Spiel; Stufe 5 erfüllt das noch nicht und bleibt deshalb bis zur Kalibrierung der Erweiterungen
(offener Punkt 1, umgesetzt in Abschnitt 19) ausgeschaltet. Bewusst vereinfacht bleiben (Abschnitt 11) Spielerbanken, Produkte ohne Marktmodell und der Umsatz der Berichte
aus Gewinn und Marge.

### Offene Punkte nach E5

1. **Wert der Erweiterung kalibrieren (Voraussetzung für Stufe 5 als Vorgabe):** Die Kurve `giOf` gibt
   kreditfinanzierten Erweiterungen mehr Wert als sie Zins kosten. Ansätze: Wachstum aus Erweiterungen mit
   abnehmendem Ertrag je Branche (Kapitalrendite statt Hebelpunkte), Zins auf Kassenbestände bzw.
   Opportunitätskosten in der Wertbrücke, damit liegengelassene Kasse nicht schlechter steht als eine Anlage mit
   gleicher Rendite. Danach firmsim mit 16 Seeds wiederholen; Ziel: Gierig und Holding gepaart nicht über Ehrlich.
   **Umgesetzt in Abschnitt 19** (Kreditrahmen der Bank, Wachstum nur aus Erweiterungen, die Nettoschulden tragen);
   Ergebnis und verbleibender Abstand dort.
2. **Umsatz der Berichte:** bleibt aus (siehe oben); erst mit einem Absatzmodell (Punkt 3) sinnvoll umzustellen.
3. **Produkte aus Marktanteil und Preis:** eigenes Vorhaben (Markt je Produktklasse mit Wettbewerbern).
4. **Holding:** Beteiligungen statt Vollübernahme oder kleinere Ziele, sonst bleibt `SUB.payMean` unmessbar.
5. **Alte Pfade entfernen** (Tabelle „Aufräumen“), sobald Stufe 5 Vorgabe ist und eine Saison ohne Rückfall lief.
6. Spielerbanken bleiben vereinfacht (Entscheidung 5).

## 19. Kalibrierung der Stufe 5 – Erweiterungen, Kreditrahmen der Bank

Offener Punkt 1 aus E5. Befund mit accsim (Stufe 5, zwölf Quartale, Seeds 7 und 11) und den Kennzahlen je Firma in
firmsim: Auf Stufe 5 hielten Firmen mit Hebel „hoch“ große Kasse **und** Investitionskredit zugleich (accsim, Seed 7,
eine Logistikfirma: 48 Mio. € Kasse, 22,6 Mio. € Investitionskredit). Ihre Nettoschulden lagen damit unter null, die
Note im Investment Grade (BBB−), es gab weder Zinsaufschlag noch Vorwarnung der Kreditauflagen, das Wachstum aus den
Erweiterungen aber voll. Auf 4b kostete derselbe Hebel echte Nettoschulden von rund 3,5 EBITDA (Note BB− bis B,
Zinsaufschlag, Bankgespräche, vereinzelt Pleiten). Der Wachstumsvorteil kam auf Stufe 5 also ohne das Risiko, das
ihn auf 4b ausglich.

### Regeln (treasury5, close5, bankCap)

1. **Reihenfolge der Finanzierung:** Eine Erweiterung bezahlt zuerst die freie Kasse (über der Mindestreserve), nur
   der Rest läuft als Investitionskredit (`FK_INV`); freie Kasse tilgt Investitionskredite. Kein Kredit mit Zinsen,
   solange Geld ungenutzt liegt; die Nettoschulden zeigen jede Erweiterung.
2. **Ziel der Nettoschulden statt Ziel des Erweiterungskapitals:** Gebaut wird bis Nettoschulden =
   min(`levT`, `XS_BANK.lev`) × Jahres-EBITDA, je Abschluss nach Plan (Lücke im Erweiterungskapital über
   `XS_TAU` Quartale), mindestens die halbe Lücke der Nettoschulden zum Ziel, höchstens bis zum Ziel.
3. **Wachstum nur aus getragenen Erweiterungen:** Ziel des Wachstums `giOf(xsD / EBITDA)` mit
   `xsD` = min(Erweiterungskapital, Nettoschulden). Was einbehaltener Gewinn bezahlt, wirkt schon über die
   Dividende (weniger Ausschüttung) und bekommt keinen zweiten Wachstumsbeitrag. Die Kurve `giOf` bleibt (durch die
   Hebelpunkte), damit Umstellung und Rückweg ohne Sprung bleiben.
4. **Kreditrahmen der Bank (`accrules.XS_BANK` = { lev 3,5, n 12,5 }):** Die Bank finanziert eine Erweiterung nur,
   solange die stetige Note **nach** der Erweiterung (Pro-forma-Rechnung mit `scoreNotch`, Nettoschulden und
   Schulden danach) unter 12,5 liegt, gerundet also höchstens BB− (die Vorwarnung der Kreditauflagen, zwei Stufen
   vor deren Grenze B). Sonst wird die Erweiterung gekürzt (Halbierungssuche) oder entfällt (`weak`, in der Karte
   „Liquidität“ erklärt). Nettoschulden höchstens das 3,5-fache EBITDA (Ziel des Hebels „hoch“, zwischen
   Vorwarnung 3 und Grenze 4 der Auflagen).

Damit kostet Wachstum aus Erweiterungen auf Stufe 5 dasselbe wie auf 4b: echte Nettoschulden mit Note,
Zinsaufschlag unter BBB und Kreditauflagen. Die Bank finanziert aber keine Erweiterung, die die Firma selbst an die
Grenze ihrer Auflagen bringt; der Hebel „hoch“ endet darum meist bei 2 bis 2,5 EBITDA Nettoschulden statt 3,5.

Der Kreditrahmen ist ein Rahmen und keine zweite Kreditauflage: Bricht eine Firma ihre Auflagen später doch (EBITDA
fällt), greift wie bisher `firmrisk` (Bankgespräch, Verzicht, Kündigung). Computerfirmen sind nicht betroffen
(bitgleich, Test „Computerfirmen bitgleich“ in `firmacc5.test.js`).

### Messungen

**accsim** (Stufe 5 mit 4b, `--sc 4 --acc 5 --b4 1`, zwölf Quartale, Seeds 7 und 11; je acht Firmen aller Hebel):

| Fassung | Pleiten | Note „hoch“ am Ende | Nettoschulden „hoch“ / EBITDA | Wachstum aus Erweiterungen „hoch“ | Fehler / Befunde |
|---------|--------:|--------------------:|------------------------------:|----------------------------------:|-----------------:|
| vorher (E5) | 0 | BBB− (Nettokasse) | unter 0 | 2,2 % | 0 / 0 |
| nur Reihenfolge und getragene Erweiterungen (ohne Rahmen der Bank), Seed 7 | 2 (Note B, Auflagen gebrochen, wie auf 4b) | B | – | – | 0 / 0 |
| Rahmen 3 × EBITDA, Note besser als BB− | 0 | – | 1,1 bis 1,4 | 0,8 % | 0 / 0 |
| **gewählt: Rahmen 3,5 × EBITDA, Note höchstens BB−** | **0** | **B+** | **1,7 bis 1,8** | **1,1 bis 1,2 %** | **0 / 0** |

Ein Rahmen, der nur die veröffentlichte Note vor der Erweiterung prüfte (ohne Pro-forma-Rechnung), ließ in beiden
Seeds eine Firma mit Hebel „hoch“ über die Auflagen laufen (Insolvenz nach Kündigung) und wurde verworfen.

**firmsim** (ein Jahr, zwei Firmen je Strategie und Seed, Stufe 4b mit `firmAcc` 4 und 4b, Stufe 5 als eigener Lauf;
gepaart je Seed innerhalb eines Laufs). Seeds 1–16 wie in Abschnitt 18, dazu Seeds 17–32, weil 16 Seeds für die
gesuchten Abstände zu wenig sind (Standardfehler des gepaarten Abstands 6 bis 12 Punkte; auf 4b lag Gierig gegen
Ehrlich bei Seeds 1–16 im Median −1,5, bei Seeds 17–32 +9,0 Punkte):

| Strategie gegen Ehrlich (Ø ± SE, Median, Seeds +) | 4b, Seeds 1–32 | 5 vorher (E5), Seeds 1–16 | 5 neu, Seeds 1–32 |
|-----------------------------------------------------|---------------:|--------------------------:|------------------:|
| Gierig | +6,4 ± 6,8, +2,5, 16/32 | +16,0 (Median), 11/16 | +9,9 ± 6,8, +11,0, 19/32 |
| Holding | +3,0 ± 5,8, +1,9, 16/32 | +14,6 (Median), 11/16 | +3,3 ± 5,4, −2,5, 14/32 |
| Anleihe + Pleite | −0,8 ± 5,7, −0,1, 16/32 | −10,9 (Median) | −3,6 ± 5,7, −8,5, 11/32 |
| Pump | −4,3 ± 5,4, −10,5, 11/32 | +9,2 (Median) | +1,4 ± 5,3, 0,0, 16/32 |
| Vorsichtig | +0,8 ± 6,0, 0,0, 16/32 | −11,7 (Median) | +4,0 ± 6,3, −0,9, 16/32 |

| Gegen das Mittel aus Ehrlich, Pump, Vorsichtig | 4b, Seeds 1–32 | 5 vorher, Seeds 1–16 | 5 neu, Seeds 1–32 |
|-----------------------------------------------|---------------:|---------------------:|------------------:|
| Gierig | +7,6 ± 5,3, Median +5,6, 19/32 | +16,8 ± 6,1 | +8,1 ± 5,2, Median +7,3, 19/32 |
| Holding | +4,2 ± 4,4, Median +4,1, 18/32 | +14,4 ± 5,4 | +1,5 ± 3,7, Median −1,1, 16/32 |

Pleiten (64 Firmen je Strategie): 4b Gierig 2, Anleihe + Pleite 1, Ehrlich 3; Stufe 5 neu Gierig 2, Anleihe +
Pleite 1, Ehrlich 3. Kennzahlen der Firmen mit Hebel „hoch“ (Gierig, Median): Nettoschulden 2,0 bis 2,1 EBITDA
(4b 2,4), Note 11 (BB, 4b 12), Wachstum aus Erweiterungen 1,3 %, Wachstum gesamt 14,7 bis 15,0 % (4b 15,9 bis
16,0 %). Fehler der Buchhaltung 0 in allen Läufen. Eine erste Fassung mit Rahmen 3 × EBITDA und Note besser als BB−
(Seeds 1–16) gab Gierig +19,4 ± 6,1 Punkte gegen Ehrlich (14/16): Ein enger Rahmen nimmt das Risiko heraus, lässt
das Wachstum aber großteils stehen.

**Umstieg eines Spielstands:** `firmacc6.test.js` speichert ein Spiel auf Stufe 4b, lädt es mit Stufe 4 und mit
Stufe 5 aus demselben Ordner und vergleicht je Firma Wert, Konsens, Buchwert, stetige Note und Wachstum: gleich,
`gAdj` = 0 beim Umstellen, Meldung „Stufe 5: … umgestellt“ im Admin, danach zwei Quartale mit allen Invarianten.
soak `--days 20 --seed 7` mit Stufe 5 als Vorgabe: „Alle Invarianten erfüllt.“

### Entscheidung

Der Vorsprung, den Stufe 5 selbst schuf (Gierig und Holding rund 15 Punkte über ehrlichem Spiel, Ursache
Nettokasse trotz Hebel „hoch“), ist weg: Gierig liegt auf Stufe 5 so weit über dem ehrlichen Spiel wie auf 4b
(gegen das Mittel aus Ehrlich, Pump und Vorsichtig +8,1 gegen +7,6 Punkte, Differenz weit unter dem
Standardfehler), Holding darunter (+1,5 gegen +4,2), keine Strategie geht häufiger pleite. Das Ziel des Auftrags –
gepaarter Median gegen Ehrlich höchstens etwa 0 – erreicht Gierig aber nicht (Median +11,0, 19 von 32 Seeds). Der
verbleibende Abstand stammt aus den Hebeln Preis „Masse“, Investition „offensiv“ und Ausrichtung „Wachstum“
(Wachstum gesamt rund 15 % gegen 7,5 % bei Ehrlich, davon nur 1,3 Punkte aus Erweiterungen) und besteht auf 4b
genauso; mit 32 Seeds gemessen erfüllt auch die heutige Vorgabe 4b die Leitplanke nicht sicher (Gierig gegen
Ehrlich Ø +6,4, gegen das Mittel +7,6 Punkte). **Vorgabe bleibt `firmAcc` = 4 mit 4b**; Stufe 5 ist kalibriert und
lässt sich ohne Sprung einschalten (eine Zeile in `settings.js`, dazu `cryptovol.mjs` und `test/soak-run.js`).
Ob Stufe 5 trotz des Abstands auf 4b-Niveau Vorgabe wird, oder ob vorher die Hebel des Wachstums nachkalibriert
werden (Punkt 1 unten), ist eine Entscheidung der Spielleitung.

### Offene Punkte nach Abschnitt 19

1. **Hebel des Wachstums (Stufe 4b und 5):** Gierig liegt auf beiden Stufen rund 6 bis 10 Punkte über ehrlichem
   Spiel. Ansatz: Preis „Masse“ und Ausrichtung „Wachstum“ mit abnehmendem Ertrag oder mehr Schwankung des Gewinns
   (Note, KGV), dann firmsim mit 32 Seeds.
2. **Zins in der Bewertung:** Zinsen der Erweiterungskredite stehen im Plan (die Kapazität trägt sie), der Konsens
   sinkt durch Schulden also nicht; Hebel kostet nur über Note, Zinsaufschlag und Auflagen. Eine Wertbrücke mit
   Zinskosten der Nettoschulden (und Zins auf Kasse) wäre der nächste Schritt, berührt aber alle Stufen ab 3.
3. **Alte Pfade entfernen** (Tabelle „Aufräumen“ in Abschnitt 18) erst, wenn Stufe 5 Vorgabe ist und eine Saison
   ohne Rückfall lief; in diesem Schritt bewusst nicht angefasst.

## 20. Hebel des Wachstums – Vorsprung läuft aus, Kosten nach Wert; Stufe 5 wird Vorgabe

Offener Punkt 1 aus Abschnitt 19. Nach dem Kreditrahmen lag Gierig (Preis „Masse“, Investition „offensiv“,
Ausrichtung „Wachstum“, Hebel „hoch“) auf beiden Stufen noch 6 bis 10 Punkte über ehrlichem Spiel.

### Befund: woher der Vorsprung kam

Die Wachstumsprämie im KGV (`fundamentals.growthPrem`) unterstellt, dass jedes Wachstum über `G_STAR` je Quartal um
10 % der Lücke ausläuft; `ln P ≈ 2,48 · (g − 3 %)` ist genau der Wert dieses auslaufenden Vorsprungs. Der Aufschlag der
Hebel (`boostOf`) lief aber **nie** aus: `#afterReport` setzte `f.g` nach jedem Bericht wieder auf Grundpfad plus vollen
Aufschlag. Zwei Folgen:

1. **Planbare Überrendite:** Zwischen den Berichten rechnet der Wert mit dem Auslaufen (`growthAccrual`), am Zahlentag
   springt er um `ln P(g) − ln P(g₁)` ≈ 0,25 × (g − 3 %) je Quartal zurück. Bei g = 15 % (Gierig) sind das rund 3 % je
   Quartal, bei 7,5 % (Ehrlich) gut 1 % – etwa 7 bis 8 Punkte im Jahr allein aus der Bewertung.
2. **Gratiswert beim Beschluss:** Ein Hebel kostet ein dauerhaft niedrigeres Gewinnniveau `ln(1 − c)` und bringt sofort
   `≈ 2,48 · b` Wert. Neutral ist `c ≈ 2,5 · b`. Vorher: offensiv (gegen normal) +2,2 %, Wachstum +0,7 %, Masse (ohne
   jede Kosten) +2,5 %, gegen Premium +3,7 %. Gierig bekam beim Gründen rund +13 % Wert über ehrlichem Spiel.

Wirtschaftlich fehlte beides: Wettbewerb holt Vorsprung aus Preis, Forschung und Marktanteil ein („Fade“), Masse
kostet Marge, und eine Organisation verkraftet nicht beliebig viel zusätzliches Wachstum (Kapazität, Einstellungen,
Vertrieb).

### Regeln (firmmodel.js `LB`, `opBoostOf`, `finBoostOf`, `syncLb`, `fadeLb`, `alignCost`)

1. **Vorsprung aus dem Geschäft läuft aus:** Preis, Forschung × Erfolg, Ausrichtung und Expansion bilden `pf.lb`.
   Änderungen (Hebel, Forschungserfolg, Expansion) wirken sofort in voller Höhe (Differenz zu `pf.lbRef`), danach
   läuft der Vorsprung am Zahlentag wie der Grundpfad um `LB.fade` = 10 % der Lücke aus – auf `LB.keep` = 25 % des
   Hebelbeitrags, solange der Hebel bleibt. Das ist dieselbe Rate, mit der das KGV rechnet: kein Sprung am Zahlentag
   aus dem Hebel. Ab- und wieder Einschalten ist linear und bringt nichts außer den Umstellungskosten.
2. **Abnehmender Ertrag:** Über `LB.cap` = 4 Prozentpunkte Hebelwachstum wirkt nur `LB.over` = die Hälfte; die Kosten
   laufen voll. Alles auf Wachstum (roh 6,5 Punkte) ergibt 5,25 Punkte.
3. **Kosten nach Wert:** offensiv 5 → 7 % des Gewinns, Ausrichtung Wachstum 3 → 3,5 %, Preis Masse neu 2,5 %
   (geringere Marge; gebucht mit der Ausrichtung in der Kostenart „Ausrichtung“, `alignCost`). Je Hebel liegt der Wert
   beim Beschluss jetzt innerhalb ±2 % (Test `firmlb.test.js`), Gierig insgesamt nicht über Ehrlich.
4. **Finanzierung läuft nicht aus:** einbehaltener Gewinn und Verschuldung (`finBoostOf`) bleiben wie bisher; auf
   Stufe 5 ersetzt `gAdj` den Beitrag der Verschuldung durch Wachstum aus Erweiterungen (Abschnitt 19).

Größenordnung: Bei 8 % Nettomarge sind 2,5 % des Gewinns für Masse 0,2 Prozentpunkte Marge, 7 % für offensive Forschung
0,56 Prozentpunkte vom Umsatz – zusammen mit der normalen Forschung (3 %) gut 0,8 % vom Umsatz, im Rahmen echter
Forschungsquoten außerhalb von Pharma und Technik. Wachstum gesamt Gierig nach einem Jahr: Stufe 5 12,4 % (vorher
14,6 bis 15,0 %), 4b 13,5 % (vorher 16,0 %); Ehrlich 7,6 % bzw. 7,9 % (unverändert).

**Computerfirmen** sind nicht betroffen (`firmmodel` gilt nur für Spielerfirmen; Test „Computerfirmen bitgleich“).
**Ältere Spielstände:** Ohne `pf.lb` beginnt der Vorsprung beim heutigen Wert (kein Sprung). Nur die neuen Kosten
gelten ab der nächsten Entscheidung (eine Firma, die von offensiv auf normal geht, bekommt die Differenz der neuen
Sätze); einmalig und klein.

### Messungen

**firmsim** (ein Jahr, 32 Seeds, zwei Firmen je Strategie und Seed, gepaart je Seed; Ø ± Standardfehler, Median,
Seeds mit Vorsprung). „Vorher“ aus Abschnitt 19 (Code vor dem Zusammenführen der Firmenpakete 1–3):

| Gegen Ehrlich | 4b vorher | 4b neu | 5 vorher | **5 neu** |
|---------------|----------:|-------:|---------:|----------:|
| Gierig | +6,4 ± 6,8, +2,5, 16/32 | +9,0 ± 5,7, +9,4, 18/32 | +9,9 ± 6,8, +11,0, 19/32 | **−0,2 ± 5,9, +0,1, 16/32** |
| Holding | +3,0 ± 5,8, +1,9, 16/32 | +9,2 ± 5,5, +6,8, 19/32 | +3,3 ± 5,4, −2,5, 14/32 | **−1,5 ± 6,2, −2,0, 13/32** |
| Anleihe + Pleite | −0,8 ± 5,7, −0,1, 16/32 | −0,1 ± 6,1, −2,4, 15/32 | −3,6 ± 5,7, −8,5, 11/32 | **−9,9 ± 5,7, −15,5, 10/32** |
| Pump | −4,3 ± 5,4, −10,5, 11/32 | −5,0 ± 5,0, −9,6, 12/32 | +1,4 ± 5,3, 0,0, 16/32 | **−3,4 ± 4,8, −2,6, 15/32** |
| Vorsichtig | +0,8 ± 6,0, 0,0, 16/32 | +7,3 ± 5,5, +3,1, 17/32 | +4,0 ± 6,3, −0,9, 16/32 | **−4,2 ± 6,0, −7,1, 12/32** |

| Gegen das Mittel aus Ehrlich, Pump, Vorsichtig | 4b vorher | 4b neu | 5 vorher | 5 neu |
|-----------------------------------------------|----------:|-------:|---------:|------:|
| Gierig | +7,6 ± 5,3, +5,6, 19/32 | +8,2 ± 4,1, +8,0, 19/32 | +8,1 ± 5,2, +7,3, 19/32 | +2,3 ± 4,5, +5,8, 20/32 |
| Holding | +4,2 ± 4,4, +4,1, 18/32 | +8,4 ± 3,8, +4,3, 20/32 | +1,5 ± 3,7, −1,1, 16/32 | +1,0 ± 4,3, +3,4, 18/32 |

Pleiten (64 Firmen je Strategie): Stufe 5 neu Gierig 2, sonst 0; 4b neu Gierig 1, Anleihe + Pleite 1. Fehler der
Buchhaltung 0 in allen Läufen (die übrigen Meldungen sind wie bisher Ablehnungen von Spielzügen, z. B. höchstens zwei
Ad-hoc-Meldungen je Quartal). Kennzahlen Gierig (Median): Stufe 5 Nettoschulden 1,9 EBITDA, Note 11 (BB);
4b 2,35 EBITDA, Note 12.

Auf Stufe 4b ist der Abstand nicht kleiner geworden: Dort bleibt der Aufschlag des Hebels „Verschuldung“ (hoch 2,5,
mittel 1,3 Punkte Wachstum je Jahr) dauerhaft und ohne Erweiterung, die ihn trägt – genau das, was Stufe 5 durch
Wachstum aus getragenen Erweiterungen ersetzt. Gegen das Mittel der drei Vergleichsstrategien liegt Gierig auf 4b wie
vorher (+8,2 gegen +7,6), Holding höher (+8,4 gegen +4,2, gut ein Standardfehler); Ehrlich lag in diesen Seeds auf 4b
schwach (auch Vorsichtig +7,3). Die Pfade der Seeds sind nach jeder Codeänderung andere, der Standardfehler des
gepaarten Abstands liegt bei 5 bis 6 Punkten.

**accsim** (Stufe 5 mit 4b, `--quartale 12 --sc 4 --acc 5 --b4 1`, Seeds 7 und 11): 0 Befunde, keine Pleite, keine
gebrochenen Auflagen; Noten wie in Abschnitt 19 (hoch 13, mittel 9 bis 13, niedrig 9); Wachstum je Firma 0,4 bis
1,2 Punkte niedriger als vorher (Vorsprung läuft aus), Wachstum aus Erweiterungen unverändert (0,4 / 1,1 / 1,25 %).

### Entscheidung

Die Leitplanke „keine Strategie schlägt ehrliches Spiel systematisch“ ist auf Stufe 5 erfüllt: Gierig gegen Ehrlich
Median +0,1 (16 von 32 Seeds), Holding −2,0 (13 von 32), keine Strategie klar im Plus, Pleiten nur bei Gierig
(2 von 64). **Vorgabe ist jetzt `firmAcc` = 5** (`settings.js` außerhalb der Tests, `scripts/cryptovol.mjs`,
`test/soak-run.js`). Laufende Spiele auf 4b stellen beim nächsten Start um (Abschnitt 19, `firmacc6.test.js`: Wert,
Konsens, Buchwert, Note und Wachstum gleich, `gAdj` = 0 beim Umstellen).

### Offene Punkte nach Abschnitt 20

1. **Stufe 4b:** Der Aufschlag des Hebels „Verschuldung“ ist dort dauerhaftes Wachstum ohne Gegenwert; wer 4b weiter
   nutzt, sollte ihn wie den Vorsprung auslaufen lassen oder an Erweiterungen binden (wie Stufe 5).
2. **Zins in der Bewertung** (Abschnitt 19, Punkt 2) bleibt offen: Der Wert rechnet Schulden über den Zins im Plan
   (Konsens × KGV), nicht 1 : 1. Bei KGV 15 und 5 % Zins (3,5 % nach Steuern) kostet ein Euro Nettoschulden den Wert
   nur rund 0,5 Euro. Eine Wertbrücke `−(1 − KGV · kd · (1 − Steuer)) · Nettoschulden` für Spielerfirmen wäre
   der nächste Schritt; sie berührt alle Stufen ab 3 und braucht eine Überleitung ohne Sprung.
3. **Alte Pfade entfernen** (Abschnitt 18, „Aufräumen“) nach einer Saison mit Stufe 5 als Vorgabe.

## 21. Paket 6 – Größenordnungen der Bilanz, Gründung als Übernahme

Nach Stufe 5 stimmten Gewinn, Konsens und Kasse, die **Größenordnungen** der Bilanz aber nicht: Die Gründung steckte den
Rest der Einlage in Sachanlagen (Industrie fast 100 % des Jahresumsatzes, Technologie 350 %, Pharma 270 %), freie Kasse
und der Erlös des Börsengangs flossen als Erweiterung in weitere Anlagen, und die Ersatzinvestitionen kauften auch die
Abschreibung immaterieller Werte als neue Sachanlagen nach. Abschreibungen lagen bei 7 bis 50 % des Umsatzes, Personal
und Energie folgten dem Bauplan statt der Branche. Schalter `firmAcc6` (ab Stufe 5, außerhalb der Tests an).

### Branchentabelle (accrules.js `BRANCH`)

Je Branche Bänder als Anteil am Jahresumsatz `[unten, oben]` nach üblichen Größen europäischer Unternehmen derselben
Branche: `avK` Sachanlagen, `capexK` Investitionen in Sachanlagen, `energyK` Energie, `persK` Personal, `eqK`
Eigenkapitalquote (Anteil der Bilanzsumme), dazu `cashMin` = Mindestkasse in Tagen der laufenden Kosten vor
Abschreibungen. Beispiele: Industrie 20–34 % / 3–6 % / 1–3 % / 26–34 %, 30 Tage; Technologie 5–20 % / 2–6 % /
0,5–3 % / 35–55 %, 120 Tage; Versorger 90–250 % Sachanlagen; Handel und Logistik 20 Tage. `persC` (alter
Personalanteil der Kosten) und `wage` bleiben für den Bauplan ohne Paket 6.

### Regeln

1. **Gründung als Übernahme** (`openFounding`, `accrules.foundingInvest`): Die Einlage kauft einen bestehenden
   (erfundenen) Mittelständler. Sachanlagen zur Mitte von `avK` × Jahresumsatz (aufgeteilt nach `SPLIT` der Branche),
   das Umlaufvermögen der Lieferkette, eine Mindestkasse von `cashMin` Tagen der Kosten; der Rest ist **Geschäfts- oder
   Firmenwert** (`AV_IMM`, Anlage mit `keep`: Rate 0, keine planmäßige Abschreibung, nicht in `compactAnl` mit anderen
   Anlagen zusammengelegt, nicht Ziel von Integrationen). Reicht die Einlage nicht (anlagenintensive Branchen), werden
   es weniger Sachanlagen und kein Firmenwert. `acc.open.gw`, `acc.open.takeover`, `acc.p6 = { sector, from, res }`.
2. **Personal und Energie im Band** (`sectorParams(p6)`, `calibrate`): Personal = Mitte von `persK` × Umsatz, Energie
   = Bedarf des Spiels (`ENERGY.need × COST_BASE × E`, wie im alten Modell) begrenzt auf `energyK`; was darüber
   hinausginge, nimmt zuerst das Material ab (höchstens bis zur Hälfte). Ohne Paket 6 unverändert.
3. **Mindestkasse nach Branche** (`minCashOf`): `cashMin` Tage der Plan-Kosten eines Quartals (91 Tage), statt 15 %
   des Quartalsumsatzes. Steuerung, Tilgung und Erweiterung rechnen erst mit der Kasse darüber.
4. **Erlös des Börsengangs bleibt Kasse** (`onIpo`, `resOf`): `p6.res` += Erlös. Die Reserve ist keine freie Kasse
   (bezahlt weder Erweiterung noch Tilgung). Für den Rahmen der Erweiterung (`treasury5`) gilt sie als ausgegeben: keine
   Investitionskredite neben ungenutzter Kasse. In den Nettoschulden für das Wachstum (`close5`, `xsD`) und für die
   Note zählt sie wie jede Kasse: Ungenutztes Geld trägt kein Wachstum. (Eine erste Fassung zählte sie für das Wachstum
   als ausgegeben; firmsim zeigte dann einen Vorteil für hohen Hebel, weil die Note die Kasse sah und das Wachstum
   zugleich den Hebel.) Die Reserve sinkt, wenn die Kasse unter Mindestkasse plus Reserve fällt.
5. **Investition nach Kapazitätsbedarf** (`treasury5`): Die Erweiterung geht nur bis zur Mitte von `avK` in
   Sachanlagen; der Rest ist Markterschließung und Entwicklung (`AV_IMM`, 40 Quartale, planmäßig abgeschrieben).
   Ersatzinvestitionen (Stufe 4) ersetzen nur die Abschreibung auf Sachanlagen (`q.afaS`) mit der mittleren
   Nutzungsdauer der Branche (`lifeOfSplit`). Berichte führen `afaS` und `capS` (Abschreibung und Investition auf
   Sachanlagen).
6. **Stückpreise** (`scrules.SECTOR_SC`): Industrie rechnet in Maschinen zu 42.000 € (kleine Einheit) und
   Fertigungsanlagen zu 650.000 € statt Baugruppen zu 6.500 €.
7. **Texte:** „Startup“ heißt im Spiel „nicht notiert“, der Rang „Neugründung“ der Firmentradition „im ersten Jahr“;
   die Gründung wird im Dialog und in der Hilfe als Übernahme erklärt, die Meldung im Handelsregister lautet
   „Übernahme in …“. Interne Schlüssel (`status: 'startup'`) bleiben.

### Anzeige

- **Liquidität:** Mindestkasse (Betrag, Tage der Branche), Reserve aus dem Börsengang, Warnung **„Dividende aus
  Kreditlinie“**, wenn eine erklärte Dividende die Kasse über der Mindestkasse übersteigt oder die letzte Zahlung die
  Linie gezogen hat (`p6.divRcf`, vermerkt in `divPay`). In der Finanzierung vor dem Börsengang dieselbe Warnung für
  die gewählte Ausschüttung (`financeView.divRcf`, `divRcfOf`).
- **Bilanz:** „Größenordnungen gegen die Branche“ (`magOf`: Sachanlagen, Investitionen, Personal, Energie je Umsatz,
  Eigenkapitalquote, Kasse in Tagen) mit Band und Einordnung „wie die Branche“ / „unter“ / „über dem Üblichen“; im
  Anlagenspiegel steht der Firmenwert „keine planmäßige Abschreibung“.
- **Tageszahlen, Branchenvergleich:** Jeder Posten trägt „wie die Branche“ (Abstand höchstens ein Fünftel, mindestens
  0,5 € je 100 €), „über“ oder „unter der Branche“.

### Umstieg bestehender Firmen (`activate6`, `deactivate6`)

Beim Einschalten (oder Laden eines Spielstands auf Stufe 5) bleiben Wert, Konsens, Buchwert je Aktie, Note **und die
Abschreibung** gleich: Sachanlagen über dem oberen Rand von `avK` werden anteilig je Anlage als Geschäftswert
umgegliedert (gleiche Restdauer und Rate, also weiter planmäßig abgeschrieben); Kasse und Plan bleiben. Danach gelten
Mindestkasse, Reserve und die neuen Regeln für Erweiterung und Ersatz. Misslingt die Sprungprobe, wird der Zustand
zurückgesetzt (`e6fail`, Meldung an die Spielleitung). Ausschalten nimmt nur `p6` zurück; die Umgliederung bleibt.

### Messung

**accsim** (`--quartale 8 --sc 4 --acc 5 --b4 1`, vorher ohne, nachher mit `--p6 1`; Seed 7, Seed 11 in Klammern
nur wo abweichend). Letzte vier Quartale, % des Jahresumsatzes; Band der Branche in eckigen Klammern.

| Firma (Branche) | Sachanlagen vorher → nachher | AfA Sachanl. vorher → nachher | Invest. Sachanl. | Personal | Energie | Kasse (Tage) |
|---|---|---|---|---|---|---|
| KIES (Industrie) | 98,5 → 28,4 [20–34] | 12,8 → 3,9 | 16,3 → 5,4 [3–6] | 19,5 → 28,3 [26–34] | 7,7 → 2,5 [1–3] | 19 → 219 (Reserve Börsengang) |
| LIND (Technologie) | 352 → 14,2 [5–20] | 50,8 → 2,1 | 59,3 → 3,7 [2–6] | 14,9 → 36,8 [35–55] | 1,5 → 1,6 | 43 → 1353 (Reserve) |
| MOOR (Konsum) | 52,8 → 28,4 [15–40] | 6,6 → 3,6 | 11,8 → 5,8 [3–6] | 13,1 → 13,8 [10–18] | 5,6 → 0,6 [0,5–3] | 16 → 21 [20] |
| SAND (Logistik) | 51,6 → 36,2 [25–45] | 6,9 → 4,6 | 10,1 → 8,4 [4–8] | 28,2 → 32,1 [28–38] | 8,8 → 1,2 | 17 → 21 [20] |
| TANN (Energie) | 124,5 → 103,5 [60–140] | 15,1 → 9,7 | 29,6 → 17,6 [6–18] | 6,4 → 8,5 [5–12] | 8,1 → 2,8 [1–5] | 20 → 30 [30] |
| ULME (Pharma) | 270 → 30,9 [20–40] | 34,3 → 3,7 | 49,2 → 6,4 [4–8] | 12,4 → 22,7 [18–28] | 2,8 → 3,0 | 32 → 59 [60] |
| WEID (Grundstoffe) | 71,2 → 46,1 [30–60] | 9,2 → 5,4 | 13,7 → 9,2 [4–10] | 9,4 → 11,7 [8–16] | 11,2 → 3,2 [3–12] | 17 → 31 [30] |
| ERLE (Gesundheit) | 70,7 → 54,5 [35–70] | 9,3 → 6,1 | 13,5 → 10,2 [4–10] | 40,5 → 55,8 [50–62] | 3,6 → 1,0 | 17 → 26 [25] |

Seed 11 liegt in allen Zeilen innerhalb von 1 bis 3 Punkten daneben (Sachanlagen nachher 29,5 / 15,9 / 28,2 / 36,3 /
102,6 / 34,5 / 47,0 / 53,4 %). Abschreibungen insgesamt (mit Markterschließung und Entwicklung) 5,7 bis 14 %, vorher 6,6
bis 51 %. Umsatz je Mitarbeitendem Industrie 319 → 236 Tsd. €, Technologie 587 → 274 Tsd. €. Noten unverändert bis auf
KIES BBB− → BBB und WEID B+ → BB− (weniger Anlagen, mehr Kasse); 0 Auflagenbrüche, 0 Befunde der Invarianten, 0
Fehler in Haken (beide Seeds).

**Eigenkapitalquote:** bleibt mit 60 bis 97 % über dem Band (40 bis 60 %). Das ist im Modell nicht anders zu haben:
Das Eigenkapital ist die Einlage × 2.000 und der Umsatz folgt aus dem Wert (Eigenkapital zum Buchwert, KGV der
Branche), also ist Eigenkapital je Umsatz fest (Technologie etwa 5, Industrie etwa 1,1, Konsum etwa 0,45). Eine Quote
von 50 % hieße Schulden in Höhe des Eigenkapitals; bei Industrie wären das rund 6 Jahres-EBITDA, weit über dem
Kreditrahmen der Bank (3,5) und den Auflagen. Der Unterschied steckt jetzt sichtbar im Firmenwert (Industrie rund
55 % des Umsatzes, Technologie und Pharma 330 bis 430 %), nicht mehr in aufgeblähten Sachanlagen. Kasse über der
Mindestkasse haben nur die notierten Firmen (Reserve aus dem Börsengang).

**Umstieg** (`accsim --p6wechsel 4`, Seeds 7 und 11): 8 von 8 Firmen umgestellt, 0 Rückfälle, größte Änderung von Wert,
Konsens, Buchwert je Aktie und Note jeweils 0; umgegliederter Geschäftswert 0 bis 181 Mio. € je Firma (Technologie
am meisten, Energie und Gesundheit nichts); 0 Befunde danach. Test `firmacc7.test.js` prüft dazu die Abschreibung,
die Kasse und den Rückweg.

**firmsim** (`--years 1 --per 2`, 16 Seeds, Stufe 5 mit 4b, vorher ohne, nachher mit `firmAcc6`; gepaart je Seed,
Abstand der mittleren Rendite gegen Ehrlich in Prozentpunkten). Seed 3 bricht nachher in der Simulation ab (die feste
Folge der Kennungen in `firmsim.mjs` vergibt dort eine Spielerkennung doppelt, „bereits an einer Firma beteiligt“);
beide Seiten nutzen darum Seeds 1, 2, 4 bis 17.

| Strategie | vorher Median (besser in) / Mittel (SE) | nachher Median (besser in) / Mittel (SE) |
|---|---|---|
| Gierig | +5,0 (9/16) / +4,0 (5,7) | −10,5 (6/16) / −6,1 (6,6) |
| Holding | −1,7 (7/16) / +1,9 (5,9) | +6,9 (9/16) / −0,2 (7,4) |
| Anleihe + Pleite | 0,0 (8/16) / +1,8 (6,7) | −3,0 (7/16) / −3,8 (5,0) |
| Pump | +2,8 (10/16) / +8,0 (6,0) | −7,0 (6/16) / −4,5 (5,5) |
| Vorsichtig | +9,1 (11/16) / −1,2 (7,5) | −6,3 (6/16) / −7,1 (4,2) |

Ehrlich selbst: Median −7,3 → −6,4 %, Mittel −2,9 → −1,7 %. Keine Strategie liegt nachher im Mittel über ehrlichem
Spiel; Pleiten 1 von 30 (Holding), vorher 2 von 32 (Gierig) und 1 (Vorsichtig). Die erste Fassung der Reserve
(Regel 4, Wachstum mit der Reserve als ausgegeben) ergab Gierig +9,1 (SE 4,6) und Anleihe + Pleite +10,0 (SE 5,3)
gegen Ehrlich, bei 50 Mio. € Kasse und zugleich 39 Mio. € Schulden je gieriger Firma; deshalb die jetzige Regel.

**Prüfungen:** vier Test-Shards 0 Fehler (2.378 Tests), `smoke.mjs --timeout 1200` „alles in Ordnung“,
`soak.mjs --days 20 --seed 7` „Alle Invarianten erfüllt.“ (`test/soak-run.js` und `scripts/cryptovol.mjs` setzen
`firmAcc6` wie im Betrieb). Computerfirmen bitgleich mit und ohne Paket 6 (`firmacc7.test.js`).

### Offene Punkte nach Abschnitt 21

1. **Eigenkapitalquote** (siehe oben): Mit Eigenkapital aus Einlage × 2.000 und Umsatz aus dem Wert ist das Band nur
   über Schulden jenseits der Kreditauflagen erreichbar. Wer es erreichen will, muss das Verhältnis von Einlage,
   Maßstab und Umsatz ändern (größerer Umsatz je Einlage, also kleineres KGV der Spielerfirmen) oder die Gründung zum
   Teil mit einem Darlehen der Gründerbank finanzieren; beides berührt Wert und Rangliste.
2. **Firmenwert** ohne planmäßige Abschreibung braucht einen Werthaltigkeitstest (Abschreibung, wenn der Wert der Firma
   unter das Eigenkapital fällt); umgesetzt in Abschnitt 22.
3. **Firmengeschichte** (`story.js`) erzählt die Spielerfirma weiter als junges Unternehmen ohne Vorgeschichte (so
   von `firmgov.test.js` verlangt); zur Übernahme eines Mittelständlers passt eine kurze Vorgeschichte besser.
   Umgesetzt in Abschnitt 22.
4. **Firmenstufe „Startup“** (`firmgrowth.js`, Größenstufe nach Umsatz und Wert) heißt weiter so; die Rivalen-Beschreibung
   („…-Startup aus …“, `firmbot.js`) bleibt wegen `placemigrate.js`.
5. **Reserve aus dem Börsengang** bleibt ungenutzt, bis Dividende, Rückkauf, Zukauf oder Verluste sie verbrauchen; ein
   Beschluss „Reserve für Erweiterung freigeben“ wäre der nächste Schritt. Umgesetzt in Abschnitt 22.

## 22. Paket 7 – Werthaltigkeitstest des Firmenwerts, Firmengeschichte als Übernahme, Reserve freigeben

Drei offene Punkte aus Abschnitt 21 (2, 3 und 5). Schalter `firmAccWm` (mit Paket 6, Vorgabe an) für den Test; die
Freigabe der Reserve und die Firmengeschichte brauchen keinen eigenen Schalter.

### Werthaltigkeitstest (`firmacc.js impair6`, `accrules.WM_RULE`, `impairOf`)

Der Geschäfts- oder Firmenwert aus der Übernahme (Abschnitt 21, Regel 1) wird nicht planmäßig abgeschrieben. Wie nach
HGB (§ 253 Abs. 3, außerplanmäßige Abschreibung bei voraussichtlich dauernder Wertminderung) bzw. IFRS (IAS 36,
Impairment-Test des Goodwill) wird er geprüft; die Regeln sind für das Spiel vereinfacht und erfunden:

1. **Wann:** im Abschluss (`close4`, nach treasury5 und vor der Ergebnisverwendung) einmal je Geschäftsjahr zum
   vierten Quartal (`jahr`), außer der Reihe nach `lossQ` = 2 Verlustquartalen in Folge (Ergebnis vor Steuern im
   Hauptbuch, `verluste`) oder wenn der Wert der Firma um `drop` = 30 % unter dem Wert beim letzten Test liegt (beim
   ersten Test: der Kaufpreis, also das Eigenkapital der Eröffnung; `wert`).
2. **Vergleich:** Buchwert des Eigenkapitals im Hauptbuch (mit dem Firmenwert) gegen den **erzielbaren Betrag**: das
   Höhere aus dem Wert der Firma heute (`econ.valueOf` × Aktien, die Bewertung des Spiels) und dem Mittel der Werte zu
   den letzten `n` = 4 Abschlüssen (ein Geschäftsjahr; glättet Ausschläge des Kurses).
3. **Betrag:** die ganze Lücke Buchwert − erzielbarer Betrag (dieser nie unter 0), höchstens der Firmenwert, und nur,
   wenn die Lücke wesentlich ist (über `mat` = 5 % des Buchwerts). Nach der Buchung liegt das Eigenkapital also beim
   erzielbaren Betrag oder darüber; die Wertminderung löst nie selbst eine Insolvenz aus.
4. **Nie eine Zuschreibung** (wie § 253 Abs. 5 Satz 2 HGB und IAS 36.124 für den Goodwill).
5. **Buchung:** `WM` (Aufwand „Wertminderung Firmenwert“) an `AV_IMM`, Art `einmal`, die Anlagen mit `keep` werden
   anteilig gemindert (Vermerk `wm` je Anlage). Kein Geld; die Steuer rechnet mit dem Ergebnis ohne die Wertminderung
   (`closeQuarter`: Goodwill-Abschreibung steuerlich nicht abzugsfähig – im Spiel vereinfacht). Die Wertminderung steht
   im **berichteten** Ergebnis (`q.ni`, `q.wm`), nicht im bereinigten (`once`), also weder im Konsens noch im KGV.
6. **Wert, Note und Bewertung unverändert:** Der Buchwert ist mit kleinem Gewicht Anker der Bewertung
   (`bookAnchor`, Buchwert × übliches KBV). Damit der Abschluss den Wert nicht senkt, führt `pbRefWm` am Ende von
   `close4` das übliche KBV im Verhältnis der Wertminderung nach (Buchwert × KBV bleibt gleich). Die Note rechnet
   ihre Abschreibung-Näherung mit dem Eigenkapital vor der Wertminderung (`b.wmAdd`, `credit.js #earningsLedger`).
   Kleiner Rest: Der Rahmen der Kreditlinie hängt am Eigenkapital (`rcfMax`), Messung: Wert ±0,005 %.
7. **Meldungen:** Nachricht an die Inhaber (Anlass, erzielbarer Betrag, Buchwert, Betrag, „kostet kein Geld“), bei
   notierten Firmen ein Eintrag in der Chronik (`corporate`).

**Anzeige:** GuV-Zeile „Wertminderung Firmenwert“ nach den Abschreibungen; Gewinnbrücke mit eigener Zeile
„Wertminderung Firmenwert“ (vertraulich und grob öffentlich, getrennt von den übrigen Sondereffekten); Bilanz: Karte
„Werthaltigkeitstest Firmenwert“ (Firmenwert heute, Wertminderungen bisher, letzter Test mit Anlass und Ergebnis,
Erklärung), im Anlagenspiegel „nach Wertminderung um …“ und „keine planmäßige Abschreibung, jährlicher
Werthaltigkeitstest“. Ansicht `acc.wm`.

**Missbrauch:** Die Wertminderung senkt nur Buchwert und berichtetes Ergebnis. Sie spart keine Steuer, kostet kein
Geld, ändert weder Wert noch Note, und ohne Zuschreibung lässt sich kein Gewinn „zurückholen“. Günstiger wird danach
nur, was am Eigenkapital hängt (Lobbykosten, Rahmen der Kreditlinie); siehe offene Punkte.

### Firmengeschichte als Übernahme (`story.js`, `storydata.FIRM_STORY`)

Die Vorlage erzählt die Spielerfirma nicht mehr als junges Unternehmen ohne Vorgeschichte, sondern als Neugründung zur
Übernahme eines eingeführten, erfundenen Mittelständlers (`firmPrev`, fest je Kürzel): Name aus den erfundenen Marken
(`{Marke} GmbH`, `{Marke} {Sitz} GmbH`, `{Marke}-Betriebe GmbH`, nie der Name der neuen Firma), gegründet 8 bis 30
Jahre vor der Übernahme, ein bis zwei Schritte dazwischen. Gründungsgeschichte: Übernahme, Vorgeschichte des
Vorgängers, Übergang von Anlagen und Belegschaft, Ausblick. Weiter verboten: Genossenschaft, Generationswechsel,
Familienbetrieb, „Tradition“. `st.pre {name, year, milestones}`; die Ansicht stellt die Vorgeschichte vor die
Meilensteine aus dem Spielstand und ergänzt die Gründung um „Übernahme der …“. Für das Sprachmodell: Daten mit
`vorgaenger`, `vorgaengerGegruendet`, `uebernahmejahr`, `vorgeschichte`; erlaubte Jahre ab dem Gründungsjahr des
Vorgängers; Anweisung „Übernahme eines eingeführten Mittelständlers, kein Startup aus der Garage“. `firmgov.test.js`
prüft das (vorher: „keine Tradition, keine Genossenschaft“ für ein Startup). Im Offline-Bestand (`d-firma/netz.js`)
heißt der Rang im Beispiel „im ersten Jahr“ statt „Neugründung“. Interne Schlüssel bleiben (`status: 'startup'`,
Rivalen-Beschreibung „…-Startup aus …“ wegen `placemigrate.js`).

### Reserve freigeben (`firmacc.resRelease`, Aktion `firmRes`)

Vorstandsbeschluss in Finanzen → Kasse & Finanzierung (Karte „Reserve aus dem Börsengang“, nur notiert, nur Gründer): 25, 50,
75 oder 100 % der Reserve werden freigegeben, mit Erklärung und Rückfrage (nicht umkehrbar). Der Betrag bleibt in der
Kasse, zählt aber nicht mehr als Reserve: Über der Mindestkasse bezahlt er im nächsten Abschluss zuerst Erweiterungen
(statt eines Investitionskredits, Regel 4 und 5 aus Abschnitt 21) und tilgt Kredite, wie jede freie Kasse.
Nettoschulden und Note sahen die Reserve schon vorher als Kasse (Abschnitt 21, Regel 4); daran ändert die Freigabe
nichts. Vermerkt als Beschluss (`board`), Ansicht `acc.liq.p6.rel {sum, log}`. Die Simulation lässt Gierig und
Anleihe + Pleite die ganze Reserve sofort nach dem Börsengang freigeben (Missbrauchsprobe).

### Messung

**Werthaltigkeitstest im Lauf** (Probe mit `econ.valueOf`, 8 Quartale, Seed 7, 10 Branchen): 3 von 9 Firmen mit
Firmenwert abgeschrieben (Pharma 7,1, Grundstoffe 9,1 – der ganze Firmenwert –, Gesundheit 8,0 Mio. €), 0 Befunde
der Invarianten, 0 Fehler in Haken. Seed 11 mit 20 Firmen: Wert der Firma meist 3 bis 8 % über dem Eigenkapital,
je Quartal 2 bis 9 von 20 darunter; Wertminderungen bei 8 von 20 Firmen (1,5 bis 14,8 Mio. €). Wert der Aktie je
Firma mit und ohne Test gleich bis auf 1 Tsd. € bei 46 Mio. € (`rcfMax`).

**firmsim** (`--years 1 --per 2`, Seeds 1 bis 17, Stufe 5 mit 4b und Paket 6; gepaart je Seed, Abstand der mittleren
Rendite gegen Ehrlich in Prozentpunkten). Drei Läufe: vorher (Stand vor Paket 7), nur Test (Paket 7 ohne die
Freigabe durch die Bots) und nachher (Gierig und Anleihe + Pleite geben die ganze Reserve sofort nach dem
Börsengang frei). Seed 3 läuft inzwischen durch.

| Strategie | vorher | nur Test | nachher (mit Freigabe) |
|---|---|---|---|
| Gierig | −3,6 (8/17) / −2,8 (8,4) | −3,6 (8/17) / −3,7 (8,4) | −9,3 (6/17) / −3,8 (7,3) |
| Holding | −1,7 (8/17) / −1,0 (5,9) | −6,6 (8/17) / −1,5 (5,9) | +2,7 (9/17) / −1,0 (8,4) |
| Anleihe + Pleite | +2,7 (12/17) / +0,9 (4,4) | +2,7 (12/17) / +0,9 (4,4) | +7,1 (10/17) / +4,3 (6,2) |
| Pump | 0,0 (9/17) / 0,0 (6,0) | 0,0 (9/17) / 0,0 (6,0) | −9,2 (6/17) / −5,1 (4,7) |
| Vorsichtig | +6,4 (10/17) / −0,2 (6,4) | +6,4 (10/17) / −0,2 (6,4) | −4,2 (7/17) / −2,6 (5,8) |

Je Zelle Median (Seeds besser als Ehrlich) / Mittel (SE). Ehrlich selbst: Median 0,0 / +0,0 / +0,2 %, Mittel
−0,7 / −0,7 / +5,7 %.

- **Test allein** ändert fast nichts: gepaart gegen vorher Gierig −0,9 (SE 0,9), Holding −0,5 (SE 0,5), alle anderen
  Strategien und Ehrlich bitgleich. Die Wertminderung trifft wenige Firmen und ist kein Vorteil.
- **Freigabe:** Gierig und Anleihe + Pleite halten danach rund 3 bis 4 statt 50 Mio. € Kasse und 21 bis 23 statt 37
  bis 41 Mio. € Schulden (Tilgung aus der freien Kasse), Wachstum unverändert (0,13 bzw. 0,07). Der Lauf weicht dadurch
  auch für Firmen ohne Freigabe ab (Ehrlich gepaart +6,4, SE 3,9 – Rauschen der geänderten Folge). Gegen Ehrlich ändert
  sich Anleihe + Pleite um +3,4 Punkte (SE 5,9), Gierig um −0,1 (SE 7,2), also kein erkennbarer Vorteil. Auffällig:
  Anleihe + Pleite wird nach der Freigabe öfter per Fusion übernommen (13 statt 3 von 34 Firmen; diese im Mittel
  +17 %, die übrigen +5,6 %); siehe offene Punkte.
- Pleiten (Insolvenz) 1 von 204 Firmen in jedem Lauf; 0 Fehler in Haken.

### Prüfungen

Vier Test-Shards 0 Fehler (2.420 Tests: 600, 607, 643, 570), `smoke.mjs --timeout 1200` „alles in Ordnung“,
`soak.mjs --days 20 --seed 7` „Alle Invarianten erfüllt.“. `firmacc8.test.js`: Regel `impairOf`, Abschreibung nach
Einbruch des Werts (Betrag, Anlagenspiegel, Ansicht, Zeile der Gewinnbrücke; Kasse und Verlustvortrag gleich wie ohne
Test), keine Zuschreibung nach Erholung, Computerfirmen bitgleich mit und ohne Test, Freigabe der Reserve (Anteile,
Fehler, nur Gründer, Ansicht, nicht umkehrbar). `firmgov.test.js`: Firmengeschichte als Übernahme.

### Offene Punkte nach Abschnitt 22

1. ~~**Am Eigenkapital hängende Größen:** Lobbykosten und der Rahmen der Kreditlinie (`rcfMax`) richten sich nach dem
   Eigenkapital und sinken mit einer Wertminderung leicht.~~ Erledigt in Paket 8 (Abschnitt 23): Lobbykosten rechnen
   mit dem Eigenkapital vor der Wertminderung; der Rahmen der Kreditlinie sinkt bewusst weiter mit.
2. ~~**Bilder der Gründung** (`imagefirm.js`, Stufe 0) zeigen weiter einen kleinen Anfang (Werkstatt/Garage).~~ Erledigt
   in Paket 8: Stufe 0 zeigt den übernommenen kleinen Betrieb.
3. ~~**Firmenstufe „Startup“** (`firmgrowth.js`) heißt weiter so.~~ Erledigt in Paket 8: „Kleinbetrieb“.
4. ~~**Fusion nach der Freigabe:** Anleihe + Pleite wird nach der Freigabe öfter per Fusion übernommen (13 statt 3 von
   34).~~ Nachgemessen in Paket 8 (24 Seeds): kein Effekt der Freigabe, die Größe des Ziels rechnet bei Spielerfirmen
   jetzt aber mit dem Unternehmenswert.
5. **Erzielbarer Betrag** ist die Bewertung des Spiels (Kursniveau der Branche); ein eigener Barwert der geplanten
   Zahlungen (Nutzungswert nach IAS 36) wäre genauer, braucht aber eine Planung über mehrere Jahre.

## 23. Paket 8 – Bilder und Stufe „Kleinbetrieb“, Lobbykosten nach Wertminderung, Fusionsziele nach Unternehmenswert

Die offenen Punkte 1 bis 4 aus Abschnitt 22. Kein neuer Schalter; Computerfirmen bleiben bitgleich.

### Bilder der ersten Stufe (`imagefirm.js`, `imageprompt.js`, `art/v3/firma.js`, `art/hq.js`)

Stufe 0 der Firmenbilder zeigt nicht mehr Garage, Werkstatt im Hinterhof und Gründerteam, sondern den übernommenen
kleinen Betrieb: Werkstatt, Büro oder Werk eines eingeführten kleinen Mittelständlers in einem älteren Gewerbebau,
etwa ein Dutzend Beschäftigte, etwas in die Jahre gekommen, aber in Betrieb. Die Szenen der Stufe 0 passen dazu
(bewährtes, etwas altmodisches Produkt; Betriebsversammlung mit der neuen Geschäftsführung; kleiner Anbau statt
Spatenstich in der Garage; regionale Fachmesse; kleines Lager mit Handhubwagen). Interne Schlüssel bleiben (`garage`).
Ohne Schriftzüge, Marken und echte Flaggen, wie alle Bilder.

- **Fotos:** Die Beschreibung jedes Bildes beginnt mit der Szene; weicht der erste Satz der gespeicherten Beschreibung
  von der heutigen ab, gilt das Foto als veraltet und wird neu bestellt (`sync`). Das alte bleibt sichtbar, bis das
  neue da ist; auch ein von der Spielleitung verworfenes Foto mit alter Beschreibung wird neu bestellt.
- **Zeichnungen:** Firmensitz (`hq.js`, Ansicht „Kleiner Betrieb“) mit Werkhalle, Rolltor und Palette statt Fahrrad;
  3D-Firmensitz (`v3/firma.js`) mit zweistöckigem Bürobau, Werkhalle mit offenem Rolltor, Hof mit Lieferwagen, Paletten
  und Beschäftigten. Bildstile des Firmensitzes für Stufe 0 (`HQ_STYLES.garage`): Büro- und Werkstattbauten der 60er bis
  80er Jahre, Backsteinwerkstatt mit Büroflügel, umgebauter Hof als kleines Werk.
- Stufe 0 sieht nur eine nicht notierte Spielerfirma unter 60 Beschäftigten (`geo.firmStage`); die übernommene Firma
  hat mit Paket 6 meist mehr, die Bilder der Stufe 0 erscheinen also selten. Bilder vorher und nachher (Zeichnungen der
  Stufe 0 je Branche und Tageszeit, Übersicht und Wachstum auf Desktop und iPhone 13): `wibosim-bilder/paket8/`.

### Firmenstufe „Kleinbetrieb“ (`firmgrowth.TIERS`)

Die erste Firmenstufe heißt sichtbar „Kleinbetrieb“ statt „Startup“ (Stufenleiste, Hilfe, Einstellungen der
Spielleitung, Lieferkette ab Stufe, Bild des Firmensitzes `tierIdx`). Die Kennung bleibt `startup` (Spielstände,
Einstellungen), ebenso `status: 'startup'` und die Rivalen-Beschreibung „…-Startup aus …“ (`placemigrate.js`). Die
Startups der Computerwelt (eigenes Konzept) heißen weiter so.

### Lobbykosten nach Wertminderung (`firmmodel.lobbyCostOf`)

Lobbyarbeit kostet weiter 0,4 % des Eigenkapitals je Quartal, aber vor der Wertminderung des Firmenwerts
(`eq + wmAdd`): Eine Abschreibung ohne Zahlung macht Einfluss nicht billiger. Gilt für die Zahlung (`firmgov`) und die
Anzeige (`lobbyCost`). Der Rahmen der Kreditlinie (`rcfMax`) sinkt dagegen bewusst mit dem Eigenkapital: Eine Bank
sieht den gebuchten Buchwert, und weniger Kredit ist kein Vorteil, den man durch eine Wertminderung erzielt.

### Fusionsziele (`npchooks.targetSize`, `merger.js`, `corporate.js`)

**Messung vorher** (firmsim `--years 1 --per 2 --set '{"firmAcc":5,"firmAcc4b":true,"firmAcc6":true}'`, Stand vor
Paket 8 mit neuer Auswertung der Fusionsziele: Schwächezahl und ihre Teile, Gewicht als Ziel, Kasse, Schulden alle 5
Handelstage). 24 Seeds mit Freigabe der Reserve (Gierig und Anleihe + Pleite) und 12 Seeds mit abgeschalteter Freigabe
(`--no-release`):

| Anleihe + Pleite | mit Freigabe (24 Seeds, 48 Firmen) | ohne Freigabe (12 Seeds, 24 Firmen) |
|---|---|---|
| Ankündigungen / in Fusion aufgegangen | 8 / 5 | 3 / 1 |
| Schwäche Ø (billig, Note, verfehlt) | 0,18 (0,03 / 0,40 / 0,24) | 0,17 (0,04 / 0,37 / 0,23) |
| Gewicht als Ziel Ø | 0,521 | 0,493 |
| Börsenwert / Kasse / Schulden / Nettoschulden (Mio. €) | 91 / 34,9 / 26,4 / −8,5 | 92 / 59,9 / 32,6 / −27,3 |

Im selben Lauf mit Freigabe: Pump 12 / 4, Vorsichtig 6 / 4, Holding 6 / 2, Ehrlich 5 / 3, Gierig 4 / 1 (Gierig gibt die
Reserve ebenfalls frei). Ergebnis: Die „13 statt 3 von 34“ aus Paket 7 waren ganz überwiegend Zufall verschiedener
Läufe (firmsim ist je Seed nicht reproduzierbar). Anleihe + Pleite ist wegen der Anleihen schwächer benotet (Teil Note
0,40 gegen 0,06 bei Ehrlich) – mit und ohne Freigabe gleich. Die Freigabe ändert die Schwäche kaum; sie verschiebt nur
Kasse in Erweiterungen und Tilgung (Nettoschulden um rund 19 Mio. € höher), und das Gewicht steigt um 6 %.

**Was falsch war:** Die Größe des Ziels ging nur über den Börsenwert in die Auswahl ein. Eine Firma mit 60 Mio. € Kasse
war damit ein ebenso großes Ziel wie eine gleich bewertete Firma, die ihre Kasse ausgegeben hat – ein Käufer bezahlt
aber Eigenkapital plus Schulden und bekommt die Kasse dazu. Die Note (Nettoschulden / EBITDA) sah die Kasse schon
richtig.

**Änderung:** `targetSize` – bei Spielerfirmen der Unternehmenswert (Börsenwert + Nettoschulden einschließlich
Brückenfinanzierung, Kasse samt Reserve abgezogen; mindestens ein Viertel des Börsenwerts; Spielerbanken und Firmen
ohne Bilanz nach Börsenwert), bei Computerfirmen unverändert der Börsenwert. Gilt für die Auswahl der Fusionen
(`merger.announce`) und der Übernahmeangebote (`corporate.#pickTarget`). Test `merger.test.js`.

**Messung nachher** (gleiche Einstellungen, 24 Seeds, mit Freigabe; gepaart je Seed, Abstand der mittleren Rendite
gegen Ehrlich in Prozentpunkten; je Zelle Median (Seeds besser als Ehrlich) / Mittel (SE)):

| Strategie | vorher | nachher | Fusionen vorher → nachher (von 48) |
|---|---|---|---|
| Gierig | −2,0 (11/24) / +8,1 (8,4) | +6,0 (13/24) / +13,5 (8,6) | 1 → 4 |
| Holding | +3,6 (13/24) / +5,8 (6,5) | +3,3 (13/24) / +9,8 (6,4) | 2 → 4 |
| Anleihe + Pleite | −7,0 (8/24) / −1,3 (8,4) | −7,2 (9/24) / −4,4 (7,5) | 5 → 1 |
| Pump | +1,3 (12/24) / +4,8 (7,8) | −0,7 (11/24) / +6,6 (7,8) | 4 → 6 |
| Vorsichtig | −1,0 (12/24) / +3,9 (5,6) | −5,0 (9/24) / +3,1 (6,0) | 4 → 4 |
| Ehrlich (selbst, Rendite) | Median −4,6 %, Mittel −5,2 % (SE 6,0) | Median −6,6 %, Mittel −7,5 % (SE 5,6) | 3 → 2 |

WIBO-10 im Mittel +2,6 % (vorher) und +0,1 % (nachher). Gewicht als Ziel im Mittel nachher: Anleihe + Pleite 0,557,
Gierig 0,467, Holding 0,424, Pump 0,386, Ehrlich 0,377, Vorsichtig 0,362 (vorher 0,521 / 0,456 / 0,421 / 0,346 / 0,337 /
0,343): Firmen mit voller Kasse (Pump, Ehrlich, Nettoschulden um −42 Mio. €) werden etwas häufiger gewählt, die Note
bleibt der stärkste Grund für Anleihe + Pleite. Alle Unterschiede zwischen den Läufen liegen innerhalb einer
Standardabweichung; ein Vorteil durch die Freigabe der Reserve war schon vorher nicht messbar und ist es auch jetzt
nicht. Je eine Pleite (Anleihe + Pleite) in beiden Läufen.

### Wertminderungen in firmsim

firmsim zählt jetzt die Wertminderungen des Firmenwerts (Firmen, Buchungen, Summe, je Strategie) und zeigt sie im
Bericht („Wertminderung Firmenwert: …“), dazu je Firma `wmSum`, `wmN` und die Auswertung der Fusionsziele (`tgt`).

| Lauf | Firmen mit Wertminderung | Buchungen | Summe | je Strategie (Firmen von 48) |
|---|---|---|---|---|
| vorher, 24 Seeds | 138 von 288 | 138 | 2.243,6 Mio. € (Ø 16,3) | Gierig 22, Holding 19, Anleihe + Pleite 27, Pump 25, Vorsichtig 22, Ehrlich 23 |
| ohne Freigabe, 12 Seeds | 75 von 144 | 75 | 1.369,6 Mio. € (Ø 18,3) | (von 24) 11, 11, 13, 17, 9, 14 |
| nachher, 24 Seeds | 136 von 288 | 137 | 2.297,1 Mio. € (Ø 16,9) | 23, 19, 30, 23, 21, 20 |

Rund die Hälfte der Firmen schreibt im ersten Jahr einen Teil des Firmenwerts ab (im Mittel 16 bis 18 Mio. €), über
alle Strategien ähnlich häufig – vermutlich, weil der Kaufpreis der Übernahme oft über dem Wert liegt, den die Börse der Firma nach dem
Börsengang gibt. Das ist kein Vorteil (kostet kein Geld, ändert weder Wert noch Note), aber auffällig häufig; siehe
offene Punkte.

### Prüfungen

Vier Test-Shards 0 Fehler (2.430 Tests: 579, 613, 587, 651), `smoke.mjs --timeout 1200` „alles in Ordnung“,
`soak.mjs --days 20 --seed 7` „Alle Invarianten erfüllt.“ (WIBO-10 −28,9 % wie bisher). Neue oder geänderte Tests:
`imagegen11.test.js` (veraltete Beschreibung wird neu bestellt, altes Foto bleibt bis zum neuen, Stufe 0 ohne
Garage/Gründer/Startup), `hq.test.js` (Ansicht „Kleiner Betrieb“, `tierIdx` für „Kleinbetrieb“ und „Startup“),
`firmgrowth.test.js` (Bezeichnung „Kleinbetrieb“, Kennung `startup`), `firmacc8.test.js` (Lobbykosten vor
Wertminderung), `merger.test.js` (`targetSize`).

### Offene Punkte nach Abschnitt 23

1. ~~**Stufe 0 selten sichtbar:**~~ erledigt in Abschnitt 24 (Stufe „Kleiner Mittelstand“, Bild Stufe 0 für die ganze
   Stufe).
2. ~~**Wertminderungen häufig:**~~ erledigt in Abschnitt 24 (Ursache: Buchwert nach dem Börsengang; Nutzungswert,
   Nachprüfung und 10 % Wesentlichkeit).
3. ~~**Erzielbarer Betrag** als eigener Nutzungswert~~ erledigt in Abschnitt 24.
4. ~~firmsim je Seed reproduzierbar machen~~ erledigt in Abschnitt 24.

## 24. Paket 9 – Kleiner Mittelstand, Nutzungswert und Nachprüfung im Werthaltigkeitstest, firmsim mit festem Zufall

Paket 9 schließt die vier offenen Punkte aus Abschnitt 23.

### Firmenstufe 0: „Kleiner Mittelstand“

**Befund.** Die Gründung übernimmt einen bestehenden Betrieb; seine Größe folgt der Einlage. Bei der Mindesteinlage
(25.000 €, 50 Mio. € Eigenkapital im Firmenmaßstab) hat er je nach Branche rund 80 (Software) bis 220 (Grundstoffe)
Beschäftigte und 10 bis 120 Mio. € Jahresumsatz, bei 50.000 € doppelt so viel (Industrie 340 Beschäftigte, 81 Mio. €).
Nach den üblichen Größenklassen für Unternehmen (klein unter 50 Beschäftigten und 10 Mio. € Umsatz, mittel unter 250
Beschäftigten und 50 Mio. € Umsatz) ist das ein mittleres, bei mehr Einlage ein großes, nie ein kleines Unternehmen. Die
Bezeichnung „Kleinbetrieb“ passte dazu nicht, und das Bild zeigte wegen der Regel „Stufe 0 nur unter 60
Beschäftigten“ fast immer Stufe 1 („Kleines Büro“), obwohl die Firmenstufe 0 war.

**Änderung.**

1. Firmenstufe 0 heißt **„Kleiner Mittelstand“** (`firmgrowth.TIERS[0].label`); die Kennung `startup`,
   `status: 'startup'` und alle Texte über Computerfirmen („Startups“, „-Startup aus“) bleiben. Die Meldung beim
   Aufstieg lautet „… steigt in den Mittelstand auf“ bzw. „… in die Liga der Konzerne auf“.
2. **Bild = Firmenstufe:** `geo.firmStage` gibt für Spielerfirmen der Firmenstufe 0 immer Bild Stufe 0
   („Übernommener Betrieb“), danach Firmenstufe + 1 (Mittelstand 2, Konzern 3, Indexkandidat 4) – ohne Schwelle nach
   Beschäftigten und unabhängig von der Notierung. Ebenso `art/hq.js` (`hqStage`, Zeichnung) und `art/v3/firma.js`.
   Stufe 1 („Kleines Büro“) bleibt den Computerfirmen; `npcStage` ist unverändert (Computerfirmen bitgleich).
3. Die Beschreibungen der Fotos der Stufe 0 (Paket 8: übernommener Betrieb eines kleinen Mittelständlers) bleiben,
   damit keine Fotos neu bestellt werden.
4. Hilfe (Firmenstufe, Gründung), Einstellungen und `docs/BILDMODELL.md`, `docs/LIEFERKETTE.md` angepasst.

### Werthaltigkeitstest: warum so viele Wertminderungen

firmsim mit Diagnose je Test (`wt`: Wert der Firma, Mittel, Nutzungswert, Buchwert je Test; `found`: Eigenkapital,
Firmenwert, Umsatz und Beschäftigte bei der Gründung). Vorher-Lauf: 24 Seeds, ein Jahr, zwei Firmen je Strategie
(`--strats gierig,holding,anleihepleite,pump,vorsichtig,ehrlich --years 1 --seeds 24 --per 2 --set
'{"firmAcc":5,"firmAcc4b":true,"firmAcc6":true}'`):

1. **Bei der Gründung** liegt der Wert der Firma bei 1,01 bis 1,16 × Buchwert; der Kaufpreis ist also nicht zu hoch.
2. **Nach dem Börsengang** verdoppelt sich der Buchwert ungefähr (Erlös der neuen Aktien, Median 1,95 × Eigenkapital
   der Gründung), der Wert der Firma steigt nur auf etwa das 1,5-Fache: Der Erlös liegt als Kasse und Reserve in der
   Bilanz, die Bewertung des Spiels (Gewinn × KGV) rechnet ihn nur über die erwarteten Zinsen und Gewinne ein.
3. **Zum ersten Jahresabschluss** liegt der Wert der Firma im Median bei 0,82 × Buchwert (P10 0,53, P90 1,13), das
   Mittel der letzten vier Abschlüsse bei 0,81. Mit 5 % Wesentlichkeit schrieb deshalb gut die Hälfte ab: 156 von 288
   Firmen, Ehrlich 25 von 48 – unabhängig von der Strategie.
4. Wirtschaftlich ist die Wertminderung neutral: Die Renditen der Läufe mit und ohne neue Regeln sind für 287 von 288
   Firmen bitgleich (siehe unten).

### Änderung: Nutzungswert, Nachprüfung, 10 % Wesentlichkeit

Erzielbarer Betrag = das Höchste aus Wert der Firma heute, Mittel der letzten vier Abschlüsse und **Nutzungswert**
(`firmacc.viuFirm`, Regel `accrules.VIU_RULE`, Rechnung `accrules.viuOf`; Einstellung `firmAccViu`, Vorgabe an):

1. **Gewinn E** = erwarteter Jahresgewinn aus dem Konsens (4 × Konsens je Aktie × Aktien), **ohne den Aufschlag der
   eigenen Prognose** (`gbias` herausgerechnet): Eine optimistische Prognose hebt den Nutzungswert nicht.
2. **Trefferquote:** Haben die letzten (bis zu vier, mindestens zwei) Quartalsberichte die Erwartung verfehlt, wird E
   auf Σ Ergebnis / Σ Erwartung × 1,25 gekürzt (`real`). Verluste: kein Nutzungswert (0).
3. **Barwert:** fünf Planjahre mit dem erwarteten Wachstum der Firma (begrenzt auf −5 % bis +6 %), danach Endwert mit
   langfristigem Wachstum 0,3 × g + 2,1 % (0 bis 4,5 %); Zinssatz 1 / KGV + langfristiges Wachstum, KGV der Branche mit
   Wachstumsaufschlag beim neutralen Zins. Wächst die Firma wie langfristig, ist der Nutzungswert genau E × KGV.
4. **Obergrenze:** höchstens das 1,5-Fache (`mkt`) des Werts der Firma heute – sonst trüge der Nutzungswert auch einen
   Einbruch der Bewertung (Prüfung in `firmacc8.test.js`).
5. **Nachprüfung** (`WM_RULE.keep = 2`): Zum Jahresabschluss wird erst abgeschrieben, wenn die Lücke schon zum
   vorigen Quartalsabschluss bestand („voraussichtlich dauernd“). Eine neue Lücke wird vorgemerkt (Karte: „Lücke
   erstmals festgestellt, wird zum nächsten Quartalsabschluss nachgeprüft“) und zum nächsten Abschluss nachgeprüft
   (Anlass `folge`). Nach Verlustquartalen in Folge oder einem Einbruch des Werts um 30 % wird wie bisher sofort
   abgeschrieben. Dazu wird der erzielbare Betrag jetzt zu jedem Quartalsabschluss gerechnet (`wt.h`, `wt.low`).
6. **Wesentlichkeit** 10 % statt 5 % (`WM_RULE.mat`): Der Wert der Firma schwankt mit Kurs und Stimmung um mehr als
   5 %.
7. Karte „Werthaltigkeitstest Firmenwert“: Wert der Firma, Mittel, Nutzungswert und Buchwert als Liste, Erklärung
   mit allen Regeln; neuer Glossareintrag „Werthaltigkeitstest“.

Verworfen: Nutzungswert aus dem operativen Geschäft plus Kasse zum Nennwert – der Erlös des Börsengangs steckt über
die Zinsen schon im Konsens und würde doppelt gezählt (Ehrlich im Median 1,7 × Buchwert). Ebenso eine Kürzung nach
dem berichteten Gewinn der letzten vier Quartale (enthält die Quartale vor dem Börsengang mit weniger Aktien); die
Trefferquote rechnet je Aktie.

### firmsim mit festem Zufall und fester Uhr

Schon vorher waren zwei Läufe derselben Einstellung bitgleich (Zufall je Seed, Kennungen aus dem Seed, `Date.now`
ersetzt). Neu, nur in `scripts/firmsim.mjs`:

1. `new Date()` ohne Argument liest die künstliche Uhr (Unterklasse von `Date`); vorher lasen Regulierer, Jahreszahl
   der Firmen und Abspaltungen die echte Uhr.
2. **Zufall je Takt** (`tickRng`, sfc32): Vor jedem Takt wird der Zufall aus (Seed, Takt) neu gesetzt. Zwei
   Fassungen der Regeln ziehen damit in jedem Takt dieselben Zufallszahlen, auch wenn eine Regel zusätzliche zieht
   (gemeinsame Zufallszahlen); Unterschiede bleiben auf ihre Folgen beschränkt.
3. Prüfung: zwei Läufe gleicher Einstellung bitgleich (`cmp` der JSON-Ausgaben). Vorher gegen nachher (beide mit dem
   neuen firmsim) haben 287 von 288 Firmen dieselbe Rendite; die eine Ausnahme ist eine nicht notierte Firma (unten).

### Messung (firmsim, 24 Seeds, ein Jahr, je Strategie 48 Firmen)

Vorher (Spielstand vor Paket 9, neues firmsim) und nachher; gepaart je Seed gegen „Ehrlich verkaufen“, Median
(Seeds besser als Ehrlich) / Mittel (Standardfehler) in Prozentpunkten:

| Strategie | vorher | nachher | Wertminderungen vorher | nachher |
|---|---|---|---|---|
| Gierig | −2,1 (11/24) / +3,4 (8,2) | +0,6 (12/24) / +3,7 (8,2) | 29 (639,2 Mio. €) | 8 (205,8 Mio. €) |
| Holding | +11,4 (17/24) / +13,7 (6,6) | +11,4 (17/24) / +13,7 (6,6) | 20 (252,7) | 6 (84,2) |
| Anleihe + Pleite | −10,5 (7/24) / −5,2 (6,1) | −10,5 (7/24) / −5,2 (6,1) | 33 (734,3) | 13 (304,1) |
| Pump | −0,1 (12/24) / −2,8 (7,0) | −0,1 (12/24) / −2,8 (7,0) | 30 (531,3) | 9 (212,2) |
| Vorsichtig | +1,5 (13/24) / +7,6 (6,9) | +1,5 (13/24) / +7,6 (6,9) | 19 (269,3) | 6 (103,2) |
| Ehrlich (Rendite) | −8,2 % / −9,6 % (5,4) | −8,2 % / −9,6 % (5,4) | 25 (486,1) | **5 (124,3)** |
| alle | | | 156 von 288, 158 Buchungen, 2.913,0 Mio. € | 47 von 288, 49 Buchungen, 1.033,9 Mio. € |

1. **Wertminderungen** im ersten Jahr: Ehrlich 5 von 48 (10 %, Ziel unter 15 %), alle 47 von 288 (16 %, vorher 54 %).
   Anlass: 47 × Jahresabschluss, 2 × Einbruch des Werts (wie vorher); 34 Jahresabschlüsse mit vorgemerkter Lücke.
2. **Treffen die Schwachen:** Rendite der Firmen mit Wertminderung P10/P50/P90 −58 / −34 / −16 % (vorher −46 / −21 /
   −2 %), der Firmen mit Firmenwert ohne Wertminderung −31 / −6 / +30 %. Utilities haben keinen Firmenwert (0 von 30).
3. **Renditen unverändert:** Die Wertminderung kostet kein Geld; nur eine Firma weicht ab (Gierig, Seed 9, nicht
   notiert: +8,6 % statt −5,4 %), weil der Beteiligungswert einer nicht notierten Firma der Buchwert je Aktie ist
   (`firm.js` `#unitPrice`) – dort senkt eine Wertminderung den Beteiligungswert (siehe offene Punkte).
4. **Leitplanke:** Keine Strategie schlägt Ehrlich signifikant; Gierig im Mittel +3,7 (SE 8,2), Median +0,6 bei 12 von
   24 Seeds; Holding +13,7 (SE 6,6, rund 2 SE, wie vorher und unabhängig von dieser Änderung).
**Zwei Jahre** (12 Seeds, je Strategie 24 Firmen; vorher 34,9 min, nachher 34,0 min). Über zwei Jahre laufen die
Fassungen auseinander (nur 34 von 144 Firmen mit gleicher Rendite, WIBO-10 −10,8 gegen −9,0 %): Eine Wertminderung
ändert über Lobbykosten und Bezugsgrößen den weiteren Verlauf. Gepaart gegen Ehrlich wie oben:

| Strategie | vorher | nachher | Firmen mit Wertminderung vorher | nachher |
|---|---|---|---|---|
| Gierig | −34,5 (4/12) / −25,5 (10,3) | −29,5 (4/12) / −24,8 (10,0) | 14 (359,3 Mio. €) | 10 (279,9 Mio. €) |
| Holding | +9,6 (7/12) / −1,4 (10,8) | +11,7 (7/12) / +1,0 (10,7) | 14 (210,3) | 7 (135,6) |
| Anleihe + Pleite | −17,2 (1/12) / −25,1 (7,9) | −20,5 (2/12) / −24,7 (8,2) | 18 (480,1) | 15 (356,9) |
| Pump | −23,1 (1/12) / −30,0 (7,7) | −21,5 (1/12) / −25,8 (7,5) | 17 (329,1) | 11 (246,4) |
| Vorsichtig | +0,1 (6/12) / −14,1 (9,4) | −7,5 (5/12) / −13,8 (9,2) | 15 (297,0) | 12 (225,5) |
| Ehrlich (Rendite) | +4,8 % / +6,6 % (8,4) | +3,6 % / +4,3 % (8,7) | 11 (305,0) | 7 (204,4) |
| alle | | | 89 von 144, 125 Buchungen, 1.980,9 Mio. € | 62 von 144, 82 Buchungen, 1.448,8 Mio. € |

Im ersten Jahr 26 statt 77 Firmen mit Wertminderung (Ehrlich 2 statt 8 von 24), im zweiten 45 statt 33: Lücken, die
bestehen bleiben, werden später abgeschrieben (Anlässe nachher: 40 × Jahresabschluss, 7 × Nachprüfung, 35 × Einbruch des
Werts; vorher 98 / – / 27). Keine Strategie schlägt Ehrlich über zwei Jahre; Holding +1,0 (SE 10,7).

### Prüfungen

Vier Test-Shards 0 Fehler (2.441 Tests: 604, 651, 569, 617), `smoke.mjs --timeout 1200` „alles in Ordnung“,
`soak.mjs --days 20 --seed 7` „Alle Invarianten erfüllt.“ (WIBO-10 −28,9 % wie bisher). Neue oder geänderte Tests:
`firmacc9.test.js` (neu: Rechnung des Nutzungswerts, ohne Prognose-Aufschlag, Kürzung nach verfehlten Erwartungen,
Verluste; mäßiger Rückgang des Werts ohne Wertminderung, ohne Nutzungswert mit; Nachprüfung zum Folgeabschluss),
`firmacc8.test.js` unverändert grün (Einbruch des Werts schreibt weiter ab), `hq.test.js` und `firmgrowth.test.js`
(Bezeichnung „Kleiner Mittelstand“, Bild Stufe 0 auch mit 390 Beschäftigten und notiert, Computerfirmen unverändert),
`imagegen11.test.js` (Firmenszenen der Stufe 0 auch für eine notierte Firma der Firmenstufe 0).

### Offene Punkte nach Abschnitt 24

1. ~~**Nicht notierte Firmen:** Ihr Beteiligungswert ist der Buchwert je Aktie; eine Wertminderung des Firmenwerts senkt
   ihn (und die Rangliste) unmittelbar, anders als bei notierten Firmen.~~ Erledigt in Paket 10 (Abschnitt 25): Die
   Wertminderung geht über acht Quartalsabschlüsse verteilt in den Anteilswert ein („Anteilswert abfedern“).
2. **Buchwert nach dem Börsengang:** Der Erlös hebt den Buchwert stärker als den Wert der Firma (Abschnitt 24,
   Befund 2). Der Nutzungswert gleicht das für gesunde Firmen aus; ob die Bewertung des Spiels die Kasse aus dem
   Börsengang höher ansetzen sollte, bleibt offen.
3. **Änderungsprotokoll:** Der Eintrag 0.253.0 in `changelog.js` nennt die Stufe noch „Kleinbetrieb“; ein neuer
   Eintrag für Paket 9 fehlt (in diesem Paket nicht angefasst).

## 25. Paket 10 – Anteilswert nicht notierter Firmen nach einer Wertminderung („Anteilswert abfedern“)

Offener Punkt 1 aus Abschnitt 24. Entscheidung der Spielleitung: Der Anteilswert soll nach einer Wertminderung des
Firmenwerts nicht auf einen Schlag fallen. Schalter `firmAccWmSoft` (Vorgabe an); Computerfirmen und notierte
Spielerfirmen bleiben bitgleich.

### Befund

Der Beteiligungswert einer nicht notierten Spielerfirma ist der Buchwert je Aktie (`firm.js #unitPrice`). Eine
Wertminderung des Firmenwerts (Abschnitt 22) senkt den Buchwert sofort um den ganzen Betrag, ohne dass Geld fließt; bei
notierten Firmen ändert sie den Kurs nicht (`pbRefWm`). Für den Gründer einer nicht notierten Firma fiel damit der
Beteiligungswert (Depotwert, Rangliste, Rückblick) an einem Abschluss um bis zu ein Drittel, obwohl sich an Kasse,
Gewinn und Wert der Firma nichts geändert hatte.

### Regel (`accrules.WM_SOFT`, `softOf`; `firmacc.softStake`)

> Bei einer nicht notierten Firma geht eine Wertminderung des Firmenwerts je Quartalsabschluss zu einem Achtel in den
> Anteilswert ein; nach acht Abschlüssen gilt wieder der Buchwert je Aktie.

1. **Vormerken:** Bucht der Werthaltigkeitstest eine Wertminderung `x`, während die Firma nicht notiert ist, wird sie in
   `acc.p6.soft` vorgemerkt (`{ x, n: 0, day }`). Notierte Firmen merken nichts vor (ihr Wert ist der Kurs).
2. **Abbauen:** Zu Beginn jedes Quartalsabschlusses (`close4`, vor dem Test) steigt `n` um eins; Einträge mit
   `n ≥ 8` fallen heraus (`ageSoft`). Noch nicht durchgereicht ist Σ x × (1 − n / 8) – wie eine planmäßige
   Abschreibung über zwei Jahre.
3. **Anteilswert** = Buchwert des Eigenkapitals + noch nicht durchgereichter Teil, dieser höchstens die Summe der
   Wertminderungen an der Bilanz (`bs.wmAdd`). Mehr als der Buchwert vor der Wertminderung zählt also nie, und weil die
   Wertminderung weder Kasse noch Steuer noch Gewinn ändert, liegt der Anteilswert nie über dem Buchwert, den die Firma
   ohne Wertminderung hätte.
4. **Wo:** `#unitPrice` (Beteiligungswert, Depotwert, Rangliste über `equityOf`, Saisonstand `rebase`, Wert in
   firmsim) und die Ausgabepreise vor dem Börsengang: **Einstieg eines Mitgründers** (`firm.join`) und **Nachschuss**
   (`firmmarket.topUp`) zum Anteilswert je Aktie. Sonst bekäme der Einsteiger Aktien zum niedrigeren Buchwert, die
   sofort zum höheren Anteilswert zählen – auf Kosten der übrigen Inhaber. Mit dem Anteilswert bleibt der Wert je Aktie
   beim Einstieg gleich (Test).
5. **Nicht:** Die **Auflösung** zahlt weiter den Buchwert (abzüglich 5 %) aus – ausgezahlt wird, was in der Bilanz
   steht. Ein Ausstieg über die Auflösung senkt den Wert also um den noch verteilten Teil; das ist kein Vorteil.
   Buchhaltung, Bewertung, Note, Lobbykosten, Konsens und Kurs der Schattenaktie (`s.last`) sind unverändert.

**Verworfen: Obergrenze beim erzielbaren Betrag des letzten Tests.** Vorgeschlagen war, den Anteilswert auf den
erzielbaren Betrag des letzten Tests zu begrenzen, wenn dieser über dem Buchwert liegt. Der Test schreibt aber genau
die Lücke Buchwert − erzielbarer Betrag ab (höchstens den Firmenwert); nach der Buchung ist der Buchwert also gleich dem
erzielbaren Betrag oder höher. Die Obergrenze wäre deshalb immer der Buchwert selbst und höbe die Abfederung ganz auf.
Ebenso eine Obergrenze beim heutigen Wert der Firma (`econ.valueOf`): Er liegt nach einem Anlass „Wert“ unter dem
erzielbaren Betrag. Die Obergrenze ist deshalb der Buchwert vor der Wertminderung (`eq + wmAdd`, wie
`firmmodel.lobbyCostOf`); dass eine dauerhaft schwache Firma beim Buchwert ankommt, sichert der Abbau über acht
Abschlüsse.

### Anzeige

- **Übersicht** (Kennzahl „Dein Beteiligungswert“): „Darin … Wertminderung des Firmenwerts, verteilt über 8
  Quartalsabschlüsse (noch …).“; bei „Buchwert je Aktie“ zusätzlich „Anteilswert … €“; im Bereich Inhaber die Formel
  mit Anteilswert und Buchwert je Aktie und die ganze Erklärung (`#firmSoftNote`). Gefahrenzone: Auflösung zum
  Buchwert „ohne den noch verteilten Teil der Wertminderung“ (auch in der Rückfrage).
- **Bilanz**, Karte „Werthaltigkeitstest Firmenwert“: Buchwert des Eigenkapitals heute, noch nicht verteilte
  Wertminderung, Anteilswert der Inhaber und die Erklärung (`#firmWmSoft`); im Schlusstext „Vor dem Börsengang geht sie
  über 8 Quartalsabschlüsse verteilt in den Anteilswert der Inhaber ein.“
- **Depot:** unter der Aufteilung „Firmenbeteiligung …: Nach der Wertminderung des Firmenwerts zählt dein Anteil noch …
  über dem Buchwert …“ (`portfolio.firmSoft`, `firm.softOf`).
- **Finanzierung vor dem Börsengang:** Nachschuss zum Anteilswert je Aktie, solange verteilt wird; Einladung und Hilfe
  der Mitgründer entsprechend.
- **Hilfe:** Abschnitt „Maßstab und Beteiligungswert“, Glossar „Werthaltigkeitstest“ (Wirkung) und neuer Eintrag
  „Beteiligungswert“. Die Unternehmer-Rangliste wertet nur notierte Firmen und ist nicht betroffen.

Bilder vorher und nachher (Industrie, Seed 7, Einbruch des Werts auf ein Viertel bis zur Wertminderung von 27,9 Mio. €,
dann ein Abschluss mit erholtem Wert; Übersicht, Bilanz und Depot auf Desktop 1280 und iPhone 13):
`wibosim-bilder/paket10/`. Beteiligungswert der Gründerin vor dem Einbruch 50.837
Depot-€; vorher steht er nach der Buchung bei 37.825 Depot-€, nachher nach der Buchung bei 51.776 und nach dem nächsten Abschluss bei 50.904 Depot-€ (Buchwert
38.697).

### Messung (firmsim, 24 Seeds, ein Jahr, je Strategie 48 Firmen)

`--strats gierig,holding,anleihepleite,pump,vorsichtig,ehrlich,ausschuetter,hinundher --years 1 --seeds 24 --per 2
--set '{"firmAcc":5,"firmAcc4b":true,"firmAcc6":true}'`. Neu im Vergleich: „Startup schüttet aus“ (`ausschuetter`) und
„Nachschuss + Ausschüttung“ (`hinundher`) bleiben nicht notiert (am Ende 46 bzw. 44 von 48 Firmen nicht notiert) –
das Szenario, in dem die Abfederung wirkt. Vorher (Stand 0.254.0) und nachher; gepaart je Seed gegen „Ehrlich
verkaufen“, Median (Seeds besser als Ehrlich) / Mittel (Standardfehler) in Prozentpunkten:

| Strategie | vorher | nachher | Firmen mit Wertminderung |
|---|---|---|---|
| Gierig | +0,7 (14/24) / +8,1 (8,3) | +0,7 (14/24) / +8,7 (8,2) | 10 (216,3 Mio. €) |
| Holding | +6,4 (15/24) / +10,4 (5,7) | +6,4 (15/24) / +10,4 (5,7) | 3 (51,8) |
| Anleihe + Pleite | −0,8 (11/24) / +3,3 (6,2) | −0,8 (11/24) / +3,3 (6,2) | 7 (159,9) |
| Pump | −9,0 (10/24) / +2,0 (6,4) | −9,0 (10/24) / +2,0 (6,4) | 8 (142,9) |
| Vorsichtig | +0,5 (12/24) / +3,0 (6,9) | +0,5 (12/24) / +3,0 (6,9) | 10 (151,0) |
| Startup schüttet aus (nicht notiert) | +13,8 (18/24) / +13,8 (6,7) | +16,3 (18/24) / +15,1 (6,7) | 4 (36,5) |
| Nachschuss + Ausschüttung (nicht notiert) | +5,7 (13/24) / +7,2 (7,7) | +13,1 (17/24) / +10,3 (7,6) | 9 (148,6) |
| Ehrlich (Rendite) | −5,5 % / −8,7 % (5,4) | −5,5 % / −8,7 % (5,4) | 4 (66,5) |
| alle | | | 55 von 384, 57 Buchungen, 973,6 Mio. € (vorher und nachher gleich) |

1. **Bitgleich bis auf den Endwert:** 370 von 384 Firmen haben dieselbe Rendite. Die 14 übrigen sind nicht notierte
   Firmen mit einer Wertminderung im Lauf (9 × Nachschuss + Ausschüttung, 4 × Startup schüttet aus, 1 × Gierig); bei
   allen sind Auszahlungen, Dividenden und Steuern gleich, nur der Beteiligungswert am Ende des Jahres liegt um den noch
   nicht verteilten Teil höher (je Firma +12 bis +27 Punkte). Gepaart nachher gegen vorher: Nachschuss + Ausschüttung
   +3,1 (SE 0,9), Startup schüttet aus +1,3 (SE 0,6), Gierig +0,6 (SE 0,6), alle anderen 0. Kein Geld fließt anders;
   der Unterschied verschwindet mit dem Abbau binnen acht Abschlüssen (die Auflösung zahlt den Buchwert).
2. **Kein Vorteil durch Wertminderungen:** Die Zahl der Wertminderungen ist gleich (Regeln des Tests unverändert), und
   der Anteilswert liegt nie über dem Buchwert ohne Wertminderung – wer eine Wertminderung herbeiführt, verliert
   weiter, nur langsamer. Einstieg und Nachschuss zum Anteilswert verhindern Gewinne auf Kosten der Mitgründer (Test).
3. **Leitplanke:** Keine der fünf notierten Strategien ändert sich. „Startup schüttet aus“ lag schon vorher rund 2 SE
   über Ehrlich (+13,8, SE 6,7) und liegt nachher bei +15,1 (SE 6,7, 2,3 SE); der Abstand stammt aus den Ausschüttungen
   ohne Börsengang (Ehrlich verliert im Mittel 8,7 %), nicht aus dieser Änderung, die ihn um 1,3 Punkte hebt (siehe
   offene Punkte). „Nachschuss + Ausschüttung“ +10,3 (SE 7,6, 1,4 SE).
4. 0 Fehler in Haken, keine Insolvenz; Dauer 113 bzw. 103 min (Rechner geteilt).

### Prüfungen

Vier Test-Shards 0 Fehler (2.446 Tests: 628, 590, 637, 591), `smoke.mjs --timeout 1200` „alles in Ordnung“,
`soak.mjs --days 20 --seed 7` „Alle Invarianten erfüllt.“ (WIBO-10 −28,9 % wie bisher). Neuer Test
`firmacc10.test.js`: Regel `softOf` (je Abschluss ein Achtel, mehrere Wertminderungen, nie negativ); nicht notierte
Firma nach einem Einbruch des Werts – Buchwert fällt um die Wertminderung, Anteilswert nicht, danach je Abschluss um
ein Achtel bis genau zum Buchwert nach acht Abschlüssen, höchstens `eq + wmAdd`, Ansichten (Bilanzkarte, Übersicht,
Depot); Nachschuss und Einstieg zum Anteilswert (Wert je Aktie gleich, Gründer nicht verwässert), Auflösung zum
Buchwert; notierte Firma ohne Vormerkung, Beteiligung zum bereinigten Kurs wie bisher; Computerfirmen bitgleich und
Hauptbuch (Eigenkapital, Kasse, Wertminderung) gleich mit und ohne Schalter.

### Offene Punkte nach Abschnitt 25

1. **„Startup schüttet aus“ über Ehrlich:** schon vor Paket 10 rund 2 SE besser (Median +13,8, 18 von 24 Seeds), nach
   Paket 10 2,3 SE. Ursache sind die Ausschüttungen vor dem Börsengang bei schwachem Jahr für notierte Firmen, nicht die
   Abfederung; über zwei Jahre nachmessen.
2. **Endwert in firmsim:** Der Beteiligungswert am Ende eines Laufs enthält den noch nicht verteilten Teil. Für
   Vergleiche über einen Lauf hinaus wäre ein zweiter Endwert zum Buchwert (Auflösungswert) sinnvoll.
3. Aus Abschnitt 24 offen: Buchwert nach dem Börsengang (Punkt 2) und der Eintrag im Änderungsprotokoll (Punkt 3; auch
   Paket 10 hat keinen eigenen Eintrag, `changelog.js` ist in diesem Paket nicht angefasst).

## 26. Anteilswert nicht notierter Firmen nahe am Marktwert (Balancing-Paket D)

**Warum:** Vor dem Börsengang zählte allein der Buchwert. Er wuchs jedes Quartal um den Gewinn und kannte weder Zinsen noch
Konjunktur noch Schwankung. Eine Firma, die nie an die Börse ging, kannte damit kaum Marktrisiko und schlug „Ehrlich“
in einem Teil der Messungen nach zwei Jahren deutlich, in anderen nicht (Messwerte: BALANCING.md, Abschnitt 68).

**Regel** (`src/firmvalue.js`, Schalter `firmMarketValue`):

    Anteilswert (alle Aktien) = 0,25 × Buchwert + 0,75 × d × Marktwert

- **Buchwert:** Eigenkapital, nach einer Wertminderung mit dem noch verteilten Teil (Abschnitt 25 gilt weiter, aber nur für
  dieses Viertel). Das Hauptbuch und alle Berichte bleiben unverändert.
- **Marktwert:** innerer Wert nach denselben Regeln wie bei notierten Firmen (`econ.valueOf`). Dazu kommt täglich eine dauerhafte
  Schwankung (`dayNoise`): der gemeinsame Teil folgt den Aktien der Branche, der Rest ist eigen. Im Mittel neutral.
- **d** (`pf.mv.d`): Abgleich je Firma. Er wird so gesetzt, dass der Anteilswert nie springt: bei der Gründung genau die Einlage,
  beim Laden eines älteren Spielstands genau der bisherige Wert, bei Einstieg, Nachschuss und Ausschüttung genau um den gezahlten
  Betrag verändert. Dazwischen steht er fest.

**Zahlungen zwischen Inhabern und Firma:** Neues Geld hebt den Marktwert höchstens um sich selbst (`gainK`), eine Ausschüttung
senkt ihn mindestens um sich selbst (`lossK`). Kreise aus Nachschuss und Ausschüttung schaffen also auch keinen versteckten Wert,
der erst beim Börsengang zählt. Der Einstieg eines Mitgründers verwässert niemanden.

**Auflösung:** Es gibt den kleineren Betrag aus Buchwert (ohne verteilten Teil) und Anteilswert, abzüglich 5 % Kosten. Mit
`firmMarketValue` = aus gilt die alte Regel (reiner Buchwert).

**Börsengang:** Ab der Erstnotiz zählt wie bisher der Kurs. Notierte Spielerfirmen leihen sich Geld 0,5 Prozentpunkte günstiger
(`firmListedKdPp`): offengelegte Zahlen senken das Risiko der Gläubiger.

Tests: `balancing68.test.js` (kein Sprung bei Gründung und Laden, Einstieg und Nachschuss neutral, Auflösen nie über Anteilswert,
Kreis ohne Marktwertgewinn, tägliche Schwankung), `firm.test.js`, `firmacc10.test.js` (Buchwertteil).
