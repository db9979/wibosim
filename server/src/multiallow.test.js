// Anschluss-Freigabe (multiacct.js): Meldung neuer Paare an die Spielleitung, Antrag durch Spieler (nur mit beiden),
// echte Freigabe (hebt die Sperren wegen gleichen Anschlusses in allen Aufrufern von game.sharedIp auf), Wegfall bei
// Werte-Verschiebung, Gruppen-Freigabe eines ganzen Anschlusses, Datenschutz (kein Name im Spieler-API, keine Hashes im
// Diagnose-Export).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-ipfrei-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { MultiGuard, pairKey } = await import('./multiacct.js');
const { Regulator } = await import('./regulator.js');
const { whyNot } = await import('./firmactivist.js');
const { XP_INVITER } = await import('./invites.js');
const { buildDiagnose } = await import('./diagnose.js');
await import('./diagsections.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false, rivalsEnabled: false, invitesEnabled: true, inviteOnly: false, registrationOpen: true, guardMulti: true });
settings.news.enabled = false;

const MIN = 60_000, DAY = 86_400_000;

// ---------------------------------------------------------------- reine MultiGuard-Tests
function unit({ cfg: over = {}, players: extra = [] } = {}) {
  const meta = new Map();
  const audits = [], admin = [], player = [];
  const store = { metaGet: (k) => meta.get(k) ?? null, metaPut: (k, v) => meta.set(k, JSON.parse(JSON.stringify(v))), audit: (...a) => audits.push(a) };
  const players = new Map([['p:a', { id: 'p:a', name: 'Anna' }], ['p:b', { id: 'p:b', name: 'Bernd' }], ['p:c', { id: 'p:c', name: 'Clara' }], ...extra.map((p) => [p.id, p])]);
  const cfg = { guardMulti: true, guardMinScore: 30, guardKeepDays: 30, guardLoginGapMin: 3, guardMultiNotify: true, guardIpRequests: true, guardGroupMin: 5, ...over };
  let now = Date.UTC(2026, 11, 1, 10);
  const g = new MultiGuard({
    store, cfg: () => cfg, players: () => players, now: () => now,
    notifyAdmins: (title, text) => admin.push({ title, text }), notifyPlayer: (pid, n) => player.push({ pid, ...n }),
    season: () => ({ n: 3, endsAt: now + 10 * DAY }),
  });
  return { g, meta, audits, admin, player, players, cfg, tick: (ms) => { now += ms; }, at: () => now };
}

test('Meldung: neues Paar am gleichen Anschluss einmal an die Spielleitung, mit Namen, seit wann und weiteren Signalen', () => {
  const u = unit();
  const { g, admin } = u;
  g.noteIp({ id: 'p:a' }, '203.0.113.7');
  g.noteDevice({ id: 'p:a' }, 'abcdef0123456789');
  u.tick(5 * MIN);
  g.noteIp({ id: 'p:b' }, '203.0.113.7');
  g.noteDevice({ id: 'p:b' }, 'abcdef0123456789');
  const r = g.check({ force: true });
  assert.deepEqual(r.neu, [pairKey('p:a', 'p:b')]);
  assert.equal(admin.length, 1);
  assert.match(admin[0].title, /Anna und Bernd/);
  assert.match(admin[0].text, /seit \d\d\.\d\d\.2026/);
  assert.match(admin[0].text, /Gleiche Geräte-Kennung/);
  // entprellt: ohne force höchstens alle 10 Minuten; und je Paar nur einmal
  assert.equal(g.check(), null);
  u.tick(11 * MIN);
  g.noteIp({ id: 'p:a' }, '203.0.113.7');
  g.check();
  assert.equal(admin.length, 1, 'kein zweites Mal');
  // zurückgesetzt (Markierung entfernt) → darf wieder gemeldet werden
  g.mark(pairKey('p:a', 'p:b'), 'gesehen', 'Chefin');
  g.mark(pairKey('p:a', 'p:b'), null, 'Chefin');
  g.check({ force: true });
  assert.equal(admin.length, 2);
  // abschaltbar
  const v = unit({ cfg: { guardMultiNotify: false } });
  v.g.noteIp({ id: 'p:a' }, '198.51.100.9');
  v.g.noteIp({ id: 'p:c' }, '198.51.100.9');
  v.g.check({ force: true });
  assert.equal(v.admin.length, 0);
  // freigegebene Paare werden nicht gemeldet
  const w = unit();
  w.g.noteIp({ id: 'p:a' }, '198.51.100.9');
  w.g.noteIp({ id: 'p:c' }, '198.51.100.9');
  w.g.allow(pairKey('p:a', 'p:c'), '30d', 'Chefin');
  w.admin.length = 0;
  w.g.check({ force: true });
  assert.equal(w.admin.length, 0);
});

test('Antrag: Hinweis ohne Namen; erst wenn beide beantragt haben, liegt das Paar der Spielleitung vor; zurückziehen', () => {
  const u = unit();
  const { g, admin } = u;
  const A = u.players.get('p:a'), B = u.players.get('p:b'), C = u.players.get('p:c');
  g.noteIp(A, '203.0.113.7');
  g.noteIp(B, '203.0.113.7');
  g.noteIp(C, '198.51.100.1');
  assert.deepEqual(g.playerStatus(C), { on: true, shared: false });
  const s = g.playerStatus(A);
  assert.equal(s.shared, true);
  assert.equal(s.state, 'offen');
  const raw = JSON.stringify(s);
  assert.ok(!raw.includes('Bernd') && !raw.includes('p:b'), 'nie der Name oder die Kennung des anderen');
  assert.ok(!/"(n|count|anzahl|others)"/.test(raw), 'keine Anzahl');
  assert.ok(!raw.includes(g.hash('ip', '203.0.113.7')), 'kein Hash');
  assert.throws(() => g.request(A, { reason: 'quatsch' }), /Grund/);
  assert.throws(() => g.request(A, { reason: 'sonst', text: '' }), /Sonstiges/);
  assert.throws(() => g.request(A, { reason: 'familie', text: 'du idiot' }), /Beleidigungen/);
  assert.throws(() => g.request(C, { reason: 'familie' }), /kein anderes Konto/);
  const r1 = g.request(A, { reason: 'familie', text: 'Geschwister, Mail an a@b.de' });
  assert.equal(r1.state, 'wartet');
  assert.match(r1.request.text, /\[E-Mail entfernt\]/);
  assert.equal(admin.length, 0, 'nur einer hat beantragt');
  assert.equal(g.view().requests, 0);
  const r2 = g.request(B, { reason: 'familie' });
  assert.equal(r2.state, 'liegtvor');
  assert.equal(g.playerStatus(A).state, 'liegtvor');
  assert.equal(admin.length, 1);
  assert.match(admin[0].title, /Antrag auf Freigabe: Bernd und Anna/);
  const v = g.view();
  assert.equal(v.requests, 1);
  const p = v.pairs.find((x) => x.key === pairKey('p:a', 'p:b'));
  assert.ok(p.request, 'Antrag in der Admin-Ansicht, obwohl unter dem Mindest-Punktwert');
  assert.deepEqual(p.request.reasons.map((x) => x.name).sort(), ['Anna', 'Bernd']);
  // zurückziehen: Paar liegt nicht mehr vor, erneuter Antrag meldet sich wieder
  assert.equal(g.withdraw(B).state, 'offen');
  assert.equal(g.view().requests, 0);
  assert.equal(g.playerStatus(A).state, 'wartet');
  g.request(B, { reason: 'wg' });
  assert.equal(admin.length, 2);
  assert.ok(u.audits.some((x) => x[1] === 'multiRequest'));
  assert.ok(u.audits.some((x) => x[1] === 'multiRequestWithdraw'));
  // abgeschaltet: kein Hinweis
  u.cfg.guardIpRequests = false;
  assert.deepEqual(g.playerStatus(A), { on: false, shared: false });
  assert.throws(() => g.request(A, { reason: 'familie' }), /abgeschaltet/);
});

test('Freigabe und Ablehnung durch die Spielleitung: Frist, Audit, neutrale Nachricht an die Spieler', () => {
  const u = unit();
  const { g, player, audits } = u;
  const A = u.players.get('p:a'), B = u.players.get('p:b');
  g.noteIp(A, '203.0.113.7');
  g.noteIp(B, '203.0.113.7');
  const key = pairKey('p:a', 'p:b');
  assert.equal(g.ipCleared('p:a', 'p:b'), false);
  g.request(A, { reason: 'familie' });
  g.request(B, { reason: 'familie' });
  assert.throws(() => g.reject(key, '', 'Chefin'), /begründen/);
  g.reject(key, 'Gleiche Geräte, klar ein Zweitkonto', 'Chefin');
  assert.equal(g.ipCleared('p:a', 'p:b'), false);
  assert.equal(player.length, 2);
  assert.ok(player.every((n) => n.kind === 'admin' && !n.text.includes('Zweitkonto') && !n.text.includes('Anna') && !n.text.includes('Bernd')), 'neutral, ohne Begründung und Namen');
  assert.ok(g.playerStatus(A).rejectedAt);
  assert.equal(g.playerStatus(A).request, null, 'Antrag nach Ablehnung weg');
  assert.ok(audits.some((x) => x[1] === 'multiReject' && x[2].why.includes('Zweitkonto')));
  // Freigabe 30 Tage
  assert.throws(() => g.allow(key, 'ewig', 'Chefin'), /Frist/);
  g.allow(key, '30d', 'Chefin');
  assert.equal(g.ipCleared('p:a', 'p:b'), true);
  assert.equal(g.playerStatus(B).state, 'frei');
  assert.ok(g.playerStatus(B).until > u.at());
  assert.ok(audits.some((x) => x[1] === 'multiAllow' && x[2].frist === '30 Tage'));
  assert.equal(g.view().pairs.find((x) => x.key === key).allow.via, 'paar');
  // bis Saisonende: Frist aus der Saison
  g.allow(key, 'saison', 'Chefin');
  assert.equal(g.state.allows[key].until, u.at() + 10 * DAY);
  // Frist läuft ab
  u.tick(11 * DAY);
  g.noteIp(A, '203.0.113.7'); g.noteIp(B, '203.0.113.7');
  assert.equal(g.ipCleared('p:a', 'p:b'), false);
  assert.equal(g.check({ force: true }).abgelaufen, 1);
  // unbefristet, aufheben
  g.allow(key, 'immer', 'Chefin');
  u.tick(400 * DAY);
  g.noteIp(A, '203.0.113.7'); g.noteIp(B, '203.0.113.7');
  assert.equal(g.ipCleared('p:a', 'p:b'), true);
  g.unallow(key, 'Chefin');
  assert.equal(g.ipCleared('p:a', 'p:b'), false);
});

test('Betrugsschutz: Werte-Verschiebung beendet die Freigabe, das Paar ist wieder offen, die Spielleitung erfährt es', () => {
  const u = unit();
  const { g, admin } = u;
  g.noteIp({ id: 'p:a' }, '203.0.113.7');
  g.noteIp({ id: 'p:b' }, '203.0.113.7');
  const key = pairKey('p:a', 'p:b');
  g.mark(key, 'okay', 'Chefin');
  g.allow(key, 'immer', 'Chefin');
  assert.deepEqual(g.check({ force: true }).verloren, []);
  // kleine Geschäfte zu Marktpreisen: kein Signal, Freigabe bleibt
  g.noteTrade({ buyerOwner: 'p:a', sellerOwner: 'p:b', price: 10, qty: 5, mid: 10 });
  assert.deepEqual(g.check({ force: true }).verloren, []);
  // Werte-Verschiebung: b kauft weit unter Mittelkurs von a
  for (let i = 0; i < 3; i++) g.noteTrade({ buyerOwner: 'p:b', sellerOwner: 'p:a', price: 50, qty: 100, mid: 100 });
  const r = g.check({ force: true });
  assert.equal(r.verloren.length, 1);
  assert.match(r.verloren[0].why, /Werte-Verschiebung/);
  assert.equal(g.ipCleared('p:a', 'p:b'), false);
  assert.equal(g.state.marks[key], undefined, 'wieder offen');
  assert.ok(admin.some((m) => /Freigabe aufgehoben: Anna und Bernd/.test(m.title)));
  assert.ok(u.audits.some((x) => x[1] === 'multiAllowLost'));
  // Punktwert +20 durch gekoppelte Anmeldungen genügt ebenfalls
  const v = unit();
  v.g.noteIp({ id: 'p:a' }, '198.51.100.2'); v.g.noteIp({ id: 'p:c' }, '198.51.100.2');
  v.g.allow(pairKey('p:a', 'p:c'), 'immer', 'Chefin');
  for (let d = 0; d < 8; d++) { v.tick(2 * 3_600_000); v.g.noteIp({ id: 'p:a' }, `10.0.${d}.1`); v.tick(MIN); v.g.noteIp({ id: 'p:c' }, `10.1.${d}.1`); }
  assert.equal(v.g.check({ force: true }).verloren.length, 1);
});

test('Gruppe: viele Konten an einem Anschluss als Gruppe, Freigabe mit Bezeichnung für alle, Wegfall je Paar', () => {
  const extra = ['d', 'e', 'f', 'h'].map((x) => ({ id: `p:${x}`, name: `Schueler ${x.toUpperCase()}` }));
  const u = unit({ players: extra });
  const { g, admin, player } = u;
  const ids = ['p:a', 'p:b', 'p:c', 'p:d', 'p:e', 'p:f', 'p:h'];
  for (const id of ids) { g.noteIp({ id }, '192.0.2.50'); u.tick(MIN); }
  const r = g.check({ force: true });
  assert.equal(r.neu.length, 0, 'keine 21 Einzelmeldungen');
  assert.equal(r.gruppen.length, 1);
  assert.equal(admin.length, 1);
  assert.match(admin[0].text, /7 Konten an einem Anschluss/);
  let v = g.view();
  assert.equal(v.groups.length, 1);
  assert.equal(v.groups[0].n, 7);
  assert.equal(v.groups[0].folded, 21);
  assert.equal(v.pairs.length, 0, 'Paare nur mit Anschluss-Signal stecken in der Gruppe');
  const h = v.groups[0].id;
  assert.throws(() => g.allowGroup(h, { label: '', until: '30d' }, 'Chefin'), /Bezeichnung/);
  assert.throws(() => g.allowGroup('0000000000000000', { label: 'Schule', until: '30d' }, 'Chefin'), /nicht gefunden/);
  g.allowGroup(h, { label: 'Schule', until: 'saison' }, 'Chefin');
  assert.equal(player.length, 7);
  assert.ok(player.every((n) => n.text.includes('„Schule“')));
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) assert.equal(g.ipCleared(ids[i], ids[j]), true);
  v = g.view();
  assert.equal(v.groups[0].allow.label, 'Schule');
  assert.equal(g.playerStatus(u.players.get('p:d')).state, 'frei');
  assert.ok(u.audits.some((x) => x[1] === 'multiGroupAllow' && x[2].konten === 7));
  // ein weiterer gemeinsamer, nicht freigegebener Anschluss: Gruppe allein genügt nicht
  g.noteIp({ id: 'p:a' }, '198.51.100.77'); g.noteIp({ id: 'p:b' }, '198.51.100.77');
  assert.equal(g.ipCleared('p:a', 'p:b'), false);
  assert.equal(g.ipCleared('p:a', 'p:c'), true);
  // Werte-Verschiebung zwischen zwei Schülern: nur dieses Paar fällt heraus
  for (let i = 0; i < 3; i++) g.noteTrade({ buyerOwner: 'p:d', sellerOwner: 'p:e', price: 50, qty: 100, mid: 100 });
  const c = g.check({ force: true });
  assert.deepEqual(c.verloren.map((x) => x.key), [pairKey('p:d', 'p:e')]);
  assert.equal(g.ipCleared('p:d', 'p:e'), false);
  assert.equal(g.ipCleared('p:d', 'p:f'), true);
  assert.equal(g.view().groups[0].allow.out, 1);
  // aufheben
  g.unallowGroup(h, 'Chefin');
  assert.equal(g.ipCleared('p:d', 'p:f'), false);
  // Daten: nur Hashes, nie die IP
  g.flush();
  assert.ok(!JSON.stringify(u.meta.get('guardMulti')).includes('192.0.2.50'));
});

