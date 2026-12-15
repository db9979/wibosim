// Infomonitor: Akku schonen. Modus „Akku schonen“ und Nachtruhe (Wochenende, Feiertag, über Mitternacht, Vorbörse),
// Nachtbild in der Ruhezeit (Firmware 1.2.0 mit X-Wake und ältere ohne), nur bei echter Änderung neu zeichnen (304 bei
// unwesentlicher Änderung, Höchstalter, Band/Akku/Seite zählen immer), Akku-Prognose (Entladen, Laden), neue Seiten
// Morgen-Briefing und Abendbilanz, Einstellungen mit Fehlwerten, Seitenwahl ohne automatisches Einschalten.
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
const {
  Devices, refreshSecs, urgentSecs, nightWindow, nightOf, nightKey, material, batteryForecast, DEFAULT_PAGES, REFRESH_MODES,
  MAX_AGE_TRADING, MAX_AGE_QUIET, BATT_DAYS,
} = await import('./eink/devices.js');
const { buildModel, withNotes, pageSvg, PAGE_IDS, OPTIONAL_PAGES, NIGHT_PAGE } = await import('./eink/pages.js');
const { renderAll, FRAME_BYTES } = await import('./eink/render.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const TZ = 'Europe/Berlin';
const at = (s) => Date.parse(s);
const H = 3600;
/** Börsenzustand wie Clock.state: geschlossen mit nächster Vorbörse */
const closed = (nextPreOpen, extra = {}) => ({ phase: 'closed', nextPreOpen, ...extra });

// ------------------------------------------------------------------ Taktung „Akku schonen“
test('Akku schonen: Handel 15 Min., abends stündlich, nachts bis zur Vorbörse, Wochenende und Feiertag 8/13/18 Uhr', () => {
  assert.ok(Object.hasOwn(REFRESH_MODES, 'akku'));
  const wedPre = at('2026-12-09T08:00:00+01:00');
  assert.equal(refreshSecs('akku', { phase: 'continuous', nextPreOpen: wedPre }, at('2026-12-08T10:00:00+01:00'), TZ), 900, 'Handel');
  assert.equal(refreshSecs('akku', { phase: 'preopen', nextPreOpen: wedPre }, at('2026-12-08T08:30:00+01:00'), TZ), 900, 'Vorbörse zählt als Handel');
  assert.equal(refreshSecs('akku', closed(wedPre), at('2026-12-08T19:00:00+01:00'), TZ), H, 'Dienstagabend stündlich');
  assert.equal(refreshSecs('akku', closed(wedPre), at('2026-12-08T22:10:00+01:00'), TZ), (wedPre - at('2026-12-08T22:10:00+01:00')) / 1000 + 30, 'nachts bis zur Vorbörse (+30 s)');
  assert.equal(refreshSecs('akku', closed(wedPre), at('2026-12-09T02:00:00+01:00'), TZ), 6 * H + 30, 'nach Mitternacht ebenso');
  // Wochenende: Freitagnacht → Samstag 8 Uhr, dann 13 und 18 Uhr, Sonntagabend → Montag Vorbörse
  const monPre = at('2026-12-14T08:00:00+01:00');
  assert.equal(refreshSecs('akku', closed(monPre), at('2026-12-11T23:00:00+01:00'), TZ), 9 * H, 'Freitag 23 Uhr → Samstag 8 Uhr');
  assert.equal(refreshSecs('akku', closed(monPre), at('2026-12-12T10:00:00+01:00'), TZ), 3 * H, 'Samstag 10 Uhr → 13 Uhr');
  assert.equal(refreshSecs('akku', closed(monPre), at('2026-12-12T18:30:00+01:00'), TZ), 13.5 * H, 'Samstag 18:30 → Sonntag 8 Uhr');
  assert.equal(refreshSecs('akku', closed(monPre), at('2026-12-13T19:00:00+01:00'), TZ), 13 * H + 30, 'Sonntagabend → Montag Vorbörse');
  // Feiertag: 1. Weihnachtstag 2026 ist ein Freitag (Handelstag ausgesetzt)
  const xmasNext = at('2026-12-28T08:00:00+01:00');
  assert.equal(refreshSecs('akku', closed(xmasNext), at('2026-12-25T09:00:00+01:00'), TZ), 4 * H, '25.12. 9 Uhr → 13 Uhr');
  assert.equal(refreshSecs('akku', closed(xmasNext), at('2026-12-24T23:00:00+01:00'), TZ), 9 * H, 'Heiligabend 23 Uhr → Feiertag 8 Uhr');
  // eilige Benachrichtigungen verkürzen auch hier auf 5 Minuten (Handel und Abendhandel)
  assert.equal(urgentSecs(900, { phase: 'continuous' }, true), 300);
  assert.equal(urgentSecs(H, { phase: 'closed', after: 'evening' }, true), 300);
  assert.equal(urgentSecs(9 * H, { phase: 'closed' }, true), 9 * H, 'nachts ohne Handel nicht');
});

// ------------------------------------------------------------------ Nachtruhe
test('Nachtruhe: Vorgabe 22–7, über Mitternacht, eigene Zeiten, aus; Takt bis Ruhe-Ende, höchstens bis zur Vorbörse', () => {
  assert.deepEqual(nightOf({}), { from: 22, to: 7 }, 'Vorgabe');
  assert.equal(nightOf({ night: false }), null);
  assert.deepEqual(nightOf({ night: { from: 1, to: 5 } }), { from: 1, to: 5 });
  assert.equal(nightKey({ from: 23, to: 6 }), '23-6');
  assert.equal(nightKey({ from: 1, to: 5 }), 'eigene');
  assert.equal(nightKey(null), 'aus');
  const n = { from: 22, to: 7 };
  const late = nightWindow(n, at('2026-12-08T23:30:00+01:00'), TZ);
  assert.equal(late.on, true);
  assert.equal(late.end, at('2026-12-09T07:00:00+01:00'), 'Ende am nächsten Morgen');
  assert.equal(late.label, 'Nachtruhe bis 7:00');
  assert.equal(nightWindow(n, at('2026-12-09T03:00:00+01:00'), TZ).end, at('2026-12-09T07:00:00+01:00'), 'nach Mitternacht: Ende am selben Tag');
  assert.equal(nightWindow(n, at('2026-12-09T07:00:00+01:00'), TZ).on, false, '7:00 ist schon wach');
  assert.equal(nightWindow(n, at('2026-12-08T21:59:00+01:00'), TZ).on, false);
  assert.equal(nightWindow({ from: 1, to: 5 }, at('2026-12-09T02:00:00+01:00'), TZ).on, true, 'ohne Mitternacht');
  assert.equal(nightWindow({ from: 1, to: 5 }, at('2026-12-09T05:30:00+01:00'), TZ).on, false);
  assert.equal(nightWindow({ from: 4, to: 4 }, at('2026-12-09T04:30:00+01:00'), TZ).on, false, 'gleich = aus');
  // Sommerzeit: Ende in Ortszeit
  assert.equal(nightWindow(n, at('2026-07-08T23:00:00+02:00'), TZ).end, at('2026-07-09T07:00:00+02:00'));

  const wedPre = at('2026-12-09T08:00:00+01:00');
  const t = at('2026-12-08T23:30:00+01:00');
  for (const mode of ['boerse', 'm15', 'h1']) assert.equal(refreshSecs(mode, closed(wedPre), t, TZ, n), 7.5 * H, `${mode}: bis 7 Uhr`);
  assert.equal(refreshSecs('akku', closed(wedPre), t, TZ, n), 8.5 * H + 30, 'Akku: erst zur Vorbörse (kein extra Bild um 7)');
  assert.equal(refreshSecs('boerse', closed(wedPre), t, TZ, { from: 22, to: 10 }), 8.5 * H + 30, 'Ruhe bis 10 Uhr: trotzdem zur Vorbörse');
  assert.equal(refreshSecs('boerse', closed(wedPre), t, TZ, null), H, 'ohne Nachtruhe wie bisher (stündlich)');
  // Freitagnacht mit Akku schonen: Samstag 8 Uhr (nach Ruhe-Ende 7 Uhr)
  const monPre = at('2026-12-14T08:00:00+01:00');
  assert.equal(refreshSecs('akku', closed(monPre), at('2026-12-11T23:00:00+01:00'), TZ, n), 9 * H);
  assert.equal(refreshSecs('boerse', closed(monPre), at('2026-12-11T23:00:00+01:00'), TZ, n), 8 * H, 'Börsenzeit: Samstag 7 Uhr');
  // Handel in der Ruhezeit (eigene Zeiten bis in die Börsenzeit): trotzdem Ruhe, aber nie über die Vorbörse hinaus
  assert.equal(refreshSecs('boerse', { phase: 'continuous', nextPreOpen: wedPre }, at('2026-12-08T09:30:00+01:00'), TZ, { from: 9, to: 11 }), 1.5 * H);
});

// ------------------------------------------------------------------ Wesentliche Änderung
test('Wesentliche Änderung: Kurse und Depot erst ab 0,1 %, Uhrzeit nie, Band/Akku/Seite/Update immer', () => {
  const base = {
    id: 'markt', head: 'Markt & Depot', foot: { index: 1, count: 5, battery: 60, wifi: 'WLAN gut', update: null },
    data: { status: 'Handel bis 17:30', value: 10_000, change: 0.52, line: [9990, 10_000, 10_010], equity: 100_000, dayEur: 1200, dayPct: 1.21, movers: [{ sym: 'ABC', ch: 1.2 }], clock: 'Di 10:00' },
  };
  const mod = (f) => { const m = structuredClone(base); f(m); return m; };
  assert.equal(material(base, mod((m) => { m.data.equity = 100_080; m.data.dayEur = 1280; })), false, 'Depot +0,08 %');
  assert.equal(material(base, mod((m) => { m.data.equity = 100_200; m.data.dayEur = 1400; })), true, 'Depot +0,2 %');
  assert.equal(material(base, mod((m) => { m.data.change = 0.58; m.data.dayPct = 1.28; })), false, 'Prozente < 0,1 Punkte');
  assert.equal(material(base, mod((m) => { m.data.movers[0].ch = 1.4; })), true, 'Bewegung 0,2 Punkte');
  assert.equal(material(base, mod((m) => { m.data.value = 10_005; })), false, 'Index +0,05 %');
  assert.equal(material(base, mod((m) => { m.data.line = [9990, 10_000, 10_010, 10_012]; })), false, 'ein Punkt mehr im Verlauf, kaum Bewegung');
  assert.equal(material(base, mod((m) => { m.data.line = [9990, 10_000, 10_010, 10_090]; })), true, 'Verlauf springt');
  assert.equal(material(base, mod((m) => { m.data.clock = 'Di 10:05'; m.foot.wifi = 'WLAN mittel'; })), false, 'Uhrzeit und WLAN nie');
  assert.equal(material(base, mod((m) => { m.data.status = 'Schlussauktion'; })), true, 'Texte immer');
  assert.equal(material(base, mod((m) => { m.band = { id: 'n1', title: 'Order ausgeführt' }; })), true, 'Band');
  assert.equal(material(base, mod((m) => { m.foot.battery = 55; })), true, 'Akkustufe');
  assert.equal(material(base, mod((m) => { m.foot.update = 'Update 1.2.0 wird installiert'; })), true, 'Update-Hinweis');
  assert.equal(material(base, mod((m) => { m.foot.index = 2; })), true, 'Seitenwechsel');
  assert.equal(material(base, mod((m) => { m.id = 'merkliste'; })), true);
  assert.equal(material(base, mod((m) => { m.data.movers.push({ sym: 'XYZ', ch: 0.1 }); })), true, 'neue Zeile');
});

// ------------------------------------------------------------------ Akku-Prognose
test('Akku-Prognose: lineare Schätzung über das Entladen, Laden beginnt neu, erst ab genug Daten', () => {
  const t0 = Math.floor(at('2026-12-01T00:00:00Z') / 60_000);
  const now = (m) => (t0 + m) * 60_000;
  assert.match(batteryForecast([], now(0)).text, /nach ein paar Tagen/);
  // 100 % → 80 % in 4 Tagen (5 %/Tag) → 80 % reichen 16 Tage
  const dis = Array.from({ length: 97 }, (_, i) => [t0 + i * 60, Math.round(100 - (20 * i) / 96)]);
  const f = batteryForecast(dis, now(96 * 60));
  assert.ok(Math.abs(f.days - 16) < 1, `etwa 16 Tage, war ${f.days}`);
  assert.equal(f.text, 'reicht noch etwa 2 Wochen');
  // erst einen Tag Daten: noch keine Prognose
  assert.match(batteryForecast(dis.slice(0, 25), now(24 * 60)).text, /nach ein paar Tagen/);
  // geladen: 40 % → 100 %, danach nur einen Tag → neue Phase, noch keine Prognose
  const charged = [...dis.map(([m, p]) => [m, p - 60]), [t0 + 97 * 60, 70], [t0 + 98 * 60, 100], ...Array.from({ length: 24 }, (_, i) => [t0 + (99 + i) * 60, 100 - Math.floor(i / 8)])];
  assert.match(batteryForecast(charged, now(130 * 60)).text, /nach ein paar Tagen/, 'nach dem Laden neu messen');
  assert.equal(batteryForecast(charged.slice(0, 99), now(98 * 60 + 30)).text, 'wird geladen', 'gerade geladen');
  // nach dem Laden wieder 3 Tage Entladen: Prognose nur aus der neuen Phase (2 %/Tag → 47 Tage ≈ 7 Wochen)
  const after = [...charged.slice(0, 99), ...Array.from({ length: 73 }, (_, i) => [t0 + (99 + i) * 60, Math.round(100 - (6 * i) / 72)])];
  const g = batteryForecast(after, now(171 * 60));
  assert.ok(g.perDay > 1.6 && g.perDay < 2.4, `2 %/Tag, war ${g.perDay}`);
  assert.match(g.text, /Wochen/);
  // kaum Verbrauch über eine Woche
  const flat = Array.from({ length: 8 * 24 }, (_, i) => [t0 + i * 60, i < 100 ? 90 : 89]);
  assert.equal(batteryForecast(flat, now(8 * 24 * 60)).text, 'reicht noch viele Monate');
  // Schwankung um einen Punkt beendet die Entladephase nicht
  const jitter = dis.map(([m, p], i) => [m, i % 10 === 5 ? p + 1 : p]);
  assert.ok(Math.abs(batteryForecast(jitter, now(96 * 60)).days - 16) < 1.5);
});

// ------------------------------------------------------------------ mit echtem Spiel
async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkakku-'));
  const g = new Game({ store: new Store(dir), now: () => Date.now(), sendTo: () => {} });
  const clk = { t: at('2026-12-08T10:00:00+01:00') };
  const dv = g.eink = new Devices({ game: g, now: () => clk.t });
  const p = (await g.register({ name: 'Nachteule', password: 'geheim123' })).player;
  p.inbox = [];
  const syms = g.listed().filter((s) => s.kind === 'stock').slice(0, 7);
  p.positions = { [syms[0].symbol]: { qty: 400, avgCost: syms[0].last }, [syms[1].symbol]: { qty: -20, avgCost: syms[1].last } };
  p.watch = syms.slice(1, 7).map((s) => s.symbol);
  const a = dv.start({ model: 'X3', fw: '1.2.0' });
  const d = dv.byId.get(dv.pair(p, a.code).id);
  return { g, dv, d, p, clk, syms };
}

