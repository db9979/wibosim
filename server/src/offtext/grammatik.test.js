// Offline-Texte: Grammatikschicht (Beugung nach Fall), erzählte Zahlen, Satzbau-Maße, Eröffnungs-Malus und Gedächtnis
// je Spieler. Siehe docs/OFFLINE-TEXTE.md, Abschnitt „Grammatik und Zahlen“.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beuge, genus, nomenForm, fall, anteilWort, faktorWort, ungefaehr, ordnung, reihenFakten, rang, FILTERS } from './de.js';
import { Session, rng, Memory, PlayerMemory, PLAYER_SENT, PLAYER_OPEN, MAX_PLAYERS, openHash, OPEN_PENALTY } from './engine.js';
import { grammarIssue, textIssue } from './check.js';
import { struktur, strukturOk, ZIEL_STRUKTUR, EROEFFNUNG_FREI, strukturZiel } from './struktur.js';
import { OffText, REGISTRY } from './index.js';

// ---------------------------------------------------------------- Beugung: [Nominativ, Fall, erwartet]
const BEUGUNG = [
  // bestimmter Artikel, maskulin
  ['der Vergleich', 'akk', 'den Vergleich'], ['der Vergleich', 'dat', 'dem Vergleich'], ['der Vergleich', 'gen', 'des Vergleichs'],
  ['der Vergleich im Modus Scalping', 'akk', 'den Vergleich im Modus Scalping'], ['der Plan', 'gen', 'des Plans'],
  ['der Markt', 'dat', 'dem Markt'], ['der Markt', 'gen', 'des Markts'], ['der Vorstand', 'akk', 'den Vorstand'],
  ['der Fonds', 'gen', 'des Fonds'], ['der Index', 'gen', 'des Index'], ['der Bonus', 'gen', 'des Bonus'],
  // schwache Maskulina und Sonderfälle
  ['der Kunde', 'akk', 'den Kunden'], ['der Kunde', 'dat', 'dem Kunden'], ['der Kunde', 'gen', 'des Kunden'],
  ['der Name', 'gen', 'des Namens'], ['der Name', 'akk', 'den Namen'], ['der Kollege', 'dat', 'dem Kollegen'],
  ['der Präsident', 'akk', 'den Präsidenten'], ['der Analyst', 'dat', 'dem Analysten'], ['der Gedanke', 'gen', 'des Gedankens'],
  // feminin
  ['die Regierung', 'akk', 'die Regierung'], ['die Regierung', 'dat', 'der Regierung'], ['die Regierung', 'gen', 'der Regierung'],
  ['die Börse', 'dat', 'der Börse'], ['die Zentralbank', 'gen', 'der Zentralbank'], ['die Wirtschaft', 'dat', 'der Wirtschaft'],
  // neutral
  ['das Bündnis', 'dat', 'dem Bündnis'], ['das Bündnis', 'gen', 'des Bündnisses'], ['das Bündnis', 'akk', 'das Bündnis'],
  ['das Ministerium', 'dat', 'dem Ministerium'], ['das Ministerium', 'gen', 'des Ministeriums'], ['das Unternehmen', 'gen', 'des Unternehmens'],
  ['das Ergebnis', 'gen', 'des Ergebnisses'], ['das Quartal', 'dat', 'dem Quartal'],
  // Plural
  ['die Anleger', 'dat', 'den Anlegern'], ['die Anleger', 'akk', 'die Anleger'], ['die Anleger', 'gen', 'der Anleger'],
  ['die Händler', 'dat', 'den Händlern'], ['die Parteien', 'dat', 'den Parteien'], ['die Märkte', 'dat', 'den Märkten'],
  // unbestimmter Artikel
  ['ein Plan', 'akk', 'einen Plan'], ['ein Plan', 'dat', 'einem Plan'], ['ein Plan', 'gen', 'eines Plans'],
  ['eine Regel', 'dat', 'einer Regel'], ['eine Regel', 'akk', 'eine Regel'], ['eine Regel', 'gen', 'einer Regel'],
  ['ein Gesetz', 'dat', 'einem Gesetz'], ['ein Gesetz', 'gen', 'eines Gesetzes'], ['ein Gesetz', 'akk', 'ein Gesetz'],
  ['ein Kunde', 'akk', 'einen Kunden'], ['kein Schritt', 'akk', 'keinen Schritt'], ['keine Antwort', 'dat', 'keiner Antwort'],
  // Possessiv- und Demonstrativ-Begleiter
  ['unser Fonds', 'gen', 'unseres Fonds'], ['unser Fonds', 'dat', 'unserem Fonds'], ['unsere Firma', 'dat', 'unserer Firma'],
  ['ihr Vorschlag', 'akk', 'ihren Vorschlag'], ['sein Depot', 'dat', 'seinem Depot'], ['mein Antrag', 'akk', 'meinen Antrag'],
  ['dieser Schritt', 'akk', 'diesen Schritt'], ['dieser Schritt', 'dat', 'diesem Schritt'], ['diese Woche', 'dat', 'dieser Woche'],
  ['dieses Quartal', 'gen', 'dieses Quartals'], ['jeder Händler', 'dat', 'jedem Händler'], ['jede Partei', 'akk', 'jede Partei'],
  // Adjektive
  ['der neue Plan', 'akk', 'den neuen Plan'], ['der neue Plan', 'dat', 'dem neuen Plan'], ['die neue Regel', 'dat', 'der neuen Regel'],
  ['das neue Gesetz', 'gen', 'des neuen Gesetzes'], ['ein neuer Plan', 'akk', 'einen neuen Plan'], ['ein neuer Plan', 'dat', 'einem neuen Plan'],
  ['eine neue Regel', 'dat', 'einer neuen Regel'], ['ein neues Gesetz', 'dat', 'einem neuen Gesetz'], ['ein neues Gesetz', 'akk', 'ein neues Gesetz'],
  ['hohe Preise', 'dat', 'hohen Preisen'], ['hohe Preise', 'akk', 'hohe Preise'], ['die großen Händler', 'dat', 'den großen Händlern'],
  ['ein schlanker Staat', 'akk', 'einen schlanken Staat'], ['ein schlanker Staat', 'dat', 'einem schlanken Staat'],
  ['der zuständige Ausschuss', 'dat', 'dem zuständigen Ausschuss'], ['unser wichtigster Kunde', 'akk', 'unseren wichtigsten Kunden'],
  // Nominativ bleibt, Fremdes bleibt unverändert
  ['der Vergleich', 'nom', 'der Vergleich'], ['die Anleger', 'nom', 'die Anleger'],
  ['Nordlicht Werke AG', 'dat', 'Nordlicht Werke AG'], ['Hafenkapital', 'akk', 'Hafenkapital'], ['das ärgert', 'akk', 'das ärgert'],
  ['der Regierung', 'akk', 'der Regierung'], ['die Nordlicht Werke AG', 'dat', 'der Nordlicht Werke AG'],
  ['die Fjordtal Energie AG', 'gen', 'der Fjordtal Energie AG'], ['der Fonds Hafenkapital', 'akk', 'den Fonds Hafenkapital'],
  ['der Fonds Hafenkapital', 'dat', 'dem Fonds Hafenkapital'],
];

