// Handbuch und Glossar als EPUB 3 für den reMarkable (Einstellung „Handbuch als: EPUB“; Vorgabe ist das PDF aus
// handbuch.js). Ohne neue Abhängigkeit: EPUB ist ein ZIP-Archiv mit XHTML-Dateien – das ZIP schreibt zipStore() selbst
// (zlib: deflateRaw, crc32).
//
// Aufbau (EPUB 3.3): „mimetype“ als erste Datei, unkomprimiert und ohne Zusatzfeld; META-INF/container.xml zeigt auf
// OEBPS/content.opf (Metadaten, Manifest, Lesereihenfolge); nav.xhtml ist das Inhaltsverzeichnis (properties="nav", drei
// Ebenen: Teil, Kapitel, Abschnitt), dazu toc.ncx für ältere Lesegeräte. Gliederung und Nummern wie im PDF
// (handbuch.js bookModel): Titelseite mit Übersicht, je Kapitel eine Datei, der Teilkopf steht vor dem ersten Kapitel
// seines Teils (keine Datei nur für einen Teiltitel), die Karten-Hilfen beim Kapitel, das Glossar nach Buchstaben auf
// wenige Dateien verteilt. „Siehe auch“ verlinkt innerhalb des Buchs.
//
// Leere Seiten vermeiden: Der Leser des reMarkable beginnt jede Datei auf einer neuen Seite. Darum keine Datei ohne Text,
// kein CSS mit page-break-*/break-* und keine Abstände in Prozent (früher: eigene Titeldatei mit margin-top: 30 % und
// page-break-after an jeder Überschrift).
//
// Die Hilfetexte enthalten etwas HTML (b, i, kbd, span): erlaubte Auszeichnungen bleiben, alles andere wird zu Text;
// Sonderzeichen werden für XML maskiert (xhtml()). Ergebnis ist wohlgeformtes XHTML.
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { bookModel, glossaryEntries } from './handbuch.js';

export { glossaryEntries };

// ---------------------------------------------------------------- ZIP
let CRC_TABLE = null;
function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  CRC_TABLE ??= Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * ZIP-Archiv schreiben. files: [{name, data (Buffer|string), store?: true}] – store = unkomprimiert (mimetype).
 * Feste Zeitstempel (1.1.2026), damit gleicher Inhalt gleiche Bytes ergibt.
 */
export function zipStore(files) {
  const local = [], central = [];
  let off = 0;
  const dosTime = 0, dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8');
    const raw = Buffer.isBuffer(f.data) ? f.data : Buffer.from(String(f.data), 'utf8');
    const method = f.store ? 0 : 8;
    const data = f.store ? raw : zlib.deflateRawSync(raw, { level: 9 });
    const crc = crc32(raw);
    const flags = /[^\x20-\x7e]/.test(f.name) ? 0x0800 : 0;   // UTF-8-Namen
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(f.store ? 10 : 20, 4); h.writeUInt16LE(flags, 6); h.writeUInt16LE(method, 8);
    h.writeUInt16LE(dosTime, 10); h.writeUInt16LE(dosDate, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22);
    h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
    local.push(h, name, data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(f.store ? 10 : 20, 6); c.writeUInt16LE(flags, 8); c.writeUInt16LE(method, 10);
    c.writeUInt16LE(dosTime, 12); c.writeUInt16LE(dosDate, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24);
    c.writeUInt16LE(name.length, 28); c.writeUInt16LE(0, 30); c.writeUInt16LE(0, 32); c.writeUInt16LE(0, 34); c.writeUInt16LE(0, 36); c.writeUInt32LE(0, 38); c.writeUInt32LE(off, 42);
    central.push(c, name);
    off += h.length + name.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...local, cd, end]);
}

/** ZIP lesen (Tests, Prüfung): [{name, method, data, offset}] über das zentrale Verzeichnis */
export function zipRead(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('kein ZIP');
  const n = buf.readUInt16LE(eocd + 10), cdOff = buf.readUInt32LE(eocd + 16);
  const out = [];
  let p = cdOff;
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nl).toString('utf8');
    const lnl = buf.readUInt16LE(lo + 26), lxl = buf.readUInt16LE(lo + 28);
    const raw = buf.subarray(lo + 30 + lnl + lxl, lo + 30 + lnl + lxl + csize);
    out.push({ name, method, offset: lo, extra: lxl, data: method === 0 ? raw : zlib.inflateRawSync(raw) });
    p += 46 + nl + xl + cl;
  }
  return out;
}

