// Gebiet D (Spielerfirma & Admin): alle Zwecke liefern gültige Texte; Varianz-Zielwerte mit fester Beispielmenge;
// besondere Pflichten (Namen, Fragen, Patenttitel, Durchsagen) und die Tageszusammenfassung des Leitstands
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REGISTRY, OffText } from './index.js';
import { checkPurpose, ZIEL } from '../../scripts/offtext-check.mjs';
import { strukturOk, strukturZiel, strukturText } from './struktur.js';
import { collectFacts, summaryTemplate, draftTemplate } from '../opsdesk.js';
import { pressScan, CHECK_FLAGS, checkFlagText } from '../firmai.js';
import { lesefehler } from './check.js';
import { FB_SEKTOR, firmaMitBranche, dice } from './corpus/d-firma/beispiele.js';

const T0 = Date.UTC(2026, 2, 2, 7);
const D = [...REGISTRY].filter(([, r]) => r.area.gebiet === 'D').map(([id]) => id);
const def = (id) => REGISTRY.get(id).def;

test('Gebiet D: alle Zwecke registriert und mit Beispiel-Daten', () => {
  for (const id of ['firmbrief', 'firmbrief.oeffentlich', 'firmcoach', 'firmantwort', 'firminvestor.brief', 'firminvestor', 'firmcallfragen', 'firmkrise', 'firmprojekt',
    'firmproduktname', 'firmpatentname', 'firmanlass', 'firmanlass.folge', 'firmlebenslauf', 'firmgewerkschaft', 'firmzeitung', 'wirtschaftsrat', 'firmmentor.tipp',
    'firmrueckblick', 'firmliga', 'firmliga.saison', 'opsSummary', 'opsDraft', 'firmpressecheck.befund',
    'firmaktionaersbrief', 'firmausblick', 'firmpersonalmeldung', 'firmkrisenerklaerung', 'firmproduktstart', 'firmanalystenfragen', 'firmanalystenfragen.antwort', 'firmhvrede']) assert.ok(D.includes(id), id);
  for (const id of D) assert.equal(typeof def(id).beispiel, 'function', id);
  assert.ok(!D.includes('firmpresseentwurf'), 'Entwurf der Pressemitteilung gehört zu Gebiet C');
});

test('Gebiet D: jeder Zweck liefert gültige Texte (feste Startwerte, keine offenen Platzhalter, keine Prüfungsfehler)', () => {
  const ot = new OffText();
  for (const id of D) {
    const r = checkPurpose(id, 40, { ot, t0: T0 });
    assert.equal(r.ausfall, 0, `${id}: Ausfall`);
    assert.equal(r.pruefung, 0, `${id}: Prüfung ${JSON.stringify(r.issueEx)}`);
    assert.equal(r.inFolge, 0, `${id}: Satz in zwei Texten hintereinander`);
    for (const s of r.samples ?? []) assert.ok(!/[{}<>[\]]|undefined|NaN/.test(s.text), `${id}: ${s.text}`);
  }
});

test('Gebiet D: Varianz- und Satzbau-Zielwerte (500 Beispiele je Zweck, ≥ 90 % verschiedene Sätze, nichts doppelt hintereinander)', () => {
  for (const id of D) {
    const r = checkPurpose(id, 500, { ot: new OffText(), t0: T0 });
    assert.ok(r.distinct >= ZIEL.distinct, `${id}: nur ${(r.distinct * 100).toFixed(1)} % verschiedene Sätze`);
    assert.equal(r.inFolge, 0, id);
    assert.ok(strukturOk(r.struktur, strukturZiel(id)), `${id}: Satzbau – ${strukturText(r.struktur)}`);
    assert.equal(r.ausfall, 0, id);
  }
});

