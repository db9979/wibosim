// Auswertung von Nachrichten: was bedeutet eine Meldung für die Märkte der Spielwelt?
//
// Stufe 1 (immer): Regelwerk mit echter Wortzerlegung statt Teilwort-Suche,
//   – Komposita („Stahlwerke“, „Strafzölle“) über Wortanfang/-ende,
//   – Verneinung („keine Rezession“), Verstärker („deutlich“) und Abschwächer („leicht“),
//   – Themen mit Richtung: „Ölpreis steigt“, „Arbeitslosigkeit sinkt“, „EZB senkt Zinsen“,
//   – Überschrift zählt voll, Anrisstext halb.
// Stufe 2 (optional): ein Sprachmodell über einen OpenAI-kompatiblen Endpunkt (z. B. Ollama, LM Studio, vLLM).
//   Seine Antwort wird streng geprüft; bei Fehlern, Zeitüberschreitung oder Unsinn gilt das Regelwerk.
//
// Ergebnis (beide Stufen gleich):
//   { sentiment −1…1, sectors[], topics {oil, gas, rates, inflation, usd, gold, risk, tariffs, labor, growth, crypto, supply} je −1…1,
//     strength 0…1, relevant, reasons[] (kurze deutsche Begründungen), by 'regeln'|'llm' }
// Themen-Vorzeichen: + = „mehr davon“ (Ölpreis höher, Gaspreis höher, Zinsen höher, mehr Risiko, mehr Zölle, bessere Beschäftigung, mehr Wachstum,
// mehr Störungen der Lieferketten).

import { SECTORS } from './world.js';
import { readJsonCapped } from './llmmodels.js';
import { offRender } from './offtext/index.js';

export const TOPICS = {
  oil: 'Ölpreis', gas: 'Gaspreis', rates: 'Zinsen', inflation: 'Inflation', usd: 'Dollar', gold: 'Goldpreis',
  risk: 'Krisenrisiko', tariffs: 'Zölle/Handelsstreit', labor: 'Arbeitsmarkt', growth: 'Konjunktur', crypto: 'Krypto',
  supply: 'Lieferketten',
};
// Wirkung eines steigenden Themas auf die allgemeine Börsenstimmung
const TOPIC_POLARITY = { oil: -0.5, gas: -0.4, rates: -0.5, inflation: -0.6, usd: 0, gold: 0, risk: -1, tariffs: -0.8, labor: 1, growth: 1, crypto: 0, supply: -0.7 };

// ------------------------------------------------------------ Wortzerlegung
const UMLAUT = /[^a-z0-9äöüß%]+/g;
// Satzzeichen, die einen Satzteil beenden („Ölpreis steigt: …“, „Dax bricht ein – …“); Komma/Punkt nur ohne Ziffer danach („0,25“)
const CLAUSE = /[:;!?–—]|\s-\s|[,.](?!\d)/;
/**
 * Wörter in Kleinbuchstaben. Bindestriche verbinden („E-Auto“ → „eauto“, „US-Zölle“ → „uszölle“); mit { split: true }
 * werden sie getrennt („Commerzbank-Aktie“ → „commerzbank“, „aktie“ – für die Branchen). Das Ergebnis trägt (nicht
 * aufzählbar) `ends`: die Positionen, an denen ein Satzteil endet – für getrennte Verbzusätze wie „zieht … an“.
 */
