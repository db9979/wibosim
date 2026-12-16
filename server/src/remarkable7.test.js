// reMarkable, Schritt 6: Fristen statt pauschal 3 Handelstage. Tipp-Bogen mit Tippschluss je Frage (lockAt), gültig bis
// zur letzten Frage; Kreuze zu schon geschlossenen Fragen werden verfallene Vorschläge mit Grund; Tipp-Bogen am Abend
// (keine doppelten Fragen); Abholen 15 Minuten vor einem Tippschluss; abgelaufene Formulare sofort vom Gerät entfernen
// (rm) oder nach Erledigt verschieben – Mappen bleiben. Ende zu Ende mit dem Ersatzprogramm für rmapi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rm6-'));

const SRC = path.dirname(fileURLToPath(import.meta.url));
const FAKE = path.join(SRC, '..', 'test', 'fake-rmapi.mjs');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const S = await import('./remarkable/service.js');
const F = await import('./remarkable/formulare.js');
const P = await import('./remarkable/pdf.js');
const Y = await import('../test/rmsynth.js');
const { pdfText } = await import('../test/pdftext.js');

const KEY = 'k'.repeat(16) + 'Schluessel-fuer-Tests-0123456789';
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJkZXZpY2UiOiJ0ZXN0LWdlcmFldCJ9.GEHEIM-geraete-token-0123456789abcdef';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rm6t-'));
const envFor = () => ({
  PATH: `${path.dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
  WIBOSIM_SECRET_KEY: KEY, RMAPI_BIN: FAKE, RMAPI_FAKE_LOG: path.join(fs.mkdtempSync(path.join(TMP, 'log-')), 'calls.log'),
});
const fakeFetch = () => async () => new Response(TOKEN, { status: 200 });
const tinyPdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const stub = async (p, kind, dev, key) => ({ pdf: tinyPdf, name: S.docName[kind](key) });
const berlin = (y, m, d, hh, mm) => Date.UTC(y, m - 1, d, hh - 1, mm);   // Dezember: UTC+1
const cfg = { openTime: '09:00', closeTime: '17:30', timezone: 'Europe/Berlin' };
const cloudFile = (env) => `${env.RMAPI_FAKE_LOG}.cloud.json`;
const cloud = (env) => { try { return JSON.parse(fs.readFileSync(cloudFile(env), 'utf8')).docs; } catch { return []; } };
const calls = (env) => { try { return fs.readFileSync(env.RMAPI_FAKE_LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l)); } catch { return []; } };
function annotate(env, docPath, buf) {
  const dir = `${env.RMAPI_FAKE_LOG}.docs`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${path.basename(docPath)}.rmdoc`), buf);
  const c = JSON.parse(fs.readFileSync(cloudFile(env), 'utf8'));
  const d = c.docs.find((x) => x.path === docPath);
  assert.ok(d, `${docPath} liegt nicht in der Cloud: ${c.docs.map((x) => x.path).join(', ')}`);
  d.v = (d.v ?? 1) + 1;
  d.t = (d.t ?? Date.now()) + 1000;
  fs.writeFileSync(cloudFile(env), JSON.stringify(c));
}

async function world(t0 = berlin(2026, 12, 16, 8, 0)) {
  const store = new Store(fs.mkdtempSync(path.join(TMP, 'g-')));
  const clock = { t: t0 };
  const g = new Game({ store, now: () => clock.t });
  const a = (await g.register({ name: 'Rita Remark', password: 'GeheimesPasswort99!' })).player;
  const syms = [...g.stocks.values()].filter((s) => s.kind === 'stock').map((s) => s.symbol);
  a.watch = syms.slice(3, 6);
  a.positions[syms[0]] = { qty: 40, avgCost: g.stocks.get(syms[0]).last };
  g.predict.state.questions = [];
  return { g, store, a, syms, clock };
}
let qn = 0;
/** Tippfrage wie im Tippspiel (predict.js #add) */
const ask = (g, lockAt, text, options = [['up', 'Höher'], ['down', 'Tiefer']]) => {
  const q = { id: `q${++qn}x`, kind: 'test', day: g.day, status: 'open', answers: {}, createdAt: 0, lockAt, text, options };
  g.predict.qs.push(q);
  return q;
};
const kinds = (rm) => [rm.busy?.kind, ...rm.queue.map((j) => j.kind)].filter(Boolean);

