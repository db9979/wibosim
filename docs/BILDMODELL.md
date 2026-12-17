# Bildmodell: Fotos zu Meldungen

Stufe 1: Meldungen der Nachrichtenliste bekommen ein Foto von einem Bildmodell statt der gezeichneten Szene. Zeitung,
Firmensitze sowie Karte und Orte haben schon Schalter in den Einstellungen, erzeugen aber noch keine Bilder (folgt).

Das Spiel braucht das Bildmodell nie: Ist es aus, nicht erreichbar, zu langsam, über dem Stundenbudget, die Sicherung
ausgelöst, die Datei unbrauchbar oder ein Bild verworfen, zeigt das Spiel wie bisher die gezeichneten Bilder (`public/js/art`).

Code: `server/src/imagegen.js` (Dienst), `server/src/imageprompt.js` (Beschreibung), `server/src/routes/imagegen.js` (Routen),
`server/public/js/adminbild.js` (Admin-Bereich), `server/public/js/art/ill.js` (Anzeige im Spiel). Tests: `server/src/imagegen.test.js`.

## Ablauf

1. Eine Meldung erscheint in der Nachrichtenliste (`game.addNews`, nur sichtbare Meldungen; unsichtbare echte Meldungen
   bekommen kein Bild). Ist das Bildmodell an und die Art „Meldungen“ eingeschaltet, kommt ein Auftrag in die Warteschlange.
2. Die Warteschlange arbeitet **eine Anfrage zur Zeit** ab, nach Vorrang (Testbild, Neu erzeugen, Meldungen, später Zeitung,
   Firmensitze, Orte). Aufträge älter als zwei Stunden verfallen, höchstens 40 warten.
3. Aus der Meldung wird der Szenenplan berechnet wie im Spiel (`newsSpec` und `planScene`, Variante 0) und daraus die
   Beschreibung (`imageprompt.js`).
4. Anfrage `POST <Endpunkt>/images/generations` mit `{model, prompt, size, n: 1, response_format: 'b64_json'}` und
   `Authorization: Bearer <Schlüssel>`, falls einer eingetragen ist. Zeitlimit über `AbortSignal`, keine Weiterleitungen.
5. Antwort: `data[0].b64_json` oder `data[0].url`. Eine Adresse wird nur geladen, wenn sie auf denselben Rechner und Port
   zeigt wie der Endpunkt (sonst abgelehnt), mit Größengrenze.
6. Prüfen und umrechnen: `inspectImage` (Signatur, Aufbau, nur PNG/JPEG/WebP, keine HTML-/SVG-Zeichen, höchstens 12 MB),
   Kantenlänge 64 bis 4096 Pixel, dann mit resvg mittig füllend auf **960 × 540** zugeschnitten und mit jpeg-js als JPEG
   (Qualität 82) neu kodiert. Metadaten fallen dabei weg.
7. Optional Prüfmodell (siehe unten). Abgelehnt → einmal neu mit anderer Bildaufteilung, dann bleibt das gezeichnete Bild.
8. Speichern in der Tabelle `genimages`. Die Meldung bekommt `gimg = '<sha256>.jpg'` und `gtod` (Tageszeit/Wetter der
   Beschreibung), der Spielstand wird als geändert markiert, alle Browser bekommen `{type: 'newsImg', id, gimg, gtod}`.

## Beschreibung (Prompt)

- Englisch, Stil Pressefoto, fotorealistisch und lebendig.
- Nur aus festen Wörterbüchern: Motiv (`MOTIF_EN`, alle 143 Motive), Umgebung (`BG_EN`), Tageszeit und Wetter (`TOD_EN`,
  für Innenräume das Licht durch die Fenster), Bildausschnitt und Stimmung des Szenenplans.
- **Nie** Schlagzeile, Meldungstext, Quelle oder Link – weder das Original eines echten Feeds (das steht ohnehin nur im
  Admin-Protokoll, `wibonews.js`) noch die Wiborien-Fassung. Auch keine Orts- oder Firmennamen aus Wiborien (das Modell
  würde sie als Schrift ins Bild setzen).
