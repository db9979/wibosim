// Bildbezug zu Meldungen: leitet aus einer Meldung eine konkrete Szene ab, damit das Bild zeigt, worum es geht.
// Reihenfolge der Hinweise: Ereignisart (Kennung, Quelle), Schlagwörter in Titel und Text (Wortstämme, gewichtet,
// der Titel zählt dreifach), Branche, Stimmung (Licht, Richtung von Pfeil und Kurve). Ergebnis: Thema, passende Motive
// (auch über Kategorien hinweg), bevorzugte Hintergründe und Tageszeiten und ein kleines Bildzeichen, das Bild und Text
// verbindet (Logo und Kürzel der Firma, Pfeil nach oben oder unten, Losung auf dem Transparent, Porträt, Produkt).
// Echte Schlagzeilen sind nur Eingabe: ins Bild kommen nur Kürzel fiktiver Firmen, Namen aus Wiborien und feste Losungen.
// Ohne DOM und ohne Spielzustand, damit Node-Tests und Client dasselbe rechnen.
import { hash } from './rng.js';
import { markSvg } from '../logos.js';
import { slogansFor } from './crowd.js';

// ---------------------------------------------------------------- Wörter
const norm = (s) => String(s ?? '').toLowerCase().replace(/[„“”"'’‘»«]/g, ' ');
/** Wörter einer Zeile: Bindestriche verbinden („E-Auto“ → „eauto“) und trennen zugleich („Gas-Speicher“ → „gas“, „speicher“) */
export function words(s) {
  const t = norm(s);
  const joined = t.replace(/(\p{L})-(\p{L})/gu, '$1$2').split(/[^\p{L}\p{N}%]+/u).filter(Boolean);
  const split = t.split(/[^\p{L}\p{N}%]+/u).filter(Boolean);
  return [...new Set([...joined, ...split])];
}
// Wörter, die ein Stichwort enthalten, aber etwas anderes meinen
const FALSE_FRIENDS = new Set(['auswahl', 'gastronomie', 'gastgeber', 'gastland', 'gast', 'gäste', 'autor', 'autorin', 'autoren', 'automat', 'automatisch', 'autonom',
  'mitarbeiter', 'mitarbeitende', 'stimmung', 'zustimmung', 'abstimmung', 'bestimmt', 'bestimmung', 'ölig', 'messerangriff',
  'tarifkonflikt', 'interessenkonflikt', 'ausrüstung', 'netzwerk', 'netzwerke', 'kühl', 'zinsfrei', 'spielzeug', 'spielraum', 'beispiel', 'beispiele', 'beispielsweise',
  'zugleich', 'zugang', 'zugriff', 'zugunsten', 'zuge', 'bezug', 'anzug', 'umzug', 'auszug', 'abzug', 'einzug', 'vorzug', 'zügig', 'zugesagt', 'zugestimmt',
  'stromlinien', 'goldig', 'goldene', 'golden', 'unternehmen', 'wetterfest', 'gerichtet', 'ausgerichtet', 'gerichtete', 'berichte', 'bericht', 'berichtet']);

/**
 * Stichwortliste „stamm:gewicht“ (Leerzeichen getrennt). Schreibweisen:
 *   =wort  ganzes Wort · ^stamm  Wortanfang · stamm$  Wortende · stamm  irgendwo im Wort (kurze Stämme ≤ 3: Wortanfang)
 *   a_b    Wortfolge („neuer_chef“)
 */
function compile(spec) {
  return String(spec).trim().split(/\s+/).map((x) => {
    const [t, w] = x.split(':');
    const wt = Number(w) || 1;
    // test(wörter, zeile) → getroffenes Wort (bzw. Wortfolge) oder undefined
    if (t.includes('_')) { const ph = t.replace(/_/g, ' '); return { wt, t, test: (ws, line) => (line.includes(` ${ph}`) ? ph : undefined) }; }
    if (t[0] === '=') { const v = t.slice(1); return { wt, t, test: (ws) => (ws.includes(v) ? v : undefined) }; }
    if (t[0] === '^') { const v = t.slice(1); return { wt, t, test: (ws) => ws.find((x) => x.startsWith(v)) }; }
    if (t.at(-1) === '$') { const v = t.slice(0, -1); return { wt, t, test: (ws) => ws.find((x) => x.endsWith(v)) }; }
    if (t.length <= 3) return { wt, t, test: (ws) => ws.find((x) => x.startsWith(t)) };
    return { wt, t, test: (ws) => ws.find((x) => x.includes(t)) };
  });
}

// Wörter, die eine Firma als Handelnde zeigen
const FIRMY = /konzern|firma|hersteller|unternehmen|\sag\b|\sse\b|händler|bank\b|banken|versicherer|zulieferer|anbieter|gruppe|werke?\b|riese|bauer\b|haus\b|chef/;

// ---------------------------------------------------------------- Themen
// k: Schlüssel · fam: Motivfamilie (für Tests und Auswertung) · terms: Stichwörter · ids/src: Ereignisart aus Kennung bzw.
// Quelle · sec: Branchen, deren Meldungen dieses Thema stützen · motifs: passende Motive „kategorie:motiv“ (das erste ist
// das stärkste) · up/down: Motive je Richtung · bgs: bevorzugte Hintergründe · tods: Tageszeiten · cue: Bildzeichen
// (logo | arrow | pct | banner | portrait | product) · desc: Thema für die Bildbeschreibung
const URBAN = ['skyline', 'bankenviertel', 'altstadt', 'vorstadt', 'promenade', 'bucht'];
const TOPICS = [
  // ---- Firmenereignisse
  { k: 'ipo', fam: 'boersengang', desc: 'Börsengang', pri: 1.4, terms: 'börsengang:5 börsengänge:5 börsendebüt:5 erstnotiz:5 =ipo:5 neuemission:2 zeichnungsfrist:2 börsenneuling:3 börsenpläne:2 an_die_börse:2 aufs_parkett:2 emissionspreis:2 ausgabepreis:2',
    ids: /^ipo-/, motifs: ['boerse:glocke'], bgs: ['bankenviertel', 'skyline'], cue: ['logo', 'arrow'] },
  { k: 'insolvenz', fam: 'insolvenz', desc: 'Insolvenz', pri: 1.4, terms: 'insolven:3 pleite:3 zahlungsunfähig:3 konkurs:3 gläubigerschutz:3 schutzschirm:2 abwicklung:2 werksschließung:3 schließt_werk:2 standortschließung:2 aus_für:1 vor_dem_aus:2 schließung:1',
    ids: /^(delist|locked|stopp)-/, motifs: ['firmen:insolvenz'], tods: ['overcast', 'rain', 'fog', 'dusk', 'night'], cue: ['logo'] },
  { k: 'fusion', fam: 'fusion', desc: 'Übernahme', pri: 1.4, terms: 'übernahme:4 übernimmt:4 übernehmen:2 fusion:4 fusionier:4 zusammenschluss:4 pflichtangebot:5 übernahmeangebot:5 kaufangebot:2 aufkauf:2 kauft:1 =merger:3 schluckt:2 beteiligung:1 stimmrecht:2 großaktionär:2 einstieg:1 steigt_ein:2 abspaltung:2 aufspaltung:2 =spinoff:2',
    ids: /^(merger|firmbuy|stake|tender|spin|pact)-/, src: /Pflichtangebot|Stimmrecht/i, motifs: ['firmen:fusion'], bgs: ['bankenviertel', 'skyline', 'bucht'], cue: ['logo'] },
  { k: 'chefwechsel', fam: 'portraet', desc: 'Personalwechsel an der Spitze', pri: 1.4, terms: 'vorstandswechsel:5 folgt_auf:3 nachfolge:3 chefwechsel:3 vorstandschef:3 konzernchef:3 firmenchef:3 =ceo:3 vorstandsvorsitz:3 neuer_chef:3 neue_chefin:3 tritt_zurück:2 rücktritt:2 nachfolger:2 nachfolgerin:2 ernannt:2 personalie:2 aufsichtsrat:1 chefin:2 spitze:1 manager:1 =chef:2 führungswechsel:3 abgang:1 entlassen:1',
    ids: /^(mand|mandend|career)-/, motifs: ['firmen:chefwechsel'], cue: ['portrait', 'logo'] },
  { k: 'quartal', fam: 'bilanz', desc: 'Geschäftszahlen', pri: 1.4, terms: 'strategie:3 sparkurs:3 =umbau:2 zukäufe:2 gewinnerwartung:3 wachstumsphase:2 investorentag:3 jahresprognose:3 =eps:2 je_aktie:2 quartal:2 quartalszahlen:3 bilanz:3 jahreszahlen:3 geschäftszahlen:3 halbjahr:2 gewinn:2 umsatz:2 ergebnis:2 prognose:2 gewinnwarnung:3 erwartungen:1 rekordgewinn:3 verlust:2 =ebit:2 marge:2 geschäftsjahr:2 auftragseingang:1 umsatzplus:3 umsatzminus:3 zahlen:1 jahresbilanz:3 überschuss:2 hauptversammlung:2 aktionärstreffen:2',
    ids: /^(earn|warn|verlust|vorjahr|hv|invday|guide)/, firmHq: 'second', motifs: ['firmen:bilanz'], cue: ['logo', 'arrow'] },
  { k: 'analyst', fam: 'analyst', desc: 'Analystenurteil', terms: 'kursziel:3 analyst:3 =kaufen:2 =halten:1 =verkaufen:2 research:2 kaufempfehlung:3 verkaufsempfehlung:3 abgestuft:2 aufgestuft:2 =outperform:2 =underperform:2',
    ids: /^ar-/, firmHq: 'first', motifs: ['boerse:kerzen', 'boerse:laufschrift'], bgs: ['bankenviertel', 'skyline'], cue: ['logo', 'arrow'] },
  { k: 'insider', fam: 'portraet', desc: 'Geschäfte der Führung mit eigenen Aktien', terms: 'directors:3 dealings:3 insider:3 =vorstandsvorsitz:1 finanzvorstand:1',
    ids: /^dd-/, motifs: ['firmen:chefwechsel'], cue: ['portrait', 'logo', 'arrow'] },
  { k: 'dividende', fam: 'muenzen', desc: 'Ausschüttung und Kapitalmaßnahmen', pri: 1.4, terms: 'dividend:3 ausschüttung:3 aktienrückkauf:3 rückkauf:2 sonderdividende:3 ausschüttet:2 aktiensplit:2 =split:2 kapitalerhöhung:3 neue_aktien:2 bezugsrecht:3',
    ids: /^split-/, motifs: ['boerse:muenzen', 'boerse:tresor'], cue: ['logo', 'arrow'] },
  { k: 'rueckruf', fam: 'rueckruf', desc: 'Rückruf', pri: 1.4, terms: '=ruft:3 =zurück:1 rückruf:3 rückrufaktion:3 zurückgerufen:3 ruft_zurück:3 mängel:2 defekt:2 sicherheitsmangel:3 produktwarnung:3 verunreinig:2 fehlerhaft:2 brandgefahr:2',
    ids: /^recall-/, motifs: ['firmen:rueckruf'], tods: ['overcast', 'day', 'rain', 'dusk'], cue: ['logo', 'product'] },
  { k: 'produkt', fam: 'produkt', desc: 'Produktvorstellung', pri: 1.4, terms: 'produkt:2 neuheit:2 vorgestellt:2 präsentiert:2 stellt_vor:2 markteinführung:3 =launch:3 neues_modell:3 enthüllt:2 innovation:2 patent:2 neuentwicklung:2 prototyp:2 serienstart:3 auf_den_markt:2 smartphone:2 neue_generation:2',
    ids: /^(npcp|firmd|dexp)-/, motifs: ['firmen:produkt'], cue: ['logo', 'product'] },
  // ---- Arbeitswelt und Straße
  { k: 'streik', fam: 'streik', desc: 'Streik', terms: 'streik:3 warnstreik:3 arbeitskampf:3 ausstand:3 tarifverhandlung:2 tarifrunde:2 tarifstreit:3 gewerkschaft:2 tarifeinigung:2 lohnforderung:2 urabstimmung:3 =tarif:1 tarifkonflikt:3 lokführer:1',
    ids: /^strike-/, motifs: ['proteste:streik', 'proteste:megafon', 'proteste:zug'], cue: ['banner'] },
  { k: 'protest', fam: 'protest', desc: 'Protest', terms: 'protest:3 demonstr:3 =demo:3 kundgebung:3 mahnwache:3 sitzblockade:3 unmut:2 aufgebracht:1 straßen:1 menschenkette:3 =wut:1 aufruhr:2 unruhen:2 bürgerinitiative:2 petition:2 boykott:2 aktivist:2',
    ids: /^(pact|fvote)-/, motifs: ['proteste:zug', 'proteste:demo', 'proteste:megafon', 'proteste:parlamentsdemo', 'proteste:fahnenmeer', 'proteste:sitzblockade', 'proteste:mahnwache'], cue: ['banner'] },
  { k: 'buerger', fam: 'buerger', desc: 'Stimmen aus der Bevölkerung', terms: 'bürgerstimmen:5 bürger:2 bevölkerung:2 =stimmen:1 straßenumfrage:3',
    ids: /^pop-/, motifs: ['politik:platz', 'generic:brunnen', 'konsum:markt'], down: ['proteste:parlamentsdemo', 'proteste:megafon'], cue: ['banner'] },
  { k: 'arbeit', fam: 'arbeitsmarkt', desc: 'Arbeitsmarkt', terms: 'jobbericht:3 arbeitsmarktbericht:3 arbeitsmarkt:3 arbeitslos:3 erwerbslos:3 jobs:2 beschäftigung:2 fachkräfte:3 kurzarbeit:3 stellenabbau:3 entlassung:2 jobabbau:3 stellen:1 arbeitsplätze:3 neueinstellung:2 einstellungen:1 beschäftigte:1 jobmotor:2 lehrstellen:2 azubi:2',
    motifs: ['politik:jobboerse', 'firmen:werk'], cue: ['arrow'] },
  // ---- Politik
  { k: 'wahl', fam: 'wahl', desc: 'Wahl', terms: '^wahl:4 wahl$:4 wahlen$:4 =wählen:2 wähler:2 urne:3 umfrage:2 kandidat:2 koalition:2 sondierung:2 regierungsbildung:2 stimmzettel:3 wahlkampf:3 hochrechnung:3 prognose:1 misstrauen:3 vertrauensfrage:3 fernsehduell:3 =duell:1',
    ids: /^(wahl|wk|koal|duell|mv|noconf)-/, motifs: ['politik:wahlurne', 'politik:plenarsaal', 'politik:fahnen', 'politik:parlament'], cue: [] },
  { k: 'haushalt', fam: 'haushalt', desc: 'Staatshaushalt', terms: '=haushalt:3 ^haushalts:3 steuer:3 schulden:2 =etat:3 sparpaket:3 subvention:2 finanzminister:3 defizit:2 schuldenbremse:3 sondervermögen:3 abgabe:1 entlastung:2 förderprogramm:2 milliardenhilfe:2 hilfspaket:2 konjunkturpaket:3 steuerreform:3 finanzministerium:3 wirtschaftsrat:2',
    ids: /^(haushalt|budget|wirtschaftsrat|enth)-/, src: /Finanzministerium/i, motifs: ['politik:ministerium', 'boerse:muenzen', 'politik:runde'], cue: ['arrow'] },
  { k: 'gesetz', fam: 'parlament', desc: 'Gesetzgebung', terms: 'gesetz:3 parlament:3 abgeordnet:2 beschluss:1 beschließt:2 verabschiedet:2 vorlage:2 opposition:2 plenum:3 novelle:2 reform:2 regierung:2 kabinett:3 minister:2 kanzler:2 =bundestag:3 bundesrat:3 landtag:2 senat:2 verordnung:2 ausschuss:2 fraktion:2 =partei:2 parteien:2 politik:1 verbot:1 regulier:2 behörde:1 =eu:1 brüssel:1',
    ids: /^(bill|pol|wibafin|plan|planfb)-/, src: /Parlament|Regierung/i, motifs: ['politik:parlament', 'politik:plenarsaal', 'politik:rednerpult', 'politik:ministerium', 'politik:presse', 'politik:runde'], bgs: ['skyline', 'altstadt', 'fluss'], cue: [] },
  { k: 'justiz', fam: 'gericht', desc: 'Gericht und Aufsicht', terms: 'gericht:3 urteil:3 =klage:3 sammelklage:3 verklagt:3 prozess:2 kartellamt:3 kartell:2 strafe:2 bußgeld:3 ermittlung:2 staatsanwalt:3 razzia:3 betrug:3 skandal:2 anklage:3 aufsicht:2 bafin:2 finanzaufsicht:3 verfahren:1 vergleich:1 strafzahlung:3 geldbuße:3 durchsuchung:3 =wibafin:3',
    motifs: ['politik:gericht', 'krise:waage'], bgs: ['altstadt', 'skyline', 'fluss'], cue: [] },
  // ---- Geld und Börse
  { k: 'zinsen', fam: 'zentralbank', desc: 'Zinsentscheid', terms: 'zentralbank:3 leitzins:3 zins:2 notenbank:3 geldpolitik:3 =ezb:3 =fed:3 zinsentscheid:3 zinserhöhung:3 zinssenkung:3 zinswende:3 zinspause:3 zinsschritt:3 notenbanker:3 lagarde:2 währungshüter:3 einlagensatz:3 basispunkte:2',
    ids: /^(cb|fg)-/, src: /Zentralbank/i, motifs: ['boerse:zinsentscheid', 'boerse:bankfassade'], bgs: ['bankenviertel', 'skyline', 'fluss'], cue: ['pct'] },
  { k: 'inflation', fam: 'preise', desc: 'Preise', terms: 'inflation:3 teuerung:3 verbraucherpreise:3 preisanstieg:3 preissteigerung:3 preisschock:3 kaufkraft:2 preise:2 teurer:3 günstiger:2 billiger:2 lebenshaltung:3 preisdruck:2 deflation:3 =preis:1 mieten:1',
    motifs: ['konsum:schaufenster', 'konsum:einkaufswagen', 'konsum:markt'], cue: ['arrow'] },
  { k: 'krypto', fam: 'krypto', desc: 'Kryptowährung', terms: 'krypto:3 bitcoin:3 wibocoin:3 blockchain:3 token:2 =coin:2 coins:2 =ether:2 ethereum:3 stablecoin:3 mining:2 digitalwährung:3 =nft:2',
    ids: /^crypto-/, src: /Krypto/i, motifs: ['technik:kryptomuenze', 'technik:rechenzentrum'], tods: ['night', 'dusk', 'night', 'fog', 'day'], cue: ['arrow'] },
  { k: 'rating', fam: 'rating', desc: 'Bonitätsnote', terms: 'rating:3 ratingagentur:3 herabgestuft:3 hochgestuft:3 herabstufung:3 heraufstufung:3 bonität:3 ausblick:1 kreditwürdigkeit:3 ramsch:3',
    ids: /^(rating|crate)-/, src: /Ratingagentur/i, motifs: ['boerse:kerzen', 'boerse:laufschrift'], cue: ['arrow'] },
  { k: 'boerse', fam: 'boersenkurs', desc: 'Börsengeschehen', terms: 'börse:2 börsen:2 =dax:3 =mdax:3 =sdax:3 dow:2 nasdaq:3 index:2 wibo:3 aktien:2 aktie:2 kurssturz:3 =crash:3 rally:3 rekordhoch:2 allzeithoch:2 kursrutsch:3 ausverkauf:2 talfahrt:3 erholung:2 handelsaussetzung:3 volatil:2 anleger:2 kurse:2 kursplus:3 kursverluste:3 gewinne:1 verluste:1 leerverkauf:4 leerverkäufer:4 =etf:2 fonds:1 anleihe:2 rendite:2 =bund:1 staatsanleihe:3 renditen:2 marktbericht:2 handelstag:2 schlussglocke:2 dollar:2 =euro:1 wechselkurs:3 devisen:3',
    ids: /^(idx|halt|gap|mktb|margin|klumpen|bfr|dd)-/, src: /^Börse/i, motifs: ['boerse:parkett', 'boerse:laufschrift', 'boerse:kerzen'], up: ['boerse:stier'], down: ['boerse:baer'], bgs: ['bankenviertel', 'skyline'], cue: ['arrow'] },
  { k: 'banken', fam: 'bank', desc: 'Banken', terms: '=bank:3 banken:3 bankhaus:3 kredit:2 sparkasse:3 einlagen:2 hypothek:2 kreditausfall:3 kreditvergabe:3 geldhaus:3 großbank:3 privatbank:3 zinsmarge:3 sparer:2 konto:2 baufinanzierung:2',
    sec: ['banks'], motifs: ['firmen:bankturm', 'boerse:tresor'], bgs: ['bankenviertel', 'skyline', 'altstadt'], cue: ['logo', 'arrow'] },
  { k: 'gold', fam: 'rohstoff', desc: 'Edelmetalle und Rohstoffe', ids: /^rohbericht-/, terms: 'gold:4 goldpreis:4 silber:2 kupfer:3 rohstoff:3 metall:2 lithium:3 seltene_erden:3 eisenerz:3 nickel:3 platin:3 =erz:2 bergbau:3 mine:2 aluminium:2 =zink:2 rohstoffpreise:3',
    motifs: ['boerse:muenzen', 'boerse:tresor', 'bau:bagger'], bgs: ['steinbruch', 'berge', 'moor'], cue: ['arrow'] },
  // ---- Energie
  { k: 'oel', fam: 'oel', desc: 'Öl', terms: '^öl:3 rohöl:3 brent:3 =wti:3 =opec:3 petrolia:3 ölförderung:3 förderkürzung:3 fördermenge:3 =fass:2 barrel:3 raffinerie:3 ölkonzern:3 ölmulti:3 förderquote:3 ölfeld:3',
    ids: /^oil-/, motifs: ['energie:oelpumpe', 'energie:pipeline'], bgs: ['felder', 'duenen', 'moor', 'industrie'], cue: ['arrow'] },
  { k: 'sprit', fam: 'tankstelle', desc: 'Spritpreise', terms: 'benzin:3 diesel:3 sprit:3 tankstelle:3 spritpreis:3 kraftstoff:3 tanken:3 heizöl:3 =e10:2 pendlerpauschale:2',
    motifs: ['verkehr:tankstelle'], cue: ['arrow'] },
  { k: 'gas', fam: 'gas', desc: 'Gas', terms: '=gas:3 gaspreis:3 gasspeicher:3 erdgas:3 flüssiggas:3 =lng:3 gasversorg:3 gaslieferung:3 gasmangel:3 gasimport:3 heizkosten:2 gasnetz:3 gaspipeline:3 gasumlage:3 gasreserve:3 speicherstand:2 füllstand:2',
    ids: /^(gas|gasrep)-/, motifs: ['energie:gastanks', 'energie:pipeline'], bgs: ['industrie', 'kueste', 'felder'], cue: ['arrow'] },
  { k: 'strom', fam: 'strom', desc: 'Strom', terms: 'strom:3 strompreis:3 stromnetz:3 netzentgelt:3 energiewende:2 stadtwerk:3 versorger:2 blackout:3 stromausfall:3 netzbetreiber:3 hochspannung:3 umspannwerk:3 netzausbau:2 energiepreise:2 energieversorger:3 =energie:2 netzagentur:3 kohle:2 kohlekraft:3 =atom:2 atomkraft:3 kernkraft:3 =akw:3 kraftwerk:3 kühltürm:3',
    ids: /^energie-/, src: /Netzagentur|Energie/i, sec: ['utilities'], motifs: ['energie:netz', 'energie:umspannwerk', 'energie:kraftwerk'], bgs: ['huegel', 'felder', 'industrie'], cue: ['arrow'] },
  { k: 'erneuerbar', fam: 'erneuerbar', desc: 'Erneuerbare Energie', terms: '^wind:3 windkraft:3 windpark:3 windrad:3 windräder:3 solar:3 photovoltaik:3 erneuerbar:3 ökostrom:3 wasserkraft:3 wasserstoff:3 offshore:2 grüner_strom:3 grünstrom:3 elektrolyse:3 batteriespeicher:2',
    motifs: ['energie:windpark', 'energie:solar', 'energie:dachsolar', 'energie:staudamm', 'firmen:energiesitz'], bgs: ['kueste', 'huegel', 'felder', 'duenen'], cue: [] },
  // ---- Wetter und Klima
  { k: 'sturm', fam: 'sturm', desc: 'Unwetter', terms: 'sturm:3 orkan:3 böen:3 unwetter:3 gewitter:3 tornado:3 hagel:3 sturmtief:3 blitz:2 wirbelsturm:3 hurrikan:3 taifun:3 zyklon:3',
    motifs: ['wetter:windhose', 'krise:unwetterfront', 'wetter:gewitter'], tods: ['storm', 'rain', 'overcast'], cue: [] },
  { k: 'hochwasser', fam: 'hochwasser', desc: 'Hochwasser', terms: 'hochwasser:3 =flut:3 fluten:2 überschwemm:3 starkregen:3 pegel:3 dammbruch:3 überflutet:3 sturmflut:3 deich:3 jahrhundertflut:3 flutkatastrophe:3',
    ids: /^flut-/, motifs: ['wetter:hochwasser'], bgs: ['fluss', 'altstadt', 'vorstadt', 'kanal'], tods: ['rain', 'overcast', 'storm'], cue: [] },
  { k: 'duerre', fam: 'duerre', desc: 'Dürre und Hitze', terms: 'dürre:3 trockenheit:3 hitzewelle:3 hitze:3 waldbrand:3 wassermangel:3 niedrigwasser:3 hitzerekord:3 =brand:1 hitzesommer:3 trocken:2 wasserknappheit:3',
    motifs: ['wetter:duerre', 'wetter:hitze'], tods: ['day', 'dusk', 'day'], cue: [] },
  { k: 'winter', fam: 'schnee', desc: 'Wintereinbruch', terms: 'schnee:3 frost:3 glätte:3 kälte:3 wintereinbruch:3 blitzeis:3 kältewelle:3 eisregen:3 schneechaos:3 =eis:1 winter:1',
    motifs: ['wetter:schneesturm'], tods: ['snow'], cue: [] },
  { k: 'klima', fam: 'klima', desc: 'Klima', terms: 'klima:3 =co2:3 emission:3 klimaschutz:3 erderwärmung:3 treibhaus:3 klimaziel:3 klimawandel:3 klimagipfel:3 wetter:2 meteorolog:3 wetterdienst:3 temperatur:2',
    motifs: ['wetter:wetterstation', 'energie:windpark', 'wetter:regenbogen'], cue: [] },
  // ---- Land und Lebensmittel
  { k: 'agrar', fam: 'agrar', desc: 'Landwirtschaft', terms: 'ernte:3 weizen:3 getreide:3 landwirt:3 =bauern:3 =bauer:2 agrar:3 dünger:3 mais:2 roggen:3 gerste:3 raps:3 ^acker:3 felder:2 bauernverband:3 erntehelfer:3 saatgut:3 weizenpreis:3 kartoffel:3 zucker:2 kakao:3 kaffee:2 obst:2 gemüse:3 lebensmittelpreise:2',
    ids: /^weiz/, motifs: ['agrar:weizen', 'agrar:maehdrescher', 'agrar:silos', 'agrar:gewaechshaus'], bgs: ['felder', 'huegel'], cue: [] },
  { k: 'vieh', fam: 'agrar', desc: 'Tierhaltung', terms: 'milch:3 milchpreis:3 vieh:3 rinder:3 schwein:3 kühe:3 molkerei:3 fleisch:2 geflügel:3 stall:2 tierhaltung:3 vogelgrippe:3 schweinepest:3 =hof:1 höfe:2',
    motifs: ['agrar:weide', 'agrar:hof'], bgs: ['felder', 'huegel', 'moor'], cue: [] },
  { k: 'wein', fam: 'agrar', desc: 'Weinbau', terms: 'wein:3 winzer:3 weinlese:3 weinbau:3 traube:3 reben:3', motifs: ['agrar:weinlese'], bgs: ['weinberge'], cue: [] },
  // ---- Gesundheit
  { k: 'pharma', fam: 'pharma', desc: 'Arzneimittel', terms: 'pharma:3 medikament:3 arznei:3 zulassung:2 wirkstoff:3 impfstoff:3 studie:1 krebsmittel:3 krebsmedikament:3 therapie:2 biotech:3 =fda:3 =ema:2 zulassungsbehörde:3 tablette:3 generika:3 lieferengpass:1',
    sec: ['pharma'], motifs: ['gesundheit:kapseln', 'gesundheit:labor', 'gesundheit:mikroskop', 'gesundheit:dna'], cue: ['logo'] },
  { k: 'klinik', fam: 'klinik', desc: 'Gesundheitswesen', terms: 'klinik:3 krankenhaus:3 krankenhäuser:3 pflege:3 =arzt:3 ärzte:3 ärztin:3 patient:3 notaufnahme:3 krankenkasse:3 gesundheit:2 apotheke:3 rettungsdienst:3 praxis:2 praxen:3 pflegeheim:3 gesundheitsminister:3',
    sec: ['health'], motifs: ['gesundheit:klinik', 'gesundheit:rettungswagen', 'gesundheit:pflegeheim', 'gesundheit:apotheke'], cue: ['logo'] },
  { k: 'virus', fam: 'labor', desc: 'Krankheitswelle', terms: 'virus:3 viren:3 pandemie:3 epidemie:3 infektion:3 grippe:3 seuche:3 corona:3 ausbruch:1 erreger:3 krankheitswelle:3 =rsv:3 masern:3',
    motifs: ['gesundheit:labor', 'gesundheit:mikroskop', 'gesundheit:klinik'], cue: [] },
  // ---- Bauen und Wohnen
  { k: 'immobilien', fam: 'immobilien', desc: 'Wohnen und Immobilien', terms: 'immobil:3 =miete:3 mieten:2 mieter:3 wohnung:3 wohnraum:3 hauspreise:3 eigenheim:3 makler:3 vermieter:3 kaufpreise:2 wohnimmobilien:3 bauzins:3 baufinanzierung:2 mietpreis:3 mietpreisbremse:3 grundsteuer:2 wohnen:2',
    sec: ['realestate'], motifs: ['bau:makler', 'bau:wohnblock', 'bau:neubau'], bgs: ['vorstadt', 'altstadt', 'skyline'], cue: ['arrow'] },
  { k: 'bau', fam: 'bau', desc: 'Bauwirtschaft', terms: 'baustelle:3 bauindustrie:3 baubranche:3 wohnungsbau:3 neubau:3 baugenehmigung:3 bauvorhaben:3 bauprojekt:3 bauarbeiten:3 baukosten:3 rohbau:3 sanierung:2 bauunternehmen:3 baukonzern:3 =bauen:2 =baut:2 gebaut:2 brücke:2 brücken:2 infrastruktur:2 autobahnbau:3 zement:3 beton:3 bagger:3 kran:2',
    motifs: ['bau:rohbau', 'bau:bagger', 'bau:geruest', 'bau:ziegel', 'bau:brueckenbau'], cue: [] },
  // ---- Verkehr
  { k: 'eauto', fam: 'eauto', desc: 'Elektromobilität', terms: 'eauto:3 elektroauto:3 elektromobil:3 ladesäule:3 ladestation:3 ladenetz:3 akku:2 batterie:2 batteriezell:3 =ev:2 stromer:3 zellfabrik:3',
    motifs: ['verkehr:ladesaeule'], bgs: URBAN, cue: ['logo'] },
  { k: 'auto', fam: 'auto', desc: 'Autoindustrie', terms: 'autobauer:3 autoindustrie:3 =auto:3 =autos:3 autohersteller:3 autokonzern:3 =pkw:3 neuwagen:3 fahrzeug:2 zulassungszahlen:3 autobranche:3 zulieferer:3 kfz:2 automarkt:3 verbrenner:3 autowerk:3 autozöll:3',
    sec: ['auto'], motifs: ['firmen:werk', 'verkehr:autobahn', 'verkehr:ladesaeule'], cue: ['logo'] },
  { k: 'bahn', fam: 'bahn', desc: 'Bahn', terms: '=bahn:3 bahnhof:3 =zug:3 züge:3 schiene:3 fahrplan:3 eisenbahn:3 =ice:3 gleis:3 bahnstrecke:3 nahverkehr:3 güterverkehr:3 deutschlandticket:3 regionalzug:3 bahnchef:3 =tram:3 straßenbahn:3 =bus:2 busse:2',
    motifs: ['verkehr:bahnhof', 'verkehr:viadukt', 'verkehr:tram', 'handel:gueterzug', 'verkehr:bushaltestelle'], cue: [] },
  { k: 'luftfahrt', fam: 'luftfahrt', desc: 'Luftfahrt', terms: 'flughafen:3 airline:3 fluggesellschaft:3 =flug:2 flüge:3 luftfahrt:3 flugzeug:3 flugverkehr:3 piloten:3 ferienflieger:3 luftverkehr:3 lufthansa:2 airbus:2 boeing:2 kerosin:2',
    motifs: ['verkehr:flughafen', 'handel:frachtflug'], cue: [] },
  { k: 'strasse', fam: 'strasse', desc: 'Straßenverkehr', terms: 'stau:3 =maut:3 autobahn:3 verkehr:2 pendler:3 tempolimit:3 straßen:1 fahrverbot:3 verkehrsminister:3', motifs: ['verkehr:autobahn', 'verkehr:bruecke'], cue: [] },
  // ---- Handel und Logistik
  { k: 'zoll', fam: 'zoll', desc: 'Zölle und Handelsstreit', terms: 'zoll:3 zölle:3 strafzoll:3 handelsstreit:3 handelskonflikt:3 handelsabkommen:3 freihandel:3 exportkontroll:3 importzoll:3 einfuhrzoll:3 =zollpause:3 übersee:2 handelskrieg:3 sanktion:1',
    ids: /^zoll-/, motifs: ['handel:zoll', 'handel:container', 'handel:kran'], bgs: ['hafen', 'kanal', 'werft'], cue: ['arrow'] },
  { k: 'hafen', fam: 'hafen', desc: 'Häfen und Schifffahrt', terms: 'hafen:3 häfen:3 container:3 reederei:3 =schiff:3 schiffe:3 frachter:3 seefracht:3 frachtraten:3 suezkanal:3 schifffahrt:3 werft:3 containerschiff:3 seeweg:3 kanal:1 =maersk:2',
    motifs: ['handel:kran', 'handel:hafen', 'handel:container'], bgs: ['hafen', 'werft', 'kanal', 'bucht'], cue: [] },
  { k: 'logistik', fam: 'logistik', desc: 'Logistik', terms: 'logistik:3 lieferkette:3 spedit:3 =paket:3 pakete:3 paketdienst:3 fracht:2 frachtmengen:3 lager:2 =lkw:3 lastwagen:3 lieferdienst:3 versand:2 zustell:3 lieferengp:3 engpass:2 =post:2',
    sec: ['logistics'], motifs: ['handel:lager', 'handel:lkw', 'konsum:pakete', 'firmen:logistiksitz'], cue: ['logo'] },
  { k: 'konjunktur', fam: 'konjunktur', desc: 'Konjunktur', terms: 'konjunktur:3 wirtschaft:2 =bip:3 wachstum:2 rezession:3 =ifo:3 einkaufsmanager:3 geschäftsklima:3 schrumpft:2 produktion:2 industrie:2 export:3 exporte:3 import:2 maschinenbau:3 aufschwung:3 abschwung:3 wirtschaftsleistung:3 klimaindex:3 stagnation:3 industrieproduktion:3 auftragsbücher:2 =pmi:3 wirtschaftsforscher:3 statistikamt:2',
    ids: /^(macro|pmi|chain)-/, src: /Statistikamt|Einkaufsmanager|Wirtschaftsredaktion|Wirtschaftsforschung/i, motifs: ['handel:kran', 'firmen:werk', 'handel:container', 'technik:roboter'], cue: ['arrow'] },
  { k: 'industrie', fam: 'industrie', desc: 'Industrie', terms: 'stahl:3 stahlwerk:3 chemie:3 chemieindustrie:3 =werk:3 werke:3 fabrik:3 hochofen:3 =anlagen:2 schicht:2 werksgelände:3 standort:2 industriepark:3 glashütte:3 papier:2',
    sec: ['industry', 'materials'], motifs: ['firmen:werk', 'energie:kraftwerk'], bgs: ['industrie', 'werft', 'steinbruch'], cue: ['logo'] },
  { k: 'konsum', fam: 'konsum', desc: 'Handel und Konsum', terms: 'einzelhandel:3 konsum:3 verbraucher:3 weihnachtsgeschäft:3 kaufhaus:3 supermarkt:3 lebensmittel:2 onlinehandel:3 onlinehändler:3 discounter:3 händler:2 innenstadt:2 shopping:3 kunden:1 ladenschluss:3 filiale:3 filialen:3 modehändler:3 =mode:2 kaufzurückhaltung:3 konsumklima:3 kauflaune:3',
    sec: ['consumer'], motifs: ['konsum:ladenzeile', 'konsum:kaufhaus', 'konsum:tueten', 'konsum:einkaufswagen', 'firmen:handelshaus'], cue: ['logo'] },
  { k: 'tourismus', fam: 'tourismus', desc: 'Tourismus und Gastgewerbe', terms: 'tourismus:3 touristen:3 urlaub:3 =reise:2 reisen:2 hotel:3 ferien:3 kreuzfahrt:3 gastgewerbe:3 restaurant:3 gastronomie:3 übernachtung:3 urlauber:3 reisebranche:3',
    motifs: ['konsum:cafe', 'generic:leuchtturm', 'generic:park'], bgs: ['promenade', 'kueste', 'bucht', 'altstadt', 'seewald'], cue: [] },
  // ---- Technik
  { k: 'chip', fam: 'chip', desc: 'Halbleiter', terms: 'chip:4 chips:4 halbleiter:3 prozessor:3 wafer:3 chipfabrik:3 chipfertigung:3 chipengpass:3 nvidia:2 =tsmc:2 =intel:2 grafikkarte:3',
    motifs: ['technik:chip', 'technik:labor'], cue: ['logo'] },
  { k: 'ki', fam: 'daten', desc: 'Software und KI', terms: '=ki:3 künstliche_intelligenz:3 =ai:3 chatbot:3 sprachmodell:3 rechenzentr:3 cloud:3 software:3 algorithm:3 digitalisierung:3 =daten:2 datenschutz:2 =app:2 =apps:2 plattform:2 internet:2 online:1 digital:2 =it:2 startup:2 =openai:2 tech:2 techkonzern:3',
    sec: ['tech'], motifs: ['technik:rechenzentrum', 'technik:labor', 'technik:quanten'], cue: ['logo'] },
  { k: 'roboter', fam: 'roboter', desc: 'Automatisierung', terms: 'roboter:3 automatisier:3 robotik:3 fertigungsstraße:3 industrie40:3', motifs: ['technik:roboter'], cue: ['logo'] },
  { k: 'telekom', fam: 'funk', desc: 'Telekommunikation', terms: 'mobilfunk:3 =5g:3 =6g:3 glasfaser:3 breitband:3 funkmast:3 funkloch:3 telekom:2 netzabdeckung:3 handynetz:3 telefon:2 mobilfunkanbieter:3 frequenz:3',
    sec: ['telecom'], motifs: ['technik:funkmast', 'technik:antennen'], cue: ['logo'] },
  { k: 'raumfahrt', fam: 'raumfahrt', desc: 'Raumfahrt', terms: 'satellit:3 rakete:2 raumfahrt:3 weltraum:3 raumstation:3 orbit:3 raumsonde:3 mond:2 =mars:2', motifs: ['technik:antennen'], tods: ['night', 'dusk', 'dawn'], cue: [] },
  { k: 'cyber', fam: 'cyber', desc: 'Cyberangriff', terms: 'cyber:3 hacker:3 datenleck:3 hackerangriff:3 cyberangriff:3 erpressung:2 ransomware:3 sicherheitslücke:3 itausfall:3 phishing:3 spionage:2',
    motifs: ['technik:rechenzentrum', 'krise:warnlicht'], tods: ['night', 'dusk', 'storm'], cue: [] },
  { k: 'drohne', fam: 'drohne', desc: 'Drohnen', terms: 'drohne:3 drohnen:3 lieferdrohne:3', motifs: ['technik:drohne'], cue: [] },
  // ---- Medien
  { k: 'medien', fam: 'medien', desc: 'Medien', terms: 'medien:3 fernseh:3 sender:3 zeitung:3 verlag:3 streaming:3 werbung:2 werbemarkt:3 rundfunk:3 journalist:3 =tv:2 presse:2 zuschauer:2 quote:1 film:2 kino:3 musik:2',
    sec: ['media'], motifs: ['firmen:medienhaus', 'generic:zeitungsstapel', 'generic:funkturm'], cue: ['logo'] },
  // ---- Krisen
  { k: 'konflikt', fam: 'konflikt', desc: 'Konflikt', terms: 'krieg:3 konflikt:3 militär:3 sanktion:3 embargo:3 grenze:2 eskalation:3 terror:3 anschlag:3 spannungen:3 angriff:2 angriffe:2 ostgrenze:3 truppen:3 armee:3 invasion:3 front:2 geopolitik:3 kämpfe:3 geisel:3 =nato:2 rüstung:2 verteidigung:2 waffen:2 krise:2 krisen:2 notstand:3 blockade:2 ukraine:2 =gaza:2 nahost:3 iran:2 =israel:1 russland:2 china:1',
    motifs: ['krise:zaun', 'krise:schranke', 'krise:warnlicht', 'krise:reede'], tods: ['overcast', 'dusk', 'night', 'fog', 'storm'], cue: [] },
  { k: 'frieden', fam: 'frieden', desc: 'Verhandlungen', terms: 'frieden:3 friedensabkommen:3 waffenruhe:3 waffenstillstand:3 =gipfel:3 gipfeltreffen:3 verhandlung:3 abkommen:2 diplomat:3 einigung:2 gespräche:2 =g7:3 =g20:3 staatsbesuch:3 treffen:1',
    motifs: ['politik:runde', 'politik:fahnen', 'politik:presse'], cue: [] },
  { k: 'unglueck', fam: 'unglueck', desc: 'Unglück', terms: 'brand:2 feuer:3 explosion:4 unfall:4 erdbeben:4 einsturz:4 evakuier:4 störfall:4 großbrand:4 katastrophe:2 verletzte:2 tote:2 vulkan:3 lawine:3 entgleis:3',
    motifs: ['krise:warnlicht', 'krise:riss'], tods: ['night', 'dusk', 'overcast', 'fog'], cue: [] },
  // ---- Soziales
  { k: 'rente', fam: 'rente', desc: 'Rente und Soziales', terms: 'rente:3 renten:3 rentner:3 pension:3 rentenreform:3 sozial:2 bürgergeld:3 kindergeld:3 pflegeversicherung:3 sozialstaat:3 armut:3 grundsicherung:3 familie:2 kita:3 schule:2 bildung:2',
    motifs: ['politik:platz', 'gesundheit:pflegeheim', 'generic:park'], cue: [] },
  { k: 'ruestung', fam: 'ruestung', desc: 'Rüstung', terms: 'rüstung:3 rüstungs:3 verteidigungs:3 bundeswehr:3 panzer:3 munition:3 rüstungskonzern:3 wehretat:3 militärausgaben:3',
    sec: ['defense'], motifs: ['firmen:werk', 'politik:fahnen'], bgs: ['industrie'], cue: ['logo'] },
  // ---- Sport und Spiel
  { k: 'sport', fam: 'sport', desc: 'Sport und Turniere', terms: 'turnier:3 meister:2 meisterschaft:3 pokal:3 finale:3 =sieg:2 sieger:3 liga:3 =spiel:2 olymp:3 =wm:3 =em:2 fußball:3 trainer:2 =battle:3 saison:2 champion:3 halbfinale:3 viertelfinale:3 rangliste:2 bestenliste:2 tabellenspitze:3 aufstieg:2 abstieg:2 =clan:2 clans:2 wettkampf:3 duell:2',
    ids: /^(tour|battle|season|liga|bw|clan|goal|goals|peer)-/, motifs: ['sport:pokal', 'sport:podest', 'sport:arena', 'sport:anzeigetafel', 'sport:medaillen', 'sport:festhalle', 'sport:ziel', 'sport:wimpel'], cue: [] },
];
// Namen der Firmen (Spielwelt): werden vor der Auswertung aus der Zeile genommen, damit „Gipfelstürmer Outdoor“ nicht als
// Gipfeltreffen und „Nordring Ladenetz“ nicht als E-Auto-Meldung gilt
let NAMES = null;
const core = (nm) => String(nm ?? '').replace(/\s+(AG|SE|KGaA|GmbH|AG & Co\. KGaA|Holding|Gruppe)\.?$/i, '').trim();
const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** bekannte Firmennamen setzen (Liste von Namen); leer = keine */
export function setFirmNames(list) {
  const parts = new Set();
  for (const nm of list ?? []) {
    const c = core(nm);
    if (c.length >= 4) parts.add(c);
    const w = c.split(/\s+/);
    if (w.length > 2) parts.add(w.slice(0, 2).join(' '));
  }
  NAMES = parts.size ? new RegExp(`(${[...parts].sort((a, b) => b.length - a.length).map(reEsc).join('|')})(\\s+(AG|SE|KGaA|GmbH))?`, 'gi') : null;
}
const stripNames = (t, own) => {
  let x = String(t ?? '');
  if (own) { const c = core(own); if (c.length >= 3) x = x.replace(new RegExp(reEsc(c), 'gi'), ' '); }
  return NAMES ? x.replace(NAMES, ' ') : x;
};

const TERMS = new Map(TOPICS.map((t) => [t.k, compile(t.terms)]));
export const TOPIC_KEYS = TOPICS.map((t) => t.k);
const TOPIC = Object.fromEntries(TOPICS.map((t) => [t.k, t]));

// Branche → Thema, wenn sonst nichts passt (Firmenmeldungen ohne Stichwort zeigen ihren Firmensitz)
const SECTOR_TOPIC = { tech: 'ki', telecom: 'telekom', energy: 'strom', utilities: 'strom', auto: 'auto', banks: 'banken', pharma: 'pharma', health: 'klinik', consumer: 'konsum',
  industry: 'industrie', defense: 'ruestung', realestate: 'immobilien', logistics: 'logistik', media: 'medien', materials: 'industrie' };
// Firmensitz je Branche (Motive der Kategorie „firmen“)
const SECTOR_HQ = { tech: ['glasturm', 'campus'], telecom: ['glasturm', 'medienhaus'], energy: ['energiesitz'], utilities: ['energiesitz'], banks: ['bankturm', 'glasturm'],
  pharma: ['campus'], health: ['campus'], consumer: ['handelshaus'], industry: ['werk'], materials: ['werk'], defense: ['werk'], auto: ['werk'], logistics: ['logistiksitz'],
  media: ['medienhaus'], realestate: ['glasturm'] };
// Produktart je Branche (Bühne und Rückruf)
const SECTOR_PRODUCT = { auto: 'auto', tech: 'geraet', telecom: 'geraet', pharma: 'arznei', health: 'arznei', consumer: 'paket', industry: 'maschine', materials: 'fass', energy: 'fass',
  utilities: 'geraet', defense: 'maschine', logistics: 'paket', media: 'geraet', banks: 'karte', realestate: 'paket' };
const PRODUCT_WORDS = [['auto', /auto|fahrzeug|pkw|wagen|modell|motor/], ['arznei', /medikament|arznei|tablette|impfstoff|wirkstoff|pharma/], ['geraet', /smartphone|handy|gerät|laptop|tablet|computer|konsole|chip|app/],
  ['paket', /lebensmittel|verpackung|spielzeug|kosmetik|mode|getränk/]];
// Orte in Wiborien → Hintergründe (Namen stehen auch in den Bildbeschreibungen)
const PLACES = [[/wiborg|hauptstadt/, ['skyline', 'bankenviertel', 'promenade', 'bucht']], [/nordhafen|küste|nordsee/, ['kueste', 'duenen']], [/stahlhafen|hafen|häfen|werft|revier/, ['hafen', 'werft', 'kanal', 'industrie']],
  [/fichtau/, ['altstadt', 'huegel']], [/weidenau|industriepark/, ['industrie', 'vorstadt']], [/talheim|weinhang/, ['weinberge']], [/silberau|steinbruch|moor/, ['steinbruch', 'moor']],
  [/kammgebirge|gebirge|alpen|berg/, ['berge']], [/wibra|fluss|rhein|elbe|donau/, ['fluss']], [/fichtensee/, ['seewald']], [/ebene|land(?:kreis|wirt)/, ['felder']], [/wiborbrücke|bucht/, ['bucht']]];

// Richtung aus dem Text (für Pfeil, Kurve und Preistafel)
const UP = compile('steig:2 =steigt:2 anstieg:2 =hoch:1 höher:2 rekord:1 teurer:2 klettert:2 springt:2 zieht_an:2 =plus:2 gewinnt:1 erholt:2 erholung:2 wächst:2 wachstum:1 zulegt:2 legt_zu:2 aufwärts:2 rally:2 boom:2 hochgestuft:2 erhöht:2 erhöhung:2 anhebung:2 hebt:2 mehr:1 übertrifft:2 übertroffen:2 stark:1 robust:1 =hebt:2 angehoben:2 =gefüllt:1 springt:2 =herauf:2');
const DOWN = compile('sink:2 =sinkt:2 fällt:2 fallen:2 =tief:1 tiefer:2 günstiger:2 billiger:2 rückgang:2 einbruch:2 bricht:2 =minus:2 verliert:2 senkt:2 senkung:2 kürzt:2 abwärts:2 crash:2 sturz:2 rutscht:2 talfahrt:2 herabgestuft:2 schwach:1 schwächelt:2 verfehlt:2 einbußen:2 =herab:2 stuft_herab:2 abgestuft:2 gesenkt:2 drosselt:2 streicht:1 schrumpft:2 =geleert:1 gibt_nach:2 weniger:1 =leer:1 tiefstand:2 krise:1');
function dirOf(ws, line, mood) {
  let u = 0, d = 0;
  for (const t of UP) if (t.test(ws, line)) u += t.wt;
  for (const t of DOWN) if (t.test(ws, line)) d += t.wt;
  if (u > d) return 'up';
  if (d > u) return 'down';
  return mood > 0.1 ? 'up' : mood < -0.1 ? 'down' : null;
}

// Kategorie, wenn gar nichts passt (alte Zuordnung als Rückfall)
const NEWSCAT = { politik: 'politik', zentralbank: 'boerse', konjunktur: 'handel', rating: 'boerse', energie: 'energie', krypto: 'technik', unternehmen: 'firmen', boerse: 'boerse' };

/**
 * Szene zu einer Meldung. n: { id, title, text|body, source, symbol, sectors, sentiment, real }
 * o: { sector (Branche des Symbols), cat (Rubrik aus newscat.js), name (Firmenname), hq (Sitz), mark (Pool-Marke), firmSector }
 * → { topic, fam, level ('ereignis'|'stichwort'|'branche'|'firma'|'rueckfall'), score, motifs, bgs, tods, cue, mood, seed, desc, fallback }
 */
export function matchNews(n, o = {}) {
  const title0 = String(n?.title ?? ''), body0 = String(n?.text ?? n?.body ?? n?.summary ?? '');
  const title = stripNames(title0, o.name), body = stripNames(body0, o.name);
  const id = String(n?.id ?? ''), src = String(n?.source ?? '');
  const tw = words(title), bw = body ? words(body) : [];
  const tl = ` ${tw.filter((x) => !FALSE_FRIENDS.has(x)).join(' ')} `, bl = ` ${bw.join(' ')} `;
  const tws = tw.filter((x) => !FALSE_FRIENDS.has(x)), bws = bw.filter((x) => !FALSE_FRIENDS.has(x));
  const sym = n?.symbol ? String(n.symbol) : '';
  const sec = o.sector ?? n?.sectors?.[0] ?? null;
  const mood = Math.max(-1, Math.min(1, Number(n?.sentiment ?? o.mood ?? 0) || 0));
  // Firmenbezug ohne Symbol (echte Meldungen): Ereignisse einer Firma wiegen dann mehr als Branchenwörter
  const firmy = FIRMY.test(` ${title} ${body} `.toLowerCase());
  // Punkte je Thema
  let best = null, bestS = 0, kindHit = null;
  for (const t of TOPICS) {
    // jedes Wort zählt je Thema nur einmal (mit dem höchsten Gewicht): „Sonderdividende“ trifft „dividend“ und „sonderdividende“
    const hitT = new Map(), hitB = new Map();
    for (const term of TERMS.get(t.k)) {
      const wT = term.test(tws, tl);
      if (wT) { hitT.set(wT, Math.max(hitT.get(wT) ?? 0, term.wt)); continue; }
      const wB = bws.length ? term.test(bws, bl) : undefined;
      if (wB) hitB.set(wB, Math.max(hitB.get(wB) ?? 0, term.wt));
    }
    let s = 0;
    for (const v of hitT.values()) s += v * 3;
    for (const v of hitB.values()) s += v;
    const kw = hitT.size + hitB.size;
    if (t.ids && t.ids.test(id)) { s += 12; kindHit = kindHit ?? t.k; }
    if (t.src && t.src.test(src)) s += 5;
    if (t.pri && (sym || firmy)) s *= t.pri;
    if (sec && t.sec?.includes(sec)) s += kw ? 2 : 0;
    if (s > bestS) { bestS = s; best = t; }
  }
  let level = 'stichwort';
  if (best && kindHit === best.k) level = 'ereignis';
  if (!best || bestS < 3) {
    best = null;
    if (sym) level = 'firma';
    else if (sec && SECTOR_TOPIC[sec]) { best = TOPIC[SECTOR_TOPIC[sec]]; level = 'branche'; }
    else level = 'rueckfall';
  }
  const line = `${tl} ${bl}`, allW = [...tws, ...bws];
  const dir = dirOf(allW, line, mood);
  const seed = String(n?.id ?? n?.title ?? '');
  // Hintergründe: Orte im Text, Firmensitz (je Firma fest), Thema
  let bgs = best?.bgs ?? null;
  const placeTxt = `${title} ${body}`.toLowerCase();
  for (const [re, list] of PLACES) if (re.test(placeTxt)) { bgs = list; break; }
  const fsec = o.firmSector ?? sec;
  let motifs, fam, topic, desc;
  if (best) {
    topic = best.k; fam = best.fam; desc = best.desc;
    motifs = [...(dir === 'up' && best.up ? best.up : dir === 'down' && best.down ? best.down : []), ...best.motifs];
  }
  if (sym && best?.firmHq && level !== 'branche') {
    const hq = (SECTOR_HQ[fsec] ?? ['glasturm', 'werk', 'campus']).map((k) => `firmen:${k}`);
    const own = hq[hash(`${sym}|hq`) % hq.length];
    motifs = best.firmHq === 'second' ? [motifs[0], own, ...motifs.slice(1)] : [own, ...motifs];
  } else if (sym && (!best || level === 'branche' || ['ki', 'telekom', 'banken', 'konsum', 'industrie', 'logistik', 'medien', 'klinik', 'pharma', 'ruestung', 'auto', 'strom', 'immobilien'].includes(topic))) {
    // Firmenmeldung ohne besonderes Ereignis: der Sitz dieser Firma (nach Branche) mit Logo und Kürzel
    const hq = (SECTOR_HQ[fsec] ?? ['glasturm', 'werk', 'campus']).map((k) => `firmen:${k}`);
    const own = hq[hash(`${sym}|hq`) % hq.length];
    motifs = best && level !== 'branche' ? [own, ...motifs.slice(0, 2)] : [own, ...hq.filter((x) => x !== own)];
    if (!best || level === 'branche') { topic = 'firma'; fam = 'firmensitz'; desc = 'Firmenmeldung'; level = 'firma'; }
    const fb = ['skyline', 'bankenviertel', 'industrie', 'vorstadt', 'bucht', 'promenade', 'altstadt', 'kanal', 'huegel', 'fluss'];
    if (!bgs || level === 'firma') bgs = [fb[hash(`${sym}|bg`) % fb.length], fb[hash(`${sym}|bg2`) % fb.length]];
  }
  let fallback = false;
  if (!motifs) {
    fallback = true; topic = 'allgemein'; fam = 'allgemein'; desc = '';
    const nc = NEWSCAT[o.cat];
    const cat = nc ?? (n?.real === true && mood < -0.4 ? 'krise' : 'generic');
    motifs = (cat === 'generic' ? ['generic:brunnen', 'generic:uhrturm', 'generic:park', 'generic:globus', 'generic:zeitungsstapel', 'generic:funkturm', 'generic:stadtbruecke', 'generic:leuchtturm'] : [`${cat}:*`]);
  }
  // Bildzeichen
  const want = new Set(best?.cue ?? (sym ? ['logo'] : []));
  if (sym && level === 'firma') want.add('logo');
  const cue = {};
  if (sym && want.has('logo')) {
    cue.ticker = sym.slice(0, 8);
    // Börsenneulinge: Pool-Marke aus der Quelle des Clients (logos.js), außer sie wird ausdrücklich mitgegeben
    cue.logo = markSvg(sym, o.name ?? '', o.mark !== undefined ? { noImg: true, mark: o.mark, sector: fsec ?? '' } : { noImg: true });
  }
  if (want.has('arrow') && dir) {
    cue.arrow = dir;
    if (sym) cue.tag = sym.slice(0, 8);
    else if (/wibo\s?-?\s?(10|30|tech)/i.test(title)) cue.tag = /tech/i.test(title) ? 'WIBO-Tech' : /30/.test(title) ? 'WIBO-30' : 'WIBO-10';
  }
  if (want.has('pct')) { cue.arrow = dir ?? (mood < 0 ? 'up' : 'down'); cue.tag = '%'; }
  if (want.has('banner')) {
    const group = topic === 'streik' ? 'arbeit' : null;
    const list = slogansFor(`${title} ${body}`, group);
    cue.slogan = list[hash(`${seed}|slogan`) % Math.min(3, list.length)];
  }
  if (want.has('portrait')) {
    // dieselbe Person, dasselbe Gesicht: Kennungen wie „dd-3-NVLT-cfo“ tragen Firma und Rolle
    const role = /-(cfo)$/.test(id) || /finanzvorst/i.test(title) ? 'finanzen' : sym ? 'ceo' : /minister|regierung|partei|kanzler/i.test(placeTxt) ? 'politik' : 'ceo';
    const who = /^dd-\d+-[A-Z0-9]+-(\w+)$/.exec(id)?.[1];
    cue.portrait = { seed: who ? `${sym}|${who}` : `${sym || 'p'}|${seed}`, role };
  }
  if (want.has('product')) {
    let pk = null;
    for (const [k, re] of PRODUCT_WORDS) if (re.test(placeTxt)) { pk = k; break; }
    cue.product = pk ?? SECTOR_PRODUCT[fsec] ?? 'paket';
  }
  return { topic, fam, level, score: bestS, motifs, bgs, tods: best?.tods ?? null, cue, mood, seed, desc, fallback, dir };
}

/** Schlüssel der Motivfamilie eines Motivs (für Auswertungen): „kategorie:motiv“ */
export const motifRef = (p) => `${p.cat}:${p.motif}`;
