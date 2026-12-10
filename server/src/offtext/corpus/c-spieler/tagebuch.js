// Gebiet C – Handelstagebuch (tradejournal.js): regelbasierte Erklärung der eigenen Trades in vielen Fassungen.
// Die Zahlen kommen fertig formatiert aus der Auswertung; die Muster-Hinweise (Übertraden, zu frühe Gewinnmitnahme …)
// und der Schlusssatz „keine Anlageberatung“ hängt tradejournal.js selbst an.
import { dice, FIRMEN, BRANCHEN } from './beispiele.js';

const J = (x) => JSON.stringify(x);
const sE = (x) => `${x >= 0 ? '+' : '−'}${Math.abs(Math.round(x)).toLocaleString('de-DE')} €`;

export const TAGEBUCH = {
  /**
   * Erklärung der Trade-Auswertung. Daten: {closed, wins, hitT, realizedT, pfT|null, gut (Gewinner ≥ Verlierer),
   * hold: {schnitt, gew, verl}|null, verlLaenger, top: {label, pnlT, n}|null, low: {label, pnlT}|null, kinds: [Text],
   * best: {name, pnlT, pctT|null}|null, worst: …, feesT, feePctT, feeGrossT|null, grossT|null, netT}
   */
  'journal.erklaerung': {
    label: 'Handelstagebuch: Erklärung der Auswertung', llm: 'coach', len: [200, 1800],
    check: { facts: (d) => J(d) },
    vars: (d) => ({ einer: d.closed === 1, viele: d.closed >= 20, hoch: d.hitPct >= 55, tief: d.hitPct < 40, kinds2: (d.kinds ?? []).length > 1, kindsT: (d.kinds ?? []).join(', '), zeigGross: !d.feeGrossT && !!d.grossT, zeigAnteil: !!d.feeGrossT }),
    rules: {
      text: ['<p1>[?hold:\n\n<p2>][?top:\n\n<p3>][?kinds2 & !top:\n\n<p3b>][?best | worst:\n\n<p4>]\n\n<p5>'],
      saison: ['In dieser Saison', 'Seit Saisonbeginn', 'Bisher in dieser Saison', 'Bis heute', 'In der laufenden Saison'],
      abgeschlossen: ['abgeschlossen', 'geschlossen', 'beendet', 'glattgestellt'],
      quote: ['eine Trefferquote von {hitT}', 'also {hitT} Treffer', 'das ergibt {hitT} Trefferquote', 'eine Quote von {hitT}'],
      quotewert: [
        { if: 'hoch', t: ['ein ordentlicher Wert', 'mehr Treffer als Fehlgriffe', 'mehr als die Hälfte im Plus'] },
        { if: 'tief', t: ['weniger Treffer als Fehlgriffe', 'die Mehrzahl lief gegen dich', 'mehr Verlierer als Gewinner'] },
        { if: '!hoch & !tief', t: ['ungefähr ausgeglichen', 'etwa halbe-halbe', 'Gewinner und Verlierer halten sich die Waage'] },
      ],
      merke: ['Die Trefferquote allein sagt wenig', 'Wichtiger als die Quote ist etwas anderes', 'Die Quote ist nur die halbe Wahrheit', 'Entscheidend ist nicht die Quote allein', 'Mehr als die Quote zählt'],
      merke2: ['entscheidend ist, wie groß Gewinne im Vergleich zu Verlusten ausfallen', 'es kommt darauf an, wie viel ein Gewinner bringt und ein Verlierer kostet', 'maßgeblich ist das Verhältnis von Gewinnhöhe zu Verlusthöhe', 'zählen tut, was am Ende nach Gewinnen und Verlusten übrig bleibt'],
      p1: [
        '<saison> hast du [?einer:einen Trade][?!einer:{closed} Trades] <abgeschlossen>, {wins} davon mit Gewinn – <quote>, <quotewert>; [realisiert hast du|unterm Strich stehen|auf dem Konto landeten|realisiert sind] {realizedT}[?pfT:, deine Gewinne sind {pfT}-mal so groß wie deine Verluste|; Gewinne wiegen {pfT}-mal so schwer wie Verluste|, der Profitfaktor liegt bei {pfT}]. <merke>[: <merke2>|, schau auf die Größe der Ausschläge|, achte auf die Höhe der Verluste].',
        '{closed} [abgeschlossene Trades|beendete Trades|geschlossene Positionen] <saisonlc>, {wins} [mit Gewinn|im Plus|erfolgreich]: <quote> – <quotewert>; [unterm Strich|zusammen|realisiert] [stehen|bleiben] {realizedT}[?pfT:; Gewinne wiegen {pfT}-mal so schwer wie Verluste] – <merke2>.',
      ],
      saisonlc: ['in dieser Saison', 'seit Saisonbeginn', 'bisher', 'in der laufenden Saison'],
      haelt: ['hältst du eine Position', 'bleibt eine Position bei dir', 'dauert ein Trade bei dir', 'liegt eine Position in deinem Depot'],
      haltewert: ['{hold.schnitt}[?hold.gew: (Gewinner {hold.gew}, Verlierer {hold.verl})]', '{hold.schnitt}[?hold.gew:, Gewinner {hold.gew} und Verlierer {hold.verl}]'],
      haltein: ['Im Schnitt <haelt> <haltewert>', '[Deine Haltedauer|Die Haltedauer] [liegt im Schnitt bei|beträgt im Mittel|kommt im Schnitt auf] <haltewert>'],
      verlLang: ['Verlierer bleiben bei dir länger im Depot als Gewinner', 'deine Verlierer hältst du länger als deine Gewinner', 'Verluste lässt du länger laufen als Gewinne', 'die Verlierer sitzen bei dir länger im Depot'],
      muster: ['viele Spieler hoffen bei Verlusten auf die Erholung und sichern Gewinne schnell', 'ein verbreitetes Muster: Gewinne schnell sichern, bei Verlusten auf Erholung hoffen', 'das kennen viele: beim Plus schnell raus, beim Minus abwarten', 'ein Klassiker unter Anlegern'],
      folge: ['auf Dauer kehrt das das Verhältnis von Gewinn zu Verlust um', 'langfristig frisst das die Gewinne auf', 'so werden die Verluste größer als die Gewinne', 'ein Stopp hilft gegen das Hoffen', 'feste Ausstiegsregeln helfen dagegen'],
      gutLang: ['Gewinner bleiben bei dir mindestens so lange im Depot wie Verlierer', 'deine Gewinner lässt du mindestens so lange laufen wie Verlierer', 'Verluste schneidest du nicht später ab als Gewinne', 'Gewinne bekommen bei dir genug Zeit'],
      gutFolge: ['das ist ein gutes Zeichen', 'genau so soll es sein', 'eine gesunde Disziplin', 'weiter so', 'das schützt vor großen Verlusten'],
      p2: [
        { if: 'verlLaenger', t: ['<haltein>; <verlLang> – <muster>, und <folge>.', '<haltein>, und [auffällig|bemerkenswert|ein Warnzeichen] ist: <verlLang>; <folge>.'] },
        { if: '!verlLaenger', t: ['<haltein>; <gutLang> – <gutFolge>.', '<haltein>, und [erfreulich|gut|positiv] ist: <gutLang>[, <gutFolge>|].'] },
      ],
      p3: [
        '[Nach Branchen|Bei den Branchen|Im Branchenvergleich] lief es in {top.label} am besten ({top.pnlT} bei {top.n} Trades)[?low:, in {low.label} am schlechtesten ({low.pnlT})].[?kinds2: <p3b>]',
        '[Am meisten verdient hast du in der Branche|Dein stärkstes Feld war die Branche|Vorn lag die Branche] {top.label} ({top.pnlT}, {top.n} Trades)[?low:; [am wenigsten lief die Branche|das Sorgenkind war die Branche|hinten lag die Branche] {low.label} ({low.pnlT})].[?kinds2: <p3b>]',
      ],
      p3b: ['[Nach Produktart|Je Produkt|Nach Art der Papiere|Getrennt nach Produkten] [sieht es so aus|ergibt sich folgendes Bild|steht es so|verteilt sich das Ergebnis so]: {kindsT}[ – <kindzus>|].'],
      kindzus: ['ein Blick, welche Produkte dir liegen', 'Hebelprodukte schwanken stärker', 'so siehst du, wo du verdienst', 'das zeigt, wo das Geld herkommt'],
      p4: [
        '[?best:[Beste Entscheidung war|Am besten lief|Dein Glanzstück war] {best.name} mit {best.pnlT}[?best.pctT: ({best.pctT})].][?best & worst: ][?worst:[Am teuersten war|Am meisten gekostet hat|Den größten Verlust brachte] {worst.name} mit {worst.pnlT}[?worst.pctT: ({worst.pctT})].]',
        '[?best:{best.name} [brachte|lieferte] [mit {best.pnlT}|{best.pnlT}] [den größten Gewinn|das beste Ergebnis][?best.pctT: ({best.pctT})][?worst:, {worst.name} [mit {worst.pnlT}|{worst.pnlT}] [den größten Verlust|das schlechteste Ergebnis][?worst.pctT: ({worst.pctT})]].][?worst & !best:{worst.name} [brachte|kostete] [mit {worst.pnlT}|{worst.pnlT}] [den größten Verlust|am meisten][?worst.pctT: ({worst.pctT})].]',
      ],
      gebuehr: ['An Gebühren hast du {feesT} bezahlt', 'Die Gebühren summieren sich auf {feesT}', 'Für Gebühren gingen {feesT} drauf', 'Gebühren kosteten dich {feesT}'],
      gebuehrzus: [
        { if: 'zeigAnteil', t: ['das [sind|entspricht|macht] {feeGrossT} deines Gewinns vor Gebühren', '[vom Gewinn vor Gebühren|von deinem Bruttogewinn] [gehen|fließen] {feeGrossT} [an die Börse|in Gebühren|für Gebühren weg]', '[gemessen am|bezogen auf den|verglichen mit dem] Gewinn vor Gebühren [sind das|macht das|entspricht das] {feeGrossT}'] },
        { if: 'zeigGross', t: ['ohne Gebühren [lägst|wärst|stündest] du bei {grossT} statt {netT}', 'vor Gebühren [stünden|wären es] {grossT}, [danach|tatsächlich|nach Abzug] {netT}', '[ohne diese Kosten|ohne die Gebühren] [hättest du|stünden] {grossT} statt {netT}[ auf dem Konto|]'] },
      ],
      gebuehrtipp: ['bei vielen kleinen Orders steigt dieser Anteil schnell', 'weniger, dafür größere Orders senken ihn', 'jede Order kostet ein festes Entgelt', 'Limit-Orders als Maker sind etwas günstiger', 'gebündelte Orders sparen Geld', 'ein Blick auf die Ordergröße lohnt'],
      p5: [
        '<gebuehr>, {feePctT} deines Umsatzes[?zeigAnteil | zeigGross:; <gebuehrzus>][ – <gebuehrtipp>|].',
        '<gebuehr> – [{feePctT} vom Umsatz|{feePctT} deines Handelsvolumens|bezogen auf den Umsatz {feePctT}][?zeigAnteil | zeigGross:, <gebuehrzus>][; <gebuehrtipp>|].',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'tj');
      const closed = d.int(1, 80), wins = d.int(0, closed); const hitPct = Math.round(wins / closed * 100);
      const [f1, f2] = d.some(FIRMEN, 2); const [b1, b2] = d.some(BRANCHEN, 2);
      const gross = d.int(-5000, 15000), fees = d.int(5, 900);
      return {
        closed, wins, hitPct, hitT: `${hitPct} %`, realizedT: sE(gross - fees), pfT: d.r() < 0.7 ? d.num(0.2, 3.5, 2).toLocaleString('de-DE') : null,
        hold: d.r() < 0.85 ? { schnitt: `${d.int(1, 30)} Handelstage`, gew: `${d.int(1, 20)} Handelstage`, verl: `${d.int(1, 40)} Handelstage` } : null, verlLaenger: d.r() < 0.5,
        top: d.r() < 0.8 ? { label: b1.name, pnlT: sE(d.int(-500, 8000)), n: d.int(1, 30) } : null, low: d.r() < 0.6 ? { label: b2.name, pnlT: sE(-d.int(10, 3000)) } : null,
        kinds: d.r() < 0.5 ? [`Aktien ${sE(d.int(-3000, 9000))}`, `Turbos ${sE(d.int(-3000, 3000))}`] : [],
        best: d.r() < 0.9 ? { name: f1.name, pnlT: sE(d.int(10, 6000)), pctT: d.r() < 0.8 ? `+${d.num(1, 80)} %`.replace('.', ',') : null } : null,
        worst: d.r() < 0.8 ? { name: f2.name, pnlT: sE(-d.int(10, 4000)), pctT: d.r() < 0.8 ? `−${d.num(1, 60)} %`.replace('.', ',') : null } : null,
        feesT: `${fees.toLocaleString('de-DE')} €`, feePctT: `${d.num(0.05, 1.5, 2).toLocaleString('de-DE')} %`, feeGrossT: gross > 0 ? `${d.int(1, 60)} %` : null, grossT: gross <= 0 ? sE(gross) : null, netT: sE(gross - fees),
      };
    },
  },
};
