// Marktanalyse in Klartext für Einsteiger (Mein Tag, Handel „Warum bewegt sich der Kurs?“) – regelbasiert, ohne Sprachmodell.
//
// Grundlage ist die fertige Zerlegung aus marketwhy.js: je Aktie die Ursachen (Meldungen und andere Ereignisse) und der Rest
// ohne Ereignis, aufgeteilt in „ganzer Markt“, „Branche“ und „Handel ohne Nachricht“. Daraus entstehen:
//   - stockText(): zwei, drei Sätze je Aktie – der größte Treiber in Richtung der Bewegung zuerst, dann weitere in dieselbe
//     Richtung, zuletzt Gegenkräfte. Gleiche Themen (z. B. drei Meldungen zum Konsum) werden zusammengefasst.
//   - chainSteps(): Wirkungskette Meldung → betroffene Branche/Firma → was Anleger erwarten → mehr Käufer/Verkäufer → Kurs.
//     Die Erwartung kommt aus der Tabelle THEMES (Thema/Kanal der Meldung → Erwartungssatz).
//   - dayFazit(): ein, zwei Sätze für den ganzen Markt.
//   - usualMove(): Einordnung einer Tagesbewegung gegen die übliche Schwankung der Aktie.
// Satzvarianten wählt ein fester Zufall je Aktie und Handelstag: Der Text wechselt nicht bei jedem Auffrischen, wirkt
// über mehrere Werte aber nicht eintönig. Alle Zahlen kommen aus der Zerlegung; die Sätze erfinden nichts hinzu.
import { SECTORS } from './world.js';

