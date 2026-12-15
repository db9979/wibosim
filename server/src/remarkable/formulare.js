// Formulare zum Ankreuzen für den Rückkanal vom reMarkable (Schritt 3): Ordermappe, Zeichnungsschein, Tipp-Bogen,
// Stimmzettel – dazu die Vorlage „WiBoSim Tagebuch“ mit Datumszeilen.
//
// Drei Teile, alle ohne Zufall und ohne pdfkit im Hauptthread:
// - formModel(): Inhalt aus dem Spielstand (Werte aus Depot und Merkliste, offene Börsengänge, Tippfragen, Versammlungen).
// - formLayout(): feste Lage jedes Kästchens in pt (Ursprung oben links, wie pdfkit) je Gerät. Diese Lage wird mit dem
//   Formular gespeichert und beim Zurücklesen mit den Strichen verglichen (rueck.js). Kästchen und Abstände sind bewusst
//   groß (Move: ≈ 16,5 pt ≈ 5,8 mm, Abstand ≥ 4,5 pt; große Geräte bis 24 pt), damit kleine Abweichungen der Abbildung
//   nicht schaden. In den Ecken jeder Seite Passermarken (Ring mit Kreuz) als Bezug fürs Auge und für Overlays.
// - FORM_DRAW: Satz als PDF (läuft im PDF-Worker, pdfjob.js) genau an den Koordinaten aus formLayout().
//
// Jedes Formular trägt eine eindeutige Kennung (z. B. „OM-7K3QX“) im Kopf, im Fuß jeder Seite und im Dateinamen.
import { randomBytes } from 'node:crypto';
import { DEVICES, pageSize, C, F, de, newDoc, pdfReady } from './pdf.js';
import { plain, clip, dateLong, dateKey, WD_LONG, MON, wdOf } from './kurier.js';
import { tzParts, isTradingDate, zonedTs } from '../calendar.js';

export const FORM_KINDS = Object.freeze({
  ordermappe: { prefix: 'OM', title: 'Ordermappe' },
  zeichnung: { prefix: 'ZS', title: 'Zeichnungsschein' },
  tippbogen: { prefix: 'TB', title: 'Tipp-Bogen' },
  stimmzettel: { prefix: 'SZ', title: 'Stimmzettel' },
  tagebuch: { prefix: 'TG', title: 'WiBoSim Tagebuch' },
});
export const FORM_IDS = Object.keys(FORM_KINDS);
/** Formulare mit Ankreuzfeldern (das Tagebuch ist frei) */
export const CHECK_KINDS = ['ordermappe', 'zeichnung', 'tippbogen', 'stimmzettel'];
export const VALID_TRADING_DAYS = 3;
export const MAX_ROWS = { ordermappe: 8, zeichnung: 4, tippbogen: 8, stimmzettel: 4 };
export const LIMIT_STEPS = [{ v: 'markt', l: 'Markt', pct: 0 }, { v: '1', l: '1 %', pct: 1 }, { v: '2', l: '2 %', pct: 2 }, { v: '5', l: '5 %', pct: 5 }];
export const VALID_OPTS = [{ v: 'heute', l: 'heute' }, { v: 'woche', l: '1 Woche' }];
export const CONF_OPTS = [{ v: '1', l: 'vorsichtig' }, { v: '2', l: 'normal' }, { v: '3', l: 'sicher' }];
export const VOTE_OPTS = [{ v: 'yes', l: 'Ja' }, { v: 'no', l: 'Nein' }, { v: 'abstain', l: 'Enthaltung' }];
export const DIARY_DAYS = 20;

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // ohne I, O, 0, 1 (verwechselbar)
/** neue Formular-Kennung, z. B. „OM-7K3QX“ */
export function newFormId(kind) {
  const b = randomBytes(5);
  return `${FORM_KINDS[kind]?.prefix ?? 'FX'}-${[...b].map((x) => ALPHA[x % 32]).join('')}`;
}
export const FORM_ID_RE = /^(OM|ZS|TB|SZ|TG)-[A-HJ-NP-Z2-9]{5}$/;

const tzOf = (g) => g.cfg?.timezone ?? 'Europe/Berlin';
const short = (ts, tz) => { const p = tzParts(ts, tz); return `${WD_LONG[wdOf(p)].slice(0, 2)} ${String(p.d).padStart(2, '0')}.${String(p.m).padStart(2, '0')}.${p.y}`; };
const r2 = (x) => Math.round(x * 100) / 100;

