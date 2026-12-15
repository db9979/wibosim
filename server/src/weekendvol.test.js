// Wochenende (docs/BALANCING.md, Abschnitt 30): Rohstoffe und Devisen bewegen sich am Wochenende nur über Meldungen, die
// eigentliche Neubewertung kommt als Eröffnungslücke am Montag. WiboCoin handelt rund um die Uhr, aber gedämpft: ohne
// besondere Nachricht bleibt es übers Wochenende in der Regel innerhalb von etwa ±8–10 %. Statistisch über mehrere Seeds
// (Spieltakt bei geschlossener Börse hier 60 s statt 10 s, damit der Test schnell bleibt; die Bewegung ist je Zeit skaliert).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'realtime';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-wkend-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { zonedTs } = await import('./calendar.js');
const { quoteFair } = await import('./offex.js');
const { SERVER_DEFAULTS } = await import('../scripts/cryptovol.mjs');
settings.news.enabled = false;
const TZ = settings.game.timezone;
const RAW = ['OEL', 'GAS', 'GOLD', 'WEIZ', 'USD'];

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Freitag 22:00 (Börse zu) bis Montag 06:00, ohne Meldungen. Liefert je Wert die größte Abweichung des fairen Kurses
 * (Quote-Basis) gegenüber dem Start; WIBC zusätzlich die des letzten Kurses.
 */
function weekend(seed, over = {}) {
  const saved = { ...settings.game }, realNow = Date.now, realRnd = Math.random;
  Object.assign(settings.game, SERVER_DEFAULTS, { tickClosedMs: 60_000 }, over);
  Math.random = mulberry32(seed * 7919 + 3);
  const clock = { t: zonedTs(2027, 1, 8, 22, 0, TZ) };
  Date.now = () => clock.t;
  try {
    const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-wkend-g-'))), now: () => clock.t });
    const syms = [...RAW, 'WIBC'];
    const p0 = Object.fromEntries(syms.map((k) => [k, quoteFair(g.stocks.get(k))]));
    const last0 = g.stocks.get('WIBC').last;
    const span = Object.fromEntries(syms.map((k) => [k, 0]));
    let wibcLast = 0;
    const end = zonedTs(2027, 1, 11, 6, 0, TZ);   // vor der Vorbörse: dort folgt die Montagslücke (Marktlage)
    while (clock.t < end) {
      clock.t += settings.game.tickClosedMs;
      g.tick(); g.ex.pendingTrades.length = 0; g.drainChanged();
      for (const k of syms) span[k] = Math.max(span[k], Math.abs(Math.log(quoteFair(g.stocks.get(k)) / p0[k])));
      wibcLast = Math.max(wibcLast, Math.abs(g.stocks.get('WIBC').last / last0 - 1));
    }
    return { span, wibcLast };
  } finally {
    Object.assign(settings.game, saved); Date.now = realNow; Math.random = realRnd;
  }
}

const SEEDS = [1, 2, 3, 4, 5, 6];
// WiboCoin: einzelne Wochenenden reißen auch ohne Nachricht weiter aus (Hype-Schübe), deshalb Median und oberes Quartil über
// mehr Startwerte statt des größten Werts über sechs (der hing allein an der Zufallsfolge)
const WIBC_SEEDS = Array.from({ length: 16 }, (_, i) => i + 1);
const q = (arr, p) => { const s = [...arr].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const pct = (x) => `${(x * 100).toFixed(1)} %`;

test('Wochenende ohne Meldungen: Rohstoffe und Devisen ruhen (vorher: Zufallsdrift im Wochenendhandel)', () => {
  for (const seed of SEEDS.slice(0, 3)) {
    const r = weekend(seed);
    for (const k of RAW) assert.ok(r.span[k] < 0.001, `${k} Seed ${seed}: ${pct(r.span[k])}`);
  }
  // Gegenprobe mit dem alten Verhalten (Zufallsdrift im Wochenendfenster): dort laufen die Werte weg
  const old = weekend(1, { weekendFxVol: 1 });
  assert.ok(Math.max(...RAW.map((k) => old.span[k])) > 0.003, `alt: ${RAW.map((k) => `${k} ${pct(old.span[k])}`).join(', ')}`);
});

test('WiboCoin am Wochenende gedämpft: ohne besondere Nachricht in der Regel innerhalb von ±8–10 %', () => {
  const spans = WIBC_SEEDS.map((s) => weekend(s).wibcLast);
  const info = spans.map(pct).join(', ');
  assert.ok(q(spans, 0.5) < 0.08, `Median ${pct(q(spans, 0.5))} (${info})`);
  assert.ok(q(spans, 0.75) < 0.12, `oberes Quartil ${pct(q(spans, 0.75))} (${info})`);
  // Gegenprobe ohne Dämpfung (volle Wochenend-Ereignisse und Nachtbewegung wie unter der Woche)
  const old = SEEDS.map((s) => weekend(s, { weekendCryptoScale: 1, weekendCryptoPace: 1 }).wibcLast);
  assert.ok(q(old, 0.5) > q(spans, 0.5), `ohne Dämpfung Median ${pct(q(old, 0.5))} (${old.map(pct).join(', ')})`);
});
