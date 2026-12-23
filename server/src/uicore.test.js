// Regeln der Oberfläche ohne Browser (public/js/uicore.js, tabscroll.js) und ihre Datenquellen: wartende Meldungen, Absätze in
// Debatten, Aufschlüsselung „Erträge gesamt“, Name und Prozente in Produktterminen, reMarkable-Kopplung im Profil.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { holdToast, speechBreaks, incomeRows } = await import('../public/js/uicore.js');
const { centerLeft } = await import('../public/js/tabscroll.js');
const { analyzeTrades } = await import('./tradejournal.js');
const { quote, NpcProducts } = await import('./npcproducts.js');
const read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');

test('Meldungen: Einführungshinweise warten auf einen offenen Dialog, Fehler und Antworten nicht', () => {
  assert.equal(holdToast('gold', { title: 'Neu für dich: Abendhandel' }, true), true);
  assert.equal(holdToast('info', { title: 'Börsenuhr' }, true), true);
  assert.equal(holdToast('gold', { title: 'Neu für dich: Abendhandel' }, false), false);
  for (const k of ['err', 'warn', 'ok']) assert.equal(holdToast(k, { title: 'x' }, true), false, k);
  assert.equal(holdToast('info', {}, true), false, 'Antwort auf eine Eingabe im Dialog');
  assert.equal(holdToast('info', { title: 'x', now: true }, true), false);
});

test('Debattentexte: jeder Redner beginnt einen Absatz, Zitate im Satz bleiben ganz', () => {
  const t = 'Jo Seidel (LMP): „Wir sind dafür.“ Paul Okafor (WVP): „Nein zu „Strenge Regeln“ heute.“ Ende.';
  assert.deepEqual(speechBreaks(t).split('\n'), ['Jo Seidel (LMP): „Wir sind dafür.“', 'Paul Okafor (WVP): „Nein zu „Strenge Regeln“ heute.“ Ende.']);
  assert.equal(speechBreaks(null), '');
});

test('Reiterleiste: aktiver Reiter mittig, ohne über die Ränder zu rollen', () => {
  assert.equal(centerLeft(400, 100, 300, 900), 300);
  assert.equal(centerLeft(0, 100, 300, 900), 0);
  assert.equal(centerLeft(850, 50, 300, 900), 600);
  assert.equal(centerLeft(10, 50, 300, 200), 0, 'passt ganz hinein');
});

test('Erträge gesamt: Zinsen eigens ausgewiesen, die Zeilen ergeben den Gesamtbetrag', () => {
  const row = (o) => ({ account: 'p:t', ts: 1, qty: 0, price: 0, fee: 0, ...o });
  const a = analyzeTrades([
    row({ symbol: 'AAA', side: 'buy', qty: 10, price: 100, kind: 'trade', fee: 1, realized: 0 }),
    row({ symbol: 'AAA', side: 'sell', qty: 10, price: 110, kind: 'trade', fee: 1, realized: 99, ts: 2 }),
    row({ symbol: 'AAA', side: 'div', qty: 10, price: 1, kind: 'dividend', realized: 10, ts: 3 }),
    row({ symbol: 'EUR', side: 'interest', kind: 'interest', realized: 5.5, ts: 4 }),
    row({ symbol: 'EUR', side: 'interest', kind: 'debitInterest', realized: -2, ts: 5 }),
  ], { account: 'p:t', startCash: 100_000, dayMs: 86_400_000, kindOf: () => 'stock', sectorOf: () => null, nameOf: (s) => s, deriv: () => null });
  assert.equal(a.interest, 3.5);
  const total = a.net + a.dividends + a.interest - 250;   // dazu ein Bußgeld außerhalb des Handels
  const rows = incomeRows({ ...a, enabled: true, total });
  assert.deepEqual(rows.map((r) => r[0]), ['Handelsergebnis', 'Dividenden und Kupons', 'Zinsen', 'Übriges']);
  assert.ok(Math.abs(rows.reduce((s, r) => s + r[1], 0) - total) < 0.005);
  assert.equal(rows[0][1], a.net, 'dieselbe Zahl wie „Handelsergebnis“ in der Auswertung');
  assert.deepEqual(incomeRows({ enabled: true, net: 0, dividends: 0, interest: 2.56, total: 2.56 }).map((r) => r[0]), ['Handelsergebnis', 'Zinsen'], 'Neuling mit Guthabenzins');
  assert.match(read('js/depot.js'), /Erträge gesamt/);
  assert.match(read('js/tradejournal.js'), /Handelsergebnis/);
  assert.doesNotMatch(read('js/tradejournal.js'), />Realisiert</);
});

test('Produkttermine: Prozente mit Komma, Namen mit eigenen Anführungszeichen nicht doppelt', () => {
  assert.equal(quote('Mühlrad'), '„Mühlrad“');
  assert.equal(quote('Serie „Mühlrad“'), 'Serie „Mühlrad“');
  const items = NpcProducts.prototype.calendarItems.call({ g: { day: 3, stocks: new Map([['AAA', { name: 'Firma A' }]]) }, pending: [{ symbol: 'AAA', kind: 'launch', name: 'Serie „Mühlrad“', day: 5, p: 0.6, up: 0.025, down: 0.037 }] }, (d) => d);
  assert.match(items[0].detail, /\+2,5 %, sonst −3,7 %/);
  assert.match(items[0].title, /: Serie „Mühlrad“ \(Firma A\)$/);
});

test('„Auf reMarkable senden“ nur mit gekoppeltem Gerät; das Profil nennt die Kopplung', () => {
  assert.match(read('js/trade.js'), /S\.profile\?\.rmPaired \? ` \$\{rmSendBtn\(/);
  assert.match(fs.readFileSync(new URL('./game/views.js', import.meta.url), 'utf8'), /rmPaired: !!g\.rmPaired\?\.\(p\.id\)/);
});
