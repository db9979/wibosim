// Formulare zum Ankreuzen für den Rückkanal vom reMarkable (Schritt 3): Ordermappe, Zeichnungsschein, Tipp-Bogen,
// Stimmzettel – dazu die Vorlage „WiBoSim Tagebuch“ mit Datumszeilen.
//
// Drei Teile, alle ohne Zufall und ohne pdfkit im Hauptthread:
// - formModel(): Inhalt aus dem Spielstand (Werte aus Depot und Merkliste, offene Börsengänge, Tippfragen, Versammlungen).
// - formLayout(): feste Lage jedes Kästchens in pt (Ursprung oben links, wie pdfkit) je Gerät. Diese Lage wird mit dem
//   Formular gespeichert und beim Zurücklesen mit den Strichen verglichen (rueck.js). Ein Raster für alle Formulare
//   (geometry): gleich große Kästchen auf denselben Spalten (Move 12 pt ≈ 4,2 mm, große Geräte 18,4 pt ≈ 6,5 mm).
//   Stückzahlen nur über feste Mengen (QTY_STEPS, dazu „alle“ bei Depotbestand). Gespeicherte Formulare älterer Fassung
//   (Stückzahl als Ziffernzeilen) behalten ihre Lage und werden weiter ausgewertet. In den Ecken jeder Seite
//   Passermarken (Ring mit Kreuz) als Bezug fürs Auge und für Overlays.
// - FORM_DRAW: Satz als PDF (läuft im PDF-Worker, pdfjob.js) genau an den Koordinaten aus formLayout().
//
// Jedes Formular trägt eine eindeutige Kennung (z. B. „OM-7K3QX“) im Kopf, im Fuß jeder Seite und im Dateinamen.
import { randomBytes } from 'node:crypto';
import { DEVICES, pageSize, C, F, de, newDoc, pdfReady } from './pdf.js';
import { plain, clip, dateLong, dateKey, WD_LONG, MON, wdOf } from './kurier.js';
import { tzParts, isTradingDate, zonedTs } from '../calendar.js';
import { beschlussModel } from './beschluss.js';

export const FORM_KINDS = Object.freeze({
  ordermappe: { prefix: 'OM', title: 'Ordermappe' },
  zeichnung: { prefix: 'ZS', title: 'Zeichnungsschein' },
  tippbogen: { prefix: 'TB', title: 'Tipp-Bogen' },
  stimmzettel: { prefix: 'SZ', title: 'Stimmzettel' },
  tagebuch: { prefix: 'TG', title: 'WiBoSim Tagebuch' },
  beschluss: { prefix: 'BB', title: 'Beschlussbogen' },
  // Ankreuzseite am Ende der Analystenmappe (Merkliste, Kursalarm, Ordermappe) – gesendet als Unterlage „mappe“
  analyse: { prefix: 'AM', title: 'Analystenmappe' },
});
export const FORM_IDS = Object.keys(FORM_KINDS);
/** Formulare mit Ankreuzfeldern (das Tagebuch ist frei) */
export const CHECK_KINDS = ['ordermappe', 'zeichnung', 'tippbogen', 'stimmzettel', 'beschluss'];
export const VALID_TRADING_DAYS = 3;
export const MAX_ROWS = { ordermappe: 10, zeichnung: 4, tippbogen: 8, stimmzettel: 4, beschluss: 14 };
/** feste Mengen zum Ankreuzen (Ordermappe, Zeichnungsschein) */
export const QTY_STEPS = Object.freeze([1, 5, 10, 25, 50, 100, 250, 500, 1000]);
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
export const FORM_ID_RE = /^(OM|ZS|TB|SZ|TG|BB|AM)-[A-HJ-NP-Z2-9]{5}$/;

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

/** Tipp-Bogen: nur Fragen, deren Tippschluss mindestens so weit nach dem Erstellen liegt (sonst lohnt kein Kreuz mehr) */
export const TIP_LEAD_MS = 20 * 60_000;
const hm = (p) => `${String(p.hh).padStart(2, '0')}:${String(p.mm).padStart(2, '0')}`;
const dayNo = (p) => Date.UTC(p.y, p.m - 1, p.d) / 86_400_000;
/**
 * Frist als Text, bezogen auf den Tag von ref (Erstellen des Formulars): „heute 17:30“, „morgen (Do) 08:00“,
 * „Mo 21.12. 08:00“; long (Kopf des Formulars, das Jahr steht bei „erstellt“): „heute 17:30 Uhr“, sonst „Do 17.12. 08:00 Uhr“.
 */
export function untilText(ts, ref, tz = 'Europe/Berlin', { long = false } = {}) {
  const a = tzParts(ts, tz), r = tzParts(ref, tz);
  const diff = dayNo(a) - dayNo(r), wd = WD_LONG[wdOf(a)].slice(0, 2), u = long ? ' Uhr' : '';
  const dm = `${String(a.d).padStart(2, '0')}.${String(a.m).padStart(2, '0')}.`;
  if (diff === 0) return `heute ${hm(a)}${u}`;
  if (diff === 1 && !long) return `morgen (${wd}) ${hm(a)}`;
  return `${wd} ${dm} ${hm(a)}${u}`;
}

// ================================================================ Inhalt
/**
 * Inhalt eines Formulars aus dem Spielstand (reines JSON).
 * @returns {{kind: string, id: string, title: string, player: string, created: string, valid: string, expires: number, rows: any[]}}
 */
