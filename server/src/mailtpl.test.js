// Börsenbrief-Vorlage (mailtpl.js): alle Mail-Arten im selben ruhigen Layout – höchstens 600 px, keine Verläufe,
// keine Emoji, eine Schriftfamilie, Abbestell-Link bei abonnierten Mails, Dunkelmodus, passende Textfassung.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.DATA_DIR ??= fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mailtpl-'));
const { settings } = await import('./settings.js');
const { renderMail, MANAGE_PATH } = await import('./mailtpl.js');
const { buildMail, notifyMail, testMailContent, setMailContext } = await import('./mailer.js');
const { paperMailContent } = await import('./papermail.js');
const { ACHIEVEMENTS, achievementText } = await import('./achievements.js');

const BASE = 'https://wibosim.example.org/';

/** Gemeinsame Prüfungen für jede gerenderte Mail */
function checkLayout(html, name) {
  assert.ok(!/gradient/i.test(html), `${name}: keine Verläufe`);
  assert.ok(!/\p{Extended_Pictographic}/u.test(html.replace(/[©®™]/g, '')), `${name}: keine Emoji`);
  assert.ok(!/monospace|Menlo|Consolas/i.test(html), `${name}: eine Schriftfamilie (keine Monospace-Schrift)`);
  assert.match(html, /max-width:600px/, `${name}: höchstens 600 px breit`);
  for (const m of html.matchAll(/(?:width="|width:)(\d+)(?:px)?/g)) assert.ok(Number(m[1]) <= 600, `${name}: keine Breite über 600 px (${m[0]})`);
  assert.match(html, /prefers-color-scheme: dark/, `${name}: Dunkelmodus`);
  assert.match(html, /name="color-scheme" content="light dark"/);
  assert.match(html, /<a class="w-ac" href="https:\/\/wibosim\.example\.org\/"[^>]*>wibosim\.example\.org<\/a>/, `${name}: Link-Text statt nackter URL`);
  assert.ok(!/>https?:\/\//.test(html), `${name}: keine nackte URL als Text`);
  assert.match(html, /Keine Anlageberatung/);
}

test('Mail-Vorlage: alle Mail-Arten im selben Layout, abonnierte Mails mit Abbestell-Link', () => {
  settings.smtp.baseUrl = BASE;
  setMailContext(() => ({ ticker: [{ symbol: 'WIBO-10', last: 10234.5, change: 0.8 }, { symbol: 'HELI', last: 25.78, change: 4.1 }, { symbol: 'NVLT', last: 98.3, change: -3.3 }, { symbol: 'XTRA', last: 1, change: 9 }], dateLine: 'So., 06.12.2026 · Tag 142' }));
  try {
    const p = { name: 'Anna' };
    const issue = { id: '1-5', nr: 3, index: { value: 8086.2, change: -3.4 }, breadth: { up: 4, down: 20 }, lead: { title: 'Ausverkauf', text: 'Der Leitindex fiel.' },
      movers: { up: [{ name: 'Helion', last: 25.78, change: 1.9 }], down: [{ name: 'Novalith', last: 98.33, change: -7.19 }] } };
    const subscribed = {
      erfolg: notifyMail(p, 'achievements', 'Neuer Erfolg: Sonderschicht', achievementText(ACHIEVEMENTS.evt_special_play)),
      margin: notifyMail(p, 'margin', 'Margin Call', 'Eigenkapital zu niedrig.'),
      nachricht: notifyMail(p, 'messages', 'Neue Nachricht von Bodo', 'Battle heute?'),
      zeitung: paperMailContent(issue, p),
    };
    const other = {
      testmail: testMailContent(),
      betrieb: { kicker: 'Spielleitung · Betrieb', title: 'Störung', blocks: [{ type: 'note', tone: 'bad', text: 'Spieltakt hängt.' }], footer: 'Diese Mail geht an die Spielleitung.' },
      fehler: { kicker: 'Fehlerbericht', title: 'Knopf', blocks: [{ type: 'pre', title: 'Was ist passiert?', text: 'a\nb' }, { type: 'list', items: [{ icon: '✗', tone: 'bad', text: 'x' }] }] },
    };
    for (const [name, m] of Object.entries({ ...subscribed, ...other })) {
      const r = buildMail(name, m);
      checkLayout(r.html, name);
      const unsub = name in subscribed;
      assert.equal(r.html.includes(`Abbestellen: <a class="w-ac" href="${BASE}"`), unsub, `${name}: Abbestell-Link ${unsub ? 'vorhanden' : 'nur bei Abos'}`);
      assert.equal(r.text.includes(`Abbestellen: im Spiel unter ${MANAGE_PATH}`), unsub, `${name}: Abbestell-Hinweis in der Textfassung`);
      assert.match(r.text, /^WiBoSim Börsenbrief · So\., 06\.12\.2026/);
      assert.match(r.text, /Markt: WIBO-10 10\.234,50 \(\+0,80 %\) · HELI .* · NVLT 98,30 \(−3,30 %\)\n/, `${name}: Marktzeile mit höchstens drei Werten`);
      assert.ok(!r.text.includes('XTRA') && !r.html.includes('XTRA'), 'vierter Wert entfällt');
    }
    const erfolg = buildMail('x', subscribed.erfolg);
    assert.match(erfolg.text, /Aufgabe „Nimm an einem Sonderturnier teil“ erfüllt – dafür gibt es 25 XP\./);
  } finally { setMailContext(() => ({})); }
});

test('Mail-Vorlage: Kennzahlen in Zeilen zu höchstens drei, leere Tabellen entfallen, Plus/Minus gedämpft', () => {
  const kpis = (n) => renderMail({ subject: 's', title: 't', blocks: [{ type: 'kpis', items: Array.from({ length: n }, (_, i) => ({ label: `K${i}`, value: String(i) })) }] }).html;
  const rowsOf = (html) => html.split('class="kpi').length - 1;
  assert.equal(rowsOf(kpis(5)), 5);
  assert.equal((kpis(5).match(/<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:(?:4|0)px 0 (?:24|0)px"><tr>/g) ?? []).length, 2, '5 Kennzahlen → zwei Zeilen');
  assert.equal((kpis(3).match(/style="margin:4px 0 24px"><tr>/g) ?? []).length, 1, '3 Kennzahlen → eine Zeile');
  const t = renderMail({ subject: 's', title: 't', blocks: [{ type: 'table', title: 'Leer', head: ['A'], rows: [] }] });
  assert.ok(!t.html.includes('LEER') && !t.html.includes('>Leer<'), 'leere Tabelle ohne Überschrift');
  const m = renderMail({ subject: 's', title: 't', ticker: [{ symbol: 'WIBO-10', last: 1, change: -1 }] });
  assert.match(m.html, /class="w-dn" style="color:#b42a22/, 'Minus in gedämpftem Rot');
  assert.ok(!/[▲▼■]/.test(m.html), 'keine Dreiecke in der Marktzeile');
});

test('Erfolge: Beschreibungen sind vollständige Sätze ohne Klammer-Reste', () => {
  for (const [id, a] of Object.entries(ACHIEVEMENTS)) {
    assert.ok(!/\bmit \(/.test(a.desc), `${id}: „mit (“`);
    assert.ok(!/\.\s+\S/.test(a.desc.replace(/\d\.\d/g, '')), `${id}: nur ein Satz (Meldung setzt ihn in Anführungszeichen)`);
    assert.ok(!/\.$/.test(a.desc), `${id}: ohne Schlusspunkt`);
  }
});
