// Paket 2 „Sechs Bereiche“ (public/js/firmareas.js): höchstens sechs Bereiche, Unterreiter je Bereich begrenzt, alle alten
// Adressen (Posteingang, Kalender, Kacheln, Hilfe, Server-Meldungen) führen auf einen gültigen Bereich, Abschnitte
// zusammengelegter Reiter sind anspringbar, Sichtbarkeit nach Firmenstand, jede verschobene Karte steht genau einmal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AREAS, SUBS, ALIAS, resolveArea, canonArea, areaPath, visibleAreas, visibleSubs } from '../public/js/firmareas.js';
import { navTarget } from '../public/js/pwacore.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const valid = (c) => c === 'uebersicht' || (c && SUBS[c.split('/')[0]]?.some(([k]) => k === c.split('/')[1]));

test('Aufteilung: sechs Bereiche, Geschäft höchstens 5, Finanzen höchstens 4 Unterreiter, Schlüssel eindeutig', () => {
  assert.deepEqual(AREAS.map(([k]) => k), ['uebersicht', 'vorstand', 'geschaeft', 'personal', 'finanzen', 'berichte']);
  assert.deepEqual(AREAS.map(([, l]) => l), ['Cockpit', 'Vorstand & Aufsicht', 'Geschäft', 'Personal', 'Finanzen', 'Wachstum & Berichte']);
  assert.ok(SUBS.geschaeft.length <= 5);
  assert.ok(SUBS.finanzen.length <= 4);
  for (const [a, l] of Object.entries(SUBS)) {
    assert.ok(AREAS.some(([k]) => k === a), a);
    assert.equal(new Set(l.map(([k]) => k)).size, l.length, `${a}: doppelte Unterreiter`);
    assert.ok(l.length <= 5, `${a}: höchstens fünf Unterreiter`);
  }
});

test('Alte Adressen: jeder Alias und jeder frühere Bereich/Reiter führt auf einen gültigen Unterreiter', () => {
  for (const [k, v] of Object.entries(ALIAS)) assert.ok(valid(canonArea(k)), `${k} → ${v}`);
  const old = {
    uebersicht: 'uebersicht', vorstand: 'vorstand/sitzung', kapitalmarkt: 'vorstand/kapitalmarkt', team: 'personal/belegschaft', geld: 'finanzen/kasse',
    strategie: 'berichte/wachstum', chronik: 'berichte/chronik', berichte: 'berichte/quartale',
    'geschaeft/projekte': 'geschaeft/produkte', 'geschaeft/produkte': 'geschaeft/produkte', 'geschaeft/einkauf': 'geschaeft/einkauf', 'geschaeft/logistik': 'geschaeft/einkauf',
    'geschaeft/vertrieb': 'geschaeft/kunden', 'geschaeft/lage': 'geschaeft/lage', 'geschaeft/partner': 'geschaeft/partner', 'geschaeft/marke': 'geschaeft/kunden',
    'geschaeft/patente': 'geschaeft/partner', 'geschaeft/kunden': 'geschaeft/kunden',
    'strategie/verantwortung': 'vorstand/verantwortung', 'strategie/tarif': 'personal/tarif', 'strategie/ausland': 'berichte/ausland',
    'strategie/toechter': 'berichte/ausland', 'strategie/wachstum': 'berichte/wachstum',
    einkauf: 'geschaeft/einkauf', logistik: 'geschaeft/einkauf', vertrieb: 'geschaeft/kunden', personal: 'personal/belegschaft', zukaeufe: 'finanzen/finanzierung', hv: 'vorstand/hv',
  };
  for (const [k, v] of Object.entries(old)) assert.equal(canonArea(k), v, k);
  // Abschnitte in zusammengelegten Reitern
  assert.equal(resolveArea('geschaeft/marke').anchor, 'marke');
  assert.equal(resolveArea('logistik').anchor, 'logistik');
  assert.equal(resolveArea('patente').anchor, 'patente');
  assert.equal(resolveArea('projekte').anchor, 'projekte');
  assert.equal(resolveArea('toechter').anchor, 'toechter');
  assert.equal(resolveArea('geld').sub, null, 'bloßer Bereich: Einstieg entscheidet der Aufrufer');
  // Adresszeile, unbekannte Schlüssel, Präfix #gruender/
  assert.equal(areaPath('geld'), 'finanzen/kasse');
  assert.equal(areaPath(''), '');
  assert.equal(resolveArea('gibtsnicht'), null);
  assert.equal(canonArea('#gruender/strategie/tarif'), 'personal/tarif');
  assert.equal(canonArea('strategie/unbekannt'), 'berichte/wachstum');
});

