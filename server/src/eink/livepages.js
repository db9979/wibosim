// Weitere Seiten des E-Ink-Infomonitors (eink/pages.js zeichnet Rahmen, Band und Fußzeile):
//   kurse        Kursbilder der größten Depotwerte und der Merkliste (Tag aus Minutenkerzen, 1 Woche/1 Monat aus Tagesbalken)
//   gross        Großanzeige: ein einziger Wert riesig (Depotwert oder ein Kürzel)
//   battle       Battle live – nur sichtbar, solange der Spieler in einem laufenden Battle ist (pageVisible)
//   abendhandel  Abend- und Wochenendhandel – nur sichtbar außerhalb der Börsenzeit (pageVisible)
// Dazu die Anzeige-Einstellungen je Spieler (p.eink.view: QR-Codes, Zeitraum und Füllung der Kursbilder, Großanzeige) und
// der QR-Code je Seite (Deep-Link mit Hash-Route ins Spiel).
//
// Grundsätze wie in pages.js: Das Modell enthält alles, was auf dem Bild steht, und ist bei unveränderten Daten gleich
// (Hash = ETag). Laufende Uhrzeiten und Countdowns stehen unter den Schlüsseln `clock` bzw. `countdown` – die wertet
// devices.js (material) nie als wesentliche Änderung; Countdowns sind höchstens minutengenau (über einer Stunde auf 10
// Minuten gerundet). Keine Kurse ohne Handel: außerhalb des Handels Schlusskurs, außerbörslicher Kurs (s.ah) oder
// vorbörsliche Indikation, jeweils gekennzeichnet (offex.js).
import { qrMatrix } from '../../public/js/qr.js';
import { tzParts, zonedTs, isTradingDate } from '../calendar.js';
import { textWidth, fit, wrap } from './fontmetrics.js';
import { indication, afterView, dayChangePct, sessionChangePct } from '../offex.js';
import { weekVisible } from './morepages.js';
import { eventVisible, EVENT_CONDITIONAL, ordersEmpty } from './eventpages.js';
import { actState } from './actions.js';
import { act2Empty } from './actpages.js';
import { LESE_PAGES } from './lesepages.js';
import { noteState } from './notes.js';
import { shadeDefs, areaPath, zoneFill, halo, shadeOf } from './shade.js';
import { FONT_SIZES, fontKey, effSize, minFont } from './textstyle.js';
import {
  K, D, L, WH, PX, RX, CW, num, sgn, pct, flat, eur, hm, wd, sameDay, when, LIVE_PHASES, r2, countdown, T, R, Ln, delta, bar, marketStatus, lh,
} from './pages.js';

/** Seiten dieses Moduls (alle ab Werk aus) und die, die nur zeitweise erscheinen */
export const LIVE_PAGE_IDS = ['kurse', 'gross', 'battle', 'abendhandel'];
export const CONDITIONAL_PAGES = ['battle', 'abendhandel', 'chef', 'woche', 'berichtssaison', 'kampagne'];
const NOTE_PAGE_ID = 'benachrichtigungen';

const p2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);

// ---------------------------------------------------------------- Anzeige-Einstellungen (p.eink.view)
export const CHART_RANGES = { tag: 'Tag (Minutenkerzen)', woche: '1 Woche (Tagesschluss)', monat: '1 Monat (Tagesschluss)' };
/** Nachtbild in der Nachtruhe (eink/morepages.js): Tagesfazit (Vorgabe) oder Morgen-Briefing */
export const NIGHT_IMAGES = { fazit: 'Tagesfazit', briefing: 'Morgen-Briefing' };
/** Schriftgröße auf dem Gerät (textstyle.js): Normal (ab 17 px), Groß (ab 20 px, weniger Spalten und Zeilen), Sehr groß (ab 24 px) */
export const FONT_CHOICES = Object.freeze(Object.fromEntries(Object.entries(FONT_SIZES).map(([k, v]) => [k, v.label])));
/** Querformat für Tabellenseiten (landpages.js): aus, oder das Gerät liegt quer mit den Tasten links bzw. rechts */
export const LAND_CHOICES = Object.freeze({ aus: 'aus (Hochformat)', links: 'quer, Tasten links', rechts: 'quer, Tasten rechts' });
/** Vorgaben: QR-Codes an, Kursbilder vom Tag mit gerasterter Fläche, Großanzeige = Depotwert, Nachtbild Tagesfazit, Urkunden an,
 *  Firmen-Steckbrief reihum Depot und Merkliste (card 'auto', sonst ein Kürzel; lesepages.js) */
export function viewPrefs(p) {
  const v = p?.eink?.view ?? {};
  return {
    qr: v.qr !== false, fill: v.fill !== false, range: Object.hasOwn(CHART_RANGES, v.range) ? v.range : 'tag',
    big: typeof v.big === 'string' && /^[A-Z0-9.-]{1,16}$/.test(v.big) ? v.big : 'depot',
    night: Object.hasOwn(NIGHT_IMAGES, v.night) ? v.night : 'fazit', award: v.award !== false,
    card: typeof v.card === 'string' && /^[A-Z0-9.-]{1,16}$/.test(v.card) ? v.card : 'auto',
    font: fontKey(v.font), land: Object.hasOwn(LAND_CHOICES, v.land) ? v.land : 'aus', skip: v.skip !== false,
  };
}
/**
 * Einstellungen ändern ({qr, fill, range, big, night, award, card, font, land, skip}; fehlende bleiben) – big: 'depot' oder ein
 * gelistetes Kürzel, card: 'auto' oder ein Kürzel, font: Schlüssel aus FONT_CHOICES, land: aus LAND_CHOICES, skip: leere
 * Seiten überspringen (an/aus)
 */
export function setViewPrefs(g, p, { qr, fill, range, big, night, award, card, font, land, skip } = {}) {
  const next = { ...viewPrefs(p) };
  if (font !== undefined) { if (!Object.hasOwn(FONT_CHOICES, font)) throw new Error('Unbekannte Schriftgröße'); next.font = font; }
  if (land !== undefined) { if (!Object.hasOwn(LAND_CHOICES, land)) throw new Error('Unbekanntes Querformat'); next.land = land; }
  if (skip !== undefined) { if (typeof skip !== 'boolean') throw new Error('Leere Seiten überspringen: an oder aus'); next.skip = skip; }
  if (qr !== undefined) { if (typeof qr !== 'boolean') throw new Error('QR-Codes: an oder aus'); next.qr = qr; }
  if (fill !== undefined) { if (typeof fill !== 'boolean') throw new Error('Füllung: an oder aus'); next.fill = fill; }
  if (night !== undefined) { if (!Object.hasOwn(NIGHT_IMAGES, night)) throw new Error('Unbekanntes Nachtbild'); next.night = night; }
  if (award !== undefined) { if (typeof award !== 'boolean') throw new Error('Urkunde: an oder aus'); next.award = award; }
  if (range !== undefined) {
    if (!Object.hasOwn(CHART_RANGES, range)) throw new Error('Unbekannter Zeitraum für die Kursbilder');
    next.range = range;
  }
  if (big !== undefined && big !== null) {
    const b = String(big).trim();
    if (!b || b === 'depot') next.big = 'depot';
    else {
      const sym = b.toUpperCase();
      const s = /^[A-Z0-9.-]{1,16}$/.test(sym) ? g.stocks.get(sym) : null;
      if (!s || s.delisted) throw new Error(`Unbekanntes Kürzel „${b.slice(0, 16)}“`);
      next.big = sym;
    }
  }
  if (card !== undefined && card !== null) {
    const b = String(card).trim();
    if (!b || b === 'auto') next.card = 'auto';
    else {
      const sym = b.toUpperCase();
      const s = /^[A-Z0-9.-]{1,16}$/.test(sym) ? g.stocks.get(sym) : null;
      if (!s || s.delisted) throw new Error(`Unbekanntes Kürzel „${b.slice(0, 16)}“`);
      next.card = sym;
    }
  }
  p.eink = { ...(p.eink ?? {}), view: next };
  g.markDirty?.(p);
  return viewPrefs(p);
}
/** Auswahl für die Großanzeige im Spiel: Depotwerte (nach Wert) und Merkliste, dazu das gewählte Kürzel */
export function viewChoices(g, p) {
  const ok = (sym) => { const s = g.stocks?.get(sym); return !!s && !s.delisted; };
  const val = (sym) => Math.abs((p.positions?.[sym]?.qty ?? 0) * (g.stocks.get(sym)?.last ?? 0));
  const depot = Object.entries(p.positions ?? {}).filter(([sym, x]) => x && x.qty !== 0 && ok(sym)).map(([sym]) => sym).sort((a, b) => val(b) - val(a));
  const { big: cur, card } = viewPrefs(p);
  const syms = [...new Set([...depot, ...(p.watch ?? []).filter(ok), ...(cur !== 'depot' && ok(cur) ? [cur] : []), ...(card !== 'auto' && ok(card) ? [card] : [])])].slice(0, 40);
  return syms.map((sym) => ({ sym, name: String(g.stocks.get(sym)?.name ?? '').slice(0, 60), held: depot.includes(sym) }));
}
/** Zählung für den Diagnose-Export (diagsections.js, Abschnitt infomonitorAnsicht) – ohne Spieler und ohne Kürzel */
export function viewDiag(g) {
  const out = { spielerMitAuswahl: 0, qrAus: 0, flaecheAus: 0, zeitraum: { tag: 0, woche: 0, monat: 0 }, gross: { depot: 0, wert: 0 }, schrift: { normal: 0, gross: 0, sehrgross: 0 }, quer: 0, leereZeigen: 0, seiten: {} };
  for (const p of g.players?.values?.() ?? []) {
    if (!p?.eink) continue;
    if (p.eink.view) {
      out.spielerMitAuswahl++;
      const v = viewPrefs(p);
      if (!v.qr) out.qrAus++;
      if (!v.fill) out.flaecheAus++;
      out.zeitraum[v.range]++;
      out.gross[v.big === 'depot' ? 'depot' : 'wert']++;
      out.schrift[v.font]++;
      if (v.land !== 'aus') out.quer++;
      if (!v.skip) out.leereZeigen++;
    }
    for (const id of Array.isArray(p.eink.pages) ? p.eink.pages : []) if (LIVE_PAGE_IDS.includes(id)) out.seiten[id] = (out.seiten[id] ?? 0) + 1;
  }
  return out;
}

