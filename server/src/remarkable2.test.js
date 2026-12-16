// reMarkable, Schritt 2: weitere Unterlagen. Jede Art als PDF gültig, durchsuchbar und unter 3 MB auf allen Geräten
// (Abendbericht, Wochenbericht, Analystenmappe mit Notizrand, Börsenprospekt, HV-Einladung, Vorstandsmappe); Satz im
// Worker-Thread; Handbuch als EPUB 3 (mimetype zuerst und unkomprimiert, container.xml, nav, alle Verweise auflösbar,
// unter 1 MB); Einstellungen mit Vorgaben für alte Einträge; Tagesgrenze (Knopfdruck zählt mit); Auslöser Börsengang,
// Hauptversammlung, Quartalszahlen und Firmenbericht mit dem Ersatzprogramm für rmapi; Aufräumen je Art nach Datum.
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
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rm2-'));
const SRC = path.dirname(fileURLToPath(import.meta.url));
const FAKE = path.join(SRC, '..', 'test', 'fake-rmapi.mjs');
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const S = await import('./remarkable/service.js');
const D = await import('./remarkable/docs.js');
const M = await import('./remarkable/mappen.js');
const P = await import('./remarkable/pdf.js');
const E = await import('./remarkable/epub.js');
const J = await import('./remarkable/pdfjob.js');
const { XMLValidator } = await import('fast-xml-parser');

