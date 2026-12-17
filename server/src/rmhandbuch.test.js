// Handbuch für den reMarkable: Gliederung (Teile, nummerierte Kapitel, Abschnitte, Glossar A–Z), PDF je Gerät ohne leere
// Seiten mit Inhaltsverzeichnis, Seitenzahlen und Lesezeichen in drei Ebenen, EPUB ohne erzwungene Umbrüche und ohne
// leere Dateien, Einstellung „Handbuch als“ (PDF/EPUB) und Ersetzen der vorigen Fassung beim Formatwechsel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pdfText } from '../test/pdftext.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rmhb-'));
const SRC = path.dirname(fileURLToPath(import.meta.url));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { MANUAL } = await import('../public/js/helptext.js');
const H = await import('./remarkable/handbuch.js');
const E = await import('./remarkable/epub.js');
const P = await import('./remarkable/pdf.js');
const S = await import('./remarkable/service.js');
const { XMLValidator } = await import('fast-xml-parser');

settings.news.enabled = false;
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const strip = (h) => String(h).replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();

test('Gliederung: sieben Teile, jedes Kapitel genau einmal, fortlaufend nummeriert, Abschnitte mit Nummern, Glossar sortiert', () => {
  const b = H.bookModel();
  assert.deepEqual(b.parts.map((p) => p.title), ['Erste Schritte', 'Handeln & Märkte', 'Deine Firma', 'Politik & Wirtschaft', 'Wettbewerbe & Wertung', 'reMarkable & Infomonitor', 'Nachschlagen']);
  assert.deepEqual(b.parts.map((p) => p.num), ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']);
  const chapters = b.parts.flatMap((p) => p.chapters);
  // jedes Kapitel aus MANUAL und das reMarkable-Kapitel genau einmal, das Glossar zuletzt
  const cids = chapters.filter((c) => !c.glossary).map((c) => c.cid);
  assert.deepEqual([...cids].sort(), [...MANUAL.map((c) => c.id), 'remarkable'].sort());
  assert.equal(chapters.at(-1).id, 'glossar');
  assert.deepEqual(chapters.map((c) => c.num), chapters.map((_, i) => i + 1));
  assert.equal(b.chapters, chapters.length);
  for (const p of b.parts) {
    assert.ok(p.intro.length > 40, `${p.title}: Einleitung`);
    assert.ok(p.chapters.length > 0, p.title);
  }
  for (const c of chapters.filter((x) => !x.glossary)) {
    assert.ok(c.sections.length > 0, `${c.title}: Abschnitte`);
    c.sections.forEach((s, i) => {
      assert.equal(s.num, `${c.num}.${i + 1}`);
      assert.ok(s.blocks.length || s.cards?.length, `${s.num} ${s.h}: Inhalt`);
    });
  }
  // Karten-Hilfen stehen beim Kapitel (nicht mehr als eigener Anhang)
  assert.ok(chapters.some((c) => c.sections.some((s) => s.cards?.length > 3)));
  // reMarkable-Kapitel mit den neueren Funktionen
  const rm = JSON.stringify(chapters.find((c) => c.cid === 'remarkable'));
  for (const w of ['Tipp-Bogen nach Börsenstart', 'Tipp-Bogen abends', 'Tippschluss', 'Vorschläge bestätigen', 'leeres Formular', 'Beschlussbogen', 'Ordermappe', 'Handbuch als']) assert.ok(rm.includes(w), w);
  assert.doesNotMatch(rm, EMOJI);
  // Glossar: alphabetisch, Buchstabenköpfe aufsteigend und eindeutig, keine leere Gruppe
  const terms = b.glossary.letters.flatMap((g) => g.entries.map((e) => e.term));
  assert.deepEqual(terms, [...terms].sort((x, y) => x.localeCompare(y, 'de')));
  assert.equal(terms.length, b.glossary.count);
  const letters = b.glossary.letters.map((g) => g.letter);
  assert.equal(new Set(letters).size, letters.length);
  assert.deepEqual(letters, [...letters].sort((x, y) => x.localeCompare(y, 'de')));
  for (const g of b.glossary.letters) {
    assert.ok(g.entries.length > 0);
    for (const e of g.entries) assert.equal(H.letterOf(e.term), g.letter, e.term);
  }
  assert.equal(H.letterOf('Ölpreis'), 'O');
});

test('Satz: Wörter mit Auszeichnung bleiben zusammen, Einheiten gebunden, kein Umbruch auf einer frischen Seite', async () => {
  const w = H.richWords('<b>Kauf</b>: 5 % mehr<br>neu &amp; gut');
  assert.deepEqual(w[0], [{ t: 'Kauf', b: true }, { t: ':', b: false }]);
  assert.ok(w.some((x) => Array.isArray(x) && x[0].t === '5 %'), 'Zahl und Einheit nicht getrennt');
  assert.ok(w.some((x) => x.br));
  assert.ok(w.some((x) => Array.isArray(x) && x[0].t === '&'));
  // fresh(): eine gerade begonnene Seite wird nicht noch einmal umgebrochen
  assert.ok(await P.pdfReady());
  const { doc } = P.newDoc({ Title: 't' });
  const L = new P.Layout(doc, 'move', { dry: true, head: 'x' });
  assert.equal(H.fresh(L), true);
  assert.equal(L.pageNo, 1);
  assert.equal(H.fresh(L), false, 'leere Seite bleibt');
  assert.equal(L.pageNo, 1);
  L.y += 20;
  assert.equal(H.fresh(L), true);
  assert.equal(L.pageNo, 2);
  doc.end();
});

/** Lesezeichen aus dem PDF: [{title, depth}] (pdfkit: Titel als UTF-16-Hex) */
function outlines(buf) {
  const s = buf.toString('latin1');
  const objs = new Map();
  for (const m of s.matchAll(/(\d+) 0 obj([\s\S]*?)endobj/g)) objs.set(m[1], m[2].split(/stream\r?\n/)[0]);
  const root = /\/Outlines (\d+) 0 R/.exec(s)?.[1];
  const hex = (h) => { const b = Buffer.from(h, 'hex'); let o = ''; for (let i = 2; i + 1 < b.length; i += 2) o += String.fromCharCode(b.readUInt16BE(i)); return o; };
  const out = [];
  for (const [, d] of objs) {
    const t = /\/Title <([0-9a-fA-F]+)>/.exec(d) ?? /\/Title \(((?:\\.|[^\\)])*)\)/.exec(d);
    if (!t) continue;
    let depth = 0, par = /\/Parent (\d+) 0 R/.exec(d)?.[1];
    while (par && par !== root && depth < 10) { depth++; par = /\/Parent (\d+) 0 R/.exec(objs.get(par) ?? '')?.[1]; }
    let title = d.includes(`/Title <${t[1]}>`) ? hex(t[1]) : t[1].replace(/\\([()\\])/g, '$1');
    if (title.startsWith('\u00fe\u00ff')) title = Buffer.from(title.slice(2), 'latin1').swap16().toString('utf16le');
    out.push({ title, depth });
  }
  return out;
}