test('Akku-Verlauf am Gerät: höchstens ein Punkt je Stunde, 30 Tage, Prognose in der Geräteliste', async () => {
  const { dv, d, p, clk } = await setup();
  for (let i = 0; i < 40 * 24 * 4; i++) { dv.report(d, { battery: String(100 - Math.floor(i / 80)) }); clk.t += 15 * 60_000; }
  assert.ok(d.bh.length <= BATT_DAYS * 24 + 2, `höchstens ${BATT_DAYS} Tage stündlich, waren ${d.bh.length}`);
  assert.ok(d.bh.every((x, i) => i === 0 || x[0] - d.bh[i - 1][0] >= 60), 'ein Punkt je Stunde');
  assert.ok(d.bh.at(-1)[0] - d.bh[0][0] <= BATT_DAYS * 1440);
  const v = dv.state(p).devices[0];
  assert.match(v.forecast.text, /reicht noch etwa/);
  assert.ok(!JSON.stringify(dv.state(p)).includes('"bh"'), 'Verlauf selbst geht nicht an den Browser');
  const dg = dv.diag();
  assert.equal(dg.akku.mitPrognose, 1);
  assert.ok(dg.akku.medianTage > 0);
  assert.ok(!JSON.stringify(dg).includes(d.id) && !JSON.stringify(dg).includes('Nachteule'), 'Diagnose ohne Gerät und Spieler');
});

