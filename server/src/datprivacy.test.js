// Team Daten: Konto löschen (selbst und durch den Admin) mit Invarianten-Prüfung, Anonymisierung der Historien,
// Datenexport vollständig, Datenschutzhinweis und Aufbewahrung der Fehlerberichte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-datp-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { deleteAccount, checkSelfDelete, scrubAfterDelete, exportData, policyHtml, purgeBugs, scrubTree, DELETED_NAME } = await import('./privacy.js');
const { instrument, checkAll } = await import('../test/simkit.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false, rivalsEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-datp-g-')), t0 = Date.UTC(2026, 0, 5, 7, 0)) {
  const clock = { t: t0 };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  return { g, clock, dir, store };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const until = (ctx, pred, max = 600) => { for (let i = 0; i < max && !pred(); i++) step(ctx); assert.ok(pred(), 'Bedingung nicht erreicht'); };
const reg = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;

/** Spielwelt mit allem, was beim Löschen abgewickelt werden muss */
async function world() {
  const ctx = setup();
  const { g } = ctx;
  const admin = await reg(g, 'Admina');
  g.claimAdmin(admin, g.setupCode);
  const v = await reg(g, 'Viktor');      // wird gelöscht
  const w = await reg(g, 'Wilma');
  const L = instrument(g);
  until(ctx, () => g.market.phase === 'continuous');
  const s = g.stocks.get('VOLT');
  // Bestand + offene Order
  g.placeOrder(v, { symbol: 'VOLT', side: 'buy', type: 'market', qty: 20, tif: 'day' });
  step(ctx, 3);
  g.placeOrder(v, { symbol: 'VOLT', side: 'buy', type: 'limit', qty: 7, price: Math.round(s.last * 0.9 * 100) / 100, tif: 'gtc' });
  // Clan mit Fonds (Wilma gründet, Viktor zahlt ein), Partei, Battle
  const club = g.clubs.create(w, { name: 'Datenclan', tag: 'DAT', open: true });
  g.clubs.join(v, club.id);
  g.clubs.openFund(w);
  g.clubs.invest(w, 5000);
  g.clubs.invest(v, 3000);
  g.gov.found(v, { name: 'Liste Freiheit', short: 'LF', pos: 0 });
  g.bat.challenge(v, 'Wilma', g.bat.durations()[0], 'arena');
  g.bat.respond(w, g.bat.mine(w.id).invites[0].id, true);
  assert.ok(g.bat.active(v.id), 'Battle läuft');
  // Inhalte: Kommentar, Nachricht, Folgen
  g.social.postComment(v, 'stock:VOLT', 'Viktor meint: VOLT ist unterbewertet');
  g.msgs.setPolicy(w, 'all');
  g.msgs.send(v, { to: 'Wilma', text: 'Hallo Wilma, hier ist Viktor' });
  g.social.follow(w, 'Viktor');
  g.log('player', 'Viktor hat einen großen Trade gemacht');
  step(ctx, 3);
  g.flush(true);
  checkAll(g, L, 'vor dem Löschen');
  return { ...ctx, admin, v, w, L, club };
}

test('Konto selbst löschen: Prüfungen (Name, Passwort, einziger Admin, abgeschaltet)', async () => {
  const { g, admin, v } = await world();
  await assert.rejects(checkSelfDelete(g, v, { password: 'geheim123', confirm: 'viktor' }), /Spielernamen/);
  await assert.rejects(checkSelfDelete(g, v, { password: 'falsch', confirm: 'Viktor' }), /Passwort falsch/);
  await assert.rejects(checkSelfDelete(g, admin, { password: 'geheim123', confirm: 'Admina' }), /einzige Admin/);
  await checkSelfDelete(g, v, { password: 'geheim123', confirm: 'Viktor' });
  settings.game.datSelfDelete = false;
  try { await assert.rejects(checkSelfDelete(g, v, { password: 'geheim123', confirm: 'Viktor' }), /abgeschaltet/); } finally { settings.game.datSelfDelete = true; }
});

test('Konto löschen: alles abgewickelt, Invarianten halten, Name überall ersetzt, nach Neustart weg', async () => {
  const ctx = await world();
  const { g, v, w, L, store, club } = ctx;
  const pid = v.id;
  const r = deleteAccount(g, v, { by: null });
  assert.equal(r.ok, true);
  checkAll(g, L, 'nach dem Löschen');
  // Spielerliste, Orders, Battle, Clan, Fonds, Partei
  assert.equal(g.players.has(pid), false);
  assert.equal(g.stocks.get('VOLT').book.openOrdersOf(pid).length, 0);
  assert.equal(g.bat.active(w.id), undefined, 'Battle beendet');
  assert.ok(!g.clubs.clubs.get(club.id)?.members.some((m) => m.id === pid), 'aus dem Clan entfernt');
  const fund = g.battleAccounts.get(`f:${club.id}`);
  assert.ok(!fund || !Object.hasOwn(fund.units, pid), 'keine Fondsanteile mehr');
  assert.ok(!g.gov.allParties().some((x) => (x.members ?? []).includes?.(pid)), 'nicht mehr in einer Partei');
  // Historien: Name nirgends mehr im Spielstand, Platzhalter steht in der Ereignisliste
  const meta = JSON.stringify(g.metaSnapshot());
  assert.ok(!meta.includes('Viktor'), 'Name im Spielstand');
  assert.ok(!JSON.stringify(g.events).includes('Viktor'));
  assert.ok(JSON.stringify(g.events).includes(DELETED_NAME));
  assert.ok(!JSON.stringify(w.inbox).includes('Viktor'), 'Posteingang der anderen');
  assert.ok(!JSON.stringify(w.follows).includes(pid));
  // Datenbank: Journal, Nachrichten weg, Kommentar anonymisiert, Audit ohne Namen
  const db = store.db;
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM fills WHERE owner = ?').get(pid).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM dms WHERE sender = ? OR recipient = ?').get(pid, pid).n, 0);
  const c = db.prepare("SELECT name, player FROM comments WHERE target = 'stock:VOLT'").all();
  assert.ok(c.length >= 1 && c.every((x) => x.name === DELETED_NAME && x.player === 'geloescht'));
  const audit = store.auditLog(5).find((x) => x.action === 'delete');
  assert.ok(audit && !audit.detail.includes('Viktor') && JSON.parse(audit.detail).self === true);
  // weiter spielen und neu starten: Konto bleibt weg, Invarianten halten
  step(ctx, 30);
  checkAll(g, L, 'nach weiteren Takten');
  g.flush(true);
  store.close();
  const ctx2 = setup(ctx.dir, ctx.clock.t);
  assert.equal(ctx2.g.byName('Viktor'), null);
  assert.ok(!JSON.stringify(ctx2.g.metaSnapshot()).includes('Viktor'));
  assert.equal(ctx2.store.db.prepare('SELECT COUNT(*) AS n FROM players WHERE id = ?').get(pid).n, 0);
  assert.equal(ctx2.store.db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE player = ?').get(pid).n, 0);
  ctx2.store.close();
});