for (const dev of ['move', 'pro']) {
  test(`PDF ${dev}: keine leere Seite, Inhaltsverzeichnis mit stimmenden Seitenzahlen, Lesezeichen in drei Ebenen`, async () => {
    const r = await H.handbuchPdf({ version: '9.9.9', date: '16.12.2026' }, { dev });
    assert.equal(r.pdf.subarray(0, 5).toString(), '%PDF-');
    assert.ok(r.pdf.length < 3 * 1024 * 1024, `${r.pdf.length} Byte`);
    const pages = pdfText(r.pdf);
    assert.equal(pages.length, r.pages);
    // Seitengröße = Bildschirm des Geräts
    const [w, h] = P.pageSize(dev);
    const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(r.pdf.toString('latin1'));
    assert.ok(Math.abs(Number(box[1]) - w) < 0.5 && Math.abs(Number(box[2]) - h) < 0.5);
    // jede Seite hat Inhalt jenseits von Kopf- und Fußzeile
    const book = H.bookModel();
    pages.forEach((t, i) => {
      const body = t.split('\n').filter((l) => l.trim() && !/^Seite \d+$/.test(l.trim()) && !/^WiBoSim · fiktive Spielwelt/.test(l.trim()) && !/^(TEIL [IVX]+ · |\d+ · |WIBOSIM HANDBUCH)/.test(l.trim()) && !/^Inhalt( Seite \d+)?$/.test(l.trim())).join(' ');
      assert.ok(body.replace(/\s+/g, '').length >= 40, `Seite ${i + 1} ist (fast) leer: ${JSON.stringify(t.slice(0, 120))}`);
      assert.match(t, new RegExp(`Seite ${i + 1}\\b`), `Seitenzahl auf Seite ${i + 1}`);
    });
    // Seite 1: Titel und Inhalt; jede Kapitelzeile nennt die Seite, auf der das Kapitel beginnt
    assert.match(pages[0], /Handbuch/);
    assert.match(pages[0], /INHALT/);
    const flat = (t) => t.replace(/\s+/g, ' ');
    for (const p of book.parts) {
      for (const c of p.chapters) {
        const at = pages.findIndex((t) => t.includes(`KAPITEL ${c.num}\n`) || t.includes(`KAPITEL ${c.num}`));
        assert.ok(at >= 0, `Kapitel ${c.num} gesetzt`);
        assert.ok(new RegExp(`\\b${at + 1}\\b`).test(flat(pages[0]) + flat(pages[1] ?? '')), `Inhalt nennt Seite ${at + 1} für ${c.title}`);
      }
      assert.ok(pages.some((t) => t.includes(`TEIL ${p.num}\n`) || t.includes(`TEIL ${p.num}`)), `Teil ${p.num}`);
    }
    // Rücksprung: jede Seite ab 2 hat im Kopf ein Feld „Inhalt“ mit Link auf das Ziel `inhalt` (Seite 1)
    const raw = r.pdf.toString('latin1');
    const backLinks = (raw.match(/\/S \/GoTo\s*\/D \(inhalt\)/g) ?? []).length;
    assert.equal(backLinks, r.pages - 1, `${backLinks} Rücksprünge bei ${r.pages} Seiten`);
    assert.equal((raw.match(/\(inhalt\)/g) ?? []).length, r.pages, 'benanntes Ziel inhalt (Namensbaum) und je Seite ein Link');
    pages.slice(1).forEach((t, i) => assert.match(t, /\bInhalt\b/, `Feld „Inhalt“ auf Seite ${i + 2}`));
    // Lesezeichen: Inhalt, Teile (Ebene 1), Kapitel (2), Abschnitte und Buchstaben (3)
    const o = outlines(r.pdf);
    const at = (d) => o.filter((x) => x.depth === d);
    assert.ok(at(0).some((x) => x.title === 'Inhalt'));
    assert.equal(at(0).filter((x) => /^Teil [IVX]+ · /.test(x.title)).length, 7);
    assert.equal(at(1).length, book.chapters);
    assert.ok(at(2).length > 150, `${at(2).length} Abschnitte`);
    assert.ok(at(2).some((x) => x.title === 'A'), 'Glossar-Buchstaben');
    assert.ok(at(2).some((x) => /Nach dem Bestätigen/.test(x.title)));
  });
}