test('Nachtbild: in der Ruhezeit von selbst → Tagesfazit (wählbar: Briefing) mit „Nachtruhe bis 7:00“, per Taste die Seite; ältere Firmware nur Seite 1', async () => {
  const { dv, d, p, clk } = await setup();
  dv.setPrefs(p, { pages: ['markt', 'merkliste'], mode: 'boerse' });
  clk.t = at('2026-12-08T23:30:00+01:00');
  const n = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' });
  assert.equal(n.pageId, 'nacht');
  assert.ok(n.body, 'Bild');
  assert.equal(n.page, 1, 'Seitenzählung des Geräts bleibt');
  assert.equal(n.pages, 2);
  assert.ok(n.rest > 0 && n.rest === n.refresh, 'X-Rest = Sekunden bis Ruhe-Ende');
  assert.ok(n.refresh <= 7.5 * H + 30 && n.refresh >= 60);
  const m = withNotes(dv.g, p, NIGHT_PAGE, { now: clk.t, rest: 'Nachtruhe bis 7:00', count: 0 });
  const svg = pageSvg(m, '23:30');
  assert.match(svg, /Nachtruhe bis 7:00/);
  assert.match(svg, /Tagesfazit/, 'ab Werk das Tagesfazit');
  assert.ok(!svg.includes('<circle'), 'keine Seitenpunkte im Nachtbild');
  p.eink.view = { ...(p.eink.view ?? {}), night: 'briefing' };
  const sb = pageSvg(withNotes(dv.g, p, NIGHT_PAGE, { now: clk.t, rest: 'Nachtruhe bis 7:00', count: 0 }), '23:30');
  assert.match(sb, /Morgen-Briefing/, 'gewählt: Morgen-Briefing');
  assert.match(sb, /Nachtruhe bis 7:00/);
  assert.ok(!sb.includes('<circle'));
  delete p.eink.view.night;
  // per Taste geweckt: gewählte Seite, trotzdem Schlaf bis zum Ende der Ruhe
  const b = dv.frame(d, p, { page: 2, fmt: 'bw', wake: 'button' });
  assert.equal(b.pageId, 'merkliste');
  assert.equal(b.refresh, n.refresh);
  assert.equal(b.rest, b.refresh);
  // ältere Firmware (kein X-Wake): Seite 1 wird Nachtbild, andere Seiten bleiben
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw' }).pageId, 'nacht');
  assert.equal(dv.frame(d, p, { page: 2, fmt: 'bw' }).pageId, 'merkliste');
  // unverändert in der Nacht: 304
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer', etag: n.etag }).body, null);
  // eilige Meldung ändert nachts nichts am Schlaf
  dv.g.notify(p.id, { kind: 'margin', title: 'Margin Call', text: 'Bitte nachschießen.' });
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' }).refresh, n.refresh - 0);
  // Morgen: normale Seite, kein X-Rest
  clk.t = at('2026-12-09T07:00:30+01:00');
  const mo = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' });
  assert.equal(mo.pageId, 'markt');
  assert.equal(mo.rest, null);
  // Nachtruhe aus: auch nachts normale Seiten
  dv.setPrefs(p, { night: 'aus' });
  clk.t = at('2026-12-09T23:30:00+01:00');
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' }).pageId, 'markt');
  // Vorschau des Nachtbilds
  assert.ok(dv.preview(p, 'nacht').png.length > 1000);
});

