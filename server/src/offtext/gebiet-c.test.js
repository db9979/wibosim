// Gebiet C (Spieler, Coach, Erlebnis, Märkte, Rivalen): alle Zwecke liefern gültige Texte; Varianz je Zweck mit fester
// Beispielmenge; Hilfe-Chat ohne Sprachmodell (Trefferquote über typische Fragen, ehrliche Absage); Pflichten einzelner
// Zwecke (Absätze der Marktdokumente, Pressemitteilungs-Regeln, Handelstagebuch).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REGISTRY, OffText } from './index.js';
import { checkPurpose, ZIEL } from '../../scripts/offtext-check.mjs';
import { strukturOk, strukturZiel, strukturText } from './struktur.js';
import { hilfeSuche, hilfeTrifft, hilfeIndex, auszug, naechsteThemen } from './corpus/c-spieler/hilfe.js';
import { textIssue } from './check.js';
import { HILFE_FRAGEN, HILFE_FREMD } from './corpus/c-spieler/hilfe-fragen.js';
import { TERMS } from '../../public/js/helptext.js';
import { anlassVon } from './corpus/c-spieler/presse.js';
import { FORBID } from './corpus/c-spieler/forbid.js';
import { RIVALEN } from './corpus/c-spieler/figuren.js';

const T0 = Date.UTC(2026, 2, 2, 7);
const C = [...REGISTRY].filter(([, r]) => r.area.gebiet === 'C').map(([id]) => id);

/** Varianz je Zweck bei 300 Beispielen: alle Zwecke des Gebiets erreichen den Zielwert (≥ 90 % verschiedene Sätze, siehe
 * docs/OFFLINE-TEXTE.md, Abschnitt „Stand Gebiet C“) – schützt vor Rückschritten */
const VARIANZ = Object.fromEntries(C.map((id) => [id, ZIEL.distinct]));
/** Hilfe-Antworten bauen auf Hilfetexten auf; Auszüge, die schon allein eine Prüfung reißen, überspringt das Beispiel
 * (im Spiel nimmt coach.js dafür die schlichte Form) */
const AUSFALL_OK = {};

