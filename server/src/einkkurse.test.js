// Infomonitor, Seite Kurse und Großanzeige: Zeitachse im Tageschart, „Verlauf ab“ bei fehlenden Kerzen, Abendhandel
// rechts der Schluss-Marke, Wochenendhandel, Morgen-Modus mit Eröffnungslücke, eine klare Kurszeile und Beschriftungen,
// die im Inhaltsbereich bleiben (nicht in Fußzeile oder QR-Code).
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
const { Devices } = await import('./eink/devices.js');
const { withNotes, pageSvg } = await import('./eink/pages.js');
const { setViewPrefs, rememberBase, chartOf, dayFrame, qrBlock } = await import('./eink/livepages.js');
const { W } = await import('./eink/render.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const at = (s) => Date.parse(s);
const MIN = 60_000, H = 3_600_000;
const OPEN = at('2026-12-09T09:00:00+01:00'), CLOSE = at('2026-12-09T17:30:40+01:00');   // Ende der Schlussauktion
const EVE = at('2026-12-09T21:03:00+01:00');

const series = (from, to, v0, k = 1) => {
  const cs = [];
  let v = v0;
  for (let t = from, i = 0; t <= to; t += MIN, i++) { v *= 1 + Math.sin(i / 9) * 0.001 * k; const c = Math.round(v * 100) / 100; cs.push({ t, o: c, h: c, l: c, c, v: 1 }); }
  return cs;
};

/** Spielstand wie auf dem Foto: Erdgas und Anleihe erst ab 12:30 (Neustart), WiboCoin 24 Stunden, eine Aktie mit Abendkurs */
async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkkurse-'));
  const g = new Game({ store: new Store(dir), now: () => Date.now(), sendTo: () => {} });
  g.eink = new Devices({ game: g, now: () => EVE });
  const p = (await g.register({ name: 'Kurvenfan', password: 'geheim123' })).player;
  p.inbox = [];
  const st = g.listed().find((s) => s.kind === 'stock');
  p.positions = { GAS: { qty: 100, avgCost: 30 }, [st.symbol]: { qty: 50, avgCost: st.last } };
  p.watch = ['WIB10', 'WIBC'];
  for (const s of g.stocks.values()) {
    s.prevClose = Math.round(s.last * 100) / 100;
    if (s.allDay) s.candles = series(EVE - 24 * H, EVE, s.last, 2);
    else if (s.symbol === 'GAS' || s.symbol === 'WIB10') s.candles = series(at('2026-12-09T12:30:00+01:00'), at('2026-12-09T17:30:00+01:00'), s.last);
    else s.candles = series(OPEN, at('2026-12-09T17:30:00+01:00'), s.last);
    s.last = s.candles.at(-1).c;
    s.close = s.last;
  }
  return { g, p, st };
}
function closedAt(g, now, after, endsAt, openAt, phase = 'closed') {
  g.market.phase = phase;
  g.market.openedAt = OPEN;
  g.market.lastCloseAt = CLOSE;
  g.cfg.eveningTrading = true;
  g.phaseInfo = { ...g.clock.state(now), after, afterEndsAt: endsAt };
  g.phaseView = () => ({ phase, openAt, closeAt: openAt + 8.5 * H, after, afterEndsAt: endsAt, nextPreOpen: openAt - H });
}
const evening = (g) => closedAt(g, EVE, 'evening', at('2026-12-09T22:00:00+01:00'), at('2026-12-10T09:00:00+01:00'));
const night = (g) => closedAt(g, at('2026-12-09T23:40:00+01:00'), null, null, at('2026-12-10T09:00:00+01:00'));
const txt = (svg) => svg.replace(/<[^>]+>/g, ' ');

/** Textelemente {y, s} eines Bilds */
const texts = (svg) => [...svg.matchAll(/<text [^>]*y="([\d.]+)"[^>]*>([^<]*)<\/text>/g)].map((m) => ({ y: Number(m[1]), s: m[2] }));

