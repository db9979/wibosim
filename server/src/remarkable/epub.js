// Handbuch und Glossar als EPUB 3 für den reMarkable (Knopf „Handbuch senden“). Ohne neue Abhängigkeit: EPUB ist ein
// ZIP-Archiv mit XHTML-Dateien – das ZIP schreibt zipStore() selbst (zlib: deflateRaw, crc32).
//
// Aufbau (EPUB 3.3): „mimetype“ als erste Datei, unkomprimiert und ohne Zusatzfeld; META-INF/container.xml zeigt auf
// OEBPS/content.opf (Metadaten, Manifest, Lesereihenfolge); nav.xhtml ist das Inhaltsverzeichnis (properties="nav"),
// dazu toc.ncx für ältere Lesegeräte. Inhalt: Titelseite, die Kapitel des Handbuchs (public/js/helptext.js MANUAL), die
// Karten-Hilfen („?“ an jeder Überschrift, CARD_HELP) und das Glossar (TERMS und die Kurztexte aus public/js/glossary.js),
// nach Anfangsbuchstaben auf mehrere Dateien verteilt. „Siehe auch“ verlinkt innerhalb des Buchs.
//
// Die Hilfetexte enthalten etwas HTML (b, i, kbd, span): erlaubte Auszeichnungen bleiben, alles andere wird zu Text;
// Sonderzeichen werden für XML maskiert (xhtml()). Ergebnis ist wohlgeformtes XHTML.
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { MANUAL, TERMS, CARD_HELP } from '../../public/js/helptext.js';
import { GLOSSARY } from '../../public/js/glossary.js';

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
const slug = (t) => `g-${String(t).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x'}-${createHash('sha1').update(String(t)).digest('hex').slice(0, 6)}`;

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

const CSS = `body { font-family: serif; line-height: 1.45; margin: 0 4%; }
h1 { font-size: 1.6em; margin: 0.6em 0 0.3em; border-bottom: 2px solid #9e1b1b; padding-bottom: 0.15em; }
h2 { font-size: 1.2em; margin: 1.1em 0 0.3em; page-break-after: avoid; }
h3 { font-size: 1.05em; margin: 0.9em 0 0.2em; page-break-after: avoid; }
p.lead { font-size: 1.08em; font-style: italic; }
.box { border-left: 3px solid #9e1b1b; padding: 0.2em 0.6em; margin: 0.6em 0; background: #f2f2f2; }
.box-t { font-weight: bold; text-transform: uppercase; font-size: 0.8em; letter-spacing: 0.05em; }
table { border-collapse: collapse; width: 100%; font-size: 0.9em; }
th, td { border-bottom: 1px solid #999; padding: 0.2em 0.3em; text-align: left; vertical-align: top; }
dt { font-weight: bold; margin-top: 0.6em; }
dd { margin: 0.1em 0 0.3em 1em; }
.see, .meta { font-size: 0.9em; color: #444; }
nav ol { list-style: none; padding-left: 0.6em; }
.title { text-align: center; margin-top: 30%; }
.title h1 { border: none; font-size: 2.2em; }
.small { font-size: 0.85em; color: #444; }
`;

