// Buchhaltung der Spielerfirmen, Regeln (rein, ohne Zustand und ohne Zufall): Kontenrahmen, Kapitalflussklassen,
// Branchenwerte für Personal und Lohn, Kalibrierung der Eröffnung auf den erwarteten Quartalsgewinn, Plan-GuV als reine
// Funktion der Treiber, Ertragsteuern mit Verlustvortrag, Eröffnungsbilanz aus den heutigen Bilanzwerten.
// Bauplan: docs/FIRMA-BUCHHALTUNG.md (Abschnitte 3, 5, 6, 8). Buchungen und Abschluss stehen in firmacc.js.
//
// Vorzeichen: Salden werden „Soll positiv“ geführt. Aktiva und Aufwand haben positive, Passiva (mit Eigenkapital) und
// Erträge negative Salden; jede Buchung summiert sich zu 0, darum auch alle Salden zusammen. Für Anzeige und Berichte
// rechnet val() in die übliche Darstellung um (alle Posten positiv auf ihrer Seite).
import { SECTOR_SC } from './scrules.js';
import { ENERGY, REGIONS, COST_BASE } from './firmrules.js';

/** Version des Hauptbuchs (pf.acc.v) */
export const ACC_V = 1;
/** Ertragsteuersatz (wie credit.TAX) */
export const TAX = 0.25;
/** Gezeichnetes Kapital je Aktie (Nennwert) */
export const PAR = 1;
/** „Übrige Betriebskosten“ mindestens dieser Anteil der Kosten vor Abschreibungen (Kalibrierung) */
export const KAL_MIN = 0.08;
/** Kosten vor Abschreibungen mindestens dieser Anteil am Umsatz (sonst wächst der Umsatz, die Marge sinkt) */
export const C_MIN = 0.3;
/** Nutzungsdauer der Sachanlagen in Quartalen (Kalibrierung, Anlagenspiegel) */
export const LIFE_MIN = 12, LIFE_MAX = 80;
/** Kapitalflussklassen */
export const CF = ['lfd', 'inv', 'fin'];
export const CF_LABEL = { lfd: 'laufende Geschäftstätigkeit', inv: 'Investitionen', fin: 'Finanzierung' };
/** Arten einer Buchung */
export const KINDS = ['op', 'einmal', 'fin', 'kapital', 'abschluss', 'eroeffnung', 'abw'];
// 'abw' (Stufe 4): laufende Abweichung vom Plan in ihrer Kostenart (Abrechnung Energie, Einkauf, Logistik, Vertrieb,
// Tarif, laufende Projektkosten, Zinsaufschlag …) – im operativen Ergebnis, aber nicht im bereinigten (wie Einmaleffekte
// wertwirksam über die Wertbrücke)

// ====================================================================== Kontenrahmen (Abschnitt 3.1)
// grp: aktiva | passiva | ertrag | aufwand · sub: Bilanzgruppe · cf: Kapitalflussklasse der Gegenbuchung (indirekte
// Rechnung: Änderung des Kontos gehört in diese Klasse; Abschreibungen zählen zu den Investitionen, weil sie Anlagen
// mindern, die erklärte Dividende zur Finanzierung)
const A = (sub, cf, label) => ({ grp: 'aktiva', sub, cf, label });
const P = (sub, cf, label) => ({ grp: 'passiva', sub, cf, label });
const AUF = (label, cf = 'lfd') => ({ grp: 'aufwand', sub: 'GUV', cf, label });
export const ACCOUNTS = {
  AV_SACH: A('AV', 'inv', 'Sachanlagen'),
  AV_IMM: A('AV', 'inv', 'Geschäftswert und Patente'),
  AV_FIN: A('AV', 'inv', 'Beteiligungen'),
  UV_VOR: A('UV', 'lfd', 'Vorräte'),
  UV_FORD: A('UV', 'lfd', 'Forderungen aus Lieferungen und Leistungen'),
  UV_SONST: A('UV', 'lfd', 'Sonstige Vermögensgegenstände'),
  // Stufe 4: Tagesbuchungen des laufenden Quartals (Umsatz an Forderungen, Kosten an Verbindlichkeiten), mit dem
  // Abschluss über die Kasse abgerechnet
  UV_ABR: A('UV', 'lfd', 'Forderungen des laufenden Quartals'),
  BK_KRED: A('UV', 'lfd', 'Kredite an Kunden (Bank)'),
  KASSE: A('KASSE', null, 'Bank und Kasse'),
  EK_GEZ: P('EK', 'fin', 'Gezeichnetes Kapital'),
  EK_KRL: P('EK', 'fin', 'Kapitalrücklage'),
  EK_GRL: P('EK', 'fin', 'Gewinnrücklagen'),
  EK_ERG: P('EK', 'fin', 'Ergebnis des Quartals'),
  EK_EIG: P('EK', 'fin', 'Eigene Anteile'),
  EK_MIN: P('EK', 'fin', 'Anteile anderer Gesellschafter'),
  RST: P('RST', 'lfd', 'Rückstellungen'),
  FK_BANK: P('FK', 'fin', 'Bankkredite'),
  FK_RCF: P('FK', 'fin', 'Kreditlinie'),
  FK_ANL: P('FK', 'fin', 'Firmenanleihen'),
  FK_INV: P('FK', 'fin', 'Investitionskredite'),
  VB_LUL: P('VB', 'lfd', 'Verbindlichkeiten aus Lieferungen und Leistungen'),
  VB_SONST: P('VB', 'lfd', 'Sonstige Verbindlichkeiten (Löhne, Steuern, Zinsen)'),
  VB_DIV: P('VB', 'fin', 'Erklärte Dividende'),
  VB_ABR: P('VB', 'lfd', 'Verbindlichkeiten des laufenden Quartals'),
  BK_EINL: P('VB', 'lfd', 'Einlagen und Refinanzierung (Bank)'),
  SBE: { grp: 'ertrag', sub: 'GUV', cf: 'lfd', label: 'Sonstige betriebliche Erträge' },
  FIN_E: { grp: 'ertrag', sub: 'GUV', cf: 'lfd', label: 'Zinserträge und Absicherungsgewinne' },
  MAT: AUF('Material'),
  PERS: AUF('Personal'),
  ENER: AUF('Energie'),
  LOG: AUF('Fracht und Lager'),
  FUE: AUF('Forschung und Entwicklung'),
  MKT: AUF('Werbung und Vertrieb'),
  STO: AUF('Standorte'),
  SBA: AUF('Sonstige betriebliche Aufwendungen'),
  KAL: AUF('Übrige Betriebskosten'),
  AFA: AUF('Abschreibungen', 'inv'),
  // Paket 7: außerplanmäßige Abschreibung des Geschäfts- oder Firmenwerts aus dem Werthaltigkeitstest (ohne Zahlung)
  WM: AUF('Wertminderung Firmenwert', 'inv'),
  FIN_A: AUF('Zinsaufwand'),
  STEU: AUF('Ertragsteuern'),
};
/** Umsatzerlöse je Linie: ERL.base (Stammgeschäft), ERL.<Produkt>, ERL.staat, ERL.ausland.<Land>, ERL.b2b */
const ERL_RE = /^ERL\.[a-z0-9][a-z0-9_.-]{0,40}$/i;
const ERL_DEF = { grp: 'ertrag', sub: 'GUV', cf: 'lfd', label: 'Umsatzerlöse' };
/** Kontodefinition (null = unbekannt) */
export function account(k) { return ACCOUNTS[k] ?? (ERL_RE.test(String(k)) ? { ...ERL_DEF, label: `Umsatzerlöse ${String(k).slice(4)}` } : null); }
export const isAccount = (k) => !!account(k);
export const isPL = (k) => { const a = account(k); return !!a && (a.grp === 'ertrag' || a.grp === 'aufwand'); };
export const isEK = (k) => ACCOUNTS[k]?.sub === 'EK';
/** Saldo in üblicher Darstellung (Aktiva und Aufwand wie gebucht, Passiva und Erträge mit umgekehrtem Vorzeichen) */
export function val(k, bal) { const a = account(k); return a && (a.grp === 'aktiva' || a.grp === 'aufwand') ? bal : -bal; }

/**
 * Ursachen einer Buchung: die Schlüssel der Gewinnbrücke (firminfo.BRIDGE, im Test abgeglichen) und die der
 * Buchhaltung selbst (Eröffnung, Abschluss, Steuern, Kapital, Treasury …).
 */
export const WHY = new Set([
  'markt', 'projekte', 'produkte', 'energie', 'absicherung', 'personal', 'standorte', 'krisen', 'marke', 'foerderung', 'staat',
  'preiskampf', 'partner', 'zinsen', 'fuehrung', 'zukauf', 'patente', 'kunden', 'verantwortung', 'ausland', 'toechter', 'tarif',
  'einkauf', 'logistik', 'vertrieb', 'sonst',
  'eroeffnung', 'abschluss', 'steuern', 'abschreibung', 'investition', 'kapital', 'ipo', 'ausschuettung', 'dividende',
  'rueckkauf', 'anleihe', 'treasury', 'umlauf', 'verguetung', 'lobby', 'sanierung', 'bank', 'gruendung', 'beteiligung',
  'wertminderung',
]);