settings.news.enabled = false;
Object.assign(settings.game, { firmInsideEvents: false });
const KEY = 'k'.repeat(16) + 'Schluessel-fuer-Tests-0123456789';
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJkZXZpY2UiOiJ0ZXN0LWdlcmFldCJ9.GEHEIM-geraete-token-0123456789abcdef';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rm2t-'));
const envFor = () => ({
  PATH: `${path.dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
  WIBOSIM_SECRET_KEY: KEY, RMAPI_BIN: FAKE, RMAPI_FAKE_LOG: path.join(fs.mkdtempSync(path.join(TMP, 'log-')), 'calls.log'),
});
const cloud = (env) => { try { return JSON.parse(fs.readFileSync(`${env.RMAPI_FAKE_LOG}.cloud.json`, 'utf8')).docs; } catch { return []; } };
const fakeFetch = () => async () => new Response(TOKEN, { status: 200 });
const tinyPdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
// Handbuch kommt in der Vorgabe als PDF (Einstellung „Handbuch als“)
const stub = async (p, kind, dev, key) => ({ pdf: tinyPdf, name: S.docName[kind](key) });
const berlin = (y, m, d, hh, mm) => Date.UTC(y, m - 1, d, hh - 1, mm);   // Dezember: UTC+1

/** Spielwelt mit Verlauf (Tagesbalken, Index, Depot, Ausführungen von heute), Börsengang, Hauptversammlung, eigener Firma */
async function richWorld() {
  const store = new Store(fs.mkdtempSync(path.join(TMP, 'g-')));
  const g = new Game({ store });
  const a = (await g.register({ name: 'Rita Remark', password: 'GeheimesPasswort99!' })).player;
  a.xp = 3000;
  const syms = [...g.stocks.values()].filter((s) => s.kind === 'stock').map((s) => s.symbol);
  a.watch = syms.slice(3, 7);
  for (let i = 0; i < 400; i++) { g.clock.now(); g.tick(); }
  let x = 7;
  const rnd = () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
  const ins = store.db.prepare('INSERT OR REPLACE INTO daily_bars (symbol, day, ts, o, h, l, c, v) VALUES (?,?,?,?,?,?,?,?)');
  const D0 = g.day, N = 40, t0 = g.clock.now();
  for (const s of g.stocks.values()) {
    if (s.kind !== 'stock') continue;
    let c = s.last * 0.9;
    for (let k = N; k >= 1; k--) { c *= 1 + (rnd() - 0.48) * 0.04; ins.run(s.symbol, D0 - k, t0 - k * 86_400_000, c, c * 1.01, c * 0.99, c, 1000); }
    s.prevClose = s.last / (1 + (rnd() - 0.48) * 0.05);
  }
  let iv = 9400;
  g.indices.st.hist.WIBO10 = [];
  for (let k = N; k >= 1; k--) { iv *= 1 + (rnd() - 0.47) * 0.015; g.indices.st.hist.WIBO10.push([D0 - k, Math.round(iv * 100) / 100]); }
  const picks = syms.slice(0, 6);
  for (const [i, sym] of picks.entries()) { const s = g.stocks.get(sym); a.positions[sym] = { qty: 20 + i * 15, avgCost: s.last * (0.85 + rnd() * 0.3) }; a.cash -= a.positions[sym].qty * a.positions[sym].avgCost; }
  let ev = 100_000;
  a.eqHist = [];
  for (let k = 0; k < 20; k++) { ev *= 1 + (rnd() - 0.45) * 0.02; a.eqHist.push(Math.round(ev)); }
  const tn = g.clock.now();
  for (const [i, sym] of picks.slice(0, 3).entries()) g.pendingFills.push({ ts: tn - (3 - i) * 3_600_000, owner: a.id, account: a.id, symbol: sym, side: i % 2 ? 'sell' : 'buy', qty: 10 + i, price: g.stocks.get(sym).last, fee: 4.9, realized: i % 2 ? 182.4 : 0, kind: 'trade', season: g.season.n });
  a.cash += 150_000;
  g.firm.found(a, { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' }, name: 'Kiesel Werke', sector: 'tech' });
  const pf = g.firm.firmOf(a.id);
  for (let i = 0; i < 200 && pf.reports < 1; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); }
  // erst nach dem Firmenbericht: Börsengang in der Zeichnungsfrist, offene Hauptversammlung eines Depotwerts
  const ipo = g.ipo.pending.find((x) => x.status === 'signup' && !x.firm) ?? g.ipo.announce({});
  const hv = g.agm.open.find((m) => a.positions[m.symbol]?.qty > 0) ?? g.agm.announce(g.stocks.get(picks[0]));
  return { g, store, a, syms, picks, ipo, hv, pf };
}

let W = null;
const world = async () => (W ??= await richWorld());

// ================================================================ Unterlagen als PDF
const EXPECT = {
  abend: [/Abendbericht/i, /Rita\s+Remark/i, /Depot/i, /Branchen/i],
  wochenbericht: [/Wochenbericht/i, /Index/i, /Rangliste/i],
  mappe: [/Analystenmappe/i, /NOTIZEN/i, /Kursverlauf/i],
  prospekt: [/Börsenprospekt|BÖRSENPROSPEKT/i, /Zeichnung/i, /Risiken|RISIKEN/i],
  hv: [/Hauptversammlung/i, /Tagesordnung|TAGESORDNUNG/i],
  vorstand: [/Vorstandsmappe/i, /Kiesel Werke/i],
};

test('jede Unterlage als PDF: gültig, durchsuchbarer Text, Seitengröße, unter 3 MB – auf allen Geräten', { timeout: 240_000 }, async (t) => {
  if (!(await P.pdfReady())) { t.skip('pdfkit nicht installiert'); return; }
  const { g, a, picks, ipo, hv } = await world();
  const models = {
    abend: D.abendModel(g, a), wochenbericht: D.wochenberichtModel(g, a), mappe: D.mappeModel(g, picks[0], a),
    prospekt: D.prospektModel(g, ipo.id, a), hv: D.hvModel(g, hv.id, a), vorstand: D.vorstandModel(g, a),
  };
  // Modelle sind reines JSON (gehen so an den Worker)
  for (const [k, m] of Object.entries(models)) assert.deepEqual(JSON.parse(JSON.stringify(m)), m, k);
  assert.throws(() => D.mappeModel(g, 'GIBTSNICHT', a), (e) => e.status === 400);
  assert.throws(() => D.prospektModel(g, 'gibtsnicht', a), (e) => e.status === 404);
  for (const [kind, m] of Object.entries(models)) {
    for (const dev of P.DEVICE_IDS) {
      const r = await M.DRAW[kind](m, { dev });
      const tag = `${kind}/${dev}`;
      assert.equal(r.pdf.subarray(0, 5).toString(), '%PDF-', tag);
      assert.ok(r.pdf.subarray(-6).toString().includes('%%EOF'), tag);
      assert.ok(r.pdf.length < 3 * 1024 * 1024, `${tag}: ${r.pdf.length} Byte`);
      const pages = pdfText(r.pdf);
      assert.equal(pages.length, r.pages, tag);
      const all = pages.join('\n');
      for (const re of EXPECT[kind]) assert.match(all, re, `${tag}: ${re}`);
      assert.ok(!all.includes('???'), `${tag}: alle Zeichen zuordenbar`);
      assert.ok(!/\[object Object\]|undefined|NaN/.test(all), `${tag}: keine Platzhalter`);
      const [w, h] = P.pageSize(dev);
      const mb = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(r.pdf.toString('latin1'));
      assert.ok(mb && Math.abs(mb[1] - w) < 0.01 && Math.abs(mb[2] - h) < 0.01, `${tag}: Seitengröße`);
    }
  }
  // Analystenmappe: Notizrand auf jeder Seite
  const r = await M.mappePdf(models.mappe, { dev: 'move' });
  for (const [i, pg] of pdfText(r.pdf).entries()) assert.match(pg, /NOTIZEN/, `Seite ${i + 1} mit Notizrand`);
});

test('PDF-Satz im Worker-Thread: gleiches Ergebnis, Hauptthread frei', { timeout: 120_000 }, async (t) => {
  if (!(await P.pdfReady())) { t.skip('pdfkit nicht installiert'); return; }
  const { g, a } = await world();
  const m = D.abendModel(g, a);
  const before = J.jobStats.worker;
  // Hauptthread misst, wie lange er während des Satzes am Stück blockiert ist
  let maxGap = 0, last = performance.now();
  const iv = setInterval(() => { const n = performance.now(); maxGap = Math.max(maxGap, n - last); last = n; }, 5);
  const t0 = performance.now();
  const r = await J.renderPdf('abend', m, { dev: 'move' });
  const ms = performance.now() - t0;
  clearInterval(iv);
  assert.equal(J.jobStats.worker, before + 1, 'im Worker gesetzt');
  assert.equal(r.pdf.subarray(0, 5).toString(), '%PDF-');
  assert.match(pdfText(r.pdf).join('\n'), /Abendbericht/);
  const inl = await J.renderPdf('abend', m, { dev: 'move', inline: true });
  assert.equal(inl.pages, r.pages);
  assert.ok(maxGap < Math.max(150, ms / 2), `Hauptthread höchstens kurz blockiert (${Math.round(maxGap)} ms bei ${Math.round(ms)} ms Satz)`);
  await assert.rejects(J.renderPdf('gibtsnicht', m, {}), /Unbekannte Unterlage/);
  J.stopPdfWorker();
});

// ================================================================ Satzspiegel und Seitenfluss
/** extreme Inhalte: sehr lange Firmennamen und Wörter, viele Einträge (Tabellen, Listen, Tagesordnung) */
function extremeModels(src) {
  const m = structuredClone(src);
  const LONG = 'Nordwiborische Wasserstoff- und Energieinfrastruktur-Beteiligungsgesellschaft Kutterbrück-Süd';
  const WORD = 'Donaudampfschifffahrtsgesellschaftskapitänsmützenfabrik';
  const n = (k, f) => Array.from({ length: k }, (_, i) => f(i));
  const a = m.abend;
  a.player = 'Maximiliane Friederike von Hohenstein-Wiboriental';
  a.rows = n(16, (i) => ({ sym: `SYM${i}`, name: `${LONG} ${i}`, qty: 99999, px: 123456.78, ch: (i - 8) * 0.7 || 0.3, value: 123456789, dayEur: -1234567 }));
  a.winners = a.rows.filter((r) => r.ch > 0).slice(0, 4); a.losers = a.rows.filter((r) => r.ch < 0).slice(0, 4);
  a.orders = n(14, (i) => ({ when: '09:15', side: i % 2 ? 'Verkauf' : 'Kauf', sym: `LANGSYM${i}`, name: LONG, qty: 123456789, px: 123456.78, realized: i % 2 ? -1234567.89 : 9876543.21 }));
  a.sectors = n(14, (i) => ({ label: `Branche ${i} und ${WORD}`, v: (i - 7) * 0.5 }));
  a.why = { ...(a.why ?? {}), index: a.index, text: 'Die Kurse bewegten sich, weil viele Anleger umschichteten. '.repeat(8), contrib: n(6, () => ({ name: LONG, change: 1.2 })), stocks: n(8, (i) => ({ name: `${LONG} ${i}`, change: i - 4, mine: i % 2 ? 'Depot' : '', text: 'Kurstreiber waren neue Zahlen und die Lage der Branche. '.repeat(6) })) };
  a.tomorrow = { label: 'Donnerstag, 17. Dezember', items: n(12, (i) => ({ when: '09:00', kind: 'Quartalszahlen', title: `${LONG} legt Quartalszahlen vor ${i}`, detail: `${WORD} ${WORD}`, mine: i % 3 ? '' : 'Depot' })), more: 30 };
  const w = m.wochenbericht;
  w.ranking.top = n(5, (i) => ({ name: `${WORD}${i}`, pct: 3 - i, me: false }));
  w.moves = n(12, (i) => ({ label: `SYM${i}${WORD}`, v: (i - 6) * 0.9 || 0.2 }));
  const dec = (i, s) => ({ name: LONG, sym: `SYM${i}`, pnl: s * (i + 1) * 1234.5, pct: 12.3, qty: 99999, side: 'long', when: 'Mittwoch 14:22' });
  w.trades = { closed: 6, wins: 3, realized: 4000, best: n(3, (i) => dec(i, 1)), worst: n(3, (i) => dec(i, -1)) };
  w.lesson = { title: `${WORD} `.repeat(3), text: 'Sehr langer Lernimpuls zum eigenen Handeln. '.repeat(14), from: 'Trade-Auswertung' };
  const mp = m.mappe;
  mp.head.name = LONG; mp.head.sector = `${mp.head.sector} und ${WORD}`;
  mp.desc = 'Beschreibung des Unternehmens. '.repeat(25); mp.model = 'Geschäftsmodell mit vielen Teilen. '.repeat(18);
  mp.products = n(6, (i) => `${WORD} Produktlinie ${i} mit sehr langer Bezeichnung und Zusatz`);
  mp.chances = n(6, () => 'Chance auf mehr Umsatz. '.repeat(10)); mp.risks = n(6, () => 'Risiko durch Wettbewerb. '.repeat(10));
  mp.milestones = n(8, (i) => ({ year: 1990 + i, text: `${WORD} Meilenstein `.repeat(4) }));
  mp.chronicle = n(14, (i) => ({ when: '12. Dezember 2026', title: `${LONG} – Ereignis ${i}`, text: 'Chronik eines Ereignisses. '.repeat(9) }));
  if (mp.analysts) mp.analysts.ratings = n(20, (i) => ({ firm: `${LONG} Research ${i}`, rating: 'Kaufen', target: 123456.78 }));
  mp.peers = n(6, (i) => ({ symbol: `PEER${i}`, name: LONG, pe: 12.3, mcap: 1.2e12 }));
  mp.news = n(6, (i) => ({ title: `${LONG} meldet ${WORD} ${i}`, when: '12. Dezember 2026' }));
  mp.fazit = 'Fazit mit vielen Sätzen. '.repeat(45);
  const pr = m.prospekt;
  pr.company.name = LONG; pr.company.sector = `${pr.company.sector} und ${WORD}`;
  Object.assign(pr, { desc: mp.desc, model: mp.model, products: mp.products, risks: mp.risks, chances: mp.chances, milestones: mp.milestones.slice(0, 6), prospectusText: 'Prospekttext. '.repeat(100) });
  pr.uses = n(6, (i) => ({ label: `${WORD} ${i}`, text: 'Verwendung des Erlöses. '.repeat(8), pct: 10 + i }));
  const hv = m.hv;
  hv.company.name = LONG;
  hv.items = n(12, (i) => ({ n: i + 1, key: `k${i}`, title: `${WORD} Beschlussfassung über ${LONG} ${i}`, desc: 'Beschlussvorschlag der Verwaltung. '.repeat(11), avwWhy: 'Begründung der Leitlinie. '.repeat(8), avw: 'Ja', advice: 'Nein', p: 55, counter: false, mine: i % 2 ? 'Ja' : '' }));
  const v = m.vorstand;
  v.firm.name = LONG;
  v.cal = n(10, (i) => ({ in: i, title: `${WORD} Frist ${i}`, detail: 'Detail zur Frist. '.repeat(6), level: i % 3 ? '' : 'warn' }));
  v.todo = n(8, (i) => ({ title: `${LONG} Aufgabe ${i}`, detail: 'Aufgabe mit Erklärung. '.repeat(7) }));
  v.holders = n(8, (i) => ({ name: WORD.slice(0, 30), role: 'Gründerin und Vorständin für Finanzen und Strategie', pct: 12.5, me: i === 0 }));
  v.decisions = n(6, () => ({ text: 'Beschluss der Gründergruppe. '.repeat(6) }));
  return m;
}

test('Satzspiegel: kein Text über Seiten- oder Spaltenrand, keine halb leeren Seiten, nichts gekappt – realistisch und extrem, Move und Pro', { timeout: 240_000 }, async (t) => {
  if (!(await P.pdfReady())) { t.skip('pdfkit nicht installiert'); return; }
  const { g, a, picks, ipo, hv } = await world();
  const real = {
    abend: D.abendModel(g, a), wochenbericht: D.wochenberichtModel(g, a), mappe: D.mappeModel(g, picks[0], a),
    prospekt: D.prospektModel(g, ipo.id, a), hv: D.hvModel(g, hv.id, a), vorstand: D.vorstandModel(g, a),
  };
  // Die Modelle kürzen lange Texte bewusst (clip, „ …“ am Ende) – geprüft wird hier nur der Satz: Modell-Auslassungen weg
  const unclip = (x) => (typeof x === 'string' ? x.replace(/ …$/, '.') : Array.isArray(x) ? x.map(unclip) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, unclip(v)])) : x);
  const sets = { realistisch: unclip(real), extrem: extremeModels(real) };
  // jede gezeichnete Textzeile mitschreiben (Lage, Breite, Spalte)
  const orig = P.Layout.prototype.text;
  let rec = null;
  P.Layout.prototype.text = function (txt, x, y, f, size, color, o = {}) {
    if (!this.dry && txt && rec) {
      const sp = o.characterSpacing ?? 0;
      rec.push({ p: this.pageNo, t: String(txt), x, y, size, sp, w: this.width(txt, f, size, o.features) + sp * String(txt).length, L: this, colR: this.inSpan ? null : this.M + this.col * this.pitch + this.dx + this.colW, rail: this.railW ? this.W - this.M - this.railW : null });
    }
    return orig.call(this, txt, x, y, f, size, color, o);
  };
  try {
    for (const [set, models] of Object.entries(sets)) {
      for (const [kind, m] of Object.entries(models)) {
        for (const dev of ['move', 'pro']) {
          rec = [];
          const r = await M.DRAW[kind](m, { dev });
          const tag = `${set}/${kind}/${dev}`;
          const fill = new Map();
          for (const e of rec) {
            const L = e.L, tol = 0.6;
            const where = `${tag} Seite ${e.p}: „${e.t.slice(0, 50)}“`;
            assert.ok(e.x >= L.M - tol && e.x + e.w <= L.W - L.M + tol, `${where} über den Seitenrand (x ${e.x.toFixed(1)}, Breite ${e.w.toFixed(1)})`);
            assert.ok(e.y >= L.M - tol && e.y + e.size <= L.H - L.M + 2.5, `${where} über Kopf- oder Fußrand`);
            const inRail = e.rail != null && e.x >= e.rail - 1;
            if (e.colR != null && !inRail) assert.ok(e.x + e.w <= e.colR + tol, `${where} über den Spaltenrand um ${(e.x + e.w - e.colR).toFixed(1)} pt`);
            // realistische Inhalte: Fließtext, Tabellen und Listen vollständig; Auslassung nur in Kopf- und Dachzeilen
            if (set === 'realistisch' && !e.sp) assert.ok(!e.t.includes('…'), `${where} gekürzt`);
            if (!inRail && e.y + e.size < L.bottom + 1) fill.set(e.p, Math.max(fill.get(e.p) ?? 0, (e.y + e.size - L.M) / (L.bottom - L.M)));
          }
          // jede Seite außer der letzten mindestens zu 55 % gefüllt (gemessen an der tiefsten Textzeile)
          for (let p = 1; p < r.pages; p++) assert.ok((fill.get(p) ?? 0) >= 0.55, `${tag}: Seite ${p} nur zu ${Math.round((fill.get(p) ?? 0) * 100)} % gefüllt`);
        }
      }
    }
  } finally { P.Layout.prototype.text = orig; }
});

// ================================================================ Handbuch als EPUB
test('Handbuch als EPUB 3: mimetype zuerst und unkomprimiert, container.xml, nav mit Inhaltsverzeichnis, Verweise, unter 1 MB', () => {
  const r = E.handbuchEpub({ version: '9.9.9', now: Date.UTC(2026, 11, 15) });
  const buf = r.epub;
  assert.ok(buf.length < 1024 * 1024, `${buf.length} Byte`);
  // erster lokaler Eintrag: mimetype, Methode 0 (gespeichert), kein Extrafeld
  assert.equal(buf.readUInt32LE(0), 0x04034b50);
  assert.equal(buf.readUInt16LE(8), 0, 'unkomprimiert');
  const nl = buf.readUInt16LE(26), xl = buf.readUInt16LE(28);
  assert.equal(xl, 0, 'kein Extrafeld');
  assert.equal(buf.subarray(30, 30 + nl).toString(), 'mimetype');
  assert.equal(buf.subarray(30 + nl, 30 + nl + 20).toString(), 'application/epub+zip');
  const list = E.zipRead(buf);
  assert.equal(list[0].method, 0);
  assert.ok(list.slice(1).every((f) => f.method === 8), 'übrige Dateien komprimiert');
  const files = new Map(list.map((f) => [f.name, f.data]));
  const names = [...files.keys()];
  assert.equal(names[0], 'mimetype');
  const txt = (n) => files.get(n).toString('utf8');
  const container = txt('META-INF/container.xml');
  const opfPath = /full-path="([^"]+)"/.exec(container)[1];
  assert.ok(files.has(opfPath), 'OPF vorhanden');
  const opf = txt(opfPath);
  assert.match(opf, /<package[^>]+version="3\.0"/);
  assert.match(opf, /<dc:language>de<\/dc:language>/);
  assert.match(opf, /dcterms:modified/);
  const base = opfPath.replace(/[^/]*$/, '');
  const items = [...opf.matchAll(/<item [^>]*href="([^"]+)"[^>]*>/g)].map((m) => m[1]);
  for (const h of items) assert.ok(files.has(base + h), `Manifest: ${h}`);
  assert.match(opf, /properties="nav"/);
  const spine = [...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(spine.length >= 10);
  const navHref = /<item [^>]*href="([^"]+)"[^>]*properties="nav"/.exec(opf)?.[1] ?? /<item [^>]*properties="nav"[^>]*href="([^"]+)"/.exec(opf)?.[1];
  const nav = txt(base + navHref);
  assert.match(nav, /epub:type="toc"/);
  assert.ok((nav.match(/<li>/g) ?? []).length >= r.chapters, 'jedes Kapitel im Inhaltsverzeichnis');
  // alle XML-Dateien wohlgeformt, alle inneren Verweise führen zu vorhandenen Dateien und Ankern
  const ids = new Map();
  for (const n of names.filter((x) => /\.(xhtml|xml|opf|ncx)$/.test(x))) {
    assert.equal(XMLValidator.validate(txt(n)), true, `wohlgeformt: ${n}`);
    ids.set(n, new Set([...txt(n).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  }
  for (const n of names.filter((x) => x.endsWith('.xhtml'))) {
    const dir = n.replace(/[^/]*$/, '');
    for (const m of txt(n).matchAll(/href="([^"#:]*)(?:#([^"]*))?"/g)) {
      const target = m[1] ? dir + m[1] : n;
      if (m[1] && /^[a-z]+:/.test(m[1])) continue;
      assert.ok(files.has(target), `${n} → ${m[1]}`);
      if (m[2]) assert.ok(ids.get(target)?.has(m[2]), `${n} → ${m[1]}#${m[2]}`);
    }
  }
  const all = names.filter((x) => x.endsWith('.xhtml')).map(txt).join('\n');
  assert.match(all, /Glossar/);
  assert.ok(r.terms > 50, `${r.terms} Begriffe`);
  assert.ok(!/<script|<img|style="|onclick/.test(all), 'nur einfaches XHTML ohne Skripte und Bilder');
  // stabil: gleiches Buch bei gleicher Version
  assert.deepEqual(E.handbuchEpub({ version: '9.9.9', now: Date.UTC(2026, 11, 15) }).epub, buf);
});

