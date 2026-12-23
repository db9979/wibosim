// Satz der weiteren reMarkable-Unterlagen (Schritt 2) mit denselben Bausteinen wie der Kurier (pdf.js Layout): Abendbericht,
// Wochenbericht, Analystenmappe (mit Notizrand rechts), Börsenprospekt, Einladung zur Hauptversammlung, Vorstandsmappe.
// Gleiche Typografie (Inter, Rubrikköpfe in Dunkelrot, Zeilen mit Werten rechts), gleiche Seitengrößen je Gerät,
// Lesezeichen je Rubrik, echte Schrift (durchsuchbar). Diagramme als Vektorgrafik (Linien und Balken, pdf.js).
//
// Spalten: Der Move bekommt bei Unterlagen mit Tabellen eine Spalte (Lesbarkeit auf 7,3″), die großen Geräte zwei; die
// Analystenmappe hat auf jedem Gerät eine Spalte und rechts einen breiten Notizrand.
import { DEVICES, C, F, de, eur, pct, sgnEur, dirColor, fitText, twoPass, pdfReady } from './pdf.js';
import { appendMappeCheck } from './formulare.js';
import { drawDiaryWeek } from './wochennotizen.js';

const MINUS = '−';
/** Spaltenzahl je Gerät für Unterlagen mit Tabellen */
const colsFor = (dev, move = 1, big = 2) => ((DEVICES[dev] ?? DEVICES.move).cols > 2 ? big : move);
const FOOT = 'WiBoSim · fiktive Spielwelt Wiborien · keine Anlageberatung';
const mio = (x, d = 1) => (Number.isFinite(x) ? `${de(x, d)} Mio. €` : '–');
/** Euro-Betrag kompakt (Brücke, Kasse): ab einer Million in Mio. € */
const big = (x) => (!Number.isFinite(x) ? '–' : Math.abs(x) >= 1e9 ? `${x < 0 ? MINUS : ''}${de(Math.abs(x) / 1e9, 1)} Mrd. €` : Math.abs(x) >= 1e6 ? `${x < 0 ? MINUS : ''}${de(Math.abs(x) / 1e6, 1)} Mio. €` : eur(x));
const bigS = (x) => (Number.isFinite(x) && x > 0 ? `+${big(x)}` : big(x));
const pctN = (x, d = 1) => (Number.isFinite(x) ? `${de(x, d)} %` : '–');
const num = (x, d = 2) => (Number.isFinite(x) ? `${x < 0 ? MINUS : ''}${de(Math.abs(x), d)}` : '–');
const epsD = (x) => (Math.abs(x) >= 0.995 ? 2 : Math.abs(x) < 0.0995 ? 4 : 3);   // Gewinn je Aktie: billige Aktien genauer

async function make(kind, m, dev, opts, draw) {
  if (!(await pdfReady())) throw new Error('PDF-Erzeugung nicht verfügbar (Paket pdfkit fehlt)');
  return twoPass({ Title: `${m.name} – ${opts.titleSub ?? m.date}`, Author: 'WiBoSim', Subject: opts.subject ?? `${m.name} für ${m.player}`, Keywords: `WiBoSim, Wiborien, Börse, ${m.name}` },
    dev, { head: opts.head, foot: opts.foot ?? FOOT, cols: opts.cols ?? null, rail: opts.rail ?? 0 }, (L, marks) => draw(L, m, marks));
}

// ---------------------------------------------------------------- gemeinsame Bausteine
/** Titelkopf über die ganze Breite: Linie, Dachzeile, Titel, Unterzeile, Doppellinie */
function titleBlock(L, { kicker, title, sub, right = '' }) {
  const z = (x) => L.z(x);
  // Titel erst verkleinern (bis 14 pt), dann auf höchstens zwei Zeilen umbrechen – nie über den Rand hinaus
  let ts = z(22);
  while (L.width(title, F.d, ts) > L.fullW && ts > z(14)) ts -= 0.5;
  let tl = [String(title)];
  if (L.width(title, F.d, ts) > L.fullW) {
    tl = L.wrap(title, F.d, ts, L.fullW, { hyph: false });
    while (tl.length > 2 && ts > z(12)) { ts -= 0.5; tl = L.wrap(title, F.d, ts, L.fullW, { hyph: false }); }
    if (tl.length > 2) {
      const first = tl[0].replace(/-$/, '');
      const rest = String(title).startsWith(first) ? String(title).slice(first.length).trim() : tl.slice(1).join(' ');
      tl = [tl[0], fitText(L, rest, F.d, ts, L.fullW)];
    }
  }
  const tlh = tl.length * ts * 1.12;
  // Unterzeile vollständig (bis drei Zeilen, dann mit Auslassung)
  let sl = sub ? L.wrap(sub, F.sb, z(7), L.fullW) : [];
  if (sl.length > 3) sl = [sl[0], sl[1], fitText(L, `${sl[2]} …`, F.sb, z(7), L.fullW)];
  const h = z(14) + tlh + sl.length * z(7) * 1.3 + z(10);
  L.span(h, (x, y, w) => {
    L.rule(x, y, x + w, 2.2, C.ink);
    const ks = z(5.8);
    L.text(fitText(L, String(kicker).toUpperCase(), F.b, ks, w - (right ? L.width(right, F.r, ks) + z(6) : 0), 0.5), x, y + z(4.5), F.b, ks, C.accent, { characterSpacing: 0.5 });
    if (right) L.text(right, x + w - L.width(right, F.r, ks), y + z(4.5), F.r, ks, C.grey);
    tl.forEach((l, i) => L.text(l, x, y + z(13) + i * ts * 1.12, F.d, ts, C.ink));
    sl.forEach((l, i) => L.text(l, x, y + z(13) + tlh + i * z(7) * 1.3, F.sb, z(7), C.ink));
    L.rule(x, y + h - z(5), x + w, 0.6, C.ink);
    L.rule(x, y + h - z(3), x + w, 0.6, C.ink);
  });
}

/** Leiste mit Kennzahlen [Text, Wert, Farbe] über die ganze Breite */
function strip(L, parts) {
  const z = (x) => L.z(x);
  const s = z(6.8);
  // ein einzelner Teil breiter als die Zeile (lange Branchennamen o. Ä.): mit Auslassung kürzen
  const list = parts.filter(Boolean).map((p) => {
    const vw = p[1] ? L.width(p[1], F.sb, s) + L.width(' ', F.sb, s) : 0;
    return L.width(p[0], F.sb, s) + vw > L.fullW - z(4) ? [fitText(L, p[0], F.sb, s, L.fullW - vw - z(4)), p[1], p[2]] : p;
  });
  if (!list.length) return;
  // umbrechen, wenn die Leiste nicht in eine Zeile passt
  const lines = [[]];
  let w = 0;
  for (const p of list) {
    const pw = L.width(`${p[0]} `, F.sb, s) + (p[1] ? L.width(p[1], F.sb, s) : 0) + L.width(' · ', F.r, s);
    if (w + pw > L.fullW && lines.at(-1).length) { lines.push([]); w = 0; }
    lines.at(-1).push(p); w += pw;
  }
  L.span(lines.length * s * 1.5 + z(6), (x, y, ww) => {
    lines.forEach((ln, li) => {
      let cx = x;
      const yy = y + li * s * 1.5;
      ln.forEach(([a, b, col], i) => {
        if (i) { L.text('·', cx, yy, F.r, s, C.light); cx += L.width('· ', F.r, s); }
        L.text(a, cx, yy, F.sb, s); cx += L.width(`${a} `, F.sb, s);
        if (b) { L.text(b, cx, yy, F.sb, s, col ?? C.ink); cx += L.width(b, F.sb, s); }
        cx += L.width('  ', F.r, s);
      });
    });
    L.rule(x, y + lines.length * s * 1.5 + z(1.5), x + ww, 0.4, C.rule);
  });
}

/** Inhaltskasten mit Seitenzahlen aus dem Probelauf */
function tocBox(L, marks, toc) {
  if (toc.length < 3) return;
  L.tintBox(() => {
    L.kicker('Inhalt', { color: C.ink, keep: 0 });
    for (const [k, t] of toc) L.row(t, `Seite ${marks[k] ?? 1}`, { size: L.z(6.6), lf: F.r, line: false });
  });
}

/**
 * Tabelle in Spaltenbreite: cols [{label, w (Anteil), align: 'r'|'l'}], rows [[Zelle …]] (Zelle: Text oder {t, c (Farbe), b (fett)}).
 * Kopf wiederholt sich nach einem Spaltenwechsel. Zeilen atomar. Rechtsbündige Spalten (Zahlen) werden so breit wie ihr
 * längster Wert (auf Kosten der Textspalten); Text in linksbündigen Spalten bricht um (bis drei Zeilen) statt gekappt zu werden.
 */
