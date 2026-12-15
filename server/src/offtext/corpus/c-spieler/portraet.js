// Gebiet C – Firmenporträt: Analystenfazit aus den Zahlen der Porträtseite (portrait.js fazitDaten).
// Nur Einordnung der Kennzahlen, die auf der Seite stehen; keine Empfehlung, kein Kursziel, kein Blick auf künftige Kurse
// (forbid.js und portrait.js ADVICE_RE). Der Schlusssatz stellt klar, dass es keine Anlageberatung ist.
import { dice, FIRMEN, nf } from './beispiele.js';
import { FORBID } from './forbid.js';

const J = (x) => JSON.stringify(x);
const pc = (x, d = 1) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${nf(Math.abs(x), d)} %`;

const FAZIT = {
  text: ['[?!notiert:<delist> ]<bew>[?wachs: <umsatz>][?marge & !wachs: <margeSatz>][?rating: <bon>][?quartal: <quart>][?div: <dividende>][?risiko: <risk>] <schluss>'],
  delist: ['{firma} wird nicht mehr an der Börse notiert ({rueckzug}); [die Zahlen beschreiben den letzten Stand|alle Werte zeigen den Stand vor dem Rückzug|die Einordnung bezieht sich auf den letzten Handelstag].'],
  // ---- Bewertung
  bew: [
    { if: 'hasKgv & hoeher', t: [
      '[Mit einem KGV von {kgv}|Bei einem KGV von {kgv}|Mit {kgv} als KGV] ist {firma} [höher bewertet als|teurer bewertet als|anspruchsvoller bewertet als] die Branche (typisch {branchenKgv})[ – <hoeherZus>|; <hoeherZus>|].',
      '[Das KGV von {firma} liegt bei {kgv}|{firma} kommt auf ein KGV von {kgv}], [über dem Branchenüblichen von {branchenKgv}|und damit über den typischen {branchenKgv} der Branche|deutlich oberhalb des Branchenwerts von {branchenKgv}][ – <hoeherZus>|].',
      '{firma} ist [höher|teurer] bewertet als die Branche: [Das KGV liegt bei {kgv}|Einem KGV von {kgv}] [gegenüber typischen {branchenKgv}|stehen typische {branchenKgv} gegenüber][ – <hoeherZus>|].',
      'Je Euro Gewinn ist {firma} teurer als in der Branche üblich: KGV {kgv} gegenüber {branchenKgv}.',
      'Gemessen am Gewinn ist {firma} [anspruchsvoll|eher teuer] bewertet – [KGV {kgv}, Branche {branchenKgv}|ein KGV von {kgv} bei typischen {branchenKgv} in der Branche].',
      'Im Branchenvergleich [fällt|sticht] {firma} beim KGV [nach oben aus|heraus]: {kgv} statt typischer {branchenKgv}[ – <hoeherZus>|].',
    ] },
    { if: 'hasKgv & niedriger', t: [
      '[Mit einem KGV von {kgv}|Bei einem KGV von {kgv}|Mit {kgv} als KGV] ist {firma} [niedriger bewertet als|günstiger bewertet als|zurückhaltender bewertet als] die Branche (typisch {branchenKgv})[ – <niedrigZus>|; <niedrigZus>|].',
      '[Das KGV von {firma} liegt bei {kgv}|{firma} kommt auf ein KGV von {kgv}], [unter dem Branchenüblichen von {branchenKgv}|und damit unter den typischen {branchenKgv} der Branche|klar unterhalb des Branchenwerts von {branchenKgv}][ – <niedrigZus>|].',
      '{firma} ist [niedriger|günstiger] bewertet als die Branche: [KGV {kgv} gegenüber typischen {branchenKgv}|ein KGV von {kgv}, wo die Branche bei {branchenKgv} liegt][ – <niedrigZus>|].',
      'Gemessen am Gewinn ist {firma} [zurückhaltend|eher günstig] bewertet – [KGV {kgv}, Branche {branchenKgv}|ein KGV von {kgv} bei typischen {branchenKgv} in der Branche].',
      'Im Branchenvergleich liegt {firma} beim KGV [unten|am unteren Rand]: {kgv} statt typischer {branchenKgv}[ – <niedrigZus>|].',
      'Je Euro Gewinn ist {firma} günstiger als in der Branche üblich: KGV {kgv} gegenüber {branchenKgv}.',
    ] },
    { if: 'hasKgv & aehnlich', t: [
      '[Mit einem KGV von {kgv}|Bei einem KGV von {kgv}] ist {firma} [ähnlich bewertet wie|etwa so bewertet wie|im Rahmen] die Branche (typisch {branchenKgv})[ – <aehnZus>|].',
      '[Das KGV von {firma} liegt bei {kgv}|{firma} kommt auf ein KGV von {kgv}], [nah am Branchenwert von {branchenKgv}|kaum entfernt von den typischen {branchenKgv} der Branche|im Bereich des Branchenüblichen ({branchenKgv})][ – <aehnZus>|].',
      '{firma} ist bewertet wie die Branche: KGV {kgv}, typisch sind {branchenKgv}[ – <aehnZus>|].',
      'Gemessen am Gewinn liegt {firma} im Rahmen – [KGV {kgv}, Branche {branchenKgv}|ein KGV von {kgv} bei typischen {branchenKgv}].',
      'Im Branchenvergleich fällt {firma} beim KGV nicht auf: {kgv} gegenüber typischen {branchenKgv}[ – <aehnZus>|].',
    ] },
    { if: '!hasKgv & keinGewinn', t: ['[In den letzten vier Quartalen stand bei {firma} unter dem Strich kein Gewinn|{firma} hat in den letzten vier Quartalen keinen Gewinn ausgewiesen|Über vier Quartale blieb bei {firma} kein Gewinn übrig], [ein KGV lässt sich nicht bilden|deshalb gibt es kein KGV|die Bewertung über das KGV entfällt].'] },
    { if: '!hasKgv & !keinGewinn', t: ['[Für {firma} fehlt ein Branchenvergleich beim KGV|Einen KGV-Vergleich mit der Branche gibt es für {firma} nicht|Beim KGV lässt sich {firma} nicht sinnvoll mit der Branche vergleichen][ – die übrigen Zahlen zählen mehr|; der Blick geht auf die übrigen Kennzahlen|].'] },
  ],
  hoeherZus: ['der Markt rechnet hier mit mehr', 'die Erwartungen sind entsprechend hoch', 'ein Aufschlag gegenüber den Wettbewerbern', 'Anleger zahlen mehr je Euro Gewinn'],
  niedrigZus: ['ein Abschlag gegenüber den Wettbewerbern', 'Anleger zahlen weniger je Euro Gewinn', 'die Erwartungen sind gedämpfter', 'der Markt ist hier zurückhaltender'],
  aehnZus: ['kein auffälliger Auf- oder Abschlag', 'unauffällig im Vergleich', 'im Gleichschritt mit der Branche', 'ein durchschnittliches Bild'],
  // ---- Umsatz und Marge
  umsatz: [
    { if: 'flat', t: ['[{umsatzArt} der letzten vier Quartale [?plural:liegen][?!plural:liegt]|Bei {firma} [?plural:liegen][?!plural:liegt] {umsatzKlein} der letzten vier Quartale] [etwa auf dem Niveau der vier Quartale davor|ungefähr auf Vorjahreshöhe|kaum verändert gegenüber den vier Quartalen davor][?marge:, [die Nettomarge beträgt {marge}|bei einer Nettomarge von {marge}|als Nettomarge bleiben {marge}]].'] },
    { if: 'up', t: [
      '[{umsatzArt} der letzten vier Quartale [?plural:liegen][?!plural:liegt]|Bei {firma} [?plural:liegen][?!plural:liegt] {umsatzKlein} der letzten vier Quartale|Für {firma} [?plural:stehen][?!plural:steht] {umsatzKlein} der letzten vier Quartale] {wachstum} [über dem Wert der vier Quartale davor|höher als in den vier Quartalen davor|über dem Vorjahreszeitraum][?marge:, [die Nettomarge beträgt {marge}|bei einer Nettomarge von {marge}|als Nettomarge bleiben {marge}]].',
      '[Beim Geschäftsvolumen|Im Vergleich der Jahresscheiben|Auf vier Quartale gerechnet] wächst {firma} um {wachstum}[?marge:[; die Nettomarge liegt bei {marge}|, und von jedem Euro bleiben netto {marge}]].',
    ] },
    { if: 'down', t: [
      '[{umsatzArt} der letzten vier Quartale [?plural:liegen][?!plural:liegt]|Bei {firma} [?plural:liegen][?!plural:liegt] {umsatzKlein} der letzten vier Quartale|Für {firma} [?plural:stehen][?!plural:steht] {umsatzKlein} der letzten vier Quartale] {wachstum} [unter dem Wert der vier Quartale davor|niedriger als in den vier Quartalen davor|unter dem Vorjahreszeitraum][?marge:, [die Nettomarge beträgt {marge}|bei einer Nettomarge von {marge}|als Nettomarge bleiben {marge}]].',
      '[Beim Geschäftsvolumen|Im Vergleich der Jahresscheiben|Auf vier Quartale gerechnet] schrumpft {firma} um {wachstum}[?marge:[; die Nettomarge liegt bei {marge}|, und von jedem Euro bleiben netto {marge}]].',
    ] },
  ],
  margeSatz: ['[Die Nettomarge von {firma}|Die Nettomarge von {firma} über die letzten vier Quartale|Die Nettomarge von {firma} auf Jahressicht] [beträgt|liegt bei] {marge}.'],
  // ---- Bonität
  bon: [
    '[Die Bonität lautet|Die Ratingagentur vergibt|Bei der Bonität steht] {rating}[?ausblick: mit Ausblick {ausblick}]<lev>.',
    '[Kreditwürdigkeit|Bonität|Rating]: {rating}[?ausblick: (Ausblick {ausblick})]<lev>.',
  ],
  lev: [
    { if: 'levBar', t: [', die Barmittel decken die Schulden', ', Nettoschulden gibt es keine', ' – netto ohne Schulden'] },
    { if: 'levN', t: [' bei Nettoschulden vom {lev}-Fachen des operativen Ergebnisses', ', die Nettoschulden betragen das {lev}-Fache des operativen Ergebnisses', ' – Verschuldung: {lev}-faches operatives Ergebnis'] },
    { if: '!levBar & !levN', t: [''] },
  ],
  // ---- Quartal
  quart: [
    '[Über ein Quartal|Im letzten Quartal|Auf Quartalssicht|In den letzten drei Spielmonaten] [?qPlus:[gewann die Aktie von {firma} {quartal.aktie}|legte die Aktie von {firma} {quartal.aktie} zu]][?!qPlus:[verlor die Aktie von {firma} {quartal.aktie}|gab die Aktie von {firma} {quartal.aktie} nach]]<qVergleich>.',
    '[Auf Quartalssicht|Über drei Monate Spielzeit|Im Quartalsvergleich] [steht|liegt] {firma} [?qPlus:{quartal.aktie} im Plus][?!qPlus:{quartal.aktie} im Minus]<qVergleich>.',
  ],
  qVergleich: [
    { if: 'qIdx & qBr', t: [' – der {quartal.indexName} [kommt auf {quartal.index}, die Branche im Schnitt auf {quartal.branche}|steht bei {quartal.index}, die Branche im Schnitt bei {quartal.branche}]', ', verglichen mit {quartal.index} beim {quartal.indexName} und {quartal.branche} in der Branche', ' (Index {quartal.indexName}: {quartal.index}, Branche: {quartal.branche})'] },
    { if: 'qIdx & !qBr', t: [' – der {quartal.indexName} [kommt auf|steht bei] {quartal.index}', ', verglichen mit {quartal.index} beim {quartal.indexName}', ' (Index {quartal.indexName}: {quartal.index})'] },
    { if: '!qIdx & qBr', t: [' – die Branche im Schnitt [kommt auf|steht bei] {quartal.branche}', ', verglichen mit {quartal.branche} in der Branche'] },
    { if: '!qIdx & !qBr', t: [''] },
  ],
  // ---- Dividende
  dividende: [
    '[Die Dividendenrendite von {firma} liegt bei|Als Dividendenrendite stehen bei {firma}|An Dividendenrendite bringt {firma}|Bei {firma} beträgt die Dividendenrendite] {divRendite}[ auf den aktuellen Kurs| gemessen am aktuellen Kurs|].',
    '{firma} [schüttet aus|zahlt eine Dividende|beteiligt die Aktionäre am Gewinn]: [die Dividendenrendite beträgt|das entspricht einer Dividendenrendite von|gemessen am Kurs sind das] {divRendite}.',
  ],
  // ---- Risiken
  risk: ['[Zu beachten bei {firma}|Im Blick behalten|Auffällig bei {firma}|Was man wissen sollte|Bei {firma} zu beachten]: {risikoT}.', '[Dazu kommt|Außerdem gilt|Erwähnenswert ist|Nicht zu übersehen] [bei {firma}|für {firma}|]: {risikoT}.'],
  schluss: [
    '[Diese Einordnung ist keine Anlageberatung|Das ist keine Anlageberatung|Keine Anlageberatung] – [sie fasst nur die Spielzahlen von {firma} zusammen|nur eine Zusammenfassung der Zahlen von {firma} im Spiel|alles bezieht sich auf die Zahlen im Spiel rund um {firma}|gezählt werden nur die Spielzahlen von {firma}].',
    '[Die Zusammenfassung|Diese Einordnung|Das Fazit|Dieser Überblick] [beschreibt nur die Zahlen von {firma} im Spiel|ordnet nur die Kennzahlen von {firma} im Spiel ein|fasst die Zahlen von {firma} im Spiel zusammen|stützt sich allein auf die Spielzahlen von {firma}] und ist keine Anlageberatung[ – jede Entscheidung bleibt bei dir| – entscheiden musst du selbst|].',
  ],
};

export const PORTRAET = {
  /**
   * Analystenfazit im Firmenporträt. Daten: {firma, notiert, rueckzug, kgv, branchenKgv, bewertung: hoeher|niedriger|aehnlich|null,
   * keinGewinn, umsatzArt („Der Umsatz“), plural, wachstum („4,2 %“), richtung: up|down|flat|null, marge, rating, ausblick,
   * lev („1,2“ | 'bar' | null), quartal: {aktie, plus, indexName, index, branche}|null, divRendite, risikoT}
   */
  prtFazit: {
    label: 'Firmenporträt: Analystenfazit', llm: 'prtFazit', len: [80, 900],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => ({
      notiert: d.notiert !== false, hasKgv: !!d.bewertung && !!d.kgv, hoeher: d.bewertung === 'hoeher', niedriger: d.bewertung === 'niedriger', aehnlich: d.bewertung === 'aehnlich',
      keinGewinn: !!d.keinGewinn, wachs: !!d.richtung, up: d.richtung === 'up', down: d.richtung === 'down', flat: d.richtung === 'flat', marge: d.marge ?? null, plural: !!d.plural,
      rating: d.rating ?? null, ausblick: d.ausblick ?? null, levBar: d.lev === 'bar', levN: !!d.lev && d.lev !== 'bar', quartal: d.quartal ?? null, qPlus: !!d.quartal?.plus,
      div: d.divRendite ?? null, risiko: !!d.risikoT, umsatzKlein: String(d.umsatzArt ?? 'Der Umsatz').replace(/^D/, 'd'), qIdx: !!d.quartal?.index, qBr: !!d.quartal?.branche,
    }),
    rules: FAZIT,
    beispiel(i) {
      const d = dice(i, 'pf');
      const f = d.one(FIRMEN); const pe = d.num(4, 40, 1), spe = d.int(8, 25); const r = pe / spe;
      const hasPe = d.r() < 0.8; const gr = d.num(-15, 25, 1); const rv = d.r() < 0.85;
      const art = d.one([['Der Umsatz', false], ['Der Umsatz', false], ['Die Erträge', true], ['Die Beitragseinnahmen', true]]);
      const q = d.r() < 0.85 ? d.num(-20, 25, 1) : null;
      const risks = d.some(['der Leihpool ist fast ausgeschöpft', `${nf(d.num(1, 9, 2), 2)} % der Aktien sind leerverkauft`, `beschlossene Gesetze wirken mit ${pc(d.num(-4, 4, 1))} auf den Gewinn`, 'das Zinsniveau beeinflusst den Gewinn spürbar'], d.int(0, 2));
      const lev = d.r() < 0.3 ? 'bar' : d.r() < 0.8 ? nf(d.num(0.3, 4.5, 1), 1) : null;
      return {
        firma: f.name, notiert: d.r() < 0.95, rueckzug: d.one(['Übernahme', 'Insolvenz', 'Rückzug von der Börse']),
        kgv: hasPe ? nf(pe, 1) : null, branchenKgv: hasPe ? nf(spe, 0) : null, bewertung: hasPe ? (r > 1.15 ? 'hoeher' : r < 0.85 ? 'niedriger' : 'aehnlich') : null, keinGewinn: !hasPe && d.r() < 0.7,
        umsatzArt: art[0], plural: art[1], wachstum: rv ? `${nf(Math.abs(gr), 1)} %` : null, richtung: rv ? (Math.abs(gr) < 1 ? 'flat' : gr > 0 ? 'up' : 'down') : null,
        marge: d.r() < 0.8 ? `${nf(d.num(-5, 30, 1), 1)} %` : null, rating: d.r() < 0.8 ? d.one(['AAA', 'AA', 'A+', 'A', 'BBB', 'BB+', 'BB', 'B']) : null, ausblick: d.r() < 0.6 ? d.one(['stabil', 'positiv', 'negativ']) : null, lev,
        quartal: q === null ? null : { aktie: `${nf(Math.abs(q), 1)} %`, plus: q >= 0, indexName: 'WIX', index: d.r() < 0.9 ? pc(d.num(-10, 12, 1)) : null, branche: d.r() < 0.7 ? pc(d.num(-12, 14, 1)) : null },
        divRendite: d.r() < 0.6 ? `${nf(d.num(0.5, 7, 1), 1)} %` : null, risikoT: risks.join(', ') || null,
      };
    },
  },
};