// ---------------------------------------------------------------- Sichtbarkeit
/**
 * Battle live nur im laufenden Battle, Abend- & Wochenendhandel nur außerhalb der Börsenzeit (geschlossen oder Vorbörse),
 * Chefbüro nur mit eigener Firma (Gründer oder Mitgründer), Wochenrückblick nur nach dem letzten Handelsschluss der Woche bis
 * zur nächsten Vorbörse (morepages.js weekVisible); Berichtssaison und Kampagne & HV nach eventpages.js eventVisible
 */
export function pageVisible(g, p, id, now = g?.clock?.now?.() ?? Date.now()) {
  if (EMPTY_SKIP.includes(id) && viewPrefs(p).skip && pageEmpty(g, p, id, now)) return false;
  if (EVENT_CONDITIONAL.includes(id)) return eventVisible(g, p, id);
  if (id === 'woche') return weekVisible(g);
  if (id === 'battle') { try { return !!g.bat?.active?.(p.id); } catch { return false; } }
  if (id === 'chef') { try { return !!g.firm?.firmOf?.(p.id); } catch { return false; } }
  if (id === 'abendhandel') return !LIVE_PHASES.includes(g.market?.phase);
  return true;
}
/**
 * Seiten, die ohne Inhalt nur einen Platzhalter zeigen würden; mit „Leere Seiten überspringen“ (Vorgabe an, viewPrefs skip)
 * fallen sie weg, solange sie leer sind – wer sie trotzdem sehen will, schaltet die Einstellung aus
 */
export const EMPTY_SKIP = ['merkliste', 'depotdetail', 'kurse', 'steckbrief', 'zeitung', 'orders', 'abstimmung', 'firma', NOTE_PAGE_ID, 'einladung', 'tipps', 'freigabe'];
const okWatch = (g, p) => (p.watch ?? []).some((x) => okSym(g, x));
const hasPos = (p) => Object.values(p.positions ?? {}).some((x) => x && x.qty !== 0);
/** Seite gerade ohne Inhalt? (günstige Prüfungen, ohne das Modell zu bauen; Zeitung über ihr Modell) */
export function pageEmpty(g, p, id, now = Date.now()) {
  try {
    switch (id) {
      case 'merkliste': return !okWatch(g, p);
      case 'depotdetail': return !hasPos(p);
      case 'kurse': case 'steckbrief': return !hasPos(p) && !okWatch(g, p);
      case 'zeitung': { const d = LESE_PAGES.zeitung.model(g, p, now, {}); return !!(d?.empty || d?.off); }
      case 'orders': return ordersEmpty(g, p, now);
      case 'abstimmung': return !(actState(g, p, 'abstimmung', now)?.view?.n > 0);
      case 'firma': { let f = null; try { f = g.firm?.firmOf?.(p.id); } catch { f = null; } return !f && !g.clubs?.clubOf?.(p.id); }
      case NOTE_PAGE_ID: return !noteState(p, now).live.length;
      case 'einladung': case 'tipps': case 'freigabe': return act2Empty(g, p, id, now);
      default: return false;
    }
  } catch { return false; }
}
/** Eingeschaltete Seiten, die gerade erscheinen (Reihenfolge bleibt); nie leer */
export function visiblePages(g, p, pages) {
  const v = pages.filter((id) => pageVisible(g, p, id));
  return v.length ? v : [pages.find((id) => !CONDITIONAL_PAGES.includes(id)) ?? 'markt'];
}

// ---------------------------------------------------------------- QR-Code je Seite (Deep-Link ins Spiel)
/** Hash-Route je Seite (pwacore.js navTarget, app.js öffnet den Bereich beim Start) */
export const QR_HASH = {
  markt: 'markt', meldungen: 'news', firma: 'gruender', aufgaben: 'fortschritt', merkliste: 'handeln', briefing: 'heute', nacht: 'heute',
  abend: 'depot', benachrichtigungen: 'post', kurse: 'depot', gross: 'depot', battle: 'battles', abendhandel: 'handeln', bedienung: 'hilfe', gesten: 'hilfe',
  boersennews: 'news', chef: 'gruender', termine: 'termine', rangliste: 'fortschritt', depotdetail: 'depot', woche: 'depot', urkunde: 'fortschritt',
  zeitung: 'news', steckbrief: 'markt', politik: 'parlament', konjunktur: 'markt',
  berichtssaison: 'termine', orders: 'depot', kampagne: 'depot',
  karte: 'parlament', saison: 'fortschritt', freunde: 'post', begriff: 'hilfe',
  einladung: 'battles', tipps: 'heute', freigabe: 'handeln', countdown: 'markt',
};
// Adresse des Spiels je Spieler: so, wie das Gerät den Server erreicht (Host seiner Anfrage, routes/eink.js) – nur im Speicher
const BASES = new Map();
const BASE_RE = /^https?:\/\/[A-Za-z0-9.:[\]-]{1,200}$/;
/** Adresse merken; weak = nur, wenn noch keine bekannt ist (Vorschau im Browser) */
export function rememberBase(pid, url, { weak = false } = {}) {
  const u = String(url ?? '').replace(/\/+$/, '');
  if (!pid || !BASE_RE.test(u) || (weak && BASES.has(pid))) return;
  if (BASES.get(pid) === u) return;
  BASES.delete(pid);
  BASES.set(pid, u);
  while (BASES.size > 5000) BASES.delete(BASES.keys().next().value);
}
/** Link des QR-Codes einer Seite oder null (abgeschaltet, Adresse unbekannt) */
export function qrLink(p, id, data) {
  if (!viewPrefs(p).qr) return null;
  const base = BASES.get(p.id);
  if (!base) return null;
  const h = id === 'gross' && data?.mode === 'wert' && data.sym ? `firma/${data.sym}` : id === 'steckbrief' && data?.card?.sym && !data.card.missing ? `firma/${data.card.sym}` : id === 'kampagne' && data?.items?.[0]?.sym ? `firma/${data.items[0].sym}` : QR_HASH[id] ?? 'heute';
  return `${base}/#${h}`;
}
const QR_CACHE = new Map();
/** QR-Code unten rechts (Modul 3 Pixel, ganzzahlig = scharfe Kanten): {svg, x, y, size} oder null */
export function qrBlock(url, right, bottom) {
  if (!url) return null;
  let m = QR_CACHE.get(url);
  if (m === undefined) {
    try { m = qrMatrix(url).modules; } catch { m = null; }
    QR_CACHE.set(url, m);
    while (QR_CACHE.size > 500) QR_CACHE.delete(QR_CACHE.keys().next().value);
  }
  if (!m) return null;
  const n = m.length, mod = 3, size = n * mod, x = right - size, y = bottom - size;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) d += `M${x + c * mod} ${y + r * mod}h${mod}v${mod}h-${mod}z`;
  return { svg: `<path d="${d}" fill="${K}" shape-rendering="crispEdges"/>`, x, y, size };
}

// ---------------------------------------------------------------- Kursbild (Modell)
const SLOTS = 96;   // höchstens so viele Punkte je Kursbild (Bildbreite ≈ 400 Pixel)
const HOUR = 3_600_000;
function thin(line, max = SLOTS) {
  if (line.length <= max) return line;
  const step = Math.ceil(line.length / max);
  return line.filter((_, i) => i % step === 0 || i === line.length - 1);
}
/** Uhrzeit ohne führende Null („9:00“) für Achse, Legende und Eröffnung */
export const hmS = (ts, tz) => { const p = tzParts(ts, tz); return `${p.hh}:${String(p.mm).padStart(2, '0')}`; };
const parseHm = (s, d) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? '')); return m ? [Number(m[1]), Number(m[2])] : d; };
const fr4 = (x) => Math.round(x * 1e4) / 1e4;
function chartFinish(range, line, slots, first, ref, extra = {}) {
  const ok = line.filter(Number.isFinite);
  return {
    range, line: ok, slots: Math.max(slots, ok.length), first, ref: Number.isFinite(ref) && ref > 0 ? r2(ref) : null,
    hi: ok.length ? Math.max(...ok) : null, lo: ok.length ? Math.min(...ok) : null, last: ok.at(-1) ?? null,
    cut: null, ticks: [], marks: [], breaks: [], since: null, ...extra,
  };
}

/**
 * Zeitachse des Tagescharts: Abschnitte [von, bis, Gewicht] ohne die handelsfreie Zeit dazwischen. Im Handel die Sitzung
 * (Eröffnung bis Schluss laut Kalender); danach die Sitzung bis zum tatsächlichen Schluss, der Abendhandel bis zu seinem
 * Ende (22:00) und die Fenster des Wochenendhandels seit dem Schluss, die schon begonnen haben (halb so breit).
 * null ohne bekannte Sitzung.
 * @returns {{segs: [number, number, number][], close: number|null}|null}
 */
