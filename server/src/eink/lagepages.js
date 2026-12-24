// Zwei Lageseiten des E-Ink-Infomonitors (eink/pages.js zeichnet Rahmen, Band und Fußzeile):
//   politik     Politik & Volk: Regierung (Koalition, Regierungschef, Sitze), Umfragewerte der Parteien als Balken,
//               anstehende Abstimmungen und Wahlen mit Datum (politics.js calendarItems, government.js), Volksstimmung je
//               Gruppe mit moodWord/trendWord (popvoice.js) und ein kurzer Auszug der aktuellen Reportage.
//   konjunktur  Konjunktur & Energie: Leitzins mit letzter Entscheidung und nächster Sitzung der Zentralbank, Inflation,
//               Wachstum und Konjunkturlage (economy.js publicMacro), Strompreis (Energiedaten, energy.js) und Gaspreis als
//               Wochenlinie, Gasspeicher, Rohstoffe OEL, GAS, GOLD, WEIZ mit Tagesveränderung.
//
// Grundsätze wie in pages.js: nur Spieldaten aus Wiborien, nur lesen, kein Zufall. Das Modell enthält alles, was auf dem
// Bild steht (Hash = ETag), Werte gerundet; keine Countdowns – Termine tragen Tag und Uhrzeit. Fehlt ein Modul oder
// ein Wert, fällt der Abschnitt weg bzw. zeigt einen Hinweis.
// Wichtig: Dieses Modul wird aus pages.js geladen und importiert pages.js – Werte von dort nur in Funktionen benutzen.
import { tzParts } from '../calendar.js';
import { fit, wrap, textWidth } from './fontmetrics.js';
import { moodWord, trendWord } from '../popvoice.js';
import { dayChangePct } from '../offex.js';
import { K, D, L, WH, PX, RX, CW, num, pct, flat, wd, hm, sgn, T, R, Ln, delta, lh } from './pages.js';
import { minFont } from './textstyle.js';
import { firstFit } from './livepages.js';

const r1 = (x) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : null);
const r2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
const safe = (f, d = null) => { try { return f() ?? d; } catch { return d; } };
/** „Do 10.12. 14:30“ (Zeitzone der Börse) */
const whenTxt = (ts, tz) => { const q = tzParts(ts, tz); return `${wd(ts, tz)} ${q.d}.${q.m}. ${hm(ts, tz)}`; };
const dayTxt = (ts, tz) => { const q = tzParts(ts, tz); return `${wd(ts, tz)} ${q.d}.${q.m}.`; };
export const POLL_ROWS = 7;
export const POL_DATES = 4;

