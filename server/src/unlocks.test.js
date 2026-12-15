// Stufen (unlocks.js): Funktionen schrittweise freischalten – Tabelle, Sperre am Server (auch über das echte Gateway),
// Migration der Bestandsspieler, Freischaltung bei erfüllter Bedingung mit Hinweis, Opt-out, Admin-Schwellen.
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
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings, publicSettings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { xpForLevel } = await import('./progress.js');
const { UNL_FEATURES, UNL_BY_ID, UNL_FREE, unlKey, unlReq, unlMet, unlLockedText, unlKindFeature, unlStages } = await import('../public/js/unlocks.js');
const { kindCat } = await import('../public/js/notifycore.js');
const { hasIcon } = await import('../public/js/icons.js');
const { CARD_HELP, TERMS } = await import('../public/js/helptext.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;
const DEF = Object.fromEntries(Object.entries(settings.game).filter(([k]) => k.startsWith('unl')));
const reset = () => Object.assign(settings.game, DEF);

async function setup() {
  reset();
  const sent = [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-unl-'));
  const g = new Game({ store: new Store(dir), sendTo: (pid, m) => sent.push({ pid, ...m }) });
  const reg = async (name) => (await g.register({ name: `${name}${Math.floor(Math.random() * 1e6)}`, password: 'geheim123' })).player;
  return { g, sent, reg, dir, p: await reg('Neu') };
}
const kindSym = (g, kind) => [...g.stocks.values()].find((s) => s.kind === kind && !s.delisted)?.symbol;
const stock = (g) => [...g.stocks.values()].find((s) => s.kind === 'stock' && !s.delisted && s.last > 5);
const lim = (s) => Math.round(s.last * 100) / 100;
const throwsLock = (fn, re = /freigeschaltet/) => assert.throws(fn, re);

test('Tabelle: vollständig, Einstellungen im Admin-Schema, Hilfe-Verweise und Icons vorhanden', () => {
  const ids = new Set();
  const glossary = fs.readFileSync(new URL('../public/js/glossary.js', import.meta.url), 'utf8');
  for (const f of UNL_FEATURES) {
    assert.ok(!ids.has(f.id), f.id); ids.add(f.id);
    assert.ok(f.title && f.text.length > 40, f.id);
    assert.ok(hasIcon(f.icon), `Icon ${f.icon}`);
    assert.ok(f.level >= 2, 'von Anfang an Freies steht nicht in der Tabelle');
    if (f.help) assert.ok(CARD_HELP[f.help], `Hilfe ${f.help}`);
    if (f.term) assert.ok(TERMS[f.term] || glossary.includes(`${f.term}:`) || glossary.includes(`'${f.term}':`), `Begriff ${f.term}`);
    for (const w of ['Lvl', 'Trades', 'Days']) assert.ok(unlKey(f.id, w) in settings.game, unlKey(f.id, w));
  }
  for (const id of ['etf', 'battlebot', 'bond', 'commodity', 'advorders', 'short', 'derivs', 'battles', 'clans', 'politics', 'firm', 'takeover']) assert.ok(ids.has(id), id);
  // Stufentabelle 1–10 (Vorgaben): jede Stufe von 2 bis 9 schaltet etwas frei, 1 = von Anfang an, 10 = Abschluss
  const st = Object.fromEntries(unlStages({}).map((x) => [x.level, x.features.sort().join(',')]));
  assert.deepEqual(st, { 1: '', 2: 'battlebot,etf', 3: 'advorders,battles,bond', 4: 'clans,commodity', 5: 'politics', 6: 'short', 7: 'derivs', 8: 'firm', 9: 'takeover', 10: '' });
  // „Von Anfang an frei“ nennt ausdrücklich, was nie gesperrt ist
  const free = UNL_FREE.map((x) => `${x.title} ${x.text}`).join(' ');
  for (const w of ['Limit', 'Stop-Loss', 'Abend', 'Wochenend', 'Börsengänge', 'Steuern', 'Zeitung', 'Termine', 'Aufgaben', 'abstimmen', 'Tippspiel', 'Analysen', 'Saisonziele', 'Karriere', 'Direktnachrichten', 'coach']) assert.match(free, new RegExp(w, 'i'), w);
  const sch = publicSettings().schema.game;
  assert.equal(sch.unlAllOpen.group, 'Freischaltungen');
  assert.equal(sch.unlEtfLvl.type, 'number');
  assert.equal(kindCat('unlock'), 'achievement', 'Hinweis über „Erfolge & Fortschritt“');
  assert.equal(unlKindFeature('stock'), null);
  assert.equal(unlKindFeature('corpbond'), 'bond');
  assert.equal(unlKindFeature('neuart'), null, 'unbekannte Arten bleiben frei');
  // Bedingung: alles erfüllt oder Einstiegsaufgabe
  const req = unlReq(UNL_BY_ID.advorders, {});
  assert.equal(unlMet(req, { level: 1, trades: 0, days: 0 }).ok, false);
  assert.equal(unlMet(req, { level: 1, trades: 0, days: 0, onbDone: { stop: 1 } }).ok, true);
  assert.match(unlLockedText(UNL_BY_ID.etf, unlReq(UNL_BY_ID.etf, {}), { level: 1 }), /ab Stufe 2.*noch 1 Stufe.*Profil/);
});

test('neue Konten starten gestuft; Bestandsspieler (Migration), Rivalen und Schalter „alles frei“ nicht', async () => {
  const { g, p, reg } = await setup();
  assert.ok(p.unl && !p.unl.all && p.unl.got, 'neu: gestuft');
  assert.equal(g.unl.gated(p), true);
  const v = g.profile(p).unl;
  assert.equal(v.on, true);
  assert.equal(v.features.every((f) => !f.open), true, 'Stufe 1: noch nichts frei');
  assert.equal(v.next, 'etf');

  const old = await reg('Alt');
  delete old.unl;   // vor der Funktion angelegt
  assert.equal(g.unl.gated(old), false);
  assert.deepEqual({ legacy: old.unl.legacy, all: old.unl.all }, { legacy: true, all: true }, 'Bestand: alles frei, gemerkt');
  assert.ok(g.profile(old).unl.features.every((f) => f.open));
  const s = g.stocks.get(kindSym(g, 'etf'));
  assert.doesNotThrow(() => g.unl.check(old, 'order', { symbol: s.symbol, side: 'buy', orderType: 'limit', qty: 1, price: lim(s) }));
  assert.equal(g.todo.items(old).some((x) => x.area === 'unlock'), false);

  const r = g.createRival({ name: 'RivaleU', pw: 'x', rival: { char: 'u', active: true } });
  assert.equal(r.unl, undefined);
  assert.equal(g.unl.gated(r), false);

  settings.game.unlAllOpen = true;
  assert.equal(g.unl.gated(p), false, 'Admin: alles sofort frei');
  assert.ok(g.profile(p).unl.features.every((f) => f.open));
  reset();
});

test('Sperre am Server: gesperrte Befehle mit deutscher Meldung, Freies und Rückzug bleiben möglich', async () => {
  const { g, p } = await setup();
  const etf = g.stocks.get(kindSym(g, 'etf'));
  const bond = g.stocks.get(kindSym(g, 'bond'));
  const com = g.stocks.get(kindSym(g, 'commodity'));
  const st = stock(g);
  const ord = (o) => g.unl.check(p, 'order', { side: 'buy', orderType: 'limit', qty: 1, ...o });
  throwsLock(() => ord({ symbol: etf.symbol, price: lim(etf) }), /ETFs \(Indexfonds\): wird ab Stufe 2/);
  throwsLock(() => ord({ symbol: bond.symbol, price: lim(bond) }), /Anleihen/);
  throwsLock(() => ord({ symbol: com.symbol, price: lim(com) }), /Rohstoffe/);
  assert.doesNotThrow(() => ord({ symbol: st.symbol, price: lim(st) }), 'Aktien: Limit');
  assert.doesNotThrow(() => ord({ symbol: st.symbol, orderType: 'market' }), 'Aktien: Market');
  throwsLock(() => ord({ symbol: st.symbol, orderType: 'trailing', side: 'sell', trailPct: 5 }), /Erweiterte Orderarten.*Einstiegsaufgabe/);
  throwsLock(() => ord({ symbol: st.symbol, price: lim(st), bracket: { stopTrigger: 1 } }), /Erweiterte Orderarten/);
  throwsLock(() => ord({ symbol: st.symbol, orderType: 'stop', side: 'sell', trigger: 1, oco: { trigger: 2 } }), /Erweiterte/);
  // Stop-Loss auf eine gehaltene Position ist von Anfang an frei, Verkauf ohne Bestand (Leerverkauf) nicht
  p.positions[st.symbol] = { qty: 5, avgCost: st.last };
  assert.doesNotThrow(() => ord({ symbol: st.symbol, orderType: 'stop', side: 'sell', qty: 5, trigger: lim(st) * 0.9 }));
  throwsLock(() => ord({ symbol: st.symbol, side: 'sell', qty: 6, price: lim(st) }), /Leerverkauf \(Verkauf ohne Bestand\): wird ab Stufe 6/);
  // ein Rest an Bestand aus der Zeit vor der Sperre: Verkaufen bleibt immer möglich
  p.positions[etf.symbol] = { qty: 3, avgCost: etf.last };
  assert.doesNotThrow(() => ord({ symbol: etf.symbol, side: 'sell', qty: 3, price: lim(etf) }));
  // Übernahme: Kauf über die 30-%-Schwelle
  throwsLock(() => ord({ symbol: st.symbol, qty: Math.ceil(st.shares * 0.3), price: lim(st) }), /Übernahme/);
  throwsLock(() => g.unl.check(p, 'squeezeOut', { symbol: st.symbol }), /Übernahmen/);
  // Hebelprodukte: kaufen gesperrt, verkaufen frei
  throwsLock(() => g.unl.check(p, 'derivOrder', { id: 'x', side: 'buy', qty: 1 }), /Optionsscheine und Turbos/);
  assert.doesNotThrow(() => g.unl.check(p, 'derivOrder', { id: 'x', side: 'sell', qty: 1 }));
  // Battles, Clans, Politik
  for (const a of ['challenge', 'rematch', 'tourJoin']) throwsLock(() => g.unl.check(p, a, {}), /Battles und Turniere: wird ab Stufe 3/);
  throwsLock(() => g.unl.check(p, 'queue', {}), /Battles gegen Spieler \(Warteschlange\): wird ab Stufe 3/);
  throwsLock(() => g.unl.check(p, 'queue', { bot: true }), /Schnell-Battle: wird ab Stufe 2/);
  throwsLock(() => g.unl.check(p, 'firmFound', {}), /Eigene Firma: wird ab Stufe 8/);
  throwsLock(() => g.unl.check(p, 'respond', { accept: true }));
  assert.doesNotThrow(() => g.unl.check(p, 'respond', { accept: false }), 'ablehnen geht immer');
  for (const a of ['clanCreate', 'clanJoin', 'fundOpen', 'fundInvest']) throwsLock(() => g.unl.check(p, a, {}), /Clans: wird ab Stufe 4/);
  for (const a of ['clanLeave', 'fundRedeem', 'clanDecline']) assert.doesNotThrow(() => g.unl.check(p, a, {}), a);
  for (const a of ['partyFound', 'partyJoin', 'propose', 'cosign', 'lobby']) throwsLock(() => g.unl.check(p, a, {}), /Politik/);
  for (const a of ['vote', 'electionVote', 'agmVote', 'predictTip', 'paper', 'todo', 'quests', 'cancel', 'tender', 'ipoSubscribe']) assert.doesNotThrow(() => g.unl.check(p, a, {}), a);
  // KI-Agenten (MCP, Handelsschlüssel): folgen den Stufen ihres Spielers – außer der Admin schaltet es ab
  assert.equal(settings.game.unlAgents, true, 'Vorgabe: Sperren gelten auch für Agenten');
  throwsLock(() => g.unl.check(p, 'order', { symbol: etf.symbol, side: 'buy', orderType: 'limit', qty: 1, price: lim(etf) }, { via: 'mcp' }));
  throwsLock(() => g.unl.check(p, 'order', { symbol: etf.symbol, side: 'buy', orderType: 'limit', qty: 1, price: lim(etf) }, { via: 'rest' }));
  settings.game.unlAgents = false;
  assert.doesNotThrow(() => g.unl.check(p, 'order', { symbol: etf.symbol, side: 'buy', orderType: 'limit', qty: 1, price: lim(etf) }, { via: 'mcp' }));
  reset();
});

test('Herausforderung an einen Spieler, der noch keine Battles spielen darf, wird erklärt', async () => {
  const { g, p, reg } = await setup();
  const pro = await reg('Profi');
  g.unl.optOut(pro, true);
  assert.throws(() => g.unl.check(pro, 'challenge', { opponent: p.name }), new RegExp(`${p.name} kann Battles gegen Spieler erst ab Stufe 3`));
  // Clan-Einladung an einen Spieler, der Clans noch nicht freigeschaltet hat: erklärend abgelehnt
  assert.throws(() => g.unl.check(pro, 'clanInvite', { name: p.name }), new RegExp(`${p.name} kann Clans erst ab Stufe 4 beitreten`));
  assert.doesNotThrow(() => g.unl.check(pro, 'clanInvite', { name: pro.name }));
});

test('Freischaltung bei erfüllter Bedingung: Hinweis, Posteingang, bleibt frei; Handelstage, Einstiegsaufgabe, Admin-Schwelle', async () => {
  const { g, p, sent } = await setup();
  settings.game.unlPerDay = 0;   // Grenze je Handelstag: eigener Test unten
  const etf = g.stocks.get(kindSym(g, 'etf'));
  const bond = g.stocks.get(kindSym(g, 'bond'));
  const ordEtf = () => g.unl.check(p, 'order', { symbol: etf.symbol, side: 'buy', orderType: 'limit', qty: 1, price: lim(etf) });
  p.xp = xpForLevel(2);
  throwsLock(ordEtf, /noch 1 Trade/);
  p.trades = 1;
  assert.doesNotThrow(ordEtf);
  const msg = sent.find((m) => m.type === 'unlock' && m.pid === p.id);
  assert.ok(msg, 'Live-Hinweis');
  assert.deepEqual(msg.ids.sort(), ['etf'], 'Schnell-Battle braucht zusätzlich einen vergangenen Handelstag');
  assert.equal(msg.unl.features.find((f) => f.id === 'etf').open, true);
  assert.ok(msg.ch, 'Wege nach den Benachrichtigungs-Einstellungen');
  const inbox = p.inbox.find((i) => i.kind === 'unlock');
  assert.match(inbox.title, /Neu freigeschaltet: ETFs \(Indexfonds\)/);
  // Neu-frei-Aufgaben: zu jeder frischen Funktion eine Aufgabe ohne Frist
  assert.deepEqual(p.quests.fresh.map((e) => e.id).sort(), ['u_etf']);
  assert.ok(p.unl.got.etf);
  // bleibt frei: Saisonwechsel setzt Trades zurück
  p.trades = 0;
  assert.doesNotThrow(ordEtf);
  assert.equal(g.unl.refresh(p).length, 0, 'kein zweiter Hinweis');
  // Einstiegsaufgabe „Stopp setzen“ schaltet erweiterte Orderarten frei – auch auf Stufe 2
  const st = stock(g);
  throwsLock(() => g.unl.check(p, 'order', { symbol: st.symbol, side: 'buy', orderType: 'limit', qty: 1, price: lim(st), bracket: { stopTrigger: 1 } }));
  p.onb.done.stop = Date.now();
  const used = g.unl.check(p, 'order', { symbol: st.symbol, side: 'buy', orderType: 'limit', qty: 1, price: lim(st), bracket: { stopTrigger: 1 } });
  assert.deepEqual(used, ['advorders'], 'benötigte Funktionen zählen nach dem Befehl für die Neu-frei-Aufgaben');
  // Anleihen: Stufe 3 + 3 Trades + 2 vergangene Handelstage
  p.trades = 3; p.xp = xpForLevel(3);
  const need = 2 - g.unl.daysIn(p);
  assert.ok(need >= 1);
  throwsLock(() => g.unl.check(p, 'order', { symbol: bond.symbol, side: 'buy', orderType: 'limit', qty: 1, price: lim(bond) }), new RegExp(`noch ${need} Handelstag`));
  assert.equal(g.unl.stats(p).trades, 4, 'Trades über die Saison hinweg gezählt (1 + 3)');
  g.day += need;
  assert.doesNotThrow(() => g.unl.check(p, 'order', { symbol: bond.symbol, side: 'buy', orderType: 'limit', qty: 1, price: lim(bond) }));
  g.prog.used(p, ['bond']);
  assert.equal(p.quests.fresh.find((e) => e.id === 'u_bond')?.done, true, 'Neu frei: erste Anleihen-Order erledigt');
  // Admin hebt eine Schwelle an: noch nicht Freigeschaltetes richtet sich danach
  settings.game.unlClansLvl = 9;
  p.xp = xpForLevel(5); p.trades = 50; g.day += 5;
  throwsLock(() => g.unl.check(p, 'clanJoin', {}), /ab Stufe 9/);
  assert.doesNotThrow(() => g.unl.check(p, 'partyJoin', {}), 'Politik: Stufe 5 erreicht');
  reset();
});

test('„Mein Tag“ zeigt, was als Nächstes frei wird; Opt-out im Profil mit Bestätigung', async () => {
  const { g, p } = await setup();
  const it = g.todo.items(p).find((x) => x.area === 'unlock');
  assert.equal(it.group, 'start');
  assert.match(it.title, /Als Nächstes freischalten: ETFs/);
  assert.match(it.detail, /ab Stufe 2 · 1 Trade – noch 1 Stufe, 1 Trade/);
  assert.deepEqual(it.target, { view: 'fortschritt', tab: 'unlocks' });
  // keine Sackgassen: solange Battles gesperrt sind, kein Vorschlag „Lust auf ein Duell?“ und keine Turnier-Anmeldung
  p.trades = 1;
  g.tour.list.push({ id: 'tx', name: 'Testpokal', status: 'signup', signupEndsAt: Date.now() + 30_000, size: 8, players: [], modeName: 'Klassisch' });
  const ids = () => g.todo.items(p).map((x) => x.id);
  assert.ok(!ids().includes('battle') && !ids().includes('tour-tx'));
  p.unl.got.battlebot = Date.now();
  assert.ok(ids().includes('battle') && !ids().includes('tour-tx'), 'Schnell-Battle frei, Turniere noch nicht');
  p.unl.got.battles = Date.now();
  assert.ok(ids().includes('battle') && ids().includes('tour-tx'), 'nach dem Freischalten wieder da');
  g.tour.list.pop();
  assert.throws(() => g.unl.optOut(p, false), /bestätigen/);
  const v = g.unl.optOut(p, true);
  assert.equal(v.on, false);
  assert.equal(v.optOut, true);
  assert.ok(v.features.every((f) => f.open));
  assert.equal(g.todo.items(p).some((x) => x.area === 'unlock'), false);
  const etf = g.stocks.get(kindSym(g, 'etf'));
  assert.doesNotThrow(() => g.unl.check(p, 'order', { symbol: etf.symbol, side: 'buy', orderType: 'limit', qty: 1, price: lim(etf) }));
});

test('Stand übersteht einen Neustart; Migration der Bestandsspieler wird gespeichert', async () => {
  reset();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-unl-r-'));
  const g = new Game({ store: new Store(dir), sendTo: () => {} });
  const p = (await g.register({ name: 'Stufig', password: 'geheim123' })).player;
  const o = (await g.register({ name: 'Altbestand', password: 'geheim123' })).player;
  delete o.unl;
  p.xp = xpForLevel(2); p.trades = 1;
  g.unl.refresh(p);
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), sendTo: () => {} });
  const p2 = g2.byName('Stufig');
  assert.ok(p2.unl.got.etf && !p2.unl.got.bond);
  assert.equal(g2.unl.gated(p2), true);
  const o2 = g2.byName('Altbestand');
  assert.equal(g2.unl.gated(o2), false, 'ohne Stand = Bestandsspieler');
  g2.markDirty(o2); g2.flush(true);
  const o3 = new Game({ store: new Store(dir), sendTo: () => {} }).byName('Altbestand');
  assert.equal(o3.unl.legacy, true);
});

