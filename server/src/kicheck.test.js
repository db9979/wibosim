// Gemeinsame Prüfung der KI-Texte (kicheck.js): Muster, Zahlwörter, Zahlenprüfung, Gründe für die Ablehnungsstatistik.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kiIssue, kiValidate, numberWord, factsCheck, maskNames, REAL, REAL_PLACES, REAL_BRANDS, REAL_PARTIES, ADVICE_CORE, EMOJI_RE } from './kicheck.js';
import { FORBID as STAGE_FORBID } from './stage.js';
import { STORY_REAL, STORY_BRANDS } from './story.js';
import { newNumber } from './firmai.js';
import { textIssue as polIssue } from './polai.js';
import { textIssue as mktIssue } from './mktai.js';
import { checkFazit } from './portrait.js';

test('Zahlen als Wörter: Treffer aus echten Interviews und typische Fälle', () => {
  for (const [t, hit] of [
    ['Minus drei Komma eins, das tut weh.', 'drei Komma eins'],
    ['Ich habe null vier sieben acht sieben sieben Euro verdient.', 'null vier sieben acht sieben sieben'],
    ['Der Index fiel um drei Prozent.', 'drei Prozent'],
    ['Ein Plus von zwölf Prozentpunkten.', 'zwölf Prozentpunkten'],
    ['Der Wert liegt bei dreieinhalb Prozent.', 'dreieinhalb Prozent'],
    ['Wir haben minus zwei gemacht.', 'minus zwei'],
    ['Das kostet zehn Euro je Stück.', 'zehn Euro'],
    ['Ein Umsatz von drei Millionen.', 'drei Millionen'],
    ['siebenundvierzig Abgeordnete stimmten zu.', 'siebenundvierzig'],
    ['Die Firma hat zweihundert Beschäftigte.', 'zweihundert'],
    ['Fünfundzwanzigtausend Gewinn.', 'Fünfundzwanzigtausend'],
  ]) assert.equal(numberWord(t), hit, t);
});

test('Zahlen als Wörter: keine Fehltreffer', () => {
  for (const t of [
    'Schreib zwei bis drei Sätze dazu.', 'Ein Tausch eins zu eins.', 'Ein paar Prozent sind drin.', 'Er holt einen Prozentpunkt auf.',
    'Am Montag, Dienstag, Mittwoch, Donnerstag, Freitag, Samstag und Sonntag.', 'Die Erste Lesung im Parlament.',
    'Zehntausende Menschen demonstrierten, Hunderte Anleger auch.', 'Drei Eichen AG und die Elf Werke melden Zahlen.',
    'Achtzehn Monate später kam die zweite Runde.', 'Der Kurs stieg um 3,1 % auf 47.877 €.', 'Ein Jahrhundert alt und hundertprozentig sicher.',
    'Die Null Komma nichts Debatte.', 'Ich sage es ein für alle Mal: Wir bleiben dran.',
  ]) assert.equal(numberWord(t), null, t);
});

test('Muster: Links, Selbstauskunft, Emoji, echte Welt, Empfehlungen', () => {
  assert.match(kiIssue('Mehr unter https://example.org'), /^verbotenes Wort: „https:“/);
  assert.match(kiIssue('Als KI kann ich das nicht sagen.'), /verbotenes Wort: „Als KI“/);
  assert.match(kiIssue('Ich bin ein Sprachmodell.'), /verbotenes Wort/);
  assert.equal(kiIssue('Als Kinder spielten wir an der Börse.'), null, '„als Ki…“ ist kein „als KI“');
  assert.equal(kiIssue('Super Tag \u{1F680}'), 'verbotenes Wort: „\u{1F680}“');
  assert.equal(kiIssue('Marke\u00AE und Copyright \u00A9 sind keine Emoji, Pfeile \u2192 auch nicht.'), null);
  assert.ok(EMOJI_RE.test('\u2600\uFE0F'), 'Zeichen mit Emoji-Variante');
  assert.equal(kiIssue('Der DAX fiel.'), null, 'echte Welt nur auf Wunsch');
  assert.match(kiIssue('Der DAX fiel.', { real: true }), /„DAX“/);
  assert.match(kiIssue('Wie in Österreich üblich.', { real: true }), /„Österreich“/, 'Umlaut am Wortanfang');
  assert.match(kiIssue('Nestlé liefert.', { real: true }), /„Nestlé“/, 'Akzent am Wortende');
  assert.equal(kiIssue('Die Weitblick Telekom AG und Solarfeld Brandenburg melden Zahlen, die Grüne Allianz jubelt.', { real: true }), null, 'Namen aus Wiborien');
  assert.match(kiIssue('Die Telekom-Konkurrenz zieht nach.', { real: true }), /„Telekom“/);
  assert.equal(kiIssue('Die Nordwerk AG meldet Zahlen.', { real: true, allow: ['Nordwerk AG'] }), null);
  assert.equal(kiIssue('Die WiBaFin prüft, die Zentralbank von Wiborien wartet.', { real: true }), null);
  assert.match(kiIssue('Die SPD und der Bundestag streiten.', { real: [REAL_PARTIES] }), /„SPD“/);
  assert.equal(kiIssue('Die Linke Hand weiß nicht, was die rechte tut.', { real: [REAL_PARTIES] }), null);
  assert.match(kiIssue('Kaufen Sie jetzt!', { advice: true }), /verbotenes Wort/);
  assert.match(kiIssue('Ein Kursziel von 80 €.', { advice: true }), /„Kursziel“/);
  assert.equal(kiIssue('Der Kurs stieg deutlich.', { advice: true }), null);
  assert.ok(REAL.includes(REAL_PLACES) && REAL.includes(REAL_BRANDS));
  assert.ok(ADVICE_CORE.test('Wir empfehlen den Kauf.'));
  assert.equal(maskNames('Weitblick Telekom AG').includes('Telekom'), false);
});