test('Nur bei echter Änderung neu zeichnen: 304 bei kleiner Änderung, Höchstalter, Band und Akku zählen', async () => {
  const { dv, d, p, clk, g } = await setup();
  clk.t = Date.now();   // Benachrichtigungen tragen die echte Uhrzeit
  dv.setPrefs(p, { pages: ['markt', 'abend'], night: 'aus' });
  const quiet = { phase: 'closed', nextPreOpen: clk.t + 20 * H };
  g.clock.state = () => quiet;
  d.battery = 62;
  const f0 = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' });
  assert.ok(f0.body);
  // Depot +10 € (< 0,1 %): neuer Inhalt, aber unwesentlich → 304 mit dem ETag des angezeigten Bilds
  p.cash += 10;
  clk.t += 21_000;
  const f1 = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer', etag: f0.etag });
  assert.equal(f1.body, null, 'unwesentlich');
  assert.equal(f1.etag, f0.etag);
  assert.ok(dv.stats.softNotModified >= 1);
  // Höchstalter außerhalb des Handels
  clk.t += MAX_AGE_QUIET;
  const f2 = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer', etag: f0.etag });
  assert.ok(f2.body, 'nach dem Höchstalter neu');
  assert.notEqual(f2.etag, f0.etag);
  // im Handel höchstens 30 Minuten
  g.clock.state = () => ({ phase: 'continuous', nextPreOpen: clk.t + 20 * H });
  p.cash += 10;
  clk.t += 21_000;
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw', etag: f2.etag }).body, null);
  clk.t += MAX_AGE_TRADING;
  p.cash += 10;
  assert.ok(dv.frame(d, p, { page: 1, fmt: 'bw', etag: f2.etag }).body, 'Handel: spätestens nach 30 Minuten');
  g.clock.state = () => quiet;
  const f3 = dv.frame(d, p, { page: 1, fmt: 'bw' });
  // Depot +2 % → sofort neu
  p.cash += 2_000_000;
  clk.t += 21_000;
  const f4 = dv.frame(d, p, { page: 1, fmt: 'bw', etag: f3.etag });
  assert.ok(f4.body, 'wesentlich');
  // Akkustufe
  d.battery = 40;
  clk.t += 21_000;
  assert.ok(dv.frame(d, p, { page: 1, fmt: 'bw', etag: f4.etag }).body, 'Akkustufe');
  const f5 = dv.frame(d, p, { page: 1, fmt: 'bw' });
  // Benachrichtigung: seit 0.133.1 kein Band mehr über den Seiten; eine eilige Meldung kommt einmal als eigene Seite
  // (noteAuto), Seitenzahl und Seitenliste bleiben, danach ist die Seite wieder unverändert
  g.notify(p.id, { kind: 'alert', title: 'Kursalarm ABC', text: 'über 12 €' });
  clk.t += 1000;
  const fn = dv.frame(d, p, { page: 1, fmt: 'bw', etag: f5.etag });
  assert.deepEqual([fn.pageId, fn.page, fn.pages, !!fn.body], ['benachrichtigungen', 1, 2, true]);
  clk.t += 1000;
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw', etag: f5.etag }).body === null, true, 'kein Band');
  // andere Seite: eigenes ETag
  assert.ok(dv.frame(d, p, { page: 2, fmt: 'bw', etag: f5.etag }).body, 'andere Seite');
});