test('Gebiet C: alle Zwecke registriert und mit Beispiel-Daten', () => {
  assert.ok(C.length >= 35, `nur ${C.length} Zwecke`);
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

test('Gebiet C: Varianz und Satzbau aller Zwecke (300 Beispiele je Zweck)', () => {
  for (const [id, min] of Object.entries(VARIANZ)) {
    const r = checkPurpose(id, 300, { ot: new OffText(), t0: T0 });
    assert.ok(r.distinct >= min, `${id}: nur ${(r.distinct * 100).toFixed(1)} % verschiedene Sätze (Ziel ${min * 100} %)`);
    assert.equal(r.inFolge, 0, id);
    assert.ok(strukturOk(r.struktur, strukturZiel(id)), `${id}: Satzbau – ${strukturText(r.struktur)}`);
  }
});

test('Hilfe-Chat offline: Trefferquote über typische Spielerfragen (≥ 99 % unter den ersten drei, ≥ 97 % als bester Treffer)', () => {
  assert.ok(HILFE_FRAGEN.length >= 150, `nur ${HILFE_FRAGEN.length} Fragen`);
  let top3 = 0, top1 = 0, treffer = 0, geprueft = 0;
  const miss = [], ohne = [];
  const ot = new OffText();
  for (const [q, re] of HILFE_FRAGEN) {
    const r = hilfeSuche(q, 3);
    const ok = hilfeTrifft(r) && r.some((x) => re.test(x.title));
    if (ok) top3++; else miss.push(`${q} → ${r.map((x) => x.title).join(' / ')}`);
    if (r[0] && re.test(r[0].title)) top1++;
    if (!hilfeTrifft(r)) continue;
    // Offline-Antwort wie in coach.js (#helpText): besteht sie die Prüfung, oder fällt das Spiel auf die schlichte Form zurück?
    treffer++;
    const h = r[0];
    const d = { titel: h.title, link: h.link, kern: auszug(q, h), weitere: r.slice(1, 3).map((x) => x.title), zustand: null };
    if (ot.render('coachHilfe.antwort', d, { key: q, day: 1, now: T0 })) geprueft++; else ohne.push(`${q} → ${h.title}`);
  }
  const N = HILFE_FRAGEN.length;
  assert.ok(top3 / N >= 0.99, `Trefferquote ${top3}/${N}: ${miss.join('; ')}`);
  assert.ok(top1 / N >= 0.97, `bester Treffer ${top1}/${N}`);
  assert.ok(geprueft / treffer >= 0.95, `Offline-Antwort besteht die Prüfung nur bei ${geprueft}/${treffer}: ${ohne.join('; ')}`);
});

test('Hilfe-Chat offline: Glossar der Hebelprodukte ohne Formeln (die Offline-Antwort zitiert ganze Sätze)', () => {
  for (const term of ['Turbo', 'Innerer Wert (Optionsschein)', 'Finanzierungskosten']) {
    const t = TERMS[term];
    for (const f of ['short', 'long', 'example', 'effect']) assert.ok(!/[×÷=≈]|\(\s*(Kurs|Basispreis|Leitzins|\d)[^)]*[−+-]/.test(t[f] ?? ''), `${term}.${f}: ${t[f]}`);
  }
  const h = hilfeSuche('Was sind Finanzierungskosten bei Turbos?', 1)[0];
  assert.equal(h.title, 'Finanzierungskosten');
  assert.ok(/Leitzins/.test(auszug('Was sind Finanzierungskosten bei Turbos?', h)), 'Auszug nennt die Regel in Worten');
});

test('Hilfe-Chat offline: der Auszug jeder Hilfestelle besteht allein die Prüfung (Listen und Tabellen als eigene Sätze)', () => {
  const schlecht = hilfeIndex().docs.filter((d) => textIssue(auszug(d.title, d), { max: 900 })).map((d) => d.title);
  assert.deepEqual(schlecht, []);
  const k = hilfeIndex().docs.find((d) => /: Kursalarme in Prozent$/.test(d.title));
  assert.match(k.text, /seit Kauf: meldet sich, wenn der Kurs/);
});

test('Hilfe-Chat offline: Fragen ohne Spielbezug werden abgelehnt', () => {
  assert.ok(HILFE_FREMD.length >= 15);
  for (const q of HILFE_FREMD) assert.equal(hilfeTrifft(hilfeSuche(q, 5)), false, q);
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
  // lange Handbuchabschnitte mit Begriffsliste sind in Unterabschnitte geteilt; Wendungen („über Nacht“) führen zum Begriff
  assert.ok(hilfeSuche('Welche Seiten zeigt der Infomonitor?', 3).some((x) => /^Infomonitor \(E-Ink\): Seiten$/.test(x.title)), 'Infomonitor: Seiten');
  assert.equal(hilfeSuche('Was kostet mich ein Turbo über Nacht?', 1)[0]?.title, 'Finanzierungskosten');
  assert.equal(hilfeSuche('Kann der Infomonitor die Zeitung anzeigen?', 1)[0]?.title, 'Infomonitor (E-Ink): Seiten: Zeitung lesen');
  // Steuer-Wendung geht vor dem wörtlich genannten Begriff; ein Titel, der mehrere Fragewörter deckt, vor dem einzelnen Begriff;
  // ein Synonym mit Bindestrich zählt einmal, ein eigener Synonym-Eintrag verdrängt Präfix-Treffer („ranglist“ nicht über „rang“)
  assert.match(hilfeSuche('Muss ich Kursgewinne versteuern?', 1)[0]?.title ?? '', /steuer/i);
  assert.match(hilfeSuche('Darf ich Hebelprodukte im Battle kaufen?', 1)[0]?.title ?? '', /Battles und Clan-Fonds$/);
  assert.match(hilfeSuche('Kann ich die App auf Android installieren?', 1)[0]?.title ?? '', /Android/);
  assert.match(hilfeSuche('Zeigt der Infomonitor die Rangliste?', 1)[0]?.title ?? '', /Rangliste & Liga$/);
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

test('Erlebnis, Wettkampf, Rivalen, Porträt, Wache: Pflichtangaben stehen im Text, keine Empfehlung', () => {
  /** Datenfelder, die jeder Text des Zwecks nennen muss */
  const PFLICHT = {
    expAway: ['dauerA'], 'spKommentator.wechsel': ['vorn'], 'spKommentator.schluss': ['vorn'],
    'spSpielbericht.battle': ['sieger', 'rSieger', 'rVerlierer'], 'spSpielbericht.turnier': ['turnier', 'sieger', 'finalist'],
    spFondsbrief: ['anteilswert', 'barreserve'], spClanchronik: ['clan', 'platz'], 'spLaudatio.saison': ['sieger', 'rendite'],
    'spLaudatio.jahr': ['meister'], 'stageInterview.frage': ['name', 'pct'], 'rivalen.vorlage': ['titel'],
    prtFazit: ['firma', 'rating'], 'watch.produkt': ['chance'], 'watch.aktivist': ['firma', 'investor', 'anteil'],
    spWochenbrief: ['platz', 'barreserve'], spUrkunde: ['erfolg', 'datum'], stageReview: ['name', 'titel'],
  };
  const ot = new OffText();
  for (const [id, keys] of Object.entries(PFLICHT)) {
    const def = REGISTRY.get(id).def;
    for (let i = 0; i < 25; i++) {
      const d = def.beispiel(i);
      const r = ot.render(id, d, { day: i, now: T0 + i * 60_000, key: `${id}|${i}` });
      assert.ok(r, `${id} #${i}: kein Text`);
      for (const k of keys.filter((x) => d[x] != null)) assert.ok(r.text.includes(String(d[k])), `${id} #${i}: ${k} „${d[k]}“ fehlt in ${r.text}`);
    }
  }
  // Figuren und Porträt: keine Kauf- oder Verkaufsempfehlung, keine Kursprognose
  for (const id of ['stageInterview.antwort', 'rivalen.kommentar', 'rivalen.spruch', 'rivalen.vorlage', 'prtFazit', 'watch.aktivist']) {
    const def = REGISTRY.get(id).def;
    for (let i = 0; i < 40; i++) {
      const r = ot.render(id, def.beispiel(i), { day: i, now: T0 + i * 60_000, key: `${id}|${i}` });
      assert.ok(!FORBID.some((re) => re.test(r.text)), `${id} #${i}: ${r.text}`);
    }
  }
  // Porträt-Fazit endet mit dem Hinweis, dass es keine Anlageberatung ist; Rivalen-Kommentar ist ein einzelner Satz
  for (let i = 0; i < 20; i++) {
    assert.match(ot.render('prtFazit', REGISTRY.get('prtFazit').def.beispiel(i), { day: i, now: T0, key: `p${i}` }).text, /keine Anlageberatung/i);
    const k = ot.render('rivalen.kommentar', REGISTRY.get('rivalen.kommentar').def.beispiel(i), { day: i, now: T0, key: `k${i}` }).text;
    assert.equal(k.split(/(?<=[.!?])\s+/).length, 1, k);
  }
});

test('Rivalen ohne Sprachmodell: Lagebild nennt echte Zahlen, Abstimmung nennt Vorlage und Entscheidung, eigene Stimme je Figur', () => {
  const ot = new OffText();
  const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const lage = REGISTRY.get('rivalen.lagebild').def, abst = REGISTRY.get('rivalen.abstimmung').def;
  for (let i = 0; i < 60; i++) {
    const d = lage.beispiel(i);
    const r = ot.render('rivalen.lagebild', d, { day: i, now: T0 + i * 60_000, key: `rl|${i}` });
    assert.ok(r, `Lagebild #${i}: kein Text`);
    const namen = [d.best?.name, d.worst?.name, d.anlage?.name, d.meldung, d.vorlage?.titel, d.depot?.top?.name].filter(Boolean);
    assert.ok(/\d/.test(r.text) || namen.some((n) => r.text.includes(n)), `Lagebild #${i} ohne Daten: ${r.text}`);
    assert.ok(!FORBID.some((re) => re.test(r.text)), `Lagebild #${i}: ${r.text}`);
    const a = abst.beispiel(i);
    const t = ot.render('rivalen.abstimmung', a, { day: i, now: T0 + i * 60_000, key: `ra|${i}` }).text;
    const T = esc(`„${a.titel}“`);
    const ja = new RegExp(`(Ja zu|[Ff]ür) ${T}|${T} bekommt mein Ja`), nein = new RegExp(`(Nein zu|[Gg]egen) ${T}|${T} bekommt mein Nein`);
    assert.ok(a.ja ? ja.test(t) && !nein.test(t) : nein.test(t) && !ja.test(t), `Abstimmung #${i} (ja=${a.ja}): ${t}`);
    assert.ok(!FORBID.some((re) => re.test(t)), `Abstimmung #${i}: ${t}`);
  }
  // gleiche Lage, andere Figur: die Texte unterscheiden sich (eigene Stimme statt gemeinsamer Schablone)
  const chars = RIVALEN;
  let gleich = 0;
  for (let i = 0; i < 20; i++) {
    const d = lage.beispiel(i);
    const texte = new Set(chars.map((c) => ot.render('rivalen.lagebild', { ...d, char: c }, { day: i, now: T0 + i * 60_000, key: `rlc|${c}|${i}` })?.text));
    if (texte.size < chars.length) gleich++;
  }
  assert.ok(gleich <= 2, `zu oft gleiche Texte für verschiedene Figuren: ${gleich}`);
});

test('Vorprüfung gemeldeter Nachrichten (spMeldungscheck): Wortlaut nennt genau die Einordnung der Musterprüfung, nie „unbedenklich“', async () => {
  const { EINORDNUNG_RE } = await import('./corpus/c-spieler/meldung.js');
  const ot = new OffText();
  const def = REGISTRY.get('spMeldungscheck').def;
  for (let i = 0; i < 300; i++) {
    const d = def.beispiel(i);
    const r = ot.render('spMeldungscheck', d, { key: `mc${i}`, now: T0 });
    assert.ok(r?.text, `Beispiel ${i}: kein Text`);
    assert.match(r.text, EINORDNUNG_RE[d.flag], `${d.flag}: ${r.text}`);
    for (const [f, re] of Object.entries(EINORDNUNG_RE)) if (f !== d.flag && f !== 'offen') assert.doesNotMatch(r.text, re, `${d.flag}: ${r.text}`);
    assert.doesNotMatch(r.text, /unbedenklich/i);
  }
});