test('Löschung über die Spielerliste im Admin räumt mit scrubAfterDelete genauso auf', async () => {
  const { g, admin, v, L, store } = await world();
  const before = { pid: v.id, name: v.name };
  g.adminAction(admin, 'delete', { id: v.id });
  scrubAfterDelete(g, before);
  checkAll(g, L, 'Admin-Löschung');
  assert.ok(!JSON.stringify(g.metaSnapshot()).includes('Viktor'));
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM fills WHERE owner = ?').get(before.pid).n, 0);
  assert.throws(() => deleteAccount(g, { id: 'p:gibtsnicht', name: 'X' }), /nicht gefunden/);
});

test('Datenexport enthält Profil, Depot, Orders, Journal, Nachrichten, Kommentare, Einstellungen – ohne Passwort', async () => {
  const { g, v, w } = await world();
  const x = exportData(g, v);
  assert.equal(x.format, 'WiBoSim-Datenexport');
  assert.equal(x.konto.name, 'Viktor');
  assert.equal(x.konto.pw, undefined, 'kein Passwort-Hash');
  assert.ok(x.konto.notify && typeof x.konto.notify === 'object', 'Einstellungen');
  assert.ok(x.depot.positions.VOLT?.qty > 0, 'Depot');
  assert.ok(x.offeneOrders.some((o) => o.symbol === 'VOLT' && o.type === 'limit'), 'offene Order');
  assert.ok(x.journal.length >= 1 && x.journal.every((f) => f.symbol), 'Journal');
  assert.ok(x.nachrichten.some((m) => m.von === 'Viktor' && m.an === 'Wilma' && /Hallo Wilma/.test(m.text)), 'Nachrichten');
  assert.ok(x.kommentare.some((c) => /unterbewertet/.test(c.text)), 'Kommentare');
  assert.ok(Array.isArray(x.battleKonten) && x.battleKonten.length >= 1, 'Battle-Konto');
  for (const k of ['saisonrueckblicke', 'zugangsschluessel', 'analysen', 'coach', 'fehlerberichte']) assert.ok(k in x, k);
  // nur eigene Daten: Wilmas Journal gehört nicht dazu
  assert.ok(!JSON.stringify(x.journal).includes(w.id));
  JSON.parse(JSON.stringify(x));   // serialisierbar
});