export function tokenize(text, { split = false } = {}) {
  const toks = [], ends = new Set();
  for (const part of String(text ?? '').toLowerCase().replace(/[„“”"'’‘»«]/g, ' ').split(CLAUSE)) {
    const w = (split ? part.replace(/-/g, ' ') : part.replace(/(\w)-(\w)/g, '$1$2')).split(UMLAUT).filter(Boolean);
    if (!w.length) continue;
    toks.push(...w);
    ends.add(toks.length - 1);
  }
  Object.defineProperty(toks, 'ends', { value: ends });
  return toks;
}

// Wörter, die zwar mit einem Muster beginnen oder enden, aber etwas anderes bedeuten („Autorin“, „Messerangriff“, „Netzwerk“)
const FALSE_FRIENDS = ['autor', 'automat', 'autorit', 'autobahn', 'messerangriff', 'messerattacke', 'tarifkonflikt', 'interessenkonflikt', 'ausrüstung',
  'datenbank', 'ersatzbank', 'sitzbank', 'werkbank', 'parkbank', 'anklagebank', 'feuerwerk', 'netzwerk', 'handwerk', 'regelwerk',
  'kunstwerk', 'meisterwerk', 'lebenswerk', 'hilfswerk', 'bauwerk', 'uhrwerk', 'bollwerk', 'flüchtlingsstr', 'besucherstr', 'touristenstr',
  'golfstrom', 'atomwaff', 'handelskrieg', 'biontech',
  // Regionen: der Maschinenbauer Trumpf ist kein Trump
  'trumpf',
  // Weltgeschehen: Zollstock ist kein Zoll, Kupferstich kein Rohstoff, Weizenbier keine Ernte, Kartoffelchips keine Halbleiter
  'zollstock', 'kupferstich', 'weizenbier', 'kartoffelchip', 'hafenrundfahrt', 'hafenfest', 'hafengeburtstag',
  // Speiseöle sind kein Rohöl („Olivenölpreise steigen“: Lebensmittel, nicht Ölpreis)
  'olivenöl', 'speiseöl', 'sonnenblumenöl', 'rapsöl', 'palmöl'];
const falseFriend = (t) => FALSE_FRIENDS.some((f) => t.startsWith(f));
// Verbzusätze, die im Satz getrennt am Ende stehen: „Verbraucherpreise ziehen wieder an“, „Dax bricht nach Zollankündigung ein“
const PARTICLES = new Set(['an', 'zu', 'ein', 'ab', 'nach', 'zurück', 'auf', 'aus']);

/**
 * Muster: „wort“ = genau dieses Wort · „wort*“ = Wortanfang · „*wort“ = Wortende (Kompositum) ·
 * „*wort*“ = irgendwo im Wort (nur für lange, eindeutige Stämme) · „a b“ = Wortfolge · „?“ = ein beliebiges Wort.
 * Endet eine Wortfolge auf einen Verbzusatz („zieht an“), dürfen bis zu fünf Wörter dazwischen stehen, sofern der
 * Zusatz den Satzteil beendet („zieht kräftig an“, „setzen neue Zölle für 90 Tage aus“). test() liefert die Länge des Treffers (0 = kein Treffer).
 */
function compile(pattern) {
  const words = pattern.split(' ');
  const parts = words.map((p) => {
    if (p === '?') return () => true;
    const pre = p.startsWith('*'), post = p.endsWith('*');
    const w = p.replace(/^\*|\*$/g, '');
    if (pre && post) return (t) => t.includes(w) && !falseFriend(t);
    if (post) return (t) => t.startsWith(w) && !falseFriend(t);
    if (pre) return (t) => t.endsWith(w) && !falseFriend(t);
    return (t) => t === w;
  });
  const n = parts.length;
  const sep = n > 1 && PARTICLES.has(words[n - 1]);
  const test = (toks, i) => {
    for (let k = 0; k < n - 1; k++) if (toks[i + k] === undefined || !parts[k](toks[i + k])) return 0;
    const last = i + n - 1;
    if (toks[last] !== undefined && parts[n - 1](toks[last])) return n;
    if (!sep) return 0;
    for (let j = last + 1; j <= last + 5 && j < toks.length; j++) {
      if (toks.ends?.has(j - 1)) return 0;                       // nicht über das Satzteilende hinweg
      if (parts[n - 1](toks[j])) return toks.ends?.has(j) ? j - i + 1 : 0;
    }
    return 0;
  };
  return { pattern, len: n, test };
}
const lex = (obj) => Object.entries(obj).map(([p, v]) => ({ ...compile(p), v }));

// ------------------------------------------------------------ Wortlisten
// Stimmung (Gewicht): nur Wörter, die für sich genommen gut oder schlecht sind – Richtungswörter wie „steigt“ zählen erst mit Thema
const MOOD = lex({
  'aufschwung*': 1.5, 'erholung*': 1, '*erholung': 1, 'erholt*': 1, 'rally*': 0.8, '*rally': 0.8, 'aufwind': 0.8, 'greifen zu': 0.6, 'greift zu': 0.6, 'erfolg': 0.8, 'erfolgreich': 0.6, 'boom*': 1.2, 'rekordumsatz*': 1, 'rekordgewinn*': 1, 'rekordergebnis*': 1, 'rekordauftrag*': 1, 'rekordabsatz*': 1, 'durchbruch*': 1.2,
  'einigung*': 0.8, 'geeinigt': 0.8, 'einigen sich': 0.8, 'einigt sich': 0.8, 'entlastung*': 0.8, 'entlastet': 0.6, 'förderprogramm*': 0.6, 'investitionsoffensive': 1,
  'optimis*': 1, 'zuversicht*': 1, 'übertrifft': 1, 'übertroffen': 1, 'übertreffen': 1, 'gewinnsprung': 1.2, 'rückenwind': 0.8,
  'genehmig*': 0.5, 'zulassung': 0.5, 'investiert': 0.4, 'investieren': 0.4, 'investition*': 0.4, 'milliardeninvestition*': 0.8, 'milliardenauftrag*': 1.2, 'großauftrag*': 1, 'auftragsplus': 1, 'kaufprämie': 0.5,
  'wachstum': 0.8, 'wächst': 0.6, 'aufwärts*': 0.8, 'stabilisier*': 0.5, 'bessert*': 0.6, 'verbessert*': 0.6,
  'krise*': -1.2, '*krise': -1.2, 'rezession*': -1.5, 'einbruch*': -1.2, 'eingebrochen': -1.2, 'brechen ein': -1.2, 'bricht ein': -1.2,
  'insolvenz*': -1.5, 'pleite*': -1.5, 'streik*': -0.8, '*streik': -0.8, 'warnt': -0.6, 'warnung*': -0.6, 'gewinnwarnung*': -1.5,
  'stellenabbau': -1.2, 'entlassung*': -1, 'sanktion*': -0.8, 'angst': -0.8, '*angst': -0.8, 'belastet': -0.6, 'belasten': -0.6, 'unter druck': -0.8, 'ängste': -0.8, 'sorge': -0.6, 'sorgen um': -0.6, 'sorgen vor': -0.6,
  'besorgnis*': -0.6, 'schwäche*': -0.8, 'schwach*': -0.6, 'schwächelt': -0.8, 'flaute': -0.8, 'abschwung': -1.2, 'verlust*': -0.8, 'milliardenverlust*': -1.2,
  'enttäusch*': -1, 'pessimis*': -1, 'verunsicher*': -0.8, 'unsicherheit*': -0.6, 'skandal*': -0.8, 'betrug*': -0.8,
  'razzia': -0.6, 'rückruf*': -0.8, 'ruft zurück': -0.8, 'rufen zurück': -0.8, 'schleppend': -0.6, 'engpass*': -0.8, '*engpass': -0.8, 'lieferprobleme': -0.8, 'kurzarbeit': -0.8,
  'abwärts*': -0.8, 'crash*': -1.5, 'ausverkauf': -1, 'turbulenz*': -0.8, 'beben': -0.6, 'gescheitert': -0.8, 'scheitert': -0.8,
  'cyberangriff*': -1, 'hackerangriff*': -1, 'verfehlt': -1, 'verfehlen': -1, 'verfehlte': -1, 'hinter den erwartungen': -0.8,
  'jobabbau': -1.2, 'personalabbau': -1.2, 'arbeitsplatzabbau': -1.2, 'stellenstreichung*': -1.2, 'streicht stellen': -1.2, 'streicht ? stellen': -1.2,
  'streichen stellen': -1.2, 'streichen ? stellen': -1.2, 'werksschließung*': -1, 'standortschließung*': -1, 'schließt ? werke': -1, 'schließt ? werk': -1,
  'milliardenschäden': -0.8, 'milliardenschaden': -0.8, 'verwüstet': -0.6, 'katastrophe*': -0.8, '*katastrophe': -0.8,
  // ab Version 0.26 (Gebiet A, Prüfsatz offtext/corpus/a-presse/schlagzeilen.js): Rekordmeldungen, Ausbau, Beruhigung, Kampf mit …
  'exportrekord*': 1, 'umsatzrekord*': 1, 'absatzrekord*': 1, 'gewinnrekord*': 1, 'auftragsrekord*': 1, 'rekordumschlag*': 0.8, 'rekordquartal*': 1,
  'baut aus': 0.6, 'bauen aus': 0.6, 'beflügel*': 0.8, 'beruhigt': 0.6, 'beruhigen': 0.6, 'beruhigung*': 0.6, 'entwarnung': 0.8,
  'kämpft mit': -0.7, 'kämpfen mit': -0.7, '*flaute': -0.8, 'durststrecke': -0.6, 'verlustzone': -1, 'tiefrote zahlen': -1, 'rote zahlen': -0.8,
});

// Richtungswörter (für Themen und Kennzahlen)
const UP = lex({
  'steigt': 1, 'steigen': 1, 'stieg': 1, 'stiegen': 1, 'gestiegen': 1, 'anstieg*': 1, '*anstieg': 1, 'steigend*': 1, 'steigerung*': 1,
  'legt zu': 1, 'legen zu': 1, 'zugelegt': 1, 'klettert': 1, 'klettern': 1, 'springt': 1.3, 'springen': 1.3, 'sprung': 1.3, 'sprunghaft': 1.3,
  'höher': 0.8, 'höchststand': 1.2, 'jahreshoch': 1.2, 'rekordhoch': 1.2, 'mehrjahreshoch': 1.2, 'erhöht': 1, 'erhöhen': 1, 'erhöhung*': 1,
  'hebt': 1, 'anheben': 1, 'anhebung*': 1, 'angehoben': 1, 'verteuer*': 1, 'teurer': 1, 'zieht an': 1, 'ziehen an': 1, 'plus': 0.8,
  'wächst': 1, 'wachsen': 1, 'gewachsen': 1, 'zunahme': 1, 'nimmt zu': 1, 'nehmen zu': 1, 'aufwärts': 1, 'kräftiger': 0.6, 'stärker': 0.6,
  'gewinnt': 0.8, 'gewinnen': 0.8, 'aufwertung*': 1, 'wertet auf': 1, 'werten auf': 1, 'aufgewertet': 1, 'festigt sich': 0.6, 'festigen sich': 0.6, 'höhenflug': 1,
  'gefüllt': 0.6, 'randvoll': 1, 'aufgefüllt': 0.8, 'füllen sich': 0.8, 'füllt sich': 0.8,
  'verschärf*': 1, 'droht': 0.6, 'drohen': 0.6, 'ausgeweitet': 0.8, 'hellt sich auf': 0.8, 'hellen sich auf': 0.8, 'aufgehellt': 0.8,
  'höhere': 0.8, 'höheren': 0.8, 'strafft': 1, 'straffen': 1, 'straffung': 1, 'beschleunigt sich': 0.8, 'beschleunigen sich': 0.8, 'treibt': 0.8, 'treiben': 0.8,
  'gestört': 1, 'unterbrochen': 1, 'blockiert': 1, 'lahmgelegt': 1, 'legt lahm': 1, 'legt ? lahm': 1, 'legen ? lahm': 1, 'stützt': 0.6, 'stützen': 0.6,
  'starker': 0.6, 'starke': 0.6, 'teuer': 0.8, 'weitet aus': 1, 'weiten aus': 1, 'weitet ? aus': 1, 'weiten ? aus': 1,
  'hoch': 0.6, 'bleibt hoch': 0.8, 'bleiben hoch': 0.8, 'nach oben': 0.8, 'schafft': 0.6, 'schaffen': 0.6,
});
const DOWN = lex({
  'sinkt': 1, 'sinken': 1, 'sank': 1, 'sanken': 1, 'gesunken': 1, 'fällt': 1, 'fallen': 1, 'gefallen': 1, 'fiel': 1, 'fielen': 1,
  'abwertung*': 1, 'wertet ab': 1, 'werten ab': 1, 'abgewertet': 1, 'schwächelt': 0.8, 'schwächeln': 0.8, 'talfahrt': 1,
  'rückgang': 1, '*rückgang': 1, 'rückläufig': 1, 'senkt': 1, 'senken': 1, 'gesenkt': 1, 'senkung*': 1, 'minus': 0.8,
  'bricht ein': 1.3, 'brechen ein': 1.3, 'eingebrochen': 1.3, 'einbruch': 1.3, 'verbillig*': 1, 'billiger': 1, 'günstiger': 0.8,
  'schrumpft': 1, 'schrumpfen': 1, 'geschrumpft': 1, 'gibt nach': 0.8, 'geben nach': 0.8, 'schwächt sich ab': 0.8, 'schwächen sich ab': 0.8, 'abgeschwächt': 0.8, 'flaut ab': 0.8, 'flauen ab': 0.8, 'abgeflaut': 0.8, 'nachgegeben': 0.8, 'tiefststand': 1.2,
  'jahrestief': 1.2, 'mehrjahrestief': 1.2, 'abschwächung': 0.8, 'schwächer': 0.8, 'verliert': 1, 'verlieren': 1, 'verloren': 1,
  'leeren sich': 1, 'leert sich': 1, 'geleert': 0.8, 'leer': 0.8, 'halbleer': 0.6,
  'kürzt': 1, 'kürzen': 1, 'gekürzt': 1, 'kürzung*': 1, 'drosselt': 1, 'drosseln': 1, 'gedrosselt': 1, 'abnahme': 1, 'nimmt ab': 1,
  'entspannt': 0.8, 'entspannung': 0.8, 'lockert': 0.8, 'lockerung*': 0.8, 'niedriger': 0.8, 'abwärts': 1, 'stagniert': 0.4,
  'unter druck': 0.8, 'geht zurück': 1, 'gehen zurück': 1, 'ging zurück': 1, 'gingen zurück': 1, 'zurückgegangen': 1, 'trübt sich ein': 0.8, 'trüben sich ein': 0.8, 'eingetrübt': 0.8,
  'niedrigere': 0.8, 'niedrigeren': 0.8, 'entspannt sich': 1, 'entspannen sich': 1, 'lockern': 0.8, 'gelockert': 0.8, 'drückt': 0.8, 'drücken': 0.8,
  'lässt nach': 0.8, 'lassen nach': 0.8, 'löst sich auf': 1, 'lösen sich auf': 1, 'setzt aus': 1, 'setzen aus': 1, 'ausgesetzt': 1,
  'aufgehoben': 1, 'aufheben': 1, 'hebt auf': 1, 'heben auf': 1, 'schwacher': 0.6, 'schwache': 0.6,
  'steigen kaum': 0.6, 'steigt kaum': 0.6, 'steigen langsamer': 1, 'steigt langsamer': 1, 'tiefstand': 1, 'tiefpunkt': 1, 'rekordtief': 1.2,
  'kühlt ab': 0.8, 'kühlen ab': 0.8, 'abgekühlt': 0.8, 'abkühlung': 0.8, 'wieder frei': 1, 'wieder offen': 1, 'wieder passierbar': 1, 'nach unten': 0.8, 'billig': 0.8, 'langsamer': 0.8, 'wächst so langsam': 1, 'wachsen so langsam': 1, 'wächst langsamer': 1, 'wachsen langsamer': 1,
  // Wachstum, das schwächer ausfällt als gedacht: „Chinas Wirtschaft wächst schwächer“, „… wächst weniger als erwartet“
  'wächst schwächer': 1, 'wachsen schwächer': 1, 'wuchs schwächer': 1, 'wächst weniger': 1, 'wachsen weniger': 1, 'wuchs weniger': 1, 'wächst kaum': 0.8, 'wachsen kaum': 0.8,
  'steigt weniger': 1, 'steigen weniger': 1, 'legt weniger zu': 1, 'legen weniger zu': 1,
  'schwächer als erwartet': 1, 'weniger als erwartet': 1, 'langsamer als erwartet': 1, 'geringer als erwartet': 1, 'niedriger als erwartet': 1,
});

// Weltgeschehen – stehen vor den allgemeinen Mustern, damit das genauere zuerst greift („Exportkontrolle“ ist kein Export,
// „Cyberangriff“ kein Krieg, „Zollpause“ keine Zollerhöhung, „Ölförderung“ wirkt über das Angebot)
const WORLD_TOPICS = {
  // Notenbanken: Richtung aus der Umgebung („Fed strafft“, „Bank of Japan hebt Zinsen an“); US-Zinsen stärken den Dollar
  'usnotenbank*': { t: 'rates', w: 0.5, foreign: true }, 'federal reserve': { t: 'rates', w: 0.5, foreign: true },
  '*notenbank': { t: 'rates', w: 0.5 }, 'nationalbank': { t: 'rates', w: 0.5 }, 'bank of japan': { t: 'rates', w: 0.4 }, 'bank of england': { t: 'rates', w: 0.4 },
  'geldpolitik': { t: 'rates', w: 0.6 }, 'zinsentscheid*': { t: 'rates', w: 0.4 },
  // Handel: Zollpause, Exportkontrollen, Sanktionen
  'zollpause': { t: 'tariffs', dir: -1 }, 'zollaufschub': { t: 'tariffs', dir: -1 }, 'zollfrieden': { t: 'tariffs', dir: -1 },
  'exportkontroll*': { t: 'tariffs', dir: 1, w: 0.8 }, 'exportbeschränkung*': { t: 'tariffs', dir: 1, w: 0.8 }, 'exportverbot*': { t: 'tariffs', dir: 1, w: 0.8 },
  'ausfuhrverbot*': { t: 'tariffs', dir: 1, w: 0.8 }, 'importverbot*': { t: 'tariffs', dir: 1, w: 0.6 }, 'einfuhrverbot*': { t: 'tariffs', dir: 1, w: 0.6 },
  'handelsbeschränkung*': { t: 'tariffs', dir: 1, w: 0.8 }, 'handelsbarriere*': { t: 'tariffs', dir: 1, w: 0.8 }, 'handelskonflikt*': { t: 'tariffs', dir: 1 },
  'sanktionen': { t: 'tariffs', dir: 1, w: 0.5 }, 'sanktionspaket*': { t: 'tariffs', dir: 1, w: 0.5 },
  // Öl: Förderung wirkt über das Angebot
  'ölförderung*': { t: 'oil', supply: true }, 'förderquote*': { t: 'oil', supply: true }, 'förderausweitung*': { t: 'oil', dir: -1 },
  'ölembargo*': { t: 'oil', dir: 1, w: 1 }, 'hormus': { t: 'oil', dir: 1, w: 0.6 },
  // Lieferketten, Häfen, Seewege (+ = mehr Störung)
  'lieferkette*': { t: 'supply' }, '*lieferkette': { t: 'supply' }, '*lieferketten': { t: 'supply' },
  'lieferengp*': { t: 'supply', dir: 1 }, 'lieferprobleme': { t: 'supply', dir: 1 }, 'lieferschwierigkeit*': { t: 'supply', dir: 1 },
  'chipengpass*': { t: 'supply', dir: 1, w: 0.8 }, 'halbleiterengpass*': { t: 'supply', dir: 1, w: 0.8 }, 'halbleitermangel': { t: 'supply', dir: 1, w: 0.8 },
  'containerstau*': { t: 'supply', dir: 1 }, 'materialmangel': { t: 'supply', dir: 1 }, 'chipmangel': { t: 'supply', dir: 1 }, 'teilemangel': { t: 'supply', dir: 1 },
  '*frachtrate*': { t: 'supply' }, 'frachtrate*': { t: 'supply' }, 'frachtkosten': { t: 'supply', w: 0.7 }, 'frachtpreis*': { t: 'supply', w: 0.7 },
  'suezkanal': { t: 'supply', dir: 1, w: 0.6 }, 'panamakanal': { t: 'supply', dir: 1, w: 0.6 }, 'roten meer': { t: 'supply', dir: 1, w: 0.6 }, 'rotes meer': { t: 'supply', dir: 1, w: 0.6 },
  'seeweg*': { t: 'supply', w: 0.6 }, 'schifffahrtsroute*': { t: 'supply', w: 0.6 }, 'hafenstreik*': { t: 'supply', dir: 1, w: 0.8 }, 'hafenblockade*': { t: 'supply', dir: 1 },
  // Cyberangriffe (vor „*angriff“: kein Krieg, aber ein Risiko)
  'cyberangriff*': { t: 'risk', dir: 1, w: 0.35 }, 'hackerangriff*': { t: 'risk', dir: 1, w: 0.35 }, 'cyberattacke*': { t: 'risk', dir: 1, w: 0.35 },
  'ransomware*': { t: 'risk', dir: 1, w: 0.3 },
  // Krieg und Frieden, Politik
  'truppenaufmarsch': { t: 'risk', dir: 1 }, 'mobilmachung': { t: 'risk', dir: 1 }, 'militäroffensive': { t: 'risk', dir: 1 }, 'bodenoffensive': { t: 'risk', dir: 1 },
  'kampfhandlungen': { t: 'risk', dir: 1 }, 'kämpfe': { t: 'risk', dir: 1, w: 0.6 }, 'gefechte': { t: 'risk', dir: 1, w: 0.6 }, '*angriffe': { t: 'risk', dir: 1, w: 0.7 },
  'putsch*': { t: 'risk', dir: 1, w: 0.8 }, 'staatspleite*': { t: 'risk', dir: 1 }, 'shutdown': { t: 'risk', dir: 1, w: 0.4 },
  'präsidentschaftswahl*': { t: 'risk', dir: 1, w: 0.35 }, 'parlamentswahl*': { t: 'risk', dir: 1, w: 0.3 }, 'stichwahl': { t: 'risk', dir: 1, w: 0.3 },
  'regierungskrise*': { t: 'risk', dir: 1, w: 0.6 }, 'koalitionsbruch': { t: 'risk', dir: 1, w: 0.6 }, 'koalition zerbricht': { t: 'risk', dir: 1, w: 0.6 },
  // Pandemie
  'pandemie': { t: 'risk', dir: 1, w: 0.7 }, 'epidemie': { t: 'risk', dir: 1, w: 0.5 }, 'gesundheitsnotstand': { t: 'risk', dir: 1 },
  'virusvariante*': { t: 'risk', dir: 1, w: 0.6 }, 'vogelgrippe': { t: 'risk', dir: 1, w: 0.3 },
  'lockdown*': { t: 'growth', dir: -1, w: 0.8 }, 'ausgangssperre*': { t: 'growth', dir: -1, w: 0.5 },
  // Konjunktur der großen Länder, Arbeitsmarkt
  'weltwirtschaft': { t: 'growth' }, 'uswirtschaft': { t: 'growth' }, 'konjunkturpaket*': { t: 'growth', dir: 1 }, 'konjunkturprogramm*': { t: 'growth', dir: 1 },
  'arbeitsmarkt*': { t: 'labor' }, '*arbeitsmarkt': { t: 'labor' }, 'jobbericht*': { t: 'labor' }, 'arbeitsmarktbericht*': { t: 'labor' },
  'stellenzuwachs': { t: 'labor', dir: 1 }, 'jobwachstum': { t: 'labor', dir: 1 },
  'neue stellen': { t: 'labor', dir: 1, w: 0.8 }, 'neue jobs': { t: 'labor', dir: 1, w: 0.8 }, 'mehr stellen': { t: 'labor', dir: 1, w: 0.8 }, 'mehr jobs': { t: 'labor', dir: 1, w: 0.8 },
  'spannungen': { t: 'risk', w: 0.7 }, 'entlastungspaket*': { t: 'growth', dir: 1, w: 0.5 },
  // Unwetter und Naturkatastrophen dämpfen die Wirtschaft (Versicherer siehe Branchen)
  'unwetter*': { t: 'growth', dir: -1, w: 0.3 }, 'hurrikan*': { t: 'growth', dir: -1, w: 0.4 }, 'wirbelsturm*': { t: 'growth', dir: -1, w: 0.4 },
  'taifun*': { t: 'growth', dir: -1, w: 0.4 }, 'hochwasser*': { t: 'growth', dir: -1, w: 0.4 }, 'überschwemmung*': { t: 'growth', dir: -1, w: 0.4 },
  'flutkatastrophe*': { t: 'growth', dir: -1, w: 0.4 }, 'sturmflut*': { t: 'growth', dir: -1, w: 0.3 }, 'erdbeben*': { t: 'growth', dir: -1, w: 0.4 },
  // Rohstoffe und Ernte (über die Inflation)
  'kupferpreis*': { t: 'inflation', w: 0.3 }, 'kupfer': { t: 'inflation', w: 0.25 }, 'metallpreis*': { t: 'inflation', w: 0.3 }, 'rohstoffpreis*': { t: 'inflation', w: 0.5 },
  'weizenpreis*': { t: 'inflation', w: 0.5 }, 'weizen': { t: 'inflation', w: 0.3 }, 'getreidepreis*': { t: 'inflation', w: 0.5 }, 'agrarpreis*': { t: 'inflation', w: 0.4 },
  'lebensmittelpreis*': { t: 'inflation', w: 0.6 }, 'nahrungsmittelpreis*': { t: 'inflation', w: 0.6 },
  'missernte*': { t: 'inflation', dir: 1, w: 0.6 }, 'ernteausfall*': { t: 'inflation', dir: 1, w: 0.6 }, 'ernteausfälle': { t: 'inflation', dir: 1, w: 0.6 },
  'dürre': { t: 'inflation', dir: 1, w: 0.4 }, 'dürreperiode': { t: 'inflation', dir: 1, w: 0.4 }, 'rekordernte*': { t: 'inflation', dir: -1, w: 0.5 },
};

// Themen: Muster → Thema; mit eigenem Vorzeichen (dir), sonst Richtung aus der Umgebung
const TOPIC_WORDS = lex({
  ...WORLD_TOPICS,
  'ölpreis*': { t: 'oil' }, '*ölpreis': { t: 'oil' }, '*ölpreise': { t: 'oil' }, 'rohöl*': { t: 'oil' }, 'erdöl*': { t: 'oil' },
  'öl': { t: 'oil' }, 'brent': { t: 'oil' }, 'wti': { t: 'oil' }, 'opec*': { t: 'oil', cartel: true }, 'petrolia*': { t: 'oil', cartel: true }, 'barrel': { t: 'oil' },
  '*spritpreis*': { t: 'oil', w: 0.6 }, '*benzinpreis*': { t: 'oil', w: 0.6 }, 'heizöl*': { t: 'oil', w: 0.6 },
  '*energiepreis*': { t: 'oil', w: 0.6 },
  'förderkürzung*': { t: 'oil', dir: 1, w: 1.2 }, 'förderstopp': { t: 'oil', dir: 1, w: 1.2 }, 'lieferstopp': { t: 'oil', dir: 1, w: 0.8 },
  'fördermenge*': { t: 'oil', supply: true }, 'förderung': { t: 'oil', supply: true, weak: true }, 'produktionskürzung*': { t: 'oil', dir: 1, w: 0.6, weak: true },
  // Erdgas (eigenes Thema). Speicherfüllstand und Lieferungen wirken umgekehrt: mehr Gas im Speicher → billiger.
  // Gaspreisbremse/Gasumlage betreffen den Preis für Verbraucher – schwach, mit fester Richtung.
  'gaspreisbremse*': { t: 'gas', dir: -1, w: 0.4 }, 'gasumlage*': { t: 'gas', dir: 1, w: 0.4 },
  'gaspreisanstieg*': { t: 'gas', dir: 1 }, 'gaspreisrückgang': { t: 'gas', dir: -1 },
  'gaspreis': { t: 'gas' }, 'gaspreise': { t: 'gas' }, 'gaspreisen': { t: 'gas' }, '*gaspreis': { t: 'gas' }, '*gaspreise': { t: 'gas' }, '*gaspreisen': { t: 'gas' },
  'erdgas*': { t: 'gas' }, 'gas': { t: 'gas', w: 0.8 }, 'gasmarkt*': { t: 'gas', w: 0.8 }, 'heizkosten': { t: 'gas', w: 0.5 }, '*strompreis*': { t: 'gas', w: 0.3 },
  'gasspeicher*': { t: 'gas', invert: true }, 'speicherfüllstand*': { t: 'gas', invert: true },
  'gasmangel*': { t: 'gas', dir: 1 }, 'gasknappheit': { t: 'gas', dir: 1 }, 'gasnotstand': { t: 'gas', dir: 1, w: 1.2 }, 'gaslieferstopp*': { t: 'gas', dir: 1, w: 1.2 },
  'pipelinestörung*': { t: 'gas', dir: 1, w: 0.8 }, 'pipelineausfall': { t: 'gas', dir: 1, w: 0.8 },
  'gaslieferung*': { t: 'gas', supply: true }, 'gasexport*': { t: 'gas', supply: true }, 'gasrationierung*': { t: 'gas', dir: 1 }, 'gasversorgung*': { t: 'gas', supply: true }, 'gasimport*': { t: 'gas', supply: true },
  'lng*': { t: 'gas', supply: true }, 'flüssiggas*': { t: 'gas', supply: true }, 'pipeline*': { t: 'gas', supply: true, w: 0.6 },
  'zins': { t: 'rates' }, 'zinsen': { t: 'rates' }, '*zins': { t: 'rates' }, '*zinsen': { t: 'rates' }, 'leitzins*': { t: 'rates' },
  'zinserhöhung*': { t: 'rates', dir: 1 }, 'zinsanhebung*': { t: 'rates', dir: 1 }, 'zinsschritt*': { t: 'rates', dir: 1, w: 0.6 },
  'zinssenkung*': { t: 'rates', dir: -1 }, 'zinswende': { t: 'rates', dir: 1, w: 0.6 }, 'zinspause': { t: 'rates', dir: -1, w: 0.4 },
  'ezb': { t: 'rates', w: 0.5 }, 'fed': { t: 'rates', w: 0.5, foreign: true }, 'notenbank*': { t: 'rates', w: 0.5 }, 'zentralbank*': { t: 'rates', w: 0.5 },
  '*rendite': { t: 'rates' }, '*renditen': { t: 'rates' }, 'bauzins*': { t: 'rates' },
  'inflation*': { t: 'inflation' }, '*inflation': { t: 'inflation' }, 'teuerung*': { t: 'inflation' }, '*teuerung': { t: 'inflation' }, 'verbraucherpreis*': { t: 'inflation' },
  'preissteigerung*': { t: 'inflation', dir: 1 }, 'deflation*': { t: 'inflation', dir: -1 }, 'preisauftrieb': { t: 'inflation', dir: 1 },
  'dollar*': { t: 'usd' }, 'usdollar': { t: 'usd' }, 'greenback': { t: 'usd' }, 'uswährung*': { t: 'usd' }, 'amerikanische währung': { t: 'usd' }, 'euro': { t: 'usd', invert: true, needDir: true },
  'eurokurs': { t: 'usd', invert: true },
  'gold': { t: 'gold' }, 'goldpreis*': { t: 'gold' },
  'bitcoin*': { t: 'crypto' }, 'krypto*': { t: 'crypto' }, '*kryptowährung*': { t: 'crypto' }, 'blockchain*': { t: 'crypto', weak: true },
  'ethereum': { t: 'crypto' }, 'stablecoin*': { t: 'crypto', weak: true }, 'wibocoin*': { t: 'crypto' }, 'kryptobörse*': { t: 'crypto' },
  'kryptoverbot*': { t: 'crypto', dir: -1 }, 'bitcoinetf*': { t: 'crypto', dir: 1, w: 0.8 },
  // Krisenaufschlag am Öl- oder Anleihenmarkt: Richtung aus der Umgebung („Krisenaufschlag beim Öl sinkt“)
  'krisenaufschlag*': { t: 'risk', w: 0.8 }, 'risikoaufschlag*': { t: 'risk', w: 0.5 }, 'risikoprämie*': { t: 'risk', w: 0.5 },
  'krieg*': { t: 'risk', dir: 1 }, '*krieg': { t: 'risk', dir: 1 }, 'angriff*': { t: 'risk', dir: 1, w: 0.7 }, '*angriff': { t: 'risk', dir: 1, w: 0.7 },
  'eskalation*': { t: 'risk', dir: 1 }, 'eskaliert': { t: 'risk', dir: 1 }, 'konflikt*': { t: 'risk', dir: 1, w: 0.6 }, '*konflikt': { t: 'risk', dir: 1, w: 0.6 },
  'invasion': { t: 'risk', dir: 1 }, 'terror*': { t: 'risk', dir: 1, w: 0.8 }, 'anschlag': { t: 'risk', dir: 1, w: 0.8 }, 'raketen*': { t: 'risk', dir: 1, w: 0.7 },
  'luftangriff*': { t: 'risk', dir: 1 }, 'drohne*': { t: 'risk', dir: 1, w: 0.4 }, 'geopoliti*': { t: 'risk', dir: 1, w: 0.6 }, 'panik*': { t: 'risk', dir: 1 },
  'waffenruhe': { t: 'risk', dir: -1 }, 'waffenstillstand*': { t: 'risk', dir: -1 }, 'friedens*': { t: 'risk', dir: -1, w: 0.8 },
  'deeskalation': { t: 'risk', dir: -1 }, 'feuerpause': { t: 'risk', dir: -1 },
  'zoll': { t: 'tariffs', dir: 1 }, 'zölle': { t: 'tariffs', dir: 1 }, '*zoll': { t: 'tariffs', dir: 1 }, '*zölle': { t: 'tariffs', dir: 1 },
  '*zöllen': { t: 'tariffs', dir: 1 }, 'handelsstreit*': { t: 'tariffs', dir: 1 }, 'handelskrieg': { t: 'tariffs', dir: 1, w: 1.3 }, 'handelskriegs': { t: 'tariffs', dir: 1, w: 1.3 },
  'handelsabkommen*': { t: 'tariffs', dir: -1 }, 'freihandel*': { t: 'tariffs', dir: -1 }, 'zollsenkung*': { t: 'tariffs', dir: -1 },
  'zoll*': { t: 'tariffs', dir: 1 },   // „Zollstreit“, „Zollankündigung“ – nach den genaueren Mustern
  'arbeitslos*': { t: 'labor', invert: true }, 'arbeitslosigkeit': { t: 'labor', invert: true }, 'arbeitslosenquote': { t: 'labor', invert: true },
  'beschäftigung*': { t: 'labor' }, 'beschäftigte': { t: 'labor' }, 'beschäftigten': { t: 'labor' }, 'beschäftigtenzahl': { t: 'labor' }, 'erwerbstätig*': { t: 'labor' }, 'jobs': { t: 'labor' }, 'arbeitsplätze': { t: 'labor' },
  'stellenabbau': { t: 'labor', dir: -1 }, 'entlassungen': { t: 'labor', dir: -1 }, 'kurzarbeit': { t: 'labor', dir: -1, w: 0.7 },
  'konjunktur*': { t: 'growth' }, 'bip': { t: 'growth' }, 'wirtschaftsleistung': { t: 'growth' }, 'bruttoinlandsprodukt': { t: 'growth' },
  'wirtschaft': { t: 'growth', w: 0.6 }, 'ifo*': { t: 'growth', w: 0.8 }, 'geschäftsklima*': { t: 'growth', w: 0.8 }, 'einkaufsmanager*': { t: 'growth', w: 0.8 },
  'rezession*': { t: 'growth', dir: -1 }, 'aufschwung': { t: 'growth', dir: 1 }, 'wachstum*': { t: 'growth' }, '*wachstum': { t: 'growth' },
  'auftragseingang*': { t: 'growth', w: 0.8 }, 'aufträge': { t: 'growth', w: 0.7 }, 'export*': { t: 'growth', w: 0.6 }, 'exporte': { t: 'growth', w: 0.6 },
  'produktion': { t: 'growth', w: 0.6 }, 'industrieproduktion': { t: 'growth', w: 0.8 }, 'umsatz*': { t: 'growth', w: 0.5 }, 'umsätze': { t: 'growth', w: 0.5 },
  'absatz*': { t: 'growth', w: 0.5 }, 'konsum*': { t: 'growth', w: 0.5 }, 'kauflaune': { t: 'growth', w: 0.6 }, 'verbraucherstimmung': { t: 'growth', w: 0.6 },
  'gewinn': { t: 'growth', w: 0.5 }, 'gewinne': { t: 'growth', w: 0.5 }, 'nettogewinn': { t: 'growth', w: 0.5 }, 'dax': { t: 'growth', w: 0.6 },
  'börse*': { t: 'growth', w: 0.4 }, 'aktien*': { t: 'growth', w: 0.4 },
});

// Branchen (Wirtschaftszweige der Spielwelt)
const SECTOR_WORDS = {
  tech: ['chip*', '*chip', '*chips', 'halbleiter*', '*halbleiter', 'software*', '*software', 'ki', 'künstliche intelligenz', 'digital*', 'tech*', '*tech', 'cloud*',
    'cyber*', 'ai', 'rechenzentr*', 'smartphone*', 'internet*', 'computer*', 'nvidia', 'apple', 'microsoft', 'google', 'sap', 'openai', 'telekom*'],
  energy: ['energie*', '*energie', 'strom*', '*strom', 'gas', 'erdgas*', 'flüssiggas*', '*gaspreis*', 'gasspeicher*', 'gasliefer*', 'lng*', 'öl', '*öl', 'ölpreis*', 'rohöl*', 'opec*', 'petrolia*', 'wasserstoff*',
    'solar*', 'windkraft*', 'windpark*', 'windräder', 'kohle*', 'atom*', 'kernkraft*', 'pipeline*', 'raffinerie*', 'kraftwerk*', 'netzbetreiber*', 'rwe', 'eon', 'shell', 'bp'],
  auto: ['auto*', '*auto', '*autos', 'eauto*', 'elektroauto*', 'fahrzeug*', '*fahrzeug', '*fahrzeuge', 'zulieferer*', '*zulieferer', 'verbrenner*', 'pkw*',
    'neuzulassung*', 'vw', 'volkswagen', 'bmw', 'mercedes*', 'porsche', 'tesla', 'stellantis', 'toyota', 'continental', 'bosch'],
  banks: ['bank', 'banken', '*bank', '*banken', 'sparkasse*', 'kredit*', '*kredit', '*kredite', 'zins', 'zinsen', 'leitzins*', 'ezb', 'fed', 'anleihe*', '*anleihe*',
    'finanzaufsicht', 'bafin', 'banken*', 'versicherung*', 'versicherer*', '*versicherung', '*versicherer', 'commerzbank', 'deutsche bank', 'hypothek*', 'bauzins*', 'fintech*'],
  pharma: ['pharma*', '*pharma', 'medikament*', 'arznei*', 'impfstoff*', 'impf*', 'klinik*', 'krankenhaus*', 'krankenhäuser', 'biotech*', 'krebsmedikament*',
    'zulassungsbehörde', 'medizin*', 'gesundheitswesen', 'pandemie*', 'virus', 'bayer', 'biontech', 'merck', 'roche', 'novartis'],
  consumer: ['einzelhandel*', 'einzelhändler', 'warenhaus*', 'kaufhaus*', 'konsum*', 'verbraucher*', 'kauflaune', 'händler', 'onlinehandel', 'supermarkt*', 'lebensmittel*', 'discounter*',
    'nahrungsmittel*', 'mode', 'modehändler*', 'modekonzern*', 'modekette*', 'modebranche', 'weihnachtsgeschäft', 'gastronomie', 'tourismus', 'reise*',
    'lufthansa', 'airline*', 'fluggesellschaft*', 'adidas', 'puma', 'zalando', 'amazon'],
  industry: ['industrie*', '*industrie', 'stahl*', '*stahl', 'maschinenbau*', 'maschinenbauer', 'export*', 'exporte', 'zoll', 'zölle', '*zölle', 'auftragseingang*',
    'industrieproduktion', 'chemie*', '*chemie', 'basf', 'siemens', 'thyssenkrupp', 'logistik*', 'reederei*', 'container*', 'fracht*', 'bahn', 'bahnstreik*', 'bauindustrie', 'baubranche', 'bau', 'fabrik*', 'werk', 'werke', '*werk', '*werke'],
  defense: ['rüstung*', '*rüstung', 'bundeswehr', 'verteidigungs*', 'nato', 'militär*', 'waffen*', '*waffen', 'krieg*', '*krieg', 'panzer*', 'munition*',
    'kampfjet*', 'rheinmetall', 'hensoldt', 'aufrüstung', 'abrüstung*', 'sondervermögen', 'verteidigungsbündnis*'],
  // ab Version 0.25: neue Branchen (einige Wörter zählen zusätzlich bei der bisherigen Branche, z. B. Fracht auch bei Industrie)
  realestate: ['immobilie*', '*immobilie', '*immobilien', 'wohnung*', '*wohnung', '*wohnungen', 'miete', 'mieten', 'mieter*', 'vermieter*', 'mietpreis*',
    'wohnungsbau*', 'wohnungsmarkt*', 'hauspreis*', 'immobilienpreis*', 'bauzins*', 'baugenehmigung*', 'neubau*', 'vonovia'],
  utilities: ['stadtwerk*', 'versorger', 'netzentgelt*', 'netzagentur', 'fernwärme*', 'wärmepumpe*', 'trinkwasser*', 'abwasser*', 'wasserversorg*',
    'strompreis*', '*strompreis*', 'stromnetz*', 'netzbetreiber*', 'heizungsgesetz*', 'wärmeplanung'],
  telecom: ['telekom*', '*telekom', 'mobilfunk*', '*mobilfunk', 'glasfaser*', 'breitband*', 'funkloch*', '5g', 'handytarif*', 'telefonanbieter*',
    'netzausbau', 'vodafone', 'telefónica', 'telefonica'],
  logistics: ['logistik*', '*logistik', 'spedition*', 'spediteur*', 'reederei*', 'container*', 'fracht*', '*fracht', 'frachtrate*', 'paketzustell*',
    'paketdienst*', 'lieferdienst*', 'hafen', 'häfen', '*hafen', 'lkw*', 'maut*', 'güterverkehr*', 'bahn', 'bahnstreik*', 'luftfracht*', 'dhl', 'maersk', 'hapag*'],
  media: ['medienkonzern*', 'medienhaus*', 'medienbranche', 'werbemarkt*', 'werbeeinnahmen', 'werbebranche', 'fernseh*', 'rundfunk*', 'streaming*',
    'zeitungsverlag*', 'verlag*', '*verlag', 'kinos', 'musikindustrie', 'netflix', 'spotify'],
  materials: ['chemie*', '*chemie', 'chemikalie*', 'dünger*', 'kunststoff*', 'rohstoff*', '*rohstoffe', 'lithium*', 'kupfer*', 'aluminium*', 'metallpreis*',
    'bergbau*', 'zement*', 'grundstoff*', 'basf', 'covestro', 'evonik', 'lanxess', 'pfas'],
  health: ['krankenhaus*', 'krankenhäuser', 'klinik*', '*klinik', '*kliniken', 'pflege*', '*pflege', 'pflegeheim*', 'krankenkasse*', 'krankenkassen',
    'medizintechnik*', 'gesundheitswesen', 'gesundheitssystem*', 'arztpraxis*', 'ärzte', 'ärztinnen', 'fresenius', 'siemens healthineers'],
};
const SECTOR_LEX = Object.entries(SECTOR_WORDS).flatMap(([sec, ws]) => ws.map((w) => ({ ...compile(w), v: sec })));

const NEGATION = new Set(['kein', 'keine', 'keinen', 'keiner', 'keinem', 'keines', 'nicht', 'ohne', 'nie', 'niemals', 'weder', 'noch nicht', 'no', 'not']);
const PREPOSITIONS = new Set(['im', 'in', 'bei', 'beim', 'mit', 'für', 'von', 'vom', 'zum', 'zur', 'auf', 'nach', 'über', 'vor', 'wegen', 'trotz', 'um', 'gegen']);
const INTENSIFY = { deutlich: 1.5, stark: 1.4, kräftig: 1.5, massiv: 1.7, drastisch: 1.7, dramatisch: 1.7, extrem: 1.6, rasant: 1.5, sprunghaft: 1.5,
  überraschend: 1.4, unerwartet: 1.4, historisch: 1.5, erstmals: 1.2, schwer: 1.3, scharf: 1.4, rekord: 1.3 };
const SOFTEN = { leicht: 0.5, etwas: 0.6, moderat: 0.6, geringfügig: 0.4, minimal: 0.3, kaum: 0.3, vorerst: 0.8, womöglich: 0.6, möglicherweise: 0.6,
  könnte: 0.6, könnten: 0.6, erwartet: 0.8, offenbar: 0.8, gerüchte: 0.5, spekulation: 0.6, prüft: 0.6, erwägt: 0.6 };
const ECON_ANCHORS = ['wirtschaft', 'markt', 'märkte', 'börse', 'aktie', 'konzern', 'unternehmen', 'firma', 'branche', 'prozent', '%', 'milliarde', 'million', 'euro', 'preis', 'kurs',
  'konjunktur', 'inflation', 'zins', 'export', 'arbeitsmarkt', 'tarif', 'stellen', 'umsatz', 'gewinn', 'prognose', 'anleger', 'dax', 'rally', 'handel', 'investor'];
// auch am Wortende eines Kompositums („Softwarekonzern“, „Autohersteller“)
const ECON_ANCHORS_END = ['konzern', 'unternehmen', 'branche', 'hersteller', 'händler', 'industrie', 'wirtschaft', 'preise', 'aktie', 'aktien'];
const isAnchor = (t) => ECON_ANCHORS.some((a) => t.startsWith(a)) || ECON_ANCHORS_END.some((a) => t.endsWith(a));

// Unternehmenskennzahlen: ihre Richtung ist gut oder schlecht für die Stimmung, aber kein gesamtwirtschaftliches Thema
// („Autobauer senkt Prognose“, „Commerzbank-Aktie steigt“)
const KPI = lex({ 'prognose': 1, 'prognosen': 1, '*prognose': 1, 'jahresprognose*': 1, 'ausblick': 1, 'jahresziel*': 1, 'gewinnziel*': 1,
  'aktie': 1, '*aktie': 1, '*aktien': 1, 'kurs': 0.6, '*kurs': 0.6, 'dividende': 0.8, '*gewinn': 1, '*umsatz': 0.8, '*absatz': 0.8 });
// Nachgestellte Wörter, die das Vorangehende ins Gegenteil kehren: „Rezession abgewendet“, „Friedensgespräche gescheitert“
const REVERSAL = new Set(['abgewendet', 'abgewandt', 'verhindert', 'gebannt', 'vermieden', 'ausgeräumt', 'gescheitert', 'scheitert', 'scheitern',
  'geplatzt', 'platzt', 'abgebrochen', 'gebrochen', 'abgesagt', 'abgeblasen', 'zerstreut', 'dementiert', 'unbegründet', 'widerlegt', 'falsch']);
// Dementi und Ausschluss davor: „Notenbank dementiert Bericht über Zinserhöhung“, „Konzern verzichtet auf Werksschließung“,
// „Notenbank schließt Zinserhöhung aus“ (mit „aus“ danach); dazu „… ist vom Tisch“ (danach)
const DENY_BEFORE = new Set(['dementiert', 'dementieren', 'bestreitet', 'bestreiten', 'verzichtet', 'verzichten', 'dementi']);
const EXCLUDE = new Set(['schließt', 'schließen']);
// Wendungen, die eine Bewegung abwürgen: „Erholung gerät ins Stocken“, „Rally verpufft“, „Aufschwung kommt zum Erliegen“.
// Sie kehren das Bezugswort gedämpft um (eine stockende Erholung ist leicht negativ, kein Einbruch).
const STALL = lex({ 'gerät ins stocken': 1, 'geraten ins stocken': 1, 'ins stocken': 1, 'stockt': 1, 'stocken': 1, 'stockende': 1, 'stockender': 1,
  'verpufft': 1, 'verpuffen': 1, 'verpuffte': 1, 'zum erliegen': 1, 'erlahmt': 1, 'erlahmen': 1, 'ebbt ab': 1, 'ebben ab': 1,
  'luft aus': 1, 'gestoppt': 1, 'ausgebremst': 1, 'gebremst': 1, 'endet': 1, 'vorbei': 1 });
const STALL_DAMP = 0.6;
// Angebot bricht weg: „Gaslieferungen gestoppt“, „Gasexporte eingestellt“
const SUPPLY_STOP = ['gestoppt', 'stoppt', 'eingestellt', 'unterbrochen', 'ausgefallen', 'gekappt'];
// Richtungswörter, die eine Störung (Embargo, Lieferstopp) aufheben
const CANCEL = /^(aufgehoben|aufheben|hebt auf|heben auf|setzt aus|setzen aus|ausgesetzt|gelockert|lockert|lockern|wieder frei|wieder offen)$/;
// Beilegung eines Konflikts kehrt Krisen- und Zollthemen um: „Einigung im Zollstreit“, „Handelskrieg beigelegt“
const RESOLVE = lex({ 'einigung*': 1, 'einigen sich': 1, 'einigt sich': 1, 'geeinigt': 1, 'beigelegt': 1, 'beilegung': 1, 'beendet': 1 });
// Entspannung einer Krise: wirkt nur als Richtung für Krisen-, Zoll- und Lieferkettenthemen („Lage beruhigt sich“,
// „Entwarnung an der Grenze“); dazu die Wendung „verliert (für X) ihren Schrecken“ (riskIdioms)
const RISK_EASE = lex({ 'entwarnung*': 1, 'beruhigung*': 0.8, 'beruhigt sich': 0.9, 'beruhigen sich': 0.9, 'beruhigt': 0.6, 'entschärft': 0.8,
  'entschärfen': 0.8, 'entschärfung': 0.8, 'deeskaliert': 1, 'ebbt ab': 0.8, 'ebben ab': 0.8, 'verliert an schrecken': 1.2, 'verlieren an schrecken': 1.2 });
// Einräumende Wendungen: „Trotz Irankrieg sinkt der Krisenaufschlag“ – das Krisenwort ist Hintergrund, keine neue Nachricht
const CONCESSIVE = new Set(['trotz', 'ungeachtet', 'obwohl', 'obgleich', 'wenngleich', 'wiewohl']);
// Preis- und Kurswörter: ein Richtungswort direkt dahinter gehört zum Preis („Preis fällt“), nicht zu einem Krisenwort
const isPriceNoun = (t) => /^(preis|preise|kurs|kurse|notierung|notierungen)$/.test(t ?? '') || /(preis|preise|kurs)$/.test(t ?? '');

/**
 * „Tanker-Angriffe verlieren für den Ölmarkt ihren Schrecken“, „… hat seinen Schrecken verloren“: Entspannung einer
 * Krise. Liefert Richtungstreffer (wie scan) über die ganze Wendung, nur für Krisenthemen (riskOnly).
 */
function riskIdioms(toks) {
  const out = [];
  const verb = (t) => /^verl(ier|or)/.test(t ?? '');
  for (let i = 0; i < toks.length; i++) {
    if (toks[i] !== 'schrecken') continue;
    for (let k = i - 1; k >= Math.max(0, i - 5) && !toks.ends?.has(k); k--) {
      if (verb(toks[k])) { out.push({ i: k, len: i - k + 1, e: { v: 1.2 }, riskOnly: true, label: `${toks[k]} … schrecken` }); break; }
    }
    if (out.at(-1)?.i + out.at(-1)?.len - 1 === i) continue;
    for (let k = i + 1; k <= i + 3 && k < toks.length; k++) {
      if (verb(toks[k])) { out.push({ i, len: k - i + 1, e: { v: 1.2 }, riskOnly: true, label: `schrecken … ${toks[k]}` }); break; }
      if (toks.ends?.has(k)) break;
    }
  }
  return out;
}

// ------------------------------------------------------------ Tippfehler
// Ein falsch geschriebenes Signalwort („verliehren“ statt „verlieren“) darf die Richtung nicht umdrehen. Unbekannte Wörter
// ab sechs Buchstaben werden gegen den Wortschatz der Signal- und Verneinungswörter geprüft: gleiche Schreibung nach
// „ieh“ → „ie“ und ohne doppelte Buchstaben, oder Abstand 1 bei gleichen ersten beiden Buchstaben – eingefügtes „h“/„e“
// oder doppelter Buchstabe, fehlender Vokal, vertauschte Nachbarn, ab acht Buchstaben ein ersetzter Vokal. Echte Wörter, die nur einen Buchstaben neben einem Signalwort liegen,
// bleiben unberührt (NOT_TYPO) – ebenso alles, was ein Muster schon erkennt.
const TYPO_VOCAB = (() => {
  const v = new Set();
  for (const list of [UP, DOWN, MOOD, STALL, RESOLVE, RISK_EASE]) for (const e of list) for (const w of e.pattern.split(' ')) if (w !== '?' && !w.includes('*') && w.length >= 5) v.add(w);
  for (const w of [...NEGATION, ...REVERSAL, ...DENY_BEFORE, ...Object.keys(INTENSIFY), ...Object.keys(SOFTEN)]) if (!w.includes(' ') && w.length >= 5) v.add(w);
  return v;
})();
const NOT_TYPO = new Set(['gesungen', 'verliehen', 'verlieben', 'verliebt', 'abgewartet', 'offenbart', 'billigen', 'günstigen', 'gefühlt', 'wachen',
  'gelehrt', 'gekürt', 'locken', 'erfolgt', 'stärke', 'straft', 'strafen', 'gerochen', 'gescheiter',
  'aufgesetzt', 'aufgesetzte', 'aufsetzen', 'gewonnen', 'gewonnene', 'belegung', 'vermeiden', 'vermeide', 'sprengen', 'gerichte', 'einzigen']);
const typoNorm = (w) => w.replace(/ieh/g, 'ie').replace(/(.)\1+/g, '$1');
const TYPO_NORM = (() => {
  const m = new Map();
  for (const w of TYPO_VOCAB) { const k = typoNorm(w); m.set(k, m.has(k) && m.get(k) !== w ? null : w); }
  return m;
})();
const KNOWN_LISTS = [MOOD, UP, DOWN, TOPIC_WORDS, KPI, STALL, RESOLVE, RISK_EASE, SECTOR_LEX].map((l) => l.filter((e) => e.len === 1));
/** Abstand 1 mit Einschränkungen (gleiche ersten beiden Buchstaben; Ersetzen erst ab acht Buchstaben) */
function oneEdit(a, b) {
  if (a[0] !== b[0] || Math.abs(a.length - b.length) > 1 || b.length < 6) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (i < 2) return false;   // die ersten beiden Buchstaben stimmen (nicht „kleiner“ → „keiner“)
  const vowel = (c) => /[aeiouäöü]/.test(c ?? '');
  if (a.length === b.length) {
    if (i === a.length) return false;
    // ersetzt: nur Vokal gegen Vokal und ab acht Buchstaben („verloeren“) – Konsonanten machen zu oft ein anderes Wort
    if (a.slice(i + 1) === b.slice(i + 1)) return a.length >= 8 && vowel(a[i]) && vowel(b[i]);
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);               // vertauscht
  }
  // eingefügt: ein „h“, ein „e“ oder ein verdoppelter Buchstabe („verliehren“, „steiggen“); weggelassen: ein Vokal („verliren“)
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i) && (a[i] === 'h' || a[i] === 'e' || a[i] === a[i - 1] || a[i] === a[i + 1]);
  return a.slice(i) === b.slice(i + 1) && vowel(b[i]);
}
const typoCache = new Map();
/** Signalwort zu einem vermutlich falsch geschriebenen Wort, sonst null */
export function typoFix(t) {
  if (typeof t !== 'string' || t.length < 6 || TYPO_VOCAB.has(t) || NOT_TYPO.has(t) || /\d/.test(t)) return null;
  if (typoCache.has(t)) return typoCache.get(t);
  let fix = null;
  if (!KNOWN_LISTS.some((l) => l.some((e) => e.test([t], 0)))) {
    fix = TYPO_NORM.get(typoNorm(t)) ?? null;
    if (!fix) {
      const c = [];
      for (const w of TYPO_VOCAB) if (oneEdit(t, w)) { c.push(w); if (c.length > 1) break; }
      if (c.length === 1) fix = c[0];
    }
  }
  if (typoCache.size > 5000) typoCache.clear();
  typoCache.set(t, fix);
  return fix;
}
/** Wörter mit korrigierten Signalwörtern (die Satzteilenden bleiben) */
function fixTypos(toks) {
  if (!toks.some((t) => typoFix(t))) return toks;
  const out = toks.map((t) => typoFix(t) ?? t);
  Object.defineProperty(out, 'ends', { value: toks.ends });
  return out;
}

