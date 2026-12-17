// Handbuch für den reMarkable: Gliederung (Teile → Kapitel → Abschnitte → Karten) und Satz als PDF je Gerät.
//
// Quelle sind die Texte des Spiels: Kapitel aus public/js/helptext.js MANUAL, die Karten-Hilfen (CARD_HELP, „?“ an den
// Überschriften) beim Kapitel, zu dem sie gehören, das Glossar aus TERMS und public/js/glossary.js. Dazu ein Kapitel zum
// reMarkable selbst (REMARKABLE_CHAPTER), zusammengestellt aus den Hinweisen der Einstellungen und der Hilfe
// „Vorschläge vom reMarkable“. bookModel() liefert die Gliederung als reine Daten – das EPUB (epub.js) und das PDF
// (handbuchPdf) setzen beide daraus, damit Aufbau und Nummern übereinstimmen.
//
// PDF (Vorgabe für das Gerät): Seitengröße = Bildschirm wie bei allen Unterlagen (pdf.js DEVICES), Move eine Spalte,
// Paper Pro und reMarkable 2 zwei. Seite 1: Titel und Inhaltsverzeichnis mit Seitenzahlen (Probelauf, twoPass). Jeder Teil
// beginnt auf einer neuen Seite mit kurzer Einleitung und Kapitelübersicht, das erste Kapitel folgt direkt darunter;
// jedes weitere Kapitel beginnt auf einer neuen Seite. Seitenwechsel nur über fresh(): eine gerade begonnene, noch leere
// Seite wird nie ein zweites Mal umgebrochen – so entsteht keine leere Seite. Lesezeichen in drei Ebenen (Teil, Kapitel,
// Abschnitt); Kopfzeile mit Kapitel und Seitenzahl. Graustufen-tauglich: Schwarz, Grau, ein dunkles Rot für Linien.
import { MANUAL, TERMS, CARD_HELP } from '../../public/js/helptext.js';
import { GLOSSARY } from '../../public/js/glossary.js';
import { createHash } from 'node:crypto';
import { C, F, DEVICES, bindUnits, fitText, twoPass, pdfReady } from './pdf.js';

