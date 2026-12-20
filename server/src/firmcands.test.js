// Spielerfirmen, Schlüsselpersonen: mehrere Bewerber je Rolle (firmdepth.makeCands/cands), Schwerpunkte mit Vor- und
// Nachteil, verdeckte Wechselbereitschaft (Gespräch), Einstellen über das Quartalsbudget, Migration alter Listen und die
// Auswahl der Rivalen (firmbot.pickCand).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
process.env.DATA_DIR = DATA;
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const R = await import('./firmrules.js');
const C = await import('./firmops.js');
const D = await import('./firmdepth.js');
const B = await import('./firmbot.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0, firmCrisisRate: 0 });
settings.news.enabled = false;

const dirs = [DATA];
const dir = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmc-')); dirs.push(d); return d; };
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let no = 0;
async function startup(g) {
  no++;
  const p = await player(g, `Chefin${no}`);
  g.firm.found(p, { ...FOUND, name: `Bewerberwerk ${['Nord', 'Sued', 'Ost', 'West', 'Mitte', 'Hafen'][no % 6]} ${no}`, sector: 'tech' });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
const roles = Object.keys(R.KEY_ROLES);

test('Regeln: Schwerpunkte haben je einen Vor- und einen Nachteil, Stärke kostet mehr', () => {
  for (const [id, t] of Object.entries(R.KEY_TRAITS)) {
    const better = t.sal < 1 || t.fee < 1 || t.x > 1 || t.loyal > 0 || t.crisis < 1;
    const worse = t.sal > 1 || t.fee > 1 || t.x < 1 || t.loyal < 0 || t.crisis > 1;
    assert.ok(better && worse, `${id}: Vor- und Nachteil`);
    assert.ok(t.label && t.pro && t.con);
  }
  for (const trait of Object.keys(R.KEY_TRAITS)) {
    const c1 = { str: 1, trait }, c3 = { str: 3, trait };
    for (const rev of [10e6, 100e6, 400e6]) assert.ok(R.keyCandSal(c3, rev) > R.keyCandSal(c1, rev) && R.keyCandFee(c3, rev) > R.keyCandFee(c1, rev), 'stärker = teurer');
  }
  assert.equal(R.keyPow({ str: 2 }), 2, 'ältere Personen ohne Schwerpunkt wirken mit ihrer Stärke');
  assert.ok(R.keyPow({ str: 2, trait: 'wachstum' }) > 2 && R.keyPow({ str: 2, trait: 'sparsam' }) < 2);
  assert.equal(R.keyCrisis({ keys: [{ trait: 'krise' }, { trait: 'treu' }] }), R.KEY_TRAITS.krise.crisis);
  assert.equal(R.keyCrisis({ keys: [] }), 1);
  assert.equal(R.keyCandsN({}), 3);
  assert.equal(R.keyCandsN({ firmKeyCands: 99 }), R.KEY_CANDS_MAX);
  assert.equal(R.keyCandsN({ firmKeyCands: 0 }), 1);
});

test('Bewerberliste: deterministisch, drei je Rolle, verschieden in Stärke, Schwerpunkt und Gehalt', () => {
  const a = D.makeCands('f1', '4.1'), b = D.makeCands('f1', '4.1');
  assert.deepEqual(a, b, 'fester Zufall je Firma und Monat');
  assert.notDeepEqual(D.makeCands('f1', '4.2').map((c) => c.name), a.map((c) => c.name), 'neuer Monat, neue Liste');
  assert.equal(a.length, 3 * roles.length);
  assert.equal(new Set(a.map((c) => c.id)).size, a.length);
  assert.equal(new Set(a.map((c) => c.name)).size, a.length, 'keine doppelten Namen');
  for (const role of roles) {
    const r = a.filter((c) => c.role === role);
    assert.equal(r.length, 3);
    assert.equal(new Set(r.map((c) => c.trait)).size, 3, `${role}: drei verschiedene Schwerpunkte`);
    assert.ok(new Set(r.map((c) => c.str)).size >= 2, `${role}: nicht alle gleich stark`);
    for (const c of r) { assert.ok(c.salK >= 0.92 && c.salK <= 1.08); assert.ok(R.KEY_WB[c.wb]); }
  }
  // Über viele Firmen: alle Stärken kommen vor, keine Rolle bekommt immer dieselbe Mischung
  const all = Array.from({ length: 40 }, (_, i) => D.makeCands(`x${i}`, '1.0')).flat();
  for (const s of [1, 2, 3]) assert.ok(all.some((c) => c.str === s));
  // Spielleitung ändert die Zahl: die ersten Personen bleiben dieselben
  const five = D.makeCands('f1', '4.1', 5);
  assert.equal(five.length, 5 * roles.length);
  assert.deepEqual(five.filter((c) => a.some((x) => x.id === c.id)), a);
  assert.equal(D.makeCands('f1', '4.1', 1).length, roles.length);
});

test('Ansicht: Wirkung netto je Quartal, Wechselbereitschaft verdeckt, Einstellung über die Admin-Zahl', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  day(g, settings.game.quarterDays + 1);
  const d = g.firm.view(p).firm.depth;
  assert.equal(d.cands.length, 9);
  assert.equal(d.candsN, 3);
  const E = C.qE(s), rev = C.revenueOf(s).year;
  for (const c of d.cands) {
    const raw = pf.cands.list.find((x) => x.id === c.id);
    assert.equal(c.wb, null, 'Wechselbereitschaft verdeckt');
    assert.ok(c.trait?.label && c.trait.pro && c.trait.con);
    assert.equal(c.salYear, R.keyCandSal(raw, rev), 'Jahresgehalt in € nach Band');
    assert.equal(c.salary, Math.round(R.keyCandSal(raw, rev) / 4));
    assert.equal(c.fee, R.keyCandFee(raw, rev));
    assert.equal(c.hunter, Math.round(0.3 * c.salYear), 'Personalberater 30 % des Jahresgehalts');
    assert.ok(c.fee <= c.salYear, 'Antrittsgeld höchstens ein Jahresgehalt');
    assert.equal(c.net, Math.round(R.keyNet(R.keyLevel(c.role, R.keyPow(raw), rev, E), R.eurToLevel(c.salYear, E)) * E));
    assert.ok(!('salK' in c), 'keine Rohwerte in der Antwort');
  }
  assert.ok(!JSON.stringify(d.cands).includes('"salK"'));
  settings.game.firmKeyCands = 2;
  try {
    const d2 = g.firm.view(p).firm.depth;
    assert.equal(d2.cands.length, 6);
    assert.deepEqual(d2.cands.map((c) => c.id), d.cands.filter((c) => d2.cands.some((x) => x.id === c.id)).map((c) => c.id));
  } finally { settings.game.firmKeyCands = 3; }
});

test('Einstellen: Rolle besetzt, übrige Bewerbungen bleiben sichtbar, Gehalt und Wirkung nach Schwerpunkt, Quartalsbudget', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  day(g, settings.game.quarterDays + 1);
  const d = g.firm.view(p).firm.depth;
  const tech = d.cands.filter((c) => c.role === 'technik');
  const c = tech[0];
  const raw = pf.cands.list.find((x) => x.id === c.id);
  const lvl0 = s.fund.consensus;
  const E0 = C.qE(s), rev = C.revenueOf(s).year;
  const used0 = g.firm.view(p).firm.play?.budget?.used ?? 0;
  g.firm.keyPerson(p, { op: 'hire', id: c.id });
  const k = pf.keys[0];
  assert.equal(k.trait, raw.trait);
  assert.equal(k.salEur, R.keyCandSal(raw, rev), 'Jahresgehalt nach Band, Stärke, Schwerpunkt und Forderung');
  assert.ok(Math.abs(k.sal - R.eurToLevel(k.salEur, E0)) < 1e-5, 'als Anteil am Gewinnniveau verbucht');
  assert.equal(k.loyB, R.keyLoyB(raw));
  assert.ok(Math.abs(k.applied - R.keyNet(R.keyLevel('technik', R.keyPow(raw), rev, E0), k.sal)) < 1e-4);
  assert.ok(s.fund.consensus < lvl0, 'Technik: Gehalt drückt das Gewinnniveau (Wirkung über Projektchancen)');
  assert.ok(Math.abs(R.keyBonus(pf) - R.keyStageBonus(R.keyPow(raw))) < 1e-9);
  const v = g.firm.view(p).firm;
  const after = v.depth.cands.filter((x) => x.role === 'technik');
  assert.equal(after.length, 3, 'die anderen Bewerbungen bleiben bis zum nächsten Firmenmonat');
  assert.ok(after.find((x) => x.id === c.id).hired);
  assert.ok(after.every((x) => !x.free), 'Stelle besetzt');
  assert.throws(() => g.firm.keyPerson(p, { op: 'hire', id: tech[1].id }), /schon besetzt/);
  assert.throws(() => g.firm.keyPerson(p, { op: 'hire', id: c.id }), /nicht mehr vor/);
  assert.ok(v.play?.budget, 'Quartalsbudget an');
  {
    assert.ok(v.play.budget.used - used0 >= c.fee - 1, 'Antrittsgeld zählt im Quartalsbudget');
    assert.ok(v.play.budget.items.some((x) => x.k === 'personal'));
    // Budget erschöpfen: nächste Einstellung nur mit Zustimmung und Aufschlag
    pf.budget.used = pf.budget.limit;
    const fin = v.depth.cands.find((x) => x.role === 'finanzen');
    assert.throws(() => g.firm.keyPerson(p, { op: 'hire', id: fin.id }), /^Error: Quartalsbudget reicht nicht/);
    assert.equal(pf.keys.length, 1);
    g.firm.keyPerson(p, { op: 'hire', id: fin.id, over: true });
    assert.equal(pf.keys.length, 2);
    assert.ok(pf.budget.over > 0 && pf.budget.fee > 0);
  }
  // nach dem Trennen ist die Stelle wieder frei: eine andere Bewerbung derselben Liste geht
  g.firm.keyPerson(p, { op: 'fire', id: k.id });
  pf.budget.used = 0;
  g.firm.keyPerson(p, { op: 'hire', id: tech[1].id });
  assert.equal(R.keyOf(pf, 'technik').name, tech[1].name);
  // nächster Firmenmonat: neue Liste
  const key0 = pf.cands.r;
  for (let i = 0; i < 40 && pf.cands.r === key0; i++) { day(g, 1); g.firm.view(p); }
  assert.notEqual(pf.cands.r, key0);
  assert.ok(pf.cands.list.every((x) => !x.hired));
});