test('Grammatik: mindestens 80 Beugungsfälle', () => {
  assert.ok(BEUGUNG.length >= 80, `nur ${BEUGUNG.length} Fälle`);
  const fehler = [];
  for (const [x, k, soll] of BEUGUNG) { const ist = beuge(x, k); if (ist !== soll) fehler.push(`${x} (${k}): „${ist}“ statt „${soll}“`); }
  assert.deepEqual(fehler, []);
});

test('Grammatik: Genus aus Lexikon und Endungen, Nomenformen', () => {
  assert.equal(genus('Regierung'), 'f');
  assert.equal(genus('Ministerium'), 'n');
  assert.equal(genus('Vorstand'), 'm');
  assert.equal(genus('Finanzministerium'), 'n');
  assert.equal(genus('Wirtschaftsrat'), 'm');
  assert.equal(nomenForm('Kunde', 'm', 'gen'), 'Kunden');
  assert.equal(nomenForm('Anleger', 'pl', 'dat'), 'Anlegern');
  assert.equal(nomenForm('Parteien', 'pl', 'dat'), 'Parteien');
});

test('Grammatik: Regelsyntax <regel:kasus> und {pfad|kasus}', () => {
  const rules = {
    wer: ['der Vergleich im Modus {modus}'],
    a: ['Sie gewinnt <wer:akk>.'], b: ['Mit <wer:dat> endet der Tag.'], c: ['Wegen <wer:gen> bleibt es ruhig.'], d: ['<wer> endet.'],
    e: ['Mit {gruppe|dat} reden.'], f: ['Für {gruppe|akk} gilt das.'],
  };
  const s = new Session({ rules: (n) => rules[n], v: { modus: 'Scalping', gruppe: 'die jungen Anleger' }, rand: rng(1), memo: null, where: 't' });
  assert.equal(s.rule('a'), 'Sie gewinnt den Vergleich im Modus Scalping.');
  assert.equal(s.rule('b'), 'Mit dem Vergleich im Modus Scalping endet der Tag.');
  assert.equal(s.rule('c'), 'Wegen des Vergleichs im Modus Scalping bleibt es ruhig.');
  assert.equal(s.rule('d'), 'der Vergleich im Modus Scalping endet.');
  assert.equal(s.rule('e'), 'Mit den jungen Anlegern reden.');
  assert.equal(s.rule('f'), 'Für die jungen Anleger gilt das.');
  // Objekte mit Fallformen ({nom, dat, …}) wie bisher
  assert.equal(fall({ nom: 'die BB', dat: 'der BB' }, 'dat'), 'der BB');
  // Text ohne Artikel am Anfang bleibt, wie er ist (abwärtskompatibel)
  assert.equal(fall('Hafenkapital', 'dat'), 'Hafenkapital');
});