test('scrubTree: Name exakt und als Wort in Texten, ID-Schlüssel und ID-Listen; andere Wörter bleiben', () => {
  const pid = 'p:abc123';
  const t = {
    hall: [{ name: 'Ole', ret: 3 }, { name: 'Olena', ret: 2 }],
    events: [{ text: 'Ole kauft VOLT, Olena verkauft' }, { text: 'Kohle steigt' }],
    scores: { [pid]: { pts: 3 }, 'p:other': { pts: 1 } },
    likes: [pid, 'p:other'], symbol: 'Ole',
    m: new Map([[pid, 1], ['x', 'Ole']]),
  };
  scrubTree(t, { name: 'Ole', pid });
  assert.equal(t.hall[0].name, DELETED_NAME);
  assert.equal(t.hall[1].name, 'Olena');
  assert.equal(t.events[0].text, `${DELETED_NAME} kauft VOLT, Olena verkauft`);
  assert.equal(t.events[1].text, 'Kohle steigt');
  assert.deepEqual(Object.keys(t.scores), ['p:other']);
  assert.deepEqual(t.likes, ['p:other']);
  assert.equal(t.symbol, 'Ole', 'Symbol-Felder bleiben');
  assert.equal(t.m.has(pid), false);
  assert.equal(t.m.get('x'), DELETED_NAME);
});

test('Datenschutzhinweis: Platzhalter ohne Betreiber, Angaben und KI-Anbindung ehrlich beschrieben', () => {
  const base = { datStats: true, datStatsKeepDays: 180, datSurveyKeepDays: 730, datBugDays: 90, datSelfDelete: true };
  let h = policyHtml({ game: base, news: { llmEnabled: false }, smtp: {}, upkeep: { auditDays: 365, deletedDays: 30 } });
  assert.match(h, /bitte im Admin-Bereich eintragen/);
  assert.match(h, /kein Sprachmodell/);
  assert.match(h, /180 Tage/);
  assert.match(h, /Konto löschen/);
  h = policyHtml({ game: { ...base, datOperator: 'Max <Muster>, Weg 1', datContact: 'dsgvo@example.org' }, news: { llmEnabled: true, llmUrl: 'https://api.example.com/v1', llmModel: 'm' }, smtp: { host: 'smtp.example.org' }, upkeep: {} });
  assert.ok(h.includes('Max &lt;Muster&gt;<br>Weg 1'), 'Betreiber escaped, Komma als Zeilenumbruch');
  assert.ok(!h.includes('<Muster>'));
  assert.match(h, /api\.example\.com/);
  assert.match(h, /externer Dienst/);
  h = policyHtml({ game: base, news: { llmEnabled: true, llmUrl: 'http://192.168.1.20:11434', llmModel: 'm' }, smtp: {}, upkeep: {} });
  assert.match(h, /eigenen Netz/);
});

test('Fehlerberichte: Aufbewahrung löscht nur alte Berichte', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-bugs-'));
  const now = Date.UTC(2026, 5, 1);
  for (const [id, age] of [['alt', 200], ['neu', 10]]) {
    fs.mkdirSync(path.join(dir, id));
    fs.writeFileSync(path.join(dir, id, 'report.json'), JSON.stringify({ id, ts: now - age * 86_400_000, player: { id: 'p:x', name: 'X' } }));
  }
  assert.equal(purgeBugs(dir, 0, now), 0, '0 = nie');
  assert.equal(purgeBugs(dir, 180, now), 1);
  assert.deepEqual(fs.readdirSync(dir), ['neu']);
});
