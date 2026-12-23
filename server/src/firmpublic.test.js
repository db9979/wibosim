// Öffentliche Ansicht einer Firma: Satz und Diagramm, Kopf nach der Bildregel, Klappen mit Stand, nichts Vertrauliches
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// kleinster Ersatz für den Browser: genug zum Laden der Module
const noop = () => {};
const el = () => ({ style: {}, dataset: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, setAttribute: noop, append: noop, prepend: noop, insertAdjacentHTML: noop, appendChild: noop, addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], firstChild: {} });
globalThis.window ??= Object.assign(globalThis, { addEventListener: noop, removeEventListener: noop });
globalThis.location ??= { protocol: 'http:', host: 'test', hash: '', search: '', pathname: '/' };
globalThis.matchMedia ??= () => ({ matches: false, addEventListener: noop });
globalThis.document ??= { ...el(), documentElement: el(), body: el(), head: el(), createElement: el, createElementNS: el, getElementById: () => null, visibilityState: 'visible', dispatchEvent: noop };
globalThis.history ??= { state: null, pushState: noop, replaceState: noop };
globalThis.MutationObserver ??= class { observe() {} disconnect() {} };
globalThis.HTMLElement ??= class {};
globalThis.customElements ??= { define: noop, get: () => undefined };
const { geld, inT, bold1, KPI, folder, foldsHtml, flowLead, epsSentence, epsColumns, beats, pubHeroHtml } = await import('../public/js/firmpublic.js');
const { firmPubFolds, firmPubHero, firmPubHtml, firmPubLead } = await import('../public/js/firmpub.js');

const txt = (h) => h.replace(/<[^>]+>/g, ' ').replace(/[\u00a0\s]+/g, ' ');
const Q = [{ label: 'Q3/2', eps: 0.9, est: 0.93, surprise: -0.032 }, { label: 'Q4/2', eps: 1.01, est: 1, surprise: 0.01 }, { label: 'Q1/3', eps: 0.76, est: 0.74, surprise: 0.027 }];

test('Beträge, Tage und Hervorhebung', () => {
  assert.equal(txt(geld(39.2e9)), '39,2 Mrd. €');
  assert.equal(txt(geld(374e6)), '374 Mio. €');
  assert.equal(txt(geld(-2.9e6)), '−2,9 Mio. €');
  assert.equal(geld(null), '–');
  assert.deepEqual([inT(0), inT(1), inT(5), inT(undefined)], ['heute', 'morgen', 'in 5 Tagen', '–']);
  assert.match(bold1('0,76 € Gewinn je Aktie'), /^<b>0,76 €<\/b> Gewinn/);
  assert.match(bold1('3 % <x>'), /&lt;x&gt;/);
});

test('Satz und Säulen zum Gewinn je Aktie: auch ohne Bericht und mit verfehlter Erwartung', () => {
  assert.equal(txt(epsSentence(Q)), '0,76 € Gewinn je Aktie in Q1/3, 2,7 % mehr als erwartet.');
  assert.match(epsSentence([]), /noch keine Quartalszahlen/);
  assert.match(epsSentence([{ label: 'Q1', eps: -0.2 }]), /Verlust je Aktie in Q1\.$/);
  assert.deepEqual(beats(Q), [2, 3]);
  const h = epsColumns(Q, 0.8);
  assert.equal(h.match(/class="miss"/g).length, 1);
  assert.match(h, /class="soon"/);
  assert.match(h, /rot: unter der Erwartung/);
  assert.equal(epsColumns([], 1), '', 'ohne Bericht kein leeres Diagramm');
});

test('Umsatz und Ergebnis: Satz mit Zahl; ein einzelnes Quartal ohne Diagramm, ohne Quartal der nächste Termin', () => {
  const q = [{ label: 'Q1', revenue: 40, profit: 2e6 }, { label: 'Q2', revenue: 44, profit: 2.9e6 }];
  assert.match(txt(flowLead(q)), /2,9 Mio\. € Gewinn in Q2/);
  assert.match(flowLead(q), /sx-pic/);
  assert.ok(!/sx-pic/.test(flowLead(q.slice(0, 1))));
  assert.match(txt(flowLead([], { none: 'in 3 Tagen' })), /ersten Quartalszahlen kommen in 3 Tagen/);
  assert.ok(!/kein Bericht/.test(KPI.profit(q.slice(0, 1), { none: 'noch kein Bericht' })));
});

