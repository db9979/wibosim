// Gebiet C (Spieler, Coach, Erlebnis, Märkte, Rivalen): alle Zwecke liefern gültige Texte; Varianz je Zweck mit fester
// Beispielmenge; Hilfe-Chat ohne Sprachmodell (Trefferquote über typische Fragen, ehrliche Absage); Pflichten einzelner
// Zwecke (Absätze der Marktdokumente, Pressemitteilungs-Regeln, Handelstagebuch).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REGISTRY, OffText } from './index.js';
import { checkPurpose, ZIEL } from '../../scripts/offtext-check.mjs';
import { hilfeSuche, hilfeTrifft, auszug, naechsteThemen } from './corpus/c-spieler/hilfe.js';
import { HILFE_FRAGEN } from './corpus/c-spieler/hilfe-fragen.js';
import { anlassVon } from './corpus/c-spieler/presse.js';

const T0 = Date.UTC(2026, 2, 2, 7);
const C = [...REGISTRY].filter(([, r]) => r.area.gebiet === 'C').map(([id]) => id);

/** Varianz je Zweck bei 300 Beispielen: Zielwert erreicht (≥ 90 %) bzw. Untergrenze des erreichten Stands (Nacharbeit
 * siehe docs/OFFLINE-TEXTE.md, Abschnitt „Stand Gebiet C“) – schützt vor Rückschritten */
const VARIANZ = {
  mktBericht: ZIEL.distinct, mktProtokoll: ZIEL.distinct, mktAnalysten: ZIEL.distinct, 'firmpresseentwurf.bausteine': ZIEL.distinct,
  mktZentralbank: 0.75, mktTelefonkonferenz: 0.7, mktHauptversammlung: 0.75, mktKonzern: 0.78, mktRohstoffe: 0.75, mktAufsicht: 0.78,
  'coach.notiz': 0.78, 'coachHilfe.antwort': 0.75, 'coachHilfe.keinTreffer': 0.65, 'journal.erklaerung': 0.75,
};
/** Hilfe-Antworten bauen auf Hilfetexten auf; scheitert die Prüfung an einem Auszug, nimmt coach.js die schlichte Form */
const AUSFALL_OK = { 'coachHilfe.antwort': 2 };

test('Gebiet C: alle Zwecke registriert und mit Beispiel-Daten', () => {
  assert.ok(C.length >= 14, `nur ${C.length} Zwecke`);
  for (const id of C) assert.equal(typeof REGISTRY.get(id).def.beispiel, 'function', id);
  for (const id of Object.keys(VARIANZ)) assert.ok(C.includes(id), id);
});

test('Gebiet C: jeder Zweck liefert gültige Texte (feste Startwerte, keine offenen Platzhalter, keine Prüfungsfehler)', () => {
  const ot = new OffText();
  for (const id of C) {
    const r = checkPurpose(id, 40, { ot, t0: T0 });
    assert.ok(r.ausfall <= (AUSFALL_OK[id] ?? 0), `${id}: Ausfall ${r.ausfall}`);
    assert.equal(r.pruefung, 0, `${id}: Prüfung ${JSON.stringify(r.issueEx)}`);
    assert.equal(r.inFolge, 0, `${id}: Satz in zwei Texten hintereinander`);
    for (const s of r.samples ?? []) assert.ok(!/[{}<>[\]]|undefined|NaN/.test(s), `${id}: ${s}`);
  }
});

test('Gebiet C: Varianz aller Zwecke (300 Beispiele je Zweck)', () => {
  for (const [id, min] of Object.entries(VARIANZ)) {
    const r = checkPurpose(id, 300, { ot: new OffText(), t0: T0 });
    assert.ok(r.distinct >= min, `${id}: nur ${(r.distinct * 100).toFixed(1)} % verschiedene Sätze (Ziel ${min * 100} %)`);
    assert.equal(r.inFolge, 0, id);
  }
});

test('Hilfe-Chat offline: Trefferquote über typische Spielerfragen ≥ 85 %', () => {
  assert.ok(HILFE_FRAGEN.length >= 60);
  let top3 = 0, top1 = 0;
  const miss = [];
  for (const [q, re] of HILFE_FRAGEN) {
    const r = hilfeSuche(q, 3);
    const ok = hilfeTrifft(r) && r.some((x) => re.test(x.title));
    if (ok) top3++; else miss.push(`${q} → ${r.map((x) => x.title).join(' / ')}`);
    if (r[0] && re.test(r[0].title)) top1++;
  }
  assert.ok(top3 / HILFE_FRAGEN.length >= 0.85, `Trefferquote ${top3}/${HILFE_FRAGEN.length}: ${miss.join('; ')}`);
  assert.ok(top1 / HILFE_FRAGEN.length >= 0.75, `bester Treffer ${top1}/${HILFE_FRAGEN.length}`);
});