// ---------------------------------------------------------------- im Spiel: alle Aufrufer von game.sharedIp
function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-ipfrei-g-'));
  const clock = { t: Date.now() };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  const admin = [];
  g.multi = new MultiGuard({ store, cfg: () => settings.game, players: () => g.players, now: () => clock.t, notifyAdmins: (t, x) => admin.push({ t, x }), notifyPlayer: (pid, n) => g.notify(pid, n), season: () => g.season });
  return { g, clock, store, admin };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const toContinuous = (ctx) => { for (let i = 0; i < 400 && ctx.g.market.phase !== 'continuous'; i++) step(ctx); assert.equal(ctx.g.market.phase, 'continuous'); };
const reg = (g, name, extra = {}, ip = null) => g.register({ name, password: 'geheim123', ...extra }, ip);

test('Freigabe hebt die Sperren wegen gleichen Anschlusses auf: Einladung, Börsenaufsicht, Aktionärsanträge, Firmen', async () => {
  const ctx = setup();
  const { g } = ctx;
  const { player: a } = await reg(g, 'Mutter Wiborg', {}, '10.7.0.1');
  const { player: b } = await reg(g, 'Tochter Wiborg', { invite: g.invites.codeOf(a) }, '10.7.0.1');
  const { player: x } = await reg(g, 'Fremder Wiborg', {}, '10.9.0.1');
  assert.equal(b.inviteSameIp, true);
  assert.equal(g.sharedIp(a.id, b.id), true);
  assert.equal(g.sharedIp(a.id, x.id), false);

  // Börsenaufsicht und Aktionärsantrag vorher: gesperrt
  const pf = { status: 'listed', holders: { [a.id]: 1 }, symbol: 'WIBX' }, s = { symbol: 'WIBX', shares: 1000 };
  const regTrades = (reg2) => { const out = []; for (let i = 0; i < 3; i++) out.push(...reg2.checkTrade({ buyerOwner: a.id, sellerOwner: b.id, price: 10, qty: 1, mid: 10, sameIp: g.sharedIp(a.id, b.id) })); return out; };
  assert.ok(regTrades(new Regulator()).some((f) => f.kind === 'multiaccount'));
  assert.match(whyNot(g.firm, pf, s, b) ?? '', /selben Anschluss/);

  // beide beantragen, Spielleitung gibt frei
  assert.equal(g.multi.playerStatus(b).shared, true);
  g.multi.request(a, { reason: 'familie' });
  g.multi.request(b, { reason: 'familie', text: 'Mutter und Tochter' });
  assert.equal(ctx.admin.length, 1);
  g.multi.allow(pairKey(a.id, b.id), 'saison', 'Spielleitung');
  assert.ok(b.inbox.some((i) => i.title === 'Gemeinsamer Anschluss freigegeben'));

  assert.equal(g.sharedIpRaw(a.id, b.id), true, 'der Anschluss ist weiter derselbe');
  assert.equal(g.sharedIp(a.id, b.id), false, 'aber freigegeben');
  assert.equal(regTrades(new Regulator()).filter((f) => f.kind === 'multiaccount').length, 0, 'Börsenaufsicht meldet keinen Handel vom selben Anschluss');
  assert.doesNotMatch(whyNot(g.firm, pf, s, b) ?? '', /selben Anschluss/, 'Aktionärsantrag nicht mehr wegen des Anschlusses gesperrt');

  // Einladung: erster Handel bringt jetzt XP
  toContinuous(ctx);
  const xpA = a.xp;
  g.placeOrder(b, { symbol: 'RHBK', side: 'buy', type: 'market', qty: 10 });
  assert.equal(b.inviteRewarded, true);
  assert.equal(a.recruits, 1);
  assert.ok(a.xp >= xpA + XP_INVITER);
});