// ------------------------------------------------------------ Regelwerk
function scan(toks, list) {
  const hits = [];
  for (let i = 0; i < toks.length; i++) for (const e of list) { const len = e.test(toks, i); if (len) hits.push({ i, len, e }); }
  return hits;
}

/** Modifikator aus den bis zu drei Wörtern davor (im selben Satzteil): Verneinung (−), Verstärker, Abschwächer */
function modifier(toks, i) {
  let f = 1, neg = false;
  let prep = false;   // „Keine Einigung im Zollstreit“: die Verneinung gilt der Einigung, nicht dem Zollstreit
  for (let k = i - 1; k >= Math.max(0, i - 3) && !toks.ends?.has(k); k--) {
    const t = toks[k];
    if (PREPOSITIONS.has(t) && !(t === 'mit' && NEGATION.has(toks[k - 1]))) prep = true;   // „rechnen nicht mit Zinssenkung“
    if (NEGATION.has(t) && !prep && toks[k + 1] !== 'ende') neg = !neg;   // „kein Ende der Flaute“ ist keine Verneinung
    if (INTENSIFY[t]) f *= INTENSIFY[t];
    if (SOFTEN[t]) f *= SOFTEN[t];
  }
  return { f, neg };
}

/** Wird der Treffer bei i durch ein nachgestelltes Wort umgekehrt („Rezession vorerst abgewendet“)? → dessen Position oder -1 */
function reversedAt(toks, i, len) {
  if (!toks.ends?.has(i + len - 1)) {
    for (let k = i + len; k <= i + len + 4 && k < toks.length; k++) {
      if (REVERSAL.has(toks[k])) return k;
      if (toks[k] === 'tisch' && toks[k - 1] === 'vom') return k;   // „Zinserhöhung ist vom Tisch“
      if (toks.ends?.has(k)) break;
    }
  }
  return deniedAt(toks, i, len);
}

