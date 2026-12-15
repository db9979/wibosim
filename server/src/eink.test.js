// E-Ink-Infomonitor: Kopplung (Code, Ablauf, Bremse, falscher Code), Lese-Schlüssel nur für /api/device/*, Abmelden,
// Bildformate (2 Bit gepackt 104.544 Byte, Ebenen, Schwarzweiß, PNG), Taktung nach Börsenzeit (Wochenende, Feiertag),
// ETag/304, Sperre durch die Spielleitung.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Devices, refreshSecs, KEY_RE, orientFlags, ORIENT_DEFAULT, pageSecs, parseHave, PAGE_PACE, parseActs, actText } from './eink/devices.js';
import { renderAll, encode, pack2, unpack2, planes, FRAME_BYTES, PLANE_BYTES, W, H } from './eink/render.js';
import { textWidth, wrap } from './eink/fontmetrics.js';
import { buildModel, pageSvg, PAGE_IDS, WATCH_ROWS } from './eink/pages.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SETUP = 'eink-einrichtung-123';
const dirs = [];

// ------------------------------------------------------------------ Einheit: Taktung
test('Taktung nach Börsenzeit: Handel 5 Min., abends 30 Min., nachts/Wochenende/Feiertag 60 Min.', () => {
  const tz = 'Europe/Berlin';
  const at = (s) => Date.parse(s);
  assert.equal(refreshSecs('boerse', { phase: 'continuous' }, at('2026-12-08T10:00:00+01:00'), tz), 300);
  assert.equal(refreshSecs('boerse', { phase: 'closed' }, at('2026-12-08T19:00:00+01:00'), tz), 1800, 'Dienstagabend');
  assert.equal(refreshSecs('boerse', { phase: 'closed' }, at('2026-12-08T23:30:00+01:00'), tz), 3600, 'Nacht');
  assert.equal(refreshSecs('boerse', { phase: 'closed' }, at('2026-12-12T15:00:00+01:00'), tz), 3600, 'Samstag');
  assert.equal(refreshSecs('boerse', { phase: 'closed' }, at('2026-12-25T15:00:00+01:00'), tz), 3600, '1. Weihnachtstag (Freitag)');
  // nie über die nächste Vorbörse hinaus schlafen
  const now = at('2026-12-09T07:40:00+01:00');
  assert.equal(refreshSecs('boerse', { phase: 'closed', nextPreOpen: now + 10 * 60_000 }, now, tz), 630);
  assert.equal(refreshSecs('boerse', { phase: 'closed', nextPreOpen: now + 5_000 }, now, tz), 60, 'mindestens eine Minute');
  // Spieler-Einstellung schlägt Börsenzeit
  assert.equal(refreshSecs('m15', { phase: 'closed' }, at('2026-12-12T15:00:00+01:00'), tz), 900);
  assert.equal(refreshSecs('h1', { phase: 'continuous' }, at('2026-12-08T10:00:00+01:00'), tz), 3600);
});

// ------------------------------------------------------------------ Einheit: Bitformat
test('Bitformat: 2 Bit gepackt (528×792 = 104.544 Byte), Ebenen gedreht, PNG', () => {
  assert.equal(FRAME_BYTES, 104_544);
  assert.equal(PLANE_BYTES, 52_272);
  const lv = new Uint8Array(W * H).fill(3);
  lv[0] = 0; lv[1] = 1; lv[2] = 2;              // oben links: schwarz, dunkel, hell, weiß
  lv[W * H - 1] = 0;                             // unten rechts schwarz
  const g2 = pack2(lv);
  assert.equal(g2.length, FRAME_BYTES);
  assert.equal(g2[0], 0b00011011, 'MSB zuerst: 0,1,2,3');
  assert.deepEqual(unpack2(g2), lv);
  const { hi, lo } = planes(lv, 'cw');
  assert.equal(hi.length, PLANE_BYTES);
  const pl = Buffer.concat([hi, lo]);
  // Hochkant (x, y) → quer bei Drehung im Uhrzeigersinn: X = H-1-y, Y = x
  const bit = (buf, off, X, Y) => (buf[off + Y * 99 + (X >> 3)] >> (7 - (X & 7))) & 1;
  assert.equal(bit(pl, 0, H - 1, 0), 0, 'oberes Bit von Schwarz');
  assert.equal(bit(pl, PLANE_BYTES, H - 1, 0), 0, 'unteres Bit von Schwarz');
  assert.equal(bit(pl, 0, H - 1, 1), 0, 'dunkel: oberes Bit 0');
  assert.equal(bit(pl, PLANE_BYTES, H - 1, 1), 1, 'dunkel: unteres Bit 1');
  assert.equal(bit(pl, 0, H - 1, 2), 1, 'hell: oberes Bit 1');
  assert.equal(bit(pl, 0, 100, 100), 1, 'weiß');
  assert.equal(bit(pl, 0, 0, W - 1), 0, 'unten rechts schwarz → quer links unten');
  const r = renderAll('<svg xmlns="http://www.w3.org/2000/svg" width="528" height="792"><rect width="528" height="792" fill="#fff"/><rect width="100" height="100" fill="#000"/><text x="20" y="300" font-family="Inter" font-size="40">Wiborien</text></svg>');
  assert.equal(r.gray2.length, FRAME_BYTES);
  assert.equal(r.levels[0], 0);
  assert.equal(r.levels[W * H - 1], 3);
  assert.ok(r.levels.slice(W * 260, W * 310).some((v) => v === 0), 'Schrift wurde gerendert');
  assert.equal(encode(r.levels, r.gray2, 'gray2').length, FRAME_BYTES);
  assert.equal(encode(r.levels, r.gray2, 'planes', 'none').length, 2 * PLANE_BYTES);
  assert.equal(encode(r.levels, r.gray2, 'bw').length, PLANE_BYTES);
  const png = encode(r.levels, r.gray2, 'png');
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), W);
  assert.equal(png.readUInt32BE(20), H);
  assert.equal(png[24], 2, 'Bittiefe 2');
  assert.ok(textWidth('Wiborien', 20) > 40 && textWidth('Wiborien', 20) < 120);
  assert.ok(wrap('Ein recht langer Satz über die Börse in Wiborien', 16, 120, 3).length > 1);
});