test('Gebiet D: besondere Pflichten einzelner Zwecke', () => {
  const ot = new OffText();
  for (let i = 0; i < 12; i++) {
    const k = ot.render('firmkrise', { kind: 'rueckruf', firma: 'Kiesel Technik AG', branche: 'tech', region: 'nordhafen' }, { day: i, now: T0 });
    assert.match(k.text, /Fehler/, 'Rückruf nennt den Fehler');
    const cv = ot.render('firmlebenslauf', { ...def('firmlebenslauf').beispiel(i), name: 'Merle Voss' }, { day: i, now: T0 });
    assert.ok(cv.text.includes('Merle Voss') && !/\d/.test(cv.text), cv.text);
    const p = ot.render('firmproduktname', { name: 'Projekt Nordlicht', firma: 'Kiesel Technik AG', branche: 'energy', gross: i % 2 === 0 }, { day: i, now: T0 });
    assert.match(p.text, /Projekt Nordlicht/);
    const q = ot.render('firmcallfragen', def('firmcallfragen').beispiel(i), { day: i, now: T0 });
    assert.match(q.text, /\?$/, q.text);
    const pat = ot.render('firmpatentname', { branche: 'pharma' }, { day: i, now: T0 });
    assert.match(pat.text, /^(Verfahren|Vorrichtung|System|Anordnung) /);
    const b = def('firmbrief').beispiel(i);
    assert.ok(ot.render('firmbrief', b, { day: i, now: T0 }).text.includes(b.quartal), 'Brief nennt das Quartal');
    const rat = def('wirtschaftsrat').beispiel(i);
    const t = ot.render('wirtschaftsrat', rat, { day: i, now: T0 }).text;
    for (const m of rat.mitglieder) assert.ok(t.includes(m.name), `${m.name} fehlt im Protokoll`);
  }
});

test('Vorprüfung der Pressemitteilungen ohne Sprachmodell: Muster, Kennwort und Begründung', () => {
  const faelle = [
    ['Neue Werkstatt eröffnet', 'Unsere Teams arbeiten ab sofort in einer hellen, neuen Werkstatt am Hafen.', 'ok'],
    ['Gute Zeiten für Aktionäre', 'Unsere Aktie hat Potenzial, Anleger sollten jetzt einsteigen.', 'kursaussage'],
    ['Ausblick auf das Jahr', 'Der Gewinn wird im nächsten Jahr deutlich steigen, wir werden kräftig wachsen.', 'prognose'],
    ['SUPER ANGEBOT', 'JETZT BESTELLEN!!! GRATIS VERSAND FÜR ALLE KUNDEN HEUTE', 'unpassend'],
    ['Produktstart', 'Unser neues Produkt Kursbuch für Schulen ist ab sofort im Handel erhältlich.', 'ok'],
  ];
  const ot = new OffText();
  const WORT = { ok: /unbedenklich|Bedenken|beanstanden|In Ordnung/i, kursaussage: /Kursaussage/, prognose: /Prognose/, unpassend: /unpassend/i };
  for (const [titel, text, flag] of faelle) {
    const sc = pressScan(titel, text);
    assert.equal(sc.flag, flag, `${titel}: ${JSON.stringify(sc)}`);
    assert.ok(flag === 'ok' ? sc.merkmale.length === 0 : sc.merkmale.length >= 1);
    const vs = new Set();
    for (let i = 0; i < 8; i++) {
      const r = ot.render('firmpressecheck.befund', { flag: sc.flag, firma: 'Möwenkamp Werke AG', merkmale: sc.merkmale }, { key: `${titel}|${i}`, day: i, now: T0 });
      assert.match(r.text, WORT[flag], r.text);
      if (flag !== 'ok') for (const f of Object.keys(CHECK_FLAGS)) if (f !== flag && f !== 'ok') assert.ok(!WORT[f].test(r.text), `${flag} nennt auch ${f}: ${r.text}`);
      assert.match(r.text, /Möwenkamp Werke AG/);
      assert.ok(r.text.length <= 200 && !/[{}<>[\]]|undefined/.test(r.text), r.text);
      assert.ok(!r.text.includes(text.slice(0, 20)), 'zitiert die Mitteilung nicht');
      assert.ok(checkFlagText(`${flag}: ${r.text}`), 'gleiche Form wie die Antwort des Modells');
      vs.add(r.text);
    }
    assert.ok(vs.size >= 5, `${flag}: nur ${vs.size} Fassungen`);
  }
});