// ================================================================ Einstellungen und Tagesgrenze
test('Einstellungen: Vorgaben je Art, alte Einträge ergänzt, Prüfung', () => {
  const d = S.defaultPrefs({ openTime: '09:00', closeTime: '17:30' });
  assert.deepEqual(d.abend, { on: false, time: '18:00' });
  assert.equal(d.wochenbericht.on, true);
  assert.equal(d.hv.on, true);
  assert.equal(d.prospekt.on, false);
  assert.equal(d.mappe.auto, false);
  assert.deepEqual(d.vorstand, { on: false, monthly: false });
  assert.equal(d.limit, null);
  const old = { kurier: { on: false, time: '07:15' }, woche: { on: true, time: '07:00' }, dev: 'pro', keep: 5 };
  const m = S.mergePrefs(old, {});
  assert.equal(m.kurier.time, '07:15');
  assert.equal(m.dev, 'pro');
  assert.equal(m.abend.on, false);
  assert.equal(m.hv.on, true);
  const c = S.cleanPrefs({ abend: { on: true, time: '19:05' }, mappe: { auto: true, on: true }, vorstand: { monthly: true }, hv: { time: '10:00' }, limit: 3 }, m);
  assert.deepEqual(c.abend, { on: true, time: '19:05' });
  assert.deepEqual(c.mappe, { auto: true }, 'nur bekannte Felder');
  assert.equal(c.vorstand.monthly, true);
  assert.equal(c.hv.time, undefined, 'Ereignisse ohne Uhrzeit');
  assert.equal(c.limit, 3);
  assert.equal(S.cleanPrefs({ limit: null }, c).limit, null);
  assert.throws(() => S.cleanPrefs({ limit: 0 }, c), /Tagesgrenze/);
  assert.throws(() => S.cleanPrefs({ abend: { time: '25:00' } }, c), /HH:MM/);
  // Namen und Aufräum-Muster je Art
  assert.equal(S.docName.mappe('WIBO 2026-12-15'), 'Analystenmappe WIBO 2026-12-15');
  assert.equal(S.docName.handbuch('1.0'), 'WiBoSim Handbuch');
  for (const k of S.KINDS) assert.ok(S.OWN_RE[k] && S.KIND_NAME[k], k);
  assert.ok(S.OWN_RE.mappe.test('Analystenmappe AB.C 2026-12-15'));
  assert.ok(!S.OWN_RE.mappe.test('Analystenmappe 2026-12-15'));
  assert.ok(!S.OWN_RE.abend.test('Abendbericht 2026-12-15 Kopie'));
  assert.deepEqual(['Analystenmappe ZZ 2026-12-01', 'Analystenmappe AA 2026-12-09', 'Analystenmappe MM 2026-12-03'].sort(S.byStamp),
    ['Analystenmappe ZZ 2026-12-01', 'Analystenmappe MM 2026-12-03', 'Analystenmappe AA 2026-12-09'], 'nach Datum, nicht nach Kürzel');
});