// ------------------------------------------------------------------ Einheit: Kopplung mit Uhr
function fakeGame() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE eink_devices (id TEXT PRIMARY KEY, player TEXT, data TEXT NOT NULL)');
  const players = new Map([['p1', { id: 'p1', name: 'Erna' }], ['p2', { id: 'p2', name: 'Fritz' }]]);
  return { store: { db }, players, markDirty() {}, cfg: { timezone: 'Europe/Berlin' } };
}

test('Kopplung: Code 6-stellig, 10 Minuten gültig, Schlüssel einmal und nur als Hash, Bremse bei falschen Codes', () => {
  let t = Date.parse('2026-12-08T10:00:00Z');
  const g = fakeGame();
  const dv = new Devices({ game: g, now: () => t });
  const a = dv.start({ model: 'X3', fw: '1.0.0' });
  assert.match(a.code, /^\d{6}$/);
  assert.equal(a.expiresIn, 600);
  assert.equal(dv.poll(a.id, a.secret).status, 'waiting');
  assert.equal(dv.poll(a.id, 'x'.repeat(43)).status, 'unknown', 'falsches Geheimnis');
  t += 10 * 60_000 + 1000;
  assert.throws(() => dv.pair(g.players.get('p1'), a.code), /abgelaufen/);
  assert.equal(dv.poll(a.id, a.secret).status, 'expired');

  const b = dv.start({});
  const wrong = b.code === '000000' ? '000001' : '000000';
  for (let i = 0; i < 8; i++) assert.throws(() => dv.pair(g.players.get('p2'), wrong), /unbekannt/);
  assert.throws(() => dv.pair(g.players.get('p2'), b.code), /Zu viele/, 'nach 8 falschen Codes gebremst');
  t += 10 * 60_000 + 1000;
  const c = dv.start({});
  dv.pair(g.players.get('p2'), c.code);                                   // nach dem Zeitfenster wieder möglich

  const d = dv.start({});
  const v = dv.pair(g.players.get('p1'), ` ${d.code.slice(0, 3)} ${d.code.slice(3)} `);
  assert.equal(v.name, 'Infomonitor');
  assert.throws(() => dv.pair(g.players.get('p2'), d.code), /unbekannt/, 'Code nur einmal');
  const r = dv.poll(d.id, d.secret);
  assert.equal(r.status, 'paired');
  assert.match(r.key, KEY_RE);
  assert.equal(r.player, 'Erna');
  const row = g.store.db.prepare('SELECT data FROM eink_devices WHERE id = ?').get(d.id).data;
  assert.ok(!row.includes(r.key) && !row.includes(d.secret), 'Schlüssel und Geheimnis nur als Hash gespeichert');
  assert.equal(dv.verify(r.key).device.id, d.id);
  dv.revoke('p1', d.id);
  assert.equal(dv.verify(r.key).code, 'revoked');
});

// ------------------------------------------------------------------ Einheit: Seite „Merkliste“
/** kleines Spiel mit n Werten (fiktiv), Börse im Handel oder geschlossen */
function watchGame(n, phase = 'continuous') {
  const g = fakeGame();
  const t0 = Date.parse('2026-12-08T09:00:00Z');
  g.stocks = new Map();
  for (let i = 0; i < n; i++) {
    const sym = `W${String(i).padStart(3, '0')}`;
    const candles = Array.from({ length: 30 }, (_, k) => ({ t: t0 + k * 60_000, c: 50 + i + Math.sin(k / 4) }));
    g.stocks.set(sym, { symbol: sym, name: `Wiborische Testwerke ${i} mit sehr langem Firmennamen AG`, kind: i === 2 ? 'bond' : 'stock', last: 50 + i, prevClose: 49 + i, close: 49.5 + i, fair: 51 + i, candles });
  }
  g.market = { phase, openedAt: t0, lastCloseAt: phase === 'closed' ? t0 + 40 * 60_000 : 0 };
  g.cfg.candleMs = 60_000;
  g.ex = { eveningQuote: () => null };
  g.phaseView = () => ({ closeAt: t0 + 8 * 3_600_000, openAt: t0 + 24 * 3_600_000 });
  return g;
}

test('Merkliste: Kürzel, Kurs, Veränderung mit Pfeil, Tagesverlauf, Depot-Markierung', () => {
  const g = watchGame(7);
  const p = { id: 'p1', name: 'Erna', watch: [...g.stocks.keys()].reverse(), positions: { W006: { qty: 10 }, W001: { qty: -5 } } };
  const m = buildModel(g, p, 'merkliste', { index: 5, count: 5 });
  assert.equal(m.head, 'Merkliste');
  assert.equal(m.data.items.length, WATCH_ROWS, 'erste Seite');
  assert.deepEqual(m.data.part, { k: 1, n: 2 }, 'der siebte Wert steht auf der Folgeseite');
  assert.equal(m.data.items[0].sym, 'W006', 'Reihenfolge des Spielers');
  assert.equal(m.data.items[0].held, 'Depot');
  assert.equal(m.data.items.find((x) => x.sym === 'W001').held, 'Short');
  assert.ok(m.data.items[0].line.length >= 2 && m.data.items[0].line.length <= 29, 'Tagesverlauf aus Minutenkerzen');
  assert.ok(m.data.items.every((x) => x.ch > 0 && x.tag === ''), 'im Handel: Tagesveränderung ohne Kennzeichnung');
  assert.equal(m.data.more, 0);
  const p2 = buildModel(g, p, 'merkliste', { index: 5, count: 5, part: 2 });
  assert.deepEqual(p2.data.items.map((x) => x.sym), ['W000'], 'Folgeseite 2/2');
  assert.equal(p2.data.items.find((x) => x.sym === 'W001'), undefined);
  const svg = pageSvg(m, '10:00');
  assert.ok(svg.includes('WiBoSim · Merkliste') && svg.includes('W006') && svg.includes('DEPOT') && svg.includes('SHORT'));
  assert.match(svg, /\+2,00 %/, 'Vorzeichen, nicht nur Farbe');
  const r = renderAll(svg);
  assert.equal(r.gray2.length, FRAME_BYTES);
  assert.ok(r.levels.slice(W * 100, W * 600).some((v) => v === 0), 'Inhalt gezeichnet');
});