test('Gespräch führen: kostenlos, eines je Firmenmonat, deckt die Wechselbereitschaft auf; Loyalität folgt ihr', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  day(g, settings.game.quarterDays + 1);
  const c = g.firm.view(p).firm.depth.cands.find((x) => x.role === 'vertrieb');
  const raw = pf.cands.list.find((x) => x.id === c.id);
  const eq0 = s.fund.bs.eq;
  g.firm.keyPerson(p, { op: 'talk', id: c.id });
  assert.equal(s.fund.bs.eq, eq0, 'Gespräch kostet nichts');
  const other = g.firm.view(p).firm.depth.cands.find((x) => x.role === 'finanzen');
  assert.throws(() => g.firm.keyPerson(p, { op: 'talk', id: other.id }), /je Firmenmonat/);
  const c2 = g.firm.view(p).firm.depth.cands.find((x) => x.id === c.id);
  assert.equal(c2.wb, raw.wb);
  assert.ok(c2.talked && c2.wbLabel);
  assert.throws(() => g.firm.keyPerson(p, { op: 'talk', id: c.id }), /schon ein Gespräch/);
  g.firm.keyPerson(p, { op: 'hire', id: c.id });
  const k = pf.keys[0];
  const base = 55 + (pf.staff?.mood >= 60 ? 5 : 0);
  assert.equal(k.loyal, Math.max(0, Math.min(100, base + R.keyLoyB(raw))));
  assert.throws(() => g.firm.keyPerson(p, { op: 'talk', id: g.firm.view(p).firm.depth.cands.find((x) => x.role === 'vertrieb' && x.id !== c.id).id }), /besetzt/);
});

