// Gebiet B (Politik & Volk): alle Zwecke liefern gültige Texte; Varianz-Zielwerte mit fester Beispielmenge;
// Schalter „Sprachmodell aus – nur Offline-Texte“
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REGISTRY, OffText } from './index.js';
import { checkPurpose, ZIEL } from '../../scripts/offtext-check.mjs';
import { strukturOk, strukturZiel, strukturText } from './struktur.js';
import { LlmHub } from '../llmhub.js';
import { parteiArtikel, parteiNomen } from './corpus/b-politik/parteien.js';
import { programTpl, offlineDraftPlan, validateDraft } from '../polai.js';
import { SECTOR_PHRASE } from '../world.js';
import { letterKind, letterTopics } from '../letters.js';

const T0 = Date.UTC(2026, 2, 2, 7);
const B = [...REGISTRY].filter(([, r]) => r.area.gebiet === 'B').map(([id]) => id);

/** Varianzziel (≥ 90 % verschiedene Sätze, 0 Wiederholungen in Folge) gilt für alle Zwecke in Gebiet B – Stand siehe docs/OFFLINE-TEXTE.md */
const VARIANZ = B;

test('Gebiet B: alle Zwecke registriert und mit Beispiel-Daten', () => {
  assert.ok(B.length >= 25, `nur ${B.length} Zwecke`);
  for (const id of B) assert.equal(typeof REGISTRY.get(id).def.beispiel, 'function', id);
});

test('Gebiet B: jeder Zweck liefert gültige Texte (feste Startwerte, keine offenen Platzhalter, keine Prüfungsfehler)', () => {
  const ot = new OffText();
  for (const id of B) {
    const r = checkPurpose(id, 40, { ot, t0: T0 });
    assert.equal(r.ausfall, 0, `${id}: Ausfall`);
    assert.equal(r.pruefung, 0, `${id}: Prüfung ${JSON.stringify(r.issueEx)}`);
    assert.equal(r.inFolge, 0, `${id}: Satz in zwei Texten hintereinander`);
    for (const s of r.samples ?? []) assert.ok(!/[{}<>[\]]|undefined|NaN/.test(s), `${id}: ${s}`);
  }
});

test('Gebiet B: Varianz- und Satzbau-Zielwerte für alle Zwecke (300 Beispiele je Zweck)', () => {
  for (const id of VARIANZ) {
    const r = checkPurpose(id, 300, { ot: new OffText(), t0: T0 });
    assert.ok(r.distinct >= ZIEL.distinct, `${id}: nur ${(r.distinct * 100).toFixed(1)} % verschiedene Sätze`);
    assert.equal(r.inFolge, 0, id);
    assert.ok(strukturOk(r.struktur, strukturZiel(id)), `${id}: Satzbau – ${strukturText(r.struktur)}`);
  }
});