test('Merkliste: leer mit Hinweis, viele Werte auf Folgeseiten, außerhalb der Handelszeit gekennzeichnet', () => {
  const g = watchGame(15, 'closed');
  const empty = buildModel(g, { id: 'p1', watch: [], positions: {} }, 'merkliste');
  assert.equal(empty.data.items.length, 0);
  const es = pageSvg(empty, '');
  assert.ok(es.includes('Merkliste ist leer') && es.includes('Stern'));
  renderAll(es);
  const p = { id: 'p1', watch: [...g.stocks.keys(), 'GIBTSNICHT'], positions: {} };
  const m = buildModel(g, p, 'merkliste');
  assert.equal(m.data.total, 15, 'unbekannte Werte zählen nicht');
  assert.equal(m.data.items.length, WATCH_ROWS);
  assert.deepEqual(m.data.part, { k: 1, n: 3 });
  assert.equal(m.data.more, 0, 'alles auf Folgeseiten erreichbar');
  assert.ok(pageSvg(m, '').includes('Seite 2 von 3'));
  const nine = buildModel(g, { id: 'p1', watch: [...g.stocks.keys()].slice(0, WATCH_ROWS), positions: {} }, 'merkliste');
  assert.equal(nine.data.items.length, WATCH_ROWS, 'bis WATCH_ROWS alle Werte ohne Hinweis');
  assert.deepEqual(nine.data.part, { k: 1, n: 1 });
  assert.ok(!pageSvg(nine, '').includes('Seite 2'));
  // geschlossen: vorbörsliche Indikation (fairer Wert) bzw. Schlusskurs, Anleihe ohne € (Kurs in % des Nennwerts)
  const st = m.data.items[0];
  assert.equal(st.tag, 'Ind.');
  assert.equal(st.px, 51);
  assert.match(m.data.note, /Indikation/);
  assert.equal(m.data.items[2].unit, '');
  assert.match(pageSvg(m, '').replace(/<[^>]+>/g, ' '), /Ind\./);
  assert.ok(st.ref === null, 'Vortagslinie nur im Handel');
  assert.ok(st.line.length >= 2, 'Verlauf des letzten Handelstags bleibt stehen');
});

test('Merkliste: Seitenwahl ergänzt neue Seite einmal hinten, Abwahl bleibt, Bild folgt der Merkliste', () => {
  let t = Date.parse('2026-12-08T10:00:00Z');
  const g = watchGame(3);
  const dv = new Devices({ game: g, now: () => t });
  const p = { id: 'p1', name: 'Erna', watch: [], positions: {}, eink: { pages: ['firma', 'markt'], mode: 'h1' } };
  assert.deepEqual(dv.prefs(p).pages, ['firma', 'markt', 'merkliste'], 'bestehende Auswahl: Merkliste eingeschaltet hinten an');
  assert.deepEqual(dv.prefs({ id: 'x', eink: { pages: ['merkliste', 'markt', 'merkliste'] } }).pages, ['merkliste', 'markt'], 'keine Doppelungen');
  assert.deepEqual(dv.prefs({ id: 'y' }).pages, PAGE_IDS.filter((x) => !['benachrichtigungen', 'briefing', 'abend', 'kurse', 'gross', 'battle', 'abendhandel', 'bedienung', 'gesten', 'boersennews', 'chef', 'termine', 'rangliste', 'depotdetail', 'woche', 'heute', 'zeitung', 'steckbrief', 'politik', 'konjunktur', 'berichtssaison', 'orders', 'kampagne', 'abstimmung', 'karte', 'saison', 'freunde', 'begriff', 'bilder', 'einladung', 'tipps', 'freigabe', 'countdown'].includes(x)), 'ohne Auswahl alle Seiten außer den zuschaltbaren (Benachrichtigungen, Morgen-Briefing, Abendbilanz, Kurse, Großanzeige, Battle live, Abend- & Wochenendhandel, Bedienung (2 Seiten), Börsennachrichten, Chefbüro, Termine, Rangliste & Liga, Depot im Detail, Wochenrückblick, Heute, Zeitung, Steckbrief, Politik, Konjunktur, Berichtssaison, Orders & Risiko, Kampagne & HV live, Abstimmungen, Karte, Saisonkurve, Clan & Freunde, Begriff des Tages, Bilder des Tages, Battle-Einladungen, Tippspiel, Order freigeben, Countdown)');
  assert.ok(PAGE_IDS.includes('merkliste'));
  // Bedienung auf zwei Seiten: alte Auswahl mit „bedienung“ bekommt „gesten“ direkt dahinter, neue Auswahl entscheidet selbst
  assert.deepEqual(dv.prefs({ id: 'b', eink: { pages: ['markt', 'bedienung', 'firma'], known: ['markt', 'bedienung', 'firma', 'merkliste', 'meldungen', 'aufgaben'] } }).pages.slice(0, 4), ['markt', 'bedienung', 'gesten', 'firma']);
  assert.deepEqual(dv.prefs({ id: 'c', eink: { pages: ['markt', 'bedienung'], known: PAGE_IDS } }).pages, ['markt', 'bedienung'], 'nach dem Speichern bewusst ohne Gesten');
  dv.setPrefs(p, { pages: ['firma', 'markt'] });
  assert.deepEqual(dv.prefs(p).pages, ['firma', 'markt'], 'bewusst ausgeschaltet bleibt aus');
  assert.deepEqual(p.eink.known, PAGE_IDS);
  dv.setPrefs(p, { pages: ['merkliste', 'firma'] });
  assert.deepEqual(dv.prefs(p).pages, ['merkliste', 'firma']);
  // Zwischenspeicher/ETag: Merkliste ändern → neues Bild, auch innerhalb der 20 Sekunden
  const a = dv.preview(p, 'merkliste').etag;
  assert.equal(dv.preview(p, 'merkliste').etag, a);
  p.watch.push('W001');
  const b = dv.preview(p, 'merkliste').etag;
  assert.notEqual(b, a);
  g.stocks.get('W001').last = 77;
  t += 21_000;
  assert.notEqual(dv.preview(p, 'merkliste').etag, b, 'Kursänderung ändert das Bild');
});