test('Grammatik: Prüfung erkennt falsche Artikel nach Präpositionen und Subjekt im Akkusativ', () => {
  const schlecht = ['Wir sprechen mit die Anleger.', 'Das kam von das Bündnis.', 'Er hält mit einen schlanken Staat.', 'Es spricht für der BB.',
    'Das gilt gegen dem Vorstand.', 'Er stimmt ohne einer Mehrheit zu.', 'Den Vergleich im Modus Scalping endet heute.', 'Das geht bei die Händler.',
    'Er handelt seit das Quartal.', 'Wir reden über die Lage, die die Lage ist.'.replace(/, die die Lage ist/, '') + ' Er kommt aus das Haus.'];
  for (const t of schlecht) assert.ok(grammarIssue(t), `nicht erkannt: ${t}`);
  const gut = ['Wir sprechen mit den Anlegern.', 'Das kam von dem Bündnis.', 'Er spricht für die BB.', 'Der Vergleich endet heute.',
    'Mit der Regierung spricht er.', 'Die Firma, die die Zahlen meldet, wächst.', 'Von Die Ostwinde kommt nichts.', 'Für den Fonds gilt das.',
    'Den Kurs kommentieren wir nicht.', 'Den Ausblick haben wir angehoben.', 'Seit dem Quartal läuft es.'];
  for (const t of gut) assert.equal(grammarIssue(t), null, `fälschlich erkannt: ${t}`);
  assert.match(textIssue('Wir sprechen mit die Anleger über den Markt.') ?? '', /Grammatik/);
});

