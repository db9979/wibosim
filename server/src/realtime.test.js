// Nur noch Echtzeit (settings.js, game/timemigrate.js) und der Firmen-Takt für 63-Tage-Quartale (firmrules.js, firmops.js,
// firmdepth.js, firmbot.js): Projektstufen mit eigener Laufzeit und eigenem Entscheidungstag, Zwischenbericht,
// Krisentakt, Firmenmonat für Bewerber und Abwerben, Mindestaufschlag der Rivalen beim Firmenkauf.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'realtime';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings, TIME_PRESETS } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const R = await import('./firmrules.js');
const C = await import('./firmops.js');
const B = await import('./firmbot.js');
const { migrateTime, inferMode } = await import('./game/timemigrate.js');

Object.assign(settings.game, { rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;
const SRC = path.dirname(fileURLToPath(import.meta.url));

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-echt-'));
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let no = 0;
async function startup(g, sector = 'tech') {
  no++;
  const p = (await g.register({ name: `Gruender${no}`, password: 'geheim123' })).player;
  p.xp = 3000;
  g.firm.found(p, { ...FOUND, name: `Echtzeit${'ABCDEFGHIJ'[no % 10]} Werke`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
function withRandom(v, fn) {
  const r = Math.random;
  Math.random = () => v;
  try { return fn(); } finally { Math.random = r; }
}

test('Betrieb: nur Echtzeit – TIME_MODE ohne Entwickler-Uhr ignoriert, alte Hybrid-Einstellungen werden umgestellt, kein Zeitmodus im Admin-Menü', () => {
  const d = dir();
  fs.writeFileSync(path.join(d, 'settings.json'), JSON.stringify({ game: { timeMode: 'hybrid', daysPerYear: 84, quarterDays: 21, seasonDays: 28, cbEveryDays: 10, feeRate: 0.0007 }, news: { simulatedEveryMin: 240 } }));
  const code = `const S = await import(${JSON.stringify(path.join(SRC, 'settings.js'))});
    const pub = S.publicSettings();
    const r = S.updateSettings({ game: { quarterDays: 5, timeMode: 'turbo', feeRate: 0.0006 } });
    console.log(JSON.stringify({ mode: S.settings.game.timeMode, q: S.settings.game.quarterDays, y: S.settings.game.daysPerYear, season: S.settings.game.seasonDays, cb: S.settings.game.cbEveryDays,
      fee: S.settings.game.feeRate, from: S.TIME_MIGRATION.from, dev: S.DEV_CLOCK, inSchema: 'timeMode' in pub.schema.game || 'quarterDays' in pub.schema.game, inValues: 'timeMode' in pub.values.game, cal: pub.calendar, changed: r.changed }));`;
  const env = { ...process.env, DATA_DIR: d, TIME_MODE: 'turbo', NODE_ENV: 'production', WIBO_DEV_CLOCK: '', QUARTER_DAYS: '8' };
  const out = execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', code], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const r = JSON.parse(out.trim().split('\n').at(-1));
  assert.equal(r.mode, 'realtime', 'TIME_MODE=turbo im Betrieb ignoriert');
  assert.equal(r.dev, false);
  assert.equal(r.q, 63, 'Quartal aus dem Echtzeit-Preset (QUARTER_DAYS und gespeicherte 21 ignoriert)');
  assert.equal(r.y, 252);
  assert.equal(r.season, 91);
  assert.equal(r.cb, 30, 'gespeicherter Hybrid-Wert der Zentralbank durch Echtzeit ersetzt');
  assert.equal(r.from, 'hybrid', 'Umstellung erkannt');
  assert.equal(r.fee, 0.0006, 'normale Einstellungen bleiben änderbar');
  assert.equal(r.inSchema, false, 'kein Zeitmodus, kein Quartal im Admin-Menü');
  assert.equal(r.inValues, false);
  assert.deepEqual(r.changed, ['game.feeRate'], 'interne Kalendergrößen über das Admin-Menü nicht änderbar');
  assert.equal(r.cal.mode, 'realtime');
  assert.equal(r.cal.quarterDays, 63);
  const saved = JSON.parse(fs.readFileSync(path.join(d, 'settings.json'), 'utf8'));
  assert.equal(saved.game.timeMode, 'realtime', 'Umstellung gespeichert (einmalig)');
  assert.equal(saved.game.quarterDays, 63);
  // mit Entwickler-Uhr bleibt die schnelle Uhr für Tests und Messskripte
  const out2 = execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', `const S = await import(${JSON.stringify(path.join(SRC, 'settings.js'))}); console.log(S.settings.game.timeMode + ' ' + S.settings.game.quarterDays);`],
    { env: { ...env, DATA_DIR: dir(), WIBO_DEV_CLOCK: '1' }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.equal(out2.trim().split('\n').at(-1), 'turbo 8');
});

test('Umstellung der laufenden Welt: Quartalstermine, Absicherungen und Anleihen gestreckt, Saisonende bleibt, nur einmal', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  day(g, 3);
  g.firm.project(p, { op: 'start', size: 'mittel' });
  const x = pf.projects[0];
  // Lage wie im Hybrid: nächster Bericht in 10 Tagen, Quartal begann vor 11 Tagen
  const stocks = [...g.stocks.values()].filter((y) => y.kind === 'stock' && !y.delisted);
  const st = stocks[0];
  st.fund.nextEarningsDay = g.day + 10; st.fund.divAccStart = g.day - 11;
  s.fund.nextEarningsDay = g.day + 4;
  x.endBy = 'bericht'; x.stageEnd = g.day + 4;
  pf.hedges.push({ id: 'h1', inst: 'gas', side: 'long', frac: 0.5, notional: 1000, lock: 30, day: g.day - 2, due: g.day + 40, fee: 1 });
  const bond = [...g.stocks.values()].find((y) => y.kind === 'bond' && y.fixed && y.matDay > g.day);
  const bondLeft = bond ? bond.matDay - g.day : null;
  const ends = g.season.endsAt;
  const r = migrateTime(g, 'hybrid');
  assert.ok(r && r.from === 'hybrid' && r.to === 'realtime');
  assert.equal(st.fund.nextEarningsDay, g.day + 30, 'Restzeit bis zu den Zahlen × 3');
  assert.equal(st.fund.divAccStart, g.day - 33, 'erreichter Anteil des Quartals bleibt gleich');
  assert.equal(s.fund.nextEarningsDay, g.day + 12, 'Startup ebenso');
  assert.equal(pf.hedges[0].due, g.day + 120, 'Absicherung (Laufzeit in Quartalen) gestreckt');
  assert.equal(x.stageEnd, g.day + 12, 'Projektstufe: angekündigter Termin (Bericht) wandert mit');
  if (bond) assert.equal(bond.matDay - g.day, bondLeft * 3, 'Anleihe (Laufzeit in Spieljahren) gestreckt');
  assert.equal(g.season.endsAt, ends, 'laufende Saison endet wie angekündigt');
  assert.equal(g.season.timeMigrated.from, 'hybrid');
  // zweiter Start: der Spielstand kennt seinen Zeitmodus – keine zweite Umstellung
  assert.equal(migrateTime(g, 'realtime'), null);
  assert.equal(g.metaSnapshot().core.timeMode, 'realtime', 'Zeitmodus im Spielstand vermerkt');
  // Altbestand ohne Vermerk: Zeitmodus aus dem Abstand der Quartalsberichte
  for (const y of stocks) y.fund.quarters = [{ label: 'Q1/1', day: 5 }, { label: 'Q2/1', day: 26 }];
  assert.equal(inferMode(g), 'hybrid');
  for (const y of stocks) y.fund.quarters = [{ label: 'Q1/1', day: 5 }, { label: 'Q2/1', day: 68 }];
  assert.equal(inferMode(g), 'realtime');
});

test('Regeln: Laufzeit je Projektstufe nach Umfang, Budget, Branche und Zufall; Krisentakt; Firmenmonat', () => {
  const qd = TIME_PRESETS.realtime.quarterDays;
  const mid = (o, kind = 'std', i = 0) => R.stageDays(kind, i, { qd, rnd: () => 0.5, ...o });
  assert.ok(mid({ size: 'klein' }) < mid({ size: 'mittel' }) && mid({ size: 'mittel' }) < mid({ size: 'gross' }), 'klein schneller, groß langsamer');
  assert.ok(mid({ budget: 'hoch' }) < mid({ budget: 'normal' }) && mid({ budget: 'normal' }) < mid({ budget: 'knapp' }), 'mehr Budget kürzer');
  for (let i = 0; i < 3; i++) assert.ok(mid({}, 'pharma', i) > mid({}, 'std', i), 'Pharma länger');
  assert.equal(mid({}), Math.round(0.75 * 63), 'mittlere Forschung ≈ 47 Handelstage');
  const lo = R.stageDays('std', 0, { qd, rnd: () => 0 }), hi = R.stageDays('std', 0, { qd, rnd: () => 0.999 });
  assert.ok(lo < mid({}) && hi > mid({}) && lo >= Math.floor(0.79 * 0.75 * 63) && hi <= Math.ceil(1.21 * 0.75 * 63), 'Zufall ± 20 %');
  assert.ok(R.stageDays('std', 2, { qd: 8, size: 'klein', budget: 'hoch', rnd: () => 0 }) >= R.STAGE_MIN_DAYS);
  // ganzes Standardprojekt in Echtzeit etwa zwei Quartale, Pharma gut drei
  const sum = (k) => R.STAGES[k].reduce((a, _, i) => a + R.stageQuarters(k, i), 0);
  assert.ok(sum('std') > 1.8 && sum('std') < 2.4 && sum('pharma') > 3);
  // Krisentakt: höchstens zwei Spielmonate
  assert.equal(R.crisisPeriod(63), 42);
  assert.equal(R.crisisPeriod(21), 21);
  assert.equal(R.crisisPeriod(8), 8);
  // Firmenmonat: drei Monate je Quartal, Wechsel nach je 21 Handelstagen
  const pf = { reports: 4, lastReportDay: 100 };
  assert.equal(R.monthKey(pf, 100, 63), '4.0');
  assert.equal(R.monthKey(pf, 120, 63), '4.0');
  assert.equal(R.monthKey(pf, 121, 63), '4.1');
  assert.equal(R.monthKey(pf, 142, 63), '4.2');
  assert.equal(R.monthKey(pf, 190, 63), '4.2', 'bis zum nächsten Bericht höchstens Monat 3');
});

test('Projekte entscheiden an ihrem eigenen Tag (nicht mit dem Bericht), mit Zwischenbericht; mehr Budget verkürzt die Stufe', async () => {
  const g = new Game({ store: new Store(dir()) });
  const A = await startup(g, 'tech');
  const P = await startup(g, 'pharma');
  day(g, 2);
  g.firm.project(A.p, { op: 'start', size: 'klein', budget: 'hoch' });
  g.firm.project(A.p, { op: 'start', size: 'mittel', budget: 'normal' });
  g.firm.project(P.p, { op: 'start', size: 'mittel', budget: 'normal' });
  const [k, m] = A.pf.projects, ph = P.pf.projects[0];
  for (const x of [k, m, ph]) assert.ok(Number.isFinite(x.stageEnd) && x.stageEnd > g.day && x.endBy === 'tage');
  const len = (x) => x.stageEnd - x.stageStart;
  assert.ok(len(k) < len(m), `klein/erhöht (${len(k)}) schneller als mittel/normal (${len(m)})`);
  assert.ok(len(ph) > len(k), 'Pharma länger als ein kleines Projekt');
  assert.notEqual(k.stageEnd, m.stageEnd, 'verschiedene Entscheidungstage');
  assert.ok(k.stageEnd !== A.s.fund.nextEarningsDay || m.stageEnd !== A.s.fund.nextEarningsDay, 'nicht alle am Berichtstag');
  // mehr Budget: Reststufe wird kürzer
  const end0 = m.stageEnd;
  g.firm.project(A.p, { op: 'budget', id: m.id, budget: 'hoch' });
  assert.ok(m.stageEnd < end0, 'erhöhtes Budget verkürzt die laufende Stufe');
  // Zwischenbericht zur Halbzeit
  const notes = [];
  const orig = g.notify.bind(g);
  g.notify = (pid, n) => { notes.push(n.title); return orig(pid, n); };
  const half = Math.ceil((k.stageStart + k.stageEnd) / 2);
  day(g, half - g.day);
  assert.ok(notes.some((t) => t.includes(`Projekt ${k.name}: Zwischenbericht`)), 'Zwischenbericht zur Halbzeit');
  // Entscheidung genau am eigenen Tag (Zufall 0 → gelingt), unabhängig vom Quartalsbericht
  const reports = A.pf.reports, endK = k.stageEnd;
  withRandom(0, () => day(g, endK - g.day - 1));
  assert.equal(k.stage, 0, 'vor dem Tag keine Entscheidung');
  withRandom(0, () => day(g, 1));
  assert.equal(k.stage, 1, 'am eigenen Tag entschieden');
  // Stufenentscheidung des Vorstands (BALANCING 36): Befund, Wahl bis zum Abend – hier gleich „wie geplant“
  assert.ok(k.pick, 'Stufenentscheidung offen');
  g.firm.project(A.p, { op: 'stage', id: k.id, choice: 'plan' });
  assert.equal(k.stageStart, endK);
  assert.ok(k.stageEnd > g.day, 'nächste Stufe mit eigener Laufzeit');
  assert.ok(notes.some((t) => t.includes(`Projekt ${k.name}: Stufe geschafft`)));
  if (A.pf.reports === reports) assert.ok(true, 'kein Quartalsbericht dazwischen nötig');
  g.notify = orig;
  // Kalender der Firma zeigt je Projekt seinen eigenen Termin (zwei zufällige Laufzeiten dürfen zusammenfallen)
  const cal = g.firm.view(A.p).firm.info.cal.filter((c) => c.kind === 'project').map((c) => c.day).sort((a, b) => a - b);
  assert.deepEqual(cal, A.pf.projects.map((x) => x.stageEnd).sort((a, b) => a - b), 'jedes Projekt mit eigenem Termin im Kalender');
});

test('Krisenfolge „Projekte verzögern sich“ verschiebt den Entscheidungstag um ein Viertel Quartal', async () => {
  const g = new Game({ store: new Store(dir()) });
  const A = await startup(g);
  day(g, 1);
  g.firm.project(A.p, { op: 'start', size: 'mittel' });
  const x = A.pf.projects[0];
  const end0 = x.stageEnd;
  A.pf.fx.push({ due: A.pf.reports, kind: 'abwerbung', label: 'Neu besetzen', p: 1, delay: 1, E: 1 });
  C.quarter(g.firm, A.pf, A.s);
  assert.equal(x.stageEnd, end0 + Math.round(63 / 4));
});

test('Rivalen verkaufen ihr Startup nicht mehr pauschal ab 20 % Aufschlag: Mindestaufschlag nach Lage, Wachstum und Produkten', async () => {
  const g = new Game({ store: new Store(dir()) });
  const A = await startup(g);
  assert.equal(B.askPremium(g.firm, A.pf), Infinity, 'vor dem ersten Bericht kein Verkauf');
  A.pf.reports = 2;
  const f = A.s.fund;
  f.quarters.push({ label: 'Qx', eps: 1, est: 1, day: g.day });
  f.g = 0.03; A.pf.products = []; A.pf.projects = [];
  const base = B.askPremium(g.firm, A.pf);
  assert.ok(base >= 0.1 && base <= 0.5);
  f.g = 0.08; A.pf.products = [{ id: 'a' }, { id: 'b' }];
  const hot = B.askPremium(g.firm, A.pf);
  assert.ok(hot > base, 'Wachstum und Produkte heben den Preis');
  assert.ok(hot <= 0.5);
  f.g = 0.03; A.pf.products = []; f.quarters.push({ label: 'Qy', eps: -0.5, est: 1, day: g.day });
  assert.ok(B.askPremium(g.firm, A.pf) < base, 'Verlust: billiger zu haben');
});

test('Kurse: Grundrauschen des fairen Kurses im Echtzeit-Kalender wie im kalibrierten Hybrid (je Spieljahr gerechnet)', async () => {
  const g = new Game({ store: new Store(dir()) });
  const list = [...g.stocks.values()].filter((x) => x.kind === 'stock' && !x.allDay).slice(0, 6);
  const save = { ...settings.game };
  const rnd0 = Math.random;
  // Handelstag in 40 Schritten (echte Millisekunden je Schritt aus der Uhr)
  let ms = 1;
  for (let lo = 1, hi = 86_400_000, i = 0; i < 60; i++) { ms = (lo + hi) / 2; if (g.clock.dayFraction(ms) < 1 / 40) lo = ms; else hi = ms; }
  const measure = (over, seed) => {
    let a = seed;
    Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    // U-Form im Tagesverlauf aus (Abschnitt 60): Die Uhr steht hier, alle 40 Schritte fielen auf dieselbe Tageszeit und trügen
    // deren Gewicht statt des Tagesmittels 1
    Object.assign(settings.game, { growthAccrual: false, intradayU: false, ...over });
    g.macro.sentiment = 0; g.macro.sectorMood = {};
    const lr = new Map(list.map((s) => [s, []]));
    for (const s of list) { s.mis = 0; s.hDay = 1; s.fair = g.econ.valueOf(s, g.econ.ctx()); s.prevL = Math.log(s.fair); }
    for (let d = 0; d < 400; d++) {
      for (let k = 0; k < 40; k++) g.econ.step(ms, true);
      for (const s of list) { const v = Math.log(s.fair); lr.get(s).push(v - s.prevL); s.prevL = v; }
    }
    const r = list.map((s) => { const x = lr.get(s); const m = x.reduce((p, q) => p + q, 0) / x.length; return (Math.sqrt(x.reduce((p, q) => p + (q - m) ** 2, 0) / (x.length - 1)) * Math.sqrt(252)) / s.vol; });
    return r.sort((p, q) => p - q)[Math.floor(r.length / 2)];
  };
  try {
    const rt = measure({ volCore: TIME_PRESETS.realtime.volCore, misHalfLifeDays: TIME_PRESETS.realtime.misHalfLifeDays }, 7);
    const old = measure({ volCore: 1, misHalfLifeDays: 15 }, 7);
    // Hybrid: Grundrauschen je 252 Tage gerechnet, Jahresvola über 84 Tage → Anteil ≈ 1,1 · √(84/252) ≈ 0,64 des Ziels; den Rest
    // lieferten Kursbildung, Nachrichten und Zahlen. Echtzeit übernimmt diesen Anteil (volCore 0,58), statt ihn zu verdreifachen.
    assert.ok(rt > 0.5 && rt < 0.8, `Echtzeit-Werte: ${rt.toFixed(2)} × Ziel`);
    assert.ok(old > 0.95 && old < 1.3, `Hybrid-Werte im Echtzeit-Kalender: ${old.toFixed(2)} × Ziel`);
    assert.ok(Math.abs(rt / old - TIME_PRESETS.realtime.volCore) < 0.1);
  } finally { Math.random = rnd0; Object.assign(settings.game, save); }
});