// ------------------------------------------------------------------ Server
async function startServer() {
  const port = 20_000 + Math.floor(Math.random() * 8000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-eink-'));
  dirs.push(dir);
  const src = path.dirname(fileURLToPath(import.meta.url));
  const proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(port), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', UPDATE_CHECK: 'off', NEWS_FEEDS: 'http://127.0.0.1:9/feed', ADMIN_SETUP_CODE: SETUP, TRUST_PROXY: '' },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const s = { proc, port, base: `http://127.0.0.1:${port}`, err: '' };
  proc.stderr.on('data', (d) => { s.err += d.toString(); });
  for (let i = 0; i < 150; i++) {
    try { const r = await fetch(`${s.base}/api/health`); if (r.ok) return s; } catch { /* startet noch */ }
    await sleep(100);
  }
  throw new Error('Server startet nicht');
}
let S;
const req = async (url, { method = 'GET', body, headers = {} } = {}) => {
  const r = await fetch(S.base + url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } });
  const buf = Buffer.from(await r.arrayBuffer());
  let json = null;
  try { json = JSON.parse(buf.toString()); } catch { /* binär */ }
  return { status: r.status, headers: r.headers, buf, json };
};
const bearer = (t) => ({ authorization: `Bearer ${t}` });

before(async () => { S = await startServer(); });
after(async () => {
  if (S) { S.proc.kill('SIGTERM'); await new Promise((r) => { if (S.proc.exitCode !== null) r(); else { S.proc.on('exit', r); setTimeout(r, 4000); } }); }
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});

/** Gerät koppeln: liefert {id, secret, key} */
async function pairDevice(token) {
  const st = await req('/api/device/pair/start', { method: 'POST', body: { model: 'Xteink X3', fw: '1.0.0' } });
  assert.equal(st.status, 200, JSON.stringify(st.json));
  assert.equal(st.headers.get('cache-control'), 'no-store');
  const scr = await req('/api/device/pair/screen', { method: 'POST', body: { id: st.json.id, secret: st.json.secret, fmt: 'bw' } });
  assert.equal(scr.status, 200);
  assert.equal(scr.buf.length, PLANE_BYTES, 'Einrichtungsbild schwarzweiß');
  const w = await req('/api/device/pair/poll', { method: 'POST', body: { id: st.json.id, secret: st.json.secret } });
  assert.equal(w.json.status, 'waiting');
  const pr = await req('/api/eink/pair', { method: 'POST', body: { code: st.json.code }, headers: bearer(token) });
  assert.equal(pr.status, 200, JSON.stringify(pr.json));
  const k = await req('/api/device/pair/poll', { method: 'POST', body: { id: st.json.id, secret: st.json.secret } });
  assert.equal(k.json.status, 'paired');
  return { id: st.json.id, secret: st.json.secret, key: k.json.key, player: k.json.player };
}

test('Server: Kopplung, Bilder in allen Formaten, ETag/304, Taktung, Seiten im Kreis', async () => {
  const reg = await req('/api/register', { method: 'POST', body: { name: 'Leserin', password: 'geheimgeheim1' } });
  const token = reg.json.token;
  const dev = await pairDevice(token);
  assert.equal(dev.player, 'Leserin', 'nur der Spielername geht ans Gerät');
  // Nachtruhe aus, damit der Test zu jeder Uhrzeit dieselben Seiten und Takte sieht (Nachtruhe: eigener Test)
  assert.equal((await req('/api/eink/prefs', { method: 'PUT', body: { night: 'aus' }, headers: bearer(token) })).status, 200);
  // leere Seiten (Firma, Merkliste eines neuen Spielers) nicht überspringen – die Seitenzahl soll fest sein
  const vw = await req('/api/eink/view', { method: 'PUT', body: { skip: false }, headers: bearer(token) });
  assert.equal(vw.status, 200);
  assert.equal(vw.json.view.skip, false);
  assert.deepEqual(Object.keys(vw.json.fonts), ['normal', 'gross', 'sehrgross'], 'Auswahl Schriftgröße in der Antwort');
  assert.ok(vw.json.lands.links, 'Auswahl Querformat in der Antwort');
  assert.equal((await req('/api/eink/view', { method: 'PUT', body: { font: 'riesig' }, headers: bearer(token) })).status, 400);
  const h = { ...bearer(dev.key), 'x-battery': '77', 'x-rssi': '-61', 'x-firmware': '1.0.0' };
  const f1 = await req('/api/device/frame?page=1&fmt=planes', { headers: h });
  assert.equal(f1.status, 200);
  assert.equal(f1.buf.length, 2 * PLANE_BYTES);
  assert.equal(f1.headers.get('x-pages'), '5', 'fünf Seiten inkl. Merkliste');
  assert.equal(f1.headers.get('x-page-id'), 'markt');
  assert.ok([300, 900, 1800, 3600].includes(Number(f1.headers.get('x-refresh'))) || Number(f1.headers.get('x-refresh')) >= 60);
  const etag = f1.headers.get('etag');
  assert.ok(etag);
  const f2 = await req('/api/device/frame?page=1&fmt=planes', { headers: { ...h, 'if-none-match': etag } });
  assert.equal(f2.status, 304, 'unverändert');
  assert.equal(f2.buf.length, 0);
  assert.equal((await req('/api/device/frame?page=2&fmt=gray2', { headers: h })).buf.length, FRAME_BYTES);
  assert.equal((await req('/api/device/frame?page=3&fmt=bw', { headers: h })).buf.length, PLANE_BYTES);
  const png = await req('/api/device/frame?page=4&fmt=png', { headers: h });
  assert.equal(png.headers.get('content-type'), 'image/png');
  assert.equal(png.buf.subarray(1, 4).toString(), 'PNG');
  // Standardreihenfolge: Markt, Merkliste, Meldungen, Aufgaben, Firma
  const f5 = await req('/api/device/frame?page=2&fmt=gray2', { headers: h });
  assert.equal(f5.headers.get('x-page-id'), 'merkliste');
  assert.equal(f5.buf.length, FRAME_BYTES);
  // Merkliste ändern → neues Bild (ETag)
  const wr = await req('/api/action/watch', { method: 'POST', body: { symbol: 'NVLT' }, headers: bearer(token) });
  assert.equal(wr.status, 200, JSON.stringify(wr.json));
  const f5b = await req('/api/device/frame?page=2&fmt=gray2', { headers: { ...h, 'if-none-match': f5.headers.get('etag') } });
  assert.equal(f5b.status, 200, 'gemerkter Wert ändert die Seite sofort');
  assert.notEqual(f5b.headers.get('etag'), f5.headers.get('etag'));
  assert.equal((await req('/api/device/frame?page=6', { headers: h })).headers.get('x-page'), '1', 'Seiten laufen im Kreis');

  // Einstellungen: Seiten und Takt
  const pf = await req('/api/eink/prefs', { method: 'PUT', body: { pages: ['firma', 'markt'], mode: 'h1' }, headers: bearer(token) });
  assert.equal(pf.status, 200, JSON.stringify(pf.json));
  const f3 = await req('/api/device/frame?page=1', { headers: h });
  assert.equal(f3.headers.get('x-pages'), '2');
  assert.equal(f3.headers.get('x-page-id'), 'firma');
  assert.equal(f3.headers.get('x-refresh'), '3600');
  assert.equal((await req('/api/eink/prefs', { method: 'PUT', body: { pages: [] }, headers: bearer(token) })).status, 400);

  // Geräteliste des Spielers: Akku, WLAN, Firmware – ohne Schlüssel
  const st = await req('/api/eink', { headers: bearer(token) });
  const d = st.json.devices.find((x) => x.id === dev.id);
  assert.equal(d.battery, 77);
  assert.equal(d.rssi, -61);
  assert.equal(d.fw, '1.0.0');
  assert.ok(!JSON.stringify(st.json).includes(dev.key));
  const pv = await req('/api/eink/preview/markt', { headers: bearer(token) });
  assert.equal(pv.headers.get('content-type'), 'image/png');
  assert.ok(!S.err.includes(dev.key) && !S.err.includes(dev.secret), 'Schlüssel nie im Protokoll');
});

