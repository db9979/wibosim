import test from 'node:test';
import assert from 'node:assert/strict';
import { languageIssue, languageIssueDeep, englishHits, kiTextIssue, decimalPoint } from './kisprache.js';
import { LlmHub } from './llmhub.js';

// drei echte Sätze aus dem Spiel, die nie hätten erscheinen dürfen
const S12 = 'Solche Unsicherheit um den CEO ist genau der Grund, warum ich lieber breit gestreut in solide Werte投资eige. NVLT bleibe ich lieber aus demdepot bis die Affäre geklärt ist – Bargeld ruht auch.';
const S24 = 'EnergieOur long-Position profitiert direkt. 0.3 Haushaltskosten? Peanut. 57% Chance reicht – wir kick das Ding an. Fürs Volk ist es Förderprogramm, für uns ist es Investment mit Steuergarantie.';
const S38 = 'Der WIBO-10 schloss bei 8.085,59 Punkten und verlor dabei 3,42 Prozent – ein deutliches Sell-Off mit spürbarem selling pressure, das die Stimmung am Wiborer Markt trübte.';

test('Sprachprüfung: die drei Beispielsätze werden abgelehnt', () => {
  assert.match(languageIssue(S12), /^fremde Schrift/);
  assert.match(languageIssue(S12.replace('投资', '')), /^zusammengeklebtes Wort: „demdepot“/);
  assert.match(languageIssue(S24), /^zusammengeklebtes Wort/);
  assert.match(languageIssue(S24.replace('EnergieOur', 'Energie: Our')), /^englische Wörter: „Our, Peanut, kick“/);
  assert.match(languageIssue(S38), /^englische Wörter: „selling, pressure“/);
});

test('Sprachprüfung: übliches Börsendeutsch bleibt erlaubt', () => {
  const ok = [
    'Energie +4% – das ist fettes Kurspotenzial! Mein Long in Energie zieht massiv an. Staat gibt Kohle raus, wir kassieren ab. Ja, ohne zu zögern!',
    'Energie +4% bei 88% Annahme – klarer Marktsignal-Kauf. Förderprogramm belebt Branche, Markt liebt Wachstum. Kein Rechtsrisiko, Haushalt tut\'s auch.',
    'Der Market Maker stellt am Wochenende Kurse; IT-Werte und die bullishe Stimmung halten an. Ich will nicht all-in gehen, still bleibt die Lage. Das Beta β liegt bei 1,2.',
    'Ein deutliches Sell-Off am Freitag: Die Rally ist vorbei, Short-Seller und Trader nehmen Gewinne mit – das Depot bleibt trotzdem stabil.',
    'Derzeit dementsprechend ruhig: Einsatz im Parlament, Einkauf im Markt, desto besser für den Index.',
  ];
  for (const t of ok) assert.equal(languageIssue(t), null, t);
});

test('Sprachprüfung: kyrillisch, Versalien und Tiefenprüfung', () => {
  assert.match(languageIssue('Der Markt ist heute сильный und fest.'), /^fremde Schrift/);
  assert.deepEqual(englishHits('THE AND OF'), []);
  assert.equal(languageIssueDeep({ action: 'buy', sym: 'NVLT', note: 'Kurz rein, Position halten bis der Kurs läuft.' }), null);
  assert.match(languageIssueDeep({ note: 'We buy the dip and hold for the long run.' }), /^englische Wörter/);
});

test('LlmHub: Texte mit Sprachfehlern laufen in den Rückfall, mit Grund in der Statistik', async () => {
  for (const [text, want] of [[S12, null], ['Ein ruhiger Tag an der Börse in Wiborien, der Leitindex schließt kaum verändert.', 'ok']]) {
    const hub = new LlmHub();
    hub.setBackend({ chat: async () => ({ text }) });
    const r = await hub.askText('test', 'System', 'Frage', { minLen: 10 });
    if (want) assert.ok(r); else {
      assert.equal(r, null);
      assert.equal(hub.rejects('test')[0].reason, 'fremde Schrift');
    }
  }
  // auch freie JSON-Anfragen (ask/chat) und Aufrufer ohne eigene Prüfung
  const hub = new LlmHub();
  hub.setBackend({ chat: async () => ({ say: S24 }) });
  assert.equal(await hub.chat([{ role: 'user', content: 'x' }], { purpose: 'rivalen' }), null);
  // bewusst abschaltbar (z. B. für Kennungen)
  assert.ok(await hub.ask('roh', [{ role: 'user', content: 'x' }], { lang: false }));
});

