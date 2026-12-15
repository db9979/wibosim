// Gebiet B – Volk: Stimmungsbericht, Reportage, Bürgerstimmen, Proteste, Umfrage-Kommentar, Frag das Volk und die
// Reaktionen auf Gesetze. Daten kommen aus popvoice.js bzw. population.js (Form siehe jeweils „Daten:“).
import { nomen, liste } from '../../de.js';
import { person } from '../gemeinsam/index.js';
import { GRUPPEN_IDS, GRUPPE_NAMEN, VERBAND, ROLLEN, ORTE_GRUPPE, FORDERUNGEN, grundNomen, lageWort, stimmungsKlasse } from './figuren.js';
import { dice, wochenFakten, TITEL } from './beispiele.js';
import { reiheBeispiel } from '../gemeinsam/index.js';
import { NPC_PARTIES, SECTORS } from '../../../world.js';
import { mitKontext } from '../../kontext.js';   // Kontext kx: Wetter, Kalender, Lokales (Stimmen, Sprüche, Regionalzeitungen)
import { parteiNomen } from './parteien.js';

/** Gruppe mit wechselnder Wendung (erste Wendung = Grundform, gewichtet) */
export function gruppeVar(h, id, key) {
  const list = GRUPPE_NAMEN[id] ?? GRUPPE_NAMEN.arbeit;
  return h.chance(0.4) ? list[0] : h.pick(list, `gn.${id}.${key}`);
}
/** Rolle und Person einer Gruppe (Beruf passend zum Vornamen) */
export function rollePerson(h, id, key) {
  const [rolle, w] = h.pick(ROLLEN[id] ?? ROLLEN.arbeit, `rolle.${id}`);
  return { ...person(h, key, { weiblich: w, orte: ORTE_GRUPPE[id] }), rolle };
}
const factsAll = (d) => `${JSON.stringify(d)} 100 50`;
const institutNomen = (name) => {
  const n = String(name ?? 'die Hochrechnung');
  return n.startsWith('die ') ? nomen('f', n.slice(4)) : nomen('n', n);
};

// Auftakt und Nachsatz der Bürgerstimmen je Gruppe (Sprechweise)
const STIMMEN_RAHMEN = {
  auftakt_arbeit: [{ w: 5, t: '' }, 'Ganz ehrlich:', 'Ich sag es, wie es ist:', 'Mal ehrlich:', 'Kurz gesagt:'],
  auftakt_rente: [{ w: 5, t: '' }, 'Also ich sage Ihnen:', 'In meinem Alter sieht man das so:', 'Wissen Sie was?', 'Eines kann ich Ihnen sagen:'],
  auftakt_unter: [{ w: 5, t: '' }, 'Rein betriebswirtschaftlich:', 'Unterm Strich:', 'Klartext:', 'Ganz nüchtern betrachtet:'],
  auftakt_jung: [{ w: 5, t: '' }, 'Ehrlich:', 'Mal ganz ehrlich:', 'Krass, aber wahr:', 'Ich sag es direkt:'],
  auftakt_land: [{ w: 5, t: '' }, 'Bei uns draußen ist das so:', 'Ich sag mal so:', 'Auf dem Hof sieht man das so:', 'Tja, was soll ich sagen:'],
  nachsatz_arbeit: [{ w: 5, t: '' }, '– so sieht es aus', '– das sagen alle in der Schicht', '– fragen Sie die Kollegen'],
  nachsatz_rente: [{ w: 5, t: '' }, '– das hätte ich nie gedacht', '– so ist das heute', '– traurig, aber wahr'],
  nachsatz_unter: [{ w: 5, t: '' }, '– so einfach ist die Rechnung', '– das ist die Realität im Betrieb', '– Punkt'],
  nachsatz_jung: [{ w: 5, t: '' }, '– echt jetzt', '– das nervt', '– so sieht es aus bei uns'],
  nachsatz_land: [{ w: 5, t: '' }, '– wie jedes Jahr', '– das weiß hier jeder', '– da beißt die Maus keinen Faden ab'],
};
/** Bürgerstimme: Auftakt (mit Doppelpunkt, damit der Großbuchstabe passt), Zitat, Nachsatz */
const stimmeText = (rule) => [`<auftakt_{gruppe}> <${rule}> <nachsatz_{gruppe}>.`];

