// Hilfe und Handbuch nachgezogen (helptext.js, docs/API.md): Stufen, Absichern, Positionsgrößen-Rechner, Prozent-Alarme,
// Prozent-Schnellwahl, Saisonziele, Leserbriefe, „Während du weg warst“, „Frag das Volk“, Stimmungsbericht, Anleihen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TERMS, MANUAL, chapterText } from '../public/js/helptext.js';

const NEW = ['Stufe', 'Freischaltung', 'Absichern', 'Positionsgrößen-Rechner', 'Prozent-Schnellwahl', 'Prozent-Alarm', 'Saisonziel',
  'Leserbrief', 'Während du weg warst', 'Frag das Volk', 'Stimmungsbericht', 'Kupon'];
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

test('Glossar: neue Begriffe mit Langtext, deutsch, ohne Emojis', () => {
  for (const k of NEW) {
    const t = TERMS[k];
    assert.ok(t?.long?.length > 80, k);
    assert.doesNotMatch(JSON.stringify(t), EMOJI, k);
  }
  // bestehende Anleihen-, Weizen- und Krypto-Begriffe bleiben vorhanden
  for (const k of ['Rendite', 'Risikoaufschlag', 'Fälligkeit', 'Rückzahlungsquote', 'Unternehmensanleihe', 'Weizen', 'Krypto-Grenze']) assert.ok(TERMS[k], k);
  // Verweise zeigen auf vorhandene Begriffe (Glossar oder Kurzglossar)
  const ui = fs.readFileSync(new URL('../public/js/glossary.js', import.meta.url), 'utf8');
  for (const k of NEW) for (const s of TERMS[k].see ?? []) assert.ok(TERMS[s] || new RegExp(`^  '?${s}'?: '`, 'm').test(ui), `${k} → ${s}`);
});

test('Handbuch: Stufen in „Erste Schritte“, Kapitel Werkzeuge, Bevölkerung in Politik', () => {
  const ch = (id) => { const c = MANUAL.find((x) => x.id === id); return c ? chapterText(c) : ''; };
  assert.match(ch('start'), /Stufen und Freischaltungen/);
  assert.match(ch('start'), /ab Stufe X/);
  const w = ch('werkzeuge');
  for (const re of [/Absichern im Depot/, /Positionsgrößen-Rechner/, /Prozent-Schnellwahl/, /Kursalarme in Prozent/, /Während du weg warst/, /Saisonziele/, /Leserbriefe/, /Rückblick-Bild/]) assert.match(w, re);
  assert.match(ch('politik'), /Frag das Volk/);
  assert.match(ch('politik'), /Stimmungsbericht/);
  assert.match(ch('bilanz'), /Unternehmensanleihen/);
  assert.match(ch('handeln'), /Weizen/);
  assert.doesNotMatch(JSON.stringify(MANUAL), EMOJI);
});

test('docs/API.md: fehlende Befehle ergänzt', () => {
  const api = fs.readFileSync(new URL('../../docs/API.md', import.meta.url), 'utf8');
  for (const c of ['unlView', 'unlOptOut', 'alertEdit', 'myTrades', 'onbSkip', 'tradeJournal', 'indexDetail', 'dayDates', 'derivQuote', 'derivOrder', 'dmSend', 'dmPolicy', 'inboxAct', 'pdir', 'awayLive']) {
    assert.ok(api.includes(`\`${c}`), c);
  }
});