export function dayFrame(g, live, now = Date.now()) {
  let pv = {};
  try { pv = g.phaseView?.() ?? {}; } catch { pv = {}; }
  const from = g.market?.openedAt || 0;
  if (live) {
    const to = pv.closeAt || 0;
    return from > 0 && to > from ? { segs: [[from, to, 1]], close: null } : null;
  }
  const close = g.market?.lastCloseAt || 0;
  if (!(from > 0 && close > from)) return null;
  const cfg = g.cfg ?? {}, tz = cfg.timezone;
  const segs = [[from, close, 1]];
  const turbo = cfg.timeMode === 'turbo';
  let eveEnd = 0;
  if (cfg.eveningTrading) {
    if (pv.after === 'evening' && pv.afterEndsAt > close) eveEnd = pv.afterEndsAt;
    else if (turbo) { const eve = Math.min(0.4, Math.max(0, cfg.turboEvening ?? 0)); eveEnd = eve > 0 ? close + eve * (cfg.dayMs || 0) : 0; }
    else { const p = tzParts(close, tz); const [h, m] = parseHm(cfg.eveningEnd, [22, 0]); eveEnd = zonedTs(p.y, p.m, p.d, h, m, tz); }
  }
  if (eveEnd > close) segs.push([close, eveEnd, 1]);
  if (!turbo && cfg.weekendTrading) {
    const [sh, sm] = parseHm(cfg.weekendStart, [10, 0]), [eh, em] = parseHm(cfg.weekendEnd, [18, 0]);
    const wk = [];
    for (let k = 0; k < 5; k++) {
      const p = tzParts(now - k * 86_400_000, tz);
      if (isTradingDate(p.y, p.m, p.d)) continue;
      const a = zonedTs(p.y, p.m, p.d, sh, sm, tz), b = zonedTs(p.y, p.m, p.d, eh, em, tz);
      if (a > Math.max(close, eveEnd) && a <= now && b > a) wk.unshift([a, b, 0.5]);
    }
    segs.push(...wk);
  }
  return { segs, close };
}
/** Lage eines Zeitpunkts auf der Achse (0…1); handelsfreie Zeit fällt auf den Beginn des nächsten Abschnitts */
function axisOf(segs) {
  const tot = segs.reduce((a, [x, y, w]) => a + w * (y - x), 0) || 1;
  return (t) => {
    let acc = 0;
    for (const [a, b, w] of segs) {
      if (t < a) return acc / tot;
      if (t <= b) return (acc + w * (t - a)) / tot;
      acc += w * (b - a);
    }
    return 1;
  };
}
/** Volle Stunden im Abschnitt [a, b] im Abstand step (in der Zeitzone der Börse), mit Abstand zu den Rändern */
function hourTicks(a, b, step, tz) {
  const out = [];
  if (!step) return out;
  const p = tzParts(a, tz);
  let t = zonedTs(p.y, p.m, p.d, p.hh, 0, tz) + HOUR;
  for (let n = 0; t < b && n < 48; t += HOUR, n++) {
    const h = tzParts(t, tz).hh;
    if (h % step === 0 && t - a >= 20 * 60_000 && b - t >= 20 * 60_000) out.push(t);
  }
  return out;
}
const stepFor = (span) => (span < 1.5 * HOUR ? 0 : span <= 4 * HOUR ? 1 : span <= 8 * HOUR ? 2 : span <= 13 * HOUR ? 3 : 6);

/**
 * Kursbild eines Werts. range 'tag': Minutenkerzen auf fester Zeitachse (dayFrame) mit SLOTS Fächern – im Handel füllt
 * sich das Bild von links; nach dem Schluss reicht die Achse bis zum Ende des Abendhandels (und über den Wochenendhandel),
 * die außerbörslichen Kurse stehen rechts der Schluss-Marke (cut: erster Index in line danach). Ein beendeter Abschnitt
 * ohne weitere Abschlüsse wird mit dem letzten Kurs bis zu seinem Ende fortgeschrieben (ein Kurs ohne Handel bleibt
 * stehen) – das ändert sich nur an Abschnittsgrenzen, nicht minütlich. Gestrichelt der Vortagesschluss.
 * 'woche'/'monat': Tagesschlusskurse (chartrange.js), gestrichelt der Schluss vor dem Zeitraum. Krypto (rund um die Uhr):
 * die letzten 24 Stunden auf fester Achse, Marken alle 6 Stunden.
 * ticks: Achsenbeschriftung [{at: 0…1, t: '12:00'}], marks: senkrechte Marken mit Text (Schluss), breaks: Grenzen
 * zwischen Abschnitten, since: „Verlauf ab“ (Kerzen fehlen ab der Eröffnung, etwa nach einem Neustart).
 */
export function chartOf(g, s, range = 'tag', live = LIVE_PHASES.includes(g.market?.phase), now = Date.now()) {
  if (range === 'woche' || range === 'monat') {
    let bars = [], base = null;
    try { const r = g.chartRange(s.symbol, range === 'woche' ? '1W' : '1M'); bars = r.bars ?? []; base = r.base; } catch { bars = []; }
    const line = thin(bars.map((b) => r2(b.c)).filter(Number.isFinite));
    return chartFinish(range, line, line.length, 0, base);
  }
  const tz = g.cfg?.timezone;
  const cms = Number(g.cfg?.candleMs) || 60_000;
  /** Kerzen in die Fächer der Achse legen; Lücken mit dem letzten Kurs füllen */
  const place = (segs, { close = null, fillEnded = false } = {}) => {
    const pos = axisOf(segs);
    const slot = (t) => Math.round(pos(t) * (SLOTS - 1));
    const open = segs[0][0], end = segs.at(-1)[1];
    const vals = new Array(SLOTS).fill(null);
    const cutSlot = close ? slot(close) : null;
    let firstT = null, lastSlot = -1;
    for (const c of s.candles ?? []) {
      if (!Number.isFinite(c.c) || c.t < open - cms || c.t > end + 60_000) continue;
      let i = slot(c.t);
      if (close && c.t > close) i = Math.min(SLOTS - 1, Math.max(i, cutSlot + 1));
      vals[i] = c.c;
      if (firstT === null) firstT = c.t;
      lastSlot = Math.max(lastSlot, i);
    }
    const first = vals.findIndex((v) => v !== null);
    if (first < 0) return { line: [], first: 0, cut: null, firstT: null, pos };
    let last = lastSlot;
    if (fillEnded) for (const [, b] of segs) if (b <= now) last = Math.max(last, slot(b));
    for (let i = first + 1; i <= last; i++) if (vals[i] === null) vals[i] = vals[i - 1];   // Lücken: letzter Kurs bleibt
    const line = vals.slice(first, last + 1).map(r2);
    const cut = cutSlot !== null && cutSlot + 1 <= last ? Math.max(0, cutSlot + 1 - first) : null;
    return { line, first, cut, firstT, pos };
  };
  if (s.allDay) {
    const endT = (s.candles ?? []).at(-1)?.t ?? 0;
    if (!endT) return chartFinish('tag', [], SLOTS, 0, null);
    const segs = [[endT - 24 * HOUR, endT, 1]];
    const r = place(segs);
    const ticks = hourTicks(segs[0][0], endT, 6, tz).map((t) => ({ at: fr4(r.pos(t)), t: hmS(t, tz) }));
    const since = r.firstT !== null && r.firstT > segs[0][0] + 30 * 60_000 ? hmS(r.firstT, tz) : null;
    return chartFinish('tag', r.line, SLOTS, r.first, null, { ticks, since });
  }
  // Vortagesschluss: in der Vorbörse eines neuen Tags ist prevClose schon der Schluss der gezeigten Sitzung
  const ref = g.market?.phase === 'preopen' ? null : s.prevClose;
  const fm = dayFrame(g, live, now);
  if (!fm) return chartFinish('tag', [], SLOTS, 0, ref);
  const { segs, close } = fm;
  const r = place(segs, { close, fillEnded: !live });
  const pos = r.pos;
  // Achse: Eröffnung, volle Stunden, Schluss laut Kalender; nach dem Schluss Ende des Abendhandels und Wochenendtage
  const cfg = g.cfg ?? {};
  const sess = segs[0];
  let closeLbl = sess[1];
  if (!live && cfg.timeMode !== 'turbo') {
    const p = tzParts(sess[1], tz);
    const [h, m] = parseHm(cfg.closeTime, [p.hh, p.mm]);
    const official = zonedTs(p.y, p.m, p.d, h, m, tz);
    if (official > sess[0] && official <= sess[1]) closeLbl = official;
  }
  const ticks = [{ at: 0, t: hmS(sess[0], tz) }];
  for (const t of hourTicks(sess[0], closeLbl, stepFor(closeLbl - sess[0]), tz)) ticks.push({ at: fr4(pos(t)), t: hmS(t, tz) });
  ticks.push({ at: fr4(pos(closeLbl)), t: hmS(closeLbl, tz) });
  const breaks = [];
  for (const [a, b, w] of segs.slice(1)) {
    if (w < 1) {   // Wochenendhandel: Grenze mit Wochentag statt der Uhrzeit davor
      const at = fr4(pos(a));
      breaks.push(at);
      for (let i = ticks.length - 1; i >= 0; i--) if (Math.abs(ticks[i].at - at) < 0.02) ticks.splice(i, 1);
      ticks.push({ at, t: wd(a, tz) });
    }
    ticks.push({ at: fr4(pos(b)), t: hmS(b, tz) });
  }
  const marks = close && segs.length > 1 ? [{ at: fr4(pos(close)), t: 'Schluss' }] : [];
  const late = r.firstT !== null && r.firstT > sess[0] + Math.max(15 * 60_000, (2 * (sess[1] - sess[0])) / SLOTS) && r.firstT < sess[1];
  return chartFinish('tag', r.line, SLOTS, r.first, ref, { cut: r.cut, ticks, marks, breaks, since: late ? hmS(r.firstT, tz) : null });
}

// ---------------------------------------------------------------- Modelle
const isLive = (g) => LIVE_PHASES.includes(g.market?.phase);
const held = (p, sym) => { const q = p.positions?.[sym]?.qty ?? 0; return q > 0 ? 'Depot' : q < 0 ? 'Short' : ''; };
const okSym = (g, sym) => { const s = g.stocks?.get(sym); return !!s && !s.delisted; };
/** Depotwerte nach Wert (long und short) */
function depotSyms(g, p, filter = () => true) {
  const val = (sym) => Math.abs((p.positions?.[sym]?.qty ?? 0) * (g.stocks.get(sym)?.last ?? 0));
  return Object.entries(p.positions ?? {}).filter(([sym, x]) => x && x.qty !== 0 && okSym(g, sym) && filter(g.stocks.get(sym))).map(([sym]) => sym).sort((a, b) => val(b) - val(a));
}

