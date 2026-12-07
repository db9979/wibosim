// Spielersuche und Vorschläge (playersearch.js): Suche, Vorschläge je Zweck, Ausschlüsse (Blockieren, Sperre, Rivalen),
// keine privaten Felder, Drosselung; dazu die Route GET /api/players/search am echten Server.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { freePort } from '../test/freeport.js';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-psearch-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { PlayerSearch, seenBucket, LIMIT, THROTTLE } = await import('./playersearch.js');
settings.news.enabled = false;

const FIELDS = ['name', 'level', 'tier', 'online', 'seen', 'clan', 'av', 'rival', 'reason', 'ok', 'note'].sort();

async function setup() {
  const online = new Set();
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-ps-')));
  const g = new Game({ store, isOnline: (id) => online.has(id) });
  const mk = async (name) => { const { player } = await g.register({ name, password: 'geheim123', email: `${name.toLowerCase()}@example.org` }); player.lastSeen = Date.now(); return player; };
  return { g, online, mk, ps: new PlayerSearch(g) };
}
const names = (r) => r.players.map((x) => x.name);

test('Suche: Präfix vor Teilwort vor Teilstring, Groß/Klein egal, Mindestlänge, höchstens 8 Treffer, nur öffentliche Felder', async () => {
  const { g, mk, ps, online } = await setup();
  const me = await mk('Anna');
  const [, , bullen] = await Promise.all([mk('Bernd'), mk('Bernadette'), mk('Bullen_Bert')]);
  await mk('Robert');
  online.add(bullen.id);
  const r = ps.search(me, { q: 'BER', for: 'profile' });
  assert.equal(r.mode, 'search');
  // Präfix (Bernd, Bernadette) vor Wortanfang („Bert“ in Bullen_Bert) vor Teilstring (Robert)
  assert.deepEqual(names(r).slice(0, 2).sort(), ['Bernadette', 'Bernd']);
  assert.deepEqual(names(r).slice(2), ['Bullen_Bert', 'Robert']);
  assert.equal(r.players.find((x) => x.name === 'Bullen_Bert').online, true);
  assert.equal(ps.search(me, { q: 'bernd', for: 'profile' }).players[0].name, 'Bernd', 'genauer Treffer zuerst');
  for (const x of r.players) assert.deepEqual(Object.keys(x).sort(), FIELDS, 'nur öffentliche Felder');
  assert.ok(!JSON.stringify(r).includes('@example.org'), 'keine E-Mail');
  assert.ok(!names(ps.search(me, { q: 'an', for: 'profile' })).includes('Anna'), 'nie man selbst');
  assert.throws(() => ps.search(me, { q: 'b', for: 'profile' }), /mindestens 2 Zeichen/);
  assert.throws(() => ps.search(me, { q: 'x'.repeat(25), for: 'profile' }), /zu lang/);
  assert.throws(() => ps.search(me, { q: 'be', for: 'alle' }), /Unbekannter Zweck/);
  for (let i = 0; i < 12; i++) await mk(`Zahl${i}`);
  assert.equal(ps.search(me, { q: 'zahl', for: 'profile' }).players.length, LIMIT);
  assert.ok(g.players.size > LIMIT);
});

test('Ausschlüsse: gesperrt, gelöscht, blockiert (beide Richtungen), Rivalen nur für Battle/Freunde/Profil', async () => {
  const { g, mk, ps } = await setup();
  const me = await mk('Anna');
  const [gesperrt, blockiert, blocktMich, rivale] = await Promise.all([mk('Testa'), mk('Testb'), mk('Testc'), mk('Testd')]);
  await mk('Teste');
  gesperrt.banned = true;
  me.blocks = [blockiert.id];
  blocktMich.blocks = [me.id];
  rivale.rival = true;
  for (const purpose of ['profile', 'battle', 'friend', 'clan', 'dm']) {
    const n = names(ps.search(me, { q: 'test', for: purpose }));
    assert.ok(!n.includes('Testa') && !n.includes('Testb') && !n.includes('Testc'), `${purpose}: ${n}`);
    assert.ok(n.includes('Teste'), purpose);
    assert.equal(n.includes('Testd'), ['profile', 'battle', 'friend'].includes(purpose), `Rivale bei ${purpose}`);
  }
  assert.equal(ps.search(me, { q: 'testd', for: 'battle' }).players[0].rival, true);
  g.players.delete(blocktMich.id);   // gelöschtes Konto verschwindet aus der Spielerliste
  assert.ok(!names(ps.search(me, { q: 'testc', for: 'profile' })).length);
});

