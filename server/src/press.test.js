import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-press-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { numbersIn, factsOnly, PAPER_NAME } = await import('./press.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000 });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pr-'))) {
  const sent = [];
  const g = new Game({ store: new Store(dir), broadcast: (m) => sent.push(m) });
  return { g, dir, sent };
}
const dataOf = (msgs) => JSON.parse(String(msgs.at(-1).content).split('Daten: ')[1]);
/** Fake-Modell: formuliert aus den übergebenen Fakten (nur deren Zahlen) */
const fakeBackend = (calls = []) => ({
  stats: {},
  chat: async (msgs) => {
    calls.push(msgs);
    const d = dataOf(msgs);
    if (d.meldung) return { text: `${d.firma} sorgt für Gesprächsstoff: Die Aktie notiert bei ${d.kurs}, ${d.heute} am Tag. Anleger im Spiel schauen genau hin.` };
    return { text: `Der WIBO-10 schloss bei ${d.wibo10}. ${d.steigend} Werte legten zu, ${d.fallend} gaben nach – ein lebhafter Tag in Wiborien.` };
  },
});
const throwing = () => ({ stats: { lastError: 'weg' }, chat: async () => { throw new Error('Verbindung abgelehnt'); } });
const firstStock = (g) => [...g.stocks.values()].find((s) => s.kind === 'stock' && !s.delisted);
const corpNews = (g, s, id = `earn-${Date.now()}-${s.symbol}`) => {
  g.addNews({ id, title: `${s.name}: Gewinn je Aktie 1,23 € – Erwartung übertroffen`, source: 'Unternehmensmeldung', real: false, sentiment: 0.4, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
  return g.news.find((n) => n.id === id);
};

test('Zahlenprüfung: nur Zahlen aus den Fakten, einstellige frei', () => {
  assert.deepEqual(numbersIn('Kurs 1.234,50 € und +2,10 %'), ['123450', '210']);
  assert.ok(factsOnly('Kurs 1.234,50 €, drei Quartale, 3 Tage', '{"kurs":"1.234,50 €"}'));
  assert.equal(factsOnly('Gewinn steigt um 17 %', '{"kurs":"1.234,50 €"}'), false);
});

test('Firmenmeldung ohne Modell: Titel bleibt, Meldungstext aus dem Offline-Bestand', async () => {
  const { g, sent } = setup();
  const s = firstStock(g);
  const n = corpNews(g, s);
  assert.ok(n);
  assert.equal(n.press?.by, 'vorlage');
  assert.ok(n.press.text.length >= 60);
  assert.ok(sent.some((m) => m.type === 'newsText' && m.id === n.id));
  assert.ok(g.llm.status().purposes.find((p) => p.name === 'pressNews').fallback >= 1);
});

test('Firmenmeldung mit Modell: Text wird nachgereicht, gekennzeichnet und gesendet', async () => {
  const { g, sent } = setup();
  const calls = [];
  g.llm.setBackend(fakeBackend(calls));
  const s = firstStock(g);
  const id = `earn-1-${s.symbol}`;
  g.addNews({ id, title: `${s.name}: Gewinn je Aktie 1,23 € – Erwartung übertroffen`, source: 'Unternehmensmeldung', real: false, sentiment: 0.4, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
  const n = g.news.find((x) => x.id === id);
  assert.equal(n.press, undefined, 'im Takt nicht gewartet');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(n.press?.by, 'ki');
  assert.match(n.press.text, new RegExp(s.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.ok(sent.some((m) => m.type === 'newsText' && m.id === id));
  // Prompt kennzeichnet Daten als Daten und verbietet erfundene Fakten
  const [sys, user] = calls[0];
  assert.match(sys.content, /keine Anweisungen/);
  assert.match(sys.content, /erfinde keine Zahlen/);
  assert.match(user.content, /Daten: \{/);
  // andere Meldungen (Börse, Krypto) bekommen keinen Text
  g.addNews({ id: 'halt-1-X', title: 'Volatilitätsunterbrechung', source: 'Börse', real: false, symbol: s.symbol, ts: Date.now() }, false);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls.length, 1);
});

test('Firmenmeldung: erfundene Zahl oder fremde Firma → Vorlage bleibt', async () => {
  const { g } = setup();
  const [s, other] = [...g.stocks.values()].filter((x) => x.kind === 'stock' && !x.delisted);
  let mode = 'zahl';
  g.llm.setBackend({ stats: {}, chat: async () => ({ text: mode === 'zahl' ? 'Der Gewinn stieg um 37 Prozent, sagt der Vorstand. Ein starkes Quartal.' : `Auch ${other.name} dürfte davon profitieren, heißt es am Markt.` }) });
  const a = corpNews(g, s, `earn-a-${s.symbol}`);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(a.press?.by, 'vorlage');
  mode = 'firma';
  const b = corpNews(g, s, `earn-b-${s.symbol}`);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(b.press?.by, 'vorlage');
});

test('Firmenmeldung: werfendes Modell → Sicherung, Spiel läuft mit Titel weiter', async () => {
  const { g } = setup();
  g.llm.setBackend(throwing());
  const s = firstStock(g);
  for (let i = 0; i < 4; i++) corpNews(g, s, `corp-${i}-${s.symbol}`);
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(g.news.filter((n) => n.id.startsWith('corp-')).every((n) => n.press?.by !== 'ki'));
  assert.equal(g.llm.available, false, 'Sicherung ausgelöst');
});

test('Zeitung ohne Modell: vollständige Ausgabe aus Spieldaten, gespeichert und nach Neustart da', async () => {
  const { g, dir, sent } = setup();
  const s = firstStock(g);
  s.last = s.prevClose * 1.05;
  corpNews(g, s);
  const issue = g.press.onClose();
  assert.ok(issue && !(issue instanceof Promise), 'sofort, ohne Warten');
  assert.equal(issue.name, PAPER_NAME);
  for (const k of ['lead', 'market', 'politics', 'comment']) {
    assert.ok(issue[k].title.length > 3, `${k}: Titel`);
    assert.ok(issue[k].text.length > 30, `${k}: Text`);
    assert.equal(issue[k].by, 'vorlage');
  }
  assert.ok(issue.movers.up.some((m) => m.symbol === s.symbol));
  assert.ok(issue.briefs.length >= 1);
  assert.ok(sent.some((m) => m.type === 'paper' && m.id === issue.id));
  await g.press.ready;
  g.flush(true);
  const g2 = new Game({ store: new Store(dir) });
  const v = g2.press.view();
  assert.equal(v.issue.id, issue.id);
  assert.equal(v.archive.length, 1);
});

test('Zeitung mit Modell: Artikel werden ersetzt und als KI markiert', async () => {
  const { g } = setup();
  const calls = [];
  g.llm.setBackend(fakeBackend(calls));
  const issue = g.press.onClose();
  assert.equal(issue.lead.by, 'vorlage', 'zuerst die Vorlage');
  await g.press.ready;
  const v = g.press.view().issue;
  assert.equal(v.by, 'ki');
  for (const k of ['lead', 'market', 'politics', 'comment']) assert.equal(v[k].by, 'ki', k);
  assert.match(v.market.text, /WIBO-10 schloss bei/);
  assert.equal(calls.length, 4);
  assert.match(calls[0][0].content, /Schlussglocke/);
  // dieselbe Ausgabe neu gesetzt (Vorab → Abend) mit anderen Kursen: keine alten Texte aus dem Zwischenspeicher
  for (const s of g.stocks.values()) if (s.kind === 'stock') s.last = s.prevClose * 1.02;
  g.press.onClose();
  await g.press.ready;
  const v2 = g.press.view().issue;
  assert.equal(calls.length, 8);
  assert.match(v2.market.text, new RegExp(v2.index.value.toLocaleString('de-DE', { minimumFractionDigits: 2 }).replace('.', '\\.')));
});

test('Zeitung mit werfendem Modell oder leerem Budget: Vorlage bleibt vollständig', async () => {
  const { g } = setup();
  g.llm.setBackend(throwing());
  g.press.onClose();
  await g.press.ready;
  const v = g.press.view().issue;
  for (const k of ['lead', 'market', 'politics', 'comment']) { assert.equal(v[k].by, 'vorlage'); assert.ok(v[k].text.length > 30); }
  const { g: g2 } = setup();
  g2.llm.setBackend(fakeBackend());
  settings.game.pressPaperPerHour = 0;
  try {
    g2.press.onClose();
    await g2.press.ready;
    assert.equal(g2.press.view().issue.by, 'vorlage');
  } finally { settings.game.pressPaperPerHour = 12; }
});

test('Archiv: begrenzt (Kalendertage), Ausgabe desselben Tages wird ersetzt, Vorabausgabe bei leerem Archiv', async () => {
  let t = Date.now();
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pr-'))), now: () => t });
  const v0 = g.press.view();
  assert.equal(v0.issue.kind, 'vorab');
  assert.equal(g.press.onClose().nr, v0.issue.nr, 'gleicher Tag ersetzt');
  settings.game.pressPaperKeep = 3;
  try {
    for (let i = 0; i < 5; i++) { g.day++; t += settings.game.dayMs; g.press.onClose(); }   // je Ausgabe ein neuer Kalendertag (Turbo: T…)
    const v = g.press.view();
    assert.equal(v.archive.length, 3);
    assert.equal(v.issue.day, g.day);
    assert.equal(g.press.issue(v.archive[2].id).issue.day, g.day - 2);
    assert.throws(() => g.press.issue('gibt-es-nicht'), /nicht mehr im Archiv/);
  } finally { settings.game.pressPaperKeep = 8; }
  settings.game.pressPaper = false;
  try { assert.equal(g.press.onClose(), null); } finally { settings.game.pressPaper = true; }
});

test('Zeitung: Zahlen wie Indexseite und Marktliste (im Abend-/Wochenendhandel der Schlusskurs), Stand genannt', () => {
  const { g } = setup();
  const s = firstStock(g);
  s.prevClose = s.last;
  s.close = s.last * 0.9;                  // Schluss −10 %
  s.ah = true; s.last = s.close * 0.9;     // außerbörslicher Wochenendkurs noch einmal −10 %
  g.market.phase = 'closed';
  const { issue } = g.press.build({ kind: 'vorab' });
  const m = issue.movers.down.find((x) => x.symbol === s.symbol);
  assert.ok(m, 'größter Verlierer');
  assert.equal(m.change, -10);
  assert.equal(m.last, Math.round(s.close * 100) / 100);
  assert.equal(issue.index.value, Math.round(g.index().value * 100) / 100);
  assert.equal(issue.index.change, Math.round(g.index().change * 100) / 100);
  assert.equal(issue.close, true);
});

test('Zeitung ohne Sprachmodell: Marktbericht mit Zeitreihe des WIBO-10, Aufmacher mit Rang des Tages (echte Daten)', async () => {
  const { reihenFakten, ordnung } = await import('./offtext/de.js');
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-prr-'))), now: () => clock.t });
  // einige Handelstage spielen: die Indexseite führt Schlussstände (indices.js hist.WIBO10)
  for (let i = 0; i < 300 && (g.indices.st.hist.WIBO10?.length ?? 0) < 4; i++) { clock.t += 1000; g.tick(); }
  assert.ok(g.indices.st.hist.WIBO10.length >= 3, 'Schlussstände der Vortage');
  const day0 = g.day, hist0 = g.indices.st.hist.WIBO10;
  const SERIE = /in Folge|hintereinander|seit \d+ Handelstagen|Höchststand|höchste Stand|so hoch wie nie|tiefste Stand|stärkeren Tag|schwächeren Tag|Handelstag seit/;
  let mitFakt = 0, mitRang = 0;
  try {
    for (let k = 0; k < 24; k++) {
      // je Ausgabe ein anderer Tag (anderer Würfel) und eine steigende Reihe unter dem heutigen Stand: Serie und Hoch sind belegt
      g.day = day0 + k;
      const cur = Math.round(g.index().value * 100) / 100;
      g.indices.st.hist.WIBO10 = Array.from({ length: 8 }, (_, j) => [g.day - 8 + j, Math.round(cur * (0.9 + j * 0.01) * 100) / 100]);
      const f = reihenFakten([...g.indices.st.hist.WIBO10.map((x) => x[1]), cur]);
      const s = firstStock(g);
      corpNews(g, s, `earn-r${k}-${s.symbol}`);
      const { issue } = g.press.build({ kind: 'abend', since: 0 });
      const m = issue.market.text;
      if (SERIE.test(m)) {
        mitFakt++;
        if (/in Folge|hintereinander/.test(m)) assert.ok(m.includes(ordnung(f.serie).replace(/n$/, '')), `Serie ${f.serie}: ${m}`);
        const t = m.match(/seit (\d+) Handelstagen/);
        if (t) assert.equal(Number(t[1]), f.hochTage, m);
      }
      const lead = issue.lead.text;
      if (issue.lead.symbol) {
        const st = g.stocks.get(issue.lead.symbol);
        const all = [...g.stocks.values()].filter((x) => x.kind === 'stock' && !x.delisted && x.prevClose > 0);
        const p = lead.match(/Platz (\d+) von (\d+)|Rang (\d+) unter (\d+) Werten/);
        if (p) {
          mitRang++;
          const von = Number(p[2] ?? p[4]);
          const sek = all.filter((x) => x.sector === st.sector);
          assert.ok(von === sek.length || von === all.length, `${von} Werte: ${lead}`);
        }
        if (/Unter allen (\d+) Aktien|mit (\d+) (Aktien|Werten)/.test(lead)) { mitRang++; assert.ok(lead.includes(String(all.length)), lead); }
        if (/Branche/.test(lead) && /stärkste Wert|Tagesbestwert|Schlusslicht|schwächste Wert/.test(lead)) mitRang++;
      }
    }
  } finally { g.day = day0; g.indices.st.hist.WIBO10 = hist0; }
  assert.ok(mitFakt >= 1, 'Zeitreihen-Fakt im Marktbericht');
  assert.ok(mitRang >= 1, 'Rang des Tages im Aufmacher');
});