/** Dementi oder Ausschluss vor dem Treffer im selben Satzteil („dementiert Bericht über …“, „schließt … aus“) → Position oder -1 */
function deniedAt(toks, i, len) {
  for (let k = i - 1; k >= Math.max(0, i - 4) && !toks.ends?.has(k); k--) {
    if (DENY_BEFORE.has(toks[k])) return k;
    if (EXCLUDE.has(toks[k])) {
      for (let j = i + len; j <= i + len + 3 && j < toks.length; j++) {
        if (toks[j] === 'aus' && (toks.ends?.has(j) || j === toks.length - 1)) return k;
        if (toks.ends?.has(j)) break;
      }
    }
  }
  return -1;
}

/** Richtung zu einem Thema: nächstes Richtungswort im Umkreis von 4 Wörtern (Verneinung beachtet) */
function directionNear(toks, i, len, ups, downs, { conflict = true, own = false, subj = null } = {}) {
  let best = null;
  for (const [hits, sgn] of [[ups, 1], [downs, -1]]) {
    for (const h of hits) {
      if (h.riskOnly && !conflict) continue;   // „verliert ihren Schrecken“, „Entwarnung“ nur für Krisenthemen
      // Themen mit eigener Richtung (Krisenwörter): ein Richtungswort, das zu einem anderen Gegenstand gehört, zählt nicht –
      // ein anderes Thema oder ein Preiswort steht dazwischen, oder ein Preiswort steht direkt davor („Preis fällt: Angriffe …“)
      if (own && subj?.some((p) => (p < i || p >= i + len) && ((h.i >= i + len && p >= i + len && p < h.i) || (h.i < i && p >= h.i + h.len && p < i)
        || (p === h.i - 1 && !toks.ends?.has(p) && h.i < i)))) continue;
      // nach dem Thema, davor – oder ein Verb mit abgetrenntem „aus“/„auf“ umschließt das Thema („setzen neue Zölle aus“,
      // „hebt das Exportverbot auf“; nicht „Dax bricht nach Zollankündigung ein“)
      const wraps = h.i < i && h.i + h.len >= i + len && ['aus', 'auf'].includes(toks[h.i + h.len - 1]);
      const d = h.i >= i + len ? h.i - (i + len) : h.i + h.len <= i ? i - (h.i + h.len) : wraps ? 0 : -1;
      // bis zu drei Wörter Abstand, am Satzteilende nachgestellt vier („Exportbeschränkungen für Chips nach China gelockert“)
      if (d < 0 || d > (h.i > i && toks.ends?.has(h.i + h.len - 1) ? 4 : 3)) continue;
      // gleich nah: lieber im selben Satzteil, dann die längere Wendung („steigen kaum“ vor „steigen“, „hebt … auf“ vor „hebt“).
      // Über ein Satzteilende hinweg zählt eine Richtung nur für Themen ohne eigene („Konjunktur: Klimaindex steigt“), siehe unten.
      const from = Math.min(h.i + h.len - 1, i + len - 1), to = Math.max(h.i, i);
      let crosses = false;
      for (let k = from; k < to; k++) if (toks.ends?.has(k)) crosses = true;
      const better = !best || d < best.d || (d === best.d && (best.crosses && !crosses || (crosses === best.crosses && h.len > best.len)));
      if (better) best = { d, sgn, w: h.e.v, word: h.label ?? toks.slice(h.i, h.i + h.len).join(' '), at: h.i, len: h.len, crosses, idiom: !!h.riskOnly };   // idiom: Entspannung, kehrt Entspannungswörter nicht um
    }
  }
  if (!best) return null;
  const m = modifier(toks, best.at);
  const n = best.len;
  const after = toks[best.at + n];   // „steigt drastisch“, „sinkt leicht“, „steigt nicht“
  if (INTENSIFY[after]) m.f *= INTENSIFY[after];
  if (SOFTEN[after]) m.f *= SOFTEN[after];
  if (NEGATION.has(after) && !toks.ends?.has(best.at + n - 1)) m.neg = !m.neg;
  for (const t of toks.slice(best.at + 1, best.at + n - 1)) { if (INTENSIFY[t]) m.f *= INTENSIFY[t]; if (SOFTEN[t]) m.f *= SOFTEN[t]; }   // „legt kräftig zu“
  return { dir: best.sgn * best.w * m.f * (m.neg ? -1 : 1), word: best.word, len: n, neg: m.neg, at: best.at, d: best.d, crosses: best.crosses, idiom: best.idiom };
}