/** Ende des n-ten Handelstags ab ts (der Tag selbst zählt, wenn er ein Handelstag ist) – Zeitzone der Börse */
export function tradingDeadline(ts, tz = 'Europe/Berlin', n = VALID_TRADING_DAYS) {
  let t = ts, k = 0;
  for (let i = 0; i < 40; i++, t += 86_400_000) {
    const p = tzParts(t, tz);
    if (isTradingDate(p.y, p.m, p.d) && ++k >= n) return zonedTs(p.y, p.m, p.d, 23, 59, tz) + 59_000;
  }
  return ts + n * 86_400_000;
}

// ================================================================ Inhalt
/**
 * Inhalt eines Formulars aus dem Spielstand (reines JSON).
 * @returns {{kind: string, id: string, title: string, player: string, created: string, valid: string, expires: number, rows: any[]}}
 */
export function formModel(g, p, kind, { id = newFormId(kind), now = g.clock?.now?.() ?? Date.now() } = {}) {
  const tz = tzOf(g);
  const expires = tradingDeadline(now, tz);
  const base = { kind, id, title: FORM_KINDS[kind]?.title ?? kind, player: plain(p?.name ?? '').slice(0, 40), created: short(now, tz), createdKey: dateKey(now, tz), valid: short(expires, tz), expires, rows: [] };
  const err = (t) => Object.assign(new Error(t), { status: 404 });
  if (kind === 'ordermappe') {
    const seen = new Set();
    const add = (sym) => {
      const s = g.stocks?.get(sym);
      if (!s || s.delisted || seen.has(sym) || base.rows.length >= MAX_ROWS.ordermappe) return;
      seen.add(sym);
      base.rows.push({ key: `r${base.rows.length}`, type: 'order', symbol: s.symbol, name: clip(s.name ?? s.symbol, 34), ref: r2(s.last), held: Math.max(0, Math.floor(p.positions?.[sym]?.qty ?? 0)) });
    };
    for (const [sym, x] of Object.entries(p.positions ?? {}).sort((a, b) => (b[1]?.qty ?? 0) * (g.stocks?.get(b[0])?.last ?? 0) - (a[1]?.qty ?? 0) * (g.stocks?.get(a[0])?.last ?? 0))) if (x?.qty > 0) add(sym);
    for (const sym of p.watch ?? []) add(sym);
    if (!base.rows.length) throw err('Für die Ordermappe fehlen Werte – lege Aktien auf die Merkliste oder ins Depot.');
  } else if (kind === 'zeichnung') {
    for (const x of g.ipo?.pending ?? []) {
      if (!x?.id || x.status !== 'signup' || base.rows.length >= MAX_ROWS.zeichnung) continue;
      base.rows.push({ key: `r${base.rows.length}`, type: 'ipo', ipoId: x.id, symbol: x.symbol, name: clip(x.name ?? x.symbol, 34), lo: r2(x.lo), hi: r2(x.hi), offered: x.offered, mine: x.orders?.[p.id] ?? 0, closeDay: x.closeDay, daysLeft: Math.max(0, (x.closeDay ?? g.day) - g.day) });
    }
    if (!base.rows.length) throw err('Gerade läuft kein Börsengang in der Zeichnungsfrist.');
  } else if (kind === 'tippbogen') {
    const open = (g.predict?.qs ?? []).filter((q) => q.status === 'open' && (g.clock?.now?.() ?? now) < q.lockAt);
    for (const q of open) {
      if (base.rows.length >= MAX_ROWS.tippbogen) break;
      let text = q.text;
      try { text = g.predict.publicQ(q, p)?.text ?? q.text; } catch { /* Rohtext */ }
      base.rows.push({ key: `r${base.rows.length}`, type: 'tip', qid: q.id, text: clip(text, 170), options: q.options.slice(0, 12).map(([k, l]) => ({ v: String(k), l: clip(l, 24) })), mine: q.answers?.[p.id] ?? null });
    }
    if (!base.rows.length) throw err('Gerade sind keine Tippfragen offen.');
  } else if (kind === 'stimmzettel') {
    for (const m of g.agm?.open ?? []) {
      if (!m?.id || base.rows.length >= MAX_ROWS.stimmzettel) continue;
      if ((m.endsAt ?? Infinity) <= now) continue;
      if (!(p.positions?.[m.symbol]?.qty > 0)) continue;
      base.rows.push({ key: `r${base.rows.length}`, type: 'agm', agmId: m.id, symbol: m.symbol, name: clip(m.name ?? m.symbol, 34), qty: Math.floor(p.positions[m.symbol].qty), items: (m.items ?? []).slice(0, 12).map((it, i) => ({ key: String(it.key), n: i + 1, title: clip(it.title ?? `Punkt ${i + 1}`, 110) })) });
    }
    if (!base.rows.length) throw err('Gerade ist keine Hauptversammlung einer Aktie in deinem Depot offen.');
  } else if (kind === 'tagebuch') {
    // Seiten mit Datumszeilen: die nächsten DIARY_DAYS Handelstage ab heute, dazu zwei freie Seiten
    let t = now;
    for (let i = 0; i < 60 && base.rows.length < DIARY_DAYS; i++, t += 86_400_000) {
      const q = tzParts(t, tz);
      if (!isTradingDate(q.y, q.m, q.d)) continue;
      base.rows.push({ key: `p${base.rows.length}`, type: 'day', date: `${q.y}-${String(q.m).padStart(2, '0')}-${String(q.d).padStart(2, '0')}`, label: `${WD_LONG[wdOf(q)]}, ${q.d}. ${MON[q.m - 1]} ${q.y}` });
    }
    base.rows.push({ key: `p${base.rows.length}`, type: 'free', date: null, label: 'Freie Seite' }, { key: `p${base.rows.length + 1}`, type: 'free', date: null, label: 'Freie Seite' });
    base.expires = tradingDeadline(now, tz, DIARY_DAYS + 5);
    base.valid = short(base.expires, tz);
    base.title = 'WiBoSim Tagebuch';
    base.long = dateLong(now, tz);
  } else throw Object.assign(new Error('Unbekanntes Formular'), { status: 400 });
  return base;
}

