// Gebiet C – Hilfe-Chat ohne Sprachmodell (coach.js: help). Sucht in den Hilfetexten des Spiels (Glossar TERMS,
// Bereichshilfen CARD_HELP, Handbuch MANUAL) mit BM25 und baut aus den passenden Stellen eine kurze Antwort:
// 2 bis 4 Sätze aus der besten Stelle (gekürzt, keine ganzen Blöcke), dazu der Verweis auf die Hilfeseite und – wo es
// passt – ein Satz zum eigenen Spielstand (Depot, Margin-Auslastung, offene Orders, Stufe). Erfindet nichts: Passt
// nichts, sagt die Antwort das ehrlich und nennt die nächstliegenden Themen.
//
// Normalisierung: Kleinbuchstaben, Umlaute aufgelöst (ä→a, ß→ss), Füllwörter entfernt, einfache Stämme (Endungen
// -ungen, -ung, -en, -er, -es, -e, -n, -s), zusammengesetzte Begriffe mit Bindestrich zusätzlich als Ganzes
// („stoploss“), Fachbegriffe und Umgangssprache über eine Synonymliste („Short“ → Leerverkauf, „KO“ → Knock-out).
import { CARD_HELP, TERMS, MANUAL, chapterParts } from '../../../../public/js/helptext.js';

const STOP = new Set(('der die das den dem des ein eine einer eines einem einen und oder aber ist sind war wird werden wurde '
  + 'wie was wann wo warum wieso weshalb wer welche welcher welches ich mir mich mein meine meinen meiner meines du dir dich dein deine '
  + 'im in am an auf aus bei mit nach von vor zu zum zur fur uber unter um bis es sich nicht kein keine kann konnen konnte '
  + 'muss musst gibt geht man hat habe haben hast noch nur auch so da dann wenn als ob sie er wir ihr bitte mal denn doch eigentlich '
  + 'genau gerade heute schon sehr viel viele mehr erklar erklare erklaren funktioniert funktionieren bedeutet bedeuten heisst '
  + 'wibosim etwas machen mache tun dabei dazu damit davon durch beim ohne gegen hier dort bringt bringen nutzt nutze ich lohnt '
  + 'sollte soll sollen will wollen darf durfen mochte wofur wozu woher wohin weiss gut richtig eigene eigenen jemand jetzt immer').split(/\s+/));
