// Infomonitor: Kein Text liegt auf einem anderen – jede Seite in jeder Schriftgröße, hoch und quer, im Handel und danach,
// für einen Spieler mit vollem Depot und Firma vor dem Börsengang. Dazu die Regeln, die 0.264.0 festgelegt hat: Reihenfolge der
// Rangliste wie im Spiel, Firmenwert wie im Depot, Warnung vor einer Insolvenz, gebündelte Vorstandsgeschäfte.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { buildModel, withNotes, pageSvg, PAGE_IDS } = await import('./eink/pages.js');
const { setViewPrefs, rememberBase, FONT_CHOICES } = await import('./eink/livepages.js');
const { subCount, subModel, subSvg } = await import('./eink/subpages.js');
const { LAND_PAGES } = await import('./eink/landpages.js');
const { textWidth, wrap } = await import('./eink/fontmetrics.js');
const { stakeTotal } = await import('./firmvalue.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const clk = { t: Date.now() };
let g, p, q, sym;
before(async () => {
  g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkueb-'))), now: () => clk.t, sendTo: () => {} });
  p = (await g.register({ name: 'Annika', password: 'geheim123' })).player;
  q = (await g.register({ name: 'Bertram Langenscheid', password: 'geheim123' })).player;
  const stocks = g.listed().filter((s) => s.kind === 'stock');
  let n = 0;
  while (g.market.phase !== 'continuous' && n++ < 400) { clk.t += 1000; g.tick(); }
  for (const x of [p, q]) { x.trades = 30; x.xp = 9000; x.cash = 600_000; x.unl = { legacy: true, all: true, at: clk.t }; }
  g.firm.found(p, { name: 'Tannweg Pumpen und Armaturen', legal: 'AG', sector: 'industry', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Pumpen für Gebäude in Wiborien.', capital: 50_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } });
  stocks.slice(0, 12).forEach((s, i) => { p.positions[s.symbol] = { qty: 10 + i * 5, avgCost: s.last * (1 + ((i % 3) - 1) * 0.05) }; });
  p.watch = stocks.slice(8, 18).map((s) => s.symbol);
  sym = stocks[0].symbol;
  g.prog.refresh();
  rememberBase(p.id, 'https://wibosim.example.org');
});

const attr = (a, k) => new RegExp(`(?:^|\\s)${k}="([^"]*)"`).exec(a)?.[1] ?? null;
const plain = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
/** Rahmen aller Texte einer Seite (Versalhöhe bis Grundlinie, gemessen mit denselben Schriften wie beim Zeichnen) */
function boxes(svg) {
  return [...svg.matchAll(/<text([^>]*)>([^<]*)<\/text>/g)].map(([, a, raw]) => {
    const t = plain(raw), size = Number(attr(a, 'font-size')), x = Number(attr(a, 'x')), y = Number(attr(a, 'y'));
    const w = textWidth(t, size, { family: attr(a, 'font-family') ?? 'Inter', weight: Number(attr(a, 'font-weight') ?? 400), spacing: Number(attr(a, 'letter-spacing') ?? 0) });
    const an = attr(a, 'text-anchor');
    const l = an === 'end' ? x - w : an === 'middle' ? x - w / 2 : x;
    return { t, l, r: l + w, top: y - size * 0.72, bot: y };
  }).filter((b) => b.t.trim());
}
function overlaps(svg) {
  const b = boxes(svg), out = [];
  for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
    const w = Math.min(b[i].r, b[j].r) - Math.max(b[i].l, b[j].l), h = Math.min(b[i].bot, b[j].bot) - Math.max(b[i].top, b[j].top);
    if (w > 2 && h > 2) out.push(`„${b[i].t}“ liegt auf „${b[j].t}“`);
  }
  return out;
}
function checkAll(pl, what) {
  const bad = [];
  for (const font of Object.keys(FONT_CHOICES)) for (const land of ['aus', 'links']) {
    setViewPrefs(g, pl, { font, land });
    for (const id of [...PAGE_IDS, 'nacht', 'fazit']) {
      if (land !== 'aus' && !LAND_PAGES.includes(id)) continue;
      const m = withNotes(g, pl, id, { index: 1, count: 12, battery: 62 });
      for (const o of overlaps(pageSvg(m, '10:35'))) bad.push(`${what} ${id} (${font}, ${land}): ${o}`);
      if (id !== 'chef') continue;
      for (let k = 1; k <= subCount(pl, m); k++) for (const o of overlaps(subSvg(subModel(g, pl, m, k, {}), '10:35', pageSvg))) bad.push(`${what} ${id}/${k} (${font}): ${o}`);
    }
  }
  setViewPrefs(g, pl, { font: 'normal', land: 'aus' });
  assert.deepEqual([...new Set(bad)], []);
}

test('kein Text auf Text: alle Seiten, alle Schriftgrößen, hoch und quer', () => {
  checkAll(p, 'im Handel');
  checkAll(q, 'ohne Depot');
  let n = 0;
  while (g.market.phase !== 'closed' && n++ < 400) { clk.t += 1000; g.tick(); }
  checkAll(p, 'nach Handelsschluss');
});

test('Rangliste: Reihenfolge und Werte wie im Spiel (Wertungsrendite)', () => {
  g.prog.leaderboard();
  const rows = g.prog.rows;
  const a = rows.find((r) => r.id === p.id), b = rows.find((r) => r.id === q.id);
  // höherer Depotwert, aber die schlechtere Wertung
  const keep = [{ ...a }, { ...b }];
  Object.assign(a, { ranked: true, equity: 900_000, returnPct: 80, scorePct: 10 });
  Object.assign(b, { ranked: true, equity: 700_000, returnPct: 40, scorePct: 35 });
  const lb = g.prog.leaderboard, on = g.prog.riskOn;
  g.prog.leaderboard = () => ({}); g.prog.riskOn = () => true;
  try {
    const d = buildModel(g, p, 'rangliste', {}).data;
    assert.equal(d.rank, 2);
    assert.equal(d.ret, 10);
    assert.equal(d.above.name, 'Bertram Langenscheid');
    assert.deepEqual(d.top.map((x) => x.ret), [35, 10]);
    assert.match(pageSvg(buildModel(g, p, 'rangliste', {}), '10:35'), /25,00 Pp\. vor dir/);
    g.prog.riskOn = () => false;
    assert.equal(buildModel(g, p, 'rangliste', {}).data.rank, 1, 'ohne Schwankungsabzug zählt der Depotwert');
  } finally { g.prog.leaderboard = lb; g.prog.riskOn = on; Object.assign(a, keep[0]); Object.assign(b, keep[1]); }
});

test('Firma vor dem Börsengang: Firmenwert wie im Depot', () => {
  const pf = g.firm.firmOf(p.id), v = Math.round(stakeTotal(g.firm, pf, g.firm.stockOf(pf)));
  assert.equal(buildModel(g, p, 'chef', {}).data.firm.quote.val, v);
  assert.equal(buildModel(g, p, 'firma', {}).data.firm.valuation, v);
});

test('Zahlungsschwierigkeiten: Termin, erste Schlagzeile und Steckbrief', () => {
  const s = g.stocks.get(sym);
  assert.ok(g.distress.warn(s));
  const cal = g.calendar(p).items.find((i) => i.symbol === sym && /Gläubiger entscheiden/.test(i.title));
  assert.ok(cal, 'steht auch in einer gekappten Terminliste');
  assert.equal(cal.dayIn, g.distress.of(sym).due - g.day);
  assert.match(buildModel(g, p, 'meldungen', {}).data.news[0].title, /^Zahlungsschwierigkeiten/);
  setViewPrefs(g, p, { card: sym });
  assert.match(pageSvg(buildModel(g, p, 'steckbrief', {}), '10:35'), /Zahlungsschwierigkeiten/);
  g.distress.decide(s, false);
  assert.doesNotMatch(pageSvg(buildModel(g, p, 'steckbrief', {}), '10:35'), /Zahlungsschwierigkeiten/);
  assert.ok(!g.calendar(p).items.some((i) => /Gläubiger entscheiden/.test(i.title)));
});

test('Eigengeschäfte von Vorständen belegen nur eine Schlagzeile', () => {
  const syms = Object.keys(p.positions).slice(1, 4);
  syms.forEach((x, i) => g.addNews({ id: `dd-test-${i}`, title: `Directors' Dealings: Muster Person (Vorstand) ${i ? 'verkauft' : 'kauft'} 1.000 ${x}-Aktien zu 10,00 €`, source: 'Meldung nach Marktmissbrauchsrecht', real: false, sentiment: 0, sectors: [], symbol: x, affected: [x], ts: clk.t }, false));
  const t = buildModel(g, p, 'meldungen', {}).data.news.map((n) => n.title);
  assert.equal(t.filter((x) => /Vorstände handeln|Directors/.test(x)).length, 1);
  assert.ok(t.some((x) => /^Vorstände handeln eigene Aktien: .*Käufe bei .*Verkäufe bei /.test(x)), t.join(' | '));
});

test('Umbruch: Zahl und Einheit bleiben in einer Zeile', () => {
  for (let w = 80; w < 400; w += 7) for (const l of wrap('Der Kurs stieg gestern um 1,9 % auf rund 12 Mio. € Wert', 18, w, 9)) assert.doesNotMatch(l, /^(%|€|Mio\.)/);
});
