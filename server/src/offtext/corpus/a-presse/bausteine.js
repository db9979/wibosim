// Gebiet A – gemeinsame Bausteine: Firmennamen mit Fällen, Zahlenformate wie in den Zeitungstexten, Branchen-Eigenheiten,
// Sprechweisen der Vorstände (Stil aus npcstrat.js/firmpress.js) und Floskeln der Wirtschaftsredaktion.
// Keine Importe aus den Spielmodulen (firmpress.js u. a. importieren die Textmaschine – sonst Kreisbezug).
import { firma, zahl, signed, MINUS } from '../../de.js';

/** Rechtsform weg: „Novalith Systems AG“ → „Novalith Systems“ (für Fließtext ohne Artikel) */
export const kurzName = (n) => String(n ?? '').replace(/\s+(?:AG|SE|GmbH|KGaA|Holding|Gruppe|Group)$/, '').trim() || String(n ?? '');
/** Firma als Nomen mit Fällen (de.firma) und Kurzform */
export function firmaVars(name) {
  const n = String(name ?? 'Die Firma');
  return { name: n, F: firma(n), k: kurzName(n) };
}
/** „+1,23 %“ mit fester Zahl von Nachkommastellen (wie press.js pct) */
export const sp = (x, d = 2) => `${(Number(x) || 0) >= 0 ? '+' : '−'}${ap(x, d)}`;
/** Betrag ohne Vorzeichen: „1,23 %“ */
export const ap = (x, d = 2) => `${(Math.abs(Number(x) || 0)).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })} %`;
/** Punkte/Kurs: „1.234,56“ */
export const pk = (x, d = 2) => Number(x || 0).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
/** Euro mit zwei Stellen: „12,34 €“ */
export const e2 = (x) => `${pk(x, 2)} €`;
export { zahl, MINUS };

/** Stil des Vorstands (Eingabe deutsch/englisch) → Schlüssel; unbekannt: null */
const STIL_ALIAS = { sanierer: 'sanierer', saniererin: 'sanierer', turnaround: 'sanierer', visionaer: 'visionaer', visionaerin: 'visionaer', visionary: 'visionaer', stratege: 'stratege', strategin: 'stratege', strategist: 'stratege',
  finanzer: 'finanzer', cfo: 'finanzer', controller: 'finanzer', zahlenmensch: 'finanzer', buchhalter: 'finanzer', kostenwaechter: 'finanzer', patriarch: 'patriarch', patriarchin: 'patriarch', matriarch: 'patriarch', matriarchin: 'patriarch',
  bewahrer: 'patriarch', bewahrerin: 'patriarch', macher: 'macher', macherin: 'macher', doer: 'macher' };
