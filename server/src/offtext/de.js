// Offline-Textmaschine: deutsche Grammatik- und Formatierhilfen.
//
// Grundsatz: lieber ein Bestand mit vorgebildeten Formen als fragile Regeln. Nomen, Gruppen, Verbände und Parteien
// tragen ihre vier Fälle selbst (nomen() baut sie aus Artikel und Geschlecht, Ausnahmen gibt man ausdrücklich an).
// Zahlen erscheinen wie in den übrigen Spieltexten: deutsche Schreibweise, Minus als „−“, Prozent mit Leerzeichen
// („4,5 %“), Euro nachgestellt („1.234 €“) – nie als Zahlwort (kicheck.js verbietet „drei Prozent“, „vier Punkte“).

export const MINUS = '−';

// ---------------------------------------------------------------- Zahlen
/** Zahl deutsch, höchstens d Nachkommastellen (ohne erzwungene Nullen) */
export function zahl(x, d = 1, min = 0) {
  const v = Number(x);
  if (!Number.isFinite(v)) return String(x ?? '');
  return v.toLocaleString('de-DE', { minimumFractionDigits: min, maximumFractionDigits: d }).replace(/^-(?=\d)/, MINUS);
}
/** ganze Zahl mit Tausenderpunkt */
export const ganz = (x) => zahl(Math.round(Number(x) || 0), 0);
/** Prozent: „4,5 %“ (Wert schon in Prozent) */
export const pct = (x, d = 1) => `${zahl(x, d)} %`;
/** Euro: „1.234 €“ (gerundet auf ganze Euro) */
export const eur = (x) => `${ganz(x)} €`;
/** Vorzeichen: „+4“, „−4“, „±0“ */
export function signed(x, d = 1) {
  const v = Number(x) || 0;
  return `${v > 0 ? '+' : v < 0 ? MINUS : '±'}${zahl(Math.abs(v), d)}`;
}
/** Mengenwort zur Zahl: „1 Punkt“, „4 Punkte“ */
export const menge = (n, ein, mehr) => `${zahl(n, 1)} ${Math.abs(Number(n)) === 1 ? ein : mehr}`;

/** Größenklasse eines Betrags: leicht / deutlich / stark (Schwellen a und b, Betrag zählt) */
export function stufe(x, a = 1.5, b = 4) {
  const v = Math.abs(Number(x) || 0);
  return v >= b ? 'stark' : v >= a ? 'deutlich' : 'leicht';
}

// ---------------------------------------------------------------- Zahlen erzählen
// Gerundete Beschreibungen statt nackter Zahlen – sparsam einsetzen, im Wechsel mit der genauen Zahl. Brüche und
// Vielfache in Worten sind erlaubt („ein Drittel“, „doppelt so viel“, „dreimal so hoch“); Zahlwörter vor Einheiten
// („drei Prozent“) bleiben verboten (kicheck.js) – Prozentwerte erscheinen gerundet als Ziffern („rund 3 %“).
const BRUECHE = [[0.1, 'ein Zehntel'], [0.125, 'ein Achtel'], [1 / 6, 'ein Sechstel'], [0.2, 'ein Fünftel'], [0.25, 'ein Viertel'], [1 / 3, 'ein Drittel'],
  [0.4, 'zwei Fünftel'], [0.5, 'die Hälfte'], [0.6, 'drei Fünftel'], [2 / 3, 'zwei Drittel'], [0.75, 'drei Viertel'], [0.8, 'vier Fünftel'], [0.9, 'neun Zehntel']];
/** Vorsilbe zur Abweichung vom runden Wert: knapp (darunter), gut (darüber), etwa (nah dran) */
function nahe(x, ziel, tol = 0.04) {
  const rel = ziel ? (x - ziel) / Math.abs(ziel) : x - ziel;
  if (Math.abs(rel) <= tol) return 'etwa';
  return rel < 0 ? 'knapp' : 'gut';
}
/** Anteil (0…1) in Worten: 0,19 → „knapp ein Fünftel“, 0,34 → „etwa ein Drittel“, 0,55 → „gut die Hälfte“ */
export function anteilWort(x) {
  const v = Number(x);
  if (!Number.isFinite(v) || v <= 0) return 'nichts';
  if (v >= 0.97) return v > 1.0001 ? 'mehr als alles' : 'fast alles';
  if (v < 0.07) return 'ein kleiner Bruchteil';
  // einfache Brüche (Hälfte, Drittel, Viertel, Fünftel) bevorzugt: Abstand zu den übrigen zählt 1,6-fach
  const dist = (b) => Math.abs(v - b[0]) * (/^(?:ein|die)\s/.test(b[1]) && !/Sechstel|Achtel|Zehntel/.test(b[1]) ? 1 : 1.6);
  let best = BRUECHE[0];
  for (const b of BRUECHE) if (dist(b) < dist(best)) best = b;
  return `${nahe(v, best[0], 0.05)} ${best[1]}`;
}
/** Verlangt der erzählte Anteil (anteilWort) ein Verb im Plural? „zwei Drittel“, „drei Viertel“ ja; „ein Drittel“, „die Hälfte“, „fast alles“ nein */
export function anteilPlural(x) {
  return /(?:zwei|drei|vier|neun)\s+\p{L}+tel$/u.test(anteilWort(x));
}
const MAL = { 2: 'doppelt', 3: 'dreimal', 4: 'viermal', 5: 'fünfmal', 6: 'sechsmal', 7: 'siebenmal', 8: 'achtmal', 9: 'neunmal', 10: 'zehnmal' };
/**
 * Verhältnis in Worten: faktorWort(2,1) → „gut doppelt so viel“, 0,5 → „etwa halb so viel“, 1,3 → „knapp ein Drittel
 * mehr“. was: Vergleichswort („so viel“, „so hoch“, „so groß“); mehr/weniger: Wörter für kleine Abstände.
 */