test('Ausrichtung: Bits für die Firmware (180°, Spiegeln, Farben) und Umstellen im Spiel', async () => {
  assert.equal(orientFlags({ turn: false, mirror: false, invert: false }), 0);
  assert.equal(orientFlags({ turn: true, mirror: false, invert: false }), 3, '180° = Zeilen und Spalten umkehren');
  assert.equal(orientFlags({ turn: false, mirror: true, invert: false }), 2, 'Hochformat waagerecht spiegeln = Zeilen umkehren');
  assert.equal(orientFlags({ turn: true, mirror: true, invert: true }), 5);
  assert.equal(orientFlags(ORIENT_DEFAULT), 5, 'Vorgabe für das X3');
  const login = await req('/api/login', { method: 'POST', body: { name: 'Leserin', password: 'geheimgeheim1' } });
  assert.equal(login.status, 200, JSON.stringify(login.json));
  const token = login.json.token;
  const dev = await pairDevice(token);
  const h = bearer(dev.key);
  const f1 = await req('/api/device/frame?page=1&fmt=bw', { headers: h });
  assert.equal(f1.headers.get('x-orient'), '5');
  assert.equal(f1.headers.get('x-home'), '600', 'Vorgabe: nach 10 Minuten zurück zu Seite 1');
  const hp = await req('/api/eink/prefs', { method: 'PUT', body: { home: 'nie' }, headers: bearer(token) });
  assert.equal(hp.json.home, 'nie');
  assert.equal((await req('/api/device/frame?page=1&fmt=bw', { headers: h })).headers.get('x-home'), '0', 'Seite bleibt stehen');
  assert.equal((await req('/api/eink/prefs', { method: 'PUT', body: { home: 'bald' }, headers: bearer(token) })).status, 400);
  const r = await req(`/api/eink/devices/${dev.id}`, { method: 'PATCH', body: { orient: { invert: false } }, headers: bearer(token) });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.orient, { turn: true, mirror: true, invert: false });
  const f2 = await req('/api/device/frame?page=1&fmt=bw', { headers: { ...h, 'if-none-match': f1.headers.get('etag') } });
  assert.equal(f2.headers.get('x-orient'), '1', 'auch bei 304 dabei');
  assert.equal((await req(`/api/eink/devices/${dev.id}`, { method: 'PATCH', body: { orient: 'x' }, headers: bearer(token) })).status, 400);
  const st = await req('/api/eink', { headers: bearer(token) });
  assert.equal(st.json.devices.find((x) => x.id === dev.id).orient.invert, false);
  assert.equal((await req(`/api/eink/devices/${dev.id}`, { method: 'PATCH', body: { name: 'Küche' }, headers: bearer(token) })).json.name, 'Küche', 'Umbenennen geht weiter');
});

