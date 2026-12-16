// Wochenbericht, Teil „Deine Woche in Notizen“: die handschriftlichen Tagebuchseiten der Woche (gespeichert beim Abholen
// als SVG, rueck.js pageSvg; Tabelle rm_diary) kommen samstags mit in den Wochenbericht – je Seite eine PDF-Seite, auf die
// Satzfläche eingepasst, mit Wochentag und Datum. Keine Texterkennung: Gezeichnet werden nur die Striche.
//
// Die SVG-Seiten stammen aus pageSvg und bestehen nur aus Zahlen und festen Farben. Trotzdem wird hier nichts blind
// übernommen: Linien und Pfade werden einzeln gelesen, Pfaddaten nur aus M/L/l und Zahlen, Farben nur als #rrggbb,
// Strichstärken begrenzt. Text (der Seitentitel der Vorlage) wird nicht übernommen – den Tag setzt der Satz selbst.
import { C, F } from './pdf.js';
import { WD_LONG, MON, isoWeek } from './kurier.js';

const DAY = 86_400_000;
/** höchstens so viele Seiten je Wochenbericht (die neuesten Tage gehen nicht verloren: sortiert wird nach Datum) */
export const WEEK_PAGES_MAX = 10;
const KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const keyOf = (t) => { const d = new Date(t); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; };