// ------------------------------------------------------------------ echtes Gateway (WebSocket/REST/MCP-Weg in index.js)
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
let proc = null;
after(() => proc?.kill('SIGTERM'));
const post = async (url, body, token) => {
  const r = await fetch(BASE + url, { method: 'POST', body: JSON.stringify(body ?? {}), headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) } });
  return { status: r.status, body: await r.json().catch(() => null) };
};

test('Gateway: Sperre greift bei /api/action, Opt-out hebt sie auf', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-unl-gw-'));
  const src = path.dirname(fileURLToPath(import.meta.url));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', BOT_ACTION: 'melden' }, stdio: 'ignore',
  });
  let up = false;
  for (let i = 0; i < 150 && !up; i++) { try { up = (await fetch(`${BASE}/api/health`)).ok; } catch { /* startet */ } if (!up) await new Promise((r) => setTimeout(r, 100)); }
  assert.ok(up, 'Server startet');
  const reg = await post('/api/register', { name: 'Stufenneu', password: 'geheim123' });
  const tok = reg.body.token;
  assert.equal(reg.body.profile.unl.on, true);
  const market = await (await fetch(`${BASE}/api/market`)).json();
  const etf = market.tickers.find((t) => t.kind === 'etf');
  const order = { symbol: etf.symbol, side: 'buy', orderType: 'limit', qty: 1, price: Math.round(etf.last * 100) / 100 };
  const no = await post('/api/action/order', order, tok);
  assert.equal(no.status, 400);
  assert.match(no.body.error, /ETFs \(Indexfonds\): wird ab Stufe 2 · 1 Trade freigeschaltet/);
  const v = await post('/api/action/unlView', {}, tok);
  assert.equal(v.body.unl.next, 'etf');
  const bad = await post('/api/action/unlOptOut', {}, tok);
  assert.equal(bad.status, 400);
  const ok = await post('/api/action/unlOptOut', { confirm: true }, tok);
  assert.equal(ok.body.unl.optOut, true);
  const yes = await post('/api/action/order', order, tok);
  assert.ok(!/freigeschaltet/.test(yes.body?.error ?? ''), yes.body?.error);
});