/** Phase der Seite außerhalb des Handels: 'after' (Abend-/Wochenendhandel offen) oder 'morgen' (vorbei, Vorbörse) */
function offMode(g, live) {
  if (live) return null;
  let pv = {};
  try { pv = g.phaseView?.() ?? {}; } catch { pv = {}; }
  return pv.after ? 'after' : 'morgen';
}
/** Eröffnung „heute“, „morgen“ oder Wochentag, vom Zeitpunkt now aus */
function openDay(ts, now, tz) {
  if (sameDay(ts, now, tz)) return 'heute';
  return sameDay(ts, now + 86_400_000, tz) ? 'morgen' : wd(ts, tz);
}
/** nächste Eröffnung laut Kalender oder null */
function nextOpen(g) {
  let pv = {};
  try { pv = g.phaseView?.() ?? {}; } catch { pv = {}; }
  return Number.isFinite(pv.openAt) && pv.openAt > 0 ? pv.openAt : null;
}

/**
 * Eine klare Kurszeile je Wert (Kurse, Großanzeige; offex.js): im Handel und bei Krypto der Kurs. Außerhalb ohne
 * außerbörslichen Kurs groß der Schlusskurs mit Tagesveränderung, darunter ausgeschrieben die voraussichtliche Eröffnung
 * (vorbörsliche Indikation). Mit Abend-/Wochenendkurs groß dieser Kurs mit Veränderung zum Schluss, darunter der Schluss.
 * subs: Varianten der Zeile darunter, die längste zuerst (die Zeichnung nimmt die erste, die passt). gap: erwartete
 * Eröffnung für das Kursbild (nur nach dem Abend-/Wochenendhandel und in der Vorbörse).
 */
function quoteOf(g, s, { live, mode, now }) {
  const tz = g.cfg.timezone;
  const unit = s.kind === 'bond' ? '' : '€';
  const out = { px: r2(s.last), ch: p2(dayChangePct(s)), tag: '', subs: [], gap: null };
  if (live || s.allDay) return out;
  const ah = afterView(s);
  const ind = indication(g, s);
  const openAt = nextOpen(g);
  const day = openAt ? openDay(openAt, now, tz) : '';
  const at = mode === 'morgen' && openAt ? ` ${hmS(openAt, tz)}` : '';
  const indTxt = ind ? `${money(ind.price, unit)} (${pct(ind.change)})` : '';
  const ero = ind ? [`Eröffnung ${day}${at} voraussichtlich ${indTxt}`, `Eröffnung ${day}${at} vorauss. ${indTxt}`, `Eröffnung vorauss. ${money(ind.price, unit)}`] : [];
  if (mode === 'morgen' && ind) out.gap = { px: r2(ind.price), ch: p2(ind.change) };
  if (!ah) {
    const close = s.close > 0 ? s.close : s.last;
    out.px = r2(close);
    out.tag = 'Schluss';
    // Vorbörse eines neuen Tags: prevClose ist schon dieser Schluss – keine Veränderung erfinden
    out.ch = g.market?.phase === 'preopen' && Math.abs(close - s.prevClose) < 1e-9 ? null : p2(dayChangePct(s));
    out.subs = ero;
    return out;
  }
  const venue = ah.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel';
  const closeTxt = `Schluss ${money(s.close, unit)} (${pct(sessionChangePct(s))})`;
  const last = Number.isFinite(ah.ts) ? `zuletzt ${when(ah.ts, now, tz)}` : '';
  out.px = r2(ah.price);
  out.tag = venue;
  out.subs = [
    ...(mode === 'morgen' ? ero.slice(0, 2).map((e) => `${closeTxt} · ${e}`) : []),
    ...(mode === 'morgen' && ind ? [`Schluss ${money(s.close, unit)} · ${ero[2]}`] : []),
    ...(last ? [`${closeTxt} · ${venue} ${last}`, `${closeTxt} · ${last}`] : []),
    closeTxt, `Schluss ${money(s.close, unit)}`,
  ];
  return out;
}

/**
 * Kopfzeile außerhalb des Handels: Abend-/Wochenendhandel nur, wenn einer der gezeigten Werte dort einen Kurs hat;
 * sonst „Börse zu · Eröffnung Do 9:00“ (statt „Abendhandel bis 22:00“ über lauter Schlusskursen)
 */
function statusFor(g, now, stocks) {
  const st = marketStatus(g, now);
  let pv = {};
  try { pv = g.phaseView?.() ?? {}; } catch { pv = {}; }
  if (!pv.after || stocks.some((s) => afterView(s))) return st;
  const open = nextOpen(g);
  const tz = g.cfg.timezone;
  return open ? `Börse zu · Eröffnung ${sameDay(open, now, tz) ? '' : `${wd(open, tz)} `}${hmS(open, tz)}` : 'Börse geschlossen';
}

/**
 * Statt „Noch kein Verlauf“ (Tageschart ohne Minutenkerzen, etwa vor der Eröffnung): letzter Kurs, Spanne des letzten Monats
 * (Tagesschlusskurse) und der Handelsbeginn – höchstens drei kurze Zeilen
 */
function noLineInfo(g, s, live, now) {
  const tz = g.cfg.timezone;
  const unit = s.kind === 'bond' ? '' : ' €';
  const out = [];
  const last = s.close > 0 && !live ? s.close : s.last;
  if (Number.isFinite(last)) out.push(`${live ? 'Letzter Kurs' : 'Schluss'} ${num(last, 2)}${unit}`);
  try {
    const bars = (g.chartRange?.(s.symbol, '1M')?.bars ?? []).map((b) => b.c).filter(Number.isFinite);
    if (bars.length >= 2) out.push(`1 Monat ${num(Math.min(...bars), 2)} – ${num(Math.max(...bars), 2)}${unit}`);
  } catch { /* kein Verlauf verfügbar */ }
  const open = !live && !s.allDay ? nextOpen(g) : null;
  if (open && open > now) out.push(`Handel beginnt ${sameDay(open, now, tz) ? 'um' : wd(open, tz)} ${hmS(open, tz)}`);
  return out;
}
/** Kursbild mit Ersatzzeilen, wenn es keinen Verlauf gibt */
function chartWithInfo(g, s, range, live, now) {
  const c = chartOf(g, s, range, live, now);
  if (c.line.length < 2) c.info = noLineInfo(g, s, live, now);
  return c;
}

export const KURSE_ROWS = 4;
/** Kurse: bis zu 4 Kursbilder – die größten Depotwerte (höchstens 2, wenn auch die Merkliste Werte hat) und die Merkliste */
function kurseModel(g, p, now) {
  const vp = viewPrefs(p);
  const live = isLive(g);
  const mode = offMode(g, live);
  const depot = depotSyms(g, p);
  const watch = (p.watch ?? []).filter((x) => okSym(g, x) && !depot.slice(0, 2).includes(x));
  const all = [...new Set([...depot, ...(p.watch ?? []).filter((x) => okSym(g, x))])];
  const pick = [...new Set([...depot.slice(0, watch.length ? 2 : KURSE_ROWS), ...watch, ...depot])].slice(0, KURSE_ROWS);
  const items = pick.map((sym) => {
    const s = g.stocks.get(sym);
    const q = quoteOf(g, s, { live, mode, now });
    return {
      sym, name: String(s.name ?? '').slice(0, 60), held: held(p, sym), unit: s.kind === 'bond' ? '' : '€',
      px: q.px, ch: q.ch, tag: q.tag, subs: q.subs, gap: vp.range === 'tag' ? q.gap : null,
      chart: chartWithInfo(g, s, vp.range, live, now),
    };
  });
  const tz = g.cfg.timezone;
  let span = vp.range === 'woche' ? '1 Woche · gestrichelt = Schluss davor' : vp.range === 'monat' ? '1 Monat · gestrichelt = Schluss davor' : '';
  if (vp.range === 'tag') {
    // Legende: Handelstag mit Sitzungszeiten (wie an der Achse); in der Vorbörse ohne Vortageslinie
    const c = items.find((it) => !g.stocks.get(it.sym).allDay)?.chart;
    const fm = dayFrame(g, live, now);
    const tk = c?.ticks ?? [];
    const closeTk = c?.marks?.length ? tk.find((t) => Math.abs(t.at - c.marks[0].at) < 0.03) : tk.at(-1);
    const day = fm ? `${live ? 'Heute' : wd(fm.segs[0][0], tz)} ${hmS(fm.segs[0][0], tz)}–${closeTk?.t ?? hmS(fm.segs[0][1], tz)}` : live ? 'Heute' : 'Letzter Handelstag';
    span = c ? `${day}${c.ref !== null ? ' · gestrichelt = Vortag' : ''}` : 'Letzte 24 Stunden';
  }
  return { range: vp.range, fill: vp.fill, live, mode, span, status: statusFor(g, now, pick.map((x) => g.stocks.get(x))), total: all.length, items };
}

