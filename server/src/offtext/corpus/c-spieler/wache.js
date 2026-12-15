// Gebiet C – Watchlist-Hinweise (watchalerts.js): kurzer Text zu einem Produkttermin am nächsten Handelstag und zum
// Einstieg eines aktivistischen Investors. Nur Termin, Anteil und Fundstelle; keine Bewertung, keine Prognose.
import { dice, FIRMEN, nf } from './beispiele.js';
import { FORBID } from './forbid.js';

const J = (x) => JSON.stringify(x);

const PRODUKT = {
  text: ['<p1>[?chance: <p2>]'],
  p1: [
    '[Der Termin|Der Termin für „{produkt}“|Der Termin ({label})] steht [im Kalender und auf der Wertpapierseite|im Kalender, Einzelheiten auf der Wertpapierseite von {firma}|auf der Wertpapierseite von {firma} und im Kalender][?!chance:.][?chance:]',
    '[„{produkt}“ von {firma}|{label} bei {firma}|Bei {firma} der Termin „{produkt}“]: [Einzelheiten im Kalender und auf der Wertpapierseite|alles Weitere im Kalender und auf der Wertpapierseite|der Kalender und die Wertpapierseite haben die Einzelheiten][?!chance:.][?chance:]',
  ],
  p2: [
    '– [die angegebene Erfolgschance liegt bei|als Erfolgschance nennt die Wertpapierseite|Erfolgschance laut Wertpapierseite:] {chance}.',
    '– [Erfolgschance|Wahrscheinlichkeit eines Erfolgs|Chance auf Erfolg]: {chance}.',
  ],
};

const AKTIVIST = {
  text: ['<a1>'],
  a1: [
    { if: 'anteil', t: [
      '{investor} [hält jetzt|meldet|kommt auf] {anteil} an {firma}[ und will mitreden| – der Name steht im Aktionärsregister| – Einzelheiten auf der Wertpapierseite|].',
      '[Anteil|Gemeldeter Anteil|Beteiligung] von {investor} an {firma}: {anteil}[ – mehr auf der Wertpapierseite| – so steht es in der Pflichtmitteilung|].',
    ] },
    { if: '!anteil', t: ['{investor} ist [bei {firma} eingestiegen|neu im Aktionärskreis von {firma}|jetzt an {firma} beteiligt][ – Einzelheiten auf der Wertpapierseite| – der Anteil ist noch nicht gemeldet|].'] },
  ],
};

const INVESTOREN = ['Brandung Capital Partners', 'Leuchtfeuer Aktionärsfonds', 'Kontor Activist Value', 'Hafenkran Beteiligungen', 'Nordsund Stewardship', 'Talwind Opportunities'];
const PRODUKTE = ['Kestrel 3', 'Nova X', 'Polaris Pro', 'Aurin Mini', 'Wellenbrecher 2', 'Lotse Plus', 'Fjord One', 'Silbermöwe S'];

export const WACHE = {
  /** Produkttermin morgen. Daten: {firma, label („Produktvorstellung“), produkt, chance („60 %“)|null} */
  'watch.produkt': {
    label: 'Watchlist: Produkttermin', llm: 'watchProdukt', len: [30, 260],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => ({ chance: d.chance ?? null }),
    rules: PRODUKT,
    beispiel(i) {
      const d = dice(i, 'wp');
      return { firma: d.one(FIRMEN).name, label: d.one(['Produktvorstellung', 'Zulassungsentscheid', 'Marktstart', 'Studienergebnis', 'Produkttermin']), produkt: d.one(PRODUKTE), chance: d.r() < 0.7 ? `${d.int(20, 90)} %` : null };
    },
  },
  /** Aktivist steigt ein. Daten: {firma, investor, anteil („5,2 %“)|null} */
  'watch.aktivist': {
    label: 'Watchlist: Aktivist', llm: 'watchAktivist', len: [20, 240],
    check: { facts: (d) => J(d), forbid: [FORBID[1]] },
    vars: (d) => ({ anteil: d.anteil ?? null }),
    rules: AKTIVIST,
    beispiel(i) {
      const d = dice(i, 'wa');
      return { firma: d.one(FIRMEN).name, investor: d.one(INVESTOREN), anteil: d.r() < 0.85 ? `${nf(d.num(1, 15, 1), 1)} %` : null };
    },
  },
};