test('Zahlen erzählen: Anteile, Faktoren, Rundung, Ordnungszahlen', () => {
  assert.equal(anteilWort(0.19), 'knapp ein Fünftel');
  assert.equal(anteilWort(0.2), 'etwa ein Fünftel');
  assert.equal(anteilWort(0.34), 'etwa ein Drittel');
  assert.equal(anteilWort(0.55), 'gut die Hälfte');
  assert.equal(anteilWort(0.74), 'etwa drei Viertel');
  assert.equal(anteilWort(0.02), 'ein kleiner Bruchteil');
  assert.equal(anteilWort(0.99), 'fast alles');
  assert.equal(faktorWort(2.1), 'gut doppelt so viel');
  assert.equal(faktorWort(1.85), 'knapp doppelt so viel');
  assert.equal(faktorWort(1.97), 'etwa doppelt so viel');
  assert.equal(faktorWort(3), 'etwa dreimal so viel');
  assert.equal(faktorWort(0.5), 'etwa halb so viel');
  assert.equal(faktorWort(1), 'etwa genauso viel');
  assert.equal(faktorWort(1.33), 'etwa ein Drittel mehr');
  assert.equal(faktorWort(0.75), 'etwa ein Viertel weniger');
  assert.equal(faktorWort(0.33, 'so hoch'), 'nur etwa ein Drittel so hoch');
  assert.equal(ungefaehr(2.87, '%'), 'knapp 3 %');
  assert.equal(ungefaehr(3.02, '%'), 'rund 3 %');
  assert.equal(ungefaehr(3.3), 'gut 3');
  assert.equal(ungefaehr(1234), 'gut 1.200');
  assert.equal(ungefaehr(-2.9, '%'), 'knapp −3 %');
  assert.equal(ordnung(3), 'dritten');
  assert.equal(ordnung(15), '15.');
  assert.equal(FILTERS.anteil(0.34), 'etwa ein Drittel');
  assert.equal(FILTERS.rund(2.87, '%'), 'knapp 3 %');
});

test('Zahlen erzählen: Fakten einer Zeitreihe und Rang', () => {
  const steigend = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
  const f = reihenFakten(steigend);
  assert.equal(f.hochTage, 10);
  assert.equal(f.allzeitHoch, 1);
  assert.equal(f.serie, 10);
  assert.equal(f.abstandRekord, 0);
  assert.equal(f.vergleichVorperiode, Math.round((20 / 15 - 1) * 1000) / 10);
  const g = reihenFakten([100, 120, 110, 105, 104, 90]);
  assert.equal(g.tiefTage, 5);
  assert.equal(g.hochTage, 0);
  assert.equal(g.serie, -4);
  assert.equal(g.abstandRekord, -25);
  assert.equal(g.schlechtSeit, 4, 'größter Tagesverlust seit 4 Werten');
  // aktueller Wert getrennt übergeben, Objekte {v} und Paare [t, v] erlaubt
  assert.equal(reihenFakten([{ v: 1 }, [0, 2], 3], 4).serie, 3);
  assert.deepEqual(reihenFakten([5]).n, 1);
  assert.deepEqual(rang(7, [3, 9, 7, 1]), { rang: 2, von: 4 });
  assert.deepEqual(rang(1, [3, 9, 7, 1], false), { rang: 1, von: 4 });
});

test('Zahlen erzählen: Reihen in den Daten werden zu Fakten ({fakten.name.…}) und gelten als bekannte Zahlen', () => {
  const ot = new OffText();
  const id = 'pressPaper.markt';
  const d = REGISTRY.get(id).def.beispiel(3);
  d.reihen = { wibo: [900, 950, 980, 1000, 1010, 1020, 1030, 1040, 1050, 1060, 1070, 1080] };
  let mit = 0;
  for (let i = 0; i < 40; i++) {
    const r = ot.render(id, { ...d, i }, { day: i, now: Date.UTC(2026, 2, 2, 7) + i * 3600e3 });
    assert.ok(r, 'Text erwartet');
    if (/Hoch|höchst|Rekord|Folge/.test(r.text)) mit++;
  }
  assert.ok(mit > 0, 'Fakten aus der Reihe sollten wenigstens manchmal erscheinen');
});