test('Server: Nachtruhe und „Akku schonen“ einstellen (mit Fehlwerten), X-Wake/X-Rest', async () => {
  const login = await req('/api/login', { method: 'POST', body: { name: 'Leserin', password: 'geheimgeheim1' } });
  const token = login.json.token;
  const dev = await pairDevice(token);
  const put = (body) => req('/api/eink/prefs', { method: 'PUT', body, headers: bearer(token) });
  for (const night of [{ from: 30, to: 2 }, { from: 6, to: 6 }, 'abends', [22, 7], { from: 'x', to: 1 }]) {
    const r = await put({ night });
    assert.equal(r.status, 400, JSON.stringify(night));
    assert.match(r.json.error, /Nachtruhe/);
  }
  assert.equal((await put({ mode: 'sparsam' })).status, 400);
  const ok = await put({ mode: 'akku', night: { from: 21, to: 6 } });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.deepEqual(ok.json.night, { from: 21, to: 6 });
  assert.equal(ok.json.nightKey, 'eigene');
  const st = await req('/api/eink', { headers: bearer(token) });
  assert.equal(st.json.prefs.mode, 'akku');
  assert.equal(st.json.modes.akku, 'Akku schonen');
  assert.ok(st.json.nights['22-7']);
  assert.ok('forecast' in st.json.devices.find((x) => x.id === dev.id));
  // Nachtbild nur in der Ruhezeit; dann X-Rest = X-Refresh (Uhrzeit des Testlaufs ist beliebig)
  const f = await req('/api/device/frame?page=1&fmt=bw', { headers: { ...bearer(dev.key), 'x-wake': 'timer', 'x-firmware': '1.2.0' } });
  assert.equal(f.status, 200);
  if (f.headers.get('x-page-id') === 'nacht') assert.equal(f.headers.get('x-rest'), f.headers.get('x-refresh'));
  else assert.equal(f.headers.get('x-rest'), null);
  await put({ night: 'aus' });
  const g = await req('/api/device/frame?page=1&fmt=bw', { headers: { ...bearer(dev.key), 'x-wake': 'timer' } });
  assert.equal(g.headers.get('x-rest'), null, 'ohne Nachtruhe kein X-Rest');
  assert.notEqual(g.headers.get('x-page-id'), 'nacht');
  // Seiten-Zwischenspeicher (Firmware 1.2.0): X-Page-Set und Abruf mit X-Prefetch
  assert.match(g.headers.get('x-page-set') ?? '', /^[0-9a-f]{8}$/);
  const pf = await req('/api/device/frame?page=2&fmt=bw', { headers: { ...bearer(dev.key), 'x-wake': 'timer', 'x-prefetch': '1', 'x-firmware': '1.2.0' } });
  assert.equal(pf.status, 200);
  assert.equal(pf.headers.get('x-page'), '2');
  assert.equal(pf.headers.get('x-page-set'), g.headers.get('x-page-set'));
  assert.equal((await req('/api/eink/preview/nacht', { headers: bearer(token) })).headers.get('content-type'), 'image/png', 'Vorschau Nachtbild');
});

test('Server: Geräteschlüssel öffnet nichts außer /api/device, falsche Codes werden gebremst, Abmelden wirkt sofort', async () => {
  const reg = await req('/api/register', { method: 'POST', body: { name: 'Pruefer', password: 'geheimgeheim1' } });
  const token = reg.json.token;
  const dev = await pairDevice(token);
  for (const u of ['/api/eink', '/api/keys', '/api/state', '/api/admin/eink']) {
    const r = await req(u, { headers: bearer(dev.key) });
    assert.ok([401, 403, 404].includes(r.status), `${u} → ${r.status}`);
    assert.notEqual(r.status, 200);
  }
  const act = await req('/api/action/order', { method: 'POST', body: { sym: 'WIBO10', side: 'buy', qty: 1 }, headers: bearer(dev.key) });
  assert.notEqual(act.status, 200, 'Geräteschlüssel gilt nicht als Anmeldung');
  assert.match(act.json?.error ?? '', /anmelden/i, `Handeln mit Geräteschlüssel → ${act.status} ${JSON.stringify(act.json)}`);
  const mcp = await req('/mcp', { method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'tools/list' }, headers: { ...bearer(dev.key), accept: 'application/json, text/event-stream' } });
  assert.ok([401, 403, 404].includes(mcp.status), `MCP → ${mcp.status}`);
  // Sitzungstoken öffnet die Geräte-API nicht
  assert.equal((await req('/api/device/frame', { headers: bearer(token) })).status, 401);
  assert.equal((await req('/api/device/frame')).status, 401);
  assert.equal((await req('/api/device/unbekannt', { headers: bearer(dev.key) })).status, 404);
  // ab 1.4.0: WLAN-Aufträge nur über HTTPS (dieser Testserver spricht HTTP, ohne vertrauten Proxy) und nur mit Geräteschlüssel
  const wifi = await req('/api/device/wifi', { headers: bearer(dev.key) });
  assert.equal(wifi.status, 403, JSON.stringify(wifi.json));
  assert.equal(wifi.json.code, 'https');
  assert.equal((await req('/api/device/wifi', { headers: { ...bearer(dev.key), 'x-forwarded-proto': 'https' } })).status, 403, 'X-Forwarded-Proto ohne vertrauten Proxy zählt nicht');
  assert.equal((await req('/api/device/wifi', { headers: bearer(token) })).status, 401);
  assert.equal((await req('/api/device/wifi/ack', { method: 'POST', body: { got: [] }, headers: bearer(dev.key) })).status, 200);

  // falsche Codes
  const reg2 = await req('/api/register', { method: 'POST', body: { name: 'Rater', password: 'geheimgeheim1' } });
  let last;
  for (let i = 0; i < 9; i++) last = await req('/api/eink/pair', { method: 'POST', body: { code: String(100000 + i) }, headers: bearer(reg2.json.token) });
  assert.equal(last.status, 400);
  assert.match(last.json.error, /Zu viele/);

  // abmelden
  const del = await req(`/api/eink/devices/${dev.id}`, { method: 'DELETE', headers: bearer(token) });
  assert.equal(del.status, 200, JSON.stringify(del.json));
  const gone = await req('/api/device/frame', { headers: bearer(dev.key) });
  assert.equal(gone.status, 401);
  assert.equal(gone.json.code, 'revoked');
  const poll = await req('/api/device/pair/poll', { method: 'POST', body: { id: dev.id, secret: dev.secret } });
  assert.equal(poll.json.status, 'revoked');
});