export const fold = (s) => String(s).toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss');
const ENDINGS = ['ungen', 'ung', 'en', 'er', 'es', 'e', 'n', 's'];
export function stem(w) {
  for (const e of ENDINGS) if (w.length - e.length >= 4 && w.endsWith(e)) return w.slice(0, -e.length);
  return w;
}
/** Umgangssprache und Fachbegriffe → Stämme der Hilfetexte (Schlüssel und Ziele sind bereits Stämme) */
const SYN = {
  short: ['leerverkauf'], shorten: ['leerverkauf'], shortverkauf: ['leerverkauf'], leerverkauf: ['short'], leerverkauf_: ['short'],
  ko: ['knock-out', 'knockout', 'turbo'], knock: ['knockout', 'turbo'], knockout: ['turbo'], turbo: ['knockout'],
  stop: ['stop-loss', 'stoploss'], stopp: ['stop', 'stoploss'], stoploss: ['stop'], stopploss: ['stoploss', 'stop'], verlustbegrenz: ['stoploss'],
  trailing: ['trailing-stop', 'trailingstop'], nachzieh: ['trailingstop'],
  kost: ['gebuhr'], gebuhr: ['entgelt'], spes: ['gebuhr'], teu: ['gebuhr'], ordergebuhr: ['gebuhr'],
  hv: ['hauptversammlung'], aktionarsversamml: ['hauptversammlung'],
  ipo: ['borsengang'], neuemission: ['borsengang'], borsengang: ['ipo'],
  steu: ['abgeltungsteu', 'steu'], abgeltungssteu: ['abgeltungsteu'],
  punkt: ['xp', 'karrierepunkt'], erfahrungspunkt: ['xp'], level: ['stuf'], stufe: ['stuf'], aufstieg: ['liga'], abstieg: ['liga'],
  duell: ['battle'], battl: ['battle'], wettkampf: ['battle', 'turnier'],
  hebel: ['hebelprodukt', 'optionsschein', 'turbo'], derivat: ['optionsschein', 'turbo'], zertifikat: ['turbo'],
  bitcoin: ['kryptowahr', 'wibocoin'], krypto: ['kryptowahr', 'wibocoin'], coin: ['wibocoin'],
  nachts: ['abendhandel', 'ausserborslich'], abend: ['abendhandel'], wochenend: ['wochenend-portfolio', 'feierabend'],
  zins: ['leitzins'], notenbank: ['zentralbank'], inflationsrat: ['inflation'],
  app: ['home-bildschirm-app', 'push-benachrichtig'], handy: ['app', 'push-benachrichtig'], push: ['push-benachrichtig'], benachrichtig: ['push-benachrichtig', 'alarm'],
  alarm: ['kursalarm', 'watchlist-alarm'], merkliste: ['watchlist'], beobacht: ['watchlist'],
  rang: ['rangliste', 'karriererang'], ranglist: ['rang'], platz: ['rangliste'],
  kaufkraft: ['margin'], margin: ['kaufkraft', 'nachschuss'], kredit: ['margin'],
  firma: ['spielerfirma', 'firm'], unternehm: ['firma', 'spielerfirma'], grund: ['grund'],
  ausschutt: ['dividend'], dividend: ['ex-tag', 'extag'],
  limitorder: ['limit'], billigst: ['market'], bestens: ['market'], marktorder: ['market'],
  geldbrief: ['spread'], differenz: ['spread'],
  kgv: ['kurs-gewinn-verhaltnis', 'kgv'], bewert: ['kgv', 'innerer'],
  etf: ['etf', 'indexfond'], indexfond: ['etf'], fond: ['etf', 'clan-fond'],
  clan: ['clan-fond', 'clans'], gild: ['clan'], team: ['clan'],
  rival: ['rivale', 'rivalen'], gegn: ['rivale', 'battle'],
  saisonend: ['saison'], season: ['saison'],
  anleih: ['unternehmensanleih', 'firmenanleih', 'kupon'], bond: ['anleih'],
  handelstagebuch: ['journal', 'trade-journal'], tagebuch: ['journal'], journal: ['tagebuch'],
  strom: ['energieindex', 'strom'], gas: ['erdgas'], ol: ['rohol'],
};

