// Gebiet A – Gegenprobe einer echten Schlagzeile ohne Sprachmodell (npcrss.js offlineVerdict, Zweck npcRssCheck).
// Die zweite Stufe der Firmenmeldungen fragt sonst das Sprachmodell: „Meldet die Überschrift ein konkretes Ereignis bei
// einem einzelnen Unternehmen, und welcher Art?“ Ohne Modell beantworten die Regeln das selbst (gleiche Antwortform
// {firmEvent, kind, sign, confidence, sector}); dieser Zweck schreibt die Begründung dazu für das Protokoll im Leitstand.
// Die Entscheidung ändert er nicht: Ohne Modell zählen weiter nur sichere Regeltreffer (gleiches Wissen wie Stufe eins).
// Daten: {kind, art, band: 'sicher'|'unsicher', pct (Regeltreffer in %), plus (Firmenhinweis), minus [Merkmale],
//         richtung: 'gut'|'schlecht'|'offen', branche (Name) | null, folge: 'zaehlt'|'verworfen'}
import { liste } from '../../de.js';
import { wuerfel } from './beispiele.js';
import { SECTORS } from '../../../world.js';

const facts = (d, v) => `${JSON.stringify(d)} ${JSON.stringify(v)} 100`;
/** Art im Akkusativ mit unbestimmtem Artikel und als kurze Umschreibung */
const ART = {
  warning: { akk: 'eine Gewinnwarnung', nom: 'eine Gewinnwarnung', dat: 'einer Gewinnwarnung', art: 'Gewinnwarnung', was: 'eine gesenkte Prognose' },
  recall: { akk: 'einen Rückruf', nom: 'ein Rückruf', dat: 'einem Rückruf', art: 'Rückruf', was: 'eine Rückrufaktion' },
  ceo: { akk: 'einen Chefwechsel', nom: 'ein Chefwechsel', dat: 'einem Chefwechsel', art: 'Chefwechsel', was: 'eine Neubesetzung an der Spitze' },
  acquisition: { akk: 'einen Zukauf', nom: 'ein Zukauf', dat: 'einem Zukauf', art: 'Zukauf', was: 'eine Übernahme' },
  strategy: { akk: 'einen Umbau', nom: 'ein Umbau', dat: 'einem Umbau', art: 'Umbau', was: 'ein Spar- oder Umbauprogramm' },
  contract: { akk: 'einen Großauftrag', nom: 'ein Großauftrag', dat: 'einem Großauftrag', art: 'Großauftrag', was: 'eine große Bestellung' },
  approval: { akk: 'eine Zulassung', nom: 'eine Zulassung', dat: 'einer Zulassung', art: 'Zulassung', was: 'eine Genehmigung' },
  product: { akk: 'einen Produktstart', nom: 'ein Produktstart', dat: 'einem Produktstart', art: 'Produktstart', was: 'ein neues Produkt' },
};
const MERKMALE = ['Lage/Politik', 'Sport', 'Kultur', 'Frage/Erklärstück', 'Vermutung', 'Absicht', 'Verneinung/abgesagt', 'Dementi', 'verneintes Ereignis', 'Meinung/Analyse',
  'Ticker/Überblick', 'Statistik', 'Rückblick', 'nur im Zitat', 'Rückbezug (nach …)', 'kein Firmenchef genannt', 'schwaches Signalwort'];

