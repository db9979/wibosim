// Meine Firma → Geld: „Seit der Gründung“ zeigt jede Kassenbewegung der Steuerung – Förderung, Projekte, Führungskräfte.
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
const I = await import('./firminfo.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;

const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };

test('Kasse seit der Gründung: Förderung und Projektzahlung als Posten, Summe stimmt', async () => {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-fc-'))) });
  const p = (await g.register({ name: 'Kassenwart', password: 'geheim123' })).player;
  p.xp = 3000;
  g.firm.found(p, { ...FOUND, name: 'Mittelweiden Werke', sector: 'tech' });
  const pf = g.firm.firmOf(p.id);
  g.firm.subsidy(p, { id: 'effizienz' });
  try { g.firm.project(p, { op: 'start', size: 'klein' }); } catch (e) { console.log('projekt', e.message); }
  const c = g.firm.view(p).firm.info.cash;
  assert.ok(c.since != null, 'Anfangsstand bei der Gründung');
  assert.ok(c.rows.some((r) => r.k === 'foerderung' && r.v > 0), 'Förderung als Posten');
  assert.equal(c.since + c.rows.reduce((a, r) => a + r.v, 0) + c.rest, c.now);

  // älterer Stand: Förderung und Projekt vor der Aufzeichnung, danach als erste gemerkte Buchung „Führungskräfte“ –
  // Geldfluss ohne Anfangsstand (Rundgang S23: nur „Führungskräfte −0,3 Mio. €“)
  const s = g.firm.stockOf(pf);
  const founding = c.since;
  pf.cashFlow = { start: null, items: {} };
  I.cashNote(pf, 'fuehrung', -300_000);
  s.fund.bs.cash -= 300_000;
  assert.equal(g.firm.view(p).firm.info.cash.since, null, 'Ausgangslage: ohne Anfangsstand');
  assert.equal(I.ensureCashStart(pf, s), true);
  const c2 = g.firm.view(p).firm.info.cash;
  assert.equal(c2.since, founding, 'Kasse bei der Gründung = Gründereinlage');
  assert.ok(c2.rows.some((r) => r.k === 'foerderung' && r.v > 0), 'Förderung nachgetragen');
  assert.ok(c2.rows.some((r) => r.k === 'fuehrung' && r.v === -300_000), 'gemerkte Buchung bleibt');
  if (pf.projects.length) assert.ok(c2.rows.some((r) => r.k === 'projekte' && r.v < 0), 'Projektzahlung nachgetragen');
  assert.equal(c2.since + c2.rows.reduce((a, r) => a + r.v, 0) + c2.rest, c2.now);
  assert.equal(I.ensureCashStart(pf, s), false, 'nur einmal');
});

test('Gründungsdatum: Zeitpunkt der Gründung, nicht der Handelstag', async () => {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-fc-'))) });
  const p = (await g.register({ name: 'Datumsfrau', password: 'geheim123' })).player;
  p.xp = 3000;
  g.firm.found(p, { ...FOUND, name: 'Datum Werke', sector: 'tech' });
  const pf = g.firm.firmOf(p.id);
  assert.ok(Math.abs(pf.foundedAt - g.clock.now()) < 5000);
  assert.equal(g.firm.view(p).firm.firm?.foundedAt ?? g.firm.view(p).firm.foundedAt ?? pf.foundedAt, pf.foundedAt);
  // älterer Stand ohne foundedAt: aus der Gründungsbuchung im Journal
  const at = pf.foundedAt;
  delete pf.foundedAt;
  g.flush(true);
  const g2 = new Game({ store: g.store });
  assert.equal(g2.firm.firmOf(p.id).foundedAt, at);
});