function table(L, cols, rows, { size } = {}) {
  const z = (x) => L.z(x);
  const fs = size ?? z(6.6), hs = z(5.6), rh = fs * 1.55, lh = fs * 1.25, pad = z(2.5);
  const sum = cols.reduce((a, c) => a + c.w, 0);
  const headH = hs * 1.9;
  const cellOf = (cell) => (cell && typeof cell === 'object' ? cell : { t: cell });
  const fontOf = (o) => (o.b ? F.sb : F.r);
  // Spaltenbreiten: Zahlen bekommen ihren Platz, Textspalten geben bis zur Hälfte ab
  const ws = cols.map((c) => L.colW * c.w / sum);
  const needR = cols.map((c, i) => (c.align === 'r' ? Math.max(0, ...rows.map((r) => { const o = cellOf(r[i]); return L.width(String(o.t ?? ''), fontOf(o), fs, ['tnum']); })) + pad : 0));
  const extra = cols.reduce((a, c, i) => a + (c.align === 'r' ? Math.max(0, needR[i] - ws[i]) : 0), 0);
  const give = cols.map((c, i) => (c.align === 'r' ? 0 : ws[i] * 0.5));
  const giveSum = give.reduce((a, b) => a + b, 0);
  if (extra > 0 && giveSum > 0) {
    const k = Math.min(1, giveSum / extra);
    cols.forEach((c, i) => { if (c.align === 'r') ws[i] = Math.max(ws[i], ws[i] + (needR[i] - ws[i]) * k); else ws[i] -= give[i] * Math.min(1, extra / giveSum); });
  }
  const drawHead = () => {
    const x0 = L.x();
    let cx = x0;
    cols.forEach((c, i) => {
      const w = ws[i];
      const t = fitText(L, c.label.toUpperCase(), F.b, hs, w - z(2));
      L.text(t, c.align === 'r' ? cx + w - L.width(t, F.b, hs) : cx, L.y, F.b, hs, C.grey);
      cx += w;
    });
    L.rule(x0, L.y + hs * 1.35, x0 + L.colW, 0.6, C.ink);
    L.y += headH;
  };
  // Zellen vorbereiten (Zeilenumbruch in Textspalten)
  const prepared = rows.map((r) => cols.map((c, i) => {
    const o = cellOf(r[i]);
    const f = fontOf(o), t = String(o.t ?? '');
    let lines;
    if (c.align === 'r') lines = [fitText(L, t, f, fs, ws[i] - pad)];
    else {
      lines = L.wrap(t, f, fs, ws[i] - pad);
      if (lines.length > 3) lines = [lines[0], lines[1], fitText(L, `${lines[2]} …`, f, fs, ws[i] - pad)];
      if (!lines.length) lines = [''];
    }
    return { lines, f, c: o.c };
  }));
  const heights = prepared.map((cells) => rh + (Math.max(...cells.map((x) => x.lines.length)) - 1) * lh);
  L.need(headH + heights.slice(0, 3).reduce((a, b) => a + b, 0));
  drawHead();
  let col = L.col, page = L.pageNo;
  prepared.forEach((cells, ri) => {
    const h = heights[ri];
    L.need(h);
    if (L.col !== col || L.pageNo !== page) { col = L.col; page = L.pageNo; drawHead(); }
    const x0 = L.x();
    let cx = x0;
    cells.forEach((cell, i) => {
      const w = ws[i];
      cell.lines.forEach((t, k) => {
        // Zahlenspalten mit Tabellenziffern (gemessen wie gezeichnet), Textspalten mit normaler Laufweite (so umbrochen)
        const r = cols[i].align === 'r';
        L.text(t, r ? cx + w - L.width(t, cell.f, fs, ['tnum']) : cx, L.y + (rh - fs) / 2 - fs * 0.05 + k * lh, cell.f, fs, cell.c ?? C.ink, r ? { features: ['tnum'] } : {});
      });
      cx += w;
    });
    L.rule(x0, L.y + h, x0 + L.colW, 0.3, '#c8c8c8');
    L.y += h;
  });
  L.y += z(5);
}

/** Ankreuzkästchen für Stiftmarkierungen (Hauptversammlung) */
function ballot(L, choices, mine = '') {
  const z = (x) => L.z(x);
  const bs = z(9), fs = z(7.2), h = bs + z(8);
  L.need(h);
  let cx = L.x();
  for (const ch of choices) {
    if (!L.dry) L.doc.save().rect(cx, L.y, bs, bs).lineWidth(0.9).strokeColor(C.ink).stroke().restore();
    if (mine === ch && !L.dry) L.doc.save().moveTo(cx + bs * 0.2, L.y + bs * 0.55).lineTo(cx + bs * 0.42, L.y + bs * 0.8).lineTo(cx + bs * 0.82, L.y + bs * 0.2).lineWidth(1.3).strokeColor(C.accent).stroke().restore();
    L.text(ch, cx + bs + z(3), L.y + (bs - fs) / 2, F.sb, fs, C.ink);
    cx += bs + z(3) + L.width(ch, F.sb, fs) + z(12);
  }
  L.y += h;
}

// ================================================================ Abendbericht
export async function abendPdf(m, { dev = 'move' } = {}) {
  return make('abend', m, dev, { head: `Abendbericht · ${m.date}`, cols: colsFor(dev, 1, 2), subject: `Tagesbilanz nach Handelsschluss für ${m.player} · Spieltag ${m.day}` }, drawAbend);
}
function drawAbend(L, m, marks) {
  const z = (x) => L.z(x);
  L.newPage();
  titleBlock(L, { kicker: `Abendbericht · Spieltag ${m.day}${m.season ? ` · Saison ${m.season}` : ''}`, title: 'Abendbericht', sub: `${m.date} · nach Handelsschluss · für ${m.player}` });
  strip(L, [
    m.index && [`${m.index.name} ${de(m.index.value)}`, pct(m.index.change), dirColor(m.index.change)],
    m.depot && ['Depot heute', `${sgnEur(m.depot.dayEur)} (${pct(m.depot.dayPct)})`, dirColor(m.depot.dayPct)],
    m.mood && [`Stimmung ${m.mood}`, '', null],
  ]);
  const has = { depot: !!m.depot, orders: true, markt: !!(m.index || m.sectors?.length), why: !!m.why, morgen: !!m.tomorrow };
  tocBox(L, marks, [['depot', 'Dein Depot heute'], ['orders', 'Orders des Tages'], ['markt', 'Index und Branchen'], ['why', 'Kursursachen'], ['morgen', 'Morgen']].filter(([k]) => has[k]));

  if (m.depot) {
    const d = m.depot;
    L.section('depot', 'Dein Depot heute', `${d.n} Position${d.n === 1 ? '' : 'en'}${d.rank ? ` · Platz ${d.rank}${d.rankOf ? ` von ${d.rankOf}` : ''} in der Saison` : ''}`);
    L.heading(eur(d.equity), { f: F.d, size: z(16), keep: z(24) });
    L.para(`heute ${sgnEur(d.dayEur)} (${pct(d.dayPct)}) · seit Saisonstart ${pct(d.ret)} · Bargeld ${eur(d.cash)}`, { f: F.sb, size: z(7), color: dirColor(d.dayPct) });
    if (m.rows.length) L.barChart(m.rows.filter((r) => Number.isFinite(r.ch)).slice(0, 12).map((r) => ({ label: r.sym, v: r.ch })), { title: 'Tagesveränderung deiner Werte' });
    if (m.winners.length) {
      L.kicker('Gewinner des Tages', { color: C.up });
      for (const r of m.winners) L.row(`${r.sym}  ${r.name}`, pct(r.ch), { rc: dirColor(r.ch), lines: 2, sub: `${de(r.qty)} Stück zu ${de(r.px, 2)} € · Wert ${eur(r.value)}${Number.isFinite(r.dayEur) ? ` · heute ${sgnEur(r.dayEur)}` : ''}` });
    }
    if (m.losers.length) {
      L.kicker('Verlierer des Tages', { color: C.down });
      for (const r of m.losers) L.row(`${r.sym}  ${r.name}`, pct(r.ch), { rc: dirColor(r.ch), lines: 2, sub: `${de(r.qty)} Stück zu ${de(r.px, 2)} € · Wert ${eur(r.value)}${Number.isFinite(r.dayEur) ? ` · heute ${sgnEur(r.dayEur)}` : ''}` });
    }
    if (!m.rows.length) L.para('Noch keine Positionen im Depot.', { color: C.grey });
  }

  L.section('orders', 'Orders des Tages', m.orders.length ? `${m.orders.length} Ausführung${m.orders.length === 1 ? '' : 'en'}${Number.isFinite(m.openOrders) && m.openOrders ? ` · ${m.openOrders} offene Order${m.openOrders === 1 ? '' : 's'}` : ''}` : 'Heute keine Ausführungen');
  if (m.orders.length) {
    table(L, [{ label: 'Zeit', w: 0.8 }, { label: 'Art', w: 1.1 }, { label: 'Wert', w: 1.1 }, { label: 'Stück', w: 0.9, align: 'r' }, { label: 'Kurs', w: 1.1, align: 'r' }, { label: 'Ergebnis', w: 1.3, align: 'r' }],
      m.orders.map((o) => [o.when, o.side, { t: o.sym, b: true }, de(o.qty), de(o.px, 2), o.realized ? { t: sgnEur(o.realized), c: dirColor(o.realized) } : '–']));
  } else L.para('Keine Käufe oder Verkäufe heute. Ruhige Tage sind oft gute Tage – Gebühren sparen zählt auch.', { color: C.grey });

  if (has.markt) {
    L.section('markt', 'Index und Branchen', 'Schlussstände, Branchen im Durchschnitt ihrer Aktien');
    if (m.index) L.para(`${m.index.name} ${de(m.index.value)} Punkte, ${pct(m.index.change)}`, { f: F.sb, size: z(7.8), color: dirColor(m.index.change) });
    if (m.why?.contrib?.length) L.para(`Stärkste Beiträge zum Index: ${m.why.contrib.map((c) => `${c.name} ${pct(c.change, 1)}`).join(', ')}.`, { size: z(7.2), color: C.grey });
    if (m.sectors.length) L.barChart(m.sectors.map((s) => ({ label: s.label, v: s.v })), { title: 'Branchen heute' });
  }

  if (m.why) {
    const w = m.why;
    L.section('why', 'Warum sich die Kurse bewegten', 'Die wichtigsten Ursachen des Handelstags');
    if (w.text) L.para(w.text);
    for (const s of w.stocks) {
      // Überschrift nie allein am Spaltenende: Platz für den Vermerk und zwei Zeilen Text
      L.heading(`${s.name} ${pct(s.change)}`, { f: F.b, size: z(8), keep: z(s.mine ? 34 : 25), after: z(1.5) });
      if (s.mine) L.para(s.mine === 'Depot' ? 'in deinem Depot' : 'auf deiner Merkliste', { size: z(6.2), color: C.accent, after: z(1) });
      L.para(s.text);
    }
  }

  if (m.tomorrow) {
    const t = m.tomorrow;
    L.section('morgen', 'Morgen', `${t.label} – eigene Werte markiert`);
    if (!t.items.length) L.para('Keine Termine zu deinen Werten.', { color: C.grey });
    for (const it of t.items) L.row(`${it.when}  ${it.title}`, it.mine, { size: z(7.1), lf: F.r, rc: C.accent, sub: [it.kind, it.detail].filter(Boolean).join(' · ') });
    if (t.more) L.para(`und ${t.more} weitere Termine – im Spiel unter „Termine“`, { size: z(6.4), color: C.grey });
  }
  L.gapY(z(6));
  L.notes('Notizen für morgen', 4, { optional: true });
}

