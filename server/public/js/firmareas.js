// Meine Firma: Aufteilung in sechs Bereiche mit zusammen 13 Seiten. Rein und ohne DOM, damit die Tests sie laden können.
// Alte Adressen (Posteingang, Lesezeichen, Kalender, Hilfe, Server-Meldungen) bleiben über ALIAS gültig; ein Alias kann auf
// einen Abschnitt einer Seite zeigen („…#abschnitt“), der beim Ansprung aufgeklappt wird.

/** Bereiche: [Schlüssel, Beschriftung] */
export const AREAS = [
  ['uebersicht', 'Cockpit'],
  ['vorstand', 'Vorstand & Aufsicht'],
  ['geschaeft', 'Geschäft'],
  ['personal', 'Personal'],
  ['finanzen', 'Finanzen'],
  ['berichte', 'Wachstum & Berichte'],
];

/** Unterreiter je Bereich; der erste ist der Einstieg (immer sichtbar). Mit dem Cockpit höchstens 13 Seiten. */
export const SUBS = {
  vorstand: [['sitzung', 'Sitzung & Hauptversammlung'], ['aufsicht', 'Aufsicht & Kapitalmarkt']],
  geschaeft: [['produkte', 'Produkte'], ['kunden', 'Kunden'], ['einkauf', 'Einkauf & Lager'], ['lage', 'Lage & Partner']],
  personal: [['belegschaft', 'Team'], ['fuehrung', 'Führung']],
  finanzen: [['kasse', 'Kasse & Finanzierung'], ['ergebnis', 'Ergebnis & Bilanz']],
  berichte: [['quartale', 'Berichte & Chronik'], ['wachstum', 'Wachstum & Ausland']],
};

/** Alte Schlüssel und Pfade (9 Bereiche vor Paket 2, 23 Unterseiten bis 0.260.0) und Kurzformen: Ziel
 *  „bereich[/unterreiter][#abschnitt]“; der Abschnitt ist eine Klappe oder Überschrift der Seite (id fsec-…) */
export const ALIAS = {
  // Unterseiten bis 0.260.0, die in eine andere Seite gezogen sind
  'vorstand/hv': 'vorstand/sitzung#hv', 'vorstand/kapitalmarkt': 'vorstand/aufsicht#kapitalmarkt', 'vorstand/verantwortung': 'vorstand/aufsicht#verantwortung',
  'geschaeft/partner': 'geschaeft/lage#partner', 'personal/tarif': 'personal/belegschaft#tarif',
  'finanzen/bilanz': 'finanzen/ergebnis#bilanz', 'finanzen/finanzierung': 'finanzen/kasse#finanzierung',
  'berichte/verlauf': 'berichte/quartale#note', 'berichte/chronik': 'berichte/quartale#chronik', 'berichte/ausland': 'berichte/wachstum#ausland',
  // frühere Bereiche
  kapitalmarkt: 'vorstand/kapitalmarkt', boerse: 'vorstand/kapitalmarkt', adhoc: 'vorstand/aufsicht#adhoc', analysten: 'vorstand/aufsicht#analysten',
  hv: 'vorstand/hv', hauptversammlung: 'vorstand/hv', aufsichtsrat: 'vorstand/aufsicht#aufsichtsrat', steckbrief: 'vorstand/aufsicht#steckbrief', inhaber: 'vorstand/aufsicht#steckbrief',
  boersengang: 'vorstand/sitzung#boersengang', lobby: 'vorstand/sitzung#lobby', telefonkonferenz: 'vorstand/aufsicht#telefonkonferenz', eigengeschaefte: 'vorstand/aufsicht#eigengeschaefte',
  team: 'personal', fuehrung: 'personal/fuehrung', gehaelter: 'personal/fuehrung#gehaelter', bewerbungen: 'personal/fuehrung#bewerbungen', standorte: 'personal/belegschaft#standorte',
  geld: 'finanzen', finanz: 'finanzen', kasse: 'finanzen/kasse', liquiditaet: 'finanzen/kasse#liquiditaet', kapitalbindung: 'finanzen/kasse#kapitalbindung',
  tageszahlen: 'finanzen/ergebnis#tageszahlen', guv: 'finanzen/ergebnis#guv', bilanz: 'finanzen/bilanz', kapitalfluss: 'finanzen/ergebnis#kapitalfluss',
  zukaeufe: 'finanzen/kasse#zukaeufe', absicherung: 'finanzen/kasse#absicherung', anleihen: 'finanzen/kasse#anleihen', foerderung: 'finanzen/kasse#foerderung', bank: 'finanzen/kasse#bank',
  strategie: 'berichte/wachstum', chronik: 'berichte/chronik', note: 'berichte/verlauf',
  // frühere Unterreiter von „Geschäft“
  projekte: 'geschaeft/produkte#projekte', 'geschaeft/projekte': 'geschaeft/produkte#projekte', produkte: 'geschaeft/produkte',
  marke: 'geschaeft/kunden#marke', 'geschaeft/marke': 'geschaeft/kunden#marke', investorentag: 'geschaeft/kunden#investorentag', presse: 'geschaeft/kunden#presse',
  vertrieb: 'geschaeft/kunden#vertrieb', 'geschaeft/vertrieb': 'geschaeft/kunden#vertrieb', forderungen: 'geschaeft/kunden#forderungen', kunden: 'geschaeft/kunden', grosskunden: 'geschaeft/kunden#grosskunden',
  einkauf: 'geschaeft/einkauf', lieferkette: 'geschaeft/einkauf',
  logistik: 'geschaeft/einkauf#logistik', 'geschaeft/logistik': 'geschaeft/einkauf#logistik', lager: 'geschaeft/einkauf#logistik',
  lage: 'geschaeft/lage', krise: 'geschaeft/lage', energie: 'geschaeft/lage#energie', staatsauftraege: 'geschaeft/lage#staatsauftraege', partner: 'geschaeft/partner', mentoring: 'geschaeft/lage#mentoring',
  patente: 'geschaeft/produkte#patente', 'geschaeft/patente': 'geschaeft/produkte#patente',
  // frühere Unterreiter von „Strategie“
  verantwortung: 'vorstand/verantwortung', 'strategie/verantwortung': 'vorstand/verantwortung',
  tarif: 'personal/tarif', 'strategie/tarif': 'personal/tarif', tarifrunde: 'personal/tarif', betriebsrat: 'personal/belegschaft#betriebsrat',
  ausland: 'berichte/ausland', 'strategie/ausland': 'berichte/ausland',
  toechter: 'berichte/wachstum#toechter', 'strategie/toechter': 'berichte/wachstum#toechter',
  wachstum: 'berichte/wachstum', 'strategie/wachstum': 'berichte/wachstum',
  // Kurzformen der neuen Pfade
  cockpit: 'uebersicht', uebersicht: 'uebersicht', sitzung: 'vorstand/sitzung', aufsicht: 'vorstand/aufsicht', belegschaft: 'personal/belegschaft', ergebnis: 'finanzen/ergebnis',
  finanzierung: 'finanzen/finanzierung', quartale: 'berichte/quartale', verlauf: 'berichte/verlauf',
};

