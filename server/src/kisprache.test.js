import test from 'node:test';
import assert from 'node:assert/strict';
import { languageIssue, languageIssueDeep, englishHits } from './kisprache.js';
import { LlmHub } from './llmhub.js';

// drei echte Sätze aus dem Spiel, die nie hätten erscheinen dürfen
const S12 = 'Solche Unsicherheit um den CEO ist genau der Grund, warum ich lieber breit gestreut in solide Werte投资eige. NVLT bleibe ich lieber aus demdepot bis die Affäre geklärt ist – Bargeld ruht auch.';
const S24 = 'EnergieOur long-Position profitiert direkt. 0.3 Haushaltskosten? Peanut. 57% Chance reicht – wir kick das Ding an. Fürs Volk ist es Förderprogramm, für uns ist es Investment mit Steuergarantie.';
const S38 = 'Der WIBO-10 schloss bei 8.085,59 Punkten und verlor dabei 3,42 Prozent – ein deutliches Sell-Off mit spürbarem selling pressure, das die Stimmung am Wiborer Markt trübte.';

test('Sprachprüfung: die drei Beispielsätze werden abgelehnt', () => {
  assert.match(languageIssue(S12), /^fremde Schrift/);
  assert.match(languageIssue(S12.replace('投资', '')), /^zusammengeklebtes Wort: „demdepot“/);
  assert.match(languageIssue(S24), /^zusammengeklebtes Wort/);
  assert.match(languageIssue(S24.replace('EnergieOur', 'Energie: Our')), /^englische Wörter: „Our, kick“/);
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
