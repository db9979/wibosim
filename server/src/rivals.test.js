import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { CHARACTERS, RIVAL_ORDER } = await import('./rivals.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: true, rivalsTarget: 8, rivalsMin: 2, rivalsMax: 8, rivalsInLeagues: false, seasonDays: 365 });   // Turbo: Saison in Handelstagen – die Läufe dauern länger als 20 Tage
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-r-'))), now: () => clock.t });
  return { g, clock };
}
const step = async ({ g, clock }, n = 1) => {
  for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); if (i % 15 === 1) await new Promise((r) => setImmediate(r)); }
  await g.rivals.ensure();
};
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;

test('Rivalen: Auffüllen bis zur Teilnehmerzahl, pausieren bei mehr Menschen, nicht anmeldbar', async () => {
  const ctx = setup();
  const { g } = ctx;
  const humans = [await player(g, 'Anna'), await player(g, 'Ben')];
  await step(ctx, 2);
  assert.equal(g.rivals.active().length, 6, '8 Teilnehmer − 2 Menschen');
  assert.deepEqual(g.rivals.active().map((p) => p.rival.char).sort(), RIVAL_ORDER.slice(0, 6).sort());
  for (const r of g.rivals.active()) {
    assert.equal(r.cash, settings.game.startCash, 'gleiches Startkapital');
    assert.ok(r.name.startsWith(CHARACTERS[r.rival.char].name));
  }
  await assert.rejects(g.login('Max Momentum', 'irgendwas'), /falsch/);
  for (let i = 0; i < 5; i++) humans.push(await player(g, `Mensch${i}`));
  await step(ctx, 16);
  assert.equal(g.rivals.active().length, 2, 'Mindestzahl bleibt');
  assert.equal(g.rivals.all().length, 6, 'pausierte bleiben erhalten');
  // pausierte Rivalen erscheinen nicht in der Rangliste
  g.prog.refresh();
  assert.ok(!g.prog.rows.some((r) => r.name === g.rivals.all().find((p) => !p.rival.active).name));
});

test('Rivalen handeln über das Orderbuch, machen Politik und stehen „außer Konkurrenz“ in der Rangliste', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Anna');
  await step(ctx, 2500);
  const act = g.rivals.active();
  const traded = act.filter((p) => (p.trades ?? 0) > 0);
  assert.ok(traded.length >= 4, `mindestens 4 Rivalen handeln (${traded.map((p) => p.name)})`);
  for (const p of act) {
    assert.ok(Number.isFinite(g.equity(p)) && g.equity(p) > 0);
    if (!CHARACTERS[p.rival.char].short) for (const pos of Object.values(p.positions)) assert.ok(pos.qty >= 0, `${p.name} darf nicht short sein`);
  }
  assert.ok(act.filter((p) => p.party).length >= 4, 'Rivalen sind Parteimitglieder');
  // Rangliste: Kennzeichen, kein Rang, keine Liga
  const lb = g.prog.leaderboard();
  const rows = lb.equity.filter((r) => r.bot);
  assert.ok(rows.length > 0 && rows.every((r) => r.rank === null && r.outside));
  assert.ok(g.prog.league(a).table.every((r) => !r.bot));
  // Profil zeigt den Charakter
  const prof = g.social.publicProfile(act[0].name, a);
  assert.equal(prof.rival.char, act[0].rival.char);
  // In den Ligen mitspielen lassen
  settings.game.rivalsInLeagues = true;
  g.prog.refresh();
  assert.ok(g.prog.leaderboard().equity.filter((r) => r.bot).every((r) => r.rank > 0));
  settings.game.rivalsInLeagues = false;
});

test('Rivalen nehmen Battle-Einladungen an und ersetzen den Index-Bot in der Warteschlange', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Anna');
  const b = await player(g, 'Bert');
  await step(ctx, 2);
  const max = g.rivals.active().find((p) => p.rival.char === 'max');
  const old = Math.random;
  Math.random = () => 0.01;          // annehmen
  try {
    const inv = g.bat.challenge(a, max.name, g.bat.durations()[0], 'arena');
    inv.ts -= 60_000;               // Bedenkzeit vorbei
    await step(ctx, 3);
  } finally { Math.random = old; }
  const bt = g.bat.active(a.id);
  assert.ok(bt, 'Battle läuft');
  assert.equal(bt.b, max.id);
  // Warteschlange: nach der Wartezeit ein freier Rivale statt des Index-Bots
  g.bat.queueJoin(b, 'arena', g.bat.durations()[0]);
  g.bat.queue.get(b.id).ts -= 10 * 60_000;
  await step(ctx, 2);
  const bt2 = g.bat.active(b.id);
  assert.ok(bt2 && g.rivals.isRival(bt2.a === b.id ? bt2.b : bt2.a), 'Gegner ist ein Rivale');
});