/** Aufwandskonto einer Kostenbuchung je Ursache (Schritt-C-Buchungen, Abschnitt 7) */
export const COST_ACCOUNT = {
  projekte: 'FUE', produkte: 'FUE', energie: 'ENER', absicherung: 'SBA', personal: 'PERS', standorte: 'STO', krisen: 'SBA',
  marke: 'MKT', foerderung: 'SBA', staat: 'SBA', preiskampf: 'MKT', partner: 'SBA', zinsen: 'FIN_A', fuehrung: 'PERS',
  zukauf: 'SBA', patente: 'SBA', kunden: 'MKT', verantwortung: 'SBA', ausland: 'SBA', toechter: 'SBA', tarif: 'PERS',
  einkauf: 'MAT', logistik: 'LOG', vertrieb: 'MKT', verguetung: 'PERS', lobby: 'SBA',
};
/** Ertragskonto einer Ertragsbuchung je Ursache */
export const INCOME_ACCOUNT = { zinsen: 'FIN_E', absicherung: 'FIN_E', staat: 'ERL.staat', ausland: 'ERL.ausland', kunden: 'ERL.base', vertrieb: 'ERL.base' };
export const costAccount = (why) => COST_ACCOUNT[why] ?? 'SBA';
export const incomeAccount = (why) => INCOME_ACCOUNT[why] ?? 'SBE';

// ====================================================================== Anlagenarten (Stufe 2, Abschnitt 13 E2)
/**
 * Anlagenarten mit Nutzungsdauer in Quartalen. Ab Stufe 2 schreibt der Anlagenspiegel nach diesen Dauern ab statt nach
 * der heutigen Rate (daRate): Werk 80, Lager 40, Fuhrpark und Ausstattung 24 Quartale, Langzeitprojekte 40, Standorte 80.
 */
export const ANL_KINDS = {
  werk: { label: 'Werk und Gebäude', life: 80 },
  lager: { label: 'Lager und Verteilzentren', life: 40 },
  fuhrpark: { label: 'Fuhrpark', life: 24 },
  ausstattung: { label: 'Maschinen und Ausstattung', life: 24 },
  standort: { label: 'Standort', life: 80 },
  projekt: { label: 'Langzeitprojekt', life: 40 },
  erweiterung: { label: 'Erweiterungsinvestitionen', life: 40 },
};
/**
 * Aufteilung der Sachanlagen einer Gründung (bzw. des Bestands bei der Umstellung) auf Anlagenarten je Branche. Seit
 * Paket 6 mit mehr Maschinen und Ausstattung in der Industrie (kürzere Nutzungsdauer): So liegen Sachanlagen und
 * Abschreibungen je Umsatz zugleich in realen Bändern (Maschinenbau etwa 25 % bzw. 3 bis 4 %).
 */
const SPLIT_DEFAULT = { werk: 0.4, lager: 0.15, ausstattung: 0.45 };
const SPLIT = {
  tech: { werk: 0.3, ausstattung: 0.7 }, media: { werk: 0.3, ausstattung: 0.7 }, banks: { werk: 0.5, ausstattung: 0.5 },
  health: { werk: 0.6, ausstattung: 0.4 }, logistics: { werk: 0.3, lager: 0.3, fuhrpark: 0.4 }, realestate: { werk: 0.9, ausstattung: 0.1 },
  telecom: { werk: 0.5, ausstattung: 0.5 }, utilities: { werk: 0.8, ausstattung: 0.2 }, energy: { werk: 0.75, ausstattung: 0.25 },
  industry: { werk: 0.35, lager: 0.15, ausstattung: 0.5 }, auto: { werk: 0.4, lager: 0.1, ausstattung: 0.5 },
  consumer: { werk: 0.35, lager: 0.25, ausstattung: 0.4 }, pharma: { werk: 0.45, lager: 0.15, ausstattung: 0.4 },
  materials: { werk: 0.45, lager: 0.2, ausstattung: 0.35 }, defense: { werk: 0.4, lager: 0.15, ausstattung: 0.45 },
};
export function anlSplit(sector) { return SPLIT[sector] ?? SPLIT_DEFAULT; }
/** mittlere Nutzungsdauer (Quartale) der Anlagen einer Branche nach ihrer Aufteilung (Ersatzinvestitionen, Paket 6) */
export function lifeOfSplit(sector) {
  const r = Object.entries(anlSplit(sector)).reduce((t, [k, sh]) => t + sh / (ANL_KINDS[k]?.life ?? 40), 0);
  return r > 0 ? Math.max(LIFE_MIN, Math.min(LIFE_MAX, Math.round(1 / r))) : 40;
}
/** Gründungsinvestition bis Paket 6: Anteile der Einlage (Kasse 60 %, Anlagen mindestens 20 %, Kasse mindestens 20 %) */
export const FOUND_CASH = 0.6, FOUND_AV_MIN = 0.2, FOUND_CASH_MIN = 0.2;
/**
 * Gründung als Übernahme eines Mittelständlers (Paket 6). Die Gründer kaufen mit der Wiborischen Gründerbank ein
 * bestehendes Unternehmen; der Kaufpreis ist die Einlage (Eigenkapital). Übernommen werden Sachanlagen in der Größe der
 * Branche (avK × Jahresumsatz, Mitte des Bandes), das Umlaufvermögen der Lieferkette (nwc) und eine Mindestkasse
 * (cashMin Tage der laufenden Kosten). Was der Kaufpreis darüber hinaus bezahlt, ist Geschäfts- oder Firmenwert (Ertragskraft,
 * Kundschaft, Belegschaft): nicht planmäßig abgeschrieben, keine Wirkung auf die GuV. Reicht die Einlage nicht für die
 * Sachanlagen der Branche (anlagenintensive Branchen), werden es entsprechend weniger, und es gibt keinen Firmenwert.
 * o = { eq, nwc, U (Jahresumsatz), C (Jahreskosten vor Abschreibungen), sector }. Gibt { av, gw, cash, cashMin } zurück.
 * Mit einer Zahl als erstem Argument die frühere Regel (Anlagen = Rest der Einlage), für ältere Aufrufe und Tests.
 */
export function foundingInvest(o, nwcOld = 0) {
  if (typeof o !== 'object' || o === null) {
    const c = Math.max(0, Number(o) || 0), w = Number.isFinite(nwcOld) ? nwcOld : 0;
    const hi = Math.max(0, c * (1 - FOUND_CASH_MIN) - w);
    const av = Math.min(hi, Math.max(FOUND_AV_MIN * c, c * (1 - FOUND_CASH) - w));
    return { av: Math.max(0, av), cash: c - w - Math.max(0, av), gw: 0 };
  }
  const eq = Math.max(0, Number(o.eq) || 0), w = Number.isFinite(o.nwc) ? o.nwc : 0;
  const br = BRANCH[o.sector] ?? BRANCH.industry;
  const U = Math.max(0, Number(o.U) || 0), C = Math.max(0, Number(o.C) || 0);
  const cashMin = (br.cashMin * C) / 365;
  const room = Math.max(0, eq - w - cashMin);
  const av = Math.min(room, mid(br.avK) * U);
  const gw = Math.max(0, room - av);
  return { av, gw, cash: eq - w - av - gw, cashMin };
}
/** oberer Rand der Anlagenintensität (Sachanlagen je Jahresumsatz) der Branche */
export const avHiOf = (sector) => (BRANCH[sector] ?? BRANCH.industry).avK[1];
/** Mitte eines Bandes [lo, hi] */
export const mid = (b) => (Array.isArray(b) ? (b[0] + b[1]) / 2 : Number(b) || 0);
/** Mindestkasse in € aus den Kosten eines Quartals vor Abschreibungen (Tage der Branche, 91 Tage je Quartal) */
export function cashMinOf(sector, costQ) { return ((BRANCH[sector]?.cashMin ?? BRANCH.industry.cashMin) * Math.max(0, Number(costQ) || 0)) / 91; }
/**
 * Paket 7: Werthaltigkeitstest des Geschäfts- oder Firmenwerts (docs/FIRMA-BUCHHALTUNG.md, Abschnitt 22).
 *   n      Quartalswerte im gleitenden Mittel des erzielbaren Betrags (ein Geschäftsjahr)
 *   mat    Wesentlichkeit: abgeschrieben wird erst, wenn der erzielbare Betrag den Buchwert um mehr als diesen Anteil
 *          unterschreitet (voraussichtlich dauernde Wertminderung, kein Rauschen der Bewertung)
 *   lossQ  Anlass außer der Reihe: so viele Verlustquartale (Ergebnis vor Steuern) in Folge
 *   drop   Anlass außer der Reihe: Wert der Firma um diesen Anteil unter dem Wert beim letzten Test
 *   keep   Paket 9: zum Jahresabschluss wird erst abgeschrieben, wenn die Lücke so viele Abschlüsse in Folge besteht
 *          (voraussichtlich dauernd); eine neue Lücke wird zum nächsten Abschluss nachgeprüft („folge“). Nach
 *          Verlustquartalen oder einem Einbruch des Werts sofort. Paket 9 hob mat von 5 auf 10 % (Abschnitt 24)
 */