export function faktorWort(r, was = 'so viel', mehr = 'mehr', weniger = 'weniger') {
  const v = Number(r);
  if (!Number.isFinite(v) || v <= 0) return '';
  if (Math.abs(v - 1) < 0.03) return `etwa ${was}`.replace(/^etwa so/, 'etwa genauso');
  if (v >= 1.75) {
    const n = Math.round(v);
    if (n <= 10) return `${nahe(v, n, 0.05)} ${MAL[n]} ${was}`;
    return `mehr als zehnmal ${was}`;
  }
  if (v > 1) return `${anteilWort(v - 1)} ${mehr}`;
  if (v >= 0.4 && v <= 0.6) return `${nahe(v, 0.5, 0.05)} halb ${was}`;
  if (v < 0.4) { const n = Math.round(1 / v); return n <= 10 ? `nur ${nahe(1 / v, n, 0.08) === 'etwa' ? 'etwa' : 'rund'} ein ${['', '', 'Halb', 'Drittel', 'Viertel', 'Fünftel', 'Sechstel', 'Siebtel', 'Achtel', 'Neuntel', 'Zehntel'][n]} ${was}` : `nur ein Bruchteil ${was.replace(/^so /, '')}`; }
  return `${anteilWort(1 - v)} ${weniger}`;
}
/**
 * Gerundete Zahl mit Vorsilbe: ungefaehr(2,87) → „knapp 3“, ungefaehr(3,2, '%') → „gut 3 %“, ungefaehr(3,02) → „rund 3“.
 * Gerundet wird auf ganze Zahlen (ab 20 auf Fünfer, ab 100 auf Zehner, ab 1.000 auf Hunderter); unter 1 auf halbe.
 * Zahlen bleiben Ziffern (kicheck.js). einheit: angehängt mit Leerzeichen.
 */
export function ungefaehr(x, einheit = '') {
  const v = Number(x);
  if (!Number.isFinite(v)) return String(x ?? '');
  const a = Math.abs(v);
  const step = a >= 1000 ? 100 : a >= 100 ? 10 : a >= 20 ? 5 : a >= 1 ? 1 : 0.5;
  const r = Math.round(a / step) * step || step;
  const rel = (a - r) / r;
  const vor = Math.abs(rel) <= 0.02 ? 'rund' : rel < 0 ? 'knapp' : 'gut';
  return `${vor} ${v < 0 ? MINUS : ''}${zahl(r, 1)}${einheit ? ` ${einheit}` : ''}`;
}
const ORDINAL = ['', 'ersten', 'zweiten', 'dritten', 'vierten', 'fünften', 'sechsten', 'siebten', 'achten', 'neunten', 'zehnten', 'elften', 'zwölften'];
/** Ordnungszahl im Dativ/Akkusativ nach „den“/„dem“: 3 → „dritten“, 15 → „15.“ */
export const ordnung = (n) => ORDINAL[Math.abs(Math.round(Number(n) || 0))] ?? `${Math.abs(Math.round(Number(n) || 0))}.`;

/**
 * Erzählbare Fakten zu einer Zeitreihe (älteste zuerst; aktuell = letzter Wert, sonst ausdrücklich angegeben).
 * Ergebnis (alles Zahlen, damit Bedingungen wie `fakten.wibo.hochTage>=10` funktionieren):
 *   hochTage    höchster Stand seit so vielen Werten (0 = nicht), tiefTage entsprechend; rekordTage = hochTage − tiefTage
 *   allzeitHoch / allzeitTief  1, wenn höchster/tiefster Wert der ganzen Reihe (ab 10 Werten)
 *   serie       Zahl der Veränderungen in dieselbe Richtung bis heute (+3 = dritter Anstieg in Folge, −2 = zweiter Rückgang)
 *   abstandRekord  Abstand zum Höchstwert der Reihe in Prozent (≤ 0)
 *   vergleichVorperiode  Veränderung gegenüber dem Wert vor `periode` Werten in Prozent (null ohne Daten)
 *   bestTag     1, wenn die heutige Veränderung die größte seit bestSeit Werten ist; bestSeit, schlechtSeit entsprechend
 */
export function reihenFakten(reihe, aktuell = null, { periode = 5 } = {}) {
  const a = (Array.isArray(reihe) ? reihe : []).map((x) => (Array.isArray(x) ? x[1] : x && typeof x === 'object' ? x.v ?? x.value : x)).map(Number).filter(Number.isFinite);
  if (aktuell != null && Number.isFinite(Number(aktuell))) a.push(Number(aktuell));
  const n = a.length;
  const out = { n, hochTage: 0, tiefTage: 0, rekordTage: 0, allzeitHoch: 0, allzeitTief: 0, serie: 0, abstandRekord: 0, vergleichVorperiode: null, bestSeit: 0, schlechtSeit: 0 };
  if (n < 2) return out;
  const cur = a[n - 1];
  let i = n - 2;
  while (i >= 0 && a[i] < cur) i--;
  out.hochTage = n - 2 - i;
  i = n - 2;
  while (i >= 0 && a[i] > cur) i--;
  out.tiefTage = n - 2 - i;
  if (out.hochTage === n - 1 && n >= 10) out.allzeitHoch = 1;
  if (out.tiefTage === n - 1 && n >= 10) out.allzeitTief = 1;
  out.rekordTage = out.hochTage - out.tiefTage;
  // Serie: gleiche Richtung der Veränderungen
  const dir = Math.sign(cur - a[n - 2]);
  if (dir) { let k = n - 1; while (k >= 1 && Math.sign(a[k] - a[k - 1]) === dir) k--; out.serie = dir * (n - 1 - k); }
  const max = Math.max(...a);
  out.abstandRekord = max > 0 ? Math.round(((cur / max) - 1) * 1000) / 10 : 0;
  if (n > periode && a[n - 1 - periode]) out.vergleichVorperiode = Math.round(((cur / a[n - 1 - periode]) - 1) * 1000) / 10;
  // größte Tagesveränderung seit …
  const d = a.slice(1).map((x, j) => x - a[j]);
  const today = d.at(-1);
  let j = d.length - 2;
  while (j >= 0 && d[j] < today) j--;
  out.bestSeit = today > 0 ? d.length - 2 - j : 0;
  j = d.length - 2;
  while (j >= 0 && d[j] > today) j--;
  out.schlechtSeit = today < 0 ? d.length - 2 - j : 0;
  return out;
}
/** Rang eines Wertes unter vielen (1 = größter) – {rang, von} */
export function rang(wert, werte, absteigend = true) {
  const a = (werte ?? []).map(Number).filter(Number.isFinite);
  const v = Number(wert);
  const rg = 1 + a.filter((x) => (absteigend ? x > v : x < v)).length;
  return { rang: rg, von: Math.max(a.length, rg) };
}