test('Kopf: ruhige Fläche statt Zeichnung, Kennzahlen, Texte maskiert', () => {
  const h = pubHeroHtml({ symbol: 'NVLT', name: 'A <b>', sectorName: 'Technologie', hq: 'Glanzburg', employees: 1200, listed: true, badges: [['NVLT'], null], kpis: [KPI.mcap(5e9, ''), KPI.rating('A', 'stabil')] }, { h: 'h1' });
  assert.match(h, /<h1[^>]*>A &lt;b&gt;/);
  assert.match(h, /fcalm/);
  assert.ok(!/data-ill=|class="hq-svg/.test(h), 'keine Zeichnung');
  assert.match(txt(h), /Technologie · Glanzburg · 1\.200 Mitarbeitende/);
  assert.equal(h.match(/ck-kpi"/g).length, 2);
});

test('Klappen: Kennung je Fläche, leere fallen weg, Fälliges steht oben', () => {
  const F = folder('cf');
  assert.ok(!F('leer', 'Leer', ''), 'ohne Inhalt keine Klappe');
  const h = foldsHtml([['Firma', [F('a', 'Alpha', '<p>x</p>', { st: 'Stand' }), F('b', 'Beta', '<p>y</p>', { alert: 'Deine Stimme fehlt' }), null]]]);
  assert.match(h, /id="cf-a"/);
  assert.ok(h.indexOf('Beta') < h.indexOf('Alpha') && h.indexOf('Jetzt zu tun') < h.indexOf('Beta'));
});

const firm = (o = {}) => ({ name: 'Testwerk AG', founder: 'Gründerin', status: 'startup', groupPct: null, holders: [{ name: 'Gründerin', role: 'Gründer', pct: null }], head: { sector: 'industry', sectorName: 'Industrie', hq: 'Kutterbrück', quarters: [{ label: 'Q1', revenue: 3.1 }, { label: 'Q2', revenue: 3.4 }], equity: 5e6, reports: 2, nextReportIn: 4 }, ...o });
test('nicht notierte Spielerfirma: nur Umsatz, kein Gewinn und kein Kurs', () => {
  const f = firm(), t = txt(firmPubHero(f, 'TSTW') + firmPubLead(f));
  assert.match(t, /3,4 Mio\. € Umsatz in Q2, 9,7 % mehr als im Quartal davor/);
  assert.match(t, /Noch nicht an der Börse/);
  assert.ok(!/Gewinn|Kurs |Börsenwert/.test(t));
  assert.ok(!/NaN|undefined|null/.test(firmPubHtml(f, 'TSTW')));
});
test('fremde Ansicht zeigt nichts, was der Server nur dem Gründer liefert', () => {
  const f = firm({ balance: { cash: 987654321 }, plan: { note: 'GEHEIM' }, internal: 'GEHEIM' });
  const all = firmPubHtml(f, 'TSTW');
  assert.ok(!/GEHEIM|987654|987,7/.test(all));
  const l = firmPubFolds(f, 'TSTW', folder('x'), { ort: false });
  assert.ok(!l.biz.flat().filter(Boolean).some((x) => x.key === 'x-ort'));
});

test('Porträt: fünf Reiter, Druck zeigt alle, Nachladen erhält Klappe und Fokus', () => {
  const js = readFileSync(new URL('../public/js/portrait.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  for (const t of ['Überblick', 'Zahlen', 'Aktie', 'Firma', 'Nachrichten']) assert.ok(js.includes(`'${t}']`), t);
  assert.match(js, /beforeprint', \(\) => \{ if \(cur\?\.data\) \{ openAll\(true\)/);
  assert.match(js, /swapFold\(fazitFold\(d\)\)/);
  assert.match(css, /\.prt-page \.prt-panel \{ display: block !important; \}/);
  assert.ok(!/illHtml|logoBig/.test(js), 'keine gezeichneten Bilder im Porträt');
});