export const WM_RULE = { n: 4, mat: 0.1, lossQ: 2, drop: 0.3, keep: 2 };
/**
 * Paket 10: Anteilswert nicht notierter Spielerfirmen nach einer Wertminderung (Abschnitt 25). Der Beteiligungswert ist
 * der Buchwert je Aktie; eine Wertminderung des Firmenwerts senkt ihn nicht auf einen Schlag, sondern verteilt über q
 * Quartalsabschlüsse (linear, wie eine planmäßige Abschreibung über zwei Jahre). Höchstens der Buchwert vor der
 * Wertminderung (bs.wmAdd); die Auszahlung bei einer Auflösung bleibt beim Buchwert.
 */
export const WM_SOFT = { q: 8 };
/** Noch nicht in den Anteilswert durchgereichter Teil der Wertminderungen (reine Rechnung; list: [{ x, n }], n Abschlüsse seit der Buchung) */
export function softOf(list, q = WM_SOFT.q) {
  if (!Array.isArray(list) || !(q > 0)) return 0;
  return list.reduce((t, y) => t + Math.max(0, Number(y?.x) || 0) * Math.max(0, 1 - (Number(y?.n) || 0) / q), 0);
}
/**
 * Wertminderung aus dem Test (reine Rechnung): Buchwert des Eigenkapitals book, erzielbarer Betrag rec, Firmenwert gw.
 * Abgeschrieben wird die ganze Lücke book − rec, höchstens der Firmenwert, und nur, wenn sie wesentlich ist.
 */
export function impairOf({ book, rec, gw, mat = WM_RULE.mat }) {
  const B = Number(book) || 0, Rv = Number(rec), G = Math.max(0, Number(gw) || 0);
  if (!(G > 0) || !Number.isFinite(Rv) || !(B > 0)) return 0;
  const gap = B - Math.max(0, Rv);
  return gap > mat * B ? Math.min(G, gap) : 0;
}
/**
 * Paket 9: Nutzungswert (IAS 36: Barwert der künftigen Zahlungen aus der Nutzung; Abschnitt 24).
 *   years  Planjahre (Detailplanung), danach Endwert
 *   gMin, gMax  Wachstum der Planjahre (Wachstum der Firma, begrenzt)
 *   real   Deckel der Planung: höchstens so viel über dem, was die letzten Berichte im Verhältnis zur Erwartung geliefert
 *          haben (Summe Gewinn je Aktie / Summe Erwartung) – ein hoffnungsvoller Konsens hebt den Nutzungswert nicht, die
 *          eigene Prognose zählt ohnehin nicht (Konsens ohne ihren Aufschlag)
 *   mkt    Abgleich mit dem Markt: Der Nutzungswert zählt höchstens bis zu diesem Vielfachen des Werts der Firma heute
 *          (übliche Übernahmeprämien liegen bei 30 bis 40 %). Bricht der Wert ein, trägt die eigene Planung den Firmenwert
 *          nicht weiter – ein dauerhafter Abstand zum Markt spräche gegen die Planung (IAS 36.33)
 */
export const VIU_RULE = { years: 5, gMin: -0.05, gMax: 0.06, real: 0.25, mkt: 1.5 };
/**
 * Nutzungswert (reine Rechnung): E erwarteter Jahresgewinn (bereinigt, nächstes Jahr), g Wachstum der Planjahre, pe übliches
 * KGV der Branche beim neutralen Zins (Endwert = Gewinn × KGV), gl langfristiges Wachstum. Abgezinst wird mit dem Satz, der zu
 * diesem KGV passt (r = 1 / KGV + gl). Fünf Planjahre E·(1 + g)^(t−1), danach Endwert E6 / (r − gl) mit E6 = E5·(1 + gl).
 * Bei g = gl ist der Nutzungswert genau E × KGV.
 */
export function viuOf({ E, g = 0, pe, gl = 0, rule = VIU_RULE }) {
  const e0 = Number(E), P = Number(pe), G = Math.min(rule.gMax, Math.max(rule.gMin, Number(g) || 0)), L = Math.max(0, Number(gl) || 0);
  if (!(e0 > 0) || !(P > 0)) return 0;
  const r = 1 / P + L;
  let v = 0, e = e0, d = 1;
  for (let t = 1; t <= rule.years; t++) { d /= 1 + r; v += e * d; if (t < rule.years) e *= 1 + G; }
  return v + ((e * (1 + L)) / (r - L)) * d;
}
/**
 * Bänder der Branche als Kennzahl einordnen: 'unter' | 'im' | 'ueber' (Band [lo, hi]); null ohne Band oder Wert.
 * tol: Spielraum relativ zum Band (0,1 = 10 % über bzw. unter dem Rand gelten noch als „im Band“)
 */
export function bandOf(sector, k, x, tol = 0) {
  const b = BRANCH[sector]?.[k];
  if (!Array.isArray(b) || !Number.isFinite(x)) return null;
  return x < b[0] * (1 - tol) ? 'unter' : x > b[1] * (1 + tol) ? 'ueber' : 'im';
}

// ====================================================================== Branchenwerte (Abschnitt 6, Paket 6)
/**
 * Branchenwerte. persC: Personal als Anteil der Kosten vor Abschreibungen (Startwerte des Bauplans, Kalibrierung ohne
 * Paket 6); wage: Jahreslohn je Mitarbeitendem. Paket 6 (docs/FIRMA-BUCHHALTUNG.md, Abschnitt 21), Bänder als Anteil am
 * Jahresumsatz [unten, oben] nach üblichen Größen europäischer Unternehmen derselben Branche:
 *   avK Sachanlagen, capexK Investitionen, energyK Energie, persK Personal, eqK Eigenkapitalquote (Anteil der
 *   Bilanzsumme); cashMin: Mindestkasse in Tagen der laufenden Kosten (vor Abschreibungen).
 * Die Gründung übernimmt Sachanlagen zur Mitte von avK, die Kalibrierung setzt Personal auf die Mitte von persK und
 * Energie auf den Bedarf des Spiels (firmrules.ENERGY, Kostenbasis), begrenzt auf energyK.
 */
export const BRANCH = {
  industry: { persC: 0.26, wage: 68_000, avK: [0.2, 0.34], capexK: [0.03, 0.06], energyK: [0.01, 0.03], persK: [0.26, 0.34], eqK: [0.4, 0.6], cashMin: 30 },
  auto: { persC: 0.16, wage: 78_000, avK: [0.25, 0.45], capexK: [0.04, 0.08], energyK: [0.01, 0.03], persK: [0.12, 0.2], eqK: [0.3, 0.45], cashMin: 25 },
  consumer: { persC: 0.14, wage: 50_000, avK: [0.15, 0.4], capexK: [0.03, 0.06], energyK: [0.005, 0.03], persK: [0.1, 0.18], eqK: [0.35, 0.55], cashMin: 20 },
  pharma: { persC: 0.24, wage: 85_000, avK: [0.2, 0.4], capexK: [0.04, 0.08], energyK: [0.01, 0.03], persK: [0.18, 0.28], eqK: [0.45, 0.65], cashMin: 60 },
  materials: { persC: 0.12, wage: 75_000, avK: [0.3, 0.6], capexK: [0.04, 0.1], energyK: [0.03, 0.12], persK: [0.08, 0.16], eqK: [0.4, 0.55], cashMin: 30 },
  defense: { persC: 0.28, wage: 80_000, avK: [0.15, 0.3], capexK: [0.03, 0.06], energyK: [0.005, 0.02], persK: [0.25, 0.35], eqK: [0.3, 0.5], cashMin: 45 },
  health: { persC: 0.45, wage: 58_000, avK: [0.35, 0.7], capexK: [0.04, 0.1], energyK: [0.01, 0.03], persK: [0.5, 0.62], eqK: [0.35, 0.5], cashMin: 25 },
  tech: { persC: 0.4, wage: 95_000, avK: [0.05, 0.2], capexK: [0.02, 0.06], energyK: [0.005, 0.03], persK: [0.35, 0.55], eqK: [0.5, 0.7], cashMin: 120 },
  media: { persC: 0.3, wage: 70_000, avK: [0.05, 0.2], capexK: [0.02, 0.06], energyK: [0.005, 0.02], persK: [0.25, 0.4], eqK: [0.4, 0.6], cashMin: 45 },
  telecom: { persC: 0.18, wage: 72_000, avK: [0.9, 1.6], capexK: [0.12, 0.2], energyK: [0.01, 0.04], persK: [0.12, 0.22], eqK: [0.25, 0.4], cashMin: 25 },
  energy: { persC: 0.08, wage: 80_000, avK: [0.6, 1.4], capexK: [0.06, 0.18], energyK: [0.01, 0.05], persK: [0.05, 0.12], eqK: [0.25, 0.4], cashMin: 30 },
  utilities: { persC: 0.12, wage: 70_000, avK: [0.9, 2.5], capexK: [0.08, 0.15], energyK: [0.02, 0.08], persK: [0.08, 0.16], eqK: [0.25, 0.4], cashMin: 25 },
  realestate: { persC: 0.1, wage: 60_000, avK: [2.5, 15], capexK: [0.1, 0.6], energyK: [0.01, 0.05], persK: [0.05, 0.12], eqK: [0.35, 0.5], cashMin: 60 },
  logistics: { persC: 0.32, wage: 52_000, avK: [0.25, 0.45], capexK: [0.04, 0.08], energyK: [0.005, 0.03], persK: [0.28, 0.38], eqK: [0.3, 0.45], cashMin: 20 },
  banks: { persC: 0.45, wage: 90_000, avK: [0.02, 0.1], capexK: [0.01, 0.05], energyK: [0, 0.01], persK: [0.35, 0.5], eqK: [0.05, 0.1], cashMin: 0 },
};
/** Logistikanteil einer Firma, die selbst Spediteur ist (scrules logK = null) */
const LOGK_SELF = 0.12;
/** Tage für Vorräte, Forderungen, Verbindlichkeiten, wenn die Branche keine nennt (Banken) */
const DAYS_NONE = [0, 0, 0];