const GEGENPROBE = {
  text: [
    '<befund> <schluss>',
    '<befund> <zusatz> <schluss>',
    '<befund> <schluss> [?branche:<branche_satz>]',
  ],
  befund: [
    { if: 'sicher', t: [
      'Die Schlagzeile meldet [wohl|recht klar|erkennbar] {a.akk} bei einem einzelnen Unternehmen[ – Regeltreffer {pct} %| (Regeltreffer {pct} %)| mit {pct} % Trefferwert][?plus:, ein Firmenhinweis ist dabei|][?rtg:; <rtg_kurz>|].',
      '[Erkannt wird|Gefunden wird|Nach festen Regeln steht fest:|Fest steht:] {a.nom} bei einem einzelnen Unternehmen[?plus: mit Firmenhinweis|], [Sicherheit|Trefferwert|Regeltreffer] {pct} %[?rtg: – <rtg_kurz>|].',
      '[Ein konkretes Ereignis bei einer Firma|Ein Firmenereignis|Ein klarer Fall für die Firmenmeldungen] – [es geht um|gemeldet wird|im Kern steht] {a.was}[ ({pct} % Regeltreffer)|, Regeltreffer {pct} %|, Trefferwert {pct} %][?rtg:; <rtg_kurz>|].',
      '[Mit {pct} %|Bei {pct} %|Mit einem Trefferwert von {pct} %] [werten die Regeln die Zeile als|gilt die Zeile als|zählt die Zeile als|sehen die Regeln in der Zeile einen Fall von] {a.art}[?plus: – samt Firmenhinweis|, mit Hinweis auf eine Firma|][?rtg:; <rtg_kurz>|].',
      '[Ohne Sprachmodell geprüft|Nach den festen Regeln|Bei der Gegenprobe nach Regeln] [ergibt sich|zeigt sich|steht] {a.nom} bei einem einzelnen Unternehmen ({pct} %)[?rtg:, <rtg_kurz>|].',
    ] },
    { if: '!sicher', t: [
      'Die Schlagzeile [könnte|dürfte vielleicht|soll womöglich] {a.akk} melden, sicher ist das aber nicht[ – Regeltreffer {pct} %| (Regeltreffer {pct} %)| bei {pct} % Trefferwert].',
      '[Nur ein unsicherer Treffer|Ein schwacher Hinweis|Kein klarer Fall|Allenfalls ein Verdacht] auf {a.akk}[ – {pct} %|, Trefferwert {pct} %|, Regeltreffer nur {pct} %].',
      'Ob hier {a.nom} bei einem einzelnen Unternehmen gemeldet wird, [bleibt offen|lässt sich nicht sicher sagen|ist unklar|können die Regeln nicht entscheiden] ({pct} %)[?plus:, auch wenn eine Firma genannt ist|][?rtg:; falls ja, <rtg_kurz>|].',
      '[Mit nur {pct} %|Bei {pct} %|Mit einem Trefferwert von {pct} %] [bleibt der Verdacht auf {a.akk} unter der Schwelle|reicht es nicht für einen sicheren Treffer auf {a.akk}|ist die Einordnung als {a.art} wackelig|spricht wenig sicher für {a.akk}][?plus:, trotz Firmenhinweis|].',
      '[Ohne Sprachmodell geprüft|Nach den festen Regeln|Bei der Gegenprobe nach Regeln] [bleibt es beim Verdacht auf {a.akk}|ist {a.nom} nur möglich|reicht es nur für einen Verdacht auf {a.akk}|ist {a.nom} nicht belegt]: {pct} % Trefferwert[?plus:, immerhin mit Firmenhinweis|].',
    ] },
  ],
  rtg_kurz: [
    { if: 'richtung=="gut"', t: ['[für die Firma|für das Unternehmen] [eher gut|eher erfreulich|ein gutes Zeichen]'] },
    { if: 'richtung=="schlecht"', t: ['[für die Firma|für das Unternehmen] [eher schlecht|eher belastend|ein Rückschlag]'] },
  ],
  zusatz: [
    { if: 'minus', t: [
      '[Dagegen spricht|Bedenken|Abzug gibt es für|Gegen einen klaren Fall spricht|Die Regeln ziehen ab wegen]: {minus}.',
      { if: 'minusMehr', t: '[Den Wert drücken|Die Sicherheit senken|Gegen einen klaren Fall sprechen] die [Merkmale|Fundstellen|Abzüge] {minus}.' },
      { if: '!minusMehr', t: '[Den Wert drückt|Die Sicherheit senkt|Gegen einen klaren Fall spricht] das Merkmal {minus}.' },
    ] },
    { if: '!minus & branche', t: ['<branche_satz>'] },
    { if: '!minus & !branche', t: [
      '[Gegenanzeichen|Hinweise auf Gerücht oder Dementi|Warnzeichen wie Gerücht oder Dementi] [gibt es keine|finden die Regeln nicht|fehlen], [nur eine Branche ist nicht zu erkennen|die Branche bleibt aber offen|eine Branche nennt die Zeile aber nicht].',
    ] },
  ],
  branche_satz: [
    '[Branche laut Schlagzeile|Erkannte Branche|Die Branche dazu|Zugeordnet wird die Branche]: {branche}[ – {a.nom} würde dort verbucht| – dort würde die Meldung landen| – dort wirkt eine Meldung zuerst|].',
    '[Für die Branche {branche}|In der Branche {branche}|Bei den Firmen der Branche {branche}] [würde {a.nom} verbucht|käme die Meldung an|läge der Platz für die Meldung].',
    'Die Zeile [deutet auf die|passt zur|verweist auf die] Branche {branche}[, dort würde {a.nom} verbucht|].',
  ],
  schluss: [
    { if: 'folge=="zaehlt" & branche', t: [
      '[Das reicht auch ohne Modell|Damit genügt die Regelprüfung|Ein sicherer Treffer genügt] für eine Meldung [in der Branche {branche}|aus der Branche {branche}|zu {a.dat} in der Branche {branche}][, sofern Tagesgrenze und Wirkungsbudget es erlauben|, solange die Tagesgrenze nicht erreicht ist|].',
      '[Der Treffer zählt|Die Meldung darf ins Spiel|Platziert werden darf] – als {a.art} in der Branche {branche}[, sofern Budget und Sperren es zulassen|, nach den üblichen Grenzen|].',
    ] },
    { if: 'folge=="zaehlt" & !branche', t: [
      'Für {a.akk} [reicht der Treffer auch ohne Modell|genügt die Regelprüfung], [doch ohne Branche|aber ohne erkannte Branche] [kann die Meldung scheitern|fehlt der Platz im Spiel|bleibt die Platzierung fraglich].',
      '[Sicher genug für {a.akk}|Als Treffer für {a.akk} zählt das|Der Regelwert für {a.akk} reicht] – [nur muss noch eine Branche her|fehlt nur noch die Branche|eine Branche muss das Spiel aber noch finden], sonst [bleibt es beim Protokoll|gibt es keine Meldung|landet die Zeile nur im Protokoll].',
    ] },
    { if: 'folge=="verworfen"', t: [
      '[Ohne Prüfung durch das Modell|Ohne zweite Meinung|Ohne Sprachmodell|Ohne Gegenprüfung durch das Modell] [zählt {a.nom} mit {pct} % nicht|bleibt der Verdacht auf {a.akk} ohne Meldung|wird aus dem Verdacht auf {a.akk} keine Meldung|bleibt die Zeile ein Fall fürs Protokoll][ – zählen dürfen nur sichere Treffer|, die Schwelle liegt höher|, erst ein sicherer Treffer zählt|].',
      '[Verworfen|Keine Meldung|Nicht platziert|Abgelehnt]: [ohne Sprachmodell zählen nur sichere Treffer, für {a.akk} ist {pct} % zu wenig|ein unsicherer Treffer auf {a.akk} braucht die Prüfung durch das Modell|für {a.akk} sind die Regeln allein bei {pct} % zu unsicher|{a.nom|cap} lässt sich nach Regeln nicht belegen].',
      '[{a.art} hin oder her|Ob {a.nom} oder nicht|Wie auch immer es um {a.akk} steht]: [Ohne Modell|Ohne zweite Stufe|Nach Regeln allein] [gibt es dafür keine Meldung|bleibt die Zeile ohne Folgen im Spiel|wird nichts platziert][?branche: – auch nicht in der Branche {branche}|].',
    ] },
  ],
};