export function formModel(g, p, kind, { id = newFormId(kind), now = g.clock?.now?.() ?? Date.now(), include = [], skipQids = null } = {}) {
  const tz = tzOf(g);
  const expires = tradingDeadline(now, tz);
  const base = { kind, id, title: FORM_KINDS[kind]?.title ?? kind, player: plain(p?.name ?? '').slice(0, 40), created: short(now, tz), createdKey: dateKey(now, tz), valid: short(expires, tz), expires, rows: [] };
  // Frist im Kopf: wann das Formular wirklich verfällt (unten ggf. angepasst)
  const setExpiry = (ts) => { base.expires = ts; base.valid = short(ts, tz); base.validText = untilText(ts, now, tz, { long: true }); };
  setExpiry(expires);
  const err = (t) => Object.assign(new Error(t), { status: 404 });
  if (kind === 'ordermappe') {
    const seen = new Set();
    const add = (sym, pick = false) => {
      const s = g.stocks?.get(sym);
      if (!s || s.delisted || seen.has(sym) || base.rows.length >= MAX_ROWS.ordermappe) return;
      seen.add(sym);
      base.rows.push({ key: `r${base.rows.length}`, type: 'order', symbol: s.symbol, name: clip(s.name ?? s.symbol, 34), ref: r2(s.last), held: Math.max(0, Math.floor(p.positions?.[sym]?.qty ?? 0)), ...(pick ? { pick: true } : {}) });
    };
    // aus der Analystenmappe vorgemerkt („morgen in die Ordermappe“): zuerst, damit sie sicher dabei sind
    for (const sym of include ?? []) add(sym, true);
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
    // Nur Fragen, die noch mindestens TIP_LEAD_MS offen sind; je Frage steht ihr Tippschluss (lockAt) auf dem Bogen.
    // skipQids: Fragen, die schon auf einem offenen Tipp-Bogen stehen (Formulare des Tages, kein doppelter Versand).
    // Der Bogen gilt bis zum spätesten Tippschluss seiner Fragen (nicht 3 Handelstage).
    const skip = new Set(skipQids ?? []);
    const all = (g.predict?.qs ?? []).filter((q) => q.status === 'open' && Number.isFinite(q.lockAt) && now < q.lockAt);
    const open = all.filter((q) => q.lockAt >= now + TIP_LEAD_MS && !skip.has(q.id)).sort((a, b) => a.lockAt - b.lockAt);
    for (const q of open) {
      if (base.rows.length >= MAX_ROWS.tippbogen) break;
      let text = q.text;
      try { text = g.predict.publicQ(q, p)?.text ?? q.text; } catch { /* Rohtext */ }
      base.rows.push({ key: `r${base.rows.length}`, type: 'tip', qid: q.id, text: clip(text, 170), options: q.options.slice(0, 12).map(([k, l]) => ({ v: String(k), l: clip(l, 24) })), mine: q.answers?.[p.id] ?? null, lockAt: q.lockAt, until: untilText(q.lockAt, now, tz) });
    }
    if (!base.rows.length) {
      if (all.some((q) => !skip.has(q.id))) throw err('Die offenen Tippfragen schließen in weniger als 20 Minuten – dafür lohnt kein Bogen mehr.');
      throw err(all.length ? 'Alle offenen Tippfragen stehen schon auf einem Tipp-Bogen.' : 'Gerade sind keine Tippfragen offen.');
    }
    setExpiry(Math.max(...base.rows.map((r) => r.lockAt)));
  } else if (kind === 'stimmzettel') {
    for (const m of g.agm?.open ?? []) {
      if (!m?.id || base.rows.length >= MAX_ROWS.stimmzettel) continue;
      if ((m.endsAt ?? Infinity) <= now) continue;
      if (!(p.positions?.[m.symbol]?.qty > 0)) continue;
      base.rows.push({ key: `r${base.rows.length}`, type: 'agm', agmId: m.id, symbol: m.symbol, name: clip(m.name ?? m.symbol, 34), qty: Math.floor(p.positions[m.symbol].qty), items: (m.items ?? []).slice(0, 12).map((it, i) => ({ key: String(it.key), n: i + 1, title: clip(it.title ?? `Punkt ${i + 1}`, 110) })), ...(Number.isFinite(m.endsAt) ? { endsAt: m.endsAt } : {}) });
    }
    if (!base.rows.length) throw err('Gerade ist keine Hauptversammlung einer Aktie in deinem Depot offen.');
    // Stimmzettel: höchstens bis zum Ende der letzten Abstimmung darauf
    const ends = base.rows.map((r) => r.endsAt).filter(Number.isFinite);
    if (ends.length === base.rows.length && Math.max(...ends) < base.expires) setExpiry(Math.max(...ends));
  } else if (kind === 'tagebuch') {
    // Seiten mit Datumszeilen: die nächsten DIARY_DAYS Handelstage ab heute, dazu zwei freie Seiten
    let t = now;
    for (let i = 0; i < 60 && base.rows.length < DIARY_DAYS; i++, t += 86_400_000) {
      const q = tzParts(t, tz);
      if (!isTradingDate(q.y, q.m, q.d)) continue;
      base.rows.push({ key: `p${base.rows.length}`, type: 'day', date: `${q.y}-${String(q.m).padStart(2, '0')}-${String(q.d).padStart(2, '0')}`, label: `${WD_LONG[wdOf(q)]}, ${q.d}. ${MON[q.m - 1]} ${q.y}` });
    }
    base.rows.push({ key: `p${base.rows.length}`, type: 'free', date: null, label: 'Freie Seite' }, { key: `p${base.rows.length + 1}`, type: 'free', date: null, label: 'Freie Seite' });
    setExpiry(tradingDeadline(now, tz, DIARY_DAYS + 5));
    base.title = 'WiBoSim Tagebuch';
    base.long = dateLong(now, tz);
  } else if (kind === 'beschluss') {
    // Beschlussbogen der eigenen Firma (beschluss.js): nur Hebel, die der Spieler gerade ändern darf; vertraulich
    const b = beschlussModel(g, p);
    Object.assign(base, b.head);
    base.rows = b.rows.slice(0, MAX_ROWS.beschluss);
  } else throw Object.assign(new Error('Unbekanntes Formular'), { status: 400 });
  return base;
}

/** Name auf dem Gerät (ohne Endung) */
export function formDocName(m) {
  if (m.kind === 'tagebuch') return `WiBoSim Tagebuch ${m.createdKey}`;
  return `${FORM_KINDS[m.kind].title} ${m.createdKey} ${m.id}`;
}

// ================================================================ Lage der Felder
/**
 * Maße je Gerät (pt). Ein Raster für alle Formulare: links eine Spalte für Zeilenbeschriftungen („Stück“, „Limit“), rechts
 * n gleich breite Spalten (Move 6, Paper Pro 10; reMarkable 2 6, weil dort zehn Spalten die Beschriftungen nicht fassen).
 * Jedes Kästchen steht am Anfang einer Spalte, die Beschriftung rechts daneben. Die letzte Spalte ist breiter (Platz für
 * „Verkauf“, „1 Woche“, „streichen“ bis zum rechten Rand). Alle Kästchen gleich groß, gleiche Strichstärke:
 * Move 12 pt ≈ 4,2 mm (seit 0.209, vorher 13 pt; zugleich Untergrenze für die Erkennung), Paper Pro und reMarkable 2
 * 18,4 pt ≈ 6,5 mm.
 */
export function geometry(dev) {
  const id = DEVICES[dev] ? dev : 'move';
  const d = DEVICES[id];
  const [W, H] = pageSize(id);
  const s = d.s;
  const M = 14 * s, usable = W - 2 * M;
  const big = id !== 'move';
  const b = big ? 18.4 : 12;
  const fs = big ? 7 : 6.2;                       // Beschriftung der Kästchen (InterSemi)
  const tg = big ? 2.6 : 1.9;                     // Abstand Kästchen → Beschriftung
  const labelW = big ? 26 : 19;                   // Zeilenbeschriftung („Stück“, „Limit“)
  const lastW = b + tg + (big ? 28.5 : 24.5);     // letzte Spalte: Kästchen und längste Beschriftung („1 Woche“)
  const need = fs * 2.84 + 1;                     // breiteste Beschriftung einer normalen Spalte („Markt“) und Luft
  let n = 10, cw = (usable - labelW - lastW) / (n - 1);
  if (cw - b - tg < need) { n = 6; cw = (usable - labelW - lastW) / (n - 1); }
  const rowGap = big ? 5.5 * s : 4;
  return {
    dev: id, W, H, s, M, usable, labelW, b, fs, tg, n, cw, x0: M + labelW, rowGap, pitch: b + rowGap,
    head1: 57 * s, head2: 34 * s, labFs: big ? 6 * s : 5.8, foot: 18 * s, formFoot: 13 * s,
    // ältere Namen (Tagebuch, Satz älterer gespeicherter Formulare)
    gap: 4 * s, cellW: (usable - labelW) / 4,
  };
}
const R1 = (x) => Math.round(x * 10) / 10;
/** Breite eines Texts grob geschätzt (Inter, ohne Schriftmessung – die Lage muss rein rechnerisch entstehen) */
const estW = (t, size) => String(t ?? '').length * size * 0.56;

