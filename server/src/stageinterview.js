// Rivalen-Interviews (Team Bühne): Nach einem großen Tagesgewinn oder -verlust gibt ein Rivale einem (fiktiven)
// Wirtschaftsmedium ein kurzes Interview. Frage und Antwort entstehen sofort als Vorlage im Ton des Charakters
// (rivals.js / rivalmind.js); das Sprachmodell darf die Antwort danach lebendiger formulieren (stage.js).
import { hash } from './stagepolitics.js';

export const OUTLETS = ['Parkettfunk Wiborien', 'Börsenmagazin Kurswechsel', 'Wiborischer Wirtschaftskanal', 'Tagesblatt Handelsplatz'];
const pick = (arr, seed) => arr[hash(seed) % arr.length];
const n1 = (x) => (Math.round(Math.abs(x) * 10) / 10).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const Q = {
  gain: ['Plus {pct} an einem Tag – was ist Ihr Geheimnis?', 'Ihr Depot legt heute {pct} zu. Glück oder Können?', '{pct} im Plus – feiern Sie schon?'],
  loss: ['Minus {pct} an einem Tag – wie geht es Ihnen?', 'Ihr Depot verliert heute {pct}. Was ist schiefgelaufen?', '{pct} im Minus – Zeit für einen Strategiewechsel?'],
};

// Antworten je Charakter: {s} = größte Position, {pct} = Tagesveränderung
const A = {
  max: {
    gain: ['Wer zögert, verliert. Ich war bei {s} drin, bevor die anderen aufgewacht sind.', 'Trend erkannt, Trend gekauft. {s} hat geliefert – und ich lege nach.'],
    loss: ['Hohes Risiko, hohe Ausschläge – das gehört dazu. Morgen hole ich mir das zurück.', '{s} hat mich heute erwischt. Aber wer nicht wagt, gewinnt auch nicht.'],
  },
  doris: {
    gain: ['Geduld zahlt sich aus. {s} ist kein Strohfeuer, sondern solide Arbeit.', 'Ich freue mich, aber ich bleibe ruhig. Die Dividenden laufen ja weiter.'],
    loss: ['Ein schlechter Tag ist noch keine schlechte Anlage. Ich verkaufe nichts in Panik.', 'Schwankungen gehören dazu. Die Reserve ist da, die Nerven auch.'],
  },
  nina: {
    gain: ['Meldung gelesen, gehandelt, fertig. Bei {s} war ich schneller als der Markt.', 'Information ist alles – und heute hatte ich sie zuerst.'],
    loss: ['Die Nachrichtenlage hat sich gedreht, und ich stand auf der falschen Seite. Passiert.', 'Heute war ich einmal zu schnell. Morgen gibt es neue Meldungen.'],
  },
  kurt: {
    gain: ['Alle sind weggelaufen, ich bin geblieben. So einfach ist das.', 'Die Herde lag wieder falsch. Ich nicht.'],
    loss: ['Der Markt bleibt länger irrational, als man denkt. Ich halte trotzdem dagegen.', 'Gegen den Strom schwimmen kostet manchmal Kraft. Aufgeben werde ich nicht.'],
  },
  rita: {
    gain: ['Das große Bild stimmt: Zinsen, Inflation, Rohstoffe – mein Modell lag richtig.', 'Makro schlägt Rauschen. Heute sieht man es.'],
    loss: ['Kurzfristig regiert der Zufall. Mein Bild der Konjunktur hat sich nicht geändert.', 'Die Daten waren heute gegen mich. Ich prüfe meine Annahmen – in Ruhe.'],
  },
  stefan: {
    gain: ['Politik bewegt Märkte. Wer das Parlament liest, liest die Kurse.', 'Gute Beziehungen und gute Vorbereitung – mehr verrate ich nicht.'],
    loss: ['Auch in der Politik verliert man mal eine Abstimmung. Die nächste Lesung kommt bestimmt.', 'Gegenwind aus dem Parlament. Ich bleibe am Ball.'],
  },
  viktor: {
    gain: ['Bewertung schlägt Bauchgefühl. {s} war zu billig, jetzt sieht es auch der Markt.', 'Ich habe nur gekauft, was unter Wert war. Der Rest ist Geduld.'],
    loss: ['Kurzfristig ist die Börse eine Abstimmungsmaschine. Langfristig zählt der Wert.', 'Billig kann noch billiger werden. Ich rechne nach – und warte.'],
  },
  ingrid: {
    gain: ['Ich habe heute gar nichts gemacht. Genau das ist die Strategie.', 'Breit gestreut, ruhig geschlafen. Der Markt hat den Rest erledigt.'],
    loss: ['Der ganze Markt fällt, mein Depot fällt mit. Ich schaue morgen wieder hin – vielleicht.', 'Langfristig gewinnt der Markt. Heute ist kurzfristig.'],
  },
};

/** größte Position eines Rivalen (Name) für Frage/Antwort */
export function topPosition(g, p) {
  let best = null, bv = 0;
  for (const [sym, pos] of Object.entries(p.positions ?? {})) {
    const s = g.stocks.get(sym);
    if (!s || !pos?.qty) continue;
    const v = Math.abs(pos.qty * s.last);
    if (v > bv) { bv = v; best = s; }
  }
  return best ? { symbol: best.symbol, name: best.name ?? best.symbol, last: best.last, chg: best.prevClose ? (best.last / best.prevClose - 1) * 100 : 0 } : null;
}

/** Interview als Vorlage (rein, testbar) */
export function interviewTemplate({ id, char, name, title, dir, pct, top }) {
  const seed = `${id}|${char}`;
  const fill = (s) => s.replace('{pct}', `${n1(pct)} %`).replace('{s}', top?.name ?? 'meine größte Position');
  const pool = (A[char] ?? A.ingrid)[dir];
  // Antworten mit {s} nur, wenn es eine Position gibt
  const answers = top ? pool : pool.filter((x) => !x.includes('{s}'));
  return {
    outlet: pick(OUTLETS, `${seed}|o`),
    headline: `${name} nach ${dir === 'gain' ? 'einem Plus' : 'einem Minus'} von ${n1(pct)} % im Interview`,
    q: fill(pick(Q[dir], `${seed}|q`)),
    a: fill(pick(answers.length ? answers : pool, `${seed}|a`)),
    title,
  };
}

/** Datenblock für das Sprachmodell */
export function interviewFacts(g, p, it, top) {
  const idx = g.index?.();
  return `Interview für: ${it.outlet}
Interviewte Person: ${p.name}
Tagesveränderung des eigenen Depots: ${it.dir === 'gain' ? '+' : '−'}${n1(it.pct)} %
Depotwert: ${Math.round(g.equity(p)).toLocaleString('de-DE')} €
Größte Position: ${top ? `${top.name} (${top.symbol}), Kurs ${top.last.toFixed(2)} €, heute ${top.chg >= 0 ? '+' : ''}${top.chg.toFixed(1)} %` : 'nur Bargeld'}
Leitindex heute: ${idx ? `${idx.change >= 0 ? '+' : ''}${idx.change.toFixed(1)} %` : 'unbekannt'}
Frage: ${it.q}`;
}
