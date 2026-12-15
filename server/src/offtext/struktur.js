// Offline-Textmaschine: Satzbau-Maße für Prüfwerkzeug und Tests. Die Satz-Varianz (offtext-check: „verschieden“) misst,
// ob sich ganze Sätze wiederholen; diese Maße messen, ob sich der Bau wiederholt – gleicher Einstieg, gleiche
// Satzanfänge, gleichförmiger Takt, Wortdopplungen im selben Text.
//
//   eroeffnung   Anteil der Texte, deren erste 3 Wörter einem der 10 vorigen Texte gleichen (Ziel ≤ 30 %)
//   anfaenge     Anteil verschiedener Satzanfänge (je 3 Wörter): Anteil der Sätze, deren Anfang weder früher im selben
//                Text noch in den 10 Texten davor vorkam (Ziel ≥ 40 %). Gemessen im Fenster dessen, was ein Leser
//                nacheinander sieht – ein Anteil über die ganze Stichprobe sänke mit ihrer Größe.
//   anfaengeGesamt  verschiedene Satzanfänge / alle Sätze über die ganze Stichprobe (nur zur Information)
//   streuung     mittlere Streuung der Satzlängen je Text (Variationskoeffizient, Wörter), nur Texte ab 3 Sätzen
//   gleichtakt   Anteil der Dreiergruppen aufeinanderfolgender Sätze mit fast gleicher Länge (±15 %)
//   wortnah      Anteil der Texte, in denen ein Inhaltswort innerhalb von 8 Wörtern wiederkehrt
//   anfangDoppelt Anteil der Texte, in denen zwei Sätze mit denselben 2 Wörtern beginnen
// Wörter werden wie im Gedächtnis normalisiert (klein, Zahlen als #), Platzhalter sind aufgelöst.
import { norm } from './engine.js';
import { saetze } from './de.js';

export const ZIEL_STRUKTUR = { eroeffnung: 0.3, anfaenge: 0.4 };

/**
 * Zwecke mit fest vorgegebenem Einstieg, für die das Eröffnungs-Ziel nicht gilt (alle übrigen Ziele schon):
 * förmliche Briefe und Reden mit Anrede („Liebe Aktionärinnen und Aktionäre“, „Sehr geehrte …“), die
 * Bürgerbüro-Antwort, die laut Spielregel mit „Das Büro von …“ beginnt, und die Coach-Hilfe ohne Treffer,
 * deren Korpus (corpus/c-spieler/coach.js) getrennt gepflegt wird.
 */
export const EROEFFNUNG_FREI = new Set(['spFondsbrief', 'firminvestor.brief', 'mktHauptversammlung', 'polBuergerfrage.buero', 'coachHilfe.keinTreffer']);
export const OPEN_WORDS = 3;
export const OPEN_BACK = 10;

/** Häufige Funktionswörter: zählen nicht als Inhaltswort-Wiederholung */
const STOP = new Set(('aber alle allem allen aller alles also auch dann damit dass dabei daher dazu denn deren derzeit diese diesem diesen '
  + 'dieser dieses doch eine einem einen einer eines etwas gegen haben hatte hätte immer jetzt kann keine keinen mehr nach noch '
  + 'nicht nichts oder ohne schon sein seine seinem seinen seiner sich sind sollen soll über unter wenn werden wieder wird wurde '
  + 'zwischen ihre ihren ihrem ihrer bereits beim seit sowie während weil wieder wollen würde gibt geht steht liegt bleibt heute').split(' '));

/** erste n Wörter eines Textes (normalisiert) */
export function anfang(s, n = OPEN_WORDS) { return norm(s).split(' ').filter(Boolean).slice(0, n).join(' '); }

/**
 * Satzbau-Maße über eine Folge von Texten (in Erzeugungsreihenfolge).
 * @param {string[]} texts
 */