test('Server: Spielleitung sieht Geräte und kann sperren', async () => {
  const reg = await req('/api/register', { method: 'POST', body: { name: 'Leitung', password: 'geheimgeheim1' } });
  const token = reg.json.token;
  assert.equal((await req('/api/action/claimAdmin', { method: 'POST', body: { code: SETUP }, headers: bearer(token) })).status, 200);
  const dev = await pairDevice(token);
  const list = await req('/api/admin/eink', { headers: bearer(token) });
  assert.equal(list.status, 200);
  assert.ok(list.json.devices.some((x) => x.id === dev.id && x.player === 'Leitung'));
  assert.ok(!JSON.stringify(list.json).includes(dev.key));
  assert.equal((await req(`/api/admin/eink/${dev.id}`, { method: 'POST', body: { op: 'block' }, headers: bearer(token) })).status, 200);
  const b = await req('/api/device/frame', { headers: bearer(dev.key) });
  assert.equal(b.status, 403);
  assert.equal(b.json.code, 'blocked');
  await req(`/api/admin/eink/${dev.id}`, { method: 'POST', body: { op: 'unblock' }, headers: bearer(token) });
  assert.equal((await req('/api/device/frame', { headers: bearer(dev.key) })).status, 200);
  const other = await req('/api/register', { method: 'POST', body: { name: 'Normalo', password: 'geheimgeheim1' } });
  assert.equal((await req('/api/admin/eink', { headers: bearer(other.json.token) })).status, 403);
  // Firmware: ohne Bau-Ergebnis keine Datei, Manifest 404
  assert.equal((await req('/api/device/firmware', { headers: bearer(dev.key) })).status, 404);
  assert.equal((await req('/firmware/xteink-x3/manifest.json')).status, 404);
  assert.equal((await req('/vendor/esptool.js')).status, 200);
});

// ------------------------------------------------------------------ ab Firmware 1.3.2: Takt je Seite, Netzteil, Sammelabruf
test('Takt je Seite: ruhige Seiten seltener, am Netzteil öfter, feste Takte und ruhende Zeiten unverändert', () => {
  const now = Date.parse('2026-12-08T10:00:00Z');
  const handel = { phase: 'continuous' }, abends = { phase: 'closed', after: true }, zu = { phase: 'closed' };
  assert.equal(pageSecs(300, { id: 'markt', mode: 'boerse', st: handel, now }), 300, 'Kurse: wie der Modus');
  assert.equal(pageSecs(300, { id: 'meldungen', mode: 'boerse', st: handel, now }), 900);
  assert.equal(pageSecs(300, { id: 'briefing', mode: 'boerse', st: handel, now }), 1800);
  assert.equal(pageSecs(900, { id: 'firma', mode: 'akku', st: handel, now }), 900, 'Modus bleibt Obergrenze: nie kürzer');
  assert.equal(pageSecs(3600, { id: 'abend', mode: 'boerse', st: zu, now }), 3600, 'außerhalb des Handels unverändert');
  assert.equal(pageSecs(300, { id: 'markt', mode: 'boerse', st: handel, now, charging: true }), 90, 'am Netzteil alle 90 s');
  assert.equal(pageSecs(1800, { id: 'abendhandel', mode: 'boerse', st: abends, now, charging: true }), 90, 'auch im Abendhandel');
  assert.equal(pageSecs(900, { id: 'meldungen', mode: 'akku', st: handel, now, charging: true }), 300);
  assert.equal(pageSecs(3600, { id: 'markt', mode: 'boerse', st: zu, now, charging: true }), 3600, 'Netzteil nur in Handel/Abendhandel');
  assert.equal(pageSecs(900, { id: 'markt', mode: 'm15', st: handel, now, charging: true }), 900, 'feste Takte bleiben');
  assert.equal(pageSecs(1800, { id: 'briefing', mode: 'boerse', st: { ...abends, nextPreOpen: now + 10 * 60_000 }, now }), 630, 'nie über die Vorbörse hinaus');
  assert.equal(pageSecs(300, { id: 'unbekannt', mode: 'boerse', st: handel, now }), 300, 'unbekannte Seite wie live');
  for (const id of PAGE_IDS) assert.ok(PAGE_PACE[id], `Takt für ${id}`);
});

test('X-Have: Seite → ETag, Unsinn fällt weg', () => {
  // ab 1.8.0 Plätze bis 20 (MAX_ON_PAGES); frames() liest ohnehin nur die Plätze des Geräts
  const h = parseHave('2="ab12-bw-cw", 3=W/x,4="c-d",21="zu-gross",x=1,5=,6="a b"');
  assert.deepEqual([...h], [[2, '"ab12-bw-cw"'], [4, '"c-d"']]);
  assert.equal(parseHave(undefined).size, 0);
});

test('Netzteil: frische Kennwerte mit ch/us verkürzen den Takt der angezeigten Seite', () => {
  let t = Date.parse('2026-12-08T10:00:00Z');
  const g = fakeGame();
  const dv = new Devices({ game: g, now: () => t });
  const d = { id: 'd_000000000001' };
  assert.equal(dv.charging(d), false);
  dv.report(d, { diag: 'mv=4100;ch=1;us=0' });
  assert.equal(dv.charging(d), true);
  t += 16 * 60_000;
  assert.equal(dv.charging(d), false, 'alte Kennwerte zählen nicht');
  dv.report(d, { diag: 'ch=0;us=1' });
  assert.equal(dv.charging(d), true, 'USB am Rechner');
  dv.report(d, { diag: 'ch=0;us=0' });
  assert.equal(dv.charging(d), false);
});

/** Antwort des Sammelabrufs zerlegen: [{page, status, len, etag, id, body}] */
function parseBatch(buf) {
  const out = [];
  let i = 0;
  while (i < buf.length) {
    const nl = buf.indexOf(10, i);
    assert.ok(nl > i, 'Kopfzeile');
    const [page, status, len, etag, id] = buf.subarray(i, nl).toString('latin1').split(' ');
    const n = Number(len);
    out.push({ page: Number(page), status: Number(status), len: n, etag, id, body: buf.subarray(nl + 1, nl + 1 + n) });
    i = nl + 1 + n;
  }
  assert.equal(i, buf.length, 'Länge stimmt genau');
  return out;
}