test('EPUB: keine erzwungenen Umbrüche, keine leere Datei, Inhaltsverzeichnis in drei Ebenen, Glossar sortiert', () => {
  const r = E.handbuchEpub({ version: '9.9.9', now: Date.UTC(2026, 11, 15) });
  const files = new Map(E.zipRead(r.epub).map((f) => [f.name, f.data.toString('utf8')]));
  const css = files.get('OEBPS/style.css');
  assert.doesNotMatch(css, /page-break|break-before|break-after|break-inside/, 'kein erzwungener Umbruch im CSS');
  assert.doesNotMatch(css, /margin[^;]*\d%/, 'keine Abstände in Prozent');
  const opf = files.get('OEBPS/content.opf');
  const spine = [...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((m) => m[1]);
  const hrefOf = new Map([...opf.matchAll(/<item id="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]]));
  for (const id of spine) {
    const x = files.get(`OEBPS/${hrefOf.get(id)}`);
    assert.equal(XMLValidator.validate(x), true, id);
    const body = /<body>([\s\S]*)<\/body>/.exec(x)[1];
    assert.ok(strip(body).length >= 400, `${hrefOf.get(id)}: zu wenig Text (${strip(body).length})`);
    assert.doesNotMatch(body, /style=|<br\s*\/?>\s*<br/, `${hrefOf.get(id)}: keine Leerzeilen-Umbrüche`);
  }
  // Datei je Kapitel (Glossar auf wenige Dateien verteilt), dazu die Titelseite mit Übersicht – keine Datei nur für einen Teiltitel
  const book = H.bookModel();
  const gl = spine.filter((id) => /^glossar/.test(hrefOf.get(id))).length;
  assert.ok(gl >= 1 && gl <= 6, `${gl} Glossardateien`);
  assert.equal(spine.length, 1 + (book.chapters - 1) + gl);
  assert.equal(hrefOf.get(spine[0]), 'titel.xhtml');
  assert.match(files.get('OEBPS/titel.xhtml'), /Teil I · Erste Schritte<\/a> <span class="small">\(Kapitel 1–2\)/);
  // Inhaltsverzeichnis: Teil → Kapitel → Abschnitt
  const nav = files.get('OEBPS/nav.xhtml');
  assert.match(nav, /<ol>[^]*?<li><a [^>]*>Teil I · Erste Schritte<\/a>\s*<ol><li><a [^>]*>1 Erste Schritte<\/a><ol><li><a [^>]*>1\.1 /);
  assert.match(nav, /Teil VI · reMarkable &amp; Infomonitor/);
  assert.match(nav, />16\.\d+ Nach dem Bestätigen: ein leeres Formular</);
  assert.match(files.get('OEBPS/toc.ncx'), /dtb:depth" content="3"/);
  // alle Verweise lösen auf
  const ids = new Map([...files].filter(([n]) => n.endsWith('.xhtml')).map(([n, x]) => [n, new Set([...x.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))]));
  for (const [n, x] of files) {
    if (!n.endsWith('.xhtml')) continue;
    for (const m of x.matchAll(/href="([^"#:]*)(?:#([^"]*))?"/g)) {
      if (!m[1] || m[1] === 'style.css') continue;
      assert.ok(files.has(`OEBPS/${m[1]}`), `${n} → ${m[1]}`);
      if (m[2]) assert.ok(ids.get(`OEBPS/${m[1]}`)?.has(m[2]), `${n} → ${m[1]}#${m[2]}`);
    }
  }
  // Glossar: Begriffe in Dateireihenfolge alphabetisch, Buchstabenköpfe aufsteigend
  const gtxt = spine.map((id) => hrefOf.get(id)).filter((h) => h.startsWith('glossar')).map((h) => files.get(`OEBPS/${h}`)).join('\n');
  const dts = [...gtxt.matchAll(/<dt id="[^"]+">([^<]+)<\/dt>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
  assert.equal(dts.length, r.terms);
  assert.deepEqual(dts, [...dts].sort((a, b) => a.localeCompare(b, 'de')));
  const heads = [...gtxt.matchAll(/<h3 class="letter"[^>]*>([^<]+)<\/h3>/g)].map((m) => m[1]);
  assert.deepEqual(heads, book.glossary.letters.map((g) => g.letter));
});

test('Einstellung „Handbuch als“: Vorgabe PDF, EPUB wählbar; beim Formatwechsel ersetzt das neue Handbuch das alte', async () => {
  const d = S.defaultPrefs({});
  assert.deepEqual(d.handbuch, { format: 'pdf' });
  assert.equal(S.mergePrefs({ dev: 'pro' }, {}).handbuch.format, 'pdf', 'alte Einträge bekommen die Vorgabe');
  assert.equal(S.cleanPrefs({ handbuch: { format: 'epub' } }, d).handbuch.format, 'epub');
  assert.throws(() => S.cleanPrefs({ handbuch: { format: 'docx' } }, d), (e) => e.status === 400);

  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rmhbt-'));
  const env = {
    PATH: `${path.dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
    WIBOSIM_SECRET_KEY: `${'k'.repeat(16)}Schluessel-fuer-Tests-0123456789`, RMAPI_BIN: path.join(SRC, '..', 'test', 'fake-rmapi.mjs'),
    RMAPI_FAKE_LOG: path.join(fs.mkdtempSync(path.join(TMP, 'log-')), 'calls.log'),
  };
  const cloud = () => { try { return JSON.parse(fs.readFileSync(`${env.RMAPI_FAKE_LOG}.cloud.json`, 'utf8')).docs; } catch { return []; } };
  const store = new Store(fs.mkdtempSync(path.join(TMP, 'g-')));
  const g = new Game({ store });
  const a = (await g.register({ name: 'Hanna Handbuch', password: 'GeheimesPasswort99!' })).player;
  let rm = null;
  const tinyPdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
  const render = async (p, kind, dev, key) => ({ pdf: kind === 'handbuch' && rm.handbuchFormat(p) === 'epub' ? E.zipStore([{ name: 'mimetype', data: 'application/epub+zip', store: true }]) : tinyPdf, name: S.docName[kind](key) });
  rm = new S.Remarkable(g, { store, env, fetch: async () => new Response('eyJhbGciOiJIUzI1NiJ9.eyJ4IjoxfQ.sig', { status: 200 }), cfg: () => ({ openTime: '09:00', closeTime: '17:30', timezone: 'Europe/Berlin' }), playerGapMs: 0, render });
  await rm.pair(a, 'abcd2345');
  assert.equal(rm.view(a).prefs.handbuch.format, 'pdf');
  rm.send(a, { kind: 'handbuch' });
  await rm.drain();
  const hb = () => cloud().filter((x) => x.path.startsWith('/WiBoSim/Handbuch/'));
  assert.deepEqual(hb().map((x) => [x.path, x.fmt]), [['/WiBoSim/Handbuch/WiBoSim Handbuch', 'pdf']]);
  rm.setPrefs(a, { handbuch: { format: 'epub' } });
  rm.send(a, { kind: 'handbuch' });
  await rm.drain();
  assert.deepEqual(hb().map((x) => [x.path, x.fmt]), [['/WiBoSim/Handbuch/WiBoSim Handbuch', 'epub']], 'nur eine Fassung, im neuen Format');
  assert.equal(rm.handbuchFormat(a, 'pdf'), 'pdf', 'Vorschau kann das Format wählen');
  store.close?.();
});

test('Handbuch: einmal gesetzt, danach aus dem Zwischenspeicher (gleich für alle Spieler); langes Zeitlimit für den Satz', async () => {
  const { JOB_MS_OF } = await import('./remarkable/pdfjob.js');
  assert.ok(JOB_MS_OF.handbuch >= 5 * 60_000, 'Handbuch darf auf dem Raspberry Pi länger brauchen');
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rmhbc-'));
  const store = new Store(fs.mkdtempSync(path.join(TMP, 'g-')));
  const g = new Game({ store });
  const a = (await g.register({ name: 'Cora Cache', password: 'GeheimesPasswort99!' })).player;
  const b = (await g.register({ name: 'Bert Buch', password: 'GeheimesPasswort99!' })).player;
  const rm = new S.Remarkable(g, { store, env: {}, cfg: () => ({ timezone: 'Europe/Berlin' }), inlinePdf: true });
  const r1 = await rm.render(a, 'handbuch', 'move');
  const r2 = await rm.render(b, 'handbuch', 'move');
  assert.ok(r1.pdf.length > 100_000 && r1.pages > 50);
  assert.equal(r2.pdf, r1.pdf, 'zweites Mal aus dem Zwischenspeicher');
  assert.equal(rm.stats.handbuchCache, 1);
  assert.equal(r2.name, 'WiBoSim Handbuch');
  store.close?.();
});