/** Großanzeige: Depotwert oder ein Kürzel, mit Tagesveränderung (Basis wie im Spiel: dayBase), Uhrzeit des Stands, Börsenstatus */
function bigModel(g, p, now) {
  const tz = g.cfg.timezone;
  const vp = viewPrefs(p);
  const live = isLive(g);
  const status = marketStatus(g, now);
  const s = vp.big !== 'depot' ? g.stocks.get(vp.big) : null;
  if (s && !s.delisted) {
    const mode = offMode(g, live);
    const ah = !live ? afterView(s) : null;
    const lc = g.market?.lastCloseAt;
    const q = quoteOf(g, s, { live, mode, now });
    const kind = s.allDay ? 'Kurs rund um die Uhr' : live ? 'Börsenkurs' : ah ? `außerbörslich (${ah.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'})` : 'Schlusskurs';
    const clock = s.allDay || live ? hm(now, tz) : ah && Number.isFinite(ah.ts) ? when(ah.ts, now, tz) : Number.isFinite(lc) && lc > 0 ? when(lc, now, tz) : '';
    return {
      mode: 'wert', sym: s.symbol, name: String(s.name ?? '').slice(0, 60), held: held(p, s.symbol), unit: s.kind === 'bond' ? '' : '€',
      px: q.px, ch: q.ch, kind, clock, status: s.allDay ? status : statusFor(g, now, [s]), close: ah ? r2(s.close) : null,
      day: !live && !s.allDay && Number.isFinite(lc) && lc > 0 ? wd(lc, tz) : '',
      subs: q.subs, gap: q.gap, chart: chartWithInfo(g, s, 'tag', live, now),
    };
  }
  const pf = g.portfolio(p);
  const anyAh = !live && pf.positions.some((x) => afterView(g.stocks.get(x.symbol)));
  const top = pf.positions.slice().sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0];
  return {
    mode: 'depot', equity: Math.round(pf.equity), dayEur: Math.round(pf.dayPnL), dayPct: p2(pf.dayPnLPct), ret: p2(pf.returnPct),
    positions: pf.positions.length, top: top ? { sym: top.symbol, ch: p2(top.dayChange) } : null,
    kind: live ? 'mit Börsenkursen' : anyAh ? 'mit außerbörslichen Kursen' : 'zu Schlusskursen', clock: hm(now, tz), status,
    missing: vp.big !== 'depot' ? vp.big : null,
  };
}

/** Clan-Wochenziel „Feierabend“ (afterhours.js) oder null */
function clanGoal(g, p) {
  try {
    const c = g.after?.clanView?.(p);
    return c ? { name: String(c.name ?? '').slice(0, 40), pts: c.pts ?? 0, goal: c.goal ?? 0, done: !!c.done, mine: c.mine ?? 0 } : null;
  } catch { return null; }
}

/** Battle live: Stand, Rang, Abstand, Restzeit; dazu das Clan-Wochenziel */
function battleModel(g, p, now) {
  const tz = g.cfg.timezone;
  const clan = clanGoal(g, p);
  let bt = null;
  try { bt = g.bat?.active?.(p.id) ?? null; } catch { bt = null; }
  if (!bt) return { active: false, clan };
  const v = g.bat.view(bt, p.id);
  const meA = bt.a === p.id;
  const oppId = meA ? bt.b : bt.a;
  const opp = String((meA ? bt.bName : bt.aName) ?? g.players.get(oppId)?.name ?? 'Rivale').slice(0, 24);
  const mine = Math.round((meA ? v.aReturn : v.bReturn) * 10) / 10, theirs = Math.round((meA ? v.bReturn : v.aReturn) * 10) / 10;
  const lead = Math.round((mine - theirs) * 10) / 10;
  const end = Number.isFinite(v.endsAt) ? v.endsAt : null;
  let acct = null;
  try {
    const accId = bt.mode !== 'classic' ? (meA ? bt.aAcc : bt.bAcc) : null;
    const acc = accId ? g.battleAccounts?.get?.(accId) : null;
    if (acc) acct = Math.round(g.equity(acc));
  } catch { acct = null; }
  return {
    active: true, opp, mode: String(bt.modeName ?? 'Battle').slice(0, 40), tour: bt.tournament?.name ? String(bt.tournament.name).slice(0, 40) : '',
    points: !!bt.wkKind, mine, theirs, lead, rank: lead >= 0 ? 1 : 2, of: 2,
    countdown: end ? countdown(end - now) || 'gleich vorbei' : '', ends: end ? when(end, now, tz) : '',
    paused: bt.paused ? (Number.isFinite(bt.resumeAt) ? `Battle-Uhr ruht bis ${when(bt.resumeAt, now, tz)}` : 'Battle-Uhr ruht') : '',
    acct, clan,
  };
}

export const AH_ROWS = 5;
/** Abend- und Wochenendhandel: Market-Maker-Quote, außerbörsliche Kurse, Indikation zur Eröffnung, Countdown */
function afterModel(g, p, now) {
  const tz = g.cfg.timezone;
  const live = isLive(g);
  let pv = {};
  try { pv = g.phaseView?.() ?? {}; } catch { pv = {}; }
  const venue = live ? null : pv.after ?? null;
  const title = live ? marketStatus(g, now) : venue ? `${venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'} bis ${hm(pv.afterEndsAt, tz)}` : 'Kein außerbörslicher Handel';
  const day = (ts) => (sameDay(ts, now, tz) ? '' : `${wd(ts, tz)} `);
  const preAt = g.market?.phase === 'closed' && Number.isFinite(pv.nextPreOpen) && pv.nextPreOpen > now ? pv.nextPreOpen : null;
  const openAt = !live && Number.isFinite(pv.openAt) && pv.openAt > now ? pv.openAt : null;
  const target = preAt ?? openAt;
  const next = live ? null : {
    text: [preAt ? `Vorbörse ${day(preAt)}${hm(preAt, tz)}` : '', openAt ? `Eröffnung ${preAt && sameDay(preAt, openAt, tz) ? '' : day(openAt)}${hm(openAt, tz)}` : ''].filter(Boolean).join(' · '),
    to: preAt ? 'bis zur Vorbörse' : 'bis zur Eröffnung', countdown: target ? countdown(target - now) : '',
  };
  const noCrypto = (s) => !s.allDay;
  const depot = depotSyms(g, p, noCrypto);
  const syms = [...new Set([...depot, ...(p.watch ?? []).filter((x) => okSym(g, x) && noCrypto(g.stocks.get(x)))])];
  const rows = live ? [] : syms.slice(0, AH_ROWS).map((sym) => {
    const s = g.stocks.get(sym);
    let q = null;
    try { q = g.ex.eveningQuote(s); } catch { q = null; }
    const ah = afterView(s);
    const ind = indication(g, s);
    return {
      sym, name: String(s.name ?? '').slice(0, 60), held: held(p, sym), unit: s.kind === 'bond' ? '' : '€',
      close: r2(s.close > 0 ? s.close : s.last), ch: p2(sessionChangePct(s)),
      bid: q ? r2(q.bid) : null, ask: q ? r2(q.ask) : null,
      ah: ah ? { px: r2(ah.price), ch: p2(ah.change), at: Number.isFinite(ah.ts) ? when(ah.ts, now, tz) : '', venue: ah.venue } : null,
      ind: ind ? { px: r2(ind.price), ch: p2(ind.change) } : null,
    };
  });
  return { live, venue, title, next, rows, more: live ? 0 : Math.max(0, syms.length - rows.length), total: syms.length, status: marketStatus(g, now) };
}

/** Modell einer Seite dieses Moduls */
export function liveModel(g, p, id, now) {
  return id === 'kurse' ? kurseModel(g, p, now) : id === 'gross' ? bigModel(g, p, now) : id === 'battle' ? battleModel(g, p, now) : afterModel(g, p, now);
}

// ---------------------------------------------------------------- SVG

/** Markierung „DEPOT“/„SHORT“ (schwarzes Kästchen); liefert {svg, w} */
export function badge(x, yTop, text, size = 12) {
  if (!text) return { svg: '', w: 0 };
  const lbl = text.toUpperCase();
  const fs = effSize(size);   // gezeichnete Größe (Mindestschrift, textstyle.js)
  const w = Math.ceil(textWidth(lbl, size, { weight: 700 }) + 0.6 * lbl.length + 12);
  return { svg: `${R(Math.round(x), Math.round(yTop), w, fs + 5, { fill: K, r: 4 })}${T(x + 6, yTop + fs, lbl, { size, w: 700, c: WH, ls: 0.6 })}`, w, h: fs + 5 };
}
/** Markierung mit Rahmen (Depot/Merkliste neben Terminen und Meldungen), rechtsbündig an xr; liefert {svg, w} */
export function outlineBadge(xr, yTop, text, size = 12) {
  if (!text) return { svg: '', w: 0 };
  const lbl = text.toUpperCase();
  const fs = effSize(size);
  const w = Math.ceil(textWidth(lbl, size, { weight: 700 }) + 0.6 * lbl.length + 12);
  const x = Math.round(xr - w);
  return { svg: `${R(x + 1, Math.round(yTop) + 1, w - 2, fs + 4, { stroke: K, sw: 2, r: 4 })}${T(x + 6, yTop + fs, lbl, { size, w: 700, ls: 0.6 })}`, w };
}
const money = (x, unit) => (Number.isFinite(x) ? `${num(x, 2)}${unit ? ` ${unit}` : ''}` : '–');

/** Höhe der Zeitachse unter dem Kursbild (Striche und Uhrzeiten) */
export const AXIS_H = 21;
/**
 * Kursbild als scharfe 1-Bit-Linie (crispEdges) mit Achsenmarken rechts: Hoch oben, Tief unten, letzter Kurs (bzw. Schluss)
 * schwarz hinterlegt auf seiner Höhe; gestrichelt die Bezugslinie (Vortag bzw. Schluss vor dem Zeitraum); optional die
 * Fläche unter der Linie gerastert. Tageschart: Zeitachse unten (c.ticks), senkrechte Schluss-Marke, außerbörsliche Kurse
 * rechts davon dünn gepunktet, „Verlauf ab“ im leeren Bereich, wenn Kerzen ab der Eröffnung fehlen. gap: erwartete
 * Eröffnung als Pfeil am rechten Rand. Alle Beschriftungen bleiben im Kasten x…x+w, y…y+h.
 */