/** Name auf dem Gerät (ohne Endung) */
export function formDocName(m) {
  if (m.kind === 'tagebuch') return `WiBoSim Tagebuch ${m.createdKey}`;
  return `${FORM_KINDS[m.kind].title} ${m.createdKey} ${m.id}`;
}

// ================================================================ Lage der Felder
/** Maße je Gerät (pt) */
export function geometry(dev) {
  const d = DEVICES[dev] ?? DEVICES.move;
  const [W, H] = pageSize(dev);
  const s = d.s;
  const M = 14 * s, labelW = 26 * s, gap = 4 * s;
  const usable = W - 2 * M;
  const b = Math.max(14, Math.min(24 * s, (usable - labelW - 9 * gap) / 10));
  return { dev: DEVICES[dev] ? dev : 'move', W, H, s, M, usable, labelW, gap, b, cellW: (usable - labelW) / 4, head1: 62 * s, head2: 36 * s, foot: 18 * s };
}
const R1 = (x) => Math.round(x * 10) / 10;

/**
 * Lage aller Kästchen und Blöcke. groups: [{key, row, label, opts: [{v, l, p, x, y, w, h}]}], blocks: [{row, p, x, y, w, h, title}].
 * Rein rechnerisch (keine Schriftmessung): Texte werden beim Satz in feste Flächen eingepasst.
 */