// ---------------------------------------------------------------- Satzbau
test('Satzbau: Maße für Eröffnung, Satzanfänge, Rhythmus und Nähe', () => {
  const gleich = Array.from({ length: 20 }, (_, i) => `Der Markt steigt heute um ${i} Punkte. Der Markt bleibt fest. Der Markt schließt hoch.`);
  const s = struktur(gleich);
  assert.ok(s.eroeffnung > 0.9);
  assert.ok(s.anfaenge < 0.2);
  assert.ok(s.anfangDoppelt > 0.9);
  assert.equal(strukturOk(s), false);
  const bunt = Array.from({ length: 20 }, (_, i) => `${['Heute', 'Am Morgen', 'Nach dem Start', 'Zum Schluss', 'Mittags'][i % 5]} ${['steigt', 'fällt', 'pendelt', 'schwankt'][i % 4]} der Index Nummer ${i}. ` +
    `${['Händler', 'Anleger', 'Fonds', 'Banken', 'Makler', 'Sparer', 'Analysten'][i % 7]} sehen das ${['gelassen', 'kritisch', 'nüchtern'][i % 3]} am Tag ${i}.`);
  const b = struktur(bunt);
  assert.ok(b.eroeffnung <= ZIEL_STRUKTUR.eroeffnung, `Eröffnung ${b.eroeffnung}`);
  assert.ok(b.anfaenge >= ZIEL_STRUKTUR.anfaenge, `Anfänge ${b.anfaenge}`);
  assert.ok(struktur(['Der Markt ist fest, und der Markt bleibt fest.']).wortnah > 0);
  assert.equal(strukturZiel('spFondsbrief').eroeffnung, 1);
  assert.equal(strukturZiel('popPolls').eroeffnung, ZIEL_STRUKTUR.eroeffnung);
  for (const id of EROEFFNUNG_FREI) assert.ok(REGISTRY.has(id), `${id} ist kein Zweck`);
});

test('Satzbau: Eröffnungs-Malus meidet kürzlich verwendete Einstiege', () => {
  const rules = { text: ['Der Markt steigt kräftig.', 'Heute geht es aufwärts.', 'Am Morgen ziehen die Kurse an.'] };
  const opens = new Set([openHash('Der Markt steigt kräftig.'), openHash('Heute geht es aufwärts.')]);
  let a = 0;
  for (let i = 0; i < 200; i++) {
    const s = new Session({ rules: (n) => rules[n], v: {}, rand: rng(i), memo: null, where: 't', opens });
    s.track = true;
    if (s.rule('text').startsWith('Am Morgen')) a++;
  }
  // ohne Malus käme jede Alternative in einem Drittel der Fälle; mit Malus (Gewicht 0,05) in gut 90 % die freie
  assert.ok(a > 160, `freie Eröffnung nur ${a} von 200`);
  assert.ok(OPEN_PENALTY < 0.2);
  // Platzhalter zählen aufgelöst: zwei Einstiege mit verschiedenem Wert sind verschiedene Eröffnungen
  assert.notEqual(openHash('Die BB liegt vorn.'), openHash('Die GA liegt vorn.'));
  // Gedächtnis: Eröffnungen je Zweck werden gemerkt und überstehen das Speichern
  const m = new Memory();
  for (let i = 0; i < 15; i++) m.addOpening('x', i + 1);
  assert.equal(m.openings('x').length, 10);
  assert.deepEqual(new Memory(m.snapshot()).openings('x'), m.openings('x'));
});

// ---------------------------------------------------------------- Gedächtnis je Spieler
test('Spieler-Gedächtnis: meidet Gelesenes, Grenzen, Speichern und Löschen', () => {
  const pm = new PlayerMemory();
  pm.add('p1', ['Das ist ein ganz besonderer Satz für dich.'], 123);
  assert.ok(pm.seen('p1', 'das ist ein ganz besonderer satz für dich'));
  assert.equal(pm.seen('p2', 'das ist ein ganz besonderer satz für dich'), false);
  assert.deepEqual(pm.openings('p1'), [123]);
  // Ringpuffer je Spieler
  for (let i = 0; i < PLAYER_SENT + 50; i++) pm.add('p1', [`Satz Nummer ${'x'.repeat(i % 7)} für den Spieler ${String.fromCharCode(97 + (i % 26))}${i}`], i + 1);
  const snap = pm.snapshot();
  assert.ok(snap.p1.s.split(',').length <= PLAYER_SENT);
  assert.ok(snap.p1.o.split(',').length <= PLAYER_OPEN);
  // Höchstzahl Spieler: wer am längsten nichts gelesen hat, fällt heraus
  for (let i = 0; i < MAX_PLAYERS + 20; i++) pm.add(`q${i}`, ['Ein Satz, der lang genug ist.'], 1);
  assert.equal(pm.size, MAX_PLAYERS);
  assert.equal(pm.has('p1'), false);
  assert.ok(pm.has(`q${MAX_PLAYERS + 19}`));
  assert.ok(pm.forget(`q${MAX_PLAYERS + 19}`));
  assert.equal(pm.has(`q${MAX_PLAYERS + 19}`), false);
  // Größe des gespeicherten Stands bleibt begrenzt (Prüfsummen, base36)
  assert.ok(JSON.stringify(pm.snapshot()).length < MAX_PLAYERS * 200);
});