test('Tagesgrenze: Knopfdruck zählt mit, 429 darüber, Termin gilt als erledigt, Testversand frei, neuer Tag', async () => {
  const store = new Store(fs.mkdtempSync(path.join(TMP, 'g-')));
  const clock = { t: berlin(2026, 12, 16, 12, 0) };
  const g = new Game({ store, now: () => clock.t });
  const a = (await g.register({ name: 'Rita Remark', password: 'GeheimesPasswort99!' })).player;
  const syms = [...g.stocks.values()].filter((s) => s.kind === 'stock').map((s) => s.symbol);
  const cfg = { openTime: '09:00', closeTime: '17:30', timezone: 'Europe/Berlin', remarkableDailyMax: 3 };
  const rm = new S.Remarkable(g, { store, env: envFor(), fetch: fakeFetch(), cfg: () => cfg, playerGapMs: 0, render: stub });
  assert.throws(() => rm.send(a, { kind: 'mappe', symbol: syms[0] }), (e) => e.status === 409, 'erst koppeln');
  await rm.pair(a, 'abcd2345');
  assert.deepEqual(rm.view(a).daily, { used: 0, max: 3, adminMax: 3 });
  assert.throws(() => rm.send(a, { kind: 'abend' }), (e) => e.status === 400, 'nicht auf Knopfdruck');
  assert.throws(() => rm.send(a, { kind: 'mappe', symbol: 'GIBTSNICHT' }), (e) => e.status === 400);
  rm.send(a, { kind: 'mappe', symbol: syms[0] });
  assert.throws(() => rm.send(a, { kind: 'mappe', symbol: syms[0] }), (e) => e.status === 409, 'schon unterwegs');
  rm.send(a, { kind: 'mappe', symbol: syms[1] });
  rm.send(a, { kind: 'handbuch' });
  assert.throws(() => rm.send(a, { kind: 'mappe', symbol: syms[2] }), (e) => e.status === 429 && /3 Sendungen/.test(e.message));
  assert.equal(rm.view(a).daily.used, 3);
  rm.test(a);   // Testversand zählt nicht
  assert.equal(rm.view(a).daily.used, 3);
  await rm.drain();
  const names = cloud(rm.env).map((d) => d.path);
  assert.ok(names.includes(`/WiBoSim/Mappen/Analystenmappe ${syms[0]} 2026-12-16`), names.join(', '));
  assert.ok(names.includes('/WiBoSim/Handbuch/WiBoSim Handbuch'));
  // geplante Ausgabe über der Grenze: ausgelassen, nicht jede Minute neu versucht
  rm.setPrefs(a, { abend: { on: true } });
  rm.tick(berlin(2026, 12, 16, 18, 0));
  assert.equal(rm.queue.length, 0);
  assert.equal(rm.recs.get(a.id).last.abend, '2026-12-16');
  const thr = rm.stats.gedrosselt;
  rm.tick(berlin(2026, 12, 16, 18, 1));
  assert.equal(rm.stats.gedrosselt, thr, 'nicht erneut versucht');
  // Spieler wählt weniger als die Spielleitung; neuer Tag beginnt bei null
  rm.setPrefs(a, { limit: 1 });
  clock.t = berlin(2026, 12, 17, 12, 0);
  assert.deepEqual(rm.view(a).daily, { used: 0, max: 1, adminMax: 3 });
  rm.send(a, { kind: 'mappe', symbol: syms[3] });
  assert.throws(() => rm.send(a, { kind: 'handbuch' }), (e) => e.status === 429);
  assert.equal(rm.adminView().tagesgrenze, 3);
  assert.ok(!JSON.stringify(rm.adminView()).includes(TOKEN.slice(-20)));
  store.close?.();
});