// ================================================================ Wochenbericht
export async function wochenberichtPdf(m, { dev = 'move' } = {}) {
  return make('wochenbericht', m, dev, { head: `Wochenbericht · KW ${m.week}`, titleSub: `KW ${m.week}`, cols: colsFor(dev, 1, 2), subject: `Woche ${m.week} für ${m.player}` }, drawWochenbericht);
}
const DEPOT_LINE = { color: '#1d4f91', grey: '#141414', width: 1.8 };
const INDEX_LINE = { color: '#8a5a14', grey: '#7a7a7a', width: 1.3, dash: [3, 2] };
const SECTOR_LINE = { color: '#5a8a3a', grey: '#a0a0a0', width: 1.1, dash: [1, 1.6] };
function drawWochenbericht(L, m, marks) {
  const z = (x) => L.z(x);
  L.newPage();
  titleBlock(L, { kicker: `Wochenbericht · Kalenderwoche ${m.week}${m.season ? ` · Saison ${m.season}` : ''}`, title: 'Wochenbericht', sub: `${m.range} · für ${m.player}` });
  strip(L, [
    m.depot && ['Depot', pct(m.depot.weekPct), dirColor(m.depot.weekPct)],
    Number.isFinite(m.index?.week) && [m.index.name, pct(m.index.week), dirColor(m.index.week)],
    m.ranking?.weekRank && [`Wochenplatz ${m.ranking.weekRank} von ${m.ranking.weekOf}`, '', null],
  ]);
  tocBox(L, marks, [['perf', 'Woche gegen den Index'], ['rank', 'Rangliste'], ['dec', 'Entscheidungen der Woche'], ['lesson', 'Lernimpuls'], ...(m.diary?.pages?.length ? [['notizen', 'Deine Woche in Notizen']] : [])]);

  L.section('perf', 'Woche gegen den Index', `${m.tradingDays} Handelstag${m.tradingDays === 1 ? '' : 'e'} · Veränderung seit Wochenbeginn`);
  if (m.depot) {
    L.heading(eur(m.depot.equity), { f: F.d, size: z(16), keep: z(24) });
    const diff = Number.isFinite(m.depot.weekPct) && Number.isFinite(m.index?.week) ? m.depot.weekPct - m.index.week : null;
    L.para(`Woche ${sgnEur(m.depot.weekEur)} (${pct(m.depot.weekPct)}) · seit Saisonstart ${pct(m.depot.ret)}`, { f: F.sb, size: z(7), color: dirColor(m.depot.weekPct) });
    // Vergleich mit dem Index in eigener Zeile und eigener Farbe (ein Gewinn kann schwächer als der Index sein)
    if (Number.isFinite(diff)) L.para(`${diff >= 0 ? 'Besser' : 'Schwächer'} als der ${m.index.name} um ${de(Math.abs(diff), 2)} Prozentpunkte`, { f: F.sb, size: z(7), color: dirColor(diff) });
  }
  const fmtP = (v) => `${v > 0 ? '+' : v < 0 ? MINUS : ''}${de(Math.abs(v), 1)} %`;
  if (!L.lineChart([{ label: 'Dein Depot', pts: m.chart.depot, ...DEPOT_LINE }, { label: m.index.name, pts: m.chart.index, ...INDEX_LINE }], { title: 'Diese Woche', yFmt: fmtP, zero: true, xLabels: ['Wochenstart', 'heute'] })) {
    L.para('Für das Diagramm fehlen noch Schlusskurse dieser Woche.', { color: C.grey, size: z(7) });
  }
  if (m.longer.days >= 3) L.lineChart([{ label: 'Dein Depot', pts: m.longer.depot, ...DEPOT_LINE }, { label: m.index.name, pts: m.longer.index, ...INDEX_LINE }], { title: `Letzte ${m.longer.days} Handelstage`, yFmt: fmtP, zero: true, xLabels: [`vor ${m.longer.days} Tagen`, 'heute'] });
  if (m.moves.length) L.barChart(m.moves, { title: 'Deine Werte in dieser Woche' });

  L.section('rank', 'Rangliste', 'Wochenwertung und Saison');
  if (m.ranking.weekRank) L.row('Dein Platz in der Wochenwertung', `${m.ranking.weekRank} / ${m.ranking.weekOf}`, { lf: F.r });
  if (m.depot?.rank) L.row('Dein Platz in der Saison', `${m.depot.rank} / ${m.depot.rankOf ?? '–'}`, { lf: F.r });
  if (!m.ranking.weekRank && !m.depot?.rank) L.para(`Du bist noch nicht in der Wertung${m.ranking.minTrades ? ` – sie beginnt ab ${m.ranking.minTrades} Trades (bisher ${m.ranking.trades})` : ''}.`, { color: C.grey });
  if (m.ranking.top.length) {
    L.kicker('Beste der Woche', { color: C.ink });
    m.ranking.top.forEach((r, i) => L.row(`${i + 1}.  ${r.name}`, pct(r.pct), { lf: r.me ? F.b : F.r, rc: dirColor(r.pct), lines: 2 }));
  }

  L.section('dec', 'Entscheidungen der Woche', m.trades.closed ? `${m.trades.closed} geschlossene Trades, ${m.trades.wins} mit Gewinn · realisiert ${sgnEur(m.trades.realized)}` : 'Keine geschlossenen Trades in dieser Woche');
  const decRow = (x) => L.row(`${x.sym}  ${x.name}`, sgnEur(x.pnl), { rc: dirColor(x.pnl), lines: 2, sub: `${x.when} · ${de(x.qty)} Stück${Number.isFinite(x.pct) ? ` · ${pct(x.pct, 1)} auf den Einsatz` : ''}${x.side === 'short' ? ' · Leerverkauf' : ''}` });
  if (m.trades.best.length) { L.kicker('Beste Entscheidungen', { color: C.up }); m.trades.best.forEach(decRow); }
  if (m.trades.worst.length) { L.kicker('Schlechteste Entscheidungen', { color: C.down }); m.trades.worst.forEach(decRow); }
  if (!m.trades.closed) L.para('Erst ein Verkauf macht aus einer Idee eine Entscheidung mit Ergebnis. Offene Positionen zählen hier noch nicht.', { color: C.grey });

  L.section('lesson', 'Lernimpuls vom Coach', 'Aus deinen Trades abgeleitet – keine Anlageberatung');
  if (m.lesson) {
    L.tintBox(() => {
      L.kicker(m.lesson.from, { color: C.accent, keep: z(20) });
      L.heading(m.lesson.title, { f: F.b, size: z(8.6), keep: z(12), after: z(2) });
      L.para(m.lesson.text, { after: 0 });
    });
  } else L.para('Diese Woche gibt es keinen besonderen Hinweis.', { color: C.grey });
  if (m.tip) { L.heading(m.tip.title, { f: F.b, size: z(8), keep: z(14), after: z(2) }); L.para(m.tip.text); }
  L.gapY(z(6));
  L.notes('Vorsätze für die nächste Woche', 5);
  // Tagebuchseiten der Woche (wochennotizen.js), nur wenn es welche gibt
  drawDiaryWeek(L, m);
}