// ================================================================ Modell und Satz
test('Tipp-Bogen: Frist je Frage aus lockAt, nur Fragen mit mindestens 20 Minuten, gültig bis zur letzten Frage', async () => {
  const { g, a, clock } = await world(berlin(2026, 12, 16, 16, 30));   // Mittwoch
  const now = clock.t;
  const qSoon = ask(g, berlin(2026, 12, 16, 16, 45), 'Schließt gleich – zu knapp?');
  const qClose = ask(g, berlin(2026, 12, 16, 17, 30), 'Schließt der WIBO-10 am nächsten Handelstag höher als heute zum Handelsschluss?');
  const qMorning = ask(g, berlin(2026, 12, 17, 8, 0), 'Eröffnet der WIBO-10 morgen höher?');
  const qMon = ask(g, berlin(2026, 12, 21, 8, 0), 'Welche Branche entwickelt sich am Montag am besten?', [['a', 'Industrie'], ['b', 'Handel']]);
  const m = F.formModel(g, a, 'tippbogen', { now });
  assert.deepEqual(m.rows.map((r) => r.qid), [qClose.id, qMorning.id, qMon.id], 'nach Frist sortiert, die knappe Frage fehlt');
  assert.deepEqual(m.rows.map((r) => r.until), ['heute 17:30', 'morgen (Do) 08:00', 'Mo 21.12. 08:00']);
  assert.ok(m.rows.every((r) => Number.isFinite(r.lockAt)));
  assert.equal(m.expires, qMon.lockAt, 'Bogen gilt bis zur letzten Frage');
  assert.equal(m.validText, 'Mo 21.12. 08:00 Uhr');
  assert.match(F.validLine(m), /^Tipps bis spätestens Mo 21\.12\. 08:00 Uhr/);
  // schon auf einem offenen Bogen: fällt weg
  const m2 = F.formModel(g, a, 'tippbogen', { now, skipQids: [qClose.id, qMon.id] });
  assert.deepEqual(m2.rows.map((r) => r.qid), [qMorning.id]);
  assert.equal(m2.expires, qMorning.lockAt);
  assert.equal(m2.validText, 'Do 17.12. 08:00 Uhr');
  assert.throws(() => F.formModel(g, a, 'tippbogen', { now, skipQids: [qSoon.id, qClose.id, qMorning.id, qMon.id] }), /schon auf einem Tipp-Bogen/);
  assert.throws(() => F.formModel(g, a, 'tippbogen', { now: berlin(2026, 12, 21, 7, 45) }), /weniger als 20 Minuten/);
  // andere Formulare: echte Frist im Kopf (3 Handelstage bis 23:59)
  const om = F.formModel(g, a, 'ordermappe', { now });
  assert.equal(om.validText, 'Fr 18.12. 23:59 Uhr');
  assert.equal(F.validLine(om), 'gültig bis Fr 18.12. 23:59 Uhr');
  // ältere gespeicherte Formulare ohne validText: Text wie bisher
  assert.equal(F.validLine({ kind: 'ordermappe', valid: 'Fr 18.12.2026' }), `gültig bis Fr 18.12.2026 (${F.VALID_TRADING_DAYS} Handelstage)`);
  // Lage: Zeile „Tipp bis …“ macht den Block höher, Kästchen bleiben im Raster
  for (const dev of ['move', 'pro', 'rm2']) {
    const lay = F.formLayout(m, dev);
    const old = F.formLayout({ ...m, rows: m.rows.map(({ until, ...r }) => r) }, dev);
    assert.ok(lay.blocks[0].h > old.blocks[0].h, dev);
    assert.equal(lay.groups.length, old.groups.length);
    if (await P.pdfReady()) {
      const r = await F.formPdf({ ...m, layout: lay }, { dev });
      const txt = pdfText(r.pdf).join('\n');
      assert.match(txt, /Tipp bis heute 17:30/, dev);
      assert.match(txt, /Tipp bis morgen \(Do\) 08:00/, dev);
      assert.match(txt, /Tipps bis spätestens Mo 21\.12\. 08:00 Uhr/, dev);
      assert.doesNotMatch(txt, /3 Handelstage/, dev);
    }
  }
});

