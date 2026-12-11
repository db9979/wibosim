// Gebiet C – Hilfe-Chat ohne Sprachmodell (coach.js: help). Sucht in den Hilfetexten des Spiels (Glossar TERMS,
// Bereichshilfen CARD_HELP, Handbuch MANUAL) mit BM25 und baut aus den passenden Stellen eine kurze Antwort:
// 2 bis 4 Sätze aus der besten Stelle (gekürzt, keine ganzen Blöcke), dazu der Verweis auf die Hilfeseite und – wo es
// passt – ein Satz zum eigenen Spielstand (Depot, Margin-Auslastung, offene Orders, Stufe). Erfindet nichts: Passt
// nichts, sagt die Antwort das ehrlich und nennt die nächstliegenden Themen.
//
// Normalisierung: Kleinbuchstaben, Umlaute aufgelöst (ä→a, ß→ss), Füllwörter entfernt, einfache Stämme (Endungen
// -ungen, -ung, -en, -er, -es, -e, -n, -s, -a; zweimal gekürzt, damit „Turnier“ und „Turniere“ zusammenfallen),
// zusammengesetzte Begriffe mit Bindestrich zusätzlich als Ganzes („stoploss“), Fachbegriffe und Umgangssprache über
// eine Synonymliste („Short“ → Leerverkauf, „KO“ → Knock-out). Zusammengesetzte Wörter, die in der Hilfe nicht
// vorkommen, werden in zwei bekannte Teile zerlegt („Bevölkerungsstimmung“, „Weizenpreis“); umgekehrt zählen
// zusammengesetzte Glossartitel auch für ihre Teile („Firma verkaufen“ → Firmenverkauf). Die Antwort lässt Sätze aus,
// die schon allein die Prüfung der Offline-Texte reißen (echte Produktnamen, Formeln), solange genug andere bleiben.
// Listenpunkte und Tabellenzeilen des Handbuchs sind eigene Sätze. Eine Stelle, deren Titel mehrere Wörter der Frage
// deckt, geht dem einzelnen Begriff vor; eine Wendung der Frage geht dem wörtlich genannten Titel vor.
import { CARD_HELP, TERMS, MANUAL, chapterParts } from '../../../../public/js/helptext.js';
import { textIssue } from '../../check.js';

const STOP = new Set(('der die das den dem des ein eine einer eines einem einen und oder aber ist sind war wird werden wurde '
  + 'wie was wann wo warum wieso weshalb wer welche welcher welches ich mir mich mein meine meinen meiner meines du dir dich dein deine '
  + 'im in am an auf aus bei mit nach von vor zu zum zur fur uber unter um bis es sich nicht kein keine kann konnen konnte '
  + 'muss musst gibt geht man hat habe haben hast noch nur auch so da dann wenn als ob sie er wir ihr bitte mal denn doch eigentlich '
  + 'genau gerade heute schon sehr viel viele mehr erklar erklare erklaren funktioniert funktionieren bedeutet bedeuten heisst '
  + 'wibosim etwas machen mache tun dabei dazu damit davon durch beim ohne gegen hier dort bringt bringen nutzt nutze ich lohnt '
  + 'sollte soll sollen will wollen darf durfen mochte wofur wozu woher wohin weiss gut richtig eigene eigenen jemand jetzt immer '
  + 'ab macht passiert passieren zeigt zeigen steht stehen bleibt bleiben bekomme bekommen kriege kriegen andere anderen anderer beeinflusst beeinflussen hoch unterschied unterschiede gibts nichts '
  + 'genau welchen welchem dafur daran darum warum wieviel lange zwischen durchs anzeigen angezeigt').split(/\s+/));
