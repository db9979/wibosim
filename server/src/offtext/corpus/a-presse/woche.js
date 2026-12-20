// Gebiet A – Wochenzeitung „Firmen der Woche“ (firmweek.js): Artikel je Firmengeschichte, Aufmacher und Kommentar der
// Redaktion. Die Ereignissätze mit den Fakten baut firmweek.js (collectEvents); hier kommen Einstieg, Fortsetzung,
// Wochenbilanz der Aktie und Einordnung dazu.
import { firmaVars, ap } from './bausteine.js';
import { wuerfel, firmaBsp, vorstandBsp, PRODUKTE } from './beispiele.js';
import { COMPANIES } from '../../../world.js';

const facts = (d, v) => `${JSON.stringify(d)} ${JSON.stringify(v.fx ?? {})}`;
const THEMEN = ['ceo', 'wende', 'abstieg', 'phase', 'aktivist', 'prognose', 'produkt', 'uebernahme', 'strategie', 'umbau'];

/** Ereignissätze für die Beispiele (Form wie collectEvents) */
function ereignisBsp(d, n, topic) {
  const v = vorstandBsp(d), p = d.one(PRODUKTE), o = d.one(COMPANIES.filter((c) => c.name !== n)).name;
  return {
    ceo: [`${n}: ${v.name} übernimmt den Vorstand`, `Bei ${n} folgt ${v.name} auf ${vorstandBsp(d).name} – Anlass: ${d.one(['schwache Zahlen', 'Druck des Aufsichtsrats', 'ein Streit über die Strategie', 'der Ruhestand des Vorgängers'])}.`],
    wende: [`${n}: Die Wende ist geschafft`, `${n} verlässt ${d.one(['nach ' + d.int(2, 9) + ' Quartalen', 'nach langer Zeit', 'überraschend schnell'])} den Niedergang und ist in der Erneuerung angekommen.`],
    abstieg: [`${n} rutscht in den Niedergang`, `${n} ist ${d.one(['nach ' + d.int(3, 12) + ' Quartalen', 'überraschend', 'wie befürchtet'])} vom Lebenszyklus „${d.one(['reif', 'Wachstum'])}“ in den Niedergang gerutscht.`],
    phase: [`${n}: neue Phase Wachstum`, `${n} wechselt im Lebenszyklus von „${d.one(['jung', 'Erneuerung'])}“ zu „${d.one(['Wachstum', 'reif'])}“.`],
    aktivist: [`Nordlicht Kapital steigt bei ${n} ein`, `Der Fonds ${d.one(['Nordlicht Kapital', 'Fjordhafen Partners', 'Kaltenstein Value'])} meldet einen Anteil von ${d.int(3, 12)},${d.int(0, 9)} % an ${n} und fordert ${d.one(['einen Umbau', 'mehr Ausschüttung'])}.`],
    prognose: [`${n} senkt die Jahresprognose`, `${n} ${d.one(['senkt die Prognose für', 'kappt den Ausblick für'])} ${d.one(['den Jahresgewinn', 'das Ergebnis', 'den Gewinn je Aktie'])} um ${d.int(2, 20)},${d.int(0, 9)} %.`],
    produkt: [`${n}: „${p}“ gelingt`, `${n}: „${p}“ ist ein Erfolg (Gewinnniveau +${d.int(1, 9)},${d.int(0, 9)} %).`],
    uebernahme: [`${o} bietet für ${n}`, `${o} legt ein Übernahmeangebot für ${n} vor: ${d.int(10, 200)},${d.int(10, 99)} € je Aktie.`],
    strategie: [`${n} setzt auf Sparkurs`, `${n} wechselt die Strategie von ${d.one(['Wachstum', 'Expansion', 'Innovation'])} zu ${d.one(['Sparkurs', 'Konsolidierung', 'Fokussierung'])}.`],
    umbau: [`${n}: Umbau im Plan`, `Beim Umbau von ${n} zeigt sich ${d.one(['eine erste', 'nach ' + d.int(2, 6) + ' Quartalen eine'])} Wirkung: er liegt ${d.one(['im Plan', 'leicht vor dem Plan', 'knapp hinter dem Plan'])}.`],
  }[topic];
}