// ================================================================ Analystenmappe
export async function mappePdf(m, { dev = 'move' } = {}) {
  // mit Ankreuzseite (m.form: {model, layout}, formulare.js): Formular-ID auf der Titelseite und in jeder Fußzeile
  const fid = m.form?.model?.id;
  return make('mappe', m, dev, { head: `Analystenmappe · ${m.head.name}`, titleSub: `${m.head.name} (${m.symbol}) · ${m.date}`, cols: 1, rail: (DEVICES[dev] ?? DEVICES.move).cols > 2 ? 0.3 : 0.32, subject: `Analystenmappe ${m.head.name} (${m.symbol})${fid ? ` · Formular ${fid}` : ''}`, ...(fid ? { foot: `Formular ${fid} · ${FOOT}` } : {}) }, drawMappe);
}
function drawMappe(L, m, marks) {
  const z = (x) => L.z(x);
  const h = m.head;
  L.newPage();
  titleBlock(L, { kicker: `Analystenmappe · ${h.sector}${h.index ? ` · ${h.index}` : ''}`, title: h.name, sub: `${h.symbol} · Stand ${m.date}, ${m.stand}${h.listed ? '' : ' · nicht mehr notiert'}`, right: m.form?.model?.id ? `Formular ${m.form.model.id}` : '' });
  strip(L, [
    [`Kurs ${num(h.last)} €`, Number.isFinite(h.change) ? pct(h.change) : '', dirColor(h.change)],
    Number.isFinite(h.mcap) && [`Börsenwert ${big(h.mcap)}`, '', null],
    h.rating && [`Bonität ${h.rating}${h.outlook ? ` (${h.outlook})` : ''}`, '', null],
  ]);
  if (m.position) L.para(`In deinem Depot: ${de(m.position.qty)} Stück, Einstand ${num(m.position.avg)} €${Number.isFinite(m.position.pnlPct) ? `, ${pct(m.position.pnlPct, 1)} seit Kauf` : ''}.`, { f: F.sb, size: z(7.2), color: dirColor(m.position.pnlPct) });
  tocBox(L, marks, [['portrait', 'Firmenporträt'], ['kurs', 'Kursverlauf'], ['bilanz', 'Bilanzverlauf'], ['kpi', 'Kennzahlen'], ['chronik', 'Chronik'], ['analysten', 'Analystenstimmen']]
    .filter(([k]) => k !== 'bilanz' || m.quarters.length).filter(([k]) => k !== 'chronik' || m.chronicle.length).filter(([k]) => k !== 'kpi' || m.kpi)
    .concat(m.form ? [['form', 'Zum Ankreuzen: Merkliste, Kursalarm, Ordermappe']] : []));

  L.section('portrait', 'Firmenporträt', [h.hq && `Sitz ${h.hq}`, h.founded && `gegründet ${h.founded}`, Number.isFinite(h.employees) && `${de(h.employees)} Beschäftigte`, h.founder && `Spielerfirma von ${h.founder}`].filter(Boolean).join(' · '));
  if (m.desc) L.para(m.desc);
  if (m.model) { L.kicker('Geschäftsmodell', { color: C.ink }); L.para(m.model); }
  if (m.products.length) { L.kicker('Produkte und Marken', { color: C.ink }); for (const x of m.products) L.para(`– ${x}`, { after: z(1.5) }); L.gapY(z(2)); }
  if (m.founding) { L.kicker('Geschichte', { color: C.ink }); L.para(m.founding); }
  if (m.milestones.length) for (const x of m.milestones) L.row(String(x.year), '', { size: z(7.1), sub: x.text, line: false });
  if (m.chances.length) { L.kicker('Chancen', { color: C.up }); for (const x of m.chances) L.para(`+ ${x}`, { after: z(2) }); }
  if (m.risks.length) { L.kicker('Risiken', { color: C.down }); for (const x of m.risks) L.para(`${MINUS} ${x}`, { after: z(2) }); }

  L.section('kurs', 'Kursverlauf', `${m.price.days} Handelstage, auf 100 gesetzt`);
  const ok = L.lineChart([
    { label: h.symbol, pts: m.price.stock, ...DEPOT_LINE },
    { label: m.price.indexName ?? 'Index', pts: m.price.index, ...INDEX_LINE },
    { label: 'Branche', pts: m.price.sector, ...SECTOR_LINE },
  ], { yFmt: (v) => de(v, 0), xLabels: [m.price.days ? `vor ${m.price.days} Tagen` : '', 'heute'] });
  if (!ok) L.para('Noch zu wenige Schlusskurse für ein Diagramm.', { color: C.grey });
  if (m.price.cmp.length) table(L, [{ label: 'Zeitraum', w: 1.4 }, { label: h.symbol, w: 1, align: 'r' }, { label: 'Index', w: 1, align: 'r' }, { label: 'Branche', w: 1, align: 'r' }],
    m.price.cmp.map((c) => [c.label, { t: pct(c.stock, 1), c: dirColor(c.stock), b: true }, { t: pct(c.index, 1), c: dirColor(c.index) }, { t: pct(c.sector, 1), c: dirColor(c.sector) }]));
  if (m.price.year) L.para(`Spanne im Spieljahr: ${num(m.price.year.low)} bis ${num(m.price.year.high)} €${Number.isFinite(m.price.vola) ? ` · Schwankung ${pctN(m.price.vola * 100, 0)} p. a.` : ''}`, { size: z(7), color: C.grey });

  if (m.quarters.length) {
    L.section('bilanz', 'Bilanzverlauf', 'Quartale in Mio. € · Gewinn je Aktie gegen die Erwartung');
    L.barChart(m.quarters.filter((q) => Number.isFinite(q.netIncome)).map((q) => ({ label: q.label, v: q.netIncome, text: mio(q.netIncome) })), { title: 'Ergebnis je Quartal' });
    table(L, [{ label: 'Quartal', w: 1.1 }, { label: 'Umsatz', w: 1.1, align: 'r' }, { label: 'Ergebnis', w: 1.1, align: 'r' }, { label: 'EPS', w: 0.9, align: 'r' }, { label: 'Erw.', w: 0.9, align: 'r' }],
      m.quarters.map((q) => [q.label, num(q.revenue, 0), { t: num(q.netIncome, 1), c: dirColor(q.netIncome) }, { t: num(q.eps, epsD(q.eps)), b: true }, { t: num(q.est, epsD(q.est)), c: q.eps >= q.est ? C.up : C.down }]));
    if (m.years.length) table(L, [{ label: 'Geschäftsjahr', w: 1.6 }, { label: 'Umsatz', w: 1, align: 'r' }, { label: 'Ergebnis', w: 1, align: 'r' }, { label: 'Marge', w: 0.9, align: 'r' }],
      m.years.map((y) => [y.label, num(y.revenue, 0), { t: num(y.netIncome, 1), c: dirColor(y.netIncome) }, Number.isFinite(y.margin) ? pctN(y.margin * 100) : '–']));
  }

  if (m.kpi) {
    const k = m.kpi;
    L.section('kpi', 'Kennzahlen', 'Stand heute, letzte vier Quartale');
    const rows = [
      ['Kurs-Gewinn-Verhältnis', Number.isFinite(k.pe) ? `${num(k.pe, 1)}${Number.isFinite(k.sectorPe) ? ` (Branche ${num(k.sectorPe, 0)})` : ''}` : '–'],
      ['Gewinn je Aktie (4 Quartale)', Number.isFinite(k.epsTTM) ? `${num(k.epsTTM, epsD(k.epsTTM))} €` : '–'],
      [k.revLabel ?? 'Umsatz', Number.isFinite(k.revenueTTM) ? mio(k.revenueTTM, 0) : '–'],
      ['Nettomarge', Number.isFinite(k.margin) ? pctN(k.margin * 100) : '–'],
      ['Wachstum (Erwartung)', Number.isFinite(k.growth) ? pctN(k.growth * 100) : '–'],
      ['Dividendenrendite', Number.isFinite(k.divYield) ? pctN(k.divYield * 100) : '–'],
      ['Ausschüttungsquote', Number.isFinite(k.payout) ? pctN(k.payout * 100, 0) : '–'],
      ['Eigenkapitalquote', Number.isFinite(k.eqRatio) ? pctN(k.eqRatio * 100) : '–'],
      ['Nettoschulden / EBITDA', Number.isFinite(k.lev) && !k.bank ? (k.lev <= 0.05 ? 'keine' : num(k.lev, 1)) : '–'],
      ['Nächste Quartalszahlen', Number.isFinite(k.nextEarningsIn) ? (k.nextEarningsIn <= 0 ? 'heute' : `in ${k.nextEarningsIn} Handelstag${k.nextEarningsIn === 1 ? '' : 'en'}`) : '–'],
    ];
    for (const [a, b] of rows) L.row(a, b, { lf: F.r, size: z(7.2) });
    if (k.streak) L.para(k.streak, { size: z(6.8), color: C.grey });
  }

  if (m.chronicle.length) {
    L.section('chronik', 'Chronik', 'Was in dieser Firma geschah – neueste zuerst');
    for (const c of m.chronicle) L.row(c.title, '', { size: z(7.1), lf: F.sb, sub: [c.when, c.text].filter(Boolean).join(' · ') });
  }

  L.section('analysten', 'Analystenstimmen', 'Fiktive Häuser Wiboriens – keine Anlageberatung');
  if (m.analysts) {
    const a = m.analysts;
    L.barChart([{ label: 'Kaufen', v: a.buy, text: String(a.buy) }, { label: 'Halten', v: a.hold, text: String(a.hold) }, { label: 'Verkaufen', v: -a.sell, text: String(a.sell) }].filter((r) => r.v !== 0), { title: 'Einstufungen' });
    L.para(`Kursziel im Mittel ${num(a.target)} € (Spanne ${num(a.low)} bis ${num(a.high)} €)${Number.isFinite(h.last) && a.target ? `, ${pct((a.target / h.last - 1) * 100, 1)} zum aktuellen Kurs` : ''}.`, { f: F.sb, size: z(7.2) });
    table(L, [{ label: 'Haus', w: 2.2 }, { label: 'Urteil', w: 1.1 }, { label: 'Ziel', w: 1, align: 'r' }], a.ratings.map((r) => [r.firm, { t: r.rating, c: r.rating === 'Kaufen' ? C.up : r.rating === 'Verkaufen' ? C.down : C.ink, b: true }, `${num(r.target)} €`]));
  } else L.para('Für diese Aktie liegen keine Einstufungen vor.', { color: C.grey });
  if (m.fazit) { L.kicker('Fazit', { color: C.ink }); L.para(m.fazit); }
  if (m.analyses.length) {
    L.kicker('Analysen von Spielern', { color: C.ink });
    for (const x of m.analyses) L.para(`${x.dir === 'up' ? 'steigend' : x.dir === 'down' ? 'fallend' : 'neutral'}: ${x.text}`, { size: z(7.3) });
  }
  if (m.peers.length) {
    L.kicker('Wettbewerber', { color: C.ink });
    table(L, [{ label: 'Firma', w: 2.1 }, { label: 'KGV', w: 0.7, align: 'r' }, { label: 'Börsenwert', w: 1.3, align: 'r' }], m.peers.map((x) => [`${x.symbol} ${x.name}`, num(x.pe, 1), big(x.mcap)]));
  }
  if (m.news.length) {
    L.kicker('Meldungen', { color: C.ink });
    for (const n of m.news) L.para(`${n.when ? `${n.when} – ` : ''}${n.title}`, { size: z(7.2), after: z(3) });
  }
  L.gapY(z(6));
  L.notes('Eigene Einschätzung', 6);
  if (m.form) appendMappeCheck(L, m.form);
}