test('Gelöschte Rivalen kommen nicht wieder; abschalten pausiert alle', async () => {
  const ctx = setup();
  const { g } = ctx;
  await step(ctx, 2);
  const doris = g.rivals.all().find((p) => p.rival.char === 'doris');
  const admin = await player(g, 'Chefin');
  admin.isAdmin = true;
  g.adminAction(admin, 'delete', { id: doris.id });
  await step(ctx, 16);
  assert.ok(!g.rivals.all().some((p) => p.rival.char === 'doris'));
  settings.game.rivalsEnabled = false;
  await step(ctx, 16);
  assert.equal(g.rivals.active().length, 0);
  settings.game.rivalsEnabled = true;
});

// ------------------------------------------------------------ Sprachmodell (Lagebild, Kommentare, Politik)
const http = await import('node:http');
const { LlmAnalyzer } = await import('./newsanalysis.js');
const { validateView, cleanSay } = await import('./rivalmind.js');

async function fakeLlm(answer) {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const j = JSON.parse(body);
      const prompt = j.messages.map((m) => m.content).join('\n');
      seen.push(prompt);
      const content = JSON.stringify(answer(prompt));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
  });
  await new Promise((r) => srv.listen(0, r));
  return { srv, seen, llm: new LlmAnalyzer({ url: `http://127.0.0.1:${srv.address().port}/v1`, model: 'm' }) };
}
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5)); };

test('Rivalen-Sprachmodell: Antworten werden streng geprüft', () => {
  const v = validateView({ mood: 3, risk: -1, sectors: { energy: 0.8, constructor: 1, tech: 'x', banks: 0.05 }, assets: { GOLD: -0.7, BTC: 1 }, note: '<b>Öl</b> wird knapp https://x.y' });
  assert.deepEqual(v.sectors, { energy: 0.8 });
  assert.deepEqual(v.assets, { GOLD: -0.7 });
  assert.equal(v.mood, 1); assert.equal(v.risk, 0);
  assert.equal(v.note, 'Öl wird knapp');
  assert.equal(validateView({ note: 'nur Text' }), null);
  assert.equal(cleanSay('„ok“'), null);
  assert.ok(cleanSay('x'.repeat(500)).length <= 220);
});

test('Rivalen-Sprachmodell: Lagebild steuert den Handel, Kommentare und Abstimmungen mit Begründung', async () => {
  const { srv, seen, llm } = await fakeLlm((prompt) => {
    if (prompt.includes('Schätze die Lage')) return { mood: 0.4, risk: 0.8, sectors: { energy: 0.9, tech: -0.8 }, assets: { GOLD: 0.7 }, note: 'Energie ist jetzt Pflicht, Tech meide ich.' };
    if (prompt.includes('Wie stimmst du ab')) return { yes: false, reason: 'Diese Vorlage kostet zu viel und hilft niemandem.' };
    return { text: 'Starker Zug, Respekt!' };
  });
  try {
    const ctx = setup();
    const { g } = ctx;
    const a = await player(g, 'Anna');
    settings.game.rivalsLlmPerHour = 500;
    await step(ctx, 2);
    g.rivals.mind.setLlm(llm);
    assert.ok(g.rivals.mind.on);
    const max = g.rivals.active().find((p) => p.rival.char === 'max');
    // Stufe 2: Lagebild
    const v = await g.rivals.mind.requestView(max);
    assert.equal(v.sectors.energy, 0.9);
    assert.ok(seen.at(-1).includes('Leitindex') && seen.at(-1).includes('Gesetzgebung'), 'öffentliches Lagebild im Prompt');
    assert.ok(!/fair|innerer Wert|fundamental value/i.test(seen.at(-1).replace('fairen', '')), 'kein innerer Wert im Prompt');
    assert.equal(g.rivals.mind.bias(max, g.stocks.get('GOLD')), 0.7);
    assert.equal(g.rivals.info(max).view.note, 'Energie ist jetzt Pflicht, Tech meide ich.');
    // Überzeugungs-Trades folgen dem Lagebild: Energie long, keine Tech-Longs (Bestand von vorher und Zuteilungen aus Börsengängen zählen nicht)
    for (const p of g.rivals.active()) if (!g.rivals.mind.view(p)) await g.rivals.mind.requestView(p);
    const held = new Map(g.rivals.active().map((p) => [p.id, Object.fromEntries(Object.entries(p.positions).map(([sym, x]) => [sym, x.qty]))]));
    await step(ctx, 1500);
    for (const p of g.rivals.active()) {
      if (!g.rivals.mind.view(p)) continue;
      for (const [sym, pos] of Object.entries(p.positions)) {
        const s = g.stocks.get(sym);
        const had = Math.max(0, held.get(p.id)?.[sym] ?? 0);
        if (s.sector === 'tech' && !s.ipo && pos.qty > had && p.rival.mem.entry?.[sym]) assert.ok(false, `${p.name} kauft Tech gegen das eigene Lagebild`);
      }
    }
    assert.ok(g.rivals.active().some((p) => Object.entries(p.positions).some(([sym, x]) => x.qty > 0 && g.stocks.get(sym).sector === 'energy')), 'jemand hält Energie');
    // Stufe 3: Abstimmung über das Sprachmodell, Begründung als Debattenbeitrag
    let cur = g.pol.cur;
    for (let i = 0; i < 3000 && !cur; i++) { await step(ctx, 10); cur = g.pol.cur; }
    assert.ok(cur, 'eine Abstimmung läuft');
    await step(ctx, 400);
    await settle();
    const rivalVotes = Object.entries(g.pol.cur?.id === cur.id ? cur.votes : cur.votes).filter(([pid]) => g.rivals.isRival(pid));
    assert.ok(rivalVotes.length >= 1, 'Rivalen haben abgestimmt');
    assert.ok(rivalVotes.every(([, v2]) => v2.yes === false), 'Entscheidung kommt vom Sprachmodell');
    assert.ok(g.store.recentComments(50).some((c) => c.target.startsWith('bill:') && c.text.includes('kostet zu viel')), 'Begründung in der Debatte');
    // Stufe 1: Kommentare kommen vom Sprachmodell
    assert.ok(g.rivals.mind.stats.ok >= 3);
    assert.ok(g.rivals.mind.status().log.length >= 2);
    // Budget wird eingehalten
    settings.game.rivalsLlmPerHour = 0;
    const before = seen.length;
    await g.rivals.mind.requestView(max);
    assert.equal(seen.length, before, 'kein Aufruf ohne Budget');
    // Abschalten: Lagebild wird ignoriert
    settings.game.rivalsLlm = false;
    assert.equal(g.rivals.mind.view(max), null);
    void a;
  } finally {
    settings.game.rivalsLlm = true; settings.game.rivalsLlmPerHour = 60;
    srv.close();
  }
});