/**
 * Ereignissätze für den Artikel, höchstens max Zeichen (der erste immer): drei lange Sätze (je bis 400 Zeichen, z. B. mit
 * Anlass eines Vorstandswechsels) sprengten mit Fortsetzung, Wochenbilanz und Einordnung die Höchstlänge – jeder Versuch
 * scheiterte, der Artikel fiel auf die feste Vorlage zurück.
 */
export function saetzeBis(saetze, max) {
  const out = [];
  let n = 0;
  for (const x of new Set(saetze ?? [])) {
    const t = String(x ?? '').trim();
    if (!t) continue;
    if (out.length && n + t.length + 1 > max) continue;
    out.push(t); n += t.length + 1;
  }
  return out.join(' ');
}

export const WOCHE = {
  // ==================================================================== Artikel zu einer Firmengeschichte
  /**
   * Daten: {name, topic (THEMEN), pol (−1/0/1), saetze: [Ereignissätze aus collectEvents], chg: Wochenveränderung der Aktie in %|null,
   *   cont: {weeks, prevTitle}|null (Fortsetzung), title (Überschrift der Geschichte)}
   */
  'firmWeek.geschichte': {
    llm: 'pressPaper', label: 'Firmen der Woche: Geschichte', len: [80, 900],
    check: { facts },
    vars(d) {
      const c = Number(d.chg);
      const pol = Math.sign(Number(d.pol) || 0);
      return { ...firmaVars(d.name), chgDa: Number.isFinite(c), auf: c >= 0.05, flach: Number.isFinite(c) && Math.abs(c) < 0.05, gut: pol > 0, schlecht: pol < 0, neutral: pol === 0, thema: THEMEN.includes(d.topic) ? d.topic : 'strategie',
        fort: !!d.cont, gleich: !!d.cont && d.cont.prevTitle === d.title, wochen: d.cont?.weeks ?? 1, saetze: saetzeBis(d.saetze, d.cont ? 420 : 580),
        fx: { c: Number.isFinite(c) ? ap(c, 1) : '' } };
    },
    rules: {
      text: ['[?fort:<fort> ]{saetze} [?chgDa:<woche>] <einord>', '[?fort:<fort> ]{saetze} <einord> [?chgDa:<woche>]'],
      fort: [
        { if: 'gleich', t: ['[Die Geschichte von {k} geht weiter|Bei {k} bleibt es spannend|Fortsetzung bei {k}]:', '[Wieder|Erneut|Auch diese Woche] [steht|ist] {k} [im Blick|in den Schlagzeilen|auf unserer Liste]:'] },
        { if: '!gleich', t: ['Letzte Woche hieß es noch „{cont.prevTitle|ohnepunkt}“ – [nun geht die Geschichte von {k} weiter|jetzt folgt bei {k} das nächste Kapitel|diese Woche legt {k} nach].', '[Vor einer Woche|In der Vorwoche] [lautete die Schlagzeile|stand hier] „{cont.prevTitle|ohnepunkt}“; [nun gibt es Neues von {k}|jetzt meldet sich {k} erneut|die Geschichte von {k} ist noch nicht zu Ende].'] },
      ],
      woche: [
        { if: 'auf', t: ['Die Aktie von {k} gewann [in der Woche|binnen fünf Tagen|seit Montag] {fx.c}[ – ein Zeichen, dass der Markt mitgeht|, der Markt honoriert das|, die Anleger greifen zu|].', '[An der Börse|Auf dem Parkett|Im Handel] legte {k} [in der Woche|bis Freitag|über die Woche] um {fx.c} zu[, und das gegen manchen Zweifel|; die Käufer hatten das Sagen|].', 'Ein Plus von {fx.c} in fünf Handelstagen – [so reagierte die Börse auf {k}|das ist die Wochenbilanz der Aktie von {k}|so viel Vertrauen bekam {k} vom Markt].'] },
        { if: 'flach', t: ['Die Aktie von {k} [trat in der Woche auf der Stelle|kam in der Woche kaum vom Fleck|schloss die Woche fast unverändert][ – der Markt wartet ab|, die Anleger warten auf mehr|].', '[An der Börse|Auf dem Parkett|Im Handel] [bewegte sich|veränderte sich] {k} in der Woche [kaum|so gut wie nicht][; der Markt wartet ab|, die Anleger halten still|].'] },
        { if: '!auf & !flach', t: ['Die Aktie von {k} verlor [in der Woche|binnen fünf Tagen|seit Montag] {fx.c}[ – der Markt bleibt skeptisch|, die Anleger sind vorsichtig|, die Verkäufer hatten das Sagen|].', '[An der Börse|Auf dem Parkett|Im Handel] gab {k} [in der Woche|bis Freitag|über die Woche] um {fx.c} nach[, das Misstrauen ist spürbar|; Käufer hielten sich zurück|].', 'Ein Minus von {fx.c} in fünf Handelstagen – [so reagierte die Börse auf {k}|das ist die Wochenbilanz der Aktie von {k}|so deutlich straft der Markt {k} ab].'] },
      ],
      einord: [
        { if: 'thema=="ceo"', t: ['[Für {k}|Bei {k}] [beginnt damit ein neues Kapitel|zählt jetzt, was die neue Führung daraus macht|stellt sich die Frage nach dem Kurs der neuen Spitze].', 'Ob der Wechsel [bei {k}|an der Spitze von {k}] [die erhoffte Wende bringt|frischen Wind bringt|Ruhe schafft], [zeigen die nächsten Quartale|bleibt abzuwarten].'] },
        { if: 'thema=="wende"', t: ['[Für {k}|Bei {k}] [endet damit eine lange Durststrecke|ist das ein Befreiungsschlag|zahlt sich der lange Atem aus].', 'Die Erneuerung [bei {k}|von {k}] [muss sich nun in den Zahlen zeigen|ist kein Selbstläufer|braucht noch Zeit].'] },
        { if: 'thema=="abstieg"', t: ['[Für {k}|Bei {k}] [wird es nun ungemütlich|beginnt eine schwierige Phase|steht viel auf dem Spiel].', 'Der Vorstand von {k} [muss jetzt Antworten liefern|steht unter Druck|braucht einen Plan für die Wende].'] },
        { if: 'thema=="aktivist"', t: ['[Bei {k}|Für {k}] [wird es auf der nächsten Hauptversammlung spannend|ist damit Bewegung im Aktionärskreis|steigt der Druck auf den Vorstand].', '[Aktivisten|Solche Fonds] [wollen bei {k} etwas bewegen|sind bei {k} nicht für Geduld bekannt|suchen bei {k} den schnellen Erfolg].'] },
        { if: 'thema=="prognose" & schlecht', t: ['[Für {k}|Bei {k}] [ist das ein Dämpfer|leidet die Glaubwürdigkeit|wird die Luft dünner].', 'Ob {k} die [gesenkte|neue] Prognose hält, [zeigt das nächste Quartal|wird der Markt genau verfolgen].'] },
        { if: 'thema=="prognose" & !schlecht', t: ['[Für {k}|Bei {k}] [ist das ein Vertrauensbeweis|wächst das Zutrauen|steigt die Messlatte].', 'Ob {k} die [angehobene|neue] Prognose hält, [zeigt das nächste Quartal|wird der Markt genau verfolgen].'] },
        { if: 'thema=="produkt"', t: ['[Für {k}|Bei {k}] [entscheidet das Produktgeschäft über die nächsten Quartale|zählt jetzt die Nachfrage|ist das ein wichtiges Signal].', '[Das Produktgeschäft|Die Entwicklung] [bleibt bei {k} der Schlüssel|gibt bei {k} den Takt vor].'] },
        { if: 'thema=="uebernahme"', t: ['[Für die Aktionäre von {k}|Bei {k}] [stellt sich nun die Frage nach dem Preis|beginnt das Rechnen|geht es jetzt um die Bedingungen].', '[Übernahmen|Solche Angebote] [verändern|bewegen] [bei {k}|rund um {k}] [oft mehr als nur den Kurs|auch die Belegschaft|die ganze Branche].'] },
        { if: 'thema=="strategie" | thema=="phase"', t: ['[Für {k}|Bei {k}] [beginnt damit ein neuer Abschnitt|zählt jetzt die Umsetzung|wird sich zeigen, ob der Kurs trägt].', '[Strategiewechsel|Neue Phasen] [brauchen Zeit|zeigen sich selten sofort in den Zahlen] – [auch bei {k}|bei {k} nicht anders].'] },
        { if: 'thema=="umbau"', t: ['[Für {k}|Bei {k}] [ist der Umbau der Prüfstein|hängt viel am Umbau|bleibt der Umbau das große Thema].', 'Der Umbau [bei {k}|von {k}] [muss sich in den Zahlen beweisen|ist noch nicht am Ziel|wird weiter genau beobachtet].'] },
      ],
    },
    beispiel(i) {
      const d = wuerfel(i, 'fwg');
      const f = firmaBsp(d);
      const topic = d.one(THEMEN);
      const [title, satz] = ereignisBsp(d, f.name, topic);
      const extra = d.chance(0.3) ? [ereignisBsp(d, f.name, d.one(THEMEN.filter((t) => t !== topic)))[1]] : [];
      return { name: f.name, topic, pol: d.one([-1, 0, 1]), saetze: [satz, ...extra], chg: d.chance(0.85) ? d.num(-15, 15, 1) : null, title,
        cont: d.chance(0.3) ? { weeks: d.int(2, 5), prevTitle: d.chance(0.3) ? title : ereignisBsp(d, f.name, d.one(THEMEN))[0] } : null };
    },
  },

  // ==================================================================== Aufmacher der Wochenzeitung
  /** Daten: {n (Zahl der Geschichten), top: Überschrift der wichtigsten|null, topFirma, nCont, zeugnisse: Zahl|null, themen: {ceo: n, …}} */
  'firmWeek.aufmacher': {
    llm: 'pressPaper', label: 'Firmen der Woche: Aufmacher', len: [60, 600],
    check: { facts },
    vars(d) {
      const t = d.themen ?? {};
      return { leer: !(d.n > 0), eins: d.n === 1, viele: d.n > 1, cont: (d.nCont ?? 0) > 0, contEins: d.nCont === 1, zeug: (d.zeugnisse ?? 0) > 0,
        ceo: t.ceo ?? 0, ceoDa: (t.ceo ?? 0) > 0, ceoEins: t.ceo === 1, wende: (t.wende ?? 0) > 0, prog: (t.prognose ?? 0) > 0, deal: (t.uebernahme ?? 0) > 0, akt: (t.aktivist ?? 0) > 0,
        topHat: !!d.topFirma && String(d.top ?? '').includes(String(d.topFirma).replace(/ (AG|SE|KGaA)$/, '')) };
    },
    rules: {
      text: [
        { if: '!leer', t: [
          '<zahl> – <mitte>[?cont:; <fort>][?zeug:; <zeug>].',
          '„{top|ohnepunkt}“ – [mit dieser Meldung begann die Woche erst richtig|das war die Nachricht der Woche|so lautete die Schlagzeile, über die alle sprachen]; <zahl_kl>[?cont:, <fort>][?zeug:; <zeug>].',
          { if: '!topHat', t: '{topFirma} [stand diese Woche ganz vorn|lieferte die Geschichte der Woche|war das Gesprächsthema der Woche|bestimmte die Schlagzeilen der Woche] („{top|ohnepunkt}“); <zahl_kl>[?cont:, <fort>][?zeug:; <zeug>].' },
          'Die Firmenwoche [im Überblick|kompakt|in Kürze|auf einen Blick]: <zahl_kl> – <mitte>[?cont:; <fort>][?zeug:; <zeug>].',
          '[Rückblick auf die Firmenwoche|Unser Wochenblick auf die Firmen|Zum Wochenende ein Blick in die Chefetagen]: <zahl_kl>, und <mitte>[?cont:; <fort>][?zeug:; <zeug>].',
          'Wer diese Woche nur eine Meldung gelesen hat, las wohl diese: „{top|ohnepunkt}“[?!topHat: von {topFirma}]; <zahl_kl>[?cont:, <fort>][?zeug:; <zeug>].',
        ] },
        { if: 'leer', t: ['<ruhig>[?zeug:; <zeug>].'] },
      ],
      zahl_kl: [
        { if: 'eins', t: ['[weitere Firmengeschichten gab es nicht|es blieb die einzige Firmengeschichte der Woche|mehr hatten die Vorstandsetagen nicht zu bieten]'] },
        { if: 'viele', t: ['[insgesamt|alles in allem|zusammen] [zählte die Redaktion|gab es|kamen] {n} Firmengeschichten[?ceoDa: mit {ceo|stueck:Wechsel:Wechseln:einem} an der Spitze][?deal & ceoDa: und einem Übernahmekampf][?deal & !ceoDa:, darunter ein Übernahmekampf]', '{n} Firmengeschichten [prägten|füllten|bestimmten] [die Woche|die Seiten|den Wochenblick][?prog:, auch bei den Prognosen tat sich etwas][?akt:, ein Aktivist meldete sich]'] },
      ],
      zahl: [
        { if: 'eins', t: ['[Eine Firmengeschichte prägte|Nur eine Firmengeschichte bestimmte|Eine einzige Geschichte beherrschte] die Woche an der Börse in Wiborien', '[Nur eine Firma|Eine einzige Firma] [sorgte diese Woche für Schlagzeilen|bestimmte diese Woche die Gespräche|stand diese Woche im Rampenlicht]'] },
        { if: 'viele', t: ['[An der Börse in Wiborien prägten|In Wiborien bestimmten] {n} Firmengeschichten die Woche[?ceoEins:, darunter ein Wechsel an der Spitze][?ceoDa & !ceoEins:, darunter {ceo} Wechsel an der Spitze][?deal: und ein Übernahmekampf][?wende & !deal: und eine geglückte Wende]', '[In {n} Vorstandsetagen|Bei {n} Firmen] [war diese Woche Bewegung|ging es diese Woche hoch her|fielen diese Woche Entscheidungen][?prog:, auch bei den Prognosen tat sich etwas][?akt:, und ein Aktivist meldete sich]'] },
      ],
      mitte: ['im Mittelpunkt [steht|stand] die Meldung „{top|ohnepunkt}“', { if: '!topHat', t: ['[die wichtigste Nachricht|die Geschichte der Woche] [kam von|lieferte] {topFirma} („{top|ohnepunkt}“)', '[am meisten Gesprächsstoff lieferte|ganz oben auf der Liste steht|das Thema der Woche setzte] {topFirma} mit „{top|ohnepunkt}“'] }, { if: 'topHat', t: ['[die wichtigste Nachricht|die Geschichte der Woche] lautete „{top|ohnepunkt}“', '[am meisten Gesprächsstoff lieferte|ganz oben auf der Liste stand] die Meldung „{top|ohnepunkt}“'] }],
      fort: [{ if: 'contEins', t: ['eine Geschichte geht aus der Vorwoche weiter', '[dazu|außerdem] [setzt sich eine Geschichte aus der Vorwoche fort|knüpft eine Geschichte an die Vorwoche an]'] }, { if: '!contEins', t: ['{nCont} Geschichten gehen aus der Vorwoche weiter', '[dazu|außerdem] [setzen sich {nCont} Geschichten aus der Vorwoche fort|knüpfen {nCont} Geschichten an die Vorwoche an]'] }],
      zeug: ['dazu kommen {zeugnisse} Vorstandszeugnisse zum Saisonende', '[außerdem|und zum Saisonende] [erscheinen|gibt es] {zeugnisse} Vorstandszeugnisse[ mit Licht und Schatten|, die besten und die schwächsten im Überblick|]'],
      ruhig: [
        '[Eine ruhige Woche in den Vorstandsetagen|Stille in den Chefetagen|Ruhe in den Konzernzentralen|Eine Woche ohne große Firmengeschichten|Kaum Bewegung in den Chefetagen|Wenig Neues aus den Vorständen|Flaute bei den Firmengeschichten|Sendepause in den Konzernzentralen] [an der Börse in Wiborien|in Wiborien]: [keine Firma meldete einen Wechsel an der Spitze, eine Wende oder eine neue Prognose|weder Chefwechsel noch Wenden noch neue Prognosen|nichts, was die Firmen grundlegend verändert hätte|die Vorstände arbeiteten im Stillen] – [und das ist nicht unbedingt ein schlechtes Zeichen|Zeit, die bekannten Geschichten nachzulesen|die Leser dürfen durchatmen|die nächste Woche kommt bestimmt]',
      ],
    },
    beispiel(i) {
      const d = wuerfel(i, 'fwa');
      const n = d.int(0, 6);
      const f = firmaBsp(d);
      const top = n ? ereignisBsp(d, f.name, d.one(THEMEN))[0] : null;
      return { n, top, topFirma: f.name, nCont: n ? d.int(0, Math.min(3, n)) : 0, zeugnisse: d.chance(0.2) ? d.int(5, 40) : null,
        themen: n ? { ceo: d.int(0, 2), wende: d.int(0, 1), prognose: d.int(0, 2), uebernahme: d.int(0, 1), aktivist: d.int(0, 1) } : {} };
    },
  },

  // ==================================================================== Kommentar der Redaktion
  /** Daten: {pos, neg (Zahl guter/schlechter Geschichten), ceo (Vorstandswechsel), n (Geschichten), firmen: [Namen]} */
  'firmWeek.kommentar': {
    llm: 'pressPaper', label: 'Firmen der Woche: Kommentar', len: [100, 700], titleMax: 80,
    check: { facts },
    vars(d) {
      const n = d.n ?? 0, pos = d.pos ?? 0, neg = d.neg ?? 0;
      return { leer: !(n > 0), ohneWertung: n > 0 && pos === 0 && neg === 0, nw: neg === 1 ? 'Nachricht' : 'Nachrichten', nurPos: pos > 0 && neg === 0, nurNeg: neg > 0 && pos === 0, licht: pos > neg, schatten: neg > pos, gemischt: pos === neg, posEins: pos === 1, ceoDa: (d.ceo ?? 0) > 0, ceoEins: d.ceo === 1, f1: d.firmen?.[0] ?? null, f2: d.firmen?.[1] ?? null };
    },
    rules: {
      titel: [
        { if: 'licht', t: ['Mehr Licht als Schatten', 'Eine Woche mit Rückenwind', 'Gute Nachrichten überwiegen', 'Die Chefetagen liefern'] },
        { if: 'schatten', t: ['Unruhige Vorstandsetagen', 'Eine Woche der Sorgenkinder', 'Mehr Schatten als Licht', 'Gegenwind in den Chefetagen'] },
        { if: 'gemischt & !ohneWertung & !leer', t: ['Gemischte Bilanz', 'Licht und Schatten', 'Eine Woche ohne klare Richtung', 'Von allem etwas'] },
        { if: 'ohneWertung | leer', t: ['Eine Woche ohne klare Richtung', 'Sachliche Tage in den Chefetagen', 'Ruhige Tage in den Chefetagen', 'Wenig Lärm aus den Firmen'] },
      ],
      text: [{ if: '!leer', t: ['<bilanz> <lehre>'] }, { if: 'leer', t: ['<leer>'] }],
      bilanz: [
        { if: 'nurPos', t: ['[Nur gute Nachrichten|Ausschließlich gute Nachrichten|Lauter Erfolgsmeldungen] aus den Firmen in dieser Woche[?f1: – vorn dabei {f1}][?ceoDa:; <ceo>].', '[Sonnenschein in den Chefetagen|Eine Woche zum Durchatmen|Rückenwind für die Firmen]: [nur gute Nachrichten|lauter Erfolgsmeldungen][?f1:, angeführt von {f1}][?ceoDa:; <ceo>].', '[Die Wochenbilanz|Der Saldo der Woche] [fällt ungetrübt aus|kennt nur eine Richtung]: [lauter gute Nachrichten|nur Erfolgsmeldungen aus den Firmen][?f1:, angeführt von {f1}][?ceoDa:; <ceo>].'] },
        { if: 'nurNeg', t: ['[Nur schlechte Nachrichten|Lauter Hiobsbotschaften|Lauter Rückschläge] aus den Firmen in dieser Woche[?f1: – vorn dabei {f1}][?ceoDa:; <ceo>].', '[Gewitter in den Chefetagen|Eine Woche zum Vergessen|Gegenwind für die Firmen]: [nur schlechte Nachrichten|lauter Hiobsbotschaften][?f1:, allen voran bei {f1}][?ceoDa:; <ceo>].', '[Die Wochenbilanz|Der Saldo der Woche] [fällt trüb aus|kennt nur eine Richtung]: [nur Hiobsbotschaften aus den Firmen|lauter Rückschläge][?f1:, allen voran bei {f1}][?ceoDa:; <ceo>].'] },
        { if: 'ohneWertung', t: ['[Die Firmenmeldungen der Woche waren weder ausgesprochen gut noch schlecht|Die Meldungen der Woche waren vor allem sachlich][?f1: – vorn dabei {f1}][?ceoDa:; <ceo>].', '[Eine Woche der sachlichen Meldungen|Viel Sachliches, wenig Wertendes]: [weder Jubel noch Sorgen aus den Firmen|nichts, was eindeutig gut oder schlecht wäre][?f1:, am meisten bewegte {f1}][?ceoDa:; <ceo>].'] },
        { if: '!nurPos & !nurNeg & !ohneWertung', t: [
          '[Aus den Firmen kamen|Die Firmen lieferten] in dieser Woche {pos|stueck:gute:gute:eine} und {neg|stueck:schlechte:schlechte:eine} {nw}[?f1: – vorn dabei {f1}][?f2: und {f2}][?ceoDa:; <ceo>].',
          '[Unterm Strich|In der Summe|Zählt man zusammen] [kommen|stehen] {pos|stueck:gute:gute:eine} [auf|gegen] {neg|stueck:schlechte:schlechte:eine} {nw} aus den Firmen[?f1:, am meisten bewegte {f1}][?ceoDa:; <ceo>].',
          '[Die Bilanz der Woche|Die Wochenbilanz|Der Saldo der Woche]: [{pos|stueck:gute:gute:eine} und {neg|stueck:schlechte:schlechte:eine}|{pos|stueck:erfreuliche:erfreuliche:eine} und {neg|stueck:unerfreuliche:unerfreuliche:eine}] {nw}[?f1: – mit {f1} im Mittelpunkt][?ceoDa:; <ceo>].',
          'Gute Nachrichten: {pos}, schlechte: {neg} – [so sieht die Firmenwoche aus|das ist die Ausbeute dieser Woche|so fällt die Woche in den Chefetagen aus][?f1:, und {f1} stand im Mittelpunkt][?ceoDa:; <ceo>].',
          '[Licht und Schatten|Gemischte Gefühle|Ein Auf und Ab] in den Firmen: [?posEins:eine gute Nachricht stand][?!posEins:{pos} gute Nachrichten standen] {neg|stueck:schlechten:schlechten:einer} gegenüber[?f1: – vorn dabei {f1}][?ceoDa:; <ceo>].',
          '[Wer die Firmenmeldungen der Woche zählt|Wer die Meldungen nachzählt|Beim Nachzählen], [kommt auf|findet] {pos|stueck:gute:gute:eine} und {neg|stueck:schlechte:schlechte:eine} {nw}[?f1:, die meisten Schlagzeilen machte {f1}][?ceoDa:; <ceo>].',
        ] },
      ],
      ceo: [{ if: 'ceoEins', t: ['ein Vorstandswechsel zeigt, wie schnell sich die Führung ändern kann', '[ein Wechsel an der Spitze|ein neuer Chef] [erinnert daran|zeigt], dass [Vorstände auf Zeit regieren|Geduld in den Aufsichtsräten endlich ist]'] }, { if: '!ceoEins', t: ['{ceo} Vorstandswechsel zeigen, wie schnell sich die Führung ändern kann', '[gleich {ceo} Wechsel an der Spitze|{ceo} neue Chefs in einer Woche] [zeigen|beweisen], [dass die Aufsichtsräte die Geduld verloren haben|wie groß die Unruhe ist]'] }],
      lehre: [
        '[Wer Aktien hält|Wer investiert ist|Wer Anteile besitzt], liest die Mitteilungen der Firmen genau – [Prognosen sind nur so viel wert wie die Glaubwürdigkeit des Vorstands|Zusagen zählen erst, wenn sie eingelöst sind|zwischen Ankündigung und Ergebnis liegt oft ein Quartal][?f1:, das gilt für {f1} wie für alle anderen].',
        '[Für Anleger|Für Aktionäre|Für alle, die Aktien halten,] [gilt|bleibt]: [genau lesen, nüchtern rechnen|Ankündigungen sind keine Ergebnisse|ein Vorstand ist so gut wie seine Zahlen][?f1: – bei {f1} ebenso wie anderswo].',
        '[Nicht jede Schlagzeile|Nicht jede Mitteilung] [verändert eine Firma|ist eine Wende], [aber|doch] [manche Woche|diese Woche] [zeigt|verrät] mehr über [die Vorstände|die Chefetagen] als ein ganzes Quartal[?f1: – {f1} ist das beste Beispiel][?!f1: – auch in einer Woche mit {n} Geschichten].',
      ],
      leer: ['[Eine Woche ohne große Firmengeschichten|Eine stille Woche in den Firmen|Ruhe in den Chefetagen] [ist keine verlorene Woche|ist kein schlechtes Zeichen|kann auch Stärke bedeuten]: [Strategien brauchen Zeit, und nicht jedes Quartal bringt eine Wende|Umbauten wirken leise, und Prognosen halten auch ohne Schlagzeilen|gute Arbeit macht selten Lärm|die besten Strategien wirken oft im Stillen]. [Für Anleger|Für Aktionäre|Für alle, die Aktien halten,] [heißt das|bedeutet das|ist das die Gelegenheit]: [in Ruhe die Mitteilungen der letzten Wochen nachlesen|die eigenen Werte prüfen, bevor die nächste Schlagzeile kommt|Geduld üben, denn die nächste Wende kommt bestimmt|die Zeit nutzen, um Vorstände an ihren Zusagen zu messen].'],
    },
    beispiel(i) {
      const d = wuerfel(i, 'fwk');
      const n = d.chance(0.08) ? 0 : d.int(1, 6);
      const pos = d.int(0, n), neg = d.int(0, n - pos);
      return { n, pos, neg, ceo: n ? d.int(0, 2) : 0, firmen: n ? d.some(COMPANIES, Math.min(2, n)).map((c) => c.name) : [] };
    },
  },
};