const plain = (h) => String(h ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
/** Text → Stämme (mit zusammengesetzten Begriffen „stop-loss“ zusätzlich als „stoploss“ und „stop-loss“) */
export function hTokens(s) {
  const f = fold(plain(s));
  const out = [];
  for (const w of f.split(/[^a-z0-9-]+/)) {
    if (!w) continue;
    const parts = w.split('-').filter(Boolean);
    if (parts.length > 1) { out.push(parts.join('-'), stem(parts.join(''))); }
    for (const p of parts) if (p.length >= 2 && !STOP.has(p)) out.push(stem(p));
  }
  return out;
}
const expand = (toks) => {
  const out = new Map();
  for (const t of toks) {
    if (!out.has(t)) out.set(t, 1);
    for (const [k, v] of Object.entries(SYN)) if (t === k || (k.length >= 4 && t.startsWith(k))) for (const x of v) for (const y of hTokens(x)) if (!out.has(y)) out.set(y, 0.9);
  }
  return out;
};

// ---------------------------------------------------------------- Index (einmal je Prozess)
let IDX = null;
const K1 = 1.3, B = 0.72, TITLE_W = 3;
/** Dokumente der Hilfe: {title, kind, text, ref, link, tf: Map, len} */
export function hilfeIndex() {
  if (IDX) return IDX;
  const docs = [];
  const add = (title, text, ref, kind, link) => {
    const tf = new Map();
    for (const t of hTokens(title)) tf.set(t, (tf.get(t) ?? 0) + TITLE_W);
    for (const t of hTokens(text)) tf.set(t, (tf.get(t) ?? 0) + 1);
    const len = [...tf.values()].reduce((a, b) => a + b, 0);
    if (len) docs.push({ title, kind, text, ref, link, tf, len, ft: fold(title) });
  };
  for (const [term, t] of Object.entries(TERMS)) {
    const text = [t.long ?? t.short, t.example && t.example !== '–' ? `Beispiel: ${t.example}` : '', t.effect ? `Wirkung im Spiel: ${t.effect}` : ''].filter(Boolean).join(' ');
    if (text) add(term, plain(text), { term }, 'Begriff', `Glossar: ${term}`);
  }
  for (const [key, h] of Object.entries(CARD_HELP)) add(h.title, plain([h.what, ...(h.how ?? []), h.effect, h.tip ? `Tipp: ${h.tip}` : ''].filter(Boolean).join(' ')), { help: key }, 'Bereich', `Hilfe zum Bereich „${h.title}“`);
  for (const c of MANUAL) {
    chapterParts(c).forEach((p, i) => {
      const text = plain(p.h ? `${p.h}: ${p.text}` : p.text);
      const lead = p.h ? plain(p.h) : text.match(/^([^:]{3,40}):\s/)?.[1];
      add(lead ? `${c.title}: ${lead}` : c.title, text, { book: c.id, para: i }, 'Handbuch', `Handbuch, Kapitel „${c.title}“`);
    });
  }
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const avg = docs.reduce((a, d) => a + d.len, 0) / docs.length;
  IDX = { docs, df, avg, N: docs.length };
  return IDX;
}

const idf = (I, t) => { const n = I.df.get(t) ?? 0; return n ? Math.log(1 + (I.N - n + 0.5) / (n + 0.5)) : 0; };

/** BM25-Suche: Liste {title, kind, text, ref, link, score, cover} absteigend; cover = Anteil der Fragewörter im Treffer */
export function hilfeSuche(q, k = 5) {
  const I = hilfeIndex();
  const base = [...new Set(hTokens(q))];
  if (!base.length) return [];
  const raw = [...new Set(fold(plain(q)).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w)))];
  const words = [...new Set(fold(plain(q)).split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !STOP.has(w)).map(stem))];
  const qt = expand(base);
  const fq = fold(q);
  const res = [];
  for (const d of I.docs) {
    let s = 0, hit = 0;
    const hitBase = new Set();
    for (const [t, w] of qt) {
      const f = d.tf.get(t);
      if (!f) continue;
      hit++;
      words.forEach((b) => { if (b === t || t.split('-').includes(b) || Object.entries(SYN).some(([k, v]) => (b === k || (k.length >= 4 && b.startsWith(k))) && v.some((x) => hTokens(x).includes(t)))) hitBase.add(b); });
      const i = idf(I, t);
      s += w * i * (f * (K1 + 1)) / (f + K1 * (1 - B + B * d.len / I.avg));
    }
    if (!hit) continue;
    const cover = words.length ? hitBase.size / words.length : 0;
    if (d.ft.length >= 3 && fq.includes(d.ft)) s *= 1.8;          // ganzer Titel steht in der Frage
    if (d.kind === 'Begriff') s *= 1.12;
    const tw = d.ft.split(/[^a-z0-9]+/);
    const titel = raw.some((w) => tw.some((x) => x === w || (x.startsWith(w) && w.length >= 4)));
    res.push({ d, s: s * (0.4 + cover), cover, titel });
  }
  res.sort((a, b) => b.s - a.s);
  const seen = new Set(), out = [];
  for (const { d, s, cover, titel } of res) {
    if (seen.has(d.title)) continue;
    seen.add(d.title);
    out.push({ title: d.title, kind: d.kind, text: d.text, ref: d.ref, link: d.link, score: Math.round(s * 100) / 100, cover: Math.round(cover * 100) / 100, titel });
    if (out.length >= k) break;
  }
  return out;
}