test('Seiten-Zwischenspeicher: Vorausrendern, X-Prefetch gilt nicht als angezeigt, X-Page-Set, Renderzeit je Seite', async () => {
  const { dv, d, p, clk, g } = await setup();
  clk.t = Date.now();
  g.clock.state = () => ({ phase: 'closed', nextPreOpen: clk.t + 20 * H });
  dv.setPrefs(p, { pages: ['markt', 'merkliste', 'abend'], night: 'aus' });
  d.fw = '1.2.0';
  const f1 = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' });
  assert.match(f1.pageSet, /^[0-9a-f]{8}$/);
  // die übrigen Seiten rendert der Server im Hintergrund voraus
  const r0 = dv.stats.renders;
  // warten, bis das Vorausrendern fertig ist (unter Last dauert ein Bild länger als ein paar Millisekunden)
  for (let i = 0; i < 400 && dv.pre.has(p.id); i++) await new Promise((r) => setTimeout(r, 25));
  assert.equal(dv.stats.renders - r0, 2, 'Seiten 2 und 3 vorausgerendert');
  assert.equal(dv.stats.prerenders, 2);
  // Abruf für den Zwischenspeicher: kein neues Rendern, zählt nicht als angezeigte Seite, Benachrichtigung bleibt ungezeigt
  g.notify(p.id, { kind: 'alert', title: 'Kursalarm XYZ', text: 'unter 5 €' });
  const r1 = dv.stats.renders;
  const f2 = dv.frame(d, p, { page: 2, fmt: 'bw', wake: 'timer', prefetch: true });
  assert.ok(f2.body);
  assert.equal(d.lastPage, 1, 'zuletzt angezeigt bleibt Seite 1');
  assert.equal(dv.stats.prefetches, 1);
  assert.ok((p.einkNotes ?? []).every((x) => !x.shown), 'nicht als gezeigt markiert');
  assert.ok(dv.stats.renders - r1 <= 1, 'höchstens neu wegen der Meldung');
  // kein Vorausrendern aus einem Prefetch heraus, für ältere Firmware oder für das Nachtbild
  const pr0 = dv.stats.prerenders;
  d.fw = '1.1.2';
  clk.t += 25_000;
  dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(dv.stats.prerenders, pr0, 'Firmware 1.1.2 holt nur eine Seite');
  // Kennung der Seitenauswahl ändert sich mit Auswahl und Reihenfolge
  dv.setPrefs(p, { pages: ['merkliste', 'markt', 'abend'] });
  const f3 = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.notEqual(f3.pageSet, f1.pageSet);
  dv.setPrefs(p, { pages: ['markt', 'merkliste', 'abend'] });
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw' }).pageSet, f1.pageSet);
  // Admin-Kennzahlen: Renderzeit je Seite
  const rp = dv.diag().renderPages;
  for (const id of ['markt', 'merkliste', 'abend']) {
    assert.ok(rp[id]?.n >= 1, id);
    assert.ok(Number.isFinite(rp[id].avgMs) && rp[id].maxMs >= rp[id].avgMs);
  }
});