// ================================================================ Börsenprospekt
export async function prospektPdf(m, { dev = 'move' } = {}) {
  return make('prospekt', m, dev, { head: `Börsenprospekt · ${m.company.name}`, titleSub: `${m.company.name} (${m.symbol})`, cols: colsFor(dev), subject: `Wertpapierprospekt zum Börsengang von ${m.company.name}` }, drawProspekt);
}
function drawProspekt(L, m, marks) {
  const z = (x) => L.z(x);
  const c = m.company, o = m.offer;
  L.newPage();
  titleBlock(L, { kicker: `Börsenprospekt zum Börsengang · ${c.sector}`, title: c.name, sub: `${c.symbol} · Zeichnungsfrist bis ${o.closeWhen}${m.firm ? ' · Spielerfirma' : ''}` });
  strip(L, [[`Preisspanne ${num(o.lo)} bis ${num(o.hi)} €`, '', null], [`${de(o.offered)} Aktien`, '', null], [`noch ${o.daysLeft} Handelstag${o.daysLeft === 1 ? '' : 'e'}`, '', C.accent]]);
  tocBox(L, marks, [['angebot', 'Das Angebot'], ['geschaeft', 'Geschäftsmodell'], ['mittel', 'Mittelverwendung'], ['risiken', 'Chancen und Risiken'], ['zeichnen', 'So zeichnest du']]);

  L.section('angebot', 'Das Angebot auf einen Blick', 'Angaben aus dem Spiel – fiktives Unternehmen');
  const rows = [
    ['Preisspanne', `${num(o.lo)} bis ${num(o.hi)} €`],
    ['Angebotene Aktien', de(o.offered)],
    ['Aktien insgesamt', de(o.totalShares)],
    ['Streubesitz nach dem Börsengang', pctN(o.float, 0)],
    ['Emissionsvolumen', `${big(o.volLo)} bis ${big(o.volHi)}`],
    ['Ende der Zeichnungsfrist', o.closeWhen],
    ['Erwartetes Wachstum', Number.isFinite(o.growth) ? pctN(o.growth * 100, 0) : '–'],
    ['Dividendenpolitik', o.payout > 0 ? `etwa ${pctN(o.payout * 100, 0)} des Gewinns` : 'zunächst keine Ausschüttung'],
    ['Bisher gezeichnet von', `${o.subscribers} Spieler${o.subscribers === 1 ? '' : 'n'}`],
  ];
  if (o.mine) rows.push(['Deine Zeichnung', `${de(o.mine)} Aktien`]);
  for (const [a, b] of rows) L.row(a, b, { lf: F.r, size: z(7.2) });
  if (m.facts) {
    L.kicker('Zahlen der Spielerfirma', { color: C.ink });
    L.row('Eigenkapital', mio(m.facts.equity, 0), { lf: F.r }); L.row('Kasse', mio(m.facts.cash, 0), { lf: F.r }); L.row('Schulden', mio(m.facts.debt, 0), { lf: F.r }); L.row('Bonität', m.facts.rating ?? '–', { lf: F.r });
  }

  L.section('geschaeft', 'Geschäftsmodell', [c.hq && `Sitz ${c.hq}`, c.founded && `gegründet ${c.founded}`, Number.isFinite(c.employees) && `${de(c.employees)} Beschäftigte`].filter(Boolean).join(' · '));
  if (m.desc) L.para(m.desc);
  if (m.model) L.para(m.model);
  if (m.products.length) { L.kicker('Produkte und Marken', { color: C.ink }); for (const x of m.products) L.para(`– ${x}`, { after: z(1.5) }); }
  if (m.founding) { L.kicker('Geschichte', { color: C.ink }); L.para(m.founding); }
  for (const x of m.milestones) L.row(String(x.year), '', { size: z(7.1), sub: x.text, line: false });

  L.section('mittel', 'Mittelverwendung', 'Wofür der Erlös gedacht ist');
  if (m.uses.length) L.barChart(m.uses.map((u) => ({ label: u.label, v: u.pct, text: `${u.pct} %` })), { title: 'Anteil am Erlös' });
  for (const u of m.uses) L.row(u.label, '', { lf: F.sb, sub: u.text });
  if (m.prospectusText) L.para(m.prospectusText, { size: z(7.4), color: C.grey });

  L.section('risiken', 'Chancen und Risiken', 'Bitte vor dem Zeichnen lesen');
  if (m.chances.length) { L.kicker('Chancen', { color: C.up }); for (const x of m.chances) L.para(`+ ${x}`, { after: z(2) }); }
  L.kicker('Risiken', { color: C.down });
  for (const x of m.risks) L.para(`${MINUS} ${x}`, { after: z(2) });

  L.section('zeichnen', 'So zeichnest du', 'Im Spiel unter „Termine“ bzw. „Börsengänge“');
  L.para(`Du gibst eine Stückzahl an. Bis zum Ende der Zeichnungsfrist wird der Höchstbetrag (${num(o.hi)} € je Aktie) als Kaufkraft reserviert. Der Ausgabepreis richtet sich nach der Nachfrage; die Erstnotiz folgt in der Eröffnungsauktion.`);
  L.gapY(z(4));
  L.notes('Notizen zur Zeichnung', 5);
}