test('Adressen aus dem Server (Jetzt entscheiden, Meldungen, Kalender, Coach) und aus dem Client lösen sich alle auf', () => {
  const found = new Map();
  const add = (v, where) => { if (!found.has(v)) found.set(v, where); };
  // Server: area: '…', target: {…, area: '…'}, areaOf(), todo add(…, '…'), tellArea/tellOne
  for (const f of fs.readdirSync(path.join(ROOT, 'src')).filter((x) => x.endsWith('.js') && !x.endsWith('.test.js'))) {
    const s = read('src', f);
    if (!/view: 'gruender'|firminfo|areaOf|todo\(F, pf, add\)|add\(`|marks\.push|out\.push\(\{ k:/.test(s)) continue;
    for (const m of s.matchAll(/\barea: '([a-z/]+)'/g)) if (/^firm|^firminfo/.test(f)) add(m[1], f);
    for (const m of s.matchAll(/return '([a-z]+(?:\/[a-z]+)?)';/g)) if (f === 'firminfo.js') add(m[1], f);
  }
  // todo-Einträge in firminfo.js: letzter String-Parameter von add(…)
  for (const m of read('src', 'firminfo.js').matchAll(/, '((?:uebersicht|vorstand|geschaeft|personal|finanzen|berichte|kapitalmarkt|team|geld|strategie|chronik)(?:\/[a-z]+)?)'(?:, false)?\);/g)) add(m[1], 'firminfo.js todo');
  // Client: data-area / data-tab der Firmenseite, Kalender, Kacheln
  for (const f of fs.readdirSync(path.join(ROOT, 'public', 'js')).filter((x) => /^firm.*\.js$/.test(x))) {
    const s = read('public', 'js', f);
    for (const m of s.matchAll(/data-(?:area|tab)="([a-z/]+)"/g)) if (m[1] !== 'firmen') add(m[1], f);
    for (const m of s.matchAll(/(?:area|tab): '([a-z]+\/[a-z]+)'/g)) add(m[1], f);
  }
  const cal = /const CAL_AREA = (\{[^}]+\})/.exec(read('public', 'js', 'firmcockpit.js'))[1];
  for (const m of cal.matchAll(/'([a-z/]+)'/g)) add(m[1], 'CAL_AREA');
  assert.ok(found.size >= 25, `genug Adressen gefunden (${found.size})`);
  const bad = [...found].filter(([v]) => !valid(canonArea(v)));
  assert.deepEqual(bad, [], `nicht auflösbar: ${bad.map(([v, w]) => `${v} (${w})`).join(', ')}`);
});

test('Sichtbarkeit: ohne Steuerung vier Bereiche, Hauptversammlung/Kapitalmarkt nur notiert, Bilanz nur mit Hauptbuch', () => {
  assert.deepEqual(visibleAreas({}).map(([k]) => k), ['uebersicht', 'vorstand', 'finanzen', 'berichte']);
  assert.equal(visibleAreas({ ctl: {} }).length, 6);
  const sub = (f, a) => visibleSubs(f, a).map(([k]) => k);
  assert.deepEqual(sub({ status: 'startup', ctl: {} }, 'vorstand'), ['sitzung', 'aufsicht']);
  assert.deepEqual(sub({ status: 'listed', ctl: {}, plus: {} }, 'vorstand'), ['sitzung', 'aufsicht', 'verantwortung', 'hv', 'kapitalmarkt']);
  assert.deepEqual(sub({}, 'finanzen'), ['kasse', 'ergebnis', 'finanzierung']);
  assert.deepEqual(sub({ acc: {} }, 'finanzen'), ['kasse', 'ergebnis', 'bilanz', 'finanzierung']);
  assert.deepEqual(sub({}, 'berichte'), ['quartale', 'verlauf']);
  assert.deepEqual(sub({ ctl: {} }, 'personal'), ['belegschaft', 'fuehrung']);
  // der Einstieg jedes Bereichs ist immer sichtbar
  for (const a of Object.keys(SUBS)) assert.equal(visibleSubs({}, a)[0]?.[0], SUBS[a][0][0], a);
});

test('Deep-Links: Adresse #gruender/<bereich>/<unter> auch mit langen und alten Schlüsseln', () => {
  assert.deepEqual(navTarget('/#gruender/vorstand/verantwortung', 'https://w.example'), { view: 'gruender', area: 'vorstand/verantwortung' });
  assert.deepEqual(navTarget('/#gruender/finanzen/finanzierung', 'https://w.example'), { view: 'gruender', area: 'finanzen/finanzierung' });
  assert.deepEqual(navTarget('/#gruender/geld', 'https://w.example'), { view: 'gruender', area: 'geld' });
  assert.deepEqual(navTarget('/#gruender/strategie/tarif', 'https://w.example'), { view: 'gruender', area: 'strategie/tarif' });
  assert.match(read('public', 'app.js'), /areaPath\(opt\.area\)/, 'Adresszeile zeigt den neuen Pfad');
});

test('Jede verschobene Karte steht genau einmal (keine Karte verloren, keine doppelt)', () => {
  const firm = read('public', 'js', 'firm.js'), ctl = read('public', 'js', 'firmctl.js'), info = read('public', 'js', 'firminfo.js');
  const area = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
  const views = [
    area(firm, 'function cockpitHtml(', '// ================================================================ Vorstand'),
    area(firm, 'function vorstandHtml(', '// ================================================================ Kapitalmarkt'),
    area(firm, 'function kapitalmarktHtml(', '// ================================================================ Finanzen'),
    area(firm, 'function finanzenHtml(', 'function berichteHtml('),
    area(firm, 'function berichteHtml(', '// ================================================================ Darstellung'),
    area(ctl, 'export function tabHtml(', 'export function finCtlHtml('),
    area(ctl, 'export function finCtlHtml(', '/** Aufsichtsrat'),
  ].join('\n');
  const calls = (name) => (views.match(new RegExp(`\\b${name}\\(`, 'g')) ?? []).length;
  for (const n of ['boardHtml', 'ipoHtml', 'budgetHtml', 'lobbyHtml', 'offerHtml', 'profileHtml', 'dangerHtml', 'supervisoryHtml', 'agmHtml', 'actCardHtml', 'callCardHtml', 'dealHtml', 'adhocHtml', 'credCardHtml', 'publicGovHtml', 'marketGlanceHtml',
    'gradeHtml', 'coachHtml', 'monthlyHtml', 'milesCardHtml', 'historyHtml', 'quartersHtml', 'reportsHtml', 'growthTabHtml', 'legacyAreaHtml',
    'dailyHtml', 'guvHtml', 'driversHtml', 'bilanzHtml', 'kapitalflussHtml', 'liqHtml', 'cashHtml', 'cashQuarterHtml', 'kapitalCardHtml', 'inboundHtml', 'financeHtml', 'bankHtml', 'buyTabHtml',
    'staffHtml', 'sitesHtml', 'rolesCardHtml', 'keysCardHtml', 'payCardHtml', 'candsCardHtml', 'projectsHtml', 'longProjHtml', 'productsTabHtml', 'clientsTabHtml', 'vertriebTabHtml', 'brandHtml', 'shareMiniHtml', 'idayHtml', 'pressHtml',
    'einkaufTabHtml', 'logistikTabHtml', 'anlassHtml', 'crisisHtml', 'tendersHtml', 'energyHtml', 'partnerHtml', 'b2bCardHtml', 'netPartnerHtml', 'competitionHtml', 'patentsTabHtml',
    'heroHtml', 'decideHtml', 'flowHtml', 'recentHtml', 'nextHtml', 'loopHtml', 'stepsHtml', 'tilesHtml']) {
    assert.equal(calls(n), 1, `${n}: ${calls(n)}× in den Bereichen`);
  }
  assert.ok(!/\broadHtml\(/.test(firm), 'Weg zur Börse nur noch als Karte „Börsengang“ (Vorstand)');
  // plusTabHtml: Verantwortung (Vorstand), Tarif (Personal), Ausland und Töchter (Wachstum & Berichte)
  for (const k of ['verantwortung', 'tarif', 'ausland', 'toechter']) assert.match(firm + ctl, new RegExp(`plusTabHtml\\(f, '${k}'\\)`), k);
  // „Kasse im Quartal“ nur unter Finanzen; die Berichte verweisen darauf
  const rep = area(info, 'export function reportsHtml(', 'export function cashQuarterHtml(');
  assert.ok(!/cashFlowHtml\(/.test(rep) && /finanzen\/kasse/.test(rep));
});
