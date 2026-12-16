// Quote brauchbarer Modelltexte: Zahlen in anderer Schreibweise, JSON-Formfehler, anderer Feldname, zweiter Versuch mit
// dem Ablehnungsgrund – und die Schutzprüfungen bleiben wirksam (fremde Zahl, falsch gerundet, echte Welt, Empfehlung).
import test from 'node:test';
import assert from 'node:assert/strict';
import { factsCheck, kiIssue, hasValue, nameIn } from './kicheck.js';
import { extractJson } from './newsanalysis.js';
import { LlmHub, textField, retryHint, JSON_HINT } from './llmhub.js';
import { checkFazit } from './portrait.js';
import { arIssue } from './analystreact.js';

const ok = (t, f, tol = 0) => factsCheck(t, f, tol, { minDigits: 1 }).ok;

test('Zahlen: gleicher Wert in anderer Schreibweise ist gedeckt, auch ohne Rundungstoleranz', () => {
  assert.ok(ok('Kursziel 15 €', '{"z":"15,00 €"}'));
  assert.ok(ok('Kursziel 15,0 €', '{"z":"15,00 €"}'));
  assert.ok(ok('Umsatz 1234,5 €', '{"u":"1.234,50 €"}'));
  assert.ok(ok('Gewinn je Aktie 1,05 €', '{"eps":1.05}'), 'JSON-Zahl mit Punkt');
  assert.ok(ok('Gewinn je Aktie 1,050 €', '{"eps":1.05}'));
  assert.ok(ok('Ein Minus von 3,1 %', '{"x":"−3,10 %"}'), 'Vorzeichen zählt nicht');
  assert.ok(ok('Der Index steht bei 10051,13 Punkten', '{"i":"10.051,13"}'));
  assert.ok(!ok('Kursziel 16 €', '{"z":"15,00 €"}'));
  assert.ok(!ok('Umsatz 1234,6 €', '{"u":"1.234,50 €"}'));
});

test('Zahlen: korrekt gerundet mit zwei signifikanten Stellen gedeckt, falsch gerundet nicht', () => {
  assert.ok(ok('auf 1,1 € gesenkt', '{"eps":"1,05 €"}', 2), '1,05 → 1,1 (4,8 %, zwei Stellen)');
  assert.ok(ok('ein KGV von 43', '{"kgv":"43,2"}', 2), 'ganze Zahl innerhalb der Toleranz');
  assert.ok(!ok('Kurs 12 €', '{"k":"12,34 €"}', 2), 'ganze Zahl: nur bis zur Toleranz');
  assert.ok(ok('rund 10.000 Punkte', '{"i":"10.123"}', 2), 'alte Regel bleibt');
  assert.ok(!ok('auf 1,2 € gesenkt', '{"eps":"1,05 €"}', 2), 'falsch gerundet');
  assert.ok(!ok('auf 0,9 € gesenkt', '{"eps":"0,86 €"}', 2), 'eine Stelle: nur bis zur Toleranz');
  assert.ok(!ok('ein KGV von 43', '{"kgv":"43,2"}', 0), 'Toleranz 0: nur exakte Werte');
  assert.ok(!ok('genau 10.200 Punkte', '{"i":"10.123"}', 2));
  assert.ok(!ok('ein KGV von 47', '{"kgv":"43,2"}', 2), 'nicht korrekt gerundet');
});

test('hasValue und nameIn', () => {
  assert.ok(hasValue('Kursziel 150 €', 150));
  assert.ok(hasValue('Kursziel 150,00 €', 150));
  assert.ok(!hasValue('Kursziel 151 €', 150));
  assert.ok(nameIn('Novalith Systems senkt die Prognose', 'Novalith Systems AG'));
  assert.ok(nameIn('Die Uferbank meldet', 'Uferbank Holding'));
  assert.ok(!nameIn('Die Firma meldet', 'Novalith Systems AG'));
});