test('Neue Seiten: Morgen-Briefing und Abendbilanz rendern; zuschaltbar, nicht automatisch an', async () => {
  const { g, dv, p, clk, syms } = await setup();
  assert.ok(PAGE_IDS.includes('briefing') && PAGE_IDS.includes('abend'));
  assert.deepEqual(OPTIONAL_PAGES.slice().sort(), ['abend', 'abendhandel', 'battle', 'bedienung', 'benachrichtigungen', 'boersennews', 'briefing', 'chef', 'depotdetail', 'gesten', 'gross', 'konjunktur', 'kurse', 'politik', 'rangliste', 'steckbrief', 'termine', 'woche', 'zeitung', 'abstimmung', 'berichtssaison', 'orders', 'kampagne', 'karte', 'saison', 'freunde', 'begriff', 'bilder', 'einladung', 'tipps', 'freigabe', 'countdown'].sort());
  for (const x of OPTIONAL_PAGES) assert.ok(!DEFAULT_PAGES.includes(x));
  g.news = [{ title: `${syms[0].name}: Ausblick angehoben`, ts: clk.t - H * 1000, symbol: syms[0].symbol, source: 'Ad-hoc' }];
  g.market.phase = 'closed';
  g.market.lastCloseAt = clk.t - 2 * H * 1000;
  const b = buildModel(g, p, 'briefing', { now: clk.t, index: 1, count: 2, battery: 70 });
  assert.equal(b.head, 'Morgen-Briefing');
  assert.equal(b.data.rows[0].sym, syms[0].symbol, 'Depot zuerst (größte Position)');
  assert.ok(b.data.rows.length <= 5 && b.data.more >= 1);
  assert.ok(b.data.rows.every((r) => ['Ind.', 'Schluss'].includes(r.tag)), 'vorbörslich gekennzeichnet');
  assert.equal(b.data.news?.title, `${syms[0].name}: Ausblick angehoben`);
  assert.match(b.data.news.meta, /Ad-hoc · eigener Wert/);
  const bs = pageSvg(b, '06:50');
  assert.match(bs, /Deine Werte vorbörslich/);
  assert.match(bs, /Seit Börsenschluss/);
  let r = renderAll(bs);
  assert.equal(r.gray2.length, FRAME_BYTES);
  const a = buildModel(g, p, 'abend', { now: at('2026-12-08T19:00:00+01:00'), index: 2, count: 2, memo: () => 3 });
  assert.equal(a.head, 'Abendbilanz');
  assert.ok(Number.isFinite(a.data.dayEur) && Number.isFinite(a.data.ret));
  assert.ok(a.data.best && a.data.worst, 'beste und schwächste Position');
  assert.ok(a.data.best.eur >= a.data.worst.eur);
  assert.ok(a.data.quests && Number.isFinite(a.data.quests.xp));
  const as = pageSvg(a, '19:00');
  assert.match(as, /Dein Tag/);
  assert.match(as, /BESTE POSITION/);
  assert.match(as, /Tagesaufgaben/);
  r = renderAll(as);
  assert.ok(r.levels.slice(528 * 120, 528 * 170).some((v) => v === 0), 'große Zahl gezeichnet');
  // bestehende Auswahl (gespeichert mit den Seiten bis „Benachrichtigungen“): neue Seiten bleiben aus
  const old = { id: 'alt', eink: { pages: ['markt', 'merkliste'], known: ['markt', 'meldungen', 'firma', 'aufgaben', 'merkliste', 'benachrichtigungen'] } };
  assert.deepEqual(dv.prefs(old).pages, ['markt', 'merkliste']);
  assert.deepEqual(dv.prefs({ id: 'neu' }).pages, DEFAULT_PAGES);
  // zuschalten geht
  assert.deepEqual(dv.setPrefs(p, { pages: ['briefing', 'markt', 'abend'] }).pages, ['briefing', 'markt', 'abend']);
});

