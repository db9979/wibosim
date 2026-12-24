// Zwei Leseseiten des E-Ink-Infomonitors mit Unterseiten (eink/pages.js zeichnet Rahmen, Band und Fußzeile):
//   zeitung     Zeitung lesen: die aktuelle Ausgabe der „Schlussglocke“ (press.js) und die Sonntagsausgabe „Firmen der
//               Woche“ (firmweek.js). Übersicht = Titelseite mit Aufmacher und Inhaltsverzeichnis, die Unterseiten sind die
//               Zeitungsseiten zum Blättern (Artikel laufen über mehrere Seiten, gut lesbare Schrift).
//   steckbrief  Firmen-Steckbrief (steckbrief.js factCard) für ein gewähltes Kürzel (Anzeige-Einstellung `card`) oder
//               reihum Depot und Merkliste: Übersicht = erster Wert, Unterseiten = die weiteren.
//
// Grundsätze wie in pages.js: nur Spieldaten aus Wiborien, nur lesen. Das Modell enthält alles, was auf dem Bild steht
// (Hash = ETag); keine Countdowns, Termine tragen ihr Datum. Unterseiten (subpages.js, Art „own“) entstehen hier aus dem
// Spielstand neu (zeitungSub, steckbriefSub) – die Übersicht trägt nur das Inhaltsverzeichnis bzw. die Kürzel.
// Wichtig: Dieses Modul wird aus pages.js geladen und importiert pages.js – Werte von dort nur in Funktionen benutzen.
import { tzParts } from '../calendar.js';
import { fit, wrap, textWidth } from './fontmetrics.js';
import { factCard, dayClock } from '../steckbrief.js';
import { dayChangePct } from '../offex.js';
import { K, D, L, PX, RX, CW, num, pct, wd, T, R, Ln, delta, lh } from './pages.js';
import { viewPrefs } from './livepages.js';
import { subsOn } from './subpages.js';
import { effSize, minFont } from './textstyle.js';
import { pictureRef, sceneImage, articleScenePlan } from './sceneart.js';
import { BILDER_PAGE } from './bildpages.js';

/** höchstens so viele Zeitungsseiten (Unterseiten, wie subpages.js SUB_MAX) */
const PAPER_PAGES = 5;
/** Zeitungsseite: Inhalt von TOP bis BOT (Platz für den Update-Hinweis der Fußzeile) */
const TOP = 108, BOT = 724;
/** Schrift der Zeitungsseiten */
const F = { kick: 14, kickH: 24, title: 25, titleH: 31, body: 20, bodyH: 28, item: 19, itemH: 26, gap: 22 };
const MONTH = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
const plain = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const r2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);

/** „Do 10. Dez. 2026“; im Turbo „Tag 12“ */
function dateLong(g, ts, day) {
  if (g.clock?.turbo || !Number.isFinite(ts)) return Number.isFinite(day) ? `Tag ${day}` : '';
  const q = tzParts(ts, g.cfg.timezone);
  return `${wd(ts, g.cfg.timezone)} ${q.d}. ${MONTH[q.m - 1]} ${q.y}`;
}

// ================================================================ Zeitung
const FW = 'firmen';
const isFw = (x) => x?.kind === FW;
/** aktuelle Ausgaben aus dem Archiv (neueste zuerst): Tages- bzw. Sonderausgabe und „Firmen der Woche“ */
export function issuesOf(g) {
  const all = Array.isArray(g.press?.issues) ? g.press.issues : [];
  return { daily: all.find((x) => x && !isFw(x)) ?? null, fw: all.find(isFw) ?? null };
}
const EDITION = { abend: 'Abendausgabe', vorab: 'Vorabausgabe', wochenende: 'Wochenendausgabe', sonntag: 'Sonntagsausgabe', feiertag: 'Feiertagsausgabe', morgen: 'Morgenausgabe', firmen: 'Firmen der Woche' };
const editionOf = (x) => x?.edition ?? EDITION[x?.kind] ?? 'Abendausgabe';
/** Textteile der Tages- und Sonderausgaben in Lesereihenfolge (wie papermail.js) */
const FIRST_KEYS = ['week', 'review', 'night', 'market', 'weekend', 'monday'];
const LATER_KEYS = ['politics', 'pop', 'players', 'events', 'budget', 'feature', 'next'];