/** Fassung der Lage: 1 = Stückzahl als Ziffernzeilen (bis 0.193), 2 = Raster mit festen Mengen */
export const LAYOUT_V = 2;

/**
 * Lage aller Kästchen und Blöcke (Fassung 2). groups: [{key, row, label, opts: [{v, l, p, x, y, w, h}], nolabel?, cap?}],
 * blocks: [{row, p, x, y, w, h, title, head?, item?}], caps: [{p, x, y, l, align}] (Spaltenköpfe und Beschriftungen in
 * einer Zeile). Rein rechnerisch (keine Schriftmessung): Texte werden beim Satz in feste Flächen eingepasst.
 * Gespeicherte Formulare behalten ihre Lage (auch Fassung 1 mit Ziffernzeilen) – ausgewertet wird immer die gespeicherte.
 */
export function formLayout(m, dev) {
  if (m?.kind === 'analyse') return mappeFormLayout(m, dev);
  const G = geometry(dev);
  const { M, usable, b, s, n, cw, x0, pitch, rowGap, H } = G;
  const groups = [], blocks = [], caps = [];
  let page = 0, y = M + G.head1;
  const bottom = H - M - G.formFoot;
  const fit = (h) => { if (y + h > bottom && y > M + G.head2 + 1) { page++; y = M + G.head2; } };
  const colX = (i) => x0 + i * cw;
  const box = (c, yy) => ({ p: page, x: R1(colX(c)), y: R1(yy), w: R1(b), h: R1(b) });
  /** Gruppe in Rasterzeilen: Optionen nacheinander ab Spalte `from`, je Option `span` Spalten; liefert die Zahl der Zeilen */
  const place = (key, row, label, opts, yy, { span = 1, from = 0, at = null, nolabel = false, cap = false } = {}) => {
    const g = { key, row, label, opts: [], ...(nolabel ? { nolabel: true } : {}), ...(cap ? { cap: true } : {}) };
    const per = Math.max(1, Math.floor((n - from) / span));
    let rows = 0;
    opts.forEach((o, i) => {
      const c = at ? at[i] : from + (i % per) * span, r = at ? 0 : Math.floor(i / per);
      rows = Math.max(rows, r + 1);
      g.opts.push({ v: o.v, l: o.l, ...box(c, yy + r * pitch) });
    });
    groups.push(g);
    return rows;
  };
  const spanFor = (labels) => {
    const w = Math.max(...labels.map((l) => estW(l, G.fs)));
    for (let k = 1; k <= n; k++) if ((k === n ? usable - G.labelW - (k - 1) * cw : k * cw) - b - G.tg - 1 >= w) return k;
    return n;
  };
  const rowsH = (k) => k * pitch - rowGap;
  const hT = 17 * s, sep = 5 * s;
  for (const row of m.rows ?? []) {
    if (row.type === 'order') {
      const qty = [...QTY_STEPS.map((q) => ({ v: String(q), l: de(q) })), ...(row.held > 0 ? [{ v: 'alle', l: 'alle' }] : [])];
      const qRows = Math.ceil(qty.length / n);
      // Kauf/Verkauf in der Titelzeile, darunter im selben Zeilenabstand die Mengen, dann Limit und Gültigkeit
      const off = Math.max(0, (hT - b) / 2);
      const h = off + (qRows + 1) * pitch + b + sep;
      fit(h);
      const y0 = y;
      blocks.push({ row: row.key, p: page, x: M, y: R1(y0), w: R1(usable), h: R1(h), title: `${row.symbol} · ${row.name}`, textW: R1(colX(n - 2) - M - 4 * s) });
      place(`${row.key}.side`, row.key, 'Auftrag', [{ v: 'buy', l: 'Kauf' }, { v: 'sell', l: 'Verkauf' }], y0 + off, { at: [n - 2, n - 1], nolabel: true });
      let yy = y0 + off + pitch;
      place(`${row.key}.qty`, row.key, 'Stück', qty, yy);
      yy += qRows * pitch;
      place(`${row.key}.lim`, row.key, 'Limit', LIMIT_STEPS, yy);
      place(`${row.key}.val`, row.key, 'Gültig', VALID_OPTS, yy, { at: [n - 2, n - 1], nolabel: true });
      if (n - 2 >= LIMIT_STEPS.length + 2) caps.push({ p: page, x: R1(colX(n - 2) - 4 * s), y: R1(yy + (b - G.fs) / 2), l: 'Gültig', align: 'right', label: true });
      y = y0 + h;
    } else if (row.type === 'ipo') {
      const qty = [...QTY_STEPS.map((q) => ({ v: String(q), l: de(q) })), { v: '0', l: 'streichen' }];
      const at = qty.map((_, i) => (i < QTY_STEPS.length ? i % n : Math.max(QTY_STEPS.length % n, n - 2)));
      const rowOf = qty.map((_, i) => (i < QTY_STEPS.length ? Math.floor(i / n) : Math.floor((QTY_STEPS.length - 1) / n) + (QTY_STEPS.length % n === 0 ? 1 : 0)));
      const qRows = Math.max(...rowOf) + 1;
      const h = hT + 2 * s + rowsH(qRows) + sep;
      fit(h);
      const y0 = y;
      blocks.push({ row: row.key, p: page, x: M, y: R1(y0), w: R1(usable), h: R1(h), title: `${row.symbol} · ${row.name}`, textW: R1(usable) });
      const yy = y0 + hT + 2 * s;
      const g = { key: `${row.key}.qty`, row: row.key, label: 'Stück', opts: qty.map((o, i) => ({ v: o.v, l: o.l, ...box(at[i], yy + rowOf[i] * pitch) })) };
      groups.push(g);
      y = y0 + h;
    } else if (row.type === 'tip') {
      const lines = Math.max(1, Math.min(3, Math.ceil((String(row.text ?? '').length * 7 * s * 0.53) / usable)));
      // Tippschluss der Frage als eigene Zeile unter dem Text (nur Bögen mit Frist je Frage)
      const hQ = lines * 8.6 * s + 3 * s + (row.until ? TIP_UNTIL_H * s : 0);
      const span = spanFor(row.options.map((o) => o.l));
      const per = Math.max(1, Math.floor(n / span));
      const oRows = Math.ceil(row.options.length / per);
      const cSpan = spanFor(CONF_OPTS.map((o) => o.l));
      const h = hQ + rowsH(oRows + 1) + sep;
      fit(h);
      const y0 = y;
      blocks.push({ row: row.key, p: page, x: M, y: R1(y0), w: R1(usable), h: R1(h), title: row.text, lines });
      let yy = y0 + hQ;
      yy += place(`${row.key}.opt`, row.key, 'Tipp', row.options, yy, { span }) * pitch;
      place(`${row.key}.conf`, row.key, 'Sicher', CONF_OPTS, yy, { span: cSpan });
      y = y0 + h;
    } else if (row.type === 'agm') {
      // Stimmzettel: Text links, die drei Kästchen in den letzten drei Spalten, Spaltenköpfe einmal je Versammlung
      const hT2 = 19 * s, hC = 9 * s;
      const textW = colX(n - 3) - M - 4 * s;
      const perLine = Math.max(10, Math.floor(textW / (6.6 * s * 0.53)));
      fit(hT2 + hC + pitch + 8 * s);
      blocks.push({ row: row.key, p: page, x: M, y: R1(y), w: R1(usable), h: R1(hT2), title: `${row.symbol} · ${row.name}`, head: true });
      y += hT2;
      const capsAt = (yy) => VOTE_OPTS.forEach((o, i) => caps.push({ p: page, x: R1(colX(n - 3 + i) + b / 2), y: R1(yy), l: o.l, align: 'center' }));
      capsAt(y);
      y += hC;
      row.items.forEach((it) => {
        const lines = Math.max(1, Math.min(3, Math.ceil(`${it.n}. ${it.title}`.length / perLine)));
        const h = Math.max(pitch, lines * 7.8 * s + 3 * s) + 2 * s;
        if (y + h > bottom && y > M + G.head2 + 1) { page++; y = M + G.head2; capsAt(y); y += hC; }
        blocks.push({ row: row.key, item: it.key, p: page, x: M, y: R1(y), w: R1(usable), h: R1(h), title: `${it.n}. ${it.title}`, lines, textW: R1(textW), boxY: R1(y + (h - 2 * s - b) / 2) });
        place(`${row.key}.${it.key}`, row.key, `TOP ${it.n}`, VOTE_OPTS, y + (h - 2 * s - b) / 2, { at: [n - 3, n - 2, n - 1], nolabel: true, cap: true });
        y += h;
      });
      y += 5 * s;
    } else if (row.type === 'lever') {
      // Beschlussbogen: Kopf je Teil (Vorstandssitzung, laufender Betrieb), je Hebel Titel mit jetzigem Wert, darunter die
      // Empfehlung aus den Tageszahlen, dann die festen Stufen im Raster; unter den Kästchen die Marken „jetzt“ und
      // „empfohlen“ (gedruckt, keine Tinte)
      const recText = row.rec ? leverRecText(row) : '';
      const recLines = recText ? Math.max(1, Math.min(2, Math.ceil(estW(recText, 5.9 * s) / usable))) : 0;
      // ohne Unterzeile (Hebel der Vorstandssitzung: das sagt schon der Kopf des Teils) rückt alles eine Zeile hoch
      const subText = leverSub(row);
      const nosub = !subText;
      // mehrzeilige Unterzeile (Absicherung: Bezugsgröße, darunter die Gebühr je Stufe): Zeilen durch „\n“ getrennt
      const subLines = nosub ? 0 : Math.min(3, subText.split('\n').length);
      const hTop = (20 + (subLines - 1) * LEVER_SUB_H) * s + recLines * 7.4 * s + (recLines ? 1 * s : 0);
      // etwas Luft hinter der Beschriftung: die Stufen sind kurz, sollen aber nicht am nächsten Kästchen kleben
      const span = spanFor(row.options.map((o) => `${o.l}nn`));
      let per = Math.max(1, Math.floor(n / span));
      // passen alle Stufen knapp (ohne Luft) in eine Zeile, stehen sie verteilt in einer Zeile statt umzubrechen
      // (Kredit, Dividende, Absicherung mit vier Stufen): spart je Hebel eine Zeile, der Bogen bleibt kürzer
      let at = null;
      if (row.options.length > per) {
        // möglichst gleichmäßig über die Breite, aber im Raster: Spalte round bzw. floor von i·n/k; jede Beschriftung muss
        // bis zum nächsten Kästchen passen (die letzte hat die breitere letzte Spalte)
        const k = row.options.length;
        const fits = (cols) => cols.every((c, i) => i === k - 1 || (cols[i + 1] - c) * cw - b - G.tg - 1 >= estW(row.options[i].l, G.fs));
        at = [Math.round, Math.floor].map((f) => row.options.map((_, i) => f((i * n) / k))).find((cols) => cols.at(-1) < n && fits(cols)) ?? null;
        if (at) per = k;
      }
      const oRows = Math.ceil(row.options.length / per);
      const tagH = 7 * s, rp = pitch + tagH;
      const h = hTop + oRows * rp - rowGap + sep;
      if (row.head) {
        // Kopf eines Teils nie allein unten auf der Seite: mit der ersten Zeile zusammen
        const hH = 13 * s;
        fit(hH + h);
        blocks.push({ row: row.key, p: page, x: M, y: R1(y), w: R1(usable), h: R1(hH), title: row.head, head: true });
        y += hH;
      }
      fit(h);
      const y0 = y;
      blocks.push({ row: row.key, p: page, x: M, y: R1(y0), w: R1(usable), h: R1(h), title: row.title, lines: recLines, textW: R1(usable), ...(nosub ? { nosub: true } : subLines > 1 ? { subLines } : {}) });
      const g = { key: `${row.key}.v`, row: row.key, label: 'Stufe', opts: [] };
      row.options.forEach((o, i) => {
        const bx = box(at ? at[i] : (i % per) * span, y0 + hTop + Math.floor(i / per) * rp);
        g.opts.push({ v: o.v, l: o.l, ...bx });
        const tag = o.v === row.cur ? 'jetzt' : row.rec?.v === o.v ? 'empfohlen' : '';
        if (tag) caps.push({ p: page, x: bx.x, y: R1(bx.y + b + 1.2 * s), l: tag, align: 'left', tag: tag === 'jetzt' ? 'cur' : 'rec' });
      });
      groups.push(g);
      y = y0 + h;
    }
  }
  return { v: LAYOUT_V, W: R1(G.W), H: R1(G.H), dev: G.dev, b: R1(b), n, pages: page + 1, groups, blocks, caps };
}