export function stilKey(x) {
  const k = String(x ?? '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, '');
  return STIL_ALIAS[k] ?? null;
}
/** Amt des Vorstands nach Geschlecht (weiblich true/false/null) */
export const amt = (w) => (w === true ? 'Vorstandsvorsitzende' : w === false ? 'Vorstandsvorsitzender' : 'Vorsitz des Vorstands');
export const chefWort = (w) => (w === true ? 'Vorstandschefin' : w === false ? 'Vorstandschef' : 'Vorstandsspitze');

export const REGELN = {
  // ------------------------------------------------------------ Branchen-Eigenheiten (Einschub nach Gedankenstrich)
  bz_tech: ['in einer Branche, in der Produktzyklen selten länger als ein Jahr halten', 'wo Rechenzentren und Chips den Takt vorgeben', 'in einem Geschäft, das von Entwicklerköpfen und Patenten lebt',
    'in einem Markt, der neue Versionen schneller verlangt als manche Firma sie liefern kann', 'bei Kunden, die Software inzwischen lieber mieten als kaufen'],
  bz_energy: ['in einer Branche, die an Strom- und Gaspreisen hängt', 'wo Leitungen, Speicher und Genehmigungen über das Tempo entscheiden', 'in einem Markt, den das Wetter und die Rohstoffpreise prägen',
    'bei Kunden, die jede Kilowattstunde nachrechnen', 'in einem Geschäft mit langen Investitionszyklen'],
  bz_auto: ['in einer Branche im Umbruch zwischen Verbrenner und Batterie', 'wo Zulieferketten und Rohstoffe den Takt vorgeben', 'in einem Markt, in dem Rabattschlachten schnell die Marge fressen',
    'bei Händlern, deren Höfe mal leer, mal übervoll sind', 'in einem Geschäft, das stark an der Konjunktur hängt'],
  bz_banks: ['in einer Branche, die vom Zinsniveau lebt', 'wo Kreditausfälle und Einlagen über das Ergebnis entscheiden', 'in einem Markt, den die Aufsicht genau beobachtet',
    'bei Kundinnen und Kunden, die ihr Geld schneller umschichten als früher', 'in einem Geschäft, in dem Vertrauen die wichtigste Währung ist'],
  bz_pharma: ['in einer Branche, in der Zulassungen über Jahre entscheiden', 'wo Studienergebnisse und Patente das Geschäft bestimmen', 'in einem Markt mit langen Entwicklungszeiten und hohen Hürden',
    'bei Kassen, die jeden Preis hart verhandeln', 'in einem Geschäft, das von wenigen großen Präparaten getragen wird'],
  bz_consumer: ['in einer Branche, die direkt an der Kauflaune hängt', 'wo Regalplätze und Markennamen hart umkämpft sind', 'in einem Markt, in dem Kundschaft auf jeden Cent schaut',
    'bei Händlern, die ihre Lieferanten genau rechnen lassen', 'in einem Geschäft mit dünnen Margen'],
  bz_industry: ['in einer Branche, die an Aufträgen und Auslastung hängt', 'wo Energiepreise und Fachkräfte die Kosten treiben', 'in einem Markt, der früh spürt, wenn die Konjunktur dreht',
    'bei Kunden, die Investitionen gern aufschieben', 'in einem Geschäft mit langen Lieferzeiten'],
  bz_defense: ['in einer Branche, die von staatlichen Aufträgen lebt', 'wo Haushaltsbeschlüsse über das Auftragsbuch entscheiden', 'in einem Markt mit wenigen, aber großen Kunden',
    'bei Auftraggebern, die lange prüfen und dann groß bestellen', 'in einem Geschäft mit langen Planungszeiten'],
  bz_realestate: ['in einer Branche, die jeden Zinsschritt spürt', 'wo Bewertungen und Finanzierungskosten das Ergebnis prägen', 'in einem Markt, in dem Neubau teuer geworden ist',
    'bei Mieterinnen und Mietern, die steigende Nebenkosten im Blick haben', 'in einem Geschäft mit langen Laufzeiten'],
  bz_utilities: ['in einer Branche mit regulierten, aber verlässlichen Erträgen', 'wo Netze und Wasserwerke ständig Investitionen verlangen', 'in einem Markt, der von Zinsen und Auflagen geprägt ist',
    'bei Kommunen, die als Kunden und Eigentümer zugleich auftreten', 'in einem Geschäft, das selten Schlagzeilen macht'],
  bz_telecom: ['in einer Branche, in der Netzausbau Milliarden verschlingt', 'wo Tarife und Kundenwechsel die Marge bestimmen', 'in einem Markt mit wenigen großen Anbietern',
    'bei Kundinnen und Kunden, die schnell zur Konkurrenz wechseln', 'in einem Geschäft mit hohen Fixkosten'],
  bz_logistics: ['in einer Branche, für die Treibstoff der größte Kostenblock ist', 'wo Mengen und Frachtraten mit dem Welthandel schwanken', 'in einem Markt, der jede Konjunkturdelle sofort merkt',
    'bei Versendern, die Preise jedes Quartal neu verhandeln', 'in einem Geschäft mit knappen Fahrern und vollen Lagern'],
  bz_media: ['in einer Branche, in der Werbebudgets als Erstes gekürzt werden', 'wo Abos und Reichweite über das Ergebnis entscheiden', 'in einem Markt, der um jede Minute Aufmerksamkeit kämpft',
    'bei Werbekunden, die kurzfristig buchen und ebenso schnell stornieren', 'in einem Geschäft, das von wenigen Erfolgen lebt'],
  bz_materials: ['in einer Branche, die viel Gas und Strom verbraucht', 'wo Exportmärkte und Rohstoffpreise den Ausschlag geben', 'in einem Markt mit starken Preisschwankungen',
    'bei Kunden aus der Industrie, die Vorräte schnell abbauen, wenn es eng wird', 'in einem Geschäft, das an großen Anlagen hängt'],
  bz_health: ['in einer Branche, die an Kassenverträgen und Personal hängt', 'wo Auflagen und Vergütungssätze das Ergebnis bestimmen', 'in einem Markt mit stetiger Nachfrage, aber knappen Fachkräften',
    'bei Kostenträgern, die jede Leistung prüfen', 'in einem Geschäft, das weniger von der Konjunktur abhängt als andere'],
  bz_: ['in einem Umfeld, das sich schnell ändern kann', 'in einem Markt, der genau hinschaut'],

  // ------------------------------------------------------------ Schlusssätze der Vorstände je Stil (gut/neutral, schlecht)
  stil_sanierer_gut: ['Schönreden hilft niemandem', 'Wir messen uns an Zahlen, nicht an Hoffnungen', 'Das ist ein Anfang, kein Grund zum Feiern', 'Jede Maßnahme muss sich in der Bilanz zeigen'],
  stil_sanierer_schlecht: ['Schönreden hilft niemandem', 'Wir benennen die Probleme und arbeiten sie ab', 'Ehrlichkeit ist jetzt wichtiger als gute Laune', 'Wir räumen auf, Posten für Posten'],
  stil_visionaer_gut: ['Das ist erst der Anfang', 'Wir sehen weiter als bis zum nächsten Quartal', 'Die Zukunft unserer Branche wird gerade geschrieben', 'Wir wollen Maßstäbe setzen'],
  stil_visionaer_schlecht: ['Unser Bild von der Zukunft bleibt dasselbe', 'Rückschläge gehören zu jedem großen Vorhaben', 'Wir halten an unserer Idee fest', 'Der Weg ist länger, das Ziel bleibt'],
  stil_stratege_gut: ['Wir denken in Jahren, nicht in Tagen', 'Ein guter Plan trägt auch durch unruhige Zeiten', 'Wir haben diesen Schritt lange vorbereitet', 'Wir handeln mit Geduld und Plan'],
  stil_stratege_schlecht: ['Wir denken in Jahren, nicht in Tagen', 'Ein schwaches Quartal ändert keinen langfristigen Plan', 'Wir prüfen sorgfältig, bevor wir handeln', 'Wir bleiben bei unserer Linie'],
  stil_finanzer_gut: ['Jeder Euro muss sich rechnen', 'Kapitaldisziplin bleibt unser Maßstab', 'Wir investieren nur, wo die Rendite stimmt', 'Die Bilanz bleibt unser Kompass'],
  stil_finanzer_schlecht: ['Jetzt zählt Kostendisziplin', 'Wir drehen jeden Euro zweimal um', 'Die Kosten müssen schneller sinken als der Umsatz', 'Liquidität geht vor Wachstum'],
  stil_patriarch_gut: ['Unsere Belegschaft kann sich auf uns verlassen', 'Wir wirtschaften für die nächste Generation', 'Dieser Erfolg gehört den Menschen in unseren Werken', 'Verantwortung endet bei uns nicht am Werkstor'],
  stil_patriarch_schlecht: ['Wir lassen unsere Belegschaft nicht im Stich', 'In schweren Zeiten stehen wir zusammen', 'Unsere Belegschaft hat ein Recht auf Klarheit', 'Wir tragen Verantwortung, auch wenn es unbequem wird'],
  stil_macher_gut: ['Jetzt zählt das Tempo', 'Wir legen sofort los', 'Weniger reden, mehr umsetzen', 'Wir haben keine Zeit zu verlieren'],
  stil_macher_schlecht: ['Jetzt wird angepackt', 'Wir ändern das, und zwar schnell', 'Abwarten ist keine Option', 'Ab morgen wird umgesteuert'],

  // ------------------------------------------------------------ Haltung und Bild der Kolumnisten (statt kx_haltung aus gemeinsam/kontext-regeln.js)
  // Ein Bild je Satz: keine Marotte aus einem fremden Bildfeld hinter dem Bild („die Zahnräder greifen – die Bilanz flüstert“),
  // keine Haltung, die dem Bild widerspricht („Seufzer im Saal; das Publikum ist begeistert“), kein „Bild des Tages“ im Wochentext.
  // bildfremd (vom Zweck gesetzt): Ton des Bildes (kx.ton, Schwelle 0,5 %) passt nicht zur Wertung des Textes (z. B. „ruhig“ bis 1 %)
  presse_haltung: [
    { if: '!bildfremd', t: ['<presse_haltung_kern>: <kx_bild>.', '<presse_bild_vor>: <kx_bild>; <presse_haltung_nach>.'] },
    { if: 'bildfremd', t: '<presse_haltung_kern>; <presse_haltung_nach>.' },
    { if: 'kx.marotte', t: '<presse_haltung_kern> – {kx.marotte}.' },
  ],
  presse_bild_vor: ['Im Bild gesprochen', 'Mein Eindruck', { if: '!wochentext', t: 'Das Bild des Tages' }, { if: 'wochentext', t: 'Das Bild der Woche' }],
  presse_haltung_kern: [
    '@skeptisch Ich bleibe skeptisch', '@skeptisch Mir ist das alles zu glatt', '@skeptisch Ich traue dem Bild noch nicht',
    { if: '!wochentext', t: '@skeptisch Misstrauen schadet an solchen Tagen selten' }, { if: 'wochentext', t: '@skeptisch Misstrauen schadet in solchen Wochen selten' },
    { if: 'kx.ton_gut | kx.ton_schlecht', t: ['@begeistert Was für ein Schauspiel', '@begeistert Das ist Börse, wie man sie liebt'] },
    { if: '(kx.ton_gut | kx.ton_schlecht) & !wochentext', t: '@begeistert Spannender kann ein Börsentag kaum sein' },
    { if: 'kx.ton_gut', t: '@begeistert Man darf sich auf mehr freuen' },
    { if: 'kx.ton_ruhig | !kx.ton', t: ['@begeistert Auch die leisen Tage haben ihren Reiz', '@begeistert Selbst die Stille hat an der Börse ihren Reiz'] },
    '@trocken Nüchtern betrachtet', '@trocken Ohne Schnörkel gesagt', '@trocken Sachlich gesehen',
    '@ironisch Wer hätte das gedacht', '@ironisch Welch eine Überraschung', '@ironisch Die Börse liebt ihre kleinen Dramen',
  ],
  presse_haltung_nach: [
    '@skeptisch ich warte lieber ab, bevor ich mir ein Urteil erlaube', '@skeptisch der zweite Blick lohnt mehr als der erste', '@skeptisch Gewissheiten sind an der Börse Mangelware',
    '@begeistert genau dafür lohnt sich der Blick auf die Kurstafel', { if: 'kx.ton_gut', t: '@begeistert so macht Zuschauen Freude' },
    { if: 'kx.ton_gut | kx.ton_schlecht', t: '@begeistert mehr Bewegung kann man sich kaum wünschen' },
    '@trocken mehr ist dazu nicht zu sagen', '@trocken der Rest steht in den Zahlen', '@trocken das genügt als Befund',
    { if: 'kx.ton_gut', t: '@ironisch das Publikum ist begeistert, die Kritik weniger' }, '@ironisch das Drehbuch schreibt sich offenbar selbst', '@ironisch die Pointe kommt sicher noch',
  ],

  // ------------------------------------------------------------ Redaktion
  /** Einleitung einer Einordnung */
  einordnung: ['Für Beobachter', 'Für den Markt', 'Aus Sicht vieler Anleger', 'Für die Aktionäre', 'In Branchenkreisen', 'Auf dem Parkett'],
  /** „heißt es“-Varianten */
  heisstes: ['heißt es am Markt', 'heißt es auf dem Parkett', 'ist an der Börse zu hören', 'heißt es unter Händlern', 'so die Einschätzung auf dem Parkett'],
};