// ---------------------------------------------------------------- Listen und Namen
/** „a, b und c“ */
export const liste = (a, und = 'und') => {
  const x = (a ?? []).filter((v) => v != null && v !== '').map(String);
  return x.length <= 1 ? x.join('') : `${x.slice(0, -1).join(', ')} ${und} ${x.at(-1)}`;
};
export const vorname = (n) => String(n ?? '').trim().split(/\s+/)[0] ?? '';
export const nachname = (n) => String(n ?? '').trim().split(/\s+/).at(-1) ?? '';
/** sächsischer Genitiv eines Namens: „Kerners“, „Haas’“ */
export function sGen(n) {
  const s = String(n ?? '').trim();
  return /[sßxz]$/i.test(s) ? `${s}’` : `${s}s`;
}

// ---------------------------------------------------------------- Nomen mit Fällen
const ART = {
  m: ['der', 'des', 'dem', 'den'], f: ['die', 'der', 'der', 'die'], n: ['das', 'des', 'dem', 'das'], pl: ['die', 'der', 'den', 'die'],
};
const ART_EIN = {
  m: ['ein', 'eines', 'einem', 'einen'], f: ['eine', 'einer', 'einer', 'eine'], n: ['ein', 'eines', 'einem', 'ein'], pl: ['', '', '', ''],
};
const CASES = ['nom', 'gen', 'dat', 'akk'];

/**
 * Nomen (bzw. Namensgruppe) mit allen vier Fällen und bestimmtem Artikel.
 * g: 'm' | 'f' | 'n' | 'pl'. kern: Grundform. o: abweichende Formen ohne Artikel {gen, dat, akk} oder ganze Wendungen
 * mit Artikel {nomA, genA, datA, akkA}. Ergebnis: {kern, g, pl, nom, gen, dat, akk, ein: {nom…}, ohne: {nom…}}.
 */
export function nomen(g, kern, o = {}) {
  const bare = { nom: kern, gen: o.gen ?? (g === 'm' || g === 'n' ? genEndung(kern) : kern), dat: o.dat ?? kern, akk: o.akk ?? kern };
  const out = { kern, g, pl: g === 'pl', ohne: bare, ein: {} };
  CASES.forEach((c, i) => {
    out[c] = o[`${c}A`] ?? `${ART[g][i]} ${bare[c]}`;
    out.ein[c] = g === 'pl' ? bare[c] : `${ART_EIN[g][i]} ${bare[c]}`;
  });
  return out;
}
/** Genitiv-s für starke Maskulina/Neutra; bei mehrteiligen Namen („Seniorenverband Wiborien“) am ersten Nomen */
function genEndung(kern) {
  const parts = String(kern).split(' ');
  const i = parts.findIndex((w) => /^\p{Lu}/u.test(w));
  const k = i < 0 ? 0 : i;
  const w = parts[k];
  parts[k] = /(?:s|ß|x|z|sch)$/.test(w) ? `${w}es` : /(?:nis)$/.test(w) ? `${w}ses` : `${w}s`;
  return parts.join(' ');
}
/**
 * Fall einer Wendung lesen: Objekt aus nomen() oder ein Text. Ein Text, der mit einem Artikel im Nominativ beginnt
 * („der Vergleich im Modus X“, „eine neue Regel“), wird gebeugt (beuge); andere Texte bleiben unverändert.
 */
export function fall(x, c) {
  if (x && typeof x === 'object') return x[c] ?? x.nom ?? x.kern ?? '';
  return c === 'nom' ? String(x ?? '') : beuge(x, c);
}

// ---------------------------------------------------------------- Beugung: Artikel + Adjektiv + Nomen
// Kleine Grammatik für Bausteine, die im Bestand im Nominativ stehen und an anderer Stelle einen anderen Fall brauchen
// (<regel:akk>, {wert|dat}). Gebeugt wird die führende Nominalgruppe: Begleiter (der/ein/kein/dieser/unser …), Adjektive,
// Nomen. Alles danach (Genitivattribut, „im Modus …“, Namen in Anführungszeichen) bleibt, wie es ist.
// Geschlecht: aus dem Begleiter (der → m, das → n), sonst aus Adjektivendung, Lexikon und Wortendung (Grundwort am Ende
// zusammengesetzter Wörter: „Kerngeschäft“ → „Geschäft“ → n).

