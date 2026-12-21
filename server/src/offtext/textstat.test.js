// Textstatistik (Spieltag 264): gleiche Satzanfänge der Offline-Texte, Ausfälle durch wörtliche Zitate, Dezimalpunkte und
// Überlänge. Gemessen wie die Live-Auswertung der Werkstatt: Eröffnung = erste drei Wörter (Zahlen als #), Wiederholung,
// wenn sie unter den letzten 20 Texten desselben Zwecks schon vorkam.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OffText, REGISTRY } from './index.js';
import { eroeffnung } from './messung.js';
import { zitateAus } from './check.js';
import { decimalPoint, dezimalKomma } from '../kisprache.js';
import { kurzliste } from '../coach.js';
import { saetzeBis } from './corpus/a-presse/woche.js';

const N = 500;
const T0 = Date.UTC(2026, 2, 2, 7);

/** Anteil wiederholter Eröffnungen (Fenster 20) über N Beispiele; mode 'seed': wie der Coach (fester Seed, ohne Gedächtnis) */
function wdh(id, { mode = 'memo', daten = (d) => d } = {}) {
  const ot = new OffText();
  const def = REGISTRY.get(id).def;
  const opens = []; let rep = 0, n = 0, fail = 0;
  for (let i = 0; i < N; i++) {
    const d = daten(def.beispiel(i), i);
    const x = mode === 'seed'
      ? ot.render(id, d, { seed: `p${i % 40}|${Math.floor(i / 40)}|${id}`, memo: false })
      : ot.render(id, d, { day: Math.floor(i / 3), now: T0 + i * 3 * 3_600_000, key: `k${i}` });
    if (!x) { fail++; continue; }
    n++;
    const o = eroeffnung(x.text);
    if (opens.slice(-20).includes(o)) rep++;
    opens.push(o);
  }
  return { anteil: rep / n, fail };
}

for (const art of ['klumpen', 'stopp', 'gut', 'short', 'start', 'branche', 'wenige', 'hebel', 'gebuehren', 'absicherung', 'verlust', 'trefferquote', 'bargeld', 'kaufkraft', 'ok']) {
  test(`Eröffnungen coachTipp.${art}: unter 30 % gleich (500 Beispiele, wie im Coach ohne Gedächtnis)`, () => {
    const r = wdh(`coachTipp.${art}`, { mode: 'seed' });
    assert.equal(r.fail, 0, 'kein Ausfall');
    assert.ok(r.anteil < 0.3, `${(r.anteil * 100).toFixed(1)} %`);
  });
}

test('Eröffnungen marktWarum und stageReview: unter 30 % gleich, auch ohne Trades und in laufender Saison', () => {
  for (const [id, o] of [['marktWarum', {}], ['marktWarum', { mode: 'seed' }], ['stageReview', {}], ['stageReview', { mode: 'seed' }],
    ['stageReview', { daten: (d) => ({ ...d, ohneTrade: true }) }], ['stageReview', { daten: (d) => ({ ...d, ohneTrade: true, live: true }) }],
    ['stageReview', { daten: (d) => ({ ...d, live: true }) }]]) {
    const r = wdh(id, o);
    assert.equal(r.fail, 0, `${id}: kein Ausfall`);
    assert.ok(r.anteil < 0.3, `${id} ${JSON.stringify(Object.keys(o))}: ${(r.anteil * 100).toFixed(1)} %`);
  }
});