// ================================================================ Inhalt: Kapitel zum reMarkable
const RMV = CARD_HELP.remarkablevorschlaege ?? {};
/** Kapitel „reMarkable“ im Format von MANUAL (helptext.js) – nur für das Handbuch auf dem Gerät */
export const REMARKABLE_CHAPTER = {
  id: 'remarkable', title: 'reMarkable: Zeitung, Mappen und Formulare',
  lead: 'Koppelst du ein reMarkable, liegen Morgenausgabe, Berichte und Mappen als Seiten auf dem Gerät. Formulare kreuzt du mit dem Stift an; im Spiel werden daraus Vorschläge, die erst gelten, wenn du sie bestätigst.',
  body: [
    {
      h: 'Koppeln',
      steps: [
        'Auf my.remarkable.com unter „Gerät verbinden › Browser“ anmelden und einen <b>Einmalcode</b> holen (8 Zeichen, gilt nur kurz).',
        'Im Spiel unter Profil → Selten gebraucht → „reMarkable koppeln“ den Code eingeben und „Koppeln“ drücken.',
        'Unter „Gerät“ dein Modell wählen: Paper Pro Move, Paper Pro oder reMarkable 2. Danach richten sich Seitengröße, Spalten und Kästchen aller Unterlagen.',
      ],
      note: 'Die Verbindung läuft über die reMarkable-Cloud und nutzt eine inoffizielle Schnittstelle – sie kann sich ändern; je nach Konto ist ein Connect-Abo nötig. Der Zugang wird verschlüsselt gespeichert und nie angezeigt.',
    },
    {
      h: 'Was kommt wann',
      text: 'Uhrzeiten gelten in der Zeitzone der Börse. Jede Unterlage schaltest du unter „Was kommt wann?“ einzeln ein und aus.',
      table: {
        head: ['Unterlage', 'Wann'],
        rows: [
          ['Wiborischer Kurier', 'an Handelstagen vor der Eröffnung (Morgenausgabe)'],
          ['Formulare des Tages', 'mit der Morgenausgabe: Ordermappe, Tipp-Bogen, Zeichnungsschein (nur bei laufendem Börsengang), Stimmzettel (nur bei anstehender HV) – nur was Inhalt hat'],
          ['Tipp-Bogen nach Börsenstart', '15 Minuten nach der Eröffnung, nur bei neuen Fragen'],
          ['Tipp-Bogen abends', 'zur Uhrzeit des Abendberichts, nur bei neuen Fragen'],
          ['Wochenplan', 'montags'],
          ['Abendbericht', 'an Handelstagen nach Handelsschluss'],
          ['Wochenbericht', 'samstags, mit deinen Tagebuchseiten der Woche'],
          ['Analystenmappe', 'Knopf „Auf reMarkable senden“ auf der Wertpapier-Seite; wahlweise für Depotwerte am Vortag der Quartalszahlen'],
          ['Börsenprospekt', 'zu jedem Börsengang oder nur für Werte auf der Merkliste'],
          ['HV-Einladung', 'für Aktien im Depot: Tagesordnung und Stimmzettel'],
          ['Vorstandsmappe', 'für Gründer nach jedem Quartalsbericht, wahlweise auch der Monats-Zwischenstand'],
          ['Beschlussbogen', 'für Gründer mit der Vorstandsmappe, wahlweise täglich mit der Morgenausgabe'],
          ['Handbuch', 'Knopf „Handbuch senden“'],
        ],
      },
    },
    {
      h: 'Ordner auf dem Gerät',
      defs: [
        ['WiBoSim/Zeitung', 'Morgenausgabe, Wochenplan, Abend- und Wochenbericht'],
        ['WiBoSim/Mappen', 'Analystenmappe, Börsenprospekt, HV-Einladung, Vorstandsmappe'],
        ['WiBoSim/Formulare', 'nur offene Formulare'],
        ['WiBoSim/Formulare/Erledigt', 'nur mit der Einstellung „Abgelaufene Formulare: verschieben“'],
        ['WiBoSim/Tagebuch', 'Tagebuch-Vorlage und eigene Notizbücher'],
        ['WiBoSim/Handbuch', 'dieses Handbuch'],
      ],
      text: 'Ältere Ausgaben räumt WiBoSim je Ordner und Art selbst weg („Aufbewahren“: die letzten 3 bis 30 je Art) – nur eigene Dokumente, andere bleiben unberührt.',
    },
    {
      h: 'Formulare zum Ankreuzen',
      text: 'Jedes Formular trägt oben eine Kennung (zum Beispiel OM-7K3QX), die auch im Dokumentnamen und in der Fußzeile steht. Kreuze kommen in die Kästchen, die Beschriftung steht daneben. Von Hand schickst du ein Formular unter „Vom reMarkable“ → „Formulare“.',
      defs: [
        ['Ordermappe', 'Werte aus Depot und Merkliste: Kauf oder Verkauf, eine feste Menge (bei Bestand auch „alle“), Limit (Markt, 1 %, 2 % oder 5 %), gültig heute oder 1 Woche.'],
        ['Tipp-Bogen', 'offene Fragen des Tippspiels: eine Antwort und die Sicherheit (vorsichtig, normal, sicher). Unter jeder Frage steht ihr Tippschluss.'],
        ['Zeichnungsschein', 'laufende Börsengänge: eine feste Menge oder „streichen“.'],
        ['Stimmzettel', 'offene Hauptversammlungen deiner Depotwerte: je Tagesordnungspunkt Ja, Nein oder Enthaltung.'],
        ['Beschlussbogen', 'nur für Gründer, vertraulich: die Hebel deiner Firma, die du gerade ändern darfst, mit dem jetzigen Wert und einer Empfehlung.'],
        ['Analystenmappe', 'letzte Seite „Zum Ankreuzen“: Merkliste, Kursalarm oder „morgen in die Ordermappe“.'],
      ],
      note: 'Ordermappe, Zeichnungsschein und Beschlussbogen gelten 3 Handelstage, der Stimmzettel bis zum Ende seiner letzten Abstimmung, der Tipp-Bogen bis zum spätesten Tippschluss seiner Fragen. Die Frist steht im Kopf des Formulars.',
    },
    {
      h: 'Tipp-Bogen und Fristen',
      list: [
        'Morgens kommt ein Tipp-Bogen mit den Formularen des Tages, wenn Fragen offen sind.',
        '„Tipp-Bogen nach Börsenstart“: 15 Minuten nach der Eröffnung ein kurzer Bogen mit den Fragen der Tagesrunde („Schließt der WIBO-10 höher?“ bis Handelsschluss, Zahlen und Zinsentscheid bis zur nächsten Vorbörse).',
        '„Tipp-Bogen abends“: zur Uhrzeit des Abendberichts ein Bogen mit den Fragen der Abendrunde, die bis zur Vorbörse am nächsten Morgen laufen.',
        'Keine Frage kommt zweimal: Ein neuer Bogen enthält nur Fragen, die auf keinem offenen Bogen stehen. Ein Tipp-Bogen gilt bis zum Tippschluss seiner letzten Frage.',
        'Ein Tipp zählt nur, wenn du ihn vor dem Tippschluss seiner Frage im Spiel bestätigst. War die Frage beim Abholen schon geschlossen, kam der Tipp zu spät.',
      ],
      tip: 'Beide zusätzlichen Tipp-Bögen gibt es nur mit „Formulare täglich mit der Morgenausgabe“; jeder lässt sich einzeln abschalten.',
    },
    {
      h: 'Abholen',
      list: [
        'Im Spiel unter „Vom reMarkable“ auf „Formulare abholen“ tippen – oder warten: Solange ein Formular offen ist, holt WiBoSim regelmäßig ab, an Handelstagen außerdem 10 Minuten vor der Eröffnung, mittags und 30 Minuten vor Schluss.',
        'Solange ein Tipp-Bogen offen ist, wird zusätzlich 15 Minuten vor jedem Tippschluss abgeholt.',
        'Erkannt werden Kreuze in den Kästchen. Zwei Kreuze, wo eines gemeint ist, machen den Vorschlag unklar – dann wählst du im Spiel die gemeinte Antwort.',
      ],
    },
    { h: 'Vorschläge bestätigen', text: RMV.what, list: RMV.how, note: RMV.tip },
    {
      h: 'Nach dem Bestätigen: ein leeres Formular',
      text: [
        'Ist über alle Vorschläge eines Formulars entschieden – bestätigt oder verworfen –, ist es erledigt: Es verschwindet vom reMarkable, und ein leeres Formular derselben Art mit neuer Kennung kommt an seine Stelle. So kreuzt du immer auf einem frischen Bogen an.',
        'Ein Ersatz kommt nur, wenn es gerade etwas anzukreuzen gibt und noch kein neueres Formular derselben Art offen ist; er zählt nicht zur Tagesgrenze. Unklare und offene Vorschläge halten das Formular auf dem Gerät.',
      ],
      note: 'Gilt für Ordermappe, Zeichnungsschein, Tipp-Bogen, Stimmzettel und Beschlussbogen – nicht für die Analystenmappe und die Tagebuch-Vorlage.',
    },
    {
      h: 'Beschlussbogen für Gründer',
      text: 'Mit jeder Vorstandsmappe kommt der Beschlussbogen, sofern du gerade einen Hebel ändern darfst; mit „Beschlussbogen täglich mit der Morgenausgabe“ auch an Handelstagen mit den Formularen.',
      list: [
        'Feste Stufen für Preis, Forschung, Ausrichtung, Kredit, Dividende, Prognose, Lohn und Werbung – nur die Hebel, die nach den Regeln des Spiels gerade änderbar sind.',
        'Ein Kreuz bei „jetzt“ heißt: bleibt, wie es ist.',
        'Alle Hebel der Vorstandssitzung werden ein gemeinsamer Vorschlag, Lohn und Werbung je einer. Bestätigen kann nur der Gründer; es gelten dieselben Prüfungen wie in der Firmensteuerung.',
      ],
    },
    {
      h: 'Tagebuch',
      text: 'In „WiBoSim/Tagebuch“ liegt auf Wunsch eine Vorlage mit einer Seite je Handelstag; eigene Notizbücher in diesem Ordner gehen ebenso. Neue und geänderte Seiten kommen beim Abholen als Bild ins Spiel (ohne Texterkennung, gesucht wird nach Datum), und der Wochenbericht zeigt sie unter „Deine Woche in Notizen“.',
    },
    {
      h: 'Einstellungen und Tagesgrenze',
      defs: [
        ['Abgelaufene Formulare', 'verfallene und abgelöste Formulare sofort vom reMarkable entfernen (Vorgabe) oder nach „Formulare/Erledigt“ verschieben. Erkannte Kreuze bleiben im Spiel unter „Vom reMarkable“ sichtbar. Mappen bleiben immer liegen.'],
        ['Aufbewahren', 'die letzten 3 bis 30 Ausgaben je Art'],
        ['Höchstens je Tag', 'Vorgabe 6 Sendungen; die Formulare des Tages zählen zusammen als eine. Testversand, Abholen und der Ersatz nach dem Bestätigen zählen nicht.'],
        ['Handbuch als', 'PDF (Vorgabe): Seiten im Format deines Geräts mit Inhaltsverzeichnis, Seitenzahlen und Lesezeichen; „Inhalt“ oben rechts auf jeder Seite springt zurück zum Verzeichnis. EPUB: E-Book, Schriftgröße und Ränder stellst du am reMarkable selbst ein.'],
      ],
    },
  ],
};