test('Sprachprüfung: englische Einzelwörter, Bruchstücke, Fehlbildungen und Dezimalpunkt', () => {
  assert.match(languageIssue('Eine solide Saison: Sie liegt einstances dem Leitindex voraus.'), /^englisches Bruchstück: „einstances“/);
  assert.match(languageIssue('Am häufigsten gehandelt war der Einzigeintrag im Depot.'), /^Fehlbildung: „Einzigeintrag“/);
  assert.match(languageIssue('Haushaltskosten? Peanut. Das trägt die Branche locker.'), /^englisches Wort: „Peanut“/);
  assert.match(languageIssue('Morgen früh kick das Ding an, dann läuft die Position.'), /^englisches Wort: „kick“/);
  assert.match(languageIssue('Das kostet den Haushalt nur 0.3 Prozent des BIP im Jahr.'), /^Dezimalpunkt statt Komma: „0\.3“/);
  assert.match(languageIssue('Die Aktie schloss bei 91.75 € und damit im Plus.'), /^Dezimalpunkt/);
  assert.match(languageIssue('Die Rendite liegt bei 1.5.'), /^Dezimalpunkt/, 'auch am Satzende');
  for (const t of ['Seit Version 0.105.0 gilt das.', 'Treffen um 9.30 Uhr.', 'Die Saison endet am 05.03. um Mitternacht.', 'Push gibt es ab iOS 16.4 auf dem Home-Bildschirm.',
    'Der WIBO-10 steht bei 8.157 Punkten.', 'Depotwert 103.450 € bei 1.234,56 € Gebühren.', 'Version 1.2 bringt Neues.']) assert.equal(decimalPoint(t), null, t);
});

// Gegenprobe: echte gute Texte aus Vorlagen, Tests und Hilfetexten – auch mit üblichen Lehnwörtern – dürfen nie anschlagen
const CORPUS = [
  'Der Leitindex WIBO-10 schloss bei 8.157,00 Punkten (−2,57 %). 3 Werte stiegen, 7 fielen.',
  'Stärkste Branche war Energie (+4,00 %), am schwächsten zeigte sich Technologie (−3,10 %).',
  'Ein Minus von 2,57 % beim WIBO-10 tut weh. Panikverkäufe aber machen aus Buchverlusten echte.',
  'Der WIBO-10 bewegte sich kaum (+0,12 %). Solche Tage sind ideal, um das eigene Depot zu prüfen.',
  'Eine solide Saison: db9979 liegt Saison 2 bisher bei +3,45 % und damit 3,5 Prozentpunkte vor dem WIBO-10.',
  'Der beste Griff: Erdgas (1 MWh) mit 4.594 € Buchgewinn (+17,1 %). Weniger glücklich lief WiboCoin mit 2.785 € Verlust.',
  'Handelstag 4: Dein Depot steht bei 103.406 € (+3,41 % seit Saisonstart, heute −0,20 %). Größte Position ist Erdgas mit 24 %.',
  'Im Blick behalten: Klumpenrisiko. Ein Stop-Loss unter dem letzten Tief begrenzt den Verlust.',
  'Der Market Maker stellt am Wochenende Kurse; die Spanne ist breiter als tagsüber.',
  'Mein Long in Energie läuft, den Short auf Technologie halte ich noch – Gewinne laufen lassen.',
  'Nach dem Sell-Off am Freitag kam die Rally schneller als gedacht.',
  'Ein ETF auf den WIBO-10 streut breit und kostet wenig Gebühren.',
  'Die Trader nehmen Gewinne mit, Short-Seller decken sich ein, der Short-Squeeze bleibt aus.',
  'Das sind doch Peanuts für einen Fonds dieser Größe – der Kick kam von der Zentralbank.',
  'Das Orderbuch ist dünn: Wer jetzt mit einer Market-Order kauft, zahlt den Brief.',
  'Die Limit-Order wird nur ausgeführt, wenn der Market Maker höchstens dein Limit verlangt.',
  'Wir tragen diese Vorlage aus voller Überzeugung mit. Die Kosten von 0,30 % des BIP sind gut angelegtes Geld.',
  'Diese Vorlage lehnen wir entschieden ab. Die Rechnung zahlen Beschäftigte und Rentner.',
  'Die Regierung will das Förderprogramm für die Energiewirtschaft noch in diesem Jahr beschließen.',
  'Bürgerstimmen zum Preisanstieg: „Beim Einkauf merke ich jeden Euro“, sagt eine Verkäuferin aus Nordhafen.',
  'Glück gehabt. Revanche? Der Markt war heute gegen mich.',
  'Hektik ist nichts für mich. Gut gespielt!',
  'Der Markt bleibt länger irrational, als man denkt.',
  'Kurz vor Schluss dreht das Battle: Anna liegt mit +1,2 % wieder vorn, Ben fällt auf −0,4 % zurück.',
  'Die Zentralbank hält den Leitzins bei 2,50 %; die Inflation liegt bei 2,1 %, das Wachstum bei 0,8 %.',
  'Die Saison endet am 05.03.2027 um 18.00 Uhr, die nächste beginnt am Montag.',
  'Seit Version 0.105.0 erscheinen Ereignisse im deutschen Format.',
  'Das Beta β liegt bei 1,2 – die Aktie schwankt stärker als der Markt.',
  'IT-Werte und Online-Händler profitieren vom Comeback der Konsumlaune; das Cash-Polster bleibt hoch.',
  'Buy-and-Hold zahlt sich aus: Wer die Bluechips gehalten hat, liegt vorn. Take-Profit bei 10 % ist kein Fehler.',
  'Ein Trailing-Stop sichert Gewinne ab, ohne die Rally abzuwürgen.',
  'Der Coach rät: erst die Gebühren prüfen, dann die Position vergrößern.',
];

test('Sprachprüfung: Gegenprobe mit guten Texten – keine Fehlalarme', () => {
  for (const t of CORPUS) assert.equal(kiTextIssue(t), null, t);
});