test('Gebiet D: Durchsagen – Anlass, Stichpunkte wörtlich, höchstens 300 Zeichen', () => {
  const ot = new OffText();
  const base = { season: 3, ende: '17. März', idx: '10.250', idxCh: '+1,2 %', top: 'Alpha Werke', topCh: '+10,0 %', low: 'Beta Bau', lowCh: '−5,0 %' };
  for (let i = 0; i < 15; i++) {
    const w = ot.render('opsDraft', { ...base, kind: 'wartung', note: 'Neustart um 20 Uhr' }, { day: i, now: T0 });
    assert.ok(w.text.includes('Neustart um 20 Uhr') && w.text.length <= 300, w.text);
    assert.match(ot.render('opsDraft', { ...base, kind: 'saison', note: '' }, { day: i, now: T0 }).text, /Saison 3 endet am 17\. März/);
    assert.match(ot.render('opsDraft', { ...base, kind: 'markt', note: '' }, { day: i, now: T0 }).text, /Alpha Werke.*Beta Bau.*nur im Spiel/s);
    assert.match(ot.render('opsDraft', { ...base, kind: 'neuerung', note: 'Die Börsenzeitung zeigt jetzt Firmenporträts' }, { day: i, now: T0 }).text, /Firmenporträts/);
  }
});

/** kleine Spielwelt für collectFacts mit allen Quellen (Handel, Feeds, Infomonitore, Fehler) */
function world(now, o = {}) {
  const players = new Map([
    ['p:1', { id: 'p:1', name: 'Anna', lastSeen: now - 1000, joined: now - 10 * 86_400_000 }],
    ['p:2', { id: 'p:2', name: 'Skripto', lastSeen: now - 5000, joined: now - 3600_000 }],
    ['r:1', { id: 'r:1', name: 'Rivale', rival: { char: 'x' }, lastSeen: now, joined: now }],
  ]);
  const stocks = [{ symbol: 'AAA', name: 'Alpha Werke', kind: 'stock', last: 110, prevClose: 100 }, { symbol: 'BBB', name: 'Beta Bau', kind: 'stock', last: 95, prevClose: 100 }];
  return {
    players, day: 12, season: { n: 3, endsAt: now + 5 * 86_400_000, scenario: { title: 'Normal' } }, market: { phase: 'closed' }, cases: [],
    isOnline: (id) => id === 'p:1', listed: () => stocks, index: () => ({ value: 10_250, change: 1.2 }),
    econ: { publicMacro: () => ({ rate: 2.5, inflation: o.inflation ?? 2.1, gdp: 0.8, unemployment: 5.2 }) },
    diag: { day: { vol: { spieler: 1_250_000, rivale: 3_000_000, mm: 9_000_000 }, flows: { trade: { n: 87 } } },
      feedStats: { a: { lastAt: now - 1000, failStreak: 0, lastFreshAt: now - 2000 }, b: { lastAt: now - 1000, failStreak: o.feedFail ?? 0, lastFreshAt: now - 2000 } },
      st: { clientErr: { x: { at: now - 100 } }, http: { '/api/x': { e5: 2 } } } },
    eink: { diag: () => ({ devices: 3, active24h: 2, blocked: 0, akku: { medianTage: 41 } }) },
  };
}

