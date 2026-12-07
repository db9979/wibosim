import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-inv-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { CODE_ALPHABET, newCode, maskMail, XP_INVITER, XP_INVITEE } = await import('./invites.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false, rivalsEnabled: false });
settings.news.enabled = false;

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-inv-g-'));
  const clock = { t: Date.now() };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  return { g, clock, dir, store };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const toContinuous = (ctx) => { for (let i = 0; i < 400 && ctx.g.market.phase !== 'continuous'; i++) step(ctx); assert.equal(ctx.g.market.phase, 'continuous'); };
const reg = (g, name, extra = {}, ip = null) => g.register({ name, password: 'geheim123', ...extra }, ip);
const defaults = { invitesEnabled: true, inviteOnly: false, inviteDailyLimit: 5, registrationOpen: true };

/** Winziger SMTP-Server (ohne Anmeldung), sammelt die Mails */
function fakeSmtp() {
  const mails = [];
  const srv = net.createServer((c) => {
    let buf = '', data = false, body = '', rcpt = '';
    const say = (s) => c.write(`${s}\r\n`);
    say('220 fake ESMTP');
    c.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data) { if (line === '.') { data = false; mails.push({ to: rcpt, body }); say('250 ok'); } else body += `${line}\n`; continue; }
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === 'EHLO' || cmd === 'HELO') say('250 fake');
        else if (cmd === 'MAIL') say('250 ok');
        else if (cmd === 'RCPT') { rcpt = line.replace(/^RCPT TO:\s*<?([^>]*)>?.*/i, '$1'); say(/abgelehnt/.test(line) ? '550 5.1.1 User unknown' : '250 ok'); }
        else if (cmd === 'DATA') { data = true; body = ''; say('354 go'); }
        else if (cmd === 'QUIT') { say('221 bye'); c.end(); }
        else say('250 ok');
      }
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, port: srv.address().port, mails })));
}
/** quoted-printable grob entfalten (für Textsuche in der Mail) */
const plain = (b) => Buffer.from(b.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1').toString('utf8');

test('Einladungscode: stabil, eindeutig, ohne verwechselbare Zeichen', async () => {
  Object.assign(settings.game, defaults);
  const { g } = setup();
  for (const ch of '0O1IL') assert.ok(!CODE_ALPHABET.includes(ch), ch);
  const seen = new Set();
  for (let i = 0; i < 5000; i++) { const c = newCode(); assert.match(c, /^[A-HJKMNP-Z2-9]{8}$/); seen.add(c); }
  assert.equal(seen.size, 5000, 'keine Dubletten');
  const { player: a } = await reg(g, 'Anna');
  const c = g.invites.codeOf(a);
  assert.equal(g.invites.codeOf(a), c, 'stabil');
  const { player: b } = await reg(g, 'Bert');
  assert.notEqual(g.invites.codeOf(b), c);
  assert.equal(g.invites.check(c.toLowerCase()).inviter, a, 'Groß-/Kleinschreibung egal');
  assert.equal(g.invites.check(`${c.slice(0, 4)}-${c.slice(4)}`).ok, true, 'Bindestrich erlaubt');
  // Link: Adresse des Spiels, sonst Origin der Anfrage
  const old = settings.smtp.baseUrl;
  settings.smtp.baseUrl = 'https://spiel.example.org/';
  assert.equal(g.invites.linkFor(a, 'http://x'), `https://spiel.example.org/e/${c}`);
  settings.smtp.baseUrl = '';
  assert.equal(g.invites.linkFor(a, 'http://192.168.1.5:8086'), `http://192.168.1.5:8086/e/${c}`);
  settings.smtp.baseUrl = old;
  assert.equal(maskMail('Anna.Muster@gmail.com'), 'a***@g***.com');
});

test('Registrierung mit Code: automatisch befreundet, Benachrichtigung, Battle-Vorschlag', async () => {
  Object.assign(settings.game, defaults);
  const { g } = setup();
  const { player: a } = await reg(g, 'Werber', {}, '10.0.0.1');
  const code = g.invites.codeOf(a);
  assert.deepEqual(g.invites.publicCheck(code).inviter, 'Werber');
  const r = await reg(g, 'Neuling', { invite: code }, '10.0.0.2');
  const b = r.player;
  assert.deepEqual(r.invite, { ok: true, kind: 'player', inviter: 'Werber' });
  assert.equal(b.invitedBy, a.id);
  assert.ok(a.follows.includes(b.id) && b.follows.includes(a.id), 'gegenseitig befreundet');
  assert.match(a.inbox[0].title, /Neuling ist deiner Einladung gefolgt/);
  const tip = b.inbox.find((i) => i.action?.challenge === 'Werber');
  assert.match(tip.title, /Fordere Werber zu einem ersten Battle heraus/);
  const mine = g.invites.mine(a, 'http://h');
  assert.equal(mine.counts.registered, 1);
  assert.equal(mine.list[0].channel, 'link');
  assert.equal(mine.list[0].name, 'Neuling');
  assert.equal(mine.list[0].status, 'registriert');
  // ungültiger Code: verständliche Meldung, Registrierung klappt trotzdem
  const bad = await reg(g, 'Ohnecode', { invite: 'ZZZZZZZZ' });
  assert.equal(bad.invite.ok, false);
  assert.match(bad.invite.error, /unbekannt.*trotzdem registriert/);
  // gesperrter Einladender
  a.banned = true;
  assert.match(g.invites.publicCheck(code).error, /nicht mehr gültig/);
  a.banned = false;
  // Einladungen abgeschaltet → Spielercodes ungültig
  settings.game.invitesEnabled = false;
  assert.match(g.invites.check(code).error, /abgeschaltet/);
  settings.game.invitesEnabled = true;
});

test('Nur mit Einladung: ohne Code abgelehnt, Admin-Code mit Verbrauch, Widerruf, Einrichtungscode bleibt möglich', async () => {
  Object.assign(settings.game, defaults, { inviteOnly: true });
  const { g, store } = setup();
  const setup1 = g.setupCode;
  await assert.rejects(reg(g, 'Fremder'), /nur mit Einladung/);
  await assert.rejects(reg(g, 'Fremder', { invite: 'FALSCH123' }), /unbekannt.*nur mit gültiger Einladung/);
  // L5: Einrichtungscode lang genug und über /api/invite/:code nicht als gültig erkennbar
  if (!process.env.ADMIN_SETUP_CODE) assert.ok(setup1.length >= 24, setup1);
  assert.deepEqual([g.invites.publicCheck(setup1).ok, g.invites.publicCheck(setup1).error], [false, g.invites.publicCheck('FALSCH999').error]);
  // erstes Konto über den Einrichtungscode → wird Admin
  const first = await reg(g, 'Chefin', { invite: setup1 });
  assert.equal(first.player.isAdmin, true);
  assert.equal(g.setupCode, null);
  const e = g.invites.createCode(first.player, { uses: 2, note: 'Stammtisch' });
  assert.match(e.code, /^[A-HJKMNP-Z2-9]{10}$/);
  const r1 = await reg(g, 'Gast Eins', { invite: e.code.toLowerCase() });
  assert.equal(r1.invite.kind, 'code');
  await reg(g, 'Gast Zwei', { invite: e.code });
  const c = g.invites.codes().find((x) => x.code === e.code);
  assert.equal(c.uses, 2);
  assert.equal(c.state, 'aufgebraucht');
  assert.deepEqual(c.players.sort(), ['Gast Eins', 'Gast Zwei']);
  await assert.rejects(reg(g, 'Gast Drei', { invite: e.code }), /aufgebraucht/);
  // Spielerlink gilt auch bei „nur mit Einladung“
  const viaPlayer = await reg(g, 'Gast Vier', { invite: g.invites.codeOf(r1.player) });
  assert.equal(viaPlayer.invite.inviter, 'Gast Eins');
  // Widerruf
  const e2 = g.invites.createCode(first.player, { uses: 5 });
  g.invites.revokeCode(first.player, e2.code);
  await assert.rejects(reg(g, 'Gast Fünf', { invite: e2.code }), /widerrufen/);
  assert.ok(store.auditLog().some((x) => x.action === 'inviteCodeCreate'));
  const st = g.invites.stats();
  assert.equal(st.viaCodes, 2);
  assert.equal(st.viaPlayers, 1);
  Object.assign(settings.game, defaults);
});

test('Einladung per E-Mail: Gestaltung, Tageslimit, Wochensperre je Adresse, Abmeldung, nur Hash gespeichert', async () => {
  Object.assign(settings.game, defaults, { inviteDailyLimit: 4 });
  const smtp = await fakeSmtp();
  const oldSmtp = { ...settings.smtp };
  Object.assign(settings.smtp, { host: '127.0.0.1', port: smtp.port, tls: 'none', user: '', pass: '', from: 'WiBoSim <spiel@example.org>', baseUrl: 'https://spiel.example.org' });
  try {
    const { g, store, dir } = setup();
    const { player: a } = await reg(g, 'Absender', { email: 'absender@example.org' });
    const { player: b } = await reg(g, 'Zweiter');
    await reg(g, 'Vorhanden', { email: 'schon.dabei@example.org' });

    const r = await g.invites.sendInvite(a, { to: 'Freundin@Example.org', message: 'Komm <b>mit</b> – wir spielen gegeneinander!' }, 'http://ignoriert');
    assert.match(r.text, /verschickt/);
    assert.equal(smtp.mails.length, 1);
    const m = plain(smtp.mails[0].body);
    assert.equal(smtp.mails[0].to, 'freundin@example.org');
    assert.match(m, /Absender lädt dich zu WiBoSim ein/);
    assert.match(m, /Komm &lt;b&gt;mit&lt;\/b&gt;/, 'Nachricht als Text maskiert');
    assert.match(m, new RegExp(`https://spiel.example.org/e/${g.invites.codeOf(a)}`), 'Link mit Code');
    assert.match(m, /Jetzt mitspielen/);
    assert.match(m, /Keine Einladungen mehr an diese Adresse/);
    assert.match(smtp.mails[0].body, /List-Unsubscribe:\s*<https:\/\/spiel\.example\.org\/einladung\/abmelden\?t=[0-9a-f]{64}\./);
    assert.match(m, /„Komm <b>mit<\/b> – wir spielen gegeneinander!“/, 'Textfassung mit Zitat');
    const token = /einladung\/abmelden\?t=([0-9a-f]{64}\.[\w-]+)/.exec(m)[1];

    // dieselbe Adresse vom selben Spieler: klare Meldung
    await assert.rejects(g.invites.sendInvite(a, { to: 'freundin@example.org' }), /schon eingeladen/);
    // dieselbe Adresse von jemand anderem in derselben Woche: generische Antwort, aber keine Mail
    const r2 = await g.invites.sendInvite(b, { to: 'freundin@example.org' });
    assert.match(r2.text, /verschickt/);
    assert.equal(smtp.mails.length, 1);
    // registrierte Adresse: generisch, keine Mail
    const r3 = await g.invites.sendInvite(a, { to: 'schon.dabei@example.org' });
    assert.match(r3.text, /verschickt/);
    assert.equal(smtp.mails.length, 1);
    // Abmeldung: signiertes Token, danach nie wieder Post
    assert.equal(g.invites.optout('falsch.token'), false);
    assert.equal(g.invites.optout(`${token.slice(0, 64)}.manipuliert0000000000000000000000`), false);
    assert.equal(g.invites.optout(token), true);
    assert.ok(g.invites.isOptedOut(g.invites.hash('freundin@example.org')));
    // Tageslimit (4): zwei weitere gehen noch, dann Schluss
    await g.invites.sendInvite(a, { to: 'drei@example.org' });
    await g.invites.sendInvite(a, { to: 'vier@example.org' });
    await assert.rejects(g.invites.sendInvite(a, { to: 'fuenf@example.org' }), /Tageslimit/);
    assert.equal(smtp.mails.length, 3);
    const mine = g.invites.mine(a, '');
    assert.equal(mine.counts.sent, 4);
    assert.equal(mine.mail.left, 0);
    assert.deepEqual(mine.list.map((x) => x.hint).sort(), ['d***@e***.org', 'f***@e***.org', 's***@e***.org', 'v***@e***.org']);
    // abgemeldete Adresse bleibt auch nach einer Woche gesperrt
    store.db.prepare('UPDATE invites SET ts = ts - ?').run(8 * 86_400_000);
    await g.invites.sendInvite(b, { to: 'freundin@example.org' });
    assert.equal(smtp.mails.length, 3, 'Abmeldung gilt dauerhaft');
    // Eingaben prüfen
    await assert.rejects(g.invites.sendInvite(b, { to: 'kein-at' }), /Ungültige E-Mail/);
    await assert.rejects(g.invites.sendInvite(b, { to: 'x@example.org', message: 'x'.repeat(301) }), /300 Zeichen/);
    // L4: keine Links im freien Text (Phishing über unsere Absenderadresse)
    for (const m of ['Schau mal https://evil.example', 'Login unter www.wibosim-login.de', 'neue Adresse: wibosim-sicher.com']) {
      await assert.rejects(g.invites.sendInvite(b, { to: 'link@example.org', message: m }), /Links und Webadressen/);
    }
    await assert.rejects(g.invites.sendInvite(a, { to: 'absender@example.org' }), /eigene Adresse|Tageslimit/);
    // Versandfehler: Erklärung aus mailer.js, Eintrag zählt nicht
    await assert.rejects(g.invites.sendInvite(b, { to: 'abgelehnt@example.org' }), /Einladung nicht verschickt: (Absender oder Empfänger abgelehnt|Empfängeradresse ungültig)/);
    assert.equal(g.invites.mine(b, '').counts.sent, 2, 'fehlgeschlagener Versand zählt nicht');
    // Klartext nirgends in der Datenbank
    g.flush(true);
    store.db.exec('PRAGMA wal_checkpoint(FULL)');
    const raw = fs.readFileSync(path.join(dir, 'wibosim.db')).toString('latin1');
    for (const addr of ['freundin@example.org', 'drei@example.org', 'vier@example.org']) assert.ok(!raw.includes(addr), `${addr} im Klartext gespeichert`);
    assert.ok(raw.includes(g.invites.hash('drei@example.org')), 'nur als HMAC');
    assert.ok(fs.existsSync(path.join(dir, 'invite.key')), 'Geheimnis im Datenverzeichnis');
    // ohne SMTP: verständliche Meldung
    settings.smtp.host = '';
    await assert.rejects(g.invites.sendInvite(b, { to: 'neu@example.org' }), /nicht eingerichtet.*Link oder QR-Code/);
    assert.equal(g.invites.mine(b, '').mail.enabled, false);
  } finally {
    Object.assign(settings.smtp, oldSmtp);
    Object.assign(settings.game, defaults);
    smtp.srv.close();
  }
});

test('Belohnung beim ersten Handel: XP für beide, Erfolg „Netzwerker“, einmalig, nicht bei gleicher IP', async () => {
  Object.assign(settings.game, defaults);
  const ctx = setup();
  const { g } = ctx;
  const { player: a } = await reg(g, 'Netzwerkerin', {}, '10.1.0.1');
  const code = g.invites.codeOf(a);
  const { player: b } = await reg(g, 'Frischling', { invite: code }, '10.1.0.2');
  const { player: c } = await reg(g, 'Zweitkonto', { invite: code }, '10.1.0.1');   // gleicher Anschluss wie die Einladende
  assert.equal(c.inviteSameIp, true);
  assert.ok(a.follows.includes(c.id), 'Freundschaft trotzdem');
  toContinuous(ctx);
  const xpA = a.xp, xpB = b.xp;
  g.placeOrder(b, { symbol: 'RHBK', side: 'buy', type: 'market', qty: 10 });
  assert.ok(b.inviteActiveAt, 'aktiv nach dem ersten Handel');
  assert.equal(b.inviteRewarded, true);
  assert.ok(a.achievements.includes('networker'));
  assert.ok(a.xp >= xpA + XP_INVITER, 'XP für die Einladende (plus Erfolg)');
  assert.ok(b.xp >= xpB + XP_INVITEE, 'XP für den Neuen');
  // zweiter Handel: keine weitere Belohnung
  const xpA2 = a.xp;
  g.placeOrder(b, { symbol: 'RHBK', side: 'sell', type: 'market', qty: 10 });
  assert.equal(a.xp, xpA2);
  assert.equal(a.recruits, 1);
  // gleiche IP: aktiv, aber keine XP
  const xpA3 = a.xp, xpC = c.xp;
  g.placeOrder(c, { symbol: 'RHBK', side: 'buy', type: 'market', qty: 10 });
  assert.ok(c.inviteActiveAt);
  assert.equal(c.inviteRewarded, 'gesperrt');
  assert.equal(a.xp, xpA3);
  assert.ok(c.xp - xpC < XP_INVITEE, 'keine Einladungs-XP');
  assert.equal(a.recruits, 1);
  const mine = g.invites.mine(a, '');
  assert.equal(mine.counts.active, 2);
  assert.deepEqual(mine.list.map((x) => x.status), ['aktiv', 'aktiv']);
  // gesperrtes Konto: keine Belohnung
  const { player: d } = await reg(g, 'Gesperrt', { invite: code }, '10.1.0.9');
  a.banned = true;
  g.invites.onTrade(d);
  assert.equal(d.inviteRewarded, 'gesperrt');
  a.banned = false;
});
