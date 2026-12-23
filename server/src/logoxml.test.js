// Alle Firmenlogos müssen als XML lesbar sein: Der Screenshot im Fehlerbericht (public/js/bug.js) baut die Seite als SVG
// nach; ein einziges fehlerhaftes Attribut in einem Logo ließ ihn auf jeder Seite scheitern (Gesamtprüfung, GUI 1).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { XMLValidator } from 'fast-xml-parser';
import { COMPANIES } from './world.js';
import { INSTRUMENTS } from './assets.js';
import { ETFS } from './etf.js';
import { POOL } from '../public/js/logopool.js';
import { glossSvg, markSvg, logoBig, genMark, logo, noteMark } from '../public/js/logos.js';

const check = (svg, what) => {
  const r = XMLValidator.validate(`<svg xmlns="http://www.w3.org/2000/svg">${svg}</svg>`);
  assert.equal(r, true, `${what}: ${r === true ? '' : JSON.stringify(r.err)}`);
  // der Prüfer lässt Attribute durch, die mit einer Ziffer beginnen – Browser nicht
  for (const tag of svg.match(/<[a-zA-Z][^>]*>/g) ?? []) assert.doesNotMatch(tag.replace(/"[^"]*"/g, '""'), /\s(?!\/?>)[^\s=>]+(?=[\s/>])/, `${what}: Attribut ohne Wert in ${tag}`);
};

test('Logos aller Wertpapiere, Pool-Marken und erzeugter Marken sind gültiges XML', () => {
  const list = [...COMPANIES, ...INSTRUMENTS, ...(Array.isArray(ETFS) ? ETFS : [])];
  assert.ok(list.length > 60);
  for (const c of list) for (const small of [false, true]) check(glossSvg(c.symbol, c.name, 'g', { small }), `${c.symbol}${small ? ' klein' : ''}`);
  for (const c of list) { check(markSvg(c.symbol, c.name), `${c.symbol} Marke`); check(logoBig(c.symbol), `${c.symbol} groß`); check(logo(c.symbol, { size: 24, name: c.name }), `${c.symbol} Kachel`); }
  const pool = Object.keys(POOL);
  assert.ok(pool.length > 20);
  for (const k of pool) { noteMark('NEUX', k, 'tech'); for (const small of [false, true]) check(glossSvg('NEUX', 'Neue Firma', 'g', { mark: k, sector: 'tech', small }), `Pool ${k}`); }
  for (const sec of ['tech', 'banks', 'consumer', 'energy', 'pharma', '']) check(glossSvg('ABCX', 'Alt & Neu "Werke"', 'g', { mark: null, sector: sec }), `erzeugt ${sec}`);
  assert.ok(genMark('ABCX', 'Alt & Neu', 'tech'));
});

test('Runde Abzeichen (span.bdg) bleiben zentriert: keine spätere Regel überschreibt ihr display', () => {
  const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  const rules = [...css.matchAll(/(^|[}\n])\s*\.bdg\s*\{([^}]*)\}/g)].map((m) => m[2]);
  assert.ok(rules.length >= 1);
  assert.match(rules[0], /display:\s*inline-grid/);
  for (const r of rules.slice(1)) assert.doesNotMatch(r, /display/);
});

test('Screenshot im Fehlerbericht: Animationen sind aus, sonst wäre die eingeblendete Ansicht noch unsichtbar', () => {
  const src = fs.readFileSync(new URL('../public/js/bug.js', import.meta.url), 'utf8');
  assert.match(src, /style\.textContent = `\$\{css\}[^`]*animation: none !important/);
});