export const fold = (s) => String(s).toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss');
const ENDINGS = ['ungen', 'ung', 'en', 'er', 'es', 'e', 'n', 's', 'a'];
const stem1 = (w) => { for (const e of ENDINGS) if (w.length - e.length >= 4 && w.endsWith(e)) return w.slice(0, -e.length); return w; };
/** einfacher Stamm; zweimal gekürzt, damit Einzahl und Mehrzahl zusammenfallen („Turnier“, „Turniere“ → turni) */
/** Wörter, die der einfache Stamm mit anderen zusammenwirft („Seiten“ und „seit“, „Zeitung“ und „Zeit“) oder nicht trifft („Ligen“) */
const IRREG = { seite: 'seite', seiten: 'seite', ligen: 'liga', zeitung: 'zeitung', zeitungen: 'zeitung', wetter: 'wetter' };
export function stem(w) {
  if (IRREG[w]) return IRREG[w];
  const a = stem1(w);
  return a === w ? a : stem1(a);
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
  nachts: ['abendhandel'], abend: ['abendhandel'], wochenend: ['wochenend-portfolio', 'feierabend'],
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
  strom: ['energieindex', 'strom'], gas: ['erdgas'], ol: ['rohol'], olpreis: ['rohol'], gaspreis: ['erdgas'], strompreis: ['strompreis', 'energieindex'],
  gultig: ['gultigkeit'], lauft: ['ablauf'], zugeteilt: ['zuteilung'], zeichn: ['zeichnung', 'borsengang'],
  installier: ['hinzufugen', 'einrichten'], einricht: ['installieren'],
  find: ['such'], haltekost: ['finanzierungskosten'], zinskost: ['finanzierungskosten'],
  spinoff: ['abspaltung'], abspalt: ['abspaltung'],
  herabstuf: ['rating', 'abstufung'], abstuf: ['rating'], hochstuf: ['rating'], bonitat: ['rating'],
  gestreikt: ['streik'], streik: ['streik', 'proteste'], versteu: ['steuer', 'abgeltungsteuer'],
  tret: ['beitreten'], sicher: ['absichern'], tast: ['tastenbelegung'],
  wibocoin: ['kryptowahrung', 'krypto'], reverse: ['zusammenlegung'], gesprung: ['springt', 'eroffnungslucke'], sprung: ['eroffnungslucke'], schick: ['schicken', 'schreiben'], aufgab: ['tagesaufgab', 'wochenaufgab'], abzeich: ['saisonziel', 'meilenstein'],
};

