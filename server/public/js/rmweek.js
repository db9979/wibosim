// Tagebuch vom reMarkable je Woche (Reiter „Tagebuch“ im Dialog „Vom reMarkable“, rmback.js): Seiten nach Wochen
// gruppiert, je Tag eine Überschrift, Blättern zur vorigen bzw. nächsten Woche (springt über Wochen ohne Seiten) und
// Schnellwahl der Wochen mit Seiten. Rein (ohne DOM und ohne Netz), damit es sich ohne Browser prüfen lässt.
// Daten: GET /api/remarkable/tagebuch?woche=JJJJ-MM-TT → {week: {from, to, kw, year, label}, pages, weeks: [{from, kw, year, n}]}.

const WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const DAY = 86_400_000;
const KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const utc = (key) => { const m = KEY_RE.exec(String(key ?? '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; };
const keyOf = (t) => { const d = new Date(t); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; };

/** Montag der Woche eines Tages (JJJJ-MM-TT); ungültig → '' */
export function weekStart(key) {
  const t = utc(key);
  if (!Number.isFinite(t)) return '';
  return keyOf(t - ((new Date(t).getUTCDay() + 6) % 7) * DAY);
}
/** Montag n Wochen weiter (n negativ: zurück) */
export const shiftWeek = (key, n) => { const s = weekStart(key); return s ? keyOf(utc(s) + n * 7 * DAY) : ''; };
/** „Montag, 14. Dezember“ */
export function dayLabel(key) {
  const t = utc(key);
  if (!Number.isFinite(t)) return 'ohne Datum';
  const d = new Date(t);
  return `${WD[d.getUTCDay()]}, ${d.getUTCDate()}. ${MON[d.getUTCMonth()]}`;
}

/** Seiten je Tag (Reihenfolge der Seiten bleibt), Tage aufsteigend */
export function groupDays(pages) {
  const by = new Map();
  for (const p of pages ?? []) {
    const k = KEY_RE.test(p?.date ?? '') ? p.date : '';
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(p);
  }
  return [...by.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([date, list]) => ({ date, label: date ? dayLabel(date) : 'ohne Datum', pages: list }));
}

/** Ziel fürs Blättern: nächste Woche mit Seiten in Richtung dir (±1), sonst einfach eine Woche weiter (null = nichts mehr) */
export function neighbour(d, dir, today = '') {
  const cur = d?.week?.from ?? '';
  const weeks = (d?.weeks ?? []).map((w) => w.from).sort();
  const hit = dir < 0 ? weeks.filter((w) => w < cur).at(-1) : weeks.find((w) => w > cur);
  if (hit) return hit;
  const step = shiftWeek(cur, dir);
  if (!step) return null;
  if (dir > 0 && today && step > weekStart(today)) return null;   // nicht in die Zukunft
  if (dir < 0 && weeks.length && step < weeks[0]) return null;      // vor der ersten Seite ist nichts mehr
  return step;
}

/** eine Seite als Bild (SVG vom Server: nur Zahlen und feste Farben) */
const pageFig = (pg) => `<li><figure><img alt="Tagebuchseite ${esc(pg.date ?? '')}${pg.label ? `: ${esc(pg.label)}` : ''}" loading="lazy" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(pg.svg ?? '')}"><figcaption class="small">${esc(pg.doc ?? '')}${pg.page ? ` · S. ${esc(pg.page)}` : ''}</figcaption></figure></li>`;

/**
 * Wochenansicht als HTML. d: Antwort des Servers (oder null = lädt), today: JJJJ-MM-TT (kein Blättern in die Zukunft).
 * Knöpfe: data-rmb="woche" data-week="<Montag>".
 */
export function weekHtml(d, today = '') {
  if (!d?.week) return '<p class="muted small">Lade …</p>';
  const w = d.week;
  const prev = neighbour(d, -1, today), next = neighbour(d, 1, today);
  const nav = `<div class="rmb-week-nav" role="group" aria-label="Woche wählen">
    <button type="button" class="btn ghost small" data-rmb="woche" data-week="${esc(prev ?? '')}" ${prev ? '' : 'disabled'} aria-label="Vorige Woche">‹ Vorige</button>
    <b class="rmb-week-title">KW ${esc(w.kw)} · ${esc(w.label)}</b>
    <button type="button" class="btn ghost small" data-rmb="woche" data-week="${esc(next ?? '')}" ${next ? '' : 'disabled'} aria-label="Nächste Woche">Nächste ›</button></div>`;
  const chips = (d.weeks ?? []).slice(-8).map((x) => `<button type="button" class="chip${x.from === w.from ? ' on' : ''}" data-rmb="woche" data-week="${esc(x.from)}" aria-pressed="${x.from === w.from}">KW ${esc(x.kw)} <span class="muted">(${esc(x.n)})</span></button>`).join(' ');
  const days = groupDays(d.pages);
  const n = (d.pages ?? []).length;
  const body = days.length
    ? days.map((g) => `<section class="rmb-day"><h3 class="rmb-day-h">${esc(g.label)} <span class="muted small">${g.pages.length} Seite${g.pages.length === 1 ? '' : 'n'}</span></h3><ul class="rmb-diary" role="list">${g.pages.map(pageFig).join('')}</ul></section>`).join('')
    : '<p class="muted small">In dieser Woche keine Tagebuchseiten.</p>';
  return `<div class="rmb-week">${nav}${chips ? `<div class="chips rmb-week-chips">${chips}</div>` : ''}
    <p class="muted small">${n ? `${n} Seite${n === 1 ? '' : 'n'} an ${days.length} Tag${days.length === 1 ? '' : 'en'}. Samstags kommen sie im Wochenbericht als „Deine Woche in Notizen“ auch aufs Gerät.` : ''}</p>${body}</div>`;
}