/** Artikel einer Ausgabe: {toc, kicker, title, paras[], items[]} */
export function articlesOf(x) {
  const out = [];
  const sec = (s, kicker) => {
    if (!s?.text) return;
    out.push({ toc: plain(s.title) || kicker, kicker, title: plain(s.title), paras: [plain(s.text)] });
  };
  if (x.lead?.title || x.lead?.text) out.push({ toc: `Aufmacher: ${plain(x.lead.title)}`, kicker: plain(x.lead.kicker) || 'Aufmacher', title: plain(x.lead.title), paras: [plain(x.lead.text)].filter(Boolean) });
  if (isFw(x)) {
    for (const k of x.storyKeys ?? []) {
      const s = x[k];
      if (!s?.text) continue;
      const kicker = s.cont ? `Fortsetzung · Woche ${s.cont.weeks}` : plain(s.kicker) || 'Firmengeschichte';
      out.push({ toc: plain(s.title), kicker, title: plain(s.title), paras: [plain(s.text)] });
    }
    if (x.grades && (x.grades.best?.length || x.grades.worst?.length)) {
      out.push({ toc: 'Vorstandszeugnisse', kicker: 'Zeugnisse', title: 'Vorstandszeugnisse der Woche', paras: [], items: [
        ...(x.grades.best ?? []).map((r) => `Beste: ${plain(r.name)} – Note ${r.grade} (${plain(r.label)})`),
        ...(x.grades.worst ?? []).map((r) => `Schwächste: ${plain(r.name)} – Note ${r.grade} (${plain(r.label)})`),
      ] });
    }
    if (x.follow?.length) out.push({ toc: 'Was wurde aus …?', kicker: 'Nachgefragt', title: 'Was wurde aus …?', paras: [], items: x.follow.map((f) => `${plain(f.name)}: ${plain(f.text)}`) });
  } else {
    for (const k of FIRST_KEYS) sec(x[k], 'Markt');
    const up = x.movers?.up ?? [], down = x.movers?.down ?? [];
    if (up.length || down.length) {
      const row = (m) => `${plain(m.name)} ${pct(m.change, 1)}`;
      const ml = x.moversLabel ?? {};
      out.push({ toc: ml.title ?? 'Gewinner und Verlierer', kicker: 'Kurse', title: ml.title ?? 'Gewinner und Verlierer', paras: [], items: [
        ...(up.length ? [`Gewinner: ${up.slice(0, 4).map(row).join(', ')}`] : []), ...(down.length ? [`Verlierer: ${down.slice(0, 4).map(row).join(', ')}`] : []),
      ] });
    }
    if (x.briefs?.length) out.push({ toc: 'Aus den Unternehmen', kicker: 'Unternehmen', title: 'Aus den Unternehmen', paras: [], items: x.briefs.slice(0, 6).map((b) => plain(b.title)) });
    if (x.agenda?.items?.length) out.push({ toc: plain(x.agenda.title) || 'Termine', kicker: 'Termine', title: plain(x.agenda.title) || 'Termine', paras: [], items: x.agenda.items.slice(0, 6).map((i) => `${plain(i.when)}: ${plain(i.title)}`) });
    for (const k of LATER_KEYS) sec(x[k], k === 'pop' ? 'Volk' : k === 'politics' ? 'Politik' : 'Wiborien');
  }
  if (x.comment?.text) out.push({ toc: `Kommentar: ${plain(x.comment.title)}`, kicker: 'Kommentar', title: plain(x.comment.title), paras: [plain(x.comment.text)] });
  return out.filter((a) => a.title || a.paras.length || a.items?.length);
}

/** Artikel in Zeilen (Art, Text, Höhe) zerlegen */
function linesOf(a) {
  const ls = [];
  if (a.kicker) ls.push({ t: 'k', s: a.kicker.toUpperCase(), h: F.kickH });
  for (const s of a.title ? wrap(a.title, F.title, CW, 3, { weight: 700, family: 'Inter Display' }) : []) ls.push({ t: 'h', s, h: F.titleH });
  if (a.title) ls.at(-1).h += 6;
  for (const p of a.paras) for (const s of wrap(p, F.body, CW, 200)) ls.push({ t: 'p', s, h: F.bodyH });
  for (const it of a.items ?? []) {
    wrap(it, F.item, CW - 18, 4).forEach((s, i) => ls.push({ t: i ? 'i2' : 'i', s, h: F.itemH }));
  }
  return ls;
}

/**
 * Artikel auf höchstens maxPages Seiten verteilen. Ein Artikel beginnt nur, wenn Kopf und zwei Zeilen Text noch passen;
 * passt am Ende nicht alles, endet der letzte Artikel mit „…“ und dem Hinweis aufs Spiel.
 * @returns {{pages: object[][], toc: {label: string, page: number|null}[]}} page = Index der Zeitungsseite (0…) oder null
 */