// ================================================================ Ende zu Ende
test('Tipp-Bogen Ende zu Ende: Abholen vor dem Tippschluss, Verfall mit Grund, sofort entfernt; Abendbogen ohne doppelte Fragen; zu spät abgeholt', { timeout: 120_000 }, async () => {
  const { g, store, a, clock, syms } = await world(berlin(2026, 12, 16, 8, 0));
  const env = envFor();
  const rm = new S.Remarkable(g, { store, env, fetch: fakeFetch(), cfg: () => cfg, playerGapMs: 0, render: stub });
  const notes = [];
  const notify = g.notify.bind(g);
  g.notify = (pid, n) => { notes.push(n); return notify(pid, n); };
  await rm.pair(a, 'abcd2345');
  const pr0 = rm.view(a).prefs;
  assert.equal(pr0.tippabend.on, true, 'Vorgabe: Tipp-Bogen abends an');
  assert.equal(pr0.abgelaufen.mode, 'entfernen', 'Vorgabe: entfernen');
  rm.setPrefs(a, { hv: { on: false }, prospekt: { on: false }, abend: { on: true } });
  // Analystenmappe (Lesestoff) liegt schon auf dem Gerät – sie wird nie weggeräumt
  rm.send(a, { kind: 'mappe', symbol: syms[0] });
  await rm.drain();
  const mappe = () => cloud(env).filter((d) => /^\/WiBoSim\/Mappen\/Analystenmappe /.test(d.path));
  assert.equal(mappe().length, 1);

  // Mittwoch 08:30: Morgenausgabe mit Formularen; eine Frage der Abendrunde ist schon zu (08:00), eine schließt zu bald
  ask(g, berlin(2026, 12, 16, 8, 0), 'Abendrunde von gestern (schon zu)');
  ask(g, berlin(2026, 12, 16, 8, 45), 'Schließt in 15 Minuten');
  const qDay = ask(g, berlin(2026, 12, 16, 17, 30), 'Schließt der WIBO-10 heute höher?');
  clock.t = berlin(2026, 12, 16, 8, 30);
  rm.tick(clock.t);
  await rm.drain();
  const tbs = () => [...rm.forms.values()].filter((f) => f.pid === a.id && f.kind === 'tippbogen');
  const tb1 = tbs()[0];
  assert.ok(tb1 && tb1.state === 'offen' && tb1.dir === 'Formulare');
  assert.deepEqual(tb1.model.rows.map((r) => r.qid), [qDay.id]);
  assert.equal(tb1.expires, qDay.lockAt, 'gültig bis 17:30, nicht 3 Handelstage');
  assert.equal(rm.backView(a).forms.find((x) => x.id === tb1.id).expires, qDay.lockAt);
  // ankreuzen
  annotate(env, `/WiBoSim/Formulare/${tb1.name}`, Y.synthRmdoc({ layout: tb1.layout, marks: [{ key: 'r0.opt', v: 'up' }] }));

  // 17:15 – 15 Minuten vor dem Tippschluss: eigener Abholtermin (zusätzlich zu 17:00), nicht doppelt
  const rec = rm.recs.get(a.id);
  rec.back = { ...(rec.back ?? {}), gap: S.FETCH_MAX_MS, at: berlin(2026, 12, 16, 17, 5) };
  clock.t = berlin(2026, 12, 16, 17, 14);
  rm.tick(clock.t);
  assert.ok(!kinds(rm).includes('abholen'), 'vor dem Termin nichts');
  clock.t = berlin(2026, 12, 16, 17, 15);
  rm.pump = () => null;
  rm.tick(clock.t);
  rm.tick(clock.t + 30_000);
  assert.deepEqual(kinds(rm).filter((k) => k === 'abholen'), ['abholen'], 'genau einmal eingereiht');
  assert.equal(rm.stats.abholFristen, 1);
  delete rm.pump;
  await rm.drain();
  const p1 = rm.backView(a).proposals.find((x) => x.form === tb1.id);
  assert.ok(p1 && p1.status === 'offen' && p1.live && !p1.live.err, 'Tipp vor dem Schluss abgeholt: bestätigbar');
  clock.t = berlin(2026, 12, 16, 17, 20);
  rm.tick(clock.t);
  assert.ok(!kinds(rm).includes('abholen'), 'seit dem Termin schon abgeholt');

  // 17:31: Frage zu, Bogen verfallen – Grund am Vorschlag, Hinweis nennt die Frage, sofort ein Aufräum-Auftrag (rm)
  qDay.status = 'locked';
  clock.t = berlin(2026, 12, 16, 17, 31);
  rm.tick(clock.t);
  assert.equal(tb1.state, 'verfallen');
  const lapsed = tb1.proposals.find((x) => x.row === 'r0');
  assert.equal(lapsed.status, 'verfallen');
  assert.match(lapsed.note, /^Frage schloss um 17:30 Uhr/);
  const n1 = notes.find((n) => /Tipp-Bogen .* verfallen/.test(n.title));
  assert.ok(n1, notes.map((n) => n.title).join(' | '));
  assert.match(n1.text, /Schließt der WIBO-10 heute höher\?“ \(17:30 Uhr\)/);
  assert.match(n1.text, /wird vom reMarkable entfernt/);
  assert.ok(kinds(rm).includes('aufraeumen'), 'gleich eingereiht, nicht erst mit dem nächsten Versand');
  const usedBefore = rm.view(a).daily.used;
  await rm.drain();
  assert.equal(rm.view(a).daily.used, usedBefore, 'Aufräumen zählt nicht zur Tagesgrenze');
  assert.equal(tb1.dir, null);
  assert.ok(!cloud(env).some((d) => d.path.endsWith(tb1.name)), 'vom Gerät entfernt');
  assert.ok(calls(env).some((c) => c.args[0] === 'rm' && c.args[1] === `/WiBoSim/Formulare/${tb1.name}`));
  assert.equal(mappe().length, 1, 'Analystenmappe bleibt');
  assert.ok(rm.backView(a).proposals.some((x) => x.id === lapsed.id && x.status === 'verfallen' && /17:30/.test(x.note)), 'Vorschlag bleibt im Spiel sichtbar');

  // Abendrunde (nach dem Schluss): zwei Fragen bis zur Vorbörse, eine bis zum Schluss morgen
  const qE1 = ask(g, berlin(2026, 12, 17, 8, 0), 'Eröffnet der WIBO-10 morgen höher als die Indikation?');
  const qE2 = ask(g, berlin(2026, 12, 17, 17, 30), 'Übertrifft eine Firma morgen den Konsens?', [['yes', 'Ja, besser'], ['no', 'Nein, schwächer']]);
  // 18:00: Abendbericht und Tipp-Bogen am Abend – zusammen eine Sendung
  clock.t = berlin(2026, 12, 16, 18, 0);
  const used = rm.view(a).daily.used;
  rm.tick(clock.t);
  assert.deepEqual(kinds(rm), ['abend', 'tippabend']);
  assert.equal(rm.view(a).daily.used, used + 1, 'mit dem Abendbericht eine Sendung');
  await rm.drain();
  rm.tick(berlin(2026, 12, 16, 18, 1));
  assert.ok(!kinds(rm).includes('tippabend'), 'einmal je Abend');
  const tb2 = tbs().find((f) => f.evening);
  assert.ok(tb2 && tb2.state === 'offen');
  assert.deepEqual(tb2.model.rows.map((r) => [r.qid, r.until]), [[qE1.id, 'morgen (Do) 08:00'], [qE2.id, 'morgen (Do) 17:30']]);
  assert.equal(rm.recs.get(a.id).last.tippabend, '2026-12-16');
  // Einstellung aus: kein Abendbogen (nächster Tag)
  assert.equal(S.cleanPrefs({ tippabend: { on: 'ja' } }, rm.view(a).prefs).tippabend.on, true, 'nur boolesch');

  // Donnerstag 08:10: beide Kreuze, abgeholt erst nach 08:00 – die erste Frage ist zu, die zweite gilt
  annotate(env, `/WiBoSim/Formulare/${tb2.name}`, Y.synthRmdoc({ layout: tb2.layout, marks: [{ key: 'r0.opt', v: 'down' }, { key: 'r1.opt', v: 'yes' }] }));
  qE1.status = 'locked';
  clock.t = berlin(2026, 12, 17, 8, 10);
  rm.tick(clock.t);
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  const v = rm.backView(a);
  const late = v.proposals.find((x) => x.form === tb2.id && x.row === 'r0');
  const ok = v.proposals.find((x) => x.form === tb2.id && x.row === 'r1');
  assert.equal(late.status, 'verfallen');
  assert.match(late.note, /^Frage schloss um 08:00 Uhr – beim Abholen um 08:10 Uhr war es zu spät/);
  assert.equal(ok.status, 'offen');
  assert.ok(ok.live && !ok.live.err);
  assert.equal(rm.stats.tippZuSpaet, 1);
  const n2 = notes.find((n) => /Tipp kam zu spät/.test(n.title));
  assert.ok(n2 && /Eröffnet der WIBO-10 morgen/.test(n2.text) && /08:00 Uhr/.test(n2.text), JSON.stringify(n2));
  assert.equal(tb2.state, 'offen', 'Bogen gilt bis zur letzten Frage (17:30)');

  // 08:30: Formulare des Tages – der Tipp-Bogen enthält nur Fragen, die auf keinem offenen Bogen stehen
  const qN = ask(g, berlin(2026, 12, 17, 17, 30), 'Neue Frage des Tages?');
  clock.t = berlin(2026, 12, 17, 8, 30);
  rm.tick(clock.t);
  await rm.drain();
  const tb3 = tbs().find((f) => f.model.createdKey === '2026-12-17');
  assert.ok(tb3, 'Morgenbogen mit der neuen Frage');
  assert.deepEqual(tb3.model.rows.map((r) => r.qid), [qN.id], 'keine Frage doppelt');
  assert.equal(tb2.state, 'offen', 'ein Tipp-Bogen wird nicht abgelöst – er läuft mit seiner letzten Frage ab');
  assert.ok(cloud(env).some((d) => d.path === `/WiBoSim/Formulare/${tb2.name}`));
  rm.confirm(a, ok.id);
  assert.equal(qE2.answers[a.id], 'yes');
  g.notify = notify;
  store.close?.();
});