test('Rivalen nach dem Battle: „<Name> schreibt dir“, Zitat plus Ausgang in Du-Form und deutschem Zahlenformat, Revanche', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Anna');
  await step(ctx, 2);
  const r = g.rivals.active()[0];
  g.cfg.rivalsChat = true;
  g.cfg.rivalsLlm = false;   // ohne Sprachmodell: Spruch aus der Vorlage
  g.rivals.onBattleEnd({ id: 'bt1', a: r.id, b: a.id, aName: r.name, bName: 'Anna', aReturn: -0.9, bReturn: -1.66, winner: r.name, modeName: 'Arena', durationMin: 5 });
  const n = a.inbox.find((i) => i.kind === 'battle');
  assert.equal(n.title, `${r.name} schreibt dir`);
  assert.ok(n.text.startsWith('„'), n.text);
  assert.ok(n.text.endsWith(`“ ${r.name} lag mit −0,90\u00a0% vor dir (du: −1,66\u00a0%).`), n.text);
  assert.equal(n.action.rematch, 'bt1');
});

test('Rivalen fordern nur Spieler heraus, für die Battles schon frei sind', async () => {
  const ctx = setup();
  const { g } = ctx;
  const neu = await player(g, 'Neuling');          // gestuft: Battles noch gesperrt
  const alt = await player(g, 'Altspieler');
  alt.unl = { legacy: true, all: true, at: Date.now() };   // Bestandsspieler: alles frei
  assert.ok(g.unl.lockOf(neu, 'battles'), 'Neuling: Battles gesperrt');
  assert.equal(g.unl.lockOf(alt, 'battles'), null);
  await step(ctx, 2);
  g.isOnline = () => true;
  const old = Math.random;
  Math.random = () => 0.01;
  try { await step(ctx, 70); } finally { Math.random = old; }
  const to = [...g.bat.invites.values()].filter((i) => g.rivals.isRival(i.from)).map((i) => i.to);
  assert.ok(to.includes(alt.id) || g.bat.active(alt.id), 'Altspieler wird herausgefordert');
  assert.ok(!to.includes(neu.id) && !g.bat.active(neu.id), 'Neuling nicht');
});