function flow(articles, maxPages) {
  const pages = [];
  const toc = [];
  let cur = null, y = 0;
  const avail = BOT - TOP;
  const open = () => { if (pages.length >= maxPages) return false; cur = []; pages.push(cur); y = 0; return true; };
  let full = maxPages < 1;
  for (const a of articles) {
    if (full) { toc.push({ label: a.toc, page: null }); continue; }
    const ls = linesOf(a);
    const head = ls.findIndex((l) => l.t === 'p' || l.t === 'i');
    const need = ls.slice(0, Math.min(ls.length, (head < 0 ? ls.length : head) + 2)).reduce((s, l) => s + l.h, 0);
    if (!cur || (cur.length && y + F.gap + need > avail)) { if (!open()) { full = true; toc.push({ label: a.toc, page: null }); continue; } }
    else if (cur.length) { cur.push({ t: 'gap', h: F.gap }); y += F.gap; }
    toc.push({ label: a.toc, page: pages.length - 1 });
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i];
      if (y + l.h > avail) {
        // Seite voll: weiter auf der nächsten – auf der letzten erlaubten Seite mit „…“ abbrechen
        if (pages.length >= maxPages) {
          while (cur.length && (y + F.itemH > avail || ['k', 'h', 'gap'].includes(cur.at(-1).t))) { y -= cur.pop().h ?? 0; }
          const last = cur.at(-1);
          if (last && last.s) last.s = fit(`${last.s.replace(/[.,;:–-]?\s*$/, '')} …`, last.t === 'h' ? F.title : F.body, CW, { weight: last.t === 'h' ? 700 : 400 });
          cur.push({ t: 'more', s: 'Weiter im Spiel unter „Zeitung“', h: F.itemH });
          full = true;
          break;
        }
        open();
        if (l.t === 'p' || l.t === 'i2') { cur.push({ t: 'k', s: `${(a.kicker || a.toc).toUpperCase()} (FORTSETZUNG)`, h: F.kickH }); y += F.kickH; }
      }
      cur.push({ t: l.t, s: l.s, h: l.h });
      y += l.h;
    }
  }
  return { pages: pages.map((p) => p.map(({ t, s }) => (s === undefined ? { t } : { t, s }))), toc };
}

/** Zeilen einer Ausgabe für die Seiten berechnen (deterministisch aus dem Spielstand) */
function paperLayout(g) {
  const { daily, fw } = issuesOf(g);
  const A = daily ? articlesOf(daily) : [], B = fw ? articlesOf(fw) : [];
  // Seiten aufteilen: Tagesausgabe zuerst, „Firmen der Woche“ bekommt bis zu zwei Seiten (weniger, wenn sie weniger braucht)
  const need = (arts) => flow(arts, PAPER_PAGES).pages.length;
  const nb = B.length ? Math.min(need(B), A.length ? 2 : PAPER_PAGES) : 0;
  const fa = flow(A, Math.max(A.length ? 1 : 0, PAPER_PAGES - nb));
  const fb = flow(B, PAPER_PAGES - fa.pages.length);
  const tag = (x) => `${x.name ?? 'Die Schlussglocke'} · ${editionOf(x)}${x.nr ? ` · Nr. ${x.nr}` : ''}`;
  const pages = [...fa.pages.map((lines) => ({ paper: tag(daily), lines })), ...fb.pages.map((lines) => ({ paper: tag(fw), lines }))];
  const off = fa.pages.length;
  return {
    daily, fw, pages,
    tocA: fa.toc.map((x) => ({ label: x.label, page: x.page === null ? null : x.page + 2 })),
    tocB: fb.toc.map((x) => ({ label: x.label, page: x.page === null ? null : x.page + off + 2 })),
  };
}

/** Titelbild des Aufmachers auf der Titelseite (Gerätepixel; Ausschnitt aus der 16:9-Szene) */
export const LEAD_ART = Object.freeze({ w: 476, h: 196 });   // Breite = CW (pages.js; hier fest wegen des Kreisimports)
/** Plan des Titelbilds: wie im Spiel (press.js: Startwert „Ausgabe|lead“, Firmen bzw. Börse, Stimmung aus dem Index) */
export function leadPlan(g, x) {
  const lead = x?.lead;
  if (!lead?.title) return null;
  const mood = Math.max(-1, Math.min(1, (Number(x.index?.change) || 0) / 1.5));
  return articleScenePlan(g, lead, { seed: `${x.id}|lead`, category: lead.symbol ? 'firmen' : 'boerse', mood });
}