export function struktur(texts) {
  let openRep = 0, n = 0;
  const opens = [];
  const starts = new Map();
  const win = [];                       // Satzanfänge der letzten OPEN_BACK Texte
  let neu = 0;
  let sentN = 0, cvSum = 0, cvN = 0, triples = 0, even = 0, nah = 0, doppelt = 0;
  const beispiele = { eroeffnung: new Map(), anfaenge: new Map() };
  for (const t of texts) {
    if (!t) continue;
    n++;
    const o = anfang(t);
    if (o && opens.slice(-OPEN_BACK).includes(o)) { openRep++; beispiele.eroeffnung.set(o, (beispiele.eroeffnung.get(o) ?? 0) + 1); }
    opens.push(o);
    const ss = saetze(t).map((s) => norm(s).split(' ').filter(Boolean)).filter((w) => w.length >= 3);
    const lens = ss.map((w) => w.length);
    const seen2 = new Set();
    const back = new Set(win.flat());
    const mine = [];
    let dop = false;
    for (const w of ss) {
      sentN++;
      const k = w.slice(0, 3).join(' ');
      starts.set(k, (starts.get(k) ?? 0) + 1);
      if (!back.has(k)) neu++;
      else beispiele.anfaenge.set(k, (beispiele.anfaenge.get(k) ?? 0) + 1);
      back.add(k);
      mine.push(k);
      const k2 = w.slice(0, 2).join(' ');
      if (seen2.has(k2)) dop = true;
      seen2.add(k2);
    }
    if (dop) doppelt++;
    win.push(mine);
    if (win.length > OPEN_BACK) win.shift();
    if (lens.length >= 3) {
      const m = lens.reduce((a, b) => a + b, 0) / lens.length;
      const sd = Math.sqrt(lens.reduce((a, b) => a + (b - m) ** 2, 0) / lens.length);
      cvSum += m ? sd / m : 0; cvN++;
      for (let i = 2; i < lens.length; i++) {
        triples++;
        const tri = lens.slice(i - 2, i + 1);
        if (Math.max(...tri) <= Math.min(...tri) * 1.15) even++;
      }
    }
    // Inhaltswort (ab 5 Buchstaben, kein Funktionswort) innerhalb von 8 Wörtern wieder
    const words = norm(t).split(' ').filter(Boolean);
    const last = new Map();
    let hit = false;
    words.forEach((w, i) => {
      if (w.length < 5 || STOP.has(w) || w === '#') return;
      if (last.has(w) && i - last.get(w) <= 8) hit = true;
      last.set(w, i);
    });
    if (hit) nah++;
  }
  const top = (m, k = 3) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k);
  return {
    texte: n,
    eroeffnung: n ? openRep / n : 0,
    anfaenge: sentN ? neu / sentN : 1,
    anfaengeGesamt: sentN ? starts.size / sentN : 1,
    streuung: cvN ? cvSum / cvN : null,
    gleichtakt: triples ? even / triples : 0,
    wortnah: n ? nah / n : 0,
    anfangDoppelt: n ? doppelt / n : 0,
    topEroeffnung: top(beispiele.eroeffnung),
    topAnfaenge: top(beispiele.anfaenge),
  };
}

/** Erfüllt eine Messung die Satzbau-Ziele? */
export function strukturOk(s, ziel = ZIEL_STRUKTUR) {
  return s.eroeffnung <= ziel.eroeffnung && s.anfaenge >= ziel.anfaenge;
}

/** Satzbau-Ziel eines Zwecks: für Zwecke aus EROEFFNUNG_FREI ohne Eröffnungs-Ziel */
export function strukturZiel(id) {
  return EROEFFNUNG_FREI.has(id) ? { ...ZIEL_STRUKTUR, eroeffnung: 1 } : ZIEL_STRUKTUR;
}

/** kurze Meldung für Tests und Prüfwerkzeug */
export function strukturText(s) {
  return `Eröffnung wiederholt ${(s.eroeffnung * 100).toFixed(0)} %, Satzanfänge neu ${(s.anfaenge * 100).toFixed(0)} %`;
}