test('Migration: alte Ein-Personen-Liste des laufenden Monats bleibt mit Namen und Lebenslauf erhalten', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  day(g, settings.game.quarterDays + 1);
  g.firm.view(p);
  const key = pf.cands.r;
  pf.cands = { r: key, list: [
    { id: `${key}-0`, role: 'technik', name: 'Ida Brembrink', past: 'aus der Forschung', str: 2, cv: { text: 'Ida Brembrink kommt aus der Forschung und hat Teams geführt. Solide Erfahrung am Vorstandstisch.', by: 'vorlage' } },
    { id: `${key}-1`, role: 'finanzen', name: 'Karl Ostdorf', past: 'aus einem Konzern', str: 3 },
  ] };
  const d = g.firm.view(p).firm.depth;
  assert.equal(pf.cands.v, 2);
  assert.equal(d.cands.length, 9);
  const ida = d.cands.find((c) => c.name === 'Ida Brembrink');
  assert.ok(ida && ida.id === `${key}-0` && ida.role === 'technik' && ida.str === 2 && ida.trait);
  assert.match(ida.cv.text, /Forschung/);
  assert.ok(d.cands.some((c) => c.name === 'Karl Ostdorf' && c.str === 3 && c.role === 'finanzen'));
  assert.equal(d.cands.filter((c) => c.role === 'technik').length, 3);
  g.firm.keyPerson(p, { op: 'hire', id: ida.id });
  assert.equal(pf.keys[0].name, 'Ida Brembrink');
  // ältere eingestellte Person ohne Schwerpunkt wirkt unverändert mit ihrer Stärke
  pf.keys[0].trait = undefined;
  assert.equal(R.keyBonus(pf), R.keyStageBonus(2));
});