test('Einstellungen: Nachtruhe und Modus mit Fehlwerten', async () => {
  const { dv, p } = await setup();
  assert.equal(dv.prefs(p).nightKey, '22-7', 'Vorgabe');
  assert.equal(dv.setPrefs(p, { night: '23-6' }).nightKey, '23-6');
  assert.deepEqual(dv.setPrefs(p, { night: { from: 21, to: 6 } }).night, { from: 21, to: 6 });
  assert.equal(dv.prefs(p).nightKey, 'eigene');
  assert.deepEqual(dv.setPrefs(p, { night: { from: '0', to: '5' } }).night, { from: 0, to: 5 }, 'Zahlen als Text');
  assert.equal(dv.setPrefs(p, { night: 'aus' }).night, null);
  assert.equal(dv.prefs(p).nightKey, 'aus');
  for (const bad of ['nachts', { from: 25, to: 3 }, { from: 5, to: 5 }, { from: 1.5, to: 6 }, { from: -1, to: 6 }, { from: 'x', to: 6 }, [22, 7], 7]) {
    assert.throws(() => dv.setPrefs(p, { night: bad }), /Nachtruhe/, JSON.stringify(bad));
  }
  assert.equal(dv.prefs(p).nightKey, 'aus', 'Fehlwert ändert nichts');
  assert.throws(() => dv.setPrefs(p, { mode: 'turbo' }), /Unbekannte Aktualisierung/);
  assert.equal(dv.setPrefs(p, { mode: 'akku' }).mode, 'akku');
  const st = dv.state(p);
  assert.ok(st.nights.aus && st.nights['22-7'] && st.nights.eigene);
  assert.equal(st.modes.akku, 'Akku schonen');
});