test('Hilfe-Chat offline: Normalisierung, Synonyme, Auszug statt ganzer Blöcke, ehrliche Absage', () => {
  assert.equal(hilfeSuche('Wie kann ich shorten?', 3).some((x) => /Leerverkauf/.test(x.title)), true, 'Short → Leerverkauf');
  assert.equal(hilfeSuche('Was ist ein KO-Zertifikat?', 3).some((x) => /Knock-out|Turbo/.test(x.title)), true, 'KO → Knock-out');
  assert.equal(hilfeSuche('GEBÜHREN beim Handeln', 3).some((x) => /Geb[uü]hr/.test(x.title)), true, 'Großschreibung, Umlaute');
  const h = hilfeSuche('Wie funktioniert ein Stop-Loss?', 1)[0];
  const a = auszug('Wie funktioniert ein Stop-Loss?', h);
  const n = a.split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ„])/).length;
  assert.ok(n >= 2 && n <= 4, `${n} Sätze: ${a}`);
  assert.ok(a.length < h.text.length || h.text.length < 300, 'gekürzt statt ganzer Block');
  for (const q of ['Quxolumbrien Zebrafant', 'Wie koche ich Nudeln?', 'Was ist die Hauptstadt von Frankreich?', 'Wie wird das Wetter morgen?']) {
    assert.equal(hilfeTrifft(hilfeSuche(q, 5)), false, q);
  }
  assert.equal(naechsteThemen('Quxolumbrien').length, 3);
  const ot = new OffText();
  const none = ot.render('coachHilfe.keinTreffer', { themen: ['Stop-Loss', 'Margin', 'Battle'] }, { day: 1, now: T0 });
  assert.match(none.text, /nichts Passendes/);
  assert.match(none.text, /„Margin“/);
  const ans = ot.render('coachHilfe.antwort', { titel: 'Margin', link: 'Glossar: Margin', kern: 'Margin ist geliehenes Geld. Es erhöht die Kaufkraft.', weitere: ['Leerverkauf'], zustand: { art: 'margin', auslastungT: '42 %', kaufkraftT: '12.000 €' } }, { day: 1, now: T0 });
  assert.match(ans.text, /Margin ist geliehenes Geld/);
  assert.match(ans.text, /42 %/);
  assert.match(ans.text, /Glossar: Margin/);
});

test('Märkte: Dokumente liefern genau einen Absatz je offenem Abschnitt der Vorlage', () => {
  const ot = new OffText();
  const N = { mktZentralbank: 7, mktProtokoll: 3, mktTelefonkonferenz: 5, mktAnalysten: 2, mktHauptversammlung: 5, mktKonzern: 2, mktAufsicht: 3 };
  for (const [id, n] of Object.entries(N)) {
    for (let i = 0; i < 12; i++) {
      const r = ot.render(id, REGISTRY.get(id).def.beispiel(i), { day: i, now: T0 + i * 60_000, key: `${id}|${i}` });
      assert.equal(r.text.split(/\n\s*\n/).length, n, `${id} #${i}`);
      assert.ok(!/empfehl|kursziel/i.test(r.text), `${id}: keine Empfehlung`);
    }
  }
  // Rohstoffbericht: 2 bis 4 Absätze je nach vorhandenen Daten (wie commodTpl)
  const d = { OEL: { name: 'Rohöl', preis: '80,00 €', woche: '+3,0 %' }, chg: { OEL: 3 } };
  assert.equal(ot.render('mktRohstoffe', d, { day: 1, now: T0 }).text.split(/\n\s*\n/).length, 3);
});

test('Formulierungshilfe Pressemitteilung: Anlass aus Stichworten, Grenzen der Mitteilung eingehalten', () => {
  assert.equal(anlassVon('neues Labor eröffnet'), 'standort');
  assert.equal(anlassVon('Partnerschaft mit der Werft'), 'partner');
  assert.equal(anlassVon('Tag der offenen Tür'), 'veranstaltung');
  assert.equal(anlassVon('irgendwas'), 'allgemein');
  const ot = new OffText();
  const def = REGISTRY.get('firmpresseentwurf.bausteine').def;
  for (let i = 0; i < 30; i++) {
    const r = ot.render('firmpresseentwurf.bausteine', def.beispiel(i), { day: i, now: T0, key: `p${i}` });
    assert.ok(r.title.length >= 5 && r.title.length <= 80, r.title);
    assert.ok(r.text.length >= 20 && r.text.length <= 280, r.text);
    assert.ok(!/prognose|empfehl|ad[\s-]?hoc/i.test(`${r.title} ${r.text}`));
  }
});