/** Lexikon: Geschlecht von Grundwörtern, deren Endung täuscht oder die mit „ein“/„die“ mehrdeutig sind */
const LEX_SRC = {
  n: 'Ergebnis Land Geschäft Haus Geld Quartal Team Parkett Thema Ziel Unternehmen Duell Zeichen Plus Minus Wachstum Bild Gesetz '
    + 'Mitglied Angebot Vertrauen Spiel Jahr Stück Leben Gespräch Risiko Volk Kapital Muster Limit Depot Bündnis Protokoll Modell '
    + 'Wochenende Ende Parlament Battle Turnier Signal Produkt Projekt Werk Polster Konto Budget Problem Programm Urteil Verfahren '
    + 'Interesse Echo Niveau Hoch Tief Fazit Datum Papier Instrument Gremium Amt Ministerium Gericht Recht Verbot Gerücht Debakel '
    + 'Comeback Dokument Detail Paket Opfer Netz Feld Lager Umfeld Segment Zentrum Forum Klima System Wort Licht Kind Dorf Viertel '
    + 'Drittel Fünftel Zehntel Prozent Rennen Finale Halbfinale Viertelfinale Remis Votum Ressort Kabinett Mandat Kollektiv Komitee '
    + 'Kartell Netzwerk Lob Ziel Tempo Defizit Plädoyer Format Talent Schicksal Image Rating Konzept Vermögen Einkommen Darlehen '
    + 'Aktienpaket Orderbuch Buch Ticket Orderticket Jubiläum Fest Treffen Signal Gewicht Sagen Nachsehen Wichtigste Schlusslicht '
    + 'Sprachmodell Werkzeug Prüfwerkzeug Haushaltsjahr Geschäftsjahr Börsenjahr Rekordhoch Allzeithoch Jahreshoch Jahrestief Mittel',
  m: 'Markt Kurs Preis Vorstand Rat Bericht Rest Unternehmer Leitindex Index Leitzins Zins Verdacht Staat Clan Ausschuss Wert Handel '
    + 'Tag Kern Umbau Aufschlag Titel Name Haushalt Anfang Trend Stand Spread Server Schritt Maßstab Lohn Brief Blick Arbeitsmarkt '
    + 'Fonds Modus Bonus Status Punkt Rückschlag Gewinn Erfolg Dämpfer Teil Satz Vorsprung Abstand Rekord Sieg Verlust Auftrag Umsatz '
    + 'Plan Vergleich Platz Rang Sektor Verband Bund Block Kreis Ring Pakt Konvent Weg Aufbruch Vorschlag Antrag Beschluss Streit '
    + 'Kompromiss Zuschlag Abschlag Ausblick Rückblick Einbruch Anstieg Rückgang Sprung Absturz Ausschlag Monat Morgen Abend Winter '
    + 'Sommer Frühling Herbst Kunde Prozess Fall Ruf Reiz Druck Mut Zufall Wurf Etat Senat Apparat Salat Moment Zement Kontinent Akzent',
  f: 'Order Steuer Regel Mauer Kammer Nummer Dauer Feier Formel Mutter Tochter Schwester Ader Feder Partei Firma Bank Werft Bilanz '
    + 'Wahl Zeit Woche Saison Börse Aktie Branche Lage Spitze Quote Nase Glocke Hälfte Runde Kasse Marge Lücke Uhr Note Basis Summe '
    + 'Ruhe Marke Dividende Ernte Herde Straße Grenze Miete Geschichte Rede Zukunft Mitte Krise Stelle Liste Hilfe Pause Stufe Stadt '
    + 'Region Menge Küste Kundschaft Defensive Offensive Chronik Breite Tribüne Ratingagentur Industrie Politik Abstimmung Sitzung',
  pl: 'Preise Kurse Aktionäre Betriebe Gewinne Rohstoffe Ziele Verbände Abläufe Vorwürfe Hände Löhne Märkte Verluste Anteile '
    + 'Geschäfte Projekte Produkte Werte Aufträge Umsätze Kräfte Fälle Pläne Schritte Signale Leute Kosten Daten Eltern Ferien '
    + 'Zinsen Steuern Mieten Zahlen Aktien Firmen Banken Kunden Medien Proteste Kollegen Gebühren Schulden Nerven Fachleute Bücher '
    + 'Dörfer Bänder Details Anleger Händler Partner Analysten Arbeitgeber Menschen Teams Fans Gerüchte Tage Monate Jahre Wochen '
    + 'Punkte Sätze Plätze Ränge Sektoren Branchen Parteien Fraktionen Erwartungen Einzelheiten Folgen Regeln Werften Vorstände',
};
/** schwache Maskulina (n-Deklination): „den Kunden“, „dem Präsidenten“ */
const SCHWACH_SRC = 'Kunde Kollege Experte Junge Zeuge Erbe Laie Riese Bote Kandidat Präsident Student Journalist Analyst Polizist '
  + 'Spezialist Aktivist Lobbyist Mensch Herr Nachbar Bauer Fürst Graf Held Prinz Fotograf Architekt Produzent Konkurrent Agent '
  + 'Assistent Demonstrant Lieferant Praktikant Doktorand Diplomat Soldat Automat Patient Klient Dirigent Absolvent Referent Dozent '
  + 'Kunde Favorit Pilot Kamerad Rebell Bürokrat Demokrat Technokrat Philosoph Ökonom Astronom Kommandant Intendant Repräsentant';
/** Maskulina mit Genitiv auf -ns („des Namens“) */
const GEN_NS = new Set(['Name', 'Gedanke', 'Glaube', 'Wille', 'Buchstabe', 'Friede', 'Funke', 'Same']);
/** ohne Genitiv-Endung („des Fonds“, „des Modus“) */
const GEN_FEST = /(?:us|fonds|remis|plus|minus|index|status)$/i;

const LEX = new Map();
for (const [g, src] of Object.entries(LEX_SRC)) for (const w of src.split(' ')) if (w && !LEX.has(w.toLowerCase())) LEX.set(w.toLowerCase(), g);
const SCHWACH = new Set(SCHWACH_SRC.split(' ').map((w) => w.toLowerCase()));

/** Grundwörter von Namen (Parteien, Verbände …): Endung → Geschlecht (wie parteiGenus) */
export const GRUNDWORT = {
  m: /(?:bund|block|verband|kreis|rat|ring|zirkel|aufbruch|weg|pakt|club|klub|konvent)$/i,
  n: /(?:bündnis|forum|netzwerk|zentrum|lager|kollektiv|komitee|projekt|team|programm|kartell)$/i,
  f: /(?:partei|union|allianz|bewegung|liste|front|initiative|mitte|stimme|alternative|vereinigung|gemeinschaft|plattform|wende|fraktion|sammlung)$/i,
};
const F_END = /(?:ung|heit|keit|schaft|ion|tät|ie|ik|ei|enz|anz|ur|ade|age|ive|ität|ette|ine|ise|ose|nz)$/;
const N_END = /(?:ment|chen|lein|um|tum|ma|nis|o|ett|ing)$/;

/** Lexikon-Eintrag für ein Nomen: ganzes Wort, sonst das längste bekannte Grundwort am Ende */
function lexikon(w) {
  const l = String(w).toLowerCase().replace(/^.*-/, '');
  for (let i = 0; i < l.length - 2; i++) {
    const g = LEX.get(l.slice(i));
    if (g && (i === 0 || l.length - i >= 3)) return g;
  }
  return null;
}
/**
 * Geschlecht eines Nomens ('m' | 'f' | 'n' | 'pl') – Lexikon, Grundwörter, Endungen. moeglich: erlaubte Werte
 * (aus dem Begleiter), z. B. ['f', 'pl'] nach „die“.
 */
