// Gebiet C – Vorprüfung gemeldeter Spielernachrichten (playerai.js reportCheck): Hinweis für die Spielleitung in der
// Moderation, wenn kein Sprachmodell da ist (oder bis es antwortet). Die Einschätzung kommt nicht aus dem Text, sondern
// aus der festen Musterprüfung msgScan() in playerai.js; dieser Zweck formuliert nur ihren Befund. Darum:
//   - jeder Text nennt genau die Einordnung der Prüfung (Belästigung, anstößig, Spam oder „ohne festen Befund“) und
//     keine andere – die Gründe des Meldenden heißen anders (Bedrohung oder Nachstellen, Beleidigung, Werbung oder Betrug);
//   - nie „unbedenklich“: Findet die Prüfung nichts, heißt das nur, dass kein Muster anschlägt;
//   - kein Zitat aus der gemeldeten Nachricht, keine Namen; nur Zählungen aus den Daten.
// Daten: {flag: 'belaestigung'|'anstoessig'|'spam'|'offen', drohung, druck, schimpf, links, werbung, wiederholt, kette,
//   laut, zeichen, grund: 'belaestigung'|'anstoessig'|'spam'|'sonstig'|null, verlauf}
import { dice } from './beispiele.js';

const J = (x) => JSON.stringify(x);
/** Wörter für den Grund des Meldenden – bewusst andere als die Einordnungen der Prüfung */
export const GRUND_WORT = { belaestigung: 'Bedrohung oder Nachstellen', anstoessig: 'Beleidigung', spam: 'Werbung oder Betrug', sonstig: 'einen anderen Anlass' };
/** Wort der Einordnung je Befund (Tests: jeder Text nennt genau seins) */
export const EINORDNUNG_RE = { belaestigung: /Belästigung/i, anstoessig: /anstößig/i, spam: /Spam/i, offen: /ohne festen Befund|kein festes Muster|kein Muster|ohne Befund/i };

const PRUEF = ['laut fester Musterprüfung', 'nach den festen Mustern', 'beim Abgleich mit festen Mustern', 'nach der Wortprüfung', 'laut Regelprüfung',
  'gemessen an den festen Mustern', 'nach dem Mustervergleich', 'bei der Vorprüfung ohne Sprachmodell', 'nach Prüfliste', 'laut Wortliste der Moderation'];