test('Leitstand: Tageszusammenfassung ohne Modell – Kennzahlen, Gewichtung, Absätze', () => {
  const now = Date.UTC(2026, 2, 12, 17, 30);
  const guard = { view: (p) => (p.name === 'Skripto' ? { score: 80, level: 'verdacht' } : null) };
  const f = collectFacts({ game: world(now, { feedFail: 4 }), guard, metrics: { tickMs: 14, tickErrors: 3 }, memoryMb: 180, now });
  assert.deepEqual(f.trade, { fills: 87, volPlayers: 1_250_000, volTotal: 6_625_000 });
  assert.deepEqual(f.feeds, { n: 2, failing: 1, stale: 0 });
  assert.equal(f.eink.devices, 3);
  assert.deepEqual(f.errors, { client24: 1, http5xx: 2 });
  f.tech.llm = { configured: false, breakerOpen: false, ok: 0, fallback: 0 };
  const s = summaryTemplate(f);
  assert.equal(s.by, 'vorlage');
  assert.equal(s.offline, true, 'Wortlaut aus der Offline-Textmaschine');
  assert.match(s.title, /3 Punkte brauchen Aufmerksamkeit: .*Technik/, 'Titel: feste Zeile mit den Bereichen');
  const paras = s.text.split('\n\n');
  assert.ok(paras.length >= 4, s.text);
  // Alarm (Spieltakt) vor den Warnungen, Warnungen vor den Absätzen zu Spielern und Technik
  const iTakt = s.text.search(/Spieltakt|Taktfehler|Takt stolpert/), iBot = s.text.indexOf('Skripto'), iFeed = s.text.search(/Feed/), iSp = s.text.search(/Spieler und Handel|Bei den Spielern|Spieler & Handel|Spielerseite/);
  assert.ok(iTakt >= 0 && iTakt < iBot && iBot < iSp && iFeed < iSp, s.text);
  assert.match(s.text, /Offline-Textmaschine|ohne Modell|nicht angebunden|nicht eingerichtet/);
  assert.match(s.text, /Infomonitor/);
  // ruhiger Tag: keine Warnung im Titel, kein Warnungsabsatz
  const calm = collectFacts({ game: world(now), metrics: { tickMs: 14 }, memoryMb: 180, now });
  calm.tech.llm = { configured: true, breakerOpen: false, ok: 40, fallback: 2 };
  const c = summaryTemplate(calm);
  assert.doesNotMatch(c.title, /Aufmerksamkeit|Alarm/);
  assert.match(c.text, /40/);
  // Vorschau ohne Gedächtnis: gleicher Stand → gleicher Text
  assert.equal(summaryTemplate(calm, { preview: true }).text, summaryTemplate(calm, { preview: true }).text);
  // Durchsage aus dem Leitstand
  const d = draftTemplate('markt', 'Morgen ist Feiertag', calm);
  assert.match(d, /Alpha Werke.*Beta Bau.*Morgen ist Feiertag.*nur im Spiel|Alpha Werke.*Beta Bau.*nur im Spiel/s);
  assert.ok(d.includes('Morgen ist Feiertag'));
});

// ---------------------------------------------------------------- Lektorat: Lesefehler und passende Beispielfirmen
test('Gebiet D: keine Lesefehler (Schrägstrich-Formen, Bindestrich-Minus, Eins mit Mehrzahl, doppelte Wortfolgen, zwei Gedankenstriche)', () => {
  const ot = new OffText();
  for (const id of D) {
    const r = checkPurpose(id, 40, { ot, t0: T0, show: 40 });
    for (const s of r.samples) {
      assert.equal(lesefehler(s.text), null, `${id}: ${s.text}`);
      if (s.title) assert.equal(lesefehler(s.title), null, `${id} (Titel): ${s.title}`);
    }
  }
});

test('Gebiet D: Beispielfirmen tragen einen Namen, der zur Branche passt (keine „Pharma“ als Bank)', () => {
  const fremd = (branche) => Object.entries(FB_SEKTOR).filter(([k]) => k !== branche).flatMap(([, v]) => v).filter((w) => !(FB_SEKTOR[branche] ?? []).includes(w));
  for (let i = 0; i < 300; i++) {
    const { firma, branche } = firmaMitBranche(dice(i, 'name'));
    const wort = firma.split(' ')[1];
    assert.ok(!fremd(branche).includes(wort), `${firma} als ${branche}`);
  }
  // Beispiele aller Zwecke: Firma mit Branche → Namenswort aus dieser Branche oder neutral
  for (const id of D) {
    for (let i = 0; i < 20; i++) {
      const b = def(id).beispiel(i);
      if (!b?.firma || !b?.branche || !FB_SEKTOR[b.branche]) continue;
      assert.ok(!fremd(b.branche).includes(String(b.firma).split(' ')[1]), `${id}: ${b.firma} als ${b.branche}`);
    }
  }
});

test('Gebiet D: Leitstand zählt mit ausgeschriebener Eins und ohne „0 Fehlerarten“', () => {
  const ot = new OffText();
  const b = { ...def('opsSummary').beispiel(3), warn: ['bots'], alarm: [] };
  b.bots = { suspects: [{ name: 'HändlerOst', score: 80 }], suspectCount: 1, notable: 0 };
  b.errors = { client24: 0, http5xx: 4 };
  b.players = { ...b.players, online: 1 };
  for (let i = 0; i < 20; i++) {
    const t = ot.render('opsSummary', b, { day: i, now: T0 }).text;
    assert.doesNotMatch(t, /\b1 Warnungen|\b0 Fehlerarten|\b1 Spieler (?:sind|waren)|\b1 weitere/, t);
  }
});