test('Zitate aus den Daten: verbotene Wörter darin sind kein Ausfall (Urkunde, Konzernmeldung)', () => {
  assert.equal(zitateAus('Erfolg: Kaufe dein erstes Hebelprodukt. Toll.', ['Kaufe dein erstes Hebelprodukt.']), 'Erfolg:  Zitat . Toll.');
  assert.equal(zitateAus('Kurz: kauf', ['kauf']), 'Kurz: kauf', 'zu kurze Zitate bleiben');
  const ot = new OffText();
  const u = REGISTRY.get('spUrkunde').def.beispiel(1);
  for (const beschreibung of ['Kaufe dein erstes Hebelprodukt (Optionsschein oder Turbo)', 'Verkaufe ein Hebelprodukt zum doppelten Einstandskurs oder mehr']) {
    for (let i = 0; i < 10; i++) assert.ok(ot.render('spUrkunde', { ...u, beschreibung }, { seed: `u${i}`, memo: false }), `spUrkunde: ${beschreibung}`);
  }
  const k = REGISTRY.get('mktKonzern').def.beispiel(0);
  const meldung = 'Übernahmeangebot – Medexa Pharma SE bietet 6,92 € je Aktie für Zellpfad Biotech AG (Aufschlag 25 %). Der Vorstand begrüßt das Angebot. Medexa Pharma SE sucht Wachstum durch Zukauf, Zellpfad Biotech AG ist mitten im Umbau.';
  for (let i = 0; i < 10; i++) assert.ok(ot.render('mktKonzern', { ...k, meldung, issuer: 'Medexa Pharma SE', firma: 'Medexa Pharma SE' }, { seed: `k${i}`, memo: false }), 'mktKonzern mit „Zukauf“ in der Meldung');
  // eigene Formulierung des Bestands bleibt geprüft: „Zukauf“ außerhalb des Zitats wäre weiter verboten
  assert.notEqual(zitateAus('Die Firma plant einen Zukauf.', [meldung]), 'Die Firma plant einen  Zitat ');
});

test('Dezimalpunkte: Prozentwerte angestrichen und umschreibbar, Produktversionen und Daten nicht', () => {
  assert.ok(decimalPoint('Inflation 2.5 % im Jahr'));
  assert.ok(decimalPoint('Defizit 2.1 %)'));
  assert.ok(decimalPoint('Erwartung übertroffen (+5.8 %), Ausblick bestätigt'));
  for (const ok of ['Neues Produkt „Quellgrund 4.0“ ist ein Erfolg', 'Großauftrag: Tannenzweig 3.0', 'Version 1.2 erschienen', 'Termin am 05.03. um zehn', 'Kurs 1.234 €']) assert.equal(decimalPoint(ok), null, ok);
  assert.equal(dezimalKomma('Rating: Schulden 62.0 % des BIP, Defizit 2.1 %'), 'Rating: Schulden 62,0 % des BIP, Defizit 2,1 %');
  assert.equal(dezimalKomma('„Quellgrund 4.0“ startet'), '„Quellgrund 4.0“ startet');
});

test('firmWeek.geschichte: Produktversion im Ereignis und lange Anlässe führen nicht mehr zum Ausfall', () => {
  const ot = new OffText();
  const base = { name: 'Quellgrund Wasser AG', topic: 'produkt', pol: 1, chg: 3.4, cont: null, title: 'Quellgrund Wasser AG: „Quellgrund 4.0“ gelingt' };
  for (let i = 0; i < 10; i++) assert.ok(ot.render('firmWeek.geschichte', { ...base, saetze: ['Quellgrund Wasser AG: „Quellgrund 4.0“ ist ein Erfolg (Gewinnniveau +2,1 %).'] }, { seed: `p${i}`, memo: false }));
  const lang = `Bei Quellgrund Wasser AG folgt Erika Talmann auf Bernd Moos – Anlass: ${'die lange Serie schwacher Quartale und der Streit im Aufsichtsrat über die künftige Ausrichtung, '.repeat(3)}mit Folgen.`;
  const saetze = [lang, lang.replace('Erika', 'Anna'), lang.replace('Erika', 'Paula')];
  assert.ok(saetzeBis(saetze, 580).length <= 580 && saetzeBis(saetze, 580).startsWith('Bei'));
  assert.equal(saetzeBis(['A b c.', 'A b c.', 'D e f.'], 100), 'A b c. D e f.', 'doppelte Sätze einmal');
  for (let i = 0; i < 10; i++) {
    const r = ot.render('firmWeek.geschichte', { ...base, topic: 'ceo', saetze, cont: { weeks: 3, prevTitle: 'Quellgrund Wasser AG: neuer Chef' } }, { seed: `l${i}`, memo: false });
    assert.ok(r && r.text.length <= 900, 'Artikel in der Höchstlänge');
  }
});