// ================================================================ Politik & Volk
function politikModel(g, p, now) {
  const tz = g.cfg.timezone;
  const gv = safe(() => g.gov?.view?.(), null);
  if (!gv) return { off: true };
  const co = gv.coalition;
  const short = (id) => gv.parties.find((x) => x.id === id)?.short ?? id;
  const gov = co ? { parties: co.parties.map(short), head: String(co.head ?? '').slice(0, 40), seats: co.seats, total: gv.seatsTotal } : null;
  // Umfrage: neueste veröffentlichte Umfrage, sonst die Prognose (Umfragen und Spielerstimmen)
  const poll = gv.polls?.[0] ?? null;
  const shareOf = (x) => (poll ? poll.shares?.[x.id] : x.projected);
  const govSet = new Set(co?.parties ?? []);
  const rows = gv.parties.filter((x) => Number.isFinite(shareOf(x)) && shareOf(x) > 0)
    .map((x) => ({ short: String(x.short).slice(0, 8), name: String(x.name).slice(0, 40), pct: r1(shareOf(x) * 100), seats: x.seats ?? 0, gov: govSet.has(x.id) }))
    .sort((a, b) => b.pct - a.pct || a.short.localeCompare(b.short));
  const polls = {
    label: poll ? `Umfrage${poll.institute ? ` ${String(poll.institute).slice(0, 30)}` : ''}${Number.isFinite(poll.ts) ? ` · ${dayTxt(poll.ts, tz)}` : ''}` : 'Prognose',
    rows: rows.slice(0, POLL_ROWS), more: Math.max(0, rows.length - POLL_ROWS), threshold: r1((gv.threshold ?? 0.05) * 100),
  };
  // Termine: Wahl, Misstrauensvotum, Abstimmungen und Stufen der Gesetzesvorlagen
  const dates = [];
  if (gv.election && !gv.election.done && Number.isFinite(gv.election.at) && gv.election.at >= now) dates.push({ ts: gv.election.at, tag: 'Wahl', title: 'Parlamentswahl in Wiborien' });
  if (gv.noConfidence && Number.isFinite(gv.noConfidence.endsAt)) dates.push({ ts: gv.noConfidence.endsAt, tag: 'Votum', title: 'Misstrauensvotum gegen die Regierung' });
  for (const x of safe(() => g.pol?.calendarItems?.(), [])) {
    if (!Number.isFinite(x.ts) || x.ts < now || /^Verdeckte/.test(String(x.title))) continue;
    dates.push({ ts: x.ts, tag: /^Abstimmungsende/.test(x.title) ? 'Abstimmung' : 'Gesetz', title: String(x.title).replace(/^Abstimmungsende:\s*/, '').slice(0, 90) });
  }
  dates.sort((a, b) => a.ts - b.ts || a.title.localeCompare(b.title));
  // Volksstimmung je Gruppe und Konsumklima; Reportage bzw. Stimmungsbericht der Woche
  const pv = g.pop?.on !== false ? safe(() => g.pop?.view?.(), null) : null;
  const mood = pv ? {
    climate: Number.isFinite(pv.climate) ? Math.round(pv.climate) : null,
    groups: pv.groups.map((x) => ({ name: String(x.name).slice(0, 30), mood: x.mood, word: moodWord(x.mood), trend: trendWord(x.trend ?? 0), dir: Math.abs(x.trend ?? 0) <= 1 ? 0 : Math.sign(x.trend) })),
  } : null;
  let rep = null;
  const week = pv?.week ?? null;
  const line = (week?.reportage?.lines ?? []).find((x) => x?.text);
  if (line) rep = { title: String(week.reportage.title ?? 'Stimmung in Wiborien').slice(0, 60), who: String(line.who ?? '').slice(0, 80), text: String(line.text).replace(/\s+/g, ' ').slice(0, 320) };
  else if (week?.text) rep = { title: String(week.title ?? 'Stimmungsbericht der Woche').slice(0, 60), who: '', text: String(week.text).replace(/\s+/g, ' ').slice(0, 320) };
  return {
    gov, polls, rating: gv.budget?.rating ?? null,
    dates: dates.slice(0, POL_DATES).map((x) => ({ when: whenTxt(x.ts, tz), tag: x.tag, title: x.title })), moreDates: Math.max(0, dates.length - POL_DATES),
    mood, rep,
  };
}