function zeitungModel(g, p, ctx = {}) {
  if (g.cfg?.pressPaper === false) return { off: true, subs: [] };
  const lay = paperLayout(g);
  const { daily, fw } = lay;
  if (!daily && !fw) return { empty: true, subs: [] };
  const main = daily ?? fw;
  const lead = main.lead ?? {};
  const subsOk = subsOn(p).zeitung === true;
  // Titelbild (sceneart.js): nur wenn fertig gezeichnet – sonst die Textfassung und das Bild wird bestellt. Nicht bei der
  // Leer-Prüfung (livepages.js ruft das Modell ohne Seitennummer)
  const art = !ctx.warm && !Number.isFinite(ctx.index) ? null : pictureRef(g, { photo: lead.gimg, plan: leadPlan(g, main) }, LEAD_ART.w, LEAD_ART.h, ctx.gray ? 'gray' : 'bw', { prio: !ctx.warm, pos: 0.4 });
  return {
    ...(art ? { art } : {}),
    name: plain(main.name) || 'Die Schlussglocke',
    edition: editionOf(main), nr: main.nr ?? null, date: dateLong(g, main.ts, main.day),
    index: !isFw(main) && Number.isFinite(main.index?.value) ? { label: main.indexLabel ?? 'WIBO-10', value: r2(main.index.value), change: r2(main.index.change) } : null,
    lead: { kicker: plain(lead.kicker) || (isFw(main) ? 'Firmen der Woche' : 'Aufmacher'), title: plain(lead.title).slice(0, 200), text: plain(lead.text).slice(0, 420) },
    toc: daily ? lay.tocA : [],
    fw: fw ? { nr: fw.nr ?? null, date: dateLong(g, fw.ts, fw.day), toc: lay.tocB } : null,
    subsOn: subsOk,
    // Unterseiten: je Zeitungsseite ein Eintrag (subpages.js, Art „own“); das Bild selbst entsteht in zeitungSub
    subs: lay.pages.map((pg, i) => ({ n: i + 1, first: (pg.lines.find((l) => l.t === 'h' || l.t === 'k')?.s ?? '').slice(0, 60) })),
  };
}

function svgZeitung(d, B) {
  const o = [];
  if (d.off || d.empty) {
    o.push(T(PX, 110, 'Die Schlussglocke', { size: 34, w: 700, fam: 'Inter Display' }));
    o.push(Ln(PX, 126, RX, 126, K, 2));
    const msg = d.off ? 'Die Börsenzeitung ist auf diesem Server abgeschaltet.' : 'Noch keine Ausgabe erschienen. Die Schlussglocke erscheint nach Handelsschluss, „Firmen der Woche“ am Sonntag.';
    wrap(msg, 20, CW, 4).forEach((l, i) => o.push(T(PX, 170 + i * lh(20, 28), l, { size: 20, c: D })));
    return o.join('');
  }
  // Zeitungskopf
  o.push(T(264, 104, d.name, { size: 40, w: 700, fam: 'Inter Display', a: 'middle' }));
  o.push(Ln(PX, 118, RX, 118, K, 3));
  o.push(Ln(PX, 123, RX, 123, K, 1));
  o.push(T(PX, 145, fit(`${d.edition}${d.nr ? ` · Nr. ${d.nr}` : ''}`, 16, CW / 2, { weight: 600 }), { size: 16, w: 600 }));
  o.push(T(RX, 145, d.date, { size: 16, c: D, a: 'end' }));
  let y = 158;
  if (d.index) {
    o.push(R(PX, y, CW, 34, { fill: L, r: 6 }));
    o.push(T(PX + 12, y + 23, `${d.index.label}  ${num(d.index.value, 2)}`, { size: 18, w: 600 }));
    o.push(delta(RX - 12, y + 23, d.index.change, pct(d.index.change), 18, { a: 'end' }).svg);
    y += 46;
  } else y += 8;
  // Aufmacher
  o.push(T(PX, y + 16, d.lead.kicker.toUpperCase(), { size: 14, w: 700, c: D, ls: 1.2 }));
  y += 24;
  const tl = wrap(d.lead.title, 28, CW, 3, { weight: 700, family: 'Inter Display' });
  tl.forEach((l, i) => o.push(T(PX, y + 28 + i * 34, l, { size: 28, w: 700, fam: 'Inter Display' })));
  y += 28 + tl.length * 34 - 4;
  // Titelbild statt Anlauftext (der Artikel steht ganz auf Seite 2); ohne Unterseiten zusätzlich zwei Zeilen Anlauf
  const pic = d.art ? sceneImage(d.art, PX, y + 10) : '';
  if (pic) {
    o.push(pic, R(PX - 0.5, y + 9.5, d.art.w + 1, d.art.h + 1, { stroke: K, sw: 1 }));
    y += 10 + d.art.h;
  }
  const ll = !pic ? wrap(d.lead.text, 19, CW, 4) : d.subsOn && d.subs.length ? [] : wrap(d.lead.text, 19, CW, 2);
  ll.forEach((l, i) => o.push(T(PX, y + 22 + i * lh(19, 26), l, { size: 19, c: D })));
  y += ll.length ? 22 + ll.length * 26 : 4;
  // Inhaltsverzeichnis
  y += 8;
  o.push(Ln(PX, y, RX, y, K, 2));
  y += 26;
  o.push(T(PX, y, 'IN DIESER AUSGABE', { size: 14, w: 700, c: D, ls: 1.2 }));
  if (d.subsOn && d.subs.length) {
    const room = CW - textWidth('IN DIESER AUSGABE', 14, { weight: 700, spacing: 1.2 }) - 16;
    const hint = ['Weiter: Taste kurz drücken', 'mit Weiter-Taste', 'Weiter-Taste'].find((t) => textWidth(t, 14, { weight: 600 }) <= room);
    if (hint) o.push(T(RX, y, hint, { size: 14, w: 600, c: D, a: 'end' }));
  }
  y += 8;
  const rowH = 27;
  const rows = [...d.toc.map((x) => ({ ...x })), ...(d.fw ? [{ head: `FIRMEN DER WOCHE${d.fw.nr ? ` · NR. ${d.fw.nr}` : ''}${d.fw.date ? ` · ${d.fw.date.toUpperCase()}` : ''}` }, ...d.fw.toc] : [])];
  const room = Math.max(0, Math.floor((B - 30 - y) / rowH));
  const shown = rows.length > room ? rows.slice(0, Math.max(0, room - 1)) : rows;
  for (const r of shown) {
    if (r.head) {
      o.push(T(PX, y + 21, fit(r.head, 13, CW, { weight: 700 }), { size: 13, w: 700, c: D, ls: 1 }));
      y += rowH;
      continue;
    }
    const pg = r.page === null ? 'im Spiel' : d.subsOn ? `S. ${r.page}` : '';
    const pw = pg ? textWidth(pg, 17, { weight: 600 }) : 0;
    o.push(T(PX, y + 21, fit(r.label, 18, CW - pw - 16), { size: 18 }));
    if (pg) o.push(T(RX, y + 21, pg, { size: 17, w: 600, c: r.page === null ? D : K, a: 'end' }));
    o.push(Ln(PX, y + rowH - 1, RX, y + rowH - 1, L, 1));
    y += rowH;
  }
  if (shown.length < rows.length) { o.push(T(PX, y + 21, `+${rows.length - shown.length} weitere Artikel`, { size: 16, c: D })); y += rowH; }
  if (!d.subsOn && d.subs.length) {
    const ls = wrap('Artikel lesen: Unterseiten für „Zeitung“ im Spiel einschalten', 15, CW, 2), step = lh(15, 20);
    if (y + 10 + ls.length * step <= B) ls.forEach((l, i) => o.push(T(PX, y + 24 + i * step, l, { size: 15, c: D })));
  }
  return o.join('');
}