// ================================================================ Gliederung
/** Teile des Handbuchs: Kapitel (IDs aus MANUAL bzw. REMARKABLE_CHAPTER) in Lesereihenfolge, kurze Einleitung je Teil */
export const PARTS = [
  { id: 'einstieg', title: 'Erste Schritte', intro: 'Wie ein Handelstag abläuft, wie du deine erste Order aufgibst, was nach und nach freigeschaltet wird und wie WiBoSim als App aufs Handy kommt.', chapters: ['start', 'app'] },
  { id: 'maerkte', title: 'Handeln & Märkte', intro: 'Ordertypen und Gebühren, wie Kurse entstehen, Bilanz und Rating, Werkzeuge zum Absichern, Hebelprodukte, Steuern sowie der Handel am Abend und am Wochenende.', chapters: ['handeln', 'kurse', 'bilanz', 'werkzeuge', 'hebel', 'steuern', 'feierabend'] },
  { id: 'firma', title: 'Deine Firma', intro: 'Gründen, führen und an die Börse bringen – mit Vorstandssitzung, Hauptversammlung, Zukäufen und der Unternehmer-Liga.', chapters: ['firma'] },
  { id: 'politik', title: 'Politik & Wirtschaft', intro: 'Zentralbank, Energie und Gesetze: was außerhalb der Börse geschieht und wie es auf die Kurse wirkt.', chapters: ['wirtschaft', 'energie', 'politik'] },
  { id: 'wettbewerbe', title: 'Wettbewerbe & Wertung', intro: 'Battles, Turniere, Clans und Rivalen, dazu Punkte, Ranglisten, Karriere und der Saisonwechsel.', chapters: ['wettbewerb', 'punkte'] },
  { id: 'geraete', title: 'reMarkable & Infomonitor', intro: 'Das Spiel auf Papier und E-Ink: Zeitung, Mappen und Formulare auf dem reMarkable, der Infomonitor als Anzeige für den Schreibtisch.', chapters: ['remarkable', 'infomonitor'] },
  { id: 'nachschlagen', title: 'Nachschlagen', intro: 'Alle Fachbegriffe von A bis Z, mit Beispielen, ihrer Wirkung im Spiel und Verweisen.', chapters: ['glossar'] },
];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

