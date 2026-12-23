// Bilder auf den Seiten der eigenen Firma (public/js/firmscene.js, karte.js, art/pplui.js): eigenes Foto vor gemeinsamem,
// kleine und große Fassung, ruhige Fläche in Firmenfarbe statt Zeichnung, Logo als eigene Ebene, Initialen statt gezeichneter
// Köpfe; bei ausgeschaltetem Bildmodell keine leeren Bildflächen und das Gebäude als Zeichnung.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// die Module laufen sonst nur im Browser: gerade so viel davon, dass sie sich laden lassen
const noop = () => {};
const el = () => ({ style: {}, dataset: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, setAttribute: noop, append: noop, appendChild: noop, addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], firstChild: {} });
globalThis.window ??= Object.assign(globalThis, { addEventListener: noop, removeEventListener: noop });
globalThis.location ??= { protocol: 'http:', host: 'test', hash: '', search: '', pathname: '/' };
globalThis.matchMedia ??= () => ({ matches: false, addEventListener: noop });
globalThis.document ??= { ...el(), documentElement: el(), body: el(), head: el(), createElement: el, createElementNS: el, getElementById: () => null, visibilityState: 'visible', dispatchEvent: noop };
globalThis.history ??= { state: null, pushState: noop, replaceState: noop };
globalThis.MutationObserver ??= class { observe() {} disconnect() {} };
globalThis.HTMLElement ??= class {};
globalThis.customElements ??= { define: noop, get: () => undefined };
const { sceneHtml, areaSceneHtml, productPicHtml, calmHtml, ready, calmColors, photosOn, AREA_SCENE } = await import('../public/js/firmscene.js');
const { photoSrc } = await import('../public/js/art/ill.js');
const { hqFigHtml } = await import('../public/js/karte.js');
const { pplPic, orgChartHtml } = await import('../public/js/art/pplui.js');
const { avatar, setAvatarLooks } = await import('../public/js/avatar.js');
const { SUBS } = await import('../public/js/firmareas.js');

const A = `${'a'.repeat(64)}.jpg`, B = `${'b'.repeat(64)}.jpg`, C = `${'c'.repeat(64)}.jpg`;
const firm = (symbol) => ({ symbol, name: 'Kornfeld Werke AG', sector: 'industry', status: 'startup', mark: null, employees: 40, growth: { shown: 1 }, depth: { keys: [{ name: 'Mira Stenberg', role: 'technik' }], products: [{ id: 'p1', name: 'Kornroboter <b>' }, { id: 'p2', name: 'Korngetriebe' }] } });
/** Antwort von GET /api/firmimg setzen und laden lassen */
async function answer(f, body) {
  globalThis.fetch = async () => ({ ok: true, json: async () => body });
  ready(f);
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
}