// ---------------------------------------------------------------- XHTML
const esc = (s) => String(s ?? '').replace(/&(?!(?:amp|lt|gt|quot|#\d+|#x[0-9a-f]+);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (s) => esc(s).replace(/"/g, '&quot;');
const KEEP = new Set(['b', 'i', 'em', 'strong', 'kbd', 'code', 'sub', 'sup', 'small']);
/** Hilfetext (mit etwas HTML) → wohlgeformtes XHTML: erlaubte Tags bleiben (ohne Attribute, sauber geschlossen), Rest wird Text */
export function xhtml(html) {
  const s = String(html ?? '');
  const out = [];
  const open = [];
  let last = 0;
  for (const m of s.matchAll(/<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9]*)[^>]*?(\/?)>/g)) {
    out.push(esc(s.slice(last, m.index)));
    last = m.index + m[0].length;
    const tag = m[2].toLowerCase();
    if (tag === 'br') { out.push('<br/>'); continue; }
    if (!KEEP.has(tag)) continue;
    if (m[1]) {
      const at = open.lastIndexOf(tag);
      if (at < 0) continue;
      while (open.length > at) out.push(`</${open.pop()}>`);
    } else if (!m[3]) { out.push(`<${tag}>`); open.push(tag); }
  }
  out.push(esc(s.slice(last)));
  while (open.length) out.push(`</${open.pop()}>`);
  return out.join('').replace(/&nbsp;/g, '&#160;');
}
const strip = (h) => String(h ?? '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').trim();

function page(title, body) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="de" lang="de">
<head><meta charset="UTF-8"/><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
${body}
</body>
</html>
`;
}

// Stil: keine erzwungenen Seitenumbrüche (page-break-*/break-*), keine Abstände in Prozent und keine Abstände nach unten
// (nur margin-top): Ein unterer Rand des letzten Elements schiebt sonst am Kapitelende eine leere Seite nach, wenn der
// Text die Seite gerade füllt. Neue Seiten entstehen nur am Dateianfang (je Kapitel eine Datei).
const CSS = `body { font-family: serif; line-height: 1.45; margin: 0; padding: 0 0.4em; }
p, ul, ol, dl, table, .box, h1, h2, h3, h4 { margin-bottom: 0; }
p { margin-top: 0.5em; }
ul, ol { margin-top: 0.4em; padding-left: 1.4em; }
li { margin: 0.15em 0 0; }
h1, h2, h3, h4 { line-height: 1.2; }
.part-k, .chap-k { font-family: sans-serif; font-size: 0.72em; font-weight: bold; letter-spacing: 0.08em; text-transform: uppercase; color: #444; margin: 0.6em 0 0; }
h1.part { font-size: 1.7em; margin-top: 0.1em; border-bottom: 3px solid #9e1b1b; padding-bottom: 0.15em; }
p.part-intro { font-weight: bold; }
ol.part-toc { margin-top: 0.5em; list-style: none; padding-left: 0.6em; }
h2.chap { font-size: 1.45em; margin-top: 0.2em; border-top: 1px solid #222; padding-top: 0.2em; }
h3 { font-size: 1.15em; margin-top: 1.1em; }
h4 { font-size: 1em; margin-top: 0.9em; }
p.lead { font-weight: bold; }
.box { border-left: 3px solid #555; padding: 0.1em 0.6em 0.3em; margin-top: 0.6em; background: #f0f0f0; }
.box-t { font-weight: bold; text-transform: uppercase; font-size: 0.8em; letter-spacing: 0.05em; }
table { border-collapse: collapse; width: 100%; font-size: 0.9em; margin-top: 0.5em; }
th, td { border-bottom: 1px solid #999; padding: 0.2em 0.3em; text-align: left; vertical-align: top; }
dl { margin-top: 0.4em; }
dt { font-weight: bold; margin-top: 0.6em; }
dd { margin: 0.1em 0 0 1em; }
dd p { margin-top: 0.2em; }
.see, .meta, .small { font-size: 0.9em; color: #444; }
h3.letter { font-size: 1.5em; border-bottom: 2px solid #9e1b1b; }
nav ol { list-style: none; padding-left: 0.8em; }
.title h1 { font-size: 2.2em; margin-top: 0.4em; }
`;

const BOX = { tip: 'Tipp', note: 'Hinweis', warn: 'Achtung' };
function blockXhtml([k, v]) {
  if (k === 'text') return v.map((p) => `<p>${xhtml(p)}</p>`).join('\n');
  if (k === 'steps') return `<ol>${v.map((x) => `<li>${xhtml(x)}</li>`).join('')}</ol>`;
  if (k === 'list') return `<ul>${v.map((x) => `<li>${xhtml(x)}</li>`).join('')}</ul>`;
  if (k === 'defs') return `<dl>${v.map(([t, d]) => `<dt>${xhtml(t)}</dt><dd>${xhtml(d)}</dd>`).join('')}</dl>`;
  if (k === 'table') return `<table><thead><tr>${v.head.map((h) => `<th>${xhtml(h)}</th>`).join('')}</tr></thead><tbody>${v.rows.map((r) => `<tr>${r.map((c) => `<td>${xhtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  if (BOX[k]) return `<div class="box"><p class="box-t">${BOX[k]}</p>${v.map((p) => `<p>${xhtml(p)}</p>`).join('')}</div>`;
  return '';
}

/** Glossar auf Dateien verteilen: je Datei etwa MAX Zeichen, nur an Buchstabengrenzen, kein kleiner Rest am Ende */
function glossaryFiles(letters, max = 40_000) {
  const size = (g) => g.entries.reduce((a, e) => a + e.long.length + e.short.length + e.example.length + e.effect.length + 120, 0);
  const files = [];
  for (const g of letters) {
    const cur = files.at(-1);
    if (!cur || cur.size > max) files.push({ letters: [g], size: size(g) }); else { cur.letters.push(g); cur.size += size(g); }
  }
  if (files.length > 1 && files.at(-1).size < max / 4) { const last = files.pop(); files.at(-1).letters.push(...last.letters); }
  return files.map((f, i) => ({ ...f, file: i === 0 ? 'glossar.xhtml' : `glossar-${i + 1}.xhtml` }));
}

/**
 * Handbuch als EPUB bauen (Gliederung aus handbuch.js bookModel). o: {version, now} (Zeitpunkt für dcterms:modified).
 * Aufbau: Titelseite mit Übersicht, je Kapitel eine Datei (Teilkopf mit Einleitung vor dem ersten Kapitel eines Teils),
 * Glossar nach Buchstaben auf wenige Dateien verteilt. Inhaltsverzeichnis in drei Ebenen (Teil, Kapitel, Abschnitt).
 * @returns {{epub: Buffer, name: string, chapters: number, terms: number, files: number}}
 */
export function handbuchEpub({ version = '', now = Date.now() } = {}) {
  const book = bookModel();
  const files = [];
  const spine = [];   // [{id, file, title}]
  const add = (file, title, body) => { files.push({ name: `OEBPS/${file}`, data: page(title, body) }); spine.push({ id: file.replace(/\W/g, '_'), file, title }); };
  // Wo steht was (Datei#Anker) – für Inhaltsverzeichnis und Verweise
  const where = new Map();
  const chapFile = (c) => (c.glossary ? 'glossar.xhtml' : `${c.id}.xhtml`);
  const gFiles = glossaryFiles(book.glossary.letters);
  for (const f of gFiles) for (const g of f.letters) { where.set(g.id, `${f.file}#${g.id}`); for (const e of g.entries) where.set(`term:${e.term}`, `${f.file}#${e.id}`); }
  for (const p of book.parts) {
    where.set(p.id, `${chapFile(p.chapters[0])}#${p.id}`);
    for (const c of p.chapters) { where.set(c.id, `${chapFile(c)}#${c.id}`); for (const s of c.sections) where.set(s.id, `${chapFile(c)}#${s.id}`); }
  }
  const link = (key, text) => (where.has(key) ? `<a href="${attr(where.get(key))}">${text}</a>` : text);
  const termLinks = (list) => list.map((t) => link(`term:${t}`, esc(t))).join(', ');

  // Titelseite mit Übersicht (kein leeres Deckblatt)
  // Übersicht knapp (je Teil eine Zeile), damit sie auch auf dem Move auf die erste Seite passt; alle Kapitel und
  // Abschnitte stehen im Inhaltsverzeichnis des Lesegeräts (nav)
  const span = (p) => (p.chapters.length > 1 ? `Kapitel ${p.chapters[0].num}–${p.chapters.at(-1).num}` : `Kapitel ${p.chapters[0].num}`);
  const overview = book.parts.map((p) => `<li>${link(p.id, `Teil ${esc(p.num)} · ${esc(p.title)}`)} <span class="small">(${span(p)})</span></li>`).join('\n');
  add('titel.xhtml', 'WiBoSim – Handbuch', `<section class="title" epub:type="titlepage"><h1>WiBoSim Handbuch</h1><p class="small">Die Börsensimulation in der fiktiven Spielwelt Wiborien. Alle Firmen, Personen und Meldungen sind erfunden.${version ? ` Stand: Version ${esc(version)}.` : ''} Alle Zahlen beziehen sich auf die Standardeinstellungen; die Spielleitung kann sie ändern.</p></section>
<nav class="overview"><p class="chap-k">Inhalt</p><ol>
${overview}
</ol></nav>`);

  for (const p of book.parts) {
    p.chapters.forEach((c, ci) => {
      const head = ci === 0
        ? `<section epub:type="part" id="${attr(p.id)}"><p class="part-k">Teil ${esc(p.num)}</p><h1 class="part">${esc(p.title)}</h1><p class="part-intro">${xhtml(p.intro)}</p>${p.chapters.length > 1 ? `<ol class="part-toc">${p.chapters.map((x) => `<li>${link(x.id, `${x.num} ${esc(x.title)}`)}</li>`).join('')}</ol>` : ''}</section>\n`
        : '';
      const chapHead = `<p class="chap-k">Kapitel ${c.num}</p><h2 class="chap">${esc(c.title)}</h2>${c.lead ? `<p class="lead">${xhtml(c.lead)}</p>` : ''}${(c.loose ?? []).map((t) => `<p>${xhtml(t)}</p>`).join('')}`;
      if (c.glossary) {
        gFiles.forEach((f, fi) => {
          const body = f.letters.map((g) => `<h3 class="letter" id="${attr(g.id)}">${esc(g.letter)}</h3>\n<dl>\n${g.entries.map((e) => [
            `<dt id="${attr(e.id)}">${esc(e.term)}</dt>`,
            `<dd><p>${xhtml(e.long || e.short)}</p>`,
            e.example ? `<p class="meta"><b>Beispiel:</b> ${xhtml(e.example)}</p>` : '',
            e.effect ? `<p class="meta"><b>Wirkung im Spiel:</b> ${xhtml(e.effect)}</p>` : '',
            e.see.length ? `<p class="see">Siehe auch: ${termLinks(e.see)}</p>` : '',
            '</dd>',
          ].join('')).join('\n')}\n</dl>`).join('\n');
          const first = f.letters[0].letter, last = f.letters.at(-1).letter;
          add(f.file, fi === 0 ? 'Glossar' : `Glossar ${first}–${last}`, `${fi === 0 ? `${head}<section epub:type="glossary" id="${attr(c.id)}">${chapHead}` : '<section epub:type="glossary">'}\n${body}</section>`);
        });
        return;
      }
      const secs = c.sections.map((s) => [
        `<h3 id="${attr(s.id)}">${esc(s.num)} ${s.step != null ? `Schritt ${esc(s.step)}: ` : ''}${xhtml(s.h)}${s.badge ? ` <span class="small">(${xhtml(s.badge)})</span>` : ''}</h3>`,
        ...s.blocks.map(blockXhtml),
        ...(s.cards ?? []).map((k) => [`<h4 id="${attr(k.id)}">${xhtml(k.title)}</h4>`, ...k.blocks.map(blockXhtml), k.terms.length ? `<p class="see">Begriffe: ${termLinks(k.terms)}</p>` : ''].join('\n')),
      ].join('\n')).join('\n');
      add(chapFile(c), `${c.num} ${c.title}`, `${head}<section epub:type="chapter" id="${attr(c.id)}">${chapHead}\n${secs}</section>`);
    });
  }

  // Inhaltsverzeichnis (EPUB 3, verschachtelt: Teil → Kapitel → Abschnitt bzw. Buchstabe) und NCX (ältere Geräte)
  const subOf = (c) => (c.glossary ? book.glossary.letters.map((g) => [g.id, g.letter]) : c.sections.map((s) => [s.id, `${s.num} ${strip(s.h)}`]));
  const navItems = book.parts.map((p) => `<li><a href="${attr(where.get(p.id))}">Teil ${esc(p.num)} · ${esc(p.title)}</a>\n<ol>${p.chapters.map((c) => {
    const sub = subOf(c);
    return `<li><a href="${attr(where.get(c.id))}">${c.num} ${esc(c.title)}</a>${sub.length ? `<ol>${sub.map(([id, t]) => `<li><a href="${attr(where.get(id))}">${esc(t)}</a></li>`).join('')}</ol>` : ''}</li>`;
  }).join('\n')}</ol></li>`).join('\n');
  files.push({ name: 'OEBPS/nav.xhtml', data: page('Inhalt', `<nav epub:type="toc" id="toc"><h1>Inhalt</h1><ol>\n<li><a href="titel.xhtml">Titel und Übersicht</a></li>\n${navItems}\n</ol></nav>\n<nav epub:type="landmarks" hidden="hidden"><ol><li><a epub:type="bodymatter" href="${attr(where.get(book.parts[0].id))}">Handbuch</a></li><li><a epub:type="glossary" href="glossar.xhtml">Glossar</a></li></ol></nav>`) });
  const uid = `urn:uuid:${(() => { const h = createHash('sha1').update('wibosim-handbuch').digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; })()}`;
  let po = 0;
  const np = (label, href, inner = '') => `<navPoint id="np${++po}" playOrder="${po}"><navLabel><text>${esc(label)}</text></navLabel><content src="${attr(href)}"/>${inner}</navPoint>`;
  const navMap = [np('Titel und Übersicht', 'titel.xhtml'), ...book.parts.map((p) => {
    const head = np(`Teil ${p.num} · ${p.title}`, where.get(p.id), '\u0000');
    const kids = p.chapters.map((c) => {
      const h2 = np(`${c.num} ${c.title}`, where.get(c.id), '\u0000');
      return h2.replace('\u0000', subOf(c).map(([id, t]) => np(t, where.get(id))).join(''));
    }).join('\n');
    return head.replace('\u0000', `\n${kids}\n`);
  })].join('\n');
  const ncx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="de">
<head><meta name="dtb:uid" content="${uid}"/><meta name="dtb:depth" content="3"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>
<docTitle><text>WiBoSim – Handbuch</text></docTitle>
<navMap>
${navMap}
</navMap>
</ncx>
`;
  files.push({ name: 'OEBPS/toc.ncx', data: ncx });
  files.push({ name: 'OEBPS/style.css', data: CSS });
  const modified = new Date(now).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="de">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="bookid">${uid}</dc:identifier>
<dc:title>WiBoSim – Handbuch</dc:title>
<dc:language>de</dc:language>
<dc:creator>WiBoSim</dc:creator>
<dc:publisher>WiBoSim</dc:publisher>
<dc:description>Handbuch und Glossar der Börsensimulation WiBoSim (fiktive Spielwelt Wiborien).</dc:description>
<meta property="dcterms:modified">${modified}</meta>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
<item id="css" href="style.css" media-type="text/css"/>
${spine.map((s) => `<item id="${s.id}" href="${attr(s.file)}" media-type="application/xhtml+xml"/>`).join('\n')}
</manifest>
<spine toc="ncx">
${spine.map((s) => `<itemref idref="${s.id}"/>`).join('\n')}
</spine>
</package>
`;
  const container = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
`;
  const all = [
    { name: 'mimetype', data: 'application/epub+zip', store: true },
    { name: 'META-INF/container.xml', data: container },
    { name: 'OEBPS/content.opf', data: opf },
    ...files,
  ];
  return { epub: zipStore(all), name: 'WiBoSim Handbuch', chapters: book.chapters, terms: book.glossary.count, files: spine.length };
}