test('Vorschläge Clan: aktive Spieler ohne Clan, keine offenen Einladungen, keine Rivalen; Suche markiert Clan-Mitglieder', async () => {
  const { g, mk, ps, online } = await setup();
  const me = await mk('Anna');
  const [frei, imClan, eingeladen, alt, rivale, online1] = await Promise.all(['Frei', 'Imclan', 'Eingeladen', 'Inaktiv', 'Rivale', 'Online'].map(mk));
  g.clubs.create(me, { name: 'Bärenclan', tag: 'BÄR', open: false });
  g.clubs.create(imClan, { name: 'Andere', tag: 'AND' });
  g.clubs.invite(me, 'Eingeladen');
  alt.lastSeen = Date.now() - 60 * 86_400_000;
  rivale.rival = true;
  online.add(online1.id);
  const r = ps.search(me, { for: 'clan' });
  assert.equal(r.mode, 'suggest');
  const n = names(r);
  assert.ok(n.includes('Frei') && n.includes('Online'), n.join());
  for (const x of ['Imclan', 'Eingeladen', 'Inaktiv', 'Rivale']) assert.ok(!n.includes(x), x);
  assert.equal(r.players[0].name, 'Online', 'online zuerst');
  assert.ok(r.players.every((x) => x.ok && x.reason));
  assert.equal(r.players.find((x) => x.name === 'Frei').reason, 'ähnliches Niveau');
  assert.equal(r.players.find((x) => x.name === 'Online').reason, 'online');
  const s = ps.search(me, { q: 'imcl', for: 'clan' }).players[0];
  assert.equal(s.ok, false); assert.equal(s.note, 'schon in einem Clan'); assert.equal(s.clan, 'AND');
  assert.equal(ps.search(me, { q: 'eingel', for: 'clan' }).players[0].note, 'bereits eingeladen');
  void frei; void eingeladen;
});

test('Vorschläge Battle, Nachricht und Freunde: Freunde, Gegner, Clan, letzte Kontakte, Nachrichten-Freigabe', async () => {
  const { g, mk, ps } = await setup();
  const me = await mk('Anna');
  const [freund, gegner, clan, kontakt, zu, fremd] = await Promise.all(['Freund', 'Gegner', 'Clanmit', 'Kontakt', 'Zugeknoepft', 'Fremd'].map(mk));
  g.social.follow(me, 'Freund'); g.social.follow(freund, 'Anna');   // gegenseitig: Freund nimmt Nachrichten von mir an
  g.bat.list.push({ id: 'b1', a: me.id, b: gegner.id, status: 'done' }, { id: 'b2', a: gegner.id, b: me.id, status: 'done' });
  g.clubs.create(me, { name: 'Bärenclan', tag: 'BÄR' });
  g.clubs.join(clan, g.clubs.clubOf(me.id).id);
  kontakt.dmPolicy = 'all';
  g.msgs.send(me, { to: 'Kontakt', text: 'Hallo' });
  zu.dmPolicy = 'none';
  fremd.elo = 3000;

  const bat = ps.search(me, { for: 'battle' });
  assert.equal(bat.players[0].name, 'Freund'); assert.equal(bat.players[0].reason, 'Freund');
  assert.equal(bat.players.find((x) => x.name === 'Gegner').reason, 'früherer Gegner');
  assert.ok(!names(bat).includes('Fremd'), 'Elo weit weg und kein Bezug');

  const dm = ps.search(me, { for: 'dm' });
  assert.ok(['Freund', 'Clanmit', 'Kontakt'].every((n) => names(dm).includes(n)), names(dm).join());
  assert.equal(dm.players.find((x) => x.name === 'Kontakt').reason, 'letzter Kontakt');
  assert.equal(dm.players.find((x) => x.name === 'Clanmit').reason, 'dein Clan');
  // Freund folgt mir nicht und erlaubt nur Freunde: nicht anschreibbar → kein Vorschlag, in der Suche markiert
  assert.ok(!names(dm).includes('Zugeknoepft'));
  const zs = ps.search(me, { q: 'zuge', for: 'dm' }).players[0];
  assert.equal(zs.ok, false); assert.equal(zs.note, 'nimmt keine Nachrichten an');

  const fr = ps.search(me, { for: 'friend' });
  assert.ok(!names(fr).includes('Freund'), 'schon gefolgt');
  assert.equal(fr.players[0].name, 'Gegner'); assert.equal(fr.players[0].reason, 'häufiger Gegner');
  assert.ok(names(fr).includes('Clanmit'));
  assert.equal(ps.search(me, { q: 'freu', for: 'friend' }).players[0].note, 'du folgst bereits');
  assert.equal(ps.search(me, { q: 'freu', for: 'profile' }).players[0].reason, 'Freund');
  void kontakt;
});