export function formLayout(m, dev) {
  const G = geometry(dev);
  const { M, usable, labelW, b, gap, cellW, s, H } = G;
  const groups = [], blocks = [];
  let page = 0, y = M + G.head1;
  const bottom = H - M - G.foot;
  const fit = (h) => { if (y + h > bottom && y > M + G.head2 + 1) { page++; y = M + G.head2; } };
  const box = (x, yy) => ({ p: page, x: R1(x), y: R1(yy), w: R1(b), h: R1(b) });
  const optRow = (key, row, label, opts, yy, { cols = 4, x0 = M + labelW, cw = cellW } = {}) => {
    const g = { key, row, label, opts: [] };
    opts.forEach((o, i) => { const c = i % cols, r = Math.floor(i / cols); g.opts.push({ v: o.v, l: o.l, ...box(x0 + c * cw, yy + r * (b + 6 * s)) }); });
    groups.push(g);
    return Math.ceil(opts.length / cols) * (b + 6 * s);
  };
  const digits = (row, yy) => {
    // Kopfzeile mit 0 … 9, darunter Tausender, Hunderter, Zehner, Einer
    const y0 = yy + 9 * s;
    ['q3', 'q2', 'q1', 'q0'].forEach((q, r) => {
      const g = { key: `${row}.${q}`, row, label: ['Tausender', 'Hunderter', 'Zehner', 'Einer'][r], place: 10 ** (3 - r), opts: [] };
      for (let d = 0; d <= 9; d++) g.opts.push({ v: String(d), l: String(d), ...box(M + labelW + d * (b + gap), y0 + r * (b + gap)) });
      groups.push(g);
    });
    return 9 * s + 4 * (b + gap);
  };
  for (const row of m.rows ?? []) {
    if (row.type === 'order') {
      const hT = Math.max(24 * s, b + 6 * s);
      const h = hT + 2 * s + 9 * s + 4 * (b + gap) + 3 * s + 2 * (b + 7 * s) + 6 * s;
      fit(h);
      const y0 = y;
      blocks.push({ row: row.key, p: page, x: M, y: R1(y0), w: R1(usable), h: R1(h), title: `${row.symbol} · ${row.name}` });
      optRow(`${row.key}.side`, row.key, 'Auftrag', [{ v: 'buy', l: 'Kauf' }, { v: 'sell', l: 'Verkauf' }], y0 + (hT - b) / 2 - 1 * s, { cols: 2, x0: M + usable - 2 * cellW + 4 * s });
      let yy = y0 + hT + 2 * s;
      yy += digits(row.key, yy) + 3 * s;
      yy += optRow(`${row.key}.lim`, row.key, 'Limit', LIMIT_STEPS, yy + 1 * s) + 1 * s;
      optRow(`${row.key}.val`, row.key, 'Gültig', VALID_OPTS, yy + 1 * s);
      y = y0 + h;
    } else if (row.type === 'ipo') {
      const hT = 26 * s;
      const h = hT + 2 * s + 9 * s + 4 * (b + gap) + 3 * s + (b + 7 * s) + 6 * s;
      fit(h);
      const y0 = y;
      blocks.push({ row: row.key, p: page, x: M, y: R1(y0), w: R1(usable), h: R1(h), title: `${row.symbol} · ${row.name}` });
      let yy = y0 + hT + 2 * s;
      yy += digits(row.key, yy) + 3 * s;
      optRow(`${row.key}.del`, row.key, 'Streichen', [{ v: 'del', l: 'Zeichnung streichen (0 Stück)' }], yy + 1 * s, { cols: 1, cw: usable - labelW });
      y = y0 + h;
    } else if (row.type === 'tip') {
      const long = row.options.length > 4 || row.options.some((o) => o.l.length > 9);
      const cols = long ? 2 : 4;
      const hQ = 30 * s;
      const rowsN = Math.ceil(row.options.length / cols);
      const h = hQ + rowsN * (b + 6 * s) + (b + 6 * s) + 8 * s;
      fit(h);
      const y0 = y;
      blocks.push({ row: row.key, p: page, x: M, y: R1(y0), w: R1(usable), h: R1(h), title: row.text });
      let yy = y0 + hQ;
      yy += optRow(`${row.key}.opt`, row.key, 'Tipp', row.options, yy, { cols, cw: (usable - labelW) / cols });
      optRow(`${row.key}.conf`, row.key, 'Sicher', CONF_OPTS, yy, { cols: 3, cw: (usable - labelW) / 3 });
      y = y0 + h;
    } else if (row.type === 'agm') {
      const hT = 24 * s;
      fit(hT + 46 * s);
      blocks.push({ row: row.key, p: page, x: M, y: R1(y), w: R1(usable), h: R1(hT), title: `${row.symbol} · ${row.name}`, head: true });
      y += hT;
      for (const it of row.items) {
        const h = 20 * s + (b + 6 * s) + 4 * s;
        fit(h);
        blocks.push({ row: row.key, item: it.key, p: page, x: M, y: R1(y), w: R1(usable), h: R1(h), title: `${it.n}. ${it.title}` });
        optRow(`${row.key}.${it.key}`, row.key, `TOP ${it.n}`, VOTE_OPTS, y + 20 * s, { cols: 3, cw: (usable - labelW) / 3 });
        y += h;
      }
      y += 6 * s;
    }
  }
  return { W: R1(G.W), H: R1(G.H), dev: G.dev, b: R1(b), pages: page + 1, groups, blocks };
}