function svgPolitik(d, B) {
  const o = [];
  if (d.off) { o.push(T(PX, 110, 'Politik ist auf diesem Server nicht verfügbar.', { size: 20, c: D })); return o.join(''); }
  let y = 62;
  // Regierung
  o.push(R(PX, y, CW, 64, { fill: K, r: 10 }));
  if (d.gov) {
    o.push(T(PX + 16, y + 25, 'REGIERUNG', { size: 13, w: 700, c: L, ls: 0.6 }));
    o.push(T(RX - 16, y + 26, `${d.gov.seats} von ${d.gov.total} Sitzen`, { size: 15, w: 600, c: L, a: 'end' }));
    o.push(T(PX + 16, y + 52, fit(`${d.gov.parties.join(' + ')}${d.gov.head ? ` · ${d.gov.head}` : ''}`, 21, CW - 32, { weight: 700 }), { size: 21, w: 700, c: WH }));
  } else o.push(T(PX + 16, y + 40, 'Keine Regierung im Amt', { size: 21, w: 700, c: WH }));
  y += 64 + 26;
  // Umfrage
  o.push(T(PX, y, firstFit([d.polls.label, d.polls.label.replace(/^Umfrage (?=.{12})/, '')].map((t) => t.toUpperCase()), 13, CW - d.polls.label.length, 700), { size: 13, w: 700, c: D, ls: 1 }));
  y += 8;
  const SW = 64, VW = 78, BX = PX + SW, BW = CW - SW - VW;
  const max = Math.max(30, ...d.polls.rows.map((r) => r.pct));
  const rowH = 26;
  if (!d.polls.rows.length) { o.push(T(PX, y + 22, 'Noch keine Umfrage veröffentlicht.', { size: 18, c: D })); y += 32; }
  for (const r of d.polls.rows) {
    const w = Math.max(3, (r.pct / max) * BW);
    o.push(T(PX, y + 18, r.short, { size: 17, w: 700 }));
    o.push(R(BX, y + 4, w, 16, r.gov ? { fill: K, r: 3 } : { fill: L, r: 3 }));
    o.push(T(RX, y + 18, `${num(r.pct, 1)} %`, { size: 17, w: r.gov ? 700 : 400, a: 'end' }));
    y += rowH;
  }
  if (d.polls.rows.length) {
    const tx = BX + (d.polls.threshold / max) * BW;
    o.push(Ln(tx, y - rowH * d.polls.rows.length, tx, y - 2, D, 1.5, '3 3'));
    const ht = `${num(d.polls.threshold, 0)}-%-Hürde`, hw = textWidth(ht, 17, { weight: 600 }), hx = Math.min(tx + 4, RX - hw);
    o.push(T(hx, y + 16, ht, { size: 17, w: 600 }));
    // Lesehilfe zu den Balken rechts daneben, wenn sie passt
    const key = ['schwarz: Regierungsparteien', 'schwarz: Regierung'].find((t) => hx + hw + 16 + textWidth(t, 14) <= RX);
    if (key) o.push(T(RX, y + 16, key, { size: 14, c: D, a: 'end' }));
    y += 20;
  }
  // Termine
  y += 14;
  o.push(Ln(PX, y, RX, y, K, 2));
  y += 22;
  o.push(T(PX, y, 'ABSTIMMUNGEN & WAHLEN', { size: 13, w: 700, c: D, ls: 1 }));
  y += 6;
  if (!d.dates.length) { o.push(T(PX, y + 22, 'Keine Abstimmung und keine Wahl angesetzt.', { size: 17, c: D })); y += 30; }
  for (const x of d.dates) {
    const tw = textWidth(x.when, 15, { weight: 700 });
    o.push(T(PX, y + 20, x.when, { size: 15, w: 700 }));
    o.push(T(PX + Math.max(132, tw + 10), y + 20, fit(`${x.tag}: ${x.title}`, 16, CW - Math.max(132, tw + 10)), { size: 16 }));
    y += 24;
  }
  if (d.moreDates) { o.push(T(PX, y + 16, `+${d.moreDates} weitere im Spiel (Parlament)`, { size: 14, c: D })); y += 20; }
  // Volksstimmung
  if (d.mood && y + 60 < B) {
    y += 12;
    o.push(Ln(PX, y, RX, y, K, 2));
    y += 22;
    o.push(T(PX, y, 'STIMMUNG IM VOLK', { size: 13, w: 700, c: D, ls: 1 }));
    if (d.mood.climate !== null) o.push(T(RX, y, `Konsumklima ${d.mood.climate}`, { size: 13, w: 600, c: D, a: 'end' }));
    y += 4;
    // je Gruppe: Name, Wert, Stimmungswort; die Richtung nur, wenn sie sich bewegt („kaum verändert“ entfällt)
    const mx = RX - 12 - Math.ceil(Math.max(0, ...d.mood.groups.map((gr) => delta(0, 0, gr.dir, gr.word, 17, { w: gr.dir ? 700 : 600 }).w)));
    for (const gr of d.mood.groups) {
      if (y + 26 > B) break;
      // Spalten nach dem längsten Stimmungswort; ein Dreieck zeigt, wohin es sich bewegt
      o.push(T(PX, y + 21, fit(gr.name, 17, mx - PX - 44, { weight: 600 }), { size: 17, w: 600 }));
      o.push(T(mx, y + 21, String(gr.mood), { size: 17, w: 700, a: 'end' }));
      o.push(delta(mx + 12, y + 21, gr.dir, gr.word, 17, { w: gr.dir ? 700 : 600 }).svg);
      y += 25;
    }
  }
  // Reportage (Auszug)
  if (d.rep && y + 70 <= B) {
    y += 10;
    o.push(Ln(PX, y, RX, y, L, 2));
    y += 20;
    o.push(T(PX, y, fit(d.rep.title.toUpperCase(), 13, CW, { weight: 700 }), { size: 13, w: 700, c: D, ls: 1 }));
    const n = Math.max(1, Math.min(3, Math.floor((B - y - (d.rep.who ? 22 : 4)) / 22)));
    const ls = wrap(d.rep.text, 17, CW, n);
    ls.forEach((l, i) => o.push(T(PX, y + 22 + i * lh(17, 22), l, { size: 17 })));
    y += 22 + ls.length * lh(17, 22);
    if (d.rep.who && y + 18 <= B) o.push(T(PX, y + 4, fit(`– ${d.rep.who}`, 14, CW), { size: 14, c: D }));
  }
  return o.join('');
}