export function chartSvg(c, x, y, w, h, { fill = 'raster', unit = '', lw = 3, labels = true, size = 16, gap = null } = {}) {
  const mode = fill === true ? 'raster' : fill || null;   // Flächen: 'raster' | 'gray' | null (eink/shade.js)
  const o = [];
  const lab = labels ? Math.max(84, Math.ceil(Math.max(textWidth(num(c.hi ?? 0, 2), size, { weight: 700 }), textWidth(num(c.lo ?? 0, 2), size, { weight: 700 })) + 22)) : 0;
  const cw = w - lab;
  const axis = (c.ticks?.length ?? 0) > 0 && h >= 50;
  const ph = axis ? h - AXIS_H : h;   // Höhe der Kursfläche
  if (c.line.length < 2) {
    // kein Verlauf (vor der ersten Minute, nach einem Neustart): stattdessen letzter Kurs, Monatsspanne, Handelsbeginn
    const info = (c.info?.length ? c.info : ['Noch kein Verlauf']).slice(0, Math.max(1, Math.floor((h - 4) / 24)));
    const y0 = y + Math.max(20, Math.round((h - info.length * 24) / 2) + 16);
    info.forEach((t, i) => o.push(T(x, y0 + i * 24, fit(t, 18, w, { weight: 600 }), { size: 18, w: 600 })));
    return o.join('');
  }
  const gp = gap && Number.isFinite(gap.px) ? gap.px : null;
  const vals = [...c.line, ...(c.ref !== null ? [c.ref] : []), ...(gp !== null ? [gp] : [])];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < Math.abs(hi) * 0.002 || hi === lo) { const e = Math.abs(hi) * 0.001 || 0.01; lo -= e; hi += e; }
  const Y = (v) => y + 4 + (1 - (v - lo) / (hi - lo)) * (ph - 8);
  const X = (i) => x + ((c.first + i) / Math.max(1, c.slots - 1)) * cw;
  const XA = (at) => x + at * cw;
  const pt = (v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`;
  const cut = Number.isInteger(c.cut) && c.cut > 0 && c.cut < c.line.length ? c.cut : null;
  const main = cut ? c.line.slice(0, cut) : c.line;
  const pts = main.map(pt);
  const end = main.length - 1;
  o.push(shadeDefs(mode));
  // Abendhandels-Zone (rechts der Schluss-Marke bis zum Ende der Achse) hinterlegt, Fläche unter der Linie der Sitzung hell
  const close = (c.marks ?? []).find((m) => m.t === 'Schluss');
  if (close && zoneFill(mode)) { const zx = Math.round(XA(close.at)); if (x + cw - zx >= 2) o.push(R(zx, y + 14, Math.round(x + cw - zx), Math.round(ph - 14), { fill: zoneFill(mode) })); }
  if (main.length > 1) o.push(areaPath(pts, y + ph, mode));
  o.push(Ln(x, y + ph, x + cw, y + ph, K, 1.5));
  if (c.ref !== null) o.push(`<line x1="${x}" y1="${Y(c.ref).toFixed(0)}" x2="${x + cw}" y2="${Y(c.ref).toFixed(0)}" stroke="${K}" stroke-width="2" stroke-dasharray="7 6" shape-rendering="crispEdges"/>`);
  // Grenzen zwischen Abschnitten (Wochenendhandel) und Schluss-Marke
  for (const b of c.breaks ?? []) o.push(`<line x1="${XA(b).toFixed(0)}" y1="${y + 2}" x2="${XA(b).toFixed(0)}" y2="${y + ph}" stroke="${K}" stroke-width="1" stroke-dasharray="1 3" shape-rendering="crispEdges"/>`);
  for (const m of c.marks ?? []) {
    const mx = Math.round(XA(m.at));
    o.push(`<line x1="${mx}" y1="${y + 14}" x2="${mx}" y2="${y + ph}" stroke="${K}" stroke-width="1.5" stroke-dasharray="3 3" shape-rendering="crispEdges"/>`);
    const tw = textWidth(m.t, 12, { weight: 600 });
    const tx = Math.max(x, Math.min(x + cw - tw, mx - tw / 2));
    o.push(R(tx - 2, y, tw + 4, effSize(12) + 2, { fill: WH }), T(tx, y + effSize(12) - 3, m.t, { size: 12, w: 600 }));
  }
  if (main.length > 1) o.push(`${halo(pts, lw, mode)}<polyline points="${pts.join(' ')}" fill="none" stroke="${K}" stroke-width="${lw}" stroke-linejoin="round" stroke-linecap="round" shape-rendering="crispEdges"/>`);
  // außerbörslich (Abend-/Wochenendhandel): dünn gepunktet, ab dem letzten Punkt der Sitzung
  if (cut) {
    const ap = c.line.slice(cut - 1).map((v, i) => pt(v, cut - 1 + i));
    o.push(halo(ap, 2, mode));
    o.push(`<polyline points="${ap.join(' ')}" fill="none" stroke="${K}" stroke-width="2" stroke-dasharray="4 3" shape-rendering="crispEdges"/>`);
  }
  // erwartete Eröffnung: Pfeil vom letzten Kurs am rechten Rand
  if (gp !== null) {
    const gx = Math.round(x + cw - 4), y0 = Y(c.last), y1 = Y(gp);
    if (X(c.line.length - 1) < gx - 2) o.push(`<line x1="${X(c.line.length - 1).toFixed(1)}" y1="${y0.toFixed(1)}" x2="${gx}" y2="${y0.toFixed(1)}" stroke="${K}" stroke-width="2" stroke-dasharray="2 3" shape-rendering="crispEdges"/>`);
    if (Math.abs(y1 - y0) >= 9) {
      const up = y1 < y0, hd = 7;
      o.push(Ln(gx, y0.toFixed(1), gx, (up ? y1 + hd : y1 - hd).toFixed(1), K, 2.5));
      o.push(`<path d="M${gx - 5} ${(up ? y1 + hd : y1 - hd).toFixed(1)} L${gx + 5} ${(up ? y1 + hd : y1 - hd).toFixed(1)} L${gx} ${y1.toFixed(1)} Z" fill="${K}"/>`);
    } else o.push(`<path d="M${gx} ${(y1 - 5).toFixed(1)} L${gx + 5} ${y1.toFixed(1)} L${gx} ${(y1 + 5).toFixed(1)} L${gx - 5} ${y1.toFixed(1)} Z" fill="${K}"/>`);
  }
  // „Verlauf ab 12:30“: Kerzen fehlen ab der Eröffnung – Hinweis im leeren Bereich (sonst oben links)
  if (c.since) {
    const txt = `Verlauf ab ${c.since}`;
    const room = X(0) - x - 4;
    const fz = effSize(13);
    const fits = [[txt, 13], [`ab ${c.since}`, 13]].map(([t, z]) => ({ t, z, w: textWidth(t, z, { weight: 600 }) })).find((f) => f.w <= room);
    if (fits) {
      const tx = x + Math.max(0, (room - fits.w) / 2);
      o.push(R(tx - 2, y + ph / 2 - fz / 2 - 2, fits.w + 4, fz + 4, { fill: WH }), T(tx, y + ph / 2 + fz * 0.36, fits.t, { size: fits.z, w: 600 }));
    } else o.push(R(x, y + 1, textWidth(txt, 13, { weight: 600 }) + 4, fz + 3, { fill: WH }), T(x + 2, y + fz - 1, txt, { size: 13, w: 600 }));
  }
  // Zeitachse: Striche und Uhrzeiten, Überlappungen fallen weg (Ränder und Schluss zuerst)
  if (axis) {
    const ts = 12, cand = c.ticks.map((t) => {
      const tx = XA(t.at), tw = textWidth(t.t, ts, { weight: 500 });
      const left = Math.max(x, Math.min(x + cw - tw, tx - tw / 2));
      return { ...t, tx, tw, left, prio: t.at === 0 || t.at === 1 || (c.marks ?? []).some((m) => Math.abs(m.at - t.at) < 0.02) ? 0 : 1 };
    });
    const kept = [];
    for (const t of [...cand].sort((a, b) => a.prio - b.prio || a.at - b.at)) {
      if (kept.some((k) => t.left < k.left + k.tw + 8 && k.left < t.left + t.tw + 8)) continue;
      kept.push(t);
    }
    for (const t of cand) {
      o.push(Ln(Math.round(t.tx), y + ph, Math.round(t.tx), y + ph + 4, K, 1.5));
      if (kept.includes(t)) o.push(T(t.left, y + h - 1, t.t, { size: ts, w: 500, c: D }));
    }
  }
  if (!labels) return o.join('');
  // Achsenmarken: Hoch, Tief und letzter Kurs (Überdeckung vermeiden; alles innerhalb der Kursfläche)
  const lx = x + cw + 8;
  const yHi = Y(c.hi), yLo = Y(c.lo), yLast = Y(c.last);
  const bh = size + 8;
  const boxY = Math.max(y, Math.min(y + ph - bh, yLast - bh / 2));
  o.push(Ln(x + cw, yHi, x + cw + 5, yHi, K, 2), Ln(x + cw, yLo, x + cw + 5, yLo, K, 2));
  const cap = Math.round(size * 0.74);   // Höhe der Ziffern über der Grundlinie
  const hiY = Math.max(y + cap, Math.min(y + ph, yHi + size * 0.35)), loY = Math.max(y + cap, Math.min(y + ph, yLo + size * 0.35));
  const clash = (ty) => ty > boxY - 2 && ty - cap < boxY + bh + 2;
  if (!clash(hiY)) o.push(T(lx, hiY, num(c.hi, 2), { size, w: 600 }));
  if (!clash(loY) && c.lo !== c.hi && Math.abs(loY - hiY) > cap + 2) o.push(T(lx, loY, num(c.lo, 2), { size, w: 600 }));
  o.push(R(lx - 4, boxY, x + w - lx + 4, bh, { fill: K, r: 4 }));
  o.push(T(x + w - 4, boxY + bh - 6, num(c.last, 2), { size, w: 700, c: WH, a: 'end' }));
  return o.join('');
}

function emptyBox(y, title, lines, B) {
  const o = [];
  const ls = wrap(lines, 19, CW - 40, 5);
  const h = Math.min(B - y, 84 + ls.length * lh(19, 26));
  o.push(R(PX + 1, y + 1, CW - 2, h, { stroke: D, sw: 2, r: 14 }));
  o.push(T(PX + 20, y + 48, fit(title, 26, CW - 40, { family: 'Inter Display', weight: 700 }), { size: 26, w: 700, fam: 'Inter Display' }));
  ls.forEach((l, i) => o.push(T(PX + 20, y + 84 + i * lh(19, 26), l, { size: 19, c: D })));
  return o.join('');
}

/** erste Variante, die in die Breite passt (sonst die letzte, gekürzt) */
export function firstFit(subs, size, width, weight = 600) {
  return fitLine(subs, [size], width, weight).text;
}
/** wie firstFit, je Variante erst in der größeren, dann in der kleineren Schrift: {text, size} */
function fitLine(subs, sizes, width, weight = 600) {
  for (const s of subs ?? []) for (const size of sizes) if (textWidth(s, size, { weight }) <= width) return { text: s, size };
  const size = sizes.at(-1);
  return { text: subs?.length ? fit(subs.at(-1), size, width, { weight }) : '', size };
}

/** untere Kante für Kursbilder: über der Zeile für WLAN-/Update-Hinweise (Grundlinie 744) bzw. über dem QR-Code */
const chartBottom = (B) => Math.min(B, 744 - 14);

function svgKurse(d, B0) {
  const o = [];
  const B = chartBottom(B0);
  if (!d.items.length) {
    return emptyBox(96, 'Noch keine Werte', 'Hier erscheinen Kursbilder deiner größten Depotwerte und deiner Merkliste. Kaufe einen Wert oder merke ihn dir im Spiel unter Handel mit dem Stern.', B);
  }
  const legend = d.span;
  const cnt = d.total > d.items.length ? `${d.items.length} von ${d.total}` : '';
  o.push(T(PX, 84, fit(legend, 16, CW - (cnt ? textWidth(cnt, 16, { weight: 600 }) + 16 : 0), { weight: 600 }), { size: 16, w: 600, c: D }));
  if (cnt) o.push(T(RX, 84, cnt, { size: 16, w: 600, c: D, a: 'end' }));
  const top = 96;
  const ph = Math.min(236, Math.floor((B - top) / d.items.length));
  d.items.forEach((it, i) => {
    const y = top + i * ph;
    o.push(Ln(PX, y, RX, y, K, 1.5));
    // Kopf: Kürzel, Markierung, Kurs; darunter Name und Veränderung (außerhalb des Handels mit Kennzeichnung)
    const sw = textWidth(it.sym, 25, { weight: 700 });
    o.push(T(PX, y + 28, it.sym, { size: 25, w: 700 }));
    const price = money(it.px, it.unit);
    const pw = textWidth(price, 25, { weight: 700 });
    const bd = PX + sw + 10 + 70 < RX - pw - 16 ? badge(PX + sw + 10, y + 7, it.held) : { svg: '', w: 0 };
    o.push(bd.svg);
    o.push(T(RX, y + 28, price, { size: 25, w: 700, a: 'end' }));
    // zweite Zeile und Oberkante des Kursbilds nach der gezeichneten Schriftgröße (große Schrift: Achsenmarken unter der Zeile)
    const y2 = y + 28 + Math.max(23, effSize(19) + 4);
    const dl = it.ch === null || (it.tag && flat(it.ch)) ? { svg: '', w: 0 } : delta(RX, y2, it.ch, pct(it.ch), 19, { a: 'end' });
    o.push(dl.svg);
    const tw = it.tag ? textWidth(it.tag, 15, { weight: 600 }) + 8 : 0;
    if (it.tag) o.push(T(RX - dl.w - (dl.w ? 8 : 0), y2, it.tag, { size: 15, w: 600, c: D, a: 'end' }));
    if (minFont() < 20) o.push(T(PX, y2, fit(it.name, 17, CW - dl.w - tw - 24), { size: 17, c: D }));
    // darunter eine ausgeschriebene Zeile: voraussichtliche Eröffnung bzw. Schluss neben dem außerbörslichen Kurs
    const sub = firstFit(it.subs, 16, CW);
    const subH = sub ? 21 : 0;
    const cy = y2 + 7 + Math.max(0, effSize(17) - 17), chh = ph - (cy - y) - 4 - subH;
    o.push(chartSvg(it.chart, PX, cy, CW, Math.max(30, chh), { fill: shadeOf(d), unit: it.unit, gap: it.gap }));
    if (sub) o.push(T(PX, y + ph - 6, sub, { size: 16, w: 600 }));
  });
  return o.join('');
}

function svgGross(d, B0) {
  const o = [];
  const B = chartBottom(B0);
  if (d.mode === 'depot') {
    o.push(T(PX, 100, 'DEPOTWERT', { size: 20, w: 600, c: D, ls: 1.6 }));
    if (d.missing) o.push(T(RX, 100, fit(`${d.missing} nicht verfügbar`, 16, 220), { size: 16, c: D, a: 'end' }));
  } else {
    const sw = textWidth(d.sym, 30, { weight: 700 });
    o.push(T(PX, 104, d.sym, { size: 30, w: 700 }));
    o.push(badge(PX + sw + 12, 82, d.held).svg);
    o.push(T(PX, 136, fit(d.name, 21, CW), { size: 21, c: D }));
  }
  // riesige Zahl (ganze Euro beim Depot, Kurs mit Cent beim Wert)
  const val = d.mode === 'depot' ? num(d.equity, 0) : num(d.px, 2);
  const unit = d.mode === 'depot' ? '€' : d.unit;
  let s = 156;
  const vw = (z) => textWidth(val, z, { family: 'Inter Display', weight: 700 }) + (unit ? 10 + textWidth(unit, z * 0.42, { family: 'Inter Display', weight: 700 }) : 0);
  while (s > 56 && vw(s) > CW) s -= 4;
  const by = 172 + Math.round(s * 0.74);
  o.push(T(PX - 4, by, val, { size: s, w: 700, fam: 'Inter Display' }));
  if (unit) o.push(T(PX - 4 + textWidth(val, s, { family: 'Inter Display', weight: 700 }) + 10, by, unit, { size: Math.round(s * 0.42), w: 700, fam: 'Inter Display' }));
  // Tagesveränderung
  const chv = d.mode === 'depot' ? d.dayPct : d.ch;
  let y = by + 76;
  // rechts daneben der Betrag bzw. der Bezug; passt beides nicht nebeneinander, wird erst der Betrag, dann die Zahl kleiner
  const side = d.mode === 'depot' ? `${sgn(d.dayEur, 0)} €` : d.close !== null ? 'seit Schluss' : d.kind === 'Schlusskurs' ? `Handelstag${d.day ? ` ${d.day}` : ''}` : 'heute';
  let zs = d.mode === 'depot' ? 32 : 22, zc = 52;
  const sw2 = () => textWidth(side, zs, { weight: d.mode === 'depot' ? 700 : 400 }), dl = () => (chv === null ? { svg: T(PX, y, '–', { size: zc, w: 700 }), w: zc * 0.6 } : delta(PX, y, chv, pct(chv), zc));
  while (dl().w + 16 + sw2() > CW && (zs > 24 || zc > 34)) { if (zs > 24) zs -= 2; else zc -= 2; }
  o.push(dl().svg, T(RX, y, side, d.mode === 'depot' ? { size: zs, w: 700, a: 'end' } : { size: zs, c: D, a: 'end' }));
  // Börsenstatus steht in der Kopfzeile, der Stand in der Fußzeile (die Zeit eines außerbörslichen Kurses in der Zeile
  // darunter): hier nur die Art des Kurses
  y += 50;
  o.push(T(PX, y, fit(d.mode === 'depot' ? `Depot ${d.kind}` : d.kind, 22, CW), { size: 22, w: 600 }));
  y += 34;
  if (d.mode === 'wert') {
    const sub = fitLine(d.subs, [20, 17], CW, 700);
    if (sub.text) { o.push(T(PX, y, sub.text, { size: sub.size, w: 700 })); y += 32; }
    const ch = B - y - 8;
    if (ch >= 70) o.push(chartSvg(d.chart, PX, y + 4, CW, ch, { fill: shadeOf(d), unit: d.unit, size: 17, gap: d.gap }));
  } else {
    o.push(Ln(PX, y, RX, y, D, 1));
    const rows = [['Seit Saisonstart', pct(d.ret)], ['Positionen', String(d.positions)]];
    if (d.top) rows.push([`Größte Position ${d.top.sym}`, pct(d.top.ch)]);
    // Zeilen so hoch, dass sie den Platz bis zur Fußzeile nutzen (aus der Entfernung lesbar)
    const rh = Math.max(46, Math.min(64, Math.floor((B - y - 8) / rows.length)));
    for (const [k, v] of rows) {
      if (y + 40 > B) break;
      const by = y + Math.round(rh / 2 + 10);
      o.push(T(PX, by, fit(k, 26, CW - 170), { size: 26 }));
      o.push(T(RX, by, v, { size: 30, w: 700, a: 'end' }));
      y += rh;
      o.push(Ln(PX, y, RX, y, D, 1));
    }
  }
  return o.join('');
}

function svgBattle(d, B) {
  const o = [];
  let y;
  if (!d.active) {
    o.push(emptyBox(80, 'Kein laufendes Battle', 'Diese Seite erscheint auf dem Gerät nur, solange du in einem Battle bist. Fordere im Spiel unter Battles jemanden heraus.', B));
    y = 290;
  } else {
    const fmtv = (v) => (d.points ? `${sgn(v, 1)} Pkt.` : pct(v, 1));
    o.push(T(PX, 88, fit([d.mode, d.tour].filter(Boolean).join(' · ').toUpperCase(), 16, CW, { weight: 600 }), { size: 16, w: 600, c: D, ls: 1 }));
    o.push(T(PX, 124, fit(`Du gegen ${d.opp}`, 30, CW, { family: 'Inter Display', weight: 700 }), { size: 30, w: 700, fam: 'Inter Display' }));
    // Rang groß, rechts der Abstand
    o.push(T(PX - 4, 236, `${d.rank}.`, { size: 104, w: 700, fam: 'Inter Display' }));
    const rw = textWidth(`${d.rank}.`, 104, { family: 'Inter Display', weight: 700 });
    o.push(T(PX + rw + 8, 198, 'Platz', { size: 22, w: 600 }));
    o.push(T(PX + rw + 8, 228, `von ${d.of}${d.lead === 0 ? ' · gleichauf' : ''}`, { size: 20, c: D }));
    const gapTxt = `${num(Math.abs(d.lead), 1)} ${d.points ? 'Pkt.' : 'Punkte'}`;
    if (d.lead !== 0) {
      o.push(delta(RX, 198, d.lead, gapTxt, 28, { a: 'end' }).svg);
      o.push(T(RX, 228, fit(d.lead > 0 ? `vor ${d.opp}` : `hinter ${d.opp}`, 19, 200), { size: 19, c: D, a: 'end' }));
    }
    // Stand beider Seiten als Balken um die Nulllinie
    y = 268;
    const mx = Math.max(Math.abs(d.mine), Math.abs(d.theirs), d.points ? 10 : 1);
    const zx = PX + CW / 2, half = CW / 2 - 4;
    for (const [who, v, me] of [['Du', d.mine, true], [d.opp, d.theirs, false]]) {
      o.push(T(PX, y + 24, fit(who, 21, CW - 150, { weight: me ? 700 : 400 }), { size: 21, w: me ? 700 : 400 }));
      o.push(T(RX, y + 24, fmtv(v), { size: 23, w: 700, a: 'end' }));
      const len = Math.max(2, (Math.abs(v) / mx) * half);
      o.push(R(v >= 0 ? zx : zx - len, y + 34, len, 16, { fill: me ? K : WH, stroke: K, sw: me ? 0 : 2, r: 3 }));
      y += 62;
    }
    o.push(Ln(zx, 268 + 30, zx, y - 6, K, 2));
    // Restzeit
    y += 6;
    const bh = 78;
    o.push(R(PX, y, CW, bh, { fill: K, r: 12 }));
    o.push(T(PX + 18, y + 26, d.paused ? 'RESTZEIT · UHR RUHT' : 'RESTZEIT', { size: 15, w: 600, c: L, ls: 1.2 }));
    o.push(T(PX + 18, y + 62, fit(d.countdown ? d.countdown.replace(/^in /, 'noch ').replace(/ Tagen$/, ' Tage') : '–', 30, CW - 200, { family: 'Inter Display', weight: 700 }), { size: 30, w: 700, c: WH, fam: 'Inter Display' }));
    if (d.ends) o.push(T(RX - 18, y + 62, fit(`endet ${d.ends}`, 19, 180, { weight: 600 }), { size: 19, w: 600, c: L, a: 'end' }));
    y += bh + 12;
    if (d.paused) { o.push(T(PX, y + 18, fit(d.paused, 17, CW), { size: 17, c: D })); y += 26; }
    if (d.acct !== null) { o.push(T(PX, y + 22, fit(`Battle-Depot ${eur(d.acct)}`, 19, CW), { size: 19 })); y += 30; }
    y += 10;
  }
  // Clan-Wochenziel
  const c = d.clan;
  if (c && y + 90 <= B) {
    o.push(Ln(PX, y, RX, y, K, 2));
    y += 32;
    o.push(T(PX, y, fit(`Clan-Wochenziel · ${c.name}`, 19, CW - 130, { weight: 600 }), { size: 19, w: 600 }));
    o.push(T(RX, y, `${c.pts} / ${c.goal} Pkt.`, { size: 20, w: 700, a: 'end' }));
    o.push(bar(PX, y + 12, CW, 20, c.goal ? c.pts / c.goal : 0));
    o.push(T(PX, y + 58, fit(c.done ? 'Geschafft: +60 XP für alle im Clan' : `dein Beitrag ${c.mine} Pkt. · Tipp 2 · HV-Stimme 3 · Abendtrade 1`, 17, CW), { size: 17, c: D }));
  } else if (!c && !d.active && y + 60 <= B) {
    o.push(T(PX, y, 'Kein Clan – das Clan-Wochenziel erscheint hier,', { size: 17, c: D }));
    o.push(T(PX, y + 24, 'sobald du einem Clan beitrittst.', { size: 17, c: D }));
  }
  return o.join('');
}

function svgAbendhandel(d, B) {
  const o = [];
  let y = 70;
  const cd = d.next?.countdown ? `${d.next.countdown} ${d.next.to}` : '';
  const bh = d.next ? (cd ? 124 : 96) : 58;
  o.push(R(PX, y, CW, bh, { fill: K, r: 12 }));
  o.push(T(PX + 18, y + 38, fit(d.title, 26, CW - 36, { family: 'Inter Display', weight: 700 }), { size: 26, w: 700, c: WH, fam: 'Inter Display' }));
  if (d.next) {
    o.push(T(PX + 18, y + 72, fit(d.next.text, 19, CW - 36, { weight: 600 }), { size: 19, w: 600, c: L }));
    if (cd) o.push(T(PX + 18, y + 104, fit(cd, 21, CW - 36, { weight: 700 }), { size: 21, w: 700, c: WH }));
  }
  y += bh + 32;
  if (d.live) {
    o.push(...wrap('Die Börse ist offen. Diese Seite erscheint auf dem Gerät nach Börsenschluss und am Wochenende: mit den Kursen des Market Makers, außerbörslichen Kursen und der Indikation zur Eröffnung.', 19, CW, 6)
      .map((l, i) => T(PX, y + i * 27, l, { size: 19, c: D })));
    return o.join('');
  }
  const more = d.more > 0 ? `+${d.more} weitere` : '';
  const heads = d.venue ? ['Deine Werte · Market Maker Geld / Brief', 'Deine Werte · Geld / Brief', 'Deine Werte'] : ['Deine Werte · Indikation zur Eröffnung', 'Deine Werte · Eröffnung', 'Deine Werte'];
  o.push(T(PX, y, firstFit(heads, 17, CW - (more ? textWidth(more, 15) + 14 : 0)), { size: 17, w: 600, c: D }));
  if (more) o.push(T(RX, y, more, { size: 15, c: D, a: 'end' }));
  y += 10;
  if (!d.rows.length) {
    o.push(Ln(PX, y, RX, y, D, 1));
    wrap('Noch nichts im Depot oder auf der Merkliste (Krypto handelt ohnehin rund um die Uhr).', 18, CW, 3).forEach((l, i) => o.push(T(PX, y + 32 + i * lh(18, 25), l, { size: 18, c: D })));
    return o.join('');
  }
  const rh = 78;
  for (const it of d.rows) {
    if (y + rh > B) break;
    o.push(Ln(PX, y, RX, y, D, 1));
    const sw = textWidth(it.sym, 22, { weight: 700 });
    o.push(T(PX, y + 27, it.sym, { size: 22, w: 700 }));
    // Zeile 1: der Kurs, der gilt – außerbörslicher Kurs (gekennzeichnet) oder Schluss
    const venue = d.venue === 'weekend' || it.ah?.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel';
    const main = it.ah ? `${venue} ${money(it.ah.px, it.unit)}` : `Schluss ${money(it.close, it.unit)}`;
    const mw = textWidth(main, 21, { weight: 700 });
    if (PX + sw + 90 < RX - mw - 12) o.push(badge(PX + sw + 10, y + 9, it.held, 11).svg);
    o.push(T(RX, y + 27, main, { size: 21, w: 700, a: 'end' }));
    // Zeile 2: Veränderung (außerbörslich zum Schluss, sonst Handelstag); links Schluss mit Uhrzeit bzw. Name
    const chv = it.ah ? it.ah.ch : it.ch;
    const dl = chv !== null && !flat(chv) ? delta(RX, y + 51, chv, pct(chv), 18, { a: 'end' }) : { svg: '', w: 0 };
    o.push(dl.svg);
    const l2 = it.ah ? `Schluss ${money(it.close, it.unit)} (${pct(it.ch)})${it.ah.at ? ` · zuletzt ${it.ah.at}` : ''}` : it.name;
    o.push(T(PX, y + 51, fit(l2, 16, CW - dl.w - 16, { weight: it.ah ? 600 : 400 }), { size: 16, w: it.ah ? 600 : 400, c: it.ah ? K : D }));
    // Zeile 3: voraussichtliche Eröffnung (Indikation), Quote des Market Makers
    const q = it.bid !== null ? `Geld ${num(it.bid, 2)} · Brief ${num(it.ask, 2)}` : d.venue ? 'keine Quote' : '';
    const qw = q ? textWidth(q, 16, { weight: 600 }) + 12 : 0;
    if (it.ind) {
      const e = [`Eröffnung vorauss. ${money(it.ind.px, it.unit)} (${pct(it.ind.ch)})`, `Eröffnung vorauss. ${money(it.ind.px, it.unit)}`, `Ind. ${money(it.ind.px, it.unit)}`];
      o.push(T(PX, y + 71, firstFit(e, 15, CW - qw, 400), { size: 15, c: D }));
    }
    if (q) o.push(T(RX, y + 71, q, { size: 16, w: 600, a: 'end' }));
    y += rh;
  }
  o.push(Ln(PX, y, RX, y, D, 1));
  if (y + 30 <= B) {
    wrap('Eröffnung vorauss.: Mitte des Market Makers. Außerbörsliche Kurse zählen nicht für Index und Stopps.', 15, CW, 2)
      .forEach((l, i) => { if (y + 26 + i * 20 <= B) o.push(T(PX, y + 26 + i * lh(15, 20), l, { size: 15, c: D })); });
  }
  return o.join('');
}

/** Rechte Kopfzeile je Seite */
export const LIVE_RIGHT = {
  kurse: (d) => d.status,
  gross: (d) => d.status,
  battle: (d) => (d.active ? `Platz ${d.rank} von ${d.of}` : 'kein Battle'),
  abendhandel: (d) => (d.venue === 'weekend' ? 'Wochenende' : d.venue ? 'Abend' : d.live ? 'Börse offen' : 'Börse zu'),
};
/** Inhalt je Seite; B = untere Kante des freien Bereichs (über dem QR-Code bzw. der Fußzeile) */
export const LIVE_BODY = { kurse: svgKurse, gross: svgGross, battle: svgBattle, abendhandel: svgAbendhandel };