test('coachTipp.short: großes Depot mit zehn Shorts bleibt in der Höchstlänge (Liste gekürzt)', () => {
  const shorts = Array.from({ length: 10 }, (_, i) => `WERT${i} (${(12_000 + i * 1111).toLocaleString('de-DE')},00 €, Leihzins ${i + 1},50 % pro Jahr)`);
  const shortsT = kurzliste(shorts);
  assert.match(shortsT, /6 weitere/);
  const ot = new OffText();
  const def = REGISTRY.get('coachTipp.short').def;
  for (let i = 0; i < 20; i++) {
    const r = ot.render('coachTipp.short', { ...def.beispiel(i), shortsT }, { seed: `s${i}`, memo: false });
    assert.ok(r, 'kein Ausfall');
    assert.ok(r.text.length <= 1400, `${r.text.length} Zeichen`);
  }
});

// ---------------------------------------------------------------- Firmentexte (Gebiet D): eine Firma, ein Geschäft, ein Name
const FIRMENTEXTE = ['firmanalystenfragen.antwort', 'firmaktionaersbrief', 'firmausblick', 'firmhvrede', 'firmkrisenerklaerung', 'firmproduktstart', 'firmpersonalmeldung'];

test('Firmentexte: dieselbe Firma nennt über 50 Texte je Zweck höchstens zwei Geschäftsbereiche und zwei Kundengruppen', async () => {
  const { branche } = await import('./corpus/d-firma/branchen.js');
  for (const [firma, sektor] of [['Kranichfeld Technik AG', 'tech'], ['Silberbach Spedition AG', 'logistics'], ['Moorfeld Medien AG', 'media']]) {
    const b = branche(sektor);
    const ort = new Set(), kunden = new Set();
    const ot = new OffText();
    for (const id of FIRMENTEXTE) {
      const def = REGISTRY.get(id).def;
      for (let i = 0; i < 50; i++) {
        const r = ot.render(id, { ...def.beispiel(i), firma, branche: sektor }, { seed: `${id}|${i}`, memo: false });
        assert.ok(r, `${id}: kein Ausfall`);
        for (const o of b.ort) if (r.text.includes(o)) ort.add(o);
        for (const k of b.kunden) if (r.text.includes(k)) kunden.add(k);
      }
    }
    assert.ok(ort.size >= 1 && ort.size <= 2, `${firma}: Geschäftsbereiche ${[...ort]}`);
    assert.ok(kunden.size >= 1 && kunden.size <= 2, `${firma}: Kunden ${[...kunden]}`);
  }
});

test('Firmentexte: Firmenname höchstens einmal je Antwort (lange Texte: je drei Sätze), danach „die Firma“/„die Gesellschaft“/„das Unternehmen“', () => {
  for (const id of FIRMENTEXTE) {
    const def = REGISTRY.get(id).def;
    const ot = new OffText();
    let ersatz = 0;
    for (let i = 0; i < 100; i++) {
      const d = def.beispiel(i);
      const r = ot.render(id, d, { seed: `n${i}`, memo: false });
      assert.ok(r, id);
      // kurze Texte: einmal; Brief, Rede, Ausblick (einmalAbstand): einmal je drei Sätze
      const abstand = def.einmalAbstand ?? Infinity;
      const saetze = (r.text.match(/[.!?](?=\s+\p{Lu})/gu) ?? []).length + 1;
      const max = Number.isFinite(abstand) ? Math.ceil(saetze / abstand) : 1;
      assert.ok(r.text.split(d.firma).length - 1 <= max, `${id}: ${r.text}`);
      if (/unser(?:em|es)? Haus|[Dd](?:as|es|em) Unternehmens?|[Dd](?:ie|er) (?:Firma|Gesellschaft)/.test(r.text)) ersatz++;
    }
    assert.ok(ersatz > 0, `${id}: Ersatzwendungen kommen vor`);
  }
  // „auf den Konsens“ nach „lagen“ war falsch (auf dem Konsens)
  const def = REGISTRY.get('firmanalystenfragen').def;
  const ot = new OffText();
  for (let i = 0; i < 300; i++) {
    const r = ot.render('firmanalystenfragen', { ...def.beispiel(i), thema: 'zahlen' }, { seed: `k${i}`, memo: false });
    if (r) assert.ok(!/lagen Sie genau auf den Konsens/.test(r.text), r.text);
  }
});

