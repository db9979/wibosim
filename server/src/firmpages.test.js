// Meine Firma: die zwölf Seiten hinter dem Cockpit (public/js/firmpages.js) mit echten Firmen aus der Engine gezeichnet.
// Jede alte Adresse landet auf einer Seite, auf der ihr Abschnitt auch steht; jede Aktion und jedes Formular ist erreichbar;
// was eine Frist hat, ist offen und steht unter „Jetzt zu tun“; Kopf mit Satz auf jeder Seite; keine kaputten Werte.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import '../test/tmpclean.js';
import { stubDom } from '../test/domstub.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0, firmAcc: 5, firmScStage: 4 });
settings.news.enabled = false;
stubDom();
const { firmPageHtml } = await import('../public/js/firm.js');
const { fold, dueGroup, group } = await import('../public/js/firmfold.js');
const { choiceHtml } = await import('../public/js/firmchoice.js');
const { ALIAS, SUBS, resolveArea, canonArea, visibleSubs } = await import('../public/js/firmareas.js');

const PATHS = Object.entries(SUBS).flatMap(([a, l]) => l.map(([k]) => `${a}/${k}`));
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const player = async (g, name) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = 3000; return p; };
const copy = (v) => JSON.parse(JSON.stringify(v));
const V = {};   // Ansichten: neu (ohne Bericht), startup, listed
before(async () => {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmpages-'))) });
  const p = await player(g, 'Chefseite'), other = await player(g, 'Anlegerseite');
  g.firm.found(p, { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' }, name: 'Moorfeld Werke', sector: 'tech' });
  const pf = g.firm.firmOf(p.id);
  V.neu = copy(g.firm.view(p));
  day(g, 2 * settings.game.quarterDays + 1);
  V.startup = copy(g.firm.view(p));
  settings.game.firmIpoMinRevenue = 0;
  const sh = g.firm.stockOf(pf);
  if (sh.fund.quarters.at(-1).eps <= 0) sh.fund.quarters.at(-1).eps = 0.01;
  if (sh.fund.cr.n >= 15) sh.fund.cr.n = 8;
  g.firm.applyIpo(p, { float: 0.3, payout: 0.25 });
  const x = g.ipo.pending.find((i) => i.firm === pf.id);
  g.ipo.subscribe(other, x.id, 50);
  x.fair = x.hi * 2; g.macro.sentiment = 1;
  day(g, x.closeDay - g.day);
  assert.equal(pf.status, 'listed');
  pf.lockUntil = g.day;
  day(g, g.stocks.get(pf.symbol).fund.nextEarningsDay - g.day + 1);
  V.listed = copy(g.firm.view(p));
  // Handlungsbedarf: Krise, Bankgespräch, Vertragsverlängerung
  const K = copy(V.listed), f = K.firm;
  f.ctl.crisis = { kind: 'x', id: 'k1', title: 'Datenleck', text: 'x', story: { text: 'Daten sind weg.' }, pub: true, due: f.info.day + 2, left: 2, options: [{ id: 'offen', label: 'Offen', short: 'teuer', cost: 1e6, exp: 1e6, worst: false }, { id: 'nichts', label: 'Abwarten', short: 'nichts', cost: 0, exp: 3e6, worst: true }] };
  f.risk.talk = { due: f.info.day + 3, left: 3, reasons: ['Verschuldung'], options: [{ id: 'plan', label: 'Sparplan', text: 'x', cost: 9e5 }, { id: 'nichts', label: 'Nicht antworten', text: 'x', cost: 0 }] };
  V.krise = K;
  // Mitgründer sieht, entscheidet aber nicht
  const M = copy(V.listed); M.firm.isFounder = false; V.mit = M;
  const Z = copy(V.startup); Z.firm.status = 'closed'; V.zu = Z;
  // ohne Steuerung und Zusatzpakete
  const O = copy(V.startup); for (const k of ['ctl', 'mkt', 'depth', 'plus', 'growth', 'legacy', 'net', 'anlass', 'risk', 'acc', 'daily', 'ar', 'p1', 'buy', 'fin']) O.firm[k] = null; V.schlank = O;
});
const pages = (v) => PATHS.filter((p) => { const [a, k] = p.split('/'); return visibleSubs(v.firm, a).some(([x]) => x === k) && (v.firm.ctl || !['geschaeft', 'personal'].includes(a)); });
const all = (v) => pages(v).map((p) => firmPageHtml(p, v.firm, v)).join('');

test('Höchstens 13 Seiten; jede zeichnet in jedem Firmenstand einen Kopf mit Satz und keine kaputten Werte', () => {
  assert.ok(PATHS.length + 1 <= 13, `${PATHS.length + 1} Seiten`);
  for (const [k, v] of Object.entries(V)) for (const p of pages(v)) {
    const h = firmPageHtml(p, v.firm, v);
    assert.equal((h.match(/id="firmLead"/g) ?? []).length, 1, `${k} ${p}: ein Kopf`);
    assert.match(h, /class="sx-h">[^<]*(<b>)?\S/, `${k} ${p}: Satz`);
    assert.ok(!/undefined|NaN|\[object/.test(h.replace(/<[^>]*>/g, ' ')), `${k} ${p}: ${/.{40}(undefined|NaN|\[object).{20}/s.exec(h.replace(/<[^>]*>/g, ' '))?.[0]}`);
    const head = h.slice(h.indexOf('class="sx-act"'), h.indexOf('</div>', h.indexOf('class="sx-act"')));
    assert.ok((head.match(/class="btn"/g) ?? []).length <= 1, `${k} ${p}: höchstens eine hervorgehobene Aktion im Kopf`);
  }
});

test('Doppelte Kennungen gibt es auf keiner Seite', () => {
  for (const [k, v] of Object.entries(V)) for (const p of pages(v)) {
    const ids = [...firmPageHtml(p, v.firm, v).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(ids.filter((x, i) => ids.indexOf(x) !== i), [], `${k} ${p}`);
  }
});

test('Jede alte Adresse mit Abschnitt findet ihn auf der Zielseite (notierte Firma, volle Ausstattung)', () => {
  const v = V.listed, miss = [];
  for (const k of [...Object.keys(ALIAS)]) {
    const r = resolveArea(k);
    if (!r.anchor) continue;
    if (!firmPageHtml(canonArea(k), v.firm, v).includes(`id="fsec-${r.anchor}"`)) miss.push(`${k} → ${canonArea(k)}#${r.anchor}`);
  }
  // Börsengang nur vor der Notierung
  assert.deepEqual(miss.filter((x) => !x.startsWith('boersengang')), []);
  assert.ok(firmPageHtml('vorstand/sitzung', V.startup.firm, V.startup).includes('id="fsec-boersengang"'));
  // Verweise der Seiten untereinander (data-area mit #abschnitt) zeigen auf vorhandene Abschnitte
  for (const p of pages(v)) for (const m of firmPageHtml(p, v.firm, v).matchAll(/data-act="firmGo" data-area="([^"]+)"/g)) {
    const r = resolveArea(m[1]);
    assert.ok(r, `${p}: ${m[1]}`);
    if (r.anchor) assert.ok(firmPageHtml(canonArea(m[1]), v.firm, v).includes(`id="${r.anchor.startsWith('@') ? r.anchor.slice(1) : `fsec-${r.anchor}`}"`), `${p}: ${m[1]}`);
  }
});

test('Jede Aktion und jedes Formular der früheren 23 Seiten ist erreichbar', () => {
  const start = all(V.startup), list = all(V.listed), kr = all(V.krise);
  const forms = (h, l) => assert.deepEqual(l.filter((x) => !h.includes(`id="${x}"`)), []);
  const acts = (h, l) => assert.deepEqual(l.filter((x) => !h.includes(`data-act="${x}"`)), []);
  forms(start, ['firmBoardForm', 'firmIpoForm', 'firmDescForm', 'firmInviteForm', 'firmProjForm', 'firmBrandForm', 'firmPressForm', 'firmStaffForm', 'firmSiteForm', 'firmPoachForm', 'firmHedgeForm', 'fgrFocusForm']);
  forms(list, ['firmBoardForm', 'firmDescForm', 'firmAgmForm', 'firmAdhocForm', 'firmProjForm', 'firmBrandForm', 'firmIdayForm', 'firmPressForm', 'firmStaffForm', 'firmSiteForm', 'firmHedgeForm', 'firmBondForm', 'fgrFocusForm']);
  acts(list, ['fgoSet', 'firmDescEdit', 'firmDescCancel', 'fplUmbau', 'firmProdCare', 'firmProdRename', 'firmScAutoSet', 'firmScSales', 'firmPressDraft', 'firmScSup', 'firmScLog', 'firmPriceWar', 'fhrPlan', 'fhrTrain', 'firmBridgeQ', 'fplEnter']);
  assert.match(kr, /data-act="firmCrisisOpt"|data-act="firmCrisis/);
  assert.match(kr, /data-act="firmBank/);
});

test('Handlungsbedarf: offen, mit Abzeichen, unter „Jetzt zu tun“ und nicht noch einmal in der Gruppe', () => {
  const h = firmPageHtml('finanzen/kasse', V.krise.firm, V.krise);
  const due = h.slice(h.indexOf('id="firmDue"'), h.indexOf('</section>', h.indexOf('id="firmDue"')));
  assert.match(due, /Jetzt zu tun/);
  assert.match(due, /data-in="finanzierung"[^>]*id="fsec-bank"[^>]* open>/);
  assert.match(due, /noch 3 Tage/);
  assert.equal((h.match(/id="fsec-bank"/g) ?? []).length, 1);
  const l = firmPageHtml('geschaeft/lage', V.krise.firm, V.krise);
  assert.ok(l.indexOf('id="firmCrisis') < l.indexOf('class="sx-g"') || !l.includes('id="fsec-krisen"'), 'Krise offen, nicht in einer Klappe');
  // Bausteine: leerer Inhalt ergibt keine Klappe, Überschrift wandert in die Zeile, der Merker wechselt mit dem Bedarf
  assert.equal(fold('x', '  '), null);
  const a = fold('x', '<div class="card" id="c"><h2 class="card-h">Titel</h2><div class="body">B</div></div>', { st: '3 von 4' });
  assert.match(a.html, /<summary>.*Titel<\/h2>.*3 von 4.*<\/summary><div class="sx-b"><div class="card" id="c"><div class="body">B/);
  assert.ok(!/ open/.test(a.html) && /data-k="ff-x"/.test(a.html));
  assert.match(fold('x', 'B', { title: 'T', alert: 'heute' }).html, /data-k="ff-x!" open>/);
  assert.equal(group('G', [null, fold('x', 'B', { title: 'T', alert: 'heute' })]), '');
  assert.match(dueGroup([a, null]), /id="firmDue" hidden/);
  // nur eine offen: die weiteren (und alle, wenn darüber eine Entscheidung offen steht) zeigen Abzeichen und Frist
  const two = ['p', 'q'].map((k) => fold(k, 'B', { title: k, alert: 'heute' }));
  assert.equal((dueGroup(two).match(/ open>/g) ?? []).length, 1);
  assert.equal((dueGroup(two, { shut: true }).match(/ open>/g) ?? []).length, 0);
  assert.equal((dueGroup(two, { shut: true }).match(/sx-due/g) ?? []).length, 2);
});

test('Entscheidung am Handy: Empfehlung zuerst, die übrigen hinter einer Zeile; ohne Empfehlung bleibt alles offen', () => {
  const o = (id) => ({ id, label: id, text: 'x' });
  const c = { key: 'k', act: 'a', opts: [o('eins'), o('zwei'), o('drei')], rec: 'zwei' };
  assert.match(choiceHtml(c), /class="tm-fold fo-all" data-k="fa-k"><summary>Mit 2 anderen vergleichen/);
  assert.ok(!choiceHtml({ ...c, rec: null }).includes('fo-all'));
});