- Fester Anhang: realistische Proportionen und Licht, erfundener Ort, **keine Schrift, keine Buchstaben, keine Zahlen, keine
  Logos, keine Markennamen, keine Flaggen, keine Wappen, keine erkennbaren echten Personen, kein Wasserzeichen**.
- Motive, die von Natur aus Schrift tragen (Kurstafel, Anzeigetafel, Zeitungen, Preistafel), werden ohne lesbare Zeichen
  beschrieben; Fahnen als leere Fahnenmasten bzw. einfarbige Schals.
- Die fertige Beschreibung läuft durch die Prüfung auf Namen der echten Welt (`kicheck.js` `REAL`: Märkte, Orte, Marken).
  Bei einem Treffer gilt eine neutrale Ersatzbeschreibung (Stadtplatz mit Brunnen). Ein Test prüft alle Motive in allen
  Umgebungen und Tageszeiten.

## Einstellungen

Im Admin-Bereich **Bildmodell** (und unter Einstellungen → Nachrichten & KI → Bildmodell), Abschnitt `news`:

| Schlüssel | Standard | Bedeutung |
|---|---|---|
| `bildOn` | an, wenn `IMAGE_LLM_URL` gesetzt ist | Bildmodell für das Spiel einschalten |
| `bildUrl` | `IMAGE_LLM_URL` | Endpunkt, OpenAI-kompatibel, z. B. `http://192.168.178.171:4000/v1` |
| `bildModel` | `IMAGE_LLM_MODEL` bzw. `qwen-image-2.1` | Modellname |
| `bildKey` | `IMAGE_LLM_KEY` | API-Schlüssel (geheim, siehe unten); leer, wenn keiner nötig ist |
| `bildSize` | `1024x576` | angefragte Größe (gespeichert wird immer 960 × 540) |
| `bildPerHour` | 30 | Stundenbudget (alle Anfragen ans Bildmodell inkl. zweiter Versuch und Testbild) |
| `bildTimeoutSec` | 120 | Zeitlimit je Bild |
| `bildNews` | an | Bilder für Meldungen |
| `bildZeitung`, `bildFirmen`, `bildOrte` | aus | folgen (noch ohne Wirkung) |
| `bildCheckModel` | leer | Prüfmodell mit Bildverständnis; leer = keine automatische Prüfung |
| `bildCheckUrl` | leer | Endpunkt des Prüfmodells; leer = derselbe wie beim Bildmodell, gleicher Schlüssel |

Der **Schlüssel** wird wie der Schlüssel des Sprachmodells (`llmKey`) behandelt: In Antworten des Servers steht nur
`••••••`; wer den maskierten Wert speichert, ändert nichts. Er steht in keinem Protokoll, keiner Fehlermeldung (Fehlertexte
werden bereinigt) und nicht im Diagnose-Export (dort nur „gesetzt“/„leer“, ebenso für die Endpunkte).

## Sicherung und Budget

- Drei Fehlschläge in Folge (Zeitlimit, Verbindung, HTTP-Fehler, kein JSON) lösen die Sicherung aus: 1 Minute Sperre,
  bei erneutem Auslösen doppelt so lang, höchstens 30 Minuten. Während der Sperre fallen Aufträge weg (gezeichnetes Bild).
  Danach versucht der nächste Auftrag es wieder; ein Erfolg setzt die Sicherung zurück. Unbrauchbare Dateien zählen als
  Fehler, lösen die Sicherung aber nicht aus.
- Über dem Stundenbudget fallen Aufträge weg.
- Zahlen seit dem Start: ok, Fehler, verworfen, wegen Budget/Sicherung ausgelassen, verfallen, mittlere Dauer, letzter Fehler.

## Prüfung