// ================================================================ Hauptversammlung
export async function hvPdf(m, { dev = 'move' } = {}) {
  return make('hv', m, dev, { head: `Hauptversammlung · ${m.company.name}`, titleSub: `${m.company.name} (${m.symbol})`, cols: colsFor(dev), subject: `Einladung zur Hauptversammlung der ${m.company.name}` }, drawHv);
}
function drawHv(L, m, marks) {
  const z = (x) => L.z(x);
  const c = m.company;
  L.newPage();
  titleBlock(L, { kicker: `Einladung zur Hauptversammlung · ${c.sector}`, title: c.name, sub: `${c.symbol} · Abstimmung bis ${m.endsAt}` });
  L.para(`Sehr geehrte Aktionärin, sehr geehrter Aktionär, der Vorstand der ${c.name} lädt zur ordentlichen Hauptversammlung ein. Abgestimmt wird im Spiel bis ${m.endsAt}.${m.cutAt ? ` Gegenanträge, Stimmpakte und der Stichtag für Vollmachten enden ${m.cutAt}.` : ''}`);
  if (m.qty) L.para(`Du hältst ${de(m.qty)} Aktien und stimmst mit ${de(m.qty)} Stimmen ab. Gezählt wird der kleinere Bestand aus Stimmabgabe und Versammlungsende.`, { f: F.sb, size: z(7.4) });
  tocBox(L, marks, [['top', 'Tagesordnung'], ['weisung', 'Deine Weisungen'], ['ablauf', 'Ablauf']]);

  L.section('top', 'Tagesordnung', `${m.items.length} Punkt${m.items.length === 1 ? '' : 'e'} zur Abstimmung`);
  for (const it of m.items) {
    // ein Tagesordnungspunkt bleibt zusammen, wenn er in eine Spalte passt
    // ein Tagesordnungspunkt bleibt zusammen, wenn er in eine Spalte passt und dafür nicht viel Platz frei bliebe;
    // sonst beginnt er hier (Dachzeile und Titel halten ihren Text bei sich)
    const fill = () => drawTop(L, m, it);
    L.keepTogether(L.boxHeight(fill) - L.z(10), 0.25);
    fill();
  }

  L.section('weisung', 'Deine Weisungen', 'Zum Ankreuzen mit dem Stift – abgestimmt wird im Spiel');
  for (const it of m.items) {
    // Titel und Kästchen zusammen in einer Spalte
    const fill = () => { L.para(`${it.n}. ${it.title}`, { f: F.sb, size: z(7.6), after: z(2.5) }); ballot(L, ['Ja', 'Nein', 'Enthaltung'], it.mine); };
    L.need(L.boxHeight(fill) - L.z(10));
    fill();
  }

  L.section('ablauf', 'Ablauf', 'So läuft die Hauptversammlung im Spiel');
  L.para('Abstimmen dürfen alle, die die Aktie im Hauptdepot halten. Neben den Spielern stimmen Rivalen und institutionelle Anleger ab; sind sich die Spieler einig, können sie die Fonds überstimmen. Das Ergebnis steht zum Versammlungsende fest und fließt in die Eröffnungsauktion ein.');
  L.para('Im Spiel: Termine → Hauptversammlungen → Abstimmen. Dort gibt es auch Vollmachten, Gegenanträge und Stimmpakte.', { color: C.grey });
  L.gapY(z(4));
  L.notes('Notizen', 4, { optional: true });
}

function drawTop(L, m, it) {
  const z = (x) => L.z(x);
  L.kicker(`Tagesordnungspunkt ${it.n}${it.counter ? ' · Gegenantrag' : ''}`, { keep: z(40) });
  L.heading(it.title, { f: F.d, size: z(10), keep: z(26) });
  if (it.desc) L.para(it.desc);
  if (it.advice) L.row(m.advisor ? `Empfehlung ${m.advisor}` : 'Empfehlung der Stimmrechtsberatung', it.advice, { lf: F.r, size: z(7) });
  if (it.avw) L.row(`Leitlinie ${m.avw || 'Aktionärsvereinigung'}`, it.avw, { lf: F.r, size: z(7), sub: it.avwWhy });
  if (Number.isFinite(it.p)) L.row('Markterwartung: Annahme', `${it.p} %`, { lf: F.r, size: z(7) });
  if (it.mine) L.para(`Deine Stimme im Spiel: ${it.mine}`, { f: F.sb, size: z(7), color: C.accent });
  L.gapY(z(4));
}

// ================================================================ Vorstandsmappe
export async function vorstandPdf(m, { dev = 'move' } = {}) {
  return make('vorstand', m, dev, { head: `Vorstandsmappe · ${m.firm.name}`, titleSub: `${m.firm.name} · ${m.report?.kind ?? ''}`, cols: colsFor(dev), subject: `Vorstandsmappe ${m.firm.name} – vertraulich für die Gründergruppe` }, drawVorstand);
}
function drawVorstand(L, m, marks) {
  const z = (x) => L.z(x);
  const f = m.firm;
  L.newPage();
  titleBlock(L, { kicker: `Vorstandsmappe · vertraulich · ${f.sector}`, title: f.name, sub: `${m.report?.kind ?? 'Lage'} · ${m.date} · ${f.status}` });
  strip(L, [
    m.listed && [`Kurs ${num(m.listed.last)} €`, '', null],
    f.rating && [`Bonität ${f.rating}`, '', null],
    Number.isFinite(f.nextReportIn) && [`Nächster Bericht in ${f.nextReportIn} Tag${f.nextReportIn === 1 ? '' : 'en'}`, '', null],
  ]);
  tocBox(L, marks, [['zahlen', 'Zahlen'], ['bruecke', 'Gewinnbrücke'], ['kasse', 'Kasse'], ['termine', 'Termine und Aufgaben'], ['gruppe', 'Gründergruppe'], ['tages', 'Tageszahlen']].filter(([k]) => (k !== 'bruecke' || m.bridge) && (k !== 'kasse' || m.cash) && (k !== 'tages' || m.daily)));

  L.section('zahlen', 'Zahlen', m.report ? `${m.report.kind} vom Handelstag ${m.report.day}` : 'Lage der Firma');
  if (m.report) {
    const r = m.report;
    if (Number.isFinite(r.revenue)) L.row(r.kind === 'Quartalsbericht' ? 'Umsatz im Quartal' : 'Umsatz bisher im Quartal', mio(r.revenue), { lf: F.r });
    if (Number.isFinite(r.revQ) && r.kind !== 'Quartalsbericht') L.row('Hochrechnung Quartalsumsatz', mio(r.revQ), { lf: F.r });
    if (Number.isFinite(r.E)) L.row(r.kind === 'Quartalsbericht' ? 'Operatives Ergebnis' : 'Erwartetes Quartalsergebnis', big(r.E), { lf: F.r, rc: dirColor(r.E) });
    if (Number.isFinite(r.proj)) L.row('Hochrechnung gegen Erwartung', pct(r.proj * 100, 1), { lf: F.r, rc: dirColor(r.proj) });
    if (Number.isFinite(r.cash)) L.row('Kasse', big(r.cash), { lf: F.r });
    if (Number.isFinite(r.eq)) L.row('Eigenkapital', big(r.eq), { lf: F.r });
    if (Number.isFinite(r.mood)) L.row('Stimmung der Belegschaft', `${de(r.mood, 0)} von 100`, { lf: F.r });
  }
  if (m.quarters.length) {
    L.barChart(m.quarters.filter((q) => Number.isFinite(q.profit)).map((q) => ({ label: q.label, v: q.profit, text: big(q.profit) })), { title: 'Ergebnis je Quartal' });
    table(L, [{ label: 'Quartal', w: 1.1 }, { label: 'Umsatz Mio.', w: 1.1, align: 'r' }, { label: 'Operativ', w: 1.2, align: 'r' }, { label: 'Sonder', w: 1.1, align: 'r' }],
      m.quarters.map((q) => [q.label, num(q.revenue, 1), { t: big(q.op), c: dirColor(q.op) }, Number.isFinite(q.sp) ? { t: big(q.sp), c: dirColor(q.sp) } : '–']));
  }
  if (m.balance) {
    L.kicker('Bilanz', { color: C.ink });
    L.row('Eigenkapital', big(m.balance.equity), { lf: F.r });
    if (Number.isFinite(m.balance.debt)) L.row('Schulden', big(m.balance.debt), { lf: F.r });
    if (Number.isFinite(m.balance.lev)) L.row('Nettoschulden / EBITDA', num(m.balance.lev, 1), { lf: F.r });
  }
  if (m.credibility?.text) L.para(`Glaubwürdigkeit: ${m.credibility.text}`, { size: z(7.2), color: C.grey });

  if (m.bridge) {
    const b = m.bridge;
    L.section('bruecke', 'Gewinnbrücke', `${b.prevLabel} → ${b.label}`);
    L.row(`Ergebnis ${b.prevLabel}`, big(b.from), { lf: F.sb });
    if (b.rows.length) L.barChart(b.rows.map((r) => ({ label: r.label, v: r.v, text: bigS(r.v) })));
    L.row(`Ergebnis ${b.label}`, big(b.to), { lf: F.sb, rc: dirColor(b.to - b.from) });
    if (b.letter) { L.kicker('Brief des Vorstands', { color: C.ink }); L.para(b.letter); }
  }

  if (m.cash) {
    L.section('kasse', 'Kasse', 'Geldfluss seit dem letzten Bericht');
    if (Number.isFinite(m.cash.since)) L.row('Anfangsstand', big(m.cash.since), { lf: F.r });
    for (const r of m.cash.rows) L.row(r.label, bigS(r.v), { lf: F.r, rc: dirColor(r.v) });
    L.row('Heute', big(m.cash.now), { lf: F.sb });
  }

  L.section('termine', 'Termine und Aufgaben', 'Als Nächstes in deiner Firma');
  for (const x of m.cal) L.row(x.title, x.in <= 0 ? 'heute' : `in ${x.in} T.`, { lf: F.r, size: z(7.1), rc: x.level === 'warn' ? C.down : C.ink, sub: x.detail });
  if (m.todo.length) { L.kicker('Offen', { color: C.accent }); for (const x of m.todo) L.row(x.title, '', { lf: F.sb, size: z(7.1), sub: x.detail }); }
  if (!m.cal.length && !m.todo.length) L.para('Keine Fristen in Sicht.', { color: C.grey });

  L.section('gruppe', 'Gründergruppe', `Gegründet von ${f.founder}`);
  for (const h of m.holders) L.row(`${h.name}${h.me ? ' (du)' : ''}`, `${de(h.pct, 1)} %`, { lf: h.me ? F.sb : F.r, sub: h.role });
  if (m.decisions.length) { L.kicker('Letzte Beschlüsse', { color: C.ink }); for (const d of m.decisions) L.para(d.text, { size: z(7.2), after: z(2.5) }); }
  if (m.daily) drawTageszahlen(L, m.daily);
  L.gapY(z(6));
  L.notes('Notizen zur Vorstandssitzung', 6);
}