const MELDUNG = {
  text: [
    { if: '!neben', t: ['<befund> <grundsatz>'] },
    { if: 'neben', w: 3, t: ['<befund> <nebensatz> <grundsatz>', '<befund> <grundsatz> <nebensatz>'] },
  ],
  pruef: PRUEF,
  prueferin: ['die Musterprüfung', 'die Wortprüfung', 'der Mustervergleich', 'die Vorprüfung', 'die Prüfliste', 'die Regelprüfung', 'der Abgleich mit der Wortliste'],
  nachricht: ['die Nachricht', 'die gemeldete Nachricht', 'der gemeldete Text', 'die beanstandete Nachricht', 'der Wortlaut'],
  imText: ['im Wortlaut', 'im Text', 'in der gemeldeten Nachricht', 'in der Nachricht', 'im gemeldeten Text', 'in der beanstandeten Nachricht'],

  // ---------------------------------------------------------------- Befund: Belästigung
  droh: [
    { if: 'drohung', t: ['eine Drohung', 'eine klare Drohung', 'eine unverhohlene Drohung', 'eine offene Drohung', 'eine Drohformel', 'eine deutliche Drohung'] },
    { if: '!drohung', t: ['eine drängende Antwortforderung', 'eine nachdrückliche Aufforderung zur Antwort', 'eine bedrängende Forderung nach Antwort', 'eine fordernde Aufforderung zur Antwort', 'eine Antwortforderung mit Druck'] },
  ],
  ziel: [
    { if: 'drohung', t: ['gegen den Empfänger', 'gegenüber dem Empfänger', 'an die Adresse des Empfängers', 'in Richtung des Empfängers'] },
    { if: '!drohung', t: ['an den Empfänger', 'an die Adresse des Empfängers', 'gegenüber dem Empfänger'] },
  ],
  belE: ['das spricht für Belästigung', 'Einordnung: Belästigung', 'damit gilt die Nachricht als Belästigung', 'nach den Regeln ist das Belästigung', 'das fällt unter Belästigung',
    'die Einordnung lautet Belästigung', 'das zählt als Belästigung', 'das passt zu Belästigung', 'eingeordnet wird das als Belästigung'],
  belGross: ['Belästigung', 'Einordnung Belästigung', 'Befund Belästigung', 'Hinweis auf Belästigung'],
  befundBel: [
    '<pruef> [enthält|zeigt] <nachricht> <droh>[ <ziel>|][ – <belE>|; <belE>|, <belE>].',
    '<droh>[ <ziel>|] [steht|steckt|findet sich] <imText> – <belE>.',
    '<imText> [steht|steckt|findet sich] <droh>[ <ziel>|]; <belE>.',
    '[auffällig|bedenklich|ausschlaggebend|entscheidend|maßgeblich] ist <droh>[ <ziel>|][ <imText>|] – <belE>.',
    '<prueferin> [findet|erkennt|meldet|markiert] <droh>[ <ziel>|][ <imText>|]; <belE>.',
    '<belGross> [nach festen Mustern|laut Regelprüfung|nach der Wortliste|aus der Musterprüfung]: <nachricht> [enthält|zeigt|bringt] <droh>[ <ziel>|].',
    '[gefunden|erkannt|markiert] [wurde|hat die Prüfung] <droh>[ <ziel>|][ <imText>|][ – <belE>|; <belE>].',
  ],

  // ---------------------------------------------------------------- Befund: anstößig
  schimpf: ['[?s1:ein Schimpfwort][?sN:{schimpf} Schimpfwörter]', '[?s1:ein beleidigender Ausdruck][?sN:{schimpf} beleidigende Ausdrücke]', '[?s1:ein herabsetzendes Wort][?sN:{schimpf} herabsetzende Wörter]', '[?s1:ein Schimpfwort aus der Liste][?sN:{schimpf} Schimpfwörter aus der Liste]'],
  schimpfAkk: ['[?s1:ein Schimpfwort][?sN:{schimpf} Schimpfwörter]', '[?s1:einen beleidigenden Ausdruck][?sN:{schimpf} beleidigende Ausdrücke]', '[?s1:ein herabsetzendes Wort][?sN:{schimpf} herabsetzende Wörter]', '[?s1:ein Schimpfwort aus der Liste][?sN:{schimpf} Schimpfwörter aus der Liste]'],
  ansE: ['das ist anstößig', 'Einordnung: anstößig', 'damit gilt die Nachricht als anstößig', 'nach den Regeln anstößig', 'die Einordnung lautet anstößig', 'das wertet die Prüfung als anstößig',
    'eingeordnet als anstößig', 'das macht die Nachricht anstößig', 'so etwas gilt als anstößig'],
  ansGross: ['Anstößig', 'Einordnung anstößig', 'Befund anstößig', 'Klar anstößig'],
  befundAns: [
    '<pruef> [enthält|zeigt|bringt] <nachricht> <schimpfAkk>[ – <ansE>|; <ansE>|, <ansE>].',
    '<imText> [?s1:[steht|steckt|findet sich]][?sN:[stehen|stecken|finden sich]] <schimpf>; <ansE>.',
    '<schimpf> [?s1:[steht|steckt|findet sich]][?sN:[stehen|stecken|finden sich]] <imText> – <ansE>.',
    '<prueferin> [zählt|findet|erkennt|markiert] <schimpfAkk>[ <imText>|]; <ansE>.',
    '<ansGross> [nach festen Mustern|laut Wortliste|nach der Regelprüfung|aus der Musterprüfung]: <nachricht> [enthält|zeigt] <schimpfAkk>.',
    '[auffällig|ausschlaggebend|entscheidend|maßgeblich] [?s1:ist][?sN:sind] <schimpf>[ <imText>|] – <ansE>.',
    '[gezählt|gefunden|markiert] hat die Prüfung <schimpfAkk>[ <imText>|][ – <ansE>|; <ansE>].',
    '[gefunden|markiert|erkannt] [?s1:wurde][?sN:wurden] <schimpf>[ <imText>|] – <ansE>.',
  ],

  // ---------------------------------------------------------------- Befund: Spam
  sp_links: ['[?l1:eine Linkadresse][?lN:{links} Linkadressen]', '[?l1:eine Webadresse][?lN:{links} Webadressen]', '[?l1:eine Adresse im Netz][?lN:{links} Adressen im Netz]'],
  sp_werb: ['Lockwörter aus Werbung oder Betrug', 'typische Werbeformeln', 'Lockformeln wie aus Werbung oder Betrug', 'Wörter, wie sie in Werbung und Betrugsversuchen stehen', 'Werbe- und Lockwörter'],
  sp_wdh: ['[?w1:eine wörtliche Wiederholung einer früheren Nachricht][?wN:{wiederholt} wörtliche Wiederholungen früherer Nachrichten]', '[?w1:eine Kopie einer früheren Nachricht][?wN:{wiederholt} Kopien früherer Nachrichten]'],
  sp_kette: ['lange Zeichen- oder Wortketten', 'endlose Wiederholungen eines Zeichens oder Wortes', 'Kettenwiederholungen im Text', 'lange Wiederholungsketten'],
  spamGrund: ['[~&[?h_links:<sp_links>]|[?h_werb:<sp_werb>]|[?h_wdh:<sp_wdh>]|[?h_kette:<sp_kette>]]'],
  spamE: ['typisch für Spam', 'Einordnung: Spam', 'das spricht für Spam', 'nach den Regeln Spam', 'die Einordnung lautet Spam', 'ein Spam-Muster', 'das deutet auf Spam',
    'eingeordnet als Spam', 'das zählt als Spam'],
  spamGross: ['Spam', 'Einordnung Spam', 'Befund Spam', 'Spam-Verdacht'],
  befundSpam: [
    '<pruef> [enthält|zeigt|bringt] <nachricht> <spamGrund>[ – <spamE>|; <spamE>|, <spamE>].',
    '<prueferin> [findet|erkennt|zählt|markiert] <spamGrund>[ <imText>|]; <spamE>.',
    '<spamGross> [nach festen Mustern|laut Regelprüfung|nach der Prüfliste|aus der Musterprüfung]: <nachricht> [enthält|zeigt|bringt] <spamGrund>.',
    '<nachricht> [bringt|enthält|zeigt] <spamGrund> – [das typische Spam-Muster|ein klares Spam-Muster|Einordnung: Spam].',
    '[gefunden|erkannt|gezählt] hat die Prüfung <spamGrund>[ <imText>|][ – <spamE>|; <spamE>].',
    '[was auffällt|was anschlägt|was die Prüfung meldet]: <spamGrund> – <spamE>.',
  ],

  // ---------------------------------------------------------------- Befund: ohne festen Befund
  offE: ['kein festes Muster schlägt an', 'die Prüfung bleibt ohne festen Befund', 'kein Muster greift', 'ohne festen Befund', 'es bleibt ohne Befund', 'kein festes Muster passt'],
  nichts: ['weder Schimpfwörter noch Drohungen, Links oder Wiederholungen', 'kein Schimpfwort, keine Drohung, keinen Link und keine Wiederholung',
    'keine Drohung, kein Schimpfwort und keine Werbung', 'weder Beleidigungen noch Links oder Lockwörter', 'keine Beleidigung, keine Drohung und keine Webadresse'],
  befundOffen: [
    '<pruef> [enthält|zeigt] die {zeichen} Zeichen lange Nachricht <nichts> – <offE>.',
    '<prueferin> [findet|erkennt|meldet] in {zeichen} Zeichen <nichts>; <offE>.',
    '[ohne festen Befund|kein festes Muster|kein Muster aus der Liste]: [in den|unter den] {zeichen} Zeichen [fehlen|gibt es keine] Schimpfwörter, Drohungen, Links und Wiederholungen.',
    '<imText> ({zeichen} Zeichen) [gibt es|findet die Prüfung] <nichts>; <offE>.',
    '[gesucht wurde nach|die Prüfung suchte nach|die Wortliste suchte nach] Schimpfwörtern, Drohungen, Links und Wiederholungen[ – ohne Treffer in {zeichen} Zeichen| – in {zeichen} Zeichen ohne Treffer|, ohne Treffer]; <offE>.',
  ],

  befund: [
    { if: 'bel', t: ['<befundBel>'] },
    { if: 'ans', t: ['<befundAns>'] },
    { if: 'spam', t: ['<befundSpam>'] },
    { if: 'offen', t: ['<befundOffen>'] },
  ],

  // ---------------------------------------------------------------- Nebenbefunde (ändern die Einordnung nicht)
  x_schimpf: ['[?s1:ein Schimpfwort][?sN:{schimpf} Schimpfwörter]', '[?s1:ein beleidigendes Wort][?sN:{schimpf} beleidigende Wörter]'],
  x_links: ['[?l1:eine Linkadresse][?lN:{links} Linkadressen]', '[?l1:eine Webadresse][?lN:{links} Webadressen]'],
  x_werb: ['Lockwörter aus Werbung oder Betrug', 'Werbeformeln', 'Werbe- und Lockwörter'],
  x_wdh: ['[?w1:eine Wiederholung einer früheren Nachricht][?wN:{wiederholt} Wiederholungen früherer Nachrichten]', '[?w1:eine Kopie einer früheren Nachricht][?wN:{wiederholt} Kopien früherer Nachrichten]'],
  x_kette: ['lange Zeichen- oder Wortketten', 'Wiederholungsketten'],
  x_laut: ['durchgehende Großschreibung', 'Großbuchstaben fast durchweg', 'Geschrei in Großbuchstaben', 'fast nur Großbuchstaben'],
  nebListe: ['[~&[?n_schimpf:<x_schimpf>]|[?n_links:<x_links>]|[?n_werb:<x_werb>]|[?n_wdh:<x_wdh>]|[?n_kette:<x_kette>]|[?n_laut:<x_laut>]]'],
  nebEnde: ['die Einordnung bleibt beim Hauptbefund', 'am Hauptbefund ändert das nichts', 'für die Einordnung zählt der stärkere Befund', 'das bestätigt eher den Eindruck', 'das gehört mit ins Bild'],
  nebensatz: [
    '[außerdem fallen auf|zusätzlich gefunden|nebenbei markiert|weitere Treffer|am Rand vermerkt|im selben Text außerdem]: <nebListe>[ – <nebEnde>|; <nebEnde>|].',
    '[hinzu kommen|ebenfalls auffällig|daneben im Text|dazu kommen noch]: <nebListe>[; <nebEnde>|].',
    '[daneben zählt die Prüfung|zudem markiert die Prüfung|nebenher findet die Prüfung|außerdem erkennt die Prüfung] <nebListe>[ – <nebEnde>|].',
  ],

  // ---------------------------------------------------------------- Grund des Meldenden
  meldegrund: ['der Meldegrund', 'die Begründung der Meldung', 'die Angabe des Empfängers', 'der angegebene Grund', 'die Begründung des Empfängers', 'der Grund in der Meldung'],
  passtV: ['passt dazu', 'deckt sich damit', 'stimmt damit überein', 'geht in dieselbe Richtung', 'bestätigt den Befund', 'trifft denselben Punkt'],
  entscheid: ['entscheiden musst du selbst', 'die Entscheidung liegt bei der Spielleitung', 'die Entscheidung trifft die Spielleitung', 'sperren oder löschen geschieht nur von Hand',
    'gesperrt wird nur von Hand', 'das letzte Wort hat die Spielleitung'],
  verlauf: [
    { if: 'vl', t: ['der Verlauf mit {verlauf} Nachrichten davor steht darunter', 'darunter stehen {verlauf} Nachrichten aus dem Verlauf', 'für den Zusammenhang gibt es {verlauf} Nachrichten davor', '{verlauf} Nachrichten davor zeigen den Zusammenhang'] },
    { if: '!vl', t: ['einen Verlauf davor gibt es nicht', 'davor steht nichts in der Unterhaltung', 'die Nachricht eröffnet die Unterhaltung', 'frühere Nachrichten gibt es keine'] },
  ],
  schluss: ['<entscheid>', '<verlauf>', '<verlauf>, und <entscheid>'],
  grundsatz: [
    { if: 'passt', t: [
      '<meldegrund> ({grundT}) <passtV>[ – <schluss>|; <schluss>|].',
      '[auch der Empfänger|der Empfänger selbst|der Meldende ebenfalls] [meldet|beanstandet|nennt] {grundT}[ – <schluss>|; <schluss>|].',
      '[mit dem Meldegrund {grundT} stimmt das überein|zum Meldegrund {grundT} passt das|zum Meldegrund {grundT} fügt sich das]; <schluss>.',
      '[gemeldet|beanstandet] wurde die Nachricht wegen {grundT}[, und das <passtV>|; das <passtV>][; <schluss>|].',
    ] },
    { if: 'anders', t: [
      '<meldegrund> lautet {grundT}[; die Muster stützen das nicht| – dafür finden die Muster keinen Beleg|; das decken die festen Muster nicht ab][, <schluss>|].',
      '[gemeldet|beanstandet] hat der Empfänger {grundT}[ – <schluss>|; <schluss>].',
      '[der Empfänger|wer gemeldet hat,] [nennt|spricht von|beklagt] {grundT}; [ob das zutrifft|ob mehr dahintersteckt|wie das zusammenpasst], zeigt der Verlauf[ – <entscheid>|].',
      '[abweichend davon|dagegen] [meldet der Empfänger|nennt der Empfänger|lautet der Meldegrund] {grundT}[; <schluss>|].',
    ] },
    { if: 'sonst', t: [
      '<meldegrund> nennt einen anderen Anlass[, den die Muster nicht abdecken| als die festen Muster]; <schluss>.',
      '[gemeldet|beanstandet] wurde aus einem anderen Anlass, den keine Liste kennt; <schluss>.',
      '[der Empfänger|wer gemeldet hat,] [nennt einen eigenen Grund|gibt einen eigenen Grund an|beruft sich auf etwas anderes] – <schluss>.',
    ] },
    { if: 'ohne', t: [
      '[einen Grund|einen Meldegrund|eine Begründung] hat der Empfänger nicht angegeben[; <schluss>| – <schluss>].',
      '[ohne Angabe|ohne Begründung|ohne Meldegrund] [kam die Meldung|ging die Meldung ein|wurde gemeldet][; <schluss>| – <schluss>].',
      '[der Meldegrund fehlt|eine Begründung fehlt|der Grund bleibt offen]; <schluss>.',
    ] },
    { if: 'offenGrund', t: [
      '[der Empfänger|wer gemeldet hat,] [nennt|spricht von|beklagt] {grundT} – [das lässt sich nur im Verlauf beurteilen|das erkennt keine Wortliste|das prüft am besten ein Mensch][; <schluss>|].',
      '<meldegrund> lautet {grundT}; [ob das zutrifft|ob das stimmt|ob der Vorwurf trägt], [zeigt erst der Verlauf|muss ein Mensch beurteilen|bleibt offen][ – <entscheid>|].',
      '[gemeldet|beanstandet] wurde wegen {grundT}, [doch|aber|nur] [kein Wort aus den Listen stützt das|die Listen geben dafür nichts her][; <schluss>|].',
    ] },
  ],
};