test('Spieler-Gedächtnis: persönliche Texte wiederholen sich für denselben Spieler seltener, auch nach Neustart', () => {
  const id = 'journal.erklaerung';
  const def = REGISTRY.get(id).def;
  const T0 = Date.UTC(2026, 2, 2, 7);
  const lauf = (ot, pid, von, bis) => {
    const sents = [];
    for (let i = von; i < bis; i++) {
      const r = ot.render(id, def.beispiel(i % 5), { day: i, now: T0 + i * 3600e3, player: pid });
      sents.push(...r.text.split(/(?<=[.!?])\s+/));
    }
    return sents;
  };
  const ot = new OffText();
  lauf(ot, 'spieler-a', 0, 30);
  // Neustart: Stand speichern und laden
  const ot2 = new OffText(JSON.parse(JSON.stringify(ot.snapshot())));
  assert.ok(ot2.players.has('spieler-a'));
  assert.deepEqual(ot2.players.openings('spieler-a'), ot.players.openings('spieler-a'));
  const vorher = new Set(lauf(new OffText(JSON.parse(JSON.stringify(ot.snapshot()))), 'spieler-a', 30, 31));
  assert.ok(vorher.size > 0);
  // gelöschter Spieler: Gedächtnis weg, Stand ohne ihn
  assert.ok(ot2.forgetPlayer('spieler-a'));
  assert.equal(ot2.snapshot().pl['spieler-a'], undefined);
  // ohne Spieler-Id kein Eintrag
  const ot3 = new OffText();
  ot3.render(id, def.beispiel(1), { day: 1, now: T0 });
  assert.equal(ot3.players.size, 0);
  // Zwecke werden mit Spieler-Id nicht schlechter: Wiederholungsquote je Spieler höchstens wie ohne
  const zaehle = (pid) => {
    const o = new OffText();
    const seen = new Map();
    let rep = 0;
    for (let i = 0; i < 60; i++) {
      // zwischendurch fremde Texte desselben Zwecks (andere Spieler) – das Zweck-Gedächtnis allein vergisst schneller
      for (let k = 0; k < 3; k++) o.render(id, def.beispiel(100 + i * 3 + k), { day: i, now: T0 + i * 3600e3, player: pid ? `x${k}` : undefined });
      const r = o.render(id, def.beispiel(i % 4), { day: i, now: T0 + i * 3600e3 + 1, player: pid ? 'ich' : undefined });
      for (const s of r.text.split(/(?<=[.!?])\s+/)) { if (seen.has(s)) rep++; seen.set(s, i); }
    }
    return rep;
  };
  assert.ok(zaehle(true) <= zaehle(false), 'mit Spieler-Gedächtnis nicht mehr Wiederholungen');
});

test('Spieler-Gedächtnis: Datenschutz-Löschung entfernt den Eintrag', async () => {
  const { scrubAfterDelete } = await import('../privacy.js').catch(() => ({}));
  if (typeof scrubAfterDelete !== 'function') return;
  const ot = new OffText();
  ot.players.add('pX', ['Ein Satz für den gelöschten Spieler.'], 7);
  const game = { offtext: ot, metaSnapshot: () => ({}) };
  try { scrubAfterDelete(game, { pid: 'pX', name: 'Gelöscht' }); } catch { /* andere Teile des Spielstands fehlen in der Attrappe */ }
  assert.equal(ot.players.has('pX'), false);
});