const areaSet = new Set(AREAS.map(([k]) => k));
/**
 * Adresse auflösen: neuer Pfad, alter Schlüssel oder Alias → {area, sub, anchor} (oder null).
 * sub ist null, wenn nur der Bereich genannt ist (dann entscheidet der Aufrufer: Einstieg oder zuletzt gewählt).
 */
export function resolveArea(t) {
  let s = String(t ?? '').trim().replace(/^#?gruender\/?/, '').replace(/^\/+|\/+$/g, '');
  if (!s) return { area: 'uebersicht', sub: null, anchor: null };
  let anchor = null;
  const h = s.indexOf('#');
  if (h >= 0) { anchor = s.slice(h + 1) || null; s = s.slice(0, h); }
  if (ALIAS[s] && ALIAS[s] !== s) {
    const r = resolveArea(ALIAS[s]);
    return r ? { ...r, anchor: anchor ?? r.anchor } : null;
  }
  const [a, b = null] = s.split('/');
  if (!areaSet.has(a)) {
    // „alterbereich/unbekannt“: Bereich über den Alias, Unterreiter verwerfen
    return ALIAS[a] ? resolveArea(ALIAS[a]) : null;
  }
  const sub = b && SUBS[a]?.some(([k]) => k === b) ? b : null;
  if (b && !sub) {
    // alter Unterreiter unter neuem Bereich (z. B. „geschaeft/marke“ ohne eigenen Alias): über den Kurzschlüssel
    const r = ALIAS[b] ? resolveArea(ALIAS[b]) : null;
    if (r && r.area === a) return { ...r, anchor: anchor ?? r.anchor };
  }
  return { area: a, sub, anchor };
}

/** Pfad „bereich/unterreiter“ (für Zähler und Tests); bloßer Bereich → sein Einstieg */
export function canonArea(t) {
  const r = resolveArea(t);
  if (!r) return null;
  if (r.area === 'uebersicht') return 'uebersicht';
  return `${r.area}/${r.sub ?? SUBS[r.area]?.[0]?.[0]}`;
}

/** Pfad für die Adresszeile ('' = Cockpit); unbekannte Adressen bleiben stehen (die Firmenseite öffnet dann das Cockpit) */
export function areaPath(t) {
  const c = canonArea(t);
  return c == null ? String(t ?? '') : c === 'uebersicht' ? '' : c;
}

/** Welche Bereiche die Firma zeigt (Steuerung erst nach dem Freischalten; ohne sie: Cockpit, Vorstand, Finanzen, Berichte) */
export function visibleAreas(f) {
  return AREAS.filter(([k]) => (f?.ctl ? true : ['uebersicht', 'vorstand', 'finanzen', 'berichte'].includes(k)));
}
/** Welche Unterreiter ein Bereich für diese Firma zeigt (Wachstum erst mit der Steuerung) */
export function visibleSubs(f, area) {
  return (SUBS[area] ?? []).filter(([k]) => `${area}/${k}` !== 'berichte/wachstum' || !!f?.ctl);
}