/**
 * Branchenwerte für die Kalibrierung. o.region: Region des Hauptstandorts (firmrules.REGIONS), o.persK/o.wageK:
 * Faktoren aus den Einstellungen (firmAccPersK, firmAccWageK).
 */
export function sectorParams(sector, o = {}) {
  const sc = SECTOR_SC[sector] ?? SECTOR_SC.industry;
  const en = ENERGY[sector] ?? ENERGY.industry;
  const br = BRANCH[sector] ?? BRANCH.industry;
  const reg = REGIONS[o.region] ?? null;
  const days = sc.days ?? DAYS_NONE;
  const pk = Number.isFinite(o.persK) && o.persK > 0 ? o.persK : 1;
  return {
    sector, bank: sector === 'banks',
    persK: br.persC * pk,
    // Paket 6 (o.p6): Personal als Anteil am Umsatz (Mitte des Bandes), Energie aus dem Bedarf des Spiels im Band
    ...(o.p6 ? { persU: mid(br.persK) * pk, enerBand: br.energyK, costBase: COST_BASE } : {}),
    wage: br.wage * (Number.isFinite(o.wageK) && o.wageK > 0 ? o.wageK : 1),
    matK: sc.matK, need: en.need, logK: sc.logK ?? LOGK_SELF,
    regionK: reg?.cost ?? 1, energyK: reg?.energy ?? 1,
    unit: sc.small?.[1] ?? 'Einheiten', pBase: sc.small?.[2] ?? 100,
    days: { dio: days[0], dso: days[1], dpo: days[2] },
  };
}

// ====================================================================== Plan-GuV (Abschnitte 4 und 5)
const sum = (o) => Object.values(o ?? {}).reduce((a, x) => a + (Number.isFinite(x) ? x : 0), 0);

/** Ertragsteuer eines Quartals mit Verlustvortrag (ohne Mindestbesteuerung): { tax, lossCf } */
export function taxOf(ebt, lossCf = 0) {
  const cf = Math.max(0, lossCf || 0);
  if (!(ebt > 0)) return { tax: 0, lossCf: cf + Math.max(0, -(ebt || 0)) };
  const use = Math.min(cf, ebt);
  return { tax: TAX * (ebt - use), lossCf: cf - use };
}
/** Ergebnis vor Steuern, das nach Steuern (mit Verlustvortrag) genau ni ergibt (Umkehrung von taxOf) */
export function ebtFor(ni, lossCf = 0) {
  const cf = Math.max(0, lossCf || 0);
  if (!(ni > 0) || ni <= cf) return ni;
  return (ni - TAX * cf) / (1 - TAX);
}

/**
 * Plan-GuV eines Quartals als reine Funktion der Treiber:
 * drv = { d, lines: { base: { Q, P, kmat, ken, klog }, … }, staff: { N, wage, regionK }, fix: { STO, SBA, MKT, FUE, KAL },
 *         afa, zins }
 * Mengen der Linie „base“ (Stammgeschäft) skaliert die Nachfrage d. Ohne Verlustvortrag (Konsens rechnet ohne).
 */
export function planGuv(drv, { lossCf = 0 } = {}) {
  const d = Number.isFinite(drv?.d) ? drv.d : 1;
  let U = 0, MAT = 0, ENER = 0, LOG = 0, PV = 0;
  const byLine = {};
  for (const [id, l] of Object.entries(drv?.lines ?? {})) {
    const Q = (l.Q ?? 0) * (id === 'base' ? d : 1);
    const u = Q * (l.P ?? 0);
    U += u; MAT += Q * (l.kmat ?? 0); ENER += Q * (l.ken ?? 0); LOG += Q * (l.klog ?? 0);
    // Stufe 4: Lohn je Einheit (Personal folgt dem Absatz)
    if (l.kpers) PV += Q * l.kpers;
    byLine[id] = u;
  }
  const st = drv?.staff ?? {};
  let PERS = ((st.N ?? 0) * (st.wage ?? 0) * (st.regionK ?? 1)) / 4;
  if (PV) PERS += PV;
  if (st.keys) PERS += st.keys;
  const fix = { STO: 0, SBA: 0, MKT: 0, FUE: 0, KAL: 0, ...(drv?.fix ?? {}) };
  // Stufe 4: Kostenarten der Hebel (€ je Quartal vor Steuern) in ihr Konto
  let zinsLev = 0;
  if (drv?.lev) {
    for (const [k, v] of Object.entries(drv.lev)) {
      if (!Number.isFinite(v) || !v) continue;
      const acc = levAcc(k, v);
      if (acc === 'PERS') PERS += v; else if (acc === 'ENER') ENER += v; else if (acc === 'MAT') MAT += v; else if (acc === 'LOG') LOG += v;
      else if (acc === 'FIN_A') zinsLev += v; else fix[acc] = (fix[acc] ?? 0) + v;
    }
  }
  const FIX = sum(fix);
  const ebitda = U - MAT - ENER - LOG - PERS - FIX;
  const afa = drv?.afa ?? 0, zins = zinsLev ? (drv?.zins ?? 0) + zinsLev : drv?.zins ?? 0;
  const ebit = ebitda - afa, ebt = ebit - zins;
  const { tax } = taxOf(ebt, lossCf);
  return { U, MAT, ENER, LOG, PERS, ...fix, FIX, ebitda, afa, ebit, zins, ebt, tax, ni: ebt - tax, byLine, PV };
}

/**
 * Kalibrierung (Abschnitt 6): Treiber so, dass die Plan-GuV genau den erwarteten Quartalsgewinn E trifft.
 * o = { E, m (Nettomarge), afa, zins, sector-Werte aus sectorParams (persK, wage, matK, need, logK, regionK, energyK,
 *       pBase), uProd (Umsatz der Produkte, eigene Linien), kalMin, uMin (kleinster Umsatz) }
 * Gibt { drv, plan, U, C, share: { MAT, ENER, LOG, PERS, KAL }, N, mEff } zurück.
 */