test('Server: Sammelabruf (ab 1.3.2) – übrige Seiten in einer Antwort, unveränderte nur als Kopfzeile; Einzelabruf bleibt', async () => {
  // Anmelden statt registrieren (die Registrierung je Adresse ist gebremst); „Leserin“ stammt aus dem Test oben
  const login = await req('/api/login', { method: 'POST', body: { name: 'Leserin', password: 'geheimgeheim1' } });
  assert.equal(login.status, 200, JSON.stringify(login.json));
  const token = login.json.token;
  const dev = await pairDevice(token);
  assert.equal((await req('/api/eink/prefs', { method: 'PUT', body: { night: 'aus' }, headers: bearer(token) })).status, 200);
  const h = { ...bearer(dev.key), 'x-battery': '80', 'x-firmware': '1.3.2' };
  const f1 = await req('/api/device/frame?page=1&fmt=bw&rot=cw', { headers: h });
  assert.equal(f1.status, 200);
  const n = Number(f1.headers.get('x-pages'));
  assert.ok(n >= 2);
  const b1 = await req('/api/device/frames?fmt=bw&rot=cw&skip=1', { headers: h });
  assert.equal(b1.status, 200);
  assert.equal(b1.headers.get('x-page-set'), f1.headers.get('x-page-set'));
  assert.equal(b1.headers.get('x-pages'), String(n));
  const parts = parseBatch(b1.buf);
  assert.equal(parts.length, n - 1, 'alle außer der angezeigten');
  assert.equal(b1.headers.get('x-parts'), String(n - 1));
  assert.deepEqual(parts.map((x) => x.page), Array.from({ length: n - 1 }, (_, k) => k + 2));
  for (const x of parts) {
    assert.equal(x.status, 200);
    assert.equal(x.len, PLANE_BYTES);
    assert.match(x.etag, /^"[0-9a-f]+-bw-cw"$/);
    assert.ok(x.id && x.id !== 'nacht');
  }
  // dasselbe Bild wie beim Einzelabruf
  const f2 = await req('/api/device/frame?page=2&fmt=bw&rot=cw', { headers: { ...h, 'x-prefetch': '1' } });
  assert.equal(f2.headers.get('etag'), parts[0].etag);
  assert.ok(f2.buf.equals(parts[0].body), 'Sammelabruf liefert dieselben Bytes');
  // mit den ETags: alles unverändert, nur Kopfzeilen
  const have = parts.map((x) => `${x.page}=${x.etag}`).join(',');
  const b2 = await req('/api/device/frames?fmt=bw&rot=cw&skip=1', { headers: { ...h, 'x-have': have } });
  const p2 = parseBatch(b2.buf);
  assert.ok(p2.every((x) => x.status === 304 && x.len === 0), JSON.stringify(p2.map((x) => x.status)));
  assert.ok(b2.buf.length < 100 * n, 'unveränderte Seiten kosten nur eine Zeile');
  // eine geänderte Seite kommt neu, die übrigen bleiben 304
  const stale = parts.map((x, k) => `${x.page}=${k === 0 ? '"0000-bw-cw"' : x.etag}`).join(',');
  const p3 = parseBatch((await req('/api/device/frames?fmt=bw&rot=cw&skip=1', { headers: { ...h, 'x-have': stale } })).buf);
  assert.deepEqual(p3.map((x) => x.status), parts.map((_, k) => (k === 0 ? 200 : 304)));
  // Graustufen-Ebenen gehen auch; PNG nicht (Rückfall auf bw)
  const pl = parseBatch((await req('/api/device/frames?fmt=planes&rot=cw&skip=1', { headers: h })).buf);
  assert.equal(pl[0].len, 2 * PLANE_BYTES);
  assert.equal(parseBatch((await req('/api/device/frames?fmt=png&skip=1', { headers: h })).buf)[0].len, PLANE_BYTES);
  // ohne Schlüssel nichts
  assert.equal((await req('/api/device/frames?fmt=bw')).status, 401);
  // ältere Firmware: Einzelabruf mit If-None-Match unverändert
  const oh = { ...bearer(dev.key), 'x-firmware': '1.3.1' };
  const o1 = await req('/api/device/frame?page=1&fmt=bw&rot=cw', { headers: oh });
  assert.equal(o1.status, 200);
  assert.notEqual(o1.headers.get('etag'), f1.headers.get('etag'), 'ohne Zustandsfeld (erst ab 1.3.2) ein anderes Bild');
  const old = await req('/api/device/frame?page=1&fmt=bw&rot=cw', { headers: { ...oh, 'if-none-match': o1.headers.get('etag') } });
  assert.equal(old.status, 304);
  // X-Acts: Wirkung je Tastendruck landet an den Rohdaten derselben Meldung
  const ka = await req('/api/device/frame?page=1&fmt=bw&rot=cw', { headers: { ...h, 'x-keys': 'N2942/5/4095/6/0/4', 'x-acts': 'N/S/F/3120/2942/5,N/D/-/2/-1/-1', 'x-wake': 'button' } });
  assert.equal(ka.status, 200);
  const st = await req('/api/eink', { headers: bearer(token) });
  const dv = st.json.devices.find((x) => x.id === dev.id);
  assert.match(dv.diag.keys.at(-1).w, /^Weiter, kurz – aus dem Flash in 3,1 s$/);
  assert.equal(dv.diag.acts[0].text, 'verworfen: Warteschlange voll (2×)');
  assert.equal(dv.power.state, 'wach');
});

test('X-Acts: Wirkung je Tastendruck lesen und als Text', () => {
  const a = parseActs('N/S/F/3120/2942/5, P/Q/A/450/-1/-1,W/W/N/7800/-1/-1,N/D/-/2/-1/-1,N/B/-/1/-1/-1,X/S/F/1/1/1,N/S/F/1/1');
  assert.equal(a.length, 5, 'Unsinn fällt weg');
  assert.deepEqual(a[0], { a: 'N', how: 'S', src: 'F', ms: 3120, l1: 2942, l2: 5 });
  assert.equal(actText(a[0]), 'Weiter, kurz – aus dem Flash in 3,1 s');
  assert.equal(actText(a[1]), 'Zurück, gemerkt (während Laden/Zeichnen) – alte Kopie aus dem Flash, dann Netz in 0,5 s');
  assert.equal(actText(a[2]), 'Wecken, weckt – aus dem Netz in 7,8 s');
  assert.equal(actText(a[3]), 'verworfen: Warteschlange voll (2×)');
  assert.equal(actText(a[4]), 'verworfen: Entprellen (1×)');
  assert.equal(actText({ a: 'N', how: 'Q', src: 'Z', ms: 0 }), 'Weiter, gemerkt (während Laden/Zeichnen) – übersprungen');
});