/** Unterseite k der Zeitung: eine Zeitungsseite (null = gibt es nicht mehr) */
export function zeitungSub(g, p, k) {
  if (g.cfg?.pressPaper === false) return null;
  const pg = paperLayout(g).pages[k - 1];
  return pg ? { paper: pg.paper, lines: pg.lines } : null;
}

function svgZeitungSeite(d) {
  const o = [];
  o.push(T(PX, 78, fit(d.paper.toUpperCase(), 13, CW, { weight: 700 }), { size: 13, w: 700, c: D, ls: 1 }));
  o.push(Ln(PX, 88, RX, 88, K, 2));
  let y = TOP;
  for (const l of d.lines) {
    if (l.t === 'gap') { o.push(Ln(PX, y + 12, PX + 60, y + 12, D, 2)); y += F.gap; continue; }
    if (l.t === 'k') { o.push(T(PX, y + 16, l.s, { size: F.kick, w: 700, c: D, ls: 1.2 })); y += F.kickH; continue; }
    if (l.t === 'h') { o.push(T(PX, y + 24, l.s, { size: F.title, w: 700, fam: 'Inter Display' })); y += F.titleH; continue; }
    if (l.t === 'i' || l.t === 'i2') {
      if (l.t === 'i') o.push(R(PX + 2, y + 11, 7, 7, { fill: K }));
      o.push(T(PX + 18, y + 19, l.s, { size: F.item }));
      y += F.itemH;
      continue;
    }
    if (l.t === 'more') { o.push(T(PX, y + 20, l.s, { size: 16, w: 600, c: D })); y += F.itemH; continue; }
    o.push(T(PX, y + 21, l.s, { size: F.body }));
    y += F.bodyH;
  }
  return o.join('');
}

// ================================================================ Firmen-Steckbrief
/** Kürzel für den Steckbrief: gewähltes Kürzel oder Depot (nach Wert) und Merkliste – nur Computerfirmen mit Steckbrief */
function cardSyms(g, p) {
  const v = viewPrefs(p);
  if (v.card !== 'auto') return { mode: 'wert', syms: [v.card] };
  const val = (sym) => Math.abs((p.positions?.[sym]?.qty ?? 0) * (g.stocks.get(sym)?.last ?? 0));
  const depot = Object.entries(p.positions ?? {}).filter(([, x]) => x && x.qty !== 0).map(([sym]) => sym).sort((a, b) => val(b) - val(a) || a.localeCompare(b));
  const all = [...new Set([...depot, ...(p.watch ?? [])])];
  const ok = all.filter((sym) => { const s = g.stocks?.get(sym); return !!s && s.kind === 'stock' && !s.firm && !s.delisted && !!s.strat?.kind; });
  return { mode: 'auto', syms: ok, depot: new Set(depot) };
}