export const GEGENPROBE_ZWECKE = {
  'npcRssCheck.gegenprobe': {
    llm: 'npcRssCheck', label: 'Firmenmeldungen: Gegenprobe einer Schlagzeile ohne Sprachmodell', len: [70, 420],
    check: { facts },
    vars(d) {
      const minus = (d.minus ?? []).filter(Boolean).slice(0, 3);
      return { a: ART[d.kind] ?? ART.strategy, sicher: d.band === 'sicher', rtg: d.richtung === 'gut' || d.richtung === 'schlecht', minus: minus.length ? liste(minus.map((x) => `„${x}“`)) : null, minusMehr: minus.length > 1, branche: d.branche || null };
    },
    rules: GEGENPROBE,
    beispiel(i) {
      const d = wuerfel(i, 'gegenprobe');
      const kind = d.one(Object.keys(ART));
      const band = d.chance(0.5) ? 'sicher' : 'unsicher';
      const pct = band === 'sicher' ? d.int(60, 95) : d.int(30, 59);
      return { kind, art: kind, band, pct, plus: d.chance(0.6), minus: band === 'sicher' ? d.some(MERKMALE, d.int(0, 1)) : d.some(MERKMALE, d.int(0, 3)),
        richtung: d.one(['gut', 'schlecht', 'offen']), branche: d.chance(0.75) ? d.one(Object.values(SECTORS)).name : null, folge: band === 'sicher' ? 'zaehlt' : 'verworfen' };
    },
  },
};