export function calibrate(o) {
  const E = Number(o.E) || 0;
  const m = Math.min(0.6, Math.max(0.005, Number(o.m) || 0.08));
  const afa = Math.max(0, Number(o.afa) || 0), zins = Math.max(0, Number(o.zins) || 0);
  const kalMin = Number.isFinite(o.kalMin) ? o.kalMin : KAL_MIN;
  // 1. Umsatz aus Gewinn und Marge (Verlustquartale: Betrag des Gewinns als Maßstab, mindestens uMin)
  let U = Math.max(Math.abs(E) / m, Number(o.uMin) || 0, 1);
  // 2. Ergebnis vor Steuern und Zinsen
  const ebt = E > 0 ? E / (1 - TAX) : E;
  const ebit = ebt + zins;
  // 3./4. Kosten vor Abschreibungen; zu kleine Kosten (sehr hohe Margen) heben den Umsatz
  let C = U - ebit - afa;
  if (C < C_MIN * U) { U = (ebit + afa) / (1 - C_MIN); C = U - ebit - afa; }
  // 5. Anteile; zusammen höchstens 1 − kalMin, Rest „Übrige Betriebskosten“
  const raw = { MAT: o.matK ?? 0.5, ENER: (o.need ?? 0.05) * (o.energyK ?? 1), LOG: o.logK ?? 0.05, PERS: o.persK ?? 0.25 };
  // Paket 6: Personal als Anteil am Umsatz (persU), Energie wie der Bedarf des Spiels (Bedarf × Kostenbasis × Gewinn,
  // firmrules.energyCost) im Band der Branche; passt die Summe nicht, gibt zuerst das Material nach (bis zur Hälfte)
  const p6 = Number.isFinite(o.persU) && o.persU > 0;
  if (p6) {
    raw.PERS = (o.persU * U) / C;
    const eU = ((o.need ?? 0.05) * (o.costBase ?? 3) * Math.abs(E) * (o.energyK ?? 1)) / U;
    const band = Array.isArray(o.enerBand) ? o.enerBand : [0, 1];
    raw.ENER = (Math.min(band[1], Math.max(band[0], eU)) * U) / C;
    const over = sum(raw) - (1 - kalMin);
    if (over > 0) raw.MAT = Math.max(raw.MAT / 2, raw.MAT - over);
  }
  const S = sum(raw);
  const f = S > 1 - kalMin ? (1 - kalMin) / S : 1;
  const cost = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, C * v * f]));
  // 6. Mitarbeitende aus der Lohnsumme
  const wage = o.wage ?? 60_000, regionK = o.regionK ?? 1;
  const N = (cost.PERS * 4) / (wage * regionK);
  // 7. Menge des Stammgeschäfts; Produkte (eigene Linien) bringen ihren Umsatz mit, Kosten anteilig
  const uProd = Math.min(Math.max(0, Number(o.uProd) || 0), 0.9 * U);
  const pBase = o.pBase > 0 ? o.pBase : 100;
  const Q = (U - uProd) / pBase;
  const lines = { base: { Q, P: pBase, kmat: 0, ken: 0, klog: 0 } };
  const unitShare = (U - uProd) / U;
  lines.base.kmat = (cost.MAT * unitShare) / Q; lines.base.ken = (cost.ENER * unitShare) / Q; lines.base.klog = (cost.LOG * unitShare) / Q;
  if (uProd > 0) lines.prod = { Q: uProd / pBase, P: pBase, kmat: lines.base.kmat, ken: lines.base.ken, klog: lines.base.klog };
  // 8. Fixkosten: zur Eröffnung nur „Übrige Betriebskosten“ (Standorte, Werbung, F&E stecken noch darin)
  const drv = { d: 1, lines, staff: { N, wage, regionK }, fix: { STO: 0, SBA: 0, MKT: 0, FUE: 0, KAL: C - cost.MAT - cost.ENER - cost.LOG - cost.PERS }, afa, zins };
  // 9. Probe: Rundungsrest in „Übrige Betriebskosten“
  let plan = planGuv(drv);
  const rest = plan.ebt - ebt;
  if (rest) { drv.fix.KAL += rest; plan = planGuv(drv); }
  return {
    drv, plan, U, C, N, mEff: E / U,
    share: { MAT: cost.MAT / C, ENER: cost.ENER / C, LOG: cost.LOG / C, PERS: cost.PERS / C, KAL: drv.fix.KAL / C },
  };
}

// ====================================================================== Plan-GuV als Quelle des Konsens (Stufe 3, Abschnitt 15)
/** kleinste Nachfrage des Absorbers (Rest in „Übrige Betriebskosten“) */
export const D_MIN = 0.2;
/** Ergebnis vor Steuern zu einem Plan-Ergebnis ohne Verlustvortrag (Umkehrung der Plan-Steuer) */
export const planEbt = (ni) => (ni > 0 ? ni / (1 - TAX) : ni);
/** Plan-Ergebnis zu einem Ergebnis vor Steuern ohne Verlustvortrag */
export const planNi = (ebt) => (ebt > 0 ? ebt * (1 - TAX) : ebt);
/** Deckungsbeitrag je Einheit Nachfrage d (Stammgeschäft): Menge × (Preis − variable Kosten) */
export function baseCm(drv) { const l = drv?.lines?.base; return l ? (l.Q ?? 0) * unitCm(l) : 0; }
/** Deckungsbeitrag je Einheit einer Linie (Preis minus Material, Energie, Fracht und – Stufe 4 – Lohn je Einheit) */
export function unitCm(l) { const x = (l.P ?? 0) - (l.kmat ?? 0) - (l.ken ?? 0) - (l.klog ?? 0); return l.kpers ? x - l.kpers : x; }
/**
 * Konsens-Absorber (Abschnitt 4): Nachfrage d so lösen, dass die Plan-GuV genau das Ergebnis ni trifft (Plan-Steuer ohne
 * Verlustvortrag). Die Plan-GuV ist im Stammgeschäft linear in d (EBT = d · A − B). Unter D_MIN bzw. ohne Deckungsbeitrag
 * geht der Rest in „Übrige Betriebskosten“ (KAL). Ändert drv; gibt { d, kal } (Änderungen) zurück.
 */
export function solveD(drv, ni) {
  const target = planEbt(ni);
  const A = baseCm(drv);
  const d0 = Number.isFinite(drv.d) ? drv.d : 1;
  const ebt0 = planGuv(drv).ebt;
  const B = d0 * A - ebt0;
  let d = A > 1e-9 ? (target + B) / A : d0;
  if (!(d >= D_MIN)) d = Math.max(D_MIN, Math.min(d0, D_MIN));
  drv.d = d;
  const rest = planGuv(drv).ebt - target;
  drv.fix ??= {};
  if (Math.abs(rest) > 1e-9 * Math.max(1, Math.abs(target))) drv.fix.KAL = (drv.fix.KAL ?? 0) + rest;
  return { d: d - d0, kal: rest };
}
/**
 * Plan-Ergebnis um dEbt verschieben, ohne die Nachfrage d zu ändern: über die Menge des Stammgeschäfts (Kapazität, z. B.
 * Erweiterungsinvestition deckt Abschreibung und Zinsen) bzw. – ohne Deckungsbeitrag – über „Übrige Betriebskosten“.
 */
export function shiftCapacity(drv, dEbt) {
  if (!Number.isFinite(dEbt) || !dEbt) return 0;
  const l = drv?.lines?.base, d = Number.isFinite(drv.d) ? drv.d : 1;
  const unit = l ? unitCm(l) : 0;
  const dQ = unit > 1e-9 && d > 1e-9 ? dEbt / (unit * d) : 0;
  if (l && dQ && (l.Q ?? 0) + dQ > 0) { l.Q += dQ; return dQ; }
  drv.fix ??= {};
  drv.fix.KAL = (drv.fix.KAL ?? 0) - dEbt;
  return 0;
}

// ====================================================================== Euro-Treiber (Stufe 4, Abschnitt 16)
/**
 * Kostenarten der Hebel: Entscheidungen, die das Gewinnniveau ändern, werden zu Kosten in Euro je Quartal (vor Steuern)
 * in ihrem Konto. acc: Konto bei positivem Betrag (Kosten), accNeg: Konto bei negativem Betrag (Einsparung; ohne accNeg
 * kann der Posten nicht unter 0 fallen – der Rest einer Verbesserung geht in die Menge des Stammgeschäfts).
 * Schlüssel, die hier fehlen, sind Ursachen der Gewinnbrücke (WHY) mit dem Aufwandskonto aus COST_ACCOUNT.
 */
export const LEV = {
  forschung: { acc: 'FUE', label: 'Forschung und Investitionen' },
  ausrichtung: { acc: 'MKT', accNeg: 'SBA', label: 'Ausrichtung: Wachstumskurs bzw. Sparprogramm' },
  umbau: { acc: 'SBA', label: 'Umbau nach Strategiewechsel (bis zum nächsten Bericht)' },
  werbung: { acc: 'MKT', label: 'Werbung' },
  standorte: { acc: 'STO', label: 'Standorte (Miete, Betrieb, Lohn- und Mietniveau)' },
  fuehrung: { acc: 'PERS', label: 'Führungskräfte' },
};
/** Ursachen, deren Verbesserung keine Kosten senkt, sondern die Menge hebt (Marke, Produkte, Projekte, Markt) */
export const LEV_TO_Q = new Set(['marke', 'produkte', 'projekte', 'markt', 'staat', 'kunden', 'preiskampf', 'zukauf', 'toechter', 'ausland']);
/** Konto einer Kostenart der Hebel (Betrag v: Vorzeichen wählt accNeg) */
export function levAcc(k, v = 1) {
  const L = LEV[k];
  if (L) return v < 0 && L.accNeg ? L.accNeg : L.acc;
  const a = COST_ACCOUNT[k] ?? 'SBA';
  return a.startsWith('ERL') ? 'SBA' : a;
}
/** darf die Kostenart negativ werden (Einsparung)? */
export const levNeg = (k) => !!LEV[k]?.accNeg;
/** Kostenindex eines Quartals aus der Inflation (% je Jahr, begrenzt −2 … 15) */
export const costIdxStep = (inflPct) => Math.pow(1 + Math.min(15, Math.max(-2, Number(inflPct) || 0)) / 100, 0.25);