test('Ohne Freigabe bleibt die Einladung gesperrt; Hinweis auf den Antrag in der Nachricht', async () => {
  const ctx = setup();
  const { g } = ctx;
  const { player: a } = await reg(g, 'Vater Borgen', {}, '10.8.0.1');
  const { player: b } = await reg(g, 'Sohn Borgen', { invite: g.invites.codeOf(a) }, '10.8.0.1');
  toContinuous(ctx);
  g.placeOrder(b, { symbol: 'RHBK', side: 'buy', type: 'market', qty: 10 });
  assert.equal(b.inviteRewarded, 'gesperrt');
  assert.ok(a.inbox.some((i) => /Freigabe des Anschlusses beantragen|Freigabe des Anschlusses/.test(i.text)));
});

test('Spieler-API und Diagnose-Export: kein Name des anderen, keine Hashes', async () => {
  const ctx = setup();
  const { g } = ctx;
  const { player: a } = await reg(g, 'Lena Hausmann', {}, '10.6.0.1');
  const { player: b } = await reg(g, 'Paul Hausmann', {}, '10.6.0.1');
  const { createActions } = await import('./server/actions.js');
  const { ACTIONS } = createActions({ game: g, guard: { action() {}, clientEnv() { return {}; } } });
  const r = ACTIONS.ipShare(a, {});
  assert.equal(r.ipShare.shared, true);
  const r2 = ACTIONS.ipShareRequest(a, { reason: 'familie', text: 'Geschwister' });
  for (const x of [r, r2, ACTIONS.ipShareWithdraw(a, {})]) {
    const raw = JSON.stringify(x);
    assert.ok(!raw.includes('Paul') && !raw.includes(b.id), raw);
    assert.ok(!/[0-9a-f]{16}/.test(raw), 'kein Hash');
  }
  ACTIONS.ipShareRequest(a, { reason: 'familie' });
  ACTIONS.ipShareRequest(b, { reason: 'familie' });
  g.multi.allow(pairKey(a.id, b.id), '30d', 'Spielleitung');
  // Datenexport des Spielers: eigener Antrag ohne Namen/Hashes
  const { exportData } = await import('./privacy.js');
  const ex = exportData(g, b);
  assert.ok('anschlussFreigabe' in ex);
  assert.ok(!JSON.stringify(ex.anschlussFreigabe).includes('Lena'));
  // Diagnose: nur Zählungen
  const hashes = [...new Set(Object.values(g.multi.state.ev).flat().map((e) => e.ip ?? e.dev).filter(Boolean))];
  assert.ok(hashes.length > 0);
  const { data } = buildDiagnose({ g, ctx: { store: ctx.store }, settings });
  const mk = data.missbrauch.mehrfachkonten;
  assert.ok(mk, 'Abschnitt vorhanden');
  assert.equal(mk.freigabe.paareFreigegeben, 1);
  assert.equal(mk.gespeichert.allows, 1);
  const raw = JSON.stringify(data);
  for (const h of hashes) assert.ok(!raw.includes(h), `Hash ${h} im Export`);
  assert.ok(!raw.includes('Lena') && !raw.includes('Paul'));
});