/** Woche (Montag bis Sonntag) eines Tages JJJJ-MM-TT: {from, to, kw, year, label}; null bei ungültigem Datum */
export function weekRange(key) {
  const m = KEY_RE.exec(String(key ?? ''));
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  if (!Number.isFinite(t) || keyOf(t) !== m[0]) return null;
  const mon = t - ((new Date(t).getUTCDay() + 6) % 7) * DAY, sun = mon + 6 * DAY;
  const a = new Date(mon), b = new Date(sun);
  // ISO-Woche nach dem Donnerstag der Woche (Jahreswechsel)
  const thu = new Date(mon + 3 * DAY);
  const kw = isoWeek({ y: thu.getUTCFullYear(), m: thu.getUTCMonth() + 1, d: thu.getUTCDate() });
  const label = a.getUTCMonth() === b.getUTCMonth()
    ? `${a.getUTCDate()}. bis ${b.getUTCDate()}. ${MON[b.getUTCMonth()]} ${b.getUTCFullYear()}`
    : `${a.getUTCDate()}. ${MON[a.getUTCMonth()]}${a.getUTCFullYear() !== b.getUTCFullYear() ? ` ${a.getUTCFullYear()}` : ''} bis ${b.getUTCDate()}. ${MON[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
  return { from: keyOf(mon), to: keyOf(sun), kw, year: thu.getUTCFullYear(), label };
}

/** „Montag, 14. Dezember“ zu JJJJ-MM-TT */
export function dayLabel(key) {
  const m = KEY_RE.exec(String(key ?? ''));
  if (!m) return 'ohne Datum';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return `${WD_LONG[d.getUTCDay()]}, ${d.getUTCDate()}. ${MON[d.getUTCMonth()]}`;
}

const NUM = /^-?\d+(\.\d+)?$/;
const attr = (s, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(s)?.[1] ?? null;
/**
 * SVG einer Tagebuchseite lesen: {w, h, lines: [[x1, y1, x2, y2]], paths: [{d, c, sw, op}]}. Unbekanntes wird übergangen.
 */
export function svgStrokes(svg) {
  const s = String(svg ?? '');
  const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(s);
  const w = vb ? Number(vb[1]) : 0, h = vb ? Number(vb[2]) : 0;
  const out = { w, h, lines: [], paths: [] };
  if (!(w > 0 && h > 0 && w < 5000 && h < 5000)) return out;
  for (const m of s.matchAll(/<line\b([^>]*)\/>/g)) {
    const v = ['x1', 'y1', 'x2', 'y2'].map((k) => attr(m[1], k));
    if (v.every((x) => x !== null && NUM.test(x))) out.lines.push(v.map(Number));
  }
  for (const m of s.matchAll(/<path\b([^>]*)\/>/g)) {
    const d = attr(m[1], 'd'), c = attr(m[1], 'stroke'), sw = Number(attr(m[1], 'stroke-width')), op = attr(m[1], 'stroke-opacity');
    if (!d || d.length > 200_000 || !/^[MLl0-9 .-]+$/.test(d) || !/^M/.test(d)) continue;
    out.paths.push({ d, c: /^#[0-9a-fA-F]{6}$/.test(c ?? '') ? c : C.ink, sw: Number.isFinite(sw) ? Math.max(0.2, Math.min(14, sw)) : 1, op: op !== null && NUM.test(op) ? Math.max(0.1, Math.min(1, Number(op))) : 1 });
  }
  return out;
}

/**
 * Seiten „Deine Woche in Notizen“ an den Wochenbericht anhängen (L: pdf.js Layout). m.diary: {week: {label}, pages: [{date, doc,
 * page, svg}]} – ohne Seiten passiert nichts. Je Tagebuchseite eine Seite über die ganze Satzbreite.
 */
export function drawDiaryWeek(L, m) {
  const pages = (m.diary?.pages ?? []).slice(0, WEEK_PAGES_MAX);
  if (!pages.length) return;
  const z = (x) => L.z(x);
  const days = new Set(pages.map((x) => x.date)).size;
  pages.forEach((pg, i) => {
    L.newPage();
    const x = L.M, w = L.W - 2 * L.M;
    let y = L.top;
    if (i === 0) {
      L.mark('notizen', 'Deine Woche in Notizen');
      L.rule(x, y, x + w, 1.6, C.accent);
      y += z(4.5);
      L.text('Deine Woche in Notizen', x, y, F.d, z(12.5));
      y += z(12.5) * 1.14 + z(1);
      // Unterzeile: Teile von hinten weglassen, bis sie in die Satzbreite passt (schmales Move-Format)
      const parts = [`${pages.length} Seite${pages.length === 1 ? '' : 'n'} aus deinem Tagebuch an ${days} Tag${days === 1 ? '' : 'en'}`, m.diary.label ?? m.diary.week?.label, 'ohne Texterkennung'].filter(Boolean);
      while (parts.length > 1 && L.width(parts.join(' · '), F.r, z(6.4)) > w) parts.splice(parts.length - 1, 1);
      L.text(parts.join(' · '), x, y, F.r, z(6.4), C.grey);
      y += z(6.4) * 1.35 + z(5);
    }
    const day = dayLabel(pg.date);
    const src = `${String(pg.doc ?? '').slice(0, 60)}${pg.page ? ` · Seite ${pg.page}` : ''}`;
    L.text(day, x, y, F.b, z(9), C.ink);
    const sw = L.width(src, F.r, z(6.2));
    if (sw < w - L.width(day, F.b, z(9)) - z(10)) L.text(src, x + w - sw, y + z(2.2), F.r, z(6.2), C.grey);
    y += z(9) * 1.3 + z(3);
    if (L.dry) return;
    const st = svgStrokes(pg.svg);
    if (!st.w) { L.text('Seite nicht lesbar.', x, y, F.r, z(7), C.grey); return; }
    const k = Math.min(w / st.w, (L.bottom - y - z(2)) / st.h);
    const iw = st.w * k, ih = st.h * k, ix = x + (w - iw) / 2;
    const d = L.doc;
    d.save().rect(ix, y, iw, ih).lineWidth(0.6).strokeColor('#9a9a9a').stroke().restore();
    d.save();
    d.rect(ix, y, iw, ih).clip();
    d.translate(ix, y).scale(k);
    for (const [x1, y1, x2, y2] of st.lines) d.moveTo(x1, y1).lineTo(x2, y2).lineWidth(0.4).strokeColor('#cfcfcf').stroke();
    for (const p of st.paths) {
      d.save();
      if (p.op < 1) d.strokeOpacity(p.op);
      d.path(p.d).lineWidth(p.sw).lineCap('round').lineJoin('round').strokeColor(L.d.color ? p.c : '#141414').stroke();
      d.restore();
    }
    d.restore();
  });
}