export const VOLK = {
  // ==================================================================== Stimmungsbericht der Woche
  /** Daten: popvoice.weekFacts() – gruppen[{id, stimmung, veraenderung, gruende[{grund, wirkung}]}], inflation, arbeitslosigkeit, haushaltskrise, konsumklima */
  popWeek: {
    label: 'Stimmungsbericht der Woche', len: [120, 780],
    check: { facts: (d, v) => `${factsAll(d)} ${v.spanne}` },
    /** Stimmungsreihe je Gruppe aus dem Spielstand (population.js history, ein Wert je Tag) */
    reihen: (g) => {
      const h = g.pop?.history ?? [];
      if (h.length < 5) return null;
      const ids = Object.keys(h.at(-1)?.mood ?? {});
      return Object.fromEntries(ids.map((id) => [id, h.slice(-60).map((x) => x.mood?.[id]).filter(Number.isFinite)]));
    },
    vars(f, h) {
      const gs = [...(f.gruppen ?? [])].sort((a, b) => b.stimmung - a.stimmung || a.id.localeCompare(b.id));
      const grp = (x, key) => {
        if (!x) return null;
        const neg = (x.gruende ?? []).find((r) => r.wirkung < 0), pos = (x.gruende ?? []).find((r) => r.wirkung > 0);
        const fr = f.reihen?.[x.id]?.length >= 5 ? h.de.reihenFakten(f.reihen[x.id]) : null;
        return { id: x.id, g: gruppeVar(h, x.id, key), stimmung: x.stimmung, chg: x.veraenderung, veraendert: !!x.veraenderung, plus: x.veraenderung > 0, lage: lageWort(x.stimmung),
          f: fr, hoch: (fr?.hochTage ?? 0) >= 7, tief: (fr?.tiefTage ?? 0) >= 7,
          grundNeg: neg ? grundNomen(neg.grund) : null, grundPos: pos ? grundNomen(pos.grund) : null };
      };
      const best = grp(gs[0], 'best'), worst = grp(gs.at(-1), 'worst');
      const m = [...(f.gruppen ?? [])].filter((x) => Math.abs(x.veraenderung) >= 3).sort((a, b) => Math.abs(b.veraenderung) - Math.abs(a.veraenderung))[0];
      const mover = m && m.id !== best?.id && m.id !== worst?.id ? grp(m, 'mover') : null;
      return { best, worst, mover, krise: !!f.haushaltskrise, fakt: !!(best?.hoch || worst?.tief), worstNeg: (worst?.stimmung ?? 50) < 45, bestPos: (best?.stimmung ?? 50) >= 55, spanne: (best?.stimmung ?? 0) - (worst?.stimmung ?? 0) };
    },
    rules: {
      text: [
        '<einstieg> [?fakt:<gruppe_fakt>] <grund_worst> [?65:<grund_best>] [?mover:<mover>] <hintergrund> [?30:<ausblick>]',
        '<einstieg> [?mover:<mover>] <grund_worst> [?fakt:<gruppe_fakt>] <hintergrund>',
        '<hintergrund_vorn> <einstieg> [?fakt:<gruppe_fakt>] <grund_worst> [?55:<grund_best>]',
        '<einstieg> <grund_worst> [?70:<grund_best>] <hintergrund>',
        // Kontext: Einstieg aus Kalender und Wetter, ein Stück Lokalkolorit (Straßenstimme, Redensart, Regionalzeitung)
        { if: 'kx.auftakt | kx.lokal.eins', w: 2, t: [
          '[?kx.auftakt:<kx_auftakt> ]<einstieg> <grund_worst> [?kx.lokal.eins:<kx_lokal> ]<hintergrund>',
          '<einstieg> [?mover:<mover>] <grund_worst> [?kx.lokal.eins:<kx_lokal>]',
        ] },
      ],
      // Zahlen erzählen aus der Stimmungsreihe (population.js history): so zufrieden/unzufrieden wie seit … nicht
      gruppe_fakt: [
        { if: 'best.hoch', t: ['[So zufrieden waren {best.g|nom} seit {best.f.hochTage} Tagen nicht|Einen höheren Wert hatten {best.g|nom} zuletzt vor {best.f.hochTage} Tagen|Für {best.g|akk} ist das der beste Stand seit {best.f.hochTage} Tagen][ – <gf_nach>|].'] },
        { if: 'worst.tief', t: ['[So unzufrieden waren {worst.g|nom} seit {worst.f.tiefTage} Tagen nicht|Einen tieferen Wert hatten {worst.g|nom} zuletzt vor {worst.f.tiefTage} Tagen|Für {worst.g|akk} ist das der schlechteste Stand seit {worst.f.tiefTage} Tagen][ – <gf_nach>|].'] },
      ],
      gf_nach: ['ein Ausschlag, der auffällt', 'das zeigt die Reihe der täglichen Werte', 'ein Wert, den die Parteien genau lesen werden', 'eine deutliche Bewegung'],
      wv: ['zur Vorwoche', 'gegenüber der Vorwoche', 'im Wochenvergleich', 'binnen einer Woche', 'seit der letzten Auswertung'],
      chg_best: [{ if: 'best.veraendert', t: ' ({best.chg|signed:0} <wv>)' }, { if: '!best.veraendert', t: [' (wie in der Vorwoche)', ' (unverändert zur Vorwoche)', ' (ohne Veränderung)'] }],
      chg_worst: [{ if: 'worst.veraendert', t: ' ({worst.chg|signed:0} <wv>)' }, { if: '!worst.veraendert', t: [' (wie in der Vorwoche)', ' (keine Veränderung zur Vorwoche)', ' (stabil)'] }],
      // dieselbe Angabe ohne Klammer – für Stellen, die schon in Klammern stehen (keine Klammer in der Klammer)
      chg_best_k: [{ if: 'best.veraendert', t: ', {best.chg|signed:0} <wv>' }, { if: '!best.veraendert', t: [', wie in der Vorwoche', ', unverändert'] }],
      chg_worst_k: [{ if: 'worst.veraendert', t: ', {worst.chg|signed:0} <wv>' }, { if: '!worst.veraendert', t: [', wie in der Vorwoche', ', stabil'] }],
      derzeit: ['derzeit', 'aktuell', 'in dieser Woche', 'im Moment', 'zurzeit'],
      einstieg: [
        'Am zufriedensten [sind|zeigen sich] <derzeit> {best.g|nom} mit {best.stimmung} von 100 Punkten<chg_best>, am unzufriedensten {worst.g|nom} mit {worst.stimmung} Punkten<chg_worst>.',
        '[Die Auswertung dieser Woche|Der neue Stimmungsbericht|Die Wochenbilanz der Stimmung|Die jüngste Erhebung] zeigt [ein klares Gefälle|deutliche Unterschiede|ein gemischtes Bild|eine breite Spanne]: [Vorn|Ganz oben|An der Spitze] {best.g|num:liegt:liegen} {best.g|nom} mit {best.stimmung} von 100 Punkten<chg_best>, [Schlusslicht|ganz unten|am Ende der Tabelle] {worst.g|num:ist:sind} {worst.g|nom} mit {worst.stimmung} Punkten<chg_worst>.',
        { if: 'worstNeg', t: '{best.g|nom|cap} {best.g|num:blickt:blicken} <derzeit> [am gelassensten|am zuversichtlichsten|am entspanntesten] auf die Lage – {best.stimmung} von 100 Punkten<chg_best> –, während {worst.g|nom} mit {worst.stimmung} Punkten<chg_worst> [am meisten {worst.g|num:hadert:hadern}|die schlechteste Laune {worst.g|num:hat:haben}|am skeptischsten {worst.g|num:ist:sind}|am deutlichsten {worst.g|num:murrt:murren}].' },
        { if: '!worstNeg', t: 'Die Stimmung im Land ist [recht ausgeglichen|ohne große Ausreißer|bemerkenswert ruhig]: {best.g|nom|cap} {best.g|num:kommt:kommen} auf {best.stimmung} von 100 Punkten<chg_best>, {worst.g|nom} auf {worst.stimmung} Punkte<chg_worst>.' },
        'Wer ist in Wiborien [gerade|derzeit|diese Woche] zufrieden und wer nicht – [die Antwort fällt deutlich aus|die Auswertung gibt Auskunft|die Zahlen sind eindeutig]: [Vorn|An der Spitze|Obenauf] {best.g|num:steht:stehen} {best.g|nom} ({best.stimmung} von 100 Punkten<chg_best_k>), [am Ende|ganz hinten|am unteren Ende] {worst.g|nom} ({worst.stimmung} Punkte<chg_worst_k>).',
        { if: 'spanne>=2', t: '{spanne} Punkte trennen [in dieser Woche|derzeit|aktuell] die zufriedenste von der unzufriedensten Gruppe: {best.g|nom|cap} {best.g|num:kommt:kommen} auf {best.stimmung} von 100<chg_best>, {worst.g|nom} nur auf {worst.stimmung}<chg_worst>.' },
        '[Mit {best.stimmung} von 100 Punkten<chg_best>|Bei {best.stimmung} von 100 Punkten<chg_best>] {best.g|num:führt:führen} {best.g|nom} [die Stimmungstabelle|das Feld] an; {worst.g|nom} {worst.g|num:bildet:bilden} mit {worst.stimmung} Punkten<chg_worst> [das Schlusslicht|den Abschluss].',
      ],
      grund_worst: [
        { if: 'worst.grundNeg & worstNeg', t: [
          'Bei {worst.g|dat} {worst.grundNeg|num:drückt:drücken} [vor allem|besonders|in erster Linie] {worst.grundNeg|nom} auf die [Laune|Stimmung].',
          'Was {worst.g|akk} [umtreibt|ärgert|beschäftigt|wurmt]? [Vor allem|In erster Linie|Zuallererst] {worst.grundNeg|nom}.',
          '{worst.g|nom|cap} {worst.g|num:hadert:hadern} [vor allem|besonders|am meisten] mit {worst.grundNeg|dat}[, so die Auswertung|].',
          'Den größten Ausschlag nach unten {worst.grundNeg|num:gibt:geben} bei {worst.g|dat} {worst.grundNeg|nom}.',
          '[Der wichtigste Grund für den Unmut|Hauptgrund für die schlechte Laune|Der stärkste Bremsklotz] bei {worst.g|dat}: {worst.grundNeg|nom}.',
          '[Schwer|Am schwersten] {worst.grundNeg|num:lastet:lasten} {worst.grundNeg|nom} auf {worst.g|dat}.',
        ] },
        { if: '!worst.grundNeg & worstNeg', t: [
          'Bei {worst.g|dat} sticht [kein einzelner Grund|kein bestimmtes Ereignis|keine einzelne Entscheidung] heraus – [es ist die allgemeine Lage|es ist die Summe des Alltags|es ist das Gesamtbild][, so die Auswertung|, heißt es im Bericht|].',
          'Einen einzelnen Auslöser gibt es bei {worst.g|dat} nicht; es ist die Summe vieler [kleiner Sorgen|kleiner Ärgernisse|Belastungen im Alltag].',
          '[Woran es liegt|Warum das so ist|Wo der Schuh drückt], lässt sich bei {worst.g|dat} nicht an einem Punkt festmachen – es ist die allgemeine Lage.',
          '[Ein bestimmtes Gesetz|Ein einzelnes Ereignis|Eine bestimmte Entscheidung] steckt bei {worst.g|dat} [nicht dahinter|offenbar nicht dahinter|kaum dahinter]; [die Lage insgesamt drückt|die allgemeine Stimmung drückt|es ist eher ein Gefühl des Stillstands|es ist eher Verdruss über vieles zugleich].',
        ] },
        { if: '!worstNeg', t: [
          'Selbst bei {worst.g|dat} ist die Lage {worst.lage} – echte Sorgen sind [derzeit|im Moment] selten.',
          '[Auch|Sogar] {worst.g|nom} {worst.g|num:liegt:liegen} damit [im Bereich|in der Zone], den die Auswertung als {worst.lage} beschreibt.',
          'Ein Stimmungstief ist das nicht: {worst.g|nom|cap} {worst.g|num:gilt:gelten} mit diesem Wert als {worst.lage}.',
        ] },
      ],
      grund_best: [
        { if: 'best.grundPos', t: [
          '{best.g|nom|cap} {best.g|num:profitiert:profitieren} [dagegen|hingegen|vor allem] von {best.grundPos|dat}.',
          'Rückenwind {best.g|num:bekommt:bekommen} {best.g|nom} [durch|vor allem durch] {best.grundPos|akk}.',
          'Bei {best.g|dat} {best.grundPos|num:hebt:heben} [vor allem|besonders] {best.grundPos|nom} die Stimmung.',
          'Für gute Laune {best.grundPos|num:sorgt:sorgen} bei {best.g|dat} [vor allem|zuerst|in erster Linie] {best.grundPos|nom}.',
          '[Freundlicher|Heller] wird das Bild bei {best.g|dat} durch {best.grundPos|akk}.',
        ] },
        { if: '!best.grundPos & bestPos', t: [
          'Bei {best.g|dat} gibt es [keinen einzelnen Grund|keinen besonderen Auslöser|kein einzelnes Ereignis] – es läuft [einfach|schlicht|derzeit] [rund|ordentlich|ohne große Störungen][, und das merkt man|, sagen die Befragten|].',
          '{best.g|nom|cap} {best.g|num:profitiert:profitieren} [von der allgemeinen Lage|vom Gesamtbild|von ruhigen Wochen], nicht von [einer einzelnen Entscheidung|einem bestimmten Gesetz|einem besonderen Ereignis][ – <best_zus>|].',
        ] },
      ],
      mover: [
        '[Am stärksten bewegt hat sich die Stimmung|Die größte Veränderung gab es|Den größten Sprung machte die Stimmung|Am meisten Bewegung gab es] bei {mover.g|dat}: {mover.chg|signed:0} Punkte [in einer Woche|binnen sieben Tagen|seit der letzten Auswertung].',
        { if: 'mover.plus', t: ['[Deutlich|Spürbar|Merklich] besser gelaunt als vor einer Woche {mover.g|num:ist:sind} {mover.g|nom} ({mover.chg|signed:0} Punkte).', '{mover.g|nom|cap} {mover.g|num:legt:legen} am kräftigsten zu: {mover.chg|signed:0} Punkte [binnen einer Woche|in sieben Tagen].'] },
        { if: '!mover.plus', t: ['[Spürbar|Deutlich|Merklich] abgekühlt hat sich die Stimmung bei {mover.g|dat} ({mover.chg|signed:0} Punkte).', 'Den deutlichsten Rückgang [verzeichnen|zeigen|melden] {mover.g|nom}: {mover.chg|signed:0} Punkte [binnen einer Woche|in sieben Tagen].'] },
      ],
      hg_intro: ['Im Hintergrund', 'Die Rahmendaten', 'Zum Vergleich die Konjunktur', 'Der Blick auf die Wirtschaft', 'Zur Einordnung', 'Dazu die nackten Zahlen', 'Die Konjunktur in Kürze', 'Der wirtschaftliche Rahmen'],
      // Aufzählung in einer Bauart (alle mit Artikel, alle ohne …) – gemischt klang es nach Bausteinen; {konsumklima} steht im Dativ („89,2 Punkten“)
      hg_liste: [
        '[~&die Inflation bei {inflation}|die Arbeitslosigkeit bei {arbeitslosigkeit}|das Konsumklima bei {konsumklima}]',
        '[~&eine Inflation von {inflation}|eine Arbeitslosenquote von {arbeitslosigkeit}|ein Konsumklima von {konsumklima}]',
        '[~&Teuerung bei {inflation}|Arbeitslosigkeit bei {arbeitslosigkeit}|Konsumklima bei {konsumklima}]',
        '[~&die Teuerung mit {inflation}|die Arbeitslosenquote mit {arbeitslosigkeit}|das Konsumklima mit {konsumklima}]',
      ],
      hg_krise: [', dazu die Haushaltskrise', ' – und der Staat steckt in der Haushaltskrise', '; obendrein belastet die Haushaltskrise', ', während der Staat in der Haushaltskrise steckt'],
      best_zus: ['das kann sich schnell ändern', 'immerhin', 'ein seltener Luxus', 'zumindest für den Moment', 'ganz ohne Zutun der Politik'],
      hg_deut: ['das prägt die Laune', 'das schlägt auf die Stimmung durch', 'das erklärt manches', 'das spüren die Menschen im Alltag', 'davon hängt viel ab', 'das wirkt im Hintergrund mit', 'das bleibt nicht ohne Folgen'],
      hintergrund: [
        '<hg_intro>: <hg_liste>[?krise:<hg_krise>].',
        '<hg_intro>: <hg_liste>[?krise:<hg_krise>] – <hg_deut>.',
        '[Dazu passen die Zahlen|Die Konjunktur liefert den Rahmen|Wirtschaftlich sieht es so aus|Die Wirtschaftsdaten dazu]: <hg_liste>[?krise:<hg_krise>][ – <hg_deut>|].',
      ],
      hintergrund_vorn: [
        '[Vorweg der Rahmen|Erst die Eckdaten|Zuerst die Konjunktur|Vorab die Wirtschaftslage]: <hg_liste>[?krise:<hg_krise>] – [so sieht der Rahmen aus|das ist die Ausgangslage|vor diesem Hintergrund wurde gefragt|<hg_deut>].',
        '[~&Konsumklima bei {konsumklima}|Inflation {inflation}|Arbeitslosigkeit {arbeitslosigkeit}][?krise:<hg_krise>]: [Das ist der Rahmen, in dem|Das ist die Lage, in der|Das sind die Eckdaten, unter denen] die Gruppen ihre Stimmung [abgeben|einschätzen].',
      ],
      ausblick: [
        '[Für die Regierung|Für die Opposition|Für die Fraktionen] [ist das|bleibt das|wird das] [ein Fingerzeig|ein Warnsignal|ein Thema] – [gerade mit Blick auf|vor allem wegen|nicht zuletzt wegen] {worst.g|gen}[, die bald wieder befragt werden|, deren Laune zählt|].',
        '[Für die Regierung|Für die Parteien im Parlament|In den Fraktionen] [ist das ein Fingerzeig|dürfte man genau hinschauen|lohnt ein genauer Blick auf {worst.g|akk}].',
        '[Der nächste Bericht|Die nächste Auswertung] zeigt, ob sich [der Trend hält|die Lage bei {worst.g|dat} bessert|das Gefälle verringert].',
        '[Ob sich das bis zur nächsten Woche ändert|Wie lange diese Verteilung hält|Ob {worst.g|nom} bald wieder aufholen|Ob {best.g|nom} vorn bleiben], [ist offen|bleibt abzuwarten|wird sich zeigen] – [viel hängt an den Preisen|die Konjunktur gibt den Takt vor|das Parlament hat es mit in der Hand|auch neue Gesetze können das Bild drehen].',
      ],
    },
    beispiel: mitKontext('popWeek', (i) => {
      const f = wochenFakten(i);
      if (i % 3) return f;
      const d = dice(i, 'reihe');
      return { ...f, reihen: Object.fromEntries(f.gruppen.map((x) => [x.id, reiheBeispiel(d.r, x.stimmung, x.veraenderung / 3, 20, 4).map((v) => Math.round(v))])) };
    }),
  },

  // ==================================================================== Reportage „Stimmung in Wiborien“ (je Gruppe ein Absatz)
  /** Daten: {gruppe: {id, stimmung, veraenderung, gruende[]}, person?: {name, vorname, rolle, ort}} – Person sonst aus dem Bestand */
  'popReport.absatz': {
    llm: 'popReport', label: 'Reportage: Absatz je Gruppe', len: [140, 640],
    check: { facts: factsAll },
    vars(d, h) {
      const x = d.gruppe ?? {};
      const r = (x.gruende ?? [])[0];
      const p = d.person ?? rollePerson(h, x.id, 'rep');
      return { x, p, g: gruppeVar(h, x.id, 'rep'), klasse: stimmungsKlasse(x.stimmung), lage: lageWort(x.stimmung), chg: x.veraenderung, veraendert: !!x.veraenderung,
        grund: r ? grundNomen(r.grund) : null, grundNeg: !!r && r.wirkung < 0, trend: Math.abs(x.veraenderung) <= 1 ? 'kaum verändert' : `${Math.abs(x.veraenderung) >= 4 ? 'deutlich' : 'leicht'} ${x.veraenderung > 0 ? 'gestiegen' : 'gesunken'}` };
    },
    ausgabe: (v) => ({ who: `${v.p.name}, ${v.p.rolle} aus ${v.p.ort}`, name: v.p.name }),
    rules: {
      text: [
        '<szene_{x.id}> <zitat> <lage> <grund>',
        '<szene_{x.id}> <lage> <zitat> <grund>',
        '<szene_{x.id}> <zitat> <grund> <lage>',
        '<zitat_vorn> <szene_{x.id}> <lage> <grund>',
      ],
      sagt: ['sagt', 'meint', 'erzählt', 'findet'],
      zitat: [
        '„<zitat_{x.id}_{klasse}>“, [sagt|meint|erzählt|findet] {p.vorname}.',
        '{p.vorname} [sagt|bringt es auf den Punkt|formuliert es so|sagt es ohne Umschweife]: „<zitat_{x.id}_{klasse}>.“',
        { if: 'klasse=="neg"', t: '„<zitat_{x.id}_{klasse}>“, [seufzt|schimpft|klagt] {p.vorname}.' },
        { if: 'klasse=="pos"', t: '„<zitat_{x.id}_{klasse}>“, [lacht|strahlt|freut sich] {p.vorname}.' },
        '„<zitat_{x.id}_{klasse}>“ – so [sieht|beschreibt|erlebt] {p.vorname} [die Lage|den Alltag|diese Wochen].',
      ],
      zitat_vorn: ['„<zitat_{x.id}_{klasse}>.“', '„<zitat_{x.id}_{klasse}>“ – [mit diesem Satz beginnt das Gespräch|das ist der erste Satz, der fällt|so begrüßt {p.vorname} den Besuch].'],
      woche: ['in dieser Woche', 'aktuell', 'derzeit', 'im Moment'],
      lage: [
        'Für {g|akk} insgesamt steht die Stimmung <woche> bei {x.stimmung} von 100 Punkten (<chgtext>) – {lage}.',
        'Die Stimmung {g|gen} liegt bei {x.stimmung} von 100 Punkten, {trend} [gegenüber der Vorwoche|im Vergleich zur Vorwoche|binnen einer Woche]; das gilt als {lage}.',
        '{g|nom|cap} {g|num:kommt:kommen} <woche> auf {x.stimmung} von 100 Punkten (<chgtext>) – [die Auswertung nennt das|das gilt als|in der Sprache der Statistik heißt das] {lage}.',
        '[In Zahlen|Nüchtern betrachtet|Die Statistik dazu]: {x.stimmung} von 100 Punkten für {g|akk}, {trend} [im Vergleich zur Vorwoche|binnen einer Woche] – {lage}.',
        '[Damit ist {p.vorname} nicht allein|{p.vorname} steht damit nicht allein]: {g|nom|cap} {g|num:kommt:kommen} auf {x.stimmung} von 100 Punkten ({lage}, <chgtext>).',
      ],
      chgtext: [{ if: 'veraendert', t: ['{chg|signed:0} zur Vorwoche', '{chg|signed:0} gegenüber der Vorwoche', '{chg|signed:0} in einer Woche'] }, { if: '!veraendert', t: ['wie in der Vorwoche', 'unverändert', 'ohne Veränderung'] }],
      grund: [
        { if: 'grund & grundNeg', t: ['[Belastend|Bedrückend] wirkt [vor allem|in erster Linie|zuerst] {grund|nom}.', '[Am meisten|Besonders schwer|Am stärksten] {grund|num:wiegt:wiegen} [für {g|akk}|in dieser Gruppe|dabei] {grund|nom}.', 'Was die Laune [trübt|drückt|verdirbt], ist [vor allem|zuerst|in erster Linie] {grund|nom}.', 'Den Ausschlag nach unten {grund|num:gibt:geben} [vor allem|wohl|offenbar] {grund|nom}.'] },
        { if: 'grund & !grundNeg', t: ['Gut tut [vor allem|in erster Linie|besonders] {grund|nom}.', 'Für Auftrieb {grund|num:sorgt:sorgen} [vor allem|zuerst|in erster Linie] {grund|nom}.', 'Positiv {grund|num:wirkt:wirken} [vor allem|besonders|spürbar] {grund|nom}.', 'Rückenwind [kommt|gibt es] [vor allem|zuerst] [von {grund|dat}|durch {grund|akk}].'] },
        { if: '!grund', t: [
          '[Einen einzelnen Grund|Einen bestimmten Auslöser|Ein einzelnes Ereignis] [gibt es [für {g|akk}|in dieser Gruppe|bei {g|dat}] nicht|nennt [hier|in dieser Gruppe] kaum jemand|sucht man [hier|bei {g|dat}] vergeblich] – es ist [die allgemeine Lage|das Gesamtbild|die Summe des Alltags].',
          '[Ein einzelner Auslöser|Ein bestimmter Anlass|Ein klarer Grund] lässt sich [für {g|akk}|in dieser Gruppe|hier] [nicht ausmachen|kaum benennen|nicht finden]; [es ist die allgemeine Lage|es ist eher das Gesamtbild|es ist die Stimmung im Land insgesamt|es sind die vielen Kleinigkeiten].',
          '[Woran es liegt|Warum das so ist|Was dahintersteckt], [kann|mag|will] {p.vorname} [nicht an einem Punkt festmachen|kaum benennen|nicht genau sagen] – [es ist die allgemeine Lage|eher das Gesamtbild|es sind viele kleine Dinge zugleich|es ist der Alltag insgesamt][, wie in vielen Gesprächen|, wie so oft|].',
          '[Ein bestimmtes Gesetz|Eine einzelne Entscheidung|Ein besonderes Ereignis] [nennt|erwähnt] {p.vorname} [nicht|nicht ausdrücklich|kaum]; [es geht eher um das Gesamtbild|es ist die Summe des Alltags|die allgemeine Lage zählt mehr|das Lebensgefühl insgesamt zählt].',
        ] },
      ],
    },
    beispiel: (i) => {
      const f = wochenFakten(i);
      const d = dice(i, 'rep');
      return { gruppe: d.one(f.gruppen) };
    },
  },

  // ==================================================================== Bürgerstimmen zu Konjunktur-Anlässen
  /** Daten: {gruppe: 'rente', anlass: 'inflation'|'jobs'|'budget'|'energy'|'protest'} → {text, wer, who} */
  'popVoices.stimme': {
    llm: 'popVoices', label: 'Bürgerstimme zu einem Anlass', len: [12, 150],
    felder: ['wer'], fieldMax: { wer: 80 },
    vars(d, h) { return { p: rollePerson(h, d.gruppe, 'st') }; },
    rules: { text: stimmeText('stimme_{anlass}_{gruppe}'), wer: ['{p.rolle} aus {p.ort}'], ...STIMMEN_RAHMEN },
    ausgabe: (v) => ({ who: `${v.p.rolle} aus ${v.p.ort}` }),
    beispiel: (i) => { const d = dice(i, 'st'); return { gruppe: d.one(GRUPPEN_IDS), anlass: d.one(['inflation', 'jobs', 'budget', 'energy', 'protest']) }; },
  },

  // ==================================================================== Reaktionen auf Gesetze (Bürgerstimmen, Frag das Volk)
  /** Daten: {gruppe, pos: true|false, titel?} → {text, wer, who} */
  'bevoelkerung.stimme': {
    llm: 'bevoelkerung', label: 'Bürgerstimme zu einem Gesetz', len: [12, 150],
    felder: ['wer'], fieldMax: { wer: 80 },
    vars(d, h) { return { p: rollePerson(h, d.gruppe, 'gs'), richtung: d.pos ? 'pos' : 'neg' }; },
    rules: { text: stimmeText('gesetz_{richtung}_{gruppe}'), wer: ['{p.rolle} aus {p.ort}'], ...STIMMEN_RAHMEN },
    ausgabe: (v) => ({ who: `${v.p.rolle} aus ${v.p.ort}` }),
    beispiel: (i) => { const d = dice(i, 'gs'); return { gruppe: d.one(GRUPPEN_IDS), pos: d.r() < 0.5, titel: d.one(TITEL) }; },
  },

  // ==================================================================== Protest- und Streikmeldungen
  /**
   * Daten: {gruppe, ort?, branche?: Name, anlass?: Grund-Label (population.js)} →
   * {text, speaker, role, demands, quote, org, city, where}
   */
  'popProtest.meldung': {
    llm: 'popProtest', label: 'Protest- und Streikmeldung', len: [90, 720],
    vorab: ['zitat'],
    vars(d, h) {
      const k = d.gruppe ?? 'arbeit';
      const p = person(h, 'pr');
      const ort = d.ort ?? (k === 'land' ? 'Wiborg' : h.pick(ORTE_GRUPPE[k], 'pr.ort'));
      const a = h.pick(FORDERUNGEN[k], `ford.${k}.1`);
      const b = h.pick(FORDERUNGEN[k].filter((x) => x !== a), `ford.${k}.2`);
      return { k, p, ort, verband: VERBAND[k], f1: a, f2: b, forderungen: [a, b], rolle: `${p.weiblich ? 'Sprecherin' : 'Sprecher'} ${VERBAND[k].gen}`,
        anlass: d.anlass ? grundNomen(d.anlass) : null, branche: d.branche ?? null, land: k === 'land' };
    },
    ausgabe: (v) => ({ speaker: v.p.name, role: v.rolle, demands: v.forderungen, quote: v.zitat, org: v.verband.kern, city: v.ort, where: v.land ? `rund um ${v.ort}` : `in ${v.ort}` }),
    rules: {
      text: [
        '<aktion> [?anlass:<anlass>] <forderung> <zitatsatz> [?branche:<branche>]',
        '<aktion> <forderung> [?anlass:<anlass>] <zitatsatz> [?branche:<branche>]',
        '<aktion> [?anlass:<anlass>] <zitatsatz> <forderung> [?branche:<branche>]',
        '<aktion> [?branche:<branche>] <zitatsatz> <forderung> [?anlass:<anlass>]',
        // Kontext: Lokalkolorit (Straßenstimme, Redensart, Regionalzeitung) bzw. laufender Streik
        { if: 'kx.lokal.eins | kx.faden', w: 2, t: ['<aktion> <forderung> <zitatsatz> [?kx.faden:<kx_faden>][?kx.lokal.eins & !kx.faden:<kx_lokal>]', '<aktion> [?anlass:<anlass>] <zitatsatz> [?kx.lokal.eins:<kx_lokal>]'] },
      ],
      wo: [{ if: 'land', t: ['Rund um {ort}', 'Auf den Zufahrtsstraßen rund um {ort}', 'Vor den Toren von {ort}', 'Auf den Landstraßen nach {ort}'] }, { if: '!land', t: ['In {ort}', 'Mitten in {ort}', 'Im Zentrum von {ort}', 'Vor dem Rathaus von {ort}', 'Auf dem Marktplatz von {ort}'] }],
      wie: ['friedlich, aber laut', 'mit Transparenten und Trillerpfeifen', 'bei Nieselregen und Wind', 'unter den Augen vieler Schaulustiger', 'mit selbst gemalten Schildern', 'begleitet von einem großen Polizeiaufgebot', 'mit Trommeln und Sprechchören'],
      aktion: [
        '<wo> <aktion_{k}>.',
        '<wo> <aktion_{k}> – <wie>.',
        '<wo> <aktion_{k}>; [die Teilnehmenden kamen|viele kamen|Hunderte kamen] <wie>.',
      ],
      aktion_arbeit: ['legten Beschäftigte die Arbeit nieder', 'traten die Belegschaften in den Warnstreik', 'standen ganze Abteilungen still', 'zogen Streikposten vor die Werkstore', 'ruhte in mehreren Betrieben die Arbeit', 'versammelten sich Streikende vor den Betriebstoren', 'blieben ganze Schichten der Arbeit fern'],
      aktion_rente: ['versammelten sich Rentnerinnen und Rentner zu einer Großkundgebung', 'zogen Tausende Ältere mit Plakaten durch die Straßen', 'protestierten Seniorinnen und Senioren vor dem Parlament', 'trafen sich Ruheständler zu einer lautstarken Mahnwache', 'bildeten Ältere eine lange Menschenkette'],
      aktion_unter: ['trafen sich Handwerksbetriebe und Mittelständler zu einer Protestversammlung', 'blieben viele Läden aus Protest geschlossen', 'fuhren Handwerker mit ihren Lieferwagen im Korso durch die Stadt', 'hängten Betriebe Protestplakate in die Schaufenster', 'legten Selbstständige ihre Arbeit für einen Vormittag nieder'],
      aktion_jung: ['zogen Schüler, Auszubildende und Studierende durch die Innenstadt', 'besetzten Studierende den Platz vor der Hochschule', 'demonstrierten Zehntausende junge Leute für ihre Zukunft', 'blieben Schülerinnen und Schüler dem Unterricht fern und gingen auf die Straße', 'bauten Auszubildende ein Protestcamp vor dem Rathaus auf'],
      aktion_land: ['rollten Traktorkolonnen im Schritttempo heran', 'blockierten Landwirte mit ihren Schleppern die Kreuzungen', 'stellten Bauern Mistfuhren vor die Behördengebäude', 'fuhren Hunderte Traktoren im Schritttempo Richtung Hauptstadt', 'legten Landwirte mit Erntewagen den Verkehr lahm'],
      anlass: [
        '[Anlass|Auslöser|Hintergrund] [des Protests|der Aktion|der Kundgebung|des Unmuts] ist [nach Angaben der Veranstalter|laut den Organisatoren|offenbar|vor allem|nach eigener Darstellung] {anlass|nom}[ – <anlass_nach>|].',
        'Der Ärger [entzündet sich [vor allem|in erster Linie|zuerst|ganz konkret] an {anlass|dat}|richtet sich [vor allem|in erster Linie|zuerst|ganz konkret] gegen {anlass|akk}][ – <anlass_nach>|].',
        '[Im Mittelpunkt|Im Zentrum der Kritik|Ganz oben auf der Liste der Beschwerden] [steht|stand] [nach Angaben {verband|gen}|für die Teilnehmenden|bei dieser Aktion] {anlass|nom}[ – <anlass_nach>|].',
        '[Was die Menschen auf die Straße treibt|Was den Protest ausgelöst hat|Worüber sich die Teilnehmenden ärgern], ist [vor allem|in erster Linie|nach eigenen Worten] {anlass|nom}[ – <anlass_nach>|].',
      ],
      anlass_nach: ['das Fass sei übergelaufen', 'so heißt es auf vielen Plakaten', 'das sei der Tropfen zu viel gewesen', 'darüber werde seit Wochen geredet', 'das betreffe fast jeden Haushalt', 'man fühle sich übergangen'],
      verb_fordern: ['fordert', 'verlangt', 'pocht auf', 'will'],
      forderung: [
        '{verband|nom|cap} [fordert|verlangt] {f1} und {f2}.',
        '[Man fordere {f1} und {f2}, [erklärt {verband|nom}|so {verband|nom}]|Man verlange {f1} und {f2}, heißt es [bei {verband|dat}|aus den Reihen {verband|gen}]].',
        '{verband|nom|cap} pocht auf {f1} – und [auf|zusätzlich auf] {f2}.',
        '[Was {verband|nom} durchsetzen will|Die Liste {verband|gen}], [ist kurz|passt auf einen Zettel]: {f1} und {f2}.',
        '[Die Forderungen sind klar|Was die Protestierenden wollen, ist klar]: {verband|nom} verlangt {f1} sowie {f2}.',
      ],
      zitatsatz: [
        '„{zitat}“, sagte {p.name}, {rolle}.',
        '{p.name}, {rolle}, sagte: „{zitat}.“',
        '„{zitat}“, rief {p.name}, {rolle}, [den Teilnehmenden|der Menge|den Versammelten] zu.',
        '„{zitat}“ – so [fasste|brachte] {p.name}, {rolle}, die Stimmung [zusammen|auf den Punkt].',
        '{p.name}, {rolle}, [wurde deutlich|fand klare Worte|redete Klartext]: „{zitat}.“',
      ],
      zitat: ['<protest_zitat_{k}>', '<protest_zitat_{k}> – <protest_nach_{k}>'],
      protest_zitat_arbeit: ['Wir halten den Laden am Laufen – jetzt sind wir dran', 'Ohne uns steht hier alles still, das sollte man nicht vergessen', 'Wer die Arbeit macht, will davon auch leben können', 'Wir gehen erst wieder rein, wenn ein ordentliches Angebot auf dem Tisch liegt', 'Die Geduld der Belegschaften ist am Ende', 'Wir streiken nicht gern, aber man lässt uns keine Wahl'],
      protest_nach_arbeit: ['und zwar jetzt', 'das muss die Regierung endlich verstehen', 'wir lassen nicht locker', 'notfalls auch länger'],
      protest_zitat_rente: ['Wir haben dieses Land aufgebaut und wollen nicht frieren müssen', 'Unsere Geduld ist aufgebraucht', 'Wer ein Leben lang gearbeitet hat, darf im Alter nicht rechnen müssen, ob es für die Heizung reicht', 'Wir sind viele, und wir gehen wählen', 'Altwerden darf in Wiborien kein Armutsrisiko sein'],
      protest_nach_rente: ['das sollte sich jeder merken', 'und wir kommen wieder', 'das ist keine Bitte mehr', 'vor allem die Jungen sollten das hören'],
      protest_zitat_unter: ['Wer den Mittelstand verliert, verliert die Arbeitsplätze gleich mit', 'Wir wollen arbeiten, nicht Formulare ausfüllen', 'Jeder Betrieb, der schließt, kommt so schnell nicht wieder', 'Wir zahlen die Löhne in diesem Land – hört uns endlich zu', 'Planbarkeit ist alles, was wir verlangen'],
      protest_nach_unter: ['so einfach ist das', 'mehr wollen wir gar nicht', 'das ist keine Drohung, das ist Rechnen', 'jeder Tag zählt'],
      protest_zitat_jung: ['Es geht um unsere Zukunft, nicht um die nächste Wahl', 'Wir sind laut, weil uns sonst niemand zuhört', 'Wir wollen hier leben, arbeiten und wohnen können', 'Wer heute nicht an uns denkt, zahlt morgen drauf', 'Unsere Generation hat lange genug gewartet'],
      protest_nach_jung: ['und wir werden nicht leiser', 'das ist erst der Anfang', 'hört uns endlich zu', 'wir haben einen langen Atem'],
      protest_zitat_land: ['Auf dem Land fährt kein Bus alle paar Minuten', 'Ohne Bauern bleiben die Regale leer', 'Wir füttern das Land – und werden behandelt wie Bittsteller', 'Bei uns draußen hängt alles am Diesel', 'Wir fahren so lange, bis man uns in der Hauptstadt zuhört'],
      protest_nach_land: ['das wissen die Leute in der Stadt nur nicht', 'und das bleibt so', 'wir haben Zeit', 'darauf können sich alle verlassen'],
      branche: [
        'Betroffen ist die Branche {branche}; die Arbeit ruht bis zu einer Tarifeinigung.',
        'Der Ausstand trifft die Branche {branche} – bis zu einer Einigung mit den Arbeitgebern soll die Arbeit ruhen.',
        'In der Branche {branche} geht [vorerst|bis auf Weiteres|einstweilen] nichts mehr; [verhandelt wird erst, wenn ein neues Angebot vorliegt|die Arbeitgeber sind am Zug|beide Seiten wollen bald wieder reden].',
        'Für die Branche {branche} bedeutet das [Stillstand|leere Büros und Hallen|ruhende Arbeit] – [bis zu einer Tarifeinigung|bis ein neues Angebot vorliegt|vorerst ohne absehbares Ende].',
      ],
    },
    beispiel: mitKontext('popProtest.meldung', (i) => { const d = dice(i, 'pr'); const k = d.one(GRUPPEN_IDS); return { gruppe: k, branche: k === 'arbeit' ? SECTORS[d.one(Object.keys(SECTORS))].name : null, anlass: d.r() < 0.6 ? d.one(['Wirtschaftslage (Jobs, Preise, Wachstum)', 'Heizkosten (Gaspreis)', 'Lobby-Skandal', 'Boykott', ...TITEL.slice(0, 12).map((t) => `Gesetz: ${t}`), 'Zugeständnis: Lohnzuschüsse']) : null }; }),
  },
  /** Daten: {gruppe, art: 'einigung'|'zugestaendnis'|'abgeebbt', tage, branche?, was?} */
  'popProtest.ausgang': {
    llm: 'popProtest', label: 'Ausgang eines Protests', len: [50, 360],
    check: { facts: factsAll },
    vars(d) { const k = d.gruppe ?? 'arbeit'; return { k, verband: VERBAND[k], gewerkschaft: VERBAND.arbeit }; },
    rules: {
      text: [{ if: 'art=="einigung"', t: '<einigung>' }, { if: 'art=="zugestaendnis"', t: '<zugestaendnis>' }, { if: 'art=="abgeebbt"', t: '<abgeebbt>' }],
      nach: ['Nach {tage|tage}', 'Nach {tage|tage} Ausstand', 'Nach zähen Verhandlungen und {tage|tage}', 'Am Ende von {tage|tage}', 'Nach {tage|tage} Streik', 'Nach {tage|tage} voller Ungewissheit'],
      gut: ['tragfähigen', 'ordentlichen', 'vertretbaren', 'hart erkämpften', 'fairen', 'soliden', 'respektablen'],
      erleichtert: ['beide Seiten zeigten sich erleichtert', 'die Belegschaften kehren an die Arbeit zurück', 'die Streikposten räumen ihre Plätze', 'die Arbeit läuft wieder an', 'in den Hallen wird wieder gearbeitet', 'die Werkstore sind wieder offen'],
      gw_urteil: ['spricht von einem <gut> Ergebnis', 'nennt den Abschluss <gut>', 'will das Ergebnis den Mitgliedern empfehlen', 'zeigt sich zufrieden', 'nennt das Ergebnis einen Erfolg der Belegschaften', 'spricht von einem <gut> Kompromiss'],
      ag_urteil: ['die Arbeitgeber tragen den Kompromiss mit', 'auch die Arbeitgeber zeigen sich zufrieden', 'die Arbeitgeber sprechen von einem schmerzhaften, aber <gut> Abschluss', 'die Arbeitgeberseite nennt das Ergebnis vertretbar', 'die Arbeitgeber sind froh, dass wieder produziert wird'],
      einigung: [
        '<nach> [einigten sich|verständigten sich] {gewerkschaft|nom} und die Arbeitgeber[?branche: der Branche {branche}] – [die Arbeit wird wieder aufgenommen|die Betriebe laufen wieder an|ab sofort wird wieder gearbeitet|<tageszeitwort> laufen die ersten Schichten wieder]; {gewerkschaft|nom} <gw_urteil>.',
        '[Der Streik ist vorbei|Durchbruch am Verhandlungstisch|Einigung in letzter Minute|Der Ausstand ist beendet|Der Tarifkonflikt ist gelöst]: <nach> [verständigten sich|einigten sich] die Tarifparteien[?branche: der Branche {branche}]; {gewerkschaft|nom} <gw_urteil>, <ag_urteil>.',
        '<nach> [liegt eine Einigung vor|haben sich beide Seiten geeinigt|steht ein Kompromiss|ist der Durchbruch geschafft][?branche: – in der Branche {branche} laufen die Betriebe wieder an]; <erleichtert>, und {gewerkschaft|nom} <gw_urteil>.',
        '[Aufatmen|Erleichterung|Endlich Ruhe][?branche: in der Branche {branche}]: <nach> [ist der Tarifkonflikt beigelegt|ist der Streik vorbei|endet der Ausstand], und {gewerkschaft|nom} <gw_urteil> – <ag_urteil>.',
      ],
      rg_was: ['sagte {was} zu', 'versprach {was}', 'kündigte {was} an', 'stellte {was} in Aussicht', 'bot {was} an'],
      vb_urteil: ['spricht von einem Teilerfolg', 'nennt das einen ersten Schritt', 'zeigt sich vorsichtig zufrieden', 'will die Umsetzung genau verfolgen', 'bleibt trotzdem wachsam', 'will sehen, was davon ankommt', 'hält die Forderungen im Übrigen aufrecht', 'wertet das als Beweis, dass sich Protest lohnt'],
      zugestaendnis: [
        '[Die Regierung lenkte ein|Die Regierung gab nach|Die Regierung bewegte sich] und <rg_was>; {verband|nom} <vb_urteil>[ – <vb_zusatz>|].',
        '[Der Druck zeigte Wirkung|Der Protest hat sich gelohnt|Die Kundgebungen waren erfolgreich|Der lange Atem hat sich ausgezahlt]: Die Regierung <rg_was>, und {verband|nom} <vb_urteil>.',
        '[Nach {tage|tage}|Nach den Protesten|Nach tagelangem Druck|Nach {tage|tage} auf der Straße] [gibt die Regierung nach|macht die Regierung Zugeständnisse|bewegt sich die Regierung] und <rg_was>; {verband|nom} <vb_urteil>.',
        '[Ein Zugeständnis|Ein Erfolg für die Protestierenden|Ein Teilerfolg] nach {tage|tage}: Die Regierung <rg_was> – {verband|nom} <vb_urteil>[, <vb_zusatz>|].',
      ],
      vb_zusatz: ['die Mitglieder sollen informiert bleiben', 'ein Ende der Proteste sei das nicht', 'man werde genau hinsehen', 'das Thema bleibe auf der Tagesordnung', 'Versprechen allein reichten nicht'],
      ruhiger: ['ist es ruhiger geworden', 'ist es still geworden auf den Straßen', 'sind die Proteste abgeflaut', 'haben die Proteste an Schwung verloren', 'sind die Kundgebungen kleiner geworden', 'kommen kaum noch Menschen zu den Aktionen'],
      hart: ['die Regierung blieb hart', 'die Regierung bewegte sich nicht', 'die Regierung hielt an ihrem Kurs fest', 'ein Zugeständnis gab es nicht', 'die Regierung zeigte sich unbeeindruckt'],
      weiter: ['will weitermachen', 'kündigt einen langen Atem an', 'plant bereits die nächsten Schritte', 'spricht von einer Atempause, nicht vom Ende', 'bleibt bei den Forderungen', 'sammelt Kraft für den nächsten Anlauf', 'will das Thema im Wahlkampf wieder aufgreifen', 'kündigt neue Aktionen an, falls sich nichts bewegt'],
      abgeebbt: [
        '<nach> <ruhiger>, doch <hart>; {verband|nom} <weiter>.',
        '[Kein Ergebnis|Ohne Erfolg|Ernüchterung|Funkstille]: <nach> <ruhiger> – <hart>, und {verband|nom} <weiter>.',
        'Ohne Zugeständnis [ebbten die Proteste nach {tage|tage} ab|liefen die Proteste nach {tage|tage} aus|endeten die Aktionen nach {tage|tage}]; {verband|nom} <weiter>[ – <hart>|].',
        '{verband|nom|cap} <weiter>, [obwohl|auch wenn] es [nach {tage|tage}|inzwischen|mittlerweile] [ruhiger geworden ist|still geworden ist auf den Straßen|kaum noch Zulauf gibt] – <hart>.',
      ],
    },
    beispiel: (i) => { const d = dice(i, 'aus'); const art = d.one(['einigung', 'zugestaendnis', 'abgeebbt']); const k = art === 'einigung' ? 'arbeit' : d.one(GRUPPEN_IDS); return { gruppe: k, art, tage: d.int(1, 9), branche: art === 'einigung' && d.r() < 0.8 ? SECTORS[d.one(Object.keys(SECTORS))].name : null, was: d.one(['eine außerplanmäßige Rentenerhöhung', 'Steuerstundungen für den Mittelstand', 'ein Zukunftspaket für Ausbildung und Klima', 'Entlastungen beim Agrardiesel und für Pendler', 'Lohnzuschüsse und Beschäftigungsgarantien']) }; },
  },

  // ==================================================================== Umfrage-Kommentar im Wahlkampf
  /** Daten: popvoice.pollFacts(phase): phase, institut, umfrage[{partei, anteil}], regierung?, vergleich, wanderung[{group, kind, from, to, mood, party}] */
  popPolls: {
    label: 'Umfrage-Kommentar', len: [100, 800],
    check: { facts: factsAll },
    vars(f, h) {
      const [a, b] = f.umfrage ?? [];
      // Parteien mit Artikel im richtigen Fall („der BB“, „die SUW“, „zum BB“, „zur SUW“)
      const zu = (n) => (n.dat.startsWith('der ') ? `zur ${n.dat.slice(4)}` : n.dat.startsWith('dem ') ? `zum ${n.dat.slice(4)}` : `zu ${n.dat}`);
      const pf = (m) => {
        const o = {};
        if (m.from) { const n = parteiNomen(m.from); Object.assign(o, { fromD: n.dat, fromG: n.gen, fromA: n.akk }); }
        if (m.to) { const n = parteiNomen(m.to); Object.assign(o, { toN: n.nom, toD: n.dat, zuTo: zu(n) }); }
        if (m.from && m.to) o.vonzu = `${o.fromD.startsWith('dem ') ? `vom ${o.fromD.slice(4)}` : `von ${o.fromD}`} ${o.zuTo}`;
        if (m.party) { const n = parteiNomen(m.party); Object.assign(o, { partyN: n.nom, partyD: n.dat, zuParty: zu(n) }); }
        return o;
      };
      const w = (f.wanderung ?? []).slice(0, 3).map((m, i) => ({ ...m, ...pf(m), g: gruppeVar(h, m.group, `w${i}`), art: m.kind === 'weg' ? (m.from ? 'weg' : 'wegohne') : 'bleibt' }));
      const regs = String(f.regierung?.parteien ?? '').split(/,\s*/).filter(Boolean);
      return { start: f.phase === 'start', a, b, pa: a ? parteiNomen(a.partei) : null, pb: b ? parteiNomen(b.partei) : null, inst: institutNomen(f.institut), w1: w[0] ?? null, w2: w[1] ?? null, w3: w[2] ?? null, weg: w.some((x) => x.kind === 'weg'),
        reg: f.regierung ?? null, regChg: !!f.regierung?.veraenderung, regMehr: regs.length > 1, rp: regs.length === 1 ? parteiNomen(regs[0]) : null };
    },
    rules: {
      text: [
        '<einstieg> [?reg:<regierung>] [?w1:<wander_{w1.art}@w1>] [?w2:<wander_{w2.art}@w2>] [?w3:<wander_{w3.art}@w3>] [?!w1:<ruhig>] [?25:<schluss>]',
        '<einstieg> [?w1:<wander_{w1.art}@w1>] [?w2:<wander_{w2.art}@w2>] [?reg:<regierung>] [?w3:<wander_{w3.art}@w3>] [?!w1:<ruhig>]',
      ],
      phase: [{ if: 'start', t: ['Zum Auftakt des Wahlkampfs', 'Pünktlich zum Auftakt des Wahlkampfs', 'Mit dem Auftakt des Wahlkampfs', 'Gleich zum Auftakt des Wahlkampfs'] }, { if: '!start', t: ['Kurz vor der Wahl', 'Wenige Tage vor der Wahl', 'Auf der Zielgeraden vor der Wahl', 'Unmittelbar vor der Wahl'] }],
      phase_kl: [{ if: 'start', t: ['zum Auftakt des Wahlkampfs', 'pünktlich zum Auftakt des Wahlkampfs', 'gleich zum Auftakt des Wahlkampfs'] }, { if: '!start', t: ['kurz vor der Wahl', 'wenige Tage vor der Wahl', 'auf der Zielgeraden', 'unmittelbar vor der Wahl'] }],
      einstieg: [
        { if: 'b', t: [
          '<phase> sieht {inst|nom} {pa|akk} bei {a.anteil} und {pb|akk} bei {b.anteil}.',
          '<phase> liegt laut {inst|dat} {pa|nom} mit {a.anteil} vorn, dahinter folgt {pb|nom} mit {b.anteil}.',
          '<phase> [veröffentlicht|meldet|präsentiert] {inst|nom} neue Zahlen: {a.partei} {a.anteil}, {b.partei} {b.anteil}.',
          '<phase> ist das Rennen [eröffnet|in vollem Gang|offen]: {inst|nom|cap} misst {pa|akk} bei {a.anteil}, {pb|akk} bei {b.anteil}.',
          '<phase> [führt|steht vorn] {pa|nom} – {inst|nom} misst {a.anteil}, {pb|nom} [kommt auf|liegt bei] {b.anteil}.',
          '{pa|nom|cap} bei {a.anteil}, {pb|nom} bei {b.anteil}: So [sieht|misst] {inst|nom} die Lage <phase_kl>.',
          '{pa|nom|cap} [liegt|steht] <phase_kl> vorn – {a.anteil} laut {inst|dat}, {pb|nom} [folgt mit|kommt auf] {b.anteil}.',
          'Neue Zahlen <phase_kl>: {inst|nom|cap} [sieht|misst] {pa|akk} bei {a.anteil} und {pb|akk} bei {b.anteil}.',
          '[Vorn liegt|An der Spitze steht|Die Nase vorn hat] <phase_kl> {pa|nom} mit {a.anteil}; {pb|nom} [folgt mit|kommt auf] {b.anteil}[ – so {inst|nom}|].',
          'Laut {inst|dat} kommt {pa|nom} <phase_kl> auf {a.anteil}, {pb|nom} auf {b.anteil}.',
          'Wer <phase_kl> [auf die Zahlen|auf die Umfragen] schaut, sieht {pa|akk} mit {a.anteil} vor {pb|dat} mit {b.anteil}[ – so {inst|nom}|].',
          '[Das Rennen|Der Wettstreit|Das Kräftemessen] <phase_kl>: {a.partei} {a.anteil}, {b.partei} {b.anteil}[, gemessen von {inst|dat}|].',
        ] },
        { if: '!b & a', t: ['<phase> sieht {inst|nom} {pa|akk} vorn mit {a.anteil}.', '<phase> führt laut {inst|dat} {pa|nom} mit {a.anteil}.', '{pa|nom|cap} führt <phase_kl> mit {a.anteil}[ – so {inst|nom}|].', 'Laut {inst|dat} liegt {pa|nom} <phase_kl> vorn: {a.anteil}.', '{pa|nom|cap} bei {a.anteil}: [So sieht|So misst] {inst|nom} die Lage <phase_kl>.'] },
        { if: '!a', t: ['<phase> gibt es noch keine belastbaren Zahlen der Institute.', 'Noch fehlen <phase_kl> belastbare Zahlen der Institute.', 'Belastbare Umfragen gibt es <phase_kl> noch nicht.'] },
      ],
      // Regierungslager: Mehrzahl nur bei mehreren Parteien („die Regierungsparteien (SUW, GA)“), sonst „die regierende WVP“
      reg_wer: [{ if: 'regMehr', t: ['Die Regierungsparteien ({reg.parteien})', 'Die Regierungsfraktionen ({reg.parteien})', 'Die Parteien der Regierung ({reg.parteien})', 'Die Parteien im Regierungslager ({reg.parteien})'] },
        { if: '!regMehr', t: ['{rp|nom|cap} als Regierungspartei', '{rp|nom|cap}, die allein regiert,', 'Die Regierungspartei {reg.parteien}'] }],
      reg_wert: [{ if: 'regMehr', t: ['bringen es zusammen auf {reg.anteil}', 'liegen gemeinsam bei {reg.anteil}', 'kommen zusammen auf {reg.anteil}', 'stehen gemeinsam bei {reg.anteil}', 'erreichen zusammen {reg.anteil}', 'landen bei {reg.anteil}', 'halten {reg.anteil}'] },
        { if: '!regMehr', t: ['kommt auf {reg.anteil}', 'liegt bei {reg.anteil}', 'steht bei {reg.anteil}', 'erreicht {reg.anteil}', 'landet bei {reg.anteil}', 'hält {reg.anteil}'] }],
      reg_chg: [', {reg.veraenderung} gegenüber {vergleich}', ' – {reg.veraenderung} im Vergleich mit {vergleich}', '; gemessen an {vergleich} sind das {reg.veraenderung}', ' ({reg.veraenderung} gegenüber {vergleich})'],
      reg_dazu: ['', ' – <reg_deut>'],
      reg_deut: ['Jubel löst das nicht aus', 'in den Fraktionen wird gerechnet', 'die Spitzen geben sich trotzdem gelassen', 'eine Mehrheit ist das nicht', 'für eine eigene Mehrheit reicht das nicht', 'das sorgt für Nervosität in den Fraktionen', 'die Opposition wittert ihre Chance', 'die Regierung wird das genau lesen', 'ein klares Signal ist das nicht'],
      reg_wer2: [{ if: 'regMehr', t: ['die Regierungsparteien ({reg.parteien})', 'die Regierungsfraktionen ({reg.parteien})', 'die Parteien der Regierung ({reg.parteien})', 'die Parteien im Regierungslager ({reg.parteien})'] },
        { if: '!regMehr', t: ['{rp|akk} als Regierungspartei', 'die Regierungspartei {reg.parteien}'] }],
      regierung: [
        '<reg_wer> <reg_wert>[?regChg:<reg_chg>]<reg_dazu>.',
        { if: 'regMehr', t: '[Zusammen|Gemeinsam] [kommen|landen] <reg_wer2> auf {reg.anteil}[?regChg:<reg_chg>]<reg_dazu>.' },
        'Und die Regierung? <reg_wer> <reg_wert>[?regChg:<reg_chg>]<reg_dazu>.',
        'Für <reg_wer2> [stehen|stehen damit] {reg.anteil} zu Buche[?regChg:<reg_chg>]<reg_dazu>.',
      ],
      // Parteien mit Artikel und Fall (x.vonzu „von der SUW zum BB“, x.toN/toD, x.fromD/fromG/fromA, x.partyN/partyD, x.zuParty)
      wander_weg: [
        'Unzufrieden {x.g|num:ist:sind} vor allem {x.g|nom} (Stimmung {x.mood} von 100) – ein Teil davon wandert {x.vonzu}.',
        '{x.vonzu|cap} [wandern|wechseln] [Teile|größere Teile] {x.g|gen} – ihre Stimmung liegt bei {x.mood} von 100.',
        '{x.toN|cap} [gewinnt|holt] bei {x.g|dat} [Boden|Stimmen] – auf Kosten {x.fromG}; die Stimmung dort: {x.mood} von 100.',
        'Bei {x.g|dat} (Stimmung {x.mood} von 100) [bröckelt|wackelt|schwindet] die Unterstützung: Ein Teil wandert {x.vonzu}.',
        '{x.g|nom|cap} {x.g|num:kehrt:kehren} {x.fromD} [teilweise|zum Teil|in Teilen] den Rücken und {x.g|num:wendet:wenden} sich {x.toD} zu – die Stimmung liegt dort bei {x.mood} von 100.',
        'Der Unmut {x.g|gen} (Stimmung {x.mood} von 100) [kostet {x.fromA} Stimmen|schadet {x.fromD}] – davon [profitiert|zehrt] {x.toN}.',
        '[Bewegung gibt es|Es bewegt sich etwas] bei {x.g|dat}: Mit einer Stimmung von {x.mood} von 100 [wandern|wechseln] [viele|manche|nicht wenige] {x.vonzu}.',
      ],
      wander_wegohne: [
        '{x.g|nom|cap} (Stimmung {x.mood} von 100) {x.g|num:neigt:neigen} derzeit am ehesten {x.toD} zu.',
        'Am ehesten bei {x.toD} [landen|sammeln sich] derzeit {x.g|nom} – ihre Stimmung liegt bei {x.mood} von 100.',
        '[Unzufrieden|Verärgert] {x.g|num:ist:sind} {x.g|nom} (Stimmung {x.mood} von 100) – und [das hilft vor allem {x.toD}|davon profitiert in erster Linie {x.toN}].',
      ],
      wander_bleibt: [
        '{x.g|nom|cap} (Stimmung {x.mood} von 100) {x.g|num:hält:halten}[?weg: dagegen] eher {x.zuParty}.',
        'Bei einer Stimmung von {x.mood} von 100 {x.g|num:bleibt:bleiben} {x.g|nom}[?weg: dagegen] eher bei {x.partyD}.',
        '{x.partyN|cap} kann sich[?weg: dagegen] auf {x.g|akk} verlassen – [deren|die] Stimmung liegt bei {x.mood} von 100.',
        '[Treu|Verlässlich] [{x.zuParty} stehen|bleiben bei {x.partyD}] {x.g|nom} ({x.mood} von 100 Punkten Stimmung).',
      ],
      ruhig_a: ['Nennenswerte Wanderungen gibt es kaum', 'Die Lager bleiben weitgehend unter sich', 'Große Verschiebungen sind nicht in Sicht', 'Größere Wählerwanderungen zeichnen sich nicht ab', 'Große Bewegungen zwischen den Lagern gibt es nicht', 'Zwischen den Parteien wandert kaum jemand', 'Zwischen den Lagern bewegt sich wenig', 'Von Wechselstimmung ist wenig zu spüren', 'Die Wählerschaft wirkt festgelegt'],
      ruhig_b: ['die Gruppen bleiben ihren Parteien treu', 'selbst die Unzufriedenen halten still', 'für einen Wechsel fehlt der Anlass', 'die Stimmung in den Gruppen ist ausgeglichen', 'keine Gruppe ist so unzufrieden, dass sie wechseln würde', 'die Gruppen wirken gelassen', 'die Stimmung im Land ist dafür zu ausgeglichen', 'die Laune in den Gruppen ist zu stabil für große Sprünge', 'Ärger, der Stimmen kostet, ist kaum zu erkennen'],
      ruhig_c: ['', ' – <schluss_kern>', ', <ruhig_d>'],
      ruhig_d: ['zumindest in dieser Erhebung', 'jedenfalls im Moment', 'was den Amtsinhabern gefallen dürfte', 'was die Opposition beunruhigen dürfte', 'anders als in früheren Wahlkämpfen'],
      ruhig: ['<ruhig_a> – <ruhig_b><ruhig_c>.', '<ruhig_a>; <ruhig_b><ruhig_c>.'],
      schluss_kern: ['entschieden ist damit noch nichts', 'das letzte Wort haben die Wählerinnen und Wähler', 'Umfragen sind keine Wahlergebnisse', 'bis zur Wahl kann viel passieren', 'die Unentschlossenen geben den Ausschlag', 'ein Selbstläufer ist das für niemanden'],
      schluss: [
        '[Entschieden ist damit noch nichts|Das letzte Wort haben die Wählerinnen und Wähler|Umfragen sind keine Wahlergebnisse|Bis zur Wahl kann viel passieren] – {pa|nom} [kann sich nicht zurücklehnen|muss den Vorsprung erst ins Ziel bringen|darf sich nicht zu sicher fühlen|weiß das selbst am besten][?b:[, und {pb|nom} hofft auf die Unentschlossenen|, zumal {pb|nom} aufholen will|]].',
        '[Wie viel davon am Wahltag ankommt|Ob die Bewegung anhält|Ob der Abstand hält], [bleibt abzuwarten|ist offen|wird sich zeigen] – [für {pa|akk}|für {pb|akk}] [geht es um jede Stimme|zählt nun jeder Auftritt|bleibt noch etwas Zeit].',
      ],
    },
    beispiel: (i) => {
      const d = dice(i, 'poll');
      const ps = d.some(NPC_PARTIES, 3);
      const nf = (x) => Number(x).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      const w = [];
      for (const g of d.some(GRUPPEN_IDS, d.int(0, 3))) {
        const kind = d.one(['weg', 'weg', 'bleibt']);
        w.push(kind === 'weg' ? { group: g, kind, from: d.r() < 0.8 ? ps[0].short : null, to: ps[1].short, mood: d.int(20, 44) } : { group: g, kind, party: ps[0].short, mood: d.int(56, 78) });
      }
      const ch = d.int(-30, 30) / 10;
      return { phase: d.one(['start', 'end']), institut: d.one(['Meinungsinstitut Nordlicht', 'Demoskop Wiborien', 'Institut Wahlpuls', 'die Hochrechnung']),
        umfrage: [{ partei: ps[0].short, anteil: `${nf(d.int(220, 340) / 10)} %` }, { partei: ps[1].short, anteil: `${nf(d.int(120, 230) / 10)} %` }],
        wanderung: w, regierung: d.r() < 0.8 ? { parteien: d.r() < 0.5 ? ps[0].short : `${ps[0].short}, ${ps[2].short}`, anteil: `${nf(d.int(380, 560) / 10)} %`, veraenderung: ch ? `${ch > 0 ? '+' : '−'}${nf(Math.abs(ch))} Punkte` : null } : undefined, vergleich: 'der Umfrage vor einer Woche' };
    },
  },

  // ==================================================================== Frag das Volk
  /** Daten: {titel, gruppen: {arbeit: −0,3…0,3, …}} – Einschätzung in Worten, ohne Zahlen */
  popAsk: {
    label: 'Frag das Volk: Einschätzung', len: [60, 680],
    check: { facts: (d) => JSON.stringify(d) },
    vars(d, h) {
      const rows = Object.entries(d.gruppen ?? {}).sort((a, b) => b[1] - a[1]);
      const how = (v) => (Math.abs(v) >= 0.15 ? 'deutlich' : 'etwas');
      const nm = (k, i) => gruppeVar(h, k, `ask${i}`);
      const win = rows.filter(([, v]) => v > 0.02).map(([k, v], i) => ({ k, v, g: nm(k, i), how: how(v) }));
      const lose = rows.filter(([, v]) => v < -0.02).reverse().map(([k, v], i) => ({ k, v, g: nm(k, i + 5), how: how(v) }));
      const lst = (xs, c) => liste(xs.map((x) => `${x.g[c]} (${x.how})`));
      return { win: win.length ? lst(win, 'nom') : null, lose: lose.length ? lst(lose, 'nom') : null, winDat: win.length ? lst(win, 'dat') : null, loseDat: lose.length ? lst(lose, 'dat') : null,
        winPl: win.length > 1 || !!win[0]?.g.pl, losePl: lose.length > 1 || !!lose[0]?.g.pl, top: win[0] ?? null, flop: lose[0] ?? null, stark: lose.some((x) => x.how === 'deutlich'), starkPlus: win.some((x) => x.how === 'deutlich'), keiner: !win.length && !lose.length };
    },
    rules: {
      text: [
        '<einstieg> [?win:<gewinner>] [?lose:<verlierer>] [?keiner:<keiner>] [?stark:<stark>] <vorbehalt>',
        '<einstieg> [?lose:<verlierer>] [?win:<gewinner>] [?keiner:<keiner>] [?starkPlus:<starkplus>] <vorbehalt>',
      ],
      einstieg: ['So käme „{titel}“ wohl an:', 'Eine erste Einschätzung zu „{titel}“:', 'Ein Stimmungsbild zu „{titel}“:', 'Die Umfrage zu „{titel}“ zeichnet folgendes Bild:',
        '„{titel}“ im Stimmungstest:', 'Die Rückmeldungen zu „{titel}“:', 'Testlauf für „{titel}“ – so fällt das Echo aus:', 'Gefragt nach „{titel}“, antworten die Gruppen so:', 'Das Land und „{titel}“ – eine Vorschau:'],
      gewinner: [{ if: 'winPl', t: '[Zufriedener wären|Freuen dürften sich|Profitieren würden aus Sicht der Befragten|Zustimmen würden] {win}<g_zus>.' }, '[Auf Zustimmung stieße der Entwurf|Beifall käme|Gut ankommen würde das|Wohlwollen gäbe es] bei {winDat}<g_zus>.'],
      g_zus: ['', '', ' – <gz_was>'],
      gz_was: ['dort sieht man einen echten Nutzen', 'dort hofft man auf Entlastung', 'dort klingt das nach Fortschritt', 'dort wäre man erleichtert', 'dort rechnet man mit Vorteilen'],
      verlierer: [{ if: 'losePl', t: '[Verärgert wären|Wenig begeistert wären|Skeptisch wären|Ablehnen würden das] {lose}<v_zus>.' }, '[Gegenwind käme|Unmut wäre zu erwarten|Kritik käme|Schlecht ankommen würde das] bei {loseDat}<v_zus>.'],
      v_zus: ['', '', ' – <vz_was>'],
      vz_was: ['dort fürchtet man Mehrkosten', 'dort sieht man vor allem Nachteile', 'dort fühlt man sich übergangen', 'dort wäre der Ärger groß', 'dort rechnet man mit Einbußen'],
      keiner: ['[Kaum eine Gruppe würde das im Alltag spüren|Im Alltag der meisten Menschen würde sich wenig ändern|Große Gefühle löst der Entwurf in keiner Gruppe aus|Die Befragten zucken eher mit den Schultern] – [weder Jubel noch Protest wären zu erwarten|spürbar wäre das kaum|für Schlagzeilen taugt das nicht|ein Aufreger ist „{titel}“ nicht].'],
      st_folge: ['', ' – <st_was>'],
      st_was: ['Kundgebungen wären nicht ausgeschlossen', 'die Verbände dürften sich rasch melden', 'die Opposition würde das aufgreifen', 'das könnte im Wahlkampf eine Rolle spielen', 'ein heißer Herbst wäre denkbar', 'Leserbriefe wären garantiert'],
      stark: ['[Besonders laut|Am lautesten|Am deutlichsten] dürfte der Unmut bei {flop.g|dat} ausfallen<st_folge>.', '[Mit Protest|Mit Widerstand|Mit Gegenwind] rechnen müsste man [vor allem|in erster Linie|zuerst] bei {flop.g|dat}<st_folge>.', '[Am heftigsten|Am schärfsten|Am stärksten] wäre die Ablehnung bei {flop.g|dat}<st_folge>.'],
      sp_folge: ['', ' – <sp_was>'],
      sp_was: ['ein Pluspunkt für die Regierung', 'die Verbände würden wohl Beifall klatschen', 'das ließe sich gut verkaufen', 'die Opposition hätte es schwer mit Kritik', 'ein Thema für die nächste Wahlkampfrede'],
      starkplus: ['Am meisten freuen {top.g|num:würde:würden} sich {top.g|nom}<sp_folge>.', '[Am deutlichsten|Am meisten] profitieren {top.g|num:würde:würden} {top.g|nom}<sp_folge>.', '[Die größte Zustimmung|Den meisten Beifall|Den kräftigsten Zuspruch] [käme|gäbe es] [von|bei] {top.g|dat}<sp_folge>.'],
      vb_a: ['Das ist nur eine Einschätzung', 'Noch ist das Theorie', 'Das ist ein erster Eindruck', 'Mehr als ein Stimmungsbild ist das nicht', 'Eine Momentaufnahme', 'Verlässlich ist das nicht', 'Mehr als ein Fingerzeig ist das nicht', 'Eine Garantie ist das nicht', 'Vorsicht bei der Deutung', 'Das bleibt eine Vorschau', 'Ein Urteil ist das noch nicht'],
      vb_b: ['wer am Ende jubelt, zeigt erst der Alltag', 'die Verbände haben sich noch gar nicht geäußert', 'was im Gesetz am Ende steht, ist noch offen', 'wie die Leute reagieren, entscheidet sich erst beim Beschluss', 'die echte Reaktion kommt erst mit dem Gesetz', 'Stimmungen ändern sich, wenn aus Entwürfen Gesetze werden', 'ob es so kommt, zeigt erst der Beschluss im Parlament', 'wie stark die Reaktion ausfällt, zeigt sich erst nach einem Beschluss', 'eine Richtung zeigt es trotzdem', 'gezählt wird erst, wenn „{titel}“ beschlossen ist', 'über „{titel}“ wird im Parlament noch gestritten werden'],
      vb_c: ['', '', ', und bis dahin kann sich viel verschieben', ', zumal die Debatte erst beginnt', ', denn Details können alles ändern', ', und die Opposition wird ihre eigene Rechnung aufmachen'],
      vorbehalt: ['<vb_a> – <vb_b><vb_c>.', '<vb_a>; <vb_b><vb_c>.'],
    },
    beispiel: (i) => { const d = dice(i, 'ask'); return { titel: d.one(TITEL), gruppen: Object.fromEntries(GRUPPEN_IDS.map((k) => [k, d.one([0, 0, 0.05, -0.05, 0.12, -0.12, 0.2, -0.2, 0.3, -0.3])])) }; },
  },
};