test('Hinweis „keine Anlageempfehlung“ ist keine Empfehlung – echte Empfehlungen bleiben verboten', () => {
  assert.equal(kiIssue('Der Kurs stieg. Dies ist keine Anlageempfehlung.', { advice: true }), null);
  assert.equal(kiIssue('Das stellt keine Kaufempfehlung dar.', { advice: true }), null);
  assert.match(kiIssue('Wir empfehlen den Kauf. Dies ist keine Anlageempfehlung.', { advice: true }), /verbotenes Wort/);
  assert.match(kiIssue('Eine klare Kaufempfehlung.', { advice: true }), /verbotenes Wort/);
  const data = '{"kgv":"12,5"}';
  assert.equal(checkFazit('Das KGV liegt bei 12,5. Diese Einordnung ist keine Empfehlung.', data), 'Das KGV liegt bei 12,5. Diese Einordnung ist keine Empfehlung.');
  assert.equal(checkFazit('Das KGV liegt bei 12,5. Jetzt kaufen.', data), null);
});

test('JSON-Reparatur: Komma am Ende neben „…“, Zeilenumbruch, typografische Zeichen, ungeschützte Anführungszeichen', () => {
  assert.deepEqual(extractJson('{"text": "Die Einstufung bleibt bei „Kaufen“: gut.",}'), { text: 'Die Einstufung bleibt bei „Kaufen“: gut.' });
  assert.deepEqual(extractJson('{"text": "Erster Absatz.\nZweiter Absatz."}'), { text: 'Erster Absatz.\nZweiter Absatz.' });
  assert.deepEqual(extractJson('{“text”: “Hallo Welt.”}'), { text: 'Hallo Welt.' });
  assert.deepEqual(extractJson('{"text": "Er sagte "gut" dazu."}'), { text: 'Er sagte "gut" dazu.' });
  assert.deepEqual(extractJson('{"text": "Ein "Zitat dazu."}'), { text: 'Ein "Zitat dazu.' });
  // abgeschnitten bleibt unbrauchbar, kein Teilobjekt
  assert.equal(extractJson('{"text": "abgeschnitten mitten im'), null);
  assert.equal(extractJson('{"a": {"b": 1}, "text": "abgeschn'), null);
});

test('Feldname: „Text“, „antwort“ oder einziges Textfeld werden übernommen, sonst nicht', () => {
  assert.equal(textField({ Text: 'a' }), 'a');
  assert.equal(textField({ antwort: 'b', ton: 'x' }), 'b');
  assert.equal(textField({ inhalt_neu: 'c' }), 'c');
  assert.equal(textField({ a: 'x', b: 'y', c: 'z' }), null);
  assert.equal(textField('nur Text'), null);
  assert.match(JSON_HINT, /\\n/);
});

const mk = (cfg = {}) => { const clock = { t: 1_000_000 }; const h = new LlmHub(() => ({ llmBreakerFails: 2, llmBreakerSec: 60, ...cfg }), () => clock.t); return { h, clock }; };
const backend = (fn) => ({ stats: { lastError: null }, chat: async (m, o) => fn(m, o) });

test('askText: anderer Feldname wird geprüft übernommen', async () => {
  const { h } = mk();
  h.setBackend(backend(() => ({ Antwort: 'Der Markt schloss ruhig bei 12,5 Punkten.' })));
  const t = await h.askText('x', 's', 'u', { validate: (x, why) => (factsCheck(x, '12,5').ok ? x : why('Zahl nicht in den Daten: x')) });
  assert.equal(t, 'Der Markt schloss ruhig bei 12,5 Punkten.');
});

test('zweiter Versuch: Grund geht als Hinweis ans Modell, neue Antwort wird gleich geprüft', async () => {
  const { h } = mk();
  const seen = [];
  const answers = [{ text: 'Der Umsatz stieg um 37,9 % auf neue Höhen.' }, { text: 'Der Umsatz stieg um 12,5 % auf neue Höhen.' }];
  h.setBackend(backend((m) => { seen.push(m); return answers[seen.length - 1] ?? answers[1]; }));
  h.purpose('q', { perHour: 10 });
  const validate = (t, why) => { const c = factsCheck(t, '{"u":"12,5 %"}', 0, { minDigits: 1 }); return c.ok ? t : why(`Zahl nicht in den Daten: „${c.bad}“`); };
  const t = await h.askText('q', 'sys', 'Daten: {"u":"12,5 %"}', { validate });
  assert.equal(t, 'Der Umsatz stieg um 12,5 % auf neue Höhen.');
  assert.equal(seen.length, 2);
  const last = seen[1].at(-1);
  assert.equal(last.role, 'user');
  assert.match(last.content, /verworfen.*37,9/);
  assert.match(last.content, /genau so, wie sie in den Daten stehen/);
  assert.equal(seen[1].at(-2).role, 'assistant');
  const p = h.status().purposes.find((x) => x.name === 'q');
  assert.equal(p.retried, 1);
  assert.equal(p.rescued, 1);
  assert.equal(p.ok, 1);
  assert.equal(p.fallback, 0);
  assert.equal(p.used, 2, 'der zweite Versuch zählt aufs Stundenbudget');
  assert.equal(p.rejects[0].reason, 'Zahl nicht in den Daten');
});

