import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pctTxt, gapTxt, outcome, battleEndMsg, rivalMsg, tourMsg, placeOut, TITLE_MAX } from './inboxtext.js';
import { toNext } from './progress.js';

const NB = ' ';
const plain = (s) => s.replaceAll(NB, ' ');

test('Posteingang: deutsches Zahlenformat mit echtem Minus', () => {
  assert.equal(plain(pctTxt(-1.66)), '−1,66 %');
  assert.equal(plain(pctTxt(1.2)), '+1,20 %');
  assert.equal(plain(pctTxt(-0.001)), '±0,00 %', 'gerundet null: kein Minus');
  assert.equal(plain(gapTxt(-0.4)), '0,4 Punkte');
  assert.equal(plain(gapTxt(2.153)), '2,15 Punkte');
  assert.equal(outcome(-1.66, -0.9).verdict, 'Verloren');
  assert.equal(outcome(-1.0, -0.9).verdict, 'Knapp verloren');
  assert.equal(outcome(3, 0.5).verdict, 'Deutlich gewonnen');
  assert.equal(outcome(0.5, 0.505).res, 0, 'unter 0,01 Punkten: Unentschieden wie in der Wertung');
});

test('Battle vorbei: Ergebnis zuerst, Du-Form, keine Selbstnennung, Elo und XP', () => {
  const m = battleEndMsg({ mine: -1.66, theirs: -0.9, opp: 'Doris Dividende', elo: -14.2, eloNow: 985.8 });
  assert.equal(plain(m.title), 'Verloren: Du −1,66 %, Doris Dividende −0,90 %');
  assert.equal(plain(m.text), 'Dir fehlten 0,76 Punkte. Elo −14 (jetzt 986).', 'Zahlen stehen schon im Titel');
  const k = battleEndMsg({ mine: -1.0, theirs: -0.9, opp: 'Doris Dividende' });
  assert.equal(k.title, 'Knapp verloren gegen Doris Dividende', 'zu langer Titel weicht auf „gegen“ aus');
  assert.equal(plain(k.text), 'Du −1,00 %, Doris Dividende −0,90 % – dir fehlten 0,1 Punkte.');
  const w = battleEndMsg({ mine: 2.4, theirs: 0.3, opp: 'Bot', xp: 15, elo: 8, eloNow: 1008 });
  assert.equal(plain(w.title), 'Deutlich gewonnen: Du +2,40 %, Bot +0,30 %');
  assert.ok(w.title.length <= TITLE_MAX);
  assert.equal(plain(w.text), 'Du lagst 2,1 Punkte vorn. +15 XP, Elo +8 (jetzt 1.008).');
  const d = battleEndMsg({ mine: 0.5, theirs: 0.5, opp: 'Max' });
  assert.equal(d.title, 'Unentschieden gegen Max');
  const t = battleEndMsg({ mine: -1.2, theirs: -2.0, opp: 'Max', tip: true });
  assert.equal(plain(t.text), 'Ø Abweichung: du 1,20 %, Max 2,00 % – du warst 0,8 Punkte genauer.');
  for (const x of [m, w, d, t]) { assert.doesNotMatch(x.text, /\d\.\d{2} %|vs\.|Sieger:/, 'kein englisches Format, keine dritte Person'); assert.doesNotMatch(x.text, /-\d/, 'echtes Minus'); }
});

test('KI-Gegner schreibt: Zitat als Zitat, Ausgang aus Sicht des Empfängers', () => {
  const m = rivalMsg({ name: 'Doris Dividende', quote: '„Solide Werte halten länger.“', mine: -1.66, theirs: -0.9 });
  assert.equal(m.title, 'Doris Dividende schreibt dir');
  assert.equal(plain(m.text), '„Solide Werte halten länger.“ Doris Dividende lag mit −0,90 % vor dir (du: −1,66 %).');
  const k = rivalMsg({ name: 'Kurt', quote: 'Glück gehabt. Revanche?', mine: 0.3, theirs: 0.1 });
  assert.equal(plain(k.text), '„Glück gehabt. Revanche?“ Du hast Kurt knapp geschlagen: +0,30 % zu +0,10 %.');
  assert.match(rivalMsg({ name: 'Kurt', quote: 'x', mine: 5, theirs: 1 }).text, /deutlich geschlagen/);
});