/**
 * Produktlinie aus der Stückrechnung (scrules.calcUnit): Absatz V Einheiten je Quartal zum Stückpreis P; der
 * Deckungsbeitrag vor Steuern ist DB/(1 − TAX) (DB: Beitrag nach Steuern wie bisher im Gewinnniveau). Variable Kosten je
 * Einheit auf Material, Energie, Fracht und Lohn im Verhältnis der Grundlinie verteilt, Material mindestens nach dem
 * Materialanteil der Stückliste. Gibt null, wenn das Produkt nichts beiträgt.
 */
export function prodLine(p, base) {
  const V = Number(p?.V) || 0, P = Number(p?.P) || 0, DB = Number(p?.DB) || 0;
  if (!(V > 0) || !(P > 0) || !(DB > 0)) return null;
  const cp = DB / (1 - TAX);
  const kv = Math.max(0, P - cp / V);
  const r = { kmat: base?.kmat ?? 0, ken: base?.ken ?? 0, klog: base?.klog ?? 0, kpers: base?.kpers ?? 0 };
  const tot = r.kmat + r.ken + r.klog + r.kpers;
  const sh = tot > 0 ? Object.fromEntries(Object.entries(r).map(([k, x]) => [k, x / tot])) : { kmat: 1, ken: 0, klog: 0, kpers: 0 };
  const line = { Q: V, P, kmat: kv * sh.kmat, ken: kv * sh.ken, klog: kv * sh.klog, kpers: kv * sh.kpers, name: String(p.name ?? '').slice(0, 40) };
  return line;
}
/** Deckungsbeitrag aller Linien außer dem Stammgeschäft (vor Steuern) */
export function prodCm(drv) {
  let x = 0;
  for (const [id, l] of Object.entries(drv?.lines ?? {})) if (id !== 'base') x += (l.Q ?? 0) * unitCm(l);
  return x;
}
/**
 * Produktlinien neu setzen (Liste prods: { id, name, V, P, DB }); gibt die Änderung des Deckungsbeitrags (vor Steuern)
 * zurück. Linien, die es nicht mehr gibt, entfallen.
 */
export function setProdLines(drv, prods, { keepSeg = false } = {}) {
  const base = drv.lines?.base;
  const cm0 = prodCm(drv);
  const keep = { base };
  // Stufe 4b: Segmentlinien (Ausland, Töchter, Großkunden, Lieferungen an Partner …) bleiben stehen
  if (keepSeg) for (const [id, l] of Object.entries(drv.lines ?? {})) if (SEG[id]) keep[id] = l;
  for (const p of prods ?? []) {
    const l = prodLine(p, base);
    if (l) keep[`p_${String(p.id).replace(/[^a-z0-9_-]/gi, '').slice(0, 20)}`] = l;
  }
  drv.lines = keep;
  return prodCm(drv) - cm0;
}

// ====================================================================== Stufe 4b: Lieferkette und Pakete (Abschnitt 17)
/**
 * Segmentlinien: Entscheidungen und Pakete mit eigener Umsatzquelle laufen auf Stufe 4b als eigene Linie statt als Menge
 * im Stammgeschäft. Die Linie übernimmt beim Anlegen die Stückwerte des Stammgeschäfts (Preis, Material, Energie, Fracht,
 * Lohn je Einheit); Mengen ändern sich mit dem Deckungsbeitrag. Nicht von der Nachfrage d skaliert.
 */
export const SEG = {
  ausland: 'Ausland', toechter: 'Töchter', zukauf: 'Zukäufe', staat: 'Staatsaufträge', kunden: 'Großkunden', b2b: 'Lieferungen an Partner',
};
/** Anteil einer Konsensänderung, der über die Menge läuft (Rest über den Preis), Auslastungsgrenze, Preisband */
export const PQ_SHARE = 0.5, D_CAP = 1.2, P_BAND = [0.6, 1.5];
/** Anlaufkurve: neue Kapazität aus Erweiterungen wirkt über so viele Quartale (je ein gleicher Teil) */
export const RAMP_Q = 4;
/** Rückführung der Auslastung zum Plan je Quartal (Anteil von d − 1, der in den Preis wandert) */
export const D_REVERT = 0.25;
/** Glättung der Einkäufe (Handelstage bis zum Zielbestand) */
export const INV_TAU = 10;
const kvarOf = (l) => (l.kmat ?? 0) + (l.ken ?? 0) + (l.klog ?? 0) + (l.kpers ?? 0);
/** Preisband der Grundlinie: Preis mindestens 2 % über den variablen Kosten, sonst im Band um den Bezugspreis */
function pBand(l) {
  const ref = l.Pref > 0 ? l.Pref : l.P;
  const lo = Math.max(P_BAND[0] * ref, 1.02 * kvarOf(l)), hi = Math.max(lo, P_BAND[1] * ref);
  return [lo, hi];
}
/**
 * Konsens-Absorber mit Preis- und Mengenwirkung (Stufe 4b): Ein Teil share der Lücke zum Ziel läuft über die Nachfrage d
 * (Menge), der Rest über den Stückpreis der Grundlinie. Die Menge steigt nicht über die Auslastungsgrenze dMax (liegt d
 * schon darüber, steigt sie nicht weiter), der Preis bleibt im Band um den Bezugspreis; was übrig bleibt, nimmt der
 * jeweils andere Hebel, zuletzt solveD (Menge ohne Grenze nach oben, unter D_MIN Leerkosten). Danach Plan = ni genau.
 * Gibt { d, p, kal } (Änderungen) zurück.
 */
export function solveDP(drv, ni, { share = PQ_SHARE, dMax = D_CAP } = {}) {
  const l = drv?.lines?.base;
  const target = planEbt(ni);
  const d0 = Number.isFinite(drv.d) ? drv.d : 1;
  if (!l || !(l.Q > 0) || !(l.P > 0)) { const r = solveD(drv, ni); return { ...r, p: 0 }; }
  l.Pref ??= l.P;
  const P0 = l.P;
  const gap0 = target - planGuv(drv).ebt;
  if (Math.abs(gap0) <= 1e-12 * Math.max(1, Math.abs(target))) return { d: 0, p: 0, kal: 0 };
  // 1. Mengenteil innerhalb der Grenzen
  const A = baseCm(drv);
  let d = A > 1e-9 ? d0 + (share * gap0) / A : d0;
  const up = Math.max(dMax, d0), lo = Math.min(D_MIN, d0);
  d = Math.min(up, Math.max(lo, d));
  drv.d = d;
  // 2. Preisteil (Rest der Lücke) im Band
  const units = l.Q * d;
  const gap1 = target - planGuv(drv).ebt;
  if (units > 1e-9) {
    const [pl, ph] = pBand(l);
    let P = l.P + gap1 / units;
    P = Math.min(Math.max(P, Math.min(pl, l.P)), Math.max(ph, l.P));
    l.P = P;
  }
  // 3. Rest über die Menge (ohne Auslastungsgrenze), darunter Leerkosten
  const r = solveD(drv, ni);
  return { d: drv.d - d0, p: l.P - P0, kal: r.kal };
}
/**
 * Rückführung der Auslastung (Stufe 4b, je Abschluss): ein Teil k von d − 1 wandert in den Preis – gleiches Ergebnis vor
 * Steuern, die Menge nähert sich dem Plan, statt über Jahre zu driften. Preisband wie im Absorber.
 */
export function revertD(drv, k = D_REVERT) {
  const l = drv?.lines?.base, d0 = Number.isFinite(drv?.d) ? drv.d : 1;
  if (!l || !(l.Q > 0) || !(l.P > 0) || Math.abs(d0 - 1) < 1e-9) return 0;
  const ebt0 = planGuv(drv).ebt;
  const d1 = d0 - k * (d0 - 1);
  if (!(d1 >= D_MIN)) return 0;
  // gleiches Ergebnis: Deckungsbeitrag der fehlenden Menge über den Preis der verbleibenden Menge
  const P1 = l.P + ((d0 - d1) * l.Q * unitCm(l)) / (l.Q * d1);
  const [pl, ph] = pBand(l);
  if (P1 < pl || P1 > ph) return 0;
  const P0 = l.P;
  drv.d = d1; l.P = P1;
  const rest = planGuv(drv).ebt - ebt0;
  if (Math.abs(rest) > 1e-6 * Math.max(1, Math.abs(ebt0))) { drv.d = d0; l.P = P0; return 0; }
  return d1 - d0;
}
/**
 * Ergebnis vor Steuern dEbt einer Segmentlinie zuordnen (Stufe 4b): Menge der Linie id ändert sich mit ihrem
 * Deckungsbeitrag; fehlt die Linie, entsteht sie mit den Stückwerten des Stammgeschäfts. Fiele die Menge unter 0, geht
 * der Rest in die Menge des Stammgeschäfts. Gibt den Teil zurück, den die Linie aufgenommen hat.
 */