test('Tageschart: Zeitachse aus den echten Sitzungszeiten, „Verlauf ab“, Krypto alle 6 Stunden', async () => {
  const { g, p } = await setup();
  evening(g);
  const d = withNotes(g, p, 'kurse', { now: EVE }).data;
  const gas = d.items.find((x) => x.sym === 'GAS').chart;
  assert.equal(gas.since, '12:30', 'Kerzen erst ab 12:30');
  assert.ok(gas.first > 20, 'linker Teil leer – und gekennzeichnet');
  assert.deepEqual(gas.ticks.map((t) => t.t), ['9:00', '12:00', '15:00', '17:30', '22:00']);
  assert.ok(gas.ticks.every((t, i, a) => t.at >= 0 && t.at <= 1 && (i === 0 || t.at > a[i - 1].at)));
  const coin = d.items.find((x) => x.sym === 'WIBC').chart;
  assert.equal(coin.since, null, 'WiboCoin: volle 24 Stunden');
  assert.ok(coin.ticks.length === 4 && coin.ticks.every((t) => /^(0|6|12|18):00$/.test(t.t)), 'alle 6 Stunden');
  const svg = pageSvg(withNotes(g, p, 'kurse', { now: EVE }), '21:03');
  assert.match(txt(svg), /(Verlauf )?ab 12:30/, 'Hinweis „Verlauf ab“ (bei 17 px Mindestschrift oft kurz „ab“)');
  assert.match(txt(svg), /Mi 9:00–17:30 · gestrichelt = Vortag/);
  for (const t of ['9:00', '12:00', '17:30', '22:00']) assert.ok(texts(svg).some((x) => x.s === t), `Achse ${t}`);
  // ganze Sitzung vorhanden: kein Hinweis
  const full = d.items.find((x) => x.sym !== 'GAS' && x.sym !== 'WIB10' && x.sym !== 'WIBC').chart;
  assert.equal(full.since, null);
  assert.equal(full.first, 0);
});

test('Abendhandel im Chart: Schluss-Marke, außerbörsliche Kerzen rechts davon gepunktet; eine klare Kurszeile', async () => {
  const { g, p, st } = await setup();
  evening(g);
  for (const [h, f] of [['18:12', 1.004], ['19:30', 1.008], ['20:54', 1.012]]) st.candles.push({ t: at(`2026-12-09T${h}:00+01:00`), o: 1, h: 1, l: 1, c: Math.round(st.close * f * 100) / 100, v: 1 });
  st.last = st.candles.at(-1).c;
  st.ah = { venue: 'evening', ts: st.candles.at(-1).t };
  const m = withNotes(g, p, 'kurse', { now: EVE });
  const it = m.data.items.find((x) => x.sym === st.symbol);
  assert.equal(it.tag, 'Abendhandel');
  assert.equal(it.px, st.last);
  const c = it.chart;
  assert.ok(Number.isInteger(c.cut) && c.cut > 0 && c.cut < c.line.length, 'Abendteil nach dem Schluss');
  assert.equal(c.line.at(-1), st.last);
  assert.ok(c.first + c.line.length - 1 < 95, 'im laufenden Abendhandel endet die Linie beim letzten Abschluss');
  const svg = pageSvg(m, '21:03');
  assert.match(svg, /stroke-dasharray="4 3"/, 'außerbörslich gepunktet');
  assert.match(svg, /stroke-dasharray="3 3"/, 'Schluss-Marke');
  assert.match(txt(svg), /Schluss/);
  assert.equal(m.data.status, 'Abendhandel bis 22:00');
  // ohne Abendkurs: Schluss groß, darunter die voraussichtliche Eröffnung ausgeschrieben – kein „Ind.“
  const gas = m.data.items.find((x) => x.sym === 'GAS');
  assert.equal(gas.tag, 'Schluss');
  assert.match(gas.subs[0], /^Eröffnung morgen voraussichtlich /);
  assert.doesNotMatch(txt(svg), /Ind\./);
  // gezeigte Werte ohne Abendkurs: Kopfzeile „Börse zu · Eröffnung …“
  p.positions = { GAS: { qty: 100, avgCost: 30 } };
  assert.equal(withNotes(g, p, 'kurse', { now: EVE }).data.status, 'Börse zu · Eröffnung Do 9:00');
});

test('Morgen-Modus: nach dem Abendhandel ganzer Tag samt Abend, Eröffnungslücke als Pfeil, „Eröffnung … 9:00 voraussichtlich“', async () => {
  const { g, p } = await setup();
  night(g);
  g.stocks.get('GAS').imp = 0.03;   // Indikation deutlich über dem Schluss
  const now = at('2026-12-09T23:40:00+01:00');
  const m = withNotes(g, p, 'kurse', { now });
  assert.equal(m.data.mode, 'morgen');
  const gas = m.data.items.find((x) => x.sym === 'GAS');
  assert.ok(gas.gap && gas.gap.px > gas.px, 'Lücke nach oben');
  assert.match(gas.subs[0], /^Eröffnung morgen 9:00 voraussichtlich \d+,\d\d € \(\+\d+,\d\d %\)$/);
  assert.equal(gas.chart.first + gas.chart.line.length - 1, 95, 'beendeter Abendhandel: Linie bis 22:00 fortgeschrieben');
  const svg = pageSvg(m, '23:40');
  assert.match(svg, /<path d="M\d+ [\d.]+ L\d+ [\d.]+ L\d+ [\d.]+ Z" fill="#000000"\/>/, 'Pfeilspitze');
  assert.equal(withNotes(g, p, 'kurse', { now }).data.items.find((x) => x.sym === 'WIBC').gap, null, 'Krypto ohne Eröffnung');
  // stabil: eine Stunde später dasselbe Bild (keine Uhrzeit im Kursbild)
  assert.equal(JSON.stringify(withNotes(g, p, 'kurse', { now: now + H }).data.items.map((x) => x.chart)), JSON.stringify(m.data.items.map((x) => x.chart)));
  // Großanzeige ebenso
  setViewPrefs(g, p, { big: 'GAS' });
  const b = withNotes(g, p, 'gross', { now }).data;
  assert.ok(b.gap && b.subs[0].startsWith('Eröffnung morgen 9:00 voraussichtlich'));
  assert.match(txt(pageSvg(withNotes(g, p, 'gross', { now }), '23:40')), /Eröffnung morgen 9:00 vorauss/);
});