test('Gebiet B: besondere Pflichten einzelner Zwecke', () => {
  const ot = new OffText();
  const buero = ot.render('polBuergerfrage.buero', { name: 'Tamara Okafor', thema: 'die Energiepreise' }, { day: 1, now: T0 });
  assert.match(buero.text, /^Das Büro von Tamara Okafor/);
  assert.ok(!/\d/.test(buero.text));
  for (let i = 0; i < 8; i++) {
    const f = ot.render('polBuergerfrage.frage', { thema: ['haushalt', 'arbeit', 'energie', 'pflege', 'netz', 'sicherheit', 'preise', 'vorlage'][i], titel: 'Pflegereform' }, { day: i, now: T0 });
    assert.match(f.text, /\?/);
  }
  const k = ot.render('polWahlkampf.kundgebung', { name: 'Ilka Brandvold', rolle: 'Spitzenkandidat/in der GA', short: 'GA', ort: 'Lindenhall', thema: 'die Preise', haltung: 'Wir entlasten gezielt.' }, { day: 2, now: T0 });
  assert.match(k.text, /Brandvold/);
  const p = ot.render('popProtest.meldung', { gruppe: 'arbeit', branche: 'Chemie' }, { day: 3, now: T0 });
  assert.ok(p.speaker && p.role && p.demands.length === 2 && p.quote && p.city);
  assert.match(p.text, /Gewerkschaftsbund Wiborien/);
  const s = ot.render('popVoices.stimme', { gruppe: 'rente', anlass: 'inflation' }, { day: 3, now: T0 });
  assert.match(s.who, /^.+ aus .+$/);
  const poll = ot.render('popPolls', { ...REGISTRY.get('popPolls').def.beispiel(1), phase: 'start' }, { day: 4, now: T0 });
  assert.match(poll.text, /Auftakt des Wahlkampfs/);
  // Reden tragen die Handschrift der Partei; Misstrauensvotum und Erwiderung nennen die Parteien mit Artikel
  const mv = ot.render('stagePolitics.misstrauen', { zustimmung: 31, krise: true, alternative: ['SUW', 'GA'], regierung: ['WVP'], partei: 'SUW' }, { day: 5, now: T0 });
  assert.match(mv.text, /SUW und (?:der|die) GA/);
  assert.match(mv.text, /31 %/);
  const er = ot.render('stagePolitics.erwiderung', { umgesetzt: 0, gesamt: 4, regierung: ['WVP'], opposition: ['SUW'], partei: 'WVP' }, { day: 5, now: T0 });
  assert.match(er.text, /4 Vorhaben/);
  const lb = ot.render('expLetters.grund', { stark: true, lang: false, themen: ['Zinsen', 'Regierung'], typ: 'frage' }, { day: 6, now: T0 });
  assert.ok(lb.text.length <= 120);
});

test('Gebiet B: Koalitionsvertrag offline – alle Vorhaben, Parteien, nur echte Zahlen, abwechslungsreich', () => {
  const ot = new OffText();
  const d = { parteien: ['WVP', 'SUW'], sitze: 118, gesamt: 200, chef: 'Heike Haberland', kosten: 'mehr',
    vorhaben: [{ titel: 'Pflegereform', gewinner: ['Gesundheit'], verlierer: [] }, { titel: 'Sonderabgabe für Banken', gewinner: [], verlierer: ['Banken'] }] };
  const anf = new Set(), texte = new Set();
  for (let i = 0; i < 24; i++) {
    const r = ot.render('polKoalition.vertrag', d, { key: `v${i}`, day: i, now: T0 + i * 3_600_000 });
    assert.ok(r, `Vertrag ${i}`);
    const t = r.text;
    for (const w of ['„Pflegereform“', '„Sonderabgabe für Banken“', 'WVP', 'SUW']) assert.ok(t.includes(w), `${w} fehlt: ${t}`);
    assert.ok(t.length >= 120 && t.length <= 900, t);
    assert.ok((t.match(/\d+/g) ?? []).every((n) => ['118', '200'].includes(n)), `fremde Zahl: ${t}`);
    assert.ok(!/[{}<>[\]]|undefined|NaN/.test(t), t);
    assert.ok(!/Haushalt kaum|Einnahmen/.test(t) || /kostet|Geld|Ausgaben|finanzieren/.test(t), t);
    anf.add(t.split(/[.:–]/)[0]); texte.add(t);
  }
  assert.ok(anf.size >= 12, `nur ${anf.size} verschiedene Auftakte`);
  assert.equal(texte.size, 24);
  const allein = ot.render('polKoalition.vertrag', { parteien: ['LMP'], sitze: 104, gesamt: 200, vorhaben: [], kosten: 'neutral' }, { key: 'allein', day: 1, now: T0 });
  assert.match(allein.text, /LMP/);
  assert.ok(!/bilden|Partnern? (?!braucht)|Bündnis/.test(allein.text.replace(/ohne Partner|keinen Partner|Ganz ohne Partner|Partnern braucht es nicht/g, '')), allein.text);
});

