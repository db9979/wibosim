// Seite „Chefbüro“ des E-Ink-Infomonitors: die eigene Spielerfirma für Gründer und Mitgründer, aufgebaut wie die Übersicht
// unter „Meine Firma“ (public/js/firmcockpit.js): Bild des Firmensitzes, vier Kennzahlen, die dringendste Entscheidung mit
// ihren Möglichkeiten, Umsatz und Ergebnis je Quartal, die nächsten Termine. Zwei Unterseiten: „Termine & Projekte“ und
// „Zahlen & Team“. Ohne Firma: Voraussetzungen für die Gründung (auf dem Gerät erscheint die Seite dann nicht).
//
//  - Entscheidungen, Reihenfolge und Empfehlung stammen aus demselben Baustein wie im Spiel (firmchoice.js decisions).
//  - Bild: Foto vom Bildmodell (imagegen.js), sonst die gezeichnete Ansicht des Firmensitzes (art/v3/firma.js).
//  - Das Modell enthält alles, was auf dem Bild steht. Beträge stehen als Zahlen darin (devices.js material: erst ab 0,1 %
//    bzw. 0,1 Prozentpunkten wesentlich); Fristen zählen in Handelstagen.
// Wird aus bizpages.js geladen, das seinerseits aus pages.js kommt: Werte von dort nur in Funktionen benutzen.
import { stakeTotal } from '../firmvalue.js';
import { quarterFig } from '../firmzahl.js';
import { textWidth, fit, wrap } from './fontmetrics.js';
import { dayChangePct } from '../offex.js';
import { SECTORS } from '../world.js';
import { RATINGS, N_CCC } from '../ratings.js';
import { KEY_ROLES, STAGES } from '../firmrules.js';
import { geoFirms } from '../geo.js';
import { firstFit, badge, viewPrefs } from './livepages.js';
import { pictureRef, sceneImage } from './sceneart.js';
import { effSize } from './textstyle.js';
import { decisions, rankOpts, eur as optEur } from '../../public/js/firmchoice.js';
import { firmPlan } from '../../public/js/art/v3/firma.js';
import { markColor } from '../../public/js/logos.js';
import { K, D, L, WH, PX, RX, CW, num, sgn, pct, hm, T, R, Ln, delta, bar, lh } from './pages.js';