test('Gründe für die Ablehnungsstatistik und Reihenfolge', () => {
  assert.equal(kiIssue('Der Index fiel um drei Komma eins Prozent.'), 'Zahl als Wort: „drei Komma eins“');
  assert.equal(kiIssue('Die Firma Nordwerk meldet 17 %.', { forbid: ['Nordwerk'] }), 'fremder Name: „Nordwerk“');
  assert.equal(kiIssue('Gewinn 17 %.', { facts: '{"x":"12 %"}' }), 'Zahl nicht in den Daten: „17“');
  assert.equal(kiIssue('Platz 3 im Turnier.', { facts: '{}' }), 'Zahl nicht in den Daten: „3“', 'Standard: auch einstellige Zahlen');
  assert.equal(kiIssue('Platz 3 im Turnier.', { facts: '{}', minDigits: 2 }), null, 'Zeitung: einstellige sind frei');
  assert.equal(kiIssue('Gewinn 17 %.', { noDigits: true }), 'Zahl im Text: keine Zahlen erlaubt');
  assert.equal(kiIssue('rund 10.000 Punkte', { facts: '10.123', tolPct: 2 }), null, 'Rundungstoleranz wie in der Zeitung');
  assert.equal(kiIssue('rund 10.000 Punkte', { facts: '10.123' }), 'Zahl nicht in den Daten: „10.000“');
  assert.equal(kiIssue('Ein ganz normaler Satz ohne Zahlen.', { real: true, advice: true, facts: '{}' }), null);
  // Prüfung für llmhub: Grund über why, danach die Zusatzprüfung des Moduls
  const reasons = [];
  const v = kiValidate({ facts: () => '{"a":"5 %"}' }, (t, why) => (t.includes('Nein') ? why('Zusatz') : t));
  assert.equal(v('Plus 5 %.', (r) => { reasons.push(r); return null; }), 'Plus 5 %.');
  assert.equal(v('Plus 6 %.', (r) => { reasons.push(r); return null; }), null);
  assert.equal(v('Nein, 5 %.', (r) => { reasons.push(r); return null; }), null);
  assert.deepEqual(reasons, ['Zahl nicht in den Daten: „6“', 'Zusatz']);
  assert.deepEqual(factsCheck('genau 10.200 Punkte', '10.123', 2), { ok: false, bad: '10.200' });
});

test('Module nutzen die gemeinsame Prüfung', () => {
  // Bühne: Interviews mit ausgeschriebenen Zahlen werden verworfen
  const stageHit = (t) => STAGE_FORBID.some((re) => re.test(t));
  assert.ok(stageHit('Minus drei Komma eins – so ist das Spiel.'));
  assert.ok(stageHit('Null vier sieben acht sieben sieben Euro Gewinn.'));
  assert.ok(stageHit('Ein Tag zum Feiern \u{1F389}'));
  assert.ok(!stageHit('Zwei bis drei schlechte Tage werfen mich nicht um.'));
  // Firmengeschichte und Firmen-Eingaben: gleiche Muster wie vorher, Umlaute an den Wortgrenzen jetzt korrekt
  assert.equal(STORY_REAL, REAL_PLACES);
  assert.equal(STORY_BRANDS, REAL_BRANDS);
  // Spielerfirmen: jede Zahl, auch einstellige
  assert.equal(newNumber('Das Ergebnis stieg um 17 %.', '{"ergebnis":"1,2 Mio. €"}'), '17');
  assert.equal(newNumber('Das Ergebnis stieg auf 1,2 Mio. €.', '{"ergebnis":"1,2 Mio. €"}'), null);
  // Politik und Märkte: Zahlwörter, Emoji, echte Welt
  assert.equal(polIssue('Die Inflation liegt bei drei Prozent.', { facts: '{}' }), 'Zahl als Wort: „drei Prozent“');
  assert.equal(polIssue('Die Grüne Allianz fordert mehr Geld für Schulen.'), null);
  assert.match(polIssue('Die CDU fordert mehr Geld.'), /„CDU“/);
  assert.match(mktIssue('Die Fed hebt die Zinsen.'), /„Fed“/);
  assert.match(mktIssue('Ein guter Tag \u{1F4C8}'), /verbotenes Wort/);
  assert.equal(mktIssue('Die Zentralbank von Wiborien hält den Leitzins bei 3,5 %.', { facts: '{"zins":"3,5 %"}' }), null);
  // Firmenporträt: Zahlwörter neben Empfehlung und Zahlenprüfung
  assert.equal(checkFazit('Das KGV liegt bei siebenundzwanzig, teurer als die Branche.', '{"kgv":"27,8"}'), null);
  assert.equal(checkFazit('Das KGV liegt bei 27,8 und damit über der Branche.', '{"kgv":"27,8"}'), 'Das KGV liegt bei 27,8 und damit über der Branche.');
});
