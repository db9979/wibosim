import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-letters-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { checkLetter, ruleSuggest } = await import('./letters.js');
const { paperMailContent } = await import('./papermail.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000 });
settings.news.enabled = false;

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-lt-'));
  const g = new Game({ store: new Store(dir) });
  return { g, dir };
}
const reg = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const TEXT = 'Die Börse in Wiborien schwankt zu stark, das Parlament sollte über eine Transaktionssteuer nachdenken.';

test('Leserbrief: Prüfungen (Länge, Links, Beleidigungen, Stummschaltung, einer je Tag)', async () => {
  const { g } = setup();
  const p = await reg(g, 'Leser');
  assert.throws(() => checkLetter('zu kurz'), /zu kurz/);
  assert.throws(() => checkLetter('x'.repeat(401)), /zu lang/);
  assert.throws(() => checkLetter('Schaut mal auf www.beispiel.de vorbei, da gibt es Tipps zur Börse!'), /Links/);
  assert.throws(() => checkLetter('Der Finanzminister ist ein Vollidiot, das muss mal gesagt werden.'), /Beleidigungen/);
  p.mutedUntil = Date.now() + 60_000;
  assert.throws(() => g.exp.letters.submit(p, TEXT), /stummgeschaltet/);
  p.mutedUntil = 0;
  const r = g.exp.letters.submit(p, TEXT);
  assert.equal(r.letter.status, 'new');
  assert.equal(r.letters.canSend, false);
  assert.throws(() => g.exp.letters.submit(p, TEXT), /heute schon/);
  const z = await reg(g, 'Zweiter');
  settings.game.expLetters = false;
  try { assert.throws(() => g.exp.letters.submit(z, TEXT), /abgeschaltet/); } finally { settings.game.expLetters = true; }
});

test('Leserbrief: Freigabe → erscheint in der nächsten Ausgabe unter „Leserbriefe“, Verwerfen benachrichtigt', async () => {
  const { g, dir } = setup();
  const a = await reg(g, 'Anke'), b = await reg(g, 'Bodo');
  const la = g.exp.letters.submit(a, TEXT).letter;
  const lb = g.exp.letters.submit(b, 'Ich finde die Schlussglocke großartig, bitte mehr über Dividenden und Branchen berichten.').letter;
  // noch nichts freigegeben: kein Abschnitt
  let issue = g.press.publish({ kind: 'vorab' });
  assert.equal(issue.letters, null);
  g.exp.letters.decide(la.id, 'ok', 'Admin');
  g.exp.letters.decide(lb.id, 'no', 'Admin');
  assert.ok(b.inbox.some((i) => i.kind === 'letter' && /erscheint nicht/.test(i.title)));
  g.day += 1;
  issue = g.press.publish({ kind: 'abend' });
  assert.deepEqual(issue.letters.map((l) => l.name), ['Anke']);
  assert.equal(issue.letters[0].text, TEXT);
  assert.ok(a.inbox.some((i) => i.kind === 'letter' && /erschienen/.test(i.title)));
  assert.equal(g.exp.letters.mine(a).list[0].status, 'printed');
  // Ausgabe desselben Tages wird neu gesetzt: Brief bleibt drin; nächste Ausgabe: nicht noch einmal
  const again = g.press.publish({ kind: 'abend' });
  assert.equal(again.letters?.length, 1);
  g.day += 1;
  assert.equal(g.press.publish({ kind: 'abend' }).letters, null);
  assert.throws(() => g.exp.letters.decide(la.id, 'no'), /schon erschienen/);
  // E-Mail-Fassung enthält den Abschnitt
  assert.ok(JSON.stringify(paperMailContent(again, a)).includes('Leserbriefe'));
  // übersteht einen Neustart (Meta-Stand)
  g.flush(true);
  const g2 = new Game({ store: new Store(dir) });
  assert.equal(g2.exp.letters.list.length, 2);
});

test('Vorauswahl: Sprachmodell (nur gültige Kennungen), Regeln ohne Modell und bei Ausfall', async () => {
  const { g } = setup();
  const ps = [];
  for (const n of ['Ada', 'Ben', 'Cem', 'Dora']) ps.push(await reg(g, n));
  g.exp.letters.submit(ps[0], TEXT);
  g.exp.letters.submit(ps[1], 'WARUM IST MEINE AKTIE SCHON WIEDER GEFALLEN?!?! DAS IST JA UNERHÖRT!!!');
  g.exp.letters.submit(ps[2], 'Kurzer Gruß an alle im Clan, weiter so beim Turnier am Wochenende in Wiborien.');
  g.exp.letters.submit(ps[3], 'Hallo zusammen, schönes Wetter heute.');
  const ids = g.exp.letters.list.map((l) => l.id);
  // ohne Modell: Regeln
  let r = await g.exp.letters.suggest();
  assert.equal(r.suggestedBy, 'vorlage');
  const picked = r.open.filter((l) => l.sugg).map((l) => l.name);
  assert.ok(picked.includes('Ada'));
  assert.ok(!picked.includes('Ben'), 'Geschrei fällt durch');
  assert.ok(r.open.every((l) => l.status === 'new'), 'nur Vorschlag – nichts entschieden');
  // mit Modell: fremde Kennungen werden ignoriert
  g.llm.setBackend({ stats: {}, chat: async () => ({ auswahl: [{ id: ids[2], grund: 'Bezug zum Turnier' }, { id: 'erfunden', grund: 'x' }] }) });
  r = await g.exp.letters.suggest();
  assert.equal(r.suggestedBy, 'ki');
  assert.deepEqual(r.open.filter((l) => l.sugg).map((l) => l.id), [ids[2]]);
  assert.equal(r.open.find((l) => l.sugg).sugg.why, 'Bezug zum Turnier');
  // Modell wirft: Regeln
  g.llm.setBackend({ stats: {}, chat: async () => { throw new Error('weg'); } });
  r = await g.exp.letters.suggest();
  assert.equal(r.suggestedBy, 'vorlage');
  assert.ok(r.open.some((l) => l.sugg));
  assert.equal(ruleSuggest([], 3).length, 0);
});