/** Wendungen aus mehreren Wörtern (auf der gefalteten Frage): [Muster, Anfänge möglicher Ankerwörter der Frage, Begriffe der Hilfe] */
const WENDUNG = [
  [/\b(turbo|knock|ko|hebel|schein|zertifikat)\w*\b.*\b(uber nacht|ubers wochenende|uber das wochenende|lange[rn]? halt|halte(n|dauer)|jeden tag|taglich)\b|\b(uber nacht|lange[rn]? halt|halte(n|dauer)|jeden tag|taglich)\b.*\b(turbo|knock|ko|hebel|schein|zertifikat)/,
    ['nacht', 'wochen', 'halt', 'tag', 'lang', 'turbo', 'knock'], ['Finanzierungskosten']],
  [/\b(wibocoin|krypto|bitcoin|coin)\w*\b.*\b(halten|besitzen|hochstens|maximal|grenze|obergrenze|limit)\b/, ['wibocoin', 'krypto', 'bitcoin', 'coin'], ['Krypto-Grenze']],
  [/\b(auf )?fallende[n]? (kurse|preise)|\bkurse fallen\b|\bauf sinkende/, ['fall', 'sink'], ['Leerverkauf', 'Put']],
  [/\bzwangsweise|\bzwangs\w*|\bautomatisch (verkauft|geschlossen|glattgestellt)|\bglattgestellt/, ['zwang', 'automat', 'glatt'], ['Nachschuss', 'Margin']],
  [/\berste[nrs]? (aktie|order|kauf|trade)|\bzum ersten mal (kauf|handel)/, ['erst', 'mal'], ['erste Order']],
  [/\b(gultig|wie lange gilt|verfallt|lauft\w* ab)\b.*\border|\border\w*\b.*\b(gultig|gilt|verfallt|lauft\w* ab)\b/, ['gultig', 'gilt', 'verfall', 'order'], ['Gültigkeit']],
  [/\bgesetz\w*\b.*\b(durchs parlament|durch das parlament|entsteht|beschlossen|verabschiedet)|\bwie (entsteht|lauft) ein gesetz/, ['gesetz'], ['Weg eines Gesetzes']],
  [/\bfirmware\b.*\b(aufspiel|spiele|installier|aktualisier|update|neue)|\b(update|aktualisier|neue)\w*\b.*\bfirmware\b/, ['firmwar', 'updat', 'aktualisier', 'spiel'], ['Firmware installieren']],
  [/\b(infomonitor|gerat|display)\w*\b.*\bnachts?\b|\bnachts?\b.*\b(infomonitor|gerat|display)/, ['nacht', 'infomonitor', 'gerat'], ['Nachtruhe']],
  [/\bwie oft\b.*\b(aktualisier|erneuer|abruf|neu)|\b(aktualisier|abruf)\w*\b.*\bwie oft\b/, ['aktualisier', 'abruf', 'oft'], ['Aktualisierung']],
  [/\binnere[nrs]? wert\w*\b.*\b(optionsschein|schein|call|put)|\b(optionsschein|schein|call|put)\w*\b.*\binnere[nrs]? wert/, ['inner', 'wert'], ['Innerer Wert (Optionsschein)']],
  [/\b(optionsschein|schein|call|put)\w*\b.*\bvor\b.*\b(quartalszahl|zahlen|hauptversamml|zinsentscheid|ereignis|abstimmung)/, ['vor', 'teu', 'optionsschein'], ['Ereignisaufschlag']],
  [/\b(versteuer|besteuer|steuerpflichtig|steuerfrei)\w*|\bsteuer\w* (zahl|abfuhr|abzieh|einbehalt)|\b(zahl|zahle)\w* (ich )?(dafur |darauf )?steuer/, ['versteu', 'besteu', 'steu'], ['Steuer', 'Abgeltungsteuer']],
  [/\bschwelle\b.*\b(wandert|verschieb|ruckt|steigt|andert)|\b(wandert|verschieb|ruckt|steigt|andert)\w*\b.*\bschwelle\b/, ['schwell'], ['Finanzierungskosten']],
];

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', shy: '' };
const plain = (h) => String(h ?? '').replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|nbsp|shy);/g, (_, e) => ENT[e]).replace(/\s+/g, ' ').trim();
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
/** Synonymliste mit Schlüsseln als Stämme (Schlüssel dürfen als Wort oder Stamm geschrieben sein) */
// Ein Ziel mit Bindestrich zählt nur als Ganzes („Home-Bildschirm-App“ → homebildschirmapp), nicht zusätzlich mit jedem
// Teil: sonst sammelt ein einziges Synonym der Frage mehrere Treffer (home, bildschirm, app) und drängt genauere Stellen ab.
let SYNS = null;
const syns = () => (SYNS ??= Object.entries(SYN).map(([k, v]) => [stem(k), [...new Set(v.flatMap((x) => (x.includes('-') ? hTokens(x).slice(0, 2) : hTokens(x))))]]));
const synOf = (t) => {
  const out = [];
  // hat das Wort einen eigenen Eintrag, gilt nur dieser („ranglist“ nicht zusätzlich über „rang“ → Karriererang)
  const exakt = syns().some(([k]) => k === t);
  for (const [k, v] of syns()) if (t === k || (!exakt && k.length >= 4 && t.startsWith(k))) out.push(...v);
  return out;
};
const expand = (toks) => {
  const out = new Map();
  for (const t of toks) {
    if (!out.has(t)) out.set(t, 1);
    for (const y of synOf(t)) if (!out.has(y)) out.set(y, 0.9);
  }
  return out;
};
// ---------------------------------------------------------------- Index (einmal je Prozess)
let IDX = null;
const K1 = 1.3, B = 0.72, TITLE_W = 3, TITEL_BONUS = 1.25, TITEL_DECKT = 2;
/** ab so vielen Zeichen wird ein Handbuchabschnitt mit Begriffsliste in Unterabschnitte geteilt */
const LANG = 2000;
const flachText = (v) => (v == null || typeof v === 'boolean' ? '' : typeof v === 'string' || typeof v === 'number' ? String(v)
  : (Array.isArray(v) ? v : Object.values(v)).map(flachText).filter(Boolean).join(' '));