/** Wird der Treffer bei i durch eine Wendung wie „gerät ins Stocken“ abgewürgt (danach im selben Satzteil, oder direkt davor: „stockende Erholung“)? */
function stalled(toks, i, len, stalls) {
  for (const s of stalls) {
    if (s.i >= i + len) {
      if (s.i - (i + len) > 4) continue;
      let cut = false;
      for (let k = i + len - 1; k < s.i; k++) if (toks.ends?.has(k)) cut = true;
      if (!cut) return true;
    } else if (s.i + s.len <= i && i - (s.i + s.len) <= 1 && ![...Array(i - s.i).keys()].some((k) => toks.ends?.has(s.i + k))) return true;
  }
  return false;
}

const clamp1 = (x) => Math.max(-1, Math.min(1, x));
// Themen, deren Richtungswort eine Krise, einen Streit oder eine Störung verschärft oder entschärft
const CONFLICT_TOPICS = new Set(['risk', 'tariffs', 'supply']);
const DIR_LABEL = (v) => (v > 0 ? '↑' : '↓');

function analyzePart(text, weight, acc) {
  const toks = fixTypos(tokenize(text));
  if (!toks.length) return;
  const ups = scan(toks, UP), downs = [...scan(toks, DOWN), ...scan(toks, RISK_EASE).map((h) => ({ ...h, riskOnly: true })), ...riskIdioms(toks)];
  const resolves = scan(toks, RESOLVE).filter((h) => !modifier(toks, h.i).neg);   // „keine Einigung“ zählt nicht
  const stalls = scan(toks, STALL);
  const used = new Set();
  const dirSpans = [];   // Richtungswörter der Themen mit Vorzeichen (zählen nicht noch einmal gegenläufig als Stimmungswort)
  const dirTaken = {};   // je Thema: schon verwendete Richtungswörter (keine Doppelzählung „EZB … Leitzins … senkt“, „Euro steigt zum Dollar“)

  // Themen
  // Treffer mit dem nächstgelegenen Richtungswort zuerst – so bekommt „Ölpreis gibt nach“ das „gibt nach“, nicht ein entfernteres Wort
  // Gegenstände im Satz (Themen und Preiswörter): ein Richtungswort gehört zum nächsten passenden (directionNear, own)
  const rawTopics = scan(toks, TOPIC_WORDS);
  const subj = [...new Set([...rawTopics.map((h) => h.i), ...toks.flatMap((t, k) => (isPriceNoun(t) ? [k] : []))])];
  const topicHits = rawTopics.map((h) => {
    const conflict = CONFLICT_TOPICS.has(h.e.v.t), own = h.e.v.dir !== undefined;
    const near = directionNear(toks, h.i, h.len, ups, downs, { conflict, own, subj });
    // Reihenfolge nach dem nächsten Richtungswort überhaupt: das genauere Muster („Konjunkturpaket“ vor „Konjunktur*“) bleibt vorn
    const d = own ? directionNear(toks, h.i, h.len, ups, downs, { conflict })?.d : near?.d;
    return { h, near, d: d ?? 9 };
  }).sort((a, b) => a.d - b.d);
  for (const { h, near } of topicHits) {
    const meta = h.e.v;
    if ([...Array(h.len).keys()].some((k) => used.has(h.i + k))) continue;
    // Krisenwort als Hintergrund: in einer einräumenden Wendung („Trotz Irankrieg sinkt …“) oder im Anrisstext ohne eigenes
    // Richtungswort („… im Irankrieg“) ist es keine neue Nachricht und treibt das Krisenrisiko nicht
    if (meta.dir !== undefined) {
      let concessive = false;
      for (let k = h.i - 1; k >= Math.max(0, h.i - 3) && !toks.ends?.has(k); k--) if (CONCESSIVE.has(toks[k])) concessive = true;
      const background = weight < 1 && meta.t === 'risk' && meta.dir > 0 && (!near || near.crosses);
      if (concessive || background) {
        for (let k = 0; k < h.len; k++) used.add(h.i + k);
        acc.background.push(toks.slice(h.i, h.i + h.len).join(' '));
        continue;
      }
    }
    // „Euro“ nur mit Richtung und nicht als Betrag („5 Milliarden Euro“)
    if (meta.needDir && (/^\d/.test(toks[h.i - 1] ?? '') || ['milliarden', 'millionen', 'mrd', 'mio', 'tausend'].includes(toks[h.i - 1]))) continue;
    // „Dollar“ als Einheit („90 Dollar je Barrel“) oder Bezugswährung („Euro steigt zum Dollar“) ist keine Aussage über den Dollar
    if (meta.t === 'usd' && !meta.invert && (/^\d/.test(toks[h.i - 1] ?? '') || ['zum', 'gegenüber'].includes(toks[h.i - 1]))) continue;
    // Dasselbe Richtungswort zählt je Thema nur einmal (mit dem stärksten Treffer): „EZB senkt Leitzins“, „Euro steigt zum Dollar“
    const taken = (dirTaken[meta.t] ??= new Map());
    const m = modifier(toks, h.i);
    let dir;
    if (meta.dir !== undefined) {
      dir = meta.dir * (m.neg ? -1 : 1);
      // „Krieg flaut ab“, „USA senken Zölle“, „Einigung im Zollstreit“, „Lieferengpässe lösen sich auf“
      const conflict = CONFLICT_TOPICS.has(meta.t);
      if (conflict && near && near.dir < 0 && !meta.supply && (!near.crosses || near.idiom) && !(near.idiom && meta.dir < 0)) dir *= -1;   // „Grenzkonflikt: Lage beruhigt sich“   // nicht „Zollpause: USA setzen Zölle aus“
      if (conflict && dir > 0 && resolves.some((r) => Math.abs(r.i - h.i) <= 6)) dir = -dir;
      // „Ölembargo aufgehoben“, „Förderstopp beendet“: auch bei Öl und Gas hebt das Richtungswort die Störung auf
      else if (!conflict && meta.dir > 0 && near && !near.crosses && CANCEL.test(near.word)) dir = -dir;
    } else if (near) dir = near.dir;
    else if (meta.supply && SUPPLY_STOP.some((w) => toks.slice(h.i + h.len, h.i + h.len + 5).includes(w))) dir = -1;   // „Gaslieferungen … gestoppt“
    else if (meta.cartel) continue;   // „OPEC tagt“ ohne Richtung
    else continue;
    if (meta.needDir && !near) continue;
    if (meta.supply) dir = -dir;      // Fördermenge sinkt → Ölpreis steigt
    if (meta.cartel && near) {
      // „OPEC kürzt Förderung“ → teurer, „OPEC erhöht Förderung“ → billiger
      const supplyWord = toks.slice(h.i, h.i + 6).some((t) => /förder(?!prog)|produktion/.test(t));
      if (supplyWord) dir = -dir;
    }
    if (meta.invert) dir = -dir;
    const rev = reversedAt(toks, h.i, h.len);
    if (rev >= 0) { dir = -dir; used.add(rev); }
    const stall = !meta.supply && stalled(toks, h.i, h.len, stalls);
    if (stall) dir *= -STALL_DAMP;   // „Aufschwung gerät ins Stocken“
    let w = (meta.w ?? 1) * (meta.weak && !near ? 0.4 : 1) * m.f * weight;
    if (near && meta.dir === undefined) {
      const prev = taken.get(near.at);
      if (prev !== undefined) {
        // widersprüchlich („Euro steigt zum Dollar“) oder schwächer → nicht doppelt zählen
        if (Math.sign(dir) !== prev.sgn || w <= prev.w) { for (let k = 0; k < h.len; k++) used.add(h.i + k); continue; }
        taken.set(near.at, { w, sgn: prev.sgn }); w -= prev.w;
      } else taken.set(near.at, { w, sgn: Math.sign(dir) });
    }
    if (meta.foreign && meta.t === 'rates') acc.topics.usd = (acc.topics.usd ?? 0) + dir * 0.6 * w;   // US-Zinsen stärken den Dollar
    acc.topics[meta.t] = (acc.topics[meta.t] ?? 0) + dir * w;
    if (near && !near.idiom) dirSpans.push({ at: near.at, len: near.len, sgn: Math.sign(near.dir) });
    for (let k = 0; k < h.len; k++) used.add(h.i + k);
    // Das Richtungswort einer Krypto-Meldung („Bitcoin bricht ein“) ist keine Aussage über die Börse insgesamt
    if (meta.t === 'crypto' && near) for (let k = 0; k < near.len; k++) used.add(near.at + k);
    acc.reasons.push({ topic: meta.t, v: dir * w, text: `${TOPICS[meta.t]} ${DIR_LABEL(dir)}${near ? ` („${toks.slice(h.i, h.i + h.len).join(' ')} … ${near.word}“)` : ` („${toks.slice(h.i, h.i + h.len).join(' ')}“)`}${m.neg || near?.neg || rev >= 0 ? ' · verneint' : ''}${stall ? ' · stockt' : ''}` });
  }

  // Unternehmenskennzahlen mit Richtung („senkt Prognose“, „Aktie steigt“)
  for (const h of scan(toks, KPI)) {
    if ([...Array(h.len).keys()].some((k) => used.has(h.i + k))) continue;
    const near = directionNear(toks, h.i, h.len, ups, downs, { conflict: false });
    if (!near || near.crosses) continue;   // „Chip-Engpass entspannt sich – Autobauer melden Rekordabsatz“
    const v = clamp1(near.dir) * h.e.v * weight;
    acc.mood += v;
    acc.hits++;
    for (let k = 0; k < h.len; k++) used.add(h.i + k);
    acc.reasons.push(`„${toks.slice(h.i, h.i + h.len).join(' ')} … ${near.word}“ ${v > 0 ? '+' : '−'}${near.neg ? ' (verneint)' : ''}`);
  }

  // Stimmungswörter
  for (const h of scan(toks, MOOD)) {
    if (used.has(h.i)) continue;
    if (dirSpans.some((d) => h.i >= d.at && h.i < d.at + d.len && d.sgn !== Math.sign(h.e.v))) continue;   // „wächst langsamer“
    const m = modifier(toks, h.i);
    const rev = reversedAt(toks, h.i, h.len);
    if (rev >= 0) { m.neg = !m.neg; used.add(rev); }
    const stall = stalled(toks, h.i, h.len, stalls);
    const v = h.e.v * m.f * (m.neg ? -0.7 : 1) * (stall ? -STALL_DAMP : 1) * weight;
    acc.mood += v;
    acc.hits++;
    for (let k = 0; k < h.len; k++) used.add(h.i + k);
    acc.reasons.push(`„${toks.slice(h.i, h.i + h.len).join(' ')}“ ${v > 0 ? '+' : '−'}${m.neg ? ' (verneint)' : ''}${stall ? (h.e.v > 0 ? ' (stockt)' : ' (endet)') : ''}`);
  }

  // Branchen
  // Branchen – auch in den Teilen von Bindestrich-Wörtern („Commerzbank-Aktie“, „KI-Nachfrage“); je Branche zählt die ergiebigere Zerlegung
  const parts = tokenize(text, { split: true });
  const sec = (list) => { const o = {}; for (const h of scan(list, SECTOR_LEX)) o[h.e.v] = (o[h.e.v] ?? 0) + weight; return o; };
  const a = sec(toks), b = sec(parts);
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) acc.sectorScore[k] = (acc.sectorScore[k] ?? 0) + Math.max(a[k] ?? 0, b[k] ?? 0);
  if (toks.some(isAnchor) || parts.some(isAnchor)) acc.anchor = true;
  acc.surprise ||= toks.some((t) => t.startsWith('überrasch') || t.startsWith('unerwartet'));
}