export function segShift(drv, id, dEbt) {
  if (!Number.isFinite(dEbt) || !dEbt || !SEG[id]) return 0;
  const base = drv.lines?.base;
  if (!base) { shiftCapacity(drv, dEbt); return 0; }
  let l = drv.lines[id];
  if (!l) {
    if (dEbt < 0) { shiftCapacity(drv, dEbt); return 0; }
    l = drv.lines[id] = { Q: 0, P: base.P, kmat: base.kmat ?? 0, ken: base.ken ?? 0, klog: base.klog ?? 0, ...(base.kpers ? { kpers: base.kpers } : {}), name: SEG[id] };
  }
  const u = unitCm(l);
  if (!(u > 1e-9)) { shiftCapacity(drv, dEbt); return 0; }
  let dQ = dEbt / u, got = dEbt;
  if (l.Q + dQ < 0) { dQ = -l.Q; got = dQ * u; shiftCapacity(drv, dEbt - got); }
  l.Q += dQ;
  if (l.Q <= 1e-9) delete drv.lines[id];
  return got;
}
/**
 * Lieferungen an andere Spielerfirmen (Stufe 4b): Umsatz U je Quartal als Linie „b2b“ aus der Menge des Stammgeschäfts
 * herausgelöst (die Menge ist kein Zusatzgeschäft). Stückwerte wie im Stammgeschäft; die Grundmenge sinkt um dieselbe
 * Zahl Einheiten (höchstens um die Hälfte). Gibt die Änderung des Ergebnisses vor Steuern zurück (Rundung, Preisunterschied).
 */
export function setCarve(drv, id, U) {
  const base = drv.lines?.base;
  if (!base || !(base.P > 0) || !SEG[id]) return 0;
  const ebt0 = planGuv(drv).ebt;
  const d = Number.isFinite(drv.d) && drv.d > 0 ? drv.d : 1;
  const old = drv.lines[id]?.Q ?? 0;
  let Q = Math.max(0, Number(U) || 0) / base.P;
  Q = Math.min(Q, old + 0.5 * base.Q * d);
  const dQ = Q - old;
  if (Math.abs(dQ) < 1e-9 && (Q > 0) === !!drv.lines[id]) return 0;
  if (Q > 1e-9) drv.lines[id] = { Q, P: base.P, kmat: base.kmat ?? 0, ken: base.ken ?? 0, klog: base.klog ?? 0, ...(base.kpers ? { kpers: base.kpers } : {}), name: SEG[id] };
  else delete drv.lines[id];
  base.Q -= dQ / d;
  return planGuv(drv).ebt - ebt0;
}
/**
 * Stückpreise und Stückkosten aller Linien mit dem Kostenindex (Stufe 4b, je Abschluss): Preise und Einkauf folgen der
 * Inflation wie die Fixkosten (Weitergabe an die Kunden). Bezugspreis der Grundlinie mit.
 */
export function indexUnits(drv, st) {
  if (!(st > 0) || st === 1) return;
  for (const l of Object.values(drv.lines ?? {})) {
    for (const k of ['P', 'kmat', 'ken', 'klog', 'kpers', 'Pref']) if (Number.isFinite(l[k]) && l[k]) l[k] *= st;
  }
}

// ====================================================================== Stufe 5: Investition, Kapazität, Liquidität (Abschnitt 18)
/**
 * Wachstum aus Erweiterungsinvestitionen (ersetzt auf Stufe 5 den pauschalen Wachstumsaufschlag des Hebels
 * „Verschuldung“). Die gebauten Erweiterungen bilden einen Bestand (Erweiterungskapital, verliert je Quartal 1/XS_LIFE);
 * sein Verhältnis zum Jahres-EBITDA bestimmt das Wachstumsziel über die Kurve GI_CURVE. Die Kurve geht genau durch die
 * bisherigen Hebelpunkte (Verschuldungsziel levT × EBITDA investiert ergab den Aufschlag boost: 0,8 zu 0,4 %, 2 zu 1,3 %,
 * 3,5 zu 2,5 %), darüber flacher bis GI_MAX. Je Abschluss wandert das Wachstum um GI_STEP der Lücke zum Ziel (beim
 * Umstellen startet der Bestand bei levT × EBITDA, das Wachstum beim Hebelwert – kein Sprung, kein Drift).
 */
export const GI_MAX = 0.03, GI_STEP = 0.25, XS_LIFE = 40, XS_TAU = 4;
export const GI_CURVE = [[0, 0], [0.8, 0.004], [2, 0.013], [3.5, 0.025], [5, GI_MAX]];
/** Wachstumsziel aus Erweiterungskapital je Jahres-EBITDA (stückweise linear, oben bei GI_MAX begrenzt) */
export function giOf(k) {
  if (!(k > 0)) return 0;
  for (let i = 1; i < GI_CURVE.length; i++) {
    const [x0, y0] = GI_CURVE[i - 1], [x1, y1] = GI_CURVE[i];
    if (k <= x1) return y0 + ((k - x0) / (x1 - x0)) * (y1 - y0);
  }
  return GI_MAX;
}
/**
 * Kapazitätsdruck: Auslastung deutlich über dem Plan (d > 1 + CAP_D) verlangt je Quartal CAP_K × (d − 1 − CAP_D) der
 * Sachanlagen zusätzlich (Bedarf, ohne eigenen Wachstumsbeitrag – die Nachfrage steckt schon im Plan)
 */
export const CAP_K = 0.25, CAP_D = 0.05;
/**
 * Kreditrahmen der Bank für Erweiterungen (Abschnitt 19): Nettoschulden höchstens XS_BANK.lev × Jahres-EBITDA (das
 * Ziel des Hebels „hoch“, zwischen Vorwarngrenze und Grenze der Kreditauflagen, firmrisk.COV), und die Note nach der
 * Erweiterung darf nicht schlechter als BB− sein (stetige Note unter XS_BANK.n: gerundet höchstens die Vorwarnung der
 * Auflagen, zwei Stufen Abstand zu ihrer Grenze B). Die Bank finanziert keine
 * Erweiterung, mit der die Firma ihre eigenen Auflagen bräche.
 */
export const XS_BANK = { lev: 3.5, n: 12.5 };
/** Zahlungsziele: Forderungen und Verbindlichkeiten laufen in so vielen Handelstagen auf ihren Zielbestand */
export const PAY_TAU = 10;
/**
 * Liquidität: Warnung, wenn Kasse plus freie Kreditlinie unter warnK × Kosten eines Quartals fallen; Überziehung der
 * Linie kostet pen (p. a.); Frist grace Handelstage, einmal um ext verlängert, wenn die Lücke mindestens halbiert ist.
 * Umschulden (Linie in Laufzeitkredit, Gebühr fee) nur bei Verschuldung höchstens levMax × EBITDA und Note besser als
 * Index nMax (wie die Kreditauflagen in firmrisk.COV); Notverkauf höchstens sellK der Sachanlagen mit sellDisc Abschlag.
 */
export const LIQ = { warnK: 0.25, pen: 0.08, grace: 10, ext: 5, fee: 0.02, levMax: 4, nMax: 14, sellK: 0.25, sellDisc: 0.15 };

/**
 * Umbau der Treiber von Stufe 3 auf Stufe 4 (rein; das Plan-Ergebnis bleibt genau gleich):
 * 1. Personal folgt dem Absatz: die Lohnsumme wird Lohn je Einheit der Grundlinie (Mitarbeitende = Lohnsumme / Lohn);
 * 2. Führungskräfte (o.keys, € je Quartal) als eigener Personalposten;
 * 3. Produkte als eigene Linien (Absatz × Stückpreis aus der Stückrechnung), aus der Menge des Stammgeschäfts herausgelöst
 *    (höchstens 60 % ihres Deckungsbeitrags);
 * 4. „Übrige Betriebskosten“ werden Verwaltung (sonstige Aufwendungen); negative übrige Kosten gehen in die Menge;
 * 5. laufende Kosten der Hebel (o.lev: Forschung, Ausrichtung, Werbung, Standorte; € vor Steuern) aus der Verwaltung
 *    herausgelöst (die Verwaltung behält mindestens 25 %);
 * 6. Rundungsrest über die Menge. Gibt { drv, ebt0, ebt, scaled } zurück.
 */
