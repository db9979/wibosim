// Lektorat der Gebiete B (Politik & Volk) und C (Spieler, Coach, Märkte): Lesefehler-Prüfung (check.js leseIssue) mit
// je einem Beispiel pro Fehlerklasse, Schliff-Funktionen aus de.js (Gedankenstriche, Doppelpunkte, Minuszeichen, Ämter
// nach Geschlecht), Numerus bei Listen, Negation in Bedingungen – und ein Durchlauf über alle Zwecke beider Gebiete
// ohne einen einzigen Lesefehler.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REGISTRY, OffText } from './index.js';
import { leseIssue, textIssue } from './check.js';
import { strichSchliff, doppelpunktSchliff, minusSchliff, amtForm, feinschliff, FILTERS } from './de.js';
import { compile } from './engine.js';
import { weiblichVon } from './corpus/gemeinsam/index.js';

const T0 = Date.UTC(2026, 2, 2, 7);

test('Lektorat: jede Fehlerklasse wird erkannt, saubere Fassungen nicht', () => {
  const faelle = [
    ['Emil Kaya, Spitzenkandidat/in der BB, sprach.', 'Emil Kaya, Spitzenkandidat der BB, sprach.', /Schrägstrich/],
    ['Die Koalition aus der SUW regiert.', 'Die Koalition aus der SUW und der GA regiert.', /einer Partei/],
    ['Die Parteien der Regierung (BB) stimmen zu.', 'Die Regierungspartei BB stimmt zu.', /Mehrzahl/],
    ['Gut für die Branchen Automobil.', 'Gut für die Branchen Automobil und Chemie.', /Branchen/],
    ['Der Protest verlief friedlich ab.', 'Der Protest blieb friedlich.', /Verbklammer/],
    ['Stufe Verfassungsgericht. Verfassungsgericht: offen.', 'Die Vorlage liegt vor dem Verfassungsgericht.', /doppelte Angabe/],
    ['Den Haushalt stehe gut da.', 'Der Haushalt stehe gut da.', /Akkusativ/],
    ['Das ist klar – und zwar – sofort.', 'Das ist klar, und zwar sofort.', /Gedankenstriche/],
    ['Die SUW, die GA und die LMP verhandeln; beide Seiten sind zufrieden.', 'Die SUW, die GA und die LMP verhandeln; alle drei Seiten sind zufrieden.', /beide/],
    ['Zu deinen Scheinen: 2 Stück: So viel Hebel hast du.', 'Zu deinen Scheinen: 2 Stück – so viel Hebel hast du.', /Doppelpunkte/],
    ['So heißen deine ETF-Positionen.Im Fonds liegt mehr.', 'So heißen deine ETF-Positionen. Im Fonds liegt mehr.', /Leerzeichen/],
    ['Der Index (Stand (heute) 9 Uhr) steigt.', 'Der Index (Stand heute 9 Uhr) steigt.', /Klammer/],
    ['Der Index steht bei 11.666 Zähler.', 'Der Index steht bei 11.666 Zählern.', /Dativ/],
    ['Rohöl verlor −8,0 % binnen einer Woche.', 'Rohöl verlor 8,0 % binnen einer Woche.', /Verneinung/],
  ];
  for (const [falsch, richtig, why] of faelle) {
    assert.match(String(leseIssue(falsch)), why, falsch);
    assert.equal(leseIssue(richtig), null, richtig);
  }
  // textIssue prüft das Lektorat nur auf Wunsch (Gebiete mit `lesen: true`)
  assert.equal(textIssue('Die Koalition aus der SUW regiert heute weiter, und das schon seit Jahren.', {}), null);
  assert.match(String(textIssue('Die Koalition aus der SUW regiert heute weiter, und das schon seit Jahren.', { lesen: true })), /Lesefehler/);
});

test('Lektorat: Schliff für Gedankenstriche, Doppelpunkte und Minuszeichen', () => {
  assert.equal(strichSchliff('Das ist klar – und zwar sofort – ohne Ausnahme.'), 'Das ist klar – und zwar sofort, ohne Ausnahme.');
  assert.equal(strichSchliff('Ein Satz – mit einem Strich.'), 'Ein Satz – mit einem Strich.');
  assert.equal(doppelpunktSchliff('Zu deinen Scheinen: 2 Stück, zusammen 900 €: So viel Hebel hast du.'), 'Zu deinen Scheinen: 2 Stück, zusammen 900 € – so viel Hebel hast du.');
  assert.equal(doppelpunktSchliff('Neu: „A: B“ gilt. Dann: weiter.'), 'Neu: „A: B“ gilt. Dann: weiter.');
  assert.equal(minusSchliff('Wachstum von -1,4 % im Verfahren WBF-2025-843 (-2 %)'), 'Wachstum von −1,4 % im Verfahren WBF-2025-843 (−2 %)');
  // Binnenmajuskel bleibt am Satzanfang klein
  assert.equal(feinschliff('so geht es. iPhone/iPad: tippen.'), 'So geht es. iPhone/iPad: tippen.');
});

test('Lektorat: Ämter nach Geschlecht aus dem Vornamen, sonst neutral', () => {
  assert.equal(amtForm('Spitzenkandidat/in der GA', true), 'Spitzenkandidatin der GA');
  assert.equal(amtForm('Spitzenkandidat/in der GA', false), 'Spitzenkandidat der GA');
  assert.equal(amtForm('Regierungschef/in', null), 'Regierungsspitze');
  assert.equal(weiblichVon('Ilka Brandvold'), true);
  assert.equal(weiblichVon('Zzyx Unbekannt'), null);
  const ot = new OffText();
  const k = ot.render('polWahlkampf.kundgebung', { name: 'Ilka Brandvold', rolle: 'Spitzenkandidat/in der GA', short: 'GA', ort: 'Lindenhall', thema: 'die Preise', haltung: 'Wir entlasten gezielt.' }, { day: 2, now: T0 });
  assert.doesNotMatch(k.text, /\/in/);
});

test('Lektorat: Numerus bei Listen und Negation nur des ersten Glieds', () => {
  assert.equal(FILTERS.num(['Konsum'], 'kommt', 'kommen'), 'kommt');
  assert.equal(FILTERS.num(['Konsum', 'Chemie'], 'kommt', 'kommen'), 'kommen');
  assert.equal(FILTERS.num(1, 'Sieg', 'Siege'), 'Sieg');
  // „[?!a & b:…]“: nur a ist verneint
  const prog = compile('[?!a & b:JA]', 'test');
  const o = prog.find((x) => x.k === 'o');
  assert.equal(o.cond, '!a & b');
  assert.equal(o.neg, false);
});

test('Lektorat: alle Zwecke der Gebiete B und C ohne Lesefehler (40 Beispiele je Zweck)', () => {
  const ot = new OffText();
  let n = 0;
  for (const [id, { def, area }] of REGISTRY) {
    if (!['B', 'C'].includes(area.gebiet) || !def.beispiel) continue;
    for (let i = 0; i < 40; i++) {
      const r = ot.render(id, def.beispiel(i), { day: Math.floor(i / 3), now: T0 + i * 3 * 3600_000 });
      if (!r) continue;
      n++;
      const f = leseIssue(r.text);
      assert.equal(f, null, `${id} #${i}: ${f}\n${r.text}`);
    }
  }
  assert.ok(n > 2000, `nur ${n} Texte`);
});