export function genus(nomenWort, moeglich = ['m', 'f', 'n', 'pl']) {
  const w = String(nomenWort ?? '').replace(/[^\p{L}-]+$/u, '');
  const lex = lexikon(w);
  if (lex && moeglich.includes(lex)) return lex;
  for (const g of ['m', 'n', 'f']) if (GRUNDWORT[g].test(w) && moeglich.includes(g)) return g;
  const has = (g) => moeglich.includes(g);
  if (has('f') && has('pl')) {
    if (/(?:en|er|el|s|n)$/.test(w) && !F_END.test(w)) return 'pl';
    return 'f';
  }
  if (has('m') && has('n')) return N_END.test(w) ? 'n' : 'm';
  if (has('f') && F_END.test(w)) return 'f';
  if (has('n') && N_END.test(w)) return 'n';
  return moeglich[0];
}
function schwach(w) {
  const l = String(w).toLowerCase().replace(/^.*-/, '');
  if (SCHWACH.has(l)) return true;
  for (let i = 1; i < l.length - 3; i++) if (SCHWACH.has(l.slice(i))) return true;
  if (GEN_NS.has(cap(l))) return false;
  if (/(?:ist|loge|graf|nom|ant)$/.test(l)) return true;
  return /e$/.test(l) && !/(?:käse|ende|ffe)$/.test(l) && lexikon(w) !== 'n';
}

const KI = { nom: 0, gen: 1, dat: 2, akk: 3 };
const RECHTSFORM = /(?:^|\s)(?:AG|SE|GmbH|KGaA|eG|Holding|Gruppe|Group|Genossenschaft)$/;
/** Begleiter im Nominativ: Form → [Art, Stamm, mögliche Geschlechter] */
const DET = {};
const defArt = { der: ['m'], das: ['n'], die: ['f', 'pl'] };
for (const [w, gs] of Object.entries(defArt)) DET[w] = ['def', '', gs];
for (const st of ['dies', 'jen', 'jed', 'manch', 'welch', 'solch']) {
  DET[`${st}er`] = ['dies', st, ['m']]; DET[`${st}es`] = ['dies', st, ['n']]; DET[`${st}e`] = ['dies', st, st === 'jed' ? ['f'] : ['f', 'pl']];
}
for (const st of ['ein', 'kein', 'mein', 'dein', 'sein', 'ihr', 'unser', 'euer']) {
  DET[st] = ['ein', st === 'euer' ? 'eur' : st, ['m', 'n']];
  DET[`${st === 'euer' ? 'eur' : st}e`] = ['ein', st === 'euer' ? 'eur' : st, st === 'ein' ? ['f'] : ['f', 'pl']];
}
const ART_DEF = { m: ['der', 'des', 'dem', 'den'], f: ['die', 'der', 'der', 'die'], n: ['das', 'des', 'dem', 'das'], pl: ['die', 'der', 'den', 'die'] };
const END_DIES = { m: ['er', 'es', 'em', 'en'], f: ['e', 'er', 'er', 'e'], n: ['es', 'es', 'em', 'es'], pl: ['e', 'er', 'en', 'e'] };
const END_EIN = { m: ['', 'es', 'em', 'en'], f: ['e', 'er', 'er', 'e'], n: ['', 'es', 'em', ''], pl: ['e', 'er', 'en', 'e'] };
/** Adjektivendungen: schwach (nach der/dieser), gemischt (nach ein/kein/mein), stark (ohne Begleiter) */
const ADJ = {
  def: { m: ['e', 'en', 'en', 'en'], f: ['e', 'en', 'en', 'e'], n: ['e', 'en', 'en', 'e'], pl: ['en', 'en', 'en', 'en'] },
  ein: { m: ['er', 'en', 'en', 'en'], f: ['e', 'en', 'en', 'e'], n: ['es', 'en', 'en', 'es'], pl: ['en', 'en', 'en', 'en'] },
  stark: { m: ['er', 'en', 'em', 'en'], f: ['e', 'er', 'er', 'e'], n: ['es', 'en', 'em', 'es'], pl: ['e', 'er', 'en', 'e'] },
};
ADJ.dies = ADJ.def;