- **Automatisch** (wenn `bildCheckModel` gesetzt): `POST <bildCheckUrl oder bildUrl>/chat/completions` mit dem fertigen JPEG
  als `image_url` (data-URL) und einer strengen Frage. Verlangt wird genau
  `{"text": bool, "logo": bool, "flag": bool, "realPerson": bool, "violence": bool}`. Ein `true`, eine unlesbare oder
  unvollständige Antwort oder ein Fehler des Prüfmodells verwirft das Bild (Status `verworfen`, geprüft `auto`, mit Grund).
  Danach ein zweiter Versuch mit anderer Bildaufteilung; wird auch er verworfen, bleibt das gezeichnete Bild.
- **Von Hand**: Galerie im Admin-Bereich mit Vorschau, Art, Meldung, Beschreibung, Status und Prüfergebnis.
  „Verwerfen“ (mit Grund) nimmt das Bild sofort aus dem Spiel: Die Meldung verliert `gimg`, alle Browser bekommen
  `{type: 'newsImg', id, gimg: null}`, `/img/gen/…` liefert 404. „Neu erzeugen“ bestellt ein Bild mit anderer
  Bildaufteilung; das neue ersetzt das alte. Beides steht im Audit-Log (`bildVerworfen`, `bildNeu`).

## Anzeige im Spiel

- `public/js/art/ill.js`: Pläne aus `newsPlans`/`newsPlan` tragen `gimg` und `gtod` der Meldung. `illHtml` zeigt dann
  `<img src="/img/gen/<sha256>.jpg" loading="lazy">` (füllend, `object-fit: cover`) mit derselben Bildbeschreibung
  (`aria-label` aus `sceneLabel`) und der Wetterebene zur Tageszeit des Fotos: still (`.wst`) und bewegt (`fx/wxanim.js`,
  bei Fotos nur Regen, Schnee, Nebel und Blitzschein – keine Wolken oder Lichter, die zur Zeichnung gehören).
- Lädt das Foto nicht, ersetzt der Platzhalter es durch die gezeichnete Szene.
- `newsImg` aktualisiert Nachrichtenliste, „Mein Tag“, Briefing, Firmenseite (`press.js`) und den offenen Lesemodus
  (`newsread.js`) ohne Neuladen.
- Spieler können die Fotos unter Profil → Einstellungen → Darstellung abschalten („Fotos vom Bildmodell“, je Gerät, Standard an).

## Speicher

Tabelle `genimages` (`store.js`, steckt in jeder Sicherung): `id, key, kind, ref (Kennung der Meldung), sha256, bytes (JPEG),
prompt, status ('ok'|'verworfen'|'fehler'), checkedBy ('auto'|'admin'|null), reason, created, ms, variant, tod`. Verworfene
Bilder verlieren sofort ihre Bytes. Bilder zu Meldungen werden nach 30 Tagen gelöscht, Testbilder nach einem Tag (stündliche
Pflege); Meldungen, deren Bild nicht mehr da ist, zeigen wieder die Zeichnung. `gimg`/`gtod` stehen an der Meldung im
Spielstand und überstehen einen Neustart.

## Endpunkte

Siehe [API.md](API.md#bildmodell-fotos-zu-meldungen-srcimagegenjs-srcroutesimagegenjs): `GET /img/gen/<sha256>.jpg`,
`GET /api/admin/imagegen`, `POST /api/admin/imagegen/test`, `POST /api/admin/imagegen/:id` (`reject` | `regen`).

## Annahmen zum Endpunkt

- OpenAI-kompatibel wie LiteLLM: `/v1/images/generations` mit `response_format: 'b64_json'`. Liefert der Dienst stattdessen
  eine Adresse, muss sie auf demselben Rechner liegen wie der Endpunkt.
- Es wird kein `seed` geschickt (nicht jeder Dienst kennt ihn); der zweite Versuch unterscheidet sich über die Beschreibung.
- Das Prüfmodell muss Bilder im Chat-Format (`image_url` mit data-URL) annehmen.
