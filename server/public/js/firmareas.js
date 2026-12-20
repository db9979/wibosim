// Meine Firma: Aufteilung in sechs Bereiche mit Unterreitern (Paket 2 „Sechs Bereiche“). Rein und ohne DOM, damit
// die Tests sie laden können. Alte Adressen (Posteingang, Lesezeichen, Kalender, Hilfe, Server-Meldungen) bleiben über
// ALIAS gültig; ein Alias kann auf einen Abschnitt in einem zusammengelegten Unterreiter zeigen („…#abschnitt“).

/** Bereiche: [Schlüssel, Beschriftung] */
export const AREAS = [
  ['uebersicht', 'Cockpit'],
  ['vorstand', 'Vorstand & Aufsicht'],
  ['geschaeft', 'Geschäft'],
  ['personal', 'Personal'],
  ['finanzen', 'Finanzen'],
  ['berichte', 'Wachstum & Berichte'],
];

/** Unterreiter je Bereich; der erste ist der Einstieg (immer sichtbar) */
export const SUBS = {
  vorstand: [['sitzung', 'Sitzung'], ['aufsicht', 'Aufsicht & Inhaber'], ['verantwortung', 'Verantwortung'], ['hv', 'Hauptversammlung'], ['kapitalmarkt', 'Kapitalmarkt']],
  geschaeft: [['produkte', 'Produkte & Projekte'], ['kunden', 'Kunden & Vertrieb'], ['einkauf', 'Einkauf & Lager'], ['lage', 'Lage & Krisen'], ['partner', 'Partner & Rechte']],
  personal: [['belegschaft', 'Belegschaft'], ['fuehrung', 'Führung'], ['tarif', 'Tarif & Betriebsrat']],
  finanzen: [['kasse', 'Kasse & Liquidität'], ['ergebnis', 'Ergebnis'], ['bilanz', 'Bilanz & Kapitalfluss'], ['finanzierung', 'Finanzierung']],
  berichte: [['quartale', 'Berichte'], ['verlauf', 'Note & Verlauf'], ['wachstum', 'Wachstum'], ['ausland', 'Ausland & Töchter'], ['chronik', 'Chronik']],
};

/** Alte Schlüssel (9 Bereiche, Reiter vor Paket 2) und Kurzformen: Ziel „bereich[/unterreiter][#abschnitt]“ */
export const ALIAS = {
  // frühere Bereiche
  kapitalmarkt: 'vorstand/kapitalmarkt', boerse: 'vorstand/kapitalmarkt', adhoc: 'vorstand/kapitalmarkt', analysten: 'vorstand/kapitalmarkt',
  hv: 'vorstand/hv', hauptversammlung: 'vorstand/hv', aufsichtsrat: 'vorstand/aufsicht', steckbrief: 'vorstand/aufsicht', inhaber: 'vorstand/aufsicht',
  team: 'personal', fuehrung: 'personal/fuehrung', gehaelter: 'personal/fuehrung', bewerbungen: 'personal/fuehrung', standorte: 'personal/belegschaft',
  geld: 'finanzen', finanz: 'finanzen', kasse: 'finanzen/kasse', liquiditaet: 'finanzen/kasse', kapitalbindung: 'finanzen/kasse#kapitalbindung',
  tageszahlen: 'finanzen/ergebnis', guv: 'finanzen/ergebnis', bilanz: 'finanzen/bilanz', kapitalfluss: 'finanzen/bilanz',
  zukaeufe: 'finanzen/finanzierung#zukaeufe', absicherung: 'finanzen/finanzierung', anleihen: 'finanzen/finanzierung', foerderung: 'finanzen/finanzierung',
  strategie: 'berichte/wachstum', chronik: 'berichte/chronik', note: 'berichte/verlauf',
  // frühere Unterreiter von „Geschäft“ (10 → 5)
  projekte: 'geschaeft/produkte#projekte', 'geschaeft/projekte': 'geschaeft/produkte#projekte', produkte: 'geschaeft/produkte',
  marke: 'geschaeft/kunden#marke', 'geschaeft/marke': 'geschaeft/kunden#marke', investorentag: 'geschaeft/kunden#marke',
  vertrieb: 'geschaeft/kunden#vertrieb', 'geschaeft/vertrieb': 'geschaeft/kunden#vertrieb', forderungen: 'geschaeft/kunden#vertrieb', kunden: 'geschaeft/kunden',
  einkauf: 'geschaeft/einkauf', lieferkette: 'geschaeft/einkauf',
  logistik: 'geschaeft/einkauf#logistik', 'geschaeft/logistik': 'geschaeft/einkauf#logistik', lager: 'geschaeft/einkauf#logistik',
  lage: 'geschaeft/lage', krise: 'geschaeft/lage', partner: 'geschaeft/partner',
  patente: 'geschaeft/partner#patente', 'geschaeft/patente': 'geschaeft/partner#patente',
  // frühere Unterreiter von „Strategie“
  verantwortung: 'vorstand/verantwortung', 'strategie/verantwortung': 'vorstand/verantwortung',
  tarif: 'personal/tarif', 'strategie/tarif': 'personal/tarif', tarifrunde: 'personal/tarif', betriebsrat: 'personal/tarif',
  ausland: 'berichte/ausland', 'strategie/ausland': 'berichte/ausland',
  toechter: 'berichte/ausland#toechter', 'strategie/toechter': 'berichte/ausland#toechter',
  wachstum: 'berichte/wachstum', 'strategie/wachstum': 'berichte/wachstum',
  // Kurzformen der neuen Pfade
  cockpit: 'uebersicht', uebersicht: 'uebersicht', sitzung: 'vorstand/sitzung', belegschaft: 'personal/belegschaft', ergebnis: 'finanzen/ergebnis',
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
/** Welche Unterreiter ein Bereich für diese Firma zeigt */
export function visibleSubs(f, area) {
  const listed = f?.status === 'listed', ctl = !!f?.ctl;
  const ok = {
    'vorstand/verantwortung': ctl && !!f?.plus,
    'vorstand/hv': listed,
    'vorstand/kapitalmarkt': listed,
    'personal/tarif': ctl && !!f?.plus,
    'finanzen/bilanz': !!f?.acc,
    'berichte/wachstum': ctl,
    'berichte/ausland': ctl && !!f?.plus,
    'berichte/chronik': ctl,
  };
  return (SUBS[area] ?? []).filter(([k]) => ok[`${area}/${k}`] ?? true);
}