/** Wochenlinie eines Werts (Tagesschlusskurse), höchstens 30 Punkte */
function weekLine(g, sym) {
  let bars = [];
  try { bars = g.chartRange(sym, '1W')?.bars ?? []; } catch { bars = []; }
  const v = bars.map((b) => r2(b.c)).filter(Number.isFinite);
  const step = Math.max(1, Math.ceil(v.length / 30));
  return v.filter((_, i) => i % step === 0 || i === v.length - 1);
}

/** Steckbrief eines Kürzels fürs Bild (Texte schon gekürzt) */
function cardData(g, sym, at) {
  const s = g.stocks?.get(sym);
  if (!s) return { sym, missing: 'unbekannt' };
  let c = null;
  try { c = factCard(g, s, { at }); } catch { c = null; }
  if (!c) return { sym, name: String(s.name ?? '').slice(0, 60), missing: s.firm ? 'spieler' : s.kind !== 'stock' ? 'art' : 'leer' };
  const dayTxt = (d) => (Number.isFinite(d) && d >= 1 ? `seit Tag ${d}` : '');
  const ceo = c.ceo ? {
    name: String(c.ceo.name).slice(0, 40),
    since: c.ceo.years >= 1 ? `seit ${num(c.ceo.years, 1)} Jahren` : dayTxt(c.ceo.since),
    grade: c.ceo.grade?.own ? `Note ${c.ceo.grade.grade} (${c.ceo.grade.label})` : null,
    cred: c.ceo.cred ? `Glaubwürdigkeit ${c.ceo.cred.label} (${Math.round(c.ceo.cred.score)})` : null,
  } : null;
  const gd = c.guidance;
  const ds = s.fund?.ds, left = ds ? Math.max(0, ds.due - g.day) : 0;   // Verhandlung mit den Gläubigern (npcdistress.js)
  const range = (lo, hi) => `${num(lo, 2)}–${num(hi, 2)} €`;
  return {
    sym: c.symbol, name: String(c.name ?? '').slice(0, 60),
    last: r2(s.last), ch: r2(dayChangePct(s)), line: weekLine(g, sym),
    phase: [c.phase.label, dayTxt(c.phase.since)].filter(Boolean).join(' · '),
    strategy: [`${c.strategy.label}${c.strategy.uncertain ? ' (unsicher)' : ''}`, dayTxt(c.strategy.since)].filter(Boolean).join(' · '),
    ...(ds ? { distress: `Gläubiger entscheiden ${left === 0 ? 'heute' : left === 1 ? 'am nächsten Handelstag' : `in ${left} Handelstagen`}. Insolvenzgefahr etwa ${Math.round(ds.p * 100)} %` } : {}),
    ceo,
    umbau: c.umbau ? { stage: c.umbau.stage, of: c.umbau.of, text: `${c.umbau.done ? 'abgeschlossen' : `Stufe ${c.umbau.stage} von ${c.umbau.of}`}: ${c.umbau.label}${c.umbau.mid ? ` · ${c.umbau.mid}` : ''}${c.umbau.done && c.umbau.ok !== null ? (c.umbau.ok ? ' · gelungen' : ' · verfehlt') : ''}` } : null,
    activist: c.activist ? `${String(c.activist.fund ?? 'Fonds').slice(0, 40)}${Number.isFinite(c.activist.stakePct) ? ` · ${num(c.activist.stakePct, 1)} %` : ''}${c.activist.demand ? ` · ${String(c.activist.demand).slice(0, 60)}` : ''}` : null,
    guidance: gd && Number.isFinite(gd.lo) ? {
      text: `${gd.year ? `${gd.year >= 1000 ? gd.year : `Jahr ${gd.year}`}: ` : ''}${range(gd.lo, gd.hi)}`,
      change: gd.change ? `${gd.change.dir === 'up' ? 'angehoben' : 'gesenkt'}${Number.isFinite(gd.change.fromLo) ? ` (vorher ${range(gd.change.fromLo, gd.change.fromHi)})` : ''}` : GD_STATUS[gd.status] ?? (gd.status ? String(gd.status) : null),
      dir: gd.change ? (gd.change.dir === 'up' ? 1 : -1) : 0,
    } : null,
    dates: c.dates.map((x) => ({ when: x.when, label: x.label + (x.name ? `: ${String(x.name).slice(0, 40)}` : '') })),
  };
}

