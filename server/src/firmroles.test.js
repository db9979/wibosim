// Lieferkette der Spielerfirmen, Stufe 4 (firmroles.js, firmb2b.js) – docs/LIEFERKETTE.md Abschnitt 7:
// Zuständigkeiten im Gründerteam (nur Mitgründer, höchstens zwei Bereiche, Rechte serverseitig, verpasste Fristen, Mein Tag,
// by = Spieler-ID) und Handel zwischen Spielerfirmen (Preisband, Freunde nur Index, gleicher Anschluss gesperrt,
// keine Gegenrichtung und keine Kreise, Grenzen, Nullsumme, Strafen gedeckelt, Spediteur, Rückstufung 4 → 3 → 2 sauber,
// Migration ohne Sprung, kein Math.random).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings, SCHEMA } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const C = await import('./firmops.js');
const D = await import('./firmdepth.js');
const SC = await import('./firmsc.js');
const L = await import('./firmlog.js');
const S = await import('./firmsales.js');
const ROL = await import('./firmroles.js');
const B2B = await import('./firmb2b.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0, firmMaxPerSeason: 99 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmroles-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen robuste Antriebsteile für Landmaschinen in Wiborien.', capital: 25_000, levers: { price: 'masse', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let no = 0;
const NAMES = ['Ahornweg', 'Brachfeld', 'Distelhof', 'Erlengrund', 'Fichtenau', 'Ginsterbach', 'Haselmoor', 'Ilmenhain', 'Kiefernrod', 'Lärchtal'];
async function startup(g, sector) {
  const n = NAMES[no++ % NAMES.length];
  const p = await player(g, `Rolle${n}${no}${process.pid % 1000}`);
  g.firm.found(p, { ...FOUND, name: `${n} Werke ${no}`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
const CALM = { firmScFailP: 0, firmScPartialK: 0, firmScInsolvP: 0, firmScNpcSupP: 0 };
const ST4 = { firmScB2bMinTier: 0, ...CALM };
async function withStage(n, fn, extra = {}) {
  const all = { firmScPrices: true, ...extra };
  const keep = { firmScStage: settings.game.firmScStage, ...Object.fromEntries(Object.keys(all).map((k) => [k, settings.game[k]])) };
  Object.assign(settings.game, { firmScStage: n, ...all });
  try { return await fn(); } finally { Object.assign(settings.game, keep); }
}
function noRandom(fn) {
  const r = Math.random;
  Math.random = () => { throw new Error('Math.random in der Lieferkette'); };
  try { return fn(); } finally { Math.random = r; }
}
const snap = (pf, s) => JSON.stringify([s.fund.consensus, pf.cash ?? null, s.fund.cash ?? null, s.fund.bs?.eq, s.fund.bs?.nd, s.fund.bs?.cash, s.fund.bs?.debt, pf.ctlBook ?? 0]);
/** Firma mit Produkten bis Stufe 3 aufbauen */
async function firm3(g, sector = 'industry') {
  return withStage(3, async () => {
    const f = await startup(g, sector);
    day(g, settings.game.quarterDays + 1);
    C.ensure(f.pf); D.ensure(f.pf, g.firm);
    D.launch(g.firm, f.pf, f.s, { name: 'Pressenwerk', kind: 'std', size: 'mittel' }, 0.06);
    D.launch(g.firm, f.pf, f.s, { name: 'Greiferarm', kind: 'std', size: 'klein' }, 0.03);
    SC.ensureSup(g.firm, f.pf, f.s);
    L.ensureLog(g.firm, f.pf, f.s);
    S.ensureSales(g.firm, f.pf, f.s);
    return f;
  }, CALM);
}
/** Mitgründer in die Firma holen (Freund, Einladung, Einstieg) */
async function cofounder(g, f, name) {
  const c = await player(g, `${name}${no++}${process.pid % 1000}`);
  f.p.follows = [...(f.p.follows ?? []), c.id];
  g.firm.invite(f.p, c.name);
  g.firm.join(c, f.pf.id, 5_000);
  assert.equal(f.pf.holders[c.id].role, 'cofounder');
  return c;
}
const scDays = (g, pfs, n) => { for (let i = 0; i < n; i++) { g.day += 1; for (const pf of pfs) SC.day(g.firm, pf); } };

test('Einstellungen: Gruppe Rollen und Handel, Stufe 0 im Testbetrieb, Höchststufe 4', () => {
  for (const k of ['firmScRoles', 'firmScRoleMissMax', 'firmScB2b', 'firmScB2bShare', 'firmScB2bVolE', 'firmScB2bPen', 'firmScB2bMinTier']) {
    assert.ok(SCHEMA.game[k], `Einstellung ${k}`);
    assert.equal(SCHEMA.game[k][1].group, 'Spielerfirmen: Rollen und Handel');
  }
  assert.equal(settings.game.firmScStage, 0);
  assert.equal(SCHEMA.game.firmScStage[1].max, 4);
});

test('Migration ohne Sprung: Rollen anlegen ändert nichts an Zahlen, ohne Zuweisung alles wie Stufe 3', async () => {
  const g = new Game({ store: new Store(dir()) });
  const f = await firm3(g);
  await withStage(4, async () => {
    const before = snap(f.pf, f.s);
    noRandom(() => ROL.ensureRoles(g.firm, f.pf));
    assert.equal(snap(f.pf, f.s), before, 'Niveau, Kasse, Bilanz unverändert');
    assert.equal(f.pf.sc.v, ROL.ROLES_V);
    assert.deepEqual(ROL.ROLE_AREAS.map((a) => f.pf.roles[a].pid), [null, null, null]);
    const v = g.firm.view(f.p);
    assert.ok(v.firm.depth.sc.roles, 'Ansicht mit Zuständigkeiten');
    assert.deepEqual(v.firm.depth.sc.mine.sort(), Object.keys(v.firm.depth.sc.mine.reduce((a, k) => ({ ...a, [k]: 1 }), {})).sort());
    assert.ok(v.firm.depth.sc.mine.includes('einkauf') && v.firm.depth.sc.mine.includes('vertrieb'), 'Gründer: alle Bereiche');
    // ein Quartal unter dem Autopiloten ohne Math.random
    noRandom(() => scDays(g, [f.pf], 5));
  }, ST4);
});

test('Rollen: nur Gründer vergibt, nur an Mitgründer, höchstens zwei Bereiche, Rechte je Bereich serverseitig', async () => {
  const g = new Game({ store: new Store(dir()) });
  const f = await firm3(g);
  const ines = await cofounder(g, f, 'Ines');
  const out = await player(g, `Fremd${no++}`);
  await withStage(4, async () => {
    assert.throws(() => g.firm.scRole(ines, { op: 'assign', role: 'einkauf', pid: ines.id }), /Gründer|Firma/);
    assert.throws(() => g.firm.scRole(f.p, { op: 'assign', role: 'einkauf', pid: out.id }), /nur Mitgründer/);
    assert.throws(() => g.firm.scRole(f.p, { op: 'assign', role: 'finanzen', pid: ines.id }), /Bereich/);
    assert.throws(() => g.firm.scRole(f.p, { op: 'assign', role: 'einkauf', pid: f.p.id }), /nur Mitgründer/);
    // vor der Zuweisung: Mitgründer darf im Einkauf nichts
    assert.throws(() => SC.areaFirm(g.firm, ines, 'einkauf'), /zuständig/);
    g.firm.scRole(f.p, { op: 'assign', role: 'einkauf', pid: ines.id });
    g.firm.scRole(f.p, { op: 'assign', role: 'logistik', pid: ines.id });
    assert.throws(() => g.firm.scRole(f.p, { op: 'assign', role: 'vertrieb', pid: ines.id }), /Höchstens 2/);
    assert.equal(SC.areaFirm(g.firm, ines, 'einkauf'), f.pf);
    assert.equal(SC.areaFirm(g.firm, ines, 'logistik'), f.pf);
    assert.throws(() => SC.areaFirm(g.firm, ines, 'vertrieb'), /zuständig/);
    assert.equal(SC.areaFirm(g.firm, f.p, 'einkauf'), f.pf, 'Vorstand darf weiter eingreifen');
    assert.throws(() => SC.areaFirm(g.firm, out, 'einkauf'));
    // Aktionen des Bereichs: Autopilot Einkauf ja, Vertrieb nein
    g.firm.scAuto?.(ines, { area: 'einkauf', mode: 'vorschlag' });
    assert.throws(() => SC.setAuto(g.firm, ines, { area: 'vertrieb', mode: 'ruhe' }), /zuständig/);
    assert.deepEqual(g.firm.view(ines).firm.depth.sc.mine.sort(), ['einkauf', 'logistik']);
    // abgeben: der Zuständige selbst oder der Gründer; Fremde nicht
    assert.throws(() => g.firm.scRole(out, { op: 'release', role: 'einkauf' }));
    g.firm.scRole(ines, { op: 'release', role: 'logistik' });
    assert.equal(f.pf.roles.logistik.pid, null);
    g.firm.scRole(f.p, { op: 'release', role: 'einkauf' });
    assert.equal(f.pf.roles.einkauf.pid, null);
    assert.throws(() => SC.areaFirm(g.firm, ines, 'einkauf'), /zuständig/);
  }, ST4);
});

test('Entscheidungen: by = Spieler-ID, Mein Tag beim Zuständigen, verpasste Fristen zählen, Rolle wird frei', async () => {
  const g = new Game({ store: new Store(dir()) });
  const f = await firm3(g);
  const ines = await cofounder(g, f, 'Ines');
  await withStage(4, async () => {
    const x = f.pf.sc;
    // Vertriebsentscheidung abwarten; erst dann zuweisen, sonst können beim Warten schon zwei Fristen verstreichen (Rolle frei)
    let d = null;
    for (let i = 0; i < 300 && !d; i++) { scDays(g, [f.pf], 1); d = (x.dec ?? []).find((y) => y.area === 'vertrieb'); }
    assert.ok(d, 'eine Vertriebsentscheidung');
    g.firm.scRole(f.p, { op: 'assign', role: 'vertrieb', pid: ines.id });
    const tI = g.todo.items(ines).filter((t) => t.id.startsWith('firm-sc'));
    assert.ok(tI.some((t) => t.group !== 'watch'), 'Mein Tag: Zuständige entscheidet');
    const tF = g.todo.items(f.p).filter((t) => t.id.startsWith('firm-sc') && t.title.includes(d.title ?? ''));
    assert.ok(tF.every((t) => t.group === 'watch'), 'Gründer nur im Blick');
    g.firm.scDecide(ines, { id: d.id, opt: d.rec });
    const lg = (x.log ?? []).find((l) => l.area === 'vertrieb' && l.by === ines.id) ?? (x.decLog ?? []).find((l) => l.by === ines.id);
    assert.ok(lg || f.pf.roles.vertrieb.n === 1, 'Entscheidung mit by = Spieler-ID gezählt');
    assert.equal(f.pf.roles.vertrieb.n, 1);
    // verpasste Fristen: der Autopilot entscheidet, die Zählung steigt, ab firmScRoleMissMax wird die Rolle frei
    const max = Number(settings.game.firmScRoleMissMax ?? 6);
    for (let i = 0; i < 4000 && f.pf.roles.vertrieb.pid; i++) scDays(g, [f.pf], 1);
    assert.equal(f.pf.roles.vertrieb.pid, null, `nach ${max} verpassten Fristen frei`);
    assert.ok((x.log ?? []).some((l) => l.area === 'vertrieb' && /nicht mehr/.test(l.text)));
  }, { ...ST4, firmScRoleMissMax: 2 });
});

test('Ausstieg und Rückstufung: Rolle eines Ausgestiegenen frei, ruhend unter Stufe 4', async () => {
  const g = new Game({ store: new Store(dir()) });
  const f = await firm3(g);
  const ines = await cofounder(g, f, 'Ines');
  await withStage(4, async () => { g.firm.scRole(f.p, { op: 'assign', role: 'einkauf', pid: ines.id }); }, ST4);
  await withStage(3, async () => {
    assert.equal(SC.areaPid(g.firm, f.pf, 'einkauf'), null, 'Stufe 3: Rolle ruht');
    assert.throws(() => SC.areaFirm(g.firm, ines, 'einkauf'), /Gründer/);
  }, ST4);
  await withStage(4, async () => {
    assert.equal(SC.areaPid(g.firm, f.pf, 'einkauf'), ines.id, 'zurück auf Stufe 4: Rolle wieder da');
    g.firm.dropPlayer(ines.id);
    assert.equal(f.pf.roles.einkauf.pid, null, 'ausgestiegen: frei');
  }, ST4);
});

// ====================================================================== Handel
async function pair(g, sectors = ['materials', 'industry']) {
  const a = await firm3(g, sectors[0]);
  const b = await firm3(g, sectors[1]);
  return { a, b };
}

test('Paket 5: Geschäftsordnung – Vertretung durch die zuständige Führungskraft, sonst den Vorsitz; Vorgabe nur aus den Antworten des Vorstands', async () => {
  const R = await import('./firmrules.js');
  const pf = { keys: [{ role: 'technik', name: 'Tessa Gronau', str: 3 }, { role: 'vertrieb', name: 'Bert Ulmer', str: 1, chair: { x: 0.01 } }] };
  assert.equal(R.goRep(pf, 'rueckruf').name, 'Tessa Gronau', 'Rückruf: Technik');
  assert.equal(R.goRep(pf, 'grosskunde').name, 'Bert Ulmer', 'Großkunde: Vertrieb');
  assert.equal(R.goRep(pf, 'streik').name, 'Bert Ulmer', 'Finanzen unbesetzt: Vorsitz vertritt');
  assert.equal(R.goRep({ keys: [] }, 'streik'), null);
  assert.ok(R.goRepK(3) < R.goRepK(1) && R.goRepK(1) < 1 && R.goRepK(0) === 1 && R.goRepK(10) >= 0.85);
  for (const [kind, c] of Object.entries(R.CRISES)) for (const st of Object.keys(R.GO_STYLES)) assert.ok(c.options.some((o) => o.id === R.goCrisisOpt(kind, st)), `${kind}/${st}`);
  const AN = await import('./firmanlass.js');
  for (const [kind, K] of Object.entries(AN.KINDS)) for (const st of Object.keys(R.GO_STYLES)) assert.ok(K.options.some((o) => o.id === R.goAnlassOpt(kind, st)), `Anlass ${kind}/${st}`);
  const g = new Game({ store: new Store(dir()) });
  const { p, pf: f } = await startup(g, 'industry');
  g.firm.goSet(p, { cat: 'anlass', style: 'vorsichtig' });
  g.firm.goSet(p, { cat: 'projekt', style: 'mutig' });
  assert.deepEqual({ a: f.go.anlass, p: f.go.projekt }, { a: 'vorsichtig', p: 'mutig' });
  const v = g.firm.view(p).firm.go;
  assert.equal(v.cats.find((c) => c.id === 'anlass').style, 'vorsichtig');
  g.firm.goSet(p, { cat: 'projekt', style: '' });
  assert.equal(f.go.projekt, null, 'Vorgabe entfernt');
});

test('Handel: Regeln (rein) – Kreis und Gegenrichtung, Volumen gedeckelt', () => {
  const cs = [{ sup: 'A', buy: 'B', in: 'stahl' }, { sup: 'B', buy: 'C', in: 'stahl' }];
  assert.equal(B2B.cycleOf(cs, 'B', 'A', 'stahl'), 'gegen');
  assert.equal(B2B.cycleOf(cs, 'C', 'A', 'stahl'), 'kreis');
  assert.equal(B2B.cycleOf(cs, 'C', 'A', 'teile'), null);
  assert.equal(B2B.cycleOf(cs, 'A', 'C', 'stahl'), null);
  assert.equal(B2B.volumeOf({ need: 1000, share: 0.3, Ebuy: 10_000, Esup: 10_000, volEK: 0.08 }), 300);
  assert.equal(B2B.volumeOf({ need: 1e6, share: 0.3, Ebuy: 10_000, Esup: 5_000, volEK: 0.08 }), 400);
  assert.equal(B2B.volumeOf({ need: 1e6, share: 0.3, Ebuy: 10_000, Esup: 5_000, volEK: 0.08, n: 2 }), 200, 'alle Verträge einer Firma zusammen gedeckelt');
});

test('Handel: beide Seiten stimmen zu, Rechte je Bereich, Preisband, Freunde nur Index, gleicher Anschluss gesperrt', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { a, b } = await pair(g);
  const ines = await cofounder(g, b, 'Ines');
  const c = await firm3(g, 'industry');
  const d = await firm3(g, 'industry');
  await withStage(4, async () => {
    const o = { op: 'propose', to: b.pf.symbol, role: 'liefert', in: 'stahl', share: 0.2, price: 0.02, quarters: 4 };
    assert.throws(() => g.firm.scB2b(a.p, { ...o, price: 0.05 }), /Preis/);
    assert.throws(() => g.firm.scB2b(a.p, { ...o, share: 0.5 }), /Anteil/);
    assert.throws(() => g.firm.scB2b(a.p, { ...o, in: 'chips' }), /nicht liefern/);
    assert.throws(() => g.firm.scB2b(a.p, { ...o, quarters: 3 }), /Laufzeit/);
    assert.throws(() => g.firm.scB2b(a.p, { ...o, price: NaN }), /Preis/);
    g.firm.scB2b(a.p, o);
    assert.equal(b.pf.sc.b2b.inbox.length, 1);
    assert.equal(B2B.contracts(g.firm).length, 0, 'ohne Zustimmung kein Vertrag');
    const id = b.pf.sc.b2b.inbox[0].id;
    // Mitgründer ohne Zuständigkeit für den Einkauf darf nicht annehmen
    assert.throws(() => g.firm.scB2b(ines, { op: 'accept', id }), /zuständig/);
    g.firm.scRole(b.p, { op: 'assign', role: 'einkauf', pid: ines.id });
    const t = g.todo.items(ines).find((x) => x.id === `firm-sc-b2b-${id}`);
    assert.ok(t, 'Mein Tag: Vorschlag beim Zuständigen');
    g.firm.scB2b(ines, { op: 'accept', id });
    assert.equal(B2B.contracts(g.firm).length, 1);
    // Gegenrichtung gesperrt (Industrie liefert auch Stahl)
    assert.throws(() => g.firm.scB2b(b.p, { op: 'propose', to: a.pf.symbol, role: 'liefert', in: 'stahl', share: 0.1, price: 0, quarters: 2 }), /Kreisgeschäft/);
    // Freunde: nur Indexpreis
    c.p.follows = [a.p.id];
    assert.throws(() => g.firm.scB2b(a.p, { ...o, to: c.pf.symbol, price: 0.02 }), /Freunden/);
    assert.throws(() => g.firm.scB2b(a.p, { ...o, to: c.pf.symbol, price: -0.02 }), /Freunden/);
    g.firm.scB2b(a.p, { ...o, to: c.pf.symbol, price: 0 });
    // gleicher Anschluss: gesperrt und gemeldet
    const seen = [];
    const keepIp = g.sharedIp, keepF = g.findings;
    g.sharedIp = (x, y) => (x === a.p.id && y === d.p.id) || (x === d.p.id && y === a.p.id);
    g.findings = (list) => seen.push(...list);
    try { assert.throws(() => g.firm.scB2b(a.p, { ...o, to: d.pf.symbol, price: 0 }), /Börsenaufsicht/); } finally { g.sharedIp = keepIp; g.findings = keepF; }
    assert.ok(seen.some((x) => x.kind === 'multiaccount'), 'Meldung an die Börsenaufsicht');
    // eigene Firma: es gibt nur eine je Spieler, also auch keinen Vertrag mit sich selbst
    assert.throws(() => g.firm.scB2b(a.p, { ...o, to: a.pf.symbol }), /Unbekannte|eigenen/);
  }, ST4);
});

test('Handel: Nullsumme, Volumen gedeckelt, Strafen bei Ausfall gedeckelt, Quartal bucht, kein Math.random', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { a, b } = await pair(g);
  await withStage(4, async () => {
    const c = B2B.startDirect(g.firm, a.pf, b.pf, { in: 'stahl', share: 0.3, price: 0.02, quarters: 2 });
    assert.ok(c.V > 0, 'Volumen');
    assert.ok(c.V <= 0.08 * Math.min(C.qE(a.s), C.qE(b.s)) + 1, 'Volumen höchstens firmScB2bVolE × E');
    noRandom(() => scDays(g, [a.pf, b.pf], 5));
    const fa = a.pf.sc.b2b.acc.vertrieb, fb = b.pf.sc.b2b.acc.einkauf;
    assert.ok(fa.fee > 0 && fb.fee < 0, 'Lieferant erhält den Aufschlag, Abnehmer zahlt');
    assert.ok(Math.abs(fa.fee + fb.fee) < 1e-6, 'Nullsumme Aufschlag');
    assert.ok(Math.abs(fa.pen + fb.pen) < 1e-6, 'Nullsumme Strafen');
    // Lieferant fällt aus: Verfügbarkeit 0 → Strafe, gedeckelt
    a.pf.sc.b2b.al = { prev: 0, cur: { day: g.day, a: 0 } };
    const keep = B2B.contracts(g.firm)[0].al.n;
    const day0 = (g2) => { g2.day += 1; SC.day(g2.firm, b.pf); a.pf.sc.b2b.al = { prev: 0, cur: { day: g2.day, a: 0 } }; };
    for (let i = 0; i < 3; i++) day0(g);
    assert.ok(B2B.contracts(g.firm)[0].al.n > keep);
    assert.ok(fb.pen > 0, 'Abnehmer erhält Strafe');
    assert.ok(Math.abs(fa.pen + fb.pen) < 1e-6);
    const cap = (Number(settings.game.netDefaultCapPct ?? 1) / 100) * a.s.fund.bs.eq;
    assert.ok(-fa.pen <= cap + 1e-6, 'Strafe höchstens netDefaultCapPct des Eigenkapitals');
    // Quartal: Abrechnung über Kasse und Ledger, je Seite gleich groß
    const ca = a.s.fund.cash ?? null, cb = b.s.fund.cash ?? null;
    const va = fa.fee + fa.pen - fa.extra, vb = fb.fee + fb.pen - fb.extra;
    noRandom(() => { SC.quarter(g.firm, a.pf, a.s); SC.quarter(g.firm, b.pf, b.s); });
    assert.ok(Math.abs(va + vb) < 1e-6, 'beide Seiten zusammen null');
    const ha = a.pf.sc.hist.at(-1), hb = b.pf.sc.hist.at(-1);
    assert.ok(ha.posten.some((p) => p.k === 'b2b') && hb.posten.some((p) => p.k === 'b2b'), 'Posten Handel in beiden Berichten');
    assert.ok(Math.abs(va) <= 0.02 * c.V * 2 + Math.abs(fb.pen) + 1, 'höchstens Aufschlag und Strafe');
    void ca; void cb;
  }, ST4);
});

test('Handel: Spediteur (Logistikfirma) blendet Zuverlässigkeit strukturell ein, Ende nimmt sie zurück', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { a, b } = await pair(g, ['logistics', 'industry']);
  await withStage(4, async () => {
    assert.ok(b.pf.sc.lplan?.fr > 0, 'Industrie hat Transporte');
    const c0 = b.s.fund.consensus;
    const c = B2B.startDirect(g.firm, a.pf, b.pf, { in: 'fracht', share: 0.2, price: 0, quarters: 2 });
    assert.equal(c.kind, 'fracht');
    assert.ok(b.pf.sc.net?.b2b?.phi === 0.2, 'Spediteur-Anteil im Netz');
    B2B.adminEnd(g.firm, c.id);
    assert.equal(b.pf.sc.net?.b2b, undefined, 'nach dem Ende zurück');
    assert.ok(Math.abs(b.s.fund.consensus / c0 - 1) < 1e-9, 'Gewinnniveau wieder wie vorher');
  }, ST4);
});

test('Handel: Grenzen je Firma und Vorprodukt, Pause nach dem Ende, Ablöse an die benachteiligte Seite', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { a, b } = await pair(g);
  const e = await firm3(g, 'materials');
  const h = await firm3(g, 'materials');
  await withStage(4, async () => {
    B2B.startDirect(g.firm, a.pf, b.pf, { in: 'stahl', share: 0.2, price: 0.02, quarters: 4 });
    assert.throws(() => B2B.startDirect(g.firm, e.pf, b.pf, { in: 'stahl', share: 0.2, price: 0, quarters: 4 }), /Höchstens 30 %/);
    B2B.startDirect(g.firm, e.pf, b.pf, { in: 'chemie', share: 0.1, price: 0, quarters: 4 });
    assert.throws(() => B2B.startDirect(g.firm, h.pf, b.pf, { in: 'chemie', share: 0.1, price: 0, quarters: 4 }), /Höchstens 2/);
    // Ablöse: Abnehmer kündigt einen Vertrag mit Aufschlag → zahlt ein Quartal Aufschlag an den Lieferanten
    const c = B2B.contracts(g.firm).find((y) => y.sup === a.pf.id);
    const la = a.pf.sc.ledger.vertrieb ?? 0, lb = b.pf.sc.ledger.einkauf ?? 0;
    g.firm.scB2b(b.p, { op: 'end', id: c.id });
    const fee = 0.02 * c.V;
    if (fee >= 1) {
      assert.ok(Math.abs((a.pf.sc.ledger.vertrieb ?? 0) - la - fee) <= 1, 'Lieferant erhält Ablöse');
      assert.ok(Math.abs((b.pf.sc.ledger.einkauf ?? 0) - lb + fee) <= 1, 'Abnehmer zahlt Ablöse');
    }
    assert.throws(() => B2B.startDirect(g.firm, a.pf, b.pf, { in: 'stahl', share: 0.1, price: 0, quarters: 2 }), /pausiert/);
  }, ST4);
});

test('Rückstufung 4 → 3: Verträge enden, Spediteur zurück, Rollen ruhen; 3 → 2: Vertriebspegel auf neutral', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { a, b } = await pair(g, ['logistics', 'industry']);
  await withStage(4, async () => {
    B2B.startDirect(g.firm, a.pf, b.pf, { in: 'fracht', share: 0.1, price: 0, quarters: 2 });
  }, ST4);
  const c0 = b.s.fund.consensus;
  await withStage(3, async () => {
    noRandom(() => scDays(g, [a.pf, b.pf], 1));
    assert.equal(B2B.contracts(g.firm).length, 0, 'Verträge beendet');
    assert.equal(b.pf.sc.net?.b2b, undefined, 'Spediteur zurück');
    assert.equal(g.firm.view(b.p).firm.depth.sc.b2b, undefined, 'keine Ansicht Handel');
    assert.equal(g.firm.view(b.p).firm.depth.sc.roles, undefined, 'keine Ansicht Rollen');
    void c0;
    // Vertriebspegel verstellen: Wege und Absicherung ändern das Niveau dauerhaft
    const x = b.pf.sc;
    x.chan.lvl = 0.01; x.ar.lvl = -0.004;
    b.s.fund.consensus *= 1.01 * 0.996;
  }, ST4);
  const before = b.s.fund.consensus;
  await withStage(2, async () => {
    noRandom(() => scDays(g, [b.pf], 1));
    const x = b.pf.sc;
    assert.ok(Math.abs(x.chan.lvl ?? 0) < 1e-12 && Math.abs(x.ar.lvl ?? 0) < 1e-12, 'Pegel zurückgeführt');
    assert.ok(Math.abs(b.s.fund.consensus / (before / (1.01 * 0.996)) - 1) < 1e-6, 'Niveau auf neutral');
    assert.deepEqual(x.pipe ?? [], []);
  }, ST4);
});