/** Endung eines Nomens im Fall (Einzahl: Genitiv-s, n-Deklination; Mehrzahl: Dativ-n) */
export function nomenForm(w, g, kasus) {
  const k = KI[kasus] ?? 0;
  if (!k || /^„|[\d"“”]|^\p{Lu}+$/u.test(w) || /^\p{Lu}{2,}/u.test(w)) return w;
  if (g === 'pl') return k === 2 && !/[ns]$/.test(w) ? `${w}n` : w;
  if (g === 'f') return w;
  if (g === 'm' && GEN_NS.has(w.replace(/^.*-/, ''))) return k === 1 ? `${w}ns` : `${w}n`;
  if (g === 'm' && schwach(w)) return /e$/.test(w) ? `${w}n` : /err$/.test(w) ? `${w}n` : `${w}en`;
  if (k !== 1 || GEN_FEST.test(w)) return w;
  if (/nis$/.test(w)) return `${w}ses`;
  if (/(?:s|ß|x|z|sch)$/.test(w)) return `${w}es`;
  return `${w}s`;
}

/**
 * Führende Nominalgruppe eines Textes in den Fall setzen: beuge('der Vergleich im Modus X', 'akk') → 'den Vergleich im
 * Modus X'; beuge('eine neue Regel', 'dat') → 'einer neuen Regel'; beuge('die Anleger', 'dat') → 'den Anlegern'.
 * Erwartet den Nominativ; was nicht als Nominalgruppe erkennbar ist, bleibt unverändert. o.g erzwingt das Geschlecht.
 */
export function beuge(text, kasus, o = {}) {
  const s = String(text ?? '');
  const k = KI[kasus];
  if (!k || !s) return s;
  const m = /^(\s*)(\S+)/.exec(s);
  if (!m) return s;
  const toks = s.slice(m[1].length).split(' ');
  const first = toks[0];
  const det = DET[first.toLowerCase()];
  let i = det ? 1 : 0;
  // Adjektive (und eingeschobene Zahlen/Adverbien) bis zum Nomen
  const adj = [];
  while (i < toks.length && i < 6 && !/^[\p{Lu}„]/u.test(toks[i])) {
    if (!/^[\p{Ll}\d.,%-]+$/u.test(toks[i])) return s;
    if (/^\p{Ll}+$/u.test(toks[i]) && /(?:e|er|es|en)$/.test(toks[i])) adj.push(i);
    i++;
  }
  if (i >= toks.length || !/^[\p{Lu}„]/u.test(toks[i])) return s;
  if (!det && !adj.length) return s;
  const nIdx = i;
  const raw = toks[nIdx];
  const tail = /[^\p{L}-]*$/u.exec(raw)[0];
  const nw = raw.slice(0, raw.length - tail.length);
  const typ = det ? det[0] : 'stark';
  let moegl = det ? det[2] : ['m', 'f', 'n', 'pl'];
  // Adjektivendung im Nominativ grenzt ein (die neue Regel → f, die neuen Regeln → pl, ein neuer Plan → m)
  if (adj.length) {
    const a0 = toks[adj[0]];
    const passt = moegl.filter((g) => a0.endsWith(ADJ[typ][g][0]) && (ADJ[typ][g][0] !== 'e' || !/(?:er|es|en)$/.test(a0) || ADJ[typ][g][0] === a0.slice(-2)));
    if (passt.length) moegl = passt;
    else if (det) return s;
  }
  // Firmenname mit Rechtsform („die Nordlicht Medien SE“): weiblich, der Name selbst bleibt ungebeugt
  const name = !o.g && moegl.includes('f') && RECHTSFORM.test(s.trim());
  let g = o.g ?? (name ? 'f' : moegl.length === 1 ? moegl[0] : genus(nw, moegl));
  if (!o.g && det && det[0] === 'def' && first.toLowerCase() === 'der') {
    // „der“ vor einem erkennbar weiblichen Nomen ist kein Nominativ (schon gebeugt) – dann nichts ändern
    const lx = lexikon(nw);
    if (lx === 'f' || lx === 'pl' || (!lx && F_END.test(nw))) return s;
  }
  if (!moegl.includes(g) && !o.g) g = moegl[0];
  const out = toks.slice();
  if (det) {
    let w;
    if (typ === 'def') w = ART_DEF[g][k];
    else if (typ === 'dies') w = det[1] + END_DIES[g][k];
    else w = det[1] + END_EIN[g][k];
    out[0] = /^\p{Lu}/u.test(first) ? cap(w) : w;
  }
  for (const j of adj) {
    const a = toks[j];
    const nomEnd = ADJ[typ][g][0];
    const stamm = a.endsWith(nomEnd) ? a.slice(0, a.length - nomEnd.length) : a.replace(/(?:e|er|es|en)$/, '');
    out[j] = stamm + ADJ[typ][g][k];
  }
  if (!name) out[nIdx] = nomenForm(nw, g, kasus) + tail;
  return m[1] + out.join(' ');
}
/** Nominalgruppe im Nominativ als Objekt mit allen Fällen (wie nomen()) */
export function nominal(text, o = {}) {
  const s = String(text ?? '');
  const toks = s.split(' ');
  const nw = toks.find((t, i) => i > 0 && /^\p{Lu}/u.test(t)) ?? toks[0];
  const det = DET[toks[0]?.toLowerCase()];
  const g = o.g ?? genus(nw, det ? det[2] : undefined);
  return { kern: s, g, pl: g === 'pl', nom: s, gen: beuge(s, 'gen', o), dat: beuge(s, 'dat', o), akk: beuge(s, 'akk', o) };
}

/** Partei als Nomen (immer feminin: „die WVP“, „der Grünen Allianz“) – Kurzform oder Name */
export function partei(p, lang = false) {
  const kern = lang ? p?.name ?? p?.short ?? '' : p?.short ?? p?.name ?? '';
  return nomen('f', kern);
}

/** Rechtsform → Artikel einer Firma; unbekannt: „das Unternehmen X“ (sicher in allen Fällen) */
export function firma(name) {
  const n = String(name ?? '').trim();
  if (/\b(?:AG|SE|GmbH|KGaA|Holding|Gruppe|Group|Genossenschaft|eG|Bank|Werft|Brauerei|Reederei|Kontor-AG)$/.test(n)) return nomen('f', n, { gen: n });
  if (/\b(?:Werke)$/.test(n)) return nomen('pl', n);
  return nomen('n', `Unternehmen ${n}`, { gen: `Unternehmens ${n}` });
}

// ---------------------------------------------------------------- Satzbau
/** erster Buchstabe groß */
/** großer Anfangsbuchstabe nur, wenn der Text mit einem Wort beginnt (nicht „3,2 % mehr Lohn“ → „3,2 % Mehr“) */
const capAnfang = (t) => { const i = t.search(/[\p{L}\p{N}]/u); return i < 0 || /\p{N}/u.test(t.charAt(i)) || /\p{Lu}/u.test(t.charAt(i + 1)) ? t : t.slice(0, i) + t.charAt(i).toUpperCase() + t.slice(i + 1); };
export const cap = (s) => { const t = String(s ?? ''); const i = t.search(/\p{L}/u); return i < 0 ? t : t.slice(0, i) + t.charAt(i).toUpperCase() + t.slice(i + 1); };
/** erster Buchstabe klein (zum Einbetten eines Satzanfangs) – Eigennamen bleiben, wenn sie im Bestand als Name markiert sind */
export const lc1 = (s) => { const t = String(s ?? ''); return t.charAt(0).toLowerCase() + t.slice(1); };
/** Satzende entfernen (für Zitate in Anführungszeichen mit nachgestelltem „, sagte …“) */
export const ohnePunkt = (s) => String(s ?? '').trim().replace(/[.]$/, '');

const ABBR = /(?:z\.\s?B|u\.\s?a|d\.\s?h|bzw|ca|Nr|Dr|Prof|vgl|usw|etc|o\.\s?ä|Co|Mio|Mrd|Std|St|i\.\s?d\.\s?R)\.$/;
/** Abgekürzter Nachname („Anna G.“): danach geht der Satz weiter */
const INITIALE = /(?:^|[\s(„])\p{Lu}\.$/u;
/**
 * Feinschliff eines zusammengesetzten Textes: Leerzeichen, Zeichensetzung, Großschreibung am Satzanfang.
 * Absätze („\n\n“) bleiben erhalten.
 */
export function feinschliff(s) {
  return String(s ?? '').split(/\n{2,}/).map((p) => {
    let t = p.replace(/[ \t\n]+/g, ' ').trim();
    t = t.replace(/\s+([,.;:!?…])/g, '$1')                 // kein Leerzeichen vor Satzzeichen
      .replace(/([„(])\s+/g, '$1').replace(/\s+([“)])/g, '$1')
      .replace(/([,;:])(?=[^\s\d“)])/g, '$1 ')            // nach Komma ein Leerzeichen (nicht in Zahlen)
      .replace(/,{2,}/g, ',').replace(/\.{2,}(?!\.)/g, '.').replace(/([!?])\.+/g, '$1')
      .replace(/,\./g, '.').replace(/\.,/g, ',').replace(/:\./g, '.')
      .replace(/“\s*\./g, '“.').replace(/\.“\./g, '.“')
      .replace(/\s{2,}/g, ' ');
    // Großschreibung am Anfang und nach Satzende (nicht nach Abkürzungen)
    t = capAnfang(t);
    t = t.replace(/([.!?]“?\s+)(„?)(\p{Ll})/gu, (m, a, q, ch, off, all) => {
      const before = all.slice(0, off + 1);
      const vor = before.trimEnd().replace(/“$/, '');
      if (ABBR.test(vor) || INITIALE.test(vor)) return m;
      if (/\p{Lu}/u.test(all.charAt(off + m.length))) return m;   // Markennamen mit Binnenmajuskel („iPhone“) bleiben
      return `${a}${q}${ch.toUpperCase()}`;
    });
    // nach einem Doppelpunkt mit wörtlicher Rede beginnt das Zitat groß
    t = t.replace(/(:\s+„)(\p{Ll})/gu, (m, a, ch) => `${a}${ch.toUpperCase()}`);
    return t;
  }).filter(Boolean).join('\n\n');
}

/** Sätze eines Textes (für Wiederholungsschutz und Prüfwerkzeug); Abkürzungen trennen nicht */
export function saetze(s) {
  const out = [];
  for (const p of String(s ?? '').split(/\n+/)) {
    let cur = '';
    const parts = p.split(/(?<=[.!?]“?)\s+/);
    for (const x of parts) {
      cur = cur ? `${cur} ${x}` : x;
      if (ABBR.test(cur.replace(/“$/, '')) || INITIALE.test(cur.replace(/“$/, ''))) continue;
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    }
    if (cur.trim()) out.push(cur.trim());
  }
  return out;
}

/** Dativ Plural einer Nominalgruppe ohne Artikel: Wörter auf -e, -er, -el bekommen ein -n (bis zur ersten Präposition) */
export function datPlural(v) {
  const t = String(v ?? '');
  const m = t.match(/^(.*?)(\s(?:auf|aus|in|im|vom|von|mit|an|am|für)\s.*)?$/);
  const kopf = m[1].split(' ').map((w) => (/^(und|oder)$/.test(w) || !/(?:e|er|el)$/.test(w) ? w : `${w}n`)).join(' ');
  return kopf + (m[2] ?? '');
}

// ---------------------------------------------------------------- Filter für Platzhalter {wert|filter:arg}
/** Filter der Regel-Syntax: {pfad|filter:arg1:arg2|…}. Unbekannte Filter lassen den Platzhalter offen (Prüfung schlägt an). */
export const FILTERS = {
  nom: (v) => fall(v, 'nom'), gen: (v) => fall(v, 'gen'), dat: (v) => fall(v, 'dat'), akk: (v) => fall(v, 'akk'),
  kern: (v) => (v && typeof v === 'object' ? v.kern ?? '' : String(v ?? '')),
  ein: (v, c = 'nom') => (v && typeof v === 'object' ? v.ein?.[c] ?? v[c] : String(v ?? '')),
  ohne: (v, c = 'nom') => (v && typeof v === 'object' ? v.ohne?.[c] ?? v.kern : String(v ?? '')),
  /** Numerus: {gruppe|num:ist:sind} – nach v.pl oder (Zahl) nach v === 1 */
  num: (v, ein, mehr) => {
    const pl = Array.isArray(v) ? v.length !== 1 : v && typeof v === 'object' ? !!v.pl : Math.abs(Number(v)) !== 1;   // Liste vor Objekt prüfen (Listen sind auch Objekte)
    return pl ? mehr : ein;
  },
  /** Pronomen zum Nomen: er / sie / es / sie */
  pron: (v) => ({ m: 'er', f: 'sie', n: 'es', pl: 'sie' })[v?.g] ?? 'sie',
  cap, lc1, lower: (v) => String(v ?? '').toLowerCase(), upper: (v) => String(v ?? '').toUpperCase(),
  zahl: (v, d = 1) => zahl(v, Number(d)), ganz, pct: (v, d = 1) => pct(v, Number(d)), eur, signed: (v, d = 1) => signed(v, Number(d)),
  abs: (v) => Math.abs(Number(v) || 0),
  pkt: (v) => menge(v, 'Punkt', 'Punkte'), pkte: (v) => `${zahl(Math.abs(Number(v) || 0), 1)} ${Math.abs(Number(v)) === 1 ? 'Punkt' : 'Punkte'}`,
  tage: (v) => menge(v, 'Handelstag', 'Handelstagen'),
  menge: (v, ein, mehr) => menge(v, ein, mehr),
  stufe: (v, a = 1.5, b = 4) => stufe(v, Number(a), Number(b)),
  liste: (v) => liste(v), oder: (v) => liste(v, 'oder'),
  vorname, nachname, sgen: sGen, ohnepunkt: ohnePunkt,
  zitat: (v) => `„${ohnePunkt(v)}“`,
  /** Zahlen erzählen: {x|anteil} „knapp ein Fünftel“, {r|faktor:so hoch} „gut doppelt so hoch“, {x|rund:%} „rund 3 %“,
   * {n|ordnung} „dritten“ */
  anteil: (v) => anteilWort(v), faktor: (v, was) => faktorWort(v, was), rund: (v, e) => ungefaehr(v, e), ordnung,
  /** Ordnungszahl im Nominativ nach „der“: {n|ordnom} „dritte“ („Es ist der dritte Verlusttag“) */
  ordnom: (v) => ordnung(v).replace(/n$/, ''),
  /** Verb nach erzähltem Anteil: {x|anteilnum:legte:legten} – „ein Drittel legte zu“, „zwei Drittel legten zu“ */
  anteilnum: (v, ein, mehr) => (anteilPlural(v) ? mehr : ein),
  /** Menge mit ausgeschriebener Eins: {n|stueck:Wechsel:Wechseln:einem} – „einem Wechsel“, „3 Wechseln“ (statt „1 Wechsel“) */
  /** Pluralgruppe im Dativ: {kunden|datpl} – „mit Vereinen“, „bei jungen Familien“, „von Haushalten auf dem Land“ */
  datpl: (v) => datPlural(v),
  stueck: (v, ein, mehr, eins = 'ein') => (Math.abs(Number(v)) === 1 ? `${eins} ${ein}` : `${zahl(v, 1)} ${mehr}`),
};

// ---------------------------------------------------------------- Lektorat: ein Gedankenstrich je Satzteil
const BINDE = /^(?:und|aber|doch|oder|denn|sondern|jedoch)(?![\p{L}])/u;
const WFRAGE = /^(?:Wann|Wie|Was|Welche[nrs]?|Wo|Ob|Warum|Weshalb|Wer|Wieso|Inwieweit)(?![\p{L}])/u;
const AUFNAHME = /^(?:das|so|da|dann)(?![\p{L}])/u;
/**
 * Mehrere Gedankenstriche in einem Satzteil („Klimaschutz ja – aber mit Augenmaß – das ist unsere Linie“) entstehen,
 * wenn Bausteine einen Nachsatz mit Strich anhängen. Der erste Strich bleibt, jeder weitere wird ersetzt:
 * kurzer Nachsatz (bis 3 Wörter) oder Anschluss mit „und/aber …“ → Komma; nach einem w-Satz als Satzanfang mit
 * Wiederaufnahme („Wann du verkaufst – früh oder spät –, das …“) → schließender Strich mit Komma; sonst → Semikolon.
 * Wörtliche Rede („…“) ist ein eigener Satzteil; ein schließender Strich vor Komma („– 72 Punkte –, während“) zählt nicht.
 */
export function strichSchliff(text) {
  const teil = (seg) => {
    let n = 0;
    const kopf = seg.trimStart();
    return seg.replace(/\s–(?!,)\s(?=(\S[^–]*))/g, (m, rest) => {
      if (++n === 1) return m;
      const r = rest.replace(/[.!?:;].*$/s, '').trim();
      const woerter = r.split(/\s+/).filter(Boolean).length;
      if (AUFNAHME.test(r) && WFRAGE.test(kopf)) return ' –, ';
      if (woerter <= 3 || BINDE.test(r)) return ', ';
      return '; ';
    });
  };
  return String(text ?? '').split(/\n/).map((p) => {
    // Zitate herauslösen und einzeln behandeln, den Rest an Satzzeichen in Satzteile trennen
    const zit = [];
    const ohne = p.replace(/„[^“]*“/g, (z) => { zit.push(z); return `\u0000${zit.length - 1}\u0000`; });
    const glatt = ohne.split(/(?<=[.!?:;])(?=\s)/).map(teil).join('');
    return glatt.replace(/\u0000(\d+)\u0000/g, (m, i) => `„${zit[+i].slice(1, -1).split(/(?<=[.!?:;])(?=\s)/).map(teil).join('')}“`);
  }).join('\n');
}

/** neutrale Fassungen für Ämter mit Schrägstrich, wenn das Geschlecht der Figur unbekannt ist */
const AMT_NEUTRAL = { Spitzenkandidat: 'Spitzenkraft', Regierungschef: 'Regierungsspitze', Minister: 'Kabinettsmitglied', Regierungssprecher: 'Stimme der Regierung', Sprecher: 'Stimme' };
/**
 * Schrägstrich-Formen („Spitzenkandidat/in der GA“) nach dem Geschlecht der Figur auflösen: w true → „Spitzenkandidatin“,
 * false → „Spitzenkandidat“, null → neutrale Fassung („Spitzenkraft“), sonst die männliche Grundform ohne Schrägstrich.
 */
export function amtForm(text, w = null) {
  return String(text ?? '').replace(/(\p{L}+)\/-?in(?:nen)?(?![\p{L}])/gu, (m, grund) => {
    if (w === true) return `${grund}in`;
    if (w === false) return grund;
    return AMT_NEUTRAL[grund] ?? grund;
  });
}

/**
 * Minuszeichen vor Zahlen: Bindestrich („Wachstum von -1,4 %“) wird zum typografischen Minus („−1,4 %“). Nur am
 * Wortanfang, damit Aktenzeichen und Spannen („WBF-2025-843“, „3-4“) bleiben.
 */
export function minusSchliff(text) {
  return String(text ?? '').replace(/(^|[\s(„:;,/])-(?=\d)/g, '$1−');
}

/** Wörter, die nach einem Gedankenstrich klein beginnen (Artikel, Pronomen, Präpositionen, Adverbien, Bindewörter) */
const KLEIN_NACH_STRICH = new Set(('so der die das den dem des ein eine einen einem einer jede jeder jedes jeden in im ins mit bei beim für auf an am '
  + 'von vom zu zum zur du dein deine deinen deinem deiner er sie es wir ihr man wer was wie wo dann damit dort da hier nur auch noch schon '
  + 'dabei dazu also aber und oder doch denn mehr weniger ganz genau gerade jetzt heute sonst danach davon darin daran dies diese dieser '
  + 'dieses ab aus nach über unter vor ohne gegen bis seit um ob wenn weil als bisher derzeit aktuell erst zuerst kein keine keinen').split(' '));

/**
 * Höchstens ein Doppelpunkt je Satz (Zitate ausgenommen): Jeder weitere wird zum Gedankenstrich, ein folgendes
 * Funktionswort beginnt klein („Zu deinen Hebelprodukten: 2 Scheine: So viel …“ → „… 2 Scheine – so viel …“).
 * Läuft vor strichSchliff, das dann überzählige Gedankenstriche auflöst.
 */
export function doppelpunktSchliff(text) {
  const satz = (s) => {
    let n = 0;
    return s.replace(/:\s+([^\s:]+)/g, (m, w) => {
      if (++n === 1) return m;
      const klein = KLEIN_NACH_STRICH.has(w.toLowerCase()) ? w.charAt(0).toLowerCase() + w.slice(1) : w;
      return ` – ${klein}`;
    });
  };
  return String(text ?? '').split(/\n/).map((p) => {
    const zit = [];
    const ohne = p.replace(/„[^“]*“/g, (z) => { zit.push(z); return `\u0000${zit.length - 1}\u0000`; });
    const glatt = ohne.split(/(?<=[.!?])(?=\s)/).map(satz).join('');
    return glatt.replace(/\u0000(\d+)\u0000/g, (m, i) => zit[+i]);
  }).join('\n');
}