// Echter Krypto-Bezug (Bitcoin, Kryptowährung, Coin, Blockchain …) – nur dann bewegt eine Meldung den WiboCoin direkt
const CRYPTO_LEX = ['bitcoin*', 'krypto*', '*krypto*', 'coin', 'coins', '*coin', '*coins', 'blockchain*', 'ethereum', 'ether', 'btc', 'stablecoin*', 'wibocoin*', 'nft*'].map(compile);
/** Nennt der Text Kryptowährungen? (auch in Bindestrich-Wörtern: „Krypto-Börse“, „Bitcoin-ETF“) */
export function mentionsCrypto(text) {
  const toks = tokenize(text, { split: true });
  return toks.some((_, i) => CRYPTO_LEX.some((c) => c.test(toks, i)));
}

// Gas- bzw. Energiebezug in der Überschrift – sonst wirkt ein vom Sprachmodell zugeschriebenes Gas-Thema nur halb (economy.js)
const GAS_LEX = ['gas', 'gase', 'gasmarkt*', 'gaspreis*', '*gaspreis*', 'gasspeicher*', 'gasliefer*', 'gasversorg*', 'gasumlage*', 'gasmangel*', 'gasimport*',
  'erdgas*', 'flüssiggas*', 'lng*', 'pipeline*', 'speicherfüllstand*', 'heizkosten', 'energiepreis*', '*energiepreis*', 'strompreis*', '*strompreis*', 'energiekrise*'].map(compile);
/** Nennt der Text Erdgas, Gasspeicher, Flüssiggas oder Energiepreise? */
export function mentionsGas(text) {
  const toks = tokenize(text, { split: true });
  return toks.some((_, i) => GAS_LEX.some((c) => c.test(toks, i)));
}

/** Regelbasierte Auswertung einer Meldung; opts.source = Standardregion der Quelle (feeds.js, nur echte Meldungen) */
export function analyze(title, desc = '', { source = null } = {}) {
  const acc = { mood: 0, hits: 0, topics: {}, sectorScore: {}, reasons: [], background: [], anchor: false, surprise: false };
  analyzePart(title, 1, acc);
  if (desc) {
    const titleCrypto = acc.topics.crypto !== undefined || mentionsCrypto(title);
    analyzePart(String(desc).slice(0, 600), 0.5, acc);
    // Krypto nur, wenn die Überschrift davon handelt – nicht, weil ein Marktbericht im Anrisstext nebenbei den Bitcoin erwähnt
    if (!titleCrypto && acc.topics.crypto !== undefined) {
      delete acc.topics.crypto;
      acc.reasons = acc.reasons.filter((r) => r.topic !== 'crypto');
    }
  }

  const topics = {};
  for (const [k, v] of Object.entries(acc.topics)) if (Math.abs(v) >= 0.15) topics[k] = Math.round(clamp1(v * 0.7) * 100) / 100;
  const reasons = netReasons(acc.reasons, topics);
  // Stimmung = Stimmungswörter + Themen gewichtet mit ihrer Wirkung auf die Börse
  let raw = acc.mood * 0.45;
  for (const [k, v] of Object.entries(topics)) raw += v * TOPIC_POLARITY[k] * 0.6;
  let sentiment = clamp1(Math.tanh(raw));
  const sectors = Object.entries(acc.sectorScore).filter(([, v]) => v >= 1).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
  // Energiebranche profitiert von teurem Öl, Rüstung von Krisen: Branchen ergänzen
  if (((topics.oil ?? 0) !== 0 || (topics.gas ?? 0) !== 0) && !sectors.includes('energy')) sectors.push('energy');
  if ((topics.risk ?? 0) > 0.3 && !sectors.includes('defense') && acc.sectorScore.defense) sectors.push('defense');
  // Branchen, die bei einem Thema gegen den Markt laufen (Rüstung bei Krisen, Energie bei teurem Öl, Banken bei steigenden Zinsen)
  const sectorImpact = {};
  if (sectors.includes('defense') && topics.risk) sectorImpact.defense = clamp1(topics.risk * 0.8);
  // Energie bei teurem Öl oder Gas (Versorger, Förderer)
  if (sectors.includes('energy') && (topics.oil || topics.gas)) sectorImpact.energy = clamp1((topics.oil ?? 0) * 0.7 + (topics.gas ?? 0) * 0.5 + (acc.mood > 0 ? 0.1 : 0));
  if (sectors.includes('banks') && topics.rates) sectorImpact.banks = clamp1(topics.rates * 0.4);
  // Zölle treffen Industrie und Autobauer stärker als den Markt („USA verhängen Zölle auf EU-Autos“)
  for (const sec of ['auto', 'industry']) if (sectors.includes(sec) && (topics.tariffs ?? 0) >= 0.3) sectorImpact[sec] = clamp1(Math.min(sentiment, 0) - topics.tariffs * 0.5);
  const relevant = Object.keys(topics).length > 0 || (acc.hits > 0 && (sectors.length > 0 || acc.anchor));
  if (!relevant) sentiment = 0;
  const strength = relevant ? Math.min(1, 0.35 + 0.15 * (acc.hits + Object.keys(topics).length) + (acc.surprise ? 0.2 : 0)) : 0;
  const res = {
    sentiment: Math.round(sentiment * 100) / 100, sectors: sectors.filter((s) => SECTORS[s]), sectorImpact, topics, strength: Math.round(strength * 100) / 100,
    relevant, surprise: acc.surprise, reasons: reasons.slice(0, 6), by: 'regeln',
  };
  const out = toHome(res, { title, desc, source });
  // Einordnung in einem Satz vor den Fundstellen (wie das Feld „reason“ des Sprachmodells), aus dem Offline-Korpus
  const satz = out.relevant ? einordnung(out, title) : null;
  if (satz) { out.reasons = [satz, ...out.reasons].slice(0, 6); out.lead = true; }
  return out;
}

/**
 * Fundstellen der Themen zusammenfassen: Widersprechen sich Fundstellen desselben Themas („Krisenrisiko ↑ … / Krisenrisiko ↓ …“),
 * bleibt eine – die stärkste in der Richtung, die am Ende gilt; fällt das Thema unter die Schwelle, keine. Gleichgerichtete
 * Fundstellen bleiben. Ergebnis: Texte in der ursprünglichen Reihenfolge.
 */
function netReasons(list, topics) {
  const byTopic = {};
  for (const r of list) if (typeof r === 'object') (byTopic[r.topic] ??= []).push(r);
  const keep = new Set();
  for (const [k, rs] of Object.entries(byTopic)) {
    const mixed = rs.some((r) => r.v > 0) && rs.some((r) => r.v < 0);
    if (!mixed) { for (const r of rs) keep.add(r); continue; }
    const net = topics[k] ?? 0;
    if (!net) continue;
    const best = rs.filter((r) => Math.sign(r.v) === Math.sign(net)).sort((a, b) => Math.abs(b.v) - Math.abs(a.v))[0];
    if (best) keep.add({ ...best, text: `${best.text} · überwiegt`, at: rs[0] });
  }
  const out = [];
  for (const r of list) {
    if (typeof r !== 'object') { out.push(r); continue; }
    if (keep.has(r)) { out.push(r.text); continue; }
    for (const x of keep) if (x.at === r) out.push(x.text);   // zusammengefasste Fundstelle an der Stelle der ersten
  }
  return out;
}