test('Turnier: Aus mit Abstand und Platz, Weiterkommen, Freilos, Kampflos', () => {
  assert.equal(placeOut(1, 3), '3–4');
  assert.equal(placeOut(2, 3), '2');
  assert.equal(placeOut(0, 3), '5–8');
  assert.equal(placeOut(0, 3, 6), '5–6', 'nicht mehr Plätze als Teilnehmer');
  const out = tourMsg({ tour: 'Nebenwerte-Pokal', rn: 'Halbfinale', next: 'Finale', final: false, won: false, opp: 'Doris Dividende', mine: -1.1, theirs: -0.7, place: '3–4', field: 8 });
  assert.equal(out.title, 'Aus im Halbfinale · Nebenwerte-Pokal');
  assert.equal(plain(out.text), 'Im Halbfinale fehlten dir gegen Doris Dividende 0,4 Punkte (−1,10 % zu −0,70 %). Platz 3–4 von 8.');
  const up = tourMsg({ tour: 'Nebenwerte-Pokal', rn: 'Halbfinale', next: 'Finale', final: false, won: true, opp: 'Max', mine: 1, theirs: 0.2, place: '3–4', field: 8 });
  assert.equal(up.title, 'Weiter ins Finale! · Nebenwerte-Pokal');
  assert.match(plain(up.text), /^Gegen Max lagst du 0,8 Punkte vorn \(\+1,00 % zu \+0,20 %\)\. Im Finale geht es weiter/);
  const bye = tourMsg({ tour: 'Wochenturnier', rn: 'Viertelfinale', next: 'Halbfinale', final: false, won: true, how: { kind: 'bye' } });
  assert.equal(bye.title, 'Freilos – weiter ins Halbfinale · Wochenturnier');
  assert.equal(bye.text, 'Diese Runde hattest du ein Freilos und stehst direkt im Halbfinale.');
  const r1 = tourMsg({ tour: 'Cup', rn: 'Runde 1', next: 'Runde 2', final: false, won: true, how: { kind: 'bye' } });
  assert.equal(r1.text, 'Diese Runde hattest du ein Freilos und stehst direkt in Runde 2.');
  const wo = tourMsg({ tour: 'Cup', rn: 'Halbfinale', next: 'Finale', final: false, won: false, opp: 'Max', place: '3–4', field: 4, how: { kind: 'walkover', meWhy: 'busy', oppWhy: '' } });
  assert.equal(wo.text, 'Du warst noch in einem anderen Battle – das Spiel gegen Max ging kampflos verloren. Platz 3–4 von 4.');
  const fin = tourMsg({ tour: 'Cup', rn: 'Finale', final: true, won: false, opp: 'Max', mine: 0, theirs: 1, place: '2', field: 4 });
  assert.equal(fin.title, 'Platz 2 – Finale verloren · Cup');
  const long = tourMsg({ tour: 'KW 49 · 30.11.–6.12.2026', rn: 'Finale', final: true, won: false, opp: 'Max', mine: 0, theirs: 1, place: '2' });
  assert.ok(long.title.startsWith('Platz 2 – Finale verloren'), 'Ergebnis vor dem langen Turniernamen');
  for (const x of [out, up, bye, wo, fin]) assert.doesNotMatch(x.text, /ausgeschieden\.$|Du bist ausgeschieden/);
});

test('Aufgaben: Weg zur nächsten Stufe', () => {
  assert.equal(toNext(185), 'Noch 115 XP bis Stufe 3.');
  assert.equal(toNext(0), 'Noch 100 XP bis Stufe 2.');
  assert.equal(toNext(4400), 'Noch 100 XP bis Stufe 10.');
});