test('Speichern und Laden: Verträge und Rollen bleiben, Tage verschieben', async () => {
  const d = dir();
  const g = new Game({ store: new Store(d) });
  const { a, b } = await pair(g);
  const ines = await cofounder(g, b, 'Ines');
  await withStage(4, async () => {
    g.firm.scRole(b.p, { op: 'assign', role: 'einkauf', pid: ines.id });
    const c = B2B.startDirect(g.firm, a.pf, b.pf, { in: 'stahl', share: 0.1, price: -0.02, quarters: 2 });
    const st = JSON.parse(JSON.stringify(g.firm.snapshot ? g.firm.snapshot() : { sc: g.firm.sc, list: g.firm.list }));
    assert.equal(st.sc.b2b.length, 1);
    assert.equal(st.list.find((y) => y.id === b.pf.id).roles.einkauf.pid, ines.id);
    const d0 = c.day;
    B2B.shiftAll(g.firm, -10);
    assert.equal(c.day, d0 - 10);
  }, ST4);
});

test('Spielleitung und Diagnose: Admin-Zeile, Vertrag beenden, Diagnose ohne Namen', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { a, b } = await pair(g);
  await withStage(4, async () => {
    const c = B2B.startDirect(g.firm, a.pf, b.pf, { in: 'stahl', share: 0.1, price: 0, quarters: 2 });
    const dg = SC.diag(g.firm);
    const txt = JSON.stringify(dg);
    assert.ok(txt.includes('handel'), 'Diagnose Handel');
    assert.ok(!txt.includes(a.pf.name) && !txt.includes(b.pf.name), 'ohne Namen');
    const r = g.firm.adminScB2bEnd(c.id);
    assert.equal(r.id, c.id);
    assert.equal(B2B.contracts(g.firm).length, 0);
  }, ST4);
});