test('Drosselung je Spieler und grobe Zeitangabe', async () => {
  const { mk, ps } = await setup();
  const me = await mk('Anna'), other = await mk('Bernd');
  for (let i = 0; i < THROTTLE.perMin; i++) ps.search(me, { q: 'be', for: 'profile' });
  assert.throws(() => ps.search(me, { q: 'be', for: 'profile' }), (e) => e.status === 429 && /Zu viele Suchanfragen/.test(e.message));
  assert.ok(ps.search(other, { q: 'an', for: 'profile' }), 'andere Spieler unberührt');
  assert.equal(ps.stats.throttled, 1);
  const now = Date.now();
  assert.equal(seenBucket(true, 0, now), 'online');
  assert.equal(seenBucket(false, now - 3_600_000, now), 'heute');
  assert.equal(seenBucket(false, now - 3 * 86_400_000, now), 'diese Woche');
  assert.equal(seenBucket(false, now - 90 * 86_400_000, now), 'länger her');
  assert.equal(seenBucket(false, 0, now), null);
});

// ---------------------------------------------------------------- Route am echten Server
let proc;
after(() => proc?.kill());
test('Route: nur angemeldet, Fehler als 400, Grenze als 429, keine privaten Felder', { timeout: 40_000 }, async () => {
  const PORT = await freePort(), BASE = `http://127.0.0.1:${PORT}`;
  const src = path.dirname(fileURLToPath(import.meta.url));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-psr-')), TIME_MODE: 'turbo', NODE_ENV: 'test', UPDATE_CHECK: 'off', BOT_DETECT: 'off' },
    stdio: 'ignore',
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; ; i++) { try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* startet noch */ } if (i > 200) throw new Error('Server startet nicht'); await sleep(100); }
  const call = async (url, { method = 'GET', body, token } = {}) => {
    const r = await fetch(BASE + url, { method, headers: { origin: BASE, 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const ta = (await call('/api/register', { method: 'POST', body: { name: 'Adele', password: 'geheim123', email: 'adele@example.org' } })).body.token;
  await call('/api/register', { method: 'POST', body: { name: 'Adelbert', password: 'geheim123', email: 'adelbert@example.org' } });
  assert.equal((await call('/api/players/search?q=ad')).status, 401);
  const ok = await call('/api/players/search?q=ADEL&for=battle', { token: ta });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body.players.map((x) => x.name), ['Adelbert']);
  assert.deepEqual(Object.keys(ok.body.players[0]).sort(), FIELDS);
  assert.ok(!JSON.stringify(ok.body).includes('example.org'));
  const sug = await call('/api/players/search?for=friend', { token: ta });
  assert.equal(sug.status, 200); assert.equal(sug.body.mode, 'suggest');
  assert.equal((await call('/api/players/search?q=a', { token: ta })).status, 400);
  assert.equal((await call('/api/players/search?q=ad&for=x', { token: ta })).status, 400);
  let last = 0;
  for (let i = 0; i < THROTTLE.perMin + 2; i++) last = (await call('/api/players/search?q=ad', { token: ta })).status;
  assert.equal(last, 429);
});