test('Abgelaufene Formulare: „verschieben“ legt nach Erledigt, schon fehlende Dokumente gelten als weggeräumt, Fehler höchstens dreimal', { timeout: 120_000 }, async () => {
  const { g, store, a, clock } = await world(berlin(2026, 12, 16, 11, 0));
  const env = envFor();
  const rm = new S.Remarkable(g, { store, env, fetch: fakeFetch(), cfg: () => cfg, playerGapMs: 0, render: stub });
  await rm.pair(a, 'abcd2345');
  rm.setPrefs(a, { formulare: { on: false }, hv: { on: false }, prospekt: { on: false } });
  assert.throws(() => rm.setPrefs(a, { abgelaufen: { mode: 'wegwerfen' } }), (e) => e.status === 400);
  const q1 = ask(g, berlin(2026, 12, 16, 17, 30), 'Frage eins?');
  // drei Tipp-Bögen von Hand
  const send = () => { rm.sendForm(a, 'tippbogen'); return [...rm.forms.values()].filter((f) => f.pid === a.id).sort((x, y) => y.created - x.created)[0]; };
  const fA = send(); await rm.drain();
  clock.t += 60_000;
  const fB = send(); await rm.drain();
  assert.equal(fA.expires, q1.lockAt);
  // „verschieben“: Verfall → Auftrag → Formulare/Erledigt
  rm.setPrefs(a, { abgelaufen: { mode: 'verschieben' } });
  assert.equal(rm.view(a).prefs.abgelaufen.mode, 'verschieben');
  assert.equal(rm.backView(a).auto.expired, 'verschieben');
  // fB hat der Spieler auf dem Gerät schon selbst gelöscht
  const c = JSON.parse(fs.readFileSync(cloudFile(env), 'utf8'));
  c.docs = c.docs.filter((d) => !d.path.endsWith(fB.name));
  fs.writeFileSync(cloudFile(env), JSON.stringify(c));
  clock.t = berlin(2026, 12, 16, 17, 31);
  rm.tick(clock.t);
  assert.deepEqual([fA.state, fB.state], ['verfallen', 'verfallen']);
  assert.deepEqual(kinds(rm).filter((k) => k === 'aufraeumen'), ['aufraeumen'], 'ein Auftrag für beide');
  await rm.drain();
  assert.equal(fA.dir, 'Formulare/Erledigt');
  assert.ok(cloud(env).some((d) => d.path === `/WiBoSim/Formulare/Erledigt/${fA.name}`));
  assert.equal(fB.dir, null, 'schon weg: gilt als weggeräumt');
  assert.ok(fB.goneAt);
  assert.ok(!calls(env).some((c2) => c2.args[0] === 'mv' && c2.args[1].endsWith(fB.name)), 'kein Versuch auf ein fehlendes Dokument');
  // Cloud gestört: höchstens drei Versuche je Formular, dann nicht mehr verfolgt
  clock.t = berlin(2026, 12, 17, 9, 0);
  rm.setPrefs(a, { abgelaufen: { mode: 'entfernen' } });
  ask(g, berlin(2026, 12, 17, 17, 30), 'Frage zwei?');
  const fC = send(); await rm.drain();
  clock.t = berlin(2026, 12, 17, 17, 31);
  rm.tick(clock.t);
  assert.equal(fC.state, 'verfallen');
  // rm scheitert (Cloud gestört): höchstens drei Versuche, danach nicht mehr verfolgt
  env.RMAPI_FAKE_MODE = 'rmfail';
  const q = rm.queue.findIndex((j) => j.kind === 'aufraeumen');
  if (q >= 0) rm.queue.splice(q, 1);
  for (let i = 0; i < 4; i++) { rm.enqueue(a.id, 'aufraeumen', { free: true, key: '' }); await rm.drain(); }
  assert.equal(fC.dir, null);
  assert.equal(fC.archiveTries, 3);
  assert.equal(calls(env).filter((c4) => c4.args[0] === 'rm' && c4.args[1].endsWith(fC.name)).length, 3);
  assert.ok(cloud(env).some((d) => d.path === `/WiBoSim/Formulare/${fC.name}`), 'bleibt liegen');
  store.close?.();
});

