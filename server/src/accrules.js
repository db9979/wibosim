// Buchhaltung der Spielerfirmen, Regeln (rein, ohne Zustand und ohne Zufall): Kontenrahmen, Kapitalflussklassen,
// Branchenwerte für Personal und Lohn, Kalibrierung der Eröffnung auf den erwarteten Quartalsgewinn, Plan-GuV als reine
// Funktion der Treiber, Ertragsteuern mit Verlustvortrag, Eröffnungsbilanz aus den heutigen Bilanzwerten.
// Bauplan: docs/FIRMA-BUCHHALTUNG.md (Abschnitte 3, 5, 6, 8). Buchungen und Abschluss stehen in firmacc.js.
//
// Vorzeichen: Salden werden „Soll positiv“ geführt. Aktiva und Aufwand haben positive, Passiva (mit Eigenkapital) und
// Erträge negative Salden; jede Buchung summiert sich zu 0, darum auch alle Salden zusammen. Für Anzeige und Berichte
// rechnet val() in die übliche Darstellung um (alle Posten positiv auf ihrer Seite).
import { SECTOR_SC } from './scrules.js';
import { ENERGY, REGIONS } from './firmrules.js';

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
export const KINDS = ['op', 'einmal', 'fin', 'kapital', 'abschluss', 'eroeffnung'];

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
/** Aufteilung der Sachanlagen einer Gründung (bzw. des Bestands bei der Umstellung) auf Anlagenarten je Branche */
const SPLIT_DEFAULT = { werk: 0.55, lager: 0.25, ausstattung: 0.2 };
const SPLIT = {
  tech: { werk: 0.3, ausstattung: 0.7 }, media: { werk: 0.3, ausstattung: 0.7 }, banks: { werk: 0.5, ausstattung: 0.5 },
  health: { werk: 0.6, ausstattung: 0.4 }, logistics: { werk: 0.3, lager: 0.3, fuhrpark: 0.4 }, realestate: { werk: 0.9, ausstattung: 0.1 },
  telecom: { werk: 0.5, ausstattung: 0.5 }, utilities: { werk: 0.8, ausstattung: 0.2 }, energy: { werk: 0.75, ausstattung: 0.25 },
};
export function anlSplit(sector) { return SPLIT[sector] ?? SPLIT_DEFAULT; }
/** Gründungsinvestition: Anteile der Einlage (Kasse wie bisher 60 %, Anlagen mindestens 20 %, Kasse mindestens 20 %) */
export const FOUND_CASH = 0.6, FOUND_AV_MIN = 0.2, FOUND_CASH_MIN = 0.2;
/**
 * Gründungsinvestition aus der Einlage C und dem Umlaufvermögen netto nwc der Lieferkette (Vorräte + Forderungen −
 * Verbindlichkeiten): Anlagen = C × (1 − 60 %) − nwc, mindestens 20 % der Einlage, höchstens so viel, dass 20 % Kasse
 * bleiben. So frisst das Umlaufvermögen die Anlagen nicht mehr auf (Abschnitt 13, offene Punkte 3 und 4).
 */
export function foundingInvest(C, nwc = 0) {
  const c = Math.max(0, Number(C) || 0), w = Number.isFinite(nwc) ? nwc : 0;
  const hi = Math.max(0, c * (1 - FOUND_CASH_MIN) - w);
  const av = Math.min(hi, Math.max(FOUND_AV_MIN * c, c * (1 - FOUND_CASH) - w));
  return { av: Math.max(0, av), cash: c - w - Math.max(0, av) };
}

// ====================================================================== Branchenwerte (Abschnitt 6)
/** Personal als Anteil der Kosten vor Abschreibungen und Jahreslohn je Mitarbeitendem (Startwerte des Bauplans) */
export const BRANCH = {
  industry: { persK: 0.26, wage: 68_000 }, auto: { persK: 0.16, wage: 78_000 }, consumer: { persK: 0.14, wage: 50_000 },
  pharma: { persK: 0.24, wage: 85_000 }, materials: { persK: 0.12, wage: 75_000 }, defense: { persK: 0.28, wage: 80_000 },
  health: { persK: 0.45, wage: 58_000 }, tech: { persK: 0.4, wage: 95_000 }, media: { persK: 0.3, wage: 70_000 },
  telecom: { persK: 0.18, wage: 72_000 }, energy: { persK: 0.08, wage: 80_000 }, utilities: { persK: 0.12, wage: 70_000 },
  realestate: { persK: 0.1, wage: 60_000 }, logistics: { persK: 0.32, wage: 52_000 }, banks: { persK: 0.45, wage: 90_000 },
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
  return {
    sector, bank: sector === 'banks',
    persK: br.persK * (Number.isFinite(o.persK) && o.persK > 0 ? o.persK : 1),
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
  let U = 0, MAT = 0, ENER = 0, LOG = 0;
  for (const [id, l] of Object.entries(drv?.lines ?? {})) {
    const Q = (l.Q ?? 0) * (id === 'base' ? d : 1);
    U += Q * (l.P ?? 0); MAT += Q * (l.kmat ?? 0); ENER += Q * (l.ken ?? 0); LOG += Q * (l.klog ?? 0);
  }
  const st = drv?.staff ?? {};
  const PERS = ((st.N ?? 0) * (st.wage ?? 0) * (st.regionK ?? 1)) / 4;
  const fix = { STO: 0, SBA: 0, MKT: 0, FUE: 0, KAL: 0, ...(drv?.fix ?? {}) };
  const FIX = sum(fix);
  const ebitda = U - MAT - ENER - LOG - PERS - FIX;
  const afa = drv?.afa ?? 0, zins = drv?.zins ?? 0;
  const ebit = ebitda - afa, ebt = ebit - zins;
  const { tax } = taxOf(ebt, lossCf);
  return { U, MAT, ENER, LOG, PERS, ...fix, FIX, ebitda, afa, ebit, zins, ebt, tax, ni: ebt - tax };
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
export function baseCm(drv) { const l = drv?.lines?.base; return l ? (l.Q ?? 0) * ((l.P ?? 0) - (l.kmat ?? 0) - (l.ken ?? 0) - (l.klog ?? 0)) : 0; }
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
  const unit = l ? (l.P ?? 0) - (l.kmat ?? 0) - (l.ken ?? 0) - (l.klog ?? 0) : 0;
  const dQ = unit > 1e-9 && d > 1e-9 ? dEbt / (unit * d) : 0;
  if (l && dQ && (l.Q ?? 0) + dQ > 0) { l.Q += dQ; return dQ; }
  drv.fix ??= {};
  drv.fix.KAL = (drv.fix.KAL ?? 0) - dEbt;
  return 0;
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
  const sp = sectorParams(o.sector, { region: o.region, persK: o.persK, wageK: o.wageK });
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
