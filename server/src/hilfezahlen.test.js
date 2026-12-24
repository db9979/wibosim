// Zahlen in Hilfe, Glossar und Handbuch gegen Einstellungen und Rechenregeln (Gesamtprüfung, Realität L1–L12, B1, B2, B4):
// Ändert sich eine Regel, schlägt der Test an, bevor Spieler einen falschen Text lesen.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import '../test/tmpclean.js';

// ausgelieferte Standardwerte, nicht die der Testumgebung
process.env.NODE_ENV = 'production'; delete process.env.TIME_MODE;
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-hz-'));
const { settings } = await import('./settings.js');
const D = await import('./derivatives.js');
const { seasonTradingDays } = await import('./game/consts.js');
const { COMPANIES } = await import('./world.js');
const { INSTRUMENTS } = await import('./assets.js');
const { bondRecovery } = await import('./firmrules.js');
const { taxState } = await import('../public/js/taxcalc.js');
const { UNL_BY_ID, unlXpFor } = await import('../public/js/unlocks.js');
const { TERMS, MANUAL, CARD_HELP, chapterText } = await import('../public/js/helptext.js');
const { GLOSSARY } = await import('../public/js/glossary.js');

const s = settings.game;
const de = (x, n = 2) => x.toFixed(n).replace('.', ',');
const term = (k) => { const t = TERMS[k]; assert.ok(t, `Begriff ${k} fehlt`); return [t.short, t.long, t.example, t.effect].filter(Boolean).join(' '); };
const manual = MANUAL.map(chapterText).join('\n'), cards = Object.values(CARD_HELP).flatMap((c) => [c.what, ...(c.how ?? []), c.effect, c.tip]).join('\n');
const has = (text, part, what) => assert.ok(text.includes(part), `${what ?? 'Text'}: „${part}“ fehlt`);
const LEITZINS = 2.5, S0 = 142.5, KO = 130.75;

test('Firma: Gründungsstufe, Börsengang, Haltefrist, Erlösquote', () => {
  const { level: lvl, trades, days } = UNL_BY_ID.firm;
  has(cards, `Gründen ab Stufe ${lvl}, nach ${trades} Trades und ${days} Handelstagen, mit mindestens ${s.firmMinCapital.toLocaleString('de-DE')} €`);
  assert.doesNotMatch(cards + manual, new RegExp(`Gründen ab Stufe (?!${lvl}\\b)`));
  has(term('Spielerfirma'), `ab Stufe ${lvl}`); has(term('Stufe'), `${lvl} ab ${unlXpFor(lvl).toLocaleString('de-DE')}`);
  const q = { 1: 'einem Quartal', 2: 'zwei Quartalen', 3: 'drei Quartalen' }[s.firmIpoMinQuarters];
  has(cards, `Nach ${q} mit Umsatz und Gewinn: Börsengang`); has(manual, `Nach ${q} mit Umsatz und Gewinn den Börsengang`);
  const lock = Number(s.firmLockupDays) || seasonTradingDays(s);
  has(term('Haltefrist'), `Haltefrist ${lock} Handelstage`); has(term('Haltefrist'), `Handelstag ${40 + lock}`);
  has(term('Erlösquote'), `zwischen ${bondRecovery(-1e9, 1e9) * 100} und ${bondRecovery(1e9, 1e9) * 100} %`);
  has(term('Werthaltigkeitstest'), 'nach IFRS');
});

test('Liga: nur Wertungsrendite, Mindestzahl der Trades', () => {
  assert.doesNotMatch(manual + cards, /XP bestimmen deine Stufe und Liga/);
  for (const t of [term('Liga'), manual, cards]) has(t, `mindestens ${s.minTradesRanked} Trades`);
});

test('Hebelprodukte: Finanzierung, Beispielrechnung, Verlusthinweis, Ex-Tag', () => {
  const day = (KO * (LEITZINS / 100 + D.DERIV.finSpread)) / s.daysPerYear;
  has(term('Finanzierungskosten'), `${s.daysPerYear} Handelstage pro Jahr`); has(term('Finanzierungskosten'), `etwa ${de(day, 3)} €`);
  has(manual, `um etwa ${de(day)} € je Handelstag`);
  const sigma = 0.38 * D.skewFactor(150, S0, 0.38, 0.25, 'NVLT');
  const px = Number((D.blackScholes({ type: 'call', S: S0, K: 150, T: 0.25, r: LEITZINS / 100, sigma }).price * 0.1).toFixed(2));
  const be = 150 + px / 0.1, prem = (be / S0 - 1) * 100, fee = 1000 * px * s.feeRate + s.fixedFee;
  has(manual, `ein Quartal, ${de(px)} €`); has(manual, `<b>${de(be)} €</b> (Aufgeld ${de(prem, 1)} %)`);
  has(manual, `für ${Math.round(1000 * px)} € plus ${de(fee)} € Gebühr`); has(manual, `von ${de(1000 * px + fee)} €`);
  has(manual, `(+${Math.round((1.5 / px - 1) * 100)} %)`); has(manual, `trotz steigender Aktie ${Math.round((1 - 0.2 / px) * 100)} %`);
  has(term('Aufgeld'), `kostet ${de(px)} €`); has(term('Aufgeld'), `Break-even ${de(be)} €, Aufgeld ${de(prem, 1)} %`);
  has(term('Turbo'), '74 % der Kleinanleger'); has(term('Ex-Tag'), 'Knock-out-Schwelle um die Dividende');
});

test('Meldeschwelle, Squeeze-out, marktweiter Stopp, Devisen, Steuer', () => {
  const n = COMPANIES.find((c) => c.symbol === 'NVLT').shares / 1e6;
  has(term('Meldeschwelle'), `rund ${Math.round(n)} Mio. Aktien`); has(term('Meldeschwelle'), `${de(Math.round(n) * 0.03, 1)} Mio. Stück (3 %)`);
  has(GLOSSARY['Squeeze-out'], `Standard ${s.squeezeOutPct} %, in Deutschland meist 95 %`);
  has(term('Volatilitätsunterbrechung'), `um ${Math.round(s.marketHaltPct * 100)} %`); has(term('Volatilitätsunterbrechung'), 'US-Vorbild');
  const usd = INSTRUMENTS.find((x) => x.symbol === 'USD'), wibc = INSTRUMENTS.find((x) => x.symbol === 'WIBC');
  assert.ok(!usd.allDay && !usd.noShort && wibc.allDay && wibc.noShort);
  assert.match(manual, /US-Dollar: normale Handelszeiten[^:]*Leerverkauf möglich/); assert.match(manual, /rund um die Uhr, sehr schwankungsfreudig, kein Leerverkauf/);
  assert.equal(taxState({ stock: -2000, other: 3000 }).taxable, 2000);
  has(term('Verlustverrechnungstopf'), 'Im echten Leben werden sie ins nächste Jahr übertragen'); has(term('Verlustverrechnungstopf'), '31.12.2027');
});