// ================================================================ Tipp-Bogen nach Börsenstart
test('Tipp-Bogen nach Börsenstart: 15 Minuten nach der Eröffnung mit den Fragen der Tagesrunde, einmal je Tag, eigene Sendung, abschaltbar', { timeout: 120_000 }, async () => {
  const { g, store, a, clock } = await world(berlin(2026, 12, 16, 9, 0));
  const env = envFor();
  const rm = new S.Remarkable(g, { store, env, fetch: fakeFetch(), cfg: () => cfg, playerGapMs: 0, render: stub });
  await rm.pair(a, 'abcd2345');
  assert.equal(rm.view(a).prefs.tippstart.on, true, 'Vorgabe: an');
  rm.setPrefs(a, { hv: { on: false }, prospekt: { on: false }, formulare: { on: true } });
  // 09:14: Morgenausgabe (nachgeholt), noch kein Tipp-Bogen nach Börsenstart
  clock.t = berlin(2026, 12, 16, 9, 14);
  rm.tick(clock.t);
  assert.ok(!kinds(rm).includes('tippstart'));
  await rm.drain();
  // mit der Eröffnung entsteht die Tagesrunde
  const qDay = ask(g, berlin(2026, 12, 16, 17, 30), 'Schließt der WIBO-10 heute höher?');
  const qCb = ask(g, berlin(2026, 12, 17, 8, 0), 'Zinsentscheid am nächsten Handelstag?', [['down', 'Senken'], ['hold', 'Halten'], ['up', 'Erhöhen']]);
  // 09:15: eigene Sendung (zählt zur Tagesgrenze)
  clock.t = berlin(2026, 12, 16, 9, 15);
  const used = rm.view(a).daily.used;
  rm.tick(clock.t);
  assert.deepEqual(kinds(rm), ['tippstart']);
  assert.equal(rm.view(a).daily.used, used + 1);
  await rm.drain();
  const tbs = () => [...rm.forms.values()].filter((f) => f.pid === a.id && f.kind === 'tippbogen');
  const tb = tbs().find((f) => f.slot === 'start');
  assert.ok(tb && tb.state === 'offen' && tb.dir === 'Formulare');
  assert.deepEqual(tb.model.rows.map((r) => [r.qid, r.until]), [[qDay.id, 'heute 17:30'], [qCb.id, 'morgen (Do) 08:00']]);
  assert.equal(rm.recs.get(a.id).last.tippstart, '2026-12-16');
  assert.equal(rm.recs.get(a.id).sent.name, 'Tipp-Bogen nach Börsenstart');
  assert.equal(rm.backView(a).auto.start, '09:15');
  // einmal je Tag
  rm.tick(berlin(2026, 12, 16, 9, 30));
  assert.ok(!kinds(rm).includes('tippstart'), 'einmal je Tag');
  // abends nur neue Fragen: die Tagesfragen stehen schon auf dem Bogen von 09:15 – ohne neue Fragen kein Abendbogen
  clock.t = berlin(2026, 12, 16, 18, 0);
  rm.tick(clock.t);
  assert.ok(!kinds(rm).includes('tippabend'), 'keine doppelten Fragen');
  await rm.drain();
  // nächster Tag: ohne neue Fragen nichts, Tag gilt als erledigt
  clock.t = berlin(2026, 12, 17, 9, 15);
  rm.tick(clock.t);
  assert.ok(!kinds(rm).includes('tippstart'));
  assert.equal(rm.recs.get(a.id).last.tippstart, '2026-12-17');
  // Einstellung aus: nichts (Freitag)
  rm.setPrefs(a, { tippstart: { on: false } });
  assert.equal(rm.view(a).prefs.tippstart.on, false);
  ask(g, berlin(2026, 12, 18, 17, 30), 'Schließt der WIBO-10 am Freitag höher?');
  clock.t = berlin(2026, 12, 18, 9, 15);
  rm.tick(clock.t);
  assert.ok(!kinds(rm).includes('tippstart'), 'abgeschaltet');
  // Samstag: kein Handelstag
  rm.setPrefs(a, { tippstart: { on: true } });
  clock.t = berlin(2026, 12, 19, 9, 15);
  rm.tick(clock.t);
  assert.ok(!kinds(rm).includes('tippstart'), 'Wochenende');
  await rm.drain();
  store.close?.();
});

