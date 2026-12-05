// Regression: Ansichten (Depot u. a.) wurden alle paar Sekunden komplett neu gezeichnet, weil Logos, Bilder und
// Verläufe bei jedem Zeichnen neue SVG-Kennungen bekamen. Geprüft ohne Browser: stabile Ausgabe, Vergleich in
// patch() ohne laufende Kennungen und der Abgleich morph(), der nur Geändertes anfasst.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { uid, idFree, morph } from '../public/js/util.js';
import { logo } from '../public/js/logos.js';
import { art, emptyArt } from '../public/js/art.js';

test('uid: eindeutig, aber für den Vergleich gleich', () => {
  const a = uid('dpg'), b = uid('dpg');
  assert.notEqual(a, b);
  assert.match(a, /^dpg_g[0-9a-z]+_$/);
  assert.equal(idFree(`<x id="${a}" fill="url(#${a})">`), idFree(`<x id="${b}" fill="url(#${b})">`));
  assert.equal(idFree('<b>Text ohne Kennung_g</b>'), '<b>Text ohne Kennung_g</b>');
});

test('logo: große 3D-Logos liefern bei jedem Aufruf dasselbe HTML', () => {
  assert.equal(logo('NVLT', { size: 32 }), logo('NVLT', { size: 32 }));
  assert.equal(logo('NVLT', { size: 26 }), logo('NVLT', { size: 26 }));
  assert.match(logo('NVLT', { size: 40 }), /clip-path="url\(#lg-k3d\)"/);
});

test('art/emptyArt: Unterschiede nur in den laufenden Kennungen', () => {
  for (const n of ['briefcase', 'calendar', 'medal', 'cloud']) {
    const a = art(n), b = art(n);
    assert.notEqual(a, b, 'Kennungen bleiben im Dokument eindeutig');
    assert.equal(idFree(a), idFree(b), n);
  }
  assert.equal(idFree(emptyArt('briefcase', 'leer')), idFree(emptyArt('briefcase', 'leer')));
});

// ---------------------------------------------------------------- winziges DOM für morph()
class N {
  constructor(type, name, data = '') { this.nodeType = type; this.nodeName = name; this.data = data; this.childNodes = []; this.parent = null; this.attrs = new Map(); this.ownerDocument = { activeElement: null }; }
  get attributes() { return [...this.attrs].map(([name, value]) => ({ name, value })); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  removeAttribute(k) { this.attrs.delete(k); }
  appendChild(c) { c.remove(); c.parent = this; this.childNodes.push(c); return c; }
  remove() { if (this.parent) { this.parent.childNodes.splice(this.parent.childNodes.indexOf(this), 1); this.parent = null; } }
  replaceWith(c) { const p = this.parent, i = p.childNodes.indexOf(this); c.remove(); p.childNodes[i] = c; c.parent = p; this.parent = null; }
}
const el = (name, attrs = {}, ...kids) => { const n = new N(1, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); for (const k of kids) n.appendChild(typeof k === 'string' ? new N(3, '#text', k) : k); return n; };
const page = (price, extra = []) => el('ROOT', {}, el('DIV', { class: 'card' }, el('H2', { class: 'card-h' }, 'Positionen'), el('SPAN', { class: 'num' }, price)), ...extra);

test('morph: gleiche Inhalte → nichts geändert, Knoten bleiben dieselben', () => {
  const live = page('10,00');
  const card = live.childNodes[0], span = card.childNodes[1];
  assert.equal(morph(live, page('10,00')), 0);
  assert.equal(live.childNodes[0], card);
  assert.equal(card.childNodes[1], span);
});

test('morph: nur der geänderte Text wird nachgezogen', () => {
  const live = page('10,00');
  const span = live.childNodes[0].childNodes[1], txt = span.childNodes[0];
  assert.equal(morph(live, page('10,50')), 1);
  assert.equal(live.childNodes[0].childNodes[1], span);
  assert.equal(txt.data, '10,50');
});

test('morph: Attribute, neue und entfallene Knoten, anderer Typ', () => {
  const live = page('1', [el('P', {}, 'a')]);
  morph(live, page('1', [el('UL', { class: 'x' }), el('P', { hidden: '' })]));
  assert.deepEqual(live.childNodes.map((n) => n.nodeName), ['DIV', 'UL', 'P']);
  assert.equal(live.childNodes[2].getAttribute('hidden'), '');
  morph(live, page('1'));
  assert.equal(live.childNodes.length, 1);
});

test('morph: aufgeklappte <details>, eingesetzte Hilfeknöpfe und Merker bleiben stehen', () => {
  const det = el('DETAILS', { open: '' }, el('SUMMARY', {}, 'Mehr'));
  const h2 = el('H2', { class: 'card-h', 'data-hq': '1' }, 'Steuer', el('BUTTON', { 'data-inj': '', class: 'help-q' }, '?'));
  const live = el('ROOT', {}, det, h2);
  const n = morph(live, el('ROOT', {}, el('DETAILS', {}, el('SUMMARY', {}, 'Mehr')), el('H2', { class: 'card-h' }, 'Steuer')));
  assert.equal(n, 0);
  assert.ok(det.hasAttribute('open'));
  assert.ok(h2.hasAttribute('data-hq'));
  assert.equal(h2.childNodes[1].getAttribute('class'), 'help-q');
});

test('morph: Wert eines Eingabefelds mit Fokus wird nicht überschrieben', () => {
  const inp = el('INPUT', { value: '5' });
  const live = el('ROOT', {}, inp);
  inp.ownerDocument = { activeElement: inp };
  morph(live, el('ROOT', {}, el('INPUT', { value: '7' })));
  assert.equal(inp.getAttribute('value'), '5');
});