test('Krisenerfahren: Sofortkosten einer Krise gedämpft', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  day(g, settings.game.quarterDays + 1);
  pf.keys.push({ id: 'k1', role: 'finanzen', name: 'Test Person', str: 2, trait: 'krise', sal: 0, applied: 0, fee: 0, loyal: 60 });
  C.openCrisis(g.firm, pf, 'rueckruf');
  const v = g.firm.view(p).firm.ctl.crisis;
  const opt = v.options.find((o) => o.id === 'sofort');
  const E = C.qE(s);
  assert.equal(opt.cost, Math.round(R.CRISES.rueckruf.options[0].cost * E * R.KEY_TRAITS.krise.crisis));
});

test('Rivalen wählen: nur passende Rolle, freie Stelle, im Budget; je nach Strategie stark, wirtschaftlich oder sparsam', () => {
  const mk = (id, role, str, trait, fee, salary) => ({ id, role, str, trait: { id: trait }, pow: str * R.KEY_TRAITS[trait].x, fee, salary, free: true, hired: false });
  const list = [mk('a', 'technik', 1, 'sparsam', 80, 4), mk('b', 'technik', 3, 'wachstum', 240, 13), mk('c', 'technik', 2, 'treu', 200, 8), mk('d', 'finanzen', 3, 'krise', 240, 12)];
  assert.equal(B.pickCand(list, 'technik', { mode: 'stark' }).id, 'b');
  assert.equal(B.pickCand(list, 'technik', { mode: 'sparsam' }).id, 'a');
  assert.ok(['a', 'b', 'c'].includes(B.pickCand(list, 'technik', { mode: 'wert' }).id));
  assert.equal(B.pickCand(list, 'technik', { mode: 'stark', free: 210 }).id, 'c', 'nur was ins Budget passt');
  assert.equal(B.pickCand(list, 'technik', { free: 10 }), null);
  assert.equal(B.pickCand(list.map((c) => ({ ...c, free: false })), 'technik'), null);
  assert.equal(B.pickCand(list, 'vertrieb'), null);
});