/** Ein Satz zur Wirkung auf Wiborien aus Thema, Stimmung, Branche und Region (Gebiet A, newsAnalyse.einordnung) oder null */
export function einordnung(res, seed = '') {
  const top = Object.entries(res.topics ?? {}).filter(([k]) => TOPICS[k]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
  const s = res.sentiment ?? 0;
  const data = {
    stimmung: s > 0.1 ? 'gut' : s < -0.1 ? 'schlecht' : 'neutral', thema: top ? top[0] : '', richtung: top && top[1] < 0 ? 'ab' : 'auf',
    // nur eine Branche nennen, die die Meldung auch bewegt (eigene Branchenwirkung oder deutliche Stimmung)
    ...namedSector(res), fern: (res.home ?? 1) < 0.5, region: res.region ?? 'inland',
  };
  return offRender(null, 'newsAnalyse.einordnung', data, { seed: String(seed), key: String(seed), memo: false, day: 0, now: 0 })?.text ?? null;
}

/** Branche für den Einordnungssatz: die erste, auf die die Meldung spürbar wirkt → { branche, sektor } (leer, wenn keine) */
function namedSector(res) {
  const s = res.sentiment ?? 0;
  // res.moved: die Branchen sind schon die tatsächlich bewegten (game.addNews)
  const sec = (res.sectors ?? []).find((k) => SECTORS[k] && (res.moved || Math.abs(res.sectorImpact?.[k] ?? s) >= 0.1));
  return { branche: sec ? SECTORS[sec].name : '', sektor: sec ?? '' };
}

// ------------------------------------------------------------ Region: Wirkung auf Wiborien
// Wiborien ist eine mittelgroße europäische Exportwirtschaft im Euro-Raum. Eine Meldung über den US-Arbeitsmarkt oder eine
// Chipfabrik in Arizona bewegt den Markt des Landes der Meldung – in Wiborien kommt davon nur ein Teil an. Jede Auswertung
// bekommt deshalb eine Region (Herkunft bzw. Wirkungsort) und einen Übertragungsfaktor:
//   inland 1      – Wiborien selbst (in echten Meldungen: Deutschland, Bundesregierung, Dax …)
//   europa 0,8    – Euro-Raum und Nachbarn: gemeinsamer Markt und gemeinsame Notenbank, aber nicht die eigene Volkswirtschaft
//   welt 0,7      – global wirksame Ereignisse (Weltwirtschaft, Welthandel, Konflikte zwischen USA und China)
//   usa/asien 0,35 – Binnenthemen anderer großer Volkswirtschaften: wirken nur über Exportnachfrage und Stimmung
// Themen werden unterschieden: Weltmarktpreise (Öl, Gas, Gold, Dollar, Krypto), Krisenrisiko und Lieferketten wirken
// unabhängig vom Ort voll; Zinsen und Inflation des Euro-Raums sind „unsere“, US-Zinsen wirken über den Dollar;
// Zölle gegen Europa wirken voll, Zölle zwischen Dritten halb. Investitionen im Ausland sind für Wiborien kein Aufschwung.
export const REGIONS = { inland: 'Inland', europa: 'Europa', usa: 'USA', asien: 'Asien', welt: 'Weltmarkt' };
export const REGION_TRANSFER = { inland: 1, europa: 0.8, welt: 0.7, usa: 0.35, asien: 0.35 };
// Zinsen und Inflation: Euro-Raum = eigene Geldpolitik; ausländische Zinsen schwappen nur wenig auf heimische Renditen über
export const RATES_TRANSFER = { inland: 1, europa: 1, welt: 0.7, usa: 0.25, asien: 0.25 };
// Zölle zwischen Dritten treffen Wiborien über den Welthandel (Zölle gegen Europa: voll)
export const TARIFF_TRANSFER = { inland: 1, europa: 1, welt: 0.7, usa: 0.5, asien: 0.5 };
// Themen, die am Weltmarkt entstehen und daher überall gleich wirken
const GLOBAL_TOPICS = new Set(['oil', 'gas', 'gold', 'usd', 'crypto', 'risk', 'supply']);
// US-Zinsen → Dollar (wie das Regelwerk mit foreign: true)
const US_RATES_TO_USD = 0.6;

// Erkennung nur für echte Meldungen; im Spiel selbst bleiben Institutionen fiktiv
const REGION_WORDS = {
  inland: ['deutschland', 'deutschlands', 'deutsche', 'deutschen', 'deutscher', 'deutsches', 'bundesregierung', 'bundesbank', 'bundestag', 'bundesrat',
    'bundesagentur', 'bundeskanzler*', 'bundesminister*', 'bundesfinanzminister*', 'bundeswirtschaftsminister*', 'kanzler', 'kanzlerin', 'berlin', 'dax', 'mdax', 'sdax',
    'ifo*', 'destatis', 'wiborien*', 'wiborisch*', 'hierzulande', 'inland', 'inlands*',
    // Politik und Länder (Meldungen ohne Ländernamen: „CDU-Abweichler“, „Sachsen-Anhalt“, „Parteitag der Grünen“)
    'cdu', 'csu', 'spd', 'afd', 'fdp', 'bsw', 'landtag*', 'bundesland', 'bundesländer*', 'bundeswehr', 'bundespräsident*',
    'steinmeier', 'merz', 'bayern', 'baden-württemberg', 'nordrhein-westfalen', 'nrw', 'niedersachsen', 'hessen', 'sachsen', 'sachsen-anhalt',
    'thüringen', 'brandenburg', 'mecklenburg-vorpommern', 'schleswig-holstein', 'rheinland-pfalz', 'saarland', 'hamburg', 'bremen', 'münchen',
    'köln', 'frankfurt', 'stuttgart', 'düsseldorf', 'leipzig', 'dresden', 'hannover', 'papenburg', 'an der ems', 'bad ems', 'emsland*'],
  europa: ['europa', 'europas', 'europäisch*', 'eurozone', 'euroraum*', 'euroländer*', 'eurogruppe', 'brüssel', 'ezb', 'lagarde', 'eurostat', 'eukommission',
    'frankreich*', 'französisch*', 'paris', 'italien*', 'spanien*', 'österreich*', 'wien', 'schweiz*', 'niederlande', 'polen', 'benelux', 'großbritannien', 'britisch*',
    'london', 'atx', 'smi', 'belgien*', 'dänemark*', 'dänisch*', 'kopenhagen', 'schweden*', 'schwedisch*', 'norwegen*', 'finnland*', 'irland*',
    'portugal*', 'azoren', 'griechenland*', 'tschechien*', 'ungarn*', 'rumänien*', 'bulgarien*', 'kroatien*', 'serbien*', 'slowakei', 'zypern*',
    'nordzypern', 'baltikum', 'litauen', 'lettland', 'estland', 'macron', 'meloni', 'le pen', 'von der leyen', 'kallas', 'eu-kommission',
    'eu-parlament', 'europaparlament*', 'nato', 'russland*', 'russisch*', 'moskau', 'kreml', 'putin', 'ukraine*', 'ukrainisch*', 'kiew', 'selenskyj',
    'belarus', 'türkei', 'türkisch*', 'erdogan'],
  usa: ['usa', 'amerika', 'amerikas', 'amerikanisch*', 'vereinigte staaten', 'vereinigten staaten', 'washington', 'trump*', 'biden', 'fed', 'federal reserve',
    'usnotenbank*', 'powell', 'wall street', 'nasdaq', 'dow jones', 'weißen haus', 'weiße haus', 'kalifornien', 'texas', 'arizona', 'silicon valley', 'new york'],
  asien: ['china', 'chinas', 'chinesisch*', 'peking', 'shanghai', 'hongkong', 'japan*', 'tokio', 'südkorea*', 'korea*', 'taiwan*', 'indien*', 'asien*', 'asiatisch*',
    'indonesien*', 'vietnam*', 'thailand*', 'malaysia*', 'philippinen', 'singapur*', 'bangladesch*', '*asien'],
  welt: ['weltwirtschaft*', 'weltweit*', 'global*', 'welthandel*', 'weltmarkt*', 'weltkonjunktur', 'iwf', 'g7', 'g20', 'wto', 'weltbank', 'opec*',
    // übrige Welt: Nahost, Afrika, Lateinamerika, Ozeanien, Kanada
    'israel*', 'israelisch*', 'gaza*', 'gazastreifen', 'hamas', 'hisbollah', 'netanjahu', 'nahost*', 'nahen osten', 'naher osten', 'westjordanland',
    'libanon*', 'syrien*', 'iran*', 'iranisch*', 'teheran', 'irak*', 'saudi-arabien', 'saudi*', 'jemen', 'katar', 'emirate', 'ägypten*', 'afrika*', '*afrika',
    'afrikanisch*', 'nigeria', 'südafrika', 'kenia', 'sudan', 'äthiopien', 'lateinamerika*', 'südamerika*', 'brasilien*', 'argentinien*', 'mexiko*',
    'venezuela*', 'kolumbien*', 'chile*', 'peru', 'kuba', 'kanada*', 'kanadisch*', 'carney', 'australien*', 'australisch*', 'sydney', 'bondi',
    'neuseeland', 'pakistan*', 'afghanistan*', 'vereinte nationen', 'uno', 'un-sicherheitsrat'],
};
// Bindestriche: Die Regionssuche zerlegt „Baden-Württemberg“ in zwei Wörter (tokenize split), also auch die Muster
const REGION_LEX = Object.entries(REGION_WORDS).flatMap(([r, ws]) => ws.map((w) => ({ ...compile(w.replace(/-/g, ' ')), v: r })));
// Kurze Abkürzungen und doppeldeutige Wörter nur mit Großschreibung im Originaltext: „UN“ (nicht „Un-Wort“), „US“
// (nicht „US-Dollar“ als bloße Währungsangabe), „EU“, „Grünen“/„Grüne“ als Partei (nicht „grüne Anleihen“; am Satzanfang
// „Grüne“ nur ohne folgendes Hauptwort). Vor und nach dem Treffer darf kein Buchstabe und keine Ziffer stehen.
const REGION_CASE = [
  [/(?<![\p{L}\d])US(?![\p{L}\d])(?!-?\s?Dollar)/u, 'usa'],
  [/(?<![\p{L}\d])EU(?![\p{L}\d])/u, 'europa'],
  [/(?<![\p{L}\d])UN(?![\p{L}\d])/u, 'welt'],
  [/(?<![\p{L}\d])Grünen(?![\p{L}\d])/u, 'inland'],
  [/(?<![\p{L}\d])Grüne(?![\p{L}\d])(?!\s+\p{Lu})/u, 'inland'],
];
/** Regionen aller Treffer eines Textes (Lexikon und Großschreibungsregeln) */
function regionHits(text) {
  const out = hitsOf(text, REGION_LEX).map((e) => e.v);
  const raw = String(text ?? '');
  for (const [re, v] of REGION_CASE) if (re.test(raw)) out.push(v);
  return out;
}
const mentionsEurope = (text) => regionHits(text).some((v) => v === 'inland' || v === 'europa');
const US_RATES_LEX = ['fed', 'federal reserve', 'usnotenbank*', 'us notenbank*', 'us zentralbank*', 'powell'].map(compile);
const HOME_RATES_LEX = ['ezb', 'lagarde', 'bundesbank'].map(compile);
// Investitionen und Standortentscheidungen: im Ausland für die heimische Branche Standortkonkurrenz, kein Aufschwung
const INVEST_LEX = ['investiert', 'investieren', 'investition*', '*investition', '*investitionen', 'milliardeninvestition*', 'ansiedlung*', 'ansiedeln',
  'fabrik*', '*fabrik', '*fabriken', 'werk', 'werke', 'standort*', '*standort', 'verlagert*', 'verlagerung*', 'verlagern'].map(compile);

function hitsOf(text, list) {
  const toks = tokenize(text, { split: true }), out = [];
  for (let i = 0; i < toks.length; i++) for (const e of list) if (e.test(toks, i)) out.push(e);
  return out;
}
const mentions = (text, list) => hitsOf(text, list).length > 0;

/**
 * Region einer Meldung aus Schlagworten: Überschrift zuerst (der Anrisstext nur, wenn die Überschrift nichts verrät).
 * Inland vor Europa vor dem Ausland – eine Meldung, die Wiborien oder Europa nennt, betrifft es direkt („USA verhängen
 * Zölle auf EU-Autos“); USA und Asien zusammen = Weltmarkt. → { region, by: 'wort'|'standard' }
 * Die vollständige Reihenfolge mit Sprachmodell und Quelle steht bei resolveRegion.
 */
export function detectRegion(title, desc = '') {
  for (const text of [String(title ?? ''), String(desc ?? '').slice(0, 600)]) {
    const n = {};
    for (const v of regionHits(text)) n[v] = (n[v] ?? 0) + 1;
    if (!Object.keys(n).length) continue;
    const region = n.inland ? 'inland' : n.europa ? 'europa' : n.usa && n.asien ? 'welt' : n.usa ? 'usa' : n.asien ? 'asien' : 'welt';
    return { region, by: 'wort' };
  }
  return { region: 'inland', by: 'standard' };
}

/**
 * Region einer echten Meldung mit Herkunft. Reihenfolge (erste passende Stufe gilt):
 *   1. Schlagwort in der Überschrift            → by 'wort'
 *   2. Schlagwort im Anrisstext                 → by 'wort'
 *   3. Region aus der Antwort des Sprachmodells → by 'llm'   (nur, wenn die Auswertung ohnehin ein Modell nutzte)
 *   4. Standardregion der Quelle (feeds.js)     → by 'quelle'
 *   5. sonst Inland                             → by 'standard'
 * Schlagworte gehen dem Modell vor: Sie sind nachprüfbar, und das Modell ordnet Meldungen gern aus Sicht des Ortes ein,
 * über den berichtet wird („USA verhängen Zölle auf EU-Autos“ → usa). Ohne Schlagwort weiß das Modell aber oft mehr
 * („Apple meldet Rekordumsatz“ → usa). Für die Region allein wird das Modell nie gefragt.
 */
export function resolveRegion({ title = '', desc = '', llm = null, source = null } = {}) {
  const det = detectRegion(title, desc);
  if (det.by === 'wort') return det;
  const m = normRegion(llm);
  if (m) return { region: m, by: 'llm' };
  const q = REGION_TRANSFER[source] !== undefined ? source : null;
  if (q) return { region: q, by: 'quelle' };
  return det;
}

/** Region aus einer Modellantwort (auch übliche Schreibweisen) oder null */
export function normRegion(x) {
  const s = String(x ?? '').toLowerCase().trim();
  if (!s) return null;
  if (REGION_TRANSFER[s] !== undefined) return s;
  if (/^(de|deutschland|wiborien|heim|home|domestic|national)/.test(s)) return 'inland';
  if (/^(eu|euro|europe)/.test(s)) return 'europa';
  if (/^(us|amerika|america|nordamerika)/.test(s)) return 'usa';
  if (/^(china|asia|japan|taiwan|korea|indien|india)/.test(s) || s.includes('asien')) return 'asien';
  if (/^(welt|world|global|international)/.test(s)) return 'welt';
  return null;
}

/**
 * Wirkung auf Wiborien: Themen, Stimmung und Branchenwirkung nach Region gewichten (Regelwerk und Sprachmodell gleich).
 * ctx: { title, desc, region (vom Modell, optional), homeEffect (vom Modell, 0…1, optional – kann nur abschwächen),
 *        source (Standardregion der Quelle, optional, feeds.js) }
 * Ergebnis zusätzlich: region, regionBy ('wort'|'llm'|'quelle'|'standard', Reihenfolge bei resolveRegion),
 * home (Übertragungsfaktor der Stimmung, 0…1)
 */
export function toHome(res, { title = '', desc = '', region = null, homeEffect = null, source = null } = {}) {
  if (!res) return res;
  const { region: reg, by: regionBy } = resolveRegion({ title, desc, llm: region, source });
  const text = `${title} – ${String(desc ?? '').slice(0, 600)}`;
  const europe = mentionsEurope(text);
  let base = REGION_TRANSFER[reg];
  const he = homeEffect === null || homeEffect === undefined || homeEffect === '' ? NaN : Number(homeEffect);
  if (Number.isFinite(he)) base = Math.min(base, Math.max(0.1, Math.min(1, he)));
  // US-Notenbank: wirkt über den Dollar, nicht über die heimischen Zinsen – auch wenn eine europäische Quelle berichtet
  const usRates = mentions(text, US_RATES_LEX) && !mentions(text, HOME_RATES_LEX);
  const tf = (k) => {
    if (GLOBAL_TOPICS.has(k)) return 1;
    if (k === 'rates') return usRates ? RATES_TRANSFER.usa : RATES_TRANSFER[reg];
    if (k === 'inflation') return RATES_TRANSFER[reg];
    if (k === 'tariffs') return europe ? 1 : TARIFF_TRANSFER[reg];
    return base;   // growth, labor
  };
  const invest = res.relevant !== false && (reg === 'usa' || reg === 'asien') && !europe && mentions(title, INVEST_LEX);
  const raw = res.topics ?? {};
  const topics = {}, extra = [];
  for (const [k, v] of Object.entries(raw)) {
    let x = v * tf(k);
    if (invest && (k === 'growth' || k === 'labor') && x > 0) x = 0;   // Arbeitsplätze und Wachstum entstehen dort, nicht hier
    if (Math.abs(x) >= 0.05) topics[k] = Math.round(clamp1(x) * 100) / 100;
  }
  if (usRates && raw.rates) {
    const want = raw.rates * US_RATES_TO_USD;
    if (Math.abs(want) > Math.abs(topics.usd ?? 0)) topics.usd = Math.round(clamp1(want) * 100) / 100;
    extra.push('US-Notenbank: wirkt in Wiborien über den Dollar, kaum über die heimischen Zinsen');
  }
  // Stimmung: so stark übertragen wie das am stärksten übertragene deutliche Thema (Ölpreis aus Washington wirkt voll)
  let fs = base;
  for (const [k, v] of Object.entries(raw)) if (Math.abs(v) >= 0.3 && !(invest && (k === 'growth' || k === 'labor'))) fs = Math.max(fs, tf(k));
  let sentiment = (res.sentiment ?? 0) * fs;
  const sectorImpact = {};
  for (const [k, v] of Object.entries(res.sectorImpact ?? {})) sectorImpact[k] = Math.round(clamp1(v * fs) * 100) / 100;
  if (invest) {
    sentiment = Math.min(sentiment, 0.05);
    // Standortkonkurrenz: heimische Anbieter der Branche eher leicht im Nachteil, Zulieferer profitieren etwas – zusammen etwa neutral
    for (const sec of res.sectors ?? []) {
      const v = (res.sectorImpact?.[sec] ?? res.sentiment ?? 0) * base * 0.3 - 0.05;
      sectorImpact[sec] = Math.round(Math.max(-0.3, Math.min(0.05, v)) * 100) / 100;
    }
    extra.push(`Investition im Ausland (${REGIONS[reg]}): für Wiborien kaum Wirkung, eher Standortkonkurrenz`);
  }
  const reasons = res.reasons ?? [];
  return {
    ...res, sentiment: Math.round(clamp1(sentiment) * 100) / 100, topics, sectorImpact,
    reasons: [...reasons.slice(0, Math.max(1, 6 - extra.length)), ...extra].slice(0, 6),
    region: reg, regionBy, home: Math.round(Math.min(1, fs) * 100) / 100,
  };
}

// ------------------------------------------------------------ Ähnlichkeit (dieselbe Geschichte aus mehreren Quellen)
const STOP = new Set(['der', 'die', 'das', 'und', 'in', 'im', 'für', 'mit', 'von', 'auf', 'zu', 'den', 'dem', 'des', 'ein', 'eine', 'ist', 'sich', 'nach', 'bei', 'um', 'an', 'als', 'über', 'aus', 'wie', 'vor']);
export function fingerprint(title) { return [...new Set(tokenize(title).filter((t) => t.length > 2 && !STOP.has(t)).map((t) => t.slice(0, 6)))]; }
export function similarity(a, b) {
  if (!a?.length || !b?.length) return 0;
  const B = new Set(b);
  const inter = a.filter((x) => B.has(x)).length;
  return inter / (a.length + b.length - inter);
}

// ------------------------------------------------------------ Sprachmodell (optional)
const SYSTEM_PROMPT = `Du bewertest echte Nachrichtenmeldungen für ein Börsenspiel. Gib NUR ein JSON-Objekt zurück, ohne weiteren Text.
Bewerte die Wirkung auf die Börse von Wiborien (mittelgroße europäische Exportwirtschaft, Euro-Raum-artig, ähnlich Deutschland),
nicht auf den Markt des Landes der Meldung. Binnenthemen der USA oder Chinas (Arbeitsmarkt, Konjunktur, Investitionen dort) wirken
in Wiborien nur schwach; eine Fabrik im Ausland ist für Wiborien kein Aufschwung, eher Standortkonkurrenz. US-Notenbank → Dollar (usd),
nicht heimische Zinsen. Zölle gegen Europa treffen Wiborien voll. Ölpreis, Gaspreis, Kriege und Lieferketten wirken weltweit.
Felder:
- "region": woher die Meldung stammt bzw. wo sie wirkt – genau einer von "inland" (Deutschland/Wiborien), "europa" (EU, Euro-Raum, EZB, Nachbarländer),
  "usa", "asien" (China, Japan, Taiwan, Indien …), "welt" (global wirksam: Weltwirtschaft, Ölpreis, Welthandel).
- "homeEffect": Zahl von 0 bis 1 – wie stark die Meldung Wiborien betrifft (1 = direkt, 0.3 = Auslandsthema mit wenig Bezug).
- "relevant": true, wenn die Meldung für Aktien, Zinsen, Rohstoffe oder Währungen in Wiborien bedeutsam ist, sonst false.
- "sentiment": Zahl von -1 bis 1 – Wirkung auf die Börse von Wiborien insgesamt (negativ = Kurse fallen).
- "sectors": Liste aus ${Object.keys(SECTORS).map((k) => `"${k}"`).join(', ')} – nur direkt betroffene Branchen (höchstens 3).
- "sectorImpact": Objekt Branche → Zahl -1 bis 1 (Wirkung auf diese Branche, darf von "sentiment" abweichen).
- "topics": Objekt mit beliebig vielen der Schlüssel oil, gas, rates, inflation, usd, gold, risk, tariffs, labor, growth, crypto, supply, jeweils -1 bis 1.
  Vorzeichen: + bedeutet "mehr davon": oil = Ölpreis steigt, gas = Erdgaspreis steigt (auch: Gasspeicher leeren sich, Lieferungen stocken), rates = Zinsen steigen, inflation = Inflation steigt, usd = Dollar wird stärker,
  gold = Goldpreis steigt, risk = mehr Krisen-/Kriegsrisiko, tariffs = mehr Zölle/Handelsstreit/Exportkontrollen, labor = Arbeitsmarkt in Wiborien besser, growth = Konjunktur in Wiborien besser, crypto = Kryptowährungen steigen,
  supply = mehr Störungen der Lieferketten (Häfen, Seewege, Frachtraten, Engpässe).
  Nur Themen angeben, zu denen die Meldung wirklich etwas aussagt.
- "strength": 0 bis 1 – wie stark und überraschend die Nachricht ist (Routinemeldung 0.2, Paukenschlag 1).
- "reason": eine kurze deutsche Begründung der Wirkung auf Wiborien (höchstens 120 Zeichen), z. B. "US-Binnenthema, für Wiborien kaum relevant".
Nenne keine Unternehmensnamen in der Begründung.`;

export class LlmAnalyzer {
  constructor({ url, model, apiKey = '', timeoutMs = 20_000, noThink = true, minTokens = 600 }) {
    this.url = String(url).replace(/\/+$/, '');
    this.model = model;
    this.apiKey = apiKey;
    this.timeoutMs = timeoutMs;
    this.stats = { ok: 0, failed: 0, lastError: null, lastMs: 0, lastAt: 0 };
    this.jsonMode = true;
    this.noThink = noThink;
    this.extras = true;
    this.minTokens = Math.max(0, minTokens);
  }

  /** opts.source: Standardregion der Quelle – nur Rückfall für die Region, geht nicht an das Modell */
  async analyze(title, desc = '', { source = null } = {}) {
    const t0 = Date.now();
    try {
      const out = await this.#call(title, desc);
      const res = validate(out, { title, desc, source });
      if (!res) { const e = new Error('Antwort unbrauchbar'); e.unusable = true; throw e; }
      this.stats.ok++; this.stats.lastMs = Date.now() - t0; this.stats.lastAt = Date.now();
      return res;
    } catch (e) {
      this.stats.failed++; this.stats.lastError = String(e.message ?? e).slice(0, 200); this.stats.lastAt = Date.now();
      this.stats.lastUnusable = !!e.unusable || /unbrauchbar/.test(String(e.message));
      return null;
    }
  }

  #call(title, desc) {
    return this.#json([
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: `Überschrift: ${String(title).slice(0, 300)}\nText: ${String(desc ?? '').slice(0, 800)}` },
    ], 0);
  }

  /**
   * Allgemeine Anfrage mit JSON-Antwort (z. B. für die Rivalen). Liefert das geparste Objekt oder null;
   * Fehler landen in stats (eigene Zähler je Zweck über `bucket`).
   */
  async chat(messages, { temperature = 0.7, maxTokens = 400, bucket = null, rethrow = false, onRaw = null } = {}) {
    const st = bucket ?? this.stats;
    const t0 = Date.now();
    if (rethrow) return this.#json(messages, temperature, maxTokens, onRaw);
    try {
      const out = await this.#json(messages, temperature, maxTokens, onRaw);
      st.ok++; st.lastMs = Date.now() - t0; st.lastAt = Date.now();
      return out;
    } catch (e) {
      st.failed++; st.lastError = String(e.message ?? e).slice(0, 200); st.lastAt = Date.now();
      return null;
    }
  }

  /** onRaw(text): optional, bekommt den Rohtext der Antwort (Probelauf im Leitstand) */
  async #json(messages, temperature, maxTokens = 0, onRaw = null) {
    // Denkende Modelle (z. B. Qwen3) verbrauchen sonst das Tokenbudget mit <think>…</think> und liefern kein JSON:
    // Denken abschalten (Qwen-Schalter /no_think, chat_template_kwargs für vLLM/llama.cpp, think:false für Ollama)
    // und genug Platz für die Antwort lassen. Server, die die Zusatzfelder ablehnen, werden ohne sie erneut gefragt.
    const msgs = this.noThink ? messages.map((m, i) => (i === messages.length - 1 && m.role === 'user' ? { ...m, content: `${m.content}\n/no_think` } : m)) : messages;
    const body = { model: this.model, temperature, messages: msgs };
    if (maxTokens) body.max_tokens = Math.max(maxTokens, this.minTokens);
    if (this.jsonMode) body.response_format = { type: 'json_object' };
    if (this.noThink && this.extras) { body.chat_template_kwargs = { enable_thinking: false }; body.think = false; }
    const headers = { 'content-type': 'application/json' };
    if (this.apiKey) headers.authorization = `Bearer ${this.apiKey}`;
    const post = () => fetch(`${this.url}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(this.timeoutMs), redirect: 'error' });
    let res = await post();
    for (let i = 0; i < 2 && (res.status === 400 || res.status === 422); i++) {
      try { await res.body?.cancel(); } catch { /* egal */ }
      // manche Server kennen Zusatzfelder bzw. response_format nicht – schrittweise ohne erneut versuchen
      if (body.chat_template_kwargs || body.think !== undefined) { this.extras = false; delete body.chat_template_kwargs; delete body.think; }
      else if (this.jsonMode) { this.jsonMode = false; delete body.response_format; }
      else break;
      res = await post();
    }
    if (!res.ok) { try { await res.body?.cancel(); } catch { /* egal */ } throw new Error(`HTTP ${res.status}`); }
    const data = await readJsonCapped(res);
    const msg = data?.choices?.[0]?.message ?? {};
    const raw = contentText(msg.content);
    if (onRaw) { try { onRaw(raw); } catch { /* nur Anzeige */ } }
    let obj = extractJson(raw);
    // manche Server legen die Antwort bei Denkmodellen ins Feld reasoning_content/reasoning
    if (!obj) obj = extractJson(contentText(msg.reasoning_content ?? msg.reasoning));
    if (!obj) {
      const plain = stripThink(raw).trim();
      // Klartext statt JSON: als Text übernehmen – die Aufrufer prüfen ihn ohnehin
      if (plain && !/^[[{]/.test(plain)) return { text: plain, plain: true };
      const e = new Error(`kein JSON in der Antwort${raw ? ` (Anfang: „${raw.replace(/\s+/g, ' ').slice(0, 80)}“)` : ' (leer)'}${data?.choices?.[0]?.finish_reason === 'length' ? ' – Antwort abgeschnitten, Tokenlimit zu klein' : ''}`);
      e.unusable = true;
      throw e;
    }
    return obj;
  }
}

/** Inhalt einer Chat-Antwort als Text (String oder Liste von Teilen) */
function contentText(c) {
  if (c == null) return '';
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map((p) => (typeof p === 'string' ? p : p?.text ?? '')).join('');
  return String(c?.text ?? '');
}

/** Denkblöcke entfernen – auch einen nicht geschlossenen (abgeschnittenen) */
function stripThink(t) {
  let s = String(t ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '');
  const open = s.search(/<think>/i);
  if (open >= 0) s = s.slice(0, open);
  return s.replace(/^\s*<\/think>/i, '');
}

/** Kommas vor schließenden Klammern entfernen (nur außerhalb von Zeichenketten) */
function dropTrailingCommas(x) {
  let out = '', inStr = false, esc = false;
  for (let i = 0; i < x.length; i++) {
    const ch = x[i];
    if (inStr) { out += ch; if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') { inStr = true; out += ch; continue; }
    if (ch === ',' && /^\s*[}\]]/.test(x.slice(i + 1))) continue;
    out += ch;
  }
  return out;
}
/** Steuerzeichen (Zeilenumbruch, Tabulator) innerhalb von Zeichenketten schützen – JSON erlaubt sie dort nicht roh */
function escapeControls(x) {
  let out = '', inStr = false, esc = false;
  for (const ch of x) {
    if (inStr) {
      if (esc) { esc = false; out += ch; continue; }
      if (ch === '\\') { esc = true; out += ch; continue; }
      if (ch === '"') { inStr = false; out += ch; continue; }
      out += ch === '\n' ? '\\n' : ch === '\r' ? '' : ch === '\t' ? ' ' : ch;
      continue;
    }
    if (ch === '"') inStr = true;
    out += ch;
  }
  return out;
}
/** typografische Anführungszeichen als JSON-Zeichen („“ statt ""): nur, wenn das Objekt gar keine geraden Anführungszeichen hat */
function typoDelims(x) {
  if (x.includes('"')) return x;
  return x.replace(/([{,:\[]\s*)[\u201c\u201d\u201e]/g, '$1"').replace(/[\u201c\u201d](\s*[:,}\]])/g, '"$1');
}
const REPAIRS = [(x) => x, dropTrailingCommas, escapeControls, (x) => escapeControls(dropTrailingCommas(x)), (x) => escapeControls(dropTrailingCommas(typoDelims(x)))];
/**
 * Rettung eines Objekts mit genau einem Textfeld, dessen Wert ungeschützte Anführungszeichen enthält
 * ({"text": "Er sagte "gut" dazu"}): Wert vom ersten bis zum letzten Anführungszeichen nehmen.
 */
function salvageSingle(t) {
  const m = String(t).trim().match(/^\{\s*["\u201c\u201d]([A-Za-z_][\w]{0,30})["\u201c\u201d]\s*:\s*["\u201c\u201e]([\s\S]*)["\u201c\u201d]\s*,?\s*\}$/);
  if (!m || /"\s*,\s*"[A-Za-z_]\w*"\s*:/.test(m[2])) return null;
  let v = m[2].replace(/\\"/g, '"');
  try { v = JSON.parse(`"${v.replace(/\\(?!["\\/bfnrtu])/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n').replace(/\t/g, ' ')}"`); } catch { return null; }
  return { [m[1]]: v };
}

