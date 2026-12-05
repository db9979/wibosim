// Regression Barrierefreiheit (ohne Browser, Quelltext-Prüfungen): gefundene Fehler sollen nicht zurückkommen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const pub = new URL('../public/', import.meta.url);
const read = (p) => readFileSync(new URL(p, pub), 'utf8');
const js = readdirSync(new URL('js/', pub)).filter((f) => f.endsWith('.js')).map((f) => [f, read(`js/${f}`)]);
const index = read('index.html');

test('keine Bedienelemente innerhalb von <summary>', () => {
  for (const [f, s] of js) {
    for (const m of s.matchAll(/<summary[^>]*>([\s\S]*?)<\/summary>/g)) {
      assert.doesNotMatch(m[1], /<(button|a |input|select)/, `${f}: ${m[1].slice(0, 80)}`);
    }
  }
});

test('Reiterleisten (role="tablist") enthalten nur Reiter', () => {
  for (const [f, s] of [...js, ['index.html', index]]) {
    for (const m of s.matchAll(/role="tablist"[^>]*>([\s\S]*?)<\/div>/g)) {
      for (const b of m[1].matchAll(/<button[^>]*>/g)) assert.match(b[0], /role="tab"/, `${f}: ${b[0].slice(0, 80)}`);
    }
  }
});

test('sich laufend ändernde Kurszahlen sind keine Live-Regionen', () => {
  assert.doesNotMatch(index, /id="chartStats"[^>]*aria-live/);
  assert.doesNotMatch(read('js/derivs.js'), /class="d-quote" aria-live/);
  assert.doesNotMatch(read('js/splash.js'), /id="splLive" role="status"/);
});

test('Kopf-Knöpfe: sichtbarer Text steht im zugänglichen Namen (Abstand zwischen den Teilen)', () => {
  assert.match(index, /id="todoN">0<\/span> <span class="todo-l"/);
  assert.match(index, /id="govSub">Regierung<\/small> <b id="hGov">/);
  assert.match(read('js/today.js'), /`\$\{total\.n\} zu tun/);
  assert.match(read('../public/app.js'), /const lbl = `\$\{sub\} \$\{coal\}/);
});

test('Orderticket und Kurschart haben eine Textfassung', () => {
  const t = read('js/trade.js');
  assert.match(t, /id="oSubmit" aria-describedby="oSummary"/);
  assert.match(t, /<p class="sr" id="oSummary">/);
  assert.match(t, /function chartLabel\(/);
  assert.match(read('js/seasonreview.js'), /#svRank'\)\?\.setAttribute\('aria-label'/);
});

test('Dialoge: Fokusfalle holt Fokus von außen zurück, Begrüßung hat Fokusfalle und Escape', () => {
  const ui = read('js/ui.js');
  assert.match(ui, /if \(!list\.includes\(a\)\) \{ e\.preventDefault\(\); \(e\.shiftKey \? last : first\)\.focus\(\); \}/);
  assert.match(ui, /aria-labelledby/);
  assert.match(ui, /\['ArrowLeft', 'ArrowRight', 'Home', 'End'\]/);
  const sp = read('js/splash.js');
  assert.match(sp, /e\.key === 'Escape'/);
  assert.match(sp, /e\.key !== 'Tab'/);
});

// Kontrast der kleinen Farbschilder im hellen Thema (Werte wie in style.css)
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, p) => a.map((x, i) => x * p + b[i] * (1 - p));
const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
test('helles Thema: Farbschilder erreichen 4,5 : 1', () => {
  const css = read('style.css');
  const text = hex(css.match(/:root\[data-theme="light"\] \{[^}]*--text: (#[0-9a-f]{6})/i)[1]);
  const white = [255, 255, 255];
  for (const c of ['#22a6d8', '#e0a019', '#f59e0b', '#9b7bff', '#4c8dff']) {
    const fg = mix(hex(c), text, 0.52);
    const bg = mix(hex(c), white, 0.15);
    assert.ok(ratio(fg, bg) >= 4.5, `${c}: ${ratio(fg, bg).toFixed(2)}`);
  }
  assert.match(css, /:root\[data-theme="light"\] \.kchip \{ color: color-mix\(in srgb, var\(--bc\) 52%, var\(--text\)\)/);
});