const p2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
const mio = (x) => (!Number.isFinite(x) ? '–' : Math.abs(x) >= 1e9 ? `${num(x / 1e9, 1)} Mrd. €` : Math.abs(x) >= 1e6 ? `${num(x / 1e6, 1)} Mio. €` : Math.abs(x) >= 1e4 ? `${num(x / 1e3, 0)} Tsd. €` : `${num(x, 0)} €`);
const sMio = (x) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${mio(Math.abs(x))}`;
const STATUS_TXT = { startup: 'Start-up', ipo: 'Börsengang läuft', listed: 'börsennotiert', closed: 'beendet' };
const ROLE_TXT = { founder: 'Gründer', cofounder: 'Mitgründer' };
const dayTxt = (n) => (n < 0 ? 'überfällig' : n === 0 ? 'heute' : n === 1 ? 'morgen' : `in ${n} Tagen`);
const plain = (s) => String(s ?? '').replace(/[\u00a0\s]+/g, ' ').trim();

/** Höhe des Bilds je Schriftgröße: große Schrift braucht den Platz selbst */
export const CHEF_ART_H = Object.freeze({ normal: 130, gross: 100, sehrgross: 0 });

// ================================================================ Modell
/** Ohne Firma: was das Spiel für die Gründung verlangt (firm.canFound, gleiche Texte wie im Spiel) */
function noFirm(g, p) {
  let why = [];
  try { why = g.firm?.canFound?.(p) ?? ['Firmen sind auf diesem Server nicht verfügbar']; } catch { why = []; }
  let level = null;
  try { level = g.unl?.lockOf?.(p, 'firm')?.req?.level ?? null; } catch { level = null; }
  let invites = [];
  try { invites = (g.firm?.active?.() ?? []).filter((x) => (x.invites ?? []).some((i) => i.pid === p.id)).map((x) => String(x.name).slice(0, 40)).slice(0, 2); } catch { invites = []; }
  // die Stufe steht schon in der Überschrift; das Mindestkapital gilt immer (firm.canFound)
  const cap = Number(g.firm?.cfg?.firmMinCapital ?? g.cfg?.firmMinCapital ?? 25_000);
  const capPct = Number(g.firm?.cfg?.firmMaxCapitalPct ?? g.cfg?.firmMaxCapitalPct ?? 50);
  return {
    why: why.filter((x) => !(level && /Stufe/.test(x))).map((x) => String(x).slice(0, 140)).slice(0, 4), level, invites,
    cap: Number.isFinite(cap) && !why.some((x) => /Mindestkapital/.test(x)) ? `Startkapital mindestens ${num(cap, 0)} € (frei verfügbar, höchstens ${num(capPct, 0)} % deines Depotwerts)` : '',
  };
}

/** Bild des Firmensitzes: Foto vom Bildmodell, sonst die Zeichnung; null: (noch) keins */
function heroArt(g, p, pf, ctx) {
  const h = CHEF_ART_H[viewPrefs(p).font] ?? 0;
  if (!h || (!ctx.warm && !Number.isFinite(ctx.index))) return null;   // Leer-Prüfung (livepages.js): nichts bestellen
  try {
    const f = geoFirms(g).find((x) => x.sym === pf.symbol);
    if (!f) return null;
    const plan = firmPlan({ stage: f.stage, sector: f.sector, crisis: f.crisis, build: f.build, seed: f.sym, brand: markColor(f.mark), tod: 'tag' });
    return pictureRef(g, { photo: g.imagegen?.hqImgFor?.(f)?.day, plan }, CW, h, ctx.gray ? 'gray' : 'bw', { prio: !ctx.warm, pos: 0.5 });
  } catch { return null; }
}

/** eine Möglichkeit als Zeile: Name und das, was sie unterscheidet (Chance, Ertrag, sonst Kosten) */
function optLine(o, rec, tags) {
  const cost = (o.facts ?? []).find((x) => x && /^Kosten/.test(x[0]));
  const val = Number.isFinite(o.val) ? optEur(o.val, true) : null;
  const text = [Number.isFinite(o.p) ? (o.p >= 0.9995 ? 'sicher' : `${num(o.p * 100, 0)} % Chance`) : '', val && val !== '±0 €' ? `${/^Im Mittel/.test(o.valLbl ?? '') ? 'im Mittel ' : ''}${val}` : '', !val && cost ? (cost[1] === 'keine' ? 'kostenlos' : `Kosten ${cost[1]}`) : ''].filter(Boolean).slice(0, 2).join(' · ');
  return { label: plain(o.label).slice(0, 48), text: plain(o.off ? 'nicht möglich' : text), rec: o.id === rec, tag: tags?.[0] ?? '' };
}
/** dringendste Entscheidung mit ihren Möglichkeiten, dazu die übrigen in Kurzform */
function decideModel(g, p, F, pf) {
  let list = [];
  try { list = decisions(F.decideView(pf, p)); } catch (e) { console.warn('[infomonitor/chef]', e.message); }
  const tz = g.cfg.timezone;
  const item = (x) => ({ key: x.key, title: plain(x.title).slice(0, 90), in: Number.isFinite(x.left) ? Math.max(0, x.left) : null, warn: x.level === 'warn', idea: x.level === 'idea', mine: x.mine });
  const top = list[0];
  let cur = null;
  if (top) {
    const c = top.choice, r = c?.opts?.length ? rankOpts(c.opts, c.rec) : null;
    const at = top.key === 'anlass' ? pf.anlass?.cur?.dueAt : null;
    cur = {
      ...item(top), text: plain(top.text).slice(0, 220),
      due: Number.isFinite(at) ? `heute bis ${hm(at, tz)}` : Number.isFinite(top.left) ? dayTxt(top.left) : '',
      opts: r ? r.top.slice(0, 3).map((o) => optLine(o, c.rec, r.tags.get(o.id))) : [], more: r ? Math.max(0, c.opts.length - 3) : 0,
      // ohne Uhrzeit: Die Frist steht schon rechts oben (firmchoice.js rechnet mit der Uhr des Browsers)
      fall: plain(c?.fall).replace(/ nach der Frist \([^)]*\)/, '').replace(/ bis (heute|[A-Z][a-z]\.?,? |Handelstag )[^„]*? gilt/, ' gilt').replace(/(?<=\.) .*$/, '').slice(0, 140),
    };
  }
  return { cur, rest: list.slice(1).filter((x) => x.level !== 'idea').slice(0, 6).map(item) };
}

/** Termine der Firma ohne das, was schon als Entscheidung dasteht (Krise, Tarifrunde, Investorentag …), und ohne Projekte */
function datesOf(cal, taken) {
  const head = (t) => plain(t).split(/[:\s–„(]/)[0].toLowerCase();
  const heads = new Set(taken.map((t) => `${head(t.title)}|${t.in}`)), titles = new Set(taken.map((t) => t.title));
  return cal.filter((c) => Number.isFinite(c.in) && c.in >= 0 && c.kind !== 'project' && !titles.has(plain(c.title)) && !heads.has(`${head(c.title)}|${c.in}`)
    && !(c.kind === 'crisis' && taken.some((t) => /^crisis/.test(t.key))))
    .map((c) => ({ in: c.in, title: plain(c.title).slice(0, 90), warn: c.level === 'warn' }));
}

/** Chefbüro: Bild, Kennzahlen, Entscheidung, Verlauf, Termine; dazu die Angaben der Unterseiten */
export function chefModel(g, p, ctx = {}) {
  const out = { day: g.day, firm: null, none: null };
  let pf = null;
  try { pf = g.firm?.firmOf?.(p.id) ?? null; } catch { pf = null; }
  if (!pf) { out.none = noFirm(g, p); return out; }
  const F = g.firm;
  const s = F.stockOf(pf);
  const f = s?.fund;
  const listed = pf.status === 'listed' && s && !s.delisted;
  const me = pf.holders?.[p.id];
  const isFounder = pf.owner === p.id;
  // offene Punkte, Termine, Kasse und Warnungen wie unter „Meine Firma“ (firm.chefInfo → firminfo.js)
  let info = null;
  try { info = f ? F.chefInfo(pf, p) : null; } catch { info = null; }

  // die vier Kennzahlen (Zahlen, keine Texte: kleine Kursbewegungen sind kein neues Bild wert)
  const value = me ? Math.round(F.stakeValue(pf, p.id)) : null;
  const quote = { own: me && s?.shares ? Math.round((me.shares / s.shares) * 1000) / 10 : null, value, ret: value !== null && me.paid > 0 ? p2((value / me.paid - 1) * 100) : null, px: null, ch: null, mcap: null, val: null };
  if (listed) Object.assign(quote, { px: p2(s.last), ch: p2(dayChangePct(s)), mcap: Math.round(s.last * s.shares) });
  else {
    // vor dem Börsengang: der Wert, der auch im Depot zählt (firmvalue.js), nicht der geschätzte Börsenwert
    let val = null;
    try { val = stakeTotal(F, pf, s); } catch { val = null; }
    if (Number.isFinite(val)) { quote.val = Math.round(val); if (s?.shares) quote.ps = p2(val / s.shares); }
  }
  // Quartale: Umsatz in € (gespeichert in Mio. €), Ergebnis wie berichtet (firmzahl.js)
  const quarters = (f?.quarters ?? []).slice(-8).map((q) => {
    let res = null;
    try { res = quarterFig(q, F.quarterOp(pf, s, q), Number.isFinite(q.sp) ? q.sp : null).rep; } catch { res = null; }
    return { l: plain(q.label).slice(0, 12), rev: Number.isFinite(q.revenue) ? Math.round(q.revenue * 1e6) : null, res: Number.isFinite(res) ? res : null };
  });
  const cash = info?.cash && Number.isFinite(info.cash.now) ? { now: Math.round(info.cash.now), since: Number.isFinite(info.cash.since) ? Math.round(info.cash.since) : null } : null;
  const nextRep = Number.isFinite(f?.nextEarningsDay) ? Math.max(0, f.nextEarningsDay - g.day) : null;

  const dec = decideModel(g, p, F, pf);
  const taken = [...(dec.cur ? [dec.cur] : []), ...dec.rest];
  const dates = datesOf(info?.cal ?? [], taken).slice(0, 8);

  // Projekte: Stufe, Fortschritt (Stufen und Zeit in der laufenden Stufe), Handelstage bis zur Entscheidung
  const projects = (pf.projects ?? []).slice(0, 4).map((x) => {
    const st = STAGES[x.kind] ?? [];
    const n = Math.max(1, st.length);
    const a = Number.isFinite(x.stageStart) ? x.stageStart : g.day, e = Number.isFinite(x.stageEnd) ? x.stageEnd : null;
    const inStage = e !== null && e > a ? Math.max(0, Math.min(1, (g.day - a) / (e - a))) : 0;
    return {
      name: String(x.name ?? 'Projekt').slice(0, 40), stage: st[x.stage]?.label ?? '–', step: Math.min(n, (x.stage ?? 0) + 1), of: n,
      frac: Math.round((((x.stage ?? 0) + inStage) / n) * 100) / 100, left: e !== null ? Math.max(0, e - g.day) : null,
    };
  });

  // Warnzeile: nur, was nicht schon als Entscheidung dasteht
  const rn = f?.cr && Number.isFinite(f.cr.n) ? f.cr.n : null;
  const alerts = [];
  if (rn !== null && rn >= N_CCC) alerts.push({ title: 'Insolvenzgefahr', text: `Bonität ${RATINGS[rn]}` });
  if (cash && cash.now < 0) alerts.push({ title: 'Kasse im Minus', text: 'Schulden steigen' });
  const cw = (info?.coach ?? []).find((c) => c.level === 'warn' && c.id === 'cash');
  if (cw && !taken.some((t) => /^liq/.test(t.key))) alerts.push({ title: 'Liquidität knapp', text: plain(cw.title).slice(0, 90) });

  // Unterseite „Zahlen & Team“
  const facts = [];
  const q1 = quarters.at(-1), q0 = quarters.at(-2);
  if (q1?.rev) facts.push({ k: `Umsatz ${q1.l}`, v: mio(q1.rev), s: q0?.rev > 0 ? `${sgn(Math.round((q1.rev / q0.rev - 1) * 100), 0)} % zum Vorquartal` : 'erstes Quartal' });
  if (q1?.rev && q1.res !== null) facts.push({ k: 'Gewinnmarge', v: `${num((q1.res / q1.rev) * 100, 1)} %`, s: `Ergebnis ${mio(q1.res)}` });
  if (rn !== null) facts.push({ k: 'Bonität', v: RATINGS[rn] ?? '–', s: f.cr.outlook ? `Ausblick ${f.cr.outlook}` : '' });
  if (Number.isFinite(f?.bs?.debt)) facts.push({ k: 'Schulden', v: mio(f.bs.debt), s: Number.isFinite(f.bs.eq) ? `Eigenkapital ${mio(f.bs.eq)}` : '' });
  if (Number.isFinite(s?.employees)) facts.push({ k: 'Mitarbeitende', v: num(s.employees, 0), s: Number.isFinite(pf.staff?.mood) ? `Stimmung ${Math.round(pf.staff.mood)} von 100` : '' });
  if (Number.isFinite(pf.trust)) facts.push({ k: 'Vertrauen', v: `${Math.round(pf.trust * 100)} von 100`, s: pf.misses ? `Prognose ${pf.misses}× verfehlt` : 'Prognosen nie verfehlt' });
  const holders = Object.values(pf.holders ?? {}).map((h) => ({ name: String(h.name ?? '').slice(0, 24), role: ROLE_TXT[h.role] ?? '', pct: s?.shares ? Math.round((h.shares / s.shares) * 1000) / 10 : null }))
    .sort((a, b) => (b.role === 'Gründer') - (a.role === 'Gründer') || (b.pct ?? 0) - (a.pct ?? 0)).slice(0, 5);
  const keys = Object.keys(KEY_ROLES).map((r) => { const k = (pf.keys ?? []).find((y) => y.role === r); return { role: KEY_ROLES[r].label, name: k ? String(k.name ?? '').slice(0, 24) : null }; });

  const art = heroArt(g, p, pf, ctx);
  out.firm = {
    ...(art ? { art } : {}),
    name: String(pf.name).slice(0, 60), symbol: pf.symbol, sector: SECTORS[pf.sector]?.name ?? '', status: STATUS_TXT[pf.status] ?? pf.status, listed: !!listed,
    since: listed && Number.isFinite(pf.ipoDay) ? `seit Handelstag ${pf.ipoDay}` : Number.isFinite(pf.foundedDay) ? `gegründet Handelstag ${pf.foundedDay}` : '',
    role: isFounder ? 'Gründer' : 'Mitgründer', quote, cash, quarters, nextRep, decide: dec.cur, rest: dec.rest, dates, alert: alerts[0] ?? null,
    projects, facts, holders, keys,
  };
  out.subs = [{ t: 'plan' }, { t: 'zahlen' }];
  return out;
}

// ================================================================ Zeichnen
function svgNone(n, B) {
  const o = [];
  let y = 80;
  const head = n.level ? `Gründen ab Stufe ${n.level} (Voraussetzung)` : n.why.length ? 'Noch nicht möglich' : 'Du kannst gründen';
  const lines = [];
  for (const w of n.why) lines.push(...wrap(`– ${w}`, 18, CW - 40, 2));
  if (n.cap && n.level) lines.push(...wrap(`– ${n.cap}`, 18, CW - 40, 3));
  if (!n.why.length && !n.level) lines.push(...wrap('Alle Voraussetzungen sind erfüllt. Gründe im Spiel unter „Meine Firma“ dein eigenes Unternehmen in Wiborien.', 18, CW - 40, 3));
  for (const v of n.invites) lines.push(...wrap(`Einladung als Mitgründer: ${v}`, 18, CW - 40, 2));
  const h = Math.min(B - y, 112 + lines.length * lh(20, 25));
  o.push(R(PX + 1, y + 1, CW - 2, h, { stroke: D, sw: 2, r: 14 }));
  o.push(T(PX + 20, y + 46, 'Noch keine Firma', { size: 28, w: 700, fam: 'Inter Display' }));
  o.push(T(PX + 20, y + 78, fit(head, 20, CW - 40, { weight: 700 }), { size: 20, w: 700 }));
  lines.forEach((l, i) => { if (y + 110 + i * lh(18, 25) < y + h) o.push(T(PX + 20, y + 110 + i * lh(18, 25), l, { size: 18, c: D })); });
  y += h + 34;
  if (y + 60 <= B) wrap('Diese Seite zeigt dann Kennzahlen, Verlauf, Termine und offene Entscheidungen deiner Firma. Auf dem Gerät erscheint sie erst, wenn du eine Firma führst.', 17, CW, 4)
    .forEach((l, i) => { if (y + i * lh(17, 23) <= B) o.push(T(PX, y + i * lh(17, 23), l, { size: 17, c: D })); });
  return o.join('');
}

const head = (text, y) => T(PX, y, text.toUpperCase(), { size: 14, w: 700, c: D, ls: 1.2 });
/** Zeile mit Frist rechts; liefert die Höhe */
function dateRow(o, it, y) {
  const h = lh(17, 27);
  o.push(Ln(PX, y, RX, y, L, 1));
  const right = it.in === null ? '' : dayTxt(it.in), rw = right ? textWidth(right, 17, { weight: 700 }) + 14 : 0;
  let x = PX;
  if (it.warn) { o.push(R(PX, y + 6, 6, h - 11, { fill: K, r: 2 })); x += 13; }
  o.push(T(x, y + h - 7, fit(it.title, 17, RX - x - rw, { weight: 600 }), { size: 17, w: 600 }));
  if (right) o.push(T(RX, y + h - 7, right, { size: 17, w: 700, c: it.in <= 1 ? K : D, a: 'end' }));
  return h;
}

/** die vier Kennzahlen als Kacheln (2 × 2) → Unterkante */
function kpis(o, f, y) {
  const q = f.quote, a = f.quarters.at(-1), b = f.quarters.at(-2);
  const tiles = [
    { k: ['Dein Anteil im Depot', 'Dein Anteil'], v: mio(q.value), d: q.ret, s: Number.isFinite(q.ret) ? [`${pct(q.ret, 1)} zur Einlage`, pct(q.ret, 0)] : q.own !== null ? [`${num(q.own, 1)} %`] : [] },
    a && a.res !== null ? { k: `Ergebnis ${a.l}`, v: mio(a.res), d: b && b.res !== null ? a.res - b.res : null, s: b && b.res !== null ? [`${sMio(a.res - b.res)} zu ${b.l}`, sMio(a.res - b.res)] : ['erster Bericht'] }
      : { k: 'Ergebnis', v: 'noch offen', d: null, s: f.nextRep !== null ? [`Zahlen ${dayTxt(f.nextRep)}`] : [] },
    f.cash ? { k: 'Kasse', v: mio(f.cash.now), d: f.cash.since === null ? null : f.cash.now - f.cash.since, s: f.cash.since === null ? [] : [`${sMio(f.cash.now - f.cash.since)} im Quartal`, sMio(f.cash.now - f.cash.since)] } : null,
    f.listed ? { k: 'Kurs je Aktie', v: `${num(q.px, 2)} €`, d: q.ch, s: q.ch === null ? [] : [`${pct(q.ch)} heute`, pct(q.ch)] } : { k: 'Firmenwert', v: q.val !== null ? mio(q.val) : '–', d: null, s: Number.isFinite(q.ps) ? [`${num(q.ps, 2)} € je Aktie`] : [] },
  ].filter(Boolean);
  const gap = 8, tw = (CW - gap) / 2, y1 = 5 + effSize(15), y2 = y1 + 6 + 24, y3 = y2 + 3 + effSize(15), th = y3 + 8;
  tiles.forEach((t, i) => {
    const x = PX + (i % 2) * (tw + gap), ty = y + Math.floor(i / 2) * (th + gap), w = tw - 24;
    o.push(R(x, ty, tw, th, { fill: L, r: 10 }));
    o.push(T(x + 12, ty + y1, firstFit([t.k].flat(), 15, w), { size: 15, w: 600 }));
    o.push(T(x + 12, ty + y2, fit(t.v, 26, w, { weight: 700, family: 'Inter Display' }), { size: 26, w: 700, fam: 'Inter Display' }));
    if (!t.s.length) return;
    if (Number.isFinite(t.d) && Math.abs(t.d) > 1e-9) o.push(delta(x + 12, ty + y3, t.d, firstFit(t.s, 15, w - effSize(15) - 4), 15, { w: 600 }).svg);
    else o.push(T(x + 12, ty + y3, firstFit(t.s, 15, w), { size: 15, w: 600 }));
  });
  return y + Math.ceil(tiles.length / 2) * (th + gap) - gap;
}

/** „Jetzt entscheiden“: Titel, Frist, Möglichkeiten, was ohne Entscheidung gilt → Unterkante */
function decideBox(o, f, y, B) {
  const c = f.decide;
  if (!c) {
    const t = `Gerade wartet keine Entscheidung auf dich.${f.nextRep !== null ? ` Die nächsten Quartalszahlen kommen ${dayTxt(f.nextRep)}.` : ''}`;
    const ls = wrap(t, 18, CW - 28, 2, { weight: 600 }), h = 14 + ls.length * lh(18, 24);
    if (y + h > B) return y;
    o.push(R(PX + 1, y + 1, CW - 2, h - 2, { stroke: D, sw: 2, r: 10 }));
    ls.forEach((l, i) => o.push(T(PX + 14, y + effSize(18) + 7 + i * lh(18, 24), l, { size: 18, w: 600 })));
    return y + h;
  }
  const barH = effSize(16) + 12, ox = PX + 14, ow = CW - 28;
  const kick = c.mine ? (c.idea ? 'Vorschlag' : 'Jetzt entscheiden') : 'Beim Vorstand offen';
  const title = wrap(c.title, 20, ow, 2, { weight: 700 }), tlh = lh(20, 26);
  // passt der Hinweis nicht in zwei Zeilen, steht nur sein erster Teil da, statt mitten im Satz abzubrechen
  const full = wrap(c.text, 17, ow, 9);
  const body = c.opts.length ? [] : full.length <= 2 ? full : wrap(c.text.split(/ – |(?<=\.) /)[0].replace(/([^.!?])$/, '$1.'), 17, ow, 2);
  const rh = lh(17, 27);
  const fall = c.opts.length && c.fall ? wrap(c.fall, 17, ow, 2) : [];
  const rest = (nFall, nOpt) => barH + 8 + title.length * tlh + body.length * lh(17, 23) + nOpt * rh + (nFall ? 4 + nFall * lh(17, 22) : 0) + 10;
  let nf = fall.length, no = c.opts.length;
  while (y + rest(nf, no) > B && nf > 0) nf--;
  while (y + rest(nf, no) > B && no > 0) no--;
  const h = rest(nf, no);
  if (y + h > B) return y;
  o.push(R(PX + 1, y + 1, CW - 2, h - 2, { stroke: K, sw: 2, r: 10 }));
  o.push(R(PX, y, CW, barH, { fill: K, r: 10 }), R(PX, y + barH - 10, CW, 10, { fill: K }));
  const dw = c.due ? textWidth(c.due, 16, { weight: 700 }) + 16 : 0;
  o.push(T(ox, y + barH - 8, fit(kick, 16, ow - dw, { weight: 700 }), { size: 16, w: 700, c: WH }));
  if (c.due) o.push(T(RX - 14, y + barH - 8, c.due, { size: 16, w: 700, c: WH, a: 'end' }));
  let yy = y + barH + 8;
  title.forEach((l, i) => o.push(T(ox, yy + effSize(20) - 1 + i * tlh, l, { size: 20, w: 700 })));
  yy += title.length * tlh;
  body.forEach((l, i) => o.push(T(ox, yy + effSize(17) + i * lh(17, 23), l, { size: 17 })));
  yy += body.length * lh(17, 23);
  // alle Zeilen in derselben Form: „73 % Chance · +19 Tsd. €“, sonst „73 % · +19 Tsd. €“, sonst nur der Betrag
  const forms = [(t) => t, (t) => t.replace(/ % Chance/, ' %'), (t) => t.split(' · ').at(-1)];
  const recW = badge(0, 0, 'Tipp').w + 8;
  const form = forms.find((fn) => c.opts.slice(0, no).every((x) => textWidth(x.label, 17, { weight: 600 }) + (x.rec ? recW : 0) + textWidth(fn(x.text), 17, { weight: 600 }) + 12 <= ow)) ?? forms.at(-1);
  c.opts.slice(0, no).forEach((x) => {
    o.push(Ln(ox, yy, RX - 14, yy, L, 1));
    const by = yy + rh - 7;
    let lw = ow;
    // rechts der Wert, soweit er neben dem Namen Platz hat; die Empfehlung trägt ein Schild vor dem Namen
    const rec = x.rec ? badge(ox, by - effSize(12) - 1, 'Tipp') : { svg: '', w: 0 };
    const lx = ox + (rec.w ? rec.w + 8 : 0);
    lw -= lx - ox;
    const min = Math.min(textWidth(x.label, 17, { weight: 600 }), lw * 0.55);
    const val = x.text ? fit(form(x.text), 17, lw - min - 12, { weight: 600 }) : '';
    const vw = val ? textWidth(val, 17, { weight: 600 }) + 12 : 0;
    o.push(rec.svg, T(lx, by, fit(x.label, 17, lw - vw, { weight: 600 }), { size: 17, w: 600 }));
    if (val) o.push(T(RX - 14, by, val, { size: 17, w: 600, a: 'end' }));
    yy += rh;
  });
  if (nf) {
    yy += 4;
    fall.slice(0, nf).forEach((l, i) => o.push(T(ox, yy + effSize(17) - 1 + i * lh(17, 22), nf < fall.length && i === nf - 1 ? fit(`${l} …`, 17, ow) : l, { size: 17, c: D })));
  }
  return y + h;
}

/** Umsatz und Ergebnis je Quartal als zwei kleine Balkenbilder nebeneinander */
function flow(o, f, y, h) {
  const q = f.quarters;
  const gap = 24, w = (CW - gap) / 2, hy = effSize(16), fy = effSize(14) + 6;
  const top = y + hy + 10, bot = y + h - fy, slots = Math.max(6, q.length);
  const col = (x, name, get, fill) => {
    const vals = q.map(get), last = vals.at(-1), hi = Math.max(0, ...vals.map((v) => v ?? 0)), lo = Math.min(0, ...vals.map((v) => v ?? 0)), span = hi - lo || 1;
    const yv = (v) => top + ((hi - v) / span) * (bot - top), zero = yv(0);
    o.push(T(x, y + hy, firstFit([`${name} ${mio(last)}`, name], 16, w, 700), { size: 16, w: 700 }));
    const bw = Math.min(30, (w / slots) * 0.68), step = w / slots;
    vals.forEach((v, i) => {
      if (v === null) return;
      const bx = Math.round(x + i * step), a = Math.round(Math.min(yv(v), zero)), bh = Math.max(2, Math.round(Math.abs(yv(v) - zero)));
      const cur = i === vals.length - 1;
      // Verluste als Rahmen unter der Nulllinie, das letzte Quartal schwarz
      if (v < 0) o.push(R(bx + 1, a + 1, Math.round(bw) - 2, Math.max(2, bh - 2), { stroke: K, sw: 2 }));
      else o.push(R(bx, a, Math.round(bw), bh, { fill: cur ? K : fill }));
    });
    o.push(Ln(x, Math.round(zero), x + w, Math.round(zero), K, 1));
    if (q.length > 1) {
      const l1 = q[0].l, l2 = q.at(-1).l, x2 = x + (q.length - 1) * step + bw;
      const w2 = textWidth(l2, 14, { weight: 600 }), xe = Math.max(x + w2, Math.min(x + w, x2 + w2 / 2));
      o.push(T(xe, y + h, l2, { size: 14, a: 'end' }));
      if (xe - w2 - 10 > x + textWidth(l1, 14, { weight: 600 })) o.push(T(x, y + h, l1, { size: 14 }));
    } else if (q.length) o.push(T(x, y + h, q[0].l, { size: 14 }));
  };
  col(PX, 'Umsatz', (x) => x.rev, D);
  col(PX + w + gap, 'Ergebnis', (x) => x.res, D);
}

function svgChef(d, B) {
  const f = d.firm;
  if (!f) return svgNone(d.none ?? { why: [], level: null, invites: [] }, B);
  const o = [];
  let y = 60;
  const pic = f.art ? sceneImage(f.art, PX, y) : '';
  if (pic) { o.push(pic, R(PX - 0.5, y - 0.5, f.art.w + 1, f.art.h + 1, { stroke: K, sw: 1 })); y += f.art.h + 4; }
  // Name mit Kürzel, darunter Status und Anteil
  const sy = effSize(17);
  let ns = 28;
  while (ns > 22 && textWidth(f.name, ns, { family: 'Inter Display', weight: 700 }) > CW) ns -= 2;
  o.push(T(PX, y + ns, fit(f.name, ns, CW, { family: 'Inter Display', weight: 700 }), { size: ns, w: 700, fam: 'Inter Display' }));
  y += ns + 4;
  const own = f.quote.own !== null ? `dir gehören ${num(f.quote.own, f.quote.own % 1 ? 1 : 0)} %` : '';
  o.push(T(PX, y + sy, firstFit([[f.symbol, f.status, own, f.sector].filter(Boolean).join(' · '), [f.symbol, f.status, own].filter(Boolean).join(' · '), [f.status, own].filter(Boolean).join(' · '), f.status], 17, CW), { size: 17, w: 600, c: D }));
  y += sy + 12;
  if (f.alert) {
    const h = effSize(17) + 14;
    o.push(R(PX, y, CW, h, { fill: K, r: 8 }));
    o.push(T(PX + 14, y + h - 9, firstFit([`${f.alert.title}: ${f.alert.text}`, f.alert.title], 17, CW - 28, 700), { size: 17, w: 700, c: WH }));
    y += h + 8;
  }
  y = kpis(o, f, y) + 12;
  y = decideBox(o, f, y, B) + 12;
  // Verlauf und Termine teilen sich den Rest: mindestens 92 px für den Verlauf, sonst nur Termine
  const rh = lh(17, 27), hy = effSize(14) + 6, list = [...f.rest, ...f.dates];
  const flowMin = effSize(16) + effSize(14) + 62;
  let room = B - y;
  if (f.quarters.length && room >= flowMin) {
    const rows = Math.min(list.length, Math.max(0, Math.floor((room - flowMin - 16 - hy) / rh)), 4);
    const h = Math.min(170, room - (rows ? rows * rh + hy + 16 : 0));
    flow(o, f, y, h);
    y += h + 16;
    room = B - y;
  }
  const n = Math.min(list.length, Math.floor((room - hy) / rh));
  if (n >= 1) {
    o.push(head(f.rest.length ? 'Außerdem offen · Termine' : 'Nächste Termine', y + effSize(14)));
    y += hy;
    for (const it of list.slice(0, n)) y += dateRow(o, it, y);
  }
  return o.join('');
}

// ================================================================ Unterseiten
/** Unterseite k (1: Termine & Projekte, 2: Zahlen & Team) aus dem Übersichtsmodell; null ohne Firma */
export function chefSub(m, k) {
  const f = m?.data?.firm, t = m?.data?.subs?.[k - 1]?.t;
  if (!f || !t) return null;
  return t === 'plan' ? { t, name: f.name, open: [...(f.decide ? [{ title: f.decide.title, in: f.decide.in, warn: f.decide.warn }] : []), ...f.rest], dates: f.dates, projects: f.projects }
    : { t, name: f.name, facts: f.facts, holders: f.holders, keys: f.keys };
}
export const chefSubRight = (d) => (d.t === 'plan' ? 'Termine & Projekte' : 'Zahlen & Team');
export function chefSubBody(d, B = 724) {
  const o = [];
  let y = 60;
  const sec = (t) => { o.push(head(t, y + effSize(14) + 2)); y += effSize(14) + 10; };
  const none = (t) => { o.push(T(PX, y + effSize(18), t, { size: 18, c: D })); y += lh(18, 30); };
  o.push(T(PX, y + 26, fit(d.name, 26, CW, { family: 'Inter Display', weight: 700 }), { size: 26, w: 700, fam: 'Inter Display' }));
  y += 42;
  if (d.t === 'plan') {
    const rh = lh(17, 27), ph = lh(17, 25) + 30, keep = d.projects.length ? effSize(14) + 26 + Math.min(3, d.projects.length) * ph : lh(18, 30) + 40;
    if (d.open.length) { sec('Offene Entscheidungen'); for (const it of d.open.slice(0, 4)) y += dateRow(o, it, y); y += 16; }
    sec('Nächste Termine');
    if (!d.dates.length) none('Keine Termine in Sicht.');
    for (const it of d.dates) { if (y + rh > B - keep) break; y += dateRow(o, it, y); }
    y += 16;
    sec('Projekte');
    if (!d.projects.length) none('Gerade läuft kein Projekt.');
    for (const pr of d.projects) {
      if (y + ph > B) break;
      const right = pr.left === null ? '' : pr.left <= 0 ? 'Entscheidung heute' : `noch ${pr.left} Tag${pr.left === 1 ? '' : 'e'}`;
      const rw = right ? textWidth(right, 17, { weight: 600 }) + 14 : 0;
      o.push(T(PX, y + effSize(17) + 2, firstFit([`${pr.name} · ${pr.stage} (${pr.step}/${pr.of})`, `${pr.name} (${pr.step}/${pr.of})`], 17, CW - rw), { size: 17, w: 600 }));
      if (right) o.push(T(RX, y + effSize(17) + 2, right, { size: 17, w: 600, c: D, a: 'end' }));
      o.push(bar(PX, y + effSize(17) + 10, CW, 14, pr.frac));
      y += ph;
    }
    return o.join('');
  }
  sec('Kennzahlen');
  const row = (k, v, sub) => {
    const h = lh(18, 30);
    o.push(Ln(PX, y, RX, y, L, 1));
    const vw = textWidth(v, 18, { weight: 700 });
    o.push(T(RX, y + h - 8, v, { size: 18, w: 700, a: 'end' }));
    const kw = textWidth(k, 18, { weight: 600 }), room = CW - vw - kw - 32;
    o.push(T(PX, y + h - 8, fit(k, 18, CW - vw - 14, { weight: 600 }), { size: 18, w: 600 }));
    if (sub && textWidth(sub, 17, { weight: 600 }) <= room) o.push(T(PX + kw + 14, y + h - 8, sub, { size: 17, w: 600, c: D }));
    y += h;
  };
  for (const x of d.facts) row(x.k, x.v, x.s);
  y += 18;
  sec('Gründerteam');
  for (const x of d.holders) if (y + lh(18, 30) <= B) row(x.name, x.pct !== null ? `${num(x.pct, 1)} %` : '–', x.role);
  y += 18;
  if (y + effSize(14) + 10 + lh(18, 30) <= B) {
    sec('Vorstand');
    for (const x of d.keys) if (y + lh(18, 30) <= B) row(x.role, x.name ?? 'Stelle offen', '');
  }
  return o.join('');
}

export const chefBody = svgChef;