// ================================================================ Auslöser
test('Auslöser: Börsengang, Hauptversammlung, Quartalszahlen, Firmenbericht – je Ereignis einmal; echte Unterlagen über rmapi', { timeout: 180_000 }, async (t) => {
  const { g, store, a, picks, ipo, hv, pf } = await world();
  const env = envFor();
  let rendered = [];
  const rm = new S.Remarkable(g, {
    store, env, fetch: fakeFetch(), playerGapMs: 0, inlinePdf: false,
    cfg: () => ({ openTime: '09:00', closeTime: '17:30', timezone: 'Europe/Berlin', remarkableDailyMax: 20 }),
  });
  const real = rm.render.bind(rm);
  rm.render = async (...args) => { rendered.push([args[1], args[4]]); return real(...args); };
  await rm.pair(a, 'abcd2345');
  const pend = () => [...(rm.busy ? [rm.busy] : []), ...rm.queue].map((j) => `${j.kind}:${j.ref}`);
  const noon = berlin(2026, 12, 16, 12, 0);   // Mittwoch, kein fester Termin fällig
  // Vorgaben: HV an (Aktionär), Prospekt nur bei Merkliste, Mappe und Vorstand aus
  a.watch = a.watch.filter((s) => s !== ipo.symbol);
  // je nach Zufallsstart beruft eine zweite Firma aus dem Depot ebenfalls eine Hauptversammlung ein: für diesen Test nur eine
  for (const m of g.agm.open) if (m.id !== hv.id && a.positions[m.symbol]?.qty > 0) m.status = 'done';
  rm.tick(noon);
  assert.deepEqual(pend(), [`hv:${hv.id}`]);
  a.watch.push(ipo.symbol);
  rm.tick(noon);
  assert.deepEqual(pend(), [`hv:${hv.id}`, `prospekt:${ipo.id}`], 'Börsengang auf der Merkliste');
  rm.tick(noon);
  assert.equal(pend().length, 2, 'je Ereignis einmal');
  // Quartalszahlen morgen für einen Depotwert, Vorstandsmappe nach dem Firmenbericht
  const s = g.stocks.get(picks[1]);
  s.fund.nextEarningsDay = g.day + 1;
  rm.setPrefs(a, { mappe: { auto: true }, vorstand: { on: true, monthly: true } });
  const last = pf.monthly.at(-1);
  last.day = g.day;
  rm.tick(noon);
  assert.ok(pend().includes(`mappe:${s.symbol}`), pend().join(' '));
  assert.ok(pend().includes(`vorstand:${pf.symbol}`), pend().join(' '));
  const n = pend().length;
  rm.tick(noon);
  assert.equal(pend().length, n);
  if (!(await P.pdfReady())) { t.skip('pdfkit nicht installiert'); store.close?.(); return; }
  await rm.drain();
  const docs = cloud(env).filter((d) => d.type === 'DocumentType');
  const names = docs.map((d) => d.path.split('/').pop());
  for (const re of [S.OWN_RE.hv, S.OWN_RE.prospekt, S.OWN_RE.mappe, S.OWN_RE.vorstand]) assert.ok(names.some((x) => re.test(x)), `${re} in ${names.join(', ')}`);
  for (const d of docs) assert.ok(d.size > 5000 && d.size < 3 * 1024 * 1024, `${d.path}: ${d.size}`);
  assert.equal(rm.stats.versendet, 4);
  assert.ok(rm.stats.satzMaxMs > 0);
  assert.equal(rm.stats.jeArt.hv, 1);
  // ohne Daten (Versammlung vorbei): kein neuer Versuch, Termin erledigt
  const failed = rm.stats.aufgegeben;
  rm.enqueue(a.id, 'hv', { key: rm.refKey('XX'), ref: 'gibtsnicht' });
  await rm.drain();
  assert.equal(rm.stats.aufgegeben, failed + 1);
  assert.equal(rm.queue.length, 0);
  assert.ok(rendered.length >= 5);
  // Vorschau mit Bezug; Handbuch als PDF (Vorgabe) oder EPUB
  const pv = await rm.preview(a, 'mappe', 'move', picks[2]);
  assert.match(pv.name, new RegExp(`^Analystenmappe ${picks[2]} `));
  const hb = await rm.preview(a, 'handbuch', 'move');
  assert.equal(hb.ext, 'pdf');
  assert.equal(hb.pdf.subarray(0, 5).toString(), '%PDF-');
  const hbe = await rm.preview(a, 'handbuch', 'move', null, { format: 'epub' });
  assert.equal(hbe.ext, 'epub');
  assert.equal(hbe.pdf.subarray(0, 2).toString(), 'PK');
  J.stopPdfWorker();
  store.close?.();
});