/** Lage der Hilfslinien einer Tagebuchseite (Satz und Darstellung im Spiel) */
export function diaryGuides(dev) {
  const G = geometry(dev);
  const top = G.M + 46 * G.s, step = 22 * G.s;
  const lines = [];
  for (let y = top; y <= G.H - G.M - G.foot; y += step) lines.push(R1(y));
  return { W: R1(G.W), H: R1(G.H), M: R1(G.M), lines, headY: R1(G.M + 6 * G.s), size: R1(13 * G.s) };
}

// ================================================================ Satz (PDF-Worker)
/** Passermarke: Ring mit Kreuz */
function mark(doc, x, y, r) {
  doc.save().lineWidth(0.7).strokeColor(C.ink).circle(x, y, r).stroke()
    .moveTo(x - r * 1.5, y).lineTo(x + r * 1.5, y).moveTo(x, y - r * 1.5).lineTo(x, y + r * 1.5).stroke().restore();
}
function marks(doc, W, H, s) {
  const r = 3.6 * s, i = 7.5 * s;
  for (const [x, y] of [[i, i], [W - i, i], [i, H - i], [W - i, H - i]]) mark(doc, x, y, r);
}
/** Text in eine Breite einpassen (… am Ende) */
function fitW(doc, t, f, size, w) {
  doc.font(f).fontSize(size);
  let s = String(t ?? '');
  if (doc.widthOfString(s) <= w) return s;
  while (s.length > 1 && doc.widthOfString(`${s} …`) > w) s = s.slice(0, -1).trimEnd();
  return `${s} …`;
}
/** Zeilenumbruch in feste Zeilenzahl */
function wrapN(doc, t, f, size, w, n) {
  doc.font(f).fontSize(size);
  const words = String(t ?? '').split(/\s+/).filter(Boolean);
  const out = [];
  let cur = '';
  for (const wd of words) {
    const next = cur ? `${cur} ${wd}` : wd;
    if (doc.widthOfString(next) <= w || !cur) cur = next;
    else { out.push(cur); cur = wd; }
  }
  if (cur) out.push(cur);
  if (out.length > n) { const rest = out.slice(n - 1).join(' '); out.length = n - 1; out.push(fitW(doc, rest, f, size, w)); }
  return out;
}
const txt = (doc, t, x, y, f, size, color = C.ink, o = {}) => { doc.font(f).fontSize(size).fillColor(color).text(String(t), x, y, { lineBreak: false, ...o }); };

function header(doc, m, G, pageIdx, pages) {
  const { M, usable, s } = G;
  const right = `Formular ${m.id}`;
  txt(doc, `WIBOSIM · ${m.title.toUpperCase()}`, M, M, F.b, 6 * s, C.accent, { characterSpacing: 0.5 });
  txt(doc, right, M + usable - (doc.font(F.b).fontSize(8.5 * s).widthOfString(right)), M - 1 * s, F.b, 8.5 * s, C.ink);
  if (pageIdx === 0) {
    txt(doc, m.title, M, M + 9 * s, F.d, 15 * s);
    txt(doc, fitW(doc, `${m.player} · erstellt ${m.created} · gültig bis ${m.valid}${m.kind === 'tagebuch' ? '' : ` (${VALID_TRADING_DAYS} Handelstage)`}`, F.r, 6.4 * s, usable), M, M + 28 * s, F.r, 6.4 * s, C.grey);
    const hint = m.kind === 'ordermappe'
      ? 'Limit: Kauf unter, Verkauf über dem Kurs. Leer = Markt, heute.'
      : '';
    const lines = wrapN(doc, `Deutlich ankreuzen, verschrieben: Kästchen ausmalen. ${hint} Gilt erst nach Bestätigung im Spiel.`, F.r, 6 * s, usable, 2);
    lines.forEach((l, i) => txt(doc, l, M, M + 38 * s + i * 7.6 * s, F.r, 6 * s, C.ink));
    doc.save().moveTo(M, M + G.head1 - 5 * s).lineTo(M + usable, M + G.head1 - 5 * s).lineWidth(0.8).strokeColor(C.ink).stroke().restore();
  } else {
    txt(doc, `${m.title} · Fortsetzung`, M, M + 10 * s, F.sb, 9 * s);
    doc.save().moveTo(M, M + G.head2 - 6 * s).lineTo(M + usable, M + G.head2 - 6 * s).lineWidth(0.6).strokeColor(C.ink).stroke().restore();
  }
  const foot = `Formular ${m.id} · Seite ${pageIdx + 1} von ${pages} · WiBoSim · fiktive Spielwelt Wiborien`;
  txt(doc, fitW(doc, foot, F.r, 5.6 * s, usable), M, G.H - M - 8 * s, F.r, 5.6 * s, C.grey);
}

