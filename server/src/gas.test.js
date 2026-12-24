import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gas-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { yearPhase, gasSeason, storageNorm, winterWeight, INSTRUMENTS } = await import('./assets.js');
const { analyze, mentionsGas } = await import('./newsanalysis.js');
const { stepMacro, createMacro, BILLS } = await import('./world.js');
const { ruleImpact } = await import('./population.js');
settings.news.enabled = false;

const newGame = (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gas-g-'))) => ({ g: new Game({ store: new Store(dir), now: () => Date.now() }), dir });
/** Handelstag, der im Spieljahr auf die Stelle phase (0 = 1. Januar) fällt */
const dayAt = (phase, Y) => 1 + Math.round(((phase - 0.25 + 1) % 1) * Y);
/** GAS so bewerten, als wäre der Gasmarkt beim Handelstag day (Speicherabweichung gap) */
function gasValue(g, day, gap = 0) {
  const st = g.assets.gasState();
  const keep = { day: st.day, gap: st.gap };
  Object.assign(st, { day, gap });
  try { return g.assets.value(g.stocks.get('GAS'), g.econ.ctx()); } finally { Object.assign(st, keep); }
}

test('Erdgas: Instrument wie Öl (Rohstoff, Handelszeiten, Startkurs um 35 €)', () => {
  const def = INSTRUMENTS.find((i) => i.symbol === 'GAS');
  const oel = INSTRUMENTS.find((i) => i.symbol === 'OEL');
  assert.equal(def.kind, 'commodity');
  assert.equal(def.name, 'Erdgas (1 MWh)');
  assert.equal(def.price, 35);
  assert.ok(Math.abs(def.vol - 0.6) < 1e-9);
  assert.equal(!!def.allDay, !!oel.allDay, 'Handelszeiten wie Öl');
  assert.equal(!!def.noShort, !!oel.noShort);
  const { g } = newGame();
  const s = g.stocks.get('GAS');
  assert.ok(s && s.asset && 'supply' in s.asset, 'Zustand angelegt');
  assert.ok(s.last > 28 && s.last < 45, `Startkurs ${s.last}`);
  assert.ok(Math.abs(s.last / s.fv - 1) < 0.01, 'Startkurs = innerer Wert (kein Sprung am ersten Tag)');
  assert.ok(g.tickers().some((t) => t.symbol === 'GAS' && t.kind === 'commodity'), 'erscheint in der Marktliste');
});

test('Erdgas: Heizsaison – im Winter teurer, im Sommer billiger (etwa ±15 %), am Spieldatum hängend', () => {
  const Y = 84;
  // Spieltag 1 liegt Anfang April
  assert.ok(Math.abs(yearPhase(1, Y) - 0.25) < 1e-9);
  assert.ok(Math.abs(yearPhase(1 + Y, Y) - 0.25) < 1e-9, 'Jahreszyklus');
  const jan = gasSeason(0.04), jul = gasSeason(0.54);
  assert.ok(Math.exp(jan) - 1 > 0.13 && Math.exp(jan) - 1 < 0.17, `Januar ${jan}`);
  assert.ok(Math.exp(jul) - 1 < -0.11 && Math.exp(jul) - 1 > -0.15, `Juli ${jul}`);
  // im Spiel: Gehandelt wird der Terminkontrakt – der planbare Verlauf ist eingepreist (BALANCING.md 68), der Spotpreis zeigt ihn
  const { g } = newGame();
  const Yg = g.cfg.daysPerYear;
  const w = gasValue(g, dayAt(0.04, Yg)), s = gasValue(g, dayAt(0.54, Yg));
  assert.ok(Math.abs(w / s - 1) < 0.005, `Winter/Sommer ${(w / s).toFixed(3)}`);
  // Der normale Saisonverlauf ist eingeplant: er wirkt nicht auf Inflation und Gewinne
  const gs = g.stocks.get('GAS');
  const fv0 = gs.fv;
  try {
    const st = g.assets.gasState(), keep = st.day;
    st.day = dayAt(0.04, Yg); gs.fv = gasValue(g, st.day);
    const winterExt = g.assets.ext().gas;
    st.day = dayAt(0.54, Yg); gs.fv = gasValue(g, st.day);
    const summerExt = g.assets.ext().gas;
    st.day = keep;
    assert.ok(Math.abs(winterExt - summerExt) < 0.01, `ext.gas Winter ${winterExt} / Sommer ${summerExt}`);
  } finally { gs.fv = fv0; }
});

test('Gasspeicher: im Sommer gefüllt, im Winter geleert; knapper Speicher vor/im Winter treibt den Preis', () => {
  // üblicher Füllstand: voll im Oktober, fast leer im April
  assert.ok(storageNorm(0.79) > 0.88 && storageNorm(0.29) < 0.36);
  const phases = Array.from({ length: 12 }, (_, i) => (i + 0.5) / 12);
  for (const ph of phases) {
    const rising = storageNorm(ph + 0.01) > storageNorm(ph);
    if (ph > 0.35 && ph < 0.75) assert.ok(rising, `Sommer (${ph.toFixed(2)}): wird gefüllt`);
    if (ph > 0.85 || ph < 0.2) assert.ok(!rising, `Winter (${ph.toFixed(2)}): wird geleert`);
  }
  assert.ok(winterWeight(0.04) > 0.9 && winterWeight(0.7) > 0.4 && winterWeight(0.54) < 0.1, 'Gewicht: Winter hoch, Herbst mittel, Hochsommer kaum');

  const { g } = newGame();
  const Y = g.cfg.daysPerYear;
  // Dezember: 12 Prozentpunkte unter dem Üblichen → deutlich teurer
  const dec = dayAt(0.96, Y);
  const low = gasValue(g, dec, -0.12) / gasValue(g, dec, 0);
  assert.ok(low > 1.1 && low < 1.2, `Dezember, Speicher knapp: ×${low.toFixed(3)}`);
  // Hochsommer: dieselbe Lücke wirkt kaum
  const jul = dayAt(0.55, Y);
  const lowSummer = gasValue(g, jul, -0.12) / gasValue(g, jul, 0);
  assert.ok(lowSummer < 1.02, `Juli, Speicher knapp: ×${lowSummer.toFixed(3)}`);
  // Vor dem Winter (September) wirkt sie schon spürbar
  const sep = dayAt(0.7, Y);
  assert.ok(gasValue(g, sep, -0.12) / gasValue(g, sep, 0) > 1.05, 'September: Lücke vor dem Winter treibt den Preis');

  // Fortschreiben: Füllstand folgt dem Jahresverlauf, Verlauf wird gespeichert, Wert bleibt endlich
  const rnd = Math.random;
  let flip = 0;
  Math.random = () => (flip++ % 2 ? 0.25 : 0.5);   // gauss() ≈ 0: nur der übliche Jahresverlauf
  try {
    const st = g.assets.gasState();
    st.gap = 0;
    const fills = [];
    for (let i = 0; i < Y; i++) { g.day++; g.econ.revalue(() => g.assets.stepGas()); fills.push(g.assets.storage()); }
    assert.ok(Math.max(...fills) > 0.85 && Math.min(...fills) < 0.4, 'ein Spieljahr: voll und fast leer');
    assert.ok(st.history.length > 10 && st.history.at(-1).day === g.day);
    assert.ok(Number.isFinite(g.stocks.get('GAS').fair));
  } finally { Math.random = rnd; }
});

test('Speicherpflicht und Gaspreisbremse wirken; Gesetze im bestehenden Format', () => {
  const brake = BILLS.find((b) => b.id === 'gasbrake'), duty = BILLS.find((b) => b.id === 'gasstore');
  assert.ok(brake && duty);
  for (const b of [brake, duty]) {
    assert.ok(['markt', 'staat', 'oeko'].includes(b.axis) && Number.isFinite(b.cost) && b.keywords.length && b.effects);
  }
  assert.ok(brake.cost > duty.cost && brake.cost > 0, 'Bremse kostet den Haushalt deutlich');
  assert.ok(brake.effects.consumer > 0 && (brake.macro.inflation ?? 0) < 0, 'entlastet Konsum');
  assert.ok(ruleImpact(brake).rente > 0 && ruleImpact(brake).land > 0, 'Bevölkerung begrüßt die Bremse');

  const { g } = newGame();
  const gs = g.stocks.get('GAS');
  const Y = g.cfg.daysPerYear;
  // teures Gas: 30 % über dem üblichen Niveau
  const st = g.assets.gasState();
  gs.fv = 35 * Math.exp(0.3);
  assert.ok(Math.abs(g.assets.ext().gas - 0.3) < 1e-6);
  assert.ok(Math.abs(g.assets.ext().gasCpi - 0.3) < 1e-6);
  g.pol.inForce.gasbrake = { key: 'gasbrake', billId: 'gasbrake', title: brake.title, day: g.day, effects: {}, macro: {}, cost: brake.cost };
  assert.ok(Math.abs(g.assets.ext().gasCpi - 0.15) < 1e-6, 'Bremse halbiert die Wirkung auf Verbraucher');
  assert.ok(Math.abs(g.assets.ext().gas - 0.3) < 1e-6, '… nicht die Wirkung auf die Unternehmen');
  delete g.pol.inForce.gasbrake;

  // Speicherpflicht: Lücke schließt sich schneller und Ziel liegt über dem Üblichen
  const rnd = Math.random;
  Math.random = () => 0.5;
  try {
    const run = (withDuty) => {
      if (withDuty) g.pol.inForce.gasstore = { key: 'gasstore', billId: 'gasstore', title: duty.title, day: g.day, effects: {}, macro: {}, cost: duty.cost };
      else delete g.pol.inForce.gasstore;
      st.gap = -0.15; st.day = g.day;
      const d0 = g.day;
      for (let i = 0; i < 10; i++) { g.day++; g.assets.stepGas(); }
      const gap = st.gap; g.day = d0; st.day = d0;
      return gap;
    };
    const free = run(false), dutyGap = run(true);
    assert.ok(dutyGap > free + 0.03, `Lücke nach 10 Tagen: frei ${free.toFixed(3)}, mit Pflicht ${dutyGap.toFixed(3)}`);
    // Ereignis mit Speicherverlust fällt mit Pflicht kleiner aus
    st.gap = 0;
    g.assets.gasShock(0, 'Test', -0.1, false);
    assert.ok(Math.abs(st.gap + 0.06) < 1e-9, `Lücke ${st.gap}`);
  } finally { Math.random = rnd; delete g.pol.inForce.gasstore; }
});

test('Teures Gas: Inflation höher, Wachstum etwas schwächer, Bevölkerung murrt, Versorger gewinnen, Stahl verliert', () => {
  const rnd = Math.random;
  Math.random = () => 0.3;
  try {
    const a = createMacro(), b = createMacro();
    a.ext = { oil: 0, usd: 0, risk: 0, gas: 0, gasCpi: 0 };
    b.ext = { oil: 0, usd: 0, risk: 0, gas: 0.3, gasCpi: 0.3 };
    for (let i = 0; i < 84; i++) { stepMacro(a, 1 / 84, 2 / 84); stepMacro(b, 1 / 84, 2 / 84); }
    const dInfl = b.inflation - a.inflation, dGdp = b.gdp - a.gdp;
    assert.ok(dInfl > 0.1 && dInfl < 0.4, `Inflation +${dInfl.toFixed(2)} Pp. (moderat)`);
    assert.ok(dGdp < 0 && dGdp > -0.2, `Wachstum ${dGdp.toFixed(2)} Pp.`);
  } finally { Math.random = rnd; }

  const { g } = newGame();
  const gs = g.stocks.get('GAS');
  const Y = g.cfg.daysPerYear;
  const base = 35 * Math.exp(gasSeason(yearPhase(g.assets.gasState().day, Y)));
  const fv0 = gs.fv;
  const at = (dev) => {
    gs.fv = base * Math.exp(dev);
    const ctx = g.econ.ctx();
    const v = (sym) => g.econ.valueOf(g.stocks.get(sym), ctx);
    const pop = g.pop.view().groups;
    return { HLIO: v('HLIO'), STHL: v('STHL'), NVLT: v('NVLT'), KRMA: v('KRMA'), heat: Object.fromEntries(pop.map((x) => [x.id, x.reasons.find((r) => r.label.startsWith('Heizkosten'))?.amt ?? 0])) };
  };
  try {
    const n = at(0), hi = at(0.3);
    assert.ok(hi.HLIO / n.HLIO > 1.04, 'Versorger profitiert');
    assert.ok(hi.STHL / n.STHL < 0.97, 'Stahl leidet');
    assert.ok(hi.KRMA / n.KRMA < 1, 'Handel leidet leicht');
    assert.ok(Math.abs(hi.NVLT / n.NVLT - 1) < 1e-9, 'Technologie unberührt');
    assert.ok(hi.heat.land < 0 && hi.heat.rente < 0, `Heizkosten belasten Land und Rentner: ${JSON.stringify(hi.heat)}`);
    assert.ok(hi.heat.land > -0.15, 'moderat');
  } finally { gs.fv = fv0; }
});

test('Nachrichten zum Gas: eigenes Thema, Vorzeichen, Stocken/Umkehr, Sprachmodell kennt das Thema', async () => {
  const cases = [
    ['Gaspreis steigt kräftig', 1], ['Gaspreis fällt deutlich', -1], ['Erdgas wird teurer', 1],
    ['Gasspeicher gut gefüllt', -1], ['Gasspeicher leeren sich schneller als erwartet', 1], ['Speicherfüllstand sinkt auf Rekordtief', 1],
    ['LNG-Lieferungen steigen deutlich', -1], ['Gaslieferungen aus dem Osten gedrosselt', 1], ['Pipeline-Störung treibt Gaspreise', 1],
    ['Flüssiggas-Importe nehmen zu', -1], ['Gasmangel droht im Winter', 1], ['Regierung beschließt Gaspreisbremse', -1], ['Gasumlage kommt', 1],
    ['Gaspreisanstieg gerät ins Stocken', -1], ['Gaspreis steigt nicht weiter', -1], ['Erdgaspreise sinken auf Jahrestief', -1],
  ];
  for (const [title, sign] of cases) {
    const a = analyze(title);
    assert.equal(Math.sign(a.topics.gas ?? 0), sign, `${title}: ${JSON.stringify(a.topics)}`);
    assert.equal(a.topics.oil, undefined, `${title}: kein Öl-Thema`);
    // für Verbraucher und Börse: teures Gas schlecht, billiges gut
    assert.equal(Math.sign(a.sentiment), -sign, `${title}: Stimmung ${a.sentiment}`);
    assert.ok(a.sectors.includes('energy'), `${title}: Energie betroffen`);
    assert.equal(Math.sign(a.sectorImpact.energy), sign, `${title}: Versorger`);
  }
  // Öl bleibt Öl, beides zusammen geht auch
  assert.equal(analyze('Ölpreis steigt kräftig').topics.gas, undefined);
  const both = analyze('Öl- und Gaspreise steigen');
  assert.ok(both.topics.gas > 0 && both.topics.oil > 0);
  assert.equal(analyze('Gastronomie meldet Umsatzplus').topics.gas, undefined, 'kein Gas in „Gastronomie“');
  assert.ok(mentionsGas('Gasspeicher-Füllstand sinkt') && mentionsGas('LNG-Terminal eröffnet') && !mentionsGas('Gastronomie boomt'));
  // Sprachmodell: Prompt nennt das Thema, Prüfung lässt es durch
  const src = fs.readFileSync(new URL('./newsanalysis.js', import.meta.url), 'utf8');
  assert.match(src, /oil, gas, rates/);
  const { validate } = await import('./newsanalysis.js');
  assert.deepEqual(validate({ relevant: true, sentiment: -0.3, topics: { gas: 0.8 } }).topics, { gas: 0.8 });
});

test('Gas-Meldung bewegt GAS, Versorger und Stahl – Öl nur schwach, WiboCoin gar nicht; Ursachen-Anzeige stimmt', () => {
  const { g } = newGame();
  const rnd = Math.random;
  let id = 0;
  const run = (title, analysis = null) => {
    const a = analysis ?? analyze(title);
    const f0 = new Map([...g.stocks.values()].map((s) => [s.symbol, s.fair]));
    const sup0 = g.stocks.get('GAS').asset.supply, sent0 = g.macro.sentiment, mood0 = { ...g.macro.sectorMood };
    g.causes.state.bySym = {};
    Math.random = () => 0.5;
    try { g.addNews({ id: `gt${id++}`, title, source: 'Test', real: true, sentiment: a.sentiment, sectors: a.sectors, ts: Date.now(), analysis: a }); } finally { Math.random = rnd; }
    const mv = Object.fromEntries([...g.stocks.values()].map((s) => [s.symbol, Math.log(s.fair / f0.get(s.symbol))]));
    const booked = g.causes.view('GAS')[0]?.items.find((x) => x.label.startsWith('Nachricht: '))?.pct ?? 0;   // Ursache trägt die Wiborien-Fassung (wibonews.js)
    for (const s of g.stocks.values()) s.fair = f0.get(s.symbol);
    g.stocks.get('GAS').asset.supply = sup0; g.macro.sentiment = sent0; Object.assign(g.macro.sectorMood, mood0);
    g.news = [];
    g.newsBudget.log = []; g.newsBudget.stories = [];   // jede Meldung einzeln messen, ohne Wirkungsbudget vorheriger
    return { mv, booked };
  };
  const up = run('Gaspreis steigt kräftig');
  assert.ok(up.mv.GAS > 0.02 && up.mv.GAS < 0.12, `GAS ${(up.mv.GAS * 100).toFixed(2)} %`);
  assert.ok(up.mv.OEL > 0 && up.mv.OEL < up.mv.GAS * 0.25, `OEL nur schwach: ${(up.mv.OEL * 100).toFixed(2)} %`);
  assert.equal(up.mv.WIBC, 0, 'WiboCoin unberührt');
  assert.ok(up.mv.HLIO > 0, 'Versorger steigt');
  assert.ok(up.mv.STHL < 0 && up.mv.KRMA < 0, 'Stahl und Handel fallen');
  assert.ok(Math.abs(up.booked - (Math.exp(up.mv.GAS) - 1) * 100) < 0.01, `Ursachen: gebucht ${up.booked} %`);
  const down = run('Gasspeicher randvoll – Gaspreis fällt deutlich');
  assert.ok(down.mv.GAS < -0.02, `GAS ${(down.mv.GAS * 100).toFixed(2)} %`);
  assert.equal(down.mv.WIBC, 0);
  // Ölmeldung: Gas zieht nur leicht mit
  const oil = run('Ölpreis steigt kräftig');
  assert.ok(oil.mv.GAS > 0 && oil.mv.GAS < oil.mv.OEL * 0.4, `Öl-Meldung: GAS ${(oil.mv.GAS * 100).toFixed(2)} %, OEL ${(oil.mv.OEL * 100).toFixed(2)} %`);
  // Sprachmodell schreibt einer Meldung ohne Gasbezug ein Gas-Thema zu: halbe Wirkung
  const full = run('Gaspreis steigt', { by: 'llm', sentiment: 0, sectors: [], topics: { gas: 0.8 }, strength: 0.5, reasons: [] });
  const half = run('Marktbericht: DAX schließt im Minus', { by: 'llm', sentiment: 0, sectors: [], topics: { gas: 0.8 }, strength: 0.5, reasons: [] });
  assert.ok(Math.abs(half.mv.GAS / full.mv.GAS - 0.5) < 0.02, `ohne Gasbezug ×${(half.mv.GAS / full.mv.GAS).toFixed(2)}`);
});

test('Alter Spielstand ohne Erdgas: GAS wird sauber ergänzt, Gasmarkt angelegt, Spiel läuft weiter', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gas-old-'));
  const { g } = newGame(dir);
  g.day = 137;
  const oel = g.stocks.get('OEL').last;
  g.flush(true);
  g.store.close();
  // Spielstand so zurechtstutzen, wie ihn eine Version ohne Erdgas gespeichert hätte
  const store = new Store(dir);
  const { meta } = store.load();
  delete meta.stocks.GAS;
  delete meta.macro.gas;
  meta.macro.ext = { oil: 0.05, usd: 0, risk: 0 };
  meta.core.day = 137;
  store.write({ meta });
  store.close();

  const g2 = new Game({ store: new Store(dir), now: () => Date.now() });
  const s = g2.stocks.get('GAS');
  assert.ok(s, 'GAS vorhanden');
  assert.equal(s.kind, 'commodity');
  assert.ok(s.asset && s.asset.supply === 0 && s.asset.drift === 0, 'Zustand frisch angelegt');
  assert.ok(g2.macro.gas && g2.macro.gas.day === 137 && g2.macro.gas.gap === 0, 'Gasmarkt im Makrozustand angelegt');
  assert.ok(Math.abs(s.last / s.fv - 1) < 0.01 && s.prevClose === s.last, `Kurs aus dem inneren Wert (${s.last} / ${s.fv})`);
  assert.equal(g2.stocks.get('OEL').last, oel, 'übrige Werte unverändert');
  assert.ok(Number.isFinite(g2.assets.ext().gas));
  // ein Handelstag und Takte laufen ohne Fehler; danach wird GAS mitgespeichert
  g2.econ.newDay();
  for (let i = 0; i < 20; i++) g2.econ.step(1000, true);
  assert.ok(Number.isFinite(s.fair) && s.fair > 0);
  assert.ok(g2.econ.publicMacro().gas.storage > 0);
  g2.flush(true);
  assert.ok(g2.store.load().meta.stocks.GAS, 'GAS im Spielstand');
  assert.ok(g2.store.load().meta.macro.gas, 'Gasspeicher im Spielstand');
});

test('Erdgas: in Echtzeit folgt der Spielmonat dem Kalender', async () => {
  const { calendarPhase, MONTHS: M } = await import('./assets.js');
  const month = (iso) => M[Math.floor(calendarPhase(Date.parse(iso), 'Europe/Berlin') * 12)];
  assert.equal(month('2026-12-04T10:00:00Z'), 'Dezember');
  assert.equal(month('2026-04-01T08:00:00Z'), 'April');
  assert.equal(month('2026-01-01T00:30:00+01:00'), 'Januar');
  assert.equal(month('2026-12-31T23:30:00Z'), 'Januar', 'Zeitzone Berlin: schon 1. Januar');
  assert.equal(month('2026-02-28T12:00:00Z'), 'Februar');
  const g = { macro: {}, day: 5, clock: { turbo: false, now: () => Date.parse('2026-12-04T10:00:00Z') } };
  const a = new (await import('./assets.js')).Assets(g);
  Object.defineProperty(a, 'cfg', { value: { timezone: 'Europe/Berlin', daysPerYear: 250 } });
  const info = a.gasInfo(0);
  assert.equal(info.month, 'Dezember');
  assert.equal(info.heating, true);
});
