// Offline-Textmaschine: Qualitätsprüfung jedes erzeugten Textes – dieselben Prüfungen wie für Modelltexte
// (kicheck.js kiIssue mit Sprachprüfung, kisprache.js, textcheck.js) und dazu die Fehler, die nur Vorlagen machen:
// offene Platzhalter, doppelte Wörter, leere Sätze, Längengrenzen des Zwecks.
import { kiIssue, REAL, REAL_PARTIES } from '../kicheck.js';
import { languageIssueDeep } from '../kisprache.js';
import { textSlip } from '../textcheck.js';

/** offene Platzhalter und Syntaxreste */
export const OPEN_RE = /[{}<>[\]]|\$\{|undefined|null(?![\p{L}])|NaN|\[object/u;
/** doppelte Wörter („die die“, „und und“) – Zahlen und Gedankenstriche ausgenommen */
const DOUBLE_RE = /(?<![\p{L}])(\p{L}{2,})\s+\1(?![\p{L}])/iu;
/** Grammatik-Faustregeln (Vorlagenfehler): falscher Artikel nach häufigen Präpositionen, Akkusativ als Subjekt.
 * Bewusst eng gefasst – jeder Treffer ist fast sicher ein Fehler. [Muster, Beschreibung] */
const PRAEP = (...w) => `(?:${w.map((x) => `[${x[0]}${x[0].toUpperCase()}]${x.slice(1)}`).join('|')})`;
const DAT = PRAEP('mit', 'bei', 'seit', 'aus', 'nach', 'von', 'zu', 'zum', 'gegenüber', 'samt', 'nebst');
const AKK = PRAEP('für', 'durch', 'ohne', 'gegen', 'wider');
export const GRAMMAR_RE = [
  // Dativ-Präpositionen: nie „mit die/das/des“, „bei das“ … (groß geschriebene Artikel gehören zu Namen: „von Die Ostwinde“)
  [new RegExp(`(?<![\\p{L}])${DAT}\\s+(?:die|das|des)\\s+\\p{L}`, 'u'), 'Dativ nach Präposition'],
  [new RegExp(`(?<![\\p{L}])${PRAEP('mit', 'bei', 'seit', 'aus', 'von', 'nach')}\\s+(?:einen|eines)\\s+\\p{L}`, 'u'), 'Dativ nach Präposition'],
  // Akkusativ-Präpositionen: nie „für dem/der“, „ohne dem“ … („um der Sache willen“ ausgenommen)
  [new RegExp(`(?<![\\p{L}])${AKK}\\s+(?:dem|der|des|einem|einer|eines)\\s+\\p{L}`, 'u'), 'Akkusativ nach Präposition'],
  // „den Vergleich … endet“: Akkusativ-Einzahl am Satzanfang (oder nach Doppelpunkt) vor einem Verb, das ein Subjekt braucht
  [/(?:^|[.:!?]\s+)[Dd]en\s+\p{Lu}\p{L}*(?<![ns])(?![\p{L}])(?:\s+[^\s.:;!?]+){0,5}\s+(?:endet|ist|steht|bleibt|beginnt|läuft|geht|war|wird)(?![\p{L}])/u, 'Akkusativ als Subjekt'],
];
/** doppelte Artikel („die die“, „das das“) sind nur als Relativsatz nach Komma richtig */
const DOUBLE_ART_RE = /(?<![\p{L}])(der|die|das|den|dem)\s+\1(?![\p{L}])/iu;

/** Grammatik-Treffer eines Textes (Beschreibung mit Fundstelle) oder null */
export function grammarIssue(t) {
  const s = String(t ?? '');
  for (const [re, why] of GRAMMAR_RE) { const m = s.match(re); if (m) return `${why}: „${m[0].trim()}“`; }
  const d = s.match(DOUBLE_ART_RE);
  if (d && !/,\s*$/.test(s.slice(0, d.index))) return `doppeltes Wort: „${d[0]}“`;
  return null;
}

/** Stilmarke als wörtlicher Text („@ironisch“): Stilmarken wirken nur am Anfang einer Alternative (kontext.js stilAlts),
 * innerhalb einer Auswahl im Satz (`[@ironisch …|…]`) blieben sie als Text stehen */
export const STIL_MARKE_RE = /@(?:skeptisch|begeistert|trocken|ironisch|kurz|lang)(?![\p{L}])/u;
/** wörtliche Stilmarke im Text („@ironisch“) oder null */
export function stilMarke(t) {
  const m = String(t ?? '').match(STIL_MARKE_RE);
  return m ? m[0] : null;
}

/** gleiche Satzzeichen doppelt, leere Klammern, Satzzeichen am Anfang */
const PUNCT_RE = /(?:[,;:]\s*[,;:.!?])|\(\s*\)|„\s*“|^[\s,.;:!?]/u;

/**
 * Warum ist ein erzeugter Text unbrauchbar? Grund oder null.
 * o: {lesen (Lektorat, leseIssue), min, max (Zeichen), real (Muster der echten Welt, Standard REAL + Parteien), forbid, facts, noDigits, allow}
 */
/** Wörtliche Zitate aus den Daten im Text ausblenden (für die Wortprüfung): Groß/klein egal, Satzzeichen am Ende egal */
export function zitateAus(s, zitate) {
  let t = String(s);
  // ganze Zitate zuerst, dann ihre Teilsätze: das Lektorat setzt Satzzeichen um (aus „Übernahmeangebot: …“ wird „Übernahmeangebot – …“),
  // Texte zitieren oft nur einen Satz oder eine Klammer der Meldung
  const teile = [];
  for (const z of zitate ?? []) {
    const q = String(z ?? '').replace(/[.!?\s]+$/, '').trim();
    if (q.length < 8) continue;
    teile.push(q);
    for (const x of q.split(/\s*(?:[.:;!?–—()]\s+|[()])\s*/)) { const y = x.replace(/[.,!?\s]+$/, '').trim(); if (y.length >= 12 && y !== q) teile.push(y); }
  }
  for (const q of teile) t = t.replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ' Zitat ');
  return t;
}

export function textIssue(t, o = {}) {
  const s = String(t ?? '');
  if (!s.trim()) return 'leer';
  const m = s.match(OPEN_RE);
  if (m) return `offener Platzhalter: „${m[0]}“`;
  if (o.min && s.length < o.min) return `zu kurz: ${s.length} Zeichen, mindestens ${o.min}`;
  if (o.max && s.length > o.max) return `zu lang: ${s.length} Zeichen, höchstens ${o.max}`;
  const sm = stilMarke(s);
  if (sm) return `Stilmarke im Text: „${sm}“`;
  const d = s.match(DOUBLE_RE);
  if (d && !/^(?:sehr|ganz|nein|ja|so|immer|mehr)$/i.test(d[1]) && !(/^(?:der|die|das|den|dem)$/i.test(d[1]) && /,\s*$/.test(s.slice(0, d.index)))) return `doppeltes Wort: „${d[0]}“`;
  const gi = grammarIssue(s);
  if (gi) return `Grammatik (${gi})`;
  const p = s.match(PUNCT_RE);
  if (p) return `Zeichensetzung: „${p[0]}“`;
  if (o.lesen) { const li = leseIssue(s, typeof o.lesen === 'object' ? o.lesen : {}); if (li) return `Lesefehler (${li})`; }
  // wörtlich übernommene Texte aus den Daten (o.zitat: Beschreibung eines Erfolgs, Wortlaut einer Konzernmeldung) zählen nicht
  // als verbotenes Wort des Bestands („Kaufe dein erstes Hebelprodukt“ ist eine Spielregel, keine Empfehlung)
  const sk = o.zitat?.length ? zitateAus(s, o.zitat) : s;
  const bad = kiIssue(sk, { lang: true, real: o.real ?? [...REAL, REAL_PARTIES], forbid: o.forbid ?? [], facts: o.facts ?? null, noDigits: !!o.noDigits, allow: o.allow, minDigits: o.minDigits ?? 2 });
  if (bad) return bad;
  const lang = languageIssueDeep(s);
  if (lang) return lang;
  const slip = textSlip(s);
  if (slip) return `Sprachfehler (${slip.why}): „${slip.hit}“`;
  return null;
}

// ---------------------------------------------------------------- Lesequalität (Lektorat)
// Fehler, die die Grammatik-Faustregeln oben nicht sehen, aber jede Lektorin anstreicht: Schrägstrich-Formen statt des
// Geschlechts der Figur, Mehrzahl-Wörter bei nur einem Element („Koalition aus der GA“, „die Branchen Automobil“,
// „die Parteien der Regierung (BB)“), „beide“ bei mehr als zwei Parteien, mehrere Gedankenstriche in einem Satzteil,
// zerrissene Verbklammern („verlief … ab“), doppelte Angaben („Stufe Ausschuss. Ausschuss: …“), Akkusativ als Subjekt
// im Konjunktiv der indirekten Rede („Den Haushalt stehe …“). Gebiete schalten die Prüfung mit `lesen: true` ein
// (Gebiet bzw. Zweck), dann verwirft offRender Versuche mit Treffer; die Tests der Gebiete prüfen damit ihre Beispiele.

/** Parteikürzel im Text (mit Artikel davor): „der SUW“, „dem BB“, „die PdA“ – BIP, WIBO, KI usw. ausgenommen */
const PARTEI_KURZ_RE = /(?<![\p{L}])(?:[Dd]er|[Dd]ie|[Dd]em|[Dd]en|[Dd]es)\s+([A-ZÄÖÜ][A-Za-zäöüÄÖÜ]{0,2}[A-ZÄÖÜ])(?![\p{L}-])/gu;
const KEINE_PARTEI = new Set(['BIP', 'WIBO', 'KI', 'EU', 'CO', 'IT', 'HV', 'AG', 'SE', 'PDF', 'USB', 'XP']);
/** verschiedene Parteikürzel eines Textes */
export function parteienImText(t) {
  const out = new Set();
  for (const m of String(t ?? '').matchAll(PARTEI_KURZ_RE)) if (!KEINE_PARTEI.has(m[1])) out.add(m[1]);
  return out;
}

/** Satzteile ohne wörtliche Rede (zwischen Satzzeichen . ! ? : ; und Zitaten) und die Zitate selbst */
function satzteile(s) {
  const zitate = [];
  const rest = s.replace(/„([^“]*)“/g, (m, z) => { zitate.push(z); return '„…“'; });
  return [...rest.split(/[.!?:;](?:\s|$)/), ...zitate.flatMap((z) => z.split(/[.!?:;](?:\s|$)/))];
}

/** Gedankenstriche eines Satzteils: ein schließender Strich vor Komma („– 72 Punkte –, während“) zählt nicht mit */
export const striche = (teil) => (String(teil).match(/\s–(?!,)\s/g) ?? []).length;

/** [Muster, Beschreibung] – jeder Treffer ist ein Fehler, den man beim Lesen sofort bemerkt */
export const LESE_RE = [
  [/\p{Ll}\/-?(?:in|innen)(?![\p{L}])/u, 'Schrägstrich-Form statt Geschlecht'],
  [/(?<![\p{L}])(?:[Kk]oalition|[Bb]ündnis|[Rr]egierung|[Rr]egierungskoalition)\s+aus\s+(?:der|dem|den)\s+[A-ZÄÖÜ][A-Za-zäöüÄÖÜ]{0,2}[A-ZÄÖÜ](?![\p{L}-])(?!,|\s+(?:und|sowie|oder)\s)/u, 'Koalition aus nur einer Partei'],
  [/(?<![\p{L}])(?:[Pp]arteien|[Rr]egierungsfraktionen|[Rr]egierungsparteien|[Kk]oalitionspartner|[Pp]artner)[^().;:!?]{0,30}\(\s*[A-ZÄÖÜ][A-Za-zäöüÄÖÜ]{0,2}[A-ZÄÖÜ]\s*\)/u, 'Mehrzahl bei nur einer Partei'],
  [/(?<![\p{L}])Branchen\s+\p{Lu}[\p{L}-]*(?:\s+&\s+\p{Lu}[\p{L}-]*)?(?![\p{L}-]|,|\s+(?:und|sowie|oder|&)\s)/u, 'Mehrzahl „Branchen“ bei einer Branche'],
  [/(?<![\p{L}])verl(?:ief|äuft|aufen)(?![\p{L}])[^.;:!?„“]{0,80}\sab(?=[.,;:!?]|\s–)/u, 'Verbklammer „verlief … ab“'],
  [/(?<![\p{L}])([\p{Lu}][\p{L}-]{3,})[.;]\s+\1:/u, 'doppelte Angabe'],
  [/(?:^|[.:!?]\s+)[Dd]en\s+\p{Lu}\p{L}*(?<![ns])(?![\p{L}])(?:\s+[^\s.:;!?]+){0,4}\s+(?:stehe|sei|bleibe|gehe|komme|liege|habe)(?![\p{L}])/u, 'Akkusativ als Subjekt'],
  // nur vor typischen Satzanfängen: Spielernamen wie „Katrin.Witt“ tragen selbst einen Punkt
  [/\p{Ll}{2}[.!?](?=(?:Im|In|Die|Der|Das|Den|Dem|Er|Sie|Es|Wir|Ich|Du|Mit|Bei|Auch|Am|Zum|Zur|Dann|So|Ein|Eine|Dein|Deine|Für|Von|Nach|Aus)\s)/u, 'Leerzeichen nach Satzende fehlt'],
  [/\([^()]*\([^()]*\)[^()]*\)/u, 'Klammer in der Klammer'],
  [/(?<![\p{L}])(?:bei|mit|von|nach|aus|seit)\s+(?:bisher\s+|genau\s+|rund\s+|etwa\s+)?[−+-]?\d[\d.,]*\s+(?:Zähler|Basispunkte|Handelstage|Siege|Prozentpunkte)(?![\p{L}])/u, 'Dativ fehlt nach Präposition'],
  [/(?<![\p{L}])(?:verlor|fiel|sank)(?:\s+um)?\s+[−-]\d/u, 'doppelte Verneinung (Verlust mit Minuszeichen)'],
];

/**
 * Lesefehler eines Textes (Beschreibung mit Fundstelle) oder null. o: {parteien: Zahl der Parteien aus den Daten}
 * – ohne Angabe zählt die Prüfung die Parteikürzel im Text („beide Seiten“ bei drei genannten Parteien).
 */
export function leseIssue(t, o = {}) {
  const s = String(t ?? '');
  for (const [re, why] of LESE_RE) { const m = s.match(re); if (m) return `${why}: „${m[0].trim()}“`; }
  for (const satz of s.split(/(?<=[.!?]“?)\s+|\n+/)) {
    for (const teil of satzteile(satz)) if (striche(teil) >= 2) return `mehrere Gedankenstriche in einem Satzteil: „${teil.trim().slice(0, 90)}“`;
    if ((satz.replace(/„[^“]*“/g, '„…“').match(/:\s/g) ?? []).length >= 2) return `mehrere Doppelpunkte in einem Satz: „${satz.trim().slice(0, 90)}“`;
  }
  const n = o.parteien ?? parteienImText(s).size;
  const beide = s.match(/(?<![\p{L}])[Bb]eide[nrs]?\s+(?:Seiten|Parteien|Partner|Lager|Fraktionen)(?![\p{L}])/u);
  if (beide && n > 2) return `„beide“ bei ${n} Parteien: „${beide[0]}“`;
  return null;
}

// ---------------------------------------------------------------- Lesefehler (Lektorat Gebiet A und D)
/**
 * Muster, die beim Lesen stolpern lassen, obwohl der Text formal gültig ist: Schrägstrich-Formen, Bindestrich als
 * Minus, ungebeugte Zahlwörter, schiefe Fügungen. [Muster, Beschreibung]. Bewusst eng – jeder Treffer ist ein Fehler.
 */
export const LESE_AD_RE = [
  [/\p{L}\/(?:in|innen|r|e)(?![\p{L}])/u, 'Schrägstrich-Form statt ausgeschriebener Form'],
  [/(?:^|[\s(])-\d/u, 'Bindestrich als Minuszeichen'],
  [/[+−±]0(?:,0+)? Mio\./u, 'Betrag ±0 Mio. – Null ohne Vorzeichen oder echter Betrag'],
  [/(?<![\d.,−+±])1 \p{Lu}\p{L}*(?:ungen|ägen|ünden|ojekte|ukte|lern|ünde|ichten)(?![\p{L}])/u, 'Eins mit Mehrzahl'],
  [/(?<![\p{L}])(?:sind|stehen|liegen|bleiben|waren|gibt es) 1 \p{Lu}/u, 'Mehrzahl-Verb vor einer Eins'],
  [/(?<![\d.,−+±])1 \p{Lu}\p{L}* (?:sind|waren|haben|stehen|liegen)(?![\p{L}])/u, 'Eins mit Mehrzahl-Verb'],
  [/(?<![\d.,−+±])0 (?:Fehlerarten|Fehlschläge|Fehlschlägen|Warnungen|Gründe|Projekte|Produkte)(?![\p{L}])/u, 'Null als Ziffer statt „keine“'],
  [/(?<![\p{L}])(?:mit|von|bei|aus|neben|unter|dank) (?:[2-9]|\d{2,}|zwei|drei|vier|fünf|vielen|allen) \p{Lu}\p{L}*(?:er|el)(?![\p{L}])/u, 'Dativ Mehrzahl ohne -n'],
  [/(?<![\p{L}])(?:mit|von|bei|aus|neben|unter|dank) (?:[2-9]|\d{2,}|zwei|drei|vier|fünf|vielen|allen) \p{Lu}\p{L}*e(?![\p{L}])/u, 'Dativ Mehrzahl ohne -n'],
  [/(?<![\p{L}])(?:mit|von|bei) (?:Vereine|Haushalte|Betriebe|Landwirte|Großkunde)(?![\p{L}])/u, 'Dativ Mehrzahl ohne -n'],
  [/(?<![\p{L}])[Zz]u (?:der|dem) \p{Lu}/u, '„zu der/zu dem“ statt „zur/zum“'],
  [/(?<![\p{L}])(?:betrug|beträgt|erreichte|erreicht) (?:rund |knapp )?bei(?![\p{L}])/u, 'schiefe Fügung „betrug bei“'],
  [/(?<![\p{L}])(?:kostet|kostete|belastet)(?![\p{L}])[^.;:!?]{0,60}(?<![\p{L}])zu Buche(?![\p{L}])/u, 'schiefe Fügung „kostet … zu Buche“'],
  [/(?<![\p{L}])lag(?![\p{L}])[^.;:,!?]{0,50}\saus[.;,!?]/u, 'schiefe Fügung „lag … aus“'],
];

/** Wortfolge, die im selben Text zweimal vorkommt (ab n Wörtern, ohne Zahlen) – Bausteine, die sich doppeln */
export function wortfolgeDoppelt(t, n = 6) {
  const w = String(t ?? '').toLowerCase().split(/[^\p{L}\d,.%€−+]+/u).map((x) => x.replace(/[,.]+$/, '')).filter(Boolean);
  const seen = new Set();
  for (let i = 0; i + n <= w.length; i++) {
    const k = w.slice(i, i + n);
    if (k.some((x) => /\d/.test(x))) continue;
    const key = k.join(' ');
    if (seen.has(key)) return key;
    seen.add(key);
  }
  return null;
}

/** zwei Gedankenstriche im selben Satzteil (zwischen Satzende bzw. Semikolon) – außer als Einschub „– … –“ mit Komma danach */
export function strichDoppelt(t) {
  for (const teil of String(t ?? '').split(/(?<=[.!?:;])\s+|\n+/u)) {
    // Einschub „und – auf Wunsch von X – über …“ ist richtig: das Paar zählt nicht
    const n = (teil.replace(/(?:(?<![\p{L}])(?:und|oder)|,) – [^–;]{1,80} – /gu, ' ').match(/ – /g) ?? []).length;
    if (n >= 2) return teil.trim();
  }
  return null;
}

/** Lesefehler eines Textes (Beschreibung mit Fundstelle) oder null */
export function lesefehler(t) {
  const s = String(t ?? '');
  for (const [re, why] of LESE_AD_RE) { const m = s.match(re); if (m) return `${why}: „${m[0].trim()}“`; }
  const w = wortfolgeDoppelt(s);
  if (w) return `Wortfolge doppelt: „${w}“`;
  const d = strichDoppelt(s);
  if (d) return `zwei Gedankenstriche in einem Satz: „${d.slice(0, 120)}“`;
  return null;
}