test('Ausfälle aus dem Lauf: Meldung nach dem Lektorat nur teilweise zitiert, Kürzel einer Abspaltung wie eine echte Stadt', () => {
  const ot = new OffText();
  // das Lektorat macht aus „Übernahmeangebot:“ ein „Übernahmeangebot –“: Teilsätze der Meldung gelten weiter als Zitat
  const k = { art: 'Übernahmeangebot', kind: 'takeover', branche: 'Pharma', firma: 'Zellpfad Biotech AG', partner: 'Medexa Pharma SE', issuer: 'Medexa Pharma SE', aufschlag: '25 %',
    meldung: 'Übernahmeangebot: Medexa Pharma SE bietet 6,92 € je Aktie für Zellpfad Biotech AG (Aufschlag 25 %). Der Vorstand begrüßt das Angebot. Medexa Pharma SE sucht Wachstum durch Zukauf, Zellpfad Biotech AG ist mitten im Umbau. Annahmefrist 3 Handelstage, Prüfung durch das Wettbewerbsamt Wiborien.' };
  const m = { art: 'Fusion', kind: 'merger', branche: 'Konsum', firma: 'Kronquell Brauerei AG', partner: 'Kaufrausch Retail AG', issuer: 'Kaufrausch Retail AG', aufschlag: '23 %',
    meldung: 'Fusion angekündigt: Kaufrausch Retail AG übernimmt Kronquell Brauerei AG per Aktientausch – 4,084 KRMA-Aktien je BRAU-Aktie (Umtauschwert 68,96 €, Aufschlag 23 %). Kaufrausch Retail AG will das eigene Geschäft ausbauen, Kronquell Brauerei AG ist günstig bewertet (Kursziel der Analysten deutlich über dem Kurs).' };
  const s = { art: 'Abspaltung', kind: 'spinoff', branche: 'Gesundheit', firma: 'Praxisverbund AG', partner: 'Praxisverbund Medizintechnik AG', issuer: 'Praxisverbund AG',
    meldung: 'Praxisverbund AG spaltet Medizintechnik-Sparte ab: Praxisverbund Medizintechnik AG (PRAG) kommt am Handelstag 13 an die Börse – je 2 PRAX-Aktien gibt es 1 neue Aktie (Anteil am Konzern etwa 12 %)' };
  for (const d of [k, m, s]) for (let i = 0; i < 10; i++) assert.ok(ot.render('mktKonzern', d, { seed: `m${i}`, memo: false }), `mktKonzern ${d.art}`);
  const pm = { ...REGISTRY.get('firmPress.pm').def.beispiel(1), name: 'Praxisverbund Medizintechnik AG', symbol: 'PRAG',
    lead: 'Praxisverbund Medizintechnik AG (PRAG) kündigt „Klinik Ahornblatt“ an; die Markteinführung ist in 2 Handelstagen geplant.', adhoc: 'Praxisverbund Medizintechnik AG (PRAG) kündigt „Klinik Ahornblatt“ an.' };
  for (let i = 0; i < 10; i++) assert.ok(ot.render('firmPress.pm', pm, { seed: `p${i}`, memo: false }), 'firmPress.pm mit Kürzel PRAG');
});