/** Höhe der Zeile „Tipp bis …“ unter einer Tippfrage (pt je Maßstab s) */
const TIP_UNTIL_H = 7.6;

/** Höhe der Unterzeile eines Hebels (pt je Maßstab s) */
const LEVER_SUB_H = 7.5;
/**
 * Unterzeile eines Hebels: eigene (row.sub) oder je Art. Die Hebel der Vorstandssitzung haben keine eigene mehr – der
 * Kopf des Teils sagt, dass sie zusammen ein Beschluss sind (gespeicherte ältere Bögen ohne „nosub“ behalten sie).
 */
function leverSub(row, legacy = false) {
  if (row.sub) return row.sub;
  if (row.group === 'board') return legacy ? 'Vorstandssitzung · gilt mit den anderen Kreuzen dieses Teils' : '';
  return row.lever === 'wage' ? 'Personal · höchstens einmal je Quartal' : row.group === 'brand' ? 'Marke · laufende Kosten gegen Markenwert' : '';
}

/** Empfehlung einer Zeile des Beschlussbogens als Text (Lage und Satz) */
function leverRecText(row) {
  const r = row.rec;
  return `Empfohlen: ${r.l}${r.effect ? ` – ${r.effect}` : ''}`;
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
/** Strichstärke aller Kästchen (pt) */
const BOX_LW = 0.8;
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

const HINTS = {
  ordermappe: 'Limit: Kauf unter, Verkauf über dem Kurs; leer = Markt, heute. „alle“ = ganzer Bestand, nur beim Verkauf.',
  zeichnung: 'Je Börsengang eine Menge; „streichen“ löscht deine Zeichnung. Reserviert wird der Höchstpreis.',
  tippbogen: 'Je Frage eine Antwort bis zu ihrer Frist (steht unter der Frage); Sicherheit leer = normal.',
  stimmzettel: 'Je Punkt Ja, Nein oder Enthaltung; leer = keine Stimme.',
  beschluss: 'Ein Kreuz je Hebel, „jetzt“ = bleibt, „keine“ = nichts Neues. Vertraulich: nur für die Gründergruppe.',
};

/** Gültigkeit im Kopf: echte Frist des Formulars; ältere gespeicherte Formulare (ohne validText) wie bisher */
export function validLine(m) {
  if (!m.validText) return `gültig bis ${m.valid}${m.kind === 'tagebuch' ? '' : ` (${VALID_TRADING_DAYS} Handelstage)`}`;
  if (m.kind === 'tippbogen' && (m.rows ?? []).some((r) => r.until)) return `Tipps bis spätestens ${m.validText}`;
  return `gültig bis ${m.validText}`;
}

function header(doc, m, G, pageIdx, pages) {
  const { M, usable, s } = G;
  const right = `Formular ${m.id}`;
  txt(doc, `WIBOSIM · ${(m.kicker ?? m.title).toUpperCase()}`, M, M, F.b, 6 * s, C.accent, { characterSpacing: 0.5 });
  txt(doc, right, M + usable - (doc.font(F.b).fontSize(8.5 * s).widthOfString(right)), M - 1 * s, F.b, 8.5 * s, C.ink);
  if (pageIdx === 0) {
    txt(doc, m.title, M, M + 7 * s, F.d, 14 * s);
    txt(doc, fitW(doc, `${m.player} · erstellt ${m.created} · ${validLine(m)}`, F.r, 6.2 * s, usable), M, M + 24.5 * s, F.r, 6.2 * s, C.grey);
    const lines = wrapN(doc, `Deutlich ins Kästchen kreuzen, je Frage nur eines; verschrieben: Kästchen ausmalen. ${HINTS[m.kind] ?? ''} Gilt erst nach Bestätigung im Spiel.`, F.r, 5.8 * s, usable, 3);
    lines.forEach((l, i) => txt(doc, l, M, M + 32.3 * s + i * 6.8 * s, F.r, 5.8 * s, C.ink));
    const ry = (m.layout?.v ?? 1) >= 2 ? M + G.head1 - 2 * s : M + 62 * s - 5 * s;
    doc.save().moveTo(M, ry).lineTo(M + usable, ry).lineWidth(0.8).strokeColor(C.ink).stroke().restore();
  } else {
    txt(doc, `${m.title} · Fortsetzung`, M, M + 10 * s, F.sb, 9 * s);
    const ry = (m.layout?.v ?? 1) >= 2 ? M + G.head2 - 5 * s : M + 36 * s - 6 * s;
    doc.save().moveTo(M, ry).lineTo(M + usable, ry).lineWidth(0.6).strokeColor(C.ink).stroke().restore();
  }
  const foot = `Formular ${m.id} · Seite ${pageIdx + 1} von ${pages}${m.confidential ? ' · vertraulich' : ''} · WiBoSim · fiktive Spielwelt Wiborien`;
  txt(doc, fitW(doc, foot, F.r, 5.6 * s, usable), M, G.H - M - 8 * s, F.r, 5.6 * s, C.grey);
}

/** Kästchen mit Beschriftung rechts daneben (bis zum nächsten Kästchen derselben Zeile bzw. zum rechten Rand) */
function drawBoxes(doc, lay, pg, G) {
  const v2 = (lay.v ?? 1) >= 2;
  const fs = v2 ? G.fs : Math.min(7.4, 6.6 * G.s + 0.4);
  const tg = v2 ? G.tg : 2.6 * G.s;
  const all = lay.groups.flatMap((g) => g.opts.filter((o) => o.p === pg));
  const right = G.M + G.usable + 2 * G.s;
  for (const g of lay.groups) {
    const digits = /^q\d$/.test(g.key.split('.').pop());
    for (const o of g.opts) {
      if (o.p !== pg) continue;
      doc.save().rect(o.x, o.y, o.w, o.h).lineWidth(v2 ? BOX_LW : 0.9).strokeColor(C.ink).stroke().restore();
      if (digits || g.cap) continue;   // Ziffern bzw. Stimmzettel: Beschriftung steht über der Spalte
      const next = all.filter((q) => Math.abs(q.y - o.y) < 0.5 && q.x > o.x + 0.5).reduce((a, q) => Math.min(a, q.x), right);
      const avail = next - (o.x + o.w + tg) - 1;
      txt(doc, fitW(doc, o.l, F.sb, fs, Math.max(10, avail)), o.x + o.w + tg, o.y + (o.h - fs * 0.96) / 2, F.sb, fs, C.ink);
    }
    const first = g.opts[0];
    const noLab = g.nolabel || (!v2 && /\.(q\d|side|del)$/.test(g.key));
    const lf = v2 ? G.labFs : 6 * G.s;
    if (first?.p === pg && g.label && !noLab) {
      // passt die Beschriftung nicht („Sicher“ am Move), erst die Schrift bis 80 % verkleinern, dann kürzen
      doc.font(F.b).fontSize(lf);
      const fw = doc.widthOfString(String(g.label)), room = G.labelW - 0.8;
      const lfs = fw > room ? Math.max(lf * 0.8, lf * room / fw) : lf;
      txt(doc, fitW(doc, g.label, F.b, lfs, room), G.M, first.y + (first.h - lfs) / 2, F.b, lfs, C.grey);
    }
  }
  for (const c of lay.caps ?? []) {
    if (c.p !== pg) continue;
    const size = c.label ? G.labFs : c.tag ? 5.4 * G.s : 5.9 * G.s, f = c.label || c.tag === 'rec' ? F.b : F.sb;
    doc.font(f).fontSize(size);
    const w = doc.widthOfString(c.l);
    txt(doc, c.l, c.align === 'right' ? c.x - w : c.align === 'center' ? c.x - w / 2 : c.x, c.y, f, size, c.tag === 'rec' ? C.ink : C.grey);
  }
}

/** Ordermappe, Zeichnungsschein, Tipp-Bogen, Stimmzettel als PDF */
export async function formPdf(m, { dev = 'move' } = {}) {
  if (!(await pdfReady())) throw new Error('PDF-Erzeugung nicht verfügbar (Paket pdfkit fehlt)');
  const G = geometry(dev);
  const lay = m.layout ?? formLayout(m, dev);
  const mm = { ...m, layout: lay };
  const v2 = (lay.v ?? 1) >= 2;
  const { doc, done } = newDoc({ Title: `${m.title} ${m.id}`, Author: 'WiBoSim', Subject: `${m.title} zum Ankreuzen (Formular ${m.id})`, Keywords: `WiBoSim, Formular, ${m.id}` });
  const s = G.s;
  const byRow = new Map((m.rows ?? []).map((r) => [r.key, r]));
  for (let pg = 0; pg < lay.pages; pg++) {
    doc.addPage({ size: [G.W, G.H], margin: 0 });
    marks(doc, G.W, G.H, s);
    header(doc, mm, G, pg, lay.pages);
    for (const bl of lay.blocks) {
      if (bl.p !== pg) continue;
      const row = byRow.get(bl.row);
      if (!row) continue;
      const x = bl.x, y = bl.y, w = bl.w;
      const tw = bl.textW ?? (w - 2 * G.cellW);
      if (row.type === 'order') {
        txt(doc, fitW(doc, `${row.symbol}  ${row.name}`, F.b, (v2 ? 8.2 : 8.6) * s, tw), x, y + (v2 ? 0.5 : 1.5) * s, F.b, (v2 ? 8.2 : 8.6) * s);
        const info = `Kurs ${de(row.ref, 2)} €${row.held ? ` · Depot ${de(row.held)} St.` : row.pick ? ' · vorgemerkt aus der Analystenmappe' : ' · Merkliste'}`;
        txt(doc, fitW(doc, info, F.r, (v2 ? 5.9 : 6.2) * s, tw), x, y + (v2 ? 10.5 : 13) * s, F.r, (v2 ? 5.9 : 6.2) * s, C.grey);
      } else if (row.type === 'ipo') {
        txt(doc, fitW(doc, `${row.symbol}  ${row.name}`, F.b, (v2 ? 8.2 : 8.6) * s, v2 ? tw : w), x, y + (v2 ? 0.5 : 1.5) * s, F.b, (v2 ? 8.2 : 8.6) * s);
        txt(doc, fitW(doc, `Spanne ${de(row.lo, 2)}–${de(row.hi, 2)} € · noch ${row.daysLeft} Tag${row.daysLeft === 1 ? '' : 'e'}${row.mine ? ` · bisher ${de(row.mine)} St.` : ''} · reserviert: Höchstpreis`, F.r, (v2 ? 5.9 : 6.2) * s, w), x, y + (v2 ? 10.5 : 13) * s, F.r, (v2 ? 5.9 : 6.2) * s, C.grey);
      } else if (row.type === 'tip') {
        const ls = wrapN(doc, row.text, F.sb, 7 * s, w, bl.lines ?? 3);
        ls.forEach((l, i) => txt(doc, l, x, y + 1 * s + i * 8.6 * s, F.sb, 7 * s));
        if (row.until) txt(doc, fitW(doc, `Tipp bis ${row.until}`, F.b, 6 * s, w), x, y + 1.6 * s + (bl.lines ?? ls.length) * 8.6 * s, F.b, 6 * s, C.accent);
      } else if (row.type === 'lever') {
        if (bl.head) {
          txt(doc, fitW(doc, bl.title, F.b, 6.6 * s, w), x, y + 2 * s, F.b, 6.6 * s, C.ink);
          doc.save().moveTo(x, y + bl.h - 3 * s).lineTo(x + w, y + bl.h - 3 * s).lineWidth(0.8).strokeColor(C.ink).stroke().restore();
        } else {
          const right = `jetzt: ${row.curLabel}`;
          doc.font(F.sb).fontSize(6.4 * s);
          const rw = doc.widthOfString(right);
          txt(doc, fitW(doc, row.title, F.b, 8.2 * s, w - rw - 6 * s), x, y + 0.5 * s, F.b, 8.2 * s);
          txt(doc, right, x + w - rw, y + 1.6 * s, F.sb, 6.4 * s, C.ink);
          const subN = bl.nosub ? 0 : bl.subLines ?? 1;
          if (subN) leverSub(row, true).split('\n').slice(0, subN).forEach((l, i) => txt(doc, fitW(doc, l, F.r, 5.9 * s, w), x, y + 10.5 * s + i * LEVER_SUB_H * s, F.r, 5.9 * s, C.grey));
          const recY = 18.6 + (subN - 1) * LEVER_SUB_H;
          if (row.rec && bl.lines) wrapN(doc, leverRecText(row), F.sb, 5.9 * s, w, bl.lines).forEach((l, i) => txt(doc, l, x, y + recY * s + i * 7.4 * s, F.sb, 5.9 * s, C.ink));
        }
      } else if (row.type === 'agm') {
        if (bl.head) {
          txt(doc, fitW(doc, `Hauptversammlung ${row.symbol}  ${row.name}`, F.b, (v2 ? 8.2 : 8.6) * s, w), x, y + (v2 ? 1 : 2) * s, F.b, (v2 ? 8.2 : 8.6) * s);
          txt(doc, fitW(doc, `Du stimmst mit ${de(row.qty)} Aktien ab · Ja / Nein / Enthaltung je Punkt`, F.r, (v2 ? 5.9 : 6.2) * s, w), x, y + (v2 ? 11 : 13.5) * s, F.r, (v2 ? 5.9 : 6.2) * s, C.grey);
        } else if (v2) {
          const ls = wrapN(doc, bl.title, F.sb, 6.6 * s, bl.textW, bl.lines ?? 2);
          const ty = y + (bl.h - 2 * s - ls.length * 7.8 * s) / 2 + 0.6 * s;
          ls.forEach((l, i) => txt(doc, l, x, ty + i * 7.8 * s, F.sb, 6.6 * s));
        } else {
          wrapN(doc, bl.title, F.sb, 6.8 * s, w, 2).forEach((l, i) => txt(doc, l, x, y + 1 * s + i * 8.2 * s, F.sb, 6.8 * s));
        }
      }
      // ältere Formulare (Fassung 1): Ziffernköpfe 0 … 9
      const q3 = lay.groups.find((g) => g.key === `${row.key}.q3`);
      if (q3 && q3.opts[0].p === pg && !bl.item) for (const o of q3.opts) { const t = o.l; doc.font(F.b).fontSize(6.4 * s); txt(doc, t, o.x + (o.w - doc.widthOfString(t)) / 2, o.y - 8.4 * s, F.b, 6.4 * s, C.grey); }
      // Trennlinie unter dem Block
      if (!bl.head) doc.save().moveTo(x, y + bl.h - 2.5 * s).lineTo(x + w, y + bl.h - 2.5 * s).lineWidth(0.4).strokeColor(C.rule).stroke().restore();
    }
    drawBoxes(doc, lay, pg, G);
    // ältere Formulare (Fassung 1): Ziffernzeilen beschriften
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

export const FORM_DRAW = { ordermappe: formPdf, zeichnung: formPdf, tippbogen: formPdf, stimmzettel: formPdf, tagebuch: tagebuchPdf, beschluss: formPdf };

// ================================================================ Analystenmappe zum Ankreuzen
// Die Analystenmappe (mappen.js) endet mit einer Ankreuzseite: Merkliste (auf bzw. von), Kursalarm (steigt/fällt um 5 oder
// 10 %, dazu wahlweise eine Marke), „morgen in die Ordermappe“. Dasselbe Raster wie alle Formulare (geometry): gleich
// große Kästchen am Anfang der Rasterspalten, Beschriftung daneben. Die Lage wird relativ zur Ankreuzseite berechnet und
// nach dem ersten Satz um die Seiten der Mappe davor verschoben (shiftLayout, Feld p0) – gespeichert und ausgewertet wird
// die verschobene Lage, damit rueck.js evaluate unverändert gegen die PDF-Seiten des Dokuments misst.
export const ALERT_STEPS = Object.freeze([5, 10]);
const EUR_RE = /(\d{1,3}(?:\.\d{3})*,\d{2})\s?€/g;

/** Marke für den Kursalarm: ein Eurobetrag aus dem Fazit (2–50 % vom Kurs), sonst das mittlere Kursziel der Analysten */
export function mappeLevel(mappe) {
  const last = Number(mappe?.head?.last);
  if (!(last > 0)) return null;
  const ok = (v) => Number.isFinite(v) && v > 0 && Math.abs(v / last - 1) >= 0.02 && Math.abs(v / last - 1) <= 0.5;
  const mk = (v, src) => ({ dir: v > last ? 'above' : 'below', price: r2(v), src });
  for (const m of String(mappe?.fazit ?? '').matchAll(EUR_RE)) {
    const v = Number(m[1].replace(/\./g, '').replace(',', '.'));
    if (ok(v)) return mk(v, 'fazit');
  }
  const t = Number(mappe?.analysts?.target);
  return ok(t) ? mk(t, 'ziel') : null;
}
const levelText = (lv) => `${lv.dir === 'above' ? 'steigt über' : 'fällt unter'} ${de(lv.price, 2)} € (${lv.src === 'fazit' ? 'Marke aus dem Fazit' : 'Kursziel der Analysten'})`;

/**
 * Inhalt der Ankreuzseite aus dem Modell der Analystenmappe (docs.js mappeModel) und dem Spielstand des Spielers.
 * Eine Zeile (type 'mappe'); die Merkliste bietet, was zutrifft: „auf die Merkliste“ oder „von der Merkliste“.
 */
export function mappeFormModel(g, p, mappe, { id = newFormId('analyse'), now = g?.clock?.now?.() ?? Date.now() } = {}) {
  const tz = tzOf(g ?? {});
  const expires = tradingDeadline(now, tz);
  const sym = String(mappe?.symbol ?? '');
  return {
    kind: 'analyse', id, title: FORM_KINDS.analyse.title, player: plain(p?.name ?? '').slice(0, 40), created: short(now, tz), createdKey: dateKey(now, tz), valid: short(expires, tz), expires, symbol: sym,
    rows: [{
      key: 'r0', type: 'mappe', symbol: sym, name: clip(mappe?.head?.name ?? sym, 34), ref: r2(Number(mappe?.head?.last) || 0),
      watched: (p?.watch ?? []).includes(sym), held: Math.max(0, Math.floor(p?.positions?.[sym]?.qty ?? 0)), level: mappeLevel(mappe),
    }],
  };
}

/** Lage der Ankreuzseite (Seite 0 = erste Ankreuzseite; nach dem Satz verschoben, siehe shiftLayout) */
export function mappeFormLayout(m, dev) {
  const G = geometry(dev);
  const { M, usable, b, s, n, cw, x0, pitch } = G;
  const groups = [], blocks = [], caps = [];
  const p = 0;
  const row = m.rows?.[0];
  const colX = (i) => x0 + i * cw;
  const box = (c, yy) => ({ p, x: R1(colX(c)), y: R1(yy), w: R1(b), h: R1(b) });
  const spanFor = (labels) => {
    const w = Math.max(...labels.map((l) => estW(l, G.fs)));
    for (let k = 1; k < n; k++) if (k * cw - b - G.tg - 1 >= w) return k;
    return n;
  };
  let y = M + G.head1;
  if (!row) return { v: LAYOUT_V, W: R1(G.W), H: R1(G.H), dev: G.dev, b: R1(b), n, pages: 1, groups, blocks, caps };
  const hT = 22 * s, hC = 9 * s, sep = 7 * s;
  blocks.push({ row: row.key, part: 'head', p, x: M, y: R1(y), w: R1(usable), h: R1(hT), title: `${row.symbol} · ${row.name}` });
  y += hT + 3 * s;
  const cap = (l) => { caps.push({ p, x: R1(M), y: R1(y), l, align: 'left', label: true }); y += hC; };
  const single = (key, label, o) => { groups.push({ key: `${row.key}.${key}`, row: row.key, label, nolabel: true, opts: [{ v: o.v, l: o.l, ...box(0, y) }] }); y += pitch; };
  cap('MERKLISTE');
  single('watch', 'Merkliste', row.watched ? { v: 'remove', l: 'von der Merkliste nehmen' } : { v: 'add', l: 'auf die Merkliste setzen' });
  y += sep;
  cap('KURSALARM');
  const span = spanFor(ALERT_STEPS.flatMap((x) => [`steigt um ${x} %`, `fällt um ${x} %`]));
  for (const [key, word, label] of [['up', 'steigt', 'Kursalarm steigt'], ['down', 'fällt', 'Kursalarm fällt']]) {
    const g = { key: `${row.key}.${key}`, row: row.key, label, nolabel: true, opts: [] };
    ALERT_STEPS.forEach((x, i) => {
      const c = i * span < n ? i * span : 0, r = i * span < n ? 0 : 1;
      g.opts.push({ v: String(x), l: `${word} um ${x} %`, ...box(c, y + r * pitch) });
    });
    groups.push(g);
    y += (Math.max(...g.opts.map((o) => o.y)) - y) + pitch;
  }
  if (row.level) single('lvl', 'Kursalarm Marke', { v: row.level.dir, l: levelText(row.level) });
  y += sep;
  cap('ORDERMAPPE');
  single('order', 'Ordermappe', { v: 'ja', l: 'morgen in die Ordermappe aufnehmen' });
  y += sep;
  blocks.push({ row: row.key, part: 'hint', p, x: M, y: R1(y), w: R1(usable), h: R1(20 * s) });
  y += 26 * s;
  blocks.push({ row: row.key, part: 'notes', p, x: M, y: R1(y), w: R1(usable), h: R1(G.H - M - G.formFoot - y) });
  return { v: LAYOUT_V, W: R1(G.W), H: R1(G.H), dev: G.dev, b: R1(b), n, pages: 1, groups, blocks, caps };
}

/** Lage um off Seiten verschieben (p0 = Seiten davor; aus einer schon verschobenen Lage wird neu verschoben) */
export function shiftLayout(lay, off) {
  const d = off - (lay.p0 ?? 0);
  const mv = (o) => ({ ...o, p: o.p + d });
  return {
    ...lay, p0: off, pages: lay.pages + d,
    groups: lay.groups.map((g) => ({ ...g, opts: g.opts.map(mv) })), blocks: (lay.blocks ?? []).map(mv), caps: (lay.caps ?? []).map(mv),
  };
}
/** Zahl der Ankreuzseiten einer (auch verschobenen) Lage */
export const checkPages = (lay) => lay.pages - (lay.p0 ?? 0);

/** eine Ankreuzseite zeichnen; pg = Seitenindex im ganzen Dokument, no = Seitenzahl für die Fußzeile */
function mappeCheckPage(doc, m, lay, pg, no, G) {
  const { M, usable, s } = G;
  const row = m.rows?.[0] ?? {};
  marks(doc, G.W, G.H, s);
  const right = `Formular ${m.id}`;
  const rw = doc.font(F.b).fontSize(8.5 * s).widthOfString(right);
  txt(doc, fitW(doc, 'WIBOSIM · ANALYSTENMAPPE', F.b, 6 * s, usable - rw - 8 * s), M, M, F.b, 6 * s, C.accent, { characterSpacing: 0.5 });
  txt(doc, right, M + usable - rw, M - 1 * s, F.b, 8.5 * s, C.ink);
  if (pg === (lay.p0 ?? 0)) {
    txt(doc, 'Zum Ankreuzen', M, M + 7 * s, F.d, 14 * s);
    txt(doc, fitW(doc, `${m.player} · erstellt ${m.created} · gültig bis ${m.valid} (${VALID_TRADING_DAYS} Handelstage)`, F.r, 6.2 * s, usable), M, M + 24.5 * s, F.r, 6.2 * s, C.grey);
    const lines = wrapN(doc, 'Deutlich ins Kästchen kreuzen; verschrieben: Kästchen ausmalen. Abholen im Spiel unter „Vom reMarkable“ – ausgeführt wird erst nach deiner Bestätigung. Kursalarme gelten ab dem Kurs beim Bestätigen.', F.r, 5.8 * s, usable, 3);
    lines.forEach((l, i) => txt(doc, l, M, M + 32.3 * s + i * 6.8 * s, F.r, 5.8 * s, C.ink));
    doc.save().moveTo(M, M + G.head1 - 2 * s).lineTo(M + usable, M + G.head1 - 2 * s).lineWidth(0.8).strokeColor(C.ink).stroke().restore();
  }
  for (const bl of lay.blocks ?? []) {
    if (bl.p !== pg) continue;
    if (bl.part === 'head') {
      txt(doc, fitW(doc, `${row.symbol}  ${row.name}`, F.b, 8.2 * s, bl.w), bl.x, bl.y + 0.5 * s, F.b, 8.2 * s);
      const info = `Kurs ${de(row.ref, 2)} € am ${m.created}${row.held ? ` · im Depot ${de(row.held)} St.` : ''} · ${row.watched ? 'steht auf deiner Merkliste' : 'nicht auf deiner Merkliste'}`;
      txt(doc, fitW(doc, info, F.r, 5.9 * s, bl.w), bl.x, bl.y + 10.5 * s, F.r, 5.9 * s, C.grey);
      doc.save().moveTo(bl.x, bl.y + bl.h - 1 * s).lineTo(bl.x + bl.w, bl.y + bl.h - 1 * s).lineWidth(0.4).strokeColor(C.rule).stroke().restore();
    } else if (bl.part === 'hint') {
      wrapN(doc, '„Morgen in die Ordermappe“: Die Aktie steht in der nächsten Ordermappe ganz oben – auch ohne Depot oder Merkliste. Merkliste und Kursalarm prüft das Spiel wie sonst auch.', F.r, 5.6 * s, bl.w, 3)
        .forEach((l, i) => txt(doc, l, bl.x, bl.y + i * 6.6 * s, F.r, 5.6 * s, C.grey));
    } else if (bl.part === 'notes') {
      txt(doc, 'NOTIZEN', bl.x, bl.y, F.b, 5.8 * s, C.light, { characterSpacing: 0.45 });
      for (let yy = bl.y + 8 * s + 17 * s; yy <= bl.y + bl.h; yy += 17 * s) doc.save().moveTo(bl.x, yy).lineTo(bl.x + bl.w, yy).lineWidth(0.35).strokeColor('#c4c4c4').stroke().restore();
    }
  }
  drawBoxes(doc, lay, pg, G);
  const foot = `Formular ${m.id} · Seite ${no} · ${m.symbol} · WiBoSim · fiktive Spielwelt Wiborien`;
  txt(doc, fitW(doc, foot, F.r, 5.6 * s, usable), M, G.H - M - 8 * s, F.r, 5.6 * s, C.grey);
}

/**
 * Ankreuzseiten an eine Unterlage im Spaltenfluss anhängen (L: pdf.js Layout; im Probelauf nur Seiten zählen).
 * form: {model, layout} – die Lage darf schon verschoben sein (neuer Versuch), gezeichnet wird relativ zur ersten
 * Ankreuzseite.
 */
export function appendMappeCheck(L, form) {
  const G = geometry(L.dev);
  const base = form.layout;
  const k = checkPages(base);
  const first = L.pageNo;   // Seiten davor
  const lay = shiftLayout(base, first);
  L.marks.form ??= first + 1;
  for (let i = 0; i < k; i++) {
    L.doc.addPage({ size: [G.W, G.H], margin: 0 });
    L.pageNo++;
    if (L.dry) continue;
    if (i === 0) L.doc.outline.addItem('Zum Ankreuzen');
    mappeCheckPage(L.doc, form.model, lay, first + i, L.pageNo, G);
  }
}