test('zweiter Versuch: falsche Antwort bleibt verworfen; aus, ohne Budget, je Anfrage abschaltbar', async () => {
  const { h } = mk();
  let n = 0;
  h.setBackend(backend(() => { n++; return { text: 'Ähnlich äußerte sich zuletzt Siemens, sagt man.' }; }));
  const validate = (t, why) => { const b = kiIssue(t, { real: true }); return b ? why(b) : t; };
  assert.equal(await h.askText('r', 's', 'u', { validate }), null);
  assert.equal(n, 2, 'einmal neu gefragt, dann Vorlage');
  const p = h.status().purposes.find((x) => x.name === 'r');
  assert.equal(p.fallback, 1);
  assert.equal(p.rescued, 0);
  n = 0;
  assert.equal(await h.askText('r', 's', 'u', { validate, retry: false }), null);
  assert.equal(n, 1, 'o.retry === false');
  h.purpose('b', { perHour: 1 });
  n = 0;
  assert.equal(await h.askText('b', 's', 'u', { validate }), null);
  assert.equal(n, 1, 'Budget erschöpft: kein zweiter Versuch');
  const off = mk({ llmRetry: false }).h;
  let m = 0;
  off.setBackend(backend(() => { m++; return { text: 'Ähnlich äußerte sich zuletzt Siemens, sagt man.' }; }));
  assert.equal(await off.askText('r', 's', 'u', { validate }), null);
  assert.equal(m, 1, 'llmRetry aus');
});

test('retryHint nennt Grund und Abhilfe je Art', () => {
  assert.match(retryHint('Zahl nicht in den Daten: „7“'), /Grund: Zahl nicht in den Daten: „7“\. Übernimm Zahlen/);
  assert.match(retryHint('verbotenes Wort: „Siemens“'), /keine echten Firmen/);
  assert.match(retryHint('Firmenname fehlt'), /fehlenden Teil/);
  assert.match(retryHint('Zahl als Wort: „drei“'), /Ziffern/);
});

test('Analystenreaktion: Kursziel in anderer Schreibweise zählt, gerundetes Kursziel nicht', () => {
  const data = JSON.stringify({ kurs: '144,17 €', kursziel_bisher: '200,00 €', kursziel_neu: '189,00 €', aenderung: '−5,50 %', abstand_zum_kurs: '+31,10 %' });
  const ctx = { data, name: 'Novalith Systems AG', house: 'Gipfelkapital', rating: 'Kaufen', prevRating: 'Kaufen', target: 189, tolPct: 2 };
  assert.equal(arIssue('Gipfelkapital senkt das Kursziel für Novalith Systems AG von 200 € auf 189 € (−5,5 %). Die Einstufung bleibt bei „Kaufen“: Das Ziel liegt 31,1 % über dem Kurs von 144,17 €.', ctx), null);
  assert.equal(arIssue('Gipfelkapital senkt das Kursziel für Novalith Systems AG auf rund 190 €. Die Einstufung bleibt bei „Kaufen“.', ctx), 'Kursziel fehlt');
  assert.match(arIssue('Gipfelkapital senkt das Kursziel für Novalith Systems AG auf 189 € (−7,5 %). Die Einstufung bleibt bei „Kaufen“.', ctx), /Zahl nicht in den Daten: „7,5“/);
  assert.match(arIssue('Gipfelkapital senkt das Kursziel für Novalith Systems AG auf 189 €. Die Einstufung bleibt bei „Kaufen“. Wir empfehlen, jetzt zu kaufen.', ctx), /verbotenes Wort: „Wir empfehlen“/);
});