/** Grund des Meldenden zur Einordnung: passt, weicht ab, sonstig, fehlt */
function vars(d) {
  const flag = ['belaestigung', 'anstoessig', 'spam'].includes(d.flag) ? d.flag : 'offen';
  const n = (x) => Math.max(0, Number(x) || 0);
  const schimpf = n(d.schimpf), links = n(d.links), wdh = n(d.wiederholt);
  const kat = GRUND_WORT[d.grund] && d.grund !== 'sonstig' ? d.grund : null;
  const v = {
    bel: flag === 'belaestigung', ans: flag === 'anstoessig', spam: flag === 'spam', offen: flag === 'offen',
    drohung: !!d.drohung, s1: schimpf === 1, sN: schimpf > 1, l1: links === 1, lN: links > 1, w1: wdh === 1, wN: wdh > 1,
    h_links: links > 0, h_werb: !!d.werbung, h_wdh: wdh > 0, h_kette: !!d.kette,
    grundT: GRUND_WORT[d.grund] ?? null, vl: n(d.verlauf) > 0,
    passt: flag !== 'offen' && kat === flag, anders: flag !== 'offen' && !!kat && kat !== flag,
    sonst: d.grund === 'sonstig', ohne: !d.grund || !GRUND_WORT[d.grund], offenGrund: flag === 'offen' && !!kat,
  };
  // Nebenbefunde: alles, was die Einordnung nicht bestimmt hat
  v.n_schimpf = v.bel && schimpf > 0;
  v.n_links = (v.bel || v.ans) && links > 0;
  v.n_werb = v.ans && !!d.werbung;
  v.n_wdh = v.ans && wdh > 0;
  v.n_kette = v.ans && !!d.kette;
  v.n_laut = !v.offen && !!d.laut;
  v.neben = v.n_schimpf || v.n_links || v.n_werb || v.n_wdh || v.n_kette || v.n_laut;
  return v;
}

