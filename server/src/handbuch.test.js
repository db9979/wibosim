// Handbuch im strukturierten Kapitelformat (helptext.js → js/handbook.js): kein Kapitel geht verloren, jedes rendert sauber.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MANUAL, chapterParts, chapterText } from '../public/js/helptext.js';
import { chapterHtml, SECTION_KEYS } from '../public/js/handbook.js';

const IDS = ['start', 'handeln', 'kurse', 'bilanz', 'wirtschaft', 'energie', 'politik', 'feierabend', 'wettbewerb', 'firma',
  'punkte', 'werkzeuge', 'hebel', 'steuern', 'app', 'infomonitor'];
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

test('Handbuch: alle Kapitel vorhanden, eindeutig, mit Einleitung und gültigen Abschnitten', () => {
  assert.deepEqual(MANUAL.map((c) => c.id), IDS);
  for (const c of MANUAL) {
    assert.ok(c.title && c.icon, c.id);
    assert.ok(c.lead?.length > 20, `${c.id}: Einleitung`);
    assert.ok(c.body.length > 0, c.id);
    for (const b of c.body) {
      if (typeof b === 'string') continue;
      for (const k of Object.keys(b)) assert.ok(SECTION_KEYS.includes(k), `${c.id}: unbekannter Schlüssel ${k}`);
      for (const k of ['steps', 'list', 'defs']) if (b[k]) assert.ok(Array.isArray(b[k]) && b[k].length, `${c.id}/${b.h}: ${k}`);
      if (b.defs) for (const d of b.defs) assert.equal(d.length, 2, `${c.id}/${b.h}: defs`);
      if (b.table) for (const r of b.table.rows) assert.equal(r.length, b.table.head.length, `${c.id}/${b.h}: Tabellenzeile`);
    }
  }
});

test('Handbuch: jedes Kapitel rendert ohne Lücken, lange Kapitel mit Inhaltsverzeichnis', () => {
  for (const c of MANUAL) {
    const html = chapterHtml(c);
    assert.match(html, /^<div class="hb-chapter">/, c.id);
    assert.doesNotMatch(html, /undefined|\[object Object\]|NaN/, c.id);
    assert.doesNotMatch(html, EMOJI, c.id);
    for (const tag of ['section', 'ol', 'ul', 'dl', 'table', 'p']) {
      const open = (html.match(new RegExp(`<${tag}[ >]`, 'g')) ?? []).length;
      const close = (html.match(new RegExp(`</${tag}>`, 'g')) ?? []).length;
      assert.equal(open, close, `${c.id}: <${tag}> geschlossen`);
    }
    const heads = c.body.filter((b) => typeof b === 'object' && b.h).length;
    assert.equal(html.includes('class="hb-toc"'), heads >= 4, `${c.id}: Inhaltsverzeichnis`);
    // jede Sprungmarke hat ihr Ziel
    for (const [, id] of html.matchAll(/data-hb-jump="([^"]+)"/g)) assert.ok(html.includes(`id="${id}"`), `${c.id}: ${id}`);
    assert.ok(chapterParts(c).length >= c.body.length, c.id);
    assert.ok(chapterText(c).length > 300, c.id);
  }
  // altes Format (nur Absätze) funktioniert weiter
  assert.equal(chapterHtml({ id: 'x', body: ['<b>A:</b> eins', 'zwei'] }), '<div class="hb-chapter"><p><b>A:</b> eins</p><p>zwei</p></div>');
});

test('Handbuch Infomonitor: Tastenbelegung als Tabelle mit den Gesten aus Firmware 1.3.0, Taktungen als Tabelle', () => {
  const c = MANUAL.find((x) => x.id === 'infomonitor');
  const sec = (h) => c.body.find((b) => b.h === h);
  const keys = sec('Tastenbelegung').table.rows.map((r) => r.join(' ')).join('\n');
  assert.match(keys, /<kbd>Weiter<\/kbd> 3 s halten.*1\.3\.0/);
  assert.match(keys, /<kbd>Zurück<\/kbd> 5 s halten.*1\.3\.0/);
  assert.match(chapterText(c), /Selbsttest/);
  assert.equal(sec('Aktualisierung').table.rows.length, 4);
  assert.match(chapterHtml(c), /<kbd>Einschaltknopf<\/kbd>/);
});
