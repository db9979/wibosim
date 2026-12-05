// Staatshaushalt Wiboriens: Posten, Zuordnung von Gesetzen zu Haushaltsbereichen und Umrechnung in Mrd. €.
// Reine Daten und Rechenregeln ohne DOM – Server (src/budget.js) und Politik-Ansicht nutzen dieselben Tabellen.
//
// Alle Haushaltswerte sind in % des nominalen BIP p. a. Das nominale BIP ist fiktiv: Es startet bei BIP_START Mrd. €
// und wächst Tag für Tag mit dem nominalen Wachstum (realer Zuwachs + Inflation). Die Größenordnung passt zu den
// Vorlagen im Katalog (z. B. „Halbleiter-Förderprogramm (20 Mrd.)“ kostet 0,5 % des BIP).

export const BIP_START = 4000;   // Mrd. Wiborien-€

/** Einnahmen nach Art (Schlüssel, Bezeichnung, kurze Erklärung) */
export const REV = [
  ['inc', 'Einkommensteuer', 'Lohn- und Einkommensteuer der Haushalte – sinkt mit steigender Arbeitslosigkeit.'],
  ['corp', 'Unternehmensteuern', 'Körperschaft- und Gewerbesteuer – schwankt stark mit der Konjunktur.'],
  ['vat', 'Mehrwertsteuer', 'Steuer auf den Konsum – steigt mit den Preisen, auch mit teurer Energie.'],
  ['nrg', 'Energie- und CO₂-Steuern', 'Mengensteuern auf Kraftstoff, Strom und Gas – teure Energie senkt den Verbrauch und damit die Einnahmen.'],
  ['oth', 'Sonstige Einnahmen', 'Zölle, Maut, Abgaben, Gebühren und Gewinne staatlicher Betriebe.'],
];
/** Ausgaben nach Bereich */
export const EXP = [
  ['social', 'Soziales', 'Renten-Zuschüsse, Arbeitslosengeld, Gesundheit und Pflege – steigt im Abschwung.'],
  ['interest', 'Zinsen', 'Zinsen auf die Staatsschulden: Altschulden zum Altzins, neue zum Marktzins der Anleihen.'],
  ['edu', 'Bildung & Forschung', 'Schulen, Hochschulen und Forschung.'],
  ['def', 'Verteidigung', 'Streitkräfte und Ausrüstung.'],
  ['infra', 'Infrastruktur & Wohnen', 'Straßen, Schienen, Netze, Glasfaser und Wohnungsbau.'],
  ['energy', 'Energie & Klima', 'Förderung von Netzen, Wasserstoff, Wärme, Entlastungen bei Energiepreisen und Reserven.'],
  ['subs', 'Subventionen', 'Förderprogramme und Zulagen für Unternehmen und Branchen.'],
  ['other', 'Verwaltung & Sonstiges', 'Verwaltung, Justiz, Polizei, Zuweisungen an die Regionen und alles Übrige.'],
];
export const REV_LABEL = Object.fromEntries(REV.map(([k, l]) => [k, l]));
export const EXP_LABEL = Object.fromEntries(EXP.map(([k, l]) => [k, l]));

/**
 * Bereich eines Gesetzes. Schlüssel mit „r:“ betreffen die Einnahmen (positive Kosten = weniger Einnahmen),
 * alle übrigen die Ausgaben. Gesetze ohne Haushaltswirkung haben trotzdem einen Bereich (für die Anzeige).
 */
export const BILL_AREA = {
  chips: 'subs', evtax: 'subs', banktax: 'r:corp', defense: 'def', h2: 'energy', drugprc: 'social', vat: 'r:vat',
  tariff: 'r:oth', debt: 'infra', aiact: 'other', bureau: 'other', co2: 'r:nrg', minwage: 'r:inc', corptax: 'r:corp',
  bankreg: 'other', gridexp: 'energy', pharmrd: 'subs', retire: 'social', oilres: 'energy', gasbrake: 'energy',
  gasstore: 'energy', grainexp: 'other', grainres: 'other', export: 'subs', wealth: 'r:oth', rentcap: 'other',
  housing: 'infra', fiber: 'infra', toll: 'r:oth', adban: 'other', chemreg: 'other', care: 'social', heatnet: 'energy',
};
/** Bausteine der Spielervorlagen */
export const TEMPLATE_AREA = { foerder: 'subs', steuer: 'r:corp', dereg: 'other', abgabe: 'r:oth', regul: 'other', klima: 'r:nrg', gruen: 'energy' };

/**
 * Bereich aus dem Schlüssel einer Vorlage bzw. eines Gesetzes: Katalog-ID, „pp:<Baustein>:<Branche>“ (Spieler,
 * „Frag das Volk“) oder „repeal:<Schlüssel>“ (Aufhebung – gleicher Bereich wie das Gesetz).
 */
export function areaOf(key) {
  let k = String(key ?? '');
  if (k.startsWith('repeal:')) k = k.slice(7);
  if (k.startsWith('pp:')) return TEMPLATE_AREA[k.split(':')[1]] ?? 'other';
  return BILL_AREA[k] ?? 'other';
}

/** Bezeichnung eines Bereichs mit Seite, z. B. „Einnahmen: Mehrwertsteuer“ bzw. „Ausgaben: Soziales“ */
export function areaLabel(area) {
  const a = String(area ?? 'other');
  return a.startsWith('r:') ? `Einnahmen: ${REV_LABEL[a.slice(2)] ?? 'Sonstige'}` : `Ausgaben: ${EXP_LABEL[a] ?? 'Verwaltung & Sonstiges'}`;
}

/** Haushaltswirkung in % des BIP → Mrd. € pro Jahr */
export const toMrd = (pct, gdpNom = BIP_START) => (Number(pct) || 0) * (Number(gdpNom) || BIP_START) / 100;

/** Mrd. € lesbar: ab 10 ohne Nachkommastelle, darunter mit einer (bzw. „Mio. €“ unter 1 Mrd.) */
export function fmtMrd(mrd) {
  const a = Math.abs(Number(mrd) || 0);
  const nf = (x, d) => x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  if (a > 0 && a < 1) return `${nf(a * 1000, 0)} Mio. €`;
  return `${nf(a, a >= 10 ? 0 : 1)} Mrd. €`;
}

/**
 * Kurztext zur Haushaltswirkung einer Vorlage: „kostet 20 Mrd. € pro Jahr“ / „bringt 12 Mrd. € pro Jahr“ /
 * „haushaltsneutral“. Für Einnahmen-Bereiche heißt eine positive Wirkung weniger Einnahmen (also ebenfalls „kostet“).
 */
export function billMoneyText(cost, gdpNom = BIP_START) {
  const c = Number(cost) || 0;
  if (Math.abs(c) < 1e-9) return 'haushaltsneutral';
  return `${c > 0 ? 'kostet' : 'bringt'} ${fmtMrd(toMrd(c, gdpNom))} pro Jahr`;
}