/** Ist der beste Treffer gut genug? (sonst ehrliche Absage) */
export function hilfeTrifft(hits) {
  const h = hits?.[0];
  return !!h && ((h.cover >= 0.99 && h.score >= 2.2) || (h.titel && h.cover >= 0.3 && h.score >= 4) || (h.cover >= 0.5 && h.score >= 8));
}

// ---------------------------------------------------------------- Auszug: passende Sätze statt ganzer Blöcke
const SENT = /(?<=[.!?])\s+(?=[A-ZÄÖÜ„0-9])/u;
/** kürzt einen langen Satz an einem Komma oder Gedankenstrich (höchstens max Zeichen) */
function kurz(s, max = 230) {
  if (s.length <= max) return s;
  const cut = Math.max(s.lastIndexOf(', ', max), s.lastIndexOf(' – ', max), s.lastIndexOf('; ', max));
  return cut > 80 ? `${s.slice(0, cut).replace(/[,;–\s]+$/, '')}.` : `${s.slice(0, max).replace(/\s+\S*$/, '')} …`;
}
/** 2 bis 4 Sätze aus dem Treffer, die am besten zur Frage passen, in der Reihenfolge des Textes */
export function auszug(q, hit, { min = 2, max = 4, chars = 520 } = {}) {
  const I = hilfeIndex();
  const qt = expand([...new Set(hTokens(q))]);
  const ss = String(hit.text).replace(/^Tipp:\s*/, '').split(SENT).map((x) => x.trim()).filter((x) => x.length >= 12);
  if (!ss.length) return '';
  const sc = ss.map((s, i) => {
    const toks = new Set(hTokens(s));
    let v = 0;
    for (const [t, w] of qt) if (toks.has(t)) v += w * idf(I, t);
    return { s, i, v: v + (i === 0 ? 0.8 : 0) - (/^Beispiel:/.test(s) ? 0.3 : 0) };
  });
  const pick = [...sc].sort((a, b) => b.v - a.v || a.i - b.i).slice(0, max);
  pick.sort((a, b) => a.i - b.i);
  let out = [];
  for (const p of pick) {
    const t = kurz(p.s);
    if (out.length >= min && out.join(' ').length + t.length > chars) break;
    out.push(t);
  }
  if (out.length < min) for (const x of sc) { if (out.length >= min) break; if (!pick.includes(x)) out.push(kurz(x.s)); }
  return out.join(' ');
}

/** Themen, die einer Frage am nächsten liegen, wenn nichts richtig passt (Titel von Teil-Treffern oder Vorschläge) */
export function naechsteThemen(q, n = 3) {
  const hits = hilfeSuche(q, 8).filter((h) => h.kind !== 'Handbuch').map((h) => h.title);
  const base = ['Stop-Loss', 'Leerverkauf', 'Gebühren beim Handeln', 'Hauptversammlung', 'Battle', 'Margin', 'Dividende'];
  return [...new Set([...hits, ...base])].slice(0, n);
}

/** Bezug zum Spielstand: welches Thema berührt die Frage? */
const STATE = [
  ['margin', /margin|leerverk|short|kaufkraft|nachschuss|kredit|hebel/i],
  ['orders', /order|limit|stop|stopp|trailing|ausf[uü]hr|ticket|bedingt/i],
  ['stufe', /stufe|level|xp|punkte|liga|rang|aufstieg|freischalt|karriere/i],
  ['depot', /depot|bargeld|cash|geld|verm[oö]gen|position|portfolio|gewinn|verlust|rendite/i],
];
export const zustandThema = (q) => STATE.find(([, re]) => re.test(q))?.[0] ?? null;