/**
 * Erstes vollständiges JSON-Objekt aus einem Modelltext holen (Codeblöcke, Text davor/danach, kleine Formfehler:
 * Komma am Ende, Zeilenumbruch in einer Zeichenkette, typografische Anführungszeichen als JSON-Zeichen, ungeschützte
 * Anführungszeichen in einem einzelnen Textfeld)
 */
export function extractJson(text) {
  const t = stripThink(text).replace(/```(?:json)?/gi, '');
  for (let start = t.search(/[{]/); start >= 0; start = t.indexOf('{', start + 1)) {
    let depth = 0, inStr = false, esc = false, closed = false;
    for (let i = start; i < t.length; i++) {
      const ch = t[i];
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) {
        closed = true;
        const cand = t.slice(start, i + 1);
        for (const fix of REPAIRS) {
          try { const o = JSON.parse(fix(cand)); if (o && typeof o === 'object' && !Array.isArray(o)) return o; } catch { /* nächster Versuch */ }
        }
        const o = salvageSingle(cand);
        if (o) return o;
        break;
      }
    }
    if (!closed) {
      // ungerade Zahl ungeschützter Anführungszeichen: die Klammer am Ende schließt das Objekt
      const end = t.lastIndexOf('}');
      if (end > start) { const o = salvageSingle(t.slice(start, end + 1)); if (o) return o; }
      // abgeschnittenes JSON-Objekt (Tokenlimit): kein inneres Teilobjekt (z. B. einen einzelnen Meilenstein) als Antwort nehmen
      if (/^\{\s*"/.test(t.slice(start))) return null;
    }
  }
  return null;
}

/**
 * Antwort des Sprachmodells streng prüfen und in das gemeinsame Format bringen. Mit ctx { title, desc, source } wird die
 * Wirkung auf Wiborien gewichtet (toHome): Region aus den Schlagworten, ohne Treffer aus "region" des Modells, dann aus der
 * Standardregion der Quelle (resolveRegion).
 */
export function validate(o, ctx = {}) {
  const res = validateRaw(o);
  return res && toHome(res, { title: ctx.title ?? '', desc: ctx.desc ?? '', region: o.region, homeEffect: o.homeEffect, source: ctx.source ?? null });
}

function validateRaw(o) {
  if (!o || typeof o !== 'object') return null;
  const num = (x) => (Number.isFinite(Number(x)) ? clamp1(Number(x)) : 0);
  const relevant = o.relevant !== false && String(o.relevant).toLowerCase() !== 'false';   // manche Modelle antworten mit "false" als Text
  const topics = {};
  for (const k of Object.keys(TOPICS)) { const v = num(o.topics?.[k]); if (Math.abs(v) >= 0.1) topics[k] = Math.round(v * 100) / 100; }
  const sectorImpact = {};
  for (const [k, v] of Object.entries(o.sectorImpact ?? {})) if (SECTORS[k]) sectorImpact[k] = Math.round(num(v) * 100) / 100;
  const sectors = [...new Set([].concat(o.sectors ?? []).map(String).filter((s) => SECTORS[s]))].slice(0, 3);
  if (!Number.isFinite(Number(o.sentiment))) return null;
  return {
    sentiment: relevant ? Math.round(num(o.sentiment) * 100) / 100 : 0, sectors, sectorImpact, topics: relevant ? topics : {},
    strength: relevant ? Math.max(0, Math.min(1, Number(o.strength) || 0.5)) : 0, relevant,
    reasons: o.reason ? [String(o.reason).replace(/[<>]/g, '').slice(0, 140)] : [], by: 'llm',
  };
}