// ================================================================ Konjunktur & Energie
export const COMMODITIES = ['OEL', 'GAS', 'GOLD', 'WEIZ'];
const lageWord = (gdp) => (gdp >= 2.5 ? 'Boom' : gdp >= 1.5 ? 'kräftig' : gdp >= 0.5 ? 'moderat' : gdp >= 0 ? 'Stagnation' : gdp >= -1 ? 'leichte Rezession' : 'Rezession');
const bp = (x) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(Math.round(x * 100))} Bp.`;
const thin = (v, n = 30) => { const s = Math.max(1, Math.ceil(v.length / n)); return v.filter((_, i) => i % s === 0 || i === v.length - 1); };

function konjunkturModel(g, p, now) {
  const tz = g.cfg.timezone;
  const m = safe(() => g.econ?.publicMacro?.(), null);
  if (!m) return { off: true };
  // nächste Sitzung: Termin aus dem Kalender (wie die Seite Termine)
  let cbTs = null;
  const cal = safe(() => g.calendar?.(p)?.items, []);
  for (const x of cal) if (x.kind === 'cb' && Number.isFinite(x.ts) && x.ts >= now - 60_000 && (cbTs === null || x.ts < cbTs)) cbTs = x.ts;
  const ld = m.lastDecision;
  const cb = {
    rate: r2(m.rate),
    last: ld && Number.isFinite(ld.decision) ? { text: ld.decision === 0 ? 'unverändert' : bp(ld.decision), when: dayTxt(ld.ts, tz), dir: Math.sign(ld.decision) } : null,
    next: Number.isFinite(cbTs) ? whenTxt(cbTs, tz) : null,
    expect: m.cb && Number.isFinite(m.cb.mean) ? (Math.abs(m.cb.mean) < 0.05 ? 'Markt erwartet keine Änderung' : `Markt erwartet ${bp(m.cb.mean)}`) : null,
  };
  const macro = {
    infl: r1(m.inflation), target: r1(m.targets?.inflation), gdp: r1(m.gdp), unemp: r1(m.unemployment),
    lage: Number.isFinite(m.gdp) ? lageWord(m.gdp) : null, pmi: r1(m.indicators?.pmi),
  };
  // Strom: Tagesmittel des Großhandelspreises der letzten sieben Tage (Energiedaten), Abweichung vom saisonalen Normal
  const ev = safe(() => g.energy?.publicView?.(), null);
  const P = ev?.power ?? null;
  const days = (P?.days ?? []).filter((x) => Number.isFinite(x.price)).slice(-7);
  const power = P && Number.isFinite(P.price?.now) ? {
    now: r1(P.price.now), dev: Number.isFinite(P.price.dev) ? r1(P.price.dev * 100) : null,
    line: days.map((x) => r1(x.price)), from: days[0]?.date ?? null, to: days.at(-1)?.date ?? null,
  } : null;
  // Gas: Kurs von Erdgas (GAS) als Wochenlinie (Tagesschluss) mit Wochenveränderung; Speicher aus der Energielage
  const gs = g.stocks?.get('GAS');
  let gasLine = [];
  if (gs) { const bars = safe(() => g.chartRange('GAS', '1W')?.bars, []); gasLine = thin(bars.map((b) => r2(b.c)).filter(Number.isFinite)); }
  const gas = gs ? { now: r2(gs.last), line: gasLine, week: gasLine.length >= 2 && gasLine[0] > 0 ? r1((gs.last / gasLine[0] - 1) * 100) : null } : null;
  const st = ev?.storage ?? null;
  const storage = st && Number.isFinite(st.now) ? { now: r1(st.now), ref: r1(st.ref), label: String(st.refLabel ?? '').slice(0, 30) } : null;
  const assets = COMMODITIES.map((sym) => g.stocks?.get(sym)).filter((s) => s && !s.delisted)
    .map((s) => ({ sym: s.symbol, name: String(s.name ?? '').slice(0, 30), last: r2(s.last), ch: r2(dayChangePct(s)) }));
  return { cb, macro, power, gas, storage, assets, energyIdx: Number.isFinite(ev?.index) && ev?.active ? r1(ev.index) : null };
}

/** kleine Linie mit Endwert-Punkt in einem Kasten */
function spark(o, vals, x, y, w, h) {
  if (vals.length < 2) return false;
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const X = (i) => x + (i * w) / (vals.length - 1), Y = (v) => y + h - ((v - lo) / span) * h;
  o.push(`<polyline points="${vals.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${K}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`);
  o.push(R(X(vals.length - 1) - 3.5, Y(vals.at(-1)) - 3.5, 7, 7, { fill: K, r: 3.5 }));
  return true;
}