test('Kopfbild: eigenes Foto vor dem gemeinsamen, zwei Größen, Logo als Ebene; ohne Foto ruhige Fläche', async () => {
  const f = firm('KORA');
  await answer(f, { on: true, model: true, hq: true, map: { 'firmserie|KORA|2|halle': A, 'firmszene|industry|2|halle|0': B, 'firmszene|industry|2|vorstand|0': B }, w: { [A]: 1600 },
    scenes: { halle: ['firmserie|KORA|2|halle', 'firmszene|industry|2|halle|0'], vorstand: ['firmserie|KORA|2|vorstand', 'firmszene|industry|2|vorstand|0'], belegschaft: ['firmserie|KORA|2|belegschaft'] }, products: {} });
  const h = sceneHtml(f, 'halle');
  assert.ok(h.includes(`srcset="/img/gen/${A}?g=klein 800w, /img/gen/${A} 1600w" sizes="100vw"`) && !h.includes(B), h);
  assert.match(h, /<figcaption><svg class="tlogo/, 'Logo über dem Bild');
  assert.match(h, /<small>KI-Bild<\/small>/);
  const v = sceneHtml(f, 'vorstand');
  assert.ok(v.includes(`src="/img/gen/${B}"`) && !v.includes('srcset'), 'altes gemeinsames Foto ohne kleine Fassung');
  assert.match(v, /Symbolbild, KI-Bild/);
  assert.match(v, /fsc-faces[\s\S]*>MS<\/text>/, 'Initialen der Schlüsselperson');
  const t = areaSceneHtml(f, 'personal/belegschaft');
  assert.match(t, /fsc-calm/);
  assert.match(t, /--fa:hsl\(\d+ \d+% 37%\);--fb:hsl\(/);
  assert.ok(!t.includes('<img') && !t.includes('KI-Bild') && !t.includes('<button'));
  assert.equal(areaSceneHtml(f, 'finanzen/kasse'), '');
  for (const p of Object.keys(AREA_SCENE)) { const [a, s] = p.split('/'); assert.ok(SUBS[a].some(([k]) => k === s), `${p}: Unterreiter vorhanden`); }
});

test('Produktbild: eigenes Foto je Produkt, sonst Fläche mit Logo; Name nur als Text', async () => {
  const f = firm('KORB');
  await answer(f, { on: true, model: true, hq: true, map: { x1: C, old: B }, w: { [C]: 1600 }, scenes: { produkt: ['firmszene|industry|2|produkt|0'] }, products: { p1: { refs: ['x0', 'x1'], label: 'Industrieroboter' }, p2: { refs: ['x2'], label: 'Getriebe' } } });
  const [p1, p2] = f.depth.products.map((x) => productPicHtml(f, x));
  assert.ok(p1.includes(`/img/gen/${C}?g=klein 800w`) && p1.includes('Kornroboter &lt;b&gt;') && !p1.includes('Kornroboter <b>'));
  assert.ok(!p2.includes('<img') && /fcalm[\s\S]*<svg class="tlogo/.test(p2));
  assert.equal(areaSceneHtml(f, 'geschaeft/produkte'), '', 'kein gemeinsames Kopfbild neben eigenen Produktbildern');
});

test('Firmensitz und ausgeschaltetes Bildmodell', async () => {
  const f = firm('KORC'), o = { sym: 'KORC', name: f.name, sector: 'industry', mark: null, player: true, tier: 1, status: 'startup' };
  await answer(f, { on: true, model: true, hq: true, map: {}, w: {}, scenes: {}, products: {} });
  assert.ok(photosOn() && photosOn('hq'));
  const calm = hqFigHtml(o);
  assert.match(calm, /fcalm/);
  assert.ok(!/data-ill=|class="hq-svg/.test(calm), 'keine Zeichnung');
  const pub = { ...o, sym: 'NPCX', player: false, pub: true };
  assert.ok(/fcalm/.test(hqFigHtml(pub)) && !/data-ill=|class="hq-svg/.test(hqFigHtml(pub)), 'öffentliche Ansicht: ruhige Fläche');
  // Bildmodell aus: Gebäude gezeichnet, keine leeren Bildflächen
  const g = firm('KORD');
  await answer(g, { on: false, model: false, hq: false, map: {}, w: {}, scenes: {}, products: {} });
  assert.ok(!photosOn() && !photosOn('hq'));
  assert.equal(sceneHtml(g, 'halle'), '');
  assert.equal(productPicHtml(g, g.depth.products[0]), '');
  const draw = hqFigHtml({ ...o, sym: 'KORD' });
  assert.ok(!/fcalm/.test(draw) && /svg|data-ill/.test(draw));
  assert.ok(/fcalm/.test(hqFigHtml({ ...pub, sym: 'NPCY' })), 'öffentlich auch ohne Bildmodell keine Zeichnung');
});

test('Personen auf Firmenseiten: Initialen statt gezeichneter Köpfe; andere Seiten unverändert', () => {
  const p = pplPic('Mira Stenberg', { size: 40, role: 'technik', plain: true });
  assert.match(p, />MS<\/text>/);
  assert.match(p, /data-pid=/, 'ein späteres Foto legt sich darüber');
  assert.ok(!/>MS<\/text>/.test(pplPic('Mira Stenberg', { size: 40, role: 'technik' })));
  setAvatarLooks({ Testspielerin: 'x' });
  assert.match(avatar('Testspielerin', { size: 40, noLook: true }), />T<\/text>/);
  const org = orgChartHtml({ founder: 'Testspielerin', status: 'listed', depth: { keys: [{ name: 'Mira Stenberg', role: 'technik', loyal: 50 }] }, mkt: { board: [] } });
  assert.match(org, />MS<\/text>/); assert.match(org, />T<\/text>/);
  assert.ok(!/av-look/.test(org));
  setAvatarLooks({});
});

test('Bausteine: Größenangaben und Firmenfarbe', () => {
  assert.equal(photoSrc(A, 1024, '100vw'), `src="/img/gen/${A}?g=klein" srcset="/img/gen/${A}?g=klein 800w, /img/gen/${A} 1024w" sizes="100vw"`);
  assert.equal(photoSrc(A, 900, '100vw'), `src="/img/gen/${A}"`, 'ohne kleine Fassung nur das Foto');
  assert.equal(photoSrc(A, null, '100vw'), `src="/img/gen/${A}"`);
  assert.match(calmHtml({ symbol: 'KORA', name: 'Korn', sector: 'industry', mark: null }, { logo: 40 }), /--fb:hsl\([^)]+\)" aria-hidden="true"><svg/);
  // jede Firmenfarbe: Text links unten mit AA-Kontrast (weiß auf dem dunklen Ende), auch bei Gelb
  const lum = (css) => { const [h, sa, l] = css.match(/\d+/g).map(Number), a = (sa / 100) * Math.min(l / 100, 1 - l / 100); const ch = (n) => { const k = (n + h / 30) % 12, c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * ch(0) + 0.7152 * ch(8) + 0.0722 * ch(4); };
  for (const c of ['#f5c518', '#ffffff', '#000000', '#5a4f45', '#1d4ed8', '#22c55e', null]) assert.ok(1.05 / (lum(calmColors(c)[1]) + 0.05) >= 4.5, String(c));
  assert.notEqual(calmColors('#5a4f45')[1], calmColors('#1d4ed8')[1]);
});