const satzEnde = (s) => { const t = plain(s); return !t || /[.!?:…]$/.test(t) ? t : `${t}.`; };
/**
 * Text eines Handbuchabschnitts für die Suche: Listenpunkte und Tabellenzeilen werden eigene Sätze („Zeile: Wert.“),
 * damit der Auszug einzelne Sätze wählen und solche auslassen kann, die allein die Prüfung reißen (Quellenangaben mit
 * echten Namen). Die Kopfzeile einer Tabelle zählt nur als Kurztext.
 */
function teilText(b) {
  const { h: _h, num: _n, ...rest } = b;
  const out = [], kopf = [];
  for (const [k, v] of Object.entries(rest)) {
    if (k === 'table' && v && Array.isArray(v.rows)) {
      const head = (v.head ?? []).map((x) => plain(flachText(x)));
      kopf.push(...head);
      // eine Kopfzelle, die mit „…“ endet, leitet ihre Spalte ein („meldet sich, wenn …“ + „der Kurs …“)
      for (const r of v.rows) {
        const [a, ...w] = r.map((x, j) => { const z = plain(flachText(x)); return /…$/.test(head[j] ?? '') ? `${head[j].replace(/\s*…$/, '')} ${z}` : z; });
        out.push(satzEnde(w.length ? `${a}: ${w.join(', ')}` : a));
      }
    } else if (Array.isArray(v)) for (const x of v) out.push(satzEnde(flachText(x)));
    else out.push(typeof v === 'object' && v ? satzEnde(flachText(v)) : plain(flachText(v)));
  }
  return { text: out.filter(Boolean).join(' '), kopf: plain(kopf.join(' ')) };
}
/** Dokumente der Hilfe: {title, kind, text, ref, link, tf: Map, len} */
export function hilfeIndex() {
  if (IDX) return IDX;
  const docs = [];
  const add = (title, text, ref, kind, link, extra = '') => {
    const tf = new Map();
    for (const t of hTokens(title)) tf.set(t, (tf.get(t) ?? 0) + TITLE_W);
    for (const t of hTokens(text)) tf.set(t, (tf.get(t) ?? 0) + 1);
    for (const t of hTokens(extra)) if (!tf.has(t)) tf.set(t, 1);   // Kurztext: nur Wörter, die sonst fehlen („Reverse Split“)
    const len = [...tf.values()].reduce((a, b) => a + b, 0);
    if (len) docs.push({ title, kind, text, ref, link, tf, len, ft: fold(title), tt: new Set(hTokens(title)), kt: new Set(hTokens(kind === 'Begriff' ? title : title.includes(': ') ? title.split(': ').pop() : '')), lead: kind === 'Handbuch' && title.includes(': ') && fold(title.split(': ').pop()).length >= 4 ? fold(title.split(': ').pop()) : null });
  };
  for (const [term, t] of Object.entries(TERMS)) {
    const text = [t.long ?? t.short, t.example && t.example !== '–' ? `Beispiel: ${t.example}` : '', t.effect ? `Wirkung im Spiel: ${t.effect}` : ''].filter(Boolean).join(' ');
    if (text) add(term, plain(text), { term }, 'Begriff', `Glossar: ${term}`, t.long ? plain(t.short ?? '') : '');
  }
  for (const [key, h] of Object.entries(CARD_HELP)) add(h.title, plain([h.what, ...(h.how ?? []), h.effect, h.tip ? `Tipp: ${h.tip}` : ''].filter(Boolean).join(' ')), { help: key }, 'Bereich', `Hilfe zum Bereich „${h.title}“`);
  for (const c of MANUAL) {
    const off = c.lead ? 1 : 0;
    chapterParts(c).forEach((p, i) => {
      const link = `Handbuch, Kapitel „${c.title}“`;
      const b = i >= off ? c.body[i - off] : null;
      // sehr lange Abschnitte mit Begriffsliste (Infomonitor: Seiten) in Unterabschnitte teilen: Der Abschnitt selbst
      // behält Einleitung und Hinweise (die Namen der Einträge nur als Kurztext), jeder Eintrag wird eine eigene Stelle mit eigenem Titel.
      // Sonst verliert der lange Abschnitt in BM25 gegen jeden kürzeren, der dasselbe Wort enthält.
      if (p.h && b && typeof b === 'object' && Array.isArray(b.defs) && b.defs.length >= 6 && p.text.length > LANG) {
        const { h: _h, num: _n, badge: _b, defs, ...rest } = b;
        const namen = defs.map(([k]) => plain(k).replace(/\s*(zuschaltbar|ab Firmware [\d.]+)$/, ''));
        const kopf = plain(Object.values(rest).flat().filter((x) => typeof x === 'string').join(' '));
        add(`${c.title}: ${plain(p.h)}`, `${plain(p.h)}: ${kopf}`, { book: c.id, para: i }, 'Handbuch', link, namen.join(', '));
        defs.forEach(([k, v], j) => add(`${c.title}: ${plain(p.h)}: ${namen[j]}`, `${namen[j]}: ${plain(v)}`, { book: c.id, para: i, def: j }, 'Handbuch', link));
        return;
      }
      const t = b && typeof b === 'object' ? teilText(b) : { text: p.text, kopf: '' };
      const text = plain(p.h ? `${p.h}: ${t.text}` : t.text);
      const lead = p.h ? plain(p.h) : text.match(/^([^:]{3,40}):\s/)?.[1];
      add(lead ? `${c.title}: ${lead}` : c.title, text, { book: c.id, para: i }, 'Handbuch', link, t.kopf);
    });
  }
  const zaehle = () => { const df = new Map(); for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1); return df; };
  // zusammengesetzte Begriffe im Titel zusätzlich in ihren Teilen („Firmenverkauf“ → firm + verkauf)
  const df0 = zaehle();
  for (const d of docs) {
    if (d.kind !== 'Begriff') continue;
    for (const t of [...d.tt]) for (const x of zerlege({ df: df0 }, t, true)) { d.tf.set(x, (d.tf.get(x) ?? 0) + TITLE_W); d.len += TITLE_W; (d.tp ??= new Set()).add(x); }
  }
  const df = zaehle();
  const avg = docs.reduce((a, d) => a + d.len, 0) / docs.length;
  IDX = { docs, df, avg, N: docs.length };
  return IDX;
}

