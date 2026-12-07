// Gasspeicher: eine Zahl überall (docs/BALANCING.md, Abschnitt 30). Liegt ein echter Messwert vor (energydata.js,
// Bundesnetzagentur bzw. AGSI+), gilt er für Anzeige, Gaspreis, Meldungen und Konjunktur; fehlt er, rechnet das
// Spielmodell (Kennzeichnung „Spielmodell“). Beim Wechsel läuft das Modell im Handel schrittweise auf den Messwert zu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'realtime';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gasq-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { zonedTs } = await import('./calendar.js');
const { STORAGE_SYNC_PER_DAY, STORAGE_MAX_AGE } = await import('./assets.js');
const { GAS_SENS } = await import('./energy.js');
settings.news.enabled = false;
const TZ = settings.game.timezone;
const DAY = 86_400_000;

function world() {
  const clock = { t: zonedTs(2027, 1, 5, 9, 30, TZ) };   // Dienstag, Handel läuft (Heizsaison)
  const realNow = Date.now;
  Date.now = () => clock.t;
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gasq-g-'))), now: () => clock.t });
  const step = (n = 1) => { for (let i = 0; i < n; i++) { clock.t += g.market.phase !== 'closed' ? settings.game.tickMs : settings.game.tickClosedMs; g.tick(); g.ex.pendingTrades.length = 0; g.drainChanged(); } };
  return { g, clock, step, done: () => { Date.now = realNow; } };
}
const storageData = (t, now = 62.4, ref = 78.0) => ({ storage: { now, ref, dev: Math.round((now - ref) * 10) / 10, refLabel: 'Mittel 5 Vorjahre', date: new Date(t).toISOString().slice(0, 10), until: t + DAY, source: 'agsi' } });

test('ohne Messwert: Spielmodell, überall dieselbe Zahl und als Spielmodell gekennzeichnet', () => {
  const w = world();
  try {
    const { g } = w;
    w.step(3);
    const i = g.assets.gasInfo();
    assert.equal(i.source, 'modell');
    assert.equal(i.measured, null);
    const v = g.energy.storageView();
    assert.equal(v.source, 'modell');
    assert.equal(v.now, Math.round(i.storage * 1000) / 10, 'Energie-Karte zeigt die Zahl des Spiels');
    assert.equal(v.refLabel, 'üblich (Spielmodell)');
    assert.equal(g.econ.publicMacro().gas.storage, i.storage, 'Konjunktur: dieselbe Zahl');
  } finally { w.done(); }
});

test('Messwert vorhanden: Modell läuft ohne Sprung darauf zu, danach gilt der Messwert überall', () => {
  const w = world();
  try {
    const { g, clock } = w;
    const prevOn = settings.energy.enabled;
    settings.energy.enabled = true;
    try {
      w.step(2);
      const gas = g.stocks.get('GAS');
      const st = g.assets.gasState();
      st.gap = 0.12;   // Spielmodell deutlich über dem Messwert
      const fill0 = g.assets.storage();
      g.energyFeed = { data: storageData(clock.t) };
      assert.equal(g.assets.gasInfo().source, 'angleichung', 'Messwert da, Modell gleicht an');
      // im Spieltakt (fortlaufender Handel) ein paar Minuten, dann im Minutenschritt bis zum Ende des Angleichens
      w.step(30);
      assert.ok(g.assets.storage() < fill0, 'im Handel läuft das Modell los');
      let maxFv = 0, prevFv = g.econ.fv(gas), maxFill = 0, prevFill = g.assets.storage();
      const minute = g.clock.dayFraction(60_000), perMin = STORAGE_SYNC_PER_DAY * minute;
      for (let i = 0; i < 3000 && g.assets.gasInfo().source !== 'messwert'; i++) {
        g.assets.syncStorage(minute);
        const fv = g.econ.fv(gas), fill = g.assets.storage();
        maxFv = Math.max(maxFv, Math.abs(Math.log(fv / prevFv)));
        maxFill = Math.max(maxFill, Math.abs(fill - prevFill));
        prevFv = fv; prevFill = fill;
      }
      assert.equal(g.assets.gasInfo().source, 'messwert');
      assert.ok(maxFill <= perMin + 1e-9, `Füllstand je Minute höchstens ${perMin} (war ${maxFill})`);
      assert.ok(maxFv < 0.002, `innerer Wert von GAS ohne Sprung (größter Schritt ${(maxFv * 100).toFixed(3)} %)`);
      const i = g.assets.gasInfo();
      assert.ok(Math.abs(i.storage - 0.624) < 1e-3, `Füllstand = Messwert (${i.storage})`);
      assert.ok(Math.abs(i.norm - 0.78) < 1e-3, `üblich = Vergleichswert der Daten (${i.norm})`);
      assert.equal(i.measured.source, 'agsi');
      const v = g.energy.storageView();
      assert.equal(v.now, 62.4);
      assert.equal(v.ref, 78);
      assert.equal(v.source, 'messwert');
      assert.equal(Math.round(g.econ.publicMacro().gas.storage * 1000) / 10, 62.4, 'Konjunktur');
      // Zeitung: Speicherbericht der Netzagentur nennt dieselbe Zahl
      g.assets.gasReport();
      assert.match(g.news[0].title, /Füllstand 62 % \(üblich im Januar: 78 %\)/);
      // Spielmeldung aus den Energiedaten nennt dieselbe Zahl
      g.energy.news = { at: 0, kinds: {} };
      const prevNews = settings.energy.news;
      settings.energy.news = true;
      try {
        const n = g.energy.onData({ ...storageData(clock.t, 62.4, 78) });
        assert.ok(n && /zu 62 % gefüllt – 16 Prozentpunkte unter dem Mittel der Vorjahre/.test(n.title), n?.title);
      } finally { settings.energy.news = prevNews; }
      // Speicher wirkt nur über den Gasspeicher des Spiels auf GAS, nicht zusätzlich über den Energieindex
      assert.equal(GAS_SENS.s, undefined);
      // Neubewertung am nächsten Tag: das Modell würfelt nicht dazu
      const gap = st.gap;
      st.day = g.day - 1;
      g.assets.stepGas();
      assert.equal(st.gap, gap, 'Messwert: kein Zufall im Füllstand');

      // Messwert veraltet → Spielmodell übernimmt ohne Sprung
      clock.t += STORAGE_MAX_AGE + 2 * DAY;
      const before = g.assets.storage();
      assert.equal(g.assets.gasInfo().source, 'modell');
      g.assets.syncStorage(0.01);
      assert.equal(g.assets.storage(), before, 'kein Sprung zurück zum alten Modellstand');
      assert.equal(g.energy.storageView().source, 'modell');
    } finally { settings.energy.enabled = prevOn; }
  } finally { w.done(); }
});

test('Messwert nur bei eingeschalteter Energielage und im Echtzeit-Kalender', () => {
  const w = world();
  try {
    const { g, clock } = w;
    const prevOn = settings.energy.enabled;
    try {
      g.energyFeed = { data: storageData(clock.t) };
      settings.energy.enabled = false;
      assert.equal(g.assets.measuredStorage(), null);
      settings.energy.enabled = true;
      assert.ok(g.assets.measuredStorage());
      const mode = settings.game.timeMode;
      settings.game.timeMode = 'turbo';
      try { assert.equal(g.assets.measuredStorage(), null, 'Turbo: Jahreszeit des Spiels passt nicht zum Kalender'); } finally { settings.game.timeMode = mode; }
    } finally { settings.energy.enabled = prevOn; }
  } finally { w.done(); }
});