const many = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const strip = (h) => String(h ?? '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const slug = (t) => `g-${String(t).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x'}-${createHash('sha1').update(String(t)).digest('hex').slice(0, 6)}`;
/** Bausteine eines Abschnitts in der Reihenfolge ihrer Schlüssel (wie js/handbook.js) */
const BLOCK_KEYS = new Set(['text', 'steps', 'list', 'defs', 'table', 'tip', 'note', 'warn']);
function blocksOf(b) {
  const out = [];
  for (const [k, v] of Object.entries(b)) {
    if (!BLOCK_KEYS.has(k) || v == null) continue;
    if ((k === 'steps' || k === 'list' || k === 'defs') && !v.length) continue;
    if (k === 'text' || k === 'tip' || k === 'note' || k === 'warn') { const t = many(v).filter((x) => strip(x)); if (t.length) out.push([k, t]); continue; }
    out.push([k, v]);
  }
  return out;
}

/** Glossar: Begriffe aus TERMS (ausführlich) und GLOSSARY (Kurztext „Begriff: Erklärung“), alphabetisch */
export function glossaryEntries() {
  const keys = [...new Set([...Object.keys(TERMS), ...Object.keys(GLOSSARY)])].sort((a, b) => a.localeCompare(b, 'de'));
  return keys.map((k) => {
    const t = TERMS[k] ?? {};
    const short = String(t.short ?? GLOSSARY[k] ?? '').replace(/^[^:]{1,80}:\s*/, '');
    return { term: k, id: slug(k), short, long: t.long ?? '', example: t.example ?? '', effect: t.effect ?? '', see: (t.see ?? []).filter((x) => TERMS[x] || GLOSSARY[x]) };
  }).filter((e) => strip(e.long || e.short));
}
/** Anfangsbuchstabe für die Buchstabenköpfe (Umlaute unter ihrem Grundbuchstaben, Ziffern und Zeichen unter „0–9“) */
export const letterOf = (t) => { const c = String(t).normalize('NFKD').charAt(0).toUpperCase(); return /[A-Z]/.test(c) ? c : '0–9'; };

/**
 * Gliederung des Handbuchs als reine Daten.
 * @returns {{parts: Array<{id, num, title, intro, chapters: Array<{id, num, title, lead, sections: Array<{id, num, h, badge, step, blocks, cards?}>}>}>, glossary: {letters: Array<{letter, id, entries}>, count: number}, chapters: number}}
 */
export function bookModel() {
  const source = new Map([...MANUAL, REMARKABLE_CHAPTER].map((c) => [c.id, c]));
  // Kapitel, die (noch) keinem Teil zugeordnet sind, kommen ans Ende des letzten Inhaltsteils – nichts geht verloren
  const placed = new Set(PARTS.flatMap((p) => p.chapters));
  const extra = [...source.keys()].filter((id) => !placed.has(id));
  const parts = PARTS.map((p, i) => ({ ...p, chapters: i === PARTS.length - 2 ? [...p.chapters, ...extra] : p.chapters }));
  // Karten-Hilfen beim Kapitel, zu dem sie gehören (die reMarkable-Vorschläge stehen schon im Kapitel reMarkable)
  const cardsOf = new Map();
  for (const [key, h] of Object.entries(CARD_HELP)) {
    if (key === 'remarkablevorschlaege') continue;
    const ch = source.has(h.chapter) ? h.chapter : 'start';
    if (!cardsOf.has(ch)) cardsOf.set(ch, []);
    cardsOf.get(ch).push({ key, h });
  }
  const entries = glossaryEntries();
  const terms = new Set(entries.map((e) => e.term));
  let n = 0;
  const outParts = parts.map((p, pi) => ({
    id: `teil-${p.id}`, num: ROMAN[pi] ?? String(pi + 1), title: p.title, intro: p.intro,
    chapters: p.chapters.map((cid) => {
      if (cid === 'glossar') return { id: 'glossar', num: ++n, title: 'Glossar', lead: 'Fachbegriffe aus dem Spiel, alphabetisch. Umlaute stehen unter ihrem Grundbuchstaben.', sections: [], glossary: true };
      const c = source.get(cid);
      if (!c) return null;
      const num = ++n;
      const sections = [];
      let k = 0;
      const loose = [];
      for (const b of c.body) {
        if (typeof b === 'string') { loose.push(b); continue; }
        if (!b.h) { loose.push(...blocksOf(b).flatMap(([kk, v]) => (kk === 'text' ? v : []))); continue; }
        sections.push({ id: `k-${cid}-${++k}`, num: `${num}.${k}`, h: b.h, badge: b.badge ?? '', step: b.num ?? null, blocks: blocksOf(b) });
      }
      const cards = (cardsOf.get(cid) ?? []).sort((a, b) => strip(a.h.title).localeCompare(strip(b.h.title), 'de')).map(({ key, h }) => ({
        id: `karte-${key}`, title: h.title,
        blocks: [
          h.what ? ['text', many(h.what)] : null,
          h.how?.length ? ['list', many(h.how)] : null,
          h.effect ? ['text', [`<b>Wirkung:</b> ${many(h.effect).join(' ')}`]] : null,
          h.tip ? ['tip', [many(h.tip).join(' ')]] : null,
        ].filter(Boolean),
        terms: (h.terms ?? []).filter((t) => terms.has(t)),
      })).filter((x) => x.blocks.length);
      if (cards.length) sections.push({ id: `k-${cid}-karten`, num: `${num}.${++k}`, h: 'Karten im Spiel', badge: '', step: null, blocks: [['text', ['Was die Karten zu diesem Kapitel zeigen – dieselben Texte wie hinter dem „?“ an ihren Überschriften.']]], cards });
      return { id: `kap-${cid}`, cid, num, title: strip(c.title), lead: c.lead ?? '', loose, sections };
    }).filter(Boolean),
  }));
  // Glossar nach Buchstaben
  const letters = [];
  for (const e of entries) {
    const L = letterOf(e.term);
    if (letters.at(-1)?.letter !== L) letters.push({ letter: L, id: `glossar-${L === '0–9' ? '0' : L}`, entries: [] });
    letters.at(-1).entries.push(e);
  }
  return { parts: outParts, glossary: { letters, count: entries.length }, chapters: n };
}

// ================================================================ Satz: Text mit Auszeichnungen
const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", shy: '', thinsp: ' ', ndash: '–', mdash: '—', hellip: '…', bdquo: '„', ldquo: '“' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()] ?? m));
const BOLD = new Set(['b', 'strong', 'kbd']);
/**
 * Hilfetext (etwas HTML) → Wörter aus Stücken mit Schnitt: [[{t, b}]] bzw. {br: true}. Getrennt wird nur an Leerraum –
 * „<b>A</b>:“ bleibt ein Wort. Fett: b, strong, kbd; andere Auszeichnungen werden zu normalem Text.
 */
export function richWords(html) {
  const s = String(html ?? '');
  const words = [];
  let cur = null, bold = 0, last = 0;
  const textPart = (raw) => {
    for (const piece of bindUnits(decode(raw)).split(/([ \t\r\n]+)/)) {
      if (!piece) continue;
      if (/^[ \t\r\n]+$/.test(piece)) { cur = null; continue; }
      if (!cur) { cur = []; words.push(cur); }
      cur.push({ t: piece, b: bold > 0 });
    }
  };
  for (const m of s.matchAll(/<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9]*)[^>]*>/g)) {
    textPart(s.slice(last, m.index));
    last = m.index + m[0].length;
    const tag = m[2].toLowerCase();
    if (tag === 'br') { words.push({ br: true }); cur = null; } else if (BOLD.has(tag)) bold = Math.max(0, bold + (m[1] ? -1 : 1));
  }
  textPart(s.slice(last));
  return words;
}

/** Wörter auf Zeilen verteilen (Flattersatz, Trennung langer Wörter wie Layout.wrap) → [{words, w}] */
export function wrapRich(L, words, size, width, fR = F.r, fB = F.sb) {
  const fo = (sg) => (sg.b ? fB : fR);
  const ww = (w) => w.reduce((a, sg) => a + L.width(sg.t, fo(sg), size), 0);
  const sp = L.width(' ', fR, size);
  const lines = [];
  let line = { words: [], w: 0 };
  const flush = () => { if (line.words.length) lines.push(line); line = { words: [], w: 0 }; };
  for (const word0 of words) {
    if (word0.br) { flush(); continue; }
    let word = word0, w = ww(word);
    if (line.words.length && line.w + sp + w > width) {
      const room = width - line.w - sp;
      const one = word.length === 1 ? word[0] : null;
      const cut = one && one.t.length >= 10 && room > width * 0.25 ? L.cut(one.t, fo(one), size, room) : null;
      if (cut) { line.words.push([{ ...one, t: cut[0] }]); line.w += sp + L.width(cut[0], fo(one), size); word = [{ ...one, t: cut[1] }]; w = ww(word); }
      flush();
    }
    line.words.push(word); line.w += (line.words.length > 1 ? sp : 0) + w;
    // überlanges Einzelwort: hart trennen
    while (line.words.length === 1 && line.w > width && line.words[0].length === 1 && line.words[0][0].t.length > 4) {
      const sg = line.words[0][0];
      const c = L.cut(sg.t, fo(sg), size, width, true) ?? L.hard(sg.t, fo(sg), size, width);
      lines.push({ words: [[{ ...sg, t: c[0] }]], w: L.width(c[0], fo(sg), size) });
      line = { words: [[{ ...sg, t: c[1] }]], w: L.width(c[1], fo(sg), size) };
    }
  }
  flush();
  return lines;
}
function drawLine(L, ln, x, y, size, color, fR = F.r, fB = F.sb) {
  const sp = L.width(' ', fR, size);
  let cx = x;
  for (const w of ln.words) {
    for (const sg of w) { const f = sg.b ? fB : fR; L.text(sg.t, cx, y, f, size, color); cx += L.width(sg.t, f, size); }
    cx += sp;
  }
}

// ================================================================ Satz: Bausteine
/** Schriftgrößen (pt vor Gerätefaktor): Grundschrift 9 pt – auf dem Move etwa Taschenbuchgröße */
const SZ = { body: 9, small: 7.8, table: 7.9, sec: 11.2, card: 9.4, chap: 17, part: 21, lead: 1.42 };

/** neue Seite – außer die laufende ist gerade erst begonnen und noch leer (nie zwei Umbrüche hintereinander) */
export function fresh(L) {
  if (L.pageNo > 0 && L.col === 0 && L.y <= (L.pageTop0 ?? L.top) + 0.5) return false;
  L.newPage();
  return true;
}

function para(L, html, o = {}) {
  const size = o.size ?? L.z(SZ.body), lead = size * (o.lead ?? SZ.lead), ind = o.indent ?? 0;
  const fR = o.fR ?? F.r, fB = o.fB ?? F.sb, color = o.color ?? C.ink;
  const lines = wrapRich(L, richWords(html), size, L.colW - ind, fR, fB);
  if (!lines.length) return;
  L.need(Math.min(lines.length, 2) * lead + (o.keep ?? 0));
  for (let i = 0; i < lines.length; i++) {
    // keine einzelne letzte Zeile oben in der nächsten Spalte: dann zwei Zeilen mitnehmen
    if (L.y + lead > L.bottom || (i === lines.length - 2 && lines.length > 3 && L.y + 2 * lead > L.bottom)) L.nextCol();
    if (i === 0 && o.bullet) L.text(o.bullet, L.x() + ind - L.width(o.bullet, o.bulletF ?? fR, size) - L.z(3.5), L.y, o.bulletF ?? fR, size, o.bulletColor ?? color);
    drawLine(L, lines[i], L.x() + ind, L.y, size, color, fR, fB);
    L.y += lead;
  }
  L.y += o.after ?? size * 0.5;
}

/** Tabelle: Raster, wenn jede Spalte genug Breite bekommt, sonst je Zeile gestapelt („Kopf: Wert“) */
function table(L, t) {
  const z = (x) => L.z(x);
  const size = z(SZ.table), lead = size * 1.32, pad = z(2.2), hs = z(6.6);
  const n = t.head.length;
  const gap = z(5);
  const avail = L.colW - gap * (n - 1);
  // Spaltenbreiten: jede Spalte mindestens so breit wie ihr längstes Wort, der Rest nach Textmenge
  const words = (j) => t.rows.flatMap((r) => strip(r[j]).split(/\s+/)).filter(Boolean);
  const minW = Array.from({ length: n }, (_, j) => Math.max(z(14), ...words(j).map((w) => L.width(w, F.sb, size))) + z(2));
  const avg = Array.from({ length: n }, (_, j) => t.rows.reduce((a, r) => a + strip(r[j]).length, 0) / Math.max(1, t.rows.length));
  const rest = avail - minW.reduce((a, b) => a + b, 0);
  const wsum = avg.reduce((a, b) => a + Math.max(1, b), 0);
  const ws = minW.map((w, j) => w + Math.max(0, rest) * Math.max(1, avg[j]) / wsum);
  // Raster nur, wenn alles passt und Spalten mit viel Text nicht zu schmal werden (sonst gestapelt)
  const grid = !t.stack && rest >= 0 && ws.every((w, j) => avg[j] < 30 || w >= Math.min(z(90), avail * 0.4));
  if (!grid) {
    // gestapelt: erste Zelle fett, darunter „Kopf: Wert“ eingerückt
    for (const r of t.rows) {
      L.need(lead * 3);
      para(L, `<b>${r[0]}</b>`, { size: z(SZ.table + 0.3), after: z(1) });
      for (let j = 1; j < n; j++) if (strip(r[j])) para(L, `<b>${strip(t.head[j])}:</b> ${r[j]}`, { size, indent: z(8), after: z(1) });
      L.rule(L.x(), L.y + z(1), L.x() + L.colW, 0.3, '#b8b8b8');
      L.y += z(4);
    }
    L.y += z(2);
    return;
  }
  const xs = ws.map((_, j) => ws.slice(0, j).reduce((a, b) => a + b, 0) + gap * j);
  const head = () => {
    t.head.forEach((h, j) => L.text(fitText(L, strip(h).toUpperCase(), F.b, hs, ws[j], 0.3), L.x() + xs[j], L.y, F.b, hs, C.grey, { characterSpacing: 0.3 }));
    L.y += hs * 1.45;
    L.rule(L.x(), L.y, L.x() + L.colW, 0.8, C.ink);
    L.y += pad;
  };
  const cells = t.rows.map((r) => r.map((c, j) => wrapRich(L, richWords(c), size, ws[j])));
  const rowH = (cl) => Math.max(1, ...cl.map((x) => x.length)) * lead + pad;
  L.need(hs * 1.45 + pad + rowH(cells[0] ?? []) + z(4));
  head();
  cells.forEach((cl, i) => {
    const h = rowH(cl);
    if (L.y + h > L.bottom) { L.nextCol(); head(); }
    cl.forEach((lines, j) => lines.forEach((ln, k) => drawLine(L, ln, L.x() + xs[j], L.y + k * lead, size, C.ink)));
    L.y += h;
    if (i < cells.length - 1) L.rule(L.x(), L.y - pad / 2, L.x() + L.colW, 0.3, '#b8b8b8');
  });
  L.y += z(5);
}

const BOX = { tip: 'Tipp', note: 'Hinweis', warn: 'Achtung' };
function block(L, [k, v]) {
  const z = (x) => L.z(x);
  if (k === 'text') for (const p of v) para(L, p);
  else if (k === 'list') for (const x of v) para(L, x, { indent: z(10), bullet: '–', after: z(2.2) });
  else if (k === 'steps') v.forEach((x, i) => para(L, x, { indent: z(12), bullet: `${i + 1}.`, bulletF: F.sb, after: z(2.2) }));
  else if (k === 'defs') for (const [t, d] of v) para(L, `<b>${t}</b> – ${d}`, { after: z(3) });
  else if (k === 'table') table(L, v);
  else if (BOX[k]) {
    L.tintBox(() => {
      L.kicker(BOX[k], { color: k === 'warn' ? C.accent : C.ink, keep: z(14) });
      v.forEach((p, i) => para(L, p, { size: z(SZ.body - 0.4), after: i === v.length - 1 ? 0 : z(3) }));
    });
  }
  if (k === 'list' || k === 'steps') L.y += z(2);
}

/** Überschrift; Lesezeichen erst nach dem Platzprüfen (sonst zeigte es auf die Seite davor) */
function headingBlock(L, text, { f = F.d, size, keep, before = 0, color = C.ink, outline = null, dest = null, sub = '' }) {
  const lines = L.wrap(strip(text), f, size, L.colW, { hyph: false });
  const ss = L.z(SZ.small);
  const subL = sub ? L.wrap(sub, F.r, ss, L.colW) : [];
  const h = before + lines.length * size * 1.18 + subL.length * ss * 1.3;
  L.need(h + keep);
  if (L.y > L.top + 1) L.y += before;
  if (!L.dry) {
    if (outline) outline();
    if (dest) L.doc.addNamedDestination(dest, 'XYZ', L.x(), L.y, null);
  }
  for (const l of lines) { L.text(l, L.x(), L.y, f, size, color); L.y += size * 1.18; }
  for (const l of subL) { L.text(l, L.x(), L.y, F.r, ss, C.grey); L.y += ss * 1.3; }
  L.y += size * 0.3;
}

// ================================================================ Satz: Handbuch
/**
 * Handbuch als PDF für ein Gerät. m: {version, date} (date: Stand als Text).
 * @returns {Promise<{pdf: Buffer, pages: number}>}
 */
export async function handbuchPdf(m = {}, { dev = 'move' } = {}) {
  if (!(await pdfReady())) throw new Error('PDF-Erzeugung nicht verfügbar (Paket pdfkit fehlt)');
  const book = bookModel();
  const cols = (DEVICES[dev] ?? DEVICES.move).cols > 2 ? 2 : 1;
  return twoPass({ Title: 'WiBoSim – Handbuch', Author: 'WiBoSim', Subject: 'Handbuch und Glossar der Börsensimulation WiBoSim (fiktive Spielwelt Wiborien)', Keywords: 'WiBoSim, Wiborien, Börse, Handbuch, Glossar' },
    dev, { head: 'WiBoSim Handbuch', back: { dest: 'inhalt', label: 'Inhalt' }, foot: `WiBoSim · fiktive Spielwelt Wiborien${m.version ? ` · Version ${m.version}` : ''}`, cols }, (L, marks) => drawBook(L, book, m, marks));
}

function drawBook(L, book, m, marks) {
  const z = (x) => L.z(x);
  const mark = (key) => { L.marks[key] ??= L.pageNo; };
  const pg = (key) => (marks[key] ? String(marks[key]) : '');
  // Oberkante des Satzspiegels gleich nach dem Seitenwechsel merken (span() schiebt L.top danach nach unten)
  const newPage = L.newPage.bind(L);
  L.newPage = () => { newPage(); L.pageTop0 = L.top; };
  // ---- Seite 1: Titel und Inhalt
  L.newPage();
  const ts = z(26);
  const sub = `Die Börsensimulation in der fiktiven Spielwelt Wiborien. Alle Firmen, Personen und Meldungen sind erfunden.${m.version ? ` Version ${m.version}` : ''}${m.date ? `, Stand ${m.date}` : ''}. Zahlen nach den Standardeinstellungen – die Spielleitung kann sie ändern.`;
  const subL = L.wrap(sub, F.r, z(7.6), L.fullW);
  const th = z(6) + z(7) + ts * 1.1 + z(4) + subL.length * z(7.6) * 1.35 + z(10);
  L.span(th, (x, y, w) => {
    L.rule(x, y, x + w, 2.2, C.ink);
    L.text('WIBOSIM', x, y + z(6), F.b, z(6.4), C.accent, { characterSpacing: 0.6 });
    L.text('Handbuch', x, y + z(14), F.d, ts, C.ink);
    subL.forEach((l, i) => L.text(l, x, y + z(14) + ts * 1.1 + z(3) + i * z(7.6) * 1.35, F.r, z(7.6), C.grey));
    L.rule(x, y + th - z(4), x + w, 0.6, C.ink);
  });
  if (!L.dry) { L.doc.outline.addItem('Inhalt'); L.doc.addNamedDestination('inhalt', 'XYZ', L.x(), L.y, null); }
  L.kicker('Inhalt', { color: C.ink, keep: z(60) });
  const tocRow = (label, page, dest, { bold = false, indent = 0 } = {}) => {
    const size = z(bold ? 8.4 : 8), f = bold ? F.sb : F.r, lead = size * 1.28;
    const pw = page ? L.width(page, F.sb, size, ['tnum']) : 0;
    const lines = L.wrap(label, f, size, L.colW - indent - pw - z(8), { hyph: false });
    L.need(lines.length * lead + (bold ? lead * 2 : 0));
    const y0 = L.y;
    lines.forEach((l, i) => L.text(l, L.x() + indent, L.y + i * lead, f, size, C.ink));
    if (page) L.text(page, L.x() + L.colW - pw, L.y, F.sb, size, C.ink, { features: ['tnum'] });
    L.y += lines.length * lead + z(bold ? 1.5 : 0.8);
    if (!L.dry && dest) L.doc.goTo(L.x(), y0, L.colW, L.y - y0, dest);
  };
  for (const p of book.parts) {
    L.y += z(2);
    tocRow(`Teil ${p.num} · ${p.title}`, pg(p.id), p.id, { bold: true });
    for (const c of p.chapters) tocRow(`${c.num}  ${c.title}`, pg(c.id), c.id, { indent: z(10) });
  }
  // Hinweis nur, wenn er noch auf die Seite passt (keine Seite nur für diesen Satz)
  const hint = 'Kapitel und Abschnitte findest du auch im Inhaltsverzeichnis des reMarkable (Lesezeichen). Oben auf jeder Seite stehen Kapitel und Seitenzahl; „Inhalt“ oben rechts führt hierher zurück.';
  if (L.col === L.cols - 1 && L.y + z(4) + L.wrap(hint, F.r, z(SZ.small), L.colW).length * z(SZ.small) * SZ.lead > L.bottom) L.y += z(4);
  else { L.y += z(4); para(L, hint, { size: z(SZ.small), color: C.grey }); }

  // ---- Teile und Kapitel
  for (const p of book.parts) {
    L.head = `Teil ${p.num} · ${p.title}`;
    fresh(L);
    mark(p.id);
    let partItem = null;
    const pl = L.wrap(p.title, F.d, z(SZ.part), L.fullW, { hyph: false });
    const ph = z(8) + z(6.4) * 1.6 + pl.length * z(SZ.part) * 1.12 + z(6);
    L.span(ph, (x, y, w) => {
      if (!L.dry) { partItem = L.doc.outline.addItem(`Teil ${p.num} · ${p.title}`); L.doc.addNamedDestination(p.id, 'XYZ', x, y, null); }
      L.rule(x, y, x + w, 2.4, C.accent);
      L.text(`TEIL ${p.num}`, x, y + z(6), F.b, z(6.4), C.accent, { characterSpacing: 0.6 });
      pl.forEach((l, i) => L.text(l, x, y + z(6) + z(6.4) * 1.6 + i * z(SZ.part) * 1.12, F.d, z(SZ.part), C.ink));
    });
    para(L, p.intro, { size: z(SZ.body + 0.4), fR: F.sb, after: z(5) });
    if (p.chapters.length > 1) {
      for (const c of p.chapters) tocRow(`${c.num}  ${c.title}`, pg(c.id), c.id, {});
      L.y += z(4);
    }
    p.chapters.forEach((c, ci) => {
      L.head = `${c.num} · ${c.title}`;
      // neues Kapitel auf derselben Seite, solange mindestens die halbe Seite frei ist (keine fast leeren Kapitelenden),
      // sonst auf einer neuen Seite; das erste Kapitel eines Teils folgt direkt unter der Einleitung
      const free = L.bottom - L.y, full = L.bottom - (L.pageTop0 ?? L.top);
      if (L.col !== 0 || free < full * (ci === 0 ? 0.35 : 0.5)) fresh(L);
      else if (L.y > (L.pageTop0 ?? L.top) + 1) L.y += z(10);
      mark(c.id);
      let chItem = null;
      const cs = z(SZ.chap);
      const tl = L.wrap(c.title, F.d, cs, L.fullW, { hyph: false });
      const ch = z(6) + z(6.2) * 1.6 + tl.length * cs * 1.12 + z(5);
      L.span(ch, (x, y, w) => {
        if (!L.dry) { chItem = (partItem ?? L.doc.outline).addItem(`${c.num} ${c.title}`); L.doc.addNamedDestination(c.id, 'XYZ', x, y, null); }
        L.rule(x, y, x + w, 1.4, C.ink);
        L.text(`KAPITEL ${c.num}`, x, y + z(5), F.b, z(6.2), C.accent, { characterSpacing: 0.5 });
        tl.forEach((l, i) => L.text(l, x, y + z(5) + z(6.2) * 1.6 + i * cs * 1.12, F.d, cs, C.ink));
      });
      if (c.lead) para(L, c.lead, { size: z(SZ.body + 0.3), fR: F.sb, after: z(5) });
      for (const t of c.loose ?? []) para(L, t);
      if (c.glossary) { drawGlossary(L, book.glossary, chItem); return; }
      for (const s of c.sections) {
        headingBlock(L, `${s.num}  ${s.step != null ? `Schritt ${s.step}: ` : ''}${s.h}`, {
          size: z(SZ.sec), keep: z(34), before: z(7), sub: s.badge ? strip(s.badge) : '', dest: s.id,
          outline: chItem ? () => chItem.addItem(`${s.num} ${strip(s.h)}`) : null,
        });
        for (const b of s.blocks) block(L, b);
        for (const k of s.cards ?? []) {
          headingBlock(L, k.title, { f: F.b, size: z(SZ.card), keep: z(26), before: z(6), dest: k.id });
          for (const b of k.blocks) block(L, b);
          if (k.terms.length) para(L, `<b>Begriffe im Glossar:</b> ${k.terms.join(', ')}`, { size: z(SZ.small), color: C.grey });
        }
      }
    });
  }
}

function drawGlossary(L, g, chItem) {
  const z = (x) => L.z(x);
  for (const grp of g.letters) {
    // Buchstabenkopf: Linie und großer Buchstabe, mit dem ersten Begriff zusammen
    const ls = z(15);
    L.need(z(8) + ls * 1.1 + z(40));
    if (L.y > L.top + 1) L.y += z(6);
    if (!L.dry) { chItem?.addItem(grp.letter); L.doc.addNamedDestination(grp.id, 'XYZ', L.x(), L.y, null); }
    L.rule(L.x(), L.y, L.x() + L.colW, 1.2, C.accent);
    L.y += z(3);
    L.text(grp.letter, L.x(), L.y, F.d, ls, C.ink);
    L.y += ls * 1.15;
    for (const e of grp.entries) {
      const size = z(SZ.body);
      const tl = L.wrap(e.term, F.b, z(SZ.body + 0.4), L.colW, { hyph: false });
      L.need(tl.length * z(SZ.body + 0.4) * 1.25 + 2 * size * SZ.lead);
      if (!L.dry) L.doc.addNamedDestination(e.id, 'XYZ', L.x(), L.y, null);
      for (const l of tl) { L.text(l, L.x(), L.y, F.b, z(SZ.body + 0.4)); L.y += z(SZ.body + 0.4) * 1.25; }
      para(L, e.long || e.short, { after: z(2) });
      if (e.example) para(L, `<b>Beispiel:</b> ${e.example}`, { size: z(SZ.small + 0.3), color: C.grey, after: z(2) });
      if (e.effect) para(L, `<b>Wirkung im Spiel:</b> ${e.effect}`, { size: z(SZ.small + 0.3), color: C.grey, after: z(2) });
      if (e.see.length) para(L, `<b>Siehe auch:</b> ${e.see.join(', ')}`, { size: z(SZ.small + 0.3), color: C.grey, after: z(2) });
      L.y += z(3);
    }
  }
}