export function restructure4(drv0, o = {}) {
  const drv = JSON.parse(JSON.stringify(drv0));
  const ebt0 = planGuv(drv).ebt;
  const d = Number.isFinite(drv.d) && drv.d > 0 ? drv.d : 1;
  drv.lines ??= {};
  const base = drv.lines.base;
  drv.fix = { STO: 0, SBA: 0, MKT: 0, FUE: 0, KAL: 0, ...(drv.fix ?? {}) };
  drv.lev = { ...(drv.lev ?? {}) };
  const st = (drv.staff ??= {});
  const persFix = ((st.N ?? 0) * (st.wage ?? 0) * (st.regionK ?? 1)) / 4;
  let scaled = 1;
  if (base && base.Q > 0) {
    // 1. Lohnsumme als Lohn je Einheit
    if (persFix > 0) { base.kpers = (base.kpers ?? 0) + persFix / (base.Q * d); st.N = 0; }
    // 2. Führungskräfte aus der Lohnsumme
    const keys = Math.max(0, Math.min(Number(o.keys) || 0, 0.5 * (base.kpers ?? 0) * base.Q * d));
    if (keys > 0) { base.kpers -= keys / (base.Q * d); st.keys = (st.keys ?? 0) + keys; }
    // 3. Produkte als Linien
    const cmBase = base.Q * d * unitCm(base);
    let add = 0;
    const lines = [];
    for (const p of o.prods ?? []) {
      const l = prodLine(p, base);
      if (!l) continue;
      lines.push([p, l]);
      add += l.Q * unitCm(l);
    }
    if (add > 0.6 * cmBase && add > 0) scaled = (0.6 * cmBase) / add;
    let got = 0;
    for (const [p, l] of lines) {
      if (scaled < 1) l.Q *= scaled;
      drv.lines[`p_${String(p.id).replace(/[^a-z0-9_-]/gi, '').slice(0, 20)}`] = l;
      got += l.Q * unitCm(l);
    }
    const u = unitCm(base);
    if (got > 0 && u > 1e-9) base.Q -= got / (u * d);
  }
  // 4. übrige Kosten in die Verwaltung
  const kal = drv.fix.KAL ?? 0;
  drv.fix.KAL = 0;
  if (kal >= 0) drv.fix.SBA += kal;
  else shiftCapacity(drv, -kal);
  // 5. laufende Kosten der Hebel aus der Verwaltung
  const want = Object.entries(o.lev ?? {}).filter(([, v]) => Number.isFinite(v) && v);
  const pos = want.reduce((t, [, v]) => t + Math.max(0, v), 0);
  const room = 0.75 * Math.max(0, drv.fix.SBA) + want.reduce((t, [, v]) => t + Math.max(0, -v), 0);
  const k = pos > room && pos > 0 ? room / pos : 1;
  for (const [key, v] of want) {
    const x = v > 0 ? v * k : v;
    drv.lev[key] = (drv.lev[key] ?? 0) + x;
    drv.fix.SBA -= x;
  }
  drv.idx ??= 1;
  // 6. Rundungsrest
  const rest = ebt0 - planGuv(drv).ebt;
  if (Math.abs(rest) > 1e-9 * Math.max(1, Math.abs(ebt0))) shiftCapacity(drv, rest);
  return { drv, ebt0, ebt: planGuv(drv).ebt, scaled };
}

// ====================================================================== Eröffnungsbilanz (Abschnitt 8)
/**
 * Salden der Eröffnung aus den heutigen Bilanzwerten (Soll positiv). o = { bank, eq, cash, debt, bonds, assets (Bank),
 * wc: { inv, ar, ap } | null, shares, paidIn, days, Uq (Quartalsumsatz für Umlaufvermögen ohne Lieferkette), mat }
 * Kasse, Finanzschulden und Eigenkapital bleiben wie heute; Sachanlagen sind der Saldo. Laufende Anleihen werden aus
 * den Bankkrediten umgegliedert (kein Erlös in der Kasse nachgetragen, Nettofinanzposition unverändert).
 */
export function openingBalance(o) {
  const bal = {};
  const put = (k, v) => { if (Number.isFinite(v) && v) bal[k] = (bal[k] ?? 0) + v; };
  const eq = Number(o.eq) || 0;
  const gez = Math.max(0, Math.round((o.shares ?? 0) * PAR));
  const krl = Math.max(0, Math.min(Math.max(eq, 0), Number.isFinite(o.paidIn) ? o.paidIn : eq) - gez);
  put('EK_GEZ', -gez); put('EK_KRL', -krl); put('EK_GRL', -(eq - gez - krl));
  const info = { avGap: 0 };
  if (o.bank) {
    const assets = Math.max(eq, Number(o.assets) || eq);
    const cash = 0.04 * assets, av = 0.01 * assets;
    put('KASSE', cash); put('AV_SACH', av); put('BK_KRED', assets - cash - av); put('BK_EINL', -(assets - eq));
    return { bal, info };
  }
  const debt = Math.max(0, Number(o.debt) || 0);
  const anl = Math.min(Math.max(0, Number(o.bonds) || 0), debt);
  put('KASSE', Math.max(0, Number(o.cash) || 0));
  put('FK_ANL', -anl); put('FK_BANK', -(debt - anl));
  let inv, ar, ap;
  if (o.wc) { inv = Math.max(0, o.wc.inv || 0); ar = Math.max(0, o.wc.ar || 0); ap = Math.max(0, o.wc.ap || 0); }
  else {
    const Uq = Math.max(0, o.Uq || 0), mat = Math.max(0, o.mat || 0), d = o.days ?? DAYS_NONE;
    inv = (mat * (d.dio ?? 0)) / 91; ar = (Uq * (d.dso ?? 0)) / 91; ap = (mat * (d.dpo ?? 0)) / 91;
  }
  // Sachanlagen als Saldo; reicht die Bilanzsumme nicht, deckt sie ein Mindestbestand über höhere Verbindlichkeiten
  const total = Math.max(1, Math.max(eq, 0) + debt);
  let av = eq + debt - (Number(o.cash) || 0) - inv - ar + ap;
  const avMin = 0.02 * total;
  if (av < avMin) { info.avGap = avMin - av; ap += info.avGap; av = avMin; }
  put('UV_VOR', inv); put('UV_FORD', ar); put('VB_LUL', -ap); put('AV_SACH', av);
  return { bal, info };
}

/**
 * Eröffnung komplett (Abschnitte 6 und 8): Salden aus den heutigen Bilanzwerten, Abschreibungen aus der heutigen Rate
 * (Nutzungsdauer auf LIFE_MIN … LIFE_MAX Quartale begrenzt), Zinsen aus Schulden und Schuldzins, Treiber kalibriert auf E.
 * o = { E, m, sector, region, persK, wageK, kalMin, shares, paidIn, bonds,
 *       bs: { bank, eq, cash, debt, nd, daRate, kd, assets, wc } }
 * Gibt { bal, info, cal, sp, afa, zins, life } zurück.
 */
export function openingPlan(o) {
  const sp = sectorParams(o.sector, { region: o.region, persK: o.persK, wageK: o.wageK, p6: !!o.p6 });
  const bs = o.bs ?? {};
  const bank = !!bs.bank;
  const eq = Number(bs.eq) || 0;
  const zins = bank ? 0 : Math.max(0, (Number(bs.kd) || 0.04) * Math.max(0, Number(bs.debt) || 0)) / 4;
  const afaRaw = bank ? 0 : Math.max(0, ((Number(bs.daRate) || 0) * (Math.max(eq, 0) + Math.max(0, Number(bs.nd) || 0))) / 4);
  const base = { E: o.E, m: o.m, zins, kalMin: o.kalMin, uMin: o.uMin, ...sp };
  let afa = afaRaw, cal = calibrate({ ...base, afa }), op = null, life = 40;
  for (let i = 0; i < 3; i++) {
    op = openingBalance({ bank, eq, cash: bs.cash, debt: bs.debt, bonds: o.bonds, assets: bs.assets, wc: bs.wc ?? null, shares: o.shares, paidIn: o.paidIn, days: sp.days, Uq: cal.U, mat: cal.drv.fix ? cal.share.MAT * cal.C : 0 });
    const av = op.bal.AV_SACH ?? 0;
    life = afaRaw > 0 && av > 0 ? Math.min(LIFE_MAX, Math.max(LIFE_MIN, av / afaRaw)) : 40;
    const next = av > 0 ? av / life : 0;
    const same = Math.abs(next - afa) <= 1e-9 * Math.max(1, afa);
    afa = next;
    cal = calibrate({ ...base, afa });
    if (same) break;
  }
  return { bal: op.bal, info: { ...op.info, afaRaw, lifeRaw: afaRaw > 0 ? (op.bal.AV_SACH ?? 0) / afaRaw : null }, cal, sp, afa, zins, life };
}

// ====================================================================== Umsatz laut Bericht
/** Umsatz laut Bericht (Gewinn / Marge) und gebuchte Erlöse des Hauptbuchs liegen höchstens so weit auseinander */
export const REV_BAND = 0.2;
/** Umsatz des Berichts (Mio. €, 0,1) auf das Band um die gebuchten Erlöse led begrenzen; ohne Erlöse unverändert */
export function revBand(rev, led) {
  if (!Number.isFinite(rev) || !(led > 0)) return rev;
  const lo = Math.ceil(led * (1 - REV_BAND) * 10 - 1e-6) / 10, hi = Math.floor(led * (1 + REV_BAND) * 10 + 1e-6) / 10;
  return lo > hi ? led : Math.min(hi, Math.max(lo, rev));
}