// ================================================================ Ersatz nach dem Bestätigen
test('Nach dem Bestätigen: Formular mit lauter entschiedenen Vorschlägen verschwindet und ein leeres derselben Art kommt', { timeout: 120_000 }, async () => {
  const { g, store, a, clock } = await world(berlin(2026, 12, 16, 10, 0));
  const env = envFor();
  const rm = new S.Remarkable(g, { store, env, fetch: fakeFetch(), cfg: () => cfg, playerGapMs: 0, render: stub });
  await rm.pair(a, 'abcd2345');
  rm.setPrefs(a, { hv: { on: false }, prospekt: { on: false }, formulare: { on: false } });
  rm.sendForm(a, 'ordermappe');
  await rm.drain();
  const oms = () => [...rm.forms.values()].filter((f) => f.pid === a.id && f.kind === 'ordermappe');
  const f = oms()[0];
  assert.equal(f.state, 'offen');
  const inCloud = (name) => cloud(env).some((d) => d.path === `/WiBoSim/Formulare/${name}`);
  assert.ok(inCloud(f.name), 'liegt auf dem Gerät');
  // zwei erkannte Vorschläge (wie nach dem Abholen)
  f.proposals = [
    { id: `${f.id}.r0.x.1`, type: 'order', status: 'offen', values: {}, open: [] },
    { id: `${f.id}.r1.x.1`, type: 'order', status: 'unklar', values: {}, open: [{ field: 'qty' }] },
  ];
  const used = rm.view(a).daily.used;
  rm.reject(a, f.proposals[0].id);
  assert.equal(f.state, 'offen', 'ein Vorschlag ist noch offen');
  assert.ok(!kinds(rm).includes('ersatz'));
  clock.t += 60_000;
  rm.reject(a, f.proposals[1].id);
  assert.equal(f.state, 'erledigt');
  assert.deepEqual(kinds(rm), ['ersatz']);
  assert.equal(rm.view(a).daily.used, used, 'zählt nicht zur Tagesgrenze');
  await rm.drain();
  assert.ok(!inCloud(f.name), 'das ausgefüllte ist weg');
  const nu = oms().find((x) => x.id !== f.id);
  assert.ok(nu && nu.state === 'offen' && inCloud(nu.name), 'ein leeres liegt an seiner Stelle');
  assert.equal(rm.recs.get(a.id).sent.name, 'Neues Formular nach dem Bestätigen');
  assert.equal(rm.stats.ersetzt, 1);
  // Formular ohne Vorschläge (nichts angekreuzt) bleibt, wie es ist
  assert.equal(nu.state, 'offen');
  store.close?.();
});
