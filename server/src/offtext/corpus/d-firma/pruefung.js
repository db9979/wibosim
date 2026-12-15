// Gebiet D – Vorprüfung der Pressemitteilungen ohne Sprachmodell (firmai.js pressScan, Zweck firmpressecheck).
// Feste Muster entscheiden die Einschätzung (ok, kursaussage, prognose, unpassend – dieselben Kennwörter wie beim Modell);
// dieser Zweck schreibt die Begründung in einem Satz, nennt die Einschätzung ausdrücklich und das gefundene Merkmal als
// feste Beschreibung (nie Wörter aus der Mitteilung selbst). Nur ein Hinweis für die Spielleitung, keine Sperre.
// Daten: {flag, firma, merkmale: [Beschreibung], ok-Fall ohne Merkmale}
import { liste } from '../../de.js';
import { dice, firmName } from './beispiele.js';

const facts = (d) => `${JSON.stringify(d)} 100`;
/** feste Beschreibungen der Merkmale (firmai.js PRESS_SCAN liefert die Schlüssel) */
export const PRESSE_MERKMALE = {
  aktie: ['der Bezug auf Aktie und Kurs', 'den Bezug auf Aktie und Kurs'], anleger: 'die direkte Ansprache von Anlegern', rat: 'eine Formulierung wie eine Kaufempfehlung', wert: 'das Versprechen von Wertsteigerung',
  zukunft: 'die Ankündigung künftiger Gewinne', umsatz: ['ein Ausblick auf Umsatz oder Absatz', 'einen Ausblick auf Umsatz oder Absatz'], wachstum: 'ein festes Wachstumsversprechen',
  werbung: 'Werbesprache wie Rabatte oder Gewinnspiele', laut: 'durchgehende Großschreibung', zeichen: 'gehäufte Ausrufe- oder Sonderzeichen', wdh: 'auffällige Wortwiederholungen', leer: ['kaum verständlicher Text', 'kaum verständlichen Text'],
};
const FLAGS = { ok: [], kursaussage: ['aktie', 'anleger', 'rat', 'wert'], prognose: ['zukunft', 'umsatz', 'wachstum'], unpassend: ['werbung', 'laut', 'zeichen', 'wdh', 'leer'] };

const BEFUND = {
  text: ['<satz>'],
  wer: ['die Mitteilung von {firma}', 'die Pressemitteilung von {firma}', 'der Text von {firma}', 'die neue Mitteilung von {firma}'],
  Wer: ['Die Mitteilung von {firma}', 'Die Pressemitteilung von {firma}', 'Der Text von {firma}', 'Die neue Mitteilung von {firma}'],
  wer_dat: ['der Mitteilung von {firma}', 'der Pressemitteilung von {firma}', 'dem Text von {firma}', 'der neuen Mitteilung von {firma}'],
  satz: [
    { if: 'flag=="ok"', t: [
      'Unbedenklich: <Wer> [bleibt sachlich|berichtet sachlich|informiert nüchtern] und [enthält|macht] [keine Aussage zum Kurs und keine Prognose|weder Kursaussagen noch Prognosen|keine versteckte Kursaussage].',
      '[Keine Bedenken|Nichts zu beanstanden|In Ordnung]: <Wer> [kommt ohne Kursaussage und Prognose aus|meidet Kurs und Zukunftszahlen|bleibt bei Tatsachen aus dem Betrieb].',
      '<Wer> [wirkt|ist] unbedenklich – [sachlich, ohne Kursaussage, ohne Prognose|kein Wort zum Kurs, keine Zukunftszahlen|eine nüchterne Mitteilung ohne Versprechen an Anleger].',
      '[Die Regeln finden nichts|Kein Muster schlägt an|Die Musterprüfung bleibt still]: <Wer> [ist unbedenklich|gilt als unbedenklich|geht als unbedenklich durch].',
    ] },
    { if: 'flag=="kursaussage"', t: [
      'Versteckte Kursaussage: [In|Bei] <wer_dat> [findet die Musterprüfung|erkennen die Regeln|melden die Muster] {mA}.',
      '[Möglicherweise eine versteckte Kursaussage|Verdacht auf eine versteckte Kursaussage|Vorsicht, versteckte Kursaussage]: <Wer> [enthält|zeigt] {mA}.',
      '<Wer> [klingt nach|wirkt wie|grenzt an] einer versteckten Kursaussage – [auffällig:|gefunden:|laut Musterprüfung:] {m}.',
      '[Die Musterprüfung meldet|Die Regeln melden|Gemeldet wird] eine versteckte Kursaussage bei {firma}: {m}.',
    ] },
    { if: 'flag=="prognose"', t: [
      'Prognose: [In|Bei] <wer_dat> [findet die Musterprüfung|erkennen die Regeln|melden die Muster] {mA}.',
      '[Möglicherweise eine Prognose|Verdacht auf eine Prognose|Vorsicht, Prognose]: <Wer> [enthält|zeigt] {mA}.',
      '<Wer> [klingt nach|wirkt wie|grenzt an] einer Prognose – [auffällig:|gefunden:|laut Musterprüfung:] {m}.',
      '[Die Musterprüfung meldet|Die Regeln melden|Gemeldet wird] eine Prognose bei {firma}: {m}.',
    ] },
    { if: 'flag=="unpassend"', t: [
      'Unpassend: [In|Bei] <wer_dat> [findet die Musterprüfung|erkennen die Regeln|melden die Muster] {mA}.',
      '[Möglicherweise unpassend|Wohl unpassend|Vorsicht, unpassend]: <Wer> [enthält|zeigt] {mA}.',
      '<Wer> [wirkt|ist] unpassend für eine Pressemitteilung – [auffällig:|gefunden:|laut Musterprüfung:] {m}.',
      '[Die Musterprüfung meldet|Die Regeln melden|Gemeldet wird] einen unpassenden Text bei {firma}: {m}.',
    ] },
  ],
};

export const PRUEFUNG = {
  'firmpressecheck.befund': {
    llm: 'firmpressecheck', label: 'Vorprüfung Pressemitteilung: Begründung ohne Sprachmodell', len: [40, 200],
    check: { facts },
    vars(d) {
      const ms = (d.merkmale ?? []).map((k) => PRESSE_MERKMALE[k]).filter(Boolean).slice(0, 2);
      const fall = (i) => (ms.length ? liste(ms.map((x) => (Array.isArray(x) ? x[i] : x))) : ['ein auffälliges Muster', 'ein auffälliges Muster'][i]);
      return { flag: Object.hasOwn(FLAGS, d.flag) ? d.flag : 'ok', m: fall(0), mA: fall(1) };
    },
    rules: BEFUND,
    beispiel(i) {
      const d = dice(i, 'pressecheck');
      const flag = d.one(['ok', 'ok', 'kursaussage', 'prognose', 'unpassend']);
      return { flag, firma: firmName(d), merkmale: d.some(FLAGS[flag], d.int(1, 2)) };
    },
  },
};
