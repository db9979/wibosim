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
/** Fall einer Wendung lesen: Objekt aus nomen() oder ein Text (der dann unverändert bleibt) */
export function fall(x, c) {
  if (x && typeof x === 'object') return x[c] ?? x.nom ?? x.kern ?? '';
  return String(x ?? '');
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
export const cap = (s) => { const t = String(s ?? ''); const i = t.search(/\p{L}/u); return i < 0 ? t : t.slice(0, i) + t.charAt(i).toUpperCase() + t.slice(i + 1); };
/** erster Buchstabe klein (zum Einbetten eines Satzanfangs) – Eigennamen bleiben, wenn sie im Bestand als Name markiert sind */
export const lc1 = (s) => { const t = String(s ?? ''); return t.charAt(0).toLowerCase() + t.slice(1); };
/** Satzende entfernen (für Zitate in Anführungszeichen mit nachgestelltem „, sagte …“) */
export const ohnePunkt = (s) => String(s ?? '').trim().replace(/[.]$/, '');

const ABBR = /(?:z\.\s?B|u\.\s?a|d\.\s?h|bzw|ca|Nr|Dr|Prof|vgl|usw|etc|o\.\s?ä|Co|Mio|Mrd|Std|St|i\.\s?d\.\s?R)\.$/;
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
    t = cap(t);
    t = t.replace(/([.!?]“?\s+)(„?)(\p{Ll})/gu, (m, a, q, ch, off, all) => {
      const before = all.slice(0, off + 1);
      if (ABBR.test(before.trimEnd().replace(/“$/, ''))) return m;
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
      if (ABBR.test(cur.replace(/“$/, ''))) continue;
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    }
    if (cur.trim()) out.push(cur.trim());
  }
  return out;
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
    const pl = v && typeof v === 'object' ? !!v.pl : Array.isArray(v) ? v.length !== 1 : Math.abs(Number(v)) !== 1;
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
};