function drawBoxes(doc, lay, pg, G) {
  const fs = Math.min(7.4, 6.6 * G.s + 0.4);
  for (const g of lay.groups) {
    for (const o of g.opts) {
      if (o.p !== pg) continue;
      doc.save().rect(o.x, o.y, o.w, o.h).lineWidth(0.9).strokeColor(C.ink).stroke().restore();
      if (/^q\d$/.test(g.key.split('.').pop())) continue;   // Ziffern: Beschriftung steht über der Spalte
      const avail = (g.opts.length === 1 ? G.usable - G.labelW : g.opts.length > 1 && g.opts[1].p === o.p && g.opts[1].y === o.y ? Math.abs(g.opts[1].x - g.opts[0].x) : G.cellW) - o.w - 4 * G.s;
      txt(doc, fitW(doc, o.l, F.sb, fs, Math.max(12, avail)), o.x + o.w + 2.6 * G.s, o.y + (o.h - fs) / 2, F.sb, fs, C.ink);
    }
    const first = g.opts[0];
    if (first?.p === pg && g.label && !/\.(q\d|side|del)$/.test(g.key)) txt(doc, fitW(doc, g.label, F.b, 6 * G.s, G.labelW - 2), G.M, first.y + (first.h - 6 * G.s) / 2, F.b, 6 * G.s, C.grey);
  }
}

/** Ordermappe, Zeichnungsschein, Tipp-Bogen, Stimmzettel als PDF */
export async function formPdf(m, { dev = 'move' } = {}) {
  if (!(await pdfReady())) throw new Error('PDF-Erzeugung nicht verfügbar (Paket pdfkit fehlt)');
  const G = geometry(dev);
  const lay = m.layout ?? formLayout(m, dev);
  const { doc, done } = newDoc({ Title: `${m.title} ${m.id}`, Author: 'WiBoSim', Subject: `${m.title} zum Ankreuzen (Formular ${m.id})`, Keywords: `WiBoSim, Formular, ${m.id}` });
  const s = G.s;
  const byRow = new Map((m.rows ?? []).map((r) => [r.key, r]));
  for (let pg = 0; pg < lay.pages; pg++) {
    doc.addPage({ size: [G.W, G.H], margin: 0 });
    marks(doc, G.W, G.H, s);
    header(doc, m, G, pg, lay.pages);
    for (const bl of lay.blocks) {
      if (bl.p !== pg) continue;
      const row = byRow.get(bl.row);
      if (!row) continue;
      const x = bl.x, y = bl.y, w = bl.w;
      if (row.type === 'order') {
        txt(doc, fitW(doc, `${row.symbol}  ${row.name}`, F.b, 8.6 * s, w - 2 * G.cellW), x, y + 1.5 * s, F.b, 8.6 * s);
        const info = `Kurs ${de(row.ref, 2)} €${row.held ? ` · Depot ${de(row.held)} St.` : ' · Merkliste'}`;
        txt(doc, fitW(doc, info, F.r, 6.2 * s, w - 2 * G.cellW), x, y + 13 * s, F.r, 6.2 * s, C.grey);
      } else if (row.type === 'ipo') {
        txt(doc, fitW(doc, `${row.symbol}  ${row.name}`, F.b, 8.6 * s, w), x, y + 1.5 * s, F.b, 8.6 * s);
        txt(doc, fitW(doc, `Spanne ${de(row.lo, 2)}–${de(row.hi, 2)} € · noch ${row.daysLeft} Tag${row.daysLeft === 1 ? '' : 'e'}${row.mine ? ` · bisher ${de(row.mine)} St.` : ''} · reserviert: Höchstpreis`, F.r, 6.2 * s, w), x, y + 13 * s, F.r, 6.2 * s, C.grey);
      } else if (row.type === 'tip') {
        wrapN(doc, row.text, F.sb, 7 * s, w, 3).forEach((l, i) => txt(doc, l, x, y + 1 * s + i * 8.6 * s, F.sb, 7 * s));
      } else if (row.type === 'agm') {
        if (bl.head) {
          txt(doc, fitW(doc, `Hauptversammlung ${row.symbol}  ${row.name}`, F.b, 8.6 * s, w), x, y + 2 * s, F.b, 8.6 * s);
          txt(doc, fitW(doc, `Du stimmst mit ${de(row.qty)} Aktien ab · Ja / Nein / Enthaltung je Punkt`, F.r, 6.2 * s, w), x, y + 13.5 * s, F.r, 6.2 * s, C.grey);
        } else {
          wrapN(doc, bl.title, F.sb, 6.8 * s, w, 2).forEach((l, i) => txt(doc, l, x, y + 1 * s + i * 8.2 * s, F.sb, 6.8 * s));
        }
      }
      // Ziffernköpfe 0 … 9
      const q3 = lay.groups.find((g) => g.key === `${row.key}.q3`);
      if (q3 && q3.opts[0].p === pg && !bl.item) for (const o of q3.opts) { const t = o.l; doc.font(F.b).fontSize(6.4 * s); txt(doc, t, o.x + (o.w - doc.widthOfString(t)) / 2, o.y - 8.4 * s, F.b, 6.4 * s, C.grey); }
      // Trennlinie unter dem Block
      if (!bl.head) doc.save().moveTo(x, y + bl.h - 2.5 * s).lineTo(x + w, y + bl.h - 2.5 * s).lineWidth(0.4).strokeColor(C.rule).stroke().restore();
    }
    drawBoxes(doc, lay, pg, G);
    // Zifferzeilen beschriften (T H Z E)
    for (const g of lay.groups) {
      const q = /\.q(\d)$/.exec(g.key);
      if (!q || g.opts[0].p !== pg) continue;
      const lab = ['Einer', 'Zehner', 'Hund.', 'Taus.'][Number(q[1])];
      if (q[1] !== '3') txt(doc, lab, G.M, g.opts[0].y + (g.opts[0].h - 5.6 * s) / 2, F.r, 5.6 * s, C.grey);
      else { txt(doc, 'Stück', G.M, g.opts[0].y - 8.4 * s, F.b, 6 * s, C.grey); txt(doc, lab, G.M, g.opts[0].y + (g.opts[0].h - 5.6 * s) / 2, F.r, 5.6 * s, C.grey); }
    }
  }
  doc.end();
  return { pdf: await done, pages: lay.pages };
}