const BOX = { tip: 'Tipp', note: 'Hinweis', warn: 'Achtung' };
const many = (v) => (Array.isArray(v) ? v : [v]);
function sectionXhtml(b) {
  if (typeof b === 'string') return `<p>${xhtml(b)}</p>`;
  const parts = [];
  if (b.h) parts.push(`<h2>${b.num != null ? `${esc(b.num)}. ` : ''}${xhtml(b.h)}${b.badge ? ` <span class="small">(${xhtml(b.badge)})</span>` : ''}</h2>`);
  for (const [k, v] of Object.entries(b)) {
    if (k === 'text') parts.push(many(v).map((p) => `<p>${xhtml(p)}</p>`).join('\n'));
    else if (k === 'steps') parts.push(`<ol>${v.map((x) => `<li>${xhtml(x)}</li>`).join('')}</ol>`);
    else if (k === 'list') parts.push(`<ul>${v.map((x) => `<li>${xhtml(x)}</li>`).join('')}</ul>`);
    else if (k === 'defs') parts.push(`<dl>${v.map(([t, d]) => `<dt>${xhtml(t)}</dt><dd>${xhtml(d)}</dd>`).join('')}</dl>`);
    else if (k === 'table') parts.push(`<table><thead><tr>${v.head.map((h) => `<th>${xhtml(h)}</th>`).join('')}</tr></thead><tbody>${v.rows.map((r) => `<tr>${r.map((c) => `<td>${xhtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
    else if (BOX[k]) parts.push(`<div class="box"><p class="box-t">${BOX[k]}</p>${many(v).map((p) => `<p>${xhtml(p)}</p>`).join('')}</div>`);
  }
  return parts.join('\n');
}

/** Glossar: Begriffe aus TERMS (ausführlich) und GLOSSARY (Kurztext „Begriff: Erklärung“), alphabetisch */
export function glossaryEntries() {
  const keys = [...new Set([...Object.keys(TERMS), ...Object.keys(GLOSSARY)])].sort((a, b) => a.localeCompare(b, 'de'));
  return keys.map((k) => {
    const t = TERMS[k] ?? {};
    const short = String(t.short ?? GLOSSARY[k] ?? '').replace(/^[^:]{1,80}:\s*/, '');
    return { term: k, id: slug(k), short, long: t.long ?? '', example: t.example ?? '', effect: t.effect ?? '', see: (t.see ?? []).filter((x) => TERMS[x] || GLOSSARY[x]) };
  });
}
const letterOf = (t) => { const c = String(t).normalize('NFKD').charAt(0).toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; };
/** Buchstabengruppen (je Datei etwa gleich viel Text) */
function glossaryGroups(entries) {
  const groups = [];
  let cur = null;
  for (const e of entries) {
    const L = letterOf(e.term);
    const size = e.long.length + e.short.length + e.example.length + 200;
    if (!cur || (cur.size > 40_000 && cur.last !== L)) { cur = { from: L, to: L, items: [], size: 0, last: L }; groups.push(cur); }
    cur.items.push(e); cur.size += size; cur.to = L; cur.last = L;
  }
  groups.forEach((g, i) => { g.file = `glossar-${i + 1}.xhtml`; g.title = g.from === g.to ? `Glossar ${g.from}` : `Glossar ${g.from}–${g.to}`; });
  return groups;
}

/**
 * Handbuch als EPUB bauen. o: {version, now} (Zeitpunkt für dcterms:modified).
 * @returns {{epub: Buffer, name: string, chapters: number, terms: number}}
 */
export function handbuchEpub({ version = '', now = Date.now() } = {}) {
  const files = [];
  const spine = [];   // [{id, file, title}]
  const add = (file, title, body, id = file.replace(/\W/g, '_')) => { files.push({ name: `OEBPS/${file}`, data: page(title, body) }); spine.push({ id, file, title }); };
  add('titel.xhtml', 'WiBoSim – Handbuch und Glossar', `<section class="title" epub:type="titlepage"><h1>WiBoSim</h1><p><b>Handbuch und Glossar</b></p><p class="small">Die Börsensimulation in der fiktiven Spielwelt Wiborien. Alle Firmen, Personen und Meldungen sind erfunden.${version ? ` Stand: Version ${esc(version)}.` : ''}</p><p class="small">Alle Zahlen beziehen sich auf die Standardeinstellungen; die Spielleitung kann sie ändern.</p></section>`);
  const chapFile = (id) => `kap-${id}.xhtml`;
  for (const c of MANUAL) {
    const body = [`<h1>${xhtml(c.title)}</h1>`, c.lead ? `<p class="lead">${xhtml(c.lead)}</p>` : '', ...c.body.map(sectionXhtml)].join('\n');
    add(chapFile(c.id), strip(c.title), `<section epub:type="chapter">\n${body}\n</section>`);
  }
  const entries = glossaryEntries();
  const groups = glossaryGroups(entries);
  const where = new Map();
  for (const g of groups) for (const e of g.items) where.set(e.term, `${g.file}#${e.id}`);
  // Karten-Hilfen
  const cards = Object.values(CARD_HELP).sort((a, b) => String(a.title).localeCompare(String(b.title), 'de'));
  const chapTitle = Object.fromEntries(MANUAL.map((c) => [c.id, strip(c.title)]));
  const cardBody = cards.map((h) => [
    `<h2>${xhtml(h.title)}</h2>`, h.what ? `<p>${xhtml(h.what)}</p>` : '',
    h.how?.length ? `<ul>${many(h.how).map((x) => `<li>${xhtml(x)}</li>`).join('')}</ul>` : '',
    h.effect ? `<p><b>Wirkung:</b> ${xhtml(many(h.effect).join(' '))}</p>` : '',
    h.tip ? `<div class="box"><p class="box-t">Tipp</p><p>${xhtml(many(h.tip).join(' '))}</p></div>` : '',
    h.terms?.length ? `<p class="see">Begriffe: ${h.terms.filter((t) => where.has(t)).map((t) => `<a href="${attr(where.get(t))}">${esc(t)}</a>`).join(', ')}</p>` : '',
    h.chapter && chapTitle[h.chapter] ? `<p class="see">Handbuch: <a href="${attr(chapFile(h.chapter))}">${esc(chapTitle[h.chapter])}</a></p>` : '',
  ].filter(Boolean).join('\n')).join('\n');
  add('karten.xhtml', 'Hilfe zu den Karten', `<section epub:type="chapter"><h1>Hilfe zu den Karten</h1><p class="lead">Was jede Karte im Spiel zeigt – dieselben Texte wie hinter dem „?“ an den Überschriften.</p>\n${cardBody}</section>`);
  for (const g of groups) {
    const body = g.items.map((e) => [
      `<dt id="${attr(e.id)}">${esc(e.term)}</dt>`,
      `<dd>${e.long ? `<p>${xhtml(e.long)}</p>` : `<p>${xhtml(e.short)}</p>`}`,
      e.example ? `<p class="meta"><b>Beispiel:</b> ${xhtml(e.example)}</p>` : '',
      e.effect ? `<p class="meta"><b>Wirkung im Spiel:</b> ${xhtml(e.effect)}</p>` : '',
      e.see.length ? `<p class="see">Siehe auch: ${e.see.map((x) => `<a href="${attr(where.get(x))}">${esc(x)}</a>`).join(', ')}</p>` : '',
      '</dd>',
    ].join('')).join('\n');
    add(g.file, g.title, `<section epub:type="glossary"><h1>${esc(g.title)}</h1>\n<dl>\n${body}\n</dl></section>`);
  }
  // Inhaltsverzeichnis (EPUB 3) und NCX (ältere Geräte)
  const navItems = spine.map((s) => `<li><a href="${attr(s.file)}">${esc(s.title)}</a></li>`).join('\n');
  files.push({ name: 'OEBPS/nav.xhtml', data: page('Inhalt', `<nav epub:type="toc" id="toc"><h1>Inhalt</h1><ol>\n${navItems}\n</ol></nav>\n<nav epub:type="landmarks" hidden="hidden"><ol><li><a epub:type="bodymatter" href="${attr(chapFile(MANUAL[0].id))}">Handbuch</a></li><li><a epub:type="glossary" href="${attr(groups[0]?.file ?? 'titel.xhtml')}">Glossar</a></li></ol></nav>`) });
  const uid = `urn:uuid:${(() => { const h = createHash('sha1').update('wibosim-handbuch').digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; })()}`;
  const ncx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="de">
<head><meta name="dtb:uid" content="${uid}"/><meta name="dtb:depth" content="1"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>
<docTitle><text>WiBoSim – Handbuch und Glossar</text></docTitle>
<navMap>
${spine.map((s, i) => `<navPoint id="np${i + 1}" playOrder="${i + 1}"><navLabel><text>${esc(s.title)}</text></navLabel><content src="${attr(s.file)}"/></navPoint>`).join('\n')}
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
<dc:title>WiBoSim – Handbuch und Glossar</dc:title>
<dc:language>de</dc:language>
<dc:creator>WiBoSim</dc:creator>
<dc:publisher>WiBoSim</dc:publisher>
<dc:description>Handbuch, Karten-Hilfen und Glossar der Börsensimulation WiBoSim (fiktive Spielwelt Wiborien).</dc:description>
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
  return { epub: zipStore(all), name: 'WiBoSim Handbuch', chapters: MANUAL.length, terms: entries.length };
}
