import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'hybrid';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-hy-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { zonedTs } = await import('./calendar.js');
settings.news.enabled = false;

test('Echtzeit-Hybrid: Donnerstag bis Montag – Auktionen, Wochenende geschlossen, Orders über Nacht', async (t) => {
  const TZ = settings.game.timezone;
  const clock = { t: zonedTs(2026, 12, 3, 7, 0, TZ) };      // Donnerstag 07:00
  // Eine Hauptversammlung mit Sonderdividende löscht ruhende Orders (Ex-Tag) – hier geht es nur um den Kalender
  const agm = settings.game.agmEnabled;
  settings.game.agmEnabled = false;
  t.after(() => { settings.game.agmEnabled = agm; });
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-hy-'))), now: () => clock.t });
  const a = (await g.register({ name: 'Ruhig', password: 'geheim123' })).player;
  const log = [];
  let placed = false;
  const end = zonedTs(2026, 12, 7, 10, 0, TZ);             // Montag 10:00
  while (clock.t < end) {
    const open = ['opening', 'continuous', 'closing'].includes(g.market.phase);
    clock.t += open ? 2000 : 30_000;
    const before = g.market.phase;
    g.tick();
    if (g.market.phase !== before) log.push(`${new Date(clock.t).toLocaleString('de-DE', { timeZone: TZ, weekday: 'short', hour: '2-digit', minute: '2-digit' })} ${g.market.phase}`);
    // Freitagabend: Order für die Montags-Eröffnung
    if (!placed && g.market.phase === 'closed' && new Date(clock.t).getUTCDay() === 5 && g.day >= 2) {
      g.placeOrder(a, { symbol: 'RHBK', side: 'buy', type: 'limit', qty: 100, price: Math.round(g.stocks.get('RHBK').last * 1.15 * 100) / 100, tif: 'gtc' });
      placed = true;
    }
  }
  assert.equal(g.day, 3, 'Do, Fr, Mo = 3 Handelstage');
  const opens = log.filter((l) => l.endsWith('continuous'));
  assert.equal(opens.length, 3);
  assert.ok(opens.every((l) => l.includes('09:0')), `Eröffnung kurz nach 9 Uhr: ${opens}`);
  assert.ok(!log.some((l) => l.startsWith('Sa') || l.startsWith('So')), 'am Wochenende kein Phasenwechsel');
  assert.ok(placed && a.positions.RHBK?.qty === 100, 'Order vom Freitagabend in der Montags-Eröffnung ausgeführt');
  assert.equal(g.stocks.get('RHBK').lastAuction.kind, 'open');
  assert.ok(log.some((l) => l.includes('17:3') && l.endsWith('closing')), 'Schlussauktion ab 17:30');
});