function steckbriefModel(g, p, now) {
  if (g.cfg?.factCards === false) return { off: true, subs: [] };
  const { mode, syms, depot } = cardSyms(g, p);
  if (!syms.length) return { mode, empty: true, subs: [] };
  const at = dayClock(g, now);
  const card = cardData(g, syms[0], at);
  const rot = mode === 'auto' && subsOn(p).steckbrief === true;
  const n = rot ? Math.min(syms.length, 1 + PAPER_PAGES) : 1;
  return {
    mode, pos: 1, of: n, mark: mode === 'auto' ? (depot.has(syms[0]) ? 'Depot' : 'Merkliste') : 'gewählt', card,
    subs: rot ? syms.slice(1, 1 + PAPER_PAGES).map((sym) => ({ sym })) : [],
  };
}

/** Unterseite k des Steckbriefs: Wert k+1 der Reihe (null = gibt es nicht mehr) */
export function steckbriefSub(g, p, k, now = Date.now()) {
  const { mode, syms, depot } = cardSyms(g, p);
  if (mode !== 'auto' || !syms[k]) return null;
  return { mode, pos: k + 1, of: Math.min(syms.length, 1 + PAPER_PAGES), mark: depot.has(syms[k]) ? 'Depot' : 'Merkliste', card: cardData(g, syms[k], dayClock(g, now)) };
}

const GD_STATUS = { neu: 'neu ausgegeben', bestaetigt: 'bestätigt', 'bestätigt': 'bestätigt' };
const MISSING = {
  unbekannt: (c) => `Das Kürzel ${c.sym} gibt es nicht (mehr).`,
  spieler: (c) => `${c.name || c.sym} ist eine Spielerfirma – Steckbriefe gibt es nur für die Computerfirmen.`,
  art: (c) => `${c.name || c.sym} ist keine Aktie – Steckbriefe gibt es nur für Firmen.`,
  leer: (c) => `Für ${c.name || c.sym} gibt es noch keinen Steckbrief.`,
};

function svgSteckbrief(d, B) {
  const o = [];
  if (d.off || d.empty) {
    o.push(R(PX + 1, 80, CW - 2, 120, { stroke: D, sw: 2, r: 12 }));
    const msg = d.off ? 'Firmen-Steckbriefe sind auf diesem Server abgeschaltet.' : 'Keine Computerfirma im Depot oder auf der Merkliste. Werte merken oder im Spiel unter Infomonitor › Anzeige ein Kürzel für den Steckbrief wählen.';
    wrap(msg, 19, CW - 36, 4).forEach((l, i) => o.push(T(PX + 18, 112 + i * lh(19, 26), l, { size: 19, c: D })));
    return o.join('');
  }
  const c = d.card;
  o.push(T(PX, 78, 'FIRMEN-STECKBRIEF', { size: 14, w: 700, c: D, ls: 1.2 }));
  o.push(T(RX, 78, d.mark ?? '', { size: 14, w: 600, c: D, a: 'end' }));
  // Kopf: Kürzel, Name, Kurs
  const priceTxt = Number.isFinite(c.last) ? `${num(c.last, 2)} €` : '';
  const pw = priceTxt ? textWidth(priceTxt, 32, { weight: 700, family: 'Inter Display' }) : 0;
  o.push(T(PX - 1, 124, fit(c.sym, 40, CW - pw - 20, { weight: 700, family: 'Inter Display' }), { size: 40, w: 700, fam: 'Inter Display' }));
  if (priceTxt) o.push(T(RX, 122, priceTxt, { size: 32, w: 700, fam: 'Inter Display', a: 'end' }));
  const dl = Number.isFinite(c.ch) ? delta(RX, 150, c.ch, pct(c.ch), 19, { a: 'end' }) : { svg: '', w: 0 };
  o.push(T(PX, 150, fit(c.name ?? '', 18, CW - dl.w - 16), { size: 18, c: D }));
  o.push(dl.svg);
  let y = 166;
  if (c.missing) {
    o.push(Ln(PX, y, RX, y, K, 2));
    wrap(MISSING[c.missing](c), 19, CW, 4).forEach((l, i) => o.push(T(PX, y + 40 + i * lh(19, 26), l, { size: 19, c: D })));
    return o.join('');
  }
  // Wochenlinie
  if (c.line.length >= 2) {
    const h = 54, lo = Math.min(...c.line), hi = Math.max(...c.line), span = hi - lo || 1;
    const X = (i) => PX + (i * CW) / (c.line.length - 1), Y = (v) => y + 6 + h - ((v - lo) / span) * h;
    o.push(`<polyline points="${c.line.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${K}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`);
    o.push(T(PX, y + h + 24, 'Woche (Tagesschluss)', { size: 13, c: D }));
    y += h + 30;
  }
  o.push(Ln(PX, y, RX, y, K, 2));
  // Zeilen: Merkmal links, Wert rechts daneben (bis zwei Zeilen), Zusatz grau
  // Spalte der Merkmale so breit wie das längste (größere Schrift: breiter)
  const LW = Math.max(118, Math.ceil(Math.max(...['Achtung', 'Phase', 'Strategie', 'Vorstand', 'Umbau', 'Aktivist', 'Prognose', 'Termine'].map((t) => textWidth(t.toUpperCase(), 13, { weight: 700, spacing: 0.6 })))) + 12);
  const VX = PX + LW, VW = RX - VX;
  const row = (label, main, sub = null, extra = null) => {
    const ml = wrap(main, 19, VW, 2, { weight: 600 });
    const sl = sub ? wrap(sub, 16, VW, 2) : [];
    const l1 = Math.max(24, effSize(19) + 5), l2 = Math.max(21, effSize(16) + 4);
    const h = 14 + ml.length * l1 + sl.length * l2 + (extra ? 18 : 0) + 6;
    if (y + h > B) return false;
    o.push(T(PX, y + 30, label.toUpperCase(), { size: 13, w: 700, c: D, ls: 0.6 }));
    ml.forEach((l, i) => o.push(T(VX, y + 31 + i * l1, l, { size: 19, w: 600 })));
    sl.forEach((l, i) => o.push(T(VX, y + 31 + ml.length * l1 + i * l2 - 2, l, { size: 16, c: D })));
    if (extra) o.push(extra(y + 14 + ml.length * l1 + sl.length * l2 + 4));
    y += h;
    o.push(Ln(PX, y, RX, y, L, 1));
    return true;
  };
  if (c.distress) row('Achtung', 'Zahlungsschwierigkeiten', c.distress);
  row('Phase', c.phase);
  row('Strategie', c.strategy);
  if (c.ceo) row('Vorstand', `${c.ceo.name}${c.ceo.since ? ` · ${c.ceo.since}` : ''}`, [c.ceo.grade, c.ceo.cred].filter(Boolean).join(' · ') || 'noch ohne Zeugnis');
  else row('Vorstand', 'nicht bekannt');
  if (c.umbau) {
    row('Umbau', c.umbau.text, null, (yy) => {
      const w = (VW - 3 * 6) / c.umbau.of;
      return Array.from({ length: c.umbau.of }, (_, i) => R(VX + i * (w + 6), yy, w, 10, i < c.umbau.stage ? { fill: K, r: 3 } : { stroke: D, sw: 1.5, r: 3 })).join('');
    });
  } else row('Umbau', 'kein Umbau');
  row('Aktivist', c.activist ?? 'keiner beteiligt');
  if (c.guidance) row('Prognose', c.guidance.text, c.guidance.change ? `Gewinn je Aktie · ${c.guidance.change}` : 'Gewinn je Aktie');
  else row('Prognose', 'keine Jahresprognose');
  row('Termine', c.dates.length ? c.dates.map((x) => `${x.when} ${x.label}`).join(' · ') : 'keine in Sicht');
  return o.join('');
}