test('Rivalen ohne Sprachmodell: Offline-Lagebild aus echten Daten, Abstimmungsbegründung im Ton der Figur', async () => {
  const ctx = setup();
  const { g } = ctx;
  await player(g, 'Anna');
  await step(ctx, 3);
  assert.equal(g.rivals.mind.on, false);
  const notes = new Set();
  for (const p of g.rivals.active()) {
    const v = g.rivals.info(p).view;
    assert.ok(v && typeof v.note === 'string' && v.note.length >= 20, `${p.name}: kein Lagebild`);
    assert.equal(g.rivals.mind.lagebild(p).by, 'vorlage');
    notes.add(v.note);
    const d = g.rivals.mind.lageDaten(p);
    assert.ok(Number.isFinite(d.idx.wert) && d.char === p.rival.char);
  }
  assert.ok(notes.size >= Math.min(4, g.rivals.active().length), 'jede Figur mit eigenem Text');
  const p = g.rivals.active()[0];
  const bill = { title: 'Gesetz zur Probe', axis: 'markt', effects: { energy: 0.03, tech: -0.02 }, cost: 0.3, legal: 0.4 };
  for (const yes of [true, false]) {
    const r = g.rivals.mind.voteReason(p, { id: `t${yes}`, bill, p: 0.6 }, yes, { energy: 5000 });
    assert.ok(r.includes('„Gesetz zur Probe“'), r);
    assert.ok(yes ? !/Nein zu|gegen „/i.test(r) : !/Ja zu|für „/i.test(r), r);
  }
});

test('Rivalen-Sprachmodell: gleiches Lagebild wird wiederverwendet, Kommentare gedrosselt, Zahlen mit Komma', async () => {
  const { sayIssue, okSay } = await import('./rivalmind.js');
  // Notizen mit englischem Dezimalpunkt (aus dem Prompt abgeschrieben) waren die Prüffehler der Statistik: jetzt Ablehnung
  assert.match(String(sayIssue('Leitzins bei 2.65 % – ich bleibe vorsichtig.')), /Dezimal|Punkt|Komma|2\.65/i);
  assert.equal(sayIssue('Leitzins bei 2,65 % – ich bleibe vorsichtig.'), null);
  assert.equal(okSay('Leitzins bei 2.65 % – ich bleibe vorsichtig.'), null);
  const { srv, seen, llm } = await fakeLlm((prompt) => (prompt.includes('Schätze die Lage')
    ? { mood: 0.2, risk: 0.5, sectors: { energy: 0.5 }, note: 'Energie bleibt mein Thema, der Rest wartet.' } : { text: 'Starker Zug, Respekt!' }));
  try {
    const ctx = setup();
    const { g } = ctx;
    await player(g, 'Anna');
    settings.game.rivalsLlmPerHour = 500;
    settings.game.rivalsLlm = true;   // ein früherer Test schaltet es über g.cfg ab
    await step(ctx, 2);
    g.rivals.mind.setLlm(llm);
    const max = g.rivals.active().find((p) => p.rival.char === 'max');
    const n0 = seen.length;
    await g.rivals.mind.requestView(max);
    assert.equal(seen.length, n0 + 1);
    const prompt = seen.at(-1);
    const konj = prompt.split('\n').find((l) => l.startsWith('Konjunktur'));
    assert.ok(konj && !/\d\.\d/.test(konj) && /\d,\d/.test(konj), `Zahlen im Prompt mit Komma: ${konj}`);
    // nichts Neues: kein zweiter Aufruf, das Lagebild bleibt frisch
    const v2 = await g.rivals.mind.requestView(max);
    assert.equal(seen.length, n0 + 1, 'kein Aufruf bei gleicher Lage');
    assert.equal(v2.note, 'Energie bleibt mein Thema, der Rest wartet.');
    assert.equal(g.rivals.mind.stats.reused, 1);
    // neue Meldung: neues Lagebild
    g.addNews({ id: 'neu-1', title: 'Hafenstreik in Laugenhafen', source: 'Test', real: false, sentiment: -0.5, sectors: ['energy'], ts: Date.now() }, false);
    await g.rivals.mind.requestView(max);
    assert.equal(seen.length, n0 + 2, 'neue Lage, neuer Aufruf');
    // Wiederverwenden abschaltbar
    settings.game.rivalsLlmViewReuse = 0;
    await g.rivals.mind.requestView(max);
    assert.equal(seen.length, n0 + 3);
    // Kommentare: höchstens einer je Rivale im Abstand rivalsLlmCommentMin, sonst die Vorlage
    const posted = [];
    const k0 = seen.length;
    await g.rivals.mind.say(max, 'Test-Situation eins', (t) => posted.push(t), 'Vorlage eins');
    await g.rivals.mind.say(max, 'Test-Situation zwei', (t) => posted.push(t), 'Vorlage zwei');
    await settle();
    assert.equal(seen.length - k0, 1, 'zweiter Kommentar ohne Aufruf');
    assert.ok(posted.includes('Vorlage zwei'), JSON.stringify(posted));
    assert.equal(g.rivals.mind.stats.gedrosselt, 1);
  } finally {
    settings.game.rivalsLlmPerHour = 60; settings.game.rivalsLlmViewReuse = 4;
    srv.close();
  }
});