test('Wochenendhandel: Fenster am Samstag und Sonntag hinter Abend, Wochentag an der Achse', () => {
  const tz = 'Europe/Berlin';
  const fri = at('2026-12-11T09:00:00+01:00'), friClose = at('2026-12-11T17:35:00+01:00');
  const cfg = { timezone: tz, timeMode: 'realtime', eveningTrading: true, eveningEnd: '22:00', weekendTrading: true, weekendStart: '10:00', weekendEnd: '18:00', closeTime: '17:30', candleMs: MIN };
  const mk = (now, after) => ({ cfg, market: { phase: 'closed', openedAt: fri, lastCloseAt: friClose }, phaseView: () => ({ after, afterEndsAt: null, openAt: at('2026-12-14T09:00:00+01:00') }) });
  const sat = mk(at('2026-12-12T14:00:00+01:00'), 'weekend');
  const f1 = dayFrame(sat, false, at('2026-12-12T14:00:00+01:00'));
  assert.deepEqual(f1.segs.map((s) => s[2]), [1, 1, 0.5], 'Sitzung, Abend, Samstag (halb so breit)');
  assert.equal(f1.segs[2][0], at('2026-12-12T10:00:00+01:00'));
  const mon = dayFrame(mk(at('2026-12-14T08:30:00+01:00'), null), false, at('2026-12-14T08:30:00+01:00'));
  assert.equal(mon.segs.length, 4, 'Montag früh: Samstag und Sonntag');
  const s = { prevClose: 100, candles: [...series(fri, friClose, 100), { t: at('2026-12-12T11:15:00+01:00'), c: 99, o: 99, h: 99, l: 99, v: 1 }] };
  const c = chartOf(sat, s, 'tag', false, at('2026-12-12T14:00:00+01:00'));
  assert.ok(c.ticks.some((t) => t.t === 'Sa'), 'Wochentag an der Grenze');
  assert.equal(c.breaks.length, 1);
  assert.equal(c.line.at(-1), 99, 'Wochenendkurs rechts');
  // Turbo: kein Wochenende
  assert.equal(dayFrame({ ...sat, cfg: { ...cfg, timeMode: 'turbo', turboEvening: 0 } }, false, at('2026-12-12T14:00:00+01:00')).segs.length, 1);
});

test('Beschriftungen bleiben im Inhaltsbereich: nichts in Fußzeile oder QR-Code (Hoch/Tief, Achse, Hinweise)', async () => {
  const { g, p } = await setup();
  rememberBase(p.id, 'https://spiel.example.de');
  const scenes = [
    ['Abend', () => evening(g), EVE],
    ['Nacht', () => night(g), at('2026-12-09T23:40:00+01:00')],
    ['Vorbörse', () => closedAt(g, at('2026-12-10T08:30:00+01:00'), null, null, at('2026-12-10T09:00:00+01:00'), 'preopen'), at('2026-12-10T08:30:00+01:00')],
  ];
  // Tief von WiboCoin ganz unten (wie auf dem Foto: „423,23“ lief in die Fußzeile)
  const coin = g.stocks.get('WIBC');
  coin.candles.at(-5).c = Math.round(coin.last * 0.9 * 100) / 100;
  for (const [name, set, now] of scenes) {
    set();
    for (const id of ['kurse', 'gross']) {
      if (id === 'gross') setViewPrefs(g, p, { big: 'WIBC' });
      for (const qr of [true, false]) {
        setViewPrefs(g, p, { qr });
        const m = withNotes(g, p, id, { now, index: 2, count: 5, battery: 80, wifi: 'WLAN schwach' });
        const svg = pageSvg(m, '21:03');
        const q = qrBlock(m.foot.qr, W - 26, 780);
        const bottom = q ? Math.min(744 - 14, q.y - 10) : 744 - 14;   // über QR-Code bzw. der WLAN-/Update-Zeile (Grundlinie 744)
        for (const t of texts(svg)) {
          if (/^(Stand |Akku |WLAN|WiBoSim)/.test(t.s) || t.y <= 56) continue;
          assert.ok(t.y <= bottom, `${name}/${id}/QR ${qr}: „${t.s}“ bei y=${t.y} unter ${bottom}`);
        }
      }
    }
    setViewPrefs(g, p, { big: 'depot' });
  }
});