// ---------------------------------------------------------------- Vorstandsmappe: Tageszahlen
// E-Ink: nur Graustufen; Vorzeichen und Wörter („besser“, „schwächer“) statt Grün und Rot, Balken mit Muster (Umsatz voll,
// Kosten schraffiert), Marken für Beschlüsse und Quartalsberichte mit Legende.
const LVL = { warn: 'Warnung', hint: 'Hinweis', idea: 'Idee' };
const sh = (v, total) => (total > 0 && Number.isFinite(v) ? ` (${de((v / total) * 100, 0)} %)` : '');
const per100 = (x) => (Number.isFinite(x) ? `${num(x * 100, 1)} €` : '–');
const vsPct = (cur, ref) => (Number.isFinite(cur) && Number.isFinite(ref) && ref ? pct((cur / Math.abs(ref) - Math.sign(ref)) * 100, 1) : '');
function drawTageszahlen(L, d) {
  const z = (x) => L.z(x);
  const t = d.today, q = d.quarter;
  const K = d.kindLabel || 'Umsatz';
  // eigene Seite – außer die laufende ist noch kaum gefüllt (sonst bliebe sie halb leer)
  if (L.col > 0 || (L.y - L.M) / (L.bottom - L.M) > 0.5) L.newPage();
  L.section('tages', 'Tageszahlen', `${t.fresh ? 'Heute' : `Handelstag ${t.d}`} · Quartal ${q.label}, Tag ${q.n} von ${q.per} · bis zum Bericht vorläufig`);
  L.para(`Vertraulich: nur für die Gründergruppe.${d.insider ? ' Für eine notierte Firma ist das Insiderwissen – öffentlich sind nur die berichteten Quartale.' : ' Öffentlich sind nur die berichteten Quartale.'}`, { size: z(6.6), color: C.grey });

  L.kicker('Heute in Zahlen', { color: C.ink });
  L.row(K, big(t.income), { lf: F.r, sub: Number.isFinite(d.prev?.perDayU) && d.prev.perDayU ? `${vsPct(t.u, d.prev.perDayU)} gegenüber ${d.prev.label} je Tag` : '' });
  L.row('Kosten', big(t.cost), { lf: F.r, sub: t.b < 0 ? `davon Buchungen ${big(-t.b)}` : 'nur laufende Kosten' });
  L.row('Ergebnis', bigS(t.res), { lf: F.sb, sub: `operativ ${bigS(t.o)}${t.b ? ` · Sondereffekte ${bigS(t.b)}` : ''}` });
  L.row('Kassenwirkung heute', bigS(t.b ?? 0), { lf: F.r, sub: `Buchungen gehen sofort in die Kasse, das operative Ergebnis mit dem Bericht.${Number.isFinite(t.cash) ? ` Kasse jetzt ${big(t.cash)}.` : ''}` });

  L.kicker(`${K} nach Herkunft`, { color: C.ink });
  for (const r of t.rev) L.row(r.label, `${big(r.v)}${sh(r.v, t.u)}`, { lf: F.r, size: z(7.1) });
  if (t.of.length) L.para(`davon ${t.of.map((x) => `${x.label} ${big(x.v)}`).join(' · ')}`, { size: z(6.6), color: C.grey });
  L.kicker('Kosten nach Art', { color: C.ink });
  for (const r of t.costs) L.row(r.label, `${big(r.v)}${sh(r.v, t.costTotal)}`, { lf: F.r, size: z(7.1) });
  L.row(`Summe (${K} minus operatives Ergebnis)`, big(t.costTotal), { lf: F.sb, size: z(7.1) });
  if (t.k.length) { L.kicker('Heute gebucht (Sondereffekte)', { color: C.ink }); for (const r of t.k) L.row(r.label, bigS(r.v), { lf: F.r, size: z(7.1) }); }

  dayBars(L, d);

  L.kicker('Gegen den Plan', { color: C.ink, keep: z(30) });
  if (q.plan) {
    L.row(`${K} bis heute`, big(q.u), { lf: F.r, sub: `Plan ${big(q.plan.uToDate)} · ${vsPct(q.u, q.plan.uToDate) || '–'}` });
    L.row('Operatives Ergebnis bis heute', big(q.o), { lf: F.r, sub: `Plan ${big(q.plan.oToDate)} · ${vsPct(q.o, q.plan.oToDate) || '–'}` });
    L.para(`Plan: die Erwartung des Vorstands zu Quartalsbeginn, gleichmäßig auf die ${q.per} Tage verteilt.${Number.isFinite(q.cons) ? ` Erwartung der Analysten fürs ganze Quartal: ${big(q.cons)}.` : ''}`, { size: z(6.6), color: C.grey });
  } else L.para('Der Plan steht ab dem ersten vollen Quartal mit Tageszahlen.', { size: z(7), color: C.grey });
  if (d.ratios && d.bench) {
    L.kicker(`Je 100 € ${K} gegen die Branche`, { color: C.ink, keep: z(30) });
    for (const [label, k, hi] of [['Gewinn nach Steuern', 'net', true], ['Betriebskosten', 'opex', false], ['Abschreibungen', 'da', false], ['Zinsen', 'zins', false]]) {
      const o = d.ratios[k], b = d.bench[k];
      const word = Number.isFinite(o) && Number.isFinite(b) ? (Math.abs(o - b) < 0.0005 ? 'wie die Branche' : (hi ? o > b : o < b) ? 'besser' : 'schwächer') : '';
      L.row(label, per100(o), { lf: F.r, size: z(7.1), sub: `Branche ${per100(b)}${word ? ` · ${word}` : ''}` });
    }
    L.para(`Branche: ${d.sectorName || 'eure Branche'}, Mittel von ${d.bench.n} ${d.bench.n === 1 ? 'Firma' : 'Firmen'} mit ihrem letzten Quartal.`, { size: z(6.6), color: C.grey });
  }

  L.kicker('Wo gegensteuern?', { color: C.ink, keep: z(30) });
  if (!d.hints.length) L.para('Kein Posten fällt gerade auf.', { size: z(7.2), color: C.grey });
  for (const h of d.hints) {
    L.heading(`${LVL[h.lvl] ?? 'Hinweis'}: ${h.title}`, { f: F.b, size: z(7.8), keep: z(18), after: z(1.5) });
    if (Number.isFinite(h.gain) && h.gain > 0) L.para(`Wirkung etwa ${bigS(h.gain)} je Quartal${h.sheet ? ' · Hebel auf dem Beschlussbogen' : ''}`, { f: F.sb, size: z(6.8), after: z(1.5) });
    else if (h.sheet) L.para('Hebel auf dem Beschlussbogen', { f: F.sb, size: z(6.8), after: z(1.5) });
    L.para(h.text, { size: z(7.2) });
  }

  if (q.proj) {
    const p = q.proj, pv = d.prev;
    L.kicker('Hochrechnung fürs Quartal', { color: C.ink, keep: z(30) });
    L.row(K, big(p.u), { lf: F.r, sub: pv && Number.isFinite(pv.u) ? `${pv.label}: ${big(pv.u)}` : '' });
    L.row('Operatives Ergebnis', big(p.o), { lf: F.r, sub: pv && Number.isFinite(pv.o) ? `${pv.label}: ${big(pv.o)}` : '' });
    L.row('Sondereffekte', bigS(p.b), { lf: F.r, sub: `bisher ${bigS(q.b)}${p.energy ? ` · Energie ${bigS(p.energy)}` : ''}` });
    L.row('Quartalsergebnis', bigS(p.res), { lf: F.sb, sub: pv && Number.isFinite(pv.o) ? `${pv.label}: ${bigS(pv.o + (pv.sp ?? 0))}` : '' });
    L.para(`Bisher plus ${q.left} weitere${q.left === 1 ? 'r Tag' : ' Tage'} wie heute${Number.isFinite(p.known) ? `; die Abweichung des Quartals steht schon fest (${pct(p.known * 100, 0)} gegenüber der Erwartung)` : ''}. Weitere Buchungen und die Überraschung der Zahlen können das Ergebnis noch verschieben.`, { size: z(6.6), color: C.grey });
  }
}