export const MELDUNGSCHECK = {
  /**
   * Hinweis der Vorprüfung (playerai.js reportCheck, Befund aus msgScan). Daten siehe Kopf der Datei.
   */
  spMeldungscheck: {
    label: 'Vorprüfung gemeldeter Nachrichten (Hinweis)', llm: 'spMeldungscheck', len: [50, 360],
    check: { facts: (d) => J(d), forbid: [/\bunbedenklich\b/i] },
    vars,
    rules: MELDUNG,
    beispiel(i) {
      const d = dice(i, 'mc');
      const flag = d.one(['belaestigung', 'anstoessig', 'spam', 'offen', 'anstoessig', 'spam']);
      const x = { flag, drohung: false, druck: false, schimpf: 0, links: 0, werbung: false, wiederholt: 0, kette: false, laut: false, zeichen: d.int(4, 600), grund: null, verlauf: d.int(0, 3) };
      if (flag === 'belaestigung') {
        if (d.r() < 0.7) x.drohung = true; else x.druck = true;
        if (d.r() < 0.35) x.schimpf = d.int(1, 3);
        if (d.r() < 0.15) x.links = d.int(1, 2);
      }
      if (flag === 'anstoessig') {
        x.schimpf = d.int(1, 4);
        if (d.r() < 0.2) x.links = d.int(1, 3);
        if (d.r() < 0.15) x.werbung = true;
        if (d.r() < 0.15) x.wiederholt = d.int(1, 3);
        if (d.r() < 0.1) x.kette = true;
      }
      if (flag === 'spam') {
        const k = d.int(1, 4);
        if (k === 1 || d.r() < 0.4) x.links = d.int(1, 4);
        if (k === 2 || d.r() < 0.3) x.werbung = true;
        if (k === 3 || d.r() < 0.2) x.wiederholt = d.int(1, 5);
        if (k === 4 || d.r() < 0.15) x.kette = true;
      }
      if (flag !== 'offen' && d.r() < 0.25) x.laut = true;
      const g = d.r();
      x.grund = g < 0.25 ? null : g < 0.4 ? 'sonstig' : g < 0.75 && flag !== 'offen' ? flag : d.one(['belaestigung', 'anstoessig', 'spam']);
      return x;
    },
  },
};