const idf = (I, t) => { const n = I.df.get(t) ?? 0; return n ? Math.log(1 + (I.N - n + 0.5) / (n + 0.5)) : 0; };

/**
 * Zusammengesetztes Wort, das in der Hilfe nicht vorkommt, in zwei bekannte Teile zerlegen („Bevölkerungsstimmung“ →
 * bevolker + stimm, „Weizenpreis“ → weiz + prei); Fugen-s wird abgetrennt. Liefert [] ohne passende Zerlegung.
 */
function zerlege(I, w, auchBekannt = false) {
  if (w.length < 7 || (!auchBekannt && I.df.has(w))) return [];
  let best = null;
  for (let i = 3; i <= w.length - 3; i++) {
    const l = w.slice(0, i), r = w.slice(i);
    const ls = [l, l.endsWith('s') && l.length > 4 ? l.slice(0, -1) : null].filter(Boolean).map(stem).find((x) => I.df.has(x) || syns().some(([k]) => k === x));
    const rs = stem(r);
    if (!ls || !(I.df.has(rs) || syns().some(([k]) => k === rs))) continue;
    const q = Math.min(ls.length, rs.length);
    if (!best || q > best.q) best = { q, parts: [ls, rs] };
  }
  return best?.parts ?? [];
}

/** Frage → Wörter (Stämme) mit ihren Suchbegriffen: {w, toks: Map(Stamm → Gewicht)} */
function frageWoerter(I, q) {
  const out = new Map();
  const roh = new Map();   // Stamm → Wort der Frage, aus dem er stammt („clan-fonds“ → clan, fond)
  out.roh = roh;
  const put = (w, t, g) => {
    const e = out.get(w) ?? out.set(w, new Map()).get(w);
    if ((e.get(t) ?? 0) < g) e.set(t, g);
  };
  for (const raw of fold(plain(q)).split(/[^a-z0-9-]+/)) {
    if (!raw) continue;
    const parts = raw.split('-').filter((p) => p.length >= 2 && !STOP.has(p));
    if (!parts.length) continue;
    const ws = parts.map(stem);
    for (const w of ws) if (!roh.has(w)) roh.set(w, raw);
    if (parts.length > 1) for (const t of [raw.split('-').filter(Boolean).join('-'), stem(raw.replace(/-/g, ''))]) for (const w of ws) { put(w, t, 1); for (const y of synOf(t)) put(w, y, 0.9); }
    for (const w of ws) {
      put(w, w, 1);
      for (const y of synOf(w)) put(w, y, 0.9);
      for (const x of zerlege(I, w)) { put(w, x, 0.75); for (const y of synOf(x)) put(w, y, 0.65); }
    }
  }
  // Wendungen aus mehreren Wörtern („über Nacht halten“ → Finanzierungskosten); hängen am Ankerwort der Wendung
  const fq = fold(plain(q));
  const wend = new Set();
  out.wend = wend;
  for (const [re, anker, ziele] of WENDUNG) {
    if (!re.test(fq)) continue;
    const w = [...out.keys()].find((k) => anker.some((a) => k.startsWith(a))) ?? [...out.keys()][0];
    if (!w) continue;
    for (const t of ziele.flatMap((x) => hTokens(x))) { put(w, t, 0.95); wend.add(t); }
  }
  return out;
}