test('An/aus im Spiel: an bis zum angekündigten Abruf (+15 Min.), Nachtruhe mit Ende, danach „meldet sich nicht“', async () => {
  const { dv, d, p, clk } = await setup();
  assert.equal(dv.state(p).devices[0].power.state, null, 'vor dem ersten Abruf keine Aussage');
  dv.setPrefs(p, { pages: ['markt'], mode: 'boerse', night: 'aus' });
  clk.t = at('2026-12-08T10:00:00+01:00');
  dv.report(d, { battery: '80' });
  const f = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' });
  let v = dv.state(p).devices[0].power;
  assert.equal(v.state, 'wach', 'ab 1.3.2: kurz nach dem Abruf wach');
  assert.match(v.text, /^wach \(seit \d\d:\d\d:\d\d\) · Tasten bereit$/);
  clk.t += 20_000;
  v = dv.state(p).devices[0].power;
  assert.equal(v.state, 'an');
  assert.match(v.text, /^an · schläft – nächster Abruf um \d\d:\d\d$/);
  dv.report(d, { battery: '80', wake: 'button' });
  assert.equal(dv.state(p).devices[0].power.state, 'wach', 'nach Tastendruck 30 s wach');
  clk.t += 50_000;
  assert.equal(dv.state(p).devices[0].power.state, 'an');
  clk.t -= 70_000;
  clk.t += f.refresh * 1000 + 10 * 60_000;
  assert.equal(dv.state(p).devices[0].power.state, 'an', 'Spielraum für WLAN-Versuche');
  clk.t += 6 * 60_000;
  v = dv.state(p).devices[0].power;
  assert.equal(v.state, 'still');
  assert.match(v.text, /ausgeschaltet/);
  // Nachtruhe: an bis zum Ende der Ruhe
  dv.setPrefs(p, { night: '22-7' });
  clk.t = at('2026-12-08T23:30:00+01:00');
  dv.report(d, { battery: '79' });
  dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' });
  clk.t += 50_000;
  v = dv.state(p).devices[0].power;
  assert.equal(v.state, 'nachtruhe');
  assert.match(v.text, /^an · schläft, Nachtruhe bis \d\d:\d\d$/);
  assert.equal(d.restTo, d.nextAt, "Ruhe-Ende = nächster Abruf");
  // vorausgeholte Seiten ändern die Ankündigung nicht
  const next = d.nextAt;
  clk.t += 1000;
  dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer', prefetch: true });
  assert.equal(d.nextAt, next);
});

test('Fester Takt (alle 15 Minuten): jeder Abruf ein neues Bild mit Abrufzeit, auch wenn sich nichts ändert', async () => {
  const { dv, d, p, clk, g } = await setup();
  clk.t = at('2026-12-06T14:00:00+01:00');   // Sonntag, Markt zu
  g.clock.state = () => ({ phase: 'closed', nextPreOpen: clk.t + 40 * H });
  dv.setPrefs(p, { pages: ['markt'], mode: 'm15', night: 'aus' });
  const f0 = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' });
  assert.ok(f0.body);
  clk.t += 15 * 60_000;
  const f1 = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer', etag: f0.etag });
  assert.ok(f1.body, 'neues Bild trotz gleichem Inhalt');
  assert.notEqual(f1.etag, f0.etag);
  // gleiche Minute (Abruf wiederholt): kein neues Bild
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer', etag: f1.etag }).body, null);
  // „Nach Börsenzeit“ spart weiter: gleicher Inhalt → 304
  dv.setPrefs(p, { mode: 'boerse' });
  const b0 = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' });
  clk.t += 60 * 60_000;
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer', etag: b0.etag }).body, null);
});