test('Gebiet B: Gesetzesvorschlag aus den Nachrichten ohne Sprachmodell – Regeln, Titel, Begründung ohne Zitat', () => {
  const ot = new OffText();
  const faelle = [
    ['Autobauer kündigt massiven Stellenabbau an', 'foerder', 'auto', ['Autobauer', 'massiv']],
    ['Datenleck bei großer Bank: Aufsicht ermittelt', 'regul', 'banks', ['Datenleck', 'ermittelt']],
    ['Hersteller von Solarmodulen plant Ausbau', 'gruen', 'energy', ['Hersteller', 'Solarmodul']],
    ['Regierung eines Nachbarlandes plant neue Regeln für Rechenzentren', 'regul', 'tech', ['Nachbarland', 'Rechenzentr']],
  ];
  for (const [t, bau, sek, eigen] of faelle) {
    const plan = offlineDraftPlan(t);
    assert.equal(plan?.baustein, bau, t);
    assert.equal(plan.branche, sek, t);
    const titel = new Set();
    for (let i = 0; i < 6; i++) {
      const r = ot.render('polVorlage.entwurf', plan, { key: `${t}|${i}`, day: i, now: T0 });
      assert.ok(r?.title && r.title.endsWith(SECTOR_PHRASE[sek]), `${t}: ${r?.title}`);
      assert.ok(!/\d/.test(r.title + r.text), r.text);
      assert.ok(!r.text.includes(t));
      for (const w of eigen) assert.ok(!r.text.includes(w), `Schlagzeile zitiert („${w}“): ${r.text}`);
      const v = validateDraft({ titel: r.title, begruendung: r.text, baustein: bau, branche: sek, staerke: 'klein' }, JSON.stringify({ meldung: t }));
      assert.equal(typeof v, 'object', `${t}: ${v}`);
      titel.add(r.title);
    }
    assert.ok(titel.size >= 3, `${t}: nur ${titel.size} Titel`);
  }
  assert.equal(offlineDraftPlan('Ölkonzern meldet Rekordgewinn'), null, 'ohne Branche kein Vorschlag');
  assert.equal(offlineDraftPlan('Fußballverein gewinnt das Pokalfinale'), null, 'ohne Stichwort kein Vorschlag');
});

test('Gebiet B: Parteien mit richtigem Artikel (Programmvorlage, Nomen) und Leserbrief-Erkennung', () => {
  assert.equal(parteiArtikel('Bürgerbund'), 'der');
  assert.equal(parteiArtikel('Grüne Allianz'), 'die');
  assert.equal(parteiArtikel('Bündnis Nord'), 'das');
  assert.match(programTpl({ name: 'Bürgerbund', short: 'BB', pos: { markt: 0.4, staat: -0.2, oeko: 0 } }), /^Der Bürgerbund \(BB\)/);
  assert.match(programTpl({ name: 'Grüne Allianz', short: 'GA', pos: { oeko: 0.6 } }), /^Die Grüne Allianz \(GA\)/);
  assert.ok(parteiNomen('BB'));
  assert.equal(letterKind('Warum steigen die Zinsen? Wer erklärt das?'), 'frage');
  assert.equal(letterKind('Das ist ein SKANDAL! Unglaublich!'), 'empoert');
  assert.deepEqual(letterTopics('Die Regierung erhöht die Steuer, die Börse fällt.'), ['Regierung', 'Steuern', 'Börse']);
});

test('Schalter „nur offline“: keine Anfragen ans Modell, Status zeigt den Schalter und die Offline-Zählung', async () => {
  const cfg = { llmOffline: true };
  const hub = new LlmHub(() => cfg, () => T0);
  let calls = 0;
  hub.setBackend({ chat: async () => { calls++; return '{"text":"x"}'; }, analyze: async () => { calls++; return { score: 1 }; } });
  hub.purpose('popWeek', { label: 'Stimmungsbericht' });
  assert.equal(hub.available, false);
  assert.equal(hub.canAsk('popWeek'), false);
  assert.equal(await hub.ask('popWeek', [{ role: 'user', content: 'x' }], {}), null);
  assert.equal(await hub.askText('popWeek', 'sys', 'user', {}), null);
  assert.equal(await hub.analyze('t', 'd', {}), null);
  assert.equal(calls, 0);
  const ot = new OffText();
  ot.render('popWeek', REGISTRY.get('popWeek').def.beispiel(1), { day: 1, now: T0 });
  hub.offStats = (n) => ot.stats(n);
  const st = hub.status();
  assert.equal(st.offline, true);
  assert.equal(st.purposes.find((x) => x.name === 'popWeek').off.n, 1);
  cfg.llmOffline = false;
  assert.equal(hub.available, true);
});