/** BM25-Suche: Liste {title, kind, text, ref, link, score, cover} absteigend; cover = Anteil der Fragewörter im Treffer */
export function hilfeSuche(q, k = 5) {
  const I = hilfeIndex();
  const W = frageWoerter(I, q);
  if (!W.size) return [];
  const words = [...W.keys()];
  // jeder Suchbegriff einmal, mit dem höchsten Gewicht und den Fragewörtern, aus denen er stammt
  const qt = new Map();
  for (const [w, toks] of W) for (const [t, g] of toks) {
    const e = qt.get(t) ?? qt.set(t, { g: 0, von: new Set() }).get(t);
    e.g = Math.max(e.g, g); e.von.add(w);
  }
  const raw = [...new Set(fold(plain(q)).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w)))];
  const fq = fold(q);
  // erster ganzer Titel (Begriff oder Abschnittstitel) in der Frage, bei gleicher Stelle der längste
  let erster = null, ersterAt = Infinity;
  for (const d of I.docs) for (const t of [d.kind === 'Begriff' ? d.ft : null, d.lead]) {
    if (!t || t.length < 4) continue;
    const m = new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).exec(fq);
    if (!m) continue;
    const at = m.index + m[1].length;
    if (at < ersterAt || (at === ersterAt && t.length > erster.length)) { erster = t; ersterAt = at; }
  }
  const ganz = I.docs.some((d) => d.kind !== 'Handbuch' && d.ft.length >= 4 && fq.includes(d.ft));
  const res = [];
  for (const d of I.docs) {
    let s = 0, hit = 0;
    const hitBase = new Set();
    for (const [t, { g, von }] of qt) {
      const f = d.tf.get(t);
      if (!f) continue;
      hit++;
      for (const w of von) hitBase.add(w);
      const i = idf(I, t);
      s += g * i * (f * (K1 + 1)) / (f + K1 * (1 - B + B * d.len / I.avg));
    }
    if (!hit) continue;
    const cover = words.length ? hitBase.size / words.length : 0;
    const wendTitel = d.kt.size > 0 && [...d.kt].every((t) => W.wend.has(t));
    if (d.ft.length >= 3 && fq.includes(d.ft)) s *= 1.8;          // ganzer Titel steht in der Frage
    else if (d.lead && fq.includes(d.lead)) s *= d.lead.includes(' ') ? 1.8 : 1.5;   // Abschnittstitel des Handbuchs steht in der Frage
    // eine Wendung der Frage nennt genau den Titel („Turbo über Nacht“ → Finanzierungskosten)
    else if (wendTitel) s *= 1.8;
    // ein Synonym der Frage ist genau der Titel („shorten“ → Leerverkauf), solange die Frage keinen Titel wörtlich nennt
    else if (!ganz && d.kt.size && words.some((w) => [...d.kt].every((t) => (W.get(w).get(t) ?? 0) >= 0.9))) s *= 1.5;
    // nennt die Frage mehrere ganze Titel, geht der erste vor („Preisspanne bei einem Börsengang“ → Preisspanne); trägt
    // eine Wendung die Frage, geht deren Titel vor („Wird meine Dividende versteuert?“ → Abgeltungsteuer, nicht Dividende)
    if (W.wend.size ? wendTitel : erster && (d.ft === erster || d.lead === erster)) s *= 1.45;
    if (d.kind === 'Begriff') s *= 1.12;
    if (d.ref.def != null) s *= 0.8;                             // Eintrag eines geteilten Abschnitts: Abschnitt und Begriffe gehen vor
    const tw = d.ft.split(/[^a-z0-9]+/);
    const titel = raw.some((w) => tw.some((x) => x === w || (x.startsWith(w) && w.length >= 4)))
      // Teil eines zerlegten Worts steht im Titel, ein Synonym ist genau der Titel („shorten“ → Leerverkauf) oder die
      // Frage nennt beide Teile eines zusammengesetzten Titels („Firma verkaufen“ → Firmenverkauf)
      || words.some((w) => [...W.get(w)].some(([t, g]) => d.tt.has(t) && (g === 0.75 || g === 0.95 || (g === 0.9 && d.tt.size <= 2))))
      || (d.tp && words.filter((w) => d.tp.has(w)).length >= 2);
    if (titel) s *= TITEL_BONUS;
    // Titel deckt mehrere Wörter der Frage (wörtlich oder als Synonym; Wörter mit Bindestrich zählen einmal): die genauere
    // Stelle geht vor („Hebelprodukte im Clan-Fonds“ → Abschnitt „Battles und Clan-Fonds“ statt Begriff Clan-Fonds)
    const nT = new Set(words.filter((w) => [...W.get(w)].some(([t, g]) => g >= 0.9 && d.tt.has(t))).map((w) => W.roh.get(w))).size;
    if (nT >= 2) s *= TITEL_DECKT ** (nT - 1);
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
  const alle = String(hit.text).replace(/^Tipp:\s*/, '').split(SENT).map((x) => x.trim()).filter((x) => x.length >= 12);
  // Sätze, die schon allein die Prüfung der Offline-Texte reißen (echte Produktnamen in Anleitungen, Formeln), auslassen,
  // solange genug andere übrig bleiben
  const sauber = alle.filter((x) => !textIssue(x));
  const ss = sauber.length >= Math.min(min, alle.length) ? sauber : alle;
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