/** Kopfzeile rechts des Steckbriefs: Stelle in der Reihe (Depot und Merkliste) bzw. „gewählt“ */
const cardRight = (d) => (!d?.card ? 'Steckbrief' : d.of > 1 ? `Wert ${d.pos} von ${d.of}` : d.mark || d.card.sym);

// ================================================================ Schnittstelle für pages.js und subpages.js
export const LESE_PAGES = {
  zeitung: {
    title: 'Zeitung lesen', head: 'Zeitung',
    model: (g, p, now, ctx) => zeitungModel(g, p, ctx),
    // Ausgabe und Nummer stehen im Zeitungskopf; Kopfzeile wie auf den Zeitungsseiten („Seite 2 von 5“)
    right: (d) => (d.off || d.empty ? 'keine Ausgabe' : 'Titelseite'),
    body: svgZeitung,
  },
  steckbrief: {
    title: 'Firmen-Steckbrief', head: 'Steckbrief',
    model: (g, p, now) => steckbriefModel(g, p, now),
    // das Kürzel steht groß im Inhalt; in der Kopfzeile die Stelle in der Reihe
    right: (d) => cardRight(d),
    body: svgSteckbrief,
  },
  // Bilder des Tages (bildpages.js): Szenen der Zeitung und der stärksten Meldungen, Diashow am Netzteil
  [BILDER_PAGE.id]: BILDER_PAGE.page,
};

/** Unterseite (subpages.js, Art „own“): Daten der Seite k einer Leseseite oder null */
export function leseSub(g, p, id, k, now) {
  if (id === 'zeitung') { const x = zeitungSub(g, p, k); return x ? { ...x, page: k + 1 } : null; }
  if (id === 'steckbrief') return steckbriefSub(g, p, k, now);
  return null;
}
/** Kopfzeile rechts und Inhalt einer Unterseite */
export function leseSubRight(m) {
  if (m.data.own === 'zeitung') return `Seite ${m.data.page} von ${m.sub.n + 1}`;
  return cardRight(m.data);
}
export function leseSubBody(d, B = 724) {
  return d.own === 'zeitung' ? svgZeitungSeite(d) : svgSteckbrief(d, B);
}