const MINUS = '−';
const de = (x, d = 1) => Number(x ?? 0).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
/** Prozent mit Vorzeichen; kleine Werte mit zwei Nachkommastellen, damit nichts als „0,0 %“ erscheint */
export const pctTxt = (x) => {
  const d = Math.abs(x) < 0.095 ? 2 : 1;
  return `${x > 0 ? '+' : x < 0 ? MINUS : '±'}${de(Math.abs(x), d)} %`;
};
const sgn = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);
const clip = (s, n) => { const t = String(s ?? '').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const ZAHL = ['keine', 'eine', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'];
const zahl = (n) => ZAHL[n] ?? String(n);

/** Rechtsform weglassen: „Kaufrausch Retail AG“ → „Kaufrausch Retail“ (im Satz lesbarer) */
export function shortName(name) {
  const s = String(name ?? '').replace(/\s+(AG|SE|KGaA|GmbH|SA|N\.V\.|plc|Inc\.|Group|Holding)$/u, '').trim();
  return s || String(name ?? '');
}

/** fester Zufall (0 … 1) aus einem Text – gleiche Aktie am gleichen Tag, gleiche Variante */
export function seedOf(text) {
  let h = 2166136261;
  for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10_000) / 10_000;
}
const pick = (arr, seed, k = 0) => arr[Math.floor(((seed * 7919 + k * 0.618) % 1) * arr.length) % arr.length];

// ------------------------------------------------------------------ Themen
/**
 * Thema → Klartext. ev: Richtung des Ereignisses (+1 „mehr davon“, −1 „weniger davon“, 0 unbekannt), eff: Wirkung auf die
 * Aktie (+1 hebt, −1 drückt). Je Thema:
 *   name   – Stichwort für das Tagesfazit („schlechte Nachrichten zu Konsum“),
 *   weil   – Nebensatz (Verb am Ende) für „… vor allem, weil …“,
 *   wegen  – kurze Wendung für das Fazit („legt wegen Spannungen im Ausland zu“),
 *   expect – was Anleger erwarten (Wirkungskette).
 * Fehlt eine Richtung, gilt die Wirkung auf die Aktie (eff); so widerspricht der Satz nie der Bewegung.
 */
const T = (name, weil, expect, wegen = null) => ({ name, weil, expect, wegen });
// Richtung des Ereignisses unbekannt: null → themeText() nimmt eine neutrale Wendung (nie „Ölpreis steigt“ ohne Beleg)
const byEv = (up, down) => (ev) => (ev > 0 ? up : ev < 0 ? down : null);
const byEff = (up, down) => (ev, eff) => (eff > 0 ? up : down);
const four = (m) => (ev, eff) => m[`${ev >= 0 ? (ev > 0 ? 'p' : 'n') : 'm'}${eff > 0 ? 'u' : 'd'}`] ?? m[eff > 0 ? 'u' : 'd'];

export const THEMES = {
  oel: T('Öl', byEv('der Ölpreis steigt', 'der Ölpreis sinkt'),
    four({ pu: 'höhere Einnahmen aus Öl und Energie', pd: 'höhere Kosten für Treibstoff und Energie', mu: 'niedrigere Kosten für Treibstoff und Energie', md: 'niedrigere Einnahmen aus Öl und Energie', u: 'günstigere Energiepreise für die Firma', d: 'ungünstigere Energiepreise für die Firma' }),
    byEv('wegen des steigenden Ölpreises', 'wegen des fallenden Ölpreises')),
  gas: T('Gas', byEv('Gas und Strom teurer werden', 'Gas und Strom günstiger werden'),
    four({ pu: 'höhere Einnahmen aus Gas und Strom', pd: 'höhere Energiekosten', mu: 'niedrigere Energiekosten', md: 'niedrigere Einnahmen aus Gas und Strom', u: 'günstigere Energiepreise für die Firma', d: 'ungünstigere Energiepreise für die Firma' }),
    byEv('wegen teurerer Energie', 'wegen günstigerer Energie')),
  zinsen: T('Zinsen', byEv('die Zinsen steigen könnten', 'die Zinsen sinken könnten'),
    four({ pu: 'mehr Zinsertrag', pd: 'teurere Kredite und weniger Nachfrage', mu: 'günstigere Kredite und mehr Nachfrage', md: 'weniger Zinsertrag', u: 'günstigere Bedingungen durch die Zinsen', d: 'ungünstigere Bedingungen durch die Zinsen' }),
    byEv('wegen steigender Zinsen', 'wegen sinkender Zinsen')),
  zentralbank: T('Zinsen', four({ pu: 'die Zentralbank die Zinsen anheben dürfte', pd: 'die Zentralbank die Zinsen anheben dürfte', mu: 'die Zentralbank die Zinsen senken dürfte', md: 'die Zentralbank die Zinsen senken dürfte', u: 'der Zinskurs der Zentralbank die Firma stützt', d: 'der Zinskurs der Zentralbank die Firma belastet' }),
    four({ pu: 'mehr Zinsertrag', pd: 'teurere Kredite und weniger Nachfrage', mu: 'günstigere Kredite und mehr Nachfrage', md: 'weniger Zinsertrag', u: 'günstigere Bedingungen durch die Zinsen', d: 'ungünstigere Bedingungen durch die Zinsen' }),
    byEv('wegen der Zentralbank', 'wegen der Zentralbank')),
  inflation: T('Preise', byEv('die Preise schneller steigen', 'die Teuerung nachlässt'),
    four({ pu: 'höhere Preise, die die Firma weitergeben kann', pd: 'höhere Kosten und sparsamere Kunden', mu: 'stabilere Kosten und kauffreudigere Kunden', md: 'kleinere Preisaufschläge und weniger Gewinn', u: 'bessere Preise und Margen', d: 'höhere Kosten und sparsamere Kunden' }),
    byEv('wegen steigender Preise', 'wegen nachlassender Teuerung')),
  dollar: T('Dollar', byEv('der Dollar stärker wird', 'der Dollar schwächer wird'),
    four({ pu: 'bessere Geschäfte im Export', pd: 'teurere Einkäufe im Ausland', mu: 'günstigere Einkäufe im Ausland', md: 'schwächere Geschäfte im Export', u: 'günstigere Wechselkurse für die Firma', d: 'ungünstigere Wechselkurse für die Firma' }),
    byEv('wegen des starken Dollars', 'wegen des schwachen Dollars')),
  gold: T('Gold', byEv('der Goldpreis steigt', 'der Goldpreis sinkt'), byEff('höhere Einnahmen', 'mehr Vorsicht der Anleger'), byEv('wegen des Goldpreises', 'wegen des Goldpreises')),
  krise: T('Krisen', byEv('die Spannungen in der Welt zunehmen', 'sich die Lage in der Welt beruhigt'),
    four({ pu: 'mehr Aufträge, etwa für Sicherheit und Verteidigung', pd: 'mehr Unsicherheit und vorsichtigere Kunden', mu: 'weniger Unsicherheit und mehr Geschäft', md: 'weniger Aufträge für Sicherheit und Verteidigung', u: 'mehr Geschäft', d: 'mehr Unsicherheit' }),
    byEv('wegen Spannungen im Ausland', 'wegen der Entspannung in der Welt')),
  zoelle: T('Zölle', byEv('neue Zölle drohen', 'der Handelsstreit nachlässt'),
    four({ pu: 'weniger Konkurrenz aus dem Ausland', pd: 'schwierigere Geschäfte im Ausland', mu: 'leichtere Geschäfte im Ausland', md: 'mehr Konkurrenz aus dem Ausland', u: 'leichtere Geschäfte im Ausland', d: 'schwierigere Geschäfte im Ausland' }),
    byEv('wegen drohender Zölle', 'wegen des nachlassenden Handelsstreits')),
  arbeit: T('Arbeitsmarkt', byEv('der Arbeitsmarkt sich bessert', 'der Arbeitsmarkt schwächer wird'),
    four({ pu: 'mehr Kaufkraft und Umsatz', pd: 'höhere Lohnkosten', mu: 'niedrigere Lohnkosten', md: 'weniger Kaufkraft und Umsatz', u: 'mehr Kaufkraft und Umsatz', d: 'weniger Kaufkraft und Umsatz' }),
    byEv('wegen guter Arbeitsmarktdaten', 'wegen schwacher Arbeitsmarktdaten')),
  konjunktur: T('Konjunktur', byEv('die Wirtschaft besser läuft als gedacht', 'die Wirtschaft schwächelt'),
    four({ pu: 'mehr Aufträge und Umsatz', pd: 'höhere Zinsen, weil die Wirtschaft heiß läuft', mu: 'sinkende Zinsen, weil die Wirtschaft schwächelt', md: 'weniger Aufträge und Umsatz', u: 'mehr Aufträge und Umsatz', d: 'weniger Aufträge und Umsatz' }),
    byEv('wegen guter Wirtschaftsdaten', 'wegen schwacher Wirtschaftsdaten')),
  krypto: T('Krypto', byEv('Kryptowerte gefragt sind', 'der Kryptomarkt unter Druck steht'), byEff('mehr Geschäft rund um Kryptowerte', 'Verluste und Unsicherheit rund um Kryptowerte'), byEv('wegen des Kryptomarkts', 'wegen des Kryptomarkts')),
  lieferketten: T('Lieferketten', byEv('Lieferketten gestört sind', 'Lieferketten wieder rund laufen'),
    four({ pu: 'weniger Konkurrenz und höhere Preise', pd: 'Lieferengpässe und höhere Kosten', mu: 'verlässlichere Lieferungen', md: 'sinkende Preise, weil wieder genug Ware da ist', u: 'verlässlichere Lieferungen', d: 'Lieferengpässe und höhere Kosten' }),
    byEv('wegen gestörter Lieferketten', 'wegen entspannter Lieferketten')),
  konsum: T('Konsum', byEv('die Leute in Wiborien mehr einkaufen', 'die Leute in Wiborien weniger einkaufen'),
    byEff('mehr Umsatz', 'weniger Umsatz'), byEv('wegen der Kauflaune', 'wegen der Kaufzurückhaltung')),
  ausblick: T('Branchenaussichten', byEv('die Aussichten für die Branche besser werden', 'die Aussichten für die Branche schlechter werden'),
    byEff('mehr Wachstum in der Branche', 'weniger Wachstum in der Branche'), byEv('wegen besserer Aussichten', 'wegen schlechterer Aussichten')),
  streik: T('Streiks', byEff('bei Konkurrenten gestreikt wird', 'in der Branche gestreikt wird'), byEff('weniger Konkurrenz während des Streiks', 'Produktionsausfälle und weniger Umsatz'), byEff('wegen Streiks bei der Konkurrenz', 'wegen Streiks')),
  proteste: T('Proteste', byEff('Proteste der Firma eher nützen', 'Proteste die Geschäfte stören'), byEff('mehr Rückhalt für die Firma', 'gestörte Geschäfte'), byEff('trotz Protesten', 'wegen Protesten')),
  politik: T('Politik', byEff('die Politik Rückenwind bringt', 'die Politik Gegenwind bringt'), byEff('günstigere Regeln und mehr Gewinn', 'strengere Regeln und weniger Gewinn'), byEff('wegen der Politik', 'wegen der Politik')),
  szenario: T('Szenario', byEff('die Lage der Saison die Firma stützt', 'die Lage der Saison die Firma belastet'), byEff('bessere Geschäfte in dieser Lage', 'schlechtere Geschäfte in dieser Lage'), byEff('wegen der Lage der Saison', 'wegen der Lage der Saison')),
  zahlen: T('Geschäftszahlen', byEff('die neuen Geschäftszahlen gut ankommen', 'die neuen Geschäftszahlen enttäuschen'), byEff('mehr Gewinn als bisher gedacht', 'weniger Gewinn als bisher gedacht'), byEff('wegen guter Geschäftszahlen', 'wegen schwacher Geschäftszahlen')),
  warnung: T('Prognosen', byEff('die Firma ihre Erwartungen anhebt', 'die Firma ihre Erwartungen senkt'), byEff('mehr Gewinn als bisher gedacht', 'weniger Gewinn als bisher gedacht'), byEff('wegen besserer Prognosen', 'wegen gesenkter Prognosen')),
  rating: T('Ratings', byEv('eine Ratingagentur die Firma besser bewertet', 'eine Ratingagentur die Firma schlechter bewertet'), byEff('günstigere Kredite und mehr Vertrauen', 'teurere Kredite und weniger Vertrauen'), byEv('wegen eines besseren Ratings', 'wegen eines schlechteren Ratings')),
  insider: T('Insidergeschäfte', byEv('der Vorstand selbst Aktien kauft', 'der Vorstand selbst Aktien verkauft'), byEff('dass die Firma besser dasteht, als der Kurs zeigt', 'dass die Firma eher schlechter dasteht'), byEv('wegen Insiderkäufen', 'wegen Insiderverkäufen')),
  uebernahme: T('Übernahmen', byEff('eine Übernahme oder Fusion Anleger lockt', 'eine Übernahme oder Fusion Anleger verunsichert'), byEff('einen Aufpreis für die Aktie oder mehr Gewinn nach dem Zusammenschluss', 'Kosten und Risiken durch den Zusammenschluss'), byEff('wegen einer Übernahme', 'wegen einer Übernahme')),
  kapital: T('Kapitalmaßnahmen', byEv('die Firma eigene Aktien zurückkauft', 'die Firma neue Aktien ausgibt'), byEff('mehr Gewinn je Aktie', 'weniger Gewinn je Aktie, weil er auf mehr Aktien verteilt wird'), byEv('wegen eines Aktienrückkaufs', 'wegen neuer Aktien')),
  dividende: T('Ausschüttungen', byEff('eine Ausschüttung Anleger lockt', 'Geld an die Aktionäre ausgezahlt wird'), byEff('eine Ausschüttung', 'weniger Geld in der Firma nach der Ausschüttung'), byEff('wegen einer Ausschüttung', 'wegen einer Ausschüttung')),
  forschung: T('Forschung', byEff('neue Forschungsergebnisse überzeugen', 'neue Forschungsergebnisse enttäuschen'), byEff('erfolgreiche neue Produkte', 'weniger Erfolg mit neuen Produkten'), byEff('wegen guter Studienergebnisse', 'wegen enttäuschender Studienergebnisse')),
  hv: T('Hauptversammlungen', byEff('Anleger sich etwas von der Hauptversammlung versprechen', 'die Hauptversammlung Anleger enttäuscht'), byEff('Beschlüsse, die den Aktionären nützen', 'Beschlüsse, die den Aktionären wenig bringen'), byEff('wegen der Hauptversammlung', 'wegen der Hauptversammlung')),
  insolvenz: T('Pleiten', byEff('eine Pleite der Firma nützt', 'die Firma zahlungsunfähig ist'), byEff('weniger Konkurrenz', 'hohe Verluste für die Aktionäre'), byEff('wegen einer Pleite', 'wegen einer Pleite')),
  rohstoffe: T('Rohstoffe', byEff('sich Rohstoffe und Devisen günstig entwickeln', 'sich Rohstoffe und Devisen ungünstig entwickeln'), byEff('günstigere Rohstoffe oder Wechselkurse', 'teurere Rohstoffe oder ungünstigere Wechselkurse'), byEff('wegen der Rohstoffpreise', 'wegen der Rohstoffpreise')),
  weizen: T('Weizen', byEff('sich der Weizenpreis günstig entwickelt', 'sich der Weizenpreis ungünstig entwickelt'), byEff('günstigere Zutaten oder höhere Einnahmen', 'teurere Zutaten oder geringere Einnahmen'), byEff('wegen des Weizenpreises', 'wegen des Weizenpreises')),
  firma: T('Unternehmen', byEff('es gute Neuigkeiten aus dem Unternehmen gibt', 'es schlechte Neuigkeiten aus dem Unternehmen gibt'), byEff('bessere Geschäfte', 'schlechtere Geschäfte'), byEff('wegen guter Firmennachrichten', 'wegen schlechter Firmennachrichten')),
  sonst: T('sonstige Ereignisse', byEff('ein Ereignis Rückenwind gibt', 'ein Ereignis Gegenwind bringt'), byEff('bessere Aussichten', 'schlechtere Aussichten'), byEff('wegen eines Ereignisses', 'wegen eines Ereignisses')),
};

// Branchenmeldungen ohne klares Thema: wer ist betroffen, was ändert sich (Nebensatz je Richtung)
const SECTOR_WEIL = {
  consumer: ['die Leute in Wiborien mehr einkaufen', 'die Leute in Wiborien weniger einkaufen'],
  tech: ['mehr Technik und Software gefragt ist', 'weniger Technik und Software gefragt ist'],
  auto: ['mehr Autos verkauft werden dürften', 'weniger Autos verkauft werden dürften'],
  banks: ['die Banken bessere Geschäfte erwarten', 'die Banken schlechtere Geschäfte erwarten'],
  defense: ['mehr Geld für Verteidigung ausgegeben werden dürfte', 'weniger Geld für Verteidigung ausgegeben werden dürfte'],
  realestate: ['der Immobilienmarkt anzieht', 'der Immobilienmarkt schwächelt'],
  energy: ['die Energiebranche Rückenwind hat', 'die Energiebranche Gegenwind hat'],
  pharma: ['es gute Nachrichten aus der Pharmabranche gibt', 'es schlechte Nachrichten aus der Pharmabranche gibt'],
  health: ['es gute Nachrichten aus dem Gesundheitswesen gibt', 'es schlechte Nachrichten aus dem Gesundheitswesen gibt'],
  logistics: ['mehr Waren transportiert werden dürften', 'weniger Waren transportiert werden dürften'],
  industry: ['die Industrie mehr Aufträge erwartet', 'die Industrie weniger Aufträge erwartet'],
  materials: ['Chemie und Rohstoffe gefragter sind', 'Chemie und Rohstoffe weniger gefragt sind'],
};
const SECTOR_EXPECT = { consumer: ['mehr Umsatz', 'weniger Umsatz'], defense: ['mehr Aufträge', 'weniger Aufträge'], industry: ['mehr Aufträge', 'weniger Aufträge'], auto: ['mehr verkaufte Autos', 'weniger verkaufte Autos'] };
const sectorName = (k) => SECTORS[k]?.name ?? k;
/** Branchenname für den Fließtext („IT“ statt „Technologie“ ist geläufiger, alle anderen wie in der Spielwelt) */
const sectorShort = (k) => ({ tech: 'IT', defense: 'Rüstung', consumer: 'Konsum', logistics: 'Logistik', media: 'Medien', materials: 'Chemie', realestate: 'Immobilien', telecom: 'Telekom' })[k] ?? sectorName(k);

/** Thema einer Ursache. topic: Themen der Meldung (newsanalysis.js), news: die Meldung selbst (falls vorhanden) */
const TOPIC_THEME = { oil: 'oel', gas: 'gas', rates: 'zinsen', inflation: 'inflation', usd: 'dollar', gold: 'gold', risk: 'krise', tariffs: 'zoelle', labor: 'arbeit', growth: 'konjunktur', crypto: 'krypto', supply: 'lieferketten' };
const UP = /besser|stärker|steig|höher|hebt|Hochstufung|Rekord|Plus|wächst|zieht an|kauf\b|Insiderkauf|Rückkauf/i;
const DOWN = /schlechter|schwächer|sink|fällt|niedriger|senkt|Herabstufung|Minus|schrumpft|Insiderverkauf|gesenkt|Warnung/i;

/**
 * Thema und Ereignisrichtung einer Ursache.
 * @param {string} label Bezeichnung aus causes.js („Nachricht: …“, „Quartalszahlen …“, …)
 * @param {{topics?: Record<string, number>, sectors?: string[], symbol?: string, sentiment?: number, source?: string, id?: string}|null} news
 * @param {string} group Gruppe aus marketwhy.mwGroup
 * @returns {{theme: string, ev: number, sector: string|null}}
 */
export function themeOf(label, news = null, group = '') {
  const l = String(label ?? '');
  const body = l.replace(/^(Nachricht|Szenario|Abstimmung|Gesetz beschlossen|Erdgas|Weizen|Krypto|Rating|Lieferkette|Streik): ?/, '');
  const evTxt = UP.test(body) && !DOWN.test(body) ? 1 : DOWN.test(body) && !UP.test(body) ? -1 : 0;
  if (group === 'szenario' || /^Szenario/.test(l)) return { theme: 'szenario', ev: 0, sector: null };
  if (news) {
    const tp = Object.entries(news.topics ?? news.analysis?.topics ?? {}).filter(([k, v]) => TOPIC_THEME[k] && Math.abs(v) >= 0.15).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
    if (tp) return { theme: TOPIC_THEME[tp[0]], ev: sgn(tp[1]), sector: null };
    const src = String(news.source ?? ''), id = String(news.id ?? '');
    const sen = Number(news.sentiment ?? 0);
    const ev = Math.abs(sen) >= 0.05 ? sgn(sen) : evTxt;
    if (/Zentralbank/i.test(src) || /^(cb|fg)-/.test(id)) return { theme: 'zentralbank', ev: 0, sector: null };
    if (/Konsum|Einzelhandel|Kauflaune|einkauf|Kaufzurückhaltung/i.test(l)) return { theme: 'konsum', ev, sector: 'consumer' };
    if (/Ratingagentur/i.test(src) || /^rating-/.test(id)) return { theme: 'rating', ev, sector: null };
    if (/Statistikamt|Einkaufsmanager|Wirtschaftsforschung/i.test(src) || /^(macro|pmi)-/.test(id)) return { theme: 'konjunktur', ev, sector: null };
    if (/Parlament|Regierung|Finanzministerium|Wahl/i.test(src) || /^(bill|pol|wahl|budget)-/.test(id)) return { theme: 'politik', ev, sector: null };
    if (news.symbol && !['GAS', 'OEL', 'WIBC'].includes(news.symbol)) return { theme: 'firma', ev, sector: null };
    const sec = (news.sectors ?? []).find((s) => SECTORS[s]) ?? null;
    if (sec) return { theme: sec === 'consumer' ? 'konsum' : `sektor:${sec}`, ev, sector: sec };
    return { theme: 'sonst', ev, sector: null };
  }
  if (/Zinsentscheid|Zinssignal|Zentralbank|Leitzins/.test(l)) return { theme: 'zentralbank', ev: 0, sector: null };
  if (/^Quartalszahlen|Gewinnserie/.test(l)) return { theme: 'zahlen', ev: 0, sector: null };
  if (/Gewinnwarnung|Prognose/.test(l)) return { theme: 'warnung', ev: evTxt || -1, sector: null };
  if (/Konsumklima/.test(l)) return { theme: 'konsum', ev: 0, sector: null };
  if (/Frühindikator|Konjunktur/.test(l)) return { theme: 'konjunktur', ev: evTxt, sector: null };
  if (/^Branchenausblick/.test(l)) return { theme: 'ausblick', ev: /besser/.test(l) ? 1 : /schwächer/.test(l) ? -1 : 0, sector: null };
  if (/^Streik/.test(l)) return { theme: 'streik', ev: 0, sector: null };
  if (/^Lieferkette/.test(l)) return { theme: 'lieferketten', ev: 1, sector: null };
  if (/Proteste/.test(l)) return { theme: 'proteste', ev: 0, sector: null };
  if (/^Abstimmung|^Gesetz|Lobby/.test(l)) return { theme: 'politik', ev: 0, sector: null };
  if (/^Erdgas/.test(l)) return { theme: 'gas', ev: evTxt, sector: null };
  if (/^Weizen/.test(l)) return { theme: 'weizen', ev: 0, sector: null };
  if (/^Krypto/.test(l)) return { theme: 'krypto', ev: evTxt, sector: null };
  if (/^Rohstoffe/.test(l)) return { theme: 'rohstoffe', ev: 0, sector: null };
  if (/^Rating/.test(l)) return { theme: 'rating', ev: /Hochstufung/.test(l) ? 1 : /Herabstufung/.test(l) ? -1 : 0, sector: null };
  if (/Directors|Insider/.test(l)) return { theme: 'insider', ev: /verkauf/i.test(l) ? -1 : /kauf/i.test(l) ? 1 : 0, sector: null };
  if (/Fusion|Übernahme|Abspaltung|Squeeze|Pflichtangebot/.test(l)) return { theme: 'uebernahme', ev: 0, sector: null };
  if (/Kapitalerhöhung/.test(l)) return { theme: 'kapital', ev: -1, sector: null };
  if (/Aktienrückkauf/.test(l)) return { theme: 'kapital', ev: 1, sector: null };
  if (/Ausschüttung|Dividende/.test(l)) return { theme: 'dividende', ev: 0, sector: null };
  if (/Studienergebnis/.test(l)) return { theme: 'forschung', ev: 0, sector: null };
  if (/Hauptversammlung|Beschlüsse/.test(l)) return { theme: 'hv', ev: 0, sector: null };
  if (/Insolvenz|Börsenrückzug/.test(l)) return { theme: 'insolvenz', ev: -1, sector: null };
  if (/Ad-hoc|Aktivist|Vorstand|Strategie|Investorentag|Leerverk/.test(l)) return { theme: 'firma', ev: evTxt, sector: null };
  if (group === 'unternehmen') return { theme: 'firma', ev: evTxt, sector: null };
  if (group === 'konjunktur') return { theme: 'konjunktur', ev: evTxt, sector: null };
  if (group === 'politik') return { theme: 'politik', ev: 0, sector: null };
  if (group === 'zentralbank') return { theme: 'zentralbank', ev: 0, sector: null };
  if (group === 'rohstoffe') return { theme: 'rohstoffe', ev: 0, sector: null };
  return { theme: 'sonst', ev: evTxt, sector: null };
}

/** Texte eines Themas für eine Wirkung (eff ±1); Branchenthemen „sektor:xyz“ aus SECTOR_WEIL */
export function themeText(theme, ev, eff) {
  if (String(theme).startsWith('sektor:')) {
    const k = theme.slice(7), w = SECTOR_WEIL[k], e = SECTOR_EXPECT[k];
    const up = (ev || eff) > 0;
    return {
      name: sectorShort(k),
      weil: w ? w[up ? 0 : 1] : `es ${up ? 'gute' : 'schlechte'} Nachrichten für die Branche ${sectorName(k)} gibt`,
      expect: e ? e[eff > 0 ? 0 : 1] : eff > 0 ? 'bessere Geschäfte in der Branche' : 'schlechtere Geschäfte in der Branche',
      wegen: `wegen ${up ? 'guter' : 'schlechter'} Branchennachrichten`,
    };
  }
  const t = THEMES[theme] ?? THEMES.sonst;
  return {
    name: t.name,
    weil: t.weil(ev, eff) ?? `Nachrichten zum Thema ${t.name} die Firma ${eff > 0 ? 'stützen' : 'belasten'}`,
    expect: t.expect(ev, eff),
    wegen: (t.wegen ? t.wegen(ev, eff) : null) ?? `wegen Nachrichten zu ${t.name}`,
  };
}

// ------------------------------------------------------------------ Begriffe in Alltagssprache
/** Gruppen der Zerlegung je Aktie (Balken und Detail) */
export const PART_LABEL = {
  meldungen: 'Meldungen und Ereignisse',
  markt: 'Der ganze Markt bewegt sich mit',
  branche: 'Alle Firmen dieser Branche',
  handel: 'Handel ohne neue Nachricht',
};
/** „Handel ohne Nachricht“ mit Richtung: mehr Verkäufer als Käufer oder umgekehrt */
export const handelLabel = (v) => (v < 0 ? 'Mehr Verkäufer als Käufer, ohne neue Nachricht' : v > 0 ? 'Mehr Käufer als Verkäufer, ohne neue Nachricht' : 'Käufer und Verkäufer halten sich die Waage');

/** Teile einer Aktie für den Balken: Ereignisse (Summe), ganzer Markt, Branche, Handel ohne Nachricht (in %) */
export function stockParts(s) {
  const ev = (s.causes ?? []).reduce((a, c) => a + (Number(c.pct) || 0), 0);
  const own = Number.isFinite(s.idio) ? s.idio : (s.rest ?? 0);
  const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
  return [
    { k: 'meldungen', v: r2(Number.isFinite(s.eventPct) ? s.eventPct : ev) },
    { k: 'markt', v: r2(s.markt ?? 0) },
    { k: 'branche', v: r2(s.branche ?? 0) },
    { k: 'handel', v: r2(own) },
  ];
}

// ------------------------------------------------------------------ Satz je Aktie
/**
 * Treiber einer Aktie: Themen (Ursachen gleichen Themas und gleicher Richtung zusammengefasst), ganzer Markt, Branche,
 * Handel ohne Nachricht. Sortiert nach Betrag.
 * @param {{causes?: {label: string, pct: number, theme?: string, ev?: number, news?: any, isNews?: boolean}[], markt?: number, branche?: number, idio?: number, rest?: number}} s
 */
export function drivers(s, { min = 0.1 } = {}) {
  const out = [];
  const by = new Map();
  for (const c of s.causes ?? []) {
    const v = Number(c.pct) || 0;
    if (!v) continue;
    const th = c.theme ?? 'sonst';
    const key = `${th}|${sgn(v)}`;
    const g = by.get(key) ?? { kind: 'thema', theme: th, ev: c.ev ?? 0, v: 0, n: 0, news: 0, labels: [] };
    g.v += v; g.n++; if (c.isNews || /^Meldung „/.test(c.label)) g.news++;
    if (!g.ev && c.ev) g.ev = c.ev;
    g.labels.push(c.label);
    by.set(key, g);
  }
  out.push(...by.values());
  if (Number.isFinite(s.markt)) out.push({ kind: 'markt', v: s.markt });
  if (Number.isFinite(s.branche)) out.push({ kind: 'branche', v: s.branche, sector: s.sector ?? null });
  const own = Number.isFinite(s.idio) ? s.idio : s.rest;
  if (Number.isFinite(own)) out.push({ kind: 'handel', v: own });
  return out.filter((d) => Math.abs(d.v) >= min).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
}

/** Anzahl-Hinweis in Klammern: „drei Meldungen dazu, zusammen −3,4 %“ oder nur der Wert */
function detail(d) {
  if (d.kind === 'thema' && d.n >= 2) {
    const what = d.news === d.n ? 'Meldungen' : 'Anlässe';
    return `${zahl(d.n)} ${what} dazu, zusammen ${pctTxt(d.v)}`;
  }
  if (d.kind === 'thema' && d.news === 1) return `eine Meldung dazu, ${pctTxt(d.v)}`;
  return pctTxt(d.v);
}

/** Nebensatz („… weil X“) eines Treibers */
function weil(d, sector) {
  if (d.kind === 'markt') return d.v > 0 ? 'der ganze Markt nach oben zieht' : 'der ganze Markt nachgibt';
  if (d.kind === 'branche') return `alle Firmen der Branche ${sectorName(sector ?? d.sector)} ${d.v > 0 ? 'zulegen' : 'nachgeben'}`;
  if (d.kind === 'handel') return d.v > 0 ? 'heute viele Anleger ohne neue Nachricht kaufen' : 'heute viele Anleger ohne neue Nachricht verkaufen';
  return themeText(d.theme, d.ev, sgn(d.v)).weil;
}

const VERB = { up: ['steigt', 'legt zu', 'gewinnt'], down: ['fällt', 'gibt nach', 'verliert'] };
// „Dass X steigt“: Verb im Nebensatz (trennbare Verben zusammen)
const VERB_SUB = { steigt: 'steigt', 'legt zu': 'zulegt', gewinnt: 'gewinnt', fällt: 'fällt', 'gibt nach': 'nachgibt', verliert: 'verliert' };

/**
 * Klartext je Aktie: zwei bis drei Sätze. Größter Treiber in Richtung der Bewegung zuerst, dann weitere in dieselbe
 * Richtung, zuletzt die stärkste Gegenkraft. Ohne nennenswerte Bewegung: was sich gegenseitig aufhebt.
 * @param {{name: string, symbol?: string, change: number, sector?: string, causes?: any[], markt?: number, branche?: number, idio?: number}} s
 * @param {{seed?: string}} o
 * @returns {string}
 */
export function stockText(s, { seed = '' } = {}) {
  const name = shortName(s.name ?? s.symbol ?? 'Die Aktie');
  const ch = Number(s.change) || 0;
  const r = seedOf(`${seed}|${s.symbol ?? name}`);
  const ds = drivers(s);
  const sec = s.sector ?? null;
  if (Math.abs(ch) < 0.15) {
    const up = ds.find((d) => d.v > 0), dn = ds.find((d) => d.v < 0);
    if (up && dn && Math.min(Math.abs(up.v), Math.abs(dn.v)) >= 0.3) {
      return `${name} bewegt sich kaum (${pctTxt(ch)}): Gute und schlechte Einflüsse heben sich fast auf. Nach oben zieht, dass ${weil(up, sec)} (${detail(up)}); nach unten zieht, dass ${weil(dn, sec)} (${detail(dn)}).`;
    }
    return `${name} bewegt sich kaum (${pctTxt(ch)}); ${pick(['einen klaren Anlass gibt es heute nicht', 'heute fehlt ein klarer Anlass', 'große Nachrichten gibt es heute nicht'], r)}.`;
  }
  const dir = sgn(ch);
  const same = ds.filter((d) => sgn(d.v) === dir);
  const counter = ds.filter((d) => sgn(d.v) === -dir);
  const verb = pick(VERB[dir > 0 ? 'up' : 'down'], r, 1);
  const out = [];
  const main = same[0];
  if (!main) {
    out.push(`${name} ${verb} ${pctTxt(ch)}, ohne dass sich ein einzelner Grund klar abzeichnet.`);
  } else {
    const w = weil(main, sec), dt = detail(main);
    const v = pick([0, 1, 2], r, 2);
    // trennbare Verben: „gibt vor allem nach, weil …“
    const [stem, part] = verb.includes(' ') ? verb.split(' ') : [verb, ''];
    if (v === 0) out.push(`${name} ${stem} vor allem${part ? ` ${part}` : ''}, weil ${w} (${dt}).`);
    else if (v === 1) out.push(`Dass ${name} ${VERB_SUB[verb]}, liegt vor allem daran, dass ${w} (${dt}).`);
    else out.push(`${name} ${verb} – hauptsächlich, weil ${w} (${dt}).`);
  }
  // weitere Treiber in dieselbe Richtung (höchstens zwei, absteigend)
  const more = same.slice(1, 3).filter((d) => Math.abs(d.v) >= 0.15);
  more.forEach((d, k) => {
    if (d.kind === 'markt') { out.push(`Der ganze Markt ${d.v > 0 ? 'zieht mit nach oben' : 'zieht mit nach unten'} (${detail(d)}).`); return; }
    const lead = k === 0 ? pick(['Dazu kommt, dass', 'Hinzu kommt, dass'], r, 3) : pick(['Außerdem wirkt mit, dass', 'Zudem spielt eine Rolle, dass'], r, 4);
    out.push(`${lead} ${weil(d, sec)} (${detail(d)}).`);
  });
  // stärkste Gegenkraft
  const c = counter[0];
  if (c && Math.abs(c.v) >= 0.15) {
    const leicht = Math.abs(c.v) < Math.max(0.5, Math.abs(ch) / 3) ? 'leicht ' : '';
    const verbC = c.v > 0 ? 'gestützt' : 'gebremst';
    if (c.kind === 'markt') out.push(`Der ganze Markt hat ${leicht}${verbC} (${detail(c)}).`);
    else if (c.kind === 'branche') out.push(`Die übrigen Firmen der Branche ${sectorName(sec)} haben ${leicht}${verbC} (${detail(c)}).`);
    else out.push(`${leicht ? `Etwas ${verbC}` : c.v > 0 ? 'Gestützt' : 'Gebremst'} hat dagegen, dass ${weil(c, sec)} (${detail(c)}).`);
  }
  return out.join(' ');
}

// ------------------------------------------------------------------ Wirkungskette
/**
 * Wirkungskette einer Ursache: Meldung → betroffen → Erwartung → Käufer/Verkäufer → Kurs.
 * @param {{label: string, theme: string, ev?: number, news?: {title?: string, symbol?: string, sectors?: string[]}|null}} c
 * @param {{name: string, pct: number}[]} hit betroffene Werte mit ihrer Veränderung durch diese Ursache (stärkster zuerst)
 * @param {{nameOf?: (sym: string) => string}} o
 * @returns {{k: string, t: string}[]}
 */
export function chainSteps(c, hit, { nameOf = (x) => x } = {}) {
  const lead = hit[0];
  const eff = sgn(lead?.pct ?? 0) || 1;
  const tt = themeText(c.theme, c.ev ?? 0, eff);
  const n = c.news ?? null;
  const title = n?.title ?? String(c.label ?? '').replace(/^Nachricht: /, '').replace(/^Meldung „(.*)“$/, '$1');
  const steps = [{ k: 'meldung', t: n || /^(Nachricht: |Meldung „)/.test(c.label) ? `Meldung: „${clip(title, 120)}“` : `Ereignis: ${clip(title, 120)}` }];
  let who;
  if (n?.symbol && !['GAS', 'OEL', 'WIBC'].includes(n.symbol)) who = `Betrifft direkt ${shortName(nameOf(n.symbol))}`;
  else if (n?.sectors?.length) who = `Betrifft die Branche${n.sectors.length > 1 ? 'n' : ''} ${n.sectors.slice(0, 3).map(sectorName).join(', ')}`;
  else if (['oel', 'gas', 'zinsen', 'zentralbank', 'inflation', 'dollar', 'krise', 'zoelle', 'arbeit', 'konjunktur', 'konsum', 'lieferketten'].includes(c.theme)) who = 'Betrifft die ganze Wirtschaft – manche Branchen stärker als andere';
  else if (hit.length === 1) who = `Betrifft ${shortName(lead.name)}`;
  else who = `Betrifft ${hit.slice(0, 3).map((h) => shortName(h.name)).join(', ')}`;
  steps.push({ k: 'betroffen', t: who });
  steps.push({ k: 'erwartung', t: `Anleger erwarten ${tt.expect}${hit.length > 1 ? ` (bei ${shortName(lead.name)})` : ''}` });
  steps.push({ k: 'handel', t: eff > 0 ? 'Mehr Anleger wollen kaufen als verkaufen' : 'Mehr Anleger wollen verkaufen als kaufen' });
  const mixed = hit.some((h) => sgn(h.pct) === -eff && Math.abs(h.pct) >= 0.1);
  steps.push({ k: 'kurs', t: `Kurs: ${hit.slice(0, 3).map((h) => `${shortName(h.name)} ${pctTxt(h.pct)}`).join(', ')}${mixed ? ' – andere Werte reagieren gegenläufig' : ''}` });
  return steps;
}

// ------------------------------------------------------------------ Tagesfazit
/**
 * Ein, zwei Sätze für den ganzen Markt.
 * @param {{change: number, name?: string}} index Leitindex
 * @param {{name: string, sector: string, change: number, causes: {theme: string, ev: number, pct: number}[], markt?: number, branche?: number, idio?: number}[]} all alle Aktien
 * @returns {string}
 */
export function dayFazit(index, all) {
  const n = Math.max(1, all.length);
  const th = new Map();   // Thema|Richtung → Summe der Wirkung (gleich gewichtet je Aktie)
  for (const s of all) for (const c of s.causes ?? []) {
    const v = Number(c.pct) || 0;
    if (Math.abs(v) < 0.05) continue;
    const name = themeText(c.theme, c.ev ?? 0, sgn(v)).name;
    const key = `${name}|${sgn(v)}`;
    const x = th.get(key) ?? { name, dir: sgn(v), sum: 0 };
    x.sum += v / n; th.set(key, x);
  }
  const neg = [...th.values()].filter((x) => x.dir < 0).sort((a, b) => a.sum - b.sum);
  const pos = [...th.values()].filter((x) => x.dir > 0).sort((a, b) => b.sum - a.sum);
  const negSum = neg.reduce((a, x) => a + x.sum, 0), posSum = pos.reduce((a, x) => a + x.sum, 0);
  const ch = Number(index?.change) || 0;
  // „zu …“ verlangt den Dativ: Rohstoffe → Rohstoffen
  const DAT = { Rohstoffe: 'Rohstoffen', Zölle: 'Zöllen', Proteste: 'Protesten', Insidergeschäfte: 'Insidergeschäften', Preise: 'Preisen', 'sonstige Ereignisse': 'sonstigen Ereignissen' };
  const names = (xs) => { const t = [...new Set(xs.slice(0, 2).map((x) => DAT[x.name] ?? x.name))]; return t.length > 1 ? `${t[0]} und ${t[1]}` : t[0]; };
  let first;
  const tone = Math.abs(negSum) < 0.05 && posSum < 0.05 ? 0 : -negSum > posSum * 1.25 ? -1 : posSum > -negSum * 1.25 ? 1 : 0;
  if (tone < 0) first = `Heute überwiegen schlechte Nachrichten zu ${names(neg)}`;
  else if (tone > 0) first = `Heute überwiegen gute Nachrichten zu ${names(pos)}`;
  else if (pos.length && neg.length) first = `Gute Nachrichten zu ${names(pos)} und schlechte zu ${names(neg)} halten sich heute etwa die Waage`;
  else first = 'Neue Nachrichten gibt es heute kaum; die Kurse bewegen sich vor allem durch Kauf und Verkauf ohne Anlass';
  const mkt = Math.abs(ch) < 0.15 ? 'der Markt insgesamt tritt auf der Stelle' : `der ${index?.name ?? 'Leitindex'} ${ch > 0 ? 'steigt' : 'fällt'} um ${pctTxt(Math.abs(ch)).slice(1)}`;
  // Branche mit der deutlichsten Bewegung (Mittel ihrer Aktien), bevorzugt gegen den Grundton
  const sec = new Map();
  for (const s of all) {
    if (!s.sector) continue;
    const x = sec.get(s.sector) ?? { k: s.sector, n: 0, ch: 0, th: new Map() };
    x.n++; x.ch += Number(s.change) || 0;
    for (const c of s.causes ?? []) {
      const v = Number(c.pct) || 0;
      const t = themeText(c.theme, c.ev ?? 0, sgn(v));
      const key = `${c.theme}|${sgn(v)}|${c.ev ?? 0}`;
      const y = x.th.get(key) ?? { v: 0, wegen: t.wegen };
      y.v += v; x.th.set(key, y);
    }
    sec.set(s.sector, x);
  }
  const rows = [...sec.values()].filter((x) => x.n >= 1).map((x) => ({ ...x, avg: x.ch / x.n }));
  const toneDir = tone || sgn(ch);
  const cand = rows.filter((x) => Math.abs(x.avg) >= 0.8).sort((a, b) => (sgn(b.avg) === -toneDir) - (sgn(a.avg) === -toneDir) || Math.abs(b.avg) - Math.abs(a.avg));
  let second = '';
  const b = cand[0];
  if (b) {
    const dir = sgn(b.avg);
    // Grund: stärkstes Thema in derselben Richtung, das mindestens ein Drittel der Bewegung trägt
    const why = [...b.th.values()].filter((y) => sgn(y.v) === dir && Math.abs(y.v / b.n) >= Math.abs(b.avg) / 3).sort((p, q) => Math.abs(q.v) - Math.abs(p.v))[0];
    const verb = dir > 0 ? 'legt' : 'gibt';
    const tail = dir > 0 ? 'zu' : 'nach';
    second = why ? `${sectorShort(b.k)} ${verb} ${why.wegen} ${tail} (${pctTxt(b.avg)} im Schnitt).` : `${sectorShort(b.k)} ${verb} ohne besondere Nachricht ${tail} (${pctTxt(b.avg)} im Schnitt).`;
  }
  return `${first}; ${mkt}.${second ? ` ${second}` : ''}`;
}

// ------------------------------------------------------------------ Einordnung gegen die übliche Schwankung
/**
 * Übliche Tagesbewegung einer Aktie (mittlere absolute Tagesveränderung in %): aus den letzten Tagesschlüssen, sonst aus
 * der Jahresvolatilität. @param {number[]} closes aufsteigend @param {number} volPa Volatilität p. a. (Bruch) @param {number} daysPerYear
 */
export function typicalDay(closes = [], volPa = 0.3, daysPerYear = 252) {
  const c = closes.filter((x) => Number.isFinite(x) && x > 0);
  if (c.length >= 6) {
    let s = 0;
    for (let i = 1; i < c.length; i++) s += Math.abs(Math.log(c[i] / c[i - 1]));
    const m = (s / (c.length - 1)) * 100;
    if (m > 0.05) return Math.min(15, m);
  }
  return Math.max(0.3, Math.min(8, (volPa / Math.sqrt(Math.max(20, daysPerYear))) * 0.8 * 100));
}

/**
 * Einordnung einer Tagesveränderung gegen die übliche Schwankung. Tagesbewegungen wachsen ungefähr mit der Wurzel der
 * Zeit: das Vierfache einer Woche (5 Tage) wäre etwa √5 ≈ 2,2 übliche Tage.
 * @returns {{level: 'ruhig'|'normal'|'kraeftig'|'stark'|'sehr', text: string, satz: string, days: number}}
 */
export function usualMove(change, typical) {
  const t = Math.max(0.05, Number(typical) || 1);
  const r = Math.abs(Number(change) || 0) / t;
  const days = Math.round(r * r * 10) / 10;
  const u = (level, text, satz) => ({ level, text, satz, days });
  if (r < 0.5) return u('ruhig', 'ein ruhiger Tag: weniger Bewegung als sonst üblich', 'Für diese Aktie ist das ein ruhiger Tag: weniger Bewegung als sonst üblich.');
  if (r < 1.5) return u('normal', 'im Rahmen der üblichen Schwankung', 'Das liegt im Rahmen der üblichen Schwankung.');
  if (r < 2) return u('kraeftig', 'kräftiger als üblich: etwa so viel wie sonst in zwei, drei Tagen', 'Das ist kräftiger als üblich: etwa so viel wie sonst in zwei, drei Tagen.');
  if (r < 3.2) return u('stark', 'ungewöhnlich stark: etwa so viel wie sonst in einer Woche', 'Das ist ungewöhnlich stark: etwa so viel wie sonst in einer Woche.');
  if (r < 4.6) return u('stark', 'sehr ungewöhnlich: etwa so viel wie sonst in zwei bis vier Wochen', 'Das ist sehr ungewöhnlich: etwa so viel wie sonst in zwei bis vier Wochen.');
  return u('sehr', 'außergewöhnlich: mehr als sonst in einem ganzen Monat', 'Das ist außergewöhnlich: mehr als sonst in einem ganzen Monat.');
}

/** Betrag in Euro, deutsch: „−34 €“, „+1.250 €“ */
export const eurTxt = (x) => `${x > 0 ? '+' : x < 0 ? MINUS : '±'}${de(Math.abs(Math.round(x)), 0)} €`;