test('Aufräumen je Art nach Datum: Mappen aller Aktien zusammen, fremde und andere Arten bleiben', async () => {
  const store = new Store(fs.mkdtempSync(path.join(TMP, 'g-')));
  const clock = { t: berlin(2026, 12, 16, 12, 0) };
  const g = new Game({ store, now: () => clock.t });
  const a = (await g.register({ name: 'Rita Remark', password: 'GeheimesPasswort99!' })).player;
  const sym = [...g.stocks.values()].find((s) => s.kind === 'stock').symbol;
  const env = envFor();
  const rm = new S.Remarkable(g, { store, env, fetch: fakeFetch(), playerGapMs: 0, render: stub, cfg: () => ({ timezone: 'Europe/Berlin' }) });
  await rm.pair(a, 'abcd2345');
  rm.setPrefs(a, { keep: 3 });
  const docs = [{ path: '/WiBoSim', type: 'CollectionType' }, { path: '/WiBoSim/Meine Notizen', type: 'DocumentType' }, { path: '/WiBoSim/Abendbericht 2026-12-01', type: 'DocumentType' }];
  for (const [i, s] of ['ZZZ', 'AAA', 'MMM', 'BBB'].entries()) docs.push({ path: `/WiBoSim/Analystenmappe ${s} 2026-12-0${i + 1}`, type: 'DocumentType' });
  fs.writeFileSync(`${env.RMAPI_FAKE_LOG}.cloud.json`, JSON.stringify({ docs }));
  rm.send(a, { kind: 'mappe', symbol: sym });
  await rm.drain();
  const paths = cloud(env).map((d) => d.path);
  const names = paths.map((x) => x.split('/').pop()).sort();
  assert.ok(paths.includes('/WiBoSim/Meine Notizen'), 'fremdes Dokument bleibt, wo es ist');
  assert.ok(paths.includes('/WiBoSim/Zeitung/Abendbericht 2026-12-01'), 'andere Art bleibt (in ihren Ordner verschoben)');
  assert.ok(paths.filter((x) => x.includes('Analystenmappe')).every((x) => x.startsWith('/WiBoSim/Mappen/')), 'Mappen im Ordner Mappen');
  assert.deepEqual(names.filter((n) => n.startsWith('Analystenmappe')).sort(S.byStamp), ['Analystenmappe MMM 2026-12-03', 'Analystenmappe BBB 2026-12-04', `Analystenmappe ${sym} 2026-12-16`]);
  store.close?.();
});