/** Tagebuch-Vorlage: je Seite ein Datum (Handelstag) mit Linien, am Ende freie Seiten */
export async function tagebuchPdf(m, { dev = 'move' } = {}) {
  if (!(await pdfReady())) throw new Error('PDF-Erzeugung nicht verfügbar (Paket pdfkit fehlt)');
  const G = geometry(dev), gd = diaryGuides(dev), s = G.s;
  const { doc, done } = newDoc({ Title: `WiBoSim Tagebuch ab ${m.created}`, Author: 'WiBoSim', Subject: 'Handelstagebuch zum Schreiben', Keywords: 'WiBoSim, Tagebuch' });
  m.rows.forEach((row, i) => {
    doc.addPage({ size: [G.W, G.H], margin: 0 });
    marks(doc, G.W, G.H, s);
    txt(doc, 'WIBOSIM · TAGEBUCH', G.M, G.M, F.b, 6 * s, C.accent, { characterSpacing: 0.5 });
    txt(doc, fitW(doc, row.label, F.d, gd.size, G.usable), G.M, gd.headY + 4 * s, F.d, gd.size);
    txt(doc, row.date ? 'Was habe ich gehandelt – und warum? Was lerne ich daraus?' : 'Notizen, Ideen, Merkposten', G.M, gd.headY + 22 * s, F.r, 6.2 * s, C.grey);
    for (const y of gd.lines) doc.save().moveTo(G.M, y).lineTo(G.W - G.M, y).lineWidth(0.4).strokeColor('#b4b4b4').stroke().restore();
    txt(doc, `Seite ${i + 1} von ${m.rows.length} · ${row.date ?? 'frei'} · WiBoSim`, G.M, G.H - G.M - 8 * s, F.r, 5.6 * s, C.grey);
  });
  doc.end();
  return { pdf: await done, pages: m.rows.length };
}

export const FORM_DRAW = { ordermappe: formPdf, zeichnung: formPdf, tippbogen: formPdf, stimmzettel: formPdf, tagebuch: tagebuchPdf };