function svgKonjunktur(d, B) {
  const o = [];
  if (d.off) { o.push(T(PX, 110, 'Konjunkturdaten sind nicht verfügbar.', { size: 20, c: D })); return o.join(''); }
  let y = 62;
  // Zentralbank
  o.push(R(PX, y, CW, 96, { fill: K, r: 10 }));
  o.push(T(PX + 16, y + 24, 'LEITZINS', { size: 13, w: 700, c: L, ls: 1.2 }));
  o.push(T(PX + 16, y + 74, `${num(d.cb.rate, 2)} %`, { size: 44, w: 700, c: WH, fam: 'Inter Display' }));
  const cx = PX + 16 + Math.ceil(textWidth(`${num(d.cb.rate, 2)} %`, 44, { weight: 700, family: 'Inter Display' })) + 20;
  o.push(T(cx, y + 26, firstFit(d.cb.last ? [`Zuletzt ${d.cb.last.text} (${d.cb.last.when})`, `Zuletzt ${d.cb.last.text}`, d.cb.last.text] : ['Noch keine Entscheidung', 'noch offen'], 15, RX - 14 - cx), { size: 15, w: 600, c: WH }));
  o.push(T(cx, y + 52, firstFit(d.cb.next ? [`Nächste ${d.cb.next}`, d.cb.next] : ['Nächste Sitzung offen', 'Termin offen'], 15, RX - 14 - cx, 400), { size: 15, c: WH }));
  if (d.cb.expect) o.push(T(cx, y + 76, firstFit([d.cb.expect, d.cb.expect.replace('Markt erwartet ', 'Erwartet: '), 'Erwartet: ±0 Bp.'], 15, RX - 14 - cx, 400), { size: 15, c: L }));
  y += 96 + 12;
  // Kacheln: Inflation, Wachstum, Arbeitslosigkeit
  const tiles = [
    { k: 'Inflation', v: Number.isFinite(d.macro.infl) ? `${num(d.macro.infl, 1)} %` : '–', s: Number.isFinite(d.macro.target) ? `Ziel ${num(d.macro.target, 1)} %` : '' },
    { k: 'Wachstum', v: Number.isFinite(d.macro.gdp) ? `${sgn(d.macro.gdp, 1)} %` : '–', s: '' },   // die Lage steht in der Kopfzeile
    { k: 'Arbeitslos', v: Number.isFinite(d.macro.unemp) ? `${num(d.macro.unemp, 1)} %` : '–', s: '' },
  ];
  const tw = (CW - 2 * 10) / 3;
  tiles.forEach((t, i) => {
    const x = PX + i * (tw + 10);
    o.push(R(x + 1, y + 1, tw - 2, 92, { stroke: K, sw: 2, r: 8 }));
    o.push(T(x + 12, y + 22, fit(t.k.toUpperCase(), 17, tw - 20, { weight: 700 }), { size: 17, w: 700 }));
    o.push(T(x + 12, y + 55, fit(t.v, 26, tw - 20, { family: 'Inter Display', weight: 700 }), { size: 26, w: 700, fam: 'Inter Display' }));
    if (t.s) o.push(T(x + 12, y + 80, fit(t.s, 17, tw - 20), { size: 17 }));
  });
  y += 92 + 26;
  if (Number.isFinite(d.macro.pmi)) {
    const v = `Einkaufsmanagerindex ${num(d.macro.pmi, 1)}`;
    o.push(T(PX, y, firstFit([`${v} · über 50 heißt Wachstum`, v], 15, CW, 400), { size: 15 }));
    y += 30;
  }
  // Energie: Strom und Gas als Wochenlinie
  o.push(T(PX, y, 'ENERGIE · WOCHE', { size: 13, w: 700, c: D, ls: 0.6 }));
  if (d.energyIdx !== null) o.push(T(RX, y, `Energieindex ${num(d.energyIdx, 1)}`, { size: 13, c: D, a: 'end' }));
  y += 8;
  const bw = (CW - 12) / 2, bh = 118;
  const box = (x, title, val, sub, line, none) => {
    o.push(R(x + 1, y + 1, bw - 2, bh - 2, { stroke: D, sw: 1.5, r: 8 }));
    o.push(T(x + 12, y + 23, fit(title, 17, bw - 24, { weight: 700 }), { size: 17, w: 700 }));
    o.push(T(x + 12, y + 52, val, { size: 22, w: 700, fam: 'Inter Display' }));
    // Zusatz rechts vom Wert: die längste Fassung, die passt (sub: Text oder Liste von lang nach kurz)
    const room = bw - 22 - textWidth(val, 22, { weight: 700, family: 'Inter Display' }) - 6;
    const subs = [].concat(sub || []);
    const st = subs.find((t) => textWidth(t, 17, { weight: 600 }) <= room) ?? (subs.length ? fit(subs.at(-1), 17, room, { weight: 600 }) : '');
    if (st) o.push(T(x + bw - 10, y + 52, st, { size: 17, w: 600, a: 'end' }));
    if (!spark(o, line, x + 14, y + 66, bw - 28, 38)) wrap(none, 17, bw - 24, 2).forEach((l, i) => o.push(T(x + 12, y + 80 + i * lh(17, 21), l, { size: 17 })));
  };
  const pw = d.power;
  box(PX, 'Strom (€/MWh)', pw ? num(pw.now, 1) : '–', pw && Number.isFinite(pw.dev) ? [`${sgn(pw.dev, 0)} % zum Normal`, `${sgn(pw.dev, 0)} % zu normal`, `${sgn(pw.dev, 0)} %`] : '', pw?.line ?? [], pw ? 'Noch kein Wochenverlauf' : 'Keine aktuellen Stromdaten');
  const gs = d.gas;
  box(PX + bw + 12, 'Gas (€/MWh)', gs ? num(gs.now, 2) : '–', gs && Number.isFinite(gs.week) ? [`${sgn(gs.week, 1)} % Woche`, `${sgn(gs.week, 1)} %`] : '', gs?.line ?? [], gs ? 'Noch kein Wochenverlauf' : 'Kein Gaskurs');
  y += bh + 6;
  if (d.storage) { o.push(T(PX, y + 16, fit(`Gasspeicher ${num(d.storage.now, 1)} % · ${(d.storage.label || 'üblich').replace(/\s*\(.*\)$/, '')} ${num(d.storage.ref, 1)} %`, 17, CW), { size: 17 })); y += 24; }
  // Rohstoffe
  y += 14;
  o.push(Ln(PX, y, RX, y, K, 2));
  y += 22;
  o.push(T(PX, y, 'ROHSTOFFE · HEUTE', { size: 13, w: 700, c: D, ls: 0.6 }));
  y += 4;
  if (!d.assets.length) { o.push(T(PX, y + 24, 'Keine Rohstoffe gelistet.', { size: 17, c: D })); return o.join(''); }
  // Erdgas steht schon oben bei der Energie
  for (const a of d.assets.filter((x) => !(d.gas && x.sym === 'GAS'))) {
    if (y + 34 > B) break;
    // unverändert („±0,00 %“, etwa vor dem ersten Handel des Tages): nur der Preis
    const dl = flat(a.ch) || !Number.isFinite(a.ch) ? { svg: '', w: 0 } : delta(RX, y + 26, a.ch, pct(a.ch), 18, { a: 'end' });
    const price = `${num(a.last, 2)} €`;
    const prw = textWidth(price, 19, { weight: 700 });
    o.push(T(PX, y + 26, a.sym, { size: 19, w: 700 }));
    if (minFont() < 20) o.push(T(PX + 70, y + 26, fit(a.name, 16, CW - 70 - dl.w - prw - 36), { size: 16, c: D }));
    o.push(T(RX - dl.w - 16, y + 26, price, { size: 19, w: 700, a: 'end' }));
    o.push(dl.svg);
    o.push(Ln(PX, y + 36, RX, y + 36, L, 1));
    y += 36;
  }
  return o.join('');
}

// ================================================================ Schnittstelle für pages.js
export const LAGE_PAGES = {
  politik: {
    title: 'Politik & Volk', head: 'Politik & Volk',
    model: (g, p, now) => politikModel(g, p, now),
    right: (d) => (d.rating ? `Bonität ${d.rating}` : 'Parlament'),
    body: svgPolitik,
  },
  konjunktur: {
    title: 'Konjunktur & Energie', head: 'Konjunktur & Energie',
    model: (g, p, now) => konjunkturModel(g, p, now),
    right: (d) => (d.macro?.lage ? `Konjunktur: ${d.macro.lage}` : 'Wiborien'),
    body: svgKonjunktur,
  },
};