/** 30 Tage: je Tag zwei Balken (Erträge voll, Kosten schraffiert), Marken für Beschlüsse und Berichte; atomar */
function dayBars(L, d) {
  const z = (x) => L.z(x);
  const hist = d.hist ?? [];
  const K = d.kindLabel || 'Umsatz';
  if (hist.length < 2) { L.para('Der Verlauf füllt sich mit jedem Handelstag.', { size: z(7), color: C.grey }); return; }
  const ts = z(6.2), ls = z(5.6);
  const h = Math.min(L.colW * 0.5, z(110));
  const legend = [['u', K], ['c', 'Kosten'], ['dec', 'Beschluss'], ['rep', 'Quartalsbericht'], ['pre', 'vorläufig']];
  const legendH = Math.ceil(legend.length / 2) * ls * 1.6;
  L.need(ts * 1.6 + h + ls * 1.8 + legendH + z(16));
  const x = L.x(), w = L.colW;
  let y = L.y;
  L.text(`VERLAUF DER LETZTEN ${hist.length} HANDELSTAGE`, x, y, F.b, ts, C.ink, { characterSpacing: 0.4 });
  y += ts * 1.6;
  const max = Math.max(1, ...hist.map((r) => Math.max(r.income ?? 0, r.cost ?? 0)));
  const labW = Math.max(...[0, max / 2, max].map((v) => L.width(big(v), F.r, ls))) + z(3);
  const px = x + labW, pw = w - labW, top = y + ls * 0.6, ph = h - ls * 0.6, base = top + ph;
  const Y = (v) => base - (Math.max(0, v) / max) * (ph - z(4));
  const slot = pw / hist.length, bw = Math.max(0.6, slot * 0.36);
  if (!L.dry) {
    const doc = L.doc;
    for (const v of [0, max / 2, max]) {
      const yy = Y(v);
      doc.save().moveTo(px, yy).lineTo(px + pw, yy).lineWidth(0.3).strokeColor('#c8c8c8').stroke().restore();
      L.text(big(v), x, yy - ls * 0.55, F.r, ls, C.grey, { features: ['tnum'] });
    }
    hist.forEach((r, i) => {
      const sx = px + i * slot;
      if (r.rep) doc.save().moveTo(sx + 0.3, top).lineTo(sx + 0.3, base).lineWidth(0.6).dash(1, { space: 1.2 }).strokeColor(C.ink).stroke().undash().restore();
      const yu = Y(r.income ?? 0), yc = Y(r.cost ?? 0);
      // Erträge: voll dunkel; Kosten: hell mit Schraffur und Rand
      doc.save().rect(sx + slot * 0.1, yu, bw, base - yu).fillColor('#2b2b2b').fill().restore();
      const cx = sx + slot * 0.1 + bw + slot * 0.06;
      doc.save().rect(cx, yc, bw, base - yc).fillColor('#e2e2e2').fill().restore();
      doc.save().rect(cx, yc, bw, base - yc).clip();
      for (let k = yc - bw; k < base; k += 1.8) doc.moveTo(cx, k + bw).lineTo(cx + bw, k);
      doc.lineWidth(0.35).strokeColor('#4a4a4a').stroke().restore();
      doc.save().rect(cx, yc, bw, base - yc).lineWidth(0.4).strokeColor(C.ink).stroke().restore();
      if (r.dec) doc.save().moveTo(sx + slot / 2 - z(2), top - z(0.5)).lineTo(sx + slot / 2 + z(2), top - z(0.5)).lineTo(sx + slot / 2, top + z(3)).closePath().fillColor(C.ink).fill().restore();
      if (!r.fin) doc.save().moveTo(sx, base + z(2)).lineTo(sx + slot, base + z(2)).lineWidth(1.1).dash(1.4, { space: 1 }).strokeColor(C.grey).stroke().undash().restore();
    });
    doc.save().moveTo(px, base).lineTo(px + pw, base).lineWidth(0.6).strokeColor(C.ink).stroke().restore();
  }
  y = base + z(4);
  const a = `Tag ${hist[0].d}`, b = hist.at(-1).d === d.day ? 'heute' : `Tag ${hist.at(-1).d}`;
  L.text(a, px, y, F.r, ls, C.grey);
  L.text(b, px + pw - L.width(b, F.r, ls), y, F.r, ls, C.grey);
  y += ls * 1.8;
  const cw2 = w / 2;
  legend.forEach(([k, label], i) => {
    const lx = x + (i % 2) * cw2, ly = y + Math.floor(i / 2) * ls * 1.6, sw = z(10);
    if (!L.dry) {
      const doc = L.doc, my = ly + ls * 0.5;
      if (k === 'u') doc.save().rect(lx, ly, sw, ls).fillColor('#2b2b2b').fill().restore();
      if (k === 'c') {
        doc.save().rect(lx, ly, sw, ls).fillColor('#e2e2e2').fill().restore();
        doc.save().rect(lx, ly, sw, ls).clip();
        for (let q = -ls; q < sw; q += 1.8) doc.moveTo(lx + q, ly + ls).lineTo(lx + q + ls, ly);
        doc.lineWidth(0.35).strokeColor('#4a4a4a').stroke().restore();
        doc.save().rect(lx, ly, sw, ls).lineWidth(0.4).strokeColor(C.ink).stroke().restore();
      }
      if (k === 'dec') doc.save().moveTo(lx + sw / 2 - z(2), ly).lineTo(lx + sw / 2 + z(2), ly).lineTo(lx + sw / 2, ly + z(3.5)).closePath().fillColor(C.ink).fill().restore();
      if (k === 'rep') doc.save().moveTo(lx + sw / 2, ly - z(0.5)).lineTo(lx + sw / 2, ly + ls + z(0.5)).lineWidth(0.6).dash(1, { space: 1.2 }).strokeColor(C.ink).stroke().undash().restore();
      if (k === 'pre') doc.save().moveTo(lx, my).lineTo(lx + sw, my).lineWidth(1.1).dash(1.4, { space: 1 }).strokeColor(C.grey).stroke().undash().restore();
    }
    L.text(label, lx + sw + z(3), ly, F.r, ls, C.ink);
  });
  L.y = y + legendH + z(3);
  const sumU = hist.reduce((s2, r) => s2 + (r.income ?? 0), 0), sumC = hist.reduce((s2, r) => s2 + (r.cost ?? 0), 0);
  // nur die letzten Entscheidungen ausschreiben, die übrigen zählen (die Liste kann lang werden)
  const dec = d.dec.slice(0, 3).map((x) => `Tag ${x.d} ${x.text}`).join('; ');
  const more = d.dec.length > 3 ? ` und ${d.dec.length - 3} weitere` : '';
  L.para(`Zusammen ${K} ${big(sumU)} gegen Kosten ${big(sumC)} – Ergebnis ${bigS(sumU - sumC)}.${dec ? ` Zuletzt entschieden: ${dec}${more}.` : ''}`, { size: z(6.6), color: C.grey });
}

/** Satzfunktion je Art (pdfjob.js, Worker) */
export const DRAW = { abend: abendPdf, wochenbericht: wochenberichtPdf, mappe: mappePdf, prospekt: prospektPdf, hv: hvPdf, vorstand: vorstandPdf };
